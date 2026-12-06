// Desk-Fenster-Hilfen: Zugang zur Python-Seite (pywebview js_api) und der Bildtakt.

/**
 * JS -> Python (pywebview js_api). Erst nach 'pywebviewready' da; im Browser fehlt es: call() liefert null.
 * Buddy-Fenster (?desk) und Einstellungsfenster (?panel) teilen sich dieselbe API.
 */
export const deskApi = {
  get ready() { return !!globalThis.window?.pywebview?.api; },
  call(name, ...args) {
    const f = globalThis.window?.pywebview?.api?.[name];
    if (typeof f !== 'function') return null;
    try { return Promise.resolve(f(...args)).catch(() => null); } catch (_) { return null; }
  },
  callStrict(name, ...args) {
    const f = globalThis.window?.pywebview?.api?.[name];
    if (typeof f !== 'function') return Promise.reject(new Error(`Funke unterstützt ${name} nicht.`));
    return Promise.resolve(f(...args));
  },
  drag: (phase) => deskApi.call('drag', phase),
  /** Radialmenü offen/zu; shapes = Trefferflächen [{c: [cx, cy, r]}] (CSS px) für den Klick-Durchlass. */
  radial: (open, shapes) => deskApi.call('radial', open, shapes),
  /** Menü-Schnappschuss fürs Tray (traySnapshot). */
  menuModel: (m) => deskApi.call('menu_model', m),
  diag: (d) => deskApi.call('diag', d),
  /** Sobald die API da ist (oder sofort, wenn schon da), fn() aufrufen. */
  whenReady(fn) {
    if (deskApi.ready) fn();
    else globalThis.addEventListener?.('pywebviewready', fn, { once: true });
  },
};

/**
 * Bildtakt: pausiert, solange Funke ausgeblendet ist; im Schlaf nur sleepFps Bilder/s.
 * due(now, asleep) sagt, ob in diesem rAF-Aufruf gerechnet und gezeichnet wird.
 */
export class FrameGate {
  constructor(sleepFps = 30) {
    this.sleepMs = 1000 / sleepFps;
    this.hidden = false;      // von Python (SSE visibility) – Fenster ausgeblendet
    this.pageHidden = false;  // vom Browser (visibilitychange)
    this.last = -Infinity;
  }
  get paused() { return this.hidden || this.pageHidden; }
  due(now, asleep) {
    if (this.paused) return false;
    // 2 ms Spielraum: rAF-Abstände schwanken um 16.7 ms, sonst würden im Schlaf manchmal 20 fps draus
    if (asleep && now - this.last < this.sleepMs - 2) return false;
    this.last = now;
    return true;
  }
}
