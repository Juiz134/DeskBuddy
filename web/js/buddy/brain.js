// Das "Gehirn": nimmt Signale (Maus, Anwesenheit, Musik, Berührung) entgegen,
// führt eigene Szenen auf und rechnet jedes Frame einen Ausdruck aus.
// Zeichnet nichts – das macht render.js anhand von brain.face.

import { TIMING, DESK } from '../config.js';
import { approach, rand, clamp, lerp, pick, spring, clock } from '../util.js';
import { Mood, dayKey } from './mood.js';
import { SceneRunner, pickIdleScene, petMelt } from './scenes.js';
import { Coach } from './coach.js';
import { seasonInfo } from './season.js';

const SEC = 1000;
const FOCUS_KEY = 'deskbuddy.focus';
/** Ersatz, wenn keine Töne angeschlossen sind (Tests). */
const NOOP_SOUND = { play() {}, stop() {}, setPurr() {}, setContext() {} };

export class Brain {
  constructor({
    fx, reduceMotion = false, emit = () => {}, hourOverride = null, persist = true, bondOverride = null, awayOverride = null,
    sound = null, dateOverride = null, workOverride = null, costumeOverride = null, birthdayOverride = null, elapsedOverride = null,
  }) {
    this.fx = fx;                 // Partikel-System
    this.emit = emit;             // Meldungen an die Oberfläche (z. B. Songwechsel)
    this.sound = sound || NOOP_SOUND;
    this.reduceMotion = reduceMotion;
    this.persist = persist;
    // Desk-Fenster: view = { headBox() } (Kopf-Lage in CSS px, vom Renderer), deskInfo = SSE desk {scale, mcx, mcy}
    this.view = null;
    this.deskInfo = null;
    this.arrived = false;         // Desk: „Hallo“ beim Start schon gezeigt
    this.sleepLock = false;       // „Schlafen legen“: schläft trotz PC-Aktivität, bis du ihn weckst
    this.mood = new Mood({ hourOverride, persist, bondOverride, awayOverride });
    this.scenes = new SceneRunner(this);
    this.dateOverride = dateOverride;         // Test: anderes Datum (Date)
    this.costumeOverride = costumeOverride;   // Test: Kostüm erzwingen ('none' = keins)
    this.costumeSetting = 'auto';             // aus dem Sheet: 'auto' | 'none' | Kostümname
    this.demoCostume = null;                  // Demo: Kostüm reihum
    this.birthday = birthdayOverride;         // 'MM-DD' oder null
    this.season = seasonInfo(this.today(), this.birthday);   // Kostüm/Hintergrund/Feiertag von heute
    this.seasonAt = 0;                        // wann zuletzt neu berechnet (clock-ms)
    this.elapsedOverride = elapsedOverride;   // Test: Fokus vorgedreht (min)

    const now = clock.now();
    this.coach = new Coach({ persist, now, workOverride });
    this.focus = null;            // { start, end } in clock-ms
    this.nextNod = 0;
    this.nextGiggle = 0;
    this._lastScene = null;
    this.lastActivity = now;
    this.lastMouseMove = -1e9;
    this.lastCursor = null;
    this.touchGaze = null;
    this.menuGaze = null;         // Radialmenü: Blick zum Knopf mit Tastatur-Fokus
    this.wanderAt = 0;
    this.wander = { x: 0, y: -0.1 };
    this.jitter = { x: 0, y: 0, at: 0 };
    this.nextScene = now + rand(4, 7) * SEC;
    this.wasAsleep = false;
    this.autoRituals = true;      // Gute-Nacht, Warten auf dich (aus bei festen Testzuständen)
    this.waited = false;          // hat in dieser Pause schon erwartungsvoll zum PC geschaut
    this.lastPerk = -1e9;         // zuletzt aufgehorcht (höchstens alle 10 min)
    this.lastRare = -1e9;         // zuletzt seltene Tipp-Überraschung (höchstens alle 20 s)

    // Berührung
    this.pokes = [];
    this.nextHeart = 0;

    // Musik
    this.music = { playing: false, title: '', artist: '' };
    this.pausedAt = -1e9;
    this.level = { v: 0, avg: 0, at: -1e9 };
    this.lastBeat = -1e9;
    this.beatCount = 0;
    this.synthBeatAt = 0;
    this.bobSide = 1;

    // Blinzeln
    this.blinkStart = -1;
    this.nextBlink = now + 2500;
    this.doubleBlink = false;

    // Federn
    this.gx = { x: 0, v: 0, t: 0 };
    this.gy = { x: -0.1, v: 0, t: -0.1 };
    this.bounce = { x: 0, v: 0, t: 0 };
    this.tilt = { x: 0, v: 0, t: 0 };

    // Geglätteter Ausdruck, den der Renderer liest
    this.face = {
      gazeX: 0, gazeY: 0, open: 1, openNow: 1, scale: 1, excite: 0,
      happy: 0, sleep: 0, squeeze: 0, winkL: 0, winkR: 0, squint: 0,
      browShow: 0, browRaise: 0, browAngle: 0,
      mouthW: 1, mouthDepth: 1, mouthOpen: 0, mouthRound: 0,
      cheek: 0.5, tilt: 0, bounce: 0, squash: 1, stretch: 1, spin: 0, shake: 0,
      phones: 0, vibe: 0, beat: 0, sweat: 0, dim: 0, glow: 1, asleep: false,
      grow: 1, glasses: 0, hand: 0, handSide: 1, glass: 0, glassTilt: 0, glassFill: 1, costume: null, costumeA: 0, focusP: -1,
    };
    if (persist) this.restoreFocus(now);

    // Lange nicht gesehen? Dann gleich begrüßen.
    this.chooseGreeting(this.mood.awaySeconds(), now, true);
  }

