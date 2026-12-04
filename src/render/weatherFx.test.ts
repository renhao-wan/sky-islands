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
