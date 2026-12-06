"""JS → Python: Methoden, die die Web-App über window.pywebview.api aufruft.

pywebview ruft sie in eigenen Threads auf. Sie schreiben nur in den
lock-geschützten Zustand (Shared) oder schicken Ereignisse über den Hub –
alles Fensterseitige erledigt der Tracker in seinem Takt.
Im normalen Browser fehlt window.pywebview; dort ist das alles still aus.
"""

import json
import math
import threading

from .. import __version__, config
from . import menu

DRAG_PHASES = ("start", "end", "cancel")
ACTIONS = ("breathe", "focusStart", "focusStop", "sleep", "wake", "bye",
           "workOpen", "workTask", "workNote")                              # gehen als SSE action ans Fenster
COMMANDS = ("settings", "hide", "show", "quit")                            # erledigt Python (DeskWindow)
SETTING_SOURCES = ("desk", "panel")      # wer eine Einstellung geändert hat (Radialmenü / Einstellungsfenster)
MAX_SHAPES = 16
MAX_COORD = 10000


class Shared:
    """Gemeinsamer Zustand zwischen DeskApi (pywebview-Threads) und Tracker."""

    def __init__(self, size=config.DESK_SIZE_DEFAULT):
        self.lock = threading.Lock()
        self.head_box = None        # (cx, cy, w, h) CSS px relativ zum Fenster, von JS
        self.drag_cmd = None        # 'start' | 'end' | 'cancel' (vom Tracker abgeholt)
        self.menu_open = False      # natives Tray-Menü offen
        self.menu_state = {}        # {focus, asleep, focusMin} – von JS (status)
        self.radial_shapes = None   # Radialmenü offen: [('c', cx, cy, r) | ('r', l, t, r, b)] in CSS px
        self.menu_model = None      # Tray-Menü-Schnappschuss aus JS (menu.clean_model)
        self.size = size
        self.size_req = None        # neue Größe, vom Tracker umgesetzt
        self.autostart = False
        self.hidden = False         # vom Nutzer ausgeblendet (nicht: Vollbild)
        self.work_request = None    # einmaliger Schnellzugriff fürs Einstellungsfenster

    def take(self, name):
        with self.lock:
            v = getattr(self, name)
            setattr(self, name, None)
            return v


def _finite(*vals):
    return all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
               for v in vals)


def _shapes(shapes):
    """JS-Formen prüfen → Liste aus ('c', cx, cy, r) / ('r', l, t, r, b) oder None (dann gar nicht)."""
    if not isinstance(shapes, list) or not 0 < len(shapes) <= MAX_SHAPES:
        return None
    out = []
    for s in shapes:
        if not isinstance(s, dict) or len(s) != 1:
            return None
        kind, vals = next(iter(s.items()))
        want = {"c": 3, "r": 4}.get(kind)
        if want is None or not isinstance(vals, list) or len(vals) != want:
            return None
        if not _finite(*vals) or any(abs(v) > MAX_COORD for v in vals):
            return None
        vals = [float(v) for v in vals]
        if kind == "c" and vals[2] <= 0:
            return None
        if kind == "r" and (vals[2] <= vals[0] or vals[3] <= vals[1]):
            return None
        out.append((kind, *vals))
    return out


