import * as T from 'three';
import { makeWorld } from './world.js';
import { createRenderer } from './render.js';
import {
  House,
  clamp,
  dist,
  goal,
  newPlayer,
  MAX_HP,
  MAX_SAN,
  SAN_DAMAGE_SECONDS,
  lighting,
} from './house.js';
import { altitude, room, items, doors, line, H, onStair, atDoors, wardrobes, inReach } from './plan.js';
import { AudioScene } from './sound.js';
import { $, all, show, text, icon, panel, guide, options, prefs, journal, inventory } from './ui.js';
const canvas = $('#game'),
  audio = new AudioScene(),
  keys = new Set(),
  demo = new House().state;
let reconnectTimer,
  connectionTimeout,
  resumeKey = '',
  disconnectedAt = 0,
  lostGraphics = false;
let app,
  world,
  mode = 'title',
  view = '',
  ws,
  id = '',
  code = '',
  solo = true,
  s = demo,
  players = {},
  player = newPlayer('', ''),
  focus = null,
  ended = false,
  muted = false,
  drag = false;
let yaw = 0,
  pitch = -0.116,
  sway = 0,
  lift = 0,
  dx = 0,
  dy = 0,
  shake = 0,
  landing = 0,
  bob = 0,
  stance = 1.59,
  velocity = 0,
  toastEnd = 0,
  select = 0;
let eye = new T.Vector3(),
  target = new T.Vector3(),
  look = new T.Vector3(),
  ray = new T.Vector3();
const damp = T.MathUtils.damp,
  now = () => performance.now() * 0.001;
