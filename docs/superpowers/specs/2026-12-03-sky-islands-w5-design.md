# 浮空群岛 W5 设计：昼夜循环、后处理与速度感

日期：2026-12-03
前置：W4（固定黄昏天空、云海、雾、树石）已完成并上线。

## 一、目标与非目标

### 目标

- 4 分钟一昼夜的自动循环，从 W4 的黄昏画面无缝开始。
- 太阳方向、太阳光、半球光、雾色、云海颜色、曝光随太阳高度角联动。
- 夜晚暗色天空 + 自研星空。
- 后处理 bloom（three 官方 `UnrealBloomPass`）。
- 速度感：FOV 随水平速度拉伸，转弯时相机轻微 roll。

### 非目标（后续里程碑）

- 灯塔玩法、点亮判定、HUD、粒子、音效（W6）。
- 玩家手动调整时间、时间暂停 UI。
- 物理正确的线性空间 bloom、体积光、镜头光晕。
- 动态天气、季节、云层阴影投射。

## 二、总体架构

新增三个模块，`Engine` 负责组装与每帧应用：

```
Engine
 ├─ DayCycle          时间推进 + 采样光照状态（纯数据）
 ├─ applyLighting()   把状态写进 Sky / DirectionalLight / Hemisphere / Fog / 云海 / 星空 / 后处理
 ├─ Stars             星空 Points，跟随相机
 └─ Postprocessing    EffectComposer + UnrealBloomPass

GliderController
 └─ 速度感：FOV + 转弯 roll（相机局部 Z 轴）
```

光照规则集中在 `dayCycle`，其他渲染模块不感知时间，只接收状态。这样颜色曲线可单测，调色只改一处。

## 三、昼夜循环 `src/world/dayCycle.ts`

### 时间推进

```ts
export interface DayCycle {
  readonly time: number; // [0, 1)
  update(dt: number): void;
}

export function createDayCycle(cycleSeconds: number, startTime?: number): DayCycle;
```

- `time = (time + dt / cycleSeconds) % 1`。
- 默认 `cycleSeconds = 240`，`startTime = 0`。
- 启动画面（t=0）必须与 W4 完全一致。

### 太阳方向

用高度角 + 方位角参数化，保证 t=0 精确还原 W4 的方向 `(-0.55, 0.55, 0.35)`：

```
el(t) = maxElevation * sin(2π(t + phase))
az(t) = az0 + 2π * t
dir   = (cos(el) * sin(az), sin(el), cos(el) * cos(az))
```

- `maxElevation = 65°`。
- `phase` 取使 `el(0) = 40.2°`（W4 向量的高度角）。
- `az0 = -57.5°`，由 W4 向量的水平分量反推；t=0 时 `el=40.2°, az=-57.5°` 正好得到原向量。
- 一天中太阳最高 65°（t≈0.14），t≈0.39 日落，t≈0.64 午夜，t≈0.89 日出；t=0 到 0.29 是太阳较高的白天段。

`sunDirectionAt(t)` 导出为纯函数，供测试与 `sampleDayLighting` 共用。

### 光照关键帧

按太阳高度角 `el` 插值，区间用 `smoothstep`：

| 输出 | 白天 `el ≥ 40°`（起点即 40°） | 黄昏 `el = 5°` | 夜晚 `el ≤ -10°` |
|---|---|---|---|
| 太阳光颜色 | `#fff2e0` | `#ffb070` | `#4a5a8a` |
| 太阳光强度 | 2.0（40°）→ 2.2（65°） | 1.4 | 0.12 |
| 半球光天空 | `#bfd8ff` | `#9fb0d8` | `#2a3a5a` |
| 半球光地面 | `#c8b8a0` | `#b09a88` | `#1a2030` |
| 半球光强度 | 0.8（40°）→ 0.9（65°） | 0.55 | 0.25 |
| 雾色 | `#cfe3f2` | `#e8c9a8` | `#1b2438` |
| 云海亮部 | `#f3ead9` | `#f6dcc0` | `#2a3550` |
| 云海暗部 | `#9fb3c8` | `#8f9ab8` | `#141b2e` |
| 星空透明度 | 0 | 0.15 | 1 |
| bloom 强度 | 0.2 | 0.45 | 0.3 |
| 曝光 | 1.0 | 1.0 | 0.75 |

- `el = 40°` 一行必须精确等于 W4 的 `renderConfig` 值（太阳强度 2.0、半球光 0.8、雾色 `#cfe3f2`、云海两色），否则启动画面会跳变。
- `el` 低于 -10° 后保持夜晚值；`el > 40°` 时在 40°→65° 之间线性增强到白天上限。
- 夜晚太阳光从地平线下方照射，强度 0.12、颜色偏蓝，只用于保留轮廓，不产生强阴影。

### 状态对象

