"""Tracker-Entscheidungen, Blick-Koordinaten, Glättung, DeskApi → Hub, Tracker-Takt mit Attrappen."""

import logging
import math
import unittest
from unittest import mock

from deskbuddy.desk import geometry as g
from deskbuddy.desk import tracker as tracker_mod
from deskbuddy.desk.api import DeskApi, Shared
from deskbuddy.hub import Hub

HEAD = (100, 100, 200, 190)    # 100 × 90


class WantInteractiveTest(unittest.TestCase):
    def w(self, pt, buttons=False, dragging=False, menu=False, prev=False):
        return g.want_interactive(pt, HEAD, buttons, dragging, menu, prev)

    def test_table(self):
        cases = [
            # (Zeiger, Tasten, Ziehen, Menü, vorher) -> erwartet
            (((150, 150), False, False, False, False), True),     # mitten drin
            (((50, 50), False, False, False, False), False),      # weit draußen
            (((95, 150), False, False, False, False), True),      # +10 % Rand (−10 px) rein
            (((88, 150), False, False, False, False), False),     # außerhalb +10 %
            (((88, 150), False, False, False, True), True),       # Hysterese: bleibt bis +18 %
            (((80, 150), False, False, False, True), False),      # jenseits +18 % raus
            (((150, 150), True, False, False, False), False),     # Eintritt mit gedrückter Taste
            (((150, 150), True, False, False, True), True),       # schon drin, Taste gedrückt: bleibt
            (((10, 10), True, True, False, False), True),         # Ziehen: immer interaktiv
            (((10, 10), False, False, True, False), True),        # Menü offen: immer
        ]
        for (pt, b, d, m, p), want in cases:
            self.assertEqual(self.w(pt, b, d, m, p), want, (pt, b, d, m, p))

    def test_radial_disc(self):
        disc = [("c", 150, 145, 120)]                   # Kopfmitte, R + d/2 + 6
        work = (0, 0, 400, 240)
        win = (0, 60, 300, 400)

        def w(pt, buttons=False, prev=False):
            return g.want_interactive(pt, HEAD, buttons, False, False, prev, disc, work, win)
        self.assertTrue(w((150, 145)))                                   # Kopf
        self.assertTrue(w((60, 145)))                                    # in der Scheibe, neben dem Kopf
        self.assertFalse(w((20, 145)))                                   # außerhalb der Scheibe
        self.assertFalse(w((150, 250)))                                  # Scheibe, aber außerhalb des Arbeitsbereichs
        self.assertFalse(w((150, 40)))                                   # Scheibe, aber außerhalb des Fensters
        self.assertFalse(w((150 - 122, 145)))                            # 2 px außerhalb: nicht rein …
        self.assertTrue(w((150 - 122, 145), prev=True))                  # … aber Hysterese 4 px: bleibt
        self.assertFalse(w((150 - 125, 145), prev=True))
        self.assertFalse(w((60, 145), buttons=True))                     # Eintritt mit gedrückter Taste
        self.assertTrue(w((60, 145), buttons=True, prev=True))
        self.assertTrue(g.want_interactive((10, 10), HEAD, False, False, True, False, disc, work, win))   # natives Menü

    def test_shapes(self):
        phys = g.shapes_phys((1000, 500), 1.5, [("c", 100, 50, 10), ("r", 0, 0, 10, 20)])
        self.assertEqual(phys, [("c", 1150, 575, 15), ("r", 1000, 500, 1015, 530)])
        self.assertTrue(g.point_in_shapes((1150, 589), phys))
        self.assertFalse(g.point_in_shapes((1150, 591), phys))
        self.assertTrue(g.point_in_shapes((1150, 591), phys, margin=2))
        self.assertTrue(g.point_in_shapes((1014, 529), phys))
        self.assertFalse(g.point_in_shapes((1015, 529), phys))
        self.assertFalse(g.point_in_shapes((0, 0), []))


