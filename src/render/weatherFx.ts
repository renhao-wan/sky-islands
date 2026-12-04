import type { Scene } from 'three';
import { weatherConfig } from '../config';
import type { WeatherSample } from '../world/weather';

/** 指数雾密度向目标逼近，与帧率无关。 */
export function approachDensity(current: number, target: number, dt: number): number {
  const t = 1 - Math.exp(-weatherConfig.fogApproachRate * dt);
  return current + (target - current) * t;
}

/** 闪电亮度包络：起点最亮，0.12 秒内衰减到 0，中间带一次轻微回闪。 */
export function flashEnvelope(elapsed: number, duration: number): number {
  if (elapsed < 0 || elapsed >= duration) {
    return 0;
  }
  const t = elapsed / duration;
  return (1 - t) * (0.65 + 0.35 * Math.abs(Math.sin(t * Math.PI * 3)));
}

export interface WeatherFx {
  /** 每帧调用；返回 0..1 的闪电亮度。 */
  update(sample: WeatherSample, dt: number): number;
  dispose(): void;
}

export interface WeatherFxOptions {
  /** 每次闪电触发时回调，delaySeconds 是雷声相对闪光延迟。 */
  onLightning?: (delaySeconds: number) => void;
}

export function createWeatherFx(
  scene: Scene,
  options: WeatherFxOptions = {},
): WeatherFx {
  let nextStrike = 5;
  let flashElapsed = -1;

  return {
    update(sample: WeatherSample, dt: number): number {
      if (scene.fog && 'density' in scene.fog) {
        scene.fog.density = approachDensity(
          scene.fog.density,
          sample.fogDensity,
          dt,
        );
      }

      if (sample.lightning > 0) {
        nextStrike -= dt * sample.lightning;
        if (nextStrike <= 0) {
          flashElapsed = 0;
          nextStrike =
            weatherConfig.lightning.intervalMin +
            Math.random() *
              (weatherConfig.lightning.intervalMax - weatherConfig.lightning.intervalMin);
          options.onLightning?.(
            weatherConfig.lightning.thunderDelayMin +
              Math.random() *
                (weatherConfig.lightning.thunderDelayMax -
                  weatherConfig.lightning.thunderDelayMin),
          );
        }
      } else if (flashElapsed < 0) {
        nextStrike = Math.max(nextStrike, 2);
      }

      if (flashElapsed >= 0) {
        flashElapsed += dt;
        if (flashElapsed >= weatherConfig.lightning.flashSeconds) {
          flashElapsed = -1;
          return 0;
        }
        return flashEnvelope(flashElapsed, weatherConfig.lightning.flashSeconds);
      }
      return 0;
    },
    dispose(): void {
      // 不持有 GPU 资源，无需释放。
    },
  };
}

/** 全屏闪电层：独立 DOM，层级低于开始界面与 HUD。 */
export function createFlashLayer(container: HTMLElement): {
  set(level: number): void;
  dispose(): void;
} {
  const layer = document.createElement('div');
  layer.style.cssText =
    `position:fixed;inset:0;z-index:${weatherConfig.flashLayer.zIndex};` +
    'pointer-events:none;background:#eaf2ff;opacity:0;';
  container.appendChild(layer);
  return {
    set(level: number): void {
      const clamped = Math.max(0, Math.min(1, level));
      layer.style.opacity = String(clamped * weatherConfig.flashLayer.opacity);
    },
    dispose(): void {
      layer.remove();
    },
  };
}
