import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainConfig, worldConfig } from '../config';
import { sampleHeight } from './heightfield';
import { colorForHeight } from './terrainColor';

interface RingPoint {
  x: number;
  z: number;
  y: number;
}

const RING_SCALES = [0.85, 0.6, 0.25];
const RING_DROPS = [0.5, 1.0, 1.4];

export function buildTerrainGeometry(): BufferGeometry {
  const { radius, segments } = worldConfig;
  const geometry = new PlaneGeometry(radius * 2, radius * 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('uv');

  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const color = new Color();

  let maxY = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = sampleHeight(x, z);
    position.setY(i, y);
    if (y > maxY) {
      maxY = y;
    }
  }

  const heightScale = maxY > 0 ? maxY : 1;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    colorForHeight(y / heightScale, color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  position.needsUpdate = true;
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildBoundaryRing(): RingPoint[] {
  const { radius, segments } = worldConfig;
  const step = (radius * 2) / segments;
  const min = -radius;
  const max = radius;
  const ring: RingPoint[] = [];

  for (let i = 0; i <= segments; i++) {
    const x = min + i * step;
    ring.push({ x, z: min, y: sampleHeight(x, min) });
  }
  for (let i = 1; i <= segments; i++) {
    const z = min + i * step;
    ring.push({ x: max, z, y: sampleHeight(max, z) });
  }
  for (let i = 1; i <= segments; i++) {
    const x = max - i * step;
    ring.push({ x, z: max, y: sampleHeight(x, max) });
  }
  for (let i = 1; i < segments; i++) {
    const z = max - i * step;
    ring.push({ x: min, z, y: sampleHeight(min, z) });
  }

  return ring;
}

export function buildSkirtGeometry(): BufferGeometry {
  const { amplitude, center } = worldConfig;
  const boundary = buildBoundaryRing();

  const rings: RingPoint[][] = [boundary];
  for (let r = 0; r < RING_SCALES.length; r++) {
    const scale = RING_SCALES[r];
    const drop = RING_DROPS[r] * amplitude;
    rings.push(
      boundary.map((p) => ({
        x: center.x + (p.x - center.x) * scale,
        z: center.z + (p.z - center.z) * scale,
        y: p.y - drop,
      })),
    );
  }

  const topAverage = boundary.reduce((sum, p) => sum + p.y, 0) / boundary.length;
  const bottomY = topAverage - amplitude * 1.6;

  const positions: number[] = [];
  const colors: number[] = [];
  const rock = new Color(terrainConfig.colors.rock);
  const deep = new Color(terrainConfig.colors.skirtDeep);
  const color = new Color();

  const writeVertex = (p: RingPoint): number => {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    const t = Math.min(1, Math.max(0, (topAverage - p.y) / (amplitude * 1.6)));
    color.copy(rock).lerp(deep, t);
    colors.push(color.r, color.g, color.b);
    return index;
  };

  const ringIndices: number[][] = rings.map((ring) => ring.map(writeVertex));
  const bottomIndex = writeVertex({ x: center.x, z: center.z, y: bottomY });

  const indices: number[] = [];
  const connect = (upper: number[], lower: number[], closed: boolean): void => {
    const count = upper.length;
    const limit = closed ? count : count - 1;
    for (let i = 0; i < limit; i++) {
      const next = (i + 1) % count;
      indices.push(upper[i], lower[next], lower[i]);
      indices.push(upper[i], upper[next], lower[next]);
    }
  };

  for (let r = 0; r < ringIndices.length - 1; r++) {
    connect(ringIndices[r], ringIndices[r + 1], true);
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

export function createIslandMesh(): Mesh {
  const terrain = buildTerrainGeometry();
  const skirt = buildSkirtGeometry();
  const merged = mergeGeometries([terrain, skirt]);
  if (!merged) {
    throw new Error('岛屿几何合并失败');
  }

  const material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
    metalness: 0,
  });

  return new Mesh(merged, material);
}
