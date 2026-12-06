"""Menü-Modell (Tray aus JS-Registry), Autostart, Vollbild-Entscheidung, DeskApi-Befehle, DeskWindow-Befehle."""

import logging
import unittest
import uuid
from pathlib import Path
from unittest import mock

from deskbuddy.desk import autostart
from deskbuddy.desk import geometry as g
from deskbuddy.desk import menu
from deskbuddy.desk import tracker as tracker_mod
from deskbuddy.desk.api import DeskApi, Shared
from deskbuddy.hub import Hub

LOG = logging.getLogger("deskbuddy.test")


# Schnappschuss, wie ihn traySnapshot() (web/js/menu/items.js) liefert (gekürzt)
MODEL = [
    {"id": "settings", "label": "Einstellungen…", "py": "settings"},
    {"id": "focus", "label": "Fokus starten", "children": [
        {"id": "focus/15", "label": "15 min", "checked": False},
        {"id": "focus/25", "label": "25 min", "checked": True}]},
    {"id": "look", "label": "Aussehen", "children": [
        {"id": "look/graphite", "label": "Graphit", "checked": True},
        {"sep": True},
        {"id": "look/l", "label": "Groß", "checked": False, "py": "size:l"},
        {"sep": True},
        {"id": "look/costume", "label": "Kostüm", "children": [
            {"id": "look/costume/santa", "label": "Weihnachtsmütze", "checked": False}]}]},
    {"id": "hide", "label": "Ausblenden", "py": "hide"},
    {"sep": True},
    {"id": "autostart", "label": "Mit Windows starten", "checked": False, "py": "autostart"},
    {"id": "quit", "label": "Beenden", "py": "quit"},
]


def ids_of(model):
    out = []
    for n in model:
        out.append("-" if "sep" in n else n["id"])
        if "children" in n:
            out.extend(ids_of(n["children"]))
    return out


class CleanModelTest(unittest.TestCase):
    def test_valid_passes_unchanged(self):
        self.assertEqual(menu.clean_model(MODEL), MODEL)
        self.assertIsNone(menu.clean_model("x"))
        self.assertIsNone(menu.clean_model(None))
        self.assertEqual(menu.clean_model([]), [])

    def test_ids(self):
        bad = ["Settings", "1abc", "a b", "a//b", "a/b/c/d/e", "x" * 49, "", 5, None, "look/ä"]
        model = [{"id": i, "label": "X"} for i in bad] + [{"id": "focus/25", "label": "ok"}]
        self.assertEqual(ids_of(menu.clean_model(model)), ["focus/25"])
        self.assertEqual(ids_of(menu.clean_model([{"id": "a/b/c/d", "label": "X"}])), ["a/b/c/d"])

    def test_depth_four_dropped(self):
        deep = [{"id": "a", "label": "1", "children": [{"id": "a/b", "label": "2", "children": [
            {"id": "a/b/c", "label": "3", "children": [{"id": "a/b/c/d", "label": "4"}]}]}]}]
        clean = menu.clean_model(deep)
        self.assertEqual(ids_of(clean), ["a", "a/b", "a/b/c"])
        self.assertNotIn("children", clean[0]["children"][0]["children"][0])

    def test_max_nodes(self):
        model = [{"id": f"n{i}", "label": "X"} for i in range(60)]
        self.assertEqual(len(menu.clean_model(model)), 48)

    def test_py_allowlist(self):
        model = [{"id": "a", "label": "A", "py": "format"}, {"id": "b", "label": "B", "py": "size:xl"},
                 {"id": "c", "label": "C", "py": "size:s"}, {"id": "d", "label": "D", "py": 1}]
        self.assertEqual(menu.clean_model(model), [{"id": "c", "label": "C", "py": "size:s"}])

    def test_labels(self):
        model = [{"id": "a", "label": "A\nB"}, {"id": "b", "label": "x" * 65}, {"id": "c", "label": ""},
                 {"id": "d", "label": 3}, {"id": "e", "label": "\x85"}, {"id": "f", "label": "x" * 64},
                 {"id": "g", "label": "Töne & Licht", "checked": "ja", "enabled": False}]
        self.assertEqual(menu.clean_model(model), [{"id": "f", "label": "x" * 64},
                                                   {"id": "g", "label": "Töne & Licht", "enabled": False}])

    def test_separators(self):
        S = {"sep": True}
        model = [S, {"id": "a", "label": "A"}, S, S, {"id": "x", "label": "\x00"}, S, {"id": "b", "label": "B"}, S]
        self.assertEqual(ids_of(menu.clean_model(model)), ["a", "-", "b"])
        self.assertEqual(menu.clean_model([S, S]), [])


