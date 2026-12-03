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
