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

  function ctxFor(p, frame, hostId) {
    return {
      room: p.room,
      frame,
      attached(host) {
        return p.objects
          .filter((o) => o.attachedTo === hostId)
          .map((o) => `<g data-id="${esc(o.id)}" class="item">${Catalog.get(o.type).plan(o, Object.assign(ctxFor(p, frame, o.id), { host }))}</g>`)
          .join('');
      },
    };
  }

  Plan2D.render = function (p, opts) {
    opts = opts || {};
    const r = p.room, W = r.width, D = r.depth, t = r.wallThickness;
    const fl = r.floor || {}, ts = fl.tileSize || 0.6;
    const m = 0.85;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${f(W + m + 0.35)} ${f(D + m + 0.35)}" preserveAspectRatio="xMidYMid meet">`;
    s += `<defs>
      <pattern id="tiles" patternUnits="userSpaceOnUse" width="${ts}" height="${ts}">
        <rect width="${ts}" height="${ts}" fill="#f4f0eb"/>
        <path d="M ${ts} 0 L 0 0 0 ${ts}" fill="none" stroke="#e1d9cf" stroke-width="0.01"/>
      </pattern>
      <clipPath id="roomClip"><rect x="0" y="0" width="${W}" height="${D}"/></clipPath>
      <marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="0.13" markerHeight="0.13" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M0 0 L10 5 L0 10 z" fill="#222"/>
      </marker>
    </defs>`;
    s += `<rect x="0" y="0" width="${W}" height="${D}" fill="url(#tiles)"/>`;

    // walls (solid parts only; openings leave a gap)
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

    // openings (+ the parts attached to them)
    p.openings.forEach((op) => {
      const fr = Core.openingFrame(r, op);
      s += `<g data-id="${esc(op.id)}" class="item" transform="translate(${f(fr.x)} ${f(fr.z)}) rotate(${fr.rot})">${Catalog.get(op.type).plan(op, ctxFor(p, fr, op.id))}</g>`;
    });

    // free objects, lowest first so things on desks are drawn on top
    p.objects
      .filter((o) => !o.attachedTo)
      .slice()
      .sort((a, b) => a._elev - b._elev)
      .forEach((o) => {
        const e = Catalog.get(o.type);
        let g = `<g data-id="${esc(o.id)}" class="item movable${o.mount === 'ceiling' ? ' ceiling' : ''}" transform="translate(${f(o.position.x)} ${f(o.position.z)}) rotate(${f(o.rotation)})">${e.plan(o, ctxFor(p, null, o.id))}</g>`;
        if (e.planClip) g = `<g clip-path="url(#roomClip)">${g}</g>`;
        s += g;
      });

    // dimensions
    const dy = -0.55, dx = -0.55;
    s += `<g class="dims">
      <line x1="0" y1="${dy}" x2="${W}" y2="${dy}" stroke="#222" stroke-width="0.012" marker-start="url(#arr)" marker-end="url(#arr)"/>
      <line x1="0" y1="${dy - 0.08}" x2="0" y2="${dy + 0.08}" stroke="#222" stroke-width="0.012"/>
      <line x1="${W}" y1="${dy - 0.08}" x2="${W}" y2="${dy + 0.08}" stroke="#222" stroke-width="0.012"/>
      <text x="${W / 2}" y="${dy - 0.09}" font-size="0.17" text-anchor="middle">${W.toFixed(2)} m</text>
      <line x1="${dx}" y1="0" x2="${dx}" y2="${D}" stroke="#222" stroke-width="0.012" marker-start="url(#arr)" marker-end="url(#arr)"/>
      <line x1="${dx - 0.08}" y1="0" x2="${dx + 0.08}" y2="0" stroke="#222" stroke-width="0.012"/>
      <line x1="${dx - 0.08}" y1="${D}" x2="${dx + 0.08}" y2="${D}" stroke="#222" stroke-width="0.012"/>
      <text transform="translate(${dx - 0.1} ${D / 2}) rotate(-90)" font-size="0.17" text-anchor="middle">${D.toFixed(2)} m</text>
      <text x="${W + 0.18}" y="-0.3" font-size="0.12" text-anchor="middle" fill="#666">N ↑</text>
    </g>`;

    // labels
    if (opts.labels) {
      s += '<g class="labels">';
      p.objects.filter((o) => !o.attachedTo).forEach((o) => {
        s += `<text x="${f(o.position.x)}" y="${f(o.position.z + 0.04)}" class="lbl">${esc(o.id)}</text>`;
      });
      p.openings.forEach((op) => {
        const fr = Core.openingFrame(r, op), into = Core.rotate(fr.rot, 0, 0.32);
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
