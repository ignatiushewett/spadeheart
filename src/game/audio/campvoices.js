// Recorded voices in the settlements, on trial. Settings > Sound > Recorded voices turns all of it off and puts the chatter back to
// the level it was at. To take it out for good: delete this file, voicelines.js and assets/sounds/sfx/voice/, and what mentions `voices` in
// campaudio.js, audio.js, ui.js, main.js and index.html.
//
// Most of it is background, real conversation (voicelines.js): there are always people talking a little way off, never right beside you.
// What they say is neither here nor there, but somebody always answers. Anyone with words over their head says a line of it as well.
// The vendors have two of their own.
import { lookOf } from '../people/people.js';
import { SAYS, ASKS, ANSWERS } from './voicelines.js';

// The recorded lines, in three parts. `on` is the world's own: people talking across the yard, in the bar and in the hall, and the words
// over their heads. `greet` is a line said straight to you as you start talking to somebody. `vendors` is the traders' own lines, over the
// counter and as you walk up. With all of it off, as it is for now, everyone talks in the usual blips and nothing recorded is even fetched.
// Each can be turned on in F4 > Sound.
export const CHATTER = { on: false, greet: false, vendors: false };

// For a man and for a woman: what starts a conversation or carries it on, and what does for an answer.
const OPEN = {}, REPLY = {};
for (const sex of ['m', 'f']) { OPEN[sex] = [...SAYS, ...ASKS].filter((k) => k[0] === sex); REPLY[sex] = ANSWERS.filter((k) => k[0] === sex); }
const speaker = (name) => (/^[mf]\d+_/.exec(name) || [''])[0];
// Over the counter: what they say as a stall opens or to call you over, and their thanks.
const MERCHANT = Array.from({ length: 10 }, (_, i) => `merchant_${i + 1}`);
const VENDOR = { serve: { m: ['what_can_i_do'], f: MERCHANT }, thanks: { m: ['thanks_so_much'], f: ['thank_you_very_much'] } };
const FILES = [...[...SAYS, ...ASKS, ...ANSWERS].map((k) => [k, `talk/${k}.mp3`]), ...['what_can_i_do.wav', 'thanks_so_much.wav', 'thank_you_very_much.mp3', ...MERCHANT.map((k) => `${k}.mp3`)].map((f) => [f.split('.')[0], f])];
const sexOf = (n) => { if (n.female === undefined) lookOf(n); return n.female ? 'f' : 'm'; };
// Whoever runs the place, and the Town Hall clerk, say only what they have to: no lines picked at random for them, to you or to anyone.
const OWN_WORDS = (n) => n.kind === 'boss' || n.kind === 'clerk';
// Said over people's heads: this many at once, how far off it is worth playing, and how many of them are heard at all (the rest are just read).
const BARKS = ['bark', 'bark2'], EARSHOT = 44, VOICED = .7;
// How far off the background talk is, in blocks, and how many pairs can be at it at once.
const FROM = 10, TO = 36, CLOSE = 6, MOUTHS = ['talk', 'talk2'];
// The pause, in seconds, before the next conversation starts and between one turn and the next: outside, and in a bar or a hall.
const GAP = [3.5, 9], TURN = [.3, .8], ROOM_GAP = [.8, 2.2], ROOM_TURN = [.1, .5];
// In a bar or a hall there are more of them, nearer to you, all talking over one another.
const ROOM_FROM = 4, ROOM_CLOSE = 2.5, ROOM = ['talk3', 'talk4', 'talk5'], SLOTS = [...MOUTHS, ...ROOM];
const within = (r, p, out = 0) => p.x > r.x0 - out && p.x < r.x1 + 1 + out && p.z > r.z0 - out && p.z < r.z1 + 1 + out;

const between = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
// How long, in seconds, before anyone says the same recorded line again, as long as there is something else left to say. When there is
// not (a full hall gets through the lot quickly), it is whichever was said longest ago, so every line is as far from its last time as it can be.
const COOLDOWN = 300;

export class CampVoices {
  constructor(camp) {
    this.camp = camp;
    this.people = new WeakMap();
    this.rooms = new WeakMap();
    this.lately = [];
    this.heardAt = new Map();
    this.shop = null;
    this.quiet = 0;
    this.chats = {};
    this.had = new Set();
  }

  // The files there are to have, as things are set now: only what is going to be heard.
  wanted() { return FILES.filter((f) => !this.had.has(f[0]) && (f[1].startsWith('talk/') ? CHATTER.on || CHATTER.greet : CHATTER.vendors)); }
  // Something to load: at the start, and again if the chatter is turned on later.
  get due() { return !this.loading && this.wanted().length > 0; }

