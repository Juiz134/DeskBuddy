"""Local storage for Funke's notes, tasks, and one-shot reminders."""

import json
import os
import threading
import uuid
from datetime import datetime, timezone


MAX_TASKS = 500
MAX_NOTES = 500
MAX_TASK_TEXT = 500
MAX_NOTE_TEXT = 10000


class WorkItemsError(ValueError):
    """Stored work items are invalid or cannot be persisted."""


def _time(value, optional=False):
    if value is None and optional:
        return None
    if not isinstance(value, str):
        raise WorkItemsError("Zeitangaben müssen ISO-Datumswerte sein.")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise WorkItemsError("Ungültige Zeitangabe.") from exc
    if parsed.tzinfo is None:
        raise WorkItemsError("Zeitangaben müssen eine Zeitzone enthalten.")
    return parsed.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _text(value, maximum):
    if not isinstance(value, str):
        raise WorkItemsError("Text muss eine Zeichenkette sein.")
    value = value.strip()
    if not value or len(value) > maximum:
        raise WorkItemsError(f"Text muss zwischen 1 und {maximum} Zeichen lang sein.")
    return value


def _identifier(value):
    if not isinstance(value, str):
        raise WorkItemsError("Ungültige Kennung.")
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError) as exc:
        raise WorkItemsError("Ungültige Kennung.") from exc


def _items(data):
    if not isinstance(data, dict) or set(data) != {"tasks", "notes"}:
        raise WorkItemsError("Ungültige Aufgaben- und Notizdaten.")
    tasks, notes = data["tasks"], data["notes"]
    if not isinstance(tasks, list) or len(tasks) > MAX_TASKS:
        raise WorkItemsError("Die Aufgabenliste ist ungültig oder zu groß.")
    if not isinstance(notes, list) or len(notes) > MAX_NOTES:
        raise WorkItemsError("Die Notizliste ist ungültig oder zu groß.")

    clean = {"tasks": [], "notes": []}
    for source, target, is_task in ((tasks, clean["tasks"], True), (notes, clean["notes"], False)):
        seen = set()
        required = ({"id", "text", "done", "createdAt", "updatedAt", "reminderAt", "remindedAt"}
                    if is_task else {"id", "text", "createdAt", "updatedAt"})
        for item in source:
            if not isinstance(item, dict) or set(item) != required:
                raise WorkItemsError("Ein Eintrag hat ein ungültiges Format.")
            entry = {
                "id": _identifier(item["id"]),
                "text": _text(item["text"], MAX_TASK_TEXT if is_task else MAX_NOTE_TEXT),
                "createdAt": _time(item["createdAt"]),
                "updatedAt": _time(item["updatedAt"]),
            }
            if entry["id"] in seen:
                raise WorkItemsError("Einträge müssen eindeutige Kennungen haben.")
            seen.add(entry["id"])
            if is_task:
                if not isinstance(item["done"], bool):
                    raise WorkItemsError("Der Aufgabenstatus ist ungültig.")
                entry.update({
                    "done": item["done"],
                    "reminderAt": _time(item["reminderAt"], optional=True),
                    "remindedAt": _time(item["remindedAt"], optional=True),
                })
            target.append(entry)
    return clean


class WorkItems:
    def __init__(self, path):
        self.path = os.fspath(path)
        self._lock = threading.RLock()
        self._data = None

    def _read(self):
        try:
            with open(self.path, encoding="utf-8") as file:
                data = json.load(file)
        except FileNotFoundError:
            return {"tasks": [], "notes": []}
        except (OSError, ValueError) as exc:
            raise WorkItemsError(f"Aufgaben und Notizen konnten nicht gelesen werden: {exc}") from exc
        return _items(data)

    def _ensure_loaded(self):
        if self._data is None:
            self._data = self._read()

    def get(self):
        with self._lock:
            self._ensure_loaded()
            return {"tasks": [dict(item) for item in self._data["tasks"]],
                    "notes": [dict(item) for item in self._data["notes"]]}

    def replace(self, data):
        clean = _items(data)
        with self._lock:
            self._ensure_loaded()
            directory = os.path.dirname(self.path) or "."
            temporary = self.path + ".tmp"
            try:
                os.makedirs(directory, exist_ok=True)
                with open(temporary, "w", encoding="utf-8") as file:
                    json.dump(clean, file, ensure_ascii=False)
                os.replace(temporary, self.path)
            except OSError as exc:
                try:
                    os.remove(temporary)
                except OSError:
                    pass
                raise WorkItemsError(f"Aufgaben und Notizen konnten nicht gespeichert werden: {exc}") from exc
            self._data = clean
            return self.get()

    def due_reminders(self, now=None):
        now = now or datetime.now(timezone.utc)
        now = now.astimezone(timezone.utc)
        with self._lock:
            self._ensure_loaded()
            due = [dict(task) for task in self._data["tasks"]
                   if (not task["done"] and task["reminderAt"] and not task["remindedAt"]
                       and datetime.fromisoformat(task["reminderAt"].replace("Z", "+00:00")) <= now)]
            return sorted(due, key=lambda task: task["reminderAt"])

    def mark_reminded(self, task_id, now=None):
        now = now or datetime.now(timezone.utc)
        now_iso = now.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        with self._lock:
            self._ensure_loaded()
            task = next((item for item in self._data["tasks"] if item["id"] == task_id), None)
            if task is None or task["done"] or task["remindedAt"] or not task["reminderAt"]:
                return False
            data = self.get()
            next(task for task in data["tasks"] if task["id"] == task_id)["remindedAt"] = now_iso
            self.replace(data)
            return True