class NativePlanTest(unittest.TestCase):
    def test_plan(self):
        entries, ids = menu.native_plan(MODEL)
        self.assertEqual(ids[1], ("settings", "settings"))
        self.assertEqual(ids[2], ("focus/15", None))                   # Tiefensuche
        self.assertEqual(ids[4], ("look/graphite", None))
        self.assertEqual(ids[5], ("look/l", "size:l"))
        self.assertEqual(ids[6], ("look/costume/santa", None))
        self.assertEqual(ids[7], ("hide", "hide"))
        self.assertEqual(ids[9], ("quit", "quit"))
        self.assertEqual(len(ids), 9)
        flags, cmd, text, kids = entries[1]
        self.assertTrue(flags & menu.MF_POPUP)
        self.assertEqual((cmd, text, len(kids)), (0, "Fokus starten", 2))
        self.assertEqual(kids[1], (menu.MF_CHECKED, 3, "25 min", None))
        self.assertEqual(entries[2][3][1], (menu.MF_SEPARATOR, 0, None, None))
        self.assertTrue(entries[2][3][4][0] & menu.MF_POPUP)            # Kostüm: Untermenü im Untermenü
        self.assertEqual(entries[4], (menu.MF_SEPARATOR, 0, None, None))

    def test_flags_and_ampersand(self):
        entries, ids = menu.native_plan([{"id": "a", "label": "Töne & Licht", "enabled": False, "checked": True}])
        self.assertEqual(entries, [(menu.MF_GRAYED | menu.MF_CHECKED, 1, "Töne && Licht", None)])


class FallbackModelTest(unittest.TestCase):
    def test_fallback(self):
        m = menu.fallback_model({})
        self.assertEqual(ids_of(m), ["settings", "work", "work/list", "work/task", "work/note",
                                     "hide", "-", "autostart", "quit"])
        self.assertEqual(menu.clean_model(m), m)
        m = menu.fallback_model({"hidden": True, "autostart": True})
        self.assertEqual(ids_of(m), ["settings", "work", "work/list", "work/task", "work/note",
                                     "show", "-", "autostart", "quit"])
        self.assertEqual(m[1]["children"][0]["label"], "Aufgaben & Notizen")
        self.assertEqual(m[2]["label"], "Zeigen")
        self.assertTrue(m[4]["checked"])
        self.assertTrue(all(n.get("py") in menu.PY_COMMANDS for n in m if "py" in n))


class AutostartTest(unittest.TestCase):
    def test_command(self):
        root = Path("C:/Pfad mit Leer/DeskBuddy")
        self.assertEqual(autostart.command(root),
                         f'"{root / ".venv" / "Scripts" / "pythonw.exe"}" "{root / "funke.pyw"}"')
        cmd = autostart.command()
        self.assertTrue(cmd.startswith('"') and cmd.endswith('funke.pyw"'))
        self.assertIn("pythonw.exe", cmd)

    @unittest.skipIf(autostart.winreg is None, "nur Windows")
    def test_registry_roundtrip(self):
        name = "DeskBuddyTest" + uuid.uuid4().hex[:6]
        try:
            self.assertFalse(autostart.is_enabled(name))
            self.assertFalse(autostart.refresh(name))                      # aus bleibt aus
            self.assertTrue(autostart.enable(name, '"x" "alt.pyw"'))
            self.assertEqual(autostart.read(name), '"x" "alt.pyw"')
            self.assertTrue(autostart.refresh(name, cmd='"y" "neu.pyw"'))   # Pfade nachgezogen
            self.assertEqual(autostart.read(name), '"y" "neu.pyw"')
            self.assertTrue(autostart.disable(name))
            self.assertFalse(autostart.is_enabled(name))
            self.assertTrue(autostart.disable(name))                       # zweimal aus: ok
        finally:
            autostart.disable(name)
        self.assertIsNone(autostart.read(name))


