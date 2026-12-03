# Sky Islands W5 昼夜循环、后处理与速度感 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 加入 4 分钟自动昼夜循环（太阳轨迹、光照/雾/云海/曝光联动、夜晚星空）、UnrealBloom 后处理，以及随速度变化的 FOV 与转弯 roll。

**Architecture:** `world/dayCycle.ts` 用纯函数把时间采样成一份光照状态；`render/lighting.ts` 把状态写入 Sky/太阳光/半球光/雾/云海/星空/后处理；`render/stars.ts` 与 `render/postprocessing.ts` 各自封装一个视觉模块；`player/speed.ts` 提供 FOV 与 roll 的纯函数，`GliderController` 负责应用。所有参数集中在 `renderConfig` 与 `playerConfig`。

**Tech Stack:** Node.js 20.19.4、Vite 8.4.1、TypeScript 7.0.2、three 0.187.0、@types/three 0.187.0、Vitest 4.1.12。

**Spec:** `docs/superpowers/specs/2026-12-03-sky-islands-w5-design.md`

## Global Constraints

- 依赖版本不变；不引入新依赖（`three/addons` 已在 three 包内）。
- TypeScript 开启 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含 AI 元信息。
- 每个任务结束必须通过 `npx vitest run` 与 `npx tsc --noEmit`；涉及渲染的任务还要通过 `npm run build`。
- 不触碰 `docs/` 与 `.superpowers/`（本计划文件除外）。
- 启动画面（t=0）的光照必须与 W4 当前值完全一致：太阳 `#fff2e0` / 2.0、半球光 `#bfd8ff`/`#c8b8a0`/0.8、雾 `#cfe3f2`、云海 `#f3ead9`/`#9fb3c8`。
- 昼夜周期 240 秒、太阳最高 65°、星空 1200 点/半径 2500、bloom radius 0.6 / threshold 0.85。
- 现有 81 个测试必须保持通过。

## 文件结构

| 文件 | 职责 | 动作 |
|---|---|---|
| `src/config.ts` | 新增 `renderConfig.dayCycle`、`stars`、`postprocessing`；`playerConfig.speedFov`、`roll` | 修改 |
| `src/world/dayCycle.ts` | 时间推进、太阳方向、关键帧插值 | 新建 |
| `src/world/dayCycle.test.ts` | 方向/状态/起点锚定测试 | 新建 |
| `src/render/lighting.ts` | 把 `DayLightingState` 写入各渲染目标 | 新建 |
| `src/render/lighting.test.ts` | 用假对象验证写入与阈值 | 新建 |
| `src/render/stars.ts` | 星空 Points 与闪烁 shader | 新建 |
| `src/render/stars.test.ts` | 点数/半径/可见性/dispose | 新建 |
| `src/render/postprocessing.ts` | EffectComposer + UnrealBloomPass | 新建 |
| `src/render/postprocessing.test.ts` | 强度阈值逻辑 | 新建 |
| `src/render/seaOfClouds.ts` | 新增 `setPalette`、`setSunDirection` | 修改 |
| `src/core/Engine.ts` | 接线昼夜、星空、后处理、resize、dispose | 修改 |
| `src/player/speed.ts` | FOV / roll / 阻尼 / 相机 roll 应用 | 新建 |
| `src/player/speed.test.ts` | 速度感纯函数测试 | 新建 |
| `src/player/GliderController.ts` | 应用 FOV 与 roll | 修改 |

---

### Task 1: 昼夜循环纯函数

**Files:**
- Create: `src/world/dayCycle.ts`
- Test: `src/world/dayCycle.test.ts`
- Modify: `src/config.ts`

**Interfaces:**
- Consumes: `renderConfig.sunDirection`（W4 的固定太阳方向）、three 的 `Color`/`Vector3`、`mulberry32` 不需要。
- Produces:
  - `renderConfig.dayCycle = { cycleSeconds: 240, maxElevationDeg: 65, startTime: 0 }`
  - `interface DayLightingState`（字段见下）
  - `createDayCycle(cycleSeconds: number, startTime?: number): DayCycle`，`DayCycle` 有 `readonly time` 与 `update(dt): void`
  - `sunDirectionAt(time: number, maxElevationDeg: number, out: Vector3): Vector3`
  - `createDayLightingState(): DayLightingState`
  - `sampleDayLighting(time: number, maxElevationDeg: number, out: DayLightingState): DayLightingState`

- [ ] **Step 1: 在 `src/config.ts` 增加昼夜配置**

```ts
export const renderConfig = {
  // ...现有字段保持不变
  dayCycle: {
    cycleSeconds: 240,
    maxElevationDeg: 65,
    startTime: 0,
  },
  // stars 与 postprocessing 在后续任务中追加
};
```

- [ ] **Step 2: 写失败测试 `src/world/dayCycle.test.ts`**

