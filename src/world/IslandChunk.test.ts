import { Color, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { islandSpecForCell } from './cellHash';
import {
  buildIslandGeometry,
  createIslandInstance,
  disposeIsland,
  setIslandLod,
  setIslandOpacity,
  terrainIndexCount,
  terrainVertexCount,
} from './IslandChunk';
import { createHeightSampler } from './heightfield';
import { LOD_SEGMENTS } from './lod';
import { terrainConfig } from '../config';

const spec = islandSpecForCell(0, 0);
if (!spec) {
  throw new Error('测试需要出生岛存在');
}

describe('buildIslandGeometry', () => {
  it('顶点数随分段数变化', () => {
    const low = buildIslandGeometry(spec, 16);
    const high = buildIslandGeometry(spec, 32);
    expect(high.getAttribute('position').count).toBeGreaterThan(
      low.getAttribute('position').count,
    );
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildIslandGeometry(spec, 16);
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });

  it('地形采样与高度采样器一致', () => {
    const geo = buildIslandGeometry(spec, 16);
    const sampler = createHeightSampler(spec);
    const pos = geo.getAttribute('position');
    // 合并几何中地形顶点排在最前；只检查地形顶点（裙边顶点经过下沉）
    const terrainVertices = terrainVertexCount(16);
    let maxAbsExpected = 0;
    for (let i = 0; i < terrainVertices; i++) {
      const localX = pos.getX(i);
      const localZ = pos.getZ(i);
      const expected = sampler(spec.centerX + localX, spec.centerZ + localZ);
      maxAbsExpected = Math.max(maxAbsExpected, Math.abs(expected));
      expect(pos.getY(i)).toBeCloseTo(expected, 5);
    }
    // 至少一个顶点位于岛内，避免期望值全为 0 导致测试空转
    expect(maxAbsExpected).toBeGreaterThan(1);
  });

  it('地形顶点全部落在圆形轮廓内', () => {
    const geo = buildIslandGeometry(spec, 32);
    const pos = geo.getAttribute('position');
    const terrainVertices = terrainVertexCount(32);
    for (let i = 0; i < terrainVertices; i++) {
      const radius = Math.hypot(pos.getX(i), pos.getZ(i));
      expect(radius).toBeLessThanOrEqual(spec.radius + 1e-3);
    }
  });

  it('地形三角形全部朝上', () => {
    const geo = buildIslandGeometry(spec, 16);
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    expect(index).not.toBeNull();
    if (!index) return;

    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const ab = new Vector3();
    const ac = new Vector3();
    const normal = new Vector3();
    for (let i = 0; i < terrainIndexCount(16); i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      normal.crossVectors(ab, ac);
      if (normal.lengthSq() < 1e-12) continue;
      expect(normal.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('最高地形顶点使用雪色', () => {
    const geo = buildIslandGeometry(spec, 16);
    const pos = geo.getAttribute('position');
    const colors = geo.getAttribute('color');
    // 只在地形顶点范围内寻找最高点
    const terrainVertices = terrainVertexCount(16);
    let maxIndex = 0;
    for (let i = 1; i < terrainVertices; i++) {
      if (pos.getY(i) > pos.getY(maxIndex)) maxIndex = i;
    }

    const actual = new Color(
      colors.getX(maxIndex),
      colors.getY(maxIndex),
      colors.getZ(maxIndex),
    );
    const snow = new Color(terrainConfig.colors.snow);
    // 顶点色带低频明暗噪声，允许约 12% 的偏差，但最高点仍应是雪色。
    expect(Math.abs(actual.r - snow.r)).toBeLessThan(0.12);
    expect(Math.abs(actual.g - snow.g)).toBeLessThan(0.12);
    expect(Math.abs(actual.b - snow.b)).toBeLessThan(0.12);
  });

  it('所有裙边三角形朝下，横向面朝外', () => {
    const geo = buildIslandGeometry(spec, 16);
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    expect(index).not.toBeNull();
    if (!index) return;

    const boundaryCount = 16;
    const lateralIndexCount = 3 * boundaryCount * 6;
    // 合并几何中地形三角形排在裙边之前，跳过它们
    const terrainTriangles = terrainIndexCount(16);
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const ab = new Vector3();
    const ac = new Vector3();
    const normal = new Vector3();

    for (let i = terrainTriangles; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      normal.crossVectors(ab, ac);
      if (normal.lengthSq() < 1e-12) continue;
      normal.normalize();
      expect(normal.y).toBeLessThanOrEqual(1e-3);

      if (i - terrainTriangles < lateralIndexCount) {
        const cx = (a.x + b.x + c.x) / 3;
        const cz = (a.z + b.z + c.z) / 3;
        const radialLength = Math.hypot(cx, cz);
        if (radialLength > 1e-6) {
          expect((normal.x * cx + normal.z * cz) / radialLength).toBeGreaterThanOrEqual(-1e-3);
        }
      }
    }
  });
});

describe('createIslandInstance', () => {
  it('以 LOD2 初始化并缓存几何', () => {
    const instance = createIslandInstance(spec);
    expect(instance.lod).toBe(2);
    expect(instance.geometries[2]).not.toBeNull();
    expect(instance.mesh.material).toBe(instance.material);
    expect(instance.material.vertexColors).toBe(true);
    // 细网格用平滑法线，避免每个三角面各是一块平色。
    expect(instance.material.flatShading).toBe(false);
    disposeIsland(instance);
  });
});

describe('setIslandLod', () => {
  it('切换档位并生成缓存', () => {
    const instance = createIslandInstance(spec);
    setIslandLod(instance, 0);
    expect(instance.lod).toBe(0);
    expect(instance.geometries[0]).not.toBeNull();
    expect(instance.mesh.geometry).toBe(instance.geometries[0]);
    const cached = instance.geometries[0];
    setIslandLod(instance, 1);
    setIslandLod(instance, 0);
    expect(instance.geometries[0]).toBe(cached);
    disposeIsland(instance);
  });

  it('相同档位不做任何事', () => {
    const instance = createIslandInstance(spec);
    const before = instance.mesh.geometry;
    setIslandLod(instance, 2);
    expect(instance.mesh.geometry).toBe(before);
    disposeIsland(instance);
  });
});

describe('setIslandOpacity', () => {
  it('小于 1 时开启 transparent，回到 1 时关闭', () => {
    const instance = createIslandInstance(spec);
    setIslandOpacity(instance, 0.5);
    expect(instance.material.opacity).toBe(0.5);
    expect(instance.material.transparent).toBe(true);
    setIslandOpacity(instance, 1);
    expect(instance.material.opacity).toBe(1);
    expect(instance.material.transparent).toBe(false);
    disposeIsland(instance);
  });
});

describe('几何分段', () => {
  it('LOD 分段常量与配置一致', () => {
    expect(LOD_SEGMENTS[0]).toBe(128);
  });
});
