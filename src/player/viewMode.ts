import { Vector3, type Quaternion } from 'three';

export type ViewMode = 'first' | 'third';

export interface ThirdPersonOffset {
  /** 相机沿视线后退的距离。 */
  distance: number;
  /** 相机沿自身上方向抬高的距离，决定玩家在画面中偏低多少。 */
  height: number;
}

export function nextViewMode(mode: ViewMode): ViewMode {
  return mode === 'third' ? 'first' : 'third';
}

/**
 * 第三人称相机抬高后，视线需要下压的俯角（弧度，负值表示向下看）。
 * 抬高多少就下压多少，视线正好穿过机身，机身留在画面正中，
 * 同时相机处在机翼上方，看到的是翼面上表面。
 */
export function thirdPersonPitchOffset(offset: ThirdPersonOffset): number {
  if (offset.height === 0) return 0;
  return -Math.atan2(offset.height, offset.distance);
}

/**
 * 第三人称相机机位：沿视线反向后退。
 * 抬高量已由 thirdPersonPitchOffset 体现在视线俯角里，
 * 机位不再额外上移，视线因此恰好穿过机身，玩家固定在画面正中。
 */
export function thirdPersonCameraOffset(
  cameraQuaternion: Quaternion,
  distance: number,
  target?: Vector3,
): Vector3 {
  const out = target ?? new Vector3();
  return out.set(0, 0, distance).applyQuaternion(cameraQuaternion);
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