```ts
import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { renderConfig } from '../config';
import {
  createDayCycle,
  createDayLightingState,
  sampleDayLighting,
  sunDirectionAt,
} from './dayCycle';

const maxEl = renderConfig.dayCycle.maxElevationDeg;

function expectColorClose(actual: Color, expected: Color, digits = 5): void {
  expect(actual.r).toBeCloseTo(expected.r, digits);
  expect(actual.g).toBeCloseTo(expected.g, digits);
  expect(actual.b).toBeCloseTo(expected.b, digits);
}

describe('createDayCycle', () => {
  it('按 dt 推进并回绕到 [0,1)', () => {
    const cycle = createDayCycle(240, 0);
    cycle.update(120);
    expect(cycle.time).toBeCloseTo(0.5, 6);
    cycle.update(180);
    expect(cycle.time).toBeCloseTo(0.25, 6);
  });
});

describe('sunDirectionAt', () => {
  it('t=0 精确等于 W4 的归一化太阳方向', () => {
    const expected = new Vector3(
      renderConfig.sunDirection.x,
      renderConfig.sunDirection.y,
      renderConfig.sunDirection.z,
    ).normalize();
    const actual = sunDirectionAt(0, maxEl, new Vector3());
    expect(actual.x).toBeCloseTo(expected.x, 8);
    expect(actual.y).toBeCloseTo(expected.y, 8);
    expect(actual.z).toBeCloseTo(expected.z, 8);
    expect(actual.length()).toBeCloseTo(1, 8);
  });

  it('t=0.64 时太阳位于地平线以下', () => {
    const dir = sunDirectionAt(0.64, maxEl, new Vector3());
    expect(dir.y).toBeLessThan(0);
  });

  it('一天中太阳最高点接近 65°', () => {
    let maxY = -1;
    for (let i = 0; i < 1000; i++) {
      maxY = Math.max(maxY, sunDirectionAt(i / 1000, maxEl, new Vector3()).y);
    }
    expect(maxY).toBeCloseTo(Math.sin((maxEl * Math.PI) / 180), 2);
  });
});

describe('sampleDayLighting', () => {
  it('t=0 精确等于 W4 配置值', () => {
    const state = createDayLightingState();
    sampleDayLighting(0, maxEl, state);
    expectColorClose(state.sunColor, new Color(renderConfig.sunLight.color));
    expect(state.sunIntensity).toBeCloseTo(renderConfig.sunLight.intensity, 6);
    expect(state.hemiIntensity).toBeCloseTo(renderConfig.hemi.intensity, 6);
    expectColorClose(state.fogColor, new Color(renderConfig.fog.color));
    expectColorClose(state.cloudColor, new Color(renderConfig.clouds.color));
    expectColorClose(
      state.cloudShadowColor,
      new Color(renderConfig.clouds.shadowColor),
    );
    expect(state.starOpacity).toBe(0);
  });

  it('午夜星空不透明、曝光降低', () => {
    const state = createDayLightingState();
    sampleDayLighting(0.64, maxEl, state);
    expect(state.starOpacity).toBe(1);
    expect(state.exposure).toBeCloseTo(0.75, 6);
    expect(state.sunIntensity).toBeLessThan(0.2);
  });

  it('复用传入对象并返回同一引用', () => {
    const state = createDayLightingState();
    expect(sampleDayLighting(0.3, maxEl, state)).toBe(state);
  });

  it('白天比黄昏更亮', () => {
    const noon = sampleDayLighting(0.11, maxEl, createDayLightingState());
    const dusk = sampleDayLighting(0.37, maxEl, createDayLightingState());
    expect(noon.sunIntensity).toBeGreaterThan(dusk.sunIntensity);
  });

  it('所有输出为有限值，颜色分量在 [0,1]', () => {
    for (let i = 0; i < 20; i++) {
      const state = sampleDayLighting(i / 20, maxEl, createDayLightingState());
      for (const c of [
        state.sunColor,
        state.hemiSky,
        state.hemiGround,
        state.fogColor,
        state.cloudColor,
        state.cloudShadowColor,
      ]) {
        for (const v of [c.r, c.g, c.b]) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
      expect(Number.isFinite(state.starOpacity)).toBe(true);
      expect(Number.isFinite(state.bloomStrength)).toBe(true);
      expect(Number.isFinite(state.exposure)).toBe(true);
    }
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/world/dayCycle.test.ts`
Expected: FAIL，`Cannot find module './dayCycle'`。

- [ ] **Step 4: 实现 `src/world/dayCycle.ts`**

