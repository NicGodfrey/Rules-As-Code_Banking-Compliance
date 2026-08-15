# Eldoria 99 · 九十九境 —— 总设计规范 (SPEC)

本项目是一款**零依赖、纯浏览器**的 2D 探险平台跳跃游戏。双击 `index.html` 即可游玩（无构建步骤、无外部资源、无网络请求）。
所有代码为经典 `<script>` 脚本（**非 ES Module**），每个文件用 IIFE 包裹，通过全局命名空间 `window.G` 挂载与互通。
所有模块在**加载时只做自身注册**（挂到 `G` 上、注册工厂），**不得在加载时调用其他模块**；跨模块调用只发生在运行时。

## 0. 文件与所有权

```
game/
  index.html            (总架构师)  canvas + 按序加载脚本
  main.js               (总架构师)  启动引导
  engine/namespace.js   (总架构师)  window.G / G.CONST / G.THEMES / G.registerWorld —— 已存在，禁止修改
  engine/core.js        (Agent 1)   游戏主循环 / 状态机 / 实体管理 / 关卡流程
  engine/input.js       (Agent 2)   键盘 + 鼠标输入
  engine/physics.js     (Agent 3)   AABB 物理与瓦片碰撞 / 移动平台载客
  engine/renderer.js    (Agent 4)   相机 / 瓦片与实体渲染 / 视差背景 / 粒子
  engine/sprites.js     (Agent 5)   程序化像素美术（离屏预渲染）
  engine/audio.js       (Agent 6)   WebAudio 程序化音效与音乐
  engine/levelloader.js (Agent 7)   关卡解析 / 校验 / 汇总 G.levels
  entities/player.js    (Agent 8)   玩家实体
  entities/enemies.js   (Agent 9)   5 种敌人 + 子弹
  entities/items.js     (Agent 10)  道具 / 机关 / 移动平台 / 出口
  ui/ui.js              (Agent 11)  标题 / 选关 / HUD / 暂停 / 结算 / 存档
  levels/world1.js …    (Agent 12-20) 每世界 1 个文件、11 关
```

每个 agent **只能创建/修改自己名下的文件**。

## 1. 全局常量（namespace.js 已定义，直接使用）

```js
G.CONST = {
  TILE: 32, W: 960, H: 540,          // 逻辑分辨率 960×540，瓦片 32px
  GRAVITY: 2400,                      // px/s^2
  MOVE: 280,                          // 玩家水平速度 px/s
  JUMP: 830,                          // 起跳初速（向上为负 vy = -JUMP）
  MAX_FALL: 1100,                     // 最大下落速度
  COYOTE: 0.08, BUFFER: 0.12,         // 郊狼时间 / 跳跃缓冲（秒）
};
```

由此推得跳跃能力：**最大跳高 ≈ 4.5 瓦片；全速跳远 ≈ 6 瓦片**。
关卡设计约束：**要求的上行台阶 ≤ 4 瓦片、要求的横向沟壑 ≤ 5 瓦片**（借助弹簧/移动平台可更大）。

坐标系：像素坐标，y 向下为正。瓦片 (col,row) 左上角 = (col*32, row*32)。

## 2. 关卡数据格式（9 个世界文件 + levelloader 共同遵守）

每个世界文件形如：

```js
(function () {
  G.registerWorld(3, [   // 世界编号 1..9
    {
      id: 23,                 // 全局关卡号 = (world-1)*11 + idx，idx∈[1..11]
      world: 3, idx: 1,
      name: "石柱回廊",        // 中文关名
      hint: "钥匙藏在回廊尽头的高台上。",  // 一句话提示（可选）
      map: [
        "................",   // 所有行等长；宽 40..110 列，高 18..24 行
        "..P...C..w....E.",
        "################",
      ],
    },
    // ... 共 11 关
  ]);
})();
```

### 2.1 地图字符表（唯一词汇表，禁止自创）

