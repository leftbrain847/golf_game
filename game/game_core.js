// Golf Battle Lite: rules, physics, scoring and HUD. Drawing lives in game_view.js.
const W = 800, H = 1200, MARGIN = 30;
const BALL_R = 14, CUP_R = 22, RING_R = 70;
const MAX_DRAG = 170, MAX_SPEED = 24, FRICTION = 0.984, BOUNCE = 0.72;
const SUBSTEPS = 4, STOP_SPEED = 0.06, REQUIRED_SPEED = 13;
const PARS = [3, 3, 4, 3, 4];
const REWARDS = [75, 50, 30, 20, 10];
const BOT_NAMES = ['Rex', 'Sky', 'Mo', 'Kit'];
const BOT_COLORS = ['#e0703a', '#8a5cd6', '#2fb38a', '#d9466b'];
const ORDINAL_SUFFIX = { 1: 'st', 2: 'nd', 3: 'rd' };

// Course layout as plain data. Hole 1 has a ramp, a pit (gap) and a landing green.
const HOLES = [
  { tee: { x: 400, y: 1000 }, cup: { x: 400, y: 150 },
    walls: [], bumpers: [],
    ramp: { x: 30, y: 640, w: 740, h: 90 },
    gap: { x: 30, y: 560, w: 740, h: 70 },
    landing: { x: 30, y: 330, w: 740, h: 210 } },
  { tee: { x: 160, y: 1080 }, cup: { x: 640, y: 150 },
    walls: [{ x: 200, y: 780, w: 270, h: 26 }, { x: 330, y: 430, w: 260, h: 26 }],
    bumpers: [{ x: 600, y: 560, r: 40 }, { x: 230, y: 300, r: 30 }] },
  { tee: { x: 620, y: 1080 }, cup: { x: 170, y: 160 },
    walls: [{ x: 300, y: 880, w: 28, h: 200 }, { x: 440, y: 560, w: 28, h: 260 }],
    bumpers: [{ x: 200, y: 560, r: 36 }, { x: 560, y: 300, r: 30 }] },
  { tee: { x: 400, y: 1080 }, cup: { x: 400, y: 150 },
    walls: [{ x: 30, y: 540, w: 520, h: 26 }, { x: 600, y: 300, w: 170, h: 26 }],
    bumpers: [{ x: 400, y: 780, r: 30 }] },
  { tee: { x: 160, y: 1080 }, cup: { x: 640, y: 130 },
    walls: [{ x: 300, y: 900, w: 26, h: 180 }, { x: 150, y: 620, w: 420, h: 26 }, { x: 450, y: 360, w: 26, h: 200 }],
    bumpers: [{ x: 620, y: 760, r: 34 }, { x: 260, y: 380, r: 34 }] }
];

const $ = id => document.getElementById(id);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const sum = arr => arr.reduce((a, b) => a + b, 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const store = {
  get(k, d) {
    try { const v = localStorage.getItem('gb_' + k); return v === null ? d : Number(v); }
    catch (e) { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('gb_' + k, String(v)); } catch (e) { /* storage blocked: ignore */ }
  }
};

const G = {
  gems: store.get('gems', 0),
  coins: store.get('coins', 0),
  roundId: 0,
  holeIndex: 0,
  strokes: 0,
  myHoles: [],
  bots: [],
  hole: null,
  ball: { x: 0, y: 0, vx: 0, vy: 0, sunk: false },
  state: 'aim',            // aim | moving | sunk | done
  paused: false,
  shotStart: null,
  inGap: false,
  pendingReward: 0,
  claimed: false
};

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}

let toastTimer = null;
function flash(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1100);
}

function makeBots() {
  return BOT_NAMES.map(name => ({
    name,
    holes: PARS.map(p => Math.max(1, p + pick([-1, 0, 0, 1, 1, 2])))
  }));
}

function startRound() {
  G.roundId++;
  G.holeIndex = 0;
  G.myHoles = [];
  G.bots = makeBots();
  G.paused = false;
  $('pause').classList.add('hidden');
  showScreen('course');
  loadHole(0);
}

