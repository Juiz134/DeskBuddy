"""Fensterstile, DWM-Transparenz und Monitor-Abfragen fürs Desk-Fenster (ctypes).

Ergebnis des Machbarkeits-Spikes (tools/desk_spike.py), Variante A:
WS_EX_LAYERED bleibt dauerhaft gesetzt (SetLayeredWindowAttributes 255,
LWA_ALPHA – die Alpha-Werte pro Pixel bleiben erhalten), für den
Klick-Durchlass wird nur WS_EX_TRANSPARENT umgeschaltet.
Wichtig: Das WinForms-Formular muss schwarz sein (siehe window.py), sonst
scheint dessen Standardfarbe additiv durch die transparenten Stellen.
"""

from ..sources.win32 import MONITORINFO, ctypes, user32, wintypes

gdi32 = ctypes.WinDLL("gdi32")
dwmapi = ctypes.WinDLL("dwmapi")
shcore = ctypes.WinDLL("shcore")
shell32 = ctypes.WinDLL("shell32")

GWL_EXSTYLE = -20
WS_EX_TRANSPARENT = 0x20
WS_EX_TOOLWINDOW = 0x80
WS_EX_APPWINDOW = 0x40000
WS_EX_LAYERED = 0x80000
LWA_ALPHA = 2
SW_HIDE = 0
SW_SHOWNOACTIVATE = 4
SWP_NOSIZE, SWP_NOMOVE, SWP_NOZORDER, SWP_NOACTIVATE = 0x1, 0x2, 0x4, 0x10
SWP_FRAMECHANGED = 0x20
SWP_ASYNCWINDOWPOS = 0x4000
MONITOR_DEFAULTTONULL, MONITOR_DEFAULTTOPRIMARY, MONITOR_DEFAULTTONEAREST = 0, 1, 2
DWMWA_SYSTEMBACKDROP_TYPE = 38
DWMSBT_NONE = 1
DWM_BB_ENABLE, DWM_BB_BLURREGION = 0x1, 0x2
SM_SWAPBUTTON = 23
VK_LBUTTON, VK_RBUTTON = 0x01, 0x02
SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN = 76, 77, 78, 79


class DWM_BLURBEHIND(ctypes.Structure):
    _fields_ = [("dwFlags", wintypes.DWORD), ("fEnable", wintypes.BOOL),
                ("hRgnBlur", wintypes.HRGN), ("fTransitionOnMaximized", wintypes.BOOL)]


gdi32.CreateRectRgn.restype = wintypes.HRGN
gdi32.CreateRectRgn.argtypes = (ctypes.c_int,) * 4
gdi32.DeleteObject.argtypes = (wintypes.HGDIOBJ,)
dwmapi.DwmSetWindowAttribute.restype = ctypes.HRESULT
dwmapi.DwmSetWindowAttribute.argtypes = (wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD)
dwmapi.DwmEnableBlurBehindWindow.restype = ctypes.HRESULT
dwmapi.DwmEnableBlurBehindWindow.argtypes = (wintypes.HWND, ctypes.POINTER(DWM_BLURBEHIND))
shell32.SHQueryUserNotificationState.restype = ctypes.HRESULT
shell32.SHQueryUserNotificationState.argtypes = (ctypes.POINTER(ctypes.c_int),)
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
user32.SetForegroundWindow.restype = wintypes.BOOL
user32.IsWindow.argtypes = (wintypes.HWND,)
user32.IsWindow.restype = wintypes.BOOL
user32.MonitorFromWindow.restype = wintypes.HMONITOR
user32.MonitorFromWindow.argtypes = (wintypes.HWND, wintypes.DWORD)
user32.GetClassNameW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
user32.IsIconic.argtypes = (wintypes.HWND,)
shcore.GetDpiForMonitor.restype = ctypes.HRESULT
shcore.GetDpiForMonitor.argtypes = (wintypes.HANDLE, ctypes.c_int, ctypes.POINTER(wintypes.UINT),
                                    ctypes.POINTER(wintypes.UINT))


