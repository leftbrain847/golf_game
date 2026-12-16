// Scene units: 1 unit = 100 game units. Physics stays in game units (game_core.js).
const S = 1 / 100;
const GAP_FLY_HEIGHT = 0.3;    // ball height while clearing a gap
const AIM_RADIUS = 160;        // px around the ball that starts an aim swipe
const RING_SEGMENTS = 16;
const CAM_DIST = 10, PHI_MIN = 0.04, PHI_MAX = 1.3;

const toX = gx => (gx - W / 2) * S;
const toZ = gy => (gy - H / 2) * S;
const inBox = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const rnd = (a, b) => a + Math.random() * (b - a);

let yaw = 0;      // camera orbit around the ball (radians)
let phi = 0.17;   // camera pitch above the ground (radians); low so the horizon sits near the upper third

/* ---------- renderer and scene ---------- */

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
const courseEl = $('course');
courseEl.insertBefore(renderer.domElement, courseEl.firstChild);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 600);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#b6dcf7');
scene.fog = new THREE.Fog('#f0d3a4', 60, 220);
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x7a5a34, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 0.55);
sun.position.set(3, 8, 4);
scene.add(sun);

function addBox(w, h, d, color, x, y, z, parent = scene) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true })
  );
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

const sand = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600),
  new THREE.MeshStandardMaterial({ color: 0xe2b98a, roughness: 1 })
);
sand.rotation.x = -Math.PI / 2;
sand.position.y = -0.02;
scene.add(sand);

// Checkered turf: one 2x2 texture tile covers 1.2 scene units
const tileCanvas = document.createElement('canvas');
tileCanvas.width = tileCanvas.height = 128;
const tg = tileCanvas.getContext('2d');
for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
  tg.fillStyle = (r + c) % 2 ? '#6f9a3c' : '#77a444';
  tg.fillRect(c * 64, r * 64, 64, 64);
}
const turfTex = new THREE.CanvasTexture(tileCanvas);
turfTex.wrapS = turfTex.wrapT = THREE.RepeatWrapping;
const COURSE_W = (W - 2 * MARGIN) * S, COURSE_D = (H - 2 * MARGIN) * S;
turfTex.repeat.set(COURSE_W / 3, COURSE_D / 3);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(COURSE_W, COURSE_D),
  new THREE.MeshStandardMaterial({ map: turfTex, roughness: 0.9 })
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// Brown rim around the course
const RIM_T = 0.3, RIM_H = 0.25;
const rimMat = new THREE.MeshStandardMaterial({ color: 0x6b3d24, roughness: 0.8 });
[
  [0, -COURSE_D / 2 - RIM_T / 2, COURSE_W + 2 * RIM_T, RIM_T],
  [0, COURSE_D / 2 + RIM_T / 2, COURSE_W + 2 * RIM_T, RIM_T],
  [-COURSE_W / 2 - RIM_T / 2, 0, RIM_T, COURSE_D],
  [COURSE_W / 2 + RIM_T / 2, 0, RIM_T, COURSE_D]
].forEach(([x, z, w, d]) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, RIM_H, d), rimMat);
  m.position.set(x, RIM_H / 2, z);
  scene.add(m);
});

/* ---------- scenery (procedural, original shapes; outside the course rim) ---------- */

const animated = { clouds: [], birds: [] };

function makeCactus(x, z, parent = scene) {
  const g = new THREE.Group();
  const mat = rockMat(0x4f8a3a);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3, 10), mat);
  trunk.position.y = 1.5;
  g.add(trunk);
  const arms = Math.floor(rnd(0, 3));
  for (let k = 0; k < arms; k++) {
    const side = k % 2 ? 1 : -1;
    const h = rnd(0.9, 1.5), y = rnd(1.0, 1.8);
    const horiz = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.7, 8), mat);
    horiz.rotation.z = Math.PI / 2;
    horiz.position.set(side * 0.45, y, 0);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, h, 8), mat);
    up.position.set(side * 0.8, y + h / 2, 0);
    g.add(horiz, up);
  }
  const s = rnd(0.8, 1.3);
  g.scale.set(s, s, s);
  g.position.set(x, 0, z);
  g.rotation.y = rnd(0, Math.PI);
  parent.add(g);
}

