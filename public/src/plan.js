// Metres, right handed. North is -Z. Both the renderer and simulation use this floor plan.
export const H = 3.25,
  B = 6.25,
  spawn = { f: 0, x: -3.7, z: 4.92, yaw: 0 },
  front = 3.32,
  gap = 1.24;
export const stairs = [
  { f: 0, x: 4.94, sign: 1 },
  { f: 1, x: -4.94, sign: -1 },
];
export const wells = [
  { f: 0, x: -2.42, z: -5.5 },
  { f: 1, x: 3.02, z: 5.48 },
];
export const rooms = [
  ['餐厅', '厨房', '起居室', '楼梯间'],
  ['旧卧室', '配电间', '书房', '楼梯间'],
  ['阁楼', '收藏室', '画室', '钟房'],
];
// Four rooms and one independently switched hall per storey.
export function zoneOf(p) {
  return p.f * 5 + (Math.abs(p.x) < 1.32 ? 4 : (p.z > 0 ? 2 : 0) + (p.x > 0 ? 1 : 0));
}
export function room(p) {
  return rooms[p.f][zoneOf(p) % 5] ?? '长廊';
}
export const openings = [
  [-2.14, 3.38],
  [-3.03, 3.33],
  [-3.43, 3.38],
];
export const walls = [],
  doors = [],
  solids = [[], [], []],
  decor = [],
  items = [],
  rugs = [],
  lights = [],
  portraits = [];
export function block(f, x, z, w, d, kind = 'fixed') {
  solids[f].push({ x, z, w, d, kind });
}
function wall(f, x, z, w, d, kind = 'wall') {
  walls.push({ f, x, z, w, d, kind });
  block(f, x, z, w, d, kind);
}
function item(id, type, name, f, x, z, y = 1, a = 0, data = {}) {
  items.push({ id, type, name, f, x, z, y, a, ...data });
}
function prop(f, type, x, z, a = 0, s = 1, y = 0, collision = true) {
  decor.push({ f, type, x, z, a, s, y });
  const size = {
    clock: [0.61, 0.44],
    sofa: [2.65, 0.87],
    bed: [1, 2.06],
    chair: [0.53, 0.53],
    arm: [0.83, 0.74],
    daybed: [1.94, 0.84],
    bureau: [1.7, 0.83],
    desk: [1.56, 0.72],
    shelf: [1.37, 0.54],
    crate: [0.7, 0.44],
    tv: [0.4, 0.35],
    night: [0.48, 0.47],
    table: [0.9, 0.44],
    cabinet: [2, 0.62],
    wheel: [0.72, 0.93],
    bags: [1.35, 0.45],
    stand: [0.77, 0.54],
    sink: [1.7, 0.64],
    piano: [1.48, 0.7],
  }[type];
  if (size && collision) {
    let [w, d] = size;
    if (Math.abs(Math.sin(a)) > 0.72) [w, d] = [d, w];
    block(f, x, z, w * s, d * s, type === 'crate' ? 'low' : 'prop');
  }
}
const pi = Math.PI,
  R = pi / 2;
