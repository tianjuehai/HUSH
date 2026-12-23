# 寂宅 · HUSH

**第一人称恐怖解谜 · 1–4 人合作 · 中文界面 · 桌面浏览器**

![寂宅主菜单：灯光忽明忽暗，长廊尽头站着一道身影](docs/screenshots/menu.jpg)

> 你可以关掉手电筒，但没法收回刚才那声关门响。

一栋三层老宅，一封遗书，一扇上了锁的正门。你可以独自绕过杂物、钻过墙洞，也可以让队友放下发条响器，趁它追着铃声走远，去另一层楼找钥匙。电闸合上之前，最好先记住回去的路。

[下载完整项目 ZIP](https://github.com/tianjuehai/HUSH/archive/refs/heads/main.zip) · [快速开始](#快速开始) · [实机截图](#实机截图) · [多人联机](#多人联机) · [按键](#按键) · [开发与测试](#开发与测试)

## 快速开始

需要 **Node.js 20 或更高版本**、支持 **WebGL2** 的桌面浏览器和键鼠。依赖、模型、贴图和字体都在仓库中，无需 `npm install`，无需构建。

**Windows：** 下载 ZIP 后完整解压，打开包含 `server.mjs` 的文件夹，双击 `Play.cmd`。保留服务窗口，浏览器会自动打开。

**命令行：**

```sh
git clone https://github.com/tianjuehai/HUSH.git
cd HUSH
node server.mjs
```

打开终端中 `HUSH` 后面显示的网址，默认是 <http://127.0.0.1:4173/>。如果端口不可用，服务会改用其他端口。退出后在终端按 `Ctrl+C` 停止服务。

单人模式也需要本地服务。直接打开 `public/index.html` 或只部署静态文件，无法运行负责游戏状态的 WebSocket 服务。

## 实机截图

以下画面来自浏览器中的实时游戏。点击图片可查看大图。

| 一楼 · 起居室 | 一楼 · 长廊 |
| :---: | :---: |
| [![油灯照亮书桌和墙上的破洞](docs/screenshots/living-room.jpg)](docs/screenshots/living-room.jpg) | [![手持手电筒穿过挂满油画的长廊](docs/screenshots/corridor.jpg)](docs/screenshots/corridor.jpg) |
| **二楼 · 楼梯间** | **二楼 · 书房** |
| [![木楼梯平台、敞开的房门和另一条上楼路线](docs/screenshots/landing.jpg)](docs/screenshots/landing.jpg) | [![在书桌旁查看肖像的刻痕](docs/screenshots/portrait.jpg)](docs/screenshots/portrait.jpg) |
| **三楼 · 钟房** | **四人合作 · 起居室** |
| [![钟房里并排的落地钟和桌上的油灯](docs/screenshots/clock-room.jpg)](docs/screenshots/clock-room.jpg) | [![四名玩家进入同一房间，队友正在调查书桌](docs/screenshots/co-op.jpg)](docs/screenshots/co-op.jpg) |

## 多人联机

1. 一台电脑按上面的方式启动服务，选择 **多人联机 → 创建房间**。
2. 把终端中对应 Wi-Fi 或有线网卡的 **LAN 地址**，以及游戏右上角的 **五位房间号** 发给队友。
3. 队友在浏览器打开该地址，选择 **多人联机 → 加入房间**，填写房间号。队友不需要安装 Node.js，也不要各自启动服务器。

线索、保险丝、机关和正门钥匙由全队共享。手电筒、电池和响器由各自管理。被抓后可以旁观生还的队友。**联机时打开菜单或遗书不会暂停游戏。** 最后一名玩家离开后，房间进度会清除。

默认服务面向可信局域网。`127.0.0.1` 只能在主机自己访问；若队友连不上，请核对端口、局域网设备隔离和防火墙设置。项目不提供公网匹配、穿透或语音服务。只想在本机运行时，可在 PowerShell 中执行：

```powershell
$env:HOST = '127.0.0.1'
node server.mjs
```

## 按键

| 按键 | 动作 | 按键 | 动作 |
| --- | --- | --- | --- |
| `W` `A` `S` `D` | 移动 | 鼠标 | 环视，点击画面锁定指针 |
| `Shift` | 按住奔跑 | `Ctrl` 或 `C` | 按住蹲行 |
| `Space` | 跳跃 | `E` | 拾取、开关门、爬梯或操作机关 |
| `F` 或 `1` | 开关手电筒 | `R` 或 `2` | 更换电池 |
| `Q` 或 `3` | 放下发条响器 | `J` 或 `Tab` | 查看遗书与已记录的刻痕 |
| `Esc` | 暂停单人游戏或打开菜单 | 按住鼠标左键拖动 | 未锁定指针时环视 |

左下角的横条显示脚步声强度。跑动、落地和开门都可能引来追猎者。响器放下两秒后才会响，把这段时间留给自己撤离。

<details>
<summary>卡关了？展开查看路线与谜题提示（含剧透）</summary>

- 在起居室的书桌拿手电筒、读遗书。蹲下穿过书桌右边的墙洞，可以到达餐厅。保险丝在北墙边。
- 在一楼厨房、二楼书房、三楼画室检查三幅肖像。每局数字都会重新生成，按 `J` 可查看记录。
- 准备好再去二楼配电间合闸。南侧楼梯间的门会被堵住，木梯和配电间仍可绕行。怪物会在合闸八秒后苏醒。
- 三楼钟房的保险柜按楼层从高到低输入数字。拿到钥匙后，回一楼长廊南端开门。输错会触发警铃。

</details>

## 画面与声音

Three.js 和 WebGL2 实时渲染室内场景。材质使用法线、粗糙度、金属度和环境遮蔽贴图；画面经过 HDR 环境光照、ACES 色调映射、SSAO、局部地面屏幕空间反射、泛光和 FXAA 处理。脚步、钟声、敲门声和靠近时的心跳由 Web Audio 实时合成。

- **画面卡顿：** 在「游戏设置」中选择「流畅」，降低渲染分辨率并关闭屏幕空间反射、环境遮蔽和动态阴影。
- **容易晕动：** 降低镜头晃动强度，调整视野和鼠标灵敏度。
- **无法初始化 WebGL2：** 检查浏览器硬件加速，重启浏览器后重试。

## 开发与测试

```sh
node --test tests/level.test.mjs
```

测试覆盖楼梯和墙洞通行、矮箱起落、多人出生点、共享机关、怪物听觉与追踪、错误密码、塌方后的寻路和完整逃生。浏览器联机测试在一台电脑上的四个 Chrome 客户端中完成，包含房间人数上限和离队同步。

| 入口 | 职责 |
| --- | --- |
| [server.mjs](server.mjs) | HTTP、WebSocket、房间管理和服务端模拟 |
| [plan.js](public/src/plan.js) · [house.js](public/src/house.js) | 三层平面布局、碰撞、寻路、怪物和谜题状态 |
| [world.js](public/src/world.js) · [render.js](public/src/render.js) | 场景、人物、动态灯光和后期处理 |
| [game.js](public/src/game.js) · [ui.js](public/src/ui.js) · [sound.js](public/src/sound.js) | 输入、镜头、网络同步、界面和声音 |
| [tests/level.test.mjs](tests/level.test.mjs) | 使用 Node.js 内置测试运行器执行的关卡测试 |

## 素材与致谢

模型、材质和 HDR 环境来自 Poly Haven，画作来自大都会艺术博物馆 Open Access 馆藏。完整的作品、作者和资源出处见 [CREDITS.txt](CREDITS.txt)。

随项目分发的第三方依赖和字体保留各自许可：[Three.js · MIT](public/lib/LICENSE)、[ws · MIT](vendor/ws/LICENSE)、[Ma Shan Zheng 字体子集 · SIL OFL 1.1](public/art/OFL.txt)。这些许可不代表项目原创代码的授权条款。
