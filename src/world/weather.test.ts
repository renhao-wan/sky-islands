import { describe, expect, it } from 'vitest';
import { weatherConfig } from '../config';
import {
  createWeather,
  hurricaneStrengthAt,
  snowStrengthAt,
  type WeatherField,
  type WeatherKind,
} from './weather';

const spawn = { x: 0, z: 0 };

/** 找到某一阶段的中间时刻，避免落在过渡区间。 */
function phaseTime(field: WeatherField, kind: WeatherKind, offset = 60): number {
  const index = field.kinds.indexOf(kind);
  if (index < 0) {
    throw new Error(`未找到天气阶段: ${kind}`);
  }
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
    expect(
      Math.hypot(before.windX - after.windX, before.windZ - after.windZ),
    ).toBeLessThan(0.1);
    expect(Math.abs(before.windSpeed - after.windSpeed)).toBeLessThan(0.1);
    expect(Math.abs(before.turbulence - after.turbulence)).toBeLessThan(0.1);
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
    const initialKind = target.kind;
    const later = weatherConfig.phaseSeconds + 60;
    const result = field.sample({ x: 0, y: 100, z: 0 }, later, target);
    const reference = field.sample({ x: 0, y: 100, z: 0 }, later);
    expect(result).toBe(target);
    expect(result.kind).toBe(reference.kind);
    expect(result.kind).not.toBe(initialKind);
    expect(result.windX).toBe(reference.windX);
    expect(result.windZ).toBe(reference.windZ);
  });

  it('负时间按 0 处理', () => {
    const field = createWeather(9, spawn);
    expect(field.sample({ x: 0, y: 100, z: 0 }, -5).windX).toBe(
      field.sample({ x: 0, y: 100, z: 0 }, 0).windX,
    );
  });
});

describe('降水强度过渡', () => {
  const farAway = { x: 10000, y: 100, z: 10000 };

  /** 找到同时包含指定相邻阶段对的种子，保证过渡测试不依赖某个种子的排列。 */
  function findFieldWith(
    pairs: ReadonlyArray<readonly [WeatherKind, WeatherKind]>,
  ): WeatherField {
    for (let seed = 0; seed < 5000; seed++) {
      const field = createWeather(seed, spawn);
      const matches = pairs.every(([from, to]) => {
        const index = field.kinds.indexOf(from);
        return field.kinds[(index + 1) % field.kinds.length] === to;
      });
      if (matches) {
        return field;
      }
    }
    throw new Error('未找到包含指定相邻阶段的种子');
  }

  it('每个相邻阶段对的完整 25 s 过渡中强度逐样本连续', () => {
    const field = createWeather(5, spawn);
    const step = 0.25;
    const sampleCount = weatherConfig.transitionSeconds / step;
    for (let index = 0; index < field.kinds.length; index++) {
      const phaseStart = index * weatherConfig.phaseSeconds;
      const transitionStart =
        phaseStart + weatherConfig.phaseSeconds - weatherConfig.transitionSeconds;
      let previous = field.sample(farAway, transitionStart).precipitationIntensity;
      for (let i = 1; i <= sampleCount; i++) {
        const time = transitionStart + i * step;
        const current = field.sample(farAway, time).precipitationIntensity;
        expect(Math.abs(current - previous)).toBeLessThanOrEqual(0.1);
        previous = current;
      }
    }
  });

  it('阶段边界两侧降水强度连续', () => {
    const field = createWeather(5, spawn);
    for (let index = 0; index < field.kinds.length; index++) {
      const boundary = (index + 1) * weatherConfig.phaseSeconds;
      const before = field.sample(farAway, boundary - 0.001).precipitationIntensity;
      const after = field.sample(farAway, boundary + 0.001).precipitationIntensity;
      expect(Math.abs(before - after)).toBeLessThan(0.01);
    }
  });

  it('rain → fog 与 storm → clear 的中点强度约为 0.5', () => {
    const field = findFieldWith([
      ['rain', 'fog'],
      ['storm', 'clear'],
    ]);
    for (const [from] of [
      ['rain', 'fog'],
      ['storm', 'clear'],
    ] as const) {
      const index = field.kinds.indexOf(from);
      const transitionStart =
        index * weatherConfig.phaseSeconds +
        weatherConfig.phaseSeconds -
        weatherConfig.transitionSeconds;
      const sample = field.sample(
        farAway,
        transitionStart + weatherConfig.transitionSeconds / 2,
      );
      expect(sample.precipitation).toBe('rain');
      expect(sample.precipitationIntensity).toBeCloseTo(0.5, 2);
    }
  });
});

describe('飓风切向风', () => {
  it('带东侧吹向北，保持逆时针', () => {
    const field = createWeather(11, spawn, {
      ...weatherConfig,
      windSpeed: { clear: 0, rain: 0, fog: 0, snow: 0, storm: 0 },
    });
    const zone = field.zones[0];
    const sample = field.sample(
      { x: zone.x + zone.radius * 0.25, y: 100, z: zone.z },
      phaseTime(field, 'clear'),
    );
    // 北 = -z：带东侧的逆时针切向风应吹向 -z。
    expect(sample.windZ).toBeLessThan(0);
    expect(Math.abs(sample.windZ)).toBeGreaterThan(Math.abs(sample.windX));
  });
});

describe('飓风带边界连续性', () => {
  it('横穿带边界时局部雪、下沉与雾密度平滑过渡', () => {
    const field = createWeather(11, spawn);
    const zone = field.zones[0];
    const time = phaseTime(field, 'clear');
    const step = 0.25;
    const start = zone.radius + 2;
    const end = zone.radius - 2;
    const at = (distance: number) =>
      field.sample({ x: zone.x + distance, y: 400, z: zone.z }, time);

    let previous = at(start);
    expect(previous.precipitation).toBe('snow');
    for (let distance = start - step; distance >= end; distance -= step) {
      const current = at(distance);
      // 旧实现刚进带就把局部雪清零，这里会出现接近 1 的跳变。
      expect(
        Math.abs(current.precipitationIntensity - previous.precipitationIntensity),
      ).toBeLessThanOrEqual(0.05);
      expect(Math.abs(current.sinkBoost - previous.sinkBoost)).toBeLessThanOrEqual(
        0.05,
      );
      expect(Math.abs(current.fogDensity - previous.fogDensity)).toBeLessThanOrEqual(
        0.0005,
      );
      previous = current;
    }
  });
});

describe('snowStrengthAt', () => {
  it('雪线以下为 0，以上满强度，中间线性', () => {
    expect(snowStrengthAt(100)).toBe(0);
    expect(snowStrengthAt(weatherConfig.snowAltitude.full)).toBe(1);
    expect(
      snowStrengthAt(
        (weatherConfig.snowAltitude.start + weatherConfig.snowAltitude.full) / 2,
      ),
    ).toBeCloseTo(0.5, 6);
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

  it('风速、湍流、雾密度触顶时钳制到上限', () => {
    const field = createWeather(11, spawn, {
      ...weatherConfig,
      maxWindSpeed: 5,
      maxTurbulence: 0.5,
      maxFogDensity: 0.001,
    });
    const zone = field.zones[0];
    const sample = field.sample(
      { x: zone.x, y: 100, z: zone.z },
      phaseTime(field, 'clear'),
    );
    expect(sample.windSpeed).toBe(5);
    expect(sample.turbulence).toBe(0.5);
    expect(sample.fogDensity).toBe(0.001);
  });
});
