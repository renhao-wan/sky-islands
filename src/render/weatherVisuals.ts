import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Scene,
} from 'three';
import { weatherConfig } from '../config';
import { mulberry32 } from '../world/noise';
import type { HurricaneZone, WeatherSample } from '../world/weather';

/**
 * 粒子在盒子内的循环坐标，范围 [-box/2, box/2)。
 * 顶点着色器使用同一公式；这里保留纯函数用于测试与文档。
 */
export function precipitationOffset(
  seed: number,
  time: number,
  fallSpeed: number,
  box: number,
): number {
  const value = (seed * box + time * fallSpeed) % box;
  return (value < 0 ? value + box : value) - box / 2;
}

export interface WeatherVisuals {
  group: Group;
  update(
    sample: WeatherSample,
    cameraPosition: Vector3,
    time: number,
    playerVelocity?: Vector3,
  ): void;
  dispose(): void;
}

/** 降水强度低于该值时直接隐藏粒子，避免空转。 */
const PRECIPITATION_VISIBLE_EPSILON = 0.01;

/** 雨丝：每顶点存 0..1 的随机种子 xyz，两个端点共享同一 seed，用 aEndpoint 区分。 */
const RAIN_VERTEX_SHADER = `
uniform float uTime;
uniform vec2 uWind;
uniform vec3 uPlayerVelocity;
uniform vec3 uBox;
uniform float uFallSpeed;
uniform float uLength;

attribute float aEndpoint;

void main() {
  vec3 velocity = vec3(
    uWind.x - uPlayerVelocity.x,
    -uFallSpeed - uPlayerVelocity.y,
    uWind.y - uPlayerVelocity.z
  );
  vec3 seed = position;
  vec3 p = mod(seed * uBox + velocity * uTime, uBox) - uBox * 0.5;
  // 第二端点沿速度方向后移：风把雨吹斜，玩家速度把雨丝拉长。
  p -= normalize(velocity) * uLength * aEndpoint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const RAIN_FRAGMENT_SHADER = `
uniform vec3 uColor;
uniform float uOpacity;

void main() {
  gl_FragColor = vec4(uColor, uOpacity);
}
`;

/** 雪花：同样用种子 + uTime 在顶点着色器里计算位置，并叠加水平飘动。 */
const SNOW_VERTEX_SHADER = `
uniform float uTime;
uniform vec2 uWind;
uniform vec3 uPlayerVelocity;
uniform vec3 uBox;
uniform float uFallSpeed;
uniform float uSway;
uniform float uSize;

