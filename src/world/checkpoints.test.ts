import { describe, expect, it } from 'vitest';
import {
  buildCheckpointRoute,
  crossedRing,
  type CheckpointRing,
} from './checkpoints';

const sitePositions = [
  { position: { x: -300, y: 60, z: 0 } },
  { position: { x: 0, y: 80, z: -300 } },
  { position: { x: 300, y: 50, z: 0 } },
];

const ring: CheckpointRing = {
  x: 0,
  y: 100,
  z: -150,
  radius: 18,
  nx: 1,
  nz: 0,
};

describe('buildCheckpointRoute', () => {
  it('相邻灯塔之间各生成一个环，并首尾相连', () => {
    const rings = buildCheckpointRoute(sitePositions, {
      radius: 18,
      heightAbove: 40,
    });
    expect(rings).toHaveLength(3);
    for (const item of rings) {
      expect(item.radius).toBe(18);
    }
  });

  it('环心高于两端岛顶，法线沿航线方向', () => {
    const rings = buildCheckpointRoute(sitePositions, {
      radius: 18,
      heightAbove: 40,
    });
    expect(rings[0].y).toBe(120);
    expect(rings[0].x).toBeCloseTo(-150);
    expect(rings[0].z).toBeCloseTo(-150);
    expect(Math.hypot(rings[0].nx, rings[0].nz)).toBeCloseTo(1);
  });

  it('少于两个点时没有航线', () => {
    expect(
      buildCheckpointRoute([sitePositions[0]], { radius: 18, heightAbove: 40 }),
    ).toEqual([]);
  });
});

describe('crossedRing', () => {
  it('穿过环心算命中', () => {
    expect(
      crossedRing(
        { x: -30, y: 100, z: -150 },
        { x: 30, y: 100, z: -150 },
        ring,
      ),
    ).toBe(true);
  });

  it('穿过环外空间不算命中', () => {
    expect(
      crossedRing(
        { x: -30, y: 100, z: -190 },
        { x: 30, y: 100, z: -190 },
        ring,
      ),
    ).toBe(false);
  });

  it('起点与终点在同一侧不算命中', () => {
    expect(
      crossedRing(
        { x: -80, y: 100, z: -150 },
        { x: -40, y: 100, z: -150 },
        ring,
      ),
    ).toBe(false);
  });

  it('高速掠过时用线段插值判断，不会漏检', () => {
    // 一帧飞了 120 米，两端都在环外很远，但线段确实穿过了环心。
    expect(
      crossedRing(
        { x: -60, y: 100, z: -150 },
        { x: 60, y: 100, z: -150 },
        ring,
      ),
    ).toBe(true);
  });

  it('高度不在环内不算命中', () => {
    expect(
      crossedRing(
        { x: -30, y: 150, z: -150 },
        { x: 30, y: 150, z: -150 },
        ring,
      ),
    ).toBe(false);
  });
});
