// Hintergrund: Himmel nach Uhrzeit (mit Sternen in der Nacht) und je nach Jahreszeit
// Schnee, Blütenblätter, Blätter, Glühwürmchen, Fledermäuse oder Feuerwerk.
// Ruhig und dezent – Funke bleibt die Hauptsache. Kein shadowBlur, wenige Zeichenaufrufe.
//
// Modi: 'snow' | 'petals' | 'leaves' | 'fireflies' | 'bats' | 'fireworks' | null (nur Himmel).
// Partikel liegen in Bildschirmanteilen (0..1), damit sie bei jeder Größe passen.
// Himmel + Sterne (+ Schnee am Boden) werden in ein kleines Bild (¼ Auflösung) gerechnet
// und nur bei Thema-, Viertelstunden-, Größen- oder Moduswechsel neu gezeichnet.
// Desk-Fenster (backdrop.desk): nur wenige „Jahreszeit-Teilchen“ (BACKDROP.deskMax) im Fenster –
// kein Himmel, keine Sterne, kein Feuerwerk, keine Fledermäuse, kein Schnee am Boden.

import { BACKDROP } from '../config.js';
import { rand, clamp, lerp } from '../util.js';

const TAU = Math.PI * 2;
const TWINKLE = 6;   // so viele Sterne funkeln live

/** Leinwand für Zwischenbilder (ohne document, z. B. im Test: null). */
function makeCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext && c.getContext('2d');
  return ctx ? { c, ctx } : null;
}

