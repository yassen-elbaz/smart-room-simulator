# AI guide: how to edit this project

Read this before changing anything. The project is a room simulator. Each
**level** is one building (one or more rooms) described by one data file, and
the 2D plan and the 3D view are both drawn from that file. **You almost never need to touch the
engine**: to change the room, edit the level file.

## Files

| File | What it is | Edit it when |
|---|---|---|
| `levels/level-XX.js` | The rooms: sizes, walls, openings, objects, device states | Moving, adding or removing anything in a room |
| `levels/manifest.js` | List of level files, in order | Adding a new level |
| `engine/catalog.js` | Every object type: its 2D symbol (`plan`) and its 3D model (`model`) | A new kind of object is needed |
| `engine/core.js` | Rooms, shared walls, wall maths, defaults, the checks shown in the "Checks" panel | Rarely |
| `engine/plan2d.js` | SVG floor-plan renderer | Rarely |
| `engine/view3d.js` | Three.js renderer, lights, cameras, cut-away walls. `View3D.setView([x,y,z], [x,y,z])` aims the camera | Rarely |
| `engine/app.js` | Page UI: level picker, device controls, selection panel | A new device kind needs controls |
| `index.html`, `css/style.css` | Page layout | UI changes |

There is no build step. Open `index.html` in Chrome or Edge, or reload it after
an edit. The 3D view loads Three.js 0.170 from `cdn.jsdelivr.net`, so it needs
internet. Nothing is installed.

`index.html` loads the engine files with a version tag (`engine/core.js?v=2`).
**When you change any file in `engine/`, `css/` or `levels/manifest.js`, bump
that number on every tag** (v=2 → v=3), so browsers that visited the live site
before load the new files instead of a cached copy. Level files are always
loaded fresh.

## Coordinates and conventions (important)

- Units are **metres**. Angles are **degrees**.
- Plan view from above: **x** runs west→east (left→right) and **z** runs north→south (top→bottom).
  In 3D, **y** is up.
- One coordinate grid for the whole level. Each room's interior spans
  `x ∈ [origin.x, origin.x + width]` and `z ∈ [origin.z, origin.z + depth]`
  (a level with a single `room` has its origin at 0, 0). Walls are built *outside* that box.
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
- Openings use `room` + `wall` + `offset`. `offset` is measured along that room's wall from its
  **west end** (north/south walls) or **north end** (east/west walls) to the start of the opening.
  `room` defaults to the first room.
- Objects use plan coordinates; the room an object belongs to is the one its centre is in.

## Level file schema

```js
window.LEVELS = window.LEVELS || [];
window.LEVELS.push({
  id: 'level-02',                        // unique, also used in the URL: index.html?level=level-02
  meta: { level: 2, title: '...', description: '...', features: ['...'] },
  rooms: [                               // (Level 1 uses a single `room: {...}` instead; both work)
    { id: 'office', name: 'Office', origin: { x: 0, z: 0 },   // origin = north-west interior corner
      width: 5, depth: 4, height: 2.8, wallThickness: 0.15,
      wallColor: '#dccfbe', exteriorColor: '#e7e0d5', ceilingColor: '#f4f1ec',
      floor: { color: '#e6dfd5', groutColor: '#cfc5b8', tileSize: 0.6 } },   // optional roughness, gloss
    { id: 'garage', name: 'Garage', origin: { x: 5.15, z: -2.0 },  // 5.15 = office width + wall
      width: 3.5, depth: 6.0, height: 2.8, wallThickness: 0.15,
      shared: { west: 'office' },        // this wall IS the office's east wall: built once
      floor: { color: '#a8a5a0', groutColor: '#97948f', tileSize: 2.0 } },
  ],
  openings: [
    { id: 'window-1', type: 'window', room: 'office', wall: 'north', offset: 0.95, width: 3.0, sill: 0.95, height: 1.25, panes: 4 },
    { id: 'door-1', type: 'door', room: 'office', wall: 'south', offset: 1.0, width: 0.9, height: 2.1,
      hinge: 'start' /* or 'end' */, swing: 'in' /* or 'out' */, state: { openAngle: 0 } },
    { id: 'garage-door-1', type: 'garage_door', room: 'garage', wall: 'south', offset: 0.45, width: 2.6, height: 2.2,
      state: { openPercent: 0 } },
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

**Adding a room next to another:** put its origin one wall thickness past the
neighbour (e.g. east of the office: `x = 5 + 0.15`) and set `shared: { <side>: '<neighbour id>' }`
on the new room, naming its own wall that touches the neighbour. The shared part
is drawn once, with each room's colour on its own side. Rooms with more than one
get a "<name> view" camera button and a name/area label in the plan.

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
| `car` | `color` (paint), `interiorColor` | Four-door saloon, modelled on a red Lancer-style sedan; no logo, blank plates. Default size `w 1.76, d 4.57, h 1.49`. Front (nose) = rotation's front |
| `window`, `door` | see the schema above | Live in `openings`, not `objects` |
| `garage_door` | `color`, `state.openPercent` | Electric roll-up door. Lives in `openings`; controls appear automatically |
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
| garage doors (openings) | `state.openPercent` (0 = closed, 100 = fully up) |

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
   If you changed engine files, bump the `?v=` number in `index.html` too.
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
- **Level 2: Office + Garage.** The Level 1 office plus a 3.50 × 6.00 m garage on its
  east side (shared wall, south fronts aligned). In the garage: a red four-door saloon
  (from the user's photo of a red Mitsubishi Lancer, stylised, no logo or real plate),
  an electric roll-up garage door and a ceiling light. First level with several rooms.