| 字符 | 含义 | 说明 |
|---|---|---|
| `.` | 空气 | |
| `#` | 实心砖 | 四面碰撞 |
| `=` | 单向平台 | 仅从上方站立，可下穿(按下+跳) |
| `^` | 尖刺 | 接触扣 1 心（置于地面上方一格） |
| `~` | 液体 | 主题决定水/毒/岩浆，接触即死 |
| `P` | 玩家出生点 | 每关恰好 1 个 |
| `E` | 出口传送门 | 每关恰好 1 个，触碰过关 |
| `K` | 钥匙 | 拾取后可开全部 `D` |
| `D` | 锁门 | 实心；持钥匙接触则消失（整关所有 D 同时开） |
| `C` | 金币 | 每关 10~40 个 |
| `*` | 宝石 | 每关**恰好 3 个**，放在高难度可选位置 |
| `H` | 红心 | 恢复/上限+1（最多 5），每关 ≤ 2 |
| `S` | 弹簧 | 踩上弹到 ~8 瓦片高 |
| `B` | 存档点 | 死亡后从此复活 |
| `M` | 移动平台(横) | 以出生点为中心左右各巡逻 4 瓦片 |
| `V` | 移动平台(纵) | 上下各巡逻 4 瓦片 |
| `w` | 步行怪 | 平台边缘/撞墙折返，速度 60，可踩死 |
| `f` | 飞行怪 | 正弦悬浮横向巡逻(±4 瓦片)，可踩死 |
| `j` | 跳跃怪 | 玩家进入 8 瓦片内朝玩家蹦跳，可踩死 |
| `s` | 炮塔怪 | 固定，12 瓦片内每 2s 朝玩家发弹(速度240)，可踩死 |
| `g` | 守卫者(小BOSS) | 2×2 大体型，冲撞，踩 3 次才死；**仅各世界第 11 关出现** |

