# Sky Islands W4 天空、云海、雾与树石 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为多岛世界加入固定黄昏天空与太阳、跟随相机的自研云海、指数雾，以及近岛的低多边形树石实例。

**Architecture:** `render/sky.ts`、`render/seaOfClouds.ts`、`render/fog.ts` 各自封装一个视觉模块，由 `Engine` 组装与逐帧更新；`world/scatter.ts` 负责确定性的树石摆放与实例化，由 `World` 按距离 1100 创建/销毁。所有参数集中在 `renderConfig`。

**Tech Stack:** Node.js 20.19.4、Vite 8.4.1、TypeScript 7.0.2、three 0.187.0、@types/three 0.187.0、Vitest 4.1.12。

**Spec:** `docs/superpowers/specs/2026-12-03-sky-islands-w4-design.md`

## Global Constraints

- 依赖版本不变；不引入新依赖。
- TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含 AI 元信息。
- 每个任务结束必须通过 `npx vitest run` 与 `npx tsc --noEmit`；涉及渲染的任务还要通过 `npm run build`。
- 不触碰 `docs/` 与 `.superpowers/`。
- 固定太阳方向 `(-0.55, 0.55, 0.35)` 归一化；云海高度 `y = -120`；树石只在距离 ≤1100 的岛生成。
- 现有 66 个测试必须保持通过。

## 文件结构

| 文件 | 职责 | 动作 |
|---|---|---|
| `src/config.ts` | 新增 `renderConfig`，移除 `lightingConfig` | 修改 |
| `src/render/sky.ts` | `Sky` 与太阳方向 | 新建 |
| `src/render/fog.ts` | `FogExp2` | 新建 |
| `src/render/seaOfClouds.ts` | 云海 shader 与跟随 | 新建 |
| `src/world/scatter.ts` | 树石摆放与实例化 | 新建 |
| `src/core/Engine.ts` | 组装天空/雾/云海，暴露太阳方向 | 修改 |
| `src/world/IslandChunk.ts` | `IslandInstance` 增加 `scatter` 字段 | 修改 |
| `src/world/World.ts` | 按距离管理树石 | 修改 |

测试：`src/render/sky.test.ts`、`src/render/fog.test.ts`、`src/render/seaOfClouds.test.ts`、`src/world/scatter.test.ts`。

---

### Task 1: 渲染配置、天空与雾

**Files:**
- Modify: `src/config.ts`
- Create: `src/render/sky.ts`
- Create: `src/render/fog.ts`
- Test: `src/render/sky.test.ts`、`src/render/fog.test.ts`
- Modify: `src/core/Engine.ts`

**Interfaces:**
- Consumes: three、`Sky`（`three/addons/objects/Sky.js`）
- Produces:
  - `renderConfig`（见下）
  - `createSky(): { mesh: Sky; sunDirection: Vector3 }`
  - `createFog(): FogExp2`
  - `Engine.sunDirection: Vector3`

- [ ] **Step 1: 在 `src/config.ts` 中替换 `lightingConfig` 为 `renderConfig`**

删除现有 `lightingConfig`，追加：

```ts
export const renderConfig = {
  sunDirection: { x: -0.55, y: 0.55, z: 0.35 },
  sky: {
    turbidity: 6,
    rayleigh: 2,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.8,
    scale: 450000,
  },
  sunLight: { color: '#fff2e0' as ColorRepresentation, intensity: 2.0 },
  hemi: {
    sky: '#bfd8ff' as ColorRepresentation,
    ground: '#c8b8a0' as ColorRepresentation,
    intensity: 0.8,
  },
  fog: { color: '#cfe3f2' as ColorRepresentation, density: 0.00035 },
  clouds: {
    size: 4000,
    segments: 32,
    height: -120,
    color: '#f3ead9' as ColorRepresentation,
    shadowColor: '#9fb3c8' as ColorRepresentation,
    fogColor: '#cfe3f2' as ColorRepresentation,
    edgeStart: 1500,
    edgeEnd: 2000,
  },
  scatter: {
    maxDistance: 1100,
    treeRatio: 0.7,
    minScale: 0.6,
    maxScale: 1.4,
  },
};
```

