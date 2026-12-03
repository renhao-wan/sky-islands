# Sky Islands — W2 多岛世界与 LOD 设计

日期：2026-12-03
状态：待评审
前置：W1 垂直切片（单岛、飞行、碰撞、Pages 部署）已完成并上线。

## 一、目标

把一个固定单岛扩展成无限岛群：

- 世界按 200×200 的 cell 划分，由确定性哈希决定每格是否有岛、岛的大小与高度。
- 玩家飞到哪，附近的岛自动激活；远离后卸载。
- 每座岛按距离换三档精细度（128/64/32 段），带迟滞避免抖动。
- 岛屿在激活/卸载边界用透明度淡入淡出。
- 碰撞只对玩家当前所在的岛生效，岛间空隙自由飞行。

一句话验收：飞行时新岛在远处淡入、离开后淡出并卸载，近处细节明显、远处面数低，全程不卡顿。

## 二、范围

### 包含

- cell 哈希与 `IslandSpec` 生成（55% 概率、半径 60–140、高度系数 0.6–1.4）
- 每岛独立 Perlin 噪声实例与高度采样
- 多岛网格工厂与三档 LOD 几何缓存
- World 调度：激活/卸载（1500/2000 迟滞）、LOD 切换（500/1100，10% 迟滞）、透明度
- 碰撞改为「当前所在岛」查询
- 单元测试：哈希确定性、参数范围、LOD 迟滞、透明度、高度采样
- 浏览器验收与部署

### 不包含

- 雾、云海、天空、后处理（W3–W5）
- 树石实例化（W3）
- 灯塔、HUD、昼夜循环（W5–W6）
- 跨岛重叠区的地形融合（取最高地表即可）
- 异步/分帧生成几何（W2 直接同步生成，若造成明显卡顿再优化）

## 三、数据模型

```ts
export interface IslandSpec {
  cellX: number;
  cellZ: number;
  seed: number;
  centerX: number;
  centerZ: number;
  radius: number;     // 60–140
  amplitude: number;  // 45 × heightScale，heightScale ∈ [0.6, 1.4]
}
```

每座岛的网格、高度采样、顶点色归一化全部以 `IslandSpec` 为输入，不再读取全局单例参数。

## 四、模块设计

### 4.1 格子哈希 `world/cellHash.ts`

- `cellSeed(cellX, cellZ): number`：把全局世界种子 `worldConfig.seed` 与 cell 坐标一起做 32 位整数混合哈希，同输入永远同输出；换全局种子即得到一张全新的地图。
- `islandSpecForCell(cellX, cellZ): IslandSpec | null`：
  - 用 `mulberry32(cellSeed)` 生成随机序列，固定消耗顺序：存在roll、半径roll、高度roll、偏移Xroll、偏移Zroll。
  - cell (0,0) 强制存在，保证出生点有岛。
  - 其余 cell 以 55% 概率存在。
  - 半径 `60 + roll * 80`，高度系数 `0.6 + roll * 0.8`，振幅 `45 * heightScale`。
  - 岛心 = cell 中心 + 偏移（±30），允许岛体越过 cell 边界。
- `cellsAround(cellX, cellZ, radiusInCells): Cell[]`：返回以给定 cell 为中心的方形 cell 列表，`radiusInCells` 为向外扩展的格数（1 表示 3×3，9 表示 19×19）。

### 4.2 高度采样 `world/heightfield.ts`（重构）

- 新增 `createHeightSampler(spec: IslandSpec): (x: number, z: number) => number`：
  - 内部为该岛创建独立的 `PerlinNoise(spec.seed)`。
  - 公式与 W1 相同：`fbm(x * noiseScale, z * noiseScale) * smoothstep(1, 0.6, r) * amplitude`，其中 `r` 使用该岛自己的中心与半径。
  - 半径外返回 0。
- 删除 W1 的全局 `sampleHeight`、`islandRadius`、`islandCenter`、`isInsideIsland`。
- `smoothstep` 保留并导出。

### 4.3 LOD 与透明度 `world/lod.ts`

纯函数，便于测试：

```ts
export type LodLevel = 0 | 1 | 2;
export const LOD_SEGMENTS = [128, 64, 32] as const;

export function selectLod(distance: number, current: LodLevel): LodLevel;
export function lodOpacity(distance: number): number;
```

LOD 规则（带迟滞）：

| 当前档 | 升档条件 | 降档条件 |
|---|---|---|
| 0 | 距离 > 500 → 1 | — |
| 1 | 距离 < 450 → 0 | 距离 > 1100 → 2 |
| 2 | 距离 < 990 → 1 | — |

透明度：`lodOpacity(d) = clamp((1500 - d) / 200, 0, 1)`。距离 ≤1300 全不透明，1300–1500 线性到 0，1500 以上透明但保留到 2000 卸载。

### 4.4 岛屿网格 `world/IslandChunk.ts`（重构）

- `buildIslandGeometry(spec, segments): BufferGeometry`：W1 的地形 + 裙边逻辑，参数来自 spec；顶点色仍按该岛实际最高点归一化。
- 每座岛一个 `IslandInstance`：

```ts
interface IslandInstance {
  spec: IslandSpec;
  sampler: (x: number, z: number) => number;
  mesh: Mesh;
  material: MeshStandardMaterial;
  lod: LodLevel;
  geometries: Array<BufferGeometry | null>; // 三档缓存
}
```