实体字符（P/E/K/D/C/*/H/S/B/M/V/敌人）在加载后从网格中剔除为 `.`，由工厂生成实体；`D` 例外——保留为实心瓦片，开门时变 `.`。

### 2.2 关卡设计硬性规则（世界设计师必须遵守）

1. 行等长；宽 40–110、高 18–24；地图外掉落 = 死亡（允许坑洞）。
2. 恰好 1 个 `P`、1 个 `E`；若用 `D`，锁门必须截断通往 E 的必经之路，且此前可拿到 `K`。
3. 全程**不受伤可通关**：台阶 ≤4、裸跳沟壑 ≤5；走廊高度 ≥2 瓦片（玩家高 30px）。
4. 每关恰好 3 个 `*`（可选挑战位），10–40 个 `C`，≤2 个 `H`；长关(>70 列)或难关放 `B`。
5. 敌人数量随进度爬坡：各世界第 1–3 关 2–5 只，第 8–10 关 8–14 只；`g` 只出现在第 11 关（可带少量小怪）。
6. 每关围绕 1–2 个机制主题（弹簧塔、移动平台横渡、炮塔走廊、钥匙绕路、追逐下落等），世界内难度递增，第 11 关为守卫者战。
7. 用地形讲主题（森林树冠、洞窟钟乳、遗迹立柱、天空浮岛……），只靠字符排布即可。

## 3. 模块公开 API（接口契约，签名必须一致）

### 3.1 engine/core.js —— `G.core`
- `init(canvas)`；`start()` 开始主循环（`requestAnimationFrame` + 固定步长 1/60 累加器，单帧最多补 5 步）。
- `state`：`'TITLE'|'SELECT'|'PLAYING'|'PAUSED'|'LEVEL_COMPLETE'|'VICTORY'`；`setState(s)`。
- 实体：`entities` 数组、`add(e)`、`clearEntities()`；每步对 `PLAYING` 态：`G.input.beginFrame?.()` → 所有 `e.update(dt)` → 移除 `e.alive===false` → `G.renderer.draw()` → `G.ui.drawHUD(ctx)` → `G.input.endFrame()`。非 PLAYING 态：`G.ui.update(dt)` + `G.ui.draw(ctx)`（仍需 endFrame）。
- 关卡流程：`startLevel(n)`（`G.levelLoader.load(n)`、计时清零、置 PLAYING、`G.audio.music(world)`）；`levelComplete()`（收集统计→`G.ui.markComplete(n,stats)`→置 LEVEL_COMPLETE，若 n===99 全通改 VICTORY）；`playerDied()`（deaths++，重新 `load(n)` 并把玩家移到本关存档点若有）；`restart()`。
- 暴露：`currentLevel`（全局关号）、`stats = {coins, gems, deaths, time}`（本关实时）、`checkpoint`（`{level,x,y}|null`，由存档点实体写入）、`G.core.player`（由 player 工厂写入）。
- PAUSED：PLAYING 中按 pause 切换；PAUSED 下不更新实体只画画面+暂停菜单（菜单逻辑在 ui）。

### 3.2 engine/input.js —— `G.input`
- `init(canvas)`；动作映射：`left`(←/A) `right`(→/D) `up`(↑/W) `down`(↓/S) `jump`(空格/Z/↑/W) `pause`(Esc/P) `restart`(R) `mute`(M) `confirm`(Enter/空格)。
- `isDown(action)`、`pressed(action)`（本帧按下沿）、`endFrame()` 清除按下沿；`mouse = {x, y, clicked}`（换算为 960×540 逻辑坐标，`clicked` 为本帧点击沿，endFrame 时清除）。
- 首次任意输入时调用 `G.audio.unlock()`。阻止方向键/空格滚动页面。

### 3.3 engine/physics.js —— `G.physics`
- `moveEntity(e, dt)`：重力(`e.noGravity` 为真则跳过)、限速 MAX_FALL、分轴瓦片碰撞（实心 `#`/未开的 `D`；`=` 仅当下落且脚部自上方越过其顶且未按 down 时可站）。设置 `e.onGround/e.hitWall/e.hitCeil`。站上移动平台（`G.movingPlats` 中项）随之位移。
- `hazardAt(e)`：实体矩形触及 `^` 返回 `'spike'`，触及 `~` 返回 `'liquid'`，否则 `null`。
- `solidAt(px, py)`、`rectsOverlap(a, b)`、`tileRect(c, r)`。
- `G.movingPlats`：数组，由 items.js 的平台实体自行 push/清理（loader 清空）。实体统一形状：`{x,y,w,h,vx,vy}`。

### 3.4 engine/renderer.js —— `G.renderer`
- `init(canvas)`；`draw()`：主题天空渐变+2 层视差背景（程序化图形）→ 可见范围瓦片（`G.sprites.tile`）→ 实体按 `e.z||0` 排序调用 `e.draw(ctx, cam)` → 粒子。
- `cam = {x, y}`：平滑跟随玩家、钳制在关卡边界内。`shake(power)` 屏幕震动。
- `G.fx = { burst(x,y,color,n), text(x,y,str,color) }` 轻量粒子/飘字（挂在 G 上供他人可选调用）。
- 世界 2（洞窟）绘制以玩家为中心的径向光照暗角；世界 4（沼泽）薄雾叠层。

### 3.5 engine/sprites.js —— `G.sprites`
- `init()`：把全部像素画预渲染到离屏 canvas（fillRect 像素网格，基准 32px，禁用平滑）。
- `draw(ctx, name, x, y, opts)`，opts：`{flip, frame, theme, scale}`。
- `tile(ctx, ch, x, y, theme, frame)`：`#`(9 主题各异) `=` `^` `~`(2 帧波动) `D`。
- 精灵名清单：`player_idle`(2帧) `player_run`(4帧) `player_jump` `player_hurt`、`walker`(2) `flyer`(2) `jumper`(2) `shooter`(2) `guardian`(2) `bullet`、`coin`(4) `gem`(2) `key` `heart` `spring`(2:松/压) `checkpoint`(2:灭/亮) `exit`(2帧旋涡)。
- 用 `G.THEMES[theme]` 调色板给瓦片/背景配色；实体色板固定。

### 3.6 engine/audio.js —— `G.audio`
- 纯 WebAudio 合成，无音频文件。`unlock()`（首次输入后创建/恢复 AudioContext）。
- `sfx(name)`：`jump coin gem key door hurt stomp shoot spring checkpoint win die click`。
- `music(world)` 每世界一段 8–16 小节循环 chiptune（可用 3–4 种模式移调复用）；`stopMusic()`；`toggleMute()`、`muted`。静音持久化到 localStorage `eldoria99_mute`。

### 3.7 engine/levelloader.js —— `G.levelLoader`
- `buildAll()`：把 `G._worlds` 里 9 个世界的原始定义汇总为 `G.levels[1..99]`（校验：99 关齐全、行等长、恰 1P/1E、3 个 `*`；问题 `console.warn` 不中断）。
- `load(n)`：`G.core.clearEntities()`、`G.movingPlats.length=0`；解析地图 → `G.level = { n, def, w, h, grid, tileAt(c,r), solidAt(c,r), theme:def.world, openDoors() }`；实体字符调 `G.factories[ch](col, row)` 生成（含 P）；`D` 留在网格中，`openDoors()` 把全部 D 变 `.`（items 的钥匙逻辑调用）。
- `grid` 为字符串数组（每行一串，可变更需重建行字符串——建议存二维数组后拼装 tileAt）。

### 3.8 entities/player.js —— `G.factories['P']`
- 尺寸 24×30。左右移动(地面加速/空中略弱)、跳跃(郊狼+缓冲+松手截断上升)、贴 MAX_FALL。
- 世界 5 主题 `friction:'ice'` 时地面加速度×0.35（用 `G.THEMES[G.level.theme].friction` 判断）。
- 生命：`hp`(初 3，上限 5)；受伤无敌 1s+击退+闪烁；`hazardAt`：spike 扣 1 心、liquid 即死；跌出地图下沿即死。死亡/hp≤0 → `G.audio.sfx('die')`、`G.core.playerDied()`。
- 踩踏：与敌人碰撞时若下落且脚在敌头上 → 反弹(vy=-0.6*JUMP)并调 `enemy.stomp()`；否则 `G.core.player.hurt(1)`。判定由敌人侧做也可，二选一（建议敌人侧统一处理，player 提供 `bounce()` 与 `hurt(n)`）。
- 拾取由道具侧处理。`z=10`。动画：idle/run/jump/hurt + 朝向翻转。

### 3.9 entities/enemies.js —— `G.factories['w','f','j','s','g']`
- 每种实现 §2.1 行为；被踩：`stomp()`（g 需 3 次，带 0.5s 受击闪白）；死亡爆金币粒子（`G.fx?.burst`）+`sfx('stomp')`；身体接触玩家（非踩踏）→ `player.hurt(1)`。
- 炮塔子弹：实体 `bullet`，碰墙消失，命中玩家 hurt(1)。`w/j/g` 走 `G.physics.moveEntity`；`f` 与 bullet `noGravity=true`。
- 敌人与玩家碰撞判定统一放敌人 update 内。`z=5`。

### 3.10 entities/items.js —— `G.factories['E','K','D'(不占),'C','*','H','S','B','M','V']`
- 金币/宝石/红心/钥匙：与玩家重叠拾取，计入 `G.core.stats`，播对应 sfx，飘字/粒子可选。钥匙置 `G.core.hasKey=true`（HUD 显示）；玩家碰到锁门瓦片侧且 hasKey → `G.level.openDoors()`+sfx('door')（该逻辑放钥匙/门管理实体，或每帧检测玩家邻接 D）。
- 弹簧：玩家从上落到弹簧顶 → `player.vy = -1.35*G.CONST.JUMP`、sfx('spring')、压缩动画。
- 存档点：碰触点亮 → `G.core.checkpoint = {level:n, x, y}`、sfx('checkpoint')。
- 出口：动画旋涡；玩家重叠 → `sfx('win')` + `G.core.levelComplete()`。
- 移动平台 M/V：尺寸 96×16 实体，push 进 `G.movingPlats`，匀速巡逻折返；`noGravity`。
- 所有道具 `z=3`；不受重力(弹簧/存档点/门方块除外——直接静态)。

### 3.11 ui/ui.js —— `G.ui`
- 状态界面：TITLE（游戏名 "Eldoria 99 · 九十九境"、开始/继续、操作说明）；SELECT（9 世界 ×11 关网格：锁定/已通/宝石数，键盘+鼠标操作）；PAUSED（继续/重开/选关/静音）；LEVEL_COMPLETE（金币/宝石/死亡/用时 + 下一关）；VICTORY（通关 99 关庆祝+总计数据）。
- `update(dt)`、`draw(ctx)`（core 在非 PLAYING 态调用）、`drawHUD(ctx)`（PLAYING 态：红心、金币、宝石 x/3、钥匙图标、关号 世界-小关、计时）。
- 进度存档 localStorage `eldoria99_save`：`{unlocked:n, done:{n:true}, gems:{n:0..3}, coins, deaths}`。`isUnlocked(n)`（规则：第 1 关解锁；通过 n 解锁 n+1）；`markComplete(n, stats)` 合并并持久化；`reset()` 清档（TITLE 里隐藏入口，长按/二次确认）。
- 所有文字用 canvas `font`（'bold 20px monospace' 系），无 DOM 元素。中文界面。

## 4. 实体通用形状

```js
{ x, y, w, h, vx, vy, alive:true, z:0, type:'player'|..., update(dt){}, draw(ctx, cam){}, onGround, noGravity }
```

绘制时世界坐标 → 屏幕坐标：`sx = x - cam.x, sy = y - cam.y`（renderer 传入 cam）。

## 5. 世界主题表（namespace.js 已定义 G.THEMES，配色可直接用）

| 世界 | 主题 | 液体 | 特性 |
|---|---|---|---|
| 1 | 翠绿森林 | 水 | 入门机制教学 |
| 2 | 幽暗洞窟 | 水 | 径向光照变暗 |
| 3 | 远古遗迹 | 水 | 立柱/断桥，炮塔登场 |
| 4 | 迷雾沼泽 | 毒液 | 薄雾，飞行怪密集 |
| 5 | 雪峰 | 冰水 | 冰面低摩擦 |
| 6 | 烈日沙漠 | 流沙 | 弹簧长跳组合 |
| 7 | 沉没神殿 | 深水 | 纵向攀爬为主 |
| 8 | 天空之城 | 无(坑) | 移动平台横渡 |
| 9 | 熔岩王城 | 岩浆 | 综合大考+最终守卫 |

## 6. 代码风格

- 每文件 IIFE：`(function () { 'use strict'; ... })();`，只挂 `window.G` 约定的名字。
- 禁止：ES module、外部库/CDN、图片/音频文件、`fetch`、`eval`、修改他人文件。
- 生产级完整实现，禁止 TODO/占位符；简短注释解释非显然逻辑。
