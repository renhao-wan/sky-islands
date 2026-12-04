import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  clampCameraToGround,
  nextViewMode,
  thirdPersonCameraOffset,
  thirdPersonPitchOffset,
} from './viewMode';

describe('nextViewMode', () => {
  it('在第三人称与第一人称之间往返', () => {
    expect(nextViewMode('third')).toBe('first');
    expect(nextViewMode('first')).toBe('third');
  });
});

describe('thirdPersonCameraOffset', () => {
  it('机位沿视线反向后退，距离保持不变', () => {
    const quaternion = new Quaternion().setFromEuler(
      new Euler(0.7, 0.9, 0, 'YXZ'),
    );
    const offset = thirdPersonCameraOffset(quaternion, 12);
    const forward = new Vector3(0, 0, -1).applyQuaternion(quaternion);
    expect(offset.clone().normalize().dot(forward)).toBeCloseTo(-1, 5);
    expect(offset.length()).toBeCloseTo(12, 5);
  });

  it('抬高的相机压出俯角后，机身仍固定在画面正中', () => {
    const height = 2.2;
    const distance = 12;
    const pitch = thirdPersonPitchOffset({ distance, height });
    const quaternion = new Quaternion().setFromEuler(
      new Euler(pitch, 1.1, 0, 'YXZ'),
    );
    const offset = thirdPersonCameraOffset(quaternion, distance);
    // 玩家相对相机的局部坐标 = -offset，俯仰方向应正好归零。
    const local = offset
      .clone()
      .negate()
      .applyQuaternion(quaternion.clone().invert());
    expect(local.x).toBeCloseTo(0, 5);
    expect(local.y).toBeCloseTo(0, 5);
    expect(local.z).toBeCloseTo(-distance, 5);
    // 相机确实在机身之上，看到的是机翼上表面。
    expect(offset.y).toBeGreaterThan(1);
  });

  it('复用传入的目标向量', () => {
    const target = new Vector3(99, 99, 99);
    const result = thirdPersonCameraOffset(new Quaternion(), 12, target);
    expect(result).toBe(target);
    expect(result.z).toBeCloseTo(12, 5);
  });
});

describe('thirdPersonPitchOffset', () => {
  it('高度为 0 时不压低视线', () => {
    expect(thirdPersonPitchOffset({ distance: 12, height: 0 })).toBe(0);
  });

  it('抬高多少就下压多少，视线正好穿过机身', () => {
    const offset = thirdPersonPitchOffset({ distance: 12, height: 2.2 });
    expect(offset).toBeCloseTo(-Math.atan2(2.2, 12), 6);
    expect(offset).toBeLessThan(0);
  });

  it('抬高量与距离相等时是 45 度俯视', () => {
    expect(thirdPersonPitchOffset({ distance: 10, height: 10 })).toBeCloseTo(
      -Math.PI / 4,
      6,
    );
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
