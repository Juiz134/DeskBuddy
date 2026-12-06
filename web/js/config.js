// Zentrale Werte für Verhalten und Aussehen.

export const TIMING = {
  wander: 6,      // s ohne Mausbewegung -> schaut sich selbst um
  drowsy: 45,     // s ohne Eingabe -> müde   (abends/nachts früher)
  asleep: 75,     // s ohne Eingabe -> schläft
  sleepFps: 30,   // Bilder/s, solange er schläft (spart Strom)
};

// Desk-Fenster (?desk): Funke frei schwebend auf dem Desktop. Maße in Kopfbreiten u.
// Muss zu deskbuddy/config.py passen (DESK_W_U, DESK_H_U, DESK_HEAD_Y_U, FLOOR_U).
export const DESK = {
  wU: 2.2,            // Fensterbreite
  hU: 2.4,            // Fensterhöhe
  headYU: 1.25,       // Kopfmitte von oben (Boden = Kopfmitte + 0.45u + 0.2u = 1.9u)
  gazeDepth: 1.0,     // Blick: gedachter Abstand des Zeigers vor dem Bildschirm (u)
  liftScale: 0.6,     // Hüpfen/Salto im Fenster flacher (Faktor auf den Hub)
  edgeFade: 12,       // px weiche Blende an den Fensterkanten
  headHz: 15,         // Kopf-Lage höchstens so oft an Python melden
};

// Radialmenü (Rechtsklick auf Funke im Desk-Fenster). Längen in CSS px, Zeiten in ms.
// d: Knopfdurchmesser nach Kopfbreite u ([u bis, d]); Ring-Radius R_min = 0.5u + d/2 + headGap,
// R_max = 1.1u − d/2 − edge. Passt der Ring nicht, wächst R in rStep-Schritten, dann schrumpft d bis dMin.
export const RADIAL = {
  d: [[115, 32], [145, 38], [Infinity, 44]], dMin: 28, gap: 6, headGap: 6, edge: 2, rStep: 4,
  maxStepDeg: 50,     // höchstens so weit auseinander (Bogen am Rand)
  groupGap: 1.5,      // Lücke zwischen Gruppen (Faktor auf den Mindestabstand)
  hitPad: 6,          // Trefferscheibe für Python: R + d/2 + hitPad
  farPadU: 0.35, farMs: 1200,   // Zeiger weiter als R + d/2 + 0.35u weg, so lange → zu
  confirmMs: 3000,    // „Beenden“: zweiter Klick innerhalb …
  openMs: 320, staggerMs: 18, closeMs: 120, swapMs: 90,
  maxPerRing: 8,
};

// Farbthemen. Farben als '#hex' oder 'r,g,b' (für Transparenz).
// glow: Augen leuchten (leer = keine Leuchtkraft, für helle Themes).
// eyeDeep: Augenfarbe unten (Verlauf), catch: Glanzlichter in offenen Augen,
// gloss: Stärke des Kopfglanzes oben links (0 = aus).
// bd: Grundton für Hintergründe ('dark' | 'light'), inkRgb: ink als 'r,g,b',
// skyAlpha: Faktor für die Deckkraft des Himmels (Hintergrund, Standard 1).
export const THEMES = {
  graphite: {
    label: 'Graphit', bd: 'dark', inkRgb: '234,246,255',
    bg: '#0B0C10', bgCenter: '#1A1C24', dim: '0,0,0', shadow: '0,0,0',
    headTop: '#2B2E38', headBottom: '#14161C', headShadow: 'rgba(0,0,0,0.6)', rim: 'rgba(255,255,255,0.22)',
    eye: '#EAF6FF', eyeDeep: '#7CC4FF', catch: 'rgba(255,255,255,0.95)', gloss: 0.07,
    glow: 'rgba(110,190,255,0.9)', ink: '#EAF6FF',
    blush: '255,120,170', accentA: '90,180,255', accentB: '170,120,255', glowStrength: 0.45,
    phonesTop: '#4A4F5C', phonesBottom: '#23262E', phonesBand: '#3A3E49', phonesCushion: '#1A1C22', phonesShine: 'rgba(255,255,255,0.22)',
     spark: '#9FE3FF', drop: '#7FD0FF',
  },
  white: {
    label: 'Weiß', bd: 'light', inkRgb: '21,23,29',
    bg: '#E6E8EC', bgCenter: '#F7F8FA', dim: '40,45,70', shadow: '30,35,50',
    headTop: '#FFFFFF', headBottom: '#E9ECF1', headShadow: 'rgba(30,35,50,0.18)', rim: 'rgba(255,255,255,1)',
    eye: '#15171D', eyeDeep: '#2C3550', catch: 'rgba(255,255,255,0.9)', gloss: 0,
    glow: '', ink: '#15171D',
    blush: '255,120,150', accentA: '60,120,255', accentB: '255,90,150', glowStrength: 0.3,
    phonesTop: '#2A2E38', phonesBottom: '#101217', phonesBand: '#1F232B', phonesCushion: '#C9CDD5', phonesShine: 'rgba(255,255,255,0.35)',
     spark: '#3C7BFF', drop: '#4DA8FF',
  },
  aurora: {
    label: 'Aurora', bd: 'dark', inkRgb: '216,249,255', skyAlpha: 0.8,
    bg: '#070A1C', bgCenter: '#141B3E', dim: '0,0,10', shadow: '0,0,10',
    headTop: '#25306A', headBottom: '#121838', headShadow: 'rgba(0,0,20,0.6)', rim: 'rgba(170,200,255,0.35)',
    eye: '#A6F7FF', eyeDeep: '#3FCDE8', catch: 'rgba(255,255,255,0.95)', gloss: 0.09,
    glow: 'rgba(80,230,255,0.95)', ink: '#D8F9FF',
    blush: '255,100,200', accentA: '60,230,255', accentB: '255,80,200', glowStrength: 0.55,
    phonesTop: '#3B4A96', phonesBottom: '#1A2152', phonesBand: '#33418A', phonesCushion: '#0E1330', phonesShine: 'rgba(160,220,255,0.35)',
     spark: '#7CFFE8', drop: '#7FE3FF',
  },
};

