// Verbindung zum PC (Server-Sent Events) und ein Demo-Modus, der ohne PC
// typische Situationen nachspielt (?demo).

import { clock } from './util.js';

/**
 * Ereignisse vom PC. handlers: onAction(name, arg) und onSetting(key, value, src) – kommen im Desk-Fenster
 * aus Menü/Einstellungsfenster (über Python); onVisibility(visible, hidden) – Funke aus-/eingeblendet;
 * onMenu({close}) – Radialmenü schließen (Klick daneben, Tray-Menü); onMenuPick(id) – Wahl im Tray-Menü;
 * onCursor(d) – Zeiger (zusätzlich zum Gehirn).
 */
export function connect(brain, ui, { onAction = () => {}, onSetting = () => {}, onVisibility = () => {},
                                     onMenu = () => {}, onMenuPick = () => {}, onCursor = () => {} } = {}) {
  if (!location.protocol.startsWith('http')) return;
  const es = new EventSource('/events');
  es.onopen = () => ui.setConnected(true);
  es.onerror = () => ui.setConnected(false);
  const on = (name, fn) => es.addEventListener(name, (e) => fn(JSON.parse(e.data)));
  on('hello', (s) => ui.setSources(s));
  on('cursor', (d) => { brain.cursor(d.x, d.y, d.wx, d.wy); onCursor(d); });
  on('desk', (d) => brain.setDesk(d));
  on('drag', (d) => { if (d.active) brain.carryVel(d.vx, d.vy); else brain.carryEnd(); });
  on('action', (d) => onAction(d.name, d.arg));
  on('setting', (d) => onSetting(d.key, d.value, d.src));
  on('visibility', (d) => onVisibility(d.visible !== false, !!d.hidden));
  on('menu', (d) => onMenu(d));
  on('menuPick', (d) => onMenuPick(d.id));
  on('presence', (d) => brain.presence(d.idle));
  on('music', (d) => brain.setMusic(d));
  on('level', (d) => brain.setLevel(d.v));
}

// ---------- Demo / Test ----------
// Alles hier läuft über "Ticker": Funktionen, die jedes Frame mit der
// aktuellen Zeit aufgerufen werden. So lässt sich die Zeit für Screenshots
// vorspulen (siehe main.js).

const DEMO_SONG = { playing: true, title: 'Demo-Song', artist: 'Funke' };

/** Ruft fn alle `ms` Millisekunden auf (Zeit aus dem Ticker). */
function every(ms, fn) {
  let next = null, n = 0;
  return (now) => {
    if (next == null) next = now;
    while (now >= next) { fn(n++, next); next += ms; }
  };
}

/** Erfundener Lautstärkeverlauf mit Takt (Musik ohne PC). */
const fakeAudio = (brain, bpm = 118) => every(33, (n, t) => {
  const beat = (t / 1000 * bpm / 60) % 1;
  brain.setLevel(0.25 + Math.exp(-beat * 9) * 0.55 + Math.random() * 0.05);
});

/**
 * Feste Zustände für Screenshots und Tests: ?state=…  oder  ?scene=<Name>
 * Gibt einen Ticker zurück.
 */
export function forceState(brain, state, scene) {
  const now = clock.now();
  brain.nextBlink = Infinity;
  brain.nextScene = Infinity;             // keine zufälligen Szenen dazwischen
  brain.autoRituals = false;              // auch kein Gute-Nacht / Warten
  brain.coach.active = false;             // und keine Buddy-Hinweise
  brain.scenes.stop();
  if (scene) { brain.play(scene, { side: 1 }); return () => {}; }
  switch (state) {
    case 'asleep': brain.lastActivity = now - 1e6; break;
    case 'drowsy': brain.lastActivity = now - 50e3; break;
    case 'music': brain.setMusic(DEMO_SONG); return fakeAudio(brain);
    case 'working':   // am PC arbeiten (mit &work=<min>): Buddy-Hinweise an, PC meldet jede Sekunde "da"
      brain.coach.active = true;
      return every(1000, () => brain.presence(0));
    case 'focus':     // Fokus läuft (mit &elapsed=<min> vorgedreht)
      brain.startFocus(25, brain.elapsedOverride ?? 0);
      break;
  }
  return () => {};
}

