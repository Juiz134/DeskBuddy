"""Mausposition, normiert auf 0..1 über alle Bildschirme."""

import threading
import time

from .. import config
from .win32 import ctypes, user32, wintypes


def read_cursor():
    p = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(p))
    vx, vy = user32.GetSystemMetrics(76), user32.GetSystemMetrics(77)
    vw, vh = max(1, user32.GetSystemMetrics(78)), max(1, user32.GetSystemMetrics(79))
    nx = min(1.0, max(0.0, (p.x - vx) / vw))
    ny = min(1.0, max(0.0, (p.y - vy) / vh))
    return round(nx, 4), round(ny, 4)


def _run(hub):
    last = None
    while True:
        pos = read_cursor()
        if pos != last:
            last = pos
            hub.publish("cursor", {"x": pos[0], "y": pos[1]}, latest_only=True)
        time.sleep(1 / config.MOUSE_HZ)


def start(hub):
    threading.Thread(target=_run, args=(hub,), daemon=True, name="mouse").start()
    return True
