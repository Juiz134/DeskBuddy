// Radialmenü: Rechtsklick auf Funke (Desk-Fenster) öffnet einen Ring aus runden Knöpfen um den Kopf.
//
//   Klick auf Knopf   ausführen (Untermenü: Ring wird ersetzt; „Beenden“: zweiter Klick bestätigt)
//   Klick auf Kopf    im Untermenü zurück, sonst schließen
//   Klick daneben     schließen (Rechtsklick ebenso); Zeiger weit weg (> 1.2 s) schließt auch
//   Tastatur          Esc zurück/schließen, Pfeile/Home/End wählen, Enter/Leertaste ausführen, Rücktaste zurück
//
// RadialMenu ist rein (Zustand + Ablauf, Node-testbar, alles per DI); RadialView ist der DOM-Adapter auf #radial.

import { RADIAL } from '../config.js';
import { ringLayout, placeLabel, hitShapes } from './layout.js';
import { makeIcon } from './icons.js';

const parentPath = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/**
 * deps: ctx() -> Menü-Kontext; geometry() -> {W, H, cx, cy, u, vis}; resolve(path, ctx) -> Einträge | null;
 *       run(id) führt ein Blatt aus; onState(open, shapes) (Python: Trefferscheibe); onView(view) (Darstellung);
 *       onLook(pt | null) (Blick zum Tastatur-Fokus); onOpen(); onClose(reason); now()
 */
export class RadialMenu {
  constructor({ ctx, geometry, resolve, run, onState = () => {}, onView = () => {}, onLook = () => {},
                onOpen = () => {}, onClose = () => {}, now = () => performance.now() }) {
    Object.assign(this, { ctx, geometry, resolve, run, onState, onView, onLook, onOpen, onClose, now });
    this.isOpen = false;
    this.path = '';
    this.items = [];
    this.layout = null;
    this.geo = null;
    this.hovered = null;
    this.focus = 0;
    this.confirm = null;     // {id, until}
    this.farSince = null;
  }

  toggle() { return this.isOpen ? this.close('toggle') : this.open(); }

  open(path = '') {
    if (this.isOpen) return false;
    this.isOpen = true;
    this.path = path;
    this.focus = 0;
    this.confirm = null;
    this.farSince = null;
    this.build('open');
    if (!this.isOpen) return false;
    this.onOpen();
    return true;
  }

  close(reason = 'close') {
    if (!this.isOpen) return false;
    this.isOpen = false;
    this.confirm = null;
    this.hovered = null;
    this.farSince = null;
    this.onView({ kind: 'close', reason });
    this.onLook(null);
    this.onState(false, null);
    this.onClose(reason);
    return true;
  }

  /** Einträge holen, Ring legen, anzeigen. kind: 'open' | 'swap' (Untermenü/Anzahl geändert). */
  build(kind) {
    let items = this.resolve(this.path, this.ctx());
    if (!items) { this.path = ''; items = this.resolve('', this.ctx()); }
    if (!items || !items.length) { this.close('empty'); return; }
    const geo = this.geometry();
    this.items = items;
    this.geo = geo;
    this.layout = ringLayout(items.length, { cx: geo.cx, cy: geo.cy, u: geo.u, vis: geo.vis, groups: items.map((i) => i.group) });
    this.focus = Math.min(Math.max(0, this.focus), items.length - 1);
    this.hovered = null;
    this.onView({ kind, path: this.path, items, layout: this.layout, geo, focus: this.focus, confirm: this.confirm });
    this.onState(true, hitShapes(this.layout, geo.cx, geo.cy));
  }

  hover(i) {
    if (!this.isOpen) return;
    this.hovered = i ?? null;
    this.onView({ kind: 'hover', hover: this.hovered });
  }

  /** Tastatur-Fokus auf Knopf i (auch, wenn der Browser den Fokus per Tab verschoben hat). */
  focusTo(i, fromKey = true) {
    if (!this.isOpen || !this.items.length) return;
    const n = this.items.length;
    this.focus = ((i % n) + n) % n;
    this.onView({ kind: 'focus', focus: this.focus, fromKey });
    const p = this.layout.items[this.focus];
    if (fromKey) this.onLook(p ? { x: p.x, y: p.y } : null);
  }

