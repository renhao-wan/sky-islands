import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { islandSpecForCell, type IslandSpec } from './cellHash';
import { terrainConfig } from '../config';
import { createHeightSampler, type HeightSampler } from './heightfield';
import { colorForHeight } from './terrainColor';
import { LOD_SEGMENTS, type LodLevel } from './lod';

export interface IslandInstance {
  spec: IslandSpec;
  sampler: HeightSampler;
  mesh: Mesh;
  material: MeshStandardMaterial;
  lod: LodLevel;
  geometries: Array<BufferGeometry | null>;
}

interface RingPoint {
  x: number;
  z: number;
  y: number;
}

const RING_SCALES = [0.85, 0.6, 0.25];
const RING_DROPS = [0.5, 1.0, 1.4];

export function buildIslandGeometry(spec: IslandSpec, segments: number): BufferGeometry {
  const sampler = createHeightSampler(spec);
  const terrain = buildTerrainGeometry(spec, segments, sampler);
  const skirt = buildSkirtGeometry(spec, segments, sampler);
  const merged = mergeGeometries([terrain, skirt]);
  if (!merged) {
    throw new Error('岛屿几何合并失败');
  }
  return merged;
}

function buildTerrainGeometry(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): BufferGeometry {
  const geometry = new PlaneGeometry(spec.radius * 2, spec.radius * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('uv');

  const position = geometry.getAttribute('position');
  const heights = new Float32Array(position.count);
  let maxY = 0;

  for (let i = 0; i < position.count; i++) {
    const worldX = spec.centerX + position.getX(i);
    const worldZ = spec.centerZ + position.getZ(i);
    const y = sampler(worldX, worldZ);
    position.setY(i, y);
    heights[i] = y;
    if (y > maxY) maxY = y;
  }

  const heightScale = maxY > 0 ? maxY : 1;
  const colors = new Float32Array(position.count * 3);
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    colorForHeight(heights[i] / heightScale, color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  position.needsUpdate = true;
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoundaryRing(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): RingPoint[] {
  const step = (spec.radius * 2) / segments;
  const min = -spec.radius;
  const max = spec.radius;
  const ring: RingPoint[] = [];

  const push = (x: number, z: number): void => {
    ring.push({ x, z, y: sampler(spec.centerX + x, spec.centerZ + z) });
  };

  for (let i = 0; i <= segments; i++) {
    push(min + i * step, min);
  }
  for (let i = 1; i <= segments; i++) {
    push(max, min + i * step);
  }
  for (let i = 1; i <= segments; i++) {
    push(max - i * step, max);
  }
  for (let i = 1; i < segments; i++) {
    push(min, max - i * step);
  }
  return ring;
}

function buildSkirtGeometry(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): BufferGeometry {
  const boundary = buildBoundaryRing(spec, segments, sampler);

  const rings: RingPoint[][] = [boundary];
  for (let r = 0; r < RING_SCALES.length; r++) {
    const scale = RING_SCALES[r];
    const drop = RING_DROPS[r] * spec.amplitude;
    rings.push(
      boundary.map((p) => ({
        x: p.x * scale,
        z: p.z * scale,
        y: p.y - drop,
      })),
    );
  }

  const topAverage = boundary.reduce((sum, p) => sum + p.y, 0) / boundary.length;
  const bottomY = topAverage - spec.amplitude * 1.6;

  const positions: number[] = [];
  const colors: number[] = [];
  const rock = new Color(terrainConfig.colors.rock);
  const deep = new Color(terrainConfig.colors.skirtDeep);
  const color = new Color();

  const writeVertex = (p: RingPoint): number => {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    const t = Math.min(1, Math.max(0, (topAverage - p.y) / (spec.amplitude * 1.6)));
    color.copy(rock).lerp(deep, t);
    colors.push(color.r, color.g, color.b);
    return index;
  };

  const ringIndices: number[][] = rings.map((ring) => ring.map(writeVertex));
  const bottomIndex = writeVertex({ x: 0, z: 0, y: bottomY });

  const indices: number[] = [];
  for (let r = 0; r < ringIndices.length - 1; r++) {
    const upper = ringIndices[r];
    const lower = ringIndices[r + 1];
    const count = upper.length;
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count;
      indices.push(upper[i], lower[next], lower[i]);
      indices.push(upper[i], upper[next], lower[next]);
    }
  }

  const lastRing = ringIndices[ringIndices.length - 1];
  for (let i = 0; i < lastRing.length; i++) {
    const next = (i + 1) % lastRing.length;
    indices.push(lastRing[i], lastRing[next], bottomIndex);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createIslandInstance(spec: IslandSpec): IslandInstance {
  const sampler = createHeightSampler(spec);
  const material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
    metalness: 0,
  });

  const initialLod: LodLevel = 2;
  const geometry = buildIslandGeometry(spec, LOD_SEGMENTS[initialLod]);
  const mesh = new Mesh(geometry, material);

  return {
    spec,
    sampler,
    mesh,
    material,
    lod: initialLod,
    geometries: [null, null, geometry],
  };
}

export function setIslandLod(instance: IslandInstance, lod: LodLevel): void {
  if (instance.lod === lod) {
    return;
  }
  let geometry = instance.geometries[lod];
  if (!geometry) {
    geometry = buildIslandGeometry(instance.spec, LOD_SEGMENTS[lod]);
    instance.geometries[lod] = geometry;
  }
  instance.mesh.geometry = geometry;
  instance.lod = lod;
}

export function setIslandOpacity(instance: IslandInstance, opacity: number): void {
  const material = instance.material;
  if (material.opacity === opacity) {
    return;
  }
  material.opacity = opacity;
  const transparent = opacity < 1;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.needsUpdate = true;
  }
}

export function disposeIsland(instance: IslandInstance): void {
  for (const geometry of instance.geometries) {
    geometry?.dispose();
  }
  instance.material.dispose();
  instance.mesh.removeFromParent();
}

// 兼容包装：Task 7 删除
export function createIslandMesh(): Mesh {
  const spec = islandSpecForCell(0, 0);
  if (!spec) {
    throw new Error('出生岛不存在');
  }
  const instance = createIslandInstance(spec);
  instance.mesh.position.set(spec.centerX, 0, spec.centerZ);
  return instance.mesh;
}
