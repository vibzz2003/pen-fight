'use strict';
// ---------------------------------------------------------------------------
// WebGL first-person renderer: a perspective camera that sits at a player's
// seat (and can orbit the table), the table as a real 3D slab with legs, a
// room around it, and pens as textured cylinders with shadows.
// World coords from the game are (x, y); here they become GL (x, -y, z) so the
// picture is never mirrored. z is up, table top is z = 0.
// ---------------------------------------------------------------------------
const R3 = (() => {
  const FLOORZ = -74, SLAB = 3.2, FOV = .82;
  const cam = { psi: Math.PI, alpha: .74, zoom: 1, tpsi: Math.PI, talpha: .74, tzoom: 1 };
  let gl, prog, U = {}, W = 1, H = 1, dpr = 1, margins = { top: 60, bottom: 104 }, aniso = null;
  let E = [0, 0, 0], F = [1, 0, 0], Rt = [0, 1, 0], Up = [0, 0, 1], tanH = Math.tan(FOV / 2), asp = 1, sx = 0, sy = 0;
  let VP = new Float32Array(16), scene = null;
  const pcache = {};

  // ---- small vector / matrix helpers
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
  function model(x, y, z, ang, roll, scx, scy, scz) { // T * Rz(ang) * Rx(roll) * S   (x,y,z already GL)
    const c = Math.cos(ang), s = Math.sin(ang), cp = Math.cos(roll), sp = Math.sin(roll);
    return new Float32Array([c * scx, s * scx, 0, 0, -s * cp * scy, c * cp * scy, sp * scy, 0, s * sp * scz, -c * sp * scz, cp * scz, 0, x, y, z, 1]);
  }
  const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  // ---- camera
  function basisAt(R) {
    const ca = Math.cos(cam.alpha), e = [Math.cos(cam.psi) * ca * R, Math.sin(cam.psi) * ca * R, Math.sin(cam.alpha) * R];
    const f = norm([-e[0], -e[1], -e[2]]), r = norm(cross(f, [0, 0, 1])), u = cross(r, f);
    return { e, f, r, u };
  }
  function projWith(b, p) { const v = [p[0] - b.e[0], p[1] - b.e[1], p[2] - b.e[2]], zc = dot(v, b.f); return [dot(v, b.r) / (zc * tanH * asp), dot(v, b.u) / (zc * tanH), zc]; }
  function tableCorners() { const t = scene.table, hw = t.w / 2, hh = t.h / 2; return [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0], [-hw, -hh, -SLAB], [hw, hh, -SLAB]]; }
  function bbox(R) {
    const b = basisAt(R); let x0 = 9, x1 = -9, y0 = 9, y1 = -9, ok = true;
    for (const p of tableCorners()) { const q = projWith(b, p); if (q[2] < 2) ok = false; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    return { x0, x1, y0, y1, ok };
  }
  function region() { return { x0: -.95, x1: .95, y0: -1 + 2 * margins.bottom / H, y1: 1 - 2 * margins.top / H }; }
  function updateCamera() {
    if (!scene) return;
    const g = region(), rw = g.x1 - g.x0, rh = g.y1 - g.y0;
    let lo = 12, hi = 900;
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2, bb = bbox(m); (bb.ok && bb.x1 - bb.x0 <= rw && bb.y1 - bb.y0 <= rh) ? hi = m : lo = m; }
    const Rr = hi * cam.zoom, bb = bbox(Rr), bs = basisAt(Rr);
    sx = (g.x0 + g.x1) / 2 - (bb.x0 + bb.x1) / 2; sy = (g.y0 + g.y1) / 2 - (bb.y0 + bb.y1) / 2;
    E = bs.e; F = bs.f; Rt = bs.r; Up = bs.u;
    const P = new Float32Array(16), f = 1 / Math.tan(FOV / 2), n = 4, fa = 2500;
    P[0] = f / asp; P[5] = f; P[8] = -sx; P[9] = -sy; P[10] = (fa + n) / (n - fa); P[11] = -1; P[14] = 2 * fa * n / (n - fa);
    const V = new Float32Array([Rt[0], Up[0], -F[0], 0, Rt[1], Up[1], -F[1], 0, Rt[2], Up[2], -F[2], 0, -dot(Rt, E), -dot(Up, E), dot(F, E), 1]);
    VP = mul(P, V);
  }
  function step(dt) {
    const k = 1 - Math.exp(-dt * 5.5); let d = cam.tpsi - cam.psi; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    cam.psi += d * k; cam.alpha += (cam.talpha - cam.alpha) * k; cam.zoom += (cam.tzoom - cam.zoom) * k;
  }
  // game (x,y,z) -> CSS pixel [x, y, depth]
  function project(x, y, z = 0) {
    const q = projWith({ e: E, f: F, r: Rt, u: Up }, [x, -y, z]);
    return [(q[0] + sx + 1) / 2 * W, (1 - (q[1] + sy)) / 2 * H, q[2]];
  }
  // CSS pixel -> game (x,y) on the plane at height z
  function unproject(px, py, z = 0) {
    const nx = px / W * 2 - 1 - sx, ny = 1 - py / H * 2 - sy;
    const ray = [F[0] + nx * tanH * asp * Rt[0] + ny * tanH * Up[0], F[1] + nx * tanH * asp * Rt[1] + ny * tanH * Up[1], F[2] + nx * tanH * asp * Rt[2] + ny * tanH * Up[2]];
    const t = (z - E[2]) / ray[2];
    return { x: E[0] + ray[0] * t, y: -(E[1] + ray[1] * t) };
  }
  function pxPerCm(x, y, z = 0) { const a = project(x, y, z), h = Math.hypot(Rt[0], Rt[1]) || 1, b = project(x + Rt[0] / h, y - Rt[1] / h, z); return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  const rightGame = () => { const h = Math.hypot(Rt[0], Rt[1]) || 1; return [Rt[0] / h, -Rt[1] / h]; };
  const towardGame = () => [Math.cos(cam.psi), -Math.sin(cam.psi)];

  // ---- GL plumbing
  const VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec2 a_uv; layout(location=2) in float a_shade;
uniform mat4 u_vp, u_model; out vec2 v_uv; out float v_shade; out vec3 v_world;
void main(){ vec4 w=u_model*vec4(a_pos,1.0); v_world=w.xyz; v_uv=a_uv; v_shade=a_shade; gl_Position=u_vp*w; }`;
  const FS = `#version 300 es
precision highp float; in vec2 v_uv; in float v_shade; in vec3 v_world; out vec4 o;
uniform sampler2D u_tex; uniform int u_mode; uniform vec4 u_color; uniform vec3 u_eye, u_fog; uniform float u_fogd;
void main(){
  vec4 c;
  if(u_mode==0){ c=texture(u_tex,v_uv); if(c.a<0.06) discard; c.rgb*=v_shade*u_color.rgb; c*=u_color.a; }
  else if(u_mode==1){ c=vec4(u_color.rgb*v_shade*u_color.a,u_color.a); }
  else { float a=texture(u_tex,v_uv).a*u_color.a; if(a<0.004) discard; c=vec4(u_color.rgb*a,a); }
  if(u_mode<2){ float l=0.70+0.42*exp(-dot(v_world.xy,v_world.xy)/(2.0*75.0*75.0)); c.rgb*=l; }
  float f=1.0-exp(-distance(v_world,u_eye)*u_fogd); c.rgb=mix(c.rgb,u_fog*c.a,f*0.75);
  o=c; }`;
  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false }); if (!gl) return false;
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    for (const n of ['u_vp', 'u_model', 'u_tex', 'u_mode', 'u_color', 'u_eye', 'u_fog', 'u_fogd']) U[n] = gl.getUniformLocation(prog, n);
    aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  function resize(w, h, d, m) { W = w; H = h; dpr = d; asp = w / h; if (m) margins = m; }
  function mesh(v) { // v: flat [x,y,z,u,v,shade]*n
    const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
    return { vao, count: v.length / 6 };
  }
  function quad(out, P, UV, S) { for (const i of [0, 1, 2, 0, 2, 3]) out.push(P[i][0], P[i][1], P[i][2], UV[i][0], UV[i][1], S[i]); }
  function tex(canvas, repeat) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  }
  const rgb = h => { const [r, g, b] = hex2rgb(h); return [r / 255, g / 255, b / 255]; };


  // ---- classroom dressing: rows of bench desks and chairs, bags, a blackboard at each end, and paper balls
  const BALL_COL = [[.97, .96, .9], [.95, .93, .8], [.9, .93, .98], [.98, .88, .88]];
  function classroom(t, FZ, sides) {
    const hw = t.w / 2, hh = t.h / 2, P = {}, add = (c, x0, y0, z0, x1, y1, z1, ss) => { sides(P[c] || (P[c] = []), x0, y0, z0, x1, y1, z1, ss); const o = P[c]; quad(o, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[0, 0], [0, 0], [0, 0], [0, 0]], [1, 1, 1, 1]); };
    const SS = [.88, .7, .8, .62];
    const desk = (cx, cy, w, h, face) => {
      add('#b9885a', cx - w / 2, cy - h / 2, -2.6, cx + w / 2, cy + h / 2, 0, SS);
      add('#4a4f57', cx - w / 2 + 3, cy - h / 2 + 3, FZ, cx - w / 2 + 5, cy - h / 2 + 5, -2.6, SS); add('#4a4f57', cx + w / 2 - 5, cy - h / 2 + 3, FZ, cx + w / 2 - 3, cy - h / 2 + 5, -2.6, SS);
      add('#4a4f57', cx - w / 2 + 3, cy + h / 2 - 5, FZ, cx - w / 2 + 5, cy + h / 2 - 3, -2.6, SS); add('#4a4f57', cx + w / 2 - 5, cy + h / 2 - 5, FZ, cx + w / 2 - 3, cy + h / 2 - 3, -2.6, SS);
      add('#8a6a45', cx - w / 2 + 4, cy - h / 2 + 4, -14, cx + w / 2 - 4, cy + h / 2 - 4, -12, SS); // book shelf under the top
      const sx_ = face * (w / 2 + 15), col = ['#2f6fb2', '#d9822b', '#3f9a6a', '#c24a4a'][Math.abs(Math.round(cx * 7 + cy * 3)) % 4];
      add(col, cx - sx_ - 11, cy - 11, -37, cx - sx_ + 11, cy + 11, -34, SS);                       // chair seat
      add(col, cx - sx_ - 12 * face - 1.5, cy - 11, -34, cx - sx_ - 12 * face + 1.5, cy + 11, -8, SS); // chair back
      for (const a of [-1, 1]) for (const b of [-1, 1]) add('#4a4f57', cx - sx_ + a * 9 - .7, cy + b * 9 - .7, FZ, cx - sx_ + a * 9 + .7, cy + b * 9 + .7, -37, SS);
      if (((cx * 13 + cy * 7) | 0) % 3 === 0) add(['#1f3a5f', '#8b2d2d', '#2d6a4f'][Math.abs((cx + cy) | 0) % 3], cx - sx_ - 28, cy - 8, FZ, cx - sx_ - 18, cy + 8, FZ + 27, SS); // school bag on the floor
    };
    for (const gx of [-3, -2, -1, 0, 1, 2, 3]) for (const gy of [-2, -1, 0, 1, 2]) {
      if (!gx && !gy) continue;
      const cx = gx * (t.w + 26), cy = gy * (t.h + 44); if (Math.abs(cx) < t.w * 1.5 && Math.abs(cy) < t.h * 2.2 && Math.abs(gy) < 1.5 && Math.abs(gx) < 1.5) continue;
      desk(cx, cy, t.w, t.h, gx >= 0 ? 1 : -1);
    }
    for (const sd of [-1, 1]) {   // blackboards on stands, one behind each player
      const bx = sd * 330; add('#5b3a1e', bx - 3, -120, FZ, bx + 3, 120, FZ + 135, SS); add('#27493a', bx - sd * 3.5, -112, FZ + 20, bx - sd * 3.5 + sd * .1, 112, FZ + 128, [.85, .85, .85, .85]);
      add('#e8e2d0', bx - sd * 5, -100, FZ + 20, bx - sd * 5, 100, FZ + 22, SS);
    }
    const lists = Object.keys(P).map(c => ({ mesh: mesh(P[c]), color: [...rgb(c), 1] }));
    // chalk scribbles on each blackboard
    const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 400; const q = bc.getContext('2d'); q.fillStyle = '#27493a'; q.fillRect(0, 0, 1024, 400);
    q.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 6; i++) q.fillRect(Math.random() * 900, Math.random() * 360, 220, 40);
    q.fillStyle = '#f4f1e4'; q.font = 'bold 54px "Comic Sans MS", cursive, sans-serif'; q.fillText('Maths — Chapter 5', 60, 90); q.font = '40px "Comic Sans MS", cursive, sans-serif';
    q.fillText('x² + 5x + 6 = 0', 60, 170); q.fillText('(x+2)(x+3) = 0', 60, 230); q.fillStyle = '#ffe28a'; q.fillText('HOMEWORK: Ex 5.2  Q1–10', 60, 320);
    q.strokeStyle = '#f4f1e4'; q.lineWidth = 4; q.beginPath(); q.moveTo(700, 260); q.lineTo(900, 120); q.lineTo(900, 260); q.closePath(); q.stroke();
    q.font = '34px "Comic Sans MS", cursive'; q.fillText('c² = a² + b²', 690, 310);
    const boards = [], u4 = [[0, 1], [1, 1], [1, 0], [0, 0]];
    for (const sd of [-1, 1]) { const bx = sd * 330 - sd * 3.6; quad(boards, sd > 0 ? [[bx, 112, FZ + 20], [bx, -112, FZ + 20], [bx, -112, FZ + 128], [bx, 112, FZ + 128]] : [[bx, -112, FZ + 20], [bx, 112, FZ + 20], [bx, 112, FZ + 128], [bx, -112, FZ + 128]], u4, [1, 1, 1, 1]); }
    // paper-ball + soft blob meshes
    const bv = [], N = 10, Mx = 7, hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
    const pt = (i, j) => { const th = Math.PI * j / Mx, ph = 2 * Math.PI * i / N, r = 1 + (hs(i % N, j) - .5) * .28, x = Math.sin(th) * Math.cos(ph), y = Math.sin(th) * Math.sin(ph), z = Math.cos(th); return { P: [x * r, y * r, z * r], s: .52 + .36 * (z * .5 + .5) + (hs(i % N + 3, j + 5) - .5) * .3 }; };
    for (let j = 0; j < Mx; j++) for (let i = 0; i < N; i++) { const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1); quad(bv, [a.P, b.P, c.P, d.P], u4, [a.s, b.s, c.s, d.s]); }
    const bl = document.createElement('canvas'); bl.width = bl.height = 64; const bx_ = bl.getContext('2d'), gr = bx_.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); bx_.fillStyle = gr; bx_.fillRect(0, 0, 64, 64);
    const unit = []; quad(unit, [[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0]], u4, [1, 1, 1, 1]);
    // paper balls lying around: on the floor, on desks and in the corners of the main table
    const rr = mulberry(31), rest = [];
    for (let i = 0; i < 26; i++) { let x, y; do { x = (rr() * 2 - 1) * 260; y = (rr() * 2 - 1) * 190; } while (Math.abs(x) < hw + 8 && Math.abs(y) < hh + 8); rest.push({ x, y, z: FZ + 2.4, s: 1.2 + rr() * .7, c: i % 4, a: rr() * 6 }); }
    for (const [sx_, sy_] of [[1, 1], [-1, 1], [1, -1]]) rest.push({ x: sx_ * (hw - 2.6), y: sy_ * (hh - 2.4), z: 1.4, s: .8, c: 0, a: sx_ + sy_, table: true });
    return { props: lists, boards: mesh(boards), boardTex: tex(bc), ball: mesh(bv), blobTex: tex(bl), unit: mesh(unit), rest, hw, hh, FZ };
  }
  function flyers(S, now) {      // paper balls being thrown around the room (purely cosmetic)
    const C = S.cls, out = [];
    for (let k = 0; k < 9; k++) {
      const per = 3.2 + (k * 0.77) % 2.6, ph = (now / 1000 + k * 1.9) / per, cyc = Math.floor(ph), u = ph - cyc, rr = mulberry(k * 977 + cyc * 131 + 11);
      const ang0 = rr() * 6.283, r0 = 70 + rr() * 150, ang1 = ang0 + 1.2 + rr() * 3.4, r1 = 70 + rr() * 150;
      let x0 = Math.cos(ang0) * r0 * 1.3, y0 = Math.sin(ang0) * r0, x1 = Math.cos(ang1) * r1 * 1.3, y1 = Math.sin(ang1) * r1;
      const fl = .62; if (u > fl) { out.push({ x: x1, y: y1, z: C.FZ + 2.4, s: 1.3, c: k % 4, a: k, land: true }); continue; }
      const t = u / fl, H = 38 + rr() * 52, z = C.FZ * .45 + (C.FZ + 2.4 - C.FZ * .45) * t * t + 4 * H * t * (1 - t) * (1 - t * .3);
      out.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, z, s: 1.3, c: k % 4, a: t * 9 + k, fly: true, shadow: true });
    }
    return out;
  }

  // ---- the room + table
  const LEG = { wood: '#4d2c12', laminate: '#2c2723', steel: '#7e858b', teak: '#2a1308', glass: '#aab2b8' };
  const WALL = { school: '#8d9b91', study: '#cdbba3', steel: '#a2adb2', teak: '#8e725d', glass: '#bdb4a6' };
  function setScene(t) {
    const hw = t.w / 2, hh = t.h / 2, S = { table: t };
    // table top texture with rounded corners baked into alpha
    const ppc = Math.min(20, 2048 / t.w), tw = Math.round(t.w * ppc), th = Math.round(t.h * ppc);
    const top = document.createElement('canvas'); top.width = tw; top.height = th; const x = top.getContext('2d');
    x.save(); x.beginPath(); x.roundRect(0, 0, tw, th, 1.6 * ppc); x.clip(); x.drawImage(makeTableTop(t, tw, th), 0, 0); x.restore();
    x.strokeStyle = 'rgba(255,255,255,.2)'; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, tw - 2, th - 2, 1.6 * ppc); x.stroke();
    S.topTex = tex(top, false);
    // floor tiles
    const ft = document.createElement('canvas'); ft.width = ft.height = 256; const fx = ft.getContext('2d');
    fx.fillStyle = t.floor[0]; fx.fillRect(0, 0, 256, 256); fx.fillStyle = t.floor[1]; fx.fillRect(0, 0, 128, 128); fx.fillRect(128, 128, 128, 128);
    const rr = mulberry(7); for (let i = 0; i < 900; i++) { fx.fillStyle = `rgba(0,0,0,${rr() * .06})`; fx.fillRect(rr() * 256, rr() * 256, 2, 2); }
    fx.strokeStyle = 'rgba(0,0,0,.35)'; fx.lineWidth = 3; fx.strokeRect(0, 0, 256, 256); fx.beginPath(); fx.moveTo(128, 0); fx.lineTo(128, 256); fx.moveTo(0, 128); fx.lineTo(256, 128); fx.stroke();
    S.floorTex = tex(ft, true);
    const A = [], B = [];
    const FZ = FLOORZ, R = 320, tile = 70; // floor
    quad(A, [[-R, -R, FZ], [R, -R, FZ], [R, R, FZ], [-R, R, FZ]], [[-R / tile, -R / tile], [R / tile, -R / tile], [R / tile, R / tile], [-R / tile, R / tile]], [1, 1, 1, 1]); S.floor = mesh(A);
    // table top (GL y = -game y, so game top row sits at +hh)
    const T = []; quad(T, [[-hw, hh, 0], [hw, hh, 0], [hw, -hh, 0], [-hw, -hh, 0]], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]); S.top = mesh(T);
    // slab + legs + walls as flat-coloured boxes
    const slab = [], legs = [], walls = [];
    const sides = (o, x0, y0, z0, x1, y1, z1, ss) => {
      quad(o, [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], [[0, 0], [0, 0], [0, 0], [0, 0]], [ss[0], ss[0], ss[0] * .8, ss[0] * .8]);
      quad(o, [[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]], [[0, 0], [0, 0], [0, 0], [0, 0]], [ss[1], ss[1], ss[1] * .8, ss[1] * .8]);
      quad(o, [[x1, y1, z1], [x0, y1, z1], [x0, y1, z0], [x1, y1, z0]], [[0, 0], [0, 0], [0, 0], [0, 0]], [ss[2], ss[2], ss[2] * .8, ss[2] * .8]);
      quad(o, [[x0, y1, z1], [x0, y0, z1], [x0, y0, z0], [x0, y1, z0]], [[0, 0], [0, 0], [0, 0], [0, 0]], [ss[3], ss[3], ss[3] * .8, ss[3] * .8]);
    };
    sides(slab, -hw, -hh, -SLAB, hw, hh, 0, [.86, .62, .8, .58]);
    const lg = t.kind === 'teak' ? 3.2 : 2.2, inx = 4, iny = 4;
    for (const sx_ of [-1, 1]) for (const sy_ of [-1, 1]) { const cx = sx_ * (hw - inx - lg), cy = sy_ * (hh - iny - lg); sides(legs, cx - lg, cy - lg, FZ, cx + lg, cy + lg, -SLAB, [.9, .65, .8, .55]); }
    const WR = 300, WT = 230; // room walls: far enough to feel like a room, with a darker skirting band
    const wsh = [.78, 1.0];
    for (const [a, b] of [[[-WR, -WR], [WR, -WR]], [[WR, -WR], [WR, WR]], [[WR, WR], [-WR, WR]], [[-WR, WR], [-WR, -WR]]]) {
      quad(walls, [[a[0], a[1], FZ], [b[0], b[1], FZ], [b[0], b[1], WT], [a[0], a[1], WT]], [[0, 0], [0, 0], [0, 0], [0, 0]], [wsh[0], wsh[0], wsh[1], wsh[1]]);
      quad(walls, [[a[0], a[1], FZ], [b[0], b[1], FZ], [b[0], b[1], FZ + 14], [a[0], a[1], FZ + 14]], [[0, 0], [0, 0], [0, 0], [0, 0]], [.5, .5, .5, .5]);
    }

    if (t.id === 'school') S.cls = classroom(t, FZ, sides);
    S.slab = mesh(slab); S.legs = mesh(legs); S.walls = mesh(walls);
    S.cSlab = rgb(RIM[t.kind][0]); S.cLeg = rgb(LEG[t.kind]); S.cWall = rgb(WALL[t.id]); S.fog = rgb(WALL[t.id]).map(v => v * .35);
    scene = S;
  }

  // ---- pens
  function penRes(pen) {
    const spr = penSprite(pen); let r = pcache[pen.id]; if (r && r.spr === spr) return r;
    const L = pen.len, rad = pen.dia * THICK / 2, hcm = spr._hcm, pad = SPR_PAD, M = 24, v = [];
    const uvOf = (xc, yc) => [(xc + L / 2 + pad) / (L + 2 * pad), (yc * hcm / (2 * rad) + hcm / 2 + pad) / (hcm + 2 * pad)];
    for (let j = 0; j < M; j++) {
      const p0 = 2 * Math.PI * j / M, p1 = 2 * Math.PI * (j + 1) / M;
      const pt = (p, xc) => { const yc = rad * Math.cos(p), z = rad + rad * Math.sin(p); return { P: [xc, -yc, z], uv: uvOf(xc, yc), s: .42 + .58 * (.5 + .5 * Math.sin(p)) }; };
      const a = pt(p0, -L / 2), b = pt(p0, L / 2), c = pt(p1, L / 2), d = pt(p1, -L / 2);
      quad(v, [a.P, b.P, c.P, d.P], [a.uv, b.uv, c.uv, d.uv], [a.s, b.s, c.s, d.s]);
    }
    const caps = [-1, 1].map(sd => { const o = []; for (let j = 0; j < M; j++) { const p0 = 2 * Math.PI * j / M, p1 = 2 * Math.PI * (j + 1) / M; o.push(sd * L / 2, 0, rad, 0, 0, .8, sd * L / 2, -rad * Math.cos(p0), rad + rad * Math.sin(p0), 0, 0, .8, sd * L / 2, -rad * Math.cos(p1), rad + rad * Math.sin(p1), 0, 0, .8); } return mesh(o); });
    const unit = []; quad(unit, [[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0]], [[0, 1], [1, 1], [1, 0], [0, 0]], [1, 1, 1, 1]);
    // blurred drop shadow + glow ring baked from the sprite
    const sh = document.createElement('canvas'); sh.width = spr.width; sh.height = spr.height; const sx_ = sh.getContext('2d'); sx_.filter = 'blur(7px) brightness(0)'; sx_.drawImage(spr, 0, 0);
    const hp = 1.3, K = 26, hw = Math.ceil((L + 2 * hp) * K), hh = Math.ceil((rad * 2 + 2 * hp) * K), ha = document.createElement('canvas'); ha.width = hw; ha.height = hh; const hx = ha.getContext('2d');
    hx.strokeStyle = '#fff'; hx.shadowColor = '#fff'; hx.shadowBlur = .5 * K; hx.lineWidth = .22 * K; hx.beginPath(); hx.roundRect(hp * K - .3 * K, hp * K - .3 * K, (L + .6) * K, (rad * 2 + .6) * K, (rad + .3) * K); hx.stroke(); hx.stroke();
    const caps_c = [rgb(pen.look.nose), rgb(pen.look.cap)].map((c, i) => spr._photo ? [.6, .6, .62] : c);
    return pcache[pen.id] = { spr, tex: tex(spr), mesh: mesh(v), caps, capCol: caps_c, unit: mesh(unit), shTex: tex(sh), haTex: tex(ha), shW: spr.width / SPR_K, shH: spr.height / SPR_K, haW: hw / K, haH: hh / K };
  }
  function drawM(m, mode, t, color, mdl) {
    gl.bindVertexArray(m.vao); gl.uniform1i(U.u_mode, mode); gl.uniform4fv(U.u_color, color); gl.uniformMatrix4fv(U.u_model, false, mdl);
    if (t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(U.u_tex, 0); }
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
  }

  // o: { teamColors:[hex,hex], pulse:0..1 (or -1 none), ghost:{b,angle}|null }
  function draw(bodies, o) {
    if (!scene) return;
    updateCamera();
    gl.viewport(0, 0, W * dpr, H * dpr); const fc = scene.fog; gl.clearColor(fc[0], fc[1], fc[2], 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog); gl.uniformMatrix4fv(U.u_vp, false, VP); gl.uniform3fv(U.u_eye, E); gl.uniform3fv(U.u_fog, fc); gl.uniform1f(U.u_fogd, .0042);
    const S = scene, white = [1, 1, 1, 1];
    drawM(S.floor, 0, S.floorTex, white, IDENT);
    drawM(S.walls, 1, null, [...S.cWall, 1], IDENT);
    drawM(S.legs, 1, null, [...S.cLeg, 1], IDENT);
    drawM(S.slab, 1, null, [...S.cSlab, 1], IDENT);
    drawM(S.top, 0, S.topTex, white, IDENT);
    if (scene.cls) { // classroom: desks, chairs, boards, paper balls
      const C = scene.cls; for (const p of C.props) drawM(p.mesh, 1, null, p.color, IDENT); drawM(C.boards, 0, C.boardTex, white, IDENT);
      const balls = [...C.rest, ...flyers(scene, performance.now())];
      for (const q of balls) { const col = BALL_COL[q.c]; drawM(C.ball, 1, null, [col[0], col[1], col[2], 1], model(q.x, -q.y, q.z, q.a, q.fly ? q.a * .7 : 0, q.s * 1.6, q.s * 1.6, q.s * 1.6)); }
      gl.depthMask(false);
      for (const q of balls) if (q.fly) { const onT = Math.abs(q.x) < C.hw && Math.abs(q.y) < C.hh, zz = onT ? .06 : C.FZ + .1, hgt = q.z - zz, a = Math.max(.1, .55 - hgt / 140) * (onT ? 1 : .6); drawM(C.unit, 2, C.blobTex, [0, 0, 0, a], model(q.x, -q.y, zz, 0, 0, 4.2 + hgt * .02, 4.2 + hgt * .02, 1)); }
      gl.depthMask(true);
    }
    gl.depthMask(false);
    // halos and shadows on the table surface
    for (const b of bodies) {
      if (b.state !== 'ok') continue;
      const r = penRes(b.pen), cs = (b.s0 + b.s1) / 2, cx = b.x + Math.cos(b.a) * cs, cy = b.y + Math.sin(b.a) * cs;
      drawM(r.unit, 2, r.shTex, [0, 0, 0, .55], model(cx + .9, -(cy + 1.3), .04, -b.a, 0, r.shW, r.shH, 1));
      const tc = rgb(o.teamColors[b.team]), sel = o.pulse >= 0 && b.team === o.turn;
      drawM(r.unit, 2, r.haTex, [...tc, .85], model(cx, -cy, .07, -b.a, 0, r.haW, r.haH, 1));
      if (sel) drawM(r.unit, 2, r.haTex, [1, 1, 1, .15 + .5 * o.pulse], model(cx, -cy, .09, -b.a, 0, r.haW * 1.12, r.haH * 1.25, 1));
    }
    gl.depthMask(true);
    for (const b of bodies) {
      const r = penRes(b.pen), cs = (b.s0 + b.s1) / 2, cx = b.x + Math.cos(b.a) * cs, cy = b.y + Math.sin(b.a) * cs;
      let z = 0, roll = 0;
      if (b.state === 'falling') { const t = b.fallT; z = -Math.min(-FLOORZ, 490 * t * t); roll = t * 7; } else if (b.state === 'gone') { z = FLOORZ; roll = 0; }
      const mdl = model(cx, -cy, z, -b.a, roll, 1, 1, 1);
      drawM(r.mesh, 0, r.tex, white, mdl); drawM(r.caps[0], 1, null, [...r.capCol[0], 1], mdl); drawM(r.caps[1], 1, null, [...r.capCol[1], 1], mdl);
    }
    if (o.ghost) { // where the pen turns to for middle / long hits
      gl.depthMask(false); const b = o.ghost.b, r = penRes(b.pen), cs = (b.s0 + b.s1) / 2, cx = b.x + Math.cos(o.ghost.angle) * cs, cy = b.y + Math.sin(o.ghost.angle) * cs;
      drawM(r.mesh, 0, r.tex, [1, 1, 1, .42], model(cx, -cy, .15, -o.ghost.angle, 0, 1, 1, 1)); gl.depthMask(true);
    }
  }
  return { cam, init, resize, setScene, step, draw, project, unproject, pxPerCm, rightGame, towardGame, get ready() { return !!scene; } };
})();