  /**
   * Begrüßung nach einer Pause (nie traurig – er freut sich nur).
   * Morgens beim ersten Wiedersehen: Morgengruß. Gibt den Szenennamen zurück oder null.
   */
  chooseGreeting(awaySec, now, onLoad = false, praise = false) {
    const sleepy = this.wasAsleep || awaySec > 3600;
    if (!sleepy && awaySec <= 300) return null;
    const M0 = this.mood, hour = M0.hour();
    let name = sleepy ? 'greetSleepy' : 'greet';
    if (sleepy && hour >= 5 && hour < 11.5 && !M0.ritualDone('morning', dayKey())) {
      name = 'greetMorning';
      M0.markRitual('morning', dayKey());
    }
    if (praise && name !== 'greetMorning') name = 'greetProud';   // nach einer echten Pause: stolz auf dich
    // Herzchen: 1 + bis zu 3 für lange Abwesenheit + bis zu 2 für Vertrautheit
    const hearts = 1 + Math.min(3, Math.floor(Math.log10(Math.max(1, awaySec / 300)) * 1.5)) + Math.round(M0.bond * 2);
    const delay = onLoad ? (name === 'greet' ? 400 : 600) : 0;
    this.scenes.play(name, now + delay, { data: { hearts } });
    M0.care(0.008);
    return name;
  }

  // ---------- Eingänge vom PC ----------

  /**
   * Irgendeine Eingabe am PC oder am Handy: du bist da. Gibt zurück, ob dabei begrüßt wurde.
   * praise: du kommst aus einer echten Pause zurück (Buddy-Hinweise) -> Lob statt normalem Gruß.
   */
  activity(now = clock.now(), praise = false) {
    if (this.sleepLock) { this.lastActivity = now; return false; }   // schlafen gelegt: PC weckt nicht
    const away = (now - this.lastActivity) / SEC;
    let greeted = false;
    if (!this.scenes.kind || this.scenes.kind === 'idle') {
      greeted = !!this.chooseGreeting(away, now, false, praise);
      if (!greeted && praise) { this.scenes.play('greetProud', now); greeted = true; }
      // hat auf dich gewartet und du bist wieder da: kurz aufhorchen (höchstens alle 10 min)
      if (!greeted && this.waited && away > 15 && now - this.lastPerk > 10 * 60 * SEC) {
        this.scenes.play('perk', now);
        this.lastPerk = now;
      }
    }
    this.waited = false;
    this.wasAsleep = false;
    this.lastActivity = now;
    return greeted;
  }

  /** Server meldet, wie lange am PC nichts gedrückt/bewegt wurde (keine Inhalte). */
  presence(idleSeconds) {
    const now = clock.now();
    const r = this.coach.pcInput(now, idleSeconds);
    if (idleSeconds < 1.5) this.activity(now, r.praise);
  }

