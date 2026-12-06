// The words on the town hall's board: a name for each job and a few lines on it, put together from where it is, what it is
// for and who asked, so no two read the same. Every piece here is a part of a sentence or a whole one; the board picks a reason,
// what to do, and now and then a last word, and names it after the place or the thing.

const pick = (r, a) => a[Math.floor(r() * a.length)];
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

// Infected to put down. Why the block needs to be quiet, then how many.
const CULL = {
  titles: ['Quiet {street}', 'Clear {street}', 'A crowd in {area}', 'Thin out {area}', 'Open {street} again', '{n} on {street}', 'The way through {area}', 'Make {area} walkable'],
  titlesRural: ['A crowd in {area}', 'Thin out {area}', 'Clear the {dir} road', 'The way through {area}', 'Make {area} walkable', '{n} on the {dir} road'],
  why: [
    'The runners going {dir} have started taking the long way round {area}, and the long way costs them a day.',
    'A crowd has settled at {place} and every week it is a little closer to us.',
    'We lost a cart at {place} on Tuesday. Nobody was hurt. Next time somebody will be.',
    '{poster} wants the salvage teams back in {area}, and they will not go while it is like this.',
    'The water run passes {place}. It has to keep passing it.',
    'Whatever is drawing them into {area}, they keep coming. We cannot fix that, but we can thin them.',
    'There is a pharmacy near {place} nobody has been able to reach since spring.',
    'The lookouts count more of them at {place} every morning.',
  ],
  what: ['Put down {n} of them.', 'Kill {n}. Count them.', 'We need {n} fewer of them out there.', '{n} of them, and the street is ours for a while.'],
  last: ['', '', 'Do not try to do it quietly. You will not manage it.', 'Bring the count back to {poster}.', 'The ones in the shade are slower. Not by much.', 'If it gets bad, the rooftops are better than the doorways.'],
};

// A cache to bring back: what is in it, and the story of how it came to be out there.
const CACHES = [
  { name: 'insulin', titles: ['Cold chain', 'The cooler at {place}', 'Insulin'], why: 'There is a cooler of insulin at {place}, if the ice packs held. Two people here need it, and one of them is eleven.' },
  { name: 'seed stock', titles: ['Seed stock', 'Next year’s planting', 'The seed boxes'], why: 'A garden centre at {place} had its seed stock boxed up and ready to go before it all went wrong. It is still sitting there.' },
  { name: 'filters', titles: ['Water filters', 'Clean water', 'The filter crate'], why: 'A crate of water filter cartridges never made it off a delivery van at {place}. Ours are on their last month.' },
  { name: 'radio parts', titles: ['Valves and wire', 'Radio parts', 'Spares for the set'], why: '{poster} says there is a ham operator’s shack near {place}, and the set here is held together with tape.' },
  { name: 'ammunition', titles: ['The ammo locker', 'Rounds', 'A locker at {place}'], why: 'A security firm kept a locker at {place}. Our last team got the door open and then had to run.' },
  { name: 'the supply bag', titles: ['What they dropped', 'The dropped bag', 'Left behind at {place}'], why: 'Our last team got swarmed at {place} and dropped the bag to get away. They all came back. The bag did not.' },
  { name: 'antibiotics', titles: ['Antibiotics', 'The clinic shelves', 'A course of pills'], why: 'A walk-in clinic at {place} might still have antibiotics behind the counter. Somebody here has a wound that is not closing.' },
  { name: 'tools', titles: ['The tool chests', 'Tools for the wall', 'A builder’s yard'], why: 'There are tool chests in a builder’s yard at {place}. Half the wall repairs here are being done with one hammer.' },
  { name: 'a letter', titles: ['A letter home', 'For the family', 'What they kept'], why: 'A family here left a tin of photographs and papers at {place} when they ran. They ask about it every week.' },
  { name: 'fuel', titles: ['Diesel', 'Jerrycans', 'Fuel for the generator'], why: 'Somebody hid jerrycans of diesel at {place} and wrote it on our board before they died. The generator is running on fumes.' },
];
const FETCH = {
  what: ['It is marked on your map. Bring it back here.', 'Get it, and get it back here in one piece.', 'The spot is on your map. In and out.', 'You will know it when you see it. Carry it home.'],
  last: ['', '', 'Whatever else is in there is yours.', 'Do not open it out there. Open it here.', 'If someone else got there first, come back and tell us.', 'Go in daylight if you can.'],
};

