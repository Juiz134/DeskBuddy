// Erkennt Maus-Gesten auf Funke und gibt sie ans Gehirn (und im Desk-Fenster an Python) weiter.
//
//   Klick (Kopfmitte)              -> kichern
//   Klick (Kopfseite)              -> anstupsen
//   Doppelklick                    -> Salto
//   lange drücken (Kopf)           -> zusammendrücken, beim Loslassen "plopp"
//   drücken + ziehen               -> tragen (Desk: Fenster folgt), beim Loslassen plumpsen
//   langsam über den Kopf fahren   -> streicheln (ohne Taste)
//   schnell hin und her fahren     -> kitzeln (ohne Taste)
//   Rechtsklick                    -> opts.onMenu(): Radialmenü (Desk) bzw. Einstellungen (Browser)
//   im Browser neben dem Kopf      -> schaut dem Zeiger nach
//
// GestureMachine ist rein (ohne DOM, Node-testbar): input({type, x, y, t, buttons, button}) und
// tick(t) für Zeitabläufe. attachGestures() ist der dünne DOM-Adapter.

import { clamp, clock } from './util.js';

export const GESTURE = {
  CLICK_MS: 300, CLICK_MOVE: 5, DOUBLE_MS: 320, LONG_MS: 450, DRAG_MOVE: 6,
  HOVER_ARM_MS: 250, HOVER_ARM_PATH: 24, PET_IDLE_END_MS: 600,
  TICKLE_TURNS: 3, TICKLE_WINDOW_MS: 700, TICKLE_SPEED: 1.5,   // Richtungswechsel in … ms bei > … Kopfbreiten/s
};
const G = GESTURE;

/**
 * brain: tap/poke/doubleTap/holdStart/holdMove/holdEnd/holdCancel/carryStart/carryVel/carryEnd/look
 * api:   { drag(phase) } – im Browser ohne Desk-Fenster still aus
 * opts:  headBox() -> {cx, cy, w, h}; size() -> {W, H, u}; desk; onMenu() (Rechtsklick); onAnyTouch()
 */
export class GestureMachine {
  constructor({ brain, api = {}, headBox, size = () => ({ W: 0, H: 0, u: 1 }), desk = false,
                onMenu = () => {}, onAnyTouch = () => {} }) {
    Object.assign(this, { brain, api, headBox, size, desk, onMenu, onAnyTouch });
    this.down = null;      // gedrückte linke Taste
    this.hover = null;     // Zeiger ohne Taste über dem Kopf
    this.lastTap = -1e9;
    this.overHead = false;
  }

  get dragging() { return !!this.down?.drag; }

  onHead(x, y) {
    const h = this.headBox();
    return Math.abs(x - h.cx) < h.w * 0.6 && Math.abs(y - h.cy) < h.h * 0.62;
  }

  /** Browser: Blick folgt dem Zeiger neben dem Kopf (im Desk-Fenster macht das der Tracker). */
  lookAt(x, y) {
    if (this.desk) return;
    const { W, H } = this.size();
    const h = this.headBox();
    this.brain.look(clamp((x - h.cx) / (W * 0.4 || 1), -1, 1), clamp((y - h.cy) / (H * 0.4 || 1), -1, 1));
  }

  input(e) {
    const t = e.t ?? clock.now();
    switch (e.type) {
      case 'down': return this.onDown(e, t);
      case 'move': return this.onMove(e, t);
      case 'up': return this.onUp(e, t, false);
      case 'cancel': return this.onUp(e, t, true);
      case 'leave': if (!this.down) { this.endHover(); this.overHead = false; } return;
      case 'context': return this.onContext();
    }
  }

  onDown(e, t) {
    if ((e.button ?? 0) !== 0) return;   // rechte Taste: kommt als 'context'
    this.onAnyTouch();
    this.endHover();
    this.down = { x0: e.x, y0: e.y, t0: t, head: this.onHead(e.x, e.y), path: 0,
                  lastX: e.x, lastY: e.y, lastT: t, hold: null, drag: false, vx: 0 };
  }

  onMove(e, t) {
    const d = this.down;
    this.overHead = this.onHead(e.x, e.y);
    if (d) {
      const dx = e.x - d.lastX, dy = e.y - d.lastY;
      const dt = Math.max(1, t - d.lastT) / 1000;
      d.path += Math.hypot(dx, dy);
      d.lastX = e.x; d.lastY = e.y; d.lastT = t;
      if (d.drag) {
        if (!this.desk) {   // Browser: kein Fenster zum Mitnehmen – Zeigertempo als Pendel
          d.vx = d.vx * 0.7 + (dx / dt) * 0.3;
          this.brain.carryVel(d.vx, 0);
        }
        return;
      }
      if (d.head && Math.hypot(e.x - d.x0, e.y - d.y0) > G.DRAG_MOVE) {
        if (d.hold) { this.brain.holdCancel(d.hold); d.hold = null; }
        d.drag = true;
        this.api.drag?.('start');
        this.brain.carryStart();
        return;
      }
      if (!d.head && d.path >= G.CLICK_MOVE) this.lookAt(e.x, e.y);
      return;
    }
    if (e.buttons) return;   // Taste gedrückt, aber nicht bei uns angefangen
    if (!this.overHead) { this.endHover(); this.lookAt(e.x, e.y); return; }
    this.hoverMove(e, t);
  }

