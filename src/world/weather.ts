import type { ColorRepresentation } from 'three';
import { weatherConfig } from '../config';
import { mulberry32 } from './noise';

export type WeatherKind = 'clear' | 'rain' | 'fog' | 'snow' | 'storm';
export type PrecipitationKind = 'none' | 'rain' | 'snow';

export const WEATHER_KINDS: readonly WeatherKind[] = [
  'clear',
  'rain',
  'fog',
  'snow',
  'storm',
];

export interface WeatherConfig {
  phaseSeconds: number;
  transitionSeconds: number;
  windDirectionRate: number;
  windSpeed: Record<WeatherKind, number>;
  turbulence: Record<WeatherKind, number>;
  sinkBoost: Record<WeatherKind, number>;
  fogDensity: Record<WeatherKind, number>;
  precipitation: Record<WeatherKind, PrecipitationKind>;
  snowAltitude: { start: number; full: number };
  snowSink: number;
  hurricane: {
    countMin: number;
    countMax: number;
    radiusMin: number;
    radiusMax: number;
    minDistanceFromSpawn: number;
    maxDistanceFromSpawn: number;
    windMax: number;
    inwardRatio: number;
    turbulence: number;
    rain: number;
  };
  lightning: {
    intervalMin: number;
    intervalMax: number;
    flashSeconds: number;
    thunderDelayMin: number;
    thunderDelayMax: number;
  };
  maxWindSpeed: number;
  maxTurbulence: number;
  maxFogDensity: number;
  particles: {
    rain: {
      count: number;
      box: { x: number; y: number; z: number };
      fallSpeed: number;
      length: number;
      opacity: number;
      color: ColorRepresentation;
    };
    snow: {
      count: number;
      box: { x: number; y: number; z: number };
      fallSpeed: number;
      size: number;
      sway: number;
      opacity: number;
      color: ColorRepresentation;
    };
  };
  hurricaneColumn: {
    height: number;
    color: ColorRepresentation;
    opacity: number;
    visibleRange: number;
  };
  fogApproachRate: number;
  flashLayer: { zIndex: number; opacity: number };
}

export interface WeatherSample {
  kind: WeatherKind;
  /**
   * 当前阶段在混合中的占比，过渡时为 0..1。
   * 阶段边界处会从 0 跳到 1，仅作调试/展示用。
   */
  intensity: number;
  windX: number;
  windZ: number;
  windSpeed: number;
  turbulence: number;
  sinkBoost: number;
  fogDensity: number;
  precipitation: PrecipitationKind;
  precipitationIntensity: number;
  lightning: number;
  hurricane: number;
}

export interface HurricaneZone {
  x: number;
  z: number;
  radius: number;
}

export interface WeatherField {
  kinds: readonly WeatherKind[];
  zones: readonly HurricaneZone[];
  phaseAt(time: number): WeatherKind;
  sample(
    position: { x: number; y: number; z: number },
    time: number,
    target?: WeatherSample,
  ): WeatherSample;
}

function smoothstep(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 风眼中心偏移趋近 0 时，方向向量退化的判定阈值。 */
const EYE_EPSILON = 1e-6;

/** 按最短弧插值角度，避免跨 0/2π 时反向旋转。 */
function lerpAngle(a: number, b: number, t: number): number {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
}

interface ZoneStrength {
  zone: HurricaneZone | null;
  strength: number;
}

/** 遍历飓风带，返回强度最高的一条及其强度。 */
function strongestZoneAt(
  zones: readonly HurricaneZone[],
  x: number,
  z: number,
): ZoneStrength {
  let zone: HurricaneZone | null = null;
  let strength = 0;
  for (const candidate of zones) {
    const candidateStrength =
      1 - smoothstep(Math.hypot(x - candidate.x, z - candidate.z) / candidate.radius);
    if (candidateStrength > strength) {
      strength = candidateStrength;
      zone = candidate;
    }
  }
  return { zone, strength };
}

export function snowStrengthAt(
  y: number,
  config: WeatherConfig = weatherConfig,
): number {
  const { start, full } = config.snowAltitude;
  if (y <= start) {
    return 0;
  }
  if (y >= full) {
    return 1;
  }
  return (y - start) / (full - start);
}

export function hurricaneStrengthAt(
  zones: readonly HurricaneZone[],
  x: number,
  z: number,
): number {
  return strongestZoneAt(zones, x, z).strength;
}

function shuffleKinds(seed: number): WeatherKind[] {
  const rand = mulberry32(seed);
  const kinds = [...WEATHER_KINDS];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = tmp;
  }
  return kinds;
}

