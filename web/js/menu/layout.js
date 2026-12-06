// Ring-Layout fürs Radialmenü (rein, ohne DOM – Node-testbar).
//
// Koordinaten: CSS px relativ zum Fenster. cx/cy = Kopfmitte in Ruhe (renderer.W/2, renderer.baseY),
// u = Kopfbreite, vis = [l, t, r, b] = Fenster ∩ Arbeitsbereich (je 2 px eingerückt).
// Winkel in Grad, 0 = rechts, im Uhrzeigersinn (y nach unten), −90 = oben.

import { RADIAL } from '../config.js';

const RAD = Math.PI / 180;

/** Knopfdurchmesser für Kopfbreite u (Tabelle RADIAL.d). */
export const diameterFor = (u) => RADIAL.d.find(([lim]) => u <= lim)[1];
export const radiusRange = (u, d) => [0.5 * u + d / 2 + RADIAL.headGap, 1.1 * u - d / 2 - RADIAL.edge];

const inVis = (x, y, rr, vis) => x - rr >= vis[0] && x + rr <= vis[2] && y - rr >= vis[1] && y + rr <= vis[3];
const pos = (cx, cy, R, a) => ({ x: cx + R * Math.cos(a * RAD), y: cy + R * Math.sin(a * RAD), angle: a });

/** Schrittgewichte: Gruppenwechsel = größere Lücke. steps[i] = Abstand i-1 → i, wrap = letzter → erster. */
function weights(n, groups) {
  const g = (i) => (groups ? groups[i] ?? null : null);
  const steps = [0];
  for (let i = 1; i < n; i++) steps.push(g(i) !== g(i - 1) ? RADIAL.groupGap : 1);
  const wrap = n > 1 && g(n - 1) !== g(0) ? RADIAL.groupGap : 1;
  return { steps, wrap, inner: steps.reduce((a, b) => a + b, 0) };
}

/** Erlaubte Winkel (1°-Raster) und der größte zusammenhängende Bogen {start, len (Grad)} oder 'full'/null. */
function largestArc(cx, cy, R, rr, vis) {
  const ok = [];
  for (let k = 0; k < 360; k++) { const p = pos(cx, cy, R, k); ok.push(inVis(p.x, p.y, rr, vis)); }
  if (ok.every(Boolean)) return 'full';
  if (!ok.some(Boolean)) return null;
  let best = null;
  const first = ok.indexOf(false);       // Start nach einer Lücke: Läufe über 359→0 hinweg zählen mit
  for (let j = 1, run = null; j <= 360; j++) {
    const k = (first + j) % 360;
    if (ok[k]) {
      if (!run) run = { start: k, len: 0 }; else run.len++;
      if (!best || run.len > best.len) best = { ...run };
    } else run = null;
  }
  return best;
}

/** Notlösung, wenn nichts passt: gleichmäßig über ALLE erlaubten Winkel (auch über Lücken hinweg). */
function spread(n, cx, cy, R, rr, vis) {
  const ok = [];
  for (let k = 0; k < 360; k++) { const p = pos(cx, cy, R, k); ok.push(inVis(p.x, p.y, rr, vis)); }
  const first = ok.indexOf(false);
  if (first < 0 || !ok.some(Boolean)) return null;
  const angles = [];
  for (let j = 1; j <= 360; j++) if (ok[(first + j) % 360]) angles.push(first + j);   // fortlaufend, ohne Sprung bei 360
  const items = [];
  for (let i = 0; i < n; i++) items.push(pos(cx, cy, R, angles[n === 1 ? angles.length >> 1 : Math.round(i * (angles.length - 1) / (n - 1))]));
  return { items, arc: [angles[0], angles.at(-1)] };
}

function place(n, cx, cy, R, d, vis, groups, cramped = false) {
  const rr = d / 2 + 2;
  const { steps, wrap, inner } = weights(n, groups);
  const dmin = 2 * Math.asin(Math.min(1, (d + RADIAL.gap) / (2 * R))) / RAD;
  if (!cramped && (d + RADIAL.gap) > 2 * R) return null;
  const arc = largestArc(cx, cy, R, rr, vis);
  if (cramped && arc !== 'full') { const res = spread(n, cx, cy, R, d / 2, vis); if (res) return res; }
  let start, base, arcOut = null;
  if (arc === 'full' || (cramped && !arc)) {
    base = 360 / (inner + wrap);
    if (!cramped && base < dmin) return null;
    start = -90;
  } else {
    if (!arc) return null;
    arcOut = [arc.start, arc.start + arc.len];
    if (n === 1) return { items: [pos(cx, cy, R, arc.start + arc.len / 2)], arc: arcOut };
    base = arc.len / inner;
    if (!cramped) {
      base = Math.min(base, RADIAL.maxStepDeg);
      if (base < dmin) return null;
    }
    start = arc.start + (arc.len - base * inner) / 2;
  }
  const items = [];
  let a = start;
  for (let i = 0; i < n; i++) {
    a += base * steps[i];
    items.push(pos(cx, cy, R, a));
  }
  if (!cramped && !items.every((p) => inVis(p.x, p.y, d / 2, vis))) return null;
  return { items, arc: arcOut };
}

