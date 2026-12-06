// Menü-Registry: EINE Quelle für das Radialmenü (Rechtsklick auf Funke) und das Tray-Menü (Python).
//
// Eintrag (Ebene = Liste; ID = Pfad der Schlüssel, z. B. 'look/costume/santa'):
//   key       eindeutig je Ebene ([a-z0-9][A-Za-z0-9]*)
//   icon      Name in ICONS – oder glyph (kurzer Text) – oder swatch (Farbe, swatchRim = Rand); icon darf (ctx) => Name sein
//   label     Text oder (ctx, where) => Text: Tooltip/aria-label im Ring, Text im Tray
//   where     'both' (Standard) | 'radial' | 'tray'
//   show      (ctx) => bool, ob sichtbar (Standard: ja);  enabled (ctx) => bool (Standard: ja)
//   checked   (ctx, where) => bool | undefined (Häkchen im Tray, Ring im Radialmenü)
//   children  Array oder (ctx) => Array (höchstens 3 Ebenen); leer/null = Blatt
//   group     gleiche Gruppe = zusammen; Wechsel = Lücke im Ring bzw. Trenner im Tray
//   sepBefore Trenner davor (nur Tray)
//   run       (ctx, act) => …  – act: {action(name, arg), setting(key, value), local(name)}
//   keepOpen  Radialmenü bleibt nach dem Ausführen offen;  confirm  Radial: zweiter Klick bestätigt
//   py        Befehl, den Python selbst ausführt (Tray): settings|hide|show|quit|autostart|size:s|m|l
//
// ctx (main.js): {desk, api, focus, asleep, breathing, focusMin, sound, theme, costume, size, autostart, hidden}

import { THEMES } from '../config.js';

export const COSTUMES = [
  ['auto', 'Automatisch'], ['none', 'Aus'], ['santa', 'Weihnachtsmütze'], ['party', 'Partyhut'],
  ['flower', 'Blüte'], ['bunny', 'Hasenohren'], ['sunglasses', 'Sonnenbrille'], ['pumpkin', 'Kürbismütze'],
];
const SIZES = [['s', 'sizeS', 'Klein'], ['m', 'sizeM', 'Mittel'], ['l', 'sizeL', 'Groß']];
const FOCUS_MIN = [15, 25, 50];

export const MENU = [
  { key: 'work', icon: 'note', label: 'Arbeit', where: 'tray', children: [
    { key: 'list', label: 'Aufgaben & Notizen', run: (c, a) => a.action('workOpen') },
    { key: 'task', label: 'Aufgabe hinzufügen', run: (c, a) => a.action('workTask') },
    { key: 'note', label: 'Notiz festhalten', run: (c, a) => a.action('workNote') },
  ] },
  { key: 'settings', icon: 'gear', label: 'Einstellungen…', py: 'settings',
    run: (c, a) => a.action('settings') },
  { key: 'breathe', icon: 'wind', label: (c) => (c.breathing ? 'Atem-Übung beenden' : 'Atem-Übung (1 min)'),
    run: (c, a) => a.action('breathe') },
  { key: 'focus', icon: 'target', label: (c) => (c.focus ? 'Fokus beenden' : 'Fokus starten'),
    children: (c) => (c.focus ? null : FOCUS_MIN.map((m) => ({
      key: String(m), glyph: String(m), label: `${m} min`, checked: (cc) => Number(cc.focusMin) === m,
      run: (cc, a) => { a.setting('focusMin', String(m)); a.action('focusStart', m); },
    }))),
    run: (c, a) => a.action('focusStop') },
  { key: 'sleep', icon: (c) => (c.asleep ? 'sun' : 'moon'), label: (c) => (c.asleep ? 'Aufwecken' : 'Schlafen legen'),
    run: (c, a) => a.action(c.asleep ? 'wake' : 'sleep') },
  { key: 'sound', icon: (c) => (c.sound ? 'speaker' : 'speakerOff'), keepOpen: true,
    label: (c, where) => (where === 'tray' ? 'Töne' : c.sound ? 'Töne aus' : 'Töne an'),
    checked: (c, where) => (where === 'tray' ? !!c.sound : undefined),
    run: (c, a) => a.setting('sound', c.sound ? '0' : '1') },
  { key: 'look', icon: 'palette', label: 'Aussehen',
    children: (c) => [
      ...Object.keys(THEMES).map((t) => ({
        key: t, group: 'color', swatch: THEMES[t].headTop, swatchRim: THEMES[t].eye, label: THEMES[t].label,
        checked: (cc) => cc.theme === t, keepOpen: true, run: (cc, a) => a.setting('theme', t),
      })),
      ...(c.desk ? SIZES.map(([s, icon, label]) => ({
        key: s, group: 'size', icon, label, checked: (cc) => cc.size === s, py: `size:${s}`,
        run: (cc, a) => a.setting('size', s),
      })) : []),
      { key: 'costume', group: 'costume', icon: 'hat', label: 'Kostüm',
        children: COSTUMES.map(([k, label]) => ({
          key: k, icon: k, label, checked: (cc) => cc.costume === k, keepOpen: true,
          run: (cc, a) => a.setting('costume', k),
        })) },
    ] },
  { key: 'hide', icon: 'eyeOff', label: 'Ausblenden', show: (c) => !c.hidden, py: 'hide',
    run: (c, a) => a.action('hide') },
  { key: 'show', icon: 'eye', label: 'Zeigen', where: 'tray', show: (c) => !!c.hidden, py: 'show',
    run: (c, a) => a.action('show') },
  { key: 'autostart', label: 'Mit Windows starten', where: 'tray', sepBefore: true, py: 'autostart',
    checked: (c) => !!c.autostart, run: (c, a) => a.setting('autostart', !c.autostart) },
  { key: 'quit', icon: 'power', label: 'Beenden', confirm: true, py: 'quit',
    run: (c, a) => a.action('quit') },
];

