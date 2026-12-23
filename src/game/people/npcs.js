import { contactId, logQuest, rememberCrew, rewardConnection, strength } from './relationships.js';
import { playingGuitar } from '../audio/campaudio.js';
// Survivors and the jobs they hand out. A camp comes alive when you get close: hundreds of people with
// homes, routines and work, guards on the walls, gates that open for you, patrols on the streets outside.
import { WX, WZ, STREET_Y, WATER_Y, G } from '../../shared/constants.js';
import { xU, zV, ROLES } from '../../shared/layout.js';
import { loftWay } from '../../shared/outposts.js';
import { RISE, twoBeds } from '../../shared/refuge.js';
import { wordFrom } from '../map/places.js';
import { lookOf, plainly } from './people.js';
import { ITEMS, ROCKET_SPEED, RUMORS, randomName, buildStock, pickFocus, CITIZENSHIP, papersFor, SURVIVOR_NAMES, SURVIVOR_SURNAMES } from '../player/items.js';
import { NPC_WEAPON, WARDROBE } from '../../engine/actors.js';
import { isGlass as isGlassId, M, MOVING } from '../../shared/materials.js';
import { civilianPhase, localExchange } from '../camps/camplife.js';
import { CAMP_STORIES } from '../camps/campstories.js';
import { DAILY_TALK } from '../camps/dailytalk.js';
import { LORE, COMMON_BARKS, ACTIVITY_BARKS, CONVERSATIONS, CAMP_TALK } from '../camps/camplore.js';
import { MORE_TALK, MORE_BARKS, COMPANION_TALK, COMPANION_BARKS } from '../camps/chatter.js';
for (const k in MORE_TALK) if (CONVERSATIONS[k]) CONVERSATIONS[k].push(...MORE_TALK[k]);
for (const k in DAILY_TALK) CONVERSATIONS[k].push(...DAILY_TALK[k]);
for (const k in CAMP_STORIES) CAMP_TALK[k].push(...CAMP_STORIES[k]);
for (const k in MORE_BARKS) if (COMMON_BARKS[k]) COMMON_BARKS[k].push(...MORE_BARKS[k]);
// Lines that belong to one camp or one person: heard twice, they give the game away, so they come round rarely.
const BAR_HIRES = 3;           // guns for hire waiting at each bar
const MARKET_HIRES = 2;        // and more of them hanging about the market lanes, looking for work
const BAR_REGULARS = .65;      // regulars per seat or spot at the bar
const BAR_DROP_IN = .06;       // the chance anyone else, choosing what to do next, thinks of the bar
const HIRE_RESTOCK_DAYS = 4;   // days before someone else turns up to take a hired gun's place
// A hired gun's price: the worth of what they carry, and their time on top.
const hireFee = (weapon) => Math.round((150 + ((ITEMS[weapon] && ITEMS[weapon].value) || 300) * .6) / 10) * 10;
const CREW_TALK_GAP = [18, 48];   // seconds between chances for your companions to talk
const CREW_SILENCE = .25;          // of those chances, the share that pass in silence
const CREW_SOLO = .45;             // with only one companion, the chance of a remark when the moment comes
const TRAIL_STEP = .6, TRAIL_KEEP = 80;   // blocks between points on your track, and how many are kept
const COMPANION_GAP = [1.2, 2.6];  // blocks back along your track: the first pair, then each pair after
const COMPANION_SIDE = [2.6, 1.6]; // blocks out to the side: the first pair, then each pair after
const COMPANION_APART = 2.6;       // closest two companions stand to each other
const COMPANION_IDLE = [4, 9];
const COMPANION_GIVE_UP = 8;      // seconds stuck before a companion catches up even in sight of you    // seconds between a waiting companion changing spot
const HARD_CREW = [.65, .9];   // how hard a commission is (0 to 1) before it needs one companion, then two
const COMPANION_CUT = .3;     // of a job's pay, the share your companions take if every kill on it was theirs
const COMPANION_ROAM = 70;     // blocks from you a companion may wander inside a camp
const COMPANION_BAR = .35;     // the chance, choosing what to do in a camp with a bar, that a companion goes there
const COMPANION_DOES = new Set(['sit', 'talk', 'stand', 'browse']);
const SENTRY_BEAT = 9;       // blocks either side of the post the outer watch walk
const SENTRY_PACE = 1.6;      // blocks a second: a slow, watchful walk
const SENTRY_PAUSE = 6;       // seconds stood at each end of the beat, give or take
const SPECIFIC = new Set([...Object.values(CAMP_TALK).flat(), ...Object.values(LORE).flatMap((l) => (l.barks ? Object.values(l.barks).flat() : []))]);
import { makePersona } from './dialogue.js';
import { BONDS } from './reunions.js';
import { jobText } from '../quests/jobtext.js';
import { returningToNpc, welcomeOf, fill } from '../quests/queststeps.js';
import { REQUESTS, NEED, requestKind, requestText } from '../quests/requests.js';
import { SETTLING, PLACES, STALLS, settlingSay, placeAt, settled } from '../quests/settling.js';

const rand = Math.random;
// What people in a camp say when it is going wrong.
const PANIC_LINES = ["Oh God, they're in, they're in!", 'Where do we go? Where do we go?!', 'Get the kids inside!', 'Is the wall holding? Somebody tell me!', "Don't just stand there, move!", 'I can hear them. I can hear them!', 'Bar the doors! Bar the doors!', 'Has anyone seen my brother?', 'We should have left when we could.', 'Keep your head down and keep moving.', 'They said it would hold. They said!', 'Get away from the wall!', 'Run! Just run!', 'Somebody help me with this!', "Oh shit, oh shit, they're inside!", 'Fuck! Get back, get back!', 'Goddamn it, where are the guards?!', 'Shit, shut the doors!'];
const SHOOTER_LINES = ['Shooter! Get down!', 'Get inside, get inside!', 'Who is shooting?!', 'Run! Just run!', 'Where are they? Where are they?!', 'Stay away from the windows!', 'Somebody stop them!'];
const PANIC_KIDS = ['Mom? Mom!', 'I want to go home!', 'Are they coming in?', "I'm scared."];
const pickOf = (a) => a[Math.floor(rand() * a.length)];
const pickName = () => randomName();

// What someone carries to their work: whoever is off to build or mend, a crate of timber or a block of masonry; to the garden, a sack;
// to the market or the stores, some of them a crate. Which, by who they are, so it is the same thing every trip.
function carryOf(n) {
  let h = 0;
  for (const ch of n.name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const k = n.task.kind;
  if (k === 'work') return h % 3 === 2 ? 2 : 1;
  if (k === 'farm') return h % 2 ? 3 : 0;
  if (k === 'shop' || k === 'market' || k === 'stand') return h % 5 === 1 ? 1 : 0;
  return 0;
}

// dmg, seconds between shots, range, sound. Melee weapons (range 0) only matter up close.
const NPC_GUNS = {
  pistol: { dmg: 40, rate: .75, range: 48, sound: 'pistol', label: 'pistol' },
  rifle: { dmg: 62, rate: .5, range: 92, sound: 'rifle', label: 'rifle' },
  shotgun: { dmg: 95, rate: 1, range: 34, sound: 'shotgun', label: 'shotgun' },
  smg: { dmg: 34, rate: .3, range: 50, sound: 'smg', label: 'SMG' },
  sniper: { dmg: 220, rate: 1.7, range: 140, sound: 'sniper', label: 'rifle' },
  lmg: { dmg: 46, rate: .18, range: 88, sound: 'lmg', label: 'machine gun' },
  crossbow: { dmg: 130, rate: 1.4, range: 78, sound: null, label: 'crossbow' },
  bat: { label: 'bat' }, machete: { label: 'machete' }, katana: { label: 'sword' }, axe: { label: 'axe' }, spear: { label: 'spear' },
};

// What an operation pays. A commission is open to anyone who turns up and fights. A contract you sign for at the town hall.
export const OP_PAY = {
  commission: 1,               // spades a kill, for anyone who fights, if the camp holds
  vanguard: 4,                 // spades a kill under a Vanguard contract, if the camp holds and every day's quota was met
  shift: 115,                  // a shift, patrol or night, in ordinary times
  shiftOp: 150,                // and while the camp has an operation on
  days: 3,                     // a patrol contract is this many days in a row
  patrolStart: 5 / 24,         // a patrol day runs from five in the morning to five the next
  nights: 3,                   // a night shift contract is this many nights in a row
  nightStart: .875,            // nine in the evening
  nightLen: 1 / 3,             // until five in the morning
  strikes: 3,                  // missed quotas before a contract is torn up
};
// How far from a camp's wall a kill still counts toward a night shift: out past where the guards on the wall do most of their work.
export const NIGHT_RADIUS = 150;
// What a companion can be kitted out with in a settlement, and what it costs there. Armour is the look as much as the plates: each tier
// is one of the watch's wardrobes, so a companion in a patrol vest looks like the outer watch, and one in plates like the gate watch.
export const CREW_ARMOUR = [
  { name: 'Street clothes', wear: null, cut: 0, cost: 0 },
  { name: 'Padded jacket', wear: 'light', cut: .15, cost: 120 },
  { name: 'Patrol vest', wear: 'medium', cut: .3, cost: 450 },
  { name: 'Plate carrier', wear: 'heavy', cut: .45, cost: 1200 },
];
// The guns a settlement's armourer will fit a companion out with, and their price.
export const CREW_GUNS = { pistol: 160, shotgun: 440, smg: 520, crossbow: 600, sniper: 760, rifle: 980, lmg: 2100 };
export const CREW_GUN_NAMES = { pistol: '9mm Pistol', shotgun: 'Pump Shotgun', smg: 'MP5 SMG', crossbow: 'Crossbow', sniper: 'Deer Rifle', rifle: 'Assault Rifle', lmg: 'M249 LMG', bat: 'Baseball Bat', machete: 'Machete', katana: 'Sword', axe: 'Fire Axe', spear: 'Spear' };
export const crewGunStats = (w) => NPC_GUNS[w] || null;
// Which armour someone is wearing, read off their clothes: a fatigues-wearing soldier already counts as padded.
export const crewArmourTier = (n) => {
  const v = n.variant, inRow = (kind) => v >= WARDROBE[kind][0] && v < WARDROBE[kind][0] + WARDROBE[kind][1];
  for (let t = CREW_ARMOUR.length - 1; t >= 1; t--) if (inRow(CREW_ARMOUR[t].wear)) return t;
  return inRow('mil') ? 1 : 0;
};
const CREW_TIP = .03;          // of a job's pay, what the client gives each companion who was there with you, on top of your pay
const CREW_HEAL = 1.5;         // health a second a companion gets back resting in a settlement
// What each place does about a missed quota: how much of the contract's earnings it still pays, and how it puts that to you. Nobody here is a charity,
// and the ones doing badly can afford it least: the lower a camp has sunk, the less of even this it pays.
const DOCK = {
  bryant: { keep: .2, why: 'There is a penalty clause. The market always reads the small print.' },
  battery: { keep: .25, why: 'The Harbormaster pays for cargo delivered, and you came up short.' },
  wash: { keep: .4, why: 'The Assembly voted on your case. It was close.' },
  union: { keep: .15, why: 'Failure to meet a tasking. Nobody at Fort Vigil gets partial credit.' },
  sheep: { keep: .2, why: 'The Judge has ruled on it, and she does not hear appeals.' },
  morning: { keep: .3, why: 'Those spades were going to buy antibiotics.' },
  garvey: { keep: .3, why: 'A deal is a deal, and Coach Calloway has a whole team to feed.' },
};
const DEFEND_REAL_HELP = 30;   // kills it takes before your help buys the camp more time
const SPADE = '\u2660\ufe0e';
// What share of a person's health one point of weapon damage takes: 80 damage is a fatal wound.
const BODY_HIT = 1 / 80;
const FF_GRACE = 600;
// What people put their weapon away to do.
const STOW_TASKS = { browse: 1, mourn: 1, talk: 1, sleep: 1, work: 1, farm: 1, sit: 1, teach: 1, class: 1, shop: 1, warm: 1, play: 1 };
const WATCH_SIGHT = 85;   // how far out the watch on a wall picks targets: what they could make out well enough to hit   // seconds of play between stray rounds that are let go without harm
// Said round a fire, to whoever else is there.
const WARM_LINES = ["Leave that end sticking out. It's still wet.", "Mind your coat.", "My socks are nearly dry.", "Can someone turn that log?", "Smoke's following me round.", "Any chance of a spot by the coals?"];
// When there is school, as parts of a day.
const LESSONS = [.3, .68], inLessons = (t) => t >= LESSONS[0] && t < LESSONS[1];
const POSE = { drill: 7.5, drillcmd: 4, cower: 5, warm: 0, sit: 5, class: 5, sleep: 7, work: 6, farm: 6, talk: 4, teach: 4, shop: 0, browse: 0, stand: 0, mourn: 0, patrol: 0, play: 4 };

// Whoever calls the drill.
const DRILL_LINES = ['Down. And up.', 'Flat backs. Flat.', 'Last ten, then water.', 'Feet together. Jacks, on me.', 'If you can talk, you can go lower.', 'Count it out loud.', 'Good. Again.', 'Nobody stops till I stop.'];

// What somebody has on: a resident who goes without the settlement's colours is in plain clothes, whatever the rest there wear.
const clothesOf = (n) => {
  const [first, count] = WARDROBE.civ, own = n.variant >= first && n.variant < first + count;
  return !own && n.kind === 'resident' && plainly(n) ? first + (n.variant || 0) % count : n.variant;
};
const wardrobeRow = (kinds) => {
  const [start, n] = WARDROBE[pickOf(kinds)];
  return start + Math.floor(rand() * n);
};
// The same look every time for someone who is always the same person: picked from their name, not the dice.
const fixedRow = (kind, key) => {
  const [start, n] = WARDROBE[kind];
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return start + (h % n);
};


// Raiders belong to nobody and stay away from the walls. Each crew has its own way of going about this, and
// everyone in it has a job. hold is how close they like to get (0: all the way), sees how far they notice you.
const RAIDER_ROLES = {
  scav: { weapons: ['pistol', 'pistol', 'bat', 'machete'], hp: 130, speed: 3.9, hold: 16, sees: 44, breaks: true, say: ['Hey! Drop the bag!', "Your stuff, now!", 'Come on, come on, just hand it over!'] },
  gunman: { weapons: ['smg', 'pistol', 'rifle', 'smg'], hp: 190, speed: 3.9, hold: 22, sees: 54, say: ["That one's carrying!", 'Spread out!', "Don't let 'em run!", 'Cut them off!'] },
  shotgun: { weapons: ['shotgun'], hp: 220, speed: 4.5, hold: 9, sees: 44, say: ['Get in close!', 'Going in!', 'Stay still, this only takes one.'] },
  rusher: { weapons: ['machete', 'axe', 'bat', 'katana', 'spear'], hp: 250, speed: 5.9, hold: 0, sees: 50, say: ['I got this one!', 'Come here!', 'Hold still!', 'Mine! That one is mine!'] },
  marksman: { weapons: ['sniper', 'sniper', 'rifle'], hp: 150, speed: 3.5, hold: 58, sees: 110, reach: 125, say: ["Got 'em. Stay down.", 'Far side of the street. Watch this.', 'Easy. Easy.'] },
  gunner: { weapons: ['lmg'], hp: 340, speed: 3.2, hold: 30, sees: 70, reach: 80, say: ['Keep their heads down!', "Move up, I've got you!", 'Light them up!'] },
  bomber: { weapons: ['pistol', 'smg'], hp: 170, speed: 4.1, hold: 20, sees: 50, grenades: 2, say: ['Flush them out!', 'Get back, get back!', 'I got something for that.'] },
  boss: { weapons: ['lmg', 'shotgun', 'rifle'], hp: 620, speed: 4, hold: 15, sees: 70, reach: 80, boss: true, say: ['Who let this one walk in here?', "Bring me that one. I don't care what state.", 'Everybody up. We have got company.'] },
};
const RAIDER_CREWS = [
  { w: 3, roles: ['scav', 'scav', 'gunman'] },                               // hungry and badly armed
  { w: 3, roles: ['gunman', 'shotgun', 'rusher', 'gunman'] },                // a proper stick-up crew
  { w: 2, roles: ['rusher', 'rusher', 'rusher', 'shotgun'] },                // they would rather do it by hand
  { w: 2, roles: ['marksman', 'gunman', 'marksman', 'gunner'] },             // they see you before you see them
  { w: 2, roles: ['bomber', 'gunman', 'gunner', 'rusher'] },                 // they brought explosives
  { w: 1.2, day: 3, boss: true, roles: ['gunman', 'gunner', 'shotgun', 'rusher', 'bomber', 'marksman'] },   // somebody has built an army
];
// What one hit costs you, before armour.
const RAIDER_DAMAGE = { pistol: 9, smg: 6, shotgun: 20, rifle: 13, sniper: 28, lmg: 5 };
// What a raider's gun does to you: how far it reaches at all, how likely a round is to land up close, and how hard it hits (a shotgun
// loses its punch over fall blocks). Beyond its range they close in rather than throw rounds away.
const RAIDER_GUN = {
  pistol: { range: 38, acc: .42, dmg: 11 }, smg: { range: 42, acc: .3, dmg: 8 }, shotgun: { range: 22, acc: .72, dmg: 26, fall: 26 },
  rifle: { range: 75, acc: .44, dmg: 15 }, sniper: { range: 120, acc: .6, dmg: 34 }, lmg: { range: 65, acc: .26, dmg: 9 },
};
const RAIDER_NAMES = ['Crow', 'Dutch', 'Rat', 'Knuckles', 'Tiny', 'Spook', 'Mace', 'Lefty', 'Boots', 'Sully', 'Razor', 'Ghost', 'Pike', 'Wes', 'Hatch', 'Cricket', 'Nine', 'Dolly', 'Sparks', 'Mouse', 'Preacher', 'Vee', 'Bones', 'Junior', 'Ash', 'Bishop', 'Blue', 'Bricks', 'Buck', 'Chalk', 'Chicago', 'Cinder', 'Cutter', 'Deuce', 'Dice', 'Duke', 'Fang', 'Flint', 'Fox', 'Grease', 'Hollow', 'Jinx', 'Judge', 'Kid', 'Lark', 'Latch', 'Lucky', 'Magpie', 'Monk', 'Moth', 'Needles', 'Nickel', 'Patch', 'Pepper', 'Queenie', 'Rabbit', 'Reno', 'Rook', 'Rust', 'Saint', 'Scratch', 'Shiv', 'Smoke', 'Snake', 'Socks', 'Stitch', 'Tack', 'Tallboy', 'Termite', 'Trey', 'Tuesday', 'Viper', 'Wire', 'Wolf', 'Yonder', 'Zero'];
const RAIDER_IDLE = ["This block's picked clean.", "Keep it down, they can hear you.", 'I told you, nothing on 9th.', "Where's the rest of the crew?", "I'm so sick of canned peaches.", "Somebody's been through here.", 'Watch the windows.', 'We should have gone north.'];
// What the Reverend has to say from the front of the church, to the people on his side of it.
// The Reverend's sermons. Each one is preached right through, a line at a time, in order; then a breath, and the next one.
const SERMONS_REV = [
  [
    'Good morning, church. I said good morning, church. There it is. You are still here, and so am I.',
    'I want to talk to you this morning about the valley. Not the one out there past the mill. The one in the Psalm.',
    'Yea, though I walk through the valley of the shadow of death. You know the words. Your grandmother knew them.',
    'Now notice he does not say he lives in the valley. He does not say he set up camp there. He says he walks through it.',
    'Through it, church. Walking means you are going somewhere. Walking means there is another side.',
    'I have seen this valley fill up with smoke. I have seen the road to Esperance go dark. I have buried more of you than I can say.',
    'And still every morning that gate opens, and somebody goes out, and somebody comes back. That is walking. That is through.',
    'I will fear no evil. Not because there is none. Lord knows there is plenty of it walking around out there.',
    'I will fear no evil, for thou art with me. That is the whole of it. Not that it is safe. That we are not alone in it.',
    'So when you go up on that wall tonight, and the dark comes in off the river, you say it to yourself. Through. Not in. Through.',
    'Somebody give me an amen. Thank you. Now somebody give one to the person on the wall right now who cannot hear us.',
  ],
  [
    'I want to tell you about Leon Calloway. Some of you knew him. Most of you heard him before you ever saw him.',
    'Leon sang in that choir for thirty years. Bass. You could feel it in the boards under your feet.',
    'When the sirens started, Leon did not run for the hills. Leon walked up and down Mill Street knocking on doors.',
    'He got the Pruitt children out. He got old Mrs. Abernathy out in a shopping cart, God love her, cursing him the whole way.',
    'Leon did not make it back to this house. But eleven people did, because he knocked.',
    'I am not going to stand up here and tell you that was fair. It was not fair. I have been angry about it with the Lord, and He can take it.',
    'But I will tell you what it was. It was faithful. Leon was faithful in the small thing. A knock on a door.',
    'You do not have to do the big thing. You do not have to save the city. Nobody in this room is saving the city.',
    'You just have to knock. Carry the water. Share the beans. Walk the stranger to the gate.',
    'Somebody sing for Leon tonight. Low, the way he did. I will start it if nobody else will, and you will all regret it.',
  ],
  [
    'Look at the person next to you. Go on, look at them. They are still here. So are you. Say amen.',
    'Now some of you are looking at somebody you do not like very much. I see you. The Lord sees you too.',
    'This house has always had people in it who did not care for each other. That is called a church.',
    'Before all this you could avoid a man. Cross the street. Find another pew. Pretend you did not see him at the store.',
    'There is no other street now. There is this yard, and that wall, and the people between them.',
    'The man you cannot stand might be the man who pulls you up the ladder when they come over the wall.',
    'Love your neighbour. It does not say like him. It does not say agree with him about the water ration.',
    'It says love him. And love, church, is mostly showing up. Mostly it is just showing up again.',
    'So this week I want you to do one kind thing for somebody you would rather not. Just one. I will be asking.',
    'And I will know if you lie to me, because Sister Ruth sees everything and she tells me all of it.',
  ],
  [
    'Weeping may endure for a night. I know, church. I know. It has been a long night.',
    'It has been a night with no streetlights and no phone that rings and no news that is good.',
    'Some of you have not slept right since it started. Some of you sleep in your boots. I sleep in mine.',
    'But I want you to hear the rest of that verse, because people always stop halfway. Joy cometh in the morning.',
    'Now it does not say what time. It does not give you an hour. I have asked. He does not give the hour.',
    'But it says morning. It says it comes. Not maybe. Not if the wall holds. It comes.',
    'And I have seen it, church. I have seen it in this yard. A baby born in the back room in the middle of all this.',
    'I saw it when the Okafors walked in through that gate after nine days on the road, all six of them.',
    'Every morning that sun comes up over that ridge and finds us still here, that is a down payment on joy.',
    'So you weep tonight if you need to. There is no shame in it in this house. But you hold on for the morning.',
  ],
  [
    'They took the city. I am not going to pretend they did not. You have all seen it from the wall.',
    'They took the bridges and the hospitals and the high rises downtown that we never could afford to live in anyway.',
    'But hear me. They did not take the valley. And they did not take this house.',
    'This church was built by people who came up from the south with nothing in their pockets.',
    'They cut those beams by hand. They raised that roof on Saturdays, after a full week at the mill.',
    'They were told they could not, and they did it anyway, a board at a time. This house has never been easy.',
    'So when somebody tells you it is over, you tell them about the boards. A board at a time.',
    'A sandbag at a time. A meal at a time. A night on the wall at a time. That is how a people is kept.',
    'We are not the last of anything, church. We are the first of whatever comes next. Write that down.',
    'And when they tell the story of this valley, I want them to say the light at Carver Yard never once went out.',
  ],
  [
    'Let us pray. Heads down if you are able. Eyes open if you are on watch. He will understand.',
    'Lord, we come to you tired. You know that already. We are tired in our backs and tired in our hearts.',
    'We thank you for the water in the well and the beans in the pot. We thank you for every soul that came through that gate.',
    'We hold up to you the ones out on the road tonight. Keep them off the main streets. Keep their feet quiet.',
    'We hold up the ones on the wall. Steady their hands. Keep their eyes sharp. Bring every one of them down in the morning.',
    'We hold up the ones we lost. We do not understand it. We are not going to pretend we do.',
    'Do not let us harden, Lord. That is my prayer for this house. Do not let what is outside the wall get inside of us.',
    'Let us still open the gate. Let us still feed who comes. Let us still bury who falls, with their name said out loud.',
    'And when this is over, if it is ever over, let us walk out of this valley the same people who walked into it. Only stronger.',
    'Say it with me now. We feed who comes. We bury who falls. We keep the light on. Amen.',
  ],
];
// Kill this many of a settlement's people inside its wall within this many seconds of play, and you are barred from it for good.
const SPREE_KILLS = 3, SPREE_WINDOW = 300;
const RAIDER_BREAK = ['Forget this!', "I'm out!", 'Not worth it!', 'Go, go, go!'];
// Damage a second, on average, between a raid and the people it is fighting, whatever the gun (twice this on a hit, half the time).
const RAID_DPS = { raider: 7, guard: 9, folk: 5 };
const RAID_CREW = ['gunman', 'shotgun', 'rusher', 'gunman', 'scav', 'gunner', 'gunman', 'bomber', 'rusher', 'marksman', 'scav', 'shotgun'];
const RAID_BARKS = ['Stores first! Then we go!', 'Grab what you can carry!', 'Keep them off me!', "Don't stop, don't stop!", 'Who has eyes on the stores?', 'Two minutes, then we are gone!'];
const WANDERER_BARKS = ['We keep moving. That is the whole plan.', 'Watch the side streets.', 'Did you hear that?', 'Do not stop here. Not here.', 'How far now?', 'I had a house, you know. Up on Convent.', 'Keep your voice down.', 'Somebody back there was still alive when we left.'];
// People on the road with nobody's wall behind them.
const ROAD_TALK = [
  ['How much further?', 'Further than yesterday.'],
  ['They say the walls are still up at the next settlement.', 'They said that about the last one.'],
  ['Did you see {name} get out?', 'I saw a lot of people not get out.'],
  ['Are you sure about this street?', 'No. Keep walking.'],
  ['We should have stayed.', 'We would be dead.', 'We might be dead anyway.'],
  ['My feet are finished.', 'Then carry them.'],
];
// What people say behind the wall, when the numbers have started going the wrong way.
const DECLINE_TALK = [
  ['How many on the wall last night?', 'Fewer.', 'That is not a number.', 'It is the only one anyone will give me.'],
  ['The Hendersons left this morning.', 'With the kids?', 'With everything.'],
  ['Do you think it holds?', 'It held last time.', 'That is not what I asked.'],
  ['They have stopped fixing the east side.', 'They have stopped having anyone to fix it.'],
  ['I still think we should go.', 'Go where, {name}?', 'Anywhere that still has a full wall.'],
  ['Half the bunks in our row are empty.', 'At least you can get a bunk now.'],
];

const RAIDER_LOOT = { pistol: ['ammo_pistol', 'pistol'], smg: ['ammo_pistol', 'smg'], shotgun: ['ammo_shell', 'shotgun'], rifle: ['ammo_rifle', 'rifle'], sniper: ['ammo_rifle', 'hunting'], lmg: ['ammo_rifle', 'lmg'], axe: [null, 'axe'], bat: [null, 'crowbar'], machete: [null, 'crowbar'], katana: [null, 'axe'], spear: [null, 'crowbar'] };

// How far from its own wall a camp will send anyone.
const PATROL_REACH = 230;
// Where a torch sits on each weapon, along it and under it. Hand weapons and empty hands just hold it at the grip.
// The end of each gun's barrel, in the same arm units as TORCH_MOUNT (from the weapon models in engine/actors.js).
const MUZZLE = { 1: [.66, .0975], 2: [-.62, .09], 3: [-.70, .123], 4: [-.06, .105], 5: [-1.0, .08], 6: [-.82, .093], 7: [-.05, .08] };
const TORCH_MOUNT = { 0: [.98, .1], 1: [.66, .03], 2: [-.22, .02], 3: [-.24, .0], 4: [-.05, .05], 5: [.05, .0], 6: [.1, .0], 7: [.3, .02] };

// How much a camp has to spend it on: what it charges to take you back.
const BAIL_WEALTH = { bryant: 1.6, battery: 1.3, wash: .6, union: 1.2, sheep: 1.1, morning: .9, garvey: .7 };

class NPC {
  constructor(kind, x, y, z, opts = {}) {
    this.kind = kind;
    this.x = x; this.y = y; this.z = z;
    this.yaw = opts.yaw ?? rand() * 6.28;
    this.baseYaw = opts.yaw ?? null;
    this.hp = opts.hp || 180;
    this.bodyHp = this.hp;
    this.maxHp = this.hp;
    this.variant = opts.variant ?? 192;
    this.name = opts.name || pickName();
    this.role = opts.role || null;
    this.camp = opts.camp ?? -1;
    this.campKey = opts.campKey || null;
    this.campName = opts.campName || null;
    this.phase = rand() * 6;
    this.cd = rand();
    this.aim = 0;
    this.dead = false;
    this.part = opts.part || null;
    this.loreId = opts.part ? opts.part.id : null;
    this.title = opts.part ? opts.part.title : opts.title;
    this.kid = !!opts.kid;
    this.setWeapon(opts.weapon);
    this.personaSeed = opts.personaSeed ?? Math.floor(rand() * 1e6);
    // Spawn order changes on reload. Followers retain their seed and may acquire a surname.
    this.personaId = kind === 'clerk' ? `clerk:${this.campKey}:${this.name}` : `p:${this.personaSeed}:${this.name.split(' ')[0]}`;
    this.persona = makePersona(this.personaSeed, this.kid);
    this.task = null;
    this.state = 0;
    this.barkT = 4 + rand() * 18;
    this.dx = 0; this.dz = 0;
    this.moveT = rand() * 4;
    this.speed = this.kid ? 3.2 : 1.8 + rand() * .7;
    this.path = null;
    this.pathI = 0;
    this.tick = Math.floor(rand() * 4);
    this.bed = null;
    this.coolTorch = rand() < .22;   // the odd newer LED torch among the old bulbs
    this.carriesTorch = rand() < .5;
    this.ys = this.yaw;              // the way the body is actually facing, catching up with where it wants to
  }

  setWeapon(w) {
    this.weaponName = w || null;
    this.weaponId = w ? NPC_WEAPON[w] : 0;
    this.gun = w ? NPC_GUNS[w] : null;
    this.weaponLabel = this.gun ? this.gun.label : '';
    this.armed = !!(this.gun && this.gun.range);
  }

  knownTo(player) {
    return this.kind === 'boss' || !!player.dlg.met[this.loreId || this.personaId];
  }

  promptLabel(player) {
    if (!this.knownTo(player)) return 'Talk';
    if (this.state === 7) return `${this.name} is asleep`;
    if (this.kid) return `Talk to ${this.name}`;
    const t = this.title ? `, ${this.title}` : '';
    if (this.doctor || this.kind === 'clerk') return `See ${this.name}${t}`;
    if (this.role) return `Trade with ${this.name}${t}`;
    return `Talk to ${this.name}${t}`;
  }
}

export class NPCs {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.camps = game.layout.camps.map((c) => ({ active: false, npcs: [], guards: [], scanT: rand() * .25, alarmT: 0, gates: c.gates.map((g) => ({ def: g, open: 0, target: 0 })) }));
    this.stock = {};
    this.stockDay = {};
    this.roamTimer = 5;
    this.humans = [];
    this.barkGlobal = 0;
    this.shotsBark = 0;
    this.pathBudget = 0;
    this.followers = [];
    this.lost = [];    // people you knew before all this, at the first settlement you come to, until you have found them (startingGroup)
    this.trail = [];   // where you have walked lately, for your companions to follow
    this.raiders = [];
    this.raidT = 40;
    this.convos = [];
    this.chatT = 1;
    // Scratch space for pathfinding.
    this.pStamp = null;
    this.pFrom = null;
    this.pQueue = null;
    this.pId = 0;
    game.actors.factions = new Float32Array(30);
    // Armbands are cut from whatever cloth there was, and it has faded like everything else.
    game.layout.camps.forEach((c, i) => {
      if (i >= 9) return;
      const l = c.faction[0] * .3 + c.faction[1] * .59 + c.faction[2] * .11;
      game.actors.factions.set(c.faction.map((v) => (l + (v - l) * .62) * .8), (i + 1) * 3);
    });
  }

  // Each trader's own counter: keyed by their stall (or, for one on the road, by them), so two arms dealers in a camp never share stock.
  // What they specialise in is settled the first time and stays with that stall.
  stockFor(campId, role, key) {
    const k = key || `${campId}:${role}`;
    const day = this.g.day;
    const focus = this.stockFocus || (this.stockFocus = {});
    if (!focus[k]) focus[k] = pickFocus(role);
    if (this.stockDay[k] !== day) {
      this.stock[k] = buildStock(role, focus[k]);
      this.stockDay[k] = day;
    }
    return this.stock[k];
  }

  // --- Camp population ------------------------------------------------------------------------
  activateCamp(c) {
    const st = this.camps[c.id];
    if (st.active) return;
    st.active = true;
    // The pair out in front of each gate are part of the camp: they are there when everyone else is, a loaded save included.
    st.freshGates = true;
    const sim = this.g.campSim, S = sim.state[c.id];
    if (!c.poiBy) {
      c.poiBy = {};
      // The bar's places are handed out by the bar (startTask), to adults only: never picked as just any seat or spot to stand.
      for (const p of c.pois) if (!p.bar) (c.poiBy[p.kind] || (c.poiBy[p.kind] = [])).push(p);
      // Every bed is somewhere to sit too, while nobody is in it: on the foot of it or along a side, wherever the plan found room.
      for (const p of c.poiBy.sleep || []) p.edges = (p.seats || []).map((q) => ({ x: q.x, z: q.z, kind: 'sit', yaw: q.yaw, seat: true, bed: p }));
      const h = c.hall;
      c.hallEdges = h ? (c.poiBy.sleep || []).filter((p) => p.x > h.x0 && p.x < h.x1 + 1 && p.z > h.z0 && p.z < h.z1 + 1).flatMap((p) => p.edges) : [];
      this.upstairs(c);
    }
    for (const p of c.pois) { p.by = null; if (p.edges) for (const e of p.edges) e.by = null; }
    for (const p of c.upPois || []) { p.by = null; for (const e of p.edges) e.by = null; }
    if (c.drill) { c.drill.cmd.by = null; for (const q of c.drill.ranks) q.by = null; }
    for (const p of c.hallPois || []) p.by = null;
    for (const p of c.hallYard || []) p.by = null;
    for (const p of c.hallQueue || []) p.by = null;
    for (const p of (c.bar && c.bar.pois) || []) p.by = null;
    const add = (n) => { n.camp = c.id; n.campKey = c.key; n.campName = c.name; st.npcs.push(n); this.list.push(n); return n; };
    const beds = (c.poiBy.sleep || []).slice().sort(() => rand() - .5);
    let bedI = 0;
    const giveBed = (n) => { if (bedI < beds.length) n.bed = beds[bedI++]; };
    // A fallen camp has nobody left. Its gates hang open.
    if (S.status === 'overrun' || S.status === 'resettling') {
      for (const gate of st.gates) { gate.broken = true; gate.ruinOpen = true; }
      if (S.status === 'resettling') {
        for (let i = 0; i < 24; i++) {
          const p = pickOf(c.pois);
          const n = add(new NPC('resident', p.x, STREET_Y, p.z, { weapon: pickOf(c.folkWeapons), variant: wardrobeRow(c.wardrobe), hp: 220 }));
          giveBed(n);
        }
      }
      return;
    }
    for (const gate of st.gates) { gate.ruinOpen = false; gate.broken = S.breaches.some((b) => b.side === gate.def.side && Math.abs(b.tc - gate.def.tc) < 9); }
    const lore = LORE[c.key];
    const cast = lore.cast;
    const row = (kinds) => wardrobeRow(kinds);
    const alive = (m) => m && !sim.dead[m.id] && !sim.refugees.some((r) => r.id === m.id);
    const byRole = (r, used) => cast.find((m) => m.role === r && alive(m) && !used.has(m.id));

    // Leader
    let leader = cast.find((m) => m.role === 'leader');
    if (!alive(leader)) leader = cast.find((m) => alive(m) && m.role === 'captain') || null;
    if (leader) add(new NPC('boss', c.boss.x + .5, STREET_Y, c.boss.z + .5, { name: leader.name, part: leader, weapon: leader.weapon, variant: fixedRow(leader.wardrobe, `${c.key}:${leader.id}`), hp: 600, yaw: 0, title: leader.role === 'leader' ? undefined : 'Acting Leader' }));
    else add(new NPC('boss', c.boss.x + .5, STREET_Y, c.boss.z + .5, { weapon: pickOf(c.guardWeapons), variant: row(c.wardrobe), hp: 500, yaw: 0, title: 'Acting Leader' }));
    // The town hall. Whoever keeps the books keeps them from behind the table, whatever is going on outside.
    if (!S.clerkName) S.clerkName = pickName();
    add(new NPC('clerk', c.clerk.x, STREET_Y, c.clerk.z, { name: S.clerkName, campKey: c.key, weapon: 'pistol', variant: row(c.wardrobe), hp: 500, yaw: c.clerk.yaw || 0, title: 'Town Clerk' }));
    // Traders. The first of each trade is someone you may come to know; the rest are just trying to eat.
    const used = new Set();
    if (leader) used.add(leader.id);
    for (const v of c.vendors) {
      const part = byRole(v.role, used);
      if (part) used.add(part.id);
      const seller = add(new NPC('vendor', v.x, STREET_Y, v.z, { role: v.role, name: part ? part.name : pickName(), part: part || null, weapon: part ? part.weapon : pickOf(c.folkWeapons), variant: v.yard ? row(['grease']) : row(part ? [part.wardrobe] : v.doctor ? ['med'] : c.wardrobe), hp: 400, yaw: v.yaw, title: part ? undefined : v.doctor ? 'Doctor' : ROLES[v.role].title }));
      if (v.doctor) seller.doctor = true;
      if (v.yard) seller.mech = v.yard;
      if (v.clinic) seller.clinic = v.clinic;
      seller.stall = v;
      seller.stockKey = `${c.id}:${v.role}:${Math.floor(v.x)},${Math.floor(v.z)}`;
    }
    for (const m of cast) {
      if (used.has(m.id) || !alive(m) || m.role === 'leader') continue;
      if (m.role !== 'captain' && m.role !== 'local') continue;
      const s = c.spots[m.spot || 'plaza'] || c.spots.plaza;
      used.add(m.id);
      add(new NPC('named', s.x + rand() * 2, STREET_Y, s.z + rand() * 2, { name: m.name, part: m, weapon: m.weapon, variant: row([m.wardrobe]), hp: 500, yaw: 0 }));
    }
    for (const r of sim.refugees) {
      if (r.at !== c.id) continue;
      const m = LORE[r.key].cast.find((q) => q.id === r.id);
      const s = c.spots.plaza;
      const n = add(new NPC('named', s.x + 4 + rand() * 8, STREET_Y, s.z + 3 + rand() * 6, { name: m.name, part: m, weapon: m.weapon, variant: row([m.wardrobe]), hp: 400, title: 'Refugee' }));
      n.refugee = true;
    }
    // The gate watch. Every gate has someone on it, day and night.
    for (const s of c.sentries) {
      const sentryN = add(new NPC('sentry', s.x, s.outer ? this.g.world.terrainTop(Math.floor(s.x), Math.floor(s.z)) : STREET_Y, s.z, { weapon: pickOf(c.guardWeapons), variant: row(s.outer ? [c.kit ? c.kit.outer : 'medium'] : [c.kit ? c.kit.inner : 'light']), hp: 400, yaw: s.yaw, title: s.outer ? 'Outer watch' : 'Gate watch' }));
      // The outer watch walk a stretch of the wall's foot, out and back, rather than standing at one spot all day.
      if (s.outer) sentryN.walk = { x: s.x, z: s.z, ax: Math.cos(s.yaw), az: -Math.sin(s.yaw), at: (rand() - .5) * 2 * SENTRY_BEAT, dir: rand() < .5 ? 1 : -1, wait: rand() * 4 };
    }
    // The wall. Only those still alive stand their posts.
    st.guards = [];
    const posts = c.guards.slice().sort(() => rand() - .5).slice(0, Math.max(0, Math.round(S.guards)));
    for (const s of posts) this.postGuard(c, st, s);
    // On the menu the wall is manned for show: more of them up there, half walking it and half standing their post, day or night.
    if (this.showcase) {
      for (const s of posts) if (s.beat && rand() < .7) this.postGuard(c, st, s);
      st.guards.filter((n) => n.beat).forEach((n, i) => { n.holdPost = i % 2 === 0; });
    }
    // Everyone else. One in eight is a child; almost all the rest carry something.
    const count = Math.round(S.folk);
    const adults = [];
    for (let i = 0; i < count; i++) {
      const kid = i % 8 === 0;
      const weapon = kid ? null : rand() < .9 ? pickOf(c.folkWeapons) : null;
      const n = add(new NPC('resident', 0, STREET_Y, 0, { weapon, kid, variant: row(c.wardrobe), hp: kid ? 120 : 220 }));
      if (!kid) adults.push(n);
      // One in twenty or so has a guitar, and plays it when they sit down (see strummers).
      if (!kid && n.personaSeed % 23 === 7) n.guitar = true;
    }
    // Reserve two ordinary residents as musicians before the service roles are assigned.
    for (const n of adults.slice(0, 2)) n.guitar = true;
    // A teacher to every class, there for as long as there are lessons, in the free bed nearest to it.
    for (const q of c.poiBy.teach || []) {
      const n = q.own = adults.pop() || null, far = (b) => Math.hypot(b.x - q.x, b.z - q.z);
      if (!n) continue;
      n.teaches = q; n.home = q;
      if (beds.length) n.bed = beds.splice(beds.reduce((best, b, i) => (far(b) < far(beds[best]) ? i : best), 0), 1)[0];
    }
    // There is always a line at the town hall.
    if (c.hallQueue) for (let k = 0; k < c.hallQueue.length + 3; k++) { const q = adults.pop(); if (q) q.hallQueue = true; }
    if (c.hallPois) for (let k = 0; k < c.hallPois.length * .3; k++) { const q = adults.pop(); if (q) q.hallGoer = true; }
    if (c.hallYard) for (let k = 0; k < c.hallYard.length * .2; k++) { const q = adults.pop(); if (q) q.hallYard = true; }
    // The market has its idlers, working their way from stall to stall and wandering off again.
    const stalls = c.vendors.slice().sort(() => rand() - .5);
    for (let k = 0; k < stalls.length * 1.1; k++) {
      const passing = adults.pop();
      if (passing) { passing.browser = true; passing.home = stalls[k % stalls.length]; }
    }
    // The bar has its regulars, and the guns for hire who wait there to be paid. Those already hired are not replaced for a few days.
    if (c.bar) {
      for (let k = 0; k < c.bar.pois.length * BAR_REGULARS; k++) { const q = adults.pop(); if (q) q.barGoer = true; }
      const taken = (S.hired || []).filter((d) => this.g.day - d < HIRE_RESTOCK_DAYS).length;
      // The bar is where most of them wait. The rest walk the market lanes, looking over the stalls and waiting to be asked.
      const total = BAR_HIRES + MARKET_HIRES - taken;
      for (let k = 0; k < total; k++) {
        const weapon = pickOf(c.guardWeapons), market = k >= BAR_HIRES - Math.min(BAR_HIRES, taken) && stalls.length > 0;
        const n = add(new NPC('resident', 0, STREET_Y, 0, { weapon, variant: row([rand() < .5 ? 'heavy' : 'medium']), hp: 420 }));
        n.hire = { fee: hireFee(weapon) };
        if (market) { const lanes = stalls.filter((v) => v.role !== 'bar' && !v.doctor && !v.yard); n.marketHire = true; n.browser = true; n.home = pickOf(lanes.length ? lanes : stalls); } else n.barGoer = true;
      }
    }
    this.g.jobs.keepGivers(c, st);
    this.holdGround(c, st);
    // Laid up in the tent, and waiting on the bench to be seen.
    if (c.clinic) {
      for (const q of c.clinic.lie) { const n = add(new NPC('resident', q.x, STREET_Y + 1, q.z, { weapon: null, variant: row(c.wardrobe), hp: 160, yaw: q.yaw })); n.patient = { ...q, lie: true }; }
      for (const q of c.clinic.sit) { const n = add(new NPC('resident', q.x, STREET_Y, q.z, { weapon: null, variant: row(c.wardrobe), hp: 180, yaw: q.yaw })); n.patient = { ...q, lie: false }; }
    }
    for (const n of st.npcs) {
      if (n.kind !== 'resident' || n.patient) continue;
      if (!n.bed) giveBed(n);
      if (!n.home) n.home = n.bed || pickOf(c.pois);
      this.startTask(n, c, true);
    }
    // Everybody was already running when you got here.
    if (S.evac) this.evacuate(c, sim.refugeFor(c));
  }

  postGuard(c, st, s) {
    const weapon = s.sniper ? 'sniper' : pickOf(c.guardWeapons);
    const n = new NPC('guard', s.x, s.y, s.z, { name: pickName(), weapon, variant: wardrobeRow([c.kit ? c.kit.guard : 'light']), hp: 620, yaw: s.yaw, title: 'on watch' });
    n.camp = c.id; n.campKey = c.key; n.campName = c.name;
    n.post = s;
    st.npcs.push(n);
    this.list.push(n);
    st.guards.push(n);
    if (s.beat) {
      // Most of the watch walk their side of the wall. Anyone can see who is out there, and how few.
      n.beat = s.beat;
      n.spot = (rand() - .5) * 46;
      n.pauseT = rand() * 8;
      let along = s.beat.lo + rand() * (s.beat.hi - s.beat.lo);
      const gt = c.gates.find((q) => q.side === s.beat.side && Math.abs(along - q.tc) < 10);
      if (gt) along = gt.tc + (along < gt.tc ? -1 : 1) * (11 + rand() * 4);
      if (s.beat.axis === 'x') n.x = along; else n.z = along;
    }
    return n;
  }

  // Someone new takes over a stall whose owner did not make it. Selling is the last job in the world to stay empty.
  replaceVendors(c) {
    const st = this.camps[c.id];
    if (!st.active) return;
    // The books do not keep themselves. Somebody new is behind the table at the town hall by morning.
    if (!st.npcs.some((n) => n.kind === 'clerk' && !n.dead)) {
      const S = this.g.campSim.state[c.id];
      S.clerkName = pickName();
      const n = new NPC('clerk', c.clerk.x, STREET_Y, c.clerk.z, { name: S.clerkName, campKey: c.key, weapon: 'pistol', variant: wardrobeRow(c.wardrobe), hp: 500, yaw: c.clerk.yaw || 0, title: 'Town Clerk' });
      n.camp = c.id; n.campKey = c.key; n.campName = c.name;
      st.npcs.push(n);
      this.list.push(n);
    }
    let filled = 0;
    for (const v of c.vendors) {
      if (st.npcs.some((n) => n.stall === v && !n.dead)) continue;
      const n = new NPC('vendor', v.x, STREET_Y, v.z, { role: v.role, name: pickName(), weapon: pickOf(c.folkWeapons), variant: wardrobeRow(v.yard ? ['grease'] : v.doctor ? ['med'] : c.wardrobe), hp: 400, yaw: v.yaw, title: v.doctor ? 'Doctor' : ROLES[v.role].title });
      n.camp = c.id; n.campKey = c.key; n.campName = c.name;
      n.stall = v;
      if (v.yard) n.mech = v.yard;
      if (v.clinic) n.clinic = v.clinic;
      n.stockKey = `${c.id}:${v.role}:${Math.floor(v.x)},${Math.floor(v.z)}`;
      if (v.doctor) n.doctor = true;
      st.npcs.push(n);
      this.list.push(n);
      filled++;
    }
    if (filled) this.g.campSim.radio(c, filled > 1 ? `${filled} stalls have new people behind the counter this morning.` : 'There is someone new behind the counter at one of the stalls. Be nice to them.');
  }

  // A few people go and put back what got broken.
  // Someone at the job: a resident sent to work at (x, z) who has got there, keeps at it, and is seen to. How fast a thing is put
  // back depends on whether anyone is. Out of sight, the camp's people are not walking about at all, so the job just goes slowly.
  // Returns 1 with someone working, a fraction when nobody can see, and 0 while the crew is still on its way.
  workAt(c, x, z, dt, r = 4.5) {
    const st = this.camps[c.id], g = this.g;
    if (!st.active) return .2;
    for (const n of st.npcs) {
      if (n.dead || n.kind !== 'resident' || !n.task || n.task.kind !== 'work' || !n.arrived || n.alarmed || n.flee) continue;
      if ((n.x - x) ** 2 + (n.z - z) ** 2 > r * r) continue;
      n.task.t = Math.max(n.task.t, 3);
      n.yaw = Math.atan2(x + .5 - n.x, z + .5 - n.z);
      // Hammering at it, if what they are carrying will hammer.
      if (g.time - (n.workSwing || 0) > .8 + rand() * .5) { n.workSwing = g.time; n.swingAt = g.time; }
      return 1;
    }
    return 0;
  }

  // The job is done: whoever was on it is free to go.
  releaseWork(c, x, z) {
    for (const n of this.camps[c.id].npcs) if (n.task && n.task.kind === 'work' && n.task.at && Math.hypot(n.task.at[0] - x, n.task.at[1] - z) < 2) n.task.t = 0;
  }

  sendRepairCrew(c, x, z) {
    const st = this.camps[c.id];
    let sent = 0;
    for (const n of st.npcs) {
      if (n.kind !== 'resident' || n.kid || n.alarmed || n.flee || n.dead || n.state === 7 || (n.x - x) ** 2 + (n.z - z) ** 2 > 60 * 60) continue;
      if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
      // Stood off a few steps, each from their own side, not pressed up against what they are working on.
      const a = rand() * 6.283, off = 3 + rand() * 1.2;
      n.task = { poi: { x: x + .5 + Math.cos(a) * off, z: z + .5 + Math.sin(a) * off, kind: 'work' }, kind: 'work', loose: true, t: 10 + rand() * 6, at: [x, z] };
      n.path = null;
      n.arrived = false;
      if (++sent >= 3) return;
    }
  }

  // The numbers are one thing. If a camp has climbed back, you should see them walking in through the gate, and the gaps on the wall filling up.
  replenish(c, st, S) {
    const P = this.g.player;
    let residents = 0, joining = 0;
    for (const n of st.npcs) if (n.kind === 'resident' && !n.dead) residents++;
    for (const n of this.list) if (n.joining === c.id && !n.dead) joining++;
    const want = Math.round(S.folk) - residents - joining;
    if (want >= 2) this.bringIn(c, Math.min(want, 6));
    // A new face on the watch, as long as nobody sees them appear.
    if (Math.round(S.guards) > st.guards.length) {
      const taken = new Set(st.guards.map((n) => n.post));
      const free = c.guards.filter((s) => !taken.has(s) && this.offCamera({ x: s.x, y: s.y, z: s.z }, Math.hypot(s.x - P.x, s.z - P.z)));
      // New hands go on the wall walk first. The towers are kept by the people already up there.
      const walk = free.filter((q) => !q.gate);
      if (free.length) this.postGuard(c, st, pickOf(walk.length ? walk : free));
    }
  }

  // The gate towers, where the floodlights are, are never left empty for long. When the one up there dies, somebody climbs up to
  // take over after a minute or two, fight or no fight. If the count is short, it is a new recruit.
  manTowers(c, st, S) {
    if (S.status !== 'holding' || S.evac) return;
    const g = this.g, P = g.player, now = g.time, due = st.towerDue || (st.towerDue = new Map());
    for (const s of c.guards) {
      if (!s.gate) continue;
      if (st.guards.some((n) => n.post === s && !n.dead)) { due.delete(s); continue; }
      if (!due.has(s)) { due.set(s, now + 60 + rand() * 60); continue; }
      if (now < due.get(s) || !this.offCamera({ x: s.x, y: s.y, z: s.z }, Math.hypot(s.x - P.x, s.z - P.z))) continue;
      due.delete(s);
      if (Math.round(S.guards) <= st.guards.length) S.guards = Math.min(c.guards.length, st.guards.length + 1);
      const n = this.postGuard(c, st, s);
      if (n && S.op) g.campSim.radio(c, pickOf([`Somebody's back up the ${this.towerSide(c, s)} tower. Light's manned.`, `${n.name} is taking the ${this.towerSide(c, s)} tower.`, `We've got eyes on the ${this.towerSide(c, s)} gate again.`]));
    }
  }

  towerSide(c, s) {
    const dx = s.x - c.cx, dz = s.z - c.cz;
    return Math.abs(dx) / (c.x1 - c.x0) > Math.abs(dz) / (c.z1 - c.z0) ? (dx < 0 ? 'west' : 'east') : (dz < 0 ? 'north' : 'south');
  }

  bringIn(c, count) {
    const g = this.g, w = g.world, gates = c.gates;
    if (!gates.length) return;
    const q = pickOf(gates), ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const out = 22 + rand() * 12, x = q.cx + ox * out + (rand() - .5) * 8, z = q.cz + oz * out + (rand() - .5) * 8, kid = rand() < .12;
      const m = new NPC('wanderer', x, w.terrainTop(x, z), z, { weapon: kid ? null : pickOf(c.folkWeapons), kid, variant: wardrobeRow(c.wardrobe), hp: kid ? 120 : 220, title: `Heading for ${c.name}` });
      m.dest = c.id;
      m.joining = c.id;
      m.flank = rand() * 6.283;
      m.fromCamp = -1;
      m.gateTo = { camp: c.id, def: q };
      this.unstick(m);
      this.list.push(m);
    }
  }

  // A crew going out to hit them first: you can watch them leave.
  sortie(c) {
    const q = pickOf(c.gates);
    if (!q) return;
    const gate = this.camps[c.id].gates.find((k) => k.def === q);
    if (gate) gate.admitT = 6;
    const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
    this.addCrew(c, q.cx + ox * 12, q.cz + oz * 12, 30, 6 + Math.floor(rand() * 5), false);
  }

  // People who stay put are obstacles like any other: routes go round them, and errands stay off their feet.
  holdGround(c, st) {
    st.held = [];
    for (const n of st.npcs) {
      if (n.kind !== 'vendor' && n.kind !== 'boss' && n.kind !== 'named' && n.kind !== 'sentry' && n.kind !== 'clerk') continue;
      const cx = (Math.floor(n.x) - c.x0) >> 1, cz = (Math.floor(n.z) - c.z0) >> 1;
      if (cx >= 0 && cz >= 0 && cx < c.navW && cz < c.navD) {
        const k = cx + cz * c.navW;
        if (!c.nav[k]) { c.nav[k] = 1; st.held.push(k); }
      }
      for (const p of c.pois) if (!p.by && (p.x - n.x) ** 2 + (p.z - n.z) ** 2 < 3.2) p.by = n;
    }
  }

  deactivateCamp(c) {
    const st = this.camps[c.id];
    if (!st.active) return;
    st.active = false;
    this.strumSet?.[c.id]?.clear();
    for (const k of st.held || []) c.nav[k] = 0;
    st.held = [];
    const gone = new Set(st.npcs.filter((n) => n.kind !== 'follower'));
    this.list = this.list.filter((n) => !gone.has(n));
    st.npcs = [];
    st.guards = [];
    this.list = this.list.filter((n) => !(n.squad && n.squad.gate && n.squad.camp === c));
    for (const g of st.gates) { g.open = 0; g.target = 0; g.jamT = 0; }
    st.hot = null;
  }

  // --- Daily life -----------------------------------------------------------------------------
  scheduleKind(n) {
    const t = this.g.tod, r = rand();
    const night = t > .88 || t < .22, evening = t >= .72 && t <= .88, morning = t >= .22 && t < .34;
    if (n.kid) {
      if (night) return r < .9 ? 'sleep' : 'sit';
      if (evening) return r < .5 ? 'sit' : r < .8 ? 'play' : 'sleep';
      return r < .45 && inLessons(t) ? 'class' : r < .85 ? 'play' : 'sit';
    }
    // After dark most people are in bed. The rest drift to the stalls, where a lot of what changes hands at that hour isn't on the counter.
    if (night) return r < .66 ? 'sleep' : r < .8 ? 'warm' : r < .88 ? 'sit' : r < .95 ? 'market' : 'talk';
    // Anyone not at work would mostly rather sit somewhere than walk about: a step, a crate, a bench, the end of a bed.
    if (evening) return r < .34 ? 'sit' : r < .48 ? 'market' : r < .62 ? 'talk' : r < .76 ? 'warm' : r < .78 ? 'stroll' : r < .82 ? 'hall' : r < .9 ? 'shop' : 'sleep';
    if (morning) return r < .16 ? 'shop' : r < .46 ? 'sit' : r < .54 ? 'warm' : r < .57 ? 'stroll' : r < .87 ? 'work' : r < .91 ? 'hall' : 'talk';
    if (r < .29) return 'work';
    if (r < .37) return 'farm';
    if (r < .44) return 'shop';
    if (r < .57) return 'talk';
    if (r < .84) return 'sit';
    if (r < .87) return 'hall';     // in at the town hall: a seat, a queue, somebody to argue with
    if (r < .91) return 'stroll';   // down the lanes, or round the houses, for no reason they could tell you
    if (r < .94) return 'sleep';    // a nap: it was a long night on the wall
    if (r < .97) return 'warm';
    if (r < .99) return 'mourn';
    return 'stand';
  }

  // Upstairs in the walk-ups. Every floor of a rowhouse has the beds the ground floor has (camps.js), so the same places to sleep, and to
  // sit on the end of a bed, a floor or three up: in at the door, along the front of the room and up the switchback in the back corner.
  // Added after the ground floor's, so nothing already handed out by its place in the list moves.
  upstairs(c) {
    const sleep = c.poiBy.sleep;
    if (!sleep) return;
    const ground = sleep.slice();
    for (const p of c.parts) {
      // Up on a stack of containers there is one room, at the head of an outside stair (outposts.js).
      if (p.loft) {
        const way = loftWay(p), b = { ...p.loft, edges: [], up: { st: { way, inside: { x: way[0], z: way[2] } }, f: 1, y: STREET_Y + RISE } };
        sleep.push(b); (c.upPois || (c.upPois = [])).push(b);
        continue;
      }
      if (p.t !== 'rowhouse' || !(p.floors > 1) || (p.face !== 'S' && p.face !== 'N')) continue;
      const W = p.x1 - p.x0 + 1, D = p.z1 - p.z0 + 1, S = p.face === 'S', sd = p.sd || 1, flats = p.refit === true;
      if (W < 8 || D < 9) continue;
      // (u, v): across the front and back from it, as the builder lays the house out, to the world. cv: the line people take along the front
      // of the room. The new settlements' (refuge.js) are a block higher to the storey, and laid out from the back.
      const st = flats ? { rise: RISE, cv: (D + 4) / 2, by: W - 3.6, back: twoBeds(W, D), v: S ? (z) => z - p.z0 : (z) => p.z1 + 1 - z, at: S ? (u, v) => [p.x0 + u, p.z0 + v] : (u, v) => [p.x1 + 1 - u, p.z1 + 1 - v] }
        : { rise: 5, cv: sd + 1.6, sa: W - 5, sb: D - 7, at: S ? (u, v) => [p.x0 + u, p.z1 + 1 - v] : (u, v) => [p.x1 + 1 - u, p.z0 + v] };
      const [ix, iz] = flats ? st.at(2, D - 2.9) : st.at(p.door + (p.dw || 2) / 2, st.cv);
      st.inside = { x: ix, z: iz };
      const mine = ground.filter((q) => q.x > p.x0 && q.x < p.x1 + 1 && q.z > p.z0 && q.z < p.z1 + 1);
      for (let f = 1; f < p.floors; f++) if (!flats || f !== p.wake) for (const q of mine) {
        const up = { st, f, y: STREET_Y + f * st.rise };
        const b = { x: q.x, z: q.z, kind: 'sleep', yaw: q.yaw, up };
        b.edges = (q.edges || []).map((e) => ({ x: e.x, z: e.z, kind: 'sit', yaw: e.yaw, seat: true, bed: b, up }));
        sleep.push(b); (c.upPois || (c.upPois = [])).push(b);
      }
    }
  }

  // From just inside a walk-up's door to (x, z) on floor f, as x, y, z triples: along the front of the room to the foot of the stairs,
  // half a flight up the lane against the side wall, across the landing, the other half up the room side onto the floor above, as many
  // times as it takes, then back along the front of that floor and in to the place. Down is the same, backwards.
  stairWay(st, f, x, z) {
    if (st.way) return [...st.way, x, STREET_Y + RISE, z];
    const { at, sa, sb, cv } = st, pts = [st.inside.x, STREET_Y, st.inside.z];
    const pt = (u, v, y) => { const [px, pz] = at(u, v); pts.push(px, y, pz); };
    if (st.rise === RISE) {
      // Straight ahead from the door: three steps up against the side wall to a landing across the back, and three more the other way.
      for (let k = 0; k < f; k++) {
        const y = STREET_Y + k * RISE;
        pt(2, 6.4, y);
        for (let s = 1; s <= 3; s++) { pt(2, 7 - s + .14, y + s - 1); pt(2, 7 - s - .14, y + s); }
        pt(2, 2, y + 3); pt(4, 2, y + 3);
        for (let s = 1; s <= 3; s++) { pt(4, 2 + s - .14, y + s + 2); pt(4, 2 + s + .14, y + s + 3); }
        pt(4, 6.4, y + RISE);
      }
      pts.push(...this.wayIn(st, STREET_Y + f * RISE, x, z));
      return pts;
    }
    pt(sa + 3, cv, STREET_Y);
    // Each step is taken at its edge, a block up at a time, rather than walked as a slope through the steps.
    for (let k = 0; k < f; k++) {
      const y = STREET_Y + k * 5;
      pt(sa + 3, Math.max(cv, sb + .5), y);
      for (let s = 1; s <= 3; s++) { pt(sa + 3, sb + s - .14, y + s - 1); pt(sa + 3, sb + s + .14, y + s); }
      pt(sa + 3, sb + 4.9, y + 3); pt(sa + 1, sb + 4.9, y + 3);
      pt(sa + 1, sb + 4.14, y + 3); pt(sa + 1, sb + 3.86, y + 4); pt(sa + 1, sb + 3.14, y + 4); pt(sa + 1, sb + 2.86, y + 5);
      pt(sa + 1, sb + .5, y + 5);
      if (k + 1 < f) pt(sa + 3, sb + .5, y + 5);
    }
    const y = STREET_Y + f * 5, [, cz] = at(0, cv);
    pt(sa + 1, cv, y);
    pts.push(x, y, cz, x, y, z);
    return pts;
  }

  // On a floor of one of the new B.S.R.C.'s blocks, from the head of the stairs: along to the side of the bed in front and in, or between
  // it and the stairs to the one at the back.
  wayIn(st, y, x, z) {
    const pts = [], pt = (u, v) => { const [px, pz] = st.at(u, v); pts.push(px, y, pz); };
    if (st.back && st.v(z) < 3.4) { pt(7, st.cv); pt(7, 3.5); } else pt(st.by, st.cv);
    pts.push(x, y, z);
    return pts;
  }

  // From where they are on a floor to another place on it: out to the front of the room, along it, and in.
  acrossFloor(n, poi) {
    const st = poi.up.st, y = n.floorY;
    // Up on a stack it is all the one small room.
    if (st.way) { n.climb = { pts: [poi.x, y, poi.z], i: 0, up: poi.up, poi }; return; }
    const [, cz] = st.at(0, st.cv);
    if (st.rise === RISE) {
      const out = this.wayIn(st, y, n.x, n.z), pts = [];
      for (let i = out.length - 6; i >= 0; i -= 3) pts.push(out[i], out[i + 1], out[i + 2]);
      n.climb = { pts: [...pts, ...this.wayIn(st, y, poi.x, poi.z)], i: 0, up: poi.up, poi };
      return;
    }
    n.climb = { pts: [n.x, y, cz, poi.x, y, cz, poi.x, y, poi.z], i: 0, up: poi.up, poi };
  }

  // Up to a place upstairs, from inside the door.
  goUp(n, poi) {
    n.climb = { pts: this.stairWay(poi.up.st, poi.up.f, poi.x, poi.z), i: 0, up: poi.up, poi };
    n.path = null;
  }

  // Back down from wherever they are upstairs to inside the door, before going anywhere else.
  goDown(n) {
    const A = n.upAt;
    // Moved off somewhere by something else while they were up there: they are simply down again.
    if (!A || Math.hypot(n.x - A.st.inside.x, n.z - A.st.inside.z) > 24) { n.floorY = 0; n.upAt = null; n.y = STREET_Y; n.climb = { pts: [n.x, STREET_Y, n.z], i: 0, up: null }; n.arrived = false; n.path = null; return; }
    const w = this.stairWay(A.st, A.f, n.x, n.z), pts = [];
    for (let i = w.length - 3; i >= 0; i -= 3) pts.push(w[i], w[i + 1], w[i + 2]);
    n.climb = { pts, i: 0, up: null };
    n.arrived = false; n.path = null;
  }

  // Walking a fixed way through a building, off the walking grid: up and down the steps, at a walk.
  climbStep(n, dt) {
    const R = n.climb, P = R.pts;
    let left = Math.min(n.speed, 2.4) * dt;
    n.phase += left * 2.1; n.state = .7;
    while (left > 0 && R.i < P.length) {
      const dx = P[R.i] - n.x, dy = P[R.i + 1] - n.y, dz = P[R.i + 2] - n.z, d = Math.hypot(dx, dz, dy * .6);
      if (Math.abs(dx) + Math.abs(dz) > .02) n.yaw = Math.atan2(dx, dz);
      if (d <= left) { n.x = P[R.i]; n.y = P[R.i + 1]; n.z = P[R.i + 2]; left -= d; R.i += 3; continue; }
      n.x += dx / d * left; n.y += dy / d * left; n.z += dz / d * left; left = 0;
    }
    if (R.i < P.length) return;
    n.climb = null; n.path = null;
    const t = n.task;
    if (R.up) {
      n.floorY = R.up.y; n.upAt = R.up;
      // Only there if this is still where they mean to be: if their plans changed on the way up, they come back down.
      n.arrived = !!(t && t.poi === R.poi);
      if (n.arrived) { if (R.poi.yaw !== undefined) n.yaw = R.poi.yaw; n.state = POSE[t.kind] ?? 0; }
    } else { n.floorY = 0; n.upAt = null; n.y = STREET_Y; n.arrived = false; }
  }

  // Who is playing a guitar in a settlement right now: never more than a few at once, so it stays something you come across.
  strummers(c) {
    const all = this.strumSet || (this.strumSet = {}), S = all[c.id] || (all[c.id] = new Set());
    for (const m of S) if (m.dead || !m.task || !m.task.strum || m.camp !== c.id) S.delete(m);
    return S;
  }

  // People mostly keep to their own part of town, which keeps every quarter of the camp busy.
  freePoi(c, kind, n) {
    const list = c.poiBy[kind];
    if (!list || !list.length) return null;
    const home = n && n.home;
    // A bed is taken while somebody sleeps in it or sits on the end of it.
    const busy = (p) => p.by || (p.edges && p.edges.some((e) => e.by));
    // Now and then a seat is the end of a bed near home that nobody is in.
    const day = this.g.tod > .25 && this.g.tod < .85;
    if (kind === 'sit' && home && c.poiBy.sleep && rand() < (day ? .55 : .2)) {
      let best = null, bd = 1e12;
      for (const p of c.poiBy.sleep) {
        if (busy(p) || !p.edges || !p.edges.length) continue;
        const d = ((p.x - home.x) ** 2 + (p.z - home.z) ** 2) * (1 + rand() * 3);
        if (d < bd) { bd = d; best = p; }
      }
      if (best && bd < 1600) return best.edges[Math.floor(rand() * best.edges.length)];
    }
    // Company is found close to home. Errands and odd jobs take people all over.
    if (kind === 'talk' && rand() < .7) {
      // Somebody is already talking there: go and join them, rather than stand alone at a spot waiting for company.
      let best = null, bd = 1e12;
      for (const p of list) {
        if (p.by || !list.some((q) => q !== p && q.by && Math.abs(q.x - p.x) < 3.6 && Math.abs(q.z - p.z) < 3.6)) continue;
        const d = home ? ((p.x - home.x) ** 2 + (p.z - home.z) ** 2) * (1 + rand() * 4) : rand();
        if (d < bd) { bd = d; best = p; }
      }
      if (best) return best;
    }
    const wander = !home || rand() < (kind === 'talk' || kind === 'sit' ? .05 : .14);
    if (wander) {
      for (let k = 0; k < 18; k++) {
        const p = list[Math.floor(rand() * list.length)];
        if (!busy(p)) return p;
      }
      return null;
    }
    // Close to home, with enough luck in it that nobody picks the same seat every time.
    let best = null, bd = 1e12;
    for (const p of list) {
      if (busy(p)) continue;
      const d = ((p.x - home.x) ** 2 + (p.z - home.z) ** 2) * (1 + rand() * 3);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // Somewhere nearby to be, for when nothing specific is free.
  nearbySpot(c, n) {
    const home = n.home || c.spots.plaza;
    let best = null, bd = 1e12;
    for (let k = 0; k < 6; k++) {
      const p = c.pois[Math.floor(rand() * c.pois.length)];
      if (p.kind === 'sleep' || p.bar) continue;
      const d = (p.x - home.x) ** 2 + (p.z - home.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    best = best || c.spots.plaza;
    const x = best.x + (rand() - .5) * 6, z = best.z + (rand() - .5) * 6, b = c.bar;
    // Children are kept out of the bar, its porch and its yard.
    if (n.kid && b && x > b.x0 - 1 && x < b.x1 + 2 && z > b.z0 - 1 && z < b.z1 + 2) return { x: c.spots.plaza.x, z: c.spots.plaza.z, kind: 'stand' };
    return { x, z, kind: 'stand' };
  }

  // Anywhere in the camp at all: a corner of it nobody in particular is sitting in.
  // Most of the time down one of the market lanes, the way people go when they are going nowhere in particular; otherwise a drift round
  // the fires, tables and doorsteps near home.
  strollSpot(c, n) {
    const r = rand();
    if (c.lanes && c.lanes.length && r < .6) {
      const len = (l) => l.x1 - l.x0 + l.z1 - l.z0 + 1;
      let t = rand() * c.lanes.reduce((a, l) => a + len(l), 0), l = c.lanes[0];
      for (const q of c.lanes) { t -= len(q); if (t <= 0) { l = q; break; } }
      const a = rand(), side = (rand() - .5) * 5;
      return l.along === 'z' ? { x: l.x0 + .5 + side, z: l.z0 + a * (l.z1 - l.z0) + .5, kind: 'stand' } : { x: l.x0 + a * (l.x1 - l.x0) + .5, z: l.z0 + .5 + side, kind: 'stand' };
    }
    const home = n && n.home;
    if (home && c.poiBy) {
      const near = [...(c.poiBy.sit || []), ...(c.poiBy.talk || []), ...(c.poiBy.stand || [])];
      for (let k = 0; near.length && k < 10; k++) {
        const p = near[Math.floor(rand() * near.length)];
        if ((p.x - home.x) ** 2 + (p.z - home.z) ** 2 > 28 * 28) continue;
        return { x: p.x + (rand() - .5) * 7, z: p.z + (rand() - .5) * 7, kind: 'stand' };
      }
    }
    for (let k = 0; k < 8; k++) {
      const p = c.pois[Math.floor(rand() * c.pois.length)];
      if (!p || p.kind === 'sleep') continue;
      return { x: p.x + (rand() - .5) * 9, z: p.z + (rand() - .5) * 9, kind: 'stand' };
    }
    return { x: c.spots.plaza.x + (rand() - .5) * 20, z: c.spots.plaza.z + (rand() - .5) * 20, kind: 'stand' };
  }

  // The next stall along, never the one they just left. Near enough to wander to, with room to stand.
  nextStall(c, n, instant) {
    const from = instant ? n.home || c.spots.plaza : n;
    const ox = from.x, oz = from.z;
    let best = null, bd = 1e12;
    for (let k = 0; k < 7; k++) {
      const v = c.vendors[Math.floor(rand() * c.vendors.length)];
      if (v === n.stall || v.browse.every((p) => p.by) || (this.g.shutters && this.g.shutters.closedStall(c, v.x, v.z))) continue;
      const d = (v.x - ox) ** 2 + (v.z - oz) ** 2;
      if (d < bd) { bd = d; best = v; }
    }
    if (!best) return null;
    n.stall = best;
    const free = best.browse.filter((p) => !p.by);
    return free[Math.floor(rand() * free.length)];
  }

  // Standing round one of the camp's fires, just outside the ring of benches, facing in: hands out to it, talking over it.
  fireSpot(c) {
    const fires = c.fires.filter((f) => !f.out && !f.small && !f.hearth);
    for (let t = 0; t < 8 && fires.length; t++) {
      const f = pickOf(fires), a = rand() * 6.283, r = 4.6 + rand() * .9;
      const x = f.x + .5 + Math.cos(a) * r, z = f.z + .5 + Math.sin(a) * r;
      const ci = ((Math.floor(x) - c.x0) >> 1) + ((Math.floor(z) - c.z0) >> 1) * c.navW;
      if (ci < 0 || ci >= c.nav.length || c.nav[ci]) continue;
      return { x, z, kind: 'warm', yaw: Math.atan2(f.x + .5 - x, f.z + .5 - z), fire: f };
    }
    return null;
  }

  // Hanging around near a stall, for when there is no room at the counter itself.
  marketSpot(c) {
    const open = this.g.shutters ? c.vendors.filter((q) => !this.g.shutters.closedStall(c, q.x, q.z)) : c.vendors;
    const v = open.length ? pickOf(open) : null;
    const p = v ? pickOf(v.browse) : c.spots.market;
    return { x: p.x + (rand() - .5) * 7, z: p.z + (rand() - .5) * 7, kind: 'market' };
  }

  startTask(n, c, instant) {
    if (n.kind === 'follower') { this.companionTask(n, c); return; }
    // Someone just milling about the market keeps milling: on to the next stretch of stalls, up or down, more often than not.
    const milling = n.task && n.task.kind === 'market' && n.task.loose && rand() < .7;
    if (n.task && n.task.poi) { if (n.task.poi.by === n) n.task.poi.by = null; }
    n.stuckT = 0; n.stuckN = 0; n.lastX = n.x; n.lastZ = n.z;
    // A killer loose in the place: everyone who lives here gets indoors, onto a bed or a seat out of the way, and stays down there until
    // the siren stops.
    if (n.kind === 'resident' && this.hunting(c.id)) {
      // A bed, a seat in the bar or the hall, any seat or bench, a workbench or a desk; and failing all of that, down where they stand.
      // Already up the stairs of a walk-up, where they are is as good a place as any.
      const was = n.task && n.task.poi, here = n.floorY && n.arrived && was && was.up && was.up.y === n.floorY && !was.by ? was : null;
      const spot = here || (n.bed && (!n.bed.by || n.bed.by === n) ? n.bed : this.freePoi(c, 'sleep', n))
        || (c.bar && c.bar.pois.find((q) => !q.by && q.kind === 'sit')) || (c.hallPois || []).find((q) => !q.by && q.kind === 'sit')
        || this.freePoi(c, 'sit', n) || this.freePoi(c, 'work', n) || this.freePoi(c, 'class', n);
      n.task = { poi: spot || { x: n.x, z: n.z, kind: 'cower' }, kind: 'cower', loose: !spot, t: 40 + rand() * 30, hide: true };
      if (spot) spot.by = n;
      n.path = null; n.pathI = 0; n.arrived = !spot || spot === here;
      if (spot && spot === here) n.state = POSE.cower ?? n.state;
      return;
    }
    let kind = milling ? 'market' : this.scheduleKind(n);
    const tod = this.g.tod;
    const wet = this.g.weather && this.g.weather.rain > .3;
    // Whoever teaches is at the board from the first lesson to the last, whatever the weather. Where they have gone, or been killed, the
    // place takes one adult off ordinary duties.
    const q = !inLessons(tod) || n.kid ? null : n.teaches ? (this.campPanic(c) ? null : n.teaches)
      : !n.browser && !n.hire && !n.hallGoer && !n.hallQueue && !n.hallYard && (kind === 'work' || kind === 'talk') && c.poiBy.teach?.find((p) => !p.by && !(p.own && p.own.hp > 0 && p.own.camp === c.id));
    if (q && (!q.by || q.by === n)) {
      n.task = { poi: q, kind: 'teach', loose: false, t: (LESSONS[1] - tod) * 1500 + rand() * 20 };
      q.by = n; n.path = null; n.pathI = 0; n.arrived = false;
      if (instant) { n.x = q.x; n.z = q.z; n.yaw = q.yaw; n.arrived = true; }
      return;
    }
    if (wet && !n.kid && (kind === 'stroll' || kind === 'stand' || kind === 'talk' || kind === 'warm' || kind === 'farm' || kind === 'market' || kind === 'mourn')) kind = rand() < .55 ? 'hall' : rand() < .5 ? 'sleep' : 'sit';
    // In at the hall: one of its seats, or out of the weather along its walls. Failing that, a seat anywhere.
    if (kind === 'hall') {
      const free = (c.hallPois || []).filter((q) => !q.by).concat((c.hallEdges || []).filter((q) => !q.bed.by && !q.bed.edges.some((e) => e.by)));
      if (free.length) {
        const q = pickOf(free);
        n.task = { poi: q, kind: q.kind, loose: false, t: (q.kind === 'sit' ? 110 : 60) + rand() * 140 };
        q.by = n; n.path = null; n.pathI = 0; n.arrived = false;
        if (instant) { n.x = q.x; n.z = q.z; n.arrived = true; n.task.t *= rand(); if (q.yaw !== undefined) n.yaw = q.yaw; }
        return;
      }
      kind = 'sit';
    }
    const idler = n.browser;
    if (idler && kind !== 'sleep' && rand() < .55) kind = 'browse';
    else if (kind === 'shop' && rand() < .5) kind = 'browse';
    else if (n.armed && !n.kid && kind === 'stand' ) kind = 'patrol';
    else if (n.armed && !n.kid && kind === 'work' && rand() < .25) kind = 'patrol';
    let poi = null;
    let loose = kind === 'play';
    const stroll = kind === 'stroll';
    if (stroll) kind = 'stand';
    // There are never enough beds, so they get shared: your own if it is free, or any other nobody is in.
    // If they are all taken, you stay up.
    if (kind === 'sleep') {
      poi = n.bed && (!n.bed.by || n.bed.by === n) && !(n.bed.edges && n.bed.edges.some((e) => e.by && e.by !== n)) ? n.bed : this.freePoi(c, 'sleep', n);
      if (!poi) kind = n.kid ? 'sit' : 'market';
    }
    if (kind === 'sleep') {
      // Already chosen above.
    } else if (kind === 'market') {
      poi = this.nextStall(c, n, instant);
      if (poi) kind = 'browse';
      else { poi = this.marketSpot(c); loose = true; }
    } else if (kind === 'browse') poi = this.nextStall(c, n, instant);
    else if (kind === 'play') {
      // Tearing around the alleys near home, as children do.
      poi = { ...this.nearbySpot(c, n), kind: 'play' };
    } else if (stroll) { poi = this.strollSpot(c, n); loose = true; }
    else if (kind === 'warm') { poi = this.fireSpot(c); if (!poi) kind = 'stand'; }
    else poi = this.freePoi(c, kind, n);
    if (poi && poi.bed && !n.kid && !poi.bed.by && !poi.bed.edges.some((e) => e.by) && rand() < .3) { poi = poi.bed; kind = 'sleep'; }
    // Off to the bar: always, for a gun waiting to be hired; often of an evening for the regulars, and now and then for anyone else.
    const barHire = n.hire && !n.marketHire;
    if (c.bar && kind !== 'teach' && kind !== 'sleep' && !n.kid && (barHire || n.barGoer || n.kind === 'follower' || (kind !== 'work' && kind !== 'farm' && rand() < BAR_DROP_IN))) {
      const evening = this.g.tod > .7 || this.g.tod < .05;
      const go = barHire ? 1 : n.barGoer ? (evening ? .72 : .4) : n.kind === 'follower' ? .3 : evening ? .5 : .28;
      const free = rand() < go ? c.bar.pois.filter((q) => !q.by && q.kind !== 'browse') : [];
      // A few places are always left for the guns waiting to be hired, who have nowhere else to be.
      if (free.length > (barHire ? 0 : BAR_HIRES)) { poi = pickOf(free); kind = poi.kind; loose = false; }
    }
    if (n.hallGoer && kind !== 'sleep' && c.hallPois) {
      let free = c.hallPois.filter((q) => !q.by).concat((c.hallEdges || []).filter((q) => !q.bed.by && !q.bed.edges.some((e) => e.by)));
      // During the service the pews on the Reverend's side fill up first.
      // During the service most fill the pews on the Reverend's side; some keep to their usual seat across the aisle.
      if (c.spots.pulpit && this.inService(c) && rand() < .7) { const side = free.filter((q) => q.kind === 'sit' && Math.sign(q.z - c.clerk.z) === Math.sign(c.spots.pulpit.z - c.clerk.z)); if (side.length) free = side; }
      if (free.length) { poi = pickOf(free); kind = poi.kind; loose = false; }
    }
    if (n.hallYard && kind !== 'sleep' && c.hallYard) {
      const free = c.hallYard.filter((q) => !q.by);
      if (free.length) { poi = pickOf(free); kind = poi.kind; loose = false; }
    }
    let slot = -1;
    if (n.hallQueue && kind !== 'sleep' && c.hallQueue) {
      if (n.served) {
        n.served = false;
        const free = (c.hallYard || []).filter((q) => !q.by);
        if (free.length) { poi = pickOf(free); kind = poi.kind; loose = false; }
      } else {
        slot = c.hallQueue.findIndex((q) => this.slotFree(q));
        if (slot >= 0) { poi = c.hallQueue[slot]; kind = 'stand'; loose = false; }
      }
    }
    if (c.drill && !n.kid && kind !== 'sleep' && slot < 0 && !n.hire && this.drillOn(c)) {
      const D = c.drill;
      if (!D.cmd.by && n.armed) { poi = D.cmd; kind = 'drillcmd'; loose = false; }
      else if (rand() < .65) { const free = D.ranks.filter((q) => !q.by); if (free.length) { poi = free[Math.floor(rand() * free.length)]; kind = 'drill'; loose = false; } }
    }
    // Prefer an unobstructed public bench near the square. Keep one musician per
    // settlement so the two recordings never compete at neighbouring tables.
    let strum = false;
    if (n.guitar && !n.hire && slot < 0 && !n.hallQueue && tod > .22 && tod < .89 && !this.campPanic(c)) {
      const players = this.strummers(c);
      players.delete(n);
      if (!players.size) {
        const W = this.g.world, plaza = c.spots.plaza;
        let best = Infinity;
        for (const q of c.poiBy.sit || []) {
          if (q.by || q.up || q.bed || q.yaw === undefined) continue;
          const x = Math.floor(q.x + Math.sin(q.yaw)), z = Math.floor(q.z + Math.cos(q.yaw));
          if (W.solid(x, STREET_Y + 1, z) || W.solid(x, STREET_Y + 2, z)) continue;
          const cost = Math.hypot(q.x - plaza.x, q.z - plaza.z) + rand() * 12;
          if (cost < best) { poi = q; best = cost; strum = true; }
        }
        if (strum) { kind = 'sit'; loose = false; players.add(n); }
      }
    }
    if (!poi) { kind = 'stand'; poi = this.freePoi(c, 'stand', n) || this.freePoi(c, 'talk', n); }
    if (!poi) { poi = this.nearbySpot(c, n); loose = true; }
    if (!loose) poi.by = n;
    // A look at the goods takes moments; a seat by the fire is hard to give up.
    // Anyone who goes to bed after dark stays there until morning, give or take.
    const overnight = kind === 'sleep' && (tod > .72 || tod < .2);
    const time = overnight ? ((.24 + rand() * .1 - tod + 1) % 1) * 1500 : kind === 'sleep' ? 40 + rand() * 120 : kind === 'market' ? (loose ? 7 + rand() * 9 : 30 + rand() * 50) : kind === 'play' ? 2 + rand() * 4 : kind === 'browse' ? 22 + rand() * 28 : kind === 'shop' ? 20 + rand() * 30 : kind === 'sit' ? 120 + rand() * 180 : n.hallYard ? 20 + rand() * 30 : stroll ? 6 + rand() * 16 : idler ? 25 + rand() * 30 : kind === 'warm' ? 90 + rand() * 120 : 75 + rand() * 120;
    n.task = { poi, kind, loose, t: slot < 0 ? time : slot === 0 ? 15 + rand() * 30 : 45 };
    if (slot >= 0) n.task.slot = slot;
    if (strum) n.task.strum = true;
    n.path = null;
    n.pathI = 0;
    n.arrived = false;
    if (instant) {
      n.x = poi.x; n.z = poi.z;
      n.arrived = true;
      // Straight to a place upstairs, or straight down from one: the floor they are on goes with them.
      if (poi.up || n.floorY || n.climb) { n.climb = null; n.floorY = poi.up ? poi.up.y : 0; n.upAt = poi.up || null; n.y = n.floorY || STREET_Y; }
      n.task.t *= strum ? .65 + .35 * rand() : rand();
      if (poi.yaw !== undefined) n.yaw = poi.yaw;
    }
  }

  // A place in the queue is free if nobody holds it, or whoever did has since gone off and done something else.
  slotFree(q) {
    return !q.by || q.by.dead || !q.by.task || q.by.task.poi !== q;
  }

  // Breadth-first search over the camp's walkable cells. Cheap enough to run a few times a frame.
  findPath(c, x0, z0, x1, z1) {
    const W = c.navW, D = c.navD, nav = c.nav;
    if (!this.pStamp || this.pStamp.length < W * D) {
      this.pStamp = new Int32Array(W * D);
      this.pFrom = new Int32Array(W * D);
      this.pQueue = new Int32Array(W * D);
    }
    const nearest = (x, z) => {
      let cx = (x - c.x0) >> 1, cz = (z - c.z0) >> 1;
      cx = Math.max(0, Math.min(W - 1, cx)); cz = Math.max(0, Math.min(D - 1, cz));
      if (!nav[cx + cz * W]) return cx + cz * W;
      // In a furnished room, the floor it is reached from rather than the street the other side of the wall. (camps.js)
      const via = c.navVia && c.navVia[Math.min(c.x1 - c.x0, Math.max(0, Math.floor(x) - c.x0)) + Math.min(c.z1 - c.z0, Math.max(0, Math.floor(z) - c.z0)) * (c.x1 - c.x0 + 1)];
      if (via) return cx + (via >> 4) - 8 + (cz + (via & 15) - 8) * W;
      for (let r = 1; r < 14; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += (Math.abs(dz) === r ? 1 : 2 * r)) {
        const nx = cx + dx, nz = cz + dz;
        if (nx >= 0 && nz >= 0 && nx < W && nz < D && !nav[nx + nz * W]) return nx + nz * W;
      }
      return -1;
    };
    const start = nearest(x0, z0), goal = nearest(x1, z1);
    if (start < 0 || goal < 0) return null;
    const stamp = this.pStamp, from = this.pFrom, q = this.pQueue;
    // From one cell to the next only where there is a gap to go through: the quarters either side of the line between them both free.
    const high = c.navHigh, gap = (a, b, dx, dz) => {
      const A = high[a], B = high[b];
      if (dx && dz) return !(A | B | high[a + dx] | high[a + dz * W]);
      if (!(A | B)) return true;
      const [p, r, s, u] = dx > 0 ? [2, 1, 8, 4] : dx ? [1, 2, 4, 8] : dz > 0 ? [4, 1, 8, 2] : [1, 4, 2, 8];
      return !(A & p) && !(B & r) || !(A & s) && !(B & u);
    };
    // Of all the equally short ways across, each search takes a different one: shuffle which way it looks first.
    const dirs = this.pDirs || (this.pDirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]);
    for (let i = 3; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [dirs[i], dirs[j]] = [dirs[j], dirs[i]]; }
    for (let i = 7; i > 4; i--) { const j = 4 + Math.floor(rand() * (i - 3)); [dirs[i], dirs[j]] = [dirs[j], dirs[i]]; }
    // If there is no such way, any way the grid has: better to squeeze past something than to be shut in by it.
    let found = start === goal;
    if (found) from[goal] = -1;
    for (let strict = high ? 1 : 0; strict >= 0 && !found; strict--) {
     const id = ++this.pId;
     let head = 0, tail = 0;
     q[tail++] = goal; stamp[goal] = id; from[goal] = -1;
     while (head < tail && !found) {
      const c0 = q[head++];
      const cx = c0 % W, cz = (c0 / W) | 0;
      for (let di = 0; di < 8 && !found; di++) {
        const dx = dirs[di][0], dz = dirs[di][1];
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const k = nx + nz * W;
        if (stamp[k] === id || nav[k]) continue;
        // No cutting corners through a wall.
        if (dx && dz && (nav[cx + dx + cz * W] || nav[cx + (cz + dz) * W])) continue;
        if (strict && !gap(c0, k, dx, dz)) continue;
        stamp[k] = id; from[k] = c0; q[tail++] = k;
        if (k === start) { found = true; break; }
      }
     }
    }
    if (!found) return null;
    // Nobody walks the exact middle of every cell: each walker keeps to their own side of the way, give or take, so a crowd spreads across the street.
    const path = [], side = (rand() - .5) * 1.1, Wd = this.g.world;
    for (let k = start; k !== -1 && path.length < 400; k = from[k]) {
      const wob = side + (rand() - .5) * .45;
      const ox = c.x0 + (k % W) * 2, oz = c.z0 + ((k / W) | 0) * 2;
      let px = ox + 1 + Math.max(-.7, Math.min(.7, wob)), pz = oz + 1 + Math.max(-.7, Math.min(.7, wob * (rand() < .5 ? 1 : -1)));
      // A cell with something in part of it (a doorway that falls across two, a bed's corner): through the rest of it, the side they come from.
      if (Wd.solid(Math.floor(px), STREET_Y, Math.floor(pz)) || Wd.solid(Math.floor(px), STREET_Y + 1, Math.floor(pz))) {
        const n = path.length, hx = n ? path[n - 2] : x0, hz = n ? path[n - 1] : z0;
        let best = 1e9;
        for (let i = 0; i < 4; i++) {
          const x = ox + (i & 1), z = oz + (i >> 1);
          if (Wd.solid(x, STREET_Y + 1, z)) continue;
          const d = Math.hypot(x + .5 - hx, z + .5 - hz) + (Wd.solid(x, STREET_Y, z) ? 1.5 : 0);
          if (d < best) { best = d; px = x + .5; pz = z + .5; }
        }
      }
      path.push(px, pz);
    }
    return path;
  }

  updateResident(n, dt, dp) {
    const g = this.g, P = g.player;
    const campId = n.kind === 'follower' ? n.visit : n.camp;
    const c = g.layout.camps[campId];
    const S = g.campSim.state[campId];
    // On the stairs of a walk-up: nothing else until they are off them. Upstairs, they come back down before going anywhere else.
    if (n.climb) { this.climbStep(n, dt); return; }
    // Someone hiding up there stays hidden, trouble or not.
    const hid = n.task && n.task.hide, tp = n.task && n.task.poi;
    // Somewhere else on the same floor of the same house: across the room to it, not down the stairs and back up.
    if (n.floorY && !n.arrived && !n.flee && !(n.threat && !hid) && tp && tp.up && n.upAt && tp.up.st === n.upAt.st && tp.up.y === n.floorY) {
      this.acrossFloor(n, tp); this.climbStep(n, dt); return;
    }
    if (n.floorY && (!n.arrived || n.flee || (n.threat && !hid) || !n.task || !n.task.poi || !n.task.poi.up || n.task.poi.up.y !== n.floorY)) { this.goDown(n); this.climbStep(n, dt); return; }
    if (n.flee) { this.updateFleeing(n, dt, dp, c); return; }
    // Everyone in a camp lives at street level (or on the floor of a walk-up they went up to), or on top of a bed. Nobody gets to stay
    // anywhere else, however they got there.
    if (n.drillW && (!n.task || n.task.kind !== 'drill' || n.threat || n.alarmed)) { n.weaponId = n.drillW; n.drillW = 0; }
    const rest = (n.floorY || STREET_Y) + (n.arrived && n.task && n.task.kind === 'sleep' ? 1 : 0);
    if (n.y !== rest) n.y += Math.sign(rest - n.y) * Math.min(Math.abs(rest - n.y), dt * 12);
    // Trouble is local. Those near it fight or run; the far side of camp hears shooting and carries on.
    if (n.threat && n.floorY && hid) n.calmT = 0;
    else if (n.threat) {
      n.calmT = 0;
      if (!n.alarmed || (n.arrived && (n.reactT -= dt) <= 0)) this.reactTo(n, c);
    } else if (n.alarmed) {
      n.calmT = (n.calmT || 0) + dt;
      if (n.calmT > 4) { n.alarmed = false; this.startTask(n, c); }
    }
    if (n.aim > 0) { n.state = 3; return; }
    const t = n.task;
    if (!t) { this.startTask(n, c); return; }
    // When the siren goes, or they are through the wall, nobody in the camp sits still: they hurry, they cut whatever they were doing
    // short and go somewhere else, they wake up, and they say what everyone is thinking.
    const panic = this.campPanic(c);
    // In a manhunt, whatever they were doing, they drop it and go for cover: not all in the same instant, but within a second or two.
    if (!t.hide && this.hunting(c.id) && rand() < dt * 1.5) { this.startTask(n, c); return; }
    if (panic > 0) {
      if (t.kind === 'sleep' && panic >= .9 && n.arrived) { this.startTask(n, c); return; }
      if (n.arrived && !t.panicked && t.kind !== 'sleep' && t.kind !== 'work') { t.panicked = true; t.t = Math.min(t.t, 1.5 + rand() * (8 - panic * 5)); }
      if (dp < 45 && rand() < dt * (this.hunting(c.id) ? .14 : .05) * panic) this.bark(n, pickOf(n.kid ? PANIC_KIDS : this.hunting(c.id) ? SHOOTER_LINES : PANIC_LINES), 34);
    }
    if (n.arrived) {
      if (t.loose && this.crowd && dp < 80 && ((n.tick + this.frameN) & 3) === 0) {
        const kx = Math.floor(n.x) >> 1, kz = Math.floor(n.z) >> 1;
        let px = 0, pz = 0;
        for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
          const cell = this.crowd.get(kx + ox + (kz + oz) * 4096);
          if (cell) for (const m of cell) {
            if (m === n || Math.abs(m.y - n.y) > 1.5) continue;
            const ax = n.x - m.x, az = n.z - m.z, d = Math.hypot(ax, az);
            if (d < .8 && d > .001) { px += ax / d * (.8 - d); pz += az / d * (.8 - d); }
          }
        }
        if (px || pz) {
          const nx = n.x + px * .35, nz = n.z + pz * .35, ci = ((Math.floor(nx) - c.x0) >> 1) + ((Math.floor(nz) - c.z0) >> 1) * c.navW;
          if (ci >= 0 && ci < c.nav.length && !c.nav[ci]) { n.x = nx; n.z = nz; }
        }
      }
      // Someone walking right up to you gets your attention, unless you are in the middle of something.
      // Not while you are talking to someone else: they get on with what they were doing.
      const talking = this.g.ui.modal === 'dialog' && this.g.ui.dlgNpc !== n;
      if (dp < 3 && !talking && !n.alarmed && !(n.busyT > 0) && !n.threat && !n.inConvo && t.kind !== 'sleep' && t.kind !== 'sit' && t.kind !== 'class' && t.kind !== 'work' && t.kind !== 'farm' && t.kind !== 'browse' && t.kind !== 'shop' && t.kind !== 'market' && t.kind !== 'talk' && t.kind !== 'mourn' && t.kind !== 'play') n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      // A dog has come over: they stop and give it a scratch.
      if (n.petT > 0 && n.petDog && panic < .3) {
        n.petT -= dt;
        n.yaw = Math.atan2(n.petDog.x - n.x, n.petDog.z - n.z);
        n.state = 6;
        return;
      }
      t.t -= dt;
      // The drill ends when it ends. While it is on, people idling nearby leave off and fall in while there is a place.
      if ((t.kind === 'drill' || t.kind === 'drillcmd') && !this.drillOn(c)) t.t = 0;
      else if (c.drill && !n.kid && (this.frameN + n.tick) % 30 === 0 && (t.kind === 'stand' || t.kind === 'talk' || t.kind === 'sit' || t.kind === 'warm' || t.loose) && !n.hallQueue && rand() < .25 && this.drillOn(c)
        && Math.hypot(n.x - c.drill.cmd.x, n.z - c.drill.cmd.z) < 70 && c.drill.ranks.some((q) => !q.by)) t.t = 0;
      // Wandered into a stall (in at the keeper's side door, or squeezed past the counter): back out in front of it, and off to something else.
      if ((this.frameN + n.tick) % 20 === 0) for (const p of c.parts) {
        if (p.t !== 'stall' || n.x <= p.x0 + .3 || n.x >= p.x1 + .7 || n.z <= p.z0 + .3 || n.z >= p.z1 + .7) continue;
        const f = p.face || 'S';
        if (f === 'S') n.z = p.z1 + 2.2; else if (f === 'N') n.z = p.z0 - 1.2; else if (f === 'E') n.x = p.x1 + 2.2; else n.x = p.x0 - 1.2;
        n.path = null; t.t = 0;
        break;
      }
      // Their stall has shut its shutter: nothing to look at, so they move on.
      if ((t.kind === 'browse' || t.kind === 'shop') && n.stall && this.g.shutters && (this.frameN + n.tick) % 30 === 0 && this.g.shutters.closedStall(c, n.stall.x, n.stall.z)) t.t = 0;
      n.state = POSE[t.kind] ?? 0;
      if (t.kind === 'farm' && (g.time + n.phase) % 13 < 8) n.state = 6.5;
      // Cut an outdoor break short when the rain sets in. Let startTask reserve shelter.
      if (!n.inConvo && !n.underRoof && g.weather.rain > .35 && !n.kid &&
          (t.kind === 'stand' || t.kind === 'talk' || t.kind === 'warm') && t.t > 12) t.t = 3 + rand() * 9;
      // In the ranks: press-ups, then jumping jacks, everyone together, changing over on the call.
      if (t.kind === 'drill') { n.state = Math.floor(g.time / 16) % 2 ? 7.6 : 7.5; n.yaw = t.poi.yaw; if (n.weaponId) { n.drillW = n.weaponId; n.weaponId = 0; } }
      else if (t.kind === 'drillcmd') { n.yaw = t.poi.yaw; if (Math.sin(g.time * 1.7 + n.tick) < -.3) n.state = 0; if (dp < 40 && rand() < dt * .06) this.bark(n, pickOf(DRILL_LINES), 40); }
      if (n.turn && n.state === 4) n.state = 0;
      // Talking with their hands only to somebody: on their own, a line said aloud is just said.
      if (n.speakT > 0) { n.speakT -= dt; if (n.state !== 5 && !n.turn && (n.inConvo || this.company(n))) n.state = 4; }
      // Stood waiting in a panic: arms going, head turning, never quite still.
      else if (panic > .4 && n.state === 0 && Math.sin(g.time * 1.3 + n.tick * 2.1) > .2) { n.state = 4; if (rand() < dt * 1.5) n.yaw += (rand() - .5) * 1.6; }
      // Round a fire: hands held out to it now and then, and the odd word over it.
      if (t.kind === 'warm' && !(n.speakT > 0)) {
        if (!n.inConvo) n.yaw = t.poi.yaw;
        if (t.poi.fire && t.poi.fire.out) t.t = Math.min(t.t, 2);
        if (!n.inConvo && dp < 30 && this.barkGlobal <= 0 && rand() < dt * .008) {
          const line = this.freshLine(WARM_LINES, true);
          if (line) this.bark(n, line, 30);
        }
      }
      // People at a stall talk with their hands, on and off.
      if (!n.inConvo && t.kind === 'market' && !(n.speakT > 0) && Math.sin(g.time * .5 + n.tick * 1.7 + n.phase) > .35 && this.company(n)) n.state = 4;
      // Time can jump if you slept through it. Nobody stays in bed until noon on that account.
      if (t.kind === 'sleep' && t.t > 40 && g.tod > .3 && g.tod < .7) t.t = 5 + rand() * 35;
      // Nor is anybody still teaching after the last lesson, or late for the first.
      if (t.t > 12 && (inLessons(g.tod) ? n.teaches && !n.teaches.by : t.kind === 'teach')) t.t = rand() * 12;
      if (t.slot !== undefined) {
        const ahead = c.hallQueue[t.slot - 1];
        if (ahead && this.slotFree(ahead)) {
          t.poi.by = null; ahead.by = n; t.poi = ahead; t.slot--;
          if (!t.slot) t.t = 15 + rand() * 30;
          n.arrived = false; n.path = []; n.pathI = 0; n.stuckT = 0; n.lastX = n.x; n.lastZ = n.z;
          return;
        }
        if (t.t <= 0) {
          if (!t.slot) n.served = true;
          else if (g.tod > .25 && g.tod < .8) { t.t = 45; return; }
        }
      }
      if (t.t <= 0) this.startTask(n, c);
      return;
    }
    // Walking. Paths are rationed per frame, so a crowd never causes a hitch.
    if (!n.path) {
      if (this.pathBudget <= 0) { n.state = 0; return; }
      this.pathBudget--;
      const via = t.poi.up ? t.poi.up.st.inside : t.poi;
      n.path = this.findPath(c, n.x, n.z, via.x, via.z);
      // Where the grid has no floor (behind a desk, in among the benches) the first point is the nearest there is, and they get out to it the
      // way they got in, over whatever is low. Otherwise it is the middle of the cell they already stand in: heading there means a step backwards.
      n.stepOut = !!c.nav[((Math.floor(n.x) - c.x0) >> 1) + ((Math.floor(n.z) - c.z0) >> 1) * c.navW];
      n.getUp = true;
      n.pathI = !n.stepOut && n.path && n.path.length > 2 ? 2 : 0;
      if (!n.path) { this.startTask(n, c); return; }
      n.stuckT = 0; n.lastX = n.x; n.lastZ = n.z;
    }
    n.stuckT = (n.stuckT || 0) + dt;
    if (n.stuckT > 1.2) {
      const moved = Math.hypot(n.x - n.lastX, n.z - n.lastZ);
      n.stuckT = 0; n.lastX = n.x; n.lastZ = n.z;
      if (moved > n.speed * .4) n.stuckN = 0;
      else {
        // Blocked. Close enough will do; otherwise look for another way, and if that fails, wait here and think again.
        n.stuckN = (n.stuckN || 0) + 1;
        if (Math.hypot(t.poi.x - n.x, t.poi.z - n.z) < 4 || n.stuckN >= 3) {
          if (t.poi.by === n) t.poi.by = null;
          n.task = { poi: { x: n.x, z: n.z, kind: 'stand' }, kind: 'stand', loose: true, t: 4 + rand() * 8 };
          n.arrived = true; n.path = null; n.state = 0;
          return;
        }
        n.path = null;
        return;
      }
    }
    if (n.bumpT > 0) n.bumpT -= dt;
    // With a killer loose in the place they run, flat out, wherever they are going.
    const speed = n.speed * (t.kind === 'play' || n.alarmed ? 1.6 : 1) * (1 + panic * .65) * (this.hunting(c.id) ? 1.6 : 1) * (n.bumpT > 0 ? .55 : 1);
    // Spend this frame's whole stride along the path, however many points it passes, so the pace never hitches.
    let left = speed * dt, hx = 0, hz = 0;
    n.phase += left * 2.1;
    n.state = .7;
    // Along the path, never into anything solid at their chest, or at their feet unless the grid takes them over it (the low edge round a
    // garden): they slide along it, or stop and find another way. The last step onto the seat or the bed itself is the only other one onto something.
    const Wd = g.world, low = (x, z) => Wd.solid(Math.floor(x), STREET_Y, Math.floor(z)), tall = (x, z) => Wd.solid(Math.floor(x), STREET_Y + 1, Math.floor(z));
    const over = (x, z) => !c.nav[((Math.floor(x) - c.x0) >> 1) + ((Math.floor(z) - c.z0) >> 1) * c.navW];
    const clear = (x, z) => !tall(x, z) && (!low(x, z) || n.stepOut || over(x, z));
    // Getting up off a seat or out of a bed, they are already in the block: nothing stops them stepping out of it.
    const leaving = low(n.x, n.z) || tall(n.x, n.z);
    if (!leaving) n.getUp = false;
    // Up onto the edge and down the other side.
    const rise = STREET_Y + (leaving && !n.getUp && !tall(n.x, n.z) ? 1 : 0);
    n.y = Math.abs(rise - n.y) < .03 || Math.abs(rise - n.y) > 1.2 ? rise : n.y + (rise - n.y) * Math.min(1, dt * 12);
    while (left > 0) {
      let tx, tz;
      const onPath = n.pathI < n.path.length && !leaving;
      if (n.pathI < n.path.length) { tx = n.path[n.pathI]; tz = n.path[n.pathI + 1]; }
      else if (t.loose) { n.arrived = true; n.state = POSE[t.kind] ?? 0; return; }  // a spot in the open: the end of the path will do
      else if (t.poi.up) { tx = t.poi.up.st.inside.x; tz = t.poi.up.st.inside.z; }
      else { tx = t.poi.x; tz = t.poi.z; }
      const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
      if (d > .001) { hx = dx / d; hz = dz / d; }
      if (d > left) {
        const nx = n.x + dx / d * left, nz = n.z + dz / d * left;
        if (!onPath || clear(nx, nz)) { n.x = nx; n.z = nz; }
        else if (clear(nx, n.z)) n.x = nx;
        else if (clear(n.x, nz)) n.z = nz;
        break;
      }
      if (onPath && !clear(tx, tz)) break;
      n.x = tx; n.z = tz;
      left -= d;
      if (n.pathI < n.path.length) { n.pathI += 2; n.stepOut = false; }
      else if (t.poi.up) { this.goUp(n, t.poi); return; }
      else {
        n.arrived = true;
        if (t.poi.yaw !== undefined) n.yaw = t.poi.yaw;
        n.y = STREET_Y;
        n.state = POSE[t.kind] ?? 0;
        return;
      }
    }
    // Somebody in the way. People see each other coming and drift to one side a few steps out, the way you do on a pavement.
    // If they still end up chest to chest, they shuffle apart, and if that has not sorted it in a moment one of them just squeezes past.
    if (n.ghostT > 0) n.ghostT -= dt;
    else if (this.crowd && dp < 80) {
      const kx = Math.floor(n.x) >> 1, kz = Math.floor(n.z) >> 1, rx = hz, rz = -hx;
      let px = 0, pz = 0, sx = 0, sz = 0, touch = 0;
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
        const cell = this.crowd.get(kx + ox + (kz + oz) * 4096);
        if (!cell) continue;
        for (const m of cell) {
          if (m === n || Math.abs(m.y - n.y) > 1.5) continue;
          const ax = n.x - m.x, az = n.z - m.z, d = Math.hypot(ax, az);
          if (d >= 1.7 || d < .001) continue;
          if (d < .72) { const push = .72 - d; px += ax / d * push * .5; pz += az / d * push * .5; touch++; }
          // Coming up on them: ease off to whichever side they are not on, or to your right if they are dead ahead.
          const ahead = -(ax * hx + az * hz);
          if ((hx || hz) && ahead > 0) {
            const lat = -(ax * rx + az * rz), side = lat > .08 ? -1 : 1, k = (1.7 - d) / 1.7 * Math.min(1, ahead / d);
            sx += rx * side * k; sz += rz * side * k;
          }
        }
      }
      if (touch || sx || sz) {
        const step = Math.min(.9, Math.hypot(sx, sz)) * speed * dt * 1.1, sl = Math.hypot(sx, sz) || 1;
        const nx = n.x + px + sx / sl * step, nz = n.z + pz + sz / sl * step;
        const ci = ((Math.floor(nx) - c.x0) >> 1) + ((Math.floor(nz) - c.z0) >> 1) * c.navW;
        if (ci >= 0 && ci < c.nav.length && !c.nav[ci]) { n.x = nx; n.z = nz; }
        if (hx || hz) { hx += sx * .6 + px; hz += sz * .6 + pz; }
      }
      if (touch) {
        n.bumpT = .3 + rand() * .3;
        if ((n.hugT = (n.hugT || 0) + dt) > 1.4) { n.hugT = 0; n.ghostT = 1.2; }
      } else n.hugT = Math.max(0, (n.hugT || 0) - dt * 2);
    }
    // They turn into the new heading over a few steps, not all at once.
    if (hx || hz) {
      let da = Math.atan2(hx, hz) - n.yaw;
      while (da > Math.PI) da -= 6.2832;
      while (da < -Math.PI) da += 6.2832;
      n.yaw += da * Math.min(1, dt * 8);
    }
  }

  reactTo(n, c) {
    const threat = n.threat;
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    n.alarmed = true;
    n.reactT = 4 + rand() * 3;
    let poi;
    if (n.gun && !n.kid) {
      // Fighters close to their own range and hold there. Blades go right in.
      const dx = n.x - threat.x, dz = n.z - threat.z;
      const stand = n.armed ? 9 + rand() * 16 : 1.5 + rand() * 3;
      // Everyone takes their own spot on an arc facing the trouble, not the same one.
      const a = Math.atan2(dz, dx) + (rand() - .5) * (n.armed ? 2.4 : 6.28);
      poi = { x: threat.x + Math.cos(a) * stand, z: threat.z + Math.sin(a) * stand, kind: 'stand' };
    } else {
      // Everyone else gets away from it, wherever is furthest of a few places they know.
      let bd = -1;
      for (let k = 0; k < 6; k++) {
        const p = c.pois[Math.floor(rand() * c.pois.length)];
        const d = (p.x - threat.x) ** 2 + (p.z - threat.z) ** 2;
        if (d > bd) { bd = d; poi = p; }
      }
      poi = { x: poi.x, z: poi.z, kind: 'stand' };
    }
    n.task = { poi, kind: 'stand', loose: true, t: 999 };
    n.path = null; n.pathI = 0; n.arrived = false;
  }

  // Companions you have talked into coming along.
  // Companions. On the road they keep with you the way people walk together, each at their own distance and on their own side, drifting
  // about, stopping when you stop and wandering a little while you wait. Inside a camp that is not in trouble, with you inside it too,
  // they go about the place like anyone who lives there, as long as you stay within shouting distance.
  updateFollower(n, dt, dp) {
    // Told to do something else: stand down where they are, go back to a settlement, or come to where you said.
    if (n.order === 'hold') { this.holdStep(n, dt); return; }
    if (n.order === 'camp' && this.campStep(n, dt, dp)) return;
    if (n.order === 'call' && this.callStep(n, dt, dp)) return;
    if (n.order === 'gate' && this.gateStep(n, dt, dp)) return;
    const camp = this.companionCamp(n, dp);
    if (camp && this.clinicStep(n, camp, dt, dp)) return;
    if (camp) {
      // Newly in with you: a few seconds later, once they have picked somewhere to go, they say where.
      if (n.visit !== camp.id) { this.leaveVisit(n); n.visit = camp.id; n.visitSay = this.g.time + 5 + rand() * 9; }
      // Behind a wall they get their breath back, and patched up.
      if (n.hp < n.maxHp) n.hp = Math.min(n.maxHp, n.hp + CREW_HEAL * dt);
      this.updateResident(n, dt, dp);
      return;
    }
    if (n.visit !== undefined) this.leaveVisit(n);
    this.travelWith(n, dt, dp);
  }

  // Orders to one of your crew, and the answer.
  crewOrder(n, order) {
    const g = this.g, P = g.player, first = n.name.split(' ')[0];
    if (order === 'follow') {
      // With you again: they come to where you are now, by your position, and fall in once they get there.
      n.order = null; n.atCamp = false; n.callGate = false;
      // Somewhere in a settlement you are not in: they say where they are, and meet you at the gate on your side of it.
      const c = this.g.layout.camps.find((k) => n.x > k.x0 + 1 && n.x < k.x1 - 1 && n.z > k.z0 + 1 && n.z < k.z1 - 1);
      const youIn = c && P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1;
      let answer;
      if (c && youIn) {
        // The two of you in the same place: they carry on where they are, and meet you at the gate once you head out.
        n.order = 'gate'; n.gateCamp = c.id;
        answer = `${this.whereIn(n, c)}. ${this.crewPick(['I will meet you at the gate when you head out. Out.', 'Meet you at the gate when you leave. Out.', 'Shout when you head out. I will be at the gate. Out.'])}`;
      } else {
        // You are out and calling them in: they come to you.
        if (Math.hypot(n.x - P.x, n.z - P.z) > 20) { n.order = 'call'; n.callX = P.x; n.callZ = P.z; n.callETA = null; }
        answer = c ? `${this.whereIn(n, c)}. ${this.crewPick(['Got your position. Coming to you. Out.', 'On my way to you. Out.'])}` : this.crewPick(['Got your position. On my way. Out.', 'Coming to you. Out.', 'Copy that. Right with you. Out.']);
      }
      // In the same place as them, there is no position to send: they will meet you at the gate.
      const call = c && youIn ? `${first}, you are with me when I head out. Over.` : `${first}, with me. Sending my position, ${Math.round(P.x)}, ${Math.round(P.z)}. Over.`;
      this.crewSend(call, () => this.crewReply(n, answer));
    } else if (order === 'hold') {
      n.order = 'hold';
      this.crewSend(`${first}, stand down for a while. Over.`, () => this.crewReply(n, this.crewPick(['Copy, standing down. Out.', 'Taking a breather. Call if you need me. Out.', 'Roger that. I will be here. Out.'])));
    } else if (order === 'camp') {
      const c = this.crewHomeCamp(n);
      if (!c) { this.crewReply(n, 'Back where? There is nowhere left to go. Over.'); return; }
      const name = c.name.replace(/\.$/, ''), already = n.x > c.x0 + 2 && n.x < c.x1 - 2 && n.z > c.z0 + 2 && n.z < c.z1 - 2;
      n.order = 'camp'; n.orderCamp = c.id; n.atCamp = already; n.campETA = null;
      // Already there: they stay put, and say so.
      if (already) this.crewSend(`${first}, stay here at ${name} for now. I will come and find you. Over.`, () => this.crewReply(n, `${this.whereIn(n, c)}. ${this.crewPick(['I will be around. Out.', 'Not going anywhere. Out.', 'Copy. Take care out there. Out.'])}`));
      else this.crewSend(`${first}, head back to ${name}. I will find you there. Over.`, () => this.crewReply(n, this.crewPick([`Copy, heading for ${name}. Out.`, `Roger. See you at ${name}. Out.`, `Back to ${name}. Watch yourself. Out.`])));
    } else if (order === 'call') {
      n.order = 'call'; n.callX = P.x; n.callZ = P.z; n.callETA = null; n.atCamp = false;
      this.crewSend(`${first}, I need you. Sending my position, ${Math.round(P.x)}, ${Math.round(P.z)}. Over.`, () => this.crewReply(n, this.crewPick(['Got your position. Moving. Out.', 'Copy that, on my way. Out.', 'Hold tight, coming to you. Out.'])));
    }
  }

  // --- Asking a settlement for help over its operations channel -----------------------------------
  // Whether it would even pick up: a camp that is still standing, and you not asking again straight after the last time.
  helpReady(c) {
    const g = this.g, S = g.campSim.state[c.id], h = (this.help || (this.help = {}))[c.id];
    return S.status === 'holding' && !S.evac && !(S.collapseT > 0) && g.player.alive && g.time >= (h ? h.until : 0);
  }

  // You call in; a while later operations answers. Yes or no depends on what they think of you, how they are doing themselves, what
  // sort of trouble you are in, and how far out you are. A yes sends one to three of their patrol, who stay with you a few minutes.
  requestHelp(c) {
    const g = this.g, P = g.player, sim = g.campSim, S = sim.state[c.id];
    if (!this.helpReady(c)) return;
    const help = this.help || (this.help = {});
    const call = `${c.name} Operations, requesting assistance. Sending my position, ${Math.round(P.x)}, ${Math.round(P.z)}. Over.`;
    const wall = Math.max(0, c.x0 - P.x, P.x - c.x1, c.z0 - P.z, P.z - c.z1), stand = g.dialogue.standing(c.id);
    let crowd = 0;
    g.horde.forRadius(P.x, P.z, 20, () => { crowd++; });
    const hurt = P.health < 40, swarmed = crowd > 12;
    // The answer, and why.
    let no = null;
    if (this.banned(c.id)) no = this.crewPick(['Not a chance. You know what you did here. Out.', 'Nobody on this channel is coming for you. Out.']);
    else if (this.owesBail(c.id)) no = `Settle your bail with us first: ${this.bailFor(c.id).toLocaleString('en-US')} spades. Then we talk. Out.`;
    else if (P.wanted[-1] > 0 || g.layout.camps.some((o) => this.hunting(o.id))) no = 'Every patrol out there has your description. We are not putting ours next to you. Out.';
    else if (S.drawing || S.breaches.length || S.locked || (S.op && (S.op.mag || 1) >= 3)) no = this.crewPick(['Negative. We have our own trouble at the wall. Every gun is spoken for. Out.', 'Not now. We are holding the wall ourselves. Out.']);
    else if (wall < 8) no = 'You are standing at our wall. Come inside. Out.';
    else if (wall > 800) no = 'Too far out. Nobody of ours can get to you in time. Sorry. Out.';
    else if (stand < 10) no = this.crewPick(['We do not know you well enough to send people out for you. Out.', 'Our patrols are for our own. Do some work for us first. Out.']);
    else if ((S.guards || 0) < 12) no = 'We are short on guards as it is. Cannot spare anyone. Out.';
    else {
      // Known, a fair chance; Trusted, likely; Family, almost always. Less the further out, more if you are in a bad way.
      const odds = Math.min(.95, .35 + stand / 90 - wall / 2000 + (hurt ? .15 : 0) + (swarmed ? .1 : 0));
      if (rand() > odds) no = this.crewPick(['Cannot spare anyone right now. Try again later. Out.', 'Negative, everyone is on shift. Out.', 'Not this time. Watch yourself out there. Out.']);
    }
    const count = no ? 0 : Math.max(1, Math.min(3, 1 + Math.floor(stand / 30) + (hurt || swarmed ? 1 : 0)));
    // How long they would take: about a walk from the wall to you.
    const eta = no ? 0 : 10 + wall / 4.4;
    help[c.id] = { until: g.time + (no ? 90 : eta + 240), pending: no ? null : { at: g.time + Math.max(0, eta - 30), count } };
    const word = count === 1 ? 'one of ours' : `${count === 2 ? 'two' : 'three'} of ours`;
    const yes = `Copy. Sending ${word} to your position. ${wall > 250 ? 'It will take them a while.' : 'Hang tight.'} Out.`;
    // Typed and sent from the menu; the answer comes a while after it has gone.
    g.ui.typeOut({
      chan: `ops:${c.id}`, text: call, menu: true,
      send: () => sim.logNews({ kind: 'radio', campId: c.id, who: 'You', mine: true, text: call }),
      then: () => setTimeout(() => {
        if (g.state !== 'play' || sim.state[c.id].status !== 'holding') return;
        sim.radio(c, no || yes, sim.speaker(c, 'operation'));
        if (g.ui.modal === 'map' && g.ui.radioChan === `ops:${c.id}`) g.ui.renderRadio();
      }, 4000 + rand() * 4000),
    });
  }

  // The ones on their way: out of sight a short walk from you once they have had time to come, then straight to you; a word on the
  // channel when they get there, and another when they go home.
  helpTick() {
    const g = this.g, help = this.help;
    if (!help) return;
    for (const id in help) {
      const h = help[id], c = g.layout.camps[id], sim = g.campSim;
      if (h.pending && g.time >= h.pending.at) {
        const P = g.player, spot = P.alive && sim.state[id].status === 'holding' ? this.bailSpot(40, 25, true) || this.bailSpot(40, 25) : null;
        if (!spot) { if (!P.alive || sim.state[id].status !== 'holding') h.pending = null; continue; }
        this.addCrew(c, spot[0], spot[1], 40, h.pending.count, false);
        const q = this.list[this.list.length - 1].squad;
        q.seekT = 200; q.seekBest = 1e9; q.stallT = 0; q.help = true;
        h.squad = q; h.pending = null;
      }
      const q = h.squad;
      if (!q) continue;
      const alive = q.members.filter((m) => !m.dead && this.list.includes(m));
      if (!alive.length) { h.squad = null; continue; }
      const P = g.player, near = Math.min(...alive.map((m) => Math.hypot(m.x - P.x, m.z - P.z)));
      if (!q.here && near < 22) { q.here = true; sim.radio(c, this.crewPick(['Patrol is with you. Point us at it. Out.', 'We see you. Moving up on your position. Out.']), `${alive[0].name || 'Patrol lead'}, Patrol`); }
      if (q.seekT <= 0 || !P.alive) {
        sim.radio(c, this.crewPick([`Patrol heading back to ${c.name.replace(/\.$/, '')}. Stay safe out there. Out.`, `That is our time up. Back to ${c.name.replace(/\.$/, '')}. Out.`]), `${alive[0].name || 'Patrol lead'}, Patrol`);
        q.help = false; h.squad = null;
      }
    }
  }

  // Where they go when sent back: where they came from if it is still standing, otherwise the nearest place that is.
  crewHomeCamp(n) {
    const g = this.g, ok = (c) => c && g.campSim.state[c.id].status === 'holding';
    if (n.home >= 0 && ok(g.layout.camps[n.home])) return g.layout.camps[n.home];
    let best = null, bd = 1e9;
    for (const c of g.layout.camps) { const d = Math.hypot(c.cx - n.x, c.cz - n.z); if (ok(c) && d < bd) { bd = d; best = c; } }
    return best;
  }

  // Stood down: where they are, looking about, getting their breath back.
  holdStep(n, dt) {
    const c = this.g.horde.inCamp(n.x, n.z, 0);
    if (c && this.g.campSim.state[c.id].status === 'holding' && n.hp < n.maxHp) n.hp = Math.min(n.maxHp, n.hp + CREW_HEAL * dt);
    n.state = n.aim > 0 ? 3 : 0;
    if (!(n.aim > 0) && (n.lookT = (n.lookT || 0) - dt) <= 0) { n.lookT = 3 + rand() * 4; n.yaw += (rand() - .5) * 1.6; }
    this.settleY(n, dt);
  }

  // On their way back to a settlement, and once there, living in it until you come for them. Out of your sight, the walk takes as long
  // as it would.
  campStep(n, dt, dp) {
    const g = this.g, c = g.layout.camps[n.orderCamp];
    if (!c || g.campSim.state[c.id].status !== 'holding') { n.order = null; return false; }
    if (!n.atCamp) {
      const inside = n.x > c.x0 + 2 && n.x < c.x1 - 2 && n.z > c.z0 + 2 && n.z < c.z1 - 2;
      if (inside) n.atCamp = true;
      else {
        // They walk it. A long way off and out of your sight, they are there once they would have been, without walking every step.
        if (dp > 60) {
          if (n.campETA == null) n.campETA = g.time + Math.hypot(c.cx - n.x, c.cz - n.z) / 3.2;
          if (g.time >= n.campETA && !this.inSight(n, dp)) { const s = c.spots.plaza || { x: c.cx, z: c.cz }; n.x = s.x + (rand() - .5) * 6; n.z = s.z + (rand() - .5) * 6; n.y = STREET_Y; n.atCamp = true; return true; }
        }
        this.trek(n, c.cx, c.cz, 3.2, dt, dp); n.state = .7; n.phase += 3.2 * dt * 2.1; this.settleY(n, dt); return true;
      }
    }
    // There, and you are too: they go about the place like anyone else with you. Otherwise they keep to themselves.
    if (this.clinicStep(n, c, dt, dp)) return true;
    const here = this.companionCamp(n, dp);
    if (here) { if (n.visit !== here.id) { this.leaveVisit(n); n.visit = here.id; } if (n.hp < n.maxHp) n.hp = Math.min(n.maxHp, n.hp + CREW_HEAL * dt); this.updateResident(n, dt, dp); return true; }
    this.holdStep(n, dt);
    return true;
  }

  // Several of them with the same thing to say: whoever is first says it, the rest say "me too", and never all at once.
  crewChorus(n, key, first, also) {
    const g = this.g, ch = this.chorus || (this.chorus = {}), last = ch[key] || { t: -1e9, at: 0 };
    const joining = g.time - last.t < 25, at = Math.max(Date.now() + 800 + rand() * 3000, joining ? last.at + 2500 + rand() * 2000 : 0);
    ch[key] = { t: g.time, at };
    const text = this.crewPick(joining ? also : first);
    setTimeout(() => { if (g.state === 'play' && !n.dead) this.crewSay(n, text); }, at - Date.now());
  }

  // Hurt and in a settlement with a clinic: they go and get patched up there, and say so; and again when they are done.
  clinicStep(n, c, dt, dp) {
    if (!c || !c.clinic || !c.clinic.sit.length || this.g.campSim.state[c.id].status !== 'holding') return false;
    if (!n.toClinic) {
      if (n.hp >= n.maxHp * .4) return false;
      n.toClinic = true;
      this.crewChorus(n, 'clinic', ['Heading to the clinic to get patched up. Out.', 'Going to see the doc. Out.', 'Getting this looked at in the clinic. Out.'], ['Me too. Save me a seat. Out.', 'Same. Right behind you. Out.', 'Make that two of us. Out.']);
    }
    if (n.hp >= n.maxHp * .95) { n.toClinic = false; this.crewChorus(n, 'patched', ['All patched up. Out.', 'Good as new. Out.', 'Doc says I will live. Out.'], ['Me too. Out.', 'Same here. Out.']); return false; }
    if (n.visit !== undefined) this.leaveVisit(n);
    // A spot of their own just outside the benches, so two of them do not stand in one place.
    const k = Math.max(0, this.followers.indexOf(n)), q = c.clinic.sit[k % c.clinic.sit.length], a = k * 2.1;
    const tx = q.x + Math.cos(a) * 1.6, tz = q.z + Math.sin(a) * 1.6, d = Math.hypot(tx - n.x, tz - n.z);
    // Patched up a little on the way already (someone is waiting for them), and there in the end even if the streets are against them.
    if (d > 1.2) {
      n.hp = Math.min(n.maxHp, n.hp + CREW_HEAL * 1.5 * dt);
      n.clinicT = (n.clinicT || 0) + dt;
      if (n.clinicT > 30 && !this.inSight(n, dp)) { n.x = tx; n.z = tz; n.y = STREET_Y; n.clinicT = 0; }
      else { this.trek(n, tx, tz, 2.8, dt, dp); n.state = .7; n.phase += 2.8 * dt * 2.1; }
    }
    else { n.hp = Math.min(n.maxHp, n.hp + CREW_HEAL * 4 * dt); n.state = 0; n.yaw = Math.atan2(q.x - n.x, q.z - n.z); }
    this.settleY(n, dt);
    return true;
  }

  // Waiting on you to head out: about the place as if back at camp while you are still inside, and once you are out of the gate, off to
  // the gate nearest you to meet you there.
  gateStep(n, dt, dp) {
    const g = this.g, P = g.player, c = g.layout.camps[n.gateCamp];
    if (!c || g.campSim.state[c.id].status !== 'holding') { n.order = null; return false; }
    if (P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1) { n.orderCamp = c.id; n.atCamp = true; return this.campStep(n, dt, dp); }
    const gate = (c.gates || []).slice().sort((a, b) => Math.hypot(a.cx - P.x, a.cz - P.z) - Math.hypot(b.cx - P.x, b.cz - P.z))[0];
    n.atCamp = false;
    if (!gate) { n.order = 'call'; n.callX = P.x; n.callZ = P.z; n.callETA = null; return true; }
    const ox = gate.horiz ? 0 : (gate.side === 'W' ? -5 : 5), oz = gate.horiz ? (gate.side === 'N' ? -5 : 5) : 0;
    n.order = 'call'; n.callX = gate.cx + .5 + ox; n.callZ = gate.cz + .5 + oz; n.callETA = null; n.callGate = true;
    // You call it as you go out: one call for everyone waiting on you there, and each of them answers once it has gone.
    const side = { N: 'north', S: 'south', E: 'east', W: 'west' }[gate.side];
    const reply = () => this.crewReply(n, this.crewPick([`Copy, on my way to the ${side} gate. Out.`, 'Coming. Out.', `Heading for the ${side} gate now. Out.`]));
    if (this.gateCall && g.time - this.gateCall.t < 2) this.gateCall.then.push(reply);
    else {
      const waiting = this.followers.filter((f) => !f.dead && f.order === 'gate' && f.gateCamp === c.id);
      const call = this.gateCall = { t: g.time, then: [reply] };
      this.crewType(`${waiting.length ? 'Group' : n.name.split(' ')[0]}, heading out the ${side} gate. Meet me there. Over.`, () => call.then.forEach((fn) => fn()));
    }
    return true;
  }

  // Off to do their own thing in a settlement you have come into together: where they are going, the way they would say it.
  visitTalk() {
    const g = this.g;
    for (const n of this.followers) {
      if (n.dead || !n.visitSay || g.time < n.visitSay) continue;
      n.visitSay = 0;
      const c = n.visit !== undefined ? g.layout.camps[n.visit] : null, poi = n.task && n.task.poi;
      if (!c || !poi) continue;
      // Said once in a while, not every time you walk in.
      if (g.time - (n.visitSaid ?? -1e9) < 240) continue;
      n.visitSaid = g.time;
      const at = this.whereIn({ x: poi.x, z: poi.z, task: n.task, toClinic: n.toClinic }, c);
      const say = {
        'At the bar': ['Going to grab a drink at the bar. Out.', 'Bar for me. Come find me if you want one. Out.'],
        'In the church': ['Going to sit in at the church a while. Out.', 'Heading to the church. Out.'],
        'In the hall': ['Going to sit down in the hall. My feet are done. Out.', 'Taking a seat in the hall. Out.'],
        'At the clinic': ['Getting looked at in the clinic. Out.'],
        "At the mechanic's": ["Going to see what the mechanic has in. Out.", "Off to the mechanic's yard. Out."],
        'At the Town Hall': ['Going to see what is on the board at the Town Hall. Out.'],
        'Getting some rest': ['Going to get my head down for a bit. Wake me if you need me. Out.', 'Need some sleep. Shout if it is urgent. Out.'],
        'By the fire': ['Going to warm up by the fire. Out.', 'Fire for me. Out.'],
        'At the market': ['Having a look round the market. Out.', 'Going to see what the stalls have. Out.'],
      }[at] || [`Having a wander round ${c.name.replace(/\.$/, '')}. Out.`, 'Going to stretch my legs. Shout if you need me. Out.'];
      this.crewSay(n, this.crewPick(say));
    }
  }

  // Where someone is in a settlement, the way they would put it on the radio.
  whereIn(n, c) {
    const poi = n.task && n.task.poi, near = (q, r) => q && Math.hypot(q.x - n.x, q.z - n.z) < r;
    if (n.toClinic) return 'At the clinic';
    if (c.bar && (c.bar.pois.includes(poi) || near(c.bar.keep, 12))) return 'At the bar';
    if (c.hallPois && c.hallPois.includes(poi)) return c.key === 'garvey' ? 'In the church' : 'In the hall';
    if (near((c.vendors || []).find((q) => q.role === 'mechanic'), 9)) return "At the mechanic's";
    if (near(c.boss, 12)) return 'At the Town Hall';
    if (poi && poi.kind === 'sleep') return 'Getting some rest';
    if (near((c.fires || []).find((f) => f.big), 12)) return 'By the fire';
    if ((c.vendors || []).some((q) => near(q, 6))) return 'At the market';
    return `Around ${c.name.replace(/\.$/, '')}`;
  }

  // Whether you could see them from where you stand.
  inSight(n, dp) {
    const P = this.g.player;
    return dp < 220 && this.g.world.los(P.x, P.y + 2.4, P.z, n.x, n.y + 2, n.z);
  }

  // Coming to where you said. Out of sight, they get there when they would have; in sight, they walk it.
  callStep(n, dt, dp) {
    const g = this.g, P = g.player, d = Math.hypot(n.callX - n.x, n.callZ - n.z);
    if (d < 6) { n.order = null; this.crewSay(n, n.callGate ? this.crewPick(['At the gate. Out.', 'At the gate, waiting on you. Out.']) : this.crewPick(['At your position. Out.', 'Made it. Out.', 'With you. Out.'])); n.callGate = false; return false; }
    if (dp > 60 && !this.inSight(n, dp)) {
      if (n.callETA == null) n.callETA = g.time + d / 3.4;
      if (g.time < n.callETA) { if (this.walkOutOfCamp(n, dt, dp)) return true; this.trek(n, n.callX, n.callZ, 3.4, dt, dp); n.state = .7; n.phase += 3.4 * dt * 2.1; this.settleY(n, dt); return true; }
      // Arrived: by you, if you are still there; otherwise where you said, and they come on from there.
      const nearYou = Math.hypot(P.x - n.callX, P.z - n.callZ) < 60, a = rand() * 6.28;
      const bx = nearYou ? P.x : n.callX, bz = nearYou ? P.z : n.callZ;
      n.x = bx + Math.cos(a) * 6; n.z = bz + Math.sin(a) * 6; n.y = g.world.groundBelow(n.x, P.y + 1.2, n.z, 48); n.vy = 0;
      n.order = null; n.callETA = null;
      this.crewSay(n, this.crewPick(['At your position. Out.', 'Made it. Out.', 'With you. Out.']));
      return false;
    }
    if (this.walkOutOfCamp(n, dt, dp)) return true;
    this.trek(n, n.callX, n.callZ, 3.4, dt, dp); n.state = .7; n.phase += 3.4 * dt * 2.1; this.settleY(n, dt);
    return true;
  }

  // What the crew say over the radio of their own accord: hurt and needing help, and, in a settlement, where they are if you want to find them.
  crewRadioTalk(dt) {
    const g = this.g, P = g.player;
    for (const n of this.followers) {
      if (n.dead) continue;
      const first = n.name.split(' ')[0];
      if (n.hp < n.maxHp * .3) {
        if (!n.lowSaid) { n.lowSaid = true; this.crewChorus(n, 'hurt', ['I am hit bad. Need patching up. Over.', 'Took a bad one. Could use a medkit. Over.', 'Bleeding here. Not good. Over.', `${first} here. I am hurt. Badly. Over.`], ['Me too. I am hit as well. Over.', 'Same here. Took one too. Over.', 'Not just them. I am bleeding too. Over.']); }
      } else if (n.hp > n.maxHp * .6) n.lowSaid = false;
      // Settled somewhere in a settlement you are not right next to them in: now and then, where to find them.
      if (n.visit !== undefined && n.task && n.arrived && g.time - (n.inviteAt ?? -1e9) > 360 && Math.hypot(n.x - P.x, n.z - P.z) > 18) {
        const c = g.layout.camps[n.visit], poi = n.task.poi;
        const atBar = c && c.bar && c.bar.pois.includes(poi), atHall = c && c.hallPois && c.hallPois.includes(poi);
        if ((atBar || atHall) && rand() < dt * .02) {
          n.inviteAt = g.time;
          this.crewSay(n, atBar ? this.crewPick(['At the bar if you want a drink. Over.', 'Got a seat at the bar. Join me? Over.', 'Bar is quiet. Come sit. Out.'])
            : c.spots.pulpit && this.inService(c) ? this.crewPick(c.key === 'garvey' ? ['Sitting in on the service. Come by if you want. Out.', 'In the church. Reverend is going strong today. Out.'] : [`Sitting in at ${c.hallName}. Come by if you want. Out.`, `Over in ${c.hallName}. Worth a listen. Out.`]) : this.crewPick(['In the hall, resting my feet. Out.', 'Taking a seat in the hall a while. Out.']));
        }
      }
    }
  }

  // The camp a companion can be let loose in: you are well inside a holding camp that is calm, they are inside it too, and not far off.
  companionCamp(n, dp) {
    const P = this.g.player, sim = this.g.campSim;
    if (dp > COMPANION_ROAM) return null;
    for (const c of this.g.layout.camps) {
      if (P.x < c.x0 + 3 || P.x > c.x1 - 3 || P.z < c.z0 + 3 || P.z > c.z1 - 3) continue;
      const inside = n.x > c.x0 + 2 && n.x < c.x1 - 2 && n.z > c.z0 + 2 && n.z < c.z1 - 2;
      if (!inside || sim.state[c.id].status !== 'holding' || this.campPanic(c) > .3 || !c.nav) return null;
      return c;
    }
    return null;
  }

  // Done with the camp (you left, or wandered too far, or trouble started): whatever they were doing is dropped, and their spot is free.
  leaveVisit(n) {
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    n.task = null; n.path = null; n.pathI = 0; n.arrived = false; n.visit = undefined; n.exit = null;
    if (n.y > STREET_Y && n.y < STREET_Y + 1.5) n.y = STREET_Y;
  }

  // Something to do in the camp, near where you are: a seat, a stall, a spot to talk, the bar now and then, or just somewhere to stand.
  companionTask(n, c) {
    const P = this.g.player;
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    n.stuckT = 0; n.stuckN = 0; n.lastX = n.x; n.lastZ = n.z;
    const near = (q) => !q.by && COMPANION_DOES.has(q.kind) && Math.hypot(q.x - P.x, q.z - P.z) < COMPANION_ROAM * .7;
    let pool = c.bar && rand() < COMPANION_BAR ? c.bar.pois.filter((q) => near(q) && q.kind !== 'browse') : [];
    if (!pool.length) pool = c.pois.filter(near);
    let poi = pool.length && rand() < .85 ? this.crewPick(pool) : null;
    const loose = !poi;
    if (loose) { const a = rand() * 6.283, r = 3 + rand() * 9; poi = { x: P.x + Math.cos(a) * r, z: P.z + Math.sin(a) * r, kind: 'stand' }; }
    else poi.by = n;
    const kind = poi.kind;
    n.task = { poi, kind, loose, t: kind === 'sit' ? 40 + rand() * 80 : kind === 'browse' ? 12 + rand() * 18 : 15 + rand() * 35 };
    n.path = null; n.pathI = 0; n.arrived = false;
  }

  // Walking with you outside a camp, or making their way out of one to you.
  travelWith(n, dt, dp) {
    const g = this.g, w = g.world, P = g.player;
    if (dp > 55) {
      // Lost contact: they catch up the way people do when nobody is looking.
      const a = rand() * 6.28;
      n.x = P.x + Math.cos(a) * 6; n.z = P.z + Math.sin(a) * 6; n.y = this.g.world.groundBelow(n.x, P.y + 1.2, n.z, 48); n.vy = 0;
      n.exit = null;
      return;
    }
    if (n.pace === undefined) { n.pace = .9 + rand() * .25; n.hesitate = 1.4 + rand() * 1.8; }
    // Still inside a camp's wall: out the way people walk, by the paths and through a gate, not straight at the wall.
    if (this.walkOutOfCamp(n, dt, dp)) return;
    // On the move they walk where you walked: each a distance back along your track and a little to one side of it, so turning on the
    // spot or sidestepping does not send them swinging round you. Stopped, they drift about near you on their own, and look around.
    const idx = Math.max(0, this.followers.indexOf(n)), trail = this.trail;
    const moving = g.time - (this.trailAt || -9) < 1.2;
    // Out to your sides more than behind you: the first two either side of you and only a step back, anyone after them wider and
    // further back on a side of their own. Each keeps a little of their own on top, so it never looks drilled.
    const rank = Math.floor(idx / 2), side = idx % 2 ? 1 : -1;
    if (n.lat === undefined || n.latIdx !== idx) { n.latIdx = idx; n.lat = side * (COMPANION_SIDE[0] + rank * COMPANION_SIDE[1] + rand() * .9); n.back = COMPANION_GAP[0] + rank * COMPANION_GAP[1] + rand() * .8; }
    let tx, tz;
    if (moving) {
      // Back along the track to this companion's place in the line.
      const want = n.back + (n.pace - 1) * 2;
      let left = want, px2 = P.x, pz2 = P.z, dx2 = 0, dz2 = -1;
      for (let k = trail.length - 1; k >= 0 && left > 0; k--) {
        const q = trail[k], sx = px2 - q.x, sz = pz2 - q.z, l = Math.hypot(sx, sz);
        if (l < .001) continue;
        dx2 = sx / l; dz2 = sz / l;
        const step = Math.min(l, left);
        px2 -= dx2 * step; pz2 -= dz2 * step; left -= step;
      }
      if (left > 0) { px2 -= dx2 * left; pz2 -= dz2 * left; }
      tx = px2 - dz2 * n.lat; tz = pz2 + dx2 * n.lat;
      n.idleT = 0;
    } else {
      // Waiting about: a new spot now and then, never far, and a look round once there.
      if ((n.idleT = (n.idleT || 0) - dt) <= 0 || n.idleX === undefined) {
        n.idleT = COMPANION_IDLE[0] + rand() * (COMPANION_IDLE[1] - COMPANION_IDLE[0]);
        if (n.idleX === undefined || rand() < .7) {
          // Somewhere off to their own side of you, not crowding in behind.
          const a = Math.atan2(n.x - P.x, n.z - P.z) + (rand() - .5) * 1.6, r = 3.2 + rand() * (3 + this.followers.length);
          n.idleX = P.x + Math.sin(a) * r; n.idleZ = P.z + Math.cos(a) * r;
        }
      }
      // If you drift off while they wait, their spot comes with you.
      if (Math.hypot(n.idleX - P.x, n.idleZ - P.z) > 9 + this.followers.length) { n.idleX = P.x + (n.x - P.x) * .4; n.idleZ = P.z + (n.z - P.z) * .4; }
      tx = n.idleX; tz = n.idleZ;
    }
    // Nobody stands in anybody else's way, or in yours.
    for (const m of this.followers) {
      if (m === n) continue;
      const ax = tx - m.x, az = tz - m.z, d0 = Math.hypot(ax, az);
      if (d0 < COMPANION_APART && d0 > .01) { tx += ax / d0 * (COMPANION_APART - d0); tz += az / d0 * (COMPANION_APART - d0); }
    }
    { const ax = tx - P.x, az = tz - P.z, d0 = Math.hypot(ax, az); if (d0 < 2.2 && d0 > .01) { tx = P.x + ax / d0 * 2.2; tz = P.z + az / d0 * 2.2; } }
    // You have gone down into a hole or up onto something: a spot that is not on your level is no place to be. They head in to you, and
    // down off the edge if that is the way.
    if (Math.abs(n.y - P.y) > 2.5 && !P.fly) {
      const ax = tx - P.x, az = tz - P.z, d0 = Math.hypot(ax, az) || 1;
      tx = P.x + ax / d0 * 1.6; tz = P.z + az / d0 * 1.6;
    }
    // The target itself eases from place to place, so a change of mind is a change of direction, not a jerk.
    if (n.tx === undefined) { n.tx = tx; n.tz = tz; }
    const ease = Math.min(1, dt * (moving ? 9 : 2.5));
    n.tx += (tx - n.tx) * ease; n.tz += (tz - n.tz) * ease;
    const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
    // Set off once properly out of place, and keep going until properly there.
    if (n.following ? d < .5 : d > (moving ? 1 : n.hesitate)) n.following = !n.following;
    // On the move: your pace, plus a little to close the gap to their place, never a sprint past you to get there. Far behind they
    // hurry more, up to a run.
    const ps = this.pSpeed || 0;
    const want = n.following ? Math.min(7, moving ? ps + Math.min(d > 8 ? 3 : 1.4, d * .4) : Math.max(1.1, Math.min(2.2, d * .9)) * n.pace) : 0;
    n.v = (n.v || 0) + Math.sign(want - (n.v || 0)) * Math.min(Math.abs(want - (n.v || 0)), dt * 5);
    const head = Math.atan2(Math.sin(P.yaw), -Math.cos(P.yaw));
    // Two that have ended up shoulder to shoulder ease apart.
    for (const m of this.followers) {
      if (m === n) continue;
      const ax = n.x - m.x, az = n.z - m.z, d0 = Math.hypot(ax, az);
      if (d0 < 1.4 && d0 > .01) { const nx = n.x + ax / d0 * dt * 1.5, nz = n.z + az / d0 * dt * 1.5; if (this.canStepTo(n, nx, nz)) { n.x = nx; n.z = nz; } }
    }
    if (n.v > .05 && d > .01) {
      const ux = dx / d, uz = dz / d, step = Math.min(d, n.v * dt);
      // Straight there if they can; if not, along the obstacle one way or the other, the way you slide along a wall.
      let moved = false;
      const side = n.slide || (n.slide = rand() < .5 ? 1 : -1);
      for (const [mx, mz] of [[ux, uz], [ux, 0], [0, uz], [ux * .3 - uz * .9 * side, uz * .3 + ux * .9 * side], [ux * .3 + uz * .9 * side, uz * .3 - ux * .9 * side]]) {
        const l = Math.hypot(mx, mz);
        if (l < .05) continue;
        const nx = n.x + mx / l * step, nz = n.z + mz / l * step;
        if (this.canStepTo(n, nx, nz)) { n.x = nx; n.z = nz; moved = true; break; }
      }
      if (moved) n.stuckT = Math.max(0, (n.stuckT || 0) - dt * 2);
      else n.stuckT = (n.stuckT || 0) + dt;
      if (n.aim <= 0) n.yaw = Math.atan2(ux, uz);
      n.phase += step * 2.1;
      // On the move they keep walking, shooting or not: the legs go, and the gun stays up and pointed while they aim.
      n.state = .7;
      if (n.aim > 0) n.readyT = Math.max(n.readyT || 0, this.g.time + .8);
    } else {
      n.state = n.aim > 0 ? 3 : 0;
      n.stuckT = 0;
      // Stood about: they look at you, or the way you are looking, or off at something of their own, and change their mind now and then.
      if (n.aim <= 0 && (n.lookT = (n.lookT || 0) - dt) <= 0) {
        n.lookT = 2 + rand() * 4;
        const r = rand();
        n.yaw = r < .35 ? Math.atan2(P.x - n.x, P.z - n.z) : r < .6 ? head + (rand() - .5) * .8 : rand() * 6.283;
      }
    }
    // Stuck behind something and falling behind (you went up where they cannot follow): they catch up the way people do when nobody is
    // looking, a few steps behind you, never while you can see them do it.
    if ((n.stuckT || 0) > 2.5 && d > 6) {
      const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), ahead = (n.x - P.x) * fx + (n.z - P.z) * fz;
      // Properly stuck for a while, they catch up anyway: better a step you might glimpse than someone left stood against a wall.
      if (ahead < 0 || n.stuckT > COMPANION_GIVE_UP || !w.los(P.x, P.y + 2.4, P.z, n.x, n.y + 2, n.z)) {
        const bx = P.x - fx * 3, bz = P.z - fz * 3;
        if (!w.solid(Math.floor(bx), Math.floor(P.y + .05) + 1, Math.floor(bz))) { n.x = bx; n.z = bz; n.y = w.groundBelow(bx, P.y + 1.2, bz, 48); n.vy = 0; n.stuckT = 0; }
      }
    }
    this.settleY(n, dt);
  }

  // Their feet on the ground: up a step at a time, down a step the same way, and off anything higher than a step they fall, faster and
  // faster, and land hard if it was a long way.
  settleY(n, dt) {
    const gy = this.g.world.groundBelow(n.x, n.y + 1.2, n.z, 48);
    if (gy > n.y) { if (gy - n.y <= 1.1) n.y += Math.min(gy - n.y, dt * 14); n.vy = 0; return; }
    if (!(n.vy < 0) && n.y - gy <= 1.1) { n.y -= Math.min(n.y - gy, dt * 14); n.vy = 0; return; }
    n.vy = Math.max(-40, (n.vy || 0) - 28 * dt);
    n.y += n.vy * dt;
    if (n.y <= gy) {
      const hit = -n.vy;
      n.y = gy; n.vy = 0;
      // A long drop hurts, but it never finishes anyone off: they get up, winded, with at least a quarter of their health.
      if (hit > 16) n.hp = Math.max(Math.min(n.hp, n.maxHp * .25), n.hp - (hit - 16) * 3 * (1 - CREW_ARMOUR[crewArmourTier(n)].cut));
    }
  }

  // Only onto ground they could step up onto (a kerb, a stair) with room to stand there: never up the face of a wall or a cliff.
  canStepTo(n, nx, nz) {
    const w = this.g.world;
    const gyN = w.groundBelow(nx, n.y + 1.2, nz, 8), sy = Math.floor(gyN + .05), cx = Math.floor(nx), cz = Math.floor(nz);
    return gyN - n.y <= 1.1 && !w.solid(cx, sy, cz) && !w.solid(cx, sy + 1, cz) && !w.solid(cx, sy + 2, cz);
  }

  // A companion inside a camp's wall while you are elsewhere: along the camp's paths to the gate nearest you (or to you, if you are in
  // the same camp), then on from there as usual. Returns true while still on the way.
  walkOutOfCamp(n, dt, dp) {
    const P = this.g.player;
    const c = this.g.layout.camps.find((k) => n.x > k.x0 + 1 && n.x < k.x1 - 1 && n.z > k.z0 + 1 && n.z < k.z1 - 1);
    if (!c || !c.nav || dp < 8) { n.exit = null; return false; }
    const same = P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1;
    if (!n.exit || n.exit.camp !== c.id || n.exit.at + 6 < this.g.time) {
      if (this.pathBudget <= 0) return false;
      this.pathBudget--;
      let gx = P.x, gz = P.z;
      if (!same) {
        const g = (c.gates || []).slice().sort((a, b) => Math.hypot(a.cx - P.x, a.cz - P.z) + Math.hypot(a.cx - n.x, a.cz - n.z) - Math.hypot(b.cx - P.x, b.cz - P.z) - Math.hypot(b.cx - n.x, b.cz - n.z))[0];
        if (!g) return false;
        const inX = g.horiz ? 0 : (g.side === 'W' ? 1 : -1), inZ = g.horiz ? (g.side === 'N' ? 1 : -1) : 0;
        gx = g.cx + inX * 9; gz = g.cz + inZ * 9;
        n.exitOut = { x: g.cx - inX * 6, z: g.cz - inZ * 6 };
      } else n.exitOut = null;
      const path = this.findPath(c, n.x, n.z, gx, gz);
      n.exit = path ? { camp: c.id, path, i: path.length > 2 ? 2 : 0, at: this.g.time } : null;
      if (!n.exit) return false;
    }
    const e = n.exit;
    let tx, tz;
    if (e.i < e.path.length) { tx = e.path[e.i]; tz = e.path[e.i + 1]; }
    else if (n.exitOut) { tx = n.exitOut.x; tz = n.exitOut.z; }
    else { n.exit = null; return false; }
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), speed = (dp > 20 ? 5.2 : 3.2) * (n.pace || 1), step = speed * dt;
    if (d <= step) {
      n.x = tx; n.z = tz;
      if (e.i < e.path.length) e.i += 2; else n.exitOut = null;
    } else { n.x += dx / d * step; n.z += dz / d * step; }
    if (d > .01 && n.aim <= 0) n.yaw = Math.atan2(dx, dz);
    n.phase += step * 2.1;
    n.state = .7;
    if (n.aim > 0) n.readyT = Math.max(n.readyT || 0, this.g.time + .8);
    this.settleY(n, dt);
    return true;
  }

  // How many will follow you: three to start, more as word gets round that you are worth following, up to eight.
  crewRoom() { return this.g.cheats && this.g.cheats.crew ? 99 : Math.max(3, Math.min(8, 3 + Math.floor(Math.max(0, this.g.player.crewRep || 0) / 20))); }

  // A companion out of nowhere, for the dev menu: next to you and already on your frequency, kitted out to the tier asked for
  // (0 street clothes and a bat, up to 3 a plate carrier and a machine gun). Over the crew limit if need be.
  devCompanion(tier) {
    const g = this.g, P = g.player, kit = [['bat', null], ['pistol', 1], ['rifle', 2], ['lmg', 3]][tier] || ['bat', null];
    const a = P.yaw + Math.PI + (rand() - .5) * 1.4, x = P.x + Math.sin(a) * 2, z = P.z - Math.cos(a) * 2;
    const n = new NPC('follower', x, P.y, z, { weapon: kit[0], variant: wardrobeRow([kit[1] ? CREW_ARMOUR[kit[1]].wear : 'civ']), hp: 400 });
    n.name = `${n.name.split(' ')[0]} ${SURVIVOR_SURNAMES[(n.personaSeed >>> 3) % SURVIVOR_SURNAMES.length]}`;
    n.home = -1; n.purse = 20; n.joined = g.day; n.kills = 0; n.slot = this.followers.length * 2.1 + 1;
    if (kit[0] !== 'bat') n.gunFrom = 'the dev menu';
    this.list.push(n);
    this.followers.push(n);
    return n;
  }

  // What your crew think of you, and so what the people you might take on hear about you.
  crewRepAdd(d) { const P = this.g.player; P.crewRep = Math.max(-40, Math.min(100, (P.crewRep || 0) + d)); }

  // On the crew's own channel: you, or one of them.
  crewSay(n, text) {
    if (n && this.lost.includes(n)) return;    // not on your channel until you have found them
    // The group signs off with "Over", the same as you.
    if (n) {
      text = text.replace(/\bOut\.$/, 'Over.');
      (this.crewRecent || (this.crewRecent = [])).push({ text, t: this.g.time });
      if (this.crewRecent.length > 30) this.crewRecent.shift();
    }
    this.g.ui.crewRadio(n ? n.name : null, text);
  }

  // One of these, but not one anybody in the group has said in the last few minutes.
  crewPick(list) {
    const g = this.g, recent = (this.crewRecent || []).filter((r) => g.time - r.t < 300).map((r) => r.text);
    const fresh = list.filter((t) => !recent.includes(String(t).replace(/\s*Over\.$/, '')));
    const pick = pickOf(fresh.length ? fresh : list);
    // Held for a moment even before it is said, so two answers picked together do not match.
    if (typeof pick === 'string') (this.crewRecent || (this.crewRecent = [])).push({ text: pick.replace(/\s*Over\.$/, ''), t: g.time });
    return pick;
  }

  // Something you say to the group that nothing was pressed for: typed out by the radio calls first, then sent.
  crewType(text, done) { this.g.ui.crewType(text, done); }

  // Something you say to the group from a button in the radio menu: typed out at the foot of its log, then sent.
  crewSend(text, then) { this.g.ui.typeOut({ chan: 'crew', text, menu: true, send: () => this.crewSay(null, text), then }); }

  // Someone on the group's frequency, a while from now, if they are still alive to say it.
  crewAt(n, text, ms) {
    const g = this.g;
    setTimeout(() => { if (g.state === 'play' && !n.dead) this.crewSay(n, text); }, ms);
  }

  // Asking the group how they are: one, two or three of them answer, depending on how many there are, and now and then another one
  // has something to say back.
  crewCheckIn() {
    const g = this.g, P = g.player, live = this.followers.filter((f) => !f.dead);
    if (!live.length || g.time < (this.checkInUntil || 0)) return;
    this.checkInUntil = g.time + 60;
    this.crewSend(this.crewPick(['All units, check in. Over.', 'Group, check in. Over.', 'Radio check. Everyone sound off. Over.']), () => this.checkInAnswers(live));
  }

  checkInAnswers(live) {
    const g = this.g, P = g.player;
    live = live.filter((f) => !f.dead);
    if (!live.length) { this.checkInUntil = 0; return; }
    const first = (f) => f.name.split(' ')[0], night = g.tod < .22 || g.tod > .88;
    const status = (f) => {
      const c = g.layout.camps[f.orderCamp], d = Math.hypot(f.x - P.x, f.z - P.z);
      if (f.hp < f.maxHp * .35) return this.crewPick(['Hurting, but upright. Could use a medkit. Over.', `${first(f)} here. Took a knock. I will live. Over.`, 'Not great. Bleeding a bit. Over.']);
      if (f.order === 'hold') return this.crewPick(['Off duty, feet up. All quiet here. Over.', 'Still standing down. Nothing to report. Over.', 'Resting. Shout when you need me. Over.']);
      if (f.order === 'camp' && c) return f.atCamp ? this.crewPick([`At ${c.name.replace(/\.$/, '')}. Quiet here. Over.`, `Safe at ${c.name.replace(/\.$/, '')}. Got a hot meal, even. Over.`]) : this.crewPick([`Still on the road to ${c.name.replace(/\.$/, '')}. Over.`, `Halfway to ${c.name.replace(/\.$/, '')}. Nothing following me. Over.`]);
      if (f.order === 'call') return this.crewPick(['Still coming to you. Hold on. Over.', 'On my way to your position. Over.']);
      if (d > 60) return this.crewPick(['Fell behind a bit. Catching up. Over.', 'Lost sight of you. Coming. Over.']);
      return this.crewPick(['Right behind you. Over.', 'All good. Eyes on the street. Over.', 'Fine. Bored, but fine. Over.', `${f.weapon && f.ammo === 0 ? 'Out of rounds, for what it is worth.' : 'Ammo is holding.'} Over.`, night ? 'Cold, but fine. Over.' : 'Good here. Over.']);
    };
    // What another one has to say back.
    const chime = (a, b) => a.hp < a.maxHp * .35
      ? [this.crewPick([`Hang in there, ${first(a)}. Out.`, `I have got a bandage if you need it, ${first(a)}. Out.`]), null]
      : this.crewPick([
        [`${first(a)} snores, for the record. Over.`, 'I do not. Out.'],
        [`${first(a)}, you still owe me for the last round. Over.`, 'Put it on my tab. Out.'],
        ['Quiet day. Too quiet. Over.', `Do not jinx it, ${first(b)}. Out.`],
        [`Good to hear your voice, ${first(a)}. Out.`, null],
        ['Anyone else starving? Over.', `Since yesterday, ${first(b)}. Out.`],
        [`${first(a)}, did you take my lighter? Over.`, 'Define take. Out.'],
        [night ? 'Anyone else see that light on the hill? Over.' : 'Anyone else hear that? Over.', 'Nothing here. Out.'],
      ]);
    const who = [...live].sort(() => rand() - .5).slice(0, Math.min(3, live.length)), used = new Set();
    let t = 4000 + rand() * 4000;
    for (const f of who) {
      this.crewAt(f, status(f), t);
      t += 3000 + rand() * 3000;
      const others = live.filter((o) => o !== f);
      if (others.length && rand() < .45) {
        const b = this.crewPick(others);
        let [say, back] = chime(f, b);
        for (let k = 0; k < 6 && used.has((back || say).slice(0, 14)); k++) [say, back] = chime(f, b);
        if (used.has((back || say).slice(0, 14))) continue;
        used.add((back || say).slice(0, 14));
        this.crewAt(b, say, t);
        t += 2500 + rand() * 2500;
        if (back) { this.crewAt(f, back, t); t += 2500 + rand() * 2500; }
      }
    }
    // Nobody asks again until they have all answered.
    this.checkInUntil = g.time + t / 1000;
    setTimeout(() => { if (g.ui.modal === 'map' && g.ui.radioChan === 'crew') g.ui.renderRadio(); }, t + 50);
  }

  // An answer takes a moment: they have to get to the radio, and think.
  crewReply(n, text) {
    const g = this.g;
    setTimeout(() => { if (g.state === 'play' && !n.dead) this.crewSay(n, text); }, 4000 + rand() * 5000);
  }

  // Who you already had when it all started: none, one or two people from your own settlement, family or old friends. They are at home in the
  // camp when you wake, already on your frequency, and stay there until you ask them along. `apart`: you have come in off the road, and
  // neither of you has known since before the outbreak whether the other was alive. They are not with you until you have found them, and
  // finding them is a quest of its own.
  startingGroup(c, apart = false) {
    const r = rand(), count = r < .3 ? 0 : r < .75 ? 1 : 2;
    if (!count) return;
    const pool = this.list.filter((n) => n.kind === 'resident' && n.camp === c.id && !n.dead && !n.kid && !n.patient && !n.clinic && !n.mech && !n.doctor && !n.evacuee);
    const bonds = [...BONDS];
    for (let k = 0; k < count && pool.length; k++) {
      const n = pool.splice(Math.floor(rand() * pool.length), 1)[0];
      if (!this.recruit(n, true)) break;
      n.bond = bonds.splice(Math.floor(rand() * bonds.length), 1)[0];
      // Family has your surname.
      const you = String(this.g.player.charName || '').split(' ');
      if (n.bond === 'Sibling' && you.length > 1) {
        let firstName = n.name.split(' ')[0];
        if (firstName === you[0]) firstName = pickOf(SURVIVOR_NAMES.filter((q) => q !== you[0]));
        n.name = `${firstName} ${you.slice(1).join(' ')}`;
      }
      // They have what anyone grabbed on the way out: the clothes they stand in, something to swing, and next to nothing in their pocket.
      n.setWeapon(pickOf(['bat', 'bat', 'machete']));
      n.gunFrom = null;
      if (crewArmourTier(n) > 0) n.variant = wardrobeRow(['civ']);
      n.purse = Math.floor(rand() * 8);
      n.order = 'camp'; n.orderCamp = c.id; n.atCamp = true;
      if (apart) { this.followers.splice(this.followers.indexOf(n), 1); this.lost.push(n); }
    }
    if (this.lost.length) { this.g.jobs.startReunion(c, this.lost); this.g.saveGame(); }
  }

  // Found: they are with you from here on. come: they will be at the gate when you go out; otherwise they stay where they are until asked.
  reunite(n, come) {
    const i = this.lost.indexOf(n);
    if (i < 0) return;
    this.lost.splice(i, 1);
    n.slot = this.followers.length * 2.1 + 1;
    n.joined = this.g.day;
    this.followers.push(n);
    if (come) {
      const c = this.g.horde.inCamp(n.x, n.z, 0);
      n.order = c ? 'gate' : null; n.gateCamp = c ? c.id : null; n.atCamp = false;
    }
    this.g.jobs.found(n);
  }

  recruit(n, quiet = false) {
    if (!quiet && this.followers.length >= this.crewRoom()) return false;
    n.kind = 'follower';
    n.home = n.camp;
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    n.task = null;
    n.slot = this.followers.length * 2.1 + 1;
    // Someone you travel with tells you their surname.
    if (n.name && !n.name.includes(' ')) n.name = `${n.name} ${SURVIVOR_SURNAMES[(n.personaSeed >>> 3) % SURVIVOR_SURNAMES.length]}`;
    n.hp = Math.max(n.hp, 400);
    n.maxHp = Math.max(n.maxHp, n.hp); n.bodyHp = n.maxHp;
    // Whatever they had in their pockets: not much. It grows with their share of the work.
    n.purse = n.purse ?? 5 + Math.floor(rand() * 30);
    n.joined = this.g.day;
    n.kills = n.kills || 0;
    if (n.camp >= 0) {
      const st = this.camps[n.camp];
      st.npcs = st.npcs.filter((m) => m !== n);
      this.g.campSim.state[n.camp].folk = Math.max(0, this.g.campSim.state[n.camp].folk - 1);
    }
    this.followers.push(n);
    const contact = this.g.player.dlg?.contacts?.[contactId(n)];
    if (contact) { contact.resident = false; contact.name = n.name; }
    if (!quiet) this.crewReply(n, this.crewPick(['On this frequency now. Glad to be along. Out.', 'Radio check. Right behind you. Out.', "Reading you. Let's see where this goes. Out."]));
    return true;
  }

  // Your companions, for the save: who they are, what they carry, how hurt they are, and where they stand.
  followersToSave(list = this.followers) {
    return list.filter((n) => !n.dead).map((n) => ({
      name: n.name, weapon: n.weaponName || null, variant: n.variant, look: lookOf(n), personaId: n.personaId, loreId: n.loreId, hp: n.hp, maxHp: n.maxHp, title: n.title || null,
      camp: n.camp, home: n.home ?? n.camp, campKey: n.campKey, campName: n.campName, personaSeed: n.personaSeed, hired: !!n.hired,
      purse: n.purse || 0, joined: n.joined ?? null, kills: n.kills || 0, gunFrom: n.gunFrom || null, marketHire: !!n.marketHire,
      order: n.order || null, orderCamp: n.orderCamp ?? null, atCamp: !!n.atCamp, callX: n.callX ?? null, callZ: n.callZ ?? null,
      bond: n.bond || null, gateCamp: n.gateCamp ?? null, x: n.x, y: n.y, z: n.z,
    }));
  }

  followersFromSave(list, into = this.followers) {
    into.length = 0;
    for (const d of list || []) {
      const n = new NPC('follower', d.x, d.y, d.z, { name: d.name, weapon: d.weapon, variant: d.variant, hp: d.maxHp || d.hp, title: d.title || undefined, campKey: d.campKey, campName: d.campName, personaSeed: d.personaSeed });
      if (d.look != null) n.look = d.look;
      if (d.personaId) n.personaId = d.personaId;
      if (d.loreId) n.loreId = d.loreId;
      n.hp = d.hp; n.camp = d.camp ?? -1; n.home = d.home ?? n.camp; n.hired = !!d.hired;
      n.purse = d.purse || 0; n.joined = d.joined ?? this.g.day; n.kills = d.kills || 0; n.gunFrom = d.gunFrom || null; n.marketHire = !!d.marketHire;
      n.order = d.order || null; n.orderCamp = d.orderCamp ?? null; n.atCamp = !!d.atCamp; n.callX = d.callX ?? null; n.callZ = d.callZ ?? null;
      n.bond = d.bond || null; n.gateCamp = d.gateCamp ?? null;
      if (n.name && !n.name.includes(' ')) n.name = `${n.name} ${SURVIVOR_SURNAMES[(n.personaSeed >>> 3) % SURVIVOR_SURNAMES.length]}`;
      this.list.push(n);
      into.push(n);
    }
  }

  // Where a companion can be kitted out: inside a settlement that is still standing, with them there beside you.
  crewShop(n) {
    const g = this.g, P = g.player, c = g.horde.inCamp(P.x, P.z, 0);
    if (!c || g.campSim.state[c.id].status !== 'holding') return { camp: null, why: 'Kit can only be bought inside a settlement.' };
    if (n && Math.hypot(n.x - P.x, n.z - P.z) > 60) return { camp: c, why: `${n.name.split(' ')[0]} has to be here with you.` };
    return { camp: c, why: null };
  }

  // Who pays for it: they put in what they have, and you make up the rest.
  crewSplit(n, cost) {
    const theirs = Math.min(n.purse || 0, cost);
    return { theirs, yours: cost - theirs };
  }

  crewBuy(n, what, id) {
    const g = this.g, P = g.player;
    if (this.crewShop(n).why) return false;
    const cost = what === 'armour' ? CREW_ARMOUR[id].cost : CREW_GUNS[id];
    if (!cost) return false;
    const { theirs, yours } = this.crewSplit(n, cost);
    if (P.scrip < yours) return false;
    n.purse -= theirs;
    P.scrip -= yours;
    if (what === 'armour') n.variant = wardrobeRow([CREW_ARMOUR[id].wear]);
    else { n.setWeapon(id); n.gunFrom = this.crewShop(n).camp.name; }
    const first = n.name.split(' ')[0];
    this.crewSend(what === 'armour' ? `${first}, got you a ${CREW_ARMOUR[id].name.toLowerCase()}. Over.` : `${first}, the ${CREW_GUN_NAMES[id]} is yours. Over.`, () => this.crewReply(n, this.crewPick(['Appreciate it. Out.', 'That will help. Out.', 'Now we are talking. Out.', 'Owe you one. Out.', theirs ? `Put ${theirs} of mine in. Fair. Out.` : 'On you, then. Thanks. Out.'])));
    return true;
  }

  // Paid for: they come with you, and the bar is one short until someone else turns up looking for work.
  hire(n) {
    const camp = n.camp, fee = n.hire ? n.hire.fee : 0;
    if (!this.recruit(n)) return false;
    n.hired = true;
    // Most of the fee is gone the same day. A little of it they keep by.
    n.purse = Math.round(fee * .15);
    delete n.hire;
    if (camp >= 0) (this.g.campSim.state[camp].hired || (this.g.campSim.state[camp].hired = [])).push(this.g.day);
    return true;
  }

  // Sent back to their settlement in person, from a conversation: no radio, they just go, and stay in the group.
  sendHome(n) {
    const c = this.crewHomeCamp(n);
    if (!c) return;
    n.order = 'camp'; n.orderCamp = c.id; n.campETA = null;
    n.atCamp = n.x > c.x0 + 2 && n.x < c.x1 - 2 && n.z > c.z0 + 2 && n.z < c.z1 - 2;
  }

  // Let go from the group, from the Group menu: said over the radio, and they make their own way.
  crewLetGo(n) {
    const first = n.name.split(' ')[0];
    this.dismiss(n);
    this.crewSend(`${first}, you are free to go. Thank you for everything. Over.`, () => this.crewReply(n, this.crewPick(['Understood. Take care of yourself. Out.', 'Fair enough. It was good while it lasted. Out.', 'Copy. Look after yourself out there. Out.'])));
  }

  dismiss(n) {
    const i = this.followers.indexOf(n);
    if (i >= 0) {
      rememberCrew(this.g, n);
      this.followers.splice(i, 1);
    }
    this.leaveVisit(n);
    n.kind = 'wanderer';
    n.dx = 0; n.dz = 0;
    n.squad = null;
    n.dest = n.home >= 0 && this.g.campSim.state[n.home].status === 'holding' ? n.home : -1;
    if (n.dest >= 0) this.g.campSim.state[n.home].folk += 1;
  }

  // You have thrown in with these people.
  join(id) {
    const g = this.g, P = g.player, c = g.layout.camps[id];
    P.home = id;
    P.discovered[id] = true;
    g.dialogue.addStanding(id, Math.max(0, 10 - (P.campRep[id] || 0)));
    const j = g.jobs.active.find((a) => a.type === 'migrate' && !a.escort);
    if (j) { j.ended = 'done'; g.jobs.active.splice(g.jobs.active.indexOf(j), 1); }
    g.audio.simple('coin');
    g.ui.banner(`${c.name} is home now`, 'Their fight is yours, and so is whatever happens to them.');
    g.saveGame();
  }

  // Whichever camp would have someone out at this spot, if any. Nobody walks further than they can get back from.
  patrolHome(x, z, anywhere = false) {
    const g = this.g;
    let near = null, best = anywhere ? 1e9 : PATROL_REACH;
    for (const c of g.layout.camps) {
      if (g.campSim.state[c.id].status !== 'holding') continue;
      const d = Math.max(c.x0 - x, x - c.x1, c.z0 - z, z - c.z1);
      if (d < best) { best = d; near = c; }
    }
    return near;
  }

  // Patrols out of the nearest camp. How thick they are depends on the ground, not on you: crew after crew close in under
  // the wall, the odd one working the wider neighbourhood, and hardly any at the far end of what a camp will reach.
  // Only someone left for dead (anywhere) gets found further out than that.
  spawnRoamers(reach = 110, span = 130, anywhere = false) {
    const g = this.g, w = g.world, P = g.player;
    if (!anywhere && this.list.filter((n) => n.kind === 'roamer').length >= 26) return;
    for (let t = 0; t < 24; t++) {
      const a = rand() * 6.283, r = reach + rand() * span;
      const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
      if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2) continue;
      const gd = g.layout.ground[z * WX + x];
      if (gd !== G.ROAD && gd !== G.WALK && gd !== G.PLAZA) continue;
      if (!w.walk[(x >> 1) + (z >> 1) * w.walkW] || g.horde.campAt(x, z, 12)) continue;
      const near = this.patrolHome(x, z, anywhere);
      if (!near) continue;
      const d = Math.max(near.x0 - x, x - near.x1, near.z0 - z, z - near.z1);
      if (!anywhere) {
        if (rand() > (d < 35 ? 1 : d < 80 ? .65 : d < 140 ? .22 : .07)) continue;
        // Enough on this stretch already, or it would be in plain sight of you.
        const crews = new Set();
        for (const m of this.list) if (m.kind === 'roamer' && (m.x - x) ** 2 + (m.z - z) ** 2 < 95 * 95) crews.add(m.squad);
        if (crews.size >= (d < 60 ? 3 : 1)) continue;
        if (w.los(P.x, P.y + 2.4, P.z, x + .5, w.terrainTop(x, z) + 2, z + .5)) continue;
      }
      this.addCrew(near, x, z, Math.max(10, Math.min(PATROL_REACH, d + (rand() - .5) * 30)), 3 + Math.floor(rand() * 4), rand() < .3);
      return;
    }
  }

  // Owe a camp and stand anywhere its patrols go, and one of its crews comes looking for you: they want the money as much as you
  // want to pay it. Out of sight when it starts, and straight over to you.
  bailCrew() {
    const g = this.g, P = g.player, w = g.world;
    if (!P.alive) return;
    for (const c of g.layout.camps) {
      if (!this.owesBail(c.id) || this.banned(c.id) || g.campSim.state[c.id].status !== 'holding') continue;
      const wall = Math.max(c.x0 - P.x, P.x - c.x1, c.z0 - P.z, P.z - c.z1);
      if (wall < 0 || wall > PATROL_REACH) continue;
      // One of theirs already about: the nearest crew is sent over.
      let near = null, nd = 1e9;
      for (const m of this.list) {
        if (m.dead || m.kind !== 'roamer' || m.factionId !== c.id + 1 || !m.squad) continue;
        const d = Math.hypot(m.x - P.x, m.z - P.z);
        if (d < nd) { nd = d; near = m; }
      }
      if (near && nd < 260) {
        const q = near.squad;
        if (nd > 9 && !(q.seekT > 0)) { q.seekT = 90; q.seekBest = nd; q.stallT = 0; }
        // Hung up on the way: round the block out of sight, and they turn up a street or two away instead.
        if (q.seekT > 0 && nd > 9) {
          if (nd < (q.seekBest ?? 1e9) - 3) { q.seekBest = nd; q.stallT = 0; }
          else if ((q.stallT = (q.stallT || 0) + 4) >= 8) {
            // Round the block and up another street: only ever somewhere you can't see, a fair way off, and only while you can't
            // see them either. Never popped down in front of you.
            const seen = q.members.some((m) => !m.dead && w.los(P.x, P.y + 2.4, P.z, m.x, m.y + 2, m.z));
            const spot = seen || nd < 30 ? null : this.bailSpot(30, 20, true);
            if (spot) {
              for (const m of q.members) if (!m.dead) { m.x = spot[0] + (rand() - .5) * 4; m.z = spot[1] + (rand() - .5) * 4; m.y = w.terrainTop(Math.floor(m.x), Math.floor(m.z)); }
              q.seekBest = Math.hypot(spot[0] - P.x, spot[1] - P.z); q.stallT = 0;
            }
          }
        }
        return;
      }
      // A fresh crew only now and then, from out of sight a good way off, and not while you have a patrol after you for blood.
      if (g.time < (this.bailNext || 0) || P.wanted[-1] > 0) return;
      const spot = this.bailSpot(50, 30, true);
      if (spot) {
        this.bailNext = g.time + 150 + rand() * 90;
        this.addCrew(c, spot[0], spot[1], Math.max(10, Math.min(PATROL_REACH, wall + 10)), 3 + Math.floor(rand() * 2), false);
        const q = this.list[this.list.length - 1].squad;
        q.seekT = 90; q.seekBest = 1e9; q.stallT = 0;
        if (!this.bailSaid || g.time - this.bailSaid > 120) {
          this.bailSaid = g.time;
          g.ui.toast(`A ${c.name} patrol is coming your way. They will take your bail: ${this.bailFor(c.id).toLocaleString('en-US')} spades.`);
        }
      }
      return;
    }
  }

  // Open street a short walk from you that you cannot see from where you stand, if there is any.
  bailSpot(r0, span, hidden = false) {
    const g = this.g, P = g.player, w = g.world;
    let fallback = null;
    for (let t = 0; t < 70; t++) {
      const a = rand() * 6.283, r = r0 + rand() * span;
      const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
      if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2) continue;
      const gd = g.layout.ground[z * WX + x];
      if (gd !== G.ROAD && gd !== G.WALK && gd !== G.PLAZA) continue;
      if (!w.walk[(x >> 1) + (z >> 1) * w.walkW] || g.horde.campAt(x, z, 12)) continue;
      const y = w.terrainTop(x, z);
      if (w.solid(x, y, z) || w.solid(x, y + 1, z)) continue;
      if (!w.los(P.x, P.y + 2.4, P.z, x + .5, y + 2, z + .5)) return [x + .5, z + .5];
      if (!fallback) fallback = [x + .5, z + .5];
    }
    return hidden ? null : fallback;
  }

  addCrew(near, x, z, ring, n, trader) {
    const w = this.g.world;
    const squad = { camp: near, ring, th: Math.atan2(x - near.cx, z - near.cz), turn: rand() < .5 ? 1 : -1, wx: 0, wz: 0, t: 0, members: [] };
    for (let i = 0; i < n; i++) {
      const nx = x + (rand() - .5) * 6, nz = z + (rand() - .5) * 6;
      const weapon = pickOf(near.guardWeapons);
      const m = new NPC('roamer', nx, w.terrainTop(nx, nz), nz, { weapon, variant: wardrobeRow(trader && i === 0 ? near.wardrobe : ['medium']), hp: 320, title: `${near.name} patrol`, campName: near.name, campKey: near.key });
      m.factionId = near.id + 1;
      m.squad = squad;
      m.flank = rand() * 6.283;
      squad.members.push(m);
      if (trader && i === 0) { m.role = rand() < .5 ? 'general' : 'junk'; m.title = 'Road trader'; m.stockKey = `r${Math.floor(rand() * 1e9)}`; }
      this.list.push(m);
    }
    this.nextBeat(squad);
  }

  // Every gate has a pair out in front of it, walking the approach. They are two of the camp's patrols, not extra ones.
  // Replacements walk on out of sight. When the camp is first filled (anywhere) they are simply already there.
  manGates(c, st, anywhere = false) {
    const S = this.g.campSim.state[c.id], P = this.g.player;
    if (S.status !== 'holding' || S.evac) return;
    for (const q of c.gates) {
      const have = this.list.filter((n) => !n.dead && n.squad && n.squad.gate === q).length;
      if (have >= 2) continue;
      const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
      const x = q.cx + .5 + ox * 10, z = q.cz + .5 + oz * 10;
      if (!anywhere && !this.offCamera({ x, y: STREET_Y, z }, Math.hypot(x - P.x, z - P.z))) continue;
      // They count against the patrols the city can have around you, so there are that many fewer out on the wider beats.
      const squad = { camp: c, gate: q, ox, oz, ring: 0, th: 0, turn: 1, wx: x, wz: z, t: 0, members: [] };
      for (let i = have; i < 2; i++) {
        const m = new NPC('roamer', x + (rand() - .5) * 3, STREET_Y, z + (rand() - .5) * 3, { weapon: pickOf(c.guardWeapons), variant: wardrobeRow(['heavy']), hp: 320, title: `${c.name} gate watch`, campName: c.name, campKey: c.key });
        m.factionId = c.id + 1;
        m.squad = squad;
        m.flank = i * Math.PI;
        squad.members.push(m);
        this.list.push(m);
      }
      this.gateBeat(squad);
    }
  }

  // Somewhere out in front of the gate: a few steps to a stone's throw out, either side of it.
  gateBeat(q) {
    const g = q.gate, out = 6 + rand() * 14, side = (rand() - .5) * 22;
    q.wx = g.cx + .5 + q.ox * out + (g.horiz ? side : 0);
    q.wz = g.cz + .5 + q.oz * out + (g.horiz ? 0 : side);
  }

  // On round the camp to the next corner of the beat. Now and then a crew works closer in, or goes further out.
  nextBeat(q) {
    const c = q.camp, hx = (c.x1 - c.x0) / 2, hz = (c.z1 - c.z0) / 2;
    if (rand() < .22) q.ring = 10 + Math.pow(rand(), 2.2) * (PATROL_REACH - 10);
    // When it is bad, nobody wanders: the crews hold a tight line round the wall, never more than a short run from a gate.
    if (this.underStress(c)) q.ring = 8 + rand() * 24;
    q.th += q.turn * (45 + rand() * 50) / (Math.max(hx, hz) + q.ring);
    const ux = Math.sin(q.th), uz = Math.cos(q.th), r = Math.min((hx + q.ring) / (Math.abs(ux) + .001), (hz + q.ring) / (Math.abs(uz) + .001));
    q.wx = Math.max(4, Math.min(WX - 4, c.cx + ux * r));
    q.wz = Math.max(4, Math.min(WZ - 4, c.cz + uz * r));
    q.t = 70;
  }

  // Getting across town on foot: along the long side of the trip first, the way the streets run, and round whatever is in the way.
  trek(n, tx, tz, speed, dt, dp) {
    n.moveT -= dt;
    const dx = tx - n.x, dz = tz - n.z;
    if (n.moveT <= 0) {
      n.moveT = 1.4 + rand() * 2.6;
      if ((Math.abs(dx) > Math.abs(dz)) === (rand() < .86)) { n.dx = Math.sign(dx) || 1; n.dz = 0; } else { n.dx = 0; n.dz = Math.sign(dz) || 1; }
    }
    const bx = n.x, bz = n.z;
    this.walkStep(n, n.dx * speed, n.dz * speed, dt, dp);
    if (Math.abs(n.x - bx) + Math.abs(n.z - bz) > 1e-4) { n.trekT = 0; return; }
    // Boxed in by wrecks with no way round: they climb out over them.
    n.trekT = (n.trekT || 0) + dt;
    if (n.trekT > 1.6) { n.trekT = 0; n.moveT = 0; this.unstick(n); }
  }

  // The nearest bit of open street, with room on every side.
  unstick(n) {
    const w = this.g.world, lot = this.g.layout.lot, open = (x, z) => x > 2 && z > 2 && x < WX - 2 && z < WZ - 2 && !!w.walk[(x >> 1) + (z >> 1) * w.walkW] && !lot[z * WX + x];
    for (let r = 3; r < 60; r += 2) for (let a = 0; a < 14; a++) {
      const x = Math.floor(n.x + Math.cos(a * .449) * r), z = Math.floor(n.z + Math.sin(a * .449) * r);
      if (open(x, z) && open(x + 2, z) && open(x - 2, z) && open(x, z + 2) && open(x, z - 2)) { n.x = x + .5; n.z = z + .5; n.y = w.terrainTop(x, z); return true; }
    }
    return false;
  }

  updatePatrol(n, dt, dp) {
    const q = n.squad;
    n.aim = Math.max(0, n.aim);
    // They will stop for you, as long as they are not in the middle of a fight.
    const wait = dp < 5 && !(n.busyT > 0);
    if (wait) n.yaw = Math.atan2(this.g.player.x - n.x, this.g.player.z - n.z);
    let moved = false;
    if (!wait) {
      let lead = q.members[0];
      while (lead && lead.dead) { q.members.shift(); lead = q.members[0]; }
      let tx, tz, hold = false;
      if ((lead === n || !lead) && q.seekT > 0) {
        // Coming to find you. Once they are with you they wait, and go back to their round after a while.
        const P = this.g.player;
        q.seekT -= dt;
        tx = P.x; tz = P.z;
        if ((n.x - P.x) ** 2 + (n.z - P.z) ** 2 < 25) { hold = true; n.yaw = Math.atan2(P.x - n.x, P.z - n.z); }
      } else if (q.gate && (lead === n || !lead)) {
        // The pair out in front of a gate: walk to a spot, stop there and look out a while, on to the next.
        if ((n.x - q.wx) ** 2 + (n.z - q.wz) ** 2 < 6) {
          q.holdT = (q.holdT ?? 3 + rand() * 6) - dt;
          if (q.holdT > 0) { hold = true; if (n.aim <= 0) n.yaw = Math.atan2(q.ox, q.oz) + Math.sin(this.g.time * .4 + n.tick) * .6; }
          else { q.holdT = undefined; this.gateBeat(q); }
        }
        tx = q.wx; tz = q.wz;
      } else if (lead === n || !lead) {
        q.t -= dt;
        // Called in: a crew out on a wide beat when it turns bad comes straight back to the close line.
        if (q.camp && q.ring > 34 && this.underStress(q.camp)) q.t = 0;
        if (q.t <= 0 || (n.x - q.wx) ** 2 + (n.z - q.wz) ** 2 < 144) this.nextBeat(q);
        tx = q.wx; tz = q.wz;
      } else { tx = lead.x + Math.cos(n.flank) * 3.5; tz = lead.z + Math.sin(n.flank) * 3.5; }
      // A crew that is shooting stops to do it properly. The rest of the time they keep moving.
      const close = lead && lead !== n && (n.x - tx) ** 2 + (n.z - tz) ** 2 < 5;
      const seekNear = q.seekT > 0 && (lead === n || !lead) && dp < 50;
      if (!close && !hold && n.aim <= .4 && seekNear) {
        // The last stretch, straight at you.
        // Only what is actually in the way stops them here, not the street plan: they step up a kerb, and slide along a wall.
        const P = this.g.player, w = this.g.world, ddx = P.x - n.x, ddz = P.z - n.z, dd = Math.hypot(ddx, ddz) || 1;
        const fy = Math.floor(n.y + .05), sp = 4.4 * dt;
        const free = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z); return !w.solid(cx, fy + 1, cz) && !w.solid(cx, fy + 2, cz) && !(w.solid(cx, fy, cz) && w.solid(cx, fy + 3, cz)); };
        const go = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z); n.x = x; n.z = z; if (w.solid(cx, fy, cz)) n.y = fy + 1; };
        const ux = ddx / dd, uz = ddz / dd;
        if (free(n.x + ux * (sp + .4), n.z + uz * (sp + .4))) go(n.x + ux * sp, n.z + uz * sp);
        else if (free(n.x + Math.sign(ux) * (sp + .4), n.z)) go(n.x + Math.sign(ux) * sp, n.z);
        else if (free(n.x, n.z + Math.sign(uz) * (sp + .4))) go(n.x, n.z + Math.sign(uz) * sp);
        const gy = w.groundBelow(n.x, n.y + .6, n.z, 5);
        n.y += Math.sign(gy - n.y) * Math.min(Math.abs(gy - n.y), dt * 12);
        n.phase += 4.4 * dt * 2.1;
        n.yaw = Math.atan2(ddx, ddz);
        moved = true;
      } else if (!close && !hold && n.aim <= .4) { this.trek(n, tx, tz, q.seekT > 0 ? (lead === n ? 4.4 : 4.9) : (lead === n ? 3 : 3.5), dt, dp); moved = true; }
      else this.walkStep(n, 0, 0, dt, dp);
    } else this.walkStep(n, 0, 0, dt, dp);
    n.state = n.aim > 0 ? 3 : moved ? .7 : 0;
    // Now and then, into a crowd that is packed tight enough to be worth it, well clear of the wall and of you.
    if (n.aim > 0 && (n.nadeT = (n.nadeT ?? 30 + rand() * 60) - dt) <= 0) {
      n.nadeT = 6;
      const H = this.g.horde, P = this.g.player;
      let pick = -1;
      H.forRadius(n.x, n.z, 24, (i) => { if (pick < 0 && rand() < .15) { const d = Math.hypot(H.px[i] - n.x, H.pz[i] - n.z); if (d > 11) pick = i; } });
      if (pick >= 0) {
        const x = H.px[pick], z = H.pz[pick];
        let packed = 0;
        H.forRadius(x, z, 4, () => { packed++; });
        if (packed >= 6 && !H.campAt(x, z, 10) && Math.hypot(x - P.x, z - P.z) > 9 && rand() < .45) {
          this.lobAt(n, x, H.py[pick], z);
          n.nadeT = 45 + rand() * 75;
        }
      }
    }
  }

  // Pressed hard enough that the patrols pull in close and the watch starts using what it has been saving.
  underStress(c) {
    const S = this.g.campSim.state[c.id];
    return S.status === 'holding' && ((S.op && (S.op.mag || 1) >= 5) || S.breaches.length > 0 || S.locked || (S.drawing && S.pool > 300));
  }

  // A friendly grenade: the same throw as a raider's, at a spot rather than at you, and nothing it kills is yours.
  lobAt(n, x, y, z) {
    const g = this.g, P = g.player, d = Math.hypot(x - n.x, z - n.z), T = d / 15;
    n.yaw = Math.atan2(x - n.x, z - n.z);
    n.aim = .6;
    P.projectiles.push({ kind: 'grenade', hostile: true, x: n.x + Math.sin(n.yaw) * .8, y: n.y + 2.4, z: n.z + Math.cos(n.yaw) * .8, vx: (x - n.x) / T, vy: (y + .5 - n.y - 2.4) / T + 11 * T, vz: (z - n.z) / T, t: 0, fuse: Math.max(1.6, T + .9), radius: 3.2, strength: 9, dmg: 150, sticky: false, stuck: false, beep: 0 });
    g.audio.simple('swing', n.x, n.y, n.z);
    if (rand() < .7) g.ui.floatSay(n, pickOf(['Frag out!', 'Grenade! Get down!', 'Fire in the hole!', 'Throwing!']), 1.6);
  }

  // At a magnitude of 7 and up the watch breaks out the launchers: a rocket into the thickest of the crowd, out past the gates, from
  // whoever is up by a floodlight. Loud enough to hear across half the city, and not often: there are not many of them left.
  // Every watchtower has a launcher of its own: the four corners, and the pair either side of each gate. It goes out when there is a
  // real crowd in reach of that tower, a thick knot of the dead out in front of the wall, not on a schedule. Each one is called on the
  // radio a few seconds before it goes, and that tower then needs a long while to get another one up. Two towers never go for the
  // same crowd, and the calls come a few seconds apart. In a big operation it takes less of a crowd to be worth it.
  campRockets(c, st, dt) {
    const g = this.g, S = g.campSim.state[c.id], H = g.horde;
    if (!st.towers) st.towers = c.guards.filter((p) => p.gate || (p.sniper && !p.second)).map((p) => ({ post: p, cd: 10 + rand() * 50, pend: null }));
    if (S.status !== 'holding' || S.evac) { for (const t of st.towers) t.pend = null; return; }
    // Rockets are mostly kept for operations. Outside one (or in a small one) it takes a far bigger crowd to be worth one, and the
    // towers wait much longer between them.
    for (const t of st.towers) {
      t.cd -= dt;
      if (t.pend && g.time >= t.pend.at) { const pend = t.pend; t.pend = null; this.launchRocket(c, st, pend); }
    }
    if ((st.rocketT = (st.rocketT ?? 3) - dt) > 0) return;
    st.rocketT = 3;
    // In an operation the launchers are what they are there for. An operation's own length no longer depends on how fast the dead go
    // down (the waves keep coming until it has run its course), so they go out as freely as a crowd is worth it.
    const inOp = !!S.op;
    // One call at a time across the whole camp, with room between them: a lot more room when there is no operation on.
    const opMag = inOp ? S.op.mag || 1 : 1;
    if (g.time - (st.lastCall ?? -99) < (inOp ? Math.max(3, 8 - opMag * .5) : 75)) return;
    const ready = st.towers.filter((t) => t.cd <= 0 && !t.pend);
    if (!ready.length) return;
    // The worse it gets, the freer they are with them: a smaller crowd is worth one, and the towers load faster.
    const mag = opMag, need = !inOp ? 55 : Math.max(12, Math.round(30 - mag * 2));
    // Where they actually are: every one of the dead out in front of the wall, counted into squares a blast across. The thickest
    // squares are then looked at properly, centred on the crowd in them.
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, hx = (c.x1 - c.x0) / 2, hz = (c.z1 - c.z0) / 2;
    const bins = this.rocketBins || (this.rocketBins = new Map());
    bins.clear();
    H.forRadius(cx, cz, Math.max(hx, hz) + 110, (i) => {
      const out = Math.max(Math.abs(H.px[i] - cx) - hx, Math.abs(H.pz[i] - cz) - hz);
      if (out < 14 || out > 100 || Math.abs(H.py[i] - STREET_Y) > 4) return;
      const k = (Math.floor(H.px[i] / 8) + 512) * 4096 + Math.floor(H.pz[i] / 8) + 512;
      const b = bins.get(k);
      if (b) { b.n++; b.x += H.px[i]; b.z += H.pz[i]; } else bins.set(k, { n: 1, x: H.px[i], z: H.pz[i] });
    });
    const crowds = [];
    // Plenty of them looked at: the thickest crowds are often a long way down a street, out of any tower's line, and a smaller one nearer is
    // the one that can actually be hit.
    for (const b of [...bins.values()].filter((b) => b.n >= need * .35).sort((a, b) => b.n - a.n).slice(0, 24)) {
      const x = b.x / b.n, z = b.z / b.n;
      let n = 0;
      H.forRadius(x, z, 8, () => { n++; });
      if (n >= need) crowds.push({ x, z, n });
    }
    crowds.sort((a, b) => b.n - a.n);
    const taken = st.towers.filter((t) => t.pend).map((t) => t.pend);
    for (const cr of crowds) {
      if (taken.some((p) => Math.hypot(p.x - cr.x, p.z - cr.z) < 16)) continue;
      // The nearest tower with its launcher ready and a clear line from the top of it.
      const order = ready.map((t) => ({ t, d: Math.hypot(t.post.x - cr.x, t.post.z - cr.z) })).filter((o) => o.d < 130).sort((a, b) => a.d - b.d);
      for (const { t } of order) {
        const crew = st.guards.find((m) => m.post === t.post && !m.dead);
        if (!crew) continue;
        const shot = this.rocketLine(c, st, [cr.x, cr.z], crew);
        if (!shot) continue;
        const where = this.towerName(c, t.post);
        g.campSim.radio(c, pickOf([`Rocket going out from the ${where} in five! Get clear of the front!`, `${where[0].toUpperCase() + where.slice(1)}, launcher's up. Rocket in five, heads down!`, `Big crowd off the ${where}. Rocket's going into them, five seconds! Clear out!`, `Stand clear of the ${where}, rocket coming! Five seconds!`]));
        g.ui.floatSay(crew, pickOf(['Loading!', 'Launcher up!', 'Get me a line!', 'Clear behind!']), 2.5);
        crew.aim = 5; crew.busyT = 6; crew.yaw = Math.atan2(cr.x - crew.x, cr.z - crew.z);
        t.pend = { n: crew, x: cr.x, z: cr.z, at: g.time + 5, only: true };
        // That tower's launcher is spent for a long while, however it goes.
        t.cd = inOp ? (125 + rand() * 65) * (1.15 - Math.min(.72, mag * .08)) : 420 + rand() * 240;
        st.lastCall = g.time;
        return;
      }
    }
  }

  // "north gate", "south-west corner": what the radio calls a tower.
  towerName(c, p) {
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    if (p.gate) {
      const q = c.gates.reduce((a, q) => (Math.hypot(q.cx - p.x, q.cz - p.z) < Math.hypot(a.cx - p.x, a.cz - p.z) ? q : a));
      return `${{ N: 'north', S: 'south', E: 'east', W: 'west' }[q.side]} gate`;
    }
    return `${p.z < cz ? 'north' : 'south'}-${p.x < cx ? 'west' : 'east'} corner`;
  }

  // Who on the wall has a clear line to it: up by a floodlight, or failing that the nearest of the watch, up on the parapet so the tube
  // clears the top of the wall. A rocket into the top of their own tower helps nobody.
  rocketLine(c, st, to, only = null) {
    const g = this.g;
    const crew = only ? [only] : st.guards.filter((n) => !n.dead);
    if (!crew.length) return null;
    const near = (n) => Math.min(...c.floods.map((l) => Math.hypot(l.x - n.x, l.z - n.z)), 999);
    if (!only) crew.sort((a, b) => Math.hypot(a.x - to[0], a.z - to[1]) + near(a) * .3 - Math.hypot(b.x - to[0], b.z - to[1]) - near(b) * .3);
    for (const m of crew.slice(0, 16)) {
      if (m.dead) continue;
      // Shouldered, under the tower's roof. The tower itself is no obstacle: the rocket goes out of the firing slit in its front, so the
      // first few blocks round the crew (their own rail, roof and walls) do not count, and it is seen leaving from the outside of them.
      for (const lift of [2.3, 1.7]) {
        const ax = m.x, ay = m.y + lift, az = m.z, bx = to[0] - ax, by = STREET_Y + 1 - ay, bz = to[1] - az, bl = Math.hypot(bx, by, bz) || 1;
        if (bl > 140) break;
        const ux = bx / bl, uy = by / bl, uz = bz / bl;
        let start = 2.2, hit = null;
        for (let k = 0; k < 8; k++) {
          hit = g.world.raycast(ax + ux * start, ay + uy * start, az + uz * start, ux, uy, uz, bl - 4 - start, true);
          if (hit && start + hit.dist < 9) { start += hit.dist + .75; continue; }
          break;
        }
        if (start >= 9) continue;
        // Something in the way right by the crowd is as good as the crowd: the blast is wide, and that is where it goes off.
        if (hit && hit.dist + start < bl - (7 + bl * .1)) continue;
        return { n: m, sx: ax, sy: ay, sz: az, dx: bx, dy: by, dz: bz, d: bl, start };
      }
    }
    return null;
  }

  // Five seconds on: into the thickest of them near where it was called, which will have shuffled a little.
  launchRocket(c, st, pend) {
    const g = this.g, H = g.horde;
    let to = [pend.x, pend.z], bestN = -1;
    H.forRadius(pend.x, pend.z, 10, (i) => {
      if (rand() > .3) return;
      let n = 0;
      H.forRadius(H.px[i], H.pz[i], 8, () => { n++; });
      if (n > bestN) { bestN = n; to = [H.px[i], H.pz[i]]; }
    });
    // Nobody on a wall is a marksman with one of these: it lands somewhere about the crowd, a few blocks off, more the further it goes.
    {
      const d = Math.hypot(to[0] - pend.n.x, to[1] - pend.n.z), err = (1.5 + d * .07) * Math.sqrt(rand()), a = rand() * 6.283;
      to = [to[0] + Math.cos(a) * err, to[1] + Math.sin(a) * err];
    }
    // A tower's own launcher: only its own crew fires it. Once it has been called it goes: if the crowd has shuffled out of the line,
    // it goes where it was called, or just short of it.
    const aims = [to, [pend.x, pend.z]];
    if (!pend.n.dead) for (const k of [.85, .7]) aims.push([pend.n.x + (pend.x - pend.n.x) * k, pend.n.z + (pend.z - pend.n.z) * k]);
    let shot = null;
    for (const a of aims) if (!shot && !pend.n.dead) shot = this.rocketLine(c, st, a, pend.n);
    if (!shot && !pend.only) shot = this.rocketLine(c, st, to);
    if (!shot) return;
    const { n, sx, sy, sz, dx, dy, dz, d } = shot, ux = dx / d, uy = dy / d, uz = dz / d;
    n.yaw = n.ys = Math.atan2(dx, dz); n.aim = 1.2; n.busyT = 3;
    const st0 = shot.start ?? 2.2;
    g.player.projectiles.push({ kind: 'rocket', hostile: true, loud: true, x: sx + ux * st0, y: sy + uy * st0, z: sz + uz * st0, vx: ux * ROCKET_SPEED, vy: uy * ROCKET_SPEED, vz: uz * ROCKET_SPEED, t: 0, fuse: 2.3, radius: 7, strength: 40, dmg: 380 });
    g.audio.rocketLaunch(sx, sy, sz);
    g.particles.sprite(1, sx + ux * 1.6, sy + uy * 1.6, sz + uz * 1.6, 0, 0, 0, .6, 3, 9, 5, 2, 1, .08);
    g.ui.floatSay(n, pickOf(['Rocket out!', 'Backblast clear!', 'Heads down, rocket!', 'Eat this!']), 2);
  }

  // A settlement's own people coming home: a few of them back from a supply run or a scavenging trip, walking up the road to a gate,
  // which opens for them, and in. Only round the settlement you are at or near, now and then, and never while anything is going on there.
  spawnRunParty() {
    const g = this.g, w = g.world, P = g.player, sim = g.campSim;
    const c = g.layout.camps.find((k) => Math.max(k.x0 - P.x, P.x - k.x1, k.z0 - P.z, P.z - k.z1) < 120);
    if (!c || !c.gates.length) return;
    const S = sim.state[c.id], st = this.camps[c.id];
    if (!st.active || S.status !== 'holding' || S.locked || S.op || S.evac || S.breaches.length || (S.inside || 0) > 0) return;
    const q = pickOf(c.gates), gate = st.gates.find((k) => k.def === q);
    if (!gate || gate.broken || gate.shutT > 0 || gate.coming) return;
    const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
    // A little way down the road outside it, somewhere you are not looking straight at.
    for (let t = 0; t < 12; t++) {
      const out = 30 + rand() * 16, x = Math.floor(q.cx + ox * out + (oz ? 0 : 0) + (rand() - .5) * 8 * (ox ? 0 : 1)), z = Math.floor(q.cz + oz * out + (rand() - .5) * 8 * (oz ? 0 : 1));
      if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2 || g.layout.ground[z * WX + x] === G.WATER) continue;
      if (!w.isLoaded(x, STREET_Y, z)) continue;
      const y = w.groundBelow(x + .5, STREET_Y + 10, z + .5, 30);
      if (Math.abs(y - STREET_Y) > 6) continue;
      if (Math.hypot(P.x - x, P.z - z) < 25) continue;
      let dead = 0;
      g.horde.forRadius(x, z, 25, () => { dead++; });
      if (dead) continue;
      const squad = { members: [] }, count = 2 + Math.floor(rand() * 3);
      for (let i = 0; i < count; i++) {
        const nx = x + .5 + (rand() - .5) * 4, nz = z + .5 + (rand() - .5) * 4;
        const m = new NPC('wanderer', nx, w.groundBelow(nx, y + 2, nz, 8), nz, { weapon: pickOf(c.folkWeapons), variant: wardrobeRow(c.wardrobe), hp: 220, title: `${c.name}, back from a run` });
        m.dest = c.id; m.squad = squad; m.flank = rand() * 6.283; m.fromCamp = -1; m.runParty = true; m.gateTo = { camp: c.id, def: q };
        squad.members.push(m);
        this.list.push(m);
      }
      if (rand() < .5) sim.radio(c, pickOf([`Supply run coming up on the ${q.side === 'N' ? 'north' : q.side === 'S' ? 'south' : q.side === 'E' ? 'east' : 'west'} gate. Open up for them.`, `Our people on the road, ${q.side === 'N' ? 'north' : q.side === 'S' ? 'south' : q.side === 'E' ? 'east' : 'west'} side. Let them in.`]), c.name, false);
      return;
    }
  }

  // --- People on the road -----------------------------------------------------------------------------
  // Nobody's patrol and nobody's problem. Some are making for a wall they have heard is still up. Some have given up on walls.
  spawnWanderers() {
    const g = this.g, w = g.world, P = g.player, D = g.director;
    if (this.list.filter((n) => n.kind === 'wanderer').length >= 18) return;
    // Is anyone on the road near here?
    let route = null;
    for (const d of D.displaced) {
      if (d.left <= 0) continue;
      const a = g.layout.camps[d.from], b = g.layout.camps[d.to];
      const ux = b.cx - a.cx, uz = b.cz - a.cz, k = Math.max(0, Math.min(1, ((P.x - a.cx) * ux + (P.z - a.cz) * uz) / (ux * ux + uz * uz || 1)));
      if (Math.hypot(a.cx + ux * k - P.x, a.cz + uz * k - P.z) < 300) { route = d; break; }
    }
    if (!route && rand() < .5) return;
    for (let t = 0; t < 24; t++) {
      const a = rand() * 6.283, r = 75 + rand() * 110;
      const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
      if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2) continue;
      const gd = g.layout.ground[z * WX + x];
      if (gd !== G.ROAD && gd !== G.WALK && gd !== G.PLAZA && gd !== G.ALLEY) continue;
      if (!w.walk[(x >> 1) + (z >> 1) * w.walkW] || g.horde.campAt(x, z, 20)) continue;
      if (w.los(P.x, P.y + 2.4, P.z, x + .5, w.terrainTop(x, z) + 2, z + .5)) continue;
      const from = route ? g.layout.camps[route.from] : null;
      const count = route ? Math.min(route.left, 3 + Math.floor(rand() * 5)) : rand() < .15 ? 4 + Math.floor(rand() * 2) : 1 + Math.floor(rand() * 3);
      if (route) route.left -= count;
      const squad = { members: [] }, dest = route ? route.to : rand() < .4 ? this.someCamp() : -1;
      const trader = !route && rand() < .22;
      for (let i = 0; i < count; i++) {
        const nx = x + (rand() - .5) * 5, nz = z + (rand() - .5) * 5, kid = !!route && rand() < .12;
        const weapon = kid ? null : rand() < .62 ? pickOf(['pistol', 'pistol', 'shotgun', 'bat', 'machete', 'smg']) : null;
        const m = new NPC('wanderer', nx, w.terrainTop(nx, nz), nz, { weapon, kid, variant: wardrobeRow(from ? from.wardrobe : ['civ', 'scrap', 'civ']), hp: kid ? 110 : 200, title: from ? `From ${from.name}` : 'Wanderer' });
        m.dest = dest;
        m.squad = squad;
        m.flank = rand() * 6.283;
        m.fromCamp = from ? from.id : -1;
        squad.members.push(m);
        if (trader && i === 0) { m.role = rand() < .5 ? 'general' : 'junk'; m.title = 'Travelling trader'; m.stockKey = `w${Math.floor(rand() * 1e9)}`; }
        this.list.push(m);
      }
      return;
    }
  }

  // Most of the people on the road near you are heading the same way. The field gets worked out for them.
  // Out on the road with a group from a fallen settlement, the streets are quieter than they would be: the crowd is back at the walls
  // you left. They thicken again as the next settlement comes near, its own dead closing in round it. Only the steady fill of the
  // streets is turned down; what is already chasing you, and what comes out of the buildings, is not.
  journeyStep() {
    const g = this.g, P = g.player, H = g.horde;
    let want = 1;
    for (const n of this.list) {
      const q = n.squad;
      if (!q || !q.rally || q.members[0] !== n || n.dead || n.dest === undefined || n.dest < 0) continue;
      if (Math.hypot(n.x - P.x, n.z - P.z) > 90) continue;
      const c = g.layout.camps[n.dest];
      const toWall = Math.max(c.x0 - n.x, n.x - c.x1, c.z0 - n.z, n.z - c.z1, 0);
      const k = toWall > 260 ? .8 : toWall < 90 ? 1 : .8 + .2 * (1 - (toWall - 90) / 170);
      want = Math.min(want, k);
    }
    H.journeyWant = want;
  }

  pickRoad() {
    const g = this.g, H = g.horde, P = g.player, count = {};
    let top = -1, most = 0;
    for (const n of this.list) {
      if (n.kind !== 'wanderer' || n.dest === undefined || n.dest < 0 || g.campSim.state[n.dest].status !== 'holding') continue;
      count[n.dest] = (count[n.dest] || 0) + 1;
      if (count[n.dest] > most) { most = count[n.dest]; top = n.dest; }
    }
    if (top < 0) { H.setRoad(null, null); this.road = null; return; }
    const c = g.layout.camps[top];
    if (!this.road || this.road.id !== top) {
      let bg = null, bd = 1e12;
      for (const q of c.gates) { const d = (q.cx - P.x) ** 2 + (q.cz - P.z) ** 2; if (d < bd) { bd = d; bg = q; } }
      if (!bg) { H.setRoad(null, null); this.road = null; return; }
      const ox = bg.side === 'W' ? -1 : bg.side === 'E' ? 1 : 0, oz = bg.side === 'N' ? -1 : bg.side === 'S' ? 1 : 0;
      this.road = { id: top, def: bg, middle: null };
      H.setRoad(bg.cx + ox * 7, bg.cz + oz * 7);
    }
    // Where the middle of the column has got to, so the front can ease off and the back can catch up.
    const all = [];
    for (const n of this.list) {
      if (n.kind !== 'wanderer' || n.dest !== top || !n.weak) continue;
      const d = H.roadDist(n.x, n.z);
      if (d !== null) all.push(d);
    }
    all.sort((a, b) => a - b);
    this.road.middle = all.length >= 3 ? all[Math.floor(all.length * .35)] : null;
  }

  someCamp() {
    const g = this.g, open = g.layout.camps.filter((c) => g.campSim.state[c.id].status === 'holding');
    return open.length ? pickOf(open).id : -1;
  }

  updateWanderer(n, dt, dp) {
    const g = this.g, H = g.horde, P = g.player;
    if (n.rally && !n.rally.gone && this.rallyStep(n, dt, dp)) return;
    if (n.zT === undefined || (n.zT -= dt) <= 0) {
      n.zT = .35 + rand() * .3;
      let bd = 15 * 15, bi = -1;
      H.forRadius(n.x, n.z, 15, (i) => {
        const dd = (H.px[i] - n.x) ** 2 + (H.pz[i] - n.z) ** 2;
        if (dd < bd && Math.abs(H.py[i] - n.y) < 4) { bd = dd; bi = i; }
      });
      n.zd = bi >= 0 ? Math.sqrt(bd) : 99;
      if (bi >= 0) { n.zx = H.px[bi]; n.zz = H.pz[bi]; }
    }
    let moved = false;
    // Anyone with somewhere to be checks every few seconds that they are getting there, whatever else is going on. Caught in a building,
    // boxed in against a wall, or not getting any closer: back out to the nearest open street and on from there.
    if (n.dest >= 0 && (n.goalT = (n.goalT ?? 5) - dt) <= 0) {
      const c = g.layout.camps[n.dest], left = Math.hypot(c.cx - n.x, c.cz - n.z);
      // At the gate they are waiting their turn or already on their way in, and nobody needs rescuing from that.
      const gd = n.gateTo && n.gateTo.def, atGate = gd && n.gateTo.camp === n.dest && Math.hypot(gd.cx - n.x, gd.cz - n.z) < 28;
      if (!atGate && (g.layout.lot[Math.floor(n.z) * WX + Math.floor(n.x)] || (n.goalD !== undefined && n.goalD - left < 3))) this.unstick(n);
      n.goalD = left;
      n.goalT = 5;
    }
    // In a group people hold their nerve: they keep to their place and let the guns deal with it, until it is right on them.
    const scared = n.zd < (n.squad && n.squad.rally ? (n.armed ? 2.5 : 5) : (n.armed ? 5 : 11));
    if (scared) {
      // Away from it. If they know where they are going, mostly that means carrying on up the road, a good deal faster.
      const m = n.zd || 1, c = n.dest >= 0 ? g.layout.camps[n.dest] : null, route = c && this.road && this.road.id === n.dest ? H.roadAt(n.x, n.z) : null;
      let ax = (n.x - n.zx) / m, az = (n.z - n.zz) / m;
      if (route) { ax = ax * .55 + route[0] * 1.4; az = az * .55 + route[1] * 1.4; }
      else if (c) { const t = Math.hypot(c.cx - n.x, c.cz - n.z) || 1; ax += (c.cx - n.x) / t * 1.1; az += (c.cz - n.z) / t * 1.1; }
      const k = Math.hypot(ax, az) || 1, bx = n.x, bz = n.z;
      this.walkStep(n, ax / k * 5.2, az / k * 5.2, dt, dp);
      // Pinned: straight up the road instead, and if that is no good either, the sides are the only way out.
      if (route && Math.abs(n.x - bx) + Math.abs(n.z - bz) < 1e-4) this.walkStep(n, route[0] * 5.2, route[1] * 5.2, dt, dp);
      moved = true;
    } else if (dp < 4.5 && !(n.busyT > 0) && !(this.g.ui.modal === 'dialog' && this.g.ui.dlgNpc !== n)) {
      n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      this.walkStep(n, 0, 0, dt, dp);
    } else if (n.restT > 0) {
      n.restT -= dt;
      this.walkStep(n, 0, 0, dt, dp);
    } else if (n.aim <= .3 || n.dest >= 0) {
      // Anyone with somewhere to be shoots on the move. Stopping to fight is how you end up not getting there.
      const q = n.squad;
      let lead = q ? q.members[0] : null;
      while (lead && (lead.dead || lead.kind !== 'wanderer')) { q.members.shift(); lead = q.members[0]; }
      // Whoever leads a group out of a fallen camp keeps an eye behind: nobody gets left at the back.
      if (q && q.rally && lead === n) {
        // Which way the group is going: where whoever is in front has actually been walking, eased so it does not swing about.
        if (q.lx !== undefined) {
          const mx = n.x - q.lx, mz = n.z - q.lz, ml = Math.hypot(mx, mz);
          if (ml > .02) {
            const k = Math.min(1, dt * 1.5), ax = mx / ml, az = mz / ml;
            q.hx = (q.hx ?? ax) + (ax - (q.hx ?? ax)) * k; q.hz = (q.hz ?? az) + (az - (q.hz ?? az)) * k;
            const hl = Math.hypot(q.hx, q.hz) || 1; q.hx /= hl; q.hz /= hl;
          }
        }
        q.lx = n.x; q.lz = n.z;
        // Nobody gets left at the back: a pause for anyone dropping well behind the rest.
        if ((n.waitT = (n.waitT || 0) - dt) <= 0) {
          n.waitT = 1.5;
          if (q.members.some((m) => !m.dead && Math.hypot(m.x - n.x, m.z - n.z) > (q.tail || 11) + 12)) n.restT = 2;
        }
        if (rand() < dt * .006) this.bark(n, pickOf(['Keep moving. Nobody falls behind.', 'Stay together back there!', 'Not far now.', 'Eyes on the side streets.']), 40);
      }
      let tx, tz;
      if (lead && lead !== n && q.rally && n.trailA !== undefined) {
        // Their own place in the crowd, relative to the way it is going, drifting a little as people do.
        if ((n.driftT = (n.driftT || 0) - dt) <= 0) {
          n.driftT = 6 + rand() * 8;
          // Drifting about inside the knot, never out of it.
          const hw = q.halfW || 3 + Math.sqrt(q.members.length) * 1.4, hl = q.halfL || (q.tail || 10) / 2;
          n.trailS = Math.max(-hw * 1.1, Math.min(hw * 1.1, n.trailS + (rand() - .5) * 2.4));
          n.trailA = Math.max(-(hl * 2 + 2.5), Math.min(.5, n.trailA + (rand() - .5) * 2.4));
        }
        const hx = q.hx ?? 0, hz = q.hz ?? 1;
        tx = lead.x + hx * n.trailA - hz * n.trailS; tz = lead.z + hz * n.trailA + hx * n.trailS;
        if (((n.tick + this.frameN) & 1) === 0) n.room = this.elbowRoom(n, q.members, 2.2);
        if (n.room) { tx += n.room[0]; tz += n.room[1]; }
      } else if (lead && lead !== n) {
        const fr = n.flankR || 3;
        tx = lead.x + Math.cos(n.flank) * fr; tz = lead.z + Math.sin(n.flank) * fr;
        // They wait when the one in front does.
        if (lead.restT > 0) n.restT = lead.restT + rand();
      } else if (n.dest >= 0 && g.campSim.state[n.dest].status === 'holding') {
        const c = g.layout.camps[n.dest];
        if (this.road && this.road.id === n.dest && !n.runParty) n.gateTo = { camp: n.dest, def: this.road.def };
        // Make for the nearest gate. It opens for them, and in they go.
        if (!n.gateTo || n.gateTo.camp !== n.dest) {
          let bg = null, bd = 1e12;
          for (const q of c.gates) { const d = (q.cx - n.x) ** 2 + (q.cz - n.z) ** 2; if (d < bd) { bd = d; bg = q; } }
          n.gateTo = bg ? { camp: n.dest, def: bg } : null;
        }
        const q = n.gateTo && n.gateTo.def;
        tx = q ? q.cx : c.cx; tz = q ? q.cz : c.cz;
        if (q && (n.x - q.cx) ** 2 + (n.z - q.cz) ** 2 < 15 * 15) { this.arrive(n, c, q, dt); return; }
        if (!q && n.x > c.x0 - 10 && n.x < c.x1 + 10 && n.z > c.z0 - 10 && n.z < c.z1 + 10) { n.dead = true; return; }
        // All going the same way, but a crowd and not a queue: everyone drifts across the street at their own angle and their own
        // pace, peels off the wall when they reach it, and heads back across.
        const route = this.road && this.road.id === n.dest && !n.runParty ? H.roadAt(n.x, n.z) : null;
        if (route && (!lead || lead === n || (n.x - tx) ** 2 + (n.z - tz) ** 2 > 100)) {
          if (n.lean === undefined || (n.leanT = (n.leanT || 0) - dt) <= 0) {
            n.lean = (rand() - .5) * .9;
            n.leanT = 3 + rand() * 6;
            n.pace = (n.kid ? 3 : 2.8) + rand() * 1.4;
          }
          const a = n.lean, ca = Math.cos(a), sa = Math.sin(a);
          // They spread out leaving and pull together again on the road: nobody wants to be the one out in front, or the one left behind.
          let keep = 1;
          const mid = this.road.middle, here = mid !== null && n.weak ? H.roadDist(n.x, n.z) : null;
          if (here !== null) {
            const lag = here - mid;
            keep = lag > 18 ? 1.4 : lag < -18 ? Math.max(.6, 1 + (lag + 18) / 70) : 1;
          }
          // At the head of a group from a fallen camp: a pace the slowest of them can keep.
          const speed = (n.squad && n.squad.rally && (!lead || lead === n) ? Math.min(2.5, n.pace) : n.pace * (n.weak ? 1.3 : 1) * keep), bx = n.x, bz = n.z;
          this.walkStep(n, (route[0] * ca - route[1] * sa) * speed, (route[0] * sa + route[1] * ca) * speed, dt, dp);
          if (Math.abs(n.x - bx) + Math.abs(n.z - bz) < 1e-4) {
            n.lean = -n.lean;
            this.walkStep(n, route[0] * speed, route[1] * speed, dt, dp);
            if (Math.abs(n.x - bx) + Math.abs(n.z - bz) < 1e-4) { n.trekT = (n.trekT || 0) + dt; if (n.trekT > 1.6) { n.trekT = 0; this.unstick(n); } }
          }
          n.state = n.aim > 0 ? 3 : .7;
          if (n.speakT > 0) n.speakT -= dt;
          return;
        }
      } else {
        // Out here for its own sake. Keep moving, stop somewhere safe-looking for a while, keep moving.
        if (n.wpx === undefined || (n.x - n.wpx) ** 2 + (n.z - n.wpz) ** 2 < 100) {
          if (n.wpx !== undefined && rand() < .45) n.restT = 12 + rand() * 30;
          const a = rand() * 6.283, r = 60 + rand() * 90;
          n.wpx = Math.max(4, Math.min(WX - 4, n.x + Math.cos(a) * r));
          n.wpz = Math.max(4, Math.min(WZ - 4, n.z + Math.sin(a) * r));
        }
        tx = n.wpx; tz = n.wpz;
      }
      if (q && q.rally && lead && lead !== n) {
        // Keeping up with their bit of the crowd: an even walk, a little quicker the further they have dropped back, easing in and out
        // of it rather than stopping dead and setting off again.
        const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
        const want = d < 1 ? 0 : Math.min(4.6, 1.6 + d * .22);
        n.v = (n.v || 0) + (want - (n.v || 0)) * Math.min(1, dt * (want > (n.v || 0) ? 2.2 : 3.5));
        if (n.v > .15 && d > .05) {
          const bx = n.x, bz = n.z;
          this.walkStep(n, dx / d * n.v, dz / d * n.v, dt, dp);
          if (Math.abs(n.x - bx) + Math.abs(n.z - bz) < 1e-4) this.trek(n, tx, tz, n.v, dt, dp);
          moved = n.v > .5;
        } else this.walkStep(n, 0, 0, dt, dp);
        const where = q.toName || 'The next settlement';
        if (rand() < dt * .004) this.bark(n, pickOf(['Stay with the group.', 'Keep up.', 'How much further?', 'Do not look back. Just walk.', 'Where are we even going?', `${where}. If it is still there.`]), 30);
      } else if (!lead || lead === n || (n.x - tx) ** 2 + (n.z - tz) ** 2 > 6) { this.trek(n, tx, tz, (n.kid ? 3.4 : 3 + (n.tick & 1) * .3) * (n.weak ? 1.25 : 1), dt, dp); moved = true; }
      else this.walkStep(n, 0, 0, dt, dp);
    } else this.walkStep(n, 0, 0, dt, dp);
    // Stopping for a breather out on the road is standing about: there is nothing out there to sit on.
    n.state = n.aim > 0 ? 3 : moved ? .7 : 0;
    if (n.speakT > 0) n.speakT -= dt;
  }

  // The last few steps: the gate swings open, they walk through, and they are one of this camp's people now.
  arrive(n, c, q, dt) {
    const st = this.camps[c.id];
    if (!st.active) { n.dead = true; return; }
    const gate = st.gates.find((k) => k.def === q);
    if (gate) gate.admitT = 3;
    const inX = q.side === 'W' ? 1 : q.side === 'E' ? -1 : 0, inZ = q.side === 'N' ? 1 : q.side === 'S' ? -1 : 0;
    const inTx = q.cx + inX * 10, inTz = q.cz + inZ * 10;
    // Still outside and off to one side: line up with the opening first, each at their own place across it, rather than cutting through the wall.
    const depth = (n.x - q.cx) * inX + (n.z - q.cz) * inZ, side = (n.x - q.cx) * inZ + (n.z - q.cz) * inX;
    const wide = depth < -1 && Math.abs(side) > 3.5, across = Math.max(-3.5, Math.min(3.5, side));
    const tx = wide ? q.cx - inX * 3 + inZ * across : inTx, tz = wide ? q.cz - inZ * 3 + inX * across : inTz;
    const dx = tx - n.x, dz = tz - n.z, way = Math.hypot(dx, dz) || 1;
    // Past the threshold the gate no longer matters. Nobody should be stopped dead in the opening if it swings shut behind them.
    if (!gate || gate.open >= .6 || gate.broken || depth >= 0) {
      n.x += dx / way * 3.2 * dt; n.z += dz / way * 3.2 * dt;
      n.phase += 3.2 * dt * 2.1; n.yaw = Math.atan2(dx, dz); n.state = .7;
    } else n.state = 0;
    // The ground is not level on the way in. Stay on it.
    const gy = this.g.world.groundBelow(n.x, n.y + 1.2, n.z, 8);
    n.y += Math.sign(gy - n.y) * Math.min(Math.abs(gy - n.y), dt * 12);
    if (wide || Math.hypot(inTx - n.x, inTz - n.z) > 2) return;
    // One less on the road and one more mouth here, now rather than whenever the rest of them turn up.
    if (n.fromCamp >= 0 && n.joining === undefined) this.g.director.walkedIn(n.fromCamp, c.id);
    n.kind = 'resident';
    n.camp = c.id; n.campKey = c.key; n.campName = c.name;
    n.title = undefined;
    n.y = STREET_Y;
    n.weak = false;
    n.evacuee = false;
    n.hp = Math.max(n.hp, 140);
    n.gateTo = null; n.squad = null; n.joining = undefined;
    n.home = c.spots.plaza;
    st.npcs.push(n);
    this.startTask(n, c);
  }

  // --- A raid: a big crew through the wall. They are after the stores and whoever is in the way. You are a stranger
  // in somebody else's fight, and they will leave you to it unless you make it personal.
  spawnRaid(c, S) {
    const g = this.g, w = g.world, R = S.raid, H = g.horde;
    R.spawned = true;
    const horiz = R.side === 'N' || R.side === 'S';
    const lo = (horiz ? c.x0 : c.z0) + 16, hi = (horiz ? c.x1 : c.z1) - 16;
    // Not at a gate: that is where the guns are.
    let t = Math.floor(lo + rand() * (hi - lo));
    for (let k = 0; k < 8 && c.gates.some((q) => q.side === R.side && Math.abs(q.tc - t) < 18); k++) t = Math.floor(lo + rand() * (hi - lo));
    const fixed = R.side === 'N' ? c.z0 : R.side === 'S' ? c.z1 : R.side === 'W' ? c.x0 : c.x1;
    const ox = R.side === 'W' ? -1 : R.side === 'E' ? 1 : 0, oz = R.side === 'N' ? -1 : R.side === 'S' ? 1 : 0;
    R.tc = t; R.ox = ox; R.oz = oz;
    R.bx = horiz ? t : fixed; R.bz = horiz ? fixed : t;
    R.blowT = 9 + rand() * 4;
    const tough = 1 + Math.min(.9, g.day * .03), gang = R.bx * 7 + R.bz * 3 + 1;
    for (let i = 0; i < R.size; i++) {
      const key = R.size >= 14 && i === 0 ? 'boss' : RAID_CREW[i % RAID_CREW.length];
      const role = RAIDER_ROLES[key];
      let x = 0, z = 0, ok = false;
      for (let k = 0; k < 20 && !ok; k++) {
        const out = 16 + rand() * 30, side = (rand() - .5) * 76;
        x = Math.floor(R.bx + ox * out + (horiz ? side : 0)); z = Math.floor(R.bz + oz * out + (horiz ? 0 : side));
        ok = x > 2 && z > 2 && x < WX - 2 && z < WZ - 2 && !!w.walk[(x >> 1) + (z >> 1) * w.walkW] && !H.campAt(x, z, 4);
        // Not stood inside a wreck, a bus or a wall.
        if (ok) { const y = w.terrainTop(x, z); ok = !w.solid(x, y, z) && !w.solid(x, y + 1, z) && !w.solid(x, y + 2, z); }
      }
      if (!ok) { x = R.bx + ox * 8; z = R.bz + oz * 8; }
      const m = new NPC('raider', x + .5, w.terrainTop(x, z), z + .5, { weapon: pickOf(role.weapons), variant: wardrobeRow(['raider']), hp: role.hp * 1.5 * tough * (.9 + rand() * .2), name: pickOf(RAIDER_NAMES), title: role.boss ? 'Raider boss' : 'Raider' });
      m.gang = gang;
      m.raidCamp = c.id;
      m.raider = role;
      m.maxHp = m.hp;
      m.flank = (rand() - .5) * 64;
      m.grenades = role.grenades || (rand() < .2 ? 1 : 0);
      m.crew = R.size;
      m.homeX = x; m.homeZ = z;
      m.dx = 0; m.dz = 0;
      this.list.push(m);
    }
  }

  raidCount(id) {
    let n = 0;
    for (const m of this.list) if (m.raidCamp === id && !m.dead) n++;
    return n;
  }

  raidRetreat(id) {
    for (const m of this.list) if (m.raidCamp === id) { m.raidOut = true; m.path = null; }
  }

  updateRaidRaider(n, dt, dp) {
    const g = this.g, H = g.horde, P = g.player, w = g.world, S = g.campSim.state[n.raidCamp], R = S.raid, c = g.layout.camps[n.raidCamp], role = n.raider;
    n.cd -= dt; n.barkT -= dt; n.aim = Math.max(0, n.aim - dt);
    // It is over, one way or another: from here they are just a crew heading somewhere else, and in no mood to pick another fight.
    if (!R || S.status !== 'holding') {
      n.raidCamp = undefined; n.calm = true;
      n.homeX = Math.max(8, Math.min(WX - 8, n.x + (n.x - c.cx) * .8)); n.homeZ = Math.max(8, Math.min(WZ - 8, n.z + (n.z - c.cz) * .8));
      return;
    }
    if (!R.blown) {
      R.blowT -= dt;
      if (R.blowT <= 0) {
        R.blown = true;
        const open = S.breaches.find((b) => b.side === R.side);
        if (open) { R.bx = open.x; R.bz = open.z; R.tc = open.tc; }
        else g.campSim.carve(c, S, R.side, R.tc);
        H.noise(R.bx, R.bz, 90, .7);
      }
    }
    const inside = H.campAt(n.x, n.z, -1);
    // Who is nearest? Twice a second is plenty.
    if ((n.foeT = (n.foeT || 0) - dt) <= 0) {
      n.foeT = .45 + rand() * .3;
      // Whoever is closest that they can actually get a line on. They are not here for the people who run the place,
      // and nobody shoots the doctor if they might need one on the way out.
      const close = this.raidNear || (this.raidNear = []);
      close.length = 0;
      for (const h of this.camps[n.raidCamp].npcs) {
        if (h.dead || h.kind === 'guard' || h.kind === 'boss' || h.kind === 'clerk' || h.kind === 'named' || h.doctor) continue;
        const d = (h.x - n.x) ** 2 + (h.z - n.z) ** 2;
        if (d > 80 * 80) continue;
        if (close.length < 5) { close.push([d, h]); close.sort((a, b) => a[0] - b[0]); }
        else if (d < close[4][0]) { close[4] = [d, h]; close.sort((a, b) => a[0] - b[0]); }
      }
      let open = null;
      if (n.armed) {
        const pick = Math.floor(rand() * 3);
        let seen = 0;
        for (const [d, h] of close) if (d < n.gun.range ** 2 && this.clearShot(n, h.x, h.y + 1.8, h.z)) { open = h; if (seen++ >= pick) break; }
      }
      n.foe = open || (close.length ? close[Math.floor(rand() * Math.min(2, close.length))][1] : null);
      n.foeOpen = !!open;
      // The camp's people come first. But stand close enough, or shoot one of them, and you are part of this as well.
      const fd = n.foe ? Math.hypot(n.foe.x - n.x, n.foe.z - n.z) : 999;
      // Only a few at a time, though. The rest have a job to do.
      let onYou = 0;
      for (const m of this.raiders) if (m !== n && m.onPlayer && !m.dead) onYou++;
      n.onPlayer = P.alive && (n.provoked ? onYou < 6 : onYou < 3) && dp < (n.aggro ? 46 : 26) && dp * (n.provoked ? .35 : n.aggro ? .8 : 1.7) < (n.foeOpen ? fd : fd + 20) && w.los(n.x, n.y + 2.3, n.z, P.x, P.y + 1.8, P.z);
      if (n.onPlayer && !n.seenP) { n.seenP = true; if (rand() < .4) g.ui.floatSay(n, pickOf(n.raider.say), 2.2); }
      if (!n.onPlayer) n.seenP = false;
    }
    let tx, tz, stop = 1;
    // Strung out along the wall, they make for the outside of the hole first, then go through it: straight at the inside from
    // halfway down the wall only walks them along it.
    const breachIn = () => {
      const lat = R.ox === 0 ? Math.abs(n.x - R.bx) : Math.abs(n.z - R.bz);
      if (!inside && lat > 3.5) { tx = R.bx + R.ox * 6; tz = R.bz + R.oz * 6; }
      else { tx = R.bx - R.ox * 12; tz = R.bz - R.oz * 12; }
    };
    if (n.raidOut) {
      if (inside) breachIn(); else { tx = R.bx + R.ox * 40; tz = R.bz + R.oz * 40; }
      if (!inside && Math.hypot(n.x - tx, n.z - tz) < 16) { n.raidCamp = undefined; n.calm = true; n.homeX = tx + R.ox * 160; n.homeZ = tz + R.oz * 160; return; }
    } else if (!R.blown) {
      const hz = R.ox === 0;
      tx = R.bx + R.ox * 11 + (hz ? n.flank : 0); tz = R.bz + R.oz * 11 + (hz ? 0 : n.flank); stop = 3;
    } else if (n.onPlayer && (inside || dp < 20)) {
      tx = P.x; tz = P.z;
      stop = n.armed ? Math.min(role.hold, 12) : 1.8;
    } else if (!inside) breachIn();
    else if (n.charge) { tx = n.charge.x; tz = n.charge.z; stop = 1.1; }
    else if (n.foe) {
      tx = n.foe.x; tz = n.foe.z;
      stop = n.armed ? Math.min(role.hold, 15) : 1.6;
    } else {
      // Spread through the whole place, homes and workshops as much as the market: of a few spots picked at random, the one furthest
      // from where the rest of the crew are headed.
      if (!n.raidGoal || Math.hypot(n.raidGoal.x - n.x, n.raidGoal.z - n.z) < 5) {
        const spots = c.raidSpots || (c.raidSpots = c.pois.filter((p) => !p.bar && p.kind !== 'patrol'));
        const goals = [];
        for (const m of this.raiders) if (m !== n && m.raidCamp === c.id && !m.dead && m.raidGoal) goals.push(m.raidGoal);
        let best = c.spots.plaza, bs = -1;
        for (let k = 0; k < 6 && spots.length; k++) {
          const p = spots[Math.floor(rand() * spots.length)];
          let near = 1e9;
          for (const q of goals) near = Math.min(near, (q.x - p.x) ** 2 + (q.z - p.z) ** 2);
          if (near > bs) { bs = near; best = p; }
        }
        n.raidGoal = best;
      }
      tx = n.raidGoal.x; tz = n.raidGoal.z; stop = 3;
    }
    const dx = tx - n.x, dz = tz - n.z, dist = Math.hypot(dx, dz);
    let moving = false;
    if (dist > stop) {
      const speed = role.speed * (n.raidOut ? 1.25 : 1);
      if (inside && c.nav) {
        // Through the camp they have to go round things, the same as anyone.
        if ((n.pathT = (n.pathT || 0) - dt) <= 0 && this.pathBudget > 0) {
          this.pathBudget--;
          n.path = this.findPath(c, n.x, n.z, tx, tz);
          n.pathI = n.path && n.path.length > 2 ? 2 : 0;
          n.pathT = 1.6 + rand() * 1.6;
        }
        if (n.path && n.pathI < n.path.length) {
          const px = n.path[n.pathI], pz = n.path[n.pathI + 1], ax = px - n.x, az = pz - n.z, ad = Math.hypot(ax, az);
          if (ad < .7) n.pathI += 2;
          else {
            const bx = n.x, bz = n.z;
            this.walkStep(n, ax / ad * speed, az / ad * speed, dt, dp);
            moving = true;
            // Caught on a corner. They shove through it.
            if (Math.abs(n.x - bx) + Math.abs(n.z - bz) < .0001) {
              n.blockT = (n.blockT || 0) + dt;
              if (n.blockT > .8) { n.x += ax / ad * .9; n.z += az / ad * .9; n.blockT = 0; }
            } else n.blockT = 0;
          }
        }
      } else {
        const bx = n.x, bz = n.z;
        this.walkStep(n, dx / dist * speed, dz / dist * speed, dt, dp);
        moving = true;
        // Stuck on the stakes: they climb over.
        if (Math.abs(n.x - bx) + Math.abs(n.z - bz) < .0001) {
          n.blockT = (n.blockT || 0) + dt;
          if (n.blockT > 1.1) { n.x += dx / dist * 1.3; n.z += dz / dist * 1.3; n.blockT = 0; }
        } else n.blockT = 0;
      }
    }
    if (!moving) this.walkStep(n, 0, 0, dt, dp);
    n.state = n.aim > 0 ? 3 : moving ? .7 : 0;
    if (n.charge && !n.raidOut && dist <= stop + .5) {
      n.state = 6;
      if ((n.charge.set += dt) >= 2.6) {
        R.charges.push({ x: n.x, y: n.y, z: n.z, fuse: 5 + rand() * 2 });
        n.charge = null;
        g.ui.floatSay(n, pickOf(['Charge set! Move!', 'Clear! Clear!', 'Thirty seconds! No, five!', 'Get back from it!']), 1.8);
      }
      return;
    }
    if (n.barkT <= 0 && dp < 40 && rand() < .5) { n.barkT = 10 + rand() * 16; g.ui.floatSay(n, pickOf(RAID_BARKS), 2.2); }
    if (n.cd > 0) return;
    n.cd = n.gun && n.gun.rate ? n.gun.rate * (1.4 + rand()) : .9;
    // You, if it has come to that. They are in a hurry and most of it goes wide, but it is real.
    if (n.onPlayer) {
      if (!n.armed && dp < 2.8) {
        P.damage((7 + rand() * 4) * this.raiderHits(), n.x, n.z, 'shot');
        n.cd = 1.7 + rand() * .9;
        n.aim = .4;
        n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
        g.audio.simple('swing', n.x, n.y, n.z);
        return;
      }
      if (n.armed && dp < (RAIDER_GUN[n.weaponName] || RAIDER_GUN.pistol).range && this.clearShot(n, P.x, P.y + 1.6, P.z)) {
        n.cd *= 1.4;
        this.raiderShoot(n, dp);
        R.shots++;
        H.noise(n.x, n.z, 26, .3);
        return;
      }
    }
    // Blades, on whoever is in arm's reach.
    if (!n.armed && n.foe && !n.foe.dead && (n.foe.x - n.x) ** 2 + (n.foe.z - n.z) ** 2 < 6.2) {
      this.hurt(n.foe, 26);
      n.aim = .4;
      n.yaw = Math.atan2(n.foe.x - n.x, n.foe.z - n.z);
      g.audio.simple('swing', n.x, n.y, n.z);
      return;
    }
    // Armed and with a line on someone. This is mostly about keeping heads down while the others load up.
    if (n.armed && n.foe && !n.foe.dead && n.foeOpen && (n.foe.x - n.x) ** 2 + (n.foe.z - n.z) ** 2 < n.gun.range ** 2) {
      const fd = Math.hypot(n.foe.x - n.x, n.foe.z - n.z);
      if (n.grenades > 0 && fd > 9 && fd < 30 && (n.nadeT = (n.nadeT ?? 3 + rand() * 8) - n.cd) <= 0 && rand() < .5) { this.throwAt(n, n.foe.x, n.foe.y, n.foe.z); return; }
      this.fire(n, n.foe.x, n.foe.y + 1.8, n.foe.z, n.gun, true);
      R.shots++;
      H.noise(n.x, n.z, 26, .3);
      if (rand() < .5) this.hurt(n.foe, Math.max(.3, n.cd) * RAID_DPS.raider * (.6 + rand() * .8));
      return;
    }
    if (this.selfDefence(n, dp, false)) { if (n.armed) { R.shots++; H.noise(n.x, n.z, 26, .3); } }
  }

  // --- When a camp falls ------------------------------------------------------------------------------
  // The gates go up and whoever is left runs for the one furthest from the crowd.
  evacuate(c, refuge) {
    const st = this.camps[c.id], S = this.g.campSim.state[c.id];
    if (!st.active) return;
    for (const gate of st.gates) { if (!gate.broken) { gate.evac = true; gate.target = 1; } }
    // Every way out anyone can think of: the gates, and the holes the dead came in by.
    const exits = [];
    for (const q of c.gates) {
      const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
      exits.push({ ix: q.cx - ox * 12, iz: q.cz - oz * 12, ox: q.cx + ox * 18, oz: q.cz + oz * 18, to: refuge ? refuge.id : -1, from: c });
    }
    for (const b of S.breaches) {
      const ox = b.side === 'W' ? -1 : b.side === 'E' ? 1 : 0, oz = b.side === 'N' ? -1 : b.side === 'S' ? 1 : 0;
      exits.push({ ix: b.x - ox * 10, iz: b.z - oz * 10, ox: b.x + ox * 16, oz: b.z + oz * 16, to: refuge ? refuge.id : -1, from: c, hole: true });
    }
    if (!exits.length) return;
    // The gates on the side nearest the next camp get more of them, since that is where everyone is going.
    if (refuge) {
      const ux = refuge.cx - c.cx, uz = refuge.cz - c.cz, m = Math.hypot(ux, uz) || 1;
      for (const e of exits) e.lean = Math.max(0, ((e.ox - c.cx) * ux + (e.oz - c.cz) * uz) / (m * Math.hypot(e.ox - c.cx, e.oz - c.cz)));
    }
    // Somewhere to meet outside: past the gate on the side towards the next camp, far enough out to be clear of the wall. Not everyone
    // makes for it, but most of them do, and the ones who do go on together. You find it by going where they go.
    const best = exits.filter((e) => !e.hole).sort((a, b) => (b.lean || 0) - (a.lean || 0))[0] || exits[0];
    const ux = best.ox - best.ix, uz = best.oz - best.iz, ul = Math.hypot(ux, uz) || 1;
    st.rally = { x: best.ox + ux / ul * 16, z: best.oz + uz / ul * 16, to: refuge ? refuge.id : -1, toName: refuge ? refuge.name : '', from: c.id, members: [], at: 0, gone: false, t0: this.g.time, expect: 6 };
    // Everyone goes out on that side, the side towards the next settlement: the gate by the meeting place, one round the corner from
    // it, or a hole near it. Out of the far gate they would only have to come back in and through the place again, whether they mean
    // to meet the others or to strike out on their own.
    const toRally = (e) => Math.hypot(e.ox - st.rally.x, e.oz - st.rally.z);
    const nearest = Math.min(...exits.map(toRally));
    const rallyExits = exits.filter((e) => toRally(e) <= nearest + 60);
    for (const n of st.npcs) {
      if (n.kind === 'guard' || n.kind === 'sentry' || n.kind === 'follower') continue;
      const joins = rand() < .9;
      this.startFleeing(n, c, rallyExits);
      if (joins) { n.rallyTo = st.rally; st.rally.expect++; }
    }
    // A handful of the watch come down to go with them. They are what makes it a group worth being in.
    const free = st.guards.filter((n) => !n.dead && n.armed && !(n.post && n.post.gate));
    const escort = free.sort(() => rand() - .5).slice(0, Math.min(16, Math.max(10, Math.round(free.length * .3))));
    for (const n of escort) {
      st.guards = st.guards.filter((m) => m !== n);
      n.beat = null; n.post = null; n.y = STREET_Y; n.escort = true;
      this.startFleeing(n, c, [best]);
      n.fleeT = rand() * 3;
      n.rallyTo = st.rally;
    }
    // Someone has to say it.
    const side = best.ox > c.x1 ? 'east' : best.ox < c.x0 ? 'west' : best.oz < c.z0 ? 'north' : 'south';
    const talkers = st.npcs.filter((n) => !n.dead && !n.kid).sort(() => rand() - .5).slice(0, 5);
    talkers.forEach((n, k) => setTimeout(() => { if (!n.dead) this.bark(n, pickOf([`Everyone out the ${side} gate! We go together!`, 'Stay with the group! Nobody runs off on their own!', `Meet outside the ${side} gate, we move as one!`, 'Grab what you can carry and follow the guards!', 'Stick together, it is the only way we make it!', 'Kids in the middle! Guns on the outside!']), 60); }, 600 + k * 1400));
    this.g.campSim.radio(c, `Everybody out the ${side} gate and form up outside. We go together, guns on the outside. Nobody goes alone.`, c.name, true, true);
  }

  // Nobody is following a plan. Each runs for whichever way out they think of first, some of them the long way round,
  // some of them not straight away, and some of them straight into it.
  startFleeing(n, c, exits) {
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    if (n.kind !== 'resident') { n.kind = 'resident'; n.task = { poi: { x: n.x, z: n.z, kind: 'stand' }, kind: 'stand', loose: true, t: 999 }; n.arrived = true; }
    let best = exits[0], bs = 1e12;
    for (const e of exits) {
      // Mostly whatever is near. Holes are only for people who have run out of ideas.
      const score = Math.hypot(e.ix - n.x, e.iz - n.z) * (.35 + rand() * 1.5) * (e.hole ? 1.7 : 1) * (1 - (e.lean || 0) * .6);
      if (score < bs) { bs = score; best = e; }
    }
    n.flee = best;
    n.y = STREET_Y;
    n.evacuee = true;
    n.path = null;
    n.threat = null;
    n.fleeOut = false;
    n.fleeT = rand() * rand() * 22;                     // some stand there for a moment before it lands
    n.fleeK = 1.5 + rand() * 1.4;                       // some of them can really run
    n.weave = (rand() - .5) * 2.4;
    // Home first, or to find someone, or just the wrong way.
    if (rand() < .35) { const p = c.pois[Math.floor(rand() * c.pois.length)]; n.fleeVia = { x: p.x, z: p.z }; } else n.fleeVia = null;
  }

  updateFleeing(n, dt, dp, c) {
    const p = n.flee, g = this.g;
    if (n.fleeT > 0) { n.fleeT -= dt; n.state = rand() < .02 ? 4 : n.state; return; }
    if (n.fleeOut) {
      // Through the gate and out onto the street.
      const dx = p.ox - n.x, dz = p.oz - n.z, d = Math.hypot(dx, dz);
      if (d < 3) { this.intoTheStreet(n, p, c); return; }
      n.x += dx / d * n.speed * n.fleeK * dt; n.z += dz / d * n.speed * n.fleeK * dt;
      n.phase += 5.2 * dt * 2.1; n.yaw = Math.atan2(dx, dz); n.state = .7;
      n.runT = (n.runT || 0) + dt;
      if (n.runT > 12) this.intoTheStreet(n, p, c);
      return;
    }
    if (!n.path) {
      if (this.pathBudget <= 0) { n.state = 0; return; }
      this.pathBudget--;
      const via = n.fleeVia;
      n.path = this.findPath(c, n.x, n.z, via ? via.x : p.ix, via ? via.z : p.iz);
      n.pathI = n.path && n.path.length > 2 ? 2 : 0;
      if (!n.path) {
        if (via) { n.fleeVia = null; return; }
        n.fleeOut = true;
        return;
      }
    }
    const speed = n.speed * n.fleeK;
    let left = speed * dt, hx = 0, hz = 0;
    n.phase += left * 2.1;
    n.state = .7;
    while (left > 0) {
      if (n.pathI >= n.path.length) {
        if (n.fleeVia) { n.fleeVia = null; n.path = null; return; }
        n.fleeOut = true;
        return;
      }
      const tx = n.path[n.pathI], tz = n.path[n.pathI + 1], dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
      if (d > .001) { hx = dx / d; hz = dz / d; }
      if (d > left) { n.x += dx / d * left; n.z += dz / d * left; break; }
      n.x = tx; n.z = tz; left -= d; n.pathI += 2;
    }
    if (hx || hz) {
      n.yaw = Math.atan2(hx, hz);
      // Nobody runs a clean line in a panic.
      const sw = Math.sin(g.time * 1.7 + n.phase * .2) * n.weave * dt;
      this.nudge(n, -hz * sw, hx * sw, g.world);
    }
  }

  // Meeting up outside a fallen camp. Everyone headed for the spot waits there, keeping the dead off, until most of them have made it
  // or it has been long enough; then they go on together, in a loose ring round whoever is leading, with the guns spread round it.
  rallyStep(n, dt, dp) {
    const R = n.rally, g = this.g, now = g.time;
    R.members = R.members.filter((m) => !m.dead);
    const here = Math.hypot(n.x - R.x, n.z - R.z) < (R.rw ? R.rw + 4 : 9);
    if (here && !n.atRally) { n.atRally = true; R.at++; if (!R.firstAt) R.firstAt = now; }
    const ready = R.firstAt && (R.at >= Math.max(3, R.members.length * .65) || now - R.firstAt > 35 || now - R.t0 > 80);
    if (ready) {
      // Off they go. The best armed walks in front; everyone else takes a place on a ring round them.
      R.gone = true;
      const group = R.members.filter((m) => m.escort || m.atRally || Math.hypot(m.x - R.x, m.z - R.z) < 30);
      group.sort((a, b) => (b.escort ? 2 : b.armed ? 1 : 0) - (a.escort ? 2 : a.armed ? 1 : 0));
      const q = { members: group, rally: true, toName: R.toName };
      // Nobody leaves empty-handed if they can help it: more than half of those with nothing pick something up on the way out, and
      // together they are a lot harder to bring down than any one of them would be.
      for (const m of group) {
        if (!m.armed && !m.kid && rand() < .45) m.setWeapon(pickOf(['pistol', 'pistol', 'shotgun', 'bat', 'machete']));
        if (!m.toughened) { m.toughened = true; m.maxHp = Math.round((m.maxHp || m.hp) * 1.3); m.hp = Math.max(m.hp, m.maxHp * .9); m.bodyHp = m.maxHp; }
      }
      // Not a formation: a crowd of people sticking together. They trail along behind whoever is in front, spread across the street,
      // and the guns go out on the edges and up near the front.
      // A knot, not a column: everyone has a spot somewhere in an oval behind whoever leads, no wider than a street, and only a couple
      // of times as long as it is wide. Guns on the rim, children towards the middle.
      const N = group.length;
      q.halfW = Math.min(7.5, 2.5 + Math.sqrt(N) * .75);
      q.halfL = Math.max(q.halfW * 1.2, Math.min(18, 2.5 + Math.sqrt(N) * 1.25));
      q.tail = q.halfL * 2 + 2;
      group.forEach((m, k) => {
        m.squad = q; m.rally = null; m.dest = R.to; m.spot = undefined;
        if (k === 0) return;
        const a = rand() * Math.PI * 2, r = m.escort || (m.armed && rand() < .5) ? .78 + rand() * .22 : m.kid ? Math.sqrt(rand()) * .5 : Math.sqrt(rand()) * .9;
        m.trailA = -(q.halfL + 1.5) + Math.cos(a) * r * q.halfL;
        m.trailS = Math.sin(a) * r * q.halfW;
        m.restT = rand() * 1.2;
      });
      const where = R.toName || 'the next settlement';
      if (group[0]) this.bark(group[0], pickOf(['That is everyone we are going to get. Let us go.', 'Right. We move now. Stay together.', `We are going to ${where}. Stick with us.`, 'Time to go. Keep up, and keep quiet.']), 50);
      return false;
    }
    if (!here) {
      // Getting there, steering round what is in the way.
      const dx = R.x - n.x, dz = R.z - n.z, d = Math.hypot(dx, dz) || 1;
      this.walkStep(n, dx / d * 4.6, dz / d * 4.6, dt, dp);
      n.state = .7;
      return true;
    }
    // Waiting. Not lined up round a spot: standing about in little knots with whoever they know, spread over the street, while the ones
    // with guns hang round the edges watching the side streets. The more of them there are, the more room it takes up.
    if (!R.knots) {
      const N = Math.max(6, R.expect || R.members.length), k = Math.max(2, Math.round(N / 6));
      R.rw = 5 + Math.sqrt(N) * 1.5;
      R.knots = [];
      // Out in the open street, never inside a building or up against one.
      for (let i = 0; i < k; i++) {
        for (let t = 0; t < 12; t++) {
          const a = rand() * 6.283, r = R.rw * Math.sqrt(rand()) * .85, x = R.x + Math.cos(a) * r, z = R.z + Math.sin(a) * r;
          if (t < 11 && !this.openGround(x, z, 2)) continue;
          R.knots.push({ x, z, n: 0 });
          break;
        }
      }
      R.edge = 0;
    }
    if (n.spot === undefined) {
      for (let t = 0; t < 10; t++) {
        if (n.escort || (n.armed && rand() < .5)) {
          const a = (R.edge++ * 2.39996 + rand() * .4) % 6.283, r = R.rw + 1.5 + rand() * 3;
          n.spot = [R.x + Math.cos(a) * r, R.z + Math.sin(a) * r]; n.knot = null;
        } else {
          const K = R.knots[Math.floor(rand() * R.knots.length)], s = K.n++, a = s * 2.39996 + rand() * .6, r = 1.2 + Math.sqrt(s) * 1.35;
          n.spot = [K.x + Math.cos(a) * r, K.z + Math.sin(a) * r]; n.knot = K;
        }
        if (this.openGround(n.spot[0], n.spot[1], 1)) break;
      }
      n.lookT = rand() * 4;
    }
    let tx = n.spot[0], tz = n.spot[1];
    const push = this.elbowRoom(n, R.members, 1.5);
    tx += push[0]; tz += push[1];
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
    n.restT = 0;
    if (d > .8) { const sp = Math.min(2.6, 1 + d * .5); this.walkStep(n, dx / d * sp, dz / d * sp, dt, dp); n.state = .7; }
    else {
      this.walkStep(n, 0, 0, dt, dp);
      n.state = n.aim > 0 ? 3 : 0;
      // The ones in a knot mostly face each other; now and then anyone glances off down a street. The ones on the edge watch outwards.
      if (n.aim <= 0 && (n.lookT -= dt) <= 0) {
        n.lookT = 2 + rand() * 5;
        const K = n.knot;
        n.wantYaw = K && rand() < .7 ? Math.atan2(K.x - n.x, K.z - n.z) + (rand() - .5) * .8 : Math.atan2(n.x - R.x, n.z - R.z) + (rand() - .5) * 1.6;
      }
      if (n.aim <= 0 && n.wantYaw !== undefined) this.turnTo(n, n.wantYaw, dt);
    }
    const where = R.toName || 'the next settlement';
    if (rand() < dt * .02) this.bark(n, pickOf(n.knot ? ['Is this everyone?', 'Has anyone seen my brother?', 'We wait for the others. Then we go.', 'Keep your voice down.', `Are we really going to ${where}?`, 'Stay together. We are safer as a crowd.', 'Did they all get out?'] : ['Quiet out here. Too quiet.', 'Anything moving your way?', 'We cannot wait much longer.', 'Watch that side street.', 'Come on, come on...']), 30);
    return true;
  }

  // Somewhere out in the open you could stand: walkable street, and nothing solid within a block or two of it.
  openGround(x, z, clear = 1) {
    const w = this.g.world, ix = Math.floor(x), iz = Math.floor(z);
    if (ix < 2 || iz < 2 || ix >= WX - 2 || iz >= WZ - 2 || !w.walk[(ix >> 1) + (iz >> 1) * w.walkW]) return false;
    const y = Math.floor(w.terrainTop(ix, iz));
    for (let dz = -clear; dz <= clear; dz++) for (let dx = -clear; dx <= clear; dx++) if (w.solid(ix + dx, y + 1, iz + dz)) return false;
    return true;
  }

  // A little room to stand: a push away from anyone in this list who is right on top of them.
  elbowRoom(n, list, r) {
    let px = 0, pz = 0;
    for (const m of list) {
      if (m === n || m.dead) continue;
      const dx = n.x - m.x, dz = n.z - m.z, d2 = dx * dx + dz * dz;
      if (d2 > r * r || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), k = (r - d) / r;
      px += dx / d * k * 1.6; pz += dz / d * k * 1.6;
    }
    return [px, pz];
  }

  intoTheStreet(n, p, c) {
    const st = this.camps[c.id], g = this.g;
    st.npcs = st.npcs.filter((m) => m !== n);
    n.kind = 'wanderer';
    n.camp = -1;
    n.dest = p.to;
    n.title = `From ${c.name}`;
    n.fromCamp = c.id;
    n.flee = null; n.fleeOut = false; n.task = null; n.path = null; n.role = null; n.doctor = false;
    n.part = null; n.loreId = null;
    n.squad = null; n.moveT = 0;
    // They made it out with nothing, in whatever state they were already in.
    n.weak = !n.escort;
    if (n.rallyTo && !n.rallyTo.gone) { n.rally = n.rallyTo; n.rally.members.push(n); }
    n.rallyTo = null;
    this.unstick(n);
    n.y = g.world.terrainTop(n.x, n.z);
  }

  // Everyone from this camp who is still on their feet and on the way out, or already on the road.
  stillRunning(id) {
    let n = 0;
    for (const m of this.list) if (!m.dead && ((m.flee && m.camp === id) || (m.kind === 'wanderer' && m.fromCamp === id))) n++;
    return n;
  }

  // --- Update ----------------------------------------------------------------------------------
  // The same people doing the same things, on the menu, with no one to fight: no raiders, no roamers, and nobody hunting them. (Unless the
  // scene there is a fight: then `fight` is the settlement that has one, and its guards see to the dead as they would.)
  showcaseUpdate(dt) {
    this.raidT = this.roamTimer = this.wanderT = this.runT = this.roadT = 1e3;
    this.update(dt);
    this.g.horde.humans = [];
  }

  update(dt) {
    const g = this.g, P = g.player;
    this.pathBudget = 5;
    this.crewRadioTalk(this.g.frameDt || .016);
    this.helpTick();
    this.visitTalk();
    // A new survivor's own people, once the camp they wake in has its people in it.
    if (this.startFor != null) {
      const c = this.g.layout.camps[this.startFor];
      if (!c) this.startFor = null;
      else if (this.list.some((n) => n.kind === 'resident' && n.camp === c.id)) { this.startFor = null; this.startingGroup(c, this.startApart); this.startApart = false; }
    }
    this.frameN = (this.frameN || 0) + 1;
    for (const c of g.layout.camps) {
      const d = Math.hypot(c.cx - P.x, c.cz - P.z);
      if (d < 380) this.activateCamp(c);
      else if (d > 470 && !this.showcase) this.deactivateCamp(c);
      if (!this.showcase && P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1 && !P.discovered[c.id] && g.campSim.state[c.id].status === 'holding') {
        P.discovered[c.id] = true;
        g.ui.banner(c.name);
      }
      // Come in off the road for the first time: the introduction starts here, and whoever you know here turns up.
      if (P.dlg.flags.introDue === c.id && !this.showcase && !g.coop && P.x > c.x0 && P.x < c.x1 && P.z > c.z0 && P.z < c.z1 && g.campSim.state[c.id].status === 'holding') {
        delete P.dlg.flags.introDue;
        g.jobs.startVisit(c);
        this.startFor = c.id;
        this.startApart = true;
        g.saveGame();
      }
      const st = this.camps[c.id];
      if (st.active) {
        this.updateGates(c, st, dt);
        st.scanT -= dt;
        if (st.scanT <= 0 && (!this.showcase || this.fight === c.id)) { st.scanT = .25; this.defendCamp(c, st, .25); this.campRockets(c, st, .25); }
        const S = g.campSim.state[c.id];
        if (st.freshGates) { st.freshGates = false; st.gateWatchT = 10; this.manGates(c, st, true); }
        if ((st.gateWatchT = (st.gateWatchT ?? 2) - dt) <= 0) { st.gateWatchT = 10; this.manGates(c, st); }
        if ((st.fillT = (st.fillT ?? 8) - dt) <= 0) {
          st.fillT = 12 + rand() * 10;
          if (S.status === 'holding' && !S.drawing && !S.evac && !S.raid) this.replenish(c, st, S);
        }
      }
    }
    this.roamTimer -= dt;
    if (this.roamTimer <= 0) {
      // Someone with a debt to settle finds a patrol sooner, and closer.
      const owes = g.layout.camps.some((c) => P.discovered[c.id] && Math.hypot(c.cx - P.x, c.cz - P.z) < 500 && this.owesBail(c.id));
      this.roamTimer = owes ? 8 + rand() * 10 : 5 + rand() * 7;
      // Close to a camp's wall is where its crews are thickest, so that is where they turn up: just out of sight, not across town.
      let wall = 1e9;
      for (const c of g.layout.camps) if (g.campSim.state[c.id].status === 'holding') wall = Math.min(wall, Math.max(c.x0 - P.x, P.x - c.x1, c.z0 - P.z, P.z - c.z1));
      if (owes) this.spawnRoamers(45, 45); else if (wall < 140) this.spawnRoamers(40, 70); else this.spawnRoamers();
    }
    if ((this.bailT = (this.bailT ?? 2) - dt) <= 0) { this.bailT = 4; this.bailCrew(); }
    if ((this.wanderT = (this.wanderT ?? 30) - dt) <= 0) { this.wanderT = 28 + rand() * 40; this.spawnWanderers(); }
    if ((this.runT = (this.runT ?? 50) - dt) <= 0) { this.runT = 70 + rand() * 90; if (rand() < .55) this.spawnRunParty(); }
    if ((this.roadT = (this.roadT ?? 0) - dt) <= 0) { this.roadT = 2.5; this.pickRoad(); this.journeyStep(); }

    this.coolGrudges(dt);
    this.raidT -= dt;
    if (this.raidT <= 0) { this.raidT = (32 + rand() * 48) / (1 + Math.min(.8, g.day * .03)); this.spawnRaiders(); }
    this.raiders.length = 0;
    // Patrols leave you alone unless you shot at one. A camp only cares once you are back inside its wall.
    const onRoad = P.wanted[-1] > 0;
    const within = !this.showcase && g.horde.campAt(P.x, P.z) ? g.horde.inCamp(P.x, P.z) : null;
    const angry = this.angry || (this.angry = []);
    this.watchTrespass(within, dt);
    // A camp only minds you inside its wall, unless you have killed there: then its guards fire on you anywhere they can see you from
    // the wall and the gate.
    for (const c of g.layout.camps) {
      const off = Math.max(c.x0 - P.x, P.x - c.x1, c.z0 - P.z, P.z - c.z1);
      angry[c.id] = (!!within && within.id === c.id && (this.hostileCamp(c.id) || this.trespassing === c.id)) || (this.banned(c.id) && off < 70);
    }
    const inId = within ? within.id : -1;
    if (inId !== this.lastWithin) {
      this.lastWithin = inId;
      if (inId >= 0 && this.banned(inId)) g.campSim.state[inId].huntT = Math.max(g.campSim.state[inId].huntT || 0, 60);
      if (inId >= 0 && angry[inId] && this.hostileCamp(inId)) this.campSays(inId, this.banned(inId) ? pickOf(['Eyes on the killer, inside the wall. Guards, open fire.', 'They are back. All guards, take them down.'])
        : pickOf(['Contact inside the wall. It is the one who shot our people. Guards, on them.', 'We can see you. Guards, they are inside.']));
    }
    // Who is standing where, near you: people walking through a camp have to get round each other.
    // How fast you are actually going, from where you were last frame: what your companions match their pace to.
    {
      const lx = this.lastPX ?? P.x, lz = this.lastPZ ?? P.z, moved = Math.hypot(P.x - lx, P.z - lz);
      this.lastPX = P.x; this.lastPZ = P.z;
      if (moved < 20 && dt > 0) this.pSpeed = (this.pSpeed || 0) + (moved / dt - (this.pSpeed || 0)) * Math.min(1, dt * 4);
    }
    // Your track: a point every so often as you walk, the last stretch of it kept. A jump (a teleport, a load) starts it again.
    {
      const tr = this.trail, last = tr[tr.length - 1], d = last ? Math.hypot(P.x - last.x, P.z - last.z) : 1e9;
      if (d > 30) { tr.length = 0; tr.push({ x: P.x, z: P.z }); }
      else if (d > TRAIL_STEP) { tr.push({ x: P.x, z: P.z }); if (tr.length > TRAIL_KEEP) tr.shift(); this.trailAt = g.time; }
    }
    const crowd = this.crowd || (this.crowd = new Map());
    crowd.clear();
    for (const m of this.list) {
      if (m.dead || m.camp < 0 || m.flee || !(m.kind === 'resident' || m.kind === 'guard' || m.kind === 'vendor' || m.kind === 'clerk' || m.kind === 'named' || m.kind === 'boss')) continue;
      if (Math.abs(m.x - P.x) > 80 || Math.abs(m.z - P.z) > 80) continue;
      const key = (Math.floor(m.x) >> 1) + (Math.floor(m.z) >> 1) * 4096;
      const cell = crowd.get(key);
      if (cell) cell.push(m); else crowd.set(key, [m]);
    }
    // You are one more body in it: people walking your way step round you as they do round each other.
    if (this.inTheWay(P)) { const key = (Math.floor(P.x) >> 1) + (Math.floor(P.z) >> 1) * 4096, cell = crowd.get(key); if (cell) cell.push(P); else crowd.set(key, [P]); }
    const humans = this.humans;
    humans.length = 0;
    this.barkGlobal -= dt;
    this.shotsBark -= dt;
    const fN = this.frameN;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i];
      if (n.dead) { this.list.splice(i, 1); continue; }
      const dp = Math.hypot(n.x - P.x, n.z - P.z);
      if (n.leaving) {
        if (((n.tick + this.frameN) & 15) === 0 && this.offCamera(n, dp)) { n.dead = true; this.list.splice(i, 1); }
        continue;
      }
      // Still running when you walked away from it. Out of sight, but still counted among those who got out.
      if (n.flee && dp > 340) { g.campSim.state[n.camp].outOfSight = (g.campSim.state[n.camp].outOfSight || 0) + 1; this.list.splice(i, 1); continue; }
      // In screenshot mode nobody takes any notice of you.
      const hostile = !g.photoMode && n.kind !== 'follower' && n.kind !== 'wanderer' && (n.camp >= 0 ? angry[n.camp] : onRoad);
      if (n.kind === 'raider') {
        if (dp > 340) {
          // Out of sight, out of the simulation. A bounty's gang is back when you are.
          const j = n.bounty && g.jobs.active.find((a) => a.id === n.bounty);
          if (j) j.spawned = false;
          this.list.splice(i, 1);
          continue;
        }
        humans.push(n);
        this.raiders.push(n);
      } else if (n.kind === 'roamer' || n.kind === 'wanderer') {
        if (dp > 340) {
          if (n.kind === 'wanderer' && !n.courier && n.fromCamp >= 0 && g.campSim.state[n.fromCamp].status === 'holding') g.campSim.state[n.fromCamp].outOfSight = (g.campSim.state[n.fromCamp].outOfSight || 0) + 1;
          this.list.splice(i, 1);
          continue;
        }
        humans.push(n);
      } else if (n.kind === 'follower') humans.push(n);
      else if (n.camp >= 0 && humans.length < 800) {
        const S = g.campSim.state[n.camp];
        if (n.flee || (S.real && S.drawing)) humans.push(n);   // anyone in a camp under attack is on the menu
      }
      // People a long way from you only need a coarse update.
      // The step it works out is then walked over the frames until the next one, not taken in one go, so even a long way off nobody
      // moves in jerks.
      if (dp > 70 && n.kind === 'resident' && !n.alarmed && n.arrived && !n.flee) {
        if (((n.tick + fN) & 3) === 0) {
          if (n.cLeft > 0) { n.x += n.cdx * n.cLeft; n.y += n.cdy * n.cLeft; n.z += n.cdz * n.cLeft; n.phase += n.cdp * n.cLeft; }
          const ox = n.x, oy = n.y, oz = n.z, op = n.phase;
          this.updateNPC(n, dt * 4, dp, hostile); this.hillY(n);
          n.cdx = (n.x - ox) / 4; n.cdy = (n.y - oy) / 4; n.cdz = (n.z - oz) / 4; n.cdp = (n.phase - op) / 4;
          // A jump (sat down, stood up, stepped through a door) is a jump: nothing to spread.
          if (Math.abs(n.cdx) + Math.abs(n.cdz) > .5) n.cLeft = 0;
          else { n.x = ox + n.cdx; n.y = oy + n.cdy; n.z = oz + n.cdz; n.phase = op + n.cdp; n.cLeft = 3; }
        } else if (n.cLeft > 0) { n.x += n.cdx; n.y += n.cdy; n.z += n.cdz; n.phase += n.cdp; n.cLeft--; }
      } else {
        if (n.cLeft > 0) { n.x += n.cdx * n.cLeft; n.y += n.cdy * n.cLeft; n.z += n.cdz * n.cLeft; n.phase += n.cdp * n.cLeft; n.cLeft = 0; }
        this.updateNPC(n, dt, dp, hostile); this.hillY(n);
      }
    }
    g.horde.humans = humans;
    this.frameDt = dt;
    // Everybody turns like a person: whatever they decided this frame, the body gets there at its own pace.
    const now = g.time;
    for (const n of this.list) {
      if (n.busyT > 0) n.busyT -= dt;
      // Shooting at something: the body stays on it for a moment, whatever the legs are doing.
      let da = (n.faceT > now ? n.faceYaw : n.yaw) - n.ys;
      while (da > Math.PI) da -= 6.2832;
      while (da < -Math.PI) da += 6.2832;
      const most = dt * (n.faceT > now ? 9 : n.aim > 0 ? 8 : 5.5), step = da * Math.min(1, dt * 9);
      n.ys += Math.abs(step) > most ? Math.sign(step) * most : step;
    }
    this.flashlights();
    this.updateChatter(dt);
    this.keepApart(dt);
  }

  // --- People talking among themselves ---------------------------------------------------------------
  // Out in the country the ground is not level. Anyone walking it stands on the hill, not inside it, and comes back down with it.
  hillY(n) {
    const t = this.g.world.terrainTop(n.x, n.z);
    if (t > STREET_Y) { if (n.y < t || n.onHill) { n.y = t; n.onHill = true; } } else if (n.onHill) { n.y = STREET_Y; n.onHill = false; }
    if (this.holes && this.holes.length && !n.knock) this.overHole(n);
  }

  // A blast leaves a hole. Plenty of what people do puts them back on the street every step; anyone standing where the street has gone
  // keeps their own height instead, falls to whatever is left under them, and climbs back out a step at a time.
  noteHole(x, z, r) {
    const now = this.g.time, list = this.holes || (this.holes = []);
    for (let i = list.length - 1; i >= 0; i--) if (now - list[i].t > 600) list.splice(i, 1);
    list.push({ x, z, r2: r * r, t: now });
    if (list.length > 40) list.shift();
  }

  overHole(n) {
    if (!this.holes.some((h) => (n.x - h.x) ** 2 + (n.z - h.z) ** 2 < h.r2)) { n.fy = undefined; return; }
    const w = this.g.world, dt = this.g.frameDt || .016;
    let y = n.fy !== undefined ? n.fy : n.y;
    const gy = w.groundBelow(n.x, y + 1.2, n.z, 48);
    if (gy < y - .05) {
      n.fvy = Math.max(-40, (n.fvy || 0) - 28 * dt);
      y = Math.max(gy, y + n.fvy * dt);
      if (y <= gy) n.fvy = 0;
    } else {
      // Up out of it a step at a time; anything they would otherwise be stood inside, they are on top of.
      y = gy - y <= 1.1 ? Math.min(gy, y + dt * 6) : gy;
      n.fvy = 0;
    }
    n.y = y;
    n.fy = y < STREET_Y - .05 || y > STREET_Y + .05 ? y : undefined;
  }

  // Whether anyone is close enough to be talked to: you, or another person a few steps off. Looked at again every second or so.
  company(n, r = 4) {
    const g = this.g;
    if (n.companyAt > g.time) return n.companyHas;
    n.companyAt = g.time + .8 + rand() * .5;
    const P = g.player;
    let has = (P.x - n.x) ** 2 + (P.z - n.z) ** 2 < r * r * 1.6;
    if (!has) for (const m of this.list) if (m !== n && !m.dead && (m.x - n.x) ** 2 + (m.z - n.z) ** 2 < r * r && Math.abs(m.y - n.y) < 2) { has = true; break; }
    return (n.companyHas = has);
  }

  beginChat(group, lines, urgent = false) {
    const people = group.slice(0, Math.max(2, lines.length));
    for (const n of people) n.inConvo = true;
    this.convos.push({ people, lines, i: 0, t: rand() * .4, urgent });
  }

  endChat(i) {
    for (const n of this.convos[i].people) {
      n.inConvo = false;
      n.turn = null;
      n.speakT = 0;
      n.chatAfter = this.g.time + 12 + rand() * 18;
      if (n.kind === 'resident' && n.arrived && n.task?.poi.yaw != null) n.yaw = n.task.poi.yaw;
    }
    this.convos.splice(i, 1);
  }

  updateChatter(dt) {
    const g = this.g, P = g.player;
    // Conversations already running: the next person speaks when the last has had time to be read.
    for (let i = this.convos.length - 1; i >= 0; i--) {
      const c = this.convos[i];
      const broken = c.people.some((n) => n.dead || n.rev || n.state === 7 || this.talkerOf(n) ||
        (!c.urgent && (n.flee || n.task?.panicked || n.task?.hide || n.alarmed || n.threat ||
          (n.kind === 'resident' && !n.arrived))) || Math.hypot(n.x - c.people[0].x, n.z - c.people[0].z) > (c.urgent ? 10 : 6.5));
      const far = Math.hypot(c.people[0].x - P.x, c.people[0].z - P.z) > 44;
      if (broken || far) { this.endChat(i); continue; }
      for (const n of c.people) if (!c.urgent && n.task && n.task.t > 0 && n.task.t < 4) n.task.t = 4;   // nobody walks off mid-sentence
      c.t -= dt;
      if (c.t > 0) continue;
      if (c.i >= c.lines.length) { this.endChat(i); continue; }
      const who = c.people[c.i % c.people.length], to = c.people[(c.i + 1) % c.people.length];
      // People use each other's names, some of the time.
      const line = c.lines[c.i++].replace('{name}', to.name.split(' ')[0]);
      g.ui.floatSay(who, line, 2.2 + line.length * .03);
      who.speakT = 1.4 + line.length * .03;
      for (const n of c.people) {
        const target = n === who ? to : who;
        if (!c.urgent) n.turn = n === who
          ? { pose: line.endsWith('?') ? 7 : rand() < .5 ? 2 : 3, start: g.time, duration: who.speakT }
          : { pose: 1, start: g.time + .6 + rand() * .45, duration: 1.05 };
        if (n.state !== 5 && (n.kind === 'resident' || n.kind === 'named')) n.yaw = Math.atan2(target.x - n.x, target.z - n.z);
      }
      c.t = 1.5 + line.length * .042 + rand() * .5;
    }
    this.crewTalk(dt);
    // Start another whenever there is room, with whoever happens to be standing together.
    this.chatT -= dt;
    if (this.chatT > 0 || this.convos.length >= 3 || g.ui.modal) return;
    this.chatT = this.convos.length ? 3 + rand() * 2 : 1 + rand();
    const unavailable = n => n.dead || n.inConvo || n.state === 7 || n.rev || this.talkerOf(n);
    const busy = n => n.chatAfter > g.time || playingGuitar(n) || n.alarmed || n.threat || n.flee || n.petT > 0 ||
      (n.kind === 'resident' && (!n.arrived || n.task?.panicked || n.task?.hide || n.task?.kind === 'drill' || n.task?.kind === 'drillcmd'));
    // Give nearby residents first refusal. A teacher could otherwise wait
    // through an entire lesson for a random pick from the whole settlement.
    let nearby, score = Infinity;
    for (const n of this.list) {
      if (n.kind !== 'resident' || n.kid || !n.task || busy(n) || unavailable(n)) continue;
      const d2 = (n.x - P.x) ** 2 + (n.z - P.z) ** 2;
      if (d2 > 18 * 18) continue;
      const weight = (d2 + 16) * (.25 + rand()) * (n.task.kind === 'teach' ? .25 : 1);
      if (weight < score) { nearby = n; score = weight; }
    }
    for (let t = 0; t < 14; t++) {
      const n = !t && nearby ? nearby : this.list[Math.floor(rand() * this.list.length)];
      if (!n || n.kid || unavailable(n)) continue;
      const S = n.camp >= 0 ? g.campSim.state[n.camp] : null, urgent = !!(S && S.inside > 5);
      if (Math.hypot(n.x - P.x, n.z - P.z) > 34 || (!urgent && busy(n))) continue;
      if (!urgent && this.convos.some(c => c.people.some(m => (m.x - n.x) ** 2 + (m.z - n.z) ** 2 < 100))) continue;
      const group = [n];
      const teaching = !urgent && n.task?.kind === 'teach';
      let partner, poolHere, best = Infinity;
      for (const m of this.list) {
        const d2 = (m.x - n.x) ** 2 + (m.z - n.z) ** 2;
        if (m === n || d2 >= 30 || Math.abs(m.y - n.y) > 2 || unavailable(m) || (!urgent && busy(m))) continue;
        if (!!m.kid !== teaching || (m.kind === 'guard') !== (n.kind === 'guard') || (m.kind === 'raider') !== (n.kind === 'raider')) continue;
        if (!urgent && !g.world.los(n.x, n.y + 2, n.z, m.x, m.y + (m.kid ? 1.35 : 2), m.z)) continue;
        const local = !urgent && localExchange(n, m, g);
        if (local && d2 < best) { partner = m; poolHere = local; best = d2; }
        if (group.length < 4 && !teaching && (urgent || (m.task?.kind !== 'teach' && m.task?.kind !== 'mourn'))) group.push(m);
      }
      if (partner) {
        const casual = !teaching && n.task.kind !== 'browse' && n.task.kind !== 'mourn';
        const exchange = this.nextExchange(poolHere, casual ? [CAMP_TALK[n.campKey], CONVERSATIONS.general] : []);
        if (exchange) { this.beginChat([n, partner], exchange); return; }
      }
      if (group.length < 2 || (!urgent && (n.task?.kind === 'mourn' || (partner && n.task?.kind === 'browse')))) continue;
      const job = n.task && n.task.kind;
      const late = g.tod > .8 || g.tod < .22;
      const kind = urgent ? 'alarm' : n.kind === 'raider' ? 'raider' : n.kind === 'wanderer' ? 'road' : n.kind === 'guard' ? 'guard' : n.kind === 'roamer' || n.kind === 'follower' ? 'patrol'
        : job === 'browse' || job === 'shop' || job === 'market' ? (late ? 'nightmarket' : 'market') : n.state === 5 ? 'fire' : job === 'work' || job === 'farm' ? 'work' : 'general';
      let pool = kind === 'road' ? ROAD_TALK : CONVERSATIONS[kind];
      if (kind === 'general' || kind === 'fire' || kind === 'guard') {
        // What is on their minds depends on where they are, the weather, and the hour.
        if (n.camp >= 0 && g.director.strength(g.layout.camps[n.camp]) < .62 && rand() < .4) pool = DECLINE_TALK;
        else if (g.weather.rain > .25 && rand() < .3) pool = CONVERSATIONS.rain;
        else if ((g.tod > .8 || g.tod < .22) && rand() < .35) pool = CONVERSATIONS.night;
        else if (n.campKey && rand() < .32) pool = CAMP_TALK[n.campKey] || pool;
      }
      // Keep the alarm audible even if the same emergency lasts a long time.
      const alternatives = n.kind === 'resident'
        ? [CONVERSATIONS[kind], CAMP_TALK[n.campKey], CONVERSATIONS.general]
        : [CONVERSATIONS[kind]];
      const lines = urgent ? this.freshLine(pool) : this.nextExchange(pool, alternatives);
      if (!lines) continue;
      if (kind === 'market' || kind === 'nightmarket') {
        // A price is argued between the customer and whoever is behind the counter.
        const seller = group.find((m) => m.kind === 'vendor');
        if (seller) { group.splice(group.indexOf(seller), 1); group.splice(1, 0, seller); }
      }
      this.beginChat(!urgent && n.kind === 'resident' ? group.slice(0, 2) : group, lines, urgent);
      return;
    }
  }

  // Something nobody in earshot has just said.
  // Your companions talk among themselves on a clock of their own (picked at random from everyone, they would hardly ever get a word in):
  // often, about the road and each other, sometimes about anything, and now and then not at all. A lone companion makes the odd remark.
  // Nothing is said that was said too recently; if everything was, they keep quiet.
  crewTalk(dt) {
    const g = this.g, P = g.player;
    if (g.ui.modal || (this.crewT = (this.crewT ?? 10) - dt) > 0) return;
    this.crewT = CREW_TALK_GAP[0] + rand() * (CREW_TALK_GAP[1] - CREW_TALK_GAP[0]);
    if (rand() < CREW_SILENCE) return;
    const crew = this.followers.filter((n) => !n.dead && !n.inConvo && n.state !== 7 && Math.hypot(n.x - P.x, n.z - P.z) < 26);
    if (!crew.length) return;
    const a = pickOf(crew), group = [a, ...crew.filter((m) => m !== a && Math.hypot(m.x - a.x, m.z - a.z) < 12)].slice(0, 3);
    if (group.length >= 2) {
      const late = g.tod > .8 || g.tod < .22;
      const pool = g.weather.rain > .25 && rand() < .2 ? CONVERSATIONS.rain : late && rand() < .2 ? CONVERSATIONS.night : rand() < .7 ? COMPANION_TALK : CONVERSATIONS.general;
      const lines = this.nextExchange(pool);
      if (!lines) return;
      this.beginChat(group, lines);
      return;
    }
    if (rand() < CREW_SOLO) { const line = this.freshLine(COMPANION_BARKS, true); if (line) this.bark(a, line, 24); }
  }

  // Each authored exchange gets a turn before any in the same pool comes
  // round again. Keep the history across camp unloads and companion chats.
  nextExchange(pool, alternatives = []) {
    const heard = this.heard ??= new Map();
    let fewest = Infinity, choice;
    // Prefer the current subject on ties, but take an unheard story over
    // a second trip through a short topic like a camp's local gossip.
    for (const topic of [pool, ...alternatives]) {
      if (!topic?.length) continue;
      let count = 0, best = Infinity, candidate;
      for (const lines of topic) {
        const entry = heard.get(lines), plays = entry?.plays ?? 0;
        if (plays >= fewest || plays > best) continue;
        if (plays < best) { best = plays; count = 0; candidate = null; }
        if (entry && this.g.time - entry.at < 1500) continue;
        if (rand() * ++count < 1) candidate = lines;
      }
      if (candidate) { choice = candidate; fewest = best; }
      if (fewest === 0) break;
    }
    if (!choice) return null;
    heard.set(choice, { plays: fewest + 1, at: this.g.time });
    return choice;
  }

  // Each line rests a while once said: an ordinary one for six minutes, one that belongs to a particular camp or person for twenty-five.
  // Picked from whatever is rested; if nothing is, the one said longest ago.
  freshLine(pool, quiet = false) {
    const said = this.said instanceof Map ? this.said : (this.said = new Map()), now = performance.now() / 1000;
    const rest = (l) => (SPECIFIC.has(l) ? 1500 : 360);
    const ok = pool.filter((l) => !said.has(l) || now - said.get(l) > rest(l));
    let line;
    if (ok.length) line = pickOf(ok);
    else if (quiet) return null;
    else { let best = Infinity; for (const l of pool) { const t = said.get(l) ?? -Infinity; if (t < best) { best = t; line = l; } } }
    said.set(line, now);
    if (said.size > 600) for (const [k, t] of said) if (now - t > 1500) said.delete(k);
    return line;
  }

  // Nobody stands inside anybody else. People who are seated or at a post stay put; the others make room.
  keepApart(dt) {
    const g = this.g, P = g.player, w = g.world;
    const grid = this.apartGrid || (this.apartGrid = new Map());
    grid.clear();
    const fixed = (n) => n.kind === 'guard' || n.kind === 'sentry' || n.kind === 'vendor' || (n.kind === 'boss' && n.state !== .7) || n.kind === 'clerk' || n.kind === 'named' || n.state === 5 || n.state === 7;
    for (const n of this.list) {
      if (n.dead || Math.abs(n.x - P.x) > 150 || Math.abs(n.z - P.z) > 150) continue;
      const k = (Math.floor(n.x / 2) & 4095) + (Math.floor(n.z / 2) & 4095) * 4096;
      let cell = grid.get(k);
      if (!cell) { cell = []; grid.set(k, cell); }
      cell.push(n);
    }
    this.jostle(dt, grid, fixed);
    const R = 1.25, rate = Math.min(1, dt * 7);
    for (const [k, cell] of grid) {
      for (let a = 0; a < cell.length; a++) {
        const n = cell[a];
        for (const oz of [0, 1]) for (const ox of oz ? [-1, 0, 1] : [0, 1]) {
          const other = ox || oz ? grid.get(k + ox + oz * 4096) : cell;
          if (!other) continue;
          for (let b = other === cell ? a + 1 : 0; b < other.length; b++) {
            const m = other[b];
            if (Math.abs(m.y - n.y) > 2) continue;
            let dx = n.x - m.x, dz = n.z - m.z, d = Math.hypot(dx, dz);
            if (d >= R) continue;
            // Someone walking past a person who stays put can brush by them. Only actually walking into them gets stopped.
            const fn0 = fixed(n), fm0 = fixed(m), brush = (fn0 && m.state === .7) || (fm0 && n.state === .7);
            if (brush && d >= .85) {
              const s = (fm0 ? n : m).tick & 1 ? dt * 1.2 : -dt * 1.2, ux = dx / d, uz = dz / d;
              this.nudge(fm0 ? n : m, -uz * s, ux * s, w);
              continue;
            }
            if (d < .01) { const an = rand() * 6.283; dx = Math.cos(an); dz = Math.sin(an); d = 1; } else { dx /= d; dz /= d; }
            const push = ((brush ? .85 : R) - Math.min(d, brush ? .85 : R)) * rate;
            const fn = fixed(n), fm = fixed(m);
            if (fn && fm) continue;
            const pn = fm ? push : fn ? 0 : push * .5, pm = fn ? push : fm ? 0 : push * .5;
            this.nudge(n, dx * pn, dz * pn, w);
            this.nudge(m, -dx * pm, -dz * pm, w);
            // Pushing back would only leave someone leaning on the other person forever. Whoever is on the move steps round.
            const step = dt * 1.9;
            if (fm && n.state === .7) { const s = n.tick & 1 ? step : -step; this.nudge(n, -dz * s, dx * s, w); }
            else if (fn && m.state === .7) { const s = m.tick & 1 ? step : -step; this.nudge(m, -dz * s, dx * s, w); }
            else if (n.state === .7 && m.state === .7) { this.nudge(n, -dz * step * .5, dx * step * .5, w); this.nudge(m, dz * step * .5, -dx * step * .5, w); }
          }
        }
      }
    }
  }

  // Whether you are there to be bumped into: on your feet, and not flying about or on a bike.
  inTheWay(P) { const g = this.g; return !!P.alive && !P.fly && !P.sitting && !g.photoMode && !(g.bikes && g.bikes.ride); }

  // You and everyone else: shoulder to shoulder, both give a little. Anyone free to move is shouldered aside, off to whichever side of you
  // they are on; anyone at a post or on a seat stays where they are and it is you who goes round. It is a shove and not a wall, weaker
  // head on than your own walk, so nobody can shut you in.
  jostle(dt, grid, fixed) {
    const g = this.g, P = g.player, w = g.world, NEAR = .86;
    if (!this.inTheWay(P) || !P.shove) return;
    const gx = Math.floor(P.x / 2) & 4095, gz = Math.floor(P.z / 2) & 4095, pv = Math.hypot(P.vx, P.vz), hx = pv > .5 ? P.vx / pv : 0, hz = pv > .5 ? P.vz / pv : 0;
    let sx = 0, sz = 0;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) for (const n of grid.get(gx + ox + (gz + oz) * 4096) || []) {
      if (n.onBike || n.knock || Math.abs(n.y - P.y) > 1.9) continue;
      let dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz);
      if (d >= NEAR) continue;
      if (d < .02) { dx = Math.sin(P.yaw + 1.3); dz = -Math.cos(P.yaw + 1.3); d = 1; } else { dx /= d; dz /= d; }
      const deep = NEAR - Math.min(d, NEAR), ahead = dx * hx + dz * hz, lat = dz * hx - dx * hz, side = Math.abs(lat) > .05 ? Math.sign(lat) : n.tick & 1 ? 1 : -1;
      let gave = false;
      if (!fixed(n)) {
        // Straight in front of you they go off to one side, not backwards all the way across the square.
        let ax = dx, az = dz;
        if (ahead > .2) { ax = dx * .55 - hz * side * ahead; az = dz * .55 + hx * side * ahead; }
        const al = Math.hypot(ax, az) || 1, step = Math.min(4.2, deep * 16) * dt, x = n.x, z = n.z;
        this.nudge(n, ax / al * step, az / al * step, w);
        gave = n.x !== x || n.z !== z;
        n.bumpT = Math.max(n.bumpT || 0, .25);
      }
      // Your share: most of it against somebody who is not moving, a touch of it otherwise.
      const back = Math.min(gave ? 1.5 : Math.max(3.2, pv * .7), deep * (gave ? 6 : 24)) * dt;
      sx -= dx * back; sz -= dz * back;
      // Walking straight into somebody who is staying put, you turn your shoulder and slide off round them.
      if (!gave && ahead > .2) { const by = Math.min(Math.max(5.5, pv), deep * 60) * Math.sqrt(ahead) * dt; sx += hz * side * by; sz -= hx * side * by; }
    }
    // Never a push along the way you are already going.
    const on = sx * hx + sz * hz;
    if (on > 0) { sx -= hx * on; sz -= hz * on; }
    const s = Math.hypot(sx, sz), most = Math.max(6, pv) * dt;
    if (s > 0 && !g.ui.modal) P.shove(s > most ? sx / s * most : sx, s > most ? sz / s * most : sz);
  }

  nudge(n, dx, dz, w) {
    if (!dx && !dz) return;
    const x = n.x + dx, z = n.z + dz, c = n.camp >= 0 ? this.g.layout.camps[n.camp] : null;
    if (c && c.nav) {
      const cx = (Math.floor(x) - c.x0) >> 1, cz = (Math.floor(z) - c.z0) >> 1;
      if (cx < 0 || cz < 0 || cx >= c.navW || cz >= c.navD || c.nav[cx + cz * c.navW]) return;
    } else if (w.solid(Math.floor(x), Math.floor(n.y + 1), Math.floor(z))) return;
    n.x = x; n.z = z;
  }

  // Where a point on the held weapon really is this frame, by the same pose the body is drawn in. ly and lz are in body
  // units, as in the weapon models: -y runs towards the muzzle, +z is up once the arm is raised.
  // Up or down, eased, and kept at the precision the shader is sent so the drawn gun and anything worked out from it agree exactly.
  easePitch(n, pitch, k) {
    n.tpS = n.tpS === undefined ? pitch : n.tpS + (pitch - n.tpS) * Math.min(1, k * 3);
    n.pitchQ = Math.round((Math.max(-.8, Math.min(.4, n.tpS)) + .8) / 1.2 * 63);
    n.pitchA = n.pitchQ / 63 * 1.2 - .8;
  }

  // Where a point on the right arm, or on what it holds, is drawn this frame. This is the actor vertex shader's own arithmetic for
  // that arm (ACTOR_VS in engine/shaders.js), step for step, so a torch worked out here is where the gun is drawn, not near it. Any change
  // to the arm or the guns there has to be made here as well. Returns the point, and the way the barrel points (mesh -y) from it.
  heldPoint(n, ly, lz, lit = true, firing = false) {
    const w = n.weaponId || 0, gun = w > 0 && w < 8, two = w >= 2 && w <= 7, t = this.g.time;
    let st = firing ? 3 : n.state || 0;
    if (gun && n.readyT > t) lit = true;   // just fired: the gun stays up and ready, as with a torch on it
    if (w >= 8 && st === 3) st = 0;   // a blade is drawn idle between swings
    const walking = Math.abs(st - .7) < .01, sitting = st === 5, asleep = st === 7, swing = Math.sin(n.phase), seed = (n.variant || 0) * .37;
    const aiming = st === 3 || (lit && st < 2.5 && !sitting && !asleep);
    const held = two && !sitting && !asleep && st !== 4 && st !== 6 && st < 9;
    const rx = (a, p) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]]; };
    const rz = (a, p) => { const c = Math.cos(a), s = Math.sin(a); return [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]]; };
    const about = (f, k, p) => { const q = f([p[0] - k[0], p[1] - k[1], p[2] - k[2]]); return [q[0] + k[0], q[1] + k[1], q[2] + k[2]]; };
    const pose = (p0) => {
      let p = p0;
      if (!gun) {
        // In the hand at the end of the forearm: the elbow bends it.
        let joint = 0;
        if (w > 0) joint = 0;
        else if (asleep) joint = .1;
        else if (sitting) joint = .75;
        else if (st === 4) joint = .22;
        else if (st === 6) joint = .7 + Math.sin(t * 6 + seed) * .55;
        else if (walking) joint = .34;
        else joint = .16 + Math.sin(t * .7 + seed) * .03;
        p = about((q) => rx(-joint, q), [.55, 1.6, .05], p);
      }
      if (gun && held) {
        // C = rotX(1.1)*rotZ(1.3)*rotX(-1.8) when aimed, rotX(-1.7)*rotZ(-1.2) when carried: the right-hand factor goes on first.
        p = about((q) => (aiming ? rx(1.1, rz(1.3, rx(-1.8, q))) : rx(-1.7, rz(-1.2, q))), [.55, 1.1, .05], p);
        p = about((q) => rx(-(aiming ? 1.1 : .4), q), [.55, 1.6, .05], p);
      } else if (w > 0 && st < 10 && !(st === 3 || (aiming && gun))) {
        const carry = w === 1 ? -.4 : w <= 7 ? -.86 : w === 12 ? -1 : -1.1, across = w <= 7 ? -.26 : -.1;
        p = about((q) => rx(carry, rz(across, q)), [.55, 1.1, .05], p);
      }
      let sway = walking ? swing * (w > 0 ? .16 : .42) : Math.sin(t * 1.1 + seed) * .018;
      if (held) sway *= .15;
      let raise = sitting ? -.55 : asleep ? 0 : (st === 3 || (aiming && gun)) ? -1.5 : st === 6 ? -1.05 + Math.sin(t * 6 + seed) * .5 : w > 0 ? (two ? -.62 : -.3) : -.1;
      let inward = -.08;
      if (held) { raise = aiming ? .3 : 0; inward = aiming ? -1.3 : -.08; }
      p = about((q) => rx(raise + sway, rz(inward, q)), [.54, 2.02, 0], p);
      // A lit torch on a gun: both arms and the gun tip up or down together about the shoulders, the way the beam goes.
      if (aiming && gun) p = about((q) => rx(-(n.pitchA || 0), q), [0, 2.02, 0], p);
      if (!sitting && !asleep) {
        if (walking) p = about((q) => rz(swing * .02, rx(.04, q)), [0, 1.2, 0], p);
        else p = about((q) => rz(Math.sin(t * .27 + seed * 1.3) * .022, q), [0, 1.2, 0], p);
      }
      p[1] += Math.abs(swing) * .05;
      // In the right hand: the shader poses everyone as their mirror image and mirrors them back.
      p = [-p[0], p[1], p[2]];
      const cy = Math.cos(n.ys), sy = Math.sin(n.ys);
      return [n.x + p[0] * cy + p[2] * sy, n.y + p[1], n.z - p[0] * sy + p[2] * cy];
    };
    const o = pose([.55, ly, lz]);
    if (!gun) return o;
    const a = pose([.55, ly - 1, lz]), dx = a[0] - o[0], dy = a[1] - o[1], dz = a[2] - o[2], m = Math.hypot(dx, dy, dz) || 1;
    o.dir = [dx / m, dy / m, dz / m];
    return o;
  }

  // After dark, anyone out on the street is carrying a torch, and so is everyone on watch, on the wall and at the gates.
  // You can see them coming a long way off, sweeping the road ahead of them, and you know what it means when a beam stops on you.
  flashlights() {
    const g = this.g, P = g.player, r = g.renderer, fx = g.particles, w = g.world;
    const night = r.sky.night;
    if (night < .35) return;
    const near = [];
    for (const n of this.list) {
      const watch = n.kind === 'sentry' || n.kind === 'guard';
      if (!watch && n.kind !== 'roamer' && n.kind !== 'raider' && n.kind !== 'follower' && !(n.kind === 'wanderer' && !n.kid) && !(n.kind === 'resident' && n.carriesTorch && n.state !== 7 && !n.kid)) continue;
      // Hands busy at a stall, at a bench, waving them about in a conversation, or sat down: the torch goes off rather than throwing its
      // beam about the sky with every gesture. It comes back on when they pick up and walk on.
      const st = n.state || 0;
      if (st === 4 || st === 5 || st === 6 || st >= 8) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z);
      // On the menu the camera is leaving, and the beams have to carry after it. The corner towers come first: they are what you see from out there.
      if (d < (this.showcase ? 900 : 130)) near.push([this.showcase && n.post && n.post.sniper ? d - 2000 : d, n, watch]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const k = (night - .35) / .65, rain = g.weather.rain, cam = r.camPos, most = this.showcase ? 60 : 46;
    for (let i = 0; i < near.length && i < most; i++) {
      const [dist, n, watch] = near[i], d = dist < 0 ? dist + 2000 : dist, raider = n.kind === 'raider', up = n.kind === 'guard' && !n.walking;
      const tower = this.showcase && n.post && n.post.sniper;
      // Pointed straight out from the corner, a tower can be looking at the side of the block next door. It settles on the nearest clear view instead.
      if (tower && !n.towerAimed && w.isLoaded(Math.floor(n.x), Math.floor(n.y), Math.floor(n.z))) {
        n.towerAimed = true;
        let best = 0, far = -1;
        for (let t = 0; t <= 16; t++) {
          const off = (t & 1 ? 1 : -1) * Math.ceil(t / 2) * .2, a = n.post.yaw + off, cp = Math.cos(.11), dx = Math.sin(a) * cp, dy = -Math.sin(.11), dz = Math.cos(a) * cp;
          const hit = w.raycast(n.x + dx * 7, n.y + 2.05 + dy * 7, n.z + dz * 7, dx, dy, dz, 46, false), reach = hit ? hit.dist : 46;
          if (reach > far + 6) { far = reach; best = off; }
        }
        n.baseYaw = n.post.yaw + best;
      }
      const sweep = g.time * (raider ? .9 : .55) + n.phase * .1 + n.tick;
      // On the wall they scan with the gun up and the torch on it: it clears the parapet, and it goes where they are looking.
      if (up && n.aim <= 0 && n.baseYaw !== null) {
        n.yaw = n.baseYaw + Math.sin(sweep) * .4 + Math.sin(sweep * 2.7) * .12;
        n.state = 3;
      }
      // Clipped under the barrel of a long gun, or simply held in the hand.
      const mount = TORCH_MOUNT[n.weaponId] || TORCH_MOUNT[0];
      n.torchAim = true;
      n.torchLit = this.frameN;
      // How far up or down it is pointed. The torch is on the gun, so the shader tips the arms and the gun by the same amount (sent with
      // the rest of the pose in draw()), and the beam comes straight out of the barrel: the gun and its light can never part company.
      let pitch;
      if (raider && n.aggro && n.canSee && !n.busy) pitch = Math.atan2(P.y + 1.4 - (n.y + 2), Math.hypot(P.x - n.x, P.z - n.z) || 1);
      // Up a tower, a steep beam only lights the tower: it looks out over the water, well clear of its own walls. Up on a wall it rakes the
      // ground outside; close to you, it is kept down out of your eyes.
      else pitch = tower ? -.11 + Math.sin(sweep * .8) * .05 : up ? -.36 + Math.sin(sweep * .8) * .08 : d < 9 && !raider ? -.42 : -.13 + Math.sin(sweep * 1.4) * .05;
      if (n.readyT > g.time && n.aimPitch !== undefined) pitch = n.aimPitch;
      this.easePitch(n, pitch, this.frameDt || .016);
      const hp = this.heldPoint(n, mount[0], mount[1]);
      const [ox, oy, oz] = hp;
      let ux, uy, uz;
      if (hp.dir) [ux, uy, uz] = hp.dir;
      else {
        // In a free hand it simply points ahead of them.
        const cp = Math.cos(n.pitchA || 0);
        ux = Math.sin(n.ys) * cp; uy = Math.sin(n.pitchA || 0); uz = Math.cos(n.ys) * cp;
      }
      // From up top the first few voxels are the guard's own parapet, which the beam shines out over.
      const skip = tower ? 7 : up ? 3.4 : .3;
      // Nobody's torch is quite like anyone else's. Batteries, lenses, whatever was going: some barely reach the next stall, some carry across the yard.
      if (n.torchPower === undefined) {
        const q = Math.random();
        n.torchPower = q * q * .45 + q * .55;
      }
      const reachOf = .5 + n.torchPower * 1.05, far = 34 * reachOf;
      const hit = w.raycast(ox + ux * skip, oy + uy * skip, oz + uz * skip, ux, uy, uz, far + 12, false);
      let len = hit ? Math.max(.5, hit.dist + skip) : far + 12;
      // Light stops at the water, and lands on it.
      if (uy < -.01) len = Math.min(len, (WATER_Y - oy) / uy);
      // Patrols carry good clean torches. Raiders have what they could find, on batteries that have seen better days.
      const cool = !raider && n.coolTorch;
      const cr = raider ? 1 : cool ? .84 : .92, cg = raider ? .72 : cool ? .91 : .92, cb = raider ? .44 : cool ? 1 : .86;
      const dying = raider ? .86 + .14 * Math.sin(sweep * 11 + n.tick) * Math.sin(sweep * 4.3) : 1;
      if (r.spotN < 4) r.addSpot(ox, oy, oz, ux, uy, uz, len, 2 * k * dying, cr, cg, cb);
      // The camp's own lights wash a beam out, so the watch's are run brighter.
      const b = ((watch ? .16 : n.kind === 'resident' ? .085 : .06) + rain * .08) * k * dying * (this.showcase ? .6 : 1) * (.45 + n.torchPower * 1.1);
      const shown = Math.min(len + .5, far);
      r.addBeam(ox, oy, oz, ux, uy, uz, shown, shown * .2, cr * b, cg * b, cb * b);
      // Can the water see it? Follow a point on the beam down to where its reflection would show, and see if anything is in the way. A few checks a frame is plenty, and it eases in and out.
      if (cam[1] > WATER_Y) {
        if (n.seaSeen === undefined || (this.frameN + i) % 8 === 0) {
          const t = shown * .35, px = ox + ux * t, py = oy + uy * t, pz = oz + uz * t, h = py - WATER_Y;
          let clear = false;
          if (h > 0) {
            const f = h / (h + cam[1] - WATER_Y), qx = (cam[0] - px) * f, qz = (cam[2] - pz) * f, m = Math.hypot(qx, h, qz) || 1;
            clear = !w.raycast(px, py, pz, qx / m, -h / m, qz / m, Math.min(m, 240), false);
          }
          n.seaClear = clear ? 1 : 0;
          if (n.seaSeen === undefined) n.seaSeen = n.seaClear;
        }
        n.seaSeen += (n.seaClear - n.seaSeen) * Math.min(1, (this.frameDt || .016) * 3);
        if (n.seaSeen > .02 && r.waterBeamN < 16) {
          const s = b * n.seaSeen * 2.5;
          r.addWaterBeam(ox, oy, oz, ux, uy, uz, shown, shown * .2, cr * s, cg * s, cb * s);
        }
      }
      // The lens itself. Dim from the side, blinding when it is pointed straight at you.
      const cx = cam[0] - ox, cy = cam[1] - oy, cz = cam[2] - oz, cl = Math.hypot(cx, cy, cz) || 1;
      const facing = Math.max(0, (ux * cx + uy * cy + uz * cz) / cl);
      const g2 = .9 + facing * facing * facing * 2.6;
      fx.sprite(2, ox, oy, oz, 0, 0, 0, .07 + Math.pow(facing, 6) * .26 + cl * .002, 0, cr * g2, cg * g2, cb * g2, .7, .035);
    }
  }

  // --- Raiders -----------------------------------------------------------------------------------
  // Out here, they are one of the main things that will kill you, and there are more of them every week.
  spawnRaiders() {
    const g = this.g, P = g.player;
    if (this.raiders.length >= 36 || g.horde.inCamp(P.x, P.z, 120)) return;
    for (let t = 0; t < 30; t++) {
      const a = rand() * 6.283, r = 110 + rand() * 90;
      const x = Math.floor(P.x + Math.cos(a) * r), z = Math.floor(P.z + Math.sin(a) * r);
      if (this.addGang(x, z, this.gangSize())) return;
    }
  }

  gangSize() {
    const r = rand();
    const base = r < .08 ? 1 + Math.floor(rand() * 2) : r < .5 ? 3 + Math.floor(rand() * 3) : r < .86 ? 6 + Math.floor(rand() * 4) : 10 + Math.floor(rand() * 5);
    return base + Math.min(6, Math.floor(this.g.day / 5));
  }

  pickCrew() {
    const day = this.g.day, crews = RAIDER_CREWS.filter((k) => !k.day || day >= k.day);
    let r = rand() * crews.reduce((a, k) => a + k.w, 0);
    for (const k of crews) { r -= k.w; if (r <= 0) return k; }
    return crews[0];
  }

  addGang(x, z, size, bounty = 0) {
    const g = this.g, w = g.world;
    if (x < 4 || z < 4 || x >= WX - 4 || z >= WZ - 4) return false;
    const gd = g.layout.ground[z * WX + x];
    if (gd !== G.ROAD && gd !== G.WALK && gd !== G.PLAZA && gd !== G.ALLEY) return false;
    if (!w.walk[(x >> 1) + (z >> 1) * w.walkW] || (!bounty && g.horde.inCamp(x, z, 170))) return false;
    const heading = Math.round(rand() * 4) * Math.PI * .5;
    const crew = this.pickCrew(), tough = 1 + Math.min(.9, g.day * .03);
    // Out on a street full of the dead nobody lasts. A crew holes up indoors, on the ground floor of a building near here, and comes out
    // when there is something worth coming out for. Failing that they are on the street, but never stood inside a wreck or a wall.
    const den = this.hideout(x, z, size);
    const clear = (px, pz) => { const y = w.terrainTop(Math.floor(px), Math.floor(pz)); return !w.solid(Math.floor(px), y, Math.floor(pz)) && !w.solid(Math.floor(px), y + 1, Math.floor(pz)) && !w.solid(Math.floor(px), y + 2, Math.floor(pz)) ? y : null; };
    // About a third have heard you, and are coming to see what you have got.
    const hunting = !bounty && rand() < .35;
    for (let i = 0; i < size; i++) {
      const key = crew.boss && i === 0 && size >= 3 ? 'boss' : crew.roles[i % crew.roles.length];
      const role = RAIDER_ROLES[key];
      let nx = x + .5, nz = z + .5, ny = null;
      if (den) { const c = den.cells[(i * 7 + Math.floor(rand() * 3)) % den.cells.length]; nx = c[0] + .5; nz = c[2] + .5; ny = c[1]; }
      else for (let t = 0; t < 12 && ny === null; t++) { nx = x + .5 + (rand() - .5) * (6 + size); nz = z + .5 + (rand() - .5) * (6 + size); ny = clear(nx, nz); }
      if (ny === null) continue;
      const m = new NPC('raider', nx, ny, nz, { weapon: pickOf(role.weapons), variant: wardrobeRow(['raider']), hp: role.hp * tough * (.9 + rand() * .2), name: pickOf(RAIDER_NAMES), title: role.boss ? 'Raider boss' : 'Raider' });
      m.dx = Math.sin(heading); m.dz = Math.cos(heading);
      m.gang = x * 7 + z;
      m.bounty = bounty;
      m.homeX = den ? den.cx : x; m.homeZ = den ? den.cz : z;
      m.den = den ? den.box : null;
      m.raider = role;
      m.maxHp = m.hp;
      m.flank = (i * 2.4 + rand()) % 6.283;
      m.grenades = role.grenades || 0;
      m.hunting = hunting;
      m.crew = size;
      this.list.push(m);
    }
    return den ? { cx: den.cx, cz: den.cz } : true;
  }

  // A gate's door as it stands shut, for the chunk shader to lift by rise blocks.
  gateBox(d, rise) {
    const half = 5;
    const x0 = d.horiz ? d.tc - half : d.x0, x1 = d.horiz ? d.tc + half + 1 : d.x0 + 2, z0 = d.horiz ? d.z0 : d.tc - half, z1 = d.horiz ? d.z0 + 2 : d.tc + half + 1;
    return [x0, d.y0, z0, MOVING[d.mat] || d.mat, x1, d.y1 + 1, z1, rise];
  }

  // Someone out on a motorbike: a lone rider on the road, or one of a raider crew riding together.
  makeRider(kind, x, z, gang) {
    const g = this.g, w = g.world;
    if (kind === 'raider') {
      const role = RAIDER_ROLES[pickOf(['gunman', 'scav', 'shotgun', 'gunman', 'rusher'])], tough = 1 + Math.min(.9, g.day * .03);
      const m = new NPC('raider', x, w.terrainTop(Math.floor(x), Math.floor(z)), z, { weapon: pickOf(role.weapons), variant: wardrobeRow(['raider']), hp: role.hp * tough * (.9 + rand() * .2), name: pickOf(RAIDER_NAMES), title: 'Raider biker' });
      m.gang = gang; m.bounty = 0; m.homeX = x; m.homeZ = z; m.raider = role; m.maxHp = m.hp; m.flank = rand() * 6.283;
      m.grenades = 0; m.hunting = false; m.crew = 3; m.den = null; m.dx = 0; m.dz = 1;
      this.list.push(m);
      return m;
    }
    if (kind === 'courier') {
      // A settlement's own rider, in its own colours, armed for the road.
      const c = g.layout.camps[gang];
      const m = new NPC('wanderer', x, w.terrainTop(Math.floor(x), Math.floor(z)), z, { weapon: pickOf(['smg', 'shotgun', 'rifle', 'pistol']), kid: false, variant: wardrobeRow(c ? c.wardrobe : ['medium']), hp: 320, name: randomName(), title: `${c ? c.name : ''} courier` });
      m.dest = -1; m.squad = { members: [m] }; m.flank = rand() * 6.283; m.fromCamp = gang; m.courier = true;
      this.list.push(m);
      return m;
    }
    const m = new NPC('wanderer', x, w.terrainTop(Math.floor(x), Math.floor(z)), z, { weapon: pickOf(['pistol', 'shotgun', 'pistol', 'smg']), kid: false, variant: wardrobeRow(['civ', 'scrap', 'civ']), hp: 200, title: 'Rider' });
    m.dest = -1; m.squad = { members: [m] }; m.flank = rand() * 6.283; m.fromCamp = -1;
    this.list.push(m);
    return m;
  }

  // A building near (x, z) a crew can hole up in: one still standing, not a camp's, with enough clear floor on its ground floor for them
  // all (room to stand, something underfoot, nothing over their heads for three blocks). The nearest that will do, or nothing.
  hideout(x, z, size) {
    const g = this.g, L = g.layout, W = g.world, seen = new Set();
    let best = null, bd = 1e9;
    for (let dz = -40; dz <= 40; dz += 3) for (let dx = -40; dx <= 40; dx += 3) {
      const px = x + dx, pz = z + dz;
      if (px < 0 || pz < 0 || px >= WX || pz >= WZ) continue;
      const lot = L.lot[pz * WX + px];
      if (!lot || seen.has(lot)) continue;
      seen.add(lot);
      const b = L.buildings[lot - 1];
      if (!b || b.gone || b.x1 - b.x0 < 4 || b.z1 - b.z0 < 4 || g.horde.inCamp((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 30)) continue;
      const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z);
      if (d >= bd) continue;
      const y = STREET_Y + (b.lift || 0), cells = [];
      if (b.x1 - b.x0 > 64 || b.z1 - b.z0 > 64 || !W.isLoaded(b.x0, y, b.z0) || !W.isLoaded(b.x1, y, b.z1)) continue;
      // Only somewhere with a way in: a doorway (or a broken-out window, or a hole) at street level that opens onto the street, and the
      // floor inside that can be walked to from it. A silo, a sealed tank or a bricked-up shell is no hideout.
      const mine = (cx, cz) => cx >= 0 && cz >= 0 && cx < WX && cz < WZ && L.lot[cz * WX + cx] === lot;
      const open = (cx, cz) => !W.get(cx, y, cz) && !W.get(cx, y + 1, cz);
      const reach = new Set(), q = [];
      for (let cz = b.z0; cz <= b.z1; cz++) for (let cx = b.x0; cx <= b.x1; cx++) {
        if (!mine(cx, cz) || !open(cx, cz)) continue;
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ex, ez]) => !mine(cx + ex, cz + ez) && open(cx + ex, cz + ez) && W.solid(cx + ex, y - 1, cz + ez));
        if (edge) { reach.add(cx + cz * WX); q.push(cx, cz); }
      }
      while (q.length) {
        const cz = q.pop(), cx = q.pop();
        if (!W.get(cx, y + 2, cz) && W.solid(cx, y - 1, cz) && cells.length < 60) cells.push([cx, y, cz]);
        for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + ex, nz = cz + ez, k = nx + nz * WX;
          if (reach.has(k) || !mine(nx, nz) || !open(nx, nz) || !W.solid(nx, y - 1, nz)) continue;
          reach.add(k); q.push(nx, nz);
        }
      }
      // Not stood in the doorway itself: the ones further in, if there are enough.
      if (cells.length > size * 3) cells.splice(0, Math.floor(cells.length / 3));
      if (cells.length < Math.max(3, size)) continue;
      bd = d;
      best = { cells, cx: (b.x0 + b.x1 + 1) / 2, cz: (b.z0 + b.z1 + 1) / 2, box: { x0: b.x0 + 1, x1: b.x1, z0: b.z0 + 1, z1: b.z1 } };
    }
    return best;
  }

  updateRaider(n, dt, dp) {
    const g = this.g, w = g.world, P = g.player, H = g.horde, role = n.raider;
    n.cd -= dt; n.moveT -= dt; n.barkT -= dt;
    const reach = role.reach || 62;
    if (dp < Math.max(reach, role.sees) + 4 && P.alive && (n.losT = (n.losT || 0) - dt) <= 0) {
      n.losT = .4 + rand() * .3;
      n.canSee = w.los(n.x, n.y + 2.3, n.z, P.x, P.y + 1.8, P.z);
      if (n.canSee && dp < role.sees * (P.crouch ? .7 : 1) && !n.aggro && !n.calm && !g.photoMode) this.raiderAlert(n);
    }
    if (n.aggro && (dp > 130 || !P.alive)) n.aggro = false;
    // How close are the dead? Nothing else matters as much, whatever they think of you.
    if ((n.zT = (n.zT || 0) - dt) <= 0) {
      n.zT = .25 + rand() * .2;
      let bd = 24 * 24, bi = -1;
      H.forRadius(n.x, n.z, 24, (i) => {
        const dx = H.px[i] - n.x, dz = H.pz[i] - n.z, d = dx * dx + dz * dz;
        if (d < bd && Math.abs(H.py[i] - n.y) < 4) { bd = d; bi = i; }
      });
      n.zd = 99;
      if (bi >= 0 && w.los(n.x, n.y + 2.3, n.z, H.px[bi], H.py[bi] + 1.7, H.pz[bi])) { n.zd = Math.sqrt(bd); n.zx = H.px[bi]; n.zz = H.pz[bi]; }
    }
    const pressed = n.zd < (n.provoked ? 3.5 : 9), busy = n.zd < (n.provoked ? 7 : 24);
    n.busy = busy;
    // Some of them only signed up for the easy part.
    if (role.breaks && !n.broken && n.hp < n.maxHp * .4) { n.broken = true; g.ui.floatSay(n, pickOf(RAIDER_BREAK), 2.2); }
    const melee = !n.armed;
    let vx = 0, vz = 0;
    if (n.broken) {
      const ux = (n.x - P.x) / (dp || 1), uz = (n.z - P.z) / (dp || 1);
      vx = ux * role.speed * 1.3; vz = uz * role.speed * 1.3;
      n.yaw = Math.atan2(ux, uz);
    } else if (n.aggro) {
      const ux = (P.x - n.x) / (dp || 1), uz = (P.z - n.z) / (dp || 1);
      const want = melee ? 1.8 : role.hold + (n.tick * 3) % 6;
      // Nobody who has lived this long stands still to be shot. They side-step in short bursts one way and the other, and when they
      // can see you have your sights on them they jink harder.
      const f = P.forward(), sighted = n.canSee && dp < 90 && -(ux * f[0] + uz * f[2]) / (Math.hypot(f[0], f[2]) || 1) > .975;
      if ((n.strafeT = (n.strafeT ?? 0) - dt) <= 0) { n.strafeT = (sighted ? .45 : .8) + rand() * (sighted ? .6 : 1.2); n.strafeDir = rand() < .5 ? -1 : 1; }
      const jink = melee ? 0 : (sighted ? .95 : .55) * role.speed * (n.strafeDir || 1);
      if (busy) {
        // Guns give ground and keep firing. Blades go and deal with it.
        const zx = (n.zx - n.x) / (n.zd || 1), zz = (n.zz - n.z) / (n.zd || 1);
        const go = melee ? (n.zd > 1.8 ? role.speed : 0) : pressed ? -role.speed * .9 : 0;
        vx = zx * go; vz = zz * go;
        if (n.aim <= 0) n.yaw = Math.atan2(zx, zz);
      } else if (dp > want + 2) {
        // In sight they fan out around you. Out of it they know the streets as well as the dead do.
        const route = n.canSee ? null : H.flowAt(n.x, n.z);
        const side = n.canSee && dp > 8 ? Math.sin(n.flank) * .55 : 0;
        const hx = route ? route[0] : ux - uz * side, hz = route ? route[1] : uz + ux * side, m = Math.hypot(hx, hz) || 1;
        vx = hx / m * role.speed * 1.25; vz = hz / m * role.speed * 1.25;
        if (sighted && !route) { vx += -uz * jink * .7; vz += ux * jink * .7; }
      } else if (dp < want - 5 && !melee) { vx = -ux * role.speed * .8 - uz * jink * .6; vz = -uz * role.speed * .8 + ux * jink * .6; }
      else { vx = -uz * jink; vz = ux * jink; }
      if (!busy) n.yaw = Math.atan2(ux, uz);
      if (!busy && n.grenades > 0 && n.canSee && dp > 11 && dp < 34 && (n.nadeT = (n.nadeT ?? 4 + rand() * 6) - dt) <= 0) this.throwGrenade(n, dp);
      if (n.cd <= 0) {
        // You only get their attention when the dead leave them a moment for it. Mostly they don't.
        const dealt = (pressed || (busy && rand() < (n.provoked ? .25 : .5))) && this.selfDefence(n, dp, false);
        if (dealt) n.cd = melee ? .9 + rand() * .5 : n.gun.rate * (n.gun.rate < .4 ? 2.2 + rand() : 1.6 + rand());
        else if (pressed) n.cd = .2;
        else if (melee) {
          n.cd = .9 + rand() * .5;
          if (dp < 2.8) {
            P.damage((14 + rand() * 8) * this.raiderHits(), n.x, n.z, 'shot');
            g.audio.simple('swing', n.x, n.y, n.z);
            n.aim = .4;
          }
        } else if (n.canSee && dp < Math.min(reach, (RAIDER_GUN[n.weaponName] || RAIDER_GUN.pistol).range) && this.clearShot(n, P.x, P.y + 1.6, P.z)) {
          n.cd = n.gun.rate * (n.gun.rate < .4 ? 2.6 + rand() * 1.2 : 1.6 + rand());
          this.raiderShoot(n, dp);
          g.horde.noise(n.x, n.z, 24, .4);
        } else n.cd = .3;
      }
    } else {
      if (n.moveT <= 0) {
        n.moveT = 3 + rand() * 7;
        if (rand() < .3) { const a = Math.round(rand() * 4) * Math.PI * .5; n.dx = Math.sin(a); n.dz = Math.cos(a); }
        // Holed up, they keep to their building and mostly keep still. A bounty's gang keeps to its patch, and nobody here goes near a
        // wall full of rifles.
        const D = n.den;
        if (D && rand() < .6) { n.dx = 0; n.dz = 0; }
        const away = D ? n.x < D.x0 || n.x > D.x1 || n.z < D.z0 || n.z > D.z1 : n.bounty ? Math.hypot(n.x - n.homeX, n.z - n.homeZ) > 26 : H.inCamp(n.x, n.z, 150);
        if (away) { const m = Math.hypot(n.homeX - n.x, n.homeZ - n.z) || 1; n.dx = (n.homeX - n.x) / m; n.dz = (n.homeZ - n.z) / m; }
        else if (n.hunting && !D) { const route = H.flowAt(n.x, n.z); if (route) { n.dx = route[0]; n.dz = route[1]; } }
      }
      const pace = n.den ? .35 : n.hunting ? 1 : .75;
      vx = n.dx * role.speed * pace; vz = n.dz * role.speed * pace;
      if (pressed) {
        const zx = (n.zx - n.x) / (n.zd || 1), zz = (n.zz - n.z) / (n.zd || 1);
        const go = melee ? (n.zd > 1.8 ? role.speed : 0) : -role.speed * .9;
        vx = zx * go; vz = zz * go;
      }
      if (n.barkT <= 0 && dp < 30) { n.barkT = 14 + rand() * 20; g.ui.floatSay(n, pickOf(RAIDER_IDLE)); }
      // They shoot what comes at them, like anyone would.
      if (n.cd <= 0) { n.cd = n.gun && n.gun.rate ? n.gun.rate * (1.4 + rand()) : 1; this.selfDefence(n, dp, false); }
    }
    this.walkStep(n, vx, vz, dt, dp);
    n.state = n.aim > 0 || (n.aggro && !melee && dp < 40) ? 3 : (vx || vz) ? .7 : 0;
    n.aim = Math.max(0, n.aim - dt);
  }

  // Nobody out here is a soldier. They hit softer than they used to, though they do get harder to shrug off as the weeks go on.
  raiderHits() { return .88 * (1 + Math.min(.5, this.g.day * .02)); }

  // One raider round at you. Whether it lands is settled first, by the gun, how far, and what you are doing (running, keeping low),
  // and then the shot is drawn to match: at you if it hit, past you if it did not. A big crew gets in its own way a little.
  raiderShoot(n, dp) {
    const P = this.g.player, gun = RAIDER_GUN[n.weaponName] || RAIDER_GUN.pistol;
    const far = Math.min(1, dp / gun.range);
    const p = gun.acc * (1 - Math.pow(far, 1.5) * .8) * (P.sprinting ? .7 : 1) * (P.crouch ? .8 : 1) * Math.max(.6, Math.min(1, Math.sqrt(4.5 / (n.crew || 1))));
    const hit = rand() < p;
    let tx = P.x, ty = P.y + 1.5, tz = P.z;
    if (!hit) { const a = rand() * 6.283, r = .9 + rand() * 1.8; tx += Math.cos(a) * r; tz += Math.sin(a) * r; ty += (rand() - .3) * 1.6; }
    this.fire(n, tx, ty, tz, n.gun, true);
    if (hit) P.damage(gun.dmg * (gun.fall ? Math.max(.35, 1 - dp / gun.fall) : 1) * this.raiderHits(), n.x, n.z, 'shot');
  }

  // A lob at a spot: into a knot of defenders, or through a doorway.
  throwAt(n, x, y, z) {
    const g = this.g, P = g.player, d = Math.max(4, Math.hypot(x - n.x, z - n.z));
    n.grenades--;
    n.nadeT = 6 + rand() * 8;
    n.aim = .6;
    n.yaw = Math.atan2(x - n.x, z - n.z);
    const T = d / 15;
    P.projectiles.push({ kind: 'grenade', hostile: true, x: n.x + Math.sin(n.yaw) * .8, y: n.y + 2.4, z: n.z + Math.cos(n.yaw) * .8, vx: (x - n.x) / T, vy: (y + .5 - n.y - 2.4) / T + 11 * T, vz: (z - n.z) / T, t: 0, fuse: Math.max(1.6, T + .9), radius: 3.6, strength: 11, dmg: 150, sticky: false, stuck: false, beep: 0 });
    g.audio.simple('swing', n.x, n.y, n.z);
    if (rand() < .6) g.ui.floatSay(n, pickOf(['Fire in the hole!', 'Grenade!', 'Get some!']), 1.6);
  }

  // One of a crew inside the wall is sent to blow a building: a stall, a house, a workshop, whatever is near them.
  raidCharge(c) {
    const crew = this.list.filter((m) => m.raidCamp === c.id && !m.dead && !m.raidOut && !m.charge && !m.onPlayer && this.g.horde.campAt(m.x, m.z, -1));
    if (!crew.length) return;
    const n = crew[Math.floor(rand() * crew.length)];
    let best = null, bd = 1e9;
    for (const p of c.pois) {
      if (p.bar || (p.kind !== 'shop' && p.kind !== 'sleep' && p.kind !== 'work' && p.kind !== 'browse')) continue;
      const d = Math.hypot(p.x - n.x, p.z - n.z) * (.6 + rand() * .8);
      if (d > 8 && d < 40 && d < bd) { bd = d; best = p; }
    }
    if (best) { n.charge = { x: best.x, z: best.z, set: 0 }; n.path = null; n.pathT = 0; }
  }

  // A lob that lands about where you are standing now, not where you are going.
  throwGrenade(n, dp) {
    const g = this.g, P = g.player;
    n.grenades--;
    n.nadeT = 5 + rand() * 6;
    n.aim = .6;
    const T = dp / 15, ax = (P.x - n.x) / T, az = (P.z - n.z) / T;
    P.projectiles.push({ kind: 'grenade', hostile: true, x: n.x + Math.sin(n.yaw) * .8, y: n.y + 2.4, z: n.z + Math.cos(n.yaw) * .8, vx: ax, vy: (P.y + .5 - n.y - 2.4) / T + 11 * T, vz: az, t: 0, fuse: Math.max(1.6, T + .9), radius: 3.2, strength: 9, dmg: 150, sticky: false, stuck: false, beep: 0 });
    g.audio.simple('swing', n.x, n.y, n.z);
    if (rand() < .6) g.ui.floatSay(n, pickOf(['Fire in the hole!', 'Catch!', 'Grenade!']), 1.6);
  }

  raiderAlert(n) {
    const g = this.g;
    n.aggro = true;
    g.ui.floatSay(n, pickOf(n.raider.say), 2.6);
    for (const m of this.list) {
      if (m.kind !== 'raider' || m.dead || m.gang !== n.gang || (m.aggro && !m.calm)) continue;
      m.aggro = true; m.calm = false;
      // A beat to react: nobody has their finger on the trigger the moment someone yells.
      m.cd = Math.max(m.cd, .5 + rand() * 1.1);
    }
    n.cd = Math.max(n.cd, .5 + rand() * .6);
  }

  // The common way anyone on foot gets around the open street.
  walkStep(n, vx, vz, dt, dp) {
    const w = this.g.world;
    if (vx || vz) {
      const nx = n.x + vx * dt, nz = n.z + vz * dt;
      const fy = Math.floor(n.y + .05);
      const cx = Math.floor(nx + Math.sign(vx) * .4), cz = Math.floor(nz + Math.sign(vz) * .4);
      const lot = this.g.layout.lot;
      const indoors = n.dest >= 0 && n.kind === 'wanderer' && cx >= 0 && cz >= 0 && cx < WX && cz < WZ && lot[cz * WX + cx] && !lot[Math.floor(n.z) * WX + Math.floor(n.x)];
      if (indoors || w.solid(cx, fy + 1, cz) || w.solid(cx, fy + 2, cz) || !w.walk[(cx >> 1) + (cz >> 1) * w.walkW]) {
        const a = rand() * 6.283;
        n.dx = Math.sin(a); n.dz = Math.cos(a);
        n.moveT = 1 + rand() * 2;
      } else {
        n.x = nx; n.z = nz;
        if (w.solid(cx, fy, cz)) n.y = fy + 1;
        n.phase += Math.hypot(vx, vz) * dt * 2.1;
        if (n.aim <= 0 && !n.aggro) n.yaw = Math.atan2(vx, vz);
      }
    }
    if (dp < 90) {
      const gy = w.groundBelow(n.x, n.y + .6, n.z, 5);
      n.y += Math.sign(gy - n.y) * Math.min(Math.abs(gy - n.y), dt * 12);
    } else n.y = w.terrainTop(n.x, n.z);
  }

  updateGates(c, st, dt) {
    const g = this.g, P = g.player, W = g.world, H = g.horde;
    const sim = g.campSim, S = sim.state[c.id];
    let openGates = 0;
    for (const gate of st.gates) {
      const d = gate.def;
      // Which way is out, and where the door is: the line between its two rows, and how far along it.
      const ox = d.side === 'W' ? -1 : d.side === 'E' ? 1 : 0, oz = d.side === 'N' ? -1 : d.side === 'S' ? 1 : 0;
      const midX = d.horiz ? 0 : d.x0 + 1, midZ = d.horiz ? d.z0 + 1 : 0;
      const outOf = (x, z) => (d.horiz ? (z - midZ) * oz : (x - midX) * ox);
      const along = (x, z) => (d.horiz ? x : z) - d.tc - .5;
      if (gate.broken) {
        // Hanging off its hinges, or no one left to work it. Chunks regenerate with doors shut, so keep checking.
        if (gate.ruinOpen && gate.open >= 1 && W.get(d.cx, d.y0, d.cz) !== 0) gate.open = 0;
        if (gate.ruinOpen && gate.open < 1) { gate.target = 1; } else { if (gate.ruinOpen) openGates++; continue; }
      } else {
        // In co-op, whichever player is nearest this gate, by their own papers and bail.
        const Q = g.coop ? g.coop.nearestPlayer(d.cx, d.cz) : P;
        const dist = Math.hypot(Q.x - d.cx, Q.z - d.cz);
        // It is slow to wind up, so the watch starts on it well before you get there.
        const near = dist < 24 && Math.abs(Q.y - STREET_Y) < 5;
        // Anyone caught inside gets shown the way out. Nobody gets shown the way in without papers.
        const insideNow = Q.x > c.x0 && Q.x < c.x1 && Q.z > c.z0 && Q.z < c.z1;
        // Owe them bail and the gate stays shut to you until it is paid. Someone already inside is still let out.
        g.player = Q;
        let owes, lets;
        try { owes = this.owesBail(c.id); lets = insideNow || !!g.photoMode || (this.admitted(c.id) && !owes); } finally { g.player = P; }
        if (near && !lets && dist < 9 && Q === P && g.time - (this.gateSaid || -99) > 18) {
          this.gateSaid = g.time;
          const watch = st.npcs.find((n) => n.kind === 'sentry');
          if (owes) {
            g.ui.floatSay(watch, pickOf(['Not you. Not till you pay what you owe.', 'Settle your bail with a patrol, then we talk.', "Gate's shut to you. You know why."]), 3);
            if (this.banned(c.id)) g.ui.floatSay(watch, pickOf(['Not you. Not ever.', 'Walk away before we put you down.', "You know what you did. That gate is never opening for you."]), 3);
            else g.ui.toast(`${c.name} will not open to you until your bail is paid: ${this.bailFor(c.id).toLocaleString('en-US')} spades, to one of its patrols.`);
          } else {
            g.ui.floatSay(watch, pickOf(['Citizens only.', "Not without papers. Talk to one of the patrols.", "Gate stays shut. You know the rules.", "You got papers? Then keep walking."]), 3);
            const said = this.citSaid || (this.citSaid = {});
            if (g.time - (said[c.id] ?? -1e9) > 120) { said[c.id] = g.time; g.ui.banner('Citizens only', `${c.name} only opens to citizens. Its patrols sell papers: ${this.citizenFee(c.id).toLocaleString('en-US')} spades.`); }
          }
        }
        if (gate.admitT > 0) gate.admitT -= dt;
        // The dead coming in through it. If it is you they are chasing, the gate waits for you; the moment you are in, it is shut on them.
        // A crowd at the wall either side of it counts as much as one walking straight at it. The watch keeps looking once it is shut,
        // too: nobody opens it again while the dead are still standing outside, only once the ground in front has been clear a while.
        // Shut, it looks a little further out, so the ones milling at the edge do not swing it open and shut again.
        const watching = gate.open > 0 || gate.target > 0 || gate.shutT > 0;
        gate.scanT = (gate.scanT || 0) - dt;
        if (!watching) gate.coming = 0;
        else if (gate.open > 0 || gate.scanT <= 0) {
          gate.scanT = .25;
          const wide = gate.shutT > 0 ? 1.35 : 1;
          let coming = 0;
          H.forRadius(d.cx, d.cz, 20 * wide, (i) => {
            const o = outOf(H.px[i], H.pz[i]), idle = H.state[i] === 0;   // 0: wandering, not after anyone
            if (o > -6 && o < (idle ? 8 : 15) * wide && Math.abs(along(H.px[i], H.pz[i])) < (idle ? 9 : 17) * wide && Math.abs(H.py[i] - STREET_Y) < 3) coming++;
          });
          gate.coming = coming;
        }
        // Once it is shut on them it stays shut until they have been gone a few seconds, rather than swinging open the moment the
        // nearest one steps back.
        if (gate.coming) gate.shutT = 4;
        else if (gate.shutT > 0) gate.shutT -= dt;
        // Locked is locked: it does not open for anyone, you included, until the ground in front has been clear for a while.
        const shut = gate.shutT > 0;
        const sideName = { N: 'North', S: 'South', E: 'East', W: 'West' }[d.side];
        const nearCamp = Math.hypot(P.x - (c.x0 + c.x1) / 2, P.z - (c.z0 + c.z1) / 2) < Math.max(c.x1 - c.x0, c.z1 - c.z0) * .5 + 90;
        if (shut && (gate.open > 0 || dist < 40) && !gate.shutSaid) {
          gate.shutSaid = true;
          if (nearCamp) g.ui.gateNote(`${sideName} gate temporarily locked`, false, gate);
          if (gate.open > 0) {
          const watch = st.npcs.find((n) => n.kind === 'sentry' && !n.dead && Math.hypot(n.x - d.cx, n.z - d.cz) < 20);
          if (watch) this.bark(watch, pickOf(['Shut it! Shut the gate!', 'They are coming through, close it!', 'Gate! Get that gate shut!', 'Close it up, now!']), 60);
          }
        }
        // Walked well away while it was locked: the note goes, and comes back if you return before it opens.
        if (gate.shutSaid && !nearCamp && g.ui.gateNoteOwner === gate) g.ui.clearGateNote(gate);
        else if (gate.shutSaid && nearCamp && dist < 40 && g.ui.gateNoteOwner !== gate && !g.ui.gateNoteOwner) g.ui.gateNote(`${sideName} gate temporarily locked`, false, gate);
        if (!(gate.shutT > 0) && gate.shutSaid) {
          gate.shutSaid = false;
          if (nearCamp && !S.locked) g.ui.gateNote(`${sideName} gate unlocked`, true);
          else g.ui.clearGateNote(gate);
        }
        // Screenshot mode: every gate opens to you as you come up to it, locked or not.
        let want = gate.evac ? 1 : g.photoMode && near ? 1 : S.locked || shut ? 0 : gate.admitT > 0 ? 1 : near && lets ? 1 : (dist > 30 || !lets ? 0 : gate.target);
        // Shutting is instant. Opening waits until it is wanted for a moment, and never straight after it shut, so it does not crack
        // open a column and slam again every time the reasons flicker.
        if (want === 1 && gate.target !== 1 && !gate.evac) {
          gate.openWant = (gate.openWant || 0) + dt;
          if (gate.openWant < .4 || g.time - (gate.closedAt ?? -99) < 1.2) want = gate.target;
        } else if (want !== 1) gate.openWant = 0;
        if (want === 0 && gate.target === 1) gate.closedAt = g.time;
        gate.target = want;
      }
      if (gate.open > 0) openGates++;
      // Bodies in the doorway hold it up for a moment. Then the crew puts their weight into it and it goes shut anyway.
      if (gate.target === 0 && gate.open > 0) {
        let jam = 0;
        H.forRadius(d.cx, d.cz, 8, (i) => { if (Math.abs(outOf(H.px[i], H.pz[i])) < 1.5 && Math.abs(along(H.px[i], H.pz[i])) < 6) jam++; });
        gate.jamT = jam ? (gate.jamT || 0) + dt : 0;
        if (jam && gate.jamT < 1.2) continue;
      }
      if (gate.lingerT > g.time) g.renderer.movers.push(this.gateBox(d, d.y1 - d.y0 + 1));
      // Standing open, up in the gatehouse: shaded as it was down in the gateway, so it looks the same block it was all the way up.
      if (gate.open === 1 && !gate.broken && Math.hypot(P.x - d.cx, P.z - d.cz) < 160) {
        const b = this.gateBox(d, 0), hgt = d.y1 - d.y0 + 1;
        g.renderer.movers.push([b[0], b[1] + hgt, b[2], d.mat, b[4], b[5] + hgt, b[6], 0, hgt]);
      }
      if (gate.open === gate.target) continue;
      const before = gate.open;
      // Heavy: a couple of seconds to drag open, a little less to haul shut, grinding the whole way.
      // Heard only at the gate you are at: from anywhere further off there is no telling which one it was, so there is nothing.
      const atThis = Math.hypot(P.x - d.cx, P.z - d.cz) < 40;
      if (atThis && before === 0 && gate.target === 1 && !gate.broken && g.audio.ctx) {
        g.campAudio.emit('gate', 'gate_whistle', { x: d.cx, y: STREET_Y, z: d.cz }, 2, 2);
      }
      if (atThis && (before === 0 || before === 1)) g.audio.gateRumble(d.cx, STREET_Y + 2, d.cz, gate.target > before ? 8.4 : 1.1);
      // The same with the dead on the way: it is as heavy as it is. The watch knows that, which is why they shut it early.
      // Wound up slowly on the winches; let go, it drops under its own weight, faster and faster until it hits the ground.
      if (gate.target > gate.open) { gate.fallV = 0; gate.open += dt * .12; }
      else { gate.fallV = Math.min(30, (gate.fallV || 0) + 24 * dt); gate.open -= gate.fallV * dt / (d.y1 - d.y0 + 1); }
      if (gate.target === 1 && gate.open > 1) gate.open = 1;
      if (gate.target === 0 && gate.open < 0) gate.open = 0;
      // The door rises into the gatehouse over it, a row at a time from the bottom, and comes down the same way: open is how many rows of
      // it have gone up. Anyone stood in the opening when it is coming down past head height is pushed out of its way.
      const half = 5, hgt = d.y1 - d.y0 + 1;
      const wasCols = Math.ceil(before * hgt) < 2 ? 0 : 99, cols = Math.ceil(gate.open * hgt) < 2 ? 0 : 99;
      // In the world the door is shut all the time it moves (a moving copy of it), and only up in the gatehouse once it is all the way
      // open; the chunk shader draws it where it really is.
      const wasRows = before >= 1 ? hgt : 0, rows = gate.open >= 1 ? hgt : 0;
      // The two at the winches work it as long as it is moving.
      for (const n of st.guards) if (n.post && n.post.winch && n.post.winch.side === d.side && n.post.winch.tc === d.tc && !n.dead) n.crankT = g.time + .4;
      const moving = gate.open > 0 && gate.open < 1;
      // Where it has been knocked through, as it stood: the holes are in the door, and they go up and down with it.
      if (!gate.holes) gate.holes = new Set();
      if (before === 0 || before === 1) {
        for (let t = -half; t <= half; t++) for (let row = 0; row < 2; row++) for (let k = 0; k < hgt; k++) {
          const x = d.horiz ? d.tc + t : d.x0 + row, z = d.horiz ? d.z0 + row : d.tc + t;
          if (W.get(x, d.y0 + wasRows + k, z) !== d.mat) gate.holes.add(`${t},${row},${k}`);
        }
      }
      if (wasRows !== rows || before === 0 || before === 1 || !moving) {
        // Anyone standing where the door is about to be gets shoved out of its way, back the side they were on. Nobody ends up inside it,
        // or stood on top of it. With no room to be shoved into, they are crushed.
        if (cols < wasCols) H.forRadius(d.cx, d.cz, 8, (i) => {
          const o = outOf(H.px[i], H.pz[i]), t = Math.floor(along(H.px[i], H.pz[i]) + .5);
          if (Math.abs(o) >= 1.4 || Math.abs(t) > half || Math.abs(t) < cols || Math.abs(H.py[i] - STREET_Y) > 2) return;
          const s = o > -.2 ? 1.75 : -1.75, k = s - o;
          const nx = H.px[i] + (d.horiz ? 0 : ox * k), nz = H.pz[i] + (d.horiz ? oz * k : 0);
          if (W.solid(Math.floor(nx), STREET_Y, Math.floor(nz)) || W.solid(Math.floor(nx), STREET_Y + 1, Math.floor(nz))) H.damage(i, 999, false, H.px[i], STREET_Y + 1, H.pz[i], false);
          else { H.px[i] = nx; H.pz[i] = nz; H.py[i] = STREET_Y; H.vx[i] = 0; H.vz[i] = 0; }
        });
        // The bodies lying in the doorway get dragged clear the same way, back the side they fell on.
        if (cols < wasCols) {
          const cs = H.corpses;
          for (let k = 0; k < H.corpseCount; k++) {
            const o8 = k * 8, cx = cs[o8], cz = cs[o8 + 2];
            if (Math.abs(cx - d.cx) > 8 || Math.abs(cz - d.cz) > 8 || Math.abs(cs[o8 + 1] - STREET_Y) > 2) continue;
            const o = outOf(cx, cz), t = Math.floor(along(cx, cz) + .5);
            if (Math.abs(o) >= 1.6 || Math.abs(t) > half || Math.abs(t) < cols) continue;
            const kk = (o > -.2 ? 2.1 : -2.1) - o;
            if (d.horiz) cs[o8 + 2] += oz * kk; else cs[o8] += ox * kk;
            cs[o8 + 1] = STREET_Y;
          }
        }
        // The door itself goes up: as it rises out of the opening its top comes up out of the wall above it, and over the top. Whatever
        // it passes through up there is remembered the first time, and put back as it comes down again.
        if (!gate.above) {
          gate.above = new Map();
          for (let t = -half; t <= half; t++) for (let row = 0; row < 2; row++) for (let y = d.y1 + 1; y <= d.y1 + hgt; y++) {
            const x = d.horiz ? d.tc + t : d.x0 + row, z = d.horiz ? d.z0 + row : d.tc + t;
            gate.above.set(`${t},${row},${y}`, W.get(x, y, z));
          }
        }
        for (let t = -half; t <= half; t++) {
          for (let row = 0; row < 2; row++) for (let y = d.y0; y <= d.y1 + hgt; y++) {
            const x = d.horiz ? d.tc + t : d.x0 + row;
            const z = d.horiz ? d.z0 + row : d.tc + t;
            const door = y >= d.y0 + rows && y <= d.y1 + rows, hole = door && gate.holes.has(`${t},${row},${y - d.y0 - rows}`);
            const id = door ? (hole ? 0 : moving ? MOVING[d.mat] || d.mat : d.mat) : y <= d.y1 ? 0 : gate.above.get(`${t},${row},${y}`) || 0;
            if (W.get(x, y, z) !== id) W.set(x, y, z, id, false);
          }
        }
        if (atThis && (gate.open === 0 || gate.open === 1)) g.audio.simple('gate', d.cx, STREET_Y + 2, d.cz);
      }
      // On the move its blocks sit a whole row at a time; the chunk shader lifts them the rest of the way, so it slides.
      if (moving) g.renderer.movers.push(this.gateBox(d, gate.open * hgt));
      // Just opened: the shut copy is still on screen until its chunk has been built again, so it is still slid up for a moment.
      else if (gate.open === 1 && before < 1) { gate.lingerT = g.time + .4; g.renderer.movers.push(this.gateBox(d, hgt)); }
    }
    S.openGates = openGates;
  }

  // The wall's guns: every quarter second, everyone with a clear shot takes it.
  defendCamp(c, st, step) {
    const g = this.g, H = g.horde, W = g.world;
    const reach = 150;
    const sim = g.campSim, S = sim.state[c.id];
    const threats = this.threats || (this.threats = []);
    const insiders = this.insiders || (this.insiders = []);
    threats.length = 0;
    insiders.length = 0;
    const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    const hx = (c.x1 - c.x0) / 2, hz = (c.z1 - c.z0) / 2;
    const sideHot = st.sideHot || (st.sideHot = { N: { sum: 0, sq: 0, n: 0 }, S: { sum: 0, sq: 0, n: 0 }, E: { sum: 0, sq: 0, n: 0 }, W: { sum: 0, sq: 0, n: 0 } });
    for (const k in sideHot) { sideHot[k].sum = 0; sideHot[k].sq = 0; sideHot[k].n = 0; }
    sim.beginPressureScan(S);
    let atWall = 0;
    H.forRadius(cx, cz, Math.max(hx, hz) + reach * .6, (i) => {
      const ox = Math.abs(H.px[i] - cx) - hx, oz = Math.abs(H.pz[i] - cz) - hz;
      const out = Math.max(ox, oz);
      if (out < 0) insiders.push(i);
      // Idle shamblers are left alone until they wander into the kill zone.
      // One that is off on its own errand, not coming at anybody, is not who anyone is watching in all this.
      if ((out < 34 || (H.state[i] && out < 90)) && !H.lure[i]) threats.push(i);
      if (out >= 0 && out < 45 && H.state[i] && H.siege[i]) atWall++;
      if (out >= 0 && out < 30 && H.state[i]) {
        const q = sideHot[ox > oz ? (H.px[i] < cx ? 'W' : 'E') : (H.pz[i] < cz ? 'N' : 'S')];
        const a = ox > oz ? H.pz[i] : H.px[i];
        q.sum += a; q.sq = (q.sq || 0) + a * a;
        q.n++;
      }
      if (out >= 0 && out < 3.5 && H.state[i] && H.py[i] < STREET_Y + 2 && !this.showcase) sim.addPressure(c, S, H.px[i], H.pz[i], step);
    });
    S.inside = insiders.length;
    // How much of the camp they have got to: the share of its blocks with a real number of them standing in it.
    if (insiders.length) {
      const blocks = this.floodGrid || (this.floodGrid = new Uint16Array(16));
      blocks.fill(0);
      for (const i of insiders) blocks[Math.min(3, Math.floor((H.px[i] - c.x0) / (c.x1 - c.x0) * 4)) + Math.min(3, Math.floor((H.pz[i] - c.z0) / (c.z1 - c.z0) * 4)) * 4]++;
      let full = 0;
      for (const b of blocks) if (b >= 6) full++;
      S.flood = full / 16;
    } else S.flood = 0;
    // Only the ones actually at the wall keep a battle going. A few stuck in a side street a block away do not.
    S.atWall = atWall;
    // Where the trouble actually is: a sample of intruders, and any breach with bodies at it.
    const hot = st.hot || (st.hot = []);
    hot.length = 0;
    const hotStep = Math.max(1, Math.floor(insiders.length / 8));
    for (let k = 0; k < insiders.length; k += hotStep) hot.push({ x: H.px[insiders[k]], z: H.pz[insiders[k]] });
    for (const b of S.breaches) {
      let near = 0;
      H.forRadius(b.x, b.z, 14, () => { near++; });
      if (near) hot.push({ x: b.x, z: b.z });
    }
    // A crew with guns inside the wall is every bit as much trouble.
    const raiders = this.raidHere || (this.raidHere = []);
    raiders.length = 0;
    if (S.raid) {
      for (const r of this.raiders) {
        if (r.dead || r.raidCamp !== c.id) continue;
        raiders.push(r);
        if (hot.length < 24 && H.campAt(r.x, r.z)) hot.push(r);
      }
      // The wall crews come to meet it too.
      for (const r of raiders) {
        const ox = Math.abs(r.x - cx) - hx, oz = Math.abs(r.z - cz) - hz;
        const q = sideHot[ox > oz ? (r.x < cx ? 'W' : 'E') : (r.z < cz ? 'N' : 'S')];
        const a = ox > oz ? r.z : r.x;
        q.sum += a; q.sq = (q.sq || 0) + a * a;
        q.n++;
      }
    }
    if (S.status === 'overrun' || S.status === 'resettling') return;
    sim.endPressureScan(c, S, step);
    if (threats.length > 3 && !S.drawing) { S.drawing = true; S.quiet = 0; }
    st.repairT = (st.repairT || 0) - step;
    if (st.repairT <= 0) { st.repairT = 1; sim.repairs(c, S, 1); }
    if (threats.length > 25 && (st.alarmT -= step) <= 0) {
      st.alarmT = 25;
      this.bark(st.guards[Math.floor(rand() * st.guards.length)], pickOf(COMMON_BARKS.alarm), 90);
    }
    // Gunfire carries. Sustained shooting slowly pulls in everything nearby.
    if (threats.length > 8 && rand() < .01 && S.real) H.drawToCamp(c, 40, .04);
    // The fall: too few left to hold anything, with the dead already among them.
    // A camp this thin that has the dead inside it is fighting its last fight, whatever evening it was meant to be.
    if (S.real && S.inside > 6 && !S.evac && !S.fatal && S.guards + S.folk < (c.guards.length + c.folk) * .14) sim.lastFight(S);
    if (!threats.length && !raiders.length) { for (const n of st.guards) n.cd = Math.max(0, n.cd - step); return; }
    // The dead inside the wall, crowding the foot of a stretch of walkway. The watch up there moves along, away from them; only a
    // crowd that keeps someone pinned in one place long enough finds the ladder. The gate towers are not reached this way at all:
    // they stand outside the wall, and nobody gets up them but by the stairs from inside.
    if (S.inside > 5) {
      for (const n of st.guards.slice()) {
        if (n.post && n.post.gate) continue;
        let under = 0;
        H.forRadius(n.x, n.z, 3.2, (i) => { if (H.campAt(H.px[i], H.pz[i], -1)) under++; });
        if (under < 5) { n.pinT = Math.max(0, (n.pinT || 0) - step * 2); continue; }
        if (n.beat) {
          // Along the walk, the way away from them.
          const along = n.beat.axis === 'x' ? n.x : n.z;
          let sx = 0;
          H.forRadius(n.x, n.z, 6, (i) => { sx += (n.beat.axis === 'x' ? H.px[i] : H.pz[i]) - along; });
          n.fightTo = Math.max(n.beat.lo, Math.min(n.beat.hi, along - Math.sign(sx || 1) * (10 + rand() * 8)));
          n.reT = 4; n.react = 0; n.fighting = true;
        }
        n.pinT = (n.pinT || 0) + step;
        // How long anyone holds out cornered is their own: some go in seconds, some fight it out for half a minute. Not all at once.
        if (n.pinHold === undefined) { n.pinHold = 6 + rand() * 22; n.pinK = .5 + rand() * 1.2; }
        if (n.pinT > n.pinHold && under >= 8) this.hurt(n, (under - 6) * step * 2 * n.pinK);
      }
    }
    let sounds = 0;
    const dry = S.ammo <= 0;
    for (const n of st.guards) {
      n.cd -= step;
      if (n.cd > 0 || !n.gun || !n.gun.range) continue;
      const gun = n.gun;
      // People with guns shoot back. They come first.
      if (raiders.length && (rand() < .7 || !threats.length)) {
        const r = raiders[Math.floor(rand() * raiders.length)];
        if (!r.dead && (r.x - n.x) ** 2 + (r.z - n.z) ** 2 < Math.min(gun.range * 1.4, WATCH_SIGHT) ** 2 && W.sight(n.x, n.y + 2.3, n.z, r.x, r.y + 1.8, r.z)) {
          if (!this.squareUp(n, r.x, r.z)) { n.cd = .1; continue; }
          n.cd = gun.rate * (1 + rand() * .5);
          S.ammo = Math.max(0, S.ammo - .008);
          this.fire(n, r.x, r.y + 1.8, r.z, gun, sounds < 2 && gun.sound && !!++sounds);
          if (rand() < .24) this.hurt(r, gun.dmg * .3);
          continue;
        }
        if (!threats.length) { n.cd = .2; continue; }
      }
      // A thin line on the wall: everyone leans out and shoots along it, well past their own stretch.
      let best = -1, bd = Math.min(gun.range * 1.8, WATCH_SIGHT) ** 2;
      // Anything inside the wall takes priority over what is still outside it,
      // but a guard with nothing inside in range turns back to the wall.
      for (let k = 0; k < 16; k++) {
        const list = insiders.length && k < 8 ? insiders : threats;
        const i = list[Math.floor(rand() * list.length)];
        const dx = H.px[i] - n.x, dz = H.pz[i] - n.z, d = dx * dx + dz * dz;
        if (d < bd && H.hp[i] > 0) { bd = d; best = i; }
        if (best >= 0 && k >= 7 && insiders.length) break;
      }
      if (best < 0) { n.cd = .1; continue; }
      const tx = H.px[best], ty = H.py[best] + 1.7, tz = H.pz[best];
      // Outward shots start past the parapet, or nobody could hit the foot of their own wall.
      const by = n.baseYaw ?? 0;
      const within = H.campAt(tx, tz);
      // Only what they can see from up there: not through a tree, a house, or the far side of a rise. Looking out from just over the
      // parapet, so the foot of the wall can still be seen.
      const off = within ? 0 : 2.2;
      if (!W.sight(n.x + Math.sin(by) * off, n.y + 2.3, n.z + Math.cos(by) * off, tx, ty, tz)) { n.cd = .2; continue; }
      if (!this.squareUp(n, tx, tz)) { n.cd = .1; continue; }
      n.cd = gun.rate * (.8 + rand() * .4) * (dry ? 3 : 1);
      S.ammo = Math.max(0, S.ammo - .008);
      const playAudio = sounds < 2 && gun.sound;
      if (playAudio) sounds++;
      this.fire(n, tx, ty, tz, gun, playAudio);
      if (rand() < .85 * (1 - sim.desperation(S) * .45)) {
        if (H.damage(best, gun.dmg, false, tx, ty, tz, false)) S.tally++;
        g.particles.blood(tx, ty, tz, 0, .4, 0, 3, 3);
      }
    }
  }

  // Everyone off the wall shoots for themselves, one target at a time.
  selfDefence(n, dp, hostile) {
    const g = this.g, H = g.horde, W = g.world, P = g.player;
    // With the siren going for you, the people defending the place are shooting to kill: further, more often on target, and harder.
    const hunting = n.camp >= 0 && this.hunting(n.camp), hunt = hunting && (n.kind === 'guard' || n.kind === 'sentry');
    // Everyone else is getting to cover first; but anyone with a gun who sees you close by on the way, or from where they are hiding,
    // takes a shot or two at you. Not often, not far, and not well.
    if (hunting && !hunt) {
      if (!(hostile && P.alive && n.armed && dp < 26 && this.clearShot(n, P.x, P.y + 1.6, P.z))) return false;
      if (!this.squareUp(n, P.x, P.z)) { n.cd = Math.min(n.cd, .1); return false; }
      this.fire(n, P.x, P.y + 1.6, P.z, n.gun, true);
      if (rand() < .16) P.damage(6, n.x, n.z, 'shot');
      n.cd = Math.max(n.cd, 1.4 + rand() * 1.6);
      return true;
    }
    if (hostile && P.alive && dp < (hunt ? 60 : 40) && n.armed && this.clearShot(n, P.x, P.y + 1.6, P.z)) {
      if (!this.squareUp(n, P.x, P.z)) { n.cd = Math.min(n.cd, .1); return false; }
      this.fire(n, P.x, P.y + 1.6, P.z, n.gun, true);
      if (rand() < (hunt ? .4 : .22)) P.damage(hunt ? 14 : 7, n.x, n.z, 'shot');
      return true;
    }
    // Out of sight in a manhunt, now and then they put rounds where you were anyway, to keep your head down. Those go into whatever is in
    // the way, and take pieces out of it.
    if (hunt && hostile && P.alive && n.armed && n.gun && n.gun.sound && dp < 100 && rand() < .45) {
      const tx = P.x + (rand() - .5) * 3, ty = P.y + .6 + rand() * 1.6, tz = P.z + (rand() - .5) * 3;
      if (!this.squareUp(n, tx, tz)) { n.cd = Math.min(n.cd, .1); return false; }
      this.fire(n, tx, ty, tz, n.gun, true, true);
      n.cd = Math.max(n.cd, .35 + rand() * .5);
      return true;
    }
    // Raiders would rather shoot a patrol than a corpse, and it is mutual.
    if (n.armed && n.kind === 'raider') {
      let foe = null, fd = Math.min(n.gun.range, 44) ** 2;
      for (const r of this.humans) {
        if (r.dead || (r.kind !== 'roamer' && r.kind !== 'follower' && !(n.raidCamp !== undefined && r.camp === n.raidCamp))) continue;
        const d = (r.x - n.x) ** 2 + (r.z - n.z) ** 2;
        if (d < fd) { fd = d; foe = r; }
      }
      if (foe && this.clearShot(n, foe.x, foe.y + 1.8, foe.z)) {
        if (!this.squareUp(n, foe.x, foe.z)) { n.cd = Math.min(n.cd, .1); return false; }
        this.fire(n, foe.x, foe.y + 1.8, foe.z, n.gun, true);
        if (n.raidCamp !== undefined) { if (rand() < .5) this.hurt(foe, Math.max(.3, n.cd) * RAID_DPS.raider * (.6 + rand() * .8)); }
        else if (rand() < .35) this.hurt(foe, n.gun.dmg * (dp > 60 ? .1 : .5));
        return true;
      }
    }
    // Patrols, and anyone travelling with you, have no time for raiders.
    if (n.armed && n.kind !== 'raider' && this.raiders.length) {
      let foe = null, fd = Math.min(n.gun.range, 44) ** 2;
      for (const r of this.raiders) {
        const d = (r.x - n.x) ** 2 + (r.z - n.z) ** 2;
        if (d < fd && !r.dead) { fd = d; foe = r; }
      }
      if (foe && this.clearShot(n, foe.x, foe.y + 1.8, foe.z)) {
        if (!this.squareUp(n, foe.x, foe.z)) { n.cd = Math.min(n.cd, .1); return false; }
        this.fire(n, foe.x, foe.y + 1.8, foe.z, n.gun, true);
        // Most of the shots fired at a crew inside the wall come from people who bake bread for a living.
        if (foe.raidCamp !== undefined) { if (rand() < .5) this.hurt(foe, Math.max(.4, n.cd) * (n.kind === 'guard' || n.kind === 'sentry' ? RAID_DPS.guard : RAID_DPS.folk) * (.6 + rand() * .8)); }
        else if (rand() < .4) this.hurt(foe, n.gun.dmg * (dp > 60 ? .1 : .5));
        return true;
      }
    }
    if (!n.armed) {
      // Bats and blades only work up close.
      if (!n.gun) return false;
      let swung = false;
      H.forRadius(n.x, n.z, 2.6, (i) => {
        if (n.swung) return;
        n.swung = true;
        swung = true;
        H.hitBy = n;
        H.damage(i, n.evacuee ? 100 : 70, false, H.px[i], H.py[i] + 1.5, H.pz[i], false);
        H.hitBy = null;
        g.particles.blood(H.px[i], H.py[i] + 1.5, H.pz[i], 0, .4, 0, 5, 3);
        n.yaw = Math.atan2(H.px[i] - n.x, H.pz[i] - n.z);
        n.aim = .4;
        n.swingAt = g.time;
        n.busyT = 3;
      });
      n.swung = false;
      return swung;
    }
    const range = Math.min(n.gun.range, 44);
    let best = -1, bd = range * range;
    H.forRadius(n.x, n.z, range, (i) => {
      const dx = H.px[i] - n.x, dz = H.pz[i] - n.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return false;
    const hx = H.px[best], hy = H.py[best] + 1.7, hz = H.pz[best];
    if (!this.clearShot(n, hx, hy, hz)) return false;
    if (!this.squareUp(n, hx, hz)) { n.cd = Math.min(n.cd, .1); return false; }
    this.fire(n, hx, hy, hz, n.gun, true);
    // Cooks and carpenters with rifles: enough to slow a breach, not to stop one on their own.
    // Anyone running for their life is past saving anything but themselves, and every one of those shots is meant.
    if (rand() < (n.evacuee ? .6 : n.camp >= 0 && n.kind !== 'follower' ? .45 * (1 - g.campSim.desperation(g.campSim.state[n.camp]) * .5) : .85)) {
      H.hitBy = n;
      H.damage(best, n.evacuee ? n.gun.dmg * 1.5 : n.gun.dmg, false, hx, hy, hz, false);
      H.hitBy = null;
      g.particles.blood(hx, hy, hz, 0, .4, 0, 3, 3);
    }
    return true;
  }

  updateNPC(n, dt, dp, hostile) {
    const g = this.g, w = g.world, P = g.player;
    // On a motorbike: sat on it, going where it goes. The bike does the moving.
    if (n.onBike) {
      const b = n.onBike, fx = Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      // Leaning with the bike: a person cannot be drawn tipped over, so they are drawn shifted that way and a little lower, which
      // reads the same from any distance.
      n.x = b.x - fx * .65; n.z = b.z - fz * .65; n.y = b.sy + .85; n.yaw = n.ys = Math.atan2(fx, fz);
      n.state = 5.5; n.aim = 0;   // riding: the seated pose with the hands out on the grips (ACTOR_VS)
      return;
    }
    // Thrown by a blast: through the air, down, a moment on the ground, and only then back to whatever they were doing.
    if (n.knock) {
      const k = n.knock;
      k.t += dt;
      if (k.t < 1.4) {
        k.vy -= 22 * dt;
        const nx = n.x + k.vx * dt, nz = n.z + k.vz * dt;
        if (!w.solid(Math.floor(nx), Math.floor(n.y + .6), Math.floor(nz)) && !w.solid(Math.floor(nx), Math.floor(n.y + 1.6), Math.floor(nz))) { n.x = nx; n.z = nz; }
        else { k.vx = 0; k.vz = 0; }
        const gy = w.groundBelow(n.x, n.y + .6, n.z, 6);
        n.y = Math.max(gy, n.y + k.vy * dt);
        if (n.y <= gy) { k.vy = 0; k.vx *= 1 - Math.min(1, dt * 6); k.vz *= 1 - Math.min(1, dt * 6); }
        n.state = 10.3;
        return;
      }
      n.knock = null;
    }
    if (n.kind === 'raider') { if (n.raidCamp !== undefined) this.updateRaidRaider(n, dt, dp); else this.updateRaider(n, dt, dp); return; }
    n.aim = Math.max(0, n.aim - dt);
    const talker = this.talkerOf(n), talking = !!talker;

    // Ambient chatter when you walk past.
    n.barkT -= dt;
    if (n.barkT <= 0 && !playingGuitar(n) && dp < 21 && this.barkGlobal <= 0 && !talking && !g.ui.modal && n.state !== 7) {
      // The watch has more to say while there is a fight on.
      const fighting = this.defenderCamp(n) >= 0 && this.g.campSim.state[this.defenderCamp(n)].op;
      n.barkT = fighting ? 7 + rand() * 12 : 24 + rand() * 28;
      if (!n.inConvo) { if (n.kind === 'wanderer') this.bark(n, pickOf(WANDERER_BARKS), 30); else this.ambientBark(n); }
    }

    const seated = n.task && n.task.kind === 'sit' && n.arrived;
    if (talking) {
      // Someone sitting down turns in their seat to talk to you, and remembers which way the seat faces.
      if (seated && n.seatYaw === undefined) n.seatYaw = n.yaw;
      n.yaw = Math.atan2(talker.x - n.x, talker.z - n.z);
      n.state = seated ? 5 : 4;
      return;
    }
    // Done talking: they settle back round to the way they were sitting, unhurried.
    if (n.seatYaw !== undefined) {
      if (!seated) n.seatYaw = undefined;
      else {
        let d = n.seatYaw - n.yaw;
        while (d > Math.PI) d -= 6.2832;
        while (d < -Math.PI) d += 6.2832;
        if (Math.abs(d) < .01) { n.yaw = n.seatYaw; n.seatYaw = undefined; }
        else n.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * (.8 + Math.abs(d) * 1.2));
      }
    }
    const campS = n.camp >= 0 ? g.campSim.state[n.camp] : null;
    // Is there trouble close to this person? Checked a couple of times a second, not every frame.
    if (campS && n.kind !== 'guard' && n.kind !== 'follower') {
      n.dangerT = (n.dangerT || 0) - dt;
      if (n.dangerT <= 0) {
        n.dangerT = .4 + rand() * .4;
        const hot = this.camps[n.camp].hot;
        n.threat = null;
        if (hot && hot.length) {
          const R = campS.inside >= 40 ? 70 : 38;
          let bd = R * R;
          for (const h of hot) {
            const d = (h.x - n.x) ** 2 + (h.z - n.z) ** 2;
            if (d < bd) { bd = d; n.threat = h; }
          }
        }
      }
    }
    // The watch posted at the gates and outside the wall shoot whatever comes at them, whether or not the camp is under attack.
    if (n.evacuee || n.kind === 'roamer' || n.kind === 'follower' || n.kind === 'wanderer' || n.kind === 'sentry' || (hostile && n.armed) || (n.threat && n.kind !== 'guard')) {
      n.cd -= dt;
      if (n.cd <= 0) {
        n.cd = n.gun && n.gun.rate ? n.gun.rate * (1 + rand() * .5) * (n.evacuee ? 1.6 : campS && n.kind !== 'follower' ? 2 : 1) : .9;
        this.selfDefence(n, dp, hostile);
      }
    }
    // A manhunt: the watch on the ground leaves its posts and comes for you through the lanes. The guns on the wall stay up there.
    if (n.camp >= 0 && (n.kind === 'sentry' || (n.kind === 'guard' && !n.beat && n.y < STREET_Y + 2)) && this.hunting(n.camp) && this.huntStep(n, dt, dp)) return;
    // Out in the streets too: a patrol, someone walking with you, anyone on the road. Caught in a crowd, nobody stands still in it.
    // (Not the doctor: they work right in among the patients, and would only be shoved off their round by them.)
    if (!n.flee && !n.beat && !n.clinic && ((campS && (n.kind === 'guard' || n.kind === 'sentry' || n.kind === 'vendor' || n.kind === 'clerk' || n.kind === 'named' || n.kind === 'boss' || n.kind === 'resident'))
      || (!campS && (n.kind === 'roamer' || n.kind === 'follower' || n.kind === 'wanderer'))) && this.giveGround(n, dt)) return;
    if (n.kind === 'guard') {
      if (n.beat) { this.walkBeat(n, dt); return; }
      if (n.aim <= 0 && n.baseYaw !== null) n.yaw = this.showcase ? this.lookingAbout(n) : n.baseYaw;
      n.state = n.aim > 0 ? 3 : 0;
      return;
    }
    if (n.mech && !(n.busyT > 0) && !n.threat) { this.updateMechanic(n, dt, dp); return; }
    if (n.clinic && !(n.busyT > 0) && !n.threat) { this.updateDoctor(n, dt, dp); return; }
    // In the tent: laid up on a cot or sat on the bench, and there they stay.
    if (n.patient && !n.flee && !n.giving) {
      const q = n.patient;
      n.x = q.x; n.z = q.z; n.yaw = q.yaw; n.y = STREET_Y + (q.lie ? 1 : 0);
      n.state = q.lie ? 7 : 5;
      return;
    }
    if (n.walk && !(n.busyT > 0) && !n.threat && !(n.aim > 0)) { this.walkSentryBeat(n, dt, dp); return; }
    if (n.kind === 'named' && n.part && (n.part.id === 'reverend' || n.part.keeper) && n.camp >= 0 && this.g.layout.camps[n.camp].spots.pulpit) { this.reverendStep(n, dt, dp); return; }
    if (n.kind === 'boss' && n.camp >= 0 && this.leaderStep(n, dt, dp)) return;
    if (n.kind === 'vendor' && n.role === 'bar' && this.barkeep(n, dt, dp)) return;
    if (n.kind === 'vendor' && n.role !== 'bar' && this.shutIn(n, dt)) return;
    if (n.kind === 'vendor' || n.kind === 'boss' || n.kind === 'clerk' || n.kind === 'named' || n.kind === 'sentry') {
      if (n.busyT > 0 || n.threat) {
        // There is a fight on. They keep their eyes on it, and only look elsewhere once it has moved on.
      } else if (dp < 8 && !n.inConvo) n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      else if (n.baseYaw !== null) n.yaw = n.baseYaw;
      n.state = n.aim > 0 ? 3 : 0;
      return;
    }
    if (n.kind === 'resident') { this.updateResident(n, dt, dp); return; }
    if (n.kind === 'follower') { this.updateFollower(n, dt, dp); return; }
    if (n.kind === 'wanderer') { this.updateWanderer(n, dt, dp); return; }
    if (n.squad) this.updatePatrol(n, dt, dp);
  }

  // A stall keeper whose shutter is down is asleep on the cot behind it; once it goes up they are back at the counter.
  shutIn(n, dt) {
    const g = this.g, c = g.layout.camps[n.camp];
    if (!c || !g.shutters) return false;
    const home = n.shutHome || (n.shutHome = { x: n.x, z: n.z, yaw: n.baseYaw ?? n.yaw });
    const st = g.shutters.closedStall(c, home.x, home.z);
    if (st && !n.threat && !(n.busyT > 0)) {
      n.x = st.bed.x; n.z = st.bed.z; n.y = STREET_Y + 1; n.yaw = st.bed.yaw; n.state = 7; n.closedShop = true;
      return true;
    }
    if (n.closedShop) { n.closedShop = false; n.x = home.x; n.z = home.z; n.y = STREET_Y; n.yaw = home.yaw; n.state = 0; }
    return false;
  }

  // Behind the bar: a little way along it now and then, to the bottles on the back wall or to wipe down the counter, or just stood
  // there; each of the two keeps to their own end. Come up to the counter and they stop what they are doing and serve you.
  barkeep(n, dt, dp) {
    const g = this.g, P = g.player, bar = g.layout.camps[n.camp] && g.layout.camps[n.camp].bar;
    if (!bar || n.busyT > 0 || n.threat || n.aim > 0 || n.inConvo || dp < 4.5) {
      if (n.inConvo || dp < 4.5) n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      n.state = n.aim > 0 ? 3 : 0;
      return !!bar;
    }
    const H = n.barHome || (n.barHome = { x: n.x, z: n.z, yaw: n.baseYaw ?? n.yaw });
    const ax = bar.keep2.x - bar.keep.x, az = bar.keep2.z - bar.keep.z, al = Math.hypot(ax, az) || 1;
    const B = n.bt || (n.bt = { t: 1 + rand() * 6, want: 0, act: 0 });
    if ((B.t -= dt) <= 0) {
      B.t = 4 + rand() * 9;
      B.want = (rand() - .5) * 5;
      const q = rand();
      B.act = q < .4 ? 1 : q < .75 ? 2 : 0;   // the bottles behind, the counter in front, or nothing much
    }
    const tx = H.x + ax / al * B.want, tz = H.z + az / al * B.want, dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
    if (d > .08) {
      const st = Math.min(d, 1.3 * dt);
      n.x += dx / d * st; n.z += dz / d * st;
      n.yaw = Math.atan2(dx, dz); n.phase += st * 2.1; n.state = .7;
      return true;
    }
    n.yaw = B.act === 1 ? H.yaw + Math.PI : H.yaw;
    n.state = B.act ? 6 : 0;
    return true;
  }

  // Nine in the morning until five: the service.
  drillOn(c) { const t = this.g.tod; return !!(c && c.drill) && c.drill.hours.some(([a, b]) => t >= a && t < b); }

  inService(c) {
    const t = this.g.tod, h = (c && c.serviceHours) || [.375, .708];
    return h[0] < h[1] ? t >= h[0] && t < h[1] : t >= h[0] || t < h[1];
  }

  // The Reverend's day. Through the service he is up at the front on his side of the church, preaching to the pews there; the rest of
  // the day he goes in and out of it, between the steps out front and the aisle, by the same ways everyone walks.
  reverendStep(n, dt, dp) {
    const g = this.g, P = g.player, c = g.layout.camps[n.camp];
    const R = n.rev || (n.rev = { want: 'out', t: 20 + rand() * 30, say: 4 });
    if (n.busyT > 0 || n.threat || n.aim > 0 || n.inConvo) {
      if (n.inConvo || dp < 3) n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      n.state = n.aim > 0 ? 3 : 0;
      return;
    }
    if (this.inService(c)) R.want = 'pulpit';
    else if (R.want === 'pulpit') { R.want = 'out'; R.t = 30 + rand() * 30; }
    else if ((R.t -= dt) <= 0) { R.t = 45 + rand() * 50; R.want = R.want === 'out' ? 'altar' : 'out'; }
    // Between his two places: out front of the church, and up at the pulpit, preaching there only when there is a service on.
    const goal = c.spots[R.want === 'out' ? 'hq' : 'pulpit'];
    if (R.goal !== goal) {
      if (this.pathBudget <= 0) { n.state = 0; return; }
      this.pathBudget--;
      R.goal = goal;
      // No way round found: straight there, rather than stopping wherever he happened to be.
      R.path = this.findPath(c, n.x, n.z, goal.x, goal.z) || [goal.x, goal.z];
      R.i = R.path.length > 2 ? 2 : 0;
    }
    if (R.path && R.i <= R.path.length) {
      const tx = R.i < R.path.length ? R.path[R.i] : goal.x, tz = R.i < R.path.length ? R.path[R.i + 1] : goal.z;
      const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), step = 1.7 * dt;
      if (d <= step) { n.x = tx; n.z = tz; R.i += 2; } else { n.x += dx / d * step; n.z += dz / d * step; }
      if (d > .01) n.yaw = Math.atan2(dx, dz);
      n.phase += step * 2.1;
      n.state = .7;
      n.y = STREET_Y;
      return;
    }
    n.state = 0;
    if (R.want === 'pulpit' && this.inService(c)) {
      // The Reverend's sermons, or whatever this hall's keeper has to say to it.
      const SERMONS = (n.part.keeper && LORE[c.key] && LORE[c.key].addresses) || SERMONS_REV;
      // Preaching: facing his side of the church, arms going, a line every few seconds for whoever is in the pews.
      n.yaw = goal.yaw;
      if (Math.sin(g.time * 1.4 + n.tick) > -.2) n.state = 4;
      // Through one sermon a line at a time, each given time to land; then a pause, and on to another. It goes on whether or not
      // anyone is near enough to hear it, so walking in partway through, you walk in partway through.
      if ((R.say -= dt) <= 0) {
        if (R.sermon === undefined || R.line >= SERMONS[R.sermon].length) {
          let k = Math.floor(rand() * SERMONS.length);
          if (k === R.sermon) k = (k + 1) % SERMONS.length;
          R.sermon = k; R.line = 0;
        }
        const text = SERMONS[R.sermon][R.line++];
        R.say = 2.6 + text.length * .062 + (R.line >= SERMONS[R.sermon].length ? 14 : 0);
        if (dp < 45) g.ui.floatSay(n, text, 2 + text.length * .055);
      }
    } else if (dp < 8) n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
    else if (goal.yaw !== undefined) n.yaw = goal.yaw;
  }

  // Whoever runs the place, while they are here to be found.
  leaderOf(id) { return this.camps[id] && this.camps[id].npcs.find((n) => n.kind === 'boss' && !n.dead) || null; }

  // Their rounds: about the square from one spot to another, a while stood at each, and now and then into the town hall and out again. They
  // stop for you when you come up to them, and stay put while there is trouble. (True when this has seen to them; false, they stand as posted.)
  leaderStep(n, dt, dp) {
    const g = this.g, P = g.player, c = g.layout.camps[n.camp];
    if (!c || !c.square || !c.nav || n.flee) return false;
    const R = n.round || (n.round = { t: 6 + rand() * 14, yaw: n.yaw, met: 0, hall: null, halls: 0 });
    const talking = g.ui.modal === 'dialog' && g.ui.dlgNpc === n;
    if (n.busyT > 0 || n.threat || n.aim > 0 || n.inConvo || this.campPanic(c) > .3) return false;
    // Somebody come to see them. (Not all day: if you only stand there, they get on.)
    R.met = dp < 4 ? R.met + dt : dp > 6 ? 0 : R.met;
    if (talking || (dp < 4 && R.met < 14)) {
      n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      n.state = 0;
      return true;
    }
    if (R.path) {
      const tx = R.path[R.i], tz = R.path[R.i + 1], dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), step = 1.6 * dt;
      if (d <= step) { n.x = tx; n.z = tz; R.i += 2; } else { n.x += dx / d * step; n.z += dz / d * step; }
      if (d > .01) n.yaw = Math.atan2(dx, dz);
      n.phase += step * 2.1;
      n.state = .7;
      n.y = STREET_Y;
      if (R.i < R.path.length) return true;
      R.path = null;
      R.t = R.hall ? 25 + rand() * 30 : 9 + rand() * 16;
      R.yaw = R.hall ? R.hall.yaw : Math.atan2(c.square.x + .5 - n.x, c.square.z + .5 - n.z) + (rand() - .5) * 1.6;
      return true;
    }
    n.yaw = dp < 8 && R.met < 14 ? Math.atan2(P.x - n.x, P.z - n.z) : R.yaw;
    n.state = 0;
    if ((R.t -= dt) > 0 || this.pathBudget <= 0) return true;
    // On to the next. (Not into the hall while you have yet to meet them, nor twice running.)
    const due = g.jobs.active.some((j) => j.type === 'visit' && j.campId === c.id);
    const inside = !R.hall && !due && R.halls <= 0 && rand() < .14 ? this.hallSpots(c) : [];
    const goal = inside.length ? pickOf(inside) : this.squareSpot(c, n);
    if (!goal) { R.t = 5; return true; }
    this.pathBudget--;
    // (Their post is by a lamp, on ground nobody else is sent across: from there, a step out into the square first.)
    const path = this.findPath(c, n.x, n.z, goal.x, goal.z) || this.findPath(c, n.x, n.z + 3, goal.x, goal.z);
    if (!path || path.length > 160) { R.t = 5; return true; }
    path.push(goal.x, goal.z);
    if (R.hall) R.hall.by = null;
    R.hall = inside.length ? goal : null;
    if (R.hall) { goal.by = n; R.halls = 3; } else R.halls--;
    R.path = path; R.i = path.length > 4 ? 2 : 0;
    return true;
  }

  // Where they stand in the hall: either side of the clerk's table, looking down the room, or wherever people stop to talk there and nobody is.
  hallSpots(c) {
    const w = this.g.world, q = c.clerk, out = (c.hallPois || []).filter((p) => !p.by && p.kind === 'talk');
    if (q && c.hallPois) for (const k of [3, -3, 3, -3]) {
      const s = Math.sin(q.yaw || 0), o = Math.cos(q.yaw || 0), x = q.x + s * 4 + o * k, z = q.z + o * 4 - s * k;
      if (!w.solid(Math.floor(x), STREET_Y, Math.floor(z)) && !w.solid(Math.floor(x), STREET_Y + 1, Math.floor(z))) out.push({ x, z, yaw: q.yaw || 0 });
    }
    return out;
  }

  // Somewhere in the square to stand: open ground, a little way from where they are, and not on top of the fire, a seat or anyone else.
  squareSpot(c, n) {
    const S = c.square, w = this.g.world;
    for (let k = 0; k < 24; k++) {
      const x = Math.floor(S.x + (rand() * 2 - 1) * (S.w - 4)) + .5, z = Math.floor(S.z + (rand() * 2 - 1) * (S.d - 4)) + .5;
      const cell = ((Math.floor(x) - c.x0) >> 1) + ((Math.floor(z) - c.z0) >> 1) * c.navW;
      if (c.nav[cell] || (c.navHigh && c.navHigh[cell]) || w.solid(Math.floor(x), STREET_Y, Math.floor(z)) || w.solid(Math.floor(x), STREET_Y + 1, Math.floor(z)) || !w.solid(Math.floor(x), STREET_Y - 1, Math.floor(z))) continue;
      if (Math.hypot(x - n.x, z - n.z) < 8 || Math.hypot(x - S.x, z - S.z) < 6) continue;
      if (c.pois.some((p) => Math.abs(p.x - x) < 1.3 && Math.abs(p.z - z) < 1.3)) continue;
      return { x, z };
    }
    return null;
  }

  // Out and back along the foot of the wall: a stop at each end to look out over the ground, then the walk back. Only onto ground a
  // person could step up onto, and never into water; where the way is blocked they turn round there.
  walkSentryBeat(n, dt, dp) {
    const w = this.g.world, P = this.g.player, b = n.walk;
    if (b.wait > 0) {
      b.wait -= dt;
      // Stood at the end of the beat, looking out the way the post faces, with the odd glance along the wall.
      if (dp < 8 && !n.inConvo) n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      else n.yaw = n.baseYaw + Math.sin(this.g.time * .4 + n.tick) * .5;
      n.state = 0;
      return;
    }
    const step = SENTRY_PACE * dt;
    let next = b.at + b.dir * step;
    const end = Math.abs(next) >= SENTRY_BEAT;
    if (end) next = Math.sign(next) * SENTRY_BEAT;
    const nx = b.x + b.ax * next, nz = b.z + b.az * next;
    const gy = w.groundBelow(nx, n.y + 1.2, nz, 6), cx = Math.floor(nx), cz = Math.floor(nz), sy = Math.floor(gy + .05);
    const ok = gy > WATER_Y && Math.abs(gy - n.y) <= 1.1 && !w.solid(cx, sy, cz) && !w.solid(cx, sy + 1, cz) && !w.solid(cx, sy + 2, cz);
    if (!ok || end) {
      if (ok) { b.at = next; n.x = nx; n.z = nz; n.y = gy; }
      b.dir = -b.dir;
      b.wait = SENTRY_PAUSE * (.6 + rand() * .8);
      n.state = 0;
      return;
    }
    b.at = next; n.x = nx; n.z = nz;
    n.y += Math.sign(gy - n.y) * Math.min(Math.abs(gy - n.y), dt * 10);
    n.yaw = Math.atan2(b.ax * b.dir, b.az * b.dir);
    n.phase += step * 2.1;
    n.state = .7;
  }

  // The doctor goes round the tent: the foot of one cot, then another, the bench, back to the table, a while at each. Turns to you when
  // you come up and deals with you there.
  updateDoctor(n, dt, dp) {
    const g = this.g, P = g.player, C = n.clinic;
    if ((n.roundT = (n.roundT ?? 0) - dt) <= 0) {
      n.roundT = 10 + rand() * 16;
      n.roundAt = n.roundAt === 'desk' || n.roundAt === undefined ? Math.floor(rand() * C.stops.length) : rand() < .4 ? 'desk' : Math.floor(rand() * C.stops.length);
    }
    const goal = n.roundAt === 'desk' || n.roundAt === undefined ? C.desk : C.stops[n.roundAt];
    if (n.inConvo || (dp < 2.2 && P.alive)) { n.yaw = Math.atan2(P.x - n.x, P.z - n.z); n.state = 0; n.y = STREET_Y; return; }
    // Along the aisle between the cots and the bench: out to it, along, and in.
    const aisle = C.stops[0].z, dx = goal.x - n.x, dz = goal.z - n.z, d = Math.hypot(dx, dz);
    if (d > .3) {
      // Not yet level with where they are going: back onto the aisle first, then along it. Level with it: straight across to it.
      const level = Math.abs(goal.x - n.x) < .4, onAisle = Math.abs(n.z - aisle) < .5;
      const tx = level ? goal.x : onAisle ? goal.x : n.x, tz = level ? goal.z : aisle;
      const ex = tx - n.x, ez = tz - n.z, e = Math.hypot(ex, ez) || 1, step = Math.min(e, 2.6 * dt);
      // Held where they are by something (a cot, a patient, someone in the way) while nearly there: they step round it onto the spot,
      // rather than walk on the spot.
      if (d < (n.docBest ?? 1e9) - .05) { n.docBest = d; n.docStall = 0; } else if ((n.docStall = (n.docStall || 0) + dt) > 1 && d < 6) { n.x = goal.x; n.z = goal.z; n.docBest = undefined; n.docStall = 0; return; }
      n.x += ex / e * step; n.z += ez / e * step; n.y = STREET_Y;
      n.yaw = Math.atan2(ex, ez); n.state = .7;
      n.phase += 4.6 * dt * 2.1;
      return;
    }
    n.x = goal.x; n.z = goal.z; n.y = STREET_Y; n.yaw = goal.yaw;
    n.docBest = undefined; n.docStall = 0;
    n.state = goal === C.desk ? 0 : 6;
  }

  // The mechanic's day, in the yard. Up with the light and at the bikes: the one in pieces, and, while the other is still there to be
  // sold, that one too, going from one to the other every so often. Stops to look round at you when you come up, and deals with you
  // where they stand. After dark, off to the cot under the tarp, and asleep there till morning.
  updateMechanic(n, dt, dp) {
    const g = this.g, P = g.player, Y = n.mech, tod = g.tod;
    const night = tod > .87 || tod < .24;
    const sale = g.bikes.list.some((b) => b.yard === n.camp && b.forSale);
    let goal;
    if (night) goal = Y.bed;
    else {
      // From one job to the next every so often: the bike in pieces, the car, and the bike for sale while it is still there to sell.
      const jobs = [0, ...(Y.work[2] ? [2] : []), ...(sale ? [1] : [])];
      if ((n.mechT = (n.mechT ?? 0) - dt) <= 0) { n.mechT = 22 + rand() * 30; const k = jobs.indexOf(n.mechAt ?? 0); n.mechAt = jobs[(k + 1) % jobs.length]; }
      if (!jobs.includes(n.mechAt)) n.mechAt = 0;
      goal = Y.work[n.mechAt || 0];
    }
    // The way there, round the stands rather than through them.
    if (n.routeFor !== goal) {
      n.routeFor = goal;
      const ch = Y.chain || [goal], gi = ch.indexOf(goal);
      let ci = -1, cd = 1.6;
      ch.forEach((q, i) => { const e = Math.hypot(q.x - n.x, q.z - n.z); if (e < cd) { cd = e; ci = i; } });
      n.route = ci < 0 || gi < 0 ? [goal] : ci <= gi ? ch.slice(ci + 1, gi + 1) : ch.slice(gi, ci).reverse();
      if (!n.route.length) n.route = [goal];
    }
    const to = n.route[0] || goal;
    const dx = to.x - n.x, dz = to.z - n.z, d = Math.hypot(dx, dz);
    if (d <= .3 && n.route.length > 1) { n.route.shift(); return; }
    // Someone at the yard to see them: a look round, and whatever they are doing waits.
    const asleep = night && d < .3 && to === goal;
    if (!asleep && (n.inConvo || (dp < 2.2 && P.alive))) {
      n.yaw = Math.atan2(P.x - n.x, P.z - n.z);
      n.state = 0; n.y = STREET_Y;
      return;
    }
    if (d > .3) {
      const step = Math.min(d, 2.4 * dt);
      n.x += dx / d * step; n.z += dz / d * step; n.y = STREET_Y;
      n.yaw = Math.atan2(dx, dz); n.state = .7;
      n.phase += 3 * dt * 2.1;
      return;
    }
    n.x = goal.x; n.z = goal.z;
    if (night) { n.state = 7; n.yaw = Y.bed.yaw; n.y = STREET_Y + 1; return; }
    // Down on one knee at the bike, working on it.
    n.y = STREET_Y; n.yaw = goal.yaw; n.state = 6.5;
  }

  // Nobody stands still while the dead close in round them. They back off, still firing, keeping the crowd in front of them;
  // once it is all round them, or they are badly hurt, they turn and run for it. When it has thinned out they go back to where they were.
  giveGround(n, dt) {
    const g = this.g, H = g.horde, w = g.world;
    // Up on a wall walk or a tower they hold where they are; on the ground, wherever that is, they move.
    if (!n.giving && n.y > w.terrainTop(Math.floor(n.x), Math.floor(n.z)) + 1.5) return false;
    const loose = n.kind === 'resident' || n.kind === 'roamer' || n.kind === 'follower' || n.kind === 'wanderer';
    if ((n.swarmT = (n.swarmT || 0) - dt) <= 0) {
      n.swarmT = .15 + rand() * .1;
      let k = 0, close = 0, sx = 0, sz = 0, ring = 0;
      H.forRadius(n.x, n.z, 3.6, (i) => {
        const dx = H.px[i] - n.x, dz = H.pz[i] - n.z, d2 = dx * dx + dz * dz;
        if (d2 > 12.9 || Math.abs(H.py[i] - n.y) > 1.6) return;
        const d = Math.sqrt(d2) + .05;
        k++; sx += dx / d; sz += dz / d;
        if (d2 < 2.6) close++;
        ring |= 1 << (Math.floor((Math.atan2(dz, dx) + Math.PI) / (Math.PI / 4)) & 7);
      });
      n.swarmN = k; n.swarmX = sx; n.swarmZ = sz;
      // How much of the way round them the crowd has got, in eighths.
      let r = 0;
      for (let b = 0; b < 8; b++) if (ring & (1 << b)) r++;
      n.swarmRing = r;
      // Three on you, or two right up close: time to move.
      if (k >= 3 || close >= 2 || (close && n.hp < n.maxHp * .5)) {
        if (!n.giving) {
          n.giving = true;
          if (!loose) { n.homeX = n.x; n.homeZ = n.z; n.homeYaw = n.baseYaw; }
          this.bark(n, pickOf(['Falling back!', 'Too many, too many!', 'Get back, get back!', 'I need help here!', 'Back up, back up!', "They're all over me!"]), 40);
        }
        n.clearT = 0;
      }
    }
    if (!n.giving) return false;
    const k = n.swarmN;
    if (!k) {
      n.clearT = (n.clearT || 0) + dt;
      if (n.clearT < 2.5) { n.state = n.aim > 0 ? 3 : 0; return true; }
      // Clear. Back to it.
      if (n.homeX === undefined || loose) {
        n.giving = false;
        if (!loose || n.kind === 'resident') n.homeX = undefined;
        if (n.kind === 'resident') { n.path = null; n.pathI = 0; n.arrived = false; }
        return false;
      }
      const dx = n.homeX - n.x, dz = n.homeZ - n.z, d = Math.hypot(dx, dz);
      if (d < .3) {
        n.x = n.homeX; n.z = n.homeZ; n.giving = false; n.homeX = undefined;
        if (n.homeYaw !== undefined && n.homeYaw !== null) n.yaw = n.homeYaw;
        return false;
      }
      const sp = Math.min(d / dt, 2.2);
      if (!this.stepTo(n, dx / d * sp * dt, dz / d * sp * dt, w)) { n.x = n.homeX; n.z = n.homeZ; }
      if (n.aim <= 0) n.yaw = Math.atan2(dx, dz);
      n.phase += sp * dt * 2.1;
      n.state = n.aim > 0 ? 3 : .7;
      return true;
    }
    // Away from the weight of them. When they are everywhere, any gap will do, and the camp is behind you; out in the streets, whoever
    // they are with is (you, for anyone walking with you), or failing that just a way out, any way.
    const c = n.camp >= 0 ? g.layout.camps[n.camp] : null, P = g.player;
    let ax = -n.swarmX, az = -n.swarmZ;
    const am = Math.hypot(ax, az);
    const sx = c ? (c.x0 + c.x1) / 2 : n.kind === 'follower' ? P.x : n.x + (n.escX ?? (n.escX = rand() - .5)) * 10, sz = c ? (c.z0 + c.z1) / 2 : n.kind === 'follower' ? P.z : n.z + (n.escZ ?? (n.escZ = rand() - .5)) * 10;
    const tx = sx - n.x, tz = sz - n.z, tm = Math.hypot(tx, tz) || 1;
    if (am < .8) { ax = tx / tm; az = tz / tm; } else { ax = ax / am + tx / tm * .35; az = az / am + tz / tm * .35; }
    const m = Math.hypot(ax, az) || 1;
    ax /= m; az /= m;
    const bolt = n.swarmRing >= 5 || n.hp < n.maxHp * .4 || !n.gun || !n.gun.range;
    const sp = (bolt ? 4.4 : 2.4) * (n.kid ? .9 : 1);
    let moved = false;
    for (const turn of [0, .55, -.55, 1.1, -1.1, 1.7, -1.7]) {
      const cs = Math.cos(turn), sn = Math.sin(turn), ux = ax * cs - az * sn, uz = ax * sn + az * cs;
      if (this.stepTo(n, ux * sp * dt, uz * sp * dt, w)) { moved = true; if (bolt || n.aim <= 0) n.yaw = bolt ? Math.atan2(ux, uz) : Math.atan2(-ux, -uz); break; }
    }
    if (bolt) n.aim = 0;
    n.phase += (moved ? sp : 0) * dt * 2.1;
    n.state = !moved ? (n.aim > 0 ? 3 : 0) : n.aim > 0 && !bolt ? 3 : .7;
    return true;
  }

  // A step, if there is floor to take it on and nothing in the way.
  stepTo(n, dx, dz, w) {
    const x = n.x + dx, z = n.z + dz, c = n.camp >= 0 ? this.g.layout.camps[n.camp] : null;
    const lx = x + Math.sign(dx) * .3, lz = z + Math.sign(dz) * .3, fy = Math.floor(n.y + .5);
    if (w.solid(Math.floor(lx), fy, Math.floor(lz)) || w.solid(Math.floor(lx), fy + 1, Math.floor(lz))) return false;
    if (c && c.nav) {
      const cx = (Math.floor(x) - c.x0) >> 1, cz = (Math.floor(z) - c.z0) >> 1;
      if (cx >= 0 && cz >= 0 && cx < c.navW && cz < c.navD && c.nav[cx + cz * c.navW] && !c.nav[((Math.floor(n.x) - c.x0) >> 1) + ((Math.floor(n.z) - c.z0) >> 1) * c.navW]) return false;
    }
    n.x = x; n.z = z;
    return true;
  }

  // Someone standing a watch looks slowly from one side to the other, each in their own time.
  lookingAbout(n) {
    const own = (n.post ? n.post.x * 1.3 + n.post.z * 2.1 : n.x) + (n.spot || 0), t = this.g.time * (.3 + (Math.abs(own) % 1) * .14) + own;
    return n.baseYaw + Math.sin(t) * .62 + Math.sin(t * .37 + 1) * .12;
  }

  // Up and down their own side of the wall, stopping to look out now and then. When something is at the wall they go to
  // it at a run, so the guns on a stretch thicken up where the trouble is, and you can watch it happen from below.
  walkBeat(n, dt) {
    const g = this.g, w = g.world, b = n.beat, st = this.camps[n.camp];
    if (this.showcase && n.holdPost) {
      n.walking = false;
      if (n.aim <= 0 && n.baseYaw !== null) n.yaw = this.lookingAbout(n);
      n.state = n.aim > 0 ? 3 : 0;
      return;
    }
    // Each their own pace, picked once: nobody on a wall moves like the one next to them.
    if (n.pace === undefined) { n.pace = .85 + rand() * .35; n.run = 3.3 + rand() * 1.3; n.v = 0; n.react = 0; }
    const along = b.axis === 'x' ? n.x : n.z;
    // Each guard has a beat of their own, but the ones walking the same side of the wall share the walkway.
    const sameSide = (m) => m.beat && m.beat.side === b.side && m.beat.axis === b.axis && Math.abs(m.y - n.y) < 3;
    const hot = st.sideHot && st.sideHot[b.side];
    const fight = !!hot && hot.n >= 3;
    let to = null, speed = 2 * n.pace;
    if (fight) {
      if (!n.fighting) { n.fighting = true; n.react = .25 + rand() * 1.3; n.fightTo = null; n.reT = 0; }
      // A moment to take in what is happening before anyone moves, and then not all at once.
      if (n.react > 0) n.react -= dt;
      else {
        n.reT -= dt;
        if (n.fightTo === null || n.reT <= 0) {
          // Spread along the trouble, one to every few blocks, in the order they already stand: nobody runs past anyone else.
          const mates = st.guards.filter((m) => sameSide(m) && !m.dead && m.fighting);
          mates.sort((p, q) => (b.axis === 'x' ? p.x - q.x : p.z - q.z));
          // The dead pile up at the gate, but a wall is held along its length: they spread over as much of it as the trouble covers,
          // and never less than a good stretch either side, so the walkway over the gate does not turn into a crowd.
          const rank = Math.max(0, mates.indexOf(n)), count = mates.length || 1;
          const centre = hot.sum / hot.n, sd = Math.sqrt(Math.max(0, (hot.sq || 0) / hot.n - centre * centre));
          const span = Math.min(b.hi - b.lo, Math.max(40, sd * 2.6, (count - 1) * 7));
          let from = centre - span / 2;
          from = Math.max(b.lo, Math.min(b.hi - span, from));
          const jitter = (rand() - .5) * Math.min(3, span / count * .5);
          n.fightTo = Math.max(b.lo, Math.min(b.hi, from + (count === 1 ? .5 : rank / (count - 1)) * span + jitter));
          // They look again every so often, each on their own clock, and shift a step or two for a better shot.
          n.reT = 1.6 + rand() * 2.8;
        }
        to = n.fightTo;
        speed = n.run;
      }
      n.pauseT = 1 + rand() * 2;
      n.beatTo = null;
    } else {
      n.fighting = false;
      const pos = (m) => (b.axis === 'x' ? m.x : m.z);
      let mates = null;
      // Nobody walks up somebody's back: with one of the others just ahead on the walkway, they stop a while, then go somewhere else.
      if (n.beatTo !== null && n.beatTo !== undefined && n.v > .2) {
        mates = st.guards.filter((m) => m !== n && sameSide(m) && !m.dead);
        const dir = Math.sign(n.beatTo - along);
        if (mates.some((m) => { const d = (pos(m) - along) * dir; return d > 0 && d < 3.5; })) { n.beatTo = null; n.pauseT = 1.5 + rand() * 3; n.v = 0; }
      }
      if (n.pauseT > 0) n.pauseT -= dt;
      else {
        if (n.beatTo === null || n.beatTo === undefined) {
          // Somewhere along their side of the wall that nobody else is standing at or making for: the watch spreads itself out.
          mates = mates || st.guards.filter((m) => m !== n && sameSide(m) && !m.dead);
          let pick = along, score = -1;
          for (let k = 0; k < 8; k++) {
            const c2 = k < 4 ? along + (rand() < .5 ? -1 : 1) * (8 + rand() * 40) : b.lo + rand() * (b.hi - b.lo);
            let cand = Math.max(b.lo, Math.min(b.hi, c2));
            // Not over a gate: that is the gate hands' platform. They walk past it, they do not stop there.
            const gt = this.g.layout.camps[n.camp].gates.find((q) => q.side === b.side && Math.abs(cand - q.tc) < 10);
            if (gt) cand = Math.max(b.lo, Math.min(b.hi, gt.tc + (cand < gt.tc ? -1 : 1) * (10 + rand() * 4)));
            let m2 = 1e9;
            for (const m of mates) {
              m2 = Math.min(m2, Math.abs(cand - pos(m)));
              if (m.beatTo !== null && m.beatTo !== undefined && !m.fighting) m2 = Math.min(m2, Math.abs(cand - m.beatTo));
            }
            if (m2 > score) { score = m2; pick = cand; }
          }
          n.beatTo = pick;
        }
        to = n.beatTo;
      }
    }
    n.walking = false;
    // Speeds up and slows down, rather than going from standing to running and back in a single step.
    const left = to === null ? 0 : to - along, want = to === null ? 0 : Math.min(speed, Math.abs(left) * 1.8);
    n.v += (want - n.v) * Math.min(1, dt * (want > n.v ? 3.2 : 5));
    if (to !== null && Math.abs(left) > .15 && n.v > .05) {
      const dir = Math.sign(left), next = along + dir * Math.min(Math.abs(left), n.v * dt);
      const fx = b.axis === 'x' ? next : n.x, fz = b.axis === 'x' ? n.z : next;
      // Someone has knocked a hole in the walkway: go back the other way.
      if (w.isLoaded(Math.floor(fx), Math.floor(n.y) - 1, Math.floor(fz)) && !w.solid(Math.floor(fx), Math.floor(n.y) - 1, Math.floor(fz))) {
        n.beatTo = null; n.fightTo = null; n.pauseT = 2; n.v = 0;
      } else {
        if (b.axis === 'x') n.x = fx; else n.z = fz;
        n.phase += n.v * dt * 2.1;
        n.walking = n.v > .3;
        if (n.aim <= 0) this.turnTo(n, b.axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI), dt);
      }
    } else if (to !== null && !fight) { n.beatTo = null; n.pauseT = this.showcase ? .5 + rand() * 1.5 : 2 + rand() * 9; }
    // Stood still: looking out over the wall, slowly, not snapped to it.
    if (!n.walking && n.aim <= 0 && n.baseYaw !== null) this.turnTo(n, fight ? n.baseYaw : this.lookingAbout(n), dt);
    n.state = n.aim > 0 ? 3 : n.walking ? .7 : 0;
  }

  // Turns a head and shoulders round at a person's speed, the short way.
  turnTo(n, yaw, dt) {
    let d = yaw - n.yaw;
    while (d > Math.PI) d -= 6.2832;
    while (d < -Math.PI) d += 6.2832;
    n.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * (2.6 + Math.abs(d) * 3));
  }

  // Facing it yet? Nobody shoots over their shoulder. Not yet: they turn into it, quickly but at a person's speed, and the shot waits until
  // they are on it. Swinging the whole body round in one frame for every shot is what made a crowd on the move look like it was twitching.
  squareUp(n, x, z) {
    const want = Math.atan2(x - n.x, z - n.z);
    let d = want - n.ys;
    while (d > Math.PI) d -= 6.2832;
    while (d < -Math.PI) d += 6.2832;
    n.faceYaw = want; n.faceT = this.g.time + .7;
    if (Math.abs(d) < .3) return true;
    n.aim = Math.max(n.aim || 0, .9);
    return false;
  }

  // Is there a clean line from the end of this person's gun to the target, right now? Glass doesn't count: a round goes through it.
  clearShot(n, x, y, z) {
    const W = this.g.world, a = Math.atan2(x - n.x, z - n.z);
    const mx = n.x + Math.sin(a) * 1.5, my = n.y + 2.05, mz = n.z + Math.cos(a) * 1.5;
    // A muzzle poked through a wall isn't a shot.
    if (W.solid(Math.floor(mx), Math.floor(my), Math.floor(mz)) || !W.los(n.x, my, n.z, mx, my, mz)) return false;
    const dx = x - mx, dy = y - my, dz = z - mz, d = Math.hypot(dx, dy, dz);
    if (d < .5) return true;
    const hit = W.raycast(mx, my, mz, dx / d, dy / d, dz / d, d, true);
    return !hit || hit.dist >= d - .3;
  }

  fire(n, x, y, z, gun, audio, rough = false) {
    const g = this.g;
    const dist = Math.hypot(n.x - g.player.x, n.z - g.player.z);
    n.yaw = Math.atan2(x - n.x, z - n.z);
    // Squared up to what they are shooting at, the gun on it: the body is drawn facing the shot, not still turning towards it. Everyone
    // shooting has already turned to within a few degrees of it (squareUp), so this is the last little correction, not a swing.
    n.ys = n.yaw;
    n.faceYaw = n.yaw; n.faceT = g.time + .7;
    n.aimPitch = Math.max(-.8, Math.min(.4, Math.atan2(y - (n.y + 2.02), Math.hypot(x - n.x, z - n.z) || 1)));
    this.easePitch(n, n.aimPitch, 1);
    n.aim = .9;
    n.busyT = 3;
    const mx = n.x + Math.sin(n.yaw) * 1.5, my = n.y + 2.05, mz = n.z + Math.cos(n.yaw) * 1.5;
    if (dist > 240) return;
    // Whatever it was aimed at, a round stops at the first wall. The watch on the wall is the exception:
    // they lean out over a parapet the line from here would clip.
    let struck = null;
    if (n.kind !== 'guard') {
      const dx = x - mx, dy = y - my, dz = z - mz, d = Math.hypot(dx, dy, dz) || 1;
      const hit = g.world.raycast(mx, my, mz, dx / d, dy / d, dz / d, d, true);
      if (hit && hit.dist < d - .3) { x = mx + dx / d * hit.dist; y = my + dy / d * hit.dist; z = mz + dz / d * hit.dist; struck = hit; }
    }
    if (gun.sound && dist < 160) this.roundLands(n, mx, my, mz, x, y, z, struck, rough);
    if (gun.sound) {
      // Out of the end of the barrel as it is drawn this frame, and the gun kept up for a few seconds after.
      const M = MUZZLE[n.weaponId];
      let fx = mx, fy = my, fz = mz;
      if (M) { const h = this.heldPoint(n, M[0], M[1], true, true), d = h.dir || [0, 0, 0]; fx = h[0] + d[0] * .08; fy = h[1] + d[1] * .08; fz = h[2] + d[2] * .08; }
      n.readyT = g.time + 2.5 + rand() * 1.5;
      n.shotAt = g.time;
      g.particles.tracer(fx, fy, fz, x, y, z, 260);
      g.particles.sprite(1, fx, fy, fz, 0, 0, 0, n.weaponId === 3 || n.weaponId === 6 ? .32 : .22, 1.5, 7, 4.2, 1.6, 1, .05);
      if (audio) g.audio.gun(gun.sound, n.x, n.y, n.z, true);
    } else {
      n.swingAt = g.time;
      g.particles.tracer(mx, my, mz, x, y, z, 110);
      // A crossbow: no bang, only the string and the bolt going, heard close by.
      if (audio !== false && dist < 40) g.audio.simple(n.gun && n.gun.label === 'crossbow' ? 'crossbow' : 'swing', n.x, n.y, n.z);
    }
  }

  // Where a round goes after it leaves the gun: into the wall that stopped it, or, missing now and then, on into whatever is behind what
  // it was aimed at. It chips at what it hits like yours would: windows, buildings, cars, the road. Never a camp's own wall or gate, and
  // nothing inside a camp: they are not going to shoot their own place apart.
  roundLands(n, mx, my, mz, x, y, z, struck, rough = false) {
    const g = this.g, W = g.world, dx = x - mx, dy = y - my, dz = z - mz, d = Math.hypot(dx, dy, dz) || 1, ux = dx / d, uy = dy / d, uz = dz / d;
    // Every pane of glass on the way goes, the way yours do: a round does not slip through a window and leave it whole.
    for (let t = 0, k = 0; k < 6; k++) {
      const pane = W.raycast(mx + ux * t, my + uy * t, mz + uz * t, ux, uy, uz, d + .3 - t, false);
      if (!pane || !isGlassId(pane.id)) break;
      g.breakGlass(pane.x, pane.y, pane.z);
      t += pane.dist + .05;
      if (t >= d + .2) break;
    }
    let hit = struck;
    if (!hit && rand() < .28) hit = W.raycast(x, y, z, ux + (rand() - .5) * .06, uy + (rand() - .5) * .06, uz + (rand() - .5) * .06, 30, true);
    // A manhunt's covering fire is the exception: that goes into the buildings inside, though still never the wall or the gate.
    if (!hit) return;
    if (g.horde.inCamp(hit.x + .5, hit.z + .5, 4) && !(rough && g.horde.inCamp(hit.x + .5, hit.z + .5, -5))) return;
    // A rifle round chews a real piece out of brick and plaster, not a scratch.
    const broke = W.hit(hit.x, hit.y, hit.z, 3);
    if (Math.hypot(hit.x - g.player.x, hit.z - g.player.z) < 70) g.particles.debris(hit.x, hit.y, hit.z, hit.id, broke ? 5 : 2, 2, !!broke);
    if (broke) g.horde.nearDirty = true;
  }

  // People out on the streets know how to keep a bite from landing properly. And a crew you haven't met yet is still
  // there when you arrive: the dead can wear them down, but they don't get to finish them before you get there.
  bitten(n) {
    // Nothing on foot gets a bite into someone going past on a bike; stopped, a courier is still up on it and kicking.
    if (n.onBike && Math.abs(n.onBike.v) > 3) return;
    if (n.courier) { this.hurt(n, 3); return; }
    if (n.raider) {
      if (!n.aggro && n.hp < n.maxHp * .5) return;
      this.hurt(n, 1.5);
    } else if (n.evacuee) this.hurt(n, 35);
    else if (n.camp >= 0) {
      // Early on someone gets to you. By the end of a last stand nobody is coming.
      const d = this.g.campSim.desperation(this.g.campSim.state[n.camp]);
      this.hurt(n, 6 * (1 + d * 3));
    } else this.hurt(n, n.kind === 'roamer' || n.kind === 'follower' ? 3 : 6);
  }

  hurt(n, amount) {
    if (n.dead) return;
    if (n.kind === 'follower') amount *= 1 - CREW_ARMOUR[crewArmourTier(n)].cut;
    n.hp -= amount;
    if (n.hp <= 0) this.kill(n);
  }

  kill(n, byPlayer = false) {
    if (n.onBike) this.g.bikes.unseat(n, true);
    if (n.kind === 'wanderer' && n.fromCamp >= 0 && n.dest >= 0) this.g.director.diedOnRoad(n.fromCamp, n.dest);
    const g = this.g;
    n.dead = true;
    const contact = g.player.dlg?.contacts?.[contactId(n)];
    if (contact) contact.resident = false;
    if (n.camp >= 0 && n.kind !== 'raider') { const S = g.campSim.state[n.camp]; if (S && S.raid) S.raid.lost++; }
    if (n.kind === 'raider') {
      if (n.raidCamp !== undefined && g.campSim.state[n.raidCamp].raid) g.campSim.state[n.raidCamp].raid.killed++;
      if (n.raidCamp !== undefined && g.campSim.state[n.raidCamp].rec) g.campSim.state[n.raidCamp].rec.raiders++;
      g.jobs.onRaiderKilled(n);
      const boss = n.raider && n.raider.boss, gear = RAIDER_LOOT[n.weaponName] || [null, null];
      if (rand() < .75 || boss) g.addPickup(n.x, n.y + .4, n.z, { scrip: (boss ? 60 : 8) + Math.floor(rand() * (boss ? 120 : 34)) });
      if (rand() < .4) g.addPickup(n.x - .5, n.y + .4, n.z, { id: pickOf(['bandage', 'beans', 'smokes', 'water', 'scrap', 'parts', 'antibiotic']), count: 1 });
      if (gear[0] && rand() < .6) g.addPickup(n.x + .5, n.y + .4, n.z - .5, { id: gear[0], count: (gear[0] === 'ammo_shell' ? 3 : 8) + Math.floor(rand() * (gear[0] === 'ammo_shell' ? 7 : 22)) });
      if (gear[1] && (boss || rand() < (gear[1] === 'lmg' ? .06 : .1))) g.addPickup(n.x, n.y + .4, n.z + .5, { id: gear[1], count: 1 });
      if (n.grenades > 0 && rand() < .7) g.addPickup(n.x - .5, n.y + .4, n.z + .5, { id: 'grenade', count: n.grenades });
      if (boss) g.addPickup(n.x + .5, n.y + .4, n.z + .5, { id: pickOf(['riot', 'jacket', 'medkit', 'stim']), count: 1 });
    }
    g.horde.addBody(n.x, n.y, n.z, n.yaw, clothesOf(n), !!n.headless, 0, n.kid, lookOf(n));
    if (n.task && n.task.poi && n.task.poi.by === n) n.task.poi.by = null;
    const li = this.lost.indexOf(n);
    if (li >= 0) { this.lost.splice(li, 1); this.leaveVisit(n); g.ui.toast(`${n.name} is dead.`, 'bad', 7); }
    const fi = this.followers.indexOf(n);
    if (fi >= 0) {
      this.followers.splice(fi, 1); this.leaveVisit(n);
      this.crewRepAdd(-8);
      const mate = this.followers.find((m) => !m.dead);
      if (mate) this.crewSay(mate, pickOf([`We lost ${n.name.split(' ')[0]}. Over.`, `${n.name.split(' ')[0]} is gone. Over.`, `${n.name.split(' ')[0]} is down. Not getting up. Over.`]));
      else g.ui.toast(`${n.name} is dead.`, 'bad', 7);
    }
    // The bitten get back up. In a camp under attack, this is how it comes apart.
    if (n.kind !== 'vendor' && !byPlayer && !n.kid && rand() < .65) {
      const i = g.horde.spawnOne(n.x, Math.max(n.y, STREET_Y), n.z, 1);
      if (i >= 0) { g.horde.variant[i] = Math.floor(rand() * 192); if (n.camp >= 0) g.horde.siege[i] = n.camp + 1; }
    }
    if (n.kind !== 'raider' && (n.camp < 0 || rand() < .2)) g.addPickup(n.x, n.y + .4, n.z, { scrip: 6 + Math.floor(rand() * 30) });
    if (n.kind !== 'raider' && n.armed && rand() < .25) g.addPickup(n.x + .5, n.y + .4, n.z, { id: n.gun && (n.gun.sound === 'rifle' || n.gun.sound === 'lmg') ? 'ammo_rifle' : 'ammo_pistol', count: 8 + Math.floor(rand() * 18) });
    if (n.camp >= 0) {
      const s = this.camps[n.camp];
      const S = g.campSim.state[n.camp];
      s.npcs = s.npcs.filter((m) => m !== n);
      s.guards = s.guards.filter((m) => m !== n);
      if (n.kind === 'guard') {
        S.guards = Math.max(0, S.guards - 1);
        if (S.op) {
          if (S.op.gw !== undefined) S.op.gw = Math.max(S.guards, S.op.gw - 1);
          // Named when there is a moment to name them; otherwise they go into the next count of the fallen. Never once it is being abandoned.
          const gsec = g.campSim.now() * 1500;
          if (!S.evac && !(S.collapseT > 0) && gsec - (S.op.lossSaid ?? -1e9) > 25) {
            S.op.lossSaid = gsec;
            g.campSim.radio(g.layout.camps[n.camp], pickOf([`${n.name} is down. Somebody take that post.`, `We lost ${n.name}. Close up the gap.`, `${n.name} is gone. Keep shooting.`]));
          } else S.op.lossPend = (S.op.lossPend || 0) + 1;
        }
      }
      else if (n.kind === 'resident') S.folk = Math.max(0, S.folk - 1);
      if (n.part) {
        g.campSim.dead[n.part.id] = true;
        g.ui.toast(`${n.name} is dead.`, 'bad');
      }
      if (g.ui.dlgNpc === n && g.ui.modal === 'dialog') g.resume();
    }
  }

  // Everyone left in a fallen camp is dead or turned, and the gates hang open.
  campFell(c, refuge = null) {
    const st = this.camps[c.id];
    // Their patrols have nowhere to report back to. They are just people now.
    for (const n of this.list) {
      if (n.kind !== 'roamer' || n.factionId !== c.id + 1) continue;
      n.kind = 'wanderer';
      n.factionId = 0;
      n.title = `From ${c.name}`;
      n.dest = refuge ? refuge.id : -1;
      n.squad = null;
      n.fromCamp = c.id;
    }
    if (!st.active) return;
    // Whoever is still inside keeps running. The watch stays at their posts until nobody is looking.
    const exits = c.gates.map((q) => {
      const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
      return { ix: q.cx - ox * 12, iz: q.cz - oz * 12, ox: q.cx + ox * 18, oz: q.cz + oz * 18, to: refuge ? refuge.id : -1, from: c };
    });
    for (const n of st.npcs.slice()) {
      if (n.dead) continue;
      if (n.kind === 'guard' || n.kind === 'sentry') { n.leaving = true; n.aim = 0; continue; }
      if (!n.flee && exits.length) this.startFleeing(n, c, exits);
    }
    st.guards = [];
    for (const gate of st.gates) { gate.broken = true; gate.ruinOpen = true; }
  }

  // The watch of a camp that has fallen. They were never going to get down from there. Gone the next time you look away.
  offCamera(n, dp) {
    if (dp > 150) return true;
    const r = this.g.renderer, cam = r.camPos, f = r.camForward;
    const dx = n.x - cam[0], dy = n.y + 2 - cam[1], dz = n.z - cam[2], d = Math.hypot(dx, dy, dz) || 1;
    if ((dx * f[0] + dy * f[1] + dz * f[2]) / d < .35) return true;
    return !this.g.world.los(cam[0], cam[1], cam[2], n.x, n.y + 2, n.z);
  }

  // Does this camp want you dead? A grudge is local, but a bad enough name follows you everywhere.
  // Shooting on sight. Something done outside their wall gets the gate shut on you, but nobody opens fire over it.
  hostileCamp(id) {
    const P = this.g.player, b = P.bail && P.bail[id];
    if (b === 'banned') return true;
    if (b === 'out') return false;
    return b === 'in' || P.rep <= -30 || this.g.dialogue.standing(id) < -30;
  }

  // Killed their people inside their own wall, more than once: there is no paying for that. Never again.
  banned(id) { const P = this.g.player; return !!(P.bail && P.bail[id] === 'banned'); }

  // A settlement says what it has to say about you over its radio, from whoever speaks for it.
  campSays(id, text) {
    const g = this.g, c = g.layout.camps[id];
    if (!c) return;
    g.campSim.radio(c, text, g.campSim.speaker(c, 'operation'), true, true);
    // The civilian station passes it on, once, so people know to get indoors.
    const S = g.campSim.state[id];
    if (g.time - (S.civAlertT ?? -1e9) > 90) { S.civAlertT = g.time; g.campSim.civAlert(c, pickOf(['The siren is going. There is a shooter inside the wall. Get indoors, lock the door and stay off the streets.', 'Everyone off the streets. Guards are hunting someone inside the wall. Stay low and stay inside until the all-clear.'])); }
  }

  // Do you owe them? Then the gate is shut to you until it is paid, whether or not they are shooting.
  owesBail(id) {
    const P = this.g.player;
    return !!(P.bail && P.bail[id]) || P.rep <= -30 || this.g.dialogue.standing(id) < -30;
  }

  // --- Citizenship: the strong camps only let in people who have paid. -----------------------------------
  citizenFee(id) { return CITIZENSHIP[this.g.layout.camps[id].key] || 0; }

  // Is the gate open to you? A camp you started in is always home, and a fallen one has nobody left to check.
  admitted(id) {
    const g = this.g, P = g.player;
    return !this.citizenFee(id) || P.home === id || P.count(papersFor(g.layout.camps[id].key)) > 0 || g.campSim.state[id].status !== 'holding';
  }

  buyCitizenship(id) {
    const g = this.g, P = g.player, c = g.layout.camps[id];
    P.scrip -= this.citizenFee(id);
    P.gain(papersFor(c.key), 1);
    P.discovered[id] = true;
    g.audio.simple('coin');
    g.ui.banner(`${c.name}: Citizen`, `Your papers are in your pack. The gate opens for you now, until the day you die.`);
    g.saveGame();
  }

  // Inside the wall without papers. There is a moment to turn around; after that it costs you, and they open fire.
  // When the dead are coming through, nobody has time to check who you are.
  watchTrespass(within, dt) {
    const g = this.g, P = g.player;
    const id = within && P.alive && !this.admitted(within.id) ? within.id : -1;
    if (id < 0) {
      this.trespassT = 0; this.trespassCamp = -1;
      if (this.trespassing !== undefined && this.trespassing >= 0) g.ui.toast('You got out. They will remember it.', 'bad');
      this.trespassing = -1;
      return;
    }
    const S = g.campSim.state[id];
    if (S.inside > 5 || S.pool > 0 || S.breaches.length) { this.trespassing = -1; this.trespassT = 0; return; }
    if (this.trespassCamp !== id) {
      this.trespassCamp = id;
      this.trespassT = 0;
      g.ui.banner('Citizens only', `You have no papers for ${within.name}. Get out, before someone with a rifle notices.`);
    }
    this.trespassT += dt;
    if (this.trespassT > 7 && this.trespassing !== id) {
      this.trespassing = id;
      g.dialogue.addStanding(id, -20);
      g.ui.banner('Trespasser', `${within.name} is shooting at you.`);
      g.saveGame();
    }
  }

  // Taking the wall apart is a good way to get noticed. Only a camp that would have kept you out takes it personally.
  wallDamaged(x, z, weight = 1) {
    const g = this.g, c = g.horde.inCamp(x, z, 2);
    if (!c || this.admitted(c.id) || Math.max(c.x0 - x, x - c.x1, c.z0 - z, z - c.z1) < -4) return;
    const S = g.campSim.state[c.id];
    if (S.pool > 0 || S.breaches.length) return;
    const hits = this.wallHits || (this.wallHits = {});
    const was = hits[c.id] || 0;
    hits[c.id] = was + weight;
    if (was === 0) g.ui.toast(`${c.name} can see you doing that.`, 'bad');
    if (hits[c.id] >= 4) {
      hits[c.id] = .5;
      g.player.rep -= 3;
      g.dialogue.addStanding(c.id, -15);
      g.ui.banner('Breaking in', `${c.name} will not forget this. Their guns are on you if you come through.`);
    }
  }

  bailFor(id) {
    const c = this.g.layout.camps[id], P = this.g.player;
    return Math.round(c.folk * (BAIL_WEALTH[c.key] || 1) / 10) * 10 + ((P.bailExtra && P.bailExtra[id]) || 0);
  }

  // Seconds of play until they will take your money again (0: they will now).
  bailWait(id) {
    const P = this.g.player, until = P.bailLock && P.bailLock[id];
    return until ? Math.max(0, until - (this.g.stats.playSecs || 0)) : 0;
  }

  // Something more on the charge sheet while you already owe: the bail goes up, and after a killing they will not hear about money
  // for a good while. Shooting at a patrol sets it on you.
  bailOffence(home, extra, lock) {
    const g = this.g, P = g.player, c = g.layout.camps[home];
    P.bailExtra = P.bailExtra || {}; P.bailLock = P.bailLock || {};
    const base = Math.round(c.folk * (BAIL_WEALTH[c.key] || 1) / 10) * 10, add = Math.round(base * extra / 10) * 10;
    if (add > 0) P.bailExtra[home] = (P.bailExtra[home] || 0) + add;
    if (lock) P.bailLock[home] = Math.max(P.bailLock[home] || 0, (g.stats.playSecs || 0) + lock);
    if (add > 0 && g.time - (this.bailRaisedSaid ?? -99) > 20) {
      this.bailRaisedSaid = g.time;
      g.ui.toast(`${c.name} raised your bail to ${this.bailFor(home).toLocaleString('en-US')} spades.${lock ? ' They will not take it for a while.' : ''}`, 'bad');
    }
  }

  // Paid in full: the camp takes you back, and word gets round that you settled up.
  payBail(id) {
    const P = this.g.player;
    P.scrip -= this.bailFor(id);
    P.rep = Math.max(0, P.rep);
    P.campRep[id] = Math.max(0, P.campRep[id] || 0);
    delete P.grief[id];
    delete P.grief[-1];
    delete P.wanted[-1];
    if (P.bail) delete P.bail[id];
    if (P.bailExtra) delete P.bailExtra[id];
    if (P.bailLock) delete P.bailLock[id];
    this.warned = false;
    this.g.saveGame();
  }

  // People forget a stray shot in a minute or two. A patrol you shot at calms down eventually; a camp does not.
  coolGrudges(dt) {
    const P = this.g.player;
    for (const k in P.grief) {
      P.grief[k] -= dt * .025;
      if (P.grief[k] <= 0) delete P.grief[k];
    }
    for (const k in P.wanted) {
      P.wanted[k] -= dt;
      if (P.wanted[k] > 0) continue;
      delete P.wanted[k];
      P.grief[k] = 2;
      this.g.ui.toast('The patrols have stopped shooting at you.', 'bad');
    }
  }

  // Bullets go astray in a crowded fight, and people know it. A stray round near the dead or at a
  // breach is shrugged off. The same shots in a quiet street are not, and nor is hosing down the
  // same person with the dead all around. Enough of that and everyone with a gun turns on you.
  playerHit(n, dmg, behead = false) {
    if (n.dead) return;
    const g = this.g, P = g.player;
    // Shot off a moving bike: they come off, and it goes down wrecked.
    if (n.onBike) g.bikes.unseat(n, true);
    // Raiders are fair game, and nobody is keeping score.
    if (n.kind === 'raider') {
      // A crew going over a settlement's wall has its hands full: only the one you hit turns on you, and the rest keep at the wall.
      if (n.raidCamp !== undefined) { n.provoked = true; n.aggro = true; n.calm = false; }
      else {
        // Anywhere else, shot at, they have a score to settle: the whole crew turns on you, and the dead come second unless they are
        // right on top of them. One of them knows about you, so all of them do.
        if (!n.provoked) for (const m of this.list) if (m.kind === 'raider' && !m.dead && m.gang === n.gang) m.provoked = true;
        if (!n.aggro || n.calm) { n.calm = false; this.raiderAlert(n); }
      }
      // Tough enough to last against a camp full of cooks, and to take a few rounds from you: these are people who live by the gun.
      n.hp -= dmg * (n.raidCamp !== undefined ? 1.5 : .95);
      if (n.hp <= 0) { n.headless = behead; this.kill(n, true); }
      return;
    }
    const S = n.camp >= 0 ? g.campSim.state[n.camp] : null;
    // Already at war with you: they are trying to kill you, and every round counts. None of the forgiving below applies, siren or not.
    const home0 = n.camp >= 0 ? n.camp : n.factionId ? n.factionId - 1 : -1;
    if ((n.camp >= 0 && this.hostileCamp(n.camp)) || (n.camp < 0 && n.kind === 'roamer' && (P.wanted[-1] > 0 || (home0 >= 0 && this.hostileCamp(home0))))) {
      n.hp -= dmg * BODY_HIT * Math.max(n.bodyHp || 0, n.hp);
      if (n.hp <= 0) {
        n.headless = behead;
        this.kill(n, true);
        // The settlement keeps a count while it hunts you, and now and then says it out loud; and while you are barred, every one of
        // them puts the siren on again.
        if (n.camp >= 0) this.spreeCall(n.camp);
        if (n.camp >= 0 && this.banned(n.camp)) g.campSim.state[n.camp].huntT = Math.max(g.campSim.state[n.camp].huntT || 0, 90);
        // Still counting: enough of them dead inside their own wall and it is for good.
        if (n.camp >= 0 && !this.banned(n.camp) && g.horde.inCamp(n.x, n.z, 0)) {
          const now = g.stats.playSecs || 0, k = P.campKills || (P.campKills = {});
          k[n.camp] = (k[n.camp] || []).filter((t) => now - t < SPREE_WINDOW);
          k[n.camp].push(now);
          if (k[n.camp].length >= SPREE_KILLS) this.banPlayer(n.camp);
        }
      }
      return;
    }
    // On high alert, with the siren going or the dead inside, a round in the wrong place is not anybody's business: it is ignored.
    if (n.camp >= 0 && this.campPanic(g.layout.camps[n.camp]) >= .6) {
      if (g.time - (n.ffSaid ?? -99) > 6) { n.ffSaid = g.time; g.ui.floatSay(n, pickOf(['Watch your fire!', 'Other way!', 'Careful!']), 1.4); }
      return;
    }
    // The first stray round in a long while is let go: it finds a sleeve, a pack strap, a near miss, and they only shout. A slip of the
    // finger coming out of a menu should not cost a character. All of one shot (every pellet of it) goes the same way.
    const graceT = P.ffGraceT ?? -1e9;
    if (g.time - graceT > FF_GRACE || g.time - graceT < .06) {
      if (g.time - graceT > FF_GRACE) {
        P.ffGraceT = g.time;
        g.ui.floatSay(n, pickOf(['Hey! Watch it!', 'Whoa! Point that somewhere else!', 'That nearly had me!', 'Careful with that thing!']), 1.8);
      }
      return;
    }
    // Out in the streets everyone is shooting at something, and a round that goes astray is half expected.
    const outside = !g.horde.inCamp(n.x, n.z, 0);
    let close = 0;
    g.horde.forRadius(n.x, n.z, outside ? 24 : 16, () => { close++; });
    const fighting = close >= (outside ? 1 : 2) || !!(S && S.breaches.some((b) => Math.hypot(b.x - n.x, b.z - n.z) < 40));
    const ease = outside ? .45 : 1;
    // A person is a person, whatever their job. Weapon damage counts as a share of what a body can take: a few rounds to the chest, or one to the head.
    // That share comes off however much health this one has, since the camps' own fights run on different numbers.
    n.hp -= dmg * BODY_HIT * Math.max(n.bodyHp || 0, n.hp);
    // A shotgun's pellets are one shot, not eight.
    const now = g.time, sameShot = now - (n.lastHit ?? -99) < .05;
    if (!sameShot) n.hits = now - (n.lastHit ?? -99) < 15 ? (n.hits || 0) + 1 : 1;
    n.lastHit = now;
    // One round in a fight can be an accident. A third one on the same person is not.
    const deliberate = n.hits > (outside ? 3 : 2);
    if (n.hp <= 0) {
      if (!fighting || deliberate) {
        // What you did to a settlement's people is that settlement's business. Only killing someone who belongs nowhere gets around.
        const own = n.camp >= 0 ? n.camp : n.factionId ? n.factionId - 1 : -1;
        if (own >= 0) g.dialogue.addStanding(own, -18);
        else P.rep -= 10;
        this.crewRepAdd(-3);
        if (n.camp >= 0) this.campSays(n.camp, pickOf([`Shots inside the wall. ${n.name} is down. Somebody saw who did it.`, `${n.name} has been shot. We know who it was.`, `Man down by the ${pickOf(['market', 'square', 'lanes'])}. ${n.name}. The shooter is still inside.`]));
        else g.ui.toast(`You killed ${n.name}. People saw it.`, 'bad');
      }
      n.headless = behead;
      this.kill(n, true);
      // One of theirs dead at your hand, while you already owe them: the bail goes up by a good part again, and for four minutes or
      // so nobody of theirs will take your money. Their patrols come for you instead.
      const home = n.camp >= 0 ? n.camp : n.factionId ? n.factionId - 1 : -1;
      // Three of theirs dead at your hand inside their own wall in a few minutes, and it is not a misunderstanding any more: the siren
      // goes, and you are barred from the place for good.
      if (home >= 0 && !outside && !this.banned(home)) {
        const now = g.stats.playSecs || 0, k = P.campKills || (P.campKills = {});
        k[home] = (k[home] || []).filter((t) => now - t < SPREE_WINDOW);
        k[home].push(now);
        if (k[home].length >= SPREE_KILLS) { this.banPlayer(home); return; }
      }
      if (home >= 0 && this.owesBail(home) && (!fighting || deliberate)) {
        this.bailOffence(home, n.kid ? 1 : .35, 240);
        if (n.kind === 'roamer') P.wanted[-1] = Math.max(P.wanted[-1] || 0, 150);
      }
      this.addGrief(n, (fighting && !deliberate ? 1.5 * ease : 6) + (n.kid ? 4 : 0), outside);
      return;
    }
    if (!sameShot) {
      this.addGrief(n, (fighting && !deliberate ? .15 : 1) * ease, outside);
      const turned = n.camp >= 0 ? this.hostileCamp(n.camp) : P.wanted[-1] > 0;
      if (!turned && (!fighting || n.hits === 1)) g.ui.floatSay(n, fighting ? pickOf(['Watch your fire!', 'Careful! Friendly!', 'Other way!']) : n.hits >= 3 ? 'I mean it. Stop shooting me.' : 'Hey! Watch it!');
    }
  }

  addGrief(n, weight, outside = false) {
    const g = this.g, P = g.player, key = n.camp;
    const before = P.grief[key] || 0, now = before + weight;
    P.grief[key] = now;
    if (key < 0 && P.wanted[-1] > 0) { P.wanted[-1] = Math.max(P.wanted[-1], 60); return; }
    // A patrol reports back to the camp it came from.
    const home = key >= 0 ? key : n.factionId ? n.factionId - 1 : -1;
    if (key >= 0 && this.hostileCamp(key)) return;
    if (home >= 0 && P.bail && P.bail[home] && !(P.bail[home] === 'out' && !outside)) {
      // Already owing them, and at it again. A patrol shot at shoots back; and it all goes on the bill.
      if (key < 0) P.wanted[-1] = Math.max(P.wanted[-1] || 0, 75);
      this.bailOffence(home, weight * .02, 0);
      return;
    }
    if (before < 2.5 && now >= 2.5 && now < 5) { if (key >= 0) this.campSays(key, pickOf(['Whoever is shooting in there, put it down. Now.', 'Hold your fire inside the wall. Last warning.', 'We can see you. Lower the weapon.'])); else g.ui.toast('People are reaching for their guns. Put yours down.', 'bad'); }
    if (now < 5) return;
    const name = home >= 0 ? g.layout.camps[home].name : 'The patrol';
    P.grief[key] = 0;
    if (outside && home >= 0) {
      // Done outside the wall: nobody is shooting back, but the gate is shut to you until you pay up.
      P.bail[home] = 'out';
      g.dialogue.addStanding(home, -8);
      this.campSays(home, pickOf(['Gate crews, eyes up. Somebody out there has been shooting our people. Keep the gate shut to them.', 'Patrols, watch the roads. Someone out there just shot at our people.']));
      g.ui.banner('Wanted', `${name} has shut its gate to you. Bail is ${this.bailFor(home)} spades, at its Town Hall or to one of its patrols.`);
      g.saveGame();
      return;
    }
    if (home < 0) P.rep -= 12;
    if (key < 0) P.wanted[-1] = 90;
    if (home >= 0) { P.campRep[home] = Math.min(P.campRep[home] || 0, 0) - 20; P.bail[home] = 'in'; }
    if (home >= 0) {
      this.campSays(home, pickOf(['All guards, the shooter is still inside the wall. Find them.', 'We have a shooter inside. Guards, on them. Everyone else, get down.', 'Shooter in the lanes. Guards, take them.']));
      g.ui.banner('Wanted', `${name} will shoot you inside its wall. Bail is ${this.bailFor(home)} spades, at its Town Hall or to one of its patrols.`);
    } else g.ui.toast(`${name} is shooting back.`, 'bad');
    if (P.rep <= -30 && !this.warned) {
      this.warned = true;
      const near = g.horde.inCamp(P.x, P.z, 400) || g.layout.camps[P.home >= 0 ? P.home : 0];
      if (near) this.campSays(near.id, 'All stations, heads up. There is someone out there shooting up settlements. If they come to your gate, you know what to do.');
      g.ui.banner('Wanted everywhere', 'Every settlement will shoot you inside its wall. Their patrols will still take your bail.');
    }
    g.saveGame();
  }

  // A running count of the dead while a settlement hunts you: every five, though never more than once in twenty seconds.
  spreeCall(id) {
    const g = this.g, c = g.layout.camps[id], k = this.spreeDead || (this.spreeDead = {});
    const s = k[id] || (k[id] = { n: 0, said: 0, at: -1e9 });
    s.n++;
    if (s.n - s.said < 5 || g.time - s.at < 20) return;
    s.said = s.n - (s.n % 5); s.at = g.time;
    // No counting out loud: just how it sounds, getting worse, the longer it goes on.
    const n = s.n, tier = n >= 20 ? 3 : n >= 15 ? 2 : n >= 10 ? 1 : 0;
    this.campSays(id, pickOf([
      ['We have more people down. They are still inside.', 'More of ours on the ground. Somebody find them.', 'They have hit us again. Guards, where are you?', 'Still shooting. Everyone off the lanes.'],
      ['This is bad. Get the families off the streets, now.', 'They are going through us. Close in on them, all of you.', 'Too many down. Where is the watch?', 'Doors shut, lights off. Nobody goes outside.'],
      ['We cannot stop them. Get people out the back, anyone who can move.', 'It is a massacre in here. Every gun you have, now!', 'Someone answer me. Is anybody still out there?', 'We are losing people faster than we can count.'],
      ['God help us. Stay where you are. Do not come out.', 'There is nobody left on the lanes. Just stay down.', 'Whoever is still listening, hide. Just hide.', 'I can hear them out there still. Keep quiet. Keep down.'],
    ][tier]));
  }

  // A settlement with its siren going for you: hunting you, not just holding its posts.
  hunting(id) { const S = this.g.campSim.state[id]; return this.banned(id) && S.status === 'holding' && S.huntT > 0 && this.g.player.alive; }

  // Running at you through the lanes, the way they would walk anywhere in the place, until close enough to stand and shoot. Where you
  // are outside the wall, they come to the nearest inside it.
  huntStep(n, dt, dp) {
    const g = this.g, P = g.player, c = g.layout.camps[n.camp], H = n.hunt || (n.hunt = { t: 0 });
    if (dp < 9) { n.yaw = Math.atan2(P.x - n.x, P.z - n.z); n.state = n.aim > 0 ? 3 : 0; return true; }
    // Each of them works out a fresh way to you every second or so, ahead of everyone else's errands: the hunt does not wait its turn.
    if ((H.t -= dt) <= 0 || !H.path) {
      H.t = 1.2 + rand() * .6;
      const tx = Math.max(c.x0 + 3, Math.min(c.x1 - 3, P.x)), tz = Math.max(c.z0 + 3, Math.min(c.z1 - 3, P.z));
      H.path = this.findPath(c, n.x, n.z, tx, tz);
      H.i = H.path && H.path.length > 2 ? 2 : 0;
      if (!H.path) return false;
    }
    if (H.i >= H.path.length) { n.state = n.aim > 0 ? 3 : 0; return true; }
    const tx = H.path[H.i], tz = H.path[H.i + 1], dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz), step = 3.6 * dt;
    if (d <= step) { n.x = tx; n.z = tz; H.i += 2; } else { n.x += dx / d * step; n.z += dz / d * step; }
    if (!(n.aim > 0) && d > .01) n.yaw = Math.atan2(dx, dz);
    n.phase += step * 2.1;
    n.state = n.aim > 0 ? 3 : .7;
    n.y = STREET_Y;
    return true;
  }

  // Barred for good: the siren goes and stays on a good while, and the settlement says so.
  banPlayer(id) {
    const g = this.g, P = g.player, c = g.layout.camps[id], s = g.campSim.state[id];
    P.bail[id] = 'banned';
    this.crewRepAdd(-12);
    if (P.bailExtra) delete P.bailExtra[id];
    if (P.bailLock) delete P.bailLock[id];
    P.campRep[id] = Math.min(P.campRep[id] || 0, 0) - 40;
    P.grief[id] = 0;
    if (s) s.huntT = 90;
    this.campSays(id, pickOf(['Siren! We have a killer inside the wall. All guards, find them.', `Everyone inside! There is a shooter loose in ${c.name.replace(/\.$/, '')}. Guards, take them down.`]));
    g.ui.banner('Wanted for murder', `${c.name} will never take you back. Its guards will shoot on sight.`);
    g.saveGame();
  }

  // Someone fired inside the wall. People notice.
  firedInCamp() {
    if (this.shotsBark > 0) return;
    const here = this.g.horde.inCamp(this.g.player.x, this.g.player.z, 0);
    if (here && this.campPanic(here) >= .6) return;
    const P = this.g.player;
    let near = null, bd = 18;
    for (const n of this.list) {
      if (n.camp < 0 || n.kind === 'guard' || n.state === 7) continue;
      const d = Math.abs(n.x - P.x) + Math.abs(n.z - P.z);
      if (d < bd) { bd = d; near = n; }
    }
    const onWall = P.y > STREET_Y + 3;
    const S = near ? this.g.campSim.state[near.camp] : null;
    if (near && !onWall && !(S && (S.drawing || S.inside > 0))) { this.shotsBark = 7; this.g.ui.floatSay(near, pickOf(COMMON_BARKS.shots)); }
  }

  // Which camp someone defends, if they are one of its guards, its sentries or one of its patrols. -1 otherwise.
  defenderCamp(n) {
    if (n.kind === 'guard' || n.kind === 'sentry') return n.camp ?? -1;
    if (n.kind === 'roamer' && n.factionId && n.squad && n.squad.camp) return n.factionId - 1;
    return -1;
  }

  // What the people holding the wall say among themselves about how it is going: the operation dragging on past what they were
  // told, the friends they have lost, holes in the wall, the size of what is coming, the ammunition, and the people who decided
  // all this. Grumbling more than anything. After it is over, how it went. Nothing to say on a quiet day: then it is the usual talk.
  defenderLine(n) {
    const id = this.defenderCamp(n);
    if (id < 0) return null;
    const g = this.g, sim = g.campSim, S = sim.state[id], c = g.layout.camps[id];
    if (S.status !== 'holding') return null;
    const op = S.op, lines = [], add = (w, list) => { for (const l of list) lines.push([w, l]); };
    const lore = LORE[c.key], boss = lore && lore.cast.find((m) => m.role === 'leader'), bossName = boss && !sim.dead[boss.id] ? boss.name.split(' ')[0] : 'the Town Hall';
    const start = c.guards.length || 1, lost = Math.max(0, Math.round(start - S.guards)), share = lost / start;
    const side = (b) => ({ N: 'north', S: 'south', E: 'east', W: 'west' }[b.side] || 'far');
    if (op) {
      const d = sim.opDayOf(op), mag = Math.round(op.mag || 1);
      if (d.over) {
        const over = d.day - d.predict;
        add(3, [`Day ${d.day}. They told us ${d.predict}. Somebody up there can't count.`, `This was meant to be over ${over === 1 ? 'yesterday' : `${over} days ago`}.`, `"${d.predict === 1 ? 'One day' : `${d.predict} days`}," they said. Look at us.`, 'Every day past their estimate is another day of this. Who signs off on these numbers?', `${bossName} promised this would be quick. ${bossName} isn't up here.`, 'We are overextended and everybody knows it except the people giving the orders.', 'How long can we keep this up? Honestly?']);
      } else if (d.day > 1) add(1, [`Day ${d.day} of ${op.name}. Feels like a month.`, 'Nobody has slept properly since this started.']);
      if (mag >= 7) add(2, ['I have never seen this many. Never.', 'There is no end to them. Look at that street.', `Magnitude ${mag}. Remember when a five was a bad night?`, 'If they all come at once, this wall is paper.']);
      else if (mag >= 5) add(1, ['They keep coming. Every time I look up, more of them.', 'Keep your eyes on the street, not on me.']);
      if (S.locked) add(1, ['Gates are shut and we are the ones left out on the wall. Lovely.', 'Locked in with them outside. Feels safe until you think about it.']);
      add(.4, [`Operation ${op.name}. Who even picks these names?`, 'Somebody tell me the Town Hall is paying for this in more than spades.']);
    }
    if (share > .4) add(3, [`${lost} of us gone off this wall. Who's telling their families?`, 'I don\'t know half the faces up here any more. The ones I knew are dead.', 'They keep sending us up and we keep coming down in bags.', `We should have pulled back to the inner yard. ${bossName} wouldn't hear it.`, 'Holding the whole perimeter with this few is madness. Everybody can see it.']);
    else if (share > .15) add(2, [`We've lost ${lost} already. ${lost} people I'd have trusted with my life.`, 'Another empty spot on the wall. You stop learning names after a while.', 'Whose idea was it to hold every metre of this wall with half the people?']);
    if (S.breaches.length) add(3, [...S.breaches.map((b) => `There's a hole on the ${side(b)} and they want us standing here?`), 'If they plug one more hole with people instead of planks, I quit.', 'Breach. Of course. Of course there is.']);
    if (S.ammo < 35) add(2, [`We are down to ${Math.round(S.ammo)} percent on ammunition. Make every one count.`, 'Count your rounds. Nobody is bringing more.', `${bossName} traded away crates we needed. I said so at the time.`]);
    if (S.postBroken) add(1, ['No siren. If they get in, we will hear it from the screaming.']);
    if (!op && S.lastOp && sim.now() < S.lastOp.until) {
      const L = S.lastOp;
      add(2, [`We held ${L.name}. Barely.`, L.peak >= 5 ? `Peak magnitude ${L.peak}. I'll be hearing them in my sleep for a month.` : 'Quieter than I expected. Not complaining.', L.lost ? `${L.lost} dead, and they're calling it a success.` : 'Nobody lost. I didn\'t think I would ever say that.', L.predict && L.days > L.predict ? `${L.days} days, for a ${L.predict}-day operation. Next time I'll believe them when I see it.` : `Done in ${L.days === 1 ? 'a day' : `${L.days} days`}. For once the Town Hall had it right.`, 'Get some sleep while you can. It will come back.']);
    }
    if (!lines.length) return null;
    // Weighted: the worse something is, the more of the talk it is.
    let sum = 0;
    for (const [w] of lines) sum += w;
    let r = rand() * sum, pick = lines[0][1];
    for (const [w, l] of lines) { r -= w; if (r <= 0) { pick = l; break; } }
    return sim.swear(pick, sim.tension(c, S));
  }

  ambientBark(n) {
    // On the wall or out on patrol, with something going on: that is what they talk about.
    const talk = rand() < .75 ? this.defenderLine(n) : null;
    if (talk) { this.bark(n, talk, 30); return; }
    const lore = n.campKey ? LORE[n.campKey] : null;
    const act = n.task && n.arrived ? ACTIVITY_BARKS[n.task.kind] : null;
    let pool;
    if (n.kid) pool = ACTIVITY_BARKS.kid;
    else if (act && rand() < .6) pool = act;
    else if (n.kind === 'guard') pool = lore && rand() < .25 ? lore.barks.guard : COMMON_BARKS.guard;
    else pool = lore && rand() < .25 ? lore.barks.folk : COMMON_BARKS.folk;
    const line = this.freshLine(pool, true);
    if (line) this.bark(n, line, 30);
  }

  // How frightened a camp is, 0 to 1: the siren, holes in the wall, the dead inside, the gates locked, a huge attack.
  campPanic(c) {
    const sim = this.g.campSim, S = sim.state[c.id];
    if (S.status !== 'holding') return 0;
    // A killer loose inside the wall: as bad as it gets, whichever siren you happen to be hearing.
    if (this.hunting(c.id)) return 1;
    let p = 0;
    if (sim.alarm === c) p = sim.alarmLevel >= 1 ? 1 : .6;
    if (S.breaches.length) p = Math.max(p, .5 + Math.min(.4, S.breaches.length * .15));
    if (S.inside >= 30) p = Math.max(p, .85);
    if (S.locked) p = Math.max(p, .45);
    if (S.op && (S.op.mag || 1) >= 6) p = Math.max(p, .35 + ((S.op.mag || 1) - 6) * .1);
    return Math.min(1, p);
  }

  // Whoever this person is in the middle of a conversation with: you, or in co-op another player. They stop and face them.
  talkerOf(n) {
    const g = this.g;
    if (g.ui.dlgNpc === n && g.ui.modal === 'dialog') return g.player;
    return g.coop ? g.coop.talkerOf(n) : null;
  }

  bark(n, text, range) {
    if (!n) return;
    const P = this.g.player;
    if (Math.hypot(n.x - P.x, n.z - P.z) > range) return;
    this.barkGlobal = 2 + rand() * 1.5;
    this.g.ui.floatSay(n, text);
  }

  raycast(ox, oy, oz, dx, dy, dz, maxT) {
    let best = null;
    const a = dx * dx + dz * dz;
    if (a < 1e-5) return null;
    for (const n of this.list) {
      if (n.dead) continue;
      // Asleep, someone is not stood up at the foot of the bed but lying back along it, the way they are drawn: tested as that.
      if (n.state === 7) {
        const t = this.lyingHit(n, ox, oy, oz, dx, dy, dz, maxT);
        if (t !== null && (!best || t < best.t)) best = { t, n, hx: ox + dx * t, hy: oy + dy * t, hz: oz + dz * t };
        continue;
      }
      const ax = n.x - ox, az = n.z - oz;
      const t = Math.max(0, (ax * dx + az * dz) / a);
      if (t > maxT) continue;
      const hx = ox + dx * t, hz = oz + dz * t;
      const d2 = (hx - n.x) * (hx - n.x) + (hz - n.z) * (hz - n.z);
      if (d2 > .3) continue;
      const hy = oy + dy * t;
      if (hy < n.y || hy > n.y + (n.kid ? 1.9 : 2.8)) continue;
      if (!best || t < best.t) best = { t, n, hx, hy, hz };
    }
    if (best) { const r = best.n; r.t = best.t; r.hx = best.hx; r.hy = best.hy; r.hz = best.hz; return r; }
    return null;
  }

  // Where along the ray it first meets someone lying down: a box from their feet back to their head, as wide as a person and from the
  // mattress to a little over them, so the pillow end, the blanket and the bit of them in between all count. Null if it misses.
  lyingHit(n, ox, oy, oz, dx, dy, dz, maxT) {
    const yaw = n.ys ?? n.yaw ?? 0, bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    const LEN = n.kid ? 1.9 : 2.75, HALF = n.kid ? .4 : .5, lo = n.y - .15, hi = n.y + 1.35;
    // Not anywhere near: not worth walking the ray.
    const cx = n.x + bx * LEN / 2, cz = n.z + bz * LEN / 2;
    if ((cx - ox) ** 2 + (cz - oz) ** 2 > (maxT + LEN) ** 2) return null;
    for (let t = 0; t <= maxT; t += .05) {
      const px = ox + dx * t - n.x, py = oy + dy * t, pz = oz + dz * t - n.z;
      if (py < lo || py > hi) continue;
      const along = px * bx + pz * bz, side = px * bz - pz * bx;
      if (along >= -.25 && along <= LEN && Math.abs(side) <= HALF) return t;
    }
    return null;
  }

  // Looking at someone's goods is near enough to looking at them, as long as you are standing at their counter.
  acrossCounter(o, f) {
    let best = null, bd = .82;
    for (const n of this.list) {
      if ((n.kind !== 'vendor' && n.kind !== 'clerk') || n.dead) continue;
      const dx = n.x - o[0], dz = n.z - o[2], d = Math.hypot(dx, dz);
      if (d > 4 || d < .1) continue;
      const dot = (dx * f[0] + dz * f[2]) / d;
      if (dot > bd) { bd = dot; best = n; }
    }
    return best;
  }

  lookAt(o, f, range, maxT) {
    const h = this.raycast(o[0], o[1], o[2], f[0], f[1], f[2], Math.min(range, maxT + .5));
    return h && h.t <= range ? h : null;
  }

  draw() {
    const g = this.g, A = g.actors, cam = g.renderer.camPos, fwd = g.renderer.camForward;
    const fl = Math.hypot(fwd[0], fwd[2]) || 1, nx = fwd[0] / fl, nz = fwd[2] / fl;
    // Out under the sky in the rain, people soak through, quicker the harder it comes down. Under a roof, or once it stops, they slowly dry.
    const w = g.weather, map = g.rainMap, now = g.time, wdt = Math.min(.25, now - (this.wetClock ?? now));
    this.wetClock = now;
    for (const n of this.list) {
      if (n.dead) continue;
      const top = map ? map.at(n.x, n.z) : -1, open = top < 0 ? true : top < n.y + 2.2;
      const abed = n.state === 7 || (n.arrived && n.task && n.task.kind === 'sleep');
      const want = open && !abed ? w.rain : 0;
      // Indoors they dry off in a minute or so rather than dripping on the floor for the rest of the evening.
      n.wet = n.wet === undefined ? want : n.wet + (want - n.wet) * Math.min(1, wdt / (want > n.wet ? 18 : abed ? 6 : open ? 160 : 35));
      n.underRoof = !open;
      const dx = n.x - cam[0], dz = n.z - cam[2], d2 = dx * dx + dz * dz;
      if (d2 > 300 * 300) continue;
      if (dx * nx + dz * nz < -6) continue;
      // Bits of the last instance float: 0 headless, 1-4 weapon, 5 child, 6+ faction.
      const faction = plainly(n) ? 0 : n.camp >= 0 ? n.camp + 1 : (n.factionId || 0);
      const lit = n.torchLit === this.frameN ? (n.kind === 'raider' ? 2048 : n.coolTorch ? 3072 : 1024) : 0;
      // Up and ready: a torch on the gun, or a gun fired in the last few seconds. Held up, it is sent the angle it points at, kicked up for
      // an instant by each shot. 42 of 63 is level.
      const ready = n.weaponId > 0 && n.weaponId < 8 && n.readyT > now;
      let q = 42;
      if (lit || ready || n.state === 3) {
        const kick = n.shotAt !== undefined ? Math.max(0, 1 - (now - n.shotAt) / .14) * (n.weaponId === 3 || n.weaponId === 5 ? .2 : .1) : 0;
        q = Math.max(0, Math.min(63, Math.round(((n.pitchA || 0) + kick + .8) / 1.2 * 63)));
      }
      // Put away: in bed, at work round the settlement (the bench, the garden, the class, a seat by the fire), or behind a counter, as
      // long as nothing is happening. The moment there is trouble, or they have just been shooting, it is back in their hands.
      const cranking = n.crankT > now;
      const job = (n.arrived && n.task && STOW_TASKS[n.task.kind]) || cranking;
      const calm = !n.alarmed && !n.threat && !n.flee && !n.fighting && !(n.busyT > 0) && !ready && !lit && n.state !== 3;
      const stowed = abed || cranking || (calm && n.camp >= 0 && (n.kind === 'resident' ? !!job : n.kind === 'vendor' || n.kind === 'clerk'));
      // On the way to a job with something in their arms (and the gun slung to have them free).
      const carry = calm && !n.kid && !n.onBike && n.kind === 'resident' && n.camp >= 0 && !n.arrived && n.task && (n.state === .7 || n.state === 0) ? carryOf(n) : 0;
      const wid = stowed || carry ? 0 : n.weaponId;
      const extra = wid * 2 + (n.kid ? 32 : 0) + faction * 64 + lit + Math.min(7, Math.round(n.wet * 8)) * 4096 + q * 32768 + (ready ? 2097152 : 0);
      // A blade or a bat is swung, not pointed: from the moment of the blow, the shader is told how far through the swing they are.
      let st = cranking && n.aim <= 0 ? 6 : n.state || 0;
      // Sat with their guitar and nothing else going on: playing it (ACTOR_VS, state 5.25).
      if (st === 5 && !wid && calm && playingGuitar(n)) st = 5.25;
      if (wid >= 8 && (st === 3 || n.swingAt !== undefined) && st !== 7 && st !== 5 && st !== 5.5) {
        const s = n.swingAt !== undefined ? .22 + (now - n.swingAt) / .5 : 1;   // the blow lands as the swing comes down
        if (s >= 0 && s < 1) st = 9 + s * .99;
        else if (st === 3) st = 0;
      }
      const phase = calm && !wid && !cranking && !n.onBike && d2 < 50 * 50 &&
        (st === 0 || st === 4 || st === 5 || st === 6 || st === 6.5) &&
        (n.kind === 'resident' || n.kind === 'vendor') && !this.talkerOf(n)
        ? civilianPhase(n, now, w.rain) : n.phase;
      A.push(d2 < 50 * 50 ? 0 : 1, n.x, n.y, n.z, n.ys, n.onBike ? n.onBike.lean || 0 : phase, st, clothesOf(n), extra, lookOf(n) + carry * 4194304);
    }
  }

  // Something heard: half the time word of the places nearest, as it really stands; otherwise one of the things everybody says.
  rumor(n) { return (rand() < .5 && wordFrom(this.g, n)) || pickOf(RUMORS); }
}

// What a courier run carries, and why it cannot go any other way.
const COURIER_CARGO = [
  { what: 'a case of antibiotics', why: '{to} has a fever going through the bunks and nothing to treat it with. We have a little to spare, if it gets there this week.' },
  { what: 'seed potatoes and the trade ledger', why: 'The planting at {to} failed. We owe them for the winter, and this squares it.' },
  { what: 'a radio valve and a soldering kit', why: 'The set at {to} has been dead for days. Without it, nobody hears them if something comes.' },
  { what: 'letters', why: 'A bag of letters, both ways. Half the people here have someone at {to}, and the radio is no place to say most of it.' },
  { what: 'rifle rounds', why: '{to} asked for ammunition after their last bad night, and they will pay for it in fuel. A loud load to carry, so it goes quickly.' },
  { what: 'a surgeon’s kit', why: '{to} has someone who can use it and nothing to use. We have the kit and nobody who can.' },
  { what: 'a sealed packet for their council', why: 'Something {from} wants {to} to read before anyone else does. Nobody here will say what.' },
  { what: 'insulin, packed in ice', why: 'It has to reach {to} before the ice goes. That is the whole job.' },
];
const sideWord = (k) => ({ N: 'north', E: 'east', S: 'south', W: 'west' })[k] || 'main';
const COURIER_RIDE = ['Keep up. We do not stop for stragglers.', 'Stay in the line. If we stop, you stop.', 'Lights on if it gets dark. We go when I say.', 'Road is clear as far as we know. That is not very far.'];

// --- Jobs --------------------------------------------------------------------------------------
// How close counts as having got to a job, for its first step: a cull counts its kills this far out, and a crew is found once it is seen.
const REACH = { kill: 70, fetch: 35, hold: 30, bounty: 120 };

export class Jobs {
  constructor(game) {
    this.g = game;
    this.offers = {};
    this.offerDay = {};
    this.active = [];
    this.nextId = 1;
  }

  offersFor(campId) {
    if (this.offerDay[campId] !== this.g.day) {
      this.offerDay[campId] = this.g.day;
      const c = this.g.layout.camps[campId];
      // The day's run of each kind of work, and then a second, harder run of the same: further out, more to do, better paid. For
      // whoever wants the hard end of the board before the board would have got round to offering it.
      const types = ['kill', 'fetch', 'hold', 'bounty'];
      // No two on the same board under the same name.
      const list = [], seen = new Set();
      for (const harder of [0, .3]) for (const t of types) {
        let job = this.make(c, t, harder);
        for (let k = 0; k < 6 && seen.has(job.title); k++) job = this.make(c, t, harder);
        seen.add(job.title);
        list.push(job);
      }
      this.offers[campId] = list;
    }
    return this.offers[campId];
  }

  make(c, type, harder = 0) {
    const g = this.g, L = g.layout;
    let x = c.cx, z = c.cz;
    // Someone new to a camp gets errands, not expeditions, and is paid partly in what they lack.
    const green = g.player.loadout !== 'veteran' && g.dialogue.standing(c.id) < 10;
    // How far along you are with this kind of work: the jobs you have done anywhere, and how well this town knows you. The board grows
    // with you, a little at a time: the first jobs are round the corner from the wall, and the ones after them go further out, ask for
    // more, and pay for it. Each offer on a board sits somewhere near that line, a bit either side, so there is a choice.
    const prog = Math.max(0, Math.min(1, (g.stats.jobs + Math.max(0, g.dialogue.standing(c.id)) / 6) / 32));
    const p = Math.max(0, Math.min(1, prog + harder + (rand() - .5) * .3));
    // Measured from the wall. Raiders keep well clear of a wall full of rifles, so a bounty starts further out than the rest; a cull
    // needs to be far enough out that there is something left to cull. Most of how hard a job is, is how far it is.
    const near = (type === 'bounty' ? 80 : type === 'kill' ? 45 : 35) + p * 300, far = near + 50 + p * 220;
    const hx = (c.x1 - c.x0) / 2, hz = (c.z1 - c.z0) / 2;
    for (let t = 0; t < 120; t++) {
      const a = rand() * 6.283, ca = Math.cos(a), sa = Math.sin(a);
      const out = near + rand() * (far - near) + t;
      const r = Math.min(hx / (Math.abs(ca) + .001), hz / (Math.abs(sa) + .001)) + out;
      const nx = Math.floor(c.cx + ca * r), nz = Math.floor(c.cz + sa * r);
      if (nx < 4 || nz < 4 || nx >= WX - 4 || nz >= WZ - 4) continue;
      const gd = L.ground[nz * WX + nx];
      if ((gd === G.ROAD || gd === G.PLAZA) && !g.horde.inCamp(nx, nz, 40)) { x = nx; z = nz; break; }
    }
    const dist = Math.max(c.x0 - x, x - c.x1, c.z0 - z, z - c.z1);
    const place = L.describe(x, z);
    const where = place.cross ? `${place.cross}, ${place.district}` : place.district;
    // Who put it on the board, and the words for it: named for the street or the thing, and a reason of its own.
    const cast = (LORE[c.key] ? LORE[c.key].cast : []).filter((m) => m.role !== 'leader');
    const poster = cast.length ? pickOf(cast) : null;
    const area = place.district.split(' · ')[0], street = place.cross ? place.cross.split(' & ')[0] : '';
    const dir = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][Math.round(Math.atan2(z - c.cz, x - c.cx) / (Math.PI / 4) + 8) % 8];
    const words = (extra) => jobText({ r: rand, type, street, area, place: place.cross || area, dir, camp: c.name.replace(/\.$/, ''), campName: c.name, poster: poster ? (poster.name.split(' ').find((w) => !/\.$/.test(w)) || poster.name) : 'the clerk', ...extra });
    // Pay is for the work: so much for every block of the way out (and back), and so much for what has to be done there. A job round the
    // corner pays about what a shift on the wall does; a long way out into the city, with a lot to do, pays several times that.
    const base = 25 + dist * .42;
    let job;
    if (type === 'kill') {
      const n = Math.round(10 + p * 45 + rand() * (8 + p * 12));
      const t = words({ n });
      job = { type, title: t.title, steps: t.steps, need: n, got: 0, reward: Math.round(base + n * 2), desc: t.desc, where };
    } else if (type === 'fetch') {
      const t = words({});
      job = { type, title: t.title, steps: t.steps, cache: t.cache, reward: Math.round(base * 1.3 + 15), desc: t.desc, where };
    } else if (type === 'bounty') {
      const gang = Math.max(2, Math.min(11, Math.round(2.5 + p * 6.5 + (rand() - .3) * 2.2)));
      const boss = pickOf(RAIDER_NAMES);
      const t = words({ boss, gang });
      job = { type, title: t.title, steps: t.steps, boss, gang, left: gang, spawned: false, reward: Math.round(base * 1.1 + gang * 38), desc: t.desc, where };
    } else {
      const t = words({ time: 40 });
      job = { type, title: t.title, steps: t.steps, time: 40, held: 0, reward: Math.round(base * 1.35 + 20), desc: t.desc, where };
    }
    // The far end of the board (its harder run of offers) is not one-person work: the camp will not send you out there alone.
    job.crewNeed = !harder ? 0 : p >= HARD_CREW[1] ? 2 : p >= HARD_CREW[0] ? 1 : 0;
    if (job.crewNeed) job.desc += ` Not alone: take ${job.crewNeed === 1 ? 'someone' : `at least ${job.crewNeed} people`} with you.`;
    job.id = this.nextId++;
    job.x = x; job.z = z;
    job.site = [x, z];
    job.y = STREET_Y;
    job.campId = c.id;
    job.status = 'offer';
    if (poster) job.poster = `${poster.name}, ${poster.title}`;
    job.hard = harder > 0;
    job.dir = dir;
    job.bonus = green
      ? pickOf(['ammo_pistol', 'bandage', 'medkit', 'jacket', 'ammo_shell', 'pistol', 'shotgun', 'backpack'])
      : rand() < .35 ? ['medkit', 'grenade', 'antibiotic', 'dynamite', 'ammo_rifle'][Math.floor(rand() * 5)] : null;
    return job;
  }

  accept(job) {
    job.status = 'active';
    this.active.push(job);
    this.took(job);
    const o = this.offers[job.campId];
    if (o) o.splice(o.indexOf(job), 1);
    this.g.ui.toast(`Commission accepted: ${job.title}`);
    this.refreshCrowds();
  }

  // Changing your mind costs you a little with whoever asked, and nothing else. A personal favour can be picked up again.
  // You tell the group what you have taken on, and a line of what it is.
  took(job) {
    const g = this.g, N = g.npcs, crew = N.followers.filter((f) => !f.dead);
    // (In co-op the group is the other players too, so it is said even with no companions to answer.)
    if (!job || !(crew.length || g.coop)) return;
    const c = job.campId >= 0 ? g.layout.camps[job.campId] : null, name = c ? c.name.replace(/\.$/, '') : '';
    const first = String(job.desc || '').split(/(?<=\.)\s/)[0];
    const brief = first && first.length <= 120 ? ` ${first}` : '';
    N.crewType(`Took on ${job.title}${c && !job.title.includes(c.name) ? ` for ${name}` : ''}.${brief} Over.`,
      () => { if (crew.length) N.crewReply(pickOf(crew), N.crewPick(['Copy. Lead the way. Out.', 'Roger. We are with you. Out.', 'Sounds like work. Out.', 'Copy that. Out.'])); });
  }

  abandon(job) {
    const g = this.g, P = g.player;
    const i = this.active.indexOf(job);
    if (i < 0) return;
    this.active.splice(i, 1);
    logQuest(g, job, 'left');
    if (job.favour && job.campId >= 0) {
      for (const m of LORE[g.layout.camps[job.campId].key].cast) {
        const t = (m.topics || []).find((q) => q.job === job.favour);
        if (t) delete P.dlg.flags[`seen_${m.id}_${t.id}`];
      }
      delete P.dlg.flags[`${job.favour}_done`];
    }
    // Saying yes earns nothing; doing it does. Walking away from something you said you would do costs you with them, and a contract
    // you signed for costs more than an errand you picked off the board.
    const contract = job.type === 'patrol' || job.type === 'night';
    if (job.type !== 'defend' && job.type !== 'defended' && job.type !== 'migrate' && job.type !== 'visit' && job.type !== 'settle' && job.campId >= 0) {
      g.dialogue.addStanding(job.campId, contract ? -5 : -3);
      P.rep = Math.max(-100, P.rep - (contract ? 3 : 2));
    }
    g.ui.toast(`Abandoned: ${job.title}`);
    const crew = g.npcs.followers.filter((f) => !f.dead);
    if (crew.length || g.coop) g.npcs.crewType(`Dropping ${job.title}. We are done with that one. Over.`, () => { if (crew.length) g.npcs.crewReply(pickOf(crew), g.npcs.crewPick(['Copy. Out.', 'Fair enough. Out.', 'Their loss. Out.', 'Understood. Moving on. Out.'])); });
    // Walking out on a contract breaks it. You still get the same bonus for your kills as anyone who helps.
    if (job.type === 'defend') {
      const s = g.campSim.state[job.campId], c = g.layout.camps[job.campId];
      if (s.op && !job.pending) {
        g.dialogue.addStanding(job.campId, -5);
        P.rep = Math.max(-100, P.rep - 3);
        const back = this.commission(c, s.op);
        back.kills = job.kills || 0;
      }
    }
    this.refreshCrowds();
    g.saveGame();
  }

  // Walking away from a wall that has failed, towards one that hasn't yet.
  // Somebody else's people on the road: walk with them, get them there, and the camp that takes them in pays for it.
  startMigrate(from, to, escort = false) {
    if (!to || this.active.some((a) => a.type === 'migrate' && (a.fromId === from.id || (!escort && !a.escort)))) return;
    this.active.push(escort ? {
      id: this.nextId++, type: 'migrate', escort: true, campId: to.id, fromId: from.id, title: `See ${from.name}'s people to ${to.name}`,
      desc: `${from.name} has fallen. Everyone who got out is on the road to ${to.name}, through whatever lies between. Walk with them, keep them alive, and ${to.name} will pay when you get there.`,
      reward: 320, status: 'active', x: to.cx, z: to.cz, y: STREET_Y,
    } : {
      id: this.nextId++, type: 'migrate', campId: to.id, fromId: from.id, title: `Get to ${to.name}`, desc: `${from.name} is gone. Find a group: everyone who got out is meeting up and making for ${to.name} together. They may take you in.`,
      reward: 0, status: 'active', x: to.cx, z: to.cz, y: STREET_Y,
    });
    this.g.ui.toast(`New objective: ${this.active[this.active.length - 1].title}`, 'good');
  }

  // A favour for someone who is not around any more isn't owed to anyone.
  campFell(c) {
    const g = this.g;
    delete this.offers[c.id];
    delete this.offerDay[c.id];
    for (let i = this.active.length - 1; i >= 0; i--) {
      const j = this.active[i];
      if ((j.type === 'night' || j.type === 'patrol') && j.campId === c.id) {
        this.active.splice(i, 1);
        logQuest(g, j, 'failed', `${c.name.replace(/\.$/, '')} fell.`);
        g.ui.toast(j.earned ? `The ${SPADE} ${j.earned.toLocaleString('en-US')} you had earned on contract went with ${c.name.replace(/\.$/, '')}.` : `${j.title}: there is no wall left to work.`, 'bad');
      } else if (j.type === 'defend' && j.campId === c.id) {
        this.active.splice(i, 1);
        logQuest(g, j, 'failed', `${c.name.replace(/\.$/, '')} fell.`);
        if (j.pending) g.ui.toast(`${j.title}: there is nothing left to sign for.`, 'bad');
      } else if (j.type === 'defended' && j.campId === c.id) {
        this.active.splice(i, 1);
        logQuest(g, j, 'failed', `${c.name.replace(/\.$/, '')} fell before it paid you.`);
        g.ui.toast(`The ${j.reward.toLocaleString('en-US')} spades ${c.name} owed you went with it.`, 'bad');
      } else if (j.type === 'settle' && j.campId === c.id) {
        this.active.splice(i, 1);
        logQuest(g, j, 'failed', `${c.name.replace(/\.$/, '')} fell.`);
      } else if ((j.favour || j.type === 'kill' || j.type === 'fetch' || j.type === 'hold' || j.type === 'bounty') && j.campId === c.id) {
        this.active.splice(i, 1);
        logQuest(g, j, 'failed', `${c.name.replace(/\.$/, '')} fell.`);
        g.ui.toast(`${j.title}: there is nobody left to do it for.`, 'bad');
      }
    }
    this.refreshCrowds();
  }

  // A job to thin out a crowd needs a crowd. However many have already been killed there, the block is allowed to hold enough to finish it.
  refreshCrowds() {
    this.g.horde.setCrowdBoosts(this.active.filter((j) => j.type === 'kill' && j.status === 'active').map((j) => ({ x: j.x, z: j.z, r: 70, n: 2 })));
  }

  // --- Asked face to face ---------------------------------------------------------------------------
  // Who can be asked for work: traders and the people about the settlement. Not children, not the hired guns, nobody in a settlement that is
  // in trouble.
  mayAsk(n) {
    if (!n || n.dead || n.kid || n.hire || n.self || !(n.camp >= 0) || (n.kind !== 'vendor' && n.kind !== 'resident')) return false;
    const s = this.g.campSim.state[n.camp];
    return !!s && s.status === 'holding' && !s.evac;
  }

  // Whether somebody has something for you today. The same answer however often you ask, for as long as they are the same person.
  needsHelp(n) {
    if (!this.mayAsk(n)) return false;
    let h = 2166136261;
    for (const ch of `${n.personaId}|${Math.floor(this.g.day)}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return (h % 1000) / 1000 < (n.kind === 'vendor' ? NEED.vendor : NEED.resident);
  }

  // Asked today and told no, or already helped today: either way, nothing more from them until tomorrow.
  askedToday(n) { const a = this.asks && this.asks[n.personaId]; return !!a && a.day === Math.floor(this.g.day) && (!a.job || !!a.taken); }
  markAsked(n) { (this.asks || (this.asks = {}))[n.personaId] = { day: Math.floor(this.g.day), job: null }; }
  givenBy(n) { return this.active.find((a) => a.giver && a.giver.pid === n.personaId); }

  // What they need from you: worked out the first time you ask, and kept for the day, so asking again gets the same.
  requestFor(n) {
    if (!this.needsHelp(n) || this.givenBy(n)) return null;
    const day = Math.floor(this.g.day), asks = this.asks || (this.asks = {}), had = asks[n.personaId];
    if (had && had.day === day) return had.taken ? null : had.job;
    const c = this.g.layout.camps[n.camp], kind = requestKind(n, rand, this.g.dialogue.standing(n.camp));
    const job = this.make(c, REQUESTS[kind].type, 0);
    const low = (s) => s.replace(/^The /, 'the '), where = job.where || '', area = low((where.split(', ')[1] || where).split(' · ')[0]), place = area;   // the part of the map, as its label names it, not the street corner
    const t = requestText({ r: rand, kind, first: n.loreId ? n.name : n.name.split(' ')[0], role: n.role, place, area, dir: job.dir, boss: job.boss, gang: job.gang, n: job.need }, n);
    Object.assign(job, { title: t.title, desc: t.say, steps: t.steps, ask: kind, payAt: t.payAt, extra: t.extra || null, item: t.item || null, bonus: null, crewNeed: 0,
      giver: { name: n.name, pid: n.personaId, seed: n.personaSeed, variant: n.variant, look: lookOf(n), female: !!n.female, kind: n.kind, role: n.role || null, loreId: n.loreId || null, at: [n.x, n.z] } });
    delete job.poster;
    if (job.extra) job.extra.bonus = Math.max(10, Math.round(job.reward * .3));
    asks[n.personaId] = { day, job };
    return job;
  }

  acceptRequest(job) {
    job.status = 'active';
    this.active.push(job);
    this.hiredBy(job.campId);
    if (this.asks && this.asks[job.giver.pid]) this.asks[job.giver.pid].taken = true;
    this.took(job);
    this.g.ui.toast(`Commission accepted: ${job.title}`);
    this.refreshCrowds();
  }

  // Whoever asked you for something is still there when you come back: the settlement fills up with new faces whenever you come back to it
  // from far off, so one of them (at the same stall, for a trader) is the person who asked, by name and face.
  keepGivers(c, st) {
    const used = new Set();
    // Restore quest givers first, then familiar residents into spare matching slots.
    // Keep the simulation's population and posts intact when the camp streams back in.
    const roster = new Map();
    for (const j of this.active) {
      if (j.giver && j.campId === c.id && j.payAt === 'giver' && !j.giverGone &&
          !this.g.npcs?.followers?.some(n => n.personaId === j.giver.pid)) roster.set(j.giver.pid, j.giver);
    }
    const contacts = Object.values(this.g.player.dlg?.contacts || {}).filter(p => p.resident && p.camp === c.id);
    for (const p of contacts.sort((a,b) => strength(this.g,b) - strength(this.g,a))) {
      if (!roster.has(p.personaId)) roster.set(p.personaId, { ...p, pid:p.personaId });
    }
    for (const gv of roster.values()) {
      let n = st.npcs.find((m) => !m.dead && (m.personaId === gv.pid || (gv.loreId && m.loreId === gv.loreId)));
      if (!n && gv.kind === 'vendor') n = st.npcs.find((m) => m.kind === 'vendor' && !m.dead && m.role === gv.role && !m.part && !used.has(m));
      if (!n && gv.kind !== 'vendor') n = st.npcs.find((m) => m.kind === 'resident' && !m.dead && !m.kid && !m.hire && !m.patient && !used.has(m) && !this.givenBy(m));
      if (!n) continue;
      used.add(n);
      if (n.personaId !== gv.pid) {
        if (!n.loreId) Object.assign(n, { name: gv.name, personaSeed: gv.seed, persona: makePersona(gv.seed, false), variant: gv.variant, look: gv.look, female: gv.female, plain: undefined });
        n.personaId = gv.pid;
      }
    }
  }

  // Keep the last observed position when the settlement streams out. Older
  // named favours only saved the objective, so start those at the giver's camp.
  followGiver(j) {
    const g = this.g, camp = g.layout.camps[j.campId], st = g.npcs.camps[j.campId];
    const id = j.contactId || j.giver.loreId || j.giver.pid;
    const matches = n => id ? contactId(n) === id : n.name === j.giver;
    const n = (st?.active && st.npcs.find(matches)) || g.npcs.followers.find(matches);
    if (n && !n.dead) {
      j.x = n.x; j.z = n.z; j.y = n.y;
      j.returnAt ??= [];
      j.returnAt[0] = n.x; j.returnAt[1] = n.z;
    } else if (n?.dead && !j.favour) {
      j.giverGone = true;
      g.ui.banner(`${j.giver.name} is dead`, `The ${camp.name} Town Hall will settle what you were owed.`);
      if (camp.clerk) { j.x = camp.clerk.x; j.z = camp.clerk.z; j.y = STREET_Y; }
    } else {
      const at = j.returnAt || j.giver.at;
      j.x = at?.[0] ?? camp.cx; j.z = at?.[1] ?? camp.cz; j.y = STREET_Y;
    }
  }

  // An extra done on the way: enough of them put down, or what they asked for in your pack.
  extraDone(x) { return !!x && (x.kind === 'kills' ? x.got >= x.need : this.g.player.count(x.item) >= x.need); }

  // A personal request from a named character.
  startFavour(npc, key) {
    const spec = npc.part.favours[key];
    // Story locations are approximate; pin the marker to the nearest open street.
    const L = this.g.layout;
    let x = Math.round(xU(spec.u)), z = Math.round(zV(spec.v));
    search: for (let r = 0; r < 120; r += 2) for (let a = 0; a < 16; a++) {
      const nx = Math.round(x + Math.cos(a * .3927) * r), nz = Math.round(z + Math.sin(a * .3927) * r);
      if (nx < 4 || nz < 4 || nx >= WX - 4 || nz >= WZ - 4) continue;
      const gd = L.ground[nz * WX + nx];
      if ((gd === G.ROAD || gd === G.WALK || gd === G.PLAZA || gd === G.PROM) && !this.g.horde.inCamp(nx, nz, 10)) { x = nx; z = nz; break search; }
    }
    const place = L.describe(x, z);
    const job = {
      id: this.nextId++, favour: key, contactId: contactId(npc), returnAt: [npc.x, npc.z], giver: npc.name, campId: npc.camp, type: spec.type, title: spec.title, desc: spec.desc,
      reward: spec.reward, bonus: spec.bonus || null, status: 'active', x, z, y: this.g.world.terrainTop(x, z),
      steps: spec.steps || null, where: place.cross ? `${place.cross}, ${place.district}` : place.district,
    };
    if (spec.type === 'kill') { job.need = spec.need || 30; job.got = 0; }
    if (spec.type === 'hold') { job.time = 40; job.held = 0; }
    this.active.push(job);
    this.hiredBy(job.campId);
    this.took(job);
    this.g.ui.toast(`New objective: ${job.title}`, 'good');
    this.refreshCrowds();
  }

  // --- Operations ----------------------------------------------------------------------------------
  // A hard number, on purpose: about an eighth of a big attack, every day. More people in the city means more to shoot at, and more expected.
  quotaFor() {
    const g = this.g, k = Math.sqrt(Math.max(.5, g.horde.settings.horde || 1));
    return Math.floor((110 + 5 * g.day) * k / 10) * 10;
  }

  // What a shift finished right now is worth at this camp.
  shiftPay(campId) { return this.g.campSim.state[campId].op ? OP_PAY.shiftOp : OP_PAY.shift; }

  opJob(campId) { return this.active.find((a) => a.type === 'defend' && a.campId === campId); }

  // You do not sign anything for this. Turn up, fight, and the camp owes you for it if it holds.
  commission(c, op, tell = true) {
    const j = this.opJob(c.id);
    if (j) return j;
    const nu = {
      id: this.nextId++, type: 'defend', plan: 'commission', campId: c.id, op: op.name, title: `Commission: Operation ${op.name}`,
      desc: `${SPADE} ${OP_PAY.commission} for every infected you put down near the walls of ${c.name}, paid at the Town Hall when the operation succeeds. Nothing if the settlement falls. The clerk has better-paying contracts.`,
      status: 'active', x: c.cx, z: c.cz, y: STREET_Y, kills: 0, vKills: 0,
    };
    this.active.push(nu);
    // The group hears about it from you.
    const N = this.g.npcs, crew = N.followers.filter((f) => !f.dead);
    if (tell && (crew.length || this.g.coop)) {
      N.crewType(`Taking commission work at ${c.name.replace(/\.$/, '')}. Operation ${op.name}, a spade a kill if they hold. Over.`,
        () => { if (crew.length) N.crewReply(pickOf(crew), pickOf(['Copy. We will make it count. Out.', 'Roger. Point us at them. Out.', 'Better than nothing. Out.', 'Copy that. Eyes on the wall. Out.'])); });
    }
    return nu;
  }

  // Signed and still running. One that is finished and waiting to be paid is not "on patrol" any more.
  patrolOf(campId) { return this.active.find((a) => a.type === 'patrol' && a.status === 'active' && a.campId === campId); }

  // Anything a contract has to tell you goes in the corner, and stays there long enough to read.
  contractNote(c, text, kind = '', title = '', big = null) {
    // A shift starting or a quota met goes up in the middle of the screen; everything else is a note at the side.
    if (big) this.g.ui.bannerNext(big[0], big[1]);
    else this.g.ui.toast(text, kind, 7);
    this.g.campSim.logNews({ kind: 'contract', campId: c.id, title, text: title ? text.replace(/^Contract ended\. /, '') : text, bad: kind === 'bad' });
  }

  // The camp owes you now, in full, across the table at its own town hall. If the camp goes first, so does this.
  finishRun(j, c, head) {
    const g = this.g;
    j.status = 'done';
    j.unmarked = false;
    j.reward = j.earned;
    j.giver = g.campSim.state[c.id].clerkName || 'the clerk';
    j.title = j.type === 'patrol' ? 'Collect pay for Patrol' : 'Collect pay for Night shift';
    j.x = c.clerk.x; j.z = c.clerk.z;
    this.contractNote(c, `${head}. Your ${SPADE} ${j.earned.toLocaleString('en-US')} is ready at the ${c.name} Town Hall.`, 'good');
    g.audio.simple('coin');
  }

  // One miss and the deal is off. Nothing earned on it is paid.
  breakRun(j, c, why) {
    const g = this.g, i = this.active.indexOf(j);
    if (i >= 0) this.active.splice(i, 1);
    j.status = 'ended';
    logQuest(g, j, 'failed', why);
    // A contract broken by not turning up: they had counted on you.
    g.dialogue.addStanding(c.id, -5);
    g.player.rep = Math.max(-100, g.player.rep - 3);
    this.contractNote(c, `Contract ended. ${why}${j.earned ? ` The ${SPADE} ${j.earned.toLocaleString('en-US')} you had earned is gone.` : ''}`, 'bad', `${j.type === 'patrol' ? 'Patrol' : 'Night shift'} contract failed`);
    g.audio.simple('beep');
  }

  nightOf(campId) { return this.active.find((a) => a.type === 'night' && a.campId === campId); }

  // A hard night's work, but less than a day's quota on an operation. More people in the city means more to shoot at, and more expected.
  // The night's quota goes by how many of the dead are actually about: a farm camp out in thin country asks for fewer than a town
  // camp with a city's worth of them in the streets round it, where the guards cannot get them all first.
  nightQuota(c) {
    const g = this.g, k = Math.sqrt(Math.max(.5, g.horde.settings.horde || 1)), base = (35 + g.day * 1.5) * k;
    if (!c) return Math.round(base / 5) * 5;
    const f = Math.max(.4, Math.min(1.3, Math.sqrt(g.horde.popNear(c, NIGHT_RADIUS) / 700)));
    return Math.max(10, Math.round(base * f / 5) * 5);
  }

  onShift(j, now = this.g.campSim.now()) {
    return now >= j.k + OP_PAY.nightStart && now < j.k + OP_PAY.nightStart + OP_PAY.nightLen;
  }

  // An operation you signed up for ahead of time has begun, and so has your first day's quota.
  opOpened(c, op) {
    const j = this.opJob(c.id);
    if (!j || !j.pending) return;
    j.pending = false;
    j.day = 0;
    j.dayFrom = op.start;
    j.dayKills = 0;
    this.contractNote(c, `Operation ${op.name} has started. Your contract is running. Quota today: ${j.quota.toLocaleString('en-US')}.`, '', '', [`Operation ${op.name} has started`, `Your contract is running. Quota today: ${j.quota.toLocaleString('en-US')}`]);
  }

  // Past the day the command post said it would be over, the Town Hall will settle a contract early, at a cut: steep the first day it
  // overruns, less with every day after. Only on a day whose quota you have already met; a commission has no quota to meet.
  earlyPayout(campId) {
    const g = this.g, sim = g.campSim, s = sim.state[campId], op = s.op, j = this.opJob(campId);
    if (!op || !op.predict || !j || j.pending || j.void || s.status !== 'holding') return null;
    const d = sim.opDayOf(op);
    if (!d.over) return null;
    const pay = this.opPay(j);
    if (pay <= 0) return null;
    if (j.plan === 'vanguard' && !(j.dayMet || j.dayKills >= this.quotaDue(j, op, op.start + j.day + 1))) return { locked: true, over: d.day - d.predict };
    const over = d.day - d.predict, cut = Math.max(.15, .6 - .12 * (over - 1));
    return { cut, pay: Math.max(1, Math.floor(pay * (1 - cut))), full: pay, over };
  }

  takeEarlyPayout(campId) {
    const g = this.g, e = this.earlyPayout(campId), j = this.opJob(campId);
    if (!e || e.locked || !j) return 0;
    this.active.splice(this.active.indexOf(j), 1);
    e.pay = this.crewCut(j, e.pay);
    g.player.scrip += e.pay;
    logQuest(g, { ...j, reward: e.pay }, 'done', 'Settled early, at a cut.');
    g.npcs.crewRepAdd(6);
    g.stats.ops = (g.stats.ops || 0) + 1;
    g.audio.simple('coin');
    const c = g.layout.camps[campId], op = g.campSim.state[campId].op;
    g.campSim.logNews({ kind: 'contract', campId, title: `Early payout: Operation ${op.name}`, text: `Took ${SPADE} ${e.pay.toLocaleString('en-US')} of ${SPADE} ${e.full.toLocaleString('en-US')} (${Math.round(e.cut * 100)}% cut) at ${c.name.replace(/\.$/, '')}.` });
    return e.pay;
  }

  // Signed for something at this camp, and still working it: an operation, a patrol or a night shift. That buys a free patch-up at the
  // doctor and a small box of supplies from the traders, once a day each.
  underContract(campId) {
    // An operation contract counts from when the operation starts, not from when you signed it. A patrol or a night shift counts on a day
    // that has a shift in it: signed too late for tonight's and pushed to tomorrow, there is nothing free today.
    const today = Math.floor(this.g.campSim.now());
    return this.active.some((a) => a.campId === campId && a.status === 'active' && ((a.type === 'defend' && a.plan === 'vanguard' && !a.void && !a.pending) || ((a.type === 'patrol' || a.type === 'night') && today >= a.k)));
  }

  perkFree(campId, kind) {
    if (!this.underContract(campId)) return false;
    const used = this.g.player.perks || (this.g.player.perks = {});
    return used[`${kind}_${campId}`] !== this.g.day;
  }

  usePerk(campId, kind) {
    const used = this.g.player.perks || (this.g.player.perks = {});
    used[`${kind}_${campId}`] = this.g.day;
  }

  // What is in the box: a little of the ammunition for what you carry, a couple of bandages, and a grenade.
  supplyBox() {
    const P = this.g.player, out = [];
    const guns = P.weapons().filter((id) => ITEMS[id].type === 'gun' && ITEMS[id].ammo && ITEMS[id].ammo !== 'ammo_rocket');
    const ammo = [...new Set(guns.map((id) => ITEMS[id].ammo))].slice(0, 2);
    for (const a of ammo.length ? ammo : ['ammo_pistol']) {
      const n = a === 'ammo_shell' ? 8 : a === 'ammo_rifle' ? 20 : 24;
      P.gain(a, n); out.push(`${n} ${ITEMS[a].name}`);
    }
    P.gain('bandage', 2); out.push('2 Bandages');
    P.gain('grenade', 1); out.push('a Frag Grenade');
    return out;
  }

  // What this contract would be worth right now, for the kills it has.
  opPay(j) {
    const earned = (j.vKills || 0) * OP_PAY.vanguard * (j.dock ?? 1);
    return (j.kills || 0) * OP_PAY.commission + (j.vKills ? Math.max(1, Math.floor(earned)) : 0);
  }

  // The same, as if no quota had ever been missed.
  opFullPay(j) {
    return (j.kills || 0) * OP_PAY.commission + (j.vKills || 0) * OP_PAY.vanguard;
  }

  // How much of its earnings this place would still pay after a missed quota, as things stand today.
  dockRate(c) {
    const rule = DOCK[c.key] || { keep: .25 };
    return Math.max(.05, rule.keep * (.55 + .45 * Math.min(1, this.g.director.strength(c))));
  }

  // A kill counted towards a job, and whether one of your companions made it: they take a cut of the pay for their share.
  credit(j, crew) {
    j.credit = (j.credit || 0) + 1;
    if (crew) j.crew = (j.crew || 0) + 1;
  }

  // What is left of a payment once your companions have had their cut: a fraction of it, in proportion to how many of the kills were
  // theirs. Only while someone is still with you to take it.
  // What the crew would take out of this if it were paid now. Nothing changes hands.
  cutPreview(j, amount) {
    const crew = this.g.npcs.followers.filter((f) => !f.dead);
    if (!j || !crew.length || !(amount > 0)) return 0;
    return j.crew && j.credit ? Math.max(1, Math.round(amount * COMPANION_CUT * Math.min(1, j.crew / j.credit))) : 0;
  }

  crewCut(j, amount) {
    const g = this.g, P = g.player, crew = g.npcs.followers.filter((f) => !f.dead);
    if (!j || !crew.length || amount <= 0) return amount;
    const near = crew.filter((f) => Math.hypot(f.x - P.x, f.z - P.z) < 90);
    const cut = j.crew && j.credit ? Math.max(1, Math.round(amount * COMPANION_CUT * Math.min(1, j.crew / j.credit))) : 0;
    // Whoever came along gets a little something from the client as well, on top of what you are paid: it is how they afford their kit.
    const tip = near.length ? Math.max(2, Math.round(amount * CREW_TIP)) : 0;
    if (!cut && !tip) return amount;
    crew.forEach((f, k) => { f.purse = (f.purse || 0) + Math.floor(cut / crew.length) + (k < cut % crew.length ? 1 : 0); });
    for (const f of near) f.purse = (f.purse || 0) + tip;
    const list = (fs) => {
      const names = fs.map((f) => (f.name ? f.name.split(' ')[0] : 'Your companion'));
      return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    };
    const who = near[0] || crew[0], title = (j.title || 'the job').replace(/^Commission: /, '');
    const each = Math.floor(cut / crew.length);
    const answer = cut ? `Got the group's cut. ${crew.length === 1 ? `That is ${cut.toLocaleString('en-US')} spades for me.` : `${cut.toLocaleString('en-US')} spades between ${crew.length === 2 ? 'the two' : `all ${crew.length}`} of us, ${each.toLocaleString('en-US')} each.`}${tip ? ` Client tipped ${near.length === 1 ? 'me' : 'us'} ${tip}${near.length === 1 ? '' : ' each'} for coming along.` : ''} Out.`
      : `Client tipped ${near.length === 1 ? 'me' : 'us'} ${tip}${near.length === 1 ? '' : ' each'} for coming along. Out.`;
    // You tell them it has been paid, and what is theirs; one of them answers.
    const say = cut ? `Paid for ${title}. Group's cut is ${cut.toLocaleString('en-US')} spades${crew.length > 1 ? `, split ${crew.length} ways` : ''}. Over.`
      : `Paid for ${title}. Over.`;
    g.npcs.crewType(say, () => g.npcs.crewReply(who, answer));
    return amount - cut;
  }

  defendKill(c, op, crew = false) {
    const g = this.g;
    if (!g.player.discovered[c.id] || g.npcs.hostileCamp(c.id)) return;
    // On patrol you are paid to walk, not to shoot.
    // On a night shift, the kills are already spoken for.
    const nj = this.nightOf(c.id);
    if (nj && nj.status === 'active' && !nj.shiftDone && this.onShift(nj)) return;
    let j = this.opJob(c.id);
    if (!j) j = this.commission(c, op);
    if (j.plan === 'vanguard') {
      j.vKills++; j.dayKills++;
      this.credit(j, crew);
      if (!j.pending && !j.dayMet) {
        const due = this.quotaDue(j, op, op.start + j.day + 1);
        if (due > 0 && j.dayKills >= due) {
          j.dayMet = true;
          this.contractNote(c, `Quota met for day ${j.day + 1} of Operation ${op.name}.`, 'good', '', ['Quota met', `Day ${j.day + 1} of Operation ${op.name}`]);
        }
      }
    } else { j.kills++; this.credit(j, crew); }
  }

  // An operation contract: on the board ahead of time, and open to anyone who walks in partway through. It takes over from the commission;
  // what you had already earned on that still stands.
  signOperation(c) {
    const g = this.g, s = g.campSim.state[c.id], op = s.op || s.opNext, now = g.campSim.now();
    if (!op) return null;
    const j = this.commission(c, op, false);
    j.plan = 'vanguard';
    j.title = `Operation ${op.name}`;
    j.desc = `${op.quota.toLocaleString('en-US')} infected near the walls of ${c.name} each day of the operation, at ${SPADE} ${OP_PAY.vanguard} each, paid at the Town Hall when it succeeds. Each missed quota docks your pay, and the ${OP_PAY.strikes === 3 ? 'third' : `${OP_PAY.strikes}th`} ends the contract with nothing paid on it. Nothing if the settlement falls.`;
    j.quota = op.quota;
    j.dock = 1;
    j.misses = 0;
    j.vKills = 0;
    j.dayKills = 0;
    j.dayMet = false;
    if (s.op) {
      j.pending = false;
      j.day = Math.floor(now - s.op.start);
      j.dayFrom = now;
    } else j.pending = true;
    g.ui.toast(`Signed: ${j.title}`, 'good');
    g.audio.simple('crate');
    g.saveGame();
    return j;
  }

  // Today counts, as long as there is enough of it left to get round.
  patrolStartsToday(now) { return Math.floor(now - OP_PAY.patrolStart) + 1 + OP_PAY.patrolStart - now >= .25; }

  // Once round the outside of the wall every day, three days running, paid at the town hall at the end. Today counts, unless there is not enough of it left.
  signPatrol(c) {
    const g = this.g, posts = this.patrolPosts(c), now = g.campSim.now();
    let k = Math.floor(now - OP_PAY.patrolStart);
    if (!this.patrolStartsToday(now)) k++;
    const j = {
      id: this.nextId++, type: 'patrol', campId: c.id, title: `Patrol contract: ${c.name}`,
      desc: `Check the ${posts.length} corners outside the wall of ${c.name} once a day, ${OP_PAY.days} days in a row, for ${SPADE} ${OP_PAY.shift} a shift, ${SPADE} ${OP_PAY.shiftOp} during an operation. Collect it all at the Town Hall after the last one. Miss a day and the contract ends with nothing paid. Nothing if the settlement falls.`,
      status: 'active', x: posts[0].x, z: posts[0].z, y: STREET_Y, posts, next: 0, k, told: now < k + OP_PAY.patrolStart ? undefined : k, walked: false, waiting: now < k + OP_PAY.patrolStart, streak: 0, earned: 0,
    };
    this.active.push(j);
    this.took(j);
    g.ui.toast(`Signed: ${j.title}`, 'good');
    g.audio.simple('crate');
    g.saveGame();
    return j;
  }

  // Three nights in a row near the wall, nine till five, with a quota for each. The first is always the next night to come. Nothing is paid until
  // the third is done, and then only over the table at the town hall, so it is worth exactly as much as the camp's chances of still being there.
  signNight(c) {
    const g = this.g, quota = this.nightQuota(c);
    const j = {
      id: this.nextId++, type: 'night', campId: c.id, title: `Night shift contract: ${c.name}`,
      desc: `${quota} infected near the walls of ${c.name} every night from nine till five, ${OP_PAY.nights} nights in a row, for ${SPADE} ${OP_PAY.shift} a shift, ${SPADE} ${OP_PAY.shiftOp} during an operation. Collect it all at the Town Hall after the last one. Miss a night and the contract ends with nothing paid. Nothing if the settlement falls.`,
      status: 'active', unmarked: true, x: c.cx, z: c.cz, y: STREET_Y, k: Math.floor(g.campSim.now() - OP_PAY.nightStart) + 1, shiftKills: 0, streak: 0, earned: 0, quota,
    };
    this.active.push(j);
    this.took(j);
    g.ui.toast(`Signed: ${j.title}`, 'good');
    g.audio.simple('crate');
    g.saveGame();
    return j;
  }

  nightKill(c, crew = false) {
    const j = this.nightOf(c.id);
    if (!j || j.status !== 'active' || j.shiftDone || !this.onShift(j)) return;
    j.shiftKills++;
    this.credit(j, crew);
    if (j.shiftKills >= j.quota) this.completeNight(j, c);
  }

  // Quota met, shift done, and paid for. The last one means the money is ready now, not in the morning.
  completeNight(j, c) {
    j.shiftDone = true;
    j.streak++;
    j.earned += this.shiftPay(j.campId);
    if (j.streak >= OP_PAY.nights) { this.finishRun(j, c, 'Night shifts done'); return; }
    this.contractNote(c, `Night ${j.streak} of ${OP_PAY.nights} complete. Quota met, ${SPADE} ${j.earned.toLocaleString('en-US')} earned so far.`, 'good', '', ['Quota met', `Night ${j.streak} of ${OP_PAY.nights} done. ${SPADE} ${j.earned.toLocaleString('en-US')} earned so far.`]);
  }

  // The end of a night, or of several if you slept through them.
  endNights(j, now) {
    const g = this.g, c = g.layout.camps[j.campId];
    while (j.status === 'active' && now >= j.k + OP_PAY.nightStart + OP_PAY.nightLen) {
      // A save from before a shift ended on its quota.
      if (!j.shiftDone && j.shiftKills >= j.quota) this.completeNight(j, c);
      if (j.status !== 'active') return;
      if (!j.shiftDone) {
        this.breakRun(j, c, `You needed ${j.quota} on the night shift and got ${j.shiftKills}.`);
        return;
      }
      j.shiftDone = false;
      j.shiftKills = 0;
      j.k++;
    }
    if (j.status === 'active' && j.told !== j.k && this.onShift(j, now)) {
      j.told = j.k;
      this.contractNote(c, `Night ${j.streak + 1} of ${OP_PAY.nights} has started. Quota: ${j.quota} by 5 AM.`, '', '', [`Night shift ${j.streak + 1} of ${OP_PAY.nights}`, `Quota: ${j.quota} infected by 5 AM`]);
    }
  }

  // The four outside corners of the wall, in order round the camp, starting from whichever is nearest. You have to go out there to walk them.
  patrolPosts(c) {
    const g = this.g, P = g.player, L = g.layout, H = g.horde;
    const standable = (x, z) => {
      if (x < 4 || z < 4 || x >= WX - 4 || z >= WZ - 4 || H.inCamp(x, z, 8)) return false;
      const i = z * WX + x;
      return L.ground[i] !== G.WATER && !L.lot[i] && !L.lot[i + 1] && !L.lot[i - 1] && !L.lot[i + WX] && !L.lot[i - WX];
    };
    const corner = (cx, cz, sx, sz, name) => {
      // As near the corner as there is somewhere to stand, however the street happens to run there.
      for (let r = 0; r < 60; r += 2) for (let a = 0; a < 16; a++) {
        const x = Math.round(cx + sx * 12 + Math.cos(a * .3927) * r), z = Math.round(cz + sz * 12 + Math.sin(a * .3927) * r);
        if (standable(x, z)) return { x: x + .5, z: z + .5, name };
      }
      return { x: cx + sx * 12 + .5, z: cz + sz * 12 + .5, name };
    };
    const posts = [corner(c.x0, c.z0, -1, -1, 'North-west corner'), corner(c.x1, c.z0, 1, -1, 'North-east corner'), corner(c.x1, c.z1, 1, 1, 'South-east corner'), corner(c.x0, c.z1, -1, 1, 'South-west corner')];
    let first = 0;
    posts.forEach((p, k) => { if (Math.hypot(p.x - P.x, p.z - P.z) < Math.hypot(posts[first].x - P.x, posts[first].z - P.z)) first = k; });
    return posts.slice(first).concat(posts.slice(0, first));
  }

  walkPatrol(j, d) {
    const g = this.g;
    if (j.walked || j.waiting || d > 7) return;
    g.audio.simple('beep');
    j.next++;
    if (j.next < j.posts.length) {
      g.ui.toast(`${j.posts[j.next - 1].name} checked. Next: ${j.posts[j.next].name}.`);
    } else {
      j.next = 0;
      j.walked = true;
      j.streak++;
      j.earned += this.shiftPay(j.campId);
      if (j.streak >= OP_PAY.days) { this.finishRun(j, g.layout.camps[j.campId], 'Patrols done'); return; }
      this.contractNote(g.layout.camps[j.campId], `Patrol ${j.streak} of ${OP_PAY.days} complete. ${SPADE} ${j.earned.toLocaleString('en-US')} earned so far.`, 'good', '', ['Patrol complete', `Day ${j.streak} of ${OP_PAY.days}. ${SPADE} ${j.earned.toLocaleString('en-US')} earned so far.`]);
    }
    j.x = j.posts[j.next].x; j.z = j.posts[j.next].z;
  }

  // The turn of a patrol day, or of several if you slept through them.
  endPatrolDays(j, now) {
    const g = this.g, c = g.layout.camps[j.campId];
    while (j.status === 'active' && now >= j.k + 1 + OP_PAY.patrolStart) {
      if (!j.walked) { this.breakRun(j, c, `You missed a day's patrol at ${c.name.replace(/\.$/, '')}.`); return; }
      j.k++;
      j.walked = false;
      j.next = 0;
      j.x = j.posts[0].x; j.z = j.posts[0].z;
    }
    j.waiting = now < j.k + OP_PAY.patrolStart;
    if (j.status === 'active' && !j.waiting && !j.walked && j.told !== j.k) {
      j.told = j.k;
      this.contractNote(c, `Patrol ${j.streak + 1} of ${OP_PAY.days} has started. Check all ${j.posts.length} corners by 5 AM.`, '', '', [`Patrol ${j.streak + 1} of ${OP_PAY.days}`, `Check all ${j.posts.length} corners by 5 AM`]);
    }
  }

  // How many they need from you by the end of this day of the operation. Signing partway through a day only asks for the part you were there for.
  quotaDue(j, op, until) {
    return Math.floor((j.quota * Math.max(0, Math.min(1, until - j.dayFrom)) + .5) / 10) * 10;
  }

  // A missed quota costs you. Twice they dock it and let you carry on. The third time they tear it up, and nothing on it gets paid.
  missedQuota(j, c, op, missed, day) {
    const g = this.g, rule = DOCK[c.key] || { why: '' };
    j.misses = (j.misses || 0) + 1;
    g.dialogue.addStanding(c.id, -2);
    g.audio.simple('beep');
    if (j.misses >= OP_PAY.strikes) {
      logQuest(g, j, 'failed', `${OP_PAY.strikes} missed quotas.`);
      j.plan = 'commission';
      j.void = true;
      j.vKills = 0;
      j.dock = 1;
      j.title = `Commission: Operation ${op.name}`;
      j.desc = `Your operation contract at ${c.name} was torn up. From here on it is ${SPADE} ${OP_PAY.commission} a kill like anyone else, paid at the Town Hall if the operation succeeds.`;
      this.contractNote(c, `Contract ended. That is ${OP_PAY.strikes} missed quotas on Operation ${op.name}, and everything earned on it is gone.`, 'bad', `Operation ${op.name} contract failed`);
      return;
    }
    j.dock = (j.dock ?? 1) * this.dockRate(c);
    const left = OP_PAY.strikes - j.misses;
    this.contractNote(c, `Quota missed: you needed ${missed.toLocaleString('en-US')} on day ${day}. ${rule.why} This contract now pays ${Math.max(1, Math.round(j.dock * 100))}% of what it earns. ${left === 1 ? 'One more and you are off it.' : `${left} more and you are off it.`}`, 'bad');
  }

  // The turn of each day of an operation, and of each shift.
  opTick(c, op, now) {
    const j = this.opJob(c.id);
    if (!j || j.pending || j.plan !== 'vanguard') return;
    const day = Math.floor(now - op.start);
    if (day === j.day) return;
    const need = this.quotaDue(j, op, op.start + j.day + 1);
    if (j.dayKills < need) this.missedQuota(j, c, op, need, j.day + 1);
    j.day = day;
    j.dayFrom = op.start + day;
    j.dayKills = 0;
    j.dayMet = false;
    if (j.plan === 'vanguard') {
      const d = this.g.campSim.opDayOf(op, now);
      this.contractNote(c, `${d.text} of Operation ${op.name} has started${d.over ? ', past the length it was meant to be. An early payout is open at the Town Hall, at a cut, once today\'s quota is met' : ''}. Quota: ${j.quota.toLocaleString('en-US')}.`, d.over ? 'warn' : '', '', [`${d.text} of Operation ${op.name}`, `Quota: ${j.quota.toLocaleString('en-US')}${d.over ? '. Early payout open at the Town Hall' : ''}`]);
    }
  }

  // It held. Whatever day that happened on, the job is done: a day cut short by winning is not a day you missed.
  opWon(c, op) {
    const g = this.g, j = this.opJob(c.id);
    if (!j) return 0;
    this.active.splice(this.active.indexOf(j), 1);
    g.stats.ops = (g.stats.ops || 0) + 1;
    const kills = (j.kills || 0) + (j.vKills || 0), pay = this.opPay(j), full = this.opFullPay(j);
    this.lastOpFull = full;
    // It takes a real part in it to change how long the place has left.
    if (kills >= DEFEND_REAL_HELP) g.director.defended(c);
    if (!pay) return 0;
    // The camp owes you now. You collect it at the town hall, in person, and if the place goes first then so does what it owed you.
    const who = g.campSim.state[c.id].clerkName || 'the clerk';
    // One box for each operation, so the title can say which.
    let owed = this.active.find((a) => a.type === 'defended' && a.campId === c.id && a.op === op.name);
    if (!owed) {
      owed = { id: this.nextId++, type: 'defended', campId: c.id, status: 'done', kills: 0, reward: 0, op: op.name, giver: who, title: `Collect pay for Operation ${op.name}`, x: c.clerk.x, z: c.clerk.z, y: STREET_Y };
      this.active.push(owed);
    }
    owed.kills += kills;
    owed.credit = (owed.credit || 0) + (j.credit || 0);
    owed.crew = (owed.crew || 0) + (j.crew || 0);
    owed.fullPay = (owed.fullPay ?? owed.reward) + full;
    owed.reward += pay;
    owed.desc = `Operation ${op.name} succeeded. The Town Hall at ${c.name} has your pay, for as long as there is a ${c.name.replace(/\.$/, '')}.${owed.reward < owed.fullPay ? ` Missed quotas docked it from ${SPADE} ${owed.fullPay.toLocaleString('en-US')} to ${SPADE} ${owed.reward.toLocaleString('en-US')}.` : ''}`;
    return pay;
  }

  // Nothing is owed by a place that is not there any more. Patrol wages already paid are yours to keep.
  opLost(c, op) {
    const g = this.g, j = this.opJob(c.id);
    if (!j) return 0;
    this.active.splice(this.active.indexOf(j), 1);
    g.stats.ops = (g.stats.ops || 0) + 1;
    const lost = this.opPay(j);
    logQuest(g, j, 'failed', `Operation ${op.name} failed.`);
    if (lost) g.ui.toast(`Operation ${op.name} failed. The ${SPADE} ${lost.toLocaleString('en-US')} you had earned went with it.`, 'bad');
    return 0;
  }

  // Your first stop in a new game: the leader. They hand you one small job, a street to clear outside the gate, and the Town Hall pays
  // it. Only after that does the Town Hall put you on its books for commissions and contracts.
  startVisit(c) {
    if (!c.clerk || this.active.some((a) => a.type === 'visit' || a.intro)) return;
    const P = this.g.player, lead = LORE[c.key].cast.find((m) => m.role === 'leader');
    P.dlg.flags.introStarted = c.id;
    this.active.push({ id: this.nextId++, type: 'visit', leader: true, leaderName: lead ? lead.name : '', campId: c.id, title: `Welcome to ${c.name}`,
      desc: `You came in with next to nothing. ${lead ? `${lead.name}, ${lead.title.charAt(0).toLowerCase()}${lead.title.slice(1)},` : 'Whoever'} runs ${c.name.replace(/\.$/, '')}: go and introduce yourself, and they will get you set up.`,
      reward: 0, status: 'active', x: c.boss.x + .5, z: c.boss.z + .5, y: STREET_Y });
  }

  // People you knew, somewhere in here (npcs.startingGroup). It points at whichever of them is nearest until you have spoken to them all.
  startReunion(c, people) {
    const name = c.name.replace(/\.$/, ''), who = people.map((n) => `${n.name}, your ${n.bond.toLowerCase()}`), one = people.length === 1, P = people[0];
    this.active.push({ id: this.nextId++, type: 'reunion', campId: c.id, title: one ? 'A Familiar Face' : 'Familiar Faces', people: people.map((n) => ({ pid: contactId(n), name: n.name, bond: n.bond, met: false })),
      desc: `You have not heard from ${who.join(', or ')}, since before the outbreak. ${one ? 'There is somebody by that name' : 'Both names are'} on the register at ${name}. Go and find them.`,
      reward: 0, status: 'active', x: P.x, z: P.z, y: P.y });
  }

  found(n) {
    for (const j of this.active) if (j.type === 'reunion') for (const p of j.people) if (p.pid === contactId(n)) p.met = true;
  }

  reunionStep(j, dt) {
    const g = this.g, P = g.player;
    let near = null, best = Infinity;
    for (const p of j.people) {
      if (p.met || p.gone) continue;
      const n = g.npcs.lost.find((m) => contactId(m) === p.pid);
      if (!n) { p.gone = true; continue; }
      const d = Math.hypot(n.x - P.x, n.z - P.z);
      if (d < best) { best = d; near = n; }
    }
    if (near) { j.x = near.x; j.z = near.z; j.y = near.y; return; }
    // Everyone is accounted for. Left up a moment once you are out of the conversation, so the last of it is seen to be ticked.
    j.unmarked = true;
    if (g.ui.modal || (j.over = (j.over || 0) + dt) < 3) return;
    this.active.splice(this.active.indexOf(j), 1);
    if (j.people.some((p) => p.met)) g.ui.toast(`Quest complete: ${j.title}`, 'good');
  }

  // Paid for the leader's job, and on the books: the next thing is to find your feet (quests/settling.js). It has no place on the map.
  startSettling(c) {
    if (this.g.coop || this.active.some((a) => a.type === 'settle')) return null;
    const j = { id: this.nextId++, type: 'settle', campId: c.id, title: SETTLING.title, desc: settlingSay(c.key), people: SETTLING.people, places: SETTLING.places,
      met: [], seen: [], tried: {}, hired: false, reward: 0, status: 'active', unmarked: true, x: c.cx, z: c.cz, y: STREET_Y };
    this.active.push(j);
    return j;
  }
  settling() { return this.g.coop?.guest ? null : this.active.find((a) => a.type === 'settle'); }
  // Anybody you stop to talk to, once each. Not whoever runs the place, or keeps its books: you have met.
  metSomeone(n) {
    const j = this.settling(), id = n && contactId(n);
    if (j && id && n.camp === j.campId && n.kind !== 'boss' && n.kind !== 'clerk' && n.kind !== 'follower' && j.met.length < j.people && !j.met.includes(id)) j.met.push(id);
  }
  hiredBy(campId) { const j = this.settling(); if (j && j.campId === campId) j.hired = true; }
  tried(what) { const j = this.settling(); if (j) j.tried[what] = true; }

  settleStep(j, dt) {
    const g = this.g, P = g.player, c = g.layout.camps[j.campId];
    if (g.ui.modal) return;
    if (settled(j)) {
      // Left up a moment, so the last of it is seen to be ticked.
      if ((j.over = (j.over || 0) + dt) < 3) return;
      this.active.splice(this.active.indexOf(j), 1);
      logQuest(g, j, 'done');
      g.ui.toast(`Quest complete: ${j.title}`, 'good');
      g.dialogue.addStanding(j.campId, SETTLING.standing + Object.keys(j.tried).length);
      return;
    }
    // How far inside the wall you are.
    const edge = Math.min(P.x - c.x0, c.x1 + 1 - P.x, P.z - c.z0, c.z1 + 1 - P.z);
    if (!P.alive || edge < -6) return;
    // Up where the lookouts walk, right behind the top of the wall, or in a tower by a gate, which stands a little out from it.
    if (!j.tried.wall && P.y > STREET_Y + c.hc - .6 && edge < 5) this.tried('wall');
    if (edge < 0) return;
    // Somewhere you have not been: one at a time, so each is there long enough to read.
    if ((j.look = (j.look ?? 2) - dt) > 0 || j.seen.length >= j.places || P.y > STREET_Y + 2) return;
    const at = placeAt(c, P.x, P.z, j.seen);
    if (!at) { j.look = .3; return; }
    j.look = 4;
    j.seen.push(at);
    g.ui.toast((PLACES[at] || STALLS[at]).join('. '), '', 5);
  }

  // Done the leader's job, or never had to (a save from before there was one).
  introDone() {
    const f = this.g.player.dlg.flags;
    return !!f.introDone || f.introStarted === undefined;
  }

  // The leader's job: a few of them, just outside the nearest gate, paid at the Town Hall. It is the next step of the same quest you
  // came in on (the introduction becomes it), so it keeps that quest's name.
  leaderJob(c) {
    const q = c.gates[0], ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
    const x = Math.floor(q.cx + ox * 50), z = Math.floor(q.cz + oz * 50), need = 15, side = { N: 'north', S: 'south', E: 'east', W: 'west' }[q.side];
    const visit = this.active.find((a) => a.type === 'visit' && a.leader && a.campId === c.id), lead = LORE[c.key].cast.find((m) => m.role === 'leader');
    const w = welcomeOf(c.key), step = fill(w.step, { side, need });
    const job = visit || { id: this.nextId++ };
    for (const k of Object.keys(job)) if (k !== 'id' && k !== 'title') delete job[k];
    Object.assign(job, { type: 'kill', intro: true, contactId: lead?.id, title: job.title || `Welcome to ${c.name}`, leaderName: lead ? lead.name : '', need, got: 0, reward: 50, bonus: 'bandage', side,
      steps: [`Introduce yourself to ${lead ? lead.name : 'the leader'}`, step],
      desc: fill(w.say, { side, need }), x, z, y: STREET_Y, campId: c.id, status: 'active', where: `the ${side} gate` });
    if (!visit) this.active.push(job);
    return job;
  }

  visited() {
    const i = this.active.findIndex((a) => a.type === 'visit');
    if (i >= 0) this.active.splice(i, 1);
  }

  // What the town hall can settle up with you. Pay for an operation only ever comes from that camp's own clerk.
  reportsFor(n) {
    if (n.kind !== 'clerk') return [];
    return this.active.filter((a) => a.status === 'done' && !a.favour && a.campId === n.camp && (a.payAt !== 'giver' || a.giverGone));
  }

  payFavour(key) {
    const g = this.g, P = g.player;
    const j = this.active.find((a) => a.favour === key);
    P.dlg.flags[`${key}_paid`] = 1;
    if (!j) return null;
    this.active.splice(this.active.indexOf(j), 1);
    rewardConnection(g, j);
    const paid = this.crewCut(j, j.reward);
    P.scrip += paid;
    logQuest(g, { ...j, reward: paid }, 'done');
    g.dialogue.deed(j.campId, 'help');
    P.rep = Math.min(100, P.rep + 3);
    g.npcs.crewRepAdd(5);
    const out = [`${paid} spades`];
    if (j.bonus) { const n = ITEMS[j.bonus].bundle || 1; P.gain(j.bonus, n); out.push(`${n} ${ITEMS[j.bonus].name}`); }
    g.stats.jobs++;
    g.audio.simple('coin');
    return out;
  }

  turnIn(job) {
    const g = this.g, P = g.player, stood = job.type === 'defended';
    if (job.intro) P.dlg.flags.introDone = true;
    const x = job.extra;
    if (x && this.extraDone(x)) {
      if (x.kind === 'bring') P.remove(x.item, x.need);
      job.reward += x.bonus;
      x.paid = true;
    }
    rewardConnection(g, job);
    job.reward = this.crewCut(job, job.reward);
    P.scrip += job.reward;
    g.dialogue.deed(job.campId, stood ? 'wall' : 'help');
    g.npcs.crewRepAdd(stood ? 8 : 5);
    // People remember how much you did.
    P.rep = Math.min(100, P.rep + (stood ? (job.kills >= 25 ? 3 : 1) : 2));
    g.dialogue.addStanding(job.campId, stood ? Math.min(12, Math.ceil(job.kills / 8)) : 6);
    let text = `+${job.reward} spades`;
    if (job.fullPay > job.reward) text += `, docked from ${job.fullPay.toLocaleString('en-US')}`;
    if (job.bonus) {
      const count = ITEMS[job.bonus].bundle ? ITEMS[job.bonus].bundle : 1;
      P.gain(job.bonus, count);
      text += `, ${count}x ${ITEMS[job.bonus].name}`;
    }
    this.active.splice(this.active.indexOf(job), 1);
    logQuest(g, stood ? { ...job, desc: `${g.layout.camps[job.campId]?.name.replace(/\.$/, '')} held.` } : job, 'done');
    g.stats.jobs++;
    g.audio.simple('coin');
    g.ui.toast(`Commission complete: ${text}`, 'good');
    if (job.intro) this.startSettling(g.layout.camps[job.campId]);
  }

  // Anyone's kill counts, the patrols' as much as yours. The block does not care who cleared it.
  onKill(x, z, crew = false) {
    for (const j of this.active) {
      const e = j.extra, s = j.site || [j.x, j.z];
      if (e && e.kind === 'kills' && e.got < e.need && Math.hypot(x - s[0], z - s[1]) < 70) e.got++;
      // The leader's first job is any of them, anywhere: the gate it points you at is only where they are easiest to find.
      if (j.type === 'kill' && j.status === 'active' && (j.intro || Math.hypot(x - j.x, z - j.z) < 70)) {
        j.got++;
        this.credit(j, crew);
        if (j.got >= j.need) this.finish(j);
      }
    }
  }

  onRaiderKilled(n) {
    if (!n.bounty) return;
    const j = this.active.find((a) => a.id === n.bounty);
    if (!j || j.status !== 'active') return;
    j.left = Math.max(0, j.left - 1);
    if (j.left <= 0) this.finish(j);
  }

  finish(j) {
    j.status = 'done';
    if (returningToNpc(j)) {
      this.followGiver(j);
      if (j.favour) this.g.player.dlg.flags[`${j.favour}_done`] = 1;
      const who = j.favour ? `${j.giver} at ${this.g.layout.camps[j.campId].name}` : j.giver.name;
      if (!j.giverGone) this.g.ui.banner('Objective complete', `${j.title.replace(/\.$/, '')}. Go back to ${who}.`);
    } else {
      const c = this.g.layout.camps[j.campId];
      if (c.clerk) { j.x = c.clerk.x; j.z = c.clerk.z; }
      this.g.ui.banner('Objective complete', `${j.title.replace(/\.$/, '')}. Collect your pay at the ${c.name.replace(/^The /, '')} Town Hall.`);
    }
    this.g.audio.simple('coin');
    this.refreshCrowds();
  }

  // --- Courier runs -----------------------------------------------------------------------------
  // Now and then a settlement sends something to another by bike: a few of its riders in a line, and a seat in it for anyone who
  // has a bike of their own. It is posted in the morning, it leaves at its hour from the gate facing the way it goes, and it does
  // not wait. Ride with them the whole way and you are paid when you get there.
  courierRuns() {
    const g = this.g, L = g.layout, sim = g.campSim, day = Math.floor(g.day);
    if (this.courierDay === day) return this.couriers || {};
    this.courierDay = day;
    const out = this.couriers = {};
    for (const c of L.camps) {
      if (sim.state[c.id].status !== 'holding' || rand() > .34 || this.active.some((j) => j.type === 'courier' && j.fromId === c.id)) continue;
      const others = L.camps.filter((o) => o.id !== c.id && sim.state[o.id].status === 'holding').sort((a, b) => Math.hypot(a.cx - c.cx, a.cz - c.cz) - Math.hypot(b.cx - c.cx, b.cz - c.cz));
      if (!others.length) continue;
      const to = others[Math.floor(rand() * Math.min(3, others.length))];
      const ux = to.cx - c.cx, uz = to.cz - c.cz, ul = Math.hypot(ux, uz) || 1;
      const gateOf = (k, sx, sz) => k.gates.reduce((a, q) => { const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0, d = ox * sx + oz * sz; return !a || d > a.d ? { q, d, ox, oz } : a; }, null);
      const go = gateOf(c, ux / ul, uz / ul), come = gateOf(to, -ux / ul, -uz / ul);
      if (!go || !come) continue;
      const cargo = pickOf(COURIER_CARGO), dist = Math.round(ul);
      const nm = (k) => k.name;
      out[c.id] = {
        id: this.nextId++, from: c.id, to: to.id, leave: day + .3 + rand() * .42, riders: 3 + Math.floor(rand() * 3),
        pay: Math.round(90 + dist * .32), dist, side: go.q.side, what: cargo.what,
        why: cargo.why.replace(/\{to\}/g, nm(to)).replace(/\{from\}/g, nm(c)),
        start: [go.q.cx + go.ox * 16, go.q.cz + go.oz * 16, Math.atan2(go.ox, -go.oz)],
        goal: [come.q.cx + come.ox * 18, come.q.cz + come.oz * 18],
      };
      if (sim.known(c)) sim.radio(c, `Courier run to ${nm(to)} today, leaving ${g.ui.clockText(out[c.id].leave)} from the ${sideWord(go.q.side)} gate. There is a seat in the line for anyone with their own bike. See the Town Hall.`);
    }
    return out;
  }

  courierFor(campId) { return this.courierRuns()[campId] || null; }

  // The way by road to the far gate, worked out once when the line leaves: every road cell (four blocks a side) counts its steps to
  // the road nearest the gate. A rider follows the count down; off the road, or nearly there, they make straight for the gate.
  courierRoute(goal, blocked = new Set()) {
    const L = this.g.layout, W = this.g.world, S = 4, NX = Math.ceil(WX / S), NZ = Math.ceil(WZ / S), dist = new Int32Array(NX * NZ).fill(-1), q = new Int32Array(NX * NZ);
    // Road, and clear: nothing standing on it (a barricade, a wreck, a wall across it) anywhere in the cell.
    const clear = (x, z) => { const y = Math.floor(W.terrainTop(x, z)); return !W.solid(x, y, z) && !W.solid(x, y + 1, z); };
    const road = (cx, cz) => {
      const x = cx * S, z = cz * S;
      return x + 3 < WX && z + 3 < WZ && !blocked.has(cx + cz * NX) && L.ground[(z + 2) * WX + x + 2] === G.ROAD && clear(x + 1, z + 1) && clear(x + 3, z + 1) && clear(x + 1, z + 3) && clear(x + 3, z + 3);
    };
    const gx = Math.floor(goal[0] / S), gz = Math.floor(goal[1] / S);
    let tail = 0;
    for (let r = 6; r <= 60 && !tail; r += 6) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const cx = gx + dx, cz = gz + dz, k = cx + cz * NX;
      if (cx < 0 || cz < 0 || cx >= NX || cz >= NZ || dx * dx + dz * dz > r * r || dist[k] >= 0 || !road(cx, cz)) continue;
      dist[k] = 0; q[tail++] = k;
    }
    for (let head = 0; head < tail; head++) {
      const k = q[head], cx = k % NX, cz = (k - cx) / NX, d = dist[k] + 1;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, nz = cz + dz, n = nx + nz * NX;
        if ((dx || dz) && nx >= 0 && nz >= 0 && nx < NX && nz < NZ && dist[n] < 0 && road(nx, nz)) { dist[n] = d; q[tail++] = n; }
      }
    }
    return { S, NX, NZ, dist, blocked, goal };
  }

  // The lead rider is stuck at (x, z): the road there does not go through, whatever it looked like. Round it, and the count again.
  // But if going round would be a long way round, it was most likely something in the way for a moment (the dead, another bike): the
  // road stays as it was.
  courierBlocked(b) {
    const cv = this.convoy, r = cv && cv.route;
    if (!r) return;
    const x = b.x + Math.sin(b.yaw) * 5, z = b.z - Math.cos(b.yaw) * 5, cx = Math.floor(x / r.S), cz = Math.floor(z / r.S);
    // (Measured from just behind the rider, on their side of what is in the way: past it, the count is short either way.)
    const near = (q) => { let best = -1; const bx = Math.floor((b.x - Math.sin(b.yaw) * 8) / q.S), bz = Math.floor((b.z + Math.cos(b.yaw) * 8) / q.S); for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const d = q.dist[bx + dx + (bz + dz) * q.NX]; if (d >= 0 && (best < 0 || d < best)) best = d; } return best; };
    const blocked = new Set(r.blocked);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) blocked.add(cx + dx + (cz + dz) * r.NX);
    const next = this.courierRoute(r.goal, blocked), was = near(r), now = near(next);
    if (was >= 0 && now >= 0 && now <= was * 1.25 + 40) cv.route = next;
  }

  // Which way the road goes from here toward the far gate: toward the lowest count within a few cells, or null if there is no road here.
  courierFlow(x, z) {
    const r = this.convoy && this.convoy.route;
    if (!r) return null;
    const { S, NX, NZ, dist } = r, cx = Math.floor(x / S), cz = Math.floor(z / S);
    let best = -1, bx = 0, bz = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue;
      const d = dist[nx + nz * NX];
      if (d >= 0 && (best < 0 || d < best || (d === best && dx * dx + dz * dz < (bx - cx) ** 2 + (bz - cz) ** 2))) { best = d; bx = nx; bz = nz; }
    }
    if (best <= 0) return null;
    const vx = bx * S + 2 - x, vz = bz * S + 2 - z, l = Math.hypot(vx, vz);
    return l > .5 ? [vx / l, vz / l] : null;
  }

  hasBike() { const B = this.g.bikes; return !!(B.ride || B.list.some((b) => b.owned && !b.broken && !b.npc)); }

  signCourier(c, run) {
    if (!run || run.taken || !this.hasBike()) return false;
    const g = this.g, to = g.layout.camps[run.to], nm = (k) => k.name;
    run.taken = true;
    const job = {
      id: run.id, type: 'courier', campId: c.id, fromId: c.id, toId: run.to, title: `Courier run to ${nm(to)}`,
      desc: `Ride with ${nm(c)}'s couriers to ${nm(to)}, carrying ${run.what}. They leave ${g.ui.clockText(run.leave)} from the ${sideWord(run.side)} gate, and they do not wait. Bring your own bike, and stay with them.`,
      reward: run.pay, status: 'active', leave: run.leave, riders: run.riders, start: run.start, goal: run.goal,
      x: run.start[0], z: run.start[1], y: STREET_Y,
    };
    this.active.push(job);
    this.took(job);
    g.ui.toast(`Courier run signed: ${nm(c)} to ${nm(to)}`);
    return job;
  }

  courierFail(j, why) {
    const g = this.g;
    if (this.convoy && this.convoy.job === j) {
      for (const b of this.convoy.bikes) if (b.npc) { const n = b.npc; g.bikes.unseat(n, false); b.locked = true; n.dest = j.toId; }
      this.convoy = null;
    }
    const i = this.active.indexOf(j);
    if (i >= 0) this.active.splice(i, 1);
    logQuest(g, j, 'failed', why);
    g.ui.banner('Courier run over', why);
    g.campSim.logNews({ kind: 'contract', campId: j.campId, title: j.title, text: why });
  }

  courierStep(j, dt) {
    const g = this.g, P = g.player, B = g.bikes, now = g.campSim.now(), to = g.layout.camps[j.toId];
    const cv = this.convoy && this.convoy.job === j ? this.convoy : null;
    if (!cv) {
      // Saved and loaded on the road: the line went on without you.
      if (j.riding) { this.courierFail(j, 'The convoy went on without you.'); return; }
      if (g.campSim.state[j.fromId].status !== 'holding' || g.campSim.state[j.toId].status !== 'holding') { this.courierFail(j, 'The run is off. One end of it is not there any more.'); return; }
      const atGate = Math.hypot(P.x - j.start[0], P.z - j.start[1]) < 70;
      if (now >= j.leave - .025 && !j.warned && !atGate) { j.warned = true; g.ui.toast(`The courier run to ${to.name} leaves soon from the gate.`, 'bad', 6); }
      if (now < j.leave) return;
      if (atGate && B.ride) {
        const bikes = B.spawnConvoy(j.start[0], j.start[1], j.start[2], j.riders, j.goal, j.fromId);
        this.convoy = { job: j, bikes, waitT: 0, route: this.courierRoute(j.goal) };
        j.riding = true;
        const lead = bikes[0].npc;
        if (lead) g.ui.floatSay(lead, pickOf(COURIER_RIDE), 3.2);
        g.ui.toast(`The couriers are off to ${to.name.replace(/\.$/, '')}. Stay with them.`);
        return;
      }
      if (now > j.leave + .03) this.courierFail(j, B.ride || atGate ? 'They left without you.' : 'They left without you. You needed to be at the gate, on your bike.');
      return;
    }
    const alive = cv.bikes.filter((b) => b.npc && !b.npc.dead);
    if (!alive.length) { this.convoy = null; this.courierFail(j, 'The convoy did not make it. Nobody is paying for that.'); return; }
    const lead = alive.find((b) => !b.ai.lead || !alive.includes(b.ai.lead)) || alive[0];
    // Whoever is in front now leads, and the rest follow them.
    if (lead.ai.lead) { lead.ai.lead = null; lead.ai.goal = j.goal; lead.ai.from = [lead.x, lead.z]; }
    for (const b of alive) if (b !== lead && b.ai.lead !== lead && !alive.includes(b.ai.lead)) b.ai.lead = lead;
    // A rider caught on something and left well behind, somewhere you cannot see, is back in the line: on the leader's track, in their place.
    alive.forEach((b, i) => {
      if (b === lead || Math.hypot(b.x - lead.x, b.z - lead.z) < 60 || Math.hypot(b.x - P.x, b.z - P.z) < 45) return;
      // (Where they come back is on the road the line has just ridden, far enough back, and never close by you: behind you, as a rule,
      // so they catch up from out of sight.)
      const tr = lead.ai.trail, back = 7 * (i + 1);
      let tx = null, tz = null, ty = lead.yaw, acc = 0;
      for (let k = tr.length - 1; k > 0; k--) {
        acc += Math.hypot(tr[k][0] - tr[k - 1][0], tr[k][1] - tr[k - 1][1]);
        if (acc >= back && Math.hypot(tr[k - 1][0] - P.x, tr[k - 1][1] - P.z) >= 40) { tx = tr[k - 1][0]; tz = tr[k - 1][1]; ty = Math.atan2(tr[k][0] - tx, -(tr[k][1] - tz)); break; }
      }
      if (tx === null) return;
      b.x = tx; b.z = tz; b.y = b.sy = B.ground(tx, tz, g.world.terrainTop(Math.floor(tx), Math.floor(tz)) + 2);
      b.yaw = ty; b.v = Math.max(0, lead.v * .8);
      if (b.npc) { b.npc.x = tx; b.npc.z = tz; }
    });
    j.x = lead.x; j.z = lead.z;
    // Wedged: six seconds without getting anywhere, and not waiting on you. Back on the road, a little further along it.
    const pr = cv.prog || (cv.prog = { x: lead.x, z: lead.z, t: 0 });
    if (lead.ai.hold || lead.ai.there || Math.hypot(lead.x - pr.x, lead.z - pr.z) > 6) { pr.x = lead.x; pr.z = lead.z; pr.t = 0; }
    else if ((pr.t += dt) > 6 && cv.route) {
      const r = cv.route, bx = Math.floor(lead.x / r.S), bz = Math.floor(lead.z / r.S);
      let best = -1, hx = 0, hz = 0;
      for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
        const d = r.dist[bx + dx + (bz + dz) * r.NX];
        if (d > 0 && (best < 0 || d < best)) { best = d; hx = bx + dx; hz = bz + dz; }
      }
      if (best > 0) {
        let nx = hx, nz = hz;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const d = r.dist[hx + dx + (hz + dz) * r.NX]; if (d >= 0 && d < best) { nx = hx + dx; nz = hz + dz; } }
        const x = hx * r.S + 2, z = hz * r.S + 2;
        lead.x = x; lead.z = z; lead.y = lead.sy = B.ground(x, z, g.world.terrainTop(x, z) + 2);
        lead.yaw = Math.atan2(nx - hx, -(nz - hz)); lead.v = 0; lead.ai.stuckT = 0; lead.ai.backT = 0;
        if (lead.npc) { lead.npc.x = x; lead.npc.z = z; }
      }
      pr.x = lead.x; pr.z = lead.z; pr.t = 0;
    }
    const d = Math.hypot(P.x - lead.x, P.z - lead.z);
    // Keeping it together: easing off when you drop back, stopping when you are well behind, and gone if you are lost.
    if (d > 420) { this.courierFail(j, 'You lost the convoy.'); return; }
    const behind = Math.hypot(P.x - j.goal[0], P.z - j.goal[1]) > Math.hypot(lead.x - j.goal[0], lead.z - j.goal[1]) - 8;
    lead.ai.slow = !behind ? undefined : d > 110 ? 0 : d > 60 ? 6 : d > 35 ? 13 : undefined;
    if (!lead.ai.there) lead.ai.hold = behind && d > 110;
    if (lead.ai.there && d < 70) {
      // There. Paid at the gate, and the riders walk the bikes in.
      for (const b of alive) { const n = b.npc; B.unseat(n, false); b.locked = true; n.dest = j.toId; n.fromCamp = j.fromId; }
      this.convoy = null;
      const i = this.active.indexOf(j);
      if (i >= 0) this.active.splice(i, 1);
      P.scrip += j.reward;
      logQuest(g, j, 'done');
      g.dialogue.deed(j.toId, 'help');
      P.discovered[j.toId] = true;
      g.stats.jobs++;
      g.ui.banner(`Delivered to ${to.name}`, `The couriers paid you ${j.reward.toLocaleString('en-US')} spades at the gate.`);
      g.audio.simple('coin');
      g.campSim.logNews({ kind: 'contract', campId: j.campId, title: j.title, text: `Delivered. Paid ${SPADE} ${j.reward.toLocaleString('en-US')}.` });
    }
  }

  update(dt) {
    const g = this.g, P = g.player, H = g.horde;
    this.courierRuns();
    for (const j of this.active.slice()) {
      if (returningToNpc(j)) this.followGiver(j);
      if (j.status !== 'active') continue;
      if (j.type === 'courier') { this.courierStep(j, dt); continue; }
      if (j.type === 'reunion') { this.reunionStep(j, dt); continue; }
      if (j.type === 'settle') { this.settleStep(j, dt); continue; }
      if (j.type === 'visit' && j.leader) { const n = g.npcs.leaderOf(j.campId), b = g.layout.camps[j.campId].boss; j.x = n ? n.x : b.x + .5; j.z = n ? n.z : b.z + .5; }   // (they walk about)
      const d = Math.hypot(P.x - j.x, P.z - j.z);
      if (!j.reached && d < (REACH[j.type] || 0) && (j.type !== 'bounty' || j.spawned)) j.reached = true;
      if (j.type === 'defend') continue;
      if (j.type === 'night') { this.endNights(j, g.campSim.now()); continue; }
      if (j.type === 'patrol') {
        this.endPatrolDays(j, g.campSim.now());
        if (j.status === 'active') this.walkPatrol(j, Math.hypot(P.x - j.x, P.z - j.z));
        continue;
      }
      if (j.type === 'migrate') {
        const to = g.layout.camps[j.campId];
        if (g.campSim.state[to.id].status !== 'holding') {
          // It went while you were on your way. The road goes on.
          const next = g.campSim.refugeFor(to), from = g.layout.camps[j.fromId];
          j.ended = 'failed';
          this.active.splice(this.active.indexOf(j), 1);
          if (next) { this.startMigrate(from, next, j.escort); g.ui.banner(`${to.name} is gone too`, `Keep walking. Next is ${next.name}.`); }
        } else if (j.escort && H.campAt(P.x, P.z, 6) && H.inCamp(P.x, P.z, 6) === to) {
          // You brought them in. The Town Hall pays out, like any other job.
          j.status = 'done';
          if (to.clerk) { j.x = to.clerk.x; j.z = to.clerk.z; }
          P.discovered[to.id] = true;
          g.ui.banner(`${g.layout.camps[j.fromId].name}'s people are safe`, `Collect your pay at the ${to.name} Town Hall.`);
          g.audio.simple('coin');
        } else if (!j.escort && H.campAt(P.x, P.z, 6) && H.inCamp(P.x, P.z, 6) === to) {
          j.ended = 'done';
          this.active.splice(this.active.indexOf(j), 1);
          P.discovered[to.id] = true;
          g.ui.banner(`You made it to ${to.name}`, g.npcs.admitted(to.id) ? 'The Town Hall can put your name down, if you want a place here.' : `They want ${g.npcs.citizenFee(to.id).toLocaleString('en-US')} spades at the gate. Their patrols sell papers.`);
          g.audio.simple('coin');
        }
        continue;
      }
      // Nothing left on the block? Something will come. The dead move into wherever has gone quiet.
      if (j.type === 'kill' && (j.crowdT = (j.crowdT || 0) - dt) <= 0) {
        j.crowdT = 7;
        const left = j.need - j.got;
        H.ensurePop(j.x, j.z, left * 1.2);
        if (d < 240) {
          let here = 0;
          H.forRadius(j.x, j.z, 70, () => { here++; });
          if (here < Math.min(left + 5, 28)) {
            H.setMigrationTarget(`job${j.id}`, j.x, j.z, 40);
            H.sendMigrants(j.x, j.z, Math.max(6, Math.min(26, left - here + 8)), 90, 170);
          }
        }
      }
      if (j.type === 'bounty' && !j.spawned && d < 200) {
        for (let t = 0; t < 40 && !j.spawned; t++) {
          const a = rand() * 6.283, r = t * .6;
          const got = g.npcs.addGang(Math.floor(j.x + Math.cos(a) * r), Math.floor(j.z + Math.sin(a) * r), j.left, j.id);
          // Holed up in a building: the marker goes to their door, not the street they were last seen on.
          if (got) {
            j.spawned = true;
            if (got.cx !== undefined) { j.x = got.cx; j.z = got.cz; }
            // A crew that has set up somewhere has been keeping the dead down round it: there are fewer about than usual.
            g.horde.thinAround(Math.floor(j.x), Math.floor(j.z), 110, .75);
          }
        }
      }
      // And they keep them down while they are there: a crew does not sit in the middle of a horde.
      if (j.type === 'bounty' && j.spawned && d < 320 && ((j.thinT = (j.thinT || 0) - dt)) <= 0) {
        j.thinT = 6;
        g.horde.thinAround(Math.floor(j.x), Math.floor(j.z), 100, .3);
      }
      if (j.type === 'hold' && d < 16) {
        j.held += dt;
        j.pulse = (j.pulse || 0) - dt;
        if (j.pulse <= 0) {
          j.pulse = 4;
          g.horde.noise(j.x, j.z, 110, .8);
          g.audio.simple('beep', j.x, STREET_Y + 2, j.z);
        }
        if (j.held >= j.time) this.finish(j);
      }
    }
  }

  nearObjective(x, y, z) {
    for (const j of this.active) {
      if (j.type === 'fetch' && j.status === 'active' && Math.hypot(x - j.x, z - j.z) < 3.4) return { job: j, label: j.favour ? `Take: ${j.title}` : j.item ? `Take ${j.item}` : 'Collect the supply cache' };
    }
    return null;
  }

  collect(job) {
    this.finish(job);
  }

  toSave() {
    return { active: this.active, nextId: this.nextId };
  }

  fromSave(s) {
    if (!s) return;
    this.active = s.active || [];
    for (const j of this.active) if (j.type === 'bounty') j.spawned = false;
    this.convoy = null; this.courierDay = -1;
    this.nextId = s.nextId || 1;
    // A save from before the town halls: whatever was owed moves there, and a defence under way becomes the commission it would be now.
    const sim = this.g.campSim, camps = this.g.layout.camps;
    for (const j of this.active.slice()) {
      const c = camps[j.campId];
      if (j.type === 'defended' && c.clerk) {
        j.x = c.clerk.x; j.z = c.clerk.z;
        // A save from before these named their operation: the description still does.
        const named = j.op || ((j.desc || '').match(/^Operation (\S+) succeeded/) || [])[1];
        if (named) j.op = named;
        j.title = named ? `Collect pay for Operation ${named}` : 'Collect pay for Operation';
      }
      if (j.type === 'night' && j.status === 'done') j.title = 'Collect pay for Night shift';
      if (j.type === 'patrol' && j.status === 'done') j.title = 'Collect pay for Patrol';
      if (j.type === 'defend' && j.plan === 'patrol') {
        j.type = 'patrol';
        j.title = `Patrol contract: ${c.name}`;
      }
      if (j.type === 'clearing') {
        j.type = 'night';
        j.title = `Night shift contract: ${c.name}`;
        j.quota = this.nightQuota(c);
        j.k = Math.floor(this.g.day + this.g.tod - OP_PAY.nightStart) + 1;
        j.shiftKills = 0; j.streak = 0; j.earned = 0;
        j.desc = `${j.quota} infected near the walls of ${c.name} every night from nine till five, ${OP_PAY.nights} nights in a row, for ${SPADE} ${OP_PAY.shift} a shift, ${SPADE} ${OP_PAY.shiftOp} during an operation. Collect it all at the Town Hall after the last one. Miss a night and the contract ends with nothing paid. Nothing if the settlement falls.`;
      }
      // Patrols signed on the old terms start fresh on the new ones. Anything they already paid out stays paid.
      if (j.type === 'patrol' && j.k === undefined) {
        j.posts = this.patrolPosts(c);
        j.next = 0;
        j.x = j.posts[0].x; j.z = j.posts[0].z;
        j.k = Math.floor(this.g.day + this.g.tod - OP_PAY.patrolStart);
        j.walked = false; j.waiting = false; j.streak = 0; j.earned = 0;
        j.desc = `Check the ${j.posts.length} corners outside the wall of ${c.name} once a day, ${OP_PAY.days} days in a row, for ${SPADE} ${OP_PAY.shift} a shift, ${SPADE} ${OP_PAY.shiftOp} during an operation. Collect it all at the Town Hall after the last one. Miss a day and the contract ends with nothing paid. Nothing if the settlement falls.`;
      }
      if (j.type === 'defend' && j.plan === 'vanguard') {
        j.title = j.title.replace('Vanguard contract: ', '').replace('Operation contract: ', 'Operation ');
        if (j.dock === undefined) j.dock = 1;
      }
      if (j.type === 'defend' && !j.plan) {
        const op = sim.state[j.campId].op || (sim.state[j.campId].status === 'holding' ? sim.openOp(c, sim.state[j.campId], true) : null);
        if (!op) { this.active.splice(this.active.indexOf(j), 1); continue; }
        j.plan = 'commission'; j.op = op.name; j.vKills = 0; j.title = `Commission: Operation ${op.name}`;
        j.desc = `${SPADE} ${OP_PAY.commission} for every infected you put down near the walls of ${c.name}, paid at the Town Hall when the operation succeeds.`;
      }
    }
    this.refreshCrowds();
  }
}
