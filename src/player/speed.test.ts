import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyCameraRoll,
  dampFactor,
  rotateCameraYaw,
  speedFov,
  targetRoll,
} from './speed';

const fovCfg = { baseFov: 60, maxFov: 72, speedForMaxFov: 55 };
const rollCfg = { maxRoll: (8 * Math.PI) / 180, speedForMaxRoll: 18 };

describe('speedFov', () => {
  it('静止为基础 FOV，极速为最大 FOV，超速不超过上限', () => {
    expect(speedFov(0, fovCfg)).toBe(60);
    expect(speedFov(55, fovCfg)).toBe(72);
    expect(speedFov(200, fovCfg)).toBe(72);
  });

  it('中间速度线性插值', () => {
    expect(speedFov(27.5, fovCfg)).toBeCloseTo(66, 6);
  });
});

describe('targetRoll', () => {
  it('侧向速度决定方向与大小并 clamp', () => {
    expect(targetRoll(0, rollCfg)).toBe(0);
    expect(targetRoll(9, rollCfg)).toBeCloseTo(-rollCfg.maxRoll / 2, 6);
    expect(targetRoll(100, rollCfg)).toBeCloseTo(-rollCfg.maxRoll, 6);
    expect(targetRoll(-100, rollCfg)).toBeCloseTo(rollCfg.maxRoll, 6);
  });
});

describe('dampFactor', () => {
  it('dt 越大越接近 1，始终在 [0,1)', () => {
    expect(dampFactor(0, 6)).toBe(0);
    expect(dampFactor(1 / 60, 6)).toBeGreaterThan(0);
    expect(dampFactor(1, 6)).toBeLessThan(1);
  });
});

describe('applyCameraRoll', () => {
  it('替换上一帧 roll，而不是累积', () => {
    const camera = { quaternion: new Quaternion() };
    applyCameraRoll(camera, 0, 0.1);
    const afterFirst = camera.quaternion.clone();
    applyCameraRoll(camera, 0.1, 0.1);
    expect(camera.quaternion.angleTo(afterFirst)).toBeCloseTo(0, 6);
  });

  it('相机已含上一帧 roll 时不累积', () => {
    const axis = new Vector3(0, 0, 1);
    const camera = { quaternion: new Quaternion().setFromAxisAngle(axis, 0.1) };
    applyCameraRoll(camera, 0.1, 0.1);
    const expected = new Quaternion().setFromAxisAngle(axis, 0.1);
    expect(camera.quaternion.angleTo(expected)).toBeCloseTo(0, 6);
  });

  it('相机已有 yaw/pitch 时 roll 绕本地 Z 轴，施加再移除后朝向不变', () => {
    const camera = {
      quaternion: new Quaternion().setFromEuler(new Euler(0.3, 0.8, 0, 'YXZ')),
    };
    const initialQuaternion = camera.quaternion.clone();
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

    applyCameraRoll(camera, 0, 0.2);

    // roll 应绕相机本地 Z 轴，前向保持不变；改成 premultiply（世界 Z 轴）会偏转
    const rolledForward = new Vector3(0, 0, -1).applyQuaternion(
      camera.quaternion,
    );
    expect(rolledForward.angleTo(forward)).toBeCloseTo(0, 6);

    applyCameraRoll(camera, 0.2, 0);

    // 移除符号写反时四元数回不到初始值
    expect(camera.quaternion.angleTo(initialQuaternion)).toBeCloseTo(0, 6);
    const afterForward = new Vector3(0, 0, -1).applyQuaternion(
      camera.quaternion,
    );
    expect(afterForward.angleTo(forward)).toBeCloseTo(0, 6);
  });
});

describe('rotateCameraYaw', () => {
  it('绕世界 Y 轴水平转向，只改 yaw', () => {
    const camera = {
      quaternion: new Quaternion().setFromEuler(new Euler(0.3, 0.8, 0, 'YXZ')),
    };
    rotateCameraYaw(camera, 0.4);
    const euler = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    expect(euler.y).toBeCloseTo(1.2, 6);
    expect(euler.x).toBeCloseTo(0.3, 6);
    expect(euler.z).toBeCloseTo(0, 6);
  });

  it('压坡转弯时保留已施加的 roll', () => {
    const camera = {
      quaternion: new Quaternion().setFromEuler(new Euler(0.2, 0.5, 0, 'YXZ')),
    };
    applyCameraRoll(camera, 0, 0.35);
    const rollBefore = new Euler().setFromQuaternion(
      camera.quaternion,
      'YXZ',
    ).z;
    expect(rollBefore).toBeCloseTo(0.35, 6);

    rotateCameraYaw(camera, 0.6);

    const after = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    // roll 是平滑器的状态，转弯不能把它清零，否则每帧都从 0 重新起步。
    expect(after.z).toBeCloseTo(rollBefore, 6);
    expect(after.y).toBeCloseTo(1.1, 6);
  });
});
