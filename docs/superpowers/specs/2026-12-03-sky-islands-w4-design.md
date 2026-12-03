# Sky Islands — W4 天空、云海、雾与树石设计

日期：2026-12-03
状态：待评审
前置：W1 完成单岛与飞行；W2 完成多岛、chunk 与 LOD；W3 的材质/顶点色/光照验收已在 W1 达成。

## 一、目标

为多岛世界补上四层视觉：

- 固定黄昏偏暖的天空与太阳。
- 岛群下方缓慢翻涌、无限延伸的云海。
- 与天空色调一致的指数雾，拉开远近层次。
- 近处岛面上的低多边形树与石。

一句话验收：飞行时天空有渐变与太阳、岛下云海翻涌且无边界、远岛隐入雾中、近岛有树石，画面能直接截帧当封面。

## 二、范围

### 包含

- `Sky`（Preetham）天空与固定太阳方向
- 自研 GLSL fbm 云海 `ShaderMaterial`、两层滚动、太阳明暗、边缘淡出、跟随相机
- `FogExp2` 雾
- 程序化树/石几何与每岛 `InstancedMesh`
- 配置集中、单元测试、浏览器验收与部署

### 不包含

- 昼夜循环、太阳运动、光色随时间变化（W5）
- 后处理 bloom、色调映射调整（W5）
- 云海与玩家的碰撞、云海消散通关演出（W6）
- 树石与玩家的碰撞
- 树石的 LOD 或分帧生成（先直接生成，性能不达标再优化）

## 三、固定时刻与光照

- 太阳方向：归一化后的 `(-0.55, 0.55, 0.35)`，表示下午偏西、约 40° 仰角。
- 天空：`three/addons/objects/Sky.js`，scale 设为 450000，参数：
  - `turbidity = 6`
  - `rayleigh = 2`
  - `mieCoefficient = 0.005`
  - `mieDirectionalG = 0.8`
  - `cloudCoverage = 0.4`、`showSunDisc = 1`：显式 pin 住 three 0.187 的默认值，避免升级后内建云层与太阳盘静默变化
  - `sunPosition` = 太阳方向
- `DirectionalLight`：位置 = 太阳方向 × 500，颜色 `#fff2e0`，强度 2.0。
- `HemisphereLight`：天空 `#bfd8ff`、地面 `#c8b8a0`、强度 0.8。
- 场景不再设置纯色 `background`（由 Sky 覆盖）。
- 雾颜色取天空地平线附近的暖灰蓝 `#cfe3f2`。

## 四、云海 `render/seaOfClouds.ts`

### 几何与跟随

- `PlaneGeometry(4000, 4000, 32, 32)`，`rotateX(-π/2)`。
- 材质 `ShaderMaterial`，`transparent: true`、`depthWrite: false`、`side: DoubleSide`。
- 平面高度固定 `y = -120`。
- 每帧把平面水平位置设为相机 `x/z`，高度不变；这样玩家飞多远都不会看到平面边缘。

### Uniforms

| 名称 | 类型 | 说明 |
|---|---|---|
| `uTime` | float | 秒，驱动滚动与起伏 |
| `uSunDirection` | vec3 | 归一化太阳方向 |
| `uCloudColor` | vec3 | 云的基础色，暖白 `#f3ead9` |
| `uShadowColor` | vec3 | 云的暗部色，淡蓝灰 `#9fb3c8` |
| `uFogColor` | vec3 | 雾色，用于远处混合 |
| `uOpacity` | float | 全局透明度，默认 1 |

### 顶点着色器

- 用两组正弦叠加做低频起伏：`y += sin(x * 0.004 + uTime * 0.15) * 2.0 + sin(z * 0.005 - uTime * 0.11) * 1.5`。
- 传递世界坐标与局部水平距离给片元。

### 片元着色器

- 自写 2D value noise：整数格哈希 + 平滑插值；`fbm` 叠加 4 层（频率 ×2、振幅 ×0.5）。
- 两层滚动采样：
  - `n1 = fbm(uv * 0.0012 + vec2(uTime * 0.008, uTime * 0.004))`
  - `n2 = fbm(uv * 0.0021 - vec2(uTime * 0.012, uTime * 0.006))`
  - `density = n1 * 0.65 + n2 * 0.45`
- 云团形状：`cloud = smoothstep(0.35, 0.75, density)`。
- 光照：用密度差近似梯度，取与太阳水平方向的点积，决定 `mix(shadowColor, cloudColor, light)`。
- 透明度：`alpha = cloud * uOpacity * edgeFade`，其中 `edgeFade = 1 - smoothstep(1500, 2000, distanceToCameraXZ)`。
- 远处与雾色混合：`color = mix(color, uFogColor, smoothstep(1200, 2000, dist))`。
- 片元丢弃：`alpha < 0.01` 时 `discard`。

## 五、雾 `render/fog.ts`

- 导出 `createFog(): FogExp2`，颜色 `#cfe3f2`，密度 `0.00035`。
- 由 `Engine` 设置到 `scene.fog`。
- 参数集中放在 `renderConfig.fog`，便于 W5 接入昼夜时替换颜色。

## 六、树石 `world/scatter.ts`

### 摆放点

