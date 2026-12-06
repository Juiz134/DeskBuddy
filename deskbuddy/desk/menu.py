"""Tray-Menü-Modell (rein, testbar): Schnappschuss aus JS prüfen, Notmenü, Plan fürs native Menü.

Die Wahrheit über die Einträge liegt in web/js/menu/items.js. Das Buddy-Fenster schickt einen
flachen, aufgelösten Schnappschuss (DeskApi.menu_model):

    [{"id": "settings", "label": "Einstellungen…", "py": "settings"},
     {"id": "look", "label": "Aussehen", "children": [...]}, {"sep": true}, ...]

Einträge mit "py" führt Python selbst aus (Allowlist PY_COMMANDS), alle anderen gehen als SSE
menuPick {id} zurück ans Buddy-Fenster.
"""

import re

PY_COMMANDS = frozenset({"settings", "hide", "show", "quit", "autostart", "size:s", "size:m", "size:l",
                         "work", "work:task", "work:note"})
MAX_DEPTH = 3
MAX_NODES = 48
MAX_ID = 48
MAX_LABEL = 64
ID_RE = re.compile(r"^[a-z][A-Za-z0-9]*(/[a-z0-9][A-Za-z0-9]*){0,3}$")

MF_STRING = 0x0
MF_GRAYED = 0x1
MF_CHECKED = 0x8
MF_POPUP = 0x10
MF_SEPARATOR = 0x800


def _label_ok(text):
    return (isinstance(text, str) and 0 < len(text) <= MAX_LABEL
            and not any(ord(ch) < 32 or 127 <= ord(ch) < 160 for ch in text))


def _tidy(nodes):
    """Trenner: keine doppelten, keine am Anfang oder Ende."""
    out = []
    for n in nodes:
        if "sep" in n and (not out or "sep" in out[-1]):
            continue
        out.append(n)
    while out and "sep" in out[-1]:
        out.pop()
    return out


def clean_model(model):
    """Schnappschuss aus JS prüfen. Ungültige Knoten fallen weg; None, wenn es gar keine Liste ist."""
    if not isinstance(model, list):
        return None
    count = [0]

    def walk(nodes, depth):
        out = []
        for n in nodes:
            if not isinstance(n, dict):
                continue
            if n.get("sep") is True:
                out.append({"sep": True})
                continue
            if count[0] >= MAX_NODES:
                continue
            node_id, label, py = n.get("id"), n.get("label"), n.get("py")
            if not (isinstance(node_id, str) and len(node_id) <= MAX_ID and ID_RE.match(node_id)):
                continue
            if not _label_ok(label):
                continue
            if py is not None and py not in PY_COMMANDS:
                continue
            count[0] += 1
            node = {"id": node_id, "label": label}
            for k in ("checked", "enabled"):
                if isinstance(n.get(k), bool):
                    node[k] = n[k]
            if py is not None:
                node["py"] = py
            kids = n.get("children")
            if isinstance(kids, list) and depth < MAX_DEPTH:
                kids = walk(kids, depth + 1)
                if kids:
                    node["children"] = kids
            out.append(node)
        return _tidy(out)

    return walk(model, 1)


def fallback_model(state=None):
    """Notmenü, solange das Buddy-Fenster noch kein Modell geschickt hat."""
    s = state or {}
    hidden = bool(s.get("hidden"))
    return [
        {"id": "settings", "label": "Einstellungen…", "py": "settings"},
        {"id": "work", "label": "Arbeit", "children": [
            {"id": "work/list", "label": "Aufgaben & Notizen", "py": "work"},
            {"id": "work/task", "label": "Aufgabe hinzufügen", "py": "work:task"},
            {"id": "work/note", "label": "Notiz festhalten", "py": "work:note"},
        ]},
        {"id": "show", "label": "Zeigen", "py": "show"} if hidden else {"id": "hide", "label": "Ausblenden", "py": "hide"},
        {"sep": True},
        {"id": "autostart", "label": "Mit Windows starten", "checked": bool(s.get("autostart")), "py": "autostart"},
        {"id": "quit", "label": "Beenden", "py": "quit"},
    ]


def native_plan(model):
    """Plan fürs native Menü: (entries, ids).

    entries: Liste aus (flags, cmd, text, children) – Untermenüs mit MF_POPUP und children,
    Trenner (MF_SEPARATOR, 0, None, None). Befehls-IDs ab 1 in Tiefensuche (nur Blätter);
    ids = {cmd: (id, py)}.
    """
    ids = {}
    nxt = [1]

    def walk(nodes):
        out = []
        for n in nodes:
            if "sep" in n:
                out.append((MF_SEPARATOR, 0, None, None))
                continue
            flags = MF_STRING
            if n.get("enabled") is False:
                flags |= MF_GRAYED
            if n.get("checked") is True:
                flags |= MF_CHECKED
            text = n["label"].replace("&", "&&")
            kids = n.get("children")
            if kids:
                out.append((flags | MF_POPUP, 0, text, walk(kids)))
            else:
                cmd = nxt[0]
                nxt[0] += 1
                ids[cmd] = (n["id"], n.get("py"))
                out.append((flags, cmd, text, None))
        return out

    return walk(model), ids
