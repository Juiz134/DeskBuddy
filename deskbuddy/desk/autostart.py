"""„Mit Windows starten“: Eintrag unter HKCU\\...\\Run (nur für den angemeldeten Nutzer).

Wert „DeskBuddy“ = "<Projekt>\\.venv\\Scripts\\pythonw.exe" "<Projekt>\\funke.pyw".
Standard: aus. Beim Start wird ein vorhandener Eintrag auf die aktuellen
Pfade gebracht (Projektordner verschoben).
"""

import sys
from pathlib import Path

try:
    import winreg
except ImportError:          # nicht Windows – alles still aus
    winreg = None

RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
VALUE = "DeskBuddy"
ROOT = Path(__file__).resolve().parent.parent.parent


def pythonw(root=ROOT):
    """pythonw.exe der Projekt-venv; ohne venv die neben dem laufenden Interpreter."""
    exe = Path(root) / ".venv" / "Scripts" / "pythonw.exe"
    if exe.is_file() or root != ROOT:
        return exe
    return Path(sys.executable).with_name("pythonw.exe")


def command(root=ROOT):
    root = Path(root)
    return f'"{pythonw(root)}" "{root / "funke.pyw"}"'


def read(name=VALUE):
    """Eingetragener Befehl oder None."""
    if winreg is None:
        return None
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            value, _ = winreg.QueryValueEx(key, name)
            return value if isinstance(value, str) else None
    except OSError:
        return None


def is_enabled(name=VALUE):
    return read(name) is not None


def enable(name=VALUE, cmd=None):
    if winreg is None:
        return False
    try:
        with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
            winreg.SetValueEx(key, name, 0, winreg.REG_SZ, cmd or command())
        return True
    except OSError:
        return False


def disable(name=VALUE):
    if winreg is None:
        return False
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, name)
        return True
    except FileNotFoundError:
        return True          # war schon aus
    except OSError:
        return False


def set_enabled(on, name=VALUE):
    return enable(name) if on else disable(name)


def refresh(name=VALUE, cmd=None):
    """Beim Start: aktiver Eintrag mit alten Pfaden → neu schreiben. Gibt is_enabled zurück."""
    current = read(name)
    if current is None:
        return False
    want = cmd or command()
    if current != want:
        enable(name, want)
    return True
