// Golf Game: rules, physics, scoring and HUD. Drawing lives in game_view.js.
const W = 7200, H = 10800, MARGIN = 60;
const BALL_R = 40, CUP_R = 60, RING_R = 200;
const MAX_DRAG = 170, MAX_SPEED = 110, FRICTION = 0.984, BOUNCE = 0.72;
const SUBSTEPS = 12, STOP_SPEED = 0.18, REQUIRED_SPEED = 54, SLOPE_PULL = 600;
// Below SLOW_SPEED the ball loses speed faster, so the last dribbles don't drag on.
const SLOW_SPEED = 8, SLOW_FRICTION = 0.9;
const PARS = [4, 4, 5, 4, 5];
const REWARDS = [75, 50, 30, 20, 10];
const BOT_NAMES = ['Rex', 'Sky', 'Mo', 'Kit'];
const BOT_COLORS = ['#e0703a', '#8a5cd6', '#2fb38a', '#d9466b'];
// Bot skill runs from strong to weak: it sets how far each shot's aim and power wander.
const BOT_SKILLS = [0.95, 0.6, 0.35, 0.15];
const ORDINAL_SUFFIX = { 1: 'st', 2: 'nd', 3: 'rd' };

// Course layout as plain data (game units; the course is W x H).
// ramps: height in scene units, top at the cup side (small y) and bottom at the tee side.
// slide: true makes the ball roll downhill. gaps: canyon or stream, cleared only at REQUIRED_SPEED.
// movers: a train runs a track and a boat sails a stream; both push the ball.
const HOLES = [
  { tee: { x: 3600, y: 8200 }, cup: { x: 3600, y: 700 },
    walls: [], bumpers: [{ x: 2400, y: 4400, r: 160 }, { x: 4800, y: 3400, r: 160 }],
    ramps: [{ x: 60, y: 6600, w: 7080, h: 1300, top: 0.6, bottom: 0, slide: false }],
    gaps: [{ x: 60, y: 5700, w: 7080, h: 700, kind: 'canyon' }],
    landing: { x: 60, y: 2600, w: 7080, h: 3000 },
    movers: [] },
  { tee: { x: 1000, y: 9400 }, cup: { x: 6200, y: 500 },
    walls: [{ x: 2000, y: 5000, w: 200, h: 1400, tall: true }, { x: 4400, y: 1800, w: 200, h: 1400, tall: true }],
    bumpers: [{ x: 3200, y: 3000, r: 180 }, { x: 5800, y: 4000, r: 200 }],
    ramps: [{ x: 60, y: 6200, w: 7080, h: 1400, top: 0, bottom: 1.2, slide: true }],
    gaps: [{ x: 60, y: 7800, w: 7080, h: 600, kind: 'stream' }], landing: null,
    movers: [{ kind: 'boat', y: 8100, x0: 200, x1: 7000, speed: 14, r: 90 }] },
  { tee: { x: 3600, y: 10300 }, cup: { x: 3600, y: 450 },
    walls: [{ x: 1200, y: 4000, w: 200, h: 1600, tall: true }, { x: 5400, y: 2400, w: 200, h: 1600, tall: true }],
    bumpers: [{ x: 2400, y: 7200, r: 170 }, { x: 4900, y: 5000, r: 150 }],
    ramps: [{ x: 60, y: 4200, w: 7080, h: 1400, top: 0.9, bottom: 0, slide: false }],
    gaps: [{ x: 60, y: 8400, w: 7080, h: 500, kind: 'canyon' }], landing: null,
    movers: [{ kind: 'train', y: 6200, h: 260, w: 900, x0: -900, x1: 8100, speed: 26 }] },
  { tee: { x: 3600, y: 9300 }, cup: { x: 3600, y: 700 },
    walls: [{ x: 5000, y: 4800, w: 200, h: 1200, tall: true }],
    bumpers: [{ x: 4000, y: 6800, r: 200 }, { x: 1800, y: 5600, r: 180 }],
    ramps: [{ x: 60, y: 600, w: 7080, h: 10200, top: 0, bottom: 2.0, slide: true }],
    gaps: [{ x: 60, y: 8000, w: 7080, h: 500, kind: 'canyon' }], landing: null,
    movers: [] },
  { tee: { x: 600, y: 10300 }, cup: { x: 6600, y: 500 },
    walls: [{ x: 2600, y: 9200, w: 200, h: 900, tall: true }, { x: 4800, y: 6800, w: 200, h: 900, tall: true }],
    bumpers: [{ x: 1800, y: 6200, r: 200 }, { x: 5600, y: 2300, r: 170 }],
    ramps: [{ x: 4200, y: 6000, w: 3000, h: 1400, top: 0, bottom: 1.0, slide: true }],
    gaps: [{ x: 0, y: 8000, w: 3000, h: 500, kind: 'canyon' }, { x: 0, y: 4200, w: 4200, h: 500, kind: 'canyon' }],
    landing: null, movers: [] }
];

