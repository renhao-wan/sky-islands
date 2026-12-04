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
 * 恒定速度下的粒子回绕位置（范围 [-box/2, box/2)）。
 * 仅作参考/测试用途；运行时顶点着色器改用逐帧累积的 `uDrift` 求位置，
 * 这样玩家速度变化时不会出现「瞬时速度 × 绝对时间」的 t·dv/dt 跳变。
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

/**
 * 粒子相对速度 = 风 − 玩家速度，竖直方向再叠加下落速度。
 * 写入 target 并返回，避免每帧分配临时向量。
 */
export function particleVelocity(
  windX: number,
  windZ: number,
  playerVelocity: Vector3 | undefined,
  fallSpeed: number,
  target = new Vector3(),
): Vector3 {
  target.set(
    windX - (playerVelocity?.x ?? 0),
    -fallSpeed - (playerVelocity?.y ?? 0),
    windZ - (playerVelocity?.z ?? 0),
  );
  return target;
}

function wrapDrift(value: number, box: number): number {
  if (!Number.isFinite(value) || !(box > 0)) {
    return 0;
  }
  const wrapped = value % box;
  return wrapped < 0 ? wrapped + box : wrapped;
}

/**
 * 把一帧的速度积分进漂移向量：`drift += velocity × dt`，再按盒子尺寸回绕。
 * 位置是速度的积分，玩家转弯/加减速时只产生连续位移；负或非有限 dt 按 0 处理。
 */
export function advanceDrift(
  drift: Vector3,
  velocity: Vector3,
  dt: number,
  box: Vector3,
): Vector3 {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  drift.x = wrapDrift(drift.x + velocity.x * step, box.x);
  drift.y = wrapDrift(drift.y + velocity.y * step, box.y);
  drift.z = wrapDrift(drift.z + velocity.z * step, box.z);
  return drift;
}

export interface WeatherVisuals {
  group: Group;
  update(
    sample: WeatherSample,
    cameraPosition: Vector3,
    time: number,
    playerVelocity?: Vector3,
    dt?: number,
  ): void;
  dispose(): void;
}

/** 降水强度低于该值时直接隐藏粒子，避免空转。 */
const PRECIPITATION_VISIBLE_EPSILON = 0.01;

/** 雨丝：每顶点存 0..1 的随机种子 xyz，两个端点共享同一 seed，用 aEndpoint 区分。 */
const RAIN_VERTEX_SHADER = `
uniform vec3 uDrift;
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
  // 位置是相对速度的逐帧积分（uDrift），不再用 velocity × 绝对时间，
  // 玩家转弯/加减速时不会产生 t·dv/dt 跳变。
  vec3 p = mod(seed * uBox + uDrift, uBox) - uBox * 0.5;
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

/** 雪花：同样用种子 + 累积漂移在顶点着色器里计算位置，并叠加水平飘动。 */
const SNOW_VERTEX_SHADER = `
uniform float uTime;
uniform vec3 uDrift;
uniform vec3 uBox;
uniform float uSway;
uniform float uSize;

