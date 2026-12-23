// Which key does what. The game is written against the keys it started with (KeyW to walk, KeyE to use, and so on), so that is what everything
// downstream of here still sees: a key you have moved is turned back into the one the game knows as it comes in, and nothing else has to be
// told. Settings > Controls is where they are moved; `binds` in the settings keeps only the ones that have been.

export const ACTIONS = [
  { id: 'forward', code: 'KeyW', name: 'Move forward', group: 'Moving' },
  { id: 'back', code: 'KeyS', name: 'Move back', group: 'Moving' },
  { id: 'left', code: 'KeyA', name: 'Move left', group: 'Moving' },
  { id: 'right', code: 'KeyD', name: 'Move right', group: 'Moving' },
  { id: 'jump', code: 'Space', name: 'Jump, swim up', group: 'Moving' },
  { id: 'sprint', code: 'ShiftLeft', name: 'Sprint', group: 'Moving' },
  { id: 'crouch', code: 'KeyC', name: 'Crouch', group: 'Moving', hint: 'Crouched, you make less noise.' },
  { id: 'use', code: 'KeyE', name: 'Search, talk, trade', group: 'Hands' },
  { id: 'reload', code: 'KeyR', name: 'Reload', group: 'Hands' },
  { id: 'heal', code: 'KeyH', name: 'Quick heal', group: 'Hands' },
  { id: 'grenade', code: 'KeyG', name: 'Grenade', group: 'Hands' },
  { id: 'blocks', code: 'KeyB', name: 'Building blocks', group: 'Hands', hint: 'With a melee tool out, the right mouse button switches to blocks too.' },
  { id: 'light', code: 'KeyF', name: 'Flashlight', group: 'Hands', hint: 'On a motorbike it is the headlight.' },
  { id: 'inventory', code: 'Tab', name: 'Inventory', group: 'Screens' },
  { id: 'map', code: 'KeyM', name: 'Map and radio', group: 'Screens' },
  { id: 'people', code: 'CapsLock', name: 'People', group: 'Screens' },
  { id: 'chat', code: 'KeyT', name: 'Chat', group: 'Screens', hint: 'In multiplayer.' },
  { id: 'person', code: 'KeyV', name: 'First or third person', group: 'Screens' },
];
const BY = Object.fromEntries(ACTIONS.map((a) => [a.id, a])), OWNED = new Set(ACTIONS.map((a) => a.code));

// What cannot be given to anything: the way out of a menu, the numbers (weapons, and what you say to people), and the function keys.
export const FIXED = (code) => /^(Escape|Digit\d|F\d+|Meta.*|ContextMenu|Enter|Arrow.*)$/.test(code);

export const keyFor = (binds, id) => (binds && binds[id]) || BY[id].code;

// From the key pressed to the one the game knows it as. A key whose job has been moved elsewhere, and not been given another, does nothing.
export function keyMap(binds) {
  const to = new Map();
  for (const a of ACTIONS) to.set(keyFor(binds, a.id), a.code);
  return (code) => to.get(code) ?? (OWNED.has(code) ? '' : code);
}

// Gives an action a key. Whatever had that key gets this one's old one in exchange, so nothing is ever left without.
export function rebind(binds, id, code) {
  if (!BY[id] || FIXED(code)) return binds || {};
  const out = { ...binds }, was = keyFor(out, id), other = ACTIONS.find((a) => a.id !== id && keyFor(out, a.id) === code);
  const put = (key, c) => { if (c === BY[key].code) delete out[key]; else out[key] = c; };
  put(id, code);
  if (other) put(other.id, was);
  return out;
}

const NAMES = { ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\', Mouse1: 'Middle mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5' };
export const keyName = (code) => NAMES[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2');
