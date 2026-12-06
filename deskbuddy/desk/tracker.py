"""Desk-Tracker (60 Hz): Zeiger → Blick, Klick-Durchlass, Ziehen, DPI/Größe, Vollbild.

Liest den Zeiger, schickt cursor/desk/drag über den Hub, schaltet
WS_EX_TRANSPARENT nur bei Zustandswechsel und bewegt das Fenster beim
Ziehen. Alle Fensteraufrufe sind asynchron (SWP_ASYNCWINDOWPOS) bzw.
reine Stil-Bits – kein evaluate_js, kein Warten auf den GUI-Thread.
"""

import threading
import time

from .. import config
from . import geometry, state, winstyle


class Tracker:
    def __init__(self, hub, shared, hwnd, log, store, click_through=True, on_fullscreen=None):
        self.hub = hub
        self.shared = shared
        self.hwnd = hwnd
        self.log = log
        self.store = store                # dict aus state.load(), wird hier gepflegt
        self.click_through = click_through
        self.interactive = None           # None = noch nie gesetzt
        self.dragging = False
        self.grab = (0, 0)                # Zeiger − Fensterursprung beim Losziehen
        self.drag_origin = None           # zuletzt angefahrenes Ziel (Fenster folgt asynchron)
        self.vel = [0.0, 0.0]
        self.last_origin = None
        self.last_t = None
        self.last_cursor = None
        self.last_desk = None
        self.prev_buttons = False         # Taste im letzten Takt gedrückt (Klick neben das Radialmenü)
        self.scale = None
        self.on_fullscreen = on_fullscreen   # (aktiv) -> None, alle FULLSCREEN_POLL_S geprüft
        self.fullscreen = False
        self.fs_at = None
        self._stop = threading.Event()
        self._thread = None

    # ------------------------------------------------------------ Lebenszyklus

    def start(self):
        self._thread = threading.Thread(target=self._run, daemon=True, name="tracker")
        self._thread.start()

    def stop(self):
        self._stop.set()

    def _run(self):
        period = 1 / config.TRACK_HZ
        while not self._stop.is_set():
            t0 = time.perf_counter()
            try:
                self.tick(t0)
            except Exception:
                self.log.exception("Tracker-Fehler")
                self._stop.wait(1)
            self._stop.wait(max(0.0, period - (time.perf_counter() - t0)))

    # ------------------------------------------------------------ Hilfen

    def u_l(self):
        return config.DESK_SIZES.get(self.shared.size, config.DESK_SIZES[config.DESK_SIZE_DEFAULT])

    def head_center_phys(self, origin, scale):
        return geometry.head_center(origin[0], origin[1], self.u_l(), scale)

    def resize_keep_head(self, origin, old_scale, new_scale, size_key=None):
        """Neue Größe (DPI oder Einstellung), Kopfmitte bleibt, wo sie ist."""
        cx, cy = geometry.head_center(origin[0], origin[1], self.u_l(), old_scale)
        if size_key:
            with self.shared.lock:
                self.shared.size = size_key
                self.shared.head_box = None     # JS meldet nach resize neu
        u = self.u_l()
        w, h = geometry.window_size(u, new_scale)
        x, y = geometry.origin_for_head(cx, cy, u, new_scale)
        x, y = geometry.clamp_pos(x, y, u, new_scale, winstyle.work_area_at(cx, cy))
        winstyle.place(self.hwnd, x, y, w, h)
        return (x, y)

    def save_position(self, origin, scale):
        cx, cy = self.head_center_phys(origin, scale)
        self.store["head"] = [round(cx), round(cy)]
        self.store["size"] = self.shared.size
        state.save(self.store)

    def check_fullscreen(self, head_center):
        """Vollbild-Anwendung (Spiel, Video, Präsentation) auf Funkes Monitor?"""
        fg = winstyle.foreground_info()
        if fg is None:
            return geometry.fullscreen_hide(winstyle.notification_state(), False, "", None, None, False)
        fg_hwnd, cls, rect, mon_rect, hmon, own = fg
        own = own or fg_hwnd == self.hwnd
        same = hmon == winstyle.monitor_at(*head_center)
        return geometry.fullscreen_hide(winstyle.notification_state(), own, cls, rect, mon_rect, same)

    # ------------------------------------------------------------ Takt

    def tick(self, now):
        hwnd = self.hwnd
        pt = winstyle.cursor_pos()
        origin = self.drag_origin if self.dragging and self.drag_origin else winstyle.client_origin(hwnd)
        scale = winstyle.window_scale(hwnd)

        # DPI-Wechsel (anderer Monitor) oder neue Größe → Fenster anpassen
        size_req = self.shared.take("size_req")
        if size_req == self.shared.size:
            size_req = None
        if (self.scale is not None and scale != self.scale) or size_req:
            origin = self.resize_keep_head(origin, self.scale or scale, scale, size_req)
            if self.dragging:
                self.grab = (pt[0] - origin[0], pt[1] - origin[1])
                self.drag_origin = origin
            if size_req:
                self.save_position(origin, scale)
                self.log.info("Größe %s", size_req)
        self.scale = scale
        u = self.u_l()

        # Ziehen
        cmd = self.shared.take("drag_cmd")
        if cmd == "start" and not self.dragging:
            self.dragging = True
            self.grab = (pt[0] - origin[0], pt[1] - origin[1])
            self.drag_origin = origin
            self.vel = [0.0, 0.0]
        elif self.dragging and (cmd in ("end", "cancel") or not winstyle.primary_button_down()):
            self.dragging = False
            self.drag_origin = None
            self.hub.publish("drag", {"active": False, "vx": round(self.vel[0]), "vy": round(self.vel[1])})
            self.save_position(origin, scale)
        if self.dragging:
            tx, ty = pt[0] - self.grab[0], pt[1] - self.grab[1]
            hcx, hcy = geometry.head_center(tx, ty, u, scale)
            tx, ty = geometry.clamp_pos(tx, ty, u, scale, winstyle.work_area_at(hcx, hcy))
            if (tx, ty) != origin:
                winstyle.move(hwnd, tx, ty)
                origin = self.drag_origin = (tx, ty)

        # Fenstergeschwindigkeit (CSS px/s), geglättet
        if self.last_origin is not None and self.last_t is not None:
            dt = now - self.last_t
            if dt > 0:
                for i in (0, 1):
                    sample = (origin[i] - self.last_origin[i]) / dt / scale if self.dragging else 0.0
                    self.vel[i] = geometry.ema(self.vel[i], sample, dt)
        self.last_origin, self.last_t = origin, now
        if self.dragging:
            self.hub.publish("drag", {"active": True, "vx": round(self.vel[0]), "vy": round(self.vel[1])},
                             latest_only=True)

        # Blick
        if (pt, origin) != self.last_cursor:
            self.last_cursor = (pt, origin)
            self.hub.publish("cursor", geometry.cursor_payload(pt, origin, scale, winstyle.virtual_screen()),
                             latest_only=True)
        hcx, hcy = geometry.head_center(origin[0], origin[1], u, scale)
        work = winstyle.work_area_at(hcx, hcy)
        desk = geometry.desk_payload(origin, scale, work)
        if desk != self.last_desk:
            self.last_desk = desk
            self.hub.publish("desk", desk, remember=True)

        # Vollbild (alle FULLSCREEN_POLL_S, nicht beim Ziehen)
        if self.on_fullscreen and not self.dragging and (
                self.fs_at is None or now - self.fs_at >= config.FULLSCREEN_POLL_S):
            self.fs_at = now
            active = self.check_fullscreen((hcx, hcy))
            if active != self.fullscreen:
                self.fullscreen = active
                self.on_fullscreen(active)

        # Klick-Durchlass
        if not self.click_through:
            return
        with self.shared.lock:
            box = self.shared.head_box
            menu_open = self.shared.menu_open
            shapes = self.shared.radial_shapes
        if box:
            head = geometry.head_rect_from_css(origin, scale, box)
        else:
            head = geometry.head_rect(origin[0], origin[1], u, scale)
        buttons = winstyle.buttons_down()
        radial = win = None
        if shapes is not None:
            radial = geometry.shapes_phys(origin, scale, shapes)
            w, h = geometry.window_size(u, scale)
            win = (origin[0], origin[1], origin[0] + w, origin[1] + h)
        want = geometry.want_interactive(pt, head, buttons, self.dragging, menu_open, bool(self.interactive),
                                         radial, work if radial is not None else None, win)
        if shapes is not None and buttons and not self.prev_buttons and not want:
            # Taste neu gedrückt neben dem offenen Radialmenü: Menü zu, Fenster bleibt durchlässig, Klick geht durch
            with self.shared.lock:
                if self.shared.radial_shapes is shapes:
                    self.shared.radial_shapes = None
            self.hub.publish("menu", {"close": "outside"})
        self.prev_buttons = buttons
        ex = winstyle.get_ex(hwnd)
        through_now = bool(ex & winstyle.WS_EX_TRANSPARENT) and bool(ex & winstyle.WS_EX_LAYERED)
        if want != self.interactive or through_now == want:
            # Wechsel – oder jemand (WinForms) hat die Bits zurückgesetzt
            winstyle.set_click_through(hwnd, not want)
            self.interactive = want
