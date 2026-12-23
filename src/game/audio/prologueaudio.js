// What the prologue sounds like: the car, close to and being driven as hard as it will go; and behind it the town, always a long way off and
// getting further. Every shot and explosion that can be seen is heard, as late as it would be from where the car has got to by then (sound goes about
// 520 blocks in a second), and quieter and duller the further that is, until there is hardly anything left but the thud of it.
//
// It is scripted like the picture (world/prologue.js): REVS is what the engine is doing, by the second, and what goes off when comes from the
// battle. A record is on under all of it, turned down for as long as there is somebody talking on the radio.
//
// The recordings are its own (assets/sounds/sfx/prologue, credited in assets/sounds/CREDITS.md): fetched when it starts, let go of when it ends.
import { r2 } from '../../shared/rng.js';
import { CUT_OFF } from '../world/prologuetimes.js';

export const RECORD = 'records/shine_1942.mp3';
// It is not played from the top: it comes up out of the black near the end of the band's own chorus, so that the singing, which starts SINGS seconds into
// the record, comes in at VOICE_IN, just after the picture does.
export const SINGS = 35.25, VOICE_IN = 1.9;
const SOUND = 520, DIR = 'assets/sounds/';
const FILES = {
  engineA: 'sfx/prologue/engine_a.wav', engineB: 'sfx/prologue/engine_b.wav', blasts: 'sfx/prologue/blasts.mp3', big: 'sfx/prologue/blast_big.mp3', echo: 'sfx/prologue/blast_echo.ogg',
  bren: 'sfx/prologue/bren.mp3', shot: 'sfx/prologue/rifle_shot.mp3', fight: 'sfx/prologue/firefight.mp3', fall: 'sfx/prologue/collapse.mp3', record: RECORD,
};
// Where in each recording there is one of what it is of: [from, how long].
const BLAST = [[.24, 2.7], [4.68, 2.6], [7.68, 2.9]], BURST = [[.06, 3.5], [5.84, 3.6], [11.7, 3.7], [18.34, 3]];

