import test from 'node:test';
import assert from 'node:assert/strict';
import { House, move, dist, route } from '../public/src/house.js';
import { items, stairs, blocked, altitude, spawn, H } from '../public/src/plan.js';
const dt = 1 / 60;
function run(g, p, n, keys = {}) {
  for (let i = 0; i < n; i++) {
    if (move(p, keys, dt, g.state)) g.footfall(p, true);
    g.tick(dt);
  }
}
test('both flights can be climbed and descended without a ladder', () => {
  for (let st of stairs) {
    let g = new House(),
      p = g.add('a', 'visitor');
    Object.assign(p, { f: st.f, x: st.x, z: st.sign * 0.48, yaw: st.sign > 0 ? Math.PI : 0 });
    run(g, p, 128, { fw: 1 });
    run(g, p, 12);
    assert.equal(p.f, st.f + 1);
    assert.equal(altitude(p), H * (st.f + 1));
    run(g, p, 128, { fw: -1 });
    run(g, p, 12);
    assert.equal(p.f, st.f);
    assert.equal(altitude(p), H * st.f);
  }
});
test('the floor openings require crouch and leave a clear route', () => {
  for (let [f, x] of [
    [0, -2.16],
    [2, -3.43],
  ]) {
    let g = new House(),
      p = g.add('a', 'visitor');
    Object.assign(p, { f, x, z: 0.69, yaw: 0 });
    run(g, p, 26, { fw: 1 });
    assert(p.z > 0.28);
    run(g, p, 81, { fw: 1, crouch: true });
    assert(p.z < -0.51);
    assert(!blocked(f, x, p.z, g.state));
  }
});
test('closed door, shared inventory, optional battery and private torches', () => {
  let g = new House(),
    a = g.add('a', 'Alpha'),
    b = g.add('b', 'Beta');
  g.start();
  let use = (id, arg) => g.action(id, 'use', { id: arg });
  assert(blocked(0, -1.32, -3.32, g.state));
  use('a', 'door0');
  assert(!g.state.open[0]);
  Object.assign(a, { x: -2.2, z: -3.32 });
  use('a', 'door0');
  assert(g.state.open[0]);
  Object.assign(a, { x: -3.9, z: -4.91 });
  use('a', 'fuse');
  assert(g.state.fuse);
  Object.assign(b, { x: -3.65, z: 1.6 });
  use('b', 'torch');
  assert(b.light && !a.light);
  b.charge = 1;
  g.action('b', 'battery');
  assert.equal(b.charge, 100);
  assert(!b.slots.includes('cell'));
  Object.assign(b, { x: 3.8, z: -5, f: 1 });
  use('b', 'box');
  assert.equal(g.events.at(-1).kind, 'confirm');
  assert(!g.state.power);
  g.action('b', 'use', { id: 'box', confirm: true });
  assert(g.state.power && !g.state.fuse);
  run(g, b, 250);
  assert(g.state.collapse && !g.state.monster);
  run(g, b, 245);
  assert(g.state.monster);
});
test('hearing, pursuit, failed escape, and one surviving teammate', () => {
  let g = new House(),
    p = g.add('a', 'Visitor'),
    b = g.add('b', 'Guest'),
    s = g.state;
  s.power = true;
  g.wake = 0;
  run(g, p, 1);
  let m = s.monster;
  assert.equal(m.mode, 'patrol');
  g.sound(p, 0.82);
  assert.equal(m.mode, 'patrol');
  g.sound(p, 14);
  assert.equal(m.mode, 'alert');
  Object.assign(p, { x: m.x, z: m.z + 1.8 });
  m.yaw = 0;
  g.tick(dt);
  assert.equal(m.mode, 'pursue');
  run(g, p, 190);
  assert(p.dead && !s.lost);
  Object.assign(b, { x: m.x, z: m.z, f: m.f });
  run(g, b, 165);
  assert(b.dead && s.lost);
});
test('alarm rejects wrong code, exit requires the shared key', () => {
  let g = new House(() => 0.22),
    p = g.add('a', 'visitor'),
    s = g.state;
  Object.assign(p, { x: 0, z: 5 });
  g.action('a', 'use', { id: 'exit' });
  assert(!s.won);
  Object.assign(p, { x: 5, z: 4, f: 2 });
  s.power = true;
  s.marks = ['2', '2', '2'];
  g.action('a', 'use', { id: 'safe', code: '101' });
  assert.equal(g.events.at(-1).kind, 'wrong');
  assert(!s.key);
});
test('pathfinding across floors after collapse', () => {
  for (let it of items.filter((i) => ['mark', 'box', 'safe', 'exit'].includes(i.type))) {
    let path = route(spawn, it, true);
    assert(path?.length);
    assert(Math.hypot(path.at(-1).x - it.x, path.at(-1).z - it.z) < 2.2);
  }
});
test('complete escape via inputs only, including the two ladders and a decoy', () => {
  let g = new House(),
    p = g.add('a', 'visitor'),
    s = g.state;
  g.start();
  const list = [
    [-3.67, 2.13],
    'torch',
    '~flash',
    [-2.75, 1.33],
    [-2.19, 1.29],
    [-2.2, -1.05, 'c'],
    [-2.51, -1.25],
    [-2.53, -3.77],
    [-3.54, -4.78],
    'fuse',
    [-2.31, -3.32],
    'door0',
    [2.03, -3.32],
    [1.95, -5.02],
    'mark0',
    [2.04, -3.32],
    [-2.27, -3.32],
    [-2.67, -4.61],
    'lad0',
    [-2.96, -3.32],
    [-3.04, 1.08],
    [-3.15, 4.75],
    'mark1',
    'wind1',
    [-2.11, 3.32],
    'door5',
    [3.06, 3.32],
    [3.05, 4.02],
    'lad1',
    [3.04, 3.32],
    [-3.79, 3.32],
    [-4.48, 1.41],
    'mark2',
    [-3.46, 3.32],
    [2.96, 3.32],
    [3.02, 4.07],
    'drop1',
    [3.36, 1.62],
    [3.36, -3],
    [3.84, -4.82],
    'box',
    [3.36, -2.1],
    [3.36, 3.82],
    'lad1',
    [4.81, 4.14],
    'safe',
    [3.43, 4.02],
    'drop1',
    '~wind',
    [3.37, 1.77],
    [3.37, -3.3],
    [-0.25, -3.32],
    [-2.6, -3.32],
    [-2.66, -4.21],
    'drop0',
    [-2.21, -3.3],
    [0, -3.3],
    [0, 4.92],
    'exit',
  ];
  let tick = (m) => {
    move(p, m, 1 / 60, s);
    g.tick(1 / 60);
    if (s.lost) throw Error('lost at ' + JSON.stringify(p));
  };
  for (let v of list) {
    if (typeof v === 'string') {
      if (v.startsWith('~')) g.action('a', v.slice(1));
      else {
        let it = items.find((i) => i.id === v);
        if (dist(p, it) > 2.2) throw Error('too far: ' + v);
        g.action('a', 'use', { id: v, code: s.marks.slice().reverse().join(''), confirm: true });
      }
      for (let i = 0; i < 18; i++) tick({});
    } else {
      let [x, z, c] = v;
      for (let i = 0; i < 1000; i++) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < 0.07) break;
        if (i === 999) throw Error('stuck ' + [p.x, p.z] + ' on ' + v);
        p.yaw = Math.atan2(p.x - x, p.z - z);
        tick({ fw: Math.min(1, d * 3), run: s.power && d > 1, crouch: c === 'c' });
      }
      for (let i = 0; i < 15; i++) tick({});
    }
  }
  assert(s.won && s.power && s.key && s.monster && s.collapse && !s.lost);
  assert(g.events.some((e) => e.kind === 'ring'));
});