for (let f = 0; f < 3; f++) {
  for (const sign of [-1, 1]) {
    wall(f, sign * 6.075, 0, 0.15, 12.8);
    wall(f, 0, sign * 6.325, 12, 0.15);
    for (const [a, b] of [
      [-B, -front - gap / 2],
      [-front + gap / 2, front - gap / 2],
      [front + gap / 2, B],
    ])
      wall(f, sign * 1.32, (a + b) / 2, 0.14, b - a);
    for (const dir of [-1, 1]) {
      let x = sign * 1.32,
        z = dir * front,
        i = doors.length;
      doors.push({ i, f, x, z, sign, dir, room: room({ x: 2 * sign, z, f }) });
      item('door' + i, 'door', '门', f, x, z, 1.15, 0, { i });
    }
    const cut = openings[f][sign > 0 ? 1 : 0],
      width = sign < 0 && f !== 1 ? 1.25 : 1.35;
    for (let [a, b] of [
      [1.37, Math.abs(cut) - width / 2],
      [Math.abs(cut) + width / 2, 6],
    ])
      wall(f, (sign * (a + b)) / 2, 0, b - a, 0.16);
    walls.push({ f, x: cut, z: 0, w: width, d: 0.16, kind: sign < 0 && f !== 1 ? 'hole' : 'lintel' });
    if (sign < 0 && f !== 1) block(f, cut, 0, width, 0.16, 'crawl');
  }
  for (let z of [-2.88, 2.88]) rugs.push({ f, x: 0, z, w: 1.35, d: 5.69, a: 0 });
}
for (const { x, sign, f } of stairs) {
  for (let i of [f, f + 1]) {
    for (let dx of [-0.79, 0.79]) block(i, x + dx, 2.875 * sign, 0.09, 4.06, 'rail');
    block(i, x, sign * (i === f ? 4.97 : 0.81), 1.63, 0.09, 'rail');
  }
}
for (const { x, z, f } of wells) {
  const s = Math.sign(z);
  block(f, x, z + 0.25 * s, 0.92, 0.13, 'rail');
  block(f + 1, x, z, 1.15, 1.29, 'rail');
  item('lad' + f, 'up', '沿木梯爬上去', f, x, z - 0.15 * s, 1.35);
  item('drop' + f, 'down', '沿木梯下去', f + 1, x, z - 0.48 * s, 0.56);
}
// Hallways
prop(0, 'bureau', 0.858, 1.53, -R, 0.81);
prop(0, 'clock', -0.855, -1.7, R + 0.13, 0.98);
prop(0, 'night', 0.94, -4.81, -R);
prop(0, 'bags', -0.92, 4.97, R, 0.77);
prop(1, 'shelf', -0.98, -0.8, R, 0.83);
prop(1, 'night', 0.96, -4.85, -R);
prop(1, 'wheel', 0.62, 1.42, -1.8, 0.79);
prop(2, 'arm', -0.78, -1.64, 2.05, 0.78);
prop(2, 'table', 0.89, 1.72, -R, 1.1);
prop(2, 'clock', 0, -5.88, 0);
for (let f = 0; f < 3; f++) {
  for (let z of [-5.7, -0.12, 5.6])
    lights.push({
      f,
      x: 0,
      z,
      y: 2.48,
      p: z < 0 && z !== -0.12 ? 7 : 3.8,
      c: z < -1 ? 0x80cacf : 0xffb269,
      type: 'pendant',
    });
}
// carpet, paintings, light sources
function rug(f, x, z, w, d, a = 0) {
  rugs.push({ f, x, z, w, d, a });
}
function art(f, x, z, a, index, s = 1, y = 1.82, roll = 0) {
  portraits.push({ f, x, z, a, index, s, y, roll });
}
function bulb(f, x, z, p, c = 0xffbb7e, y = 2.48, type = 'pendant') {
  lights.push({ f, x, z, p, c, y, type });
}
for (let f = 0; f < 3; f++) {
  art(f, 1.23, 1.42, -R, [1, 5, 3][f], 1.24, 1.92, -0.05);
  art(f, -1.23, 1.69, R, [6, 0, 1][f], 0.83, 1.85, 0.13);
  art(f, -1.23, -4.69, R, 3 + f, 0.82, 1.77, 0.07);
  art(f, 1.23, -1.41, -R, 8 - f, 0.9, 1.71, -0.08);
  art(f, 0, -6.22, 0, 2 + f, 1.26, 1.84);
  if (f) art(f, 0, 6.22, pi, 9 - f, 1.25);
}
bulb(0, 0.715, 1.25, 4.5, 0xffab53, 1.215, 'lamp');
bulb(0, 0.894, -4.86, 2, 0xa2e0ff, 0.95, 'candle');
// Living room
prop(0, 'sofa', -5.4, 3.91, R, 0.92);
prop(0, 'desk', -3.94, 0.62, 0);
prop(0, 'arm', -1.945, 1.94, -0.78, 0.72);
prop(0, 'shelf', -5.62, 1.1, R);
prop(0, 'night', -5.38, 5.63, pi - 0.15, 1.09);
prop(0, 'plant', -5.37, 5.63, 0.9, 0.68, 0.68, false);
prop(0, 'daybed', -3.56, 5.72, pi, 0.95);
prop(0, 'bags', -1.73, 4.94, -R, 0.9);
rug(0, -3.6, 3.07, 2.26, 3.44, 0.05);
art(0, -3.94, 0.1, 0, 6, 1.32);
art(0, -5.96, 3.69, R, 1, 1.32);
bulb(0, -4.49, 0.65, 5.8, 0xffb160, 1.144, 'lamp');
bulb(0, -3.38, 3.44, 8.4);
bulb(0, -2, 5.48, 4, 0x89b0bc, 1.48, 'floor');
item('letter', 'note', '阅读遗书', 0, -3.99, 0.82, 0.84);
// The right side of the 1.56 m desk fits four 10 cm wide flashlight bodies.
// Their lenses point towards the player and the letter stays unobstructed.
export const deskTorches = [];
for (const [id, x, z, a] of [
  ['torch', -3.41, 0.77, -0.04],
  ['torch1', -3.576, 0.752, 0.06],
  ['torch2', -3.245, 0.748, 0.07],
  ['torch3', -3.745, 0.773, -0.08],
]) {
  item(id, 'torch', '拿起手电筒', 0, x, z, 0.885, a);
  deskTorches.push(items.at(-1));
}
export function torchAvailable(it, state) {
  return state.torches.includes(it.id) && !state.taken.includes(it.id);
}
// Dining room and kitchen
prop(0, 'cabinet', -5.58, -3.94, R);
prop(0, 'desk', -3.8, -2.72, 0.04, 1.05);
prop(0, 'chair', -4.15, -3.51, 0.32);
prop(0, 'chair', -3.45, -2.05, 3.44);
prop(0, 'table', -4.14, -5.91, 0, 1.31);
prop(0, 'night', -1.88, -1.93, -R, 1.05);
rug(0, -3.6, -2.84, 2.31, 3.6, R);
art(0, -4.14, -6.21, 0, 3, 1.14);
bulb(0, -3.66, -2.96, 6.5, 0x9cd5da);
bulb(0, -4.49, -5.96, 2.3, 0xffb05c, 1.023, 'candle');
item('fuse', 'fuse', '取下陶瓷保险丝', 0, -3.88, -5.84, 0.77);
item('cell0', 'cell', '拾取电池', 0, -3.48, -2.58, 0.91);
prop(0, 'sink', 0 + 4.78, -5.85);
prop(0, 'cabinet', 5.61, -3.94, -R);
prop(0, 'crate', 5.36, -1.19);
prop(0, 'crate', 5.21, -1.28, 0.14, 0.91, 0.33, false);
prop(0, 'shelf', 1.76, -1.2, -R);
prop(0, 'desk', 3.21, -4.19, -0.2, 0.86);
prop(0, 'chair', 4.63, -4.51, -0.95);
bulb(0, 3.57, -2.88, 4.3, 0xffbd8d);
item('wind0', 'wind', '拾取发条响器', 0, 3.52, -4.03, 0.75);
prop(0, 'table', 1.77, 1.47, R, 1.19);
prop(0, 'ladder', 2.49, 5.5, 0.42, 0.8);
prop(0, 'crate', 1.97, 5.57, 0.2);
bulb(0, 2.76, 2.87, 4.5, 0x8cafba);
art(0, 1.43, 1.65, R, 2, 0.94);
art(0, 5.95, 2.84, -R, 7, 0.96, 2.45);
// Flight landing and breaker
prop(1, 'shelf', 1.76, 1.37, R);
prop(1, 'desk', 2.096, 0.54, 0, 0.78);
prop(1, 'crate', 1.88, 5.13, 0.31);
bulb(1, 2.8, 2.81, 5);
item('cell1', 'cell', '拾取电池', 1, 2.37, 0.69, 0.71);
prop(1, 'stand', 5.41, -1.38, -R);
prop(1, 'crate', 5.29, -2.1, 0.3);
prop(1, 'ladder', 1.93, -1.48, 0.7, 0.94);
prop(1, 'shelf', 1.75, -5.23, R);
prop(1, 'bags', 5.53, -4.92, -R);
bulb(1, 3.89, -4.68, 4, 0xa1d9cf);
art(1, 5.96, -1.6, -R, 6, 0.98);
item('box', 'box', '检查配电箱', 1, 3.78, -6.01, 1.43);
// Library
prop(1, 'shelf', -5.65, 4.94, R);
prop(1, 'shelf', -5.67, 3.41, R);
prop(1, 'arm', -5.01, 1.4, 0.84);
prop(1, 'desk', -3.67, 5.73, pi);
prop(1, 'chair', -4.08, 4.91, 0.29);
prop(1, 'cabinet', -1.83, 1.45, -R, 0.86);
art(1, -4.24, 0.12, 0, 4, 1.17);
bulb(1, -3.09, 5.64, 3.4, 0xffaa69, 1.144, 'lamp');
bulb(1, -3.78, 2.15, 3.7);
rug(1, -3.7, 2.86, 2.31, 3.53, -0.11);
item('wind1', 'wind', '拾取发条响器', 1, -3.82, 5.58, 0.86);
prop(1, 'bed', -1.99, -1.37, pi, 0.93);
prop(1, 'night', -3.83, -3.71, R);
prop(1, 'plant', -3.81, -3.71, 0, 0.57, 0.62, false);
art(1, -1.45, -1.39, -R, 0, 0.72);
bulb(1, -3.58, -2.73, 4.8, 0x88b8c6);
art(1, -5.96, -2.82, R, 9, 1.1, 2.44);
// Top floor
prop(2, 'crate', -1.98, -1.02);
prop(2, 'bags', -2, -4.98, R, 0.75);
prop(2, 'wheel', -3.61, -3.88, 0.49);
bulb(2, -3.88, -2.9, 3.6);
prop(2, 'piano', -5.49, 3.32, R);
prop(2, 'daybed', -4.18, 5.74, pi);
prop(2, 'chair', -4.69, 3.12, 1.99);
prop(2, 'night', -1.96, 1.5);
prop(2, 'plant', -1.96, 1.48, 0, 0.64, 0.62, false);
art(2, -5.96, 3.42, R, 4, 1.11);
art(2, -2.58, 6.21, pi, 7, 0.92);
bulb(2, -3.02, 2.06, 4, 0x94acb7);
bulb(2, -4.23, 4.9, 2.5, 0xf2aa70, 1.53, 'floor');
rug(2, -3.76, 3.46, 2.41, 3.64, 0.13);
prop(2, 'bureau', 5.43, -3.6, -R);
prop(2, 'tv', 5.42, -3.52, -R, 0.97, 1.09, false);
prop(2, 'cabinet', 3.45, -5.82);
prop(2, 'arm', 2.28, -1.36, 2.33);
prop(2, 'crate', 4.93, -0.68, -0.14);
prop(2, 'ladder', 5.32, -1.25, 1);
art(2, 1.42, -4.75, R, 8, 0.78);
bulb(2, 3.56, -2.52, 5.7);
item('cell2', 'cell', '拾取电池', 2, 5.34, -3.03, 1.18);
prop(2, 'clock', 5.64, 1.08, -R);
prop(2, 'clock', 5.64, 2.03, -R, 0.95);
prop(2, 'table', 5.59, 3.51, -R, 1.4);
prop(2, 'shelf', 1.7, 1.24, R);
prop(2, 'stand', 5.18, 5.63, pi);
bulb(2, 3.93, 3.09, 5.84, 0xc59872);
bulb(2, 5.45, 3.71, 2.4, 0xff8a43, 1.074, 'lamp');
rug(2, 3.74, 2.72, 2, 3.57);
item('safe', 'safe', '检查钟房保险柜', 2, 5.18, 5.28, 1.29, pi);
art(2, 3.56, 0.1, 0, 5, 1.08);
item('exit', 'exit', '检查正门', 0, 0, 6.08, 1.29, pi);
for (let [i, f, x, z, a, index, name] of [
  [0, 0, 2.14, -6.2, 0, 10, '父亲'],
  [1, 1, -3.64, 6.18, pi, 0, '守夜人'],
  [2, 2, -5.95, 1.44, R, 1, '祖父'],
]) {
  art(f, x, z, a, index, 1.13);
  item(
    'mark' + i,
    'mark',
    '查看「' + name + '」的刻痕',
    f,
    x + Math.sin(a) * 0.08,
    z + Math.cos(a) * 0.08,
    1.34,
    a,
    { i, title: name },
  );
}
// Clear floor patches, outside the living room and off all stair/ladder
// openings. Only the IDs drawn by the server at departure exist in a run.
export const packSites = [];
for (const [f, x, z, a] of [
  [0, -5.37, -5.59, -2.0],
  [0, 4.31, -1.13, -0.25],
  [0, 3.67, 3.9, 1.34],
  [0, 0.85, -0.36, 1.6],
  [1, -3.32, -1.81, 0.14],
  [1, 3.38, -4.55, 3.38],
  [1, -4.68, 2.43, -1.26],
  [1, 3.76, 0.6, 2.8],
  [1, -0.82, 5.57, -0.82],
  [2, -4.92, -5.53, 3.04],
  [2, 3.37, -1.17, 0.15],
  [2, -4.11, 4.55, -0.73],
  [2, 4.85, 1.25, 2.16],
  [2, -0.78, 4.8, -1.2],
]) {
  item('pack' + packSites.length, 'pack', '装备帆布背包 · +4 格', f, x, z, 0.27, a);
  packSites.push(items.at(-1));
}
export function canPack(p, it, s) {
  return (
    s.packs.includes(it.id) &&
    !s.taken.includes(it.id) &&
    zoneOf(p) === zoneOf(it) &&
    Math.hypot(p.x - it.x, p.z - it.z) < 1.65 &&
    line(p, it, s)
  );
}
// Switch plates sit clear of swinging leaves, pictures and wardrobes. Both
// ends of a corridor share a circuit, independent of the safe's breaker.
export const switches = [],
  containers = [];