// The engine: [second, revs as a share of what it will do, how far the pedal is down]. Each gear is run right up before the next one goes in; it is let
// off for a moment for each of the cars in the road (DODGE in prologue.js), and then it is foot down again.
const REVS = [
  [-7.6, .76, 1], [-5.1, 1.04, 1], [-4.85, .8, .15], [-4.6, .7, 1], [-1.3, 1.04, 1], [-1.05, .8, .15], [-.75, .74, 1], [1.2, .99, 1], [1.45, .86, .3], [1.8, .8, 1], [4.6, 1.04, 1], [4.85, .8, .15], [5.1, .75, 1], [9.2, 1.04, 1], [9.45, .82, .15], [9.7, .78, 1],
  [13.3, .98, 1], [13.55, .9, .25], [14.2, .78, .2], [14.4, .95, 1], [18.6, 1.05, 1], [18.85, .82, .15], [19.1, .78, 1], [28.9, .98, 1], [29.15, .9, .25], [29.9, .78, .2], [30.1, .95, 1],
  [34.2, 1.05, 1], [34.45, .82, .15], [34.7, .8, 1], [44, 1.02, 1], [90, 1.03, 1],
];
export function revsAt(t) {
  let i = 0;
  while (i < REVS.length - 2 && t > REVS[i + 1][0]) i++;
  const [a, r0, l0] = REVS[i], [b, r1, l1] = REVS[i + 1], k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return { revs: r0 + (r1 - r0) * k, load: l0 + (l1 - l0) * k };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ramp = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// How loud something is from d blocks off, and how much of the top of it is left.
export const carry = (d) => ({ gain: 1 / (1 + (d / 620) ** 1.35), top: 420 + 5200 * Math.exp(-d / 520), late: d / SOUND });

export class PrologueAudio {
  // A: the game's audio. events: everything there is to hear from the town ({ at, kind, d, pan, size }), in any order, d being how far off the car is.
  constructor(A, events) {
    this.A = A;
    this.events = events.map((e) => ({ ...e, hear: e.at + carry(e.d).late })).sort((a, b) => a.hear - b.hear);
    this.next = 0;
    this.last = -99;
    this.buf = {};
    this.gone = false;
    const ctx = A.ctx;
    // Everything in the world here goes through this, to be faded with the picture; the record goes round it, with the rest of the music.
    this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(A.fx);
    this.music = ctx.createGain(); this.music.gain.value = 0; this.music.connect(A.musicLevel);
    this.loops = [];
    for (const [k, f] of Object.entries(FILES)) fetch(DIR + f).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b)).then((b) => { if (!this.gone) this.buf[k] = b; }).catch((e) => console.warn('sound', f, e));
  }

  // Something that goes on the whole time: a recording round and round, through a filter, at a level.
  loop(buf, type, freq, q = .5, rate = 1, to = this.bus) {
    const ctx = this.A.ctx, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
    f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(p); p.connect(to);
    src.start(0, r2(this.loops.length, 5) * buf.duration * .9);
    const l = { src, f, g, p, set: (gain, freq2, pan, glide = .12) => { const t = ctx.currentTime; g.gain.setTargetAtTime(gain, t, glide); if (freq2) f.frequency.setTargetAtTime(freq2, t, glide); if (pan !== undefined) p.pan.setTargetAtTime(pan, t, glide); } };
    this.loops.push(l);
    return l;
  }

  // One sound out of a recording, d blocks off.
  one(buf, [from, long], { d, pan = 0, gain = 1, rate = 1, top = 1, wet = .5 }) {
    if (!buf) return;
    const A = this.A, ctx = A.ctx, c = carry(d), src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(), s = ctx.createGain(), t = ctx.currentTime, end = Math.min(long, buf.duration - from) / rate;
    src.buffer = buf; src.playbackRate.value = rate;
    lp.type = 'lowpass'; lp.Q.value = .4; lp.frequency.value = Math.min(16000, c.top * top);
    g.gain.setValueAtTime(gain * c.gain, t); g.gain.setValueAtTime(gain * c.gain, t + end * .7); g.gain.linearRampToValueAtTime(0, t + end);
    p.pan.value = clamp(pan, -1, 1); s.gain.value = wet * (.5 + .5 * clamp(d / 1500, 0, 1));
    src.connect(lp); lp.connect(g); g.connect(p); p.connect(this.bus); p.connect(s); s.connect(A.reverb);
    src.start(t, from, end * rate);
    src.onended = () => { p.disconnect(); s.disconnect(); };
  }

  play(e, i) {
    const B = this.buf, q = r2(i, 3), w = r2(i, 9), at = { d: e.d, pan: e.pan };
    if (e.kind === 'burst') this.one(B.bren, BURST[Math.floor(q * 4) % 4], { ...at, gain: (1 + .5 * w) * (e.size || 1), rate: .86 + w * .24, wet: .7 });
    else if (e.kind === 'shot') this.one(B.shot, [0, 3], { ...at, gain: .8 + .7 * w, rate: .85 + q * .35, wet: .7 });
    else if (e.kind === 'rocket') {
      // The thud of one landing: the crack of it only from close to.
      this.one(B.blasts, BLAST[Math.floor(q * 3) % 3], { ...at, gain: .62 + .3 * w, rate: .84 + w * .3, top: .7, wet: .45 });
      if (e.d < 900) this.one(B.echo, [0, 2.4], { ...at, gain: .26 * (1 - e.d / 900), rate: .7 + q * .15, wet: .8 });
    } else if (e.kind === 'blast') {
      // Something big: the blow itself, what it does to the ground, and what comes back off the hills.
      this.one(B.blasts, BLAST[2], { ...at, gain: 1.15 * e.size, rate: .78, wet: .5 });
      this.one(B.big, [0, 9], { ...at, gain: 1.35 * e.size, rate: .92, top: .6, wet: .5 });
      this.one(B.echo, [0, 4], { ...at, gain: .5 * e.size, rate: .58, wet: .9 });
    } else if (e.kind === 'fall') {
      this.one(B.fall, [0, 7.8], { ...at, gain: 3.4 * e.size, rate: .74, top: 1.4, wet: .4 });
      this.one(B.big, [0, 9], { ...at, gain: 1.1 * e.size, rate: .7, top: .5, wet: .4 });
    }
  }

  // t: seconds in. car: how far the car is from the camera, which side, and how fast it is going away. town: how far the car is from the town, and
  // which way that is. talk: whether anybody is speaking. fight: how much of one is left. crowd: how many of the dead there are to hear. open: how
  // much of the picture there is to see (0 black).
  tick(t, { car, side, away, town, pan, talk, fight, crowd, open, over, start, tune = 1 }) {
    const A = this.A, ctx = A.ctx, B = this.buf, now = ctx.currentTime, noise = A.noiseBuf;
    if (this.gone) return;
    this.bus.gain.setTargetAtTime(open * ramp(t, start, start + 1.4), now, .12);
    // Going back, or a long way on, to look at some moment of it: nothing it has skipped is heard.
    if (t < this.last || t > this.last + 1) { this.next = this.events.findIndex((e) => e.hear > t); if (this.next < 0) this.next = this.events.length; if (this.disc) { try { this.disc.stop(); } catch (_) { /* not started */ } this.disc = null; } }
    this.last = t;
    for (; this.next < this.events.length && this.events[this.next].hear <= t; this.next++) this.play(this.events[this.next], this.next);
    const far = carry(town);

    // The car. Two takes of the same engine at the same revs, of different lengths, so that it never comes round the same.
    if (!this.engine && B.engineA && B.engineB) {
      const shape = ctx.createWaveShaper(), mix = ctx.createGain(), curve = new Float32Array(513);
      for (let i = 0; i < 513; i++) curve[i] = Math.tanh((i / 256 - 1) * 1.8) / Math.tanh(1.8);
      shape.curve = curve; mix.gain.value = 1; mix.connect(shape); shape.connect(this.bus); this.motor = shape;
      this.engine = [this.loop(B.engineA, 'lowpass', 4000, .5, 1, mix), this.loop(B.engineB, 'lowpass', 4000, .5, .5, mix)];
      this.tyres = this.loop(noise, 'bandpass', 620, .6, .7);
    }
    if (this.engine) {
      // (It is never far off, whatever the picture says: a little quieter and duller from up there, not a lot.)
      const { revs, load } = revsAt(t), near = .45 + .55 / (1 + (car / 62) ** 1.25), rate = (revs + .006 * Math.sin(t * 23) + .004 * Math.sin(t * 57)) / (1 + away / SOUND), top = (900 + 6800 * near) * (.45 + .55 * load);
      this.engine[0].src.playbackRate.setTargetAtTime(rate, now, .035); this.engine[1].src.playbackRate.setTargetAtTime(rate * .5, now, .035);
      this.engine[0].set(near * (.26 + .62 * load), top, side, .05); this.engine[1].set(near * (.24 + .4 * load), top * .6, side, .05);
      this.tyres.set(near * .5, 380 + 500 * near, side);
    }

    // The town, all of it together, under the shots and explosions that can be told apart.
    if (!this.fight && B.fight) this.fight = this.loop(B.fight, 'lowpass', 1200, .4, .82);
    if (this.fight) this.fight.set(.5 * fight * far.gain, far.top * .8, pan, .5);
    // The sound a few thousand of them make. Not one voice in it, by the time it gets here.
    const clips = A.infected?.clips;
    if (!this.horde && clips?.get('overpass') && clips.get('approach')) this.horde = [this.loop(clips.get('overpass'), 'lowpass', 700, .4, .62), this.loop(clips.get('approach'), 'lowpass', 700, .4, .5), this.loop(clips.get('overpass'), 'lowpass', 500, .4, .43)];
    if (this.horde) this.horde.forEach((l, i) => l.set(1.5 * crowd * far.gain * (.8 + .2 * Math.sin(t * (.31 + i * .13) + i * 2)), Math.min(1500, far.top * .5), clamp(pan + (i - 1) * .5, -1, 1), .8));
    // And everything on fire: a low roar.
    if (!this.roar) this.roar = this.loop(noise, 'lowpass', 160, .7, .5);
    this.roar.set(.5 * far.gain, 110 + 150 * far.gain, pan, .6);
    // The radio's own hiss, for as long as there is a channel open.
    if (!this.hiss) this.hiss = this.loop(noise, 'bandpass', 2700, .8, 1);
    this.hiss.set((talk ? .03 : .008) * (over ? 0 : 1), 0, 0, .06);

    // The record.
    if (!this.disc && B.record) {
      const s = this.disc = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      s.buffer = B.record; f.type = 'lowpass'; f.frequency.value = 6500; s.connect(f); f.connect(this.music);
      s.start(now, clamp(t + SINGS - VOICE_IN, 0, s.buffer.duration - .1));
    }
    // It comes up as the town falls away behind, until by the end there is not much else.
    const under = 1 - .32 * ramp(t, 9.9, 11.1) * (1 - ramp(t, CUT_OFF + .2, CUT_OFF + 2)), off = ramp(town, 420, 1420);
    this.music.gain.setTargetAtTime((4 + 2 * off) * ramp(t, start, VOICE_IN - .6) * under * tune, now, t > CUT_OFF ? .12 : .25);
  }

  end(fade = .5) {
    if (this.gone) return;
    this.gone = true;
    const now = this.A.ctx.currentTime;
    for (const g of [this.bus.gain, this.music.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(0, now, fade / 4); }
    setTimeout(() => {
      for (const { src } of this.loops) { try { src.stop(); } catch (_) { /* stopped */ } }
      if (this.disc) { try { this.disc.stop(); } catch (_) { /* stopped */ } }
      this.bus.disconnect(); this.music.disconnect(); this.buf = {}; this.loops = [];
    }, fade * 1000 + 300);
  }
}