确认全仓库不再引用 `lightingConfig`：

Run: `grep -rn "lightingConfig" src`

Expected: 仅 `Engine.ts` 的旧引用（下一步会改）。

- [ ] **Step 2: 写失败测试 `src/render/sky.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createSky, disposeSky } from './sky';
import { renderConfig } from '../config';

describe('createSky', () => {
  it('返回 Sky mesh 与归一化太阳方向', () => {
    const { mesh, sunDirection } = createSky();
    expect(mesh).toBeDefined();
    expect(sunDirection.length()).toBeCloseTo(1, 6);
    disposeSky(mesh);
  });

  it('应用配置中的天空参数与太阳位置', () => {
    const { mesh, sunDirection } = createSky();
    const uniforms = mesh.material.uniforms as unknown as {
      turbidity: { value: number };
      rayleigh: { value: number };
      mieCoefficient: { value: number };
      mieDirectionalG: { value: number };
      sunPosition: { value: { x: number; y: number; z: number } };
    };
    expect(uniforms.turbidity.value).toBe(renderConfig.sky.turbidity);
    expect(uniforms.rayleigh.value).toBe(renderConfig.sky.rayleigh);
    expect(uniforms.mieCoefficient.value).toBe(renderConfig.sky.mieCoefficient);
    expect(uniforms.mieDirectionalG.value).toBe(renderConfig.sky.mieDirectionalG);
    expect(uniforms.sunPosition.value.x).toBeCloseTo(sunDirection.x, 6);
    expect(uniforms.sunPosition.value.y).toBeCloseTo(sunDirection.y, 6);
    expect(uniforms.sunPosition.value.z).toBeCloseTo(sunDirection.z, 6);
    disposeSky(mesh);
  });
});
```

说明：`disposeSky` 只是 `mesh.geometry.dispose(); (mesh.material as Material).dispose();`，避免测试残留。

- [ ] **Step 3: 写失败测试 `src/render/fog.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createFog } from './fog';
import { renderConfig } from '../config';

describe('createFog', () => {
  it('使用配置的颜色与密度', () => {
    const fog = createFog();
    expect(fog.density).toBe(renderConfig.fog.density);
    expect(fog.color.getHexString()).toBe('cfe3f2');
  });
});
```

- [ ] **Step 4: 运行测试确认失败**

Run: `npx vitest run src/render/sky.test.ts src/render/fog.test.ts`

Expected: FAIL，模块缺失。

- [ ] **Step 5: 实现 `src/render/sky.ts`**

```ts
import { Vector3, type Material, type Mesh } from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { renderConfig } from '../config';

export interface SkyRig {
  mesh: Sky;
  sunDirection: Vector3;
}

export function createSky(): SkyRig {
  const sky = new Sky();
  const d = renderConfig.sunDirection;
  const sunDirection = new Vector3(d.x, d.y, d.z).normalize();

  sky.scale.setScalar(renderConfig.sky.scale);

  const uniforms = sky.material.uniforms as unknown as {
    turbidity: { value: number };
    rayleigh: { value: number };
    mieCoefficient: { value: number };
    mieDirectionalG: { value: number };
    sunPosition: { value: Vector3 };
  };
  uniforms.turbidity.value = renderConfig.sky.turbidity;
  uniforms.rayleigh.value = renderConfig.sky.rayleigh;
  uniforms.mieCoefficient.value = renderConfig.sky.mieCoefficient;
  uniforms.mieDirectionalG.value = renderConfig.sky.mieDirectionalG;
  uniforms.sunPosition.value.copy(sunDirection);

  return { mesh: sky, sunDirection };
}

export function disposeSky(mesh: Mesh): void {
  mesh.geometry.dispose();
  (mesh.material as Material).dispose();
}
```

