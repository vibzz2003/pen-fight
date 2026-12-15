// Online rooms: WebSocket client + lobby screen. Every browser runs the same physics;
// the server relays shots and the shooter's end-of-turn positions (see server/index.js).
const NET = (() => {
  let ws = null, room = null, me = -1, mode = 'duel', joinCode = '', err = '', inGame = false;
  const store = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
  let myName = store.get('pf-name');

  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

  function connect(then) {
    if (ws && ws.readyState === 1) return then();
    if (ws && ws.readyState === 0) return;
    err = ''; draw();
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch { err = 'Online play needs the game server.'; return draw(); }
    const sock = ws;
    sock.onopen = then;
    sock.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    sock.onerror = () => { if (sock === ws && !room) { err = 'Could not reach the game server. Online rooms need the hosted version of the game.'; draw(); } };
    sock.onclose = () => {
      if (sock !== ws) return; ws = null;
      if (room) { room = null; const was = inGame; inGame = false; if (was) { modal(`<h2>Connection lost</h2><p>The link to the game server dropped.</p><div class="row"><button class="btn pri" id="mOk">Main menu</button></div>`); $('#mOk').onclick = () => { closeModal(); show('menu'); }; } else { err = 'Connection lost.'; show('lobby'); draw(); } }
    };
  }

  function onMsg(m) {
    switch (m.t) {
      case 'lobby': {
        room = m.room; me = m.me; err = '';
        if (inGame) { inGame = false; closeModal(); GM.cfg = null; }   // match finished: back to the room
        show('lobby'); fixPen(); draw(); break;
      }
      case 'err': err = m.msg; draw(); break;
      case 'start': room = m.room; me = m.me; begin(m); break;
      case 'shot': if (inGame && GM.cfg) { if (m.seq === GM.seq && GM.phase === 'aim' && GM.shooter === m.from) fire(GM.W.bodies[m.bi], m.shot); else GM.pendingShot = m; } break;
      case 'aim': if (inGame && GM.cfg && m.seq === GM.seq && GM.phase === 'aim' && GM.shooter === m.from) {
        if (m.bi < 0 || !GM.W.bodies[m.bi]) { if (GM.aim && GM.aim.remote) GM.aim = null; break; }
        const [dx, dy, power, move, gs, gn] = m.a, A = GM.aim && GM.aim.remote && GM.aim.b === GM.W.bodies[m.bi] ? GM.aim : null;
        if (A) { A.tdx = dx; A.tdy = dy; A.tpower = power; A.move = move; A.gs = gs; A.gn = gn; }
        else GM.aim = { b: GM.W.bodies[m.bi], remote: true, dx, dy, power: 0, tdx: dx, tdy: dy, tpower: power, move, gs, gn };
      } break;
      case 'sync': if (inGame) GM.sync = { seq: m.seq, s: m.s }; break;
      case 'left': if (inGame) { inGame = false; modal(`<h2>${esc(m.name)} left</h2><p>The match was ended because a player left the room.</p><div class="row"><button class="btn pri" id="mOk">Back to the room</button></div>`); $('#mOk').onclick = () => { closeModal(); GM.cfg = null; show('lobby'); draw(); }; } break;
    }
  }

  const colors = [COLORS[0], COLORS[1]];
  function begin(m) {
    const r = m.room, team = r.mode === 'team', names = r.seats.map(s => s.name);
    const mk = (t, seats, name) => ({ name, color: colors[t], cpu: false, seats, pens: seats.map(i => r.seats[i].pen) });
    const teams = team ? [mk(0, [0, 1], 'Team Red'), mk(1, [2, 3], 'Team Blue')] : [mk(0, [0], names[0]), mk(1, [1], names[1])];
    inGame = true; closeModal();
    startMatch({ mode: r.mode, teams, tableId: r.table, toWin: r.toWin, diff: 'medium', online: { me, seed: m.seed, names } });
  }

  /* ------------------------------- lobby UI ------------------------------- */
  const pool = cat => PENS.filter(p => p.cat === cat);
  const defaultPen = (cat, i) => { const l = pool(cat); return l[i % l.length].id; };
  function fixPen() {       // make sure my pen belongs to the room's weight class
    const mine = room && room.seats[me];
    if (mine && (!PEN[mine.pen] || PEN[mine.pen].cat !== room.cat)) send({ t: 'pen', pen: defaultPen(room.cat, me) });
  }
  const link = () => `${location.origin}${location.pathname}?room=${room.code}`;

  function draw() {
    const el = $('#lobbyBody'); if (!el || $('#lobby').classList.contains('hidden')) return;
    const keep = $('#lobby').scrollTop;
    el.innerHTML = room ? roomHtml() : startHtml();
    bind(el); $('#lobby').scrollTop = keep;
  }
  function startHtml() {
    const label = mode === 'team' ? '2 vs 2' : '1 vs 1';
    return `<div class="topbar"><button class="btn sm" id="nBack">← Menu</button><h2 style="margin:0">Online · ${label}</h2><span style="width:70px"></span></div>
      <div class="sec"><h2>Your name</h2><input class="field" id="nName" maxlength="14" placeholder="Name" value="${esc(myName)}" style="width:100%"></div>
      <div class="sec"><h2>Create a room <small>${mode === 'team' ? 'four players, two per team' : 'one friend'}</small></h2>
        <div class="row"><button class="btn pri" id="nCreate" style="font-size:18px;padding:12px 34px">Create ${label} room</button></div>
        <p class="note">You get a 4-letter code. Send it (or the invite link) to your ${mode === 'team' ? 'friends' : 'friend'}.</p></div>
      <div class="sec"><h2>Join a room <small>have a code?</small></h2>
        <div class="row"><input class="field cd" id="nCode" maxlength="4" placeholder="CODE" value="${esc(joinCode)}"><button class="btn pri" id="nJoin">Join</button></div></div>
      <div class="err">${esc(err)}</div>`;
  }
  function roomHtml() {
    const r = room, host = r.host === me, n = r.seats.length, team = r.mode === 'team', full = r.seats.every(Boolean);
    const seat = (s, i) => {
      const t = team ? (i < 2 ? 0 : 1) : i, lab = team ? `${t ? 'Blue' : 'Red'} · Seat ${(i % 2) + 1}` : `Player ${i + 1}`;
      if (!s) return `<div class="seat t${t}"><small>${lab}</small><b style="color:var(--mut)">Waiting…</b>${r.seats[me] ? `<button class="btn sm" data-seat="${i}" style="margin-top:6px">Sit here</button>` : ''}</div>`;
      const p = PEN[s.pen];
      return `<div class="seat full t${t} ${i === me ? 'me' : ''}"><small>${lab}${i === r.host ? ' · host' : ''}${i === me ? ' · you' : ''}</small><b>${esc(s.name)}</b><div class="pn">${p ? esc(p.brand + ' ' + p.name) : 'choosing a pen…'}</div></div>`;
    };
    const mine = r.seats[me], cats = CATEGORIES.find(c => c.id === r.cat);
    return `<div class="topbar"><button class="btn sm" id="nLeave">← Leave room</button><h2 style="margin:0">${team ? '2 vs 2' : '1 vs 1'} room</h2><span style="width:90px"></span></div>
      <div class="sec" style="text-align:center"><div class="note" style="margin:0">Room code</div><div class="code">${r.code}</div>
        <div class="row"><button class="btn sm" id="nCopy">Copy invite link</button></div>
        <p class="note">${full ? 'Everyone is here.' : `Waiting for ${r.seats.filter(s => !s).length} more player${r.seats.filter(s => !s).length > 1 ? 's' : ''}…`}</p></div>
      <div class="sec"><h2>Players <small>${team ? 'pick a seat to choose your team' : ''}</small></h2><div class="seats">${Array.from({ length: n }, (_, i) => seat(r.seats[i], i)).join('')}</div>
        <div class="row" style="margin-top:10px"><label class="note">Your name <input class="field" id="nName" maxlength="14" value="${esc(mine ? mine.name : myName)}" style="padding:6px 10px;font-size:14px"></label></div></div>
      <div class="sec"><h2>Weight class <small>${host ? 'you choose, everyone fights in it' : 'chosen by the host'}</small></h2>
        <div class="cats">${CATEGORIES.map(c => `<button class="cat ${r.cat === c.id ? 'on' : ''}" ${host ? `data-cat="${c.id}"` : 'disabled style="cursor:default"'}><b>${c.name}</b><div>${c.sub}<br>${c.blurb}</div></button>`).join('')}</div></div>
      <div class="sec"><h2>Your pen <small>${cats.name}</small></h2><div class="pens">${pool(r.cat).map(p => `<button class="pen ${mine && mine.pen === p.id ? 'sel' : ''}" data-pen="${p.id}"><div class="pv" data-pv="${p.id}"></div><div class="br">${p.brand}</div><div class="nm">${p.name}</div><div class="mt">${p.mass} g · ${p.len} cm</div>${penStats(p).map(([k, v]) => `<div class="stat"><span>${k}</span><i><b style="width:${Math.round(clamp(v, .08, 1) * 100)}%"></b></i></div>`).join('')}</button>`).join('')}</div></div>
      <div class="sec"><h2>Table <small>${host ? 'you choose' : 'chosen by the host'}</small></h2>
        <div class="tabs">${TABLES.map(t => `<button class="tab ${r.table === t.id ? 'on' : ''}" ${host ? `data-table="${t.id}"` : 'style="cursor:default"'}><div data-tv="${t.id}"></div><b>${t.name}</b><small>${t.w}×${t.h} cm · ${gripName(t.mu)}</small></button>`).join('')}</div></div>
      <div class="sec"><h2>Match</h2><div class="opts"><label>Rounds to win ${host ? `<select id="nWin">${[1, 2, 3].map(k => `<option ${r.toWin === k ? 'selected' : ''}>${k}</option>`).join('')}</select>` : `<b>${r.toWin}</b>`}</label></div></div>
      <div class="err">${esc(err)}</div>
      <div class="row">${host ? `<button class="btn pri" id="nStart" style="font-size:20px;padding:14px 46px" ${full ? '' : 'disabled'}>Start fight</button>` : '<span class="note">Waiting for the host to start…</span>'}</div>`;
  }

  function bind(el) {
    const $$ = (s, f) => el.querySelectorAll(s).forEach(f);
    $$('[data-pv]', d => d.appendChild(penPreview(PEN[d.dataset.pv], 196, 34)));
    $$('[data-tv]', d => d.appendChild(tablePreview(TABLE[d.dataset.tv], 220, 138)));
    const nm = $('#nName');
    if (nm) nm.onchange = () => { myName = nm.value.trim().slice(0, 14); store.set('pf-name', myName); if (room) send({ t: 'name', name: myName }); };
    const name = () => { myName = (nm && nm.value.trim().slice(0, 14)) || myName; store.set('pf-name', myName); return myName; };
    if ($('#nBack')) $('#nBack').onclick = () => show('menu');
    if ($('#nCreate')) $('#nCreate').onclick = () => connect(() => send({ t: 'create', mode, name: name() }));
    if ($('#nJoin')) $('#nJoin').onclick = () => { joinCode = $('#nCode').value.trim().toUpperCase(); if (joinCode.length !== 4) { err = 'Enter the 4-letter room code.'; return draw(); } connect(() => send({ t: 'join', code: joinCode, name: name() })); };
    if ($('#nCode')) $('#nCode').onkeydown = e => { if (e.key === 'Enter') $('#nJoin').click(); };
    if ($('#nLeave')) $('#nLeave').onclick = leave;
    if ($('#nCopy')) $('#nCopy').onclick = e => { const b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(link()) : Promise.reject()).then(() => b.textContent = 'Copied ✓', () => { b.textContent = link(); }); };
    $$('[data-seat]', b => b.onclick = () => send({ t: 'seat', seat: +b.dataset.seat }));
    $$('[data-pen]', b => b.onclick = () => send({ t: 'pen', pen: b.dataset.pen }));
    $$('[data-cat]', b => b.onclick = () => send({ t: 'set', cat: b.dataset.cat, pens: Array.from({ length: 4 }, (_, i) => defaultPen(b.dataset.cat, i)) }));
    $$('[data-table]', b => b.onclick = () => send({ t: 'set', table: b.dataset.table }));
    if ($('#nWin')) $('#nWin').onchange = e => send({ t: 'set', toWin: +e.target.value });
    if ($('#nStart')) $('#nStart').onclick = () => send({ t: 'start' });
  }

  function leave() { send({ t: 'leave' }); if (ws) { const s = ws; ws = null; s.close(); } room = null; inGame = false; GM.cfg = null; show('menu'); }
  function openLobby(m, code) { mode = m; joinCode = code || ''; err = ''; show('lobby'); draw(); }

  const q = new URLSearchParams(location.search).get('room');
  if (q) openLobby('duel', q.slice(0, 4).toUpperCase());
  return { send, leave, openLobby };
})();
window.NET = NET;
