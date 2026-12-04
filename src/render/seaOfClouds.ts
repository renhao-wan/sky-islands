import {
  Color,
  FrontSide,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { renderConfig } from '../config';

export function cloudEdgeFade(distance: number, start: number, end: number): number {
  if (distance <= start) return 1;
  if (distance >= end) return 0;
  return 1 - (distance - start) / (end - start);
}

const vertexShader = `
  uniform float uTime;
  varying vec2 vWorldXZ;

  void main() {
    vec3 p = position;
    p.y += sin(p.x * 0.004 + uTime * 0.15) * 2.0
         + sin(p.z * 0.005 - uTime * 0.11) * 1.5;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform vec3 uSunDirection;
  uniform vec3 uCloudColor;
  uniform vec3 uShadowColor;
  uniform vec3 uFogColor;
  uniform float uOpacity;
  uniform vec2 uCameraXZ;
  uniform float uEdgeStart;
  uniform float uEdgeEnd;
  uniform float uHazeStart;
  uniform float uHazeEnd;
  uniform float uDissolveRadius;
  varying vec2 vWorldXZ;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p *= 2.0;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vWorldXZ;
    vec2 drift1 = vec2(uTime * 0.008, uTime * 0.004);
    vec2 drift2 = vec2(-uTime * 0.012, uTime * 0.006);

    float n1 = fbm(uv * 0.0035 + drift1);
    float n2 = fbm(uv * 0.0055 + drift2);
    float density = n1 * 0.65 + n2 * 0.45;
    float cloud = smoothstep(0.28, 0.62, density);

    float dx = fbm((uv + vec2(8.0, 0.0)) * 0.0035 + drift1)
             - fbm((uv - vec2(8.0, 0.0)) * 0.0035 + drift1);
    vec2 sunFlat = normalize(uSunDirection.xz + vec2(1e-5));
    float light = clamp(0.5 + dx * 4.0 * dot(sunFlat, vec2(1.0, 0.0)), 0.0, 1.0);
    vec3 color = mix(uShadowColor, uCloudColor, light);

    float dist = distance(uv, uCameraXZ);
    float edge = 1.0 - smoothstep(uEdgeStart, uEdgeEnd, dist);
    color = mix(color, uFogColor, smoothstep(uHazeStart, uHazeEnd, dist));

    float alpha = cloud * uOpacity * edge;
    float dissolve = smoothstep(uDissolveRadius - 300.0, uDissolveRadius,
                                distance(vWorldXZ, vec2(0.0)));
    alpha *= dissolve;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSeaOfClouds(): {
  mesh: Mesh;
  update(time: number, cameraX: number, cameraZ: number): void;
  setPalette(color: Color, shadowColor: Color, fogColor: Color): void;
  setSunDirection(direction: Vector3): void;
  setDissolve(radius: number): void;
  dispose(): void;
} {
  const cfg = renderConfig.clouds;
  const geometry = new PlaneGeometry(cfg.size, cfg.size, cfg.segments, cfg.segments);
  geometry.rotateX(-Math.PI / 2);

  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uSunDirection: {
        value: new Vector3(
          renderConfig.sunDirection.x,
          renderConfig.sunDirection.y,
          renderConfig.sunDirection.z,
        ).normalize(),
      },
      uCloudColor: { value: new Color(cfg.color) },
      uShadowColor: { value: new Color(cfg.shadowColor) },
      uFogColor: { value: new Color(cfg.fogColor) },
      uOpacity: { value: 1 },
      uCameraXZ: { value: new Vector2() },
      uEdgeStart: { value: cfg.edgeStart },
      uEdgeEnd: { value: cfg.edgeEnd },
      uHazeStart: { value: cfg.hazeStart },
      uHazeEnd: { value: cfg.hazeEnd },
      uDissolveRadius: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    // 只从上方可见：玩家穿过云海后，头顶不会再出现一整块巨大的云板，
    // 下坠的收尾交给全屏云雾过渡。
    side: FrontSide,
  });

  const mesh = new Mesh(geometry, material);
  mesh.position.y = cfg.height;
  mesh.renderOrder = -1;

  return {
    mesh,
    update(time: number, cameraX: number, cameraZ: number): void {
      material.uniforms.uTime.value = time;
      material.uniforms.uCameraXZ.value.set(cameraX, cameraZ);
      mesh.position.x = cameraX;
      mesh.position.z = cameraZ;
    },
    setPalette(color: Color, shadowColor: Color, fogColor: Color): void {
      material.uniforms.uCloudColor.value.copy(color);
      material.uniforms.uShadowColor.value.copy(shadowColor);
      material.uniforms.uFogColor.value.copy(fogColor);
    },
    setSunDirection(direction: Vector3): void {
      material.uniforms.uSunDirection.value.copy(direction);
    },
    setDissolve(radius: number): void {
      material.uniforms.uDissolveRadius.value = radius;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
