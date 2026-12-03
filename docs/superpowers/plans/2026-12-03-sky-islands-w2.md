# Sky Islands W2 多岛世界与 LOD 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把单岛世界扩展为按 cell 哈希生成的无限岛群，包含 chunk 激活/卸载、三档 LOD、透明度淡入淡出，以及当前所在岛碰撞。

**Architecture:** `IslandSpec` 是所有岛屿数据的唯一来源；每座岛拥有独立的 Perlin 噪声采样器。`World` 负责扫描周边 cell、激活/卸载实例、按距离切换 LOD 与透明度，并向控制器提供地面高度查询。`IslandChunk` 只负责几何与实例工厂。

**Tech Stack:** Node.js 20.19.4、Vite 8.4.1、TypeScript 7.0.2、three 0.187.0、@types/three 0.187.0、Vitest 4.1.12。

**Spec:** `docs/superpowers/specs/2026-12-03-sky-islands-w2-design.md`

## Global Constraints

- 依赖版本不变：`three@^0.187.0`、`vite@^8.4.1`、`typescript@^7.0.2`、`vitest@^4.1.12`。
- `vite.config.ts` 的 `base` 保持 `/sky-islands/`。
- TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含 AI 元信息。
- 每个任务结束必须通过 `npx tsc --noEmit` 与 `npx vitest run`；涉及渲染的任务还要通过 `npm run build`。
- 不引入新依赖；不触碰 `docs/` 与 `.superpowers/`。
- 网格生成与碰撞必须使用同一个 `IslandSpec` 采样器，不得复制高度公式。
- 每个任务结束项目必须仍可构建：W1 的旧导出在 Task 7 之前保留兼容包装。

## 文件结构

| 文件 | 职责 | 动作 |
|---|---|---|
| `src/config.ts` | W2 参数 | 修改（追加，Task 7 清理旧字段） |
| `src/world/cellHash.ts` | 格子种子、`IslandSpec`、`cellsAround` | 新建 |
| `src/world/heightfield.ts` | 按 spec 的高度采样器 | 修改（追加，Task 7 清理旧函数） |
| `src/world/lod.ts` | LOD 档位与透明度纯函数 | 新建 |
| `src/world/IslandChunk.ts` | 几何工厂、岛实例、LOD 缓存、透明度 | 重构 |
| `src/world/World.ts` | 调度、卸载、地面查询 | 新建 |
| `src/player/GliderController.ts` | 接入 World 碰撞 | 修改 |
| `src/main.ts` | World 接线与出生点 | 修改 |

测试与源码同目录：`cellHash.test.ts`、`heightfield.test.ts`、`lod.test.ts`、`IslandChunk.test.ts`。

---

### Task 1: W2 配置与格子哈希

**Files:**
- Modify: `src/config.ts`
- Create: `src/world/cellHash.ts`
- Test: `src/world/cellHash.test.ts`

**Interfaces:**
- Consumes: `mulberry32`（`src/world/noise.ts`）、`worldConfig.seed`
- Produces:
  - `interface IslandSpec { cellX: number; cellZ: number; seed: number; centerX: number; centerZ: number; radius: number; amplitude: number }`
  - `interface Cell { cellX: number; cellZ: number }`
  - `cellSeed(cellX: number, cellZ: number): number`
  - `islandSpecForCell(cellX: number, cellZ: number): IslandSpec | null`
  - `cellsAround(cellX: number, cellZ: number, radiusInCells: number): Cell[]`

- [ ] **Step 1: 在 `src/config.ts` 的 `worldConfig` 中追加密法字段（保留旧字段）**

把 `worldConfig` 改为：

```ts
export const worldConfig = {
  seed: 20261203,
  center: { x: 0, z: 0 },
  radius: 140,
  amplitude: 45,
  noiseScale: 0.012,
  segments: 128,

  // W2
  amplitudeBase: 45,
  cellSize: 200,
  islandChance: 0.55,
  radiusMin: 60,
  radiusMax: 140,
  heightScaleMin: 0.6,
  heightScaleMax: 1.4,
  activateRange: 1500,
  deactivateRange: 2000,
  scheduleInterval: 0.2,
  lodDistances: {
    lod0To1: 500,
    lod1To0: 450,
    lod1To2: 1100,
    lod2To1: 990,
  },
  fadeStart: 1300,
  fadeEnd: 1500,
};
```

并在 `playerConfig` 追加 `spawnOffsetY: 60`。

