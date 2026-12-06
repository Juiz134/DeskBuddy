// Zeichnet den Buddy: einen schwebenden Kopf (Squircle) mit leuchtenden
// Augen, dazu Kopfhörer, Licht-Ringe, Fokus-Brille, Wasserglas, Winke-Hand, Kostüme und kleine Effekte.
// Liest nur brain.face und die Partikel – keine eigene Logik. Der Hintergrund (Himmel,
// Schnee …) kommt aus backdrop.js, wenn renderer.backdrop gesetzt ist.
// Desk-Modus (renderer.desk): transparentes Fenster – jedes Frame leeren, keine Vollflächen-Füllung,
// Kopfgröße aus der Fenstergröße (DESK), weiche Blende an den Fensterkanten.

import { FONT, COSTUME, DESK } from '../config.js';
import { clamp } from '../util.js';

const TAU = Math.PI * 2;
const HEAD_MAX_PX = 360;      // Kopf wird nie breiter als das …
const HEAD_OF_SHORT = 0.62;   // … oder als dieser Anteil der kürzeren Bildseite
const HEAD_ASPECT = 0.9;      // Höhe / Breite
const SQUIRCLE_N = 3.6;       // Kopfform: kleiner = runder
// Gesicht (Anteile der Kopfbreite u, EYE_Y der Kopfhöhe): Augen etwas unter
// der Mitte, groß und nah beieinander, Mund knapp darunter – Kindchenschema.
const EYE_Y = 0.03;           // Augenmitte unter der Kopfmitte
const EYE_R = 0.072;          // halbe Augenbreite
const EYE_H = 0.25;           // Augenhöhe
const EYE_GAP = 0.18;         // Abstand Augenmitte – Gesichtsmitte
const GAZE_Y = 0.08;          // wie weit die Augen beim Hoch-/Runterschauen wandern
const MOUTH_DY = 0.215;       // Mund unter der Augenmitte
const BLUSH_DX = 0.07, BLUSH_DY = 0.12;   // Wangen neben/unter den Augen

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = this.H = this.S = this.u = 0;
    this.backdrop = null;   // optional: Hintergrund (backdrop.js)
    this.desk = false;      // Desk-Fenster (?desk)
    this.baseY = 0;         // Kopfmitte in Ruhe
    this.drawn = null;      // Desk: zuletzt gezeichnete Kopf-Lage {cx, cy, w, h}
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.W = innerWidth; this.H = innerHeight; this.S = Math.min(this.W, this.H);
    if (this.desk) {
      // Fenster ist 2.2u × 2.4u; passt es nicht genau (Browser-Test), mittig einpassen
      this.u = Math.min(this.W / DESK.wU, this.H / DESK.hU);
      this.baseY = (this.H - DESK.hU * this.u) / 2 + DESK.headYU * this.u;
    } else {
      this.u = Math.min(this.S * HEAD_OF_SHORT, HEAD_MAX_PX);   // Kopfbreite = Grundeinheit
      this.baseY = this.H * 0.47;
    }
    this.drawn = null;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Lage des Kopfes (für Gesten und Blick): in Ruhe – im Desk-Modus die zuletzt gezeichnete (mit Hüpfen/Wachsen). */
  headBox() {
    if (this.desk && this.drawn) return { ...this.drawn };
    return { cx: this.W / 2, cy: this.baseY, w: this.u, h: this.u * HEAD_ASPECT };
  }

  /** env: { hour } – Uhrzeit für den Hintergrund. */
  draw(now, f, particles, theme, reduceMotion, env = {}) {
    const { ctx, W, H, u } = this;
    this.t = theme;
    const float = reduceMotion ? 0 : Math.sin(now / (f.asleep ? 1500 : 900)) * u * (f.asleep ? 0.012 : 0.018);

    // Kopfmitte: leicht in Blickrichtung gedreht, schwebt und hüpft
    const baseY = this.baseY;
    const shake = f.shake ? Math.sin(now / 16) * f.shake * u * 0.012 : 0;   // Zittern / Schnurren
    const cx = W / 2 + f.gazeX * u * 0.04 + shake;
    const cy = baseY + f.bounce * u * 1.6 * (this.desk ? DESK.liftScale : 1) + float + f.gazeY * u * 0.02;
    const hw = u, hh = u * HEAD_ASPECT;
    const floorY = baseY + hh / 2 + u * 0.2;
    if (this.desk) {
      ctx.clearRect(0, 0, W, H);   // transparentes Fenster: sonst schmiert jedes Bild über das letzte
      const g = f.grow || 1;
      this.drawn = { cx, cy, w: hw * g, h: hh * g };
    }

    this.background(now, f, cx, cy, floorY, env);
    this.floor(W / 2, floorY, cy - baseY, f);
    this.rings(particles, cx, cy);

    ctx.save();
    // Neigen um die Unterkante, Stauchen beim Hüpfen
    ctx.translate(cx, cy + hh / 2);
    ctx.rotate(f.tilt);
    // Atmen: ganz leicht höher und schmaler, im Schlaf langsamer und tiefer
    const breath = reduceMotion ? 0 : Math.sin(now / (f.asleep ? 950 : 620)) * (f.asleep ? 0.018 : 0.01);
    ctx.scale(1 / f.squash * (1 - breath * 0.5), f.squash * (1 + breath));
    ctx.translate(-cx, -(cy + hh / 2));
    if (Math.abs(f.grow - 1) > 0.001) {   // Atem-Übung: Kopf wächst um die Mitte
      ctx.translate(cx, cy); ctx.scale(f.grow, f.grow); ctx.translate(-cx, -cy);
    }
    if (f.spin) {   // Salto: Drehung um die Kopfmitte
      ctx.translate(cx, cy); ctx.rotate(f.spin); ctx.translate(-cx, -cy);
    }

    const dress = f.costume && f.costumeA > 0.01;
    if (dress) this.costume('back', cx, cy, hw, hh, f, now);
    if (f.phones > 0.01) this.headphonesBand(cx, cy, hw, hh, f);
    this.head(cx, cy, hw, hh);
    this.faceScreen(cx, cy, hw, hh, f);
    if (dress) this.costume('front', cx, cy, hw, hh, f, now);
    if (f.phones > 0.01) this.headphonesPods(cx, cy, hw, f);
    if (f.sweat > 0.02) this.sweat(cx + hw * 0.47, cy - hh * 0.42, f.sweat);
    if (f.glass > 0.01) this.glass(cx, cy + hh * EYE_Y, f);
    if (f.hand > 0.01) this.hand(cx, cy, hw, f, now);
    ctx.restore();

    this.particles(particles, W / 2, baseY);
    if (this.desk) this.edgeFade();
  }

  /** Desk: Ränder weich ausblenden (destination-out), damit nichts hart am Fensterrand abreißt. */
  edgeFade() {
    const { ctx, W, H } = this;
    const e = Math.min(DESK.edgeFade, W / 4, H / 4);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [
      [0, 0, 0, e, 0, 0, W, e], [0, H, 0, H - e, 0, H - e, W, e],
      [0, 0, e, 0, 0, 0, e, H], [W, 0, W - e, 0, W - e, 0, e, H],
    ]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.restore();
  }

  // ---------- Umgebung ----------
  background(now, f, cx, cy, floorY, env) {
    const { ctx, W, H, S, u, t } = this;
    if (!this.desk) {   // im Desk-Fenster bleibt der Desktop sichtbar
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.6);
      bg.addColorStop(0, t.bgCenter); bg.addColorStop(1, t.bg);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    }
    // Himmel nach Uhrzeit und Jahreszeit (Schnee, Blätter, Feuerwerk …)
    if (this.backdrop?.enabled) this.backdrop.draw(ctx, { W, H, S, u, t, floorY, now, hour: env.hour ?? 12 });

    // Musik: weiches Licht hinter dem Kopf, wechselt langsam die Farbe, pulsiert im Takt
    if (f.vibe > 0.01) {
      const mixAB = (Math.sin(now / 2600) + 1) / 2;
      for (const [c, a] of [[t.accentA, 1 - mixAB], [t.accentB, mixAB]]) {
        const r = this.desk ? u * (0.9 + f.beat * 0.15) : u * (1.1 + f.beat * 0.25);   // Desk: kleiner Schein
        const g = ctx.createRadialGradient(cx, cy, u * 0.2, cx, cy, r);
        g.addColorStop(0, `rgba(${c},${t.glowStrength * f.vibe * a * (0.55 + f.beat * 0.45)})`);
        g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g;
        if (this.desk) ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        else ctx.fillRect(0, 0, W, H);
      }
    }
    // Müde/Schlaf: Raum wird dunkler (Desk: nicht – Schlaf zeigen Augen, Wangen und Zzz)
    if (f.dim > 0.01 && !this.desk) {
      ctx.fillStyle = `rgba(${t.dim},${0.35 * f.dim})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  floor(x, y, lift, f) {
    const { ctx, u, t } = this;
    if (f && f.focusP >= 0) this.focusRing(x, y, f.focusP);
    const k = clamp(1 + lift / (u * 0.25), 0.55, 1.25);   // höher = kleinerer, blasserer Schatten
    const g = ctx.createRadialGradient(x, y, 0, x, y, u * 0.42 * k);
    g.addColorStop(0, `rgba(${t.shadow},${0.5 * k})`);
    g.addColorStop(1, `rgba(${t.shadow},0)`);
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y); ctx.scale(1, 0.16); ctx.translate(-x, -y);
    ctx.beginPath(); ctx.arc(x, y, u * 0.42 * k, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /** Fokus: Fortschritt als Ring um den Bodenschatten (ohne Zahlen). */
  focusRing(x, y, p) {
    const { ctx, u, t } = this;
    const rx = u * 0.55, ry = u * 0.088;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineWidth = u * 0.012;
    ctx.strokeStyle = `rgba(${t.inkRgb},0.12)`;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.stroke();
    if (p > 0.001) {
      ctx.strokeStyle = `rgba(${t.accentA},0.55)`;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, p)); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Kopf ----------
  head(cx, cy, w, h) {
    const { ctx, u, t } = this;
    ctx.save();
    squircle(ctx, cx, cy, w / 2, h / 2);
    const g = ctx.createLinearGradient(cx, cy - h / 2, cx, cy + h / 2);
    g.addColorStop(0, t.headTop); g.addColorStop(1, t.headBottom);
    ctx.shadowColor = t.headShadow; ctx.shadowBlur = u * 0.14; ctx.shadowOffsetY = u * 0.05;
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();

    // feine Lichtkante oben
    ctx.save();
    squircle(ctx, cx, cy, w / 2, h / 2);
    ctx.clip();
    const rim = ctx.createLinearGradient(cx, cy - h / 2, cx, cy + h * 0.1);
    rim.addColorStop(0, t.rim); rim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = rim; ctx.lineWidth = u * 0.014;
    squircle(ctx, cx, cy, w / 2 - u * 0.005, h / 2 - u * 0.005);
    ctx.stroke();
    ctx.restore();

    // weicher Glanz oben links – wirkt wie eine glatte, runde Oberfläche
    if (t.gloss > 0) {
      ctx.save();
      squircle(ctx, cx, cy, w / 2, h / 2);
      ctx.clip();
      const gx = cx - w * 0.22, gy = cy - h * 0.3;
      const gl = ctx.createRadialGradient(gx, gy, 0, gx, gy, w * 0.38);
      gl.addColorStop(0, `rgba(255,255,255,${t.gloss})`); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
      ctx.restore();
    }
  }

  faceScreen(cx, cy, w, h, f) {
    const { ctx, u, t } = this;
    const ex = f.gazeX * u * 0.12, ey = f.gazeY * u * GAZE_Y;
    const gap = u * EYE_GAP * (1 - Math.abs(f.gazeX) * 0.06);
    const eyeY = cy + h * EYE_Y + ey;
    const glow = t.glow ? (1 - f.dim * 0.6) * f.glow : 0;

    // Wangen: immer ein Hauch Röte, bei echter Freude deutlich
    const joy = clamp((f.cheek - 0.6) * 2.5, 0, 1);
    const blush = (0.14 + 0.4 * joy) * (1 - f.dim * 0.5);
    for (const side of [-1, 1]) {
      const x = cx + side * (gap + u * BLUSH_DX) + ex * 0.8, y = eyeY + u * BLUSH_DY;
      const g = ctx.createRadialGradient(x, y, 0, x, y, u * 0.085);
      g.addColorStop(0, `rgba(${t.blush},${blush})`);
      g.addColorStop(1, `rgba(${t.blush},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, u * 0.085, u * 0.05, 0, 0, TAU); ctx.fill();
    }

    ctx.save();
    if (glow) { ctx.shadowColor = t.glow; ctx.shadowBlur = u * 0.09 * glow; }
    ctx.fillStyle = t.eye; ctx.strokeStyle = t.eye;
    for (const side of [-1, 1]) {
      const persp = 1 + side * f.gazeX * 0.07;
      this.eye(cx + side * gap + ex, eyeY, u * EYE_R * f.scale * persp, u * EYE_H * f.scale * persp, side, f);
    }
    this.mouth(cx + ex * 0.6, eyeY + u * MOUTH_DY + ey * 0.2, f);
    ctx.restore();
    if (f.glasses > 0.01) this.glasses(cx, eyeY, w / 2, gap, ex, f.glasses);
  }

  /** Fokus-Brille: zwei abgerundete Gläser, Steg, Bügel bis zum Kopfrand. */
  glasses(cx, eyeY, hw, gap, ex, a) {
    const { ctx, u, t } = this;
    const lw = u * 0.2, lh = u * 0.3;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.lineWidth = u * 0.016; ctx.lineCap = 'round';
    ctx.strokeStyle = t.ink;
    for (const side of [-1, 1]) {
      const x = cx + side * gap + ex;
      ctx.beginPath(); ctx.roundRect(x - lw / 2, eyeY - lh / 2, lw, lh, u * 0.07);
      ctx.globalAlpha = a;
      ctx.fillStyle = `rgba(${t.accentA},0.08)`; ctx.fill();
      ctx.globalAlpha = a * 0.85;
      ctx.stroke();
      // Bügel: von der äußeren Kante bis kurz vor den Kopfrand
      ctx.beginPath(); ctx.moveTo(x + side * lw / 2, eyeY - u * 0.06); ctx.lineTo(cx + side * hw * 0.96, eyeY - u * 0.06); ctx.stroke();
    }
    // Steg zwischen den inneren Kanten
    const xl = cx - gap + ex + lw / 2, xr = cx + gap + ex - lw / 2;
    ctx.beginPath(); ctx.moveTo(xl, eyeY - u * 0.06); ctx.quadraticCurveTo((xl + xr) / 2, eyeY - u * 0.1, xr, eyeY - u * 0.06); ctx.stroke();
    ctx.restore();
  }

  /** Wasserglas vor dem Mund (Trink-Hinweis), kippt beim Trinken. */
  glass(cx, eyeY, f) {
    const { ctx, u, t } = this;
    const x = cx + u * 0.17, y = eyeY + u * 0.26 + (1 - f.glass) * u * 0.15;
    const top = u * 0.075, bot = u * 0.06, h = u * 0.1;
    const trapez = () => {
      ctx.beginPath();
      ctx.moveTo(-top / 2, -h / 2); ctx.lineTo(top / 2, -h / 2);
      ctx.lineTo(bot / 2, h / 2); ctx.lineTo(-bot / 2, h / 2); ctx.closePath();
    };
    ctx.save();
    ctx.translate(x, y); ctx.rotate(-f.glassTilt);
    ctx.globalAlpha = clamp(f.glass, 0, 1);
    ctx.shadowBlur = 0;
    // Wasser bis zur Füllhöhe
    ctx.save();
    trapez(); ctx.clip();
    const fill = h * clamp(f.glassFill, 0, 1);
    ctx.fillStyle = `rgba(${t.accentA},0.45)`;
    ctx.fillRect(-top, h / 2 - fill, top * 2, fill);
    ctx.restore();
    trapez();
    ctx.strokeStyle = t.ink; ctx.globalAlpha *= 0.8; ctx.lineWidth = u * 0.008; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  /** Kleine schwebende Roboter-Hand (Fäustling) neben dem Kopf – winkt. */
  hand(cx, cy, hw, f, now) {
    const { ctx, u, t } = this;
    const x = cx + f.handSide * hw * 0.62, y = cy + u * 0.05;
    const w = u * 0.09, h = u * 0.12;
    ctx.save();
    ctx.globalAlpha = clamp(f.hand, 0, 1);
    ctx.translate(x, y + h / 2);                       // Drehpunkt: Unterkante
    ctx.rotate(Math.sin(now / 110) * 0.5 * f.hand);
    const g = ctx.createLinearGradient(0, -h, 0, 0);
    g.addColorStop(0, t.headTop); g.addColorStop(1, t.headBottom);
    // im weißen Thema wäre die helle Kante unsichtbar -> dezente dunkle Kontur (wie beim Fell)
    ctx.fillStyle = g; ctx.strokeStyle = t.bd === 'light' ? COSTUME.line : t.rim; ctx.lineWidth = u * 0.006;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, u * 0.04); ctx.fill(); ctx.stroke();
    // Daumen zur Kopfseite hin
    ctx.beginPath(); ctx.ellipse(-f.handSide * w * 0.5, -h * 0.45, u * 0.025, u * 0.035, -f.handSide * 0.4, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---------- Kostüme ----------
  // layer 'back': hinter Kopf und Kopfhörer-Bügel (Hasenohren), 'front': nach dem Gesicht, vor den Hörmuscheln.
  // Hüte rutschen mit Kopfhörern etwas höher (über den Bügel).
  costume(layer, cx, cy, hw, hh, f, now) {
    const { ctx, u, t } = this;
    const name = f.costume;
    if ((layer === 'back') !== (name === 'bunny')) return;
    const C = COSTUME, light = t.bd === 'light';
    const yTop = cy - hh / 2;
    const lift = clamp(f.phones, 0, 1) * u * 0.05;
    ctx.save();
    ctx.globalAlpha *= clamp(f.costumeA, 0, 1);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const furLine = () => { if (light) { ctx.strokeStyle = C.line; ctx.lineWidth = u * 0.006; ctx.stroke(); } };
    switch (name) {
      case 'santa': {
        // Schal (unten um den Kopf), dann die Mütze
        ctx.save();
        squircle(ctx, cx, cy, hw / 2 + u * 0.02, hh / 2 + u * 0.02); ctx.clip();
        const sy = cy + hh * 0.40, sh = hh * 0.1 + u * 0.03;
        ctx.fillStyle = C.red; ctx.fillRect(cx - hw, sy, hw * 2, sh);
        ctx.fillStyle = C.redDark;
        for (const k of [-0.3, 0, 0.3]) ctx.fillRect(cx + k * u - u * 0.006, sy, u * 0.012, sh);
        ctx.restore();
        ctx.save();
        ctx.translate(cx + u * 0.22, sy + u * 0.02); ctx.rotate(0.15);
        ctx.fillStyle = C.red; ctx.beginPath(); ctx.roundRect(0, 0, u * 0.08, u * 0.2, u * 0.02); ctx.fill();
        ctx.fillStyle = C.redDark; ctx.fillRect(0, u * 0.16, u * 0.08, u * 0.012);
        ctx.restore();

        ctx.translate(cx, yTop); ctx.rotate(-0.1); ctx.translate(-cx, -yTop);
        const by = yTop + u * 0.06 - lift, bw = u * 0.62, bh = u * 0.09;
        const tipX = cx + u * 0.30, tipY = yTop - u * 0.22 - lift;
        const g = ctx.createLinearGradient(cx, tipY, cx, by);
        g.addColorStop(0, C.redDark); g.addColorStop(1, C.red);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx - bw * 0.46, by);
        ctx.quadraticCurveTo(cx - u * 0.12, yTop - u * 0.22 - lift, tipX, tipY);
        ctx.quadraticCurveTo(cx + u * 0.12, yTop - u * 0.06 - lift, cx + bw * 0.46, by);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = C.fur;
        ctx.beginPath(); ctx.roundRect(cx - bw / 2, by - bh / 2, bw, bh, bh / 2); ctx.fill(); furLine();
        ctx.beginPath(); ctx.arc(tipX, tipY, u * 0.05, 0, TAU); ctx.fill(); furLine();
        break;
      }
      case 'party': {
        const bx = cx + u * 0.12, by = yTop + u * 0.03 - lift, bw = u * 0.26, h = u * 0.32;
        ctx.translate(bx, by); ctx.rotate(0.25);
        const cone = () => { ctx.beginPath(); ctx.moveTo(-bw / 2, 0); ctx.lineTo(0, -h); ctx.lineTo(bw / 2, 0); ctx.closePath(); };
        cone(); ctx.fillStyle = `rgb(${t.accentA})`; ctx.fill();
        ctx.save(); cone(); ctx.clip();
        ctx.fillStyle = `rgb(${t.accentB})`;
        for (let i = 0; i < 3; i++) {   // diagonale Streifen
          const y0 = -h * (0.18 + i * 0.3);
          ctx.beginPath();
          ctx.moveTo(-bw, y0 + u * 0.05); ctx.lineTo(bw, y0 - u * 0.03); ctx.lineTo(bw, y0 - u * 0.075); ctx.lineTo(-bw, y0 + u * 0.005);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = t.spark;
        ctx.beginPath(); ctx.arc(0, -h, u * 0.035, 0, TAU); ctx.fill();
        break;
      }
      case 'flower': {
        const x = cx - 0.3 * hw, y = cy - 0.34 * hh;
        ctx.fillStyle = C.green;
        ctx.beginPath(); ctx.ellipse(x + u * 0.045, y + u * 0.03, u * 0.035, u * 0.015, 0.5, 0, TAU); ctx.fill();
        ctx.fillStyle = C.blossom;
        for (let i = 0; i < 5; i++) {
          const a = i * TAU / 5 - Math.PI / 2;
          ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * u * 0.034, y + Math.sin(a) * u * 0.034, u * 0.04, u * 0.025, a, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = C.blossomMid;
        ctx.beginPath(); ctx.arc(x, y, u * 0.022, 0, TAU); ctx.fill();
        break;
      }
      case 'bunny': {
        const wob = Math.sin(now / 700) * 0.03;
        const ew = u * 0.11, eh = u * 0.36, base = yTop + u * 0.06;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(cx + side * u * 0.17, base);
          ctx.rotate(side * 0.15 + wob * side);
          const g = ctx.createLinearGradient(0, -eh, 0, 0);
          g.addColorStop(0, t.headTop); g.addColorStop(1, t.headBottom);
          const ear = (h0, h1, k) => {   // Kapsel von -h1 bis -h0, k = Breitenfaktor
            ctx.beginPath(); ctx.roundRect(-ew * k / 2, -h1, ew * k, h1 - h0, ew * k / 2);
          };
          // unterer Teil (bzw. ganzes Ohr), rechtes Ohr: obere 30 % abgeknickt
          const bent = side > 0;
          ear(0, bent ? eh * 0.7 + ew / 2 : eh, 1); ctx.fillStyle = g; ctx.fill(); furLine();
          ctx.fillStyle = `rgba(${t.blush},0.55)`;
          ear(eh * 0.12, bent ? eh * 0.7 : eh * 0.88, 0.6); ctx.fill();
          if (bent) {
            ctx.translate(0, -eh * 0.7); ctx.rotate(0.5);
            ear(-ew / 2, eh * 0.3, 1); ctx.fillStyle = t.headTop; ctx.fill(); furLine();
            ctx.fillStyle = `rgba(${t.blush},0.55)`;
            ear(0, eh * 0.3 - ew * 0.25, 0.6); ctx.fill();
          }
          ctx.restore();
        }
        break;
      }
      case 'sunglasses': {   // auf der Stirn – verdeckt die Augen nie
        const y = cy - u * 0.27, lw = u * 0.17, lh = u * 0.09;
        ctx.strokeStyle = C.lenses; ctx.lineWidth = u * 0.012;
        ctx.beginPath(); ctx.moveTo(cx - u * 0.12 - lw / 2, y - lh * 0.25); ctx.lineTo(cx - hw * 0.49, y - lh * 0.1);
        ctx.moveTo(cx + u * 0.12 + lw / 2, y - lh * 0.25); ctx.lineTo(cx + hw * 0.49, y - lh * 0.1);
        ctx.moveTo(cx - u * 0.02, y - lh * 0.2); ctx.quadraticCurveTo(cx, y - lh * 0.45, cx + u * 0.02, y - lh * 0.2);
        ctx.stroke();
        for (const side of [-1, 1]) {
          const x = cx + side * u * 0.12;
          ctx.save();
          ctx.beginPath(); ctx.roundRect(x - lw / 2, y - lh / 2, lw, lh, u * 0.04);
          ctx.globalAlpha *= 0.9; ctx.fillStyle = C.lenses; ctx.fill();
          ctx.clip();
          ctx.globalAlpha = ctx.globalAlpha / 0.9;
          ctx.fillStyle = 'rgba(255,255,255,0.25)';   // diagonaler Glanz
          ctx.beginPath();
          ctx.moveTo(x - lw * 0.3, y + lh / 2); ctx.lineTo(x - lw * 0.05, y - lh / 2);
          ctx.lineTo(x + lw * 0.1, y - lh / 2); ctx.lineTo(x - lw * 0.15, y + lh / 2);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'pumpkin': {
        const y = yTop + u * 0.02 - lift, rx = u * 0.21, ry = u * 0.1;
        // Stiel und Ranke zuerst (der Kürbis liegt davor)
        ctx.fillStyle = C.stem;
        ctx.beginPath(); ctx.roundRect(cx - u * 0.015, y - ry - u * 0.05, u * 0.03, u * 0.07, u * 0.01); ctx.fill();
        ctx.strokeStyle = C.stem; ctx.lineWidth = u * 0.008;
        ctx.beginPath();
        for (let i = 0; i <= 16; i++) {   // kleine Spirale
          const a = i / 16 * TAU * 1.3, r = u * (0.006 + i * 0.0017);
          const px = cx + u * 0.04 + Math.cos(a) * r, py = y - ry - u * 0.02 + Math.sin(a) * r;
          ctx[i ? 'lineTo' : 'moveTo'](px, py);
        }
        ctx.stroke();
        ctx.fillStyle = C.orange;
        ctx.beginPath(); ctx.ellipse(cx, y, rx, ry, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = C.orangeDark; ctx.lineWidth = u * 0.01;
        for (const k of [-1, 1]) {   // Rippen
          ctx.beginPath(); ctx.ellipse(cx, y, rx * 0.45, ry * 0.95, 0, k < 0 ? Math.PI * 0.6 : -Math.PI * 0.4, k < 0 ? Math.PI * 1.4 : Math.PI * 0.4); ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  }

  // Augen sind Lichtkapseln. Gefühl zeigt sich an den Lidkanten:
  // schräge Oberkante = entschlossen/besorgt, gehobene Unterkante = konzentriert.
  // r = halbe Breite, h = Höhe.
  eye(x, y, r, h, side, f) {
    const { ctx, u, t } = this;
    const wink = side < 0 ? f.winkL : f.winkR;
    const happy = Math.max(f.happy, wink);
    if (f.squeeze > 0.5 && f.squeeze > happy) {   // zusammengekniffen: > <
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = r * 0.9;
      const s = r * 1.25 * Math.min(1, (f.squeeze - 0.5) * 2.5 + 0.4);
      ctx.beginPath();
      ctx.moveTo(x + side * s, y - s); ctx.lineTo(x - side * s * 0.6, y); ctx.lineTo(x + side * s, y + s);
      ctx.stroke();
      return;
    }
    const curve = Math.max(happy, f.sleep, f.squeeze * 2);
    const close = Math.min(1, curve * 2);
    const bend = Math.max(0, curve * 2 - 1);

    if (bend <= 0) {
      const open = Math.max(0.2, f.openNow * (1 - close));
      const eh = Math.max(h * open * (1 + f.browRaise * 0.1), r * 2);
      const top = y - eh / 2 - f.browRaise * u * 0.012;
      // Lider als Schnittkanten – direkt in die Form gerechnet (kein clip),
      // damit das Leuchten rundherum weich bleibt.
      const k = eh * 0.4 * f.browShow;
      const innerY = top + Math.max(0, f.browAngle) * k;
      const outerY = top + Math.max(0, -f.browAngle) * k;
      const lid = (px) => {   // Höhe der Oberlid-Kante an Stelle px
        const k = clamp(((px - x) * -side + r) / (2 * r), 0, 1);   // 0 = außen, 1 = innen
        return outerY + (innerY - outerY) * k;
      };
      const bottom = top + eh - f.squint * eh * 0.3;
      const topC = top + r, botC = top + eh - r, N = 16;
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {               // obere Rundung
        const a = Math.PI + (i / N) * Math.PI;
        const px = x + r * Math.cos(a);
        ctx[i ? 'lineTo' : 'moveTo'](px, Math.min(Math.max(topC + r * Math.sin(a), lid(px)), bottom));
      }
      for (let i = 0; i <= N; i++) {               // untere Rundung
        const a = (i / N) * Math.PI;
        const px = x + r * Math.cos(a);
        ctx.lineTo(px, Math.max(Math.min(botC + r * Math.sin(a), bottom), lid(px)));
      }
      ctx.closePath();
      // Tiefe: oben hell, unten in der Themenfarbe
      const g = ctx.createLinearGradient(0, top, 0, top + eh);
      g.addColorStop(0, t.eye); g.addColorStop(1, t.eyeDeep || t.eye);
      ctx.fillStyle = g;
      ctx.fill();
      // Glanzlichter (nur bei offenem Auge, nicht in ^ ‿ > <)
      if (eh > r * 2.4 && t.catch) {
        ctx.save();
        ctx.clip();
        ctx.shadowBlur = 0;
        ctx.fillStyle = t.catch;
        ctx.beginPath(); ctx.arc(x - r * 0.3 - f.gazeX * r * 0.25, top + r * 1.05, r * 0.42, 0, TAU); ctx.fill();
        ctx.globalAlpha *= 0.6;
        ctx.beginPath(); ctx.arc(x + r * 0.32, top + eh * 0.66, r * 0.17, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = t.eye;   // Mund braucht wieder die Augenfarbe
    } else {
      // ^ fröhlich, ‿ schlafend
      const dir = happy >= f.sleep ? -1 : 0.6;
      const half = r * 1.35;
      const ends = dir < 0 ? r * 0.4 * bend : 0;
      ctx.lineCap = 'round'; ctx.lineWidth = r * 0.95;
      ctx.beginPath();
      ctx.moveTo(x - half, y + ends);
      ctx.quadraticCurveTo(x, y + dir * r * 1.9 * bend, x + half, y + ends);
      ctx.stroke();
    }
  }

  mouth(x, y, f) {
    const { ctx, u } = this;
    const round = clamp(f.mouthRound, 0, 1);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = u * 0.024;

    if (round < 0.98) {
      ctx.save();
      ctx.globalAlpha = 1 - round;
      const half = u * 0.055 * f.mouthW;
      const dip = u * 0.03 * f.mouthDepth;
      const openH = u * 0.07 * f.mouthOpen;
      if (f.mouthOpen > 0.05) {
        ctx.beginPath();
        ctx.moveTo(x - half, y);
        ctx.quadraticCurveTo(x, y + dip * (1 - Math.min(1, f.mouthOpen)) * 0.5, x + half, y);
        ctx.quadraticCurveTo(x, y + Math.max(dip, u * 0.01) + openH * 1.7, x - half, y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(x - half, y);
        ctx.quadraticCurveTo(x, y + dip * 1.4, x + half, y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (round > 0.02) {
      ctx.save();
      ctx.globalAlpha = round;
      const rx = u * 0.03 * (0.75 + f.mouthOpen * 0.5), ry = u * 0.034 * (0.7 + f.mouthOpen * 0.8);
      ctx.beginPath(); ctx.ellipse(x, y + u * 0.012, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  sweat(x, y, a) {
    const { ctx, u, t } = this;
    const r = u * 0.028;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = t.drop;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 2.1);
    ctx.bezierCurveTo(x + r * 0.6, y - r, x + r, y - r * 0.2, x + r, y + r * 0.3);
    ctx.arc(x, y + r * 0.3, r, 0, Math.PI);
    ctx.bezierCurveTo(x - r, y - r * 0.2, x - r * 0.6, y - r, x, y - r * 2.1);
    ctx.fill();
    ctx.restore();
  }

  // ---------- Kopfhörer ----------
  // Bügel folgt mit kleinem Abstand der Kopfform, die Hörmuscheln sitzen
  // direkt an den Kopfseiten (Polster liegt am Kopf an, Schale außen).
  phonesGeom(cx, cy, w, f) {
    const { u } = this;
    const p = easeOut(f.phones);
    return {
      p,
      slide: (1 - p) * u * 0.28,          // Muscheln kommen von außen
      drop: (1 - p) * u * 0.3,            // Bügel kommt von oben
      cupY: cy + u * 0.03,
      cupH: u * 0.36 * (1 + f.beat * 0.04),
      shellW: u * 0.105,
      edge: w / 2,
    };
  }

  headphonesBand(cx, cy, w, h, f) {
    const { ctx, u, t } = this;
    const g = this.phonesGeom(cx, cy, w, f);
    const rx = w / 2 + u * 0.06, ry = h / 2 + u * 0.1;
    const yEnd = g.cupY - g.cupH * 0.42;
    // obere Hälfte einer etwas größeren Kopfform, nur bis zur Muschel-Oberkante
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const a = Math.PI + (i / 60) * Math.PI;
      const c = Math.cos(a), s = Math.sin(a);
      const x = cx + rx * Math.sign(c) * Math.pow(Math.abs(c), 2 / SQUIRCLE_N);
      const y = cy + ry * Math.sign(s) * Math.pow(Math.abs(s), 2 / SQUIRCLE_N) - g.drop;
      if (y <= yEnd - g.drop) pts.push([x, y]);
    }
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.phones * 1.6);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], yEnd - g.drop);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.lineTo(pts[pts.length - 1][0], yEnd - g.drop);
    };
    trace();
    ctx.strokeStyle = t.phonesBand; ctx.lineWidth = u * 0.036;
    ctx.stroke();
    // Glanzlinie oben auf dem Bügel
    ctx.translate(0, -u * 0.006);
    trace();
    ctx.strokeStyle = t.phonesShine; ctx.lineWidth = u * 0.007;
    ctx.stroke();
    ctx.restore();
  }

  headphonesPods(cx, cy, w, f) {
    const { ctx, u, t } = this;
    const g = this.phonesGeom(cx, cy, w, f);
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.phones * 1.6);
    for (const side of [-1, 1]) {
      const base = cx + side * (g.edge + g.slide);
      // Polster: weich, liegt am Kopf an
      ctx.fillStyle = t.phonesCushion;
      roundBox(ctx, base - u * 0.03 + side * u * 0.005, g.cupY, u * 0.06, g.cupH * 0.9, u * 0.03);
      ctx.fill();
      // Schale: außen, mit Verlauf
      const sx = base + side * u * 0.065;
      const grad = ctx.createLinearGradient(sx, g.cupY - g.cupH / 2, sx, g.cupY + g.cupH / 2);
      grad.addColorStop(0, t.phonesTop); grad.addColorStop(1, t.phonesBottom);
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = u * 0.04; ctx.shadowOffsetY = u * 0.01;
      roundBox(ctx, sx - g.shellW / 2, g.cupY, g.shellW, g.cupH, g.shellW * 0.48);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Glanzkante
      ctx.strokeStyle = t.phonesShine; ctx.lineWidth = u * 0.005;
      roundBox(ctx, sx - g.shellW / 2 + u * 0.004, g.cupY, g.shellW - u * 0.008, g.cupH - u * 0.008, g.shellW * 0.45);
      ctx.stroke();
      // Lichtstreifen außen, leuchtet im Takt
      ctx.save();
      ctx.fillStyle = `rgb(${t.accentA})`;
      ctx.shadowColor = `rgb(${t.accentA})`; ctx.shadowBlur = u * 0.06 * (0.4 + f.beat);
      ctx.globalAlpha *= 0.4 + f.beat * 0.6;
      roundBox(ctx, sx + side * u * 0.012 - u * 0.006, g.cupY, u * 0.012, g.cupH * (0.32 + f.beat * 0.12), u * 0.006);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- Effekte ----------
  rings(ps, cx, cy) {
    const { ctx, u, t } = this;
    for (const p of ps.list) {
      if (p.type !== 'ring') continue;
      const k = p.age / p.life;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.55 * p.size;
      ctx.strokeStyle = `rgb(${t.accentA})`;
      ctx.lineWidth = u * 0.012 * (1 - k * 0.6);
      const s = 1.04 + k * 0.45;
      squircle(ctx, cx, cy, u / 2 * s, u * HEAD_ASPECT / 2 * s);
      ctx.stroke();
      ctx.restore();
    }
  }

  particles(ps, cx, cy) {
    const { ctx, u, t } = this;
    for (const p of ps.list) {
      if (p.type === 'ring') continue;
      const k = p.age / p.life;
      const fade = Math.sin(Math.min(1, k) * Math.PI);
      ctx.save();
      ctx.translate(cx + p.x * u, cy + p.y * u); ctx.rotate(p.rot);
      ctx.fillStyle = t.ink; ctx.strokeStyle = t.ink;
      switch (p.type) {
        case 'z':
          ctx.globalAlpha = fade * 0.6;
          ctx.font = `600 ${Math.round(u * (0.09 + k * 0.06))}px ${FONT}`;
          ctx.fillText('z', Math.sin(k * 6) * u * 0.03, 0);
          break;
        case 'note':
          ctx.globalAlpha = fade * 0.9;
          ctx.fillStyle = `rgb(${p.side < 0 ? t.accentA : t.accentB})`;
          ctx.font = `600 ${Math.round(u * 0.11 * p.size)}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.fillText(p.glyph, Math.sin(k * 7) * u * 0.02, 0);
          break;
        case 'spark':
          ctx.globalAlpha = fade;
          ctx.fillStyle = t.spark;
          star(ctx, u * 0.04 * p.size * (0.6 + fade * 0.4));
          break;
        case 'heart':
          ctx.globalAlpha = fade;
          ctx.fillStyle = `rgb(${t.blush})`;
          heart(ctx, u * 0.05 * p.size * (0.7 + k * 0.4));
          break;
        case 'bubble': {   // kleine Sprechblase: "?", "!", "hic"
          ctx.globalAlpha = Math.min(1, fade * 1.6);
          const fs = Math.round(u * (p.text.length > 1 ? 0.075 : 0.11));
          ctx.font = `700 ${fs}px ${FONT}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const pop = 0.6 + Math.min(1, k * 6) * 0.4;
          ctx.scale(pop, pop);
          ctx.fillStyle = `rgb(${t.accentA})`;
          if (t.glow) { ctx.shadowColor = `rgb(${t.accentA})`; ctx.shadowBlur = u * 0.04; }
          ctx.fillText(p.text, 0, 0);
          break;
        }
        case 'confetti': {
          ctx.globalAlpha = fade;
          const c = [t.accentA, t.accentB, t.blush, t.spark][p.ci] || t.accentA;
          ctx.fillStyle = c[0] === '#' ? c : `rgb(${c})`;
          ctx.fillRect(-u * 0.009, -u * 0.015, u * 0.018, u * 0.03);
          break;
        }
        case 'puff':
          ctx.globalAlpha = (1 - k) * 0.45;
          ctx.lineWidth = u * 0.012;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc((i - 1) * u * 0.045 * (1 + k), k * u * 0.04, u * (0.025 + k * 0.035), 0, TAU); ctx.stroke();
          }
          break;
      }
      ctx.restore();
    }
  }
}

const easeOut = (p) => 1 - Math.pow(1 - p, 3);

/** Superellipse ("Squircle") – weicher als ein abgerundetes Rechteck. */
function squircle(ctx, cx, cy, rx, ry, n = SQUIRCLE_N) {
  ctx.beginPath();
  const steps = 72;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const x = cx + rx * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = cy + ry * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Abgerundetes Rechteck, links-x, Mitte-y. */
function roundBox(ctx, x, cy, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, cy - h / 2, w, h, Math.min(r, w / 2, h / 2));
}

/** Senkrechte Kapsel: Mitte (x,y), halbe Breite r, Gesamthöhe h. */
function capsule(ctx, x, y, r, h) {
  ctx.beginPath();
  ctx.roundRect(x - r, y - h / 2, r * 2, h, Math.min(r, h / 2));
}

function star(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(r, 0);
  for (let i = 1; i <= 4; i++) {
    const a = i * Math.PI / 2;
    ctx.quadraticCurveTo(0, 0, Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.fill();
}

function heart(ctx, r) {
  ctx.beginPath();
  ctx.moveTo(0, r * 0.9);
  ctx.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.7, -r * 1.2, 0, -r * 0.45);
  ctx.bezierCurveTo(r * 0.7, -r * 1.2, r * 1.4, -r * 0.1, 0, r * 0.9);
  ctx.fill();
}
