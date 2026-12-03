import { describe, expect, it } from 'vitest';
import { Color, Vector3 } from 'three';
import { buildSkirtGeometry, buildTerrainGeometry, createIslandMesh } from './IslandChunk';
import { sampleHeight } from './heightfield';
import { terrainConfig, worldConfig } from '../config';

describe('buildTerrainGeometry', () => {
  it('顶点数与分段数匹配', () => {
    const geo = buildTerrainGeometry();
    const side = worldConfig.segments + 1;
    expect(geo.getAttribute('position').count).toBe(side * side);
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildTerrainGeometry();
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });

  it('抽样顶点的 Y 与高度场一致', () => {
    const geo = buildTerrainGeometry();
    const pos = geo.getAttribute('position');
    for (const i of [0, 1, 42, 1000, pos.count - 1]) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      expect(pos.getY(i)).toBeCloseTo(sampleHeight(x, z), 5);
    }
  });

  it('存在高于 0 的地形顶点', () => {
    const geo = buildTerrainGeometry();
    const pos = geo.getAttribute('position');
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxY).toBeGreaterThan(worldConfig.amplitude * 0.3);
  });

  it('最高点顶点色接近雪层', () => {
    const geo = buildTerrainGeometry();
    const pos = geo.getAttribute('position');
    const colors = geo.getAttribute('color');

    let maxIndex = 0;
    for (let i = 1; i < pos.count; i++) {
      if (pos.getY(i) > pos.getY(maxIndex)) {
        maxIndex = i;
      }
    }

    const actual = new Color(
      colors.getX(maxIndex),
      colors.getY(maxIndex),
      colors.getZ(maxIndex),
    );
    const snow = new Color(terrainConfig.colors.snow);
    expect(Math.abs(actual.r - snow.r)).toBeLessThan(1e-3);
    expect(Math.abs(actual.g - snow.g)).toBeLessThan(1e-3);
    expect(Math.abs(actual.b - snow.b)).toBeLessThan(1e-3);
  });
});

describe('buildSkirtGeometry', () => {
  it('裙边顶点数大于 0 且最低点明显低于地形', () => {
    const geo = buildSkirtGeometry();
    const pos = geo.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);

    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i));
    }
    expect(minY).toBeLessThan(-worldConfig.amplitude);
  });

  it('包含顶点色与法线，且没有 uv', () => {
    const geo = buildSkirtGeometry();
    expect(geo.getAttribute('color')).toBeDefined();
    expect(geo.getAttribute('normal')).toBeDefined();
    expect(geo.getAttribute('uv')).toBeUndefined();
  });

  it('所有裙边三角形朝下，横向面朝外', () => {
    const geo = buildSkirtGeometry();
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    expect(index).not.toBeNull();
    if (!index) {
      return;
    }

    const boundaryCount = 4 * worldConfig.segments;
    const lateralIndexCount = 3 * boundaryCount * 6;
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const ab = new Vector3();
    const ac = new Vector3();
    const normal = new Vector3();

    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      normal.crossVectors(ab, ac);
      if (normal.lengthSq() < 1e-12) {
        continue;
      }
      normal.normalize();
      expect(normal.y).toBeLessThanOrEqual(1e-3);

      if (i < lateralIndexCount) {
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

describe('createIslandMesh', () => {
  it('合并后的顶点数等于地形与裙边之和', () => {
    const terrain = buildTerrainGeometry();
    const skirt = buildSkirtGeometry();
    const mesh = createIslandMesh();
    const expected = terrain.getAttribute('position').count + skirt.getAttribute('position').count;
    expect(mesh.geometry.getAttribute('position').count).toBe(expected);
  });

  it('使用顶点色与 flatShading 材质', () => {
    const mesh = createIslandMesh();
    const material = mesh.material as { vertexColors?: boolean; flatShading?: boolean };
    expect(material.vertexColors).toBe(true);
    expect(material.flatShading).toBe(true);
  });
});
