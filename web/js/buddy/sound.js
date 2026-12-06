// Töne: kleine, leise Roboterlaute, live mit Web Audio erzeugt (keine Dateien).
//
// Im Desk-Fenster läuft der Audio-Kontext ohne Geste (Autoplay-Flag) – main.js legt ihn
// gleich beim Start an. Sonst (Browser) startet bzw. weckt attachUnlock() ihn beim ersten Klick.
//
// Ohne Web Audio (Node-Test, alte Browser) ist alles ein stilles Nichts.

import { SOUND } from '../config.js';
import { rand, clamp } from '../util.js';

// Standard-Kategorie je Ton (Szenen dürfen per opts.cat abweichen)
const CAT = {
  chirp: 'touch', giggle: 'touch', purr: 'touch', wiii: 'touch', plop: 'touch',
  startle: 'idle', sneeze: 'idle', hic: 'idle', yawn: 'idle', babble: 'idle', hum: 'idle',
  gulp: 'coach', fanfare: 'celebrate', breathIn: 'breath', breathOut: 'breath',
};
// Faktor je Lage:       normal, Musik, nachts (22–7), Fokus
const POLICY = {
  touch:     [1, 0.5, 0.4, 0.4],
  idle:      [1, 0, 0, 0],
  ritual:    [1, 0.4, 0.45, 0],
  coach:     [0.8, 0, 0.4, 0],
  celebrate: [1, 0.5, 0.4, 0.7],
  breath:    [1, 0.5, 0.4, 0.7],
};

/**
 * Wie laut darf ein Ton in dieser Lage sein? 0 = gar nicht.
 * ctx = {night, focus, music, asleep, cat?}; mehrere Lagen: der leiseste Faktor gilt.
 */
export function soundPolicy(name, ctx = {}) {
  if (ctx.asleep) return 0;
  const p = POLICY[ctx.cat || CAT[name]];
  if (!p) return 0;
  let f = p[0];
  if (ctx.music) f = Math.min(f, p[1]);
  if (ctx.night) f = Math.min(f, p[2]);
  if (ctx.focus) f = Math.min(f, p[3]);
  return f;
}

/** Alle Tonnamen, die play() kennt (purr läuft über setPurr). */
export const SOUND_NAMES = Object.keys(CAT);

const AC = () => globalThis.AudioContext || globalThis.webkitAudioContext;
const SILENT = 0.0001;

export class SoundEngine {
  constructor({ enabled = true } = {}) {
    this._enabled = enabled;
    this.muted = false;
    this.ac = null;
    this.master = null;
    this.noiseBuf = null;
    this.voices = new Set();
    this.last = {};               // Name -> zuletzt gespielt (s, Audio-Uhr)
    this.lastIdle = { at: -1e9, name: '' };
    this.ctx = { night: false, focus: false, music: false, asleep: false };
    this.purr = null;
    this.purrLevel = 0;
    this.purrZeroAt = 0;
    this.doc = null;
  }

  get enabled() { return this._enabled; }
  set enabled(v) {
    this._enabled = !!v;
    if (!v) { for (const v2 of this.voices) this.fade(v2); this.stopPurr(); }
  }

  /** Bei jedem Klick: Kontext anlegen bzw. wecken (Browser ohne Autoplay verlangen eine Geste). */
  attachUnlock(doc) {
    this.doc = doc;
    if (!AC() || !doc?.addEventListener) return;
    const unlock = () => {
      if (!this.ac && !this.create()) return;
      if (this.ac.state !== 'running') this.ac.resume?.().catch(() => {});
    };
    for (const ev of ['pointerdown', 'pointerup', 'click']) doc.addEventListener(ev, unlock, { capture: true, passive: true });
    doc.addEventListener('visibilitychange', () => {
      if (!this.ac) return;
      if (doc.visibilityState === 'hidden') this.ac.suspend?.().catch(() => {});
      else this.ac.resume?.().catch(() => {});
    });
  }

