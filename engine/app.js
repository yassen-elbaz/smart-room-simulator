/* =====================================================================
   engine/app.js — page wiring: level picker, device controls, selection,
   moving/rotating furniture, undo. Edits are kept in this browser
   (localStorage); "Reset to original" reloads the level file.
   ===================================================================== */
(function () {
  'use strict';
  const App = {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Controls shown for each device kind. key = field inside device.state
  const KINDS = {
    light: [{ key: 'on', type: 'toggle', label: 'On' }, { key: 'brightness', type: 'range', min: 0, max: 100, step: 5, unit: '%', label: 'Brightness' }],
    shutter: [{ key: 'closedPercent', type: 'range', min: 0, max: 100, step: 5, unit: '%', label: 'Closed' }],
    ac: [{ key: 'on', type: 'toggle', label: 'On' }, { key: 'setTemp', type: 'range', min: 16, max: 30, step: 1, unit: '°C', label: 'Set temp' }],
    lock: [{ key: 'locked', type: 'toggle', label: 'Locked' }],
    camera: [{ key: 'on', type: 'toggle', label: 'On' }],
    door: [{ key: 'openAngle', type: 'range', min: 0, max: 90, step: 5, unit: '°', label: 'Open' }],
    garage_door: [{ key: 'openPercent', type: 'range', min: 0, max: 100, step: 5, unit: '%', label: 'Open' }],
  };

  let has3D = false, levels = [], working = null, original = null, prep = null, selectedId = null;
  let undoStack = [], dragState = null, pendingSnap = false;
  const SNAP = 0.05, FINE = 0.01; // metres: normal grid / with Shift held

  /* ---------------- saving in this browser + undo ---------------- */
  const storeKey = (id) => 'smart-room:' + id;
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; };
  function save() {
    try {
      localStorage.setItem(storeKey(working.id), JSON.stringify({ from: hash(JSON.stringify(original)), level: working }));
      setSaveState('Changes saved in this browser');
    } catch (e) {
      setSaveState('Changes are not saved (this browser blocks storage)');
    }
  }
  function loadSaved(id) {
    try {
      const s = JSON.parse(localStorage.getItem(storeKey(id)) || 'null');
      return s && s.level ? s : null;
    } catch (e) {
      return null;
    }
  }
  function setSaveState(t) { $('saveState').textContent = t; }
  function snapshot() {
    undoStack.push(JSON.stringify(working));
    if (undoStack.length > 60) undoStack.shift();
    $('undoBtn').disabled = false;
  }
  function undo() {
    if (!undoStack.length) return;
    working = JSON.parse(undoStack.pop());
    $('undoBtn').disabled = !undoStack.length;
    save();
    refresh(false);
    renderDevices();
  }

  /* ---------------- moving furniture ---------------- */
  const objById = (id) => working.objects.find((o) => o.id === id);
  const movable = (id) => { const o = objById(id); return !!(o && !o.attachedTo); };
  const round = (v, step) => +(Math.round(v / step) * step).toFixed(3);
  const normDeg = (r) => { r = ((r % 360) + 360) % 360; return r > 180 ? r - 360 : r; };
  // things standing on an object (monitor on desk, plant on cabinet…) move with it
  function ridersOf(id) {
    const out = [];
    const walk = (pid) => working.objects.forEach((o) => { if (o.on === pid && !out.includes(o)) { out.push(o); walk(o.id); } });
    walk(id);
    return out;
  }
  function moveBy(id, dx, dz) {
    [objById(id)].concat(ridersOf(id)).forEach((o) => {
      o.position = { x: +(o.position.x + dx).toFixed(3), z: +(o.position.z + dz).toFixed(3) };
    });
  }
  function rotateBy(id, deg) {
    const host = objById(id);
    host.rotation = normDeg((host.rotation || 0) + deg);
    ridersOf(id).forEach((o) => {
      const r = Core.rotate(deg, o.position.x - host.position.x, o.position.z - host.position.z);
      o.position = { x: +(host.position.x + r.x).toFixed(3), z: +(host.position.z + r.z).toFixed(3) };
      o.rotation = normDeg((o.rotation || 0) + deg);
    });
  }
  function commitEdit(fn) {
    snapshot();
    fn();
    save();
    refresh(false);
  }

  const dragHandlers = {
    canDrag: movable,
    start(id) {
      snapshot();
      const items = [objById(id)].concat(ridersOf(id));
      dragState = { items: items.map((o) => ({ o, x: o.position.x, z: o.position.z })) };
      select(id);
    },
    move(id, dx, dz, fine) {
      const s = dragState, base = s.items[0], step = fine ? FINE : SNAP;
      const rdx = round(base.x + dx, step) - base.x, rdz = round(base.z + dz, step) - base.z;
      s.items.forEach((r) => (r.o.position = { x: +(r.x + rdx).toFixed(3), z: +(r.z + rdz).toFixed(3) }));
      prep = Core.prepare(working, Catalog);
      draw2D();
      if (has3D) s.items.forEach((r) => View3D.place(r.o.id, prep.byId[r.o.id]));
      renderSelected();
      renderChecks();
    },
    end() {
      dragState = null;
      save();
      refresh(false);
    },
  };

  function onKey(e) {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.key === 'Escape') { select(null); return; }
    if (!selectedId || !movable(selectedId)) return;
    const step = e.shiftKey ? FINE : SNAP;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key]) {
      e.preventDefault();
      commitEdit(() => moveBy(selectedId, arrows[e.key][0], arrows[e.key][1]));
    } else if (e.key.toLowerCase() === 'r') {
      commitEdit(() => rotateBy(selectedId, e.shiftKey ? -90 : 90));
    }
  }

  function onEditPanel(e) {
    const id = selectedId;
    if (!id || !movable(id)) return;
    const b = e.target.closest('[data-rot]');
    if (e.type === 'click' && b) return commitEdit(() => rotateBy(id, Number(b.dataset.rot)));
    if (e.type !== 'change') return;
    const o = objById(id), v = Number(e.target.value);
    if (!isFinite(v)) return;
    if (e.target.id === 'edX') commitEdit(() => moveBy(id, v - o.position.x, 0));
    if (e.target.id === 'edZ') commitEdit(() => moveBy(id, 0, v - o.position.z));
    if (e.target.id === 'edR') commitEdit(() => rotateBy(id, v - (o.rotation || 0)));
  }

  App.boot = function (libs) {
    // "?v=" makes the browser always read the latest level file after an edit
    const files = (window.LEVEL_FILES || []).map((f) => 'levels/' + f + '?v=' + Date.now());
    files
      .reduce((p, src) => p.then(() => new Promise((res) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = res;
        s.onerror = () => { console.error('Could not load ' + src); res(); };
        document.head.appendChild(s);
      })), Promise.resolve())
      .then(() => start(libs || {}));
  };

  function start(libs) {
    levels = window.LEVELS || [];
    if (!levels.length) {
      document.body.innerHTML = '<p style="padding:2rem">No levels found. Check levels/manifest.js.</p>';
      return;
    }
    Plan2D.init($('plan'), select, dragHandlers);
    if (libs.THREE && libs.OrbitControls) {
      View3D.init($('view3d'), libs, select);
      has3D = true;
    } else {
      $('msg3d').hidden = false;
    }

    const sel = $('levelSelect');
    sel.innerHTML = levels.map((l) => `<option value="${esc(l.id)}">Level ${esc((l.meta && l.meta.level) || '?')} — ${esc((l.meta && l.meta.title) || l.id)}</option>`).join('');
    sel.onchange = () => {
      const u = new URL(location.href);
      u.searchParams.set('level', sel.value);
      history.replaceState(null, '', u);
      loadLevel(sel.value);
    };

    document.querySelectorAll('#viewSeg button').forEach((b) => (b.onclick = () => {
      document.querySelectorAll('#viewSeg button').forEach((x) => x.classList.toggle('on', x === b));
      $('main').dataset.view = b.dataset.view;
    }));
    document.querySelectorAll('[data-cam]').forEach((b) => (b.onclick = () => has3D && View3D.setCamera(b.dataset.cam)));
    $('cutChk').onchange = (e) => has3D && View3D.setAutoCut(e.target.checked);
    $('labelsChk').onchange = () => draw2D();
    $('resetBtn').onclick = () => {
      snapshot();
      try { localStorage.removeItem(storeKey(working.id)); } catch (e) { /* storage blocked */ }
      const keep = undoStack;
      loadLevel(working.id);
      undoStack = keep; // Reset itself can be undone
      $('undoBtn').disabled = !undoStack.length;
    };
    $('undoBtn').onclick = undo;
    $('copyBtn').onclick = copyData;
    document.addEventListener('keydown', onKey);
    $('selected').addEventListener('click', onEditPanel);
    $('selected').addEventListener('change', onEditPanel);

    const devs = $('devices');
    devs.addEventListener('input', onControl);
    devs.addEventListener('change', onControl);
    devs.addEventListener('click', (e) => {
      const h = e.target.closest('.dev-head');
      if (h) select(h.parentElement.dataset.id);
    });

    const want = new URL(location.href).searchParams.get('level');
    const first = levels.find((l) => l.id === want) || levels[levels.length - 1];
    sel.value = first.id;
    loadLevel(first.id);
  }

  function loadLevel(id) {
    original = levels.find((l) => l.id === id);
    const saved = loadSaved(id);
    working = JSON.parse(JSON.stringify(saved ? saved.level : original));
    selectedId = null;
    undoStack = [];
    $('undoBtn').disabled = true;
    if (!saved) setSaveState('');
    else if (saved.from !== hash(JSON.stringify(original)))
      setSaveState('Showing your edited layout. The level file has changed since: press Reset to load the new file.');
    else setSaveState('Showing your edited layout (saved in this browser)');
    const m = working.meta || {};
    $('levelPill').textContent = 'Level ' + (m.level || '?');
    $('title').textContent = m.title || working.id;
    document.title = 'Level ' + (m.level || '?') + ' — ' + (m.title || working.id);
    $('features').innerHTML = (m.features || []).map((f) => `<li>${esc(f)}</li>`).join('') || '<li class="muted">None listed</li>';
    refresh(true);
    renderDevices();
    renderRoomCameras();
  }

  // one "<room> view" camera button for every room after the first
  function renderRoomCameras() {
    document.querySelectorAll('.cam-btns [data-room-cam]').forEach((b) => b.remove());
    const before = document.querySelector('.cam-btns .chk');
    prep.rooms.slice(1).forEach((r) => {
      const b = document.createElement('button');
      b.dataset.roomCam = r.id;
      b.textContent = r.name + ' view';
      b.onclick = () => has3D && View3D.setCamera('room:' + r.id);
      before.parentElement.insertBefore(b, before);
    });
  }

  function refresh(resetCamera) {
    prep = Core.prepare(working, Catalog);
    draw2D();
    if (has3D) View3D.build(prep, { selectedId, resetCamera });
    renderSelected();
    renderChecks();
  }

  function draw2D() {
    Plan2D.render(prep, { selectedId, labels: $('labelsChk').checked });
  }

  function select(id) {
    selectedId = id && prep.byId[id] ? id : null;
    draw2D();
    if (has3D) View3D.select(selectedId);
    renderSelected();
    document.querySelectorAll('.dev').forEach((d) => d.classList.toggle('selected', d.dataset.id === selectedId));
  }

  /* ---------------- devices ---------------- */
  const rawById = (id) => working.objects.find((o) => o.id === id) || (working.openings || []).find((o) => o.id === id);
  function stateOf(id) {
    const r = rawById(id);
    if (r.device) return (r.device.state = r.device.state || {});
    return (r.state = r.state || {});
  }
  const lockFor = (doorId) => working.objects.find((o) => o.attachedTo === doorId && o.device && o.device.kind === 'lock');
  const doorOf = (lock) => (working.openings || []).find((o) => o.id === lock.attachedTo && o.type === 'door');

  function deviceList() {
    const list = [];
    working.objects.forEach((o) => { if (o.device && KINDS[o.device.kind]) list.push({ id: o.id, name: o.name || o.id, kind: o.device.kind }); });
    (working.openings || []).forEach((o) => { if (KINDS[o.type]) list.push({ id: o.id, name: o.name || o.id, kind: o.type }); });
    return list;
  }

  function blockedReason(dev) {
    if (dev.kind === 'door') {
      const l = lockFor(dev.id);
      if (l && stateOf(l.id).locked) return 'Unlock ' + (l.name || l.id) + ' to open the door.';
    }
    if (dev.kind === 'lock') {
      const raw = rawById(dev.id), d = doorOf(raw);
      if (d && (stateOf(d.id).openAngle || 0) > 0 && !stateOf(dev.id).locked) return 'Close the door before locking.';
    }
    return '';
  }

  function isActive(dev) {
    const s = stateOf(dev.id);
    switch (dev.kind) {
      case 'shutter': return (s.closedPercent || 0) < 100;
      case 'lock': return !s.locked;
      case 'door': return (s.openAngle || 0) > 0;
      case 'garage_door': return (s.openPercent || 0) > 0;
      default: return s.on !== false;
    }
  }
  const statusText = (dev) => {
    const s = stateOf(dev.id);
    switch (dev.kind) {
      case 'shutter': return (s.closedPercent || 0) === 0 ? 'Open' : (s.closedPercent >= 100 ? 'Closed' : s.closedPercent + '% closed');
      case 'lock': return s.locked ? 'Locked' : 'Unlocked';
      case 'door': return (s.openAngle || 0) > 0 ? 'Open ' + s.openAngle + '°' : 'Closed';
      case 'garage_door': return (s.openPercent || 0) === 0 ? 'Closed' : (s.openPercent >= 100 ? 'Open' : s.openPercent + '% open');
      case 'ac': return s.on ? 'Cooling to ' + s.setTemp + '°C' : 'Off';
      case 'camera': return s.on !== false ? 'Recording' : 'Off';
      case 'light': return s.on !== false ? 'On · ' + (s.brightness != null ? s.brightness : 100) + '%' : 'Off';
    }
    return '';
  };

  function renderDevices() {
    $('devices').innerHTML = deviceList().map((dev) => {
      const s = stateOf(dev.id), why = blockedReason(dev);
      const ctrls = KINDS[dev.kind].map((c) => {
        const v = s[c.key];
        if (c.type === 'toggle')
          return `<label class="ctl tog"><span>${c.label}</span><input type="checkbox" data-key="${c.key}" ${v ? 'checked' : ''} ${why ? 'disabled' : ''}><i></i></label>`;
        const val = v != null ? v : c.min;
        return `<label class="ctl rng"><span>${c.label}</span><output>${val}${c.unit}</output>
          <input type="range" data-key="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${val}" ${why ? 'disabled' : ''}></label>`;
      }).join('');
      return `<div class="dev ${dev.id === selectedId ? 'selected' : ''}" data-id="${esc(dev.id)}" data-kind="${dev.kind}">
        <div class="dev-head"><span class="dot ${isActive(dev) ? 'on' : ''}"></span><b>${esc(dev.name)}</b><small>${esc(statusText(dev))}</small></div>
        ${ctrls}${why ? `<div class="why">${esc(why)}</div>` : ''}</div>`;
    }).join('');
  }

  function onControl(e) {
    const input = e.target;
    const card = input.closest('.dev');
    if (!card || !input.dataset.key) return;
    const id = card.dataset.id, key = input.dataset.key;
    const st = stateOf(id);
    if (!pendingSnap) { snapshot(); pendingSnap = true; } // one undo step per slider drag / toggle
    if (e.type === 'change') pendingSnap = false;
    if (input.type === 'checkbox') {
      if (e.type !== 'change') return;
      st[key] = input.checked;
    } else {
      st[key] = Number(input.value);
      const c = KINDS[card.dataset.kind].find((k) => k.key === key);
      input.parentElement.querySelector('output').textContent = input.value + c.unit;
    }
    refresh(false);
    save();
    if (e.type === 'change') renderDevices();
    else {
      const dev = deviceList().find((d) => d.id === id);
      card.querySelector('.dev-head small').textContent = statusText(dev);
      card.querySelector('.dot').classList.toggle('on', isActive(dev));
    }
  }

  /* ---------------- side panels ---------------- */
  function renderSelected() {
    const box = $('selected');
    if (!selectedId) {
      box.innerHTML = '<p class="muted">Click a piece of furniture to select it. Drag it in the 2D plan to move it.</p>';
      return;
    }
    const raw = rawById(selectedId), p = prep.byId[selectedId];
    const typeLabel = (Catalog.get(p.type).label) || p.type;
    const extra = p._elev != null && !p.attachedTo ? ` · ${p._elev > 0 ? 'bottom at ' + p._elev.toFixed(2) + ' m' : 'on the floor'}` : '';
    let edit = '';
    if (movable(selectedId)) {
      const fp = Core.footprint(p), r = Core.roomAt(prep, p.position.x, p.position.z) || prep.room;
      const xs = fp.map((q) => q.x - r.origin.x), zs = fp.map((q) => q.z - r.origin.z);
      const gap = (v) => (v < -0.005 ? `<b class="bad">${v.toFixed(2)}</b>` : v.toFixed(2));
      const st = p.on ? `<p class="muted small">Stands on <b>${esc(p.on)}</b>, so it moves with it.</p>` : '';
      edit = `<div class="edit">
        <div class="fields">
          <label>X (m)<input id="edX" type="number" step="0.05" value="${raw.position.x}"></label>
          <label>Z (m)<input id="edZ" type="number" step="0.05" value="${raw.position.z}"></label>
          <label>Rotation (°)<input id="edR" type="number" step="15" value="${raw.rotation || 0}"></label>
        </div>
        <div class="rot">
          <button data-rot="-90" title="Rotate 90° anticlockwise">↺ 90°</button>
          <button data-rot="-15">↺ 15°</button>
          <button data-rot="15">↻ 15°</button>
          <button data-rot="90" title="Rotate 90° clockwise">↻ 90°</button>
        </div>
        <div class="gaps small">Clearance to ${prep.rooms.length > 1 ? esc(r.name) + ' ' : ''}walls (m):
          <span>West ${gap(Math.min(...xs))}</span><span>North ${gap(Math.min(...zs))}</span>
          <span>East ${gap(r.width - Math.max(...xs))}</span><span>South ${gap(r.depth - Math.max(...zs))}</span></div>
        ${st}
      </div>`;
    }
    box.innerHTML = `<div class="sel-head"><b>${esc(raw.name || raw.id)}</b><code>${esc(raw.id)}</code></div>
      <div class="muted small">${esc(typeLabel)}${extra}</div>
      ${edit}
      <details><summary class="small muted">Data (for the AI)</summary><pre>${esc(JSON.stringify(raw, null, 2))}</pre></details>`;
  }

  function renderChecks() {
    const ul = $('checks');
    ul.innerHTML = prep.issues.length
      ? prep.issues.map((i) => `<li class="warn">${esc(i)}</li>`).join('')
      : '<li class="ok">All good: nothing overlaps a wall or sits outside the room.</li>';
  }

  function copyData() {
    const text = JSON.stringify(working, null, 2);
    const done = () => {
      $('copyBtn').textContent = 'Copied!';
      setTimeout(() => ($('copyBtn').textContent = 'Copy level data'), 1500);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    }
  }

  window.App = App;
})();
