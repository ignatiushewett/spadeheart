import { smallSpeaker, RECORD_LEVEL } from './stationmusic.js';

// The menu's music: after J.S. Bach, Prelude No. 1 (BWV 846), moved from C major into C minor and played slowly on a dark synthesised piano. Like every
// other sound in the game, nothing is recorded. Each bar is one chord broken into the same pattern, so this is mostly a list of chords.
const BARS = [
  'C4 Eb4 G4 C5 Eb5', 'C4 D4 Ab4 D5 F5', 'B3 D4 G4 D5 F5', 'C4 Eb4 G4 C5 Eb5', 'C4 Eb4 Ab4 Eb5 Ab5', 'C4 D4 F#4 A4 D5', 'B3 D4 G4 D5 G5', 'B3 C4 Eb4 G4 C5',
  'Ab3 C4 Eb4 G4 C5', 'D3 A3 D4 F#4 C5', 'G3 B3 D4 G4 B4', 'G3 Bb3 E4 G4 C#5', 'F3 Ab3 D4 Ab4 D5', 'F3 Ab3 D4 F4 B4', 'Eb3 G3 C4 G4 C5', 'Eb3 F3 Ab3 C4 F4',
  'D3 F3 Ab3 C4 F4', 'G2 D3 G3 B3 F4', 'C3 Eb3 G3 C4 Eb4', 'C3 G3 Bb3 C4 E4', 'F2 F3 Ab3 C4 Eb4', 'F#2 C3 A3 C4 Eb4', 'Ab2 F3 B3 C4 D4', 'G2 F3 G3 B3 D4',
  'G2 Eb3 G3 C4 Eb4', 'G2 D3 G3 C4 F4', 'G2 D3 G3 B3 F4', 'G2 Eb3 A3 C4 F#4', 'G2 Eb3 G3 C4 G4', 'G2 D3 G3 C4 F4', 'G2 D3 G3 B3 F4', 'C2 C3 G3 Bb3 E4',
];
// The last bars leave the pattern, and the end is one held chord.
const CODA = [
  'C2 C3 F3 Ab3 C4 F4 C4 Ab3 C4 Ab3 F3 Ab3 F3 D3 F3 D3',
  'C2 B2 G4 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 Eb4 D4',
];
const LAST = 'C2 C3 Eb4 G4 C5';
const SIXTEENTH = .31;       // slower than it is usually played
const REST = 9;              // seconds of quiet before it comes round again
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const midi = (name) => {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

// Every note in the piece, in order: when (seconds from the start), which, and how hard.
function score() {
  const out = [];
  let t = 0;
  const bar = (notes, slow = 1) => {
    notes.forEach((n, i) => {
      const beat = i % 8 === 0;
      out.push({ t, m: midi(n), v: (beat ? .56 : .36 + (i % 8 > 4 ? .03 : 0) + (i > 7 ? .02 : 0)) });
      t += SIXTEENTH * slow;
    });
  };
  for (const chord of BARS) {
    const [a, b, c, d, e] = chord.split(' ');
    bar([a, b, c, d, e, c, d, e, a, b, c, d, e, c, d, e]);
  }
  bar(CODA[0].split(' '), 1.08);
  bar(CODA[1].split(' '), 1.2);
  // Rolled, not struck.
  LAST.split(' ').forEach((n, i) => out.push({ t: t + .55 + i * .14, m: midi(n), v: .5 }));
  return { notes: out, length: t + 7 + REST };
}

const SCORE = score();

// For when someone you have been playing dies for good: the same piano in the same room, in the same key, but slow struck chords
// instead of a running figure, rolled from the bass up the way a hand spreads a chord it cannot quite reach. A lament, quieter as it
// goes, that comes to rest on the tonic and stays there.
const LAMENT = [
  ['C2 C3 G3 C4 Eb4', 'Ab1 Ab2 Eb3 C4 Eb4', 'F2 F3 Ab3 C4 F4', 'G1 G2 D3 B3 D4'],
  ['C2 C3 G3 Eb4 G4', 'Bb1 Bb2 G3 Eb4 G4', 'Ab1 Ab2 Ab3 C4 Eb4', 'G1 G2 F3 B3 D4'],
  ['Eb2 Eb3 G3 Bb3 Eb4', 'C2 C3 G3 C4 Eb4', 'F2 F3 Ab3 C4 Ab4', 'Bb1 Bb2 F3 D4 F4'],
  ['Eb2 Eb3 G3 Bb3 G4', 'Ab1 Ab2 Ab3 C4 Eb4', 'D2 D3 Ab3 C4 F4', 'G1 G2 G3 B3 D4'],
  ['C2 C3 G3 C4 Eb4', 'Ab1 Ab2 Eb3 C4 Eb4', 'Db2 Db3 Ab3 Db4 F4', 'G1 G2 D3 B3 F4'],
  ['Ab1 Ab2 C3 F3 C4', 'G1 G2 D3 F3 B3'],
];
function lament() {
  const out = [], BEAT = 1.25;
  let t = 0;
  LAMENT.forEach((bar, b) => {
    const v = .52 - b * .045;
    bar.forEach((chord, i) => {
      const last = b === LAMENT.length - 1, slow = last ? 1.35 + i * .25 : 1;
      chord.split(' ').forEach((n, k) => out.push({ t: t + k * .028, m: midi(n), v: (k === 0 ? v * 1.05 : v * .82) * (i === 0 ? 1 : .9) }));
      t += BEAT * slow;
    });
  });
  // The end: rolled slowly, and left to ring out.
  'C2 C3 G3 C4 Eb4 G4'.split(' ').forEach((n, k) => out.push({ t: t + .4 + k * .16, m: midi(n), v: .3 }));
  return { notes: out, length: t + 9 + REST };
}
export const LAMENT_SCORE = lament();

// Two more for the menu, on the same piano in the same room, so the title screen is not the one piece over and over. Both written for
// the game. Each bar: its chord for the left hand, low to high, and the tune over it as [step, note], a step being one of the left
// hand's notes.

// A nocturne in F minor: the left hand rocking through each chord in six, the tune slow over the top, once through and then again an
// octave up and softer, and a held chord at the end.
const NOCTURNE = [
  ['F2 C3 F3 Ab3', [[0, 'C5'], [3, 'Ab4']]], ['Db2 Ab2 Db3 F3', [[0, 'F4'], [2, 'Ab4'], [4, 'Db5']]],
  ['Bb1 F2 Bb2 Db3', [[0, 'C5'], [3, 'Bb4']]], ['C2 G2 C3 E3', [[0, 'G4'], [3, 'E4']]],
  ['F2 C3 F3 Ab3', [[0, 'C5'], [3, 'F5']]], ['Eb2 Bb2 Eb3 G3', [[0, 'Eb5'], [2, 'Db5'], [4, 'C5']]],
  ['Ab1 Eb2 Ab2 C3', [[0, 'C5'], [3, 'Eb5']]], ['C2 G2 C3 E3', [[0, 'E4'], [3, 'G4']]],
  ['Bb1 F2 Bb2 Db3', [[0, 'F5'], [3, 'Db5']]], ['F2 C3 F3 Ab3', [[0, 'C5'], [3, 'Ab4']]],
  ['Db2 Ab2 Db3 F3', [[0, 'Bb4'], [2, 'Ab4'], [4, 'F4']]], ['C2 G2 C3 E3', [[0, 'G4'], [3, 'E4']]],
  ['F2 C3 F3 Ab3', [[0, 'Ab4'], [3, 'C5']]], ['Bb1 F2 Bb2 Db3', [[0, 'Db5'], [2, 'C5'], [4, 'Bb4']]],
  ['C2 G2 C3 E3', [[0, 'G4'], [3, 'E4']]], ['F2 C3 F3 Ab3', [[0, 'F4']]],
];
function nocturne() {
  const out = [], STEP = .42;
  let t = 0;
  for (let pass = 0; pass < 2; pass++) {
    NOCTURNE.forEach(([chord, tune], b) => {
      const c = chord.split(' ');
      [c[0], c[1], c[2], c[3], c[2], c[1]].forEach((n, i) => out.push({ t: t + i * STEP, m: midi(n), v: i === 0 ? .4 : .27 }));
      for (const [at, n] of tune) out.push({ t: t + at * STEP + .015, m: midi(n) + pass * 12, v: (pass ? .36 : .5) * (b === NOCTURNE.length - 1 ? .9 : 1) });
      t += STEP * 6 * (pass === 1 && b >= NOCTURNE.length - 2 ? 1.25 : 1);
    });
  }
  'F2 C3 F3 Ab3 C4 F4'.split(' ').forEach((n, k) => out.push({ t: t + .3 + k * .15, m: midi(n), v: .34 }));
  return { notes: out, length: t + 8 + REST };
}

// A slow waltz in A minor, the kind a band plays last when the hall is nearly empty: a low note on the one, the chord on two and three,
// the tune turning round over it. Twice through, slowing at the end.
const WALTZ = [
  ['A1 E3 A3 C4', [[0, 'E5'], [2, 'C5']]], ['D2 F3 A3 D4', [[0, 'D5'], [2, 'A4']]],
  ['E2 E3 G#3 B3', [[0, 'B4'], [2, 'G#4']]], ['A1 E3 A3 C4', [[0, 'A4']]],
  ['F1 F3 A3 C4', [[0, 'C5'], [1, 'A4'], [2, 'F4']]], ['G1 G3 B3 D4', [[0, 'D5'], [2, 'B4']]],
  ['C2 E3 G3 C4', [[0, 'E5'], [2, 'G5']]], ['E2 E3 G#3 B3', [[0, 'G#4'], [1, 'B4'], [2, 'E5']]],
  ['A1 E3 A3 C4', [[0, 'A5'], [2, 'E5']]], ['D2 F3 A3 D4', [[0, 'F5'], [1, 'D5'], [2, 'A4']]],
  ['G1 G3 B3 D4', [[0, 'B4'], [2, 'D5']]], ['C2 E3 G3 C4', [[0, 'C5'], [1, 'E5'], [2, 'G5']]],
  ['F1 F3 A3 C4', [[0, 'F5'], [2, 'C5']]], ['D2 F3 A3 D4', [[0, 'D5'], [1, 'F5'], [2, 'E5']]],
  ['E2 E3 G#3 B3', [[0, 'E5'], [1, 'D5'], [2, 'B4']]], ['A1 E3 A3 C4', [[0, 'A4']]],
];
function waltz() {
  const out = [], BEAT = .7;
  let t = 0;
  for (let pass = 0; pass < 2; pass++) {
    WALTZ.forEach(([chord, tune], b) => {
      const c = chord.split(' '), slow = pass === 1 && b >= WALTZ.length - 3 ? 1 + (b - WALTZ.length + 4) * .14 : 1;
      out.push({ t, m: midi(c[0]), v: .42 });
      for (let beat = 1; beat < 3; beat++) c.slice(1).forEach((n, k) => out.push({ t: t + beat * BEAT * slow + k * .012, m: midi(n), v: .2 }));
      for (const [at, n] of tune) out.push({ t: t + at * BEAT * slow + .02, m: midi(n), v: .48 });
      t += BEAT * 3 * slow;
    });
  }
  'A1 E2 A2 C3 E3 A3'.split(' ').forEach((n, k) => out.push({ t: t + .4 + k * .15, m: midi(n), v: .32 }));
  return { notes: out, length: t + 8 + REST };
}

// What the menu can play (settings.menuMusic, picked in F4 > Main menu): the piano's pieces, or the records the radio stations have. Picked
// on its own, one comes round again after a rest. The two at random go through theirs one after another, starting from a different one
// each time the game is opened.
const NOCTURNE_SCORE = nocturne(), WALTZ_SCORE = waltz(), record = (f) => [`assets/sounds/records/${f}`];
export const MENU_MUSIC = {
  piano: { name: 'Piano (Random)', scores: [SCORE, NOCTURNE_SCORE, WALTZ_SCORE] },
  prelude: { name: 'Piano: Prelude', scores: [SCORE] },
  nocturne: { name: 'Piano: Nocturne', scores: [NOCTURNE_SCORE] },
  waltz: { name: 'Piano: Waltz', scores: [WALTZ_SCORE] },
  lament: { name: 'Piano: Lament', scores: [LAMENT_SCORE] },
  radio: { name: 'Radio (Random)', records: [] },
  april: { name: 'April Showers', records: record('april_showers_1921.mp3') },
  avalon: { name: 'Avalon', records: record('avalon_1920.ogg') },
  parade: { name: 'Parade of the Wooden Soldiers', records: record('parade_of_the_wooden_soldiers_1923.mp3') },
  somebody: { name: 'Somebody Loves Me', records: record('somebody_loves_me_1924.mp3') },
  wreck: { name: 'Wreck of the Old 97', records: record('wreck_of_the_old_97_1924.ogg') },
  misbehavin: { name: "Ain't Misbehavin'", records: record('aint_misbehavin_1941.mp3') },
  charleston: { name: 'The Charleston', records: record('charleston_1923.mp3') },
  cantGive: { name: "I Can't Give You Anything but Love", records: record('i_cant_give_you_anything_but_love_1941.mp3') },
  susanna: { name: 'Oh! Susanna', records: record('oh_susanna_1940s.mp3') },
  row: { name: 'Row, Row, Row', records: record('row_row_row_1940s.mp3') },
  shine: { name: 'Shine', records: record('shine_1942.mp3') },
  someDays: { name: 'Some of These Days', records: record('some_of_these_days_1942.mp3') },
  stardust: { name: 'Stardust', records: record('stardust_1940s.mp3') },
  whatllIDo: { name: "What'll I Do", records: record('whatll_i_do_1924.mp3') },
  yesSir: { name: "Yes Sir, That's My Baby", records: record('yes_sir_thats_my_baby_1925.mp3') },
};
MENU_MUSIC.radio.records = Object.values(MENU_MUSIC).flatMap((m) => m.records || []);
export const menuPlayer = (ctx, dest, key) => { const m = MENU_MUSIC[key] || MENU_MUSIC.piano; return m.records ? new MenuRecords(ctx, dest, m.records) : new MenuMusic(ctx, dest, m.scores); };

// Something played behind a menu: in slowly, and out slowly, whatever is already sounding going on under the fade. It runs on a timer of its
// own, so it keeps going while the game is busy loading the city. begin() starts it off, schedule() is called every so often while it is
// on, and rest() once nobody could hear it any more.
class Behind {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.fade = ctx.createGain();
    this.fade.gain.value = 0;
    this.fade.connect(dest);
    this.timer = 0;
    this.endAt = 0;
  }

  begin() {}
  schedule() {}
  rest() {}

  ramp(to, secs) {
    const g = this.fade.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + secs);
  }

  play(fadeIn = 5) {
    this.endAt = 0;
    this.ramp(1, fadeIn);
    if (this.timer) return;
    this.begin();
    this.schedule();
    this.timer = setInterval(() => { if (this.endAt && this.ctx.currentTime >= this.endAt) this.halt(); else this.schedule(); }, 300);
  }

  stop(fadeOut = 6) {
    if (!this.timer || this.endAt) return;
    this.ramp(0, fadeOut);
    this.endAt = this.ctx.currentTime + fadeOut;
  }

  halt() { clearInterval(this.timer); this.timer = 0; this.endAt = 0; this.rest(); }

  // Out of the way for something else, and gone for good.
  drop(fadeOut = 1.5) { this.stop(fadeOut); setTimeout(() => { if (this.timer) this.halt(); this.fade.disconnect(); }, fadeOut * 1000 + 400); }
}

