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
    let anyPitch = false;
    let anyBank = false;
    for (let i = 0; i < 200; i++) {
      const offset = turbulenceOffset(i * 0.05, 1);
      expect(Math.abs(offset.pitch)).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(Math.abs(offset.bank)).toBeLessThanOrEqual(0.06 + 1e-9);
      if (offset.pitch !== 0) {
        anyPitch = true;
      }
      if (offset.bank !== 0) {
        anyBank = true;
      }
    }
    expect(anyPitch).toBe(true);
    expect(anyBank).toBe(true);
    const sampleOffset = turbulenceOffset(1.7, 1);
    expect(Math.abs(sampleOffset.pitch) + Math.abs(sampleOffset.bank)).toBeGreaterThan(
      1e-4,
    );
    expect(sampleOffset.pitch).not.toBe(0);
    expect(sampleOffset.bank).not.toBe(0);
  });

  it('偏移随时间变化，不是常量', () => {
    expect(turbulenceOffset(0, 1).pitch).not.toBe(turbulenceOffset(5, 1).pitch);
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
