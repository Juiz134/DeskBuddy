"""Spotify-Status aus dem Fenstertitel der Desktop-App.

Spielt Spotify, lautet der Titel "Künstler - Song"; pausiert heißt er
"Spotify", "Spotify Free" oder "Spotify Premium". Kein Login, keine API.
"""

import threading
import time
from pathlib import PureWindowsPath

from .. import config
from .win32 import ctypes, kernel32, user32, wintypes

PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
IDLE_TITLES = {"spotify", "spotify free", "spotify premium"}

EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows.argtypes = (EnumWindowsProc, wintypes.LPARAM)
kernel32.OpenProcess.restype = wintypes.HANDLE

_names = {}


def _process_name(pid):
    if pid in _names:
        return _names[pid]
    name = ""
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if h:
        buf = ctypes.create_unicode_buffer(512)
        size = wintypes.DWORD(len(buf))
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            name = PureWindowsPath(buf.value).name.lower()
        kernel32.CloseHandle(h)
    _names[pid] = name
    return name


def read_spotify():
    """None = Spotify läuft nicht, sonst {'playing', 'artist', 'title'}."""
    titles = []

    @EnumWindowsProc
    def each(hwnd, _):
        n = user32.GetWindowTextLengthW(hwnd)
        if n:
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if _process_name(pid.value) == "spotify.exe":
                buf = ctypes.create_unicode_buffer(n + 1)
                user32.GetWindowTextW(hwnd, buf, n + 1)
                titles.append(buf.value)
        return True

    user32.EnumWindows(each, 0)
    if not titles:
        return None
    for t in titles:
        if " - " in t and t.strip().lower() not in IDLE_TITLES:
            artist, _, title = t.partition(" - ")
            return {"playing": True, "artist": artist.strip(), "title": title.strip()}
    return {"playing": False, "artist": "", "title": ""}


def _run(hub, state):
    last = "init"
    while True:
        try:
            now = read_spotify()
        except OSError:
            now = None
        if len(_names) > 500:
            _names.clear()
        data = now or {"playing": False, "artist": "", "title": "", "closed": True}
        if data != last:
            last = data
            state["playing"] = data["playing"]
            hub.publish("music", data, remember=True)
        time.sleep(config.SPOTIFY_POLL_S)


def start(hub, state):
    threading.Thread(target=_run, args=(hub, state), daemon=True, name="spotify").start()
    return True
