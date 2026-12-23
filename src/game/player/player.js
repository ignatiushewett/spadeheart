// First-person player: movement, voxel collision, weapons, inventory and vitals.
import { WATER_Y, WX, WZ } from '../../shared/constants.js';
import { M, FLAGS, F_GLASS, isLoot, isBed, F_MOVER } from '../../shared/materials.js';
import { ITEMS, WEAPON_ORDER, BLOCKS, ROCKET_SPEED, HANDED, startingGear } from './items.js';
import { clamp, damp } from '../../engine/math.js';
import { SKIN_TONE_COUNT } from './viewmodel.js';

const R = .34;
const HEIGHT = 2.72, CROUCH_H = 1.8;
const EYE = 2.45, CROUCH_EYE = 1.5;
// Getting about, in blocks a second. `aim` is the share of it left while aiming; `grip` is how fast you get up to speed and stop.
export const MOVE = { walk: 4.9, sprint: 7.4, crouch: 2.5, swim: 3.2, aim: .6, grip: 42, jump: 8.6, gravity: 26 };
const rand = Math.random;
// How big a hole a round leaves in what it hits: a pellet's small, a heavy rifle's big.
const bulletHole = (it) => (it.pellets ? .62 : Math.min(1.15, Math.max(.85, .8 + it.dmg / 250)));
const STEP_SURFACES = new Map();
for (const id of [M.WOOD_FLOOR, M.PLANK, M.WOOD, M.WOOD_D, M.BLOCK_WOOD, M.LOG, M.TRUNK, M.CRATE, M.CRATE_OPEN]) STEP_SURFACES.set(id, 'step_wood');
for (const id of [M.GRASS, M.GRASS2, M.GRASS_DRY, M.LEAF, M.LEAF2, M.LEAF3, M.HAY, M.REED]) STEP_SURFACES.set(id, 'step_leaves');
for (const id of [M.PATH, M.GRAVEL, M.ROOF_GRAVEL, M.RUBBLE, M.SAND]) STEP_SURFACES.set(id, 'step_gravel');
for (const id of [M.SOIL, M.DIRT]) STEP_SURFACES.set(id, 'step_mud');

// Same two noise scales and thresholds as the puddles in CHUNK_FS.
// The shader's hash relies on single-precision rounding.
function puddleHash(x, z) {
  const f = Math.fround;
  const a = f(x * f(.1031)), b = f(z * f(.1031));
  const u = a - Math.floor(a), v = b - Math.floor(b);
  const c = f(33.33);
  const dot = f(f(f(u * f(v + c)) + f(v * f(u + c))) + f(u * f(u + c)));
  const h = f(f(f(u + dot) + f(v + dot)) * f(u + dot));
  return h - Math.floor(h);
}
const smooth = t => t * t * (3 - 2 * t);
function puddleNoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j);
  const row = k => (1 - u) * puddleHash(i, k) + u * puddleHash(i + 1, k);
  return (1 - v) * row(j) + v * row(j + 1);
}

// Full to empty in about three in-game days.
const HUNGER_RATE = 100 / 4000;
// Rest runs down while you are awake: a full night's sleep lasts about a day and a half before you are running on nothing.
const REST_RATE = 100 / 2400;

// A bolt gun's bolt drawn back for loading, and run home after.
const BOLT_OPEN = .3, BOLT_CLOSE = .32;

export class Player {
  constructor(game) {
    this.g = game;
    this.reset();
  }

  reset() {
    this.skin = Math.floor(Math.random() * SKIN_TONE_COUNT);
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = 0; this.pitch = 0;
    this.onGround = false;
    this.crouch = false;
    this.height = HEIGHT;
    this.eye = EYE;
    this.eyeSmooth = 0;      // eases the camera over steps
    this.swim = false;
    this.health = 100;
    this.stamina = 100;
    this.infection = 0;
    this.hunger = 100;
    this.rest = 100;
    this.sedated = false;
    this.home = -1;
    this.stim = 0;
    this.scrip = 60;
    this.alive = true;
    this.inventory = {};
    this.mags = {};
    this.weapon = null;
    this.perks = {};   // the free things a contract buys, and the day each was last used
    this.armor = null;
    this.gearCamp = -1;     // the settlement whose colours you were given, or -1
    this.gearOn = true;     // and whether you have them on
    this.head = null;       // a helmet or a cap, worn
    this.rep = 0;
    this.kills = 0;
    this.headshots = 0;
    this.voxelsBroken = 0;
    this.bob = 0;
    this.bobAmt = 0;
    this.fireCd = 0;
    this.reloadT = 0;
    this.swapT = 0;
    this.takeT = 0;      // what is left of taking up the first thing you have to hand, and how long that is in all
    this.takeDur = 1;
    this.spread = 0;
    this.recoil = 0;
    this.kickY = 0;
    this.kickX = 0;
    this.ads = 0;
    this.aiming = false;
    this.flash = 0;
    this.hurtFlash = 0;
    this.shake = 0;
    this.swing = 0;
    this.hitStop = 0;
    this.cook = 0;
    this.flashlight = false;
    this.exposure = 1;
    this.skyVis = 1;
    this.lastHitT = 0;
    this.stepDist = 0;
    this.projectiles = [];
    this.fallPeak = 0;
    this.rayOut = [];
    this.highlight = null;
    this.placeColor = 0;
    this.discovered = {};
    this.invPos = {};
    this.crewRep = 0;
    this.radioNotify = {};
    this.campRep = {};
    this.grief = {};
    this.wanted = {};
    // Camps you owe bail to: 'in' if you did it inside their wall (they shoot), 'out' if it was outside (they only shut the gate).
    this.bail = {};
    this.bailExtra = {};   // what each camp has added to your bail since, for what you did while you owed it
    this.bailLock = {};    // and when (in seconds of play) they will take your money again after a killing
    this.dlg = { flags: {}, met: {}, day: {} };
    this.sanctuary = false;
    this.jobs = [];
    this.vmKick = 0;
  }

  // Arrive with nothing: the kit you would have started with is waiting with the camp's leader.
  holdKit(kit = 'veteran', campKey = 'bryant') {
    this.loadout = kit;
    this.pendingKit = { kit, campKey };
    this.scrip = 0;
    this.weapon = null;
  }

  // Something put into your hands: into the pack, and a line in the corner for it, the same as anything picked up off the street.
  gain(id, n = 1) {
    if (!n || !ITEMS[id]) return;
    this.add(id, n);
    this.g.ui.toast(`+${n} ${ITEMS[id].name}`);
  }

  // Handed over by the leader. What it was, for the message. Survival gets the gear but not the money.
  // byLeader: face to face, with whatever they put in with it.
  takeKit(byLeader = false) {
    const k = this.pendingKit;
    if (!k) return [];
    this.pendingKit = null;
    const before = { ...this.inventory };
    this.giveStarterKit(k.kit, k.campKey);
    if (byLeader) for (const [id, n] of HANDED[k.campKey] || []) this.add(id, n);
    if (k.kit === 'survival') this.scrip = 0;
    // Said out loud, so short: the weapons by name, the rest in a word.
    const out = [];
    let rest = false, build = '';
    for (const id in this.inventory) {
      const n = this.inventory[id] - (before[id] || 0);
      if (n <= 0 || !ITEMS[id]) continue;
      this.g.ui.toast(`+${n} ${ITEMS[id].name}`);
      if (ITEMS[id].type === 'gun' || ITEMS[id].type === 'melee') out.push(`a${/^(?:[AEIOU]|M\d)/i.test(ITEMS[id].name) ? 'n' : ''} ${ITEMS[id].name}`);
      else if (ITEMS[id].type === 'block') build = `some ${ITEMS[id].name.toLowerCase()}`;
      else rest = true;
    }
    if (build) out.push(build);
    if (rest) out.push('ammunition', 'supplies');
    if (this.scrip > 0) out.push(`${this.scrip} spades`);
    return out.length > 1 ? [`${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`] : out;
  }

  giveStarterKit(kit = 'veteran', campKey = 'bryant') {
    const gear = startingGear(kit, campKey);
    this.loadout = kit;
    // (Nobody hands you a second axe if you walked in with one.)
    for (const [id, n] of gear.items) if (!(id === 'axe' && kit === 'survival' && this.count(id))) this.add(id, n);
    // Everyone else has one to hand. In Survival it is something you go and find.
    if (kit !== 'survival') this.add('flashlight', 1);
    this.scrip = gear.scrip;
    for (const id of ['tactical', 'riot', 'jacket']) if (this.count(id)) { this.armor = id; break; }
    const home = this.g.layout && this.g.layout.camps.find((c) => c.key === campKey);
    if (kit !== 'drifter' && home) { this.gearCamp = home.id; this.gearOn = true; if (!this.count('colours')) this.add('colours', 1); }
    for (const id of ['helmet', 'cap']) if (this.count(id)) { this.head = id; break; }
    this.weapon = ['lmg', 'hunting', 'deer', 'rifle', 'shotgun', 'smg', 'pistol', 'revolver', 'axe', 'sledge', 'crowbar'].find((id) => this.count(id));
    for (const [id] of gear.items) if (ITEMS[id] && ITEMS[id].type === 'gun') this.mags[id] = Math.min(ITEMS[id].mag, this.count(ITEMS[id].ammo));
    for (const [id] of gear.items) if (ITEMS[id] && ITEMS[id].type === 'gun') this.remove(ITEMS[id].ammo, this.mags[id]);
  }

