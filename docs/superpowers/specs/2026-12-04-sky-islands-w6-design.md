# Sky Islands — W6 灯塔玩法与通关设计

日期：2026-12-04
状态：待评审
上游：W1–W5 已上线（`https://renhao-wan.github.io/sky-islands/`）

## 一、背景与目标

W1–W5 已打通程序化岛群、流式加载、云海、昼夜、星空、后处理与速度感。W6 是六周里程碑的最后一环，把「飞行」变成「有目标的飞行」：

> 驾驶滑翔翼在岛群中找到并点亮 5–7 座灯塔，最后一座亮起时云海散开，迎来黎明。

一句话验收：打开网页开始飞行，能靠远处光柱找到灯塔、靠近自动点亮，全部点亮后看到云海消散与通关面板。

## 二、范围

### 包含

- 每局随机 5–7 座灯塔的选点与放置（基于确定性岛群，运行时种子决定布局）
- 岛上低多边形灯塔模型：石座、塔身、灯室、光柱
- 靠近自动点亮判定与进度状态机
- 点亮粒子喷发、通关持续光点
- HUD：点亮进度、通关用时、重玩按钮
- WebAudio 程序化音效：随风速变化的风声、点亮音、通关和弦、M 键静音
- 云海软地板：接近被托住并减速，不会掉出世界
- 通关演出：云海从世界原点向外消散，所有灯塔光柱增强

### 不包含

- 存档、排行榜、最佳成绩
- 移动端触控与手柄
- 外部音频 / 模型 / 贴图资源
- 灯塔个性化剧情、收集品
- 通关后的无限模式或第二周目

## 三、玩法规则

### 3.1 灯塔数量与分布

- 每局数量为 `5 + floor(rand() * 3)`，即 5–7 座。
- 候选来源：以出生 cell `(0,0)` 为中心扫描 7×7 个 cell，保留「确实有岛」且与出生点水平距离在 400–1200 的 cell。
- 方向分散：把候选按相对出生点的方位角分入 6 个 60° 扇区，先每扇区随机取一座，不足目标数再从剩余候选随机补齐。
- 若候选数量不足 5，扫描半径扩大到 11×11 个 cell 重新筛选；仍不足则使用全部候选（总数以实际为准，HUD 显示实际总数）。
- 塔基位置：取岛中心及半径 0.35 处的 8 个采样点，用 `createHeightSampler(spec)` 取最高点，保证塔不悬空、不埋进山体。

### 3.2 点亮判定

- 玩家与未点亮灯塔的**水平距离 < 30** 且**垂直距离 < 60** 时自动点亮。
- 判定使用平方距离，避免开方；每座塔只触发一次。
- 一帧内最多点亮一座，避免同时触发多个音效与粒子导致叠加刺耳。
- 云海软地板生效期间仍可点亮（贴云飞行也能完成）。

### 3.3 进度与计时

- 状态机只有两个状态：`playing`、`completed`。
- HUD 显示「灯塔 已点亮 / 总数」。
- 首次进入 pointer lock 时开始计时；最后一塔点亮时停止。
- 中途按 Esc 暂停视角但不暂停计时（简单、诚实）。

### 3.4 通关演出

最后一塔点亮的同一帧进入 `completed`，演出总长 4 秒：

| 时间 | 事件 |
|---|---|
| 0–4 s | 云海消散半径从 0 增至 6000，边缘 300 宽过渡 |
| 0–4 s | 所有灯塔光柱半径与亮度渐变到 1.6 倍，灯室亮度提升 |
| 0.5 s | 屏幕中央淡入通关面板：「黎明到来」、用时、「再来一局」 |
| 4 s 后 | 演出保持，玩家可继续自由飞行 |

「再来一局」调用 `location.reload()`，刷新即获得新的运行时种子与新布局。

### 3.5 云海软地板

云海基准高度 `-120`，波动约 ±3.5，软地板顶面取 `-115`。

- 玩家 y 高于 `-75`：不干预。
- `-115 < y < -75`：施加随接近程度增强的向上加速度（最大 220 单位/秒²），水平速度每帧乘 0.98。
- `y < -115`：位置夹到 `-115`，竖直速度若为负则清零，水平速度每帧乘 0.98。
- 该逻辑在地形碰撞之后执行，确保岛体碰撞优先。

## 四、架构

### 4.1 总体方案

采用「独立灯塔管理器」：灯塔不绑定岛屿 chunk，作为少量常驻对象（最多 7 座）管理。选点、判定、状态机为纯逻辑，渲染与音频通过回调订阅事件。