```ts
export interface DayLightingState {
  sunDirection: Vector3;
  sunColor: Color;
  sunIntensity: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  fogColor: Color;
  cloudColor: Color;
  cloudShadowColor: Color;
  starOpacity: number;
  bloomStrength: number;
  exposure: number;
}

export function createDayLightingState(): DayLightingState;
export function sampleDayLighting(time: number, out: DayLightingState): DayLightingState;
```

`sampleDayLighting` 写入传入的 `out` 并返回它，避免每帧分配 `Color` / `Vector3`。

## 四、Engine 集成

- `Engine` 持有 `DayCycle`、`DayLightingState`、`Sky`、`DirectionalLight`、`HemisphereLight`、`FogExp2`、`Stars`、`Postprocessing` 的引用（当前 sun/hemi 是构造函数局部变量，需要提升为字段）。
- 每帧顺序：
  1. 执行 updaters（控制器移动相机、World 更新）；
  2. `dayCycle.update(dt)`；
  3. `sampleDayLighting(time, state)`；
  4. 应用：`sky.material.uniforms.sunPosition`、太阳光位置/颜色/强度、半球光、`fog.color`、云海 `uSunDirection/uCloudColor/uShadowColor/uFogColor`、星空 `uOpacity/visible`、`renderer.toneMappingExposure`、bloom `strength`；
  5. `clouds.update(...)`（保持 W4 的相机跟随顺序）；
  6. `stars.update(camera.position)`；
  7. `postprocessing.render()` 替代 `renderer.render()`。
- 曝光与 bloom 只在数值变化超过阈值时写回，避免无谓的材质/通道更新。
- `dispose()` 增加释放：`stars.dispose()`、`postprocessing.dispose()`、`disposeSky(sky)`。

## 五、星空 `src/render/stars.ts`

```ts
export function createStars(): {
  mesh: Points;
  update(position: Vector3, time: number, opacity: number): void;
  dispose(): void;
};
```

- 1200 个点，均匀分布在上半球球面（半径 2500）。用 `mulberry32` 固定种子生成，保证每次刷新星图一致。
- 每颗星带随机相位与尺寸（0.6–1.6）。
- `ShaderMaterial`：
  - 顶点：闪烁 `1.0 + 0.35 * sin(uTime * 1.5 + phase)`，`gl_PointSize` 按尺寸与距离衰减；
  - 片元：圆形软边，颜色 `#dfe8ff`，整体乘 `uOpacity`；
  - `depthWrite: false`、`depthTest: true`、`fog: false`、`transparent: true`。
- `update` 把 `mesh.position` 设为相机位置，`uTime`、`uOpacity` 写入 uniforms；`opacity < 0.01` 时 `mesh.visible = false`。
- 星空半径 2500 小于相机 `far = 4000`，不依赖天空球的远平面技巧。

## 六、后处理 `src/render/postprocessing.ts`

```ts
export function createPostprocessing(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
): {
  render(): void;
  setBloomStrength(value: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
};
```

- `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass`。
- 参数：`strength` 由昼夜状态给出，`radius = 0.6`，`threshold = 5`。
- `OutputPass` 放在链尾。渲染到 render target 时 three 会禁用 tone mapping 与 sRGB 输出转换，缺少它会导致画面发灰变暗。
- `threshold` 工作在 tone mapping 之前的 HDR 线性空间，实测 0.85 会把大片天空与云海纳入泛光、出现全屏灰雾；`1.2`、`3` 仍有明显灰雾，改为 `5` 后画面正常。云海材质输出的是线性分量 ≤ 1 的颜色，因此阈值 5 下云海不参与泛光，实际发光只有太阳盘。
- `setBloomStrength` 与当前值差小于 0.01 时直接返回。
- `setSize` 同时更新 composer 与 bloom pass 的分辨率；`Engine.onResize` 调用。
- `dispose` 释放 composer 的 render target 与 pass。
- 取舍：bloom 属屏幕空间效果，不追求物理正确的线性辉光；通过 threshold 控制只有太阳盘与天空最亮处发光；云海本身输出 LDR 颜色，不参与泛光。
- 若目标设备掉帧，可把 `renderConfig.postprocessing.enabled` 置 false 回退到直接渲染。

## 七、速度感（`GliderController`）

### 纯函数

```ts
export function speedFov(speed: number, cfg: { baseFov: number; maxFov: number; speedForMaxFov: number }): number;
export function targetRoll(sideSpeed: number, cfg: { maxRoll: number; speedForMaxRoll: number }): number;
```

- `speedFov`：`t = clamp(speed / speedForMaxFov, 0, 1)`，`baseFov + (maxFov - baseFov) * t`。
- `targetRoll`：`clamp(-sideSpeed / speedForMaxRoll, -1, 1) * maxRoll`，单位为弧度。

### 应用

- 水平速度取 `velocity` 的 XZ 分量长度；侧向速度取 `velocity · right`。
- 每帧用阻尼（`1 - exp(-k * dt)`）向目标 FOV / roll 靠拢。
- FOV 变化超过 0.01° 时写 `camera.fov` 并 `updateProjectionMatrix()`。
- roll 施加在相机局部 Z 轴：
  1. 每帧先把相机四元数乘以「上一帧 roll 的逆」；
  2. 再乘以新 roll 的四元数，并记录。