- `createIslandInstance(spec, initialLod = 2): IslandInstance`：按距离用 `lodForDistance` 选择初始档位（≤500 → 0、≤1100 → 1、其余 → 2），只生成该档几何，避免激活时一次性生成三档，也避免 2→1→0 的连续重建。
- `setIslandLod(instance, lod)`：缓存命中则直接切换，否则生成并缓存后切换；替换 `mesh.geometry`，不重建材质。
- 每岛独立材质（`vertexColors + flatShading`），以便单独控制透明度；`lodOpacity` 变化时设置 `material.opacity`，并在 `opacity < 1` 时开启 `transparent`，回到 1 时关闭。
- `disposeIsland(instance)`：释放三档 geometry、材质，从场景移除。

### 4.5 World 调度 `world/World.ts`

```ts
export class World {
  constructor(scene: Scene);
  update(dt: number, playerPosition: Vector3): void;
  sampleGround(x: number, z: number): { height: number } | null;
  get activeCount(): number;
  dispose(): void;
}
```

- 内部 `Map<string, IslandInstance>`，key 为 `"cellX,cellZ"`。
- 每 0.2 秒做一次调度：
  - 扫描玩家周围 `ceil((1500 + 140) / 200) = 9` 圈的 cell（19×19）。
  - cell 中心距离 ≤1500 且未加载 → 生成 `IslandSpec` 并创建实例。
  - 已加载实例中心距离 >2000 → 卸载并释放资源。
- 每帧：
  - 对每个实例用 `selectLod` 计算目标档位，变化则切换。
  - 用 `lodOpacity` 更新材质透明度。
- `sampleGround(x, z)`：遍历激活实例，取所有包含该点的岛中 `sampler(x,z)` 的最大值；都不包含则返回 `null`。重叠区取最高地表。

### 4.6 碰撞 `player/GliderController.ts`

- 构造参数增加 `world: World`。
- 每帧记录上一帧位置后移动，然后用 `world.sampleGround` 查询：
  - 返回 `null`（岛间）→ 不做碰撞，自由飞行。
  - 返回高度 → 沿用 W1 的「上一帧在地表上方才夹持」逻辑。
- 删除对 `sampleHeight` / `isInsideIsland` 的直接依赖。

### 4.7 接线 `main.ts` 与配置 `config.ts`

- `main.ts`：创建 `World(engine.scene)`，把 `world` 传给控制器；每帧 `world.update(dt, controller.position)`。
- `config.ts` 新增 `worldConfig` 下的 W2 参数：`cellSize`、`islandChance`、`radiusMin/Max`、`heightScaleMin/Max`、`activateRange`、`deactivateRange`、`lodDistances`、`fadeStart`、`fadeEnd`、`scheduleInterval`。
- 出生点放在 cell (0,0) 的岛上方，朝向世界原点附近。

## 五、性能预算

| 指标 | 目标 |
|---|---|
| 激活岛数 | 约 100（1500 半径 + 200 cell + 55% 密度的必然结果；早期文档的 6–10 与参数矛盾，以此为准） |
| 单岛三角形 | LOD0 约 32k，LOD1 约 8k，LOD2 约 2k |
| 总 draw call | 与激活岛数同阶（每岛 1 个合并 mesh），依靠视锥剔除、LOD、不可见岛 `visible=false` 控制 |
| 调度开销 | 每 0.2 秒 361 次哈希检查 |
| 单帧 | 以浏览器实测 60fps 为准 |

三档几何缓存的内存上限约为 10 座岛 × 22k 顶点，可控。

## 六、测试

- `cellHash.test.ts`：确定性、出生 cell 必有岛、参数范围、1000 个 cell 的存在率在 45%–65%。
- `lod.test.ts`：三档切换阈值与 10% 迟滞、透明度分段与夹紧。
- `heightfield.test.ts`（迁移）：按 spec 采样、半径外为 0、不同 seed 不同、输出非负。
- `IslandChunk.test.ts`（迁移）：按 spec 生成、顶点数随档位变化、裙边朝向、合并。
- `World` 的纯逻辑（cell 范围、距离判定）抽成可测函数；调度与渲染本身由浏览器验收。

## 七、验收标准

1. 出生在 cell (0,0) 的岛上，周围可见多座岛。
2. 向前飞行时，新岛在 1500 内淡入；远离后淡出，并在 2000 处卸载。
3. 近处岛屿明显更精细，远处更低面数；LOD 切换无可见闪烁。
4. 飞向岛面有碰撞，岛间空隙可自由下探。
5. 60fps 稳定；激活约 100 座岛，依靠 LOD、视锥剔除与不可见岛跳过控制绘制量。
6. `npx vitest run`、`npx tsc --noEmit`、`npm run build` 全部通过，推送后 Pages 正常更新。

## 八、风险与对策

| 风险 | 对策 |
|---|---|
| 透明材质导致排序穿插 | 仅在 1300–1500 过渡带开启 `transparent`；不透明时关闭，减少排序开销 |
| 激活时同步生成几何造成卡顿 | 按距离直接生成目标档几何，避免 2→1→0 连续重建，生成成本随接近过程分散 |
| 跨 cell 岛重叠导致查询漏岛 | 激活扫描 3 圈以上（实际 9 圈），`sampleGround` 遍历全部激活实例 |
| 三档缓存内存偏高 | 卸载时释放几何；后续可只缓存当前与相邻档 |
| 无雾时远处淡出仍显生硬 | W2 接受，W4 用雾加强 |
