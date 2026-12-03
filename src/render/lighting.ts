import type { Color, Vector3 } from 'three';
import type { DayLightingState } from '../world/dayCycle';

export interface SkyUniformsLike {
  sunPosition: { value: Vector3 };
}

export interface SunLike {
  color: Color;
  intensity: number;
  position: Vector3;
}

export interface HemiLike {
  color: Color;
  groundColor: Color;
  intensity: number;
}

export interface FogLike {
  color: Color;
}

export interface CloudsLike {
  setPalette(color: Color, shadowColor: Color, fogColor: Color): void;
  setSunDirection(direction: Vector3): void;
}

export interface StarsLike {
  setOpacity(opacity: number): void;
}

export interface PostprocessingLike {
  setBloomStrength(strength: number): void;
}

export interface LightingTargets {
  skyUniforms: SkyUniformsLike;
  sun: SunLike;
  hemi: HemiLike;
  fog: FogLike;
  clouds: CloudsLike;
  stars: StarsLike;
  postprocessing: PostprocessingLike;
  renderer: { toneMappingExposure: number };
}

export const SUN_DISTANCE = 500;
const EXPOSURE_EPSILON = 0.005;

export function applyLighting(
  state: DayLightingState,
  targets: LightingTargets,
): void {
  targets.skyUniforms.sunPosition.value.copy(state.sunDirection);

  targets.sun.color.copy(state.sunColor);
  targets.sun.intensity = state.sunIntensity;
  targets.sun.position.copy(state.sunDirection).multiplyScalar(SUN_DISTANCE);

  targets.hemi.color.copy(state.hemiSky);
  targets.hemi.groundColor.copy(state.hemiGround);
  targets.hemi.intensity = state.hemiIntensity;

  targets.fog.color.copy(state.fogColor);

  targets.clouds.setPalette(
    state.cloudColor,
    state.cloudShadowColor,
    state.fogColor,
  );
  targets.clouds.setSunDirection(state.sunDirection);

  targets.stars.setOpacity(state.starOpacity);
  targets.postprocessing.setBloomStrength(state.bloomStrength);

  if (
    Math.abs(targets.renderer.toneMappingExposure - state.exposure) >
    EXPOSURE_EPSILON
  ) {
    targets.renderer.toneMappingExposure = state.exposure;
  }
}
