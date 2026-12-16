
// Scene units: 1 unit = 100 game units. Physics stays in game units (game_core.js).
const S = 1 / 100;
const RAMP_RISE = 0.25;        // ramp height at the gap side
const GAP_FLY_HEIGHT = 0.3;    // ball height while clearing the gap
const AIM_RADIUS = 160;        // px around the ball that starts an aim swipe
const RING_SEGMENTS = 16;
const CAM_DIST = 4.5, PHI_MIN = 0.35, PHI_MAX = 1.3;

const toX = gx => (gx - W / 2) * S;
const toZ = gy => (gy - H / 2) * S;
const inRect = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const rampT = (ramp, gy) => clamp((gy - ramp.y) / ramp.h, 0, 1);

let yaw = 0;      // camera orbit around the ball (radians)
let phi = 0.7;    // camera pitch above the ground (radians)

/* ---------- renderer and scene ---------- */

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
const courseEl = $('course');
courseEl.insertBefore(renderer.domElement, courseEl.firstChild);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8ec5f2');
scene.fog = new THREE.Fog('#e2b98a', 12, 30);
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

// Surrounding sand and scenery
const sand = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: 0xe2b98a, roughness: 1 })
);
sand.rotation.x = -Math.PI / 2;
sand.position.y = -0.02;
scene.add(sand);

addBox(2.6, 2.4, 2.2, 0xc4612f, -4.5, 1.2, -9);
addBox(2.2, 3.6, 2.0, 0xd46f3a, -1.5, 1.8, -11);
addBox(2.4, 2.0, 2.8, 0xb5532a, 3.8, 1.0, -8.5);
addBox(2.0, 2.8, 2.4, 0xa84c26, 7.5, 1.4, -6);
[[-4.6, -2], [4.6, -3.2]].forEach(([x, z]) => {
  const c = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.14, 1, 10),
    new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.9 })
  );
  c.position.set(x, 0.5, z);
  scene.add(c);
});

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

/* ---------- ball, ring and aim arrow ---------- */

const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_R * S, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.35 })
);
scene.add(ballMesh);

const shadowMesh = new THREE.Mesh(
  new THREE.CircleGeometry(0.16, 20),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
);
shadowMesh.rotation.x = -Math.PI / 2;
scene.add(shadowMesh);

const ringGroup = new THREE.Group();
scene.add(ringGroup);
const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (let k = 0; k < RING_SEGMENTS; k++) {
  const a = k / RING_SEGMENTS * Math.PI * 2;
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.01, 0.2), dashMat);
  dash.position.set(Math.cos(a) * RING_R * S, 0, Math.sin(a) * RING_R * S);
  dash.rotation.y = -a;
  ringGroup.add(dash);
}

const arrowMesh = new THREE.Mesh(
  new THREE.BoxGeometry(0.06, 0.02, 1),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
);
arrowMesh.visible = false;
scene.add(arrowMesh);

/* ---------- course geometry for the current hole ---------- */

const holeGroup = new THREE.Group();
scene.add(holeGroup);
let builtKey = '';

function rectPlane(rect, y, color, opacity) {
  const geo = new THREE.PlaneGeometry(rect.w * S, rect.h * S);
  geo.rotateX(-Math.PI / 2);
  geo.translate(toX(rect.x + rect.w / 2), y, toZ(rect.y + rect.h / 2));
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.9, transparent: opacity < 1, opacity, depthWrite: opacity === 1
  });
  return new THREE.Mesh(geo, mat);
}

// The ramp is a plane whose height falls from RAMP_RISE at the gap side to zero at the tee side.
function buildRamp(ramp) {
  const geo = new THREE.PlaneGeometry(ramp.w * S, ramp.h * S, 1, 10);
  geo.rotateX(-Math.PI / 2);
  geo.translate(toX(ramp.x + ramp.w / 2), 0, toZ(ramp.y + ramp.h / 2));
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const gy = pos.getZ(i) / S + H / 2;
    pos.setY(i, RAMP_RISE * (1 - rampT(ramp, gy)));
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xa4c852, roughness: 0.9 }));
}

function buildHole() {
  builtKey = G.roundId + '_' + G.holeIndex;
  while (holeGroup.children.length) holeGroup.remove(holeGroup.children[0]);
  const hole = G.hole;

  if (hole.ramp) holeGroup.add(buildRamp(hole.ramp));
  if (hole.gap) holeGroup.add(rectPlane(hole.gap, 0.004, 0x2a1a10, 1));
  if (hole.landing) holeGroup.add(rectPlane(hole.landing, 0.006, 0xbeeb6e, 0.5));

  hole.walls.forEach(r =>
    addBox(r.w * S, 0.35, r.h * S, 0xd46f3a, toX(r.x + r.w / 2), 0.175, toZ(r.y + r.h / 2), holeGroup));

  hole.bumpers.forEach(b => {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(b.r * S, 0),
      new THREE.MeshStandardMaterial({ color: 0xb84f27, flatShading: true, roughness: 0.8 })
    );
    m.scale.y = 0.7;
    m.position.set(toX(b.x), b.r * S * 0.7, toZ(b.y));
    holeGroup.add(m);
  });

  const cupGeo = new THREE.CircleGeometry(CUP_R * S, 24);
  cupGeo.rotateX(-Math.PI / 2);
  const cup = new THREE.Mesh(cupGeo, new THREE.MeshBasicMaterial({ color: 0x1a2308 }));
  cup.position.set(toX(hole.cup.x), 0.008, toZ(hole.cup.y));
  holeGroup.add(cup);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2f2f2 })
  );
  pole.position.set(toX(hole.cup.x), 0.45, toZ(hole.cup.y));
  holeGroup.add(pole);

  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xff4b3e, side: THREE.DoubleSide })
  );
  flag.position.set(toX(hole.cup.x) + 0.2, 0.8, toZ(hole.cup.y));
  holeGroup.add(flag);
}

/* ---------- height and positions ---------- */

function surfaceHeight(gx, gy) {
  const hole = G.hole;
  if (hole.gap && inRect(hole.gap, gx, gy)) return GAP_FLY_HEIGHT;
  if (hole.ramp && inRect(hole.ramp, gx, gy)) return RAMP_RISE * (1 - rampT(hole.ramp, gy));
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

function nudgePitch(dir) {
  phi = clamp(phi + dir * 0.1, PHI_MIN, PHI_MAX);
  flash(phi > 0.9 ? 'Camera high' : phi < 0.5 ? 'Camera low' : 'Camera mid');
}
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowUp') nudgePitch(1);
  if (e.key === 'ArrowDown') nudgePitch(-1);
});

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

  arrowMesh.visible = dragging && G.state === 'aim';
  if (arrowMesh.visible) {
    const sx = dragStart.x - dragNow.x, sy = dragStart.y - dragNow.y;
    const power = Math.min(Math.hypot(sx, sy) / MAX_DRAG, 1);
    const d = screenToGround(sx, sy);
    const dl = Math.hypot(d.x, d.z) || 1;
    const ux = d.x / dl, uz = d.z / dl;
    const L = Math.max(power * 1.1, 0.001);
    arrowMesh.position.set(p.x + ux * L / 2, by + 0.03, p.z + uz * L / 2);
    arrowMesh.rotation.y = Math.atan2(ux, uz);
    arrowMesh.scale.z = L;
  }
}

function frame() {
  if (G.state === 'moving' && !G.paused) stepBall();
  if (builtKey !== G.roundId + '_' + G.holeIndex) buildHole();
  syncScene();
  updateCamera();
  if (courseEl.classList.contains('active')) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