- [ ] **Step 6: 实现 `src/render/fog.ts`**

```ts
import { Color, FogExp2 } from 'three';
import { renderConfig } from '../config';

export function createFog(): FogExp2 {
  return new FogExp2(new Color(renderConfig.fog.color), renderConfig.fog.density);
}
```

- [ ] **Step 7: 修改 `src/core/Engine.ts`**

- 导入改为：

```ts
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Timer,
  Vector3,
  WebGLRenderer,
} from 'three';
import { cameraConfig, renderConfig } from '../config';
import { createFog } from '../render/fog';
import { createSky } from '../render/sky';
```

- 类字段增加：

```ts
  readonly sunDirection: Vector3;
```

- 构造函数中删除 `this.scene.background = new Color(lightingConfig.background);`，改为：

```ts
    const { mesh: sky, sunDirection } = createSky();
    this.scene.add(sky);
    this.sunDirection = sunDirection;
    this.scene.fog = createFog();
```

- 光照部分改为：

```ts
    const sun = new DirectionalLight(
      renderConfig.sunLight.color,
      renderConfig.sunLight.intensity,
    );
    sun.position.copy(this.sunDirection).multiplyScalar(500);
    this.scene.add(sun);

    const hemi = new HemisphereLight(
      renderConfig.hemi.sky,
      renderConfig.hemi.ground,
      renderConfig.hemi.intensity,
    );
    this.scene.add(hemi);
```

- 删除不再使用的 `Color` 导入（若未用于其他地方）。

- [ ] **Step 8: 运行测试、类型检查与构建**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。

- [ ] **Step 9: 浏览器验收**

启动 `npm run dev`，确认天空出现渐变与太阳、远岛有雾、光照偏暖。由控制者在主会话截图确认。

- [ ] **Step 10: 提交**

```bash
git add src/config.ts src/render/sky.ts src/render/sky.test.ts src/render/fog.ts src/render/fog.test.ts src/core/Engine.ts
git commit -m "feat(render): 添加黄昏天空、太阳与雾"
```

---

### Task 2: 云海 Shader

**Files:**
- Create: `src/render/seaOfClouds.ts`
- Test: `src/render/seaOfClouds.test.ts`
- Modify: `src/core/Engine.ts`

**Interfaces:**
- Consumes: `renderConfig.clouds`、`Engine.timer`、`Engine.camera`
- Produces:
  - `cloudEdgeFade(distance: number, start: number, end: number): number`
  - `createSeaOfClouds(): { mesh: Mesh; update(time: number, cameraX: number, cameraZ: number): void; dispose(): void }`

- [ ] **Step 1: 写失败测试 `src/render/seaOfClouds.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { cloudEdgeFade, createSeaOfClouds } from './seaOfClouds';
import { renderConfig } from '../config';

describe('cloudEdgeFade', () => {
  it('起点内为 1，终点外为 0，中间线性', () => {
    expect(cloudEdgeFade(1000, 1500, 2000)).toBe(1);
    expect(cloudEdgeFade(1500, 1500, 2000)).toBe(1);
    expect(cloudEdgeFade(1750, 1500, 2000)).toBeCloseTo(0.5, 6);
    expect(cloudEdgeFade(2000, 1500, 2000)).toBe(0);
    expect(cloudEdgeFade(2500, 1500, 2000)).toBe(0);
  });
});

describe('createSeaOfClouds', () => {
  it('创建带透明材质的平面，并跟随相机位置', () => {
    const sea = createSeaOfClouds();
    const material = sea.mesh.material as { transparent?: boolean; depthWrite?: boolean };
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);

    sea.update(3, 120, -40);
    expect(sea.mesh.position.x).toBe(120);
    expect(sea.mesh.position.z).toBe(-40);
    expect(sea.mesh.position.y).toBe(renderConfig.clouds.height);

    sea.dispose();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/seaOfClouds.test.ts`

Expected: FAIL，模块缺失。

- [ ] **Step 3: 实现 `src/render/seaOfClouds.ts`**

