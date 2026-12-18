// Two voices, alternating. The first person is doing the job in question.
const exchanges = {
  teach: [
    ["Where does the top road take you, {name}?", "{near}, in the end.", "And halfway there?", "The seed shop. Mum used to let me pick a packet."],
    ["Read the address back to me.", "The motel past {near}. Room six.", "Good. Leave room for the name."],
    ["Six bunks, two shifts. How many can sleep?", "Twelve. Unless my brother's on the top one.", "Still kicking?", "All night."],
    ["How did you get thirty?", "I counted the windows twice.", "Show me where you started."],
  ],
  farm: [
    ["See the little double leaves there?", "I pulled a handful of those yesterday.", "Ah. Those are the carrots."],
    ["Could you save me the paper off your parcels?", "How much do you need?", "Enough to cover this row if we get another frost."],
    ["These came from the feed store.", "In the yellow packets?", "An old biscuit tin, actually. Had a wedding ring in it too."],
    ["Leave the big one to flower.", "Kitchen asked for the lot.", "Tell them I said they can eat it or have beans next year."],
  ],
  work: [
    ["Put your thumb there a sec.", "Here?", "Yeah. See how it lifts? That's where the water gets in."],
    ["Haven't seen my pencil, have you?", "You lent it to the clerk.", "Oh, hell. I'll have to go and queue."],
    ["The wood's still good under all this paint.", "What was it?", "A sign off the old ring road. Look, there's the tail of the G."],
    ["If I get this done by tea, can I have tomorrow off?", "Ask me at tea."],
  ],
  browse: [
    ["Could you put those aside till I get paid?", "Till close. What name?", "You know my name.", "I do. My relief won't."],
    ["Have you got change for a fifty?", "If you can wait till the lunch rush."],
    ["Same price if I bring my own bag?", "Tell you what, I'll buy the bag."],
  ],
  warm: [
    ["Shift over a bit, {name}.", "Smoke getting you too?", "My coat's steaming and I'm still in it."],
    ["Smells like the campsites up on Mt. Page.", "You ever get up there in winter?", "Once. Slept in the car with the dog."],
    ["Can you feel your toes yet?", "One on the left."],
    ["Keep a spot for my dad, will you?", "What time's he off?", "He's just waiting on the next shift."],
  ],
  queue: [
    ["Were you ahead of me?", "I was behind the woman with the twins.", "She's gone to get a signature. Go on."],
    ["Do they still want a witness?", "Only if you've changed bunks.", "Better go and get my sister, then."],
    ["Is this the line for pay?", "It was when I got here."],
  ],
  bar: [
    ["Is that my handwriting up there?", "You signed for the whole table.", "I remember there being fewer people."],
    ["My first job was washing up at the Junction.", "Did they ever fix that back door?", "We kept a sack of onions against it."],
    ["You know the rest of that song?", "Only the bit everyone shouts."],
  ],
  shelter: [
    ["Hear that drip?", "I've got a pan under it.", "That's the one by the door. There's another one."],
    ["My washing's out in this.", "I took it down. It's on the end of your bunk."],
    ["Give it a minute, {name}.", "I can make it across.", "Your papers'll turn to mush."],
  ],
  mourn: [
    ["Would you stay a minute?", "Of course."],
    ["I wish I'd kept one of her letters.", "I might have one. She wrote to us from {near}."],
    ["His mum wants to know where he is.", "I'll draw her a map when we get back."],
  ],
};

const counters = {
  general: [
    ["I'm after a pair about this big.", "Bring the kid in.", "She won't come near the stalls since we lost her here."],
    ["Got a stamp pad?", "Blue or black?", "Whichever the hall will take."],
    ["That price is for both, yeah?", "For the pair. I'll throw in the laces if you've got change."],
  ],
  bar: [
    ["Did I leave a scarf here?", "What colour?", "School colours. Green and gold.", "It's been keeping the draught out under the door."],
    ["One for me and one for whoever's on dishes.", "I'll put theirs aside. She's got another hour."],
  ],
  food: [
    ["Any bread left from yesterday?", "Two ends and a heel.", "That'll do. It's going in soup."],
    ["Half a dozen eggs, if you've got them.", "Four. Bring the carton back this time."],
  ],
  medic: [
    ["I'm here to see someone on the ward.", "Name?", "Ellis. They brought him in off the road from {near}."],
    ["Where do you want these sheets?", "Round the side. Someone'll help you fold them."],
  ],
  mechanic: [
    ["How long's the wait?", "There's three ahead of you. Leave it here if you can walk back."],
    ["Have you seen a little blue bike come through?", "There's one out the back. What's missing off yours?"],
  ],
  builder: [
    ["Can I take those offcuts?", "What for?", "Spelling blocks for the school.", "Hang on. I've got some without paint."],
    ["I need enough to patch a door.", "Got the measurements?", "On this bit of string."],
  ],
  junk: [
    ["Do you take old keys?", "By weight. Keep the ring if you like."],
    ["Any chance of a matching handle?", "Try the tin under the counter. Mind the lid."],
  ],
};

export function localExchange(a, b, g) {
  const t = a.task, u = b.task;
  if (a.kind !== 'resident' || !t || a.camp !== b.camp) return null;
  if (t.kind === 'teach') return b.kid && u?.kind === 'class' ? exchanges.teach : null;
  if (b.kid) return null;
  if (t.kind === 'browse') {
    if (!a.stall || a.stall !== b.stall || b.kind !== 'vendor') return null;
    return counters[a.stall.role] || exchanges.browse;
  }
  if (b.kind !== 'resident' || !u) return null;
  if (t.slot != null && u.slot != null) return exchanges.queue;
  if (t.poi.bar && u.poi.bar) return exchanges.bar;
  if (t.kind === 'warm' && (t.poi.fire?.out || (u.kind === 'warm' && t.poi.fire !== u.poi.fire))) return null;
  if (exchanges[t.kind]) return exchanges[t.kind];
  if (g.weather.rain > .3 && a.underRoof && b.underRoof) return exchanges.shelter;
  return null;
}

// Stationary actors don't need a stride. Negative phases carry a gesture
// number and a fraction of its duration to ACTOR_VS without another attribute.
export function civilianPhase(n, now, rain) {
  const t = n.task;
  if (n.inConvo) {
    const turn = n.turn;
    if (!turn) return n.phase;
    const p = (now - turn.start) / turn.duration;
    return p >= 0 && p < 1 ? -turn.pose - .99 * p : n.phase;
  }
  if (!t || !n.arrived || n.petT > 0 || t.panicked || t.hide) return n.phase;
  const clock = now + n.phase % 17 + n.variant * .71;
  const cycle = clock % 8;
  if (t.kind === 'warm' && !t.poi.fire?.out) return -4 - .99 * (clock % 6) / 6;
  if (t.kind === 'mourn') return -5 - .99 * (clock % 12) / 12;
  if (cycle >= 3.2) return n.phase;
  let pose = 0;
  if (rain > .3 && !n.underRoof) pose = 6;
  else if (t.kind === 'browse' || t.kind === 'shop') pose = 3;
  else if (t.kind === 'teach') pose = 2;
  else if (t.kind === 'class') pose = 1;
  // Stood or sat about: arms folded, a look at the ground, or (on their feet) a long stretch, taking turns.
  else if (t.kind === 'stand' || t.kind === 'sit' || t.kind === 'talk') { const k = Math.floor(clock / 8) % 3; pose = k === 0 ? 7 : k === 1 ? 5 : t.kind === 'sit' ? 7 : 8; }
  return pose ? -pose - .99 * cycle / 3.2 : n.phase;
}