```ts
import { Color, Vector3 } from 'three';
import { renderConfig } from '../config';

export interface DayCycle {
  readonly time: number;
  update(dt: number): void;
}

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

interface Keyframe {
  elevationDeg: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  cloudColor: string;
  cloudShadowColor: string;
  starOpacity: number;
  bloomStrength: number;
  exposure: number;
}

// el=40 一行必须等于 W4 的 renderConfig 值，测试会锚定这一点。
const KEYFRAMES: Keyframe[] = [
  {
    elevationDeg: 65,
    sunColor: '#fff2e0',
    sunIntensity: 2.2,
    hemiSky: '#bfd8ff',
    hemiGround: '#c8b8a0',
    hemiIntensity: 0.9,
    fogColor: '#cfe3f2',
    cloudColor: '#f3ead9',
    cloudShadowColor: '#9fb3c8',
    starOpacity: 0,
    bloomStrength: 0.2,
    exposure: 1.0,
  },
  {
    elevationDeg: 40,
    sunColor: '#fff2e0',
    sunIntensity: 2.0,
    hemiSky: '#bfd8ff',
    hemiGround: '#c8b8a0',
    hemiIntensity: 0.8,
    fogColor: '#cfe3f2',
    cloudColor: '#f3ead9',
    cloudShadowColor: '#9fb3c8',
    starOpacity: 0,
    bloomStrength: 0.25,
    exposure: 1.0,
  },
  {
    elevationDeg: 5,
    sunColor: '#ffb070',
    sunIntensity: 1.4,
    hemiSky: '#9fb0d8',
    hemiGround: '#b09a88',
    hemiIntensity: 0.55,
    fogColor: '#e8c9a8',
    cloudColor: '#f6dcc0',
    cloudShadowColor: '#8f9ab8',
    starOpacity: 0.15,
    bloomStrength: 0.45,
    exposure: 1.0,
  },
  {
    elevationDeg: -10,
    sunColor: '#4a5a8a',
    sunIntensity: 0.12,
    hemiSky: '#2a3a5a',
    hemiGround: '#1a2030',
    hemiIntensity: 0.25,
    fogColor: '#1b2438',
    cloudColor: '#2a3550',
    cloudShadowColor: '#141b2e',
    starOpacity: 1,
    bloomStrength: 0.3,
    exposure: 0.75,
  },
  {
    elevationDeg: -30,
    sunColor: '#4a5a8a',
    sunIntensity: 0.12,
    hemiSky: '#2a3a5a',
    hemiGround: '#1a2030',
    hemiIntensity: 0.25,
    fogColor: '#1b2438',
    cloudColor: '#2a3550',
    cloudShadowColor: '#141b2e',
    starOpacity: 1,
    bloomStrength: 0.3,
    exposure: 0.75,
  },
];

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

// 从 W4 的起始方向反推高度角与方位角，保证 t=0 精确还原（不写死角度）。
const startDirection = new Vector3(
  renderConfig.sunDirection.x,
  renderConfig.sunDirection.y,
  renderConfig.sunDirection.z,
).normalize();
const startElevation = Math.asin(startDirection.y);
const startAzimuth = Math.atan2(startDirection.x, startDirection.z);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sunDirectionAt(
  time: number,
  maxElevationDeg: number,
  out: Vector3,
): Vector3 {
  const maxElevation = maxElevationDeg * DEG;
  // phase 由起点高度角反解，t=0 时 el 恰为 startElevation
  const phase = Math.asin(Math.min(1, startElevation / maxElevation)) / TWO_PI;
  const elevation = maxElevation * Math.sin(TWO_PI * (time + phase));
  const azimuth = startAzimuth + TWO_PI * time;
  const horizontal = Math.cos(elevation);
  return out.set(
    horizontal * Math.sin(azimuth),
    Math.sin(elevation),
    horizontal * Math.cos(azimuth),
  );
}

export function createDayLightingState(): DayLightingState {
  const start = KEYFRAMES[1];
  return {
    sunDirection: new Vector3(),
    sunColor: new Color(start.sunColor),
    sunIntensity: start.sunIntensity,
    hemiSky: new Color(start.hemiSky),
    hemiGround: new Color(start.hemiGround),
    hemiIntensity: start.hemiIntensity,
    fogColor: new Color(start.fogColor),
    cloudColor: new Color(start.cloudColor),
    cloudShadowColor: new Color(start.cloudShadowColor),
    starOpacity: start.starOpacity,
    bloomStrength: start.bloomStrength,
    exposure: start.exposure,
  };
}

function sampleKeyframes(elevationDeg: number): { a: Keyframe; b: Keyframe; t: number } {
  if (elevationDeg >= KEYFRAMES[0].elevationDeg) {
    return { a: KEYFRAMES[0], b: KEYFRAMES[0], t: 0 };
  }
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (elevationDeg <= a.elevationDeg && elevationDeg >= b.elevationDeg) {
      return {
        a,
        b,
        // a 的高度更高：el=a 时取 a 的值，el=b 时取 b 的值
        t: 1 - smoothstep(b.elevationDeg, a.elevationDeg, elevationDeg),
      };
    }
  }
  const last = KEYFRAMES[KEYFRAMES.length - 1];
  return { a: last, b: last, t: 0 };
}

const tmpColor = new Color();

export function sampleDayLighting(
  time: number,
  maxElevationDeg: number,
  out: DayLightingState,
): DayLightingState {
  sunDirectionAt(time, maxElevationDeg, out.sunDirection);
  const elevationDeg = Math.asin(out.sunDirection.y) / DEG;
  const { a, b, t } = sampleKeyframes(elevationDeg);

  out.sunColor.set(a.sunColor).lerp(tmpColor.set(b.sunColor), t);
  out.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, t);
  out.hemiSky.set(a.hemiSky).lerp(tmpColor.set(b.hemiSky), t);
  out.hemiGround.set(a.hemiGround).lerp(tmpColor.set(b.hemiGround), t);
  out.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, t);
  out.fogColor.set(a.fogColor).lerp(tmpColor.set(b.fogColor), t);
  out.cloudColor.set(a.cloudColor).lerp(tmpColor.set(b.cloudColor), t);
  out.cloudShadowColor
    .set(a.cloudShadowColor)
    .lerp(tmpColor.set(b.cloudShadowColor), t);
  out.starOpacity = lerp(a.starOpacity, b.starOpacity, t);
  out.bloomStrength = lerp(a.bloomStrength, b.bloomStrength, t);
  out.exposure = lerp(a.exposure, b.exposure, t);
  return out;
}

export function createDayCycle(cycleSeconds: number, startTime = 0): DayCycle {
  let time = ((startTime % 1) + 1) % 1;
  return {
    get time(): number {
      return time;
    },
    update(dt: number): void {
      time = (time + dt / cycleSeconds) % 1;
    },
  };
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/world/dayCycle.test.ts && npx tsc --noEmit`
Expected: PASS，无类型错误。