  activate(i) {
    const it = this.items[i];
    if (!this.isOpen || !it || !it.enabled) return 'none';
    if (it.sub) {
      this.path = it.id;
      this.focus = 0;
      this.confirm = null;
      this.build('swap');
      return 'sub';
    }
    if (it.confirm && !(this.confirm && this.confirm.id === it.id && this.now() < this.confirm.until)) {
      this.confirm = { id: it.id, until: this.now() + RADIAL.confirmMs };
      this.onView({ kind: 'confirm', confirm: this.confirm });
      return 'confirm';
    }
    if (!it.keepOpen) {
      this.close('run');     // zuerst zu (z. B. Größe ändert das Fenster), dann ausführen
      this.run(it.id);
      return 'done';
    }
    this.run(it.id);
    this.refresh();
    return 'done';
  }

  back() {
    if (!this.isOpen || !this.path) return false;
    const from = this.path;
    this.path = parentPath(from);
    this.confirm = null;
    const items = this.resolve(this.path, this.ctx()) || [];
    this.focus = Math.max(0, items.findIndex((x) => x.id === from));
    this.build('swap');
    return true;
  }

  headClick() { if (this.path) this.back(); else this.close('head'); }
  backgroundClick() { this.close('background'); }

  /** Taste im offenen Menü; true = verbraucht. */
  key(k) {
    if (!this.isOpen) return false;
    const n = this.items.length;
    switch (k) {
      case 'Escape': if (this.path) this.back(); else this.close('esc'); return true;
      case 'Backspace': this.back(); return true;
      case 'ArrowRight': case 'ArrowDown': this.focusTo(this.focus + 1); return true;
      case 'ArrowLeft': case 'ArrowUp': this.focusTo(this.focus - 1); return true;
      case 'Home': this.focusTo(0); return true;
      case 'End': this.focusTo(n - 1); return true;
      case 'Enter': case ' ': case 'Spacebar': this.activate(this.focus); return true;
      default: return false;
    }
  }

  /** Zeiger (CSS px relativ zum Fenster, SSE cursor): weit weg → Zeit läuft. */
  pointer(wx, wy) {
    if (!this.isOpen || !this.layout || !Number.isFinite(wx) || !Number.isFinite(wy)) return;
    const far = Math.hypot(wx - this.geo.cx, wy - this.geo.cy) > this.layout.R + this.layout.r + RADIAL.farPadU * this.geo.u;
    if (!far) this.farSince = null;
    else if (this.farSince == null) this.farSince = this.now();
  }

  tick(now = this.now()) {
    if (!this.isOpen) return;
    if (this.farSince != null && now - this.farSince > RADIAL.farMs) { this.close('far'); return; }
    if (this.confirm && now >= this.confirm.until) {
      this.confirm = null;
      this.onView({ kind: 'confirm', confirm: null });
    }
  }

  /** Kontext geändert: Texte/Häkchen neu; neues Layout nur bei anderer Anzahl; fehlt die Ebene → nach oben. */
  refresh() {
    if (!this.isOpen) return;
    const items = this.resolve(this.path, this.ctx());
    if (!items) { this.path = ''; this.focus = 0; this.build('swap'); return; }
    if (items.length !== this.items.length) { this.build('swap'); return; }
    this.items = items;
    this.onView({ kind: 'update', items, confirm: this.confirm });
  }
}

// ---------------------------------------------------------------- DOM

/**
 * DOM-Adapter auf #radial (siehe index.html). opts: headBox() -> {cx, cy, w, h}; diag(obj) (Python-Log);
 * reduceMotion. Die Maschine wird über view.menu gesetzt; RadialMenu.onView ruft view.render().
 */
