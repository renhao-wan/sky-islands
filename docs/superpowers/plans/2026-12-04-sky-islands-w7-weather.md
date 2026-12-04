# Sky Islands W7 天气系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有滑翔玩法上加入随时间演变、按区域变化的天气系统，并让风、湍流、雨雪下沉真实影响飞行。

**Architecture:** 天气逻辑是纯函数天气场（`weather.ts`），按时间混合全局阶段、按坐标叠加高海拔降雪与飓风带；飞行影响抽成纯函数（`weatherEffects.ts`），由 `GliderController` 在速度积分前调用；渲染层（`weatherVisuals.ts` / `weatherFx.ts`）只消费同一份 `WeatherSample`，不接管昼夜光照。

**Tech Stack:** TypeScript 7（strict）、Three.js 0.187、Vite 8、Vitest 4、WebAudio、原生 DOM。

**Spec:** `docs/superpowers/specs/2026-12-04-sky-islands-w7-weather-design.md`

## Global Constraints

- 保持 TypeScript strict、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`，类型导入必须用 `import type`。
- 不引入新依赖，不添加外部模型、贴图、音频文件。
- 所有新增可调参数放进 `src/config.ts` 的 `weatherConfig`，业务代码不散落魔法数字。
- 提交信息使用简体中文，格式 `type(scope): subject`，不得包含任何 AI 元信息。
- 每个任务结束必须 `npx tsc --noEmit`、`npx vitest run` 通过；涉及浏览器行为的任务另跑 `npm run build`。
- 现有 W1–W6 行为不得回退：昼夜、星空、bloom、速度 FOV/roll、灯塔、飞行环、云海、通关保持原样。
- 天气不接管昼夜光照：只修改雾密度、降水粒子与闪电闪光层。
- 采样接口支持传入 `target` 复用对象，集成层每帧复用同一个 `WeatherSample`，不产生每帧分配。

---

### Task 1: 天气数据层

**Files:**
- Modify: `src/config.ts`（在 `lighthouseConfig` 之后新增 `weatherConfig`）
- Create: `src/world/weather.ts`
- Test: `src/world/weather.test.ts`

**Interfaces:**
- Consumes: `mulberry32`（`src/world/noise.ts`）、`weatherConfig`。
- Produces:
  - `type WeatherKind = 'clear' | 'rain' | 'fog' | 'snow' | 'storm'`
  - `type PrecipitationKind = 'none' | 'rain' | 'snow'`
  - `interface WeatherConfig`（与 `weatherConfig` 同形）
  - `interface WeatherSample`：`kind / intensity / windX / windZ / windSpeed / turbulence / sinkBoost / fogDensity / precipitation / precipitationIntensity / lightning / hurricane`
  - `interface HurricaneZone { x: number; z: number; radius: number }`
  - `interface WeatherField { kinds: readonly WeatherKind[]; zones: readonly HurricaneZone[]; phaseAt(time: number): WeatherKind; sample(position, time, target?): WeatherSample }`
  - `createWeather(seed, spawn, config?): WeatherField`
  - `hurricaneStrengthAt(zones, x, z): number`
  - `snowStrengthAt(y, config?): number`

- [ ] **Step 1: 在 `src/config.ts` 新增配置**

在文件顶部的 `import type { ColorRepresentation } from 'three';` 之后追加：

```ts
import type { WeatherConfig } from './world/weather';
```

在 `lighthouseConfig` 定义之后插入：

```ts
export const weatherConfig = {
  // 每阶段 210 秒，最后 25 秒与下一阶段交叉淡化。
  phaseSeconds: 210,
  transitionSeconds: 25,
  // 风向缓慢旋转，约 13 分钟转一圈。
  windDirectionRate: 0.008,
  windSpeed: { clear: 3, rain: 11, fog: 2, snow: 8, storm: 26 },
  turbulence: { clear: 0, rain: 0.25, fog: 0.08, snow: 0.35, storm: 0.9 },
  sinkBoost: { clear: 0, rain: 0.8, fog: 0.2, snow: 1.1, storm: 2.2 },
  fogDensity: { clear: 0.00035, rain: 0.0009, fog: 0.0028, snow: 0.0012, storm: 0.0014 },
  precipitation: { clear: 'none', rain: 'rain', fog: 'none', snow: 'snow', storm: 'rain' },
  // 220 m 起出现局部降雪，320 m 达到满强度。
  snowAltitude: { start: 220, full: 320 },
  hurricane: {
    countMin: 3,
    countMax: 5,
    radiusMin: 170,
    radiusMax: 240,
    minDistanceFromSpawn: 400,
    maxDistanceFromSpawn: 1200,
    windMax: 16,
    turbulence: 1,
    rain: 1,
  },
  lightning: { intervalMin: 4, intervalMax: 9, flashSeconds: 0.12 },
  // 所有天气叠加后的上限，保证可控。
  maxWindSpeed: 30,
  maxTurbulence: 1.4,
  maxFogDensity: 0.003,
  rainParticles: 1800,
  snowParticles: 2500,
} satisfies WeatherConfig;
```

- [ ] **Step 2: 写失败测试 `src/world/weather.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { weatherConfig } from '../config';
import {
  createWeather,
  hurricaneStrengthAt,
  snowStrengthAt,
  type WeatherField,
} from './weather';

const spawn = { x: 0, z: 0 };

/** 找到某一阶段的中间时刻，避免落在过渡区间。 */
function phaseTime(field: WeatherField, kind: string, offset = 60): number {
  const index = field.kinds.indexOf(kind as never);
  return index * weatherConfig.phaseSeconds + offset;
}

describe('createWeather 阶段序列', () => {
  it('同一种子生成相同阶段序列', () => {
    expect(createWeather(42, spawn).kinds).toEqual(createWeather(42, spawn).kinds);
  });

  it('不同种子改变阶段顺序', () => {
    expect(createWeather(1, spawn).kinds).not.toEqual(createWeather(2, spawn).kinds);
  });

  it('包含全部五种天气', () => {
    const kinds = createWeather(7, spawn).kinds;
    expect([...kinds].sort()).toEqual(['clear', 'fog', 'rain', 'snow', 'storm']);
  });

  it('阶段按时间循环', () => {
    const field = createWeather(3, spawn);
    expect(field.phaseAt(weatherConfig.phaseSeconds * field.kinds.length)).toBe(
      field.phaseAt(0),
    );
  });
});