void main() {
  vec3 seed = position;
  vec3 p = mod(seed * uBox + uDrift, uBox) - uBox * 0.5;
  // 飘动是周期项，直接使用绝对时间不会累积误差。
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
  float alpha = 1.0 - smoothstep(0.1, 0.5, radius);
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
  const rainBox = new Vector3(
    rainConfig.box.x,
    rainConfig.box.y,
    rainConfig.box.z,
  );
  const rainUniforms = {
    uDrift: { value: new Vector3(0, 0, 0) },
    uWind: { value: new Vector2(0, 0) },
    uPlayerVelocity: { value: new Vector3(0, 0, 0) },
    uOpacity: { value: 0 },
    uBox: { value: rainBox },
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
  const snowBox = new Vector3(
    snowConfig.box.x,
    snowConfig.box.y,
    snowConfig.box.z,
  );
  const snowUniforms = {
    uTime: { value: 0 },
    uDrift: { value: new Vector3(0, 0, 0) },
    // 位置由 uDrift 积分；速度相关 uniform 仍逐帧写入，便于调试与和雨共用数据路径。
    uWind: { value: new Vector2(0, 0) },
    uPlayerVelocity: { value: new Vector3(0, 0, 0) },
    uOpacity: { value: 0 },
    uBox: { value: snowBox },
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

  const rainDrift = new Vector3();
  const snowDrift = new Vector3();
  const rainVelocity = new Vector3();
  const snowVelocity = new Vector3();
  let lastTime: number | null = null;

  /** 显式 dt 优先；否则用相邻 time 差兜底，clamp 到 [0, 0.1] 防止时间跳变。 */
  const frameDelta = (time: number, dt?: number): number => {
    if (dt !== undefined) {
      return Number.isFinite(dt) ? Math.max(0, dt) : 0;
    }
    if (
      lastTime === null ||
      !Number.isFinite(lastTime) ||
      !Number.isFinite(time)
    ) {
      return 0;
    }
    return Math.min(Math.max(time - lastTime, 0), 0.1);
  };

  let disposed = false;
  return {
    group: root,
    update(
      sample: WeatherSample,
      cameraPosition: Vector3,
      time: number,
      playerVelocity?: Vector3,
      dt?: number,
    ): void {
      if (disposed) {
        return;
      }
      const delta = frameDelta(time, dt);
      if (Number.isFinite(time)) {
        lastTime = time;
      }

      // 粒子盒跟随相机；顶点位置全部由着色器按累积漂移计算。
      particles.position.copy(cameraPosition);

      // 雨雪下落速度不同，必须各自积分；即使当前不可见也持续累积，
      // 切换降水类型时位置才不会从零重新开始。
      particleVelocity(
        sample.windX,
        sample.windZ,
        playerVelocity,
        rainConfig.fallSpeed,
        rainVelocity,
      );
      advanceDrift(rainDrift, rainVelocity, delta, rainBox);
      particleVelocity(
        sample.windX,
        sample.windZ,
        playerVelocity,
        snowConfig.fallSpeed,
        snowVelocity,
      );
      advanceDrift(snowDrift, snowVelocity, delta, snowBox);

      const isRain =
        sample.precipitation === 'rain' &&
        sample.precipitationIntensity > PRECIPITATION_VISIBLE_EPSILON;
      const isSnow =
        sample.precipitation === 'snow' &&
        sample.precipitationIntensity > PRECIPITATION_VISIBLE_EPSILON;
      rain.visible = isRain;
      snow.visible = isSnow;

      if (isRain) {
        rainUniforms.uDrift.value.copy(rainDrift);
        rainUniforms.uWind.value.set(sample.windX, sample.windZ);
        copyPlayerVelocity(rainUniforms.uPlayerVelocity.value, playerVelocity);
        rainUniforms.uOpacity.value =
          sample.precipitationIntensity * rainConfig.opacity;
      }

      if (isSnow) {
        snowUniforms.uTime.value = time;
        snowUniforms.uDrift.value.copy(snowDrift);
        snowUniforms.uWind.value.set(sample.windX, sample.windZ);
        copyPlayerVelocity(snowUniforms.uPlayerVelocity.value, playerVelocity);
        snowUniforms.uOpacity.value =
          sample.precipitationIntensity * snowConfig.opacity;
      }

      // 飓风柱只在玩家接近对应风带时才显现：柱体半径就有两三百米，
      // 远看是一根根说不清来源的巨大竖直光柱；靠近风带边缘时再逐渐浮出来，
      // 玩家看到的是一圈风暴墙，而不是远处天空里的光带。
      for (let i = 0; i < columns.length; i++) {
        const column = columns[i];
        const zone = zones[i];
        const dx = column.position.x - cameraPosition.x;
        const dz = column.position.z - cameraPosition.z;
        const distance = Math.hypot(dx, dz);
        const t = Math.min(1, Math.max(0, distance / zone.radius));
        const strength = 1 - t * t * (3 - 2 * t);
        const visible =
          distance <= columnConfig.visibleRange && strength > 0.002;
        column.visible = visible;
        if (visible) {
          (column.material as MeshBasicMaterial).opacity =
            columnConfig.opacity * strength;
        }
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
