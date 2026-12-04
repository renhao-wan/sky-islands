import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Points,
  ShaderMaterial,
  type Scene,
} from 'three';
import { mulberry32 } from '../world/noise';
import type { Thermal } from '../world/thermals';

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uRadius;
  attribute vec3 aSeed;
  varying float vAlpha;
  void main() {
    // 每个粒子按自己的相位循环上升，形成一圈圈向上翻卷的气流。
    float t = fract(uTime * 0.045 + aSeed.z);
    float y = t * uHeight;
    float radius =
      uRadius * (0.1 + 0.9 * sqrt(aSeed.x)) * (0.86 + 0.14 * sin(t * 12.0 + aSeed.y));
    float angle = aSeed.y + t * 6.2831 * 2.2;
    vec3 p = vec3(cos(angle) * radius, y, sin(angle) * radius);
    vAlpha = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.72, t);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (3.2 + 3.2 * aSeed.x) * (420.0 / max(-mv.z, 1.0));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float edge = smoothstep(0.5, 0.25, d);
    gl_FragColor = vec4(uColor, vAlpha * uOpacity * edge);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface ThermalVisuals {
  group: Group;
  update(time: number): void;
  dispose(): void;
}

const PARTICLES_PER_THERMAL = 200;

export function createThermalVisuals(
  scene: Scene,
  thermals: readonly Thermal[],
): ThermalVisuals {
  const group = new Group();
  group.name = 'thermals';
  scene.add(group);

  const materials: ShaderMaterial[] = [];
  const geometries: BufferGeometry[] = [];

  thermals.forEach((thermal, index) => {
    const rand = mulberry32(0x7a3f + index * 977);
    const seeds = new Float32Array(PARTICLES_PER_THERMAL * 3);
    for (let i = 0; i < PARTICLES_PER_THERMAL; i++) {
      seeds[i * 3] = rand();
      seeds[i * 3 + 1] = rand() * Math.PI * 2;
      seeds[i * 3 + 2] = rand();
    }

    const geometry = new BufferGeometry();
    // position 只是占位，实际位置在顶点着色器里由 aSeed 生成。
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(PARTICLES_PER_THERMAL * 3), 3),
    );
    geometry.setAttribute('aSeed', new BufferAttribute(seeds, 3));

    const material = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: thermal.topY - thermal.baseY },
        uRadius: { value: thermal.radius },
        uColor: { value: new Color('#ffd9a8') },
        uOpacity: { value: 0.8 },
      },
      transparent: true,
      depthWrite: false,
    });

    const points = new Points(geometry, material);
    points.position.set(thermal.x, thermal.baseY, thermal.z);
    points.frustumCulled = false;
    points.renderOrder = 2;
    group.add(points);

    materials.push(material);
    geometries.push(geometry);
  });

  let disposed = false;
  return {
    group,
    update(time: number): void {
      for (const material of materials) {
        material.uniforms.uTime.value = time;
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      for (const geometry of geometries) {
        geometry.dispose();
      }
      for (const material of materials) {
        material.dispose();
      }
      group.removeFromParent();
    },
  };
}
