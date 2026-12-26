import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

// Exercise the actual wire protocol. No test-only routes or game state hooks.
test(
  'captain starts the lobby; only the original team can resume the running game',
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
      const messages = [];
      ws.on('message', (data) => messages.push(JSON.parse(data)));
      return { ws, messages, ...JSON.parse(reply) };
    }
    async function snapshot(ws, ready) {
      for (let i = 0; i < 50; i++) {
        const [data] = await once(ws, 'message');
        const m = JSON.parse(data);
        if (m.players && ready(m.players)) return m.players;
      }
      assert.fail('no matching snapshot');
    }
    const first = await join({ name: 'first' }),
      code = first.code;
    const host = await join({ code, name: 'host' });
    const a = await join({ code, name: 'guest' });
    a.ws.send(JSON.stringify({ op: 'start' }));
    a.ws.send(JSON.stringify({ op: 'input', fw: 1, yaw: 0, pitch: 0 }));
    a.ws.send(JSON.stringify({ op: 'select', index: 3 }));
    await join({ code });
    assert((await join({ code })).error);
    const nextRoster = async (ws, ready) => {
      for (;;) {
        const [data] = await once(ws, 'message');
        const m = JSON.parse(data);
        assert(!m.players, 'lobby must not send live updates');
        if (m.lobby && ready(m.lobby)) return m.lobby;
      }
    };
    const change = nextRoster(host.ws, (m) => m.members.length === 3);
    first.ws.close(1000);
    const promoted = await change;
    assert.equal(promoted.captain, host.id);
    assert.deepEqual(
      promoted.members.map((m) => m.name),
      ['host', 'guest', '访客 4'],
    );
    const full = nextRoster(host.ws, (m) => m.members.length === 4);
    const fourth = await join({ code });
    await full;
    const dropping = nextRoster(host.ws, (m) => m.members.some((x) => x.offline));
    fourth.ws.terminate();
    await dropping;
    host.ws.send(JSON.stringify({ op: 'start' }));
    const recovered = nextRoster(host.ws, (m) => m.members.every((x) => !x.offline));
    await join({ code, id: fourth.id, resume: fourth.resume });
    await recovered;
    assert(!host.messages.some((m) => m.s));
    host.ws.send(JSON.stringify({ op: 'start' }));
    const initial = await snapshot(host.ws, () => true);
    assert.equal(initial[a.id].selected, 0);
    assert.equal(initial[a.id].z, 4.53);
    const { packs, torches } = host.messages.find((m) => m.s).s;
    assert.equal(new Set(torches).size, 4);
    assert.equal(new Set(packs).size, 4);
    a.ws.send(JSON.stringify({ op: 'select', index: 5 }));
    a.ws.send(JSON.stringify({ op: 'input', seq: 12, fw: 1, yaw: 0, pitch: 0 }));
    const before = await snapshot(host.ws, (players) => players[a.id]?.z < 4.27);
    assert.equal(before[a.id].ack, 12);
    assert(before[a.id].heldMs >= 0 && before[a.id].heldMs <= 400);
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
    assert.equal(current[a.id].selected, 5);
    assert.equal(current[a.id].z, offline[a.id].z);
    back.ws.close(1000);
    await snapshot(host.ws, (players) => !players[a.id]);
    assert.match((await join({ code })).error, /已开始/);
    assert.deepEqual(host.messages.filter((m) => m.s).at(-1).s.packs, packs);
    assert.deepEqual(host.messages.filter((m) => m.s).at(-1).s.torches, torches);
    const solo = await join({ solo: true });
    await snapshot(solo.ws, () => true);
    assert.equal(solo.messages.find((m) => m.s).s.packs.length, 1);
    assert.deepEqual(solo.messages.find((m) => m.s).s.torches, ['torch']);
  },
);