/** Feste Pseudo-Zufallszahlen (Sterne bleiben beim Neuzeichnen an ihrem Platz). */
function seeded(n) {
  let s = n * 9301 + 49297;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

/** 0 = Tag, 1 = Nacht (Übergang 19–21 und 5–7 Uhr). */
export function nightness(hour) {
  if (hour >= 21 || hour < 5) return 1;
  if (hour >= 19) return (hour - 19) / 2;
  if (hour < 7) return 1 - (hour - 5) / 2;
  return 0;
}

/** Himmelsfarben zur Stunde: { top, aTop, bot, aBot } (linear zwischen den Stützpunkten). */
export function skyAt(hour, bd) {
  const pts = BACKDROP.sky[bd] || BACKDROP.sky.dark;
  const h = ((hour % 24) + 24) % 24;
  let a = pts[pts.length - 1], b = pts[0], k;
  if (h >= pts[0][0] && h < pts[pts.length - 1][0]) {
    let i = 1;
    while (pts[i][0] <= h) i++;
    a = pts[i - 1]; b = pts[i];
    k = (h - a[0]) / (b[0] - a[0]);
  } else {
    k = 0;   // nachts zwischen dem letzten und ersten Stützpunkt: gleich (Nacht)
  }
  const mixC = (c1, c2) => {
    const A = c1.split(',').map(Number), B = c2.split(',').map(Number);
    return A.map((v, j) => Math.round(lerp(v, B[j], k))).join(',');
  };
  return { top: mixC(a[1], b[1]), aTop: lerp(a[2], b[2], k), bot: mixC(a[3], b[3]), aBot: lerp(a[4], b[4], k) };
}

export class Backdrop {
  constructor({ reduceMotion = false } = {}) {
    this.reduceMotion = reduceMotion;
    this.enabled = true;
    this.desk = false;          // Desk-Fenster: nur wenige Teilchen (vor dem ersten update setzen)
    this.force = null;          // ?backdrop=… bzw. Demo: Modus erzwingen
    this.hourOverride = null;   // Demo: Himmel zu einer anderen Uhrzeit
    this.mode = undefined;
    this.parts = [];            // fallende/schwebende Partikel
    this.bats = [];
    this.bursts = [];           // Feuerwerk: { x, y, age, sparks: [{ vx, vy, c }] }
    this.nextBat = 0;
    this.nextFirework = 0;
    this.time = 0;
    this.hour = 12;
    this.date = new Date();
    this.asleep = false;
    this.sky = null; this.skyKey = ''; this.skyBuilds = 0;
    this.glow = null; this.glowKey = '';
    const r = seeded(7);
    this.stars = Array.from({ length: BACKDROP.max.stars }, () => ({ x: r(), y: r() * 0.55, s: 0.5 + r(), a: r() }));
  }

  /** Wie viele Partikel der Modus hat (reduceMotion: halb so viele, still). */
  count(mode) {
    const M = BACKDROP.max, D = BACKDROP.deskMax;
    const n = this.desk
      ? { snow: D.snow, petals: D.petals, leaves: D.leaves, fireflies: D.fireflies, bats: D.leaves }[mode] || 0   // bats: nur Blätter
      : { snow: M.snow, petals: M.petals, leaves: M.leaves, fireflies: M.fireflies, bats: 4 }[mode] || 0;   // bats: ein paar Blätter dazu
    return this.reduceMotion ? Math.floor(n / 2) : n;
  }

  newPart(mode, anywhere) {
    const p = { x: rand(0, 1), y: anywhere ? rand(0, 1) : rand(-0.08, -0.02), phase: rand(0, TAU), rot: rand(0, TAU), c: Math.floor(rand(0, 3)) };
    switch (mode) {
      case 'snow': Object.assign(p, { r: rand(0.004, 0.009), vy: rand(0.03, 0.07), vx: 0, sway: rand(0.004, 0.012) }); break;
      case 'petals': Object.assign(p, { vy: 0.04 * rand(0.8, 1.2), vx: 0.03 * rand(0.6, 1.2), vr: rand(-1.5, 1.5), sway: 0.006 }); break;
      case 'fireflies': Object.assign(p, { y: rand(0.5, 0.95), vx: rand(-0.02, 0.02), vy: rand(-0.015, 0.015), sway: 0 }); break;
      default: Object.assign(p, { vy: 0.05 * rand(0.8, 1.2), vx: rand(-0.01, 0.01), vr: rand(-2, 2), sway: 0.015 }); break;   // leaves
    }
    return p;
  }

  /** Neuer Modus: Partikel über die ganze Fläche verteilen. */
  seed(mode) {
    this.parts = [];
    const n = this.count(mode);
    const kind = mode === 'bats' ? 'leaves' : mode;
    for (let i = 0; i < n; i++) this.parts.push(this.newPart(kind, true));
    this.bats = []; this.bursts = [];
    this.nextBat = rand(1, 4); this.nextFirework = 0.5;
  }

  /** Abstand zum nächsten Feuerwerk (s) oder null (keins). */
  fireworkGap() {
    const d = this.date, h = this.hour, m = d.getMonth(), day = d.getDate();
    const eve = m === 11 && day === 31, ny = m === 0 && day === 1;
    if (this.force === 'fireworks' || (eve && h >= 23.9) || (ny && h < 0.4)) return rand(1.2, 2.5);
    if ((eve && h >= 18) || (ny && h < 2)) return 25;
    return null;
  }

  update(dt, { mode = null, hour = 12, date = new Date(), asleep = false } = {}) {
    this.hour = this.hourOverride ?? hour;
    this.date = date;
    this.asleep = asleep;
    if (mode !== this.mode) { this.mode = mode; this.seed(mode); }
    if (this.reduceMotion || !this.enabled) return;   // reduceMotion: alles steht still
    const d = dt * (asleep ? 0.4 : 1);
    this.time += d;
    const kind = mode === 'bats' ? 'leaves' : mode;
    for (const p of this.parts) {
      p.rot += (p.vr || 0) * d;
      p.phase += d * (kind === 'fireflies' ? 2.2 : 1.3);
      if (kind === 'fireflies') {
        p.vx = clamp(p.vx + rand(-0.02, 0.02) * d, -0.03, 0.03);
        p.vy = clamp(p.vy + rand(-0.02, 0.02) * d, -0.02, 0.02);
        p.x += p.vx * d; p.y += p.vy * d;
        if (p.x < 0.02 || p.x > 0.98) p.vx = -p.vx;
        if (p.y < 0.5 || p.y > 0.95) p.vy = -p.vy;
        p.x = clamp(p.x, 0.02, 0.98); p.y = clamp(p.y, 0.5, 0.95);
      } else {
        p.x += p.vx * d; p.y += p.vy * d;
        if (p.y > 1.05 || p.x > 1.1 || p.x < -0.1) Object.assign(p, this.newPart(kind, false));
      }
    }
    // Fledermäuse: ab und zu eine quer durchs obere Drittel
    if (mode === 'bats' && !this.desk) {
      this.nextBat -= d;
      if (this.nextBat <= 0 && this.bats.length < BACKDROP.max.bats) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        this.bats.push({ x: dir > 0 ? -0.05 : 1.05, y: rand(0.06, 0.3), dir, phase: rand(0, TAU) });
        this.nextBat = rand(8, 20);
      }
      for (const b of this.bats) { b.x += b.dir * 0.12 * d; b.phase += d; }
      this.bats = this.bats.filter((b) => b.x > -0.1 && b.x < 1.1);
    }
    // Feuerwerk
    for (const b of this.bursts) b.age += d;
    this.bursts = this.bursts.filter((b) => b.age < 1.6);
    if (mode === 'fireworks' && !this.desk) {
      this.nextFirework -= d;
      if (this.nextFirework <= 0) {
        const gap = this.fireworkGap();
        this.nextFirework = gap == null ? 5 : gap * (asleep ? 3 : 1);
        if (gap != null) this.burst();
      }
    }
  }

  burst() {
    const x = Math.random() < 0.5 ? rand(0.1, 0.35) : rand(0.65, 0.9);
    const sparks = [];
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU + rand(-0.1, 0.1), v = rand(0.15, 0.3);
      sparks.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: i % 4 });
    }
    this.bursts.push({ x, y: rand(0.08, 0.3), age: 0, sparks });
    // höchstens 90 Funken gleichzeitig
    while (this.bursts.length * 24 > BACKDROP.max.fireworks) this.bursts.shift();
  }

  /** Wie viele Partikel gerade leben (Test). */
  get size() { return this.parts.length + this.bats.length + this.bursts.reduce((n, b) => n + b.sparks.length, 0); }

  // ---------- Zeichnen ----------

  draw(ctx, { W, H, S, t, now, hour }) {
    const h = this.hourOverride ?? hour ?? this.hour;
    const bd = t.bd === 'light' ? 'light' : 'dark';
    const C = BACKDROP.color[bd];
    const night = nightness(h);
    if (!this.desk) this.drawSky(ctx, W, H, S, t, h, bd);
    ctx.save();
    ctx.shadowBlur = 0;
    // Sterne funkeln (nur ein paar, live)
    if (night > 0.01 && !this.desk) {
      const [sc, , a1] = C.stars;
      ctx.fillStyle = `rgb(${sc})`;
      for (let i = 0; i < TWINKLE; i++) {
        const s = this.stars[i];
        ctx.globalAlpha = night * (this.reduceMotion ? 0.45 : 0.3 + 0.3 * Math.sin(now / 700 + i)) * (a1 / 0.6);
        ctx.fillRect(s.x * W - 1, s.y * H - 1, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
    // im Schlaf nur die Hälfte
    const n = this.asleep ? Math.ceil(this.parts.length / 2) : this.parts.length;
    const mode = this.mode;
    const kind = mode === 'bats' ? 'leaves' : mode;
    const sway = (p) => (this.reduceMotion ? 0 : Math.sin(p.phase) * (p.sway || 0));
    if (kind === 'snow') {
      const [c, a] = C.snow;
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p = this.parts[i], x = (p.x + sway(p)) * W, y = p.y * H, r = p.r * S;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
      }
      ctx.fill();
    } else if (kind === 'petals') {
      const [c, a] = C.petals;
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const p = this.parts[i], x = (p.x + sway(p)) * W, y = p.y * H;
        ctx.moveTo(x + S * 0.012, y); ctx.ellipse(x, y, S * 0.012, S * 0.007, p.rot, 0, TAU);
      }
      ctx.fill();
    } else if (kind === 'leaves') {
      const [cols, a] = C.leaves;
      const L = S * 0.016;
      for (let ci = 0; ci < cols.length; ci++) {   // je Farbe ein Pfad
        ctx.fillStyle = `rgba(${cols[ci]},${a})`;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const p = this.parts[i];
          if (p.c !== ci) continue;
          const x = (p.x + sway(p)) * W, y = p.y * H;
          const rot = p.rot + (this.reduceMotion ? 0 : Math.sin(p.phase * 1.7) * 0.6);   // taumeln
          const cs = Math.cos(rot), sn = Math.sin(rot), w = 0.55 * (this.reduceMotion ? 1 : 0.6 + 0.4 * Math.abs(Math.cos(p.phase)));
          const pt = (dx, dy) => [x + dx * cs - dy * sn, y + dx * sn + dy * cs];
          const P = [pt(0, -L), pt(L * w, 0), pt(0, L), pt(-L * w, 0)];
          ctx.moveTo(...P[0]); ctx.lineTo(...P[1]); ctx.lineTo(...P[2]); ctx.lineTo(...P[3]); ctx.closePath();
        }
        ctx.fill();
      }
    } else if (kind === 'fireflies' && (h >= 19 || h < 5)) {
      const sprite = this.glowSprite(C.fireflies);
      const sz = Math.max(12, S * 0.04);
      for (let i = 0; i < n; i++) {
        const p = this.parts[i];
        ctx.globalAlpha = this.reduceMotion ? 0.6 : 0.3 + 0.7 * Math.max(0, Math.sin(p.phase));
        const x = p.x * W, y = p.y * H;
        if (sprite) ctx.drawImage(sprite, x - sz / 2, y - sz / 2, sz, sz);
        else { ctx.fillStyle = `rgb(${C.fireflies})`; ctx.beginPath(); ctx.arc(x, y, sz * 0.12, 0, TAU); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    }
    // Fledermäuse
    if (this.bats.length && !this.reduceMotion) {
      const [c, a] = C.bats;
      ctx.fillStyle = `rgba(${c},${a})`;
      const w = S * 0.035;
      ctx.beginPath();
      for (const b of this.bats) {
        const x = b.x * W, y = (b.y + Math.sin(b.phase * 3) * 0.01) * H, flap = Math.sin(now / 90) * w * 0.5;
        for (const side of [-1, 1]) {   // zwei Flügel aus je zwei Bezierkurven
          ctx.moveTo(x, y);
          ctx.bezierCurveTo(x + side * w * 0.3, y - flap - w * 0.2, x + side * w * 0.7, y - flap, x + side * w, y - flap * 0.6);
          ctx.bezierCurveTo(x + side * w * 0.6, y - flap * 0.2 + w * 0.1, x + side * w * 0.3, y + w * 0.15, x, y + w * 0.08);
        }
      }
      ctx.fill();
    }
    // Feuerwerk
    if (this.bursts.length && !this.reduceMotion) {
      const cols = [t.accentA, t.accentB, t.blush, t.spark].map((c) => (c[0] === '#' ? c : `rgb(${c})`));
      const g = 0.15;
      for (const b of this.bursts) {
        ctx.globalAlpha = clamp(1 - b.age / 1.6, 0, 1);
        const ox = b.x * W, oy = b.y * H, k = b.age, sz = b.age < 0.4 ? 3 : 2;
        for (let ci = 0; ci < 4; ci++) {
          ctx.fillStyle = cols[ci];
          for (const s of b.sparks) {
            if (s.c !== ci) continue;
            ctx.fillRect(ox + s.vx * k * S - sz / 2, oy + (s.vy * k + 0.5 * g * k * k) * S - sz / 2, sz, sz);
          }
        }
      }
    }
    ctx.restore();
  }

  /** Himmelsverlauf + Sterne (+ Schnee am Boden), gecacht in ¼ Auflösung. */
  drawSky(ctx, W, H, S, t, h, bd) {
    const key = [t.label, bd, Math.floor(h * 4), Math.round(W), Math.round(H), this.mode === 'snow'].join('|');
    if (key !== this.skyKey || !this.sky) {
      const w = Math.max(1, Math.ceil(W / 4)), hh = Math.max(1, Math.ceil(H / 4));
      if (!this.sky || this.sky.c.width !== w || this.sky.c.height !== hh) this.sky = makeCanvas(w, hh);
      this.skyKey = key;
      if (this.sky) {
        this.skyBuilds++;
        const c = this.sky.ctx;
        c.setTransform?.(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, w, hh);
        c.scale?.(w / W, hh / H);
        this.paintSky(c, W, H, S, t, h, bd);
      }
    }
    if (this.sky) ctx.drawImage(this.sky.c, 0, 0, W, H);
    else this.paintSky(ctx, W, H, S, t, h, bd);   // ohne Zwischenbild direkt zeichnen
  }

  paintSky(c, W, H, S, t, h, bd) {
    const k = t.skyAlpha ?? 1;
    const sky = skyAt(h, bd);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `rgba(${sky.top},${sky.aTop * k})`);
    g.addColorStop(0.6, `rgba(${sky.bot},${sky.aBot * k})`);
    g.addColorStop(1, `rgba(${sky.bot},0)`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const night = nightness(h);
    if (night > 0.01) {
      const [sc, a0, a1] = BACKDROP.color[bd].stars;
      c.fillStyle = `rgb(${sc})`;
      for (let i = TWINKLE; i < this.stars.length; i++) {
        const s = this.stars[i];
        c.globalAlpha = night * lerp(a0, a1, s.a);
        const r = Math.max(1.2, S * 0.0025 * s.s);
        c.fillRect(s.x * W - r, s.y * H - r, r * 2, r * 2);
      }
      c.globalAlpha = 1;
    }
    if (this.mode === 'snow') {   // Schnee am Boden: sanfte Wellenlinie
      const y0 = H * 0.93, amp = H * 0.012;
      c.beginPath(); c.moveTo(0, H);
      for (let i = 0; i <= 24; i++) {
        const x = i / 24 * W;
        c.lineTo(x, y0 + Math.sin(i / 24 * TAU * 2.3 + 0.7) * amp);
      }
      c.lineTo(W, H); c.closePath();
      if (bd === 'light') {
        c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
        c.strokeStyle = 'rgba(200,210,230,0.8)'; c.lineWidth = 2; c.stroke();
      } else {
        c.fillStyle = `rgba(${BACKDROP.color.dark.snow[0]},0.5)`; c.fill();
      }
    }
  }

  /** Glüh-Sprite für Glühwürmchen, einmal pro Farbe vorgerendert (24×24). */
  glowSprite(color) {
    if (this.glowKey === color) return this.glow?.c || null;
    this.glowKey = color;
    this.glow = makeCanvas(24, 24);
    if (this.glow) {
      const c = this.glow.ctx;
      const g = c.createRadialGradient(12, 12, 0, 12, 12, 12);
      g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(0.25, `rgba(${color},0.6)`); g.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 24, 24);
    }
    return this.glow?.c || null;
  }
}
