# Sky Islands W1 垂直切片 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个可运行、可部署的 W1 版本：带惯性飞行的单座低多边形浮岛，四层地貌色与棱面感，地形碰撞，GitHub Pages 可访问。

**Architecture:** 纯函数模块（噪声、高度场、顶点色、物理）与 Three.js 渲染层分离。所有世界生成参数集中在 `config.ts`，网格与碰撞共用 `sampleHeight`。交互层用 PointerLockControls 管视角，速度矢量自管。

**Tech Stack:** Node.js 20.19.4、Vite 8.4.1、TypeScript 7.0.2、three 0.187.0、@types/three 0.187.0、Vitest 4.1.12。

**Spec:** `docs/superpowers/specs/2026-12-03-sky-islands-w1-design.md`

## Global Constraints

- 包版本固定为：`three@^0.187.0`、`@types/three@^0.187.0`、`vite@^8.4.1`、`typescript@^7.0.2`、`vitest@^4.1.12`（Vitest 5 要求 Node ≥22.12，本机为 Node 20.19.4）。
- `vite.config.ts` 的 `base` 必须是 `/sky-islands/`。
- 不引入任何外部模型、贴图、字体、UI 框架；全部程序化生成。
- TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含 Claude 或 AI 元信息。
- 每完成一个任务，必须通过 `npx tsc --noEmit` 与 `npx vitest run`（Task 1 仅有 typecheck）。
- 网格生成与碰撞必须调用同一个 `sampleHeight`，参数只从 `config.ts` 读取。
- 文件编码 UTF-8，换行符交给 git 默认处理。

## 与 spec 的一处结构细化

spec 的 `player/collision.ts` 在计划中实现为 `player/physics.ts`，同时导出碰撞与速度积分两个纯函数：两者都是无 DOM 依赖的可测逻辑，放同一文件便于 TDD。其余文件与 spec 一致。

## 文件结构

| 文件 | 职责 |
|---|---|
| `package.json` | 依赖与脚本 |
| `tsconfig.json` | 严格模式 TS 配置 |
| `vite.config.ts` | base 路径与 Vitest 配置 |
| `index.html` | 页面骨架、全屏容器、开始遮罩 DOM/CSS |
| `.gitignore` | 忽略 `node_modules`、`dist` |
| `src/config.ts` | 全部可调参数 |
| `src/core/Engine.ts` | renderer / scene / camera / 光照 / resize / 主循环 |
| `src/world/noise.ts` | mulberry32、Perlin 2D、fBm |
| `src/world/heightfield.ts` | 岛屿高度解析采样、径向掩码 |
| `src/world/terrainColor.ts` | 归一化高度 → 地貌颜色 |
| `src/world/IslandChunk.ts` | 地形几何、裙边几何、合并 Mesh |
| `src/player/physics.ts` | 速度积分、地形碰撞 |
| `src/player/GliderController.ts` | PointerLock 视角、输入、每帧更新 |
| `src/ui/startScreen.ts` | 遮罩显示/隐藏、锁定鼠标 |
| `src/main.ts` | 组装并启动 |
| `.github/workflows/deploy.yml` | Pages 构建部署 |

测试文件与源码同目录：`src/world/noise.test.ts`、`src/world/heightfield.test.ts`、`src/world/terrainColor.test.ts`、`src/world/IslandChunk.test.ts`、`src/player/physics.test.ts`。

---

### Task 1: 工程脚手架

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `.gitignore`
- Create: `src/config.ts`
- Create: `src/main.ts`（临时验证版本，Task 6 替换）

**Interfaces:**
- Consumes: 无
- Produces: 可运行的 Vite 工程；`config.ts` 导出 `worldConfig`、`terrainConfig`、`playerConfig`、`cameraConfig`、`lightingConfig`。

- [ ] **Step 1: 创建 `package.json`**

```json
{
  "name": "sky-islands",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "three": "^0.187.0"
  },
  "devDependencies": {
    "@types/three": "^0.187.0",
    "typescript": "^7.0.2",
    "vite": "^8.4.1",
    "vitest": "^4.1.12"
  }
}
```

- [ ] **Step 2: 创建 `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": false,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "skipLibCheck": true,
    "types": ["vite/client"]
  },
  "include": ["src"]
}
```

- [ ] **Step 3: 创建 `vite.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/sky-islands/',
  test: {
    environment: 'node',
  },
});
```

- [ ] **Step 4: 创建 `.gitignore`**

```gitignore
node_modules/
dist/
*.local
.DS_Store
```

- [ ] **Step 5: 创建 `index.html`**

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>浮空群岛 Sky Islands</title>
    <style>
      html,
      body {
        margin: 0;
        height: 100%;
        overflow: hidden;
        background: #bfd8e8;
        font-family: system-ui, "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      #app {
        width: 100%;
        height: 100%;
      }
      #start-screen {
        position: fixed;
        inset: 0;
        z-index: 10;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        color: #f5f7fa;
        background: radial-gradient(circle at 50% 40%, rgba(24, 44, 66, 0.55), rgba(10, 18, 28, 0.85));
        cursor: pointer;
        user-select: none;
      }
      #start-screen h1 {
        margin: 0;
        font-size: 48px;
        letter-spacing: 8px;
        font-weight: 600;
      }
      #start-screen p {
        margin: 0;
        font-size: 16px;
        letter-spacing: 3px;
        opacity: 0.8;
      }
      #start-screen.hidden {
        display: none;
      }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <div id="start-screen">
      <h1>浮空群岛</h1>
      <p>点击开始飞行</p>
    </div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

