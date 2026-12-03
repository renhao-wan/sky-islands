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

export function applyCameraRoll(
  camera: Pick<Camera, 'quaternion'>,
  previousRoll: number,
  nextRoll: number,
  orientationChanged: boolean,
): number {
  if (!orientationChanged && previousRoll !== 0) {
    camera.quaternion.multiply(
      rollQuat.setFromAxisAngle(ROLL_AXIS, -previousRoll),
    );
  }
  if (nextRoll !== 0) {
    camera.quaternion.multiply(rollQuat.setFromAxisAngle(ROLL_AXIS, nextRoll));
  }
  return nextRoll;
}
