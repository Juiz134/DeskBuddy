"""Desk-Geometrie (reine Funktionen) und desk.json."""

import json
import os
import tempfile
import unittest

from deskbuddy import config
from deskbuddy.desk import geometry as g
from deskbuddy.desk import state

WORK = (0, 0, 2560, 1392)


class SizeTest(unittest.TestCase):
    def test_window_sizes(self):
        expect = {
            ("s", 1.0): (220, 240), ("m", 1.0): (286, 312), ("l", 1.0): (352, 384),
            ("s", 1.25): (275, 300), ("m", 1.25): (358, 390), ("l", 1.25): (440, 480),
            ("s", 1.5): (330, 360), ("m", 1.5): (429, 468), ("l", 1.5): (528, 576),
        }
        for (size, scale), wh in expect.items():
            self.assertEqual(g.window_size(config.DESK_SIZES[size], scale), wh, (size, scale))

    def test_head_center_roundtrip(self):
        for scale in (1.0, 1.25, 1.5):
            x, y = g.origin_for_head(1000, 600, 130, scale)
            cx, cy = g.head_center(x, y, 130, scale)
            self.assertAlmostEqual(cx, 1000, delta=1)
            self.assertAlmostEqual(cy, 600, delta=1)


class PositionTest(unittest.TestCase):
    def test_default_pos(self):
        x, y = g.default_pos(WORK, 130, 1.0)
        self.assertEqual((x, y), (2328, 1141))
        self.assertAlmostEqual(g.head_rect(x, y, 130, 1.0)[2], WORK[2] - 24)
        self.assertAlmostEqual(g.floor_y(y, 130, 1.0), WORK[3] - 4)

    def test_default_pos_scaled(self):
        x, y = g.default_pos(WORK, 130, 1.5)
        self.assertAlmostEqual(g.head_rect(x, y, 130, 1.5)[2], WORK[2] - 36, delta=1)
        self.assertAlmostEqual(g.floor_y(y, 130, 1.5), WORK[3] - 6, delta=1)

    def test_clamp_inside_unchanged(self):
        self.assertEqual(g.clamp_pos(1000, 500, 130, 1.0, WORK), (1000, 500))

    def test_clamp_left_top(self):
        # Kopf links bei x+0.6u, oben (inkl. Kostüm) bei y+0.5u
        self.assertEqual(g.clamp_pos(-500, 500, 130, 1.0, WORK), (-78, 500))
        self.assertEqual(g.clamp_pos(500, -400, 130, 1.0, WORK), (500, -65))

    def test_clamp_right_bottom(self):
        self.assertEqual(g.clamp_pos(5000, 500, 130, 1.0, WORK), (2352, 500))
        self.assertEqual(g.clamp_pos(500, 5000, 130, 1.0, WORK), (500, 1145))   # Boden = rcWork.bottom

    def test_window_may_overhang(self):
        x, y = g.clamp_pos(-500, -400, 130, 1.0, WORK)
        self.assertLess(x, 0)
        self.assertLess(y, 0)

    def test_second_monitor_negative_x(self):
        left_work = (-1920, 0, 0, 1040)
        self.assertEqual(g.clamp_pos(-2500, 300, 130, 1.0, left_work), (-1998, 300))
        self.assertEqual(g.clamp_pos(-100, 300, 130, 1.0, left_work), (-208, 300))
        x, y = g.default_pos(left_work, 130, 1.0)
        self.assertEqual(g.clamp_pos(x, y, 130, 1.0, left_work), (x, y))

    def test_costume_allowance(self):
        with_c = g.head_rect(0, 0, 130, 1.0)
        without = g.head_rect(0, 0, 130, 1.0, costume=False)
        self.assertAlmostEqual(without[1] - with_c[1], 0.3 * 130)
        self.assertAlmostEqual(with_c[1], 65)
        self.assertEqual(with_c[3], without[3])


class StateTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, "desk.json")

    def tearDown(self):
        self.dir.cleanup()

    def write(self, text):
        with open(self.path, "w", encoding="utf-8") as f:
            f.write(text)

    def test_missing_file(self):
        self.assertEqual(state.load(self.path), state.defaults())

    def test_broken_or_foreign(self):
        for text in ("{kaputt", "[1, 2, 3]", '"text"', "",
                     json.dumps({"head": "oben", "size": "xxl", "hidden": "ja"}),
                     json.dumps({"head": [1, None], "size": 3}),
                     json.dumps({"head": [True, False]}),
                     json.dumps({"head": [1e300, 5]})):
            self.write(text)
            self.assertEqual(state.load(self.path), state.defaults(), text)

    def test_roundtrip(self):
        data = {"head": [-1500.4, 700], "size": "l", "hidden": True}
        self.assertTrue(state.save(data, self.path))
        self.assertEqual(state.load(self.path), {"head": [-1500, 700], "size": "l", "hidden": True})
        self.assertFalse(os.path.exists(self.path + ".tmp"))


if __name__ == "__main__":
    unittest.main()
