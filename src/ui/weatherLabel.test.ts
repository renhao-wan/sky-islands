import { describe, expect, it } from 'vitest';
import type { WeatherSample } from '../world/weather';
import { formatWeatherText, weatherLabel, windDegrees } from './weatherLabel';

function sample(overrides: Partial<WeatherSample> = {}): WeatherSample {
  return {
    kind: 'clear',
    intensity: 1,
    windX: 0,
    windZ: 0,
    windSpeed: 0,
    turbulence: 0,
    sinkBoost: 0,
    fogDensity: 0.00035,
    precipitation: 'none',
    precipitationIntensity: 0,
    lightning: 0,
    hurricane: 0,
    ...overrides,
  };
}

describe('weatherLabel', () => {
  it('覆盖五种天气文案', () => {
    expect(weatherLabel(sample())).toBe('晴');
    expect(
      weatherLabel(
        sample({ kind: 'rain', precipitation: 'rain', precipitationIntensity: 1 }),
      ),
    ).toBe('雨');
    expect(weatherLabel(sample({ kind: 'fog', fogDensity: 0.0028 }))).toBe('雾');
    expect(
      weatherLabel(
        sample({ kind: 'snow', precipitation: 'snow', precipitationIntensity: 1 }),
      ),
    ).toBe('雪');
    expect(weatherLabel(sample({ kind: 'storm', lightning: 1 }))).toBe('飓风');
  });

  it('storm 阶段即使闪电不活跃也显示飓风', () => {
    expect(
      weatherLabel(sample({ kind: 'storm', lightning: 0.8 })),
    ).toBe('飓风');
  });

  it('hurricane > 0.15 单独触发飓风文案', () => {
    expect(weatherLabel(sample({ kind: 'storm', hurricane: 0.16 }))).toBe('飓风');
    expect(weatherLabel(sample({ kind: 'storm', hurricane: 0.15 }))).not.toBe(
      '飓风',
    );
  });

  it('lightning > 0.4 单独触发飓风文案', () => {
    expect(weatherLabel(sample({ kind: 'rain', lightning: 0.41 }))).toBe('飓风');
    expect(weatherLabel(sample({ kind: 'rain', lightning: 0.4 }))).not.toBe(
      '飓风',
    );
  });

  it('rain → fog 过渡中段按当前雾密度显示雾', () => {
    expect(
      weatherLabel(
        sample({
          kind: 'rain',
          precipitation: 'rain',
          precipitationIntensity: 0.5,
          fogDensity: 0.002,
        }),
      ),
    ).toBe('雾');
  });

  it('storm → clear 中段闪电仍活跃时显示飓风', () => {
    expect(
      weatherLabel(
        sample({
          kind: 'storm',
          precipitation: 'rain',
          precipitationIntensity: 0.5,
          lightning: 0.5,
        }),
      ),
    ).toBe('飓风');
  });
});

describe('formatWeatherText', () => {
  it('输出天气名与四舍五入后的风速', () => {
    expect(formatWeatherText('雨', 11.4)).toBe('雨 · 11 m/s');
    expect(formatWeatherText('飓风', 26.6)).toBe('飓风 · 27 m/s');
  });
});

describe('windDegrees', () => {
  it('0 = 北、90 = 东、180 = 南，顺时针', () => {
    expect(windDegrees({ windX: 0, windZ: -1 })).toBeCloseTo(0, 6);
    expect(windDegrees({ windX: 1, windZ: 0 })).toBeCloseTo(90, 6);
    expect(windDegrees({ windX: 0, windZ: 1 })).toBeCloseTo(180, 6);
    expect(windDegrees({ windX: -1, windZ: 0 })).toBeCloseTo(-90, 6);
  });
});