test('four simultaneous arrivals have distinct, walkable spawn positions', () => {
  const game = new House();
  const team = Array.from({ length: 4 }, (_, i) => game.add(`p${i}`, `guest ${i}`));
  for (const [i, player] of team.entries()) {
    assert(!blocked(player.f, player.x, player.z, game.state), `spawn ${i} is blocked`);
    for (const other of team.slice(0, i))
      assert(dist(player, other) > 0.6, `spawn ${i} overlaps a teammate`);
  }
  for (const player of team) {
    const before = player.z;
    run(game, player, 24, { fw: 1 });
    assert(player.z < before - 0.6, `${player.name} cannot leave the spawn`);
  }
});

test('the second-floor crate supports a jump and a walk back down', () => {
  const game = new House(),
    player = game.add('a', 'visitor');
  Object.assign(player, { f: 1, x: 3.25, z: 5.13, yaw: Math.PI / 2 });
  run(game, player, 1, { fw: 1, jump: true });
  run(game, player, 34, { fw: 1 });
  run(game, player, 25);
  assert(Math.abs(player.x - 1.88) < 0.15);
  assert.equal(player.foot, 0.37);
  assert.equal(player.vy, 0);
  run(game, player, 43, { fw: -1 });
  assert(player.x > 3.25);
  assert.equal(player.foot, 0);
  assert.equal(player.vy, 0);
  assert.equal(game.events.filter((e) => e.kind === 'land').length, 2);
});
