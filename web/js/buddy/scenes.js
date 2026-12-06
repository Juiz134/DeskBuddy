// Szenen: kleine Abläufe mit Zeitachse, die für ein paar Sekunden
// Ausdruck (T) und Kopfbewegung (M) übernehmen.
//
// Aufbau einer Szene:
//   len     Dauer in s (Infinity = läuft, bis sie beendet wird, z. B. Streicheln);
//           beim Abspielen per data.len überschreibbar
//   kind    'idle' (eigene Szenen im Leerlauf) oder 'touch' (Reaktion auf dich)
//   weight  nur idle: wie wahrscheinlich, abhängig von Laune/Energie/Vertrautheit (0 = nie)
//   minBond nur idle: erst ab dieser Vertrautheit (0..1) freigeschaltet
//   at      einmalige Ereignisse: [[Sekunde, (brain, scene) => …], …]
//   sound   Töne: [[Sekunde, Name, opts?], …] -> brain.sound.play(Name, opts);
//           opts darf eine Funktion (brain, scene) => ({…}) sein, opts.chance (0..1) = nur manchmal
//   next    Folge-Szene, wenn die Szene von selbst zu Ende ist
//   pose    (t, scene, brain) => { T: {Ausdruck}, M: {Bewegung} }
//
// Bewegung M: tilt (rad), lift (Kopfbreiten, + = runter), stretch (1 = normal,
// >1 = lang, <1 = gestaucht), spin (rad), shake (0..1 Zittern),
// gaze ({x,y} Blickziel), noBlink, grow (Kopfgröße, 1 = normal), glow (Faktor fürs
// Augenleuchten), glass / glassTilt / glassFill (Wasserglas), hand / handSide (Winken).

import { clamp, pick } from '../util.js';

const ramp = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const bump = (t, a, b) => Math.sin(ramp(t, a, b) * Math.PI);
const smooth = (x) => x * x * (3 - 2 * x);

/** Streicheln: nach ein paar Sekunden schmilzt er dahin (0..1). */
export const petMelt = (t) => smooth(ramp(t, 2.5, 4.5));

/** Herzchen; die ersten `big` davon groß. */
const hearts = (b, n, big = 0) => { for (let i = 0; i < n; i++) b.fx.spawn('heart', i < big ? { big: true } : {}); };
const sparks = (b, n) => { for (let i = 0; i < n; i++) b.fx.spawn('spark', n === 1 ? {} : { side: i % 2 ? 1 : -1 }); };

const SALTO_AT = [[0.25, (b) => { b.bounce.v -= 3.4; }], [1.0, (b) => { b.fx.spawn('spark', { side: -1 }); b.fx.spawn('spark', { side: 1 }); b.fx.spawn('spark', {}); }]];

