// Scene units: 1 unit = 100 game units. Physics stays in game units (game_core.js).
const S = 1 / 100;
const GAP_FLY_HEIGHT = 0.3;    // ball height while clearing a gap
const AIM_RADIUS = 160;        // px around the ball that starts an aim swipe
const RING_SEGMENTS = 16;
const CAM_DIST = 10, PHI_MIN = 0.35, PHI_MAX = 1.3;

const toX = gx => (gx - W / 2) * S;
const toZ = gy => (gy - H / 2) * S;
const inBox = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const rnd = (a, b) => a + Math.random() * (b - a);

let yaw = 0;      // camera orbit around the ball (radians)
let phi = 0.7;    // camera pitch above the ground (radians)

/* ---------- renderer and scene ---------- */

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
const courseEl = $('course');
courseEl.insertBefore(renderer.domElement, courseEl.firstChild);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 600);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8ec5f2');
scene.fog = new THREE.Fog('#f0d3a4', 60, 220);
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x7a5a34, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.0);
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
  tg.fillStyle = (r + c) % 2 ? '#748a22' : '#8da32b';
  tg.fillRect(c * 64, r * 64, 64, 64);
}
const turfTex = new THREE.CanvasTexture(tileCanvas);
turfTex.wrapS = turfTex.wrapT = THREE.RepeatWrapping;
const COURSE_W = (W - 2 * MARGIN) * S, COURSE_D = (H - 2 * MARGIN) * S;
turfTex.repeat.set(COURSE_W / 1.2, COURSE_D / 1.2);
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

function makeCactus(x, z) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.9, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3, 10), mat);
  trunk.position.y = 1.5;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.2, 8), mat);
  arm.position.set(0.5, 1.8, 0);
  arm.rotation.z = Math.PI / 2;
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 8), mat);
  stub.position.set(1.0, 2.4, 0);
  g.add(trunk, arm, stub);
  g.position.set(x, 0, z);
  g.rotation.y = rnd(0, Math.PI);
  scene.add(g);
}

function buildScenery() {
  // sun
  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff1b8 }));
  sunMesh.position.set(-120, 110, -260);
  scene.add(sunMesh);

  // mountain ring beyond the rim
  const mtnColors = [0x9a5a3a, 0xb06a44, 0x7e4a33];
  for (let i = 0; i < 26; i++) {
    const r = rnd(18, 42), h = rnd(30, 70);
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 6),
      new THREE.MeshStandardMaterial({ color: mtnColors[i % 3], flatShading: true, roughness: 0.9 })
    );
    const a = i / 26 * Math.PI * 2 + rnd(-0.1, 0.1);
    const d = rnd(110, 200);
    m.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d * 1.3);
    scene.add(m);
  }

  // mesas and cliffs just outside the rim
  for (let i = 0; i < 10; i++) {
    const x = rnd(-90, 90), z = rnd(-120, 120);
    if (Math.abs(x) < COURSE_W / 2 + 6 && Math.abs(z) < COURSE_D / 2 + 6) continue;
    addBox(rnd(6, 12), rnd(2, 6), rnd(6, 12), pick([0xc4612f, 0xd46f3a, 0xb5532a]), x, 0, z);
  }

  // cacti scattered outside the rim
  for (let i = 0; i < 40; i++) {
    const x = rnd(-80, 80), z = rnd(-110, 100);
    if (Math.abs(x) < COURSE_W / 2 + 3 && Math.abs(z) < COURSE_D / 2 + 3) continue;
    makeCactus(x, z);
  }

  // clouds drifting across the sky
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(
        new THREE.SphereGeometry(rnd(2, 4), 12, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 })
      );
      s.position.set(k * 2.2 - 3, rnd(-0.5, 0.5), rnd(-1, 1));
      c.add(s);
    }
    c.position.set(rnd(-200, 200), rnd(40, 60), rnd(-260, 60));
    c.userData.speed = rnd(0.02, 0.06);
    scene.add(c);
    animated.clouds.push(c);
  }

  // birds circling high above the course
  for (let i = 0; i < 8; i++) {
    const b = new THREE.Group();
    const wl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.4), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    const wr = wl.clone();
    wl.position.x = -0.6;
    wr.position.x = 0.6;
    b.add(wl, wr);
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
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: r.slide ? 0xc9a060 : 0xa4c852, roughness: 0.9
  }));
}

