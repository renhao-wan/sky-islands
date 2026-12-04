import { worldWrapConfig } from '../config';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 纵向循环：玩家从云海下方继续下坠到 bottom 以下时，整体抬回 top。
 * 只改位置不改速度，俯冲攒下的动能原样保留；瞬移点藏在云海内部，
 * 视觉上像是穿出云层后从高空重新落下来。
 */
export function applyVerticalWrap(position: Vec3): void {
  const { bottom, top } = worldWrapConfig;
  if (position.y >= bottom) {
    return;
  }
  position.y += top - bottom;
}
