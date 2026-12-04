import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  type Scene,
  type Vector3,
} from 'three';
import { weatherConfig } from '../config';
import { mulberry32 } from '../world/noise';
import type { HurricaneZone, WeatherSample } from '../world/weather';

/** 粒子在盒子内的循环坐标，范围 [-box/2, box/2)。 */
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
  update(sample: WeatherSample, cameraPosition: Vector3, time: number): void;
  dispose(): void;
}

const RAIN_BOX = 60;
const RAIN_HEIGHT = 44;
const RAIN_FALL = 55;
const SNOW_BOX = 80;
const SNOW_HEIGHT = 52;
const SNOW_FALL = 2.4;
const HURRICANE_VISIBLE_RANGE = 1600;

export function createWeatherVisuals(
  scene: Scene,
  zones: readonly HurricaneZone[],
  config = weatherConfig,
): WeatherVisuals {
  const root = new Group();
  const particles = new Group();
  root.add(particles);
  scene.add(root);

  // —— 雨：每条线段两个端点，竖直拉长 1.4 m ——
  const rainCount = config.rainParticles;
  const rainSeeds = new Float32Array(rainCount * 3);
  const rainPositions = new Float32Array(rainCount * 6);
  const rainRand = mulberry32(0x51ed2701);
  for (let i = 0; i < rainCount * 3; i++) {
    rainSeeds[i] = rainRand();
  }
  const rainGeometry = new BufferGeometry();
  const rainAttribute = new BufferAttribute(rainPositions, 3);
  rainGeometry.setAttribute('position', rainAttribute);
  const rainMaterial = new LineBasicMaterial({
    color: 0xbcd6ee,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rain = new LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  particles.add(rain);

  // —— 雪：点精灵，缓慢下落并水平飘动 ——
  const snowCount = config.snowParticles;
  const snowSeeds = new Float32Array(snowCount * 3);
  const snowPositions = new Float32Array(snowCount * 3);
  const snowRand = mulberry32(0x2f8a4c11);
  for (let i = 0; i < snowCount * 3; i++) {
    snowSeeds[i] = snowRand();
  }
  const snowGeometry = new BufferGeometry();
  const snowAttribute = new BufferAttribute(snowPositions, 3);
  snowGeometry.setAttribute('position', snowAttribute);
  const snowMaterial = new PointsMaterial({
    color: 0xffffff,
    size: 0.55,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const snow = new Points(snowGeometry, snowMaterial);
  snow.frustumCulled = false;
  particles.add(snow);

  // —— 飓风带：世界坐标固定的暗色云柱，不跟随相机 ——
  const columns: Mesh[] = [];
  for (const zone of zones) {
    const geometry = new CylinderGeometry(
      zone.radius,
      zone.radius,
      420,
      20,
      1,
      true,
    );
    const material = new MeshBasicMaterial({
      color: 0x46566a,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: DoubleSide,
    });
    const column = new Mesh(geometry, material);
    column.position.set(zone.x, 210, zone.z);
    root.add(column);
    columns.push(column);
  }

  let disposed = false;
  return {
    group: root,
    update(sample: WeatherSample, cameraPosition: Vector3, time: number): void {
      if (disposed) {
        return;
      }
      particles.position.copy(cameraPosition);

      const isRain = sample.precipitation === 'rain' && sample.precipitationIntensity > 0.01;
      const isSnow = sample.precipitation === 'snow' && sample.precipitationIntensity > 0.01;
      rain.visible = isRain;
      snow.visible = isSnow;

      if (isRain) {
        rainMaterial.opacity = sample.precipitationIntensity * 0.5;
        for (let i = 0; i < rainCount; i++) {
          const o = i * 6;
          const s = i * 3;
          const x = precipitationOffset(rainSeeds[s], time, RAIN_FALL, RAIN_BOX);
          const y = precipitationOffset(rainSeeds[s + 1], time, RAIN_FALL, RAIN_HEIGHT);
          const z = precipitationOffset(rainSeeds[s + 2], time, RAIN_FALL * 0.35, RAIN_BOX);
          rainPositions[o] = x;
          rainPositions[o + 1] = y;
          rainPositions[o + 2] = z;
          rainPositions[o + 3] = x;
          rainPositions[o + 4] = y - 1.4;
          rainPositions[o + 5] = z;
        }
        rainAttribute.needsUpdate = true;
      }

      if (isSnow) {
        snowMaterial.opacity = sample.precipitationIntensity * 0.85;
        for (let i = 0; i < snowCount; i++) {
          const s = i * 3;
          const o = i * 3;
          snowPositions[o] = precipitationOffset(
            snowSeeds[s],
            time,
            SNOW_FALL + 1.1,
            SNOW_BOX,
          );
          snowPositions[o + 1] = precipitationOffset(
            snowSeeds[s + 1],
            time,
            SNOW_FALL,
            SNOW_HEIGHT,
          );
          snowPositions[o + 2] = precipitationOffset(
            snowSeeds[s + 2],
            time,
            SNOW_FALL + 0.7,
            SNOW_BOX,
          );
        }
        snowAttribute.needsUpdate = true;
      }

      // 飓风柱按每根柱子到相机的水平距离单独显隐：远处由雾淡化，超过
      // 1600 m 直接隐藏省渲染；晴天也能看到远处的云柱。
      for (const column of columns) {
        const dx = column.position.x - cameraPosition.x;
        const dz = column.position.z - cameraPosition.z;
        column.visible = Math.hypot(dx, dz) <= HURRICANE_VISIBLE_RANGE;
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
