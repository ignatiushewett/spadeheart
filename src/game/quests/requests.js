// Work asked of you face to face by the people of a settlement: a trader short of stock or robbed, somebody who left something behind or
// needs medicine for someone, somebody whose work outside the wall is overrun, somebody waiting on word from out there. Each is one of the
// four kinds of job a settlement has always had (clear the dead somewhere, fetch something, hold a relay, deal with a crew), in the words of
// whoever asks, and paid either back with them or, when the work is for the whole settlement, at the Town Hall. Some come with an extra you
// can do while you are at it, for a little more. Most people, most days, need nothing from you.

const pick = (r, a) => a[Math.floor(r() * a.length)];
export const fillIn = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// What each trader's stall is called, and what they run short of.
export const STALL = { general: 'general store', food: 'food stall', bar: 'bar', builder: 'lumber yard', junk: 'scrap stall', mechanic: 'garage', medic: 'clinic', arms: 'gun stall' };
const STOCK = {
  general: 'the tinned food', food: 'the flour sacks', bar: 'the case of spirits', builder: 'the box of nails and hinges', junk: 'the van of scrap',
  mechanic: 'the engine parts', medic: 'the box of dressings', arms: 'the ammunition crate',
};

// How sure it is that somebody needs a hand today: a trader more often than anyone else.
export const NEED = { vendor: .5, resident: .25 };

// Going after whoever robbed a trader is a good deal harder than anything else people ask of you, so they only ask it of somebody with a
// name there: well past Trusted (people/dialogue.js STANDING), three or four jobs on from the two quests a new game opens with, and more
// than that in a settlement you did not start in. Until then a trader only ever needs something fetched.
export const BOUNTY_STANDING = 40;

// Asking. The words for it are the player's, so they are plain; which of them is used goes with the person.
export const ASK_HELP = ['Need any help?', 'Anything I can do for you?', 'Need a hand with anything?', 'You look like you could use some help.', 'Got any work going?'];
export const NO_NEED = {
  vendor: ['Business is slow, but I am managing. Ask me another day.', 'Not unless you are buying.', 'I am all right for now. Kind of you, though.'],
  resident: ['We are getting by, thanks.', 'Not today. Ask me again some time.', 'I am fine. Nobody asks that much any more. Thank you.', 'Unless you can make it rain, no.', 'No. But I will remember you asked.'],
};
export const TAKE = [['I will see to it.', 'Thank you. Really.'], ['Leave it with me.', 'You are a good one. Mind how you go.'], ['I will do it.', 'I will hold you to that.']];
export const DECLINE = [['Not right now.', 'Fair enough. If you change your mind, I will be here.'], ['Sorry, I cannot.', 'All right. Another time, maybe.']];
export const BUSY = 'You have got your hands full already, by the look of you. Come back when you have finished something.';
export const DONE = [['It is done.', 'You did it? Here. As promised.'], ['About what you asked: done.', 'I did not think I would see that again. Thank you. Here.']];

