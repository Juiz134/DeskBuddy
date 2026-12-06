// Einstellungsfenster (?panel): zweites pywebview-Fenster mit dem Sheet – ohne Gehirn, ohne Canvas.
//
// Einstellungen landen wie bisher in localStorage (gleiche Origin wie das Buddy-Fenster) und gehen
// zusätzlich über Python (api.setting / api.action) als SSE ans Buddy-Fenster. Den Stand (Quellen,
// Musik, Fokus, Größe, Autostart, ausgeblendet) holt sich das Fenster über eine eigene EventSource.

import { createUI } from './ui.js';
import { createWorkUI } from './work.js';
import { deskApi as api } from './desk.js';

/**
 * SSE-Ereignis -> Sheet (rein, testbar). Einstellungen, die das Fenster selbst setzt (Farbe, Töne …),
 * kommen als Echo zurück und werden bewusst nicht angewendet – nur was Python gehört und was im
 * Radialmenü geändert wurde (src 'desk').
 */
export function panelHandlers(ui, work) {
  return {
    hello: (s) => ui.setSources(s),
    music: (m) => ui.onBrain('music', m),
    status: (s) => ui.setFocus(!!s.focus),
    workItemsChanged: () => work.load(),
    workRequest: async ({ kind }) => {
      ui.openWork();
      setTimeout(() => work.focus(kind), 0);
      if (api.ready) await api.call('take_work_request');
    },
    workReminder: ({ id }) => work.setReminder(id),
    visibility: (v) => ui.setDesk({ hidden: !!v.hidden }),
    setting: ({ key, value, src }) => {
      if (key === 'size' || key === 'autostart') ui.setDesk({ [key]: value });
      else if (src === 'desk') ui.apply(key, value, { notify: false });   // aus dem Radialmenü: Sheet nachziehen
    },
  };
}

export function startPanel() {
  document.documentElement.classList.add('panel');
  document.body.classList.add('panel');
  const ui = createUI({
    panel: true,
    onSetting: (key, value) => api.call('setting', key, value, 'panel'),
    onDesk: (key, value) => api.call('setting', key, value),
    onAction: (name, arg) => api.call('action', name, arg),
  });
  const work = createWorkUI({
    loadItems: async () => {
      if (api.ready) return api.callStrict('get_work_items');
      const value = localStorage.getItem('deskbuddy.workItems');
      return value ? JSON.parse(value) : { tasks: [], notes: [] };
    },
    saveItems: async (items) => {
      if (api.ready) return api.callStrict('save_work_items', items);
      localStorage.setItem('deskbuddy.workItems', JSON.stringify(items));
      return items;
    },
  });
  api.whenReady(async () => {
    const s = await api.call('get_state');
    if (s) ui.setDesk(s);
    const request = await api.call('take_work_request');
    if (request) {
      ui.openWork();
      setTimeout(() => work.focus(request), 0);
    }
    await work.load();
  });
  if (!api.ready) work.load();
  if (!location.protocol.startsWith('http')) return ui;
  const es = new EventSource('/events');
  es.onopen = () => {
    ui.setConnected(true);
    if (api.ready) work.load();
  };
  es.onerror = () => ui.setConnected(false);
  for (const [name, fn] of Object.entries(panelHandlers(ui, work))) {
    es.addEventListener(name, (e) => fn(JSON.parse(e.data)));
  }
  return ui;
}
