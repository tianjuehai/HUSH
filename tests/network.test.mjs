import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

// Exercise the actual wire protocol. No test-only routes or game state hooks.
test(
  'an interrupted co-op client resumes its own slot; clean leave releases it',
  { timeout: 12000 },
  async (t) => {
    const server = spawn(process.execPath, ['server.mjs'], {
      cwd: new URL('../', import.meta.url),
      windowsHide: true,
      env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
    });
    const clients = [];
    t.after(() => {
      for (const ws of clients) ws.terminate();
      server.kill();
    });
    const [line] = await once(server.stdout, 'data');
    const url =
      String(line)
        .match(/http:\/\/127\.0\.0\.1:\d+\//)[0]
        .replace('http:', 'ws:') + 'house';
    async function join(fields = {}) {
      const ws = new WebSocket(url);
      clients.push(ws);
      await once(ws, 'open');
      ws.send(JSON.stringify({ op: 'join', ...fields }));
      const [reply] = await once(ws, 'message');
      return { ws, ...JSON.parse(reply) };
    }
    async function snapshot(ws, ready) {
      for (let i = 0; i < 50; i++) {
        const [data] = await once(ws, 'message');
        const m = JSON.parse(data);
        if (m.players && ready(m.players)) return m.players;
      }
      assert.fail('no matching snapshot');
    }
    const host = await join({ name: 'host' }),
      code = host.code;
    const a = await join({ code, name: 'guest' });
    await join({ code });
    await join({ code });
    a.ws.send(JSON.stringify({ op: 'input', fw: 1, yaw: 0, pitch: 0 }));
    const before = await snapshot(host.ws, (players) => players[a.id]?.z < 4.27);
    assert(!JSON.stringify(before).includes(a.resume));
    a.ws.terminate();
    const offline = await snapshot(host.ws, (players) => players[a.id]?.offline);
    assert((await join({ code })).error);
    assert((await join({ code, id: a.id, resume: 'not-the-owner' })).error);
    const back = await join({ code, id: a.id, resume: a.resume });
    assert.equal(back.id, a.id);
    const current = await snapshot(host.ws, (players) => !players[a.id]?.offline);
    assert.equal(Object.keys(current).length, 4);
    assert.equal(current[a.id].name, 'guest');
    assert.equal(current[a.id].z, offline[a.id].z);
    back.ws.close(1000);
    await snapshot(host.ws, (players) => !players[a.id]);
    assert((await join({ code })).id);
  },
);
