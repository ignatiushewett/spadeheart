// The second quest of a new game: finding your feet in the settlement that has just put you on its books. Nobody tells you where to go. You
// meet some of the people, come across some of what is there, in whatever order you like, and the last of it is taking a job from somebody
// who needs one done. A few more things to try are optional. It is played from npcs.js (Jobs.startSettling, settleStep), and its steps are
// worked out in queststeps.js, both from what is here.

export const SETTLING = { title: 'Getting to Know You', people: 4, places: 4, standing: 4 };

// Things to try that you can leave: what each is called in the steps. Every one done is worth a little more of a name here.
export const TRY = { trade: 'Buy or sell something', wall: 'Climb up on the wall', sleep: 'Sleep in a bed' };

// Who pays you for the first job sends you off to do it, each settlement's clerk in their own way.
const SAY = {
  bryant: 'You are on the books now, so people will stop asking for your number and start asking for your name. Walk round the compound. Talk to a few of them. Somebody will need a hand with something, and when they do, say yes. I have contracts here as well, when you want them.',
  battery: 'You are on the books now. Walk the boards a bit. See who does what, and let them see you. Somebody out there is always short of a pair of hands. When you want something steadier, I have contracts.',
  wash: 'You are on the books now. The Assembly likes people to know who they are standing next to, so walk about, say hello, see what we have built here. Then lend somebody a hand. There are contracts with me, when you are ready for one.',
  union: 'You are on the roster now, and you have the run of the place. Learn the ground. Learn the names. Then make yourself useful to one of them. Contracts are signed here, with me.',
  sheep: 'Work done, wage paid. That is how it goes here, and you are on the books for it. Now go and see the rest of the place, and speak to your neighbors. One of them will have something that needs doing. They always do. The contracts are here with me.',
  morning: 'Paid, and in one piece. You are on the books now. Go and see what we do here, and talk to people, the ones who feel up to it. Some of them could use somebody with two good legs. I have contracts too, for when you want them.',
  garvey: 'You did right by the block, and you are on the books for it. Now go and meet the block. Say hello, see what is what. Somebody will have something they need doing, and that is how you get to be from here. I have contracts, too, when you want one.',
};
export const settlingSay = (key) => SAY[key] || 'You are on the books now. Have a look round, and talk to people. Somebody will need a hand with something. I have contracts, too.';

// What there is to come across, by what is built there (camps.js), and what to know about each. Not the Town Hall: you have been.
export const PLACES = {
  clinic: ['The clinic', 'The doctor sees to wounds and bites, for a price.'],
  bar: ['The bar', 'A drink, a seat, and whatever people are saying.'],
  mechyard: ['The garage', 'Fuel, and a bike for anyone who can pay for it.'],
  school: ['A school', 'Lessons go on through the day.'],
  kitchen: ['A kitchen', 'Most people here eat out of the same few pots.'],
  workshop: ['A workshop', 'Anything that breaks here is mended here.'],
  garden: ['A garden', 'What comes up here is what there is to eat.'],
  crops: ['The fields', 'What comes up here is what there is to eat.'],
  greenhouse: ['The greenhouse', 'Something green, whatever the weather.'],
  well: ['A well', 'Clean water, for as long as the wall holds.'],
  stable: ['The stables', 'Still kept, after everything.'],
  windmill: ['The windmill', 'You can see it from a long way out.'],
  range: ['The firing range', 'They practice here. It shows.'],
  ferry: ['The ferry', 'It has not been anywhere in a while.'],
  court: ['The basketball court', 'Somebody still keeps the lines painted.'],
  graves: ['The graves', 'Everyone this place has lost.'],
};
// And the stalls worth knowing about, by who keeps them.
export const STALLS = {
  arms: ['A gun stall', 'Weapons, and what goes in them.'],
  builder: ['A lumber yard', 'Planks and blocks, to build with.'],
};

// What you are at, standing at x, z in settlement c: the key of a place you have not come across yet, or null.
export function placeAt(c, x, z, seen = []) {
  for (const p of c.parts) if (PLACES[p.t] && !seen.includes(p.t) && x > p.x0 - 1.5 && x < p.x1 + 2.5 && z > p.z0 - 1.5 && z < p.z1 + 2.5) return p.t;
  for (const v of c.vendors) if (STALLS[v.role] && !seen.includes(v.role) && Math.hypot(v.x - x, v.z - z) < 4.5) return v.role;
  return null;
}

// Whether the walk about is over, and there is only the job left to find.
export const lookedRound = (j) => j.met.length >= j.people && j.seen.length >= j.places;
export const settled = (j) => lookedRound(j) && !!j.hired;

// Its steps, all of them up at once, to be done in any order; then the job; and what you can leave, last.
export function settlingSteps(j, camp) {
  const some = (n, of) => (n >= of ? '' : `${n} / ${of}`), out = [
    { text: `Meet some of the people in ${camp}`, done: j.met.length >= j.people, count: some(j.met.length, j.people), kind: 'req' },
    { text: 'See what there is here', done: j.seen.length >= j.places, count: some(j.seen.length, j.places), kind: 'req' },
  ];
  // (Somebody may have asked you already, on your way round.)
  if (j.hired || lookedRound(j)) out.push({ text: 'Find somebody who needs a hand, and take the job', done: !!j.hired, count: '', kind: 'req' });
  for (const k of Object.keys(TRY)) out.push({ text: `${TRY[k]} (optional)`, done: !!j.tried[k], count: '', kind: 'opt' });
  return out;
}