- [ ] **Step 2: 写失败测试 `src/world/cellHash.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { cellSeed, cellsAround, islandSpecForCell } from './cellHash';
import { worldConfig } from '../config';

describe('cellSeed', () => {
  it('同输入产生同输出，不同输入产生差异', () => {
    expect(cellSeed(3, -7)).toBe(cellSeed(3, -7));
    expect(cellSeed(3, -7)).not.toBe(cellSeed(-7, 3));
  });
});

describe('islandSpecForCell', () => {
  it('出生 cell 必定有岛', () => {
    expect(islandSpecForCell(0, 0)).not.toBeNull();
  });

  it('同一 cell 返回相同参数', () => {
    const a = islandSpecForCell(4, 5);
    const b = islandSpecForCell(4, 5);
    expect(a).toEqual(b);
  });

  it('存在的岛参数落在配置范围内', () => {
    for (let cz = -10; cz <= 10; cz++) {
      for (let cx = -10; cx <= 10; cx++) {
        const spec = islandSpecForCell(cx, cz);
        if (!spec) continue;
        expect(spec.radius).toBeGreaterThanOrEqual(worldConfig.radiusMin);
        expect(spec.radius).toBeLessThanOrEqual(worldConfig.radiusMax);
        expect(spec.amplitude).toBeGreaterThanOrEqual(
          worldConfig.amplitudeBase * worldConfig.heightScaleMin,
        );
        expect(spec.amplitude).toBeLessThanOrEqual(
          worldConfig.amplitudeBase * worldConfig.heightScaleMax,
        );
      }
    }
  });

  it('近邻 cell 的生成率在 45%–65% 之间', () => {
    let total = 0;
    let existing = 0;
    for (let cz = -15; cz <= 15; cz++) {
      for (let cx = -15; cx <= 15; cx++) {
        total++;
        if (islandSpecForCell(cx, cz)) existing++;
      }
    }
    const ratio = existing / total;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.65);
  });
});

describe('cellsAround', () => {
  it('半径 1 返回 3×3，半径 9 返回 19×19', () => {
    expect(cellsAround(0, 0, 1)).toHaveLength(9);
    expect(cellsAround(0, 0, 9)).toHaveLength(361);
  });

  it('包含中心 cell', () => {
    expect(cellsAround(2, -3, 1)).toContainEqual({ cellX: 2, cellZ: -3 });
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/world/cellHash.test.ts`

Expected: FAIL，无法解析 `./cellHash`。

- [ ] **Step 4: 实现 `src/world/cellHash.ts`**

```ts
import { worldConfig } from '../config';
import { mulberry32 } from './noise';

export interface IslandSpec {
  cellX: number;
  cellZ: number;
  seed: number;
  centerX: number;
  centerZ: number;
  radius: number;
  amplitude: number;
}

export interface Cell {
  cellX: number;
  cellZ: number;
}

export function cellSeed(cellX: number, cellZ: number): number {
  let h = worldConfig.seed | 0;
  h = Math.imul(h ^ cellX, 0x85ebca6b);
  h = Math.imul(h ^ cellZ, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function islandSpecForCell(cellX: number, cellZ: number): IslandSpec | null {
  const seed = cellSeed(cellX, cellZ);
  const rand = mulberry32(seed);
  const existsRoll = rand();
  const radiusRoll = rand();
  const heightRoll = rand();
  const offsetXRoll = rand();
  const offsetZRoll = rand();

  const forced = cellX === 0 && cellZ === 0;
  if (!forced && existsRoll >= worldConfig.islandChance) {
    return null;
  }

  const radius =
    worldConfig.radiusMin + radiusRoll * (worldConfig.radiusMax - worldConfig.radiusMin);
  const heightScale =
    worldConfig.heightScaleMin +
    heightRoll * (worldConfig.heightScaleMax - worldConfig.heightScaleMin);
  const offsetRange = (worldConfig.cellSize - worldConfig.radiusMax) / 2;
  const centerX =
    cellX * worldConfig.cellSize +
    worldConfig.cellSize / 2 +
    (offsetXRoll - 0.5) * 2 * offsetRange;
  const centerZ =
    cellZ * worldConfig.cellSize +
    worldConfig.cellSize / 2 +
    (offsetZRoll - 0.5) * 2 * offsetRange;

  return {
    cellX,
    cellZ,
    seed,
    centerX,
    centerZ,
    radius,
    amplitude: worldConfig.amplitudeBase * heightScale,
  };
}

export function cellsAround(cellX: number, cellZ: number, radiusInCells: number): Cell[] {
  const cells: Cell[] = [];
  for (let dz = -radiusInCells; dz <= radiusInCells; dz++) {
    for (let dx = -radiusInCells; dx <= radiusInCells; dx++) {
      cells.push({ cellX: cellX + dx, cellZ: cellZ + dz });
    }
  }
  return cells;
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/world/cellHash.test.ts`

Expected: PASS。