export const SCENES = {
  // ---------- eigene Szenen (Leerlauf) ----------
  wink: {
    len: 0.7, kind: 'idle', weight: (c) => 1 + c.mood,
    pose: (t, s) => ({ T: { [s.side < 0 ? 'winkL' : 'winkR']: bump(t, 0, 0.7) * 1.4, mouthW: 1.15, mouthDepth: 1.3, cheek: 0.85 } }),
  },

  hum: {
    len: 3, kind: 'idle', weight: (c) => 1.2 * c.mood,
    sound: [[0.2, 'hum', { short: true }]],
    at: [[0.2, (b, s) => b.fx.spawn('note', { side: s.side, small: true })], [1.5, (b, s) => b.fx.spawn('note', { side: -s.side, small: true })]],
    pose: (t) => ({
      T: { open: 0.55, mouthRound: 0.85, mouthOpen: 0.25 + Math.sin(t * 9) * 0.1, browShow: 0.3, browRaise: 0.4 },
      M: { tilt: Math.sin(t * 4) * 0.07 },
    }),
  },

  wiggle: {
    len: 1.2, kind: 'idle', weight: (c) => 0.8 + c.energy,
    pose: (t, s) => ({ M: { tilt: Math.sin(ramp(t, 0, 1.2) * Math.PI * 3) * 0.13 * s.side * (1 - ramp(t, 0.8, 1.2)) } }),
  },

  yawn: {
    len: 2.6, kind: 'idle', weight: (c) => (1 - c.energy) * 3,
    sound: [[0.1, 'yawn']],
    pose: (t) => {
      const y = bump(t, 0.1, 2.3);
      return {
        T: { open: 1 - y, sleep: y * 0.8, mouthRound: y, mouthOpen: y * 1.4, browShow: y * 0.6, browRaise: y * 0.7, browAngle: -0.6 * y },
        M: { stretch: 1 + y * 0.07, lift: -y * 0.02, noBlink: true },
      };
    },
  },

  sneeze: {
    len: 2.2, kind: 'idle', weight: () => 0.5,
    sound: [[0, 'sneeze']],
    at: [[1.0, (b) => { b.fx.spawn('puff', {}); b.bounce.v += 1.4; }]],
    pose: (t) => {
      const build = ramp(t, 0, 0.95);           // "ha… ha…"
      const choo = bump(t, 0.95, 1.25);          // "tschi!"
      const after = ramp(t, 1.3, 2.2);
      return {
        T: {
          squint: build * 0.6, squeeze: Math.max(choo, build > 0.85 ? 1 : 0) * (1 - after),
          mouthRound: build * (1 - choo), mouthOpen: build * 0.6,
          browShow: build * 0.8, browRaise: build * 0.6 - choo, browAngle: -0.4 * build,
          cheek: 0.6 + after * 0.3, mouthDepth: 0.6 + after * 0.6,
        },
        M: { stretch: 1 + build * 0.06 - choo * 0.14, lift: -build * 0.03 + choo * 0.05, noBlink: t < 1.3 },
      };
    },
  },

  hiccup: {
    len: 1.8, kind: 'idle', weight: () => 0.45,
    sound: [[0.25, 'hic'], [1.0, 'hic']],
    at: [[0.25, (b) => { b.bounce.v -= 1.3; b.fx.spawn('bubble', { text: 'hic' }); }], [1.0, (b) => { b.bounce.v -= 1.1; b.fx.spawn('bubble', { text: 'hic' }); }]],
    pose: (t) => {
      const h = Math.max(bump(t, 0.2, 0.5), bump(t, 0.95, 1.25));
      return { T: { scale: 1 + h * 0.1, browShow: h, browRaise: h, mouthRound: h, mouthOpen: h * 0.3 }, M: { stretch: 1 + h * 0.06 } };
    },
  },

  ponder: {
    len: 4, kind: 'idle', weight: () => 0.9,
    at: [[0.6, (b) => b.fx.spawn('bubble', { text: '?' })], [3.2, (b) => { b.fx.spawn('bubble', { text: '!' }); b.bounce.v -= 0.9; }]],
    pose: (t, s) => {
      const think = ramp(t, 0, 0.5) * (1 - ramp(t, 3.1, 3.3));
      const idea = ramp(t, 3.1, 3.3);
      return {
        T: {
          browShow: think * 0.8 + idea, browAngle: -0.5 * think, browRaise: idea, squint: think * 0.3,
          mouthW: 1 - think * 0.45, mouthDepth: 1 - think * 0.9, happy: idea * bump(t, 3.2, 4),
          scale: 1 + idea * 0.08,
        },
        M: { tilt: think * 0.08 * s.side, gaze: think > 0.01 ? { x: -0.55 * s.side, y: -0.8 } : null },
      };
    },
  },

  brr: {
    len: 1.1, kind: 'idle', weight: (c) => 0.4 + c.energy * 0.4,
    pose: (t) => {
      const s = bump(t, 0, 1.1);
      return { T: { squeeze: s > 0.3 ? 1 : 0, mouthW: 0.6, mouthDepth: -0.2 }, M: { shake: s, noBlink: true } };
    },
  },

  stretch: {
    len: 2.8, kind: 'idle', weight: (c) => 0.6 + (1 - c.energy),
    at: [[2.0, (b) => b.fx.spawn('puff', {})]],
    pose: (t) => {
      const gather = bump(t, 0, 0.8);
      const reach = smooth(ramp(t, 0.5, 1.0)) * (1 - smooth(ramp(t, 1.7, 2.3)));
      return {
        T: { squeeze: reach, mouthRound: reach * 0.8, mouthOpen: reach * 0.6, happy: ramp(t, 2.1, 2.4) * (1 - ramp(t, 2.5, 2.8)) },
        M: { stretch: 1 - gather * 0.1 + reach * 0.14, lift: gather * 0.02 - reach * 0.06, noBlink: true },
      };
    },
  },

  daydream: {
    len: 4.2, kind: 'idle', weight: (c) => 0.6 * (1.2 - c.energy),
    sound: [[3.2, 'startle']],
    at: [[3.2, (b) => { b.fx.spawn('bubble', { text: '!' }); b.bounce.v -= 1.5; }]],
    pose: (t, s) => {
      const dream = ramp(t, 0, 0.6) * (1 - ramp(t, 3.15, 3.25));
      const startle = bump(t, 3.15, 4.0);
      return {
        T: {
          open: 1 - dream * 0.3, mouthOpen: dream * 0.15, mouthDepth: 1 - dream * 0.6,
          scale: 1 + startle * 0.16, browShow: startle, browRaise: startle,
        },
        M: { tilt: dream * 0.05 * s.side, gaze: dream > 0.01 ? { x: 0.1 * s.side, y: 0.35 } : null, noBlink: t < 3.2 },
      };
    },
  },

  lookAtYou: {
    len: 2.2, kind: 'idle', weight: (c) => 0.5 + c.mood + (c.bond ?? 0),
    sound: [[1.0, 'babble', (b) => ({ mood: b.mood.mood, energy: b.mood.energy, chance: 0.35 })]],
    pose: (t) => {
      const look = ramp(t, 0, 0.3);
      const smile = bump(t, 1.0, 2.2);
      return { T: { scale: 1 + look * 0.06 * (1 - smile), happy: smile, cheek: 0.6 + smile * 0.35, mouthDepth: 1.2 }, M: { gaze: { x: 0, y: -0.05 } } };
    },
  },

  sigh: {
    len: 2.4, kind: 'idle', weight: (c) => Math.max(0, 0.5 - c.mood) * 4,
    at: [[1.3, (b) => b.fx.spawn('puff', {})]],
    pose: (t) => {
      const s = bump(t, 0.2, 2.2);
      return { T: { open: 1 - s * 0.45, mouthDepth: 0.2, mouthW: 0.7 }, M: { lift: s * 0.04, stretch: 1 - s * 0.04 } };
    },
  },

  dance: {
    len: 3.2, kind: 'idle', weight: (c) => (c.mood > 0.6 && c.energy > 0.6 ? 0.8 : 0),
    at: [[0, (b, s) => b.fx.spawn('note', { side: s.side })], [1.6, (b, s) => b.fx.spawn('note', { side: -s.side })],
         ...[0.2, 0.6, 1.0, 1.4, 1.8, 2.2, 2.6].map((at) => [at, (b) => { b.bounce.v += 0.5; }])],
    pose: (t) => ({ T: { happy: 0.9, cheek: 0.85, mouthOpen: 0.3, mouthDepth: 1.3 }, M: { tilt: Math.sin(t * Math.PI * 2.5) * 0.09 } }),
  },

  waitForYou: {   // Vorfreude: schaut erwartungsvoll zum PC-Bildschirm (nur per Auslöser, nie zufällig)
    len: 3.0, kind: 'idle', weight: () => 0,
    at: [[0.9, (b) => { b.bounce.v -= 0.6; }], [1.4, (b) => { b.bounce.v -= 0.6; }]],
    pose: (t, s, b) => {
      const gaze = b.screenGaze();
      const w = bump(t, 0.3, 2.6);
      return {
        T: { open: 1, scale: 1.05, browShow: 0.5, browRaise: 0.6 },
        M: { gaze, tilt: 0.06 * Math.sign(gaze.x), lift: -0.03 * w, stretch: 1 + 0.04 * w },
      };
    },
  },

  chatter: {   // plappert in seiner Robotersprache vor sich hin
    len: 2.6, kind: 'idle', weight: (c) => 0.4 + 0.5 * c.mood,
    sound: [[0.1, 'babble', (b) => ({ mood: b.mood.mood, energy: b.mood.energy })]],
    pose: (t) => ({
      T: { mouthOpen: t < 2.0 ? 0.15 + 0.45 * Math.max(0, Math.sin(t * 17)) : 0, browShow: 0.4 },
      M: { tilt: Math.sin(t * 3) * 0.05, gaze: { x: 0, y: -0.05 } },
    }),
  },

  // ---------- Buddy-Hinweise (nur per Auslöser, nie zufällig) ----------
  breakHint: {   // Zeit für eine Pause: streckt sich, schaut dich fragend an, nickt
    len: 5.2, kind: 'idle', weight: () => 0,
    at: [[2.0, (b) => b.fx.spawn('puff', {})]],
    sound: [[2.9, 'chirp', { cat: 'coach' }], [3.3, 'babble', () => ({ mood: 0.7, ask: true, cat: 'coach' })]],
    pose: (t, s, b) => {
      if (t < 2.8) return SCENES.stretch.pose(t, s, b);
      const nod = 0.02 * bump(t, 3.4, 3.9) + 0.02 * bump(t, 4.1, 4.6);
      const smile = ramp(t, 4.6, 4.9);
      return { T: { browShow: 0.6 * (1 - smile), browRaise: 0.7 * (1 - smile), happy: smile, cheek: 0.7 + 0.2 * smile }, M: { gaze: { x: 0, y: -0.05 }, lift: nod } };
    },
  },

  drink: {   // trinkt einen Schluck Wasser – vielleicht du auch?
    len: 4.6, kind: 'idle', weight: () => 0,
    at: [[3.4, (b) => b.fx.spawn('spark', {})]],
    sound: [[1.0, 'gulp', { cat: 'coach' }], [1.6, 'gulp', { cat: 'coach' }]],
    pose: (t) => {
      const M = {
        glass: ramp(t, 0, 0.6) * (1 - ramp(t, 2.8, 3.3)),
        glassTilt: 0.6 * smooth(ramp(t, 0.8, 1.1)) * (1 - smooth(ramp(t, 2.4, 2.8))),
        glassFill: 1 - 0.7 * ramp(t, 0.9, 2.5),
      };
      if (t < 2.6) return { T: { mouthRound: 0.7, mouthOpen: 0.35, happy: 0.4 }, M: { ...M, tilt: -0.05, noBlink: true } };
      return { T: { happy: 1, cheek: 0.9 }, M: { ...M, gaze: { x: 0, y: -0.05 } } };
    },
  },

  eyeBreak: {   // Augenpause: schaut 20 s still in die Ferne (Berührung unterbricht)
    len: 20, kind: 'idle', weight: () => 0,
    pose: (t, s) => {
      const L = s.data?.len ?? 20;
      const back = ramp(t, L - 1, L);
      const away = 1 - back;
      return {
        T: { open: 0.85, mouthDepth: 0.9, cheek: 0.6, squint: 0.3 * bump(t, L - 1, L) },
        M: { gaze: { x: 0.35 * s.side * away, y: -0.55 * away - 0.05 * back }, tilt: 0.04 * s.side * away },
      };
    },
  },

  wave: {   // Feierabend: winkt dir mit einer kleinen Hand zu
    len: 3.4, kind: 'idle', weight: () => 0,
    at: [[1.0, (b) => sparks(b, 2)]],
    sound: [[0.2, 'chirp']],
    pose: (t, s) => ({
      T: { happy: 1, cheek: 0.9 },
      M: { hand: ramp(t, 0, 0.3) * (1 - ramp(t, 2.8, 3.2)), handSide: s.side, tilt: 0.06 * s.side * Math.sin(t * 6), gaze: { x: 0, y: -0.05 } },
    }),
  },

  lateYawn: {   // spät abends: demonstrativ müde
    len: 5, kind: 'idle', weight: () => 0,
    at: [[4.0, (b) => b.fx.spawn('puff', {})]],
    sound: [[0.1, 'yawn', { cat: 'ritual' }]],
    pose: (t) => {
      if (t < 2.4) {
        const y = bump(t, 0.1, 2.3);
        return {
          T: { open: 1 - y, sleep: y * 0.8, mouthRound: y, mouthOpen: y * 1.6, browShow: y * 0.6, browRaise: y * 0.7, browAngle: -0.6 * y },
          M: { stretch: 1 + y * 0.1, lift: -y * 0.02, noBlink: true },
        };
      }
      const blink = bump(t, 3.2, 4.4);   // langsames, schweres Blinzeln
      return { T: { open: 0.35 * (1 - blink), mouthDepth: 0.5, mouthW: 0.8 }, M: { lift: 0.04, gaze: { x: 0, y: -0.05 }, noBlink: true } };
    },
  },

  // ---------- Atem-Übung und Fokus ----------
  focusNod: {   // im Fokus: nickt dir ab und zu aufmunternd zu
    len: 1.4, kind: 'idle', weight: () => 0,
    pose: (t, s, b) => ({
      T: { happy: 0.3 * bump(t, 0.5, 1.4) },
      M: { lift: 0.025 * (bump(t, 0.1, 0.6) + bump(t, 0.7, 1.2)), gaze: b.screenGaze() },
    }),
  },

  // ---------- freigeschaltet durch Vertrautheit ----------
  peekaboo: {   // versteckt sich … und "Kuckuck!"
    len: 2.6, kind: 'idle', minBond: 0.15, weight: (c) => 0.2 + 0.5 * c.mood,
    at: [[1.3, (b) => { b.bounce.v -= 1.4; sparks(b, 2); }]],
    pose: (t) => {
      const hide = ramp(t, 0, 0.2) * (1 - ramp(t, 1.2, 1.3));
      const boo = ramp(t, 1.3, 1.4);
      return {
        T: { open: 1 - hide, happy: boo, scale: 1 + boo * 0.1, browShow: boo, browRaise: boo },
        M: { stretch: 1 - hide * 0.06, lift: hide * 0.03, noBlink: true },
      };
    },
  },

  heartEyes: {   // schaut dich an und strahlt
    len: 2.4, kind: 'idle', minBond: 0.35, weight: (c) => 0.4 + 0.6 * c.mood,
    sound: [[1.0, 'babble', (b) => ({ mood: b.mood.mood, energy: b.mood.energy, chance: 0.35 })]],
    at: [[0.9, (b) => b.fx.spawn('heart', {})], [1.4, (b) => b.fx.spawn('heart', {})]],
    pose: (t) => {
      const look = ramp(t, 0, 0.3);
      const smile = bump(t, 1.0, 2.4);
      return { T: { scale: 1 + look * 0.06 * (1 - smile), happy: smile, cheek: 1, mouthDepth: 1.2 }, M: { gaze: { x: 0, y: -0.05 } } };
    },
  },

  showOff: {   // Salto aus eigenem Antrieb, dann stolzer Blick zu dir
    len: 2.3, kind: 'idle', minBond: 0.6, weight: (c) => (c.mood > 0.6 && c.energy > 0.6 ? 0.5 : 0),
    sound: [[0.25, 'wiii']],
    at: [...SALTO_AT, [1.6, (b) => sparks(b, 2)]],
    pose: (t, s, b) => (t < 1.5
      ? SCENES.salto.pose(t, s, b)
      : { T: { happy: 1, cheek: 1 }, M: { gaze: { x: 0, y: -0.05 } } }),
  },

  // ---------- Reaktionen auf dich ----------
  giggle: {
    len: 1.4, kind: 'touch',
    sound: [[0, 'giggle']],
    at: [[0, (b) => { b.fx.spawn('heart', {}); b.fx.spawn('heart', {}); b.bounce.v -= 1.6; }]],
    pose: (t) => ({
      T: { happy: 1, mouthW: 1.25, mouthDepth: 1.3, mouthOpen: 1, cheek: 0.95 },
      M: { tilt: Math.sin(t * 22) * 0.04 * (1 - ramp(t, 0.6, 1.4)) },
    }),
  },

  heartBurst: {   // seltene Belohnung beim Antippen
    len: 1.6, kind: 'touch',
    sound: [[0, 'chirp', { big: true }]],
    at: [[0, (b) => { hearts(b, 5, 2); sparks(b, 2); b.bounce.v -= 2.0; }]],
    pose: (t) => ({ T: { happy: 1, cheek: 1, mouthOpen: 0.8, mouthW: 1.25, scale: 1 + 0.1 * bump(t, 0, 0.6) } }),
  },

  shy: {   // seltene Belohnung: verlegen zur Seite
    len: 2.0, kind: 'touch',
    pose: (t, s) => ({
      T: { happy: ramp(t, 0, 0.2), cheek: 1, mouthW: 0.8, mouthDepth: 1.4 },
      M: { gaze: { x: 0.6 * s.side, y: 0.4 }, tilt: -0.1 * s.side * bump(t, 0, 2), stretch: 1 - 0.05 * bump(t, 0, 2) },
    }),
  },

  poke: {
    len: 1.2, kind: 'touch',
    sound: [[0, 'startle', { small: true, cat: 'touch' }]],
    at: [[0, (b, s) => { b.tilt.v += -s.side * 3.2; b.bounce.v -= 0.4; }]],
    pose: (t, s) => {
      const grump = s.data.grumpy ? 1 : 0.6;
      const a = 1 - ramp(t, 0.7, 1.2);
      return {
        T: { browShow: a, browAngle: 0.7 * grump * a, mouthW: 0.7, mouthDepth: -0.3 * grump * a, squint: 0.2 * a, sweat: s.data.grumpy ? a : 0 },
        M: { gaze: { x: s.side * 0.8, y: -0.1 } },
      };
    },
  },

  pet: {   // läuft, solange gestreichelt wird; nach ein paar Sekunden schmilzt er dahin
    len: Infinity, kind: 'touch', hold: true,
    at: [[6, (b) => { hearts(b, 3, 2); sparks(b, 2); b.mood.care(0.01); }]],
    pose: (t, s) => {
      const melt = petMelt(t);
      return {
        T: { happy: 1, cheek: 1, mouthDepth: 1.4, mouthW: 1.1, sleep: melt * 0.35 },
        M: { shake: 0.18 - melt * 0.08, tilt: clamp(s.data.dir || 0, -1, 1) * 0.06, lift: 0.015 + melt * 0.015, stretch: 1 - melt * 0.05, noBlink: true },
      };
    },
  },

  tickle: {
    len: Infinity, kind: 'touch', hold: true,
    pose: (t) => ({
      T: { happy: 1, cheek: 1, mouthOpen: 0.8 + Math.sin(t * 20) * 0.2, mouthW: 1.2, mouthDepth: 1.3 },
      M: { tilt: Math.sin(t * 17) * 0.1, shake: 0.35, noBlink: true },
    }),
  },

  press: {
    len: Infinity, kind: 'touch', hold: true,
    pose: (t) => {
      const p = smooth(ramp(t, 0, 0.35));
      return { T: { squeeze: p, mouthRound: p, mouthOpen: 0.2 }, M: { stretch: 1 - p * 0.22, lift: p * 0.05, shake: p * 0.08, noBlink: true } };
    },
  },

  pop: {   // nach dem Langdrücken: "plopp" hoch
    len: 1.1, kind: 'touch',
    sound: [[0, 'plop']],
    at: [[0, (b) => { b.bounce.v -= 2.6; b.fx.spawn('spark', { side: -1 }); b.fx.spawn('spark', { side: 1 }); }]],
    pose: (t) => {
      const wow = 1 - ramp(t, 0.15, 0.45);
      return { T: { scale: 1 + wow * 0.12, browShow: wow, browRaise: wow, mouthRound: wow, mouthOpen: wow * 0.6, happy: ramp(t, 0.4, 0.6) }, M: { stretch: 1 + bump(t, 0, 0.5) * 0.12 } };
    },
  },

  salto: {
    len: 1.5, kind: 'touch',
    sound: [[0.25, 'wiii']],
    at: SALTO_AT,
    pose: (t, s) => {
      const crouch = bump(t, 0, 0.3), land = bump(t, 0.95, 1.25);
      const spin = smooth(ramp(t, 0.28, 0.95)) * Math.PI * 2 * s.side;
      return {
        T: { squeeze: ramp(t, 0.25, 0.3) * (1 - ramp(t, 0.9, 0.95)), happy: ramp(t, 1.0, 1.1), cheek: 0.9 },
        M: { spin, stretch: 1 - crouch * 0.12 - land * 0.1, noBlink: true },
      };
    },
  },

  greet: {
    len: 2.2, kind: 'touch',
    sound: [[0.1, 'chirp']],
    at: [[0.1, (b, s) => { b.bounce.v -= 1.6; hearts(b, s.data?.hearts ?? 1); }], [0.65, (b) => { b.bounce.v -= 1.3; }]],
    pose: (t) => ({ T: { happy: 1, cheek: 1, mouthOpen: 0.7, mouthW: 1.2, mouthDepth: 1.3 }, M: { tilt: Math.sin(t * 9) * 0.06 * (1 - ramp(t, 1.4, 2.2)) } }),
  },

  greetSleepy: {   // nach langer Abwesenheit: erst verschlafen, dann großes Hallo
    len: 3.6, kind: 'touch',
    sound: [[1.6, 'chirp']],
    at: [[1.6, (b, s) => { b.bounce.v -= 1.8; hearts(b, s.data?.hearts ?? 1); }], [2.2, (b) => { b.bounce.v -= 1.2; }]],
    pose: (t) => {
      const sleepy = 1 - ramp(t, 1.3, 1.6);
      const hi = ramp(t, 1.5, 1.7);
      return {
        T: { open: sleepy ? 0.25 + bump(t, 0.4, 1.0) * 0.5 : 1, happy: hi, cheek: 0.6 + hi * 0.4, mouthOpen: hi * 0.7, mouthRound: bump(t, 0.2, 1.2) },
        M: { tilt: sleepy * Math.sin(t * 2) * 0.05, noBlink: true },
      };
    },
  },

  greetMorning: {   // erster Gruß am Morgen: verschlafen, gähnen, strecken – dann großes Hallo
    len: 4.6, kind: 'touch',
    sound: [[0.2, 'yawn', { soft: true }], [2.5, 'chirp', { big: true }]],
    at: [[2.5, (b, s) => { b.bounce.v -= 2.0; sparks(b, 3); hearts(b, s.data?.hearts ?? 1); }], [3.1, (b) => { b.bounce.v -= 1.3; }]],
    pose: (t) => {
      const yawn = bump(t, 0.2, 1.2);
      const reach = bump(t, 1.2, 2.4);
      const hi = ramp(t, 2.4, 2.55);
      return {
        T: {
          open: t < 1.2 ? 0.25 + bump(t, 0.3, 1.0) * 0.4 : 1,
          mouthRound: Math.min(1, yawn * 1.2), mouthOpen: yawn * 1.2 + hi * 0.7,
          squeeze: reach * 0.8, happy: hi, cheek: 0.6 + hi * 0.4, mouthW: 1 + hi * 0.2, mouthDepth: 1 + hi * 0.3,
        },
        M: {
          stretch: 1 + reach * 0.12, lift: -reach * 0.05,
          tilt: hi * Math.sin(t * 9) * 0.06 * (1 - ramp(t, 3.8, 4.6)), noBlink: t < 2.5,
        },
      };
    },
  },

  goodnight: {   // abends vor dem Einschlafen: lächelt dich an, gähnt, schläft ein
    len: 4.2, kind: 'touch',
    sound: [[0.4, 'hum', { cat: 'ritual' }], [1.8, 'yawn', { soft: true, cat: 'ritual' }]],
    at: [[1.0, (b) => b.fx.spawn('heart', {})]],
    pose: (t, s) => {
      const y = bump(t, 1.8, 3.2);          // Gähnen wie bei yawn
      const off = ramp(t, 3.2, 4.2);        // Augen zu
      return {
        T: {
          open: (1 - y) * (1 - off), sleep: Math.max(y * 0.8, off), happy: bump(t, 0.4, 1.8), cheek: 0.9,
          mouthRound: y, mouthOpen: y * 1.4, browShow: y * 0.6, browRaise: y * 0.7, browAngle: -0.6 * y,
        },
        M: {
          gaze: t < 1.8 ? { x: 0, y: -0.05 } : null, stretch: 1 + y * 0.07, lift: -y * 0.02 + off * 0.02,
          tilt: 0.06 * s.side * off, noBlink: t > 1.8,
        },
      };
    },
  },

  perk: {   // du bist zurück am PC: kurz aufgehorcht
    len: 0.9, kind: 'touch',
    sound: [[0, 'chirp']],
    at: [[0, (b) => { b.bounce.v -= 1.2; b.fx.spawn('spark', {}); }]],
    pose: (t) => ({ T: { scale: 1 + 0.1 * bump(t, 0, 0.5), happy: ramp(t, 0.3, 0.5), cheek: 0.9 } }),
  },

  greetProud: {   // zurück aus einer echten Pause: stolz auf dich
    len: 2.8, kind: 'touch',
    sound: [[0.1, 'chirp', { big: true }]],
    at: [[0.1, (b) => { b.bounce.v -= 1.6; }], [0.3, (b, s) => { sparks(b, 3); hearts(b, s.data?.hearts ?? 1); }], [0.65, (b) => { b.bounce.v -= 1.3; }]],
    pose: (t) => ({ T: { happy: 1, cheek: 1, mouthOpen: 0.7, mouthW: 1.2, mouthDepth: 1.3 }, M: { tilt: Math.sin(t * 9) * 0.06 * (1 - ramp(t, 1.6, 2.8)) } }),
  },

  celebrate: {   // Jubel: Geburtstag, Neujahr, Fokus geschafft
    len: 3.6, kind: 'touch',
    sound: [[0.1, 'fanfare', { cat: 'celebrate' }]],
    at: [[0.2, (b, s) => { b.bounce.v -= 1.8; for (let i = 0; i < (s.data?.confetti ?? 16); i++) b.fx.spawn('confetti', {}); sparks(b, 4); }],
         [0.9, (b) => { b.bounce.v -= 1.8; }], [1.6, (b) => { b.bounce.v -= 1.8; }]],
    pose: (t) => ({ T: { happy: 1, cheek: 1, mouthOpen: 0.7, mouthW: 1.2, mouthDepth: 1.3 }, M: { tilt: Math.sin(t * 8) * 0.05 * (1 - ramp(t, 2.6, 3.6)) } }),
  },

  breathe: {   // Atem-Übung: 4 s ein (wird größer, leuchtet), 6 s aus – sechs Runden
    len: 60, kind: 'touch', next: 'breatheEnd',
    sound: [0, 1, 2, 3, 4, 5].flatMap((k) => [[10 * k, 'breathIn', { cat: 'breath' }], [10 * k + 4, 'breathOut', { cat: 'breath' }]]),
    pose: (t, s, b) => {
      const c = ((t % 10) + 10) % 10;
      const v = c < 4 ? smooth(c / 4) : 1 - smooth((c - 4) / 6);
      return {
        T: { open: 0.55 + 0.35 * v, sleep: 0.25 * (1 - v), happy: 0, cheek: 0.6, mouthW: 0.9, mouthDepth: 0.8, mouthRound: 0.3 * v },
        M: { grow: 1 + (b.reduceMotion ? 0.05 : 0.10) * v, glow: 0.7 + 0.6 * v, gaze: { x: 0, y: -0.05 }, noBlink: true },
      };
    },
  },

  breatheEnd: {   // nach der Atem-Übung: zufrieden
    len: 1.2, kind: 'touch',
    at: [[0, (b) => b.fx.spawn('heart', {})]],
    pose: () => ({ T: { happy: 1, cheek: 0.9 } }),
  },

  // ---------- Desk-Fenster ----------
  carry: {   // wird mit der Maus getragen: Augen groß, pendelt gegen die Zugrichtung (data.vx in CSS px/s)
    len: Infinity, kind: 'touch', hold: true,
    pose: (t, s) => ({
      T: { open: 1.1, happy: 0.4, browShow: 0.4, browRaise: 0.5, cheek: 0.8 },
      M: { tilt: clamp(-(s.data.vx || 0) / 1200, -0.35, 0.35), stretch: 1.04, noBlink: true },
    }),
  },

  land: {   // abgesetzt: plumpst kurz zusammen und federt zurück
    len: 0.6, kind: 'touch',
    sound: [[0, 'plop']],
    at: [[0, (b) => { b.bounce.v -= 0.8; }]],
    pose: (t) => {
      const sq = bump(t, 0, 0.35);
      return { T: { happy: ramp(t, 0.2, 0.4), cheek: 0.8 }, M: { stretch: 1 - 0.2 * sq + 0.05 * bump(t, 0.3, 0.6) } };
    },
  },

  arrive: {   // „Hallo“ beim Start: taucht von unten auf (mit Überschwingen) und winkt kurz
    len: 1.6, kind: 'touch',
    sound: [[0.5, 'chirp']],
    at: [[0, (b) => { b.bounce.x = 0.5; b.bounce.v = 0; }], [0.6, (b) => b.fx.spawn('spark', {})]],
    pose: (t, s) => {
      const k = ramp(t, 0, 0.6);
      const back = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);   // easeOutBack: 0 -> 1 mit Überschwingen
      return {
        T: { happy: ramp(t, 0.5, 0.7), cheek: 0.9, browShow: 0.4 * (1 - k), browRaise: 0.5 * (1 - k) },
        M: { lift: 0.5 * (1 - back), hand: bump(t, 0.6, 1.5), handSide: s.side, gaze: { x: 0, y: -0.05 } },
      };
    },
  },

  bye: {   // Beenden: winkt und sinkt nach unten aus dem Fenster (1.2 s, bleibt dann unten)
    len: 3, kind: 'touch',
    sound: [[0.05, 'chirp', { small: true }]],
    pose: (t, s) => ({
      T: { happy: 1 - ramp(t, 0.8, 1.2), cheek: 0.9, open: 1 - 0.3 * ramp(t, 0.6, 1.2) },
      M: { hand: ramp(t, 0, 0.2) * (1 - ramp(t, 0.8, 1.0)), handSide: s.side, lift: 1.8 * smooth(ramp(t, 0.4, 1.2)), gaze: { x: 0, y: -0.05 } },
    }),
  },

  menu: {   // Radialmenü offen: aufmerksam, leicht gespannt (läuft, bis das Menü zu ist)
    len: Infinity, kind: 'touch', hold: true,
    sound: [[0.02, 'chirp', { small: true }]],
    at: [[0, (b) => { if (!b.reduceMotion) b.bounce.v -= 0.7; }]],
    pose: (t) => ({
      T: { happy: 0.35 * ramp(t, 0, 0.25), cheek: 0.8, open: 1.05, browShow: 0.25, browRaise: 0.35 },
      M: { stretch: 1 + 0.02 * ramp(t, 0, 0.2) },
    }),
  },

  ooh: {   // Musik geht los
    len: 0.9, kind: 'touch',
    pose: () => ({ T: { open: 1, happy: 0, scale: 1.1, mouthRound: 1, mouthOpen: 0.7, browShow: 1, browRaise: 1, browAngle: 0 } }),
  },
};

