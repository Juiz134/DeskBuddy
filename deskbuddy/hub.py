"""Verteilt Ereignisse an alle verbundenen Gesichter.

Zwei Arten von Ereignissen:
- *fortlaufende* (Maus, Pegel): nur der neueste Wert zählt, ältere werden
  überschrieben, damit ein langsames Fenster nicht hinterherhinkt.
- *einzelne* (Tasten, Musikwechsel): gehen alle raus, in Reihenfolge.

Zusätzlich merkt sich der Hub den letzten Zustand (z. B. was gerade läuft),
damit ein neu verbundenes Fenster sofort Bescheid weiß.
"""

import itertools
import threading
from collections import OrderedDict

MAX_PENDING = 200


class Client:
    def __init__(self):
        self.pending = OrderedDict()   # key -> (event, data)


class Hub:
    def __init__(self):
        self.cond = threading.Condition()
        self.clients = set()
        self.snapshot = {}             # event -> letzte Daten
        self._ids = itertools.count()

    def publish(self, event, data, latest_only=False, remember=False):
        with self.cond:
            if remember:
                self.snapshot[event] = data
            key = event if latest_only else (event, next(self._ids))
            for c in self.clients:
                if latest_only:
                    c.pending.pop(key, None)   # ans Ende rücken
                c.pending[key] = (event, data)
                while len(c.pending) > MAX_PENDING:
                    c.pending.popitem(last=False)
            self.cond.notify_all()

    def subscribe(self):
        c = Client()
        with self.cond:
            for event, data in self.snapshot.items():
                c.pending[(event, "snap")] = (event, data)
            self.clients.add(c)
        return c

    def unsubscribe(self, c):
        with self.cond:
            self.clients.discard(c)

    def take(self, c, timeout):
        """Wartet auf Ereignisse für diesen Client; [] bei Timeout."""
        with self.cond:
            self.cond.wait_for(lambda: c.pending, timeout=timeout)
            items = list(c.pending.values())
            c.pending.clear()
            return items


HUB = Hub()
