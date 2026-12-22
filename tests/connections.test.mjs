import test from 'node:test';
import assert from 'node:assert/strict';
import { Dialogue } from '../src/game/people/dialogue.js';
import { Jobs, NPCs } from '../src/game/people/npcs.js';
import { returningToNpc } from '../src/game/quests/queststeps.js';
import { drawGrid, pitch } from '../src/game/people/connections.js';
import { ageRelationships, askerOf, logQuest, meet, remember, rewardConnection, giverOf, strength, placeContacts } from '../src/game/people/relationships.js';

function fixture() {
  const g = {day:2,tod:.25,player:{dlg:{met:{}},rep:0,campRep:{}}};
  const person = {name:'Rosa',kind:'resident',camp:1,variant:195,personaSeed:42,personaId:'p:42:Rosa'};
  return {g,person};
}

test('unknown cells sound once per hover and click, never while dragging', () => {
  const sounds = [], pan = {x:0,y:0};
  const audio = {init(){}, simple(id){ sounds.push(id); }};
  const box = { replaceChildren(){}, style:{}, closest:()=>null, setPointerCapture(){} };
  const render = selected => drawGrid(box, [], selected, pan, null, render, audio);
  const event = (clientX, buttons=0) => ({target:box, clientX, clientY:0, buttons, button:0});
  const prior = globalThis.document;
  globalThis.document = {createElement:()=>({
    style:{}, append(){}, getBoundingClientRect:()=>({left:pan.x,top:pan.y})
  })};
  try {
    render(null);
    box.onpointermove(event(0));
    box.onpointermove(event(2));
    box.onpointermove(event(pitch));
    box.onclick(event(pitch));
    box.onpointermove(event(pitch+1));
    box.onpointerdown(event(pitch,1));
    box.onpointermove(event(3*pitch,1));
    box.onclick(event(3*pitch));
    assert.deepEqual(sounds,['uiOver','uiOver','ui']);
    box.onpointerleave();
    box.onpointermove(event(3*pitch));
    assert.equal(sounds.length,4);
  } finally {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  }
});

test('dismissed starting crew remain known without dialogue and keep memories across rejoining', () => {
  const {g,person} = fixture();
  Object.assign(person,{kind:'follower',name:'Rosa Hill',bond:'Sibling',home:-1});
  const npcs = Object.assign(Object.create(NPCs.prototype), {g,followers:[person]});
  npcs.dismiss(person);
  const id = person.personaId;
  assert.equal(npcs.followers.length,0);
  g.player.dlg = JSON.parse(JSON.stringify(g.player.dlg));
  const saved = g.player.dlg.contacts[id];
  assert.ok(g.player.dlg.met[id] && saved.formerCrew);
  assert.equal(saved.name,'Rosa Hill');
  assert.equal(saved.bond,'Sibling');
  assert.equal(saved.look,person.look);
  remember(g,person,{id:'before',ask:'Before?'},'A driver.');
  const points = saved.points;
  g.day++;
  person.kind = 'follower';
  npcs.followers.push(person);
  npcs.dismiss(person);
  assert.equal(saved.points,points);
  assert.equal(saved.answers.before.answer,'A driver.');
  assert.equal(Object.keys(g.player.dlg.contacts).length,1);
});

