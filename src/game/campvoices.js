// Recorded voices in the settlements, on trial. Settings > Sound > Recorded voices turns all of it off and puts the chatter back to
// the level it was at. To take it out for good: delete this file, voicelines.js and sounds/sfx/voice/, and what mentions `voices` in
// campaudio.js, audio.js, ui.js, main.js and index.html.
//
// Most of it is background, real conversation (voicelines.js): there are always people talking a little way off, never right beside you.
// What they say is neither here nor there, but somebody always answers. Up close it is a hello as you walk up, a line
// when you start talking to someone, and a vendor's at the stall.
import { lookOf } from './people.js';
import { SAYS, ASKS, ANSWERS } from './voicelines.js';

// What there is, for a man and for a woman.
const SAID = {
  hello: { m: ['hey_quick', 'hey_low'], f: ['hello_level', 'oh_hi', 'hello_laughing', 'hello_soft'] },
  morning: { m: [], f: ['good_morning'] },
  serve: { m: ['what_can_i_do'], f: [] },
  thanks: { m: ['thanks_so_much'], f: [] },
  // Two people talking, so it can come from anybody.
  pair: { m: ['counter', 'disagreement'], f: ['counter', 'disagreement'] },
  more: { m: [], f: ['second_thoughts', 'see_you_soon'] },
  reply: { m: ['pretty_great', 'yeah_okay_good', 'yeah_thats_good', 'maybe', 'huh', 'what'], f: ['mm_hm', 'um', 'hmm', 'thinking', 'aha'] },
};
// Shown over their head when it is said to you.
const WORDS = {
  hey_quick: 'Hey.', hey_low: 'Hey.', hello_level: 'Hello.', oh_hi: 'Oh, hi.', hello_laughing: 'Hello!', hello_soft: 'Hello.',
  good_morning: 'Good morning.', what_can_i_do: 'What can I do for you?',
};
export const CLIPS = [...new Set(Object.values(SAID).flatMap((s) => [...s.m, ...s.f]))];
// The background talk, for a man and for a woman: what starts a conversation or carries it on, and what does for an answer.
const said = (sex, lines, kinds) => [...lines.filter((name) => name[0] === sex), ...kinds.flatMap((kind) => SAID[kind][sex])];
const OPEN = {}, REPLY = {};
for (const sex of ['m', 'f']) { OPEN[sex] = said(sex, [...SAYS, ...ASKS], ['hello', 'morning', 'pair', 'more']); REPLY[sex] = said(sex, ANSWERS, ['reply']); }
const FILES = [...CLIPS.map((name) => [name, `${name}.wav`]), ...[...SAYS, ...ASKS, ...ANSWERS].map((name) => [name, `talk/${name}.mp3`])];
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
    this.shop = null;
    this.lately = [];
    this.chats = {};
  }

  // The conversation was recorded at 16 kHz, so it is kept at that: a third of the memory. The rest are as they come.
  async load() {
    this.loading = true;
    const a = this.camp.audio, low = typeof OfflineAudioContext === 'undefined' ? a.ctx : new OfflineAudioContext(1, 1, 16000), queue = [...FILES];
    const one = async () => {
      for (let f; (f = queue.shift());) {
        try {
          const r = await fetch(`sounds/sfx/voice/${f[1]}`);
          if (r.ok) (a.samples ||= {})[`voice_${f[0]}`] = [await (f[1].endsWith('.mp3') ? low : a.ctx).decodeAudioData(await r.arrayBuffer())];
        } catch (e) { console.warn('voice', f[0], e); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
  }

  // Paused, or switched off.
  clear() { this.chats = {}; }

  about(n) {
    let p = this.people.get(n);
    if (!p) this.people.set(n, p = { rate: between(.96, 1.04), near: -99, greeted: -999, until: 0 });
    return p;
  }

  // Busy saying it. Only residents count down the timer that has them talk with their hands; on anyone else it would never run out.
  speaking(n, t, seconds) {
    this.about(n).until = t + seconds;
    if (n.kind === 'resident') n.speakT = Math.max(n.speakT || 0, seconds);
    if (n.barkT !== undefined) n.barkT = Math.max(n.barkT, seconds + 4);
  }

  // One of them says one of these, if there is one for their voice. True if it played.
  say(g, n, kind, gap, show = true) {
    if (n.female === undefined) lookOf(n);
    const name = pick(SAID[kind][n.female ? 'f' : 'm']);
    if (!name || !this.camp.emit('voice', `voice_${name}`, n, 1.9, gap, this.about(n).rate)) return false;
    this.speaking(n, this.camp.audio.ctx.currentTime, 1.6);
    if (show && WORDS[name]) g.ui.floatSay(n, WORDS[name], 1.4, true);
    return true;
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
    // Whatever they were saying to somebody else stops, and so does any hello.
    for (const v of camp.live) if (v.slot === 'voice' || (v.at === n && SLOTS.includes(v.slot))) camp.stop(v);
    for (const slot of SLOTS) if (this.chats[slot]?.pair.includes(n)) { this.chats[slot] = null; camp.next[slot] = t + between(.8, 4); }
    camp.next.voice = 0;
    // They are right in front of you: well over the talk across the yard, as far as the recording can go without breaking up.
    let peak = .4;
    for (const x of samples[key][0].getChannelData?.(0) || []) if (x > peak) peak = x; else if (-x > peak) peak = -x;
    if (!camp.emit('voice', key, n, 1.9, between(14, 30), rate, Math.min(2.8, 1.25 / peak))) return 0;
    this.lately.push(name);
    if (this.lately.length > 60) this.lately.shift();
    const seconds = samples[key][0].duration / rate;
    camp.spokenTo = t + seconds;
    for (const v of camp.live) camp.aim(v, t);
    this.speaking(n, t, seconds);
    this.about(n).greeted = t;   // said their piece: no hello or sales talk straight after
    return seconds;
  }

  // Over a stall: what they say as you step up to trade, and when you go having bought or sold something.
  trade(g, t) {
    const P = g.player;
    const shop = g.ui.modal === 'trade' ? g.ui.tradeNpc : null;
    if (shop !== this.shop) {
      const was = this.shop;
      this.shop = shop;
      // Asked for, so it does not wait its turn.
      this.camp.next.voice = Math.min(this.camp.next.voice || 0, t);
      if (shop) { this.money = P.scrip; if (t - this.about(shop).greeted > 60) this.say(g, shop, 'serve', between(10, 20), false); }
      else if (was && !was.dead && this.money !== P.scrip) this.say(g, was, 'thanks', between(14, 30), false);
    }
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

  // A couple of times a second: who is about, who sees you coming.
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
    let greeter = null, best = 8;
    for (const n of npcs.list) {
      if (n.kid || n.state === 7 || !(n.camp >= 0) || n.kind === 'raider' || !idle(n)) continue;
      const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      if (d > TO || Math.abs(P.y - n.y) > 8 || trouble(n.camp) || unwelcome(n.camp)) continue;
      const free = !n.inConvo && !(n.kind === 'resident' && n.speakT > 0) && this.about(n).until < t && n !== g.ui.dlgNpc && n !== g.ui.tradeNpc;
      if (d < 8) {
        // Somebody you have just come up to, looking your way. They say it once, not every time you pass.
        const me = this.about(n), fresh = t - me.near > 20;
        me.near = t;
        if (free && fresh && d < best && t - me.greeted > 240 && Math.sin(n.yaw) * dx + Math.cos(n.yaw) * dz > 0) { greeter = n; best = d; }
      } else if (free && d > FROM) about.push(n);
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
    if (g.ui.modal || this.camp.next.voice > t) return;
    if (greeter && Math.random() < .4) {
      this.about(greeter).greeted = t;
      const serves = greeter.kind === 'vendor' || greeter.kind === 'clerk', morning = g.tod > 5 / 24 && g.tod < 11 / 24;
      if ((serves && this.say(g, greeter, 'serve', between(14, 30))) || (morning && Math.random() < .5 && this.say(g, greeter, 'morning', between(14, 30)))) return;
      if (this.say(g, greeter, 'hello', between(14, 30))) return;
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
  // Nobody says hello in the middle of a conversation.
  line(n, c) {
    const sex = n.female ? 'f' : 'm', me = c.turn % 2, from = me || (c.turn && Math.random() < .4) ? REPLY[sex] : OPEN[sex];
    const all = c.turn ? from.filter((k) => !SAID.hello[sex].includes(k) && !SAID.morning[sex].includes(k)) : from;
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
