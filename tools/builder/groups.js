// How the material picker sorts the game's materials into groups. Each material goes in the first group that names it or matches it;
// anything new in the material table that nobody has put anywhere yet lands in "Other", so it can always be picked.
import { M, PALETTE, FLAGS, F_EMISSIVE, F_GLASS } from '../../src/shared/materials.js';
import { KEY_OF } from './format.js';

const GROUPS = [
  ['Brick and stone', ['BRICK_R', 'BRICK_R2', 'BRICK_B', 'BRICK_Y', 'BRICK_W', 'BRICK_O', 'BRICK_P', 'BROWNSTONE', 'LIMESTONE', 'GRANITE',
    'CONCRETE', 'CONCRETE_D', 'BLOCK_CONC', 'STUCCO', 'STUCCO_B', 'STUCCO_G', 'STUCCO_P', 'STUCCO_T', 'JERSEY']],
  ['Wood and boards', ['WOOD', 'WOOD_D', 'PLANK', 'WOOD_FLOOR', 'DOOR', 'LOG', 'BLOCK_WOOD', 'BARRICADE', 'BARRICADE2', 'CLAP_W', 'CLAP_B',
    'CLAP_Y', 'CLAP_G', 'BARN_R', 'SHELF', 'TANK']],
  ['Metal', ['STEEL', 'STEEL_D', 'IRON', 'CASTIRON', 'ALUM', 'COPPER', 'GOLD', 'RUST', 'SHUTTER', 'BLOCK_STEEL', 'CONT_R', 'CONT_B', 'CONT_O', 'CONT_G']],
  ['Roofs', ['ROOF_TAR', 'ROOF_GRAVEL', 'ROOF_TIN', 'SHINGLE', 'SHINGLE_R', 'SHINGLE_B']],
  ['Glass and windows', /^(GLASS_|WIN_LIT$|STAINED$)/],
  ['Inside', ['PLASTER', 'PLASTER2', 'TILE', 'CARPET', 'MATTRESS', 'PILLOW', 'BLANKET_G', 'BLANKET_R', 'BLANKET_B', 'BLANKET_C', 'BEDROLL', 'SCREEN']],
  ['Lights and signs', /^(NEON_|LAMP$|FIRE$|SIGN_K$|AWN_|AD_|PAINT_)/],
  ['Street', ['ASPHALT', 'ASPHALT2', 'WALK', 'WALK2', 'CURB', 'LINE_Y', 'LINE_W', 'ALLEYWAY', 'COURT']],
  ['Ground', ['BEDROCK', 'STONE', 'SCHIST', 'DIRT', 'GRASS', 'GRASS2', 'GRASS_DRY', 'SAND', 'GRAVEL', 'PATH', 'SOIL', 'SNOW', 'HAY']],
  ['Camp', ['SANDBAG', 'TENT_G', 'TENT_W', 'TENT_B', 'TENT_W_DIRTY', 'CANVAS']],
  ['Loot', ['CRATE', 'CRATE_MED', 'CRATE_AMMO', 'TRUNK_LOOT', 'CRATE_OPEN']],
  ['Plants', ['TRUNK', 'LEAF', 'LEAF2', 'LEAF3', 'TOMATO', 'CORN', 'WHEAT', 'REED', 'COTTON', 'PEANUT']],
  ['Vehicles', /^(TAXI$|CAR_|TIRE$|HEADLIGHT$|TAILLIGHT$|BUS$|BURNT$)/],
  ['Cloth (moves in the wind)', /^CLOTH_/],
  ['Flags', /^FLAG_/],
  ['Damage', ['BLOOD', 'RUBBLE', 'SCORCH', 'SHADOWED']],
];

// [{ name, ids: [material id] }] in the order above, with "Other" last if anything is left over.
export function materialGroups() {
  const used = new Set([0]);
  const out = GROUPS.map(([name, rule]) => {
    const ids = [];
    if (Array.isArray(rule)) { for (const k of rule) if (M[k] !== undefined && !used.has(M[k])) ids.push(M[k]); }
    else for (const [k, id] of Object.entries(M)) if (!used.has(id) && rule.test(k)) ids.push(id);
    ids.forEach((id) => used.add(id));
    return { name, ids };
  }).filter((g) => g.ids.length);
  const rest = [];
  for (const id of Object.values(M)) if (!used.has(id)) { rest.push(id); used.add(id); }
  if (rest.length) out.push({ name: 'Other', ids: rest });
  return out;
}

// A material as the picker shows it: its name in plain words, and its colour.
export const labelOf = (id) => (KEY_OF[id] || '?').toLowerCase().replace(/_/g, ' ');
export const cssOf = (id) => `rgb(${PALETTE[id * 4]},${PALETTE[id * 4 + 1]},${PALETTE[id * 4 + 2]})`;
export const isGlow = (id) => (FLAGS[id] & F_EMISSIVE) !== 0;
export const isGlassy = (id) => (FLAGS[id] & F_GLASS) !== 0;
