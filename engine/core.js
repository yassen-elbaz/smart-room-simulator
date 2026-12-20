/* =====================================================================
   engine/core.js — shared geometry and level checking (draws nothing)

   Units: metres. Angles: degrees, clockwise as seen in the 2D plan.
   Plan axes: x → east (right), z → south (down). In 3D, y is up.
   An object's local frame: origin = centre of its footprint at its
   bottom, local +x = its width, local +z = its FRONT.

   A level has one or more rooms. Each room is a rectangle placed at
   `origin` (its north-west interior corner) with walls built outside it.
   Old levels with a single `room` still work.
   ===================================================================== */
(function () {
  'use strict';
  const Core = {};

  Core.WALLS = ['north', 'east', 'south', 'west'];
  const OPP = { north: 'south', south: 'north', east: 'west', west: 'east' };

  /** Rotate a local (x, z) vector by `deg` clockwise in the plan. */
  Core.rotate = function (deg, x, z) {
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return { x: x * c - z * s, z: x * s + z * c };
  };

  /**
   * Wall frame of one room. Local +z points INTO the room and the wall
   * body sits at local z ∈ [-thickness, 0]. `along` (a) runs west→east on
   * north/south walls and north→south on east/west walls, from the room's
   * origin. World position along the wall = centre + sign * localX.
   */
  Core.wall = function (room, name) {
    const ox = room.origin.x, oz = room.origin.z, W = room.width, D = room.depth;
    const map = {
      north: { length: W, rot: 0, sign: 1, at: (a) => ({ x: ox + a, z: oz }) },
      east: { length: D, rot: 90, sign: 1, at: (a) => ({ x: ox + W, z: oz + a }) },
      south: { length: W, rot: 180, sign: -1, at: (a) => ({ x: ox + a, z: oz + D }) },
      west: { length: D, rot: -90, sign: -1, at: (a) => ({ x: ox, z: oz + a }) },
    };
    const w = map[name];
    if (!w) throw new Error('Unknown wall "' + name + '"');
    // north/south walls run past the corners (ext) so corners are closed
    const def = name === 'north' || name === 'south' ? room.wallThickness : 0;
    const ext = (room._ext && room._ext[name]) || { s: def, e: def };
    const skip = (room._skip && room._skip[name]) || [];
    return Object.assign({ name, ext, skip }, w);
  };

  Core.openingBottom = (op) => (op.type === 'window' ? op.sill || 0 : 0);
  Core.openingTop = (op) => Core.openingBottom(op) + op.height;

  /** Local frame of an opening: origin on the inner wall face, at the opening centre, floor level. */
  Core.openingFrame = function (room, op) {
    const w = Core.wall(room, op.wall);
    const p = w.at(op.offset + op.width / 2);
    return { x: p.x, z: p.z, rot: w.rot, sign: w.sign, wall: w };
  };

  // remove along-ranges [s0, s1] from wall pieces
  function subtract(pieces, skips) {
    let out = pieces;
    skips.forEach(([s0, s1]) => {
      const next = [];
      out.forEach((p) => {
        if (s1 <= p.a0 || s0 >= p.a1) return next.push(p);
        if (s0 > p.a0) next.push(Object.assign({}, p, { a1: s0 }));
        if (s1 < p.a1) next.push(Object.assign({}, p, { a0: s1 }));
      });
      out = next;
    });
    return out;
  }

  /** Solid pieces of one room wall once openings (and shared parts) are cut out: [{a0, a1, y0, y1}]. */
  Core.wallPieces = function (room, wallName, openings) {
    const w = Core.wall(room, wallName), H = room.height;
    const ops = openings
      .filter((o) => o.wall === wallName && (o._room ? o._room === room : true))
      .map((o) => ({ a0: o.offset, a1: o.offset + o.width, b: Core.openingBottom(o), t: Core.openingTop(o) }))
      .sort((p, q) => p.a0 - q.a0);
    const pieces = [];
    let cur = -w.ext.s;
    for (const o of ops) {
      if (o.a0 > cur) pieces.push({ a0: cur, a1: o.a0, y0: 0, y1: H });
      if (o.b > 0) pieces.push({ a0: o.a0, a1: o.a1, y0: 0, y1: o.b });
      if (o.t < H) pieces.push({ a0: o.a0, a1: o.a1, y0: o.t, y1: H });
      cur = Math.max(cur, o.a1);
    }
    if (cur < w.length + w.ext.e) pieces.push({ a0: cur, a1: w.length + w.ext.e, y0: 0, y1: H });
    return subtract(pieces, w.skip).filter((p) => p.a1 - p.a0 > 0.001);
  };

  /** World corners of an object's footprint. */
  Core.footprint = function (o) {
    const { w, d } = o.size;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const p = Core.rotate(o.rotation || 0, (sx * w) / 2, (sz * d) / 2);
      return { x: o.position.x + p.x, z: o.position.z + p.z };
    });
  };

  Core.inRoom = (r, x, z, pad) => {
    pad = pad == null ? 0.005 : pad;
    return x >= r.origin.x - pad && x <= r.origin.x + r.width + pad && z >= r.origin.z - pad && z <= r.origin.z + r.depth + pad;
  };
  /** The room a plan point is in (or null). Accepts a prepared level or a room list. */
  Core.roomAt = (p, x, z) => (Array.isArray(p) ? p : p.rooms).find((r) => Core.inRoom(r, x, z, 0.005)) || null;

  const SIZE_DEFAULT = { w: 0.5, d: 0.5, h: 0.5 };
  const ROOM_DEFAULT = { width: 5, depth: 4, height: 2.8, wallThickness: 0.15 };
  const OPENING_DEFAULTS = {
    window: { sill: 0.9, height: 1.2, width: 1.2, offset: 0 },
    door: { height: 2.1, width: 0.9, offset: 0, hinge: 'start', swing: 'in' },
    garage_door: { height: 2.2, width: 2.5, offset: 0 },
  };

  /**
   * Turn raw level data into a ready-to-draw structure, filling defaults,
   * resolving rooms, shared walls and elevations, and listing problems
   * (shown in the "Checks" panel). The raw level is never modified.
   */
  Core.prepare = function (level, catalog) {
    const issues = [];
    const seen = {};
    const checkId = (id, what) => {
      if (!id) issues.push('A ' + what + ' has no "id".');
      else if (seen[id]) issues.push('Duplicate id "' + id + '".');
      seen[id] = true;
    };
    const knownType = (t) => !catalog || catalog.has(t);

    /* ---- rooms ---- */
    const rawRooms = level.rooms && level.rooms.length
      ? level.rooms
      : [Object.assign({ id: 'room', name: (level.meta && level.meta.title) || 'Room' }, level.room || {})];
    const rooms = rawRooms.map((r, i) => {
      const o = Object.assign({}, ROOM_DEFAULT, r);
      o.id = o.id || 'room-' + (i + 1);
      o.name = o.name || o.id;
      o.origin = Object.assign({ x: 0, z: 0 }, r.origin);
      o.exteriorColor = o.exteriorColor || o.wallColor;
      o._ext = {}; o._skip = {}; o._faces = {};
      Core.WALLS.forEach((w) => {
        const d = w === 'north' || w === 'south' ? o.wallThickness : 0;
        o._ext[w] = { s: d, e: d };
        o._skip[w] = [];
      });
      checkId(o.id, 'room');
      return o;
    });
    const roomById = {};
    rooms.forEach((r) => (roomById[r.id] = r));

    // shared walls: room B leaves out the part of its wall that room A already builds
    rooms.forEach((B) => {
      Object.keys(B.shared || {}).forEach((wn) => {
        const A = roomById[B.shared[wn]];
        if (!A || !OPP[wn]) {
          issues.push(B.id + ': "shared.' + wn + '" must name another room id.');
          return;
        }
        const tA = A.wallThickness, tB = B.wallThickness;
        const alongZ = wn === 'east' || wn === 'west';
        const lo = alongZ ? A.origin.z - tA : A.origin.x - tA;
        const hi = alongZ ? A.origin.z + A.depth + tA : A.origin.x + A.width + tA;
        const base = alongZ ? B.origin.z : B.origin.x;
        B._skip[wn].push([lo - base, hi - base]);
        A._faces[OPP[wn]] = B; // A's wall on that side faces into B
        if (alongZ) {
          const side = wn === 'west' ? 's' : 'e';
          if (B.origin.z - tB >= lo - 1e-6 && B.origin.z <= hi + 1e-6) B._ext.north[side] = 0;
          if (B.origin.z + B.depth >= lo - 1e-6 && B.origin.z + B.depth + tB <= hi + 1e-6) B._ext.south[side] = 0;
        }
      });
    });

    /* ---- openings ---- */
    const openings = (level.openings || []).map((op) => {
      checkId(op.id, 'opening');
      const o = Object.assign({}, OPENING_DEFAULTS[op.type] || {}, op);
      o.room = o.room || rooms[0].id;
      o._room = roomById[o.room];
      if (!o._room) {
        issues.push(o.id + ': room "' + o.room + '" does not exist.');
        o._room = rooms[0];
        o.room = rooms[0].id;
      }
      if (op.type === 'door') o.state = Object.assign({ openAngle: 0 }, op.state);
      if (op.type === 'garage_door') o.state = Object.assign({ openPercent: 0 }, op.state);
      if (!Core.WALLS.includes(o.wall)) {
        issues.push(o.id + ': "wall" must be north, east, south or west.');
        o.wall = 'north';
      }
      const L = Core.wall(o._room, o.wall).length;
      if (o.offset < -1e-6 || o.offset + o.width > L + 1e-6)
        issues.push(o.id + ': does not fit on the ' + o.wall + ' wall of ' + o._room.name + ' (wall length ' + L + ' m).');
      if (Core.openingTop(o) > o._room.height + 1e-6) issues.push(o.id + ': taller than the room.');
      if (!knownType(o.type)) issues.push(o.id + ': unknown type "' + o.type + '".');
      return o;
    });
    const openingById = {};
    openings.forEach((o) => (openingById[o.id] = o));
    rooms.forEach((r) => Core.WALLS.forEach((wn) => {
      const list = openings.filter((o) => o._room === r && o.wall === wn).sort((a, b) => a.offset - b.offset);
      for (let i = 1; i < list.length; i++)
        if (list[i].offset < list[i - 1].offset + list[i - 1].width - 1e-6)
          issues.push(list[i - 1].id + ' and ' + list[i].id + ' overlap on the ' + wn + ' wall of ' + r.name + '.');
    }));

    /* ---- objects ---- */
    const raw = level.objects || [];
    const rawById = {};
    raw.forEach((o) => {
      checkId(o.id, 'object');
      rawById[o.id] = o;
    });
    const sizeOf = (o) => Object.assign({}, SIZE_DEFAULT, o.size);
    const roomOfRaw = (o) => (o.position && Core.roomAt(rooms, o.position.x, o.position.z)) || rooms[0];
    const elevOf = (o, depth) => {
      if (o.mount === 'ceiling') return roomOfRaw(o).height - sizeOf(o).h;
      if (o.on && rawById[o.on] && depth < 10) {
        const t = rawById[o.on];
        return elevOf(t, depth + 1) + sizeOf(t).h;
      }
      return o.elevation || 0;
    };

    const objects = raw.map((o) => {
      const out = Object.assign({ rotation: 0, position: { x: 0, z: 0 } }, o);
      out.size = sizeOf(o);
      out._elev = elevOf(o, 0);
      if (!knownType(o.type)) issues.push(o.id + ': unknown type "' + o.type + '" — drawn as a plain box.');
      if (o.on && !rawById[o.on]) issues.push(o.id + ': "on" points to missing id "' + o.on + '".');
      if (o.attachedTo) {
        if (!openingById[o.attachedTo]) issues.push(o.id + ': "attachedTo" must be an opening id (got "' + o.attachedTo + '").');
      } else {
        const fp = Core.footprint(out);
        if (!rooms.some((r) => fp.every((p) => Core.inRoom(r, p.x, p.z)))) issues.push(o.id + ': is not fully inside a room.');
        const r = roomOfRaw(o);
        if (out._elev + out.size.h > r.height + 0.005) issues.push(o.id + ': goes through the ceiling.');
      }
      return out;
    });

    const byId = {};
    openings.forEach((o) => (byId[o.id] = o));
    objects.forEach((o) => (byId[o.id] = o));

    const bounds = {
      minX: Math.min(...rooms.map((r) => r.origin.x - r.wallThickness)),
      minZ: Math.min(...rooms.map((r) => r.origin.z - r.wallThickness)),
      maxX: Math.max(...rooms.map((r) => r.origin.x + r.width + r.wallThickness)),
      maxZ: Math.max(...rooms.map((r) => r.origin.z + r.depth + r.wallThickness)),
    };
    return { id: level.id, meta: level.meta || {}, rooms, room: rooms[0], openings, objects, byId, issues, bounds };
  };

  window.Core = Core;
})();
