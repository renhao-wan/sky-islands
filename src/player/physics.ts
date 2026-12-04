import type { Vector3 } from 'three';
import type { GroundHit } from '../world/World';

export interface IslandCollisionOptions {
  clearance: number;
  // 允许一帧内被抬升多少米仍视为「顺着坡爬升」，超过则视为撞上侧壁。
  stepTolerance: number;
  // 推回岛外时在轮廓半径上多留的余量。
  pushMargin: number;
  // 玩家低于岛顶多少米以内才算撞到岛体；更深处是从岛底飞过，不参与碰撞。
  pushDepth: number;
}

export type IslandCollisionResult = 'none' | 'land' | 'push';

/**
 * 树、灌木、岩石这类散布物的近似碰撞体：一根竖直圆柱。
 * 高度场只有地面，没有这些物体的体积，所以单独做水平推出。
 * x/z 是世界坐标，bottom/top 是圆柱上下沿的世界高度。
 */
export interface Obstacle {
  x: number;
  z: number;
  radius: number;
  bottom: number;
  top: number;
}

/**
 * 把玩家从障碍圆柱里沿径向推到边缘，并消掉朝向圆柱内部的径向速度。
 * 切向速度保留，滑翔掠过树冠时会顺着树边滑走而不是急停。
 */
export function resolveObstacleCollision(
  position: Vector3,
  velocity: Vector3,
  obstacle: Obstacle,
  clearance: number,
): boolean {
  // 玩家整体高于障碍顶部或低于底部时不算相交。
  if (position.y - clearance > obstacle.top || position.y + clearance < obstacle.bottom) {
    return false;
  }

  const dx = position.x - obstacle.x;
  const dz = position.z - obstacle.z;
  const radius = obstacle.radius;
  const distanceSq = dx * dx + dz * dz;
  if (distanceSq >= radius * radius) {
    return false;
  }

  const distance = Math.sqrt(distanceSq);
  let nx = 1;
  let nz = 0;
  if (distance > 1e-4) {
    nx = dx / distance;
    nz = dz / distance;
  }

  position.x = obstacle.x + nx * radius;
  position.z = obstacle.z + nz * radius;

  const radial = velocity.x * nx + velocity.z * nz;
  if (radial < 0) {
    velocity.x -= nx * radial;
    velocity.z -= nz * radial;
  }
  return true;
}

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

/**
 * 高度场只有顶面，岛体侧面是悬崖。直接从岛外水平切入轮廓时，
 * 旧逻辑会把玩家瞬移到岛顶；这里改为沿径向推回轮廓边缘。
 * 从岛下方飞过（低于 pushDepth）时不参与碰撞。
 */
export function resolveIslandCollision(
  position: Vector3,
  velocity: Vector3,
  previousGround: GroundHit | null,
  previousY: number,
  ground: GroundHit,
  options: IslandCollisionOptions,
): IslandCollisionResult {
  const minY = ground.height + options.clearance;
  if (position.y >= minY) {
    return 'none';
  }

  const fromAbove =
    (previousGround !== null && previousY >= previousGround.height + options.clearance) ||
    previousY >= minY - options.stepTolerance;

  if (fromAbove) {
    resolveCollision(position, velocity, ground.height, options.clearance);
    return 'land';
  }

  if (position.y < ground.height - options.pushDepth) {
    return 'none';
  }

  let dx = position.x - ground.centerX;
  let dz = position.z - ground.centerZ;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-4) {
    dx = 1;
    dz = 0;
  } else {
    dx /= distance;
    dz /= distance;
  }
  const targetRadius = ground.contourRadius + options.pushMargin;
  position.x = ground.centerX + dx * targetRadius;
  position.z = ground.centerZ + dz * targetRadius;
  return 'push';
}
