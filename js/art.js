'use strict';
// ---------------------------------------------------------------------------
// Procedural art: pens (top-down, lit like a cylinder) and table textures.
// ---------------------------------------------------------------------------
function hex2rgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function shade(h, a) { const [r, g, b] = hex2rgb(h), f = a < 0 ? 0 : 255, p = Math.abs(a); return `rgb(${Math.round(r + (f - r) * p)},${Math.round(g + (f - g) * p)},${Math.round(b + (f - b) * p)})`; }
function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function strSeed(s) { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; }

function cyl(ctx, color, r, gloss) {
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, shade(color, -.38)); g.addColorStop(.2, shade(color, gloss ? .6 : .38));
  g.addColorStop(.45, color); g.addColorStop(1, shade(color, -.55));
  return g;
}

// Draw a pen centred on the origin, axis along +x. Nose/tip at -x, back at +x.
// Detailed renderer — only used to bake sprites (see penSprite), never per frame.
function drawPenDetailed(ctx, look, L, D, seed) {
  const rand = mulberry(strSeed(seed || look.label || 'pen'));
  const r = D / 2, x0 = -L / 2, x1 = L / 2, xN = x0 + L * .12, xC = x1 - L * .17, gl = !!(look.gloss || look.metal);
  const gx1 = look.grip ? xN + L * (look.gripLen || .15) : xN;
  const rN = r * .88, rB = r;
  const poly = (xa, xb, ra, rb) => { ctx.beginPath(); ctx.moveTo(xa, -ra); ctx.lineTo(xb, -rb); ctx.lineTo(xb, rb); ctx.lineTo(xa, ra); ctx.closePath(); };
  const paint = (xa, xb, ra, rb, color, glossy, alpha = 1) => {
    poly(xa, xb, ra, rb); ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = cyl(ctx, color, Math.max(ra, rb), glossy); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = r * .05; ctx.stroke();
  };
  ctx.save(); ctx.lineJoin = 'round';
  // --- nose cone + tip ball
  paint(x0 + r * .1, xN, r * .16, rN * .94, look.nose, true);
  paint(xN - r * .22, xN + r * .02, rN * .97, rN * 1.0, shade(look.nose, -.15), true);
  const tb = ctx.createRadialGradient(x0 + r * .1, -r * .05, 0, x0 + r * .12, 0, r * .2);
  tb.addColorStop(0, '#fff'); tb.addColorStop(.4, '#b8bcc2'); tb.addColorStop(1, '#4a4d52');
  ctx.fillStyle = tb; ctx.beginPath(); ctx.arc(x0 + r * .13, 0, r * .17, 0, 7); ctx.fill();
  // --- grip section
  if (look.grip) {
    paint(xN, gx1, rN, rN * 1.02, look.grip, false);
    ctx.save(); poly(xN, gx1, rN, rN * 1.02); ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = r * .07;
    for (let x = xN + r * .35; x < gx1; x += r * .42) { ctx.beginPath(); ctx.moveTo(x, -r); ctx.lineTo(x, r); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; for (let x = xN + r * .56; x < gx1; x += r * .42) { ctx.beginPath(); ctx.moveTo(x, -r); ctx.lineTo(x, r); ctx.stroke(); }
    ctx.restore();
  }
  // --- barrel
  const bA = gx1, ra = look.grip ? rN * 1.02 : rN, rb2 = rB;
  paint(bA, xC, ra, rb2, look.barrel, gl, look.trans ? .88 : 1);
  ctx.save(); poly(bA, xC, ra, rb2); ctx.clip();
  if (look.trans) { // visible ink reservoir
    const ia = bA + L * .04, ib = xC - L * .05, ir = r * .3, g = ctx.createLinearGradient(0, -ir, 0, ir);
    g.addColorStop(0, shade(look.ink, -.2)); g.addColorStop(.35, look.ink); g.addColorStop(1, shade(look.ink, -.55));
    ctx.fillStyle = g; ctx.fillRect(ia, -ir, ib - ia, ir * 2);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(ia, -ir * .75, ib - ia, ir * .22);
    ctx.fillStyle = shade(look.ink, -.35); ctx.beginPath(); ctx.ellipse(ia, 0, r * .08, ir, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = r * .05; ctx.strokeRect(ia, -ir - r * .05, ib - ia, ir * 2 + r * .1);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(bA, -r, xC - bA, r * .35);
  }
  if (look.metal) { // brushed grain
    for (let i = 0; i < 70; i++) { const y = (rand() * 2 - 1) * r, xa = bA + rand() * (xC - bA) * .6; ctx.strokeStyle = rand() < .5 ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.13)'; ctx.lineWidth = r * .018; ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xa + (xC - bA) * (.3 + rand() * .7), y); ctx.stroke(); }
  }
  if (look.hex) { // flat facets
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(bA, -r, xC - bA, r * .5);
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(bA, r * .5, xC - bA, r * .5);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = r * .04; for (const y of [-.5, .5]) { ctx.beginPath(); ctx.moveTo(bA, y * r); ctx.lineTo(xC, y * r); ctx.stroke(); }
  }
  ctx.restore();
  // --- bands, joint
  (look.bands || []).forEach((c, i) => paint(xC - r * .55 - i * r * .6, xC - r * .25 - i * r * .6, r * 1.02, r * 1.02, c, true));
  // --- cap / back end
  const capEnd = look.button ? x1 - r * .55 : x1;
  ctx.beginPath(); ctx.moveTo(xC, -r * 1.01); ctx.lineTo(capEnd - r * .9, -r * 1.01); ctx.quadraticCurveTo(capEnd, -r * 1.01, capEnd, 0); ctx.quadraticCurveTo(capEnd, r * 1.01, capEnd - r * .9, r * 1.01); ctx.lineTo(xC, r * 1.01); ctx.closePath();
  ctx.fillStyle = cyl(ctx, look.cap, r * 1.01, gl); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = r * .05; ctx.stroke();
  if (look.button) { paint(capEnd - r * .05, x1 - r * .12, r * .5, r * .5, look.metal ? '#d6dade' : look.cap, true); ctx.fillStyle = cyl(ctx, look.metal ? '#d6dade' : look.cap, r * .5, true); ctx.beginPath(); ctx.ellipse(x1 - r * .12, 0, r * .12, r * .5, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fillRect(xC - r * .035, -r * 1.01, r * .07, r * 2.02);
  // --- clip (with drop shadow)
  if (look.clip) {
    const cx0 = x1 - L * .35, cx1 = capEnd - r * .6, cw = r * .34;
    ctx.save(); ctx.translate(r * .1, r * .16); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.roundRect(cx0, -cw / 2, cx1 - cx0, cw, cw / 2); ctx.fill(); ctx.restore();
    const g = ctx.createLinearGradient(0, -cw / 2, 0, cw / 2); g.addColorStop(0, shade(look.clip, .65)); g.addColorStop(.45, look.clip); g.addColorStop(1, shade(look.clip, -.55));
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(cx0, -cw / 2, cx1 - cx0, cw, cw / 2); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = r * .03; ctx.stroke();
    ctx.fillStyle = shade(look.clip, -.2); ctx.beginPath(); ctx.arc(cx0 + cw * .45, 0, cw * .55, 0, 7); ctx.fill();
    const rv = ctx.createRadialGradient(cx1 - r * .1, -r * .05, 0, cx1, 0, r * .22); rv.addColorStop(0, '#fff'); rv.addColorStop(1, '#6d7278'); ctx.fillStyle = rv; ctx.beginPath(); ctx.arc(cx1, 0, r * .2, 0, 7); ctx.fill();
  }
  // --- printed text
  if (look.label) {
    ctx.save(); ctx.fillStyle = look.lc || '#222'; ctx.globalAlpha = .88;
    let fs = Math.max(D * .36, .01), tx = (look.grip ? gx1 : xN) + r * .9;
    ctx.font = `700 ${fs}px "Helvetica Neue",Arial,sans-serif`;
    const avail = (look.clip ? x1 - L * .36 : xC - r * .6) - tx, tw = ctx.measureText(look.label).width;
    if (tw > avail) { fs *= avail / tw; ctx.font = `700 ${fs}px "Helvetica Neue",Arial,sans-serif`; }
    ctx.textBaseline = 'middle'; ctx.fillText(look.label, tx, look.trans ? r * .62 : 0); ctx.restore();
  }
  // --- lighting: specular streaks + end falloff
  const sp = (y, h, a) => { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x0 + L * .14, y, L * .76, h); };
  sp(-r * .72, r * .36, gl ? .7 : .38); sp(r * .55, r * .3, gl ? .22 : .1);
  const eg = ctx.createLinearGradient(x0, 0, x1, 0); eg.addColorStop(0, 'rgba(0,0,0,.25)'); eg.addColorStop(.1, 'rgba(0,0,0,0)'); eg.addColorStop(.9, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,.3)');
  ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = eg; ctx.fillRect(x0 - r, -r * 1.3, L + r * 2, r * 2.6);
  ctx.restore();
}

// Bake each pen once into a sprite; draw with drawPen().
// If img/pens/<id>.png exists (a real photo: transparent background, pen horizontal, tip on the LEFT,
// tightly cropped) it replaces the procedural drawing automatically.
const _sprites = {};
const SPR_K = 40, SPR_PAD = .6;
function penSprite(pen) {
  if (_sprites[pen.id]) return _sprites[pen.id];
  const D = pen.dia * THICK, w = Math.ceil((pen.len + SPR_PAD * 2) * SPR_K), h = Math.ceil((D + SPR_PAD * 2) * SPR_K);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.translate(w / 2, h / 2); x.scale(SPR_K, SPR_K); drawPenDetailed(x, pen.look, pen.len, D, pen.id);
  c._hcm = D; return _sprites[pen.id] = c;
}
function loadPenPhotos(onload) {
  for (const pen of PENS) {
    const img = new Image();
    img.onload = () => {
      const hcm = Math.min(pen.len * img.height / img.width, pen.dia * THICK * 1.8);
      const w = Math.ceil((pen.len + SPR_PAD * 2) * SPR_K), h = Math.ceil((hcm + SPR_PAD * 2) * SPR_K);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(img, SPR_PAD * SPR_K, (h - hcm * SPR_K) / 2, pen.len * SPR_K, hcm * SPR_K);
      c._hcm = hcm; c._photo = true; _sprites[pen.id] = c; pen.photo = true; if (onload) onload(pen);
    };
    img.src = `img/pens/${pen.id}.png`;
  }
}
// centred on origin, axis along +x
function drawPen(ctx, pen, alpha) {
  const s = penSprite(pen), D = s._hcm;
  if (alpha != null) { ctx.save(); ctx.globalAlpha *= alpha; }
  ctx.drawImage(s, -pen.len / 2 - SPR_PAD, -D / 2 - SPR_PAD, pen.len + SPR_PAD * 2, D + SPR_PAD * 2);
  if (alpha != null) ctx.restore();
}

function penPreview(pen, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), c = document.createElement('canvas');
  c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px';
  const x = c.getContext('2d'); x.scale(dpr, dpr); x.translate(w / 2, h / 2); x.imageSmoothingQuality = 'high';
  const k = w * .95 / pen.len; x.scale(k, k); drawPen(x, pen);
  return c;
}

// ------------------------------- tables ------------------------------------
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function woodGrain(ctx, W, H, rand, dark, light, count, wob) {
  for (let i = 0; i < count; i++) {
    const y = rand() * H, amp = rand() * wob, ph = rand() * 6.28, fr = .004 + rand() * .012;
    ctx.strokeStyle = rand() < .5 ? dark : light; ctx.lineWidth = .5 + rand() * 1.6; ctx.beginPath();
    for (let x = 0; x <= W; x += 14) { const yy = y + Math.sin(x * fr + ph) * amp; x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); }
    ctx.stroke();
  }
}
function knot(ctx, x, y, s, col) {
  for (let i = 5; i > 0; i--) { ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.globalAlpha = .12 + i * .04; ctx.beginPath(); ctx.ellipse(x, y, s * i * .5, s * i * .25, 0, 0, 7); ctx.stroke(); }
  ctx.globalAlpha = 1;
}

// Returns a canvas (W x H px) holding the table-top surface only.
function makeTableTop(t, W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const rand = mulberry(strSeed(t.id)), ppc = W / t.w;
  if (t.kind === 'wood') {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#b57d45'); g.addColorStop(.5, '#a8713b'); g.addColorStop(1, '#b17a43');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    woodGrain(x, W, H, rand, 'rgba(70,35,10,.16)', 'rgba(240,190,130,.14)', H * .9, 6);
    x.strokeStyle = 'rgba(50,25,8,.55)'; x.lineWidth = 1.4; for (const f of [.34, .67]) { x.beginPath(); x.moveTo(0, H * f); x.lineTo(W, H * f); x.stroke(); }
    knot(x, W * .72, H * .2, 14 * ppc / 5, '#4b2a10'); knot(x, W * .27, H * .78, 11 * ppc / 5, '#4b2a10');
    // pencil groove along the top, ink stains, scratches and carvings
    x.fillStyle = 'rgba(40,20,5,.35)'; rr(x, W * .08, H * .035, W * .3, 1.3 * ppc, 3); x.fill();
    x.fillStyle = 'rgba(255,230,190,.25)'; x.fillRect(W * .08, H * .035 + 1.3 * ppc, W * .3, 1);
    for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(20,30,110,${.12 + rand() * .2})`; x.beginPath(); x.ellipse(rand() * W, rand() * H, 2 + rand() * 7, 2 + rand() * 6, 0, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(255,235,200,.28)'; x.lineWidth = 1; for (let i = 0; i < 70; i++) { const px = rand() * W, py = rand() * H, a = rand() * 6.28, l = 4 + rand() * 20; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    x.fillStyle = 'rgba(50,25,8,.55)'; x.font = `700 ${Math.max(9, 2.2 * ppc)}px "Courier New",monospace`; x.textAlign = 'left';
    x.fillText('RAHUL + SIMRAN', W * .55, H * .9); x.fillText('VIII-B  ||||', W * .06, H * .9);
    x.strokeStyle = 'rgba(50,25,8,.5)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(W * .5, H * .86); x.lineTo(W * .72, H * .86); x.stroke();
    x.fillStyle = 'rgba(180,40,40,.5)'; x.fillText('♥', W * .515 + 80 * ppc / 5, H * .86);
  } else if (t.kind === 'laminate') {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#dcc9a3'); g.addColorStop(.5, '#d2bd94'); g.addColorStop(1, '#dac7a1');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    woodGrain(x, W, H, rand, 'rgba(120,85,40,.12)', 'rgba(255,245,220,.2)', H * 1.1, 4);
    const id = x.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (rand() - .5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; } x.putImageData(id, 0, 0);
    // a glossy streak, a coffee ring and a worksheet corner
    const sg = x.createLinearGradient(0, 0, W, H * .6); sg.addColorStop(.3, 'rgba(255,255,255,0)'); sg.addColorStop(.45, 'rgba(255,255,255,.18)'); sg.addColorStop(.6, 'rgba(255,255,255,0)'); x.fillStyle = sg; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(90,50,20,.18)'; x.lineWidth = 3; x.beginPath(); x.arc(W * .83, H * .25, 3.6 * ppc, 0, 6.2); x.stroke();
    x.strokeStyle = 'rgba(90,50,20,.1)'; x.lineWidth = 1.5; x.beginPath(); x.arc(W * .835, H * .255, 3.4 * ppc, 0, 5.1); x.stroke();
  } else if (t.kind === 'steel') {
    x.fillStyle = '#aeb4ba'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < H * 2.2; i++) { const y = rand() * H; x.fillStyle = rand() < .5 ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.08)'; x.fillRect(rand() * W * .3, y, W * (.3 + rand() * .7), 1); }
    const sg = x.createLinearGradient(0, 0, W, 0); sg.addColorStop(0, 'rgba(255,255,255,.2)'); sg.addColorStop(.35, 'rgba(255,255,255,0)'); sg.addColorStop(.65, 'rgba(255,255,255,.22)'); sg.addColorStop(1, 'rgba(0,0,0,.12)'); x.fillStyle = sg; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(70,80,90,.1)'; x.beginPath(); x.ellipse(rand() * W, rand() * H, 8 + rand() * 24, 5 + rand() * 14, rand() * 3, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(70,90,110,.55)'; for (const [px, py] of [[.035, .06], [.965, .06], [.035, .94], [.965, .94]]) { x.beginPath(); x.arc(W * px, H * py, 3, 0, 7); x.fill(); }
  } else if (t.kind === 'teak') {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#74401f'); g.addColorStop(.5, '#6a3a1b'); g.addColorStop(1, '#78431f');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    woodGrain(x, W, H, rand, 'rgba(30,12,2,.28)', 'rgba(210,140,80,.16)', H * 1.3, 8);
    x.strokeStyle = 'rgba(25,10,2,.6)'; x.lineWidth = 1.5; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, H * i / 4); x.lineTo(W, H * i / 4); x.stroke(); }
    knot(x, W * .3, H * .38, 12 * ppc / 5, '#2a1205'); knot(x, W * .78, H * .62, 14 * ppc / 5, '#2a1205');
    const sg = x.createLinearGradient(0, 0, W, H); sg.addColorStop(.18, 'rgba(255,230,190,0)'); sg.addColorStop(.32, 'rgba(255,230,190,.2)'); sg.addColorStop(.5, 'rgba(255,230,190,0)'); sg.addColorStop(.72, 'rgba(255,230,190,.1)'); sg.addColorStop(.82, 'rgba(255,230,190,0)'); x.fillStyle = sg; x.fillRect(0, 0, W, H);
  } else { // glass — translucent over a rug under the table
    x.fillStyle = '#7d3b2f'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#d9b97a'; x.lineWidth = 3; rr(x, W * .08, H * .1, W * .84, H * .8, 8); x.stroke();
    x.strokeStyle = 'rgba(217,185,122,.7)'; x.lineWidth = 1.2; rr(x, W * .12, H * .17, W * .76, H * .66, 6); x.stroke();
    for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(217,185,122,.35)'; x.save(); x.translate(W * (.2 + i * .15), H / 2); x.rotate(.785); x.fillRect(-9, -9, 18, 18); x.restore(); }
    x.fillStyle = 'rgba(120,190,185,.5)'; x.fillRect(0, 0, W, H);
    const sg = x.createLinearGradient(0, 0, W, H); sg.addColorStop(.12, 'rgba(255,255,255,0)'); sg.addColorStop(.2, 'rgba(255,255,255,.32)'); sg.addColorStop(.27, 'rgba(255,255,255,0)'); sg.addColorStop(.55, 'rgba(255,255,255,0)'); sg.addColorStop(.6, 'rgba(255,255,255,.2)'); sg.addColorStop(.7, 'rgba(255,255,255,0)'); x.fillStyle = sg; x.fillRect(0, 0, W, H);
  }
  return c;
}

const RIM = { wood: ['#7a4a22', '#4d2c12'], laminate: ['#2c2723', '#16130f'], steel: ['#8d949a', '#5d646a'], teak: ['#4a2610', '#2a1308'], glass: ['#7fb8ad', '#3e7a70'] };

// Floor + shadow + table body + top: cached per (table, size).
function makeScene(t, W, H, ox, oy, sc, dpr) {
  const c = document.createElement('canvas'); c.width = W * dpr; c.height = H * dpr; const x = c.getContext('2d'); x.scale(dpr, dpr);
  const f0 = t.floor[0], f1 = t.floor[1], ts = Math.max(60, sc * 18);
  for (let yy = 0; yy < H; yy += ts) for (let xx = 0; xx < W; xx += ts) { x.fillStyle = ((xx / ts + yy / ts) | 0) % 2 ? f0 : f1; if (t.kind === 'teak' || t.kind === 'glass') x.fillStyle = (xx / ts | 0) % 2 ? f0 : f1; x.fillRect(xx, yy, ts + 1, ts + 1); }
  x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1; for (let xx = 0; xx < W; xx += ts) { x.beginPath(); x.moveTo(xx, 0); x.lineTo(xx, H); x.stroke(); } for (let yy = 0; yy < H; yy += ts) { x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); }
  const vg = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .25, W / 2, H / 2, Math.max(W, H) * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.65)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
  const tw = t.w * sc, th = t.h * sc, left = ox - tw / 2, top = oy - th / 2, thick = Math.max(6, sc * 2.6), rad = Math.max(6, sc * 1.6);
  x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = sc * 6; x.shadowOffsetY = sc * 3.5; x.fillStyle = '#000'; rr(x, left, top + thick, tw, th, rad); x.fill(); x.restore();
  const [r0, r1] = RIM[t.kind]; const rg = x.createLinearGradient(0, top, 0, top + th + thick); rg.addColorStop(0, r0); rg.addColorStop(1, r1);
  x.fillStyle = rg; rr(x, left, top + thick, tw, th, rad); x.fill(); rr(x, left, top, tw, th, rad); x.fill();
  x.save(); rr(x, left, top, tw, th, rad); x.clip(); x.drawImage(makeTableTop(t, Math.round(tw), Math.round(th)), left, top); x.restore();
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 1.5; rr(x, left + .75, top + .75, tw - 1.5, th - 1.5, rad); x.stroke();
  return c;
}
function tablePreview(t, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), c = document.createElement('canvas');
  c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px';
  const sc = Math.min((w - 16) / t.w, (h - 16) / t.h);
  c.getContext('2d').drawImage(makeScene(t, w, h, w / 2, h / 2 - 3, sc, dpr), 0, 0, w * dpr, h * dpr);
  return c;
}
