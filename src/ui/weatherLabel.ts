import type { WeatherSample } from '../world/weather';

/** 飓风带/闪电达到该阈值时，HUD 优先显示「飓风」。 */
const HURRICANE_LABEL_THRESHOLD = 0.15;
const LIGHTNING_LABEL_THRESHOLD = 0.4;
/** 雾密度达到该值时显示「雾」；与雨/雪并存的过渡期也能正确反映能见度。 */
const FOG_LABEL_THRESHOLD = 0.0018;

/**
 * HUD 天气文案。按混合后的字段判断，而不是旧阶段 kind：
 * 过渡期 fogDensity 已经升高时应显示「雾」，storm 阶段即使尚未进入
 * 飓风带也应显示「飓风」。
 */
export function weatherLabel(sample: WeatherSample): string {
  if (
    sample.hurricane > HURRICANE_LABEL_THRESHOLD ||
    sample.lightning > LIGHTNING_LABEL_THRESHOLD
  ) {
    return '飓风';
  }
  if (sample.precipitation === 'snow') {
    return '雪';
  }
  if (sample.fogDensity >= FOG_LABEL_THRESHOLD) {
    return '雾';
  }
  if (sample.precipitation === 'rain') {
    return '雨';
  }
  return '晴';
}

/** 风的去向：0 = 北、90 = 东，顺时针（世界约定北 = -z）。 */
export function windDegrees(sample: Pick<WeatherSample, 'windX' | 'windZ'>): number {
  return (Math.atan2(sample.windX, -sample.windZ) * 180) / Math.PI;
}

/** HUD 天气文字的纯格式化：`雨 · 12 m/s`，风向由右侧箭头表示。 */
export function formatWeatherText(label: string, windSpeed: number): string {
  return `${label} · ${Math.round(windSpeed)} m/s`;
}
