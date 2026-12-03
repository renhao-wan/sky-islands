import { describe, expect, it } from 'vitest';
import { createHeightSampler, smoothstep } from './heightfield';
import { islandSpecForCell } from './cellHash';

describe('smoothstep', () => {
  it('边界与中点取值正确', () => {
    expect(smoothstep(1.0, 0.6, 0)).toBe(1);
    expect(smoothstep(1.0, 0.6, 0.6)).toBe(1);
    expect(smoothstep(1.0, 0.6, 1)).toBe(0);
    expect(smoothstep(1.0, 0.6, 0.8)).toBeCloseTo(0.5, 6);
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

  it('相同参数不同 seed 产生不同地形', () => {
    if (!spec) return;
    const twin = { ...spec, seed: spec.seed ^ 0x9e3779b9 };
    const a = createHeightSampler(spec);
    const b = createHeightSampler(twin);
    const x = spec.centerX + 10;
    const z = spec.centerZ + 10;
    expect(a(x, z)).not.toBe(b(x, z));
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