理由：

- 不侵入 `World` / `IslandChunk` 的流式生成逻辑；
- 点亮状态不需要跨 chunk 实例保存；
- 选点与判定可在 Node 环境完整单测。

代价：玩家飞到 1500 以外、岛屿已卸载时灯塔会孤立悬空；但光柱可见范围与激活半径一致，正常游玩不可见。

### 4.2 新增模块

```
src/lighthouse/
  placement.ts           纯函数：候选筛选、方向分散抽点、塔基采样
  gameState.ts           纯状态机：判定、进度、计时、通关标记
  lighthouseGeometry.ts  程序化塔体、灯室、光柱的几何与材质
  LighthouseManager.ts   场景对象、点亮动画、粒子、通关序列
src/render/
  lighthouseParticles.ts Points 粒子池
src/player/
  cloudFloor.ts          纯函数：云海软地板
src/ui/
  hud.ts                 进度、通关面板、重玩按钮
src/audio/
  audio.ts               WebAudio 风声与事件音
```

### 4.3 关键接口

```ts
// placement.ts
export interface LighthouseSite {
  cellX: number;
  cellZ: number;
  position: { x: number; y: number; z: number }; // 塔基世界坐标
}
export function pickLighthouseSites(seed: number): LighthouseSite[];

// gameState.ts
export type LighthousePhase = 'playing' | 'completed';
export interface LighthouseGame {
  readonly total: number;
  readonly litCount: number;
  readonly phase: LighthousePhase;
  readonly elapsed: number;
  start(): void;
  update(
    playerPosition: { x: number; y: number; z: number },
    dt: number,
  ): { ignited: LighthouseSite | null; completed: boolean };
}

// LighthouseManager.ts
export function createLighthouseManager(
  scene: Scene,
  sites: LighthouseSite[],
  hooks: {
    onIgnite(index: number): void;
    onComplete(): void;
    setCloudDissolve(radius: number): void;
  },
): {
  update(dt: number, playerPosition: { x: number; y: number; z: number }): void;
  dispose(): void;
};

// cloudFloor.ts
export function applyCloudFloor(
  position: { x: number; y: number; z: number },
  velocity: { x: number; y: number; z: number },
  dt: number,
): void;

// hud.ts
export function createHud(container: HTMLElement): {
  setProgress(lit: number, total: number): void;
  showCompletion(elapsedSeconds: number): void;
  dispose(): void;
};

// audio.ts
export function createAudio(): {
  unlock(): void;
  setSpeed(speed: number): void;
  playIgnite(): void;
  playCompletion(): void;
  toggleMute(): void;
  dispose(): void;
};
```

### 4.4 数据流

`main.ts` 的装配顺序：

```
const sites = pickLighthouseSites(seed)
const game = createLighthouseGame(sites)
const hud = createHud(document.body)
const audio = createAudio()
const manager = createLighthouseManager(engine.scene, sites, {
  onIgnite: () => audio.playIgnite(),
  onComplete: () => { audio.playCompletion(); hud.showCompletion(game.elapsed) },
  setCloudDissolve: (r) => engine.setCloudDissolve(r),
})

engine.onUpdate((dt) => {
  controller.update(dt)        // 输入 → 地形碰撞 → 云海软地板 → 速度感
  world.update(dt, controller.position)
  manager.update(dt, controller.position)
  audio.setSpeed(controller.speed)
})
```

- `manager.update` 内部调用 `game.update`，把返回的「本帧点亮的塔」映射为视觉与音效事件；`completed` 后推进云海消散。
- `manager` 每帧按玩家与各塔的距离设置整组可见性：全部塔都超过 1500 时隐藏光柱与粒子（塔体仍保留，成本可忽略）。
- `setupStartScreen` 增加可选 `onStart` 回调：仅在 pointer lock 成功进入后调用，用于解锁音频与 `game.start()`；锁定失败时不调用。
- `GliderController` 增加只读 `speed`（水平速度模长）。
- `Engine` 增加 `setCloudDissolve(radius)`，转发给云海 uniform。

### 4.5 云海消散

`seaOfClouds.ts` 新增 uniform `uDissolveRadius`（默认 0）与 `setDissolve(radius)`。

fragment 中按世界坐标到原点的距离计算：

```glsl
float dissolve = smoothstep(uDissolveRadius - 300.0, uDissolveRadius,
                            distance(vWorldXZ, vec2(0.0)));
alpha *= dissolve;
```