  /** Zeiger: x, y 0..1 über alle Bildschirme; wx, wy (Desk) CSS px relativ zur linken oberen Fensterecke. */
  cursor(x, y, wx = null, wy = null) {
    const now = clock.now();
    const c = this.lastCursor;
    if (c) {
      const dist = Math.hypot(x - c.x, y - c.y);
      const dt = Math.max(0.016, (now - c.t) / SEC);
      if (dist > 0.0015) {
        const r = this.coach.pcInput(now, 0);
        this.activity(now, r.praise);
        this.lastMouseMove = now;
      }
      this.face.excite = Math.min(1, Math.max(this.face.excite, dist / dt / 2.5));
    }
    this.lastCursor = { x, y, wx, wy, t: now };
  }

  /** Desk-Fenster: Mitte des Monitor-Arbeitsbereichs (CSS px relativ zum Fenster). Beim ersten Mal: „Hallo“. */
  setDesk(d) {
    this.deskInfo = d ? { ...d } : null;
    if (!d || this.arrived) return;
    this.arrived = true;
    // Begrüßung/Morgengruß und Testzustände haben Vorrang
    if (this.autoRituals && !this.sleepLock && (!this.scenes.current || this.scenes.kind === 'idle')) this.play('arrive', { side: 1 });
  }

  setMusic(m) {
    const now = clock.now();
    const was = this.music;
    const playing = !!m.playing;
    if (playing && !was.playing) {
      if (this.scenes.kind !== 'touch' && !this.sleepLock) this.scenes.play('ooh', now);
      this.fx.spawn('note', { side: 1 });
      this.mood.thrill(0.4);
    }
    if (!playing && was.playing) this.pausedAt = now;
    const changed = playing && (m.title !== was.title || m.artist !== was.artist);
    this.music = { playing, title: m.title || '', artist: m.artist || '' };
    if (changed) {
      if (was.playing && this.scenes.kind !== 'touch' && !this.sleepLock) this.scenes.play('ooh', now);
      this.emit('track', this.music);
    }
    this.emit('music', this.music);
  }

  setLevel(v) {
    const now = clock.now();
    const L = this.level;
    L.v = v; L.at = now;
    // Einsatz erkennen: deutlich lauter als der gleitende Mittelwert
    const isBeat = v > L.avg * 1.22 + 0.03 && now - this.lastBeat > 0.27 * SEC;
    L.avg = L.avg + (v - L.avg) * 0.08;
    if (isBeat) this.beat(now, Math.min(1, (v - L.avg) * 4 + 0.5));
  }

  beat(now, strength = 1) {
    this.lastBeat = now;
    this.beatCount++;
    this.bobSide *= -1;
    this.face.beat = Math.max(this.face.beat, strength);
    if (this.reduceMotion || this.sleepLock) return;
    this.bounce.v += 0.55 * strength;
    this.tilt.v += this.bobSide * 0.5 * strength;
    this.fx.spawn('ring', { size: strength });
    if (this.beatCount % 4 === 0 && Math.random() < 0.8) this.fx.spawn('note', { side: this.bobSide });
  }

  // ---------- Berührung am Handy ----------

  /** Gibt zurück, ob dabei begrüßt wurde (dann keine eigene Reaktion darüber legen). */
  touched(amount = 0.15) {
    this.sleepLock = false;   // Berührung weckt (mit normaler Begrüßung)
    const greeted = this.activity();
    this.mood.thrill(amount);
    return greeted;
  }

  tap() {
    if (this.scenes.is('breathe')) { this.stopBreathing(); return; }
    const now = clock.now();
    const greeted = this.touched();
    this.mood.nudge(0.04);
    this.mood.care(0.004);
    if (this.music.playing) this.emit('track', this.music);
    if (greeted) return;
    // ab und zu eine besondere Reaktion – vertrauter = etwas öfter
    if (Math.random() < 0.12 + this.mood.bond * 0.1 && now - this.lastRare > 20 * SEC) {
      this.scenes.play(pick(['heartBurst', 'shy']), now);
      this.lastRare = now;
    } else {
      this.scenes.play('giggle', now);
    }
  }

  doubleTap() {
    if (this.scenes.is('breathe')) { this.stopBreathing(); return; }
    const greeted = this.touched(0.3);
    this.mood.nudge(0.03);
    this.mood.care(0.004);
    if (greeted) return;
    this.scenes.play('salto', clock.now());
  }

  poke(side) {
    if (this.scenes.is('breathe')) { this.stopBreathing(); return; }
    const now = clock.now();
    this.touched(0.1);
    this.pokes = this.pokes.filter(t => now - t < 4 * SEC).concat(now);
    const grumpy = this.pokes.length >= 3;
    this.mood.nudge(grumpy ? -0.06 : -0.02);
    this.scenes.play('poke', now, { side, data: { grumpy } });
  }

