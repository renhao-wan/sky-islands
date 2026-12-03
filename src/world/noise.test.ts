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
