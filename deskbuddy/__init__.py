"""DeskBuddy – Funke als frei schwebender Desktop-Buddy für Windows.

Sammelt Signale vom PC (Maus, Anwesenheit, Spotify, Lautstärke) und streamt
sie per Server-Sent Events (nur 127.0.0.1) an Funke, die in einem
transparenten pywebview-Fenster auf dem Desktop sitzt. Nichts verlässt den PC.
Fenster-Modus braucht pywebview (requirements.txt); --browser nur die
Standardbibliothek.
"""

__version__ = "0.3.0"
