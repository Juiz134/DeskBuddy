"""Anwesenheit: Wie lange wurde am PC nichts gedrückt oder bewegt?

Nutzt GetLastInputInfo – Windows liefert nur den Zeitpunkt der letzten
Eingabe, nicht welche. Funke erfährt so, ob du da bist (und schläft nicht
ein, während du tippst), reagiert aber nicht auf einzelne Tasten.
"""

import threading
import time

from .win32 import ctypes, kernel32, user32, wintypes


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]


def idle_seconds():
    info = LASTINPUTINFO(cbSize=ctypes.sizeof(LASTINPUTINFO))
    if not user32.GetLastInputInfo(ctypes.byref(info)):
        return 0.0
    return ((kernel32.GetTickCount() - info.dwTime) & 0xFFFFFFFF) / 1000


def _run(hub):
    while True:
        hub.publish("presence", {"idle": round(idle_seconds(), 1)}, latest_only=True)
        time.sleep(1)


def start(hub):
    threading.Thread(target=_run, args=(hub,), daemon=True, name="presence").start()
    return True
