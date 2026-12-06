"""Server: Bindung nur an 127.0.0.1, Host-Prüfung, SSE-Stream; Einzelinstanz-Mutex.

Aufruf:  py -3 -m unittest discover -s tests -t .
"""

import http.client
import os
import threading
import time
import unittest

from deskbuddy.hub import HUB
from deskbuddy.webserver import serve


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = serve({"mouse": True, "presence": True, "spotify": False, "audio": False},
                           host="127.0.0.1", port=0)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, path, host, method="GET"):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.putrequest(method, path, skip_host=True)
        conn.putheader("Host", host)
        conn.endheaders()
        return conn, conn.getresponse()

    def read_events(self, resp, want, timeout=3):
        """Liest SSE-Blöcke, bis ein Ereignis `want` kam; gibt dessen data-Zeile zurück."""
        end = time.time() + timeout
        event = None
        while time.time() < end:
            line = resp.fp.readline().decode().rstrip("\n")
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: ") and event == want:
                return line[6:]
        return None

    def test_binds_loopback_only(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_wrong_host_forbidden(self):
        for host in (f"evil.example:{self.port}", "192.168.1.5:8787", ""):
            conn, resp = self.request("/events", host)
            self.assertEqual(resp.status, 403, host)
            conn.close()
        conn, resp = self.request("/index.html", "evil.example", method="HEAD")
        self.assertEqual(resp.status, 403)
        conn.close()

    def test_static_with_right_host(self):
        for host in (f"127.0.0.1:{self.port}", f"localhost:{self.port}", f"LOCALHOST:{self.port}"):
            conn, resp = self.request("/index.html", host)
            self.assertEqual(resp.status, 200, host)
            conn.close()

    def test_events_hello_and_publish(self):
        conn, resp = self.request("/events", f"127.0.0.1:{self.port}")
        self.assertEqual(resp.status, 200)
        self.assertEqual(resp.getheader("Content-Type"), "text/event-stream")
        hello = self.read_events(resp, "hello")
        self.assertIn('"mouse": true', hello)
        for event, data in (("cursor", {"x": 0.5, "y": 0.25, "wx": 12.5, "wy": -3.0}),
                            ("desk", {"scale": 1.5, "mcx": 400.0, "mcy": 300.0}),
                            ("drag", {"active": True, "vx": 120, "vy": -40}),
                            ("action", {"name": "breathe", "arg": None}),
                            ("setting", {"key": "size", "value": "l"})):
            time.sleep(0.05)
            HUB.publish(event, data, latest_only=(event == "cursor"))
            got = self.read_events(resp, event)
            self.assertIsNotNone(got, event)
            for k in data:
                self.assertIn(f'"{k}"', got)
        conn.close()

    def test_port_busy(self):
        from deskbuddy.webserver import PortBusyError
        with self.assertRaises(PortBusyError):
            serve({}, host="127.0.0.1", port=self.port)


class InstanceTest(unittest.TestCase):
    def test_mutex_and_show_event(self):
        from deskbuddy.desk.instance import SingleInstance
        name = "Local\\DeskBuddyTest-%d" % os.getpid()
        first = SingleInstance(name)
        self.assertTrue(first.acquire())
        shown = threading.Event()
        first.listen(shown.set)
        second = SingleInstance(name)
        self.assertFalse(second.acquire())
        self.assertTrue(second.signal_existing())
        self.assertTrue(shown.wait(2))
        first.release()
        third = SingleInstance(name)
        self.assertTrue(third.acquire())
        third.release()


if __name__ == "__main__":
    unittest.main()
