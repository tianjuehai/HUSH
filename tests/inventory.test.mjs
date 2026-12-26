import test from 'node:test';
import assert from 'node:assert/strict';
import { House, route } from '../public/src/house.js';
import { store, BATTERY_SECONDS } from '../public/src/gear.js';
import {
  blocked,
  canPack,
  containers,
  deskTorches,
  torchAvailable,
  items,
  onStair,
  packSites,
  spawn,
  zoneOf,
} from '../public/src/plan.js';

function launch(count = 1, rng = () => 0) {
  const game = new House(rng);
  for (let i = 0; i < count; i++) game.add(String(i), `P${i}`);
  game.start();
  return { game, s: game.state, p: game.players[0], q: game.players[1] };
}
function goTo(p, item) {
  Object.assign(p, { f: item.f, x: item.x, z: item.z });
}
function use(game, p, item) {
  game.action(p.id, 'use', { id: item.id });
}
function fill(p) {
  while (p.slots.includes(null)) assert(store(p, 'cell'));
}

test('a cell lasts 120 seconds of cumulative light, then switching on needs a new cell', () => {
  const { game, p } = launch();
  assert.equal(BATTERY_SECONDS, 120);
  assert.equal(p.slots.length, 6);
  assert.deepEqual(p.slots.filter(Boolean), ['cell']);
  Object.assign(p, { x: -3.65, z: 1.6 });
  game.action(p.id, 'use', { id: 'torch' });
  assert(p.torch && p.light);
  assert.equal(p.charge, 100);
  game.action(p.id, 'battery');
  assert(p.slots.includes('cell'));
  game.tick(60);
  assert.equal(p.charge, 50);
  game.action(p.id, 'flash');
  game.tick(120);
  assert.equal(p.charge, 50);
  game.action(p.id, 'flash');
  for (let i = 0; i < 3599; i++) game.tick(1 / 60);
  assert(p.light && p.charge > 0);
  game.tick(1 / 60);
  assert(!p.light && !p.charge);
  game.action(p.id, 'flash');
  assert(!p.light);
  game.action(p.id, 'battery');
  assert(p.light && p.charge === 100 && !p.slots.includes('cell'));
  game.tick(120);
  assert(!p.light && !p.charge);
});

test('selection alone never uses anything; selected copy, stale input, and discard are checked by the host', () => {
  const { game, p } = launch();
  p.san = 10;
  assert.equal(store(p, 'calm'), 4);
  assert.equal(store(p, 'calm'), 1);
  game.select(p.id, 3);
  for (const index of [6, 9, -1, 2.2, null, '2']) game.select(p.id, index);
  assert.equal(p.selected, 3);
  game.action(p.id, 'slot', { index: 0, kind: 'calm' });
  game.action(p.id, 'slot', { index: 3, kind: 'heal' });
  assert.equal(p.san, 10);
  game.action(p.id, 'slot', { index: 3, kind: 'calm' });
  assert.equal(p.san, 50);
  assert.equal(p.slots[3], null);
  assert.equal(p.slots[0], 'calm');
  game.select(p.id, 0);
  game.action(p.id, 'discard', { index: 0, kind: 'calm' });
  assert.equal(p.san, 50);
  assert.equal(p.slots[0], null);
  store(p, 'torch');
  game.action(p.id, 'discard', { index: 0, kind: 'torch' });
  assert(p.torch);
  assert(!store(p, 'torch'));
});

test('full inventory preserves floor pickups and drawers for teammates, but does not block quest progress', () => {
  const { game, s, p, q } = launch(2);
  fill(p);
  const before = p.slots.slice();
  assert(!store(p, 'stun'));
  const cell = items.find((it) => it.id === 'cell0');
  Object.assign(p, { x: -3.31, z: -1.74 });
  goTo(q, p);
  use(game, p, cell);
  assert(!s.taken.includes(cell.id));
  use(game, q, cell);
  assert(s.taken.includes(cell.id));
  assert.equal(q.slots.filter((k) => k === 'cell').length, 2);
  const desk = containers.find((it) => zoneOf(it) === zoneOf(spawn) && it.furniture === 'desk');
  Object.assign(p, { x: -3.94, z: 2.03 });
  goTo(q, p);
  use(game, p, desk);
  assert.equal(s.searched[desk.i], null);
  use(game, q, desk);
  assert.equal(s.searched[desk.i], 0);
  assert(q.slots.includes('calm'));
  Object.assign(p, { x: -3.9, z: -4.91 });
  game.action(p.id, 'use', { id: 'fuse' });
  assert(s.fuse);
  assert.deepEqual(p.slots, before);
});

