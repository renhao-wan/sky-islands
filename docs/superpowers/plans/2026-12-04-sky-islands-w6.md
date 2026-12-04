# Sky Islands W6 灯塔玩法与通关 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有滑翔玩法上加入 5–7 座随机灯塔、靠近点亮、云海软地板、HUD、粒子、音效与云海消散通关演出。

**Architecture:** 灯塔作为独立管理器常驻场景，选点与状态机为纯函数；渲染、HUD、音频通过回调订阅点亮与通关事件。云海新增消散 uniform，由通关序列驱动。

**Tech Stack:** TypeScript 7（strict）、Three.js 0.187、Vite 8、Vitest 4、WebAudio、原生 DOM。

**Spec:** `docs/superpowers/specs/2026-12-04-sky-islands-w6-design.md`

## Global Constraints

- 保持 TypeScript strict、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`，类型导入必须用 `import type`。
- 不引入新依赖，不添加外部模型、贴图、音频文件。
- 所有新增可调参数放进 `src/config.ts`，业务代码不散落魔法数字。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含任何 AI 元信息。
- 每个任务结束必须 `npx vitest run`、`npx tsc --noEmit` 通过；涉及浏览器行为的任务另跑 `npm run build`。
- 现有 W5 行为不得回退：昼夜、星空、bloom、速度 FOV/roll 保持原样。
- pointer lock 相关逻辑不能被 HUD 遮挡或抢焦点：HUD 除通关面板外全部 `pointer-events: none`。

---

### Task 1: 云海软地板与速度读取

**Files:**
- Modify: `src/config.ts`（在 `playerConfig` 后新增 `cloudFloorConfig`，并追加 W6 其余配置组）
- Create: `src/player/cloudFloor.ts`
- Create: `src/player/cloudFloor.test.ts`
- Modify: `src/player/GliderController.ts:92-127`（地形碰撞后调用软地板、暴露 `speed`）

**Interfaces:**
- Consumes: `cloudFloorConfig`。
- Produces:
  - `applyCloudFloor(position: { x: number; y: number; z: number }, velocity: { x: number; y: number; z: number }, dt: number): void`
  - `GliderController.speed: number`（只读，水平速度模长）

- [ ] **Step 1: 在 `src/config.ts` 追加 W6 配置**

在 `playerConfig` 定义之后插入：

```ts
export const cloudFloorConfig = {
  topY: -115,
  influenceHeight: 40,
  pushAccel: 220,
  horizontalDamping: 0.98,
};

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
```

- [ ] **Step 2: 写失败测试 `src/player/cloudFloor.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { cloudFloorConfig } from '../config';
import { applyCloudFloor } from './cloudFloor';

function state(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) {
  return { position: { x, y, z }, velocity: { x: vx, y: vy, z: vz } };
}

describe('applyCloudFloor', () => {
  it('高于影响高度时不做任何事', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 100, 0, 10, -20, 5);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(position.y).toBe(cloudFloorConfig.topY + 100);
    expect(velocity).toEqual({ x: 10, y: -20, z: 5 });
  });

  it('进入影响高度后产生向上加速度并衰减水平速度', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 20, 0, 20, -30, 0);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(velocity.y).toBeGreaterThan(-30);
    expect(Math.abs(velocity.x)).toBeLessThan(20);
    expect(Math.abs(velocity.z)).toBeLessThan(1e-9);
  });

  it('低于顶面时被夹住并清零向下的竖直速度', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY - 50, 0, 20, -60, 10);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(position.y).toBe(cloudFloorConfig.topY);
    expect(velocity.y).toBe(0);
  });

  it('水平速度方向保持不变', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 40);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(velocity.x / velocity.z).toBeCloseTo(30 / 40, 6);
  });

  it('阻尼与帧率无关', () => {
    const a = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 0);
    const b = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 0);
    applyCloudFloor(a.position, a.velocity, 1 / 60);
    applyCloudFloor(b.position, b.velocity, 1 / 120);
    applyCloudFloor(b.position, b.velocity, 1 / 120);
    expect(a.velocity.x).toBeCloseTo(b.velocity.x, 3);
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/player/cloudFloor.test.ts`
Expected: FAIL，`Cannot find module './cloudFloor'`。

- [ ] **Step 4: 实现 `src/player/cloudFloor.ts`**

```ts
import { cloudFloorConfig } from '../config';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 云海软地板：接近云海顶面时逐渐抬升并减速，低于顶面时夹住。
 * 修改传入的 position / velocity。
 */
export function applyCloudFloor(position: Vec3, velocity: Vec3, dt: number): void {
  const cfg = cloudFloorConfig;
  const influenceTop = cfg.topY + cfg.influenceHeight;
  if (position.y >= influenceTop) {
    return;
  }

  const depth = Math.min(influenceTop - position.y, cfg.influenceHeight);
  const strength = depth / cfg.influenceHeight;
  velocity.y += cfg.pushAccel * strength * dt;

  const damping = Math.pow(cfg.horizontalDamping, dt * 60);
  velocity.x *= damping;
  velocity.z *= damping;

  if (position.y < cfg.topY) {
    position.y = cfg.topY;
    if (velocity.y < 0) {
      velocity.y = 0;
    }
  }
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/player/cloudFloor.test.ts`
Expected: 5 passed。

- [ ] **Step 6: 接入 `GliderController`**

在文件顶部导入：

```ts
import { applyCloudFloor } from './cloudFloor';
```

在 `position` getter 之后新增：

```ts
  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }
```

在 `update()` 中地形碰撞的 `if (ground) { ... }` 块之后、`const speed = ...` 之前插入：

```ts
    applyCloudFloor(this.position, this.velocity, dt);
```

把原来的：

```ts
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
```

改为：

```ts
    const speed = this.speed;
```

- [ ] **Step 7: 全量验证**

Run: `npx vitest run && npx tsc --noEmit`
Expected: 全部通过（现有 106 个测试 + 新增 5 个）。

- [ ] **Step 8: 提交**

```bash
git add src/config.ts src/player/cloudFloor.ts src/player/cloudFloor.test.ts src/player/GliderController.ts
git commit -m "feat(player): 添加云海软地板与速度读取"
```

---

### Task 2: 灯塔选点

**Files:**
- Create: `src/lighthouse/placement.ts`
- Create: `src/lighthouse/placement.test.ts`

**Interfaces:**
- Consumes: `lighthouseConfig`、`islandSpecForCell`、`createHeightSampler`、`mulberry32`。
- Produces:
  - `interface LighthouseSite { cellX: number; cellZ: number; position: { x: number; y: number; z: number } }`
  - `collectCandidates(radiusInCells: number): Candidate[]`
  - `pickFromCandidates(candidates: Candidate[], rand: () => number, target: number): Candidate[]`
  - `pickLighthouseSites(seed: number): LighthouseSite[]`

- [ ] **Step 1: 写失败测试 `src/lighthouse/placement.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { lighthouseConfig } from '../config';
import { islandSpecForCell } from '../world/cellHash';
import { mulberry32 } from '../world/noise';
import {
  collectCandidates,
  pickFromCandidates,
  pickLighthouseSites,
  type Candidate,
} from './placement';

