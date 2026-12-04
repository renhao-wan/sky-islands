import type { WeatherSample } from '../world/weather';

export interface MutableVelocity {
  x: number;
  y: number;
  z: number;
}

/**
 * 地速 = 空速 + 风。flightVelocity 每帧重写 velocity，
 * 所以这里直接相加不会累积；额外下沉从竖直速度里扣除。
 */
export function applyWeatherToVelocity(
  velocity: MutableVelocity,
  sample: WeatherSample,
): void {
  velocity.x += sample.windX;
  velocity.z += sample.windZ;
  velocity.y -= sample.sinkBoost;
}

/**
 * 气流颠簸：两组不同频率的正弦叠加，强度 1 时俯仰约 ±2.9°、坡度约 ±3.4°。
 * 只作为姿态目标值参与平滑，不改飞行状态本身。
 */
export function turbulenceOffset(
  time: number,
  strength: number,
): { pitch: number; bank: number } {
  if (strength <= 0) {
    return { pitch: 0, bank: 0 };
  }
  return {
    pitch:
      (Math.sin(time * 3.1) * 0.6 + Math.sin(time * 7.3 + 1.2) * 0.4) *
      0.05 *
      strength,
    bank:
      (Math.sin(time * 4.7 + 0.5) * 0.6 + Math.sin(time * 9.1 + 2.1) * 0.4) *
      0.06 *
      strength,
  };
}