// A round-canopy tree: trunk plus a faceted canopy. s scales it; x, z place it.
function makeTree(s, x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.25 * s, 2.4 * s, 8), rockMat(0x6b4a2b));
  trunk.position.y = 1.2 * s;
  const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 * s, 0), rockMat(pick([0x3f7d3a, 0x4e8a3f, 0x2f6b33])));
  canopy.position.y = 2.8 * s;
  canopy.scale.y = 0.85;
  g.add(trunk, canopy);
  g.position.set(x, 0, z);
  g.rotation.y = rnd(0, Math.PI * 2);
  return g;
}

function rockMat(c) {
  return new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true });
}

function place(geo, mat, x, y, z, parent = scene) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

const insideCourse = (x, z, pad = 0) => Math.abs(x) < COURSE_W / 2 + pad && Math.abs(z) < COURSE_D / 2 + pad;

function buildScenery() {
  // sun with halo
  const sunPos = new THREE.Vector3(-120, 110, -260);
  const sunCore = place(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), sunPos.x, sunPos.y, sunPos.z);
  sunCore.material.fog = false;
  const halo = place(new THREE.SphereGeometry(18, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.22, depthWrite: false }), sunPos.x, sunPos.y, sunPos.z);
  halo.material.fog = false;

  // mountain ring with snow caps and foothills
  const mtnColors = [0x9a5a3a, 0xb06a44, 0x7e4a33, 0xa76a4f];
  for (let i = 0; i < 34; i++) {
    const r = rnd(20, 46), h = rnd(35, 85);
    const a = i / 34 * Math.PI * 2 + rnd(-0.08, 0.08), d = rnd(120, 210);
    const x = Math.cos(a) * d, z = Math.sin(a) * d * 1.3;
    place(new THREE.ConeGeometry(r, h, 7), rockMat(pick(mtnColors)), x, h / 2, z);
    if (h > 55) place(new THREE.ConeGeometry(r * 0.35, h * 0.22, 7), rockMat(0xf4f1ea), x, h * 0.89, z);
    place(new THREE.ConeGeometry(r * 1.7, h * 0.35, 6), rockMat(0xc08050), x * 1.03, h * 0.175, z * 1.03);
  }

  // mesas with layered strata
  for (let i = 0; i < 14; i++) {
    const x = rnd(-100, 100), z = rnd(-130, 120);
    if (insideCourse(x, z, 8)) continue;
    const w = rnd(6, 14), d = rnd(6, 14);
    const layers = Math.floor(rnd(2, 5));
    let y = 0;
    for (let k = 0; k < layers; k++) {
      const hh = rnd(1, 2.2), sh = 1 - 0.07 * k;
      addBox(w * sh, hh, d * sh, [0xc4612f, 0xe0a070, 0xb5532a, 0xd98a4d][k % 4], x, y + hh / 2, z);
      y += hh;
    }
  }

  // boulders and bushes outside the rim
  for (let i = 0; i < 50; i++) {
    const x = rnd(-90, 90), z = rnd(-120, 110);
    if (insideCourse(x, z, 4)) continue;
    const r = rnd(0.4, 1.8);
    const b = place(new THREE.DodecahedronGeometry(r, 0), rockMat(pick([0x8a6a52, 0x9c7a60, 0x7a5a45])), x, r * 0.5, z);
    b.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd(-90, 90), z = rnd(-120, 110);
    if (insideCourse(x, z, 4)) continue;
    place(new THREE.DodecahedronGeometry(rnd(0.3, 0.6), 0), rockMat(pick([0x6f8a3a, 0x859a48, 0x5e7a33])), x, 0.25, z);
  }

  // rolling hills and trees outside the rim
  for (let i = 0; i < 40; i++) {
    const x = rnd(-150, 150), z = rnd(-200, 160);
    if (insideCourse(x, z, 30)) continue;
    const r = rnd(12, 30), hgt = rnd(3, 8);
    const hill = place(new THREE.SphereGeometry(r, 14, 10), rockMat(pick([0xb9854f, 0xa97345, 0xc9a06a])), x, 0, z);
    hill.scale.y = hgt / r;
  }
  for (let i = 0; i < 120; i++) {
    const x = rnd(-170, 170), z = rnd(-220, 170);
    if (insideCourse(x, z, 6)) continue;
    scene.add(makeTree(rnd(0.8, 1.5), x, z));
  }

  // cacti with arms
  for (let i = 0; i < 70; i++) {
    const x = rnd(-80, 80), z = rnd(-110, 100);
    if (insideCourse(x, z, 3)) continue;
    makeCactus(x, z);
  }

  // clouds: clusters of puffs drifting across the sky
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(rnd(2, 4.5), 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 })
      );
      s.position.set(k * 2.0 - 5, rnd(-0.5, 0.8), rnd(-1.5, 1.5));
      c.add(s);
    }
    c.position.set(rnd(-200, 200), rnd(40, 60), rnd(-260, 60));
    c.userData.speed = rnd(0.02, 0.06);
    scene.add(c);
    animated.clouds.push(c);
  }

  // birds: small bodies with flapping wings
  for (let i = 0; i < 16; i++) {
    const b = new THREE.Group();
    addBox(0.3, 0.15, 0.9, 0x222222, 0, 0, 0, b);
    const wl = addBox(1.3, 0.05, 0.45, 0x222222, -0.65, 0, 0.1, b);
    const wr = addBox(1.3, 0.05, 0.45, 0x222222, 0.65, 0, 0.1, b);
    b.userData = {
      cx: rnd(-120, 120), cz: rnd(-200, -80), R: rnd(40, 80), y: rnd(25, 40),
      sp: rnd(0.04, 0.08), ph: rnd(0, Math.PI * 2), wl, wr
    };
    scene.add(b);
    animated.birds.push(b);
  }
}
buildScenery();

