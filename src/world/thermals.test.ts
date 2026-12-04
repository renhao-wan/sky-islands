import { describe, expect, it } from 'vitest';
import {
  createThermals,
  thermalLiftAt,
  thermalStrengthAt,
  type ThermalConfig,
} from './thermals';

const config: ThermalConfig = {
  radius: 30,
  height: 260,
  coreLift: 15,
  fadeIn: 0.15,
  fadeOut: 0.2,
};

const sites = [
  { position: { x: 0, y: 40, z: 0 } },
  { position: { x: 400, y: 80, z: 0 } },
];

describe('createThermals', () => {
  it('每座岛生成一根柱，柱底抬离岛顶', () => {
    const thermals = createThermals(sites, config);
    expect(thermals).toHaveLength(2);
    expect(thermals[0].baseY).toBeGreaterThan(40);
    expect(thermals[0].topY - thermals[0].baseY).toBe(config.height);
    expect(thermals[0].radius).toBe(config.radius);
  });
});

describe('thermalStrengthAt', () => {
  const thermal = createThermals(sites, config)[0];

  it('柱心最强，边缘与柱外为零', () => {
    const core = thermalStrengthAt(thermal, 0, 150, 0, config);
    const edge = thermalStrengthAt(thermal, thermal.radius - 0.01, 150, 0, config);
    expect(core).toBeGreaterThan(edge);
    expect(edge).toBeLessThan(0.01);
    expect(thermalStrengthAt(thermal, thermal.radius, 150, 0, config)).toBe(0);
    expect(thermalStrengthAt(thermal, 0, 150, thermal.radius, config)).toBe(0);
  });

  it('柱底与柱顶之外为零，中间最强', () => {
    expect(thermalStrengthAt(thermal, 0, thermal.baseY - 1, 0, config)).toBe(0);
    expect(thermalStrengthAt(thermal, 0, thermal.topY + 1, 0, config)).toBe(0);
    const middle = thermalStrengthAt(
      thermal,
      0,
      (thermal.baseY + thermal.topY) / 2,
      0,
      config,
    );
    expect(middle).toBeGreaterThan(0.9);
  });

  it('越靠柱心强度越高', () => {
    const near = thermalStrengthAt(thermal, 5, 150, 0, config);
    const far = thermalStrengthAt(thermal, 20, 150, 0, config);
    expect(near).toBeGreaterThan(far);
  });
});

describe('thermalLiftAt', () => {
  it('柱心处得到最大托举，柱外为零', () => {
    const thermals = createThermals(sites, config);
    const lift = thermalLiftAt(thermals, 0, 150, 0, config);
    expect(lift).toBeCloseTo(config.coreLift, 1);
    expect(thermalLiftAt(thermals, 2000, 150, 2000, config)).toBe(0);
  });

  it('两柱重叠区叠加', () => {
    const overlapped = [
      { x: 0, z: 0, baseY: 0, topY: 300, radius: 30, coreLift: 10 },
      { x: 10, z: 0, baseY: 0, topY: 300, radius: 30, coreLift: 10 },
    ];
    const lift = thermalLiftAt(overlapped, 5, 150, 0, config);
    expect(lift).toBeGreaterThan(10);
  });
});
