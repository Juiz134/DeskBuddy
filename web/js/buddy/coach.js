// Buddy-Hinweise: merkt sich, wie lange du am PC arbeitest, und erinnert ab und zu
// sanft an eine Pause, ein Glas Wasser, eine Augenpause oder den Feierabend.
// Zählt nur Signale vom PC (Anwesenheit, Maus) – Berührungen am Handy nicht.
// Gibt nur Szenennamen zurück; abspielen tut das Gehirn.
//
// Zeiten in clock.now()-Millisekunden. Gespeichert wird (nur bei persist) in
// echter Uhrzeit, damit ein Neuladen der Seite die Sitzung nicht verliert.

import { COACH } from '../config.js';

const MIN = 60e3;
const KEY = 'deskbuddy.coach';

/** 'HH:MM' -> Stunde als Kommazahl (oder null). */
function parseHM(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
}

export class Coach {
  /**
   * enabled: Schalter im Sheet; active: aus bei Demo und festen Testzuständen.
   * workOverride (min): Test – so lange wird schon gearbeitet.
   */
  constructor({ persist = true, now = 0, enabled = true, feierabend = '18:00', workOverride = null } = {}) {
    this.persist = persist;
    this.enabled = enabled;
    this.active = true;
    this.feierabend = feierabend;
    this.workStart = now;          // Beginn der Arbeitssitzung
    this.lastInput = -Infinity;    // letzte Eingabe am PC
    this.lastEvent = -Infinity;    // letztes Signal vom PC überhaupt
    this.maxIdle = 0;              // längste Untätigkeit seit der letzten Eingabe (s)
    this.sinceDrinkMs = 0;
    this.sinceEyeMs = 0;
    this.eyeDeferredMs = 0;        // Augenpause wegen Musik aufgeschoben
    this.hints = 0;                // Pausen-Hinweise in dieser Sitzung
    this.lastHint = -Infinity;
    this.lateAt = -Infinity;
    this.feierabendDay = '';
    this.lastUpdate = now;
    this.savedAt = now;
    if (persist) this.load(now);
    if (workOverride != null) {
      const w = Number(workOverride) || 0;
      this.workStart = now - w * MIN;
      this.sinceDrinkMs = (w % COACH.drinkMin) * MIN;
      this.sinceEyeMs = (w % COACH.eyeMin) * MIN;
      this.lastInput = this.lastEvent = now;
    }
  }

  newSession(at) {
    this.workStart = at;
    this.hints = 0;
    this.sinceEyeMs = 0;
    this.eyeDeferredMs = 0;
    this.maxIdle = 0;
  }

  /**
   * Signal vom PC: idleSec = so lange wurde dort nichts gedrückt/bewegt.
   * Gibt {praise} zurück – true genau einmal, wenn du aus einer echten Pause zurückkommst.
   */
  pcInput(now, idleSec = 0) {
    const input = now - idleSec * 1000;
    // lange nichts gehört (Handy gesperrt, Verbindung weg): still neu anfangen, ohne Lob
    if (now - this.lastEvent > COACH.pauseMin * MIN) this.newSession(input);
    this.maxIdle = Math.max(this.maxIdle, idleSec);
    let praise = false;
    if (idleSec < 1.5) {
      if (this.maxIdle >= COACH.pauseMin * 60) {
        praise = this.lastInput - this.workStart >= COACH.praiseMinSession * MIN || this.hints > 0;
        this.newSession(input);
      }
      this.maxIdle = 0;
    }
    this.lastInput = Math.max(this.lastInput, input);
    this.lastEvent = now;
    return { praise };
  }