// Run a relay: switch on a transmitter at a spot and stay near it while it works. Why it has to be there, and why it is loud.
const RELAY = {
  titles: ['Repeater on {street}', 'A signal past {area}', 'Relay at {place}', 'Get {camp} heard', 'Open channel, {street}', 'The team in {area}'],
  titlesRural: ['A signal past {area}', 'Get {camp} heard', 'Relay, {dir} side', 'The team in {area}', 'High ground in {area}'],
  why: [
    'Our set does not carry past {area}. A relay at {place} would get us through to the next settlement.',
    'A salvage team went {dir} three days ago and we have not heard from them since. They will be listening.',
    '{poster} wants the weather band out past {area}. People on the road need to know when the storms are coming.',
    'There is a mast at {place} with its power cut. Put the relay on it and the whole {dir} side can hear us.',
    'The settlements are swapping a list of who is alive where. We are not on it, because nobody can hear us.',
    'Somebody keeps transmitting from out {dir} on our channel, always the same few words. We want a fix on them.',
  ],
  what: ['Switch it on and stay with it for {time} seconds.', 'Keep it running for {time} seconds, close enough to hear it.', 'It needs {time} seconds on the air. Stay near it.'],
  last: ['It is loud. Everything nearby will come and look.', 'The noise brings them. Pick where you stand before you switch it on.', 'Expect company. A lot of it.', 'Have somewhere to stand with your back to a wall.'],
};

// A crew to deal with: who leads it, what they have been doing, and to whom.
const BOUNTY = {
  titles: ['{boss}’s crew', 'Wanted: {boss}', 'Road agents in {area}', 'Settle {boss}', 'Trouble on {street}', '{boss}, {area}'],
  titlesRural: ['{boss}’s crew', 'Wanted: {boss}', 'Road agents in {area}', 'Settle {boss}', 'The {dir} road'],
  why: [
    '{boss} has set up a toll at {place}. Anyone going through pays, or does not come back.',
    'A water cart went missing near {place}. The driver walked home without his boots. He says it was {boss}.',
    '{boss} and {crew} have been robbing our runners in {area}.',
    '{boss} and {crew} stripped a trader at {place} and left her tied to a lamp post for the dead to find. She got loose. Barely.',
    'Somebody has been taking shots at our salvage teams in {area}. {boss}, from what we hear, and {crew}.',
    '{boss} used to be one of ours. Took a rifle and a week of food on the way out, and has been picking off our teams around {place} ever since.',
  ],
  what: ['End it.', 'Put a stop to it.', 'Make sure it does not happen again.', 'They will not stop on their own.'],
  last: ['', 'They will see you coming. Let them.', '{boss} does not run. The rest do.', 'Bring back anything of ours you find on them.'],
};

const crewOf = (gang) => (gang - 1 > 1 ? `${gang - 1} others` : gang > 1 ? 'one other' : 'nobody else');

// The name and the briefing for a job. v: { r: random, type, street, area, place, dir, camp, poster, n, gang, boss, time }.
export function jobText(v) {
  const r = v.r, rural = !v.street, low = (t) => String(t || '').replace(/^The /, 'the ');
  const sub = { ...v, area: low(v.area), place: low(v.place), crew: crewOf(v.gang || 1) };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const titleOf = (T) => cap(fill(pick(r, rural && T.titlesRural ? T.titlesRural : T.titles), sub));
  const join = (...parts) => parts.map((p) => cap(fill(p, sub))).filter(Boolean).join(' ');
  if (v.type === 'kill') return { title: titleOf(CULL), desc: join(pick(r, CULL.why), pick(r, CULL.what), pick(r, CULL.last)) };
  if (v.type === 'fetch') {
    const k = pick(r, CACHES);
    return { title: cap(fill(pick(r, k.titles), sub)), desc: join(k.why, pick(r, FETCH.what), pick(r, FETCH.last)), cache: k.name };
  }
  if (v.type === 'bounty') return { title: titleOf(BOUNTY), desc: join(pick(r, BOUNTY.why), pick(r, BOUNTY.what), pick(r, BOUNTY.last)) };
  return { title: titleOf(RELAY), desc: join(pick(r, RELAY.why), pick(r, RELAY.what), pick(r, RELAY.last)) };
}