  create() {
    try {
      const ac = new (AC())();
      const master = ac.createGain();
      master.gain.value = SOUND.master;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 8;
      comp.attack.value = 0.003; comp.release.value = 0.2;
      master.connect(comp); comp.connect(ac.destination);
      const n = ac.sampleRate;
      const buf = ac.createBuffer(1, n, n);   // 1 s weißes Rauschen, einmal
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      Object.assign(this, { ac, master, noiseBuf: buf });
      return true;
    } catch (_) { return false; }
  }

  ready() {
    return this._enabled && !this.muted && this.ac && this.ac.state === 'running'
      && !(this.doc && this.doc.visibilityState === 'hidden');
  }

  /** Lage für die Lautstärke-Politik (jedes Frame vom Gehirn). */
  setContext(ctx) {
    const c = this.ctx;
    if (c.night === ctx.night && c.focus === ctx.focus && c.music === ctx.music && c.asleep === ctx.asleep) return;
    this.ctx = { ...ctx };
    if (this.purr) this.purrTarget();
  }

  /** Ton abspielen. opts: cat (Kategorie), dazu je Ton z. B. big, soft, small, short, mood … */
  play(name, opts = {}) {
    if (!this.ready() || !RECIPES[name]) return false;
    const cat = opts.cat || CAT[name];
    const factor = soundPolicy(name, { ...this.ctx, cat });
    if (factor <= 0) return false;
    const now = this.ac.currentTime;
    const key = name + ':' + cat;
    if (now - (this.last[key] ?? -1e9) < (SOUND.gap[name] ?? SOUND.gapDefault)) return false;
    if (cat === 'idle') {   // höchstens ein Leerlauf-Ton alle 20 s (gleicher Ton kurz danach – z. B. zweites "hic" – darf)
      const L = this.lastIdle;
      if (now - L.at < SOUND.idleGap && !(L.name === name && now - L.at < 2)) return false;
    }
    if (this.voices.size >= SOUND.maxVoices) return false;
    this.last[key] = now;
    if (cat === 'idle') this.lastIdle = { at: now, name };
    try {
      const v = this.voice(name, factor);
      RECIPES[name](this, v, now + 0.01, opts);
      if (!v.srcs.length) this.end(v);
      return true;
    } catch (_) { return false; }
  }

  /** Alle laufenden Stimmen dieses Tons sanft beenden. */
  stop(name) {
    for (const v of this.voices) if (v.name === name) this.fade(v);
  }

  /** Schnurren beim Streicheln: level 0..1 (jedes Frame). */
  setPurr(level) {
    if (level > 0 && this.ready() && soundPolicy('purr', this.ctx) > 0) {
      if (!this.purr) this.startPurr();
      if (level !== this.purrLevel) { this.purrLevel = level; this.purrTarget(); }
      this.purrZeroAt = 0;
    } else if (this.purr) {
      if (this.purrLevel !== 0) { this.purrLevel = 0; this.purrTarget(); }
      const t = this.ac.currentTime;
      if (!this.purrZeroAt) this.purrZeroAt = t;
      else if (t - this.purrZeroAt > 1) this.stopPurr();
    }
  }

  // ---------- intern ----------

  voice(name, gain) {
    const out = this.ac.createGain();
    out.gain.value = gain;
    out.connect(this.master);
    const v = { name, out, srcs: [], left: 0 };
    this.voices.add(v);
    return v;
  }

  end(v) {
    try { v.out.disconnect(); } catch (_) { /* schon getrennt */ }
    this.voices.delete(v);
  }

  /** Quelle starten/stoppen; wenn alle Quellen der Stimme fertig sind, wird sie getrennt. */
  run(v, node, t0, t1) {
    v.srcs.push(node); v.left++;
    node.onended = () => {
      try { node.disconnect(); } catch (_) { /* egal */ }
      if (--v.left <= 0) this.end(v);
    };
    node.start(t0); node.stop(t1);
  }

  fade(v) {
    const t = this.ac.currentTime;
    try {
      v.out.gain.cancelScheduledValues(t);
      v.out.gain.setTargetAtTime(0, t, 0.06);
      for (const s of v.srcs) s.stop(t + 0.35);
    } catch (_) { /* schon gestoppt */ }
  }