  /**
   * Höchstens einmal pro Sekunde. ctx = {hour, focus, musicOn, asleep, drowsy, busy, dayKey}.
   * Gibt einen Szenennamen oder null zurück.
   */
  update(now, ctx) {
    if (now - this.lastUpdate < 1000) return null;
    const step = Math.min(5000, now - this.lastUpdate);   // nach Hintergrund-Pausen nicht nachholen
    this.lastUpdate = now;
    if (this.persist && now - this.savedAt > 15000) { this.savedAt = now; this.save(now); }

    if (!this.enabled || !this.active) return null;
    if (now - this.lastEvent > COACH.presenceStaleSec * 1000) return null;   // PC nicht verbunden
    const pcActive = now - this.lastInput < COACH.activeIdleSec * 1000;
    if (pcActive) { this.sinceDrinkMs += step; this.sinceEyeMs += step; }
    if (ctx.busy || ctx.asleep || ctx.drowsy || ctx.focus || now - this.lastHint < COACH.minGapMin * MIN) return null;

    const name = this.pick(now, step, ctx, pcActive);
    if (name) this.lastHint = now;
    return name;
  }

  pick(now, step, ctx, pcActive) {
    const hour = ctx.hour;
    // spät: nur noch demonstrativ müde, alles andere ruht
    if (hour >= COACH.lateHour || hour < 4) {
      if (pcActive && now - this.lateAt >= COACH.lateEveryMin * MIN) { this.lateAt = now; return 'lateYawn'; }
      return null;
    }
    const fh = parseHM(this.feierabend);
    if (fh != null && hour >= fh && hour < fh + COACH.feierabendWindowH && this.feierabendDay !== ctx.dayKey && pcActive) {
      this.feierabendDay = ctx.dayKey;
      return 'wave';
    }
    const sessionMin = (now - this.workStart) / MIN;
    if (this.hints < COACH.breakMax && sessionMin >= COACH.breakMin + COACH.breakRepeatMin * this.hints && pcActive) {
      this.hints++;
      return 'breakHint';
    }
    if (this.sinceDrinkMs >= COACH.drinkMin * MIN) { this.sinceDrinkMs = 0; return 'drink'; }
    if (this.sinceEyeMs >= COACH.eyeMin * MIN) {
      if (!ctx.musicOn) { this.sinceEyeMs = 0; this.eyeDeferredMs = 0; return 'eyeBreak'; }
      // bei Musik aufschieben – und irgendwann still auslassen
      this.eyeDeferredMs += step;
      if (this.eyeDeferredMs > COACH.eyeDeferMaxMin * MIN) { this.sinceEyeMs = 0; this.eyeDeferredMs = 0; }
    }
    return null;
  }

  save(now) {
    const off = Date.now() - now;
    const ep = (t) => (Number.isFinite(t) ? Math.round(t + off) : null);
    const v = {
      workStart: ep(this.workStart), lastInput: ep(this.lastInput), lastEvent: ep(this.lastEvent),
      lastHint: ep(this.lastHint), lateAt: ep(this.lateAt), maxIdle: this.maxIdle,
      sinceDrinkMs: this.sinceDrinkMs, sinceEyeMs: this.sinceEyeMs, eyeDeferredMs: this.eyeDeferredMs,
      hints: this.hints, feierabendDay: this.feierabendDay,
    };
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* privater Modus */ }
  }

  load(now) {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (_) { /* kaputt */ }
    if (!s) return;
    const off = Date.now() - now;
    const t = (e) => (e == null ? -Infinity : e - off);
    this.sinceDrinkMs = s.sinceDrinkMs || 0;
    this.feierabendDay = s.feierabendDay || '';
    this.lastHint = t(s.lastHint);
    this.lateAt = t(s.lateAt);
    // Sitzung nur übernehmen, wenn die letzte Eingabe kurz her ist
    if (now - t(s.lastInput) <= COACH.pauseMin * MIN) {
      this.workStart = t(s.workStart);
      this.lastInput = t(s.lastInput);
      this.lastEvent = t(s.lastEvent);
      this.maxIdle = s.maxIdle || 0;
      this.sinceEyeMs = s.sinceEyeMs || 0;
      this.eyeDeferredMs = s.eyeDeferredMs || 0;
      this.hints = s.hints || 0;
    }
  }
}
