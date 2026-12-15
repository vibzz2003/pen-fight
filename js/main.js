'use strict';
// ---------------------------------------------------------------------------
// Game controller: menus, modes (2P / 2v2 / tournament), turn flow, input,
// rendering, HUD, gyro tilt.
// ---------------------------------------------------------------------------
const $ = s => document.querySelector(s);
const cv = $('#cv'), ctx = cv.getContext('2d');
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const COLORS = ['#ef5350', '#4c8dff'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const GM = {
  phase: 'menu', cfg: null, W: null, turn: 0, firstTurn: 0, roundNo: 1, scores: [0, 0], move: 'normal',
  aim: null, restT: 0, moveT: 0, paused: false, tok: 0, tilt: { x: 0, y: 0 }, tiltRaw: { x: 0, y: 0 }, tour: null,
  sc: 1, ox: 0, oy: 0, VW: 0, VH: 0, dpr: 1, scene: null, last: 0, bannerT: 0,
};

/* ------------------------------ setup screen ------------------------------ */
let SU = null;
function newSetup(mode) {
  SU = { mode, cat: 'heavy', slots: [], active: 0, table: 'school', toWin: 2, diff: 'medium', cpu: true, rotate: true, names: ['Player 1', 'Player 2'] };
  resetSlots();
}
function slotDefs() {
  return SU.mode === 'duel' ? [{ t: 0, l: 'Player 1' }, { t: 1, l: 'Player 2' }]
    : SU.mode === 'team' ? [{ t: 0, l: 'Red · Pen 1' }, { t: 0, l: 'Red · Pen 2' }, { t: 1, l: 'Blue · Pen 1' }, { t: 1, l: 'Blue · Pen 2' }]
      : [{ t: 0, l: 'Your pen' }];
}
function resetSlots() {
  const pool = PENS.filter(p => p.cat === SU.cat), n = slotDefs().length;
  SU.slots = Array.from({ length: n }, (_, i) => pool[i % pool.length].id); SU.active = 0;
}
function penStats(p) {
  const v = vmaxOf(p);
  return [['Weight', p.mass / 40], ['Reach', (p.len - 12.5) / 2.8], ['Launch', v / 300], ['Slide', (1.4 - p.grip) / .75], ['Bounce', p.bounce / .6]];
}
function gripName(mu) { return mu < .18 ? 'Very slippery' : mu < .25 ? 'Slick' : mu < .3 ? 'Smooth' : 'Grippy'; }

function renderSetup() {
  const el = $('#setupBody'), titles = { duel: '1 vs CPU', team: '2 vs 2', tour: 'Tournament' };
  const defs = slotDefs();
  el.innerHTML = `
    <div class="topbar"><button class="btn sm" id="sBack">← Menu</button><h2 style="margin:0">${titles[SU.mode]}</h2><span style="width:70px"></span></div>
    <div class="sec"><h2>1 · Pen category <small>everyone fights within the same weight class</small></h2>
      <div class="cats">${CATEGORIES.map(c => `<button class="cat ${SU.cat === c.id ? 'on' : ''}" data-cat="${c.id}"><b>${c.name}</b><div>${c.sub}<br>${c.blurb}</div></button>`).join('')}</div></div>
    <div class="sec"><h2>2 · Choose pens <small>tap a slot, then tap a pen</small></h2>
      <div class="slots">${defs.map((d, i) => `<div class="slot t${d.t} ${SU.active === i ? 'on' : ''}" data-slot="${i}"><small>${d.l}</small><div class="nm">${esc(PEN[SU.slots[i]].brand + ' ' + PEN[SU.slots[i]].name)}</div>${SU.mode !== 'team' && (SU.mode === 'tour' || i === 0 || !SU.cpu) ? `<input data-name="${i}" maxlength="14" value="${esc(SU.names[i] || '')}" placeholder="Name">` : ''}</div>`).join('')}</div>
      <div class="pens">${PENS.filter(p => p.cat === SU.cat).map(p => `<button class="pen ${SU.slots[SU.active] === p.id ? 'sel' : ''}" data-pen="${p.id}"><div class="pv" data-pv="${p.id}"></div><div class="br">${p.brand}</div><div class="nm">${p.name}</div><div class="mt">${p.mass} g · ${p.len} cm</div>${penStats(p).map(([n, v]) => `<div class="stat"><span>${n}</span><i><b style="width:${Math.round(clamp(v, .08, 1) * 100)}%"></b></i></div>`).join('')}</button>`).join('')}</div></div>
    <div class="sec"><h2>3 · Choose the table <small>real surfaces, real friction</small></h2>
      <div class="tabs">${TABLES.map(t => `<button class="tab ${SU.table === t.id ? 'on' : ''}" data-table="${t.id}"><div data-tv="${t.id}"></div><b>${t.name}</b><small>${t.w}×${t.h} cm · ${gripName(t.mu)}<br>${t.blurb}</small></button>`).join('')}</div></div>
    <div class="sec"><h2>4 · Match options</h2><div class="opts">
      <label>Rounds to win <select id="oWin">${[1, 2, 3].map(n => `<option ${SU.toWin === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>CPU skill <select id="oDiff">${['easy', 'medium', 'hard'].map(d => `<option ${SU.diff === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
      ${SU.mode === 'tour' ? `<label><input type="checkbox" id="oRot" ${SU.rotate ? 'checked' : ''}> Different table each round</label>` : ''}
    </div></div>
    <div class="row" style="margin-top:18px"><button class="btn pri" id="sGo" style="font-size:20px;padding:14px 46px">${SU.mode === 'tour' ? 'Enter tournament' : 'Start fight'}</button></div>
    <p class="sub" style="font-size:12px;margin-top:20px">Pen weights and sizes are approximate real-world figures.</p>`;
  el.querySelectorAll('[data-pv]').forEach(d => d.appendChild(penPreview(PEN[d.dataset.pv], 196, 34)));
  el.querySelectorAll('[data-tv]').forEach(d => d.appendChild(tablePreview(TABLE[d.dataset.tv], 220, 138)));
  const again = () => { const y = $('#setup').scrollTop; renderSetup(); $('#setup').scrollTop = y; };
  $('#sBack').onclick = () => show('menu');
  el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { SU.cat = b.dataset.cat; resetSlots(); again(); });
  el.querySelectorAll('[data-slot]').forEach(b => b.onclick = e => { if (e.target.tagName === 'INPUT') return; SU.active = +b.dataset.slot; again(); });
  el.querySelectorAll('[data-name]').forEach(i => i.oninput = () => { SU.names[+i.dataset.name] = i.value; });
  el.querySelectorAll('[data-pen]').forEach(b => b.onclick = () => { SU.slots[SU.active] = b.dataset.pen; SU.active = (SU.active + 1) % defs.length; again(); });
  el.querySelectorAll('[data-table]').forEach(b => b.onclick = () => { SU.table = b.dataset.table; again(); });
  $('#oWin').onchange = e => SU.toWin = +e.target.value; $('#oDiff').onchange = e => SU.diff = e.target.value;
  if ($('#oRot')) $('#oRot').onchange = e => SU.rotate = e.target.checked;
  $('#sGo').onclick = launchFromSetup;
}
function launchFromSetup() {
  SU.names = SU.names.map((n, i) => (n || '').trim() || `Player ${i + 1}`);
  if (SU.mode === 'tour') return startTour();
  const teams = SU.mode === 'duel'
    ? [{ name: SU.names[0], color: COLORS[0], cpu: false, pens: [SU.slots[0]] }, { name: SU.cpu ? 'CPU' : SU.names[1], color: COLORS[1], cpu: SU.cpu, pens: [SU.slots[1]] }]
    : [{ name: 'Team Red', color: COLORS[0], cpu: false, pens: [SU.slots[0], SU.slots[1]] }, { name: 'Team Blue', color: COLORS[1], cpu: SU.cpu, pens: [SU.slots[2], SU.slots[3]] }];
  startMatch({ mode: SU.mode, teams, tableId: SU.table, toWin: SU.toWin, diff: SU.diff });
}

/* --------------------------------- screens -------------------------------- */
function show(which) {
  for (const id of ['menu', 'setup', 'lobby']) $('#' + id).classList.toggle('hidden', id !== which);
  $('#hud').classList.toggle('hidden', which !== 'game');
  if (which !== 'game') { GM.phase = 'menu'; GM.tok++; GM.W = null; GM.scene = null; GM.aim = null; }
  if (which === 'setup') renderSetup();
}
function modal(html, wide) {
  $('#mbox').className = 'mbox' + (wide ? ' how' : ''); $('#mbox').innerHTML = html; $('#modal').classList.remove('hidden');
}
const closeModal = () => $('#modal').classList.add('hidden');
function howTo() {
  modal(`<h2>How to play</h2><ol>
    <li><b>First-person view.</b> You sit at your end of the table and the camera swings to each player's seat on their turn. Walk around it any time: drag on empty space (or ← →, ⟲ ⟳), tilt with ↑ ↓, scroll to zoom, <b>C</b> = back to your seat, <b>T</b> = top view.</li>
    <li><b>Pull &amp; release.</b> Press on your pen and drag <b>backwards</b>, like a slingshot. The farther you pull, the harder the flick.</li>
    <li><b>Pick a move</b> first (keys <b>1–5</b>): ${MOVES.map(m => `<b>${m.name}</b> — ${m.desc}`).join('<br>')}</li>
    <li><b>Win a round</b> by knocking every enemy pen off the table — a pen falls once its centre of mass leaves the top.</li>
    <li><b>It's real physics:</b> heavy pens launch slower but hit harder; round barrels roll sideways, hex ones dig in; glass is slippery, classroom wood is grippy.</li>
    <li><b>Tilt (phones/tablets):</b> turn on 📱 and tilt your device to tilt the table — pens will slide downhill.</li>
    <li>Turns alternate. <b>Online</b> (1 vs 1 or 2 vs 2): make a room, share the 4-letter code, pick your pen. In 2 vs 2 each player owns one pen and teammates take turns.</li></ol>
    <div class="row"><button class="btn pri" id="mClose">Got it</button></div>`, true);
  $('#mClose').onclick = closeModal;
}

/* -------------------------------- match flow ------------------------------ */
function startMatch(cfg) {
  GM.cfg = cfg; GM.scores = [0, 0]; GM.roundNo = 1; GM.firstTurn = 0; GM.paused = false; GM.seq = 0; GM.tc = [0, 0]; GM.sync = null; GM.pendingShot = null; GM.shooter = -1;
  show('game'); closeModal(); startRound();
}
function startRound() {
  const tok = ++GM.tok, cfg = GM.cfg, T = TABLE[cfg.tableId], bodies = [];
  const R = cfg.online ? mulberry(cfg.online.seed + GM.roundNo * 7919) : Math.random, rr = (a, b) => a + R() * (b - a);   // online: same start positions for everyone
  cfg.teams.forEach((tm, ti) => tm.pens.forEach((id, k) => {
    const n = tm.pens.length, x = (ti ? 1 : -1) * T.w * .21, y = n === 1 ? 0 : (k ? 1 : -1) * T.h * .22;
    const b = makeBody(PEN[id], x + rr(-1, 1), y + rr(-1, 1), Math.PI / 2 + rr(-.12, .12), ti, cfg.mode === 'team' ? (ti ? 'B' : 'A') + (k + 1) : '');
    b.seat = cfg.online ? tm.seats[k] : -1;
    bodies.push(b);
  }));
  GM.W = makeWorld(T, bodies); GM.W.tilt = GM.tilt; GM.aim = null; GM.phase = 'intro'; GM.turn = GM.firstTurn;
  R3.setScene(T); goSeat(true); hud(); showMoves(false);
  banner(`ROUND ${GM.roundNo}`, 1100);
  setTimeout(() => { if (tok === GM.tok) { banner('FIGHT!', 700); beginTurn(); } }, 1250);
}
function beginTurn() {
  GM.aim = null; GM.phase = 'aim'; hud(); goSeat();
  const tm = GM.cfg.teams[GM.turn], on = GM.cfg.online;
  if (on) {
    GM.seq++; const sh = GM.shooter = pickShooter(GM.turn), mine = sh === on.me;
    showMoves(mine); hint(mine ? 'Your turn — press your pen, pull back and release' : `${on.names[sh]} is lining up a shot…`);
    const ps = GM.pendingShot; if (ps && ps.seq === GM.seq) { GM.pendingShot = null; fire(GM.W.bodies[ps.bi], ps.shot); }
    return;
  }
  if (tm.cpu) { GM.phase = 'cpu'; showMoves(false); hint(`${tm.name} is thinking…`); const tok = GM.tok; setTimeout(() => { if (tok === GM.tok && !GM.paused) cpuTurn(); else if (tok === GM.tok) GM.cpuPending = true; }, 700); }
  else { showMoves(true); hint(GM.cfg.mode === 'team' ? `${tm.name}: tap one of your pens, pull back and release` : `${tm.name}: press your pen, pull back and release to fire`); }
}
function pickShooter(team) {   // online: teammates alternate; a player whose pen is gone hands over to their partner
  const mem = GM.cfg.teams[team].seats, alive = mem.filter(s => GM.W.bodies.some(b => b.seat === s && b.state === 'ok')), l = alive.length ? alive : mem;
  return l[GM.tc[team]++ % l.length];
}
const canAct = () => !GM.cfg.online || GM.shooter === GM.cfg.online.me;
const snapshot = () => GM.W.bodies.map(b => [+b.x.toFixed(3), +b.y.toFixed(3), +b.a.toFixed(4), b.state === 'ok' ? 1 : 0]);
function applySnapshot(S) {
  GM.W.bodies.forEach((b, i) => { const q = S[i]; if (!q) return; b.x = q[0]; b.y = q[1]; b.a = q[2]; b.vx = b.vy = b.w = 0; b.snap = null; if (q[3]) { b.state = 'ok'; b.fallT = 0; } else if (b.state === 'ok') b.state = 'gone'; });
}
function finishMove() {
  const on = GM.cfg.online;
  if (on) {
    if (GM.shooter === on.me) NET.send({ t: 'sync', seq: GM.seq, s: snapshot() });   // the shooter's result is the truth
    else if (GM.sync && GM.sync.seq === GM.seq) applySnapshot(GM.sync.s);
    else { GM.phase = 'waitsync'; GM.waitT = 0; return; }
    GM.sync = null;
  }
  endTurn();
}
function cpuTurn() {
  GM.cpuPending = false;
  const r = aiChoose(GM.W, GM.turn, GM.cfg.diff), b = GM.W.bodies[r.bi];
  GM.aim = { b, move: r.shot.move, dx: r.shot.dx, dy: r.shot.dy, power: 0, target: r.shot.power, gs: r.shot.grabS, gn: r.shot.grabN, cpu: true, t: 0, jit: r.shot.jit };
  GM.move = r.shot.move; highlightMove(); hint(`${GM.cfg.teams[GM.turn].name} uses ${MOVES.find(m => m.id === r.shot.move).name}`);
}
function fire(b, shot) {
  applyShot(b, shot); GM.aim = null; GM.phase = 'moving'; GM.restT = 0; GM.moveT = 0; showMoves(false); hint('');
  SFX.whoosh(shot.power);
}
function endTurn() {
  const alive = [0, 1].map(t => GM.W.bodies.filter(b => b.team === t && b.state === 'ok').length);
  if (!alive[0] || !alive[1]) return resolveRound(alive);
  GM.turn = 1 - GM.turn; beginTurn();
}
function resolveRound(alive) {
  if (GM.phase === 'over') return; GM.phase = 'over'; GM.aim = null; showMoves(false); hint('');
  const tok = GM.tok, cfg = GM.cfg;
  if (!alive[0] && !alive[1]) { banner('BOTH OFF! REPLAY', 1700); return void setTimeout(() => tok === GM.tok && startRound(), 1900); }
  const w = alive[0] ? 0 : 1; GM.scores[w]++; hud();
  const humanWon = cfg.online ? cfg.teams[w].seats.includes(cfg.online.me) : !cfg.teams[w].cpu; humanWon ? SFX.win() : SFX.lose();
  banner(`${cfg.teams[w].name.toUpperCase()} TAKES THE ROUND`, 1900);
  setTimeout(() => {
    if (tok !== GM.tok) return;
    if (GM.scores[w] >= cfg.toWin) return matchOver(w);
    GM.roundNo++; GM.firstTurn = 1 - GM.firstTurn; startRound();
  }, 2100);
}
function matchOver(w) {
  const cfg = GM.cfg, tm = cfg.teams[w];
  if (GM.tour) return tourMatchDone(w === 0);
  if (cfg.online) {
    const mine = tm.seats.includes(cfg.online.me);
    modal(`<h2>${mine ? '🏆 You win!' : '😵 ' + esc(tm.name) + ' wins'}</h2><p>${GM.scores[0]} – ${GM.scores[1]} on the ${TABLE[cfg.tableId].name}</p><div class="row"><button class="btn pri" id="mLobby">Back to the room</button></div>`);
    return void ($('#mLobby').onclick = () => NET.send({ t: 'over' }));
  }
  modal(`<h2>🏆 ${esc(tm.name)} wins!</h2><p>${GM.scores[0]} – ${GM.scores[1]} on the ${TABLE[cfg.tableId].name}</p>
    <div class="row"><button class="btn pri" id="mAgain">Rematch</button><button class="btn" id="mSetup">Change setup</button><button class="btn" id="mMenu">Main menu</button></div>`);
  $('#mAgain').onclick = () => startMatch(cfg); $('#mSetup').onclick = () => { closeModal(); show('setup'); }; $('#mMenu').onclick = () => { closeModal(); show('menu'); };
}

/* ------------------------------- tournament ------------------------------- */
const STAGE = ['Quarter-finals', 'Semi-finals', 'Final'];
function startTour() {
  const pool = PENS.filter(p => p.cat === SU.cat);
  const players = [{ name: SU.names[0], pen: SU.slots[0], human: true }];
  shuffle(CPU_NAMES.slice()).slice(0, 7).forEach(n => players.push({ name: n, pen: pickOne(pool).id, human: false }));
  shuffle(players);
  GM.tour = { players, stages: [players.map((_, i) => i)], results: [], stage: 0, champion: null, out: false, su: { ...SU } };
  show('game'); $('#hud').classList.add('hidden'); GM.phase = 'bracket'; showBracket();
}
function me() { return GM.tour.players.findIndex(p => p.human); }
function showBracket(msg) {
  const T = GM.tour, P = T.players, m = me(); $('#hud').classList.add('hidden');
  const col = s => {
    const ids = T.stages[s], res = T.results[s];
    const n = [4, 2, 1][s];
    return `<div class="bcol"><h4>${STAGE[s]}</h4>${Array.from({ length: n }, (_, k) => {
      const a = ids ? ids[2 * k] : null, b = ids ? ids[2 * k + 1] : null, w = res ? res[k] : null;
      const cur = ids && !res && s === T.stage && (a === m || b === m) && !T.out;
      const row = i => i == null ? `<div><span>TBD</span></div>` : `<div class="${w === i ? 'w' : w != null ? 'l' : ''} ${i === m ? 'me' : ''}"><span>${esc(P[i].name)}${i === m ? ' (you)' : ''}</span><small>${esc(PEN[P[i].pen].name)}</small></div>`;
      return `<div class="bm ${cur ? 'cur' : ''}">${row(a)}${row(b)}</div>`;
    }).join('')}</div>`;
  };
  let body;
  if (T.champion != null) {
    const you = T.champion === m; you ? SFX.win() : SFX.lose();
    body = `<h2>${you ? '🏆 You are the champion!' : `${esc(P[T.champion].name)} wins the tournament`}</h2><p>${you ? 'Undefeated across three tables. Legendary.' : 'You were knocked out — pull harder next time.'}</p>
      <div class="row"><button class="btn pri" id="tAgain">New tournament</button><button class="btn" id="tMenu">Main menu</button></div>`;
  } else if (T.out) {
    body = `<h2>Knocked out</h2><p>You went out in the ${STAGE[T.stage - 1]}.</p><div class="row"><button class="btn pri" id="tFin">See who wins</button><button class="btn" id="tMenu">Main menu</button></div>`;
  } else {
    const ids = T.stages[T.stage], pos = ids.indexOf(m), opp = P[ids[pos ^ 1]];
    body = `<h2>${STAGE[T.stage]}</h2><p>${esc(P[m].name)} (${esc(PEN[P[m].pen].name)}) vs <b style="color:#fff">${esc(opp.name)}</b> (${esc(PEN[opp.pen].name)}) · on the ${tourTable().name}</p>
      <div class="row"><button class="btn pri" id="tPlay">Play match</button><button class="btn" id="tMenu">Quit</button></div>`;
  }
  modal(`${msg ? `<p style="color:var(--acc)">${msg}</p>` : ''}<div class="br">${[0, 1, 2].map(col).join('')}</div>${body}`);
  $('#mbox').style.maxWidth = '760px';
  const q = id => $(id) || { set onclick(_) { } };
  q('#tPlay').onclick = playTourMatch; q('#tMenu').onclick = () => { closeModal(); GM.tour = null; show('menu'); };
  q('#tAgain').onclick = () => { closeModal(); GM.tour = null; startTour(); };
  q('#tFin').onclick = () => { simRest(); showBracket(); };
}
function tourTable() {
  const su = GM.tour.su; if (!su.rotate) return TABLE[su.table];
  return TABLES[(TABLES.findIndex(t => t.id === su.table) + GM.tour.stage) % TABLES.length];
}
function playTourMatch() {
  const T = GM.tour, P = T.players, ids = T.stages[T.stage], m = me(), pos = ids.indexOf(m), opp = P[ids[pos ^ 1]];
  closeModal(); $('#mbox').style.maxWidth = '';
  startMatch({ mode: 'duel', toWin: T.su.toWin, diff: T.su.diff, tableId: tourTable().id,
    teams: [{ name: P[m].name, color: COLORS[0], cpu: false, pens: [P[m].pen] }, { name: opp.name, color: COLORS[1], cpu: true, pens: [opp.pen] }] });
}
function simWinner(a, b) { const pa = PEN[a.pen], pb = PEN[b.pen]; return Math.random() < clamp(.5 + (pa.mass - pb.mass) * .01, .3, .7); }
function finishStage(humanWon) {
  const T = GM.tour, ids = T.stages[T.stage], m = me(), res = [];
  for (let k = 0; k < ids.length / 2; k++) {
    const a = ids[2 * k], b = ids[2 * k + 1];
    res.push(a === m || b === m ? (humanWon ? m : (a === m ? b : a)) : (simWinner(T.players[a], T.players[b]) ? a : b));
  }
  T.results[T.stage] = res;
  if (T.stage === 2) T.champion = res[0]; else { T.stages[T.stage + 1] = res; T.stage++; if (!humanWon) T.out = true; }
  if (T.stage === 2 && T.results[2] && !humanWon) T.out = true;
}
function simRest() {
  const T = GM.tour;
  while (T.champion == null) {
    const ids = T.stages[T.stage], res = [];
    for (let k = 0; k < ids.length / 2; k++) res.push(simWinner(T.players[ids[2 * k]], T.players[ids[2 * k + 1]]) ? ids[2 * k] : ids[2 * k + 1]);
    T.results[T.stage] = res; if (T.stage === 2) T.champion = res[0]; else { T.stages[T.stage + 1] = res; T.stage++; }
  }
}
function tourMatchDone(humanWon) {
  const T = GM.tour; $('#hud').classList.add('hidden'); GM.phase = 'bracket'; GM.W = null; GM.scene = null;
  const wasFinal = T.stage === 2; finishStage(humanWon);
  if (wasFinal || !humanWon) { if (!humanWon && T.champion == null) { T.out = true; } else if (!humanWon) T.out = true; }
  showBracket(humanWon ? 'Match won!' : 'Match lost.');
}

/* --------------------------------- HUD ------------------------------------ */
function banner(t, ms) {
  const b = $('#banner'); b.textContent = t; b.classList.add('show'); clearTimeout(GM.bt); GM.bt = setTimeout(() => b.classList.remove('show'), ms);
}
function hint(t) { $('#hint').textContent = t; $('#hint').style.display = t ? '' : 'none'; }
function hud() {
  const cfg = GM.cfg; if (!cfg) return;
  [['#hudA', 0], ['#hudB', 1]].forEach(([sel, i]) => {
    const tm = cfg.teams[i], el = $(sel);
    el.style.setProperty('--c', tm.color); el.classList.toggle('act', GM.turn === i && (GM.phase === 'aim' || GM.phase === 'cpu'));
    el.innerHTML = `<b>${esc(tm.name)}${tm.cpu ? ' 🤖' : ''}</b><small>${tm.pens.map(id => esc(PEN[id].brand + ' ' + PEN[id].name)).join(' + ')}</small><div class="pips">${Array.from({ length: cfg.toWin }, (_, k) => `<span class="pip ${k < GM.scores[i] ? 'f' : ''}"></span>`).join('')}</div>`;
  });
  $('#hudMid').innerHTML = `<b>Round ${GM.roundNo}</b><small>${TABLE[cfg.tableId].name}${GM.tour ? ' · ' + STAGE[GM.tour.stage] : ''}</small>`;
}
function buildMoves() {
  $('#moves').innerHTML = MOVES.map((m, i) => `<button class="mv" data-mv="${m.id}"><i>${m.icon}</i><b>${i + 1}. ${m.name}</b><small>${m.short}</small></button>`).join('');
  document.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { if (GM.phase === 'aim') { GM.move = b.dataset.mv; if (GM.aim && !GM.aim.remote) GM.aim.move = GM.move; sendAim(true); highlightMove(); SFX.click(); } });
}
function highlightMove() { document.querySelectorAll('[data-mv]').forEach(b => b.classList.toggle('on', b.dataset.mv === GM.move)); }
function showMoves(v) { $('#moves').style.display = v ? 'flex' : 'none'; highlightMove(); }

/* ------------------------- camera, overlay, render ------------------------- */
const glc = $('#gl'), ov = cv.getContext('2d'), cam = R3.cam;
const GLOK = R3.init(glc);
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  for (const c of [glc, cv]) { c.width = W * dpr; c.height = H * dpr; }
  GM.VW = W; GM.VH = H; GM.dpr = dpr; R3.resize(W, H, dpr, W < 640 ? { top: 66, bottom: 116 } : { top: 60, bottom: 106 });
}
addEventListener('resize', resize);
const seatOf = team => team === 0 ? Math.PI : 0;           // team 0 sits at the west end, team 1 at the east end
function mySeat() {
  const tm = GM.cfg && GM.cfg.teams; if (!tm) return Math.PI;
  if (GM.cfg.online) return seatOf(tm.findIndex(t => t.seats.includes(GM.cfg.online.me)));
  const t = tm[GM.turn].cpu ? (tm[0].cpu ? 1 : 0) : GM.turn; return seatOf(t);
}
const SEAT_PITCH = .74;
function goSeat(snap) { cam.tpsi = mySeat(); cam.talpha = SEAT_PITCH; cam.tzoom = 1; if (snap) { cam.psi = cam.tpsi; cam.alpha = cam.talpha; cam.zoom = 1; } }
const orbit = d => { cam.tpsi += d; cam.psi = cam.tpsi; };
const ZP = .7; // height of a pen's axis above the table: where the finger grabs
const ppcAt = (x, y) => R3.pxPerCm(x, y, ZP);

function predictDist(b, move, power) {
  const V = vmaxOf(b.pen) * power * (move === 'long' ? 1.3 : move === 'spin' ? .6 : move === 'endspin' ? .2 : 1);
  return V * V / (2 * GM.W.table.mu * b.pen.grip * G);
}
function ghostOf() {
  const A = GM.aim, b = A && A.b; if (!A || !b || b.state !== 'ok' || A.power <= 0 || (A.move !== 'middle' && A.move !== 'long')) return null;
  const ang = Math.atan2(A.dy, A.dx); let t = A.move === 'long' ? ang : ang + Math.PI / 2; const d = wrapPi(t - b.a); if (Math.abs(d) > Math.PI / 2) t += d > 0 ? -Math.PI : Math.PI;
  return { b, angle: t };
}
// ---- 2D overlay, projected onto the table plane
function pth(pts, close) { ov.beginPath(); pts.forEach(([x, y, z], i) => { const p = R3.project(x, y, z); i ? ov.lineTo(p[0], p[1]) : ov.moveTo(p[0], p[1]); }); if (close) ov.closePath(); }
function circle(cx, cy, r, a0 = 0, a1 = Math.PI * 2, z = .12) { const n = Math.max(8, Math.ceil(48 * (a1 - a0) / 6.283)), pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]); } return pts; }
function drawAim() {
  const A = GM.aim, b = A && A.b; if (!A || !b || b.state !== 'ok' || A.power <= 0) return;
  const len = A.power * pullMax(b) * .92 + 1, px = b.x - A.dx * len, py = b.y - A.dy * len, col = `hsl(${120 - 120 * A.power},85%,58%)`, z = .12;
  ov.lineCap = 'round'; ov.lineJoin = 'round';
  // rubber band
  const P0 = R3.project(b.x, b.y, ZP), P1 = R3.project(px, py, z);
  ov.strokeStyle = 'rgba(0,0,0,.4)'; ov.lineWidth = 6; ov.beginPath(); ov.moveTo(P0[0], P0[1]); ov.lineTo(P1[0], P1[1]); ov.stroke();
  ov.strokeStyle = col; ov.lineWidth = 3.5; ov.stroke();
  ov.fillStyle = col; ov.beginPath(); ov.arc(P1[0], P1[1], 7, 0, 7); ov.fill();
  // power ring around the pen
  const R = b.L / 2 + 1.7;
  ov.strokeStyle = 'rgba(255,255,255,.3)'; ov.lineWidth = 2; pth(circle(b.x, b.y, R, 0, 6.283, z), true); ov.stroke();
  ov.strokeStyle = col; ov.lineWidth = 4; pth(circle(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + 6.283 * A.power, z)); ov.stroke();
  const mv = A.move, ang = Math.atan2(A.dy, A.dx);
  ov.strokeStyle = 'rgba(255,182,55,.95)'; ov.fillStyle = 'rgba(255,182,55,.95)'; ov.lineWidth = 3;
  if (mv === 'endspin') {
    const ps = A.gs >= 0 ? 1 : -1, sp = ps > 0 ? b.s1 : b.s0, ca = Math.cos(b.a), sa = Math.sin(b.a), qx = b.x + ca * sp, qy = b.y + sa * sp;
    const ux = -ps * ca, uy = -ps * sa, cr = ux * A.dy - uy * A.dx, sg = cr >= 0 ? 1 : -1, a0 = Math.atan2(uy, ux);
    const pv = R3.project(qx, qy, ZP); ov.beginPath(); ov.arc(pv[0], pv[1], 7, 0, 7); ov.fill();
    ov.setLineDash([7, 6]); pth(circle(qx, qy, b.L, a0, a0 + sg * 1.5, z)); ov.stroke(); ov.setLineDash([]);
  } else if (mv === 'spin') {
    const sg = A.gn >= 0 ? 1 : -1;
    for (const o of [0, Math.PI]) { const a0 = o + (sg > 0 ? .3 : -.3), r = b.L * .38; pth(circle(b.x, b.y, r, a0, a0 + sg * 1.2, z)); ov.stroke(); const ae = a0 + sg * 1.2, e = R3.project(b.x + Math.cos(ae) * r, b.y + Math.sin(ae) * r, z), t1 = R3.project(b.x + Math.cos(ae - sg * .3) * (r + 1), b.y + Math.sin(ae - sg * .3) * (r + 1), z), t2 = R3.project(b.x + Math.cos(ae - sg * .3) * (r - 1), b.y + Math.sin(ae - sg * .3) * (r - 1), z); ov.beginPath(); ov.moveTo(t1[0], t1[1]); ov.lineTo(e[0], e[1]); ov.lineTo(t2[0], t2[1]); ov.stroke(); }
  }
  if (mv !== 'endspin') { // predicted slide: dashes laid on the table, so they foreshorten properly
    const dist = Math.min(predictDist(b, mv, A.power), 140), sx0 = b.L / 2 + 1; ov.strokeStyle = 'rgba(255,255,255,.9)'; ov.lineWidth = 3.2;
    for (let d = sx0; d < dist; d += 2.2) { const e = Math.min(d + 1.2, dist); pth([[b.x + A.dx * d, b.y + A.dy * d, z], [b.x + A.dx * e, b.y + A.dy * e, z]]); ov.stroke(); }
    const ex = b.x + A.dx * dist, ey = b.y + A.dy * dist, h = 2.2;
    pth([[ex + A.dx * h, ey + A.dy * h, z], [ex - A.dy * h * .6, ey + A.dx * h * .6, z], [ex + A.dy * h * .6, ey - A.dx * h * .6, z]], true); ov.fillStyle = 'rgba(255,255,255,.92)'; ov.fill();
  }
  ov.font = '700 15px system-ui'; ov.textAlign = 'center'; ov.lineWidth = 4; ov.strokeStyle = 'rgba(0,0,0,.7)'; ov.fillStyle = '#fff';
  const tx = R3.project(px, py, 3); ov.strokeText(Math.round(A.power * 100) + '%', tx[0], tx[1] - 14); ov.fillText(Math.round(A.power * 100) + '%', tx[0], tx[1] - 14);
}
function drawLabels() {
  if (GM.cfg.mode !== 'team') return;
  ov.font = '700 13px system-ui'; ov.textAlign = 'center'; ov.lineWidth = 3.5;
  for (const b of GM.W.bodies) { if (b.state !== 'ok' || !b.label) continue; const p = R3.project(b.x, b.y, b.r * 2 + 3); ov.strokeStyle = 'rgba(0,0,0,.75)'; ov.fillStyle = GM.cfg.teams[b.team].color; ov.strokeText(b.label, p[0], p[1]); ov.fillText(b.label, p[0], p[1]); }
}
function render() {
  ov.setTransform(GM.dpr, 0, 0, GM.dpr, 0, 0); ov.clearRect(0, 0, GM.VW, GM.VH);
  if (!GM.W || !R3.ready || GM.phase === 'menu') return;
  const pulse = (GM.phase === 'aim' && !GM.aim && !GM.cfg.teams[GM.turn].cpu) ? .5 + .5 * Math.sin(performance.now() / 260) : -1;
  R3.draw(GM.W.bodies, { teamColors: GM.cfg.teams.map(t => t.color), pulse, turn: GM.turn, ghost: ghostOf() });
  drawLabels(); drawAim();
}

