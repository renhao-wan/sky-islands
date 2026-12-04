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
