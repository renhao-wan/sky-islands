import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
} from 'three';
import { lighthouseConfig } from '../config';
import { mulberry32 } from '../world/noise';

const vertexShader = `
  uniform float uTime;
  uniform float uStart;
  uniform float uLife;
  uniform float uLoop;
  uniform float uLoopPeriod;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    float age = uLoop > 0.5 ? mod(uTime - uStart, uLoopPeriod) : uTime - uStart;
    float t = clamp(age / uLife, 0.0, 1.0);
    vec3 p = aSeed * age;
    p.y -= 4.9 * age * age;
    vAlpha = age < 0.0 ? 0.0 : (1.0 - t);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = 6.0 * (300.0 / max(-mv.z, 1.0)) * (1.0 - t);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float edge = smoothstep(0.5, 0.3, d);
    gl_FragColor = vec4(uColor, vAlpha * uOpacity * edge);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface LighthouseParticles {
  points: Points;
  ignite(time: number): void;
  setLoop(loop: boolean): void;
  update(time: number): void;
  dispose(): void;
}

export function createLighthouseParticles(count: number, seed: number): LighthouseParticles {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const spread = 2 + rand() * 6;
    seeds[i * 3] = Math.cos(angle) * spread;
    seeds[i * 3 + 1] = 6 + rand() * 8;
    seeds[i * 3 + 2] = Math.sin(angle) * spread;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uStart: { value: -1000 },
      uLife: { value: lighthouseConfig.particleLife },
      uLoop: { value: 0 },
      uLoopPeriod: { value: lighthouseConfig.particleLoopPeriod },
      uColor: { value: new Color('#ffd9a0') },
      uOpacity: { value: 0.9 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;

  let disposed = false;

  return {
    points,
    ignite(time: number): void {
      material.uniforms.uStart.value = time;
      points.visible = true;
    },
    setLoop(loop: boolean): void {
      material.uniforms.uLoop.value = loop ? 1 : 0;
      if (loop) {
        points.visible = true;
      }
    },
    update(time: number): void {
      material.uniforms.uTime.value = time;
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      geometry.dispose();
      material.dispose();
    },
  };
}
