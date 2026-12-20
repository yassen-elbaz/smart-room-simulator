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
  let root = null, prep = null, walls = [], ceilings = [], selBox = null;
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

  function makeCtx(p, frame, hostId, room) {
    return {
      room: room || p.room,
      frame,
      attach(parent, hostInfo) {
        p.objects
          .filter((o) => o.attachedTo === hostId)
          .forEach((o) => {
            const ctx = Object.assign(makeCtx(p, frame, o.id, room), { host: hostInfo });
            parent.add(tag(Catalog.get(o.type).model(o, M, ctx), o.id));
          });
      },
    };
  }

  /* ---------- outside: ground, trees, sun, sky light ---------- */
  function buildEnvironment(p) {
    const B = p.bounds, cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), M.mat('#9dbb7d', { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.1, cz);
    ground.receiveShadow = true;
    root.add(ground);
    // paved forecourt along the south (street) side
    const pave = M.box(root, B.maxX - B.minX + 3, 0.04, 3.2, M.mat('#b9b3aa', { roughness: 0.9 }), cx, -0.08, B.maxZ + 1.6);
    pave.castShadow = false;

    const trunk = M.mat('#6b4f35', { roughness: 0.9 });
    const leaves = ['#4f8a3c', '#5f9e45', '#3f7a33', '#6aa84f'];
    const trees = [];
    // a row of trees behind the building (north), seen through the window
    const n = Math.max(8, Math.round((B.maxX - B.minX + 4) / 1.35));
    for (let i = 0; i < n; i++) trees.push([B.minX - 2.0 + i * 1.35, B.minZ - 4.0 - (i % 3) * 1.2, 0.75 + (i % 2) * 0.25]);
    trees.push([B.minX - 4, cz - 1.5, 0.8], [B.minX - 4.5, cz + 1.5, 0.9]);
    const W = B.maxX - B.minX, D = B.maxZ - B.minZ, half = Math.max(W, D) / 2 + 3;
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
    sun.position.set(cx - 2, 6, cz - 7);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 0.5; sc.far = 40;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    root.add(sun, sun.target);
  }

  /* ---------- floor, ceiling, walls with openings cut out ---------- */
  function buildFloor(room) {
    const { width: W, depth: D } = room, ox = room.origin.x, oz = room.origin.z;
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
      new THREE.MeshPhysicalMaterial({ map: tex, roughness: fl.roughness != null ? fl.roughness : 0.32, clearcoat: fl.gloss != null ? fl.gloss : 0.35, clearcoatRoughness: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(ox + W / 2, 0.002, oz + D / 2);
    floor.receiveShadow = true;
    root.add(floor);
  }

  /* Walls: inside face in the room's colour, outside face in the facade colour
     (or the neighbouring room's colour for a shared wall), top in a dark
     "section cut" tone like a drawing. */
  function buildShell(p) {
    const B = p.bounds;
    M.box(root, B.maxX - B.minX, 0.1, B.maxZ - B.minZ, M.mat('#8f8a83'), (B.minX + B.maxX) / 2, -0.05, (B.minZ + B.maxZ) / 2);
    walls = [];
    ceilings = [];
    p.rooms.forEach((room) => {
      const { width: W, depth: D, height: H, wallThickness: t } = room, ox = room.origin.x, oz = room.origin.z;
      buildFloor(room);
      const cmat = M.mat(room.ceilingColor || '#f4f1ec', { roughness: 0.9 });
      M.box(root, W + 2 * t, 0.06, D + 2 * t, cmat, ox + W / 2, H + 0.03, oz + D / 2);
      ceilings.push({ mats: [cmat], height: H, hidden: false });

      Core.WALLS.forEach((name) => {
        const w = Core.wall(room, name);
        const inMat = M.mat(room.wallColor || '#dccfbe', { roughness: 0.92 });
        const nb = room._faces[name];
        const outMat = M.mat(nb ? nb.wallColor || '#dccfbe' : room.exteriorColor || room.wallColor || '#dccfbe', { roughness: 0.92 });
        const cutMat = M.mat('#7d756b', { roughness: 0.95 });
        // box faces: +x, -x, +y (top), -y, +z (room side), -z (outside)
        const mats = [inMat, inMat, cutMat, inMat, inMat, outMat];
        const g = new THREE.Group();
        const o = w.at(w.length / 2);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = -rad(w.rot);
        Core.wallPieces(room, name, p.openings).forEach((pc) => {
          const len = pc.a1 - pc.a0, hh = pc.y1 - pc.y0;
          if (len <= 0.001 || hh <= 0.001) return;
          M.box(g, len, hh, t, mats, w.sign * ((pc.a0 + pc.a1) / 2 - w.length / 2), pc.y0 + hh / 2, -t / 2);
        });
        root.add(g);
        const into = Core.rotate(w.rot, 0, 1);
        walls.push({ mats: [inMat, outMat, cutMat], center: new THREE.Vector3(o.x, H / 2, o.z), out: new THREE.Vector3(-into.x, 0, -into.z), hidden: false });
      });
    });
  }

  /* Walls between the camera and the building become invisible but keep
     casting shadows, so it reads like a doll's house. When the camera is
     inside a room, every wall stays visible. */
  function setHidden(rec, hide) {
    if (rec.hidden === hide) return;
    rec.hidden = hide;
    rec.mats.forEach((m) => {
      m.colorWrite = !hide;
      m.depthWrite = !hide;
    });
  }
  function updateCutaway() {
    if (!prep) return;
    const cp = camera.position;
    const inside = prep.rooms.some((r) => cp.y < r.height && Core.inRoom(r, cp.x, cp.z, 0));
    walls.forEach((w) => setHidden(w, autoCut && !inside && cp.clone().sub(w.center).dot(w.out) > 0));
    ceilings.forEach((c) => setHidden(c, autoCut && cp.y > c.height));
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
    buildEnvironment(p);
    buildShell(p);

    p.openings.forEach((op) => {
      const fr = Core.openingFrame(op._room, op);
      const g = Catalog.get(op.type).model(op, M, makeCtx(p, fr, op.id, op._room));
      g.position.set(fr.x, 0, fr.z);
      g.rotation.y = -rad(fr.rot);
      root.add(tag(g, op.id));
    });
    p.objects
      .filter((o) => !o.attachedTo)
      .forEach((o) => {
        const room = Core.roomAt(p, o.position.x, o.position.z) || p.room;
        const g = Catalog.get(o.type).model(o, M, makeCtx(p, null, o.id, room));
        g.position.set(o.position.x, o._elev, o.position.z);
        g.rotation.y = -rad(o.rotation || 0);
        root.add(tag(g, o.id));
      });

    if (opts.resetCamera) View3D.setCamera('overview');
    View3D.select(opts.selectedId);
  };

  View3D.setCamera = function (name) {
    if (!prep) return;
    // "door" and "window" views are in the first room; "room:<id>" looks round any room
    const r = prep.room, W = r.width, D = r.depth, ox = r.origin.x, oz = r.origin.z;
    const B = prep.bounds, bw = B.maxX - B.minX, bd = B.maxZ - B.minZ;
    const cx = (B.minX + B.maxX) / 2, cz = (B.minZ + B.maxZ) / 2, k = Math.max(bw / 5.3, bd / 4.3, 1);
    let P = {
      overview: { pos: [cx + 4.3 * k, 5.4 * k, cz + 4.6 * k], tgt: [cx, 0.6, cz] },
      door: { pos: [ox + 1.45, 1.6, oz + D - 0.25], tgt: [ox + 2.75, 1.25, oz + 0.2] },
      window: { pos: [ox + W / 2 + 0.6, 1.6, oz + 0.45], tgt: [ox + W / 2 - 0.4, 1.0, oz + D] },
      top: { pos: [cx, 9.5 * k, cz + 0.001], tgt: [cx, 0, cz] },
    }[name] || null;
    if (!P && name.startsWith('room:')) {
      // from outside the room's east side, above it; the walls in between are cut away
      const rr = prep.rooms.find((x) => 'room:' + x.id === name);
      if (rr) {
        const rx = rr.origin.x, rz = rr.origin.z;
        // far enough back that the room's length fits the view's width
        const hf = 2 * Math.atan(Math.tan(rad(camera.fov / 2)) * camera.aspect);
        const dist = Math.max(6, (rr.depth * 1.05) / (2 * Math.tan(hf / 2)));
        const dir = new THREE.Vector3(1, 0.62, 0.12).normalize().multiplyScalar(dist);
        const t = [rx + rr.width / 2, 0.45, rz + rr.depth / 2];
        P = { pos: [t[0] + dir.x, t[1] + dir.y, t[2] + dir.z], tgt: t };
      }
    }
    if (!P) return;
    View3D.setView(P.pos, P.tgt);
  };

  /** Put the camera at pos [x, y, z] looking at tgt [x, y, z] (metres). */
  View3D.setView = function (pos, tgt) {
    camera.position.set(...pos);
    controls.target.set(...tgt);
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
      const mat0 = Array.isArray(m.material) ? m.material[0] : m.material;
      if (!m.isMesh || (mat0 && mat0.colorWrite === false)) continue;
      let o = m;
      while (o && !o.userData.pickId) o = o.parent;
      onSelect(o ? o.userData.pickId : null);
      return;
    }
    onSelect(null);
  }

  window.View3D = View3D;
})();
