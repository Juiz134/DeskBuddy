"""Das Desk-Fenster: Funke frei schwebend auf dem Desktop (pywebview + WebView2).

Lädt immer http://127.0.0.1:8787/?desk (feste Origin → localStorage bleibt).
Fenster wird rahmenlos, transparent, immer oben und ohne Fokus erzeugt; in
on_started werden Stile, Position und DWM-Transparenz nachgezogen und der
Tracker gestartet. Dazu: Tray-Icon + Menü (tray.py), Einstellungsfenster
(/?panel), Ausblenden (Nutzer bzw. Vollbild), Beenden mit Abschied, Autostart.
"""

import threading

from .. import config
from . import autostart, geometry, state, winstyle
from .api import ACTIONS, DeskApi, Shared
from .menu import PY_COMMANDS
from .msgwin import (WM_DISPLAYCHANGE, WM_DWMCOMPOSITIONCHANGED, WM_HOTKEY, WM_SETTINGCHANGE, WM_THEMECHANGED,
                     WM_WTSSESSION_CHANGE, WTS_SESSION_UNLOCK, MessageWindow, ctypes, user32)
from .tracker import Tracker
from .tray import Tray
from ..work_items import WorkItems, WorkItemsError

TITLE = "Funke"
PANEL_TITLE = "Funke – Einstellungen"
ICON = config.WEB_DIR / "funke.ico"
BYE_S = 1.4          # Abschied (Szene bye: winken, absinken 1.2 s), dann Fenster zu
WORK_HOTKEY_ID = 1
MOD_ALT, MOD_CONTROL, MOD_NOREPEAT = 0x0001, 0x0002, 0x4000
VK_SPACE = 0x20
REMINDER_POLL_S = 10
REMINDER_RETRY_S = 60


def start_geometry(store):
    """Physische Startlage (x, y, w, h) aus desk.json oder Standardplatz."""
    u = config.DESK_SIZES[store["size"]]
    head = store.get("head")
    if head and winstyle.on_any_monitor(*head):
        cx, cy = head
        scale = winstyle.monitor_scale_at(cx, cy)
        x, y = geometry.origin_for_head(cx, cy, u, scale)
        x, y = geometry.clamp_pos(x, y, u, scale, winstyle.work_area_at(cx, cy))
    else:
        work = winstyle.primary_work_area()
        scale = winstyle.monitor_scale_at(work[0], work[1])
        x, y = geometry.default_pos(work, u, scale)
    w, h = geometry.window_size(u, scale)
    return x, y, w, h