/* ---------- ball, ring and aim arrow ---------- */

const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R * S, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.35 })
);
scene.add(ballMesh);

const shadowMesh = new THREE.Mesh(
  new THREE.CircleGeometry(BALL_R * S * 1.3, 20),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
);
shadowMesh.rotation.x = -Math.PI / 2;
scene.add(shadowMesh);

const ringGroup = new THREE.Group();
scene.add(ringGroup);
const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (let k = 0; k < RING_SEGMENTS; k++) {
  const a = k / RING_SEGMENTS * Math.PI * 2;
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.45), dashMat);
  dash.position.set(Math.cos(a) * RING_R * S, 0, Math.sin(a) * RING_R * S);
  dash.rotation.y = -a;
  ringGroup.add(dash);
}

const arrowMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.15, 0.02, 1),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
);
arrowMesh.visible = false;
scene.add(arrowMesh);

/* ---------- course geometry for the current hole ---------- */

const holeGroup = new THREE.Group();
scene.add(holeGroup);
let builtKey = '';
let movingObjs = [];   // {m, o}: trains and boats, moved every frame

function rectPlane(rect, y, color, opacity) {
  const geo = new THREE.PlaneGeometry(rect.w * S, rect.h * S);
  geo.rotateX(-Math.PI / 2);
  geo.translate(toX(rect.x + rect.w / 2), y, toZ(rect.y + rect.h / 2));
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.9, transparent: opacity < 1, opacity, depthWrite: opacity === 1
  });
  return new THREE.Mesh(geo, mat);
}