/**
 * Lage der n Knöpfe. groups[i] = Gruppe des i-ten Eintrags (Wechsel = Lücke).
 * Ergebnis: {R, d, r, items: [{x, y, angle, r}], arc: [von, bis] | null (ganzer Kreis), cramped}
 */
export function ringLayout(n, { cx, cy, u, vis, groups = null }) {
  const out = (R, d, res, cramped) => ({
    R, d, r: d / 2, cramped, arc: res.arc,
    items: res.items.map((p) => ({ x: p.x, y: p.y, angle: ((p.angle % 360) + 540) % 360 - 180, r: d / 2 })),
  });
  if (n <= 0) { const d = diameterFor(u); return out(radiusRange(u, d)[0], d, { items: [], arc: null }, false); }
  for (let d = diameterFor(u); d >= RADIAL.dMin; d -= 2) {
    const [Rmin, Rmax] = radiusRange(u, d);
    const radii = [];
    for (let R = Rmin; R < Rmax; R += RADIAL.rStep) radii.push(R);
    radii.push(Math.max(Rmin, Rmax));
    for (const R of radii) {
      const res = place(n, cx, cy, R, d, vis, groups);
      if (res) return out(R, d, res, false);
    }
  }
  const d = RADIAL.dMin;
  const [Rmin, Rmax] = radiusRange(u, d);
  const R = Math.max(Rmin, Rmax);
  return out(R, d, place(n, cx, cy, R, d, vis, groups, true), true);
}

const rectInVis = (b, vis) => b[0] >= vis[0] && b[1] >= vis[1] && b[2] <= vis[2] && b[3] <= vis[3];
const rectHitsCircle = (b, c) => {
  const x = Math.max(b[0], Math.min(c.x, b[2])), y = Math.max(b[1], Math.min(c.y, b[3]));
  return Math.hypot(c.x - x, c.y - y) < c.r;
};
const rectsOverlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Platz für das Label (w × h) eines Knopfs btn {x, y, angle, r}: radial außen, oberhalb, unterhalb,
 * links, rechts – der erste ganz in vis ohne Überschneidung mit anderen Knöpfen (others) und dem Kopf
 * (head {cx, cy, w, h}). Sonst 'hub': mittig unter der Kopfmitte. Ergebnis {left, top, place}.
 */
export function placeLabel(btn, w, h, vis, others, head) {
  const gap = btn.r + 6;
  const ux = Math.cos(btn.angle * RAD), uy = Math.sin(btn.angle * RAD);
  const ext = Math.abs(ux) * w / 2 + Math.abs(uy) * h / 2;
  const cands = [
    ['out', btn.x + ux * (gap + ext), btn.y + uy * (gap + ext)],
    ['above', btn.x, btn.y - gap - h / 2],
    ['below', btn.x, btn.y + gap + h / 2],
    ['left', btn.x - gap - w / 2, btn.y],
    ['right', btn.x + gap + w / 2, btn.y],
  ];
  const headRect = [head.cx - head.w / 2, head.cy - head.h / 2, head.cx + head.w / 2, head.cy + head.h / 2];
  for (const [where, x, y] of cands) {
    const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    if (!rectInVis(b, vis) || rectsOverlap(b, headRect)) continue;
    if (others.some((o) => rectHitsCircle(b, o))) continue;
    return { left: b[0], top: b[1], place: where };
  }
  return { left: head.cx - w / 2, top: head.cy + 0.32 * head.w - h / 2, place: 'hub' };
}

/** Trefferflächen für Python (Klick-Durchlass): Scheibe um die Kopfmitte. Format erweiterbar ({r: [l, t, r, b]}). */
export function hitShapes(layout, cx, cy) {
  const r1 = (v) => Math.round(v * 10) / 10;
  return [{ c: [r1(cx), r1(cy), r1(layout.R + layout.d / 2 + RADIAL.hitPad)] }];
}
