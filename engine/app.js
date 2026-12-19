/* =====================================================================
   engine/app.js — page wiring: level picker, device controls, selection.
   Device state lives in memory; "Reset" reloads it from the level file.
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
  };

  let has3D = false, levels = [], working = null, original = null, prep = null, selectedId = null;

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
    Plan2D.init($('plan'), select);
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
    $('resetBtn').onclick = () => loadLevel(working.id);
    $('copyBtn').onclick = copyData;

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
    working = JSON.parse(JSON.stringify(original));
    selectedId = null;
    const m = working.meta || {};
    $('levelPill').textContent = 'Level ' + (m.level || '?');
    $('title').textContent = m.title || working.id;
    document.title = 'Level ' + (m.level || '?') + ' — ' + (m.title || working.id);
    $('features').innerHTML = (m.features || []).map((f) => `<li>${esc(f)}</li>`).join('') || '<li class="muted">None listed</li>';
    refresh(true);
    renderDevices();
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
    (working.openings || []).forEach((o) => { if (o.type === 'door') list.push({ id: o.id, name: o.name || o.id, kind: 'door' }); });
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
      default: return s.on !== false;
    }
  }
  const statusText = (dev) => {
    const s = stateOf(dev.id);
    switch (dev.kind) {
      case 'shutter': return (s.closedPercent || 0) === 0 ? 'Open' : (s.closedPercent >= 100 ? 'Closed' : s.closedPercent + '% closed');
      case 'lock': return s.locked ? 'Locked' : 'Unlocked';
      case 'door': return (s.openAngle || 0) > 0 ? 'Open ' + s.openAngle + '°' : 'Closed';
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
    if (input.type === 'checkbox') {
      if (e.type !== 'change') return;
      st[key] = input.checked;
    } else {
      st[key] = Number(input.value);
      const c = KINDS[card.dataset.kind].find((k) => k.key === key);
      input.parentElement.querySelector('output').textContent = input.value + c.unit;
    }
    refresh(false);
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
      box.innerHTML = '<p class="muted">Click anything in the 2D plan or the 3D view to see its id and data.</p>';
      return;
    }
    const raw = rawById(selectedId), p = prep.byId[selectedId];
    const typeLabel = (Catalog.get(p.type).label) || p.type;
    const extra = p._elev != null && !p.attachedTo ? ` · bottom at ${p._elev.toFixed(2)} m` : '';
    box.innerHTML = `<div class="sel-head"><b>${esc(raw.name || raw.id)}</b><code>${esc(raw.id)}</code></div>
      <div class="muted small">${esc(typeLabel)}${extra}</div>
      <pre>${esc(JSON.stringify(raw, null, 2))}</pre>
      <p class="muted small">Tip: ask the AI e.g. “move <b>${esc(raw.id)}</b> 0.3 m east”.</p>`;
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