  holdStart(name) {            // 'pet' | 'tickle' | 'press'
    if (this.scenes.is('breathe')) { this.stopBreathing(); return; }
    this.touched(0.2);
    if (!this.scenes.is(name)) this.scenes.play(name, clock.now());
  }
  holdMove(dir) { if (this.scenes.current?.def.hold) this.scenes.current.data.dir = dir; }
  holdEnd(name) {
    const now = clock.now();
    if (!this.scenes.is(name)) return;
    this.scenes.release(name);
    if (name === 'press') this.scenes.play('pop', now);
    if (name === 'tickle') this.scenes.play('giggle', now);
  }
  /** Halte-Szene abbrechen, ohne Folge-Szene (kein Plopp/Kichern) – z. B. wenn er doch getragen wird. */
  holdCancel(name) {
    if (this.scenes.is(name)) this.scenes.release(name);
  }

  // ---------- Tragen (Desk-Fenster) ----------

  /** Mit der Maus hochgenommen. Zählt als Zuwendung (wie Antippen, Tagesdeckel). */
  carryStart() {
    if (this.scenes.is('breathe')) this.stopBreathing();
    this.touched(0.2);
    this.mood.care(0.004);
    this.scenes.play('carry', clock.now(), { data: { vx: 0, vy: 0 } });
  }
  /** Fenstergeschwindigkeit beim Tragen (CSS px/s, SSE drag). */
  carryVel(vx, vy) {
    if (!this.scenes.is('carry')) return;
    const d = this.scenes.current.data;
    d.vx = Number.isFinite(vx) ? vx : 0; d.vy = Number.isFinite(vy) ? vy : 0;
  }
  /** Abgesetzt: plumpsen. Mehrfach aufrufbar (pointerup und SSE-Ende). */
  carryEnd() {
    if (!this.scenes.is('carry')) return;
    this.scenes.play('land', clock.now());
  }

  /** Menü „Schlafen legen“ (true) bzw. „Aufwecken“ (false). */
  forceSleep(on) {
    if (on) {
      if (this.scenes.is('breathe')) this.stopBreathing();
      this.scenes.stop();
      this.sleepLock = true;
      this.wasAsleep = true;
    } else {
      this.sleepLock = false;
      this.activity();   // war er eingeschlafen: normale Begrüßung
    }
  }

  // ---------- Zusammen: Atem-Übung und Fokus ----------

  /** Atem-Übung starten – oder beenden, wenn sie gerade läuft. */
  breathe() {
    if (this.scenes.is('breathe')) { this.stopBreathing(); return; }
    this.lastActivity = clock.now();   // zählt als da sein, aber ohne Begrüßung darüber
    this.wasAsleep = false;
    this.scenes.play('breathe', clock.now());
  }
  stopBreathing() {
    this.sound.stop('breathIn');
    this.sound.stop('breathOut');
    this.scenes.play('breatheEnd', clock.now());
  }

