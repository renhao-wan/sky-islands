# Sky Islands — W7 天气系统设计

日期：2026-12-04
状态：待评审
上游：W1–W6 已上线（`https://renhao-wan.github.io/sky-islands/`）

## 一、背景与目标

W1–W6 已经完成程序化岛群、流式加载、云海、昼夜、灯塔与通关。世界是美的，但天气永远是晴天。W7 加入会变化的自然环境，让同一段航线每次飞起来不一样：

> 晴空会转阴、下雨、起雾、下雪，局部还有飓风带；风把航线吹偏，雨雪压低升力，雾让灯塔光柱成为唯一路标。

一句话验收：连续飞 4 分钟，能经历至少一次天气转变；飞进飓风带能明显感到侧风、颠簸、暴雨与闪电，但不会失控。

## 二、范围

### 包含

- 全局天气阶段循环：晴、雨、雾、雪、飓风，3.5 分钟一阶段，25 秒平滑过渡
- 局部修正：高海拔区域的雪、世界中 3–5 个飓风带
- 飞行影响：风改变地速与航线、湍流造成姿态颠簸、雨雪增加下沉率
- 渲染：雨线、雪花、雾浓度、飓风带的暗色云柱与闪电
- HUD：天气名、风向箭头、风速
- 音效：雨声、雷声，复用现有风声
- 全部参数集中在 `weatherConfig`

### 不包含

- 天气对灯塔点亮判定、飞行环判定的影响
- 冰雹、龙卷风、沙尘暴等额外天气
- 云层体积化、屏幕空间雨滴、湿身/结冰等材质效果
- 存档、天气预报、玩家手动切换天气
- 移动端触控、手柄

## 三、玩家体验

### 3.1 全局阶段

- 每局开始时按种子洗牌一个五阶段循环：`clear / rain / fog / snow / storm`。
- 每阶段 210 秒；最后 25 秒与下一阶段交叉淡化，参数连续变化，不跳变。
- 同一局内阶段顺序固定，方便玩家形成预期；换一局顺序不同。

### 3.2 局部修正

- **雪线**：玩家高度 220 m 起出现局部飘雪，320 m 达到满强度。全局 `snow` 阶段则全图下雪。全局降雨阶段或飓风带内保持降雨，不叠加局部雪；进入飓风带时局部雪随强度连续淡出，边界处不会瞬间清零。
- **飓风带**：3–5 个圆形区域，半径 170–240 m，中心与出生点水平距离至少 400 m。带内叠加切向风、强湍流、暴雨与闪电；远处能看到暗色云柱。

### 3.3 飞行影响

| 天气 | 风速 | 湍流 | 额外下沉 | 能见度 |
|---|---|---|---|---|
| 晴 | 3 m/s | 0 | 0 | 最好 |
| 雨 | 11 m/s | 0.25 | 0.8 m/s | 下降 |
| 雾 | 2 m/s | 0.08 | 0.2 m/s | 最差 |
| 雪 | 8 m/s | 0.35 | 1.1 m/s | 下降 |
| 飓风 | 26 m/s | 0.9 | 2.2 m/s | 下降 |

- **风**：地速 = 空速 + 风。顺风变快、逆风变慢、侧风把航线吹偏，需要压坡修正。
- **湍流**：只作用于机身与相机的视觉姿态，不直接改飞行状态，避免噪声让操控失控。幅度随湍流强度线性增长。
- **下沉**：每帧在竖直速度上叠加额外下沉，雨雪中爬升更吃力。
- **飓风带**：在全局天气之上再叠加最多 16 m/s 的切向风与 1.0 的湍流；总风速上限 30 m/s、湍流上限 1.4，保证可控。
- 天气不改变灯塔判定距离；最差能见度下灯塔光柱仍可见（见 4.4）。

## 四、技术设计

### 4.1 数据层：`src/world/weather.ts`（纯函数）

```ts
export type WeatherKind = 'clear' | 'rain' | 'fog' | 'snow' | 'storm';

export interface WeatherSample {
  kind: WeatherKind;
  /** 当前阶段强度，过渡时在 0..1 之间。 */
  intensity: number;
  /** 水平风，m/s，世界坐标。 */
  windX: number;
  windZ: number;
  windSpeed: number;
  /** 0..1.4。 */
  turbulence: number;
  /** 额外下沉，m/s。 */
  sinkBoost: number;
  /** 指数雾密度，1/m。 */
  fogDensity: number;
  precipitation: 'none' | 'rain' | 'snow';
  /** 0..1。 */
  precipitationIntensity: number;
  /** 0..1，闪电活跃度。 */
  lightning: number;
  /** 0..1，所在飓风带强度。 */
  hurricane: number;
}

export interface HurricaneZone {
  x: number;
  z: number;
  radius: number;
}

export interface WeatherField {
  zones: readonly HurricaneZone[];
  sample(
    position: { x: number; y: number; z: number },
    time: number,
    target?: WeatherSample,
  ): WeatherSample;
  phaseAt(time: number): WeatherKind;
}

export function createWeather(
  seed: number,
  spawn: { x: number; z: number },
  config?: WeatherConfig,
): WeatherField;

/** 飓风带强度：中心 1，边缘 0，用 smoothstep 衰减。 */
export function hurricaneStrengthAt(
  zones: readonly HurricaneZone[],
  x: number,
  z: number,
): number;

/** 高度对局部降雪的贡献：220 m 起、320 m 满。 */
export function snowStrengthAt(y: number): number;
```