// Trees: round-canopy obstacles along both sides of each hole. They stay off the gaps, the tee and the cup.
HOLES.forEach((h, i) => {
  [900, 1500, 2100, 2700, 3300, 3900, 4500, 5100, 5700, 6300, 6900, 7500, 8100, 8700, 9300].forEach((y, k) => {
    if (Math.abs(y - h.tee.y) < 800 || Math.abs(y - h.cup.y) < 800) return;
    if (h.gaps.some(g => y > g.y - 260 && y < g.y + g.h + 260)) return;
    const x = (k + i) % 2 ? 600 + ((i * 260) % 500) : 6300 - ((i * 310) % 500);
    h.bumpers.push({ x, y, r: 130, kind: 'tree' });
  });
});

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
  inGap: -1,
  time: 0,
  sim: false,
  replay: null,
  pendingReward: 0,
  claimed: false
};

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}

let toastTimer = null;
function flash(msg) {
  if (G.sim) return;
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1100);
}

function makeBots() {
  return BOT_NAMES.map((name, k) => ({
    name,
    skill: BOT_SKILLS[k],
    paths: [],
    holes: []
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

// AI competitors play each hole on the real course with the same physics: each shot aims at the cup with some
// error and a little power variation, and the bot keeps shooting until its ball drops in (10 strokes at most).
function simulateBot(bot, i) {
  const hole = HOLES[i];
  const saved = { ball: G.ball, shotStart: G.shotStart, state: G.state, inGap: G.inGap, hole: G.hole };
  G.hole = hole; G.sim = true; G.inGap = -1;
  let strokes = 0, sunk = false;
  let pos = { x: hole.tee.x, y: hole.tee.y };
  const path = [{ x: pos.x, y: pos.y }];
  const wander = 1 - bot.skill;
  while (strokes < 10 && !sunk) {
    strokes++;
    const dx = hole.cup.x - pos.x, dy = hole.cup.y - pos.y;
    const dist = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * (0.1 + wander * 1.2);
    const power = clamp(dist / 3000 * (1 + (Math.random() - 0.5) * (0.1 + wander * 0.8)), 0.3, 1);
    G.ball = { x: pos.x, y: pos.y, vx: Math.cos(ang) * power * MAX_SPEED, vy: Math.sin(ang) * power * MAX_SPEED, sunk: false };
    G.shotStart = { x: pos.x, y: pos.y };
    G.state = 'moving';
    for (let f = 0; f < 6000 && G.state === 'moving'; f++) {
      stepBall();
      if (path.length < 6000) path.push({ x: G.ball.x, y: G.ball.y });
    }
    sunk = G.state === 'sunk';
    pos = { x: G.ball.x, y: G.ball.y };
    // quarter-second pause (15 frames at 60 fps) before the next shot
    if (!sunk && strokes < 10) for (let f = 0; f < 15 && path.length < 6000; f++) path.push({ x: pos.x, y: pos.y });
  }
  Object.assign(G, { ball: saved.ball, shotStart: saved.shotStart, state: saved.state, inGap: saved.inGap, hole: saved.hole, sim: false });
  bot.holes[i] = strokes;
  bot.paths[i] = path;
}

function loadHole(i) {
  G.replay = null;
  G.holeIndex = i;
  G.hole = HOLES[i];
  G.ball = { x: G.hole.tee.x, y: G.hole.tee.y, vx: 0, vy: 0, sunk: false };
  G.strokes = 0;
  G.inGap = -1;
  G.shotStart = { x: G.ball.x, y: G.ball.y };
  G.state = 'aim';
  G.bots.forEach(b => simulateBot(b, i));
  updateHud();
  flash('Hole ' + (i + 1) + ' · Par ' + PARS[i]);
  G.replay = { t: 0 };   // the bots start playing from the tee with you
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
  if (G.sim) return;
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
  if (d2 >= BALL_R * BALL_R) return false;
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
  return true;
}

function collideCircle(c) {
  const b = G.ball;
  const dx = b.x - c.x, dy = b.y - c.y;
  const d = Math.hypot(dx, dy);
  const min = BALL_R + c.r;
  if (d >= min || d < 1e-9) return false;
  const nx = dx / d, ny = dy / d;
  const pen = min - d;
  b.x += nx * pen; b.y += ny * pen;
  reflect(nx, ny);
  return true;
}

function collideWorld() {
  const b = G.ball, m = MARGIN;
  if (b.x < m + BALL_R) { b.x = m + BALL_R; reflect(1, 0); }
  if (b.x > W - m - BALL_R) { b.x = W - m - BALL_R; reflect(-1, 0); }
  if (b.y < m + BALL_R) { b.y = m + BALL_R; reflect(0, 1); }
  if (b.y > H - m - BALL_R) { b.y = H - m - BALL_R; reflect(0, -1); }
  G.hole.walls.forEach(w => collideRect(w));
  G.hole.bumpers.forEach(c => collideCircle(c));
}

// Movers wrap around their track. G.time advances every frame, so trains and boats keep moving.
function moverPos(m, t) {
  const span = m.x1 - m.x0;
  return m.x0 + ((((t * m.speed) % span) + span) % span);
}

function collideMovers() {
  G.hole.movers.forEach(m => {
    const x = moverPos(m, G.time);
    if (m.kind === 'train') collideRect({ x, y: m.y - m.h / 2, w: m.w, h: m.h });
    else collideCircle({ x, y: m.y, r: m.r });
  });
}

// Crossing a gap slower than REQUIRED_SPEED sends the ball back to where the shot started.
function checkGaps() {
  const b = G.ball;
  let hit = -1;
  G.hole.gaps.forEach((g, i) => {
    if (b.x > g.x && b.x < g.x + g.w && b.y > g.y && b.y < g.y + g.h) hit = i;
  });
  if (hit < 0) { G.inGap = -1; return false; }
  if (hit === G.inGap) return false;
  G.inGap = hit;
  if (Math.hypot(b.vx, b.vy) < REQUIRED_SPEED) {
    G.ball = { x: G.shotStart.x, y: G.shotStart.y, vx: 0, vy: 0, sunk: false };
    G.inGap = -1;
    G.state = 'aim';
    flash('Not enough speed');
    updateHud();
    return true;
  }
  return false;
}

function onSink() {
  const b = G.ball;
  G.state = 'sunk';
  b.x = G.hole.cup.x; b.y = G.hole.cup.y;
  b.vx = 0; b.vy = 0; b.sunk = true;
  if (G.sim) return;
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
  if (d < CUP_R && speed < 40) { onSink(); return true; }
  if (d < CUP_R * 1.8 && speed < 22) {   // gentle pull toward the cup
    b.vx += dx * 0.01;
    b.vy += dy * 0.01;
  }
  return false;
}

// Scene height of a ramp at game y: top at the cup side, bottom at the tee side (scene units).
function rampHeight(r, gy) {
  const t = clamp((gy - r.y) / r.h, 0, 1);
  return r.top + (r.bottom - r.top) * t;
}

// Slide ramps pull the ball downhill (toward the cup side when bottom > top).
function applySlope() {
  const b = G.ball;
  G.hole.ramps.forEach(r => {
    if (!r.slide || b.x <= r.x || b.x >= r.x + r.w || b.y <= r.y || b.y >= r.y + r.h) return;
    const grad = (r.bottom - r.top) / r.h;
    b.vy -= grad * SLOPE_PULL;
  });
}

function stepBall() {
  for (let s = 0; s < SUBSTEPS; s++) {
    G.ball.x += G.ball.vx / SUBSTEPS;
    G.ball.y += G.ball.vy / SUBSTEPS;
    collideWorld();
    collideMovers();
    if (checkGaps()) return;
    if (checkCup()) return;
  }
  applySlope();
  const friction = Math.hypot(G.ball.vx, G.ball.vy) < SLOW_SPEED ? SLOW_FRICTION : FRICTION;
  G.ball.vx *= friction;
  G.ball.vy *= friction;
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
// Test-only skip: the hole counts as par and play moves on. Ignored while a hole is already finishing.
function skipHole() {
  if (G.state === 'sunk' || G.state === 'done') return;
  G.myHoles.push(PARS[G.holeIndex]);
  G.state = 'sunk';
  flash('Skipped (par)');
  updateHud();
  if (G.holeIndex + 1 >= HOLES.length) finishRound();
  else loadHole(G.holeIndex + 1);
}
$('skipBtn').addEventListener('click', skipHole);
$('againBtn').addEventListener('click', startRound);
$('backBtn').addEventListener('click', startRound);

startRound();
