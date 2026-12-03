import { describe, expect, it } from 'vitest';
import {
  createHeightSampler,
  isInsideIsland,
  islandCenter,
  islandRadius,
  sampleHeight,
  smoothstep,
} from './heightfield';
import { islandSpecForCell } from './cellHash';
import { worldConfig } from '../config';

describe('smoothstep', () => {
  it('边界与中点取值正确', () => {
    expect(smoothstep(1.0, 0.6, 0)).toBe(1);
    expect(smoothstep(1.0, 0.6, 0.6)).toBe(1);
    expect(smoothstep(1.0, 0.6, 1)).toBe(0);
    expect(smoothstep(1.0, 0.6, 0.8)).toBeCloseTo(0.5, 6);
  });
});

describe('sampleHeight', () => {
  it('岛心高度为正且不超过振幅', () => {
    const h = sampleHeight(worldConfig.center.x, worldConfig.center.z);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThanOrEqual(worldConfig.amplitude);
  });

  it('岛半径之外高度为 0', () => {
    expect(sampleHeight(worldConfig.radius, 0)).toBe(0);
    expect(sampleHeight(worldConfig.radius * 2, 0)).toBe(0);
    expect(sampleHeight(0, -worldConfig.radius * 3)).toBe(0);
  });

  it('相同坐标得到相同高度', () => {
    expect(sampleHeight(37.5, -12.25)).toBe(sampleHeight(37.5, -12.25));
  });

  it('中心高于接近边缘处', () => {
    const centerHeight = sampleHeight(0, 0);
    const nearEdge = sampleHeight(worldConfig.radius * 0.9, 0);
    expect(centerHeight).toBeGreaterThan(nearEdge);
  });

  it('输出始终非负', () => {
    for (let i = 0; i < 2000; i++) {
      const angle = (i / 2000) * Math.PI * 2;
      const r = (i / 2000) * worldConfig.radius * 1.2;
      expect(sampleHeight(Math.cos(angle) * r, Math.sin(angle) * r)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('isInsideIsland', () => {
  it('岛心在内，半径外不在内', () => {
    expect(isInsideIsland(worldConfig.center.x, worldConfig.center.z)).toBe(true);
    expect(isInsideIsland(worldConfig.center.x + worldConfig.radius, worldConfig.center.z)).toBe(true);
    expect(isInsideIsland(worldConfig.center.x + worldConfig.radius * 1.01, worldConfig.center.z)).toBe(false);
  });
});

describe('岛屿元信息', () => {
  it('半径与岛心来自配置', () => {
    expect(islandRadius()).toBe(worldConfig.radius);
    expect(islandCenter()).toEqual(worldConfig.center);
  });
});

describe('createHeightSampler', () => {
  const spec = islandSpecForCell(0, 0);

  it('出生岛 spec 存在', () => {
    expect(spec).not.toBeNull();
  });

  it('岛心高度为正且不超过振幅', () => {
    if (!spec) return;
    const sampler = createHeightSampler(spec);
    const h = sampler(spec.centerX, spec.centerZ);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThanOrEqual(spec.amplitude);
  });

  it('半径外返回 0', () => {
    if (!spec) return;
    const sampler = createHeightSampler(spec);
    expect(sampler(spec.centerX + spec.radius, spec.centerZ)).toBe(0);
    expect(sampler(spec.centerX + spec.radius * 2, spec.centerZ)).toBe(0);
  });

  it('同一 spec 与坐标结果确定', () => {
    if (!spec) return;
    const a = createHeightSampler(spec);
    const b = createHeightSampler(spec);
    expect(a(spec.centerX + 10, spec.centerZ + 5)).toBe(
      b(spec.centerX + 10, spec.centerZ + 5),
    );
  });

  it('不同岛屿产生不同地形', () => {
    const other = islandSpecForCell(1, 0);
    expect(other).not.toBeNull();
    if (!spec || !other) return;
    const a = createHeightSampler(spec);
    const b = createHeightSampler(other);
    expect(a(spec.centerX, spec.centerZ)).not.toBe(b(other.centerX, other.centerZ));
    expect(a(spec.centerX + 10, spec.centerZ + 10)).not.toBe(
      b(other.centerX + 10, other.centerZ + 10),
    );
  });
});
