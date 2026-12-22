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
};
export const MENU_BUTTONS = { own: 'As designed', boxes: 'Boxes', outline: 'Outlines', plain: 'Plain text', solid: 'Solid' };
export const MENU_DEFAULTS = { menuLayout: 'bar', menuButtons: 'own', menuSize: 1, menuShade: 0 };

export function dressMenu(menu, s) {
  const layout = MENU_LAYOUTS[s.menuLayout] ? s.menuLayout : MENU_DEFAULTS.menuLayout, own = MENU_LAYOUTS[layout].buttons;
  menu.dataset.layout = layout;
  menu.dataset.buttons = s.menuButtons !== 'own' && MENU_BUTTONS[s.menuButtons] ? s.menuButtons : own;
  menu.style.setProperty('--menu-size', s.menuSize > 0 ? s.menuSize : 1);
  menu.style.setProperty('--menu-shade', s.menuShade || 0);
}
