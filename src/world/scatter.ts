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
} from 'three';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';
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

    if (y / spec.amplitude > 0.75) continue;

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

let treeGeometry: BufferGeometry | null = null;
let bushGeometry: BufferGeometry | null = null;
let rockGeometry: BufferGeometry | null = null;
let grassGeometry: BufferGeometry | null = null;
let treeMaterial: MeshStandardMaterial | null = null;
let bushMaterial: MeshStandardMaterial | null = null;
let rockMaterial: MeshStandardMaterial | null = null;
let grassMaterial: MeshStandardMaterial | null = null;

// 树干 + 两层树冠，轮廓比单锥更像针叶树。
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

function sharedTree(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!treeGeometry) {
    treeGeometry = createTreeGeometry();
    treeMaterial = new MeshStandardMaterial({
      color: '#4f7a3a',
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
  }
  return { geometry: treeGeometry, material: treeMaterial as MeshStandardMaterial };
}

function sharedBush(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!bushGeometry) {
    bushGeometry = createBushGeometry();
    bushMaterial = new MeshStandardMaterial({
      color: '#5f8a45',
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
  }
  return { geometry: bushGeometry, material: bushMaterial as MeshStandardMaterial };
}

function sharedRock(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!rockGeometry) {
    rockGeometry = createRockGeometry();
    rockMaterial = new MeshStandardMaterial({
      color: '#8a8175',
      flatShading: true,
      roughness: 1,
      metalness: 0,
    });
  }
  return { geometry: rockGeometry, material: rockMaterial as MeshStandardMaterial };
}

function sharedGrass(): { geometry: BufferGeometry; material: MeshStandardMaterial } {
  if (!grassGeometry) {
    grassGeometry = createGrassGeometry();
    grassMaterial = new MeshStandardMaterial({
      color: '#7fa04a',
      roughness: 1,
      metalness: 0,
      side: DoubleSide,
    });
  }
  return { geometry: grassGeometry, material: grassMaterial as MeshStandardMaterial };
}

// 玩家不是质点：滑翔翼翼展约 7.6 米，碰撞圆柱额外加一点半径，
// 避免翼尖明显插进树冠。
const PLAYER_RADIUS = 1.4;

function obstacleForItem(spec: IslandSpec, item: ScatterItem): Obstacle | null {
  const x = spec.centerX + item.x;
  const z = spec.centerZ + item.z;
  if (item.kind === 'tree') {
    // 树几何最高点约 5.9，渲染时再乘 1.2，因此按 7.0 * scale 取顶。
    return {
      x,
      z,
      radius: item.scale * 2.0 + PLAYER_RADIUS,
      bottom: item.y,
      top: item.y + item.scale * 7.0,
    };
  }
  if (item.kind === 'bush') {
    return {
      x,
      z,
      radius: item.scale * 0.8 + PLAYER_RADIUS,
      bottom: item.y,
      top: item.y + item.scale * 1.4,
    };
  }
  if (item.kind === 'rock') {
    return {
      x,
      z,
      radius: item.scale * 1.0 + PLAYER_RADIUS,
      bottom: item.y - 0.6,
      top: item.y + item.scale * 1.2,
    };
  }
  return null;
}

export function buildObstacles(spec: IslandSpec, items: ScatterItem[]): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (const item of items) {
    const obstacle = obstacleForItem(spec, item);
    if (obstacle) {
      obstacles.push(obstacle);
    }
  }
  return obstacles;
}

export function createScatterForIsland(spec: IslandSpec): ScatterInstances {
  const items = scatterPositions(spec);
  const trees = items.filter((item) => item.kind === 'tree');
  const bushes = items.filter((item) => item.kind === 'bush');
  const rocks = items.filter((item) => item.kind === 'rock');
  const grass = grassPositions(spec);

  const group = new Group();
  const dummy = new Object3D();
  const tint = new Color();
  const meshes: InstancedMesh[] = [];

  const build = (
    shared: { geometry: BufferGeometry; material: MeshStandardMaterial },
    list: ScatterItem[],
    scaleFactor = 1,
  ): void => {
    if (list.length === 0) return;
    const mesh = new InstancedMesh(shared.geometry, shared.material, list.length);
    list.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.scale * scaleFactor);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, tint.setScalar(item.shade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    group.add(mesh);
    meshes.push(mesh);
  };

  build(sharedTree(), trees, 1.2);
  build(sharedBush(), bushes, 0.9);
  build(sharedRock(), rocks, 0.85);
  build(sharedGrass(), grass, 1.3);

  return {
    group,
    obstacles: buildObstacles(spec, items),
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
