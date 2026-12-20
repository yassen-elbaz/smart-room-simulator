# AI guide: how to edit this project

Read this before changing anything. The project is a room simulator. Each
**level** is one room described by one data file, and the 2D plan and the 3D
view are both drawn from that file. **You almost never need to touch the
engine**: to change the room, edit the level file.

## Files

| File | What it is | Edit it when |
|---|---|---|
| `levels/level-XX.js` | The room: size, walls, openings, objects, device states | Moving, adding or removing anything in a room |
| `levels/manifest.js` | List of level files, in order | Adding a new level |
| `engine/catalog.js` | Every object type: its 2D symbol (`plan`) and its 3D model (`model`) | A new kind of object is needed |
| `engine/core.js` | Wall maths, defaults, the checks shown in the "Checks" panel | Rarely |
| `engine/plan2d.js` | SVG floor-plan renderer | Rarely |
| `engine/view3d.js` | Three.js renderer, lights, cameras, cut-away walls | Rarely |
| `engine/app.js` | Page UI: level picker, device controls, selection panel | A new device kind needs controls |
| `index.html`, `css/style.css` | Page layout | UI changes |

There is no build step. Open `index.html` in Chrome or Edge, or reload it after
an edit. The 3D view loads Three.js 0.170 from `cdn.jsdelivr.net`, so it needs
internet. Nothing is installed.

## Coordinates and conventions (important)

- Units are **metres**. Angles are **degrees**.
- Plan view from above: **x** runs west→east (left→right) and **z** runs north→south (top→bottom).
  In 3D, **y** is up.
- The room interior spans `x ∈ [0, width]` and `z ∈ [0, depth]`. Walls are built *outside* that box.
- `position: {x, z}` is the **centre of the object's footprint**.
- `size: {w, d, h}`: `w` is the object's own width, `d` its depth (front to back), `h` its height.
- `rotation` is clockwise in the plan. At `0` the object's **front faces south**
  (down in the plan). `90` faces west, `180` faces north, `-90` faces east.
  - Something against the north wall facing into the room: `rotation: 0`
  - Against the east wall: `90`. Against the south wall: `180`. Against the west wall: `-90`.
  - For desks, the "front" is the side where the person sits. A chair's front is the way the person faces.
- Height of an object's bottom, in priority order:
  1. `mount: 'ceiling'`: it hangs from the ceiling.
  2. `on: '<id>'`: it sits on top of that object, e.g. a monitor `on: 'desk-1'`.
  3. `elevation: <m>`: it's wall-mounted or floating, e.g. the AC at `2.25`.
  4. Otherwise it stands on the floor (`0`).
- Openings use `wall` + `offset`. `offset` is measured along the wall from its
  **west end** (north/south walls) or **north end** (east/west walls) to the start of the opening.

## Level file schema

```js
window.LEVELS = window.LEVELS || [];
window.LEVELS.push({
  id: 'level-02',                        // unique, also used in the URL: index.html?level=level-02
  meta: { level: 2, title: '...', description: '...', features: ['...'] },
  room: {
    width: 5, depth: 4, height: 2.8, wallThickness: 0.15,
    wallColor: '#dccfbe', ceilingColor: '#f4f1ec',
    floor: { color: '#e6dfd5', groutColor: '#cfc5b8', tileSize: 0.6 },
  },
  openings: [
    { id: 'window-1', type: 'window', wall: 'north', offset: 0.95, width: 3.0, sill: 0.95, height: 1.25, panes: 4 },
    { id: 'door-1', type: 'door', wall: 'south', offset: 1.0, width: 0.9, height: 2.1,
      hinge: 'start' /* or 'end' */, swing: 'in' /* or 'out' */, state: { openAngle: 0 } },
  ],
  objects: [
    { id: 'desk-1', type: 'desk', name: 'Desk 1', position: { x: 0.95, z: 1.05 }, rotation: 180,
      size: { w: 1.8, d: 0.75, h: 0.75 }, color: '#c18c55' },
    // parts that belong to an opening use attachedTo instead of position:
    { id: 'lock-1', type: 'smart_lock', attachedTo: 'door-1', elevation: 1.0,
      device: { kind: 'lock', state: { locked: true } } },
  ],
});
```

Common object fields: `id` (required, unique), `type` (required), `name`, `position`,
`rotation`, `size`, `elevation` / `on` / `mount`, `attachedTo`, `color`, `device`.

