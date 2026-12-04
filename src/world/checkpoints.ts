export interface CheckpointRing {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** 环面法线（水平方向），玩家沿该方向穿越环心时触发。 */
  nx: number;
  nz: number;
}

export interface CheckpointSite {
  position: { x: number; y: number; z: number };
}

export interface CheckpointRouteConfig {
  radius: number;
  /** 环心比两端较高的岛顶再高多少米。 */
  heightAbove: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 相邻两座灯塔之间架一个环，形成一条绕岛飞行的闭环航线。
 * 环心取两点的水平中点，高度取两端岛顶较高者再抬高，避免环埋进山体。
 */
export function buildCheckpointRoute(
  sites: readonly CheckpointSite[],
  config: CheckpointRouteConfig,
): CheckpointRing[] {
  if (sites.length < 2) {
    return [];
  }
  const rings: CheckpointRing[] = [];
  for (let i = 0; i < sites.length; i++) {
    const from = sites[i].position;
    const to = sites[(i + 1) % sites.length].position;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-3) {
      continue;
    }
    rings.push({
      x: (from.x + to.x) / 2,
      y: Math.max(from.y, to.y) + config.heightAbove,
      z: (from.z + to.z) / 2,
      radius: config.radius,
      nx: dx / length,
      nz: dz / length,
    });
  }
  return rings;
}

/**
 * 判断这一帧的位移线段是否穿过了环。
 * 先找线段与环平面的交点，再确认交点到环心在环面内的距离小于半径。
 */
export function crossedRing(
  previous: Vec3,
  next: Vec3,
  ring: CheckpointRing,
): boolean {
  const d0 =
    (previous.x - ring.x) * ring.nx + (previous.z - ring.z) * ring.nz;
  const d1 = (next.x - ring.x) * ring.nx + (next.z - ring.z) * ring.nz;
  // 同侧（或恰好都在平面上）不算穿越。
  if (d0 === d1 || d0 * d1 > 0) {
    return false;
  }
  const t = d0 / (d0 - d1);
  const x = previous.x + (next.x - previous.x) * t;
  const y = previous.y + (next.y - previous.y) * t;
  const z = previous.z + (next.z - previous.z) * t;
  const dx = x - ring.x;
  const dy = y - ring.y;
  const dz = z - ring.z;
  // 交点已经在环平面上，三维距离就是环面内的距离。
  return dx * dx + dy * dy + dz * dz <= ring.radius * ring.radius;
}