// Buddy-Hinweise (Minuten, wenn nicht anders angegeben)
export const COACH = {
  breakMin: 50,          // erste Pausen-Erinnerung nach so langer Arbeit
  breakRepeatMin: 25,    // danach noch einmal nach weiteren …
  breakMax: 2,           // … höchstens so oft pro Sitzung
  pauseMin: 5,           // so lange nichts am PC = echte Pause (neue Sitzung)
  praiseMinSession: 30,  // Lob nach der Pause, wenn die Sitzung so lang war
  drinkMin: 60,          // Trink-Erinnerung
  eyeMin: 20,            // Augenpause (20-20-20)
  eyeDeferMaxMin: 10,    // bei Musik höchstens so lange aufschieben, dann auslassen
  minGapMin: 4,          // Mindestabstand zwischen zwei Hinweisen
  activeIdleSec: 90,     // s: so kurz her muss die letzte Eingabe sein ("arbeitet gerade")
  lateHour: 23,          // ab dann nur noch demonstrativ müde
  lateEveryMin: 20,
  feierabendWindowH: 3,  // Stunden nach Feierabend, in denen er winkt
  presenceStaleSec: 10,  // s ohne Signal vom PC = nicht verbunden, keine Hinweise
};

// Töne
export const SOUND = {
  master: 0.22,
  maxVoices: 6,
  gap: { chirp: 1, giggle: 0.5, babble: 90, hic: 0.3 },   // Mindestabstand pro Ton (s)
  gapDefault: 0.8,
  idleGap: 20,           // höchstens ein Leerlauf-Ton alle … s
};

// Kostüme (Farben); line: dezente Kontur für helle Teile im weißen Thema
export const COSTUME = {
  red: '#D8343F', redDark: '#A11F2B', fur: '#F4F4F6', line: 'rgba(30,35,50,0.15)',
  green: '#2E8B57', orange: '#F28C28', orangeDark: '#C96A12', stem: '#4E7A2E',
  blossom: '#FF9EC4', blossomMid: '#FFD25A', lenses: '#1B1F2A',
};

// Hintergründe: Himmel nach Uhrzeit (Stützpunkte [Stunde, oben 'r,g,b', a_oben, unten 'r,g,b', a_unten],
// dazwischen linear, nach 21 Uhr bis 5 Uhr Nacht), Obergrenzen und Farben der Partikel – je Grundton.
const NIGHT_D = ['20,30,80', 0.25, '20,30,80', 0.05], DAY_D = ['120,170,255', 0.08, '120,170,255', 0];
const NIGHT_L = ['70,80,140', 0.22, '70,80,140', 0.07], DAY_L = ['200,220,255', 0.18, '200,220,255', 0.05];
export const BACKDROP = {
  sky: {
    dark: [[5, ...NIGHT_D], [7, '255,170,120', 0.16, '255,210,150', 0.06], [9, ...DAY_D], [17, ...DAY_D],
           [19, '255,120,60', 0.18, '255,170,90', 0.10], [21, ...NIGHT_D]],
    light: [[5, ...NIGHT_L], [7, '255,200,160', 0.25, '255,200,160', 0.08], [9, ...DAY_L], [17, ...DAY_L],
            [19, '255,170,120', 0.25, '255,170,120', 0.08], [21, ...NIGHT_L]],
  },
  max: { snow: 45, petals: 14, leaves: 12, fireflies: 10, bats: 3, fireworks: 90, stars: 40 },
  // Desk-Fenster („Jahreszeit-Teilchen“): kein Himmel, keine Sterne, kein Feuerwerk, keine Fledermäuse
  deskMax: { snow: 8, petals: 4, leaves: 4, fireflies: 4 },
  color: {
    dark: {
      snow: ['235,242,255', 0.55], petals: ['255,170,200', 0.5], leaves: [['214,120,40', '190,80,40', '230,170,60'], 0.5],
      fireflies: '255,230,120', bats: ['70,60,90', 0.7], stars: ['255,255,255', 0.25, 0.6],
    },
    light: {
      snow: ['170,185,215', 0.6], petals: ['255,150,190', 0.6], leaves: [['214,120,40', '190,80,40', '230,170,60'], 0.65],
      fireflies: '230,190,40', bats: ['40,40,55', 0.6], stars: ['90,100,150', 0.25, 0.25],
    },
  },
};

export const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, "Segoe UI", sans-serif';