`WeatherConfig` 的形状与 `src/config.ts` 中的 `weatherConfig` 一致（见第五节），实现中用 `typeof weatherConfig` 导出，避免两份定义漂移。`sample` 支持传入 `target` 复用同一个对象，集成层每帧复用它，天气采样不产生每帧分配。

实现要点：

- 阶段序列用 `mulberry32(seed)` 对五个阶段洗牌，循环取用；`phaseAt` 只依赖时间，可确定性测试。
- 每个阶段用种子生成一个风向偏移，避免每局风向完全一样。
- 过渡：阶段内前 185 秒保持当前阶段，后 25 秒对下一阶段做 `smoothstep` 混合。混合的是每种天气的参数，不是枚举；`kind` 取当前阶段，`intensity` 表示混合权重。
- 全局风向随时间缓慢旋转：`angle = 0.008 * time + 阶段偏移`；`windX = cos(angle) * speed`，`windZ = sin(angle) * speed`。
- 飓风带位置：从出生点水平距离 400–1200 m 的环形区域内拒绝采样，最多尝试 32 次；不足时保留已生成的数量。
- 飓风带风：以带心为原点，叠加逆时针切向风与少量向心风；带内降雨强度取 `max(全局, hurricane)`。
- 最终 `fogDensity`、`lightning`、`turbulence`、`windSpeed` 都取全局与局部的较大值，并夹在上限内。

### 4.2 物理层：`src/player/weatherEffects.ts`（纯函数）

```ts
export interface MutableVelocity {
  x: number;
  y: number;
  z: number;
}

/** 地速 = 空速 + 风；额外下沉叠加到竖直速度。 */
export function applyWeatherToVelocity(
  velocity: MutableVelocity,
  sample: WeatherSample,
): void;

/** 视觉颠簸：返回叠加到机身俯仰/坡度的微小角度。 */
export function turbulenceOffset(
  time: number,
  strength: number,
): { pitch: number; bank: number };
```

- `applyWeatherToVelocity`：`velocity.x += windX`、`velocity.z += windZ`、`velocity.y -= sinkBoost`。调用点在 `GliderController` 里 `flightVelocity` 之后、位置积分之前，风力因此同时作用于位置积分与地形碰撞。
- `turbulenceOffset`：两组不同频率的正弦叠加，`strength = 1` 时俯仰约 ±2.9°、坡度约 ±3.4°。
- 湍流不写入 `flight.pitch` / `flight.bank`。机身姿态与相机坡度的目标值改为 `flight.bank + turbulence.bank`、`modelPitch + turbulence.pitch`，仍走原有的平滑插值，画面不会抖成噪声。

### 4.3 渲染层：`src/render/weatherVisuals.ts`

```ts
export interface WeatherVisuals {
  group: Group;
  /**
   * @param playerVelocity 玩家速度；缺省按 0 处理（调试/旧调用兼容）。
   * @param dt 本帧时长（秒）；缺省时用内部相邻 time 差兜底并 clamp 到 [0, 0.1]。
   */
  update(
    sample: WeatherSample,
    cameraPosition: Vector3,
    time: number,
    playerVelocity?: Vector3,
    dt?: number,
  ): void;
  dispose(): void;
}

export function createWeatherVisuals(
  scene: Scene,
  zones: readonly HurricaneZone[],
): WeatherVisuals;
```

