'use strict';
// ---------------------------------------------------------------------------
// 2D rigid-body physics for pens: capsules with distributed Coulomb friction
// (anisotropic: round barrels roll sideways), capsule-capsule impulses,
// table-edge fall-off (centre of mass leaves the top), and a CPU opponent.
// ---------------------------------------------------------------------------
const G = 981;           // cm/s^2
const V0 = 175;          // launch speed of a 10 g pen at full pull, cm/s (a hard real-life flick)
const FRIC_K = 1.5;      // extra grip: desk grit/dust, pen weight pressing in, rubbery grips
const DRAG = 1.3;        // 1/s, viscous loss (air + surface micro-roughness) so slides die out smoothly
const DT = 1 / 960;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const vmaxOf = pen => V0 * Math.pow(pen.mass / 10, -0.35);
const MOVE_MULT = { normal: 1, spin: .6, endspin: .2, middle: 1, long: 1.3 };

function makeBody(pen, x, y, a, team, label) {
  const L = pen.len, com = pen.com, r = pen.dia * THICK / 2, m = pen.mass;
  return {
    pen, team, label, x, y, a, vx: 0, vy: 0, w: 0, m, im: 1 / m, L, r,
    s0: -(L / 2 + com), s1: L / 2 - com,
    I: m * (L * L / 12 + com * com) + m * r * r / 4,
    lat: 1 - (1 - 0.3) * pen.round,    // lateral friction factor (rolling)
    state: 'ok', fallT: 0, snap: null,
  };
}
function makeWorld(table, bodies) { return { table, bodies, tilt: { x: 0, y: 0 }, events: [] }; }

function applyFriction(b, mu, dt) {
  const ca = Math.cos(b.a), sa = Math.sin(b.a), n = 7, fN = b.m * G / n, eps = 2;
  let fx = 0, fy = 0, tq = 0;
  for (let i = 0; i < n; i++) {
    const s = b.s0 + (b.s1 - b.s0) * (i + .5) / n;
    const rx = ca * s, ry = sa * s;
    const vx = b.vx - b.w * ry, vy = b.vy + b.w * rx;
    const va = vx * ca + vy * sa, vn = -vx * sa + vy * ca;
    const fa = -mu * fN * clamp(va / eps, -1, 1);
    const fq = -mu * b.lat * fN * clamp(vn / eps, -1, 1);
    const Fx = fa * ca - fq * sa, Fy = fa * sa + fq * ca;
    fx += Fx; fy += Fy; tq += rx * Fy - ry * Fx;
  }
  b.vx += fx * b.im * dt; b.vy += fy * b.im * dt; b.w += tq / b.I * dt;
  const dk = Math.max(0, 1 - DRAG * dt); b.vx *= dk; b.vy *= dk; b.w *= Math.max(0, 1 - 2.2 * DRAG * dt);
  if (Math.abs(b.vx) + Math.abs(b.vy) < .35 && Math.abs(b.w) < .07) { b.vx = b.vy = b.w = 0; }
}

const _c = { c1x: 0, c1y: 0, c2x: 0, c2y: 0 };
function closestSegSeg(p1x, p1y, q1x, q1y, p2x, p2y, q2x, q2y) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d2x = q2x - p2x, d2y = q2y - p2y, rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
  const c = d1x * rx + d1y * ry, b = d1x * d2x + d1y * d2y, den = a * e - b * b;
  let s, t;
  if (den > 1e-5 * a * e) s = clamp((b * f - c * e) / den, 0, 1);
  else { // parallel: aim at the middle of the overlap
    const t1 = ((p2x - p1x) * d1x + (p2y - p1y) * d1y) / a, t2 = ((q2x - p1x) * d1x + (q2y - p1y) * d1y) / a;
    const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(1, Math.max(t1, t2));
    s = lo <= hi ? (lo + hi) / 2 : clamp(t1 < 0 && t2 < 0 ? 0 : 1, 0, 1);
  }
  t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  _c.c1x = p1x + d1x * s; _c.c1y = p1y + d1y * s; _c.c2x = p2x + d2x * t; _c.c2y = p2y + d2y * t;
  return _c;
}