```ts
import {
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { renderConfig } from '../config';

export function cloudEdgeFade(distance: number, start: number, end: number): number {
  if (distance <= start) return 1;
  if (distance >= end) return 0;
  return 1 - (distance - start) / (end - start);
}

const vertexShader = `
  uniform float uTime;
  varying vec2 vWorldXZ;

  void main() {
    vec3 p = position;
    p.y += sin(p.x * 0.004 + uTime * 0.15) * 2.0
         + sin(p.z * 0.005 - uTime * 0.11) * 1.5;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform vec3 uSunDirection;
  uniform vec3 uCloudColor;
  uniform vec3 uShadowColor;
  uniform vec3 uFogColor;
  uniform float uOpacity;
  uniform vec2 uCameraXZ;
  uniform float uEdgeStart;
  uniform float uEdgeEnd;
  varying vec2 vWorldXZ;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p *= 2.0;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vWorldXZ;
    vec2 drift1 = vec2(uTime * 0.008, uTime * 0.004);
    vec2 drift2 = vec2(-uTime * 0.012, uTime * 0.006);

    float n1 = fbm(uv * 0.0012 + drift1);
    float n2 = fbm(uv * 0.0021 + drift2);
    float density = n1 * 0.65 + n2 * 0.45;
    float cloud = smoothstep(0.35, 0.75, density);

    float dx = fbm((uv + vec2(8.0, 0.0)) * 0.0012 + drift1)
             - fbm((uv - vec2(8.0, 0.0)) * 0.0012 + drift1);
    vec2 sunFlat = normalize(uSunDirection.xz + vec2(1e-5));
    float light = clamp(0.5 + dx * 4.0 * dot(sunFlat, vec2(1.0, 0.0)), 0.0, 1.0);
    vec3 color = mix(uShadowColor, uCloudColor, light);

    float dist = distance(uv, uCameraXZ);
    float edge = 1.0 - smoothstep(uEdgeStart, uEdgeEnd, dist);
    color = mix(color, uFogColor, smoothstep(1200.0, 2000.0, dist));

    float alpha = cloud * uOpacity * edge;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color, alpha);
  }
`;

export function createSeaOfClouds(): {
  mesh: Mesh;
  update(time: number, cameraX: number, cameraZ: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.clouds;
  const geometry = new PlaneGeometry(cfg.size, cfg.size, cfg.segments, cfg.segments);
  geometry.rotateX(-Math.PI / 2);

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uSunDirection: {
        value: new Vector3(
          renderConfig.sunDirection.x,
          renderConfig.sunDirection.y,
          renderConfig.sunDirection.z,
        ).normalize(),
      },
      uCloudColor: { value: new Color(cfg.color) },
      uShadowColor: { value: new Color(cfg.shadowColor) },
      uFogColor: { value: new Color(cfg.fogColor) },
      uOpacity: { value: 1 },
      uCameraXZ: { value: new Vector2() },
      uEdgeStart: { value: cfg.edgeStart },
      uEdgeEnd: { value: cfg.edgeEnd },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  const mesh = new Mesh(geometry, material);
  mesh.position.y = cfg.height;
  mesh.renderOrder = -1;

  return {
    mesh,
    update(time: number, cameraX: number, cameraZ: number): void {
      material.uniforms.uTime.value = time;
      material.uniforms.uCameraXZ.value.set(cameraX, cameraZ);
      mesh.position.x = cameraX;
      mesh.position.z = cameraZ;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/render/seaOfClouds.test.ts`

Expected: PASS。

- [ ] **Step 5: 在 `src/core/Engine.ts` 集成云海**

- 导入 `createSeaOfClouds`，类字段：

```ts
  private readonly clouds = createSeaOfClouds();
```

- 构造函数中 `this.scene.add(this.clouds.mesh);`。
- 在 `start()` 的动画循环里，计时器更新后：

```ts
      this.clouds.update(this.timer.getElapsed(), this.camera.position.x, this.camera.position.z);
```

