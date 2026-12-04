import { describe, expect, it } from 'vitest';
import { islandSpecForCell } from './cellHash';
import { islandContourScale } from './contour';

const spec = islandSpecForCell(0, 0);
if (!spec) {
  throw new Error('测试需要出生岛存在');
}

describe('islandContourScale', () => {
  it('轮廓比例始终落在 0.77–1.0', () => {
    for (let i = 0; i < 720; i++) {
      const scale = islandContourScale(spec, (i / 720) * Math.PI * 2);
      expect(scale).toBeGreaterThanOrEqual(0.77);
      expect(scale).toBeLessThanOrEqual(1);
    }
  });

  it('以 2π 为周期', () => {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      expect(islandContourScale(spec, angle + Math.PI * 2)).toBeCloseTo(
        islandContourScale(spec, angle),
        10,
      );
    }
  });
});
