import { describe, expect, it } from 'vitest';
import {
  LineSegments,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type BufferAttribute,
  type Group,
} from 'three';
import { weatherConfig } from '../config';
import type { WeatherSample } from '../world/weather';
import { createWeatherVisuals, precipitationOffset } from './weatherVisuals';

function sample(overrides: Partial<WeatherSample> = {}): WeatherSample {
  return {
    kind: 'rain',
    intensity: 1,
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
    ...overrides,
  };
}

describe('precipitationOffset', () => {
  it('结果始终落在盒子范围内', () => {
    const box = 60;
    for (let i = 0; i < 200; i++) {
      const value = precipitationOffset(i / 200, i * 0.1, 55, box);
      expect(value).toBeGreaterThanOrEqual(-box / 2);
      expect(value).toBeLessThan(box / 2);
    }
  });

  it('随时间推进在盒子内循环', () => {
    const box = 40;
    const a = precipitationOffset(0.3, 0, 10, box);
    const b = precipitationOffset(0.3, box / 10, 10, box);
    expect(a).toBeCloseTo(b, 6);
  });

  it('不同种子得到不同位置', () => {
    expect(precipitationOffset(0.1, 5, 30, 60)).not.toBeCloseTo(
      precipitationOffset(0.9, 5, 30, 60),
      3,
    );
  });

  it('负时间仍落在盒子范围内', () => {
    const value = precipitationOffset(0.4, -3, 55, 60);
    expect(value).toBeGreaterThanOrEqual(-30);
    expect(value).toBeLessThan(30);
  });
});

function collectParticles(group: Group): {
  rain: LineSegments;
  snow: Points;
} {
  const lineSegments: LineSegments[] = [];
  const points: Points[] = [];
  group.traverse((object) => {
    if (object instanceof LineSegments) {
      lineSegments.push(object);
    }
    if (object instanceof Points) {
      points.push(object);
    }
  });
  expect(lineSegments).toHaveLength(1);
  expect(points).toHaveLength(1);
  return { rain: lineSegments[0], snow: points[0] };
}

describe('GPU 驱动的雨雪粒子', () => {
  it('update 只更新 uniform，不重写顶点缓冲', () => {
    const scene = new Scene();
    const visuals = createWeatherVisuals(scene, []);
    const { rain, snow } = collectParticles(visuals.group);

    const rainPositions = rain.geometry.getAttribute('position') as BufferAttribute;
    const rainBefore = Array.from(rainPositions.array);
    const rainVersion = rainPositions.version;
    const snowPositions = snow.geometry.getAttribute('position') as BufferAttribute;
    const snowBefore = Array.from(snowPositions.array);
    const snowVersion = snowPositions.version;

    const camera = new Vector3(1, 2, 3);
    const playerVelocity = new Vector3(5, -2, 1);
    visuals.update(
      sample({
        precipitation: 'rain',
        precipitationIntensity: 0.6,
        windX: 3,
        windZ: -4,
      }),
      camera,
      2.5,
      playerVelocity,
    );
    visuals.update(
      sample({
        precipitation: 'snow',
        precipitationIntensity: 0.8,
        windX: 1,
        windZ: 2,
      }),
      camera,
      3.5,
      playerVelocity,
    );

    expect(rainPositions.version).toBe(rainVersion);
    expect(Array.from(rainPositions.array)).toEqual(rainBefore);
    expect(snowPositions.version).toBe(snowVersion);
    expect(Array.from(snowPositions.array)).toEqual(snowBefore);

    const rainMaterial = rain.material as ShaderMaterial;
    expect(rainMaterial.uniforms.uTime.value).toBe(2.5);
    expect((rainMaterial.uniforms.uWind.value as Vector2).x).toBeCloseTo(3);
    expect((rainMaterial.uniforms.uWind.value as Vector2).y).toBeCloseTo(-4);
    expect((rainMaterial.uniforms.uPlayerVelocity.value as Vector3).x).toBeCloseTo(5);
    expect(rainMaterial.uniforms.uOpacity.value).toBeCloseTo(
      0.6 * weatherConfig.particles.rain.opacity,
    );

    const snowMaterial = snow.material as ShaderMaterial;
    expect(snowMaterial.uniforms.uTime.value).toBe(3.5);
    expect(snowMaterial.uniforms.uOpacity.value).toBeCloseTo(
      0.8 * weatherConfig.particles.snow.opacity,
    );

    const particles = visuals.group.children[0];
    expect(particles.position.toArray()).toEqual(camera.toArray());
    visuals.dispose();
  });

  it('雨几何使用每顶点种子与端点标记，雪使用种子位置', () => {
    const scene = new Scene();
    const visuals = createWeatherVisuals(scene, []);
    const { rain, snow } = collectParticles(visuals.group);
    expect(rain.geometry.getAttribute('position').count).toBe(
      weatherConfig.particles.rain.count * 2,
    );
    expect(rain.geometry.getAttribute('aEndpoint').count).toBe(
      weatherConfig.particles.rain.count * 2,
    );
    expect(snow.geometry.getAttribute('position').count).toBe(
      weatherConfig.particles.snow.count,
    );
    visuals.dispose();
  });
});