class PayloadTest(unittest.TestCase):
    def test_cursor_scaled_negative_origin(self):
        virt = (-1920, 0, 4480, 1440)
        d = g.cursor_payload((-1000, 300), (-1200, 100), 1.5, virt)
        self.assertAlmostEqual(d["wx"], 133.3, places=1)
        self.assertAlmostEqual(d["wy"], 133.3, places=1)
        self.assertAlmostEqual(d["x"], round(920 / 4480, 4))
        self.assertAlmostEqual(d["y"], round(300 / 1440, 4))

    def test_cursor_left_of_window_negative(self):
        d = g.cursor_payload((0, 0), (100, 50), 1.25, (0, 0, 1920, 1080))
        self.assertEqual((d["wx"], d["wy"]), (-80.0, -40.0))

    def test_desk_payload(self):
        d = g.desk_payload((-1200, 100), 1.5, (-1920, 0, 0, 1040))
        self.assertEqual(d, {"scale": 1.5, "mcx": 160.0, "mcy": 280.0,
                             "wl": -480.0, "wt": -66.7, "wr": 800.0, "wb": 626.7})

    def test_head_rect_from_css(self):
        r = g.head_rect_from_css((1000, 500), 1.5, (143, 162.5, 130, 117))
        self.assertAlmostEqual(r[0], 1000 + 78 * 1.5)
        self.assertAlmostEqual(r[2], 1000 + 208 * 1.5)
        self.assertAlmostEqual(r[1], 500 + 104 * 1.5 - 0.3 * 130 * 1.5)
        self.assertAlmostEqual(r[3], 500 + 221 * 1.5)


class EmaTest(unittest.TestCase):
    def test_converges(self):
        v = 0.0
        for _ in range(60):
            v = g.ema(v, 100.0, 1 / 60, 0.08)
        self.assertGreater(v, 99)

    def test_rate_independent(self):
        a = g.ema(g.ema(0.0, 50.0, 0.01, 0.08), 50.0, 0.01, 0.08)
        b = g.ema(0.0, 50.0, 0.02, 0.08)
        self.assertAlmostEqual(a, b)
        self.assertAlmostEqual(g.ema(0.0, 50.0, 1 / 60, 0.08), 50 * (1 - math.exp(-1 / 60 / 0.08)))

    def test_zero_dt(self):
        self.assertEqual(g.ema(3.0, 100.0, 0, 0.08), 3.0)


class DeskApiTest(unittest.TestCase):
    def setUp(self):
        self.hub = Hub()
        self.client = self.hub.subscribe()
        self.shared = Shared("m")
        self.log = logging.getLogger("deskbuddy.test")
        self.api = DeskApi(self.hub, self.shared, self.log)

    def events(self):
        return self.hub.take(self.client, timeout=0.1)

    def test_head(self):
        self.assertTrue(self.api.head(143, 162.5, 130, 117))
        self.assertEqual(self.shared.head_box, (143.0, 162.5, 130.0, 117.0))
        self.assertFalse(self.api.head(float("nan"), 1, 2, 3))
        self.assertFalse(self.api.head(1, 2, 0, 3))
        self.assertFalse(self.api.head("1", 2, 3, 4))
        self.assertEqual(self.shared.head_box, (143.0, 162.5, 130.0, 117.0))

    def test_drag(self):
        self.assertTrue(self.api.drag("start"))
        self.assertEqual(self.shared.take("drag_cmd"), "start")
        self.assertIsNone(self.shared.drag_cmd)
        self.assertFalse(self.api.drag("fly"))

    def test_action_to_hub(self):
        self.assertTrue(self.api.action("breathe"))
        self.assertTrue(self.api.action("focusStart", 25))
        self.assertFalse(self.api.action("format_c"))
        self.assertEqual(self.events(), [("action", {"name": "breathe", "arg": None}),
                                         ("action", {"name": "focusStart", "arg": 25})])

    def test_setting_to_hub(self):
        self.assertTrue(self.api.setting("color", "mint"))
        self.assertTrue(self.api.setting("size", "l"))
        self.assertFalse(self.api.setting("size", "xl"))
        self.assertFalse(self.api.setting("", 1))
        self.assertEqual(self.shared.size_req, "l")
        self.assertEqual(self.events(), [("setting", {"key": "color", "value": "mint"}),
                                         ("setting", {"key": "size", "value": "l"})])

    def test_radial_and_state(self):
        self.assertTrue(self.api.radial(True, [{"c": [143, 162.5, 115]}]))   # ohne on_radial: nur Zustand
        self.assertEqual(self.shared.radial_shapes, [("c", 143.0, 162.5, 115.0)])
        st = self.api.get_state()
        self.assertEqual(st["size"], "m")
        self.assertIn("version", st)

    def test_diag(self):
        with self.assertLogs("deskbuddy.test", level="INFO") as cm:
            self.assertTrue(self.api.diag({"audio": "running"}))
        self.assertIn('"audio": "running"', cm.output[0])

    def test_js_sees_only_public(self):
        public = [n for n in dir(self.api) if not n.startswith("_")]
        self.assertEqual(sorted(public), ["action", "diag", "drag", "get_state", "get_work_items", "head",
                                          "menu_model", "radial", "save_work_items", "setting", "status",
                                          "take_work_request"])


