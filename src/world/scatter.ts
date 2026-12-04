import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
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
import type { IslandSpec } from './cellHash';
import { islandContourScale } from './contour';
import { createHeightSampler } from './heightfield';
import { mulberry32 } from './noise';

export interface ScatterItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  kind: 'tree' | 'rock';
}

export interface ScatterInstances {
  group: Group;
  dispose(): void;
}

export function scatterPositions(spec: IslandSpec, count?: number): ScatterItem[] {
  const target =
    count ?? Math.min(60, Math.max(10, Math.floor(spec.radius / 2)));
  const rand = mulberry32(spec.seed ^ 0x5bd1e995);
  const sampler = createHeightSampler(spec);
  const items: ScatterItem[] = [];
  let attempts = 0;

  while (items.length < target && attempts < target * 20) {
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
      scale:
        renderConfig.scatter.minScale +
        rand() * (renderConfig.scatter.maxScale - renderConfig.scatter.minScale),
      rotation: rand() * Math.PI * 2,
      kind: rand() < renderConfig.scatter.treeRatio ? 'tree' : 'rock',
    });
  }

  return items;
}

let treeGeometry: BufferGeometry | null = null;
let rockGeometry: BufferGeometry | null = null;
let treeMaterial: MeshStandardMaterial | null = null;
let rockMaterial: MeshStandardMaterial | null = null;

export function createTreeGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.3, 0.45, 2.4, 5);
  trunk.translate(0, 1.2, 0);
  const crown = new ConeGeometry(1.8, 4.5, 6);
  crown.translate(0, 3.6, 0);
  const merged = mergeGeometries([trunk, crown]);
  trunk.dispose();
  crown.dispose();
  if (!merged) {
    throw new Error('树几何合并失败');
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

export function createScatterForIsland(spec: IslandSpec): ScatterInstances {
  const items = scatterPositions(spec);
  const trees = items.filter((item) => item.kind === 'tree');
  const rocks = items.filter((item) => item.kind === 'rock');

  const group = new Group();
  const dummy = new Object3D();
  const meshes: InstancedMesh[] = [];

  const build = (
    shared: { geometry: BufferGeometry; material: MeshStandardMaterial },
    list: ScatterItem[],
  ): void => {
    if (list.length === 0) return;
    const mesh = new InstancedMesh(shared.geometry, shared.material, list.length);
    list.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    meshes.push(mesh);
  };

  build(sharedTree(), trees);
  build(sharedRock(), rocks);

  return {
    group,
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