  /** Werteverlauf: pts = [[Zeit ab t0, Wert, 'lin'|'exp'], …]; der erste Punkt wird gesetzt. */
  curve(param, t0, pts) {
    param.setValueAtTime(pts[0][1], t0 + pts[0][0]);
    for (const [dt, val, kind] of pts.slice(1)) {
      if (kind === 'lin') param.linearRampToValueAtTime(val, t0 + dt);
      else param.exponentialRampToValueAtTime(Math.max(SILENT, val), t0 + dt);
    }
  }

  filter(type, f, q, t0) {
    const n = this.ac.createBiquadFilter();
    n.type = type; n.Q.value = q;
    if (Array.isArray(f)) this.curve(n.frequency, t0, f.map(([t, hz]) => [t, hz, 'lin']));
    else n.frequency.value = f;
    return n;
  }

  /**
   * Ein Ton. o: type, t0, dur, peak, f ([[t, Hz, 'lin'?], …] oder Zahl), env (eigene Hüllkurve),
   * attack, lp/bp (Hz oder Verlauf), q, vib ([Hz, Tiefe Hz]), out (Ziel, sonst Stimme).
   */
  tone(v, o) {
    const ac = this.ac, t0 = o.t0, dur = o.dur;
    const osc = ac.createOscillator();
    osc.type = o.type || 'sine';
    const f = typeof o.f === 'number' ? [[0, o.f]] : o.f;
    this.curve(osc.frequency, t0, f.map(([t, hz, k]) => [t, hz, k || 'exp']));
    if (o.vib) {
      const lfo = ac.createOscillator(), depth = ac.createGain();
      lfo.frequency.value = o.vib[0]; depth.gain.value = o.vib[1];
      lfo.connect(depth); depth.connect(osc.frequency);
      this.run(v, lfo, t0, t0 + dur + 0.05);
    }
    const g = ac.createGain();
    const a = o.attack ?? 0.008, p = o.peak;
    this.curve(g.gain, t0, o.env || [[0, SILENT], [a, p, 'lin'], [a + (dur - a) * 0.4, p * 0.6, 'exp'], [dur, SILENT, 'exp']]);
    let node = osc;
    if (o.lp) { const fl = this.filter('lowpass', o.lp, 0.7, t0); node.connect(fl); node = fl; }
    if (o.bp) { const fl = this.filter('bandpass', o.bp, o.q ?? 1, t0); node.connect(fl); node = fl; }
    node.connect(g); g.connect(o.out || v.out);
    this.run(v, osc, t0, t0 + dur + 0.03);
    return osc;
  }

  /** Rauschstoß durch einen Bandpass. */
  noise(v, { t0, dur, peak, bp, q = 1 }) {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = this.filter('bandpass', bp, q, t0);
    const g = ac.createGain();
    this.curve(g.gain, t0, [[0, SILENT], [0.005, peak, 'lin'], [dur, SILENT, 'exp']]);
    src.connect(fl); fl.connect(g); g.connect(v.out);
    this.run(v, src, t0, t0 + dur + 0.02);
  }

  startPurr() {
    const ac = this.ac;
    const out = ac.createGain();
    out.gain.value = 0;
    out.connect(this.master);
    const lp = this.filter('lowpass', 380, 0.7, ac.currentTime);
    const am = ac.createGain();
    am.gain.value = 0.7;                         // 0.7 ± 0.3 = Tiefe 0.6
    const lfo = ac.createOscillator(), depth = ac.createGain();
    lfo.frequency.value = 24; depth.gain.value = 0.3;
    lfo.connect(depth); depth.connect(am.gain);
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain();
    o1.type = 'triangle'; o1.frequency.value = 48;
    o2.type = 'sine'; o2.frequency.value = 96; g2.gain.value = 0.5;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(am); am.connect(out);
    for (const o of [o1, o2, lfo]) o.start();
    this.purr = { out, srcs: [o1, o2, lfo] };
    this.purrLevel = 0;
  }

  purrTarget() {
    const t = this.ac.currentTime;
    const target = 0.35 * this.purrLevel * soundPolicy('purr', this.ctx);
    this.purr.out.gain.setTargetAtTime(target, t, target > this.purr.out.gain.value ? 0.25 / 3 : 0.4 / 3);
  }

