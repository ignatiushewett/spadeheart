// Nearby activity is budgeted separately from combat, speech and the player's steps.
// Long sounds continue to pan as the listener turns. No emitters are needed off screen
// beyond earshot, even in camps with hundreds of people.
import { CampVoices } from './campvoices.js';

// Close-up levels relative to the approval page, including the quieter coin preview.
const db = value => 10 ** (value / 20);
export const volume = { guitar: db(11), hammer: db(8), saw: db(7), wrench: db(7), coin: .72 * .11 * db(13), cricket: 1, cicada: 1, gate_whistle: 1, talk: db(5), talk2: db(5) };
// How far each carries, in blocks: about where it is half as loud, and where it has died away altogether. Nothing starts further off
// than that, and it fades out over the last stretch, so walking up to a camp you hear it come up rather than cut in.
export const carry = { guitar: [50, 160], hammer: [50, 150], saw: [50, 150], wrench: [36, 110], coin: [22, 50], cricket: [12, 0], cicada: [12, 0],
  gate_whistle: [40, 0], voice: [16, 50], talk: [24, 60], talk2: [24, 60] };
// The extra conversations in a bar or a hall: nearer to you, several at once, so each is a little quieter.
for (const slot of ['talk3', 'talk4', 'talk5']) { volume[slot] = db(3); carry[slot] = [16, 44]; }
// What is said over people's heads.
for (const slot of ['bark', 'bark2']) { volume[slot] = db(5); carry[slot] = [16, 48]; }
const FURTHEST = 160;
const jitter = (min, extra) => min + Math.random() * extra;
const calm = n => !n.dead && !n.flee && !n.alarmed && !n.threat && !n.fighting;
export const playingGuitar = n => n.state === 5 && n.arrived && n.task?.strum && calm(n) &&
  !n.inConvo && !(n.speakT > 0) && !(n.busyT > 0) && !(n.aim > 0);

export class CampAudio {
  constructor(audio) {
    this.audio = audio;
    this.live = new Set();
    this.next = {};
    this.last = {};
    this.sessions = new Map();
    this.scan = this.search = 0;
    this.voices = new CampVoices(this);
  }

  stop(v) {
    const t = this.audio.ctx.currentTime;
    v.level.gain.setTargetAtTime(0, t, .045);
    v.source.stop(t + .2);
    this.live.delete(v);
  }

  clear() {
    this.voices.clear();
    for (const v of this.live) this.stop(v);
    this.sessions.clear();
    this.next = {};
    this.scan = this.search = this.spokenTo = 0;
  }

  // How loud something is from where you are standing, and to which side.
  hear(at, height, [half, end]) {
    const s = this.audio.spatial(at.x, at.y + height, at.z, half);
    if (end) s.gain *= Math.max(0, Math.min(1, (end - s.dist) / (end * .4)));
    return s;
  }

  aim(v, t) {
    const s = this.hear(v.at, v.height, v.carry);
    // Somebody is speaking to you: the rest of the camp drops back until they have finished.
    const under = this.spokenTo > t && v.slot !== 'voice' ? .35 : 1;
    v.level.gain.setTargetAtTime(v.volume * s.gain * under, t, .045);
    v.pan.pan.setTargetAtTime(s.pan, t, .04);
  }

  emit(slot, key, at, height, delay, rate = 1, boost = 1) {
    const a = this.audio, ctx = a.ctx, t = ctx.currentTime;
    const clips = a.samples?.[key];
    if (!clips?.length || this.next[slot] > t) return false;
    let i = Math.floor(Math.random() * clips.length);
    if (i === this.last[key]) i = (i + 1) % clips.length;
    this.last[key] = i;
    // Start at the listener's actual gain so a short coin or ratchet attack isn't lost.
    const v = { slot, at, height, carry: carry[key] || carry[slot], volume: (volume[key] ?? volume[slot] ?? 1) * boost, level: ctx.createGain(), pan: ctx.createStereoPanner() };
    const here = this.hear(at, height, v.carry);
    v.level.gain.value = v.volume * here.gain;
    v.pan.pan.value = here.pan;
    v.level.connect(v.pan); v.pan.connect((/^(voice|talk2?)$/.test(slot) ? a.talk : a.fx) || a.master);
    v.source = a.play(clips[i], v.level, rate);
    this.live.add(v);
    v.source.onended = () => { this.live.delete(v); v.level.disconnect(); v.pan.disconnect(); };
    this.next[slot] = t + clips[i].duration / rate + delay;
    return true;
  }