- [ ] **Step 6: 创建 `src/config.ts`**

```ts
import type { ColorRepresentation } from 'three';

export const worldConfig = {
  seed: 20261203,
  center: { x: 0, z: 0 },
  radius: 140,
  amplitude: 45,
  noiseScale: 0.012,
  segments: 128,
};

export const terrainConfig = {
  thresholds: [0.18, 0.55, 0.8],
  blend: 0.02,
  colors: {
    sand: '#e8d5a3' as ColorRepresentation,
    grass: '#8fbc5a' as ColorRepresentation,
    rock: '#8a7f72' as ColorRepresentation,
    snow: '#f5f7fa' as ColorRepresentation,
    skirtDeep: '#4a3f35' as ColorRepresentation,
  },
};

export const playerConfig = {
  pushAccel: 60,
  verticalAccel: 40,
  damping: 0.98,
  clearance: 2,
  startOffsetY: 30,
};

export const cameraConfig = {
  fov: 60,
  near: 0.1,
  far: 4000,
};

export const lightingConfig = {
  background: '#bfd8e8' as ColorRepresentation,
  sunColor: '#ffffff' as ColorRepresentation,
  sunIntensity: 1.2,
  sunDirection: { x: -1, y: 2, z: 1 },
  hemiSky: '#d7ecff' as ColorRepresentation,
  hemiGround: '#6b5a45' as ColorRepresentation,
  hemiIntensity: 0.6,
};
```

- [ ] **Step 7: 创建临时 `src/main.ts` 验证工程**

```ts
import * as THREE from 'three';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#bfd8e8');

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.z = 3;

const cube = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshNormalMaterial());
scene.add(cube);

renderer.setAnimationLoop(() => {
  cube.rotation.x += 0.01;
  cube.rotation.y += 0.01;
  renderer.render(scene, camera);
});
```

- [ ] **Step 8: 安装依赖**

Run: `npm install`

Expected: 生成 `node_modules/` 与 `package-lock.json`，无安装错误。

- [ ] **Step 9: 验证类型与构建**

Run: `npx tsc --noEmit && npm run build`

Expected: 两条命令均退出码 0，生成 `dist/`。

- [ ] **Step 10: 提交**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html .gitignore src/config.ts src/main.ts
git commit -m "chore(project): 初始化 Vite + TypeScript + Three.js 工程"
```

---

### Task 2: Perlin 噪声与 fBm

**Files:**
- Create: `src/world/noise.ts`
- Test: `src/world/noise.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `mulberry32(seed: number): () => number`
  - `class PerlinNoise { constructor(seed: number); perlin2(x: number, y: number): number; fbm(x: number, y: number, octaves?: number): number }`
  - `perlin2` 返回值在 `[-1.01, 1.01]`，`fbm` 返回值在 `[0, 1]`。

- [ ] **Step 1: 写失败测试 `src/world/noise.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { mulberry32, PerlinNoise } from './noise';

describe('mulberry32', () => {
  it('相同 seed 产生相同序列', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 10; i++) {
      expect(a()).toBe(b());
    }
  });

  it('输出在 [0, 1)', () => {
    const rand = mulberry32(123);
    for (let i = 0; i < 1000; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('PerlinNoise', () => {
  it('相同 seed 与输入产生相同输出', () => {
    const a = new PerlinNoise(42);
    const b = new PerlinNoise(42);
    for (let i = 0; i < 20; i++) {
      expect(a.perlin2(i * 0.37, i * 0.11)).toBeCloseTo(b.perlin2(i * 0.37, i * 0.11), 12);
    }
  });

  it('perlin2 输出落在 [-1.01, 1.01]', () => {
    const noise = new PerlinNoise(2026);
    for (let i = 0; i < 5000; i++) {
      const v = noise.perlin2(i * 0.073, i * 0.041);
      expect(v).toBeGreaterThanOrEqual(-1.01);
      expect(v).toBeLessThanOrEqual(1.01);
    }
  });

  it('不同 seed 产生不同结果', () => {
    const a = new PerlinNoise(1);
    const b = new PerlinNoise(2);
    expect(a.perlin2(12.3, 45.6)).not.toBeCloseTo(b.perlin2(12.3, 45.6), 6);
  });

  it('fbm 输出落在 [0, 1] 且确定', () => {
    const a = new PerlinNoise(99);
    const b = new PerlinNoise(99);
    for (let i = 0; i < 1000; i++) {
      const v = a.fbm(i * 0.017, i * 0.029);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeCloseTo(b.fbm(i * 0.017, i * 0.029), 12);
    }
  });

  it('fbm 在相邻位置产生差异', () => {
    const noise = new PerlinNoise(5);
    expect(noise.fbm(10, 10)).not.toBeCloseTo(noise.fbm(10.5, 10), 6);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/noise.test.ts`

Expected: FAIL，报错无法解析 `./noise`。

- [ ] **Step 3: 实现 `src/world/noise.ts`**

