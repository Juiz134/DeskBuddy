// Alles außerhalb des Canvas: Einstellungs-Sheet (Farbe, Kostüm, Geburtstag, Töne,
// Jahreszeit-Teilchen, Buddy-Hinweise), Verbindungsstatus, "Läuft gerade"-Anzeige und
// "Zusammen" (Atem-Übung, Fokus). Im Einstellungsfenster (panel = true) steht das Sheet fest im
// Fenster, dazu Größe, "Mit Windows starten", "Funke ausblenden" und "Beenden".
//
// onSetting(key, value): eine Einstellung hat sich geändert (Werte als Text, wie gespeichert).
// onAction(name, arg):   'breathe' | 'focusStart' (arg = Minuten) | 'focusStop' | 'hide' | 'show' | 'quit'.
// onDesk(key, value):    Einstellung, die Python gehört: 'size' ('s'|'m'|'l') | 'autostart' (bool).
// apply(key, value, {notify}): Einstellung von außen (Desk: SSE setting) – anwenden, speichern, Sheet nachziehen;
//   notify: false = ohne onSetting (Einstellungsfenster: kein Echo zurück an Python).

import { THEMES } from './config.js';

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => localStorage.getItem('deskbuddy.' + k) || d,
  set: (k, v) => localStorage.setItem('deskbuddy.' + k, v),
};

// Einstellungen im Sheet (werden immer gespeichert, auch in der Demo – wie Farbe)
const DEFAULTS = { sound: '1', backdrop: '1', coach: '1', feierabend: '18:00', costume: 'auto', birthday: '', focusMin: '25' };