- **雨**：`LineSegments` + `ShaderMaterial`，约 1800 条，分布在相机周围 60×44×60 的盒子里。几何只存每个顶点的 0..1 随机种子和 `aEndpoint`（0/1，区分线段两端）；顶点着色器用 `mod(seed·box + uDrift, box) − box/2` 求位置，其中 `uDrift` 是相对速度（风 − 玩家速度，竖直含下落速度）的逐帧积分（`drift += velocity·dt`），再沿当前速度方向把第二端点后移 1.4 m——风把雨丝吹斜，玩家速度把雨丝拉长。CPU 每帧只更新 uniform，不重写、不上传顶点。用积分而不是「瞬时速度 × 绝对时间」，玩家转弯/加减速时不会出现 `t·dv/dt` 项导致的整场粒子跳变。
- **雪**：`Points` + `ShaderMaterial`，约 2500 个，盒子 80×52×80；同样用种子 + 累积 `uDrift` 在顶点着色器算位置（下落 2.4 m/s），并叠加基于绝对时间的周期水平飘动；`gl_PointSize = size·(300/−mvPosition.z)` 做距离衰减，片元用 `gl_PointCoord` 画圆形软点。雨雪下落速度不同，各自维护独立的 drift 累积。
- 两套几何都跟随相机移动，只有对应降水类型可见，透明度由混合后的 `precipitationIntensity` 驱动。粒子盒以相机为中心、半径约 30 m，不在相机后方的少量顶点可接受，不额外做视锥剔除。
- **飓风带**：每个带一根半透明深灰圆柱（半径等于带半径，高 420，底在 y=0，颜色 `#3a4759`、基础不透明度 0.2，1600 m 内可见）；远处作为暗色云柱辨识。
- 所有粒子材质 `depthWrite: false`、`transparent: true`，不参与后处理之外的额外 pass。

### 4.4 环境与闪电：`src/render/weatherFx.ts`

```ts
export interface WeatherFxOptions {
  /** 每次闪电触发时回调，delaySeconds 是雷声相对闪光延迟。 */
  onLightning?: (delaySeconds: number) => void;
}

export interface WeatherFx {
  /** 每帧调用；返回 0..1 的闪电亮度，供全屏闪光层使用。 */
  update(sample: WeatherSample, dt: number): number;
  dispose(): void;
}

export function createWeatherFx(scene: Scene, options?: WeatherFxOptions): WeatherFx;
```

- 每帧把 `scene.fog.density` 向 `sample.fogDensity` 以 `dampFactor(dt, 2)` 逼近；雾色保持昼夜系统的颜色，不接管光照。
- 雾密度上限 `0.003`。three 的 `FogExp2` 透射率是 `exp(-(density·d)²)`，不是 `exp(-density·d)`：密度 0.0028 时，600 m 处透射率约 6%，1200 m 处约 1e-5（近乎全遮蔽），因此最差能见度下远处的岛体与飞行环基本不可见。灯塔光柱使用自定义 `ShaderMaterial`（不含雾 chunk，材质 `fog` 默认 false），不受 `scene.fog` 影响，雾中仍能看见光柱轮廓。
- 闪电：`lightning > 0` 时按 4–9 秒随机间隔触发，单次闪光 0.12 秒，输出亮度 0–1；无闪电时返回 0。触发时同时调用 `onLightning`，雷声延迟按 0.3–1.5 秒随机。
- 全屏闪光由一个独立 DOM 层实现（`position:fixed; inset:0; z-index:5; pointer-events:none; background:#eaf2ff`），透明度由返回值驱动，不做额外后处理。`z-index` 低于开始界面的 10 与 HUD 的 20/30，闪电不会盖住开始界面、进度与通关面板。

### 4.5 集成：`src/main.ts` 与 `GliderController`

- `main.ts` 创建 `createWeather(seed, spawn)`，把 `sample` 回调传给 `GliderController`，新增参数与现有 `sampleLift` 同级：

```ts
(x, y, z, time) => weather.sample({ x, y, z }, time, weatherSample)
```

- `GliderController.update` 在 `flightVelocity` 之后调用 `applyWeatherToVelocity`；在姿态平滑处叠加 `turbulenceOffset`。
- `engine.onUpdate` 中依次调用 `weatherVisuals.update`、`weatherFx.update`，并把闪电亮度写到 DOM 闪光层。
- HUD 每次采样后更新天气条。

### 4.6 HUD：`src/ui/hud.ts`

新增：

```ts
/**
 * text 由 `formatWeatherText(label, windSpeed)` 生成，例如 `雨 · 12 m/s`。
 * windDegrees 是风吹向的方位角：0 = 北，90 = 东，顺时针。
 * 箭头指向风吹去的方向。
 */
setWeather(text: string, windDegrees: number): void;
```

- 在「飞行环」面板下方新增一个天气 pill：`雨 · 11 m/s`，右侧一个箭头按 `windDegrees` 旋转。
- 风向角先归一化到 0–360 再显示；箭头用 `transform: rotate()`。
- 只在文字或角度变化超过 1° 时更新 DOM，避免每帧重排。
- 与现有 pill 一样 `pointer-events: none`。

### 4.7 音效：`src/audio/audio.ts`

新增：

```ts
setWeather(rain: number): void; // 0..1
playThunder(delaySeconds: number): void;
```

