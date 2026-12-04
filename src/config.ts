import type { ColorRepresentation } from 'three';
import type { WeatherConfig } from './world/weather';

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
  // 每座岛整体上下错落的海拔偏移：避免所有岛顶挤在同一高度线上。
  // 出生岛固定为 0，保证开场视线与玩法布局稳定。
  islandBaseYMin: -10,
  islandBaseYMax: 165,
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
  clearance: 2,
  spawnOffsetY: 100,
  speedFov: { baseFov: cameraConfig.fov, maxFov: 74, speedForMaxFov: 78 },
  // 姿态保持式飞行模型：W/S 压/拉机头，A/D 压坡盘旋，松手自动回平。
  flight: {
    trimSpeed: 34,
    // 最低速度留出足够前进感：拉杆减速也不会掉到近乎悬停。
    minSpeed: 20,
    maxSpeed: 88,
    // 俯冲可以压得更深，抬头幅度收窄，避免拉杆变成急刹后仰。
    maxPitch: (30 * Math.PI) / 180,
    maxClimbPitch: (18 * Math.PI) / 180,
    pitchRate: (50 * Math.PI) / 180,
    pitchReturnRate: (60 * Math.PI) / 180,
    maxBank: (44 * Math.PI) / 180,
    bankRate: (85 * Math.PI) / 180,
    bankReturnRate: (70 * Math.PI) / 180,
    gravity: 9.81,
    energyGain: 1.15,
    dragRate: 0.55,
    sinkRate: 2.4,
    turnGain: 1,
    // 机头方向跟随视角的阻尼速率：越小越「飘」，越大越跟手。
    headingFollowRate: 5,
    // 撞上岛体侧壁后保留的速度比例。
    impactSpeedLoss: 0.55,
  },
  // 贴地飞行时自动抬头的高度范围与强度（以俯仰输入量表示）。
  groundAssist: { range: 26, strength: 0.85 },
  view: {
    thirdDistance: 12,
    // 相机抬到机翼上方，看到的是翼面上表面而不是翼底。
    // 视线会同步下压同等角度（thirdPersonPitchOffset），机身仍留在画面中央。
    thirdHeight: 2.2,
    // 模型原点相对玩家位置：翼面在头顶，飞行员与 A 字架挂在下方。
    modelOffsetY: -0.2,
    // 第三人称相机与岛面之间保留的最小高度，防止贴山飞行时钻入地形。
    cameraGroundMargin: 0.9,
    // 相机弹簧跟随速度：转向时镜头平滑跟上，机身仍在画面中央。
    cameraFollowRate: 12,
    // 相机跟随机身坡度倾斜的比例。完全跟随（1.0）时机身相对画面反而看不出
    // 倾斜，0.35 让地平线明显侧倾，同时保留机身压坡的姿态读数。
    cameraRollScale: 0.35,
  },
  collision: {
    // 一帧内地形升高不超过该值视为顺坡爬升，超过则按侧壁撞回。
    stepTolerance: 8,
    pushMargin: 0.5,
    // 低于岛顶这么多米以内才参与侧壁碰撞，更深处视为从岛底飞过。
    pushDepth: 80,
  },
};

// 纵向循环：世界没有上下边界。玩家从云海下方继续下坠，
// 低于 bottom 时整体抬回 top。瞬移点紧贴云海下沿，并由全屏云雾遮住，
// 感觉像是穿进云层、再从高空云气里重新落下来。
export const worldWrapConfig = {
  bottom: -150,
  top: 520,
  // 距底部多少米内开始被云雾吞没；瞬移后同样用 fadeSeconds 秒淡出。
  veilRange: 120,
  veilFadeSeconds: 1.4,
};

export const thermalConfig = {
  radius: 34,
  height: 300,
  coreLift: 16,
  fadeIn: 0.12,
  fadeOut: 0.22,
};

export const checkpointConfig = {
  radius: 20,
  heightAbove: 55,
};

