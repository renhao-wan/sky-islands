import { Vector3, type Material, type Mesh } from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { renderConfig } from '../config';

export interface SkyRig {
  mesh: Sky;
  sunDirection: Vector3;
}

export function createSky(): SkyRig {
  const sky = new Sky();
  const d = renderConfig.sunDirection;
  const sunDirection = new Vector3(d.x, d.y, d.z).normalize();

  sky.scale.setScalar(renderConfig.sky.scale);

  const uniforms = sky.material.uniforms as unknown as {
    turbidity: { value: number };
    rayleigh: { value: number };
    mieCoefficient: { value: number };
    mieDirectionalG: { value: number };
    cloudCoverage: { value: number };
    showSunDisc: { value: number };
    sunPosition: { value: Vector3 };
  };
  uniforms.turbidity.value = renderConfig.sky.turbidity;
  uniforms.rayleigh.value = renderConfig.sky.rayleigh;
  uniforms.mieCoefficient.value = renderConfig.sky.mieCoefficient;
  uniforms.mieDirectionalG.value = renderConfig.sky.mieDirectionalG;
  uniforms.cloudCoverage.value = renderConfig.sky.cloudCoverage;
  uniforms.showSunDisc.value = renderConfig.sky.showSunDisc;
  uniforms.sunPosition.value.copy(sunDirection);

  return { mesh: sky, sunDirection };
}

export function disposeSky(mesh: Mesh): void {
  mesh.geometry.dispose();
  (mesh.material as Material).dispose();
}