```ts
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function grad(hash: number, x: number, y: number): number {
  const g = GRAD2[hash & 7];
  return g[0] * x + g[1] * y;
}

export class PerlinNoise {
  private readonly perm: Uint8Array;

  constructor(seed: number) {
    const rand = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      p[i] = i;
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  perlin2(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const X = xi & 255;
    const Y = yi & 255;
    const xf = x - xi;
    const yf = y - yi;
    const u = fade(xf);
    const v = fade(yf);
    const p = this.perm;

    const aa = p[p[X] + Y];
    const ab = p[p[X] + Y + 1];
    const ba = p[p[X + 1] + Y];
    const bb = p[p[X + 1] + Y + 1];

    const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  fbm(x: number, y: number, octaves = 6): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.perlin2(x * freq, y * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    const value = (sum / norm) * 0.5 + 0.5;
    return Math.min(1, Math.max(0, value));
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/noise.test.ts`

Expected: PASS，全部用例通过。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/noise.ts src/world/noise.test.ts
git commit -m "feat(world): 实现可复现的 Perlin 噪声与 fBm"
```

---

### Task 3: 岛屿高度场

**Files:**
- Create: `src/world/heightfield.ts`
- Test: `src/world/heightfield.test.ts`

**Interfaces:**
- Consumes: `PerlinNoise`（Task 2）、`worldConfig`（Task 1）
- Produces:
  - `smoothstep(edge0: number, edge1: number, x: number): number`
  - `sampleHeight(x: number, z: number): number` —— 返回值 `[0, amplitude]`，岛半径外为 0
  - `islandRadius(): number`
  - `islandCenter(): { x: number; z: number }`

- [ ] **Step 1: 写失败测试 `src/world/heightfield.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { islandCenter, islandRadius, sampleHeight, smoothstep } from './heightfield';
import { worldConfig } from '../config';

describe('smoothstep', () => {
  it('边界与中点取值正确', () => {
    expect(smoothstep(1.0, 0.6, 0)).toBe(1);
    expect(smoothstep(1.0, 0.6, 0.6)).toBe(0);
    expect(smoothstep(1.0, 0.6, 1)).toBe(0);
    expect(smoothstep(1.0, 0.6, 0.8)).toBeCloseTo(0.5, 6);
  });
});

