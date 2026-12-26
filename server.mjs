import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import { randomUUID, randomInt } from 'node:crypto';
import { WebSocketServer } from './vendor/ws/wrapper.mjs';
import { House, move, clamp } from './public/src/house.js';
// Do not reuse an old server with a different room and inventory protocol.
const serviceId = 'HUSH-1.3.1';
const base = fileURLToPath(new URL('./public/', import.meta.url));
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/health') {
      res.end(serviceId);
      return;
    }
    let name = resolve(base, '.' + (path === '/' ? '/index.html' : path));
    if (!name.startsWith(base)) throw Error();
    let data = await readFile(name);
    res.setHeader('Content-Type', types[extname(name)] || 'application/octet-stream');
    res.setHeader(
      'Cache-Control',
      name.includes(sep + 'art' + sep) || name.includes(sep + 'lib' + sep)
        ? 'public,max-age=3600'
        : 'no-store',
    );
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
const wss = new WebSocketServer({
  server,
  path: '/house',
  maxPayload: 2048,
  verifyClient: ({ origin, req }) => {
    try {
      return !origin || new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  },
});
// The HTTP server below handles occupied ports, which ws also forwards.
wss.on('error', (err) => {
  if (!['EADDRINUSE', 'EACCES'].includes(err.code)) console.error(err);
});
const rooms = new Map();
function send(ws, x) {
  if (ws.readyState === 1) ws.send(JSON.stringify(x));
}
function roster(room) {
  if (room.started) return;
  const members = Array.from(room.sessions, ([id, session]) => ({
    id,
    name: room.game.players[id].name,
    offline: !session.socket,
  }));
  if (!room.sessions.get(room.captain)?.socket)
    room.captain = members.find((member) => !member.offline)?.id;
  const lobby = { captain: room.captain, members };
  for (const ws of room.sockets) send(ws, { lobby });
}
// Only abnormal disconnects reserve a place. A resume key is sent privately,
// never included in the room snapshots. Passive clients answer native pings.
function removePlayer(room, id) {
  room.sessions.delete(id);
  delete room.game.players[id];
  if (!room.sessions.size) rooms.delete(room.code);
  else roster(room);
}
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else if (ws.readyState === 1) {
      ws.alive = false;
      ws.ping();
    }
  }
}, 6000);
heartbeat.unref();
wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));

  let room,
    id = randomUUID().slice(0, 8);
  ws.id = id;
  ws.input = {};
  ws.ack = 0;
  ws.on('error', () => ws.terminate());
  ws.on('message', (raw) => {
    try {
      let m = JSON.parse(raw);
      if (!room) {
        if (m.op !== 'join') return;
        const solo = !!m.solo;
        let code = String(m.code || '').trim();
        let r = rooms.get(code);
        if (m.resume) {
          const session = r?.sessions.get(m.id);
          if (!session || session.key !== m.resume) {
            send(ws, { error: '联机座位已失效，请重新加入房间' });
            return;
          }
          clearTimeout(session.expiry);
          // The old TCP connection may not have noticed the outage yet.
          if (session.socket) {
            r.sockets.delete(session.socket);
            session.socket.terminate();
          }
          room = r;
          ws.id = id = m.id;
          session.socket = ws;
          room.sockets.add(ws);
          room.game.players[id].offline = false;
          send(ws, { id, solo: r.solo, code, resume: session.key });
          roster(r);
          return;
        }
        if (!code) {
          do {
            code = String(randomInt(10000, 100000));
          } while (rooms.has(code));
          r = {
            code,
            solo,
            captain: id,
            started: solo,
            game: new House(),
            sockets: new Set(),
            sessions: new Map(),
            paused: false,
          };
          rooms.set(code, r);
        } else if (!r || r.solo || r.sessions.size >= 4 || r.game.state.won || r.game.state.lost) {
          send(ws, { error: '房间不存在、已满员或已结束' });
          return;
        }
        if (r.started && !r.solo) {
          send(ws, { error: '本局已开始，请等待下一局' });
          return;
        }
        room = r;
        room.sockets.add(ws);
        let name =
          String(m.name || '')
            .trim()
            .slice(0, 12) || '访客 ' + room.sockets.size;
        room.game.add(id, name);
        const key = randomUUID();
        room.sessions.set(id, { key, socket: ws });
        send(ws, { id, solo: room.solo, code, resume: key });
        if (room.solo) room.game.start();
        else roster(room);
        return;
      }
      if (room.sessions.get(id)?.socket !== ws) return;
      let g = room.game,
        p = g.players[id];
      // Lobby members cannot move, interact, consume resources, or advance time.
      if (!room.started) {
        if (m.op === 'start' && room.captain === id && room.sessions.size === room.sockets.size) {
          g.start();
          room.started = true;
        }
        return;
      }
      if (m.op === 'select' && !room.paused) g.select(id, m.index);
      if (m.op === 'pause' && room.solo) room.paused = !!m.value;
      if (m.op === 'input' && !p.dead && !p.hidden && p.dragAt == null) {
        if (Number.isFinite(m.yaw) && Number.isFinite(m.pitch)) {
          p.yaw = m.yaw;
          p.pitch = clamp(m.pitch, -1.48, 1.48);
        }
        ws.input = {
          fw: clamp(Number(m.fw) || 0, -1, 1),
          rt: clamp(Number(m.rt) || 0, -1, 1),
          run: !!m.run,
          crouch: !!m.crouch,
          jump: !!(m.jump || ws.input.jump),
        };
        // Only acknowledge input that has actually been simulated. Position
        // and elapsed time are always computed here, never supplied by clients.
        ws.ack = Number.isSafeInteger(m.seq) && m.seq > 0 ? m.seq : 0;
        ws.last = performance.now();
      }
      if (
        m.op === 'act' &&
        !room.paused &&
        Date.now() - (ws.action || 0) > (m.arg?.confirm || m.arg?.code ? 30 : 100)
      ) {
        ws.action = Date.now();
        g.action(id, m.verb, m.arg);
        if (p.hidden) ws.input = {};
      }
    } catch {
      ws.close();
    }
  });
  ws.on('close', (status) => {
    if (!room || !room.sockets.delete(ws)) return;
    const session = room.sessions.get(id);
    if (room.solo || status === 1000 || status === 1001 || room.game.state.won || room.game.state.lost) {
      removePlayer(room, id);
      return;
    }
    // Keep combat running during the grace period: disconnecting cannot
    // cancel an execution or replenish health, batteries or inventory.
    session.socket = null;
    const p = room.game.players[id];
    Object.assign(p, { offline: true, vx: 0, vz: 0, speed: 0 });
    roster(room);
    session.expiry = setTimeout(() => removePlayer(room, id), 15000);
  });
});
let frame = 0,
  last = performance.now();