test('return pins follow residents and named characters, then keep their last position outside the camp', () => {
  const {g,person} = fixture();
  g.player.dlg.flags = {};
  g.layout = { camps:[null,{name:'Carver',cx:40,cz:50,clerk:{x:10,z:11}}] };
  g.ui = {banner(){}};
  g.audio = {simple(){}};
  const named = {name:'Beth',loreId:'beth',x:15,y:2,z:16};
  Object.assign(person,{x:12,y:2,z:13});
  const camp = {active:true,npcs:[person,named]};
  g.npcs = {camps:[null,camp],followers:[]};
  const jobs = Object.assign(Object.create(Jobs.prototype), {g,refreshCrowds(){}});
  for (const [n,spec] of [
    [person,{payAt:'giver',giver:{pid:person.personaId,name:person.name,at:[1,2]}}],
    [named,{favour:'supply',contactId:'beth',giver:'Beth'}],
    [named,{favour:'legacy',giver:'Beth'}],
  ]) {
    const j = {campId:1,status:'active',title:'Supplies',x:90,z:91,...spec};
    assert.equal(returningToNpc(j),false);
    camp.active = true;
    jobs.finish(j);
    assert.equal(returningToNpc(j),true);
    assert.deepEqual([j.x,j.z],[n.x,n.z]);
    n.x++;
    jobs.followGiver(j);
    assert.equal(j.x,n.x);
    camp.active = false;
    const loaded = JSON.parse(JSON.stringify(j));
    jobs.followGiver(loaded);
    assert.deepEqual([loaded.x,loaded.z],[n.x,n.z]);
  }
  const hall = {campId:1,title:'Supplies',payAt:'hall',giver:{pid:person.personaId}};
  jobs.finish(hall);
  assert.equal(returningToNpc(hall),false);
  assert.deepEqual([hall.x,hall.z],[10,11]);
  camp.active = true;
  person.dead = true;
  const transferred = {...hall,payAt:'giver',x:90,z:91};
  jobs.followGiver(transferred);
  assert.equal(returningToNpc(transferred),false);
  assert.deepEqual([transferred.x,transferred.z],[10,11]);
});

test('personal trust, repeat questions, paid work and infamy affect the same recruitment score',()=>{
  const {g,person}=fixture(), d=new Dialogue(g), p=g.player;
  const c=meet(g,person), first=d.joinChance(person);
  const topic={id:'before',ask:'Before?'};
  remember(g,person,topic,'A driver.');
  const heard=d.joinChance(person);
  assert.ok(heard>first);
  remember(g,person,topic,'A driver.');
  assert.equal(d.joinChance(person),heard);
  g.tod+=.1;
  meet(g,person);
  assert.ok(d.joinChance(person)>heard);
  const j={giver:{pid:person.personaId}};
  assert.equal(giverOf(p.dlg.contacts,j),c);
  const before=c.points;
  rewardConnection(g,j);
  assert.equal(c.points,before+25);
  assert.equal(giverOf(p.dlg.contacts,{campId:1,giver:'Rosa'}),c);
  assert.equal(giverOf(p.dlg.contacts,{campId:2,giver:'Rosa'}),undefined);
  p.rep=-40;
  assert.equal(strength(g,c),0);
  assert.equal(d.joinChance(person),0);
});

test('time apart weakens brief meetings first and does not erase answers or restore lost points', () => {
  const {g, person} = fixture();
  const stranger = meet(g, person);
  const friend = {...person, personaId:'friend'};
  const close = meet(g, friend);
  for (let i=0; i<4; i++) remember(g,friend,{id:i+1,ask:'Question '+i},'Answer');
  rewardConnection(g,{giver:{pid:'friend'}});
  const initial = strength(g,close);
  const d = new Dialogue(g), odds = d.joinChance(person);
  g.day++;
  assert.equal(strength(g,stranger),.06);
  g.day+=3;
  assert.equal(strength(g,stranger),.03);
  assert.ok(d.joinChance(person)<odds);
  assert.ok(strength(g,close) > initial*.97);
  meet(g,person);
  assert.equal(stranger.points,9);
  g.day+=60;
  assert.ok(strength(g,close)<.01);
  assert.equal(close.answers[1].answer,'Answer');
});