function sectorOf(angle: number): number {
  return Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 6) % 6;
}

describe('collectCandidates', () => {
  it('只返回有岛且距离在范围内的 cell', () => {
    const candidates = collectCandidates(lighthouseConfig.scanRadiusInCells);
    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(islandSpecForCell(candidate.cellX, candidate.cellZ)).not.toBeNull();
      expect(candidate.distance).toBeGreaterThanOrEqual(lighthouseConfig.minDistance);
      expect(candidate.distance).toBeLessThanOrEqual(lighthouseConfig.maxDistance);
    }
  });

  it('候选 cell 唯一', () => {
    const candidates = collectCandidates(lighthouseConfig.fallbackScanRadiusInCells);
    const keys = new Set(candidates.map((c) => `${c.cellX},${c.cellZ}`));
    expect(keys.size).toBe(candidates.length);
  });
});

describe('pickFromCandidates', () => {
  it('目标数超过候选数时返回全部候选', () => {
    const candidates: Candidate[] = [
      { cellX: 1, cellZ: 0, angle: 0, distance: 500 },
      { cellX: 0, cellZ: 1, angle: Math.PI / 2, distance: 600 },
    ];
    const picked = pickFromCandidates(candidates, mulberry32(1), 5);
    expect(picked).toHaveLength(2);
  });

  it('优先覆盖不同方向扇区', () => {
    const candidates: Candidate[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = -Math.PI + (i + 0.5) * (Math.PI / 3);
      candidates.push({ cellX: i, cellZ: 0, angle, distance: 600 });
    }
    const picked = pickFromCandidates(candidates, mulberry32(7), 5);
    expect(new Set(picked.map((c) => sectorOf(c.angle))).size).toBe(5);
  });
});