export class RadialView {
  constructor(root, { headBox, diag = () => {}, reduceMotion = false } = {}) {
    this.root = root;
    this.ring = root.querySelector('.radial-ring');
    this.label = root.querySelector('.radial-label');
    this.catch = root.querySelector('.radial-catch');
    this.backBtn = root.querySelector('#radial-back');
    this.headBox = headBox;
    this.diag = diag;
    this.reduceMotion = reduceMotion;
    this.menu = null;
    this.buttons = [];
    this.items = [];
    this.layout = null;
    this.geo = null;
    this.gen = 0;            // gegen verspätete Timer nach erneutem Öffnen
    this.labelFor = null;

    this.catch.addEventListener('click', (e) => {
      if (!this.menu?.isOpen) return;
      const h = this.headBox();
      const onHead = Math.abs(e.clientX - h.cx) < h.w / 2 && Math.abs(e.clientY - h.cy) < h.h / 2;
      if (onHead) this.menu.headClick(); else this.menu.backgroundClick();
    });
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); this.menu?.close('context'); });
    this.backBtn.addEventListener('click', () => this.menu?.back());
    document.addEventListener('keydown', (e) => {
      if (!this.menu?.isOpen) return;
      if (e.key === 'Tab') { e.preventDefault(); this.tabTrap(e.shiftKey); return; }
      if (this.menu.key(e.key)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  /** Tab bleibt im Menü: Ring-Knöpfe und (im Untermenü) „Zurück“. */
  tabTrap(back) {
    const list = [...this.buttons, ...(this.backBtn.hidden ? [] : [this.backBtn])];
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const next = list[((i < 0 ? 0 : i + (back ? -1 : 1)) + list.length) % list.length];
    const bi = this.buttons.indexOf(next);
    if (bi >= 0) this.menu.focusTo(bi); else next.focus({ preventScroll: true });
  }

  render(v) {
    switch (v.kind) {
      case 'open': return this.open(v);
      case 'swap': return this.swap(v);
      case 'close': return this.close();
      case 'hover': return this.showLabel(v.hover ?? (this.focusVisible() ? this.menu.focus : null));
      case 'focus':
        if (document.activeElement !== this.buttons[v.focus]) this.buttons[v.focus]?.focus({ preventScroll: true });
        return this.showLabel(v.fromKey || this.focusVisible() ? v.focus : null);
      case 'confirm': return this.update({ items: this.items, confirm: v.confirm });
      case 'update': return this.update(v);
    }
  }

  focusVisible() {
    const a = document.activeElement;
    return !!a && this.buttons.includes(a) && a.matches(':focus-visible');
  }

  open(v) {
    const gen = ++this.gen;
    this.root.hidden = false;
    this.root.classList.remove('closing');
    this.root.style.setProperty('--rm-open', `${RADIAL.openMs}ms`);
    this.ring.replaceChildren();
    this.build(v, RADIAL.staggerMs);
    setTimeout(() => { if (gen === this.gen) this.buttons[v.focus]?.focus({ preventScroll: true }); }, 60);
    setTimeout(() => { if (gen === this.gen) this.diag({ radialFocus: document.hasFocus() }); }, 200);
  }

  swap(v) {
    const old = [...this.ring.children];
    old.forEach((b) => { b.classList.add('swap-out'); b.disabled = true; b.removeAttribute('role'); });
    const gen = this.gen;
    setTimeout(() => old.forEach((b) => b.remove()), this.reduceMotion ? 0 : RADIAL.swapMs);
    this.build(v, 14);
    setTimeout(() => { if (gen === this.gen) this.buttons[v.focus]?.focus({ preventScroll: true }); }, 30);
  }

  close() {
    const gen = ++this.gen;
    this.root.classList.add('closing');
    this.buttons.forEach((b) => b.classList.remove('in'));
    this.label.classList.remove('show');
    this.labelFor = null;
    if (this.root.contains(document.activeElement)) document.activeElement.blur();
    this.buttons = [];
    setTimeout(() => {
      if (gen !== this.gen) return;
      this.root.hidden = true;
      this.root.classList.remove('closing');
      this.ring.replaceChildren();
    }, RADIAL.closeMs + 20);
  }

  build(v, stagger) {
    this.items = v.items;
    this.layout = v.layout;
    this.geo = v.geo;
    const { cx, cy } = v.geo;
    const d = v.layout.d;
    this.backBtn.hidden = !v.path;
    this.buttons = v.items.map((it, i) => {
      const p = v.layout.items[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rm-btn';
      b.style.cssText = `left:${cx - d / 2}px;top:${cy - d / 2}px;width:${d}px;height:${d}px;`
        + `--x:${(p.x - cx).toFixed(1)}px;--y:${(p.y - cy).toFixed(1)}px;--i:${i};--stagger:${stagger}ms;`
        + `--ux:${Math.cos(p.angle * Math.PI / 180).toFixed(3)};--uy:${Math.sin(p.angle * Math.PI / 180).toFixed(3)};--d:${d}px`;
      b.addEventListener('click', () => this.menu?.activate(i));
      b.addEventListener('pointerenter', () => this.menu?.hover(i));
      b.addEventListener('pointerleave', () => this.menu?.hover(null));
      b.addEventListener('focus', () => {
        if (this.menu && this.menu.focus !== i) this.menu.focusTo(i, false);
        else if (this.focusVisible()) this.showLabel(i);
      });
      this.ring.appendChild(b);
      return b;
    });
    this.update(v);
    void this.ring.offsetWidth;           // Startlage übernehmen, dann einfahren
    this.buttons.forEach((b) => b.classList.add('in'));
    this.showLabel(null);
  }

  /** Inhalt der Knöpfe (Symbol, Häkchen, Bestätigung) – Lage bleibt. */
  update(v) {
    this.items = v.items;
    const confirmId = v.confirm?.id ?? null;
    const radio = v.items.filter((x) => x.checked !== undefined).length > 1;   // Auswahl aus mehreren (Farbe, Größe …)
    v.items.forEach((it, i) => {
      const b = this.buttons[i];
      if (!b) return;
      const confirming = it.id === confirmId;
      b.dataset.id = it.id;
      b.setAttribute('role', it.checked === undefined ? 'menuitem' : radio ? 'menuitemradio' : 'menuitemcheckbox');
      if (it.checked !== undefined) b.setAttribute('aria-checked', String(it.checked)); else b.removeAttribute('aria-checked');
      if (it.sub) b.setAttribute('aria-haspopup', 'menu'); else b.removeAttribute('aria-haspopup');
      b.setAttribute('aria-label', confirming ? `${it.label} – zum Bestätigen nochmal` : it.label);
      b.disabled = !it.enabled;
      b.classList.toggle('checked', !!it.checked);
      b.classList.toggle('sub', it.sub);
      b.classList.toggle('confirm', confirming);
      const key = confirming ? 'icon:check' : it.swatch ? `swatch:${it.swatch}` : it.glyph ? `glyph:${it.glyph}` : `icon:${it.icon}`;
      if (b.dataset.face !== key) {
        b.dataset.face = key;
        b.replaceChildren(this.face(it, confirming));
      }
    });
    if (this.labelFor != null) this.showLabel(this.labelFor);
  }

  face(it, confirming) {
    if (confirming || (!it.swatch && !it.glyph)) return makeIcon(confirming ? 'check' : it.icon);
    const s = document.createElement('span');
    s.setAttribute('aria-hidden', 'true');
    if (it.swatch) {
      s.className = 'rm-swatch';
      s.style.background = it.swatch;
      if (it.swatchRim) s.style.borderColor = it.swatchRim;
    } else {
      s.className = 'rm-glyph';
      s.textContent = it.glyph;
    }
    return s;
  }

  /** Label-Pille für Knopf i (null = aus). */
  showLabel(i) {
    const it = i == null ? null : this.items[i];
    const p = i == null ? null : this.layout?.items[i];
    if (!it || !p) { this.label.classList.remove('show'); this.labelFor = null; return; }
    this.labelFor = i;
    const confirming = this.menu?.confirm?.id === it.id;
    this.label.textContent = confirming ? 'Nochmal klicken' : it.label;
    this.label.classList.toggle('danger', confirming);
    this.label.style.left = '0px'; this.label.style.top = '0px';
    const w = this.label.offsetWidth, h = this.label.offsetHeight;
    const others = this.layout.items.map((q) => ({ x: q.x, y: q.y, r: q.r }));
    const head = this.headBox();
    const pl = placeLabel(p, w, h, this.geo.vis, others, { cx: this.geo.cx, cy: this.geo.cy, w: head.w, h: head.h });
    this.label.style.left = `${Math.round(pl.left)}px`;
    this.label.style.top = `${Math.round(pl.top)}px`;
    this.label.dataset.place = pl.place;
    this.label.classList.add('show');
  }
}
