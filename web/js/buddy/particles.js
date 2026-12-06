// Kleine Effekte rund um den Kopf: Zzz, Noten, Funken, Herzchen,
// Atemwölkchen, Takt-Ringe, Sprechblasen (?, !, hic), Konfetti. Positionen in Kopfbreiten, relativ zur
// Kopfmitte – dadurch unabhängig von der Bildschirmgröße. g = Schwerkraft (Kopfbreiten/s²).

import { rand, pick } from '../util.js';

const LIFE = { z: 3.2, note: 2.4, spark: 0.7, heart: 1.3, puff: 1.2, ring: 1.1, bubble: 1.4, confetti: 2.2 };
const MAX = 80;

export class Particles {
  constructor(reduceMotion) {
    this.list = [];
    this.reduceMotion = reduceMotion;
  }

  spawn(type, o = {}) {
    if (this.reduceMotion) return;
    const side = o.side ?? pick([-1, 1]);
    const p = { type, age: 0, life: LIFE[type], side, rot: 0, vr: 0, size: 1, g: 0 };
    switch (type) {
      case 'z':     Object.assign(p, { x: 0.55, y: -0.45, vx: 0.09, vy: -0.16 }); break;
      case 'note':  Object.assign(p, { x: side * rand(0.64, 0.8), y: rand(-0.35, 0.05), vx: side * rand(0.04, 0.09), vy: -rand(0.16, 0.24),
                                       glyph: pick(['♪', '♫', '♪']), size: o.small ? 0.7 : rand(0.85, 1.15), rot: rand(-0.3, 0.3) }); break;
      case 'spark': Object.assign(p, { x: side * rand(0.56, 0.85), y: rand(-0.5, 0.1), vx: side * rand(0.08, 0.2), vy: -rand(0.08, 0.25),
                                       size: rand(0.6, 1.2), rot: rand(0, 1.5), vr: rand(-4, 4) }); break;
      case 'heart': Object.assign(p, { x: side * rand(0.2, 0.45), y: rand(-0.6, -0.48), vx: side * rand(0.04, 0.12), vy: -rand(0.25, 0.4),
                                       size: o.big ? rand(1.5, 1.8) : rand(0.8, 1.2), rot: side * rand(0.1, 0.3) }); break;
      case 'puff':  Object.assign(p, { x: side * 0.12, y: 0.22, vx: side * 0.35, vy: 0.04 }); break;
      case 'bubble': Object.assign(p, { x: side * rand(0.38, 0.5), y: -0.55, vx: side * 0.03, vy: -0.08, text: o.text || '?', rot: side * 0.12 }); break;
      case 'confetti': Object.assign(p, { x: rand(-0.5, 0.5), y: rand(-0.7, -0.5), vx: rand(-0.25, 0.25), vy: rand(-0.5, -0.2), g: 0.6,
                                       rot: rand(0, 3), vr: rand(-6, 6), ci: Math.floor(rand(0, 4)) }); break;   // ci: Farbe (Renderer)
      case 'ring':  Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, size: o.size ?? 1 }); break;
    }
    this.list.push(p);
    if (this.list.length > MAX) this.list.shift();
  }

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.list = this.list.filter(p => p.age < p.life);
  }
}
