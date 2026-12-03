import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { colorForHeight } from './terrainColor';
import { terrainConfig } from '../config';

const sand = new Color(terrainConfig.colors.sand);
const grass = new Color(terrainConfig.colors.grass);
const rock = new Color(terrainConfig.colors.rock);
const snow = new Color(terrainConfig.colors.snow);

function expectColorClose(actual: Color, expected: Color): void {
  expect(actual.r).toBeCloseTo(expected.r, 4);
  expect(actual.g).toBeCloseTo(expected.g, 4);
  expect(actual.b).toBeCloseTo(expected.b, 4);
}

describe('colorForHeight', () => {
  it('低处为沙滩色', () => {
    expectColorClose(colorForHeight(0.05), sand);
  });

  it('中低处为草地色', () => {
    expectColorClose(colorForHeight(0.35), grass);
  });

  it('中高处为岩石色', () => {
    expectColorClose(colorForHeight(0.7), rock);
  });

  it('高处为雪色', () => {
    expectColorClose(colorForHeight(0.95), snow);
  });

  it('阈值附近产生过渡色', () => {
    const c = colorForHeight(0.18);
    expect(c.equals(sand)).toBe(false);
    expect(c.equals(grass)).toBe(false);
  });

  it('输入超出范围时被夹紧', () => {
    expectColorClose(colorForHeight(-1), sand);
    expectColorClose(colorForHeight(2), snow);
  });

  it('复用传入的 target 实例', () => {
    const target = new Color();
    const result = colorForHeight(0.7, target);
    expect(result).toBe(target);
  });
});