## Object types (engine/catalog.js)

| type | Extra fields | Notes |
|---|---|---|
| `desk` | `color` (top), `bodyColor` | Modesty panel on the back (far from the user) |
| `office_chair` | `color` | |
| `monitor` | | Put it `on` a desk, facing the user |
| `keyboard`, `pen_holder` | `color` | |
| `plant` | `potColor` | |
| `cabinet` | `style: 'doors' \| 'glass_top'`, `columns`, `shelves`, `color`, `topColor`, `doorColor`, `frameColor` | `glass_top` = glass doors with binders above, solid doors below |
| `picture_frame` | `color` | Wall-mounted: use `elevation` |
| `ac_split` | | Device kind `ac` |
| `dome_camera` | | Device kind `camera`. `device.fov` (degrees) and `device.range` (m) set the view cone in 2D |
| `led_panel` | `lightColor`, `intensity` (default 14) | Device kind `light`. Adds a real light to the 3D scene. Use `mount: 'ceiling'` |
| `roller_shutter` | `color`, `boxHeight`, `boxDepth` | `attachedTo` a window. Device kind `shutter` |
| `smart_lock` | `elevation` = handle height | `attachedTo` a door. Device kind `lock` |
| `window`, `door` | see the schema above | Live in `openings`, not `objects` |
| anything else | `color` | Drawn as a labelled box, and the Checks panel says so |

## Devices

A device is any object with `device: { kind, state }`. The page builds controls
for it automatically (`KINDS` in `engine/app.js`):

| kind | state fields |
|---|---|
| `light` | `on` (bool), `brightness` (0–100) |
| `shutter` | `closedPercent` (0 = open, 100 = closed) |
| `ac` | `on`, `setTemp` (16–30), `mode` |
| `lock` | `locked` |
| `camera` | `on` |
| doors (openings) | `state.openAngle` (0–90) |

Built-in rules: a locked door can't be opened, and a door can't be locked while it's open.
The state in the level file is the **starting** state.

## Editing in the browser (the user does this without code)

The user can drag furniture in the 2D plan (5 cm grid, Shift for 1 cm steps),
rotate it with buttons or `R`, type exact X / Z / rotation, and undo with Ctrl+Z.
Objects with `on: '<id>'` move and rotate with their host. Openings and
`attachedTo` parts can't be dragged.

These edits, and device changes, are **saved in that browser only** (localStorage
key `smart-room:<level id>`). They override the level file in that browser until
the user presses **Reset to original**. To make an edited layout permanent, ask
the user to press **Copy level data** and paste it to you, then write the new
positions and rotations into the level file.

## How to make the next level

1. Copy the newest file in `levels/` to `levels/level-0N.js`.
2. Change `id` to `level-0N` and update `meta.level`, `meta.title` and `meta.features`.
3. Make the changes for that level.
4. Add `'level-0N.js'` to `levels/manifest.js`.
5. Open `index.html`. The newest level opens by default, and you can switch from the dropdown.
6. Check that the **Checks** panel says "All good". It reports objects outside
   the room, objects through the ceiling, overlapping openings, duplicate ids and unknown types.

Keep old level files unchanged, so every level stays viewable.

## How to add a new object type

Add an entry to `T` in `engine/catalog.js`:

```js
T.my_type = {
  label: 'My type',
  plan(o, ctx) { /* return SVG string; local frame: origin = centre, +y = front, units = metres */ },
  model(o, M, ctx) { const g = M.group(); /* M.box(g, w, h, d, M.mat('#hex'), x, y, z) ... */ return g; },
};
```

- `model` coordinates: the origin is the footprint centre at the object's bottom, y is up, and +z is the front.
- Helpers: `M.box`, `M.cyl`, `M.sphere`, `M.add`, `M.mat(color, {roughness, metalness, emissive})`,
  `M.glass(opacity)`, `M.texture(w, h, drawFn)`, `M.group()`, `M.THREE`.
- Read device state with `(o.device && o.device.state) || {}`.
- If the type is a new device kind, add its controls to `KINDS` in `engine/app.js`.

## Level history

- **Level 1: Smart Office.** 5.00 × 4.00 m office with two desks, a glass file cabinet,
  a low cabinet, plants and a picture. Smart features: camera (corner, NW), Philips
  smart door lock, electric roller shutter, split AC, LED ceiling panel.