// Ramps get yellow-and-green chevron stripes so they read as slopes, not walls.
const rampStripes = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e8c547';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#6f8a26';
  for (let k = -64; k < 128; k += 32) {
    g.beginPath();
    g.moveTo(k, 0); g.lineTo(k + 32, 0); g.lineTo(k + 64, 64); g.lineTo(k + 32, 64);
    g.closePath();
    g.fill();
  }
  return new THREE.CanvasTexture(c);
})();
rampStripes.wrapS = rampStripes.wrapT = THREE.RepeatWrapping;

// Ramp surface follows rampHeight() from game_core.js: top at the cup side, bottom at the tee side.
function buildRamp(r) {
  const geo = new THREE.PlaneGeometry(r.w * S, r.h * S, 1, 12);
  geo.rotateX(-Math.PI / 2);
  geo.translate(toX(r.x + r.w / 2), 0, toZ(r.y + r.h / 2));
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const gy = pos.getZ(i) / S + H / 2;
    pos.setY(i, rampHeight(r, gy));
  }
  geo.computeVertexNormals();
  const tex = rampStripes.clone();
  tex.repeat.set(r.w * S / 1.2, r.h * S / 1.2);
  tex.needsUpdate = true;
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
}

// Boat hull: a pointed bow, lying flat on the water (bow points along +x).
const hullGeo = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(-0.8, 0.26); sh.lineTo(0.5, 0.26); sh.lineTo(0.9, 0); sh.lineTo(0.5, -0.26); sh.lineTo(-0.8, -0.26); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
})();
const mainSailGeo = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0.04, 0.35); sh.lineTo(0.04, 1.7); sh.lineTo(-0.6, 0.35); sh.closePath();
  return new THREE.ShapeGeometry(sh);
})();
const jibGeo = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0.08, 0.35); sh.lineTo(0.08, 1.2); sh.lineTo(0.7, 0.35); sh.closePath();
  return new THREE.ShapeGeometry(sh);
})();

// Train: four cars with a locomotive at the front, wheels and a chimney.
function buildTrain(m) {
  const g = new THREE.Group();
  const L = m.w * S, D = m.h * S, seg = L / 4;
  const wheelGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10);
  const wheelMat = rockMat(0x2b2b2b);
  const wheels = cx => {
    [-1, 1].forEach(sz => [-1, 1].forEach(sx => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(cx + sx * seg * 0.3, 0.12, sz * D * 0.42);
      g.add(w);
    }));
  };
  const carCols = [0xa33a2b, 0x2f6f8f, 0x7a6a3a];
  for (let i = 0; i < 3; i++) {
    const cx = -L / 2 + (i + 0.5) * seg;
    addBox(seg * 0.92, 0.7, D, carCols[i], cx, 0.5, 0, g);
    addBox(seg * 0.92, 0.1, D * 0.98, 0xe8e0c8, cx, 0.9, 0, g);
    addBox(0.02, 0.45, D * 0.4, 0x2b1e14, cx + seg * 0.47, 0.5, 0, g);
    wheels(cx);
  }
  const cx = -L / 2 + 3.5 * seg;
  addBox(seg * 0.9, 0.55, D * 0.9, 0x1f4e8c, cx, 0.42, 0, g);
  addBox(seg * 0.45, 0.9, D, 0x173b6a, cx - seg * 0.22, 0.7, 0, g);
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(D * 0.22, D * 0.22, seg * 0.7, 12), rockMat(0x2a2a2a));
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(cx + seg * 0.2, 0.85, 0);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.5, 10), rockMat(0x1a1a1a));
  stack.position.set(cx + seg * 0.38, 1.2, 0);
  g.add(boiler, stack);
  addBox(0.05, 0.12, 0.12, 0xffe27a, cx + seg * 0.46, 0.6, 0, g);
  wheels(cx);
  return g;
}