class FakeScreen:
    """Attrappe für winstyle: ein Monitor 2560×1392 (Arbeitsbereich), Maßstab wählbar."""

    def __init__(self, origin=(1000, 500), scale=1.0):
        self.cursor = (0, 0)
        self.origin = origin
        self.scale = scale
        self.left = False
        self.ex = 0
        self.moves = []
        self.places = []

    def patch(self):
        ws = tracker_mod.winstyle
        p = [
            mock.patch.object(ws, "cursor_pos", lambda: self.cursor),
            mock.patch.object(ws, "client_origin", lambda h: self.origin),
            mock.patch.object(ws, "window_scale", lambda h: self.scale),
            mock.patch.object(ws, "work_area_at", lambda x, y: (0, 0, 2560, 1392)),
            mock.patch.object(ws, "virtual_screen", lambda: (0, 0, 2560, 1440)),
            mock.patch.object(ws, "move", self._move),
            mock.patch.object(ws, "place", self._place),
            mock.patch.object(ws, "get_ex", lambda h: self.ex),
            mock.patch.object(ws, "set_click_through", self._through),
            mock.patch.object(ws, "buttons_down", lambda: self.left),
            mock.patch.object(ws, "primary_button_down", lambda: self.left),
            mock.patch.object(tracker_mod.state, "save", lambda data: True),
        ]
        for x in p:
            x.start()
        return p

    def _move(self, h, x, y):
        self.moves.append((x, y))
        self.origin = (x, y)

    def _place(self, h, x, y, w, hh, asynchronous=True):
        self.places.append((x, y, w, hh))
        self.origin = (x, y)

    def _through(self, h, through):
        self.ex = (self.ex | 0x80020) if through else ((self.ex | 0x80000) & ~0x20)
        return self.ex


