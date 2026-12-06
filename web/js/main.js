// Einstieg: verbindet Gehirn, Renderer, Gesten, Oberfläche und Datenquelle.
// (Das Einstellungsfenster ?panel startet stattdessen panel.js – siehe index.html.)

import { THEMES, DESK, TIMING, RADIAL } from './config.js';
import { clamp, clock } from './util.js';
import { Brain } from './buddy/brain.js';
import { Particles } from './buddy/particles.js';
import { Renderer } from './buddy/render.js';
import { Backdrop } from './buddy/backdrop.js';
import { SoundEngine } from './buddy/sound.js';
import { connect, runDemo, forceState } from './connection.js';
import { attachGestures } from './gestures.js';
import { createUI } from './ui.js';
import { deskApi as api, FrameGate } from './desk.js';
import { resolveRing, traySnapshot, runItem } from './menu/items.js';
import { RadialMenu, RadialView } from './menu/radial.js';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('face');
const params = new URLSearchParams(location.search);
const hour = params.has('hour') ? Number(params.get('hour')) : null;   // Test: ?hour=7
const bond = params.has('bond') ? clamp(Number(params.get('bond')) || 0, 0, 1) : null;   // Test: &bond=0.5 (Vertrautheit)
const away = params.has('away') ? Number(params.get('away')) || 0 : null;   // Test: &away=7200 (s seit letztem Besuch)
const num = (k) => (params.has(k) && Number.isFinite(Number(params.get(k))) ? Number(params.get(k)) : null);
const work = num('work');         // Test: &work=49.9 (min am PC gearbeitet)
const elapsed = num('elapsed');   // Test: &state=focus&elapsed=20 (min Fokus vorbei)
const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') || '');   // Test: &date=2026-12-24
const date = dateMatch ? new Date(+dateMatch[1], +dateMatch[2] - 1, +dateMatch[3]) : null;
const costume = params.get('costume');   // Test: &costume=santa (none = keins)
const backdropParam = params.get('backdrop');   // Test: &backdrop=snow|petals|leaves|fireflies|bats|fireworks (none = aus)
const birthday = /^\d{2}-\d{2}$/.test(params.get('birthday') || '') ? params.get('birthday') : null;   // Test: &birthday=12-24
const menuParam = params.get('menu');   // Test: &menu=1|look|look/costume öffnet das Radialmenü beim Laden (nur ?desk)
const edgeParam = /^(br|bl|tl|tr)$/.test(params.get('edge') || '') ? params.get('edge') : null;   // Test: &edge=br (Rand vortäuschen, nur Browser)
// Demo und Tests verändern das Gedächtnis (Laune, Vertrautheit, Rituale, Arbeitszeit, Fokus) nicht
const persist = !['demo', 'state', 'scene', 'bond', 'away', 'hour', 'date', 'costume', 'backdrop', 'work', 'elapsed', 'birthday']
  .some((k) => params.has(k));
const forced = params.get('state'), scene = params.get('scene');
// Desk-Fenster: Funke frei schwebend (pywebview lädt immer /?desk). Im Browser zeigt ?desk nur die
// Darstellung; &bg=checker legt zum Prüfen ein Schachbrett dahinter.
const desk = params.has('desk');
if (desk) {
  document.documentElement.classList.add('desk');
  document.body.classList.add('desk');
  if (params.get('bg') === 'checker') document.body.classList.add('checker');
}