// Sailboat: pointed hull, mast, a main sail and a jib, with a wake behind it.
function buildBoat() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(hullGeo, rockMat(0xb8452a)));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 6), rockMat(0x3b2a1a));
  mast.position.y = 1.0;
  g.add(mast);
  const sailMat = () => new THREE.MeshStandardMaterial({ color: 0xfbfbf4, side: THREE.DoubleSide, flatShading: true });
  const main = new THREE.Mesh(mainSailGeo, sailMat());
  main.position.y = 0.3;
  const jib = new THREE.Mesh(jibGeo, sailMat());
  jib.position.y = 0.3;
  g.add(main, jib);
  place(new THREE.PlaneGeometry(2.2, 0.7), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
    -1.4, 0.02, 0, g).rotation.x = -Math.PI / 2;
  return g;
}

function buildHole() {
  builtKey = G.roundId + '_' + G.holeIndex;
  while (holeGroup.children.length) holeGroup.remove(holeGroup.children[0]);
  movingObjs = [];
  const hole = G.hole;

  hole.ramps.forEach(r => holeGroup.add(buildRamp(r)));
  hole.gaps.forEach(g => {
    const stream = g.kind === 'stream';
    holeGroup.add(rectPlane(g, 0.004, stream ? 0x3a9ad9 : 0x2a1a10, 1));
    // raised lips along both long edges, so the gap reads as a canyon or a stream bank
    const lip = stream ? 0x9c7a55 : 0x7c5238, hgt = stream ? 0.2 : 0.7;
    addBox(g.w * S, hgt, 0.35, lip, toX(g.x + g.w / 2), hgt / 2, toZ(g.y), holeGroup);
    addBox(g.w * S, hgt, 0.35, lip, toX(g.x + g.w / 2), hgt / 2, toZ(g.y + g.h), holeGroup);
  });
  if (hole.landing) holeGroup.add(rectPlane(hole.landing, 0.006, 0xbeeb6e, 0.5));

  hole.walls.forEach(r => {
    const hgt = r.tall ? 1.4 : 0.35;
    addBox(r.w * S, hgt, r.h * S, r.tall ? 0x5b4636 : 0xd46f3a,
      toX(r.x + r.w / 2), hgt / 2, toZ(r.y + r.h / 2), holeGroup);
    if (r.tall) addBox(r.w * S + 0.04, 0.08, r.h * S + 0.04, 0xd9c7a0, toX(r.x + r.w / 2), hgt + 0.04, toZ(r.y + r.h / 2), holeGroup);
  });

  hole.bumpers.forEach(b => {
    if (b.kind === 'tree') { holeGroup.add(makeTree(b.r * S, toX(b.x), toZ(b.y))); return; }
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(b.r * S, 0),
      new THREE.MeshStandardMaterial({ color: 0xb84f27, flatShading: true, roughness: 0.8 })
    );
    m.scale.y = 0.7;
    m.position.set(toX(b.x), b.r * S * 0.7, toZ(b.y));
    holeGroup.add(m);
  });

  hole.movers.forEach(m => {
    const o = m.kind === 'train' ? buildTrain(m) : buildBoat();
    holeGroup.add(o);
    movingObjs.push({ m, o });
  });

  // decorative props scattered over the turf: visual only, kept off gaps, the tee and the cup
  for (let k = 0; k < 150; k++) {
    const gx = rnd(200, W - 200), gy = rnd(200, H - 200);
    if (hole.gaps.some(g => gy > g.y - 150 && gy < g.y + g.h + 150)) continue;
    if (Math.hypot(gx - hole.cup.x, gy - hole.cup.y) < 400 || Math.hypot(gx - hole.tee.x, gy - hole.tee.y) < 400) continue;
    const x = toX(gx), z = toZ(gy), r = Math.random();
    if (r < 0.3) holeGroup.add(makeTree(rnd(0.6, 1.1), x, z));
    else if (r < 0.55) makeCactus(x, z, holeGroup);
    else if (r < 0.8) {
      const rock = place(new THREE.DodecahedronGeometry(rnd(0.3, 0.9), 0), rockMat(pick([0x8a6a52, 0x9c7a60, 0x7a5a45])), x, 0.3, z, holeGroup);
      rock.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    } else place(new THREE.DodecahedronGeometry(rnd(0.3, 0.5), 0), rockMat(pick([0x6f8a3a, 0x859a48, 0x5e7a33])), x, 0.2, z, holeGroup);
  }

  const cupGeo = new THREE.CircleGeometry(CUP_R * S, 24);
  cupGeo.rotateX(-Math.PI / 2);
  const cup = new THREE.Mesh(cupGeo, new THREE.MeshBasicMaterial({ color: 0x1a2308 }));
  cup.position.set(toX(hole.cup.x), 0.008, toZ(hole.cup.y));
  holeGroup.add(cup);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 2.0, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2f2f2 })
  );
  pole.position.set(toX(hole.cup.x), 1.0, toZ(hole.cup.y));
  holeGroup.add(pole);

  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xff4b3e, side: THREE.DoubleSide })
  );
  flag.position.set(toX(hole.cup.x) + 0.45, 1.75, toZ(hole.cup.y));
  holeGroup.add(flag);
}

