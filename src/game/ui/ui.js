import { drawGrid, portrait } from '../people/connections.js';
import { dressMenu } from './mainmenu.js';
import { askerOf, contactId, meet, placeContacts, remember, strength } from '../people/relationships.js';
// HTML overlay: HUD, menus, inventory, trading, dialogue, maps.
import { WX, WZ, CS, G } from '../../shared/constants.js';
import { ROLES } from '../../shared/layout.js';
import { ITEMS, WEAPON_ORDER, BLOCKS, KITS, CAMP_START, TRUST_LOCK, START_CAMP, startingGear } from '../player/items.js';
import { DIFFICULTY } from '../world/horde.js';
import { standingName, LORE } from '../people/dialogue.js';
import { OP_PAY, CREW_ARMOUR, CREW_GUNS, CREW_GUN_NAMES, crewArmourTier } from '../people/npcs.js';
import { WEAPON_TALK } from '../camps/camplore.js';
import { OUTBREAK_DAYS } from '../camps/campsim.js';
import { opBanner } from './opbanner.js';
import { MODELS as VM_MODELS, LMG_COVER, LMG_BOX } from '../player/viewmodel.js';
import { itemIcon } from './itemicons.js';
import { fillPlaces } from '../map/places.js';
import { settlementLabel } from '../map/maplettering.js';
import { lookOf } from '../people/people.js';
import { TAC } from '../map/tacmap.js';
import { returningToNpc, stepsOf, contractSteps, sideColour, freeHue } from '../quests/queststeps.js';
import { ASK_HELP, NO_NEED, TAKE, DECLINE, BUSY, DONE, STALL } from '../quests/requests.js';

// Co-op: a guest's conversation is worked out here in the host's game, drawn into a copy of the dialogue and trade screens kept off the
// page, and sent to them. While it is, $ finds things in that copy; anything the copy does not have gets a spare element nobody sees.
let uiRoot = null;
export const setUiRoot = (el) => { uiRoot = el; };
const $ = (id) => (uiRoot ? uiRoot.querySelector(`#${id}`) || uiRoot.spare || (uiRoot.spare = document.createElement('div')) : document.getElementById(id));
// Each settlement's name on the map is a pale tint of its own, by camp: B.S.R.C. steel, The Docks sea, Concord leaf, Fort Vigil khaki,
// Providence lilac, Triage rose, Carver Yard clay.
const NAME_TINT = ['#bfd6f1', '#b7e3e2', '#c1e3ba', '#dcddb1', '#d7c7f1', '#f3c1c7', '#f0cdb0'];
const MAP_REGIONS = new Set(['Westpoint', 'Gibson Valley', 'Mt. Page', 'Albion River', 'Trinity Forest', 'Arnhem Fields', 'Weston Tunnel']);
const SHOW_INFECTED_ON_MAP = false;   // the red wash and the dots for the dead, on the big map
const PLAYER_LETTER_MS = 24, PLAYER_PAUSE_MS = 105;
const RADIO_OPS_RANGE = 1400;   // blocks from a settlement's wall its operations channel still reaches
const RADIO_CIV_RANGE = 380;    // and its civilian station
const SHOW_WORLD_MARKERS = false;    // quest markers floating in the 3D view (the compass and the map carry them instead)
const fmt = (n) => Math.round(n).toLocaleString('en-US');
// Text that came from somewhere else (another player's name) goes into the page as text, never as markup.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// A camp with nothing happening at it, as the player reads it.
// A day's patrol that is done has nothing left to point at until tomorrow, and a night shift never has one spot to point at.
// An operation is fought all round the settlement you are standing in: a marker in the middle of it points nowhere useful.
const unpointed = (j) => j.unmarked || j.type === 'defend' || (j.type === 'patrol' && j.status === 'active' && (j.walked || j.waiting));
const opBannerHtml = (name) => `<div class="op-banner" style="background-image:url(${opBanner(name)})"><small>Operation</small><span>${name}</span></div>`;
// The camp line in the top left ("Carver Yard: Quiet"). Hidden for now; set true to bring it back.
const SHOW_CAMP_LINE = false;
// Your health and your ammunition as numbers on the HUD. Off: the bar shows how you are, and the pack has the count of everything in it.
const SHOW_COUNTERS = false;
// How someone is doing, out of 100 whatever they started with.
const healthPc = (hp, max = 100) => `${Math.min(100, Math.ceil(Math.max(0, hp) / (max || 100) * 100))}%`;
const statusWord = (line) => (line === 'Holding' ? 'Quiet' : line);
// Getting back on its feet is not an emergency.
const recovering = (line) => line === 'Rebuilding' || line === 'Resettling';
// The currency's mark. The second character stops it being drawn as a coloured emoji.
const SP = '\u2660\uFE0E';
let clock24 = false;
const clockOf = (t) => {
  const h = Math.floor(t * 24) % 24, m = Math.floor((t * 24 - Math.floor(t * 24)) * 60), mm = String(m).padStart(2, '0');
  return clock24 ? `${String(h).padStart(2, '0')}:${mm}` : `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
};

// The hotbar shows what you are carrying as a white silhouette: pixel rectangles on a 16 by 8 grid, [x, y, w, h].
// Hotbar icons: the weapon's own first-person model, seen from the side and filled in as a silhouette, so the icon is the thing you
// hold and not a drawing of it. Guns and throwables lie muzzle to the right; a hand tool lies along its handle with the head to the right.
// Worked out once per weapon from the model's boxes. Blocks are a swatch of what they are made of.
const BLOCK_COL = { block_wood: '#b08a55', block_conc: '#9a9a94', block_steel: '#7d8a96', block_brick: '#a05a46', block_log: '#7a5a38', block_sandbag: '#b0a074', block_tin: '#9aa0a2', block_stone: '#8a8b92', block_glass: '#7fbcbc' };
// On the hotbar, building is one thing: a plain white block, whatever it is made of.
const WHITE_BLOCK = '<svg viewBox="0 0 32 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M10 2h12v12h-12z"/></svg>';
const ICON_W = 32, ICON_H = 16, iconCache = {};
const silhouette = (id) => {
  const boxes = (VM_MODELS[id] || []).concat(id === 'lmg' ? LMG_COVER.concat(LMG_BOX) : []);
  if (!boxes.length) return '';
  const tool = (ITEMS[id] || {}).type === 'melee';
  // Side on: across the icon is the length of the thing (-z for a gun, up the handle for a tool), down the icon is its height.
  const span = (b) => tool
    ? [b[1] - b[4] / 2, b[1] + b[4] / 2, b[2] - b[5] / 2, b[2] + b[5] / 2]
    : [-(b[2] + b[5] / 2), -(b[2] - b[5] / 2), -(b[1] + b[4] / 2), -(b[1] - b[4] / 2)];
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const b of boxes) { const [a0, a1, c0, c1] = span(b); u0 = Math.min(u0, a0); u1 = Math.max(u1, a1); v0 = Math.min(v0, c0); v1 = Math.max(v1, c1); }
  const s = Math.min((ICON_W - 1) / (u1 - u0), (ICON_H - 1) / (v1 - v0));
  const ou = (ICON_W - (u1 - u0) * s) / 2, ov = (ICON_H - (v1 - v0) * s) / 2;
  const grid = new Uint8Array(ICON_W * ICON_H);
  for (const b of boxes) {
    const [a0, a1, c0, c1] = span(b);
    // Every part shows, however thin: at least a pixel each way.
    let x0 = Math.floor((a0 - u0) * s + ou), x1 = Math.round((a1 - u0) * s + ou), y0 = Math.floor((c0 - v0) * s + ov), y1 = Math.round((c1 - v0) * s + ov);
    if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1;
    for (let y = Math.max(0, y0); y < Math.min(ICON_H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(ICON_W, x1); x++) grid[x + y * ICON_W] = 1;
  }
  // Runs of filled pixels along each row, as one path.
  let d = '';
  for (let y = 0; y < ICON_H; y++) for (let x = 0; x < ICON_W; x++) {
    if (!grid[x + y * ICON_W]) continue;
    let w = 1;
    while (x + w < ICON_W && grid[x + w + y * ICON_W]) w++;
    d += `M${x} ${y}h${w}v1h${-w}z`;
    x += w - 1;
  }
  return d;
};
// Everything that is not held in the hand gets a silhouette drawn for it on the same 32 by 16 grid: blocks of pixels to fill, [x, y, w, h],
// and the holes to cut back out of them (the cross out of a medical kit, the arm holes out of a vest).
const B3 = (xs, f) => xs.flatMap(f);
const ART = {
  ammo_pistol: { fill: B3([10, 15, 20], (x) => [[x, 7, 3, 7], [x, 5, 3, 1], [x + 1, 4, 1, 1]]) },
  ammo_rifle: { fill: B3([10, 15, 20], (x) => [[x, 6, 3, 8], [x + 1, 2, 1, 4]]) },
  ammo_shell: { fill: B3([8, 14, 20], (x) => [[x, 3, 4, 8], [x, 12, 4, 2]]) },
  ammo_rocket: { fill: [[6, 6, 18, 4], [24, 6, 2, 4], [26, 7, 2, 2], [3, 4, 4, 2], [3, 10, 4, 2], [3, 6, 2, 4]] },
  bandage: { fill: [[8, 3, 10, 10], [18, 8, 9, 3]], holes: [[8, 7, 10, 1]] },
  medkit: { fill: [[7, 3, 18, 11], [13, 1, 6, 2]], holes: [[15, 5, 2, 7], [12, 7, 8, 2], [14, 2, 4, 1]] },
  sleeping_pills: { fill: [[12, 5, 8, 10], [11, 1, 10, 3]], holes: [[12, 8, 8, 3]] },
  antibiotic: { fill: [[8, 6, 13, 4], [21, 7, 7, 1], [4, 7, 4, 2], [3, 5, 1, 6]], holes: [[11, 6, 1, 2], [14, 6, 1, 2], [17, 6, 1, 2]] },
  stim: { fill: [[6, 6, 17, 4], [24, 6, 3, 4], [3, 7, 3, 2]], holes: [[12, 7, 6, 2]] },
  beans: { fill: [[10, 2, 12, 13]], holes: [[10, 5, 12, 1], [10, 11, 12, 1]] },
  water: { fill: [[12, 6, 8, 9], [13, 4, 6, 2], [14, 2, 4, 2], [14, 1, 4, 1]], holes: [[12, 9, 8, 2]] },
  whiskey: { fill: [[10, 7, 12, 8], [11, 6, 10, 1], [14, 1, 4, 5]], holes: [[12, 9, 8, 3]] },
  jacket: { fill: [[10, 2, 12, 13], [5, 3, 5, 10], [22, 3, 5, 10]], holes: [[14, 2, 4, 3], [15, 5, 2, 2], [10, 3, 1, 10], [21, 3, 1, 10]] },
  riot: { fill: [[9, 1, 14, 14]], holes: [[9, 1, 3, 5], [20, 1, 3, 5], [13, 1, 6, 3], [9, 9, 14, 1]] },
  helmet: { fill: [[10, 4, 12, 7], [12, 2, 8, 2], [8, 10, 16, 2]], holes: [[12, 11, 8, 1]] },
  cap: { fill: [[11, 4, 10, 6], [13, 3, 6, 1], [21, 8, 7, 2]] },
  colours: { fill: [[9, 2, 14, 12], [6, 3, 3, 6], [23, 3, 3, 6]], holes: [[14, 2, 4, 2], [6, 6, 3, 1], [23, 6, 3, 1]] },
  tactical: { fill: [[9, 1, 14, 14]], holes: [[9, 1, 3, 5], [20, 1, 3, 5], [13, 1, 6, 3], [9, 10, 14, 1], [14, 10, 1, 5], [18, 10, 1, 5]] },
  flashlight: { fill: [[5, 6, 16, 4], [21, 4, 3, 8], [24, 3, 2, 10]], holes: [[11, 6, 3, 1]] },
  bike_keys: { fill: [[3, 4, 9, 8], [12, 7, 15, 2], [20, 9, 2, 3], [24, 9, 2, 2]], holes: [[5, 6, 5, 4]] },
  backpack: { fill: [[9, 3, 14, 12], [13, 1, 6, 2]], holes: [[14, 2, 4, 1], [11, 9, 10, 1]] },
  scrap: { fill: [[5, 9, 9, 5], [9, 5, 7, 4], [17, 8, 10, 5], [20, 5, 5, 3]], holes: [[8, 11, 3, 1], [21, 10, 3, 1]] },
  parts: { fill: [[11, 3, 10, 10], [9, 6, 2, 4], [21, 6, 2, 4], [14, 1, 4, 2], [14, 13, 4, 2]], holes: [[15, 7, 2, 2]] },
  cloth: { fill: [[6, 4, 20, 9], [8, 13, 16, 1]], holes: [[6, 7, 20, 1], [6, 10, 20, 1]] },
  smokes: { fill: [[10, 4, 12, 11], [12, 1, 2, 3], [15, 2, 2, 2], [18, 1, 2, 3]], holes: [[10, 8, 12, 1]] },
  jewelry: { fill: [[11, 5, 10, 9], [14, 2, 4, 3]], holes: [[13, 7, 6, 5]] },
  metrocard: { fill: [[6, 3, 20, 10]], holes: [[6, 5, 20, 2], [20, 9, 4, 2]] },
  papers: { fill: [[10, 1, 12, 14]], holes: [[12, 4, 8, 1], [12, 7, 8, 1], [12, 10, 5, 1], [18, 10, 2, 3]] },
};
const artPath = (id) => {
  const a = ART[id] || (ITEMS[id]?.type === 'papers' ? ART.papers : null);
  if (!a) return '';
  const grid = new Uint8Array(ICON_W * ICON_H);
  const mark = (rects, v) => { for (const [x0, y0, w, h] of rects) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < ICON_W && y < ICON_H) grid[x + y * ICON_W] = v; };
  mark(a.fill, 1); mark(a.holes || [], 0);
  let d = '';
  for (let y = 0; y < ICON_H; y++) for (let x = 0; x < ICON_W; x++) {
    if (!grid[x + y * ICON_W]) continue;
    let w = 1;
    while (x + w < ICON_W && grid[x + w + y * ICON_W]) w++;
    d += `M${x} ${y}h${w}v1h${-w}z`;
    x += w - 1;
  }
  return d;
};
// How much of the bag a thing takes, in squares across and down.
const INV_SIZE = { pistol: [2, 1], revolver: [2, 1], smg: [3, 2], shotgun: [4, 2], rifle: [4, 2], deer: [5, 2], hunting: [5, 2], lmg: [5, 2], rocket: [5, 2],
  crowbar: [3, 1], axe: [3, 2], sledge: [4, 2], dynamite: [2, 1], medkit: [2, 2], antibiotic: [2, 1], stim: [2, 1], ammo_rocket: [2, 1], jacket: [2, 2], riot: [3, 3],
  tactical: [3, 3], backpack: [3, 3], flashlight: [2, 1], bike_keys: [2, 1], metrocard: [2, 1], cloth: [2, 1], scrap: [2, 1], whiskey: [1, 2], water: [1, 2] };
const invSize = (id) => INV_SIZE[id] || [1, 1];
// The bag's tabs, and what goes under each.
const INV_TABS = [['weapons', 'Weapons', ['melee', 'gun', 'throw', 'tool']], ['building', 'Building', ['block']], ['apparel', 'Apparel', ['armor', 'wear', 'pack']], ['aid', 'Aid', ['med', 'food']], ['ammo', 'Ammo', ['ammo']], ['misc', 'Misc', ['papers', 'keys']], ['junk', 'Junk', ['junk']]];
// A voice's own colour on the radio: blues and greens and violets, one per name, the same every time.
const voiceTint = (who) => {
  let hh = 7;
  for (const ch of String(who || '')) hh = (hh * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${150 + (hh % 140)}, ${38 + (hh >> 7) % 22}%, ${64 + (hh >> 12) % 12}%)`;
};
const glyphFor = (id) => {
  const it = ITEMS[id] || {};
  const path = (rects) => rects.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('');
  if (it.type === 'block') {
    const col = BLOCK_COL[id] || '#999';
    // A swatch of the material, with a hint of how it is laid: boards, courses, a bag's seam, ribs, rivets, a pane's glint.
    const lines = { block_wood: [[10, 6, 12, 1], [10, 10, 12, 1]], block_conc: [[10, 7, 12, 1], [15, 2, 1, 5], [18, 8, 1, 6]], block_brick: [[10, 5, 12, 1], [10, 9, 12, 1], [14, 2, 1, 3], [18, 6, 1, 3], [14, 10, 1, 4]],
      block_log: [[10, 5, 12, 1], [10, 10, 12, 1], [12, 3, 2, 1]], block_stone: [[10, 8, 12, 1], [16, 2, 1, 6], [13, 9, 1, 5]], block_sandbag: [[10, 7, 12, 2]], block_tin: [[12, 2, 1, 12], [16, 2, 1, 12], [20, 2, 1, 12]],
      block_glass: [[13, 4, 1, 4], [14, 3, 1, 2]] }[id] || [[11, 3, 1, 1], [20, 3, 1, 1], [11, 12, 1, 1], [20, 12, 1, 1]];
    return `<svg viewBox="0 0 32 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="${col}" d="${path([[10, 2, 12, 12]])}"/><path fill="${id === 'block_glass' ? '#fff' : '#000'}" fill-opacity="${id === 'block_glass' ? '.5' : '.28'}" d="${path(lines)}"/></svg>`;
  }
  if (iconCache[id] === undefined) iconCache[id] = silhouette(id) || artPath(id);
  return `<svg viewBox="0 0 32 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${iconCache[id]}"/></svg>`;
};
// In the bag and on a trader's counter: the thing itself, drawn from its model. (The hotbar keeps the white glyphs: it is part of the HUD.)
const iconFor = (id) => {
  const src = itemIcon(id);
  return src ? `<img class="ico${(ITEMS[id] || {}).type === 'block' ? ' sq' : ''}" src="${src}" alt="" draggable="false">` : glyphFor(id);
};