`uDissolveRadius = 0` 时 `smoothstep(-300, 0, 正值) = 1`，云海保持原样；半径增大时中心先透明，形成从出生岛向外散开的观感。

## 五、模块细节

### 5.1 选点 `placement.ts`

- 复用 `islandSpecForCell`、`createHeightSampler`、`mulberry32`。
- 用独立随机流：`mulberry32(siteSeed)`，`siteSeed` 由运行时种子的哈希生成，避免与地形随机数相互影响。
- 方位角：`atan2(z - spawnZ, x - spawnX)`，映射到 6 个扇区。
- 去重：同一 cell 只出现一次。
- 返回顺序按方位角排序，便于调试。

### 5.2 状态机 `gameState.ts`

- 不依赖 three，位置参数用 `{ x, y, z }` 结构类型。
- `update` 返回 `{ ignited, completed }`：`ignited` 是本帧点亮的 `LighthouseSite` 或 `null`；`completed` 只在首次进入 `completed` 的那一帧为 `true`，之后恒为 `false`。
- `elapsed` 仅在 `start()` 之后、`playing` 状态下按 dt 累积；`completed` 后冻结。
- `update` 在 `completed` 后直接返回 `{ ignited: null, completed: false }`，不再判定。

### 5.3 灯塔几何 `lighthouseGeometry.ts`

- 石座：`CylinderGeometry(3.2, 3.8, 2.4, 8)`，岩石色 `#8a7f72`，flatShading。
- 塔身：`CylinderGeometry(1.6, 2.6, 14, 8)`，浅石色 `#b9ae9a`。
- 灯室：`CylinderGeometry(2.2, 2.2, 3, 8)` + 顶盖 `ConeGeometry(2.6, 2, 8)`。
- 未点亮灯室材质：`MeshStandardMaterial({ color: '#3a3f4a', emissive: '#000000' })`。
- 点亮灯室：`emissive: '#ffcf8a'`，`emissiveIntensity` 0.4 秒内从 0 渐增到 8（高于 bloom 阈值 5，只有灯室发光）。
- 光柱：`CylinderGeometry(5, 7, 300, 12, 1, true)`，`MeshBasicMaterial({ transparent, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })`；未点亮淡蓝 opacity 0.05，点亮金色 opacity 0.28。
- 整塔 `castShadow` 不开启（当前渲染器未启用阴影）。
- 每座塔的几何可复用同一份 geometry（克隆材质），最多 7 座，开销可忽略。

### 5.4 粒子 `lighthouseParticles.ts`

- 每座塔一个 `Points`，固定 120 粒，`visible = false` 常驻。
- 属性：`aOffset`（初始径向/向上速度）、`aSeed`。
- 点亮时设置 `uStartTime`，顶点 shader 计算 `age = uTime - uStartTime`，`age > 1.5` 时丢弃。
- 粒子从塔顶向外上方运动，带轻微重力，尺寸随年龄衰减。
- 通关后所有塔的粒子改为持续循环（`uLoop = 1`，周期 2 秒）。
- 材质 `AdditiveBlending`、`depthWrite: false`、`transparent`。

### 5.5 HUD `hud.ts`

- 纯 DOM + CSS，风格与开始界面一致（`system-ui`、字距、半透明深色底）。
- 右上角进度胶囊：`灯塔 2 / 6`，初始 `0 / N`。
- 通关面板：全屏半透明遮罩 + 中央卡片，标题「黎明到来」，副标题「用时 mm:ss」，按钮「再来一局」。
- 面板 `pointer-events: auto`，其余 HUD `pointer-events: none`，不干扰 pointer lock。
- 重玩按钮点击后 `location.reload()`。

### 5.6 音频 `audio.ts`

- 首次 `unlock()` 时创建 `AudioContext` 并 `resume()`，必须由开始点击触发。
- 风声：2 秒白噪声 buffer 循环 → `BiquadFilter`（lowpass）→ `Gain` → 主增益。
  - 截止频率：`300 + min(speed / 55, 1) * 900` Hz；
  - 音量：`min(speed / 55, 1) * 0.08`；
  - 用 `setTargetAtTime` 平滑，避免突变。
- 点亮音：两个三角波 880 / 1320 Hz，0.02 秒起音、1.2 秒指数衰减，峰值 0.15。
- 通关音：523.25 / 659.25 / 783.99 Hz 三音和弦，2 秒渐入、保持 2 秒、3 秒衰减。
- M 键切换主增益 0 / 1；监听由 `audio.ts` 内部注册到 `window`，静音状态不写入任何存储。
- `AudioContext` 不可用时静默降级，不抛错阻塞游戏。

