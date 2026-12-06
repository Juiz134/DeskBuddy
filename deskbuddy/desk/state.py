"""desk.json: wo Funke sitzt, wie groß sie ist, ob sie ausgeblendet war.

{"head": [x, y] (Kopfmitte, physische px) | null, "size": "s"|"m"|"l", "hidden": bool}
Kaputte oder fremde Dateien ergeben einfach die Standardwerte.
"""

import json
import os

from .. import config


def defaults():
    return {"head": None, "size": config.DESK_SIZE_DEFAULT, "hidden": False}


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) < 1e6


def load(path=None):
    path = config.DESK_FILE if path is None else path
    out = defaults()
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return out
    if not isinstance(data, dict):
        return out
    head = data.get("head")
    if isinstance(head, list) and len(head) == 2 and all(_num(v) for v in head):
        out["head"] = [int(round(head[0])), int(round(head[1]))]
    if data.get("size") in config.DESK_SIZES:
        out["size"] = data["size"]
    if isinstance(data.get("hidden"), bool):
        out["hidden"] = data["hidden"]
    return out


def save(data, path=None):
    """Atomar schreiben (tmp + os.replace). Fehler werden nur gemeldet."""
    path = config.DESK_FILE if path is None else path
    tmp = f"{path}.tmp"
    try:
        os.makedirs(os.path.dirname(os.fspath(path)), exist_ok=True)
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"head": data.get("head"), "size": data.get("size", config.DESK_SIZE_DEFAULT),
                       "hidden": bool(data.get("hidden"))}, f)
        os.replace(tmp, path)
        return True
    except OSError:
        return False