function collide(A, B, W) {
  const ca = Math.cos(A.a), sa = Math.sin(A.a), cb = Math.cos(B.a), sb = Math.sin(B.a);
  const c = closestSegSeg(A.x + ca * A.s0, A.y + sa * A.s0, A.x + ca * A.s1, A.y + sa * A.s1,
    B.x + cb * B.s0, B.y + sb * B.s0, B.x + cb * B.s1, B.y + sb * B.s1);
  let dx = c.c2x - c.c1x, dy = c.c2y - c.c1y, d = Math.hypot(dx, dy);
  const rad = A.r + B.r;
  if (d >= rad) return;
  let nx, ny;
  if (d > 1e-6) { nx = dx / d; ny = dy / d; } else { nx = -sa; ny = ca; d = 0; }
  const pen = rad - d;
  const cx = c.c1x + nx * (A.r - pen / 2), cy = c.c1y + ny * (A.r - pen / 2);
  const corr = Math.max(pen - .005, 0) * .7 / (A.im + B.im);
  A.x -= nx * corr * A.im; A.y -= ny * corr * A.im; B.x += nx * corr * B.im; B.y += ny * corr * B.im;
  const rax = cx - A.x, ray = cy - A.y, rbx = cx - B.x, rby = cy - B.y;
  let rvx = (B.vx - B.w * rby) - (A.vx - A.w * ray), rvy = (B.vy + B.w * rbx) - (A.vy + A.w * rax);
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const e = vn < -15 ? (A.pen.bounce + B.pen.bounce) / 2 : 0;
  const raN = rax * ny - ray * nx, rbN = rbx * ny - rby * nx;
  const jn = -(1 + e) * vn / (A.im + B.im + raN * raN / A.I + rbN * rbN / B.I);
  A.vx -= jn * nx * A.im; A.vy -= jn * ny * A.im; A.w -= raN * jn / A.I;
  B.vx += jn * nx * B.im; B.vy += jn * ny * B.im; B.w += rbN * jn / B.I;
  // contact friction
  rvx = (B.vx - B.w * rby) - (A.vx - A.w * ray); rvy = (B.vy + B.w * rbx) - (A.vy + A.w * rax);
  const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
  const raT = rax * ty - ray * tx, rbT = rbx * ty - rby * tx;
  const jt = clamp(-vt / (A.im + B.im + raT * raT / A.I + rbT * rbT / B.I), -.25 * jn, .25 * jn);
  A.vx -= jt * tx * A.im; A.vy -= jt * ty * A.im; A.w -= raT * jt / A.I;
  B.vx += jt * tx * B.im; B.vy += jt * ty * B.im; B.w += rbT * jt / B.I;
  if (-vn > 12) W.events.push({ type: 'hit', v: -vn, metal: !!(A.pen.look.metal || B.pen.look.metal), x: cx, y: cy });
}

function stepWorld(W, dt) {
  const B = W.bodies, T = W.table, hw = T.w / 2, hh = T.h / 2;
  for (const b of B) {
    if (b.state === 'gone') continue;
    if (b.state === 'falling') {
      b.fallT += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      if (b.fallT > .9) b.state = 'gone';
      continue;
    }
    if (b.snap) {
      const k = Math.min(1, dt / Math.max(b.snap.rem, 1e-4));
      b.a += wrapPi(b.snap.target - b.a) * k; b.snap.rem -= dt; b.w = 0;
      if (b.snap.rem <= 0) { b.a = b.snap.target; b.snap = null; if (b.snap0) { b.w = b.snap0; b.snap0 = 0; } }
    }
    b.vx += W.tilt.x * dt; b.vy += W.tilt.y * dt;
    applyFriction(b, T.mu * b.pen.grip * FRIC_K, dt);
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
  }
  for (let i = 0; i < B.length; i++) {
    if (B[i].state !== 'ok') continue;
    for (let j = i + 1; j < B.length; j++) if (B[j].state === 'ok') collide(B[i], B[j], W);
  }
  for (const b of B) {
    if (b.state === 'ok' && (Math.abs(b.x) > hw || Math.abs(b.y) > hh)) {
      b.state = 'falling'; b.fallT = 0; b.snap = null;
      W.events.push({ type: 'fall', body: b });
    }
  }
}
function atRest(W) {
  for (const b of W.bodies) {
    if (b.state === 'falling') return false;
    if (b.state === 'ok' && (Math.abs(b.vx) + Math.abs(b.vy) > 1 || Math.abs(b.w) > .15 || b.snap)) return false;
  }
  return true;
}
function edgeMargin(b, T) { return Math.min(T.w / 2 - Math.abs(b.x), T.h / 2 - Math.abs(b.y)); }