- [ ] **Step 6: 提交**

```bash
git add src/config.ts src/world/dayCycle.ts src/world/dayCycle.test.ts
git commit -m "feat(world): 添加昼夜循环光照采样"
```

---

### Task 2: 光照应用层与云海调色

**Files:**
- Create: `src/render/lighting.ts`
- Test: `src/render/lighting.test.ts`
- Modify: `src/render/seaOfClouds.ts`
- Modify: `src/core/Engine.ts`

**Interfaces:**
- Consumes: Task 1 的 `DayLightingState`；`Sky` 的 `material.uniforms.sunPosition`；`DirectionalLight`、`HemisphereLight`、`FogExp2`。
- Produces:
  - `interface LightingTargets`（见下）
  - `applyLighting(state: DayLightingState, targets: LightingTargets): void`
  - 云海返回对象新增 `setPalette(color: Color, shadowColor: Color, fogColor: Color): void` 与 `setSunDirection(direction: Vector3): void`
  - `Engine` 的 `sun` / `hemi` / `sky` 提升为私有字段

- [ ] **Step 1: 给云海增加调色接口**

在 `src/render/seaOfClouds.ts` 的返回对象中加：

```ts
setPalette(color: Color, shadowColor: Color, fogColor: Color): void {
  material.uniforms.uCloudColor.value.copy(color);
  material.uniforms.uShadowColor.value.copy(shadowColor);
  material.uniforms.uFogColor.value.copy(fogColor);
},
setSunDirection(direction: Vector3): void {
  material.uniforms.uSunDirection.value.copy(direction);
},
```

返回类型同步加上这两个方法签名。

- [ ] **Step 2: 写失败测试 `src/render/lighting.test.ts`**

```ts
import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { applyLighting, type LightingTargets } from './lighting';
import { createDayLightingState, sampleDayLighting } from '../world/dayCycle';
import { renderConfig } from '../config';

function fakeTargets() {
  const calls = { palette: 0, stars: 0, bloom: 0 };
  const targets: LightingTargets = {
    skyUniforms: { sunPosition: { value: new Vector3() } },
    sun: {
      color: new Color(),
      intensity: 0,
      position: new Vector3(),
    },
    hemi: {
      color: new Color(),
      groundColor: new Color(),
      intensity: 0,
    },
    fog: { color: new Color() },
    clouds: {
      setPalette: () => {
        calls.palette++;
      },
      setSunDirection: () => {},
    },
    stars: {
      setOpacity: () => {
        calls.stars++;
      },
    },
    postprocessing: {
      setBloomStrength: () => {
        calls.bloom++;
      },
    },
    renderer: { toneMappingExposure: 1 },
  };
  return { targets, calls };
}

describe('applyLighting', () => {
  it('把 t=0 状态写入所有目标', () => {
    const { targets, calls } = fakeTargets();
    const state = sampleDayLighting(0, renderConfig.dayCycle.maxElevationDeg, createDayLightingState());
    applyLighting(state, targets);
    expect(targets.sun.intensity).toBeCloseTo(state.sunIntensity, 6);
    expect(targets.sun.position.x).toBeCloseTo(state.sunDirection.x * 500, 6);
    expect(targets.hemi.intensity).toBeCloseTo(state.hemiIntensity, 6);
    expect(targets.fog.color.r).toBeCloseTo(state.fogColor.r, 6);
    expect(targets.skyUniforms.sunPosition.value.x).toBeCloseTo(
      state.sunDirection.x,
      6,
    );
    expect(calls.palette).toBe(1);
    expect(calls.stars).toBe(1);
    expect(calls.bloom).toBe(1);
  });

  it('曝光低于阈值变化时不重复写', () => {
    const { targets } = fakeTargets();
    const state = createDayLightingState();
    applyLighting(state, targets);
    const first = targets.renderer.toneMappingExposure;
    targets.renderer.toneMappingExposure = first + 0.001;
    applyLighting(state, targets);
    expect(targets.renderer.toneMappingExposure).toBeCloseTo(first + 0.001, 6);
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/render/lighting.test.ts`
Expected: FAIL，`Cannot find module './lighting'`。

- [ ] **Step 4: 实现 `src/render/lighting.ts`**

```ts
import type { Color, Vector3 } from 'three';
import type { DayLightingState } from '../world/dayCycle';

export interface SkyUniformsLike {
  sunPosition: { value: Vector3 };
}

export interface SunLike {
  color: Color;
  intensity: number;
  position: Vector3;
}

export interface HemiLike {
  color: Color;
  groundColor: Color;
  intensity: number;
}

export interface FogLike {
  color: Color;
}

export interface CloudsLike {
  setPalette(color: Color, shadowColor: Color, fogColor: Color): void;
  setSunDirection(direction: Vector3): void;
}

export interface StarsLike {
  setOpacity(opacity: number): void;
}

export interface PostprocessingLike {
  setBloomStrength(strength: number): void;
}

export interface LightingTargets {
  skyUniforms: SkyUniformsLike;
  sun: SunLike;
  hemi: HemiLike;
  fog: FogLike;
  clouds: CloudsLike;
  stars: StarsLike;
  postprocessing: PostprocessingLike;
  renderer: { toneMappingExposure: number };
}

const SUN_DISTANCE = 500;
const EXPOSURE_EPSILON = 0.005;

export function applyLighting(
  state: DayLightingState,
  targets: LightingTargets,
): void {
  targets.skyUniforms.sunPosition.value.copy(state.sunDirection);

  targets.sun.color.copy(state.sunColor);
  targets.sun.intensity = state.sunIntensity;
  targets.sun.position.copy(state.sunDirection).multiplyScalar(SUN_DISTANCE);

  targets.hemi.color.copy(state.hemiSky);
  targets.hemi.groundColor.copy(state.hemiGround);
  targets.hemi.intensity = state.hemiIntensity;

  targets.fog.color.copy(state.fogColor);

  targets.clouds.setPalette(
    state.cloudColor,
    state.cloudShadowColor,
    state.fogColor,
  );
  targets.clouds.setSunDirection(state.sunDirection);

  targets.stars.setOpacity(state.starOpacity);
  targets.postprocessing.setBloomStrength(state.bloomStrength);

  if (
    Math.abs(targets.renderer.toneMappingExposure - state.exposure) >
    EXPOSURE_EPSILON
  ) {
    targets.renderer.toneMappingExposure = state.exposure;
  }
}
```

