import tempfile
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from deskbuddy.desk.api import DeskApi, Shared
from deskbuddy.hub import Hub
from deskbuddy.work_items import WorkItems, WorkItemsError


def timestamp(value=None):
    value = value or datetime.now(timezone.utc)
    return value.isoformat(timespec="seconds").replace("+00:00", "Z")


def sample_items():
    now = timestamp()
    return {
        "tasks": [{
            "id": str(uuid.uuid4()), "text": "Bericht fertigstellen", "done": False,
            "createdAt": now, "updatedAt": now, "reminderAt": timestamp(
                datetime.now(timezone.utc) - timedelta(minutes=1)), "remindedAt": None,
        }],
        "notes": [{
            "id": str(uuid.uuid4()), "text": "Punkt fürs Meeting", "createdAt": now, "updatedAt": now,
        }],
    }


class WorkItemsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "work-items.json"
        self.store = WorkItems(self.path)

    def tearDown(self):
        self.temp.cleanup()

    def test_missing_file_starts_empty_and_roundtrips(self):
        self.assertEqual(self.store.get(), {"tasks": [], "notes": []})
        items = sample_items()
        self.assertEqual(self.store.replace(items), items)
        self.assertEqual(WorkItems(self.path).get(), items)

    def test_invalid_input_does_not_replace_saved_data(self):
        items = sample_items()
        self.store.replace(items)
        invalid = {**items, "tasks": [{**items["tasks"][0], "done": "false"}]}
        with self.assertRaises(WorkItemsError):
            self.store.replace(invalid)
        self.assertEqual(self.store.get(), items)

    def test_corrupt_file_is_reported_and_not_overwritten(self):
        self.path.write_text("{", encoding="utf-8")
        with self.assertRaises(WorkItemsError):
            self.store.get()
        with self.assertRaises(WorkItemsError):
            self.store.replace(sample_items())
        self.assertEqual(self.path.read_text(encoding="utf-8"), "{")

    def test_due_reminder_is_returned_until_marked(self):
        items = sample_items()
        self.store.replace(items)
        due = self.store.due_reminders()
        self.assertEqual([task["id"] for task in due], [items["tasks"][0]["id"]])
        self.assertEqual(len(self.store.due_reminders()), 1)
        self.assertTrue(self.store.mark_reminded(items["tasks"][0]["id"]))
        self.assertEqual(self.store.due_reminders(), [])
        self.assertIsNotNone(self.store.get()["tasks"][0]["remindedAt"])

    def test_completed_task_has_no_due_reminder(self):
        items = sample_items()
        items["tasks"][0]["done"] = True
        self.store.replace(items)
        self.assertEqual(self.store.due_reminders(), [])

    def test_api_publishes_saved_items(self):
        hub = Hub()
        client = hub.subscribe()
        store = WorkItems(self.path)
        shared = Shared()
        api = DeskApi(hub, shared, None, work_items=store)
        items = sample_items()
        self.assertEqual(api.save_work_items(items), items)
        self.assertEqual(api.get_work_items(), items)
        self.assertEqual(hub.take(client, timeout=0.1), [("workItemsChanged", {})])
        shared.work_request = "note"
        self.assertEqual(api.take_work_request(), "note")
        self.assertIsNone(api.take_work_request())


if __name__ == "__main__":
    unittest.main()
