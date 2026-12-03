import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { applyLighting, type LightingTargets } from './lighting';
import { createDayLightingState, sampleDayLighting } from '../world/dayCycle';
import { renderConfig } from '../config';

function fakeTargets() {
  const calls = { palette: 0, stars: 0, bloom: 0 };
  const targets: LightingTargets = {
    skyUniforms: { sunPosition: { value: new Vector3() } },
    sun: {
      color: new Color(),
      intensity: 0,
      position: new Vector3(),
    },
    hemi: {
      color: new Color(),
      groundColor: new Color(),
      intensity: 0,
    },
    fog: { color: new Color() },
    clouds: {
      setPalette: () => {
        calls.palette++;
      },
      setSunDirection: () => {},
    },
    stars: {
      setOpacity: () => {
        calls.stars++;
      },
    },
    postprocessing: {
      setBloomStrength: () => {
        calls.bloom++;
      },
    },
    renderer: { toneMappingExposure: 1 },
  };
  return { targets, calls };
}

describe('applyLighting', () => {
  it('把 t=0 状态写入所有目标', () => {
    const { targets, calls } = fakeTargets();
    const state = sampleDayLighting(0, renderConfig.dayCycle.maxElevationDeg, createDayLightingState());
    applyLighting(state, targets);
    expect(targets.sun.intensity).toBeCloseTo(state.sunIntensity, 6);
    expect(targets.sun.position.x).toBeCloseTo(state.sunDirection.x * 500, 6);
    expect(targets.hemi.intensity).toBeCloseTo(state.hemiIntensity, 6);
    expect(targets.fog.color.r).toBeCloseTo(state.fogColor.r, 6);
    expect(targets.skyUniforms.sunPosition.value.x).toBeCloseTo(
      state.sunDirection.x,
      6,
    );
    expect(calls.palette).toBe(1);
    expect(calls.stars).toBe(1);
    expect(calls.bloom).toBe(1);
  });

  it('曝光低于阈值变化时不重复写', () => {
    const { targets } = fakeTargets();
    const state = createDayLightingState();
    applyLighting(state, targets);
    const first = targets.renderer.toneMappingExposure;
    targets.renderer.toneMappingExposure = first + 0.001;
    applyLighting(state, targets);
    expect(targets.renderer.toneMappingExposure).toBeCloseTo(first + 0.001, 6);
  });

  it('曝光差异超过阈值时正向写回', () => {
    const { targets } = fakeTargets();
    const state = createDayLightingState();
    state.exposure = 0.75;
    targets.renderer.toneMappingExposure = 1;
    applyLighting(state, targets);
    expect(targets.renderer.toneMappingExposure).toBe(0.75);
  });
});
