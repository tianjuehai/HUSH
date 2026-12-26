import test from 'node:test';
import { store } from '../public/src/gear.js';
import assert from 'node:assert/strict';
import { House, move, route, dist, RUN_SPEED, CHASE_SPEED } from '../public/src/house.js';
import { wardrobes, blocked, spawn, atDoors } from '../public/src/plan.js';

function tick(h, count) {
  for (let i = 0; i < count; i++) h.tick(1 / 60);
}
function setup(it, range = 1.9, front = true) {
  const g = new House(),
    p = g.add('p', '访客');
  store(p, 'torch');
  Object.assign(p, { x: it.exitX, z: it.exitZ, f: it.f, light: true });
  g.state.power = true;
  g.state.monster = {
    mode: 'patrol',
    x: p.x + range * it.nx,
    z: p.z + range * it.nz,
    f: it.f,
    yaw: it.a + (front ? Math.PI : 0),
  };
  return { g, p, use: () => g.action('p', 'use', { id: it.id }) };
}

test('two solid wardrobes per floor with reachable thresholds before and after collapse', () => {
  for (let f = 0; f < 3; f++) assert.equal(wardrobes.filter((it) => it.f === f).length, 2);
  for (const it of wardrobes) {
    const { g, p, use } = setup(it, 2, false);
    assert(blocked(it.f, it.cx, it.cz, g.state));
    assert(!blocked(it.f, p.x, p.z, g.state), it.id);
    assert(atDoors(p, it));
    for (const collapse of [true, false]) {
      const path = route(spawn, p, collapse);
      assert(path?.length && dist(path.at(-1), p) < 0.31, it.id);
    }
    use();
    assert.equal(p.hidden, it.id);
    use();
    assert(!p.hidden);
    assert(!blocked(it.f, p.x, p.z, g.state));
  }
});
test('turning away even at close range protects the entrant; hidden players cannot act or be attacked', () => {
  const it = wardrobes[3],
    { g, p, use } = setup(it, 0.62, false);
  use();
  assert(!p.exposed && !p.light && p.hidden === it.id);
  const prior = { ...p };
  g.action('p', 'flash');
  g.action('p', 'wind');
  g.action('p', 'use', { id: 'cell1' });
  move(p, { fw: 1, run: true, crouch: true, jump: true }, 0.2, g.state);
  assert.deepEqual(p, prior);
  g.state.monster.yaw = it.a + Math.PI;
  tick(g, 270);
  assert.equal(p.hp, 3);
  assert(!g.state.lost);
  use();
  assert(!p.hidden);
});
test('only the first player can enter; leaving the room frees the wardrobe', () => {
  const it = wardrobes[1],
    { g, p, use } = setup(it, 1, false);
  const q = g.add('q', '队友');
  Object.assign(q, { x: p.x, z: p.z });
  use();
  g.action('q', 'use', { id: it.id });
  assert(!q.hidden);
  delete g.players.p;
  g.action('q', 'use', { id: it.id });
  assert.equal(q.hidden, it.id);
});
test('a wall blocks a frontal witness and rear-side cabinet entry is rejected', () => {
  const it = wardrobes[2],
    { g, p, use } = setup(it);
  Object.assign(g.state.monster, { x: -0.55, z: p.z, yaw: -Math.PI / 2 });
  const x = p.x;
  p.x = -0.55;
  use();
  assert(!p.hidden);
  p.x = x;
  use();
  assert(!p.exposed && p.hidden === it.id);
});
test('a witnessed entry commits the monster to reaching the cabinet, dragging, then killing', () => {
  for (const it of wardrobes) {
    const { g, p, use } = setup(it, it.id === 'hide2' ? 0.8 : 1.26);
    const survivor = g.add('other', '队友');
    use();
    assert(p.exposed && p.hidden === it.id, it.id);
    use();
    assert(p.hidden);
    tick(g, 1);
    assert.equal(g.state.monster.mode, 'extract');
    g.sound(survivor, 20);
    for (let i = 0; i < 120 && p.dragAt == null; i++) tick(g, 1);
    assert(p.dragAt != null && dist(g.state.monster, p) < 0.58, it.id);
    assert(!p.hidden && !p.dead);
    use();
    assert(!p.hidden);
    tick(g, 60);
    assert(p.dead && p.hp === 0 && !g.state.lost);
    assert.deepEqual(
      g.events.slice(-2).map((e) => e.kind),
      ['drag', 'death'],
    );
  }
});
test('each normal hit removes one pip with 1.3 s protection, third hit ends solo', () => {
  const { g, p } = setup(wardrobes[3], 0.55);
  tick(g, 1);
  assert.equal(p.hp, 2);
  tick(g, 77);
  assert.equal(p.hp, 2);
  tick(g, 3);
  assert.equal(p.hp, 1);
  assert(!p.dead);
  tick(g, 80);
  assert(p.hp === 0 && p.dead && g.state.lost);
});
test('straight pursuit covers 1.2 times the sprint distance across multiple path nodes', () => {
  const g = new House(),
    p = g.add('p', '队友');
  Object.assign(p, { x: 0, z: -2 });
  g.state.power = true;
  const m = (g.state.monster = { f: 0, x: 0, z: -5, yaw: 0, mode: 'patrol' });
  const start = { ...m };
  tick(g, 22);
  assert.equal(m.mode, 'pursue');
  assert.equal(CHASE_SPEED, RUN_SPEED * 1.2);
  assert(Math.abs(dist(start, m) - (RUN_SPEED * 1.2 * 22) / 60) < 0.002);
});