// Je Ring höchstens RADIAL.maxPerRing (config.js) sichtbare Einträge – der Node-Test prüft alle Kombinationen.

const val = (v, ...args) => (typeof v === 'function' ? v(...args) : v);
const visible = (it, ctx, where) => {
  const w = it.where || 'both';
  if (w !== 'both' && w !== where) return false;
  return it.show ? !!it.show(ctx) : true;
};
const kids = (it, ctx) => {
  const k = val(it.children, ctx);
  return Array.isArray(k) && k.length ? k : null;
};

/** Eintrag zur ID (roh, ungefiltert) oder null. */
export function findItem(id, ctx = {}) {
  let level = MENU, it = null;
  for (const key of String(id).split('/')) {
    it = level?.find((x) => x.key === key) || null;
    if (!it) return null;
    level = kids(it, ctx);
  }
  return it;
}

/** Aufgelöster Eintrag (Texte, Symbole, Häkchen ausgerechnet). */
function resolveOne(it, id, ctx, where) {
  const sub = kids(it, ctx);
  const checked = it.checked ? it.checked(ctx, where) : undefined;
  return {
    id, key: it.key, label: String(val(it.label, ctx, where) ?? ''),
    icon: val(it.icon, ctx) || null, glyph: it.glyph || null, swatch: it.swatch || null, swatchRim: it.swatchRim || null,
    checked: typeof checked === 'boolean' ? checked : undefined,
    enabled: it.enabled ? !!it.enabled(ctx) : true,
    sub: !!sub, group: it.group ?? null, keepOpen: !!it.keepOpen, confirm: !!it.confirm, py: it.py || null,
  };
}

/** Sichtbare Einträge einer Ebene ('' = oben, 'look', 'look/costume') oder null, wenn es die Ebene nicht (mehr) gibt. */
export function resolveRing(path, ctx, where = 'radial') {
  let level = MENU, prefix = '';
  if (path) {
    const it = findItem(path, ctx);
    if (!it || !visible(it, ctx, where)) return null;
    level = kids(it, ctx);
    if (!level) return null;
    prefix = path + '/';
  }
  return level.filter((it) => visible(it, ctx, where)).map((it) => resolveOne(it, prefix + it.key, ctx, where));
}

/** Flacher JSON-Schnappschuss fürs Tray (Python baut daraus das native Menü). */
export function traySnapshot(ctx) {
  const build = (level, prefix) => {
    const out = [];
    let group;
    for (const it of level) {
      if (!visible(it, ctx, 'tray')) continue;
      const g = it.group ?? null;
      if (out.length && (it.sepBefore || (group !== undefined && g !== group))) out.push({ sep: true });
      group = g;
      const r = resolveOne(it, prefix + it.key, ctx, 'tray');
      const node = { id: r.id, label: r.label };
      if (r.checked !== undefined) node.checked = r.checked;
      if (!r.enabled) node.enabled = false;
      if (r.py) node.py = r.py;
      const sub = kids(it, ctx);
      if (sub) node.children = build(sub, r.id + '/');
      out.push(node);
    }
    return out;
  };
  return build(MENU, '');
}

/**
 * Eintrag ausführen. Ergebnis: {kind: 'sub'|'confirm'|'done'|'none', keepOpen}.
 * Untermenüs und (im Radialmenü, ohne confirmed) Einträge mit confirm werden NICHT ausgeführt.
 */
export function runItem(id, ctx, act, where = 'radial', { confirmed = false } = {}) {
  const it = findItem(id, ctx);
  if (!it || !visible(it, ctx, where === 'tray' ? 'tray' : 'radial') || (it.enabled && !it.enabled(ctx))) return { kind: 'none', keepOpen: false };
  if (kids(it, ctx)) return { kind: 'sub', keepOpen: true };
  if (it.confirm && where !== 'tray' && !confirmed) return { kind: 'confirm', keepOpen: true };
  it.run?.(ctx, act);
  return { kind: 'done', keepOpen: !!it.keepOpen };
}