class FullscreenTest(unittest.TestCase):
    MON = (0, 0, 2560, 1440)

    def test_table(self):
        f = g.fullscreen_hide
        self.assertTrue(f(3, False, "", None, None, False))                 # D3D-Vollbild
        self.assertTrue(f(4, False, "", None, None, False))                 # Präsentation
        self.assertTrue(f(2, False, "", None, None, False))                 # busy
        self.assertFalse(f(5, False, "Chrome", (0, 0, 2560, 1392), self.MON, True))    # normal
        self.assertTrue(f(5, False, "Chrome", self.MON, self.MON, True))   # F11-Vollbild
        self.assertFalse(f(5, False, "Chrome", self.MON, self.MON, False))  # anderer Monitor
        self.assertFalse(f(5, False, "WorkerW", self.MON, self.MON, True))  # Desktop
        self.assertFalse(f(5, False, "Progman", self.MON, self.MON, True))
        self.assertFalse(f(5, True, "X", self.MON, self.MON, True))         # eigenes Fenster
        self.assertFalse(f(5, False, "X", (-8, -8, 2568, 1400), self.MON, True))   # maximiert
        self.assertFalse(f(None, False, "X", None, None, True))


class TrackerFullscreenTest(unittest.TestCase):
    def test_polls_every_two_seconds(self):
        ws = tracker_mod.winstyle
        fg = {"v": (99, "Game", (0, 0, 1920, 1080), (0, 0, 1920, 1080), 7, False)}
        calls = []
        patches = [
            mock.patch.object(ws, "cursor_pos", lambda: (0, 0)),
            mock.patch.object(ws, "client_origin", lambda h: (1000, 500)),
            mock.patch.object(ws, "window_scale", lambda h: 1.0),
            mock.patch.object(ws, "work_area_at", lambda x, y: (0, 0, 1920, 1040)),
            mock.patch.object(ws, "virtual_screen", lambda: (0, 0, 1920, 1080)),
            mock.patch.object(ws, "monitor_at", lambda x, y, f=2: 7),
            mock.patch.object(ws, "notification_state", lambda: 5),
            mock.patch.object(ws, "foreground_info", lambda: fg["v"]),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        t = tracker_mod.Tracker(Hub(), Shared("m"), 1234, LOG, {}, click_through=False,
                                on_fullscreen=calls.append)
        now = 0.0
        for _ in range(30):
            now += 1 / 60
            t.tick(now)
        self.assertEqual(calls, [True])
        fg["v"] = (99, "Game", (0, 0, 1920, 1040), (0, 0, 1920, 1080), 7, False)
        for _ in range(60):                       # < 2 s seit letzter Prüfung → noch nichts
            now += 1 / 60
            t.tick(now)
        self.assertEqual(calls, [True])
        for _ in range(60):
            now += 1 / 60
            t.tick(now)
        self.assertEqual(calls, [True, False])


class DeskApiCommandTest(unittest.TestCase):
    def setUp(self):
        self.hub = Hub()
        self.client = self.hub.subscribe()
        self.shared = Shared("m")
        self.cmds = []
        self.radials = []
        self.api = DeskApi(self.hub, self.shared, LOG,
                           on_command=lambda n, a=None: self.cmds.append((n, a)) or True,
                           on_radial=self.radials.append)

    def events(self):
        return self.hub.take(self.client, timeout=0.05)

    def test_status(self):
        self.assertTrue(self.api.status({"focus": True, "asleep": False, "focusMin": 50, "evil": 1}))
        self.assertTrue(self.api.status({"asleep": True}))
        self.assertEqual(self.shared.menu_state, {"focus": True, "asleep": True, "focusMin": 50})
        status = [d for e, d in self.events() if e == "status"]
        self.assertEqual(status[-1]["asleep"], True)
        self.assertFalse(self.api.status("x"))

    def test_radial(self):
        self.assertTrue(self.api.radial(True, [{"c": [143, 162.5, 115]}, {"r": [0, 0, 10, 10]}]))
        self.assertEqual(self.shared.radial_shapes, [("c", 143.0, 162.5, 115.0), ("r", 0.0, 0.0, 10.0, 10.0)])
        self.assertTrue(self.api.radial(False))
        self.assertIsNone(self.shared.radial_shapes)
        self.assertEqual(self.radials, [True, False])
        bad = [None, [], "x", [{"c": [1, 2]}], [{"c": [1, 2, 0]}], [{"c": [1, 2, -3]}], [{"c": [float("nan"), 2, 3]}],
               [{"c": [1, 2, 20000]}], [{"c": [1, "2", 3]}], [{"c": [True, 2, 3]}], [{"x": [1, 2, 3]}],
               [{"r": [10, 0, 5, 10]}], [{"c": [1, 2, 3], "r": [0, 0, 1, 1]}], [{"c": [1, 2, 3]}] * 17]
        for shapes in bad:
            self.assertFalse(self.api.radial(True, shapes), shapes)
        self.assertFalse(self.api.radial(1, [{"c": [1, 2, 3]}]))
        self.assertIsNone(self.shared.radial_shapes)
        self.assertEqual(self.radials, [True, False])                   # ungültig: kein Rückruf

    def test_menu_model(self):
        model = [{"id": "settings", "label": "Einstellungen…", "py": "settings"}, {"id": "x", "label": "X", "py": "rm"}]
        self.assertTrue(self.api.menu_model(model))
        self.assertEqual(self.shared.menu_model, model[:1])
        self.assertFalse(self.api.menu_model({"id": "x"}))
        self.assertEqual(self.shared.menu_model, model[:1])

    def test_setting_src(self):
        self.assertTrue(self.api.setting("theme", "white", "desk"))
        self.assertTrue(self.api.setting("sound", "0", "panel"))
        self.assertTrue(self.api.setting("sound", "1", "evil"))
        self.assertEqual([d for e, d in self.events() if e == "setting"],
                         [{"key": "theme", "value": "white", "src": "desk"},
                          {"key": "sound", "value": "0", "src": "panel"}, {"key": "sound", "value": "1"}])

    def test_actions_go_to_window(self):
        self.assertTrue(self.api.action("quit"))
        self.assertTrue(self.api.action("breathe"))
        self.assertTrue(self.api.action("hide"))
        self.assertFalse(self.api.action("rm"))
        self.assertEqual(self.cmds, [("quit", None), ("breathe", None), ("hide", None)])

    def test_python_settings(self):
        self.assertTrue(self.api.setting("autostart", True))
        self.assertEqual(self.cmds, [("autostart", True)])
        self.assertTrue(self.api.setting("focusMin", "15"))
        self.assertEqual(self.shared.menu_state["focusMin"], 15)
        self.assertFalse(self.api.setting("focusMin", "viel"))
        self.assertEqual([e for e, _ in self.events()], ["setting"])     # autostart meldet das Fenster

    def test_state(self):
        self.shared.hidden = True
        st = self.api.get_state()
        self.assertTrue(st["hidden"])
        self.assertFalse(st["autostart"])

    def test_without_window_commands(self):
        api = DeskApi(self.hub, self.shared, LOG)
        self.assertFalse(api.action("quit"))
        self.assertTrue(api.action("sleep"))
        self.assertFalse(api.setting("autostart", True))


class DeskWindowCommandTest(unittest.TestCase):
    """Befehle ohne echtes Fenster (hwnd None): Zustand, SSE, Registry gemockt."""

    def setUp(self):
        from deskbuddy.desk import window as wmod
        self.saved = []
        patches = [
            mock.patch.object(wmod.state, "load", lambda: {"head": None, "size": "m", "hidden": False}),
            mock.patch.object(wmod.state, "save", lambda d: self.saved.append(dict(d)) or True),
            mock.patch.object(wmod.autostart, "refresh", lambda: False),
            mock.patch.object(wmod, "start_geometry", lambda store: (0, 0, 286, 312)),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.wmod = wmod
        self.hub = Hub()
        self.client = self.hub.subscribe()
        self.w = wmod.DeskWindow(self.hub, LOG)

    def events(self):
        return self.hub.take(self.client, timeout=0.05)

    def test_hide_show(self):
        self.assertTrue(self.w.command("hide"))
        self.assertTrue(self.w.shared.hidden)
        self.assertTrue(self.saved[-1]["hidden"])
        self.assertTrue(self.w.menu_state()["hidden"])
        self.w.command("show")
        self.assertFalse(self.w.shared.hidden)
        self.assertFalse(self.saved[-1]["hidden"])

    def test_breathe_shows_and_publishes(self):
        self.w.command("hide")
        self.events()
        self.w.command("breathe")
        self.assertFalse(self.w.shared.hidden)
        self.assertIn(("action", {"name": "breathe", "arg": None}), self.events())
        self.w.command("focusStart", 15)
        self.assertTrue(self.w.menu_state()["focus"])
        self.w.command("sleep")
        self.assertTrue(self.w.menu_state()["asleep"])

    def test_autostart_toggle(self):
        reg = {"on": False}
        with mock.patch.object(self.wmod.autostart, "set_enabled", lambda on: reg.update(on=on) or True), \
                mock.patch.object(self.wmod.autostart, "is_enabled", lambda: reg["on"]):
            self.w.command("autostart")
            self.assertTrue(self.w.shared.autostart)
            self.w.command("autostart", False)
            self.assertFalse(self.w.shared.autostart)
        values = [d["value"] for e, d in self.events() if e == "setting" and d["key"] == "autostart"]
        self.assertEqual(values, [True, False])

    def test_fullscreen_separate_from_user(self):
        self.w._on_fullscreen(True)
        self.assertFalse(self.w.visible)
        self.assertFalse(self.w.shared.hidden)          # Nutzerwunsch unberührt
        self.w._on_fullscreen(False)
        self.assertTrue(self.w.visible)

    def test_quit_without_window(self):
        self.w.quit()
        self.assertTrue(self.w.quitting)
        self.w.quit()                                     # zweimal: egal
        self.assertTrue(self.w._on_main_closing())        # beim Beenden darf zu
        self.assertTrue(self.w._on_panel_closing())

    def test_unknown(self):
        self.assertFalse(self.w.command("format"))

    def test_menu_pick(self):
        self.assertTrue(self.w.menu_pick("look/l", "size:l"))
        self.assertEqual(self.w.shared.size_req, "l")
        self.assertIn(("setting", {"key": "size", "value": "l"}), self.events())
        self.assertFalse(self.w.menu_pick("look/x", "size:xl"))
        self.assertFalse(self.w.command("size", "xl"))
        self.assertTrue(self.w.menu_pick("look/costume/santa"))
        self.assertEqual(self.events(), [("menuPick", {"id": "look/costume/santa"})])
        self.assertTrue(self.w.menu_pick("quit", "quit"))
        self.assertTrue(self.w.quitting)

    def test_work_menu_commands(self):
        with mock.patch.object(self.w, "open_work") as open_work:
            self.assertTrue(self.w.menu_pick("work/task", "work:task"))
            self.assertEqual(open_work.call_args[0], ("task",))
            self.assertTrue(self.w.command("workNote"))
            self.assertEqual(open_work.call_args[0], ("note",))
            self.assertTrue(self.w.menu_pick("work/note"))
            self.assertEqual(open_work.call_args[0], ("note",))

    def test_radial_focus_once(self):
        ws = self.wmod.winstyle
        fg = {"v": 111}
        acts = []
        with mock.patch.object(ws, "foreground", lambda: fg["v"]), \
                mock.patch.object(ws, "activate", lambda h: acts.append(h) or fg.update(v=h) or True), \
                mock.patch.object(ws, "is_window", lambda h: h == 111):
            self.w.hwnd = 999
            self.w.api.radial(True, [{"c": [1, 2, 3]}])
            self.w.api.radial(True, [{"c": [1, 2, 4]}])          # Untermenü: neues Layout, Fokus schon bei Funke
            self.assertEqual(acts, [999])
            self.w.api.radial(False)
            self.assertEqual(acts, [999, 111])                   # vorheriges Fenster zurück
            self.w.api.radial(False)
            fg["v"] = 222                                         # Klick daneben: anderes Fenster vorn → nichts zurückgeben
            self.w.api.radial(True, [{"c": [1, 2, 3]}])
            fg["v"] = 333
            self.w.api.radial(False)
            self.assertEqual(acts, [999, 111, 999])
            self.w.hwnd = None

    def test_tray_menu_closes_radial(self):
        self.w.shared.radial_shapes = [("c", 1.0, 2.0, 3.0)]
        self.w._set_menu_open(True)
        self.assertTrue(self.w.shared.menu_open)
        self.assertIsNone(self.w.shared.radial_shapes)
        self.assertEqual(self.events(), [("menu", {"close": "tray"})])
        self.w._set_menu_open(False)
        self.w._set_menu_open(True)                         # ohne offenes Radialmenü: kein Ereignis
        self.assertEqual(self.events(), [])
        self.assertIsNone(self.w.menu_model())
        self.w.api.menu_model([{"id": "quit", "label": "Beenden", "py": "quit"}])
        self.assertEqual(self.w.menu_model()[0]["id"], "quit")


if __name__ == "__main__":
    unittest.main()
