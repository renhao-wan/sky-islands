import { describe, expect, it } from 'vitest';
import { landmarksForCell } from './landmarks';
import { islandSpecForCell } from './cellHash';

describe('landmarksForCell', () => {
  it('出生区不生成装饰地标', () => {
    for (let z = -3; z <= 3; z++) {
      for (let x = -3; x <= 3; x++) {
        expect(landmarksForCell(x, z)).toBeNull();
      }
    }
  });

  it('结果确定且只落在有岛的 cell 上', () => {
    let found = 0;
    for (let z = -12; z <= 12; z++) {
      for (let x = -12; x <= 12; x++) {
        const landmark = landmarksForCell(x, z);
        if (!landmark) continue;
        found++;
        expect(islandSpecForCell(x, z)).not.toBeNull();
        expect(landmarksForCell(x, z)).toEqual(landmark);
      }
    }
    // 扫描范围内应当有足够多的地标，才有「远处也有内容」的效果。
    expect(found).toBeGreaterThan(8);
  });

  it('信标塔立在岛面上，飞行环架在岛顶上方', () => {
    for (let z = -12; z <= 12; z++) {
      for (let x = -12; x <= 12; x++) {
        const landmark = landmarksForCell(x, z);
        if (!landmark) continue;
        const spec = islandSpecForCell(x, z);
        if (!spec) continue;
        if (landmark.kind === 'lighthouse') {
          expect(Math.abs(landmark.nx) + Math.abs(landmark.nz)).toBe(0);
          expect(landmark.y).toBeGreaterThanOrEqual(spec.baseY);
        } else {
          expect(Math.hypot(landmark.nx, landmark.nz)).toBeCloseTo(1, 6);
          expect(landmark.y).toBeGreaterThan(spec.baseY + spec.amplitude);
        }
      }
    }
  });
});
