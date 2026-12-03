import { Color } from 'three';
import { terrainConfig } from '../config';

const sand = new Color(terrainConfig.colors.sand);
const grass = new Color(terrainConfig.colors.grass);
const rock = new Color(terrainConfig.colors.rock);
const snow = new Color(terrainConfig.colors.snow);

export function colorForHeight(hNorm: number, target: Color = new Color()): Color {
  const h = Math.min(1, Math.max(0, hNorm));
  const [t1, t2, t3] = terrainConfig.thresholds;
  const b = terrainConfig.blend;

  if (h < t1 - b) {
    return target.copy(sand);
  }
  if (h < t1 + b) {
    return target.copy(sand).lerp(grass, (h - (t1 - b)) / (2 * b));
  }
  if (h < t2 - b) {
    return target.copy(grass);
  }
  if (h < t2 + b) {
    return target.copy(grass).lerp(rock, (h - (t2 - b)) / (2 * b));
  }
  if (h < t3 - b) {
    return target.copy(rock);
  }
  if (h < t3 + b) {
    return target.copy(rock).lerp(snow, (h - (t3 - b)) / (2 * b));
  }
  return target.copy(snow);
}