# ---------------------------------------------------------------- Transparenz

def apply_transparency(hwnd):
    """DWM-Fix (wie pywebview-Master, PR #1903): kein Mica, Blur-Behind mit leerer Region.

    Nach Themawechsel/Entsperren erneut aufrufen – pywebview setzt bei
    dunklem Thema sonst wieder Mica (deckend).
    """
    try:
        v = ctypes.c_int(DWMSBT_NONE)
        dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, ctypes.byref(v), 4)
    except OSError:
        pass   # vor Windows 11 22H2 unbekannt – egal
    rgn = gdi32.CreateRectRgn(0, 0, -1, -1)
    try:
        bb = DWM_BLURBEHIND(dwFlags=DWM_BB_ENABLE | DWM_BB_BLURREGION, fEnable=True,
                            hRgnBlur=rgn, fTransitionOnMaximized=False)
        return dwmapi.DwmEnableBlurBehindWindow(hwnd, ctypes.byref(bb)) == 0
    except OSError:
        return False
    finally:
        gdi32.DeleteObject(rgn)


# ---------------------------------------------------------------- Stile

def get_ex(hwnd):
    return user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)


def set_ex(hwnd, add=0, remove=0):
    """Lesen-ändern-schreiben; gibt den neuen Stil zurück."""
    ex = get_ex(hwnd)
    new = (ex | add) & ~remove
    if new != ex:
        user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new)
    return new


def make_layered(hwnd):
    """Variante A: WS_EX_LAYERED dauerhaft, volle Deckkraft (Pixel-Alpha bleibt)."""
    set_ex(hwnd, add=WS_EX_LAYERED)
    user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)


def set_click_through(hwnd, through):
    """Nur WS_EX_TRANSPARENT umschalten (WS_EX_LAYERED bleibt bzw. wird nachgezogen)."""
    if not get_ex(hwnd) & WS_EX_LAYERED:
        make_layered(hwnd)
    if through:
        return set_ex(hwnd, add=WS_EX_TRANSPARENT)
    return set_ex(hwnd, remove=WS_EX_TRANSPARENT)


def make_tool_window(hwnd):
    """Kein Taskleisten-Knopf (nur sinnvoll, wenn es ein Tray-Icon gibt)."""
    visible = user32.IsWindowVisible(hwnd)
    if visible:
        user32.ShowWindow(hwnd, SW_HIDE)
    set_ex(hwnd, add=WS_EX_TOOLWINDOW, remove=WS_EX_APPWINDOW)
    if visible:
        user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)


def show(hwnd, visible):
    user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE if visible else SW_HIDE)


def move(hwnd, x, y):
    user32.SetWindowPos(hwnd, None, int(x), int(y), 0, 0,
                        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS)


def place(hwnd, x, y, w, h, asynchronous=True):
    flags = SWP_NOZORDER | SWP_NOACTIVATE | (SWP_ASYNCWINDOWPOS if asynchronous else 0)
    user32.SetWindowPos(hwnd, None, int(x), int(y), int(w), int(h), flags)


# ---------------------------------------------------------------- Abfragen

def rect_tuple(r):
    return (r.left, r.top, r.right, r.bottom)


def window_rect(hwnd):
    r = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(r))
    return rect_tuple(r)


def client_origin(hwnd):
    p = wintypes.POINT(0, 0)
    user32.ClientToScreen(hwnd, ctypes.byref(p))
    return (p.x, p.y)


def cursor_pos():
    p = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(p))
    return (p.x, p.y)


def window_scale(hwnd):
    dpi = user32.GetDpiForWindow(hwnd)
    return (dpi or 96) / 96


def monitor_at(x, y, flags=MONITOR_DEFAULTTONEAREST):
    return user32.MonitorFromPoint(wintypes.POINT(int(x), int(y)), flags)