function loadHole(i) {
  G.holeIndex = i;
  G.hole = HOLES[i];
  G.ball = { x: G.hole.tee.x, y: G.hole.tee.y, vx: 0, vy: 0, sunk: false };
  G.strokes = 0;
  G.inGap = false;
  G.shotStart = { x: G.ball.x, y: G.ball.y };
  G.state = 'aim';
  updateHud();
  flash('Hole ' + (i + 1) + ' · Par ' + PARS[i]);
}

// dirX / dirY are in game coordinates (dirY grows toward the tee).
function fireBall(dirX, dirY, power) {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-9 || power < 0.05) return false;
  G.shotStart = { x: G.ball.x, y: G.ball.y };
  G.ball.vx = dirX / len * power * MAX_SPEED;
  G.ball.vy = dirY / len * power * MAX_SPEED;
  G.strokes++;
  G.state = 'moving';
  updateHud();
  return true;
}

function ordinal(n) {
  const suf = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : (ORDINAL_SUFFIX[n % 10] || 'th');
  return { num: n, suf };
}

function currentPlace() {
  const mine = sum(G.myHoles) + (G.state === 'sunk' ? 0 : G.strokes);
  const n = G.myHoles.length;
  const ahead = G.bots.filter(b => sum(b.holes.slice(0, n)) < mine).length;
  return ahead + 1;
}

function updateHud() {
  const p = ordinal(currentPlace());
  $('placeNum').textContent = p.num;
  $('placeSup').textContent = p.suf;
  $('holeInfo').textContent = 'Hole ' + (G.holeIndex + 1) + '/' + HOLES.length + ' · Strokes ' + G.strokes;
}

/* ---------- physics (2D, on the ground plane) ---------- */

function reflect(nx, ny) {
  const b = G.ball;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + BOUNCE) * vn * nx;
    b.vy -= (1 + BOUNCE) * vn * ny;
  }
}

function collideRect(r) {
  const b = G.ball;
  const cx = clamp(b.x, r.x, r.x + r.w);
  const cy = clamp(b.y, r.y, r.y + r.h);
  const dx = b.x - cx, dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= BALL_R * BALL_R) return;
  let nx, ny;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    nx = dx / d; ny = dy / d;
    const pen = BALL_R - d;
    b.x += nx * pen; b.y += ny * pen;
  } else {
    // centre inside the rect: push out through the nearest edge
    const left = b.x - r.x, right = r.x + r.w - b.x;
    const top = b.y - r.y, bottom = r.y + r.h - b.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) { nx = -1; ny = 0; b.x = r.x - BALL_R; }
    else if (m === right) { nx = 1; ny = 0; b.x = r.x + r.w + BALL_R; }
    else if (m === top) { nx = 0; ny = -1; b.y = r.y - BALL_R; }
    else { nx = 0; ny = 1; b.y = r.y + r.h + BALL_R; }
  }
  reflect(nx, ny);
}

function collideCircle(c) {
  const b = G.ball;
  const dx = b.x - c.x, dy = b.y - c.y;
  const d = Math.hypot(dx, dy);
  const min = BALL_R + c.r;
  if (d >= min || d < 1e-9) return;
  const nx = dx / d, ny = dy / d;
  const pen = min - d;
  b.x += nx * pen; b.y += ny * pen;
  reflect(nx, ny);
}

function collideWorld() {
  const b = G.ball, m = MARGIN;
  if (b.x < m + BALL_R) { b.x = m + BALL_R; reflect(1, 0); }
  if (b.x > W - m - BALL_R) { b.x = W - m - BALL_R; reflect(-1, 0); }
  if (b.y < m + BALL_R) { b.y = m + BALL_R; reflect(0, 1); }
  if (b.y > H - m - BALL_R) { b.y = H - m - BALL_R; reflect(0, -1); }
  G.hole.walls.forEach(collideRect);
  G.hole.bumpers.forEach(collideCircle);
}

// A gap is a pit: crossing it slower than REQUIRED_SPEED sends the ball back to the shot's start.
function checkGap() {
  const g = G.hole.gap;
  if (!g) return false;
  const b = G.ball;
  const inside = b.x > g.x && b.x < g.x + g.w && b.y > g.y && b.y < g.y + g.h;
  if (inside && !G.inGap) {
    G.inGap = true;
    if (Math.hypot(b.vx, b.vy) < REQUIRED_SPEED) {
      G.ball = { x: G.shotStart.x, y: G.shotStart.y, vx: 0, vy: 0, sunk: false };
      G.inGap = false;
      G.state = 'aim';
      flash('Not enough speed');
      updateHud();
      return true;
    }
  }
  if (!inside) G.inGap = false;
  return false;
}

