// How the title screen is laid out. Each layout is only styles (index.html, "Main menu layouts"): the same buttons, put somewhere else and at
// another size. F4 > Main menu changes it while you look at it, and the choice is one of the game's settings, so it is there next time.

// `buttons` is how the layout's own buttons look, unless you say otherwise.
export const MENU_LAYOUTS = {
  classic: { name: 'Classic', buttons: 'boxes' },      // a narrow column in the middle
  column: { name: 'Left column', buttons: 'plain' },   // down the left, large, on a line
  split: { name: 'Split', buttons: 'boxes' },          // the name on one side, the buttons on the other
  bar: { name: 'Bottom bar', buttons: 'boxes' },       // one strip across the foot of the screen
  poster: { name: 'Poster', buttons: 'plain' },        // the name across the whole screen, and a row under it
  tiles: { name: 'Tiles', buttons: 'boxes' },          // a block of large tiles
  corner: { name: 'Corner', buttons: 'boxes' },        // small, and out of the way of the view
  terminal: { name: 'Terminal', buttons: 'plain' },    // a numbered list in a frame, like a screen in a guard post
  right: { name: 'Right column', buttons: 'boxes' },   // down the right, for a view with everything on its left
  top: { name: 'Top bar', buttons: 'boxes' },          // name and buttons along the top edge
  panel: { name: 'Side panel', buttons: 'plain' },     // solid, from top to bottom, with the view beside it
  cinema: { name: 'Cinema', buttons: 'plain' },        // black above and below, and the words in the black
  cards: { name: 'Cards', buttons: 'boxes' },          // a row of tall ones
  headlines: { name: 'Headlines', buttons: 'plain' },  // the list as large as it will go
  steps: { name: 'Steps', buttons: 'boxes' },          // each one further in than the last
  frame: { name: 'Frame', buttons: 'plain' },          // a line round the whole view
  notice: { name: 'Notice', buttons: 'plain' },        // a sheet of paper, as pinned up on a gate
  dock: { name: 'Dock', buttons: 'plain' },            // one small strip, floating
};
export const MENU_BUTTONS = { own: 'As designed', boxes: 'Boxes', outline: 'Outlines', plain: 'Plain text', solid: 'Solid', light: 'Light' };
export const MENU_DEFAULTS = { menuLayout: 'bar', menuButtons: 'own', menuSize: 1, menuShade: 0, menuTitle: 1, menuGap: 0, menuX: 0, menuY: 0, menuGlass: 1, menuRound: 0, menuBehind: 1, menuAccent: '#c8453a',
  menuScene: 'harbour', menuHour: 'own', menuSky: 'own', menuFog: 1, menuFocus: 1, menuMove: 1, menuZoom: 1,
  menuMusic: 'piano', menuLook: 'own', menuBright: 1, menuContrast: 1, menuColour: 1, menuWarmth: 0, menuVignette: 0, menuBlur: 0, menuGrain: 0, menuLines: 0, menuBars: 0 };

const MOVED = [['menuTitle', '--menu-title', ''], ['menuGap', '--menu-gap', 'px'], ['menuX', '--menu-x', ''], ['menuY', '--menu-y', ''], ['menuGlass', '--menu-glass', ''], ['menuRound', '--menu-round', 'px'], ['menuBehind', '--menu-behind', ''], ['menuAccent', '--amber', '']];

export function dressMenu(menu, s) {
  const layout = MENU_LAYOUTS[s.menuLayout] ? s.menuLayout : MENU_DEFAULTS.menuLayout, own = MENU_LAYOUTS[layout].buttons;
  menu.dataset.layout = layout;
  menu.dataset.buttons = s.menuButtons !== 'own' && MENU_BUTTONS[s.menuButtons] ? s.menuButtons : own;
  menu.style.setProperty('--menu-size', s.menuSize > 0 ? s.menuSize : 1);
  menu.style.setProperty('--menu-shade', s.menuShade || 0);
  // Only what has been moved off what the layout has: the rest is the styles' own to say.
  for (const [key, name, unit] of MOVED) { const v = s[key]; if (v == null || v === MENU_DEFAULTS[key]) menu.style.removeProperty(name); else menu.style.setProperty(name, v + unit); }
}
