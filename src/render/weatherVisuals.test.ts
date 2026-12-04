import { describe, expect, it } from 'vitest';
import { precipitationOffset } from './weatherVisuals';

describe('precipitationOffset', () => {
  it('结果始终落在盒子范围内', () => {
    const box = 60;
    for (let i = 0; i < 200; i++) {
      const value = precipitationOffset(i / 200, i * 0.1, 55, box);
      expect(value).toBeGreaterThanOrEqual(-box / 2);
      expect(value).toBeLessThan(box / 2);
    }
  });

  it('随时间推进在盒子内循环', () => {
    const box = 40;
    const a = precipitationOffset(0.3, 0, 10, box);
    const b = precipitationOffset(0.3, box / 10, 10, box);
    expect(a).toBeCloseTo(b, 6);
  });

  it('不同种子得到不同位置', () => {
    expect(precipitationOffset(0.1, 5, 30, 60)).not.toBeCloseTo(
      precipitationOffset(0.9, 5, 30, 60),
      3,
    );
  });

  it('负时间仍落在盒子范围内', () => {
    const value = precipitationOffset(0.4, -3, 55, 60);
    expect(value).toBeGreaterThanOrEqual(-30);
    expect(value).toBeLessThan(30);
  });
});