### 5.7 集成改动

| 文件 | 改动 |
|---|---|
| `src/config.ts` | 新增 `lighthouseConfig`、`cloudFloorConfig`、`audioConfig` |
| `src/player/GliderController.ts` | 暴露 `get speed()`；地形碰撞后调用 `applyCloudFloor` |
| `src/render/seaOfClouds.ts` | 新增 `uDissolveRadius` uniform 与 `setDissolve` |
| `src/core/Engine.ts` | 新增 `setCloudDissolve(radius)` |
| `src/ui/startScreen.ts` | `setupStartScreen(controller, onStart?)` |
| `src/main.ts` | 装配灯塔、HUD、音频；运行时种子 |

### 5.8 配置

```ts
export const lighthouseConfig = {
  countMin: 5,
  countMax: 7,
  minDistance: 400,
  maxDistance: 1200,
  scanRadiusInCells: 3,
  fallbackScanRadiusInCells: 5,
  igniteRadius: 30,
  igniteHeight: 60,
  towerHeight: 18,
  beamHeight: 300,
  beamRadius: 5,
  particleCount: 120,
  particleLife: 1.5,
  completionSeconds: 4,
  cloudDissolveRadius: 6000,
};

export const cloudFloorConfig = {
  topY: -115,
  influenceHeight: 40,
  pushAccel: 220,
  horizontalDamping: 0.98,
};
```

运行时种子：`Date.now() >>> 0` 或 `Math.floor(Math.random() * 0xffffffff)`，在 `main.ts` 生成；不写入 URL 或存储。

## 六、测试

| 模块 | 用例 |
|---|---|
| `placement.test.ts` | 同一种子结果确定；数量 5–7；距离在 400–1200；cell 唯一；每座都落在有岛 cell；至少覆盖 3 个方向扇区；候选不足时降级不崩溃 |
| `gameState.test.ts` | 进入半径点亮一次；一帧最多点亮一座；垂直超限不点亮；全部点亮只返回一次 `completed`；计时在完成后冻结 |
| `cloudFloor.test.ts` | 高于影响高度不改变状态；接近时产生向上加速度并衰减水平速度；低于顶面被夹住且竖直速度清零；水平速度方向不变 |
| `seaOfClouds.test.ts` | `setDissolve` 写入 uniform；默认 0 |
| 其余 | HUD 与音频依赖真实浏览器手势与 WebAudio，不写单测，走人工验收 |

## 七、验收标准

1. 开局 HUD 显示 `0 / N`，N 在 5–7 之间；刷新后布局变化。
2. 远处可看到未点亮灯塔的淡蓝光柱；靠近 30 单位内自动点亮，出现金色粒子与钟声，HUD 更新。
3. 灯室点亮后明显发光（bloom 生效），光柱变金色。
4. 全部点亮后约 4 秒云海从出生岛向外散开，所有灯塔光柱增强，显示用时与「再来一局」。
5. 俯冲撞向云海时被柔和托住、明显减速，不会穿过云海掉出世界。
6. 风声随速度变化，M 键可静音；点亮音与通关音可听。
7. `npm test`、`npx tsc --noEmit`、`npm run build` 全部通过。
8. 推送后 GitHub Pages 可玩，帧率不低于 W5（约 58 fps 量级）。

## 八、风险与对策

| 风险 | 对策 |
|---|---|
| 塔基落在陡坡导致悬空或埋入 | 岛中心与 8 个半径 0.35 采样点取最高 |
| 候选 cell 不足 5 座 | 扫描半径从 3 扩到 5，仍不足则用全部候选 |
| 光柱被雾吞掉 | 光柱材质关闭雾；验收时按可见度调半径与不透明度 |
| 灯室达不到 bloom 阈值 | `emissiveIntensity` 设 8，显著高于阈值 5 |
| 浏览器阻止音频自动播放 | 只在开始点击回调里创建并 `resume()` AudioContext |
| 粒子与光柱拖低帧率 | 粒子上限 7×120，光柱 7 个半透明 mesh；实测不低于 58 fps |
| 通关后云海出现空洞但玩家仍在飞 | 属于演出预期；面板提供重玩入口 |
| 灯塔与岛流式卸载不一致 | 灯塔常驻场景；玩家离开 1500 后整组熄灭并隐藏 |
