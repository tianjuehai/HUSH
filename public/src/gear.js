// Stable positions: consumables never stack or reorder when another item is used.
export const BASE_SLOTS = 6,
  BONUS_SLOTS = 4,
  BATTERY_SECONDS = 120;
export const gear = {
  torch: { name: '手电筒', verb: 'flash', hint: '开关' },
  cell: { name: '备用电池', verb: 'battery', hint: '换电池' },
  wind: { name: '发条响器', verb: 'wind', hint: '放置' },
  calm: { name: '镇静剂', verb: 'calm', hint: '恢复 40 SAN' },
  heal: { name: '急救药', verb: 'heal', hint: '恢复 1 格生命' },
  stun: { name: '震荡器', verb: 'stun', hint: '3 米内眩晕 5 秒' },
};
export function newSlots() {
  const slots = Array(BASE_SLOTS).fill(null);
  slots[1] = 'cell';
  return slots;
}
// Return the displayed slot number, or zero when the item cannot be stored.
export function store(p, kind) {
  let index = Object.keys(gear).indexOf(kind);
  if (index < 0 || (kind === 'torch' && p.torch)) return 0;
  if (p.slots[index]) index = p.slots.indexOf(null);
  if (index < 0) return 0;
  p.slots[index] = kind;
  return index + 1;
}
export function consume(p, kind) {
  const slot = p.slots[p.selected] === kind ? p.selected : p.slots.indexOf(kind);
  if (slot < 0) return false;
  p.slots[slot] = null;
  return true;
}
