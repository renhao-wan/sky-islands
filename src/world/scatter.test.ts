import { describe, expect, it } from 'vitest';
import { Scene, type InstancedMesh } from 'three';
import { islandSpecForCell } from './cellHash';
import { islandContourScale } from './contour';
import {
  createBushGeometry,
  createGrassGeometry,
  createRockGeometry,
  createScatterForIsland,
  createTreeGeometry,
  grassPositions,
  scatterPositions,
} from './scatter';
import { createHeightSampler } from './heightfield';

const spec = islandSpecForCell(0, 0);
if (!spec) {
  throw new Error('测试需要出生岛存在');
}

describe('scatterPositions', () => {
  it('数量由半径推导且落在 16–96', () => {
    const items = scatterPositions(spec);
    expect(items.length).toBeGreaterThanOrEqual(16);
    expect(items.length).toBeLessThanOrEqual(96);
  });

  it('结果确定', () => {
    expect(scatterPositions(spec)).toEqual(scatterPositions(spec));
  });

  it('位置在岛内、高度不超雪线', () => {
    const sampler = createHeightSampler(spec);
    for (const item of scatterPositions(spec)) {
      expect(Math.hypot(item.x, item.z)).toBeLessThanOrEqual(spec.radius);
      const worldY = sampler(spec.centerX + item.x, spec.centerZ + item.z);
      expect(item.y).toBeCloseTo(worldY, 5);
      expect((item.y - spec.baseY) / spec.amplitude).toBeLessThanOrEqual(0.75);
    }
  });

  it('同时包含树、灌木与石', () => {
    const kinds = new Set(scatterPositions(spec).map((item) => item.kind));
    expect(kinds.has('tree')).toBe(true);
    expect(kinds.has('bush')).toBe(true);
    expect(kinds.has('rock')).toBe(true);
  });

  it('散布物始终落在可见轮廓之内', () => {
    const cells: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [2, 1],
      [-2, -1],
    ];
    let checked = 0;
    for (const [cellX, cellZ] of cells) {
      const island = islandSpecForCell(cellX, cellZ);
      if (!island) continue;
      for (const item of scatterPositions(island)) {
        const angle = Math.atan2(item.z, item.x);
        const contourRadius = island.radius * islandContourScale(island, angle);
        expect(Math.hypot(item.x, item.z)).toBeLessThanOrEqual(contourRadius + 1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('grassPositions', () => {
  it('按配置数量生成草簇且结果确定', () => {
    const grass = grassPositions(spec);
    expect(grass.length).toBeGreaterThan(0);
    expect(grass.length).toBeLessThanOrEqual(80);
    expect(grass.every((item) => item.kind === 'grass')).toBe(true);
    expect(grass).toEqual(grassPositions(spec));
  });
});

describe('几何工厂', () => {
  it('树、灌木、石与草几何带位置与法线', () => {
    for (const geo of [
      createTreeGeometry(),
      createBushGeometry(),
      createRockGeometry(),
      createGrassGeometry(),
    ]) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(0);
      expect(geo.getAttribute('normal')).toBeDefined();
      geo.dispose();
    }
  });

  it('岩石几何合并为 indexed 且唯一顶点数为 12', () => {
    const rock = createRockGeometry();
    expect(rock.getAttribute('position').count).toBe(12);
    expect(rock.getIndex()?.count).toBe(60);
    rock.dispose();
  });
});

describe('createScatterForIsland', () => {
  it('创建实例组并可销毁', () => {
    const scene = new Scene();
    const scatter = createScatterForIsland(spec);
    scene.add(scatter.group);
    expect(scatter.group.children.length).toBeGreaterThan(0);
    scatter.dispose();
    expect(scatter.group.parent).toBeNull();
  });

  it('为树、灌木和石生成碰撞圆柱，草不参与', () => {
    const scatter = createScatterForIsland(spec);
    const items = scatterPositions(spec);
    expect(scatter.obstacles.length).toBe(items.length);
    const first = items[0];
    // 散布物按模型分桶后 obstacles 的顺序不再与 items 一一对应，
    // 这里确认第一个散布物确实生成了世界坐标的碰撞圆柱。
    const match = scatter.obstacles.find(
      (item) =>
        Math.abs(item.x - (spec.centerX + first.x)) < 1e-5 &&
        Math.abs(item.z - (spec.centerZ + first.z)) < 1e-5,
    );
    expect(match).toBeDefined();
    for (const item of scatter.obstacles) {
      expect(item.radius).toBeGreaterThan(0);
      expect(item.top).toBeGreaterThan(item.bottom);
    }
    scatter.dispose();
  });

  it('销毁其中一个岛不影响另一个岛', () => {
    const scene = new Scene();
    const otherSpec = {
      ...spec,
      seed: spec.seed ^ 0x9e3779b9,
      centerX: spec.centerX + 500,
    };
    const first = createScatterForIsland(spec);
    const second = createScatterForIsland(otherSpec);
    scene.add(first.group);
    scene.add(second.group);

    const firstMesh = first.group.children[0] as InstancedMesh;
    const secondMesh = second.group.children[0] as InstancedMesh;

    first.dispose();

    expect(second.group.parent).toBe(scene);
    expect(second.group.children.length).toBeGreaterThan(0);
    expect(secondMesh.geometry).toBe(firstMesh.geometry);
    expect(secondMesh.geometry.getAttribute('position').count).toBeGreaterThan(0);
  });
});
