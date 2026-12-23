import * as T from 'three';
import { GLTFLoader } from '../lib/loaders/GLTFLoader.js';
import { HDRLoader } from '../lib/loaders/HDRLoader.js';
import { RoundedBoxGeometry } from '../lib/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from '../lib/utils/BufferGeometryUtils.js';
import {
  H,
  walls,
  doors,
  stairs,
  wells,
  items,
  decor,
  lights,
  portraits,
  rugs,
  altitude,
} from './plan.js';
import { clamp } from './house.js';
const pi = Math.PI,
  R = pi / 2,
  V = T.Vector3,
  white = 0xf8e7cc;
const names = {
  arm: 'ArmChair_01',
  frame: 'hanging_picture_frame_01',
  bed: 'old_bed_frame',
  chair: 'painted_wooden_chair_02',
  night: 'painted_wooden_nightstand',
  plant: 'potted_plant_02',
  table: 'small_wooden_table_01',
  sofa: 'sofa_03',
  tv: 'television_02',
  cabinet: 'vintage_cabinet_01',
  daybed: 'vintage_day_bed',
  torch: 'vintage_flashlight',
  clock: 'vintage_grandfather_clock_01',
  lamp: 'vintage_oil_lamp',
  bags: 'vintage_suitcase',
  bureau: 'vintage_wooden_drawer_01',
  wheel: 'wheelchair_01',
  shelf: 'wooden_bookshelf_worn',
  crate: 'wooden_crate_01',
  ladder: 'wooden_ladder_02',
};
const surfaces = {
  wood: 'dark_wood',
  boards: 'plank_flooring_03',
  wall: 'decrepit_wallpaper',
  parquet: 'old_wooden_floor_02',
  blue: 'blue_plaster_weathered',
  panel: 'dark_paneled_wood',
  red: 'peeling_painted_wall',
  broken: 'damaged_plaster',
  ceiling: 'painted_plaster_wall',
  tile: 'old_mosaic_floor',
  iron: 'rusty_metal_02',
  cloth: 'fabric_pattern_05',
  leather: 'brown_leather',
  carpet: 'dirty_carpet',
};
const art = [435896, 437397, 437869, 436525, 436141, 437261, 436503, 436944, 436534, 436535, 436045];
const standard = (o) => new T.MeshStandardMaterial(o),
  basic = (color, k = 1) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k) });