/* ---------- height and positions ---------- */

function groundHeight(gx, gy) {
  const ramp = G.hole.ramps.find(r => inBox(r, gx, gy));
  return ramp ? rampHeight(ramp, gy) : 0;
}

// Over a gap the ball follows a jump arc while it moves, and drops to the floor when it stops.
function jumpArc(gx, gy) {
  const g = G.hole.gaps.find(q => inBox(q, gx, gy));
  if (!g) return 0;
  const frac = clamp((gy - g.y) / g.h, 0, 1);
  const moving = Math.hypot(G.ball.vx, G.ball.vy) > 1;
  return moving ? 0.3 + 1.4 * Math.sin(Math.PI * frac) : 0;
}

function surfaceHeight(gx, gy) {
  return groundHeight(gx, gy) + jumpArc(gx, gy);
}

function ballWorld() {
  return new THREE.Vector3(
    toX(G.ball.x),
    surfaceHeight(G.ball.x, G.ball.y) + BALL_R * S,
    toZ(G.ball.y)
  );
}

function ballScreen() {
  const v = ballWorld().project(camera);
  return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight };
}

// Screen swipe -> ground direction in game coordinates. A pull-back swipe (start minus end) fires forward.
function screenToGround(sx, sy) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: c * sx + s * sy, z: -s * sx + c * sy };
}

function updateCamera() {
  const t = ballWorld();
  const cp = Math.cos(phi);
  camera.position.set(
    t.x + Math.sin(yaw) * CAM_DIST * cp,
    t.y + Math.sin(phi) * CAM_DIST,
    t.z + Math.cos(yaw) * CAM_DIST * cp
  );
  camera.lookAt(t);
  camera.updateMatrixWorld();
}

/* ---------- input ---------- */

const view = renderer.domElement;
let dragging = false, dragStart = null, dragNow = null;
let camDrag = false, camPrev = null, camStart = null, camMode = null;   // camMode: 'pitch' | 'orbit' | null

view.addEventListener('pointerdown', e => {
  if (G.paused) return;
  const p = { x: e.clientX, y: e.clientY };
  view.setPointerCapture(e.pointerId);
  const bs = ballScreen();
  if (G.state === 'aim' && !G.ball.sunk && Math.hypot(p.x - bs.x, p.y - bs.y) < AIM_RADIUS) {
    dragging = true;
    dragStart = p;
    dragNow = p;
  } else {
    camDrag = true;        // swipes away from the ball move the camera
    camPrev = p;
    camStart = p;
    camMode = null;
  }
});

