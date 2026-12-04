import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { nextViewMode, thirdPersonCameraPosition } from './viewMode';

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
