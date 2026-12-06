"""Einzelinstanz: ein zweiter Start holt nur die laufende Funke nach vorn.

Erste Instanz: hält einen benannten Mutex und wartet auf ein benanntes
Ereignis. Zweite Instanz: findet den Mutex, setzt das Ereignis, endet.
Ohne zweite Instanz würden sich zwei Prozesse das WebView2-Profil teilen.
"""

import threading

from ..sources.win32 import ctypes, kernel32, wintypes

ERROR_ALREADY_EXISTS = 183
EVENT_MODIFY_STATE = 0x0002
WAIT_OBJECT_0 = 0
INFINITE = 0xFFFFFFFF

kernel32.CreateMutexW.restype = wintypes.HANDLE
kernel32.CreateMutexW.argtypes = (ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR)
kernel32.CreateEventW.restype = wintypes.HANDLE
kernel32.CreateEventW.argtypes = (ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR)
kernel32.OpenEventW.restype = wintypes.HANDLE
kernel32.OpenEventW.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR)
kernel32.SetEvent.argtypes = (wintypes.HANDLE,)
kernel32.WaitForSingleObject.restype = wintypes.DWORD
kernel32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)


class SingleInstance:
    def __init__(self, name="Local\\DeskBuddy"):
        self.name = name
        self.mutex = None
        self.event = None

    def acquire(self):
        """True = wir sind die erste Instanz."""
        ctypes.set_last_error(0)
        self.mutex = kernel32.CreateMutexW(None, False, self.name)
        if not self.mutex:
            return True          # im Zweifel starten
        if ctypes.get_last_error() == ERROR_ALREADY_EXISTS:
            kernel32.CloseHandle(self.mutex)
            self.mutex = None
            return False
        self.event = kernel32.CreateEventW(None, False, False, self.name + ".show")
        return True

    def signal_existing(self):
        """Der laufenden Instanz sagen: zeig dich. False, wenn sie (noch) nicht lauscht."""
        h = kernel32.OpenEventW(EVENT_MODIFY_STATE, False, self.name + ".show")
        if not h:
            return False
        kernel32.SetEvent(h)
        kernel32.CloseHandle(h)
        return True

    def listen(self, on_show):
        """Ruft on_show() (im eigenen Daemon-Thread) bei jedem Zweitstart auf."""
        if not self.event:
            return

        def run():
            while self.event:
                if kernel32.WaitForSingleObject(self.event, INFINITE) == WAIT_OBJECT_0 and self.event:
                    on_show()

        threading.Thread(target=run, daemon=True, name="instance").start()

    def release(self):
        for h in (self.event, self.mutex):
            if h:
                kernel32.CloseHandle(h)
        self.event = self.mutex = None
