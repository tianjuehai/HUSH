import test from 'node:test';
import assert from 'node:assert/strict';
import { House, move, newPlayer } from '../public/src/house.js';
import { blocked } from '../public/src/plan.js';
import { LocalMotion, RemoteMotion } from '../public/src/motion.js';

const state = new House().state;
const walk = { fw: 1, yaw: 0 };
const start = () => ({ ...newPlayer('me', 'P'), x: 0, z: 4 });

test('local input starts, turns and brakes before any network reply; no mutation or unlimited drift', () => {
  const motion = new LocalMotion(),
    p = Object.freeze(start());
  motion.receive(p, state, 0);
  motion.record(walk, 0);
  assert(motion.sample(1 / 144).z < 4);
  motion.record({ ...walk, yaw: -Math.PI / 2 }, 0.07);
  assert(motion.sample(0.15).x > 0.05);
  motion.record({ yaw: 0 }, 0.15);
  const stopped = motion.sample(0.3);
  assert(stopped.speed < 0.2);
  assert.deepEqual(motion.sample(5), stopped);
  assert.deepEqual(p, start());
  motion.clear();
  assert.equal(motion.sample(6), null);
});

test('20 Hz authoritative snapshots with jitter give smooth 120 Hz walking and settle at the server stop', () => {
  const m = new LocalMotion(),
    server = start(),
    packets = [],
    inputs = [];
  m.receive({ ...server }, state, 0);
  let last = server.z,
    held,
    jitter = 0;
  // 40 Hz input, 50 ms upstream, 60 Hz simulation, 33-67 ms downstream.
  for (let frame = 0; frame <= 240; frame++) {
    const t = frame / 120;
    if (frame % 3 === 0) {
      const input = { ...walk, fw: t < 1.3 ? 1 : 0 };
      inputs.push({ at: frame + 6, input, seq: m.record(input, t) });
    }
    if (frame && frame % 2 === 0) {
      while (inputs[0]?.at <= frame) held = inputs.shift();
      move(server, held?.input ?? {}, 1 / 60, state);
      if (frame % 6 === 0) {
        const arrival = frame + [4, 8, 6, 5][jitter++ % 4];
        packets.push({
          arrival,
          player: { ...server, ack: held.seq, heldMs: Math.round(((frame - held.at) * 1000) / 120) },
        });
      }
    }
    while (packets[0]?.arrival <= frame) {
      const before = m.sample(t);
      m.receive(packets.shift().player, state, t);
      assert(Math.abs(before.z - m.sample(t).z) < 1e-7, 'packet must not step the camera');
    }
    const pose = m.sample(t);
    const speed = (last - pose.z) * 120;
    if (t > 0.58 && t < 1.3) assert(Math.abs(speed - 2.36) < 0.04, `speed ${speed} at ${t}`);
    last = pose.z;
  }
  assert(Math.abs(last - server.z) < 0.005);
});

test('prediction uses real room collisions and never replays a confirmed jump', () => {
  const m = new LocalMotion();
  const door = { ...start(), x: -0.9, z: -3.32 };
  m.receive(door, state, 0);
  m.record({ yaw: 0, rt: -1, run: true }, 0);
  const end = m.sample(0.29);
  assert(end.x < door.x && end.x >= -1.03 && !blocked(0, end.x, end.z, state));
  const desk = { ...start(), x: -3.7, z: 1.78 };
  m.receive(desk, state, 1, true);
  m.record({ ...walk, run: true }, 1);
  const stop = m.sample(1.3);
  assert(stop.z > 1.1 && stop.z < desk.z && !blocked(0, stop.x, stop.z, state));
  const p = start();
  m.receive(p, state, 2, true);
  const seq = m.record({ yaw: 0, jump: true }, 2);
  assert(m.sample(2.06).foot > 0);
  move(p, { jump: true }, 1 / 60, state);
  assert(p.foot > 0);
  for (let i = 1; i <= 55; i++) {
    move(p, {}, 1 / 60, state);
    if (i % 3 === 0)
      m.receive({ ...p, ack: seq, heldMs: Math.round((i * 1000) / 60) }, state, 2 + i / 60 + 0.05);
  }
  assert(m.sample(3).foot < 0.01);
  assert.equal(m.sample(3).vy, 0);
});

test('wardrobe, death, ladder and reconnection discard speculative movement', () => {
  const m = new LocalMotion();
  for (const change of [{ hidden: 'hide1' }, { dragAt: 0 }, { dead: true }]) {
    m.receive(start(), state, 0, true);
    m.record(walk, 0);
    m.receive({ ...start(), ...change }, state, 0.05);
    assert.equal(m.sample(0.1), null);
  }
  m.receive(start(), state, 1, true);
  m.record(walk, 1);
  const top = { ...start(), f: 1, x: -2.42, z: -4.39 };
  m.receive(top, state, 1.12, true);
  assert.deepEqual(m.sample(1.19), top);
  m.record(walk, 1.2);
  m.receive(top, state, 1.24, true);
  assert.deepEqual(m.sample(1.29), top);
});

test('teammate and monster poses interpolate, but current health, stun, hiding and teleport take priority', () => {
  const r = new RemoteMotion(),
    me = start();
  const a = { ...newPlayer('other', 'Q'), x: 0, z: 4, yaw: Math.PI - 0.04 };
  const b = { ...a, z: 3.8, yaw: -Math.PI + 0.04, hp: 1, light: true };
  const monster = { mode: 'pursue', f: 0, x: 0, z: 2, yaw: 0 };
  const team = { me, other: b },
    s = { time: 0.05, monster: { ...monster, z: 2.24 } };
  r.receive({ me, other: a }, { time: 0, monster });
  r.receive(team, s);
  let view;
  for (let i = 0; i < 13; i++) view = r.sample(1 / 120, 'me', team, s);
  assert.equal(view.players.me, me);
  const other = view.players.other;
  assert(other.z > 3.8 && other.z < 4 && Math.abs(other.yaw) > 3);
  assert(other.light && other.hp === 1);
  assert(view.state.monster.z > 2 && view.state.monster.z < 2.24);
  const stunned = { ...s, monster: { ...s.monster, mode: 'stunned' } };
  assert.equal(r.sample(0, 'me', team, stunned).state.monster, stunned.monster);
  for (const change of [{ hidden: 'hide1' }, { dead: true }, { f: 2 }, { offline: true }]) {
    const other = { ...b, ...change };
    assert.equal(r.sample(0, 'me', { me, other }, s).players.other, other);
  }
  r.receive(team, s, true);
  assert.equal(r.sample(0.01, 'me', team, s).players.other, b);
});