- [ ] **Step 5: 在 `Engine` 中接线昼夜（本任务先接光照，星空与后处理用占位 null 分支）**

把构造函数里的 `sun`、`hemi`、`sky` 提升为字段，并新增：

```ts
private readonly dayCycle = createDayCycle(
  renderConfig.dayCycle.cycleSeconds,
  renderConfig.dayCycle.startTime,
);
private readonly lightingState = createDayLightingState();
```

本任务中 `stars` 与 `postprocessing` 暂用空实现对象（后续任务替换）：

```ts
private readonly starsStub = { setOpacity: (): void => {} };
private readonly bloomStub = { setBloomStrength: (): void => {} };
```

在 `start()` 的 updaters 之后、`clouds.update` 之前：

```ts
this.dayCycle.update(dt);
sampleDayLighting(
  this.dayCycle.time,
  renderConfig.dayCycle.maxElevationDeg,
  this.lightingState,
);
applyLighting(this.lightingState, {
  skyUniforms: this.sky.material.uniforms as unknown as SkyUniformsLike,
  sun: this.sun,
  hemi: this.hemi,
  fog: this.scene.fog as FogExp2,
  clouds: this.clouds,
  stars: this.starsStub,
  postprocessing: this.bloomStub,
  renderer: this.renderer,
});
```

- [ ] **Step 6: 验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿。此时浏览器中画面应在 4 分钟内自动变化。

- [ ] **Step 7: 提交**

```bash
git add src/render/lighting.ts src/render/lighting.test.ts src/render/seaOfClouds.ts src/core/Engine.ts
git commit -m "feat(render): 接入昼夜光照状态"
```

---

### Task 3: 星空

**Files:**
- Create: `src/render/stars.ts`
- Test: `src/render/stars.test.ts`
- Modify: `src/config.ts`（`renderConfig.stars`）

**Interfaces:**
- Consumes: `mulberry32`（`src/world/noise.ts`）。
- Produces:
  - `renderConfig.stars = { count: 1200, radius: 2500, color: '#dfe8ff', twinkleSpeed: 1.5 }`
  - `createStars(): { mesh: Points; setOpacity(v: number): void; update(position: Vector3, time: number): void; dispose(): void }`

- [ ] **Step 1: 写失败测试 `src/render/stars.test.ts`**

```ts
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { renderConfig } from '../config';
import { createStars } from './stars';

describe('createStars', () => {
  it('生成配置数量的点，全部在上半球与指定半径', () => {
    const stars = createStars();
    const position = stars.mesh.geometry.getAttribute('position');
    expect(position.count).toBe(renderConfig.stars.count);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      expect(Math.hypot(x, y, z)).toBeCloseTo(renderConfig.stars.radius, 0);
      expect(y).toBeGreaterThan(0);
    }
    stars.dispose();
  });

  it('同一种子两次生成一致', () => {
    const a = createStars();
    const b = createStars();
    const pa = a.mesh.geometry.getAttribute('position');
    const pb = b.mesh.geometry.getAttribute('position');
    expect(pa.getX(0)).toBe(pb.getX(0));
    expect(pa.getY(10)).toBe(pb.getY(10));
    a.dispose();
    b.dispose();
  });

  it('透明度过低时隐藏，update 跟随相机位置', () => {
    const stars = createStars();
    stars.setOpacity(0);
    expect(stars.mesh.visible).toBe(false);
    stars.setOpacity(1);
    expect(stars.mesh.visible).toBe(true);
    stars.update(new Vector3(10, 20, 30), 1.5);
    expect(stars.mesh.position.x).toBe(10);
    expect(stars.mesh.position.y).toBe(20);
    expect(stars.mesh.position.z).toBe(30);
    stars.dispose();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/stars.test.ts`
Expected: FAIL，`Cannot find module './stars'`。

- [ ] **Step 3: 增加 `renderConfig.stars`**

```ts
stars: {
  count: 1200,
  radius: 2500,
  color: '#dfe8ff' as ColorRepresentation,
  twinkleSpeed: 1.5,
},
```

- [ ] **Step 4: 实现 `src/render/stars.ts`**

