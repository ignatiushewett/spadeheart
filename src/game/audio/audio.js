// Recorded samples replace synthesised defaults as they load. Ambient beds and
// one-shots play through distance filters and a street-canyon reverb.
import { MenuMusic, LAMENT_SCORE, menuPlayer } from './menumusic.js';
import { StationMusic } from './stationmusic.js';
import { InfectedAudio } from './infectedaudio.js';

const rand = Math.random;
const TAU = Math.PI * 2;

// Weapon recipes. crack: supersonic snap; body: muzzle blast length and brightness; sub: chest thump
// frequency and length; drive: how hard it saturates; mech: the action cycling, as a delay in seconds.
const GUNS = {
  pistol: { crack: .55, bodyT: .05, bright: 3600, sub: 165, subT: .05, drive: 2.4, mech: .05, gain: .62 },
  magnum: { crack: .8, bodyT: .11, bright: 2600, sub: 105, subT: .1, drive: 3.4, mech: 0, gain: 1 },
  smg: { crack: .4, bodyT: .032, bright: 4200, sub: 190, subT: .035, drive: 2.2, mech: .03, gain: .5 },
  rifle: { crack: 1, bodyT: .065, bright: 3300, sub: 118, subT: .07, drive: 3.2, mech: .035, gain: .78 },
  lmg: { crack: 1, bodyT: .078, bright: 3000, sub: 104, subT: .08, drive: 3.4, mech: .03, gain: .86 },
  deer: { crack: 1.1, bodyT: .13, bright: 2900, sub: 88, subT: .14, drive: 3.8, mech: 0, gain: 1.1 },
  shotgun: { crack: .35, bodyT: .17, bright: 1700, sub: 72, subT: .17, drive: 4, mech: 0, gain: 1.15 },
  sniper: { crack: 1.2, bodyT: .16, bright: 2600, sub: 78, subT: .18, drive: 4, mech: 0, gain: 1.25 },
  rocket: { crack: .2, bodyT: .5, bright: 900, sub: 48, subT: .4, drive: 2.4, mech: 0, gain: 1 },
};

// Sounds with a recording of their own if there is one, and otherwise made like a more general one.
// Vowels by the letter that is typed, as the first three resonances of a grown man's mouth (Hz). A woman's or a child's are the same
// shapes, higher (voiceOf). Each letter has the ways it is usually said.
const VOWELS = {
  a: [[730, 1090, 2440], [660, 1720, 2410], [640, 1190, 2390]],
  e: [[530, 1840, 2480], [390, 1990, 2550], [500, 1500, 2500]],
  i: [[390, 1990, 2550], [270, 2290, 3010]],
  o: [[570, 840, 2410], [640, 1190, 2390], [450, 1030, 2380]],
  u: [[640, 1190, 2390], [440, 1020, 2240], [300, 870, 2240]],
  y: [[390, 1990, 2550], [490, 1350, 1690]],
  schwa: [[500, 1500, 2500], [490, 1350, 1690]],
};

// How loud each recording sits against the rest, every one of them having been levelled to the same peak when it loaded.
const SAMPLE_GAIN = { cylinder_close: .85, crossbow: .92, gate: .53, beep: .72, sent: .64, static: .35, coin: .85, pickup: .9, heal: .8, glass: 1.25, glass_hit: 1.25, flesh: .85 };

// Match the loudest 100 ms of each take. A single sharp transient and a long
// dense report can have identical peaks but very different perceived levels.
function balanceReport(buf, weight, recorded = false) {
  const d = buf.getChannelData(0), windowSize = Math.round(buf.sampleRate * .1);
  let sum = 0, loudest = 0, peak = 0;
  for (let i = 0; i < d.length; i++) {
    sum += d[i] * d[i];
    if (i >= windowSize) sum -= d[i - windowSize] * d[i - windowSize];
    loudest = Math.max(loudest, sum);
    peak = Math.max(peak, Math.abs(d[i]));
  }
  const target = .105 + .1 * weight;
  const balanced = Math.min(1, .78 / (peak || 1), target / (Math.sqrt(loudest / windowSize) || 1));
  // The geometric mean puts each take halfway between the two mixes in dB.
  const trim = Math.sqrt(balanced * weight * (recorded ? 2.6 : 1));
  for (let i = 0; i < d.length; i++) d[i] *= trim;
  return buf;
}

const FALLBACK = { reload_pistol: 'reload', reload_rifle: 'reload', reload_lmg: 'reload', shell: 'reload', round: 'click', cylinder_open: 'reload', cylinder_close: 'reload', bolt: 'pump', bolt_open: 'click' };

// Interface sounds: heard as they are whatever else is going on (see uiOut).
const UI_SOUNDS = new Set(['ui', 'uiOver', 'uiConfirm', 'uiOpen', 'uiClose', 'coin', 'bonk', 'beep', 'pickup', 'heal', 'crate', 'static', 'sent']);

