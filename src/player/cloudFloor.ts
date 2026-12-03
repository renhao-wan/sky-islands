import { cloudFloorConfig } from '../config';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 云海软地板：接近云海顶面时逐渐抬升并减速，低于顶面时夹住。
 * 修改传入的 position / velocity。
 */
export function applyCloudFloor(position: Vec3, velocity: Vec3, dt: number): void {
  const cfg = cloudFloorConfig;
  const influenceTop = cfg.topY + cfg.influenceHeight;
  if (position.y >= influenceTop) {
    return;
  }

  const depth = Math.min(influenceTop - position.y, cfg.influenceHeight);
  const strength = depth / cfg.influenceHeight;
  velocity.y += cfg.pushAccel * strength * dt;

  const damping = Math.pow(cfg.horizontalDamping, dt * 60);
  velocity.x *= damping;
  velocity.z *= damping;

  if (position.y < cfg.topY) {
    position.y = cfg.topY;
    if (velocity.y < 0) {
      velocity.y = 0;
    }
  }
}