function attach(group, o, x, y, z, a = 0) {
  group.add(o);
  o.position.set(x, y, z);
  o.rotation.y = a;
  return o;
}
function group(g, ...p) {
  return attach(g, new T.Group(), ...p);
}
function mesh(g, geo, m, ...p) {
  let o = attach(g, new T.Mesh(geo, m), ...p);
  o.receiveShadow = true;
  o.castShadow = !m.transparent && !m.isMeshBasicMaterial;
  return o;
}
function box(g, m, x, y, z, w, h, d, a = 0, r = 0, scale = 0) {
  let geo = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d);
  if (scale) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      let side = Math.floor(i / (uv.count / 6));
      uv.setXY(
        i,
        (uv.getX(i) * (side < 2 ? d : w)) / scale,
        (uv.getY(i) * (side === 2 || side === 3 ? d : h)) / scale,
      );
    }
  }
  return mesh(g, geo, m, x, y, z, a);
}
function cyl(g, m, x, y, z, top, bot, h, n = 20) {
  return mesh(g, new T.CylinderGeometry(top, bot, h, n), m, x, y, z);
}
function orb(g, m, x, y, z, w, h = w, d = w) {
  let o = mesh(g, new T.SphereGeometry(1, 16, 12), m, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
function beam(g, m, a, b, r, rb = r) {
  let A = new V(...a),
    B = new V(...b),
    c = A.clone().lerp(B, 0.5);
  let t = cyl(g, m, ...c.toArray(), r, rb, A.distanceTo(B), 10);
  t.quaternion.setFromUnitVectors(new V(0, 1, 0), A.sub(B).normalize());
  return t;
}
function curve(g, m, points, r) {
  return mesh(
    g,
    new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map((x) => new V(...x))),
      Math.max(points.length * 3, 12),
      r,
      7,
    ),
    m,
    0,
    0,
    0,
  );
}
function plane(g, m, x, y, z, w, h, a = 0, flat = false) {
  const o = mesh(g, new T.PlaneGeometry(w, h), m, x, y, z, a);
  if (flat) o.rotateX(-R);
  o.castShadow = false;
  return o;
}
function texture(w, h, fn) {
  let c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d'), w, h);
  let m = new T.CanvasTexture(c);
  m.colorSpace = T.SRGBColorSpace;
  m.anisotropy = 4;
  return m;
}
function label(text, bg = '#312217', ink = '#edd6a4', w = 512, h = 128) {
  return standard({
    map: texture(w, h, (c, w, h) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.strokeStyle = ink;
      c.lineWidth = 4;
      c.strokeRect(7, 7, w - 14, h - 14);
      c.font = `bold ${h * 0.55}px SimSun,serif`;
      c.fillStyle = ink;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, w / 2, h * 0.54, w * 0.89);
    }),
  });
}
function bake(g) {
  // Merge the static architectural trim, mouldings, books, decals and small props per material.
  const bins = new Map();
  g.updateMatrixWorld(true);
  const inverse = g.matrixWorld.clone().invert();
  g.traverse((o) => {
    if (
      !o.isMesh ||
      o.material.transparent ||
      o.material.isMeshBasicMaterial ||
      o.geometry.attributes.position.count > 1400 ||
      o.userData.skip
    )
      return;
    let m = o.material;
    if (!bins.has(m)) bins.set(m, []);
    bins.get(m).push(o);
  });
  for (const [m, parts] of bins) {
    if (parts.length < 3) continue;
    const gs = parts.map((o) => {
      let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (let k of Object.keys(geo.attributes))
        if (!['normal', 'position', 'uv'].includes(k)) geo.deleteAttribute(k);
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      return geo;
    });
    let merged = mergeGeometries(gs);
    if (merged) {
      let o = mesh(g, merged, m, 0, 0, 0);
      o.castShadow = parts.some((n) => n.castShadow);
      for (let old of parts) old.removeFromParent();
    }
  }
}
export async function makeWorld(progress) {
  let seed = 817;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296,
    one = (a) => a[Math.floor(rand() * a.length)];
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(69, innerWidth / innerHeight, 0.04, 30);
  scene.add(cam);
  scene.background = new T.Color(0x070c0e);
  scene.fog = new T.FogExp2(0x0e1e21, 0.057);
  const loader = new T.TextureLoader(),
    gltf = new GLTFLoader(),
    models = {},
    mat = {},
    pics = [],
    decals = [],
    papers = [],
    rel = 'art/';
  let count = 0;
  const map = async (s, color = true) => {
    let t = await loader.loadAsync(rel + s);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    if (color) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  const jobs = [
    ...Object.entries(names).map(async ([k, v]) => {
      let obj = (await gltf.loadAsync(rel + v + '/' + v + '.gltf')).scene;
      obj.traverse((o) => {
        if (o.isMesh) {
          o.receiveShadow = true;
          o.castShadow = !o.material.transparent;
          o.userData.skip = true;
          if (o.material.map) o.material.map.anisotropy = 4;
          if (o.material.transparent && o.material.name.toLowerCase().includes('glass')) {
            o.material.opacity = 0.22;
            o.material.depthWrite = false;
          }
          if (o.material.name.includes('_flame')) o.material = basic(0xffc37e, 4);
        }
      });
      models[k] = obj;
    }),
    ...Object.entries(surfaces).map(async ([k, v]) => {
      let [c, n, a] = await Promise.all([
        map(v + (k === 'cloth' ? '_col_03' : '_Diffuse') + '.jpg'),
        map(v + '_nor_gl.jpg', false),
        map(v + '_arm.jpg', false),
      ]);
      mat[k] = standard({
        map: c,
        normalMap: n,
        normalScale: new T.Vector2(0.78, 0.78),
        aoMap: a,
        roughnessMap: a,
        metalnessMap: a,
        metalness: 1,
        roughness: k === 'parquet' ? 0.73 : 1,
        aoMapIntensity: 1.24,
      });
    }),
    ...art.map(async (id, i) => {
      pics[i] = await map(id + '.jpg');
    }),
    ...[0, 1, 2].map(async (i) => {
      decals[i] = standard({
        map: await map('stain' + i + '.png'),
        transparent: true,
        depthWrite: false,
      });
      papers[i] = standard({ map: await map('loose' + i + '.jpg'), side: T.DoubleSide });
    }),
    (async () => {
      let env = await new HDRLoader().loadAsync(rel + 'old_room.hdr');
      env.mapping = T.EquirectangularReflectionMapping;
      scene.environment = env;
      scene.environmentIntensity = 0.115;
    })(),
    (async () => {
      mat.rug = standard({ map: await map('runner.jpg'), roughness: 0.98 });
    })(),
  ];
  await Promise.all(jobs.map((j) => j.then(() => progress(++count / jobs.length))));
  const tint = (m, c) => {
    let n = m.clone();
    n.color.set(c);
    return n;
  };
  const wood = tint(mat.wood, 0x836e58),
    oak = tint(mat.wood, 0xb5ac91),
    mah = tint(mat.wood, 0x493831),
    panel = tint(mat.panel, 0x968676),
    iron = tint(mat.iron, 0x5d584b),
    gold = standard({
      color: 0x98774b,
      roughness: 0.37,
      metalness: 0.72,
      normalMap: mat.iron.normalMap,
    }),
    ivory = standard({ color: 0xd5c7a5, roughness: 0.63 }),
    black = standard({ color: 0x090909, roughness: 0.82 }),
    rust = tint(mat.iron, 0xac7b51),
    red = tint(mat.leather, 0x813c36),
    body = tint(mat.cloth, 0x252c29),
    opal = basic(0xffd699, 2.88),
    scarlet = basic(0xed5235, 2.2),
    pale = basic(0xafefff, 2.4),
    lampShade = tint(mat.cloth, 0xb69072),
    boards = tint(mat.boards, 0x9a846b);
  const books = [0x823e35, 0xb1895d, 0x516456, 0x423633, 0x564033, 0x71634c].map((c) =>
    tint(mat.leather, c),
  );
  const shadow = texture(96, 96, (c) => {
    let g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, '#000c');
    g.addColorStop(0.55, '#0007');
    g.addColorStop(1, '#0000');
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
  });
  const smudge = new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false });
  function model(g, type, x, y, z, a = 0, s = 1) {
    let o = attach(g, models[type].clone(), x, y, z, a);
    o.scale.setScalar(s);
    return o;
  }
  const floors = [0, 1, 2].map((i) => group(scene, 0, H * i, 0)),
    fixed = floors.map((g) => group(g, 0, 0, 0));
  const emblems = [],
    leaves = [],
    toggles = {},
    sources = [],
    sparks = [],
    breakerHandles = [];
  let safeHinge,
    safeWheel,
    safeTravel = 0;

  // Plaster and wooden liners on both sides of the walls. Floor plates are cut around vertical routes.
  for (let f = 0; f < 3; f++) {
    let g = fixed[f];
    let wall = [mat.wall, mat.blue, mat.red][f],
      top = H - 0.17;
    const slab = (y, upper, finish) => {
      let gaps = [
        ...stairs.filter((s) => s.f === upper).map((s) => [s.x, s.sign * 2.895, 1.57, 4.18]),
        ...wells.filter((s) => s.f === upper).map((s) => [s.x, s.z, 1.15, 1.29]),
      ];
      let list = [[-6, 6, -6.25, 6.25]];
      for (let [x, z, w, d] of gaps) {
        let r = x + w / 2,
          l = x - w / 2,
          b = z + d / 2,
          t = z - d / 2;
        list = list.flatMap(([x1, x2, z1, z2]) =>
          r <= x1 || l >= x2 || t >= z2 || b <= z1
            ? [[x1, x2, z1, z2]]
            : [
                [x1, l, z1, z2],
                [r, x2, z1, z2],
                [l, r, z1, t],
                [l, r, b, z2],
              ],
        );
      }
      for (let [l, r, t, b] of list)
        if (r > l && b > t) box(g, finish, (r + l) / 2, y, (t + b) / 2, r - l, 0.085, b - t, 0, 0, 3.1);
    };
    slab(-0.0425, f - 1, f === 2 ? tint(mat.parquet, 0xada89f) : mat.parquet);
    slab(top + 0.0425, f, mat.ceiling);
    if (!f) box(g, mat.tile, 3.7, 0.002, -3.15, 4.57, 0.004, 6.1, 0, 0, 2.8);
    for (const w of walls.filter((w) => w.f === f)) {
      const v = w.d > w.w,
        len = v ? w.d : w.w,
        th = v ? w.w : w.d,
        o = group(g, w.x, 0, w.z, v ? R : 0),
        low = w.kind === 'hole' ? 1.18 : w.kind === 'lintel' ? 2.33 : 0;
      box(
        o,
        w.kind === 'hole' ? mat.broken : w.kind === 'wall' && w.z < -0.5 && w.x < 0 ? mat.wall : wall,
        0,
        (low + top) / 2,
        0,
        len,
        top - low,
        th,
        0,
        0,
        2.84,
      );
      for (let side of [-1, 1]) {
        let sz = (th / 2) * side;
        if (!low) {
          box(o, panel, 0, 0.456, sz, len, 0.91, 0.035, 0, 0, 1.75);
          for (let [y, h, d] of [
            [0.09, 0.18, 0.092],
            [0.211, 0.033, 0.066],
            [0.85, 0.065, 0.08],
            [0.914, 0.052, 0.096],
            [0.952, 0.018, 0.063],
          ])
            box(o, y === 0.952 ? gold : wood, 0, y, sz, len, h, d, 0, 0, 1.65);
          for (let j = 0; j < Math.round(len / 0.7); j++)
            box(o, wood, -len / 2 + (j * len) / Math.round(len / 0.7), 0.5, sz, 0.037, 0.66, 0.057);
        }
        for (let [y, h, d] of [
          [top - 0.085, 0.17, 0.128],
          [top - 0.18, 0.03, 0.086],
          [top - 0.022, 0.044, 0.206],
        ])
          box(o, wood, 0, y, sz, len, h, d, 0, 0, 1.87);
        if (len > 1.1)
          plane(
            o,
            one(decals.slice(1)),
            (rand() - 0.5) * len * 0.5,
            rand() > 0.5 ? 2.48 : 1.34,
            sz + 0.002 * side,
            Math.min(len, 1.76),
            1.21,
            side > 0 ? 0 : pi,
          );
      }
      if (w.kind === 'hole') {
        for (let i = 0; i < 14; i++)
          box(
            o,
            boards,
            -0.6 + i * 0.092,
            1.24 + rand() * 0.13,
            (rand() - 0.5) * 0.16,
            0.079,
            0.22 + rand() * 0.18,
            0.09,
          ).rotation.z = (rand() - 0.5) * 0.5;
        plane(o, label('Ctrl  蹲行'), 0, 1.61, 0.094, 0.62, 0.15);
        plane(o, label('Ctrl  蹲行'), 0, 1.61, -0.094, 0.62, 0.15, pi);
      }
    }
    for (let i = 0; i < 28; i++) {
      let x = (rand() - 0.5) * 11.1,
        z = (rand() - 0.5) * 11.4;
      if (Math.abs(x) > 4.06 || Math.abs(z) > 4.91) continue;
      plane(g, one(decals), x, 0.022, z, 0.5 + rand() * 1.55, 0.7 + rand(), rand() * pi, true);
    }
    for (let i = 0; i < 14; i++) {
      let x = (rand() - 0.5) * 9,
        z = (rand() - 0.5) * 10.9;
      if (Math.abs(x) > 3.95) continue;
      for (let j = 0; j < 3; j++)
        plane(
          g,
          one(papers),
          x + rand() * 0.47,
          0.026 + j * 0.002,
          z + rand() * 0.58,
          0.173,
          0.245,
          rand() * pi,
          true,
        );
    }
    for (let i = 0; i < 66; i++) {
      let x = (rand() - 0.5) * 8,
        z = (rand() - 0.5) * 11.15;
      if (Math.abs(x) > 3.92) continue;
      box(
        g,
        one([iron, boards, mat.broken]),
        x,
        0.019,
        z,
        0.027 + rand() * 0.138,
        0.025,
        0.025 + rand() * 0.06,
        rand() * pi,
      );
    }
    for (let side of [-1, 1]) {
      let q = group(g, side * 1.215, 2.94, 1.38, side < 0 ? R : -R);
      for (let j = 0; j < 8; j++)
        curve(
          q,
          smudge,
          [
            [0, -rand() * 0.04, 0.012],
            [0.02, -0.17 * rand(), 0.16 * rand()],
            [0.01, -rand() * 0.76, 0.001],
          ],
          0.0015,
        );
    }
  }
  for (let r of rugs) {
    let b = box(fixed[r.f], mat.rug, r.x, 0.011, r.z, r.w, 0.015, r.d, r.a);
    b.castShadow = false;
  }
  function leaf(g, w, entrance = false) {
    let c = group(g, w / 2, 0, 0);
    box(c, oak, 0, 1.145, 0, w, 2.29, 0.082, 0, 0.009, 1.35);
    for (let dir of [-1, 1]) {
      for (let x of [-w * 0.223, w * 0.223])
        for (let [y, h] of [
          [0.52, 0.73],
          [1.36, 0.67],
          [1.98, 0.34],
        ]) {
          let width = w * 0.357;
          box(c, wood, x, y, 0.044 * dir, width, h, 0.022, 0, 0.009);
          for (let s of [-1, 1]) {
            box(c, oak, x + (s * width) / 2, y, 0.057 * dir, 0.028, h + 0.026, 0.024);
            box(c, oak, x, y + (s * h) / 2, 0.057 * dir, width, 0.028, 0.024);
          }
        }
      box(c, gold, w * 0.412, 1.043, 0.059 * dir, 0.069, 0.225, 0.034, 0, 0.014);
      orb(c, gold, w * 0.412, 1.07, 0.115 * dir, 0.044, 0.048, 0.052);
      orb(c, black, w * 0.412, 0.973, 0.077 * dir, 0.012, 0.023, 0.012);
    }
    if (entrance) plane(c, label('正　门'), 0, 1.69, 0.074, 0.48, 0.151);
  }
  for (const d of doors) {
    let g = fixed[d.f],
      frame = group(g, d.x, 0, d.z, -R),
      hinge = group(floors[d.f], d.x, 0, d.z - 0.62, -R);
    leaves.push(hinge);
    leaf(hinge, 1.22);
    box(frame, mat.wall, 0, 2.69, 0, 1.245, 0.795, 0.14);
    for (let sign of [-1, 1]) {
      box(frame, wood, 0.65 * sign, 1.17, 0, 0.124, 2.34, 0.228, 0, 0.01, 1.18);
      box(frame, oak, 0.718 * sign, 1.18, 0, 0.03, 2.36, 0.205);
      plane(frame, label(d.room), 0, 2.571, 0.084 * sign, 0.54, 0.156, sign > 0 ? 0 : pi);
    }
    box(frame, wood, 0, 2.342, 0, 1.5, 0.133, 0.236, 0, 0.01, 1.2);
    box(frame, oak, 0, 2.423, 0, 1.54, 0.033, 0.257);
    box(frame, wood, 0, 0.019, 0, 1.35, 0.038, 0.22);
  }
  let entrance = group(floors[0], 0.718, 0, 6.139, pi);
  leaf(entrance, 1.436, true);
  for (let sign of [-1, 1]) box(fixed[0], mah, 0.783 * sign, 1.235, 6.1, 0.14, 2.47, 0.26);
  box(fixed[0], mah, 0, 2.36, 6.1, 1.71, 0.16, 0.26);
  plane(fixed[0], label('出口  EXIT', '#40211d'), 0, 2.608, 6.171, 0.65, 0.16, pi);
  const wreck = group(floors[1], 1.32, 0, 3.32);
  for (let i = 0; i < 14; i++) {
    let plank = box(
      wreck,
      one([boards, oak, wood, mat.broken]),
      (rand() - 0.5) * 0.54,
      0.24 + i * 0.112,
      (rand() - 0.5) * 0.16,
      1.63,
      0.146,
      0.16,
      R + (rand() - 0.5) * 0.38,
      0.007,
      1.45,
    );
    plank.rotateZ((rand() - 0.5) * 1.62);
  }
  wreck.visible = false;
  for (let { x, sign, f } of stairs) {
    let g = group(floors[f], x, 0, 0.83 * sign, sign < 0 ? pi : 0);
    for (let i = 0; i < 18; i++) {
      let z = ((i + 0.5) * 4.13) / 18,
        y = (H * (i + 1)) / 18;
      box(g, oak, 0, y - 0.037, z, 1.535, 0.074, 0.258, 0, 0.008, 1);
      box(g, wood, 0, y - 0.114, z - 0.096, 1.524, 0.188, 0.051);
      box(g, mat.rug, 0, y + 0.003, z, 0.86, 0.008, 0.232);
      for (let side of [-1, 1]) {
        let x = 0.75 * side;
        cyl(g, wood, x, y + 0.408, z, 0.021, 0.026, 0.866, 10);
        for (let c of [0.12, 0.62, 0.7]) orb(g, oak, x, y + c, z, 0.034, 0.064, 0.034);
      }
    }
    for (let side of [-1, 1]) {
      let x = 0.76 * side;
      beam(g, oak, [x, 0.92, 0], [x, H + 0.92, 4.13], 0.052);
      beam(g, wood, [x, -0.09, 0], [x, H - 0.09, 4.13], 0.089);
      for (let i = 0; i <= 14; i++) {
        let z = (4.13 * i) / 14;
        box(g, wood, x, H + 0.43, z, 0.048, 0.9, 0.048);
        orb(g, oak, x, H + 0.62, z, 0.044, 0.066, 0.044);
      }
      box(g, oak, x, H + 0.91, 2.065, 0.091, 0.078, 4.24, 0, 0.024);
      box(g, wood, x, 0.54, 0, 0.128, 1.12, 0.128);
      orb(g, oak, x, 1.18, 0, 0.099);
    }
    for (let i = -3; i <= 3; i++) box(g, wood, i * 0.23, H + 0.43, 0, 0.052, 0.91, 0.052);
    box(g, wood, 0, H + 0.91, 0, 1.65, 0.08, 0.088);
    plane(g, label('↑  ' + (f + 2) + ' F'), 0.76, 0.83, -0.087, 0.338, 0.142, pi);
    plane(g, label('↓  ' + (f + 1) + ' F'), 0, H + 0.66, 0.081, 0.41, 0.135);
  }
  for (let { f, x, z } of wells) {
    let g = group(floors[f], x, 0, z, Math.sign(z) < 0 ? 0 : pi);
    for (let s of [-1, 1]) {
      box(g, boards, s * 0.38, 2.05, -0.25, 0.085, 4.1, 0.1, 0, 0.008, 0.85);
      box(g, wood, s * 0.6, H, 0, 0.1, 0.18, 1.46);
      box(g, oak, 0, H, 0.663 * s, 1.19, 0.168, 0.08);
    }
    for (let i = 0; i < 12; i++) {
      box(g, oak, 0, 0.21 + i * 0.294, -0.211, 0.746, 0.074, 0.095, 0, 0.012);
      for (let s of [-1, 1]) orb(g, iron, s * 0.367, 0.218 + i * 0.294, -0.16, 0.016);
    }
    plane(g, label('↑  木梯'), 0, 1.53, -0.134, 0.44, 0.126);
    plane(g, label('↓  木梯'), 0, H + 0.52, -0.135, 0.44, 0.126);
  }
  function bottle(g, x, y, z, s = 1) {
    let m = one([iron, mah, body, oak]);
    cyl(g, m, x, y + 0.091 * s, z, 0.045 * s, 0.046 * s, 0.182 * s);
    cyl(g, m, x, y + 0.2 * s, z, 0.021 * s, 0.045 * s, 0.04 * s);
    cyl(g, m, x, y + 0.245 * s, z, 0.019 * s, 0.019 * s, 0.055 * s);
    cyl(g, rust, x, y + 0.277 * s, z, 0.021 * s, 0.021 * s, 0.017 * s);
    cyl(g, ivory, x, y + 0.087 * s, z, 0.046 * s, 0.047 * s, 0.069 * s);
  }
  function pile(g, x, y, z, n) {
    for (let i = 0; i < n; i++) {
      let a = (rand() - 0.5) * 0.55;
      box(g, one(books), x, y + 0.023 + i * 0.045, z, 0.17, 0.045, 0.232, a, 0.006);
      box(g, ivory, x + 0.003, y + 0.023 + i * 0.045, z, 0.17, 0.031, 0.224, a);
    }
  }
  for (let { f, type, x, z, a, s, y } of decor) {
    let g = group(fixed[f], x, y, z, a);
    g.scale.setScalar(s);
    let prop;
    if (models[type]) prop = model(g, type, 0, 0, 0);
    if (type === 'desk' || type === 'stand') {
      const w = type === 'desk' ? 1.56 : 0.79;
      box(g, oak, 0, 0.77, 0, w, 0.078, 0.74, 0, 0.012, 1.05);
      box(g, wood, 0, 0.653, 0, w - 0.07, 0.18, 0.65, 0, 0.009);
      for (let sign of [-1, 1]) {
        box(g, oak, sign * w * 0.232, 0.66, 0.334, w * 0.439, 0.135, 0.041, 0, 0.01);
        orb(g, gold, sign * w * 0.232, 0.66, 0.377, 0.024);
        for (let d of [-1, 1]) {
          let X = sign * (w / 2 - 0.104);
          cyl(g, wood, X, 0.306, d * 0.259, 0.051, 0.028, 0.593, 12);
          for (let h of [0.035, 0.425, 0.498]) orb(g, oak, X, h, d * 0.259, 0.055, 0.055, 0.055);
        }
      }
      if (type === 'desk') {
        pile(g, -0.31, 0.812, -0.129, 3);
        bottle(g, 0.576, 0.812, -0.22, 0.88);
        for (let j = 0; j < 3; j++)
          plane(
            g,
            one(papers),
            -0.48 + rand() * 0.63,
            0.815 + j * 0.002,
            0.11 + rand() * 0.09,
            0.17,
            0.249,
            rand(),
            true,
          );
      }
    }
    if (type === 'bed') {
      box(g, mat.cloth, 0, 0.46, 0, 0.875, 0.21, 1.95, 0, 0.06, 0.98);
      box(g, mat.cloth, 0, 0.607, -0.646, 0.68, 0.17, 0.378, 0.06, 0.08);
      let fabric = new T.PlaneGeometry(1.15, 1.31, 32, 32);
      let v = fabric.attributes.position;
      for (let i = 0; i < v.count; i++) {
        let x = v.getX(i),
          y = v.getY(i);
        v.setZ(
          i,
          0.018 * Math.sin(x * 31 + y * 4) +
            0.009 * Math.sin(x * 72 - y * 8) -
            Math.max(0, Math.abs(x) - 0.42) * 1.88,
        );
      }
      fabric.computeVertexNormals();
      mesh(g, fabric, tint(mat.carpet, 0x7c9b8c), 0, 0.594, 0.323).rotation.x = -R;
    }
    if (type === 'shelf') {
      for (let j = 0; j < 5; j++) {
        let xx = -0.584;
        while (xx < 0.53) {
          let w = 0.048 + rand() * 0.071,
            h = 0.18 + rand() * 0.131;
          let y = 0.132 + j * 0.38;
          if (rand() > 0.31) {
            box(g, one(books), xx + w / 2, y + h / 2, 0.14, w, h, 0.252);
            box(g, gold, xx + w / 2, y + 0.05, 0.268, w * 0.96, 0.009, 0.008);
          }
          xx += w + 0.005;
        }
      }
    }
    if (type === 'bureau') {
      pile(g, -0.48, 1.09, 0.09, 3);
      bottle(g, 0.57, 1.09, -0.134);
      if (f === 0) {
        bottle(g, 0.72, 1.09, 0.11, 0.65);
        plane(g, papers[0], 0.014, 1.092, 0.157, 0.24, 0.3, -0.24, true);
      }
    }
    if (type === 'piano') {
      box(g, mah, 0, 0.649, -0.1, 1.48, 1.298, 0.425, 0, 0.035, 1);
      box(g, wood, 0, 0.85, 0.157, 1.46, 0.176, 0.389, 0, 0.014);
      box(g, oak, 0, 1.31, -0.072, 1.54, 0.062, 0.525, 0, 0.012);
      for (let i = 0; i < 36; i++) {
        box(g, ivory, -0.652 + i * 0.037, 0.952, 0.245, 0.035, 0.026, 0.183);
        if (![2, 6].includes(i % 7))
          box(g, black, -0.631 + i * 0.037, 0.974, 0.198, 0.022, 0.038, 0.125);
      }
      for (let d of [-1, 1]) {
        cyl(g, mah, 0.68 * d, 0.419, 0.26, 0.066, 0.042, 0.85);
        orb(g, gold, 0.68 * d, 0.245, 0.26, 0.059, 0.14, 0.059);
      }
      plane(g, papers[1], 0, 1.128, 0.117, 0.22, 0.267);
    }
    if (type === 'sink') {
      box(g, boards, 0, 0.433, 0, 1.72, 0.86, 0.59);
      box(g, ivory, 0, 0.89, 0, 1.78, 0.097, 0.64, 0, 0.03);
      box(g, iron, 0.11, 0.938, 0, 0.68, 0.013, 0.44, 0, 0.006);
      curve(
        g,
        gold,
        [
          [0.18, 0.92, -0.21],
          [0.18, 1.21, -0.18],
          [0.18, 1.24, 0.041],
          [0.18, 1.14, 0.06],
        ],
        0.021,
      );
      for (let i = 0; i < 4; i++) bottle(g, -0.79 + i * 0.104, 0.94, -0.17, 0.66 + rand() * 0.47);
      for (let s of [-1, 1]) {
        box(g, wood, s * 0.42, 0.425, 0.316, 0.8, 0.732, 0.053, 0, 0.007);
        orb(g, gold, s * 0.102, 0.631, 0.35, 0.032);
      }
    }
    if (!y) {
      let blob = plane(
        g,
        smudge,
        0,
        0.03,
        0,
        ['sofa', 'cabinet', 'daybed', 'desk', 'bureau'].includes(type) ? 3.28 : 1.48,
        type === 'bed' ? 2.43 : 1.43,
        0,
        true,
      );
      blob.renderOrder = 1;
    }
  }
  for (let { x, y, z, f, a, s, index, roll } of portraits) {
    let g = group(fixed[f], x, y, z, a);
    g.rotateZ(roll);
    g.scale.setScalar(s);
    let artframe = model(g, 'frame', 0, 0, 0);
    artframe.traverse((o) => {
      if (o.isMesh && o.material.name.endsWith('artwork'))
        o.material = standard({ map: pics[index], roughness: 0.82 });
      if (o.isMesh && o.material.name.endsWith('_glass')) o.visible = false;
    });
    plane(g, standard({ map: pics[index], roughness: 0.82 }), 0, 0, 0.019, 0.574, 0.81);
    for (let k of [-1, 1]) {
      box(g, gold, k * 0.293, 0, 0.015, 0.012, 0.844, 0.019);
      box(g, gold, 0, k * 0.412, 0.015, 0.598, 0.013, 0.019);
    }
  }
  for (let it of items) {
    let { type, x, y, z, a, f, id } = it;
    if (['door', 'up', 'down', 'exit'].includes(type)) continue;
    let g = group(floors[f], x, y, z, a);
    toggles[id] = g;
    if (type === 'torch') {
      let torch = model(g, 'torch', 0, -0.063, 0.014, R + 0.36);
      torch.scale.setScalar(1.12);
    }
    if (type === 'note') {
      plane(g, papers[1], 0, 0, 0, 0.228, 0.285, -0.13, true);
    }
    if (type === 'mark') {
      plane(g, label(it.title + '　◆', '#612318'), 0, -0.065, 0, 0.52, 0.127);
    }
    if (type === 'wind') {
      box(g, red, 0, 0, 0, 0.204, 0.099, 0.144, 0, 0.015);
      for (let s of [-1, 1])
        mesh(g, new T.TorusGeometry(0.031, 0.008, 6, 16), gold, 0.028 * s, 0.106, 0);
      cyl(g, gold, 0, 0.07, 0, 0.011, 0.01, 0.083);
    }
    if (type === 'cell' || type === 'fuse') {
      for (let j = 0; j < (type === 'cell' ? 2 : 1); j++) {
        let o = group(g, j * 0.089, 0, 0);
        o.rotation.z = type === 'cell' ? 0 : R;
        cyl(o, type === 'cell' ? red : ivory, 0, 0, 0, 0.041, 0.041, 0.149);
        for (let d of [-1, 1]) cyl(o, gold, 0, d * 0.078, 0, 0.043, 0.043, 0.033);
        cyl(o, iron, 0, 0.102, 0, 0.02, 0.02, 0.017);
      }
    }
    if (type === 'safe' || type === 'box') {
      let safe = type === 'safe',
        w = safe ? 0.71 : 0.61;
      let face = g;
      if (safe) {
        // Build an actual hollow casing so the door can pivot clear of the key.
        box(g, iron, 0, 0, -0.511, w, 0.826, 0.063, 0, 0.017);
        for (const sign of [-1, 1]) {
          box(g, iron, 0.331 * sign, 0, -0.235, 0.048, 0.826, 0.524, 0, 0.009);
          box(g, iron, 0, 0.387 * sign, -0.235, 0.626, 0.052, 0.524, 0, 0.009);
          cyl(g, gold, -0.316, 0.235 * sign, 0.041, 0.017, 0.017, 0.122, 16);
        }
        box(g, red, 0, -0.354, -0.229, 0.605, 0.012, 0.496);
        box(g, iron, 0, -0.173, -0.247, 0.603, 0.028, 0.432, 0, 0.01);
        safeHinge = group(g, -0.316, 0, 0.041);
        face = group(safeHinge, 0.316, 0, -0.041);
      } else box(g, iron, 0, 0, 0, w, 0.826, 0.269, 0, 0.032);
      box(face, body, 0, 0, safe ? 0.043 : 0.147, w * 0.87, 0.717, 0.064, 0, 0.018);
      let o = group(face, 0, 0, safe ? 0.079 : 0.187);
      if (safe) {
        for (let i = 0; i < 9; i++)
          box(
            o,
            ivory,
            0.127 + (i % 3) * 0.043,
            0.072 - Math.floor(i / 3) * 0.049,
            0.014,
            0.034,
            0.036,
            0.022,
          );
        plane(o, label('钟房  03'), 0, 0.214, 0.007, 0.34, 0.068);
        safeWheel = group(o, -0.112, 0, 0.072);
        mesh(safeWheel, new T.TorusGeometry(0.103, 0.012, 10, 36), gold, 0, 0, 0);
        for (let i = 0; i < 3; i++)
          box(safeWheel, gold, 0, 0, 0, 0.021, 0.216, 0.017).rotation.z = (i * pi) / 3;
        orb(o, gold, -0.112, 0, 0.032, 0.048);
      } else {
        plane(o, label('高 压  ⚡', '#94815b', '#210f07'), 0, 0.229, 0.014, 0.38, 0.088);
        for (let i = -1; i < 2; i++) {
          box(o, iron, i * 0.124, 0, 0.018, 0.079, 0.217, 0.047);
          breakerHandles.push(box(o, red, i * 0.124, -0.046, 0.061, 0.063, 0.072, 0.044));
        }
        for (let k of [-1, 1])
          curve(
            g,
            black,
            [
              [k * 0.17, 0.32, -0.065],
              [k * 0.179, 0.6, -0.04],
              [k * 0.268, 1.18, -0.14],
              [k * 0.46, 1.61, -0.142],
            ],
            0.019,
          );
      }
      emblems.push(orb(o, scarlet, 0, -0.242, 0.018, 0.022));
    }
    const sp = mesh(
      g,
      new T.OctahedronGeometry(0.023),
      basic(0xffdfab, 2.3),
      0,
      ['mark', 'safe', 'box'].includes(type) ? 0.4 : 0.174,
      type === 'box' ? 0.3 : 0.042,
    );
    sp.userData.item = it;
    sparks.push(sp);
  }
  // Practical lights and falloff. Reuse a fixed light pool so walking between rooms does not recompile materials.
  const halo = texture(128, 128, (c) => {
    let a = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    a.addColorStop(0, '#fff');
    a.addColorStop(0.1, '#ffffff89');
    a.addColorStop(0.38, '#ffffff21');
    a.addColorStop(1, '#ffffff00');
    c.fillStyle = a;
    c.fillRect(0, 0, 128, 128);
  });
  for (const l of lights) {
    let { x, y, z, f, type, c } = l,
      g = group(fixed[f], x, y, z),
      cool = c === 0x80cacf || c === 0xa1d9cf || c === 0x88b8c6;
    if (type === 'pendant') {
      cyl(g, mah, 0, (3.08 - y) / 2, 0, 0.009, 0.009, 3.08 - y);
      cyl(g, wood, 0, 3.04 - y, 0, 0.157, 0.088, 0.076);
      cyl(g, gold, 0, 0.17, 0, 0.076, 0.055, 0.15);
      let shade = cyl(g, iron, 0, 0.108, 0, 0.091, 0.272, 0.128, 32);
      mesh(g, new T.TorusGeometry(0.269, 0.013, 6, 32), gold, 0, 0.041, 0).rotation.x = R;
      orb(g, cool ? pale : opal, 0, 0.01, 0, 0.075, 0.096, 0.075);
    } else if (type === 'lamp') model(g, 'lamp', 0, -0.334, 0, 0, 0.673);
    else if (type === 'candle') {
      cyl(g, ivory, 0, -0.172, 0, 0.043, 0.042, 0.33);
      orb(g, opal, 0, 0.018, 0, 0.015, 0.042, 0.014);
    } else {
      cyl(g, wood, 0, -y / 2, 0, 0.018, 0.03, y);
      cyl(g, gold, 0, -y + 0.04, 0, 0.18, 0.22, 0.074);
      let shade = new T.CylinderGeometry(0.141, 0.294, 0.341, 32, 1, true);
      mesh(g, shade, lampShade, 0, 0, 0);
      orb(g, opal, 0, 0, 0, 0.082);
    }
    let sp = new T.Sprite(
      new T.SpriteMaterial({
        map: halo,
        color: c,
        transparent: true,
        blending: T.AdditiveBlending,
        opacity: 0.31,
        depthWrite: false,
      }),
    );
    sp.scale.setScalar(type === 'pendant' ? 1.68 : 1.11);
    attach(g, sp, 0, 0, 0);
    let pos = new V(x, y + f * H - (type === 'pendant' ? 0.115 : 0), z);
    sources.push({ ...l, pos, sp });
  }
  // Corridor wall lamps.
  for (let f = 0; f < 3; f++)
    for (let sign of [-1, 1]) {
      let x = sign * 1.21,
        z = sign > 0 ? 0.45 : -0.57,
        g = group(fixed[f], x, 2.06, z, sign < 0 ? R : -R);
      orb(g, gold, 0, 0, 0, 0.068, 0.167, 0.047);
      curve(
        g,
        gold,
        [
          [0, 0, 0],
          [0, -0.071, 0.131],
          [0, -0.012, 0.21],
          [0, 0.054, 0.21],
        ],
        0.013,
      );
      cyl(g, gold, 0, 0.083, 0.21, 0.062, 0.036, 0.061);
      orb(g, opal, 0, 0.142, 0.21, 0.046, 0.087, 0.046);
      const shade = standard({
        color: 0xcaa577,
        emissive: 0xff9446,
        emissiveIntensity: 0.27,
        map: mat.cloth.map,
        side: T.DoubleSide,
      });
      mesh(g, new T.CylinderGeometry(0.064, 0.12, 0.19, 22, 1, true), shade, 0, 0.192, 0.21);
      sources.push({ f, x, z, p: 1.68, c: 0xff994b, pos: new V(x - 0.3 * sign, H * f + 2.2, z) });
    }
  for (let g of fixed) bake(g);
  const pool = Array.from({ length: 7 }, () => {
    let l = new T.PointLight(0, 0, 6.2, 2);
    scene.add(l);
    return l;
  });
  scene.add(new T.HemisphereLight(0x91b3c5, 0x79543e, 0.39));
  const spot = new T.SpotLight(0xffedd1, 0, 13, 0.47, 0.74, 1.84);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.normalBias = 0.018;
  spot.shadow.bias = -0.00032;
  spot.shadow.camera.near = 0.13;
  cam.add(spot, spot.target);
  spot.position.set(0.098, -0.07, -0.23);
  spot.target.position.set(0, -0.05, -5);
  const held = group(cam, 0.246, -0.224, -0.439),
    handTorch = model(held, 'torch', 0, 0, 0, pi, 1.11);
  held.traverse((o) => (o.castShadow = false));
  held.visible = false;
  const glow = new T.PointLight(0xfde6b7, 0.09, 1.8);
  cam.add(glow);
  glow.position.set(0, 0, -0.2);
  const remoteLamps = Array.from({ length: 3 }, () => {
    const lamp = new T.PointLight(0xffeed4, 0, 4.4);
    scene.add(lamp);
    return lamp;
  });
  const motes = new T.BufferGeometry();
  let dust = [];
  for (let i = 0; i < 2400; i++) dust.push(rand() * 12 - 6, rand() * 9.6, rand() * 12 - 6);
  motes.setAttribute('position', new T.Float32BufferAttribute(dust, 3));
  let dustObj = new T.Points(
    motes,
    new T.PointsMaterial({
      color: 0xf2dcaa,
      size: 0.012,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      map: halo,
      blending: T.AdditiveBlending,
    }),
  );
  scene.add(dustObj);
  // Procedural articulated characters, garment silhouette shaped by irregular cross-sections.
  function figure(horror) {
    let root = group(scene, 0, 0, 0),
      torso = group(root, 0, 0, 0),
      limbs = [],
      skin = horror ? tint(mat.broken, 0xb0a08b) : tint(mat.leather, 0xb6876e),
      dress = horror ? tint(mat.carpet, 0x211d1b) : tint(mat.cloth, 0x445552);
    let sections = horror
      ? [
          [0.29, 0.42],
          [0.47, 0.37],
          [0.84, 0.285],
          [1.05, 0.213],
          [1.26, 0.198],
          [1.41, 0.28],
          [1.53, 0.318],
          [1.6, 0.177],
          [1.65, 0.09],
        ]
      : [
          [0.78, 0.192],
          [1, 0.18],
          [1.22, 0.168],
          [1.48, 0.257],
          [1.55, 0.18],
          [1.594, 0.109],
        ];
    let v = [],
      uv = [],
      idx = [];
    sections.forEach(([y, w], k) => {
      for (let i = 0; i <= 42; i++) {
        let a = (i / 42) * pi * 2,
          fold = Math.sin(a * 14) * 0.017 * (1.64 - y),
          r = w + fold;
        v.push(
          Math.sin(a) * r,
          y + (k === 0 && horror ? rand() * 0.18 : 0),
          Math.cos(a) * r * 0.586 + Math.max(0, y - 1.33) * 0.38,
        );
        uv.push(i / 42, k / sections.length);
        const j = k * 43 + i;
        if (i && k) idx.push(j - 44, j - 43, j, j - 44, j, j - 1);
      }
    });
    let geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    dress.side = T.DoubleSide;
    mesh(torso, geo, dress, 0, 0, 0);
    let face = group(torso, 0, 1.707, horror ? 0.253 : 0.147);
    orb(face, skin, 0, 0, 0, 0.119, 0.159, 0.126);
    orb(face, skin, 0, -0.082, 0.05, 0.089, 0.103, 0.094);
    orb(face, skin, 0, -0.036, 0.143, 0.018, 0.044, 0.023);
    for (let side of [-1, 1]) {
      orb(face, black, 0.05 * side, -0.01, 0.106, 0.036, 0.024, 0.024).rotation.z = 0.19 * side;
      if (horror) {
        orb(face, black, 0, -0.118, 0.131, 0.041, 0.072, 0.027);
        for (let k = 0; k < 23; k++) {
          let x = (0.062 + rand() * 0.075) * side;
          curve(
            face,
            black,
            [
              [x * 0.24, 0.164, rand() * 0.09],
              [x, 0.072, 0.098 + rand() * 0.048],
              [x * 1.18, -0.188, 0.132],
              [x * (1 + rand()), -0.35 - rand() * 0.446, 0.21 + rand() * 0.089],
            ],
            0.004 + rand() * 0.009,
          );
        }
      } else {
        orb(face, black, 0, 0.101, -0.016, 0.13, 0.094, 0.127);
        orb(face, black, 0, -0.112, 0.142, 0.037, 0.007, 0.008);
      }
      let leg = group(root, side * 0.101, 0.887, 0);
      limbs.push(leg);
      beam(leg, body, [0, 0.058, 0], [0, -0.415, 0.036], 0.091, 0.074);
      beam(leg, body, [0, -0.41, 0.036], [0.01, -0.806, 0], 0.068, 0.041);
      orb(leg, black, 0, -0.819, 0.053, 0.071, 0.068, 0.132);
      let arm = group(torso, side * 0.246, 1.48, 0.081);
      limbs.push(arm);
      let len = horror ? 1.49 : 1;
      beam(arm, dress, [0, 0.013, 0], [side * 0.101, -0.318 * len, 0.051], 0.092, 0.049);
      orb(arm, dress, 0, 0, 0, 0.086, 0.093, 0.109);
      beam(
        arm,
        horror ? skin : dress,
        [side * 0.101, -0.318 * len, 0.051],
        [side * 0.077, -0.617 * len, 0.169],
        0.052,
        0.027,
      );
      orb(arm, skin, side * 0.077, -0.657 * len, 0.193, 0.042, 0.073, 0.044);
      if (horror)
        for (let k = -2; k <= 2; k++)
          curve(
            arm,
            skin,
            [
              [side * 0.077 + k * 0.012, -0.986, 0.21],
              [side * 0.078 + k * 0.021, -1.104, 0.224],
              [side * 0.064 + k * 0.022, -1.174 + Math.abs(k) * 0.011, 0.277],
            ],
            0.008,
          );
    }
    if (horror) {
      root.scale.setScalar(1.182);
      orb(face, black, 0, 0.087, -0.024, 0.148, 0.116, 0.158);
      face.rotation.z = 0.29;
    } else {
      box(torso, mah, 0, 1.21, -0.157, 0.336, 0.426, 0.201, 0, 0.047);
      box(torso, oak, 0, 1.324, -0.26, 0.318, 0.119, 0.034, 0, 0.017);
    }
    return {
      root,
      pose(t, speed) {
        const a = Math.sin(t * (horror ? 5 : 8)) * speed;
        torso.rotation.z = 0.021 * Math.sin(t * 2.5);
        torso.position.y = Math.abs(a) * 0.037 + 0.008 * Math.sin(t * 3);
        face.rotation.y = Math.sin(t * 1.65) * 0.29;
        limbs.forEach(
          (o, i) =>
            (o.rotation.x =
              a * (i < 2 ? 1 : -1) * (i % 2 ? 0.29 : -0.45) - (i % 2 && horror ? 0.15 : 0)),
        );
      },
    };
  }
  const stalker = figure(true),
    guests = new Map();
  const decoy = toggles.wind0.clone();
  scene.add(decoy);
  decoy.children.at(-1).visible = false;
  const keyRing = group(toggles.safe, 0, 0.011, -0.172);
  mesh(keyRing, new T.TorusGeometry(0.045, 0.009, 8, 32), gold, 0, 0.035, 0);
  box(keyRing, gold, 0, -0.08, 0, 0.016, 0.15, 0.019);
  box(keyRing, gold, 0.022, -0.143, 0, 0.039, 0.025, 0.018);
  const ap = group(floors[0], 0, 0, 6.016);
  plane(ap, basic(0xffe9bc, 4), 0, 1.14, 0, 1.44, 2.29, pi);
  ap.visible = false;
  const endLight = new T.PointLight(0xffc593, 0, 6);
  scene.add(endLight);
  endLight.position.set(0, 1.44, 5.95);

  return {
    scene,
    cam,
    held,
    spot,
    update(t, dt, p, state, players, menu, quality) {
      let eye = cam.position;
      for (let f = 0; f < 3; f++) floors[f].visible = menu ? f === 0 : Math.abs(f - p.f) <= 1;
      dustObj.position.set(
        Math.sin(t * 0.15) * 0.14,
        Math.sin(t * 0.24) * 0.115,
        Math.cos(t * 0.11) * 0.18,
      );
      for (let d of doors) {
        let o = leaves[d.i],
          open = menu ? true : state.open[d.i];
        let angle = -R + (open ? 1.38 : 0.126) * d.sign;
        o.rotation.y = menu ? angle : T.MathUtils.damp(o.rotation.y, angle, 9, dt);
      }
      ap.visible = state.won;
      ap.scale.x = state.won ? Math.min(1, ap.scale.x + dt * 2) : 0.001;
      ap.position.x = -0.718 + 0.718 * ap.scale.x;
      endLight.intensity = state.won ? ap.scale.x * 11 : 0;
      entrance.rotation.y = state.won ? pi - 1.46 * ap.scale.x : pi;
      decoy.visible = !!state.decoy;
      if (state.decoy) {
        let d = state.decoy;
        decoy.position.set(d.x, altitude(d) + 0.079, d.z);
        decoy.rotation.z = state.time > d.start ? 0.043 * Math.sin(t * 37) : 0;
      }
      // Puzzle flags are authoritative. Each client animates the mechanical response locally.
      safeTravel = state.key ? Math.min(1, safeTravel + dt * 0.92) : 0;
      safeWheel.rotation.z = -2.45 * T.MathUtils.smoothstep(safeTravel, 0, 0.23);
      safeHinge.rotation.y = -1.76 * T.MathUtils.smoothstep(safeTravel, 0.17, 0.72);
      const collect = T.MathUtils.smoothstep(safeTravel, 0.6, 1);
      keyRing.position.set(0, 0.011 + collect * 0.093, -0.172 + collect * 0.59);
      keyRing.visible = collect < 1;
      keyRing.scale.setScalar(1 - T.MathUtils.smoothstep(collect, 0.46, 1));
      for (const h of breakerHandles)
        h.position.y = T.MathUtils.damp(h.position.y, state.power ? 0.048 : -0.046, 16, dt);
      for (let [id, o] of Object.entries(toggles))
        o.visible = menu || !(state.taken.includes(id) || (id === 'torch' && p.torch));
      for (let o of sparks) {
        o.rotation.y = t * 2.4;
        o.scale.setScalar(0.89 + Math.sin(4 * t) * 0.24);
        const it = o.userData.item;
        o.visible =
          !menu &&
          !(
            (it.type === 'mark' && state.marks[it.i]) ||
            (it.type === 'box' && state.power) ||
            (it.type === 'safe' && state.key)
          );
      }
      emblems[0].material = state.power ? pale : scarlet;
      emblems[1].material = state.key ? pale : scarlet;
      wreck.visible = state.collapse;
      if (wreck.visible) wreck.position.y = Math.max(0, wreck.position.y - dt * 4);
      else wreck.position.y = 1.28;
      for (let l of sources) {
        let v = l.pos;
        l.score =
          (eye.distanceToSquared(v) / l.p) * (menu && l.z < -5 ? 0.075 : 1) +
          (menu && Math.abs(l.x) > 1.35 ? 8 : 0) +
          (Math.abs(eye.y - v.y) > 2.52 ? 9 : 0);
      }
      sources.sort((a, b) => a.score - b.score);
      pool.forEach((light, i) => {
        let l = sources[i],
          m = 0.985 + 0.016 * Math.sin(t * 8 + l.x);
        if ((l.z < 0 || state.power) && Math.sin(t * 2.57 + l.z) > 0.946) m *= 0.6 + rand() * 0.43;
        light.position.copy(l.pos);
        light.color.set(l.c);
        light.intensity =
          l.p *
          m *
          (menu && l.z > 0 ? 0.55 : menu && l.z < -5 ? 1.58 : 1) *
          (l.f !== p.f && !menu ? 0.5 : 1);
      });
      held.visible = !menu && p.torch;
      spot.intensity = p.light ? 21 * (p.charge < 10 && rand() > 0.86 ? 0.32 : 1) : 0;
      spot.castShadow = quality > 0;
      spot.shadow.autoUpdate = !!p.light;
      glow.intensity = menu ? 0 : p.light ? 0.41 : 0.104;
      let m = state.monster;
      stalker.root.visible = !!m || menu;
      if (menu) {
        stalker.root.position.set(0.21, 0, -4.21);
        stalker.root.rotation.y = -0.09;
        stalker.pose(t * 0.38, 0);
      } else if (m) {
        let goal = new V(m.x, altitude(m), m.z);
        stalker.root.position.lerp(
          goal,
          stalker.root.position.distanceTo(goal) > 1 ? 1 : 1 - Math.exp(-dt * 20),
        );
        stalker.root.rotation.y = m.yaw;
        stalker.pose(t * (m.mode === 'pursue' ? 1.7 : 1), m.mode === 'search' ? 0.16 : 1);
      }
      for (let [id, o] of guests) {
        o.root.visible = false;
        if (!players[id]) {
          scene.remove(o.root);
          guests.delete(id);
        }
      }
      let nextLamp = 0;
      for (const lamp of remoteLamps) lamp.intensity = 0;
      for (let guest of Object.values(players))
        if (guest.id !== p.id && !guest.dead && !menu) {
          let o = guests.get(guest.id);
          if (!o) {
            o = figure(false);
            guests.set(guest.id, o);
            o.root.position.set(guest.x, altitude(guest), guest.z);
          }
          o.root.visible = cam.position.distanceTo(o.root.position.clone().add(new V(0, 1.5, 0))) > 0.42;
          o.root.position.lerp(
            new V(guest.x, altitude(guest) + guest.foot, guest.z),
            1 - Math.exp(-20 * dt),
          );
          o.root.scale.y = guest.crouch ? 0.61 : 1;
          o.root.rotation.y = guest.yaw + pi;
          o.pose(t, Math.min(guest.speed / 2, 1));
          if (guest.light) {
            const lamp = remoteLamps[nextLamp++];
            lamp.position
              .copy(o.root.position)
              .add(
                new V(
                  -Math.sin(guest.yaw) * 0.67,
                  guest.crouch ? 0.78 : 1.17,
                  -Math.cos(guest.yaw) * 0.67,
                ),
              );
            lamp.intensity = 2.2;
          }
        }
    },
  };
}