// Real time spent on a character, the way a person would say it.
function playTime(secs) {
  const m = Math.floor(secs / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : m ? `${m}m` : 'under a minute';
}

function playedAgo(at) {
  const mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

// The two styles of play the settings offer, each a set of display and interface values. Casual is how the game used to start.
export const LOOKS = {
  cinematic: { fov: 95, shake: 1.5, grain: .1, uiScale: .9, uiAlpha: .75, brightness: .85 },
  casual: { fov: 105, shake: 1, grain: .1, uiScale: 1, uiAlpha: 1, brightness: 1 },
};

const CREW_AWAY = 40;   // blocks: further than this, a companion shows greyed out

// A companion on a map: the player's arrow, smaller and green, with a dark edge so it reads over anything.
function companionArrow(x, px, pz, ang, k) {
  x.save();
  x.translate(px, pz);
  x.rotate(ang);
  x.scale(k, k);
  x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath();
  x.lineWidth = 2.5; x.strokeStyle = 'rgba(8,14,8,.85)'; x.stroke();
  x.fillStyle = '#8fd27a'; x.fill();
  x.restore();
}

// How a quest ended, on the page of whoever it was for.
const QUEST_END = { done: 'Completed', failed: 'Failed', left: 'Abandoned' };

export class UI {
  constructor(game) {
    this.g = game;
    this.modal = null;
    this.hudT = 0;
    this.mapT = 0;
    this.prevModal = [];
    this.bannerT = 0;
    this.mapView = { x: WX / 2, z: WZ / 2, zoom: 0 };
    this.zoomTo = null;
    this.markerEls = [];
    this.bind();
    this.floaters = [];
    this.bindSettings();
  }

  bind() {
    const g = this.g;
    // Every button in every menu, however it got there.
    const live = (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      return b && !b.disabled && !b.classList.contains('off') && !b.matches('.chan, [data-notify]') ? b : null;
    };
    // (The radio's dial, its notification switch, and anything sent over it make their own noise: static, not a click.)
    document.addEventListener('click', (e) => { const b = live(e); if (b && !b.matches('[data-order], [data-checkin], [data-music]')) { g.audio.init(); g.audio.simple('ui'); } }, true);
    document.addEventListener('pointerover', (e) => {
      const b = live(e);
      if (b !== this.overButton) { this.overButton = b; if (b) g.audio.simple('uiOver'); }
    });
    document.addEventListener('change', (e) => { if (e.target && e.target.type === 'range') g.audio.simple('uiOver'); }, true);
    const click = (id, fn) => $(id).addEventListener('click', () => { g.audio.init(); fn(); });
    click('m-chars', () => this.openCharacters());
    click('m-continue', () => g.continueGame());
    click('ch-back', () => this.open('menu'));
    click('m-settings', () => { this.fillSettings?.(); this.open('settings'); });
    click('m-controls', () => this.open('controls'));
    click('ng-back', () => this.open('menu'));
    click('m-sandbox', () => this.openSandbox());
    click('ng-continue', () => g.continueGame('sandbox'));
    // Starting over replaces the sandbox there is. That takes a second press.
    click('ng-start', () => {
      const b = $('ng-start');
      if (g.sandboxSave && !g.sandboxSave.empty && !this.replaceArmed) {
        this.replaceArmed = setTimeout(() => { this.replaceArmed = 0; b.textContent = 'Enter the city'; b.classList.remove('really'); }, 3000);
        b.textContent = 'Replace your sandbox?';
        b.classList.add('really');
        return;
      }
      clearTimeout(this.replaceArmed); this.replaceArmed = 0;
      b.textContent = 'Enter the city'; b.classList.remove('really');
      g.slot = 'sandbox';
      g.newGame(this.readDifficulty(), this.campId, this.kitKey);
    });
    click('s-close', () => this.back());
    click('c-close', () => this.back());
    click('p-resume', () => g.resume());
    click('p-save', () => { g.saveGame(); this.toast('Game saved'); });
    click('p-settings', () => { this.fillSettings?.(); this.open('settings'); });
    click('p-controls', () => this.open('controls'));
    click('p-menu', () => g.quitToMenu());
    // Only in the desktop app: a browser tab is closed the browser's own way.
    if (window.desktop) {
      $('m-quit').style.display = '';
      $('p-exit').style.display = '';
      click('m-quit', () => window.desktop.quit());
      click('p-exit', () => g.exitToDesktop());
    }
    click('death-respawn', () => g.respawn());
    click('death-menu', () => g.quitToMenu());
    click('death-restart', () => g.restartSurvival());
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { g.resume(); }));
    const map = $('bigmap');
    let drag = null;
    map.addEventListener('mousedown', (e) => { drag = [e.clientX, e.clientY, this.mapView.x, this.mapView.z]; });
    window.addEventListener('mouseup', () => { drag = null; });
    window.addEventListener('mousemove', (e) => {
      if (!drag || this.modal !== 'map') return;
      const s = this.mapScale();
      this.mapView.x = drag[2] - (e.clientX - drag[0]) / s;
      this.mapView.z = drag[3] - (e.clientY - drag[1]) / s;
      this.mapSoon();
    });
    map.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomTo = Math.max(0, Math.min(this.mapZoomMax(), (this.zoomTo ?? this.mapView.zoom) - Math.sign(e.deltaY) * .35));
      this.mapSoon();
    }, { passive: false });
    // The rail runs the length of the island, north at the top.
    const rail = $('map-rail');
    let sliding = false;
    const slide = (e) => {
      const b = rail.getBoundingClientRect();
      this.mapView.z = (e.clientY - b.top) / b.height * WZ;
      this.drawBigMap();
    };
    rail.addEventListener('mousedown', (e) => { sliding = true; slide(e); });
    window.addEventListener('mousemove', (e) => { if (sliding && this.modal === 'map') slide(e); });
    window.addEventListener('mouseup', () => { sliding = false; });
    rail.addEventListener('wheel', (e) => { e.preventDefault(); this.panMap(Math.sign(e.deltaY)); }, { passive: false });
  }

  panMap(dir) {
    this.mapView.z += dir * $('bigmap').height * .22 / this.mapScale();
    this.mapSoon();
  }

  // --- Screens ---------------------------------------------------------------------------
  open(name, remember = true) {
    if (remember && this.modal && this.modal !== name) this.prevModal.push(this.modal);
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
    this.modal = name;
    if (name === 'menu') this.dressMenu();
    if (name) $(name).classList.add('on');
  }

  back() {
    const prev = this.prevModal.pop();
    if (this.modal === 'settings') this.g.applySettings(true);
    this.open(prev || 'menu', false);
  }

  closeAll() {
    this.hideContractPage();
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
    document.body.classList.remove('talking');
    clearInterval(this.typeTimer);
    clearTimeout(this.typeTimer);
    this.typeTimer = null;
    this.modal = null;
    this.prevModal.length = 0;
  }

  showHUD(on) { $('hud').classList.toggle('on', on); if (!on) { $('hud').classList.remove('hud-off'); $('scope').style.display = 'none'; } else if (this.g.photoMode) $('hud').classList.add('hud-off'); }

  loading(title, pct, sub = '', soft = false, boot = false) {
    if (this.modal !== 'loading') this.open('loading', false);
    $('loading').classList.toggle('boot', boot);
    $('load-title').textContent = title;
    $('load-bar').firstElementChild.style.width = `${Math.round(pct * 100)}%`;
    $('load-sub').textContent = sub;
    $('loading').classList.toggle('soft', soft);
  }

  fatal(msg) {
    this.closeAll();
    $('error').classList.add('on');
    $('error-text').textContent = msg;
  }

  // --- New game -----------------------------------------------------------------------
  // Built on first use: the camps only exist once the city has been laid out.
  buildCamps() {
    const grid = $('camp-grid');
    if (grid.children.length) return;
    const kits = $('kit-grid');
    for (const k of Object.keys(KITS)) {
      if (k === 'survival') continue;   // Survival is what the Characters screen is for
      const b = document.createElement('button');
      b.className = 'kit';
      b.dataset.k = k;
      b.innerHTML = `<b>${KITS[k].name}</b><span>${KITS[k].desc}</span>`;
      b.addEventListener('click', () => { this.g.audio.init(); this.pickKit(k); });
      kits.appendChild(b);
    }
    this.kitKey = 'veteran';
    for (const c of this.g.layout.camps) {
      const b = document.createElement('button');
      b.className = 'camp';
      b.dataset.id = c.id;
      b.innerHTML = `${c.name}<small>${CAMP_START[c.key].tier}</small>`;
      b.addEventListener('click', () => { this.g.audio.init(); this.pickCamp(c.id); });
      grid.appendChild(b);
    }
    this.pickCamp(0);
    // The new settlements, on trial. It is another map, built when the game starts, so choosing it starts the game again with it in (or out).
    const on = new URLSearchParams(location.search).get('providence') !== 'old';
    $('prov-blurb').innerHTML = on ? 'The game starts with all seven settlements rebuilt. <b>This test keeps its own characters and sandbox</b>; the ones from before are where you left them, under Current.'
      : 'The game as it was, with the characters and sandbox from before the test. <b>New</b> reloads it with all seven settlements rebuilt, and the test\'s own.';
    for (const b of $('prov-grid').children) {
      const mine = (b.dataset.prov === 'new') === on;
      b.classList.toggle('sel', mine);
      b.addEventListener('click', () => {
        if (mine) return;
        const u = new URL(location.href);
        if (b.dataset.prov === 'old') u.searchParams.set('providence', 'old'); else u.searchParams.delete('providence');
        location.href = u.href;
      });
    }
  }

  pickCamp(id) {
    this.campId = id;
    document.querySelectorAll('#camp-grid .camp').forEach((b) => b.classList.toggle('sel', +b.dataset.id === id));
    this.describeStart();
  }

  pickKit(k) {
    this.kitKey = k;
    this.describeStart();
  }

  describeStart() {
    document.querySelectorAll('.kit').forEach((b) => b.classList.toggle('sel', b.dataset.k === this.kitKey));
    const survival = this.kitKey === 'survival';
    $('camp-grid').style.display = survival ? 'none' : '';
    $('camp-label').style.display = survival ? 'none' : '';
    if (survival) {
      const home = this.g.layout.camps.find((k) => k.key === START_CAMP);
      $('camp-blurb').innerHTML = `${home.name} takes you in and gives you its basic gear.<br><b>You only get one life.</b> When you die the save is gone and you carry on as someone new, in another of the poorer settlements, with nothing.`;
      return;
    }
    const c = this.g.layout.camps[this.campId];
    const gear = startingGear(this.kitKey, c.key);
    const list = gear.items.filter(([id]) => !ITEMS[id] || ITEMS[id].type !== 'ammo').slice(0, 7).map(([id]) => ITEMS[id].name).join(', ');
    $('camp-blurb').innerHTML = `${c.blurb}<br><b>You start with:</b> ${list}. ${gear.scrip} spades.${gear.standing ? ' You are known here.' : ''}`;
  }

  readDifficulty() { return { ...DIFFICULTY.hard }; }

  // --- Settings ---------------------------------------------------------------------------
  bindSettings() {
    const g = this.g, s = g.settings;
    // Pages: one subject at a time, and the last one you looked at is where it opens next.
    const tabs = [...document.querySelectorAll('#settings .s-tab')], pages = [...document.querySelectorAll('#settings .s-page')];
    const hint = $('s-hint');
    const show = (key) => {
      for (const t of tabs) t.classList.toggle('on', t.dataset.page === key);
      for (const p of pages) p.classList.toggle('on', p.dataset.page === key);
      hint.textContent = '';
      this.settingsPage = key;
    };
    for (const t of tabs) t.addEventListener('click', () => show(t.dataset.page));
    // What the setting under the pointer does, at the foot of the panel.
    for (const r of document.querySelectorAll('#settings .row[data-hint]')) {
      const say = () => { hint.textContent = r.dataset.hint; };
      r.addEventListener('mouseenter', say);
      r.addEventListener('focusin', say);
    }

    const pct = (v) => `${Math.round(v * 100)}%`;
    const shows = {
      view: (v) => `${v}`, scale: pct, cap: (v) => fmt(v), fov: (v) => `${v}`, vmFov: (v) => `${v}`, sens: (v) => v.toFixed(2), volume: pct, music: pct,
      grain: (v) => (v > 0 ? pct(v) : 'Off'), uiScale: pct, uiAlpha: pct, brightness: pct, vibrance: pct, gradeAmt: pct, sway: (v) => (v > 0 ? pct(v) : 'Off'), bob: (v) => (v > 0 ? pct(v) : 'Off'), shake: (v) => (v > 0 ? pct(v) : 'Off'),
      adsSens: (v) => `×${v.toFixed(2)}`,
    };
    // After any change: what has to happen beyond storing the value.
    const after = {
      minimap: () => $('hud').classList.toggle('no-map', !s.minimap),
      chatterNoHud: () => $('hud').classList.toggle('keep-chatter', !!s.chatterNoHud),
      uiScale: () => document.documentElement.style.setProperty('--ui-scale', s.uiScale),
      uiAlpha: () => document.documentElement.style.setProperty('--ui-alpha', s.uiAlpha ?? 1),
      drips: () => { if (!s.drips) g.drips.clear(); },
      vibrance: () => g.applyLight(), brightness: () => g.applyLight(), gradeAmt: () => g.applyLight(),
      view: () => g.applySettings(false), scale: () => g.applySettings(false), motion: () => g.applySettings(false), dof: () => g.applySettings(false),
    };
    // Every range and checkbox carries the name of its setting; they all work the same way.
    const controls = [...document.querySelectorAll('#settings [data-k]')];
    for (const el of controls) {
      const k = el.dataset.k, out = $(`${el.id}-o`);
      if (el.type === 'checkbox') {
        el.addEventListener('change', () => { s[k] = el.checked; g.saveSettings(); after[k]?.(); });
      } else {
        el.addEventListener('input', () => { s[k] = +el.value; if (out) out.textContent = (shows[k] || String)(s[k]); g.saveSettings(); after[k]?.(); });
      }
    }
    const q = $('s-quality');
    q.addEventListener('change', () => { g.setQualityPreset(q.value); fill(); });
    // The style: a handful of values set together. Shown as Custom once any of them is moved off it.
    const look = $('s-look');
    look.addEventListener('change', () => {
      const L = LOOKS[look.value];
      if (!L) return;
      Object.assign(s, L);
      g.saveSettings();
      fill();
    });
    const lookOf = () => Object.keys(LOOKS).find((k) => Object.entries(LOOKS[k]).every(([key, v]) => Math.abs((s[key] ?? 0) - v) < 1e-6)) || 'custom';
    for (const el of document.querySelectorAll('#settings [data-k]')) el.addEventListener('input', () => { look.value = lookOf(); });
    $('s-fps').addEventListener('change', (e) => { s.fpsCap = +e.target.value; g.saveSettings(); });
    // V-sync belongs to the desktop app's window: a browser always holds the game to the screen's refresh rate.
    if (window.desktop && window.desktop.config) {
      $('s-vsync-row').style.display = '';
      window.desktop.config().then((c) => { $('s-vsync').value = c && c.uncapped === true ? 'off' : 'on'; }).catch(() => {});
      $('s-vsync').addEventListener('change', (e) => { window.desktop.setVsync(e.target.value === 'on'); this.toast('Restart the game for this to take effect.'); });
    }
    $('s-clock').addEventListener('change', (e) => { clock24 = s.clock24 = e.target.value === '24'; g.saveSettings(); });
    $('s-grade').addEventListener('change', (e) => { s.grade = +e.target.value; g.applyLight(); g.saveSettings(); });
    // Puts every control in step with the settings, for opening the panel and after a reset or a preset.
    const fill = () => {
      for (const el of controls) {
        const k = el.dataset.k, out = $(`${el.id}-o`);
        if (el.type === 'checkbox') el.checked = !!s[k];
        else { el.value = s[k]; if (out) out.textContent = (shows[k] || String)(s[k]); }
      }
      q.value = s.quality;
      look.value = lookOf();
      $('s-fps').value = String(s.fpsCap);
      clock24 = !!s.clock24;
      $('s-clock').value = clock24 ? '24' : '12';
      $('s-grade').value = String(s.grade | 0);
      for (const k in after) if (k === 'minimap' || k === 'uiScale' || k === 'uiAlpha' || k === 'chatterNoHud') after[k]();
    };
    this.fillSettings = fill;
    fill();

    // Both resets take a second press, and the first press wears off, the same as deleting a character.
    const twice = (id, label, act) => {
      let armed = 0;
      $(id).addEventListener('click', async () => {
        const b = $(id);
        if (!armed) {
          b.textContent = 'Really?';
          b.classList.add('really');
          armed = setTimeout(() => { armed = 0; b.textContent = label; b.classList.remove('really'); }, 3000);
          return;
        }
        clearTimeout(armed); armed = 0;
        b.textContent = label; b.classList.remove('really');
        await act();
      });
    };
    twice('s-reset-settings', 'Reset settings', () => {
      // In place, so everything already holding the settings sees the new values.
      const d = g.defaultSettings();
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, d);
      fill();
      if (g.drips && !s.drips) g.drips.clear();
      g.saveSettings();
      g.applySettings(true);
      this.toast('Settings are back to their defaults.');
    });
    twice('s-reset-saves', 'Delete all saves', async () => {
      if (!(await g.deleteAllSaves())) { this.toast('Quit to the title screen first to delete your saves.', 'bad'); return; }
      this.toast('Every save has been deleted.');
    });
  }

  // The title screen as it is set to be laid out (mainmenu.js).
  dressMenu() { dressMenu($('menu'), this.g.settings); }

  setContinue(who) {
    const b = $('m-continue');
    b.disabled = !who;
    b.textContent = 'Continue';
    if (who) { const name = document.createElement('small'); name.textContent = who.name; b.appendChild(name); }
  }

  async openSandbox() {
    this.buildCamps();
    await this.g.refreshContinue();
    const s = this.g.sandboxSave, b = $('ng-continue');
    b.style.display = s && !s.empty && !s.dead ? '' : 'none';
    if (s && !s.empty) b.textContent = `Continue sandbox (${s.name}, day ${s.day})`;
    this.open('newgame', false);
  }

  async openCharacters() {
    const list = $('char-list'), slots = await this.g.slotInfo();
    list.textContent = '';
    for (const s of slots) if (s.n !== 'sandbox') list.appendChild(this.characterCard(s));
    this.open('characters', false);
  }

  characterCard(s) {
    const g = this.g, card = document.createElement('div'), text = document.createElement('div'), acts = document.createElement('div');
    card.className = 'char';
    acts.className = 'char-acts';
    const line = (tag, words) => { const e = document.createElement(tag); e.textContent = words; text.appendChild(e); };
    const button = (words, primary, fn) => {
      const b = document.createElement('button');
      b.className = primary ? 'btn primary' : 'btn';
      b.textContent = words;
      b.addEventListener('click', () => { g.audio.init(); fn(b); });
      acts.appendChild(b);
    };
    if (s.empty) {
      card.classList.add('empty');
      line('b', 'Empty');
      // Every character is a survivor: straight into a bed in Carver Yard.
      button('New character', true, () => { g.slot = s.n; g.newGame(this.readDifficulty(), 0, 'survival'); });
    } else {
      const kills = `${s.kills.toLocaleString('en-US')} infected down`;
      if (s.dead) {
        card.classList.add('dead');
        line('b', `${s.name} is dead`);
        line('small', `${s.lived === 1 ? 'One day' : `${s.lived} days`} in the city, ${kills}.`);
      } else {
        line('b', s.name);
        line('small', `${(KITS[s.kit] || { name: 'Unknown' }).name}, day ${s.day}, ${kills}, ${s.scrip.toLocaleString('en-US')} \u2660`);
        button('Play', true, () => g.continueGame(s.n));
      }
      if (s.playSecs) line('small', `Played for ${playTime(s.playSecs)}`);
      if (s.savedAt) line('small', `Last played ${playedAgo(s.savedAt)}`);
      // Deleting takes a second press, and the first press wears off.
      let armed = 0;
      button('Delete', false, async (b) => {
        // The dead go without asking. Anyone still alive gets a second press.
        if (!armed && !s.dead) {
          b.textContent = 'Really?';
          b.classList.add('really');
          armed = setTimeout(() => { armed = 0; b.textContent = 'Delete'; b.classList.remove('really'); }, 3000);
          return;
        }
        clearTimeout(armed);
        await g.deleteSlot(s.n);
        this.openCharacters();
      });
    }
    card.prepend(text);
    card.appendChild(acts);
    return card;
  }

  // --- HUD ------------------------------------------------------------------------------------
  toast(text, kind = '', secs = 3.8) {
    const box = $('toasts');
    const d = document.createElement('div');
    d.textContent = text;
    if (kind) d.className = kind;
    if (secs !== 3.8) { d.style.animationDuration = `${secs}s`; d.style.maxWidth = '420px'; }
    box.appendChild(d);
    while (box.children.length > 7) box.removeChild(box.firstChild);
    setTimeout(() => d.remove(), secs * 1000);
  }

  clockText(t) { return clockOf(((t % 1) + 1) % 1); }

  banner(title, text) {
    const b = $('banner');
    const heading = b.children[0];
    const camp = this.g.layout?.camps.find(c => c.name === title);
    const tile = camp && settlementLabel(camp, getComputedStyle(heading).color, 34, false);
    if (tile) {
      tile.setAttribute('aria-label', title);
      heading.replaceChildren(tile);
    } else heading.textContent = title;
    b.children[1].textContent = text || '';
    b.style.opacity = 1;
    this.bannerOn = true;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      b.style.opacity = 0;
      this.bannerOn = false;
      const next = this.bannerQ && this.bannerQ.shift();
      if (next) this.bannerTimer = setTimeout(() => this.banner(next[0], next[1]), 700);
    }, 4200);
  }

  // After whatever is up there now has had its turn.
  bannerNext(title, text) {
    if (this.bannerOn) (this.bannerQ || (this.bannerQ = [])).push([title, text]);
    else this.banner(title, text);
  }

  sleepVeil(on) { $('sleep-veil').classList.toggle('on', on); }

  // During an operation: how big it is, and what that means for the gates. It sits over the breach notice.
  updateMagBar() {
    const g = this.g, sim = g.campSim, P = g.player, el = $('mag-bar');
    let c = null, bd = 1e9;
    for (const k of g.layout.camps) {
      const s = sim.state[k.id];
      // A settlement that has fallen has no magnitude to report, whatever is left on its books.
      if (!s.op || s.status !== 'holding') continue;
      const d = Math.hypot(k.cx - P.x, k.cz - P.z);
      if (d < 420 && d < bd) { bd = d; c = k; }
    }
    let text = '', cls = '';
    if (c) {
      const s = sim.state[c.id], mag = Math.round(s.op.mag || 1);
      if (s.evac) { text = 'Evacuation<i class="sep"></i>All gates are open'; cls = 'evac'; }
      else if (s.locked) { text = `Magnitude ${mag}<i class="sep"></i>Gates are locked`; cls = 'locked'; }
      else if (s.lockAt != null) { text = `Magnitude ${mag}<i class="sep"></i>Gates lock in ${Math.max(0, Math.ceil(s.lockAt - g.time))}s`; cls = 'warn'; }
      else text = `Magnitude ${mag}`;
    }
    if (text !== this.magText || cls !== this.magCls) {
      this.magText = text; this.magCls = cls;
      el.innerHTML = text;
      el.style.display = text ? 'block' : 'none';
      el.className = cls;
    }
  }

  // The count after a battle. Stays up long enough to read, and one at a time if several land together.
  battleReport(r) {
    if (!r.opEnd) this.g.campSim.logNews({ kind: 'report', campId: r.campId, at: r.clock, title: r.title, camp: r.camp, sub: r.sub, rows: r.rows, note: r.note, fell: r.fell, win: r.win });
    (this.reportQ || (this.reportQ = [])).push(r);
    if (!this.reportOn) this.nextReport();
  }

  nextReport() {
    const box = $('battle-report'), r = this.reportQ.shift();
    if (!r) { this.reportOn = false; box.style.opacity = 0; return; }
    this.reportOn = true;
    box.classList.toggle('win', !!r.win);
    box.innerHTML = '';
    const h = document.createElement('b');
    h.textContent = r.title;
    h.className = r.fell ? 'fell' : '';
    box.appendChild(h);
    const where = document.createElement('small');
    where.textContent = r.camp || '';
    box.appendChild(where);
    // A third line, for a report that has one. The gap under the heading goes under whichever comes last.
    if (r.sub) {
      where.style.marginBottom = '0';
      const sub = document.createElement('small');
      sub.textContent = r.sub;
      box.appendChild(sub);
    }
    if (r.rows.length) {
      const table = document.createElement('div');
      table.className = 'rows';
      for (const [k, v] of r.rows) {
        const a = document.createElement('span'), b = document.createElement('span');
        a.textContent = k; b.textContent = v;
        table.appendChild(a); table.appendChild(b);
      }
      box.appendChild(table);
    } else where.style.marginBottom = '0';
    if (r.note) {
      const p = document.createElement('p');
      p.textContent = r.note;
      box.appendChild(p);
    }
    box.style.opacity = 1;
    this.g.audio.simple('beep');
    clearTimeout(this.reportTimer);
    this.reportTimer = setTimeout(() => {
      box.style.opacity = 0;
      this.reportTimer = setTimeout(() => this.nextReport(), 700);
    }, 13000);
  }

  // Under the compass, for a few seconds: a gate shut in a hurry, and when it opens again.
  // A gate locking stays up until it unlocks (owner is the gate it is about); anything else fades after a few seconds.
  gateNote(text, open = false, owner = null) {
    const el = $('gate-note');
    el.textContent = text;
    el.className = open ? 'on open' : 'on';
    clearTimeout(this.gateNoteT);
    this.gateNoteOwner = owner;
    if (!owner) this.gateNoteT = setTimeout(() => { el.className = ''; }, open ? 3500 : 6000);
  }

  clearGateNote(owner) {
    if (this.gateNoteOwner !== owner) return;
    this.gateNoteOwner = null;
    $('gate-note').className = '';
  }

  hitMarker(heavy = false) {
    if (!this.g.settings.hitmarker) return;
    const h = $('hitmark');
    h.getAnimations().forEach((a) => a.cancel());
    // A blow that lands with a club or a blade gets a bigger, longer mark than a bullet: there is no other way to tell it from a miss.
    if (heavy) h.animate([{ opacity: 1, transform: 'scale(1.6)' }, { opacity: 0, transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    else h.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 140, easing: 'ease-out' });
  }

  damageIndicator(dx, dz, yaw) {
    const a = Math.atan2(dx, -dz) - yaw;
    const box = $('dmg');
    const i = document.createElement('i');
    i.style.transform = `rotate(${a}rad)`;
    box.appendChild(i);
    setTimeout(() => i.remove(), 900);
  }

  isWater(p) { const L = this.g.layout; return L.ground[p.z * WX + p.x] === G.WATER || L.terr[p.z * WX + p.x] < -2; }

  // The map keeps its own colours at every hour and in all weathers. After dark it comes down a little, the way a GPS screen does, so
  // that it does not glare in the corner.
  mapGrade() {
    const night = Math.min(1, this.g.renderer.sky.night || 0), v = 255 * (1 - night * .26), col = `rgb(${Math.round(v)},${Math.round(v * .995)},${Math.round(v * .98)})`;
    if (col === this.gradeCol) return;
    this.gradeCol = col;
    $('mm-grade').style.background = col;
    $('bm-grade').style.background = col;
  }

  updateHUD(dt) {
    this.mapGrade();
    {
      const P = this.g.player, k = P.shotFx || 0;
      if (k > 0) P.shotFx = Math.max(0, k - dt * 1);
      const o = Math.min(1, k * 1.15).toFixed(2);
      if (o !== this.shotFxO) { this.shotFxO = o; $('shot-fx').style.opacity = o; }
    }
    const g = this.g, P = g.player;
    const it = P.weapon ? ITEMS[P.weapon] : null;
    const scoped = it && it.scope && P.ads > .85;
    $('scope').style.display = scoped ? 'block' : 'none';
    // Third person always has one, aiming or not: without the gun's sights to look down, it is the only way to know where a shot goes.
    $('crosshair').style.display = (g.tpDist || 0) > .3 ? 'block' : (g.settings.crosshair === false || (P.ads > .6 && it?.type === 'gun')) ? 'none' : 'block';
    $('weapon-box').style.opacity = scoped ? 0 : '';

    const pr = $('prompt');
    if (!this.g.locked && !this.modal && P.alive) { pr.style.display = 'block'; pr.textContent = 'Click to play'; }
    else if (P.interact && P.alive) { pr.style.display = 'block'; if (P.interact.noKey) pr.textContent = P.interact.label; else pr.innerHTML = `<span class="kbd">E</span> ${P.interact.label}`; }
    else pr.style.display = 'none';

    this.updateMagBar();
    this.updateMarkers();
    this.updateFloaters(dt);
    this.updateNpcMarks(dt);
    this.updatePlayerDots();

    // These turn with the player, so they get every frame. Everything else on the HUD can wait.
    this.drawCompass();
    if (g.settings.minimap) this.drawMinimap();

    this.hudT -= dt;
    if (this.hudT > 0) return;
    this.hudT = .1;
    $('hp-num').textContent = SHOW_COUNTERS ? Math.max(0, Math.ceil(P.health)) : '';
    this.updateCrew();
    if (this.modal === 'map') {
      const pins = g.jobs.active.filter(returningToNpc).map(j => [j.id, Math.round(j.x), Math.round(j.z)]).join('|');
      if (pins !== this.returnPins) { this.returnPins = pins; this.mapSoon(); }
    }
    $('bar-hp').firstElementChild.style.width = `${Math.max(0, P.health)}%`;
    $('bar-hp').classList.toggle('low', P.health < 30);
    $('bar-st').firstElementChild.style.width = `${P.stamina}%`;
    const eats = P.loadout === 'survival';
    $('bar-food').style.display = eats ? 'block' : 'none';
    if (eats) {
      $('bar-food').firstElementChild.style.width = `${P.hunger}%`;
      $('bar-food').classList.toggle('low', P.hunger <= 25);
    }
    $('bar-inf').style.display = P.infection > 0 ? 'block' : 'none';
    $('bar-inf').firstElementChild.style.width = `${P.infection}%`;
    const over = P.carryWeight() > P.carryCap();
    // The armour and status line under your health is off for now: the corner up top says what matters.
    if (false) $('armor-tag').textContent = [P.armor ? ITEMS[P.armor].name : '', P.infection > 0 ? `Infected ${Math.round(P.infection)}%` : '', over ? 'Overloaded' : '', P.stim > 0 ? 'Adrenaline' : '', eats && P.hunger <= 0 ? 'Starving' : eats && P.hunger <= 25 ? 'Hungry' : '', eats && P.rest <= 0 ? 'Exhausted' : eats && P.rest <= 35 ? 'Tired' : ''].filter(Boolean).join(' / ');
    // On a motorbike, the corner where the ammunition goes shows the tank instead: there is nothing to shoot with both hands on the bars.
    const riding = g.bikes && g.bikes.ride;
    if (riding) {
      const pc = Math.round(riding.fuel * 100), low = riding.fuel <= .1;
      $('wname').textContent = riding.fuel <= 0 ? 'Out of petrol' : low ? 'Petrol low' : 'Petrol';
      $('ammo').innerHTML = `<span style="color:${low ? 'var(--red)' : 'inherit'}">${pc}<small>%</small></span>`;
    } else if (it) {
      $('wname').textContent = it.name;
      if (!SHOW_COUNTERS) $('ammo').innerHTML = '';
      else if (it.type === 'gun') {
        $('ammo').innerHTML = `${P.reloadT > 0 && !(it.perShell || it.cylinder) ? '<small>reloading</small>' : P.mags[P.weapon] ?? 0} <small>/ ${P.count(it.ammo)}</small>`;
      } else if (it.type === 'block' && P.freeBuild()) {
        $('ammo').innerHTML = '&infin;';
      } else if (it.type === 'throw' || it.type === 'block') {
        $('ammo').innerHTML = `${P.count(P.weapon)}`;
      } else $('ammo').innerHTML = '';
    } else { $('wname').textContent = ''; $('ammo').innerHTML = ''; }
    // With the building out, a mouse under the name says what right-click does.
    {
      const hint = $('rmb-hint'), on = !riding && !!it && it.type === 'block';
      if (hint.classList.contains('on') !== on) hint.classList.toggle('on', on);
    }
    const list = P.weapons();
    const hb = $('hotbar');
    const key = list.join() + P.weapon;
    if (hb.dataset.key !== key) {
      hb.dataset.key = key;
      hb.innerHTML = list.map((id, k) => `<div class="${id === P.weapon ? 'on' : ''}" title="${ITEMS[id].type === 'block' ? 'Building' : ITEMS[id].name}"><i>${k < 9 ? k + 1 : ''}</i>${ITEMS[id].type === 'block' ? WHITE_BLOCK : glyphFor(id)}</div>`).join('');
    }
    const loc = g.layout.describe(P.x, P.z);
    // Below the minimap, switch from district text to the settlement's lettering at the wall.
    const inWall = loc.cross === 'Inside the wall' || g.horde.inCamp(P.x, P.z, 0);
    const campHere = inWall ? g.horde.inCamp(P.x, P.z, 2) : null;
    const locEl = $('loc');
    const locationKey = campHere ? `camp:${campHere.key}:${campHere.name}` : loc.district;
    if (locEl.dataset.v !== locationKey) {
      locEl.dataset.v = locationKey;
      if (campHere) {
        const label = document.createElement('span');
        label.className = 'settlement';
        locEl.replaceChildren(label);
        const tile = settlementLabel(campHere, getComputedStyle(label).color);
        if (tile) {
          tile.setAttribute('aria-label', campHere.name);
          label.append(tile);
        } else label.textContent = campHere.name;
      } else locEl.textContent = loc.district;
    }
    // No day counter, unless an operation is on. Then it is that operation's count.
    let status = `<div><b class="spades">${SP} ${fmt(P.scrip)}</b></div><div><b>${clockOf(g.tod)}</b></div>`;
    // The faction you are standing in, or the one you belong to. Anyone who lives there knows when an operation is on, whether or not they are in it.
    const here = g.horde.inCamp(P.x, P.z, 0), sim = g.campSim;
    if (here) sim.lastCamp = here.id;
    const fid = here ? here.id : sim.lastCamp >= 0 ? sim.lastCamp : P.home, faction = fid >= 0 ? g.layout.camps[fid] : null;
    // The camp's name and how it is doing used to sit here. It is off for now (SHOW_CAMP_LINE); the camp is still worked out, since
    // the operation box and the rest of the HUD go by it.
    if (faction && SHOW_CAMP_LINE) {
      const line = sim.statusLine(faction.id);
      status += `<div class="faction"><b>${faction.name}:</b><span${line === 'Holding' ? '' : recovering(line) ? ' class="calm"' : ' class="bad"'}>${statusWord(line)}</span></div>`;
    }
    // Starving or out on your feet: up here in the corner where it cannot be missed, with what it is doing to you, until it is dealt with.
    const need = P.needs();
    if (need.starving) status += `<div class="need"><b>Starving</b></div>`;
    else if (need.hungry) status += `<div class="need"><b>Hungry</b></div>`;
    if (need.exhausted) status += `<div class="need"><b>Exhausted</b></div>`;
    else if (need.tired) status += `<div class="need"><b>Tired</b></div>`;
    // (Petrol shows where the ammunition count goes while riding, not up here.)
    if (P.carryWeight() > P.carryCap()) status += `<div class="need"><b>Overweight</b><span>${P.carryWeight().toFixed(1)} / ${P.carryCap()} kg</span></div>`;
    this.hudCamp = faction;
    if ($('status').dataset.v !== status) { $('status').dataset.v = status; $('status').innerHTML = status; }
    this.renderTracker();
    this.hudFade(P, it, riding, need, status);
  }

  // The HUD keeps out of the way. Each part of it comes up when what it shows changes, and sinks back a few seconds later; anything you
  // need to act on (hurt, out of breath, hungry, low on rounds, low on petrol) keeps it up until it is dealt with.
  wakeHud(part, secs = 4) { const w = this.hudWakeT || (this.hudWakeT = {}); w[part] = Math.max(w[part] || 0, secs); }

  hudFade(P, it, riding, need, status) {
    const w = this.hudWakeT || (this.hudWakeT = {}), sig = this.hudSig || (this.hudSig = {});
    const mag = it && it.type === 'gun' ? P.mags[P.weapon] ?? 0 : -1;
    const parts = {
      vitals: { sig: `${Math.ceil(P.health)}|${P.infection > 0 ? Math.round(P.infection) : 0}|${this.crewKey || ''}`, secs: 4,
        hold: P.health < 55 || P.stamina < 97 || P.infection > 0 || (P.loadout === 'survival' && P.hunger <= 25) },
      'weapon-box': { sig: `${P.weapon}|${$('ammo').innerHTML}|${$('wname').textContent}`, secs: 3,
        hold: P.reloadT > 0 || (riding && riding.fuel <= .1) || (SHOW_COUNTERS && mag >= 0 && mag <= Math.max(1, Math.ceil((it.mag || 1) * .25))) },
      status: { sig: status.replace(/<div><b>[^<]*(AM|PM)<\/b><\/div>/, ''), secs: 5, hold: !!(need.starving || need.hungry || need.exhausted || need.tired) || P.carryWeight() > P.carryCap() },
    };
    for (const id in parts) {
      const p = parts[id];
      if (sig[id] !== p.sig) { w[id] = Math.max(w[id] || 0, p.secs); sig[id] = p.sig; }
      w[id] = Math.max(0, (w[id] || 0) - .1);
      const idle = !p.hold && w[id] <= 0, el = $(id);
      if (el.classList.contains('idle') !== idle) el.classList.toggle('idle', idle);
    }
  }

  // An operation at your camp is on the list whether you signed for anything or not. It is the news of it, the bonus for helping, and the word that
  // there is a contract going. Once you have signed, the contract's own box takes over. This one cannot be abandoned: it is not something you took on.
  operationQuest() {
    const g = this.g, c = this.hudCamp, sim = g.campSim;
    if (!c) return '';
    const s = sim.state[c.id], j = g.jobs.opJob(c.id);
    if (j && j.plan === 'vanguard') return '';
    const grid = (list, cls) => `<div class="rows ${cls}">${list.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div>`;
    if (s.op) {
      const lost = s.evac || s.collapseT > 0, kills = j ? j.kills || 0 : 0, pay = j ? g.jobs.opPay(j) : 0;
      const main = [['Day', sim.opDayHtml(s.op).replace('Day ', '')], ['Bonus', `${SP} ${OP_PAY.commission} a kill`], ['Your kills', fmt(kills)], ['Pay if it holds', `${SP} ${fmt(pay)}`]];
      const foot = lost ? 'The settlement is being lost.' : j && j.void ? 'Your contract was ended. The bonus still pays.' : `Contract at the Town Hall: ${SP} ${OP_PAY.vanguard} a kill`;
      return `<div class="trk op${lost ? ' lost' : ''}">${opBannerHtml(s.op.name)}${grid(main, 'main')}${grid(sim.opBrief(c), 'more')}<div class="bonus">${foot}</div>${this.contractExtras(c.id, false)}</div>`;
    }
    if (s.opNext) {
      const main = [['Starts in', `About ${sim.opNoticeHours(s)}h`], ['Expected', `${s.opNext.predict || '?'} day${s.opNext.predict === 1 ? '' : 's'}`], ['Bonus', `${SP} ${OP_PAY.commission} a kill`]];
      return `<div class="trk op">${opBannerHtml(s.opNext.name)}${grid(main, 'main')}<div class="bonus">Contract at the Town Hall: ${SP} ${OP_PAY.vanguard} a kill</div></div>`;
    }
    if (s.opFailed && sim.now() < s.opFailed.until) return `<div class="trk op lost">${opBannerHtml(s.opFailed.name)}${grid([['Status', 'Failed']], 'main')}</div>`;
    return '';
  }

  // Right, under the minimap: what you have taken on. An operation contract also gets the command post's picture of how it is going.
  renderTracker() {
    const g = this.g, box = $('tracker');
    let html = this.operationQuest();
    for (const j of g.jobs.active) {
      if (j.plan === 'commission') continue;
      const camp = g.layout.camps[j.campId], op = j.type === 'defend' ? g.campSim.state[j.campId].op : null;
      if (j.type === 'defend' && j.plan === 'vanguard') {
        // What you have to do comes first, on its own. Everything else is a glance further down.
        const rows = [], more = [];
        if (op && !j.pending) {
          const end = op.start + j.day + 1;
          const met = j.dayMet || j.dayKills >= g.jobs.quotaDue(j, op, end);
          rows.push(['Day', g.campSim.opDayHtml(op).replace('Day ', '')], ['Quota', met ? `<i class="met">\u2713 Met</i> ${fmt(j.dayKills)} / ${fmt(g.jobs.quotaDue(j, op, end))}` : `${fmt(j.dayKills)} / ${fmt(g.jobs.quotaDue(j, op, end))}`], ['Time left', `${Math.max(0, Math.ceil((end - g.campSim.now()) * 24))}h`]);
          if (met) j.metShown = true;
          const payNow = g.jobs.opPay(j), payFull = g.jobs.opFullPay(j);
          if (j.misses) more.push(['Missed quotas', `<em>${j.misses} of ${OP_PAY.strikes}</em>`]);
          more.push(['Pay if it holds', payNow < payFull ? `<em>${SP} ${fmt(payNow)}, docked</em>` : `${SP} ${fmt(payNow)}`]);
          if (payNow < payFull) more.push(['Before docking', `${SP} ${fmt(payFull)}`]);
          more.push(...g.campSim.opBrief(camp));
        } else {
          const next = g.campSim.state[j.campId].opNext;
          rows.push(['Starts in', next ? `About ${g.campSim.opNoticeHours(g.campSim.state[j.campId])}h` : 'Soon'], ['Daily quota', fmt(j.quota)]);
        }
        const grid = (list, cls) => (list.length ? `<div class="rows ${cls}">${list.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div>` : '');
        const elsewhere = g.horde.inCamp(g.player.x, g.player.z, 0) !== camp && g.player.home !== camp.id;
        const lostNow = g.campSim.state[j.campId].evac || g.campSim.state[j.campId].collapseT > 0;
        const metNow = op && !j.pending && (j.dayMet || j.dayKills >= g.jobs.quotaDue(j, op, op.start + j.day + 1));
        html += `<div class="trk op${lostNow ? ' lost' : ''}${metNow ? ' met' : ''}">${opBannerHtml(j.op || j.title.replace('Operation ', ''))}${elsewhere ? `<small>${camp.name}</small>` : ''}${grid(rows, 'main')}${grid(more, 'more')}${this.cutLine(j)}${this.contractExtras(j.campId, j.plan === 'vanguard')}</div>`;
      } else if (j.type === 'patrol' || j.type === 'night') {
        const arrive = this.arrival(j);
        if (arrive !== null) html += this.contractBox(j, arrive);
      } else if (stepsOf(j)) {
        const arrive = this.arrival(j);
        if (arrive !== null) html += this.questBox(j, arrive);
      }
      else html += `<div class="trk${j.status === 'done' ? ' done' : ''}${j.fullPay > j.reward ? ' docked' : ''}"><b>${j.title}</b><span>${this.jobLine(j)}</span>${this.cutLine(j)}</div>`;
    }
    if (g.state === 'play') this.trackerPrimed = true;
    if (html !== this.trackerHtml || this.trackerUnmeasured) {
      if (html !== this.trackerHtml) { this.trackerHtml = html; box.innerHTML = html; }
      // Too many on at once to fit above the ammunition: below the first quest, only the step each one is on. (Measured again once it
      // is on screen, if it was changed while hidden.)
      box.classList.remove('tight');
      const r = box.getBoundingClientRect();
      this.trackerUnmeasured = !r.height && !!html;
      if (r.bottom > innerHeight * .84) box.classList.add('tight');
    }
  }

  // What the steps of a quest need to know about the world: the names of places and people, money, and the time of day.
  stepCtx() {
    const g = this.g;
    return { camp: (id) => g.layout.camps[id]?.name, clerk: (id) => g.campSim.state[id]?.clerkName, money: (n) => `${SP} ${fmt(n)}`, clock: (t) => this.clockText(t), cut: (j) => g.jobs.cutPreview(j, j.reward || 0),
      count: (id) => g.player.count(id), onShift: (j) => g.jobs.onShift(j), days: OP_PAY.days, nights: OP_PAY.nights, patrolStart: OP_PAY.patrolStart + .0001, nightStart: OP_PAY.nightStart, nightLen: OP_PAY.nightLen };
  }

  // A quest's steps, each with its square: the ones done ticked and dimmed, then the one you are on. Nothing after it. When a step is
  // done, its square ticks, it dims, and the next one comes in under it, and the new one is said once along the bottom of the screen.
  // A step done in a conversation shows all that once the conversation is over, so it is seen, and not lost under what you were given.
  questSteps(j) {
    const steps = (j.type === 'patrol' || j.type === 'night' ? contractSteps : stepsOf)(j, this.stepCtx()), seen = this.stepSeen || (this.stepSeen = new Map()), now = performance.now();
    // The job's own steps, not the optional ones, are what move it on: a new one shown, the last one ticked.
    const main = steps.map((st, i) => (st.kind === 'opt' ? -1 : i)).filter((i) => i >= 0), last = main[main.length - 1], prev = main[main.length - 2];
    let s = seen.get(j.id);
    if (!s) seen.set(j.id, s = { n: main.length, at: -1e9 });
    else if (main.length > s.n) { s.n = main.length; s.due = true; }
    if (s.due && !this.modal) {
      s.due = false; s.at = now;
      // The pay step has its own banner from the job itself.
      if (j.status === 'active') this.toast(`New objective: ${steps[last].text}`, 'good', 4.5);
    }
    const fresh = now - s.at < 1600;
    return `<ul class="steps">${steps.map((st, i) => `<li class="${st.done ? 'ok' : 'now'}${st.kind === 'opt' ? ' opt' : ''}${fresh && (i === last || i === prev) ? ' fresh' : ''}"><i></i><span>${st.text}${st.count ? `<em>${st.count}</em>` : ''}</span></li>`).join('')}</ul>`;
  }

  // Something just taken on comes up once you are out of the conversation or the board you took it from: the box at its full size,
  // then its name, then its first step. Until then it is not shown at all. Anything already on when the game starts or loads is just there.
  // Gives the extra class for the box, or null for not yet.
  arrival(j) {
    const seen = this.stepSeen || (this.stepSeen = new Map()), now = performance.now();
    let s = seen.get(j.id);
    // Its colour, chosen once, by whoever's game it is (a guest is sent it with the job).
    if (j.hue === undefined && !this.g.coop?.guest) j.hue = freeHue(this.g.jobs.active.filter((o) => o !== j));
    if (!s) {
      const steps = (j.type === 'patrol' || j.type === 'night' ? contractSteps : stepsOf)(j, this.stepCtx());
      seen.set(j.id, s = { n: steps ? steps.filter((x) => x.kind !== 'opt').length : 0, at: -1e9, arrive: this.trackerPrimed ? 'due' : 0 });
    }
    if (s.arrive === 'due') {
      if (this.modal) return null;
      s.arrive = now;
    }
    return s.arrive && now - s.arrive < 2800 ? ' arrive' : '';
  }

  questBox(j, arrive = '') {
    return `<div class="trk q${arrive}" style="border-left-color:${sideColour(j)}"><b>${j.title}</b>${this.questSteps(j)}</div>`;
  }

  // A patrol or night-shift contract: a square for each day or night of it, ticked as they are done, and today's steps. Then what it pays.
  contractBox(j, arrive = '') {
    const g = this.g, days = j.type === 'patrol' ? OP_PAY.days : OP_PAY.nights, done = j.status === 'active' ? j.streak : days;
    const squares = Array.from({ length: days }, (_, k) => `<i${k < done ? ' class="on"' : ''}></i>`).join('');
    const pay = g.campSim.state[j.campId].op ? OP_PAY.shiftOp : OP_PAY.shift;
    const foot = j.status === 'active' ? `<div class="pay">${SP} ${fmt(pay)} a ${j.type === 'patrol' ? 'day' : 'night'}${g.campSim.state[j.campId].op ? ' (operation rate)' : ''}${j.earned ? ` \u00b7 ${SP} ${fmt(j.earned)} earned` : ''}, paid at the end</div>` : '';
    return `<div class="trk q contract${arrive}" style="border-left-color:${sideColour(j)}"><div class="head"><b>${j.type === 'patrol' ? 'Patrol contract' : 'Night shift contract'}</b><span class="shifts">${squares}</span></div>${this.questSteps(j)}${foot}${j.status === 'active' ? this.contractExtras(j.campId, true, true) : ''}</div>`;
  }

  // At the foot of a contract's box: what it gets you today that you have not used yet, and, once an operation has run long, what the
  // Town Hall would settle it for now.
  contractExtras(campId, perks = true, short = false) {
    const g = this.g, J = g.jobs, out = [];
    const e = J.earlyPayout(campId);
    if (e && !e.locked) out.push(`<div class="bonus early">Early payout: ${SP} ${fmt(e.pay)} at the Town Hall<br><small>${Math.round(e.cut * 100)}% cut from ${SP} ${fmt(e.full)}</small></div>`);
    else if (e && e.locked) out.push('<div class="bonus early dim">Early payout once today\'s quota is met</div>');
    if (perks && J.underContract(campId)) {
      const free = [];
      if (J.perkFree(campId, 'doc')) free.push('Treatment at the doctor');
      if (J.perkFree(campId, 'box')) free.push('Supply package from a trader');
      if (free.length) out.push(short ? `<div class="bonus perk">Free today: ${free.map((f) => f.replace(/^Treatment at the doctor$/, 'the doctor').replace(/^Supply package from a trader$/, 'a trader\u2019s supplies')).join(', ')}</div>` : `<div class="bonus perk">Free today with contract:<ul>${free.map((f) => `<li>${f}</li>`).join('')}</ul></div>`);
    }
    return out.join('');
  }

  // Where a job stands, in a few words.
  jobLine(j) {
    const g = this.g, opNow = j.type === 'defend' ? g.campSim.state[j.campId].op : null;
    // Money waiting at a Town Hall: how much, and which one.
    if (returningToNpc(j)) return 'Return to ' + (j.giver.name || j.giver) + '.';
    if (j.type === 'defended' || ((j.type === 'night' || j.type === 'patrol') && j.status === 'done')) return `${SP} ${fmt(j.reward)}${j.fullPay > j.reward ? ', docked,' : ''} at ${g.layout.camps[j.campId].name}`;
    const progress = j.status === 'done' ? (j.favour ? `Done. Return to ${j.giver}.` : `Done. Report to the ${g.layout.camps[j.campId].name} Town Hall.`) : j.type === 'visit' ? (j.leader ? 'Talk to the leader' : 'Talk to the clerk') : j.type === 'patrol' ? this.patrolLine(j) : j.type === 'night' ? (j.shiftDone ? `Night ${j.streak} of ${OP_PAY.nights}, quota met` : `Night ${j.streak + 1} of ${OP_PAY.nights}, ${g.jobs.onShift(j) ? `${j.shiftKills} / ${j.quota} killed` : `starts ${clockOf(OP_PAY.nightStart)}`}`) : j.type === 'defend' ? (opNow ? this.opJobLine(j, opNow) : j.pending ? 'Not started yet' : statusWord(g.campSim.statusLine(j.campId))) : j.type === 'migrate' ? 'Keep moving' : j.type === 'bounty' ? `${j.left} left to find` : j.type === 'kill' ? `${j.got} / ${j.need} killed` : j.type === 'hold' ? `${Math.floor(j.held)} / ${j.time}s held` : 'Find the cache';
    // Finished and waiting to be paid: how much, and where, in one line.
    if (j.status === 'done' && !j.favour && j.reward) return `Collect ${SP} ${fmt(j.reward)} at the ${g.layout.camps[j.campId].name} Town Hall`;
    const pay = j.type === 'defend' ? (j.plan === 'vanguard' && g.jobs.opPay(j) < g.jobs.opFullPay(j) ? ` / pay docked to ${SP} ${fmt(g.jobs.opPay(j))}, was ${SP} ${fmt(g.jobs.opFullPay(j))}` : '') : (j.type === 'night' || j.type === 'patrol') && j.status === 'active' ? (j.earned ? ` / ${SP} ${fmt(j.earned)} earned` : '') : j.reward ? ` / ${SP} ${fmt(j.reward)}` : '';
    return progress + pay;
  }

  patrolLine(j) {
    return `Day ${j.streak + (j.walked ? 0 : 1)} of ${OP_PAY.days}, ${j.walked ? 'round walked' : j.waiting ? `starts ${clockOf(OP_PAY.patrolStart + .0001)}` : `next: ${j.posts[j.next].name}`}`;
  }

  // Where you stand on the job at hand, in a few words.
  opJobLine(j, op) {
    const g = this.g;
    if (j.plan === 'vanguard') {
      const end = op.start + j.day + 1, due = g.jobs.quotaDue(j, op, end), left = Math.max(0, Math.ceil((end - g.campSim.now()) * 24));
      return `Quota ${fmt(j.dayKills)} / ${fmt(due)}, ${left}h left`;
    }
    return `${fmt(j.kills)} kills, ${SP} ${fmt(g.jobs.opPay(j))} if it succeeds`;
  }

  // Everyone travelling with you, for the compass and the maps: your companions, and in co-op the other players.
  companions() {
    const g = this.g, list = g.npcs.followers;
    return g.coop ? list.concat(g.coop.markers()) : list;
  }

  // Who is travelling with you: a first name each. Greyed when they are out of sight of you, so you know to look for them.
  updateCrew() {
    const g = this.g, P = g.player, el = $('crew'), crew = this.companions();
    let key = '';
    for (const f of crew) key += `${f.name}|${Math.hypot(f.x - P.x, f.z - P.z) > CREW_AWAY ? 1 : 0};`;
    if (key === this.crewKey) return;
    this.crewKey = key;
    el.textContent = '';
    for (const f of crew) {
      const s = document.createElement('span');
      s.textContent = f.name ? f.name.split(' ')[0] : 'Companion';
      if (Math.hypot(f.x - P.x, f.z - P.z) > CREW_AWAY) s.className = 'away';
      el.appendChild(s);
    }
  }

  drawCompass() {
    const c = $('compass'), x = c.getContext('2d'), P = this.g.player;
    // The strip itself is the top 52; how far things are is written underneath it, under each mark. Labels that would run into each
    // other go on the next line down, and your companions' names always sit below the rest.
    const W = c.width, H = 52, LY = 70, ROW = 25, tags = [];
    x.clearRect(0, 0, W, c.height);
    const yaw = P.yaw;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const fov = Math.PI * .75;
    const labels = [['N', 0], ['NE', .25], ['E', .5], ['SE', .75], ['S', 1], ['SW', 1.25], ['W', 1.5], ['NW', 1.75]];
    for (let d = 0; d < 72; d++) {
      const a = d / 72 * Math.PI * 2;
      let r = a - yaw;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      if (Math.abs(r) > fov) continue;
      const px = W / 2 + r / fov * W / 2;
      x.fillStyle = `rgba(233,228,216,${.5 * (1 - Math.abs(r) / fov)})`;
      x.fillRect(px - 1, H - 14, 2, d % 9 === 0 ? 12 : 6);
    }
    x.font = '600 24px Quantico, Bahnschrift, Segoe UI, sans-serif';
    for (const [l, t] of labels) {
      let r = t * Math.PI - yaw;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      if (Math.abs(r) > fov * .95) continue;
      const px = W / 2 + r / fov * W / 2;
      x.fillStyle = l === 'N' ? `rgba(200,69,58,${1 - Math.abs(r) / fov})` : `rgba(233,228,216,${1 - Math.abs(r) / fov})`;
      x.fillText(l, px, 18);
    }
    // Where the work is: a blue square on the compass, and how far, the way a breach is shown. Nothing is drawn out in the world itself.
    x.font = '600 17px Quantico, Bahnschrift, Segoe UI, sans-serif';
    for (const j of this.g.jobs.active) {
      if ((j.status !== 'active' && !returningToNpc(j)) || unpointed(j)) continue;
      let r = Math.atan2(j.x - P.x, -(j.z - P.z)) - yaw;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      if (Math.abs(r) > fov) continue;
      const px = W / 2 + r / fov * W / 2, dist = Math.round(Math.hypot(j.x - P.x, j.z - P.z));
      x.fillStyle = '#6ec6ff';
      x.fillRect(px - 6, 5, 12, 12);
      x.strokeStyle = 'rgba(8,14,20,.9)'; x.lineWidth = 2; x.strokeRect(px - 6, 5, 12, 12);
      const label = j.type === 'patrol' && j.posts ? `${j.posts[j.next].name}, ${dist}m` : `${dist}m`;
      tags.push({ px, text: label, fill: '#a8dcff', under: false });
    }
    // Holes in the wall of any camp you know of, nearby: a red diamond, and how far.
    const g = this.g;
    x.font = '600 17px Quantico, Bahnschrift, Segoe UI, sans-serif';
    for (const c of g.layout.camps) {
      if (!P.discovered[c.id] || Math.hypot(c.cx - P.x, c.cz - P.z) > 400) continue;
      for (const b of g.campSim.state[c.id].breaches) {
        let r = Math.atan2(b.x - P.x, -(b.z - P.z)) - yaw;
        while (r > Math.PI) r -= Math.PI * 2;
        while (r < -Math.PI) r += Math.PI * 2;
        if (Math.abs(r) > fov) continue;
        const px = W / 2 + r / fov * W / 2, dist = Math.round(Math.hypot(b.x - P.x, b.z - P.z));
        const a = Math.max(.45, 1 - dist / 500), pulse = .75 + .25 * Math.sin(performance.now() / 180);
        x.save();
        x.translate(px, 11);
        x.rotate(.785);
        x.fillStyle = `rgba(232,72,58,${a * pulse})`;
        x.fillRect(-7, -7, 14, 14);
        x.strokeStyle = `rgba(20,10,8,${a})`;
        x.lineWidth = 2;
        x.strokeRect(-7, -7, 14, 14);
        x.restore();
        tags.push({ px, text: `${dist}m`, fill: `rgba(255,150,130,${a})`, under: false });
      }
    }
    // Your settlement, the one you were last in or call home, when you are not inside it: a yellow square, its name in its own lettering
    // and colour as on the map, and how far.
    const homeId = g.campSim.lastCamp >= 0 ? g.campSim.lastCamp : P.home, home = homeId >= 0 ? g.layout.camps[homeId] : null;
    if (home && !g.horde.inCamp(P.x, P.z, 0)) {
      let r = Math.atan2(home.cx - P.x, -(home.cz - P.z)) - yaw;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      if (Math.abs(r) <= fov) {
        const px = W / 2 + r / fov * W / 2, dist = Math.round(Math.hypot(home.cx - P.x, home.cz - P.z));
        x.fillStyle = '#e8b04a'; x.fillRect(px - 6, 5, 12, 12);
        x.strokeStyle = 'rgba(20,14,6,.9)'; x.lineWidth = 2; x.strokeRect(px - 6, 5, 12, 12);
        const tint = NAME_TINT[home.id], tile = settlementLabel(home, tint, 23);
        tags.push({ px, tile, text: tile ? `${dist}m` : `${home.name}, ${dist}m`, fill: tint || '#f0c870', under: false });
      }
    }
    // Your companions: a green circle each, always, with their name, and how far once they are more than a few steps off.
    for (const f of this.companions()) {
      if (!f || f.dead) continue;
      const dist = Math.round(Math.hypot(f.x - P.x, f.z - P.z));
      let r = Math.atan2(f.x - P.x, -(f.z - P.z)) - yaw;
      while (r > Math.PI) r -= Math.PI * 2;
      while (r < -Math.PI) r += Math.PI * 2;
      if (Math.abs(r) > fov) continue;
      const px = W / 2 + r / fov * W / 2;
      x.beginPath(); x.arc(px, 11, 6.5, 0, 6.2832);
      x.fillStyle = '#8fd27a'; x.fill();
      x.strokeStyle = 'rgba(8,14,8,.9)'; x.lineWidth = 2; x.stroke();
      const who = f.name ? f.name.split(' ')[0] : 'Companion', label = dist < 6 ? who : `${who}, ${dist}m`;
      tags.push({ px, text: label, fill: '#b6e6a4', under: true });
    }
    // Lay the labels out in lines: each on the first line where it has room, the companions starting below the last line the rest used.
    x.font = '600 21px Quantico, Bahnschrift, Segoe UI, sans-serif';
    const rows = [];
    const place = (t, from) => {
      const w = x.measureText(t.text).width + (t.tile ? t.tile.width + 4 : 0) + 14, a = t.px - w / 2, b = t.px + w / 2;
      let k = from;
      while (k < 5 && (rows[k] || []).some(([l, r]) => a < r && b > l)) k++;
      if (k >= 5) return;
      (rows[k] || (rows[k] = [])).push([a, b]);
      t.row = k;
    };
    for (const t of tags) if (!t.under) place(t, 0);
    const below = rows.length;
    for (const t of tags) if (t.under) place(t, below);
    // The canvas grows to fit the lines in use, and shrinks back a moment after they are gone, so what sits under it does not jump.
    const need = LY + Math.max(0, rows.length - 1) * ROW + 16;
    const keep = this.compassH && this.compassH > need && performance.now() - (this.compassAt || 0) < 1500;
    const h = keep ? this.compassH : Math.max(86, need);
    if (h !== this.compassH) { this.compassH = h; c.height = h; c.style.height = `${h / 2}px`; }
    if (need >= h) this.compassAt = performance.now();
    x.font = '600 21px Quantico, Bahnschrift, Segoe UI, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineWidth = 4; x.strokeStyle = 'rgba(10,8,6,.8)';
    for (const t of tags) {
      if (t.row === undefined) continue;
      const y = LY + t.row * ROW;
      let at = t.px;
      if (t.tile) {
        const gap = 4, left = Math.round(t.px - (t.tile.width + gap + x.measureText(t.text).width) / 2);
        x.drawImage(t.tile, left, Math.round(y - t.tile.height / 2));
        at += (t.tile.width + gap) / 2;
      }
      x.strokeText(t.text, at, y);
      x.fillStyle = t.fill;
      x.fillText(t.text, at, y);
    }
    x.fillStyle = '#c8453a';
    x.fillRect(W / 2 - 1, H - 20, 2, 18);
  }

  // At night, the lights of the place laid over a map, on top of the darkening: settlements, fires and lamps glow where they are, as
  // bright as they are in the world. place(ctx) sets the same view the map was drawn with.
  mapLights(id, w, h, place) {
    const g = this.g, el = $(id), lc = g.renderer.lightCanvas, night = Math.min(1, g.renderer.sky.night || 0);
    if (!el) return;
    const o = lc && night > .05 ? Math.min(.9, night).toFixed(2) : '0';
    if (el.style.opacity !== o) el.style.opacity = o;
    if (o === '0') return;
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    const x = el.getContext('2d');
    x.save();
    x.clearRect(0, 0, w, h);
    place(x);
    x.imageSmoothingEnabled = true;
    x.globalCompositeOperation = 'lighter';
    // Laid on more than once: a settlement at night is the brightest thing on the map.
    x.drawImage(lc, 0, 0, WX, WZ);
    x.globalAlpha = .3;
    x.drawImage(lc, 0, 0, WX, WZ);
    x.globalAlpha = 1;
    // And the beams that move: a camp's floodlights sweeping the approach, your torch, and a bike's headlamp, each a cone of light
    // on the ground the way it falls in the world.
    const cone = (ox, oz, ux, uz, len, half, r, gg, b, a) => {
      const ang = Math.atan2(uz, ux), grd = x.createRadialGradient(ox, oz, 0, ox, oz, len);
      grd.addColorStop(0, `rgba(${r},${gg},${b},${a})`); grd.addColorStop(.6, `rgba(${r},${gg},${b},${a * .45})`); grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      x.fillStyle = grd;
      x.beginPath(); x.moveTo(ox, oz); x.arc(ox, oz, len, ang - half, ang + half); x.closePath(); x.fill();
    };
    const P = g.player, now = g.time;
    for (const c of g.layout.camps) {
      if (g.campSim.state[c.id].status !== 'holding' || Math.hypot(c.cx - P.x, c.cz - P.z) > 700) continue;
      for (const l of c.floods) {
        const sw = Math.sin(now * .35 + l.x) * .5, ux = l.dx * Math.cos(sw) - l.dz * Math.sin(sw), uz = l.dz * Math.cos(sw) + l.dx * Math.sin(sw);
        cone(l.x, l.z, ux, uz, 34, .32, 255, 246, 220, .3);
      }
    }
    if (P.flashlight && P.alive) cone(P.x, P.z, Math.sin(P.yaw), -Math.cos(P.yaw), 30, .3, 255, 240, 210, .32);
    for (const b of g.bikes.list) if (b.light && Math.hypot(b.x - P.x, b.z - P.z) < 400) cone(b.x, b.z, Math.sin(b.yaw), -Math.cos(b.yaw), Math.min(80, b.len || 60), .24, 255, 245, 225, .36);
    x.restore();
  }

  // Who to go and see in a camp: where to buy a gun, where to get patched up, the mechanic, and who has work. The ones there is only one
  // of come first, so they get their names first.
  campPins(c2) {
    const g = this.g, P = g.player, out = [];
    const pin = (x, z, mark, col, label) => out.push({ x, z, mark, col, label });
    if (c2.clerk) pin(c2.clerk.x, c2.clerk.z, '!', '#6ec6ff', 'Town Hall');
    for (const v of c2.vendors) if (v.doctor) pin(v.x, v.z, '+', '#ff8a7a', 'Doctor');
    for (const v of c2.vendors) if (v.role === 'arms') pin(v.x, v.z, 'W', '#f0b35a', 'Weapons');
    for (const v of c2.vendors) if (v.role === 'mechanic') pin(v.x, v.z, 'M', '#c9d27a', 'Mechanic');
    for (const v of c2.vendors) if (v.role === 'bar') pin(v.x, v.z, 'B', '#e0a868', 'Bar');
    // A leader with a favour still to ask of you.
    const lead = LORE[c2.key].cast.find((m) => m.role === 'leader');
    if (lead && lead.favours && !g.campSim.dead[lead.id] && Object.keys(lead.favours).some((k) => !P.dlg.flags[`${k}_paid`])) pin(c2.boss.x + .5, c2.boss.z + .5, '!', '#6ec6ff', lead.name);
    return out;
  }

  drawMinimap() {
    const g = this.g, P = g.player, c = $('minimap');
    let x = c.getContext('2d');
    const W = c.width, cx = W / 2;
    this.mapLights('mm-lights', W, W, (q) => { q.translate(cx, cx); q.rotate(-P.yaw); q.scale(2.4, 2.4); q.translate(-P.x, -P.z); });
    x.save();
    x.fillStyle = TAC.water;
    x.fillRect(0, 0, W, W);
    x.translate(cx, cx);
    x.rotate(-P.yaw);
    // Close in: about eighty blocks to the rim, the street you are on and the next few round it. Bodies are drawn at their own size in
    // the world, so they grow with the zoom; marks that are just marks (jobs, outlines) stay the same size on screen (px).
    const scale = 2.4, px = 1.25 / scale;
    x.scale(scale, scale);
    const H = g.horde;
    const rim = cx / scale, range = rim * 1.42;
    if (g.tacmap) {
      // The next tiles are got ready well before you reach them.
      g.tacmap.pump(2);
      x.save();
      x.translate(-P.x, -P.z);
      g.tacmap.draw(x, scale, P.x - range, P.z - range, P.x + range, P.z + range, 'mini', 60);
      x.restore();
    }
    // Every one of them in range: this close in there are few enough to draw, and thinning them out hid half a crowd.
    for (let i = 0; i < H.n; i++) {
      const dx = H.px[i] - P.x, dz = H.pz[i] - P.z;
      if (Math.abs(dx) > range || Math.abs(dz) > range) continue;
      x.fillStyle = H.state[i] ? 'rgba(208,40,24,.95)' : 'rgba(140,44,34,.72)';
      x.fillRect(dx - .5, dz - .5, 1, 1);
    }
    for (const n of g.npcs.list) {
      const dx = n.x - P.x, dz = n.z - P.z;
      if (Math.abs(dx) > range || Math.abs(dz) > range || n.kind === 'follower') continue;
      if (n.kind === 'raider' && !n.aggro && Math.hypot(dx, dz) > 45) continue;
      // A dark edge round each, so it shows on pale streets and sandy ground alike.
      x.fillStyle = 'rgba(22,30,30,.8)';
      x.fillRect(dx - 1, dz - 1, 2, 2);
      x.fillStyle = n.kind === 'raider' ? '#f0963c' : n.kind === 'wanderer' ? '#d8d2a0' : '#8fd27a';
      x.fillRect(dx - .65, dz - .65, 1.3, 1.3);
    }
    this.drawGates(x, (gx) => gx - P.x, (gz) => gz - P.z, px, range * 1.6, P);
    for (const j of g.jobs.active) {
      if ((j.status !== 'active' && !returningToNpc(j)) || unpointed(j)) continue;
      const dx = j.x - P.x, dz = j.z - P.z, d = Math.hypot(dx, dz);
      const k = d > rim * .95 ? rim * .95 / d : 1;
      x.fillStyle = '#6ec6ff';
      x.fillRect(dx * k - 3 * px, dz * k - 3 * px, 6 * px, 6 * px);
    }
    // Your own motorbike: a round mark where you left it, held at the rim when it is further off, and gone while you are on it.
    for (const b of g.bikes.list) {
      if (!b.owned || b === g.bikes.ride) continue;
      const dx = b.x - P.x, dz = b.z - P.z, d = Math.hypot(dx, dz), k = d > rim * .93 ? rim * .93 / d : 1;
      x.beginPath(); x.arc(dx * k, dz * k, 4.2 * px, 0, 6.2832);
      x.fillStyle = 'rgba(12,12,12,.85)'; x.fill();
      x.lineWidth = 1.4 * px; x.strokeStyle = '#9fd4ff'; x.stroke();
      x.beginPath(); x.arc(dx * k, dz * k, 1.6 * px, 0, 6.2832); x.fillStyle = '#9fd4ff'; x.fill();
    }
    x.restore();
    // You, the north mark and the names, over the light of the hour and the weather.
    const top = $('mm-top');
    if (top.width !== W || top.height !== W) { top.width = W; top.height = W; }
    x = top.getContext('2d');
    x.clearRect(0, 0, W, W);
    // Your companions, the same arrow as yours in green, pointing the way they face.
    {
      const cY = Math.cos(-P.yaw), sY = Math.sin(-P.yaw);
      for (const f of this.companions()) {
        if (f.dead) continue;
        const dx = (f.x - P.x) * scale, dz = (f.z - P.z) * scale;
        if (dx * dx + dz * dz > (cx - 14) * (cx - 14)) continue;
        const fx = Math.sin(f.ys), fz = Math.cos(f.ys);
        companionArrow(x, cx + dx * cY - dz * sY, cx + dx * sY + dz * cY, Math.atan2(fx * cY - fz * sY, -(fx * sY + fz * cY)), .8);
      }
    }
    x.fillStyle = '#e8b04a';
    x.beginPath(); x.moveTo(cx, cx - 13); x.lineTo(cx + 9, cx + 10); x.lineTo(cx, cx + 5); x.lineTo(cx - 9, cx + 10); x.closePath();
    x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = 'rgba(18,24,28,.9)'; x.stroke(); x.fill();
    const na = -P.yaw;
    x.fillStyle = '#e9e4d8';
    x.font = '600 24px Quantico, Bahnschrift, Segoe UI, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('N', cx + Math.sin(na) * (cx - 20), cx - Math.cos(na) * (cx - 20));
    // Named places nearby, always upright.
    const cosY = Math.cos(-P.yaw), sinY = Math.sin(-P.yaw);
    x.font = '500 17px Quantico, Bahnschrift, Segoe UI, sans-serif';
    x.shadowColor = '#0c1216';
    x.shadowBlur = 7;
    let shown = 0;
    for (const p of g.layout.places) {
      const dx = (p.x - P.x) * scale, dz = (p.z - P.z) * scale;
      if (dx * dx + dz * dz > (cx - 18) * (cx - 18)) continue;
      if (shown++ >= 5) break;
      const sx = cx + dx * cosY - dz * sinY, sy = cx + dx * sinY + dz * cosY;
      if (p.kind === 'area' || p.kind === 'town') { x.fillStyle = 'rgba(233,228,216,.62)'; x.fillText(p.name, sx, sy); continue; }
      x.fillStyle = p.kind === 'park' ? '#9fd08a' : '#e9e4d8';
      x.save();
      x.translate(sx, sy);
      x.rotate(.785);
      x.fillRect(-4, -4, 8, 8);
      x.restore();
      x.fillText(p.name, sx, sy - 15);
    }
    x.shadowBlur = 0;
    // In or near a camp you know, its pins as well: the same marks as on the full map.
    const inside = g.horde.inCamp(P.x, P.z, 60);
    if (inside && P.discovered[inside.id] && g.campSim.state[inside.id].status === 'holding') {
      x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const q of this.campPins(inside)) {
        const dx = (q.x - P.x) * scale, dz = (q.z - P.z) * scale;
        const sx = cx + dx * cosY - dz * sinY, sy = cx + dx * sinY + dz * cosY;
        // The minimap is square: a pin shows anywhere on it, right out into the corners, and goes once it is off the edge.
        if (sx < -10 || sy < -10 || sx > W + 10 || sy > W + 10) continue;
        x.beginPath(); x.arc(sx, sy, 12, 0, 6.2832);
        x.fillStyle = 'rgba(12,12,12,.85)'; x.fill();
        x.lineWidth = 2.5; x.strokeStyle = q.col; x.stroke();
        x.fillStyle = q.col; x.font = '700 15px Quantico, Bahnschrift, Segoe UI, sans-serif';
        x.fillText(q.mark, sx, sy + 1);
      }
    }
  }

  updateMarkers() {
    // Quest markers live on the compass and the map now, not hanging in the air.
    if (SHOW_WORLD_MARKERS === false) { for (const el of this.markerEls) el.style.display = 'none'; return; }
    const g = this.g, r = g.renderer;
    const host = $('markers');
    const vp = r.viewProj;
    let idx = 0;
    for (const j of g.jobs.active) {
      if ((j.status !== 'active' && !returningToNpc(j)) || unpointed(j)) continue;
      const x = j.x, y = j.y + 3, z = j.z;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (w <= 0) continue;
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w, ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      if (Math.abs(nx) > .96 || Math.abs(ny) > .96) continue;
      let el = this.markerEls[idx];
      if (!el) { el = document.createElement('div'); el.className = 'marker'; host.appendChild(el); this.markerEls[idx] = el; }
      el.style.display = 'block';
      el.style.left = `${(nx * .5 + .5) * 100}%`;
      el.style.top = `${(.5 - ny * .5) * 100}%`;
      const metres = `${Math.round(Math.hypot(x - g.player.x, z - g.player.z))}m`;
      el.textContent = j.type === 'patrol' ? `${j.posts[j.next].name}, ${metres}` : metres;
      idx++;
    }
    for (; idx < this.markerEls.length; idx++) this.markerEls[idx].style.display = 'none';
  }

  setFPS(text, on) {
    const f = $('fps');
    f.style.display = on ? 'block' : 'none';
    if (on) f.textContent = text;
  }

  // --- Crew (Caps Lock) -------------------------------------------------------------------------------
  openCrew() {
    this.open('crewpanel', false);
    this.linkPan = { x:0, y:0 };
    if (this.connectionOwner !== this.g.player.dlg || this.crewSel?.unknown) {
      this.connectionOwner = this.g.player.dlg;
      this.crewSel = 'p:self';
    }
    $('crew-body').scrollTop = 0;
    this.renderCrew();
  }

  // Where a companion is from: the settlement they left to come with you, or the road.
  crewFaction(n) {
    const camps = this.g.layout.camps, id = n.home ?? n.camp;
    const c = id >= 0 ? camps[id] : n.campKey ? camps.find((q) => q.key === n.campKey) : null;
    if (c) return { name: c.name, col: c.faction };
    const m = /^From (.+)$/.exec(n.title || ''), c2 = m && camps.find((q) => q.name === m[1]);
    if (c2) return { name: c2.name, col: c2.faction, left: true };
    return { name: 'No settlement', col: null };
  }

  crewStory(n, fac) {
    const day = n.joined ?? this.g.day, when = `day ${OUTBREAK_DAYS + day}`;
    if (n.hired) return n.marketHire ? `A gun for hire, found walking the ${fac.name} market looking for work. Took your money on ${when}.` : `A gun for hire, found waiting at the ${fac.name} bar. Took your money on ${when}.`;
    if (fac.left) return `Was on the road out of ${fac.name} when you met, and threw in with you on ${when}.`;
    if (fac.col) return `Left ${fac.name} to come with you on ${when}.`;
    return `Met out on the road, with nowhere in particular to be. With you since ${when}.`;
  }

  // The players in the group: you first, then anyone playing alongside you in co-op. They are in the group but take up none of its room.
  crewPlayers() {
    const g = this.g, P = g.player, it = P.weapon && ITEMS[P.weapon];
    const me = {
      key: 'p:self', self: true, name: P.charName || 'You', alive: P.alive, health: P.alive ? P.health : 0, armour: !!P.armor,
      weapon: it && (it.type === 'gun' || it.type === 'melee') ? it.name : 'Unarmed', kills: P.kills || 0, scrip: P.scrip || 0,
      days: Math.max(1, g.day - (P.bornDay || g.day) + 1), home: P.home, where: P.alive ? '' : 'Dead',
    };
    return [me, ...(g.coop ? g.coop.crewPlayers() : [])];
  }

  // A player picked in the group: who they are and how they are doing. Nothing to order or buy: they make their own way.
  renderPlayerCard(p) {
    const g = this.g, c = p.home >= 0 ? g.layout.camps[p.home] : null;
    const facDot = c && c.faction ? `<i style="background:rgb(${c.faction.map((v) => Math.round(v * 255)).join(',')})"></i>` : '';
    const tag = p.tag || (p.self ? 'You' : '');
    let html = `<div class="cd-head"><div><div class="dt">${esc(p.name)}</div><div class="fac">${tag ? `<span class="bond">${esc(tag)}</span>` : ''}${facDot}${c ? c.name : p.crew ? 'Crew' : 'No settlement'}</div></div></div>`;
    html += `<div class="cd-stats"><span><b>${healthPc(p.health)}</b>Health</span><span><b>${SP} ${fmt(p.scrip)}</b>Spades</span><span><b>${p.days}</b>Days</span></div>`;
    const note = p.self ? (g.coop ? 'You and the other players share this group and its reputation.' : 'You lead the group. Everyone else in it goes where you send them.')
      : p.crew ? `In ${p.owner ? `${esc(p.owner)}'s` : 'the'} crew. ${p.where}. Their orders and kit go through ${p.owner ? esc(p.owner) : 'them'}.` : `Playing alongside you. ${p.where}.`;
    html += `<div class="shop-why">${note}</div>`;
    $('crew-detail').innerHTML = html;
  }

  renderCrew() {
    const g = this.g, P = g.player, N = g.npcs, crew = N.followers.filter((f) => !f.dead);
    const players = this.crewPlayers();
    const book = P.dlg.contacts ??= {};
    // Restore people known before this save started recording portraits, when present.
    for (const person of N.list) {
      const id = contactId(person);
      if (id && !book[id] && P.dlg.met[id]) meet(g,person);
    }
    const quests = new Map();
    for (const job of g.jobs.active) {
      const c = askerOf(book,job);
      if (c) quests.set(c.id, [...(quests.get(c.id) || []), job]);
    }
    const self = { key:'p:self', name:players[0].name, self:true, x:0, y:0,
      person:{self:true, variant:g.playerFaceRow()}, player:players[0] };
    const members = new Set([...crew.map(contactId), ...players.map(p => p.contactId)]);
    const entries = crew.map(person => {
      const id = contactId(person);
      return { key:'npc:'+id, person, name:person.name, crew:true, joined:person.joined ?? g.day,
        contact:book[id], strength:strength(g,book[id]), quest:quests.get(id) };
    });
    for (const p of players.slice(1)) entries.push({ key:p.key, person:p, name:p.name, player:p,
      crew:true, joined:p.joined ?? g.day, strength:1 });
    for (const c of Object.values(book)) {
      if (!members.has(c.id)) entries.push({key:'npc:'+c.id, person:c, name:c.name,
        contact:c, strength:strength(g,c), quest:quests.get(c.id)});
    }
    placeContacts(entries);
    entries.push(self);
    if (!this.crewSel?.unknown && !entries.some(e => e.key === this.crewSel)) this.crewSel = self.key;
    const slots = $('crew-sum'), capacity = N.crewRoom();
    slots.setAttribute('aria-label', `Player and ${crew.length} of ${capacity} crew slots filled`);
    slots.innerHTML = '<i class="player"></i>' + '<i class="claimed"></i>'.repeat(crew.length)
      + '<i></i>'.repeat(Math.max(0, capacity - crew.length));
    drawGrid($('connections'),entries,this.crewSel,this.linkPan,g.actors,key => {
      this.crewSel = key;
      $('crew-body').scrollTop = 0;
      this.renderCrew();
    }, g.audio);
    const box = $('crew-detail'), chosen = entries.find(e=>e.key===this.crewSel);
    $('connection-face').classList.toggle('unknown', !chosen);
    $('connection-face').replaceChildren(...(chosen ? [portrait(chosen.person,g.actors)] : []));
    if (!chosen) { box.innerHTML = '<div class="dt">???</div>'; return; }
    if (chosen.player) { this.renderPlayerCard(chosen.player); return; }
    const c = chosen.contact;
    // What they have had you do: anything still going first, then all of it that is over, the latest at the top. Then what they told you.
    const going = (chosen.quest || []).map(job => {
      const desc = job.desc || stepsOf(job, this.stepCtx())?.find(step => !step.done)?.text;
      return '<div class="link-quest">'+esc(job.title)+(desc ? '<p>'+esc(desc)+'</p>' : '')+'</div>';
    });
    const over = (c?.quests || []).slice().reverse().map(q => {
      const pay = [q.pay && SP+' '+fmt(q.pay), q.bonus && ITEMS[q.bonus]?.name].filter(Boolean).join(' and ');
      return '<details class="link-note link-over '+q.end+'"><summary><span>'+esc(q.title)+'</span><small>'+QUEST_END[q.end]+', day '+(OUTBREAK_DAYS+q.day)+'</small></summary>'+
        [q.note, q.text].filter(Boolean).map(esc).join('<br>')+(pay ? '<div class="pay">Paid '+pay+'</div>' : '')+'</details>';
    });
    const said = Object.values(c?.answers || {}).map(a => '<details class="link-note"><summary>'+esc(a.ask)+'</summary>'+esc(a.answer)+'</details>');
    const notes = [['Quests', [...going, ...over]], ['Conversation', said]].filter(([, list]) => list.length)
      .map(([name, list]) => '<div class="list-title">'+name+'</div>'+list.join('')).join('');
    if (!chosen.crew) {
      const where = c.campName || g.layout.camps[c.camp]?.name;
      box.innerHTML = '<div class="dt">'+esc(c.name)+'</div><div class="fac">'+
        esc([c.formerCrew && 'Former crew', c.bond || c.title, where].filter(Boolean).join(' · '))+'</div>'+notes;
      return;
    }
    const n = chosen.person;
    const first = n.name.split(' ')[0], fac = this.crewFaction(n), tier = crewArmourTier(n), days = g.day - (n.joined ?? g.day);
    // The person: name and who they are to you on the left, whether they are with you on the right; then their numbers in a strip.
    const withMe = !n.order || n.order === 'call' || n.order === 'gate';
    const facDot = fac.col ? `<i style="background:rgb(${fac.col.map((v) => Math.round(v * 255)).join(',')})"></i>` : '';
    let html = `<div class="cd-head"><div><div class="dt">${esc(n.name)}</div><div class="fac"><span class="bond">${n.bond || 'Member'}</span>${facDot}${fac.name}</div></div>`;
    html += `<button class="cd-switch${withMe ? ' on' : ''}" data-order="${withMe ? 'camp' : 'follow'}"><span>Stay with me</span><i></i></button></div>`;
    html += `<div class="cd-stats"><span><b>${healthPc(n.hp, n.maxHp)}</b>Health</span><span><b>${SP} ${fmt(n.purse || 0)}</b>Their spades</span><span><b>${days < 1 ? 0 : days}</b>Days</span></div>`;
    // Their kit, two short lists side by side: what it is, and what it costs, or that they have it.
    const why = N.crewShop(n).why;
    const row = (what, id, name, cost, owned) => {
      const { yours } = N.crewSplit(n, cost);
      return `<button class="kit-row${owned ? ' owned' : ''}" data-what="${what}" data-id="${id}"${owned || why || P.scrip < yours ? ' disabled' : ''}><span>${name}</span><b>${owned ? 'Equipped' : `${SP} ${fmt(cost)}`}</b></button>`;
    };
    html += '<div class="cd-kit"><div><div class="list-title">Armour</div>';
    html += CREW_ARMOUR.map((q, t) => (t === 0 ? '' : row('armour', t, q.name, q.cost, t <= tier))).join('');
    html += '</div><div><div class="list-title">Weapon</div>';
    html += Object.keys(CREW_GUNS).sort((x, y) => CREW_GUNS[x] - CREW_GUNS[y]).map((w) => row('gun', w, CREW_GUN_NAMES[w], CREW_GUNS[w], w === n.weaponName)).join('');
    html += `</div></div><div class="shop-why">${why || (n.purse ? `${first} puts in ${SP} ${fmt(n.purse)}.` : '')}</div>`;
    html += '<button class="cd-dismiss" data-dismiss>Dismiss from group</button>';
    box.innerHTML = html + notes;
    box.querySelectorAll('[data-order]').forEach((b) => b.addEventListener('click', () => { this.radioChan = 'crew'; N.crewOrder(n, b.dataset.order); this.renderCrew(); }));
    // Letting someone go for good: the first press asks, the second means it.
    const dis = box.querySelector('[data-dismiss]');
    dis.addEventListener('click', () => {
      if (!dis.dataset.sure) { dis.dataset.sure = '1'; dis.textContent = `Really let ${first} go?`; return; }
      this.radioChan = 'crew';
      N.crewLetGo(n);
      this.renderCrew();
    });
    box.querySelectorAll('.kit-row').forEach((b) => b.addEventListener('click', () => {
      const what = b.dataset.what, id = what === 'armour' ? +b.dataset.id : b.dataset.id;
      if (!N.crewBuy(n, what, id)) return;
      g.audio.simple('coin');
      const top = $('crew-body').scrollTop;
      this.renderCrew();
      $('crew-body').scrollTop = top;
    }));

  }

  // A crew message: on the crew channel's log, and over the radio like any other call.
  crewRadio(who, text) {
    const g = this.g;
    g.campSim.logNews({ kind: 'crew', who: who || 'You', mine: !who, text });
    if (g.campSim.passing) return;
    // What you send goes on the log; only what comes back is called out. A reply always sounds, even with the call-outs off, if you
    // are reading the frequency when it comes in.
    const reading = this.modal === 'map' && this.radioChan === 'crew';
    if (who && this.notifies('crew')) this.radio(who, text, 'Private Frequency');
    else if (who && reading) g.audio.simple('beep');
    if (reading) this.renderRadio();
  }

  // Whether a channel's calls come up on screen as well as going on its log: every channel does unless you turn it off.
  notifies(key) {
    // Out of range there is nothing to hear; what you set for the channel is kept, and back in range it is as you left it.
    if (!this.inRange(key)) return false;
    const set = this.g.player.radioNotify || {};
    return set[key] ?? true;
  }

  // How far a settlement's radio carries: its operations channel a long way, its civilian station only round about it. Measured from
  // its wall.
  inRange(key) {
    if (key === 'crew') return true;
    const [kind, id] = key.split(':'), c = this.g.layout.camps[+id], P = this.g.player;
    if (!c) return false;
    const d = Math.max(0, c.x0 - P.x, P.x - c.x1, c.z0 - P.z, P.z - c.z1);
    return d <= (kind === 'ops' ? RADIO_OPS_RANGE : RADIO_CIV_RANGE);
  }

  // The radio: every channel you can pick up, and the one you are on. Your crew; and each settlement you know of, twice: its
  // operations channel, which you always hear, and its civilian channel, which you hear only if you listen in.
  renderRadio() {
    const g = this.g, P = g.player, sim = g.campSim, home = sim.lastCamp >= 0 ? sim.lastCamp : P.home;
    const chans = [{ key: 'crew', name: 'Private Frequency' }];
    // Only the stations you can pick up from here.
    for (const c of g.layout.camps) {
      if (!P.discovered[c.id]) continue;
      if (this.inRange(`ops:${c.id}`)) chans.push({ key: `ops:${c.id}`, name: `${c.name} Operations`, id: c.id });
      if (this.inRange(`civ:${c.id}`)) chans.push({ key: `civ:${c.id}`, name: `${c.name} Civilian Radio`, id: c.id, civ: true });
    }
    if (!chans.some((q) => q.key === this.radioChan)) this.radioChan = 'crew';
    const ch = chans.find((q) => q.key === this.radioChan);
    $('radio-chans').innerHTML = chans.map((q) => `<button class="chan${q.key === ch.key ? ' on' : ''}" data-chan="${q.key}"><span>${q.name}</span></button>`).join('');
    $('radio-chans').querySelectorAll('[data-chan]').forEach((b) => b.addEventListener('click', () => { if (this.radioChan !== b.dataset.chan) g.audio.simple('static'); this.radioChan = b.dataset.chan; this.renderRadio(); }));
    const list = sim.news.filter((n) => (ch.key === 'crew' ? n.kind === 'crew'
      : ch.civ ? n.kind === 'civ' && n.campId === ch.id
        : n.kind !== 'crew' && n.kind !== 'civ' && (n.campId === undefined ? ch.id === home : n.campId === ch.id))).map((n, i) => [n, i]).sort((a, b) => (a[0].at - b[0].at) || (a[1] - b[1])).map((q) => q[0]);
    const on = this.notifies(ch.key);
    $('radio-head').innerHTML = `<span>${ch.name}</span><button class="${on ? 'on' : ''}" data-notify>Notifications ${on ? 'on' : 'off'}</button>`;
    $('radio-head').querySelector('[data-notify]').addEventListener('click', () => {
      (P.radioNotify || (P.radioNotify = {}))[ch.key] = !on;
      g.audio.simple('static');
      this.renderRadio();
    });
    let html = '', day = -1;
    for (const n of list) {
      const d = Math.floor(n.at), when = clockOf(n.at - d);
      if (d !== day) { day = d; html += `<div class="list-title">Day ${OUTBREAK_DAYS + d}</div>`; }
      if (n.kind === 'report') {
        const rows = (n.rows || []).map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
        html += `<div class="news-item report${n.fell ? ' fell' : ''}${n.win ? ' win' : ''}"><b>${n.title}</b><small>${[n.camp, n.sub, when].filter(Boolean).join(', ')}</small>${rows ? `<div class="rows">${rows}</div>` : ''}${n.note ? `<p>${n.note}</p>` : ''}</div>`;
      } else if (n.kind === 'op') {
        const rows = (n.rows || []).map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
        html += `<div class="news-item op ${n.stage.toLowerCase().replace(/\s.*/, '')}">${opBannerHtml(n.name)}<b>${n.stage}</b><small>${g.layout.camps[n.campId].name}, ${when}</small><p>${n.text}</p>${rows ? `<div class="rows">${rows}</div>` : ''}</div>`;
      } else if (n.kind === 'contract') {
        html += `<div class="news-item contract${n.bad ? ' fell' : ''}">${n.title ? `<b>${n.title}</b>` : ''}<small>Contract, ${when}</small><p>${n.text}</p></div>`;
      } else {
        const by = n.kind === 'crew' || n.kind === 'civ' ? n.who : n.campId !== undefined && g.layout.camps[n.campId] ? (n.who && n.who !== g.layout.camps[n.campId].name ? n.who : 'Radio operator') : n.who;
        // Each voice in its own shade, the same as when it comes over the air, so a conversation reads as one.
        const tint = n.mine ? '' : ` style="border-color:${voiceTint(by)}"`, name = n.mine ? '' : ` style="color:${voiceTint(by)}"`;
        html += `<div class="news-item ${n.kind === 'crew' ? 'crew' : n.kind === 'civ' ? 'civ' : 'radio'}${n.mine ? ' mine' : ''}"${tint}><small${name}>${by}, ${when}</small><p>${n.text}</p></div>`;
      }
    }
    // On your own frequency, a call to the group to check in.
    const foot = $('radio-foot'), crew = g.npcs.followers.filter((f) => !f.dead);
    // And on a settlement's operations channel, a call for help.
    const ops = ch.key.startsWith('ops:');
    foot.style.display = ch.key === 'crew' || ops || ch.civ ? '' : 'none';
    // On a civilian station, its music on your own radio, or off. One station at a time.
    if (ch.civ) {
      const on = this.radioMusic === ch.id;
      foot.innerHTML = `<button class="btn${on ? ' on' : ''}" data-music>Music ${on ? 'on' : 'off'}</button>`;
      foot.querySelector('[data-music]').addEventListener('click', () => { this.radioMusic = on ? -1 : ch.id; g.audio.simple('static'); this.renderRadio(); });
    }
    if (ch.key === 'crew') {
      const busy = g.time < (g.npcs.checkInUntil || 0);
      foot.innerHTML = `<button class="btn" data-checkin${!crew.length || busy ? ' disabled' : ''}>Check In</button>`;
      foot.querySelector('[data-checkin]').addEventListener('click', () => { g.npcs.crewCheckIn(); this.renderRadio(); });
    } else if (ops) {
      const c = g.layout.camps[ch.id];
      foot.innerHTML = `<button class="btn" data-checkin${g.npcs.helpReady(c) ? '' : ' disabled'}>Request Help</button>`;
      foot.querySelector('[data-checkin]').addEventListener('click', () => { g.npcs.requestHelp(c); this.renderRadio(); });
    }
    // What you are in the middle of saying on this channel, still being typed.
    const t = this.typing;
    if (t && t.chan === ch.key) html += `<div class="news-item ${ch.key === 'crew' ? 'crew' : 'radio'} mine typing"><small>You</small><p><span>${t.text.slice(0, t.i)}</span><span style="visibility:hidden">${t.text.slice(t.i)}</span></p></div>`;
    // Oldest at the top, the latest at the foot, and it opens on the latest.
    $('radio-log').innerHTML = html;
    $('radio-log').scrollTop = $('radio-log').scrollHeight;
  }

  // What the crew would take out of a job if it were paid now.
  cutLine(j) {
    const g = this.g;
    if (!g.npcs.followers.some((f) => !f.dead)) return '';
    const amount = j.type === 'defend' ? g.jobs.opPay(j) : j.type === 'night' || j.type === 'patrol' ? j.earned || 0 : j.reward || 0;
    return `<span class="cut">Group's cut: ${fmt(g.jobs.cutPreview(j, amount))} spades</span>`;
  }

  // The jobs you have taken on, where the radio used to be.
  renderQuests() {
    const g = this.g, box = $('news-list');
    let html = '';
    for (const j of g.jobs.active) {
      if (j.plan === 'commission') continue;
      // An operation you have not signed a contract for is not yours to walk away from: it ends when the operation does.
      // Nor is the first job you are given when you arrive, or going to meet whoever runs the place.
      const fixed = ((j.type === 'defend' || j.type === 'defended') && j.plan !== 'vanguard') || j.intro || (j.type === 'visit' && j.leader);
      const stepped = !!(stepsOf(j) || contractSteps(j)), reward = j.reward ? `Reward: ${SP} ${fmt(j.reward)}${j.bonus && ITEMS[j.bonus] ? ` and ${ITEMS[j.bonus].name}` : ''}` : j.earned ? `Earned so far: ${SP} ${fmt(j.earned)}, paid at the end` : '';
      html += `<div class="job${stepped ? ' q' : ''}"><b>${j.title}</b>${stepped ? this.questSteps(j) : ''}<p>${j.desc}</p><span class="pay">${stepped ? reward : this.jobLine(j)}</span>${stepped ? '' : this.cutLine(j)}${fixed ? '' : `<button class="abandon" data-abandon="${j.id}">Abandon</button>`}</div>`;
    }
    box.innerHTML = html;
    // First click asks. Second click means it.
    box.querySelectorAll('[data-abandon]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.sure) {
        const j = g.jobs.active.find((a) => a.id === +b.dataset.abandon);
        if (j) g.jobs.abandon(j);
        this.renderQuests();
        return;
      }
      b.dataset.sure = '1';
      b.textContent = 'Really abandon?';
    }));
  }

  // --- Inventory ---------------------------------------------------------------------------------
  openInventory() {
    this.open('inventory', false);
    this.renderInventory();
    this.renderQuests();
  }

  // The inventory, Pip-Boy fashion: a tab for each kind of thing, its things listed big down the left, and whichever one is under the
  // pointer (or was last used) laid out in full on the right. Left and right arrows go from tab to tab.
  renderInventory(detail) {
    const P = this.g.player;
    const TABS = INV_TABS;
    const idsOf = (types) => Object.keys(P.inventory).filter((id) => types.includes(ITEMS[id]?.type)).sort((a, b) => WEAPON_ORDER.indexOf(a) - WEAPON_ORDER.indexOf(b) || ITEMS[a].name.localeCompare(ITEMS[b].name));
    // Something just used or picked: its own tab comes up.
    if (detail && ITEMS[detail]) { const t = TABS.find((q) => q[2].includes(ITEMS[detail].type)); if (t) this.invTab = t[0]; }
    if (!TABS.some((t) => t[0] === this.invTab)) this.invTab = 'weapons';
    const tabs = $('inv-tabs');
    tabs.innerHTML = '';
    for (const [key, name, types] of TABS) {
      const b = document.createElement('button');
      b.className = `inv-tab${key === this.invTab ? ' on' : ''}`;
      const n = idsOf(types).length;
      b.innerHTML = `${name}<small>${n}</small>`;
      b.addEventListener('click', () => { this.invTab = key; this.g.audio.simple('ui'); this.renderInventory(); });
      tabs.appendChild(b);
    }
    if (!this.invKeys) {
      this.invKeys = true;
      document.addEventListener('keydown', (e) => {
        if (this.modal !== 'inventory' || (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight')) return;
        const keys = ['weapons', 'building', 'apparel', 'aid', 'ammo', 'misc', 'junk'], k = keys.indexOf(this.invTab);
        this.invTab = keys[(k + (e.code === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
        this.g.audio.simple('ui');
        this.renderInventory();
        e.preventDefault();
      });
    }
    // The bag is a grid, and everything in it takes up the room it takes: a rifle is long, a vest is big, a bandage is one square. You
    // put things where you like by dragging them; where you put them is remembered. Anything new goes in the first gap that fits it.
    // The squares are sized to the room there is, so the nine columns always fill it across, with room kept for the scrollbar.
    const box = $('inv-list');
    // (The gutter for the scrollbar is always kept, so the squares stay the same size whether or not the bag is long enough to scroll.)
    box.classList.add('dz');
    const COLS = 9, GAP = 2, CELL = Math.max(34, Math.min(64, Math.floor((box.clientWidth - 24 - 12 - (COLS - 1) * GAP) / COLS))), STEP = CELL + GAP;
    box.innerHTML = '';
    box.classList.add('dz');
    const ids = idsOf(TABS.find((t) => t[0] === this.invTab)[2]);
    const sel = detail && ids.includes(detail) ? detail : ids.includes(this.invSel) ? this.invSel : ids[0];
    const pos = P.invPos || (P.invPos = {}), occ = [], at = {};
    const fits = (x, y, w, h, skip) => {
      if (x < 0 || y < 0 || x + w > COLS) return false;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const o = occ[yy * COLS + xx]; if (o && o !== skip) return false; }
      return true;
    };
    const take = (id, x, y, w, h) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) occ[yy * COLS + xx] = id; at[id] = [x, y]; };
    for (const id of ids) { const [w, h] = invSize(id), q = pos[id]; if (q && fits(q[0], q[1], w, h)) take(id, q[0], q[1], w, h); }
    for (const id of ids) {
      if (at[id]) continue;
      const [w, h] = invSize(id);
      find: for (let y = 0; y < 400; y++) for (let x = 0; x + w <= COLS; x++) if (fits(x, y, w, h)) { take(id, x, y, w, h); pos[id] = [x, y]; break find; }
    }
    let rows = 0;
    for (const id of ids) rows = Math.max(rows, at[id][1] + invSize(id)[1]);
    rows = Math.max(rows + 2, 8);
    const grid = document.createElement('div');
    grid.className = 'dz-grid';
    grid.style.width = `${COLS * STEP - GAP}px`; grid.style.height = `${rows * STEP - GAP}px`;
    let cells = '';
    for (let y = 0; y < rows; y++) for (let x = 0; x < COLS; x++) cells += `<i class="dz-cell" style="left:${x * STEP}px;top:${y * STEP}px;width:${CELL}px;height:${CELL}px"></i>`;
    grid.innerHTML = cells;
    box.appendChild(grid);
    const drop = document.createElement('div');
    drop.className = 'dz-drop';
    grid.appendChild(drop);
    for (const id of ids) {
      const it = ITEMS[id], n = P.count(id), [w, h] = invSize(id), [x, y] = at[id];
      const b = document.createElement('div');
      b.className = `dz-item${P.weapon === id || P.armor === id || P.head === id || (id === 'colours' && P.gearOn) ? ' eq' : ''}${id === sel ? ' sel' : ''}`;
      b.style.left = `${x * STEP}px`; b.style.top = `${y * STEP}px`; b.style.width = `${w * STEP - GAP}px`; b.style.height = `${h * STEP - GAP}px`;
      const qty = it.type === 'gun' ? `${P.mags[id] ?? 0}/${it.mag}` : it.type === 'block' && P.freeBuild() ? '&infin;' : n > 1 ? `${n}` : '';
      if (h === 1) b.classList.add('flat');
      // A block fills its square: the swatch alone, cropped out of the wide icon.
      if (it.type === 'block') b.classList.add('blk');
      b.innerHTML = `<span class="q">${qty}</span>${it.type === 'block' ? iconFor(id).replace('viewBox="0 0 32 16"', 'viewBox="10 2 12 12"') : iconFor(id)}${w > 1 && h > 1 ? `<span class="n">${it.name}</span>` : ''}`;
      b.addEventListener('mouseenter', () => { this.invSel = id; for (const o of grid.querySelectorAll('.dz-item.sel')) o.classList.remove('sel'); b.classList.add('sel'); this.itemDetail('inv-detail', id); });
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (it.type === 'papers' || it.type === 'keys') { this.toast('You are keeping those.'); return; }
        if (P.remove(id, 1)) { this.g.addPickup(P.x, P.y + .5, P.z, { id, count: 1 }); this.renderInventory(id); }
      });
      // Pressed and let go where it was: used or put on. Pressed and moved: picked up, and set down wherever it is let go, if it fits there.
      b.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY;
        let moving = false, tx = x, ty = y, ok = true, binned = false;
        const bin = $('inv-trash');
        const move = (ev) => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy;
          if (!moving && Math.hypot(dx, dy) < 5) return;
          moving = true;
          b.classList.add('drag');
          b.style.transform = `translate(${dx}px, ${dy}px)`;
          tx = Math.round(x + dx / STEP); ty = Math.round(y + dy / STEP);
          ok = fits(tx, ty, w, h, id) && ty + h <= rows;
          drop.className = `dz-drop on ${ok ? 'ok' : 'bad'}`;
          drop.style.left = `${tx * STEP}px`; drop.style.top = `${ty * STEP}px`; drop.style.width = `${w * STEP - GAP}px`; drop.style.height = `${h * STEP - GAP}px`;
          // Over the bin: let go and the whole stack goes.
          const r = bin && bin.getBoundingClientRect();
          binned = !!r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
          if (bin) bin.classList.toggle('hot', binned);
          if (binned) drop.className = 'dz-drop';
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          if (!moving) { P.useItem(id); this.renderInventory(id); return; }
          if (bin) bin.classList.remove('hot');
          if (binned) {
            if (it.type === 'papers' || it.type === 'keys') this.toast('You are keeping those.');
            else if (id === P.weapon || id === P.armor) this.toast('Take it off before you throw it away.');
            else { const n = P.count(id); P.remove(id, n); delete pos[id]; this.g.audio.simple('ui'); this.toast(`Threw away ${n > 1 ? `${n.toLocaleString('en-US')} × ` : ''}${it.name}.`); this.renderInventory(); return; }
            this.renderInventory(id); return;
          }
          if (ok) { pos[id] = [tx, ty]; this.g.audio.simple('ui'); }
          this.renderInventory(id);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      grid.appendChild(b);
    }
    this.invSel = sel;
    if (sel) this.itemDetail('inv-detail', sel); else $('inv-detail').innerHTML = '';
    $('inv-sum').textContent = `${P.carryWeight().toFixed(1)} / ${P.carryCap()} kg    ${SP} ${fmt(P.scrip)}`;
    const A = P.armor ? ITEMS[P.armor] : null;
    // You, as a figure: white when you are well, going red as you are hurt and sickly green as the infection takes hold. Armour shows as
    // an outline round it.
    const hurt = Math.pow(Math.min(1, Math.max(0, (70 - P.health) / 60)), 1.3), sick = Math.min(1, Math.max(0, P.infection / 100));
    const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const col = mix(mix([236, 232, 222], [128, 196, 92], sick), [214, 58, 46], hurt);
    const fill = `rgb(${col.join(',')})`, edge = A ? '#c8453a' : 'none';
    // Head, body, the arms the length of the body, and the legs: the same two-unit gap between every part of it.
    const parts = [[14, 2, 12, 12], [11, 16, 18, 24], [3, 16, 6, 24], [31, 16, 6, 24], [11, 42, 8, 30], [21, 42, 8, 30]];
    $('inv-stats').innerHTML = `<svg viewBox="1 0 38 74" class="figure" aria-hidden="true">${parts.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${edge}" stroke-width="${A ? 1 : 0}"/>`).join('')}</svg>`;
  }

  itemDetail(host, id) {
    const it = ITEMS[id];
    if (!it) return;
    const P = this.g.player;
    // In the inventory: the name big, what it is in a line, and its figures in a table.
    if (host === 'inv-detail') {
      const rows = [];
      if (it.type === 'gun') rows.push(['Damage', `${it.pellets ? `${it.pellets} x ` : ''}${it.dmg || 'blast'}`], ['Fire rate', `${Math.round(60 / it.rate)} rpm`], ['Magazine', `${P.mags[id] ?? 0} / ${it.mag}`], ['Ammo', `${ITEMS[it.ammo].name} (${P.count(it.ammo)})`], ['Range', `${it.range} m`]);
      if (it.type === 'melee') rows.push(['Damage', it.dmg], ['Hits', it.cleave], ['Block damage', it.blockDmg]);
      if (it.type === 'armor') rows.push(['Protection', `${Math.round((it.armor || 0) * 100)}%`]);
      if (it.heal) rows.push(['Health', `+${it.heal}`]);
      if (it.food) rows.push(['Food', `+${it.food}`]);
      if (it.stim) rows.push(['Sprint', `${it.stim} s`]);
      rows.push(['Weight', it.weight ? `${it.weight} kg` : '-'], ['Value', `${SP} ${fmt(it.value || 0)}`]);
      if (P.count(id) > 1) rows.push(['Carrying', `${P.count(id)}`]);
      $(host).innerHTML = `<div class="dt">${it.name}</div><p class="dd">${it.desc || ''}</p><table>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
      return;
    }
    const parts = [];
    if (it.type === 'gun') parts.push(`${it.pellets ? `${it.pellets} x ` : ''}${it.dmg || 'blast'} damage`, `${Math.round(60 / it.rate)} rpm`, `${it.mag} rounds`, `${ITEMS[it.ammo].name}`);
    if (it.type === 'melee') parts.push(`${it.dmg} damage`, `hits ${it.cleave}`, `${it.blockDmg} block damage`);
    if (it.weight) parts.push(`${it.weight} kg`);
    $(host).innerHTML = `<b>${it.name}</b><br>${it.desc}<br><span class="mono" style="font-size:12px">${parts.join(' / ')}</span>`;
  }

  // --- Trade ------------------------------------------------------------------------------------------
  // Your standing with this trader's camp sets their prices.
  tradeStanding() {
    const n = this.tradeNpc, D = this.g.dialogue;
    return n && n.camp >= 0 ? D.standing(n.camp) : this.g.player.rep;
  }

  priceBuy(id) {
    const mod = (1.3 - Math.max(-30, Math.min(60, this.tradeStanding())) * .005);
    return Math.max(1, Math.ceil(ITEMS[id].value * mod));
  }

  priceSell(id, role) {
    const it = ITEMS[id];
    if (it.type === 'block' || it.type === 'papers' || it.type === 'keys') return 0;
    const bonus = role === 'junk' && it.type === 'junk' ? 1.45 : 1;
    const mod = (.42 + Math.max(-30, Math.min(60, this.tradeStanding())) * .003) * bonus;
    return Math.max(1, Math.floor(it.value * mod));
  }

  openTrade(npc) {
    this.tradeNpc = npc;
    this.open('trade', false);
    this.renderTrade();
  }

  // Trading, laid out like the bag: your things in a grid on the left, theirs on the right, each the size it is in the bag, with what it
  // goes for in its corner. Click to trade a lot (Shift for ten), or drag it across to the other side. Tabs along the top as in the bag.
  renderTrade() {
    const g = this.g, P = g.player, n = this.tradeNpc;
    const role = n.role || 'general';
    const stock = g.npcs.stockFor(n.camp, role, n.stockKey);
    $('trade-title').textContent = `${n.name}, ${n.title && n.part ? n.title : ROLES[role].title}`;
    $('trade-sum').textContent = `${SP} ${fmt(P.scrip)}    ${P.carryWeight().toFixed(1)} / ${P.carryCap()} kg`;
    const TABS = [['all', 'All', null], ...INV_TABS];
    if (!TABS.some((t) => t[0] === this.tradeTab)) this.tradeTab = 'all';
    const types = TABS.find((t) => t[0] === this.tradeTab)[2];
    const inTab = (id) => !types || types.includes(ITEMS[id].type);
    const order = (a, b) => ITEMS[a].type.localeCompare(ITEMS[b].type) || ITEMS[b].value - ITEMS[a].value;
    const tabs = $('trade-tabs');
    tabs.innerHTML = '';
    for (const [key, name] of TABS) {
      const b = document.createElement('button');
      b.className = `inv-tab${key === this.tradeTab ? ' on' : ''}`;
      b.textContent = name;
      b.addEventListener('click', () => { this.tradeTab = key; this.g.audio.simple('ui'); this.renderTrade(); });
      tabs.appendChild(b);
    }
    if (!this.tradeKeys && !this.remote) {
      this.tradeKeys = true;
      document.addEventListener('keydown', (e) => {
        if (this.modal !== 'trade' || (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') || !this.tradeNpc || (this.g.coopHub && this.g.coopHub.talkingRemote)) return;
        const keys = ['all', ...INV_TABS.map((t) => t[0])], k = keys.indexOf(this.tradeTab);
        this.tradeTab = keys[(k + (e.code === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
        this.g.audio.simple('ui');
        this.renderTrade();
        e.preventDefault();
      });
    }
    const buy = $('trade-buy'), sell = $('trade-sell');
    const theirs = Object.keys(stock).filter((id) => stock[id] > 0 && ITEMS[id] && inTab(id)).sort(order).map((id) => {
      const price = this.priceBuy(id), lot = ITEMS[id].bundle || 1;
      // The good stuff goes to people the camp knows, unless you started out as someone they would know already.
      const need = n.camp >= 0 && P.loadout !== 'veteran' ? (TRUST_LOCK[id] || 0) : 0;
      const locked = need > g.dialogue.standing(n.camp) ? `Only for people who are ${standingName(need)} here` : '';
      return { id, count: stock[id], price, lot, locked };
    });
    const mine = Object.keys(P.inventory).filter((id) => ITEMS[id] && inTab(id) && this.priceSell(id, role) > 0).sort(order).map((id) => (
      { id, count: P.count(id), price: this.priceSell(id, role), lot: ITEMS[id].bundle || 1, eq: P.weapon === id || P.armor === id }));
    const doBuy = (id, k) => this.buy(id, (ITEMS[id].bundle || 1) * k, stock);
    const doSell = (id, k) => this.sell(id, (ITEMS[id].bundle || 1) * k, stock, role);
    this.tradeGrid(sell, buy, 'Your goods', mine, doSell, 'Nothing they would buy.');
    this.tradeGrid(buy, sell, 'For sale', theirs, doBuy, 'Sold out until tomorrow.');
  }

  // One side of the trade, as a grid. Every square is a button, so a guest's screen, copied over from the host's, works the same.
  tradeGrid(box, other, title, entries, act, none) {
    const COLS = 8, GAP = 2, w0 = box.clientWidth || 440;
    const CELL = Math.max(34, Math.min(60, Math.floor((w0 - 24 - 12 - (COLS - 1) * GAP) / COLS))), STEP = CELL + GAP;
    box.classList.add('dz');
    box.innerHTML = `<div class="list-title">${title}</div>`;
    if (!entries.length) { box.insertAdjacentHTML('beforeend', `<div class="dz-none">${none}</div>`); return; }
    const occ = [], at = {};
    const fits = (x, y, w, h) => {
      if (x + w > COLS) return false;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (occ[yy * COLS + xx]) return false;
      return true;
    };
    let rows = 0;
    for (const e of entries) {
      const [w, h] = invSize(e.id);
      find: for (let y = 0; y < 400; y++) for (let x = 0; x + w <= COLS; x++) if (fits(x, y, w, h)) {
        for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) occ[yy * COLS + xx] = e.id;
        at[e.id] = [x, y];
        rows = Math.max(rows, y + h);
        break find;
      }
    }
    rows = Math.max(rows + 1, 6);
    const grid = document.createElement('div');
    grid.className = 'dz-grid';
    grid.style.width = `${COLS * STEP - GAP}px`; grid.style.height = `${rows * STEP - GAP}px`;
    let cells = '';
    for (let y = 0; y < rows; y++) for (let x = 0; x < COLS; x++) cells += `<i class="dz-cell" style="left:${x * STEP}px;top:${y * STEP}px;width:${CELL}px;height:${CELL}px"></i>`;
    grid.innerHTML = cells;
    box.appendChild(grid);
    for (const e of entries) {
      const it = ITEMS[e.id], [w, h] = invSize(e.id), [x, y] = at[e.id];
      const b = document.createElement('button');
      b.className = `dz-item${e.eq ? ' eq' : ''}${e.locked ? ' locked' : ''}${h === 1 ? ' flat' : ''}${it.type === 'block' ? ' blk' : ''}`;
      b.style.left = `${x * STEP}px`; b.style.top = `${y * STEP}px`; b.style.width = `${w * STEP - GAP}px`; b.style.height = `${h * STEP - GAP}px`;
      const cost = `${e.lot > 1 ? `${e.lot} for ` : ''}${SP} ${fmt(e.price * e.lot)}`;
      b.title = `${it.name}${e.count > 1 ? ` x${e.count}` : ''}: ${e.locked || cost}`;
      if (e.locked) b.disabled = true;
      b.innerHTML = `${e.count > 1 ? `<span class="q">${e.count}</span>` : ''}${it.type === 'block' ? iconFor(e.id).replace('viewBox="0 0 32 16"', 'viewBox="10 2 12 12"') : iconFor(e.id)}<span class="p">${e.locked ? 'Locked' : `${SP}${fmt(e.price * e.lot)}`}</span>`;
      b.addEventListener('mouseenter', () => { this.itemDetail('trade-detail', e.id); $('trade-detail').insertAdjacentHTML('beforeend', `<br><span class="mono" style="color:var(--amber)">${e.locked || cost}</span>`); });
      b.addEventListener('click', (ev) => { if (performance.now() - (this.tradeDragAt || 0) < 250) return; act(e.id, ev.shiftKey ? 10 : 1); });
      // Picked up and carried over to the other side: traded, the same as a click.
      b.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 || e.locked) return;
        const sx = ev.clientX, sy = ev.clientY;
        let moving = false, over = false;
        const move = (m) => {
          const dx = m.clientX - sx, dy = m.clientY - sy;
          if (!moving && Math.hypot(dx, dy) < 6) return;
          moving = true;
          b.classList.add('drag');
          b.style.transform = `translate(${dx}px, ${dy}px)`;
          const r = other.getBoundingClientRect();
          over = m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom;
          other.classList.toggle('dz-over', over);
        };
        const up = (u) => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          other.classList.remove('dz-over');
          if (!moving) return;
          this.tradeDragAt = performance.now();
          b.classList.remove('drag');
          b.style.transform = '';
          if (over) act(e.id, u.shiftKey ? 10 : 1);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      grid.appendChild(b);
    }
  }

  buy(id, amount, stock) {
    const P = this.g.player;
    const take = Math.min(amount, stock[id]);
    const price = this.priceBuy(id);
    const can = Math.min(take, Math.floor(P.scrip / price));
    if (can <= 0) { this.g.audio.simple('bonk'); this.toast('Not enough spades', 'bad'); return; }
    P.scrip -= can * price;
    P.gain(id, can);
    stock[id] -= can;
    if (ITEMS[id].type === 'keys') {
      for (let i = 0; i < can; i++) this.g.bikes.deliver(this.tradeNpc);
      this.toast(this.tradeNpc && this.tradeNpc.mech ? 'It is yours: the one standing in the yard, tank full.' : 'It is out in the street in front of the garage.');
    }
    this.g.audio.simple('coin');
    this.renderTrade();
  }

  sell(id, amount, stock, role) {
    const P = this.g.player;
    const n = P.remove(id, amount);
    if (!n) return;
    P.scrip += n * this.priceSell(id, role);
    stock[id] = (stock[id] || 0) + n;
    this.g.audio.simple('coin');
    this.renderTrade();
  }

  // --- Dialogue --------------------------------------------------------------------------------------------
  openDialog(npc) {
    const g = this.g;
    this.dlgNpc = npc;
    document.body.classList.add('talking');
    this.open('dialog', false);
    this.heard(npc);
    try {
      this.say(g.dialogue.greeting(npc));
      this.renderOptions();
    } catch (e) {
      // Whatever went wrong in there, the way out is always on the screen.
      console.error('[dialogue]', e);
      $('dlg-opts').innerHTML = '';
      this.optionButton('Leave', () => g.resume(), 'seen');
    }
  }

  // A recorded line from them, as you start talking. The blips of the words typing out wait until it is over.
  heard(npc) {
    const seconds = this.g.campAudio?.voices.answer(this.g, npc) || 0;
    if (seconds) this.sylAt = performance.now() + seconds * 1000;
  }

  backToDialog() {
    document.body.classList.add('talking');
    this.open('dialog', false);
    this.say(this.smallTalk());
    this.renderOptions();
  }

  // Lines type out, as if spoken. Any key or click finishes the line.
  // Spoken, a letter at a time, each letter a little blip in the speaker's own voice: higher or lower, the same every time you talk
  // to them. Only in conversation; what people say over their heads as you pass is silent.
  say(text) {
    text = fillPlaces(this.g, text, this.dlgNpc);
    const el = $('dlg-text');
    clearInterval(this.typeTimer);
    this.typeFull = text;
    const n = this.dlgNpc, g = this.g;
    if (n) this.voiceOf(n);
    let i = 0;
    el.textContent = '';
    this.typeTimer = setInterval(() => {
      i += 1;
      el.textContent = text.slice(0, i);
      const ch = text[i - 1];
      if (n && this.sylStart(text, i, .13, (performance.now() - (this.sylAt || 0)) / 1000)) { this.sylAt = performance.now(); g.audio.voice(n.voice, ch); }
      // A beat at the end of a sentence.
      if (ch === '.' || ch === '?' || ch === '!') { clearInterval(this.typeTimer); this.typeTimer = setTimeout(() => this.resumeType(text, i, el), 140); return; }
      if (i >= text.length) { clearInterval(this.typeTimer); this.typeTimer = null; }
    }, 22);
  }

  resumeType(text, from, el) {
    if (this.typeFull !== text || from >= text.length) { this.typeTimer = null; return; }
    const n = this.dlgNpc, g = this.g;
    let i = from;
    this.typeTimer = setInterval(() => {
      i += 1;
      el.textContent = text.slice(0, i);
      const ch = text[i - 1];
      if (n && this.sylStart(text, i, .13, (performance.now() - (this.sylAt || 0)) / 1000)) { this.sylAt = performance.now(); g.audio.voice(this.voiceOf(n), ch); }
      if ((ch === '.' || ch === '?' || ch === '!') && i < text.length) { clearInterval(this.typeTimer); this.typeTimer = setTimeout(() => this.resumeType(text, i, el), 140); return; }
      if (i >= text.length) { clearInterval(this.typeTimer); this.typeTimer = null; }
    }, 22);
  }

  finishLine() {
    if (!this.typeTimer) return;
    clearInterval(this.typeTimer);
    clearTimeout(this.typeTimer);
    this.typeTimer = null;
    $('dlg-text').textContent = this.typeFull;
  }

  setHeader(n) {
    const g = this.g;
    const camp = n.camp >= 0 ? g.layout.camps[n.camp] : null;
    $('dlg-name').textContent = n.name;
    { const where = camp ? camp.name : n.campName; $('dlg-role').textContent = [n.title, where && !(n.title || '').includes(where) ? where : null].filter(Boolean).join(', '); }
    if (n.camp >= 0) {
      const v = g.dialogue.standing(n.camp);
      $('dlg-standing').textContent = `Standing: ${standingName(v)}`;
    } else $('dlg-standing').textContent = '';
  }

  optionButton(label, fn, cls = '', off = false) {
    const opts = $('dlg-opts');
    const b = document.createElement('button');
    const n = opts.children.length + 1;
    b.className = off ? 'off' : cls;
    b.innerHTML = `<span class="kbd">${n}</span> ${label}`;
    if (off) b.disabled = true;
    else b.addEventListener('click', () => { this.finishLine(); fn(); });
    opts.appendChild(b);
    return b;
  }

  // Everything there is to say, in one numbered list, Fallout fashion, the way out last. Up and down to pick, Enter to say it, or its
  // number.
  setChoices(list, back) {
    const box = $('dlg-opts');
    box.innerHTML = '';
    this.dlgSel = -1;
    for (const c of list) this.optionButton(c.label, c.fn, c.cls || '', !!c.off);
    if (back) this.optionButton(back.label, back.fn, 'seen');
  }

  // Up and down through what there is to say.
  moveChoice(d) {
    const opts = [...$('dlg-opts').children].filter((b) => !b.disabled);
    if (!opts.length) return;
    const all = [...$('dlg-opts').children];
    let k = opts.indexOf(all[this.dlgSel]);
    k = k < 0 ? (d > 0 ? 0 : opts.length - 1) : (k + d + opts.length) % opts.length;
    for (const b of all) b.classList.remove('sel');
    opts[k].classList.add('sel');
    opts[k].scrollIntoView({ block: 'nearest' });
    this.dlgSel = all.indexOf(opts[k]);
  }

  renderOptions(thread) {
    const g = this.g, P = g.player, n = this.dlgNpc;
    this.setHeader(n);
    this.hideContractPage();
    $('dlg-jobs').innerHTML = '';
    const owedTo = n.kind === 'follower' ? -1 : n.camp >= 0 ? n.camp : n.factionId ? n.factionId - 1 : -1;
    const leave = { label: 'Goodbye.', fn: () => g.resume() };
    if (owedTo >= 0 && g.npcs.owesBail(owedTo) && (g.npcs.hostileCamp(owedTo) || n.kind === 'clerk' || n.kind === 'roamer')) {
      const list = [];
      if (n.kind === 'clerk' || n.kind === 'roamer') {
        const bail = g.npcs.bailFor(owedTo), wait = g.npcs.bailWait(owedTo);
        if (g.npcs.banned(owedTo)) list.push({ label: 'There is no bail for what you did.', off: true });
        else if (wait > 0) list.push({ label: `Pay my bail (not for another ${Math.ceil(wait / 60)} min)`, off: true });
        else list.push({ label: `Pay my bail (${bail} spades)`, cls: 'quest', fn: () => {
          if (P.scrip < bail) { this.toast('Not enough spades', 'bad'); return; }
          g.npcs.payBail(owedTo);
          this.say(n.kind === 'clerk' ? 'Fine. It is in the book. Everybody gets one of these. Do not make me regret it.' : `That squares it. Word will reach ${g.layout.camps[owedTo].name} before you do.`);
          this.renderOptions();
        } });
      }
      this.setChoices(list, leave);
      return;
    }
    if (thread) { this.talkMenu(thread); return; }
    if (n.kind === 'clerk') {
      if (!g.jobs.active.some((a) => a.type === 'visit' && a.leader)) g.jobs.visited();
      this.setChoices(this.clerkRoot(n), leave);
      return;
    }

    const topics = g.dialogue.topics(n);
    const isWork = (t) => t.job || t.pay;
    const isDeed = (t) => t.recruit || t.hire || t.dismiss || t.home || t.food || t.give || t.scrip || t.rest;
    // What they are for comes first, one key away. Chatting is what is left after that.
    const root = this.actionsFor(n, topics.filter(isDeed), topics.some(isWork));
    root.push({ label: 'There is something I wanted to ask you.', fn: () => this.talkMenu() });
    this.setChoices(root, leave);
  }

  // Everything you can do with this person, as opposed to say to them. Most useful first.
  actionsFor(n, deeds, hasWork) {
    const g = this.g, P = g.player;
    const list = [];
    if (n.doctor) list.push(this.treatment(n));
    if (n.role) list.push({ label: n.doctor ? '[Trade] I need some medicine.' : '[Trade] Let me see what you have.', cls: 'primary', fn: () => this.openTrade(n) });
    if (n.role === 'mechanic') list.push(this.refuel(n));
    // Anyone working a contract for the camp gets a box from the traders, once a day.
    if (n.role && !n.doctor && n.camp >= 0 && g.jobs.perkFree(n.camp, 'box')) list.push({ label: 'Contract supplies (free today)', cls: 'quest', fn: () => {
      g.jobs.usePerk(n.camp, 'box');
      const got = g.jobs.supplyBox();
      g.audio.simple('crate');
      this.say(`Settlement's paying. ${got.join(', ')}. Same again tomorrow, if you are still on the books.`);
      this.renderOptions();
    } });
    if (n.kind !== 'clerk' && hasWork) list.push({ label: 'A personal matter', cls: 'quest', fn: () => this.workMenu() });
    // Asked face to face: being paid back for what they asked of you, or asking whether they need a hand at all.
    const J = g.jobs, theirs = J.givenBy(n), word = (list) => list[[...String(n.personaId)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % list.length];
    if (theirs && theirs.status === 'done' && theirs.payAt === 'giver' && !theirs.giverGone) {
      const [ask, reply] = word(DONE);
      list.unshift({ label: ask, cls: 'quest', fn: () => { $('dlg-jobs').innerHTML = ''; J.turnIn(theirs); this.say(reply); this.renderOptions(); } });
    } else if (!theirs && J.introDone() && J.mayAsk(n) && !J.askedToday(n)) list.push({ label: word(ASK_HELP), cls: 'quest', fn: () => this.askHelp(n) });
    // A new arrival's first conversation with whoever runs the place.
    const intro = n.kind === 'boss' && g.jobs.active.find((a) => a.type === 'visit' && a.leader && a.campId === n.camp);
    if (intro) list.unshift({ label: 'I\'m new here', cls: 'quest', fn: () => {
      // First the job. Then, once you have said you will do it, what you will need to do it with.
      const c = g.layout.camps[n.camp];
      const job = g.jobs.leaderJob(c);
      $('dlg-jobs').innerHTML = '';
      this.say(job.desc);
      this.setChoices([{ label: 'Understood.', cls: 'primary', fn: () => {
        const got = P.takeKit();
        if (!got.length) { g.resume(); return; }
        g.audio.simple('crate');
        this.say(`One more thing. You came in with nothing, and you are no use to me like that. Take this: ${got.join(', ')}.`);
        this.setChoices([{ label: 'Thanks.', cls: 'primary', fn: () => g.resume() }], null);
      } }], null);
    } });
    if (n.kind === 'boss' && P.home !== n.camp && g.campSim.state[n.camp].status === 'holding' && g.npcs.admitted(n.camp)) {
      list.push({ label: 'Ask to join', cls: 'primary', fn: () => {
        const homeless = P.home < 0 || g.campSim.state[P.home].status !== 'holding';
        if (g.dialogue.standing(n.camp) < (homeless ? -5 : 10)) { this.say(homeless ? 'Not after what you did here. Square things with us first.' : 'You have people of your own. Do some work for us and ask me again.'); return; }
        g.npcs.join(n.camp);
        this.say(homeless ? 'Then you are one of ours now. Find a bunk, there are more of them free than I would like. We will need you on that wall.' : 'All right. You are one of ours. Find a bunk, and get on the wall when the horn goes.');
        this.renderOptions();
      } });
    }
    const papers = n.kind === 'roamer' && n.factionId ? n.factionId - 1 : -1;
    if (papers >= 0 && !g.npcs.admitted(papers)) {
      const fee = g.npcs.citizenFee(papers);
      list.push({ label: `Buy citizenship (${fee.toLocaleString('en-US')} spades)`, cls: 'quest', fn: () => {
        if (g.dialogue.standing(papers) < -5) { this.say('Not with your name, you are not. Square things with them first.'); return; }
        if (P.scrip < fee) { this.say(`${fee.toLocaleString('en-US')}. Exactly that, and not a coin less. Come back when you have got it.`); return; }
        g.npcs.buyCitizenship(papers);
        this.say(`Okay. I will radio your name in, and the gate will open for you from now on. That is good until the day you die, and not a day after.`);
        this.renderOptions();
      } });
    }
    if (n.kind === 'boss') {
      // Your ammunition can keep their guns firing.
      const spare = ['ammo_rifle', 'ammo_pistol', 'ammo_shell'].find((id) => P.count(id) >= 30);
      if (spare && g.campSim.state[n.camp].ammo < 90) {
        list.push({ label: `Give 30 ${ITEMS[spare].name}`, cls: 'quest', fn: () => {
          P.remove(spare, 30);
          const S = g.campSim.state[n.camp];
          S.ammo = Math.min(100, S.ammo + 12);
          g.dialogue.addStanding(n.camp, 2);
          g.audio.simple('crate');
          this.say(`That helps. We are at ${Math.round(S.ammo)} percent now. People will remember this.`);
          this.renderOptions();
        } });
      }
    }
    for (const t of deeds) list.push(this.topicChoice(n, t, () => this.renderOptions()));
    return list;
  }

  // Patching people up is the job. It costs what the supplies cost, and less if they know you.
  // The mechanic fills whatever bike you have brought round to the garage, by the litre.
  refuel(n) {
    const g = this.g, P = g.player;
    const bike = g.bikes.needingFuel(n.x, n.z)[0];
    if (!bike) return { label: 'Fill up a motorbike', cls: 'seen', fn: () => this.say('Fill up what? Bring it round the front where I can get the can to it.') };
    const fee = Math.max(8, Math.ceil((1 - bike.fuel) * 140));
    return { label: `Fill up the motorbike (${fee} spades)`, cls: 'primary', fn: () => {
      if (P.scrip < fee) { this.say(`That is ${fee} for a full tank. Petrol does not grow on trees. Nothing grows on trees any more.`); return; }
      P.scrip -= fee;
      bike.fuel = 1;
      bike.dryTold = false;
      g.audio.simple('coin');
      this.say(((l) => l[Math.floor(Math.random() * l.length)])(['There. Full. Try not to run it dry out in the middle of nowhere, I am not coming to get you.', 'Brim full. It drinks, that one. Go easy on the throttle if you want it to last.', 'Done. Do not tell anyone where I keep the cans.']));
      this.renderOptions();
    } };
  }

  treatment(n) {
    const g = this.g, P = g.player;
    const v = g.dialogue.standing(n.camp), hurt = 100 - P.health, bad = P.infection;
    const fee = Math.ceil((hurt * .7 + bad * 1.1) * (v >= 25 ? .6 : v >= 10 ? .8 : 1));
    if (hurt < 1 && bad < 1) return { label: 'Check me over', cls: 'seen', fn: () => this.say('You are fine. Better than most who come through here. Go on, I have people waiting.') };
    // On contract here: once a day, the camp pays for it.
    const free = g.jobs.perkFree(n.camp, 'doc');
    return { label: free ? 'Treat me (free today, on contract)' : `Treat me (${fee} spades)`, cls: 'primary', fn: () => {
      if (free) {
        g.jobs.usePerk(n.camp, 'doc');
        P.health = 100;
        P.infection = 0;
        g.audio.simple('crate');
        this.say('You are on the books, so this one is on the settlement. Once a day, mind. After that you pay like everyone else.');
        this.renderOptions();
        return;
      }
      if (P.scrip < fee) { this.say(`I need ${fee} for the supplies, and I know what you are going to say. I cannot run this place on promises.`); return; }
      P.scrip -= fee;
      P.health = 100;
      P.infection = 0;
      g.audio.simple('crate');
      this.say(bad > 5 ? 'That should stop the infection for now. Keep it clean. You were closer than you think.' : 'There. Stitched and cleaned. Try to keep your insides inside for a few days.');
      this.renderOptions();
    } };
  }

  topicChoice(n, t, after) {
    const g = this.g, P = g.player;
    const seen = n.part && P.dlg.flags[`seen_${n.part.id}_${t.id}`];
    return { label: t.ask, cls: t.recruit || t.hire || t.food || t.dismiss || t.home ? 'quest' : seen ? 'seen' : (t.job || t.pay ? 'quest' : ''), fn: () => {
      const r = g.dialogue.choose(n, t);
      this.say(r.text);
      remember(g,n,t,this.typeFull);
      // Said yes to coming along, or agreed to head home: that is the conversation over. One key and you are on your way.
      if (((t.recruit || t.hire) && n.kind === 'follower') || t.dismiss || t.home) {
        this.setChoices([{ label: t.dismiss || t.home ? 'Take care.' : 'Let\'s go.', cls: 'primary', fn: () => g.resume() }], null);
        return;
      }
      if (r.then) this.talkMenu(r.then); else after();
    } };
  }

  talkMenu(thread) {
    const g = this.g, n = this.dlgNpc;
    const isDeed = (t) => t.recruit || t.hire || t.dismiss || t.home || t.food || t.give || t.scrip || t.rest;
    const topics = g.dialogue.topics(n, thread).filter((t) => thread || !(t.job || t.pay || isDeed(t)));
    const list = topics.map((t) => this.topicChoice(n, t, () => this.talkMenu()));
    if (!thread) {
      if (n.kind === 'boss') {
        // What a leader is for now: how the place works, and how it is doing.
        const c = g.layout.camps[n.camp], side = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(Math.atan2(c.clerk.doorX - n.x, -(c.clerk.doorZ - n.z)) / (Math.PI / 4) + 8) % 8];
        const clerk = g.campSim.state[n.camp].clerkName;
        list.push({ label: 'Where do I find work?', cls: 'seen', fn: () => { this.say(`The Town Hall, ${c.key === 'garvey' ? `the church ${side} of the square` : `${c.hallName || 'the hall'}, ${side} of here on the square`}. ${clerk} keeps the board and pays out. I do not hand out work myself. I would never get anything else done.`); this.talkMenu(); } });
        list.push({ label: 'What is an operation?', cls: 'seen', fn: () => { this.say(`When a big attack is coming we give it a name, because it will not be over by morning. It can run for days. Anyone who fights gets a little for each kill if we hold. If you want more, sign a contract at the Town Hall. The board goes up before it starts, and you can sign on partway through too. An operation contract pays well, but there is a quota to meet every day: miss it and they dock you, miss it three times and you are off the job with nothing. Patrol means walking the outside of the wall once a day for three days, and a night shift means three nights in a row with a quota. Miss one of those and the contract is over. If we fall, nobody collects what they are still owed.`); this.talkMenu(); } });
        list.push({ label: 'How is the wall holding?', cls: 'seen', fn: () => { this.say(g.campSim.report(n.camp)); this.talkMenu(); } });
      }
      if (!n.kid) list.push({ label: 'Heard anything?', cls: 'seen', fn: () => { this.say(g.npcs.rumor(n)); this.talkMenu(); } });
    }
    this.setChoices(list, thread
      ? { label: 'Something else', fn: () => { this.say(this.smallTalk()); this.talkMenu(); } }
      : { label: 'Let us talk about something else.', fn: () => { this.say(this.smallTalk()); this.renderOptions(); } });
  }

  // Three things you come to a town hall for, always in the same place.
  clerkRoot(n) {
    const g = this.g, reports = g.jobs.reportsFor(n), total = reports.reduce((a, j) => a + (j.reward || 0), 0), docked = reports.find((j) => j.fullPay > j.reward);
    if (!g.jobs.introDone()) {
      const lead = LORE[g.layout.camps[n.camp].key].cast.find((m) => m.role === 'leader');
      const intro = g.jobs.active.find((a) => a.intro && a.campId === n.camp);
      return [
        { label: `Contracts (see ${lead ? lead.name.split(' ')[0] : 'the leader'} first)`, off: true },
        { label: reports.length ? `Accept rewards (+${SP} ${fmt(total)})` : 'Accept rewards', cls: 'quest', off: !reports.length, fn: () => {
          for (const j of reports) g.jobs.turnIn(j);
          this.say(intro ? 'That is the approach clear. Good. You are on the books now. Ask around: people here will have work for you, and I have contracts.' : 'You are on the books now. Ask around for work. I have contracts, too.');
          this.renderOptions();
        } },
      ];
    }
    return [
      { label: 'Contracts', cls: 'quest', fn: () => this.contractsMenu(n) },
      { label: 'Who needs a hand around here?', fn: () => { this.say(this.whoNeedsHelp(n.camp)); this.renderOptions(); } },
      ...this.earlyChoice(n),
      { label: reports.length ? `Accept rewards (+${SP} ${fmt(total)}${docked ? ', docked' : ''})` : 'Accept rewards', cls: 'quest', off: !reports.length, fn: () => {
        const stood = reports.some((j) => j.type === 'defended');
        for (const j of reports) g.jobs.turnIn(j);
        this.say(docked ? `Missed quotas docked your pay. ${SP} ${fmt(docked.reward)} of the ${SP} ${fmt(docked.fullPay)} it would have been. It is all in the book.` : stood ? 'You were on the wall when it counted, and it is all in the book. Here. You earned every one.' : 'Good work. That is what people here eat on.');
        this.renderOptions();
      } },
    ];
  }

  // Settling an operation contract before it is over, for less than it is worth. Only offered once it has run long.
  earlyChoice(n) {
    const g = this.g, e = g.jobs.earlyPayout(n.camp);
    if (!e) return [];
    if (e.locked) return [{ label: 'Early payout (meet today\'s quota first)', off: true }];
    return [{ label: `Early payout (+${SP} ${fmt(e.pay)}, ${Math.round(e.cut * 100)}% cut from ${SP} ${fmt(e.full)})`, cls: 'quest', fn: () => {
      const op = g.campSim.state[n.camp].op, paid = g.jobs.takeEarlyPayout(n.camp);
      if (!paid) { this.renderOptions(); return; }
      this.say(`It was meant to be over ${e.over === 1 ? 'yesterday' : `${e.over} days ago`}, and I would rather pay you now than owe you later. ${SP} ${fmt(paid)}. Your contract on Operation ${op.name} is done.`);
      this.renderOptions();
    } }];
  }

  // The town hall's board, laid out like the bag or a trader's counter: what is on offer down the left, the one you have picked on
  // the right, with all of it in writing and the button to take it. Two tabs, the day's commissions and the standing contracts.
  // All of it lives in the dialog (#dlg-jobs), so a co-op guest at the counter sees and works the same board.
  contractsMenu(n, sel) { this.jobBoard(n, 'contracts', sel); }

  // Asking someone whether they need a hand: what they need, in their words, then taking it on or not. Most of them need nothing, and say so.
  askHelp(n) {
    const g = this.g, J = g.jobs, job = J.requestFor(n);
    const word = (list) => list[[...String(n.personaId)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % list.length];
    $('dlg-jobs').innerHTML = '';
    if (!job) { J.markAsked(n); this.say(word(NO_NEED[n.kind === 'vendor' ? 'vendor' : 'resident'])); this.renderOptions(); return; }
    const busy = J.active.filter((a) => a.type !== 'defend' && a.type !== 'defended' && a.type !== 'visit' && a.type !== 'migrate').length >= 5;
    const price = job.payAt === 'giver' ? `I can give you ${SP} ${fmt(job.reward)} for it.` : `The Town Hall pays ${SP} ${fmt(job.reward)} for it.`;
    this.say(busy ? `${job.desc} ${BUSY}` : `${job.desc} ${price}`);
    const [yes, thanks] = word(TAKE), [no, fine] = word(DECLINE);
    this.setChoices(busy
      ? [{ label: 'Another time, then.', fn: () => this.renderOptions() }]
      : [{ label: yes, cls: 'primary', fn: () => { J.acceptRequest(job); this.say(thanks); this.renderOptions(); } }, { label: no, fn: () => { this.say(fine); this.renderOptions(); } }], null);
  }

  // The clerk's word on who has been asking for a hand today, of the people about the settlement right now.
  whoNeedsHelp(campId) {
    const g = this.g, st = g.npcs.camps[campId], who = (st ? st.npcs : []).filter((m) => g.jobs.needsHelp(m) && !g.jobs.givenBy(m) && !(g.jobs.asks?.[m.personaId]?.taken)).slice(0, 3);
    if (!who.length) return 'Nobody has come to me today. They do not always, mind. Ask around.';
    const names = who.map((m) => { const nm = m.loreId ? m.name : m.name.split(' ')[0]; return m.kind === 'vendor' && STALL[m.role] ? `${nm} at the ${STALL[m.role]}` : nm; });
    return `Ask ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}. They were after a hand, last I heard.`;
  }

  workMenu(sel) {
    const g = this.g, n = this.dlgNpc;
    if (n.kind === 'clerk') { this.jobBoard(n, 'contracts', sel); return; }
    // Anyone else with something for you asks you themselves.
    $('dlg-jobs').innerHTML = '';
    const back = { label: 'Let us talk about something else.', fn: () => { $('dlg-jobs').innerHTML = ''; this.say(this.smallTalk()); this.renderOptions(); } };
    this.setChoices(g.dialogue.topics(n).filter((q) => q.job || q.pay).map((t) => this.topicChoice(n, t, () => this.workMenu())), back);
  }

  jobBoard(n, tab, sel) {
    const g = this.g, P = g.player, c = g.layout.camps[n.camp];
    this.hideContractPage();
    const busy = g.jobs.active.filter((a) => a.type !== 'defend' && a.type !== 'defended' && a.type !== 'visit' && a.type !== 'migrate').length;
    const rows = tab === 'work' ? this.workRows(n, busy) : this.contractRows(n);
    // The clerk says their piece when a tab is opened, not every time you look at a different line.
    if (sel === undefined) this.say(this.jbWords);
    const items = rows.filter((r) => !r.head);
    const cur = items.find((r) => r.key === sel) || items.find((r) => !r.off) || items[0];
    const box = $('dlg-jobs');
    box.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'jboard';
    const btn = (cls, html, fn, off) => {
      const b = document.createElement('button');
      b.className = cls;
      b.innerHTML = html;
      if (off) b.disabled = true;
      else if (fn) b.addEventListener('click', () => { this.finishLine(); if (cls === 'jb-act') g.audio.simple('uiConfirm'); fn(); });
      return b;
    };
    // A title like the bag's or a trader's: the settlement, and whose board it is.
    const title = document.createElement('div');
    title.className = 'jb-title';
    title.innerHTML = `<h2>${c.name}</h2><small>${n.name}</small>`;
    // The two sides of the board, and what you have in hand: your money always, your load only once it is nearly full.
    title.appendChild(btn(`jb-tab${tab === 'contracts' ? ' on' : ''}`, 'Contracts', () => this.jobBoard(n, 'contracts')));
    const sum = document.createElement('span');
    sum.className = 'jb-sum';
    sum.innerHTML = `${busy >= 4 ? `<i>${busy} of 5 taken</i>` : ''}<i>${SP} ${fmt(P.scrip)}</i>`;
    title.appendChild(sum);
    root.appendChild(title);
    const body = document.createElement('div');
    body.className = 'jb-body';
    const list = document.createElement('div');
    list.className = 'jb-list';
    for (const r of rows) {
      if (r.head) { const h = document.createElement('div'); h.className = 'list-title'; h.textContent = r.head; list.appendChild(h); continue; }
      list.appendChild(btn(`jb-row${r === cur ? ' on' : ''}${r.off ? ' dim' : ''}`,
        `<b>${r.title}</b><span class="jb-pay">${r.pay || ''}</span><span class="jb-sub">${r.sub || ''}</span><span class="jb-state">${r.state || ''}</span>`,
        () => this.jobBoard(n, tab, r.key)));
    }
    if (!items.length) { const e = document.createElement('p'); e.className = 'jb-empty'; e.textContent = 'Nothing pinned up today.'; list.appendChild(e); }
    body.appendChild(list);
    const det = document.createElement('div');
    det.className = 'jb-detail';
    if (cur) {
      det.innerHTML = cur.detail;
      if (cur.act) det.appendChild(btn('jb-act', cur.act.label, cur.act.fn, cur.act.off));
      if (cur.act && cur.act.why) { const w = document.createElement('p'); w.className = 'jb-why'; w.textContent = cur.act.why; det.appendChild(w); }
    }
    body.appendChild(det);
    root.appendChild(body);
    box.appendChild(root);
    this.setChoices([], { label: 'Let us talk about something else.', fn: () => { $('dlg-jobs').innerHTML = ''; this.say(this.smallTalk()); this.renderOptions(); } });
  }

  // The day's commissions: the board's run of work, and the harder run further out.
  workRows(n, busy) {
    const g = this.g, c = g.layout.camps[n.camp], op = g.campSim.state[n.camp].op, j = g.jobs.opJob(n.camp), nightOn = g.jobs.nightOf(n.camp);
    const offers = g.jobs.offersFor(n.camp), full = busy >= 5, have = g.npcs.followers.filter((f) => !f.dead).length;
    const words = [];
    if (op && !j && !g.jobs.patrolOf(n.camp) && !(nightOn && nightOn.status === 'active')) words.push(`Operation ${op.name}, ${g.campSim.opDayOf(op).text.toLowerCase()}. Anyone who fights gets ${SP} ${OP_PAY.commission} a kill if we hold.`);
    if (full) words.push('You already have your hands full. Finish something first.');
    else words.push(offers.length ? (g.dialogue.loreOf(n)?.jobIntro || 'Here is what the board says today.') : 'Nothing else until tomorrow.');
    this.jbWords = words.join(' ');
    const TAG = { kill: 'Cull', fetch: 'Fetch', hold: 'Relay', bounty: 'Bounty' };
    const out = (job) => Math.max(0, Math.round(Math.max(c.x0 - job.x, job.x - c.x1, c.z0 - job.z, job.z - c.z1)));
    const task = (job) => job.type === 'kill' ? `Put down ${job.need} infected` : job.type === 'bounty' ? (job.gang > 1 ? `${job.gang} raiders` : 'One raider') : job.type === 'hold' ? `${job.time} seconds on the relay` : `Bring back ${job.cache || 'the cache'}`;
    const row = (job) => {
      const need = job.crewNeed || 0, pay = `${SP} ${fmt(job.reward)}`, bonus = job.bonus ? ITEMS[job.bonus].name : '';
      const why = full ? 'You have five jobs on. Finish one first.' : have < need ? `Not on your own. Come back with ${need === 1 ? 'someone' : `${need} people`}.` : '';
      const street = (job.where || '').split(/,| · /)[0];
      const how = [`${out(job)} m ${job.dir || 'out'}`, street, task(job)].filter(Boolean).join(' · ');
      return {
        key: job.id, kind: job.type, tag: TAG[job.type], title: job.title, pay, sub: `${out(job)} m ${job.dir || ''}${need ? ` · ${need} with you` : ''}`, off: full,
        detail: `<h3>${job.title}</h3><p class="jb-note">${job.desc.replace(/ Not alone:.*$/, '')}</p>${job.poster ? `<p class="jb-sign">${job.poster}</p>` : ''}<p class="jb-line">${how}</p>${need ? `<p class="jb-line${have >= need ? '' : ' bad'}">Not alone: ${need} with you${have >= need ? '' : `, and you have ${have}`}.</p>` : ''}<div class="jb-money"><b>${pay}</b>${bonus ? `<span>and ${bonus}</span>` : ''}</div>`,
        act: { label: 'Take it', off: !!why, why, fn: () => { g.jobs.accept(job); this.jobBoard(n, 'work'); { const L = ['It is yours. It is on your map.', 'Good. I will tell them someone is on it.', 'Noted. Come back here when it is done.']; this.say(L[Math.floor(Math.random() * L.length)]); } } },
      };
    };
    const easy = offers.filter((j) => !j.hard), hard = offers.filter((j) => j.hard), rows = [];
    if (easy.length) rows.push({ head: 'Close by' }, ...easy.map(row));
    if (hard.length) rows.push({ head: 'Further out' }, ...hard.map(row));
    return rows;
  }

  // The standing contracts: patrol, night shift, and the operation if there is one.
  contractRows(n) {
    const g = this.g, c = g.layout.camps[n.camp], s = g.campSim.state[n.camp], op = s.op, next = s.opNext, j = g.jobs.opJob(n.camp), patJob = g.jobs.active.find((a) => a.type === 'patrol' && a.campId === n.camp), pat = patJob && patJob.status === 'active', nightJob = g.jobs.nightOf(n.camp), clr = nightJob && nightJob.status === 'active';
    const signed = j && j.plan === 'vanguard', target = op || next, dd = op ? g.campSim.opDayOf(op) : null;
    this.jbWords = (op ? `Operation ${op.name}, ${dd.text.toLowerCase()}.${dd.over ? ' It is running long. Anyone on a contract can take an early payout from me, at a cut.' : ` It is ${g.campSim.opLength(op.predict)}, if it goes to plan.`} It is not too late to sign on. Patrols and night shifts are always open.` : next ? `Operation ${next.name} is on the board, ${g.campSim.opLength(next.predict)}. It starts in about ${g.campSim.opNoticeHours(s)} hours, and you can sign for it now. Patrols and night shifts are always open.` : 'Nothing on the board for an operation yet. You will hear when there is. Patrols and night shifts are always open.');
    const shift = `${SP} ${OP_PAY.shift} a shift`;
    const page = (plan) => this.contractTerms(n, plan);
    const sign = (plan) => () => {
      if (plan === 'vanguard') { if (!g.jobs.signOperation(c)) { this.jobBoard(n, 'contracts', plan); return; } }
      else if (plan === 'night') g.jobs.signNight(c);
      else g.jobs.signPatrol(c);
      this.jobBoard(n, 'contracts', plan);
      this.say(plan === 'patrol' ? 'Signed. The corners are marked on your map.' : 'Signed. I will be counting.');
    };
    const row = (plan, title, pay, sub, state, off, why) => ({ key: plan, kind: plan, tag: plan === 'vanguard' ? 'Operation' : 'Contract', title, pay, sub, state, off: false,
      detail: plan === 'vanguard' && !target ? `<h3>No operation posted</h3><p class="jb-note">When something big is coming, it gets a name and a contract here. You will hear it on the radio first.</p>` : this.contractHtml(page(plan)),
      act: target || plan !== 'vanguard' ? { label: 'Sign it', off: off, why: off ? why : '', fn: sign(plan) } : null });
    // A courier run, when one is going: a seat in the line for anyone with a bike.
    const run = g.jobs.courierFor(n.camp), cj = g.jobs.active.find((a) => a.type === 'courier' && a.fromId === n.camp);
    const courier = [{ head: 'Courier' }];
    if (run || cj) {
      const r = cj || run, to = g.layout.camps[cj ? cj.toId : run.to], toName = to.name, leave = r.leave;
      const bike = g.jobs.hasBike(), riding = !!(g.bikes && g.bikes.ride), gone = g.campSim.now() > leave + .03 && !cj;
      const sideW = ({ N: 'north', E: 'east', S: 'south', W: 'west' })[run ? run.side : ''] || '';
      // (A guest's conversation runs on the host's game: the run would follow the host, so it is the host's to sign.)
      const remote = !!this.remote, off = !!cj || gone || !bike || remote;
      if (!cj && !gone) this.jbWords += ` And there is a courier run to ${toName} today, if you have a bike.`;
      const fact = (k, v, cls) => `<div${cls ? ` class="${cls}"` : ''}><span>${k}</span><b>${v}</b></div>`;
      courier.push({ key: 'courier', kind: 'courier', tag: 'Courier', title: `Courier run to ${toName}`, pay: `${SP} ${fmt(r.reward || r.pay)}`,
        sub: gone ? 'Already gone' : `Leaves ${clockOf(leave % 1)}${sideW ? ` from the ${sideW} gate` : ''}`, state: cj ? (cj.riding ? 'On the road' : 'Signed') : gone ? 'Gone' : remote ? 'Host signs' : !bike ? 'Needs a bike' : '', off,
        detail: `<h3>Courier run to ${toName}</h3>`
          + `<p class="jb-note">${run ? run.why : ''} ${run ? `${run.riders} of our riders in a line, carrying ${run.what}. Room for one more on their own bike.` : 'You are signed on. Be at the gate on your bike when they go.'}</p>`
          + `<p class="jb-line">Leaves ${clockOf(leave % 1)}${sideW ? ` from the ${sideW} gate` : ''} · ${Math.round((run ? run.dist : Math.hypot(to.cx - c.cx, to.cz - c.cz)) / 10) * 10} blocks</p>`
          + `${bike ? '' : '<p class="jb-line bad">You have no bike.</p>'}`
          + `<div class="jb-money"><b>${SP} ${fmt(r.reward || r.pay)}</b><p>Paid at the far gate. They do not wait for the late.</p></div>`,
        act: { label: cj ? 'Signed' : 'Ride with them', off, why: cj ? 'Be at the gate on your bike when they leave.' : gone ? 'They have already gone.' : remote ? 'In a group, the host signs for a courier run, and everyone can ride along.' : !bike ? 'You need a motorbike of your own to ride with the couriers.' : 'They leave on time. Be at the gate, on your bike.',
          fn: () => { if (g.jobs.signCourier(c, run)) this.say(`Good. ${clockOf(leave % 1)}, at the ${sideW || 'main'} gate. Do not be late, they will not wait.`); this.jobBoard(n, 'contracts', 'courier'); } } });
    } else courier.push({ key: 'courier', kind: 'courier', tag: 'Courier', title: 'No run today', pay: '', sub: 'You will hear on the radio', state: '', off: true,
      detail: `<h3>No courier run today</h3><p class="jb-note">Now and then a few riders take something to another settlement. It goes up here in the morning, and anyone with a bike can ride along for pay.</p>`, act: null });
    return [
      { head: 'Standing' },
      row('patrol', 'Patrol contract', shift, 'The four corners, once a day', pat ? 'Signed' : patJob ? 'Pay waiting' : signed || clr ? 'Under contract' : '', pat || !!patJob || signed || clr,
        pat ? 'You are already on it.' : patJob ? 'Collect your pay first.' : 'You are under another contract.'),
      row('night', 'Night shift contract', shift, 'Hold the wall till morning', clr ? 'Signed' : nightJob ? 'Pay waiting' : signed || pat ? 'Under contract' : '', clr || !!nightJob || signed || pat,
        clr ? 'You are already on it.' : nightJob ? 'Collect your pay first.' : 'You are under another contract.'),
      { head: 'Operation' },
      row('vanguard', target ? `Operation ${target.name}` : 'No operation posted', target ? `${SP} ${OP_PAY.vanguard} a kill` : '', target ? (op ? 'Under way now' : `Starts in about ${g.campSim.opNoticeHours(s)} hours`) : 'You will hear on the radio',
        signed ? 'Joined' : !target ? '' : pat || clr ? 'Under contract' : j && j.void ? 'Terminated' : '', !target || signed || pat || clr || !!(j && j.void),
        signed ? 'You are on it.' : j && j.void ? 'Your contract on this one was ended.' : 'You are under another contract.'),
      ...courier,
    ];
  }

  contractHtml(p) {
    const rows = (list, cls = '') => list.map(([k, v]) => `<li${cls ? ` class="${cls}"` : ''}><span>${k}</span>${v}</li>`).join('');
    return `${p.banner ? opBannerHtml(p.banner) : ''}<h3>${p.title}</h3><p class="jb-note">${p.job}</p><div class="jb-money"><b>${p.pay.big}</b><span>${p.pay.unit}</span><p>${p.pay.sub}</p></div><ul class="jb-terms">${rows(p.terms)}${p.perks ? rows(p.perks, 'perk') : ''}${rows(p.risks, 'risk')}</ul>`;
  }

  // What you would be signing, in writing, before you sign it.
  showContractPage(p) {
    const rows = (list) => list.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    $('contract-page').innerHTML = `${p.banner ? opBannerHtml(p.banner) : ''}<h2>${p.title}</h2><p class="what">${p.job}</p><div class="money"><b>${p.pay.big}</b><span>${p.pay.unit}</span><p>${p.pay.sub}</p>${p.pay.full ? `<p>${p.pay.full}</p>` : ''}</div><div class="terms">${rows(p.terms)}</div>${p.perks ? `<div class="terms perks"><h4>While you are on it${p.perkNote ? ` <small>(${p.perkNote.toLowerCase()})</small>` : ''}</h4>${rows(p.perks)}</div>` : ''}<div class="terms risk">${rows(p.risks)}</div>`;
    $('dialog').classList.add('with-page');
    document.body.classList.add('reading-contract');
  }

  hideContractPage() {
    $('dialog').classList.remove('with-page');
    document.body.classList.remove('reading-contract');
  }

  // The terms of a standing contract, as written on its page.
  contractTerms(n, plan) {
    const g = this.g, c = g.layout.camps[n.camp], s = g.campSim.state[n.camp], op = s.op || s.opNext;
    const now = g.campSim.now(), full = `${SP} ${fmt(OP_PAY.shift * OP_PAY.nights)} to ${SP} ${fmt(OP_PAY.shiftOp * OP_PAY.nights)}`;
    const rate = { big: `${SP} ${OP_PAY.shift}`, unit: 'a shift', sub: `${SP} ${OP_PAY.shiftOp} a shift during an operation`, full: `${full} for the full contract` };
    const collect = ['Collect', 'Here, after the last shift'];
    if (plan === 'vanguard') {
      return {
        title: `Join Operation ${op.name}`,
        job: 'Kill infected near the walls until the operation ends. Meet the quota every day.',
        banner: op.name, pay: { big: `${SP} ${OP_PAY.vanguard}`, unit: 'a kill', sub: 'Paid here when it succeeds', full: '' },
        terms: [['Daily quota', `${fmt(op.quota)} kills`], ['Expected length', `${op.predict || '?'} day${op.predict === 1 ? '' : 's'}`], ['Starts', s.op ? 'Now' : `In about ${g.campSim.opNoticeHours(s)} hours`]],
        perks: [['Each day', 'A free treatment and a supply package'], ['Runs long', 'Take an early payout, at a cut']],
        perkNote: s.op ? '' : 'From when the operation starts',
        risks: [['Miss a quota', `Docked to about ${Math.round(g.jobs.dockRate(c) * 100)}%. Miss three and it is over, unpaid.`]],
      };
    }
    if (plan === 'night') {
      return {
        title: 'Night shift contract',
        job: `Kill infected near the walls every night for ${OP_PAY.nights} nights.`,
        pay: rate,
        terms: [['Nightly quota', `${g.jobs.nightQuota(c)} kills`], ['Hours', `${clockOf(OP_PAY.nightStart)} to ${clockOf((OP_PAY.nightStart + OP_PAY.nightLen + .0001) % 1)}`], ['Starts', 'The next night'], collect],
        perks: [['Each day', 'A free treatment and a supply package']],
        risks: [['Miss a quota', 'It is over, unpaid']],
      };
    }
    const start = g.jobs.patrolStartsToday(now);
    return {
      title: 'Patrol contract',
      job: `Walk to the four marked corners outside the wall once a day, for ${OP_PAY.days} days.`,
      pay: rate,
      terms: [['A day runs', `${clockOf(OP_PAY.patrolStart + .0001)} to ${clockOf(OP_PAY.patrolStart + .0001)}`], ['Starts', start ? 'Today' : `Tomorrow, ${clockOf(OP_PAY.patrolStart + .0001)}`], collect],
      perks: [['Each day', 'A free treatment and a supply package']],
      risks: [['Miss a day', 'It is over, unpaid']],
    };
  }

  smallTalk() {
    const lines = ['What else?', 'Go on.', 'Sure. What is it?', 'Mm. Anything else on your mind?'];
    return lines[Math.floor(Math.random() * lines.length)];
  }

  // Anything you say over the radio is typed out first, a letter at a time, and only then goes out, with a burst of static. Said from
  // a button in the radio menu, it is typed at the foot of that channel's log; said without pressing anything (a job paid, a
  // commission taken), it is typed down with the radio calls. send() puts it on the log; then() runs once it has gone, so an answer
  // comes after it and not before.
  typeOut({ chan, text, menu, send, then }) {
    const g = this.g, go = (noise) => { send(); if (noise) g.audio.simple('sent'); if (then) then(); };
    if (g.campSim.passing) { go(false); return; }
    if (menu) {
      // One at a time: a second order waits for the first to go out.
      (this.typeQueue || (this.typeQueue = [])).push({ chan, text, go });
      if (!this.typing) this.nextTyped();
      return;
    }
    // Said without pressing anything: in turn, one after another, never two typed at once. When several go out together (three jobs
    // taken in a row), only the last is answered, once.
    (this.autoQueue || (this.autoQueue = [])).push({ chan, text, send, then });
    if (!this.autoBusy) this.nextAuto();
  }

  nextAuto() {
    const g = this.g, q = this.autoQueue || [];
    const item = q[0];
    if (!item) { this.autoBusy = false; return; }
    this.autoBusy = true;
    // Said while you are still talking to someone (a job taken, a payment): it waits until you have walked away from them.
    if (this.modal === 'dialog' || this.modal === 'trade') { setTimeout(() => this.nextAuto(), 300); return; }
    q.shift();
    const { chan, text, send, then } = item;
    const go = (noise) => {
      send();
      if (noise) g.audio.simple('sent');
      if (then && !q.length) then();
      setTimeout(() => this.nextAuto(), noise ? 700 : 0);
    };
    if (g.campSim.passing || !this.notifies(chan)) { go(false); return; }
    const box = $('toasts'), d = document.createElement('div');
    d.className = 'radio mine typing';
    const b = document.createElement('b'), shown = document.createElement('span'), rest = document.createElement('span');
    b.textContent = 'You: ';
    rest.style.visibility = 'hidden';
    rest.textContent = text;
    d.append(b, shown, rest);
    const typing = text.length * PLAYER_LETTER_MS / 1000 + 1.2;
    d.style.animationDuration = `${typing + 6}s`;
    box.appendChild(d);
    while (box.children.length > 7) box.removeChild(box.firstChild);
    setTimeout(() => d.remove(), (typing + 6) * 1000);
    let i = 0;
    const step = () => {
      if (!d.isConnected) { go(true); return; }
      if (i + 1 >= text.length) setTimeout(() => d.classList.remove('typing'), 450);
      const ch = text[i++];
      shown.textContent = text.slice(0, i); rest.textContent = text.slice(i);
      this.playerSyllable(text, i);
      if (i < text.length) setTimeout(step, ch === '.' || ch === ',' ? PLAYER_PAUSE_MS : PLAYER_LETTER_MS);
      else setTimeout(() => go(true), 450);
    };
    setTimeout(step, 250);
  }

  // A line of yours being typed down with the radio calls. Returns a function that shows the first i letters.
  typeToast(text) {
    const box = $('toasts'), d = document.createElement('div');
    d.className = 'radio mine typing';
    const b = document.createElement('b'), shown = document.createElement('span'), rest = document.createElement('span');
    b.textContent = 'You: ';
    rest.style.visibility = 'hidden';
    rest.textContent = text;
    d.append(b, shown, rest);
    const life = text.length * PLAYER_LETTER_MS / 1000 + 7;
    d.style.animationDuration = `${life}s`;
    box.appendChild(d);
    while (box.children.length > 7) box.removeChild(box.firstChild);
    setTimeout(() => d.remove(), life * 1000);
    return (i) => { shown.textContent = text.slice(0, i); rest.textContent = text.slice(i); if (i >= text.length) setTimeout(() => d.classList.remove('typing'), 400); };
  }

  // The next thing waiting to be typed in the radio menu, at the foot of its channel's log.
  nextTyped() {
    const t = this.typing = (this.typeQueue || []).shift() || null;
    if (!t) return;
    t.i = 0;
    const reading = () => this.modal === 'map' && this.radioChan === t.chan;
    const toast = this.notifies(t.chan) ? this.typeToast(t.text) : null;
    if (reading()) this.renderRadio();
    const step = () => {
      const ch = t.text[t.i++];
      const el = reading() && document.querySelector('#radio-log .typing p');
      if (el) { el.firstChild.textContent = t.text.slice(0, t.i); el.lastChild.textContent = t.text.slice(t.i); }
      if (toast) toast(t.i);
      if (toast || reading()) this.playerSyllable(t.text, t.i);
      if (t.i < t.text.length) setTimeout(step, ch === '.' || ch === ',' ? PLAYER_PAUSE_MS : PLAYER_LETTER_MS);
      else setTimeout(() => { this.typing = null; t.go(true); if (reading()) this.renderRadio(); this.nextTyped(); }, 400);
    };
    setTimeout(step, 150);
  }

  // Said to the group without pressing anything for it.
  crewType(text, done) { this.typeOut({ chan: 'crew', text, menu: false, send: () => this.crewRadio(null, text), then: done }); }

  // Radio traffic between the camps, heard wherever you are.
  // Calls that come in together (a settlement shouting its alarm, say) are heard one after another, a moment apart, not all at once.
  radio(who, text, station = null, sound = 'beep') { this.inTurn(() => this.showRadio(who, text, station, sound)); }

  inTurn(fn) {
    const now = performance.now(), at = Math.max(now, this.radioNextAt || 0);
    this.radioNextAt = at + 3000;
    if (at - now > 20) setTimeout(fn, at - now); else fn();
  }

  // Co-op: a death, in among the radio calls but read like a kill feed: the line alone, edged in red.
  feedLine(text) {
    this.inTurn(() => {
      const box = $('toasts'), d = document.createElement('div');
      d.className = 'radio kf';
      d.textContent = text;
      box.appendChild(d);
      while (box.children.length > 7) box.removeChild(box.firstChild);
      setTimeout(() => d.remove(), 9000);
    });
  }

  showRadio(who, text, station = null, sound = 'beep') {
    const box = $('toasts');
    const d = document.createElement('div');
    d.className = 'radio';
    if (station) d.dataset.station = station;
    const b = document.createElement('b');
    // Someone by name speaks for themself; the station's own calls come from its operator, with the place, so you know where.
    b.textContent = station ? (who && who !== station ? `${who}: ` : `${station} operator: `) : `${who}: `;
    // Each voice in its own shade, so you can tell who is talking at a glance.
    const tint = voiceTint(who || station);
    b.style.color = tint;
    d.style.borderLeftColor = tint;
    // A settlement's operations channel gets a small star before the name, so its calls stand apart from the chatter.
    if (station && station !== 'Private Frequency' && !station.endsWith('Civilian Radio')) {
      const i = document.createElement('i');
      i.className = 'ops-mark';
      i.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 .3l1.4 3.1 3.4.3-2.6 2.2.8 3.3L5 7.5 2 9.2l.8-3.3L.2 3.7l3.4-.3z" fill="currentColor"/></svg>';
      i.style.color = tint;
      d.appendChild(i);
    }
    // Someone in your group: a small figure, so their calls stand apart from the settlements'.
    if (station === 'Private Frequency') {
      const i = document.createElement('i');
      i.className = 'ops-mark';
      i.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="2.6" r="2.3" fill="currentColor"/><path d="M.8 10c0-3 1.9-4.6 4.2-4.6S9.2 7 9.2 10z" fill="currentColor"/></svg>';
      i.style.color = tint;
      d.appendChild(i);
    }
    d.appendChild(b);
    d.appendChild(document.createTextNode(text));
    box.appendChild(d);
    while (box.children.length > 7) box.removeChild(box.firstChild);
    setTimeout(() => d.remove(), 9000);
    if (sound) this.g.audio.simple(sound);
  }

  // Once a settlement is going under, what it was saying on the radio a few seconds ago (man down, fill the gap) is no longer true.
  clearRadio(station) {
    for (const d of [...$('toasts').querySelectorAll('.radio')]) if (d.dataset.station === station) d.remove();
  }

  // Overheard speech hangs above whoever said it, and fades with distance. Only the people
  // you are actually talking to get the panel at the bottom of the screen.
  // Everyone's voice is their own pitch, the same every time, from their name.
  // Their voice, the same every time: how high (a man's lowest, a woman's higher, a child's higher again), how big the mouth it comes
  // through, and how much breath is in it.
  voiceOf(n) {
    if (n.self) return this.playerVoice();
    if (n.voice === undefined || typeof n.voice === 'number') {
      if (n.female === undefined && !n.self && n.kind) lookOf(n);
      let h = 0;
      for (const ch of n.name || `${n.kind || 'x'}${Math.round(n.x)}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      const r = (h % 1000) / 1000, r2 = ((h >>> 10) % 1000) / 1000, fem = n.female ?? (h % 2 === 0);
      n.voice = n.kid ? { f: 340 + r * 70, k: 1.3 + r2 * .08, b: .35 } : fem ? { f: 255 + r * 80, k: 1.14 + r2 * .07, b: .28 + r2 * .2 } : { f: 155 + r * 70, k: .98 + r2 * .07, b: .08 + r2 * .15 };
    }
    return n.voice;
  }

  // Keep the same voice on the radio and above the player's head.
  playerVoice() {
    const me = this.g.player, fem = !!(me.look && me.look.female);
    if (!this.myVoice || this.myVoiceFem !== fem) {
      this.myVoiceFem = fem;
      this.myVoice = { f: fem ? 338 : 268, k: fem ? 1.21 : 1.1, durationScale: .82 };
    }
    return this.myVoice;
  }

  playerSyllable(text, i) {
    const now = performance.now();
    if (!this.sylStart(text, i, .092, (now - (this.playerSylAt ?? -Infinity)) / 1000)) return;
    this.playerSylAt = now;
    this.g.audio.voice(this.playerVoice(), text[i - 1], true);
  }

  // Whether this letter gets a sound: a letter, not too soon after the last one, and sooner if it starts a vowel.
  sylStart(text, i, last, gap) {
    const ch = text[i - 1] || '', prev = text[i - 2] || ' ';
    if (!/[A-Za-z0-9]/.test(ch) || gap < last * .62) return false;
    return gap >= last * 1.25 || (/[aeiouy]/i.test(ch) && !/[aeiouy]/i.test(prev));
  }

  // `voiced`: a recording is saying it, so the words are all there at once and there are no blips.
  floatSay(n, text, seconds = 3.6, voiced = false) {
    if (!n) return;
    text = fillPlaces(this.g, text, n);
    const host = $('overhead');
    const old = this.floaters.find((f) => f.n === n);
    if (old) { old.el.remove(); this.floaters.splice(this.floaters.indexOf(old), 1); }
    while (this.floaters.length >= 10) this.floaters.shift().el.remove();
    const el = document.createElement('div');
    el.className = 'floater';
    // The words come up a letter at a time, as they are said, with a recorded line from where they are standing, or failing that the same
    // blips as someone talking to you, softer. What is still to come takes its place already, unseen, so the line does not shift about as it fills in.
    const shown = document.createElement('span'), rest = document.createElement('span');
    rest.style.visibility = 'hidden';
    const said = voiced || n === this.dlgNpc ? text.length : 0, recorded = !said && !!this.g.campAudio?.voices.bark(this.g, n);
    shown.textContent = text.slice(0, said); rest.textContent = text.slice(said);
    el.append(shown, rest);
    host.appendChild(el);
    // Up at least as long as it takes them to say it.
    this.floaters.push({ n, el, shown, rest, t: Math.max(seconds + text.length * .025, text.length * .042 + 1), los: 0, seen: true, text, said, sayT: 0, recorded });
  }

  updateFloaters(dt) {
    const g = this.g, vp = g.renderer.viewProj, P = g.player;
    const busy = this.floatVis > 4 ? Math.max(.38, 4 / this.floatVis) : 1;
    let vis = 0;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i], n = f.n;
      f.t -= dt;
      if (f.t <= 0 || n.dead) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      if (f.said < f.text.length && (f.sayT -= dt) <= 0) {
        const near = Math.hypot(n.x - P.x, n.z - P.z) < 23;
        while (f.said < f.text.length && f.sayT <= 0) {
          const ch = f.text[f.said++];
          const pause = ch === '.' || ch === '?' || ch === '!';
          f.sayT += n.self ? (pause ? PLAYER_PAUSE_MS : PLAYER_LETTER_MS) / 1000 : (pause ? .25 : .036);
          f.sinceSyl = (f.sinceSyl || 0) + 1;
          if (near && !f.recorded && f.sinceSyl >= 3 && this.sylStart(f.text, f.said, 0, 1)) { f.sinceSyl = 0; g.audio.voiceAt(this.voiceOf(n), n.x, n.y + 2.4, n.z, ch, n.self); }
        }
        f.shown.textContent = f.text.slice(0, f.said); f.rest.textContent = f.text.slice(f.said);
      }
      // Over the head, wherever that is: lying down, it is back along the body and only a little above the bed.
      if (n.self && !((g.tpDist || 0) > .6)) { f.el.style.display = 'none'; continue; }
      const lying = n.state === 7, back = lying ? (n.kid ? 1.1 : 1.7) : 0;
      const y = n.y + (lying ? 1 : (n.kid ? 2.5 : 3.4) + (n.state === 5 ? -.7 : 0)), x = n.x - Math.sin(n.yaw) * back, z = n.z - Math.cos(n.yaw) * back;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      const dist = Math.hypot(x - P.x, y - P.y, z - P.z);
      f.los -= dt;
      // Under a roof or a tent, a sleeper's words can still be heard from right beside them.
      if (f.los <= 0) { f.los = .35; f.seen = dist < 5 || g.world.los(P.x, P.y + 2.4, P.z, x, y - .4, z); }
      if (w <= 0 || !f.seen || dist > 34) { f.el.style.display = 'none'; continue; }
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w, ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.05) { f.el.style.display = 'none'; continue; }
      f.el.style.display = 'block';
      f.el.style.left = `${(nx * .5 + .5) * 100}%`;
      f.el.style.top = `${(.5 - ny * .5) * 100}%`;
      vis++;
      f.el.style.opacity = Math.min(1, f.t * 2.5) * Math.min(1, (36 - dist) / 14) * (dist < 6 ? 1 : busy);
      f.el.style.fontSize = `${Math.round(Math.max(12, 17 - dist * .16))}px`;
    }
    this.floatVis = vis;
  }

  // A small mark over the people who matter, once you are close enough to care: who runs the place, who can patch you up,
  // who is selling, and who has something for you to do. It is meant to be easy to miss from across the plaza.
  updateNpcMarks(dt) {
    const g = this.g, P = g.player, vp = g.renderer.viewProj, host = $('overhead');
    if (!this.marks) {
      this.marks = Array.from({ length: 16 }, () => {
        const el = document.createElement('div');
        el.className = 'npc-mark';
        host.appendChild(el);
        return { el, n: null };
      });
      this.markT = 0;
      this.marked = [];
    }
    this.markT -= dt;
    if (this.markT <= 0 && !this.modal) {
      this.markT = .4;
      const near = [];
      for (const n of g.npcs.list) {
        if (n.dead || n.flee || (n.kind !== 'boss' && n.kind !== 'clerk' && n.kind !== 'vendor' && n.kind !== 'named' && !n.role)) continue;
        const d = Math.hypot(n.x - P.x, n.z - P.z);
        if (d < 42) near.push([d, n]);
      }
      near.sort((a, b) => a[0] - b[0]);
      this.marked = near.slice(0, this.marks.length).filter(([, n]) => g.world.los(P.x, P.y + 2.4, P.z, n.x, n.y + 2.6, n.z)).map(([, n]) => {
        const glyph = n.kind === 'clerk' ? SP : n.kind === 'boss' ? '\u25C6' : n.doctor ? '+' : n.role ? '\u2022' : '\u25C7';
        const work = !!n.part && n.kind !== 'boss' && g.dialogue.topics(n).some((t) => t.job || t.pay);
        return { n, glyph, cls: n.kind === 'clerk' ? 'work' : n.kind === 'boss' ? 'lead' : n.doctor ? 'doc' : work ? 'work' : n.role ? 'sell' : 'named' };
      });
    }
    for (let i = 0; i < this.marks.length; i++) {
      const m = this.marks[i], t = this.modal ? null : this.marked[i];
      const n = t && t.n;
      if (!n || n.dead) { m.el.style.display = 'none'; continue; }
      const x = n.x, y = n.y + (n.state === 5 ? 3 : 3.5), z = n.z;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w, ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      if (w <= 0 || Math.abs(nx) > 1.02 || Math.abs(ny) > 1.02) { m.el.style.display = 'none'; continue; }
      const d = Math.hypot(x - P.x, z - P.z);
      m.el.style.display = 'block';
      m.el.style.left = `${(nx * .5 + .5) * 100}%`;
      m.el.style.top = `${(.5 - ny * .5) * 100}%`;
      m.el.style.opacity = Math.min(.8, (42 - d) / 22) * (d < 5 ? Math.max(.25, d / 5) : 1);
      if (m.n !== t.glyph + t.cls) {
        m.n = t.glyph + t.cls;
        m.el.textContent = t.glyph;
        m.el.className = `npc-mark ${t.cls}`;
      }
    }
  }

  // In co-op, unless the host turned them off (Deathmatch does): a small green dot over every other player's head.
  updatePlayerDots() {
    const g = this.g, co = g.coop, on = co && co.inGame && co.settings && co.settings.dots !== false && !this.modal;
    const list = on ? co.markers().filter((m) => !m.dead && m.y !== undefined) : [];
    if (!this.pdots) this.pdots = [];
    const vp = g.renderer.viewProj, host = $('overhead');
    while (this.pdots.length < list.length) { const el = document.createElement('div'); el.className = 'player-dot'; host.appendChild(el); this.pdots.push(el); }
    this.pdots.forEach((el, i) => {
      const m = list[i];
      if (!m) { el.style.display = 'none'; return; }
      const x = m.x, y = m.y + 3.5, z = m.z;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w, ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      if (w <= 0 || Math.abs(nx) > 1.02 || Math.abs(ny) > 1.02) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.left = `${(nx * .5 + .5) * 100}%`;
      el.style.top = `${(.5 - ny * .5) * 100}%`;
    });
  }

  // A line of overheard speech, shown at the bottom of the screen.
  caption(name, text) {
    const el = $('caption');
    el.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = name;
    el.appendChild(b);
    el.appendChild(document.createTextNode(` ${text}`));
    el.style.opacity = 1;
    clearTimeout(this.captionTimer);
    this.captionTimer = setTimeout(() => { el.style.opacity = 0; }, 3400);
  }

  // --- Map -------------------------------------------------------------------------------------------------------
  openMap() {
    this.open('map', false);
    const P = this.g.player;
    const c = $('bigmap');
    const r = c.parentElement.getBoundingClientRect();
    c.width = r.width; c.height = r.height;
    // Opens with the island's full width across the screen, on wherever you are.
    this.mapView.zoom = Math.log2(this.mapFitWidth() / this.mapFitAll());
    this.mapView.x = P.x; this.mapView.z = P.z;
    this.zoomTo = null;
    this.g.tacmap.news = () => { if (this.modal === 'map') this.mapSoon(); };
    this.drawBigMap();
    this.renderRadio();
  }

  // All of the island on screen, the lowest it goes.
  mapFitAll() { const c = $('bigmap'); return Math.min(c.width / WX, c.height / WZ); }

  mapFitWidth() { return $('bigmap').width / WX; }

  mapZoomMax() { return Math.log2(this.mapFitWidth() * 12 / this.mapFitAll()); }

  mapScale() { return this.mapFitAll() * Math.pow(2, this.mapView.zoom); }

  // Never off the edge of the map. Whatever fits on screen sits in the middle.
  clampMapView() {
    const c = $('bigmap'), v = this.mapView, s = this.mapScale();
    const hw = c.width / 2 / s, hh = c.height / 2 / s;
    v.x = hw * 2 >= WX ? WX / 2 : Math.max(hw, Math.min(WX - hw, v.x));
    v.z = hh * 2 >= WZ ? WZ / 2 : Math.max(hh, Math.min(WZ - hh, v.z));
  }

  drawMapRail() {
    const c = $('bigmap'), v = this.mapView, s = this.mapScale(), thumb = $('map-thumb');
    const hh = Math.min(WZ / 2, c.height / 2 / s);
    thumb.style.top = `${(v.z - hh) / WZ * 100}%`;
    thumb.style.height = `${hh * 2 / WZ * 100}%`;
    $('map-you').style.top = `${this.g.player.z / WZ * 100}%`;
  }

  // Draws the map again on the next frame, once, however many times it is asked: dragging, zooming, a picture that has just arrived. A
  // zoom glides to where the wheel has sent it.
  mapSoon() {
    if (this.mapDue) return;
    this.mapDue = true;
    const asked = performance.now();
    requestAnimationFrame(() => {
      this.mapDue = false;
      if (this.modal !== 'map') return;
      const v = this.mapView;
      if (this.zoomTo !== null) {
        v.zoom += (this.zoomTo - v.zoom) * (1 - Math.exp(-Math.min(50, Math.max(8, performance.now() - asked)) / 55));
        if (Math.abs(this.zoomTo - v.zoom) < .004) { v.zoom = this.zoomTo; this.zoomTo = null; } else this.mapSoon();
      }
      this.g.tacmap.pump(12);
      this.drawBigMap();
    });
  }

  drawBigMap() {
    this.clampMapView();
    this.drawMapRail();
    const g = this.g, c = $('bigmap'), v = this.mapView, s = this.mapScale();
    let x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = TAC.water;
    x.fillRect(0, 0, c.width, c.height);
    if (g.tacmap) {
      x.setTransform(s, 0, 0, s, c.width / 2 - v.x * s, c.height / 2 - v.z * s);
      const hw = c.width / 2 / s, hh = c.height / 2 / s;
      if (!g.tacmap.draw(x, s, v.x - hw, v.z - hh, v.x + hw, v.z + hh, 'map', 150 / s, this.zoomTo === null ? s : this.mapFitAll() * Math.pow(2, this.zoomTo))) this.mapSoon();
      x.setTransform(1, 0, 0, 1, 0, 0);
    }
    const P = g.player;
    const tx = (px) => c.width / 2 + (px - v.x) * s, tz = (pz) => c.height / 2 + (pz - v.z) * s;
    this.mapLights('bm-lights', c.width, c.height, (q) => { q.translate(c.width / 2 - v.x * s, c.height / 2 - v.z * s); q.scale(s, s); });
    // The chunk grid: off. The map reads better as the land alone. (Kept here, switched off, in case it is wanted back.)
    if (false) {
      let step = CS;
      while (step * s < 9) step *= 2;
      // Out over the country past the edges as well, so the squares carry on across all of it.
      const x0 = Math.floor((v.x - c.width / 2 / s) / step) * step, x1 = v.x + c.width / 2 / s;
      const z0 = Math.floor((v.z - c.height / 2 / s) / step) * step, z1 = v.z + c.height / 2 / s;
      const top = 0, bot = c.height, lef = 0, rig = c.width;
      x.lineWidth = 1;
      for (let gx = x0; gx <= x1; gx += step) { x.strokeStyle = gx % (step * 8) === 0 ? 'rgba(255,255,255,.13)' : 'rgba(255,255,255,.06)'; const p = Math.round(tx(gx)) + .5; x.beginPath(); x.moveTo(p, top); x.lineTo(p, bot); x.stroke(); }
      for (let gz = z0; gz <= z1; gz += step) { x.strokeStyle = gz % (step * 8) === 0 ? 'rgba(255,255,255,.13)' : 'rgba(255,255,255,.06)'; const p = Math.round(tz(gz)) + .5; x.beginPath(); x.moveTo(lef, p); x.lineTo(rig, p); x.stroke(); }
    }
    this.drawGates(x, tx, tz, s);
    x.textBaseline = 'middle';
    // Camps and jobs get first claim on the space. The city's own names only go where that leaves room.
    const labels = this.layoutMapLabels(x, c, tx, tz);
    const taken = (ax, ay, w, h) => labels.boxes.some((b) => ax < b.x + b.w && ax + w > b.x && ay < b.y + b.h && ay + h > b.y);
    // Neighbourhoods at any zoom, landmarks as you look closer, then the streets by name. Drawn once the crowd is down, so no name ends up underneath it.
    const towns = [];
    const drawCity = () => {
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    x.lineJoin = 'round';
    x.lineWidth = 3;
    x.strokeStyle = 'rgba(8,10,12,.7)';
    // Towns and the big features first, then the neighbourhoods, then what stands in them: whoever comes first has the room.
    const rank = (p) => (p.kind === 'town' || MAP_REGIONS.has(p.name) ? 0 : p.kind === 'area' ? 1 : 2);
    for (const p of [...g.layout.places].sort((a, b) => rank(a) - rank(b))) {
      const town = p.kind === 'town', region = MAP_REGIONS.has(p.name);
      if (rank(p) === 2 && s < .36) continue;
      const px = tx(p.x), pz = tz(p.z);
      if (px < -60 || pz < -20 || px > c.width + 60 || pz > c.height + 20) continue;
      // Major names stay readable at island scale. Move them clear of jobs,
      // camp labels and the player before admitting any smaller names.
      if (town || region) {
        const size = Math.round(town ? Math.max(18, Math.min(30, 20 * Math.sqrt(s * 2.2))) : Math.min(14, 9.8 + s * 7));
        x.font = (town ? '700 ' : '600 ') + size + 'px Quantico, Bahnschrift, Segoe UI, sans-serif';
        const name = p.name.toUpperCase();
        const w = x.measureText(name).width + 10, h = size + 8;
        const cx = Math.max(w / 2, Math.min(c.width - w / 2, px));
        const at = [0, -1, 1, -2, 2].map(n => pz + n * (h * .75 + 4))
          .find(y => y >= h / 2 && y <= c.height - h / 2 && !taken(cx - w / 2, y - h / 2, w, h));
        if (at === undefined) continue;
        labels.boxes.push({ x: cx - w / 2, y: at - h / 2, w, h });
        towns.push({ name, cx, at, font: x.font, town });
        continue;
      }
      if (p.kind === 'area') {
        // Small and faint from far out, where there are a lot of them, and up to full size as you come in.
        const near = Math.max(0, Math.min(1, (s - .2) / .4));
        x.font = `600 ${(8.8 + near * 1.6).toFixed(1)}px Quantico, Bahnschrift, Segoe UI, sans-serif`;
        const name = p.name.toUpperCase(), w = x.measureText(name).width;
        if (taken(px - w / 2, pz - 6, w, 12)) continue;
        labels.boxes.push({ x: px - w / 2 - 3, y: pz - 6, w: w + 6, h: 12 });
        x.save();
        x.fillStyle = '#c3cdd0';
        x.strokeStyle = `rgba(14,20,24,${(.66 + near * .1).toFixed(2)})`; x.lineWidth = 2.6 + near * .4;
        x.strokeText(name, px, pz);
        x.fillText(name, px, pz);
        x.restore();
        continue;
      }
      if (taken(px - 5, pz - 5, 10, 10)) continue;
      x.fillStyle = p.kind === 'park' ? (this.isWater(p) ? '#93adbf' : '#93ae8b') : p.kind === 'bridge' ? '#a3afb6' : '#b4bab9';
      x.save();
      x.translate(px, pz);
      x.rotate(.785);
      x.fillRect(-3, -3, 6, 6);
      x.restore();
      x.font = '11px Quantico, Bahnschrift, Segoe UI, sans-serif';
      const w = x.measureText(p.name).width;
      if (taken(px - w / 2, pz - 18, w, 14)) continue;
      labels.boxes.push({ x: px - w / 2 - 3, y: pz - 18, w: w + 6, h: 14 });
      x.strokeText(p.name, px, pz - 11);
      x.fillText(p.name, px, pz - 11);
    }
    // Street names lie along the street itself, dark on the pale road, wherever there is room for one and nothing else is there.
    if (s >= .95 && g.tacmap) {
      const size = Math.round(Math.min(12, 7 + s * 3));
      x.font = `600 ${size}px Quantico, Bahnschrift, Segoe UI, sans-serif`;
      x.fillStyle = 'rgba(30,40,48,.92)';
      for (const r of g.tacmap.names) {
        if (r.w * s < size + 1) continue;
        const at = r.v ? tx(r.p) : tz(r.p), most = r.v ? c.height : c.width;
        if (at < 8 || at > (r.v ? c.width : c.height) - 8) continue;
        const a = Math.max(0, r.v ? tz(r.a) : tx(r.a)), b = Math.min(most, r.v ? tz(r.b) : tx(r.b)), w = x.measureText(r.name).width + 12;
        if (b - a < w) continue;
        const n = Math.max(1, Math.round((b - a) / 460));
        for (let k = 0; k < n; k++) {
          const m = a + (b - a) * (k + .5) / n, bx = r.v ? [at - 7, m - w / 2, 14, w] : [m - w / 2, at - 7, w, 14];
          if (taken(...bx)) continue;
          labels.boxes.push({ x: bx[0], y: bx[1], w: bx[2], h: bx[3] });
          x.save();
          x.translate(r.v ? at : m, r.v ? m : at);
          if (r.v) x.rotate(-Math.PI / 2);
          x.fillText(r.name, 0, .5);
          x.restore();
        }
      }
    }
    x.textAlign = 'left';
    };
    // Horde density as a soft red wash. (Off for now, along with the infected themselves: the map shows the country, not the dead.)
    const H = g.horde;
    x.fillStyle = 'rgba(230,60,40,.04)';
    if (SHOW_INFECTED_ON_MAP) for (let cz = 0; cz < H.popD; cz++) for (let cx = 0; cx < H.popW; cx++) {
      const p = H.pop[cx + cz * H.popW];
      if (p < 20) continue;
      x.globalAlpha = Math.min(.2, p / 1500);
      x.fillStyle = '#d6402c';
      x.fillRect(tx(cx * 64), tz(cz * 64), 64 * s, 64 * s);
    }
    x.globalAlpha = 1;
    // The same marks as the minimap: everyone you can actually know about around you.
    const dot = Math.max(2, Math.min(5, s * 2.4));
    const seen = (wx, wz) => { const a = tx(wx), b = tz(wz); return a > -6 && b > -6 && a < c.width + 6 && b < c.height + 6; };
    const step = Math.max(1, Math.floor(H.n / 5000));
    if (SHOW_INFECTED_ON_MAP) for (let i = 0; i < H.n; i += step) {
      if (!seen(H.px[i], H.pz[i])) continue;
      // The idle crowd stays quiet, or it would bury the streets. What is hunting you stands out.
      const size = H.state[i] ? dot : Math.max(1.2, dot * .55);
      x.fillStyle = H.state[i] ? 'rgba(235,70,50,.95)' : 'rgba(190,110,90,.38)';
      x.fillRect(tx(H.px[i]) - size / 2, tz(H.pz[i]) - size / 2, size, size);
    }
    for (const n of g.npcs.list) {
      if (n.dead || !seen(n.x, n.z) || n.kind === 'follower') continue;
      if (n.kind === 'raider' && !n.aggro && Math.hypot(n.x - P.x, n.z - P.z) > 45) continue;
      // People shrink with the map: a speck each when the whole island is on screen, a proper marker close in. Raiders stay a little
      // bigger, so trouble still shows.
      const d = n.kind === 'raider' ? Math.max(2.2, Math.min(5, s * 2.6)) : Math.max(1.1, Math.min(3.4, s * 2));
      if (d > 2) { x.fillStyle = 'rgba(22,30,30,.75)'; x.fillRect(tx(n.x) - d / 2 - 1, tz(n.z) - d / 2 - 1, d + 2, d + 2); }
      x.fillStyle = n.kind === 'raider' ? '#f0963c' : n.kind === 'wanderer' ? '#d8d2a0' : '#8fd27a';
      x.fillRect(tx(n.x) - d / 2, tz(n.z) - d / 2, d, d);
    }
    x.globalAlpha = 1;
    // The names and marks from here on go on a layer of their own over the light of the hour and the weather, so they read the same
    // at midnight in the rain as at noon.
    const top = $('bm-top');
    if (top.width !== c.width || top.height !== c.height) { top.width = c.width; top.height = c.height; }
    x = top.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.textBaseline = 'middle';
    drawCity();
    // Your own motorbike, at any zoom: a round mark with a B in it, where you left it.
    for (const b of g.bikes.list) {
      if (!b.owned || b === g.bikes.ride) continue;
      const bx = tx(b.x), bz = tz(b.z);
      x.beginPath(); x.arc(bx, bz, 8, 0, 6.2832);
      x.fillStyle = 'rgba(12,12,12,.85)'; x.fill();
      x.lineWidth = 1.5; x.strokeStyle = '#9fd4ff'; x.stroke();
      x.fillStyle = '#9fd4ff'; x.font = '700 11px Quantico, Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('B', bx, bz + .5);
    }
    for (const f of this.companions()) if (!f.dead) companionArrow(x, tx(f.x), tz(f.z), Math.atan2(Math.sin(f.ys), -Math.cos(f.ys)), .85);
    const ax = tx(P.x), az = tz(P.z);
    if (!this.mapPhoto) {
      x.save();
      x.translate(ax, az);
      x.rotate(P.yaw);
      x.fillStyle = '#fff';
      x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath();
      x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = 'rgba(18,24,28,.9)'; x.stroke(); x.fill();
      x.restore();
    }
    // The whole round, so you can see where it goes: done, and still to do.
    for (const j of g.jobs.active) {
      if (j.type !== 'patrol' || j.status !== 'active') continue;
      j.posts.forEach((q, k) => {
        const done = j.walked || k < j.next;
        x.fillStyle = done ? 'rgba(127,176,105,.9)' : '#6ec6ff';
        x.fillRect(tx(q.x) - 3.5, tz(q.z) - 3.5, 7, 7);
        x.strokeStyle = 'rgba(0,0,0,.8)';
        x.lineWidth = 1;
        x.strokeRect(tx(q.x) - 3.5, tz(q.z) - 3.5, 7, 7);
      });
    }
    // Close enough in, a camp you know shows you who to go and see: where to buy a gun, where to get patched up, and who has work.
    const sc = this.mapScale();
    if (sc >= 1.1) {
      const pins = [];
      const pin = (px, pz, mark, col, label) => {
        const ax2 = tx(px), az2 = tz(pz);
        if (ax2 < -20 || az2 < -20 || ax2 > c.width + 20 || az2 > c.height + 20) return;
        pins.push({ ax2, az2, mark, col, label });
      };
      const drawPin = ({ ax2, az2, mark, col }) => {
        x.beginPath(); x.arc(ax2, az2, 8, 0, 6.2832);
        x.fillStyle = 'rgba(12,12,12,.85)'; x.fill();
        x.lineWidth = 1.5; x.strokeStyle = col; x.stroke();
        x.fillStyle = col; x.font = '700 11px Quantico, Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(mark, ax2, az2 + .5);
      };
      for (const c2 of g.layout.camps) {
        if (!P.discovered[c2.id] || g.campSim.state[c2.id].status !== 'holding') continue;
        for (const q of this.campPins(c2)) pin(q.x, q.z, q.mark, q.col, q.label);
      }
      for (const q of pins) drawPin(q);
      // Then the names, on top of the pins, and only where one fits without covering another pin or name. The pin is there either way.
      if (sc >= 2) {
        x.font = '600 11px Quantico, Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'left';
        const taken = [];
        for (const q of pins) {
          const w = x.measureText(q.label).width, a0 = q.ax2 + 11, a1 = a0 + w;
          const clash = pins.some((o) => o !== q && o.ax2 + 8 > a0 && o.ax2 - 8 < a1 && Math.abs(o.az2 - q.az2) < 13) || taken.some((t) => t[0] < a1 && t[1] > a0 && Math.abs(t[2] - q.az2) < 13);
          if (clash) continue;
          taken.push([a0, a1, q.az2]);
          x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeText(q.label, a0, q.az2 + .5);
          x.fillStyle = '#efe7d2'; x.fillText(q.label, a0, q.az2 + .5);
        }
      }
      x.textBaseline = 'middle';
      x.textAlign = 'left';
    }
    // Last of all, so nothing on the map ever ends up on top of the words.
    this.drawMapLabels(x, labels);
    // And the towns over even those.
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    for (const { name, cx, at, font, town } of towns) {
      x.font = font;
      x.lineWidth = town ? 5 : 3;
      x.strokeStyle = 'rgba(8,10,12,.82)';
      x.fillStyle = town ? '#f3ecd9' : 'rgba(233,228,216,.82)';
      x.strokeText(name, cx, at);
      x.fillText(name, cx, at);
    }
    x.textAlign = 'left';
  }

  // The way in and out of every camp: a bar across the wall where the gate is, and a notch pointing out. Red while it will not open
  // to you: locked down for a horde, or shut to you until your bail is paid. Faded once it is off its hinges.
  // tx, tz turn world into this map's pixels, and s is pixels per block.
  drawGates(x, tx, tz, s, near = 0, P = null) {
    const g = this.g;
    for (const c of g.layout.camps) {
      if (near && Math.hypot(c.cx - P.x, c.cz - P.z) > near) continue;
      const S = g.campSim.state[c.id], st = g.npcs.camps[c.id];
      const lost = S.status === 'overrun' || S.status === 'resettling';
      c.gates.forEach((q, i) => {
        const live = st && st.gates[i], broken = live && live.broken;
        // Locked down for the whole camp, shut on the dead coming through this gate, or shut to you over bail.
        const shut = S.locked || (live && live.shutT > 0) || g.npcs.owesBail(c.id);
        const col = lost || broken ? 'rgba(206,218,221,.45)' : shut ? '#e0503f' : '#f4f8f8';
        const ox = q.side === 'W' ? -1 : q.side === 'E' ? 1 : 0, oz = q.side === 'N' ? -1 : q.side === 'S' ? 1 : 0;
        // At least a few pixels thick, however far out the map is zoomed.
        const thick = Math.max(3, s * 2.2) / 2;
        let x0 = tx(q.x0), x1 = tx(q.x1 + 1), z0 = tz(q.z0), z1 = tz(q.z1 + 1);
        if (q.horiz) { const m = (z0 + z1) / 2; z0 = m - thick; z1 = m + thick; if (x1 - x0 < 6) { const c0 = (x0 + x1) / 2; x0 = c0 - 3; x1 = c0 + 3; } }
        else { const m = (x0 + x1) / 2; x0 = m - thick; x1 = m + thick; if (z1 - z0 < 6) { const c0 = (z0 + z1) / 2; z0 = c0 - 3; z1 = c0 + 3; } }
        x.fillStyle = 'rgba(10,10,10,.85)';
        x.fillRect(x0 - 1, z0 - 1, x1 - x0 + 2, z1 - z0 + 2);
        x.fillStyle = col;
        x.fillRect(x0, z0, x1 - x0, z1 - z0);
        // The notch, once there is room for one.
        if (s >= .5) {
          const mx = (x0 + x1) / 2 + ox * (thick + 1), mz = (z0 + z1) / 2 + oz * (thick + 1), w = Math.max(3, s * 2.2), l = Math.max(3, s * 2);
          x.beginPath();
          x.moveTo(mx + ox * l, mz + oz * l);
          x.lineTo(mx + oz * w, mz + ox * w);
          x.lineTo(mx - oz * w, mz - ox * w);
          x.closePath();
          x.fill();
        }
      });
    }
  }

  // Where every camp and job label goes on this view of the map: beside its marker wherever there is room, and clear of all the
  // others. A status always sits on its own line under the name.
  layoutMapLabels(x, c, tx, tz) {
    const g = this.g, P = g.player, items = [];
    const NAME = '600 13px Quantico, Bahnschrift, Segoe UI, sans-serif', STATUS = '11px Quantico, Bahnschrift, Segoe UI, sans-serif', JOB = '12px Quantico, Bahnschrift, Segoe UI, sans-serif';
    for (const c2 of g.layout.camps) {
      const known = P.discovered[c2.id], line = g.campSim.statusLine(c2.id);
      const trouble = known && line !== 'Holding', shut = known && !trouble && !g.npcs.admitted(c2.id);
      const color = line === 'Overrun' && known ? '#d8493b' : trouble && recovering(line) ? '#6aa6c8' : trouble ? '#f08a3c' : known ? '#eef3f3' : 'rgba(206,218,221,.75)';
      const tint = NAME_TINT[c2.id] + (known ? '' : 'd8');
      const lines = [{ text: c2.name, font: NAME, color: tint, tile: settlementLabel(c2, tint) }];
      if (!known && this.mapScale() >= .38) lines.push({ text: '(Unknown)', font: STATUS, color: 'rgba(233,228,216,.68)' });
      else if (trouble) lines.push({ text: `(${line})`, font: STATUS, color: line === 'Overrun' ? '#ff8a7a' : recovering(line) ? '#9cc8e0' : '#ffb26b' });
      else if (shut) lines.push({ text: '(Citizens only)', font: STATUS, color: 'rgba(233,228,216,.68)' });
      if (known && g.campSim.state[c2.id].op) lines.push({ text: `Operation ${g.campSim.state[c2.id].op.name}`, font: STATUS, color: '#ffd089' });
      items.push({ x: tx(c2.cx), y: tz(c2.cz), r: 4, color, lines });
    }
    const clip = (text, font, most) => {
      x.font = font;
      if (x.measureText(text).width <= most) return text;
      let t = text;
      while (t.length > 3 && x.measureText(`${t}...`).width > most) t = t.slice(0, -1);
      return `${t.trimEnd()}...`;
    };
    for (const j of g.jobs.active) {
      // An operation you are in already says so under the camp's name. A second marker on the same camp only gets in the way.
      if (j.type === 'defend' || unpointed(j)) continue;
      const it = { x: tx(j.x), y: tz(j.z), r: 5, color: j.status === 'done' ? '#7fb069' : '#6ec6ff', job: true, lines: [{ text: clip(j.type === 'patrol' && j.status === 'active' ? `Patrol: ${j.posts[j.next].name}` : j.fullPay > j.reward ? j.title.replace('Collect pay:', 'Docked pay:') : j.title, JOB, 260), font: JOB, color: j.status === 'done' ? '#b6dca4' : '#a9defc' }] };
      // Two markers on the same spot would hide one of them: step this one aside, just enough to see both.
      for (let k = 0; !returningToNpc(j) && k < 8 && items.some((o) => Math.abs(o.x - it.x) < 11 && Math.abs(o.y - it.y) < 11); k++) it.y += 12;
      items.push(it);
    }
    const seen = items.filter((it) => it.x > -40 && it.y > -40 && it.x < c.width + 40 && it.y < c.height + 40);
    const boxes = seen.map((it) => ({ x: it.x - it.r - 1, y: it.y - it.r - 1, w: it.r * 2 + 2, h: it.r * 2 + 2 }));
    if (!this.mapPhoto) boxes.push({ x: tx(P.x) - 12, y: tz(P.z) - 13, w: 24, h: 26 });
    const hits = (b) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    for (const it of seen) {
      let w = 0, h = 0;
      for (const l of it.lines) {
        x.font = l.font;
        w = Math.max(w, l.tile ? l.tile.width - 4 : x.measureText(l.text).width);
        h += l.font === NAME ? 15 : 13;
      }
      w += 4; h += 2;
      const cand = [[it.x + it.r + 5, it.y - h / 2], [it.x - it.r - 5 - w, it.y - h / 2], [it.x - w / 2, it.y - it.r - 4 - h], [it.x - w / 2, it.y + it.r + 4]];
      for (let k = 1; k <= 8; k++) for (const dir of [1, -1]) {
        const y = it.y - h / 2 + dir * k * (h + 3);
        cand.push([it.x + it.r + 5, y], [it.x - it.r - 5 - w, y]);
      }
      const on = (a) => a[0] >= 3 && a[1] >= 3 && a[0] + w <= c.width - 3 && a[1] + h <= c.height - 3;
      const pick = cand.find((a) => on(a) && !hits({ x: a[0], y: a[1], w, h })) || cand.find(on) || cand[0];
      it.bx = pick[0]; it.by = pick[1]; it.bw = w; it.bh = h;
      boxes.push({ x: pick[0], y: pick[1], w, h });
    }
    return { items, seen, boxes };
  }

  drawMapLabels(x, labels) {
    x.textAlign = 'left';
    x.textBaseline = 'top';
    x.lineJoin = 'round';
    for (const it of labels.seen) {
      // Moved a long way from its marker: a thin line back, so there is no doubt whose it is.
      const near = Math.abs(it.by + it.bh / 2 - it.y) <= it.bh * .75 + it.r + 6;
      if (!near) {
        x.strokeStyle = it.color;
        x.lineWidth = 1;
        x.globalAlpha = .7;
        x.beginPath();
        x.moveTo(it.x, it.y);
        x.lineTo(it.bx < it.x ? it.bx + it.bw : it.bx, it.by + it.bh / 2);
        x.stroke();
        x.globalAlpha = 1;
      }
      x.fillStyle = 'rgba(8,10,12,.9)';
      x.fillRect(it.x - it.r - 1.5, it.y - it.r - 1.5, it.r * 2 + 3, it.r * 2 + 3);
      x.fillStyle = it.color;
      x.fillRect(it.x - it.r, it.y - it.r, it.r * 2, it.r * 2);
      let y = it.by + 1;
      for (const l of it.lines) {
        if (l.tile) {
          x.drawImage(l.tile, Math.round(it.bx), Math.round(it.by));
          y += 15;
          continue;
        }
        x.font = l.font;
        x.lineWidth = 3.5;
        x.strokeStyle = 'rgba(8,10,12,.92)';
        x.strokeText(l.text, it.bx + 2, y);
        x.fillStyle = l.color;
        x.fillText(l.text, it.bx + 2, y);
        y += l.font.startsWith('600') ? 15 : 13;
      }
    }
    x.textBaseline = 'middle';
  }
}
