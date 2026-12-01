# Builder

A separate page for designing man-made structures (buildings, walls, props) block by block, so they can later be put into the game. It
runs from the same static server as the game and loads nothing the game needs; the game does not load anything from here.

Open it from the game's title screen (Builder), in the desktop app or the browser; Back to Spadeheart, top right, returns
to the title screen. With the game's server running (`node server.js`, or `Run in Browser.bat`) it is also at
`http://localhost:8173/builder/`. On the published site it is `builder/` next to the game.

The blocks are drawn with the game's own mesher, chunk shaders, sky and colour grade (`src/shared/mesher.js`, `src/engine/shaders.js`),
so a structure looks here as it does in the street. The builder imports those files and changes none of them.

## Controls

Click the view to take the mouse; `Esc` gives it back and shows the panels.

| Input | Does |
| --- | --- |
| `W A S D` | fly where you look |
| `Space`, `Ctrl` or `Q` | up, down |
| `Shift` | faster |
| Left click | remove the block under the crosshair (hold to keep going) |
| Right click | place the selected material against the face under the crosshair (hold to keep going) |
| Middle click | pick up the material under the crosshair |
| `1`–`9`, mouse wheel | the nine materials picked most recently |
| `E` or `Tab` | search materials (type, then `Enter` picks the first match) |
| `B` | box tool: click two corners; right click fills the box, left click clears it |
| `H` | box tool: walls only (the four sides, no floor or roof fill) |
| Mouse wheel (box tool, first corner down) | raise or lower the second corner, so a box can go up off an empty plate |
| `X` | box tool: drop the first corner |
| `F`, `G` | torch, grid |
| `Ctrl Z`, `Ctrl Y` | undo, redo |
| `Ctrl S` | save |

`Ctrl W` closes a browser tab and a page cannot stop it, so the work in progress is also saved as a draft every two seconds and comes
back when the page is opened again.

## Saving

Saved structures live in the browser's local storage under keys starting `spadeheart.builder.`. Storage belongs to the address, so
`localhost:8173`, `localhost:8174`, the desktop app and the published site each have their own list. Export and Import (`.json` files,
or drop a file on the page) move structures between them, and are how a structure gets into the game's files.

## File format (version 1)

One JSON object per structure:

```json
{
  "format": "spadeheart-structure",
  "version": 1,
  "name": "Corner shop",
  "description": "Two storeys, shop front on the street side",
  "created": "2026-11-28T10:00:00.000Z",
  "updated": "2026-11-28T11:30:00.000Z",
  "size": [16, 12, 14],
  "origin": [8, 0, 7],
  "palette": ["AIR", "BRICK_R", "GLASS_B", "ROOF_TAR"],
  "rle": [37, 0, 12, 1, 4, 2, 800, 0],
  "editor": { "volume": [64, 64, 64] }
}
```

- `size`: width (x), height (y) and depth (z) of the box the voxels fill. The builder trims it to what is built.
- `origin`: the voxel in that box (in its own coordinates, and it may lie outside it) that goes on the spot where the structure is put
  in the world. The builder sets it to the middle of the build plate at ground level, so a structure built in the middle of the plate
  is placed by its middle. `y` 0 of the structure is the first layer standing on the ground, which in the game is `STREET_Y`.
- `palette`: the materials used, by name: the keys of `M` in `src/shared/materials.js` (`BRICK_R`, `CLOTH_PAINT_Y`, ...). Entry 0 is
  always `AIR`. Names are used rather than ids so a structure still loads after materials are added or reordered. A name the material
  table does not have is reported on load and left as air.
- `rle`: the voxels as runs, `[count, paletteEntry, count, paletteEntry, ...]`, in the order x fastest, then z, then y from the ground
  up: voxel `(x, y, z)` is number `x + size[0] * (z + size[2] * y)`. The counts add up to `size[0] * size[1] * size[2]`.
- `editor.volume`: the size of the build volume it was made in, so it opens again at that size. The game can ignore it.

`builder/format.js` reads and writes this format and has no page code in it, so the game (or a node script) can import `decode` from it
directly: it returns the size, the origin and a `Uint8Array` of material ids in the order above.

## Files

- `index.html`: the page and its styles.
- `main.js`: controls, panels, saving and loading.
- `render.js`: the renderer (the game's shaders, with sun shadows and the game's final grade).
- `volume.js`: the voxels, the edits and their undo, and the crosshair ray.
- `format.js`: the structure file format.
- `store.js`: local storage.
- `groups.js`: how the material picker groups the materials. New materials nobody has grouped yet show under "Other".
