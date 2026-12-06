"""Zentrale Einstellungen des PC-Teils."""

import os
from pathlib import Path

HOST = "127.0.0.1"     # nur dieser PC – nichts verlässt den Rechner
PORT = 8787            # fest: Fenster-Origin und damit localStorage hängen daran
WEB_DIR = Path(__file__).resolve().parent.parent / "web"

# Eigene Daten (nicht im Projektordner): WebView2-Profil, desk.json, Log
DATA_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "DeskBuddy"
WEBVIEW_DIR = DATA_DIR / "WebView2"
DESK_FILE = DATA_DIR / "desk.json"
WORK_ITEMS_FILE = DATA_DIR / "work-items.json"
LOG_FILE = DATA_DIR / "deskbuddy.log"

MOUSE_HZ = 60          # wie oft die Mausposition gelesen wird (nur --browser)
SEND_HZ = 40           # höchstens so oft schickt der Server pro Client
SPOTIFY_POLL_S = 1.0   # wie oft nach dem Spotify-Fenster geschaut wird
AUDIO_HZ = 30          # Pegel-Messung, solange Musik läuft
KEEPALIVE_S = 15       # Ping, damit die Verbindung offen bleibt

# Desk-Fenster: Kopfbreite u in logischen px je Größe
DESK_SIZES = {"s": 100, "m": 130, "l": 160}
DESK_SIZE_DEFAULT = "m"

# Fenster-Layout in Vielfachen von u – muss zu render.js (Desk-Modus) passen!
DESK_W_U = 2.2         # Fensterbreite
DESK_H_U = 2.4         # Fensterhöhe
DESK_HEAD_Y_U = 1.25   # Kopfmitte von oben
FLOOR_U = 1.9          # Bodenlinie (Füße/Schatten) von oben
HEAD_W_U = 1.0         # Kopf-Rechteck Breite
HEAD_H_U = 0.9         # Kopf-Rechteck Höhe
COSTUME_U = 0.3        # Zuschlag oben für Hüte/Ohren

DESK_MARGIN_RIGHT = 24  # Standardplatz: Abstand Kopf ↔ rechter Rand (logische px)
DESK_MARGIN_BOTTOM = 4  # Standardplatz: Abstand Boden ↔ Taskleiste (logische px)

TRACK_HZ = 60           # Desk-Tracker: Zeiger, Klick-Durchlass, Ziehen
RADIAL_TAKE_FOCUS = True   # Radialmenü offen: Funke-Fenster aktivieren (für Esc/Tastatur), danach zurückgeben
FULLSCREEN_POLL_S = 2   # Vollbild-Erkennung
DRAG_EMA_S = 0.08       # Glättung der Zieh-Geschwindigkeit

# WebView2: Ton ohne vorherigen Klick erlauben (pywebview setzt sonst nur ElasticOverscroll)
WEBVIEW2_ARGS = "--autoplay-policy=no-user-gesture-required --disable-features=ElasticOverscroll"
