"""HTTP-Server: liefert die Web-App aus und streamt Ereignisse unter /events.

Lauscht nur auf 127.0.0.1 und beantwortet nur Anfragen mit passendem
Host-Header (Schutz gegen DNS-Rebinding aus fremden Webseiten).
"""

import json
import logging
import socket
import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from . import config
from .hub import HUB


class PortBusyError(RuntimeError):
    pass


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(config.WEB_DIR), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def host_ok(self):
        host = (self.headers.get("Host") or "").strip().lower()
        if host in self.server.allowed_hosts:
            return True
        self.send_error(403, "Forbidden")
        return False

    def do_HEAD(self):
        if self.host_ok():
            super().do_HEAD()

    def do_GET(self):
        if not self.host_ok():
            return
        if self.path.startswith("/events"):
            return self.stream_events()
        return super().do_GET()

    def stream_events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        client = HUB.subscribe()
        try:
            self.write_event("hello", self.server.sources)
            self.wfile.write(b"retry: 1500\n\n")
            self.wfile.flush()
            while True:
                items = HUB.take(client, timeout=config.KEEPALIVE_S)
                if not items:
                    self.wfile.write(b": ping\n\n")
                for event, data in items:
                    self.write_event(event, data)
                self.wfile.flush()
                time.sleep(1 / config.SEND_HZ)
        except OSError:
            pass  # Fenster/Browser hat die Verbindung getrennt
        finally:
            HUB.unsubscribe(client)

    def write_event(self, event, data):
        self.wfile.write(f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n".encode())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # Unter Windows erlaubt SO_REUSEADDR einen zweiten Server auf demselben
    # Port – dann wüsste niemand, wer antwortet. Deshalb exklusiv binden.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()
        port = self.server_address[1]
        self.allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    def handle_error(self, request, client_address):
        # Abgebrochene Verbindungen (Fenster zu, Neuladen) sind normal. Unter
        # pythonw gibt es kein stderr – alles andere geht ins Log.
        if isinstance(sys.exc_info()[1], OSError):
            return
        logging.getLogger("deskbuddy").exception("HTTP-Fehler bei %s", client_address)


def serve(sources, host=None, port=None):
    host = config.HOST if host is None else host
    port = config.PORT if port is None else port
    try:
        server = Server((host, port), Handler)
    except OSError as e:
        if getattr(e, "winerror", None) in (10048, 10013) or e.errno in (98, 48):
            raise PortBusyError(
                f"Port {port} ist schon belegt – läuft DeskBuddy bereits "
                f"(oder ein anderes Programm auf diesem Port)?") from e
        raise
    server.sources = sources
    return server