/* ---------------------------------- input --------------------------------- */
const pullMax = b => Math.max(9, 150 / ppcAt(b.x, b.y));
function toWorld(e) { return R3.unproject(e.clientX, e.clientY, ZP); }
function pickPen(p) {
  let best = null;
  for (const b of GM.W.bodies) {
    if (b.state !== 'ok' || b.team !== GM.turn || (GM.cfg.online && b.seat !== GM.cfg.online.me)) continue;
    const slop = Math.max(1.8, 26 / ppcAt(b.x, b.y)), ca = Math.cos(b.a), sa = Math.sin(b.a), dx = p.x - b.x, dy = p.y - b.y, s = dx * ca + dy * sa, n = -dx * sa + dy * ca;
    const d = Math.hypot(s - clamp(s, b.s0, b.s1), n);
    if (d < b.r + slop && (!best || d < best.d)) best = { b, d, s, n };
  }
  return best;
}
let aimSentAt = 0;
function sendAim(force) {     // online: let everyone watch the pull-back live
  const on = GM.cfg && GM.cfg.online, A = GM.aim; if (!on || !A || A.remote || A.cpu) return;
  const t = performance.now(); if (!force && t - aimSentAt < 50) return; aimSentAt = t;
  NET.send({ t: 'aim', seq: GM.seq, bi: GM.W.bodies.indexOf(A.b), a: [+A.dx.toFixed(3), +A.dy.toFixed(3), +A.power.toFixed(3), A.move, +A.gs.toFixed(2), +A.gn.toFixed(2)] });
}
const clearAim = () => { if (GM.cfg && GM.cfg.online) NET.send({ t: 'aim', seq: GM.seq, bi: -1 }); };
function updateAimFromPointer(e) {
  const A = GM.aim, p = toWorld(e), vx = A.b.x - p.x, vy = A.b.y - p.y, l = Math.hypot(vx, vy);
  if (l < .4) { A.power = 0; sendAim(); return; }
  A.dx = vx / l; A.dy = vy / l; A.power = clamp((l - 1) / (pullMax(A.b) - 1), 0, 1) * .94 + .06; if (l < 1.2) A.power = 0;
  A.move = GM.move; sendAim();
}
let drag = null;
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  SFX.init(); if (!GM.W || GM.paused) return;
  const pick = (e.button === 0 && GM.phase === 'aim' && !GM.aim && canAct()) ? pickPen(toWorld(e)) : null;
  cv.setPointerCapture(e.pointerId);
  if (pick) { GM.aim = { b: pick.b, gs: pick.s, gn: pick.n, dx: 1, dy: 0, power: 0, move: GM.move, pid: e.pointerId }; hint('Pull back and release — farther is harder'); sendAim(true); }
  else drag = { x: e.clientX, y: e.clientY, pid: e.pointerId };      // empty space: look around the table
});
cv.addEventListener('pointermove', e => {
  if (GM.aim && !GM.aim.cpu && e.pointerId === GM.aim.pid) return updateAimFromPointer(e);
  if (drag && e.pointerId === drag.pid) { orbit(-(e.clientX - drag.x) * .006); cam.talpha = cam.alpha = clamp(cam.alpha + (e.clientY - drag.y) * .004, .3, 1.5); drag.x = e.clientX; drag.y = e.clientY; }
});
function endPointer(e, cancel) {
  if (drag && e.pointerId === drag.pid) { drag = null; return; }
  const A = GM.aim; if (!A || A.cpu || e.pointerId !== A.pid) return;
  if (!cancel && A.power > 0) {
    const shot = { move: GM.move, dx: A.dx, dy: A.dy, power: A.power, grabS: A.gs, grabN: A.gn, jit: rnd(-1, 1) };
    if (GM.cfg.online) NET.send({ t: 'shot', seq: GM.seq, bi: GM.W.bodies.indexOf(A.b), shot });
    fire(A.b, shot);
  }
  else { GM.aim = null; clearAim(); hint('Pull farther to fire — or press a pen to try again'); }
}
cv.addEventListener('pointerup', e => endPointer(e, false));
cv.addEventListener('pointercancel', e => endPointer(e, true));
cv.addEventListener('wheel', e => { e.preventDefault(); cam.tzoom = clamp(cam.tzoom * Math.exp(e.deltaY * .0012), .55, 1.35); }, { passive: false });
addEventListener('keydown', e => {
  if (GM.phase === 'menu' || GM.phase === 'bracket') return;
  if (e.key >= '1' && e.key <= '5' && GM.phase === 'aim') { GM.move = MOVES[+e.key - 1].id; if (GM.aim) GM.aim.move = GM.move; sendAim(true); highlightMove(); SFX.click(); }
  else if (e.key === 'Escape' || e.key === 'p') togglePause();
  else if (e.key === 'ArrowLeft' || e.key === 'a') cam.tpsi += .3;
  else if (e.key === 'ArrowRight' || e.key === 'd') cam.tpsi -= .3;
  else if (e.key === 'ArrowUp' || e.key === 'w') cam.talpha = clamp(cam.talpha + .12, .3, 1.5);
  else if (e.key === 'ArrowDown' || e.key === 's') cam.talpha = clamp(cam.talpha - .12, .3, 1.5);
  else if (e.key === 'c') goSeat();
  else if (e.key === 't') cam.talpha = cam.talpha > 1.2 ? SEAT_PITCH : 1.5;
});

