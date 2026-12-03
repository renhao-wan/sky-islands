import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import { renderConfig } from '../config';
import { mulberry32 } from '../world/noise';

const vertexShader = `
  attribute float aPhase;
  attribute float aScale;
  uniform float uTime;
  uniform float uTwinkleSpeed;
  varying float vTwinkle;

  void main() {
    vTwinkle = 1.0 + 0.35 * sin(uTime * uTwinkleSpeed + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aScale * (6000.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float d = length(centered);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(uColor, soft * uOpacity * vTwinkle);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createStars(): {
  mesh: Points;
  setOpacity(opacity: number): void;
  update(position: Vector3, time: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.stars;
  const rand = mulberry32(0x51a7e5);
  const count = cfg.count;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const scales = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const y = 0.02 + rand() * 0.98;
    const ring = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(theta) * ring * cfg.radius;
    positions[i * 3 + 1] = y * cfg.radius;
    positions[i * 3 + 2] = Math.sin(theta) * ring * cfg.radius;
    phases[i] = rand() * Math.PI * 2;
    scales[i] = 0.6 + rand() * 1.0;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));
  geometry.setAttribute('aScale', new BufferAttribute(scales, 1));

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uTwinkleSpeed: { value: cfg.twinkleSpeed },
      uColor: { value: new Color(cfg.color) },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const mesh = new Points(geometry, material);
  mesh.visible = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    setOpacity(opacity: number): void {
      material.uniforms.uOpacity.value = opacity;
      mesh.visible = opacity >= 0.01;
    },
    update(position: Vector3, time: number): void {
      mesh.position.copy(position);
      material.uniforms.uTime.value = time;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
}
