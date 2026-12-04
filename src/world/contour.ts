import type { IslandSpec } from './cellHash';

// 岛屿轮廓的确定性扰动：同一 seed 每次生成一致的、非圆形边缘。
// 地形顶点、散布采样与地面粗筛都必须使用同一份轮廓，避免可见边缘与逻辑边缘不一致。
export function islandContourScale(spec: IslandSpec, angle: number): number {
  const phase = spec.seed * 0.00013;
  const wobble =
    Math.sin(angle * 3 + phase) * 0.055 +
    Math.sin(angle * 5 - phase * 1.7) * 0.035 +
    Math.sin(angle * 8 + phase * 0.6) * 0.02;
  return 0.88 + wobble;
}