class DeskWindow:
    def __init__(self, hub, log, debug=False, opaque=False):
        self.hub = hub
        self.log = log
        self.debug = debug
        self.opaque = opaque
        self.tray_ok = False            # nur mit Tray-Icon: kein Taskleisten-Knopf
        self.store = state.load()
        self.work_items = WorkItems(config.WORK_ITEMS_FILE)
        self.shared = Shared(self.store["size"])
        self.shared.hidden = self.store["hidden"]
        self.shared.autostart = autostart.refresh()     # Pfade nachziehen, falls verschoben
        self.api = DeskApi(hub, self.shared, log, on_command=self.command, on_radial=self._on_radial,
                           work_items=self.work_items)
        self._prev_fg = None            # Vordergrundfenster vor dem Radialmenü
        self._radial_open = False       # radial(True) kommt bei jedem neuen Layout – nur der erste zählt
        self.window = None
        self.panel = None               # Einstellungsfenster (beim ersten Öffnen erzeugt)
        self._panel_lock = threading.Lock()
        self.hwnd = None
        self.tracker = None
        self.msgwin = None
        self.tray = None
        self.auto_hidden = False        # Vollbild-Anwendung im Vordergrund
        self.shown = None               # zuletzt gesetzte Sichtbarkeit
        self.quitting = False
        self._reminder_stop = threading.Event()
        self._hotkey_registered = False
        self.geom = start_geometry(self.store)

    # ------------------------------------------------------------ Start

    def run(self):
        """Blockiert im Haupt-Thread, bis das Fenster geschlossen ist."""
        import webview

        self._start_msgwin()
        threading.Thread(target=self._reminder_loop, daemon=True, name="work-reminders").start()
        x, y, w, h = self.geom
        # WinForms rechnet logische Angaben beim Erzeugen mit dem Maßstab des
        # Hauptmonitors um; exakt gesetzt wird danach in _on_started.
        ps = winstyle.monitor_scale_at(0, 0)
        self.window = webview.create_window(
            TITLE, url=f"http://{config.HOST}:{config.PORT}/?desk", js_api=self.api,
            width=round(w / ps), height=round(h / ps), x=round(x / ps), y=round(y / ps),
            min_size=(40, 40), transparent=not self.opaque, frameless=True, on_top=True,
            easy_drag=False, focus=False, resizable=False, shadow=False, background_color="#000000")
        self.window.events.closing += self._on_main_closing
        config.WEBVIEW_DIR.mkdir(parents=True, exist_ok=True)
        try:
            webview.start(self._on_started, private_mode=False, storage_path=str(config.WEBVIEW_DIR),
                          gui="edgechromium", debug=self.debug, icon=str(ICON) if ICON.is_file() else None)
        finally:
            self._reminder_stop.set()
            self.stop()          # Tray-Icon weg, auch nach Fehlern

    def stop(self):
        self._reminder_stop.set()
        if self._hotkey_registered and self.msgwin and self.msgwin.hwnd:
            from .msgwin import user32
            user32.UnregisterHotKey(self.msgwin.hwnd, WORK_HOTKEY_ID)
            self._hotkey_registered = False
        if self.tracker:
            self.tracker.stop()
        if self.tray:
            self.tray.remove()
        if self.msgwin:
            self.msgwin.stop()

    def _start_msgwin(self):
        """System-Nachrichten + Tray-Icon + Menü (eigener Thread). Ohne Tray: Taskleisten-Knopf."""
        self.msgwin = MessageWindow({
            WM_THEMECHANGED: lambda *_: self._reapply(),
            WM_SETTINGCHANGE: lambda *_: self._reapply(),
            WM_DWMCOMPOSITIONCHANGED: lambda *_: self._reapply(),
            WM_WTSSESSION_CHANGE: lambda wp, _: wp == WTS_SESSION_UNLOCK and self._reapply(),
            WM_DISPLAYCHANGE: lambda *_: self._clamp_to_screen(),
            WM_HOTKEY: lambda *_: threading.Thread(
                target=self.open_work, args=("task",), daemon=True, name="work-hotkey").start(),
        }, log=self.log)
        self.tray = Tray(self.msgwin, ICON, get_state=self.menu_state, get_model=self.menu_model,
                         on_pick=self.menu_pick,
                         on_click=lambda: self.command("show" if self.shared.hidden else "hide"),
                         menu_flag=self._set_menu_open, log=self.log)
        if not self.msgwin.start():
            self.log.warning("System-Nachrichtenfenster nicht verfügbar – kein Tray, kein Menü")
            return
        self._hotkey_registered = bool(user32.RegisterHotKey(
            self.msgwin.hwnd, WORK_HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_SPACE))
        if not self._hotkey_registered:
            self.log.warning("Tastenkürzel Strg+Alt+Leertaste nicht verfügbar (Fehler %d)",
                             ctypes.get_last_error())
        self.tray_ok = self.tray.add()

    def _on_started(self):
        win = self.window
        if not win.events.shown.wait(30):
            self.log.error("Fenster wurde nicht angezeigt")
            return
        try:
            self.hwnd = int(win.native.Handle.ToInt64())
        except Exception as e:
            self.log.warning("Handle über native nicht greifbar (%r), suche per Titel", e)
            self.hwnd = winstyle.find_own_window(TITLE)
        if not self.hwnd:
            self.log.error("Fenster-Handle nicht gefunden – kein Klick-Durchlass")
            return
        hwnd = self.hwnd
        if not self.opaque:
            self._paint_form_black()
            ok = winstyle.apply_transparency(hwnd)
            winstyle.make_layered(hwnd)
            winstyle.set_click_through(hwnd, True)
            self.log.info("Transparenz %s", "an" if ok else "DWM-Fehler")
        if self.tray_ok:
            winstyle.make_tool_window(hwnd)
        x, y, w, h = self.geom
        winstyle.place(hwnd, x, y, w, h)

        self.tracker = Tracker(self.hub, self.shared, hwnd, self.log, self.store,
                               click_through=not self.opaque, on_fullscreen=self._on_fullscreen)
        self.tracker.start()

        # Nach dem ersten Laden zeigt pywebview transparente Fenster (Navigating-Hack)
        # selbst an – danach Lage noch einmal festziehen und ggf. ausblenden.
        win.events.loaded.wait(30)
        winstyle.place(hwnd, x, y, w, h)
        self._apply_visibility(force=True)
        self.log.info("Funke-Fenster bereit (%d,%d %dx%d, Größe %s, %s, Tray %s)", x, y, w, h,
                      self.shared.size, "ausgeblendet" if self.shared.hidden else "sichtbar",
                      "an" if self.tray_ok else "aus")

    # ------------------------------------------------------------ Hilfen

    def _paint_form_black(self):
        """WinForms-Formular schwarz: Alpha 0 + Schwarz = unsichtbar (Spike-Ergebnis).

        Sonst scheint die Standardfarbe (240,240,240) additiv durch – Funke
        stünde in einem fast weißen Kasten.
        """
        try:
            from System import Action
            from System.Drawing import Color
            form = self.window.native
            form.Invoke(Action(lambda: setattr(form, "BackColor", Color.Black)))
        except Exception:
            self.log.exception("Formular nicht schwarz – Transparenz evtl. milchig")

    def _reapply(self):
        """Transparenz nach Themawechsel/Entsperren erneuern (pywebview setzt sonst Mica)."""
        if self.opaque or not self.hwnd:
            return
        winstyle.apply_transparency(self.hwnd)
        for delay in (0.5, 2.0):     # pywebview reagiert selbst etwas später aufs Thema
            t = threading.Timer(delay, winstyle.apply_transparency, (self.hwnd,))
            t.daemon = True
            t.start()

    def _clamp_to_screen(self):
        if not self.hwnd:
            return
        x, y = winstyle.client_origin(self.hwnd)
        scale = winstyle.window_scale(self.hwnd)
        u = config.DESK_SIZES[self.shared.size]
        cx, cy = geometry.head_center(x, y, u, scale)
        nx, ny = geometry.clamp_pos(x, y, u, scale, winstyle.work_area_at(cx, cy))
        if (nx, ny) != (x, y):
            winstyle.move(self.hwnd, nx, ny)

    # ------------------------------------------------------------ Zeigen / Ausblenden

    def show(self, visible=True):
        """Zeigen/Ausblenden durch den Nutzer (Menü, Tray, Zweitstart); wird gemerkt."""
        hidden = not visible
        if self.shared.hidden != hidden:
            self.shared.hidden = hidden
            self.store["hidden"] = hidden
            state.save(self.store)
        self._apply_visibility()

    def _on_fullscreen(self, active):
        """Vom Tracker: Vollbild-Anwendung im Vordergrund → Funke weg (getrennt vom Nutzerwunsch)."""
        if active != self.auto_hidden:
            self.auto_hidden = active
            self.log.info("Vollbild %s", "erkannt – Funke ausgeblendet" if active else "vorbei")
            self._apply_visibility()

    @property
    def visible(self):
        return not self.shared.hidden and not self.auto_hidden

    def _apply_visibility(self, force=False):
        """Fenster ohne Fokusklau zeigen/ausblenden; JS pausiert dann das Zeichnen."""
        if not self.hwnd:
            return
        visible = self.visible
        if visible != self.shown or force:
            self.shown = visible
            winstyle.show(self.hwnd, visible)
        self.hub.publish("visibility", {"visible": visible, "hidden": self.shared.hidden}, remember=True)

    # ------------------------------------------------------------ Menü und Befehle

    def _set_menu_open(self, open_):
        """Natives Tray-Menü auf/zu. Beim Öffnen schließt das Radialmenü."""
        with self.shared.lock:
            self.shared.menu_open = open_
            radial = self.shared.radial_shapes is not None
            if open_:
                self.shared.radial_shapes = None
        if open_ and radial:
            self.hub.publish("menu", {"close": "tray"})

    def menu_state(self):
        with self.shared.lock:
            st = dict(self.shared.menu_state)
            st.update(hidden=self.shared.hidden, autostart=self.shared.autostart)
        return st

    def menu_model(self):
        """Tray-Menü-Schnappschuss aus JS (oder None → Notmenü)."""
        with self.shared.lock:
            return self.shared.menu_model

    def menu_pick(self, item_id, py=None):
        """Wahl im Tray-Menü: Python-Befehl (py) selbst ausführen, sonst ans Buddy-Fenster (SSE menuPick)."""
        if py:
            if py not in PY_COMMANDS:
                return False
            name, _, arg = py.partition(":")
            return self.command(name, arg or None)
        work_items = {"work/list": "all", "work/task": "task", "work/note": "note"}
        if item_id in work_items:
            self.open_work(work_items[item_id])
            return True
        self.hub.publish("menuPick", {"id": item_id})
        return True

    def _on_radial(self, open_):
        """Radialmenü auf: Fenster aktivieren (Esc/Tastatur), zu: vorheriges Fenster zurück."""
        if not config.RADIAL_TAKE_FOCUS or not self.hwnd or open_ == self._radial_open:
            return
        self._radial_open = open_
        if open_:
            self._prev_fg = winstyle.foreground()
            ok = self._prev_fg == self.hwnd or winstyle.activate(self.hwnd)
            self.log.info("Radialmenü auf – Fokus %s", "da" if ok else "verweigert")
        else:
            prev, self._prev_fg = self._prev_fg, None
            if winstyle.foreground() == self.hwnd and prev and prev != self.hwnd and winstyle.is_window(prev):
                winstyle.activate(prev)

    def command(self, name, arg=None):
        """Menü, Tray und Einstellungsfenster landen hier. Gibt True zurück, wenn bekannt."""
        if name in ACTIONS:
            if name in ("workOpen", "workTask", "workNote"):
                self.open_work({"workOpen": "all", "workTask": "task", "workNote": "note"}[name])
                return True
            if name in ("breathe", "focusStart") and self.shared.hidden:
                self.show(True)            # Atem/Fokus mit unsichtbarer Funke ergibt keinen Sinn
            with self.shared.lock:          # Menü gleich richtig, bis JS den Stand meldet
                if name in ("focusStart", "focusStop"):
                    self.shared.menu_state["focus"] = name == "focusStart"
                if name in ("sleep", "wake"):
                    self.shared.menu_state["asleep"] = name == "sleep"
            self.hub.publish("action", {"name": name, "arg": arg})
        elif name == "settings":
            self.open_settings()
        elif name == "work":
            self.open_work(arg if arg in ("task", "note") else "all")
        elif name in ("hide", "show"):
            self.show(name == "show")
        elif name == "size":
            if arg not in config.DESK_SIZES:
                return False
            with self.shared.lock:
                self.shared.size_req = arg
            self.hub.publish("setting", {"key": "size", "value": arg})
        elif name == "autostart":
            on = (not self.shared.autostart) if arg is None else bool(arg)
            ok = autostart.set_enabled(on)
            self.shared.autostart = autostart.is_enabled()
            self.log.info("Autostart %s%s", "an" if self.shared.autostart else "aus", "" if ok else " (Fehler)")
            self.hub.publish("setting", {"key": "autostart", "value": self.shared.autostart})
        elif name == "quit":
            self.quit()
        else:
            return False
        return True

    def open_work(self, kind="all"):
        with self.shared.lock:
            self.shared.work_request = kind
        self.open_settings()
        self.hub.publish("workRequest", {"kind": kind})

    def _reminder_loop(self):
        while not self._reminder_stop.wait(REMINDER_POLL_S):
            with self.shared.lock:
                focus = bool(self.shared.menu_state.get("focus"))
                hidden = self.shared.hidden
            if focus or hidden or self.auto_hidden or self.quitting or not self.tray_ok:
                continue
            try:
                due = self.work_items.due_reminders()
            except WorkItemsError as exc:
                self.log.error("Aufgabenerinnerungen konnten nicht geprüft werden: %s", exc)
                self._reminder_stop.wait(REMINDER_RETRY_S)
                continue
            if due:
                task = due[0]
                if self.tray and self.tray.notify("Funke erinnert dich", task["text"]):
                    try:
                        if self.work_items.mark_reminded(task["id"]):
                            self.hub.publish("workItemsChanged", {})
                            self.hub.publish("workReminder", {"id": task["id"]})
                    except WorkItemsError as exc:
                        self.log.error("Aufgabenerinnerung konnte nicht gespeichert werden: %s", exc)
                        self._reminder_stop.wait(REMINDER_RETRY_S)
                else:
                    self.log.warning("Aufgabenerinnerung konnte nicht als Windows-Hinweis angezeigt werden")
                    self._reminder_stop.wait(REMINDER_RETRY_S)

    # ------------------------------------------------------------ Einstellungsfenster

    def open_settings(self):
        """Zweites, normales Fenster mit dem Sheet (/?panel). Schließen = verstecken."""
        import webview
        with self._panel_lock:
            if self.quitting:
                return
            if self.panel is None:
                self.panel = webview.create_window(
                    PANEL_TITLE, url=f"http://{config.HOST}:{config.PORT}/?panel", js_api=self.api,
                    width=400, height=720, min_size=(340, 420), resizable=True, on_top=False,
                    background_color="#0B0C10")
                if self.panel is None:
                    self.log.error("Einstellungsfenster ließ sich nicht öffnen")
                    return
                self.panel.events.closing += self._on_panel_closing
                self.log.info("Einstellungsfenster geöffnet")
                return
        try:
            if winstyle.is_minimized(int(self.panel.native.Handle.ToInt64())):
                self.panel.restore()
        except Exception:
            pass
        self.panel.show()           # Show + Activate

    def hide_settings(self):
        if self.panel is not None:
            self.panel.hide()

    def _on_panel_closing(self):
        if self.quitting:
            return True
        # im GUI-Thread: nicht blockieren, nur verstecken lassen
        threading.Thread(target=self.hide_settings, daemon=True, name="panel").start()
        return False

    # ------------------------------------------------------------ Beenden

    def _on_main_closing(self):
        """Alt+F4/WM_CLOSE aufs Funke-Fenster: derselbe Weg wie „Beenden“ (mit Abschied)."""
        if self.quitting:
            return True
        threading.Thread(target=self.quit, daemon=True, name="quit").start()
        return False

    def quit(self):
        """Abschied (SSE action bye), nach BYE_S beide Fenster zu → webview.start kehrt zurück."""
        if self.quitting:
            return
        self.quitting = True
        self.log.info("Beenden …")
        if self.hwnd and self.visible:
            self.hub.publish("action", {"name": "bye", "arg": None})
            t = threading.Timer(BYE_S, self._destroy)
            t.daemon = True
            t.start()
        else:
            self._destroy()

    def _destroy(self):
        for w in (self.panel, self.window):
            if w is None:
                continue
            try:
                w.destroy()
            except Exception:
                self.log.exception("Fenster ließ sich nicht schließen")
