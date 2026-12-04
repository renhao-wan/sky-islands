import type { Vector3 } from 'three';

export type ViewMode = 'first' | 'third';

export interface ThirdPersonOffset {
  distance: number;
  height: number;
}

export function nextViewMode(mode: ViewMode): ViewMode {
  return mode === 'third' ? 'first' : 'third';
}

// 第三人称相机放在玩家身后上方。前向只取水平分量，
// 避免向下俯冲时相机跟着钻到玩家脚下甚至地形里。
export function thirdPersonCameraPosition(
  player: Vector3,
  forward: Vector3,
  offset: ThirdPersonOffset,
  target?: Vector3,
): Vector3 {
  const out = target ?? player.clone();
  let fx = forward.x;
  let fz = forward.z;
  const length = Math.hypot(fx, fz);
  if (length < 1e-4) {
    fx = 0;
    fz = -1;
  } else {
    fx /= length;
    fz /= length;
  }
  return out.set(
    player.x - fx * offset.distance,
    player.y + offset.height,
    player.z - fz * offset.distance,
  );
}

export type GroundSampler = (x: number, z: number) => { height: number } | null;
export type CameraBlocker = (x: number, y: number, z: number) => boolean;

/**
 * 第三人称相机沿「玩家 → 理想机位」的连线做地形采样，
 * 遇到会埋进岛面的区段就把相机拉近，保证视线不被山体挡住。
 * isBlocked 用来额外避让树石等散布物；target 可以与 desired 是同一个向量。
 */
export function clampCameraToGround(
  player: Vector3,
  desired: Vector3,
  sampleGround: GroundSampler,
  margin: number,
  target?: Vector3,
  isBlocked?: CameraBlocker,
): Vector3 {
  const endX = desired.x;
  const endY = desired.y;
  const endZ = desired.z;
  const out = target ?? desired.clone();
  const steps = 12;
  let safe = 1;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = player.x + (endX - player.x) * t;
    const y = player.y + (endY - player.y) * t;
    const z = player.z + (endZ - player.z) * t;
    const ground = sampleGround(x, z);
    const blocked = isBlocked ? isBlocked(x, y, z) : false;
    if (blocked || (ground && y < ground.height + margin)) {
      safe = (i - 1) / steps;
      break;
    }
  }

  out.set(
    player.x + (endX - player.x) * safe,
    player.y + (endY - player.y) * safe,
    player.z + (endZ - player.z) * safe,
  );

  const ground = sampleGround(out.x, out.z);
  if (ground && out.y < ground.height + margin) {
    out.y = ground.height + margin;
  }
  return out;
}