// Each request: who asks (a trader, anyone, or someone whose work is out past the wall), the kind of job, where it is paid, and the words.
// Its name is a turn of phrase, an old song or a pun, the way the old wasteland stories named theirs; what it actually asks of you is in
// its steps. Some names go with what is asked for (a diary, insulin, a bar's stock) and are picked from along with the rest.
// {first} their first name, {stall} their stall, {item} what is to be fetched, {place} {area} {dir} where, {boss} {crew} who, {n} how many,
// {kin} who it is for, {work} where they work.
export const REQUESTS = {
  restock: {
    who: 'trader', type: 'fetch', payAt: 'giver',
    title: ['Special Delivery', 'Empty Shelves', 'Lost in Transit', 'Supply and Demand', 'Back in Stock'],
    byRole: { general: ['Canned Heat'], food: ['Our Daily Bread'], bar: ['Last Call', 'One for the Road'], builder: ['Nuts and Bolts'], junk: ['One Man\u2019s Trash'],
      mechanic: ['Spare Parts'], medic: ['Patch Job'], arms: ['Lock and Load'] },
    say: [
      'I am down to nothing, and the last delivery never made it in. The van is still sitting at {place}, {dir} of here, with {item} in the back. Bring it to me and I will pay you myself.',
      'A runner was bringing me {item} and dropped the lot at {place} when the dead came out of the shops. Nobody has been back for it. You could.',
    ],
    go: ['Find {item} at {place}', 'Head {dir} to {place}'],
    act: ['Pick up {item}', 'Load up {item}'],
    extra: { kind: 'kills', need: 8, text: 'Thin out the dead round {place}', why: 'so the next delivery gets through' },
  },
  thieves: {
    who: 'trader', type: 'bounty', payAt: 'giver',
    title: ['Daylight Robbery', 'Honor Among Thieves', 'Five-Finger Discount', 'Stick \u2019Em Up', 'Wanted: {boss}', 'Crime Doesn\u2019t Pay'],
    say: [
      'Somebody cleaned out my stall two nights back. {boss} and {crew}, from what people say. They are holed up near {place}. Make them sorry, and I will make it worth your while.',
      'I had a strongbox under the counter. Had. {boss} walked off with it in broad daylight, and {crew} stood about grinning. They are out by {place}, {dir} of here.',
    ],
    go: ['Track {boss} down near {place}', 'Find {boss}\u2019s crew near {place}'],
    act: ['Deal with {boss} and the crew', 'Stop {boss} for good'],
  },
  keepsake: {
    who: 'anyone', type: 'fetch', payAt: 'giver',
    things: [['photographs', 'the photo album', 'photographs', ['Picture Perfect', 'Snapshots']], ['letters', 'the box of letters', 'letters', ['Return to Sender', 'Signed, Sealed, Delivered']],
      ['father\u2019s watch', 'the watch', 'watch', ['Borrowed Time', 'Time After Time']],
      ['kids\u2019 drawings', 'the folder of drawings', 'drawings', ['Fridge Art']], ['wedding ring', 'the ring box', 'ring', ['With This Ring', 'Till Death Do Us Part']],
      ['late wife\u2019s diary', 'the diary', 'diary', ['Dear Diary', 'Between the Lines']]],
    title: ['What We Left Behind', 'Memory Lane', 'Something to Remember'],
    say: [
      'When we ran, I left my {thing} behind at {place}. Nothing anyone else would want. It is all I have left of before. Would you look?',
      'There is a house at {place}, {dir} of here. Ours, once. My {thing} should still be in it, if nobody has been through. I cannot go back there. Could you?',
    ],
    go: ['Search {place} for {item}', 'Find the house at {place}'],
    act: ['Take {item}', 'Pick up {item}'],
  },
  medicine: {
    who: 'anyone', type: 'fetch', payAt: 'giver',
    meds: [['antibiotics', 'the antibiotics', ['Bitter Pill']], ['insulin', 'the insulin cooler', ['Cold Comfort', 'Sugar Crash']],
      ['inhalers', 'the inhalers', ['Catch Your Breath', 'Take My Breath Away']], ['heart pills', 'the heart pills', ['Change of Heart', 'Heartbreaker']]],
    kin: ['my daughter', 'my husband', 'my brother', 'my mother', 'my friend', 'my son', 'my wife'],
    title: ['Doctor\u2019s Orders', 'Just What the Doctor Ordered', 'House Call', 'Bedside Manner'],
    say: [
      '{Kin} is sick, and the clinic here is out of {med}. There is a pharmacy at {place} that might still have some. Please.',
      'I need {med}. Not for me, for {kin}. The pharmacy at {place}, {dir} of here, had not been picked clean, last I heard.',
    ],
    go: ['Find the pharmacy at {place}', 'Head {dir} to the pharmacy at {place}'],
    act: ['Take {item}', 'Find {item} on the shelves'],
    extra: { kind: 'bring', item: 'bandage', need: 2, text: 'Bring two bandages as well', why: 'for the wound' },
  },
  clear: {
    who: 'worker', type: 'kill', payAt: 'hall',
    title: ['Clean Sweep', 'Pest Control', 'Dead Weight', 'Taking Out the Trash'],
    byWork: { farm: ['Weeding Season', 'Bad Harvest'], work: ['Overtime', 'A Hard Day\u2019s Work'], road: ['Roadkill'] },
    say: [
      'We cannot work out at {work} with them wandering about. Put down {n} of them, and the Town Hall will see you right.',
      'Three of us went out to {work} this morning and two came back in a hurry. Put down {n}, and tell the Town Hall I sent you.',
    ],
    go: ['Head out to {place}', 'Get out to {place}'],
    act: ['Put down {n} infected', 'Clear {n} infected off {work}'],
  },
  signal: {
    who: 'anyone', type: 'hold', payAt: 'giver',
    kin: ['my brother', 'my sister', 'my old crew', 'my son', 'my wife'],
    title: ['Calling All Survivors', 'Radio Silence', 'Is Anybody Out There?', 'Over and Out', 'Static', 'Can You Hear Me?'],
    say: [
      '{Kin} went {dir} with a salvage team and nobody has heard from them since. If somebody put a relay up at {place}, they might hear us. I would pay to know.',
      'There is a mast at {place}. Get a signal out from it, so {kin} knows where we are.',
    ],
    go: ['Get to {place}', 'Find the mast at {place}'],
    act: ['Keep the relay on the air', 'Hold the relay until it is through'],
    extra: { kind: 'kills', need: 10, text: 'Put down 10 of what the relay brings', why: '' },
  },
};

