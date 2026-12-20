/* =====================================================================
   LEVEL 2 — Office + Garage
     Office: interior 5.00 m × 4.00 m (same as Level 1)
     Garage: interior 3.50 m × 6.00 m, on the EAST (right) side of the
             office, sharing the office's east wall. Its south (street)
             side lines up with the office front.

   This file is the ONLY source of truth for this level. Both the 2D plan
   and the 3D view are drawn from it. Edit numbers here, reload the page.

   Coordinates (metres), seen from above in the 2D plan — ONE grid for
   the whole level:
     x = 0 at the office WEST wall, growing to the EAST (right)
     z = 0 at the office NORTH (window) wall, growing to the SOUTH (down)
     The garage interior spans x 5.15 → 8.65 and z −2.00 → 4.00.
     elevation = height of the object's bottom above the floor
     rotation  = degrees, clockwise in the plan. At 0 the object's front
                 faces south (down in the plan); 90 = faces west,
                 180 = faces north, -90 = faces east.
   Full field reference: AI_GUIDE.md
   ===================================================================== */
window.LEVELS = window.LEVELS || [];
window.LEVELS.push({
  id: 'level-02',

  meta: {
    level: 2,
    title: 'Office + Garage',
    description: 'The Level 1 office with a garage added on its east side: a red saloon car, an electric roll-up garage door and a ceiling light.',
    features: [
      'Outdoor Camera',
      'Philips Smart Door Lock',
      'Roller Shutter (Electric)',
      'Air Conditioner (Split Unit)',
      'LED Panel Light (Indoor Lighting)',
      'Garage with car (red saloon)',
      'Electric garage door',
      'Garage ceiling light',
    ],
  },

  // Each room is a rectangle; origin = its north-west interior corner.
  // shared: { west: 'office' } = the garage's west wall IS the office's
  // east wall, so it is built only once.
  rooms: [
    {
      id: 'office', name: 'Office',
      origin: { x: 0, z: 0 },
      width: 5.0, depth: 4.0, height: 2.8, wallThickness: 0.15,
      wallColor: '#dccfbe', exteriorColor: '#e7e0d5', ceilingColor: '#f4f1ec',
      floor: { color: '#e6dfd5', groutColor: '#cfc5b8', tileSize: 0.6 },
    },
    {
      id: 'garage', name: 'Garage',
      origin: { x: 5.15, z: -2.0 },
      width: 3.5, depth: 6.0, height: 2.8, wallThickness: 0.15,
      wallColor: '#d3d0ca', exteriorColor: '#e7e0d5', ceilingColor: '#eceae6',
      floor: { color: '#a8a5a0', groutColor: '#97948f', tileSize: 2.0, roughness: 0.75, gloss: 0.1 },
      shared: { west: 'office' },
    },
  ],

  // Holes in walls. offset = distance along the wall from its west end
  // (north/south walls) or north end (east/west walls) to the opening's start.
  openings: [
    {
      id: 'window-1', type: 'window', name: 'Window', room: 'office',
      wall: 'north', offset: 0.95, width: 3.0, sill: 0.95, height: 1.25,
      panes: 4, frameColor: '#3d3d3d',
    },
    {
      id: 'door-1', type: 'door', name: 'Entrance door', room: 'office',
      wall: 'south', offset: 1.0, width: 0.9, height: 2.1,
      hinge: 'start',   // 'start' = hinge at the low-offset end (west side here)
      swing: 'in',      // opens into the room
      color: '#9b6b3f',
      state: { openAngle: 0 },
    },
    {
      id: 'garage-door-1', type: 'garage_door', name: 'Garage door (electric)', room: 'garage',
      wall: 'south', offset: 0.45, width: 2.6, height: 2.2,  // offset from the garage's west end
      color: '#dcd9d3',
      state: { openPercent: 0 },  // 0 = closed, 100 = fully rolled up
    },
  ],

  objects: [
    // ---------------- Desk 1 (north-west, user sits by the window) ----------------
    { id: 'desk-1', type: 'desk', name: 'Desk 1',
      position: { x: 0.95, z: 1.05 }, rotation: 180,
      size: { w: 1.8, d: 0.75, h: 0.75 }, color: '#c18c55', bodyColor: '#8e5c2f' },
    { id: 'chair-1', type: 'office_chair', name: 'Chair 1',
      position: { x: 0.95, z: 0.42 }, rotation: 0,
      size: { w: 0.6, d: 0.6, h: 1.1 } },
    { id: 'monitor-1', type: 'monitor', on: 'desk-1',
      position: { x: 0.95, z: 1.22 }, rotation: 180,
      size: { w: 0.55, d: 0.2, h: 0.45 } },
    { id: 'keyboard-1', type: 'keyboard', on: 'desk-1',
      position: { x: 0.95, z: 0.9 }, rotation: 180,
      size: { w: 0.44, d: 0.14, h: 0.02 } },
    { id: 'pen-holder-1', type: 'pen_holder', on: 'desk-1',
      position: { x: 1.5, z: 1.0 }, size: { w: 0.08, d: 0.08, h: 0.11 } },
    { id: 'plant-1', type: 'plant', on: 'desk-1',
      position: { x: 1.62, z: 1.25 }, size: { w: 0.18, d: 0.18, h: 0.38 } },

    // ---------------- Desk 2 (south-east, user faces the window) ----------------
    { id: 'desk-2', type: 'desk', name: 'Desk 2',
      position: { x: 3.95, z: 3.12 }, rotation: 0,
      size: { w: 2.0, d: 0.7, h: 0.75 }, color: '#c18c55', bodyColor: '#8e5c2f' },
    { id: 'chair-2', type: 'office_chair', name: 'Chair 2',
      position: { x: 3.95, z: 3.62 }, rotation: 180,
      size: { w: 0.6, d: 0.6, h: 1.1 } },
    { id: 'monitor-2', type: 'monitor', on: 'desk-2',
      position: { x: 3.95, z: 2.92 }, rotation: 0,
      size: { w: 0.55, d: 0.2, h: 0.45 } },
    { id: 'keyboard-2', type: 'keyboard', on: 'desk-2',
      position: { x: 3.95, z: 3.22 }, rotation: 0,
      size: { w: 0.44, d: 0.14, h: 0.02 } },
    { id: 'pen-holder-2', type: 'pen_holder', on: 'desk-2',
      position: { x: 3.35, z: 3.15 }, size: { w: 0.08, d: 0.08, h: 0.11 } },
    { id: 'plant-3', type: 'plant', on: 'desk-2',
      position: { x: 3.1, z: 2.95 }, size: { w: 0.18, d: 0.18, h: 0.38 } },

    // ---------------- Storage ----------------
    { id: 'cabinet-1', type: 'cabinet', name: 'Glass file cabinet',
      position: { x: 4.775, z: 1.5 }, rotation: 90,          // against east wall, faces west
      size: { w: 1.35, d: 0.45, h: 2.0 },
      style: 'glass_top', columns: 3, shelves: 4,
      color: '#8e5c2f', doorColor: '#a7a39c', frameColor: '#8a8782' },
    { id: 'cabinet-2', type: 'cabinet', name: 'Low cabinet',
      position: { x: 0.225, z: 3.18 }, rotation: -90,        // against west wall, faces east
      size: { w: 1.6, d: 0.45, h: 0.9 },
      style: 'doors', columns: 2,
      color: '#9a968f', topColor: '#a87442', doorColor: '#aba79f' },
    { id: 'plant-2', type: 'plant', on: 'cabinet-2',
      position: { x: 0.23, z: 2.65 }, size: { w: 0.3, d: 0.3, h: 0.5 } },

    // ---------------- Decoration ----------------
    { id: 'picture-1', type: 'picture_frame', name: 'Framed picture',
      position: { x: 0.015, z: 1.95 }, rotation: -90, elevation: 1.25,
      size: { w: 0.6, d: 0.03, h: 0.75 } },

    // ---------------- Smart devices (Key Features) ----------------
    { id: 'camera-1', type: 'dome_camera', name: 'Outdoor Camera',
      position: { x: 0.1, z: 0.1 }, rotation: -45, elevation: 2.5,
      size: { w: 0.14, d: 0.14, h: 0.16 },
      device: { kind: 'camera', fov: 90, range: 5.5, state: { on: true } } },

    { id: 'lock-1', type: 'smart_lock', name: 'Philips Smart Door Lock',
      attachedTo: 'door-1', elevation: 1.0,
      device: { kind: 'lock', state: { locked: true } } },

    { id: 'shutter-1', type: 'roller_shutter', name: 'Roller Shutter (Electric)',
      attachedTo: 'window-1', color: '#9c968d',
      device: { kind: 'shutter', state: { closedPercent: 40 } } },

    { id: 'ac-1', type: 'ac_split', name: 'Air Conditioner (Split Unit)',
      position: { x: 4.5, z: 0.12 }, rotation: 0, elevation: 2.25,
      size: { w: 0.85, d: 0.22, h: 0.3 },
      device: { kind: 'ac', state: { on: true, setTemp: 24, mode: 'cool' } } },

    { id: 'light-1', type: 'led_panel', name: 'LED Panel Light',
      position: { x: 2.5, z: 2.0 }, mount: 'ceiling',
      size: { w: 1.2, d: 0.3, h: 0.04 },
      device: { kind: 'light', state: { on: true, brightness: 100 } } },

    // ---------------- Garage ----------------
    // Red four-door saloon (modelled on the user's photo). Nose faces the
    // garage door (south). size: w = width, d = length, h = height.
    { id: 'car-1', type: 'car', name: 'Car (red saloon)',
      position: { x: 6.9, z: 1.0 }, rotation: 0,
      size: { w: 1.76, d: 4.57, h: 1.49 },
      color: '#b3121f', interiorColor: '#d8c9a8' },

    { id: 'light-2', type: 'led_panel', name: 'Garage ceiling light',
      position: { x: 6.9, z: 1.0 }, mount: 'ceiling',
      size: { w: 1.2, d: 0.3, h: 0.04 },
      device: { kind: 'light', state: { on: true, brightness: 100 } } },
  ],
});
