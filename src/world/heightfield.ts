import { worldConfig } from '../config';
import type { IslandSpec } from './cellHash';
import { PerlinNoise } from './noise';

const noise = new PerlinNoise(worldConfig.seed);

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function sampleHeight(x: number, z: number): number {
  const dx = x - worldConfig.center.x;
  const dz = z - worldConfig.center.z;
  const r = Math.sqrt(dx * dx + dz * dz) / worldConfig.radius;
  const mask = smoothstep(1.0, 0.6, r);
  const base = noise.fbm(x * worldConfig.noiseScale, z * worldConfig.noiseScale);
  return base * mask * worldConfig.amplitude;
}

export function isInsideIsland(x: number, z: number): boolean {
  const dx = x - worldConfig.center.x;
  const dz = z - worldConfig.center.z;
  return Math.sqrt(dx * dx + dz * dz) <= worldConfig.radius;
}

export function islandRadius(): number {
  return worldConfig.radius;
}

export function islandCenter(): { x: number; z: number } {
  return worldConfig.center;
}

export type HeightSampler = (x: number, z: number) => number;

export function createHeightSampler(spec: IslandSpec): HeightSampler {
  const noise = new PerlinNoise(spec.seed);
  return (x: number, z: number): number => {
    const dx = x - spec.centerX;
    const dz = z - spec.centerZ;
    const r = Math.sqrt(dx * dx + dz * dz) / spec.radius;
    if (r >= 1) {
      return 0;
    }
    const mask = smoothstep(1.0, 0.6, r);
    const base = noise.fbm(x * worldConfig.noiseScale, z * worldConfig.noiseScale);
    return base * mask * spec.amplitude;
  };
}
