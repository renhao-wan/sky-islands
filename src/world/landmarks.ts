import { islandSpecForCell, type IslandSpec } from './cellHash';
import { createHeightSampler } from './heightfield';
import { mulberry32 } from './noise';

export type LandmarkKind = 'lighthouse' | 'ring';

export interface LandmarkSpec {
  cellX: number;
  cellZ: number;
  kind: LandmarkKind;
  x: number;
  y: number;
  z: number;
  /** 飞行环的水平法线；信标塔没有朝向，两个分量都为 0。 */
  nx: number;
  nz: number;
}

/** 出生区留给主线灯塔与航线，不叠加装饰地标。 */
const CORE_CELL_RADIUS = 3;
/** 单个 cell 出现地标的概率。 */
const LANDMARK_CHANCE = 0.28;
/** 出现地标时是信标塔（而非飞行环）的比例。 */
const LIGHTHOUSE_SHARE = 0.28;
const RING_HEIGHT_ABOVE_ISLAND = 70;

function highestPoint(spec: IslandSpec): { x: number; y: number; z: number } {
  const sampler = createHeightSampler(spec);
  const ring = spec.radius * 0.35;
  let best = {
    x: spec.centerX,
    y: sampler(spec.centerX, spec.centerZ),
    z: spec.centerZ,
  };
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = spec.centerX + Math.cos(angle) * ring;
    const z = spec.centerZ + Math.sin(angle) * ring;
    const y = sampler(x, z);
    if (y > best.y) {
      best = { x, y, z };
    }
  }
  return best;
}

/**
 * 按 cell 确定性生成装饰地标：每座岛有概率立一座信标塔或架一个飞行环。
 * 与主线灯塔/航线不同，它不参与任务进度，只负责让远处一直有可看、可钻的内容。
 */
export function landmarksForCell(
  cellX: number,
  cellZ: number,
): LandmarkSpec | null {
  if (
    Math.abs(cellX) <= CORE_CELL_RADIUS &&
    Math.abs(cellZ) <= CORE_CELL_RADIUS
  ) {
    return null;
  }
  const spec = islandSpecForCell(cellX, cellZ);
  if (!spec) {
    return null;
  }
  const rand = mulberry32(spec.seed ^ 0x7f4a7c15);
  const roll = rand();
  if (roll >= LANDMARK_CHANCE) {
    return null;
  }

  const top = highestPoint(spec);
  if (roll < LANDMARK_CHANCE * LIGHTHOUSE_SHARE) {
    return {
      cellX,
      cellZ,
      kind: 'lighthouse',
      x: top.x,
      y: top.y,
      z: top.z,
      nx: 0,
      nz: 0,
    };
  }

  const angle = rand() * Math.PI * 2;
  return {
    cellX,
    cellZ,
    kind: 'ring',
    x: top.x,
    y: top.y + RING_HEIGHT_ABOVE_ISLAND,
    z: top.z,
    nx: Math.cos(angle),
    nz: Math.sin(angle),
  };
}