// The radio's records, out of a small speaker as they are on the radio, each from the top.
export class MenuRecords extends Behind {
  constructor(ctx, dest, files) {
    super(ctx, dest);
    this.files = files.slice().sort(() => Math.random() - .5);
    this.i = 0;
    this.due = Infinity;   // when the next one goes on
    const el = this.el = new Audio(), trim = ctx.createGain(), { level, lp } = smallSpeaker(ctx);
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    trim.gain.value = RECORD_LEVEL;
    ctx.createMediaElementSource(el).connect(trim); trim.connect(level); lp.connect(this.fade);
    el.addEventListener('ended', () => { this.due = ctx.currentTime + 2.5; });
    el.addEventListener('error', () => { this.due = ctx.currentTime + 4; });
  }

  begin() { this.due = 0; }

  schedule() {
    if (this.ctx.state !== 'running' || this.ctx.currentTime < this.due) return;
    this.due = Infinity;
    this.el.src = this.files[this.i++ % this.files.length];
    // (Not let play yet, or taken off again before it began.)
    this.el.play().catch(() => { if (this.timer && this.el.paused) this.due = this.ctx.currentTime + 2; });
  }

  rest() { this.el.pause(); }
}

export class MenuMusic extends Behind {
  constructor(ctx, dest, sc = SCORE) {
    super(ctx, dest);
    // A list of pieces is played in turn, round and round.
    this.scores = Array.isArray(sc) ? sc : null;
    this.si = this.scores ? Math.floor(Math.random() * this.scores.length) : 0;
    this.score = this.scores ? this.scores[this.si] : sc;
    this.dry = ctx.createGain();
    this.dry.gain.value = .85;
    this.dry.connect(this.fade);
    // A room of its own, warm and not very big. The reverb the guns use is a street.
    const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        lp += ((Math.random() * 2 - 1) * Math.pow(1 - k, 3) - lp) * (.34 - k * .26);
        d[i] = lp;
      }
    }
    const room = ctx.createConvolver();
    room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = .9;
    room.connect(wet);
    wet.connect(this.fade);
    this.room = room;
    // A soft felt piano: mostly the fundamental, with the upper partials there for the attack.
    const partials = [0, 1, .4, .16, .07, .03, .015, .006];
    this.wave = ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials));
    this.next = 0;
    this.origin = 0;
  }

  // One note: struck, ringing down, and getting duller as it goes. Lower notes last longer.
  strike(at, m, v) {
    const ctx = this.ctx, f = 440 * Math.pow(2, (m - 69) / 12), ring = Math.max(2.8, Math.min(7.5, 8 - (m - 36) * .1));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = .3;
    lp.frequency.setValueAtTime(Math.min(3400, f * (2.8 + v * 5)), at);
    lp.frequency.exponentialRampToValueAtTime(Math.max(180, f * 1.7), at + ring * .55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, at);
    g.gain.exponentialRampToValueAtTime(v * .3, at + .012);
    g.gain.setTargetAtTime(v * .16, at + .012, .22);
    g.gain.setTargetAtTime(.0001, at + .5, ring / 4.5);
    lp.connect(g);
    g.connect(this.dry);
    g.connect(this.room);
    // Two strings a hair apart, so it breathes a little.
    for (const cents of [-1.6, 1.6]) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(this.wave);
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(lp);
      o.start(at);
      o.stop(at + ring + .5);
    }
  }

  begin() { this.next = 0; this.origin = this.ctx.currentTime + .4; }

  // Books the notes a little ahead, so it keeps time however busy things are.
  schedule() {
    const now = this.ctx.currentTime, S = this.score;
    while (this.origin + S.notes[this.next].t < now + 2) {
      const n = S.notes[this.next];
      this.strike(Math.max(now + .02, this.origin + n.t + (Math.random() - .5) * .012), n.m, n.v * (.94 + Math.random() * .12));
      this.next++;
      if (this.next >= S.notes.length) {
        this.next = 0; this.origin += S.length;
        if (this.scores) { this.si = (this.si + 1) % this.scores.length; this.score = this.scores[this.si]; return; }
      }
    }
  }
}

export const SCORE_INFO = { notes: SCORE.notes.length, seconds: SCORE.length };
