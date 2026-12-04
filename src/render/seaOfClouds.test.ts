import { describe, expect, it } from 'vitest';
import { DoubleSide, Vector2 } from 'three';
import { cloudEdgeFade, createSeaOfClouds } from './seaOfClouds';
import { renderConfig } from '../config';

describe('cloudEdgeFade', () => {
  it('起点内为 1，终点外为 0，中间线性', () => {
    expect(cloudEdgeFade(1000, 1500, 2000)).toBe(1);
    expect(cloudEdgeFade(1500, 1500, 2000)).toBe(1);
    expect(cloudEdgeFade(1750, 1500, 2000)).toBeCloseTo(0.5, 6);
    expect(cloudEdgeFade(2000, 1500, 2000)).toBe(0);
    expect(cloudEdgeFade(2500, 1500, 2000)).toBe(0);
  });
});

describe('createSeaOfClouds', () => {
  it('创建带透明材质的平面，并跟随相机位置', () => {
    const sea = createSeaOfClouds();
    const material = sea.mesh.material as unknown as {
      transparent?: boolean;
      depthWrite?: boolean;
      side?: number;
      uniforms: Record<string, { value: unknown }>;
    };
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(DoubleSide);
    expect(sea.mesh.renderOrder).toBe(-1);

    sea.update(3, 120, -40);
    expect(sea.mesh.position.x).toBe(120);
    expect(sea.mesh.position.z).toBe(-40);
    expect(sea.mesh.position.y).toBe(renderConfig.clouds.height);

    expect(material.uniforms.uTime.value).toBe(3);
    const cameraXZ = material.uniforms.uCameraXZ.value as Vector2;
    expect(cameraXZ.x).toBe(120);
    expect(cameraXZ.y).toBe(-40);

    sea.dispose();
  });

  it('setDissolve 写入消散半径，默认 0', () => {
    const sea = createSeaOfClouds();
    const material = sea.mesh.material as unknown as {
      uniforms: Record<string, { value: number }>;
    };
    expect(material.uniforms.uDissolveRadius.value).toBe(0);
    sea.setDissolve(1234);
    expect(material.uniforms.uDissolveRadius.value).toBe(1234);
    sea.dispose();
  });
});
