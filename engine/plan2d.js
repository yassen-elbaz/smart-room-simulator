/* =====================================================================
   engine/plan2d.js — draws the prepared level as an SVG floor plan.
   1 SVG unit = 1 metre. SVG x = world x, SVG y = world z.
   ===================================================================== */
(function () {
  'use strict';
  const Plan2D = {};
  let el = null, onSelect = null, dragCbs = null, drag = null, justDragged = false;
  const f = (v) => +(+v).toFixed(4);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** Mouse position in plan metres. */
  function planPoint(e) {
    const svg = el.querySelector('svg');
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }

  /**
   * dragHandlers: { canDrag(id), start(id), move(id, dx, dz, fine), end(id) }
   * dx/dz = total mouse movement in metres since the press.
   */
  Plan2D.init = function (container, selectCb, dragHandlers) {
    el = container;
    onSelect = selectCb;
    dragCbs = dragHandlers || null;
    el.addEventListener('click', (e) => {
      if (justDragged) { justDragged = false; return; }
      const g = e.target.closest('[data-id]');
      onSelect(g ? g.getAttribute('data-id') : null);
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !dragCbs) return;
      const g = e.target.closest('[data-id]');
      if (!g || !dragCbs.canDrag(g.getAttribute('data-id'))) return;
      const p = planPoint(e);
      drag = { id: g.getAttribute('data-id'), x0: p.x, z0: p.y, started: false };
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = planPoint(e), dx = p.x - drag.x0, dz = p.y - drag.z0;
      if (!drag.started) {
        if (Math.hypot(dx, dz) < 0.03) return;
        if (dragCbs.start(drag.id) === false) { drag = null; return; }
        drag.started = true;
        el.classList.add('dragging');
      }
      dragCbs.move(drag.id, dx, dz, e.shiftKey);
    });
    const end = () => {
      if (!drag) return;
      if (drag.started) { justDragged = true; dragCbs.end(drag.id); }
      el.classList.remove('dragging');
      drag = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };

  function ctxFor(p, frame, hostId, room) {
    return {
      room: room || p.room,
      frame,
      attached(host) {
        return p.objects
          .filter((o) => o.attachedTo === hostId)
          .map((o) => `<g data-id="${esc(o.id)}" class="item">${Catalog.get(o.type).plan(o, Object.assign(ctxFor(p, frame, o.id, room), { host }))}</g>`)
          .join('');
      },
    };
  }

  // mix a #rrggbb colour toward white (k = 0..1), for pale plan floors
  function pale(hex, k) {
    const n = parseInt(String(hex || '#e6dfd5').slice(1), 16);
    const ch = (v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0');
    return '#' + ch((n >> 16) & 255) + ch((n >> 8) & 255) + ch(n & 255);
  }

  function dimLine(x1, y1, x2, y2, label, vertical) {
    const tick = vertical
      ? `<line x1="${f(x1 - 0.08)}" y1="${f(y1)}" x2="${f(x1 + 0.08)}" y2="${f(y1)}"/><line x1="${f(x2 - 0.08)}" y1="${f(y2)}" x2="${f(x2 + 0.08)}" y2="${f(y2)}"/>`
      : `<line x1="${f(x1)}" y1="${f(y1 - 0.08)}" x2="${f(x1)}" y2="${f(y1 + 0.08)}"/><line x1="${f(x2)}" y1="${f(y2 - 0.08)}" x2="${f(x2)}" y2="${f(y2 + 0.08)}"/>`;
    const text = vertical
      ? `<text transform="translate(${f(x1 - 0.1)} ${f((y1 + y2) / 2)}) rotate(-90)" font-size="0.17" text-anchor="middle" stroke="none" fill="#222">${label}</text>`
      : `<text x="${f((x1 + x2) / 2)}" y="${f(y1 - 0.09)}" font-size="0.17" text-anchor="middle" stroke="none" fill="#222">${label}</text>`;
    return `<g stroke="#222" stroke-width="0.012"><line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" marker-start="url(#arr)" marker-end="url(#arr)"/>${tick}${text}</g>`;
  }

  Plan2D.render = function (p, opts) {
    opts = opts || {};
    const B = p.bounds, m = 0.9;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(B.minX - m)} ${f(B.minZ - m)} ${f(B.maxX - B.minX + 2 * m)} ${f(B.maxZ - B.minZ + 2 * m)}" preserveAspectRatio="xMidYMid meet">`;
    s += '<defs>';
    p.rooms.forEach((r, i) => {
      const fl = r.floor || {}, ts = fl.tileSize || 0.6;
      s += `<pattern id="tiles-${i}" patternUnits="userSpaceOnUse" x="${f(r.origin.x)}" y="${f(r.origin.z)}" width="${ts}" height="${ts}">
        <rect width="${ts}" height="${ts}" fill="${pale(fl.color, 0.6)}"/>
        <path d="M ${ts} 0 L 0 0 0 ${ts}" fill="none" stroke="${pale(fl.groutColor || fl.color, 0.45)}" stroke-width="0.01"/>
      </pattern>`;
    });
    // one clip per room: view cones etc. stay inside the room they are in
    s += p.rooms.map((r, i) => `<clipPath id="roomClip-${i}"><rect x="${f(r.origin.x)}" y="${f(r.origin.z)}" width="${f(r.width)}" height="${f(r.depth)}"/></clipPath>`).join('');
    s += `
      <marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="0.13" markerHeight="0.13" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" fill="#222"/>
      </marker></defs>`;
    p.rooms.forEach((r, i) => {
      s += `<rect x="${f(r.origin.x)}" y="${f(r.origin.z)}" width="${f(r.width)}" height="${f(r.depth)}" fill="url(#tiles-${i})"/>`;
    });

    // walls (solid parts only; openings leave a gap)
    p.rooms.forEach((r) => {
      const t = r.wallThickness;
      Core.WALLS.forEach((name) => {
        const w = Core.wall(r, name), o = w.at(w.length / 2);
        let inner = '';
        Core.wallPieces(r, name, p.openings)
          .filter((pc) => pc.y0 === 0 && pc.y1 === r.height)
          .forEach((pc) => {
            const x0 = w.sign * (pc.a0 - w.length / 2), x1 = w.sign * (pc.a1 - w.length / 2);
            inner += `<rect x="${f(Math.min(x0, x1))}" y="${f(-t)}" width="${f(Math.abs(x1 - x0))}" height="${f(t)}" fill="#2d2d2d"/>`;
          });
        s += `<g transform="translate(${f(o.x)} ${f(o.z)}) rotate(${w.rot})">${inner}</g>`;
      });
    });

    // openings (+ the parts attached to them)
    p.openings.forEach((op) => {
      const fr = Core.openingFrame(op._room, op);
      s += `<g data-id="${esc(op.id)}" class="item" transform="translate(${f(fr.x)} ${f(fr.z)}) rotate(${fr.rot})">${Catalog.get(op.type).plan(op, ctxFor(p, fr, op.id, op._room))}</g>`;
    });

    // free objects, lowest first so things on desks are drawn on top
    p.objects
      .filter((o) => !o.attachedTo)
      .slice()
      .sort((a, b) => a._elev - b._elev)
      .forEach((o) => {
        const e = Catalog.get(o.type);
        const room = Core.roomAt(p, o.position.x, o.position.z) || p.room;
        let g = `<g data-id="${esc(o.id)}" class="item movable${o.mount === 'ceiling' ? ' ceiling' : ''}" transform="translate(${f(o.position.x)} ${f(o.position.z)}) rotate(${f(o.rotation)})">${e.plan(o, ctxFor(p, null, o.id, room))}</g>`;
        if (e.planClip) g = `<g clip-path="url(#roomClip-${p.rooms.indexOf(room)})">${g}</g>`;
        s += g;
      });

    // room names + areas (only when there is more than one room)
    if (p.rooms.length > 1) {
      p.rooms.forEach((r) => {
        const at = r.labelAt || { x: r.origin.x + r.width / 2, z: r.origin.z + r.depth - 0.4 };
        s += `<g class="room-name" pointer-events="none"><text x="${f(at.x)}" y="${f(at.z)}">${esc(r.name)}</text>
          <text x="${f(at.x)}" y="${f(at.z + 0.16)}" class="area">${(r.width * r.depth).toFixed(1)} m²</text></g>`;
      });
    }

    // dimensions: each room's width above it; depth on the west side for the
    // westernmost room(s), on the east side for the others
    s += '<g class="dims">';
    p.rooms.forEach((r) => {
      const x0 = r.origin.x, z0 = r.origin.z, x1 = x0 + r.width, z1 = z0 + r.depth;
      s += dimLine(x0, z0 - r.wallThickness - 0.4, x1, z0 - r.wallThickness - 0.4, r.width.toFixed(2) + ' m', false);
      const west = x0 - r.wallThickness <= B.minX + 1e-6;
      const dx = west ? x0 - r.wallThickness - 0.4 : x1 + r.wallThickness + 0.5;
      s += dimLine(dx, z0, dx, z1, r.depth.toFixed(2) + ' m', true);
    });
    s += `<text x="${f(B.maxX + 0.45)}" y="${f(B.minZ - 0.45)}" font-size="0.12" text-anchor="middle" fill="#666">N ↑</text></g>`;

    // labels
    if (opts.labels) {
      s += '<g class="labels">';
      p.objects.filter((o) => !o.attachedTo).forEach((o) => {
        s += `<text x="${f(o.position.x)}" y="${f(o.position.z + 0.04)}" class="lbl">${esc(o.id)}</text>`;
      });
      p.openings.forEach((op) => {
        const fr = Core.openingFrame(op._room, op), into = Core.rotate(fr.rot, 0, 0.32);
        const att = p.objects.filter((o) => o.attachedTo === op.id).map((o) => o.id);
        s += `<text x="${f(fr.x + into.x)}" y="${f(fr.z + into.z)}" class="lbl">${esc([op.id].concat(att).join(' + '))}</text>`;
      });
      s += '</g>';
    }

    el.innerHTML = s + '</svg>';

    // selection outline (computed from the drawn shape, so it fits any type)
    if (opts.selectedId) {
      const g = el.querySelector(`[data-id="${CSS.escape(opts.selectedId)}"]`);
      if (g) {
        // view cones etc. (class "fov") are not part of the object's outline
        const extras = g.querySelectorAll('.fov');
        extras.forEach((x) => (x.style.display = 'none'));
        const b = g.getBBox(), pad = 0.04;
        extras.forEach((x) => (x.style.display = ''));
        const rr = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rr.setAttribute('x', b.x - pad); rr.setAttribute('y', b.y - pad);
        rr.setAttribute('width', b.width + 2 * pad); rr.setAttribute('height', b.height + 2 * pad);
        rr.setAttribute('class', 'sel-outline');
        g.appendChild(rr);
      }
    }
  };

  window.Plan2D = Plan2D;
})();