view.addEventListener('pointermove', e => {
  const p = { x: e.clientX, y: e.clientY };
  if (dragging) dragNow = p;
  if (camDrag) {
    // Decide once per swipe: mostly vertical moves change height, otherwise orbit.
    if (camMode === null && Math.hypot(p.x - camStart.x, p.y - camStart.y) > 12) {
      camMode = Math.abs(p.y - camStart.y) > Math.abs(p.x - camStart.x) ? 'pitch' : 'orbit';
    }
    if (camMode === 'pitch') {
      // swiping up raises the camera, swiping down lowers it
      phi = clamp(phi - (p.y - camPrev.y) * 0.005, PHI_MIN, PHI_MAX);
    } else if (camMode === 'orbit') {
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      const a0 = Math.atan2(camPrev.y - cy, camPrev.x - cx);
      const a1 = Math.atan2(p.y - cy, p.x - cx);
      let d = a1 - a0;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      yaw += d;
    }
    camPrev = p;
  }
});

view.addEventListener('pointerup', () => {
  camDrag = false;
  if (!dragging) return;
  dragging = false;
  const sx = dragStart.x - dragNow.x, sy = dragStart.y - dragNow.y;
  const len = Math.hypot(sx, sy);
  if (len < 8) return;
  const d = screenToGround(sx, sy);
  fireBall(d.x, d.z, Math.min(len / MAX_DRAG, 1));
});

view.addEventListener('pointercancel', () => { dragging = false; camDrag = false; });

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

/* ---------- per-frame sync and loop ---------- */

function syncScene() {
  const p = ballWorld();
  const by = surfaceHeight(G.ball.x, G.ball.y);
  ballMesh.visible = !G.ball.sunk;
  ballMesh.position.copy(p);
  shadowMesh.visible = !G.ball.sunk;
  shadowMesh.position.set(p.x, groundHeight(G.ball.x, G.ball.y) + 0.01, p.z);
  ringGroup.visible = G.state === 'aim' && !G.ball.sunk;
  ringGroup.position.set(p.x, by + 0.02, p.z);

  movingObjs.forEach(({ m, o }) => {
    const x = moverPos(m, G.time);
    if (m.kind === 'train') o.position.set(toX(x + m.w / 2), 0, toZ(m.y));
    else o.position.set(toX(x), 0, toZ(m.y));
  });

  arrowMesh.visible = dragging && G.state === 'aim';
  if (arrowMesh.visible) {
    const sx = dragStart.x - dragNow.x, sy = dragStart.y - dragNow.y;
    const power = Math.min(Math.hypot(sx, sy) / MAX_DRAG, 1);
    const d = screenToGround(sx, sy);
    const dl = Math.hypot(d.x, d.z) || 1;
    const ux = d.x / dl, uz = d.z / dl;
    const L = Math.max(power * 4, 0.001);
    arrowMesh.position.set(p.x + ux * L / 2, by + 0.03, p.z + uz * L / 2);
    arrowMesh.rotation.y = Math.atan2(ux, uz);
    arrowMesh.scale.z = L;
  }
}

// Pull-back ribbon in 3D: segments of flat-shaded blocks that start at the ball's width, pinch in the middle as
// the pull grows, and end in a rounded cap at the thumb. Colour runs green (gentle) to red (full power).
const PULL_SEG = 14;
const pullGroup = new THREE.Group();
pullGroup.visible = false;
scene.add(pullGroup);
const pullMat = new THREE.MeshStandardMaterial({ color: 0x7fd34a, roughness: 0.5, flatShading: true });
const pullSegs = [];
for (let i = 0; i < PULL_SEG; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 1), pullMat);
  pullGroup.add(m);
  pullSegs.push(m);
}
const pullCap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), pullMat);
pullGroup.add(pullCap);

