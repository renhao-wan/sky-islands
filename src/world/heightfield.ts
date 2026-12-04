import { worldConfig } from '../config';
import type { IslandSpec } from './cellHash';
import { PerlinNoise } from './noise';

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export type HeightSampler = (x: number, z: number) => number;

export function createHeightSampler(spec: IslandSpec): HeightSampler {
  const noise = new PerlinNoise(spec.seed);
  return (x: number, z: number): number => {
    const dx = x - spec.centerX;
    const dz = z - spec.centerZ;
    const r = Math.sqrt(dx * dx + dz * dz) / spec.radius;
    if (r >= 1) {
      return spec.baseY;
    }
    const mask = smoothstep(1.0, 0.6, r);
    const base = noise.fbm(x * worldConfig.noiseScale, z * worldConfig.noiseScale);
    return spec.baseY + base * mask * spec.amplitude;
  };
}