- `scatterPositions(spec: IslandSpec, count: number): Array<{ x: number; z: number; y: number; scale: number; rotation: number; kind: 'tree' | 'rock' }>`
- 只有第二项起随机，第一项由 spec 派生：用 `mulberry32(spec.seed ^ 0x5bd1e995)`。
- 采样：极坐标 `r = radius * sqrt(rand()) * 0.9`，`angle = rand() * 2π`，得到相对岛心的 `dx/dz`。
- 用该岛的 `createHeightSampler(spec)` 采样高度；丢弃归一化高度 `> 0.75`（雪线以上）的点。
- 坡度检查：在 `(x±2, z)` 与 `(x, z±2)` 采样，若最大高差 > 3 则丢弃。
- 数量：`clamp(floor(radius / 2), 10, 60)`。
- 按随机值分配：约 70% 树、30% 石；每项带 0.6–1.4 的缩放与随机旋转。
- 坐标语义：返回的 `x/z` 是相对岛心的局部坐标，`y` 是该点的世界高度（岛 mesh 位于 `(centerX, 0, centerZ)`，因此局部 y 等于世界高度），实例矩阵直接使用 `(x, y, z)`。

### 实例化

- 树几何：`CylinderGeometry(0.3, 0.45, 2.4, 5)` 树干 + `ConeGeometry(1.8, 4.5, 6)` 树冠，合并为一个几何（树干在下、树冠在上）。
- 石几何：`IcosahedronGeometry(1.2, 0)` 顶点轻微随机位移。
- 材质：共享的 `MeshStandardMaterial`，树绿 `#4f7a3a`、石灰 `#8a8175`，`flatShading: true`。
- 每岛两个 `InstancedMesh`（树、石），实例矩阵使用岛局部坐标（`mesh.position` 为岛心），挂为岛 mesh 的子节点。
- 只在 `distance ≤ 1100` 且 `LOD < 2`（细网格）时创建树石；LOD 的 1100/990 迟滞同时作为挂载/卸载迟滞，避免边界抖动反复重建。LOD 切到 2 时 `dispose()` 并从父节点移除。由于 1100 早于透明度淡出带（1300–1500），树石不参与透明度变化，始终不透明。

### World 集成

- `World` 在每次调度时根据岛中心距离决定是否创建/移除树石。
- `World` 的 `dispose()` 一并释放树石实例。
- 树石数量与距离阈值放在 `renderConfig.scatter`。

## 七、文件结构

```
新增 src/render/sky.ts           createSky(sunDirection)
新增 src/render/seaOfClouds.ts   createSeaOfClouds(config) + update(time, camera)
新增 src/render/fog.ts           createFog()
新增 src/world/scatter.ts        scatterPositions / createScatterForIsland / disposeScatter
修改 src/config.ts               renderConfig（太阳、天空、云海、雾、树石）
修改 src/core/Engine.ts          创建 Sky、云海、雾；暴露 sunDirection；每帧更新云海
修改 src/world/World.ts          按距离管理树石
修改 src/main.ts                 若 Engine 已负责则无需改动
```

## 八、性能预算

| 指标 | 目标 |
|---|---|
| 云海 | 1 个 draw call，片元 4 层 fbm |
| 树石 | 1100 内约 55 岛 × 2 个 InstancedMesh |
| 树石实例 | 每岛 10–60，合计约 2000 |
| 单帧 | 以浏览器实测 60fps 为准；掉帧时先减云海到 3 层 fbm，再减树石数量 |

实测记录（2026-12-03，Chrome / Windows 11，DPR 1.5，视口 1283×667，实际渲染约 1925×1000）：
出生点开始界面、出生岛与相邻岛同屏，5 秒采样 301 帧，平均 60.0 fps，最差单帧 17.1 ms。
云海片元为 `n1`、`n2` 与两次梯度差共 4 次 fbm（16 次 value noise）；目标硬件掉帧时先合并梯度采样或降到 3 层。

## 九、测试

- `scatterPositions`：确定性、数量、位置在岛半径内、归一化高度不超雪线、包含树与石两类。
- `createSky` / `createFog` 的参数组装（纯配置断言）。
- 云海 shader 的 uniform 初始值与 `edgeFade` 公式可抽纯函数测试。
- 现有 66 个测试保持通过。
- 视觉与帧率由浏览器验收（截图至少覆盖：俯瞰云海、近岛树石、远景雾）。

## 十、验收标准

1. 天空有渐变与太阳，雾让远近层次分明。
2. 岛下云海翻涌，跟随相机移动，飞远不出现平面边界。
3. 1100 内的岛面有树石（LOD 迟滞区内以 LOD<2 为准），远处岛只有地形与裙边。
4. 云海、树石、多岛同屏时帧率可接受（记录实测值）。
5. `npx vitest run`、`npx tsc --noEmit`、`npm run build` 全部通过，推送后 Pages 正常更新。

## 十一、风险与对策

| 风险 | 对策 |
|---|---|
| 云海全屏 fbm 掉帧 | 先 4 层；掉帧降到 3 层或缩小滚动采样频率 |
| 透明排序导致云海遮挡树石异常 | 云海 `depthWrite: false`、`renderOrder = -1`；树石不透明 |
| 树石 draw call 偏高 | 限制在 1100 内、共享几何与材质；必要时把树石合并为一个 InstancedMesh 的两种几何 |
| Sky 与雾色不协调 | 雾色取天空地平线近似值，浏览器里按截图微调 |
| 云海高度与岛裙边穿插 | 云海固定在 y=-120（低于最大振幅岛的裙边底部），必要时下调 |
