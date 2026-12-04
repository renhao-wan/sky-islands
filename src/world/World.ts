import { Group, Vector3, type Scene } from 'three';
import { cellsAround, islandSpecForCell } from './cellHash';
import { islandContourScale } from './contour';
import { createHeightSampler } from './heightfield';
import {
  createIslandInstance,
  disposeIsland,
  setIslandLod,
  setIslandOpacity,
  type IslandInstance,
} from './IslandChunk';
import { lodForDistance, lodOpacity, selectLod, type LodLevel } from './lod';
import { createScatterForIsland } from './scatter';
import { playerConfig, renderConfig, worldConfig } from '../config';

export function cellKey(cellX: number, cellZ: number): string {
  return `${cellX},${cellZ}`;
}

export function shouldActivate(distance: number): boolean {
  return distance <= worldConfig.activateRange;
}

export function shouldDeactivate(distance: number): boolean {
  return distance > worldConfig.deactivateRange;
}

// 树石只在细网格上挂载：LOD 的 1100/990 迟滞同时提供了挂载/卸载的迟滞，
// 避免在阈值附近抖动反复重建实例，也避免树石按解析高度落在 32 段粗网格上。
export function shouldScatter(distance: number, lod: LodLevel): boolean {
  return distance <= renderConfig.scatter.maxDistance && lod < 2;
}

export interface GroundHit {
  height: number;
  centerX: number;
  centerZ: number;
  contourRadius: number;
}

export class World {
  private readonly root = new Group();
  private readonly instances = new Map<string, IslandInstance>();
  private scheduleTimer = 0;

  constructor(scene: Scene) {
    scene.add(this.root);
  }

  update(dt: number, playerPosition: Vector3): void {
    this.scheduleTimer += dt;
    if (this.scheduleTimer >= worldConfig.scheduleInterval) {
      this.scheduleTimer = 0;
      this.reschedule(playerPosition);
    }

    for (const instance of this.instances.values()) {
      const distance = Math.hypot(
        instance.spec.centerX - playerPosition.x,
        instance.spec.centerZ - playerPosition.z,
      );
      const nextLod = selectLod(distance, instance.lod, worldConfig.lodDistances);
      if (nextLod !== instance.lod) {
        setIslandLod(instance, nextLod);
      }
      const wantsScatter = shouldScatter(distance, instance.lod);
      if (wantsScatter && !instance.scatter) {
        instance.scatter = createScatterForIsland(instance.spec);
        instance.mesh.add(instance.scatter.group);
      } else if (!wantsScatter && instance.scatter) {
        instance.scatter.dispose();
        instance.scatter = null;
      }
      setIslandOpacity(
        instance,
        lodOpacity(distance, worldConfig.fadeStart, worldConfig.fadeEnd),
      );
    }
  }

  sampleGround(x: number, z: number): GroundHit | null {
    let best: GroundHit | null = null;
    for (const instance of this.instances.values()) {
      const dx = x - instance.spec.centerX;
      const dz = z - instance.spec.centerZ;
      // 与地形顶点一致：顶点按 (cos(angle), sin(angle)) 放置，因此这里用 atan2(dz, dx)。
      const contourRadius =
        instance.spec.radius * islandContourScale(instance.spec, Math.atan2(dz, dx));
      if (Math.hypot(dx, dz) > contourRadius) {
        continue;
      }
      const height = instance.sampler(x, z);
      if (best === null || height > best.height) {
        best = {
          height,
          centerX: instance.spec.centerX,
          centerZ: instance.spec.centerZ,
          contourRadius,
        };
      }
    }
    return best;
  }

  spawnPoint(): Vector3 {
    const spec = islandSpecForCell(0, 0);
    if (!spec) {
      throw new Error('出生岛不存在');
    }
    const sampler = createHeightSampler(spec);
    return new Vector3(
      spec.centerX,
      sampler(spec.centerX, spec.centerZ) + playerConfig.spawnOffsetY,
      spec.centerZ + spec.radius * 1.6,
    );
  }

  spawnLookTarget(): Vector3 {
    const spec = islandSpecForCell(0, 0);
    if (!spec) {
      throw new Error('出生岛不存在');
    }
    const sampler = createHeightSampler(spec);
    return new Vector3(spec.centerX, sampler(spec.centerX, spec.centerZ), spec.centerZ);
  }

  get activeCount(): number {
    return this.instances.size;
  }

  dispose(): void {
    for (const instance of this.instances.values()) {
      instance.scatter?.dispose();
      instance.scatter = null;
      disposeIsland(instance);
    }
    this.instances.clear();
    this.root.removeFromParent();
  }

  private reschedule(playerPosition: Vector3): void {
    const cellX = Math.floor(playerPosition.x / worldConfig.cellSize);
    const cellZ = Math.floor(playerPosition.z / worldConfig.cellSize);
    const radiusInCells = Math.ceil(
      (worldConfig.activateRange + worldConfig.radiusMax) / worldConfig.cellSize,
    );

    for (const cell of cellsAround(cellX, cellZ, radiusInCells)) {
      const spec = islandSpecForCell(cell.cellX, cell.cellZ);
      if (!spec) {
        continue;
      }
      const key = cellKey(cell.cellX, cell.cellZ);
      if (this.instances.has(key)) {
        continue;
      }
      const distance = Math.hypot(
        spec.centerX - playerPosition.x,
        spec.centerZ - playerPosition.z,
      );
      if (shouldActivate(distance)) {
        const initialLod = lodForDistance(distance);
        const instance = createIslandInstance(spec, initialLod);
        instance.mesh.position.set(spec.centerX, 0, spec.centerZ);
        this.root.add(instance.mesh);
        this.instances.set(key, instance);
      }
    }

    for (const [key, instance] of this.instances) {
      const distance = Math.hypot(
        instance.spec.centerX - playerPosition.x,
        instance.spec.centerZ - playerPosition.z,
      );
      if (shouldDeactivate(distance)) {
        instance.scatter?.dispose();
        instance.scatter = null;
        disposeIsland(instance);
        this.instances.delete(key);
      }
    }
  }
}