/* ------------------------------- pause / tilt ----------------------------- */
function togglePause() {
  if (!GM.W || GM.phase === 'over') return;
  if (GM.cfg.online) {   // online matches never freeze: just offer a way out
    if (!$('#modal').classList.contains('hidden')) return closeModal();
    modal(`<h2>Menu</h2><p>The match keeps running for everyone.</p><div class="row"><button class="btn pri" id="pR">Keep playing</button><button class="btn" id="pH">How to play</button><button class="btn" id="pM">Leave room</button></div>`);
    $('#pR').onclick = closeModal; $('#pH').onclick = () => { howTo(); $('#mClose').onclick = closeModal; }; $('#pM').onclick = () => { closeModal(); NET.leave(); };
    return;
  }
  if (GM.paused) { GM.paused = false; closeModal(); if (GM.cpuPending && GM.phase === 'cpu') cpuTurn(); return; }
  GM.paused = true;
  modal(`<h2>Paused</h2><div class="row"><button class="btn pri" id="pR">Resume</button><button class="btn" id="pH">How to play</button><button class="btn" id="pM">Quit to menu</button></div>`);
  $('#pR').onclick = togglePause; $('#pH').onclick = () => { GM.paused = false; howTo(); GM.paused = true; $('#mClose').onclick = () => { closeModal(); GM.paused = false; }; };
  $('#pM').onclick = () => { GM.paused = false; closeModal(); GM.tour = null; show('menu'); };
}
let tiltOn = false, tiltBase = null;
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  if (!tiltBase) tiltBase = { b: e.beta, g: e.gamma };
  const b = e.beta - tiltBase.b, g = e.gamma - tiltBase.g, a = (screen.orientation && screen.orientation.angle) || 0;
  let x, y; if (a === 90) { x = b; y = -g; } else if (a === 270 || a === -90) { x = -b; y = g; } else if (a === 180) { x = -g; y = -b; } else { x = g; y = b; }
  GM.tiltRaw.x = G * Math.sin(clamp(x, -15, 15) * Math.PI / 180); GM.tiltRaw.y = G * Math.sin(clamp(y, -15, 15) * Math.PI / 180);
}
async function toggleTilt() {
  if (!tiltOn) {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; }
    }
    tiltBase = null; addEventListener('deviceorientation', onOrient); tiltOn = true; hint('Tilt on: tilt your device to tilt the table');
  } else { removeEventListener('deviceorientation', onOrient); tiltOn = false; GM.tiltRaw.x = GM.tiltRaw.y = 0; }
  $('#bTilt').classList.toggle('on', tiltOn);
}
window.setTilt = (x, y) => { GM.tiltRaw.x = x; GM.tiltRaw.y = y; }; // dev hook: screen-relative cm/s^2

