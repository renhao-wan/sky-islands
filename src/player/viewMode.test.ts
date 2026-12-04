import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { clampCameraToGround, nextViewMode, thirdPersonCameraPosition } from './viewMode';

describe('nextViewMode', () => {
  it('在第三人称与第一人称之间往返', () => {
    expect(nextViewMode('third')).toBe('first');
    expect(nextViewMode('first')).toBe('third');
  });
});

describe('thirdPersonCameraPosition', () => {
  const offset = { distance: 12, height: 4 };

  it('相机位于玩家身后与上方', () => {
    const player = new Vector3(10, 50, 20);
    const forward = new Vector3(0, 0, -1);
    const camera = thirdPersonCameraPosition(player, forward, offset);
    expect(camera.x).toBeCloseTo(10, 5);
    expect(camera.y).toBeCloseTo(54, 5);
    expect(camera.z).toBeCloseTo(32, 5);
  });

  it('俯仰时只取前向的水平分量', () => {
    const player = new Vector3(0, 100, 0);
    const forward = new Vector3(0, -1, -1).normalize();
    const camera = thirdPersonCameraPosition(player, forward, offset);
    // 水平分量归一化后是 (0, -1)，相机因此被推到玩家身后 +z 方向。
    expect(camera.x).toBeCloseTo(0, 5);
    expect(camera.y).toBeCloseTo(104, 5);
    expect(camera.z).toBeCloseTo(12, 5);
  });

  it('前向几乎垂直时回退到默认朝向', () => {
    const player = new Vector3(0, 0, 0);
    const forward = new Vector3(0, -1, 0);
    const camera = thirdPersonCameraPosition(player, forward, offset);
    expect(camera.z).toBeCloseTo(12, 5);
  });

  it('复用传入的目标向量', () => {
    const target = new Vector3(99, 99, 99);
    const result = thirdPersonCameraPosition(
      new Vector3(0, 0, 0),
      new Vector3(0, 0, -1),
      offset,
      target,
    );
    expect(result).toBe(target);
  });
});

describe('clampCameraToGround', () => {
  it('没有遮挡时保持理想机位', () => {
    const camera = clampCameraToGround(
      new Vector3(0, 100, 0),
      new Vector3(0, 104, 12),
      () => null,
      0.9,
    );
    expect(camera.x).toBeCloseTo(0, 5);
    expect(camera.y).toBeCloseTo(104, 5);
    expect(camera.z).toBeCloseTo(12, 5);
  });

  it('连线被山体挡住时把相机拉近', () => {
    const groundAtWall = (_x: number, z: number) => (z >= 5 && z <= 7 ? { height: 20 } : null);
    const camera = clampCameraToGround(
      new Vector3(0, 10, 0),
      new Vector3(0, 14, 12),
      groundAtWall,
      0.9,
    );
    expect(camera.z).toBeLessThan(7);
    expect(camera.z).toBeGreaterThan(0);
  });

  it('目标与理想机位是同一向量时不会自我覆盖', () => {
    const desired = new Vector3(0, 104, 12);
    const camera = clampCameraToGround(
      new Vector3(0, 100, 0),
      desired,
      () => null,
      0.9,
      desired,
    );
    expect(camera).toBe(desired);
    expect(camera.y).toBeCloseTo(104, 5);
    expect(camera.z).toBeCloseTo(12, 5);
  });

  it('落点仍在地面以下时抬到地面之上', () => {
    const camera = clampCameraToGround(
      new Vector3(0, 10, 0),
      new Vector3(0, 8, 12),
      () => ({ height: 10 }),
      0.9,
    );
    expect(camera.y).toBeCloseTo(10.9, 5);
  });

  it('连线被树石挡住时同样把相机拉近', () => {
    const camera = clampCameraToGround(
      new Vector3(0, 10, 0),
      new Vector3(0, 14, 12),
      () => null,
      0.9,
      undefined,
      (_x, _y, z) => z >= 5 && z <= 7,
    );
    expect(camera.z).toBeLessThan(7);
    expect(camera.z).toBeGreaterThan(0);
  });
});
