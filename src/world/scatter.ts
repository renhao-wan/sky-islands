import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  type Material,
} from 'three';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';
import { normalizeModel, type NatureAssets, type NatureModel } from '../assets/nature';
import { renderConfig } from '../config';
import type { Obstacle } from '../player/physics';
import type { IslandSpec } from './cellHash';
import { islandContourScale } from './contour';
import { createHeightSampler } from './heightfield';
import { mulberry32 } from './noise';

export type ScatterKind = 'tree' | 'bush' | 'rock' | 'grass';

export interface ScatterItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  shade: number;
  kind: ScatterKind;
}

interface Placement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  shade: number;
}

export interface ScatterInstances {
  group: Group;
  // 树、灌木、岩石的近似碰撞圆柱（世界坐标），供玩家碰撞查询使用。
  obstacles: Obstacle[];
  dispose(): void;
}

function samplePlacements(
  spec: IslandSpec,
  target: number,
  rand: () => number,
): Placement[] {
  const sampler = createHeightSampler(spec);
  const items: Placement[] = [];
  const { minScale, maxScale } = renderConfig.scatter;
  let attempts = 0;
  const maxAttempts = Math.max(200, target * 20);

  while (items.length < target && attempts < maxAttempts) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    // 先确定方位，再按该方位的真实轮廓半径采样，留 5% 边缘余量。
    const r = spec.radius * islandContourScale(spec, angle) * Math.sqrt(rand()) * 0.95;
    const dx = Math.cos(angle) * r;
    const dz = Math.sin(angle) * r;
    const x = spec.centerX + dx;
    const z = spec.centerZ + dz;
    const y = sampler(x, z);

    // 散布物只长在岛面上：按相对岛基准面的高度判断，
    // baseY 只是整座岛的纵向偏移，不能参与这个比例。
    if ((y - spec.baseY) / spec.amplitude > 0.75) continue;

    const hx1 = sampler(x + 2, z);
    const hx2 = sampler(x - 2, z);
    const hz1 = sampler(x, z + 2);
    const hz2 = sampler(x, z - 2);
    const slope =
      Math.max(hx1, hx2, hz1, hz2) - Math.min(hx1, hx2, hz1, hz2);
    if (slope > 3) continue;

    items.push({
      x: dx,
      y,
      z: dz,
      scale: minScale + rand() * (maxScale - minScale),
      rotation: rand() * Math.PI * 2,
      shade: 0.82 + rand() * 0.36,
    });
  }

  return items;
}

function withKind(items: Placement[], kind: ScatterKind): ScatterItem[] {
  return items.map((item) => ({ ...item, kind }));
}

export function scatterPositions(spec: IslandSpec, count?: number): ScatterItem[] {
  const target = count ?? Math.min(96, Math.max(16, Math.floor(spec.radius * 0.8)));
  const rand = mulberry32(spec.seed ^ 0x5bd1e995);
  const { treeRatio, bushRatio } = renderConfig.scatter;

  return samplePlacements(spec, target, rand).map((item) => {
    const roll = rand();
    const kind: ScatterKind =
      roll < treeRatio ? 'tree' : roll < treeRatio + bushRatio ? 'bush' : 'rock';
    return { ...item, kind };
  });
}

export function grassPositions(spec: IslandSpec, count?: number): ScatterItem[] {
  const target = count ?? renderConfig.scatter.grassPerIsland;
  const rand = mulberry32(spec.seed ^ 0x6a09e667);
  return withKind(samplePlacements(spec, target, rand), 'grass');
}

// 树干 + 两层树冠，轮廓比单锥更像针叶树。资产加载失败时作为回退。
export function createTreeGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.24, 0.4, 2.2, 5);
  trunk.translate(0, 1.1, 0);
  const lower = new ConeGeometry(1.9, 3.4, 7);
  lower.translate(0, 2.9, 0);
  const upper = new ConeGeometry(1.25, 2.6, 7);
  upper.translate(0, 4.6, 0);
  const merged = mergeGeometries([trunk, lower, upper]);
  trunk.dispose();
  lower.dispose();
  upper.dispose();
  if (!merged) {
    throw new Error('树几何合并失败');
  }
  return merged;
}

export function createBushGeometry(): BufferGeometry {
  const main = new IcosahedronGeometry(0.85, 0);
  main.translate(0, 0.55, 0);
  const side = new IcosahedronGeometry(0.55, 0);
  side.translate(0.45, 0.3, 0.2);
  const merged = mergeGeometries([main, side]);
  main.dispose();
  side.dispose();
  if (!merged) {
    throw new Error('灌木几何合并失败');
  }
  return merged;
}

export function createRockGeometry(): BufferGeometry {
  const base = new IcosahedronGeometry(1.2, 0);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const geometry = mergeVertices(base);
  base.dispose();
  const position = geometry.getAttribute('position');
  const rand = mulberry32(0x51a7);
  for (let i = 0; i < position.count; i++) {
    const s = 0.8 + rand() * 0.4;
    position.setXYZ(i, position.getX(i) * s, position.getY(i) * s, position.getZ(i) * s);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

// 三片交叉的草叶，贴近地面，用来打散草地的整块色。
export function createGrassGeometry(): BufferGeometry {
  const blades: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const blade = new BufferGeometry();
    blade.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([
          -0.28, 0, 0,
          0.28, 0, 0,
          0.05, 1.0, 0,
        ]),
        3,
      ),
    );
    blade.rotateY((i / 3) * Math.PI);
    blades.push(blade);
  }
  const merged = mergeGeometries(blades);
  for (const blade of blades) {
    blade.dispose();
  }
  if (!merged) {
    throw new Error('草几何合并失败');
  }
  merged.computeVertexNormals();
  return merged;
}

