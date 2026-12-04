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
import {
  advanceDrift,
  createWeatherVisuals,
  particleVelocity,
  precipitationOffset,
} from './weatherVisuals';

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

describe('particleVelocity', () => {
  it('相对速度 = 风 − 玩家速度，竖直方向含下落速度', () => {
    const velocity = particleVelocity(3, -4, new Vector3(5, -2, 1), 55);
    expect(velocity.toArray()).toEqual([-2, -53, -5]);
  });

  it('没有玩家速度时只含风与下落', () => {
    const velocity = particleVelocity(3, -4, undefined, 2.4);
    expect(velocity.toArray()).toEqual([3, -2.4, -4]);
  });

  it('复用传入的 target', () => {
    const target = new Vector3();
    expect(particleVelocity(1, 2, undefined, 3, target)).toBe(target);
  });
});

describe('advanceDrift', () => {
  const box = new Vector3(1000, 1000, 1000);

  it('恒定速度下位移等于速度 × 时间', () => {
    const drift = advanceDrift(
      new Vector3(500, 500, 500),
      new Vector3(3, -4, 5),
      1,
      box,
    );
    expect(drift.toArray()).toEqual([503, 496, 505]);
  });

  it('速度分两段变化时等于分段积分', () => {
    const drift = new Vector3(500, 500, 500);
    advanceDrift(drift, new Vector3(1, 2, 3), 0.4, box);
    advanceDrift(drift, new Vector3(-2, 4, 0), 0.6, box);
    // 1×0.4 + (−2)×0.6 = −0.8；2×0.4 + 4×0.6 = 3.2；3×0.4 = 1.2。
    expect(drift.x).toBeCloseTo(500 - 0.8, 6);
    expect(drift.y).toBeCloseTo(500 + 3.2, 6);
    expect(drift.z).toBeCloseTo(500 + 1.2, 6);
  });

  it('累积结果与步长无关', () => {
    const velocity = new Vector3(3, -4, 5);
    const coarse = advanceDrift(new Vector3(), velocity, 1, box);
    const fine = new Vector3();
    for (let i = 0; i < 20; i++) {
      advanceDrift(fine, velocity, 0.05, box);
    }
    expect(fine.x).toBeCloseTo(coarse.x, 6);
    expect(fine.y).toBeCloseTo(coarse.y, 6);
    expect(fine.z).toBeCloseTo(coarse.z, 6);
  });

  it('负 dt 不产生 NaN，且不移动', () => {
    const drift = new Vector3(12, 34, 56);
    advanceDrift(drift, new Vector3(1, 2, 3), -3, box);
    expect(Number.isFinite(drift.x)).toBe(true);
    expect(Number.isFinite(drift.y)).toBe(true);
    expect(Number.isFinite(drift.z)).toBe(true);
    expect(drift.toArray()).toEqual([12, 34, 56]);
  });

  it('漂移量始终回绕到 [0, box) 内', () => {
    const drift = new Vector3();
    for (let i = 0; i < 100; i++) {
      advanceDrift(drift, new Vector3(-7, 13, -23), 0.37, box);
      expect(drift.x).toBeGreaterThanOrEqual(0);
      expect(drift.x).toBeLessThan(box.x);
      expect(drift.y).toBeGreaterThanOrEqual(0);
      expect(drift.y).toBeLessThan(box.y);
      expect(drift.z).toBeGreaterThanOrEqual(0);
      expect(drift.z).toBeLessThan(box.z);
    }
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
      0.5,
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
      0.25,
    );

    expect(rainPositions.version).toBe(rainVersion);
    expect(Array.from(rainPositions.array)).toEqual(rainBefore);
    expect(snowPositions.version).toBe(snowVersion);
    expect(Array.from(snowPositions.array)).toEqual(snowBefore);

    // 两帧的速度都参与两套粒子的 drift 累积：雨雪下落速度不同，必须各自积分。
    const rainBox = new Vector3(
      weatherConfig.particles.rain.box.x,
      weatherConfig.particles.rain.box.y,
      weatherConfig.particles.rain.box.z,
    );
    const snowBox = new Vector3(
      weatherConfig.particles.snow.box.x,
      weatherConfig.particles.snow.box.y,
      weatherConfig.particles.snow.box.z,
    );
    // 第二帧切换成雪后雨被隐藏，rain uniform 保留第一帧写入的值；
    // 内部 drift 仍在继续累积，只是不再拷贝到不可见的材质上。
    const expectedRainDrift = new Vector3();
    advanceDrift(
      expectedRainDrift,
      particleVelocity(
        3,
        -4,
        playerVelocity,
        weatherConfig.particles.rain.fallSpeed,
      ),
      0.5,
      rainBox,
    );
    const expectedSnowDrift = new Vector3();
    advanceDrift(
      expectedSnowDrift,
      particleVelocity(
        3,
        -4,
        playerVelocity,
        weatherConfig.particles.snow.fallSpeed,
      ),
      0.5,
      snowBox,
    );
    advanceDrift(
      expectedSnowDrift,
      particleVelocity(
        1,
        2,
        playerVelocity,
        weatherConfig.particles.snow.fallSpeed,
      ),
      0.25,
      snowBox,
    );

    const rainMaterial = rain.material as ShaderMaterial;
    expect((rainMaterial.uniforms.uWind.value as Vector2).x).toBeCloseTo(3);
    expect((rainMaterial.uniforms.uWind.value as Vector2).y).toBeCloseTo(-4);
    expect((rainMaterial.uniforms.uPlayerVelocity.value as Vector3).x).toBeCloseTo(5);
    expect((rainMaterial.uniforms.uPlayerVelocity.value as Vector3).y).toBeCloseTo(-2);
    expect((rainMaterial.uniforms.uPlayerVelocity.value as Vector3).z).toBeCloseTo(1);
    expect(rainMaterial.uniforms.uOpacity.value).toBeCloseTo(
      0.6 * weatherConfig.particles.rain.opacity,
    );
    const rainDrift = rainMaterial.uniforms.uDrift.value as Vector3;
    expect(rainDrift.x).toBeCloseTo(expectedRainDrift.x, 6);
    expect(rainDrift.y).toBeCloseTo(expectedRainDrift.y, 6);
    expect(rainDrift.z).toBeCloseTo(expectedRainDrift.z, 6);

    const snowMaterial = snow.material as ShaderMaterial;
    expect(snowMaterial.uniforms.uTime.value).toBe(3.5);
    expect((snowMaterial.uniforms.uWind.value as Vector2).x).toBeCloseTo(1);
    expect((snowMaterial.uniforms.uWind.value as Vector2).y).toBeCloseTo(2);
    expect((snowMaterial.uniforms.uPlayerVelocity.value as Vector3).x).toBeCloseTo(5);
    expect((snowMaterial.uniforms.uPlayerVelocity.value as Vector3).y).toBeCloseTo(-2);
    expect((snowMaterial.uniforms.uPlayerVelocity.value as Vector3).z).toBeCloseTo(1);
    expect(snowMaterial.uniforms.uOpacity.value).toBeCloseTo(
      0.8 * weatherConfig.particles.snow.opacity,
    );
    const snowDrift = snowMaterial.uniforms.uDrift.value as Vector3;
    expect(snowDrift.x).toBeCloseTo(expectedSnowDrift.x, 6);
    expect(snowDrift.y).toBeCloseTo(expectedSnowDrift.y, 6);
    expect(snowDrift.z).toBeCloseTo(expectedSnowDrift.z, 6);

    const particles = visuals.group.children[0];
    expect(particles.position.toArray()).toEqual(camera.toArray());
    visuals.dispose();
  });

  it('未传 dt 时用时间差兜底并 clamp 到 0.1 s', () => {
    const scene = new Scene();
    const visuals = createWeatherVisuals(scene, []);
    const { rain } = collectParticles(visuals.group);
    const camera = new Vector3();
    const rainSample = sample({
      precipitation: 'rain',
      precipitationIntensity: 1,
    });

    // 首帧没有上一帧时间，dt 取 0；第二帧时间跳变 0.5 s，被 clamp 到 0.1 s。
    visuals.update(rainSample, camera, 10);
    visuals.update(rainSample, camera, 10.5);

    const drift = (rain.material as ShaderMaterial).uniforms.uDrift.value as Vector3;
    const boxY = weatherConfig.particles.rain.box.y;
    expect(drift.y).toBeCloseTo(boxY - weatherConfig.particles.rain.fallSpeed * 0.1, 6);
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
