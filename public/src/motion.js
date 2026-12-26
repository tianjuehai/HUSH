import { clamp, dist, move } from './house.js';
import { blocked } from './plan.js';

// Predict only our own motion. State, inventory, sound and interactions always
// come from the server. Times here are local monotonic seconds, not wall clocks.
const MAX_LEAD = 0.3;
export class LocalMotion {
  constructor() {
    this.sequence = 0;
    this.clear();
  }
  clear() {
    this.commands = [];
    this.base = null;
    this.offset = null;
  }
  record(input, at) {
    const seq = ++this.sequence;
    this.commands.push({ ...input, at, seq });
    if (this.commands.length > 64) this.commands.shift();
    return seq;
  }
  receive(player, state, now, reset = false) {
    if (reset) this.clear();
    if (player.hidden || player.dead || player.dragAt != null || state.won || state.lost) {
      this.clear();
      return;
    }
    // Evaluate both trajectories at the SAME instant. Smooth only the error,
    // not each new 20 Hz position. This preserves velocity between packets.
    const before = this.sample(now);
    // A server input timeout clears the previous held key. Keep only new
    // input still in transit, never an old jump or a stale run command.
    if (!player.ack && this.base?.ack)
      this.commands = this.commands.filter((c) => c.at > now - MAX_LEAD);
    const index = this.commands.findIndex((c) => c.seq === player.ack);
    if (index >= 0) this.commands.splice(0, index);
    const ack = index >= 0 ? this.commands[0] : null;
    const start = ack ? ack.at + (player.heldMs ?? 0) / 1000 : (this.commands[0]?.at ?? now);
    this.base = { player, state, ack, at: now, start: clamp(start, now - MAX_LEAD, now) };
    this.offset = null;
    if (!before) return;
    const after = this.sample(now);
    if (dist(before, after) < 0.75 && Math.abs(before.foot - after.foot) < 0.55) {
      this.offset = { x: before.x - after.x, z: before.z - after.z, foot: before.foot - after.foot };
    }
  }
  sample(now) {
    if (!this.base) return null;
    const { player, state, ack, start, at } = this.base;
    const p = { ...player };
    // Replay held input from the acknowledged tick, then any unacknowledged
    // changes. Jump is an edge: never repeat it after it has been consumed.
    const until = Math.min(now, at + MAX_LEAD);
    let t = start,
      command = ack,
      jump = false;
    for (let i = ack === this.commands[0] ? 1 : 0; t < until; i++) {
      const next = this.commands[i],
        end = next ? Math.min(until, next.at) : until;
      if (command) {
        p.yaw = command.yaw;
        while (end - t > 1e-7) {
          const step = Math.min(end - t, 1 / 60);
          move(p, command, step, state, jump);
          jump = false;
          t += step;
        }
      }
      t = Math.max(t, end);
      command = next;
      jump ||= !!next?.jump;
    }
    if (this.offset) {
      const blend = Math.exp(-10 * Math.max(0, now - at));
      const x = p.x + this.offset.x * blend,
        z = p.z + this.offset.z * blend;
      if (!blocked(p.f, x, z, state, p.crouch, p.foot)) {
        p.x = x;
        p.z = z;
      }
      p.foot = Math.max(0, p.foot + this.offset.foot * blend);
    }
    return p;
  }
}

// Interpolate remote poses in simulation time. Keep gameplay flags from the
// latest packet, and never interpolate through a ladder, death or wardrobe.
function pose(current, a, b, u) {
  if (
    !current ||
    !a ||
    !b ||
    current.dead ||
    current.hidden ||
    current.dragAt != null ||
    a.hidden ||
    b.hidden ||
    a.dragAt != null ||
    b.dragAt != null ||
    a.offline ||
    current.offline ||
    dist(a, b) > 0.85 ||
    dist(b, current) > 1.6
  )
    return current;
  const mix = (x, y) => x + (y - x) * u;
  const delta = b.yaw - a.yaw;
  const result = {
    ...current,
    x: mix(a.x, b.x),
    z: mix(a.z, b.z),
    f: u < 0.5 ? a.f : b.f,
    yaw: a.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * u,
  };
  if (current.id) {
    result.foot = mix(a.foot, b.foot);
    result.pitch = mix(a.pitch, b.pitch);
    result.speed = mix(a.speed, b.speed);
  }
  return result;
}
export class RemoteMotion {
  frames = [];
  receive(players, state, reset = false) {
    const last = this.frames.at(-1);
    if (reset || !last || state.time < last.time || state.time - last.time > 0.25) {
      this.frames = [];
      this.time = state.time - 0.085;
    } else if (state.time === last.time) return;
    this.frames.push({ time: state.time, players, monster: state.monster });
    if (this.frames.length > 8) this.frames.shift();
  }
  sample(dt, id, players, state) {
    const frames = this.frames;
    if (!frames.length) return { players, state };
    const gap = state.time - this.time;
    this.time = Math.min(
      state.time,
      Math.max(state.time - 0.16, this.time + dt * clamp(1 + (gap - 0.06) * 1.5, 0.92, 1.08)),
    );
    while (frames.length > 2 && frames[1].time <= this.time) frames.shift();
    if (frames.length < 2) return { players, state };
    const [a, b] = frames,
      u = clamp((this.time - a.time) / (b.time - a.time), 0, 1);
    const team = { ...players };
    for (const key in team)
      if (key !== id) team[key] = pose(team[key], a.players[key], b.players[key], u);
    const m = state.monster;
    // Never replay old chase frames after a stun or a forced extraction.
    const monster =
      m?.mode === 'stunned' ||
      m?.mode === 'extract' ||
      a.monster?.mode === 'stunned' ||
      b.monster?.mode === 'extract'
        ? m
        : pose(m, a.monster, b.monster, u);
    return { players: team, state: monster === m ? state : { ...state, monster } };
  }
}