function buildTrain(m) {
  const g = new THREE.Group();
  const L = m.w * S, D = m.h * S;
  const cols = [0xc0392b, 0xf1c40f, 0x2c3e50, 0xecf0f1];
  for (let i = 0; i < 4; i++) {
    const car = new THREE.Mesh(
      new THREE.BoxGeometry(L / 4 * 0.92, 0.6, D),
      new THREE.MeshStandardMaterial({ color: cols[i], flatShading: true })
    );
    car.position.set(-L / 2 + (i + 0.5) * L / 4, 0.3, 0);
    g.add(car);
  }
  return g;
}

function buildBoat() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.3, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x8b4a2b, flatShading: true })
  );
  hull.position.y = 0.15;
  const sail = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 1.2, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true })
  );
  sail.position.set(0, 0.9, 0);
  g.add(hull, sail);
  return g;
}

function buildHole() {
  builtKey = G.roundId + '_' + G.holeIndex;
  while (holeGroup.children.length) holeGroup.remove(holeGroup.children[0]);
  movingObjs = [];
  const hole = G.hole;

  hole.ramps.forEach(r => holeGroup.add(buildRamp(r)));
  hole.gaps.forEach(g => holeGroup.add(rectPlane(g, 0.004, g.kind === 'stream' ? 0x3a9ad9 : 0x2a1a10, 1)));
  if (hole.landing) holeGroup.add(rectPlane(hole.landing, 0.006, 0xbeeb6e, 0.5));

  hole.walls.forEach(r => {
    const hgt = r.tall ? 1.4 : 0.35;
    addBox(r.w * S, hgt, r.h * S, r.tall ? 0x9c6a48 : 0xd46f3a,
      toX(r.x + r.w / 2), hgt / 2, toZ(r.y + r.h / 2), holeGroup);
  });

  hole.bumpers.forEach(b => {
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

  const cupGeo = new THREE.CircleGeometry(CUP_R * S, 24);
  cupGeo.rotateX(-Math.PI / 2);
  const cup = new THREE.Mesh(cupGeo, new THREE.MeshBasicMaterial({ color: 0x1a2308 }));
  cup.position.set(toX(hole.cup.x), 0.008, toZ(hole.cup.y));
  holeGroup.add(cup);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2f2f2 })
  );
  pole.position.set(toX(hole.cup.x), 1.2, toZ(hole.cup.y));
  holeGroup.add(pole);

  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.6),
    new THREE.MeshStandardMaterial({ color: 0xff4b3e, side: THREE.DoubleSide })
  );
  flag.position.set(toX(hole.cup.x) + 0.5, 2.2, toZ(hole.cup.y));
  holeGroup.add(flag);
}

/* ---------- height and positions ---------- */

function surfaceHeight(gx, gy) {
  const hole = G.hole;
  if (hole.gaps.some(g => inBox(g, gx, gy))) return GAP_FLY_HEIGHT;
  const ramp = hole.ramps.find(r => inBox(r, gx, gy));
  if (ramp) return rampHeight(ramp, gy);
  return 0;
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
  shadowMesh.position.set(p.x, by + 0.01, p.z);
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
  else if (G.state === 'aim' && !G.paused && !G.ball.sunk) collideMovers();
  if (builtKey !== G.roundId + '_' + G.holeIndex) buildHole();
  syncScene();
  animateScenery();
  updateCamera();
  if (courseEl.classList.contains('active')) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