describe('WeatherField.sample 全局参数', () => {
  it('阶段中段参数稳定', () => {
    const field = createWeather(5, spawn);
    const a = field.sample({ x: 0, y: 100, z: 0 }, 30);
    const b = field.sample({ x: 0, y: 100, z: 0 }, 31);
    expect(Math.abs(a.windSpeed - b.windSpeed)).toBeLessThan(0.2);
  });

  it('过渡期间参数连续变化', () => {
    const field = createWeather(5, spawn);
    const boundary = weatherConfig.phaseSeconds;
    const before = field.sample({ x: 0, y: 100, z: 0 }, boundary - 0.1);
    const after = field.sample({ x: 0, y: 100, z: 0 }, boundary + 0.1);
    expect(Math.abs(before.fogDensity - after.fogDensity)).toBeLessThan(0.0005);
  });

  it('风向量模长与 windSpeed 一致', () => {
    const sample = createWeather(9, spawn).sample({ x: 0, y: 100, z: 0 }, 40);
    expect(Math.hypot(sample.windX, sample.windZ)).toBeCloseTo(sample.windSpeed, 6);
  });

  it('风向随时间缓慢变化', () => {
    const field = createWeather(9, spawn);
    const a = field.sample({ x: 0, y: 100, z: 0 }, 0);
    const b = field.sample({ x: 0, y: 100, z: 0 }, 120);
    expect(Math.atan2(a.windZ, a.windX)).not.toBeCloseTo(
      Math.atan2(b.windZ, b.windX),
      3,
    );
  });

  it('复用传入的 target 对象', () => {
    const field = createWeather(9, spawn);
    const target = field.sample({ x: 0, y: 100, z: 0 }, 0);
    const result = field.sample({ x: 0, y: 100, z: 0 }, 60, target);
    expect(result).toBe(target);
  });
});

describe('snowStrengthAt', () => {
  it('雪线以下为 0，以上满强度，中间线性', () => {
    expect(snowStrengthAt(100)).toBe(0);
    expect(snowStrengthAt(weatherConfig.snowAltitude.full)).toBe(1);
    expect(snowStrengthAt(270)).toBeCloseTo(0.5, 6);
  });
});

describe('hurricaneStrengthAt', () => {
  it('中心最强，边缘为 0，带外为 0', () => {
    const zones = [{ x: 0, z: 0, radius: 100 }];
    expect(hurricaneStrengthAt(zones, 0, 0)).toBe(1);
    expect(hurricaneStrengthAt(zones, 100, 0)).toBe(0);
    expect(hurricaneStrengthAt(zones, 150, 0)).toBe(0);
    const middle = hurricaneStrengthAt(zones, 50, 0);
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1);
  });
});

