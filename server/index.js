// Pen Fight server: serves the game and relays online rooms over WebSocket (/ws).
// The simulation runs identically in every browser; the server only keeps rooms,
// seats and settings, and forwards shots and end-of-turn state snapshots.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const PUBLIC = /^\/(index\.html|js\/[\w.-]+|img\/[\w./-]+)?$/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200); return res.end('ok'); }
  let p = normalize(decodeURIComponent(url.pathname));
  if (p === '/' || p === '\\') p = '/index.html';
  if (!PUBLIC.test(p.replace(/\\/g, '/'))) { res.writeHead(404); return res.end('not found'); }
  try {
    const d = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream', 'cache-control': process.env.NODE_ENV === 'production' ? 'public, max-age=300' : 'no-store' });
    res.end(d);
  } catch { res.writeHead(404); res.end('not found'); }
});

/* --------------------------------- rooms ---------------------------------- */
const rooms = new Map();
const SIZE = { duel: 2, team: 4 };
const TABLE_IDS = ['school', 'study', 'steel', 'teak', 'glass'];
const CATS = ['heavy', 'medium', 'light', 'ball'];
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const code = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(24)]).join(''); } while (rooms.has(c)); return c; };

function publicRoom(r) {
  return {
    code: r.code, mode: r.mode, host: r.host, cat: r.cat, table: r.table, toWin: r.toWin, started: r.started,
    seats: Array.from({ length: SIZE[r.mode] }, (_, i) => { const p = r.seats[i]; return p ? { name: p.name, pen: p.pen } : null; }),
  };
}
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const bcast = (r, m, except) => r.seats.forEach(p => p && p.ws !== except && send(p.ws, m));
const lobby = r => r.seats.forEach((p, i) => p && send(p.ws, { t: 'lobby', room: publicRoom(r), me: i }));
const seatOf = ws => ws.room ? ws.room.seats.findIndex(p => p && p.ws === ws) : -1;

function leave(ws) {
  const r = ws.room; if (!r) return;
  const i = seatOf(ws); ws.room = null; if (i < 0) return;
  const name = r.seats[i].name; r.seats[i] = null;
  if (!r.seats.some(Boolean)) { rooms.delete(r.code); return; }
  if (r.host === i) r.host = r.seats.findIndex(Boolean);
  if (r.started) { r.started = false; bcast(r, { t: 'left', name }); }
  lobby(r);
}

function handle(ws, m) {
  const r = ws.room, me = seatOf(ws);
  switch (m.t) {
    case 'create': {
      leave(ws);
      const mode = m.mode === 'team' ? 'team' : 'duel', c = code();
      const room = { code: c, mode, host: 0, cat: 'heavy', table: 'school', toWin: 2, started: false, seats: [] };
      room.seats[0] = { ws, name: clean(m.name, 14) || 'Player 1', pen: clean(m.pen, 20) };
      ws.room = room; rooms.set(c, room); return lobby(room);
    }
    case 'join': {
      const room = rooms.get(clean(m.code, 4).toUpperCase());
      if (!room) return send(ws, { t: 'err', msg: 'No room with that code.' });
      if (room.started) return send(ws, { t: 'err', msg: 'That match has already started.' });
      const n = SIZE[room.mode], free = Array.from({ length: n }, (_, i) => i).find(i => !room.seats[i]);
      if (free === undefined) return send(ws, { t: 'err', msg: 'That room is full.' });
      leave(ws);
      room.seats[free] = { ws, name: clean(m.name, 14) || `Player ${free + 1}`, pen: clean(m.pen, 20) };
      ws.room = room; return lobby(room);
    }
    case 'leave': return leave(ws);
    case 'pen': if (r && me >= 0 && !r.started) { r.seats[me].pen = clean(m.pen, 20); lobby(r); } return;
    case 'name': if (r && me >= 0 && !r.started) { r.seats[me].name = clean(m.name, 14) || r.seats[me].name; lobby(r); } return;
    case 'seat': {     // move to an empty seat (pick your team)
      const to = m.seat | 0;
      if (r && me >= 0 && !r.started && to >= 0 && to < SIZE[r.mode] && !r.seats[to]) {
        r.seats[to] = r.seats[me]; r.seats[me] = null; if (r.host === me) r.host = to; lobby(r);
      } return;
    }
    case 'set': {      // host only: table, rounds, category (with default pens for everyone)
      if (!r || me !== r.host || r.started) return;
      if (TABLE_IDS.includes(m.table)) r.table = m.table;
      if ([1, 2, 3].includes(m.toWin)) r.toWin = m.toWin;
      if (CATS.includes(m.cat) && m.cat !== r.cat) {
        r.cat = m.cat; const d = Array.isArray(m.pens) ? m.pens : [];
        r.seats.forEach((p, i) => { if (p && d[i]) p.pen = clean(d[i], 20); });
      }
      return lobby(r);
    }
    case 'start': {
      if (!r || me !== r.host || r.started) return;
      if (!Array.from({ length: SIZE[r.mode] }, (_, i) => r.seats[i]).every(Boolean)) return send(ws, { t: 'err', msg: 'Waiting for all players to join.' });
      r.started = true; const seed = randomInt(1, 2 ** 30);
      return r.seats.forEach((p, i) => send(p.ws, { t: 'start', room: publicRoom(r), me: i, seed }));
    }
    case 'shot': case 'sync': case 'aim':
      if (r && r.started && me >= 0) bcast(r, { ...m, from: me }, ws); return;
    case 'over':       // match finished: everyone back to the lobby
      if (r && r.started) { r.started = false; lobby(r); } return;
  }
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
wss.on('connection', ws => {
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  ws.on('message', d => { let m; try { m = JSON.parse(d); } catch { return; } if (m && typeof m.t === 'string') handle(ws, m); });
  ws.on('close', () => leave(ws));
});
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 25000);

const port = Number(process.env.PORT) || 3100;
server.listen(port, () => console.log(`Pen Fight on http://localhost:${port}`));
