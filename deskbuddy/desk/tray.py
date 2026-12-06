"""Tray-Icon und Kontextmenü (ctypes), angehängt an das versteckte MessageWindow.

Linksklick aufs Tray-Icon: Funke zeigen/ausblenden. Rechtsklick aufs Tray-Icon: natives Menü an
der Mausposition – gebaut aus dem Schnappschuss der JS-Registry (web/js/menu/items.js, über
DeskApi.menu_model), bis der da ist aus menu.fallback_model(). (Rechtsklick auf Funke selbst öffnet
das Radialmenü im Fenster.) Das Menü läuft im Thread des MessageWindow (Besitzer-Fenster); die Wahl
geht an on_pick(id, py) – in einem eigenen kurzen Thread, damit die Nachrichtenschleife nie auf
pywebview wartet. Startet Explorer neu (TaskbarCreated), wird das Icon neu eingetragen.
"""

import threading

from .menu import MF_POPUP, fallback_model, native_plan

from ..sources.win32 import ctypes, user32, wintypes

WM_NULL = 0x0000
WM_LBUTTONUP = 0x0202
WM_RBUTTONUP = 0x0205
WM_APP = 0x8000
WM_TRAY = WM_APP + 1          # Rückruf des Tray-Icons

NIM_ADD, NIM_MODIFY, NIM_DELETE = 0, 1, 2
NIF_MESSAGE, NIF_ICON, NIF_TIP = 0x1, 0x2, 0x4
NIF_INFO = 0x10
IMAGE_ICON = 1
LR_LOADFROMFILE = 0x10
SM_CXSMICON, SM_CYSMICON = 49, 50
IDI_APPLICATION = 32512
TPM_RIGHTBUTTON, TPM_RETURNCMD = 0x2, 0x100
NIN_BALLOONUSERCLICK = 0x0405
NIIF_INFO = 0x1


class GUID(ctypes.Structure):
    _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD), ("Data3", wintypes.WORD),
                ("Data4", ctypes.c_ubyte * 8)]


class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("hWnd", wintypes.HWND), ("uID", wintypes.UINT),
                ("uFlags", wintypes.UINT), ("uCallbackMessage", wintypes.UINT), ("hIcon", wintypes.HICON),
                ("szTip", wintypes.WCHAR * 128), ("dwState", wintypes.DWORD), ("dwStateMask", wintypes.DWORD),
                ("szInfo", wintypes.WCHAR * 256), ("uVersion", wintypes.UINT),
                ("szInfoTitle", wintypes.WCHAR * 64), ("dwInfoFlags", wintypes.DWORD),
                ("guidItem", GUID), ("hBalloonIcon", wintypes.HICON)]


shell32 = ctypes.WinDLL("shell32", use_last_error=True)
shell32.Shell_NotifyIconW.restype = wintypes.BOOL
shell32.Shell_NotifyIconW.argtypes = (wintypes.DWORD, ctypes.POINTER(NOTIFYICONDATAW))
user32.RegisterWindowMessageW.restype = wintypes.UINT
user32.RegisterWindowMessageW.argtypes = (wintypes.LPCWSTR,)
user32.LoadImageW.restype = wintypes.HANDLE
user32.LoadImageW.argtypes = (wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int,
                              wintypes.UINT)
user32.LoadIconW.restype = wintypes.HICON
user32.LoadIconW.argtypes = (wintypes.HINSTANCE, ctypes.c_void_p)
user32.DestroyIcon.argtypes = (wintypes.HICON,)
user32.CreatePopupMenu.restype = wintypes.HMENU
user32.AppendMenuW.argtypes = (wintypes.HMENU, wintypes.UINT, ctypes.c_size_t, wintypes.LPCWSTR)
user32.SetMenuDefaultItem.argtypes = (wintypes.HMENU, wintypes.UINT, wintypes.UINT)
user32.TrackPopupMenuEx.restype = wintypes.BOOL     # mit TPM_RETURNCMD: gewählte ID
user32.TrackPopupMenuEx.argtypes = (wintypes.HMENU, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.HWND,
                                    ctypes.c_void_p)
user32.DestroyMenu.argtypes = (wintypes.HMENU,)
user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

TASKBAR_CREATED = user32.RegisterWindowMessageW("TaskbarCreated")
TOOLTIP = "Funke"