const fx = new Particles(reduceMotion);
const renderer = new Renderer(canvas);
renderer.desk = desk;
// Hintergrund: Himmel nach Uhrzeit, Schnee/Blätter/… nach Jahreszeit (Desk: nur wenige Teilchen)
const backdrop = new Backdrop({ reduceMotion });
backdrop.desk = desk;
backdrop.force = backdropParam && backdropParam !== 'none' ? backdropParam : null;
renderer.backdrop = backdrop;
// Töne: in festen Testzuständen stumm (außer &sound=1); entsperrt durch die erste Berührung
const sound = new SoundEngine({ enabled: false });
if (desk) sound.create();   // Desk-Fenster: Autoplay erlaubt – Klick-Entsperren bleibt als Rückfall
sound.attachUnlock(document);
const quiet = !!(forced || scene) && !params.has('sound');
sound.muted = quiet;
let ui;
const brain = new Brain({
  fx, reduceMotion, hourOverride: hour, persist, bondOverride: bond, awayOverride: away,
  sound, dateOverride: date, workOverride: work, costumeOverride: costume, birthdayOverride: birthday, elapsedOverride: elapsed,
  emit: (type, data) => ui?.onBrain(type, data),
});
if (desk) brain.view = { headBox: () => renderer.headBox() };
/** Aktionen aus Sheet, Menü und Einstellungsfenster (SSE action). */
function onAction(name, arg) {
  if (name === 'breathe') brain.breathe();
  if (name === 'focusStart') brain.startFocus(Number(arg) || Number(ui.settings().focusMin) || 25);
  if (name === 'focusStop') brain.stopFocus(false);
  if (name === 'sleep') brain.forceSleep(true);
  if (name === 'wake') brain.forceSleep(false);
  if (name === 'bye') brain.play('bye', { side: 1 });
}
ui = createUI({
  onSetting: (key, v) => {
    if (key === 'sound') sound.enabled = v === '1';
    if (key === 'coach') brain.coach.enabled = v === '1';
    if (key === 'feierabend') brain.coach.feierabend = v;
    if (key === 'backdrop') backdrop.enabled = v === '1' && backdropParam !== 'none';
    if (key === 'costume') brain.costumeSetting = v;
    if (key === 'birthday') { brain.birthday = birthday || v || null; brain.refreshSeason(); }
  },
  onAction,
});
const settings = ui.settings();
sound.enabled = settings.sound === '1';
brain.coach.enabled = settings.coach === '1';
brain.coach.feierabend = settings.feierabend;
backdrop.enabled = settings.backdrop === '1' && backdropParam !== 'none';
brain.costumeSetting = settings.costume;
if (!birthday && settings.birthday) brain.birthday = settings.birthday;
brain.refreshSeason();
ui.setFocus(!!brain.focus);

// Kopf-Lage an Python (Klick-Durchlass): nach resize sofort, sonst höchstens DESK.headHz/s und nur bei Änderung > 1 px
let headSent = null, headAt = -1e9;
function reportHead(now, force = false) {
  if (!desk || !api.ready) return;
  if (!force && now - headAt < 1000 / DESK.headHz) return;
  const h = renderer.headBox();
  const s = headSent;
  if (!force && s && Math.abs(h.cx - s.cx) <= 1 && Math.abs(h.cy - s.cy) <= 1 && Math.abs(h.w - s.w) <= 1 && Math.abs(h.h - s.h) <= 1) return;
  headSent = h; headAt = now;
  api.call('head', h.cx, h.cy, h.w, h.h);
}
addEventListener('resize', () => { renderer.resize(); reportHead(clock.now(), true); radial.close('resize'); });
renderer.resize();

// Fokus/Schlaf/Fokus-Dauer: fürs Einstellungsfenster
const menuState = () => ({ focus: !!brain.focus, asleep: brain.state === 'asleep', focusMin: Number(ui.settings().focusMin) || 25 });
let statusSent = '';
function reportStatus() {
  if (!desk || !api.ready) return;
  const st = menuState(), key = JSON.stringify(st);
  if (key === statusSent) return;
  statusSent = key;
  api.call('status', st);
}