/* -------------------------------- main loop ------------------------------- */
function update(dt) {
  R3.step(dt);
  const W = GM.W; if (!W || GM.paused) return;
  // tilt is relative to where you sit: x = your right, y = toward you
  const rg = R3.rightGame(), tw = R3.towardGame();
  GM.tilt.x = GM.tiltRaw.x * rg[0] + GM.tiltRaw.y * tw[0]; GM.tilt.y = GM.tiltRaw.x * rg[1] + GM.tiltRaw.y * tw[1];
  const n = Math.min(40, Math.ceil(dt / DT));
  for (let i = 0; i < n; i++) stepWorld(W, DT);
  let maxV = 0;
  for (const b of W.bodies) if (b.state === 'ok') maxV = Math.max(maxV, Math.hypot(b.vx, b.vy) + Math.abs(b.w) * b.L * .2);
  SFX.slide(maxV);
  for (const ev of W.events) {
    if (ev.type === 'hit') SFX.hit(ev.v, ev.metal);
    else if (ev.type === 'fall') { SFX.fall(); if (GM.phase !== 'over') banner('OFF THE TABLE!', 900); hud(); }
  }
  W.events.length = 0;
  const A = GM.aim;
  if (A && A.remote) { const k = 1 - Math.exp(-dt * 16); A.dx += (A.tdx - A.dx) * k; A.dy += (A.tdy - A.dy) * k; A.power += (A.tpower - A.power) * k; const l = Math.hypot(A.dx, A.dy) || 1; A.dx /= l; A.dy /= l; }
  if (A && A.cpu) { // CPU "pull-back" animation, then fire
    A.t += dt; A.power = Math.min(A.target, A.t / .7 * A.target);
    if (A.t >= .8) fire(A.b, { move: A.move, dx: A.dx, dy: A.dy, power: A.target, grabS: A.gs, grabN: A.gn, jit: A.jit });
  }
  if (GM.phase === 'moving') {
    GM.moveT += dt; GM.restT = atRest(W) ? GM.restT + dt : 0;
    if (GM.restT > .45 || GM.moveT > 14) { for (const b of W.bodies) if (b.state === 'ok' && GM.moveT > 14) b.vx = b.vy = b.w = 0; finishMove(); }
  } else if (GM.phase === 'waitsync') {
    GM.waitT += dt;
    if (GM.sync && GM.sync.seq === GM.seq) { applySnapshot(GM.sync.s); GM.sync = null; endTurn(); }
    else if (GM.waitT > 6) endTurn();
  } else if (GM.phase === 'aim' || GM.phase === 'cpu') {
    const alive = [0, 1].map(t => W.bodies.filter(b => b.team === t && b.state === 'ok').length);
    if (!alive[0] || !alive[1]) { if (atRest(W)) resolveRound(alive); }
  }
}
function loop(t) {
  const dt = Math.min(.05, (t - GM.last) / 1000 || 0); GM.last = t;
  update(dt); render(); requestAnimationFrame(loop);
}

