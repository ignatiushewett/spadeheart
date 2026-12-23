// The people you knew before all this, and what is said when you run into them again (npcs.js startingGroup, ui.js reunion). Only those close enough
// that you would know the face: anyone more distant is just somebody else at the settlement.
//
// Each is a conversation, not a greeting. They are glad you are alive and they have been looking out for you, and that is always plain; but they say it
// the way people do who are not used to saying it, in a line, and mostly by what they have done about it or want to know. Whoever is playing has never
// met them, so nobody weeps, hugs or makes a speech; and nobody shrugs it off either. How close you were is left to what you pick, which can be
// friendly, flat or neither.
//
// `open` is what they say on seeing you. Then turn by turn, what you can say and what they say to that; whichever you pick, the next turn has to
// follow from it. Where you have been is what the prologue shows: at a settlement, Redbank, until it fell. `then` is said after the last of those, and
// it is up to you whether they come with you or stay where they are. {you} is your first name, {leader} whoever runs the place.
export const REUNIONS = {
  Sibling: {
    open: "{you}. I've been checking the gate register for that name every morning. Are you hurt?",
    turns: [
      [
        ['No. Tired, mostly.', "Good. That's the main thing. Where have you been all this time?"],
        ['You checked every day?', "It's on my way to work. And yes, every day. Where have you been all this time?"],
        ["That's my jacket.", "You left it at my place, and it's warm. You can have it back if you want it. Where have you been all this time?"],
      ], [
        ['Another settlement. It fell, and I drove all night.', "Redbank? We had that on the radio here, right up until it stopped. I'm glad I didn't know you were in it."],
        ['All over. Have you heard from anyone else?', "Not since the phones went. You're the first to turn up, and I'd nearly stopped looking."],
        ["I'll tell you later. What's this place like?", "Good people, bad food. {leader} keeps it running. You'd be all right here, and I'd know where you were."],
      ],
    ],
    then: "There's a spare bunk next to mine. Are you staying, or going back out?",
    come: ['Going back out. Come with me.', "I'd rather do that than sit here wondering again. I've got a radio. Call when you're leaving and I'll be at the gate."],
    stay: ["Stay here for now. I'll be back.", "All right. Call in on the radio now and then, so I know you're in one piece."],
  },
  Partner: {
    open: "There you are. I've asked everybody who came through that gate if they'd seen you.",
    turns: [
      [
        ['Were you worried?', "Every day. I kept busy so I wouldn't sit and think about it. What happened to you?"],
        ["I nearly didn't make it.", 'I can see that. Sit down a minute. What happened?'],
        ['Last I remember, we were barely speaking.', "I remember. It was about the rent, and I've felt stupid about it ever since. What happened to you?"],
      ], [
        ['My last settlement fell. I drove until the gas ran out.', "Redbank. I heard the end of that on the radio. I had no idea you were there."],
        ['Long story.', "Then tell me once you've slept. I'm not going anywhere."],
        ["I'm all right now. How have you been?", 'Better than I was this morning. I do the laundry here, and some nights I stand watch. I always ask for the side that faces the road.'],
      ],
    ],
    then: "I've got a bunk, and I kept half the shelf clear. What do you want to do?",
    come: ['I could use you out there.', "Then I'm coming. I've done enough waiting. Call me on the radio when you're going, and I'll meet you at the gate."],
    stay: ["Keep the bunk. I'll be in and out.", "All right, but leave your radio on. I'd like to know when to expect you."],
  },
  'Childhood friend': {
    open: "{you}? I thought I had the wrong person. It's good to see somebody from home.",
    turns: [
      [
        ['You copied my homework.', "And I still failed. I'm glad you made it. How did you end up out here?"],
        ['You look different.', 'Everybody does. You look like you could use a meal. How did you end up out here?'],
        ["Sorry, I don't place you.", "I sat in front of you for six years. It'll come back to you. How did you end up out here?"],
      ], [
        ['I was at Redbank. It fell.', "I'm sorry. We had it on the radio. Everybody stopped what they were doing and listened, right to the end."],
        ['Luck, mostly.', "I'll take it. There aren't many of us left from back then, and I have asked."],
        ['Same as everyone. How did you?', "I was making a delivery two streets over when it started. I lived in the van for a while, and then this place took me in. They've been good to me."],
      ],
    ],
    then: 'Do you need anything? Food, a bed, somebody to show you around?',
    come: ['Somebody to come with me.', "I can do that. I'd sooner be out there with you than in here with people I've known a month. Call me on the radio when you go, and I'll be at the gate."],
    stay: ["I'm fine for now. It's good to know you're here.", "Same to you. I've got a radio, so if you need a hand, ask me first."],
  },
  'Old friend': {
    open: "{you}. They said somebody had walked in off the south road. I was hoping it was someone I knew, and I'm glad it was you.",
    turns: [
      [
        ['My last settlement fell. I had a car until it ran dry.', 'You did well to get this far, then. Are you hurt?'],
        ['News travels.', "It's a small place, and I ask about everyone who comes in. Are you hurt?"],
        ['You got old.', "It's been a long month. You don't look so fresh yourself. Are you hurt?"],
      ], [
        ['No. Just tired.', 'Then get some sleep first. Whatever there is to do here will keep.'],
        ['Nothing that matters.', "Let the clinic look at it anyway. I'd feel better."],
        ["I'm fine. What should I know about this place?", "{leader} runs it, and the Town Hall pays for work. If anybody gives you trouble, tell them you're with me."],
      ],
    ],
    then: "So what do you need? If I've got it, you can have it.",
    come: ['Somebody to watch my back.', "You've got one. Call when you're leaving and I'll be at the gate."],
    stay: ["Nothing yet. I'll find you if I need you.", "Do that. I'm on the radio, any hour."],
  },
};
export const BONDS = Object.keys(REUNIONS);
export const reunionOf = (bond) => REUNIONS[bond] || REUNIONS['Old friend'];
