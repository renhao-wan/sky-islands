import { describe, expect, it } from 'vitest';
import { createSky, disposeSky } from './sky';
import { renderConfig } from '../config';

describe('createSky', () => {
  it('返回 Sky mesh 与归一化太阳方向', () => {
    const { mesh, sunDirection } = createSky();
    expect(mesh).toBeDefined();
    expect(sunDirection.length()).toBeCloseTo(1, 6);
    disposeSky(mesh);
  });

  it('应用配置中的天空参数与太阳位置', () => {
    const { mesh, sunDirection } = createSky();
    const uniforms = mesh.material.uniforms as unknown as {
      turbidity: { value: number };
      rayleigh: { value: number };
      mieCoefficient: { value: number };
      mieDirectionalG: { value: number };
      cloudCoverage: { value: number };
      showSunDisc: { value: number };
      sunPosition: { value: { x: number; y: number; z: number } };
    };
    expect(uniforms.turbidity.value).toBe(renderConfig.sky.turbidity);
    expect(uniforms.rayleigh.value).toBe(renderConfig.sky.rayleigh);
    expect(uniforms.mieCoefficient.value).toBe(renderConfig.sky.mieCoefficient);
    expect(uniforms.mieDirectionalG.value).toBe(renderConfig.sky.mieDirectionalG);
    expect(uniforms.cloudCoverage.value).toBe(renderConfig.sky.cloudCoverage);
    expect(uniforms.showSunDisc.value).toBe(renderConfig.sky.showSunDisc);
    expect(uniforms.sunPosition.value.x).toBeCloseTo(sunDirection.x, 6);
    expect(uniforms.sunPosition.value.y).toBeCloseTo(sunDirection.y, 6);
    expect(uniforms.sunPosition.value.z).toBeCloseTo(sunDirection.z, 6);
    disposeSky(mesh);
  });
});