setInterval(() => {
  let now = performance.now(),
    dt = Math.min(0.05, (now - last) * 0.001);
  last = now;
  frame++;
  for (const r of rooms.values()) {
    if (!r.started) continue;
    const g = r.game;
    if (!r.paused && !g.state.won && !g.state.lost) {
      for (const ws of r.sockets) {
        let p = g.players[ws.id];
        if (now - ws.last > 400) {
          ws.input = {};
          ws.ack = 0;
        }
        if (move(p, ws.input, dt, g.state)) g.footfall(p, true);
        ws.input.jump = false;
        p.ack = ws.ack;
        p.heldMs = ws.ack ? Math.round(now - ws.last) : 0;
      }
      g.tick(dt);
    }
    if (frame % 3 === 0) {
      let msg = JSON.stringify({ s: g.state, players: g.players, events: g.events });
      g.events = [];
      for (const ws of r.sockets) if (ws.readyState === 1 && ws.bufferedAmount < 128000) ws.send(msg);
    }
  }
}, 16);
const host = process.env.HOST || '0.0.0.0';
const startPort = process.env.PORT === '0' ? 0 : Number(process.env.PORT) || 4173;
let port = startPort;
function openBrowser(url) {
  if (process.argv.includes('--open') && process.platform === 'win32')
    spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
      windowsHide: true,
      stdio: 'ignore',
    }).unref();
}
server.on('error', async (err) => {
  // Let the OS choose a usable port if Windows reserves the requested one.
  if (err.code === 'EACCES' && port !== 0) {
    console.log(`Port ${port} unavailable. Requesting an automatic port.`);
    port = 0;
    server.listen(port, host);
    return;
  }
  if (err.code !== 'EADDRINUSE' || !port) throw err;
  const url = 'http://127.0.0.1:' + port + '/';
  try {
    const response = await fetch(url + 'health', { signal: AbortSignal.timeout(900) });
    if ((await response.text()) === serviceId) {
      console.log('Already running  ' + url);
      openBrowser(url);
      setTimeout(() => process.exit(0), 150);
      return;
    }
  } catch {}
  port = port >= startPort + 8 ? 0 : port + 1;
  server.listen(port, host);
});
server.listen(port, host, () => {
  const port = server.address().port,
    url = 'http://127.0.0.1:' + port + '/';
  console.log('HUSH  /  ' + url);
  for (let net of Object.values(networkInterfaces()).flat())
    if (net.family === 'IPv4' && !net.internal && (host === '0.0.0.0' || host === net.address))
      console.log('LAN      http://' + net.address + ':' + port + '/');
  openBrowser(url);
});