// ----- Radialmenü (Rechtsklick auf Funke im Desk-Fenster) und Tray-Menü – beide aus menu/items.js -----
// Stand, der Python gehört (get_state, SSE setting/visibility)
const deskState = { size: 'm', autostart: false, hidden: false };
const menuCtx = () => {
  const s = ui.settings();
  return {
    desk, api: api.ready, focus: !!brain.focus, asleep: brain.state === 'asleep', breathing: brain.scenes.is('breathe'),
    focusMin: Number(s.focusMin) || 25, sound: s.sound === '1', theme: ui.theme(), costume: s.costume,
    size: deskState.size, autostart: deskState.autostart, hidden: deskState.hidden,
  };
};
/** Ohne pywebview (Browser): Aktionen direkt hier. */
function localAction(name, arg) {
  if (name === 'settings') ui.openSheet();
  else if (name === 'hide' || name === 'quit' || name === 'show') return;
  else onAction(name, arg);
}
const act = {
  action: (name, arg) => api.call('action', name, arg) ?? localAction(name, arg),
  setting: (key, value) => api.call('setting', key, value, 'desk') ?? ui.apply(key, value),
  local: (name, arg) => localAction(name, arg),
};
/** Arbeitsbereich relativ zum Fenster (SSE desk wl…wb) bzw. im Browser per &edge vorgetäuscht (Standardplatz). */
function workRect() {
  const d = brain.deskInfo;
  if (d && ['wl', 'wt', 'wr', 'wb'].every((k) => Number.isFinite(d[k]))) return [d.wl, d.wt, d.wr, d.wb];
  if (!edgeParam || api.ready) return null;
  const u = renderer.u, cx = renderer.W / 2, cy = renderer.baseY, far = 1e4;
  const r = edgeParam.includes('r') ? cx + 0.5 * u + 24 : far, l = edgeParam.includes('l') ? cx - 0.5 * u - 24 : -far;
  const b = edgeParam.includes('b') ? cy + 0.65 * u + 4 : far, t = edgeParam.includes('t') ? cy - 0.75 * u - 4 : -far;
  return [l, t, r, b];
}
function menuGeometry() {
  const W = renderer.W, H = renderer.H, w = workRect() || [0, 0, W, H], e = RADIAL.edge;
  return { W, H, cx: W / 2, cy: renderer.baseY, u: renderer.u,
           vis: [Math.max(0, w[0]) + e, Math.max(0, w[1]) + e, Math.min(W, w[2]) - e, Math.min(H, w[3]) - e] };
}
let deskAtOpen = null;
const radialView = desk ? new RadialView(document.getElementById('radial'), {
  headBox: () => renderer.headBox(), diag: (d) => api.diag(d), reduceMotion,
}) : null;
const radial = new RadialMenu({
  ctx: menuCtx,
  geometry: menuGeometry,
  resolve: (path, ctx) => resolveRing(path, ctx, 'radial'),
  run: (id) => { runItem(id, menuCtx(), act, 'radial', { confirmed: true }); reportMenu(); },
  onState: (open, shapes) => { api.radial(open, shapes); },
  onView: (v) => radialView?.render(v),
  onLook: (pt) => brain.menuLook(pt),
  onOpen: () => { deskAtOpen = brain.deskInfo; brain.menuOpen(); },
  onClose: () => brain.menuClose(),
  now: () => clock.now(),
});
if (radialView) radialView.menu = radial;

// Tray-Menü: Schnappschuss an Python, wenn er sich ändert (im Bild, jede Sekunde, nach SSE)
let menuSent = '';
function reportMenu() {
  if (!desk || !api.ready) return;
  const snap = traySnapshot(menuCtx()), key = JSON.stringify(snap);
  if (key === menuSent) return;
  menuSent = key;
  api.menuModel(snap);
}
setInterval(reportMenu, 1000);   // läuft auch bei pausierter Schleife (ausgeblendet)
let ctxKey = '';
/** Im Bild: Kontext geändert → Ring und Tray nachziehen. */
function menuFrame(now) {
  const key = JSON.stringify(menuCtx());
  if (key !== ctxKey) { ctxKey = key; radial.refresh(); reportMenu(); }
  if (radial.isOpen && brain.deskInfo !== deskAtOpen) radial.close('moved');   // Fenster verschoben/Arbeitsbereich neu
  radial.tick(now);
}
/** Tray-Wahl ohne Python-Befehl (SSE menuPick). */
const onMenuPick = (id) => { runItem(id, menuCtx(), act, 'tray'); reportMenu(); };

const gestures = attachGestures(canvas, renderer, brain, {
  api, desk,
  onMenu: desk ? () => radial.toggle() : () => ui.openSheet(),
});

