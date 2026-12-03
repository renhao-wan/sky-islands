export type LodLevel = 0 | 1 | 2;

export const LOD_SEGMENTS = [128, 64, 32] as const;

export interface LodDistances {
  lod0To1: number;
  lod1To0: number;
  lod1To2: number;
  lod2To1: number;
}

export function selectLod(distance: number, current: LodLevel, d: LodDistances): LodLevel {
  if (current === 0) {
    return distance > d.lod0To1 ? 1 : 0;
  }
  if (current === 1) {
    if (distance < d.lod1To0) {
      return 0;
    }
    if (distance > d.lod1To2) {
      return 2;
    }
    return 1;
  }
  return distance < d.lod2To1 ? 1 : 2;
}

export function lodForDistance(distance: number): LodLevel {
  if (distance > 1100) return 2;
  if (distance > 500) return 1;
  return 0;
}

export function lodOpacity(distance: number, fadeStart: number, fadeEnd: number): number {
  if (distance <= fadeStart) {
    return 1;
  }
  if (distance >= fadeEnd) {
    return 0;
  }
  return 1 - (distance - fadeStart) / (fadeEnd - fadeStart);
}