void main() {
  vec3 velocity = vec3(
    uWind.x - uPlayerVelocity.x,
    -uFallSpeed - uPlayerVelocity.y,
    uWind.y - uPlayerVelocity.z
  );
  vec3 seed = position;
  vec3 p = mod(seed * uBox + velocity * uTime, uBox) - uBox * 0.5;
  p.x += sin(uTime * 0.9 + seed.y * 12.0) * uSway;
  p.z += cos(uTime * 0.7 + seed.x * 9.0) * uSway;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (300.0 / -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SNOW_FRAGMENT_SHADER = `
uniform vec3 uColor;
uniform float uOpacity;

void main() {
  vec2 offset = gl_PointCoord - vec2(0.5);
  float radius = length(offset);
  if (radius > 0.5) {
    discard;
  }
  float alpha = smoothstep(0.5, 0.1, radius);
  gl_FragColor = vec4(uColor, alpha * uOpacity);
}
`;

function copyPlayerVelocity(target: Vector3, velocity?: Vector3): void {
  if (velocity) {
    target.copy(velocity);
  } else {
    target.set(0, 0, 0);
  }
}

export function createWeatherVisuals(
  scene: Scene,
  zones: readonly HurricaneZone[],
  config = weatherConfig,
): WeatherVisuals {
  const root = new Group();
  const particles = new Group();
  root.add(particles);
  scene.add(root);

  // —— 雨：LineSegments + 顶点着色器，CPU 每帧零顶点重写 ——
  const rainConfig = config.particles.rain;
  const rainCount = rainConfig.count;
  const rainVertexCount = rainCount * 2;
  const rainSeeds = new Float32Array(rainVertexCount * 3);
  const rainEndpoints = new Float32Array(rainVertexCount);
  const rainRand = mulberry32(0x51ed2701);
  for (let i = 0; i < rainCount; i++) {
    const seedX = rainRand();
    const seedY = rainRand();
    const seedZ = rainRand();
    for (let endpoint = 0; endpoint < 2; endpoint++) {
      const vertex = i * 2 + endpoint;
      rainSeeds[vertex * 3] = seedX;
      rainSeeds[vertex * 3 + 1] = seedY;
      rainSeeds[vertex * 3 + 2] = seedZ;
      rainEndpoints[vertex] = endpoint;
    }
  }
  const rainGeometry = new BufferGeometry();
  rainGeometry.setAttribute('position', new BufferAttribute(rainSeeds, 3));
  rainGeometry.setAttribute('aEndpoint', new BufferAttribute(rainEndpoints, 1));
  const rainUniforms = {
    uTime: { value: 0 },
    uWind: { value: new Vector2(0, 0) },
    uPlayerVelocity: { value: new Vector3(0, 0, 0) },
    uOpacity: { value: 0 },
    uBox: {
      value: new Vector3(
        rainConfig.box.x,
        rainConfig.box.y,
        rainConfig.box.z,
      ),
    },
    uFallSpeed: { value: rainConfig.fallSpeed },
    uLength: { value: rainConfig.length },
    uColor: { value: new Color(rainConfig.color) },
  };
  const rainMaterial = new ShaderMaterial({
    uniforms: rainUniforms,
    vertexShader: RAIN_VERTEX_SHADER,
    fragmentShader: RAIN_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });
  const rain = new LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  particles.add(rain);

  // —— 雪：Points + 顶点着色器，片元画圆形软点 ——
  const snowConfig = config.particles.snow;
  const snowCount = snowConfig.count;
  const snowSeeds = new Float32Array(snowCount * 3);
  const snowRand = mulberry32(0x2f8a4c11);
  for (let i = 0; i < snowCount * 3; i++) {
    snowSeeds[i] = snowRand();
  }
  const snowGeometry = new BufferGeometry();
  snowGeometry.setAttribute('position', new BufferAttribute(snowSeeds, 3));
  const snowUniforms = {
    uTime: { value: 0 },
    uWind: { value: new Vector2(0, 0) },
    uPlayerVelocity: { value: new Vector3(0, 0, 0) },
    uOpacity: { value: 0 },
    uBox: {
      value: new Vector3(
        snowConfig.box.x,
        snowConfig.box.y,
        snowConfig.box.z,
      ),
    },
    uFallSpeed: { value: snowConfig.fallSpeed },
    uSway: { value: snowConfig.sway },
    uSize: { value: snowConfig.size },
    uColor: { value: new Color(snowConfig.color) },
  };
  const snowMaterial = new ShaderMaterial({
    uniforms: snowUniforms,
    vertexShader: SNOW_VERTEX_SHADER,
    fragmentShader: SNOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });
  const snow = new Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  particles.add(snow);

  // —— 飓风带：世界坐标固定的暗色云柱，不跟随相机 ——
  const columnConfig = config.hurricaneColumn;
  const columns: Mesh[] = [];
  for (const zone of zones) {
    const geometry = new CylinderGeometry(
      zone.radius,
      zone.radius,
      columnConfig.height,
      20,
      1,
      true,
    );
    const material = new MeshBasicMaterial({
      color: columnConfig.color,
      transparent: true,
      opacity: columnConfig.opacity,
      depthWrite: false,
      side: DoubleSide,
    });
    const column = new Mesh(geometry, material);
    column.position.set(zone.x, columnConfig.height / 2, zone.z);
    root.add(column);
    columns.push(column);
  }

  let disposed = false;
  return {
    group: root,
    update(
      sample: WeatherSample,
      cameraPosition: Vector3,
      time: number,
      playerVelocity?: Vector3,
    ): void {
      if (disposed) {
        return;
      }
      // 粒子盒跟随相机；顶点位置全部由着色器按 uTime 计算。
      particles.position.copy(cameraPosition);

      const isRain =
        sample.precipitation === 'rain' &&
        sample.precipitationIntensity > PRECIPITATION_VISIBLE_EPSILON;
      const isSnow =
        sample.precipitation === 'snow' &&
        sample.precipitationIntensity > PRECIPITATION_VISIBLE_EPSILON;
      rain.visible = isRain;
      snow.visible = isSnow;

      if (isRain) {
        rainUniforms.uTime.value = time;
        rainUniforms.uWind.value.set(sample.windX, sample.windZ);
        copyPlayerVelocity(rainUniforms.uPlayerVelocity.value, playerVelocity);
        rainUniforms.uOpacity.value =
          sample.precipitationIntensity * rainConfig.opacity;
      }

      if (isSnow) {
        snowUniforms.uTime.value = time;
        snowUniforms.uWind.value.set(sample.windX, sample.windZ);
        copyPlayerVelocity(snowUniforms.uPlayerVelocity.value, playerVelocity);
        snowUniforms.uOpacity.value =
          sample.precipitationIntensity * snowConfig.opacity;
      }

      // 飓风柱按每根柱子到相机的水平距离单独显隐：远处由雾淡化，超过
      // 可见范围直接隐藏省渲染；晴天也能看到远处的云柱。
      for (const column of columns) {
        const dx = column.position.x - cameraPosition.x;
        const dz = column.position.z - cameraPosition.z;
        column.visible = Math.hypot(dx, dz) <= columnConfig.visibleRange;
      }
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      scene.remove(root);
      rainGeometry.dispose();
      rainMaterial.dispose();
      snowGeometry.dispose();
      snowMaterial.dispose();
      for (const column of columns) {
        column.geometry.dispose();
        (column.material as MeshBasicMaterial).dispose();
      }
    },
  };
}
