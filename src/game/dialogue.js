// Conversation logic. Works out what someone says to you and what you can say back, based on who
// they are, what they remember, and where you stand with their camp.
import { LORE, BEFORE, WEAPON_TALK, STATUS_TALK, ACTIVITY_TALK, KID_BEFORE } from './camplore.js';
import { ITEMS } from './items.js';

// Who will come with you. Standing thresholds match the names in STANDING (Trusted, Family).
const JOIN_TRUSTED = 25, JOIN_FAMILY = 60;
const JOIN_TRUSTED_ODDS = .15, JOIN_FAMILY_ODDS = .4;   // camp people, asked once a day
const JOIN_WANDERER = .35, JOIN_WANDERER_MAX = .6;      // people on the road, plus a little for your name

export const STANDING = [[60, 'Family'], [25, 'Trusted'], [10, 'Known'], [-5, 'Stranger'], [-30, 'Distrusted'], [-999, 'Marked']];
export const standingName = (v) => STANDING.find(([min]) => v >= min)[1];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class Dialogue {
  constructor(game) {
    this.g = game;
  }

  standing(campId) {
    const P = this.g.player;
    return (P.campRep[campId] || 0) + Math.min(0, P.rep);
  }

  // Someone with a post or a trade here does not walk off with you, however well you know them, and says why.
  dutyRefusal(npc) {
    const k = npc.kind, task = npc.task && npc.task.kind;
    if (k === 'guard' || k === 'sentry') return pick(['I am on watch. Nobody walks off a post.', 'Not while I am holding this wall.', 'If I leave my post, somebody dies. No.', 'Ask me when I am off shift. Actually, do not ask me then either.', 'The wall does not watch itself.', 'Eyes out there, not on you. Move along.']);
    if (k === 'roamer') return pick(['I am on patrol. Talk to the camp if you want people.', 'We have our orders. No.', 'My squad is right here. I am not leaving them for you.', 'We go back to the wall together or not at all.']);
    if (k === 'boss' || k === 'clerk' || k === 'named') return pick(['Somebody has to run this place. It is me.', 'I cannot leave. Not now, not with things the way they are.', 'Everyone here counts on me being here in the morning. No.', 'You want me out there? Then who is in here?']);
    if (k === 'vendor' || npc.mech || npc.doctor) return pick(['And who keeps this going while I am gone? No.', 'I have a trade here. People need it.', 'I close up, and somebody goes without. No.', 'My customers would never forgive me. Neither would I.']);
    if (task === 'work' || task === 'farm' || task === 'teach') return pick(['I have work to do. This does not get done by itself.', 'Not today. This place does not run without us.', 'Ask someone who is not busy.', 'Do you see these hands? They are busy.', 'If I stop, nobody eats. No.', 'Come back when the work is done. It is never done.']);
    return null;
  }

  // The chance someone says yes when asked to come along: nothing to a near stranger, better the better this camp knows you, and best
  // with people on the road, who have nowhere they need to be.
  joinChance(npc) {
    if (npc.kind === 'wanderer') return Math.min(JOIN_WANDERER_MAX, JOIN_WANDERER + Math.max(0, this.g.player.rep) / 200);
    const v = this.standing(npc.camp);
    return v >= JOIN_FAMILY ? JOIN_FAMILY_ODDS : v >= JOIN_TRUSTED ? JOIN_TRUSTED_ODDS : 0;
  }

  addStanding(campId, n) {
    if (campId < 0 || !n) return;
    const P = this.g.player;
    const before = P.campRep[campId] || 0;
    P.campRep[campId] = before + n;
    const a = standingName(before), b = standingName(before + n);
    if (a !== b && n > 0) this.g.ui.banner(`${this.g.layout.camps[campId].name}: ${b}`, b === 'Known' ? 'They know your name now, and they have started to ask you for favours.' : b === 'Trusted' ? 'Better prices, and their leader will share supplies with you each day.' : 'You belong here now.');
  }

  loreOf(npc) { return npc.campKey ? LORE[npc.campKey] : null; }

  // What you have done for a place, and when. Word of it goes round inside the wall, and people bring it up.
  deed(campId, kind) {
    if (campId == null || campId < 0) return;
    const g = this.g, d = g.player.dlg, all = d.deeds || (d.deeds = {});
    (all[campId] || (all[campId] = {}))[kind] = g.day + (g.tod || 0);
  }

  // Something said to you by someone who knows of you: what you did here lately, or who this place has lost. Not every time, and
  // never to a stranger.
  wordOfYou(npc) {
    if (!(npc.camp >= 0) || npc.kid || Math.random() > .45) return null;
    const g = this.g, now = g.day + (g.tod || 0), d = (g.player.dlg.deeds || {})[npc.camp] || {};
    const recent = (k, days) => d[k] !== undefined && now - d[k] < days;
    const guard = npc.kind === 'guard' || npc.kind === 'sentry';
    if (recent('saved', 6)) return pick([
      'You are the one who cleared this place. I would not be standing here without you.',
      'People still talk about the day you cleared the streets. They will for a long time.',
      'There were nights I thought nobody would ever come back here. Then you did.',
    ]);
    if (recent('wall', 1.5)) return pick(guard ? [
      'You held a lane with me last night. I will not forget it.',
      'Saw you out there when they came. You can shoot. Come back tonight.',
      'Last night, that was you on the wall? Good. Do it again.',
    ] : [
      'You were out there when they came. People saw. Thank you.',
      'I heard you on the wall last night. I could not sleep anyway. Thank you.',
      'My kid watched you from the window last night. She will not stop talking about it.',
    ]);
    if (recent('help', 2)) return pick([
      'You have been doing the board\'s work. Word gets around.',
      'You are the one who has been running errands for us. It has not gone unnoticed.',
      'People are saying your name around here. Good things, mostly.',
    ]);
    // The people this place has lost, missed by name.
    const c = g.layout.camps[npc.camp], lost = ((LORE[c.key] && LORE[c.key].cast) || []).filter((m) => g.campSim.dead[m.id] && m.name);
    if (lost.length && Math.random() < .6) {
      const m = pick(lost).name;
      return pick([
        `It is not the same here without ${m}. People still go and stand where they used to.`,
        `We buried ${m} by the wall. Somebody leaves something there every morning.`,
        `Nobody says it, but we are all still waiting for ${m} to come back through the gate.`,
      ]);
    }
    return null;
  }

  // Opening line.
  // What one of your group says when you walk up to them. They know who you are.
  companionGreeting(npc) {
    const g = this.g, P = g.player, you = String(P.charName || '').split(' ')[0] || 'you', hurt = npc.hp < npc.maxHp * .4, night = g.tod < .22 || g.tod > .88;
    const lines = [`Hey, ${you}.`, `There you are, ${you}.`, `${you}. What do you need?`, 'Good to see you in one piece.', 'What are we doing?', 'Still here. Still kicking.'];
    const bond = {
      Sibling: [`Hey, ${you}. You eating enough?`, 'Mum would have hated all this, you know.', `${you}. Don't do anything stupid out there.`],
      Cousin: [`${you}! Thought you had wandered off again.`, 'Family reunion, is it?', 'Never thought it would be you and me at the end of the world.'],
      Partner: [`Hey, you. ${you}.`, 'Come here. You look tired.', 'I keep checking the radio for you, you know.'],
      'Old friend': [`${you}. Like old times, this.`, 'Remember when the worst thing was the Monday train?', 'You still owe me a beer, for the record.'],
      'Childhood friend': [`${you}! You remember the old creek? Feels like a hundred years ago.`, 'We used to play at this, you know. Zombies. Wish we had not.', `If ten-year-old ${you} could see you now.`],
      Neighbour: ['Who would have thought, eh? Neighbours to the end.', 'At least you stopped mowing at six in the morning.', `${you}. Never thought I would be glad to see you every day.`],
      Workmate: ['Never thought I would miss the office.', `${you}. This is worse than the quarterly reviews.`, 'Still clocking in, I see.'],
      Roommate: ['You left the light on again. Kidding.', `${you}. Same as ever.`, 'Who is doing the dishes now, then?'],
    }[npc.bond];
    if (bond) lines.push(...bond, ...bond);
    if (hurt) lines.push('Not my best day. I will live.', 'Could do with patching up, if you have something.');
    if (night) lines.push('Long night.', 'You should get some sleep, you know.');
    return pick(lines);
  }

  greeting(npc) {
    const P = this.g.player, flags = P.dlg.met;
    const key = npc.loreId || npc.personaId;
    // Once you are Trusted somewhere, everybody there knows who you are, whether or not you have spoken before.
    const first = !flags[key] && !(npc.camp >= 0 && this.standing(npc.camp) >= 25);
    flags[key] = (flags[key] || 0) + 1;
    // Your own people know you: by name, and by what you are to each other.
    if (npc.kind === 'follower') return this.companionGreeting(npc);
    if (npc.kind === 'roamer' && P.wanted[-1] > 0) return 'You have got some nerve, after that.';
    if (npc.kind === 'roamer' && npc.factionId && this.g.npcs.owesBail(npc.factionId - 1)) {
      const id = npc.factionId - 1, wait = this.g.npcs.bailWait(id);
      if (this.g.npcs.banned(id)) return `You killed our people inside our own wall. There is no price for that. Get away from me.`;
      if (wait > 0) return `After what you did? Nobody at ${npc.campName} is taking your money today. Come back when it has cooled off, and it will cost you ${this.g.npcs.bailFor(id)}.`;
      return `You are on the list at ${npc.campName}. ${this.g.npcs.bailFor(id)} spades squares it, then you can walk back in. Nobody out here is going to shoot you over it, so long as you don't start anything.`;
    }
    if (npc.camp >= 0 && npc.kind !== 'follower' && this.g.npcs.hostileCamp(npc.camp)) return 'Keep walking. Everyone knows what you did.';
    if (npc.camp >= 0) {
      // Nobody has time for small talk while the wall is failing.
      const S = this.g.campSim.state[npc.camp];
      if (npc.threat || S.inside >= 25) return pick(['They are inside the wall! If you can shoot, shoot!', 'Not now! Not now, they are inside!', 'Grab a gun or get out of the way!']);
      if (S.breaches.length && npc.kind !== 'resident') return pick(['We have got a hole in the wall. Make it quick.', 'You see that breach? Talk fast.']);
      if (S.drawing && S.pool > 0) return pick(['We are under attack. Get on the wall, or get out of the way.', 'Hear that? That is the whole neighbourhood coming. Make it quick.']);
    }
    const standing = npc.camp >= 0 ? this.standing(npc.camp) : 0;
    if (standing < -5) return 'You have got some nerve showing your face here.';
    if (npc.kid) return first ? pick(['Are you from outside? Is it true about the bridges?', `I am ${npc.name}. Is that a real gun? Can I hold it?`, 'My mom says I am not supposed to talk to people from outside. Hi.', 'Are you a soldier?', 'You have mud all over you.', 'Have you got any candy? Anything?', 'I can climb the wall, you know. I am not allowed to.']) : pick(['Hi again!', 'You came back!', 'Did you kill any today?']);
    if (npc.kind === 'wanderer') {
      const from = npc.fromCamp >= 0 ? this.g.layout.camps[npc.fromCamp] : null, dest = npc.dest >= 0 ? this.g.layout.camps[npc.dest] : null;
      if (from) return first ? `${from.name} is finished. We got out with what we could carry.${dest ? ` We are making for ${dest.name}.` : ''} You should not stay out here either.` : 'Keep moving. It is the only thing that has worked so far.';
      if (npc.role) return first ? `I do not have a wall, but I do have goods. Want to see?` : 'Back again. Same deal.';
      return first ? pick(['Easy. I am not with anybody, and I am not looking for trouble.', 'Nobody\'s wall, nobody\'s rules. Keep your gun down and we will get along fine.', `${npc.name}. Just passing through. Everyone is, now.`]) : pick(['Still out here, then.', 'You again. Good sign, I suppose.', 'Any trouble that way?']);
    }
    const G = npc.part && npc.part.greet;
    if (npc.doctor && !G) return P.health < 60 || P.infection > 15 ? pick(['You are bleeding on my floor. Sit down.', 'Let me see that. No, sit down first.', 'Who did the bandage? It needs doing again.']) : first ? pick([`${npc.name}. I keep people alive here, with whatever I can get. Try not to need me.`, 'You look all right. For now. Let us keep it that way.', 'Sit if you need to. If you do not, do not take up a chair.', 'Wash your hands before you touch anything in here.', 'New? Then listen: a bite gets cleaned the same hour, or it does not get cleaned at all.']) : pick(['What hurts?', 'Back again. What is it this time?', 'Make it quick, I have people waiting.']);
    if (npc.kind === 'clerk') {
      const op = this.g.campSim.state[npc.camp].op;
      if (op) return pick([`Operation ${op.name}. Are you signing, or are you in the way?`, `This is Operation ${op.name}, ${this.g.campSim.opDayOf(op).text.toLowerCase()}. ${this.g.campSim.opDayOf(op).over ? 'It was meant to be over by now.' : 'Contracts are open.'}`]);
      const posted = this.g.campSim.state[npc.camp].opNext;
      if (posted) return `Operation ${posted.name} just went up on the board. It is not too early to sign.`;
      return first ? pick([`${npc.name}, Town Clerk. Commissions and contracts all go through me, and I write everything down.`, 'Looking for work? You found the right desk.', 'New face. I will need a name for the book, sooner or later.', 'The board is up behind me. Commissions, contracts, the lot. It all goes through me.', 'If you are here to complain about the rations, that is not my desk.']) : pick(['Back again. Here is the board.', 'Everything is in the book. What do you need?', 'Yes?']);
    }
    if (!first && !G && standing >= 0 && !(npc.doctor && (P.health < 60 || P.infection > 15))) { const w = this.wordOfYou(npc); if (w) return w; }
    if (npc.kind === 'vendor' && !G) return first ? pick(['Have a look. Everything works, or it did when I got it.', 'What are you after?', `${npc.name}. Prices are fair and I do not do credit.`, 'Do not touch what you are not buying.', 'You look like someone who needs ammunition.', 'First time at my stall? Then you have not been robbed yet. Kidding.']) : pick(['What do you need?', 'Back again. Have a look.', 'You buying or just looking?']);
    if (G) {
      if (first) return G.first;
      if (P.health < 40 && G.hurt) return G.hurt;
      if (G.trusted && standing >= 25 && Math.random() < .5) return G.trusted;
      if (G.night && this.g.isNight && Math.random() < .6) return G.night;
      return pick(G.again);
    }
    if (P.health < 40) return 'You are hurt. There is a medic near the plaza, go on, I am not going anywhere.';
    if (!first && P.kills > 400 && Math.random() < .3) return pick(['I have heard about you. You are still walking around, which is more than most.', 'People talk about you. Mostly about how you are not dead yet.']);
    if (npc.kind === 'guard' || npc.kind === 'sentry') return first ? pick([`${npc.name}. I have the watch. If you are coming up on the wall, stay out of my lane.`, 'Keep your weapon down inside the wall and we will get along.', 'New face. Do not come up on the walkway without asking.', 'You armed? Good. We might need you before the night is out.', 'Quiet so far. Do not say it.', 'Eyes out, not on me. What do you want?']) : pick(['Still quiet on this side. Mostly.', 'Back again.', 'Watch your step up here.']);
    if (npc.kind === 'roamer') return first ? pick([`${npc.name}. We are out of ${npc.campName || 'nowhere in particular'}. Keep your voice down, and we will be gone in a minute.`, 'Hold up. You are not one of them, at least.', 'Easy with that. We are friendly.', 'Out here on your own? Brave, or the other thing.', `${npc.campName || 'Camp'} patrol. Keep it quiet out here.`, 'Watch the side streets. That is where they come from.']) : 'Still alive, then. Good for you.';
    return first ? pick([`${npc.name}. You are new. Everybody here was new once, some of them not too long ago.`, 'Have not seen you before. Just in?', 'Mind the mud. It gets into everything.', 'You look like you have been walking a long time.', 'Another new face. Good. We need the hands.', 'Do not mind me, I am trying to get this done before dark.', 'Welcome to the wall. It is not much, but it holds.', 'If you are looking for the Town Hall, ask anyone. Everyone ends up there.']) : pick(['Hey. It is you.', 'You again. How is it out there?', 'Hey, you made it back.']);
  }

  meets(req) {
    if (!req) return true;
    const P = this.g.player;
    const f = P.dlg.flags;
    if (req.standing !== undefined && this.standing(this.current.camp) < req.standing) return false;
    if (req.flag && !f[req.flag]) return false;
    if (req.notFlag && f[req.notFlag]) return false;
    if (req.kills && P.kills < req.kills) return false;
    return true;
  }

  // Topics for the current conversation. `then` means we are following a thread.
  topics(npc, thread) {
    this.current = npc;
    const P = this.g.player;
    const part = npc.part;
    if (!part) return this.personaTopics(npc, thread);
    const all = part.topics || [];
    const seen = P.dlg.flags;
    const usable = (t) => {
      if (!this.meets(t.req)) return false;
      if (t.once && seen[`seen_${part.id}_${t.id}`]) return false;
      if (t.daily && P.dlg.day[`${part.id}_${t.id}`] === this.g.day) return false;
      if (t.job && this.g.jobs.active.some((j) => j.favour === t.job)) return false;
      return true;
    };
    if (thread) return thread.map((id) => all.find((t) => t.id === id)).filter((t) => t && usable(t));
    // Someone with a story of their own who is in your group still takes orders like anyone else in it.
    return [...all.filter((t) => !t.sub && usable(t)), ...this.crewTopics(npc)];
  }

  // Someone in the group, face to face: told to come along again if they were sent home or stood down; or sent home, not sent away: they
  // go back to their settlement and stay in the group. Letting someone go is done from the Group menu.
  crewTopics(npc) {
    const g = this.g, list = [];
    if (npc.kind !== 'follower') return list;
    if (npc.order) list.push({ id: 'follow', ask: 'Come with me.', say: pick(['Right behind you.', 'About time. Lead the way.', 'Let me grab my things. All right, ready.', 'Good. I was getting restless.']), follow: true });
    const hc = npc.order !== 'camp' && g.npcs.crewHomeCamp(npc), there = hc && npc.x > hc.x0 + 2 && npc.x < hc.x1 - 2 && npc.z > hc.z0 + 2 && npc.z < hc.z1 - 2;
    if (hc) list.push(there
      ? { id: 'home', ask: 'Stay here for now. I will come and find you.', say: 'All right. I will be around when you need me.', home: true }
      : { id: 'home', ask: `Head back to ${hc.name}. I will find you there.`, say: 'If you are sure. Watch yourself out there.', home: true });
    return list;
  }

  personaTopics(npc, thread) {
    if (thread) return [];
    const g = this.g, P = g.player;
    const kind = npc.task && npc.arrived ? npc.task.kind : null;
    const list = [];
    if (npc.kind === 'wanderer') {
      const c = npc.dest >= 0 ? g.layout.camps[npc.dest] : null, from = npc.fromCamp >= 0 ? g.layout.camps[npc.fromCamp] : null;
      list.push({ id: 'road', ask: 'Where are you headed?', say: c ? (from ? `${c.name}, if they will have us. I keep telling everyone it will be better there. Somebody has to.` : `${c.name}. I heard they are still taking people. I have heard a lot of things.`) : pick(['Nowhere. That is the point. The dead go where the people are, and I have stopped being where the people are.', 'Wherever is quiet this week. I had a good roof on 96th until a crowd moved in.', 'Walls just give them something to lean on. I have seen what is left of the ones that fell.']) });
      list.push({ id: 'news', ask: 'What is still standing out there?', say: this.news(npc), reveal: true });
    }
    if (kind && ACTIVITY_TALK[kind]) {
      const topic = npc.task.slot != null ? 'queue' : npc.task.poi?.bar ? 'bar' : kind;
      const prompts = {
        sit: 'Mind if I join you?', mourn: 'Did you know someone here?', warm: 'Warming up?',
        queue: 'What are you in line for?', bar: 'Come here often?', teach: 'What are you teaching today?',
        shop: 'Looking for anything?', browse: 'Looking for anything?', patrol: 'What are you watching for?',
      };
      const ask = prompts[topic] || (topic === 'work' || topic === 'farm' ? 'What are you working on?' : 'What are you up to?');
      list.push({ id: 'doing', ask, say: pick(ACTIVITY_TALK[topic]), rest: kind === 'sit' });
    }
    list.push({ id: 'before', ask: npc.kid ? 'Where did you live before?' : 'What did you do before all this?', say: npc.persona.before });
    if (npc.weaponName) list.push({ id: 'weapon', ask: `Where did you get the ${npc.weaponLabel}?`, say: WEAPON_TALK[npc.weaponName] });
    list.push({ id: 'status', ask: 'How are you holding up?', say: npc.persona.status });
    // A can of beans means something here.
    const food = ['beans', 'water', 'whiskey'].find((id) => P.count(id));
    if (food && !npc.fed) list.push({ id: 'share', ask: `Here, take this. (${ITEMS[food].name})`, say: pick(['Oh. Thank you. You do not know what that means.', 'I will not forget that. People say that a lot. I mean it.', 'You are all right, you know that?']), food, standing: 1 });
    if (npc.kind === 'roamer' && npc.factionId && !g.npcs.admitted(npc.factionId - 1)) list.push({ id: 'papers', ask: `How does anyone get into ${npc.campName}?`, say: `They don't, not without papers. ${g.npcs.citizenFee(npc.factionId - 1).toLocaleString('en-US')} spades, one time, and any of us out here can sign you up. It's good until you die. Don't try the wall, either. They'll shoot you and they'll remember you.` });
    const room = g.npcs.followers.length < g.npcs.crewRoom();
    // A patrol sent out to help you: you can tell them they are done, and they head back.
    if (npc.kind === 'roamer' && npc.squad && npc.squad.help) list.push({ id: 'helpdone', ask: 'Thanks for coming out. We are good here, you can head back.', say: pick(['Copy that. Glad we could help. Stay safe.', 'All right. We will let them know at the wall. Watch yourself.', 'Good. Shout on the radio if it goes bad again.']), helpDone: true });
    if (npc.kind === 'follower') list.push(...this.crewTopics(npc));
    // A gun for hire, at the bar: they come for money, not for friendship, and anyone can pay.
    else if (npc.hire && room) list.push({ id: 'hire', ask: `[Hire] I need a gun out there. (${npc.hire.fee.toLocaleString('en-US')} spades)`, say: pick(['Money first. Then I go where you go.', 'Paid up front, and I do not do suicide runs. Deal.', 'You pay, I shoot. Lead the way.']), hire: true });
    else if (npc.kind === 'wanderer' && npc.armed && !npc.kid && !npc.role && room) list.push({ id: 'recruit', ask: 'Walk with me for a while.', say: pick(['Safer in numbers. All right, for now.', 'Why not. I was not getting anywhere on my own.', 'You look like you know how to stay alive. I will take that.']), recruit: true });
    else if (npc.armed && !npc.kid && npc.camp >= 0 && room && this.standing(npc.camp) >= 10) list.push({ id: 'recruit', ask: 'I could use someone watching my back out there.', say: pick(['You know what? Let me grab my things. I am tired of looking at these walls.', 'All right. But I shoot first and you owe me a drink.', 'I have been waiting for someone to ask.']), recruit: true });
    return list;
  }

  // What someone on the road has heard. It is usually about right.
  news(npc) {
    const g = this.g, sim = g.campSim, near = this.nearestCamps(npc);
    if (!near.length) return 'I have not heard a radio in days. If there is anyone still behind a wall, they are not saying so.';
    const parts = near.slice(0, 3).map((c) => {
      const line = sim.statusLine(c.id);
      return `${c.name} ${line === 'Holding' ? 'is holding' : line === 'Rebuilding' || line === 'Resettling' ? `is ${line.toLowerCase()}` : `is in trouble: ${line.toLowerCase()}`}`;
    });
    const fallen = g.layout.camps.filter((c) => sim.state[c.id].status === 'overrun');
    return `${parts.join('. ')}.${fallen.length ? ` ${fallen[0].name} is gone, ${fallen.length > 1 ? `and ${fallen.length - 1} more besides` : 'I watched the smoke'}.` : ''}`;
  }

  nearestCamps(npc) {
    const g = this.g;
    return g.layout.camps.filter((c) => g.campSim.state[c.id].status === 'holding').sort((a, b) => Math.hypot(a.cx - npc.x, a.cz - npc.z) - Math.hypot(b.cx - npc.x, b.cz - npc.z));
  }

  // They tell you where it is, too, if you did not know.
  reveal(npc) {
    const P = this.g.player, c = this.nearestCamps(npc).find((k) => !P.discovered[k.id]);
    if (!c) return;
    P.discovered[c.id] = true;
    this.g.ui.toast(`${c.name} marked on your map`, 'good');
  }

  // Apply a chosen topic. Returns the text to show and what comes next.
  choose(npc, t) {
    const g = this.g, P = g.player, part = npc.part;
    if (part) {
      P.dlg.flags[`seen_${part.id}_${t.id}`] = 1;
      if (t.daily) P.dlg.day[`${part.id}_${t.id}`] = g.day;
    }
    // Asked to come along, most say no. Anyone with a post or a job here always does; for everyone else it comes down to how well this
    // place knows you, and someone already on the road is the easiest to talk round. They make up their mind once a day.
    if (t.recruit) {
      const duty = this.dutyRefusal(npc);
      if (duty) return { text: duty, then: null };
      if (npc.refusedDay === g.day) return { text: pick(['I already told you. No.', 'Still no. Ask me another day.', 'Same answer as before.', 'Asking twice does not change it.', 'No means no today. Try tomorrow.', 'You heard me the first time.']), then: null };
      if (Math.random() >= this.joinChance(npc)) {
        npc.refusedDay = g.day;
        const stranger = npc.kind !== 'wanderer' && this.standing(npc.camp) < JOIN_TRUSTED;
        return { text: pick(stranger ? ['I do not know you well enough for that.', 'You want me to walk out of here with someone I barely know? No.', 'Ask me again when people here vouch for you.',
          'I do not even know your name properly. No.', 'The last person who asked me that came back alone. I am not going anywhere with a stranger.', 'Nobody here knows you yet. Give it time.',
          'You could be anybody. Out there, anybody is a bad thing to be.', 'Do some good round here first. Then ask me again.', 'I have seen you once. Once is not enough.']
          : ['No. I have got people here who need me.', 'Not a chance. I have seen what is out there.', 'Thanks, but no. I am staying put.', 'Maybe another time. Not today.',
            'I like you. I like the wall more.', 'My kid is in here. I am not leaving my kid.', 'I went out once. I am not going out again. Ask somebody braver.',
            'Not today. Ask me when the weather turns.', 'I am flattered. I am also not stupid.', 'If I go, who does my shift? No.', 'You go on. I will hold the fort here.',
            'Give me a reason that is not just you, and I will think about it.', 'I promised someone I would stay. I keep my promises.']), then: null };
      }
    }
    if (t.hire) {
      if (P.scrip < npc.hire.fee) return { text: pick(['Come back when you have the money.', 'That is not enough. I do not work on credit.', 'Short. Count it again and come back.']), then: null };
      P.scrip -= npc.hire.fee;
      g.ui.toast(`Paid ${npc.hire.fee.toLocaleString('en-US')} spades`);
      g.npcs.hire(npc);
    }
    if (t.food) { P.remove(t.food, 1); npc.fed = true; }
    if (t.reveal) this.reveal(npc);
    if (t.recruit) g.npcs.recruit(npc);
    if (t.dismiss) g.npcs.dismiss(npc);
    if (t.home) g.npcs.sendHome(npc);
    // Face to face, so nothing to send over the radio: they fall in behind you from here.
    if (t.follow) { npc.order = null; npc.atCamp = false; npc.callGate = false; }
    if (t.helpDone && npc.squad) npc.squad.seekT = 0;
    if (t.rest) { P.health = Math.min(100, P.health + 6); if (!npc.fed2) { npc.fed2 = true; this.addStanding(npc.camp, 1); } }
    if (t.set) P.dlg.flags[t.set] = 1;
    if (t.standing && !(part && P.dlg.flags[`rep_${part.id}_${t.id}`])) {
      if (part) P.dlg.flags[`rep_${part.id}_${t.id}`] = 1;
      this.addStanding(npc.camp, t.standing);
    }
    const lines = [];
    if (t.give) {
      for (const id in t.give) { P.gain(id, t.give[id]); lines.push(`${t.give[id]} ${ITEMS[id].name}`); }
    }
    if (t.scrip) { P.scrip += t.scrip; lines.push(`${t.scrip} spades`); }
    if (t.job) g.jobs.startFavour(npc, t.job);
    if (t.pay) {
      const reward = g.jobs.payFavour(t.pay);
      if (reward) lines.push(...reward);
    }
    if (lines.length) { g.ui.toast(`Received ${lines.join(', ')}`, 'good'); g.audio.simple('pickup'); }
    return { text: t.say, then: t.then || null };
  }
}

export function makePersona(seed, kid) {
  return {
    before: kid ? KID_BEFORE[seed % KID_BEFORE.length] : BEFORE[seed % BEFORE.length],
    status: STATUS_TALK[(seed >> 5) % STATUS_TALK.length],
  };
}

export { LORE };
