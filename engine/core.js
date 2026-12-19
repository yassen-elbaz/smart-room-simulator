/* =====================================================================
   engine/core.js — shared geometry and level checking (draws nothing)

   Units: metres. Angles: degrees, clockwise as seen in the 2D plan.
   Plan axes: x → east (right), z → south (down). In 3D, y is up.
   An object's local frame: origin = centre of its footprint at its
   bottom, local +x = its width, local +z = its FRONT.
   ===================================================================== */
(function () {
  'use strict';
  const Core = {};

  Core.WALLS = ['north', 'east', 'south', 'west'];

  /** Rotate a local (x, z) vector by `deg` clockwise in the plan. */
  Core.rotate = function (deg, x, z) {
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return { x: x * c - z * s, z: x * s + z * c };
  };

  /**
   * Wall frame. For every wall: local +z points INTO the room, the wall
   * body sits at local z ∈ [-thickness, 0]. `along` (a) runs west→east on
   * north/south walls and north→south on east/west walls.
   * World position along the wall = centre + sign * localX.
   */
  Core.wall = function (room, name) {
    const W = room.width, D = room.depth;
    const map = {
      north: { length: W, rot: 0, sign: 1, at: (a) => ({ x: a, z: 0 }) },
      east: { length: D, rot: 90, sign: 1, at: (a) => ({ x: W, z: a }) },
      south: { length: W, rot: 180, sign: -1, at: (a) => ({ x: a, z: D }) },
      west: { length: D, rot: -90, sign: -1, at: (a) => ({ x: 0, z: a }) },
    };
    const w = map[name];
    if (!w) throw new Error('Unknown wall "' + name + '"');
    // north/south walls run past the corners so the corners are closed
    const ext = name === 'north' || name === 'south' ? room.wallThickness : 0;
    return Object.assign({ name, ext }, w);
  };

  Core.openingBottom = (op) => (op.type === 'door' ? 0 : op.sill || 0);
  Core.openingTop = (op) => Core.openingBottom(op) + op.height;

  /** Local frame of an opening: origin on the inner wall face, at the opening centre, floor level. */
  Core.openingFrame = function (room, op) {
    const w = Core.wall(room, op.wall);
    const p = w.at(op.offset + op.width / 2);
    return { x: p.x, z: p.z, rot: w.rot, sign: w.sign, wall: w };
  };

  /** Solid pieces of a wall once its openings are cut out: [{a0, a1, y0, y1}]. */
  Core.wallPieces = function (room, wallName, openings) {
    const w = Core.wall(room, wallName), H = room.height;
    const ops = openings
      .filter((o) => o.wall === wallName)
      .map((o) => ({ a0: o.offset, a1: o.offset + o.width, b: Core.openingBottom(o), t: Core.openingTop(o) }))
      .sort((p, q) => p.a0 - q.a0);
    const pieces = [];
    let cur = -w.ext;
    for (const o of ops) {
      if (o.a0 > cur) pieces.push({ a0: cur, a1: o.a0, y0: 0, y1: H });
      if (o.b > 0) pieces.push({ a0: o.a0, a1: o.a1, y0: 0, y1: o.b });
      if (o.t < H) pieces.push({ a0: o.a0, a1: o.a1, y0: o.t, y1: H });
      cur = Math.max(cur, o.a1);
    }
    if (cur < w.length + w.ext) pieces.push({ a0: cur, a1: w.length + w.ext, y0: 0, y1: H });
    return pieces;
  };

  /** World corners of an object's footprint. */
  Core.footprint = function (o) {
    const { w, d } = o.size;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const p = Core.rotate(o.rotation || 0, (sx * w) / 2, (sz * d) / 2);
      return { x: o.position.x + p.x, z: o.position.z + p.z };
    });
  };

  const SIZE_DEFAULT = { w: 0.5, d: 0.5, h: 0.5 };
  const OPENING_DEFAULTS = {
    window: { sill: 0.9, height: 1.2, width: 1.2, offset: 0 },
    door: { height: 2.1, width: 0.9, offset: 0, hinge: 'start', swing: 'in' },
  };

  /**
   * Turn raw level data into a ready-to-draw structure, filling defaults,
   * resolving elevations and listing problems (shown in the "Checks" panel).
   * The raw level is never modified.
   */
  Core.prepare = function (level, catalog) {
    const issues = [];
    const room = Object.assign({ width: 5, depth: 4, height: 2.8, wallThickness: 0.15 }, level.room || {});
    const seen = {};
    const checkId = (id, what) => {
      if (!id) issues.push('A ' + what + ' has no "id".');
      else if (seen[id]) issues.push('Duplicate id "' + id + '".');
      seen[id] = true;
    };
    const knownType = (t) => !catalog || catalog.has(t);

    const openings = (level.openings || []).map((op) => {
      checkId(op.id, 'opening');
      const o = Object.assign({}, OPENING_DEFAULTS[op.type] || {}, op);
      if (op.type === 'door') o.state = Object.assign({ openAngle: 0 }, op.state);
      if (!Core.WALLS.includes(o.wall)) {
        issues.push(o.id + ': "wall" must be north, east, south or west.');
        o.wall = 'north';
      }
      const L = Core.wall(room, o.wall).length;
      if (o.offset < -1e-6 || o.offset + o.width > L + 1e-6)
        issues.push(o.id + ': does not fit on the ' + o.wall + ' wall (wall length ' + L + ' m).');
      if (Core.openingTop(o) > room.height + 1e-6) issues.push(o.id + ': taller than the room.');
      if (!knownType(o.type)) issues.push(o.id + ': unknown type "' + o.type + '".');
      return o;
    });
    const openingById = {};
    openings.forEach((o) => (openingById[o.id] = o));
    // openings on the same wall must not overlap
    Core.WALLS.forEach((wn) => {
      const list = openings.filter((o) => o.wall === wn).sort((a, b) => a.offset - b.offset);
      for (let i = 1; i < list.length; i++)
        if (list[i].offset < list[i - 1].offset + list[i - 1].width - 1e-6)
          issues.push(list[i - 1].id + ' and ' + list[i].id + ' overlap on the ' + wn + ' wall.');
    });

    const raw = level.objects || [];
    const rawById = {};
    raw.forEach((o) => {
      checkId(o.id, 'object');
      rawById[o.id] = o;
    });
    const sizeOf = (o) => Object.assign({}, SIZE_DEFAULT, o.size);
    const elevOf = (o, depth) => {
      if (o.mount === 'ceiling') return room.height - sizeOf(o).h;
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
        const out_of_room = Core.footprint(out).some(
          (p) => p.x < -0.005 || p.z < -0.005 || p.x > room.width + 0.005 || p.z > room.depth + 0.005
        );
        if (out_of_room) issues.push(o.id + ': sticks out of the room.');
        if (out._elev + out.size.h > room.height + 0.005) issues.push(o.id + ': goes through the ceiling.');
      }
      return out;
    });

    const byId = {};
    openings.forEach((o) => (byId[o.id] = o));
    objects.forEach((o) => (byId[o.id] = o));
    return { id: level.id, meta: level.meta || {}, room, openings, objects, byId, issues };
  };

  window.Core = Core;
})();
