import { gear, newSlots, consume, store, BONUS_SLOTS, BATTERY_SECONDS } from './gear.js';
import {
  atDoors,
  packSites,
  deskTorches,
  torchAvailable,
  canPack,
  zoneOf,
  containers,
  inReach,
  H,
  spawn,
  doors,
  marks,
  items,
  stairs,
  blocked,
  altitude,
  onStair,
  line,
  room,
  solids,
  inside,
} from './plan.js';
export const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z, altitude(p) - altitude(q));
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export const RUN_SPEED = 4.35,
  CHASE_SPEED = RUN_SPEED * 1.2,
  MAX_HP = 3,
  MAX_SAN = 100,
  SAN_DAMAGE_SECONDS = 10,
  STUN_SECONDS = 5,
  STUN_RADIUS = 3;
// Draw once, without replacement, and never put the unopened loot table in
// the public snapshot. The first desk teaches the search mechanic.
function stock(random) {
  const loot = containers.map(() => null);
  const intro = containers.find((it) => zoneOf(it) === zoneOf(spawn) && it.furniture === 'desk');
  loot[intro.i] = 'calm';
  const floors = [
    ['cell', 'heal', 'stun', 'wind'],
    ['cell', 'calm', 'heal'],
    ['calm', 'stun'],
  ];
  floors.forEach((goods, f) => {
    const choices = containers.filter((it) => it.f === f && it !== intro);
    for (const supply of goods) {
      const [it] = choices.splice(Math.floor(random() * choices.length), 1);
      loot[it.i] = supply;
    }
  });
  return loot;
}
// Shared by the server and HUD. A nearby teammate's light can steady you,
// but cannot reach through a closed door or into a wardrobe.
export function lighting(p, s, players) {
  if (p.hidden) return 'dark';
  if (s.lit[zoneOf(p)]) return 'lit';
  if (p.light && p.charge > 0) return 'torch';
  for (const g of Object.values(players)) {
    if (
      g.id !== p.id &&
      !g.dead &&
      !g.hidden &&
      g.light &&
      g.charge > 0 &&
      zoneOf(g) === zoneOf(p) &&
      dist(g, p) <= 1.9 &&
      line(g, p, s)
    )
      return 'shared';
  }
  return 'dark';
}
// Unlike close-range hearing, witnessing an entry always needs frontal sight.
function sees(m, p, state, d = dist(m, p)) {
  if (m.mode === 'stunned') return false;
  const facing = ((p.x - m.x) * Math.sin(m.yaw) + (p.z - m.z) * Math.cos(m.yaw)) / Math.max(0.02, d);
  return facing > 0.43 && d < (p.crouch ? 1.62 : 3.24) + (p.light ? 1.86 : 0) && line(m, p, state);
}
export function newPlayer(id, name) {
  return {
    ...spawn,
    id,
    name,
    crouch: false,
    light: false,
    get torch() {
      return this.slots.includes('torch');
    },
    slots: newSlots(),
    selected: 0,
    backpack: false,
    charge: 100,
    dead: false,
    hp: MAX_HP,
    san: MAX_SAN,
    sanFraction: 0,
    darkTime: 0,
    hidden: '',
    exposed: false,
    dragAt: null,
    hurtAt: -10,
    foot: 0,
    vy: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    meter: 0,
    pitch: -0.1,
  };
}
export function move(p, input, dt, state, jump = input.jump) {
  if (p.dead || p.hidden || p.dragAt != null) return;
  const { fw = 0, rt = 0, run, crouch } = input,
    prior = p.foot;
  p.crouch = !!crouch || (p.crouch && blocked(p.f, p.x, p.z, state, false, p.foot));
  const top = p.crouch ? 1.05 : run ? RUN_SPEED : 2.36;
  let c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    mag = top / Math.max(1, Math.hypot(fw, rt)),
    l = 1 - Math.exp(-dt * (fw || rt ? 13 : 18));
  p.vx += ((rt * c - fw * s) * mag - p.vx) * l;
  p.vz += ((-fw * c - rt * s) * mag - p.vz) * l;
  const ground = solids[p.f].some((b) => b.kind === 'low' && inside(b, p.x, p.z)) ? 0.37 : 0;
  if (jump && p.foot <= ground && !p.crouch) p.vy = 4.5;
  p.vy -= 12 * dt;
  p.foot = Math.max(ground, p.foot + p.vy * dt);
  if (p.foot <= ground) p.vy = 0;
  let ox = p.x,
    oz = p.z;
  for (let k of ['x', 'z']) {
    const before = p[k],
      y = altitude(p);
    p[k] += p['v' + k] * dt;
    const st = onStair(p);
    if (blocked(p.f, p.x, p.z, state, p.crouch, p.foot) || Math.abs(altitude(p) - y) > 0.25) {
      p[k] = before;
      p['v' + k] = 0;
    } else if (st) p.f = Math.round(altitude(p) / H);
  }
  p.speed = Math.hypot(p.x - ox, p.z - oz) / dt;
  return prior > ground && p.foot === ground;
}
// Connected cells on each floor. The monster can open regular doors but cannot crawl.
const grids = new Map();
function graph(collapse) {
  if (grids.has(collapse)) return grids.get(collapse);
  const cells = new Map(),
    key = (f, x, z) => f * 10000 + x * 100 + z;
  for (let f = 0; f < 3; f++)
    for (let x = -23; x <= 23; x++)
      for (let z = -24; z <= 24; z++) {
        const p = { f, x: x * 0.25, z: z * 0.25, links: [] };
        if (!blocked(f, p.x, p.z, { collapse }, false, 0, true)) cells.set(key(f, x, z), p);
      }
  for (const [k, p] of cells)
    for (let d of [1, -1, 100, -100, 101, -101, 99, -99]) {
      const t = cells.get(k + d);
      if (
        t &&
        (![101, 99].includes(Math.abs(d)) ||
          (cells.has(key(p.f, p.x * 4, t.z * 4)) && cells.has(key(p.f, t.x * 4, p.z * 4))))
      )
        p.links.push(t);
    }
  function near(p) {
    let best = Infinity,
      b;
    for (let q of cells.values())
      if (q.f === p.f) {
        let d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
        if (d < best) {
          best = d;
          b = q;
          if (d < 0.0001) break;
        }
      }
    return b;
  }
  for (const s of stairs) {
    let a = near({ f: s.f, x: s.x, z: 0.52 * s.sign }),
      b = near({ f: s.f + 1, x: s.x, z: 5.27 * s.sign });
    a.links.push(b);
    b.links.push(a);
  }
  const g = { near, cells };
  grids.set(collapse, g);
  return g;
}
export function route(a, b, collapse = false) {
  let g = graph(collapse),
    src = g.near(a),
    target = g.near(b),
    queue = [src],
    prev = new Map([[src, null]]);
  for (let i = 0; i < queue.length; i++) {
    let q = queue[i];
    if (q === target) {
      let path = [];
      while (q !== src) {
        path.unshift(q);
        q = prev.get(q);
      }
      return path;
    }
    for (const t of q.links)
      if (!prev.has(t)) {
        prev.set(t, q);
        queue.push(t);
      }
  }
  return null;
}
const patrol = [
  [1, 0, -3],
  [1, -3, 3],
  [0, 0, 4],
  [0, -3, -4],
  [0, 2, 2],
  [1, 0, 0],
  [2, 3, 3],
  [2, -3, 3],
  [2, 0, -4],
].map(([f, x, z]) => ({ f, x, z }));
export class House {
  constructor(random = Math.random) {
    this.state = {
      open: doors.map((d) => [1, 2, 3, 4, 6, 7, 9, 10, 11].includes(d.i)),
      taken: [],
      packs: [],
      torches: [],
      lit: Array.from({ length: 15 }, (_, i) => i === zoneOf(spawn)),
      searched: containers.map(() => null),
      fuse: false,
      power: false,
      collapse: false,
      marks: ['', '', ''],
      key: false,
      won: false,
      lost: false,
      time: 0,
      monster: null,
      decoy: null,
    };
    this.players = {};
    this.code = Array.from({ length: 3 }, () => 1 + Math.floor(random() * 9)).join('');
    this.loot = stock(random);
    this.random = random;
    this.events = [];
    this.clock = 0;
    this.patrol = 0;
    this.path = [];
    this.until = 0;
    this.nextPath = 0;
    this.seen = 0;
    this.noise = 0;
    this.ring = 0;
  }
  // Freeze the draw at launch. Reconnects and departures never reroll it.
  start() {
    if (this.state.packs.length) return;
    const available = packSites.slice();
    for (const player of Object.values(this.players)) {
      if (player.offline) continue;
      const [site] = available.splice(Math.floor(this.random() * available.length), 1);
      this.state.packs.push(site.id);
    }
    this.state.torches = deskTorches.slice(0, this.state.packs.length).map((it) => it.id);
  }
  select(id, index) {
    const p = this.players[id];
    if (!p || p.dead || p.hidden || p.dragAt != null || this.state.lost || this.state.won) return;
    if (Number.isInteger(index) && index >= 0 && index < p.slots.length) p.selected = index;
  }
  add(id, name) {
    const guest = newPlayer(id, name);
    const point = [
      [-3.7, 4.92],
      [-4.42, 4.47],
      [-2.88, 4.53],
      [-3.57, 3.72],
    ].find(
      ([x, z]) =>
        !Object.values(this.players).some(
          (p) => p.f === 0 && !p.dead && Math.hypot(x - p.x, z - p.z) < 0.6,
        ),
    );
    if (point) [guest.x, guest.z] = point;
    return (this.players[id] = guest);
  }
  emit(kind, text = '', to = '', pos) {
    this.events.push({
      kind,
      text,
      to,
      pos: pos ? { x: pos.x, z: pos.z, f: pos.f, id: pos.id, quiet: !!pos.crouch } : null,
    });
  }
  sound(p, r) {
    const m = this.state.monster;
    if (
      !m ||
      m.mode === 'stunned' ||
      m.mode === 'extract' ||
      (m.mode === 'pursue' && this.seen > this.clock)
    )
      return;
    const d = dist(m, p) + (p.f === m.f ? (line(m, p, this.state) ? 0 : 1.3) : 2.8);
    if (d <= r && (this.clock > this.noise || d < 3 || r > 10)) {
      this.noise = this.clock + 0.44;
      this.target = { x: p.x, z: p.z, f: p.f };
      this.until = this.clock + 7;
      this.nextPath = 0;
      m.mode = 'alert';
    }
  }
  footfall(p, land = false) {
    p.meter = land ? 0.91 : p.crouch ? 0.07 : p.speed > 2.75 ? 1 : 0.51;
    this.sound(p, land ? 10.2 : p.crouch ? 0.82 : p.speed > 2.75 ? 14 : 5.4);
    this.emit(land ? 'land' : 'step', '', '', p);
  }
  action(id, verb, arg) {
    let p = this.players[id],
      s = this.state;
    if (!p || p.dead || s.lost || s.won) return;
    const tell = (t) => this.emit('notice', t, id),
      pick = (t) => this.emit('pick', t, id);
    if (p.dragAt != null) return;
    if (p.hidden) {
      if (verb !== 'use' || arg?.id !== p.hidden || p.exposed) return;
      p.hidden = '';
      this.emit('wardrobe', '', '', p);
      return;
    }
    const full = () => tell('物品栏已满　·　使用物品或连按两次 G 丢弃消耗品');
    if (verb === 'slot' || verb === 'discard') {
      const kind = p.slots[p.selected];
      if (!kind || arg?.index !== p.selected || arg?.kind !== kind) return;
      if (verb === 'discard') {
        if (kind === 'torch') return tell('不能丢弃手电筒');
        consume(p, kind);
        return tell('已丢弃' + gear[kind].name);
      }
      verb = gear[kind].verb;
    }
    if (verb === 'calm' || verb === 'heal') {
      const calm = verb === 'calm',
        key = calm ? 'san' : 'hp',
        max = calm ? MAX_SAN : MAX_HP;
      if (!p.slots.includes(verb))
        return tell(calm ? '没有镇静剂　·　试试搜索抽屉' : '没有急救药　·　试试搜索柜子');
      if (p[key] >= max) return tell(calm ? '理智已满' : '生命已满');
      const gain = Math.min(max - p[key], calm ? 40 : 1);
      consume(p, verb);
      p[key] += gain;
      if (calm) {
        p.darkTime = 0;
        p.sanFraction = 0;
      }
      this.emit('medicine', calm ? `服用镇静剂　·　SAN +${gain}` : '使用急救药　·　生命 +1', id);
      return;
    }
    if (verb === 'stun') {
      if (!p.slots.includes('stun')) return tell('没有震荡器　·　试试搜索柜子');
      const m = s.monster;
      if (
        !m ||
        dist(p, m) > STUN_RADIUS ||
        !(line(p, m, s) || (onStair(p) && onStair(p) === onStair(m)))
      )
        return tell('范围内没有目标　·　需在 3 米内且无遮挡');
      if (m.mode === 'stunned') return tell('它仍在眩晕中');
      consume(p, 'stun');
      m.mode = 'stunned';
      m.stunUntil = this.clock + STUN_SECONDS;
      this.seen = this.until = this.nextPath = 0;
      this.target = null;
      this.emit('stun', '震荡器生效　·　它会眩晕 5 秒', '', m);
      return;
    }
    if (verb === 'flash') {
      if (!p.torch) return tell('手电筒还在起居室的书桌上');
      if (p.charge <= 0) return tell('电量耗尽，按 R 换电池');
      p.light = !p.light;
      this.emit('click', '', id);
      this.sound(p, 1.7);
      return;
    }
    if (verb === 'battery') {
      if (!p.torch || !p.slots.includes('cell') || p.charge >= 99)
        return tell(!p.torch ? '还没有手电筒' : !p.slots.includes('cell') ? '没有备用电池' : '电量充足');
      consume(p, 'cell');
      p.charge = 100;
      p.light = true;
      pick('换上了新电池');
      return;
    }
    if (verb === 'wind') {
      if (!consume(p, 'wind')) return tell('没有发条响器');
      s.decoy = { x: p.x, z: p.z, f: p.f, start: this.clock + 2, end: this.clock + 10 };
      pick('两秒后会响，快离开这里');
      return;
    }
    if (verb !== 'use') return;
    let it = items.find((i) => i.id === arg?.id);
    if (!it || dist(p, it) > 2.28 || p.f !== it.f || s.taken.includes(it.id)) return;
    if (!['door', 'up', 'down'].includes(it.type) && !line(p, it, s, false)) return;
    const take = () => {
      s.taken.push(it.id);
      this.sound(p, 2);
    };
    switch (it.type) {
      case 'pack': {
        if (!canPack(p, it, s)) return;
        if (p.backpack) return tell('已经装备背包，留给队友吧');
        take();
        p.backpack = true;
        p.slots.push(...Array(BONUS_SLOTS).fill(null));
        pick('已装备帆布背包　·　容量扩至 10 格');
        break;
      }
      case 'switch': {
        if (!inReach(p, it, s)) return;
        s.lit[it.zone] = !s.lit[it.zone];
        this.emit('switch', '', '', it);
        this.sound(p, 2.6);
        break;
      }
      case 'search': {
        if (!inReach(p, it, s)) return;
        if (s.searched[it.i] != null) return tell('已经搜过了');
        const supply = this.loot[it.i];
        // Don't consume the shared search or its contents when no space is left.
        const slot = supply && store(p, supply);
        if (supply && !slot) return full();
        s.searched[it.i] = this.clock;
        this.emit('drawer', '', '', it);
        this.sound(p, 4.3);
        if (!supply) return tell('里面是空的');
        pick(`找到${gear[supply].name}　·　第 ${slot} 格`);
        break;
      }
      case 'wardrobe': {
        if (!atDoors(p, it) || p.foot > 0 || !line(p, it, s)) return;
        if (Object.values(this.players).some((o) => o.hidden === it.id)) return tell('里面已经有人了');
        const exposed = !!s.monster && sees(s.monster, p, s);
        Object.assign(p, {
          hidden: it.id,
          exposed,
          x: it.exitX,
          z: it.exitZ,
          yaw: it.a + Math.PI,
          pitch: 0,
          light: false,
          crouch: false,
          speed: 0,
          vx: 0,
          vz: 0,
          vy: 0,
          meter: 0,
          stride: 0,
        });
        this.emit('wardrobe', '', '', p);
        if (exposed) this.emit('spotted', '它看见你进来了！', id);
        else if (this.target?.id === id) {
          this.seen = 0;
          this.until = this.clock + 2.5;
        }
        return;
      }
      case 'door': {
        if (s.collapse && it.i === 7) return tell('横梁塌了，绕行北面的配电间');
        if (
          s.open[it.i] &&
          Object.values(this.players).some(
            (a) => !a.dead && a.f === it.f && Math.abs(a.x - it.x) < 0.32 && Math.abs(a.z - it.z) < 0.84,
          )
        )
          return tell('门口有人');
        s.open[it.i] = !s.open[it.i];
        this.emit('door', '', '', it);
        this.sound(p, 6);
        break;
      }
      case 'up':
      case 'down': {
        p.f += it.type === 'up' ? 1 : -1;
        p.x = it.x;
        p.z = Math.sign(it.z) * 4.39;
        p.vx = p.vz = p.vy = p.foot = 0;
        p.yaw = p.z > 0 ? 0 : Math.PI;
        p.pitch = -0.13;
        this.emit('climb', '抵达 ' + (p.f + 1) + 'F · ' + room(p), id, p);
        this.sound(p, 5);
        break;
      }
      case 'torch': {
        if (p.torch || !torchAvailable(it, s) || zoneOf(p) !== zoneOf(it)) return;
        const slot = store(p, 'torch');
        if (!slot) return full();
        take();
        p.light = true;
        p.selected = slot - 1;
        pick('已装备手电筒　F 开关　R 换电池');
        break;
      }
      case 'note':
        this.emit('note', '', id);
        break;
      case 'cell':
        if (!store(p, 'cell')) return full();
        take();
        pick('备用电池 +1');
        break;
      case 'wind':
        if (!store(p, 'wind')) return full();
        take();
        pick('发条响器 +1　Q 放置');
        break;
      case 'fuse':
        take();
        s.fuse = true;
        this.emit('pick', '拿到了保险丝，去二楼配电间');
        break;
      case 'box': {
        if (s.power) return tell('电源已经恢复');
        if (!s.fuse) return tell('缺一枚保险丝。去一楼餐厅找找');
        if (!arg.confirm) {
          this.emit('confirm', '', id);
          return;
        }
        s.power = true;
        s.fuse = false;
        this.wake = this.clock + 8;
        this.emit('breaker', '电闸合上了。楼下传来拖拽声……');
        break;
      }
      case 'mark':
        s.marks[it.i] = this.code[it.i];
        this.emit('rune', `${it.title} · 相框背面刻着「${s.marks[it.i]}」`);
        break;
      case 'safe': {
        if (s.key) return tell('保险柜已经空了');
        if (!s.power) return tell('电子锁断电。检查二楼配电间');
        if (!arg.code) {
          this.emit('dial', '', id);
          return;
        }
        if (s.marks.includes('')) return tell('还没集齐三幅肖像的刻痕');
        if (arg.code !== this.code.split('').reverse().join('')) {
          this.sound(p, 15);
          this.emit('wrong', '顺序不对。警铃响了！');
          return;
        }
        s.key = true;
        this.emit('unlock', '拿到了正门钥匙，回一楼！');
        this.sound(p, 6);
        break;
      }
      case 'exit':
        if (!s.key) return tell('门锁着。正门钥匙在三楼钟房的保险柜里');
        s.won = true;
        this.emit('won', '门开了');
        break;
    }
  }
  // Integrate signed fractions of a second so walking back and forth across
  // a threshold or flicking the torch cannot reset a nearly completed tick.
  sanity(p, dt) {
    const light = lighting(p, this.state, this.players);
    if (light === 'torch' || light === 'shared') return;
    if (light === 'lit') {
      const elapsed = p.sanFraction + dt;
      const gain = Math.floor(Math.max(0, elapsed) + 1e-8);
      p.san = Math.min(MAX_SAN, p.san + gain);
      if (p.san > 0) p.darkTime = 0;
      p.sanFraction = p.san === MAX_SAN ? Math.min(0, elapsed) : elapsed - gain;
      return;
    }
    const elapsed = dt - p.sanFraction;
    const loss = Math.min(p.san, Math.floor(Math.max(0, elapsed) + 1e-8));
    p.san -= loss;
    p.sanFraction = loss - elapsed;
    if (p.san + loss > 20 && p.san <= 20 && p.san > 0)
      this.emit('notice', '理智过低　·　打开房灯或选中镇静剂使用', p.id);
    if (p.san > 0) return;
    if (loss) this.emit('notice', '理智耗尽　·　黑暗中每 10 秒失去一格生命', p.id);
    p.darkTime += Math.max(0, -p.sanFraction);
    p.sanFraction = Math.max(0, p.sanFraction);
    while (p.darkTime + 1e-8 >= SAN_DAMAGE_SECONDS) {
      p.darkTime = Math.max(0, p.darkTime - SAN_DAMAGE_SECONDS);
      if (--p.hp <= 0) return this.kill(p, 'dark');
      this.emit('hurt', `黑暗侵蚀　·　还剩 ${p.hp} 格生命`, p.id);
    }
  }
  kill(p, cause = 'monster') {
    Object.assign(p, {
      dead: true,
      cause,
      hp: 0,
      light: false,
      hidden: '',
      dragFrom: '',
      exposed: false,
      dragAt: null,
      speed: 0,
    });
    this.emit('death', '', p.id);
    if (!Object.values(this.players).some((o) => !o.dead)) this.state.lost = true;
    if (cause === 'dark' || !this.state.monster) return;
    this.until = this.seen = this.nextPath = 0;
    this.target = null;
    // Do not abandon the stair link halfway between navigation grids.
    if (!onStair(this.state.monster)) this.path = [];
    this.state.monster.mode = 'search';
  }
  tick(dt) {
    let s = this.state;
    if (s.won || s.lost) return;
    this.clock += dt;
    s.time = this.clock;
    let live = Object.values(this.players).filter((p) => !p.dead);
    if (!live.length) {
      if (Object.keys(this.players).length) s.lost = true;
      return;
    }
    // Count only the unlit part of a tick when a battery runs dry. Splitting
    // at the earliest expiry also keeps another player's shared light exact.
    const drain = 100 / BATTERY_SECONDS;
    const expiring = live
      .filter((p) => p.light && p.charge <= drain * dt + 1e-9)
      .sort((a, b) => a.charge - b.charge);
    let elapsed = 0;
    for (const p of expiring) {
      const end = Math.min(dt, p.charge / drain);
      if (end > elapsed) for (const other of live) if (!other.dead) this.sanity(other, end - elapsed);
      elapsed = end;
      p.light = false;
      p.charge = 0;
      this.emit('notice', '手电筒熄灭了　R 换电池', p.id);
    }
    for (const p of live) if (!p.dead && dt > elapsed) this.sanity(p, dt - elapsed);
    if (s.lost) return;
    live = live.filter((p) => !p.dead);
    for (let p of live) {
      if (p.light) {
        p.charge = Math.max(0, p.charge - dt * drain);
      }
      p.meter = Math.max(0, p.meter - dt * 1.36);
      if (p.speed > 0.36 && !p.foot) {
        p.stride = (p.stride || 0) + p.speed * dt;
        if (p.stride > (p.crouch ? 0.63 : p.speed > 2.7 ? 1.37 : 1.05)) {
          this.footfall(p);
          p.stride = 0;
        }
      }
    }
    if (s.decoy) {
      let a = s.decoy;
      if (this.clock > a.end) s.decoy = null;
      else if (this.clock > a.start && this.clock > (this.ring || 0)) {
        this.ring = this.clock + 0.9;
        this.sound(a, 18);
        this.emit('ring', '', '', a);
      }
    }
    if (!s.power) return;
    if (
      !s.collapse &&
      this.clock > this.wake - 4 &&
      !live.some((p) => p.f === 1 && Math.abs(p.x - 1.32) < 0.62 && Math.abs(p.z - 3.32) < 0.92)
    ) {
      s.collapse = true;
      this.emit('fall', '二楼南侧的楼梯间门被堵住了，走配电间或木梯');
    }
    if (!s.monster && this.clock >= this.wake) {
      s.monster = { f: 0, x: 0, z: -5.3, yaw: 0, mode: 'patrol' };
      this.emit('wake', '它在听。按住 C 蹲行，避开它的视线');
    }
    let m = s.monster;
    if (!m) return;
    if (m.mode === 'stunned') {
      if (this.clock + 1e-8 < m.stunUntil) return;
      // Resume a pending witnessed extraction or finish the current stair
      // crossing; the next route can only be computed on a floor grid.
      m.mode = 'search';
      dt = Math.max(0, this.clock - m.stunUntil);
      delete m.stunUntil;
      if (dt < 1e-8) return;
    }
    const victim = live.find((p) => p.dragAt != null) || live.find((p) => p.exposed);
    let nearest = Infinity,
      prey;
    if (victim) {
      // No sound or other player can interrupt a witnessed entry. The monster
      // must still reach the door, then physically pull the victim out.
      if (m.mode !== 'extract' || this.target?.id !== victim.id) this.nextPath = 0;
      m.mode = 'extract';
      this.target = { x: victim.x, z: victim.z, f: victim.f, id: victim.id };
      if (victim.dragAt != null) {
        if (this.clock - victim.dragAt >= 0.94) this.kill(victim);
        return;
      }
      if (dist(m, victim) < 0.58 && line(m, victim, s)) {
        m.yaw = Math.atan2(victim.x - m.x, victim.z - m.z);
        victim.dragAt = this.clock;
        victim.dragFrom = victim.hidden;
        victim.hidden = '';
        this.emit('drag', '', '', victim);
        return;
      }
    } else {
      if (m.mode === 'extract') this.until = 0;
      for (const p of live) {
        if (p.hidden) continue;
        const d = dist(m, p);
        if (
          d < nearest &&
          (sees(m, p, s, d) ||
            (d < 0.98 && line(m, p, s)) ||
            (onStair(m) && onStair(m) === onStair(p) && d < 3.1))
        ) {
          nearest = d;
          prey = p;
        }
      }
      if (prey) {
        if (m.mode !== 'pursue') this.emit('spotted', '它发现你了！', prey.id);
        if (m.mode !== 'pursue' || this.target?.id !== prey.id) this.nextPath = 0;
        m.mode = 'pursue';
        this.target = { x: prey.x, z: prey.z, f: prey.f, id: prey.id };
        this.seen = this.clock + 1.84;
        this.until = this.clock + 5;
        if (nearest < 0.72) {
          m.yaw = Math.atan2(prey.x - m.x, prey.z - m.z);
          if (this.clock - prey.hurtAt >= 1.3) {
            prey.hurtAt = this.clock;
            m.strike = this.clock;
            if (--prey.hp <= 0) this.kill(prey);
            else this.emit('hurt', `受伤了　·　还剩 ${prey.hp} 格生命`, prey.id);
          }
          return;
        }
      } else if (m.mode === 'pursue' && this.clock > this.seen) m.mode = 'search';
      if (this.clock > this.until || !this.target) {
        m.mode = 'patrol';
        this.target = patrol[this.patrol++ % patrol.length];
        this.until = this.clock + 22;
        this.nextPath = 0;
      }
    }
    const chasing = m.mode === 'pursue' || m.mode === 'extract';
    if (this.clock > this.nextPath && !onStair(m) && !this.path[0]?.crossing) {
      const path = route(m, this.target, s.collapse) || [];
      this.path = path.map((t, i) => ({
        x: t.x,
        z: t.z,
        f: t.f,
        crossing: t.f !== (path[i - 1] || m).f,
      }));
      this.nextPath = this.clock + (chasing ? 0.14 : 1.28);
    }
    if (!this.path.length) {
      if (m.mode === 'patrol') this.until = 0;
      else if (!prey && !victim) {
        m.mode = 'search';
        m.yaw += dt * 1.93;
      }
      return;
    }
    // Carry unused motion into the next grid segment even at low tick rates.
    let remaining = dt * (chasing ? CHASE_SPEED : m.mode === 'alert' ? 1.97 : 1.17);
    while (remaining > 0 && this.path.length) {
      const q = this.path[0],
        d = Math.hypot(q.x - m.x, q.z - m.z),
        v = Math.min(d, remaining);
      if (d > 0) {
        m.yaw = Math.atan2(q.x - m.x, q.z - m.z);
        m.x += Math.sin(m.yaw) * v;
        m.z += Math.cos(m.yaw) * v;
      }
      remaining -= v;
      if (onStair(m)) m.f = Math.round(altitude(m) / H);
      if (d <= v) {
        m.f = q.f;
        this.path.shift();
      }
    }
    for (let door of doors)
      if (!s.open[door.i] && dist(m, door) < 0.59) {
        s.open[door.i] = true;
        this.emit('door', '', '', door);
      }
  }
}
export function goal(s, p) {
  if (s.key) return '带钥匙回到一楼长廊南端的正门';
  if (!p.torch) return '在起居室书桌上取手电筒，阅读遗书';
  if (!s.fuse && !s.power) return '到一楼餐厅北墙边找保险丝';
  if (!s.power) return '将保险丝装进二楼配电间的电箱';
  let i = s.marks.indexOf('');
  return i < 0
    ? '在三楼钟房按遗书顺序开启保险柜'
    : `查找${['一楼厨房', '二楼书房', '三楼画室'][i]}的「${marks[i].title}」肖像`;
}
