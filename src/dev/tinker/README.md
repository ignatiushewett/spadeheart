# Tinker

An overlay for adjusting a running game by hand, in the style of Dear ImGui. No dependencies, no build step, any engine.

```js
import { Tinker } from './tinker/tinker.js';

const t = new Tinker({ id: 'mygame', title: 'My game' });

t.add('Weapons', WEAPONS);                          // everything in it, controls worked out from the values
t.add('World/Fog', fog, {                           // or only these, as you say
  density: [0, .1],                                 //   slider: [min, max] or [min, max, step]
  mode: ['linear', 'exp'],                          //   dropdown, or { options: { Label: value } }
  colour: 'color',                                  //   color, vector, text, check, read, plot
  on: true,                                         //   whatever suits it
});
t.add('Actions', { 'Spawn wave': () => spawn(20) }); // a function is a button

t.toggle();                                         // show or hide: call it from any key
```

Paths nest (`'World/Fog'`). Add to the same path from as many places as you like. `t.remove(path)` takes a group out.

If an object is made later, or made again each game, pass a function: `t.add('Player', () => game.player, …)`.

A value that is not simply on an object: `{ range: [0, 24], get: () => clock.hour, set: (h) => clock.setHour(h) }`.

The last argument is options: `src` (where the values live in the code, for Copy), `on(value)` (run after a change), `keep: false` (for how things stand just now, like health: not kept), `when()` (only shown while it says so: a game being played, say), `skip` / `only` (names), `arrays: 'color'`.

## Using it

| | |
|---|---|
| Drag | change it; Shift for fine |
| Double-click, or Ctrl-click | type it, past the ends of the slider if need be |
| ● | hold it there, whatever the game does. Comes on by itself for a value the game writes every frame |
| ↺ | back to the game's own |
| Ctrl+Z | undo |
| Before | hold to see it without your changes |
| N changed | show only those |
| Copy | your changes as text: from, to, and where in the code. Ctrl+V over the window puts copied changes back on |

Changes are kept in the browser and put back next time. **Default** is the game as it is; **Save as** names a preset, the dropdown switches, **Revert** goes back to the one you are on. Once a value is made the real one in the code, the kept change drops away.

Presets can come with the game: `new Tinker({ presets: { Legacy: {...} } })`, each what Copy gives after `tinker:`. If the game's own values move, raise `base` and give `rebase(saved)` to put what people had kept in order.

## Plug-ins

```js
t.use(css({ src: 'index.html' }));                  // the page's interface: press Pick and click any part of it
t.use(webgl({ gl, programs }));                     // every shader uniform, set or multiplied
t.use(three({ scene, renderer, camera }));          // three.js lights, materials, camera, fog
```

Your own: `{ name, install(t), changes(), reset(), bypass(on), save(), load(data) }`; only the first two are needed. A new control: `Tinker.controls.dial = (row) => ({ el, show(value) })`, then `'dial'` as its kind.
