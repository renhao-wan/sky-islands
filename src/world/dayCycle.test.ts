import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { renderConfig } from '../config';
import {
  createDayCycle,
  createDayLightingState,
  sampleDayLighting,
  sunDirectionAt,
} from './dayCycle';

const maxEl = renderConfig.dayCycle.maxElevationDeg;

function expectColorClose(actual: Color, expected: Color, digits = 5): void {
  expect(actual.r).toBeCloseTo(expected.r, digits);
  expect(actual.g).toBeCloseTo(expected.g, digits);
  expect(actual.b).toBeCloseTo(expected.b, digits);
}

describe('createDayCycle', () => {
  it('按 dt 推进并回绕到 [0,1)', () => {
    const cycle = createDayCycle(240, 0);
    cycle.update(120);
    expect(cycle.time).toBeCloseTo(0.5, 6);
    cycle.update(180);
    expect(cycle.time).toBeCloseTo(0.25, 6);
  });
});

describe('sunDirectionAt', () => {
  it('t=0 精确等于 W4 的归一化太阳方向', () => {
    const expected = new Vector3(
      renderConfig.sunDirection.x,
      renderConfig.sunDirection.y,
      renderConfig.sunDirection.z,
    ).normalize();
    const actual = sunDirectionAt(0, maxEl, new Vector3());
    expect(actual.x).toBeCloseTo(expected.x, 8);
    expect(actual.y).toBeCloseTo(expected.y, 8);
    expect(actual.z).toBeCloseTo(expected.z, 8);
    expect(actual.length()).toBeCloseTo(1, 8);
  });

  it('t=0.64 时太阳位于地平线以下', () => {
    const dir = sunDirectionAt(0.64, maxEl, new Vector3());
    expect(dir.y).toBeLessThan(0);
  });

  it('一天中太阳最高点接近 65°', () => {
    let maxY = -1;
    for (let i = 0; i < 1000; i++) {
      maxY = Math.max(maxY, sunDirectionAt(i / 1000, maxEl, new Vector3()).y);
    }
    expect(maxY).toBeCloseTo(Math.sin((maxEl * Math.PI) / 180), 2);
  });
});

describe('sampleDayLighting', () => {
  it('t=0 精确等于 W4 配置值', () => {
    const state = createDayLightingState();
    sampleDayLighting(0, maxEl, state);
    expectColorClose(state.sunColor, new Color(renderConfig.sunLight.color));
    expect(state.sunIntensity).toBeCloseTo(renderConfig.sunLight.intensity, 6);
    expect(state.hemiIntensity).toBeCloseTo(renderConfig.hemi.intensity, 6);
    expectColorClose(state.hemiSky, new Color(renderConfig.hemi.sky));
    expectColorClose(state.hemiGround, new Color(renderConfig.hemi.ground));
    expectColorClose(state.fogColor, new Color(renderConfig.fog.color));
    expectColorClose(state.cloudColor, new Color(renderConfig.clouds.color));
    expectColorClose(
      state.cloudShadowColor,
      new Color(renderConfig.clouds.shadowColor),
    );
    expect(state.starOpacity).toBe(0);
  });

  it('午夜星空不透明、曝光降低', () => {
    const state = createDayLightingState();
    sampleDayLighting(0.64, maxEl, state);
    expect(state.starOpacity).toBe(1);
    expect(state.exposure).toBeCloseTo(0.75, 6);
    expect(state.sunIntensity).toBeLessThan(0.2);
  });

  it('复用传入对象并返回同一引用', () => {
    const state = createDayLightingState();
    expect(sampleDayLighting(0.3, maxEl, state)).toBe(state);
  });

  it('白天比黄昏更亮', () => {
    const noon = sampleDayLighting(0.11, maxEl, createDayLightingState());
    const dusk = sampleDayLighting(0.37, maxEl, createDayLightingState());
    expect(noon.sunIntensity).toBeGreaterThan(dusk.sunIntensity);
  });

  it('所有输出为有限值，颜色分量在 [0,1]', () => {
    for (let i = 0; i < 20; i++) {
      const state = sampleDayLighting(i / 20, maxEl, createDayLightingState());
      for (const c of [
        state.sunColor,
        state.hemiSky,
        state.hemiGround,
        state.fogColor,
        state.cloudColor,
        state.cloudShadowColor,
      ]) {
        for (const v of [c.r, c.g, c.b]) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
      expect(Number.isFinite(state.starOpacity)).toBe(true);
      expect(Number.isFinite(state.bloomStrength)).toBe(true);
      expect(Number.isFinite(state.exposure)).toBe(true);
    }
  });
});
