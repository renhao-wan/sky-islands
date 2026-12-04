import {
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  TorusGeometry,
  Vector3,
  type Scene,
} from 'three';
import { checkpointConfig, worldConfig } from '../config';
import {
  createLighthouseVisual,
  type LighthouseVisual,
} from '../lighthouse/lighthouseGeometry';
import { landmarksForCell, type LandmarkSpec } from '../world/landmarks';

const SCAN_RADIUS = 6;
const UPDATE_INTERVAL = 0.35;

interface LandmarkEntry {
  visual: LighthouseVisual | null;
  ring: Mesh | null;
}

export interface LandmarkField {
  update(dt: number, player: { x: number; z: number }): void;
  dispose(): void;
}

/**
 * 滚动地标场：跟随玩家所在 cell 生成装饰信标塔与飞行环，离开后卸载。
 * 主线灯塔与航线固定在出生区，这里负责让任意方向飞远后仍有可见目标。
 */
export function createLandmarkField(scene: Scene): LandmarkField {
  const root = new Group();
  root.name = 'landmark-field';
  scene.add(root);

  // 所有装饰环共用几何与材质，只有矩阵不同。
  const ringGeometry = new TorusGeometry(checkpointConfig.radius, 0.55, 8, 48);
  const ringMaterial = new MeshBasicMaterial({
    color: '#8fd6e8',
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  const axis = new Vector3(0, 0, 1);
  const normal = new Vector3();

  const entries = new Map<string, LandmarkEntry>();
  let timer = 0;
  let disposed = false;

  const keyOf = (cellX: number, cellZ: number): string => `${cellX},${cellZ}`;

  const add = (key: string, spec: LandmarkSpec): void => {
    if (spec.kind === 'lighthouse') {
      // 装饰信标塔不带光柱：它只是远处的可辨认目标，
      // 成片的光柱会让天空里出现大量说不清来源的竖直亮带。
      const visual = createLighthouseVisual({ withBeam: false });
      visual.group.position.set(spec.x, spec.y, spec.z);
      root.add(visual.group);
      entries.set(key, { visual, ring: null });
      return;
    }
    const ring = new Mesh(ringGeometry, ringMaterial);
    ring.position.set(spec.x, spec.y, spec.z);
    ring.quaternion.copy(
      new Quaternion().setFromUnitVectors(
        axis,
        normal.set(spec.nx, 0, spec.nz).normalize(),
      ),
    );
    ring.renderOrder = 1;
    root.add(ring);
    entries.set(key, { visual: null, ring });
  };

  const remove = (entry: LandmarkEntry): void => {
    if (entry.visual) {
      entry.visual.group.removeFromParent();
      entry.visual.dispose();
    }
    entry.ring?.removeFromParent();
  };

  const refresh = (player: { x: number; z: number }): void => {
    const cellX = Math.floor(player.x / worldConfig.cellSize);
    const cellZ = Math.floor(player.z / worldConfig.cellSize);
    const wanted = new Set<string>();
    for (let dz = -SCAN_RADIUS; dz <= SCAN_RADIUS; dz++) {
      for (let dx = -SCAN_RADIUS; dx <= SCAN_RADIUS; dx++) {
        const x = cellX + dx;
        const z = cellZ + dz;
        const spec = landmarksForCell(x, z);
        if (!spec) {
          continue;
        }
        const key = keyOf(x, z);
        wanted.add(key);
        if (!entries.has(key)) {
          add(key, spec);
        }
      }
    }
    for (const [key, entry] of entries) {
      if (!wanted.has(key)) {
        remove(entry);
        entries.delete(key);
      }
    }
  };

  return {
    update(dt: number, player: { x: number; z: number }): void {
      timer += dt;
      if (timer < UPDATE_INTERVAL) {
        return;
      }
      timer = 0;
      refresh(player);
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const entry of entries.values()) {
        remove(entry);
      }
      entries.clear();
      ringGeometry.dispose();
      ringMaterial.dispose();
      root.removeFromParent();
    },
  };
}
