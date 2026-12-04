import { Color, Vector3 } from 'three';
import { renderConfig } from '../config';

export interface DayCycle {
  readonly time: number;
  update(dt: number): void;
}

export interface DayLightingState {
  sunDirection: Vector3;
  sunColor: Color;
  sunIntensity: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  fogColor: Color;
  cloudColor: Color;
  cloudShadowColor: Color;
  starOpacity: number;
  bloomStrength: number;
  exposure: number;
}

interface Keyframe {
  elevationDeg: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  cloudColor: string;
  cloudShadowColor: string;
  starOpacity: number;
  bloomStrength: number;
  exposure: number;
}

const DEG = Math.PI / 180;
const TWO_PI = Math.PI * 2;

// 从 W4 的起始方向反推高度角与方位角，保证 t=0 精确还原（不写死角度）。
const startDirection = new Vector3(
  renderConfig.sunDirection.x,
  renderConfig.sunDirection.y,
  renderConfig.sunDirection.z,
).normalize();
const startElevation = Math.asin(startDirection.y);
const startAzimuth = Math.atan2(startDirection.x, startDirection.z);

// el=40 一行必须等于 W4 的 renderConfig 值，测试会锚定这一点。
// 高度角取反推值，让 t=0 精确落在该关键帧（W4 方向对应约 40.14°）。
const KEYFRAMES: Keyframe[] = [
  {
    elevationDeg: 65,
    sunColor: '#fff2e0',
    sunIntensity: 1.35,
    hemiSky: '#bfd8ff',
    hemiGround: '#c8b8a0',
    hemiIntensity: 0.42,
    fogColor: '#a8c2d8',
    cloudColor: '#d8d2c4',
    cloudShadowColor: '#93a7bc',
    starOpacity: 0,
    bloomStrength: 0.08,
    exposure: 0.64,
  },
  {
    elevationDeg: startElevation / DEG,
    sunColor: '#fff2e0',
    sunIntensity: 1.32,
    hemiSky: '#bfd8ff',
    hemiGround: '#c8b8a0',
    hemiIntensity: 0.42,
    fogColor: '#a8c2d8',
    cloudColor: '#d8d2c4',
    cloudShadowColor: '#93a7bc',
    starOpacity: 0,
    bloomStrength: 0.1,
    exposure: 0.68,
  },
  {
    elevationDeg: 5,
    sunColor: '#ffb070',
    sunIntensity: 1.3,
    hemiSky: '#9fb0d8',
    hemiGround: '#b09a88',
    hemiIntensity: 0.5,
    fogColor: '#e0c09c',
    cloudColor: '#efd2b0',
    cloudShadowColor: '#8490ad',
    starOpacity: 0.15,
    bloomStrength: 0.3,
    exposure: 0.82,
  },
  {
    elevationDeg: -10,
    sunColor: '#4a5a8a',
    sunIntensity: 0.12,
    hemiSky: '#2a3a5a',
    hemiGround: '#1a2030',
    hemiIntensity: 0.25,
    fogColor: '#1b2438',
    cloudColor: '#2a3550',
    cloudShadowColor: '#141b2e',
    starOpacity: 1,
    bloomStrength: 0.3,
    exposure: 0.75,
  },
  {
    elevationDeg: -30,
    sunColor: '#4a5a8a',
    sunIntensity: 0.12,
    hemiSky: '#2a3a5a',
    hemiGround: '#1a2030',
    hemiIntensity: 0.25,
    fogColor: '#1b2438',
    cloudColor: '#2a3550',
    cloudShadowColor: '#141b2e',
    starOpacity: 1,
    bloomStrength: 0.3,
    exposure: 0.75,
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sunDirectionAt(
  time: number,
  maxElevationDeg: number,
  out: Vector3,
): Vector3 {
  const maxElevation = maxElevationDeg * DEG;
  // phase 由起点高度角反解，t=0 时 el 恰为 startElevation
  const phase = Math.asin(Math.min(1, startElevation / maxElevation)) / TWO_PI;
  const elevation = maxElevation * Math.sin(TWO_PI * (time + phase));
  const azimuth = startAzimuth + TWO_PI * time;
  const horizontal = Math.cos(elevation);
  return out.set(
    horizontal * Math.sin(azimuth),
    Math.sin(elevation),
    horizontal * Math.cos(azimuth),
  );
}

export function createDayLightingState(): DayLightingState {
  const start = KEYFRAMES[1];
  return {
    sunDirection: new Vector3(),
    sunColor: new Color(start.sunColor),
    sunIntensity: start.sunIntensity,
    hemiSky: new Color(start.hemiSky),
    hemiGround: new Color(start.hemiGround),
    hemiIntensity: start.hemiIntensity,
    fogColor: new Color(start.fogColor),
    cloudColor: new Color(start.cloudColor),
    cloudShadowColor: new Color(start.cloudShadowColor),
    starOpacity: start.starOpacity,
    bloomStrength: start.bloomStrength,
    exposure: start.exposure,
  };
}

function sampleKeyframes(elevationDeg: number): { a: Keyframe; b: Keyframe; t: number } {
  if (elevationDeg >= KEYFRAMES[0].elevationDeg) {
    return { a: KEYFRAMES[0], b: KEYFRAMES[0], t: 0 };
  }
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (elevationDeg <= a.elevationDeg && elevationDeg >= b.elevationDeg) {
      return {
        a,
        b,
        // a 的高度更高：el=a 时取 a 的值，el=b 时取 b 的值
        t: 1 - smoothstep(b.elevationDeg, a.elevationDeg, elevationDeg),
      };
    }
  }
  const last = KEYFRAMES[KEYFRAMES.length - 1];
  return { a: last, b: last, t: 0 };
}

const tmpColor = new Color();

export function sampleDayLighting(
  time: number,
  maxElevationDeg: number,
  out: DayLightingState,
): DayLightingState {
  sunDirectionAt(time, maxElevationDeg, out.sunDirection);
  const elevationDeg = Math.asin(out.sunDirection.y) / DEG;
  const { a, b, t } = sampleKeyframes(elevationDeg);

  out.sunColor.set(a.sunColor).lerp(tmpColor.set(b.sunColor), t);
  out.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, t);
  out.hemiSky.set(a.hemiSky).lerp(tmpColor.set(b.hemiSky), t);
  out.hemiGround.set(a.hemiGround).lerp(tmpColor.set(b.hemiGround), t);
  out.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, t);
  out.fogColor.set(a.fogColor).lerp(tmpColor.set(b.fogColor), t);
  out.cloudColor.set(a.cloudColor).lerp(tmpColor.set(b.cloudColor), t);
  out.cloudShadowColor
    .set(a.cloudShadowColor)
    .lerp(tmpColor.set(b.cloudShadowColor), t);
  out.starOpacity = lerp(a.starOpacity, b.starOpacity, t);
  out.bloomStrength = lerp(a.bloomStrength, b.bloomStrength, t);
  out.exposure = lerp(a.exposure, b.exposure, t);
  return out;
}

export function createDayCycle(cycleSeconds: number, startTime = 0): DayCycle {
  let time = ((startTime % 1) + 1) % 1;
  return {
    get time(): number {
      return time;
    },
    update(dt: number): void {
      time = (time + dt / cycleSeconds) % 1;
    },
  };
}
