import type { Vector3 } from 'three';

export function integrateVelocity(
  velocity: Vector3,
  accel: Vector3,
  damping: number,
  dt: number,
): void {
  velocity.addScaledVector(accel, dt);
  velocity.multiplyScalar(Math.pow(damping, dt * 60));
}

export function resolveCollision(
  position: Vector3,
  velocity: Vector3,
  terrainHeight: number,
  clearance: number,
  fromAbove = true,
): boolean {
  if (!fromAbove) {
    return false;
  }
  const minY = terrainHeight + clearance;
  if (position.y >= minY) {
    return false;
  }

  position.y = minY;
  if (velocity.y < 0) {
    velocity.y = 0;
  }
  return true;
}