- 在 `dispose()` 中调用 `this.clouds.dispose();`。

- [ ] **Step 6: 运行测试、类型检查与构建**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。

- [ ] **Step 7: 浏览器验收**

启动 `npm run dev`，向下看确认云海翻涌、边缘淡出、飞远无边界。由控制者截图确认。

- [ ] **Step 8: 提交**

```bash
git add src/render/seaOfClouds.ts src/render/seaOfClouds.test.ts src/core/Engine.ts
git commit -m "feat(render): 添加自研 fbm 云海 shader"
```

---

### Task 3: 树石摆放与几何

**Files:**
- Create: `src/world/scatter.ts`
- Test: `src/world/scatter.test.ts`

**Interfaces:**
- Consumes: `IslandSpec`、`createHeightSampler`、`mulberry32`、`renderConfig.scatter`
- Produces:
  - `interface ScatterItem { x: number; y: number; z: number; scale: number; rotation: number; kind: 'tree' | 'rock' }`
  - `scatterPositions(spec: IslandSpec, count?: number): ScatterItem[]`
  - `createTreeGeometry(): BufferGeometry`
  - `createRockGeometry(): BufferGeometry`
  - `interface ScatterInstances { group: Group; dispose(): void }`
  - `createScatterForIsland(spec: IslandSpec): ScatterInstances`

- [ ] **Step 1: 写失败测试 `src/world/scatter.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { islandSpecForCell } from './cellHash';
import {
  createRockGeometry,
  createScatterForIsland,
  createTreeGeometry,
  scatterPositions,
} from './scatter';
import { createHeightSampler } from './heightfield';

const spec = islandSpecForCell(0, 0);
if (!spec) {
  throw new Error('测试需要出生岛存在');
}

describe('scatterPositions', () => {
  it('数量由半径推导且落在 10–60', () => {
    const items = scatterPositions(spec);
    expect(items.length).toBeGreaterThanOrEqual(10);
    expect(items.length).toBeLessThanOrEqual(60);
  });

  it('结果确定', () => {
    expect(scatterPositions(spec)).toEqual(scatterPositions(spec));
  });

  it('位置在岛内、高度不超雪线', () => {
    const sampler = createHeightSampler(spec);
    for (const item of scatterPositions(spec)) {
      expect(Math.hypot(item.x, item.z)).toBeLessThanOrEqual(spec.radius);
      const worldY = sampler(spec.centerX + item.x, spec.centerZ + item.z);
      expect(item.y).toBeCloseTo(worldY, 5);
      expect(item.y / spec.amplitude).toBeLessThanOrEqual(0.75);
    }
  });

  it('同时包含树与石', () => {
    const kinds = new Set(scatterPositions(spec).map((item) => item.kind));
    expect(kinds.has('tree')).toBe(true);
    expect(kinds.has('rock')).toBe(true);
  });
});

describe('几何工厂', () => {
  it('树与石几何带位置与法线', () => {
    for (const geo of [createTreeGeometry(), createRockGeometry()]) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(0);
      expect(geo.getAttribute('normal')).toBeDefined();
      geo.dispose();
    }
  });
});

describe('createScatterForIsland', () => {
  it('创建实例组并可销毁', () => {
    const scatter = createScatterForIsland(spec);
    expect(scatter.group.children.length).toBeGreaterThan(0);
    scatter.dispose();
    expect(scatter.group.parent).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/world/scatter.test.ts`

Expected: FAIL，模块缺失。

- [ ] **Step 3: 实现 `src/world/scatter.ts`**