def monitor_info(hmon):
    """(rcMonitor, rcWork) als Tupel oder None."""
    if not hmon:
        return None
    mi = MONITORINFO(cbSize=ctypes.sizeof(MONITORINFO))
    if not user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
        return None
    return rect_tuple(mi.rcMonitor), rect_tuple(mi.rcWork)


def work_area_at(x, y):
    info = monitor_info(monitor_at(x, y))
    return info[1] if info else (0, 0, 1920, 1080)


def primary_work_area():
    info = monitor_info(monitor_at(0, 0, MONITOR_DEFAULTTOPRIMARY))
    return info[1] if info else (0, 0, 1920, 1080)


def on_any_monitor(x, y):
    return bool(monitor_at(x, y, MONITOR_DEFAULTTONULL))


def monitor_scale_at(x, y):
    dx, dy = wintypes.UINT(), wintypes.UINT()
    try:
        if shcore.GetDpiForMonitor(monitor_at(x, y), 0, ctypes.byref(dx), ctypes.byref(dy)) == 0:
            return dx.value / 96
    except OSError:
        pass
    return 1.0


def virtual_screen():
    return (user32.GetSystemMetrics(SM_XVIRTUALSCREEN), user32.GetSystemMetrics(SM_YVIRTUALSCREEN),
            user32.GetSystemMetrics(SM_CXVIRTUALSCREEN), user32.GetSystemMetrics(SM_CYVIRTUALSCREEN))


def _down(vk):
    return bool(user32.GetAsyncKeyState(vk) & 0x8000)


def buttons_down():
    """Irgendeine der beiden Haupttasten gedrückt?"""
    return _down(VK_LBUTTON) or _down(VK_RBUTTON)


def primary_button_down():
    """Logische linke Taste (GetAsyncKeyState sieht physische Tasten)."""
    return _down(VK_RBUTTON if user32.GetSystemMetrics(SM_SWAPBUTTON) else VK_LBUTTON)


def is_minimized(hwnd):
    return bool(user32.IsIconic(hwnd))


# ---------------------------------------------------------------- Fokus (Radialmenü: Esc)

def foreground():
    """Handle des Vordergrundfensters (0, wenn keins)."""
    return user32.GetForegroundWindow() or 0


def activate(hwnd):
    """Fenster nach vorn holen (SetForegroundWindow). False, wenn Windows es verweigert."""
    return bool(hwnd) and bool(user32.SetForegroundWindow(hwnd))


def is_window(hwnd):
    return bool(hwnd) and bool(user32.IsWindow(hwnd))


# ---------------------------------------------------------------- Vollbild (P7)

def notification_state():
    """SHQueryUserNotificationState (QUNS_*) oder None."""
    v = ctypes.c_int(0)
    try:
        if shell32.SHQueryUserNotificationState(ctypes.byref(v)) == 0:
            return v.value
    except OSError:
        pass
    return None


def foreground_info():
    """(hwnd, Klassenname, Fenster-Rechteck, rcMonitor, hmon, eigener Prozess?) des Vordergrundfensters."""
    from ..sources.win32 import kernel32
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    buf = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, buf, 256)
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    hmon = user32.MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)
    info = monitor_info(hmon)
    return (hwnd, buf.value, window_rect(hwnd), info[0] if info else None, hmon,
            pid.value == kernel32.GetCurrentProcessId())


def find_own_window(title):
    """Fallback, falls window.native.Handle nicht greifbar ist: eigenes Fenster per PID + Titel."""
    from ..sources.spotify import EnumWindowsProc   # dort sind EnumWindows' argtypes gesetzt
    from ..sources.win32 import kernel32
    pid = kernel32.GetCurrentProcessId()
    found = []

    @EnumWindowsProc
    def each(hwnd, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid:
            buf = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(hwnd, buf, 256)
            if buf.value == title:
                found.append(hwnd)
                return False
        return True

    user32.EnumWindows(each, 0)
    return found[0] if found else None