  // The conversation was recorded at 16 kHz, so it is kept at that: a third of the memory. The vendors are as they come.
  async load() {
    this.loading = true;
    const a = this.camp.audio, low = typeof OfflineAudioContext === 'undefined' ? a.ctx : new OfflineAudioContext(1, 1, 16000), queue = this.wanted();
    for (const f of queue) this.had.add(f[0]);
    const one = async () => {
      for (let f; (f = queue.shift());) {
        try {
          const r = await fetch(`assets/sounds/sfx/voice/${f[1]}`);
          if (r.ok) (a.samples ||= {})[`voice_${f[0]}`] = [await (f[1].endsWith('.mp3') ? low : a.ctx).decodeAudioData(await r.arrayBuffer())];
        } catch (e) { console.warn('voice', f[0], e); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
    this.loading = false;
  }

  // Paused, or switched off.
  clear() { this.chats = {}; }

  about(n) {
    let p = this.people.get(n);
    if (!p) this.people.set(n, p = { rate: between(.96, 1.04), until: 0, near: -99, served: -999 });
    return p;
  }

  // Busy saying it. Only residents count down the timer that has them talk with their hands; on anyone else it would never run out.
  speaking(n, t, seconds) {
    this.about(n).until = t + seconds;
    if (n.kind === 'resident') n.speakT = Math.max(n.speakT || 0, seconds);
    if (n.barkT !== undefined) n.barkT = Math.max(n.barkT, seconds + 4);
  }

  // Any line at all for this person, of at least or at most so many seconds, that nobody has said for a while.
  any(n, min, max = 99) {
    const samples = this.camp.audio.samples || {}, sex = sexOf(n);
    const all = [...OPEN[sex], ...REPLY[sex]].filter((k) => { const b = samples[`voice_${k}`]?.[0]; return b && b.duration >= min && b.duration <= max; });
    const fresh = all.filter((k) => this.rested(k));
    return fresh.length ? pick(fresh) : all.length ? this.oldest(all) : undefined;
  }

  said(name) {
    this.lately.push(name);
    if (this.lately.length > 60) this.lately.shift();
    this.heardAt.set(name, this.camp.audio.ctx?.currentTime || 0);
  }

  // Not said by anybody for long enough to be heard again.
  rested(k) { return !this.heardAt.has(k) || (this.camp.audio.ctx?.currentTime || 0) - this.heardAt.get(k) >= COOLDOWN; }

  // Nothing rested left: whichever of them was said longest ago (or never).
  oldest(list) { return list.reduce((a, k) => ((this.heardAt.get(k) ?? -Infinity) < (this.heardAt.get(a) ?? -Infinity) ? k : a)); }

  // Whatever they were saying to somebody else stops.
  hush(n) {
    const camp = this.camp, t = camp.audio.ctx.currentTime;
    for (const v of camp.live) if (v.at === n && (SLOTS.includes(v.slot) || BARKS.includes(v.slot))) camp.stop(v);
    for (const slot of SLOTS) if (this.chats[slot]?.pair.includes(n)) { this.chats[slot] = null; camp.next[slot] = t + between(...GAP); }
  }

  // You have just started talking to them. They leave off what they were saying and, with `greet`, say one line to you: any line, and only as
  // you start. Gives how many seconds it lasts, or 0 for nothing.
  // Not the very short ones: an "oh, okay" is gone before you have noticed it.
  answer(g, n) {
    if (!this.camp.audio.ctx) return 0;
    this.hush(n);
    if (!CHATTER.greet || g.settings?.voices === false || n.kid || n.x === undefined || OWN_WORDS(n)) return 0;
    return this.tell(n, this.any(n, 1));
  }

  // Said to you, from right in front of you. Gives how many seconds it lasts, or 0 for nothing.
  tell(n, name) {
    const camp = this.camp, t = camp.audio.ctx.currentTime, key = `voice_${name}`, buf = camp.audio.samples?.[key]?.[0], rate = this.about(n).rate;
    if (!name || !buf) return 0;
    for (const v of camp.live) if (v.slot === 'voice') camp.stop(v);
    this.hush(n);
    camp.next.voice = 0;
    // Well over the talk across the yard, as far as the recording can go without breaking up.
    let peak = .4;
    for (const x of buf.getChannelData?.(0) || []) if (x > peak) peak = x; else if (-x > peak) peak = -x;
    if (!camp.emit('voice', key, n, 1.9, 0, rate, Math.min(2.8, 1.25 / peak))) return 0;
    this.said(name);
    const seconds = buf.duration / rate;
    camp.spokenTo = t + seconds;
    for (const v of camp.live) camp.aim(v, t);
    this.speaking(n, t, seconds);
    return seconds;
  }

  // Words have come up over somebody's head: any line, in place of the blips. True if that is how they are heard (nothing, if they are
  // saying something already or enough others are), false for the blips.
  bark(g, n) {
    const camp = this.camp, ctx = camp.audio.ctx;
    if (!CHATTER.on || !ctx || g.settings?.voices === false || n.kid || n.self || n.x === undefined || OWN_WORDS(n)) return false;
    const t = ctx.currentTime, P = g.player, slot = BARKS.find((s) => !(camp.next[s] > t));
    if (!slot || this.about(n).until > t || Math.hypot(n.x - P.x, n.z - P.z) > EARSHOT || Math.random() > VOICED) return true;
    const name = this.any(n, .5, 3), rate = this.about(n).rate;
    if (name && camp.emit(slot, `voice_${name}`, n, 1.9, 0, rate)) { this.said(name); this.about(n).until = t + camp.audio.samples[`voice_${name}`][0].duration / rate; }
    return true;
  }

  // At a stall: what they say as it opens, and when you go having bought or sold something.
  trade(g, t) {
    const P = g.player, shop = g.ui.modal === 'trade' ? g.ui.tradeNpc : null, was = this.shop;
    if (shop === was) return;
    this.shop = shop;
    if (shop) { this.money = P.scrip; this.serve(shop, t, 60); }
    else if (CHATTER.vendors && !was.dead && this.money !== P.scrip) this.tell(was, pick(VENDOR.thanks[sexOf(was)]));
  }

  serve(n, t, gap) {
    if (!CHATTER.vendors) return false;
    const me = this.about(n);
    if (t - me.served < gap || !this.tell(n, pick(VENDOR.serve[sexOf(n)]))) return false;
    me.served = t;
    return true;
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

  // A couple of times a second: who is about, who of them gets talking, and which vendor sees you coming.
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
    let vendor = null;
    for (const n of npcs.list) {
      if (n.kid || n.state === 7 || !(n.camp >= 0) || n.kind === 'raider' || OWN_WORDS(n) || !idle(n)) continue;
      const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      if (d > TO || Math.abs(P.y - n.y) > 8 || trouble(n.camp) || unwelcome(n.camp)) continue;
      const free = !n.inConvo && !(n.kind === 'resident' && n.speakT > 0) && this.about(n).until < t && n !== g.ui.dlgNpc && n !== g.ui.tradeNpc;
      if (d < 8 && (n.kind === 'vendor' || n.kind === 'clerk')) {
        const me = this.about(n), fresh = t - me.near > 20;
        me.near = t;
        if (free && fresh && Math.sin(n.yaw) * dx + Math.cos(n.yaw) * dz > 0) vendor = n;
      }
      if (free && d > FROM) about.push(n);
      if (free && room && d > ROOM_FROM && within(room, n)) inside.push(n);
    }
    for (const slot of CHATTER.on ? SLOTS : []) {
      const c = this.chats[slot];
      if (c) { if (trouble(c.pair[0].camp)) this.chats[slot] = null; continue; }
      if (this.camp.next[slot] > t) continue;
      const chat = room && this.pair(inside, t);
      if (chat) chat.close = ROOM_CLOSE;
      this.chats[slot] = chat || (ROOM.includes(slot) ? null : this.pair(about, t));
    }
    if (vendor && !g.ui.modal && !(this.quiet > t) && !(this.camp.next.voice > t) && Math.random() < .35 && this.serve(vendor, t, 240)) {
      this.quiet = t + between(20, 45);
      g.ui.floatSay(vendor, 'What can I do for you?', 1.4, true);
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
    const fresh = all.filter((k) => this.rested(k) && (!speaker(k) || speaker(k) !== c.who[1 - me]));
    const mine = c.who[me] ? fresh.filter((k) => speaker(k) === c.who[me]) : [];
    const name = mine.length ? pick(mine) : fresh.length ? pick(fresh) : this.oldest(all.filter((k) => speaker(k) !== c.who[1 - me]).length ? all.filter((k) => speaker(k) !== c.who[1 - me]) : all);
    c.who[me] = speaker(name);
    this.said(name);
    return name;
  }

  // Turn and turn about, ten times a second.
  talk(g, t, idle) {
    if (!CHATTER.on) return;
    const P = g.player;
    for (const slot of SLOTS) {
      const c = this.chats[slot];
      if (!c || t < c.at) continue;
      const n = c.pair[c.turn % 2], other = c.pair[1 - c.turn % 2];
      // An answer that is owed is given, even if you have come right up to them by then.
      const over = c.turn >= c.turns || (c.turn !== 1 && Math.hypot(n.x - P.x, n.z - P.z) < (c.close || CLOSE));
      if (over || [n, other].some((m) => m.dead || m.state === 7 || m.inConvo || !idle(m)) || Math.hypot(n.x - other.x, n.z - other.z) > 9) {
        this.chats[slot] = null;
        this.camp.next[slot] = t + (c.close ? between(...ROOM_GAP) : between(...GAP));
        continue;
      }
      if (n.female === undefined) lookOf(n);
      if (!this.camp.emit(slot, `voice_${this.line(n, c)}`, n, 1.9, 0, this.about(n).rate)) { this.chats[slot] = null; continue; }
      c.turn++;
      c.at = this.camp.next[slot] + (c.close ? between(...ROOM_TURN) : between(...TURN));
      this.speaking(n, t, c.at - t);
      other.chatAfter = n.chatAfter = Math.max(n.chatAfter || 0, g.time + 5);   // and nobody starts them on something else meanwhile
    }
  }
}