function createHurricaneZones(
  seed: number,
  spawn: { x: number; z: number },
  config: WeatherConfig,
): HurricaneZone[] {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const hurricane = config.hurricane;
  const count =
    hurricane.countMin +
    Math.floor(rand() * (hurricane.countMax - hurricane.countMin + 1));
  const zones: HurricaneZone[] = [];
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 32; attempt++) {
      const angle = rand() * Math.PI * 2;
      const distance =
        hurricane.minDistanceFromSpawn +
        rand() * (hurricane.maxDistanceFromSpawn - hurricane.minDistanceFromSpawn);
      const x = spawn.x + Math.cos(angle) * distance;
      const z = spawn.z + Math.sin(angle) * distance;
      const radius =
        hurricane.radiusMin + rand() * (hurricane.radiusMax - hurricane.radiusMin);
      const clear = zones.every(
        (zone) => Math.hypot(x - zone.x, z - zone.z) > radius + zone.radius,
      );
      if (clear) {
        zones.push({ x, z, radius });
        break;
      }
    }
  }
  return zones;
}

function emptySample(): WeatherSample {
  return {
    kind: 'clear',
    intensity: 0,
    windX: 0,
    windZ: 0,
    windSpeed: 0,
    turbulence: 0,
    sinkBoost: 0,
    fogDensity: 0,
    precipitation: 'none',
    precipitationIntensity: 0,
    lightning: 0,
    hurricane: 0,
  };
}

