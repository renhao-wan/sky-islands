import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { IslandSpec } from './cellHash';
import { terrainConfig } from '../config';
import { createHeightSampler, type HeightSampler } from './heightfield';
import { PerlinNoise } from './noise';
import { colorForHeight } from './terrainColor';
import { LOD_SEGMENTS, type LodLevel } from './lod';
import { islandContourScale } from './contour';
import type { ScatterInstances } from './scatter';

export { islandContourScale } from './contour';

export interface IslandInstance {
  spec: IslandSpec;
  sampler: HeightSampler;
  mesh: Mesh;
  material: MeshStandardMaterial;
  lod: LodLevel;
  geometries: Array<BufferGeometry | null>;
  scatter: ScatterInstances | null;
}

interface RingPoint {
  x: number;
  z: number;
  y: number;
}

const RING_SCALES = [0.85, 0.6, 0.25];
const RING_DROPS = [0.5, 1.0, 1.4];
const MIN_RING_SEGMENTS = 8;

function radialRingCount(segments: number): number {
  return Math.max(4, Math.round(segments / 2));
}

function ringSegments(segments: number): number {
  return Math.max(MIN_RING_SEGMENTS, segments);
}

export function terrainVertexCount(segments: number): number {
  return 1 + radialRingCount(segments) * ringSegments(segments);
}

export function terrainIndexCount(segments: number): number {
  const seg = ringSegments(segments);
  const rings = radialRingCount(segments);
  return seg * 3 + (rings - 1) * seg * 6;
}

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
  const seg = ringSegments(segments);
  const rings = radialRingCount(segments);
  const vertexCount = terrainVertexCount(segments);
  const positions = new Float32Array(vertexCount * 3);
  const heights = new Float32Array(vertexCount);
  let maxY = spec.baseY;

  const writeVertex = (index: number, x: number, z: number): void => {
    const worldX = spec.centerX + x;
    const worldZ = spec.centerZ + z;
    const y = sampler(worldX, worldZ);
    positions[index * 3] = x;
    positions[index * 3 + 1] = y;
    positions[index * 3 + 2] = z;
    heights[index] = y;
    if (y > maxY) maxY = y;
  };

  writeVertex(0, 0, 0);
  for (let ring = 1; ring <= rings; ring++) {
    const base = 1 + (ring - 1) * seg;
    for (let i = 0; i < seg; i++) {
      const angle = (i / seg) * Math.PI * 2;
      const radius = (spec.radius * ring * islandContourScale(spec, angle)) / rings;
      writeVertex(base + i, Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  }

  const indices: number[] = [];
  const firstRing = 1;
  for (let i = 0; i < seg; i++) {
    const next = (i + 1) % seg;
    indices.push(0, firstRing + next, firstRing + i);
  }
  for (let ring = 1; ring < rings; ring++) {
    const inner = 1 + (ring - 1) * seg;
    const outer = 1 + ring * seg;
    for (let i = 0; i < seg; i++) {
      const next = (i + 1) % seg;
      indices.push(inner + i, outer + next, outer + i);
      indices.push(inner + i, inner + next, outer + next);
    }
  }

  // 颜色按「相对岛自身基准面的高度」归一化：baseY 只是整座岛的纵向偏移，
  // 不能把雪线/草线整体推高或压低。
  const heightScale = maxY - spec.baseY > 0 ? maxY - spec.baseY : 1;
  // 用低频噪声扰动雪线/草线并给表面加上明暗颗粒，
  // 避免顶点色按高度切出一条条平滑色带，看起来像贴纸。
  const noise = new PerlinNoise(spec.seed ^ 0x51ed270b);
  const colors = new Float32Array(vertexCount * 3);
  const color = new Color();
  const rockPatch = new Color(terrainConfig.colors.rock);
  for (let i = 0; i < vertexCount; i++) {
    const worldX = spec.centerX + positions[i * 3];
    const worldZ = spec.centerZ + positions[i * 3 + 2];
    const wobble = noise.fbm(worldX * 0.05, worldZ * 0.05, 3);
    const detail = noise.fbm(worldX * 0.28, worldZ * 0.28, 2);
    const hNorm =
      (heights[i] - spec.baseY) / heightScale +
      (wobble - 0.5) * 0.1 +
      (detail - 0.5) * 0.035;
    colorForHeight(hNorm, color);
    // 低海拔草地上偶尔露出岩斑，打破整片纯绿。
    const patch = noise.fbm(worldX * 0.11 + 37.7, worldZ * 0.11 - 11.3, 2);
    if (patch > 0.7 && hNorm < 0.6) {
      color.lerp(rockPatch, Math.min(0.55, (patch - 0.7) * 2.4));
    }
    // 低频负责整体明暗，高频负责近看时的细碎颗粒。
    const tint = (0.88 + wobble * 0.24) * (0.95 + detail * 0.1);
    colors[i * 3] = color.r * tint;
    colors[i * 3 + 1] = color.g * tint;
    colors[i * 3 + 2] = color.b * tint;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoundaryRing(
  spec: IslandSpec,
  segments: number,
  sampler: HeightSampler,
): RingPoint[] {
  const seg = ringSegments(segments);
  const ring: RingPoint[] = [];
  for (let i = 0; i < seg; i++) {
    const angle = (i / seg) * Math.PI * 2;
    const radius = spec.radius * islandContourScale(spec, angle);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    ring.push({ x, z, y: sampler(spec.centerX + x, spec.centerZ + z) });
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
  const sand = new Color(terrainConfig.colors.sand);
  const rock = new Color(terrainConfig.colors.rock).multiplyScalar(1.35);
  const deep = new Color(terrainConfig.colors.skirtDeep).multiplyScalar(1.15);
  const color = new Color();
  // 竖向岩层条纹：按方位角与高度做明暗起伏，避免裙边是一整块渐变。
  const stripeNoise = new PerlinNoise(spec.seed ^ 0x2c1b3c6d);

  const writeVertex = (p: RingPoint): number => {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    const t = Math.min(1, Math.max(0, (topAverage - p.y) / (spec.amplitude * 1.6)));
    if (t < 0.25) {
      color.copy(sand).lerp(rock, t / 0.25);
    } else {
      color.copy(rock).lerp(deep, (t - 0.25) / 0.75);
    }
    const angle = Math.atan2(p.z, p.x);
    const streak =
      Math.sin(angle * 9 + p.y * 0.08) * 0.05 +
      (stripeNoise.fbm(p.x * 0.06, p.z * 0.06, 2) - 0.5) * 0.14;
    color.multiplyScalar(1 + streak);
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

export function createIslandInstance(spec: IslandSpec, initialLod: LodLevel = 2): IslandInstance {
  const sampler = createHeightSampler(spec);
  const material = new MeshStandardMaterial({
    vertexColors: true,
    // 128 段的细网格配合平滑法线，避免每个三角面各是一个平色块。
    flatShading: false,
    roughness: 1,
    metalness: 0,
  });

  const geometry = buildIslandGeometry(spec, LOD_SEGMENTS[initialLod]);
  const mesh = new Mesh(geometry, material);
  // 岛面接收树影和滑翔机影；岛体自身不投影，避免每帧把所有岛渲染进阴影贴图。
  mesh.receiveShadow = true;
  const geometries: Array<BufferGeometry | null> = [null, null, null];
  geometries[initialLod] = geometry;

  return {
    spec,
    sampler,
    mesh,
    material,
    lod: initialLod,
    geometries,
    scatter: null,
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
  instance.mesh.visible = opacity > 0;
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