describe('飓风带与上限', () => {
  it('生成 3–5 个互不重叠的带，且远离出生点', () => {
    const field = createWeather(11, spawn);
    expect(field.zones.length).toBeGreaterThanOrEqual(weatherConfig.hurricane.countMin);
    expect(field.zones.length).toBeLessThanOrEqual(weatherConfig.hurricane.countMax);
    for (const zone of field.zones) {
      expect(Math.hypot(zone.x, zone.z)).toBeGreaterThanOrEqual(
        weatherConfig.hurricane.minDistanceFromSpawn,
      );
      expect(zone.radius).toBeGreaterThanOrEqual(weatherConfig.hurricane.radiusMin);
      expect(zone.radius).toBeLessThanOrEqual(weatherConfig.hurricane.radiusMax);
    }
    for (let i = 0; i < field.zones.length; i++) {
      for (let j = i + 1; j < field.zones.length; j++) {
        const a = field.zones[i];
        const b = field.zones[j];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });

  it('飓风带内湍流、闪电、降雨显著增强', () => {
    const field = createWeather(11, spawn);
    const zone = field.zones[0];
    const time = phaseTime(field, 'clear');
    const outside = field.sample(
      { x: zone.x + zone.radius * 3, y: 100, z: zone.z },
      time,
    );
    const inside = field.sample({ x: zone.x, y: 100, z: zone.z }, time);
    expect(inside.hurricane).toBeCloseTo(1, 6);
    expect(inside.windSpeed).toBeGreaterThan(outside.windSpeed);
    expect(inside.turbulence).toBeGreaterThan(outside.turbulence);
    expect(inside.precipitation).toBe('rain');
    expect(inside.lightning).toBeGreaterThan(0);
  });

  it('高海拔即使全局晴天也会下雪并增加下沉', () => {
    const field = createWeather(11, spawn);
    const time = phaseTime(field, 'clear');
    const low = field.sample({ x: 5000, y: 100, z: 5000 }, time);
    const high = field.sample({ x: 5000, y: 400, z: 5000 }, time);
    expect(high.precipitation).toBe('snow');
    expect(high.precipitationIntensity).toBe(1);
    expect(high.sinkBoost).toBeGreaterThan(low.sinkBoost);
  });

  it('风速、湍流、雾密度不超过上限', () => {
    const field = createWeather(11, spawn);
    for (const zone of field.zones) {
      const s = field.sample(
        { x: zone.x, y: 100, z: zone.z },
        weatherConfig.phaseSeconds * 4,
      );
      expect(s.windSpeed).toBeLessThanOrEqual(weatherConfig.maxWindSpeed + 1e-6);
      expect(s.turbulence).toBeLessThanOrEqual(weatherConfig.maxTurbulence + 1e-6);
      expect(s.fogDensity).toBeLessThanOrEqual(weatherConfig.maxFogDensity + 1e-6);
    }
  });
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run src/world/weather.test.ts`
Expected: FAIL，`Cannot find module './weather'`。

- [ ] **Step 4: 实现 `src/world/weather.ts`**

```ts
import { weatherConfig } from '../config';
import { mulberry32 } from './noise';

export type WeatherKind = 'clear' | 'rain' | 'fog' | 'snow' | 'storm';
export type PrecipitationKind = 'none' | 'rain' | 'snow';

export const WEATHER_KINDS: readonly WeatherKind[] = [
  'clear',
  'rain',
  'fog',
  'snow',
  'storm',
];

export interface WeatherConfig {
  phaseSeconds: number;
  transitionSeconds: number;
  windDirectionRate: number;
  windSpeed: Record<WeatherKind, number>;
  turbulence: Record<WeatherKind, number>;
  sinkBoost: Record<WeatherKind, number>;
  fogDensity: Record<WeatherKind, number>;
  precipitation: Record<WeatherKind, PrecipitationKind>;
  snowAltitude: { start: number; full: number };
  hurricane: {
    countMin: number;
    countMax: number;
    radiusMin: number;
    radiusMax: number;
    minDistanceFromSpawn: number;
    maxDistanceFromSpawn: number;
    windMax: number;
    turbulence: number;
    rain: number;
  };
  lightning: { intervalMin: number; intervalMax: number; flashSeconds: number };
  maxWindSpeed: number;
  maxTurbulence: number;
  maxFogDensity: number;
  rainParticles: number;
  snowParticles: number;
}

export interface WeatherSample {
  kind: WeatherKind;
  /** 当前阶段在混合中的占比，过渡时为 0..1。 */
  intensity: number;
  windX: number;
  windZ: number;
  windSpeed: number;
  turbulence: number;
  sinkBoost: number;
  fogDensity: number;
  precipitation: PrecipitationKind;
  precipitationIntensity: number;
  lightning: number;
  hurricane: number;
}

export interface HurricaneZone {
  x: number;
  z: number;
  radius: number;
}

export interface WeatherField {
  kinds: readonly WeatherKind[];
  zones: readonly HurricaneZone[];
  phaseAt(time: number): WeatherKind;
  sample(
    position: { x: number; y: number; z: number },
    time: number,
    target?: WeatherSample,
  ): WeatherSample;
}

function smoothstep(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function snowStrengthAt(
  y: number,
  config: WeatherConfig = weatherConfig,
): number {
  const { start, full } = config.snowAltitude;
  if (y <= start) {
    return 0;
  }
  if (y >= full) {
    return 1;
  }
  return (y - start) / (full - start);
}

export function hurricaneStrengthAt(
  zones: readonly HurricaneZone[],
  x: number,
  z: number,
): number {
  let strength = 0;
  for (const zone of zones) {
    const distance = Math.hypot(x - zone.x, z - zone.z);
    strength = Math.max(strength, 1 - smoothstep(distance / zone.radius));
  }
  return strength;
}

function shuffleKinds(seed: number): WeatherKind[] {
  const rand = mulberry32(seed);
  const kinds = [...WEATHER_KINDS];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = tmp;
  }
  return kinds;
}

function createHurricaneZones(
  seed: number,
  spawn: { x: number; z: number },
  config: WeatherConfig,
): HurricaneZone[] {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const hurricane = config.hurricane;
  const count =
    hurricane.countMin +
    Math.floor(rand() * (hurricane.countMax - hurricane.countMin + 1));
  const zones: HurricaneZone[] = [];
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 32; attempt++) {
      const angle = rand() * Math.PI * 2;
      const distance =
        hurricane.minDistanceFromSpawn +
        rand() * (hurricane.maxDistanceFromSpawn - hurricane.minDistanceFromSpawn);
      const x = spawn.x + Math.cos(angle) * distance;
      const z = spawn.z + Math.sin(angle) * distance;
      const radius =
        hurricane.radiusMin + rand() * (hurricane.radiusMax - hurricane.radiusMin);
      const clear = zones.every(
        (zone) => Math.hypot(x - zone.x, z - zone.z) > radius + zone.radius,
      );
      if (clear) {
        zones.push({ x, z, radius });
        break;
      }
    }
  }
  return zones;
}

function emptySample(): WeatherSample {
  return {
    kind: 'clear',
    intensity: 0,
    windX: 0,
    windZ: 0,
    windSpeed: 0,
    turbulence: 0,
    sinkBoost: 0,
    fogDensity: 0,
    precipitation: 'none',
    precipitationIntensity: 0,
    lightning: 0,
    hurricane: 0,
  };
}

export function createWeather(
  seed: number,
  spawn: { x: number; z: number },
  config: WeatherConfig = weatherConfig,
): WeatherField {
  const kinds = shuffleKinds(seed);
  const offsetRand = mulberry32(seed ^ 0x85ebca6b);
  const phaseOffsets = kinds.map(() => offsetRand() * Math.PI * 2);
  const zones = createHurricaneZones(seed, spawn, config);

  const phaseAt = (time: number): WeatherKind => {
    const index = Math.floor(Math.max(0, time) / config.phaseSeconds) % kinds.length;
    return kinds[index];
  };

  const sample = (
    position: { x: number; y: number; z: number },
    time: number,
    target?: WeatherSample,
  ): WeatherSample => {
    const t = Math.max(0, time);
    const rawIndex = Math.floor(t / config.phaseSeconds);
    const index = rawIndex % kinds.length;
    const local = t - rawIndex * config.phaseSeconds;
    const transitionStart = config.phaseSeconds - config.transitionSeconds;
    const weight =
      local <= transitionStart
        ? 0
        : smoothstep((local - transitionStart) / config.transitionSeconds);
    const current = kinds[index];
    const next = kinds[(index + 1) % kinds.length];

    let windSpeed = lerp(config.windSpeed[current], config.windSpeed[next], weight);
    let turbulence = lerp(
      config.turbulence[current],
      config.turbulence[next],
      weight,
    );
    let sinkBoost = lerp(config.sinkBoost[current], config.sinkBoost[next], weight);
    let fogDensity = lerp(
      config.fogDensity[current],
      config.fogDensity[next],
      weight,
    );
    let precipitation =
      weight < 0.5
        ? config.precipitation[current]
        : config.precipitation[next];
    let precipitationIntensity = precipitation === 'none' ? 0 : 1;
    let lightning =
      (current === 'storm' ? 1 - weight : 0) +
      (next === 'storm' ? weight : 0);
    let hurricane = 0;

    // 高海拔局部降雪：飓风带内保持下雨，不被雪覆盖。
    const snow = snowStrengthAt(position.y, config);
    if (snow > 0 && precipitation !== 'rain') {
      precipitation = 'snow';
      precipitationIntensity = Math.max(precipitationIntensity, snow);
      sinkBoost += 0.6 * snow;
      fogDensity = Math.max(fogDensity, config.fogDensity.snow * snow);
    }

    const angle = config.windDirectionRate * t + phaseOffsets[index];
    let windX = Math.cos(angle) * windSpeed;
    let windZ = Math.sin(angle) * windSpeed;

    let bestZone: HurricaneZone | null = null;
    let bestStrength = 0;
    for (const zone of zones) {
      const strength =
        1 - smoothstep(Math.hypot(position.x - zone.x, position.z - zone.z) / zone.radius);
      if (strength > bestStrength) {
        bestStrength = strength;
        bestZone = zone;
      }
    }

    if (bestZone && bestStrength > 0) {
      hurricane = bestStrength;
      const dx = position.x - bestZone.x;
      const dz = position.z - bestZone.z;
      const distance = Math.max(Math.hypot(dx, dz), 0.001);
      // 逆时针切向风 + 25% 向心分量，越靠近风眼越强。
      const gust = bestStrength * config.hurricane.windMax;
      windX += (-dz / distance - (dx / distance) * 0.25) * gust;
      windZ += (dx / distance - (dz / distance) * 0.25) * gust;
      turbulence = Math.max(turbulence, bestStrength * config.hurricane.turbulence);
      sinkBoost = Math.max(sinkBoost, bestStrength * config.sinkBoost.storm);
      fogDensity = Math.max(fogDensity, bestStrength * config.fogDensity.storm);
      lightning = Math.max(lightning, bestStrength);
      precipitation = 'rain';
      precipitationIntensity = Math.max(
        precipitationIntensity,
        bestStrength * config.hurricane.rain,
      );
    }

    const length = Math.hypot(windX, windZ);
    if (length > config.maxWindSpeed) {
      const scale = config.maxWindSpeed / length;
      windX *= scale;
      windZ *= scale;
    }

    const result = target ?? emptySample();
    result.kind = current;
    result.intensity = 1 - weight;
    result.windX = windX;
    result.windZ = windZ;
    result.windSpeed = Math.min(length, config.maxWindSpeed);
    result.turbulence = Math.min(turbulence, config.maxTurbulence);
    result.sinkBoost = sinkBoost;
    result.fogDensity = Math.min(fogDensity, config.maxFogDensity);
    result.precipitation = precipitation;
    result.precipitationIntensity = precipitationIntensity;
    result.lightning = lightning;
    result.hurricane = hurricane;
    return result;
  };

  return { kinds, zones, phaseAt, sample };
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/world/weather.test.ts`
Expected: 全部通过。

- [ ] **Step 6: 类型检查并提交**

Run: `npx tsc --noEmit`
Expected: 无错误。

```bash
git add src/config.ts src/world/weather.ts src/world/weather.test.ts
git commit -m "feat(weather): 新增天气数据层与飓风带采样"
```

---

### Task 2: 飞行影响纯函数

**Files:**
- Create: `src/player/weatherEffects.ts`
- Test: `src/player/weatherEffects.test.ts`

**Interfaces:**
- Consumes: `WeatherSample`（Task 1）。
- Produces:
  - `interface MutableVelocity { x: number; y: number; z: number }`
  - `applyWeatherToVelocity(velocity: MutableVelocity, sample: WeatherSample): void`
  - `turbulenceOffset(time: number, strength: number): { pitch: number; bank: number }`

- [ ] **Step 1: 写失败测试 `src/player/weatherEffects.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { applyWeatherToVelocity, turbulenceOffset } from './weatherEffects';
import type { WeatherSample } from '../world/weather';

function sample(overrides: Partial<WeatherSample> = {}): WeatherSample {
  return {
    kind: 'rain',
    intensity: 1,
    windX: 0,
    windZ: 0,
    windSpeed: 0,
    turbulence: 0,
    sinkBoost: 0,
    fogDensity: 0,
    precipitation: 'rain',
    precipitationIntensity: 1,
    lightning: 0,
    hurricane: 0,
    ...overrides,
  };
}

describe('applyWeatherToVelocity', () => {
  it('风叠加到水平地速，下沉从竖直速度扣除', () => {
    const velocity = { x: 10, y: 5, z: 0 };
    applyWeatherToVelocity(velocity, sample({ windX: 2, windZ: -3, sinkBoost: 1.5 }));
    expect(velocity.x).toBe(12);
    expect(velocity.y).toBe(3.5);
    expect(velocity.z).toBe(-3);
  });

  it('无风无下沉时速度不变', () => {
    const velocity = { x: 10, y: 0, z: -4 };
    applyWeatherToVelocity(velocity, sample());
    expect(velocity).toEqual({ x: 10, y: 0, z: -4 });
  });
});

describe('turbulenceOffset', () => {
  it('强度为 0 时没有颠簸', () => {
    expect(turbulenceOffset(12.34, 0)).toEqual({ pitch: 0, bank: 0 });
    expect(turbulenceOffset(12.34, -1)).toEqual({ pitch: 0, bank: 0 });
  });

  it('强度为 1 时俯仰与坡度在预期幅度内', () => {
    for (let i = 0; i < 200; i++) {
      const offset = turbulenceOffset(i * 0.05, 1);
      expect(Math.abs(offset.pitch)).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(Math.abs(offset.bank)).toBeLessThanOrEqual(0.06 + 1e-9);
    }
  });

  it('随强度线性放大', () => {
    const full = turbulenceOffset(7.7, 1);
    const half = turbulenceOffset(7.7, 0.5);
    expect(half.pitch).toBeCloseTo(full.pitch * 0.5, 9);
    expect(half.bank).toBeCloseTo(full.bank * 0.5, 9);
  });

  it('相邻帧连续，不跳变', () => {
    const a = turbulenceOffset(10, 1);
    const b = turbulenceOffset(10 + 1 / 60, 1);
    expect(Math.abs(a.pitch - b.pitch)).toBeLessThan(0.01);
    expect(Math.abs(a.bank - b.bank)).toBeLessThan(0.01);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/player/weatherEffects.test.ts`
Expected: FAIL，`Cannot find module './weatherEffects'`。

- [ ] **Step 3: 实现 `src/player/weatherEffects.ts`**

```ts
import type { WeatherSample } from '../world/weather';

export interface MutableVelocity {
  x: number;
  y: number;
  z: number;
}

/**
 * 地速 = 空速 + 风。flightVelocity 每帧重写 velocity，
 * 所以这里直接相加不会累积；额外下沉从竖直速度里扣除。
 */
export function applyWeatherToVelocity(
  velocity: MutableVelocity,
  sample: WeatherSample,
): void {
  velocity.x += sample.windX;
  velocity.z += sample.windZ;
  velocity.y -= sample.sinkBoost;
}

/**
 * 气流颠簸：两组不同频率的正弦叠加，强度 1 时俯仰约 ±2.9°、坡度约 ±3.4°。
 * 只作为姿态目标值参与平滑，不改飞行状态本身。
 */
export function turbulenceOffset(
  time: number,
  strength: number,
): { pitch: number; bank: number } {
  const s = Math.max(0, strength);
  return {
    pitch:
      (Math.sin(time * 3.1) * 0.6 + Math.sin(time * 7.3 + 1.2) * 0.4) * 0.05 * s,
    bank:
      (Math.sin(time * 4.7 + 0.5) * 0.6 + Math.sin(time * 9.1 + 2.1) * 0.4) * 0.06 * s,
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/player/weatherEffects.test.ts`
Expected: 全部通过。

- [ ] **Step 5: 提交**

```bash
git add src/player/weatherEffects.ts src/player/weatherEffects.test.ts
git commit -m "feat(player): 新增风、下沉与湍流影响计算"
```

---

### Task 3: 接入滑翔控制器

**Files:**
- Modify: `src/player/GliderController.ts`

**Interfaces:**
- Consumes: `WeatherSample`、`applyWeatherToVelocity`、`turbulenceOffset`。
- Produces:
  - 构造参数新增最后一个可选参数 `sampleWeather?: (x: number, y: number, z: number, time: number) => WeatherSample | null`
  - 只读 getter `weather: WeatherSample | null`

- [ ] **Step 1: 加导入与字段**

在文件顶部加入：

```ts
import type { WeatherSample } from '../world/weather';
import { applyWeatherToVelocity, turbulenceOffset } from './weatherEffects';
```

在 `private appliedPitchOffset = 0;` 之后加入：

```ts
  /** 最近一次天气采样；main 用它驱动 HUD、粒子和音效。 */
  private currentWeather: WeatherSample | null = null;
  /** 本帧气流颠簸，叠加在机身姿态与相机坡度上。 */
  private readonly turbulence = { pitch: 0, bank: 0 };
```

- [ ] **Step 2: 构造参数与 getter**

在构造函数参数末尾（`private readonly sampleLift?: ...` 之后）加入：

```ts
    /** 天气采样，返回 null 表示当前没有天气数据。 */
    private readonly sampleWeather?: (
      x: number,
      y: number,
      z: number,
      time: number,
    ) => WeatherSample | null,
```

在 `get speed(): number` 之前加入：

```ts
  get weather(): WeatherSample | null {
    return this.currentWeather;
  }
```

- [ ] **Step 3: 在 `update` 中采样并应用**

在 `update(dt: number): void {` 的第一行加入：

```ts
    this.currentWeather =
      this.sampleWeather?.(
        this.position.x,
        this.position.y,
        this.position.z,
        this.elapsed,
      ) ?? null;
```

在 `flightVelocity(...)` 调用之后、热气流 `const lift = ...` 之前加入：

```ts
    if (this.currentWeather) {
      applyWeatherToVelocity(this.velocity, this.currentWeather);
    }
```

- [ ] **Step 4: 湍流叠加到姿态与相机**

在 `const previousRoll = this.appliedRoll;` 之前加入：

```ts
    const turbulence = turbulenceOffset(
      this.elapsed,
      this.currentWeather?.turbulence ?? 0,
    );
    this.turbulence.pitch = turbulence.pitch;
    this.turbulence.bank = turbulence.bank;
```

把相机坡度的目标值从 `this.flight.bank` 改为 `this.flight.bank + this.turbulence.bank`：

```ts
    const nextRoll =
      previousRoll + (this.flight.bank + this.turbulence.bank - previousRoll) * frame;
```

在 `updateView` 的 `dt > 0` 分支里，把两行姿态平滑改为：

```ts
      this.modelBank +=
        (this.flight.bank + wobbleBank + this.turbulence.bank - this.modelBank) * frame;
      this.modelPitch +=
        (pathPitch + wobblePitch + this.turbulence.pitch - this.modelPitch) * frame;
```

- [ ] **Step 5: 类型检查与测试**

Run: `npx tsc --noEmit && npx vitest run`
Expected: 通过。

- [ ] **Step 6: 用调试句柄验证风真的改变轨迹**

在开发服务器（`http://localhost:5199/sky-islands/`）打开页面，执行：

```js
const c = window.__skyIslands.controller;
c.controls.isLocked = true;
c.position.set(0, 300, 0);
c.velocity.set(0, 0, 0);
// 假造一个向西的强风，让 controller 的采样返回它
window.__weatherTest = {
  kind: 'storm', intensity: 1, windX: 20, windZ: 0, windSpeed: 20,
  turbulence: 0.5, sinkBoost: 0, fogDensity: 0.001, precipitation: 'rain',
  precipitationIntensity: 1, lightning: 1, hurricane: 0,
};
```

如果 `sampleWeather` 回调已由 `main.ts` 注入，直接观察 `c.weather` 并在 1 秒后比较 `c.position.x` 是否被风吹偏。未接 `main.ts` 时本任务只验证类型与不报错，端到端验证在 Task 8。

- [ ] **Step 7: 提交**

```bash
git add src/player/GliderController.ts
git commit -m "feat(player): 滑翔控制器接入风、下沉与湍流"
```

---

### Task 4: HUD 天气条

**Files:**
- Modify: `src/ui/hud.ts`
- Test: `src/ui/hud.test.ts`

**Interfaces:**
- Produces:
  - `windDirectionName(degrees: number): string`（导出纯函数）
  - `Hud.setWeather(label: string, windDegrees: number, windSpeed: number): void`

- [ ] **Step 1: 写失败测试**

在 `src/ui/hud.test.ts` 中加入：

```ts
import { windDirectionName } from './hud';

describe('windDirectionName', () => {
  it('把方位角映射到八个方向', () => {
    expect(windDirectionName(0)).toBe('北');
    expect(windDirectionName(45)).toBe('东北');
    expect(windDirectionName(90)).toBe('东');
    expect(windDirectionName(180)).toBe('南');
    expect(windDirectionName(270)).toBe('西');
    expect(windDirectionName(315)).toBe('西北');
  });

  it('负角度与超过一圈的角度都能归一化', () => {
    expect(windDirectionName(-90)).toBe('西');
    expect(windDirectionName(450)).toBe('东');
    expect(windDirectionName(360)).toBe('北');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/ui/hud.test.ts`
Expected: FAIL，`windDirectionName is not a function`。

- [ ] **Step 3: 实现**

在 `src/ui/hud.ts` 顶部（`formatElapsed` 之前）加入：

```ts
const WIND_NAMES = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

/** 方位角转八方向名：0 = 北，90 = 东，顺时针。 */
export function windDirectionName(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  return WIND_NAMES[Math.round(normalized / 45) % 8];
}
```

在 `Hud` 接口中加入：

```ts
  setWeather(label: string, windDegrees: number, windSpeed: number): void;
```

在 `createHud` 中，`rings` pill 创建之后加入：

```ts
  const weather = document.createElement('div');
  weather.style.cssText = `${pillStyle};top:106px;display:flex;align-items:center;gap:6px;`;
  const weatherText = document.createElement('span');
  weatherText.textContent = '晴';
  const weatherArrow = document.createElement('span');
  weatherArrow.textContent = '↑';
  weatherArrow.style.cssText = 'display:inline-block;transition:transform 0.3s linear;';
  weather.append(weatherText, weatherArrow);
  container.appendChild(weather);
```

在 `createHud` 函数体开头（`lastLit` 附近）加入：

```ts
  let lastWeatherText = '';
  let lastWindAngle = Number.NaN;
```

在返回对象的 `setRings` 之后加入：

```ts
    setWeather(label: string, windDegrees: number, windSpeed: number): void {
      const text = `${label} · ${windDirectionName(windDegrees)} ${Math.round(windSpeed)} m/s`;
      if (text !== lastWeatherText) {
        weatherText.textContent = text;
        lastWeatherText = text;
      }
      const angle = ((windDegrees % 360) + 360) % 360;
      if (!(Math.abs(angle - lastWindAngle) < 1)) {
        weatherArrow.style.transform = `rotate(${angle}deg)`;
        lastWindAngle = angle;
      }
    },
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/ui/hud.test.ts && npx tsc --noEmit`
Expected: 通过。

- [ ] **Step 5: 提交**

```bash
git add src/ui/hud.ts src/ui/hud.test.ts
git commit -m "feat(ui): HUD 新增天气与风向显示"
```

---

### Task 5: 雨雪粒子与飓风柱

**Files:**
- Create: `src/render/weatherVisuals.ts`
- Test: `src/render/weatherVisuals.test.ts`

**Interfaces:**
- Consumes: `WeatherSample`、`HurricaneZone`、`weatherConfig`、`mulberry32`。
- Produces:
  - `precipitationOffset(seed: number, time: number, fallSpeed: number, box: number): number`
  - `interface WeatherVisuals { group: Group; update(sample: WeatherSample, cameraPosition: Vector3, time: number): void; dispose(): void }`
  - `createWeatherVisuals(scene: Scene, zones: readonly HurricaneZone[], config?): WeatherVisuals`

- [ ] **Step 1: 写失败测试 `src/render/weatherVisuals.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { precipitationOffset } from './weatherVisuals';

describe('precipitationOffset', () => {
  it('结果始终落在盒子范围内', () => {
    const box = 60;
    for (let i = 0; i < 200; i++) {
      const value = precipitationOffset(i / 200, i * 0.1, 55, box);
      expect(value).toBeGreaterThanOrEqual(-box / 2);
      expect(value).toBeLessThan(box / 2);
    }
  });

  it('随时间推进在盒子内循环', () => {
    const box = 40;
    const a = precipitationOffset(0.3, 0, 10, box);
    const b = precipitationOffset(0.3, box / 10, 10, box);
    expect(a).toBeCloseTo(b, 6);
  });

  it('不同种子得到不同位置', () => {
    expect(precipitationOffset(0.1, 5, 30, 60)).not.toBeCloseTo(
      precipitationOffset(0.9, 5, 30, 60),
      3,
    );
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/weatherVisuals.test.ts`
Expected: FAIL，`Cannot find module './weatherVisuals'`。

- [ ] **Step 3: 实现 `src/render/weatherVisuals.ts`**

```ts
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  type Scene,
  type Vector3,
} from 'three';
import { weatherConfig } from '../config';
import { mulberry32 } from '../world/noise';
import type { HurricaneZone, WeatherSample } from '../world/weather';

/** 粒子在盒子内的循环坐标，范围 [-box/2, box/2)。 */
export function precipitationOffset(
  seed: number,
  time: number,
  fallSpeed: number,
  box: number,
): number {
  const value = (seed * box + time * fallSpeed) % box;
  return (value < 0 ? value + box : value) - box / 2;
}

export interface WeatherVisuals {
  group: Group;
  update(sample: WeatherSample, cameraPosition: Vector3, time: number): void;
  dispose(): void;
}

const RAIN_BOX = 60;
const RAIN_HEIGHT = 44;
const RAIN_FALL = 55;
const SNOW_BOX = 80;
const SNOW_HEIGHT = 52;
const SNOW_FALL = 2.4;

export function createWeatherVisuals(
  scene: Scene,
  zones: readonly HurricaneZone[],
  config = weatherConfig,
): WeatherVisuals {
  const root = new Group();
  const particles = new Group();
  root.add(particles);
  scene.add(root);

  // —— 雨：每条线段两个端点，竖直拉长 1.4 m ——
  const rainCount = config.rainParticles;
  const rainSeeds = new Float32Array(rainCount * 3);
  const rainPositions = new Float32Array(rainCount * 6);
  const rainRand = mulberry32(0x51ed2701);
  for (let i = 0; i < rainCount * 3; i++) {
    rainSeeds[i] = rainRand();
  }
  const rainGeometry = new BufferGeometry();
  const rainAttribute = new BufferAttribute(rainPositions, 3);
  rainGeometry.setAttribute('position', rainAttribute);
  const rainMaterial = new LineBasicMaterial({
    color: 0xbcd6ee,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rain = new LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  particles.add(rain);

  // —— 雪：点精灵，缓慢下落并水平飘动 ——
  const snowCount = config.snowParticles;
  const snowSeeds = new Float32Array(snowCount * 3);
  const snowPositions = new Float32Array(snowCount * 3);
  const snowRand = mulberry32(0x2f8a4c11);
  for (let i = 0; i < snowCount * 3; i++) {
    snowSeeds[i] = snowRand();
  }
  const snowGeometry = new BufferGeometry();
  const snowAttribute = new BufferAttribute(snowPositions, 3);
  snowGeometry.setAttribute('position', snowAttribute);
  const snowMaterial = new PointsMaterial({
    color: 0xffffff,
    size: 0.55,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snow = new Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  particles.add(snow);

  // —— 飓风带：世界坐标固定的暗色云柱，不跟随相机 ——
  const columns: Mesh[] = [];
  for (const zone of zones) {
    const geometry = new CylinderGeometry(
      zone.radius,
      zone.radius * 0.7,
      420,
      20,
      1,
      true,
    );
    const material = new MeshBasicMaterial({
      color: 0x46566a,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: DoubleSide,
    });
    const column = new Mesh(geometry, material);
    column.position.set(zone.x, 210, zone.z);
    root.add(column);
    columns.push(column);
  }

  return {
    group: root,
    update(sample: WeatherSample, cameraPosition: Vector3, time: number): void {
      particles.position.copy(cameraPosition);

      const isRain = sample.precipitation === 'rain' && sample.precipitationIntensity > 0.01;
      const isSnow = sample.precipitation === 'snow' && sample.precipitationIntensity > 0.01;
      rain.visible = isRain;
      snow.visible = isSnow;

      if (isRain) {
        rainMaterial.opacity = sample.precipitationIntensity * 0.5;
        for (let i = 0; i < rainCount; i++) {
          const o = i * 6;
          const s = i * 3;
          const x = precipitationOffset(rainSeeds[s], time, RAIN_FALL, RAIN_BOX);
          const y = precipitationOffset(rainSeeds[s + 1], time, RAIN_FALL, RAIN_HEIGHT);
          const z = precipitationOffset(rainSeeds[s + 2], time, RAIN_FALL * 0.35, RAIN_BOX);
          rainPositions[o] = x;
          rainPositions[o + 1] = y;
          rainPositions[o + 2] = z;
          rainPositions[o + 3] = x;
          rainPositions[o + 4] = y - 1.4;
          rainPositions[o + 5] = z;
        }
        rainAttribute.needsUpdate = true;
      }

      if (isSnow) {
        snowMaterial.opacity = sample.precipitationIntensity * 0.85;
        for (let i = 0; i < snowCount; i++) {
          const s = i * 3;
          const o = i * 3;
          snowPositions[o] = precipitationOffset(
            snowSeeds[s],
            time,
            SNOW_FALL + 1.1,
            SNOW_BOX,
          );
          snowPositions[o + 1] = precipitationOffset(
            snowSeeds[s + 1],
            time,
            SNOW_FALL,
            SNOW_HEIGHT,
          );
          snowPositions[o + 2] = precipitationOffset(
            snowSeeds[s + 2],
            time,
            SNOW_FALL + 0.7,
            SNOW_BOX,
          );
        }
        snowAttribute.needsUpdate = true;
      }

      // 飓风柱只在雨天（飓风带内一定是雨）显示，远处由雾自然淡化。
      for (const column of columns) {
        column.visible = sample.hurricane > 0.02;
      }
    },
    dispose(): void {
      scene.remove(root);
      rainGeometry.dispose();
      rainMaterial.dispose();
      snowGeometry.dispose();
      snowMaterial.dispose();
      for (const column of columns) {
        column.geometry.dispose();
        (column.material as MeshBasicMaterial).dispose();
      }
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/render/weatherVisuals.test.ts && npx tsc --noEmit`
Expected: 通过。

- [ ] **Step 5: 浏览器截图验证**

在开发服务器页面执行：

```js
const api = window.__skyIslands;
const { createWeather } = await import('/sky-islands/src/world/weather.ts');
const field = createWeather(42, { x: 0, z: 0 });
// 找到雨阶段的时间
const rainTime = field.kinds.indexOf('rain') * 210 + 60;
const sample = field.sample(api.controller.position, rainTime);
api.weatherVisuals.update(sample, api.engine.camera.position, 5);
api.engine.renderer.setAnimationLoop(null);
api.engine.renderer.render(api.engine.scene, api.engine.camera);
```

（`weatherVisuals` 需在 Task 8 才挂到调试句柄；本任务可临时通过 `window` 变量验证，或留到 Task 8 一起截图。）确认雨线可见、密度合理。

- [ ] **Step 6: 提交**

```bash
git add src/render/weatherVisuals.ts src/render/weatherVisuals.test.ts
git commit -m "feat(render): 新增雨雪粒子与飓风云柱"
```

---

### Task 6: 雾与闪电

**Files:**
- Create: `src/render/weatherFx.ts`
- Test: `src/render/weatherFx.test.ts`

**Interfaces:**
- Consumes: `WeatherSample`、`weatherConfig`。
- Produces:
  - `approachDensity(current: number, target: number, dt: number): number`
  - `flashEnvelope(elapsed: number, duration: number): number`
  - `interface WeatherFx { update(sample: WeatherSample, dt: number): number; dispose(): void }`
  - `createWeatherFx(scene: Scene, options?: { onLightning?: (delaySeconds: number) => void }): WeatherFx`
  - `createFlashLayer(container: HTMLElement): { set(level: number): void; dispose(): void }`

- [ ] **Step 1: 写失败测试 `src/render/weatherFx.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { approachDensity, flashEnvelope } from './weatherFx';

describe('approachDensity', () => {
  it('向目标逼近但不会越过', () => {
    const next = approachDensity(0.00035, 0.003, 1 / 60);
    expect(next).toBeGreaterThan(0.00035);
    expect(next).toBeLessThan(0.003);
  });

  it('长时间后接近目标', () => {
    let density = 0.00035;
    for (let i = 0; i < 300; i++) {
      density = approachDensity(density, 0.0028, 1 / 60);
    }
    expect(density).toBeCloseTo(0.0028, 3);
  });
});

describe('flashEnvelope', () => {
  it('区间外为 0', () => {
    expect(flashEnvelope(-0.01, 0.12)).toBe(0);
    expect(flashEnvelope(0.12, 0.12)).toBe(0);
    expect(flashEnvelope(0.2, 0.12)).toBe(0);
  });

  it('区间内有明显亮度并快速衰减', () => {
    const early = flashEnvelope(0.01, 0.12);
    const late = flashEnvelope(0.11, 0.12);
    expect(early).toBeGreaterThan(0.5);
    expect(late).toBeLessThan(0.2);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/render/weatherFx.test.ts`
Expected: FAIL，`Cannot find module './weatherFx'`。

- [ ] **Step 3: 实现 `src/render/weatherFx.ts`**

```ts
import type { Scene } from 'three';
import { weatherConfig } from '../config';
import type { WeatherSample } from '../world/weather';

/** 指数雾密度向目标逼近，与帧率无关。 */
export function approachDensity(current: number, target: number, dt: number): number {
  const t = 1 - Math.exp(-2 * dt);
  return current + (target - current) * t;
}

/** 闪电亮度包络：起点最亮，0.12 秒内衰减到 0，中间带一次轻微回闪。 */
export function flashEnvelope(elapsed: number, duration: number): number {
  if (elapsed < 0 || elapsed >= duration) {
    return 0;
  }
  const t = elapsed / duration;
  return (1 - t) * (0.65 + 0.35 * Math.abs(Math.sin(t * Math.PI * 3)));
}

export interface WeatherFx {
  /** 每帧调用；返回 0..1 的闪电亮度。 */
  update(sample: WeatherSample, dt: number): number;
  dispose(): void;
}

export interface WeatherFxOptions {
  /** 每次闪电触发时回调，delaySeconds 是雷声相对闪光延迟。 */
  onLightning?: (delaySeconds: number) => void;
}

export function createWeatherFx(
  scene: Scene,
  options: WeatherFxOptions = {},
): WeatherFx {
  let nextStrike = 5;
  let flashElapsed = -1;

  return {
    update(sample: WeatherSample, dt: number): number {
      if (scene.fog && 'density' in scene.fog) {
        scene.fog.density = approachDensity(
          scene.fog.density,
          sample.fogDensity,
          dt,
        );
      }

      if (sample.lightning > 0) {
        nextStrike -= dt * sample.lightning;
        if (nextStrike <= 0) {
          flashElapsed = 0;
          nextStrike =
            weatherConfig.lightning.intervalMin +
            Math.random() *
              (weatherConfig.lightning.intervalMax - weatherConfig.lightning.intervalMin);
          options.onLightning?.(0.3 + Math.random() * 1.2);
        }
      } else if (flashElapsed < 0) {
        nextStrike = Math.max(nextStrike, 2);
      }

      if (flashElapsed >= 0) {
        flashElapsed += dt;
        if (flashElapsed >= weatherConfig.lightning.flashSeconds) {
          flashElapsed = -1;
          return 0;
        }
        return flashEnvelope(flashElapsed, weatherConfig.lightning.flashSeconds);
      }
      return 0;
    },
    dispose(): void {
      // 不持有 GPU 资源，无需释放。
    },
  };
}

/** 全屏闪电层：独立 DOM，z-index 低于 HUD。 */
export function createFlashLayer(container: HTMLElement): {
  set(level: number): void;
  dispose(): void;
} {
  const layer = document.createElement('div');
  layer.style.cssText =
    'position:fixed;inset:0;z-index:15;pointer-events:none;background:#eaf2ff;opacity:0;';
  container.appendChild(layer);
  return {
    set(level: number): void {
      const clamped = Math.max(0, Math.min(1, level));
      layer.style.opacity = String(clamped * 0.55);
    },
    dispose(): void {
      layer.remove();
    },
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/render/weatherFx.test.ts && npx tsc --noEmit`
Expected: 通过。

- [ ] **Step 5: 提交**

```bash
git add src/render/weatherFx.ts src/render/weatherFx.test.ts
git commit -m "feat(render): 新增天气雾与闪电效果"
```

---

### Task 7: 天气音效

**Files:**
- Modify: `src/audio/audio.ts`
- Test: `src/audio/audio.test.ts`

**Interfaces:**
- Produces:
  - `rainGain(rain: number): number`（导出纯函数）
  - `GameAudio.setWeather(rain: number): void`
  - `GameAudio.playThunder(delaySeconds: number): void`

- [ ] **Step 1: 写失败测试**

在 `src/audio/audio.test.ts` 中加入：

```ts
import { rainGain } from './audio';

describe('rainGain', () => {
  it('随雨强升高并夹在 0..1', () => {
    expect(rainGain(0)).toBe(0);
    expect(rainGain(1)).toBeCloseTo(0.05, 6);
    expect(rainGain(-1)).toBe(0);
    expect(rainGain(3)).toBeCloseTo(0.05, 6);
  });
});
```

并扩展「无 window 环境静默降级」用例：

```ts
      audio.setWeather(1);
      audio.playThunder(0.5);
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/audio/audio.test.ts`
Expected: FAIL，`rainGain is not a function`。

- [ ] **Step 3: 实现**

在 `windGain` 之后加入：

```ts
export function rainGain(rain: number): number {
  return Math.min(Math.max(rain, 0), 1) * 0.05;
}
```

在 `GameAudio` 接口中加入：

```ts
  setWeather(rain: number): void;
  playThunder(delaySeconds: number): void;
```

在 `createAudio` 的局部变量中加入：

```ts
  let rainGainNode: GainNode | null = null;
```

在 `ensureContext` 中、现有风声节点连接完成后加入雨声链路：

```ts
      const rainSource = context.createBufferSource();
      rainSource.buffer = buffer;
      rainSource.loop = true;
      const rainFilter = context.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 900;
      rainGainNode = context.createGain();
      rainGainNode.gain.value = 0;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGainNode);
      rainGainNode.connect(master);
      rainSource.start();
```

在 `setSpeed` 之后加入：

```ts
    setWeather(rain: number): void {
      if (!context || !rainGainNode) {
        return;
      }
      rainGainNode.gain.setTargetAtTime(
        rainGain(rain),
        context.currentTime,
        audioConfig.smoothing,
      );
    },
    playThunder(delaySeconds: number): void {
      if (!context || !master) {
        return;
      }
      const now = context.currentTime + Math.max(0, delaySeconds);
      const duration = 1.5;
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, rate * duration, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const decay = Math.exp(-i / (rate * 0.35));
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 280;
      const gain = context.createGain();
      gain.gain.value = 0.5;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(now);
    },
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/audio/audio.test.ts && npx tsc --noEmit`
Expected: 通过。

- [ ] **Step 5: 提交**

```bash
git add src/audio/audio.ts src/audio/audio.test.ts
git commit -m "feat(audio): 新增雨声与雷声音效"
```

---

### Task 8: 主流程组装与端到端验证

**Files:**
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `createWeather`、`createWeatherVisuals`、`createWeatherFx`、`createFlashLayer`、`Hud.setWeather`、`GameAudio.setWeather` / `playThunder`、`GliderController.weather`。
- Produces: 完整的端到端天气体验；调试句柄新增 `weather`、`weatherVisuals`、`weatherFx`。

- [ ] **Step 1: 加导入**

在 `src/main.ts` 顶部加入：

```ts
import { createWeather, type WeatherSample } from './world/weather';
import { createWeatherVisuals } from './render/weatherVisuals';
import { createFlashLayer, createWeatherFx } from './render/weatherFx';
```

- [ ] **Step 2: 创建天气场并注入控制器**

在 `const seed = ...` 之后加入：

```ts
const weather = createWeather(seed, spawn);
const weatherSampleTarget = weather.sample(spawn, 0);
const sampleWeather = (x: number, y: number, z: number, time: number) =>
  weather.sample({ x, y, z }, time, weatherSampleTarget);
```

在 `new GliderController(...)` 的参数末尾（`(x, y, z) => thermalLiftAt(...)` 之后）加入：

```ts
  sampleWeather,
```

- [ ] **Step 3: 创建视觉与音效资源**

在 `const audio = createAudio();` 之后加入：

```ts
const weatherVisuals = createWeatherVisuals(engine.scene, weather.zones);
const weatherFx = createWeatherFx(engine.scene, {
  onLightning: (delay) => audio.playThunder(delay),
});
const flashLayer = createFlashLayer(document.body);
```

在 `engine.onUpdate` 之前定义天气标签：

```ts
function weatherLabel(sample: WeatherSample): string {
  if (sample.hurricane > 0.15) {
    return '飓风';
  }
  if (sample.precipitation === 'snow') {
    return '雪';
  }
  if (sample.kind === 'fog') {
    return '雾';
  }
  if (sample.precipitation === 'rain') {
    return '雨';
  }
  return '晴';
}

function windDegrees(sample: WeatherSample): number {
  // 0 = 北，90 = 东；风的去向。
  return (Math.atan2(sample.windX, -sample.windZ) * 180) / Math.PI;
}
```

- [ ] **Step 4: 每帧更新天气表现**

在 `engine.onUpdate((dt) => { ... })` 中，`controller.update(dt);` 之后加入：

```ts
  const weatherSample = controller.weather;
  if (weatherSample) {
    weatherVisuals.update(weatherSample, engine.camera.position, elapsed);
    flashLayer.set(weatherFx.update(weatherSample, dt));
    hud.setWeather(
      weatherLabel(weatherSample),
      windDegrees(weatherSample),
      weatherSample.windSpeed,
    );
    audio.setWeather(
      weatherSample.precipitation === 'rain'
        ? weatherSample.precipitationIntensity
        : 0,
    );
  }
```

- [ ] **Step 5: 挂到调试句柄**

在 `if (import.meta.env.DEV)` 的对象里加入：

```ts
    weather,
    weatherVisuals,
    weatherFx,
```

- [ ] **Step 6: 全量校验**

Run: `npx tsc --noEmit && npx vitest run && npm run build`
Expected: 全部通过；构建产物正常。

- [ ] **Step 7: 端到端浏览器验证**

启动/复用开发服务器，在页面执行：

```js
const api = window.__skyIslands;
api.controller.controls.isLocked = true;
document.getElementById('start-screen')?.classList.add('hidden');
```

然后逐项确认：

1. `api.controller.weather` 非空，字段在合理范围。
2. 把 `api.controller.elapsed` 依次设为 `weather.kinds.indexOf('rain') * 210 + 60`、`'fog'`、`'snow'`、`'storm'` 对应的时刻，各等 1 秒并截图：能看到雨线、雾变浓、雪花、闪电。
3. 把玩家放到 `weather.zones[0]` 中心附近：`api.controller.position.set(zone.x, 300, zone.z)`，确认 `weather.hurricane > 0.9`、HUD 显示「飓风」、画面出现暴雨与闪电。
4. 把玩家放到 `y = 400` 的晴天位置，确认 `weather.precipitation === 'snow'`。
5. 观察 HUD 天气条的文字与箭头随风向变化。
6. 快速飞行 30 秒，确认风力把航线吹偏、湍流让机身轻微颠簸、帧率无明显下降。

- [ ] **Step 8: 提交**

```bash
git add src/main.ts
git commit -m "feat(weather): 组装天气系统到主流程"
```

- [ ] **Step 9: 推送并确认 Pages 部署**

```bash
git push origin main
```

用 `gh run list --limit 1` 确认最新一次 Deploy 运行成功。

---

## 自检记录

- Spec 覆盖：阶段循环（Task 1）、局部雪与飓风（Task 1）、风/下沉/湍流（Task 2–3）、雨雪粒子与飓风柱（Task 5）、雾与闪电（Task 6）、HUD（Task 4）、音效（Task 7）、组装与验证（Task 8）。
- 有意简化：`setWeather` 只接收雨强，风声继续由 `setSpeed` 按速度驱动，避免两个调用争抢同一个增益节点；这与 spec 4.7 的 `setWeather(rain, wind)` 相差一个参数，行为等价。
- 类型一致性：`WeatherSample` 字段在 Task 1 定义，Task 2/3/5/6/8 使用同名同类型；`WeatherConfig` 只定义一次，`weatherConfig` 用 `satisfies` 校验。