let fallbackAssets: NatureAssets | null = null;

// 没有 glTF 资产（测试环境或加载失败）时，用程序化几何并归一化到同样的目标高度，
// 保证散布逻辑、碰撞尺寸与真实资产一致。
function fallbackNature(): NatureAssets {
  if (!fallbackAssets) {
    fallbackAssets = {
      trees: [normalizeModel(createTreeGeometry(), 6.5, new Color('#4f7a3a'))],
      bushes: [normalizeModel(createBushGeometry(), 1.7, new Color('#5f8a45'))],
      rocks: [normalizeModel(createRockGeometry(), 1.5, new Color('#8a8175'))],
      grass: [normalizeModel(createGrassGeometry(), 0.9, new Color('#7fa04a'))],
    };
  }
  return fallbackAssets;
}

function resolveAssets(assets?: NatureAssets): NatureAssets {
  const fallback = fallbackNature();
  return {
    trees: assets?.trees.length ? assets.trees : fallback.trees,
    bushes: assets?.bushes.length ? assets.bushes : fallback.bushes,
    rocks: assets?.rocks.length ? assets.rocks : fallback.rocks,
    grass: assets?.grass.length ? assets.grass : fallback.grass,
  };
}

let scatterMaterial: MeshStandardMaterial | null = null;
let grassMaterial: MeshStandardMaterial | null = null;

function sharedScatterMaterial(): MeshStandardMaterial {
  if (!scatterMaterial) {
    scatterMaterial = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.6,
    });
  }
  return scatterMaterial;
}

function sharedGrassMaterial(): MeshStandardMaterial {
  if (!grassMaterial) {
    grassMaterial = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
      side: DoubleSide,
      envMapIntensity: 0.5,
    });
  }
  return grassMaterial;
}

// 玩家不是质点：滑翔翼翼展约 7.6 米，碰撞圆柱额外加一点半径，
// 避免翼尖明显插进树冠。
const PLAYER_RADIUS = 1.4;

function obstacleForItem(
  spec: IslandSpec,
  item: ScatterItem,
  model: NatureModel,
  scaleFactor: number,
): Obstacle | null {
  if (item.kind === 'grass') {
    return null;
  }
  const scale = item.scale * scaleFactor;
  return {
    x: spec.centerX + item.x,
    z: spec.centerZ + item.z,
    radius: model.radius * scale + PLAYER_RADIUS,
    bottom: item.y,
    top: item.y + model.height * scale,
  };
}

export function createScatterForIsland(
  spec: IslandSpec,
  assets?: NatureAssets,
): ScatterInstances {
  const resolved = resolveAssets(assets);
  const items = scatterPositions(spec);
  const grass = grassPositions(spec);

  const group = new Group();
  const dummy = new Object3D();
  const tint = new Color();
  const meshes: InstancedMesh[] = [];
  const obstacles: Obstacle[] = [];

  const buildKind = (
    models: NatureModel[],
    list: ScatterItem[],
    material: Material,
    scaleFactor: number,
  ): void => {
    if (list.length === 0) {
      return;
    }
    // 同一类散布物可能有多个模型（针叶树/阔叶树），按顺序轮流分配，
    // 每种模型一个 InstancedMesh，仍然只占少量 draw call。
    const buckets: ScatterItem[][] = models.map(() => []);
    list.forEach((item, index) => {
      buckets[index % models.length].push(item);
    });

    buckets.forEach((bucket, modelIndex) => {
      if (bucket.length === 0) {
        return;
      }
      const model = models[modelIndex];
      const mesh = new InstancedMesh(model.geometry, material, bucket.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bucket.forEach((item, index) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, item.rotation, 0);
        dummy.scale.setScalar(item.scale * scaleFactor);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, tint.setScalar(item.shade));
        const obstacle = obstacleForItem(spec, item, model, scaleFactor);
        if (obstacle) {
          obstacles.push(obstacle);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
      group.add(mesh);
      meshes.push(mesh);
    });
  };

  buildKind(resolved.trees, items.filter((item) => item.kind === 'tree'), sharedScatterMaterial(), 1.2);
  buildKind(resolved.bushes, items.filter((item) => item.kind === 'bush'), sharedScatterMaterial(), 0.9);
  buildKind(resolved.rocks, items.filter((item) => item.kind === 'rock'), sharedScatterMaterial(), 0.85);
  buildKind(resolved.grass, grass, sharedGrassMaterial(), 1.3);

  return {
    group,
    obstacles,
    dispose(): void {
      for (const mesh of meshes) {
        mesh.dispose();
      }
      meshes.length = 0;
      group.removeFromParent();
      group.clear();
    },
  };
}
