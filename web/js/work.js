const $ = (id) => document.getElementById(id);
const EMPTY = { tasks: [], notes: [] };

export function createWorkUI({ loadItems, saveItems }) {
  let items = EMPTY;
  let editingTask = null;
  let editingNote = null;
  const taskForm = $('taskForm');
  const noteForm = $('noteForm');

  function message(text, error = false) {
    const el = $('workMessage');
    el.textContent = text;
    el.classList.toggle('error', error);
  }

  function localDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function saveModel(next) {
    return saveItems(next).then((saved) => {
      if (!saved || !Array.isArray(saved.tasks) || !Array.isArray(saved.notes)) {
        throw new Error('Funke hat die Änderungen nicht bestätigt.');
      }
      items = saved;
      render();
      message('Gespeichert.');
      return true;
    }).catch((error) => {
      message(`Konnte nicht speichern: ${error.message || 'Bitte erneut versuchen.'}`, true);
      return false;
    });
  }

  function button(label, action, className = '') {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.className = className;
    el.addEventListener('click', action);
    return el;
  }

  function taskRow(task) {
    const li = document.createElement('li');
    li.className = 'work-item';
    const main = document.createElement('div');
    main.className = 'work-item-main';
    const check = button(task.done ? '✓' : '○', () => {
      const now = new Date().toISOString();
      const updated = { ...task, done: !task.done, updatedAt: now };
      saveModel({ ...items, tasks: items.tasks.map((item) => item.id === task.id ? updated : item) });
    }, 'work-check');
    check.setAttribute('aria-label', task.done ? 'Als offen markieren' : 'Als erledigt markieren');
    check.setAttribute('aria-pressed', String(task.done));
    const text = document.createElement('div');
    text.className = 'work-item-text';
    text.textContent = task.text;
    const meta = document.createElement('small');
    meta.className = 'work-item-meta';
    if (!task.reminderAt) meta.textContent = task.done ? 'Erledigt' : 'Ohne Erinnerung';
    else if (!task.done && new Date(task.reminderAt).getTime() <= Date.now()) meta.textContent = 'Erinnerung fällig';
    else meta.textContent = `Erinnerung: ${new Date(task.reminderAt).toLocaleString()}`;
    text.append(meta);
    main.append(check, text);
    const actions = document.createElement('div');
    actions.className = 'work-item-actions';
    if (!task.done && task.reminderAt && new Date(task.reminderAt).getTime() <= Date.now()) {
      actions.append(button('In 10 Min.', () => {
        const updated = { ...task, reminderAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
                          remindedAt: null, updatedAt: new Date().toISOString() };
        saveModel({ ...items, tasks: items.tasks.map((item) => item.id === task.id ? updated : item) });
      }));
    }
    actions.append(button('Bearbeiten', () => editTask(task)));
    actions.append(button('Löschen', () => {
      if (!window.confirm('Diese Aufgabe löschen?')) return;
      saveModel({ ...items, tasks: items.tasks.filter((item) => item.id !== task.id) });
    }));
    li.append(main, actions);
    return li;
  }

  function noteRow(note) {
    const li = document.createElement('li');
    li.className = 'work-item';
    const text = document.createElement('div');
    text.className = 'work-item-text';
    text.textContent = note.text;
    const meta = document.createElement('small');
    meta.className = 'work-item-meta';
    meta.textContent = `Gespeichert: ${new Date(note.updatedAt).toLocaleString()}`;
    const actions = document.createElement('div');
    actions.className = 'work-item-actions';
    actions.append(button('Bearbeiten', () => editNote(note)));
    actions.append(button('Löschen', () => {
      if (!window.confirm('Diese Notiz löschen?')) return;
      saveModel({ ...items, notes: items.notes.filter((item) => item.id !== note.id) });
    }));
    li.append(text, meta, actions);
    return li;
  }

  function render() {
    const openTasks = items.tasks.filter((task) => !task.done);
    const doneTasks = items.tasks.filter((task) => task.done);
    const taskList = $('taskList');
    taskList.replaceChildren();
    document.querySelectorAll('.work-completed').forEach((el) => el.remove());
    openTasks.sort((a, b) => {
      if (!a.reminderAt) return b.reminderAt ? 1 : 0;
      if (!b.reminderAt) return -1;
      return a.reminderAt.localeCompare(b.reminderAt);
    });
    for (const task of openTasks) taskList.append(taskRow(task));
    $('taskEmpty').hidden = items.tasks.length > 0;
    if (doneTasks.length) {
      const details = document.createElement('details');
      details.className = 'work-completed';
      const summary = document.createElement('summary');
      summary.textContent = `Erledigt (${doneTasks.length})`;
      details.append(summary);
      const list = document.createElement('ul');
      list.className = 'work-list';
      for (const task of doneTasks) list.append(taskRow(task));
      details.append(list);
      taskList.after(details);
    }

    const noteList = $('noteList');
    noteList.replaceChildren();
    const notes = [...items.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    for (const note of notes) noteList.append(noteRow(note));
    $('noteEmpty').hidden = items.notes.length > 0;
  }

  function resetTaskForm() {
    editingTask = null;
    taskForm.classList.remove('editing');
    taskForm.reset();
    $('taskSave').textContent = 'Aufgabe hinzufügen';
    $('taskCancel').hidden = true;
  }

  function resetNoteForm() {
    editingNote = null;
    noteForm.classList.remove('editing');
    noteForm.reset();
    $('noteSave').textContent = 'Notiz festhalten';
    $('noteCancel').hidden = true;
  }

  function editTask(task) {
    editingTask = task.id;
    taskForm.classList.add('editing');
    $('taskText').value = task.text;
    $('taskReminder').value = localDate(task.reminderAt);
    $('taskSave').textContent = 'Änderungen speichern';
    $('taskCancel').hidden = false;
    $('taskText').focus();
  }

  function editNote(note) {
    editingNote = note.id;
    noteForm.classList.add('editing');
    $('noteText').value = note.text;
    $('noteSave').textContent = 'Änderungen speichern';
    $('noteCancel').hidden = false;
    $('noteText').focus();
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('taskText').value.trim();
    if (!text) return;
    const existing = items.tasks.find((task) => task.id === editingTask);
    const reminderValue = $('taskReminder').value;
    const reminderAt = reminderValue ? new Date(reminderValue).toISOString() : null;
    const now = new Date().toISOString();
    const sameReminder = existing && ((!existing.reminderAt && !reminderAt)
      || (existing.reminderAt && reminderAt
        && new Date(existing.reminderAt).getTime() === new Date(reminderAt).getTime()));
    const task = existing ? {
      ...existing, text, updatedAt: now, reminderAt,
      remindedAt: sameReminder ? existing.remindedAt : null,
    } : {
      id: crypto.randomUUID(), text, done: false, createdAt: now, updatedAt: now,
      reminderAt, remindedAt: null,
    };
    const tasks = existing
      ? items.tasks.map((item) => item.id === existing.id ? task : item)
      : [...items.tasks, task];
    saveModel({ ...items, tasks }).then((saved) => { if (saved) resetTaskForm(); });
  });

  noteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('noteText').value.trim();
    if (!text) return;
    const existing = items.notes.find((note) => note.id === editingNote);
    const now = new Date().toISOString();
    const note = existing
      ? { ...existing, text, updatedAt: now }
      : { id: crypto.randomUUID(), text, createdAt: now, updatedAt: now };
    const notes = existing
      ? items.notes.map((item) => item.id === existing.id ? note : item)
      : [...items.notes, note];
    saveModel({ ...items, notes }).then((saved) => { if (saved) resetNoteForm(); });
  });

  $('taskCancel').addEventListener('click', resetTaskForm);
  $('noteCancel').addEventListener('click', resetNoteForm);

  async function load() {
    try {
      const loaded = await loadItems();
      if (!loaded || !Array.isArray(loaded.tasks) || !Array.isArray(loaded.notes)) {
        throw new Error('Funke hat ungültige Daten zurückgegeben.');
      }
      items = loaded;
      render();
      if ($('workMessage').classList.contains('error')) message('');
    } catch (error) {
      message(`Konnte Aufgaben und Notizen nicht laden: ${error.message || 'Bitte erneut versuchen.'}`, true);
    }
  }

  function focus(kind = 'all') {
    if (kind === 'task') $('taskText').focus();
    else if (kind === 'note') $('noteText').focus();
  }

  function setReminder(taskId) {
    const task = items.tasks.find((item) => item.id === taskId);
    message(task ? `Erinnerung: ${task.text}` : 'Eine Aufgabe ist fällig.');
  }

  render();
  return { load, focus, setReminder };
}
