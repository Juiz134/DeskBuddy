// Jahreszeiten und Feiertage: welches Kostüm und welcher Hintergrund heute passt.
// Reine Funktionen (ohne Uhr, ohne Speicher) – das Gehirn fragt sie einmal pro Minute.
//
// Kostüme:     party (Geburtstag, Silvester/Neujahr), pumpkin (20.–31.10.), bunny (Ostersonntag ±7 Tage),
//              santa (1.–30.12.), flower (Frühling), sunglasses (Sommer), sonst keins.
// Hintergrund: snow (1.–30.12.), fireworks (31.12./1.1.), bats (20.–31.10.), leaves (15.9.–30.11.),
//              petals (Frühling), fireflies (1.6.–14.9.), sonst nur der Himmel (null).

/** Ostersonntag im Jahr Y (gregorianisch, Meeus/Jones/Butcher) als { month: 1..12, day }. */
export function easterSunday(Y) {
  const a = Y % 19, b = Math.floor(Y / 100), c = Y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return { month: Math.floor(n / 31), day: (n % 31) + 1 };
}

const DAY_MS = 86400e3;
const p2 = (n) => String(n).padStart(2, '0');

/**
 * Was passt heute? date: Date (lokal), birthday: 'MM-DD' oder leer.
 * Gibt { costume, backdrop, birthday, newYear } zurück (costume/backdrop: Name oder null).
 */
export function seasonInfo(date, birthday = '') {
  const M = date.getMonth() + 1, D = date.getDate(), Y = date.getFullYear();
  const md = M * 100 + D;                        // 1224 = 24.12.
  const isBirthday = !!birthday && birthday === `${p2(M)}-${p2(D)}`;
  const newYear = md === 1231 || md === 101;
  const halloween = md >= 1020 && md <= 1031;
  const e = easterSunday(Y);
  const today = Date.UTC(Y, M - 1, D), easter = Date.UTC(Y, e.month - 1, e.day);
  const isEaster = Math.abs(today - easter) <= 7 * DAY_MS;
  const advent = md >= 1201 && md <= 1230;
  const spring = md >= 301 && md <= 531;
  const summer = md >= 601 && md <= 831;

  let costume = null;
  if (isBirthday || newYear) costume = 'party';
  else if (halloween) costume = 'pumpkin';
  else if (isEaster) costume = 'bunny';
  else if (advent) costume = 'santa';
  else if (spring) costume = 'flower';
  else if (summer) costume = 'sunglasses';

  let backdrop = null;
  if (advent) backdrop = 'snow';
  else if (newYear) backdrop = 'fireworks';
  else if (halloween) backdrop = 'bats';
  else if (md >= 915 && md <= 1130) backdrop = 'leaves';
  else if (spring) backdrop = 'petals';
  else if (md >= 601 && md <= 914) backdrop = 'fireflies';

  return { costume, backdrop, birthday: isBirthday, newYear };
}
