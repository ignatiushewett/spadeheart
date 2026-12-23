// The people you knew before all this, and what is said when you run into them again (npcs.js startingGroup, ui.js reunion). Only those close enough
// that you would know the face: anyone more distant is just somebody else at the settlement.
//
// Each is a conversation, not a greeting, and a dry one. Whoever is playing has never met these people, so nobody weeps on anybody: they talk like
// people who have been here a while and have things to do, and how close you were is left to what you pick, which can be friendly, flat or neither.
// `open` is what they say on seeing you. Then turn by turn, what you can say and what they say to that; whichever you pick, the next turn has to
// follow from it. Where you have been is what the prologue shows: at a settlement, Marlow Mill, until it fell. `then` is said after the last of those, and it is up to you whether they come with you or stay where they are. {you} is your first
// name, {leader} whoever runs the place.
export const REUNIONS = {
  Sibling: {
    open: "Well, that's one name I can cross off the list. Hello, {you}.",
    turns: [
      [
        ['What list?', "People I hadn't heard from. It's a long one. You look like you slept in a ditch."],
        ['How long have you been here?', "Since the second week. They wanted people who could lift things, and I said I could. You look like you slept in a ditch."],
        ["That's my jacket.", "It's a good jacket. You look like you slept in a ditch, by the way."],
      ], [
        ['My last settlement fell. I drove all night.', "Marlow Mill? We had it on the radio until it stopped. Get some sleep, then come and find me."],
        ["What's this place like?", "Better than most. {leader} runs it. Do what you're asked the first time and nobody bothers you."],
        ['Heard from anyone else?', "Not since the phones went. I'd sooner not guess."],
      ],
    ],
    then: 'So are you staying, or is this a visit?',
    come: ["I'm heading back out. Come along.", "Beats hauling water. I've got a radio, so call when you're leaving and I'll be at the gate."],
    stay: ['Stay here for now. I know where you are.', "Suits me. I'm on the radio if you need a hand with something."],
  },
  Partner: {
    open: "There you are. I told them you'd turn up. They stopped believing me about a week ago.",
    turns: [
      [
        ['Were you worried?', 'On and off. Mostly I was busy. What happened to you?'],
        ['I nearly didn\'t.', 'I can see that. What happened?'],
        ['Last I remember, we were barely speaking.', "That was about the rent. I don't think anyone's coming for the rent. What happened to you?"],
      ], [
        ['My last settlement fell. I drove until the gas ran out.', "That's one less place, then. {leader} will want to hear about it."],
        ['Long story.', "Save it, then. There isn't much to do here after dark."],
        ['What have you been doing here?', 'Laundry, mostly. Some nights I sit up on the wall with a bat. Nobody asks what you used to do.'],
      ],
    ],
    then: "I've got a bunk and half a shelf. What's your plan?",
    come: ['I could use you out there.', "All right. I was running out of laundry. Call me on the radio when you're going, and I'll meet you at the gate."],
    stay: ["Keep the bunk. I'll be in and out.", "Fine by me. Knock first. The radio's on if you need me."],
  },
  'Childhood friend': {
    open: 'Give me a second. {you}. You sat behind me for about six years.',
    turns: [
      [
        ['You copied my homework.', 'And I still failed, so that\'s on both of us. How did you end up out here?'],
        ['You look different.', "I've lost some weight. Everyone has. How did you end up out here?"],
        ["Sorry, I don't place you.", 'Fair enough. It\'s been a while, and I had better hair. How did you end up out here?'],
      ], [
        ['I was at Marlow Mill. It fell.', "That was the one on the radio, then. They had a better wall than ours. I wouldn't mention that to {leader}."],
        ['My last settlement fell. I was near the gate.', "That's about what everybody says. The ones who say anything else are selling something."],
        ['How did you?', 'I was making a delivery two streets over when it started. I lived in the van for a while. Then somebody needed the van.'],
      ],
    ],
    then: 'You looking for work, or just somewhere to sit down?',
    come: ["I'm looking for people. Interested?", "Might as well. I'm bored stupid in here. Give me a call on the radio when you go, and I'll be at the gate."],
    stay: ['Somewhere to sit down. Good to know you\'re here.', "I'm not hard to find. If you change your mind, I've got a radio."],
  },
  'Old friend': {
    open: "{you}. They said somebody had walked in off the south road. I was hoping for somebody with a truck.",
    turns: [
      [
        ['My last settlement fell. I had a car.', "Had. Right. We've got plenty of those. You hurt?"],
        ['News travels.', "It's a small place and nobody has a television. You hurt?"],
        ['You got old.', "It's been a long month. You hurt?"],
      ], [
        ['No. Just tired.', "There's coffee, if you don't ask what's in it."],
        ['Nothing that matters.', "Go to the clinic anyway. They'd rather look at it now than later."],
        ['What should I know about this place?', "{leader} runs it. The Town Hall pays for work, and pays on time. Don't start anything inside the wall."],
      ],
    ],
    then: 'So. What are you after?',
    come: ['Somebody to watch my back.', "I can do that, within reason. Call when you're leaving and I'll be at the gate."],
    stay: ['Nothing yet. I\'ll find you if I need you.', "I'll be around. You can get me on the radio."],
  },
};
export const BONDS = Object.keys(REUNIONS);
export const reunionOf = (bond) => REUNIONS[bond] || REUNIONS['Old friend'];
