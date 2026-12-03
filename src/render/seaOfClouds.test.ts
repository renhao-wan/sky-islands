import { describe, expect, it } from 'vitest';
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
    const material = sea.mesh.material as { transparent?: boolean; depthWrite?: boolean };
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);

    sea.update(3, 120, -40);
    expect(sea.mesh.position.x).toBe(120);
    expect(sea.mesh.position.z).toBe(-40);
    expect(sea.mesh.position.y).toBe(renderConfig.clouds.height);

    sea.dispose();
  });
});
