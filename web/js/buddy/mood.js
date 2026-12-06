// Innere Werte: langsame Zahlen, aus denen Funkes "Stimmung" entsteht.
//   energy  – Tagesrhythmus (morgens verschlafen, mittags Tief, nachts müde)
//   mood    – Laune: steigt bei Zuwendung, sinkt bei Ärger, pendelt sich langsam ein
//   excite  – kurzfristige Aufregung, klingt in Sekunden ab
//   bond    – Vertrautheit 0..1: wächst langsam durch Zuwendung (gedeckelt pro Tag),
//             sinkt nie – auch nicht, wenn du lange weg warst
// Laune, Vertrautheit, Rituale und "zuletzt gesehen" werden im Browser
// gespeichert (kleines Gedächtnis).

import { approach, clamp, lerp } from '../util.js';

// Stunde -> Energie (wird linear interpoliert)
const DAY = [
  [0, 0.25], [5, 0.2], [7, 0.45], [9, 0.85], [12, 0.9], [13.5, 0.68],
  [15, 0.85], [19, 0.8], [21, 0.6], [23, 0.35], [24, 0.25],
];
const MOOD_REST = 0.6;       // dahin kehrt die Laune zurück
const MOOD_HALF_LIFE = 900;  // s
const BOND_DAILY_CAP = 0.06; // so viel Vertrautheit kommt höchstens pro Tag dazu
const KEY = 'deskbuddy.memory';

/** Lokales Datum 'YYYY-MM-DD' von jetzt minus offsetH Stunden (Tageswechsel verschieben). */
export function dayKey(offsetH = 0) {
  const d = new Date(Date.now() - offsetH * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayEnergy(hour) {
  for (let i = 1; i < DAY.length; i++) {
    const [h1, e1] = DAY[i], [h0, e0] = DAY[i - 1];
    if (hour <= h1) return lerp(e0, e1, (hour - h0) / (h1 - h0));
  }
  return DAY[0][1];
}

export class Mood {
  /**
   * persist: false = nichts speichern (Demo, Tests)
   * bondOverride / awayOverride: Vertrautheit bzw. Abwesenheit (s) für Tests vorgeben
   */
  constructor({ hourOverride = null, persist = true, bondOverride = null, awayOverride = null } = {}) {
    this.hourOverride = hourOverride;
    this.persist = persist;
    this.awayOverride = awayOverride;
    const mem = load();
    this.lastSeen = mem.lastSeen ?? Date.now();
    // Laune hat sich in der Abwesenheit Richtung Ruhewert eingependelt
    const mood = mem.mood ?? MOOD_REST;
    this.mood = MOOD_REST + (mood - MOOD_REST) * Math.pow(0.5, Math.max(0, this.awaySeconds()) / MOOD_HALF_LIFE);
    this.bond = clamp(bondOverride ?? mem.bond ?? 0, 0, 1);
    this.bondDay = mem.bondDay ?? '';
    this.bondGained = mem.bondGained ?? 0;
    this.rituals = { morning: '', night: '', ...(mem.rituals || {}) };
    this.excite = 0;
    this.energy = dayEnergy(this.hour());
    this.savedAt = 0;
  }

  hour() {
    if (this.hourOverride != null) return this.hourOverride;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  /** Sekunden seit dem letzten Besuch (beim Laden der Seite). */
  awaySeconds() {
    if (this.awayOverride != null) return this.awayOverride;
    return (Date.now() - this.lastSeen) / 1000;
  }

  nudge(amount) { this.mood = clamp(this.mood + amount, 0, 1); }
  thrill(amount) { this.excite = clamp(this.excite + amount, 0, 1); }

  /** Zuwendung: Vertrautheit wächst, je vertrauter desto langsamer, höchstens BOND_DAILY_CAP pro Tag. */
  care(amount) {
    const today = dayKey();
    if (this.bondDay !== today) { this.bondDay = today; this.bondGained = 0; }
    const gain = Math.max(0, Math.min(amount * (1 - this.bond * 0.5), BOND_DAILY_CAP - this.bondGained));
    this.bond = clamp(this.bond + gain, 0, 1);
    this.bondGained += gain;
  }

  /** Rituale (Morgengruß, Gute-Nacht): einmal pro Tag. key = dayKey(…) */
  ritualDone(name, key) { return this.rituals[name] === key; }
  markRitual(name, key) {
    this.rituals[name] = key;
    this.save();
  }

  save() {
    if (!this.persist) return;
    save({
      mood: this.mood, lastSeen: Date.now(),
      bond: this.bond, bondDay: this.bondDay, bondGained: this.bondGained, rituals: this.rituals,
    });
  }

  update(dt, nowMs) {
    this.energy = approach(this.energy, clamp(dayEnergy(this.hour()) + this.excite * 0.25, 0, 1), 0.2, dt);
    this.mood += (MOOD_REST - this.mood) * (1 - Math.pow(0.5, dt / MOOD_HALF_LIFE));
    this.excite = approach(this.excite, 0, 0.35, dt);
    if (nowMs - this.savedAt > 5000) {
      this.savedAt = nowMs;
      this.save();
    }
  }
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; }
}
function save(v) {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* privater Modus */ }
}
