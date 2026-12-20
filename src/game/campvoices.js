// Recorded voices in the settlements, on trial. Settings > Sound > Recorded voices turns all of it off and puts the chatter back to
// the level it was at. To take it out for good: delete this file, voicelines.js and sounds/sfx/voice/, and what mentions `voices` in
// campaudio.js, audio.js, ui.js, main.js and index.html.
//
// Most of it is background, real conversation (voicelines.js): there are always people talking a little way off, never right beside you.
// What they say is neither here nor there, but somebody always answers. And whoever you
// start talking to says a line of it to you.
import { lookOf } from './people.js';
import { SAYS, ASKS, ANSWERS } from './voicelines.js';

// For a man and for a woman: what starts a conversation or carries it on, and what does for an answer.
const OPEN = {}, REPLY = {};
for (const sex of ['m', 'f']) { OPEN[sex] = [...SAYS, ...ASKS].filter((k) => k[0] === sex); REPLY[sex] = ANSWERS.filter((k) => k[0] === sex); }
const speaker = (name) => (/^[mf]\d+_/.exec(name) || [''])[0];
// How far off the background talk is, in blocks, and how many pairs can be at it at once.
const FROM = 10, TO = 36, CLOSE = 6, MOUTHS = ['talk', 'talk2'];
// In a bar or a hall there are more of them, nearer to you, all talking over one another.
const ROOM_FROM = 4, ROOM_CLOSE = 2.5, ROOM = ['talk3', 'talk4', 'talk5', 'talk6'], SLOTS = [...MOUTHS, ...ROOM];
const within = (r, p, out = 0) => p.x > r.x0 - out && p.x < r.x1 + 1 + out && p.z > r.z0 - out && p.z < r.z1 + 1 + out;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export class CampVoices {
  constructor(camp) {
    this.camp = camp;
    this.people = new WeakMap();
    this.rooms = new WeakMap();
    this.lately = [];
    this.chats = {};
  }

  // The conversation was recorded at 16 kHz, so it is kept at that: a third of the memory.
  async load() {
    this.loading = true;
    const a = this.camp.audio, low = typeof OfflineAudioContext === 'undefined' ? a.ctx : new OfflineAudioContext(1, 1, 16000), queue = [...SAYS, ...ASKS, ...ANSWERS];
    const one = async () => {
      for (let name; (name = queue.shift());) {
        try {
          const r = await fetch(`sounds/sfx/voice/talk/${name}.mp3`);
          if (r.ok) (a.samples ||= {})[`voice_${name}`] = [await low.decodeAudioData(await r.arrayBuffer())];
        } catch (e) { console.warn('voice', name, e); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
  }

  // Paused, or switched off.
  clear() { this.chats = {}; }

  about(n) {
    let p = this.people.get(n);
    if (!p) this.people.set(n, p = { rate: between(.96, 1.04), until: 0 });
    return p;
  }

  // Busy saying it. Only residents count down the timer that has them talk with their hands; on anyone else it would never run out.
  speaking(n, t, seconds) {
    this.about(n).until = t + seconds;
    if (n.kind === 'resident') n.speakT = Math.max(n.speakT || 0, seconds);
    if (n.barkT !== undefined) n.barkT = Math.max(n.barkT, seconds + 4);
  }

  // You have just started talking to them: one line, any line, and only as you start. Gives how many seconds it lasts, or 0 for nothing.
  answer(g, n) {
    const camp = this.camp, ctx = camp.audio.ctx;
    if (!ctx || g.settings?.voices === false || n.kid || n.x === undefined) return 0;
    if (n.female === undefined) lookOf(n);
    const t = ctx.currentTime, sex = n.female ? 'f' : 'm', samples = camp.audio.samples || {};
    // Not the very short ones: an "oh, okay" is gone before you have noticed it.
    const all = [...OPEN[sex], ...REPLY[sex]].filter((k) => samples[`voice_${k}`]?.[0].duration >= 1), fresh = all.filter((k) => !this.lately.includes(k));
    const name = pick(fresh.length ? fresh : all), key = `voice_${name}`, rate = this.about(n).rate;
    if (!samples[key]) return 0;
    // Whatever they were saying to somebody else stops.
    for (const v of camp.live) if (v.slot === 'voice' || (v.at === n && SLOTS.includes(v.slot))) camp.stop(v);
    for (const slot of SLOTS) if (this.chats[slot]?.pair.includes(n)) { this.chats[slot] = null; camp.next[slot] = t + between(.8, 4); }
    camp.next.voice = 0;
    // They are right in front of you: well over the talk across the yard, as far as the recording can go without breaking up.
    let peak = .4;
    for (const x of samples[key][0].getChannelData?.(0) || []) if (x > peak) peak = x; else if (-x > peak) peak = -x;
    if (!camp.emit('voice', key, n, 1.9, 0, rate, Math.min(2.8, 1.25 / peak))) return 0;
    this.lately.push(name);
    if (this.lately.length > 60) this.lately.shift();
    const seconds = samples[key][0].duration / rate;
    camp.spokenTo = t + seconds;
    for (const v of camp.live) camp.aim(v, t);
    this.speaking(n, t, seconds);
    return seconds;
  }

  // The bar or the hall you are in, or just outside of.
  room(g) {
    for (const c of g.layout.camps) {
      let rooms = this.rooms.get(c);
      if (!rooms) {
        rooms = c.hall ? [c.hall] : [];
        const at = c.bar?.pois;
        if (at?.length) rooms.push({ x0: Math.min(...at.map((p) => p.x)) - 1, x1: Math.max(...at.map((p) => p.x)), z0: Math.min(...at.map((p) => p.z)) - 1, z1: Math.max(...at.map((p) => p.z)) });
        this.rooms.set(c, rooms);
      }
      const here = rooms.find((r) => within(r, g.player, 4));
      if (here) return here;
    }
    return null;
  }

  // A couple of times a second: who is about, and who of them gets talking.
  look(g, t, idle) {
    const P = g.player, npcs = g.npcs;
    const uneasy = new Map(), cold = new Map();
    const trouble = (id) => {
      if (!uneasy.has(id)) { const s = g.campSim.state[id]; uneasy.set(id, !s || s.status !== 'holding' || !!s.evac || npcs.campPanic(g.layout.camps[id]) >= .5); }
      return uneasy.get(id);
    };
    // Nobody is friendly to someone they would rather shoot.
    const unwelcome = (id) => {
      if (!cold.has(id)) cold.set(id, npcs.banned(id) || npcs.hostileCamp(id));
      return cold.get(id);
    };
    const about = [], inside = [], room = this.room(g);
    for (const n of npcs.list) {
      if (n.kid || n.state === 7 || !(n.camp >= 0) || n.kind === 'raider' || !idle(n)) continue;
      const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      if (d > TO || Math.abs(P.y - n.y) > 8 || trouble(n.camp) || unwelcome(n.camp)) continue;
      const free = !n.inConvo && !(n.kind === 'resident' && n.speakT > 0) && this.about(n).until < t && n !== g.ui.dlgNpc && n !== g.ui.tradeNpc;
      if (free && d > FROM) about.push(n);
      if (free && room && d > ROOM_FROM && within(room, n)) inside.push(n);
    }
    for (const slot of SLOTS) {
      const c = this.chats[slot];
      if (c) { if (trouble(c.pair[0].camp)) this.chats[slot] = null; continue; }
      if (this.camp.next[slot] > t) continue;
      const chat = room && this.pair(inside, t);
      if (chat) chat.close = ROOM_CLOSE;
      this.chats[slot] = chat || (ROOM.includes(slot) ? null : this.pair(about, t));
    }
  }

  // Two people standing or sitting near each other: nobody is heard talking to the air.
  pair(about, t) {
    const taken = new Set(Object.values(this.chats).flatMap((c) => (c ? c.pair : [])));
    for (let i = 0; i < 12 && about.length > 1; i++) {
      const a = pick(about), b = pick(about.filter((m) => m !== a && m.camp === a.camp && Math.hypot(m.x - a.x, m.z - a.z) < 6 && Math.abs(m.y - a.y) < 2));
      if (b && !taken.has(a) && !taken.has(b)) return { pair: [a, b], turn: 0, turns: 2 + Math.floor(Math.random() * 5), at: t, who: ['', ''] };
    }
    return null;
  }

  // What they say on their turn: something nobody has said for a good while, and in the same voice as the last thing they said if it can be.
  line(n, c) {
    const sex = n.female ? 'f' : 'm', me = c.turn % 2, all = me || (c.turn && Math.random() < .4) ? REPLY[sex] : OPEN[sex];
    const fresh = all.filter((k) => !this.lately.includes(k) && (!speaker(k) || speaker(k) !== c.who[1 - me]));
    const mine = c.who[me] ? fresh.filter((k) => speaker(k) === c.who[me]) : [];
    const name = pick(mine.length ? mine : fresh.length ? fresh : all);
    c.who[me] = speaker(name);
    this.lately.push(name);
    if (this.lately.length > 60) this.lately.shift();
    return name;
  }

  // Turn and turn about, ten times a second.
  talk(g, t, idle) {
    const P = g.player;
    for (const slot of SLOTS) {
      const c = this.chats[slot];
      if (!c || t < c.at) continue;
      const n = c.pair[c.turn % 2], other = c.pair[1 - c.turn % 2];
      // An answer that is owed is given, even if you have come right up to them by then.
      const over = c.turn >= c.turns || (c.turn !== 1 && Math.hypot(n.x - P.x, n.z - P.z) < (c.close || CLOSE));
      if (over || [n, other].some((m) => m.dead || m.state === 7 || m.inConvo || !idle(m)) || Math.hypot(n.x - other.x, n.z - other.z) > 9) {
        this.chats[slot] = null;
        this.camp.next[slot] = t + (c.close ? between(.1, .9) : between(.8, 4));
        continue;
      }
      if (n.female === undefined) lookOf(n);
      if (!this.camp.emit(slot, `voice_${this.line(n, c)}`, n, 1.9, 0, this.about(n).rate)) { this.chats[slot] = null; continue; }
      c.turn++;
      c.at = this.camp.next[slot] + (c.close ? between(.05, .35) : between(.15, .6));
      this.speaking(n, t, c.at - t);
      other.chatAfter = n.chatAfter = Math.max(n.chatAfter || 0, g.time + 5);   // and nobody starts them on something else meanwhile
    }
  }
}