  /** Zeiger ohne Taste über dem Kopf: langsam = streicheln, schnelles Hin und Her = kitzeln. */
  hoverMove(e, t) {
    let h = this.hover;
    if (!h) {
      this.hover = { t0: t, path: 0, lastX: e.x, lastY: e.y, lastT: t, lastMove: t, turns: [], dirX: 0, hold: null };
      return;
    }
    const dx = e.x - h.lastX, dy = e.y - h.lastY;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(1, t - h.lastT) / 1000;
    h.lastX = e.x; h.lastY = e.y; h.lastT = t;
    if (dist < 0.5) return;
    h.path += dist;
    h.lastMove = t;
    const sx = Math.sign(dx);
    if (sx && sx !== h.dirX && Math.abs(dx) > 2) { if (h.dirX) h.turns.push(t); h.dirX = sx; }
    h.turns = h.turns.filter((x) => t - x < G.TICKLE_WINDOW_MS);
    const speed = dist / dt / (this.size().u || 1);   // Kopfbreiten pro Sekunde
    const armed = t - h.t0 >= G.HOVER_ARM_MS && h.path >= G.HOVER_ARM_PATH;
    if (!armed) return;
    const want = h.turns.length >= G.TICKLE_TURNS && speed > G.TICKLE_SPEED ? 'tickle'
      : h.hold === 'tickle' && h.turns.length ? 'tickle' : 'pet';
    if (h.hold !== want) {
      if (h.hold) this.brain.holdEnd(h.hold);
      h.hold = want;
      this.brain.holdStart(want);
    }
    this.brain.holdMove(clamp(dx / 6, -1, 1));
  }

  endHover() {
    const h = this.hover;
    this.hover = null;
    if (h?.hold) this.brain.holdEnd(h.hold);
  }

  onUp(e, t, cancelled) {
    const d = this.down;
    this.down = null;
    if (!d) return;
    if (d.drag) {
      this.api.drag?.(cancelled ? 'cancel' : 'end');
      this.brain.carryEnd();
      return;
    }
    if (d.hold) {
      if (cancelled) this.brain.holdCancel(d.hold);
      else this.brain.holdEnd(d.hold);
      return;
    }
    if (cancelled || d.path >= G.CLICK_MOVE || t - d.t0 >= G.CLICK_MS) return;
    if (!d.head) { this.lookAt(e.x ?? d.x0, e.y ?? d.y0); return; }
    if (t - this.lastTap <= G.DOUBLE_MS) {
      this.brain.doubleTap();
      this.lastTap = -1e9;
      return;
    }
    const h = this.headBox();
    const rel = ((e.x ?? d.x0) - h.cx) / (h.w / 2);
    if (Math.abs(rel) > 0.55) this.brain.poke(Math.sign(rel));
    else this.brain.tap();
    this.lastTap = t;
  }

  onContext() {
    this.endHover();
    this.onMenu();
  }

  /** Zeitabläufe: Langdrücken, Streicheln endet nach Ruhe. */
  tick(t = clock.now()) {
    const d = this.down;
    if (d && d.head && !d.hold && !d.drag && t - d.t0 >= G.LONG_MS && d.path < G.CLICK_MOVE) {
      d.hold = 'press';
      this.brain.holdStart('press');
    }
    const h = this.hover;
    if (h?.hold && t - h.lastMove > G.PET_IDLE_END_MS) {
      this.brain.holdEnd(h.hold);
      // neu scharf machen: erst nach erneutem Weg wieder streicheln
      this.hover = { ...h, t0: t, path: 0, turns: [], dirX: 0, hold: null };
    }
  }
}

/** DOM-Adapter: Pointer-Ereignisse des Canvas -> GestureMachine. Gibt die Maschine zurück (tick im Frame). */
export function attachGestures(canvas, renderer, brain, opts = {}) {
  const m = new GestureMachine({
    brain, ...opts,
    headBox: () => renderer.headBox(),
    size: () => ({ W: renderer.W, H: renderer.H, u: renderer.u }),
  });
  const body = document.body;
  const cursorClasses = () => {
    body.classList.toggle('over-head', m.overHead || !!m.down?.head);
    body.classList.toggle('grabbing', m.dragging);
  };
  const ev = (type, e) => {
    m.input({ type, x: e.clientX, y: e.clientY, t: clock.now(), buttons: e.buttons ?? 0, button: e.button ?? 0 });
    cursorClasses();
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0) canvas.setPointerCapture?.(e.pointerId);
    ev('down', e);
  });
  canvas.addEventListener('pointermove', (e) => ev('move', e));
  canvas.addEventListener('pointerup', (e) => ev('up', e));
  canvas.addEventListener('pointercancel', (e) => ev('cancel', e));
  canvas.addEventListener('pointerleave', (e) => ev('leave', e));
  canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); ev('context', e); });
  return m;
}
