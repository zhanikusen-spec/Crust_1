// Сервер Crust: отдаёт игру и пересылает данные между игроками одной комнаты.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 32; // игроков в одной комнате

const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const pageGz = zlib.gzipSync(page, { level: 6 });
const etag = '"' + crypto.createHash('sha1').update(page).digest('hex') + '"';

const rooms = new Map(); // имя комнаты -> Map(id -> игрок)
let nextId = 1;

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/rooms') {
    const out = {};
    for (const [name, players] of rooms) out[name] = players.size;
    for (const name of ['1', '2', '3', '4', 'pvp1', 'pvp2', 'pvp3', 'pvp4']) out[name] = out[name] || 0;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out));
  }
  if (url === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (url === '/' || url === '/index.html') {
    if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
    if (gz) headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    return res.end(gz ? pageGz : page);
  }
  res.writeHead(404);
  res.end('not found');
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const broadcast = (room, msg, except) => {
  const data = JSON.stringify(msg);
  for (const p of room.values()) if (p.id !== except && p.ws.readyState === 1) p.ws.send(data);
};
const num = (v, lim = 1e5) => (Number.isFinite(+v) ? Math.max(-lim, Math.min(lim, +v)) : 0);
const cleanName = (v) => String(v || '').replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 20);

wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams.get('room') || '1';
  const roomName = /^[\w-]{1,24}$/.test(q) ? q : '1';
  let me = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('error', () => {});

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'join') {
      if (me) return;
      let room = rooms.get(roomName);
      if (!room) rooms.set(roomName, (room = new Map()));
      if (room.size >= MAX_PLAYERS) return ws.close(1013, 'full');
      const id = nextId++;
      me = { id, ws, room, name: cleanName(m.name) || 'Игрок ' + id, s: null };
      send(ws, { t: 'welcome', id, players: [...room.values()].map((p) => ({ id: p.id, name: p.name, s: p.s })) });
      room.set(id, me);
      broadcast(room, { t: 'join', id, name: me.name }, id);
      return;
    }
    if (!me) return;

    if (m.t === 's') { // положение игрока
      me.s = {
        t: 's', id: me.id,
        x: num(m.x), y: num(m.y), z: num(m.z), yaw: num(m.yaw), p: num(m.p),
        w: /^\w{0,16}$/.test(m.w) ? m.w : 'rock',
        a: num(m.a), r: m.r ? 1 : 0, c: num(m.c), f: num(m.f, 1e9), rl: m.rl ? 1 : 0, d: m.d ? 1 : 0,
      };
      broadcast(me.room, me.s, me.id);
    } else if (m.t === 'hit') { // попадание в другого игрока
      const target = me.room.get(+m.id);
      if (target && target !== me) send(target.ws, { t: 'dmg', d: Math.max(0, num(m.d, 1000)), from: me.id });
    } else if (m.t === 'died') {
      const killer = me.room.get(+m.by);
      broadcast(me.room, { t: 'feed', k: killer ? killer.name : null, v: me.name, kid: killer ? killer.id : 0, vid: me.id });
    } else if (m.t === 'fx' && m.k === 'ex') { // взрывчатка
      broadcast(me.room, {
        t: 'fx', k: 'ex', id: me.id, e: String(m.e).slice(0, 16),
        x: num(m.x), y: num(m.y), z: num(m.z), vx: num(m.vx), vy: num(m.vy), vz: num(m.vz),
      }, me.id);
    }
  });

  ws.on('close', () => {
    if (!me) return;
    me.room.delete(me.id);
    broadcast(me.room, { t: 'leave', id: me.id, pvp: /^pvp/.test(roomName) });
    if (!me.room.size) rooms.delete(roomName);
  });
});

// отключаем «зависших» игроков
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, '0.0.0.0', () => console.log('Crust server on port ' + PORT));