class TrackerTickTest(unittest.TestCase):
    def setUp(self):
        self.screen = FakeScreen()
        for p in self.screen.patch():
            self.addCleanup(p.stop)
        self.hub = Hub()
        self.client = self.hub.subscribe()
        self.shared = Shared("m")
        self.store = {"head": None, "size": "m", "hidden": False}
        self.t = tracker_mod.Tracker(self.hub, self.shared, 1234, logging.getLogger("t"), self.store)
        self.now = 0.0

    def tick(self, n=1):
        for _ in range(n):
            self.now += 1 / 60
            self.t.tick(self.now)

    def events(self, name):
        return [d for e, d in self.hub.take(self.client, timeout=0.05) if e == name]

    def test_cursor_and_desk_events(self):
        self.screen.cursor = (1100, 650)
        self.tick()
        items = self.hub.take(self.client, timeout=0.05)
        cur = [d for e, d in items if e == "cursor"][-1]
        self.assertEqual((cur["wx"], cur["wy"]), (100.0, 150.0))
        desk = [d for e, d in items if e == "desk"][-1]
        self.assertEqual(desk["mcx"], 280.0)
        self.tick()      # nichts geändert → kein neues cursor/desk
        self.assertEqual(self.hub.take(self.client, timeout=0.05), [])

    def test_click_through_switch(self):
        self.screen.cursor = (10, 10)
        self.tick()
        self.assertTrue(self.screen.ex & 0x20)               # draußen: durchlässig
        self.screen.cursor = (1143, 662)                     # Kopfmitte
        self.tick()
        self.assertFalse(self.screen.ex & 0x20)
        self.assertTrue(self.t.interactive)

    def test_drag_moves_window_and_reports(self):
        self.screen.cursor = (1143, 662)
        self.screen.left = True
        self.tick()
        self.api = DeskApi(self.hub, self.shared, logging.getLogger("t"))
        self.api.drag("start")
        self.tick()
        self.hub.take(self.client, timeout=0.05)
        for i in range(10):
            self.screen.cursor = (1143 - 10 * (i + 1), 662)
            self.tick()
        self.assertEqual(self.screen.moves[-1], (900, 500))
        drags = self.events("drag")
        self.assertTrue(drags[-1]["active"])
        self.assertLess(drags[-1]["vx"], -100)              # nach links, ~600 px/s
        self.screen.left = False                             # Taste los ohne JS-end
        self.tick()
        end = self.events("drag")
        self.assertEqual(end[-1]["active"], False)
        self.assertEqual(self.store["head"], [1043, 662])

    def test_drag_is_clamped(self):
        self.screen.cursor = (1143, 662)
        self.screen.left = True
        self.tick()
        self.shared.drag_cmd = "start"
        self.tick()
        self.screen.cursor = (1143, 5000)
        self.tick()
        self.assertEqual(self.screen.moves[-1], (1000, 1145))

    def test_size_change_keeps_head(self):
        self.tick()
        self.shared.size_req = "l"
        self.tick()
        x, y, w, h = self.screen.places[-1]
        self.assertEqual((w, h), (352, 384))
        cx, cy = g.head_center(x, y, 160, 1.0)
        self.assertAlmostEqual(cx, 1143, delta=1)
        self.assertAlmostEqual(cy, 662.5, delta=1)
        self.assertEqual(self.shared.size, "l")
        self.assertEqual(self.store["size"], "l")

    def test_radial_click_outside_closes(self):
        self.screen.cursor = (10, 10)
        self.tick()
        self.shared.radial_shapes = [("c", 143.0, 162.5, 115.0)]
        self.hub.take(self.client, timeout=0.05)
        self.screen.cursor = (1143 - 100, 662)                # in der Scheibe, neben dem Kopf
        self.tick()
        self.assertFalse(self.screen.ex & 0x20)
        self.screen.cursor = (1143 - 200, 662)                # draußen
        self.tick()
        self.assertTrue(self.screen.ex & 0x20)
        self.assertEqual(self.events("menu"), [])
        self.screen.left = True                               # Taste runter daneben
        self.tick()
        self.assertEqual(self.events("menu"), [{"close": "outside"}])
        self.assertIsNone(self.shared.radial_shapes)
        self.assertTrue(self.screen.ex & 0x20)                # bleibt durchlässig: Klick geht durch
        self.tick(3)
        self.assertEqual(self.events("menu"), [])

    def test_radial_press_inside_keeps_menu(self):
        self.shared.radial_shapes = [("c", 143.0, 162.5, 115.0)]
        self.screen.cursor = (1143 + 90, 662 - 40)
        self.tick()
        self.screen.left = True
        self.tick(2)
        self.assertEqual(self.events("menu"), [])
        self.assertIsNotNone(self.shared.radial_shapes)
        self.assertFalse(self.screen.ex & 0x20)

    def test_dpi_change_resizes(self):
        self.tick()
        self.screen.scale = 1.5
        self.tick()
        self.assertEqual(self.screen.places[-1][2:], (429, 468))


if __name__ == "__main__":
    unittest.main()
