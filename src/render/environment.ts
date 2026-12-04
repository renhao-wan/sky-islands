import {
  BackSide,
  Color,
  Mesh,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from 'three';

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 skyColor;
  uniform vec3 groundColor;
  varying vec3 vDirection;
  void main() {
    float t = clamp(normalize(vDirection).y * 0.5 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(mix(groundColor, skyColor, t), 1.0);
  }
`;

/**
 * 用一个简单的天蓝→云白渐变球生成环境贴图。
 * 直接拿 Sky 渲染成 PMREM 会把太阳的高动态范围亮度带进来，
 * 即使把强度压到 0.2 也会把岛面冲成灰白；这里的环境亮度是可控的。
 */
export function createGradientEnvironment(
  renderer: WebGLRenderer,
  skyColor: string,
  groundColor: string,
): Texture {
  const scene = new Scene();
  const geometry = new SphereGeometry(50, 24, 12);
  const material = new ShaderMaterial({
    side: BackSide,
    uniforms: {
      skyColor: { value: new Color(skyColor) },
      groundColor: { value: new Color(groundColor) },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });
  scene.add(new Mesh(geometry, material));

  const pmrem = new PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.6, 0.1, 100).texture;

  geometry.dispose();
  material.dispose();
  pmrem.dispose();
  return texture;
}