  /** Fokus-Zeit starten (min). elapsedMin: schon vergangene Zeit (Tests). */
  startFocus(min, elapsedMin = 0) {
    const now = clock.now();
    const start = now - elapsedMin * 60 * SEC;
    this.focus = { start, end: start + min * 60 * SEC };
    this.nextNod = now + rand(120, 240) * SEC;
    if (this.persist) {
      try { localStorage.setItem(FOCUS_KEY, JSON.stringify({ endEpoch: Date.now() + (this.focus.end - now), min })); } catch (_) { /* privater Modus */ }
    }
    this.emit('focus', { active: true });
  }
  /** Fokus beenden; celebrate = geschafft (Jubel). */
  stopFocus(celebrate = false) {
    if (!this.focus) return;
    this.focus = null;
    if (this.persist) { try { localStorage.removeItem(FOCUS_KEY); } catch (_) { /* egal */ } }
    this.emit('focus', { active: false });
    if (celebrate) this.play('celebrate', { data: { confetti: 18 } });
  }
  /** Läuft noch ein Fokus vom letzten Laden? Dann weiter, sonst still vergessen. */
  restoreFocus(now) {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(FOCUS_KEY)); } catch (_) { /* kaputt */ }
    if (!s) return;
    const left = s.endEpoch - Date.now();
    if (left > 0 && s.min > 0) {
      this.focus = { start: now + left - s.min * 60 * SEC, end: now + left };
      this.nextNod = now + rand(120, 240) * SEC;
    } else {
      try { localStorage.removeItem(FOCUS_KEY); } catch (_) { /* egal */ }
    }
  }

  look(x, y) {
    this.touchGaze = { x, y, t: clock.now() };
    this.activity();
  }

  // ---------- Radialmenü (Desk-Fenster) ----------

  /** Menü offen: aufmerksam schauen (nicht im Schlaf, nicht bei der Atem-Übung; Begrüßungen haben Vorrang). */
  menuOpen() {
    if (this.sleepLock || this.state === 'asleep' || this.scenes.is('breathe')) return;
    if (this.scenes.current && this.scenes.kind !== 'idle') return;
    this.scenes.play('menu', clock.now());
  }
  menuClose() {
    this.scenes.release('menu');
    this.menuGaze = null;
  }
  /** Blick zum Knopf mit Tastatur-Fokus (CSS px relativ zum Fenster) oder null. */
  menuLook(pt) {
    this.menuGaze = pt && this.view ? this.gazeTo(pt.x, pt.y) : null;
  }

  /** Szene direkt abspielen (Demo, Tests). */
  play(name, opts) { return this.scenes.play(name, clock.now(), opts); }

  // ---------- Hilfen ----------

  /** Heutiges Datum (Test: &date=…). */
  today() { return this.dateOverride ? new Date(this.dateOverride) : new Date(); }

  /** Blick zu einem Punkt in CSS px relativ zum Fenster (Desk): Richtung vom Kopf aus, gedacht mit Tiefe D. */
  gazeTo(px, py) {
    const h = this.view.headBox();
    const dx = px - h.cx, dy = py - h.cy, D = DESK.gazeDepth * h.w;
    const n = Math.hypot(dx, dy, D) || 1;
    return { x: dx / n, y: clamp(dy / n, -1, 1) };
  }

  cursorToGaze(c) {
    if (this.view && Number.isFinite(c.wx) && Number.isFinite(c.wy)) return this.gazeTo(c.wx, c.wy);
    return { x: Math.tanh((c.x - 0.5) * 2.4), y: clamp((c.y - 0.5) * 1.5 - 0.15, -1, 1) };
  }

  /** Blickrichtung zur Mitte des PC-Bildschirms (Desk: Mitte des Arbeitsbereichs, sonst geradeaus). */
  screenGaze() {
    const d = this.deskInfo;
    if (this.view && d && Number.isFinite(d.mcx) && Number.isFinite(d.mcy)) return this.gazeTo(d.mcx, d.mcy);
    return { x: 0, y: -0.1 };
  }

  /** Jahreszeit/Feiertag neu bestimmen (alle 60 s, nach Änderung von Geburtstag oder Datum sofort). */
  refreshSeason(now = clock.now()) {
    this.season = seasonInfo(this.today(), this.birthday);
    this.seasonAt = now;
  }

  /** Welches Kostüm gerade getragen wird (oder null). Test/Demo > Sheet > Jahreszeit. */
  costumeNow(hour, asleep, drowsy) {
    const explicit = this.costumeOverride || this.demoCostume;
    const sheet = this.costumeSetting && this.costumeSetting !== 'auto' ? this.costumeSetting : null;
    const name = explicit || sheet || this.season.costume;
    if (!name || name === 'none') return null;
    // Sonnenbrille (auf der Stirn) nur tagsüber und wach, nie zusammen mit der Fokus-Brille.
    // Fest vorgegeben (?costume, Demo) gilt sie zu jeder Uhrzeit.
    if (name === 'sunglasses' && ((!explicit && (hour < 8 || hour >= 20)) || asleep || drowsy || this.face.glasses >= 0.5)) return null;
    return name;
  }

  /** Geburtstag (einmal am Tag) und Neujahr (1.1., 0:00–0:30): Jubel mit Konfetti. */
  celebrations(now, hour) {
    const M0 = this.mood, d = this.today(), S = this.season;
    const p = (n) => String(n).padStart(2, '0');
    const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    if (S.birthday && !M0.ritualDone('birthday', key)) {
      M0.markRitual('birthday', key);
      this.scenes.play('celebrate', now, { data: { confetti: 24 } });
    } else if (S.newYear && d.getMonth() === 0 && hour < 0.5 && !M0.ritualDone('newyear', String(d.getFullYear()))) {
      M0.markRitual('newyear', String(d.getFullYear()));
      this.scenes.play('celebrate', now, { data: { confetti: 24 } });
    }
  }

  // ---------- Takt ----------

  update(now, dt) {
    const f = this.face;
    const M0 = this.mood;
    M0.update(dt, now);
    const E = M0.energy, mood = M0.mood;
    const idle = (now - this.lastActivity) / SEC;
    const musicOn = this.music.playing;

    // Musik: echte Pegel oder selbst erfundener Takt
    if (musicOn && now - this.level.at > 2 * SEC && now > this.synthBeatAt) {
      this.synthBeatAt = now + 60 / 112 * SEC;
      this.beat(now, 0.8);
    }

    // Fokus: Zeit um? Dann Jubel.
    const focus = this.focus;
    if (focus && now >= focus.end) this.stopFocus(true);
    f.focusP = this.focus ? clamp((now - focus.start) / (focus.end - focus.start), 0, 1) : -1;

    // Müde werden: abends/nachts schneller (Energie), im Fokus viel später
    const tired = (0.55 + 0.45 * E) * (this.focus ? 3 : 1);
    const touchScene = this.scenes.kind === 'touch';
    const asleep = this.sleepLock || (!musicOn && !touchScene && idle > TIMING.asleep * tired);
    const drowsy = !musicOn && !touchScene && !asleep && idle > TIMING.drowsy * tired;
    if (asleep) this.wasAsleep = true;
    const phonesOn = musicOn || now - this.pausedAt < 5 * SEC;
    const hour = M0.hour();
    if (now - this.seasonAt >= 60 * SEC) this.refreshSeason(now);
    // Töne: Lautstärke-Politik nach Lage (vor den Szenen, damit sie schon gilt)
    this.sound.setContext({ night: hour >= 22 || hour < 7, focus: !!this.focus, music: musicOn, asleep });

    // Rituale: abends kurz vor dem Einschlafen "Gute Nacht" (einmal pro Nacht) …
    if (this.autoRituals && !musicOn && drowsy && !this.scenes.current && (hour >= 21.5 || hour < 4)
        && idle > TIMING.asleep * tired - 4 && !M0.ritualDone('night', dayKey(4))) {
      this.scenes.play('goodnight', now);
      M0.markRitual('night', dayKey(4));
    }
    // … und in einer Pause einmal erwartungsvoll zum PC schauen
    if (this.autoRituals && !this.focus && !musicOn && !drowsy && !asleep && idle > 18 && !this.waited && !this.scenes.current) {
      this.scenes.play('waitForYou', now);
      this.waited = true;
    }
    // … Geburtstag und Neujahr: einmal jubeln
    if (this.autoRituals && !asleep && !drowsy && !this.scenes.current) this.celebrations(now, hour);

    // Buddy-Hinweise (Pause, Trinken, Augen, Feierabend, spät) – nur über PC-Signale
    const busy = !!this.scenes.current && this.scenes.kind !== 'idle';
    const hint = this.coach.update(now, { hour, focus: !!this.focus, musicOn, asleep, drowsy, busy, dayKey: dayKey() });
    if (hint) this.scenes.play(hint, now);

    // Eigene Szenen: je besser Laune und Energie, desto öfter (im Fokus nur ab und zu ein Nicken)
    if (asleep && this.scenes.kind === 'idle') this.scenes.stop();
    if (this.focus) {
      if (!this.scenes.current && !asleep && now > this.nextNod) {
        this.scenes.play('focusNod', now);
        this.nextNod = now + rand(120, 240) * SEC;
      }
    } else if (!this.scenes.current && !asleep && !musicOn && now > this.nextScene) {
      const name = pickIdleScene({ energy: E, mood, bond: M0.bond }, this.scenes.last);
      this.scenes.play(name, now);
      const busy = now - this.lastMouseMove < 3 * SEC ? 1.5 : 1;   // während du arbeitest etwas zurückhaltender
      this.nextScene = now + rand(0.7, 1.3) * lerp(17, 6, (mood + E) / 2) * busy * SEC;
    }
    const out = this.scenes.update(now) || { T: {}, M: {} };
    const M = out.M;
    // Atem-Übung verlassen (egal wie): Atem-Töne aus
    const cur = this.scenes.current?.name ?? null;
    if (this._lastScene === 'breathe' && cur !== 'breathe') { this.sound.stop('breathIn'); this.sound.stop('breathOut'); }
    this._lastScene = cur;

    // Streicheln/Kitzeln: Herzchen, gute Laune, Vertrautheit
    const petting = this.scenes.is('pet'), tickling = this.scenes.is('tickle');
    if (petting || tickling) {
      M0.nudge(0.05 * dt);
      M0.care((petting ? 0.01 : 0.005) * dt);
      // nach ein paar Sekunden Streicheln: seltener, aber größere Herzen
      const melted = petting && petMelt((now - this.scenes.current.start) / SEC) > 0.5;
      if (now > this.nextHeart) {
        this.fx.spawn('heart', melted ? { big: true } : {});
        this.nextHeart = now + (melted ? rand(900, 1400) : rand(500, 900));
      }
      this.sound.setPurr(petting ? (melted ? 0.6 : 1) : 0);
      if (tickling && now > this.nextGiggle) { this.sound.play('giggle'); this.nextGiggle = now + rand(800, 1100); }
    } else {
      this.sound.setPurr(0);
    }

    // ----- Blickziel -----
    let tx, ty;
    if (this.touchGaze && now - this.touchGaze.t < 1500) {
      tx = this.touchGaze.x; ty = this.touchGaze.y;
    } else if (this.menuGaze) {
      tx = this.menuGaze.x; ty = this.menuGaze.y;
    } else if (M.gaze) {
      tx = M.gaze.x; ty = M.gaze.y;
    } else if (now - this.lastMouseMove < TIMING.wander * SEC && this.lastCursor) {
      const g = this.cursorToGaze(this.lastCursor);
      tx = g.x; ty = g.y;
    } else {
      if (now > this.wanderAt) {
        const oldX = this.wander.x;
        const reach = 0.35 + E * 0.45;
        this.wander.x = asleep ? 0 : musicOn ? rand(-0.3, 0.3) : rand(-reach, reach);
        this.wander.y = asleep ? 0.15 : musicOn ? rand(-0.4, 0) : rand(-0.55, 0.3);
        this.wanderAt = now + rand(1400, 3600) * (drowsy ? 1.6 : 1) * (1.4 - E * 0.5);
        // große Blicksprünge lösen oft ein Blinzeln aus – wie bei echten Augen
        if (Math.abs(this.wander.x - oldX) > 0.6 && Math.random() < 0.5 && this.blinkStart < 0) this.blinkStart = now;
      }
      tx = this.wander.x; ty = this.wander.y;
    }
    if (now > this.jitter.at && !asleep) {   // Mikrosakkaden
      this.jitter = { x: rand(-0.035, 0.035), y: rand(-0.025, 0.025), at: now + rand(250, 1100) };
    }
    this.gx.t = tx + (asleep ? 0 : this.jitter.x);
    this.gy.t = ty + (asleep ? 0 : this.jitter.y);
    spring(this.gx, 140, 15, dt);
    spring(this.gy, 140, 15, dt);
    f.gazeX = this.gx.x; f.gazeY = this.gy.x;

    // ----- Kopf -----
    this.bounce.t = M.lift || 0;
    spring(this.bounce, 260, 13, dt);
    const tiltT = (M.tilt || 0) + (musicOn && !touchScene ? this.bobSide * 0.05 : f.gazeX * 0.035);
    this.tilt.t = this.reduceMotion ? 0 : tiltT;
    if (this.scenes.is('carry')) spring(this.tilt, 60, 6, dt);   // getragen: pendelt weicher nach
    else spring(this.tilt, 90, 11, dt);
    f.bounce = this.bounce.x;
    f.tilt = this.tilt.x;
    f.stretch = approach(f.stretch, M.stretch ?? 1, 16, dt);
    f.squash = (1 + clamp(this.bounce.v * 0.05, -0.08, 0.08)) * f.stretch;
    f.spin = this.reduceMotion ? 0 : (M.spin || 0);
    f.shake = approach(f.shake, this.reduceMotion ? 0 : (M.shake || 0), 12, dt);

    // ----- Blinzeln (müde = seltener, langsamer) -----
    if (!asleep && !M.noBlink && now > this.nextBlink && this.blinkStart < 0) {
      this.blinkStart = now;
      this.nextBlink = now + rand(2200, 6000) * (drowsy ? 0.7 : 1) * (1.3 - E * 0.4);
      this.doubleBlink = Math.random() < 0.18;
    }
    let blink = 1;
    if (this.blinkStart >= 0) {
      const t = (now - this.blinkStart) / SEC / (drowsy ? 2.2 : 1.4 - E * 0.4);
      if (t < 0.07) blink = 1 - t / 0.07;
      else if (t < 0.19) blink = (t - 0.07) / 0.12;
      else if (this.doubleBlink && t < 0.36) { this.blinkStart = now; this.doubleBlink = false; }
      else this.blinkStart = -1;
    }
    if (M.noBlink) blink = 1;

    // ----- Ausdruck: Grundstimmung -----
    const T = {
      open: 0.82 + E * 0.18, scale: 1, happy: 0, sleep: 0, squeeze: 0, squint: 0, winkL: 0, winkR: 0,
      browShow: 0, browRaise: 0, browAngle: 0,
      mouthW: 0.85 + mood * 0.3, mouthDepth: 0.4 + mood * 1.0, mouthOpen: 0, mouthRound: 0,
      cheek: 0.4 + mood * 0.3 + M0.bond * 0.1, sweat: 0,
    };
    if (asleep) {
      Object.assign(T, { open: 0, sleep: 1, mouthW: 0.6, mouthDepth: 0.45, mouthOpen: 0.12 + Math.sin(now / 1100) * 0.08, cheek: 0.6 });
    } else if (drowsy) {
      Object.assign(T, { open: 0.42 + Math.sin(now / 900) * 0.06, mouthW: 0.75, mouthDepth: 0.5 });
    } else if (musicOn) {
      const feel = this.beatCount % 8 >= 6;   // alle 8 Schläge: genießerisch Augen zu
      Object.assign(T, { open: feel ? 0.2 : 0.62, happy: feel ? 1 : 0, mouthW: 1.15, mouthDepth: 1.2, mouthOpen: 0.15 + f.beat * 0.35, cheek: 0.75 });
    } else {
      T.browShow = f.excite * 0.6; T.browRaise = f.excite * 0.8;
    }
    if (this.focus && !asleep && !drowsy) { T.squint = 0.12; T.open *= 0.95; }   // konzentriert
    Object.assign(T, out.T);   // Szene übernimmt

    // ----- Glätten -----
    const a = (k, rate) => { f[k] = approach(f[k], T[k], rate, dt); };
    f.excite = approach(f.excite, 0, 1.8, dt);
    f.beat = approach(f.beat, 0, 7, dt);
    a('open', asleep ? 2 : 10); a('happy', 12); a('sleep', 2.5); a('squint', 9); a('squeeze', 16);
    a('winkL', 18); a('winkR', 18);
    a('browShow', 8); a('browRaise', 10); a('browAngle', 10);
    a('mouthW', 12); a('mouthDepth', 12); a('mouthOpen', 12); a('mouthRound', 12);
    a('cheek', 6); a('sweat', 4);
    f.scale = approach(f.scale, T.scale + f.excite * 0.06, 14, dt);
    f.openNow = f.open * blink;
    f.phones = approach(f.phones, phonesOn ? 1 : 0, phonesOn ? 5 : 3, dt);
    f.vibe = approach(f.vibe, musicOn ? 1 : 0, 2, dt);
    f.dim = approach(f.dim, asleep ? 1 : drowsy ? 0.3 : 0, 0.8, dt);
    f.glow = approach(f.glow, (0.55 + E * 0.35 + M0.excite * 0.3) * (M.glow ?? 1), 2, dt);
    f.grow = approach(f.grow, M.grow ?? 1, 6, dt);
    f.glass = approach(f.glass, M.glass ?? 0, 8, dt);
    f.glassTilt = approach(f.glassTilt, M.glassTilt ?? 0, 10, dt);
    f.glassFill = approach(f.glassFill, M.glassFill ?? 1, 6, dt);
    f.hand = approach(f.hand, M.hand ?? 0, 10, dt);
    if (M.handSide) f.handSide = M.handSide;
    f.glasses = approach(f.glasses, this.focus ? 1 : 0, 3, dt);
    // Kostüm: beim Wechsel erst ausblenden, dann das neue einblenden
    const wear = this.costumeNow(hour, asleep, drowsy);
    if (wear !== f.costume) {
      f.costumeA = f.costume ? approach(f.costumeA, 0, 8, dt) : 0;
      if (f.costumeA < 0.03) { f.costume = wear; f.costumeA = 0; }
    } else {
      f.costumeA = approach(f.costumeA, wear ? 1 : 0, 3, dt);
    }
    f.asleep = asleep;

    // Zzz
    if (asleep && !this.reduceMotion && now > (this.nextZ || 0)) { this.fx.spawn('z', {}); this.nextZ = now + 1700; }

    this.state = asleep ? 'asleep' : drowsy ? 'drowsy' : musicOn ? 'vibing' : 'awake';
  }
}