export function createUI({ onSetting = () => {}, onAction = () => {}, onDesk = () => {}, panel = false }) {
  const body = document.body;
  const sheet = $('sheet');
  let theme = new URLSearchParams(location.search).get('theme') || store.get('theme', 'graphite');
  if (!THEMES[theme]) theme = 'graphite';

  // ----- Segment-Schalter -----
  function segment(groupId, attr, current, onPick) {
    const buttons = [...document.querySelectorAll(`#${groupId} button`)];
    const render = (v) => buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === v)));
    buttons.forEach(b => b.addEventListener('click', () => { onPick(b.dataset[attr]); render(b.dataset[attr]); }));
    render(current);
    return render;
  }
  const renderTheme = segment('seg-theme', 'theme', theme, (v) => { theme = v; store.set('theme', v); applyTheme(v); onSetting('theme', v); });

  function applyTheme(name) {
    const t = THEMES[name];
    body.dataset.theme = name;
    document.querySelector('meta[name=theme-color]').setAttribute('content', t.bg);
  }
  applyTheme(theme);

  // ----- Sheet -----
  const openSheet = (v) => {
    if (panel) v = true;   // Einstellungsfenster: Sheet steht immer
    body.classList.toggle('open', v);
    sheet.setAttribute('aria-hidden', String(!v));
    sheet.inert = !v;
    if (v && !panel) $('done').focus();
  };
  function showPanelView(work) {
    if (!panel) return;
    $('settingsView').hidden = work;
    $('workView').hidden = !work;
    $('navSettings').setAttribute('aria-pressed', String(!work));
    $('navWork').setAttribute('aria-pressed', String(work));
  }
  $('navSettings')?.addEventListener('click', () => showPanelView(false));
  $('navWork')?.addEventListener('click', () => showPanelView(true));
  if (panel) showPanelView(false);
  sheet.inert = true;
  if (panel || new URLSearchParams(location.search).has('settings')) openSheet(true);   // ?settings: für Screenshots
  $('gear').addEventListener('click', () => openSheet(true));
  $('done').addEventListener('click', () => openSheet(false));
  $('scrim').addEventListener('click', () => openSheet(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel) openSheet(false); });

  // ----- Einstellungen: Töne, Jahreszeit-Teilchen, Buddy-Hinweise, Feierabend -----
  const settings = {};
  for (const [k, d] of Object.entries(DEFAULTS)) settings[k] = store.get(k, d);
  const setSetting = (k, v) => { settings[k] = v; store.set(k, v); onSetting(k, v); };
  const renders = [];   // Sheet-Elemente nach Änderung von außen neu zeigen
  function switchRow(id, key) {
    const el = $(id);
    if (!el) return;
    const render = () => el.setAttribute('aria-checked', String(settings[key] === '1'));
    el.addEventListener('click', () => { setSetting(key, settings[key] === '1' ? '0' : '1'); render(); });
    render();
    renders.push(render);
  }
  switchRow('sound', 'sound');
  switchRow('backdrop', 'backdrop');
  switchRow('coach', 'coach');

  // ----- Kostüm und Geburtstag -----
  const costume = $('costume');
  if (costume) {
    costume.value = settings.costume;
    if (costume.value !== settings.costume) costume.value = 'auto';   // unbekannter alter Wert
    costume.addEventListener('change', () => setSetting('costume', costume.value));
    renders.push(() => { costume.value = settings.costume; });
  }
  const bday = $('birthday');
  if (bday) {
    // gespeichert wird nur MM-DD; angezeigt mit dem aktuellen Jahr
    const show = () => { bday.value = settings.birthday ? `${new Date().getFullYear()}-${settings.birthday}` : ''; };
    show();
    renders.push(show);
    bday.addEventListener('change', () => setSetting('birthday', /^\d{4}-\d{2}-\d{2}$/.test(bday.value) ? bday.value.slice(5) : ''));
    $('birthdayClear')?.addEventListener('click', () => { setSetting('birthday', ''); show(); });
  }
  const feierabend = $('feierabend');
  if (feierabend) {
    feierabend.value = settings.feierabend;
    feierabend.addEventListener('change', () => { if (feierabend.value) setSetting('feierabend', feierabend.value); });
    renders.push(() => { feierabend.value = settings.feierabend; });
  }

  // ----- Zusammen: Atem-Übung und Fokus -----
  let focusActive = false;
  $('breathe')?.addEventListener('click', () => { openSheet(false); onAction('breathe'); });
  const renderFocusMin = segment('seg-focus', 'min', settings.focusMin, (v) => { settings.focusMin = v; store.set('focusMin', v); onSetting('focusMin', v); });
  renders.push(() => renderFocusMin(settings.focusMin));
  $('focus')?.addEventListener('click', () => {
    openSheet(false);
    if (focusActive) onAction('focusStop');
    else onAction('focusStart', Number(settings.focusMin) || 25);
  });
  function setFocus(active) {
    focusActive = !!active;
    const b = $('focus');
    if (b) { b.textContent = focusActive ? 'Fokus beenden' : 'Fokus starten'; b.setAttribute('aria-pressed', String(focusActive)); }
  }

  // ----- Desk (nur Einstellungsfenster): Größe, Mit Windows starten, Ausblenden, Beenden -----
  const desk = { size: 'm', autostart: false, hidden: false };
  const renderSize = segment('seg-size', 'size', desk.size, (v) => { desk.size = v; onDesk('size', v); });
  const auto = $('autostart');
  const renderDesk = () => {
    renderSize(desk.size);
    auto?.setAttribute('aria-checked', String(!!desk.autostart));
    const hide = $('hideFunke');
    if (hide) hide.textContent = desk.hidden ? 'Funke zeigen' : 'Funke ausblenden';
  };
  auto?.addEventListener('click', () => { desk.autostart = !desk.autostart; renderDesk(); onDesk('autostart', desk.autostart); });
  $('hideFunke')?.addEventListener('click', () => onAction(desk.hidden ? 'show' : 'hide'));
  $('quit')?.addEventListener('click', () => onAction('quit'));
  /** Stand von Python (get_state, SSE setting/visibility): {size?, autostart?, hidden?} */
  function setDesk(s = {}) {
    if (['s', 'm', 'l'].includes(s.size)) desk.size = s.size;
    if (typeof s.autostart === 'boolean') desk.autostart = s.autostart;
    if (typeof s.hidden === 'boolean') desk.hidden = s.hidden;
    renderDesk();
  }
  renderDesk();

  // ----- Status -----
  let sources = {};
  let connected = false;
  let music = null;
  const rows = {
    mouse: ['Maus', 'schaut deinem Zeiger nach', 'nicht verfügbar'],
    presence: ['Da sein', 'merkt, ob du am PC bist', 'nicht verfügbar'],
    spotify: ['Spotify', '', 'nicht verfügbar'],
  };
  function renderStatus() {
    $('status').textContent = sources.demo
      ? 'Demo – ich spiele vor, was ich kann.'
      : connected ? 'Mit deinem PC verbunden.' : 'Keine Verbindung zum PC-Teil.';
    for (const [key, [name, onText, offText]] of Object.entries(rows)) {
      const on = connected && sources[key];
      let text = on ? onText : connected ? offText : 'wartet auf den PC';
      if (key === 'spotify' && on) {
        text = music?.playing ? `spielt „${music.title}“` : music?.closed ? 'App ist zu' : 'pausiert';
        if (sources.audio === false && music?.playing) text += ' (Takt geschätzt)';
      }
      const li = $('src-' + key);
      li.querySelector('.name').textContent = name;
      li.querySelector('.state').textContent = text;
      li.classList.toggle('on', !!on);
    }
  }
  renderStatus();

  // ----- Läuft gerade -----
  const pill = $('nowplaying');
  let pillTimer = 0;
  function showTrack(m) {
    if (!m.playing || !m.title) return;
    $('np-title').textContent = m.title;
    $('np-artist').textContent = m.artist;
    pill.classList.add('show');
    clearTimeout(pillTimer);
    pillTimer = setTimeout(() => pill.classList.remove('show'), 5000);
  }

  /** Einstellung von außen (Desk: SSE setting): anwenden, speichern, Sheet nachziehen. notify: onSetting aufrufen. */
  function apply(key, value, { notify = true } = {}) {
    const v = typeof value === 'boolean' ? (value ? '1' : '0') : String(value ?? '');
    if (key === 'theme') {
      if (!THEMES[v]) return;
      theme = v; store.set('theme', v); applyTheme(v); renderTheme(v);
    } else if (key in DEFAULTS) {
      if (key === 'focusMin' || !notify) { settings[key] = v; store.set(key, v); } else setSetting(key, v);
      renders.forEach((r) => r());
    }
  }

  return {
    theme: () => theme,
    apply,
    openWork() { showPanelView(true); },
    openSettings() { showPanelView(false); },
    openSheet: () => openSheet(true),
    settings: () => ({ ...settings }),
    setFocus,
    setDesk,
    setConnected(v) { connected = v; body.classList.toggle('connected', v); renderStatus(); },
    setSources(s) { sources = s; renderStatus(); },
    onBrain(type, data) {
      if (type === 'music') { music = data; renderStatus(); if (!data.playing) pill.classList.remove('show'); }
      if (type === 'track') showTrack(data);
      if (type === 'focus') setFocus(data.active);
    },
  };
}
