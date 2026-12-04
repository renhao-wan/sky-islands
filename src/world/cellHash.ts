import { worldConfig } from '../config';
import { mulberry32 } from './noise';

export interface IslandSpec {
  cellX: number;
  cellZ: number;
  seed: number;
  centerX: number;
  centerZ: number;
  radius: number;
  amplitude: number;
  /** 整座岛的海拔偏移，让岛群高低错落而不是浮在同一水平线上。 */
  baseY: number;
}

export interface Cell {
  cellX: number;
  cellZ: number;
}

export function cellSeed(cellX: number, cellZ: number): number {
  let h = worldConfig.seed | 0;
  h = Math.imul(h ^ cellX, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h ^ cellZ, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return h >>> 0;
}

export function islandSpecForCell(cellX: number, cellZ: number): IslandSpec | null {
  const seed = cellSeed(cellX, cellZ);
  const rand = mulberry32(seed);
  const existsRoll = rand();
  const radiusRoll = rand();
  const heightRoll = rand();
  const offsetXRoll = rand();
  const offsetZRoll = rand();
  const baseYRoll = rand();

  const forced = cellX === 0 && cellZ === 0;
  if (!forced && existsRoll >= worldConfig.islandChance) {
    return null;
  }

  const radius =
    worldConfig.radiusMin + radiusRoll * (worldConfig.radiusMax - worldConfig.radiusMin);
  const heightScale =
    worldConfig.heightScaleMin +
    heightRoll * (worldConfig.heightScaleMax - worldConfig.heightScaleMin);
  const offsetRange = (worldConfig.cellSize - worldConfig.radiusMax) / 2;
  const centerX =
    cellX * worldConfig.cellSize +
    worldConfig.cellSize / 2 +
    (offsetXRoll - 0.5) * 2 * offsetRange;
  const centerZ =
    cellZ * worldConfig.cellSize +
    worldConfig.cellSize / 2 +
    (offsetZRoll - 0.5) * 2 * offsetRange;
  // 出生岛钉在 0，其余岛按种子在范围内错落。
  const baseY = forced
    ? 0
    : worldConfig.islandBaseYMin +
      baseYRoll * (worldConfig.islandBaseYMax - worldConfig.islandBaseYMin);

  return {
    cellX,
    cellZ,
    seed,
    centerX,
    centerZ,
    radius,
    amplitude: worldConfig.amplitudeBase * heightScale,
    baseY,
  };
}

export function cellsAround(cellX: number, cellZ: number, radiusInCells: number): Cell[] {
  const cells: Cell[] = [];
  for (let dz = -radiusInCells; dz <= radiusInCells; dz++) {
    for (let dx = -radiusInCells; dx <= radiusInCells; dx++) {
      cells.push({ cellX: cellX + dx, cellZ: cellZ + dz });
    }
  }
  return cells;
}
