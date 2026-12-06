"""Start:  start.cmd (Fenster-Modus, ohne Konsole)  ·  debug.cmd (mit Konsole + DevTools)

    python -m deskbuddy            Funke als schwebendes Fenster (braucht pywebview)
    python -m deskbuddy --browser  nur Server, Ansicht im Browser (Testumgebung)
    python -m deskbuddy --debug    Fenster mit Entwicklerwerkzeugen
    python -m deskbuddy --opaque   Fenster deckend (falls Transparenz Probleme macht)
"""

import argparse
import os
import sys
import threading

if sys.platform != "win32":
    sys.exit("DeskBuddy unterstützt aktuell nur Windows.")

from . import __version__, app_log, config             # noqa: E402
from .hub import HUB                                    # noqa: E402
from .sources import audio, mouse, presence, spotify    # noqa: E402
from .sources.win32 import make_dpi_aware               # noqa: E402
from .webserver import PortBusyError, serve             # noqa: E402


def parse_args(argv=None):
    p = argparse.ArgumentParser(prog="deskbuddy", description="Funke – dein Desktop-Buddy")
    p.add_argument("--browser", action="store_true", help="nur Server starten, Ansicht im Browser")
    p.add_argument("--debug", action="store_true", help="Fenster mit Entwicklerwerkzeugen")
    p.add_argument("--opaque", action="store_true", help="Fenster deckend statt transparent")
    return p.parse_args(argv)


def start_sources(with_mouse):
    music = {"playing": False}
    return {
        # Im Fenster-Modus liefert der Desk-Tracker die Zeigerdaten.
        "mouse": mouse.start(HUB) if with_mouse else True,
        "presence": presence.start(HUB),
        "spotify": spotify.start(HUB, music),
        "audio": audio.start(HUB, music),
    }


def describe(sources):
    ok = lambda v: "an" if v else "aus"   # noqa: E731
    return (f"Maus {ok(sources['mouse'])} · Anwesenheit {ok(sources['presence'])} · "
            f"Spotify {ok(sources['spotify'])} · Takt {ok(sources['audio'])}")


def run_browser(log):
    make_dpi_aware()
    sources = start_sources(with_mouse=True)
    try:
        server = serve(sources)
    except PortBusyError as e:
        app_log.fatal(str(e), box=False)
        return 1
    log.info("")
    log.info("DeskBuddy %s läuft (Browser-Testmodus).", __version__)
    log.info("Im Browser öffnen:  http://localhost:%d/?desk", config.PORT)
    log.info(describe(sources))
    log.info("Beenden mit Strg+C")
    log.info("")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


def run_desk(args, log):
    mode = make_dpi_aware()                          # vor import webview!
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = config.WEBVIEW2_ARGS

    from .desk.instance import SingleInstance
    instance = SingleInstance()
    if not instance.acquire():
        shown = instance.signal_existing()
        log.info("Funke läuft schon – %s", "nach vorn geholt" if shown else "keine Antwort")
        return 0

    try:
        import webview  # noqa: F401
    except ImportError:
        app_log.fatal("pywebview fehlt. Bitte DeskBuddy über start.cmd starten "
                      "(richtet die Umgebung ein) – oder mit --browser im Browser testen.")
        return 1

    sources = start_sources(with_mouse=False)
    try:
        server = serve(sources)
    except PortBusyError as e:
        app_log.fatal(str(e))
        return 1
    threading.Thread(target=server.serve_forever, daemon=True, name="http").start()
    log.info("DeskBuddy %s startet (DPI %s) · %s", __version__, mode, describe(sources))

    from .desk.window import DeskWindow
    desk = DeskWindow(HUB, log, debug=args.debug, opaque=args.opaque)
    instance.listen(lambda: desk.show(True))
    try:
        desk.run()
    except Exception as e:
        log.exception("Fenster-Fehler")
        app_log.fatal("Das Funke-Fenster konnte nicht starten. Ist die Microsoft Edge "
                      f"WebView2-Laufzeit installiert?\n\n{e}")
        return 1
    finally:
        server.shutdown()
        instance.release()
    log.info("DeskBuddy beendet.")
    return 0


def main(argv=None):
    args = parse_args(argv)
    log = app_log.setup(console=True)
    if args.browser:
        code = run_browser(log)
        sys.exit(code)
    code = run_desk(args, log)
    # pythonnet/WinForms halten den Prozess nach webview.start() sonst am Leben
    # (Spike: Interpreter-Ende hängt). Log leeren und hart beenden.
    import logging
    logging.shutdown()
    os._exit(code)


if __name__ == "__main__":
    main()
