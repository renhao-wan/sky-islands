import { worldWrapConfig } from '../config';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 纵向循环：玩家从云海下方继续下坠到 bottom 以下时，整体抬回 top。
 * 只改位置不改速度，俯冲攒下的动能原样保留。瞬移本身由全屏云雾遮住，
 * 返回 true 表示这一帧发生了循环，调用方据此触发云雾过渡。
 */
export function applyVerticalWrap(position: Vec3): boolean {
  const { bottom, top } = worldWrapConfig;
  if (position.y >= bottom) {
    return false;
  }
  position.y += top - bottom;
  return true;
}