- 雨声：白噪声经 highpass 900，增益随 `rain` 变化；风声继续由 `setSpeed` 按速度驱动，不再由天气单独加成。
- 雷声：低频噪声脉冲，按闪电距离延迟 0.3–1.5 秒播放。
- 静音键 M 对新增音频同样生效。

## 五、配置

在 `src/config.ts` 新增 `weatherConfig`：

```ts
export const weatherConfig = {
  phaseSeconds: 210,
  transitionSeconds: 25,
  windDirectionRate: 0.008,
  // 各天气阶段的基础参数
  windSpeed: { clear: 3, rain: 11, fog: 2, snow: 8, storm: 26 },
  turbulence: { clear: 0, rain: 0.25, fog: 0.08, snow: 0.35, storm: 0.9 },
  sinkBoost: { clear: 0, rain: 0.8, fog: 0.2, snow: 1.1, storm: 2.2 },
  fogDensity: { clear: 0.00035, rain: 0.0009, fog: 0.0028, snow: 0.0012, storm: 0.0014 },
  precipitation: { clear: 'none', rain: 'rain', fog: 'none', snow: 'snow', storm: 'rain' },
  snowAltitude: { start: 220, full: 320 },
  hurricane: {
    countMin: 3,
    countMax: 5,
    radiusMin: 170,
    radiusMax: 240,
    minDistanceFromSpawn: 400,
    windMax: 16,
    turbulence: 1,
    rain: 1,
  },
  lightning: {
    intervalMin: 4,
    intervalMax: 9,
    flashSeconds: 0.12,
    thunderDelayMin: 0.3,
    thunderDelayMax: 1.5,
  },
  maxWindSpeed: 30,
  maxTurbulence: 1.4,
  maxFogDensity: 0.003,
  particles: {
    rain: {
      count: 1800,
      box: { x: 60, y: 44, z: 60 },
      fallSpeed: 55,
      length: 1.4,
      opacity: 0.5,
      color: '#bcd6ee',
    },
    snow: {
      count: 2500,
      box: { x: 80, y: 52, z: 80 },
      fallSpeed: 2.4,
      size: 0.55,
      sway: 0.35,
      opacity: 0.85,
      color: '#ffffff',
    },
  },
  hurricaneColumn: {
    height: 420,
    color: '#3a4759',
    opacity: 0.2,
    visibleRange: 1600,
  },
  fogApproachRate: 2,
  flashLayer: { zIndex: 5, opacity: 0.55 },
};
```

## 六、测试策略

- `weather.test.ts`（纯函数，不碰 WebGL）：
  - 同一种子生成的阶段序列一致，不同种子不同
  - `phaseAt` 在阶段边界正确，过渡期间参数连续、无跳变
  - 飓风带中心强度 1、边缘 0、带外 0
  - 雪线：220 m 以下为 0，320 m 以上为 1，中间线性
  - 风向量模长等于 `windSpeed`，风向随时间变化
  - 叠加飓风后风速与湍流不超过上限
- `weatherEffects.test.ts`：
  - 风按向量叠加到水平速度
  - 额外下沉从竖直速度中扣除
  - `turbulenceOffset` 在 strength 0 时为 0，幅度随 strength 增长且连续
- `weatherLabel.test.ts`：五种天气文案、`hurricane > 0.15` 与 `lightning > 0.4` 两条飓风分支、文本格式化
- `hud.test.ts`：风向角归一化（0–360）
- 渲染层只测可抽出的纯函数（雾密度逼近、闪电间隔、`advanceDrift` / `particleVelocity`）；`weatherVisuals.test.ts` 在 Node 里构造 three 对象（不创建 WebGL 上下文），只断言 uniform 与顶点缓冲不被重写。

## 七、验收标准

1. 连续飞行 4 分钟，至少经历一次天气阶段变化，过渡平滑、无参数跳变。
2. 雨、雪、雾各有可见的粒子或能见度变化；高海拔能看到雪。
3. 侧风能把航线吹偏，HUD 风向箭头与实际风向一致；顺风/逆风速度差可感知。
4. 飞进飓风带能感到明显侧风、颠簸、暴雨与闪电；不操作时也不会立刻失控坠毁。
5. 最差能见度下仍能看见灯塔光柱并完成点亮。
6. `npx tsc --noEmit`、`npx vitest run`、`npm run build` 全部通过；W1–W6 的昼夜、灯塔、飞行环、云海、通关行为不回退。
7. 桌面端 60 fps 目标下，天气系统新增开销不超过 3 ms/帧（以现有自动化环境为参照，允许帧率本身较低）。参考基线：Intel UHD / 1924×1000 / pixelRatio 1.5。
