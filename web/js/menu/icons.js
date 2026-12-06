// Symbole fürs Radialmenü: 24×24, nur Linien (stroke currentColor, Breite 2, runde Enden).
// Je Name eine Liste von SVG-Pfaden. Keine Bilddateien, kein Emoji, kein innerHTML –
// makeIcon() baut das SVG per createElementNS.

const circle = (cx, cy, r) => `M${cx + r} ${cy}a${r} ${r} 0 1 1-${2 * r} 0 ${r} ${r} 0 0 1 ${2 * r} 0`;

export const ICONS = {
  gear: [
    circle(12, 12, 3),
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  wind: [
    'M9.6 4.6A2 2 0 1 1 11 8H2',
    'M12.6 19.4A2 2 0 1 0 14 16H2',
    'M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2',
  ],
  target: [circle(12, 12, 9), circle(12, 12, 5), circle(12, 12, 1)],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
  sun: [
    circle(12, 12, 4),
    'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4',
    'M2 12h2', 'M20 12h2', 'M6.3 17.7l-1.4 1.4', 'M19.1 4.9l-1.4 1.4',
  ],
  speaker: ['M11 5L6 9H2v6h4l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M19 5a10 10 0 0 1 0 14'],
  speakerOff: ['M11 5L6 9H2v6h4l5 4V5z', 'M22 9l-6 6', 'M16 9l6 6'],
  palette: [
    'M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.2-9-7.2z',
    'M7.5 11.5h.01', 'M10.5 7.5h.01', 'M15.5 8.5h.01',
  ],
  sizeS: [circle(12, 12, 4)],
  sizeM: [circle(12, 12, 6)],
  sizeL: [circle(12, 12, 8)],
  hat: ['M3 19h18', 'M7 19V9a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v10', 'M7 15h10'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', circle(12, 12, 3)],
  eyeOff: [
    'M9.9 4.2A9 9 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.2 3.2',
    'M6.6 6.6A18 18 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6',
    'M14.1 14.1a3 3 0 1 1-4.2-4.2',
    'M2 2l20 20',
  ],
  power: ['M18.4 6.6a9 9 0 1 1-12.8 0', 'M12 2v10'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  back: ['M15 18l-6-6 6-6'],
  chevron: ['M9 18l6-6-6-6'],
  auto: ['M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z', 'M19 15v5', 'M16.5 17.5h5'],
  none: [circle(12, 12, 9), 'M5.6 5.6l12.8 12.8'],
  santa: ['M3 17h15v3H3z', 'M4.5 17C6 10 9 6 13 6c3 0 5 2 5.5 6', circle(19, 14, 1.5)],
  party: ['M12 4L6 20h12L12 4z', 'M8.2 14.2l6.4 2.2', 'M9.9 9.6l3.6 1.2', circle(12, 2.5, 0.5)],
  flower: [
    circle(12, 12, 2.5),
    'M12 9.5c-2-3-1.5-6 0-6s2 3 0 6', 'M12 14.5c-2 3-1.5 6 0 6s2-3 0-6',
    'M9.5 12c-3-2-6-1.5-6 0s3 2 6 0', 'M14.5 12c3-2 6-1.5 6 0s-3 2-6 0',
  ],
  bunny: ['M9.5 13C7.5 9 7.5 3 9 3s2.5 5 2 10', 'M14.5 13c2-4 2-10 .5-10S12.5 8 13 13', 'M5 21a7 7 0 0 1 14 0'],
  sunglasses: ['M2 9h20', 'M4 9v2.5a3.5 3.5 0 0 0 7 0V9', 'M13 9v2.5a3.5 3.5 0 0 0 7 0V9'],
  pumpkin: [
    'M12 7c-5 0-8 3-8 6.5S7 20 12 20s8-3 8-6.5S17 7 12 7z',
    'M12 7c-2 0-3 3-3 6.5S10 20 12 20s3-3 3-6.5S14 7 12 7z',
    'M12 7V4l2-1',
  ],
};

const NS = 'http://www.w3.org/2000/svg';

/** SVG-Element für ICONS[name] (doc = document; im Test eine Attrappe). */
export function makeIcon(name, doc = globalThis.document) {
  const svg = doc.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  })) svg.setAttribute(k, v);
  for (const d of ICONS[name] || []) {
    const p = doc.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}
