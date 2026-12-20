/* =====================================================================
   engine/catalog.js — every object type, in ONE place.

   Each type has:
     plan(o, ctx)      → SVG markup (string) in the object's local frame:
                         origin = footprint centre, +x = width, +y = FRONT.
     model(o, M, ctx)  → THREE.Group in the object's local frame:
                         origin = footprint centre at its bottom, y up, +z = FRONT.
   The renderers place/rotate the result, so a type never deals with
   world coordinates.  `o.size` = {w, d, h} in metres.
   M = 3D helpers (see view3d.js): M.group, M.mat, M.box, M.cyl,
       M.sphere, M.add, M.texture, M.glass, M.THREE.
   ctx.room = room data; ctx.host = the opening a part is attached to;
   ctx.attached(host) / ctx.attach(parent, host) draw attached objects.

   To add a new type: copy an entry, rename it, change plan + model.
   Unknown types fall back to `_generic` (a labelled box).
   ===================================================================== */
(function () {
  'use strict';
  const T = {};
  const f = (v) => +(+v).toFixed(4);
  const rect = (x, y, w, h, attrs) =>
    `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${attrs || ''}/>`;
  const stateOf = (o) => (o.device && o.device.state) || o.state || {};
  const SW = 'stroke-width="0.012"';

  /* ---------------------------------------------------------------- */
  T._generic = {
    label: 'Box',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w / 2, -d / 2, w, d, `fill="${o.color || '#c9c4bc'}" stroke="#555" ${SW}`) +
        `<text x="0" y="0.04" font-size="0.1" text-anchor="middle" fill="#333">${o.type}</text>`;
    },
    model(o, M) {
      const g = M.group();
      M.box(g, o.size.w, o.size.h, o.size.d, M.mat(o.color || '#c9c4bc'), 0, o.size.h / 2, 0);
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.desk = {
    label: 'Desk',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w / 2, -d / 2, w, d, `rx="0.02" fill="${o.color || '#c18c55'}" stroke="#7a5230" ${SW}`) +
        rect(-w / 2 + 0.02, -d / 2 + 0.02, w - 0.04, d - 0.04, `rx="0.015" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="0.006"`);
    },
    model(o, M) {
      const { w, d, h } = o.size;
      const g = M.group();
      const top = 0.035, t = 0.03;
      const topMat = M.mat(o.color || '#c18c55', { roughness: 0.55 });
      const bodyMat = M.mat(o.bodyColor || '#8e5c2f', { roughness: 0.7 });
      M.box(g, w, top, d, topMat, 0, h - top / 2, 0);
      M.box(g, t, h - top, d - 0.02, bodyMat, -w / 2 + t / 2, (h - top) / 2, 0);
      M.box(g, t, h - top, d - 0.02, bodyMat, w / 2 - t / 2, (h - top) / 2, 0);
      // modesty panel on the far side (back = local -z)
      const ph = h - top - 0.08;
      M.box(g, w - 2 * t, ph, t, bodyMat, 0, 0.08 + ph / 2, -d / 2 + t / 2 + 0.01);
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.office_chair = {
    label: 'Office chair',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w * 0.42, -d * 0.32, w * 0.84, d * 0.74, `rx="0.07" fill="#2f2f2f"`) +
        rect(-w * 0.45, -d / 2, w * 0.9, d * 0.17, `rx="0.05" fill="#1b1b1b"`) +
        rect(-w / 2, -d * 0.22, w * 0.09, d * 0.48, `rx="0.02" fill="#1b1b1b"`) +
        rect(w / 2 - w * 0.09, -d * 0.22, w * 0.09, d * 0.48, `rx="0.02" fill="#1b1b1b"`);
    },
    model(o, M) {
      const { w, d, h } = o.size;
      const g = M.group();
      const c = M.mat(o.color || '#2a2a2a', { roughness: 0.85 });
      const metal = M.mat('#5a5a5a', { metalness: 0.6, roughness: 0.4 });
      const seatY = h * 0.43;
      M.box(g, w * 0.82, 0.08, d * 0.78, c, 0, seatY, 0.03);
      const back = M.box(g, w * 0.78, h * 0.46, 0.07, c, 0, seatY + 0.07 + h * 0.23, -d * 0.38);
      back.rotation.x = -0.12;
      [-1, 1].forEach((s) => {
        M.box(g, 0.05, 0.03, d * 0.45, c, s * w * 0.42, seatY + 0.21, 0.02);
        M.box(g, 0.03, 0.2, 0.03, metal, s * w * 0.42, seatY + 0.1, -0.06);
      });
      M.cyl(g, 0.025, 0.025, seatY - 0.1, metal, 0, (seatY - 0.1) / 2 + 0.07, 0);
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * Math.PI) / 5, r = w * 0.42;
        const leg = M.box(g, 0.04, 0.03, r, metal, (Math.sin(a) * r) / 2, 0.07, (Math.cos(a) * r) / 2);
        leg.rotation.y = a;
        M.sphere(g, 0.025, c, Math.sin(a) * r, 0.025, Math.cos(a) * r);
      }
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.monitor = {
    label: 'Monitor',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w / 2, -0.02, w, 0.04, `fill="#1e1e1e"`) + rect(-0.1, -d / 2, 0.2, d * 0.45, `rx="0.01" fill="#3a3a3a"`);
    },
    model(o, M) {
      const { w, d, h } = o.size;
      const g = M.group();
      const dark = M.mat('#151515', { roughness: 0.45 });
      const sh = h * 0.68;
      M.box(g, w, sh, 0.025, dark, 0, h - sh / 2, 0.015);
      const scr = M.box(g, w - 0.02, sh - 0.02, 0.002,
        M.mat('#1c2530', { roughness: 0.15, metalness: 0.2, emissive: '#0d1622', emissiveIntensity: 0.6 }),
        0, h - sh / 2, 0.0285);
      scr.castShadow = false;
      M.box(g, 0.04, h - sh + 0.04, 0.025, dark, 0, (h - sh + 0.04) / 2, -0.02);
      M.box(g, 0.22, 0.012, d * 0.8, dark, 0, 0.006, -0.02);
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.keyboard = {
    label: 'Keyboard',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w / 2, -d / 2, w, d, `rx="0.01" fill="#3b3b3b"`);
    },
    model(o, M) {
      const g = M.group();
      M.box(g, o.size.w, o.size.h, o.size.d, M.mat(o.color || '#2e2e2e', { roughness: 0.7 }), 0, o.size.h / 2, 0);
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.pen_holder = {
    label: 'Pen holder',
    plan(o) {
      return `<circle r="${f(o.size.w / 2)}" fill="#2a2a2a"/>`;
    },
    model(o, M) {
      const { w, h } = o.size;
      const g = M.group();
      M.cyl(g, w / 2, w / 2, h, M.mat('#202020', { roughness: 0.6 }), 0, h / 2, 0);
      const pens = ['#1a1a1a', '#2b4c9a', '#b23a3a'];
      pens.forEach((c, i) => {
        const p = M.cyl(g, 0.004, 0.004, h * 1.1, M.mat(c), (i - 1) * 0.012, h * 0.75, (i % 2) * 0.01 - 0.005, 6);
        p.rotation.z = (i - 1) * 0.15;
      });
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.plant = {
    label: 'Plant',
    plan(o) {
      const r = o.size.w / 2;
      return `<circle r="${f(r)}" fill="#5aa34a" stroke="#3b7a31" stroke-width="0.01"/>` +
        `<circle r="${f(r * 0.45)}" fill="#7cc06a"/>`;
    },
    model(o, M) {
      const THREE = M.THREE;
      const { w, h } = o.size;
      const g = M.group();
      const potH = h * 0.32, r = w * 0.38;
      M.cyl(g, r, r * 0.78, potH, M.mat(o.potColor || '#f2f0ec', { roughness: 0.5 }), 0, potH / 2, 0);
      M.cyl(g, r * 0.92, r * 0.92, 0.01, M.mat('#4a3626'), 0, potH - 0.004, 0);
      const greens = ['#3f8f3a', '#4fa246', '#2f7a33', '#5cb04f'];
      const n = 13;
      for (let i = 0; i < n; i++) {
        const len = (h - potH) * (0.7 + (i % 4) * 0.1);
        const p = new THREE.Group();
        p.position.set(0, potH - 0.01, 0);
        p.rotation.set(0.25 + (i % 3) * 0.28, i * 2.399, 0, 'YXZ');
        const leaf = M.sphere(p, 1, M.mat(greens[i % 4], { roughness: 0.75 }), 0, len / 2, 0);
        leaf.scale.set(w * 0.13, len / 2, w * 0.035);
        g.add(p);
      }
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.cabinet = {
    label: 'Cabinet',
    plan(o) {
      const { w, d } = o.size;
      const cols = o.columns || Math.max(1, Math.round(w / 0.45));
      let s = rect(-w / 2, -d / 2, w, d, `fill="${o.color || '#8e5c2f'}" stroke="#5a3b1f" ${SW}`);
      s += `<line x1="${f(-w / 2)}" y1="${f(d / 2 - 0.04)}" x2="${f(w / 2)}" y2="${f(d / 2 - 0.04)}" stroke="#3a2a1a" stroke-width="0.01"/>`;
      for (let c = 1; c < cols; c++) {
        const x = -w / 2 + (c * w) / cols;
        s += `<line x1="${f(x)}" y1="${f(d / 2 - 0.04)}" x2="${f(x)}" y2="${f(d / 2)}" stroke="#3a2a1a" stroke-width="0.01"/>`;
      }
      return s;
    },
    model(o, M) {
      const { w, d, h } = o.size;
      const g = M.group();
      const t = 0.02, plinth = 0.06;
      const body = M.mat(o.color || '#8e5c2f', { roughness: 0.7 });
      const topM = M.mat(o.topColor || o.color || '#8e5c2f', { roughness: 0.55 });
      const doorM = M.mat(o.doorColor || '#a7a39c', { roughness: 0.6 });
      const frameM = M.mat(o.frameColor || '#8a8782', { roughness: 0.4, metalness: 0.3 });
      const metal = M.mat('#cfcfcf', { metalness: 0.8, roughness: 0.3 });
      M.box(g, t, h, d, body, -w / 2 + t / 2, h / 2, 0);
      M.box(g, t, h, d, body, w / 2 - t / 2, h / 2, 0);
      M.box(g, w - 2 * t, h - plinth, t, body, 0, plinth + (h - plinth) / 2, -d / 2 + t / 2);
      M.box(g, w - 2 * t, plinth, d - 0.03, M.mat('#3a3330'), 0, plinth / 2, -0.015);
      M.box(g, w + 0.01, 0.03, d + 0.01, topM, 0, h - 0.015, 0);

      const cols = o.columns || Math.max(1, Math.round(w / 0.45));
      const innerW = w - 2 * t, cw = innerW / cols;
      const doorZ = d / 2 - 0.01;
      const glassTop = o.style === 'glass_top';
      const solidTop = glassTop ? plinth + (h - plinth) * 0.36 : h - 0.03;
      for (let c = 0; c < cols; c++) {
        const x = -innerW / 2 + cw * (c + 0.5);
        const dh = solidTop - plinth - 0.006;
        M.box(g, cw - 0.006, dh, 0.02, doorM, x, plinth + 0.003 + dh / 2, doorZ);
        const hx = c % 2 === 0 ? cw / 2 - 0.04 : -cw / 2 + 0.04;
        M.box(g, 0.012, 0.12, 0.015, metal, x + hx, solidTop - 0.1, doorZ + 0.017);
      }
      if (glassTop) {
        const ub = solidTop + 0.01, ut = h - 0.03, uh = ut - ub;
        M.box(g, innerW, 0.02, d - t, body, 0, solidTop, 0);
        const shelves = o.shelves || 4, sh = uh / shelves;
        for (let i = 1; i < shelves; i++) M.box(g, innerW, 0.018, d - t - 0.03, body, 0, ub + i * sh, -0.01);
        for (let c = 1; c < cols; c++) M.box(g, 0.018, uh, d - t - 0.03, body, -innerW / 2 + c * cw, ub + uh / 2, -0.01);
        const pal = ['#3d4c5c', '#6f7f8f', '#2c3540', '#8b9096', '#56705f', '#4a5a6b', '#7b6a55'];
        for (let c = 0; c < cols; c++) {
          const left = -innerW / 2 + c * cw + 0.02, right = left + cw - 0.04;
          for (let s = 0; s < shelves; s++) {
            let x0 = left, k = 0;
            while (k < 9) {
              const bw = 0.045 + ((c * 7 + s * 3 + k) % 3) * 0.01;
              if (x0 + bw > right) break;
              const bh = sh * 0.78 - ((k + s) % 2) * 0.03;
              M.box(g, bw - 0.004, bh, d * 0.62, M.mat(pal[(c * 5 + s * 3 + k) % pal.length], { roughness: 0.6 }),
                x0 + bw / 2, ub + s * sh + 0.01 + bh / 2, -0.03);
              x0 += bw;
              if ((c + s + k) % 7 === 6) x0 += 0.07;
              k++;
            }
          }
        }
        for (let c = 0; c < cols; c++) {
          const x = -innerW / 2 + cw * (c + 0.5), fw = cw - 0.006, ft = 0.028;
          M.box(g, fw, ft, 0.02, frameM, x, ub + ft / 2, doorZ);
          M.box(g, fw, ft, 0.02, frameM, x, ut - ft / 2, doorZ);
          M.box(g, ft, uh, 0.02, frameM, x - fw / 2 + ft / 2, ub + uh / 2, doorZ);
          M.box(g, ft, uh, 0.02, frameM, x + fw / 2 - ft / 2, ub + uh / 2, doorZ);
          const gl = M.box(g, fw - 2 * ft, uh - 2 * ft, 0.006, M.glass(0.2), x, ub + uh / 2, doorZ);
          gl.castShadow = false;
        }
      }
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.picture_frame = {
    label: 'Picture',
    plan(o) {
      return rect(-o.size.w / 2, -o.size.d / 2, o.size.w, o.size.d + 0.01, `fill="#3a2a1f"`);
    },
    model(o, M) {
      const THREE = M.THREE;
      const { w, d, h } = o.size;
      const g = M.group();
      M.box(g, w, h, d, M.mat(o.color || '#3a2a1f', { roughness: 0.6 }), 0, h / 2, 0);
      const tex = M.texture(240, 300, (c, W, H) => {
        c.fillStyle = '#f6f2ea'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#e7dfd2'; c.fillRect(26, 26, W - 52, H - 52);
        c.fillStyle = '#d3c3ac'; c.beginPath(); c.arc(W * 0.64, H * 0.36, 20, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#9a8875';
        c.beginPath(); c.moveTo(26, H * 0.74); c.lineTo(W * 0.42, H * 0.38); c.lineTo(W * 0.6, H * 0.58);
        c.lineTo(W * 0.74, H * 0.48); c.lineTo(W - 26, H * 0.74); c.closePath(); c.fill();
        c.fillStyle = '#6b5c4d';
        c.beginPath(); c.moveTo(26, H * 0.74); c.lineTo(W * 0.42, H * 0.38); c.lineTo(W * 0.5, H * 0.74); c.closePath(); c.fill();
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      art.position.set(0, h / 2, d / 2 + 0.001);
      g.add(art);
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.ac_split = {
    label: 'Split AC',
    plan(o) {
      const { w, d } = o.size;
      return rect(-w / 2, -d / 2, w, d, `rx="0.02" fill="#ffffff" stroke="#8a8a8a" ${SW}`) +
        `<text x="0" y="0.04" font-size="0.12" text-anchor="middle" fill="#333" font-family="Segoe UI, sans-serif">AC</text>`;
    },
    model(o, M) {
      const THREE = M.THREE;
      const { w, d, h } = o.size;
      const st = stateOf(o), on = !!st.on;
      const g = M.group();
      const white = M.mat('#f6f6f4', { roughness: 0.35 });
      M.box(g, w, h, d, white, 0, h / 2, 0);
      M.box(g, w * 0.86, h * 0.12, 0.012, M.mat('#2a2a2a'), 0, h * 0.15, d / 2 + 0.002);
      const louver = M.box(g, w * 0.84, 0.01, 0.05, M.mat('#e2e2e0'), 0, h * 0.06, d / 2 + 0.012);
      louver.rotation.x = on ? 0.6 : 0.05;
      M.box(g, w, 0.003, 0.003, M.mat('#d0d0ce'), 0, h * 0.42, d / 2 + 0.0015);
      const tex = M.texture(128, 56, (c, W, H) => {
        c.fillStyle = '#e9e9e7'; c.fillRect(0, 0, W, H);
        if (on) {
          c.fillStyle = '#2b9fd1'; c.font = 'bold 34px Segoe UI, sans-serif'; c.textAlign = 'right';
          c.fillText((st.setTemp != null ? st.setTemp : 24) + '°', W - 8, 40);
        }
      });
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.052),
        new THREE.MeshStandardMaterial({ map: tex, emissive: on ? '#ffffff' : '#000000', emissiveMap: tex, emissiveIntensity: on ? 0.35 : 0 }));
      disp.position.set(w * 0.33, h * 0.68, d / 2 + 0.001);
      g.add(disp);
      const led = M.sphere(g, 0.005, M.mat(on ? '#45c3ff' : '#666', { emissive: on ? '#45c3ff' : '#000', emissiveIntensity: 2 }), w * 0.44, h * 0.5, d / 2);
      led.castShadow = false;
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.dome_camera = {
    label: 'Dome camera',
    planClip: true, // the view cone is clipped to the room
    plan(o) {
      const dev = o.device || {}, st = stateOf(o), on = st.on !== false;
      const fov = dev.fov || 90, R = dev.range || 5;
      const a = ((fov / 2) * Math.PI) / 180;
      const x1 = -Math.sin(a) * R, y1 = Math.cos(a) * R, x2 = Math.sin(a) * R;
      let s = '';
      if (on)
        s += `<path class="fov" pointer-events="none" d="M0 0 L${f(x1)} ${f(y1)} A ${R} ${R} 0 ${fov > 180 ? 1 : 0} 0 ${f(x2)} ${f(y1)} Z" fill="rgba(229,72,77,0.025)" stroke="rgba(229,72,77,0.45)" stroke-width="0.01" stroke-dasharray="0.05 0.04"/>`;
      s += `<circle r="0.07" fill="#fff" stroke="#333" stroke-width="0.012"/><circle r="0.035" fill="#222"/>`;
      if (on) s += `<circle cx="0.045" cy="-0.045" r="0.014" fill="#e5484d"/>`;
      return s;
    },
    model(o, M) {
      const THREE = M.THREE;
      const { d, h } = o.size;
      const on = stateOf(o).on !== false;
      const g = M.group();
      const white = M.mat('#f2f2f2', { roughness: 0.4 });
      const y = h * 0.7;
      M.box(g, 0.09, 0.09, 0.015, white, 0, y, -d / 2 + 0.0075);
      M.box(g, 0.03, 0.03, d * 0.5, white, 0, y, -d / 2 + 0.015 + d * 0.25);
      M.cyl(g, 0.062, 0.066, 0.045, white, 0, y - 0.02, d * 0.12);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        M.mat('#101010', { roughness: 0.1, metalness: 0.4 }));
      dome.position.set(0, y - 0.042, d * 0.12);
      dome.castShadow = true;
      g.add(dome);
      if (on) {
        const led = M.sphere(g, 0.006, M.mat('#ff3b30', { emissive: '#ff3b30', emissiveIntensity: 2 }), 0.04, y - 0.03, d * 0.12 + 0.055);
        led.castShadow = false;
      }
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  T.led_panel = {
    label: 'LED panel',
    plan(o) {
      const { w, d } = o.size;
      const st = stateOf(o), on = st.on !== false;
      return rect(-w / 2, -d / 2, w, d,
        `fill="${on ? 'rgba(255,214,102,0.35)' : 'rgba(255,255,255,0.4)'}" stroke="${on ? '#d9a520' : '#999'}" stroke-width="0.012" stroke-dasharray="0.05 0.03"`);
    },
    model(o, M) {
      const THREE = M.THREE;
      const { w, d, h } = o.size;
      const st = stateOf(o);
      const on = st.on !== false;
      const b = (st.brightness != null ? st.brightness : 100) / 100;
      const g = M.group();
      const frame = M.box(g, w, h, d, M.mat('#f4f4f4', { roughness: 0.5 }), 0, h / 2, 0);
      frame.castShadow = false;
      const col = o.lightColor || '#fff2dc';
      const dif = M.box(g, w - 0.03, 0.004, d - 0.03,
        M.mat('#ffffff', { emissive: on ? col : '#000000', emissiveIntensity: on ? 0.4 + 1.4 * b : 0, roughness: 0.9 }),
        0, -0.002, 0);
      dif.castShadow = false;
      if (on && b > 0) {
        const L = new THREE.PointLight(col, (o.intensity || 14) * b, 0, 2);
        L.position.set(0, -0.15, 0);
        L.castShadow = true;
        L.shadow.mapSize.set(1024, 1024);
        L.shadow.bias = -0.002;
        L.shadow.camera.near = 0.05;
        g.add(L);
      }
      return g;
    },
  };

  /* ================================================================
     OPENINGS — local frame: origin on the inner wall face at the
     opening centre, floor level. +x along the wall, +z into the room,
     the wall body occupies z ∈ [-thickness, 0].
     ================================================================ */
  T.window = {
    label: 'Window',
    plan(o, ctx) {
      const t = ctx.room.wallThickness, w = o.width, panes = o.panes || 2;
      let s = rect(-w / 2, -t, w, t, `fill="#ffffff" stroke="#333" ${SW}`);
      s += `<line x1="${f(-w / 2)}" y1="${f(-t / 2)}" x2="${f(w / 2)}" y2="${f(-t / 2)}" stroke="#555" stroke-width="0.01"/>`;
      for (let i = 1; i < panes; i++) {
        const x = -w / 2 + (i * w) / panes;
        s += `<line x1="${f(x)}" y1="${f(-t)}" x2="${f(x)}" y2="0" stroke="#999" stroke-width="0.008"/>`;
      }
      return s + ctx.attached({ width: o.width, height: o.height, sill: o.sill, wallThickness: t });
    },
    model(o, M, ctx) {
      const g = M.group();
      const t = ctx.room.wallThickness, w = o.width, h = o.height, y0 = o.sill;
      const fm = M.mat(o.frameColor || '#3c3c3c', { roughness: 0.5, metalness: 0.2 });
      const fd = 0.07, ft = 0.05, zc = -t / 2;
      M.box(g, w, ft, fd, fm, 0, y0 + ft / 2, zc);
      M.box(g, w, ft, fd, fm, 0, y0 + h - ft / 2, zc);
      M.box(g, ft, h, fd, fm, -w / 2 + ft / 2, y0 + h / 2, zc);
      M.box(g, ft, h, fd, fm, w / 2 - ft / 2, y0 + h / 2, zc);
      const panes = o.panes || 2;
      for (let i = 1; i < panes; i++) {
        const x = -w / 2 + (i * w) / panes;
        M.box(g, i * 2 === panes ? ft * 1.2 : ft * 0.55, h - 2 * ft, fd * 0.8, fm, x, y0 + h / 2, zc);
      }
      const glass = M.box(g, w - 2 * ft, h - 2 * ft, 0.01, M.glass(0.12), 0, y0 + h / 2, zc);
      glass.castShadow = false;
      const sd = t / 2 + 0.05;
      M.box(g, w + 0.1, 0.03, sd, M.mat(o.sillColor || '#ece6dc', { roughness: 0.4 }), 0, y0 - 0.015, 0.05 - sd / 2);
      ctx.attach(g, { width: w, height: h, sill: y0, wallThickness: t });
      return g;
    },
  };

  // shared door geometry, so plan and model always agree
  function doorGeom(o, ctx) {
    const w = o.width;
    const hx = (o.hinge === 'end' ? 1 : -1) * ctx.frame.sign * (w / 2); // hinge position, local x
    const dir = hx < 0 ? 1 : -1;                                       // from hinge toward latch
    const swing = o.swing === 'out' ? -1 : 1;                          // +1 = into the room
    const ang = Math.max(0, Math.min(110, (o.state && o.state.openAngle) || 0));
    return { w, hx, dir, swing, ang, lw: w - 0.04, lt: 0.04, px: hx + dir * 0.02, pz: -0.025 };
  }

  T.door = {
    label: 'Door',
    plan(o, ctx) {
      const t = ctx.room.wallThickness;
      const G = doorGeom(o, ctx);
      const r = G.lw, theta = G.swing * G.dir * G.ang;
      const sweep = G.dir * G.swing > 0 ? 1 : 0;
      let s = rect(-G.w / 2, -t, G.w, t, `fill="rgba(0,0,0,0.001)"`); // click target
      s += `<path d="M ${f(G.px + G.dir * r)} ${f(G.pz)} A ${f(r)} ${f(r)} 0 0 ${sweep} ${f(G.px)} ${f(G.pz + G.swing * r)}" fill="none" stroke="#555" stroke-width="0.01" stroke-dasharray="0.04 0.03"/>`;
      s += `<g transform="translate(${f(G.px)} ${f(G.pz)}) rotate(${f(theta)})">` +
        rect(G.dir > 0 ? 0 : -r, -G.lt / 2, r, G.lt, `fill="#fff" stroke="#222" ${SW}`) +
        ctx.attached({ dir: G.dir, width: G.lw, height: o.height - 0.03, thickness: G.lt }) +
        `</g>`;
      return s;
    },
    model(o, M, ctx) {
      const g = M.group();
      const t = ctx.room.wallThickness, h = o.height;
      const G = doorGeom(o, ctx);
      const casing = M.mat(o.frameColor || '#f1ede6', { roughness: 0.5 });
      // jamb liners + interior casing
      M.box(g, 0.02, h, t, casing, -G.w / 2 + 0.01, h / 2, -t / 2);
      M.box(g, 0.02, h, t, casing, G.w / 2 - 0.01, h / 2, -t / 2);
      M.box(g, G.w, 0.02, t, casing, 0, h - 0.01, -t / 2);
      M.box(g, 0.06, h + 0.04, 0.015, casing, -G.w / 2 - 0.03, (h + 0.04) / 2, 0.0075);
      M.box(g, 0.06, h + 0.04, 0.015, casing, G.w / 2 + 0.03, (h + 0.04) / 2, 0.0075);
      M.box(g, G.w + 0.12, 0.06, 0.015, casing, 0, h + 0.03, 0.0075);
      // leaf on a hinge pivot
      const pivot = M.group();
      pivot.position.set(G.px, 0.01, G.pz);
      pivot.rotation.y = -G.swing * G.dir * (G.ang * Math.PI) / 180;
      g.add(pivot);
      const lh = h - 0.03;
      M.box(pivot, G.lw, lh, G.lt, M.mat(o.color || '#9b6b3f', { roughness: 0.55 }), (G.dir * G.lw) / 2, lh / 2, 0);
      const metal = M.mat('#9a9a9a', { metalness: 0.8, roughness: 0.3 });
      [0.25, lh - 0.25].forEach((y) => M.box(pivot, 0.015, 0.1, G.lt + 0.006, metal, 0, y, 0));
      ctx.attach(pivot, { dir: G.dir, width: G.lw, height: lh, thickness: G.lt });
      return g;
    },
  };

  /* Electric roll-up garage door (an opening with state.openPercent 0–100). */
  T.garage_door = {
    label: 'Garage door',
    plan(o, ctx) {
      const t = ctx.room.wallThickness, w = o.width;
      const open = (o.state && o.state.openPercent) || 0;
      let s = rect(-w / 2, -t, w, t, `fill="rgba(0,0,0,0.001)"`); // click target
      s += `<line x1="${f(-w / 2)}" y1="0.04" x2="${f(w / 2)}" y2="0.04" stroke="#444" stroke-width="0.03"${open > 0 ? ' stroke-dasharray="0.08 0.05" opacity="0.6"' : ''}/>`;
      s += rect(-w / 2 - 0.08, 0, w + 0.16, 0.26, `fill="none" stroke="#777" stroke-width="0.008" stroke-dasharray="0.05 0.03"`);
      return s;
    },
    model(o, M, ctx) {
      const THREE = M.THREE;
      const g = M.group();
      const t = ctx.room.wallThickness, w = o.width, h = o.height;
      const open = Math.max(0, Math.min(100, (o.state && o.state.openPercent) || 0)) / 100;
      const frameM = M.mat('#8d8a84', { metalness: 0.4, roughness: 0.4 });
      M.box(g, 0.02, h, t, frameM, -w / 2 + 0.01, h / 2, -t / 2);
      M.box(g, 0.02, h, t, frameM, w / 2 - 0.01, h / 2, -t / 2);
      M.box(g, w, 0.02, t, frameM, 0, h - 0.01, -t / 2);
      const bd = 0.26, bh = 0.3, col = o.color || '#dcd9d3';
      M.box(g, w + 0.16, bh, bd, M.mat(col, { roughness: 0.5 }), 0, h + 0.03 + bh / 2, bd / 2);
      const ch = Math.max(0.05, h * (1 - open));
      const tex = M.texture(16, 64, (c, W, Hh) => {
        c.fillStyle = col; c.fillRect(0, 0, W, Hh);
        c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(0, 0, W, 5);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, 6, W, 3);
      });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, (ch + 0.03) / 0.1);
      M.box(g, w + 0.06, ch + 0.03, 0.02, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.25 }), 0, h + 0.03 - (ch + 0.03) / 2, 0.05);
      M.box(g, w + 0.06, 0.04, 0.035, frameM, 0, h - ch + 0.02, 0.05);
      [-1, 1].forEach((s) => M.box(g, 0.04, h + 0.03, 0.05, frameM, s * (w / 2 + 0.05), (h + 0.03) / 2, 0.05));
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  /* Four-door saloon car, modelled on a red Lancer-style sedan.
     Default size: w 1.76, d 4.57 (length), h 1.49. Front = local +z. */
  T.car = {
    label: 'Car',
    plan(o) {
      const { w, d } = o.size, c = o.color || '#b3121f', gl = '#2a3138';
      return rect(-w / 2, -d / 2, w, d, `rx="${f(w * 0.26)}" fill="${c}" stroke="#5a0a10" stroke-width="0.012"`) +
        `<path d="M ${f(-w * 0.42)} ${f(d * 0.12)} L ${f(w * 0.42)} ${f(d * 0.12)} L ${f(w * 0.36)} ${f(d * 0.24)} L ${f(-w * 0.36)} ${f(d * 0.24)} Z" fill="${gl}"/>` +
        rect(-w * 0.41, -d * 0.19, w * 0.82, d * 0.31, `rx="0.05" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="0.008"`) +
        `<path d="M ${f(-w * 0.41)} ${f(-d * 0.19)} L ${f(w * 0.41)} ${f(-d * 0.19)} L ${f(w * 0.34)} ${f(-d * 0.32)} L ${f(-w * 0.34)} ${f(-d * 0.32)} Z" fill="${gl}"/>` +
        rect(-w / 2 - 0.09, d * 0.19, 0.1, 0.07, `rx="0.02" fill="${c}"`) + rect(w / 2 - 0.01, d * 0.19, 0.1, 0.07, `rx="0.02" fill="${c}"`) +
        rect(-w * 0.44, d / 2 - 0.12, w * 0.24, 0.07, `rx="0.02" fill="#e9eef2"`) + rect(w * 0.2, d / 2 - 0.12, w * 0.24, 0.07, `rx="0.02" fill="#e9eef2"`) +
        rect(-w * 0.44, -d / 2 + 0.04, w * 0.22, 0.06, `rx="0.02" fill="#7d0a0a"`) + rect(w * 0.22, -d / 2 + 0.04, w * 0.22, 0.06, `rx="0.02" fill="#7d0a0a"`);
    },
    model(o, M) {
      const THREE = M.THREE;
      const { w, d, h } = o.size;
      const su = d / 4.57, sy = h / 1.49;
      const g = M.group();
      const paint = new THREE.MeshPhysicalMaterial({ color: o.color || '#b3121f', metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
      const black = M.mat('#141414', { roughness: 0.5 });
      const chrome = M.mat('#d9d9d9', { metalness: 0.9, roughness: 0.15 });
      const glass = new THREE.MeshPhysicalMaterial({ color: '#1b2329', metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.62 });
      const beige = M.mat(o.interiorColor || '#d8c9a8', { roughness: 0.85 });

      // extrude a side profile (u = along the car, y = up) across a width
      function side(path, width, bevel, mat) {
        const s = new THREE.Shape();
        path(s);
        const depth = width - 2 * bevel;
        const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 18 });
        geo.rotateY(-Math.PI / 2);
        geo.translate(depth / 2, 0, 0);
        return M.add(g, geo, mat);
      }
      const P = (s, fn, u, y) => s[fn](u * su, y * sy);
      const arch = (s, cu) => s.absarc(cu * su, 0.325 * sy, 0.4 * sy, 0, Math.PI, false);

      // lower body: bumpers, high trunk, long hood with a forward-leaning "shark" nose
      side((s) => {
        P(s, 'moveTo', -2.1, 0.24); P(s, 'lineTo', -2.27, 0.3); P(s, 'lineTo', -2.3, 0.55); P(s, 'lineTo', -2.27, 0.82);
        P(s, 'lineTo', -2.22, 0.99); P(s, 'lineTo', -1.45, 1.03); P(s, 'lineTo', 0.85, 1.0); P(s, 'lineTo', 1.1, 0.98);
        P(s, 'lineTo', 2.05, 0.84); P(s, 'lineTo', 2.3, 0.76); P(s, 'lineTo', 2.27, 0.5); P(s, 'lineTo', 2.18, 0.26);
        P(s, 'lineTo', 1.78, 0.22); arch(s, 1.35); P(s, 'lineTo', 0.92, 0.2); P(s, 'lineTo', -0.86, 0.2); arch(s, -1.285);
        P(s, 'lineTo', -2.1, 0.24);
      }, w, 0.07, paint);
      // glasshouse (tinted glass) and roof
      const gw = w * 0.86;
      side((s) => {
        P(s, 'moveTo', -1.5, 0.98); P(s, 'lineTo', -0.85, 1.4); P(s, 'lineTo', 0.25, 1.46); P(s, 'lineTo', 0.55, 1.43); P(s, 'lineTo', 1.12, 0.97);
      }, gw, 0.04, glass);
      side((s) => {
        P(s, 'moveTo', -0.9, 1.37); P(s, 'lineTo', -0.88, 1.415); P(s, 'lineTo', 0.25, 1.478); P(s, 'lineTo', 0.6, 1.447);
        P(s, 'lineTo', 0.62, 1.405); P(s, 'lineTo', 0.25, 1.432); P(s, 'lineTo', -0.86, 1.37);
      }, gw + 0.05, 0.02, paint);
      // pillars
      function strut(u1, y1, u2, y2, mat, x) {
        const du = (u2 - u1) * su, dy = (y2 - y1) * sy, L = Math.hypot(du, dy);
        const m = M.box(g, 0.035, 0.06, L, mat, x, ((y1 + y2) / 2) * sy, ((u1 + u2) / 2) * su);
        m.rotation.x = -Math.atan2(dy, du);
      }
      [1, -1].forEach((sd) => {
        const x = sd * (gw / 2 + 0.01);
        strut(1.12, 0.98, 0.56, 1.43, paint, x);
        strut(-1.5, 0.99, -0.86, 1.4, paint, x);
        M.box(g, 0.03, 0.47 * sy, 0.07, black, x, 1.22 * sy, 0.05 * su);
      });

      // wheels: black tyres and black 5-spoke rims
      const tyreM = M.mat('#161616', { roughness: 0.9 });
      const rimM = M.mat('#1f1f1f', { metalness: 0.6, roughness: 0.35 });
      [1.35, -1.285].forEach((u) => [1, -1].forEach((sd) => {
        const wg = M.group();
        wg.position.set(sd * (w / 2 - 0.13), 0.325 * sy, u * su);
        M.cyl(wg, 0.325 * sy, 0.325 * sy, 0.205, tyreM, 0, 0, 0, 32).rotation.z = Math.PI / 2;
        M.cyl(wg, 0.215 * sy, 0.215 * sy, 0.21, rimM, 0, 0, 0, 32).rotation.z = Math.PI / 2;
        for (let i = 0; i < 5; i++) {
          const p = M.group();
          p.rotation.x = (i * 2 * Math.PI) / 5;
          M.box(p, 0.02, 0.2 * sy, 0.05, rimM, sd * 0.11, 0.1 * sy, 0);
          wg.add(p);
        }
        M.cyl(wg, 0.04, 0.04, 0.23, M.mat('#3a3a3a', { metalness: 0.7, roughness: 0.3 }), 0, 0, 0, 16).rotation.z = Math.PI / 2;
        g.add(wg);
      }));

      // front: grilles, swept headlights, plate with a blank number area
      M.box(g, 0.95, 0.17, 0.06, black, 0, 0.635 * sy, 2.315 * su);
      M.box(g, 1.15, 0.15, 0.06, black, 0, 0.36 * sy, 2.23 * su);
      const lamp = M.mat('#e9eef2', { metalness: 0.6, roughness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.15 });
      const tail = M.mat('#9e0b0b', { emissive: '#5a0000', emissiveIntensity: 0.4, roughness: 0.2 });
      [1, -1].forEach((sd) => {
        // swept headlight clusters at the outer front corners
        M.box(g, 0.42, 0.1, 0.2, lamp, sd * 0.56, 0.72 * sy, 2.29 * su);
        M.box(g, 0.16, 0.05, 0.02, M.mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), sd * 0.66, 0.72 * sy, 2.395 * su);
        M.box(g, 0.45, 0.12, 0.08, tail, sd * 0.55, 0.88 * sy, -2.27 * su);
        M.box(g, 0.14, 0.09, 0.12, paint, sd * (w / 2 + 0.05), 1.03 * sy, 0.92 * su);
        M.box(g, 0.08, 0.03, 0.05, black, sd * w / 2, 1.0 * sy, 0.95 * su);
        [1.0, 0.03, -1.0].forEach((u) => M.box(g, 0.004, 0.62 * sy, 0.006, black, sd * (w / 2 + 0.001), 0.66 * sy, u * su));
        [0.62, -0.42].forEach((u) => M.box(g, 0.012, 0.025, 0.12, chrome, sd * (w / 2 + 0.008), 0.9 * sy, u * su));
      });
      const plate = (z) => {
        M.box(g, 0.52, 0.12, 0.02, M.mat('#f4f4f2'), 0, (z > 0 ? 0.46 : 0.66) * sy, z);
        M.box(g, 0.52, 0.03, 0.021, M.mat('#2f6fd6'), 0, (z > 0 ? 0.505 : 0.705) * sy, z);
      };
      plate(2.305 * su);
      plate(-2.345 * su);

      // interior seen through the glass: beige seats, dark dashboard, steering wheel (left-hand drive)
      [1, -1].forEach((sd) => {
        M.box(g, 0.48, 0.62 * sy, 0.1, beige, sd * 0.38, 1.0 * sy, -0.05 * su);
        M.box(g, 0.26, 0.14, 0.09, beige, sd * 0.38, 1.33 * sy, -0.06 * su);
      });
      M.box(g, 1.25, 0.55 * sy, 0.1, beige, 0, 0.98 * sy, -0.98 * su);
      M.box(g, w * 0.78, 0.12, 0.35, M.mat('#232323'), 0, 1.0 * sy, 0.85 * su);
      const wheelR = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 24), M.mat('#1a1a1a'));
      wheelR.position.set(0.38, 1.05 * sy, 0.6 * su);
      wheelR.rotation.x = -0.45;
      g.add(wheelR);
      return g;
    },
  };

  /* ================================================================
     ATTACHED PARTS — drawn inside their host opening (attachedTo).
     ================================================================ */
  T.roller_shutter = {
    label: 'Roller shutter',
    plan(o, ctx) {
      const H = ctx.host, closed = (stateOf(o).closedPercent || 0) / 100;
      const bw = H.width + 0.12, bd = o.boxDepth || 0.2;
      return rect(-bw / 2, 0, bw, bd, `fill="${o.color || '#9c968d'}" fill-opacity="${f(0.35 + 0.55 * closed)}" stroke="#6d675f" stroke-width="0.01"`) +
        `<line x1="${f(-bw / 2)}" y1="${f(bd / 2)}" x2="${f(bw / 2)}" y2="${f(bd / 2)}" stroke="#6d675f" stroke-width="0.008" stroke-dasharray="0.03 0.02"/>`;
    },
    model(o, M, ctx) {
      const THREE = M.THREE;
      const H = ctx.host;
      const g = M.group();
      const ww = H.width, top = H.sill + H.height;
      const boxH = o.boxHeight || 0.22, bd = o.boxDepth || 0.2;
      const col = o.color || '#9c968d';
      const housingBottom = top + 0.04;
      M.box(g, ww + 0.12, boxH, bd, M.mat(col, { roughness: 0.6 }), 0, housingBottom + boxH / 2, bd / 2);
      const travel = housingBottom - H.sill;
      const closed = Math.max(0, Math.min(100, stateOf(o).closedPercent || 0)) / 100;
      const ch = Math.max(0.03, travel * closed);
      const tex = M.texture(16, 64, (c, W, Hh) => {
        c.fillStyle = '#a29c93'; c.fillRect(0, 0, W, Hh);
        c.fillStyle = '#7f7a72'; c.fillRect(0, 0, W, 6);
        c.fillStyle = '#b5afa6'; c.fillRect(0, 30, W, 4);
      });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, ch / 0.045);
      M.box(g, ww + 0.04, ch, 0.015, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.2 }), 0, housingBottom - ch / 2, bd * 0.5);
      M.box(g, ww + 0.04, 0.035, 0.03, M.mat('#6d675f', { metalness: 0.3 }), 0, housingBottom - ch, bd * 0.5);
      [-1, 1].forEach((s) => M.box(g, 0.03, travel, 0.035, M.mat('#8d877e'), s * (ww / 2 + 0.035), H.sill + travel / 2, bd * 0.5));
      return g;
    },
  };

  T.smart_lock = {
    label: 'Smart lock',
    plan(o, ctx) {
      const L = ctx.host, x = L.dir * (L.width - 0.07);
      const st = stateOf(o);
      return rect(x - 0.035, L.thickness / 2, 0.07, 0.035, `fill="#1f1f1f"`) +
        rect(x - 0.035, -L.thickness / 2 - 0.035, 0.07, 0.035, `fill="#1f1f1f"`) +
        `<circle cx="${f(x)}" cy="${f(L.thickness / 2 + 0.06)}" r="0.018" fill="${st.locked ? '#e5484d' : '#30a46c'}"/>`;
    },
    model(o, M, ctx) {
      const THREE = M.THREE;
      const L = ctx.host;
      const st = stateOf(o);
      const g = M.group();
      const x = L.dir * (L.width - 0.07);
      const y = o.elevation != null ? o.elevation : 1.0;
      const black = M.mat('#151515', { roughness: 0.3, metalness: 0.3 });
      const pad = M.texture(64, 256, (c, W, H) => {
        c.fillStyle = '#101214'; c.fillRect(0, 0, W, H);
        c.fillStyle = '#9ab4c8'; c.font = '16px Segoe UI, sans-serif'; c.textAlign = 'center';
        const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
        keys.forEach((k, i) => c.fillText(k, 14 + (i % 3) * 18, 70 + Math.floor(i / 3) * 26));
        c.strokeStyle = '#2d9cdb'; c.lineWidth = 2; c.beginPath(); c.arc(W / 2, 205, 12, 0, Math.PI * 2); c.stroke();
      });
      [1, -1].forEach((side) => {
        const z = side * (L.thickness / 2 + 0.0125);
        M.box(g, 0.065, 0.3, 0.025, black, x, y + 0.12, z);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(0.058, 0.25),
          new THREE.MeshStandardMaterial({ map: pad, emissive: '#ffffff', emissiveMap: pad, emissiveIntensity: 0.5, roughness: 0.2 }));
        face.position.set(x, y + 0.13, z + side * 0.0127);
        if (side < 0) face.rotation.y = Math.PI;
        g.add(face);
        M.cyl(g, 0.018, 0.018, 0.03, black, x, y - 0.03, z + side * 0.025).rotation.x = Math.PI / 2;
        M.box(g, 0.15, 0.024, 0.024, black, x - L.dir * 0.065, y - 0.03, z + side * 0.04);
        const ledCol = st.locked ? '#ff3b30' : '#34c759';
        const led = M.sphere(g, 0.006, M.mat(ledCol, { emissive: ledCol, emissiveIntensity: 2.5 }), x, y + 0.25, z + side * 0.013);
        led.castShadow = false;
      });
      return g;
    },
  };

  /* ---------------------------------------------------------------- */
  window.Catalog = {
    types: T,
    has: (type) => Object.prototype.hasOwnProperty.call(T, type) && type !== '_generic',
    get: (type) => T[type] || T._generic,
  };
})();
