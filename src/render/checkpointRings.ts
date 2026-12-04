import {
  Group,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  TorusGeometry,
  Vector3,
  type Scene,
} from 'three';
import { crossedRing, type CheckpointRing } from '../world/checkpoints';

export interface CheckpointRings {
  group: Group;
  readonly passed: number;
  readonly total: number;
  /** 传入本帧玩家位置，返回本帧新穿过的环数量。 */
  update(dt: number, position: { x: number; y: number; z: number }): number;
  dispose(): void;
}

// 未穿过的环是淡青色的引导标记，不抢画面；穿过后才转成暖黄。
const IDLE_COLOR = '#8fd6e8';
const PASSED_COLOR = '#ffcf8a';

export function createCheckpointRings(
  scene: Scene,
  rings: readonly CheckpointRing[],
): CheckpointRings {
  const group = new Group();
  group.name = 'checkpoint-rings';
  scene.add(group);

  const meshes: Mesh[] = [];
  const materials: MeshBasicMaterial[] = [];
  const geometries: TorusGeometry[] = [];
  const passed: boolean[] = rings.map(() => false);
  const flash: number[] = rings.map(() => 0);

  const axis = new Vector3(0, 0, 1);
  const normal = new Vector3();

  rings.forEach((ring) => {
    const geometry = new TorusGeometry(ring.radius, 0.55, 8, 48);
    const material = new MeshBasicMaterial({
      color: IDLE_COLOR,
      transparent: true,
      opacity: 0.5,
      // 蓝天背景下加色混合会被冲成白色，这里用普通混合保住环的青色轮廓。
      depthWrite: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(ring.x, ring.y, ring.z);
    mesh.quaternion.copy(
      new Quaternion().setFromUnitVectors(
        axis,
        normal.set(ring.nx, 0, ring.nz).normalize(),
      ),
    );
    mesh.renderOrder = 1;
    group.add(mesh);

    meshes.push(mesh);
    materials.push(material);
    geometries.push(geometry);
  });

  const previous = new Vector3();
  let hasPrevious = false;
  let passedCount = 0;
  let elapsed = 0;
  let disposed = false;

  return {
    group,
    get passed(): number {
      return passedCount;
    },
    get total(): number {
      return rings.length;
    },
    update(dt: number, position: { x: number; y: number; z: number }): number {
      elapsed += dt;
      let newlyPassed = 0;

      if (hasPrevious) {
        for (let i = 0; i < rings.length; i++) {
          if (passed[i]) {
            continue;
          }
          if (crossedRing(previous, position, rings[i])) {
            passed[i] = true;
            flash[i] = 0;
            passedCount += 1;
            newlyPassed += 1;
            materials[i].color.set(PASSED_COLOR);
          }
        }
        previous.set(position.x, position.y, position.z);
      } else {
        previous.set(position.x, position.y, position.z);
        hasPrevious = true;
      }

      for (let i = 0; i < rings.length; i++) {
        const material = materials[i];
        if (passed[i]) {
          flash[i] += dt;
          // 刚穿过时环会向外扩一下再收回，给一点即时反馈。
          const kick = Math.max(0, 1 - flash[i] / 0.9);
          const scale = 1 + kick * 0.22;
          meshes[i].scale.setScalar(scale);
          material.opacity = 0.12 + kick * 0.32;
        } else {
          material.opacity = 0.44 + Math.sin(elapsed * 2 + i * 1.7) * 0.1;
        }
      }

      return newlyPassed;
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of geometries) {
        geometry.dispose();
      }
      for (const material of materials) {
        material.dispose();
      }
      group.removeFromParent();
    },
  };
}