```ts
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import { renderConfig } from '../config';
import { mulberry32 } from '../world/noise';

const vertexShader = `
  attribute float aPhase;
  attribute float aScale;
  uniform float uTime;
  uniform float uTwinkleSpeed;
  varying float vTwinkle;

  void main() {
    vTwinkle = 1.0 + 0.35 * sin(uTime * uTwinkleSpeed + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aScale * (6000.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float d = length(centered);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(uColor, soft * uOpacity * vTwinkle);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createStars(): {
  mesh: Points;
  setOpacity(opacity: number): void;
  update(position: Vector3, time: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.stars;
  const rand = mulberry32(0x51a7e5);
  const count = cfg.count;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const scales = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const y = 0.02 + rand() * 0.98;
    const ring = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(theta) * ring * cfg.radius;
    positions[i * 3 + 1] = y * cfg.radius;
    positions[i * 3 + 2] = Math.sin(theta) * ring * cfg.radius;
    phases[i] = rand() * Math.PI * 2;
    scales[i] = 0.6 + rand() * 1.0;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));
  geometry.setAttribute('aScale', new BufferAttribute(scales, 1));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uTwinkleSpeed: { value: cfg.twinkleSpeed },
      uColor: { value: new Color(cfg.color) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const mesh = new Points(geometry, material);
  mesh.visible = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    setOpacity(opacity: number): void {
      material.uniforms.uOpacity.value = opacity;
      mesh.visible = opacity >= 0.01;
    },
    update(position: Vector3, time: number): void {
      mesh.position.copy(position);
      material.uniforms.uTime.value = time;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/render/stars.test.ts && npx tsc --noEmit`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add src/config.ts src/render/stars.ts src/render/stars.test.ts
git commit -m "feat(render): 添加随昼夜显示的星空"
```

---

### Task 4: 后处理 Bloom

**Files:**
- Create: `src/render/postprocessing.ts`
- Test: `src/render/postprocessing.test.ts`
- Modify: `src/config.ts`（`renderConfig.postprocessing`）

**Interfaces:**
- Consumes: `three/addons/postprocessing/EffectComposer.js`、`RenderPass.js`、`UnrealBloomPass.js`。
- Produces:
  - `renderConfig.postprocessing = { enabled: true, bloomRadius: 0.6, bloomThreshold: 0.85 }`
  - `bloomStrengthChanged(current: number, next: number): boolean`
  - `createPostprocessing(renderer, scene, camera): { render(): void; setBloomStrength(v: number): void; setSize(w: number, h: number): void; dispose(): void }`

- [ ] **Step 1: 写失败测试 `src/render/postprocessing.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { bloomStrengthChanged } from './postprocessing';

describe('bloomStrengthChanged', () => {
  it('差值小于 0.01 时不更新', () => {
    expect(bloomStrengthChanged(0.3, 0.305)).toBe(false);
    expect(bloomStrengthChanged(0.3, 0.295)).toBe(false);
  });

  it('差值达到 0.01 时更新', () => {
    expect(bloomStrengthChanged(0.3, 0.31)).toBe(true);
    expect(bloomStrengthChanged(0.3, 0.29)).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/postprocessing.test.ts`
Expected: FAIL，`Cannot find module './postprocessing'`。

- [ ] **Step 3: 增加配置并实现**

`src/config.ts`：

```ts
postprocessing: {
  enabled: true,
  bloomRadius: 0.6,
  bloomThreshold: 0.85,
},
```

`src/render/postprocessing.ts`：

```ts
import {
  Vector2,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { renderConfig } from '../config';

export function bloomStrengthChanged(current: number, next: number): boolean {
  return Math.abs(next - current) >= 0.01;
}

export function createPostprocessing(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
): {
  render(): void;
  setBloomStrength(value: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.postprocessing;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(
    new Vector2(window.innerWidth, window.innerHeight),
    0.25,
    cfg.bloomRadius,
    cfg.bloomThreshold,
  );
  composer.addPass(bloom);

  return {
    render(): void {
      composer.render();
    },
    setBloomStrength(value: number): void {
      if (bloomStrengthChanged(bloom.strength, value)) {
        bloom.strength = value;
      }
    },
    setSize(width: number, height: number): void {
      composer.setSize(width, height);
    },
    dispose(): void {
      bloom.dispose();
      composer.dispose();
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/render/postprocessing.test.ts && npx tsc --noEmit`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/config.ts src/render/postprocessing.ts src/render/postprocessing.test.ts
git commit -m "feat(render): 添加 UnrealBloom 后处理"
```

---

### Task 5: Engine 集成星空与后处理

**Files:**
- Modify: `src/core/Engine.ts`
- Modify: `src/main.ts`（无需改动，除非类型报错）

**Interfaces:**
- Consumes: Task 3 的 `createStars`、Task 4 的 `createPostprocessing`、Task 2 的 `applyLighting`。
- Produces: `Engine` 渲染路径改为 composer；`onResize` 同步后处理；`dispose` 释放星空、后处理、Sky。

- [ ] **Step 1: 在 `Engine` 中用真实模块替换占位**

`stars` 不依赖其他字段，可以直接字段初始化：

```ts
private readonly stars = createStars();
```

`postprocessing` 依赖 `renderer/scene/camera`，这三个都在构造函数中创建，因此声明为字段、在构造函数末尾赋值：

```ts
private readonly postprocessing: ReturnType<typeof createPostprocessing>;
```

构造函数中，在 `camera` 与 `scene` 创建完成之后：

```ts
this.postprocessing = createPostprocessing(this.renderer, this.scene, this.camera);
this.scene.add(this.stars.mesh);
```

- [ ] **Step 2: 渲染循环接入**

```ts
this.dayCycle.update(dt);
sampleDayLighting(
  this.dayCycle.time,
  renderConfig.dayCycle.maxElevationDeg,
  this.lightingState,
);
applyLighting(this.lightingState, {
  skyUniforms: this.sky.material.uniforms as unknown as SkyUniformsLike,
  sun: this.sun,
  hemi: this.hemi,
  fog: this.scene.fog as FogExp2,
  clouds: this.clouds,
  stars: this.stars,
  postprocessing: this.postprocessing,
  renderer: this.renderer,
});
this.clouds.update(this.timer.getElapsed(), this.camera.position.x, this.camera.position.z);
this.stars.update(this.camera.position, this.timer.getElapsed());

if (renderConfig.postprocessing.enabled) {
  this.postprocessing.render();
} else {
  this.renderer.render(this.scene, this.camera);
}
```

- [ ] **Step 3: resize 与 dispose**

`onResize` 中增加：

```ts
this.postprocessing.setSize(window.innerWidth, window.innerHeight);
```

`dispose` 中增加，顺序在 `renderer.dispose()` 之前：

```ts
this.stars.dispose();
this.postprocessing.dispose();
disposeSky(this.sky);
```

- [ ] **Step 4: 验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿。

- [ ] **Step 5: 浏览器快速验收**

启动 `npm run dev`，打开页面，确认：4 分钟内天色变化、夜晚星空出现、太阳与云海亮部有辉光、无 console 错误。发现问题只做参数调整，不改变本任务结构。

- [ ] **Step 6: 提交**

```bash
git add src/core/Engine.ts
git commit -m "feat(core): 接入星空与后处理渲染路径"
```

---

### Task 6: 速度感 FOV 与转弯 roll

**Files:**
- Create: `src/player/speed.ts`
- Test: `src/player/speed.test.ts`
- Modify: `src/config.ts`（`playerConfig.speedFov`、`playerConfig.roll`）
- Modify: `src/player/GliderController.ts`

**Interfaces:**
- Consumes: `PointerLockControls` 的 `change` 事件、相机的 `fov` 与 `quaternion`。
- Produces:
  - `renderConfig` 不变；`playerConfig.speedFov = { baseFov: 60, maxFov: 72, speedForMaxFov: 55 }`
  - `playerConfig.roll = { maxRoll: 8 * (Math.PI / 180), speedForMaxRoll: 18 }`
  - `speedFov(speed, cfg): number`
  - `targetRoll(sideSpeed, cfg): number`
  - `dampFactor(dt, k): number`
  - `applyCameraRoll(camera: { quaternion: Quaternion }, previousRoll: number, nextRoll: number, orientationChanged: boolean): number`

- [ ] **Step 1: 写失败测试 `src/player/speed.test.ts`**

```ts
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { applyCameraRoll, dampFactor, speedFov, targetRoll } from './speed';

const fovCfg = { baseFov: 60, maxFov: 72, speedForMaxFov: 55 };
const rollCfg = { maxRoll: (8 * Math.PI) / 180, speedForMaxRoll: 18 };

describe('speedFov', () => {
  it('静止为基础 FOV，极速为最大 FOV，超速不超过上限', () => {
    expect(speedFov(0, fovCfg)).toBe(60);
    expect(speedFov(55, fovCfg)).toBe(72);
    expect(speedFov(200, fovCfg)).toBe(72);
  });

  it('中间速度线性插值', () => {
    expect(speedFov(27.5, fovCfg)).toBeCloseTo(66, 6);
  });
});

describe('targetRoll', () => {
  it('侧向速度决定方向与大小并 clamp', () => {
    expect(targetRoll(0, rollCfg)).toBe(0);
    expect(targetRoll(9, rollCfg)).toBeCloseTo(-rollCfg.maxRoll / 2, 6);
    expect(targetRoll(100, rollCfg)).toBeCloseTo(-rollCfg.maxRoll, 6);
    expect(targetRoll(-100, rollCfg)).toBeCloseTo(rollCfg.maxRoll, 6);
  });
});

describe('dampFactor', () => {
  it('dt 越大越接近 1，始终在 [0,1)', () => {
    expect(dampFactor(0, 6)).toBe(0);
    expect(dampFactor(1 / 60, 6)).toBeGreaterThan(0);
    expect(dampFactor(1, 6)).toBeLessThan(1);
  });
});

describe('applyCameraRoll', () => {
  it('替换上一帧 roll，而不是累积', () => {
    const camera = { quaternion: new Quaternion() };
    applyCameraRoll(camera, 0, 0.1, false);
    const afterFirst = camera.quaternion.clone();
    applyCameraRoll(camera, 0.1, 0.1, false);
    expect(camera.quaternion.angleTo(afterFirst)).toBeCloseTo(0, 6);
  });

  it('鼠标改过朝向时跳过移除，避免重复抵消', () => {
    const camera = { quaternion: new Quaternion() };
    applyCameraRoll(camera, 0.1, 0.2, true);
    const axis = new Vector3(0, 0, 1);
    const expected = new Quaternion().setFromAxisAngle(axis, 0.2);
    expect(camera.quaternion.angleTo(expected)).toBeCloseTo(0, 6);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/player/speed.test.ts`
Expected: FAIL，`Cannot find module './speed'`。

- [ ] **Step 3: 实现 `src/player/speed.ts`**

```ts
import { Quaternion, Vector3, type Camera } from 'three';

export interface FovConfig {
  baseFov: number;
  maxFov: number;
  speedForMaxFov: number;
}

export interface RollConfig {
  maxRoll: number;
  speedForMaxRoll: number;
}

export function speedFov(speed: number, cfg: FovConfig): number {
  const t = Math.min(1, Math.max(0, speed / cfg.speedForMaxFov));
  return cfg.baseFov + (cfg.maxFov - cfg.baseFov) * t;
}

export function targetRoll(sideSpeed: number, cfg: RollConfig): number {
  const t = Math.min(1, Math.max(-1, sideSpeed / cfg.speedForMaxRoll));
  return -t * cfg.maxRoll;
}

export function dampFactor(dt: number, k: number): number {
  return 1 - Math.exp(-k * dt);
}

const ROLL_AXIS = new Vector3(0, 0, 1);
const rollQuat = new Quaternion();

export function applyCameraRoll(
  camera: Pick<Camera, 'quaternion'>,
  previousRoll: number,
  nextRoll: number,
  orientationChanged: boolean,
): number {
  if (!orientationChanged && previousRoll !== 0) {
    camera.quaternion.multiply(
      rollQuat.setFromAxisAngle(ROLL_AXIS, -previousRoll),
    );
  }
  if (nextRoll !== 0) {
    camera.quaternion.multiply(rollQuat.setFromAxisAngle(ROLL_AXIS, nextRoll));
  }
  return nextRoll;
}
```

- [ ] **Step 4: 增加配置**

`src/config.ts` 的 `playerConfig`：

```ts
speedFov: { baseFov: 60, maxFov: 72, speedForMaxFov: 55 },
roll: { maxRoll: (8 * Math.PI) / 180, speedForMaxRoll: 18 },
```

- [ ] **Step 5: 在 `GliderController` 中应用**

新增字段：

```ts
private appliedRoll = 0;
private currentFov = playerConfig.speedFov.baseFov;
private orientationChanged = false;
private readonly onControlsChange = (): void => {
  this.orientationChanged = true;
};
```

构造函数中 `this.controls.addEventListener('change', this.onControlsChange);`，`dispose` 中移除。

`update` 末尾（碰撞处理之后）：

```ts
const speed = Math.hypot(this.velocity.x, this.velocity.z);
const sideSpeed = this.velocity.dot(this.right);
const frame = dampFactor(dt, 6);

this.currentFov +=
  (speedFov(speed, playerConfig.speedFov) - this.currentFov) * frame;
if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
  this.camera.fov = this.currentFov;
  this.camera.updateProjectionMatrix();
}

const desiredRoll = targetRoll(sideSpeed, playerConfig.roll);
// 鼠标刚改过朝向时，相机四元数里已没有上一帧 roll，平滑起点视为 0
const previousRoll = this.orientationChanged ? 0 : this.appliedRoll;
const nextRoll = previousRoll + (desiredRoll - previousRoll) * frame;
this.appliedRoll = applyCameraRoll(
  this.camera,
  previousRoll,
  nextRoll,
  this.orientationChanged,
);
this.orientationChanged = false;
```

`GliderController` 的 camera 字段类型从 `Camera` 改为 `PerspectiveCamera`（构造函数参数同步），以便访问 `fov` 与 `updateProjectionMatrix`。

注意：`camera.lookAt(lookTarget)` 在构造函数中执行，之后每帧 roll 会叠加；`applyCameraRoll` 的移除/叠加逻辑保证不漂移。

- [ ] **Step 6: 验证**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: 全绿。

- [ ] **Step 7: 浏览器验收速度感**

确认加速时 FOV 拉伸、转弯时倾斜、松开后回正；鼠标快速转视角时不出现持续歪斜。数值不合适时只调 `playerConfig.speedFov` / `roll`。

- [ ] **Step 8: 提交**

```bash
git add src/config.ts src/player/speed.ts src/player/speed.test.ts src/player/GliderController.ts
git commit -m "feat(player): 添加速度 FOV 与转弯倾斜"
```

---

### Task 7: 整体验收、帧率记录与收尾

**Files:**
- Modify: `docs/superpowers/specs/2026-12-03-sky-islands-w5-design.md`
- Modify: `src/config.ts`（仅当调参）

- [ ] **Step 1: 浏览器完整验收**

按 spec §十逐项检查：启动画面与 W4 一致、4 分钟内看到黄昏→夜晚→日出→白天、夜晚星空、bloom 不过曝、FOV 与 roll 手感、无 console 错误。

- [ ] **Step 2: 记录帧率**

用与 W4 相同的方法：页面稳定后 `requestAnimationFrame` 采样 5 秒，记录帧数、平均 fps、最差单帧、DPR 与视口尺寸，写入 spec §十 验收标准第 6 条的实测记录。

- [ ] **Step 3: 调参并记录最终值**

若昼夜颜色、bloom 强度或速度感数值有调整，把最终值写回 spec，保证文档与代码一致。

- [ ] **Step 4: 全量验证**

Run: `npm test && npx tsc --noEmit && npm run build`
Expected: 全绿。

- [ ] **Step 5: 提交**

```bash
git add docs/superpowers/specs/2026-12-03-sky-islands-w5-design.md src/config.ts
git commit -m "docs(spec): 记录 W5 实测帧率与最终参数"
```