// shot = { move, dx, dy (unit), power 0..1, grabS, grabN, jit }
function applyShot(b, sh) {
  let dx = sh.dx, dy = sh.dy;
  const V0s = vmaxOf(b.pen) * sh.power;
  const ca = Math.cos(b.a), sa = Math.sin(b.a), ang = Math.atan2(dy, dx);
  const near = t => { const d = wrapPi(t - b.a); return Math.abs(d) > Math.PI / 2 ? t + (d > 0 ? -Math.PI : Math.PI) : t; };
  b.snap = null; b.snap0 = 0;
  let V = V0s;
  switch (sh.move) {
    case 'long': {
      const j = (sh.jit || 0) * (.4 + sh.power) * .08;
      const a2 = ang + j; dx = Math.cos(a2); dy = Math.sin(a2);
      V *= 1.3; b.snap = { target: near(a2), rem: .12 };
      b.vx = dx * V; b.vy = dy * V; break;
    }
    case 'middle': {
      V *= 1.0; b.snap = { target: near(ang + Math.PI / 2), rem: .12 };
      b.vx = dx * V; b.vy = dy * V; break;
    }
    case 'spin': {
      b.vx = dx * V * .6; b.vy = dy * V * .6;
      b.w = (sh.grabN >= 0 ? 1 : -1) * (16 + 30 * sh.power); break;
    }
    case 'endspin': {
      const ps = sh.grabS >= 0 ? 1 : -1;
      const sp = ps > 0 ? b.s1 : b.s0;                  // pivot end, along the axis, from COM
      const ux = -ps * ca, uy = -ps * sa;               // pivot -> far end
      const cross = ux * dy - uy * dx, sg = cross >= 0 ? 1 : -1, mag = Math.max(.35, Math.abs(cross));
      const w = sg * V0s * 1.5 * mag / b.L * (b.L / 14) * 1.0;
      const px = dx * V0s * .2, py = dy * V0s * .2;     // pivot drift
      const rx = -ca * sp, ry = -sa * sp;               // pivot -> COM
      b.vx = px - w * ry; b.vy = py + w * rx; b.w = clamp(w * 1.0, -60, 60); break;
    }
    default: { // normal: impulse at the grab point
      b.vx = dx * V; b.vy = dy * V;
      const s = clamp(sh.grabS, -b.L * .22, b.L * .22);
      b.w = clamp(s * (ca * dy - sa * dx) * V * b.m / b.I * .6, -40, 40);
    }
  }
}

// ----------------------------- CPU opponent --------------------------------
function cloneWorld(W) {
  return { table: W.table, tilt: W.tilt, events: [], bodies: W.bodies.map(b => ({ ...b, snap: b.snap ? { ...b.snap } : null })) };
}
function simulateShot(W, bi, shot, maxT = 3.2) {
  const C = cloneWorld(W); applyShot(C.bodies[bi], shot);
  const dt = 1 / 480, n = Math.ceil(maxT / dt);
  for (let i = 0; i < n; i++) { stepWorld(C, dt); if (i > 90 && atRest(C)) break; }
  return C;
}
function scoreWorld(C, team) {
  let sc = 0; const T = C.table;
  for (const b of C.bodies) {
    const mg = b.state === 'ok' ? edgeMargin(b, T) : -1;
    if (b.team === team) sc += b.state === 'ok' ? Math.min(mg, 18) * .9 : -160;
    else sc += b.state === 'ok' ? (1 - Math.min(mg, 28) / 28) * 38 : 110;
  }
  return sc;
}
const AI_LEVELS = { easy: { n: 12, sig: .22, exec: .16, noise: 18 }, medium: { n: 46, sig: .09, exec: .06, noise: 5 }, hard: { n: 140, sig: .03, exec: .015, noise: 0 } };
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOne = a => a[(Math.random() * a.length) | 0];
function aiChoose(W, team, diff) {
  const cfg = AI_LEVELS[diff] || AI_LEVELS.medium, T = W.table;
  const mine = [], opp = [];
  W.bodies.forEach((b, i) => { if (b.state === 'ok') (b.team === team ? mine : opp).push(i); });
  let best = null;
  for (let k = 0; k < cfg.n; k++) {
    const bi = pickOne(mine), b = W.bodies[bi], tg = W.bodies[pickOne(opp)];
    const off = rnd(-.3, .3) * tg.L, tx = tg.x + Math.cos(tg.a) * off, ty = tg.y + Math.sin(tg.a) * off;
    const dist = Math.hypot(tx - b.x, ty - b.y);
    const ang = Math.atan2(ty - b.y, tx - b.x) + rnd(-cfg.sig, cfg.sig);
    const move = pickOne(MOVES).id;
    let power;
    if (Math.random() < .6) {
      const need = Math.sqrt(2 * T.mu * b.pen.grip * FRIC_K * G * (dist + rnd(2, 14)) * 1.15);
      power = clamp(need / (vmaxOf(b.pen) * MOVE_MULT[move]) * rnd(.95, 1.5), .15, 1);
    } else power = rnd(.4, 1);
    const shot = { move, dx: Math.cos(ang), dy: Math.sin(ang), power,
      grabS: move === 'endspin' ? pickOne([-1, 1]) * b.L * .4 : rnd(-.15, .15) * b.L, grabN: pickOne([-1, 1]), jit: 0 };
    const sc = scoreWorld(simulateShot(W, bi, shot), team) + Math.random() * cfg.noise;
    if (!best || sc > best.sc) best = { sc, bi, shot };
  }
  // execution error
  const e = rnd(-cfg.exec, cfg.exec), a = Math.atan2(best.shot.dy, best.shot.dx) + e;
  best.shot = { ...best.shot, dx: Math.cos(a), dy: Math.sin(a), jit: rnd(-1, 1) };
  return best;
}