describe('sampleHeight', () => {
  it('岛心高度为正且不超过振幅', () => {
    const h = sampleHeight(worldConfig.center.x, worldConfig.center.z);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThanOrEqual(worldConfig.amplitude);
  });

  it('岛半径之外高度为 0', () => {
    expect(sampleHeight(worldConfig.radius, 0)).toBe(0);
    expect(sampleHeight(worldConfig.radius * 2, 0)).toBe(0);
    expect(sampleHeight(0, -worldConfig.radius * 3)).toBe(0);
  });

  it('相同坐标得到相同高度', () => {
    expect(sampleHeight(37.5, -12.25)).toBe(sampleHeight(37.5, -12.25));
  });

  it('中心高于接近边缘处', () => {
    const centerHeight = sampleHeight(0, 0);
    const nearEdge = sampleHeight(worldConfig.radius * 0.9, 0);
    expect(centerHeight).toBeGreaterThan(nearEdge);
  });

  it('输出始终非负', () => {
    for (let i = 0; i < 2000; i++) {
      const angle = (i / 2000) * Math.PI * 2;
      const r = (i / 2000) * worldConfig.radius * 1.2;
      expect(sampleHeight(Math.cos(angle) * r, Math.sin(angle) * r)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('岛屿元信息', () => {
  it('半径与岛心来自配置', () => {
    expect(islandRadius()).toBe(worldConfig.radius);
    expect(islandCenter()).toEqual(worldConfig.center);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/heightfield.test.ts`

Expected: FAIL，无法解析 `./heightfield`。

- [ ] **Step 3: 实现 `src/world/heightfield.ts`**

```ts
import { worldConfig } from '../config';
import { PerlinNoise } from './noise';

const noise = new PerlinNoise(worldConfig.seed);

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function sampleHeight(x: number, z: number): number {
  const dx = x - worldConfig.center.x;
  const dz = z - worldConfig.center.z;
  const r = Math.sqrt(dx * dx + dz * dz) / worldConfig.radius;
  const mask = smoothstep(1.0, 0.6, r);
  const base = noise.fbm(x * worldConfig.noiseScale, z * worldConfig.noiseScale);
  return base * mask * worldConfig.amplitude;
}

export function islandRadius(): number {
  return worldConfig.radius;
}

export function islandCenter(): { x: number; z: number } {
  return worldConfig.center;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/heightfield.test.ts`

Expected: PASS。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/heightfield.ts src/world/heightfield.test.ts
git commit -m "feat(world): 实现岛屿高度场与径向掩码"
```

---

### Task 4: 顶点色分层

**Files:**
- Create: `src/world/terrainColor.ts`
- Test: `src/world/terrainColor.test.ts`

**Interfaces:**
- Consumes: `terrainConfig`（Task 1）
- Produces: `colorForHeight(hNorm: number, target?: Color): Color` —— 输入归一化高度 `[0, 1]`，写入并返回 `target`

- [ ] **Step 1: 写失败测试 `src/world/terrainColor.test.ts`**

```ts
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { colorForHeight } from './terrainColor';
import { terrainConfig } from '../config';

const sand = new Color(terrainConfig.colors.sand);
const grass = new Color(terrainConfig.colors.grass);
const rock = new Color(terrainConfig.colors.rock);
const snow = new Color(terrainConfig.colors.snow);

function expectColorClose(actual: Color, expected: Color): void {
  expect(actual.r).toBeCloseTo(expected.r, 4);
  expect(actual.g).toBeCloseTo(expected.g, 4);
  expect(actual.b).toBeCloseTo(expected.b, 4);
}

describe('colorForHeight', () => {
  it('低处为沙滩色', () => {
    expectColorClose(colorForHeight(0.05), sand);
  });

  it('中低处为草地色', () => {
    expectColorClose(colorForHeight(0.35), grass);
  });

  it('中高处为岩石色', () => {
    expectColorClose(colorForHeight(0.7), rock);
  });

  it('高处为雪色', () => {
    expectColorClose(colorForHeight(0.95), snow);
  });

  it('阈值附近产生过渡色', () => {
    const c = colorForHeight(0.18);
    expect(c.equals(sand)).toBe(false);
    expect(c.equals(grass)).toBe(false);
  });

  it('输入超出范围时被夹紧', () => {
    expectColorClose(colorForHeight(-1), sand);
    expectColorClose(colorForHeight(2), snow);
  });

  it('复用传入的 target 实例', () => {
    const target = new Color();
    const result = colorForHeight(0.7, target);
    expect(result).toBe(target);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/terrainColor.test.ts`

Expected: FAIL，无法解析 `./terrainColor`。

- [ ] **Step 3: 实现 `src/world/terrainColor.ts`**

```ts
import { Color } from 'three';
import { terrainConfig } from '../config';

const sand = new Color(terrainConfig.colors.sand);
const grass = new Color(terrainConfig.colors.grass);
const rock = new Color(terrainConfig.colors.rock);
const snow = new Color(terrainConfig.colors.snow);

export function colorForHeight(hNorm: number, target: Color = new Color()): Color {
  const h = Math.min(1, Math.max(0, hNorm));
  const [t1, t2, t3] = terrainConfig.thresholds;
  const b = terrainConfig.blend;

  if (h < t1 - b) {
    return target.copy(sand);
  }
  if (h < t1 + b) {
    return target.copy(sand).lerp(grass, (h - (t1 - b)) / (2 * b));
  }
  if (h < t2 - b) {
    return target.copy(grass);
  }
  if (h < t2 + b) {
    return target.copy(grass).lerp(rock, (h - (t2 - b)) / (2 * b));
  }
  if (h < t3 - b) {
    return target.copy(rock);
  }
  if (h < t3 + b) {
    return target.copy(rock).lerp(snow, (h - (t3 - b)) / (2 * b));
  }
  return target.copy(snow);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/terrainColor.test.ts`

Expected: PASS。若「阈值附近产生过渡色」失败，确认测试阈值落在过渡带内（`0.18` 恰为 `t1`，落在 `[t1-b, t1+b]`）。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/terrainColor.ts src/world/terrainColor.test.ts
git commit -m "feat(world): 按高度生成四层地貌顶点色"
```

---

### Task 5: 岛屿几何与裙边

**Files:**
- Create: `src/world/IslandChunk.ts`
- Test: `src/world/IslandChunk.test.ts`

**Interfaces:**
- Consumes: `sampleHeight`（Task 3）、`colorForHeight`（Task 4）、`worldConfig` / `terrainConfig`（Task 1）
- Produces:
  - `buildTerrainGeometry(): BufferGeometry` —— 顶点数 `(segments+1)^2`，含 `position`、`normal`、`color`，无 `uv`
  - `buildSkirtGeometry(): BufferGeometry` —— 含 `position`、`normal`、`color`，无 `uv`
  - `createIslandMesh(): Mesh` —— 合并地形与裙边后的 Mesh

- [ ] **Step 1: 写失败测试 `src/world/IslandChunk.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { buildSkirtGeometry, buildTerrainGeometry, createIslandMesh } from './IslandChunk';
import { sampleHeight } from './heightfield';
import { worldConfig } from '../config';

describe('buildTerrainGeometry', () => {
  it('顶点数与分段数匹配', () => {
    const geo = buildTerrainGeometry();
    const side = worldConfig.segments + 1;
    expect(geo.getAttribute('position').count).toBe(side * side);
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildTerrainGeometry();
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });

  it('抽样顶点的 Y 与高度场一致', () => {
    const geo = buildTerrainGeometry();
    const pos = geo.getAttribute('position');
    for (const i of [0, 1, 42, 1000, pos.count - 1]) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      expect(pos.getY(i)).toBeCloseTo(sampleHeight(x, z), 5);
    }
  });

  it('存在高于 0 的地形顶点', () => {
    const geo = buildTerrainGeometry();
    const pos = geo.getAttribute('position');
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxY).toBeGreaterThan(worldConfig.amplitude * 0.3);
  });
});

describe('buildSkirtGeometry', () => {
  it('裙边顶点数大于 0 且最低点明显低于地形', () => {
    const geo = buildSkirtGeometry();
    const pos = geo.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);

    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i));
    }
    expect(minY).toBeLessThan(-worldConfig.amplitude);
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildSkirtGeometry();
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });
});

describe('createIslandMesh', () => {
  it('合并后的顶点数等于地形与裙边之和', () => {
    const terrain = buildTerrainGeometry();
    const skirt = buildSkirtGeometry();
    const mesh = createIslandMesh();
    const expected = terrain.getAttribute('position').count + skirt.getAttribute('position').count;
    expect(mesh.geometry.getAttribute('position').count).toBe(expected);
  });

  it('使用顶点色与 flatShading 材质', () => {
    const mesh = createIslandMesh();
    const material = mesh.material as { vertexColors?: boolean; flatShading?: boolean };
    expect(material.vertexColors).toBe(true);
    expect(material.flatShading).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/IslandChunk.test.ts`

Expected: FAIL，无法解析 `./IslandChunk`。

- [ ] **Step 3: 实现 `src/world/IslandChunk.ts`**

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
import { terrainConfig, worldConfig } from '../config';
import { sampleHeight } from './heightfield';
import { colorForHeight } from './terrainColor';

interface RingPoint {
  x: number;
  z: number;
  y: number;
}

const RING_SCALES = [0.85, 0.6, 0.25];
const RING_DROPS = [0.5, 1.0, 1.4];

export function buildTerrainGeometry(): BufferGeometry {
  const { radius, segments, amplitude } = worldConfig;
  const geometry = new PlaneGeometry(radius * 2, radius * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('uv');

  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const color = new Color();

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = sampleHeight(x, z);
    position.setY(i, y);

    colorForHeight(y / amplitude, color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  position.needsUpdate = true;
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoundaryRing(): RingPoint[] {
  const { radius, segments } = worldConfig;
  const step = (radius * 2) / segments;
  const min = -radius;
  const max = radius;
  const ring: RingPoint[] = [];

  for (let i = 0; i <= segments; i++) {
    const x = min + i * step;
    ring.push({ x, z: min, y: sampleHeight(x, min) });
  }
  for (let i = 1; i <= segments; i++) {
    const z = min + i * step;
    ring.push({ x: max, z, y: sampleHeight(max, z) });
  }
  for (let i = 1; i <= segments; i++) {
    const x = max - i * step;
    ring.push({ x, z: max, y: sampleHeight(x, max) });
  }
  for (let i = 1; i < segments; i++) {
    const z = max - i * step;
    ring.push({ x: min, z, y: sampleHeight(min, z) });
  }

  return ring;
}

export function buildSkirtGeometry(): BufferGeometry {
  const { segments, amplitude, center } = worldConfig;
  const boundary = buildBoundaryRing();

  const rings: RingPoint[][] = [boundary];
  for (let r = 0; r < RING_SCALES.length; r++) {
    const scale = RING_SCALES[r];
    const drop = RING_DROPS[r] * amplitude;
    rings.push(
      boundary.map((p) => ({
        x: center.x + (p.x - center.x) * scale,
        z: center.z + (p.z - center.z) * scale,
        y: p.y - drop,
      })),
    );
  }

  const topAverage = boundary.reduce((sum, p) => sum + p.y, 0) / boundary.length;
  const bottomY = topAverage - amplitude * 1.6;

  const positions: number[] = [];
  const colors: number[] = [];
  const rock = new Color(terrainConfig.colors.rock);
  const deep = new Color(terrainConfig.colors.skirtDeep);
  const color = new Color();

  const writeVertex = (p: RingPoint): number => {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    const t = Math.min(1, Math.max(0, (topAverage - p.y) / (amplitude * 1.6)));
    color.copy(rock).lerp(deep, t);
    colors.push(color.r, color.g, color.b);
    return index;
  };

  const ringIndices: number[][] = rings.map((ring) => ring.map(writeVertex));
  const bottomIndex = writeVertex({ x: center.x, z: center.z, y: bottomY });

  const indices: number[] = [];
  const connect = (upper: number[], lower: number[], closed: boolean): void => {
    const count = upper.length;
    const limit = closed ? count : count - 1;
    for (let i = 0; i < limit; i++) {
      const next = (i + 1) % count;
      indices.push(upper[i], lower[i], lower[next]);
      indices.push(upper[i], lower[next], upper[next]);
    }
  };

  for (let r = 0; r < ringIndices.length - 1; r++) {
    connect(ringIndices[r], ringIndices[r + 1], true);
  }

  const lastRing = ringIndices[ringIndices.length - 1];
  for (let i = 0; i < lastRing.length; i++) {
    const next = (i + 1) % lastRing.length;
    indices.push(lastRing[i], bottomIndex, lastRing[next]);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createIslandMesh(): Mesh {
  const terrain = buildTerrainGeometry();
  const skirt = buildSkirtGeometry();
  const merged = mergeGeometries([terrain, skirt]);
  if (!merged) {
    throw new Error('岛屿几何合并失败');
  }

  const material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
    metalness: 0,
  });

  return new Mesh(merged, material);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/IslandChunk.test.ts`

Expected: PASS。若合并测试失败，检查地形与裙边是否都只有 `position` / `normal` / `color` 三个属性且都有索引。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/IslandChunk.ts src/world/IslandChunk.test.ts
git commit -m "feat(world): 生成浮岛地形网格与倒锥裙边"
```

---

### Task 6: 渲染引擎与静态展示

**Files:**
- Create: `src/core/Engine.ts`
- Modify: `src/main.ts`（替换 Task 1 的临时场景）

**Interfaces:**
- Consumes: `cameraConfig` / `lightingConfig`（Task 1）、`createIslandMesh`（Task 5）
- Produces:
  - `class Engine { readonly renderer: WebGLRenderer; readonly scene: Scene; readonly camera: PerspectiveCamera; onUpdate(fn: (dt: number) => void): void; start(): void; dispose(): void }`
  - `main.ts` 渲染静态浮岛

- [ ] **Step 1: 实现 `src/core/Engine.ts`**

```ts
import {
  ACESFilmicToneMapping,
  Clock,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { cameraConfig, lightingConfig } from '../config';

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;

  private readonly clock = new Clock();
  private readonly updaters: Array<(dt: number) => void> = [];
  private readonly onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    this.scene.background = new Color(lightingConfig.background);

    this.camera = new PerspectiveCamera(
      cameraConfig.fov,
      window.innerWidth / window.innerHeight,
      cameraConfig.near,
      cameraConfig.far,
    );

    const sun = new DirectionalLight(lightingConfig.sunColor, lightingConfig.sunIntensity);
    const dir = lightingConfig.sunDirection;
    sun.position.set(dir.x, dir.y, dir.z).normalize().multiplyScalar(500);
    this.scene.add(sun);

    const hemi = new HemisphereLight(
      lightingConfig.hemiSky,
      lightingConfig.hemiGround,
      lightingConfig.hemiIntensity,
    );
    this.scene.add(hemi);

    window.addEventListener('resize', this.onResize);
  }

  onUpdate(fn: (dt: number) => void): void {
    this.updaters.push(fn);
  }

  start(): void {
    this.clock.start();
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(this.clock.getDelta(), 0.1);
      for (const fn of this.updaters) {
        fn(dt);
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
```

- [ ] **Step 2: 替换 `src/main.ts` 为静态展示**

```ts
import { Engine } from './core/Engine';
import { createIslandMesh } from './world/IslandChunk';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
const island = createIslandMesh();
engine.scene.add(island);

// Task 7 接入飞行控制、Task 8 接入开始界面后，这行会被移除
document.getElementById('start-screen')?.classList.add('hidden');

engine.camera.position.set(0, 110, 190);
engine.camera.lookAt(0, 10, 0);

engine.start();
```

- [ ] **Step 3: 类型检查与构建**

Run: `npx tsc --noEmit && npm run build`

Expected: 均通过。

- [ ] **Step 4: 浏览器验收**

Run: `npm run dev`

打开终端输出的地址，确认：淡蓝背景、一座有起伏的浮岛、四层颜色（沙滩/草地/岩石/雪）可辨、棱面明显、岛底有倒锥裙边。

- [ ] **Step 5: 提交**

```bash
git add src/core/Engine.ts src/main.ts
git commit -m "feat(render): 添加渲染引擎并静态展示浮岛"
```

---

### Task 7: 物理与飞行控制

**Files:**
- Create: `src/player/physics.ts`
- Test: `src/player/physics.test.ts`
- Create: `src/player/GliderController.ts`
- Modify: `src/main.ts`（接入控制器与主循环）

**Interfaces:**
- Consumes: `playerConfig` / `worldConfig`（Task 1）、`sampleHeight`（Task 3）、`Engine`（Task 6）、`Vector3`
- Produces:
  - `integrateVelocity(velocity: Vector3, accel: Vector3, damping: number, dt: number): void`
  - `resolveCollision(position: Vector3, velocity: Vector3, terrainHeight: number, clearance: number): boolean`
  - `class GliderController { readonly controls: PointerLockControls; get position(): Vector3; get isLocked(): boolean; lock(): void; update(dt: number): void; dispose(): void }`

- [ ] **Step 1: 写失败测试 `src/player/physics.test.ts`**

```ts
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { integrateVelocity, resolveCollision } from './physics';

describe('integrateVelocity', () => {
  it('加速度会改变速度', () => {
    const velocity = new Vector3(0, 0, 0);
    integrateVelocity(velocity, new Vector3(10, 0, 0), 0.98, 0.5);
    expect(velocity.x).toBeGreaterThan(0);
  });

  it('阻尼按帧率解耦：一大步约等于两小步', () => {
    const big = new Vector3(5, 0, 0);
    const small = new Vector3(5, 0, 0);
    integrateVelocity(big, new Vector3(0, 0, 0), 0.98, 1 / 60);
    integrateVelocity(small, new Vector3(0, 0, 0), 0.98, 1 / 120);
    integrateVelocity(small, new Vector3(0, 0, 0), 0.98, 1 / 120);
    expect(big.x).toBeCloseTo(small.x, 10);
  });

  it('无加速度时速度按阻尼衰减', () => {
    const velocity = new Vector3(0, 0, 10);
    integrateVelocity(velocity, new Vector3(0, 0, 0), 0.5, 1 / 60);
    expect(velocity.z).toBeCloseTo(5, 10);
  });
});

describe('resolveCollision', () => {
  it('低于地表时抬升并清零向下速度', () => {
    const position = new Vector3(0, 1, 0);
    const velocity = new Vector3(0, -20, 0);
    const hit = resolveCollision(position, velocity, 10, 2);
    expect(hit).toBe(true);
    expect(position.y).toBe(12);
    expect(velocity.y).toBe(0);
  });

  it('高于地表时不改动', () => {
    const position = new Vector3(0, 30, 0);
    const velocity = new Vector3(0, -5, 0);
    const hit = resolveCollision(position, velocity, 10, 2);
    expect(hit).toBe(false);
    expect(position.y).toBe(30);
    expect(velocity.y).toBe(-5);
  });

  it('贴地时的向上速度保留', () => {
    const position = new Vector3(0, 11, 0);
    const velocity = new Vector3(0, 8, 0);
    resolveCollision(position, velocity, 10, 2);
    expect(position.y).toBe(12);
    expect(velocity.y).toBe(8);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/player/physics.test.ts`

Expected: FAIL，无法解析 `./physics`。

- [ ] **Step 3: 实现 `src/player/physics.ts`**

```ts
import type { Vector3 } from 'three';

export function integrateVelocity(
  velocity: Vector3,
  accel: Vector3,
  damping: number,
  dt: number,
): void {
  velocity.addScaledVector(accel, dt);
  velocity.multiplyScalar(Math.pow(damping, dt * 60));
}

export function resolveCollision(
  position: Vector3,
  velocity: Vector3,
  terrainHeight: number,
  clearance: number,
): boolean {
  const minY = terrainHeight + clearance;
  if (position.y >= minY) {
    return false;
  }

  position.y = minY;
  if (velocity.y < 0) {
    velocity.y = 0;
  }
  return true;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/player/physics.test.ts`

Expected: PASS。

- [ ] **Step 5: 实现 `src/player/GliderController.ts`**

```ts
import { Vector3, type Camera } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { playerConfig, worldConfig } from '../config';
import { sampleHeight } from '../world/heightfield';
import { integrateVelocity, resolveCollision } from './physics';

export class GliderController {
  readonly controls: PointerLockControls;

  private readonly camera: Camera;
  private readonly keys = new Set<string>();
  private readonly velocity = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly move = new Vector3();
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  constructor(camera: Camera, domElement: HTMLElement) {
    this.camera = camera;
    this.controls = new PointerLockControls(camera, domElement);

    this.controls.object.position.set(
      worldConfig.center.x,
      worldConfig.amplitude + playerConfig.startOffsetY,
      worldConfig.center.z + 80,
    );
    camera.lookAt(worldConfig.center.x, 0, worldConfig.center.z);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  get position(): Vector3 {
    return this.controls.object.position;
  }

  get isLocked(): boolean {
    return this.controls.isLocked;
  }

  lock(): void {
    this.controls.lock();
  }

  update(dt: number): void {
    if (!this.controls.isLocked) {
      return;
    }

    this.camera.getWorldDirection(this.forward);
    this.right.crossVectors(this.forward, this.camera.up);
    if (this.right.lengthSq() < 1e-6) {
      this.right.set(1, 0, 0);
    }
    this.right.setY(0).normalize();

    this.move.set(0, 0, 0);
    if (this.keys.has('KeyW')) this.move.add(this.forward);
    if (this.keys.has('KeyS')) this.move.sub(this.forward);
    if (this.keys.has('KeyD')) this.move.add(this.right);
    if (this.keys.has('KeyA')) this.move.sub(this.right);

    if (this.move.lengthSq() > 0) {
      this.move.normalize().multiplyScalar(playerConfig.pushAccel);
    }
    if (this.keys.has('Space')) this.move.y += playerConfig.verticalAccel;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      this.move.y -= playerConfig.verticalAccel;
    }

    integrateVelocity(this.velocity, this.move, playerConfig.damping, dt);
    this.position.addScaledVector(this.velocity, dt);

    const ground = sampleHeight(this.position.x, this.position.z);
    resolveCollision(this.position, this.velocity, ground, playerConfig.clearance);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.controls.disconnect();
  }
}
```

- [ ] **Step 6: 修改 `src/main.ts` 接入控制器**

```ts
import { Engine } from './core/Engine';
import { GliderController } from './player/GliderController';
import { createIslandMesh } from './world/IslandChunk';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
engine.scene.add(createIslandMesh());

const controller = new GliderController(engine.camera, engine.renderer.domElement);
engine.onUpdate((dt) => controller.update(dt));

engine.start();

// Task 8 会替换为 setupStartScreen
const startScreen = document.getElementById('start-screen');
startScreen?.addEventListener('click', () => controller.lock());
controller.controls.addEventListener('lock', () => startScreen?.classList.add('hidden'));
```

说明：这一版点击遮罩即可锁定鼠标并隐藏遮罩；Esc 解锁后遮罩的恢复逻辑在 Task 8 完成。

- [ ] **Step 7: 类型检查与构建**

Run: `npx tsc --noEmit && npm run build`

Expected: 均通过。

- [ ] **Step 8: 浏览器验收**

Run: `npm run dev`

打开页面点击后确认：鼠标视角可用；WASD 有惯性；低头按 W 会俯冲加速；空格上升、Shift 下降；俯冲撞向岛面被挡住；Esc 解锁后鼠标恢复。

- [ ] **Step 9: 提交**

```bash
git add src/player/physics.ts src/player/physics.test.ts src/player/GliderController.ts src/main.ts
git commit -m "feat(player): 实现惯性飞行与地形碰撞"
```

---

### Task 8: 开始界面与最终集成

**Files:**
- Create: `src/ui/startScreen.ts`
- Modify: `src/main.ts`
- Modify: `index.html`（如有需要，样式已在 Task 1 写好）

**Interfaces:**
- Consumes: `GliderController`（Task 7）
- Produces: `setupStartScreen(controller: GliderController): void` —— 点击显示中的遮罩调用 `controller.lock()`，锁定后隐藏遮罩，Esc 解锁后重新显示

- [ ] **Step 1: 实现 `src/ui/startScreen.ts`**

```ts
import type { GliderController } from '../player/GliderController';

export function setupStartScreen(controller: GliderController): void {
  const screen = document.getElementById('start-screen');
  if (!screen) {
    throw new Error('缺少 #start-screen 遮罩');
  }

  screen.addEventListener('click', () => controller.lock());
  controller.controls.addEventListener('lock', () => screen.classList.add('hidden'));
  controller.controls.addEventListener('unlock', () => screen.classList.remove('hidden'));
}
```

- [ ] **Step 2: 修改 `src/main.ts` 使用 `setupStartScreen`**

```ts
import { Engine } from './core/Engine';
import { GliderController } from './player/GliderController';
import { setupStartScreen } from './ui/startScreen';
import { createIslandMesh } from './world/IslandChunk';

const app = document.getElementById('app');
if (!app) {
  throw new Error('缺少 #app 容器');
}

const engine = new Engine(app);
engine.scene.add(createIslandMesh());

const controller = new GliderController(engine.camera, engine.renderer.domElement);
engine.onUpdate((dt) => controller.update(dt));

setupStartScreen(controller);
engine.start();
```

- [ ] **Step 3: 类型检查、测试与构建**

Run: `npx tsc --noEmit && npx vitest run && npm run build`

Expected: 全部通过。

- [ ] **Step 4: 浏览器验收**

Run: `npm run dev`

确认：首屏是「浮空群岛 / 点击开始飞行」遮罩；点击后遮罩消失、鼠标锁定；Esc 后遮罩重新出现；再次点击可继续飞行。全流程无控制台报错。

- [ ] **Step 5: 提交**

```bash
git add src/ui/startScreen.ts src/main.ts
git commit -m "feat(ui): 添加开始界面与鼠标锁定流程"
```

---

### Task 9: GitHub Pages 部署

**Files:**
- Create: `.github/workflows/deploy.yml`
- 使用已有：`vite.config.ts` 的 `base`、`package-lock.json`

**Interfaces:**
- Consumes: 全部前序任务
- Produces: `https://renhao-wan.github.io/sky-islands/` 可访问

- [ ] **Step 1: 创建 `.github/workflows/deploy.yml`**

```yaml
name: Deploy

on:
  push:
    branches: [main]

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/deploy-pages@v4
```

- [ ] **Step 2: 提交 workflow**

```bash
git add .github/workflows/deploy.yml
git commit -m "chore(ci): 添加 GitHub Pages 部署流水线"
```

- [ ] **Step 3: 创建远程仓库并推送**

Run:

```bash
gh repo create renhao-wan/sky-islands --public --source=. --remote=origin --push
```

Expected: 输出仓库 URL，`origin` 指向 `https://github.com/renhao-wan/sky-islands.git`，`main` 已推送。

若仓库已存在，改用：

```bash
git remote add origin https://github.com/renhao-wan/sky-islands.git
git push -u origin main
```

- [ ] **Step 4: 配置 Pages 构建来源为 GitHub Actions**

Run:

```bash
gh api -X POST repos/renhao-wan/sky-islands/pages -f build_type=workflow
```

Expected: 返回 201 或 409（已配置）。若返回 409，说明已存在，执行：

```bash
gh api -X PUT repos/renhao-wan/sky-islands/pages -f build_type=workflow
```

- [ ] **Step 5: 等待并验证部署**

Run:

```bash
gh run list --repo renhao-wan/sky-islands --limit 1
```

取上一条输出中的 run id，若状态不是 `completed success`，用以下命令查看失败日志：

```bash
gh run view <run-id> --repo renhao-wan/sky-islands --log-failed
```

Expected: Deploy workflow 成功后，打开 `https://renhao-wan.github.io/sky-islands/` 确认无白屏、无 404，浮岛正常显示并可飞行。

若白屏：打开浏览器控制台检查资源 404，确认 `base` 为 `/sky-islands/`、`vite.config.ts` 已提交、`dist` 中的 `index.html` 引用以 `/sky-islands/assets/` 开头。

- [ ] **Step 6: 与用户确认线上地址**

把 `https://renhao-wan.github.io/sky-islands/` 报告给用户，确认可访问。

---

## Self-Review

**Spec coverage:**

| spec 章节 | 覆盖任务 |
|---|---|
| 工程脚手架、依赖版本 | Task 1 |
| Perlin / fBm | Task 2 |
| 高度场与径向掩码 | Task 3 |
| 四层顶点色 | Task 4 |
| 地形网格、裙边、合并 | Task 5 |
| 渲染引擎、光照、背景 | Task 6 |
| 惯性飞行、碰撞 | Task 7 |
| 开始界面 | Task 8 |
| Pages 部署 | Task 9 |
| 验收标准 1–6 | Task 6 / 7 / 8 / 9 的浏览器与构建步骤 |

**Placeholder scan:** 无 TBD / TODO / 「类似上文」；每个代码步骤都含完整代码或完整命令。

**Type consistency:** `sampleHeight`、`colorForHeight`、`integrateVelocity`、`resolveCollision`、`GliderController` 的签名在各任务的 Interfaces 与实现中一致；`worldConfig.segments`、`terrainConfig.thresholds` 等字段名与 Task 1 定义一致。
