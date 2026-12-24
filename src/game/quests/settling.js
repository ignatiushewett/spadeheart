// The second quest of a new game: finding your feet in the settlement that has just put you on its books. Nobody tells you where to go. You
// meet some of the people, whoever you like, and the last of it is taking a job from somebody who needs one done. A few more things to try are optional. It is played from npcs.js (Jobs.startSettling, settleStep), and its steps are
// worked out in queststeps.js, both from what is here.

export const SETTLING = { title: 'Getting to Know You', people: 4, standing: 4 };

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

// Whether you have met enough of them, and there is only the job left to find.
const met = (j) => j.met.length >= j.people;
export const settled = (j) => met(j) && !!j.hired;

// Its steps: who to meet; then the job; and what you can leave, last, up from the start.
export function settlingSteps(j, camp) {
  const out = [{ text: `Meet some of the people in ${camp}`, done: met(j), count: met(j) ? '' : `${j.met.length} / ${j.people}`, kind: 'req' }];
  // (Somebody may have asked you already, on your way round.)
  if (j.hired || met(j)) out.push({ text: 'Find somebody who needs a hand, and take the job', done: !!j.hired, count: '', kind: 'req' });
  for (const k of Object.keys(TRY)) out.push({ text: `${TRY[k]} (optional)`, done: !!j.tried[k], count: '', kind: 'opt' });
  return out;
}