if (desk) {
  // pywebview: API steht erst nach diesem Ereignis bereit (oder schon, wenn es vorher kam)
  api.whenReady(async () => {
    reportHead(clock.now(), true);
    reportStatus();
    const s = await api.call('get_state');
    if (s) { Object.assign(deskState, { size: s.size ?? deskState.size, autostart: !!s.autostart, hidden: !!s.hidden }); }
    reportMenu();
    api.diag({ audio: sound.ac ? sound.ac.state : 'none', size: [renderer.W, renderer.H], u: +renderer.u.toFixed(1), head: renderer.headBox() });
  });
  sound.ac?.addEventListener?.('statechange', () => api.diag({ audio: sound.ac.state }));
}

// ----- Bildtakt: ausgeblendet keine Bilder, im Schlaf weniger -----
const gate = new FrameGate(TIMING.sleepFps);
let running = false;
function setPaused() {
  gate.pageHidden = document.visibilityState === 'hidden';
  if (!gate.paused && !running) { running = true; last = clock.now(); requestAnimationFrame(frame); }
}
document.addEventListener('visibilitychange', setPaused);
/** Python (SSE visibility): Funke ausgeblendet (Nutzer oder Vollbild) bzw. wieder da. */
const onVisibility = (visible, hidden) => {
  gate.hidden = !visible; setPaused();
  deskState.hidden = hidden;
  if (!visible) radial.close('hidden');
  reportMenu();
};
/** Python (SSE setting): Größe/Autostart gehören Python, der Rest dem Sheet. */
const onSetting = (key, value) => {
  if (key === 'size' && ['s', 'm', 'l'].includes(value)) deskState.size = value;
  else if (key === 'autostart') deskState.autostart = !!value;
  else ui.apply(key, value);
  radial.refresh();
  reportMenu();
};

// ----- Datenquelle -----
let tick = () => {};
const backdropEnv = () => ({ mode: backdrop.force ?? brain.season.backdrop, hour: brain.mood.hour(), date: brain.today(), asleep: brain.face.asleep });
if (params.has('demo')) {
  tick = runDemo(brain, ui, { setBackdrop: (mode, hourOverride = null) => { backdrop.force = mode; backdrop.hourOverride = hourOverride; } });
} else if (forced || scene) {
  tick = forceState(brain, forced, scene);
  // Zeit vorspulen, damit der Zustand eingeschwungen ist (für Screenshots): ?t=Sekunden – dabei immer stumm
  sound.muted = true;
  for (let i = 0; i < 60 * Number(params.get('t') ?? 6); i++) {
    clock.skew += 1000 / 60;
    const now = clock.now();
    tick(now); brain.update(now, 1 / 60); fx.update(1 / 60); backdrop.update(1 / 60, backdropEnv());
  }
  sound.muted = quiet;
  if (params.has('debug')) document.title = JSON.stringify({ ...brain.face, bond: brain.mood.bond }, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v);
} else {
  connect(brain, ui, {
    onAction, onSetting, onVisibility, onMenuPick,
    onMenu: (d) => { if (d?.close) radial.close(d.close); },
    onCursor: (d) => radial.pointer(d.wx, d.wy),
  });
}
const frozen = params.has('freeze');   // Test: Bild anhalten

// ----- Schleife -----
let last = clock.now();
function frame() {
  if (gate.paused) { running = false; return; }   // weiter erst über setPaused()
  requestAnimationFrame(frame);
  const now = clock.now();
  if (!frozen && !gate.due(now, brain.face.asleep)) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) {
    tick(now);
    gestures.tick(now);
    if (desk) menuFrame(now);
    brain.update(now, dt);
    fx.update(dt);
    backdrop.update(dt, backdropEnv());
  }
  renderer.draw(frozen ? clock.skew : now, brain.face, fx, THEMES[ui.theme()], reduceMotion, { hour: brain.mood.hour() });
  reportHead(now);
  reportStatus();
}
running = true;
requestAnimationFrame(frame);
if (desk && menuParam) {   // Test: Radialmenü gleich offen (&menu=1 | look | look/costume)
  setTimeout(() => radial.open(menuParam === '1' ? '' : menuParam), 400);
}
