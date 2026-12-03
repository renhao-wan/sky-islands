import { worldConfig } from '../config';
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