// Which request a person has: a trader is short of stock or, if they trust you with it, has been robbed; someone working out past the wall wants it cleared; anybody
// else has lost something, needs medicine, or wants word sent out. A patient in the clinic only ever needs medicine.
export function requestKind(n, r, standing = 0) {
  if (n.kind === 'vendor') return r() < .6 || standing < BOUNTY_STANDING ? 'restock' : 'thieves';
  if (n.patient) return 'medicine';
  const work = n.task && (n.task.kind === 'farm' || n.task.kind === 'work');
  if (work && r() < .55) return 'clear';
  const x = r();
  return x < .4 ? 'keepsake' : x < .8 ? 'medicine' : 'signal';
}

// Where somebody's work is, for a request to clear it.
const workOf = (n, dir) => (n.task && n.task.kind === 'farm' ? `the ${dir} fields` : n.task && n.task.kind === 'work' ? `the ${dir} work yard` : `the ${dir} road`);

// The words for one request. v: { r, kind, first, role, place, area, dir, boss, gang, n }. Gives the job's title, what they say, its two
// steps, what it fetches (if it is a fetch) and its extra (if it has one), all filled in.
export function requestText(v, n = {}) {
  const R = REQUESTS[v.kind], r = v.r, crew = v.gang - 1 > 1 ? `${v.gang - 1} others` : v.gang > 1 ? 'one other' : 'nobody else';
  const sub = { first: v.first, stall: STALL[v.role] || 'stall', place: v.place, area: v.area, dir: v.dir, boss: v.boss || '', crew, n: v.n, work: workOf(n, v.dir) };
  if (v.kind === 'restock') sub.item = STOCK[v.role] || 'the stock';
  let names = [];
  if (v.kind === 'restock') names = R.byRole[v.role] || [];
  if (v.kind === 'clear') names = R.byWork[n.task && (n.task.kind === 'farm' || n.task.kind === 'work') ? n.task.kind : 'road'];
  if (v.kind === 'keepsake') { const [thing, item, short, own] = pick(r, R.things); Object.assign(sub, { thing, item, short }); names = own; }
  if (v.kind === 'medicine') { const [med, item, own] = pick(r, R.meds), kin = pick(r, R.kin); Object.assign(sub, { med, Med: cap(med), item, kin, Kin: cap(kin) }); names = own; }
  if (v.kind === 'signal') { const kin = pick(r, R.kin); Object.assign(sub, { kin, Kin: cap(kin), kinShort: kin.replace(/^my /, '') }); }
  const f = (s) => cap(fillIn(s, sub));
  const out = { title: f(pick(r, [...R.title, ...names, ...names])), say: f(pick(r, R.say)), steps: [f(pick(r, R.go)), f(pick(r, R.act))], payAt: R.payAt, type: R.type, item: sub.item };
  if (R.extra) out.extra = { ...R.extra, text: f(R.extra.text), got: 0 };
  return out;
}
