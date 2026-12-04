import type { Quaternion, Vector3 } from 'three';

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
 * 轨道式第三人称机位：沿相机视线反向后退，再沿相机自身 up 抬高一点。
 * 位置由相机四元数反推，所以无论抬头还是低头，玩家在屏幕上的位置都固定，
 * 不会因为视线转动而漂到画面底部甚至出画。
 */
export function thirdPersonCameraPosition(
  player: Vector3,
  cameraQuaternion: Quaternion,
  offset: ThirdPersonOffset,
  target?: Vector3,
): Vector3 {
  const out = target ?? player.clone();
  return out
    .set(0, offset.height, offset.distance)
    .applyQuaternion(cameraQuaternion)
    .add(player);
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