  // Your settlement's colours, while it still counts you as one of its own. Once it wants you dead, or has barred you for good, they are
  // gone: you are no longer one of them. Checked now and then.
  checkColours(dt) {
    if (this.gearCamp < 0 || !this.count('colours')) return;
    if ((this.coloursT = (this.coloursT || 0) - dt) > 0) return;
    this.coloursT = 1;
    const g = this.g, id = this.gearCamp, c = g.layout.camps[id];
    if (!c || !(g.npcs.banned(id) || g.dialogue.standing(id) < -30)) return;
    this.remove('colours', this.count('colours'));
    this.gearCamp = -1;
    g.ui.toast(`${c.name} wants nothing more to do with you. You are not wearing their colours any more.`, 'bad');
  }

  // How you look, as a variant for the body: your own clothes underneath, and what you have on over them.
  lookOf(base) {
    const worn = this.gearOn && this.gearCamp >= 0 && this.count('colours') > 0;
    const head = this.head && this.count(this.head) ? this.head : null, armor = this.armor && this.count(this.armor) ? this.armor : null;
    return { camp: worn ? this.gearCamp + 1 : 0, armor, head, pack: this.count('backpack') > 0, skin: this.skin, base };
  }

  // --- Inventory ---------------------------------------------------------------------------
  count(id) { return this.inventory[id] || 0; }

  add(id, n = 1) {
    const it = ITEMS[id];
    if (!it) return;
    this.inventory[id] = (this.inventory[id] || 0) + n;
    if (it.type === 'gun' && this.mags[id] === undefined) this.mags[id] = it.mag;
  }

  remove(id, n = 1) {
    const c = this.count(id);
    const r = Math.min(c, n);
    if (c - r <= 0) delete this.inventory[id]; else this.inventory[id] = c - r;
    if (this.count(id) === 0) {
      if (id === 'flashlight') this.flashlight = false;
      if (this.weapon === id) this.selectNext(1);
      if (this.armor === id) this.armor = null;
      if (this.head === id) this.head = null;
    }
    return r;
  }

  carryWeight() {
    let w = 0;
    for (const id in this.inventory) w += (ITEMS[id]?.weight || 0) * this.inventory[id];
    return w;
  }

  // In Creative the building materials never run out.
  freeBuild() { return this.loadout === 'creative'; }

  // Whether you have any of something to hold: the sandbox always has every building material.
  has(id) { return this.count(id) > 0 || (ITEMS[id]?.type === 'block' && this.freeBuild()); }

  // Building is one item: whichever material you have picked, a block at a time.
  blockPick() {
    if (ITEMS[this.weapon]?.type === 'block' && this.has(this.weapon)) return this.weapon;
    if (this.lastBlock && this.has(this.lastBlock)) return this.lastBlock;
    return BLOCKS.find((id) => this.has(id)) || null;
  }

  // B gets the building out, or with it already out, changes the material, the same as a tap of right-click.
  selectBlocks() {
    if (ITEMS[this.weapon]?.type === 'block') { this.cycleMaterial(); return; }
    const b = this.blockPick();
    if (!b) { this.g.ui.toast('No building materials'); return; }
    this.selectWeapon(b);
  }

  cycleMaterial() {
    const kinds = BLOCKS.filter((id) => this.has(id));
    if (!kinds.length) { this.g.ui.toast('No building materials'); return; }
    const i = kinds.indexOf(this.weapon);
    const next = kinds[(i + 1) % kinds.length];
    if (next === this.weapon) { this.g.ui.toast(`Only ${ITEMS[next].name} to build with`); return; }
    this.selectWeapon(next);
  }

  carryCap() { return (this.loadout === 'creative' ? 400 : 70) + (this.count('backpack') ? ITEMS.backpack.carry : 0); }

  // Everything you can hold, in order, with the building always last.
  weapons() {
    const out = WEAPON_ORDER.filter((id) => ITEMS[id].type !== 'block' && this.count(id) > 0);
    const b = this.blockPick();
    if (b) out.push(b);
    return out;
  }

  selectWeapon(id) {
    if (this.weapon === id || !this.has(id)) return;
    if (ITEMS[id].type === 'block') this.lastBlock = id;
    this.weapon = id;
    this.swapT = .3;
    this.takeT = 0;
    this.reloadT = 0;
    this.reloadQ = 0;
    this.reloadPhase = null;
    this.reloadStop = false;
    this.cook = 0;
    this.g.audio.simple('click');
    this.g.ui.hudDirty = true;
  }

  // The first thing in your hands: brought up slowly from below, rather than just there (viewmodel.js). You can swing it once it is nearly up.
  takeUp(id) {
    this.selectWeapon(id);
    this.takeT = this.takeDur = 1.6;
    this.swapT = 1.25;
  }

  selectIndex(i) {
    const list = this.weapons();
    if (list[i]) this.selectWeapon(list[i]);
  }

  selectNext(dir) {
    const list = this.weapons();
    if (!list.length) { this.weapon = null; return; }
    const i = list.indexOf(this.weapon);
    this.selectWeapon(list[(i + dir + list.length) % list.length]);
    if (!this.has(this.weapon)) this.weapon = list[0];
  }

  useItem(id) {
    const it = ITEMS[id];
    if (!it || !this.count(id)) return false;
    if (it.type === 'tool') { this.toggleFlashlight(); return true; }
    if (it.type === 'keys') { this.g.bikes.whereIs(); return true; }
    if (it.type === 'armor') {
      this.armor = this.armor === id ? null : id;
      this.g.audio.simple('crate');
      return true;
    }
    if (it.type === 'wear') {
      if (it.wear === 'gear') this.gearOn = !this.gearOn;
      else this.head = this.head === id ? null : id;
      this.g.audio.simple('crate');
      return true;
    }
    if (it.sedative) {
      if (this.sedated) { this.g.ui.toast('You have already taken one. Find a bed.'); return true; }
      this.sedated = true;
      this.remove(id, 1);
      this.g.audio.simple('pickup');
      this.g.ui.toast('You take a pill. Your next sleep will be a deep one.');
      return true;
    }
    if (it.type === 'med' || it.type === 'food') {
      if (it.heal) this.health = Math.min(100, this.health + it.heal);
      if (it.food) this.hunger = Math.min(100, this.hunger + it.food);
      if (it.cure) this.infection = Math.max(0, this.infection - it.cure);
      if (it.stim) this.stim = it.stim;
      this.remove(id, 1);
      this.g.audio.simple(it.type === 'med' ? 'heal' : 'pickup');
      return true;
    }
    if (it.type === 'gun' || it.type === 'melee' || it.type === 'throw' || it.type === 'block') {
      this.selectWeapon(id);
      return true;
    }
    return false;
  }

  toggleFlashlight() {
    if (!this.count('flashlight')) { this.g.ui.toast('You have no flashlight. Traders sell them.'); return; }
    this.flashlight = !this.flashlight;
    this.g.audio.simple('click');
  }

  quickHeal() {
    for (const id of ['medkit', 'bandage', 'beans', 'water']) {
      if (this.count(id) && this.health < 100) {
        this.useItem(id);
        this.g.ui.toast(`Used ${ITEMS[id].name}`);
        return;
      }
    }
    if (this.health < 100) { this.g.ui.toast('Nothing to heal with'); return; }
    if (this.loadout === 'survival' && this.hunger < 70) {
      const food = ['beans', 'water', 'whiskey'].find((id) => this.count(id));
      if (food) { this.useItem(food); this.g.ui.toast(`Ate ${ITEMS[food].name}`); }
      else this.g.ui.toast('Nothing to eat');
    }
  }