class DeskApi:
    # Alles mit _ sieht JS nicht (pywebview stellt nur öffentliche Namen bereit).

    def __init__(self, hub, shared, log, on_command=None, on_radial=None, work_items=None):
        self._hub = hub
        self._shared = shared
        self._log = log
        self._on_command = on_command    # (name, arg) -> bool: Menü-/Fensterbefehle
        self._on_radial = on_radial      # (open) -> None: Fokus holen/zurückgeben
        if work_items is None:
            from ..work_items import WorkItems
            work_items = WorkItems(config.WORK_ITEMS_FILE)
        self._work_items = work_items

    def head(self, cx, cy, w, h):
        """Aktuelle Kopf-Lage (CSS px relativ zum Fenster). JS drosselt selbst."""
        if not _finite(cx, cy, w, h) or w <= 0 or h <= 0:
            return False
        with self._shared.lock:
            self._shared.head_box = (float(cx), float(cy), float(w), float(h))
        return True

    def drag(self, phase):
        """'start' beim Losziehen, 'end' beim Loslassen, 'cancel' bei Abbruch."""
        if phase not in DRAG_PHASES:
            return False
        with self._shared.lock:
            self._shared.drag_cmd = phase
        return True

    def radial(self, open_, shapes=None):
        """Radialmenü auf/zu. shapes: Trefferflächen [{c: [cx, cy, r]} | {r: [l, t, r, b]}] (CSS px)."""
        if not isinstance(open_, bool):
            return False
        clean = None
        if open_:
            clean = _shapes(shapes)
            if clean is None:
                return False
        with self._shared.lock:
            self._shared.radial_shapes = clean
        if self._on_radial:
            self._on_radial(open_)
        return True

    def menu_model(self, model=None):
        """Tray-Menü-Schnappschuss aus web/js/menu/items.js (traySnapshot)."""
        clean = menu.clean_model(model)
        if clean is None:
            return False
        with self._shared.lock:
            self._shared.menu_model = clean
        return True

    def status(self, state=None):
        """Buddy-Fenster meldet Fokus/Schlaf/Fokus-Dauer (fürs Menü und das Einstellungsfenster)."""
        if not isinstance(state, dict):
            return False
        clean = {k: state[k] for k in ("focus", "asleep") if isinstance(state.get(k), bool)}
        if _finite(state.get("focusMin")):
            clean["focusMin"] = int(state["focusMin"])
        with self._shared.lock:
            self._shared.menu_state.update(clean)
            snap = dict(self._shared.menu_state)
        self._hub.publish("status", snap, remember=True)
        return True

    def setting(self, key, value=None, src=None):
        """Aus Einstellungsfenster/Radialmenü: weiterreichen (SSE setting). src: 'desk' | 'panel'."""
        if not isinstance(key, str) or not key:
            return False
        if key == "autostart":
            # gehört Python (Registry); DeskWindow meldet den neuen Wert selbst per SSE
            return bool(self._on_command and self._on_command("autostart", bool(value)))
        if key == "size":
            if value not in config.DESK_SIZES:
                return False
            with self._shared.lock:
                self._shared.size_req = value
        if key == "focusMin":
            try:
                mins = int(value)
            except (TypeError, ValueError):
                return False
            with self._shared.lock:
                self._shared.menu_state["focusMin"] = mins
        payload = {"key": key, "value": value}
        if src in SETTING_SOURCES:
            payload["src"] = src
        self._hub.publish("setting", payload)
        return True

    def action(self, name, arg=None):
        """Aus Menü/Einstellungsfenster: SSE action {name, arg} bzw. Fensterbefehl (COMMANDS)."""
        if name not in ACTIONS and name not in COMMANDS:
            return False
        if self._on_command:
            return bool(self._on_command(name, arg))
        if name not in ACTIONS:
            return False
        self._hub.publish("action", {"name": name, "arg": arg})
        return True

    def get_state(self):
        with self._shared.lock:
            return {"size": self._shared.size, "autostart": self._shared.autostart,
                    "hidden": self._shared.hidden, "version": __version__}

    def get_work_items(self):
        return self._work_items.get()

    def save_work_items(self, data):
        items = self._work_items.replace(data)
        self._hub.publish("workItemsChanged", {})
        return items

    def take_work_request(self):
        with self._shared.lock:
            request = self._shared.work_request
            self._shared.work_request = None
            return request

    def diag(self, d=None):
        """Diagnose aus JS ins Log (z. B. {audio: 'running'})."""
        try:
            text = json.dumps(d, ensure_ascii=False)[:2000]
        except (TypeError, ValueError):
            text = repr(d)[:2000]
        self._log.info("diag %s", text)
        return True