function plate(f, x, z, a) {
  item('plate' + switches.length, 'switch', '墙壁开关', f, x, z, 1.34, a, { zone: zoneOf({ x, z, f }) });
  switches.push(items.at(-1));
}
const plateZ = [-4.36, 4.23, -2.34, 4.35, -4.35, 2.45, -2.34, 4.38, -4.27, 2.35, -2.34, 4.38];
for (const d of doors) plate(d.f, d.sign * 1.406, plateZ[d.i], d.sign * R);
for (let f = 0; f < 3; f++) for (let z of [-2.35, 2.34]) plate(f, 1.231, z, -R);

// Local handle anchors. Keep a single stash per piece of furniture, even if
// it has multiple drawers. The taller slatted hiding places stay separate.
const handles = {
  desk: ['书桌抽屉', 0.66, 0.38],
  stand: ['抽屉', 0.66, 0.38],
  night: ['床头柜', 0.51, 0.255],
  cabinet: ['木柜', 0.69, 0.393],
  bureau: ['斗柜', 0.78, 0.5],
  sink: ['水槽下柜', 0.63, 0.35],
};
for (const prop of decor) {
  if (!handles[prop.type]) continue;
  const { f, x, z, a, s, y } = prop,
    [name, height, depth] = handles[prop.type];
  const i = containers.length;
  const nx = Math.sin(a),
    nz = Math.cos(a);
  item(
    'stash' + i,
    'search',
    '搜索' + name,
    f,
    x + nx * depth * s,
    z + nz * depth * s,
    y + height * s,
    a,
    { i, nx, nz, furniture: prop.type },
  );
  prop.stash = i;
  containers.push(items.at(-1));
}
export function inReach(p, it, state) {
  if (zoneOf(p) !== zoneOf(it) || !line(p, it, state)) return false;
  const x = p.x - it.x,
    z = p.z - it.z;
  if (it.type === 'switch') return Math.hypot(x, z) < 1.68;
  return x * it.nx + z * it.nz > 0.03 && Math.hypot(x, z) < 1.53;
}
// The interactive point is just outside the doors. Stand at the threshold in
// simulation; only the camera moves inside, so the exit always stays walkable.
export const wardrobes = [];
for (const [f, cx, cz, a] of [
  [0, -5.55, -1.4, R],
  [0, 3.43, 5.79, pi],
  [1, -1.85, 4.69, -R],
  [1, 5.54, -3.44, -R],
  [2, -1.85, -1.98, -R],
  [2, -1.85, 4.86, -R],
]) {
  const nx = Math.sin(a),
    nz = Math.cos(a),
    side = Math.abs(nx) > 0.5;
  block(f, cx, cz, side ? 0.8 : 1.18, side ? 1.18 : 0.8, 'wardrobe');
  item('hide' + wardrobes.length, 'wardrobe', '躲进衣柜', f, cx + nx * 0.42, cz + nz * 0.42, 1.31, a, {
    cx,
    cz,
    nx,
    nz,
    exitX: cx + nx * 0.91,
    exitZ: cz + nz * 0.91,
  });
  wardrobes.push(items.at(-1));
}
export function atDoors(p, it) {
  const x = p.x - it.x,
    z = p.z - it.z;
  return (
    p.f === it.f &&
    x * it.nx + z * it.nz > 0.06 &&
    Math.hypot(x, z) < 1.48 &&
    Math.abs(x * it.nz - z * it.nx) < 0.89
  );
}
export const marks = items.filter((i) => i.type === 'mark');
export function inside(b, x, z, r = 0.215) {
  return Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r;
}
export function blocked(f, x, z, state, crouch = false, feet = 0, ai = false) {
  if (Math.abs(x) > 5.78 || Math.abs(z) > 6.03) return true;
  if (
    solids[f].some(
      (b) => !((b.kind === 'low' && feet > 0.36) || (b.kind === 'crawl' && crouch)) && inside(b, x, z),
    )
  )
    return true;
  if (
    stairs.some(
      (s) =>
        Math.abs(s.x - x) < 0.79 &&
        s.sign * z > 0.83 &&
        s.sign * z < 4.96 &&
        ai &&
        (f === s.f || f === s.f + 1),
    )
  )
    return true;
  return doors.some(
    (d) =>
      d.f === f &&
      ((state.collapse && d.i === 7) || (!ai && !state.open[d.i])) &&
      Math.abs(d.x - x) < 0.29 &&
      Math.abs(d.z - z) < 0.82,
  );
}
export function onStair(p) {
  return stairs.find(
    (s) =>
      (p.f === s.f || p.f === s.f + 1) &&
      Math.abs(p.x - s.x) < 0.76 &&
      s.sign * p.z > 0.83 &&
      s.sign * p.z < 4.96,
  );
}
export function altitude(p) {
  let s = onStair(p);
  return s ? H * (s.f + (s.sign * p.z - 0.83) / 4.13) : p.f * H;
}
export function line(a, b, state, vision = true) {
  if (a.f !== b.f) return false;
  let n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 0.12);
  for (let i = 1; i < n; i++) {
    let x = a.x + ((b.x - a.x) * i) / n,
      z = a.z + ((b.z - a.z) * i) / n;
    if (
      solids[a.f].some(
        (s) =>
          (s.kind === 'wardrobe' ||
            s.kind === 'fixed' ||
            s.kind === 'wall' ||
            (vision && s.kind === 'crawl')) &&
          inside(s, x, z, 0),
      ) ||
      doors.some(
        (d) =>
          d.f === a.f &&
          (!state.open[d.i] || (state.collapse && d.i === 7)) &&
          Math.abs(x - d.x) < 0.075 &&
          Math.abs(z - d.z) < 0.63,
      )
    )
      return false;
  }
  return true;
}