export class Audio2 {
  constructor() {
    this.ctx = null;
    this.volume = .5;
    this.shares = { effects: 1, ambience: 1, speech: 1, uiSound: 1 };
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.ambientTimer = 20;
    this.bank = {};
    this.lastTake = new Map();
    // On trial (campvoices.js): real voices in the settlements, with the made-up chatter turned down to leave them room.
    this.recordedVoices = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.sr = ctx.sampleRate;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    comp.attack.value = .004;
    comp.release.value = .22;
    // Paused, the world goes quiet and far off, as if heard through a wall: everything in the game passes through a low-pass filter and
    // a level that both ease down while a menu is up, and back when you return. The menu's own music is outside it.
    this.muffleF = ctx.createBiquadFilter();
    this.muffleF.type = 'lowpass';
    this.muffleF.frequency.value = 22000;
    this.muffleF.Q.value = .5;
    this.muffleG = ctx.createGain();
    this.muffleG.gain.value = 1;
    this.master.connect(this.muffleF);
    this.muffleF.connect(this.muffleG);
    this.muffleG.connect(comp);
    // Catch coincident peaks that slip through the compressor's attack.
    // Unity gain up to -3 dBFS, then a smooth bend towards -1 dBFS.
    const guard = ctx.createWaveShaper();
    guard.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = i / 2048 - 1;
      return Math.abs(x) <= .71 ? x : Math.sign(x) * (.71 + .18 * Math.tanh((Math.abs(x) - .71) / .18));
    });
    comp.connect(guard);
    // Everything, off while the game is not the window you are in, if that is how it is set.
    this.awayG = ctx.createGain();
    this.awayG.gain.value = this.away ? 0 : 1;
    guard.connect(this.awayG);
    this.awayG.connect(ctx.destination);
    // The world in three parts, each with a volume of its own: what happens in it, what is always there (the weather, a crowd), and people
    // talking.
    const part = (k) => { const g = ctx.createGain(); g.gain.value = this.shares[k]; g.connect(this.master); return g; };
    this.fx = part('effects'); this.amb = part('ambience'); this.talk = part('speech');
    // The music goes round the master, so a wake-up or a nap ducking the world does not cut it off. It still answers to the volume setting.
    this.musicLevel = ctx.createGain();
    this.musicLevel.gain.value = this.volume * .55 * (this.musicShare ?? 1);
    this.musicLevel.connect(comp);
    this.music = menuPlayer(ctx, this.musicLevel, this.menuPiece);
    this.lament = new MenuMusic(ctx, this.musicLevel, LAMENT_SCORE);
    // The civilian stations' music: on your radio it is music, under the volume for music; out of a speaker in the world it is a sound
    // in the world like any other, muffled with the rest when you pause.
    this.station = new StationMusic(ctx, this.musicLevel, this.master);
    // The interface, and the voice of whoever you are talking to, go round the muffle too: a menu being up is exactly when they need
    // to be heard, not when they should sound like they are through a wall.
    this.uiLevel = ctx.createGain();
    this.uiLevel.gain.value = this.volume * this.shares.uiSound;
    this.uiLevel.connect(comp);
    this.speechLevel = ctx.createGain();
    this.speechLevel.gain.value = this.volume * this.shares.speech;
    this.speechLevel.connect(comp);
    if (this.wantMusic) this.music.play();
    if (this.wantLament) this.lament.play(1.2);
    // Long slapback impulse: the sound of gunfire between Albion towers.
    const len = ctx.sampleRate * 2.6;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const n = (rand() * 2 - 1) * Math.pow(1 - t, 3.4) * (t < .01 ? t / .01 : 1);
        lp += (n - lp) * (.6 - t * .5);   // the tail darkens as it goes
        d[i] = lp;
      }
      for (const tap of [.09, .16, .27, .41, .63]) {
        const at = Math.floor(tap * ctx.sampleRate) + ch * 310;
        for (let i = 0; i < 900; i++) d[at + i] += (rand() * 2 - 1) * (.6 - tap * .8) * (1 - i / 900) * .7;
      }
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = ir;
    this.revGain = ctx.createGain();
    this.revGain.gain.value = .4;
    this.reverb.connect(this.revGain);
    this.revGain.connect(this.fx);
    this.infected = new InfectedAudio(ctx, this.fx);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = rand() * 2 - 1;
    this.startAmbience();
    this.renderBank();
    this.loadSamples();
  }

  // Recorded sounds, where there are any: assets/sounds/manifest.json lists files for a sound's name, { "pistol": ["guns/pistol_1.ogg", ...] }.
  // They take the place of the synthesised ones in the same bank, so they go through the same distance filters and echo. With no
  // manifest, or a file that will not load, the synthesised ones stay.
  async loadSamples() {
    let list;
    try { const r = await fetch('assets/sounds/manifest.json', { cache: 'no-store' }); if (!r.ok) return; list = await r.json(); } catch (e) { return; }
    this.samples = this.samples || {};
    this.premixed = new Set(list._premixed || []);
    // Load footsteps first. Don't hold an entire material behind unrelated long recordings.
    // (Then the car: it is the first thing a new game has you hear.)
    const priority = key => key.startsWith('step_') ? 0 : key === 'wet_step' ? 1 : key === 'car_dies' ? 2 : 3;
    for (const [kind, files] of Object.entries(list).sort(([a], [b]) => priority(a) - priority(b))) {
      if (kind.startsWith('_') || !Array.isArray(files)) continue;
      // Records are long: streamed off the disc as they play, never decoded whole.
      if (kind === 'records') { if (this.station && files.length) this.station.useRecords(files.map((f) => `assets/sounds/${f}`)); continue; }
      const bufs = [];
      for (const f of files) {
        try { const r = await fetch(`assets/sounds/${f}`); if (r.ok) bufs.push(await this.ctx.decodeAudioData(await r.arrayBuffer())); } catch (e) { console.warn('sound', f, e); }
      }
      if (!bufs.length) continue;
      if (kind.startsWith('infected_')) {
        this.infected.add(kind.slice(9), bufs[0]);
        continue;
      }
      const bed = this.beds && this.beds[kind];
      // Shots and blasts are cut apart where a recording holds several, and every one-shot is levelled; a bed is left whole.
      // A long recording of several (coins dropped one after another, a radio keyed again and again) gives up to ten, each on its own;
      // thunder is left to roll as long as it does.
      // Reviewed clips already have their intended balance and timing. Splitting
      // on transients would turn one reload into several unrelated clicks.
      const whole = kind === 'thunder' || kind === 'heal';
      const cut = bed || this.premixed.has(kind) ? bufs : bufs.flatMap((b) => whole ? [this.level(b)] : this.shots(b, GUNS[kind] ? 1.15 : 1.4).slice(0, 10));
      if (!cut.length) continue;
      if (GUNS[kind]) {
        (this.sampled || (this.sampled = {}))[kind] = true;
        this.bank[kind] = cut.map(b => balanceReport(b, GUNS[kind].gain, true));
      } else this.samples[kind] = cut;
      if (bed) {
        // A loop of the real thing in place of the made one, levelled so it sits where the made one did.
        const b = bufs[0], d = b.getChannelData(0);
        let sum = 0; for (let i = 0; i < d.length; i += 7) sum += d[i] * d[i];
        const rms = Math.sqrt(sum / (d.length / 7)) || .1, trim = this.ctx.createGain();
        trim.gain.value = bed.level / rms;
        bed.from.disconnect();
        const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
        src.connect(trim); trim.connect(bed.to); src.start(0, rand() * b.duration);
      }
    }
  }

  // One channel of a recording, its lead-in of silence cut off, its peak brought to the same level as every other.
  level(buf, from = -1, to = -1) {
    const sr = buf.sampleRate, src = buf.getChannelData(0), src2 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : src;
    let peak = 0;
    for (let i = 0; i < src.length; i++) peak = Math.max(peak, Math.abs(src[i] + src2[i]) * .5);
    if (from < 0) { from = 0; while (from < src.length && Math.abs(src[from] + src2[from]) * .5 < peak * .04) from++; from = Math.max(0, from - Math.floor(sr * .004)); }
    if (to < 0) to = src.length;
    const n = Math.max(1, to - from), out = this.ctx.createBuffer(1, n, sr), d = out.getChannelData(0), fade = Math.min(n, Math.floor(sr * .04)), k = .9 / (peak || 1);
    for (let i = 0; i < n; i++) d[i] = (src[from + i] + src2[from + i]) * .5 * k * (i > n - fade ? (n - i) / fade : 1);
    return out;
  }

  // A recording with several shots in it, cut into one buffer a shot: each starts where the sound jumps up out of quiet, and runs until
  // the next does or a second and a bit has gone.
  shots(buf, most = 1.15) {
    const sr = buf.sampleRate, d = buf.getChannelData(0), W = Math.floor(sr * .005), env = [];
    for (let i = 0; i < d.length; i += W) { let m = 0; for (let j = i; j < Math.min(d.length, i + W); j++) m = Math.max(m, Math.abs(d[j])); env.push(m); }
    const peak = Math.max(...env), on = [];
    for (let k = 6; k < env.length; k++) {
      if (env[k] < peak * .3) continue;
      let quiet = 0; for (let j = k - 6; j < k; j++) quiet = Math.max(quiet, env[j]);
      if (quiet < peak * .12 && (!on.length || k - on[on.length - 1] > 50)) on.push(k);
    }
    const len = Math.round(most / .005);
    if (!on.length) { const one = this.level(buf); return [one.length > most * sr ? this.level(buf, 0, Math.floor(most * sr)) : one]; }
    return on.map((k, i) => this.level(buf, Math.max(0, (k - 1) * W), Math.min(d.length, (i + 1 < on.length ? on[i + 1] - 1 : k + len) * W, (k + len) * W)));
  }

  // A recorded one-shot by name (a reload, a pump), if there is one: true if it played.
  sample(kind, x, y, z, gain = 1, reach = 20, wet = .08, ui = false, duration = 0) {
    const bufs = this.samples && this.samples[kind];
    if (!bufs || !bufs.length) return false;
    const s = x === undefined ? { gain: 1, pan: 0 } : this.spatial(x, y, z, reach);
    if (s.gain < .01) return true;
    const glass = kind === 'glass_hit' || kind === 'glass';
    // Full close-up boost through four blocks, fading to the usual mix at twelve.
    const proximity = glass && s.dist < 12 ? Math.min(1, (12 - s.dist) / 8) : 0;
    const k = (SAMPLE_GAIN[kind] ?? 1) * gain * (1 + .8 * proximity);
    const mixed = this.premixed?.has(kind);
    const previous = mixed && bufs.length > 1 ? this.lastTake.get(kind) : undefined;
    let index = Math.floor(rand() * (bufs.length - (previous === undefined ? 0 : 1)));
    if (previous !== undefined && index >= previous) index++;
    if (mixed) this.lastTake.set(kind, index);
    const buf = bufs[index];
    let rate = glass ? 1 : .97 + rand() * .06;
    if (mixed && duration) {
      // Allow the quiet tail of an insert to overlap the next one.
      const tail = kind === 'shell' ? .14 : 0;
      rate = Math.max(1, (buf.duration - tail) / duration);
    }
    this.play(buf, ui ? this.uiOut(k * .6) : this.out(s.gain * k, s.pan, wet), rate);
    return true;
  }

  // The rider and passing bikes use the same pair of seamless engine recordings.
  recordedEngine() {
    if (!this.samples?.engine_idle?.length || !this.samples?.engine_drive?.length) return null;
    const ctx = this.ctx, pan = ctx.createStereoPanner();
    pan.connect(this.fx);
    const layers = ['engine_idle', 'engine_drive'].map(key => {
      const level = ctx.createGain(), src = ctx.createBufferSource();
      level.gain.value = 0;
      src.buffer = this.samples[key][0];
      src.loop = true;
      src.connect(level); level.connect(pan);
      src.start(0, rand() * src.buffer.duration);
      return { level, src };
    });
    return { layers, pan };
  }

  tuneEngine(e, rev, load, x, y, z, rider) {
    const t = this.ctx.currentTime, s = this.spatial(x, y, z, 23);
    const mix = Math.min(1, rev * 1.4 + load * .26);
    const volume = s.gain * (rider ? .84 : .65) * (.8 + load * .26 + rev * .23);
    e.pan.pan.setTargetAtTime(s.pan, t, .045);
    for (let i = 0; i < 2; i++) {
      const { src, level } = e.layers[i];
      src.playbackRate.setTargetAtTime(i ? .72 + rev * .83 : .96 + rev * .58, t, .06);
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(volume * Math.sqrt(i ? mix : 1 - mix), t, .065);
      level.gain.setTargetAtTime(0, t + .35, .14);
    }
  }

  fadeEngine(e) {
    const t = this.ctx.currentTime;
    for (const { src, level } of e.layers) {
      level.gain.cancelScheduledValues(t);
      level.gain.setTargetAtTime(0, t, .08);
      src.stop(t + .55);
    }
  }

  engineStart(x, y, z) {
    if (!this.ctx) return;
    if (this.eng) this.engineStop(true);
    this.eng = this.recordedEngine();
    if (this.eng) { this.engineSet(0, 0, x, y, z); return; }
    // Use the original engine until samples are available.
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), throb = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square'; throb.type = 'square';
    const am = ctx.createGain(), depth = ctx.createGain();
    am.gain.value = .6; depth.gain.value = .4;
    throb.connect(depth); depth.connect(am.gain);
    const o2g = ctx.createGain(); o2g.gain.value = .45;
    o1.connect(am); o2.connect(o2g); o2g.connect(am);
    const rattle = ctx.createBufferSource(); rattle.buffer = this.noiseBuf; rattle.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 2200; rf.Q.value = 1.2;
    const rg = ctx.createGain(); rg.gain.value = .12;
    rattle.connect(rf); rf.connect(rg); rg.connect(am);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2.5; f.frequency.value = 500;
    const shape = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 127.5 - 1) * 2.4);
    shape.curve = curve;
    const lvl = ctx.createGain(); lvl.gain.value = 0;
    const s = this.spatial(x, y, z, 18);
    const out = this.out(1, s.pan, .12);
    am.connect(shape); shape.connect(f); f.connect(lvl); lvl.connect(out);
    for (const o of [o1, o2, throb]) o.frequency.value = 30;
    o1.start(); o2.start(); throb.start(); rattle.start();
    this.eng = { o1, o2, throb, f, lvl, out, rattle };
    // Kicked over: a cough, then it catches.
    this.noiseBurst(this.out(s.gain * .5, s.pan), .35, 'lowpass', 300, 120, 1, .5, .01);
  }

  // Somebody else's motorbike going by: a smaller version of your own engine, out where the bike is, louder as it nears. Each is
  // started the first time it is asked for and kept going while it is asked for every frame.
  bikeHum(key, x, y, z, rev) {
    if (!this.ctx) return;
    const H = this.hums || (this.hums = new Map()), ctx = this.ctx, t = ctx.currentTime;
    let h = H.get(key);
    if (!h && (h = this.recordedEngine())) H.set(key, h);
    if (h?.layers) { this.tuneEngine(h, rev, rev, x, y, z, false); return; }
    if (!h) {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'square';
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.value = 700;
      const g2 = ctx.createGain(); g2.gain.value = .4;
      const lvl = ctx.createGain(); lvl.gain.value = 0;
      const pan = ctx.createStereoPanner(), out = ctx.createGain();
      out.gain.value = 1;
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(lvl); lvl.connect(pan); pan.connect(out); out.connect(this.fx);
      o1.start(); o2.start();
      h = { o1, o2, f, lvl, out, pan };
      H.set(key, h);
    }
    const s = this.spatial(x, y, z, 26), fr = 34 + rev * 140;
    h.o1.frequency.setTargetAtTime(fr, t, .05);
    h.o2.frequency.setTargetAtTime(fr * .502, t, .05);
    h.f.frequency.setTargetAtTime(420 + rev * 1300, t, .08);
    h.lvl.gain.setTargetAtTime(Math.min(.212, s.gain * .254), t, .08);
    h.pan.pan.setTargetAtTime(s.pan, t, .05);
  }

  // The ones not asked for this frame die away.
  bikeHumsKeep(keys) {
    if (!this.ctx || !this.hums) return;
    const t = this.ctx.currentTime;
    for (const [k, h] of this.hums) {
      if (keys.has(k)) continue;
      this.hums.delete(k);
      if (h.layers) { this.fadeEngine(h); continue; }
      h.lvl.gain.setTargetAtTime(0, t, .2);
      setTimeout(() => { try { h.o1.stop(); h.o2.stop(); } catch (_) { /* already stopped */ } h.out.disconnect(); }, 1200);
    }
  }

  engineSet(rev, load, x, y, z) {
    const e = this.eng;
    if (!e) return;
    if (e.layers) { this.tuneEngine(e, rev, load, x, y, z, true); return; }
    const t = this.ctx.currentTime, s = this.spatial(x, y, z, 26);
    const fr = 34 + rev * 150;
    e.o1.frequency.setTargetAtTime(fr, t, .04);
    e.o2.frequency.setTargetAtTime(fr * .502, t, .04);
    e.throb.frequency.setTargetAtTime(fr * .25, t, .04);
    e.f.frequency.setTargetAtTime(380 + rev * 1500 + load * 900, t, .06);
    e.out.gain.setTargetAtTime(s.gain, t, .05);
    e.lvl.gain.cancelScheduledValues(t);
    e.lvl.gain.setTargetAtTime(.182 + rev * .108 + load * .091, t, .05);
    e.lvl.gain.setTargetAtTime(0, t + .3, .15);   // if nobody says anything more, it goes quiet
  }

  engineStop(now = false) {
    const e = this.eng;
    if (!e) return;
    this.eng = null;
    if (e.layers) { this.fadeEngine(e); return; }
    const t = this.ctx.currentTime;
    e.lvl.gain.cancelScheduledValues(t);
    e.lvl.gain.setTargetAtTime(0, t, now ? .02 : .12);
    e.o1.frequency.setTargetAtTime(28, t, .25);
    setTimeout(() => { for (const n of [e.o1, e.o2, e.throb, e.rattle]) { try { n.stop(); } catch (_) { /* already stopped */ } } e.out.disconnect(); }, 900);
  }

  // How loud: everything, the music, and (from the settings) each part of the rest, as a share of everything.
  setVolume(v, music = this.musicShare ?? 1, parts = this.shares) {
    for (const k of Object.keys(this.shares)) this.shares[k] = parts[k] ?? 1;
    this.volume = v;
    this.musicShare = music;
    if (this.master) this.master.gain.value = v;
    if (this.musicLevel) this.musicLevel.gain.value = v * .55 * music;
    if (!this.fx) return;
    this.uiLevel.gain.value = v * this.shares.uiSound;
    this.speechLevel.gain.value = v * this.shares.speech;
    this.fx.gain.value = this.shares.effects; this.amb.gain.value = this.shares.ambience; this.talk.gain.value = this.shares.speech;
  }

  setAway(on) {
    this.away = on;
    if (this.awayG) this.awayG.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, .08);
  }

  // Straight to the speakers past the pause muffle: menu clicks, coins, and dialogue.
  uiOut(gain, to = this.uiLevel) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    g.connect(to);
    return g;
  }

  // On in the menu, and a long slow fade once you leave it. Browsers will not make a sound until you have touched something, so it may have to wait for that.
  menuMusic(on) {
    if (on) this.infected?.reset();
    this.wantMusic = on;
    if (!this.music) return;
    if (on) this.music.play();
    else this.music.stop();
  }

  // Which piece that is (MENU_MUSIC). Picked while one is playing, the new one comes in as the old one goes.
  setMenuPiece(key) {
    if (key === this.menuPiece) return;
    this.menuPiece = key;
    if (!this.music) return;
    this.music.drop();
    this.music = menuPlayer(this.ctx, this.musicLevel, key);
    if (this.wantMusic) this.music.play(1.5);
  }

  // When someone dies for good: the lament, in over a couple of seconds, and out slowly when you leave.
  deathMusic(on) {
    this.wantLament = on;
    if (!this.lament) return;
    if (on) this.lament.play(1.2);
    else this.lament.stop(4);
  }

  setListener(x, y, z, yaw) {
    const l = this.listener;
    l.x = x; l.y = y; l.z = z; l.yaw = yaw;
  }

  // Distance gain and pan for a world position.
  spatial(x, y, z, ref = 14) {
    const l = this.listener;
    const dx = x - l.x, dy = y - l.y, dz = z - l.z;
    const d = Math.hypot(dx, dy, dz);
    const gain = 1 / (1 + (d / ref) * (d / ref) * .5 + d / ref * .4);
    const cos = Math.cos(l.yaw), sin = Math.sin(l.yaw);
    const side = (dx * cos + dz * sin) / (d + 1);
    return { gain, pan: Math.max(-1, Math.min(1, side)), dist: d };
  }

  out(gain, pan, wet = .25, to = this.fx) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    p.connect(to);
    if (wet > 0) {
      const s = ctx.createGain();
      s.gain.value = to === this.fx ? wet : wet * to.gain.value;
      p.connect(s);
      s.connect(this.reverb);
    }
    return g;
  }

  // --- Offline rendering --------------------------------------------------------------------
  // One job per tick, so nothing hitches while the bank fills up.
  renderBank() {
    const jobs = [];
    // A gun with recordings of its own keeps them: the made ones are not mixed in, however late they finish.
    for (const k of Object.keys(GUNS)) for (let v = 0; v < 3; v++) jobs.push(() => {
      if (this.sampled && this.sampled[k]) return;
      (this.bank[k] || (this.bank[k] = [])).push(balanceReport(this.renderGun(GUNS[k]), GUNS[k].gain));
    });
    jobs.push(() => { this.bank.insects = this.renderInsects(); this.loopInto(this.bank.insects, this.insectGain); });
    jobs.push(() => { this.bank.crackle = this.renderCrackle(); this.loopInto(this.bank.crackle, this.fireGain); });
    const next = () => {
      const j = jobs.shift();
      if (!j) return;
      j();
      setTimeout(next, 8);
    };
    next();
  }

  buffer(seconds, fn) {
    const n = Math.floor(seconds * this.sr);
    const b = this.ctx.createBuffer(1, n, this.sr);
    fn(b.getChannelData(0), n, this.sr);
    return b;
  }

  loopInto(buf, gainNode) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(gainNode);
    s.start(0, rand() * buf.duration);
  }

  renderGun(g) {
    const seconds = Math.max(.35, g.bodyT * 6 + .15);
    return this.buffer(seconds, (d, n, sr) => {
      let lp = 0, lp2 = 0, hp = 0, phase = 0;
      const jitter = .92 + rand() * .16;
      const sub0 = g.sub * jitter;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const noise = rand() * 2 - 1;
        // Snap: a few milliseconds of high air.
        hp = .55 * hp + .45 * noise;
        const crack = (noise - hp) * Math.exp(-t / .0018) * g.crack;
        // Blast: noise whose brightness falls as it decays.
        const cut = Math.min(.95, (g.bright * Math.exp(-t / (g.bodyT * .9)) + 180) / sr * TAU);
        lp += (noise - lp) * cut;
        lp2 += (lp - lp2) * Math.min(.95, cut * 1.6);
        const body = lp2 * Math.exp(-t / g.bodyT) * 2.4;
        // Thump, sweeping down.
        const f = sub0 * (.55 + .9 * Math.exp(-t / .018));
        phase += TAU * f / sr;
        const sub = Math.sin(phase) * Math.exp(-t / g.subT) * 1.1;
        let s = crack + body + sub;
        // The bolt or slide cycling, just audible behind the shot.
        if (g.mech && t > g.mech && t < g.mech + .018) s += noise * .1 * (1 - (t - g.mech) / .018);
        d[i] = Math.tanh(s * g.drive) * .8;
      }
    });
  }

  // Crickets in the park, and a higher thin trill behind them.
  renderInsects() {
    return this.buffer(8, (d, n, sr) => {
      for (let c = 0; c < 9; c++) {
        const f = 3600 + rand() * 1800, rate = 12 + rand() * 12, off = rand() * 8, chirp = .7 + rand() * 1.5, g = .03 + rand() * .05;
        for (let i = 0; i < n; i++) {
          const t = i / sr;
          const pulse = ((t + off) % chirp) < chirp * .42 ? Math.max(0, Math.sin(TAU * rate * t)) : 0;
          d[i] += Math.sin(TAU * f * t) * pulse * pulse * g;
        }
      }
      for (let i = 0; i < n; i++) d[i] += Math.sin(TAU * 6100 * (i / sr)) * (.012 + .008 * Math.sin(i / sr * 1.7));
    });
  }

  renderCrackle() {
    return this.buffer(6, (d, n, sr) => {
      let lp = 0;
      for (let i = 0; i < n; i++) { lp += ((rand() * 2 - 1) - lp) * .012; d[i] = lp * .9; }
      for (let k = 0; k < 340; k++) {
        const at = Math.floor(rand() * n), g = .06 + Math.pow(rand(), 3) * .6, len = 30 + Math.floor(rand() * 260);
        for (let i = 0; i < len; i++) d[(at + i) % n] += (rand() * 2 - 1) * g * (1 - i / len) * (1 - i / len);
      }
    });
  }

  play(buf, dest, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    s.connect(dest);
    s.start();
    return s;
  }

  // --- Simple one-shots ---------------------------------------------------------------------
  noiseBurst(dest, dur, type, f0, f1, q, peak, attack = .001) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = .8 + rand() * .4;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.setValueAtTime(f0, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(dest);
    src.start(t, rand());
    src.stop(t + dur + .02);
  }

  // A syllable of someone talking to you, heard but not quite made out: soft, close, never the same twice. v is a voice from voiceOf
  // (a plain number is a man's pitch); ch the letter that set it off, for its vowel. Over the radio it comes through a small speaker.
  voice(v, ch = 'a', radio = false) {
    if (!this.ctx) return;
    if (!this.voiceBus) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 4200;
      lp.connect(this.uiOut(1.05, this.speechLevel));
      this.voiceBus = lp;
      // The radio: nothing under 450 or over 2800, a little crushed, with the hiss of the channel under each word.
      const hp = this.ctx.createBiquadFilter(), lo = this.ctx.createBiquadFilter(), sh = this.ctx.createWaveShaper();
      hp.type = 'highpass'; hp.frequency.value = 450; lo.type = 'lowpass'; lo.frequency.value = 2800;
      const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
      sh.curve = c;
      hp.connect(lo); lo.connect(sh); sh.connect(this.uiOut(.6, this.speechLevel));
      this.radioBus = hp;
    }
    this.syllable(radio ? this.radioBus : this.voiceBus, v, ch, radio ? .75 : .7);
    if (radio && rand() < .5) this.noiseBurst(this.radioBus, .09, 'bandpass', 1800, 1600, .7, .025, .01);
  }

  // The same, overheard: quieter, duller, from where they stand, and gone in a few steps.
  voiceAt(v, x, y, z, ch = 'a', self = false) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, 13);
    if (s.gain < .05) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1600 + s.gain * 2000;
    lp.connect(this.out(s.gain * (self ? 1.8 : this.recordedVoices ? .8 : 1.15), s.pan, .14, this.talk));
    this.syllable(lp, v, ch, .68);
  }

  // One syllable: a short, rounded blip at their pitch (a soft triangle with a little of the old square's edge in it), coloured by the
  // vowel of the letter through a gentle resonance, quick in and dying away, the pitch dipping as it goes. Never quite the same twice.
  syllable(dest, v, ch, level) {
    const ctx = this.ctx;
    if (typeof v === 'number') v = { f: v, k: 1, b: .2 };
    const set = VOWELS[(ch || '').toLowerCase()] || VOWELS.schwa, F = set[Math.floor(rand() * set.length)];
    const t = ctx.currentTime, dur = (.055 + rand() * .035) * (v.durationScale ?? 1), f0 = v.f * (.95 + rand() * .1);
    const tri = ctx.createOscillator(), sq = ctx.createOscillator(), sg = ctx.createGain();
    tri.type = 'triangle'; sq.type = 'square'; sg.gain.value = .22;
    for (const o of [tri, sq]) { o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (rand() < .75 ? .94 : 1.05), t + dur); }
    // The vowel: a soft peak at its second resonance, the top rolled off above it.
    const pk = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    pk.type = 'peaking'; pk.frequency.value = F[1] * v.k; pk.Q.value = 1.4; pk.gain.value = 7;
    lp.type = 'lowpass'; lp.frequency.value = Math.min(3600, F[1] * v.k * 1.5); lp.Q.value = .6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + .007);
    env.gain.exponentialRampToValueAtTime(.0001, t + dur);
    tri.connect(pk); sq.connect(sg); sg.connect(pk); pk.connect(lp); lp.connect(env); env.connect(dest);
    tri.start(t); sq.start(t); tri.stop(t + dur + .02); sq.stop(t + dur + .02);
  }

  tone(dest, dur, type, f0, f1, peak) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(16, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t);
    o.stop(t + dur + .02);
  }

  gun(kind, x, y, z, npc = false) {
    if (!this.ctx) return;
    if (kind === 'crossbow') { this.simple('crossbow', x, y, z); return; }
    const s = x === undefined ? { gain: 1, pan: 0, dist: 0 } : this.spatial(x, y, z, 46);
    if (s.gain < .005) return;
    const spec = GUNS[kind] || GUNS.pistol;
    const far = Math.min(1, s.dist / 260);
    const bank = this.bank[kind] || this.bank.pistol;
    const dest = this.out(s.gain * (npc ? .6 : .92), s.pan, .32 + far * .6);
    if (!bank || !bank.length) {
      this.noiseBurst(dest, spec.bodyT * 3, 'lowpass', spec.bright, 200, .6, .9);
      return;
    }
    // Distance takes the top off a gunshot long before it takes the volume.
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 16000 * Math.pow(1 - far, 2.4) + 420;
    lp.connect(dest);
    this.play(bank[Math.floor(rand() * bank.length)], lp, .95 + rand() * .1);
  }

  explosion(x, y, z, size = 1, reach = 90) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, reach);
    if (this.samples && this.samples.explosion) {
      const far = Math.min(1, s.dist / 300), lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 14000 * Math.pow(1 - far, 2) + 300;
      lp.connect(this.out(s.gain * 1.11, s.pan, .8));
      this.play(this.samples.explosion[Math.floor(rand() * this.samples.explosion.length)], lp, (.9 + rand() * .1) / Math.max(.7, Math.min(1.3, Math.sqrt(size))));
      return;
    }
    const dest = this.out(s.gain * .8, s.pan, .8);
    this.noiseBurst(dest, 2.3 * size, 'lowpass', 1500, 45, .5, 1.3, .004);
    this.tone(dest, 1.5 * size, 'sine', 95, 18, 1.4);
    this.noiseBurst(dest, .09, 'highpass', 2200, 900, .3, .5);
    if (s.dist < 120) for (let i = 0; i < 7; i++) setTimeout(() => { if (this.ctx) this.noiseBurst(dest, .2, 'bandpass', 900 + rand() * 1800, 300, 2, .12); }, 180 + rand() * 1500);
  }

  // A launcher going off on a wall: a hard thump and the tearing rush of the motor, heard across the yard and down the streets round it.
  // Loud, but well short of what it does when it lands.
  rocketLaunch(x, y, z) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, 70);
    if (s.gain < .01) return;
    if (this.sample('rocket_launch', x, y, z, 1, 70, .6)) return;
    const dest = this.out(s.gain * .82, s.pan, .6);
    this.noiseBurst(dest, .35, 'lowpass', 900, 70, .6, .9, .003);
    this.tone(dest, .4, 'sine', 120, 38, .7);
    this.noiseBurst(dest, .9, 'bandpass', 500, 2600, .9, .55, .05);
    this.noiseBurst(dest, 1.4, 'highpass', 1800, 900, .4, .22, .12);
  }

  collapse(x, y, z, size) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, 70);
    const dest = this.out(s.gain * Math.min(.71, .32 + size * .4), s.pan, .75);
    this.noiseBurst(dest, 2.8 + size * 2, 'lowpass', 500, 40, .4, 1, .2);
    this.tone(dest, 2.6, 'sine', 54, 22, .7);
    for (let i = 0; i < 6; i++) setTimeout(() => { if (this.ctx) this.noiseBurst(dest, .22, 'bandpass', 700 + rand() * 900, 200, 1.6, .22); }, rand() * 2200);
  }

  bodyFall(x, y, z, impact) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, 26);
    if (s.gain < .02) return;
    const o = this.out(s.gain * Math.min(1, impact / 24) * .72, s.pan, .25);
    this.noiseBurst(o, .14, 'lowpass', 900, 110, 1, 1);
    this.tone(o, .14, 'sine', 120, 42, .8);
    if (impact > 30) this.noiseBurst(o, .22, 'bandpass', 1500, 420, 1.2, .8);
  }

  // A settlement gate on the move: the winches clattering as the chain runs over them, link by link, under the deep grind of a heavy
  // door in its frame. Loud, and it carries: you hear a gate going from well down the street.
  gateRumble(x, y, z, secs) {
    if (!this.ctx) return;
    // Loud close to, and fading with distance like anything else, so you can tell which gate it is and how far: not the same everywhere.
    const s = this.spatial(x, y, z, 45);
    if (s.gain < .01) return;
    const o = this.out(s.gain * 3.07, s.pan, .3);
    // Eased in, so it starts as a grind and not a knock: the only thump is the one when it gets there.
    this.noiseBurst(o, secs, 'lowpass', 200, 120, 1.1, .8, Math.min(.8, secs * .35));
    // The chain: a quick ratchet of clicks, steady while it runs.
    const n = Math.floor(secs / .15);
    for (let k = 0; k < n; k++) setTimeout(() => { if (this.ctx) this.noiseBurst(o, .035, 'bandpass', 2200 + rand() * 900, 1600, 4, .4 + rand() * .2); }, k * 150 + rand() * 25);
    // And when it gets there, the whole weight of it coming to a stop.
    // Not as loud as the rest of it: the same thud it has always been.
    const s2 = this.spatial(x, y, z, 160), o2 = this.out(Math.sqrt(s2.gain * .38 * Math.min(3.2, s2.gain * 4.5)), s2.pan, .3);
    setTimeout(() => { if (this.ctx) { this.noiseBurst(o2, .6, 'lowpass', 440, 70, 1.4, 1.8, .004); this.tone(o2, .55, 'sine', 78, 38, .9); } }, secs * 1000);
  }

  // A vendor's shutter: the gate's sound made small. The slats rattle over the roller while it moves, then it lands on the counter with a
  // clang, or knocks up into its box.
  shutterRoll(x, y, z, secs, closing) {
    if (!this.ctx) return;
    const s = this.spatial(x, y, z, 24);
    if (s.gain < .01) return;
    const o = this.out(s.gain * 1.2, s.pan, .2);
    this.noiseBurst(o, secs, 'bandpass', closing ? 1500 : 1000, closing ? 1000 : 1500, .9, .4, Math.min(.2, secs * .3));
    const n = Math.floor(secs / .08);
    for (let k = 0; k < n; k++) setTimeout(() => { if (this.ctx) this.noiseBurst(o, .03, 'bandpass', 2600 + rand() * 900, 1800, 4, .3 + rand() * .2); }, k * 80 + rand() * 20);
    setTimeout(() => {
      if (!this.ctx) return;
      this.noiseBurst(o, closing ? .28 : .12, 'lowpass', closing ? 1500 : 900, 160, 1.2, closing ? 1.1 : .5, .003);
      this.tone(o, closing ? .3 : .1, 'triangle', closing ? 210 : 150, closing ? 120 : 90, closing ? .4 : .2);
    }, secs * 1000);
  }

  simple(kind, x, y, z, duration = 0) {
    if (!this.ctx) return;
    if (kind === 'heal' && !this.samples?.heal?.length) kind = 'pickup';
    const s = x === undefined ? { gain: 1, pan: 0 } : this.spatial(x, y, z, 20);
    if (s.gain < .01) return;
    const ui = x === undefined && UI_SOUNDS.has(kind);
    // A recording of it, if there is one. A beep with nowhere to come from is the radio's; one out in the world (a fuse, a beacon) is not.
    if ((kind !== 'beep' || x === undefined) && this.sample(kind, x, y, z, 1, 20, .08, ui, duration)) return;
    if (kind.startsWith('step_')) kind = 'step';
    if (FALLBACK[kind]) kind = FALLBACK[kind];
    const d = (g, w = .1) => (ui ? this.uiOut(s.gain * g) : this.out(s.gain * g, s.pan, w));
    const later = (ms, fn) => setTimeout(() => { if (this.ctx) fn(); }, ms);
    switch (kind) {
      case 'step': this.noiseBurst(d(.1, .02), .07, 'lowpass', 500 + rand() * 300, 160, 1, .7); break;
      case 'splash': { const o = d(.13, .03); this.noiseBurst(o, .09, 'lowpass', 420 + rand() * 200, 140, 1, .6); this.noiseBurst(o, .16, 'bandpass', 1500 + rand() * 900, 700, 1.3, .45, .006); break; }
      case 'land': { const o = d(.4, .05); this.noiseBurst(o, .15, 'lowpass', 420, 90, 1, .9); this.tone(o, .12, 'sine', 90, 45, .5); break; }
      case 'swing': this.noiseBurst(d(.26), .22, 'bandpass', 700, 2600, 1.4, .55, .06); break;
      case 'flesh': { const o = d(.55, .05); this.noiseBurst(o, .11, 'lowpass', 1200, 170, 1.8, .95); this.tone(o, .1, 'sine', 160, 50, .6); break; }
      case 'head': { const o = d(.65, .08); this.noiseBurst(o, .17, 'bandpass', 1500, 260, 1.2, 1); this.tone(o, .1, 'square', 300, 70, .18); this.noiseBurst(o, .05, 'highpass', 3000, 1800, 1, .3); break; }
      case 'block': this.noiseBurst(d(.3, .12), .12, 'bandpass', 700 + rand() * 500, 300, 1.8, .8); break;
      case 'glass_hit':
      case 'glass': {
        const o = d(.55, .3);
        this.noiseBurst(o, .34, 'highpass', 3800, 2600, 1, .55);
        for (let i = 0; i < 6; i++) later(rand() * 240, () => this.tone(o, .09 + rand() * .1, 'triangle', 3000 + rand() * 3200, 2100, .1));
        break;
      }
      case 'bonk': this.tone(d(.35, .08), .1, 'triangle', 320, 120, .7); break;
      // A crossbow: the string slapping forward, a low twang off the limbs, and the bolt hissing away.
      case 'crossbow': { const o = d(.9, .06); this.noiseBurst(o, .03, 'bandpass', 1800, 900, 2, 1, .0005); this.tone(o, .16, 'triangle', 150, 110, .6); this.tone(o, .1, 'sawtooth', 300, 220, .12); this.noiseBurst(o, .18, 'highpass', 3200, 5200, 1, .18, .02); break; }
      case 'click': this.noiseBurst(d(.5, 0), .025, 'highpass', 2600, 2000, 1, .8); break;
      // The hammer or the striker falling on nothing: a sharp metal snap and a dull knock under it.
      case 'dryfire': { const o = d(1.15, .02); this.noiseBurst(o, .035, 'bandpass', 1500, 950, 3, 1); this.tone(o, .06, 'square', 420, 160, .3); later(18, () => this.noiseBurst(d(1, .02), .05, 'lowpass', 520, 150, 1.2, .9)); break; }
      case 'reload': {
        // Magazine out, magazine in, bolt forward.
        this.noiseBurst(d(.9, .02), .05, 'bandpass', 1500, 900, 3, 1);
        later(330, () => { const o = d(1, .02); this.noiseBurst(o, .06, 'bandpass', 1050, 700, 3, 1); this.tone(o, .04, 'square', 200, 120, .1); });
        later(620, () => { const o = d(1.15, .03); this.noiseBurst(o, .05, 'bandpass', 2000, 1200, 2.5, 1); later(70, () => this.noiseBurst(o, .06, 'bandpass', 1200, 700, 2.5, 1)); });
        break;
      }
      case 'pump': { this.noiseBurst(d(.75, .03), .07, 'bandpass', 800, 450, 2, 1); later(150, () => this.noiseBurst(d(.8, .03), .07, 'bandpass', 1400, 800, 2, 1)); break; }
      // Picking something up: a hand closing on it, the scuff of it against cloth, and the soft knock of it going in the bag.
      case 'pickup': { const o = d(.5, .04); this.noiseBurst(o, .07, 'bandpass', 1300 + rand() * 400, 700, 1.4, .55, .004); later(45, () => { const p = d(.5, .04); this.tone(p, .07, 'sine', 210 + rand() * 30, 120, .55); this.noiseBurst(p, .05, 'lowpass', 900, 300, 1, .4); }); break; }
      // Money changing hands: two or three spades dropped on one another, each a little ring of metal that does not last.
      case 'coin': {
        const n = 2 + (rand() < .5 ? 1 : 0);
        for (let k = 0; k < n; k++) later(k * (45 + rand() * 40), () => {
          const o = d(.55 - k * .1, .06), f = 2300 + rand() * 500;
          this.tone(o, .16, 'sine', f, f * .995, .35); this.tone(o, .1, 'sine', f * 1.58, f * 1.57, .2); this.tone(o, .07, 'sine', f * 2.31, f * 2.3, .12);
          this.noiseBurst(o, .012, 'highpass', 5200, 4000, 1, .5);
        });
        break;
      }
      case 'static': {
        // Old-television snow: a soft wash of hiss that cuts in, wavers, crackles quietly, and then trails
        // off over most of a second rather than stopping dead.
        const ctx = this.ctx, t = ctx.currentTime, body = .3 + rand() * .05, len = body + .45 + rand() * .08;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf; src.loop = true;
        src.playbackRate.value = .85;
        const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
        hp.type = 'highpass'; hp.frequency.value = 650; hp.Q.value = .5;
        lp.type = 'lowpass'; lp.frequency.value = 7000; lp.Q.value = .4;
        // As it trails off it dulls, the way a set going quiet does.
        lp.frequency.setValueAtTime(7000, t + body);
        lp.frequency.exponentialRampToValueAtTime(3200, t + len);
        g.gain.setValueAtTime(.0001, t);
        g.gain.linearRampToValueAtTime(.5, t + .01);
        for (let k = .03; k < body - .04; k += .035) g.gain.linearRampToValueAtTime(.34 + rand() * .16, t + k);
        g.gain.setValueAtTime(.45, t + body);
        g.gain.linearRampToValueAtTime(.16, t + body + (len - body) * .45);
        g.gain.exponentialRampToValueAtTime(.0001, t + len);
        for (let k = 0; k < 5; k++) later(rand() * body * 1000, () => this.noiseBurst(d(.6, 0), .012 + rand() * .02, 'bandpass', 2200 + rand() * 1800, 1800, 1.2, .6));
        for (let k = 0; k < 2; k++) later((body + rand() * (len - body) * .6) * 1000, () => this.noiseBurst(d(.4, 0), .012 + rand() * .02, 'bandpass', 2000 + rand() * 1500, 1600, 1.2, .4));
        src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(d(.8, 0));
        src.start(t, rand());
        src.stop(t + len + .02);
        break;
      }
      // A button: a firm switch under the finger. The snap of it going down, a short knock of body, and the lighter click of it coming
      // back up, never quite the same twice.
      case 'ui': {
        const o = d(.68, 0), p = 1 + (rand() - .5) * .08;
        this.noiseBurst(o, .012, 'bandpass', 3600 * p, 2600, 2.2, .9, .0005);
        this.tone(o, .05, 'sine', 190 * p, 95, .75);
        this.noiseBurst(o, .03, 'lowpass', 1100, 400, 1, .35);
        later(34 + rand() * 10, () => this.noiseBurst(d(.6, 0), .009, 'bandpass', 4600 * p, 3600, 2.5, .55, .0005));
        break;
      }
      // The pointer running over a button: the faintest tick, so a row of them reads like the teeth of a dial.
      case 'uiOver': this.noiseBurst(d(.32, 0), .008, 'bandpass', 5200 + rand() * 600, 4200, 3, .6, .0004); break;
      // Taking a job, signing, paying: the latch under the click, a heavier, lower set that says it is done.
      case 'uiConfirm': {
        later(20, () => { const o = d(.54, 0); this.tone(o, .12, 'sine', 120, 62, .8); this.noiseBurst(o, .06, 'lowpass', 700, 180, 1.2, .5); });
        later(95, () => this.noiseBurst(d(.5, 0), .014, 'bandpass', 2400, 1800, 2, .6, .0005));
        break;
      }
      // A screen coming up or going away: a short brush of canvas, rising as it opens and falling as it shuts.
      case 'uiOpen': this.noiseBurst(d(.22, 0), .14, 'bandpass', 700, 2100, .9, .5, .03); break;
      case 'uiClose': this.noiseBurst(d(.18, 0), .12, 'bandpass', 1900, 650, .9, .45, .01); break;
      // A blow landing on a body that stays up: a dull, heavy thud you feel more than hear.
      case 'thump': { const o = d(.66, .04); this.tone(o, .16, 'sine', 110, 46, .9); this.noiseBurst(o, .09, 'lowpass', 700, 120, 1.4, .9); break; }
      case 'hurt': { const o = d(.7, .05); this.noiseBurst(o, .22, 'lowpass', 900, 220, 2, .8); this.tone(o, .2, 'sawtooth', 150, 70, .25); break; }
      case 'crate': this.noiseBurst(d(.5, .08), .2, 'bandpass', 500, 900, 2.5, .8, .04); break;
      // A tyre sliding on tarmac: a short scream, a little different each time.
      case 'skid': { const o = d(.38, .06); this.noiseBurst(o, .2, 'bandpass', 1500 + rand() * 500, 900, 3.5, .7, .01); break; }
      // Stalks going down under a wheel: a dry swish and the snap of them.
      case 'thrash': { const o = d(.75, .05); this.noiseBurst(o, .13 + rand() * .06, 'bandpass', 2600 + rand() * 900, 1100, 1.1, .7, .008); this.noiseBurst(o, .03, 'highpass', 3400, 2600, 1, .5); break; }
      // Driven into a wall: the crack of it going, the thud through the frame, and what is left of it coming down after.
      case 'smash': {
        const o = d(.78, .25);
        this.noiseBurst(o, .38, 'lowpass', 1100, 140, 1.4, 1, .002);
        this.tone(o, .3, 'sine', 80, 34, .9);
        this.noiseBurst(o, .06, 'bandpass', 2200, 900, 1.5, .7);
        for (let i = 0; i < 5; i++) later(90 + rand() * 600, () => this.noiseBurst(d(.45, .2), .14, 'bandpass', 600 + rand() * 900, 250, 1.6, .5));
        break;
      }
      case 'place': this.tone(d(.3, .06), .08, 'square', 140, 90, .4); break;
      // Building, by what it is made of: a plank knocked home, a block set down on mortar, a steel plate clanged into place.
      case 'place_wood': { const o = d(.55, .06); this.noiseBurst(o, .06, 'bandpass', 900 + rand() * 300, 420, 2.2, .9); this.tone(o, .09, 'triangle', 230 + rand() * 40, 120, .5); break; }
      case 'place_conc': { const o = d(.6, .06); this.noiseBurst(o, .12, 'lowpass', 520, 140, 1.2, 1); this.tone(o, .14, 'sine', 120, 52, .7); this.noiseBurst(o, .08, 'highpass', 2400, 1600, 1, .18, .01); break; }
      case 'place_steel': { const o = d(.5, .08); this.tone(o, .32, 'triangle', 640 + rand() * 80, 560, .32); this.tone(o, .22, 'square', 1260, 1100, .06); this.noiseBurst(o, .05, 'bandpass', 2600, 1400, 2, .6); break; }
      // A whole piece going up: a run of hammer blows, or blocks set one after another, and a last one to finish it.
      case 'build_wood': case 'build_conc': case 'build_steel': {
        const one = kind.replace('build_', 'place_'), n = 4 + Math.floor(rand() * 3);
        for (let k = 0; k < n; k++) later(k * (95 + rand() * 60), () => this.simple(one, x, y, z));
        later(n * 120 + 80, () => this.simple(one, x, y, z));
        break;
      }
      case 'beep': this.tone(d(.226, .12), .08, 'square', 1250, 1250, .24); break;
      // Your own call going out: the same little radio chirp as one coming in, but two short notes stepping down.
      case 'sent': { const o = d(.29, 0); this.tone(o, .05, 'square', 1250, 1250, .2); later(60, () => this.tone(o, .06, 'square', 940, 940, .18)); break; }
      case 'gate': { const o = d(.4, .3); this.noiseBurst(o, .7, 'lowpass', 340, 120, 2, .7, .08); this.tone(o, .5, 'sawtooth', 64, 52, .18); break; }
      case 'splash': this.noiseBurst(d(.4, .15), .5, 'lowpass', 1800, 300, .6, .7, .02); break;
    }
  }

  // --- The long beds -----------------------------------------------------------------------------
  startAmbience() {
    const ctx = this.ctx;
    const gain = (v, to = this.amb) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    // Wind: two bands, low rush and a thin whistle between the buildings.
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 340; f.Q.value = .5;
    this.windGain = gain(.02);
    src.connect(f); f.connect(this.windGain);
    src.start();
    this.windFilter = f;
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noiseBuf;
    src2.loop = true;
    src2.playbackRate.value = .7;
    const b = ctx.createBiquadFilter();
    b.type = 'bandpass'; b.frequency.value = 760; b.Q.value = 7;
    this.whistleGain = gain(.0);
    src2.connect(b); b.connect(this.whistleGain);
    // A crowd talking: brown-ish noise kept low and soft, swelling and dipping at the rate people speak.
    const src4 = ctx.createBufferSource();
    src4.buffer = this.noiseBuf;
    src4.loop = true;
    src4.playbackRate.value = .45;
    const ml = ctx.createBiquadFilter();
    ml.type = 'lowpass'; ml.frequency.value = 520; ml.Q.value = .4;
    const mb = ctx.createBiquadFilter();
    mb.type = 'peaking'; mb.frequency.value = 300; mb.Q.value = .9; mb.gain.value = 5;
    const mamp = ctx.createGain();
    mamp.gain.value = .7;
    for (const [hz, depth] of [[2.7, .18], [4.3, .12], [.37, .14]]) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = hz; lg.gain.value = depth;
      lfo.connect(lg); lg.connect(mamp.gain); lfo.start();
    }
    this.murmurGain = gain(0);
    src4.connect(ml); ml.connect(mb); mb.connect(mamp); mamp.connect(this.murmurGain);
    src4.start();
    // Storm wind: a deeper, heavier rush that comes in with the rain and leans on the city in gusts.
    const src3 = ctx.createBufferSource();
    src3.buffer = this.noiseBuf;
    src3.loop = true;
    src3.playbackRate.value = .55;
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass'; sf.frequency.value = 420; sf.Q.value = .9;
    this.stormGain = gain(0);
    src3.connect(sf); sf.connect(this.stormGain);
    src3.start();
    this.stormFilter = sf;
    src2.start();
    this.whistleFilter = b;
    // Rain: bright hiss over a soft roar. Dulled when there is a roof over you.
    const rain = ctx.createBufferSource();
    rain.buffer = this.noiseBuf;
    rain.loop = true;
    rain.playbackRate.value = 1.15;
    const rl = ctx.createBiquadFilter();
    rl.type = 'lowpass'; rl.frequency.value = 7000;
    const rh = ctx.createBiquadFilter();
    rh.type = 'highpass'; rh.frequency.value = 240;
    this.rainGain = gain(0);
    rain.connect(rh); rh.connect(rl); rl.connect(this.rainGain);
    // Where a recording can take over each bed (see loadSamples): what feeds it now, and how loud a recording should sit in it.
    this.beds = { wind: { from: f, to: this.windGain, level: .22 }, storm: { from: sf, to: this.stormGain, level: .26 }, rain: { from: rl, to: this.rainGain, level: .2 } };
    rain.start();
    this.rainFilter = rl;
    this.insectGain = gain(0);
    this.fireGain = gain(0);
    // Camp siren: two detuned tones climbing and falling. Silent until something sets it off.
    const a1 = ctx.createOscillator(), a2 = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    a1.type = 'sawtooth'; a2.type = 'sawtooth';
    a1.frequency.value = 520; a2.frequency.value = 528;
    lfo.frequency.value = .18;
    lg.gain.value = 190;
    lfo.connect(lg); lg.connect(a1.frequency); lg.connect(a2.frequency);
    const aF = ctx.createBiquadFilter();
    aF.type = 'bandpass'; aF.frequency.value = 900; aF.Q.value = .8;
    this.alarmGain = ctx.createGain();
    this.alarmGain.gain.value = 0;
    a1.connect(aF); a2.connect(aF); aF.connect(this.alarmGain);
    // Every siren in the camp is the same one on the same wire, coming out of a horn on each gate. That is why they do not fight each other.
    this.sirenBus = ctx.createGain();
    this.sirenBus.gain.value = .56;
    this.sirenWet = gain(.6, this.reverb);
    this.speakers = [];
    this.alarmGain.connect(this.sirenBus);
    a1.start(); a2.start(); lfo.start();
    // The one nobody ever wants to hear: a long air-raid wail, and under it a klaxon that does not let up.
    const e1 = ctx.createOscillator(), e2 = ctx.createOscillator(), eLfo = ctx.createOscillator(), eDepth = ctx.createGain();
    e1.type = 'sawtooth'; e2.type = 'square';
    e1.frequency.value = 620; e2.frequency.value = 311;
    eLfo.type = 'sine';
    eLfo.frequency.value = .3;
    eDepth.gain.value = 360;
    eLfo.connect(eDepth); eDepth.connect(e1.frequency);
    const eHalf = ctx.createGain();
    eHalf.gain.value = .5;
    eDepth.connect(eHalf); eHalf.connect(e2.frequency);
    const eF = ctx.createBiquadFilter();
    eF.type = 'bandpass'; eF.frequency.value = 760; eF.Q.value = .5;
    e1.connect(eF);
    const e2g = ctx.createGain();
    e2g.gain.value = .35;
    e2.connect(e2g); e2g.connect(eF);
    const k1 = ctx.createOscillator(), k2 = ctx.createOscillator(), kGate = ctx.createOscillator(), kAmp = ctx.createGain(), kDepth = ctx.createGain();
    k1.type = 'square'; k2.type = 'square';
    k1.frequency.value = 185; k2.frequency.value = 220;
    kGate.type = 'square'; kGate.frequency.value = .95;
    kAmp.gain.value = .22;
    kDepth.gain.value = .22;
    kGate.connect(kDepth); kDepth.connect(kAmp.gain);
    const kF = ctx.createBiquadFilter();
    kF.type = 'lowpass'; kF.frequency.value = 1100;
    k1.connect(kF); k2.connect(kF); kF.connect(kAmp);
    this.evacGain = ctx.createGain();
    this.evacGain.gain.value = 0;
    eF.connect(this.evacGain); kAmp.connect(this.evacGain);
    this.evacGain.connect(this.sirenBus);
    e1.start(); e2.start(); eLfo.start(); k1.start(); k2.start(); kGate.start();
    // The slow one: a single long wail, then a long silence. Trouble, but nobody needs to run yet.
    this.slowGain = ctx.createGain();
    this.slowGain.gain.value = 0;
    this.slowGain.connect(this.sirenBus);
    // And a small electric alarm in the middle of the camp, which you only hear from close to.
    const bell = ctx.createOscillator(), bell2 = ctx.createOscillator(), bF = ctx.createBiquadFilter();
    bell.type = 'square'; bell2.type = 'square';
    bell.frequency.value = 1180; bell2.frequency.value = 1486;
    bF.type = 'bandpass'; bF.frequency.value = 1500; bF.Q.value = 1.1;
    this.beepAmp = ctx.createGain();
    this.beepAmp.gain.value = 0;
    this.beepOut = ctx.createGain();
    this.beepOut.gain.value = 0;
    this.beepPan = ctx.createStereoPanner();
    bell.connect(bF); bell2.connect(bF); bF.connect(this.beepAmp); this.beepAmp.connect(this.beepOut); this.beepOut.connect(this.beepPan); this.beepPan.connect(this.master);
    bell.start(); bell2.start();
  }

  // One horn: how much of the siren reaches you from it, from which side, and how much the distance has dulled it.
  speaker(k) {
    if (this.speakers[k]) return this.speakers[k];
    const ctx = this.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter(), p = ctx.createStereoPanner();
    g.gain.value = 0;
    lp.type = 'lowpass'; lp.frequency.value = 6000;
    this.sirenBus.connect(g); g.connect(lp); lp.connect(p); p.connect(this.master); p.connect(this.sirenWet);
    return (this.speakers[k] = { g, lp, p });
  }

  // Points the horns at where you are standing. Close to a gate that gate is most of what you hear, and in the middle of the camp they
  // blend. They are balanced as a set, so standing among all of them is no louder than standing beside one.
  aimSirens(camp) {
    const l = this.listener, t = this.ctx.currentTime, cos = Math.cos(l.yaw), sin = Math.sin(l.yaw), horn = camp.gates;
    const raw = [], side = [], dist = [];
    let power = 0;
    for (const q of horn) {
      const dx = q.cx - l.x, dz = q.cz - l.z, d = Math.hypot(dx, dz);
      const v = 1 / (1 + (d / 130) * (d / 130));
      raw.push(v); dist.push(d); side.push((dx * cos + dz * sin) / (d + 12));
      power += v; // All speakers carry the same signal, so their amplitudes add.
    }
    const k = power > 1 ? 1 / power : 1;
    for (let i = 0; i < Math.max(horn.length, this.speakers.length); i++) {
      const s = this.speaker(i), on = i < horn.length;
      s.g.gain.setTargetAtTime(on ? raw[i] * k : 0, t, .12);
      if (!on) continue;
      s.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, side[i])) * .85, t, .1);
      s.lp.frequency.setTargetAtTime(700 + 7000 / (1 + dist[i] / 45), t, .15);
    }
    const post = camp.post, dx = post.x - l.x, dz = post.z - l.z, d = Math.hypot(dx, dz);
    this.beepOut.gain.setTargetAtTime(.101 / (1 + (d / 20) * (d / 20)), t, .12);
    this.beepPan.pan.setTargetAtTime(Math.max(-1, Math.min(1, (dx * cos + dz * sin) / (d + 6))) * .85, t, .1);
  }

  // The little alarm's pattern says how bad it is: an occasional blip, then steady pulses, then frantic.
  tickBeep(level) {
    const t = this.ctx.currentTime;
    if (t < (this.beepNext || 0)) return;
    const every = level === 2 ? .42 : level === 1 ? .95 : 2.6, on = level === 2 ? .22 : .16, g = this.beepAmp.gain;
    g.setValueAtTime(1, t);
    g.setValueAtTime(0, t + on);
    if (level === 1) { g.setValueAtTime(1, t + on * 1.6); g.setValueAtTime(0, t + on * 2.6); }
    this.beepNext = t + every;
  }

  slowWail() {
    const ctx = this.ctx, t = ctx.currentTime, dur = 6.5;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), env = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'triangle';
    for (const [osc, k] of [[o, 1], [o2, 1.004]]) {
      osc.frequency.setValueAtTime(190 * k, t);
      osc.frequency.linearRampToValueAtTime(430 * k, t + 2.6);
      osc.frequency.setValueAtTime(430 * k, t + 3.4);
      osc.frequency.linearRampToValueAtTime(170 * k, t + dur);
    }
    f.type = 'lowpass'; f.frequency.value = 900;
    env.gain.setValueAtTime(.0001, t);
    env.gain.linearRampToValueAtTime(1, t + 1.6);
    env.gain.setValueAtTime(1, t + 3.6);
    env.gain.linearRampToValueAtTime(.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(env); env.connect(this.slowGain);
    o.start(t); o2.start(t);
    o.stop(t + dur + .1); o2.stop(t + dur + .1);
  }

  siren(x, z) {
    const ctx = this.ctx, s = this.spatial(x, 30, z, 200);
    const t = ctx.currentTime, dur = 5 + rand() * 4;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    const lf = ctx.createOscillator();
    lf.frequency.value = .28;
    const lg = ctx.createGain();
    lg.gain.value = 200;
    lf.connect(lg); lg.connect(o.frequency);
    o.frequency.value = 620;
    const g = this.out(s.gain * .1, s.pan, .9);
    const env = ctx.createGain();
    env.gain.setValueAtTime(.0001, t);
    env.gain.linearRampToValueAtTime(1, t + 1.2);
    env.gain.linearRampToValueAtTime(.0001, t + dur);
    o.connect(env); env.connect(g);
    o.start(t); lf.start(t);
    o.stop(t + dur); lf.stop(t + dur);
  }

  // Everything goes quiet and far away as you drop off.
  muffle(on) {
    if (!this.ctx || !this.muffleF || this.muffled === on) return;
    this.muffled = on;
    const t = this.ctx.currentTime;
    this.muffleF.frequency.cancelScheduledValues(t);
    this.muffleF.frequency.setTargetAtTime(on ? 480 : 22000, t, on ? .12 : .2);
    this.muffleG.gain.cancelScheduledValues(t);
    this.muffleG.gain.setTargetAtTime(on ? .32 : 1, t, on ? .12 : .2);
  }

  duck(on) {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.volume * (on ? .12 : 1), this.ctx.currentTime, on ? .35 : .6);
  }

  // camp is whichever camp's siren you can hear, or null. The horns carry the distance, so this only says which siren is going.
  // Leaving the game cuts it straight off; a siren winding down on its own takes its time.
  // How loud the stations' music is on your radio, and out of the nearest speaker in the world (and from which side).
  setStation(radio, world, pan) {
    if (this.station) this.station.set(radio, world, pan);
  }

  // Nobody is setting it while the game is stopped: your radio off, and with `all` (the title, a loading screen) everything.
  stationOff(all) { if (this.station) this.station.off(all); }

  setAlarm(camp, level = 1, cut = false) {
    if (!this.ctx || !this.alarmGain) return;
    const evac = !!camp && level === 2;
    const g = camp && level === 1 ? .55 : 0, e = evac ? .8 : 0, w = camp && level === 0 ? .5 : 0;
    if (camp) {
      if (this.ctx.currentTime >= (this.hornNext || 0)) { this.hornNext = this.ctx.currentTime + .12; this.aimSirens(camp); }
      this.tickBeep(level);
    } else if (this.beepOut) this.beepOut.gain.setTargetAtTime(0, this.ctx.currentTime, .2);
    if (Math.abs(w - (this.slowWant ?? -1)) >= .004) {
      this.slowWant = w;
      this.slowGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.slowGain.gain.setTargetAtTime(w, this.ctx.currentTime, cut ? .08 : w ? .2 : .6);
    }
    if (w > 0) {
      if (this.ctx.currentTime >= (this.slowNext || 0)) { this.slowWail(); this.slowNext = this.ctx.currentTime + 18; }
    } else this.slowNext = 0;
    // Only when it actually changes: queueing a ramp every frame is how you lose a sound to its own schedule.
    if (Math.abs(g - (this.alarmWant ?? -1)) >= .004) {
      this.alarmWant = g;
      this.alarmGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.alarmGain.gain.setTargetAtTime(g, this.ctx.currentTime, cut ? .08 : g ? .5 : evac ? .25 : 1.4);
    }
    if (Math.abs(e - (this.evacWant ?? -1)) >= .004) {
      this.evacWant = e;
      this.evacGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.evacGain.gain.setTargetAtTime(e, this.ctx.currentTime, cut ? .08 : e ? .4 : 2.2);
    }
  }

  thunder(delay) {
    if (!this.ctx) return;
    setTimeout(() => {
      if (!this.ctx) return;
      const k = Math.max(.25, 1 - delay / 5);
      const dest = this.out(k * .9, (rand() - .5) * 1.4, .9);
      // A recording of it if there is one: further off, quieter and duller.
      const tb = this.samples && this.samples.thunder;
      if (tb) { const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600 + k * 9000; lp.connect(dest); this.play(tb[Math.floor(rand() * tb.length)], lp, .9 + rand() * .15); return; }
      this.noiseBurst(dest, 2.6 + rand() * 2, 'lowpass', 220 + k * 500, 36, .4, 1.2, .03 + delay * .03);
      this.tone(dest, 2.6, 'sine', 60, 22, .8);
      for (let i = 0; i < 4; i++) setTimeout(() => { if (this.ctx) this.noiseBurst(dest, 1.1, 'lowpass', 150, 40, .4, .7, .1); }, 250 + rand() * 1800);
    }, delay * 1000);
  }

  tick(dt, st) {
    if (!this.ctx) return;
    const { nearZombies = 0, night = 0, height = 0, rain = 0, roof = 0, wind = .2, gust = .5, voices = 0, fireDist = 999, indoorsCamp = false, insects = 1 } = st;
    const t = this.ctx.currentTime;
    const near = Math.pow(Math.min(nearZombies, 900) / 900, .55);
    // Wind fills the empty city. It drops away when anything else is going on.
    const busy = Math.min(1, near * 1.2 + voices * .03);
    const out = 1 - roof * .7;
    const windLevel = .79 * (.4 + .6 * Math.min(1, rain / .14));
    this.windGain.gain.setTargetAtTime((.08 + wind * .22 + Math.min(.18, height / 380)) * windLevel * out * (1 - busy * .35), t, 1.2);
    this.windFilter.frequency.setTargetAtTime(240 + wind * 620, t, 1.5);
    this.whistleGain.gain.setTargetAtTime(Math.max(0, wind - .25) * .085 * windLevel * out * (1 + rain * 1.4) * (.4 + .6 * Math.sin(t * .23) ** 2), t, 1);
    // In the rain the wind comes with it, rising and falling in gusts. It is weather, so being busy does not drown it out much; a roof does, a little.
    const swell = Math.max(0, gust) * (.75 + .25 * Math.sin(t * .9) * Math.sin(t * .37 + 1));
    this.stormGain.gain.setTargetAtTime(.79 * Math.min(1, rain * 1.3) * (.08 + .2 * swell) * (1 - roof * .5) * (1 - busy * .2), t, .9);
    this.stormFilter.frequency.setTargetAtTime(260 + 820 * swell * Math.min(1, rain * 1.2), t, 1.1);
    this.whistleFilter.frequency.setTargetAtTime(620 + 340 * Math.sin(t * .17), t, 1);
    // Rain, muffled by a roof.
    this.rainGain.gain.setTargetAtTime(Math.min(.32, rain * .32) * (1 - roof * .45), t, 1);
    this.rainFilter.frequency.setTargetAtTime(roof > .5 ? 1500 : 7500, t, .8);
    // Crickets at night, out in the quiet, far from camps and crowds.
    this.insectGain.gain.setTargetAtTime(night * (1 - rain) * out * (1 - busy) * .34 * insects, t, 2);
    this.fireGain.gain.setTargetAtTime(fireDist < 40 ? .28 * (1 - fireDist / 40) : 0, t, .6);
    // Only a real crowd makes a murmur: a few people talking is just them.
    this.murmurGain.gain.setTargetAtTime(Math.min(.065, Math.max(0, voices - 10) * .0014) * (this.recordedVoices ? .6 : 1) * (1 - roof * .3) * (1 - near * .6), t, 1.5);

    // Out here, not much. Now and then, something a long way off.
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = indoorsCamp ? 30 + rand() * 50 : 18 + rand() * 46;
      this.distantEvent(night);
    }
  }

  distantEvent(night) {
    const a = rand() * 6.28, d = 260 + rand() * 500;
    const l = this.listener;
    const x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d;
    const r = rand();
    if (r < .22) {
      const shots = 1 + Math.floor(rand() * 4);
      const kind = ['rifle', 'pistol', 'shotgun'][Math.floor(rand() * 3)];
      for (let i = 0; i < shots; i++) setTimeout(() => this.gun(kind, x, 20, z, true), i * (90 + rand() * 420));
    } else if (r < .3) {
      this.siren(x, z);
    } else if (r < .36) {
      this.explosion(x, 20, z, .7);
    } else if (r < .62) {
      // Metal working in the wind: a sign, a fire escape, a door nobody will shut.
      const s = this.spatial(x * .3 + l.x * .7, 30, z * .3 + l.z * .7, 90);
      const o = this.out(s.gain * .24, s.pan, .85);
      this.tone(o, 1.2 + rand(), 'sawtooth', 140 + rand() * 130, 85 + rand() * 60, .1);
      this.noiseBurst(o, .3, 'bandpass', 500, 300, 6, .12);
    } else if (r < .82 && !night) {
      // Crows. They are doing very well.
      const s = this.spatial(x * .25 + l.x * .75, 40, z * .25 + l.z * .75, 100);
      const n = 2 + Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) setTimeout(() => { if (this.ctx) this.tone(this.out(s.gain * .22, s.pan, .6), .17, 'sawtooth', 780 + rand() * 180, 430, .22); }, i * (240 + rand() * 180));
    } else {
      // A long way away, a dog that has not given up yet.
      const s = this.spatial(x, 20, z, 200);
      const n = 2 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i++) setTimeout(() => { if (this.ctx) this.tone(this.out(s.gain * .34, s.pan, .9), .12, 'sawtooth', 500, 250, .28); }, i * (280 + rand() * 120));
    }
  }
}