```ts
import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { renderConfig } from '../config';
import type { IslandSpec } from './cellHash';
import { createHeightSampler } from './heightfield';
import { mulberry32 } from './noise';

export interface ScatterItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  kind: 'tree' | 'rock';
}

export interface ScatterInstances {
  group: Group;
  dispose(): void;
}

export function scatterPositions(spec: IslandSpec, count?: number): ScatterItem[] {
  const target =
    count ?? Math.min(60, Math.max(10, Math.floor(spec.radius / 2)));
  const rand = mulberry32(spec.seed ^ 0x5bd1e995);
  const sampler = createHeightSampler(spec);
  const items: ScatterItem[] = [];
  let attempts = 0;

  while (items.length < target && attempts < target * 20) {
    attempts++;
    const r = spec.radius * Math.sqrt(rand()) * 0.9;
    const angle = rand() * Math.PI * 2;
    const dx = Math.cos(angle) * r;
    const dz = Math.sin(angle) * r;
    const x = spec.centerX + dx;
    const z = spec.centerZ + dz;
    const y = sampler(x, z);

    if (y / spec.amplitude > 0.75) continue;

    const hx1 = sampler(x + 2, z);
    const hx2 = sampler(x - 2, z);
    const hz1 = sampler(x, z + 2);
    const hz2 = sampler(x, z - 2);
    const slope =
      Math.max(hx1, hx2, hz1, hz2) - Math.min(hx1, hx2, hz1, hz2);
    if (slope > 3) continue;

    items.push({
      x: dx,
      y,
      z: dz,
      scale:
        renderConfig.scatter.minScale +
        rand() * (renderConfig.scatter.maxScale - renderConfig.scatter.minScale),
      rotation: rand() * Math.PI * 2,
      kind: rand() < renderConfig.scatter.treeRatio ? 'tree' : 'rock',
    });
  }

  return items;
}

let treeGeometry: BufferGeometry | null = null;
let rockGeometry: BufferGeometry | null = null;
let treeMaterial: MeshStandardMaterial | null = null;
let rockMaterial: MeshStandardMaterial | null = null;

export function createTreeGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.3, 0.45, 2.4, 5);
  trunk.translate(0, 1.2, 0);
  const crown = new ConeGeometry(1.8, 4.5, 6);
  crown.translate(0, 3.6, 0);
  const merged = mergeGeometries([trunk, crown]);
  trunk.dispose();
  crown.dispose();
  if (!merged) {
    throw new Error('树几何合并失败');
  }
  return merged;
}

export function createRockGeometry(): BufferGeometry {
  const geometry = new IcosahedronGeometry(1.2, 0);
  const position = geometry.getAttribute('position');
  const rand = mulberry32(0x51a7);
  for (let i = 0; i < position.count; i++) {
    const s = 0.8 + rand() * 0.4;
    position.setXYZ(i, position.getX(i) * s, position.getY(i) * s, position.getZ(i) * s);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function sharedTree(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!treeGeometry) {
    treeGeometry = createTreeGeometry();
    treeMaterial = new MeshStandardMaterial({
      color: '#4f7a3a',
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
  }
  return { geometry: treeGeometry, material: treeMaterial as MeshStandardMaterial };
}

function sharedRock(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!rockGeometry) {
    rockGeometry = createRockGeometry();
    rockMaterial = new MeshStandardMaterial({
      color: '#8a8175',
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
  }
  return { geometry: rockGeometry, material: rockMaterial as MeshStandardMaterial };
}

export function createScatterForIsland(spec: IslandSpec): ScatterInstances {
  const items = scatterPositions(spec);
  const trees = items.filter((item) => item.kind === 'tree');
  const rocks = items.filter((item) => item.kind === 'rock');

  const group = new Group();
  const dummy = new Object3D();
  const matrix = new Matrix4();
  const meshes: InstancedMesh[] = [];

  const build = (
    shared: { geometry: BufferGeometry; material: MeshStandardMaterial },
    list: ScatterItem[],
  ): void => {
    if (list.length === 0) return;
    const mesh = new InstancedMesh(shared.geometry, shared.material, list.length);
    list.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, matrix.copy(dummy.matrix));
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    meshes.push(mesh);
  };

  build(sharedTree(), trees);
  build(sharedRock(), rocks);

  return {
    group,
    dispose(): void {
      for (const mesh of meshes) {
        mesh.dispose();
      }
      group.removeFromParent();
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/world/scatter.test.ts`

