// Kleine Mathe-Helfer.

/** Nähert cur framerate-unabhängig an target an. rate ~ 1/Zeitkonstante. */
export const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Gedämpfte Feder: bewegt s.x Richtung s.tx (leichtes Überschwingen). */
export function spring(s, k, damp, dt) {
  s.v += ((s.t - s.x) * k - s.v * damp) * dt;
  s.x += s.v * dt;
}

/** "#RRGGBB" -> [r,g,b] */
export function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`;
}

/** Uhr für das ganze Gesicht. skew erlaubt, Zeit für Tests vorzuspulen. */
export const clock = { skew: 0, now() { return performance.now() + this.skew; } };
