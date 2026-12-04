import type { ColorRepresentation } from 'three';

export const worldConfig = {
  seed: 20261203,
  noiseScale: 0.012,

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
    grass: '#7fa952' as ColorRepresentation,
    rock: '#8a7f72' as ColorRepresentation,
    snow: '#f5f7fa' as ColorRepresentation,
    skirtDeep: '#7a6a56' as ColorRepresentation,
  },
};

export const cameraConfig = {
  fov: 60,
  near: 0.1,
  far: 4000,
};

export const playerConfig = {
  pushAccel: 120,
  verticalAccel: 80,
  damping: 0.98,
  clearance: 2,
  spawnOffsetY: 100,
  speedFov: { baseFov: cameraConfig.fov, maxFov: 74, speedForMaxFov: 110 },
  roll: { maxRoll: (8 * Math.PI) / 180, speedForMaxRoll: 30 },
  view: {
    thirdDistance: 12,
    thirdHeight: 4.5,
    // 模型原点相对玩家位置：翼面在头顶，飞行员与 A 字架挂在下方。
    modelOffsetY: -0.2,
    // 第三人称相机与岛面之间保留的最小高度，防止贴山飞行时钻入地形。
    cameraGroundMargin: 0.9,
  },
  collision: {
    // 一帧内地形升高不超过该值视为顺坡爬升，超过则按侧壁撞回。
    stepTolerance: 8,
    pushMargin: 0.5,
    // 低于岛顶这么多米以内才参与侧壁碰撞，更深处视为从岛底飞过。
    pushDepth: 80,
  },
};

export const cloudFloorConfig = {
  topY: -115,
  influenceHeight: 40,
  pushAccel: 220,
  horizontalDamping: 0.98,
};

export const audioConfig = {
  maxSpeed: 55,
  windBaseHz: 300,
  windRangeHz: 900,
  windMaxGain: 0.08,
  smoothing: 0.15,
};

export const lighthouseConfig = {
  countMin: 5,
  countMax: 7,
  minDistance: 400,
  maxDistance: 1200,
  scanRadiusInCells: 3,
  fallbackScanRadiusInCells: 5,
  igniteRadius: 30,
  igniteHeight: 60,
  towerHeight: 18,
  beamHeight: 300,
  beamRadius: 7,
  beamDimColor: '#5c9cff',
  beamLitColor: '#ffcf8a',
  beamDimOpacity: 0.55,
  beamLitOpacity: 0.62,
  beamCompletionBoost: 0.6,
  visibleRange: 1500,
  litFadeSeconds: 0.4,
  particleCount: 120,
  particleLife: 1.5,
  particleLoopPeriod: 2,
  completionSeconds: 4,
  cloudDissolveRadius: 6000,
};

export const renderConfig = {
  sunDirection: { x: -0.55, y: 0.55, z: 0.35 },
  sky: {
    turbidity: 6,
    rayleigh: 2,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.8,
    scale: 450000,
    // three 0.187 的 Sky 内建一层 fbm 云与太阳盘；显式 pin 住默认值，避免升级后画面静默变化
    cloudCoverage: 0.4,
    showSunDisc: 1,
  },
  sunLight: { color: '#fff2e0' as ColorRepresentation, intensity: 2.0 },
  hemi: {
    sky: '#bfd8ff' as ColorRepresentation,
    ground: '#c8b8a0' as ColorRepresentation,
    intensity: 0.8,
  },
  fog: { color: '#cfe3f2' as ColorRepresentation, density: 0.00035 },
  clouds: {
    size: 4000,
    segments: 32,
    height: -120,
    color: '#f3ead9' as ColorRepresentation,
    shadowColor: '#9fb3c8' as ColorRepresentation,
    fogColor: '#cfe3f2' as ColorRepresentation,
    edgeStart: 1500,
    edgeEnd: 2000,
  },
  scatter: {
    maxDistance: 1100,
    treeRatio: 0.5,
    bushRatio: 0.2,
    grassPerIsland: 80,
    minScale: 0.6,
    maxScale: 1.4,
  },
  dayCycle: {
    cycleSeconds: 240,
    maxElevationDeg: 65,
    startTime: 0,
  },
  stars: {
    count: 1200,
    radius: 2500,
    color: '#dfe8ff' as ColorRepresentation,
    twinkleSpeed: 1.5,
  },
  postprocessing: {
    enabled: true,
    bloomRadius: 0.6,
    bloomThreshold: 5,
  },
};