  // --- Movement -----------------------------------------------------------------------------------
  collides(x, y, z, h) {
    const w = this.g.world;
    const x0 = Math.floor(x - R), x1 = Math.floor(x + R), z0 = Math.floor(z - R), z1 = Math.floor(z + R);
    const y0 = Math.floor(y), y1 = Math.floor(y + h - .001);
    for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
      if (w.solid(xx, yy, zz) && !this.underMover(xx, yy, zz)) return true;
    }
    return false;
  }

  // A gate's door or a shutter on the move is all in its place in the world until it stops, but drawn where it really is: under the
  // part of it that has gone up, there is room to get through, and you can.
  underMover(x, y, z) {
    const id = this.g.world.get(x, y, z);
    if (!(FLAGS[id] & F_MOVER)) return false;
    for (const m of this.g.renderer.movers || []) {
      if (m[3] !== id || x < m[0] || x >= m[4] || z < m[2] || z >= m[6] || y < m[1] || y >= m[5]) continue;
      return y + 1 <= m[1] + m[7] + .05;
    }
    return false;
  }

  update(dt, input, locked) {
    const g = this.g, w = g.world;
    if (!this.alive) { this.deadUpdate(dt); return; }
    // Standing in a fire burns: a hurt every half second for as long as you are touching it.
    {
      let burning = false;
      for (const ox of [-R, R]) for (const oz of [-R, R]) for (let y = Math.floor(this.y - .5); y <= Math.floor(this.y + 1.6) && !burning; y++) {
        if (w.get(Math.floor(this.x + ox), y, Math.floor(this.z + oz)) === M.FIRE) burning = true;
      }
      // And the fires that are not blocks: a burning wreck, or what a collapse or a blast set alight.
      if (!burning && g.hotAt && g.hotAt(this.x, this.y, this.z)) burning = true;
      if (burning) { this.fireT = (this.fireT || 0) + dt; if (this.fireT >= .5) { this.fireT -= .5; this.damage(5, null, null, 'fire'); } } else this.fireT = .45;
    }
    if (locked) {
      const sens = input.sens * (1 + ((input.adsSens ?? 1) - 1) * (this.ads || 0));
      this.yaw += input.mouseDX * sens;
      this.pitch = clamp(this.pitch - input.mouseDY * sens * (input.invertY ? -1 : 1), -1.54, 1.54);
    }
    input.mouseDX = 0; input.mouseDY = 0;

    // Wish direction. yaw 0 looks up -z (north).
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let fw = 0, st = 0;
    if (locked) {
      if (input.keys.KeyW) fw += 1;
      if (input.keys.KeyS) fw -= 1;
      if (input.keys.KeyD) st += 1;
      if (input.keys.KeyA) st -= 1;
    }
    const len = Math.hypot(fw, st) || 1;
    fw /= len; st /= len;
    const wishX = s * fw + c * st, wishZ = -c * fw + s * st;

    // Sitting: stay put until you try to move.
    if (this.sitting && (fw !== 0 || st !== 0 || (locked && input.keys.Space))) { this.sitting = false; }
    // Off the seat: it is free for whoever wants it next.
    if (!this.sitting && this.seatPoi) { if (this.seatPoi.by === this) this.seatPoi.by = null; this.seatPoi = null; }
    if (this.sitting) { fw = 0; st = 0; if (this.loadout !== 'survival') this.health = Math.min(100, this.health + dt * 1.5); }
    // Held, or tapped on and off if that is how you like it.
    if (input.toggleCrouch) { if (locked && input.pressed.KeyC) this.crouchOn = !this.crouchOn; } else this.crouchOn = false;
    this.crouch = locked && (input.toggleCrouch ? !!this.crouchOn : !!input.keys.KeyC) || !!this.sitting;
    const wantH = this.crouch ? CROUCH_H : HEIGHT;
    if (wantH > this.height && this.collides(this.x, this.y, this.z, wantH)) this.crouch = true;
    else this.height = wantH;
    this.eye = damp(this.eye, this.crouch ? CROUCH_EYE : EYE, 14, dt);

    this.swim = this.y + 1.0 < WATER_Y && !this.onGround || this.y + 1.2 < WATER_Y;
    const moving = fw !== 0 || st !== 0;
    const over = this.carryWeight() > this.carryCap();
    // Run dry and you are winded until you have properly got your breath back, however hard you hold the key.
    if (this.stamina <= 0 && this.stim <= 0) this.winded = true;
    else if (this.stamina >= 25 || this.stim > 0) this.winded = false;
    // Held, or pressed once to run until you stop.
    if (input.toggleSprint) { if (locked && input.pressed.ShiftLeft) this.sprintOn = !this.sprintOn; if (fw <= 0) this.sprintOn = false; }
    const run = input.toggleSprint ? this.sprintOn : input.keys.ShiftLeft;
    let sprint = locked && run && moving && fw > 0 && !this.crouch && !this.aiming && !this.winded && !over;
    let speed = this.swim ? MOVE.swim : this.crouch ? MOVE.crouch : sprint ? MOVE.sprint : MOVE.walk;
    if (this.aiming) speed *= MOVE.aim;
    if (over) speed *= .55;
    if (g.isNight && this.infection > 60) speed *= .9;
    speed *= 1 - this.infection * .0015;
    const need = this.needs();
    speed *= need.speed;

    if (sprint && this.stim <= 0) this.stamina = Math.max(0, this.stamina - dt * 6);
    else if (this.swim && moving && this.stim <= 0) this.stamina = Math.max(0, this.stamina - dt * 4);
    else this.stamina = Math.min(need.cap, this.stamina + dt * (moving ? 10 : 20) * need.regen);
    if (this.stamina > need.cap) this.stamina = Math.max(need.cap, this.stamina - dt * 15);
    this.stim = Math.max(0, this.stim - dt);
    this.sprinting = sprint;
    this.sprintK = damp(this.sprintK || 0, sprint ? 1 : 0, 9, dt);

    const accel = this.onGround ? MOVE.grip : this.swim ? 8 : 7;
    const tx = wishX * speed, tz = wishZ * speed;
    const k = Math.min(1, accel * dt / Math.max(speed, 1));
    this.vx += (tx - this.vx) * (moving || this.onGround ? k * 2.2 : 0);
    this.vz += (tz - this.vz) * (moving || this.onGround ? k * 2.2 : 0);

    if (this.swim) {
      this.vy += (input.keys.Space && locked ? 3.4 : -.6) * dt * 6;
      this.vy *= 1 - 2.5 * dt;
      if (input.keys.Space && locked && this.y + 1.2 >= WATER_Y - .25) this.vy = Math.max(this.vy, 3.2);
    } else {
      this.vy -= MOVE.gravity * dt;
      if (locked && input.keys.Space && this.onGround) {
        this.vy = MOVE.jump;
        this.onGround = false;
        this.stamina = Math.max(0, this.stamina - 4);
      }
    }
    if (this.vy < -60) this.vy = -60;

    if (this.fly) {
      // Dev flight: straight where you are looking, through anything. Space up, Ctrl down, Shift to hurry.
      const fast = locked && input.keys.ShiftLeft ? 60 : 20, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      const mx = s * cp * fw + c * st, mz = -c * cp * fw + s * st;
      let my = sp * fw;
      if (locked && input.keys.Space) my += 1;
      if (locked && (input.keys.ControlLeft || input.keys.ControlRight)) my -= 1;
      this.vx = mx * fast; this.vy = my * fast; this.vz = mz * fast;
      this.x += this.vx * dt; this.z += this.vz * dt;
      this.y = clamp(this.y + this.vy * dt, 1, 250);
      this.onGround = false;
    } else if (!w.isLoaded(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)) && this.y <= w.L.height[Math.floor(this.z) * WX + Math.floor(this.x)] + 2) {
      // The chunk under us is still streaming in. Hold still rather than fall through.
      // Open sky over a low roof may never stream in, and there is nothing up there to fall through.
      this.vy = 0;
    } else {
      this.moveAxis(0, this.vx * dt);
      this.moveAxis(2, this.vz * dt);
      if (this.onGround && this.vy <= 0 && !this.swim) this.stepDown();
      this.moveAxis(1, this.vy * dt);
    }
    this.x = clamp(this.x, 2, WX - 2);
    this.z = clamp(this.z, 2, WZ - 2);

    this.eyeSmooth = damp(this.eyeSmooth, 0, 12, dt);

    const groundSpeed = Math.hypot(this.vx, this.vz);
    if (this.onGround && groundSpeed > .5) {
      this.bob += groundSpeed * dt * 1.55;
      this.stepDist += groundSpeed * dt;
      if (this.stepDist > (sprint ? 3 : 2.3)) {
        this.stepDist = 0;
        // In a real downpour, out under the sky, every step lands in water.
        if (!this.crouch) this.footstep();
        if (sprint) g.horde.noise(this.x, this.z, 18, .35);
      }
    }
    this.bobAmt = damp(this.bobAmt, this.onGround ? Math.min(1, groundSpeed / 6) * (this.g.settings.bob ?? 1) : 0, 10, dt);

    // Vitals
    if (this.infection > 0) {
      this.infection = Math.min(100, this.infection + dt * .03);
      if (this.infection > 75) this.health -= dt * .45 * (this.infection - 75) / 25;
    }
    if (this.loadout === 'survival') { this.updateHunger(dt); this.updateRest(dt); }
    else {
      const restCap = this.sanctuary ? 100 : 55;
      if (this.health < restCap && (g.time - this.lastHitT > 6 || this.lastHitT > g.time)) this.health = Math.min(restCap, this.health + dt * (this.sanctuary ? 2.5 : 1));
    }
    if (this.sanctuary) this.infection = Math.max(0, this.infection - dt * .05);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);
    this.flash = Math.max(0, this.flash - dt * (this.flashRate || 12));
    this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.health <= 0) this.die();

    // Exposure adapts when you walk inside.
    const ix = Math.floor(this.x), iz = Math.floor(this.z);
    let roof = 0;
    for (let y = Math.floor(this.y + this.height + 1); y < Math.floor(this.y + 80); y++) {
      if (y > 255) break;
      if (w.get(ix, y, iz)) { roof = 1; break; }
    }
    this.roofed = roof;
    this.skyVis = damp(this.skyVis, roof ? .08 : 1, 2.2, dt);
    const night = g.renderer.sky.night;
    // By how much sky there is, never by whether there is one thing overhead: walking under a beam does not brighten the street.
    const HL = g.viewModel && g.viewModel.light, shut = HL ? Math.max(0, Math.min(1, (.6 - HL.look(w, this.eyePos(), dt)) / .55)) : roof;
    this.exposure = damp(this.exposure, 1 + (1 - night) * .6 * shut * shut * (3 - 2 * shut), 1.8, dt);

    this.updateWeapon(dt, input, locked);
    this.updateProjectiles(dt);
    this.updateInteract();
  }

  // Slow enough to forget about. Running out only wears you down: it never finishes the job on its own.
  updateHunger(dt) {
    const was = this.hunger;
    this.hunger = Math.max(0, was - dt * HUNGER_RATE);
    if (was > 25 && this.hunger <= 25) this.g.ui.toast('You could do with something to eat.');
    if (was > 0 && this.hunger <= 0) this.g.ui.toast('You are starving. You tire quickly and it is wearing you down.', 'bad');
    if (this.hunger <= 0 && this.health > 40) this.health = Math.max(40, this.health - dt * .03);
  }

  // The same for sleep. A long day is fine; a day and a half on your feet is not, and it shows in everything you do.
  updateRest(dt) {
    const was = this.rest;
    this.rest = Math.max(0, was - dt * REST_RATE);
    if (was > 35 && this.rest <= 35) this.g.ui.toast('You are getting tired. Find somewhere to sleep.');
    if (was > 0 && this.rest <= 0) this.g.ui.toast('You are exhausted. Your hands are shaking and you are slowing down.', 'bad');
    if (this.rest <= 0 && this.health > 50) this.health = Math.max(50, this.health - dt * .025);
  }

  // What going without food and sleep is doing to you, survival only: a little when hungry or tired, a lot when starving or exhausted.
  // regen scales how fast stamina comes back, cap is the most it comes back to, speed scales how fast you move, aim scales your spread.
  needs() {
    const out = this.needsOut || (this.needsOut = { regen: 1, cap: 100, speed: 1, aim: 1, starving: false, hungry: false, exhausted: false, tired: false });
    const s = this.loadout === 'survival';
    out.starving = s && this.hunger <= 0; out.hungry = s && this.hunger <= 25;
    out.exhausted = s && this.rest <= 0; out.tired = s && this.rest <= 35;
    out.regen = (out.starving ? .55 : out.hungry ? .85 : 1) * (out.exhausted ? .5 : out.tired ? .8 : 1);
    out.cap = Math.min(out.starving ? 70 : 100, out.exhausted ? 55 : 100);
    out.speed = (out.starving ? .94 : 1) * (out.exhausted ? .9 : out.tired ? .97 : 1);
    out.aim = (out.starving ? 1.15 : out.hungry ? 1.05 : 1) * (out.exhausted ? 1.35 : out.tired ? 1.12 : 1);
    return out;
  }

  footstep() {
    const { audio, weather, world } = this.g;
    const x = Math.floor(this.x), z = Math.floor(this.z);
    const surface = STEP_SURFACES.get(world.get(x, Math.floor(this.y - .05), z)) || 'step_stone';
    audio.simple(surface);
    const wet = Math.max(weather.wet || 0, (weather.rain || 0) * .6);
    if (wet < .04 || this.roofed || this.skyVis <= .5) return;
    const noise = .65 * puddleNoise(x / 6, z / 6) + .35 * puddleNoise(x / 1.9, z / 1.9);
    const puddle = smooth(clamp((noise - .36) / .26, 0, 1));
    const absorb = surface === 'step_leaves' ? .35 : surface === 'step_mud' || surface === 'step_gravel' ? .65 : 1;
    audio.sample('wet_step', undefined, undefined, undefined, wet * absorb * (.24 + .56 * puddle), 20, .03);
  }

  moveAxis(axis, d) {
    if (d === 0) return;
    const nx = axis === 0 ? this.x + d : this.x;
    const ny = axis === 1 ? this.y + d : this.y;
    const nz = axis === 2 ? this.z + d : this.z;
    if (!this.collides(nx, ny, nz, this.height)) {
      this.x = nx; this.y = ny; this.z = nz;
      if (axis === 1) this.onGround = false;
      return;
    }
    if (axis === 1) {
      if (d < 0) {
        const speed = -this.vy;
        // Floors are 5 voxels. Four blocks is nothing, two storeys hurts, five takes most of you, eight kills anyone.
        if (speed > 15) {
          const over = speed - 15;
          const dmg = over * .8 + over * over * .12;
          this.damage(dmg, null, null, 'fall');
          this.g.audio.simple('land');
          this.shake = Math.min(1, this.shake + .35);
        }
        this.y = Math.ceil(ny);
        // Settle exactly on the voxel surface.
        if (this.collides(this.x, this.y, this.z, this.height)) this.y = Math.floor(this.y) + 1;
        this.onGround = true;
        if (speed > 6 && speed <= 15) this.footstep();
      } else {
        this.y = Math.floor(ny + this.height) - this.height - .002;
      }
      this.vy = 0;
      return;
    }
    // Auto-step up one voxel, so kerbs and stairs just work.
    const stepY = Math.floor(this.y) + 1 + (this.y - Math.floor(this.y) > .01 ? 1 : 0);
    const canStep = (this.onGround || this.swim) && stepY - this.y <= 1.05;
    if (canStep && !this.collides(nx, stepY, nz, this.height) && !this.collides(this.x, stepY, this.z, this.height)) {
      this.eyeSmooth -= stepY - this.y;
      this.x = nx; this.z = nz; this.y = stepY;
      return;
    }
    // Clipped by a corner or an edge (the rim of the floor above a stair, a doorframe): ease sideways round it rather than stop dead.
    // Only if a short way to one side the move is clear, so a real wall still stops you. And it is a slide, no faster than you were
    // walking: taking the whole sideways step at once read as a little teleport every time you clipped a corner.
    if (this.onGround || this.swim) {
      const most = Math.abs(d);
      for (const o of [.1, -.1, .2, -.2, .32, -.32]) {
        const sx = axis === 2 ? this.x + o : this.x, sz = axis === 0 ? this.z + o : this.z;
        const ax = axis === 0 ? nx : sx, az = axis === 2 ? nz : sz;
        if (this.collides(sx, this.y, sz, this.height)) continue;
        const clear = !this.collides(ax, this.y, az, this.height) || (canStep && !this.collides(ax, stepY, az, this.height) && !this.collides(sx, stepY, sz, this.height));
        if (!clear) continue;
        const step = Math.sign(o) * Math.min(Math.abs(o), most);
        if (axis === 2) this.x += step; else this.z += step;
        return;   // keep the way you are going: the next frames carry on round it
      }
    }
    if (axis === 0) this.vx = 0; else this.vz = 0;
  }

  // Shouldered a little way by somebody: as far as there is room for, and never off an edge.
  shove(dx, dz) {
    for (const [ax, az] of [[dx, 0], [0, dz]]) {
      const x = this.x + ax, z = this.z + az;
      if (this.collides(x, this.y, z, this.height)) continue;
      if (this.onGround && !this.collides(x, this.y - 1.1, z, 1)) continue;
      this.x = x; this.z = z;
    }
  }

  // Down a step: onto it, the way you walk down stairs, not off it like a ledge. Falling the block took long enough for the head to still
  // be up at the old height as the body moved on, and on a stair under a landing it caught on the floor above: a bump at the bottom of
  // every flight. The camera eases down after the body so it does not jolt.
  stepDown() {
    if (this.collides(this.x, this.y - .05, this.z, this.height)) return;   // still standing on something
    const base = Math.floor(this.y + .001), ty = this.y - base < .01 ? base - 1 : base;
    if (this.y - ty > 1.05 || this.collides(this.x, ty, this.z, this.height) || !this.collides(this.x, ty - .05, this.z, this.height)) return;
    this.eyeSmooth += this.y - ty;
    this.y = ty;
    this.vy = 0;
  }

  // --- Damage --------------------------------------------------------------------------------------------
  damage(amount, sx, sz, type = 'bite') {
    if (!this.alive || (this.g.cheats && this.g.cheats.god)) return;
    const armor = this.armor ? ITEMS[this.armor].armor : 0;
    // No vest helps with the pavement.
    const mul = type === 'fall' ? 1 : type === 'bite' ? 1 - armor : 1 - armor * .5;
    const d = amount * mul;
    this.health -= d;
    this.hurtFlash = Math.min(1, this.hurtFlash + d / 28);
    this.lastHitT = this.g.time;
    this.shake = Math.min(1, this.shake + d / 55);
    if (type === 'bite' && rand() < .05 * (1 - armor)) {
      this.infection = Math.min(100, this.infection + 2 + rand() * 5);
    }
    this.g.audio.simple('hurt');
    // A round landing is something you feel: a flash of red in from the edges, a flinch, the thud of it.
    if (type === 'shot') {
      this.shotFx = Math.min(1, (this.shotFx || 0) + .45 + d / 25);
      this.shake = Math.min(1.2, this.shake + .25 + d / 40);
      this.pitch = Math.min(1.4, this.pitch + .015 + d * .002);
      this.yaw += (rand() - .5) * (.02 + d * .002);
      this.g.audio.simple('flesh');
    }
    if (sx !== null && sx !== undefined) this.g.ui.damageIndicator(sx - this.x, sz - this.z, this.yaw);
    if (this.health <= 0) this.die();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.health = 0;
    this.deadT = 0;
    this.g.onPlayerDeath();
  }

  deadUpdate(dt) {
    this.deadT += dt;
    this.vy -= 26 * dt;
    this.moveAxis(1, this.vy * dt);
    this.eye = damp(this.eye, .35, 2.4, dt);
    this.pitch = damp(this.pitch, .35, 1.5, dt);
    this.hurtFlash = damp(this.hurtFlash, 1, 3, dt);
  }

  // --- Weapons ---------------------------------------------------------------------------------------------
  eyePos() {
    const bobY = Math.sin(this.bob * 2) * .045 * this.bobAmt;
    return [this.x, this.y + this.eye + this.eyeSmooth + bobY, this.z];
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
  }

  updateWeapon(dt, input, locked) {
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.swapT = Math.max(0, this.swapT - dt);
    this.takeT = Math.max(0, this.takeT - dt);
    // A blow that lands holds the swing for an instant, so you feel it connect.
    if (this.hitStop > 0) this.hitStop -= dt;
    else this.swing = Math.max(0, this.swing - dt);
    this.recoil = damp(this.recoil, 0, 9, dt);
    // The climb settles back, quick at first.
    if (this.recoilBack > 0 && this.fireCd <= 0.02) {
      const back = Math.min(this.recoilBack, dt * (.4 + this.recoilBack * 9));
      this.recoilBack -= back;
      const was = this.pitch;
      this.pitch = clamp(this.pitch - back, -1.54, 1.54);
      // What recoil does to the view, kept apart so the gun in your hands does not take it for a turn of your head (game/vmfeel.js).
      this.vmJerkP = (this.vmJerkP || 0) + this.pitch - was;
    }
    this.vmKick = damp(this.vmKick, 0, 13, dt);
    this.kickY = damp(this.kickY, 0, 6, dt);
    this.kickX = damp(this.kickX, 0, 6, dt);
    this.spread = damp(this.spread, 0, 4.5, dt);
    const id = this.weapon;
    const it = id ? ITEMS[id] : null;
    if (!it) { this.aiming = false; return; }

    const lmb = locked && input.mouse[0];
    const rmb = locked && input.mouse[2];
    const pressed = locked && input.mousePressed[0];
    const rPressed = locked && input.mousePressed[2];

    this.aiming = false;
    if (it.type === 'gun') {
      if (input.toggleAim) { if (rPressed) this.aimOn = !this.aimOn; if (this.sprinting) this.aimOn = false; } else this.aimOn = false;
      // A scoped bolt gun comes down off the eye to work the bolt, and goes back up once it is done.
      this.aiming = !!(input.toggleAim ? this.aimOn : rmb) && this.reloadT <= 0 && !this.sprinting && !(it.scope && this.fireCd > it.rate * .2);
      // Loading a round at a time, the trigger stops it: the round in hand still goes in, and then no more.
      if ((it.perShell || it.cylinder) && pressed && this.reloadT > 0 && this.reloadPhase !== 'close') { this.reloadStop = true; this.reloadQ = 0; }
      if (this.reloadT > 0) {
        this.reloadT -= dt;
        if (this.reloadT <= 0) this.finishReload(it, id);
      } else if (this.swapT <= 0 && this.fireCd <= 0 && (it.auto ? lmb : pressed)) {
        if ((this.mags[id] || 0) > 0) this.fireGun(it, id);
        // Empty: a dry click and nothing more. Reloading is up to you (R).
        else if (pressed) this.g.audio.simple('dryfire');
      }
      if (locked && input.pressed.KeyR) this.startReload(it, id);
    } else if (it.type === 'melee') {
      if (this.swapT <= 0 && this.fireCd <= 0 && lmb) this.swingMelee(it);
    } else if (it.type === 'throw') {
      if (this.swapT <= 0 && this.fireCd <= 0) {
        if (lmb) this.cook = Math.min(this.cook + dt, it.fuse - .3);
        else if (this.cook > 0) this.throwItem(it, id);
      }
    } else if (it.type === 'block') {
      // Right-click changes the material.
      if (rPressed) this.cycleMaterial();
      if (this.swapT <= 0 && this.fireCd <= 0 && lmb) this.placeBlock(it, id, pressed);
    }
    // The melee tools and fists double as block cutters on RMB; placing uses the block kit.
    if (it.type === 'melee' && rPressed) this.selectBlocks();
    this.ads = damp(this.ads, this.aiming ? 1 : 0, 14, dt);
  }

  startReload(it, id) {
    if (!it.ammo) return;
    const m = this.mags[id] || 0, byHand = it.perShell || it.cylinder;
    if (m >= it.mag || !this.count(it.ammo)) {
      if (!this.count(it.ammo) && m === 0) this.g.ui.toast(`No ${ITEMS[it.ammo].name}`);
      return;
    }
    // Loaded by hand, a round at a time: every tap of R is one more round. Tap it a few times and they go in one after another.
    if (byHand) {
      // Tapped again while it is being closed up: kept, and it goes straight back in for them once it is shut.
      this.reloadQ = Math.min(it.mag - m, (this.reloadQ || 0) + 1);
      if (this.reloadT > 0) return;
      this.beginHandLoad(it);
      return;
    }
    if (this.reloadT > 0) return;
    this.reloadT = it.reload;
    const cue = it.sound === 'pistol' || it.sound === 'smg' ? 'reload_pistol' : it.sound === 'lmg' ? 'reload_lmg' : 'reload_rifle';
    this.g.audio.simple(cue, undefined, undefined, undefined, it.reload);
  }

  // Loading by hand begins: a revolver is swung open and the empties shaken out first; a bolt gun has its bolt drawn back.
  beginHandLoad(it) {
    this.reloadStop = false;
    if (it.cylinder) { this.reloadPhase = 'open'; this.reloadT = it.cylinder.open; this.g.audio.simple('cylinder_open'); return; }
    if (it.bolt) { this.reloadPhase = 'open'; this.reloadT = BOLT_OPEN; this.g.audio.simple('bolt_open'); return; }
    this.reloadPhase = 'load';
    this.reloadT = it.reload;
  }

  // Taps of R made while it was being shut: open it up again for them.
  again(it, id) {
    const q = this.reloadQ || 0;
    this.reloadQ = 0;
    if (q > 0 && (this.mags[id] || 0) < it.mag && this.count(it.ammo)) { this.reloadQ = Math.min(q, it.mag - this.mags[id]); this.beginHandLoad(it); }
  }

  finishReload(it, id) {
    const m = this.mags[id] || 0;
    if (it.cylinder) {
      const C = it.cylinder;
      if (this.reloadPhase === 'open' || this.reloadPhase === 'load') {
        if (this.reloadPhase === 'load' && m < it.mag && this.count(it.ammo)) { this.remove(it.ammo, 1); this.mags[id] = m + 1; this.reloadQ = Math.max(0, (this.reloadQ || 0) - 1); this.g.audio.simple('round'); }
        const room = (this.mags[id] || 0) < it.mag && this.count(it.ammo);
        // As many rounds as were asked for, then shut, the same whether it is full or not.
        if (room && this.reloadQ > 0 && !this.reloadStop) { this.reloadPhase = 'load'; this.reloadT = C.each; }
        else { this.reloadPhase = 'close'; this.reloadT = C.close; this.reloadQ = 0; this.reloadStop = false; }
        return;
      }
      this.reloadPhase = null;
      this.g.audio.simple('cylinder_close');
      this.again(it, id);
      return;
    }
    if (it.perShell) {
      const ph = this.reloadPhase;
      // Done: the bolt run forward and turned down, or a shotgun simply brought back up.
      const end = () => {
        this.reloadQ = 0; this.reloadStop = false;
        if (it.bolt) { this.reloadPhase = 'close'; this.reloadT = BOLT_CLOSE; } else this.reloadPhase = null;
      };
      if (ph === 'close') { this.reloadPhase = null; this.g.audio.simple(it.bolt ? 'bolt' : 'pump'); this.again(it, id); return; }
      if (ph === 'load' && m < it.mag && this.count(it.ammo)) {
        this.remove(it.ammo, 1);
        this.mags[id] = m + 1;
        this.reloadQ = Math.max(0, (this.reloadQ || 0) - 1);
        this.g.audio.simple('shell', undefined, undefined, undefined, it.reload);
      }
      const room = this.mags[id] < it.mag && this.count(it.ammo);
      // Only as many as were asked for, one a tap, and then it is done, the same whether it is full or not.
      if (room && !this.reloadStop && this.reloadQ > 0) { this.reloadPhase = 'load'; this.reloadT = it.reload; }
      else end();
    } else {
      const take = this.remove(it.ammo, it.mag - m);
      this.mags[id] = m + take;
    }
  }

  fireGun(it, id) {
    const g = this.g;
    if (!(g.cheats && g.cheats.ammo)) this.mags[id]--;
    this.fireCd = it.rate;
    this.flash = 1;
    this.flashRate = it.pellets ? 8 : 12;   // a shotgun's flash hangs a moment longer
    const [o, f] = this.aim();
    const tp = (g.tpDist || 0) > .3 && g.renderer.camPos && g.renderer.camForward;
    const spreadBase = (it.spread * (this.aiming ? (it.scope ? .05 : .4) : 1) + this.spread * .03 + (this.sprinting ? .03 : 0) + (this.onGround ? 0 : .02)) * this.needs().aim;
    const pellets = it.pellets || 1;
    let muzzleX = o[0] + f[0] * 1.2 + Math.cos(this.yaw) * .2 * (1 - this.ads);
    let muzzleY = o[1] + f[1] * 1.2 - .14;
    let muzzleZ = o[2] + f[2] * 1.2 + Math.sin(this.yaw) * .2 * (1 - this.ads);
    // Better: out along the line of sight to where the gun's muzzle is drawn, so tracer, smoke and flash leave the barrel you see.
    const ms = g.viewModel && g.viewModel.muzzleScreen, R = g.renderer;
    // (In third person the gun on screen is the one in your body's hands: the flash comes from about where it is.)
    if (tp) { muzzleX = o[0] + f[0] * 1.1 + Math.cos(this.yaw) * .32; muzzleY = o[1] + f[1] * 1.1 - .45; muzzleZ = o[2] + f[2] * 1.1 + Math.sin(this.yaw) * .32; }
    else if (ms && ms.id === id && R.screenRay && R.camPos) {
      const d = R.screenRay(Math.max(-1, Math.min(1, ms.x)), Math.max(-1, Math.min(1, ms.y)));
      const along = 1.2 / Math.max(.3, d[0] * f[0] + d[1] * f[1] + d[2] * f[2]);
      muzzleX = R.camPos[0] + d[0] * along; muzzleY = R.camPos[1] + d[1] * along; muzzleZ = R.camPos[2] + d[2] * along;
    }
    if (it.projectile === 'rocket') {
      this.projectiles.push({ kind: 'rocket', x: muzzleX, y: muzzleY, z: muzzleZ, vx: f[0] * ROCKET_SPEED, vy: f[1] * ROCKET_SPEED, vz: f[2] * ROCKET_SPEED, t: 0, fuse: 3.2, radius: 7, strength: 45, dmg: 420 });
    } else {
      let anyHit = false;
      for (let p = 0; p < pellets; p++) {
        const sx = (rand() - .5) * spreadBase * 2, sy = (rand() - .5) * spreadBase * 2, sz = (rand() - .5) * spreadBase * 2;
        let dx = f[0] + sx, dy = f[1] + sy, dz = f[2] + sz;
        const l = Math.hypot(dx, dy, dz);
        dx /= l; dy /= l; dz /= l;
        anyHit = this.traceBullet(o, dx, dy, dz, it, muzzleX, muzzleY, muzzleZ, p === 0 || p % 3 === 0) || anyHit;
      }
      if (anyHit) g.ui.hitMarker();
    }
    // The flash itself is drawn at the muzzle of the gun in your hands. Out here there is only the smoke, and the light it throws for an
    // instant on everything round you.
    g.particles.muzzleSmoke(muzzleX, muzzleY, muzzleZ, f[0], f[1], f[2], it.pellets ? 1.5 : it.mag > 50 ? 1.2 : 1);
    const big = it.pellets ? 1.8 : it.kick > .03 ? 1.35 : 1;
    g.tempLights.push({ x: muzzleX, y: muzzleY, z: muzzleZ, r: 16 * big, cr: 7 * big, cg: 4.2 * big, cb: 1.6 * big, t: .07, max: .07 });
    g.audio.gun(it.sound);
    if (it.type === 'gun' && !it.projectile) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      g.particles.cube(o[0] + f[0] * .5 + c * .3, o[1] - .2, o[2] + f[2] * .5 + s * .3, c * 2.4 + (rand() - .5), 1.8 + rand(), s * 2.4 + (rand() - .5), .05, .75, .6, .25, 1.1, 0, 1);
    }
    // Recoil: the muzzle climbs and wanders, mostly up and a little to the right, and most of the climb comes back down on its own
    // once you stop. A big gun knocks your whole head about; a pistol barely moves it.
    const kick = it.kick * (this.aiming ? .55 : 1) * (this.crouch ? .75 : 1);
    const climb = kick * .34 * (.85 + rand() * .3), was = this.pitch, wander = (rand() - .35) * kick * .5;
    this.pitch = clamp(this.pitch + climb, -1.54, 1.54);
    this.recoilBack = (this.recoilBack || 0) + climb * .6;
    this.yaw += wander;
    this.vmJerkP = (this.vmJerkP || 0) + this.pitch - was;
    this.vmJerkY = (this.vmJerkY || 0) + wander;
    this.kickY += kick * .7;
    this.shotN = (this.shotN || 0) + 1;
    this.shotKick = it.kick;
    this.shake = Math.min(1, this.shake + .04 + it.kick * 3.5);
    this.recoil = Math.min(1.2, this.recoil + kick * 11);
    this.vmKick = Math.min(1, this.vmKick + .28 + kick * 5);
    this.spread = Math.min(1.6, this.spread + kick * 5);
    g.horde.noise(this.x, this.z, it.noise * (this.sanctuary ? .2 : .55), .9);
    g.stats.shots++;
    if (this.sanctuary) g.npcs.firedInCamp();
    if (id === 'shotgun' || id === 'hunting' || id === 'deer') setTimeout(() => g.audio.simple(id === 'shotgun' ? 'pump' : 'bolt'), it.rate * (id === 'shotgun' ? 450 : 380));
  }

  traceBullet(o, dx, dy, dz, it, mx, my, mz, tracer) {
    const g = this.g, w = g.world;
    let hit = null, ox = o[0], oy = o[1], oz = o[2], travelled = 0;
    // Bullets punch through glass and keep going.
    for (let guard = 0; guard < 4; guard++) {
      hit = w.raycast(ox, oy, oz, dx, dy, dz, it.range - travelled, false);
      if (!hit) break;
      if (FLAGS[hit.id] & F_GLASS) {
        g.breakGlass(hit.x, hit.y, hit.z);
        travelled += hit.dist + .6;
        ox = o[0] + dx * travelled; oy = o[1] + dy * travelled; oz = o[2] + dz * travelled;
        hit = null;
        continue;
      }
      hit.dist += travelled;
      break;
    }
    const maxD = hit ? hit.dist : it.range;
    const zs = g.horde.raycast(o[0], o[1], o[2], dx, dy, dz, maxD, it.pierce, this.rayOut);
    let any = false, dmgMul = 1, endT = maxD;
    for (let k = 0; k < zs.length; k++) {
      const h = zs[k];
      const dmg = it.dmg * (h.head ? 2.6 : 1) * dmgMul;
      const killed = g.horde.damage(h.i, dmg, h.head && dmg > 60, h.x, h.y, h.z);
      g.particles.blood(h.x, h.y, h.z, dx, dy, dz, h.head ? 12 : 6, 4);
      if (h.head && dmg > 60 && killed) g.particles.gore(h.x, h.y, h.z, 10);
      if (killed) { this.kills++; if (h.head) this.headshots++; }
      g.audio.simple(h.head ? 'head' : 'flesh', h.x, h.y, h.z);
      any = true;
      dmgMul *= .72;
      if (k === zs.length - 1 && zs.length >= it.pierce) endT = h.t;
    }
    const npcHit = g.npcs.raycast(o[0], o[1], o[2], dx, dy, dz, Math.min(maxD, endT));
    if (npcHit) {
      const raider = npcHit.kind === 'raider', head = npcHit.hy > npcHit.y + (npcHit.kid ? 1.5 : 2.25);
      // A round through the head that would take a zombie's head off takes a person's off too.
      g.npcs.playerHit(npcHit, it.dmg * (head ? (raider ? 2.2 : 3) : 1), head && it.dmg * 2.6 > 60);
      g.particles.blood(npcHit.hx, npcHit.hy, npcHit.hz, dx, dy, dz, head ? 12 : 8, 4);
      if (npcHit.dead && npcHit.headless) g.particles.gore(npcHit.hx, npcHit.hy, npcHit.hz, 10);
      endT = npcHit.t;
      hit = null;
    }
    if (hit && endT >= hit.dist - .01) {
      const px = o[0] + dx * hit.dist, py = o[1] + dy * hit.dist, pz = o[2] + dz * hit.dist;
      g.particles.spark(px, py, pz, hit.nx, hit.ny, hit.nz, 3);
      g.particles.debris(hit.x, hit.y, hit.z, hit.id, 2, 2.4);
      g.particles.dust(px, py, pz, 1, .5);
      g.audio.simple('block', px, py, pz);
      let broke = 0;
      if (it.blockDmg) {
        broke = w.hit(hit.x, hit.y, hit.z, it.blockDmg * (g.campWall(hit.x, hit.y, hit.z) ? .3 : 1));
        if (broke) { g.onVoxelBroken(hit.x, hit.y, hit.z, broke); }
      }
      // The hole it leaves, if the block is still there: a pellet's is small, a heavy rifle's big.
      if (!broke && g.decals) g.decals.add(hit.x, hit.y, hit.z, hit.id, hit.nx, hit.ny, hit.nz, px, py, pz, bulletHole(it));
    }
    if (tracer) g.particles.tracer(mx, my, mz, o[0] + dx * endT, o[1] + dy * endT, o[2] + dz * endT);
    return any;
  }

  swingMelee(it) {
    const g = this.g, w = g.world;
    this.fireCd = it.rate;
    // The swing is quick. Getting your balance back for the next one is what takes the time.
    this.swing = it.rate * .58;
    this.swingDur = it.rate * .58;
    g.audio.simple('swing');
    const [o, f] = this.aim();
    // Cone sweep through the crowd.
    let hits = 0;
    const cx = o[0] + f[0] * it.range * .5, cz = o[2] + f[2] * it.range * .5;
    const list = [];
    g.horde.forRadius(cx, cz, it.range, (i) => {
      const dx = g.horde.px[i] - o[0], dy = g.horde.py[i] + 1.4 - o[1], dz = g.horde.pz[i] - o[2];
      const d = Math.hypot(dx, dy, dz);
      if (d > it.range + .4) return;
      const along = (dx * f[0] + dy * f[1] + dz * f[2]) / (d + .01);
      if (along < .55) return;
      list.push([d, i]);
    });
    list.sort((a, b) => a[0] - b[0]);
    // How hard it lands, from a crowbar's crack to a sledge that stops you dead.
    const heft = Math.min(1.3, it.dmg / 85);
    for (const [, i] of list.slice(0, it.cleave)) {
      const H = g.horde, hx = H.px[i], hy = H.py[i] + 1.5, hz = H.pz[i];
      if (!w.los(o[0], o[1], o[2], hx, hy, hz)) continue;
      H.blowX = f[0]; H.blowZ = f[2];
      const killed = H.damage(i, it.dmg, false, hx, hy, hz);
      H.blowX = 0; H.blowZ = 0;
      g.particles.blood(hx, hy, hz, f[0], f[1], f[2], Math.round((killed ? 26 : 16) * (.8 + heft * .5)), 4 + heft * 3.6);
      g.audio.simple('flesh', hx, hy, hz);
      if (killed) {
        this.kills++;
        g.particles.gore(hx, hy, hz, 4 + Math.round(heft * 5));
        g.audio.simple('head', hx, hy, hz);
      } else {
        // Anyone still standing reels back a step and needs a moment before they can bite. It is a shove, not a jump:
        // their own movement carries it out, and walls stop it.
        // Then it slides back a step under the blow, not walking, before it gets its footing (knockT: drag only, walls still stop it).
        const shove = 4.5 + heft * 5;
        H.vx[i] = f[0] * shove; H.vz[i] = f[2] * shove;
        H.knockT[i] = .14 + heft * .1;
        H.flinch[i] = H.flinchTime; H.flx[i] = f[0]; H.flz[i] = f[2];
        H.hurtT[i] = .45;
        g.audio.simple('thump', hx, hy, hz);
        H.atk[i] = Math.max(H.atk[i], .5 + heft * .5);
      }
      hits++;
    }
    // Nothing infected in reach, but somebody is.
    if (!hits) {
      const who = g.npcs.raycast(o[0], o[1], o[2], f[0], f[1], f[2], it.range);
      if (who && w.los(o[0], o[1], o[2], who.hx, who.hy, who.hz)) {
        g.npcs.playerHit(who, it.dmg);
        g.particles.blood(who.hx, who.hy, who.hz, f[0], f[1], f[2], 14, 4 + heft * 3);
        g.audio.simple('flesh', who.hx, who.hy, who.hz);
        hits++;
      }
    }
    if (hits) {
      // A lighter version of what a gunshot does to your view: the kick comes back up your arms.
      g.ui.hitMarker(true);
      g.horde.noise(this.x, this.z, 8, .4);
      this.shake = Math.min(1, this.shake + .1 + heft * .1);
      this.kickY += .009 + heft * .012;
      this.kickX += (rand() - .5) * .022 * heft;
      this.vmKick = Math.min(1, this.vmKick + .25 + heft * .25);
      this.hitStop = .035 + heft * .04;
      return;
    }
    const hit = w.raycast(o[0], o[1], o[2], f[0], f[1], f[2], it.range);
    if (hit && (FLAGS[hit.id] & F_GLASS)) {
      g.breakGlass(hit.x, hit.y, hit.z);
      g.horde.noise(this.x, this.z, 18, .5);
    } else if (hit) {
      const px = o[0] + f[0] * hit.dist, py = o[1] + f[1] * hit.dist, pz = o[2] + f[2] * hit.dist;
      g.particles.debris(hit.x, hit.y, hit.z, hit.id, 4, 3);
      g.particles.dust(px, py, pz, 1, .4);
      g.audio.simple('block', px, py, pz);
      // Boards come away from a frame far easier than they give to teeth.
      // A settlement's wall and gates are built to hold: a good deal harder going than anything else.
      const broke = w.hit(hit.x, hit.y, hit.z, it.blockDmg * (hit.id === M.BARRICADE || hit.id === M.BARRICADE2 ? 2 : 1) * (g.campWall(hit.x, hit.y, hit.z) ? .3 : 1));
      if (broke) { g.onVoxelBroken(hit.x, hit.y, hit.z, broke); g.salvage(broke, 1); }
      g.horde.noise(this.x, this.z, 18, .5);
    }
  }

  throwItem(it, id) {
    const [o, f] = this.aim();
    const v = it.sticky ? 11 : 17;
    this.projectiles.push({
      kind: id, x: o[0] + f[0] * .6, y: o[1] + f[1] * .6, z: o[2] + f[2] * .6,
      vx: f[0] * v + this.vx * .4, vy: f[1] * v + 3 + this.vy * .3, vz: f[2] * v + this.vz * .4,
      t: this.cook, fuse: it.fuse, radius: it.radius, strength: it.strength, dmg: it.dmg, sticky: !!it.sticky, stuck: false, beep: 0,
    });
    this.cook = 0;
    this.fireCd = .55;
    this.swing = .3;
    this.swingDur = .3;
    // Infinite ammo covers what you throw as well: grenades and charges never run out.
    if (!(this.g.cheats && this.g.cheats.ammo)) this.remove(id, 1);
    this.g.audio.simple('swing');
  }

  // What placing would do right now: the cell it would fill, what it costs, and whether it can.
  buildPlan() {
    const g = this.g, it = ITEMS[this.weapon];
    if (!this.alive || !it || it.type !== 'block' || g.ui.modal || (g.bikes && g.bikes.ride)) return null;
    const w = g.world, [o, f] = this.aim();
    const hit = w.raycast(o[0], o[1], o[2], f[0], f[1], f[2], 9);
    if (!hit) return null;
    const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
    if (w.get(x, y, z)) return null;
    const cells = [[x, y, z]];
    const have = this.freeBuild() ? Infinity : this.count(this.weapon), cost = cells.length;
    let why = null;
    if (!cost) why = 'Nothing to build there';
    else if (cells.some(([cx, cy, cz]) => this.cellTaken(cx, cy, cz))) why = 'Someone is in the way';
    else if (have < cost) why = `Needs ${cost} ${it.name}, you have ${have}`;
    return { cells, cost, why };
  }

  // Nobody gets built into: not you, not anyone else, living or dead on their feet.
  cellTaken(x, y, z) {
    const over = (px, py, pz, r, h) => x + 1 > px - r && x < px + r && z + 1 > pz - r && z < pz + r && y + 1 > py && y < py + h;
    if (over(this.x, this.y, this.z, R, this.height)) return true;
    const g = this.g;
    for (const n of g.npcs.list) if (!n.dead && Math.abs(n.x - x - .5) < 2 && Math.abs(n.z - z - .5) < 2 && over(n.x, n.y, n.z, .45, 1.95)) return true;
    for (const n of g.npcs.followers || []) if (!n.dead && over(n.x, n.y, n.z, .45, 1.95)) return true;
    for (const d of (g.dogs && g.dogs.list) || []) if (!d.dead && over(d.x, d.y, d.z, .45, 1)) return true;
    let hit = false;
    const H = g.horde;
    H.forRadius(x + .5, z + .5, 1.2, (j) => { if (over(H.px[j], H.py[j], H.pz[j], .45, 1.95)) hit = true; });
    return hit;
  }

  // Where it would go, traced out in thin glowing lines: white where it can go, red where it cannot (in someone's way, or not enough
  // of the material for all of it).
  blockPreview() {
    const plan = this.buildPlan();
    if (!plan || !plan.cells.length) return 0;
    const per = 10, need = plan.cells.length * 12 * (per + 1) * 9;
    if (!this.pvCubes || this.pvCubes.length < need) this.pvCubes = new Float32Array(need + 4096);
    const out = this.pvCubes, [cr, cg, cb] = plan.why ? [1.6, .25, .2] : [1.25, 1.25, 1.15];
    let n = 0;
    for (const [x, y, z] of plan.cells) {
      const edge = (ax, ay, az, dx, dy, dz) => {
        for (let k = 0; k <= per; k++) {
          const t = k / per, q = n++ * 9;
          out[q] = x + ax + dx * t; out[q + 1] = y + ay + dy * t; out[q + 2] = z + az + dz * t;
          out[q + 3] = .1; out[q + 4] = cr; out[q + 5] = cg; out[q + 6] = cb; out[q + 7] = 0; out[q + 8] = .45;
        }
      };
      for (const a of [0, 1]) for (const b of [0, 1]) { edge(0, a, b, 1, 0, 0); edge(a, 0, b, 0, 1, 0); edge(a, b, 0, 0, 0, 1); }
    }
    return n;
  }

  placeBlock(it, id, pressed) {
    const g = this.g, w = g.world;
    const plan = this.buildPlan();
    if (!plan) return;
    if (plan.why) { if (pressed) g.ui.toast(plan.why); return; }
    let placed = 0;
    for (const [x, y, z] of plan.cells) if (w.set(x, y, z, it.mat)) placed++;
    if (!placed) return;
    if (!this.freeBuild()) this.remove(id, placed);
    this.fireCd = .2;
    const [x, y, z] = plan.cells[0], m = id === 'block_steel' ? 'steel' : id === 'block_conc' ? 'conc' : 'wood';
    g.audio.simple(`place_${m}`, x, y, z);
    g.horde.nearDirty = true;
    g.stats.placed += placed;
  }

  updateProjectiles(dt) {
    const g = this.g, w = g.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt;
      if (p.kind === 'rocket') {
        // Several blocks to a frame: taken less than a block at a time, so that it cannot go through a wall, or through anybody, between two of them.
        const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy, p.vz) * dt / .8)), h = dt / steps;
        let boom = p.t > p.fuse;
        for (let s = 0; s < steps && !boom; s++) {
          p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
          if (!(s & 1)) g.particles.sprite(0, p.x, p.y, p.z, 0, .5, 0, .5, 1.4, .5, .5, .5, .3, 1.2);
          boom = w.solid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
          if (!boom) g.horde.forRadius(p.x, p.z, 1.4, (j) => { if (Math.abs(g.horde.py[j] + 1.4 - p.y) < 1.6) boom = true; });
        }
        g.particles.fire(p.x, p.y, p.z, 1.6);
        g.renderer.addLight(p.x, p.y, p.z, 16, 4, 2.2, .8);
        if (boom) {
          this.projectiles.splice(i, 1);
          g.explode(p.x - p.vx * h * .5, p.y - p.vy * h * .5, p.z - p.vz * h * .5, p.radius, p.strength, p.dmg, !!p.hostile, !!p.loud);
        }
        continue;
      }
      if (!p.stuck) {
        p.vy -= 22 * dt;
        const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
        // A charge seats itself flat against the face it hit.
        const seat = (axis, dir) => {
          if (!p.sticky || p.stuck) return;
          p.stuck = true;
          p.nrm = [0, 0, 0];
          p.nrm[axis] = dir;
          const c = axis === 0 ? 'x' : axis === 1 ? 'y' : 'z';
          p[c] = (dir > 0 ? Math.floor(p[c]) : Math.floor(p[c]) + 1) + dir * .07;
        };
        if (w.solid(Math.floor(nx), Math.floor(p.y), Math.floor(p.z))) { seat(0, -Math.sign(p.vx) || 1); p.vx *= -.35; }
        else p.x = nx;
        if (w.solid(Math.floor(p.x), Math.floor(ny), Math.floor(p.z))) { seat(1, -Math.sign(p.vy) || 1); p.vy *= -.35; p.vx *= .7; p.vz *= .7; }
        else p.y = ny;
        if (w.solid(Math.floor(p.x), Math.floor(p.y), Math.floor(nz))) { seat(2, -Math.sign(p.vz) || 1); p.vz *= -.35; }
        else p.z = nz;
        if (p.stuck) g.audio.simple('place', p.x, p.y, p.z);
      }
      p.beep -= dt;
      if (p.sticky && p.beep <= 0) { p.beep = Math.max(.12, (p.fuse - p.t) * .22); g.audio.simple('beep', p.x, p.y, p.z); g.particles.sprite(2, p.x, p.y, p.z, 0, 0, 0, .3, 0, 8, .6, .4, 1, .08); }
      if (p.t >= p.fuse) {
        this.projectiles.splice(i, 1);
        g.explode(p.x, p.y, p.z, p.radius, p.strength, p.dmg, !!p.hostile);
      }
    }
  }

  drawProjectiles() {
    const fx = this.g.particles;
    for (const p of this.projectiles) {
      if (p.kind === 'rocket') fx.cube(p.x, p.y, p.z, 0, 0, 0, .2, .28, .3, .22, .0001, 0, 3);
    }
  }

  // Where you are aiming: from your eyes along your line of sight. In third person the crosshair is the camera's, out over your
  // shoulder, so it is from your eyes to whatever is under that crosshair: what you shoot, hit, build on or reach for is what it is on.
  aim() {
    const g = this.g, R = g.renderer, o = this.eyePos(), f = this.forward();
    if ((g.tpDist || 0) > .3 && R.camPos && R.camForward) {
      const c = R.camPos, cf = R.camForward, hit = g.world.raycast(c[0], c[1], c[2], cf[0], cf[1], cf[2], 220, true);
      // A little way into what it hits, so the line from your eyes ends in that block, not on the edge of its neighbour.
      let d = hit ? hit.dist + .08 : 220;
      // Or a person under the crosshair, nearer than the wall behind them: the line from your eyes goes into them, not past them to the
      // wall. Only someone out in front of you; anyone between you and the camera is not who you are looking at.
      const near = Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) + .4;
      const n = g.npcs.raycast(c[0], c[1], c[2], cf[0], cf[1], cf[2], d);
      if (n && n.t > near && n.t + .25 < d) d = n.t + .25;
      const zs = g.horde.raycast(c[0], c[1], c[2], cf[0], cf[1], cf[2], Math.min(d, 90), 4, this.aimOut || (this.aimOut = []));
      for (const z of zs) if (z.t > near) { if (z.t + .25 < d) d = z.t + .25; break; }
      const tx = c[0] + cf[0] * d - o[0], ty = c[1] + cf[1] * d - o[1], tz = c[2] + cf[2] * d - o[2], tl = Math.hypot(tx, ty, tz);
      if (tl > .3) { f[0] = tx / tl; f[1] = ty / tl; f[2] = tz / tl; }
    }
    return [o, f];
  }

  // What is the player looking at?
  updateInteract() {
    const g = this.g;
    const [o, f] = this.aim();
    const hit = g.world.raycast(o[0], o[1], o[2], f[0], f[1], f[2], 4.6);
    this.highlight = hit && hit.dist < 4.6 ? hit : null;
    this.interact = null;
    // On a bike there is only getting off. Said once you have slowed down; E does it at any speed.
    if (g.bikes && g.bikes.ride) { if (Math.abs(g.bikes.ride.v) < 2) this.interact = { kind: 'bikeoff', label: 'Get off the motorbike' }; return; }
    const n = g.npcs.lookAt(o, f, 4.2, hit ? hit.dist : 4.2) || g.npcs.acrossCounter(o, f);
    // Facing the hole, the hole wins over a guard who happens to be standing in front of it. Look away to talk to them.
    const br = g.campSim.breachNear(this.x, this.y, this.z);
    let atHole = false;
    if (br) {
      const hx = br.b.x + .5 - this.x, hz = br.b.z + .5 - this.z, d = Math.hypot(hx, hz), fl = Math.hypot(f[0], f[2]) || 1;
      atHole = d < 3 || (f[0] * hx + f[2] * hz) / (d * fl) > .6;
    }
    const open = atHole && !br.busy;
    if (n && n.kind !== 'raider' && !open) { this.interact = { kind: 'npc', npc: n, label: n.promptLabel(this) }; return; }
    const dog = !open && g.dogs ? g.dogs.lookAt(o, f, Math.min(3.4, hit ? hit.dist : 3.4)) : null;
    if (dog) { this.interact = { kind: 'dog', dog, label: `Pet ${dog.name}` }; return; }
    const bike = !open && g.bikes ? g.bikes.lookAt(o, f, Math.min(3.8, hit ? hit.dist + .8 : 3.8)) : null;
    if (bike) { this.interact = { kind: 'bike', bike, label: bike.inBits ? 'Motorbike (being fixed up)' : bike.forSale ? 'Motorbike (for sale: ask the mechanic)' : bike.broken ? 'Wrecked motorbike' : bike.locked ? 'Motorbike (no keys)' : 'Ride the motorbike' }; return; }
    if (atHole) {
      const done = Math.round(Math.min(1, br.progress) * 100);
      this.interact = { kind: 'breach', breach: br, label: br.busy ? 'Breach: cannot repair while they are coming through' : done > 0 ? `Hold to repair the breach: ${done}%` : 'Hold to repair the breach' };
      return;
    }
    if (hit && hit.parked && hit.dist < 3.8) { this.interact = { kind: 'car', label: 'Try the car' }; return; }
    if (hit && isLoot(hit.id) && hit.dist < 3.9) {
      const label = hit.id === M.CRATE_MED ? 'Search Medical Crate' : hit.id === M.CRATE_AMMO ? 'Search Ammo Crate' : hit.id === M.TRUNK_LOOT ? 'Search Trunk' : 'Search Crate';
      this.interact = { kind: 'loot', hit, label };
      return;
    }
    if (hit && this.sanctuary && !this.sitting && hit.dist < 3.9) {
      if (isBed(hit.id)) {
        const no = g.noSleep();
        this.interact = { kind: 'bed', label: no || `${g.sleepingUntilNight() ? 'Sleep until night' : 'Sleep until morning'}${this.sedated ? ' (pills)' : ''}` };
        return;
      }
      // Only what is really a seat (a stool, a bench, a pew: somewhere the people here sit), and only when nobody is on it already.
      const at = g.seatAt(hit);
      if (at) { this.interact = { kind: 'seat', label: 'Sit down', hit, ...at }; return; }
    }
    // A fire somebody let go out, or the rain did.
    if (hit && hit.id === M.BURNT && hit.dist < 3.9) {
      for (const c of g.layout.camps) {
        if (Math.abs(c.cx - this.x) > 200 || Math.abs(c.cz - this.z) > 200) continue;
        const f = c.fires.find((q) => q.out && Math.hypot(q.x - hit.x, q.z - hit.z) < 5);
        if (f) {
          const wet = g.weather.rain > .6 && !f.sheltered;
          this.interact = { kind: 'fire', fire: f, camp: c, wet, label: wet ? 'Too wet to light' : 'Relight the fire' };
          return;
        }
      }
    }
    const obj = g.jobs.nearObjective(this.x, this.y, this.z);
    if (obj) this.interact = { kind: 'cache', label: obj.label, obj };
  }

  toSave() {
    return {
      x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, health: this.health, infection: this.infection, stamina: this.stamina, hunger: this.hunger, rest: this.rest, sedated: this.sedated, home: this.home, torchItem: true,
      scrip: this.scrip, inventory: this.inventory, mags: this.mags, weapon: this.weapon, armor: this.armor, gearCamp: this.gearCamp, gearOn: this.gearOn, head: this.head, rep: this.rep,
      loadout: this.loadout, charName: this.charName, skin: this.skin, bornDay: this.bornDay, kills: this.kills, headshots: this.headshots, voxelsBroken: this.voxelsBroken, discovered: this.discovered, campRep: this.campRep, grief: this.grief, wanted: this.wanted, bail: this.bail || {}, bailExtra: this.bailExtra || {}, bailLock: this.bailLock || {}, campKills: this.campKills || {}, crewRep: this.crewRep || 0, radioNotify: this.radioNotify || {}, invPos: this.invPos || {}, dlg: this.dlg, perks: this.perks || {}, pendingKit: this.pendingKit || null,
    };
  }

  fromSave(s) {
    Object.assign(this, s);
    this.bail = s.bail || {};
    this.bailExtra = s.bailExtra || {};
    this.bailLock = s.bailLock || {};
    this.invPos = s.invPos || {};
    if (typeof this.rest !== 'number') this.rest = 100;
    this.alive = true;
    // From before the flashlight was something you carried.
    if (!s.torchItem && this.loadout !== 'survival' && !this.count('flashlight')) this.add('flashlight', 1);
    this.torchItem = true;
    if (s.gearCamp === undefined) {
      this.gearOn = true; this.head = null; this.gearCamp = -1;
      if (this.home >= 0 && this.loadout !== 'drifter') { this.gearCamp = this.home; if (!this.count('colours')) this.add('colours', 1); }
    }
  }
}
