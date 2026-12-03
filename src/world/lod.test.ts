import { describe, expect, it } from 'vitest';
import { LOD_SEGMENTS, lodForDistance, lodOpacity, selectLod, type LodLevel } from './lod';

const distances = {
  lod0To1: 500,
  lod1To0: 450,
  lod1To2: 1100,
  lod2To1: 990,
};

function step(from: LodLevel, distance: number): LodLevel {
  return selectLod(distance, from, distances);
}

describe('selectLod', () => {
  it('LOD0 在 500 以上切到 LOD1', () => {
    expect(step(0, 499)).toBe(0);
    expect(step(0, 501)).toBe(1);
  });

  it('LOD1 在 450 以下切回 LOD0', () => {
    expect(step(1, 451)).toBe(1);
    expect(step(1, 449)).toBe(0);
  });

  it('LOD1 在 1100 以上切到 LOD2', () => {
    expect(step(1, 1099)).toBe(1);
    expect(step(1, 1101)).toBe(2);
  });

  it('LOD2 在 990 以下切回 LOD1', () => {
    expect(step(2, 991)).toBe(2);
    expect(step(2, 989)).toBe(1);
  });

  it('迟滞区间内保持当前档位', () => {
    expect(step(0, 470)).toBe(0);
    expect(step(1, 470)).toBe(1);
    expect(step(1, 1050)).toBe(1);
    expect(step(2, 1050)).toBe(2);
  });
});

describe('lodForDistance', () => {
  it('按距离返回初始档位', () => {
    expect(lodForDistance(500)).toBe(0);
    expect(lodForDistance(501)).toBe(1);
    expect(lodForDistance(1100)).toBe(1);
    expect(lodForDistance(1101)).toBe(2);
  });
});

describe('lodOpacity', () => {
  it('淡出起点内全不透明', () => {
    expect(lodOpacity(0, 1300, 1500)).toBe(1);
    expect(lodOpacity(1300, 1300, 1500)).toBe(1);
  });

  it('过渡带线性下降', () => {
    expect(lodOpacity(1400, 1300, 1500)).toBeCloseTo(0.5, 6);
  });

  it('淡出终点及以外为 0', () => {
    expect(lodOpacity(1500, 1300, 1500)).toBe(0);
    expect(lodOpacity(1800, 1300, 1500)).toBe(0);
  });
});

describe('LOD_SEGMENTS', () => {
  it('三档细分依次为 128/64/32', () => {
    expect([...LOD_SEGMENTS]).toEqual([128, 64, 32]);
  });
});
