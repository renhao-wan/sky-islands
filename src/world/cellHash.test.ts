import { describe, expect, it } from 'vitest';
import { cellSeed, cellsAround, islandSpecForCell } from './cellHash';
import { worldConfig } from '../config';

describe('cellSeed', () => {
  it('同输入产生同输出，不同输入产生差异', () => {
    expect(cellSeed(3, -7)).toBe(cellSeed(3, -7));
    expect(cellSeed(3, -7)).not.toBe(cellSeed(-7, 3));
  });

  it('黄金锚点：cellSeed(0, 0) 固定值', () => {
    expect(cellSeed(0, 0)).toBe(3863498805);
  });

  it('[-20,20]² 内 1681 个种子互不碰撞', () => {
    const seeds = new Set<number>();
    let total = 0;
    for (let cz = -20; cz <= 20; cz++) {
      for (let cx = -20; cx <= 20; cx++) {
        total++;
        seeds.add(cellSeed(cx, cz));
      }
    }
    expect(total).toBe(1681);
    expect(seeds.size).toBe(1681);
  });
});

describe('islandSpecForCell', () => {
  it('出生 cell 必定有岛', () => {
    expect(islandSpecForCell(0, 0)).not.toBeNull();
  });

  it('同一 cell 返回相同参数', () => {
    const a = islandSpecForCell(1, 0);
    const b = islandSpecForCell(1, 0);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    if (!a || !b) return;
    expect(a.seed).toBe(b.seed);
    expect(a.radius).toBe(b.radius);
    expect(a.amplitude).toBe(b.amplitude);
    expect(a.centerX).toBe(b.centerX);
    expect(a.centerZ).toBe(b.centerZ);
  });

  it('存在的岛参数落在配置范围内', () => {
    let checked = 0;
    for (let cz = -10; cz <= 10; cz++) {
      for (let cx = -10; cx <= 10; cx++) {
        const spec = islandSpecForCell(cx, cz);
        if (!spec) continue;
        checked++;
        expect(spec.radius).toBeGreaterThanOrEqual(worldConfig.radiusMin);
        expect(spec.radius).toBeLessThanOrEqual(worldConfig.radiusMax);
        expect(spec.amplitude).toBeGreaterThanOrEqual(
          worldConfig.amplitudeBase * worldConfig.heightScaleMin,
        );
        expect(spec.amplitude).toBeLessThanOrEqual(
          worldConfig.amplitudeBase * worldConfig.heightScaleMax,
        );
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('近邻 cell 的生成率在 45%–65% 之间', () => {
    let total = 0;
    let existing = 0;
    for (let cz = -15; cz <= 15; cz++) {
      for (let cx = -15; cx <= 15; cx++) {
        total++;
        if (islandSpecForCell(cx, cz)) existing++;
      }
    }
    const ratio = existing / total;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.65);
  });
});

describe('cellsAround', () => {
  it('半径 1 返回 3×3，半径 9 返回 19×19', () => {
    expect(cellsAround(0, 0, 1)).toHaveLength(9);
    expect(cellsAround(0, 0, 9)).toHaveLength(361);
  });

  it('包含中心 cell', () => {
    expect(cellsAround(2, -3, 1)).toContainEqual({ cellX: 2, cellZ: -3 });
  });
});