Expected: PASS。

- [ ] **Step 5: 类型检查与提交**

```bash
npx tsc --noEmit
git add src/world/scatter.ts src/world/scatter.test.ts
git commit -m "feat(world): 添加确定性树石摆放与实例化"
```

---

### Task 4: World 集成树石

**Files:**
- Modify: `src/world/IslandChunk.ts`（`IslandInstance` 增加 `scatter` 字段）
- Modify: `src/world/World.ts`
- Test: `src/world/World.test.ts`（追加）

**Interfaces:**
- Consumes: `createScatterForIsland`、`ScatterInstances`（Task 3）
- Produces: `IslandInstance.scatter: ScatterInstances | null`；World 在调度时按距离 1100 创建/销毁

- [ ] **Step 1: 修改 `src/world/IslandChunk.ts`**

- 导入 `type { ScatterInstances } from './scatter';`
- `IslandInstance` 增加：

```ts
  scatter: ScatterInstances | null;
```

- `createIslandInstance` 返回对象增加 `scatter: null`。

- [ ] **Step 2: 在 `src/world/World.test.ts` 追加测试**

```ts
it('近距离岛屿挂载树石，远离后释放', () => {
  const scene = new Scene();
  const world = new World(scene);
  world.update(0.25, new Vector3(0, 100, 0));

  const root = scene.children[0];
  const mounted = root.children.filter((mesh) => mesh.children.length > 0);
  expect(mounted.length).toBeGreaterThan(0);

  world.dispose();
  expect(scene.children).toHaveLength(0);
});
```

说明：`World` 的 root 是第一个子节点，树石挂在岛 mesh 下；`mounted` 统计有子节点的岛 mesh。

- [ ] **Step 3: 修改 `src/world/World.ts`**

- 导入 `createScatterForIsland` 与 `type { ScatterInstances }`。
- 在 `update()` 的每帧循环中，计算距离后追加：

```ts
      const wantsScatter = distance <= renderConfig.scatter.maxDistance;
      if (wantsScatter && !instance.scatter) {
        instance.scatter = createScatterForIsland(instance.spec);
        instance.mesh.add(instance.scatter.group);
      } else if (!wantsScatter && instance.scatter) {
        instance.scatter.dispose();
        instance.scatter = null;
      }
```

- 导入 `renderConfig`。
- `dispose()` 中在 `disposeIsland(instance)` 前：

```ts
      instance.scatter?.dispose();
      instance.scatter = null;
```

- [ ] **Step 4: 运行测试、类型检查与构建**

Run: `npx vitest run && npx tsc --noEmit && npm run build`

Expected: 全部通过。

- [ ] **Step 5: 浏览器验收**

启动 `npm run dev`，确认近距离岛面有树石、远处岛没有；帧率可接受。由控制者截图确认。

- [ ] **Step 6: 提交**

```bash
git add src/world/IslandChunk.ts src/world/World.ts src/world/World.test.ts
git commit -m "feat(world): 按距离为岛屿挂载树石"
```

---

## Self-Review

**Spec coverage:**

| spec 章节 | 覆盖任务 |
|---|---|
| 固定太阳、Sky 参数、光照 | Task 1 |
| 雾 | Task 1 |
| 云海几何、shader、跟随、淡出 | Task 2 |
| 树石摆放、几何、实例化 | Task 3 |
| World 按 1100 距离管理树石 | Task 4 |
| 性能与验收 | Task 4 浏览器验收 |
| 测试与部署 | 各任务 + 最终推送 |

**Placeholder scan:** 无 TBD/TODO；代码步骤均给出完整实现或命令。

**Type consistency:** `renderConfig` 字段、`createSky`、`createFog`、`createSeaOfClouds`、`cloudEdgeFade`、`scatterPositions`、`createScatterForIsland`、`ScatterInstances`、`IslandInstance.scatter` 的签名在各任务间一致。
