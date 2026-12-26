import * as T from 'three';
import { altitude, line, onStair, wardrobes, zoneOf } from './plan.js';
import { clamp } from './house.js';

// One loaded mesh, three independent bone palettes. Names are repainted into
// fixed-size textures, not rebuilt whenever a player leaves or reconnects.
function instance(source, flashlight, smudge) {
  const root = source.clone(),
    bones = {},
    skinned = [],
    pack = [];
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) skinned.push(o);
    if (o.userData.equipment) pack.push(o);
  });
  const { bones: original, boneInverses } = skinned[0].skeleton;
  const rig = new T.Skeleton(
    original.map((b) => bones[b.name]),
    boneInverses,
  );
  for (const o of skinned) {
    o.bind(rig, o.bindMatrix);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
  }
  const shadow = new T.Mesh(new T.PlaneGeometry(1.13, 0.87), smudge);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.035;
  shadow.renderOrder = 2;
  root.add(shadow);
  const torch = flashlight.clone();
  bones.GloveR.add(torch);
  torch.position.set(0.027, -0.09, 0.039);
  torch.rotation.x = Math.PI * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 88;
  const ctx = canvas.getContext('2d'),
    map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const tag = new T.Sprite(
    new T.SpriteMaterial({ map, depthWrite: false, fog: false, color: new T.Color(1.5, 1.39, 1.2) }),
  );
  root.add(tag);
  const dst = new T.Vector3(),
    head = new T.Vector3();
  let walk = 0,
    bend = 0,
    stride = 0,
    turn = 0,
    aim = 0,
    owner;
  return {
    root,
    update(g, cam, t, dt, state, visibleName) {
      const fresh = g.id !== owner;
      if (fresh) {
        owner = g.id;
        ctx.clearRect(0, 0, 512, 88);
        ctx.font = 'bold 50px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(8,5,4,.83)';
        ctx.fillStyle = '#fff9ef';
        ctx.strokeText(g.name, 256, 44, 490);
        ctx.fillText(g.name, 256, 44, 490);
        map.needsUpdate = true;
        turn = g.yaw + Math.PI;
        bend = +g.crouch;
        walk = 0;
        aim = +g.torch;
      }
      const damp = (a, b) => T.MathUtils.damp(a, b, 13, dt);
      dst.set(g.x, altitude(g) + g.foot, g.z);
      shadow.visible = !onStair(g) && g.foot < 0.05;
      if (g.dragAt != null) {
        const closet = wardrobes.find((o) => o.id === g.dragFrom);
        const pull = T.MathUtils.smoothstep(state.time - g.dragAt, 0.08, 0.48);
        dst.x = T.MathUtils.lerp(closet.cx, g.x, pull);
        dst.z = T.MathUtils.lerp(closet.cz, g.z, pull);
      }
      // Remote poses are already interpolated on the snapshot timeline.
      root.position.copy(dst);
      const delta = g.yaw + Math.PI - turn;
      turn += damp(0, Math.atan2(Math.sin(delta), Math.cos(delta)));
      root.rotation.y = turn;
      bend = damp(bend, +g.crouch);
      walk = damp(walk, clamp(g.speed / 1.7, 0, 1));
      aim = damp(aim, +g.torch);
      torch.visible = g.torch;
      for (const part of pack) part.visible = g.backpack;
      stride += dt * (4.4 + g.speed * 1.61);
      const run = clamp((g.speed - 2.3) / 2, 0, 1),
        jump = clamp(g.foot * 2, 0, 1),
        flinch = clamp(1 - (state.time - g.hurtAt) * 2.6, 0, 1),
        grabbed = g.dragAt != null ? T.MathUtils.smoothstep(state.time - g.dragAt, 0, 0.65) : 0,
        height =
          0.916 -
          0.437 * bend -
          0.038 * run -
          0.032 * walk * Math.abs(Math.sin(stride)) -
          0.043 * flinch,
        depth = -0.164 * bend - 0.045 * run;
      const { Hips, Spine, Neck } = bones;
      Hips.position.set(0.018 * walk * Math.cos(stride), height, depth);
      Spine.rotation.set(
        0.045 + 0.41 * bend + 0.17 * run + flinch * 0.29 - grabbed * 0.42 + 0.01 * Math.sin(t * 2),
        -0.12 * walk * Math.sin(stride),
        0.033 * walk * Math.cos(stride),
      );
      Neck.rotation.set(
        -clamp(g.pitch, -0.59, 0.57) - Spine.rotation.x + 0.08,
        clamp(Math.sin(delta), -0.56, 0.56),
        -0.04 * Math.sin(t),
      );
      for (const [side, suffix] of [
        [1, 'L'],
        [-1, 'R'],
      ]) {
        // Solve the hip and knee against a walking foot target. A crouch moves
        // the pelvis back while the boots keep their volume and plant on the floor.
        const phase = side * Math.sin(stride) * walk,
          lift =
            Math.max(0, side * Math.cos(stride)) * walk * (0.1 + 0.13 * run) +
            jump * (0.14 + side * 0.05),
          y = height - 0.08 - lift,
          z = phase * (0.26 + 0.085 * run - 0.11 * bend) - depth + side * 0.075 * bend,
          angle = Math.acos(clamp(Math.hypot(y, z) / 0.847, 0.03, 1)),
          thigh = -Math.atan2(z, y) - angle + 0.059,
          knee = angle * 2 - 0.118;
        bones['Thigh' + suffix].rotation.set(thigh, side * 0.12 * bend, side * (0.026 + 0.16 * bend));
        bones['Knee' + suffix].rotation.x = knee;
        bones['Boot' + suffix].rotation.x = -(thigh + knee) + lift * 1.1;
        const arm = bones['Arm' + suffix],
          elbow = bones['Elbow' + suffix],
          holding = side < 0 ? aim : 0;
        arm.rotation.set(
          0.13 +
            phase * (0.37 + run * 0.19) * (1 - holding) -
            0.51 * bend -
            0.53 * holding -
            0.7 * grabbed,
          side * 0.12,
          side * (0.025 + 0.07 * run + 0.22 * bend),
        );
        elbow.rotation.x = -0.21 - 0.49 * run - 0.14 * walk - 0.19 * bend - 0.45 * grabbed;
        if (holding)
          elbow.rotation.x = T.MathUtils.lerp(
            elbow.rotation.x,
            -1.55 - arm.rotation.x - Spine.rotation.x - 0.7 * g.pitch,
            holding,
          );
        bones['Glove' + suffix].rotation.x = -0.09;
      }
      Neck.getWorldPosition(head);
      const d = cam.position.distanceTo(head);
      root.visible = d > 0.43;
      tag.visible = visibleName && d < 12;
      if (tag.visible) {
        tag.position.copy(root.worldToLocal(head)).y += 0.41;
        const size = clamp(0.056 * d, 0.063, 0.43);
        tag.scale.set((size * 512) / 88, size, 1);
      }
    },
  };
}
export function teamRenderer(scene, source, torch, cloth, weave, smudge, lamps) {
  const textured = new Set();
  source.traverse((o) => {
    if (!o.isSkinnedMesh || o.material.name !== 'Canvas' || textured.has(o.material)) return;
    textured.add(o.material);
    o.material.map = weave;
    o.material.color.multiplyScalar(1.5);
    o.material.normalMap = cloth.normalMap;
    o.material.normalScale.set(0.53, 0.53);
    o.material.roughnessMap = cloth.roughnessMap;
    o.material.roughness = 1;
  });
  const pool = lamps.map(() => {
    const actor = instance(source, torch, smudge);
    scene.add(actor.root);
    return actor;
  });
  return (cam, p, players, state, t, dt) => {
    let i = 0;
    for (const g of Object.values(players)) {
      if (g.id === p.id || g.dead || g.hidden || i >= pool.length) continue;
      const actor = pool[i],
        lamp = lamps[i++];
      actor.update(
        g,
        cam,
        t,
        dt,
        state,
        line(p, g, state) || !!(onStair(g) && onStair(g) === onStair(p)),
      );
      lamp.position.copy(actor.root.position);
      lamp.position.x -= Math.sin(g.yaw) * 0.67;
      lamp.position.y += g.crouch ? 0.78 : 1.17;
      lamp.position.z -= Math.cos(g.yaw) * 0.67;
      lamp.intensity = g.light && zoneOf(g) === zoneOf(p) && line(p, g, state) ? 1.62 : 0;
    }
    for (; i < pool.length; i++) {
      pool[i].root.visible = false;
      lamps[i].intensity = 0;
    }
  };
}