- [ ] **Step 6: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/config.ts src/world/cellHash.ts src/world/cellHash.test.ts
git commit -m "feat(world): 添加格子哈希与岛屿规格生成"
```

---

### Task 2: 按岛屿规格的高度采样

**Files:**
- Modify: `src/world/heightfield.ts`
- Test: `src/world/heightfield.test.ts`（保留旧用例，追加新用例）

**Interfaces:**
- Consumes: `IslandSpec`（Task 1）、`PerlinNoise`、`smoothstep`
- Produces:
  - `type HeightSampler = (x: number, z: number) => number`
  - `createHeightSampler(spec: IslandSpec): HeightSampler`
  - 旧导出 `sampleHeight`、`islandRadius`、`islandCenter`、`isInsideIsland` 暂时保留

- [ ] **Step 1: 在 `src/world/heightfield.test.ts` 追加失败测试**

先在文件顶部现有 `import` 区把 import 改为（不要在其他位置重复 import）：

```ts
import { describe, expect, it } from 'vitest';
import { createHeightSampler, islandCenter, islandRadius, sampleHeight, smoothstep } from './heightfield';
import { islandSpecForCell } from './cellHash';
import { worldConfig } from '../config';
```

然后在文件末尾追加：

```ts
describe('createHeightSampler', () => {
  const spec = islandSpecForCell(0, 0);

  it('出生岛 spec 存在', () => {
    expect(spec).not.toBeNull();
  });

  it('岛心高度为正且不超过振幅', () => {
    if (!spec) return;
    const sampler = createHeightSampler(spec);
    const h = sampler(spec.centerX, spec.centerZ);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThanOrEqual(spec.amplitude);
  });

  it('半径外返回 0', () => {
    if (!spec) return;
    const sampler = createHeightSampler(spec);
    expect(sampler(spec.centerX + spec.radius, spec.centerZ)).toBe(0);
    expect(sampler(spec.centerX + spec.radius * 2, spec.centerZ)).toBe(0);
  });

  it('同一 spec 与坐标结果确定', () => {
    if (!spec) return;
    const a = createHeightSampler(spec);
    const b = createHeightSampler(spec);
    expect(a(spec.centerX + 10, spec.centerZ + 5)).toBe(
      b(spec.centerX + 10, spec.centerZ + 5),
    );
  });

  it('不同岛屿产生不同地形', () => {
    const other = islandSpecForCell(2, 1);
    if (!spec || !other) return;
    const a = createHeightSampler(spec);
    const b = createHeightSampler(other);
    expect(a(spec.centerX, spec.centerZ)).not.toBe(b(other.centerX, other.centerZ));
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/heightfield.test.ts`

Expected: FAIL，`createHeightSampler` 未导出。

- [ ] **Step 3: 在 `src/world/heightfield.ts` 追加实现**

在文件末尾追加（顶部追加 `import type { IslandSpec } from './cellHash';`）：

```ts
export type HeightSampler = (x: number, z: number) => number;

export function createHeightSampler(spec: IslandSpec): HeightSampler {
  const noise = new PerlinNoise(spec.seed);
  return (x: number, z: number): number => {
    const dx = x - spec.centerX;
    const dz = z - spec.centerZ;
    const r = Math.sqrt(dx * dx + dz * dz) / spec.radius;
    if (r >= 1) {
      return 0;
    }
    const mask = smoothstep(1.0, 0.6, r);
    const base = noise.fbm(x * worldConfig.noiseScale, z * worldConfig.noiseScale);
    return base * mask * spec.amplitude;
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/heightfield.test.ts`

Expected: 新旧用例全部 PASS。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/heightfield.ts src/world/heightfield.test.ts
git commit -m "feat(world): 支持按岛屿规格采样高度"
```

---

### Task 3: LOD 档位与透明度

**Files:**
- Create: `src/world/lod.ts`
- Test: `src/world/lod.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `type LodLevel = 0 | 1 | 2`
  - `LOD_SEGMENTS: readonly [128, 64, 32]`
  - `interface LodDistances { lod0To1: number; lod1To0: number; lod1To2: number; lod2To1: number }`
  - `selectLod(distance: number, current: LodLevel, d: LodDistances): LodLevel`
  - `lodOpacity(distance: number, fadeStart: number, fadeEnd: number): number`

- [ ] **Step 1: 写失败测试 `src/world/lod.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { LOD_SEGMENTS, lodOpacity, selectLod, type LodLevel } from './lod';

const distances = {
  lod0To1: 500,
  lod1To0: 450,
  lod1To2: 1100,
  lod2To1: 990,
};

function step(from: LodLevel, distance: number): LodLevel {
  return selectLod(distance, from, distances);
}

describe('selectLod', () => {
  it('LOD0 在 500 以上切到 LOD1', () => {
    expect(step(0, 499)).toBe(0);
    expect(step(0, 501)).toBe(1);
  });

  it('LOD1 在 450 以下切回 LOD0', () => {
    expect(step(1, 451)).toBe(1);
    expect(step(1, 449)).toBe(0);
  });

  it('LOD1 在 1100 以上切到 LOD2', () => {
    expect(step(1, 1099)).toBe(1);
    expect(step(1, 1101)).toBe(2);
  });

  it('LOD2 在 990 以下切回 LOD1', () => {
    expect(step(2, 991)).toBe(2);
    expect(step(2, 989)).toBe(1);
  });

  it('迟滞区间内保持当前档位', () => {
    expect(step(0, 470)).toBe(0);
    expect(step(1, 470)).toBe(1);
    expect(step(1, 1050)).toBe(1);
    expect(step(2, 1050)).toBe(2);
  });
});

describe('lodOpacity', () => {
  it('淡出起点内全不透明', () => {
    expect(lodOpacity(0, 1300, 1500)).toBe(1);
    expect(lodOpacity(1300, 1300, 1500)).toBe(1);
  });

  it('过渡带线性下降', () => {
    expect(lodOpacity(1400, 1300, 1500)).toBeCloseTo(0.5, 6);
  });

  it('淡出终点及以外为 0', () => {
    expect(lodOpacity(1500, 1300, 1500)).toBe(0);
    expect(lodOpacity(1800, 1300, 1500)).toBe(0);
  });
});

describe('LOD_SEGMENTS', () => {
  it('三档细分依次为 128/64/32', () => {
    expect([...LOD_SEGMENTS]).toEqual([128, 64, 32]);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/lod.test.ts`

Expected: FAIL，无法解析 `./lod`。

- [ ] **Step 3: 实现 `src/world/lod.ts`**

```ts
export type LodLevel = 0 | 1 | 2;

export const LOD_SEGMENTS = [128, 64, 32] as const;

export interface LodDistances {
  lod0To1: number;
  lod1To0: number;
  lod1To2: number;
  lod2To1: number;
}

export function selectLod(distance: number, current: LodLevel, d: LodDistances): LodLevel {
  if (current === 0) {
    return distance > d.lod0To1 ? 1 : 0;
  }
  if (current === 1) {
    if (distance < d.lod1To0) {
      return 0;
    }
    if (distance > d.lod1To2) {
      return 2;
    }
    return 1;
  }
  return distance < d.lod2To1 ? 1 : 2;
}

export function lodOpacity(distance: number, fadeStart: number, fadeEnd: number): number {
  if (distance <= fadeStart) {
    return 1;
  }
  if (distance >= fadeEnd) {
    return 0;
  }
  return 1 - (distance - fadeStart) / (fadeEnd - fadeStart);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/lod.test.ts`

Expected: PASS。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/lod.ts src/world/lod.test.ts
git commit -m "feat(world): 添加 LOD 档位选择与透明度函数"
```

---

### Task 4: 岛屿实例工厂与 LOD 缓存

**Files:**
- Modify: `src/world/IslandChunk.ts`（重构）
- Modify: `src/world/IslandChunk.test.ts`（迁移到 spec 版本）

**Interfaces:**
- Consumes: `IslandSpec`（Task 1）、`createHeightSampler`（Task 2）、`LOD_SEGMENTS` / `LodLevel`（Task 3）、`colorForHeight`、`terrainConfig`
- Produces:
  - `interface IslandInstance { spec: IslandSpec; sampler: HeightSampler; mesh: Mesh; material: MeshStandardMaterial; lod: LodLevel; geometries: Array<BufferGeometry | null> }`
  - `buildIslandGeometry(spec: IslandSpec, segments: number): BufferGeometry`
  - `createIslandInstance(spec: IslandSpec): IslandInstance`
  - `setIslandLod(instance: IslandInstance, lod: LodLevel): void`
  - `setIslandOpacity(instance: IslandInstance, opacity: number): void`
  - `disposeIsland(instance: IslandInstance): void`
  - 兼容包装 `createIslandMesh(): Mesh`（Task 7 删除）

- [ ] **Step 1: 替换 `src/world/IslandChunk.test.ts` 为新版测试**

```ts
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { islandSpecForCell } from './cellHash';
import {
  buildIslandGeometry,
  createIslandInstance,
  disposeIsland,
  setIslandLod,
  setIslandOpacity,
} from './IslandChunk';
import { createHeightSampler } from './heightfield';
import { LOD_SEGMENTS } from './lod';
import { worldConfig } from '../config';

const spec = islandSpecForCell(0, 0);
if (!spec) {
  throw new Error('测试需要出生岛存在');
}

describe('buildIslandGeometry', () => {
  it('顶点数随分段数变化', () => {
    const low = buildIslandGeometry(spec, 16);
    const high = buildIslandGeometry(spec, 32);
    expect(high.getAttribute('position').count).toBeGreaterThan(
      low.getAttribute('position').count,
    );
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildIslandGeometry(spec, 16);
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });

  it('地形采样与高度采样器一致', () => {
    const geo = buildIslandGeometry(spec, 16);
    const sampler = createHeightSampler(spec);
    const pos = geo.getAttribute('position');
    for (const i of [0, 10, pos.count - 1]) {
      const localX = pos.getX(i);
      const localZ = pos.getZ(i);
      expect(pos.getY(i)).toBeCloseTo(
        sampler(spec.centerX + localX, spec.centerZ + localZ),
        5,
      );
    }
  });

  it('所有裙边三角形朝下，横向面朝外', () => {
    const geo = buildIslandGeometry(spec, 16);
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    expect(index).not.toBeNull();
    if (!index) return;

    const boundaryCount = 4 * 16;
    const lateralIndexCount = 3 * boundaryCount * 6;
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const ab = new Vector3();
    const ac = new Vector3();
    const normal = new Vector3();

    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      normal.crossVectors(ab, ac);
      if (normal.lengthSq() < 1e-12) continue;
      normal.normalize();
      expect(normal.y).toBeLessThanOrEqual(1e-3);

      if (i < lateralIndexCount) {
        const cx = (a.x + b.x + c.x) / 3;
        const cz = (a.z + b.z + c.z) / 3;
        const radialLength = Math.hypot(cx, cz);
        if (radialLength > 1e-6) {
          expect((normal.x * cx + normal.z * cz) / radialLength).toBeGreaterThanOrEqual(-1e-3);
        }
      }
    }
  });
});

describe('createIslandInstance', () => {
  it('以 LOD2 初始化并缓存几何', () => {
    const instance = createIslandInstance(spec);
    expect(instance.lod).toBe(2);
    expect(instance.geometries[2]).not.toBeNull();
    expect(instance.mesh.material).toBe(instance.material);
    expect(instance.material.vertexColors).toBe(true);
    expect(instance.material.flatShading).toBe(true);
    disposeIsland(instance);
  });
});

describe('setIslandLod', () => {
  it('切换档位并生成缓存', () => {
    const instance = createIslandInstance(spec);
    setIslandLod(instance, 0);
    expect(instance.lod).toBe(0);
    expect(instance.geometries[0]).not.toBeNull();
    expect(instance.mesh.geometry).toBe(instance.geometries[0]);
    const cached = instance.geometries[0];
    setIslandLod(instance, 1);
    setIslandLod(instance, 0);
    expect(instance.geometries[0]).toBe(cached);
    disposeIsland(instance);
  });

  it('相同档位不做任何事', () => {
    const instance = createIslandInstance(spec);
    const before = instance.mesh.geometry;
    setIslandLod(instance, 2);
    expect(instance.mesh.geometry).toBe(before);
    disposeIsland(instance);
  });
});

describe('setIslandOpacity', () => {
  it('小于 1 时开启 transparent，回到 1 时关闭', () => {
    const instance = createIslandInstance(spec);
    setIslandOpacity(instance, 0.5);
    expect(instance.material.opacity).toBe(0.5);
    expect(instance.material.transparent).toBe(true);
    setIslandOpacity(instance, 1);
    expect(instance.material.opacity).toBe(1);
    expect(instance.material.transparent).toBe(false);
    disposeIsland(instance);
  });
});

describe('几何分段', () => {
  it('LOD 分段常量与配置一致', () => {
    expect(LOD_SEGMENTS[0]).toBe(128);
    expect(worldConfig.activateRange).toBe(1500);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/IslandChunk.test.ts`

Expected: FAIL，导出缺失或旧断言不匹配。

- [ ] **Step 3: 重写 `src/world/IslandChunk.ts`**

```ts
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { IslandSpec } from './cellHash';
import { terrainConfig } from '../config';
import { createHeightSampler, type HeightSampler } from './heightfield';
import { colorForHeight } from './terrainColor';
import { LOD_SEGMENTS, type LodLevel } from './lod';

export interface IslandInstance {
  spec: IslandSpec;
  sampler: HeightSampler;
  mesh: Mesh;
  material: MeshStandardMaterial;
  lod: LodLevel;
  geometries: Array<BufferGeometry | null>;
}

interface RingPoint {
  x: number;
  z: number;
  y: number;
}

const RING_SCALES = [0.85, 0.6, 0.25];
const RING_DROPS = [0.5, 1.0, 1.4];

export function buildIslandGeometry(spec: IslandSpec, segments: number): BufferGeometry {
  const sampler = createHeightSampler(spec);
  const terrain = buildTerrainGeometry(spec, segments, sampler);
  const skirt = buildSkirtGeometry(spec, segments, sampler);
  const merged = mergeGeometries([terrain, skirt]);
  if (!merged) {
    throw new Error('岛屿几何合并失败');
  }
  return merged;
}

function buildTerrainGeometry(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): BufferGeometry {
  const geometry = new PlaneGeometry(spec.radius * 2, spec.radius * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('uv');

  const position = geometry.getAttribute('position');
  const heights = new Float32Array(position.count);
  let maxY = 0;

  for (let i = 0; i < position.count; i++) {
    const worldX = spec.centerX + position.getX(i);
    const worldZ = spec.centerZ + position.getZ(i);
    const y = sampler(worldX, worldZ);
    position.setY(i, y);
    heights[i] = y;
    if (y > maxY) maxY = y;
  }

  const heightScale = maxY > 0 ? maxY : 1;
  const colors = new Float32Array(position.count * 3);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    colorForHeight(heights[i] / heightScale, color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  position.needsUpdate = true;
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoundaryRing(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): RingPoint[] {
  const step = (spec.radius * 2) / segments;
  const min = -spec.radius;
  const max = spec.radius;
  const ring: RingPoint[] = [];

  const push = (x: number, z: number): void => {
    ring.push({ x, z, y: sampler(spec.centerX + x, spec.centerZ + z) });
  };

  for (let i = 0; i <= segments; i++) {
    push(min + i * step, min);
  }
  for (let i = 1; i <= segments; i++) {
    push(max, min + i * step);
  }
  for (let i = 1; i <= segments; i++) {
    push(max - i * step, max);
  }
  for (let i = 1; i < segments; i++) {
    push(min, max - i * step);
  }
  return ring;
}

function buildSkirtGeometry(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): BufferGeometry {
  const boundary = buildBoundaryRing(spec, segments, sampler);

  const rings: RingPoint[][] = [boundary];
  for (let r = 0; r < RING_SCALES.length; r++) {
    const scale = RING_SCALES[r];
    const drop = RING_DROPS[r] * spec.amplitude;
    rings.push(
      boundary.map((p) => ({
        x: p.x * scale,
        z: p.z * scale,
        y: p.y - drop,
      })),
    );
  }

  const topAverage = boundary.reduce((sum, p) => sum + p.y, 0) / boundary.length;
  const bottomY = topAverage - spec.amplitude * 1.6;

  const positions: number[] = [];
  const colors: number[] = [];
  const rock = new Color(terrainConfig.colors.rock);
  const deep = new Color(terrainConfig.colors.skirtDeep);
  const color = new Color();

  const writeVertex = (p: RingPoint): number => {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    const t = Math.min(1, Math.max(0, (topAverage - p.y) / (spec.amplitude * 1.6)));
    color.copy(rock).lerp(deep, t);
    colors.push(color.r, color.g, color.b);
    return index;
  };

  const ringIndices: number[][] = rings.map((ring) => ring.map(writeVertex));
  const bottomIndex = writeVertex({ x: 0, z: 0, y: bottomY });

  const indices: number[] = [];
  for (let r = 0; r < ringIndices.length - 1; r++) {
    const upper = ringIndices[r];
    const lower = ringIndices[r + 1];
    const count = upper.length;
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      indices.push(upper[i], lower[next], lower[i]);
      indices.push(upper[i], upper[next], lower[next]);
    }
  }

  const lastRing = ringIndices[ringIndices.length - 1];
  for (let i = 0; i < lastRing.length; i++) {
    const next = (i + 1) % lastRing.length;
    indices.push(lastRing[i], lastRing[next], bottomIndex);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createIslandInstance(spec: IslandSpec): IslandInstance {
  const sampler = createHeightSampler(spec);
  const material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
    metalness: 0,
  });

  const initialLod: LodLevel = 2;
  const geometry = buildIslandGeometry(spec, LOD_SEGMENTS[initialLod]);
  const mesh = new Mesh(geometry, material);

  return {
    spec,
    sampler,
    mesh,
    material,
    lod: initialLod,
    geometries: [null, null, geometry],
  };
}

export function setIslandLod(instance: IslandInstance, lod: LodLevel): void {
  if (instance.lod === lod) {
    return;
  }
  let geometry = instance.geometries[lod];
  if (!geometry) {
    geometry = buildIslandGeometry(instance.spec, LOD_SEGMENTS[lod]);
    instance.geometries[lod] = geometry;
  }
  instance.mesh.geometry = geometry;
  instance.lod = lod;
}

export function setIslandOpacity(instance: IslandInstance, opacity: number): void {
  const material = instance.material;
  if (material.opacity === opacity) {
    return;
  }
  material.opacity = opacity;
  const transparent = opacity < 1;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.needsUpdate = true;
  }
}

export function disposeIsland(instance: IslandInstance): void {
  for (const geometry of instance.geometries) {
    geometry?.dispose();
  }
  instance.material.dispose();
  instance.mesh.removeFromParent();
}

// 兼容包装：Task 7 删除
export function createIslandMesh(): Mesh {
  const spec = islandSpecForCell(0, 0);
  if (!spec) {
    throw new Error('出生岛不存在');
  }
  const instance = createIslandInstance(spec);
  instance.mesh.position.set(spec.centerX, 0, spec.centerZ);
  return instance.mesh;
}
```

注意：兼容包装需要导入 `islandSpecForCell`，在文件顶部 import 中加入：

```ts
import { islandSpecForCell, type IslandSpec } from './cellHash';
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/IslandChunk.test.ts`

Expected: PASS。

- [ ] **Step 5: 全量测试、类型检查与构建**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。旧 `main.ts` 仍可通过 `createIslandMesh()` 构建运行；出生岛位于 cell (0,0) 的实际中心，旧相机未必正对它，画面居中在 Task 6 接入 `world.spawnPoint()` 后修正。

- [ ] **Step 6: 提交**

```bash
git add src/world/IslandChunk.ts src/world/IslandChunk.test.ts
git commit -m "refactor(world): 岛屿几何按规格生成并支持 LOD 缓存"
```

---

### Task 5: World 调度与地面查询

**Files:**
- Create: `src/world/World.ts`
- Test: `src/world/World.test.ts`

**Interfaces:**
- Consumes: `islandSpecForCell` / `cellsAround`（Task 1）、`createIslandInstance` / `setIslandLod` / `setIslandOpacity` / `disposeIsland`（Task 4）、`selectLod` / `lodOpacity`（Task 3）、`worldConfig`
- Produces:
  - `class World { constructor(scene: Scene); update(dt: number, playerPosition: Vector3): void; sampleGround(x: number, z: number): { height: number } | null; spawnPoint(): Vector3; spawnLookTarget(): Vector3; get activeCount(): number; dispose(): void }`
  - 纯函数 `cellKey(cellX: number, cellZ: number): string`

- [ ] **Step 1: 写失败测试 `src/world/World.test.ts`**

```ts
import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { World, cellKey } from './World';

describe('cellKey', () => {
  it('相同坐标相同 key', () => {
    expect(cellKey(1, -2)).toBe(cellKey(1, -2));
    expect(cellKey(1, -2)).not.toBe(cellKey(-2, 1));
  });
});

describe('World', () => {
  it('初始化后 spawnPoint 在出生岛上方', () => {
    const scene = new Scene();
    const world = new World(scene);
    const spawn = world.spawnPoint();
    expect(spawn.y).toBeGreaterThan(0);
    world.dispose();
  });

  it('update 后激活出生岛附近的岛', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    expect(world.activeCount).toBeGreaterThan(0);
    world.dispose();
  });

  it('出生岛中心处能查询到地面', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    const spawn = world.spawnPoint();
    expect(world.sampleGround(spawn.x, spawn.z)).not.toBeNull();
    world.dispose();
  });

  it('远在岛群之外查询不到地面', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    expect(world.sampleGround(100000, 100000)).toBeNull();
    world.dispose();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/World.test.ts`

Expected: FAIL，无法解析 `./World`。

- [ ] **Step 3: 实现 `src/world/World.ts`**

```ts
import { Group, Vector3, type Scene } from 'three';
import { cellsAround, islandSpecForCell } from './cellHash';
import { createHeightSampler } from './heightfield';
import {
  createIslandInstance,
  disposeIsland,
  setIslandLod,
  setIslandOpacity,
  type IslandInstance,
} from './IslandChunk';
import { lodOpacity, selectLod } from './lod';
import { playerConfig, worldConfig } from '../config';

export function cellKey(cellX: number, cellZ: number): string {
  return `${cellX},${cellZ}`;
}

export class World {
  private readonly root = new Group();
  private readonly instances = new Map<string, IslandInstance>();
  private scheduleTimer = 0;

  constructor(scene: Scene) {
    scene.add(this.root);
  }

  update(dt: number, playerPosition: Vector3): void {
    this.scheduleTimer += dt;
    if (this.scheduleTimer >= worldConfig.scheduleInterval) {
      this.scheduleTimer = 0;
      this.reschedule(playerPosition);
    }

    for (const instance of this.instances.values()) {
      const distance = Math.hypot(
        instance.spec.centerX - playerPosition.x,
        instance.spec.centerZ - playerPosition.z,
      );
      const nextLod = selectLod(distance, instance.lod, worldConfig.lodDistances);
      if (nextLod !== instance.lod) {
        setIslandLod(instance, nextLod);
      }
      setIslandOpacity(
        instance,
        lodOpacity(distance, worldConfig.fadeStart, worldConfig.fadeEnd),
      );
    }
  }

  sampleGround(x: number, z: number): { height: number } | null {
    let best: number | null = null;
    for (const instance of this.instances.values()) {
      const dx = x - instance.spec.centerX;
      const dz = z - instance.spec.centerZ;
      if (dx * dx + dz * dz > instance.spec.radius * instance.spec.radius) {
        continue;
      }
      const height = instance.sampler(x, z);
      if (best === null || height > best) {
        best = height;
      }
    }
    return best === null ? null : { height: best };
  }

  spawnPoint(): Vector3 {
    const spec = islandSpecForCell(0, 0);
    if (!spec) {
      throw new Error('出生岛不存在');
    }
    const sampler = createHeightSampler(spec);
    return new Vector3(
      spec.centerX,
      sampler(spec.centerX, spec.centerZ) + playerConfig.spawnOffsetY,
      spec.centerZ + spec.radius * 0.8,
    );
  }

  spawnLookTarget(): Vector3 {
    const spec = islandSpecForCell(0, 0);
    if (!spec) {
      throw new Error('出生岛不存在');
    }
    const sampler = createHeightSampler(spec);
    return new Vector3(spec.centerX, sampler(spec.centerX, spec.centerZ), spec.centerZ);
  }

  get activeCount(): number {
    return this.instances.size;
  }

  dispose(): void {
    for (const instance of this.instances.values()) {
      disposeIsland(instance);
    }
    this.instances.clear();
    this.root.removeFromParent();
  }

  private reschedule(playerPosition: Vector3): void {
    const cellX = Math.floor(playerPosition.x / worldConfig.cellSize);
    const cellZ = Math.floor(playerPosition.z / worldConfig.cellSize);
    const radiusInCells = Math.ceil(
      (worldConfig.activateRange + worldConfig.radiusMax) / worldConfig.cellSize,
    );

    for (const cell of cellsAround(cellX, cellZ, radiusInCells)) {
      const spec = islandSpecForCell(cell.cellX, cell.cellZ);
      if (!spec) {
        continue;
      }
      const key = cellKey(cell.cellX, cell.cellZ);
      if (this.instances.has(key)) {
        continue;
      }
      const distance = Math.hypot(
        spec.centerX - playerPosition.x,
        spec.centerZ - playerPosition.z,
      );
      if (distance <= worldConfig.activateRange) {
        const instance = createIslandInstance(spec);
        instance.mesh.position.set(spec.centerX, 0, spec.centerZ);
        this.root.add(instance.mesh);
        this.instances.set(key, instance);
      }
    }

    for (const [key, instance] of this.instances) {
      const distance = Math.hypot(
        instance.spec.centerX - playerPosition.x,
        instance.spec.centerZ - playerPosition.z,
      );
      if (distance > worldConfig.deactivateRange) {
        disposeIsland(instance);
        this.instances.delete(key);
      }
    }
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/World.test.ts`

Expected: PASS。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/World.ts src/world/World.test.ts
git commit -m "feat(world): 添加多岛调度与地面查询"
```

---

### Task 6: 控制器与入口接入 World

**Files:**
- Modify: `src/player/GliderController.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `World`（Task 5）
- Produces: `new GliderController(camera, domElement, world, spawn)`；`main.ts` 每帧调用 `world.update(dt, controller.position)`

- [ ] **Step 1: 修改 `src/player/GliderController.ts`**

- 导入改为：

```ts
import { Vector3, type Camera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig } from '../config';
import type { World } from '../world/World';
import { integrateVelocity, resolveCollision } from './physics';
```

- 构造函数改为：

```ts
  constructor(
    camera: Camera,
    domElement: HTMLElement,
    world: World,
    spawn: Vector3,
    lookTarget: Vector3,
  ) {
    this.camera = camera;
    this.world = world;
    this.controls = new PointerLockControls(camera, domElement);

    this.controls.object.position.copy(spawn);
    camera.lookAt(lookTarget);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }
```

并在字段区增加：

```ts
  private readonly world: World;
```

- `update` 的移动/碰撞尾部改为：

```ts
    const previousGround = this.world.sampleGround(this.position.x, this.position.z);
    const prevY = this.position.y;

    integrateVelocity(this.velocity, this.move, playerConfig.damping, dt);
    this.position.addScaledVector(this.velocity, dt);

    const ground = this.world.sampleGround(this.position.x, this.position.z);
    if (ground) {
      const fromAbove =
        previousGround === null ||
        prevY >= previousGround.height + playerConfig.clearance;
      resolveCollision(
        this.position,
        this.velocity,
        ground.height,
        playerConfig.clearance,
        fromAbove,
      );
    }
```

- 删除 `import { isInsideIsland, sampleHeight } from '../world/heightfield';` 与 `worldConfig` 的旧用法。

- [ ] **Step 2: 修改 `src/main.ts`**

```ts
import { Engine } from './core/Engine';
import { GliderController } from './player/GliderController';
import { setupStartScreen } from './ui/startScreen';
import { World } from './world/World';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
const world = new World(engine.scene);
const spawn = world.spawnPoint();
const lookTarget = world.spawnLookTarget();
world.update(0.25, spawn);

const controller = new GliderController(
  engine.camera,
  engine.renderer.domElement,
  world,
  spawn,
  lookTarget,
);
engine.onUpdate((dt) => {
  controller.update(dt);
  world.update(dt, controller.position);
});

setupStartScreen(controller);
engine.start();
```

- [ ] **Step 3: 全量验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。

- [ ] **Step 4: 浏览器验收（由控制者在主会话执行，实施者报告不清即为通过）**

启动 `npm run dev`，确认：出生点能看到出生岛；向前飞能看到其他岛；岛在远处淡入、远离后淡出；近处/远处细节不同；不会穿模；岛间可下坠。

- [ ] **Step 5: 提交**

```bash
git add src/player/GliderController.ts src/main.ts
git commit -m "feat(player): 接入多岛世界与地面查询"
```

---

### Task 7: 清理 W1 单岛遗留

**Files:**
- Modify: `src/world/heightfield.ts`
- Modify: `src/world/IslandChunk.ts`
- Modify: `src/config.ts`
- Test: `src/world/heightfield.test.ts`、`src/world/IslandChunk.test.ts`

**Interfaces:**
- Consumes: 前序全部
- Produces: 移除 `sampleHeight`、`islandRadius`、`islandCenter`、`isInsideIsland`、`createIslandMesh`，以及 `worldConfig.center/radius/amplitude/segments`

- [ ] **Step 1: 删除 `src/world/heightfield.ts` 中 W1 的全局函数**

删除 `sampleHeight`、`islandRadius`、`islandCenter`、`isInsideIsland`，保留 `smoothstep`、`HeightSampler`、`createHeightSampler`。同时删除顶部 `const noise = new PerlinNoise(worldConfig.seed);` 与不再使用的 import。

- [ ] **Step 2: 删除 `src/world/IslandChunk.ts` 的兼容包装**

删除 `createIslandMesh()` 及 `islandSpecForCell` 的导入（如果不再使用）。

- [ ] **Step 3: 清理 `src/config.ts` 旧字段**

从 `worldConfig` 删除 `center`、`radius`、`amplitude`、`segments`。确认全仓库无残留引用：

Run: `grep -rn "worldConfig\.\(center\|radius\|amplitude\|segments\)" src`

Expected: 无输出。

- [ ] **Step 4: 更新测试**

- `src/world/heightfield.test.ts`：删除 W1 旧的 `sampleHeight` / `islandRadius` / `islandCenter` / `isInsideIsland` 用例；保留 `smoothstep` 用例与 Task 2 的 `createHeightSampler` 用例。把顶部 import 收窄为：

```ts
import { describe, expect, it } from 'vitest';
import { createHeightSampler, smoothstep } from './heightfield';
import { islandSpecForCell } from './cellHash';
import { worldConfig } from '../config';
```
- `src/world/IslandChunk.test.ts`：删除对 `createIslandMesh` 与 `worldConfig.segments` 的引用（Task 4 已迁移主要用例，检查是否有遗漏）。

- [ ] **Step 5: 全量验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add src/world/heightfield.ts src/world/IslandChunk.ts src/config.ts src/world/heightfield.test.ts src/world/IslandChunk.test.ts
git commit -m "refactor(world): 移除 W1 单岛遗留接口"
```

---

## Self-Review

**Spec coverage:**

| spec 章节 | 覆盖任务 |
|---|---|
| 4.1 cell 哈希与 IslandSpec | Task 1 |
| 4.2 按 spec 高度采样 | Task 2 |
| 4.3 LOD 与透明度 | Task 3 |
| 4.4 岛屿实例、LOD 缓存、透明度 | Task 4 |
| 4.5 World 调度与 sampleGround | Task 5 |
| 4.6 碰撞改为 World 查询 | Task 6 |
| 4.7 接线与配置 | Task 1 / Task 6 |
| 性能与验收 | Task 6 浏览器验收 |
| 清理 W1 遗留 | Task 7 |

**Placeholder scan:** 无 TBD/TODO；每个代码步骤给出完整代码或完整命令。

**Type consistency:** `IslandSpec` 字段、`islandSpecForCell`、`createHeightSampler`、`LOD_SEGMENTS`、`selectLod`、`lodOpacity`、`IslandInstance`、`setIslandLod`、`setIslandOpacity`、`disposeIsland`、`World.sampleGround` 的签名在各任务间一致。