/* ---------------------------------- boot ---------------------------------- */
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
  SFX.init(); const m = b.dataset.mode;
  if (m === 'team') return NET.openLobby('team');
  if (m === 'duel') {
    modal(`<h2>1 vs 1</h2><p>Fight a friend online in a private room, or practise against the computer.</p><div class="row"><button class="btn pri" id="mOnl">🌐 Online room</button><button class="btn" id="mCpu">🤖 Vs CPU</button><button class="btn" id="mX">Cancel</button></div>`);
    $('#mOnl').onclick = () => { closeModal(); NET.openLobby('duel'); }; $('#mCpu').onclick = () => { closeModal(); newSetup('duel'); show('setup'); }; $('#mX').onclick = closeModal; return;
  }
  newSetup(m); show('setup');
});
$('#bHow').onclick = howTo; $('#bPause').onclick = togglePause;
$('#bSound').onclick = e => { SFX.init(); SFX.setOn(!SFX.on); e.currentTarget.classList.toggle('on', SFX.on); e.currentTarget.textContent = SFX.on ? '🔊' : '🔇'; };
$('#bTilt').onclick = toggleTilt;
$('#camL').onclick = () => cam.tpsi += .5; $('#camR').onclick = () => cam.tpsi -= .5;
$('#camSeat').onclick = () => goSeat(); $('#camTop').onclick = () => cam.talpha = cam.talpha > 1.2 ? SEAT_PITCH : 1.5;
if ('DeviceOrientationEvent' in window && navigator.maxTouchPoints > 0) $('#bTilt').classList.remove('hidden');
if (!GLOK) alert('This game needs WebGL2, which your browser does not support.');
loadPenPhotos(() => { if (!$('#setup').classList.contains('hidden')) renderSetup(); });
buildMoves(); showMoves(false); resize(); requestAnimationFrame(loop);
window.GM = GM; window.R3 = R3; // handy for debugging
