import type { ColorRepresentation } from 'three';

export const worldConfig = {
  seed: 20261203,
  center: { x: 0, z: 0 },
  radius: 140,
  amplitude: 45,
  noiseScale: 0.012,
  segments: 128,

  // W2
  amplitudeBase: 45,
  cellSize: 200,
  islandChance: 0.55,
  radiusMin: 60,
  radiusMax: 140,
  heightScaleMin: 0.6,
  heightScaleMax: 1.4,
  activateRange: 1500,
  deactivateRange: 2000,
  scheduleInterval: 0.2,
  lodDistances: {
    lod0To1: 500,
    lod1To0: 450,
    lod1To2: 1100,
    lod2To1: 990,
  },
  fadeStart: 1300,
  fadeEnd: 1500,
};

export const terrainConfig = {
  thresholds: [0.18, 0.55, 0.8],
  blend: 0.02,
  colors: {
    sand: '#e8d5a3' as ColorRepresentation,
    grass: '#8fbc5a' as ColorRepresentation,
    rock: '#8a7f72' as ColorRepresentation,
    snow: '#f5f7fa' as ColorRepresentation,
    skirtDeep: '#7a6a56' as ColorRepresentation,
  },
};

export const playerConfig = {
  pushAccel: 60,
  verticalAccel: 40,
  damping: 0.98,
  clearance: 2,
  startOffsetY: 60,
  spawnOffsetY: 100,
};

export const cameraConfig = {
  fov: 60,
  near: 0.1,
  far: 4000,
};

export const lightingConfig = {
  background: '#bfd8e8' as ColorRepresentation,
  sunColor: '#ffffff' as ColorRepresentation,
  sunIntensity: 1.2,
  sunDirection: { x: -1, y: 2, z: 1 },
  hemiSky: '#d7ecff' as ColorRepresentation,
  hemiGround: '#c8b8a0' as ColorRepresentation,
  hemiIntensity: 1.3,
};