function onSink() {
  const b = G.ball;
  G.state = 'sunk';
  b.x = G.hole.cup.x; b.y = G.hole.cup.y;
  b.vx = 0; b.vy = 0; b.sunk = true;
  G.myHoles.push(G.strokes);
  const par = PARS[G.holeIndex];
  const label = G.strokes === 1 ? 'Hole in one!'
    : G.strokes < par ? 'Birdie!'
    : G.strokes === par ? 'Par!' : 'Sunk it!';
  flash(label);
  updateHud();
  setTimeout(() => {
    if (G.holeIndex + 1 >= HOLES.length) finishRound();
    else loadHole(G.holeIndex + 1);
  }, 1500);
}

function checkCup() {
  const b = G.ball, c = G.hole.cup;
  const dx = c.x - b.x, dy = c.y - b.y;
  const d = Math.hypot(dx, dy);
  const speed = Math.hypot(b.vx, b.vy);
  if (d < CUP_R && speed < 9) { onSink(); return true; }
  if (d < CUP_R * 1.8 && speed < 5) {   // gentle pull toward the cup
    b.vx += dx * 0.01;
    b.vy += dy * 0.01;
  }
  return false;
}

function stepBall() {
  for (let s = 0; s < SUBSTEPS; s++) {
    G.ball.x += G.ball.vx / SUBSTEPS;
    G.ball.y += G.ball.vy / SUBSTEPS;
    collideWorld();
    if (checkGap()) return;
    if (checkCup()) return;
  }
  G.ball.vx *= FRICTION;
  G.ball.vy *= FRICTION;
  if (Math.hypot(G.ball.vx, G.ball.vy) < STOP_SPEED) {
    G.ball.vx = 0; G.ball.vy = 0;
    G.state = 'aim';
    updateHud();
  }
}

/* ---------- results ---------- */

function finishRound() {
  G.state = 'done';
  const rows = [{ name: 'You', total: sum(G.myHoles), you: true, color: '#ffb347' }]
    .concat(G.bots.map((b, i) => ({ name: b.name, total: sum(b.holes), you: false, color: BOT_COLORS[i] })));
  rows.sort((a, b) => a.total - b.total || (b.you - a.you));
  const rank = rows.findIndex(r => r.you) + 1;
  G.pendingReward = REWARDS[rank - 1] || 5;
  G.claimed = false;

  const board = $('board');
  board.innerHTML = '';
  rows.forEach((r, i) => {
    const li = document.createElement('li');
    li.className = 'row' + (r.you ? ' you' : '');
    const rk = document.createElement('div');
    rk.className = 'rank';
    rk.textContent = i + 1;
    const av = document.createElement('div');
    av.className = 'av';
    av.style.background = r.color;
    av.textContent = r.name[0];
    const nm = document.createElement('span');
    nm.textContent = r.name;
    const sc = document.createElement('span');
    sc.className = 'score';
    sc.textContent = r.total;
    li.append(rk, av, nm, sc);
    board.appendChild(li);
  });

  $('rewardAmt').textContent = '+' + G.pendingReward;
  $('claimBtn').disabled = false;
  $('claimBtn').innerHTML = 'Claim<br>Reward';
  $('gems').textContent = G.gems;
  $('coins').textContent = G.coins;
  showScreen('results');
}

/* ---------- buttons ---------- */

$('pauseBtn').addEventListener('click', () => {
  G.paused = true;
  $('pause').classList.remove('hidden');
});
$('resumeBtn').addEventListener('click', () => {
  G.paused = false;
  $('pause').classList.add('hidden');
});
$('claimBtn').addEventListener('click', () => {
  if (G.claimed) return;
  G.claimed = true;
  G.coins += G.pendingReward;
  store.set('coins', G.coins);
  $('coins').textContent = G.coins;
  $('claimBtn').disabled = true;
  $('claimBtn').textContent = 'Claimed';
});
$('againBtn').addEventListener('click', startRound);
$('backBtn').addEventListener('click', startRound);

startRound();
