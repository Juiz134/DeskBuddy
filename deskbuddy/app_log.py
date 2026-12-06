"""Protokoll nach %LOCALAPPDATA%\\DeskBuddy\\deskbuddy.log (+ Konsole, falls vorhanden).

Unter pythonw.exe gibt es keine Konsole (sys.stdout ist None) – deshalb
läuft jede Ausgabe über logging. Fatale Startfehler erscheinen zusätzlich
als Meldungsfenster.
"""

import logging
import sys
import threading
from logging.handlers import RotatingFileHandler

from . import config

log = logging.getLogger("deskbuddy")


def setup(console=True):
    log.setLevel(logging.INFO)
    if log.handlers:
        return log
    try:
        config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        fh = RotatingFileHandler(config.LOG_FILE, maxBytes=1_000_000, backupCount=2, encoding="utf-8")
        fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(threadName)s: %(message)s"))
        log.addHandler(fh)
    except OSError:
        pass
    if console and sys.stdout is not None:
        sh = logging.StreamHandler(sys.stdout)
        sh.setFormatter(logging.Formatter("  %(message)s"))
        log.addHandler(sh)

    def hook(exc_type, exc, tb):
        log.error("Unerwarteter Fehler", exc_info=(exc_type, exc, tb))

    def thread_hook(args):
        if args.exc_type is not SystemExit:
            log.error("Fehler im Thread %s", args.thread.name if args.thread else "?",
                      exc_info=(args.exc_type, args.exc_value, args.exc_traceback))

    sys.excepthook = hook
    threading.excepthook = thread_hook
    return log


def fatal(message, box=True):
    """Startfehler: ins Log und – im Fenster-Modus – als Meldungsfenster."""
    log.error(message)
    if box:
        try:
            from .sources.win32 import user32
            user32.MessageBoxW(None, message, "DeskBuddy", 0x10)   # MB_ICONERROR
        except Exception:
            pass