  stopPurr() {
    const p = this.purr;
    if (!p) return;
    this.purr = null; this.purrLevel = 0; this.purrZeroAt = 0;
    const t = this.ac.currentTime;
    try {
      p.out.gain.setTargetAtTime(0, t, 0.05);
      for (const s of p.srcs) s.stop(t + 0.3);
      setTimeout(() => { try { p.out.disconnect(); } catch (_) { /* egal */ } }, 500);
    } catch (_) { /* egal */ }
  }
}

// ---------- Rezepte: (engine, Stimme, Startzeit, opts) ----------

function chirp(e, v, t, o) {
  const lp = 5000;
  if (o.small) {   // leise und kurz (Menü, Abschied): nur ein Ton
    e.tone(v, { type: 'triangle', t0: t, dur: 0.06, peak: 0.16, f: [[0, 1400], [0.06, 1850]], lp });
    return;
  }
  e.tone(v, { type: 'triangle', t0: t, dur: 0.07, peak: 0.3, f: [[0, 1300], [0.07, 1750]], lp });
  e.tone(v, { type: 'triangle', t0: t + 0.11, dur: 0.09, peak: 0.3, f: [[0, 1500], [0.09, 2100]], lp });
  if (o.big) e.tone(v, { type: 'triangle', t0: t + 0.24, dur: 0.11, peak: 0.3, f: [[0, 1800], [0.11, 2500]], lp });
}

