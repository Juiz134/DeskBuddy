"""Verstecktes Top-Level-Fenster in eigenem Thread, das System-Nachrichten empfängt.

Themawechsel, Einstellungsänderung, DWM-Komposition, Entsperren und
Bildschirmänderungen kommen nur bei Top-Level-Fenstern an (nicht bei
HWND_MESSAGE). P6 hängt hier Tray-Icon und Menü an.
"""

import threading

from ..sources.win32 import ctypes, kernel32, user32, wintypes

WM_DESTROY = 0x0002
WM_CLOSE = 0x0010
WM_HOTKEY = 0x0312
WM_SETTINGCHANGE = 0x001A
WM_DISPLAYCHANGE = 0x007E
WM_WTSSESSION_CHANGE = 0x02B1
WM_THEMECHANGED = 0x031A
WM_DWMCOMPOSITIONCHANGED = 0x031E
WTS_SESSION_UNLOCK = 8
NOTIFY_FOR_THIS_SESSION = 0

LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)


class WNDCLASSW(ctypes.Structure):
    _fields_ = [("style", wintypes.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int),
                ("cbWndExtra", ctypes.c_int), ("hInstance", wintypes.HINSTANCE),
                ("hIcon", wintypes.HICON), ("hCursor", wintypes.HANDLE),
                ("hbrBackground", wintypes.HBRUSH), ("lpszMenuName", wintypes.LPCWSTR),
                ("lpszClassName", wintypes.LPCWSTR)]


user32.DefWindowProcW.restype = LRESULT
user32.DefWindowProcW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.RegisterClassW.restype = wintypes.ATOM
user32.RegisterClassW.argtypes = (ctypes.POINTER(WNDCLASSW),)
user32.CreateWindowExW.restype = wintypes.HWND
user32.CreateWindowExW.argtypes = (wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                   ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                   wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID)
user32.DestroyWindow.argtypes = (wintypes.HWND,)
user32.GetMessageW.restype = wintypes.BOOL
user32.GetMessageW.argtypes = (ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT)
user32.TranslateMessage.argtypes = (ctypes.POINTER(wintypes.MSG),)
user32.DispatchMessageW.restype = LRESULT
user32.DispatchMessageW.argtypes = (ctypes.POINTER(wintypes.MSG),)
user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.PostQuitMessage.argtypes = (ctypes.c_int,)
user32.RegisterHotKey.restype = wintypes.BOOL
user32.RegisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT)
user32.UnregisterHotKey.restype = wintypes.BOOL
user32.UnregisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int)
kernel32.GetModuleHandleW.restype = wintypes.HMODULE
kernel32.GetModuleHandleW.argtypes = (wintypes.LPCWSTR,)

try:
    wtsapi32 = ctypes.WinDLL("wtsapi32")
    wtsapi32.WTSRegisterSessionNotification.argtypes = (wintypes.HWND, wintypes.DWORD)
    wtsapi32.WTSUnRegisterSessionNotification.argtypes = (wintypes.HWND,)
except OSError:
    wtsapi32 = None

CLASS_NAME = "DeskBuddyMsgWindow"


class MessageWindow:
    """handlers: {msg: fn(wparam, lparam)}; Aufruf im Fenster-Thread."""

    def __init__(self, handlers=None, log=None):
        self.handlers = dict(handlers or {})
        self.log = log
        self.hwnd = None
        self._ready = threading.Event()
        self._proc = WNDPROC(self._wndproc)   # Referenz halten, sonst stürzt Windows ab

    def start(self, timeout=3):
        threading.Thread(target=self._run, daemon=True, name="msgwin").start()
        self._ready.wait(timeout)
        return bool(self.hwnd)

    def stop(self):
        if self.hwnd:
            user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)

    def _wndproc(self, hwnd, msg, wparam, lparam):
        fn = self.handlers.get(msg)
        if fn:
            try:
                fn(wparam, lparam)
            except Exception:
                if self.log:
                    self.log.exception("Fehler bei Nachricht 0x%04x", msg)
        if msg == WM_CLOSE:
            user32.DestroyWindow(hwnd)
            return 0
        if msg == WM_DESTROY:
            if wtsapi32:
                wtsapi32.WTSUnRegisterSessionNotification(hwnd)
            user32.PostQuitMessage(0)
            return 0
        return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

    def _run(self):
        hinst = kernel32.GetModuleHandleW(None)
        name = f"{CLASS_NAME}.{id(self):x}"     # eigene Klasse je Instanz (eigene WNDPROC)
        wc = WNDCLASSW(lpfnWndProc=self._proc, hInstance=hinst, lpszClassName=name)
        user32.RegisterClassW(ctypes.byref(wc))
        self.hwnd = user32.CreateWindowExW(0, name, "DeskBuddy", 0, 0, 0, 0, 0,
                                           None, None, hinst, None)
        if self.hwnd and wtsapi32:
            wtsapi32.WTSRegisterSessionNotification(self.hwnd, NOTIFY_FOR_THIS_SESSION)
        self._ready.set()
        if not self.hwnd:
            return
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
        self.hwnd = None