// Demo: Kostüm + Hintergrund wechseln reihum (alle 22 s). [Kostüm, Hintergrund, Himmel-Uhrzeit]
const DEMO_LOOKS = [
  ['santa', 'snow'], ['party', 'fireworks'], ['bunny', 'petals'], ['flower', 'petals'],
  ['sunglasses', 'fireflies', 21], ['pumpkin', 'bats'], ['none', 'leaves'],
];

/**
 * Spielt in einer Schleife vor, was Funke kann.  Gibt einen Ticker zurück.
 * setBackdrop(mode, hour): Hintergrund erzwingen (hour = Himmel zu dieser Uhrzeit, sonst null).
 */
export function runDemo(brain, ui, { setBackdrop = () => {} } = {}) {
  ui.setConnected(true);
  ui.setSources({ mouse: true, presence: true, spotify: true, audio: true, demo: true });
  brain.nextScene = Infinity;   // die Demo bestimmt die Szenen
  brain.coach.active = false;

  const SCRIPT = [
    [1, 'lookAtYou'], [4, 'wink'], [6, 'ponder'], [11, 'sneeze'], [15, 'hiccup'],
    [18.5, 'stretch'], [23, 'daydream'], [29, 'giggle'], [31, 'poke'], [33, 'salto'],
    [36, 'pet'], [39.5, null], [41, 'press'], [43, 'pop'], [45, 'hum'], [49, 'dance'],
    [74, 'waitForYou'], [77.5, 'perk'], [79, 'greetMorning'], [84.5, 'goodnight'], [89.5, 'heartBurst'],
    [91.5, 'shy'], [94, 'peekaboo'], [97, 'heartEyes'], [100, 'showOff'],
    // Buddy-Unterstützung und Atem-Übung (drittes Element: data für die Szene)
    [103, 'chatter'], [106.5, 'breakHint'], [112.5, 'drink'], [118, 'eyeBreak', { len: 6 }], [125, 'greetProud'],
    [128.5, 'wave'], [132.5, 'lateYawn'], [138.5, 'breathe', { len: 20 }],
  ];
  const MUSIC_ON = 54, MUSIC_OFF = 72, FOCUS = 160, LOOP = 178;   // Fokus 12 s, danach Jubel von selbst
  const LOOK_EVERY = 22;
  const mouse = every(33, (n) => { const a = n * 0.03; brain.cursor(0.5 + Math.cos(a) * 0.4, 0.45 + Math.sin(a * 1.7) * 0.3); });
  let audio = null, start = null, lastS = -1, look = -1;

  return (now) => {
    if (start == null) start = now;
    const s = ((now - start) / 1000) % LOOP;
    if (s < lastS) { audio = null; brain.stopFocus(false); }   // neue Runde
    const crossed = (t) => lastS < t && s >= t;
    for (const [at, name, data] of SCRIPT) {
      if (!crossed(at)) continue;
      if (name) brain.play(name, { side: name === 'poke' ? -1 : 1, data: data ? { ...data } : {} });
      else brain.scenes.stop();
    }
    if (crossed(FOCUS)) brain.startFocus(0.2);
    // Kostüm und Hintergrund reihum (läuft über die Runden weiter)
    const k = Math.floor((now - start) / 1000 / LOOK_EVERY) % DEMO_LOOKS.length;
    if (k !== look) {
      look = k;
      const [costume, mode, hour = null] = DEMO_LOOKS[k];
      brain.demoCostume = costume;
      setBackdrop(mode, hour);
    }
    if (crossed(MUSIC_ON)) { brain.setMusic(DEMO_SONG); audio = fakeAudio(brain); }
    if (crossed(MUSIC_OFF)) { audio = null; brain.setLevel(0); brain.setMusic({ playing: false, title: '', artist: '' }); }
    lastS = s;
    if (s > 26 && s < 29) mouse(now);
    brain.lastActivity = now;   // in der Demo schläft er nicht ein
    audio?.(now);
  };
}
