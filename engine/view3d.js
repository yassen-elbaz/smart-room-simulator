/* =====================================================================
   engine/view3d.js — builds the 3D room with Three.js from prepared data.
   World: x = east, y = up, z = south (same x/z as the 2D plan).
   A plan rotation of R degrees (clockwise) = rotation.y of -R in 3D.
   ===================================================================== */
(function () {
  'use strict';
  const View3D = {};
  let THREE, OrbitControls, M;
  let renderer, scene, camera, controls, host, onSelect;
  let root = null, prep = null, walls = [], ceiling = null, selBox = null;
  let autoCut = true;
  const rad = (d) => (d * Math.PI) / 180;

  /* ---------- 3D helpers handed to every catalog model() ---------- */
  function makeHelpers() {
    const H = { THREE };
    H.group = () => new THREE.Group();
    H.mat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0 }, o || {}));
    H.add = (parent, geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, typeof mat === 'string' ? H.mat(mat) : mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    H.box = (parent, w, h, d, mat, x, y, z) => H.add(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    H.cyl = (parent, rt, rb, h, mat, x, y, z, seg) => H.add(parent, new THREE.CylinderGeometry(rt, rb, h, seg || 24), mat, x, y, z);
    H.sphere = (parent, r, mat, x, y, z) => H.add(parent, new THREE.SphereGeometry(r, 16, 12), mat, x, y, z);
    H.texture = (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    };
    H.glass = (opacity) => new THREE.MeshPhysicalMaterial({
      color: '#d8ecf4', transparent: true, opacity: opacity == null ? 0.2 : opacity,
      roughness: 0.05, metalness: 0, depthWrite: false,
    });
    return H;
  }

  View3D.init = function (el, libs, selectCb) {
    THREE = libs.THREE;
    OrbitControls = libs.OrbitControls;
    host = el;
    onSelect = selectCb;
    M = makeHelpers();

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    el.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#d4e5f1');
    camera = new THREE.PerspectiveCamera(52, 1, 0.03, 200);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.3;
    controls.maxDistance = 30;

    new ResizeObserver(resize).observe(el);
    resize();

    let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) pick(e);
      down = null;
    });

    renderer.setAnimationLoop(() => {
      controls.update();
      updateCutaway();
      if (selBox) selBox.update();
      renderer.render(scene, camera);
    });
  };

  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function disposeTree(o) {
    o.traverse((n) => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) {
        (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
      if (n.isLight && n.shadow && n.shadow.map) n.shadow.map.dispose();
    });
  }

  function tag(g, id) {
    g.userData.pickId = id;
    return g;
  }

  function makeCtx(p, frame, hostId) {
    return {
      room: p.room,
      frame,
      attach(parent, hostInfo) {
        p.objects
          .filter((o) => o.attachedTo === hostId)
          .forEach((o) => {
            const ctx = Object.assign(makeCtx(p, frame, o.id), { host: hostInfo });
            parent.add(tag(Catalog.get(o.type).model(o, M, ctx), o.id));
          });
      },
    };
  }

  /* ---------- outside: ground, trees, sun, sky light ---------- */
  function buildEnvironment(room) {
    const W = room.width, D = room.depth;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), M.mat('#9dbb7d', { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(W / 2, -0.1, D / 2);
    ground.receiveShadow = true;
    root.add(ground);

    const trunk = M.mat('#6b4f35', { roughness: 0.9 });
    const leaves = ['#4f8a3c', '#5f9e45', '#3f7a33', '#6aa84f'];
    const trees = [];
    // a row of trees behind the window (north), seen through the glass
    for (let i = 0; i < 8; i++) trees.push([-2.2 + i * 1.35, -4.2 - (i % 3) * 1.2, 0.75 + (i % 2) * 0.25]);
    trees.push([-4, 0.5, 0.8], [-4.5, 3.5, 0.9]);
    trees.forEach(([x, z, r], i) => {
      const tr = M.cyl(root, 0.07, 0.1, 1.3, trunk, x, 0.55, z);
      tr.castShadow = false;
      const crown = M.sphere(root, r, M.mat(leaves[i % 4], { roughness: 0.9 }), x, 1.15 + r, z);
      crown.castShadow = false;
    });

    // soft "bounce" light so ceilings and shaded sides are not black
    root.add(new THREE.HemisphereLight('#ffffff', '#e2d8ca', 0.75));
    root.add(new THREE.AmbientLight('#ffffff', 0.18));
    const sun = new THREE.DirectionalLight('#fff0d8', 2.8);
    sun.position.set(W / 2 - 2, 6, -5);
    sun.target.position.set(W / 2, 0, D / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -7; sc.right = 7; sc.top = 7; sc.bottom = -7; sc.near = 0.5; sc.far = 30;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    root.add(sun, sun.target);
  }

  /* ---------- floor, ceiling, walls with openings cut out ---------- */
  function buildShell(p) {
    const room = p.room, W = room.width, D = room.depth, H = room.height, t = room.wallThickness;
    M.box(root, W + 2 * t, 0.1, D + 2 * t, M.mat('#8f8a83'), W / 2, -0.05, D / 2);

    const fl = room.floor || {}, ts = fl.tileSize || 0.6;
    const tex = M.texture(256, 256, (c, w, h) => {
      c.fillStyle = fl.color || '#e6dfd5';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = fl.groutColor || '#cfc5b8';
      c.lineWidth = 3;
      c.strokeRect(0, 0, w, h);
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(W / ts, D / ts);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.35, clearcoatRoughness: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0.002, D / 2);
    floor.receiveShadow = true;
    root.add(floor);

    const cmat = M.mat(room.ceilingColor || '#f4f1ec', { roughness: 0.9 });
    M.box(root, W + 2 * t, 0.06, D + 2 * t, cmat, W / 2, H + 0.03, D / 2);
    ceiling = { mat: cmat, hidden: false };

    walls = [];
    Core.WALLS.forEach((name) => {
      const w = Core.wall(room, name);
      const mat = M.mat(room.wallColor || '#dccfbe', { roughness: 0.92 });
      const g = new THREE.Group();
      const o = w.at(w.length / 2);
      g.position.set(o.x, 0, o.z);
      g.rotation.y = -rad(w.rot);
      Core.wallPieces(room, name, p.openings).forEach((pc) => {
        const len = pc.a1 - pc.a0, hh = pc.y1 - pc.y0;
        if (len <= 0.001 || hh <= 0.001) return;
        M.box(g, len, hh, t, mat, w.sign * ((pc.a0 + pc.a1) / 2 - w.length / 2), pc.y0 + hh / 2, -t / 2);
      });
      root.add(g);
      const into = Core.rotate(w.rot, 0, 1);
      walls.push({ mat, center: new THREE.Vector3(o.x, H / 2, o.z), out: new THREE.Vector3(-into.x, 0, -into.z), hidden: false });
    });
  }

  /* Walls between the camera and the room become invisible but keep
     casting shadows, so the room reads like a doll's house. */
  function setHidden(rec, hide) {
    if (rec.hidden === hide) return;
    rec.hidden = hide;
    rec.mat.colorWrite = !hide;
    rec.mat.depthWrite = !hide;
  }
  function updateCutaway() {
    if (!prep) return;
    const cp = camera.position;
    walls.forEach((w) => setHidden(w, autoCut && cp.clone().sub(w.center).dot(w.out) > 0));
    if (ceiling) setHidden(ceiling, autoCut && cp.y > prep.room.height);
  }

  View3D.build = function (p, opts) {
    opts = opts || {};
    prep = p;
    if (root) {
      scene.remove(root);
      disposeTree(root);
    }
    root = new THREE.Group();
    scene.add(root);
    selBox = null;
    buildEnvironment(p.room);
    buildShell(p);

    p.openings.forEach((op) => {
      const fr = Core.openingFrame(p.room, op);
      const g = Catalog.get(op.type).model(op, M, makeCtx(p, fr, op.id));
      g.position.set(fr.x, 0, fr.z);
      g.rotation.y = -rad(fr.rot);
      root.add(tag(g, op.id));
    });
    p.objects
      .filter((o) => !o.attachedTo)
      .forEach((o) => {
        const g = Catalog.get(o.type).model(o, M, makeCtx(p, null, o.id));
        g.position.set(o.position.x, o._elev, o.position.z);
        g.rotation.y = -rad(o.rotation || 0);
        root.add(tag(g, o.id));
      });

    if (opts.resetCamera) View3D.setCamera('overview');
    View3D.select(opts.selectedId);
  };

  View3D.setCamera = function (name) {
    if (!prep) return;
    const r = prep.room, W = r.width, D = r.depth;
    const P = {
      overview: { pos: [W / 2 + 4.3, 5.4, D + 4.6], tgt: [W / 2, 0.6, D / 2] },
      door: { pos: [1.45, 1.6, D - 0.25], tgt: [2.75, 1.25, 0.2] },
      window: { pos: [W / 2 + 0.6, 1.6, 0.45], tgt: [W / 2 - 0.4, 1.0, D] },
      top: { pos: [W / 2, 9.5, D / 2 + 0.001], tgt: [W / 2, 0, D / 2] },
    }[name] || null;
    if (!P) return;
    camera.position.set(...P.pos);
    controls.target.set(...P.tgt);
    controls.update();
  };

  /** Move an already-built object without rebuilding the scene (used while dragging). */
  View3D.place = function (id, o) {
    if (!root || !o) return;
    const g = root.children.find((c) => c.userData.pickId === id);
    if (!g) return;
    g.position.set(o.position.x, o._elev, o.position.z);
    g.rotation.y = -rad(o.rotation || 0);
  };

  View3D.setAutoCut = function (v) {
    autoCut = !!v;
  };

  View3D.select = function (id) {
    if (selBox) {
      root.remove(selBox);
      selBox.geometry.dispose();
      selBox = null;
    }
    if (!id || !root) return;
    let target = null;
    root.traverse((n) => {
      if (!target && n.userData.pickId === id) target = n;
    });
    if (target) {
      selBox = new THREE.BoxHelper(target, 0x2f7cf6);
      selBox.material.depthTest = false;
      selBox.renderOrder = 10;
      root.add(selBox);
    }
  };

  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(v, camera);
    for (const h of ray.intersectObject(root, true)) {
      const m = h.object;
      if (!m.isMesh || (m.material && m.material.colorWrite === false)) continue;
      let o = m;
      while (o && !o.userData.pickId) o = o.parent;
      onSelect(o ? o.userData.pickId : null);
      return;
    }
    onSelect(null);
  }

  window.View3D = View3D;
})();