function updateMeter() {
  const show = dragging && G.state === 'aim' && !G.ball.sunk;
  pullGroup.visible = show;
  if (!show) return;
  const sx = dragStart.x - dragNow.x, sy = dragStart.y - dragNow.y;
  const power = Math.min(Math.hypot(sx, sy) / MAX_DRAG, 1);
  const d = screenToGround(sx, sy);
  const dl = Math.hypot(d.x, d.z) || 1;
  const ux = -d.x / dl, uz = -d.z / dl;        // pull side: opposite the shot direction
  const bx = toX(G.ball.x), bz = toZ(G.ball.y);
  const L = Math.max(power * 3, 0.001);
  const Dw = BALL_R * S * 2;                   // ball diameter in scene units
  const y = groundHeight(G.ball.x, G.ball.y) + 0.09;
  const halfW = t => Dw * (1 - 0.7 * power * Math.sin(Math.PI * t)) / 2;
  const theta = Math.atan2(-uz, ux);
  for (let i = 0; i < PULL_SEG; i++) {
    const t0 = i / PULL_SEG, t1 = (i + 1) / PULL_SEG, tm = (t0 + t1) / 2;
    const seg = pullSegs[i];
    seg.position.set(bx + ux * L * tm, y, bz + uz * L * tm);
    seg.rotation.set(0, theta, 0);
    seg.scale.set(L / PULL_SEG * 1.02, 1, halfW(t0) + halfW(t1));
  }
  pullCap.position.set(bx + ux * L, y, bz + uz * L);
  pullCap.scale.setScalar(halfW(1));
  pullMat.color.setHSL((1 - power) * 0.33, 0.7, 0.5);
}

// Bot balls: after you sink a hole, each bot's recorded shots play out on the course in its colour.
const botBalls = [];
function ensureBotBalls() {
  if (botBalls.length === G.bots.length) return;
  botBalls.length = 0;
  G.bots.forEach((b, k) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * S, 20, 14),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(BOT_COLORS[k]), roughness: 0.35 }));
    m.visible = false;
    scene.add(m);
    botBalls.push(m);
  });
}

function botHeight(x, y) {
  const g = G.hole.gaps.find(q => inBox(q, x, y));
  const arc = g ? 0.3 + 1.4 * Math.sin(Math.PI * clamp((y - g.y) / g.h, 0, 1)) : 0;
  return groundHeight(x, y) + arc + BALL_R * S;
}

function updateReplay() {
  ensureBotBalls();
  botBalls.forEach(m => { m.visible = false; });
  if (!G.replay) return;
  if (!G.paused) G.replay.t++;
  G.bots.forEach((b, k) => {
    const path = b.paths[G.holeIndex] || [];
    if (!path.length) return;
    const pt = path[Math.min(Math.floor(G.replay.t), path.length - 1)];   // one recorded frame per rendered frame
    const off = (k - 1.5) * 150;          // bots start side by side with you at the tee
    const x = pt.x + off, y = pt.y;
    const m = botBalls[k];
    m.visible = true;
    m.position.set(toX(x), botHeight(x, y), toZ(y));
  });
}

function animateScenery() {
  animated.clouds.forEach(c => {
    c.position.x += c.userData.speed;
    if (c.position.x > 220) c.position.x = -220;
  });
  animated.birds.forEach(b => {
    const u = b.userData;
    const ang = u.ph + G.time * u.sp;
    b.position.set(u.cx + Math.cos(ang) * u.R, u.y, u.cz + Math.sin(ang) * u.R);
    b.rotation.y = -ang;
    const flap = Math.sin(G.time * 0.3 + u.ph) * 0.6;
    u.wl.rotation.z = flap;
    u.wr.rotation.z = -flap;
  });
}

function frame() {
  if (!G.paused) G.time++;
  if (G.state === 'moving' && !G.paused) stepBall();
  if (builtKey !== G.roundId + '_' + G.holeIndex) buildHole();
  syncScene();
  updateMeter();
  updateReplay();
  animateScenery();
  updateCamera();
  if (courseEl.classList.contains('active')) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
