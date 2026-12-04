import { describe, expect, it } from 'vitest';
import { lighthouseConfig } from '../config';
import { islandSpecForCell } from '../world/cellHash';
import { mulberry32 } from '../world/noise';
import {
  collectCandidates,
  pickFromCandidates,
  pickLighthouseSites,
  type Candidate,
} from './placement';

function sectorOf(angle: number): number {
  return Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 6) % 6;
}

// 与 World.spawnPoint() 一致：出生岛中心沿 z 轴外推 1.6 倍半径。
const spawnSpec = islandSpecForCell(0, 0);
if (!spawnSpec) {
  throw new Error('测试需要出生岛存在');
}
const spawn = {
  x: spawnSpec.centerX,
  z: spawnSpec.centerZ + spawnSpec.radius * 1.6,
};

describe('collectCandidates', () => {
  it('只返回有岛且距出生点在范围内的 cell', () => {
    const candidates = collectCandidates(lighthouseConfig.scanRadiusInCells, spawn);
    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(islandSpecForCell(candidate.cellX, candidate.cellZ)).not.toBeNull();
      expect(candidate.distance).toBeGreaterThanOrEqual(lighthouseConfig.minDistance);
      expect(candidate.distance).toBeLessThanOrEqual(lighthouseConfig.maxDistance);
      expect(candidate.distance).toBeCloseTo(
        Math.hypot(candidate.position.x - spawn.x, candidate.position.z - spawn.z),
        5,
      );
    }
  });

  it('候选 cell 唯一', () => {
    const candidates = collectCandidates(lighthouseConfig.fallbackScanRadiusInCells, spawn);
    const keys = new Set(candidates.map((c) => `${c.cellX},${c.cellZ}`));
    expect(keys.size).toBe(candidates.length);
  });
});

describe('pickFromCandidates', () => {
  const makeCandidate = (
    cellX: number,
    cellZ: number,
    angle: number,
    distance: number,
  ): Candidate => ({
    cellX,
    cellZ,
    angle,
    distance,
    position: {
      x: Math.cos(angle) * distance,
      y: 0,
      z: Math.sin(angle) * distance,
    },
  });

  it('目标数超过候选数时返回全部候选', () => {
    const candidates: Candidate[] = [
      makeCandidate(1, 0, 0, 500),
      makeCandidate(0, 1, Math.PI / 2, 600),
    ];
    const picked = pickFromCandidates(candidates, mulberry32(1), 5);
    expect(picked).toHaveLength(2);
  });

  it('优先覆盖不同方向扇区', () => {
    const candidates: Candidate[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = -Math.PI + (i + 0.5) * (Math.PI / 3);
      candidates.push(makeCandidate(i, 0, angle, 600));
    }
    const picked = pickFromCandidates(candidates, mulberry32(7), 5);
    expect(new Set(picked.map((c) => sectorOf(c.angle))).size).toBe(5);
  });
});

describe('pickLighthouseSites', () => {
  it('同一种子结果完全一致', () => {
    expect(pickLighthouseSites(20261204, spawn)).toEqual(
      pickLighthouseSites(20261204, spawn),
    );
  });

  it('数量在 5–7 之间', () => {
    const sites = pickLighthouseSites(20261204, spawn);
    expect(sites.length).toBeGreaterThanOrEqual(lighthouseConfig.countMin);
    expect(sites.length).toBeLessThanOrEqual(lighthouseConfig.countMax);
  });

  it('每座灯塔都落在有岛 cell 且距出生点合规', () => {
    const sites = pickLighthouseSites(20261204, spawn);
    for (const site of sites) {
      expect(islandSpecForCell(site.cellX, site.cellZ)).not.toBeNull();
      const distance = Math.hypot(site.position.x - spawn.x, site.position.z - spawn.z);
      expect(distance).toBeGreaterThanOrEqual(lighthouseConfig.minDistance);
      expect(distance).toBeLessThanOrEqual(lighthouseConfig.maxDistance);
    }
  });

  it('至少覆盖 3 个方向扇区', () => {
    const sites = pickLighthouseSites(20261204, spawn);
    const sectors = new Set(
      sites.map((s) =>
        sectorOf(Math.atan2(s.position.z - spawn.z, s.position.x - spawn.x)),
      ),
    );
    expect(sectors.size).toBeGreaterThanOrEqual(3);
  });

  it('cell 不重复', () => {
    const sites = pickLighthouseSites(20261204, spawn);
    const keys = new Set(sites.map((s) => `${s.cellX},${s.cellZ}`));
    expect(keys.size).toBe(sites.length);
  });
});
