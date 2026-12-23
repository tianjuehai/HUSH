import * as T from 'three';
import { makeWorld } from './world.js';
import { createRenderer } from './render.js';
import { House, clamp, dist, goal, newPlayer } from './house.js';
import { altitude, room, items, doors, line, H, onStair } from './plan.js';
import { AudioScene } from './sound.js';
import { $, all, show, text, icon, panel, guide, options, prefs, journal, inventory } from './ui.js';
const canvas = $('#game'),
  audio = new AudioScene(),
  keys = new Set(),
  demo = new House().state;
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
  if (mode !== 'play' || ended || !id || player.dead) return;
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
  mode = 'title';
  ended = false;
  id = '';
  players = {};
  s = demo;
  player = newPlayer('', '');
  if (ws) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.close();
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
    ws.close();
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
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/house');
  ws.onopen = () => send({ op: 'join', solo: single, code: joinCode, name });
  ws.onclose = () => {
    if (ended) return;
    title();
    view = 'fail';
    panel('连接已断开', 'OFFLINE', '<p>请确认运行游戏的主机与当前设备保持连接。</p>', [
      ['返回主菜单', title],
    ]);
  };
  ws.onmessage = ({ data }) => {
    let m = JSON.parse(data);
    if (m.error) {
      title();
      lobby();
      text('#error', m.error);
      return;
    }
    if (m.id) {
      id = m.id;
      code = m.code;
      return;
    }
    if (!m.s || !m.players[id]) return;
    const start = mode === 'joining';
    s = m.s;
    players = m.players;
    player = players[id];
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
      note('靠近物品按 E 互动　·　J 查阅遗书', 4);
    }
    for (let e of m.events) if (!e.to || e.to === id) event(e);
    if ((s.won || s.lost) && !ended) finish();
    else if (player.dead && !ended && ['dial', 'letter', 'confirm'].includes(view)) resumeSpectate();
  };
}
function resumeSpectate() {
  clearPanel();
  show('#hud');
  note('你被捉住了，正在旁观队友', 5);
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
  let t = Math.floor(s.time),
    alive = Object.values(players).filter((p) => !p.dead).length;
  panel(
    s.won ? '逃离寂宅' : '你被听见了',
    s.won ? 'DAYBREAK' : 'SILENCE',
    `<p style="text-align:center">${s.won ? '正门终于开了。钟声停在身后。' : '它记住了最后一次脚步声。'}<br>用时 ${Math.floor(t / 60)} 分 ${t % 60} 秒　·　生还 ${alive} 人</p>`,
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
    if (!door && !ladder && !line(p, it, s, false)) continue;
    let h = it.f * H + it.y;
    ray.set(it.x, door ? eye.y : ladder && it.type === 'up' ? eye.y : h, it.z).sub(eye);
    const dot = ray.normalize().dot(look);
    let score = dot - 0.047 * d + (door ? 0 : 0.067);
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
  let content = label ? '<kbd>E</kbd>' + label : '';
  if ($('#aim').innerHTML !== content) $('#aim').innerHTML = content;
}
function hud(p) {
  text('#place em', p.f + 1 + 'F');
  text('#room', onStair(p) ? '木楼梯' : room(p));
  text('#task', player.dead ? '正在旁观　' + p.name : goal(s, p));
  text(
    '#network',
    solo
      ? ''
      : '房间  ' +
          code +
          '   ·   ' +
          Object.keys(players).length +
          '/4\n' +
          Object.values(players)
            .map((o) => (o.dead ? '× ' : '') + o.name)
            .join('　'),
  );
  inventory(p, s);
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
  pitch = clamp(pitch - y, -1.435, 1.435);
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
  if (mode !== 'play' || ended) return;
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
  if (k === 'KeyE' && focus) act('use', { id: focus.id });
  if (k === 'KeyF' || k === 'Digit1') act('flash');
  if (k === 'KeyR' || k === 'Digit2') act('battery');
  if (k === 'KeyQ' || k === 'Digit3') act('wind');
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
  if (!view || !solo || view === 'ending') clock += dt;
  let p = player.dead ? Object.values(players).find((o) => !o.dead) || player : player;
  let danger = s.monster ? clamp(1 - dist(p, s.monster) / 8, 0, 1) : 0;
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
    target.set(p.x, altitude(p) + stance + p.foot, p.z);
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
    danger * (0.32 + 0.16 * Math.cos(clock * 7)),
    menu,
  );
  dx = dy = 0;
  requestAnimationFrame(frame);
}
async function boot() {
  app = createRenderer(canvas);
  world = await makeWorld((n) => {
    $('.loading b').style.width = n * 94 + '%';
  });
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