  // Keep a run of strokes at one bench, even if another worker comes closer.
  workSession(slot, key, n, height, t) {
    if (this.next[slot] > t || this.sessions.has(slot)) return;
    if (this.emit(slot, key, n, height, jitter(.35, .65))) {
      this.sessions.set(slot, { key, n, height, task: n.task, station: n.mechAt,
        repeats: Math.random() < .5 ? 1 : 2 });
      if (slot === 'tools') this.lastTool = key;
    }
  }

  update(g, night) {
    if (!this.audio.ctx) return;
    const t = this.audio.ctx.currentTime;
    if (this.scan > t) return;
    this.scan = t + .09;
    const P = g.player, rain = g.weather.rain, people = g.npcs.list;
    const voices = this.voices, talk = g.settings?.voices !== false;
    if (talk !== this.audio.recordedVoices) { this.audio.recordedVoices = talk; if (!talk) voices.clear(); }
    if (talk && voices.due) voices.load();
    if (talk && P.alive) { voices.trade(g, t); voices.talk(g, t, calm); }
    for (const [slot, job] of this.sessions) {
      const { n, key, height } = job;
      const working = slot === 'tools' ? n.state === 6 && n.task === job.task && n.task?.kind === 'work'
        : n.state === 6.5 && n.mechAt === job.station;
      if (!working || !calm(n) || !people.includes(n) || !P.alive) {
        this.sessions.delete(slot);
        this.next[slot] = t + 1.5;
      } else if (!job.repeats) {
        if (t >= job.end) this.sessions.delete(slot);
      } else if (this.next[slot] <= t) {
        const last = job.repeats === 1;
        const pause = last ? jitter(9, 10) : jitter(.35, .65);
        if (this.emit(slot, key, n, height, pause, jitter(.96, .08))) {
          job.repeats--;
          if (last) job.end = this.next[slot] - pause;
        }
      }
    }
    for (const v of this.live) {
      const n = v.at;
      if (n.dead || (v.slot === 'guitar' && (!playingGuitar(n) || !people.includes(n))) ||
          ((v.slot === 'tools' || v.slot === 'mechanic') && !this.sessions.has(v.slot))) {
        this.stop(v);
        if (v.slot === 'guitar') this.next.guitar = t + 1.5;
      }
      else this.aim(v, t);
    }
    if (this.search > t || !P.alive) return;
    this.search = t + .4;
    if (talk) voices.look(g, t, calm);
    const pool = {};
    for (const n of people) {
      if (n.state === 7 || !(n.camp >= 0) || !calm(n) || n.kind === 'raider') continue;
      const d = (n.x - P.x) ** 2 + (n.z - P.z) ** 2 + (n.y - P.y) ** 2;
      if (d > FURTHEST ** 2) continue;
      let slot;
      if (playingGuitar(n)) slot = 'guitar';
      else if (n.mech && n.state === 6.5 && d < carry.wrench[1] ** 2) slot = 'mechanic';
      else if (n.state === 6 && n.task?.kind === 'work' && d < carry.hammer[1] ** 2) slot = 'work';
      else if (n.kind === 'vendor' && !n.mech && d < carry.coin[1] ** 2) slot = 'vendor';
      if (slot && (!pool[slot] || pool[slot].d > d)) pool[slot] = { n, d };
    }
    const { guitar, mechanic, work, vendor } = pool;
    if (guitar) this.emit('guitar', 'guitar', guitar.n, 1.3, jitter(4, 6));
    if (vendor) {
      this.next.market ??= t + jitter(.25, .65);
      this.emit('market', 'coin', vendor.n, 1.6, jitter(4, 6));
    }
    if (mechanic) {
      this.next.mechanic ??= t + jitter(1, 1);
      this.workSession('mechanic', 'wrench', mechanic.n, 1, t);
    }
    if (work) {
      this.next.tools ??= t + jitter(1.8, 1);
      const tool = this.lastTool === 'hammer' ? 'saw' : 'hammer';
      this.workSession('tools', tool, work.n, 1.3, t);
    }
    if (!(this.next.insects > t) && rain < .45 && !P.roofed && !P.swim) {
      // Fix the insect to a patch of ground for the whole phrase.
      const theta = Math.random() * Math.PI * 2, r = jitter(7, 10);
      const x = P.x + Math.cos(theta) * r, z = P.z + Math.sin(theta) * r;
      const y = g.world.terrainTop(Math.floor(x), Math.floor(z));
      if (Math.abs(y - P.y) < 5 && !(g.rainMap?.at(x, z) > y + 2))
        this.emit('insects', night > .4 ? 'cricket' : 'cicada', { x, y, z }, .4, jitter(5, 12));
    }
  }
}
