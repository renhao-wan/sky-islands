import { Quaternion, Vector3, type Camera } from 'three';

export interface FovConfig {
  baseFov: number;
  maxFov: number;
  speedForMaxFov: number;
}

export interface RollConfig {
  maxRoll: number;
  speedForMaxRoll: number;
}

export function speedFov(speed: number, cfg: FovConfig): number {
  const t = Math.min(1, Math.max(0, speed / cfg.speedForMaxFov));
  return cfg.baseFov + (cfg.maxFov - cfg.baseFov) * t;
}

export function targetRoll(sideSpeed: number, cfg: RollConfig): number {
  const t = Math.min(1, Math.max(-1, sideSpeed / cfg.speedForMaxRoll));
  const roll = -t * cfg.maxRoll;
  // t === 0 时 -0 会让 Object.is 与 +0 不相等，归一到 0
  return roll === 0 ? 0 : roll;
}

export function dampFactor(dt: number, k: number): number {
  return 1 - Math.exp(-k * dt);
}

const ROLL_AXIS = new Vector3(0, 0, 1);
const rollQuat = new Quaternion();
const YAW_AXIS = new Vector3(0, 1, 0);
const yawQuat = new Quaternion();

/**
 * 绕世界 Y 轴转动相机。用四元数预乘而不是 YXZ 欧拉分解后再把 z 归零，
 * 已施加的 roll 因此原样保留——roll 平滑器的状态不能在转弯时被重置。
 */
export function rotateCameraYaw(
  camera: Pick<Camera, 'quaternion'>,
  radians: number,
): void {
  camera.quaternion.premultiply(yawQuat.setFromAxisAngle(YAW_AXIS, radians));
}

export function applyCameraRoll(
  camera: Pick<Camera, 'quaternion'>,
  previousRoll: number,
  nextRoll: number,
): number {
  if (previousRoll !== 0) {
    camera.quaternion.multiply(
      rollQuat.setFromAxisAngle(ROLL_AXIS, -previousRoll),
    );
  }
  if (nextRoll !== 0) {
    camera.quaternion.multiply(rollQuat.setFromAxisAngle(ROLL_AXIS, nextRoll));
  }
  return nextRoll;
}