function soundStart() {
  audio.start();
  audio.setVolume(muted ? 0 : prefs.volume / 100);
}
function resize() {
  if (!world) return;
  app.size(prefs.quality);
  world.cam.aspect = innerWidth / innerHeight;
  world.cam.updateProjectionMatrix();
}
function settings(back) {
  view = 'settings';
  options(back, (key) => {
    if (key === 'quality') resize();
    if (key === 'volume') {
      muted = false;
      $('#sound').innerHTML = icon('volume');
      soundStart();
    }
  });
}
function controls(back) {
  view = 'guide';
  guide(back);
}
function send(data) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
const act = (verb, arg) => send({ op: 'act', verb, arg });
function flush() {
  keys.clear();
  drag = false;
  if (id) sendInput();
}
function sendInput(jump = false) {
  if (mode !== 'play' || ended || !id || player.dead || player.hidden || player.dragAt != null) return;
  const k = (key) => Number(keys.has(key));
  send({
    op: 'input',
    fw: k('KeyW') - k('KeyS'),
    rt: k('KeyD') - k('KeyA'),
    run: k('ShiftLeft') || k('ShiftRight'),
    crouch: k('ControlLeft') || k('ControlRight') || k('KeyC'),
    jump,
    yaw,
    pitch,
  });
}
setInterval(sendInput, 1000 / 40);
function release() {
  if (document.pointerLockElement) document.exitPointerLock();
}
function lock() {
  try {
    canvas.focus();
    canvas.requestPointerLock()?.catch(() => {
      show('#pointer', mode === 'play' && !view);
    });
  } catch {
    show('#pointer');
  }
}
function clearPanel() {
  view = '';
  show('#overlay', false);
  $('#dialog').replaceChildren();
}
function title() {
  document.activeElement?.blur();
  clearTimeout(reconnectTimer);
  clearTimeout(connectionTimeout);
  resumeKey = '';
  disconnectedAt = 0;
  mode = 'title';
  ended = false;
  id = '';
  players = {};
  s = demo;
  player = newPlayer('', '');
  if (ws) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.close(1000);
    ws = null;
  }
  release();
  clearPanel();
  flush();
  show('#main');
  show('#footer');
  show('#hud', false);
  $('#shade').style.opacity = 1;
  show('#pointer', false);
  $('#toast').style.opacity = 0;
  toastEnd = 0;
  shake = landing = sway = lift = 0;
  focus = null;
}
function flash(kind = 'on') {
  const o = $('#fade');
  o.className = kind;
  requestAnimationFrame(() => requestAnimationFrame(() => (o.className = '')));
}
function note(t, sec = 3.2) {
  text('#toast', t);
  $('#toast').style.opacity = 1;
  toastEnd = now() + sec;
}
function openModal(which) {
  view = which;
  flush();
  send({ op: 'pause', value: true });
  release();
  show('#pointer', false);
  show('#hud', false);
}
function resume() {
  if (ended) return;
  clearPanel();
  show('#hud');
  send({ op: 'pause', value: false });
  lock();
  soundStart();
}
function pause() {
  if (mode !== 'play' || ended) return;
  openModal('pause');
  panel(
    solo ? '暂停' : '暂离操作',
    solo ? 'PAUSED' : 'ROOM  /  ' + code,
    solo ? '' : '<p>联机房间持续运行，留意附近的声音。</p>',
    [
      ['继续游戏', resume],
      ['游戏设置', () => settings(pause)],
      ['操作指南', () => controls(pause)],
      ['返回主菜单', title],
    ],
  );
}
function read() {
  openModal('letter');
  panel('父亲的遗书', 'JOURNAL', journal(s), [['收起遗书', resume]]);
}
function warn() {
  openModal('confirm');
  panel(
    '合上电闸',
    'WARNING',
    '<p>电闸会惊醒楼下的东西，二楼楼梯间的门也撑不了多久了。它看不清你，但能听到奔跑和开门声。</p><p>合闸后有 <b>8 秒</b> 可以离开。准备好了吗？</p>',
    [
      [
        '装入保险丝并合闸',
        () => {
          resume();
          act('use', { id: 'box', confirm: true });
        },
      ],
      ['暂时离开', resume],
    ],
  );
}
function dial() {
  openModal('dial');
  panel(
    '钟房保险柜',
    'III　/　II　/　I',
    '<p>钟倒着走。按楼层从高到低，输入三位数字。</p><p>父亲　' +
      (s.marks[0] || '？') +
      '　 守夜人　' +
      (s.marks[1] || '？') +
      '　 祖父　' +
      (s.marks[2] || '？') +
      '</p><input class="keypad" aria-label="三位密码" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="···">',
    [
      ['转动锁舌', submit],
      ['离开', resume],
    ],
  );
  const input = $('.keypad');
  input.focus();
  input.oninput = () => (input.value = input.value.replace(/\D/g, ''));
  input.onkeydown = (e) => {
    if (e.key === 'Enter') submit();
  };
  function submit() {
    let code = input.value;
    if (code.length !== 3) return text('#error', '请输入三位数字');
    resume();
    act('use', { id: 'safe', code });
  }
}
function lobby() {
  view = 'lobby';
  show('#main', false);
  panel(
    '多人联机',
    'CO-OP   /   1 – 4',
    '<label>你的名字<input id="nickname" placeholder="访客" maxlength="12" autocomplete="off"></label><label>房间号<input id="code" inputmode="numeric" maxlength="5" placeholder="加入时填写" autocomplete="off"></label><p>创建房间后，将屏幕右上角的五位房间号告诉连接同一服务器的队友。线索、钥匙和机关由全队共享。</p>',
    [
      ['创建房间', () => join(false)],
      [
        '加入房间',
        () => {
          let c = $('#code').value.trim();
          if (!/^\d{5}$/.test(c)) return text('#error', '请填写五位房间号');
          join(false, c);
        },
      ],
      ['返回', title],
    ],
  );
  $('#nickname').value = localStorage.hushName || '';
}
function join(single, joinCode = '') {
  const name = $('#nickname')?.value.trim() || localStorage.hushName || '';
  localStorage.hushName = name;
  solo = single;
  if (ws) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.close(1000);
  }
  soundStart();
  clearPanel();
  show('#footer', false);
  show('#main', false);
  mode = 'joining';
  ended = false;
  id = '';
  flush();
  lock();
  connect(joinCode, name);
}
function connect(joinCode, name) {
  const retry = !!resumeKey;
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/house');
  const socket = ws;
  connectionTimeout = setTimeout(() => {
    if (ws === socket) socket.close();
  }, 5000);
  ws.onopen = () => send({ op: 'join', solo, code: joinCode, name, id, resume: resumeKey });
  ws.onclose = () => {
    clearTimeout(connectionTimeout);
    if (ended || socket !== ws) return;
    if (!solo && resumeKey) {
      disconnectedAt ||= performance.now();
      if (performance.now() - disconnectedAt < 13000) {
        flush();
        note('网络中断，正在恢复房间…', 14);
        reconnectTimer = setTimeout(() => connect(code, name), 650);
        return;
      }
    }
    title();
    view = 'fail';
    panel('连接已断开', 'OFFLINE', '<p>请确认运行游戏的主机与当前设备保持连接。</p>', [
      ['返回主菜单', title],
    ]);
  };
  ws.onmessage = ({ data }) => {
    if (socket !== ws) return;
    let m = JSON.parse(data);
    if (m.error) {
      title();
      lobby();
      text('#error', m.error);
      return;
    }
    if (m.id) {
      clearTimeout(connectionTimeout);
      resumeKey = m.resume;
      disconnectedAt = 0;
      if (retry) note('已重新连接', 2);
      id = m.id;
      code = m.code;
      return;
    }
    if (!m.s || !m.players[id]) return;
    if (!m.s.lit || !m.s.searched) {
      title();
      view = 'fail';
      panel('服务版本不匹配', 'HUSH', '<p>请先重启《寂宅》游戏服务，再刷新页面进入新版房间。</p>', [
        ['返回主菜单', title],
      ]);
      return;
    }
    const start = mode === 'joining';
    s = m.s;
    players = m.players;
    const prior = player.hidden;
    player = players[id];
    if (prior !== player.hidden) {
      flush();
      yaw = player.yaw;
      pitch = player.pitch;
      focus = null;
      if (player.hidden) flash();
    }
    if (start) {
      mode = 'play';
      show('#hud');
      show('#pointer', !document.pointerLockElement);
      $('#shade').style.opacity = 0;
      yaw = player.yaw;
      pitch = -0.13;
      stance = 1.59;
      eye.set(player.x, stance, player.z);
      flash();
      note('E 搜索抽屉、操作门边开关　·　J 查阅遗书', 4);
    }
    for (let e of m.events) if (!e.to || e.to === id) event(e);
    if ((s.won || s.lost) && !ended) finish();
    else if (player.dead && !ended && ['dial', 'letter', 'confirm'].includes(view)) resumeSpectate();
  };
}
function resumeSpectate() {
  clearPanel();
  show('#hud');
  note(player.cause === 'dark' ? '你没能熬过黑暗，正在旁观队友' : '你被捉住了，正在旁观队友', 5);
}
function finish() {
  ended = true;
  view = 'ending';
  release();
  show('#hud', false);
  const lastSocket = ws;
  setTimeout(
    () => {
      if (ws !== lastSocket || mode !== 'play') return;
      showResult();
    },
    s.won ? 870 : 330,
  );
}
function showResult() {
  openModal('end');
  const darkness = player.cause === 'dark';
  let t = Math.floor(s.time),
    alive = Object.values(players).filter((p) => !p.dead).length;
  panel(
    s.won ? '逃离寂宅' : darkness ? '迷失在黑暗中' : '你被听见了',
    s.won ? 'DAYBREAK' : darkness ? 'BLACKOUT' : 'SILENCE',
    `<p style="text-align:center">${s.won ? '正门终于开了。钟声停在身后。' : darkness ? '理智耗尽了。下次试试门边的开关。' : '它记住了最后一次脚步声。'}<br>用时 ${Math.floor(t / 60)} 分 ${t % 60} 秒　·　生还 ${alive} 人</p>`,
    [
      [
        solo ? '重新开始' : '返回联机大厅',
        () => {
          title();
          if (solo) join(true);
          else lobby();
        },
      ],
      ['返回主菜单', title],
    ],
  );
}
function spatial(pos) {
  if (!pos) return [1, 0];
  const listener = player.dead ? Object.values(players).find((p) => !p.dead) || player : player;
  const angle = listener === player ? yaw : listener.yaw;
  const d = dist(listener, pos),
    a = pos.x - listener.x,
    b = pos.z - listener.z;
  return [1 / (1 + d * d * 0.17), clamp((a * Math.cos(angle) - b * Math.sin(angle)) / (0.5 + d), -1, 1)];
}
function event(e) {
  let [v, b] = spatial(e.pos);
  if (e.kind === 'step') v *= e.pos?.quiet ? 0.24 : 1;
  audio.play(e.kind, v, b);
  if (e.text) note(e.text, e.kind === 'fall' ? 4 : 3.2);
  switch (e.kind) {
    case 'note':
      read();
      break;
    case 'confirm':
      warn();
      break;
    case 'dial':
      dial();
      break;
    case 'climb':
      yaw = player.yaw;
      pitch = player.pitch;
      eye.set(player.x, altitude(player) + stance, player.z);
      flash();
      break;
    case 'land':
      if (e.pos?.id === id) landing = 0.107;
      break;
    case 'breaker':
    case 'fall':
      shake = 1;
      break;
    case 'stun':
      if (v > 0.28) {
        shake = 0.48;
        flash('pulse');
      }
      break;
    case 'hurt':
      flash('wound');
      shake = 0.86;
      landing = 0.092;
      break;
    case 'drag':
      if (e.pos?.id === id) {
        shake = 1.5;
        flash('wound');
        note('它抓住了你', 1);
      }
      break;
    case 'death':
      flash('hit');
      resumeSpectate();
      break;
    case 'unlock':
      if (view === 'dial') resume();
      break;
  }
}
function interact(p) {
  if (p.hidden || p.dragAt != null) {
    focus = null;
    $('#cross').classList.remove('lit');
    const content = p.exposed ? '' : '<kbd>E</kbd>离开衣柜';
    if ($('#aim').innerHTML !== content) $('#aim').innerHTML = content;
    return;
  }
  const cam = world.cam;
  cam.getWorldDirection(look);
  let best = 0.69,
    found = null;
  for (let it of items) {
    if (it.f !== p.f || s.taken.includes(it.id) || (it.type === 'torch' && p.torch)) continue;
    let d = dist(p, it);
    if (d > 2.25) continue;
    const door = it.type === 'door',
      ladder = ['up', 'down'].includes(it.type);
    const wardrobe = it.type === 'wardrobe',
      plate = it.type === 'switch',
      search = it.type === 'search';
    if ((plate || search) && !inReach(p, it, s)) continue;
    if (wardrobe && (!atDoors(p, it) || p.foot > 0)) continue;
    if (!door && !ladder && !line(p, it, s, wardrobe)) continue;
    let h = it.f * H + it.y;
    ray.set(it.x, door || wardrobe ? eye.y : ladder && it.type === 'up' ? eye.y : h, it.z).sub(eye);
    let dot = ray.normalize().dot(look);
    if (search && ['desk', 'stand'].includes(it.furniture)) {
      for (const side of [-1, 1]) {
        const dx = side * (it.furniture === 'desk' ? 0.35 : 0.18);
        ray.set(it.x + dx * it.nz, h, it.z - dx * it.nx).sub(eye);
        dot = Math.max(dot, ray.normalize().dot(look));
      }
    }
    // A note and a drawer can be only 18 cm apart. For small items, the
    // direction of the crosshair must outweigh the distance to the handle.
    if ((plate && dot < 0.959) || (search && dot < 0.94)) continue;
    let score =
      dot - (ladder || door || wardrobe ? 0.047 : 0.005) * d + (door ? 0 : plate ? 0.105 : 0.067);
    if (dot > (door ? 0.46 : ladder ? 0.35 : 0.58) && score > best) {
      best = score;
      found = it;
    }
  }
  if (found !== focus) {
    focus = found;
    $('#cross').classList.toggle('lit', !!focus);
  }
  let label = focus?.name;
  if (focus?.type === 'door')
    label =
      (s.collapse && focus.i === 7 ? '通路坍塌' : s.open[focus.i] ? '关门' : '开门') +
      ' · ' +
      doors[focus.i].room;
  if (focus?.type === 'wardrobe' && Object.values(players).some((g) => g.hidden === focus.id))
    label = '衣柜已被占用';
  if (focus?.type === 'switch') label = (s.lit[focus.zone] ? '关灯' : '开灯') + ' · ' + room(focus);
  const searched = focus?.type === 'search' && s.searched[focus.i] != null;
  let content = searched ? '已搜过' : label ? '<kbd>E</kbd>' + label : '';
  if ($('#aim').innerHTML !== content) $('#aim').innerHTML = content;
}
let teamKey = '';
function teamHud() {
  const party = [player, ...Object.values(players).filter((g) => g.id !== id)];
  const key = party.map((g) => [g.id, g.hp, g.hidden, g.exposed, g.offline].join(':')).join('|');
  if (key === teamKey) return;
  teamKey = key;
  $('#party').replaceChildren(
    ...party.map((g) => {
      const row = document.createElement('div'),
        name = document.createElement('b'),
        status = document.createElement('small'),
        bar = document.createElement('div');
      row.className = g.dead ? 'dead' : g.hp === 1 ? 'critical' : '';
      name.textContent = g.id === id ? '自己' : g.name;
      status.textContent = g.dead
        ? '遇难'
        : g.exposed
          ? '被发现'
          : g.offline
            ? '断线'
            : g.hidden
              ? '躲藏中'
              : '';
      bar.setAttribute('aria-label', `生命 ${g.hp} / ${MAX_HP}`);
      for (let i = 0; i < MAX_HP; i++) {
        const piece = document.createElement('i');
        if (i < g.hp) piece.className = 'filled';
        bar.append(piece);
      }
      row.append(name, status, bar);
      return row;
    }),
  );
}
function hud(p) {
  teamHud();
  text('#place em', p.f + 1 + 'F');
  text('#room', onStair(p) ? '木楼梯' : room(p));
  text('#task', player.dead ? '正在旁观　' + p.name : goal(s, p));
  text('#network', solo ? '' : `房间  ${code}   ·   ${Object.keys(players).length}/4`);
  inventory(p, s);
  const light = lighting(p, s, players),
    dark = light === 'dark';
  const meter = $('#san');
  meter.dataset.light = light;
  meter.classList.toggle('critical', p.san <= 20);
  meter.style.setProperty('--san', `${(p.san / MAX_SAN) * 100}%`);
  text('#san b', String(p.san));
  text(
    '#san small',
    dark
      ? p.san
        ? '黑暗 −1/s'
        : `失血 ${Math.ceil(SAN_DAMAGE_SECONDS - p.darkTime)}s`
      : light === 'lit'
        ? p.san === MAX_SAN
          ? '明亮'
          : '明亮 +1/s'
        : light === 'torch'
          ? '手电稳定'
          : '队友照明',
  );
  const stunned = s.monster?.mode === 'stunned';
  show('#stunned', stunned);
  if (stunned) text('#stunned', `眩晕　${Math.ceil(s.monster.stunUntil - s.time)} s`);
  show('#charge', p.torch);
  text('#charge span', Math.ceil(p.charge) + '%');
  $('#noise').style.setProperty('--meter', Math.floor(100 * p.meter) + '%');
  $('#noise').style.color = p.meter > 0.7 ? '#d86c4d' : '#e5deca';
  if (now() > toastEnd) $('#toast').style.opacity = 0;
  if (!player.dead) interact(p);
  else text('#aim', '');
}
function menuSelect(i) {
  let list = all('nav button');
  select = (i + list.length) % list.length;
  list.forEach((b, n) => b.classList.toggle('current', n === select));
}
all('nav button').forEach((b, i) => {
  b.onpointerenter = () => {
    if (i !== select) audio.play('tick', 0.4);
    menuSelect(i);
  };
  b.onfocus = () => menuSelect(i);
});
$('#solo').onclick = () => join(true);
$('#multi').onclick = lobby;
$('#settings').onclick = () => settings(title);
$('#help').onclick = () => controls(title);
$('#screen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen()?.catch(() => {});
};
$('#sound').onclick = () => {
  muted = !muted;
  soundStart();
  $('#sound').innerHTML = icon(muted ? 'mute' : 'volume');
  if (!muted) audio.play('chime', 0.45);
};
document.addEventListener('pointerdown', () => soundStart(), { once: true });
window.addEventListener('resize', resize);
// Some desktop browsers reserve Ctrl+W before it ever reaches keydown.
// Ask before discarding an active co-op run; C is the shortcut-safe crouch key.
window.addEventListener('beforeunload', (e) => {
  if (mode === 'play' && !solo && !ended) {
    e.preventDefault();
    e.returnValue = true;
  }
});
canvas.onpointerdown = (e) => {
  if (mode === 'play' && !view) {
    drag = true;
    if (!document.pointerLockElement) lock();
  }
};
window.addEventListener('pointerup', () => (drag = false));
document.addEventListener('pointerlockchange', () => {
  let locked = !!document.pointerLockElement;
  show('#pointer', !locked && mode === 'play' && !view);
  if (!locked && mode === 'play' && !view && !ended) pause();
});
window.addEventListener('blur', () => {
  flush();
  if (mode === 'play' && !view && !ended) pause();
});
window.addEventListener('mousemove', (e) => {
  if (mode !== 'play' || view || ended || player.dead || (!document.pointerLockElement && !drag)) return;
  const scale = prefs.sensitivity * 0.000039;
  let x = clamp(e.movementX * scale, -0.55, 0.55),
    y = clamp(e.movementY * scale, -0.55, 0.55);
  yaw -= x;
  if (player.hidden) yaw = clamp(yaw, player.yaw - 0.79, player.yaw + 0.79);
  pitch = clamp(pitch - y, -1.435, 1.435);
  if (player.hidden) pitch = clamp(pitch, -0.43, 0.43);
  dx += x;
  dy += y;
  sway = clamp(sway + x, -0.31, 0.31);
  lift = clamp(lift + y, -0.28, 0.28);
});
window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (!$('#load').hidden) return;
  if (mode === 'title' && !view && $('#load').hidden) {
    if (['ArrowUp', 'ArrowDown'].includes(k)) {
      e.preventDefault();
      menuSelect(select + (k === 'ArrowUp' ? -1 : 1));
      return;
    }
    if (k === 'Enter' && document.activeElement.tagName !== 'BUTTON') {
      all('nav button')[select].click();
      return;
    }
  }
  if (k === 'Escape' && !e.repeat) {
    e.preventDefault();
    if (ended) return;
    if (mode === 'title') title();
    else if (mode === 'play') {
      if (!view) pause();
      else if (['guide', 'settings'].includes(view)) pause();
      else resume();
    }
    return;
  }
  if (mode !== 'play' || ended || lostGraphics) return;
  if (view === 'letter' && ['KeyJ', 'KeyE', 'Tab'].includes(k) && !e.repeat) {
    e.preventDefault();
    resume();
    return;
  }
  if (view) return;
  if (!['F11', 'F12', 'F5'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  sendInput(k === 'Space');
  if (player.dead) return;
  if (player.hidden || player.dragAt != null) {
    if (k === 'KeyE' && player.hidden) act('use', { id: player.hidden });
    return;
  }
  if (k === 'KeyE' && focus) act('use', { id: focus.id });
  if (k === 'KeyF' || k === 'Digit1') act('flash');
  if (k === 'KeyR' || k === 'Digit2') act('battery');
  if (k === 'KeyQ' || k === 'Digit3') act('wind');
  if (k === 'Digit4') act('calm');
  if (k === 'Digit5') act('heal');
  if (k === 'Digit6') act('stun');
  if (['KeyJ', 'Tab'].includes(k)) read();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  sendInput();
});
let last = now(),
  clock = 0;