test('one reachable pack per initial member, excluding the starting room, with no reroll on departure', () => {
  assert.equal(new Set(packSites.map(zoneOf)).size, 14);
  for (const it of packSites) {
    const { s } = launch();
    assert.notEqual(zoneOf(it), zoneOf(spawn));
    assert(!blocked(it.f, it.x, it.z, s) && !onStair(it), it.id);
    assert(route(spawn, it)?.length, it.id);
    assert(route(spawn, it, true)?.length, it.id + ' after collapse');
  }
  for (const count of [1, 2, 3, 4]) {
    const { game, s } = launch(count, () => 0.38);
    const first = s.packs.slice();
    assert.equal(first.length, count);
    assert.equal(new Set(first).size, count);
    assert(first.every((id) => packSites.some((it) => it.id === id)));
    assert.notDeepEqual(first, launch(count, () => 0.85).s.packs);
    delete game.players[0];
    game.start();
    assert.deepEqual(s.packs, first);
  }
});

test('a backpack can be equipped at capacity, adds four stable slots and cannot be stacked or taken twice', () => {
  const { game, s, p, q } = launch(2);
  fill(p);
  const original = p.slots.slice();
  const [one, two, absent] = packSites;
  goTo(p, absent);
  use(game, p, absent);
  assert(!p.backpack);
  assert(!canPack(p, one, s));
  use(game, p, one);
  assert(!p.backpack);
  goTo(p, one);
  goTo(q, one);
  use(game, p, one);
  use(game, q, one);
  assert(p.backpack && !q.backpack);
  assert.equal(p.slots.length, 10);
  assert.deepEqual(p.slots.slice(0, 6), original);
  goTo(p, two);
  use(game, p, two);
  assert.deepEqual(s.taken, [one.id]);
  goTo(q, two);
  use(game, q, two);
  assert(q.backpack);
  assert.equal(q.slots.length, 10);
  for (const kind of ['cell', 'calm', 'wind', 'heal']) assert(store(p, kind));
  assert(!store(p, 'wind'));
  assert.equal(p.slots.filter(Boolean).length, 10);
  game.select(p.id, 9);
  p.hp = 2;
  game.action(p.id, 'slot', { index: 9, kind: 'heal' });
  assert.equal(p.hp, 3);
  assert.equal(p.slots[9], null);
  assert.equal(p.slots.length, 10);
});

function atDesk(p) {
  Object.assign(p, { x: -3.65, z: 1.73, f: 0 });
}

test('the desk has one real pickup per starting player, not one private copy per viewer', () => {
  for (let count = 1; count <= 4; count++) {
    const { game, s, p, q } = launch(count);
    const remaining = () => deskTorches.filter((it) => torchAvailable(it, s));
    assert.equal(remaining().length, count);
    assert.equal(new Set(s.torches).size, count);
    assert.equal(new Set(remaining().map((it) => it.x)).size, count);
    const spawned = s.torches.slice();
    const selected = remaining().reverse();
    use(game, p, selected[0]); // still at spawn, out of reach
    assert(!p.torch);
    atDesk(p);
    if (count < 4) use(game, p, deskTorches[count]);
    assert(!p.torch);
    for (const [i, it] of selected.entries()) {
      const player = game.players[i];
      atDesk(player);
      use(game, player, it);
      assert(player.torch && player.light);
      assert.equal(player.slots[player.selected], 'torch');
      assert.equal(remaining().length, count - i - 1);
      if (i === 0 && q) {
        atDesk(q);
        use(game, q, it); // two players tried the same unit
        use(game, p, selected[1]); // previous owner tried a second unit
        assert(!q.torch);
        assert.equal(remaining().length, count - 1);
      }
    }
    assert.equal(s.taken.length, count);
    delete game.players[0];
    game.start();
    assert.deepEqual(s.torches, spawned);
    assert.equal(remaining().length, 0);
  }
});

test('a full inventory never removes a flashlight from the desk', () => {
  const { game, s, p, q } = launch(2);
  atDesk(p);
  atDesk(q);
  fill(p);
  const [first, second] = deskTorches;
  use(game, p, second);
  assert(!p.torch && torchAvailable(second, s));
  use(game, q, second);
  assert(q.torch && !torchAvailable(second, s));
  assert(torchAvailable(first, s));
});
