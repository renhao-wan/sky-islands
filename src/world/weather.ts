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
  hurricane: {
    countMin: number;
    countMax: number;
    radiusMin: number;
    radiusMax: number;
    minDistanceFromSpawn: number;
    maxDistanceFromSpawn: number;
    windMax: number;
    turbulence: number;
    rain: number;
  };
  lightning: { intervalMin: number; intervalMax: number; flashSeconds: number };
  maxWindSpeed: number;
  maxTurbulence: number;
  maxFogDensity: number;
  rainParticles: number;
  snowParticles: number;
}

export interface WeatherSample {
  kind: WeatherKind;
  /** 当前阶段在混合中的占比，过渡时为 0..1。 */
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
  let strength = 0;
  for (const zone of zones) {
    const distance = Math.hypot(x - zone.x, z - zone.z);
    strength = Math.max(strength, 1 - smoothstep(distance / zone.radius));
  }
  return strength;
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
    const next = kinds[(index + 1) % kinds.length];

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
    let precipitation =
      weight < 0.5
        ? config.precipitation[current]
        : config.precipitation[next];
    let precipitationIntensity = precipitation === 'none' ? 0 : 1;
    let lightning =
      (current === 'storm' ? 1 - weight : 0) +
      (next === 'storm' ? weight : 0);
    let hurricane = 0;

    // 高海拔局部降雪：飓风带内保持下雨，不被雪覆盖。
    const snow = snowStrengthAt(position.y, config);
    if (snow > 0 && precipitation !== 'rain') {
      precipitation = 'snow';
      precipitationIntensity = Math.max(precipitationIntensity, snow);
      sinkBoost += 0.6 * snow;
      fogDensity = Math.max(fogDensity, config.fogDensity.snow * snow);
    }

    const angle = config.windDirectionRate * t + phaseOffsets[index];
    let windX = Math.cos(angle) * windSpeed;
    let windZ = Math.sin(angle) * windSpeed;

    let bestZone: HurricaneZone | null = null;
    let bestStrength = 0;
    for (const zone of zones) {
      const strength =
        1 - smoothstep(Math.hypot(position.x - zone.x, position.z - zone.z) / zone.radius);
      if (strength > bestStrength) {
        bestStrength = strength;
        bestZone = zone;
      }
    }

    if (bestZone && bestStrength > 0) {
      hurricane = bestStrength;
      const dx = position.x - bestZone.x;
      const dz = position.z - bestZone.z;
      const distance = Math.hypot(dx, dz);
      // 风眼中心偏移为零，方向退化；用固定单位向量兜底，保证中心仍是最强。
      const nx = distance > 1e-6 ? dx / distance : 1;
      const nz = distance > 1e-6 ? dz / distance : 0;
      // 逆时针切向风 + 25% 向心分量，越靠近风眼越强。
      const gust = bestStrength * config.hurricane.windMax;
      windX += (-nz - nx * 0.25) * gust;
      windZ += (nx - nz * 0.25) * gust;
      turbulence = Math.max(turbulence, bestStrength * config.hurricane.turbulence);
      sinkBoost = Math.max(sinkBoost, bestStrength * config.sinkBoost.storm);
      fogDensity = Math.max(fogDensity, bestStrength * config.fogDensity.storm);
      lightning = Math.max(lightning, bestStrength);
      precipitation = 'rain';
      precipitationIntensity = Math.max(
        precipitationIntensity,
        bestStrength * config.hurricane.rain,
      );
    }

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
