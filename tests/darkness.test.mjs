import test from 'node:test';
import { store, BATTERY_SECONDS } from '../public/src/gear.js';
import assert from 'node:assert/strict';
import { House, lighting, route } from '../public/src/house.js';
import {
  switches,
  containers,
  zoneOf,
  spawn,
  inReach,
  blocked,
  lights,
  wardrobes,
} from '../public/src/plan.js';

function start() {
  const game = new House(() => 0.28),
    p = game.add('a', '青岚'),
    s = game.state;
  return { game, p, s, use: (item, who = p) => game.action(who.id, 'use', { id: item.id }) };
}
function approach(it, s) {
  for (const d of [1, 0.8, 0.6, 0.35, 1.29])
    for (const a of [0, 0.42, -0.42, 0.83, -0.83, 1.12, -1.12]) {
      const q = { f: it.f, x: it.x + d * Math.sin(it.a + a), z: it.z + d * Math.cos(it.a + a) };
      if (!blocked(it.f, q.x, q.z, s) && inReach(q, it, s)) return q;
    }
  assert.fail('Unreachable: ' + it.id);
}

test('each of the 15 independent circuits has a real lamp and accessible plates, only the living room starts lit', () => {
  const { game, p, s, use } = start();
  assert.deepEqual(
    s.lit.map((x, i) => (x ? i : null)).filter((i) => i != null),
    [zoneOf(spawn)],
  );
  for (let i = 0; i < 15; i++) {
    assert(lights.some((l) => zoneOf(l) === i));
    assert.equal(switches.filter((it) => it.zone === i).length, i % 5 === 4 ? 2 : 1);
  }
  for (const it of switches) {
    const before = s.lit.slice();
    Object.assign(p, approach(it, s));
    assert(route(spawn, p)?.length, it.id);
    use(it);
    assert.equal(s.lit[it.zone], !before[it.zone]);
    use(it);
    assert.deepEqual(s.lit, before);
  }
  assert(!s.power && !s.monster);
  const it = switches[1];
  Object.assign(p, { f: 0, x: -0.95, z: it.z });
  use(it);
  assert(s.lit[2]);
  Object.assign(p, { f: 0, x: -3.5, z: it.z });
  use(it);
  assert(s.lit[2]);
});
test('SAN is per player, ±1/s at uneven frame intervals, clamped to 100; a torch pauses the counter', () => {
  const { game, p, s } = start(),
    q = game.add('b', '墨');
  store(p, 'torch');
  Object.assign(p, { x: 0, z: 0 });
  for (let i = 0; i < 100; i++) {
    game.tick(0.013);
    game.tick(0.017);
  }
  assert.equal(p.san, 97);
  assert.equal(q.san, 100);
  game.tick(0.7);
  game.action(p.id, 'flash');
  game.tick(3.9);
  assert.equal(p.san, 97);
  game.action(p.id, 'flash');
  game.tick(0.3);
  assert.equal(p.san, 96);
  s.lit[4] = true;
  game.tick(3);
  assert.equal(p.san, 99);
  game.tick(10);
  assert.equal(p.san, 100);
});
test('shared torch only helps nearby players, consumes the remaining charge exactly, and cannot light a hiding place', () => {
  const { game, p, s } = start(),
    q = game.add('b', '墨');
  s.lit.fill(false);
  store(q, 'torch');
  Object.assign(q, { light: true, charge: 50 / BATTERY_SECONDS });
  assert.equal(lighting(p, s, game.players), 'shared');
  game.tick(1.4);
  assert.equal(p.san, 100);
  assert(!q.light);
  game.tick(0.1);
  assert.equal(p.san, 99);
  assert.equal(q.san, 99);
  game.action('b', 'battery');
  assert(q.light);
  q.x = 0;
  game.tick(1);
  assert.equal(p.san, 98);
  s.lit.fill(true);
  p.hidden = 'hide1';
  game.tick(2);
  assert.equal(p.san, 96);
});
test('100 seconds dark to reach zero; 10 seconds per pip; solo death is safe without a spawned monster', () => {
  const { game, p, s } = start();
  s.lit.fill(false);
  for (let i = 0; i < 6000; i++) game.tick(1 / 60);
  assert.equal(p.san, 0);
  assert.equal(p.hp, 3);
  assert(!s.lost);
  game.tick(9.99);
  assert.equal(p.hp, 3);
  game.tick(0.01);
  assert.equal(p.hp, 2);
  game.tick(10);
  assert.equal(p.hp, 1);
  game.tick(10);
  assert(s.lost && p.dead && !s.monster);
  assert.equal(p.cause, 'dark');
  const end = s.time;
  game.tick(10);
  assert.equal(s.time, end);
});
test('darkness death neither ends a living team’s game nor resets the stunned monster', () => {
  const { game, p, s } = start(),
    q = game.add('b', '墨');
  Object.assign(p, { x: 0, z: 0, san: 0, darkTime: 9.5, hp: 1 });
  s.power = true;
  s.monster = { x: 0, z: -1, f: 0, yaw: 0, mode: 'stunned', stunUntil: 5 };
  game.tick(1);
  assert(p.dead && !q.dead && !s.lost);
  assert.equal(s.monster.mode, 'stunned');
});
test('every stash reachable; one server-side roll per furniture piece, even for simultaneous searches at time zero', () => {
  const { game, p, s, use } = start(),
    q = game.add('b', '墨');
  assert.equal(containers.length, 20);
  const found = [];
  p.slots.fill(null);
  assert(!('loot' in s));
  for (const it of containers) {
    const pos = approach(it, s);
    assert(route(spawn, pos)?.length, it.id);
    Object.assign(q, { ...pos, f: (it.f + 1) % 3 });
    use(it, q);
    assert.equal(s.searched[it.i], null);
    Object.assign(p, pos);
    Object.assign(q, pos);
    use(it);
    use(it, q);
    use(it);
    assert.equal(s.searched[it.i], 0);
    // Unload between searches; the entire house exceeds a starter inventory.
    found.push(...p.slots.filter(Boolean));
    p.slots.fill(null);
  }
  assert.deepEqual(
    ['calm', 'heal', 'stun', 'cell', 'wind'].map((k) => found.filter((v) => v === k).length),
    [3, 2, 2, 2, 1],
  );
  assert.deepEqual(q.slots.filter(Boolean), ['cell']);
  assert.equal(game.events.filter((e) => e.kind === 'drawer').length, 20);
  assert.equal(game.events.filter((e) => e.text === '里面是空的').length, 10);
});
test('medicine never overfills or consumes at full; calming at zero clears pending damage', () => {
  const { game, p, s } = start();
  s.lit.fill(false);
  for (const kind of ['calm', 'calm', 'heal', 'heal']) store(p, kind);
  const use = () => {
    game.action(p.id, 'calm');
    game.action(p.id, 'heal');
  };
  use();
  assert.equal(p.slots.filter((k) => k === 'calm').length, 2);
  assert.equal(p.slots.filter((k) => k === 'heal').length, 2);
  Object.assign(p, { san: 0, darkTime: 9.9, hp: 1 });
  use();
  assert.equal(p.san, 40);
  assert.equal(p.hp, 2);
  assert.equal(p.darkTime, 0);
  game.tick(1);
  assert.equal(p.hp, 2);
  assert.equal(p.san, 39);
  p.san = 97;
  use();
  assert.equal(p.san, 100);
  assert.equal(p.hp, 3);
  p.hp = 2;
  use();
  assert.equal(p.hp, 2);
});
test('stun is instantaneous, inclusive at 3 m, never wasted on misses, blocks hearing, sight and attacks for all 5 seconds', () => {
  const { game, p, s } = start();
  store(p, 'stun');
  store(p, 'stun');
  const fire = () => game.action(p.id, 'stun');
  fire();
  assert.equal(p.slots.filter((k) => k === 'stun').length, 2);
  s.power = true;
  Object.assign(p, { x: 0, z: 1 });
  const m = (s.monster = { x: 0, z: -2.01, f: 0, yaw: 0, mode: 'pursue' });
  fire();
  assert.equal(p.slots.filter((k) => k === 'stun').length, 2);
  Object.assign(m, { x: 1.95, z: 1 });
  fire();
  assert.equal(p.slots.filter((k) => k === 'stun').length, 2);
  Object.assign(m, { x: 0, z: -2 });
  fire();
  fire();
  assert.equal(p.slots.filter((k) => k === 'stun').length, 1);
  assert.equal(m.mode, 'stunned');
  p.z = -1.5;
  game.sound(p, 25);
  game.tick(4.99);
  assert.equal(p.hp, 3);
  assert.equal(m.z, -2);
  assert.equal(m.mode, 'stunned');
  game.tick(0.01);
  assert.notEqual(m.mode, 'stunned');
  game.tick(0.016);
  assert.equal(p.hp, 2);
});
test('a stunned monster cannot witness wardrobe entry; no attacks while hidden after it recovers', () => {
  const { game, p, s, use } = start(),
    it = wardrobes[1];
  store(p, 'stun');
  Object.assign(p, { x: it.exitX, z: it.exitZ });
  s.power = true;
  s.monster = { x: p.x, z: p.z - 1, f: 0, yaw: 0, mode: 'pursue' };
  game.action(p.id, 'stun');
  use(it);
  assert(p.hidden && !p.exposed);
  for (let i = 0; i < 420; i++) game.tick(1 / 60);
  assert.equal(p.hp, 3);
  assert(!p.exposed);
});