export function createWeather(
  seed: number,
  spawn: { x: number; z: number },
  config: WeatherConfig = weatherConfig,
): WeatherField {
  const kinds = shuffleKinds(seed);
  const offsetRand = mulberry32(seed ^ 0x85ebca6b);
  const phaseOffsets = kinds.map(() => offsetRand() * Math.PI * 2);
  const zones = createHurricaneZones(seed, spawn, config);

  const phaseAt = (time: number): WeatherKind => {
    const index = Math.floor(Math.max(0, time) / config.phaseSeconds) % kinds.length;
    return kinds[index];
  };

  const sample = (
    position: { x: number; y: number; z: number },
    time: number,
    target?: WeatherSample,
  ): WeatherSample => {
    const t = Math.max(0, time);
    const rawIndex = Math.floor(t / config.phaseSeconds);
    const index = rawIndex % kinds.length;
    const local = t - rawIndex * config.phaseSeconds;
    const transitionStart = config.phaseSeconds - config.transitionSeconds;
    const weight =
      local <= transitionStart
        ? 0
        : smoothstep((local - transitionStart) / config.transitionSeconds);
    const current = kinds[index];
    const nextIndex = (index + 1) % kinds.length;
    const next = kinds[nextIndex];

    let windSpeed = lerp(config.windSpeed[current], config.windSpeed[next], weight);
    let turbulence = lerp(
      config.turbulence[current],
      config.turbulence[next],
      weight,
    );
    let sinkBoost = lerp(config.sinkBoost[current], config.sinkBoost[next], weight);
    let fogDensity = lerp(
      config.fogDensity[current],
      config.fogDensity[next],
      weight,
    );
    // 降水贡献：当前阶段与下一阶段对雨/雪的贡献用同一个 smoothstep 权重
    // 线性混合，强度因此连续变化，不会在过渡中点硬切。
    const currentPrecip = config.precipitation[current];
    const nextPrecip = config.precipitation[next];
    let rainContribution =
      (currentPrecip === 'rain' ? 1 - weight : 0) +
      (nextPrecip === 'rain' ? weight : 0);
    let snowContribution =
      (currentPrecip === 'snow' ? 1 - weight : 0) +
      (nextPrecip === 'snow' ? weight : 0);
    let lightning =
      (current === 'storm' ? 1 - weight : 0) +
      (next === 'storm' ? weight : 0);
    let hurricane = 0;

    const angle =
      config.windDirectionRate * t +
      lerpAngle(phaseOffsets[index], phaseOffsets[nextIndex], weight);
    let windX = Math.cos(angle) * windSpeed;
    let windZ = Math.sin(angle) * windSpeed;

    const { zone: bestZone, strength: bestStrength } = strongestZoneAt(
      zones,
      position.x,
      position.z,
    );

    if (bestZone && bestStrength > 0) {
      hurricane = bestStrength;
      const dx = position.x - bestZone.x;
      const dz = position.z - bestZone.z;
      const distance = Math.hypot(dx, dz);
      // 风眼中心偏移为零，方向退化；用固定单位向量兜底，保证中心仍是最强。
      const nx = distance > EYE_EPSILON ? dx / distance : 1;
      const nz = distance > EYE_EPSILON ? dz / distance : 0;
      // 逆时针切向风 + 向心分量，越靠近风眼越强。
      const gust = bestStrength * config.hurricane.windMax;
      const inward = config.hurricane.inwardRatio;
      windX += (nz - nx * inward) * gust;
      windZ += (-nx - nz * inward) * gust;
      turbulence = Math.max(turbulence, bestStrength * config.hurricane.turbulence);
      sinkBoost = Math.max(sinkBoost, bestStrength * config.sinkBoost.storm);
      fogDensity = Math.max(fogDensity, bestStrength * config.fogDensity.storm);
      lightning = Math.max(lightning, bestStrength);
      // 飓风带内保持降雨：雨贡献取全局与飓风的较大值；全局雪贡献
      // 随 hurricane 强度平滑淡出，避免带边界处硬切。
      rainContribution = Math.max(
        rainContribution,
        bestStrength * config.hurricane.rain,
      );
      snowContribution *= 1 - bestStrength;
    }

    // 高海拔局部降雪：降雨（含飓风带降雨）与局部雪互斥，
    // 局部雪随雨贡献连续淡出，不再在刚进带时瞬间清零。
    const snow = snowStrengthAt(position.y, config);
    if (snow > 0 && rainContribution < 1) {
      const localSnow = snow * (1 - rainContribution);
      snowContribution = Math.max(snowContribution, localSnow);
      sinkBoost += config.snowSink * localSnow;
      fogDensity = Math.max(fogDensity, config.fogDensity.snow * localSnow);
    }

    let precipitation: PrecipitationKind;
    if (rainContribution <= 0 && snowContribution <= 0) {
      precipitation = 'none';
    } else if (rainContribution >= snowContribution) {
      precipitation = 'rain';
    } else {
      precipitation = 'snow';
    }
    const precipitationIntensity = Math.max(rainContribution, snowContribution);

    const length = Math.hypot(windX, windZ);
    if (length > config.maxWindSpeed) {
      const scale = config.maxWindSpeed / length;
      windX *= scale;
      windZ *= scale;
    }

    const result = target ?? emptySample();
    result.kind = current;
    result.intensity = 1 - weight;
    result.windX = windX;
    result.windZ = windZ;
    result.windSpeed = Math.min(length, config.maxWindSpeed);
    result.turbulence = Math.min(turbulence, config.maxTurbulence);
    result.sinkBoost = sinkBoost;
    result.fogDensity = Math.min(fogDensity, config.maxFogDensity);
    result.precipitation = precipitation;
    result.precipitationIntensity = precipitationIntensity;
    result.lightning = lightning;
    result.hurricane = hurricane;
    return result;
  };

  return { kinds, zones, phaseAt, sample };
}