test('reputation slows future loss, daily visits build trust and active crew stay close', () => {
  const {g,person} = fixture();
  const c=meet(g,person);
  const familiar={...person, personaId:'regular'};
  const regular=meet(g,familiar);
  const member={...person, personaId:'crew'};
  const crew=meet(g,member);
  g.npcs={followers:[member]};
  for (let i=0; i<4; i++) {
    g.day++;
    ageRelationships(g);
    meet(g,familiar);
  }
  assert.equal(strength(g,regular),.30);
  assert.equal(strength(g,crew),.06);
  const saved=JSON.parse(JSON.stringify(g.player.dlg));
  assert.equal(strength(g,saved.contacts[c.id]),strength(g,c));
  g.tod=0;
  const previous=strength(g,c);
  g.player.campRep[1]=60;
  g.player.rep=40;
  assert.equal(strength(g,c),previous);
  g.day+=2;
  const respected=strength(g,c);
  g.player.campRep[1]=g.player.rep=0;
  assert.ok(respected>strength(g,c));
});

test('even new acquaintances fill a continuous group around the player', () => {
  for (const count of [1, 3, 8, 30, 120]) {
    const entries = Array.from({length:count}, (_,i) => ({key:'npc:'+i, strength:0}));
    placeContacts(entries);
    const filled = new Set(['0,0', ...entries.map(e => e.x+','+e.y)]);
    for (const {x,y} of entries) {
      if (x) assert.ok(filled.has((x-Math.sign(x))+','+y));
      if (y) assert.ok(filled.has(x+','+(y-Math.sign(y))));
    }
  }
});

test('weak ties vary the outer shape while the inner circle stays filled', () => {
  const shape = (prefix, strength) => placeContacts(Array.from({length:48}, (_, i) =>
    ({key:prefix+i, strength}))).map(e => e.x+','+e.y).sort();
  const close = shape('a',1), loose = shape('a',0);
  assert.notDeepEqual(loose,close);
  assert.notDeepEqual(loose,shape('b',0));
  for (const key of ['1,0','-1,0','0,1','0,-1','1,1','-1,1','1,-1','-1,-1'])
    assert.ok(loose.includes(key));
});

test('large rosters occupy unique cells, closest by seniority then relationship',()=>{
  const entries=Array.from({length:500},(_,i)=>({key:'npc:'+i,crew:i<8,joined:8-i,strength:(i%101)/100}));
  const distance=e=>Math.hypot(e.x,e.y);
  placeContacts(entries);
  assert.equal(new Set(entries.map(e=>e.x+','+e.y)).size,entries.length);
  assert.ok(entries.every(e=>distance(e)>0));
  const ordered=[...entries.slice(0,8).reverse(),...entries.slice(8).sort((a,b)=>b.strength-a.strength)];
  assert.ok(ordered.every((e,i)=>!i || distance(e)>=distance(ordered[i-1])));
  const snapshot=JSON.stringify(entries);
  assert.equal(JSON.stringify(placeContacts(entries)),snapshot);
});

test('camp reload preserves faces, gives quest givers priority and respects available slots',()=>{
  const {g,person}=fixture(), c=meet(g,person);
  g.player=JSON.parse(JSON.stringify(g.player));
  const slots={npcs:[{kind:'resident'},{kind:'resident'}]};
  const jobs=Object.assign(Object.create(Jobs.prototype),{g,active:[{campId:1,payAt:'giver',giver:{pid:'a',name:'Ted',kind:'resident',seed:45}}]});
  jobs.keepGivers({id:1},slots);
  assert.equal(slots.npcs[0].name,'Ted');
  assert.equal(slots.npcs[1].look,c.look);
  assert.equal(slots.npcs[1].personaId,person.personaId);
  const limited={npcs:[{kind:'resident'}]};
  jobs.keepGivers({id:1},limited);
  assert.deepEqual(limited.npcs.map(n=>n.name),['Ted']);
});