function frame() {
  let t = now(),
    dt = clamp(t - last, 0.001, 0.065),
    menu = mode !== 'play',
    cam = world.cam;
  last = t;
  if (lostGraphics) {
    requestAnimationFrame(frame);
    return;
  }
  if (!view || !solo || view === 'ending') clock += dt;
  let p = player.dead ? Object.values(players).find((o) => !o.dead) || player : player;
  let danger = s.monster && s.monster.mode !== 'stunned' ? clamp(1 - dist(p, s.monster) / 8, 0, 1) : 0;
  if (menu) {
    cam.position.set(
      -0.33 + 0.033 * Math.sin(clock * 0.19),
      1.48 + Math.cos(clock * 0.24) * 0.012,
      5.82,
    );
    cam.rotation.set(-0.019, 0.296 + 0.004 * Math.cos(clock * 0.2), -0.014, 'YXZ');
    cam.fov = 56;
  } else {
    velocity = damp(velocity, view && solo ? 0 : p.speed, 11, dt);
    bob += velocity * dt * 3.52;
    stance = damp(stance, p.crouch ? 0.94 : 1.59, 13, dt);
    let amount = prefs.shake * 0.01,
      walk = amount * clamp(velocity / 2.2, 0, 2),
      jolt = (Math.random() - 0.5) * shake * 0.087 * amount;
    const closet = wardrobes.find((it) => it.id === p.hidden);
    if (closet) {
      target.set(closet.cx + 0.184 * closet.nz, altitude(p) + 1.57, closet.cz - 0.184 * closet.nx);
      eye.copy(target);
    } else target.set(p.x, altitude(p) + stance + p.foot, p.z);
    eye.lerp(target, target.distanceTo(eye) > 1.6 ? 1 : 1 - Math.exp(-dt * 31));
    cam.position.copy(eye);
    cam.position.y +=
      Math.sin(bob * 2) * walk * 0.029 +
      amount * Math.sin(clock * 1.75) * 0.012 -
      landing * amount +
      jolt;
    cam.rotation.set(
      (player.dead ? p.pitch : pitch) + jolt * 0.43,
      (player.dead ? p.yaw : yaw) + jolt * 0.25,
      0.011 * walk * Math.cos(bob) + 0.027 * sway * amount,
      'YXZ',
    );
    if (p.dragAt != null && s.monster) {
      const pull = T.MathUtils.smoothstep(s.time - p.dragAt, 0, 0.64);
      const from = wardrobes.find((it) => it.id === p.dragFrom);
      const through = T.MathUtils.smoothstep(s.time - p.dragAt, 0.08, 0.48);
      // Focus on the face, not the torso: the stalker leans over the player.
      const monster = s.monster;
      cam.position.x = T.MathUtils.lerp(from.cx, p.x - 0.22 * from.nx, through);
      cam.position.z = T.MathUtils.lerp(from.cz, p.z - 0.22 * from.nz, through);
      cam.position.y -= pull * 0.23;
      const ax = cam.position.x - monster.x,
        az = cam.position.z - monster.z;
      const pitchUp = Math.atan2(
        2 + altitude(monster) - cam.position.y,
        Math.max(0.22, Math.hypot(ax, az) - 0.33),
      );
      cam.rotation.set(pitchUp + jolt, Math.atan2(ax, az), 0.15 * pull, 'YXZ');
    }
    cam.fov = damp(cam.fov, prefs.fov + (p.speed > 2.6 ? 6 : p.crouch ? -4 : 0), 6, dt);
    world.held.position.set(
      0.254 + Math.cos(bob) * 0.012 * walk - sway * 0.118,
      -0.267 + Math.sin(bob * 2) * walk * 0.009 + lift * 0.082 + amount * Math.sin(clock * 2) * 0.005,
      -0.425 + velocity * 0.007,
    );
    world.held.rotation.set(0.085 + lift * 0.57, 0.26 + sway * 0.73, -0.14 - 0.23 * sway);
    shake = damp(shake, 0, 4, dt);
    landing = damp(landing, 0, 13, dt);
    sway = damp(sway, 0, 8, dt);
    lift = damp(lift, 0, 8, dt);
    if (!view && !ended) hud(p);
  }
  cam.updateProjectionMatrix();
  world.update(clock, dt, p, s, players, menu, prefs.quality);
  audio.update(t, p, danger, s.monster ? spatial(s.monster)[1] : 0, room(p), menu);
  app.render(
    world.scene,
    cam,
    clock,
    (menu ? 0.98 : 1.05) * prefs.exposure * 0.01,
    (dx * 0.062 * prefs.shake) / 100,
    (-dy * 0.062 * prefs.shake) / 100,
    Math.max(
      danger * (0.32 + 0.16 * Math.cos(clock * 7)),
      menu ? 0 : clamp(1 - p.san / 25, 0, 1) * (0.19 + 0.055 * Math.cos(clock * 3)),
    ),
    menu,
  );
  dx = dy = 0;
  requestAnimationFrame(frame);
}
async function boot() {
  app = createRenderer(canvas);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lostGraphics = true;
    flush();
    show('#recover');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lostGraphics = false;
    resize();
    show('#recover', false);
    if (mode === 'play') note('画面已恢复');
  });
  world = await makeWorld((n) => {
    $('.loading b').style.width = n * 94 + '%';
  }, prefs.quality);
  resize();
  $('.loading b').style.width = '100%';
  text('#load p', '点亮走廊');
  frame();
  requestAnimationFrame(() => {
    show('#load', false);
    title();
  });
}
boot().catch((err) => {
  console.error(err);
  text('#load p', '加载失败　' + err.message);
});