- 该逻辑抽成 `applyCameraRoll(camera, previousRoll, nextRoll)` 纯函数，便于单测。
- 不能依赖「鼠标改朝向后四元数里没有上一帧 roll」：`PointerLockControls` 用 YXZ 欧拉分解/重组，roll（z 分量）会被原样保留；跳过移除会让 roll 在鼠标移动时持续累积（实测 0.5 秒可从 8° 累积到 31.5°）。实现中已删除 `change` 监听与 `orientationChanged` 参数。

### 配置

```ts
export const playerConfig = {
  // ...现有字段
  speedFov: { baseFov: 60, maxFov: 72, speedForMaxFov: 55 },
  roll: { maxRoll: 8 * (Math.PI / 180), speedForMaxRoll: 18 },
};
```

数值先按现有 `pushAccel = 60`、`damping = 0.98` 的终速量级估算，浏览器验收时再调。

## 八、配置

`renderConfig` 新增：

```ts
dayCycle: { cycleSeconds: 240, maxElevationDeg: 65, startTime: 0 },
stars: { count: 1200, radius: 2500, color: '#dfe8ff', twinkleSpeed: 1.5 },
postprocessing: { enabled: true, bloomRadius: 0.6, bloomThreshold: 5 },
```

关键帧颜色表放在 `dayCycle.ts` 内部常量，不放进 `config.ts`（结构与插值逻辑绑定）。

## 九、测试

- `dayCycle`：
  - t=0 的太阳方向与 W4 配置向量一致（误差 < 1e-6）；
  - t=0 的光照状态精确等于 W4 的太阳/半球/雾/云海值；
  - t=0.64（午夜）方向 y < 0，星空透明度为 1；
  - `sampleDayLighting` 写入并复用传入对象（同一引用）；
  - 所有输出为有限数值，颜色分量在 [0,1]。
- `stars`：点数与半径、固定种子确定性、`opacity < 0.01` 时不可见、`dispose` 释放几何/材质。
- `postprocessing`：`bloomStrength` 曲线由 `dayCycle` 覆盖；`createPostprocessing` 依赖 WebGL，测试只覆盖配置与 `setBloomStrength` 的阈值逻辑（用假对象）。
- 速度感：`speedFov` 边界（0、极速、超速）、`targetRoll` 正负与 clamp、`applyCameraRoll` 施加/移除后相机朝向不变。
- 现有测试保持通过。

## 十、验收标准

1. 启动画面与 W4 一致；4 分钟内能依次看到黄昏、夜晚星空、日出、白天。
2. 夜晚岛屿轮廓可辨认，星空随相机移动不穿帮，白天星空不可见。
3. 太阳盘有轻微 bloom，岛屿与树石不过曝。
4. 加速时视野拉伸、转弯时机身倾斜，松开后平滑回正。
5. `npm test`、`npx tsc --noEmit`、`npm run build` 通过；推送后 Pages 正常更新。
6. 浏览器实测帧率记录到 spec（沿用 W4 的测法：5 秒采样，记录平均与最差帧）。

### 实测记录（2026-12-03）

- 环境：Chrome（有头）、1283×667 视口、devicePixelRatio 1.5、`npm run dev`。
- 两次 5 秒 rAF 采样（页面置于前台、后处理开启）：平均 58.2 / 58.9 fps，平均帧 17.18 / 16.99 ms，最差帧 33.4 / 33.5 ms。对比 W4 的 60.0 fps / 最差 17.1 ms，开销来自 bloom 与 OutputPass，仍在 60 fps 档。
- 昼夜：4 分钟周期内确认黄昏→夜晚→日出→白天；深夜天空为深蓝黑，星空关闭/开启切换正常（`starOpacity` 1 时可见 1200 个点）。
- 自动化浏览器禁止 Pointer Lock，鼠标抬头看星空与「加速 + 转弯」手感无法脚本复现；星空通过运行时抬头与临时改色确认渲染，速度感的数学路径由单测覆盖，手感待人工验收。

## 十一、风险与对策

| 风险 | 对策 |
|---|---|
| bloom 全屏 pass 掉帧 | 配置开关 `postprocessing.enabled`；必要时降分辨率或关 bloom |
| PointerLockControls 与 roll 的四元数互相覆盖 | 每帧先无条件移除上一帧 roll 再叠加，抽纯函数测试；异常时退化为仅 FOV |
| 夜晚太黑看不清岛 | 半球光保底 0.25、雾色不用纯黑；浏览器验收逐档调 |
| 4 分钟循环过快导致眩晕 | `cycleSeconds` 可配置；验收时确认节奏 |
| 颜色关键帧与 W4 不一致导致启动跳变 | t=0 状态用测试锚定 W4 配置值 |