class Tray:
    """Tray-Icon + Menü. handlers werden ins MessageWindow eingetragen (vor dessen start())."""

    def __init__(self, msgwin, icon_path, get_state, get_model, on_pick, on_click=None, menu_flag=None, log=None):
        self.msgwin = msgwin
        self.icon_path = str(icon_path)
        self.get_state = get_state          # () -> {hidden, autostart, …} fürs Notmenü
        self.get_model = get_model          # () -> Schnappschuss aus JS oder None
        self.on_pick = on_pick              # (id, py) -> None
        self.on_click = on_click or (lambda: None)
        self.menu_flag = menu_flag or (lambda open_: None)   # Shared.menu_open setzen
        self.log = log
        self.hicon = None
        self.added = False
        self.menu_busy = False
        msgwin.handlers.update({
            WM_TRAY: self._on_tray,
            TASKBAR_CREATED: lambda *_: self.add(),
        })

    # ------------------------------------------------------------ Icon

    def _load_icon(self):
        cx, cy = user32.GetSystemMetrics(SM_CXSMICON), user32.GetSystemMetrics(SM_CYSMICON)
        h = user32.LoadImageW(None, self.icon_path, IMAGE_ICON, cx, cy, LR_LOADFROMFILE)
        if h:
            return h, True
        if self.log:
            self.log.warning("Tray-Icon %s nicht ladbar – Standard-Icon", self.icon_path)
        return user32.LoadIconW(None, ctypes.c_void_p(IDI_APPLICATION)), False

    def _data(self, flags=0):
        nid = NOTIFYICONDATAW()
        nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
        nid.hWnd = self.msgwin.hwnd
        nid.uID = 1
        nid.uFlags = flags
        nid.uCallbackMessage = WM_TRAY
        nid.hIcon = self.hicon
        nid.szTip = TOOLTIP
        return nid

    def notify(self, title, message):
        if not self.added or not self.msgwin.hwnd:
            return False
        nid = self._data(NIF_INFO)
        nid.szInfoTitle = self._fit_text(title, 63)
        nid.szInfo = self._fit_text(message, 255)
        nid.dwInfoFlags = NIIF_INFO
        return bool(shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)))

    @staticmethod
    def _fit_text(value, limit):
        text = str(value)
        while len(text.encode("utf-16-le")) // 2 > limit:
            text = text[:-1]
        return text

    def add(self):
        """Icon eintragen (auch nach Explorer-Neustart). True = sichtbar."""
        if not self.msgwin.hwnd:
            return False
        if self.hicon is None:
            self.hicon, self._own_icon = self._load_icon()
        nid = self._data(NIF_MESSAGE | NIF_ICON | NIF_TIP)
        ok = bool(shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid)))
        if not ok:   # nach TaskbarCreated kann es noch eingetragen sein
            ok = bool(shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)))
        self.added = ok
        if self.log:
            self.log.info("Tray-Icon %s", "da" if ok else f"fehlgeschlagen (Fehler {ctypes.get_last_error()})")
        return ok

    def remove(self):
        if self.added and self.msgwin.hwnd:
            nid = self._data()
            shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(nid))
        self.added = False
        if self.hicon and getattr(self, "_own_icon", False):
            user32.DestroyIcon(self.hicon)
        self.hicon = None

    # ------------------------------------------------------------ Menü

    def _on_tray(self, wparam, lparam):
        event = lparam & 0xFFFF
        if event == WM_LBUTTONUP:
            self._run(self.on_click)
        elif event == WM_RBUTTONUP:
            self._show_menu()
        elif event == NIN_BALLOONUSERCLICK:
            self._run(lambda: self.on_pick("work/list", None))

    @staticmethod
    def _build(entries):
        """Natives (Unter-)Menü aus native_plan-Einträgen. Untermenüs hängen am Eltern-Menü
        (DestroyMenu auf das oberste räumt alles ab)."""
        hmenu = user32.CreatePopupMenu()
        for flags, cmd, text, children in entries:
            if flags & MF_POPUP:
                hsub = Tray._build(children)
                if not user32.AppendMenuW(hmenu, flags, hsub, text):
                    user32.DestroyMenu(hsub)
            else:
                user32.AppendMenuW(hmenu, flags, cmd, text)
        return hmenu

    def _show_menu(self):
        if self.menu_busy:
            return
        self.menu_busy = True
        hwnd = self.msgwin.hwnd
        hmenu = None
        cmd, ids = 0, {}
        try:
            self.menu_flag(True)                          # schließt auch das Radialmenü
            model = self.get_model() or fallback_model(self.get_state())
            entries, ids = native_plan(model)
            hmenu = self._build(entries)
            if ids.get(1, (None,))[0] == "settings":
                user32.SetMenuDefaultItem(hmenu, 1, 0)    # „Einstellungen…“ fett
            pt = wintypes.POINT()
            user32.GetCursorPos(ctypes.byref(pt))
            user32.SetForegroundWindow(hwnd)              # sonst schließt das Menü nicht beim Wegklicken
            cmd = user32.TrackPopupMenuEx(hmenu, TPM_RIGHTBUTTON | TPM_RETURNCMD, pt.x, pt.y, hwnd, None)
            user32.PostMessageW(hwnd, WM_NULL, 0, 0)
        finally:
            if hmenu:
                user32.DestroyMenu(hmenu)
            self.menu_flag(False)
            self.menu_busy = False
        if cmd in ids:
            item_id, py = ids[cmd]
            self._run(lambda: self.on_pick(item_id, py))

    def _run(self, fn):
        def safe():
            try:
                fn()
            except Exception:
                if self.log:
                    self.log.exception("Fehler bei Tray-Befehl")
        threading.Thread(target=safe, daemon=True, name="tray-cmd").start()