const RECIPES = {
  chirp,

  giggle(e, v, t) {
    [1500, 1350, 1450, 1250, 1350].forEach((hz, i) => {
      e.tone(v, { t0: t + i * 0.075, dur: 0.045, peak: 0.25 * Math.pow(0.9, i), f: [[0, hz], [0.045, hz * 0.9]] });
    });
  },

  yawn(e, v, t, o) {
    const p = 0.25 * (o.soft ? 0.6 : 1);
    e.tone(v, {
      type: 'sawtooth', t0: t, dur: 1.8, peak: p,
      f: [[0, 380], [0.4, 520], [1.8, 240]],
      lp: [[0, 900], [0.4, 1400], [1.8, 500]],
      env: [[0, SILENT], [0.3, p, 'lin'], [1.4, p * 0.8, 'lin'], [1.8, SILENT, 'exp']],
    });
  },

  sneeze(e, v, t) {
    e.tone(v, { type: 'triangle', t0: t + 0.35, dur: 0.18, peak: 0.15, f: [[0, 520], [0.18, 640]] });
    e.tone(v, { type: 'triangle', t0: t + 0.70, dur: 0.18, peak: 0.2, f: [[0, 520], [0.18, 640]] });
    e.noise(v, { t0: t + 0.98, dur: 0.14, peak: 0.35, bp: 3200, q: 0.9 });
    e.tone(v, { t0: t + 0.98, dur: 0.06, peak: 0.2, f: [[0, 900], [0.06, 500]] });
  },

  hic(e, v, t) {
    e.tone(v, { t0: t, dur: 0.11, peak: 0.3, f: [[0, 700], [0.05, 1500]], env: [[0, SILENT], [0.006, 0.3, 'lin'], [0.05, 0.25, 'lin'], [0.11, SILENT, 'exp']] });
  },

  wiii(e, v, t) {
    e.tone(v, {
      t0: t, dur: 0.7, peak: 0.25, f: [[0, 520], [0.45, 1900], [0.65, 1400]], vib: [9, 30],
      env: [[0, SILENT], [0.01, 0.25, 'lin'], [0.55, 0.22, 'lin'], [0.7, SILENT, 'exp']],
    });
  },

  plop(e, v, t) {
    e.tone(v, { t0: t, dur: 0.165, peak: 0.45, f: [[0, 160], [0.045, 620]], env: [[0, SILENT], [0.006, 0.45, 'lin'], [0.045, 0.4, 'lin'], [0.165, SILENT, 'exp']] });
  },

  startle(e, v, t, o) {
    const k = o.small ? 0.6 : 1;
    e.tone(v, { type: 'square', t0: t, dur: 0.1, peak: 0.18 * k, f: [[0, 1700], [0.08, 1000]], lp: 2500 });
    e.noise(v, { t0: t, dur: 0.03, peak: 0.1 * k, bp: 4000 });
  },

  hum(e, v, t, o) {
    const notes = o.short ? [523, 659] : [784, 659, 523];
    notes.forEach((hz, i) => {
      const t0 = t + i * 0.28, p = 0.18;
      e.tone(v, { t0, dur: 0.32, peak: p, f: hz, vib: [5, 6], lp: 1800, env: [[0, SILENT], [0.03, p, 'lin'], [0.26, p * 0.8, 'lin'], [0.32, SILENT, 'exp']] });
    });
  },

  gulp(e, v, t) {
    e.tone(v, { t0: t, dur: 0.12, peak: 0.35, f: [[0, 320], [0.09, 140]] });
    e.noise(v, { t0: t, dur: 0.015, peak: 0.2, bp: 1500 });
  },

  fanfare(e, v, t) {
    [1047, 1319, 1568, 2093].forEach((hz, i) => {
      const last = i === 3, dur = last ? 0.26 : 0.085;
      e.tone(v, {
        type: 'triangle', t0: t + i * 0.09, dur, peak: 0.28, f: hz, vib: last ? [7, 18] : null,
        env: [[0, SILENT], [0.008, 0.28, 'lin'], [dur * 0.7, 0.22, 'lin'], [dur, SILENT, 'exp']],
      });
    });
    chirp(e, v, t + 0.62, { big: true });
  },

  breathIn(e, v, t) {
    const env = (p) => [[0, SILENT], [3.5, p * 0.12, 'lin'], [4, p * 0.08, 'lin'], [4.4, SILENT, 'exp']];
    e.tone(v, { t0: t, dur: 4.4, peak: 0.12, f: [[0, 196], [4, 262, 'lin']], lp: [[0, 700], [4, 1200]], env: env(1) });
    e.tone(v, { t0: t, dur: 4.4, peak: 0.036, f: [[0, 294], [4, 393, 'lin']], lp: [[0, 700], [4, 1200]], env: env(0.3) });
  },

  breathOut(e, v, t) {
    e.tone(v, { t0: t, dur: 6, peak: 0.08, f: [[0, 262], [6, 196, 'lin']], lp: [[0, 1200], [6, 500]], env: [[0, 0.06], [0.15, 0.08, 'lin'], [6, SILENT, 'exp']] });
  },

  /** Plappern: Silben auf einer Pentatonik, Melodie folgt der Laune; ask = Frage (geht hoch). */
  babble(e, v, t, o) {
    const mood = clamp(o.mood ?? 0.6, 0, 1), energy = o.energy ?? 0.7;
    const n = clamp(4 + Math.round(mood * 4) + Math.round(rand(-1, 1)), 3, 9);
    const base = (520 + mood * 220) * (energy < 0.4 ? 0.9 : 1);
    const SCALE = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
    const slow = energy < 0.4 ? 1.3 : 1;
    let step = Math.floor(rand(0, SCALE.length)), at = t;
    for (let i = 0; i < n; i++) {
      step = clamp(step + Math.round(rand(-1, 1)), 0, SCALE.length - 1);
      const hz = base * SCALE[step], dur = rand(0.07, 0.13) * slow;
      let end = hz;
      if (i === n - 1) end = o.ask || mood > 0.55 ? hz * 1.08 : mood < 0.4 ? hz * 0.85 : hz;
      // Formant (Bandpass) und direkter Weg (Tiefpass) parallel
      const mixF = e.ac.createGain(), bp = e.filter('bandpass', rand(1200, 2000), 3, at), lp = e.filter('lowpass', 3000, 0.7, at);
      mixF.connect(bp); mixF.connect(lp); bp.connect(v.out); lp.connect(v.out);
      e.tone(v, { type: 'triangle', t0: at, dur, peak: 0.3, f: [[0, hz], [dur, end]], out: mixF,
                  env: [[0, SILENT], [0.008, 0.3, 'lin'], [dur * 0.7, 0.22, 'lin'], [dur, SILENT, 'exp']] });
      at += dur + rand(0.03, 0.06);
    }
  },
};
