import { gear, BASE_SLOTS } from './gear.js';
const paths = {
  pack: 'M9 5V3h6v2M6 20H3v-8h2m13 8h3v-8h-2M5 9a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v12H5zM5 10h14M8 21v-7h8v7m-6-5h4',
  enter: 'M3 21V4l11-2v19M3 21h18M8 12h13m-4-4 4 4-4 4M14 5h5v3',
  team: 'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 3a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 1 1 0-7.6M16 3a4 4 0 0 1 0 7.6m1 2.4a5 5 0 0 1 5 5v2',
  gear: 'M10 2h4l.5 2.5 2 .9L19 4l2 3-1.5 2.3.5 1.5 2 .7V15l-2.5.3-.9 1.6 1.2 2.2-3 2-2.2-1.3-1.5.3-.6 2H9l-.6-2.6-1.6-.9L4.5 20 2 17l1.7-2.6-.5-1.6L1.5 12l.6-3 2.4-.6.9-1.7L4.6 5l2.9-2 1.7 1.4L10 2M12 8.3a3.7 3.7 0 1 0 .01 7.4 3.7 3.7 0 1 0-.01-7.4',
  book: 'M12 6C9 4 6 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-4-1-7 0-10 2v14M5 8l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  phones: 'M3 15v-3a9 9 0 0 1 18 0v3M3 13h4v8H5a2 2 0 0 1-2-2zM21 13h-4v8h2a2 2 0 0 0 2-2z',
  volume: 'M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  screen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  ear: 'M5 10a7.3 7.3 0 0 1 14.6 0c0 6-5 5-5 9a4 4 0 0 1-8 0M9 11a3 3 0 1 1 6 0c0 2-3 2-3 4',
  battery: 'M2 6h18v12H2zM22 10v4M6 10v4m4-4v4m4-4v4',
  cell: 'M8 4h8v18H8zM11 2h2M8 9h8M11 13h2m-1-1v2m-1 5h2',
  calm: 'M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0ZM8 9l7 7M14 7l1-1',
  heal: 'M5 6h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM9 6V3h6v3m-3 4v7m-3.5-3.5h7',
  stun: 'M13 2 7 13h5l-1 9 6-11h-5zM5 6a9 9 0 0 0-1 11M19 18a9 9 0 0 0 1-11',
  torch: 'M2 19l9-9 1-4 4-4 6 6-4 4-4 1-9 9zM12 6l6 6M10 11l3 3M5 17l2 2',
  fuse: 'M7 4h10v4H7zM7 16h10v4H7zM9 8v8m6-8v8M12 4V2m0 20v-2',
  wind: 'M4 12h16v9H4zM4 15h16M12 7v5M12 7Q1 8 6 3q4-3 6 4 2-7 6-4 5 5-6 4',
  key: 'M15 12a5.5 5.5 0 1 0-3-3l-10 10v3h4v-3h3v-2h2zM17 6l1 1',
  note: 'M5 2h10l4 4v16H5zM15 2v5h4m-11 3h8m-8 4h8m-8 4h5',
};
export const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
export const $ = (s) => document.querySelector(s);
export const all = (s) => [...document.querySelectorAll(s)];
export const show = (s, v = true) => ($(s).hidden = !v);
export const text = (s, v) => {
  if ($(s).textContent !== v) $(s).textContent = v;
};
all('[data-icon]').forEach((o) => (o.innerHTML = icon(o.dataset.icon)));
export const prefs = Object.assign(
  { quality: 1, volume: 54, sensitivity: 50, shake: 48, exposure: 100, fov: 68 },
  JSON.parse(localStorage.hushOptions || '{}'),
);
export function panel(heading, subtitle, content, buttons) {
  show('#overlay');
  $('#dialog').innerHTML =
    `<h3>${subtitle}</h3><h1>${heading}</h1>` + content + '<div id="error"></div>';
  buttons.forEach(([title, action], i) => {
    const b = document.createElement('button');
    b.textContent = title;
    b.onclick = action;
    if (!i) b.className = 'primary';
    $('#dialog').append(b);
  });
}
export function guide(close) {
  panel(
    '操作指南',
    'CONTROLS',
    [
      ['移动 / 环视', 'W A S D  /  鼠标'],
      ['奔跑 / 蹲行', 'Shift  /  C 或 Ctrl'],
      ['跳跃 / 交互', 'Space  /  E'],
      ['手电筒 / 换电池', 'F  /  R'],
      ['放下发条响器', 'Q'],
      ['切换物品', '滚轮 / 1 – 6'],
      ['使用选中物品', '左键 / X'],
      ['丢弃选中的消耗品', '连按两次 G'],
      ['查阅遗书与线索', 'Tab 或 J'],
      ['暂停 / 返回', 'Esc'],
    ]
      .map(([t, k]) => `<div class="binding">${t}<b>${k}</b></div>`)
      .join('') +
      '<p>手电和消耗品各占一格，线索和任务物品由全队共享，不占格。找到背包后按 E 装备，容量从 6 格扩到 10 格（7、8、9、0）。每节电池可照明 120 秒。镇静剂恢复 40 SAN，急救药恢复一格生命；震荡器能让 3 米内的追猎者眩晕 5 秒。</p><p>按 E 操作门旁开关、搜索抽屉和木柜。黑暗中每秒消耗 1 SAN，手电使理智稳定，开房灯每秒恢复 1 点。理智耗尽后，在黑暗中每 10 秒失去一格生命。</p><p>左下耳朵显示脚步声。按 C 蹲行，避免 Ctrl + W 关闭网页。普通攻击三次致死。按 E 进出百叶衣柜；被目击入柜会被拖出杀死。</p>',
    [['返回', close]],
  );
}
export function options(close, update) {
  panel(
    '游戏设置',
    'SETTINGS',
    '<label>画面质量<select id="quality"><option>流畅</option><option>标准</option><option>精细</option></select></label>' +
      [
        ['exposure', '亮度', 64, 170],
        ['fov', '视野', 55, 88],
        ['shake', '镜头晃动', 0, 100],
        ['sensitivity', '鼠标灵敏度', 10, 120],
        ['volume', '音量', 0, 100],
      ]
        .map(
          ([key, name, min, max]) =>
            `<label>${name} <b id="${key}Num">${prefs[key]}</b><input type="range" id="${key}" min="${min}" max="${max}" value="${prefs[key]}"></label>`,
        )
        .join('') +
      '<p>流畅模式降低分辨率，并关闭屏幕空间反射、环境遮蔽和动态阴影。</p>',
    [['完成', close]],
  );
  $('#quality').selectedIndex = prefs.quality;
  all('#dialog input, #dialog select').forEach(
    (o) =>
      (o.oninput = () => {
        const key = o.id;
        prefs[key] = key === 'quality' ? o.selectedIndex : +o.value;
        if (key !== 'quality') text('#' + key + 'Num', o.value);
        localStorage.hushOptions = JSON.stringify(prefs);
        update(key);
      }),
  );
}
export function journal(s) {
  return (
    `<p>听见那座老钟了吗？它又开始走了。</p><p>正门钥匙锁在<b>三楼钟房</b>。把餐厅北墙边的保险丝带去二楼配电间。合闸之前，最好先记下三幅肖像背后的数字。</p><p>钟倒着走。从<b>最高一层往下</b>，依次输入。看见木梯就爬，墙洞得蹲着过。别让它听见你。</p>` +
    ['一楼 · 厨房　父亲', '二楼 · 书房　守夜人', '三楼 · 画室　祖父']
      .map((t, i) => `<div class="binding">${t}<b>${s.marks[i] || '未查阅'}</b></div>`)
      .join('')
  );
}
let prevBag = '';
export function inventory(p, s, index, watching) {
  const stamp = [
    p.slots.join(':'),
    index,
    p.light,
    p.backpack,
    s.fuse,
    s.key,
    s.marks.join(':'),
    watching,
  ].join('/');
  if (stamp === prevBag) return;
  prevBag = stamp;
  const current = gear[p.slots[index]];
  const count = p.slots.filter(Boolean).length;
  $('#bag').innerHTML = p.slots
    .map((kind, i) => {
      const cls = [
        i === index ? 'chosen' : '',
        kind ? '' : 'empty',
        kind === 'torch' && p.light ? 'active' : '',
        i >= BASE_SLOTS ? 'extra' : '',
      ].join(' ');
      return `<div data-item="${kind || ''}" class="${cls}" aria-label="${i + 1} · ${gear[kind]?.name || '空位'}"><span>${(i + 1) % 10}</span>${kind ? icon(kind) : ''}</div>`;
    })
    .join('');
  $('#carrying').innerHTML =
    `<i>${icon('pack')}</i>${count} / ${p.slots.length}<b>${current?.name || '空位'}</b><small>${watching ? '旁观' : current ? '左键 / X · ' + current.hint : '滚轮切换'}</small>`;
  $('#carrying').classList.toggle('equipped', p.backpack);
  $('#evidence').innerHTML =
    `${s.fuse ? icon('fuse') + ' 保险丝' : ''}${s.key ? icon('key') + ' 正门钥匙' : ''}${icon('note')} J　${s.marks.filter(Boolean).length}/3`;
}