/** Wählt eine Leerlauf-Szene nach Gewicht (Laune, Energie, Musik …). */
export function pickIdleScene(ctx, last) {
  const options = Object.entries(SCENES)
    .filter(([name, s]) => s.kind === 'idle' && name !== last && (s.minBond ?? 0) <= (ctx.bond ?? 0))
    .map(([name, s]) => [name, Math.max(0, s.weight(ctx))]);
  const total = options.reduce((a, [, w]) => a + w, 0);
  let r = Math.random() * total;
  for (const [name, w] of options) { if ((r -= w) <= 0) return name; }
  return pick(options)[0];
}

/** Steuert die laufende Szene. */
export class SceneRunner {
  constructor(brain) {
    this.brain = brain;
    this.current = null;
    this.last = null;
  }

  play(name, now, { side = pick([-1, 1]), data = {} } = {}) {
    const def = SCENES[name];
    if (!def) return null;
    this.current = { name, def, start: now, side, data, fired: new Set(), sounded: new Set(), ending: null };
    this.last = name;
    return this.current;
  }

  /** Halte-Szenen (Streicheln …) sanft beenden. */
  release(name, now) {
    if (this.current?.name === name) this.current = null;
  }

  stop() { this.current = null; }
  is(name) { return this.current?.name === name; }
  get kind() { return this.current?.def.kind; }

  /** Liefert {T, M} der laufenden Szene oder null. */
  update(now) {
    const s = this.current;
    if (!s) return null;
    const t = (now - s.start) / 1000;
    for (const [i, [at, fn]] of (s.def.at || []).entries()) {
      if (t >= at && !s.fired.has(i)) { s.fired.add(i); fn(this.brain, s); }
    }
    for (const [i, [at, name, o]] of (s.def.sound || []).entries()) {
      if (t < at || s.sounded.has(i)) continue;
      s.sounded.add(i);
      const opts = (typeof o === 'function' ? o(this.brain, s) : o) || {};
      if (opts.chance == null || Math.random() < opts.chance) this.brain.sound.play(name, opts);
    }
    if (this.current !== s) return null;   // ein Ereignis hat eine andere Szene gestartet
    const len = s.data.len ?? s.def.len;
    if (t > len) {
      this.current = null;
      if (s.def.next) this.play(s.def.next, now);
      return null;
    }
    const out = s.def.pose(t, s, this.brain) || {};
    return { T: out.T || {}, M: out.M || {} };
  }
}