test('a quest stays on the page of whoever gave it once it is over, and is saved with them', () => {
  const {g, person} = fixture();
  g.stats = {jobs:0}; g.audio = {simple(){}}; g.ui = {toast(){}}; g.player.scrip = 0;
  g.dialogue = {deed(){}, addStanding(){}}; g.npcs = {followers:[], crewRepAdd(){}, crewReply(){}, crewType(){}};
  g.layout = {camps:[null, {id:1, key:'battery', name:'The Docks'}]}; g.saveGame = () => {};
  const jobs = Object.assign(Object.create(Jobs.prototype), {g, active:[], crewCut:(j, n) => n, refreshCrowds(){}});
  const clerk = {name:'Ana Reyes', kind:'clerk', camp:1, variant:195, personaSeed:7, personaId:'p:7:Ana'};
  const c = meet(g, person), hall = meet(g, clerk);
  const theirs = {id:4, title:'Dead Letter', desc:'Fetch it.', type:'fetch', campId:1, status:'done', reward:90, giver:{pid:person.personaId}};
  const board = {id:5, title:'Clear Pike Street', desc:'Clear it.', type:'kill', campId:1, status:'done', reward:40, bonus:null};
  assert.equal(askerOf(g.player.dlg.contacts, theirs), c);
  assert.equal(askerOf(g.player.dlg.contacts, board), hall, 'the Town Hall\'s own work is its clerk\'s');
  assert.equal(askerOf(g.player.dlg.contacts, {type:'fetch', campId:1, giver:{pid:'nobody'}}), undefined, 'and nobody else\'s is');
  assert.equal(askerOf(g.player.dlg.contacts, {type:'defend', plan:'commission', campId:1}), undefined);
  const trust = hall.points;
  jobs.active.push(theirs, board);
  jobs.turnIn(theirs); jobs.turnIn(board);
  assert.equal(jobs.active.length, 0);
  assert.equal(hall.points, trust, 'the clerk is only doing their job');
  const third = {id:6, title:'Cold Comfort', desc:'Hold it.', type:'hold', campId:1, status:'active', reward:70, giver:{pid:person.personaId}};
  jobs.active.push(third);
  g.day = 5;
  jobs.abandon(third);
  const fourth = {id:7, title:'Last Orders', desc:'Get it.', type:'fetch', campId:1, status:'active', reward:70, giver:{pid:person.personaId}};
  jobs.active.push(fourth);
  jobs.offers = {}; jobs.offerDay = {};
  jobs.campFell(g.layout.camps[1]);
  const book = JSON.parse(JSON.stringify(g.player.dlg)).contacts;
  assert.deepEqual(book[c.id].quests.map((q) => [q.title, q.end, q.day, q.pay]), [['Dead Letter','done',2,90], ['Cold Comfort','left',5,undefined], ['Last Orders','failed',5,undefined]]);
  assert.equal(book[c.id].quests[0].text, 'Fetch it.');
  assert.equal(book[c.id].quests[2].note, 'The Docks fell.');
  assert.deepEqual(book[hall.id].quests.map((q) => q.title), ['Clear Pike Street']);
});

test('a favour dropped, picked up again and finished is one quest, and the list does not grow for ever', () => {
  const {g, person} = fixture(), c = meet(g, person);
  const favour = (id) => ({id, title:'Her Ring', favour:'ring', type:'fetch', contactId:person.personaId, reward:10});
  logQuest(g, favour(1), 'left');
  g.day = 4;
  logQuest(g, favour(2), 'done');
  assert.deepEqual(c.quests.map((q) => [q.id, q.end]), [[2,'done']]);
  for (let i = 10; i < 200; i++) logQuest(g, {id:i, title:`Job ${i}`, giver:{pid:person.personaId}}, 'done');
  assert.equal(c.quests.length, 100);
  assert.equal(c.quests.at(-1).id, 199);
  logQuest(g, {id:300, title:'Collect pay for Patrol', type:'patrol', giver:'Rosa', campId:1, reward:60}, 'done');
  assert.equal(c.quests.at(-1).title, 'Patrol');
});