describe('pickLighthouseSites', () => {
  it('同一种子结果完全一致', () => {
    expect(pickLighthouseSites(20261204)).toEqual(pickLighthouseSites(20261204));
  });

  it('数量在 5–7 之间', () => {
    const sites = pickLighthouseSites(20261204);
    expect(sites.length).toBeGreaterThanOrEqual(lighthouseConfig.countMin);
    expect(sites.length).toBeLessThanOrEqual(lighthouseConfig.countMax);
  });

  it('每座灯塔都落在有岛 cell 且距离合规', () => {
    const sites = pickLighthouseSites(20261204);
    for (const site of sites) {
      expect(islandSpecForCell(site.cellX, site.cellZ)).not.toBeNull();
      const distance = Math.hypot(site.position.x, site.position.z);
      expect(distance).toBeGreaterThanOrEqual(lighthouseConfig.minDistance);
      expect(distance).toBeLessThanOrEqual(lighthouseConfig.maxDistance);
    }
  });

  it('至少覆盖 3 个方向扇区', () => {
    const sites = pickLighthouseSites(20261204);
    const sectors = new Set(
      sites.map((s) => sectorOf(Math.atan2(s.position.z, s.position.x))),
    );
    expect(sectors.size).toBeGreaterThanOrEqual(3);
  });

  it('cell 不重复', () => {
    const sites = pickLighthouseSites(20261204);
    const keys = new Set(sites.map((s) => `${s.cellX},${s.cellZ}`));
    expect(keys.size).toBe(sites.length);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lighthouse/placement.test.ts`
Expected: FAIL，`Cannot find module './placement'`。

- [ ] **Step 3: 实现 `src/lighthouse/placement.ts`**

```ts
import { lighthouseConfig } from '../config';
import { islandSpecForCell, type IslandSpec } from '../world/cellHash';
import { createHeightSampler } from '../world/heightfield';
import { mulberry32 } from '../world/noise';

export interface LighthouseSite {
  cellX: number;
  cellZ: number;
  position: { x: number; y: number; z: number };
}

export interface Candidate {
  cellX: number;
  cellZ: number;
  angle: number;
  distance: number;
}

const SECTOR_COUNT = 6;

function sectorOf(angle: number): number {
  return Math.floor(((angle + Math.PI) / (2 * Math.PI)) * SECTOR_COUNT) % SECTOR_COUNT;
}

export function collectCandidates(radiusInCells: number): Candidate[] {
  const candidates: Candidate[] = [];
  for (let dz = -radiusInCells; dz <= radiusInCells; dz++) {
    for (let dx = -radiusInCells; dx <= radiusInCells; dx++) {
      if (dx === 0 && dz === 0) {
        continue;
      }
      const spec = islandSpecForCell(dx, dz);
      if (!spec) {
        continue;
      }
      const distance = Math.hypot(spec.centerX, spec.centerZ);
      if (distance < lighthouseConfig.minDistance || distance > lighthouseConfig.maxDistance) {
        continue;
      }
      candidates.push({
        cellX: dx,
        cellZ: dz,
        angle: Math.atan2(spec.centerZ, spec.centerX),
        distance,
      });
    }
  }
  return candidates;
}

export function pickFromCandidates(
  candidates: Candidate[],
  rand: () => number,
  target: number,
): Candidate[] {
  const remaining = [...candidates];
  const picked: Candidate[] = [];

  for (let sector = 0; sector < SECTOR_COUNT && picked.length < target; sector++) {
    const inSector = remaining.filter((c) => sectorOf(c.angle) === sector);
    if (inSector.length === 0) {
      continue;
    }
    const choice = inSector[Math.floor(rand() * inSector.length)];
    picked.push(choice);
    remaining.splice(remaining.indexOf(choice), 1);
  }

  while (picked.length < target && remaining.length > 0) {
    const index = Math.floor(rand() * remaining.length);
    picked.push(remaining[index]);
    remaining.splice(index, 1);
  }

  return picked;
}

function highestPoint(spec: IslandSpec): { x: number; y: number; z: number } {
  const sampler = createHeightSampler(spec);
  const ring = spec.radius * 0.35;
  let best = {
    x: spec.centerX,
    y: sampler(spec.centerX, spec.centerZ),
    z: spec.centerZ,
  };
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = spec.centerX + Math.cos(angle) * ring;
    const z = spec.centerZ + Math.sin(angle) * ring;
    const y = sampler(x, z);
    if (y > best.y) {
      best = { x, y, z };
    }
  }
  return best;
}

export function pickLighthouseSites(seed: number): LighthouseSite[] {
  const rand = mulberry32(seed);
  const target =
    lighthouseConfig.countMin +
    Math.floor(rand() * (lighthouseConfig.countMax - lighthouseConfig.countMin + 1));

  let candidates = collectCandidates(lighthouseConfig.scanRadiusInCells);
  if (candidates.length < lighthouseConfig.countMin) {
    candidates = collectCandidates(lighthouseConfig.fallbackScanRadiusInCells);
  }

  return pickFromCandidates(candidates, rand, target)
    .map((candidate) => {
      const spec = islandSpecForCell(candidate.cellX, candidate.cellZ);
      if (!spec) {
        return null;
      }
      return { cellX: candidate.cellX, cellZ: candidate.cellZ, position: highestPoint(spec) };
    })
    .filter((site): site is LighthouseSite => site !== null)
    .sort((a, b) => Math.atan2(a.position.z, a.position.x) - Math.atan2(b.position.z, b.position.x));
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lighthouse/placement.test.ts`
Expected: 9 passed。若「至少覆盖 3 个扇区」因种子布局失败，说明候选在该半径内分布不足，改用固定种子 `20261204` 重新核对候选数量，并在测试失败信息中输出 `sites`；不要放宽断言。

- [ ] **Step 5: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit`

```bash
git add src/lighthouse/placement.ts src/lighthouse/placement.test.ts
git commit -m "feat(lighthouse): 添加灯塔选点"
```

---

### Task 3: 点亮状态机

**Files:**
- Create: `src/lighthouse/gameState.ts`
- Create: `src/lighthouse/gameState.test.ts`

**Interfaces:**
- Consumes: `lighthouseConfig`、`LighthouseSite`。
- Produces:
  - `type LighthousePhase = 'playing' | 'completed'`
  - `interface LighthouseGame`：
    - 只读 `total`、`litCount`、`phase`、`elapsed`
    - `isLit(index: number): boolean`
    - `start(): void`
    - `update(position, dt): { ignited: LighthouseSite | null; completed: boolean }`
  - `createLighthouseGame(sites: LighthouseSite[]): LighthouseGame`

- [ ] **Step 1: 写失败测试 `src/lighthouse/gameState.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createLighthouseGame } from './gameState';
import type { LighthouseSite } from './placement';

function site(x: number, y: number, z: number): LighthouseSite {
  return { cellX: 0, cellZ: 0, position: { x, y, z } };
}

const far = site(1000, 0, 0);

describe('createLighthouseGame', () => {
  it('start 之前不判定也不计时', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    const result = game.update({ x: 0, y: 0, z: 0 }, 1);
    expect(result.ignited).toBeNull();
    expect(game.elapsed).toBe(0);
    expect(game.litCount).toBe(0);
  });

  it('进入水平与垂直半径内点亮一次', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const first = game.update({ x: 20, y: 10, z: 0 }, 1 / 60);
    expect(first.ignited).not.toBeNull();
    expect(game.litCount).toBe(1);
    const second = game.update({ x: 20, y: 10, z: 0 }, 1 / 60);
    expect(second.ignited).toBeNull();
    expect(game.litCount).toBe(1);
  });

  it('垂直距离超限不点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const result = game.update({ x: 0, y: 61, z: 0 }, 1 / 60);
    expect(result.ignited).toBeNull();
  });

  it('水平距离超限不点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const result = game.update({ x: 31, y: 0, z: 0 }, 1 / 60);
    expect(result.ignited).toBeNull();
  });

  it('一帧最多点亮一座', () => {
    const game = createLighthouseGame([site(0, 0, 0), site(10, 0, 0)]);
    game.start();
    const first = game.update({ x: 5, y: 0, z: 0 }, 1 / 60);
    expect(first.ignited).not.toBeNull();
    expect(game.litCount).toBe(1);
    const second = game.update({ x: 5, y: 0, z: 0 }, 1 / 60);
    expect(second.ignited).not.toBeNull();
    expect(game.litCount).toBe(2);
  });

  it('全部点亮只返回一次 completed', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 0, y: 0, z: 0 }, 1 / 60).completed).toBe(true);
    expect(game.update({ x: 0, y: 0, z: 0 }, 1 / 60).completed).toBe(false);
    expect(game.phase).toBe('completed');
  });

  it('完成后计时冻结且不再判定', () => {
    const game = createLighthouseGame([site(0, 0, 0), far]);
    game.start();
    game.update({ x: 0, y: 0, z: 0 }, 2);
    expect(game.phase).toBe('playing');
    const elapsed = game.elapsed;
    game.update({ x: 1000, y: 0, z: 0 }, 2);
    expect(game.litCount).toBe(2);
    expect(game.elapsed).toBeGreaterThan(elapsed);
    const frozen = game.elapsed;
    const after = game.update({ x: 0, y: 0, z: 0 }, 5);
    expect(after.ignited).toBeNull();
    expect(game.elapsed).toBe(frozen);
  });

  it('空灯塔列表不会立即通关', () => {
    const game = createLighthouseGame([]);
    game.start();
    expect(game.update({ x: 0, y: 0, z: 0 }, 1).completed).toBe(false);
    expect(game.phase).toBe('playing');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lighthouse/gameState.test.ts`
Expected: FAIL，`Cannot find module './gameState'`。

- [ ] **Step 3: 实现 `src/lighthouse/gameState.ts`**

```ts
import { lighthouseConfig } from '../config';
import type { LighthouseSite } from './placement';

export type LighthousePhase = 'playing' | 'completed';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LighthouseGame {
  readonly total: number;
  readonly litCount: number;
  readonly phase: LighthousePhase;
  readonly elapsed: number;
  readonly sites: readonly LighthouseSite[];
  isLit(index: number): boolean;
  start(): void;
  update(position: Vec3, dt: number): { ignited: LighthouseSite | null; completed: boolean };
}

export function createLighthouseGame(sites: LighthouseSite[]): LighthouseGame {
  const lit = new Set<number>();
  let phase: LighthousePhase = 'playing';
  let elapsed = 0;
  let started = false;

  return {
    total: sites.length,
    get litCount(): number {
      return lit.size;
    },
    get phase(): LighthousePhase {
      return phase;
    },
    get elapsed(): number {
      return elapsed;
    },
    sites,
    isLit(index: number): boolean {
      return lit.has(index);
    },
    start(): void {
      started = true;
    },
    update(position: Vec3, dt: number) {
      if (!started || phase === 'completed') {
        return { ignited: null, completed: false };
      }

      elapsed += dt;

      const radiusSq = lighthouseConfig.igniteRadius * lighthouseConfig.igniteRadius;
      let ignited: LighthouseSite | null = null;
      let ignitedIndex = -1;

      for (let i = 0; i < sites.length; i++) {
        if (lit.has(i)) {
          continue;
        }
        const dx = position.x - sites[i].position.x;
        const dz = position.z - sites[i].position.z;
        const dy = position.y - sites[i].position.y;
        if (dx * dx + dz * dz >= radiusSq) {
          continue;
        }
        if (Math.abs(dy) >= lighthouseConfig.igniteHeight) {
          continue;
        }
        ignited = sites[i];
        ignitedIndex = i;
        break;
      }

      if (ignitedIndex >= 0) {
        lit.add(ignitedIndex);
      }

      const completed = sites.length > 0 && lit.size === sites.length;
      if (completed) {
        phase = 'completed';
      }

      return { ignited, completed };
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lighthouse/gameState.test.ts`
Expected: 8 passed。

- [ ] **Step 5: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit`

```bash
git add src/lighthouse/gameState.ts src/lighthouse/gameState.test.ts
git commit -m "feat(lighthouse): 添加点亮状态机"
```

---

### Task 4: 灯塔模型与粒子

**Files:**
- Create: `src/lighthouse/lighthouseGeometry.ts`
- Create: `src/lighthouse/lighthouseGeometry.test.ts`
- Create: `src/render/lighthouseParticles.ts`
- Create: `src/render/lighthouseParticles.test.ts`

**Interfaces:**
- Consumes: `lighthouseConfig`。
- Produces:
  - `createLighthouseVisual(): LighthouseVisual`
  - `LighthouseVisual`：`group: Group`、只读 `litProgress: number`、`setLit(progress: number): void`、`setCompletion(progress: number): void`、`dispose(): void`
  - `createLighthouseParticles(count: number, seed: number): LighthouseParticles`
  - `LighthouseParticles`：`points: Points`、`ignite(time: number): void`、`setLoop(loop: boolean): void`、`update(time: number): void`、`dispose(): void`

- [ ] **Step 1: 写失败测试 `src/lighthouse/lighthouseGeometry.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createLighthouseVisual } from './lighthouseGeometry';

describe('createLighthouseVisual', () => {
  it('返回包含塔体与光柱的场景组', () => {
    const visual = createLighthouseVisual();
    expect(visual.group.children.length).toBeGreaterThanOrEqual(5);
    visual.dispose();
  });

  it('setLit 推进灯室亮度并夹在 0–1', () => {
    const visual = createLighthouseVisual();
    visual.setLit(0.5);
    expect(visual.litProgress).toBe(0.5);
    visual.setLit(2);
    expect(visual.litProgress).toBe(1);
    visual.setLit(-1);
    expect(visual.litProgress).toBe(0);
    visual.dispose();
  });

  it('dispose 不抛错且可重复调用', () => {
    const visual = createLighthouseVisual();
    visual.dispose();
    expect(() => visual.dispose()).not.toThrow();
  });
});
```

- [ ] **Step 2: 写失败测试 `src/render/lighthouseParticles.test.ts`**

```ts
import { ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createLighthouseParticles } from './lighthouseParticles';

describe('createLighthouseParticles', () => {
  it('创建指定数量的点', () => {
    const particles = createLighthouseParticles(64, 7);
    const position = particles.points.geometry.getAttribute('position');
    expect(position.count).toBe(64);
    particles.dispose();
  });

  it('ignite 写入起始时间，setLoop 写入循环标记', () => {
    const particles = createLighthouseParticles(32, 7);
    const material = particles.points.material as ShaderMaterial;
    particles.ignite(12.5);
    particles.setLoop(true);
    expect(material.uniforms.uStart.value).toBe(12.5);
    expect(material.uniforms.uLoop.value).toBe(1);
    particles.dispose();
  });

  it('dispose 不抛错', () => {
    const particles = createLighthouseParticles(16, 1);
    particles.dispose();
    expect(() => particles.dispose()).not.toThrow();
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/lighthouse/lighthouseGeometry.test.ts src/render/lighthouseParticles.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 4: 实现 `src/lighthouse/lighthouseGeometry.ts`**

```ts
import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
} from 'three';
import { lighthouseConfig } from '../config';

const DIM_BEAM = new Color('#9fc7ff');
const LIT_BEAM = new Color('#ffcf8a');

const beamVertex = `
  varying float vH;
  void main() {
    vH = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const beamFragment = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vH;
  void main() {
    float a = uOpacity * smoothstep(0.0, 0.08, vH) * (1.0 - smoothstep(0.72, 1.0, vH));
    gl_FragColor = vec4(uColor, a);
  }
`;

export interface LighthouseVisual {
  group: Group;
  readonly litProgress: number;
  setLit(progress: number): void;
  setCompletion(progress: number): void;
  dispose(): void;
}

export function createLighthouseVisual(): LighthouseVisual {
  const cfg = lighthouseConfig;
  const group = new Group();

  const stoneGeometry = new CylinderGeometry(3.2, 3.8, 2.4, 8);
  const wallGeometry = new CylinderGeometry(1.6, 2.6, 14, 8);
  const lampGeometry = new CylinderGeometry(2.2, 2.2, 3, 8);
  const roofGeometry = new ConeGeometry(2.6, 2, 8);
  const beamGeometry = new CylinderGeometry(
    cfg.beamRadius,
    cfg.beamRadius * 1.4,
    cfg.beamHeight,
    12,
    1,
    true,
  );

  const stoneMaterial = new MeshStandardMaterial({
    color: '#8a7f72',
    flatShading: true,
    roughness: 1,
  });
  const wallMaterial = new MeshStandardMaterial({
    color: '#b9ae9a',
    flatShading: true,
    roughness: 1,
  });
  const lampMaterial = new MeshStandardMaterial({
    color: '#3a3f4a',
    emissive: '#ffcf8a',
    emissiveIntensity: 0,
    flatShading: true,
    roughness: 0.6,
  });
  const roofMaterial = new MeshStandardMaterial({
    color: '#6f655a',
    flatShading: true,
    roughness: 1,
  });
  const beamMaterial = new ShaderMaterial({
    vertexShader: beamVertex,
    fragmentShader: beamFragment,
    uniforms: {
      uColor: { value: DIM_BEAM.clone() },
      uOpacity: { value: 0.05 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });

  const stone = new Mesh(stoneGeometry, stoneMaterial);
  stone.position.y = 1.2;
  const wall = new Mesh(wallGeometry, wallMaterial);
  wall.position.y = 9.4;
  const lamp = new Mesh(lampGeometry, lampMaterial);
  lamp.position.y = 15.9;
  const roof = new Mesh(roofGeometry, roofMaterial);
  roof.position.y = 18.4;
  const beam = new Mesh(beamGeometry, beamMaterial);
  beam.position.y = 15.9 + cfg.beamHeight / 2;
  beam.renderOrder = 3;

  group.add(stone, wall, lamp, roof, beam);

  let litProgress = 0;
  let completion = 0;
  let disposed = false;

  const applyLit = (): void => {
    lampMaterial.emissiveIntensity = litProgress * 8;
    beamMaterial.uniforms.uOpacity.value = 0.05 + litProgress * 0.23;
    beamMaterial.uniforms.uColor.value.copy(DIM_BEAM).lerp(LIT_BEAM, litProgress);
    const scale = 1 + completion * 0.6;
    beam.scale.set(scale, 1, scale);
  };

  return {
    group,
    get litProgress(): number {
      return litProgress;
    },
    setLit(progress: number): void {
      litProgress = Math.min(1, Math.max(0, progress));
      applyLit();
    },
    setCompletion(progress: number): void {
      completion = Math.min(1, Math.max(0, progress));
      applyLit();
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of [stoneGeometry, wallGeometry, lampGeometry, roofGeometry, beamGeometry]) {
        geometry.dispose();
      }
      for (const material of [stoneMaterial, wallMaterial, lampMaterial, roofMaterial, beamMaterial]) {
        material.dispose();
      }
    },
  };
}
```

- [ ] **Step 5: 实现 `src/render/lighthouseParticles.ts`**

```ts
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
} from 'three';
import { lighthouseConfig } from '../config';
import { mulberry32 } from '../world/noise';

const vertexShader = `
  uniform float uTime;
  uniform float uStart;
  uniform float uLife;
  uniform float uLoop;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    float age = uLoop > 0.5 ? mod(uTime - uStart, uLife * 2.0) : uTime - uStart;
    float t = clamp(age / uLife, 0.0, 1.0);
    vec3 p = aSeed * age;
    p.y -= 4.9 * age * age;
    vAlpha = age < 0.0 ? 0.0 : (1.0 - t);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = 6.0 * (300.0 / max(-mv.z, 1.0)) * (1.0 - t);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    gl_FragColor = vec4(uColor, vAlpha * uOpacity);
  }
`;

export interface LighthouseParticles {
  points: Points;
  ignite(time: number): void;
  setLoop(loop: boolean): void;
  update(time: number): void;
  dispose(): void;
}

export function createLighthouseParticles(count: number, seed: number): LighthouseParticles {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const spread = 2 + rand() * 6;
    seeds[i * 3] = Math.cos(angle) * spread;
    seeds[i * 3 + 1] = 6 + rand() * 8;
    seeds[i * 3 + 2] = Math.sin(angle) * spread;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uStart: { value: -1000 },
      uLife: { value: lighthouseConfig.particleLife },
      uLoop: { value: 0 },
      uColor: { value: new Color('#ffd9a0') },
      uOpacity: { value: 0.9 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;

  let disposed = false;

  return {
    points,
    ignite(time: number): void {
      material.uniforms.uStart.value = time;
      points.visible = true;
    },
    setLoop(loop: boolean): void {
      material.uniforms.uLoop.value = loop ? 1 : 0;
      if (loop) {
        points.visible = true;
      }
    },
    update(time: number): void {
      material.uniforms.uTime.value = time;
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      geometry.dispose();
      material.dispose();
    },
  };
}
```

- [ ] **Step 6: 运行测试确认通过**

Run: `npx vitest run src/lighthouse/lighthouseGeometry.test.ts src/render/lighthouseParticles.test.ts`
Expected: 6 passed。

- [ ] **Step 7: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

```bash
git add src/lighthouse/lighthouseGeometry.ts src/lighthouse/lighthouseGeometry.test.ts src/render/lighthouseParticles.ts src/render/lighthouseParticles.test.ts
git commit -m "feat(lighthouse): 添加灯塔模型与粒子"
```

---

### Task 5: 灯塔管理器与云海消散

**Files:**
- Modify: `src/render/seaOfClouds.ts`（新增 `uDissolveRadius` 与 `setDissolve`）
- Modify: `src/render/seaOfClouds.test.ts`
- Modify: `src/core/Engine.ts`（新增 `setCloudDissolve`）
- Create: `src/lighthouse/LighthouseManager.ts`
- Create: `src/lighthouse/LighthouseManager.test.ts`

**Interfaces:**
- Consumes: `createLighthouseGame`、`createLighthouseVisual`、`createLighthouseParticles`、`lighthouseConfig`。
- Produces:
  - `createSeaOfClouds()` 返回值新增 `setDissolve(radius: number): void`
  - `Engine.setCloudDissolve(radius: number): void`
  - `interface LighthouseManagerHooks { onIgnite(index: number): void; onComplete(): void; setCloudDissolve(radius: number): void }`
  - `createLighthouseManager(scene: Scene, sites: LighthouseSite[], hooks: LighthouseManagerHooks): LighthouseManager`
  - `LighthouseManager`：`readonly game: LighthouseGame`、`update(dt, playerPosition)`、`dispose()`

- [ ] **Step 1: 给 `seaOfClouds.test.ts` 追加失败测试**

```ts
  it('setDissolve 写入消散半径，默认 0', () => {
    const sea = createSeaOfClouds();
    const material = sea.mesh.material as unknown as {
      uniforms: Record<string, { value: number }>;
    };
    expect(material.uniforms.uDissolveRadius.value).toBe(0);
    sea.setDissolve(1234);
    expect(material.uniforms.uDissolveRadius.value).toBe(1234);
    sea.dispose();
  });
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/seaOfClouds.test.ts`
Expected: FAIL，`sea.setDissolve is not a function`。

- [ ] **Step 3: 修改 `src/render/seaOfClouds.ts`**

fragment shader 中增加 uniform 声明：

```glsl
  uniform float uDissolveRadius;
  uniform vec3 uCloudColor;
```

在 `float alpha = cloud * uOpacity * edge;` 之前插入：

```glsl
    float dissolve = smoothstep(uDissolveRadius - 300.0, uDissolveRadius,
                                distance(vWorldXZ, vec2(0.0)));
    alpha *= dissolve;
```

注意：必须先计算 `dissolve` 再乘到 `alpha`，且要在 `float alpha = ...` 之后、`if (alpha < 0.01)` 之前；若顺序写反，`alpha` 未定义。

uniforms 中新增：

```ts
      uDissolveRadius: { value: 0 },
```

返回对象类型与实现新增：

```ts
  setDissolve(radius: number): void;
```

```ts
    setDissolve(radius: number): void {
      material.uniforms.uDissolveRadius.value = radius;
    },
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/render/seaOfClouds.test.ts`
Expected: 3 passed。

- [ ] **Step 5: 给 `src/core/Engine.ts` 增加方法**

在 `onUpdate` 之前插入：

```ts
  setCloudDissolve(radius: number): void {
    this.clouds.setDissolve(radius);
  }
```

- [ ] **Step 6: 写失败测试 `src/lighthouse/LighthouseManager.test.ts`**

```ts
import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { createLighthouseManager } from './LighthouseManager';
import type { LighthouseSite } from './placement';

function site(x: number, z: number): LighthouseSite {
  return { cellX: 0, cellZ: 0, position: { x, y: 0, z } };
}

describe('createLighthouseManager', () => {
  it('玩家进入半径后触发 onIgnite 并更新进度', () => {
    const ignited: number[] = [];
    const manager = createLighthouseManager(new Scene(), [site(0, 0), site(500, 0)], {
      onIgnite: (index) => ignited.push(index),
      onComplete: () => {},
      setCloudDissolve: () => {},
    });
    manager.game.start();
    manager.update(1 / 60, { x: 0, y: 0, z: 0 });
    expect(ignited).toEqual([0]);
    expect(manager.game.litCount).toBe(1);
    manager.dispose();
  });

  it('全部点亮后只触发一次 onComplete，并推进云海消散', () => {
    let completions = 0;
    const dissolve: number[] = [];
    const manager = createLighthouseManager(new Scene(), [site(0, 0), site(10, 0)], {
      onIgnite: () => {},
      onComplete: () => {
        completions += 1;
      },
      setCloudDissolve: (radius) => dissolve.push(radius),
    });
    manager.game.start();
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    expect(completions).toBe(1);
    expect(dissolve.length).toBeGreaterThan(1);
    expect(dissolve[dissolve.length - 1]).toBeGreaterThan(0);
    manager.dispose();
  });

  it('dispose 不抛错', () => {
    const manager = createLighthouseManager(new Scene(), [site(0, 0)], {
      onIgnite: () => {},
      onComplete: () => {},
      setCloudDissolve: () => {},
    });
    manager.dispose();
    expect(() => manager.dispose()).not.toThrow();
  });
});
```

- [ ] **Step 7: 运行测试确认失败**

Run: `npx vitest run src/lighthouse/LighthouseManager.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 8: 实现 `src/lighthouse/LighthouseManager.ts`**

```ts
import { Group, type Scene } from 'three';
import { lighthouseConfig } from '../config';
import { createLighthouseParticles, type LighthouseParticles } from '../render/lighthouseParticles';
import { createLighthouseGame, type LighthouseGame } from './gameState';
import { createLighthouseVisual, type LighthouseVisual } from './lighthouseGeometry';
import type { LighthouseSite } from './placement';

const VISIBLE_RANGE = 1500;
const LIT_FADE_SECONDS = 0.4;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LighthouseManagerHooks {
  onIgnite(index: number): void;
  onComplete(): void;
  setCloudDissolve(radius: number): void;
}

export interface LighthouseManager {
  readonly game: LighthouseGame;
  update(dt: number, playerPosition: Vec3): void;
  dispose(): void;
}

export function createLighthouseManager(
  scene: Scene,
  sites: LighthouseSite[],
  hooks: LighthouseManagerHooks,
): LighthouseManager {
  const root = new Group();
  scene.add(root);

  const visuals: LighthouseVisual[] = [];
  const particles: LighthouseParticles[] = [];
  const litProgress: number[] = [];

  for (let i = 0; i < sites.length; i++) {
    const visual = createLighthouseVisual();
    visual.group.position.set(sites[i].position.x, sites[i].position.y, sites[i].position.z);
    root.add(visual.group);

    const effect = createLighthouseParticles(lighthouseConfig.particleCount, 1000 + i);
    effect.points.position.set(sites[i].position.x, sites[i].position.y + 16, sites[i].position.z);
    root.add(effect.points);

    visuals.push(visual);
    particles.push(effect);
    litProgress.push(0);
  }

  const game = createLighthouseGame(sites);
  let time = 0;
  let completionElapsed = -1;
  let completionStarted = false;
  let visible = true;
  let disposed = false;

  return {
    game,
    update(dt: number, playerPosition: Vec3): void {
      time += dt;

      const { ignited, completed } = game.update(playerPosition, dt);
      if (ignited) {
        const index = sites.indexOf(ignited);
        if (index >= 0) {
          particles[index].ignite(time);
          hooks.onIgnite(index);
        }
      }

      for (let i = 0; i < visuals.length; i++) {
        const target = game.isLit(i) ? 1 : 0;
        if (litProgress[i] < target) {
          litProgress[i] = Math.min(1, litProgress[i] + dt / LIT_FADE_SECONDS);
        }
        visuals[i].setLit(litProgress[i]);
        particles[i].update(time);
      }

      if (completed && !completionStarted) {
        completionStarted = true;
        completionElapsed = 0;
        hooks.onComplete();
        for (const effect of particles) {
          effect.setLoop(true);
        }
      }

      if (completionStarted) {
        completionElapsed = Math.min(
          lighthouseConfig.completionSeconds,
          completionElapsed + dt,
        );
        const ratio = completionElapsed / lighthouseConfig.completionSeconds;
        for (const visual of visuals) {
          visual.setCompletion(ratio);
        }
        hooks.setCloudDissolve(ratio * lighthouseConfig.cloudDissolveRadius);
      }

      const near = sites.some(
        (site) =>
          Math.hypot(
            site.position.x - playerPosition.x,
            site.position.z - playerPosition.z,
          ) < VISIBLE_RANGE,
      );
      if (near !== visible) {
        visible = near;
        root.visible = near;
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const visual of visuals) {
        visual.dispose();
      }
      for (const effect of particles) {
        effect.dispose();
      }
      root.removeFromParent();
    },
  };
}
```

- [ ] **Step 9: 运行测试确认通过**

Run: `npx vitest run src/lighthouse/LighthouseManager.test.ts src/render/seaOfClouds.test.ts`
Expected: 6 passed。

- [ ] **Step 10: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

```bash
git add src/render/seaOfClouds.ts src/render/seaOfClouds.test.ts src/core/Engine.ts src/lighthouse/LighthouseManager.ts src/lighthouse/LighthouseManager.test.ts
git commit -m "feat(lighthouse): 添加灯塔管理器与云海消散"
```

---

### Task 6: HUD 与开始回调

**Files:**
- Create: `src/ui/hud.ts`
- Create: `src/ui/hud.test.ts`
- Modify: `src/ui/startScreen.ts:3-31`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `formatElapsed(seconds: number): string`
  - `createHud(container: HTMLElement): Hud`
  - `Hud`：`setProgress(lit: number, total: number): void`、`showCompletion(elapsedSeconds: number): void`、`dispose(): void`
  - `setupStartScreen(controller: GliderController, onStart?: () => void): void`

- [ ] **Step 1: 写失败测试 `src/ui/hud.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { formatElapsed } from './hud';

describe('formatElapsed', () => {
  it('格式化为 mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(65)).toBe('01:05');
    expect(formatElapsed(3599)).toBe('59:59');
  });

  it('负数与小数向下取整', () => {
    expect(formatElapsed(-3)).toBe('00:00');
    expect(formatElapsed(59.9)).toBe('00:59');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/ui/hud.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `src/ui/hud.ts`**

```ts
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export interface Hud {
  setProgress(lit: number, total: number): void;
  showCompletion(elapsedSeconds: number): void;
  dispose(): void;
}

export function createHud(container: HTMLElement): Hud {
  let lastLit = -1;
  let lastTotal = -1;

  const progress = document.createElement('div');
  progress.textContent = '灯塔 0 / 0';
  progress.style.cssText = [
    'position:fixed',
    'top:18px',
    'right:20px',
    'z-index:20',
    'padding:8px 14px',
    'border-radius:999px',
    'background:rgba(10,18,28,0.55)',
    'color:#f5f7fa',
    'font:600 14px/1.4 system-ui,Segoe UI,Microsoft YaHei,sans-serif',
    'letter-spacing:2px',
    'pointer-events:none',
    'user-select:none',
  ].join(';');
  container.appendChild(progress);

  const overlay = document.createElement('div');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:30',
    'display:none',
    'align-items:center',
    'justify-content:center',
    'background:radial-gradient(circle at 50% 45%,rgba(24,44,66,0.35),rgba(8,14,22,0.72))',
    'font-family:system-ui,Segoe UI,Microsoft YaHei,sans-serif',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'gap:14px',
    'padding:36px 52px',
    'border-radius:18px',
    'background:rgba(12,20,30,0.82)',
    'color:#f5f7fa',
    'box-shadow:0 20px 60px rgba(0,0,0,0.35)',
  ].join(';');

  const title = document.createElement('h2');
  title.textContent = '黎明到来';
  title.style.cssText = 'margin:0;font-size:34px;letter-spacing:10px;font-weight:600;';

  const subtitle = document.createElement('p');
  subtitle.textContent = '用时 00:00';
  subtitle.style.cssText = 'margin:0;font-size:15px;letter-spacing:2px;opacity:0.82;';

  const button = document.createElement('button');
  button.textContent = '再来一局';
  button.style.cssText = [
    'margin-top:10px',
    'padding:10px 26px',
    'border:1px solid rgba(255,207,138,0.65)',
    'border-radius:999px',
    'background:rgba(255,207,138,0.12)',
    'color:#ffcf8a',
    'font:600 15px/1.4 system-ui,Segoe UI,Microsoft YaHei,sans-serif',
    'letter-spacing:4px',
    'cursor:pointer',
  ].join(';');
  button.addEventListener('click', () => location.reload());

  card.append(title, subtitle, button);
  overlay.appendChild(card);
  container.appendChild(overlay);

  return {
    setProgress(lit: number, total: number): void {
      if (lit === lastLit && total === lastTotal) {
        return;
      }
      lastLit = lit;
      lastTotal = total;
      progress.textContent = `灯塔 ${lit} / ${total}`;
    },
    showCompletion(elapsedSeconds: number): void {
      subtitle.textContent = `用时 ${formatElapsed(elapsedSeconds)}`;
      overlay.style.display = 'flex';
    },
    dispose(): void {
      progress.remove();
      overlay.remove();
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/ui/hud.test.ts`
Expected: 2 passed。

- [ ] **Step 5: 修改 `src/ui/startScreen.ts`**

函数签名改为：

```ts
export function setupStartScreen(controller: GliderController, onStart?: () => void): void {
```

在 `const hint = ...` 之后新增：

```ts
  let started = false;
```

把 `lock` 监听改为：

```ts
  controller.controls.addEventListener('lock', () => {
    clearHint();
    screen.classList.add('hidden');
    if (!started) {
      started = true;
      onStart?.();
    }
  });
```

- [ ] **Step 6: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

```bash
git add src/ui/hud.ts src/ui/hud.test.ts src/ui/startScreen.ts
git commit -m "feat(ui): 添加灯塔进度与通关面板"
```

---

### Task 7: WebAudio 风声与事件音

**Files:**
- Create: `src/audio/audio.ts`
- Create: `src/audio/audio.test.ts`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `windCutoff(speed: number): number`
  - `windGain(speed: number): number`
  - `createAudio(): GameAudio`
  - `GameAudio`：`unlock()`、`setSpeed(speed)`、`playIgnite()`、`playCompletion()`、`toggleMute()`、`dispose()`

- [ ] **Step 1: 写失败测试 `src/audio/audio.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { windCutoff, windGain } from './audio';

describe('windCutoff', () => {
  it('随速度升高并封顶', () => {
    expect(windCutoff(0)).toBe(300);
    expect(windCutoff(55)).toBe(1200);
    expect(windCutoff(200)).toBe(1200);
  });
});

describe('windGain', () => {
  it('随速度升高并封顶', () => {
    expect(windGain(0)).toBe(0);
    expect(windGain(55)).toBeCloseTo(0.08, 6);
    expect(windGain(200)).toBeCloseTo(0.08, 6);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/audio/audio.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `src/audio/audio.ts`**

```ts
const MAX_SPEED = 55;
const WIND_BASE_HZ = 300;
const WIND_RANGE_HZ = 900;
const WIND_MAX_GAIN = 0.08;

export function windCutoff(speed: number): number {
  return WIND_BASE_HZ + Math.min(Math.max(speed, 0) / MAX_SPEED, 1) * WIND_RANGE_HZ;
}

export function windGain(speed: number): number {
  return Math.min(Math.max(speed, 0) / MAX_SPEED, 1) * WIND_MAX_GAIN;
}

export interface GameAudio {
  unlock(): void;
  setSpeed(speed: number): void;
  playIgnite(): void;
  playCompletion(): void;
  toggleMute(): void;
  dispose(): void;
}

export function createAudio(): GameAudio {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let windGainNode: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let muted = false;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (context || disposed) {
      return context;
    }
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return null;
    }

    context = new AudioCtor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = WIND_BASE_HZ;

    windGainNode = context.createGain();
    windGainNode.gain.value = 0;

    source.connect(windFilter);
    windFilter.connect(windGainNode);
    windGainNode.connect(master);
    source.start();

    return context;
  };

  const tone = (
    frequency: number,
    duration: number,
    peak: number,
    type: OscillatorType,
    attack: number,
  ): void => {
    if (!context || !master) {
      return;
    }
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
  };

  const chord = (
    frequencies: number[],
    fadeIn: number,
    hold: number,
    decay: number,
    peak: number,
  ): void => {
    if (!context || !master) {
      return;
    }
    const now = context.currentTime;
    const total = fadeIn + hold + decay;
    for (const frequency of frequencies) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(peak, now + fadeIn);
      gain.gain.setValueAtTime(peak, now + fadeIn + hold);
      gain.gain.linearRampToValueAtTime(0, now + total);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(now);
      oscillator.stop(now + total + 0.1);
    }
  };

  const toggleMute = (): void => {
    muted = !muted;
    if (context && master) {
      master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'KeyM') {
      toggleMute();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  return {
    unlock(): void {
      const created = ensureContext();
      if (created && created.state === 'suspended') {
        void created.resume();
      }
    },
    setSpeed(speed: number): void {
      if (!context || !windFilter || !windGainNode) {
        return;
      }
      const now = context.currentTime;
      windFilter.frequency.setTargetAtTime(windCutoff(speed), now, 0.15);
      windGainNode.gain.setTargetAtTime(windGain(speed), now, 0.15);
    },
    playIgnite(): void {
      if (!context) {
        return;
      }
      tone(880, 1.2, 0.15, 'triangle', 0.02);
      tone(1320, 1.2, 0.15, 'triangle', 0.02);
    },
    playCompletion(): void {
      if (!context) {
        return;
      }
      chord([523.25, 659.25, 783.99], 2, 2, 3, 0.08);
    },
    toggleMute,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
      }
      if (context) {
        void context.close();
        context = null;
      }
      master = null;
      windGainNode = null;
      windFilter = null;
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/audio/audio.test.ts`
Expected: 2 passed。

- [ ] **Step 5: 全量验证并提交**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

```bash
git add src/audio/audio.ts src/audio/audio.test.ts
git commit -m "feat(audio): 添加风声与事件音效"
```

---

### Task 8: 装配与浏览器验收

**Files:**
- Modify: `src/main.ts`（完整替换）

**Interfaces:**
- Consumes: `pickLighthouseSites`、`createLighthouseManager`、`createHud`、`createAudio`、`setupStartScreen(controller, onStart)`、`Engine.setCloudDissolve`、`GliderController.speed`。
- Produces: 可玩的 W6 构建。

- [ ] **Step 1: 用以下内容替换 `src/main.ts`**

```ts
import { createAudio } from './audio/audio';
import { Engine } from './core/Engine';
import { createLighthouseManager } from './lighthouse/LighthouseManager';
import { pickLighthouseSites } from './lighthouse/placement';
import { GliderController } from './player/GliderController';
import { createHud } from './ui/hud';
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

const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
const sites = pickLighthouseSites(seed);
const hud = createHud(document.body);
const audio = createAudio();
const manager = createLighthouseManager(engine.scene, sites, {
  onIgnite: () => audio.playIgnite(),
  onComplete: () => {
    audio.playCompletion();
    hud.showCompletion(manager.game.elapsed);
  },
  setCloudDissolve: (radius) => engine.setCloudDissolve(radius),
});
hud.setProgress(0, manager.game.total);

engine.onUpdate((dt) => {
  controller.update(dt);
  world.update(dt, controller.position);
  manager.update(dt, controller.position);
  hud.setProgress(manager.game.litCount, manager.game.total);
  audio.setSpeed(controller.speed);
});

setupStartScreen(controller, () => {
  audio.unlock();
  manager.game.start();
});

engine.start();
```

- [ ] **Step 2: 全量静态验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全部通过，构建产物仅保留既有的 chunk 体积提示。

- [ ] **Step 3: 浏览器验收（必须实际打开）**

Run: `npm run dev`，在浏览器打开 Vite 提示的地址，逐条确认：

1. 开始界面正常，点击后锁定鼠标，HUD 右上角出现「灯塔 0 / N」，N 在 5–7。
2. 环顾四周能看到至少一根淡蓝光柱。
3. 飞近光柱底部的塔，距离约 30 内自动点亮：灯室发光、光柱变金、出现粒子、听到钟声、HUD 数字增加。
4. 俯冲撞向云海：不会穿过，接近时明显减速并被托住。
5. 点亮全部灯塔：云海从出生岛方向向外散开，所有光柱增强，显示「黎明到来」、用时与「再来一局」。
6. 点击「再来一局」后页面刷新，灯塔布局变化。
7. 飞行时能听到风声，速度越快越明显；按 M 静音、再按恢复。
8. 帧率与 W5 相当（可用浏览器 Performance 面板观察，目标 55 fps 以上）。

若某条不满足，记录现象并修复对应模块后重跑本步骤；不要跳过。

- [ ] **Step 4: 提交**

```bash
git add src/main.ts
git commit -m "feat(game): 装配灯塔玩法与通关流程"
```

- [ ] **Step 5: 收尾验证**

Run: `git status --short && git log --oneline -10`
Expected: 工作区 clean，提交历史包含任务 1–8 的提交。

---

## 计划自检

- **Spec 覆盖**：选点（Task 2）、状态机（Task 3）、模型与粒子（Task 4）、管理器与云海消散（Task 5）、HUD（Task 6）、音频（Task 7）、软地板（Task 1）、装配与验收（Task 8）。
- **类型一致性**：`LighthouseSite` 在 Task 2 定义，Task 3/5 复用；`game.update` 返回 `{ ignited, completed }` 在 Task 3 定义并被 Task 5 消费；`setCloudDissolve` 在 Task 5 定义并被 Task 8 调用。
- **已知人工验证项**：真实 pointer lock、WebAudio 手势限制、云海 shader 视觉、bloom 下的灯室亮度，均在 Task 8 Step 3 覆盖。

---

## 最终实现偏差注记

本节记录 W6 最终整分支审查后的实际实现与上方计划的差异，不重写历史任务正文。

- 光柱参数（颜色、不透明度、完成增益、可见范围、点亮淡入时长）已收进 `lighthouseConfig`；光柱混合方式从加色改为 `NormalBlending`，避免亮天空下泛白。
- `setupStartScreen` 增加第三个参数 `shouldShowOnUnlock`：通关后解锁指针不再弹回开始遮罩。
- 通关面板出现时调用 `exitPointerLock`，并新增「继续飞行」按钮恢复指针锁；遮罩本身点击穿透，只有卡片可交互。
- `pickLighthouseSites(seed, spawn)` 的距离与扇区改为相对出生点计算。
- 岛屿轮廓抽到 `src/world/contour.ts`，散布采样与 `World.sampleGround` 粗筛共用同一轮廓。
- 新增 `audioConfig`，风声音量、截止频率与平滑参数从配置读取；音频创建失败时静默降级。
- 粒子循环周期改为配置项 `lighthouseConfig.particleLoopPeriod`（2 秒），不再使用 `uLife * 2`。