export const audioConfig = {
  maxSpeed: 55,
  windBaseHz: 300,
  windRangeHz: 900,
  windMaxGain: 0.08,
  // 雨声最大增益（雨强 1 时）。
  rainMaxGain: 0.05,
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
  // 未点亮的灯塔光柱只作为近处的地标提示：淡蓝、很低的不透明度，
  // 避免远处天空里立着一片说不清来源的光柱。
  beamDimColor: '#a9c9f2',
  beamLitColor: '#ffcf8a',
  beamDimOpacity: 0.12,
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

export const weatherConfig = {
  // 每阶段 210 秒，最后 25 秒与下一阶段交叉淡化。
  phaseSeconds: 210,
  transitionSeconds: 25,
  // 风向缓慢旋转，约 13 分钟转一圈。
  windDirectionRate: 0.008,
  windSpeed: { clear: 3, rain: 11, fog: 2, snow: 8, storm: 26 },
  turbulence: { clear: 0, rain: 0.25, fog: 0.08, snow: 0.35, storm: 0.9 },
  sinkBoost: { clear: 0, rain: 0.8, fog: 0.2, snow: 1.1, storm: 2.2 },
  fogDensity: { clear: 0.00035, rain: 0.0009, fog: 0.0028, snow: 0.0012, storm: 0.0014 },
  precipitation: { clear: 'none', rain: 'rain', fog: 'none', snow: 'snow', storm: 'rain' },
  // 220 m 起出现局部降雪，320 m 达到满强度。
  snowAltitude: { start: 220, full: 320 },
  // 高海拔降雪额外带来的下沉量。
  snowSink: 0.6,
  hurricane: {
    countMin: 3,
    countMax: 5,
    radiusMin: 170,
    radiusMax: 240,
    minDistanceFromSpawn: 400,
    maxDistanceFromSpawn: 1200,
    windMax: 16,
    // 切向风叠加的向心分量比例。
    inwardRatio: 0.25,
    turbulence: 1,
    rain: 1,
  },
  lightning: {
    intervalMin: 4,
    intervalMax: 9,
    flashSeconds: 0.12,
    // 雷声相对闪光的随机延迟。
    thunderDelayMin: 0.3,
    thunderDelayMax: 1.5,
  },
  // 所有天气叠加后的上限，保证可控。
  maxWindSpeed: 30,
  maxTurbulence: 1.4,
  maxFogDensity: 0.003,
  particles: {
    rain: {
      count: 1800,
      // 以相机为中心的粒子盒，半径 30 m；CPU 每帧只更新 uniform。
      box: { x: 60, y: 44, z: 60 },
      fallSpeed: 55,
      length: 1.4,
      opacity: 0.5,
      color: '#bcd6ee' as ColorRepresentation,
    },
    snow: {
      count: 2500,
      box: { x: 80, y: 52, z: 80 },
      fallSpeed: 2.4,
      size: 0.55,
      // 雪花水平飘动幅度，m。
      sway: 0.35,
      opacity: 0.85,
      color: '#ffffff' as ColorRepresentation,
    },
  },
  // 远处可辨识的暗色云柱。
  hurricaneColumn: {
    height: 420,
    color: '#3a4759' as ColorRepresentation,
    opacity: 0.2,
    visibleRange: 1600,
  },
  // 雾密度向目标逼近的速率（1/s）。
  fogApproachRate: 2,
  // 全屏闪电层：低于开始界面（10）与 HUD（20/30）。
  flashLayer: { zIndex: 5, opacity: 0.55 },
} satisfies WeatherConfig;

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
  // 白天的直射光与补光压一档：过亮的太阳会把岛面草色和云海冲成白片，
  // 岛屿轮廓与高度差反而看不清。
  sunLight: { color: '#fff2e0' as ColorRepresentation, intensity: 1.32 },
  hemi: {
    sky: '#bfd8ff' as ColorRepresentation,
    ground: '#c8b8a0' as ColorRepresentation,
    intensity: 0.42,
  },
  fog: { color: '#a8c2d8' as ColorRepresentation, density: 0.00035 },
  clouds: {
    // 云海跟着相机水平移动，尺寸取得比相机远裁剪面（4000）更大，
    // 边缘与远处的雾色过渡都推到视野尽头，看起来没有边界。
    size: 9000,
    segments: 32,
    height: -120,
    color: '#d8d2c4' as ColorRepresentation,
    shadowColor: '#93a7bc' as ColorRepresentation,
    fogColor: '#a8c2d8' as ColorRepresentation,
    edgeStart: 3000,
    edgeEnd: 3900,
    hazeStart: 2600,
    hazeEnd: 3700,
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
