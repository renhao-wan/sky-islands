import { lighthouseConfig } from '../config';
import { islandSpecForCell, type IslandSpec } from '../world/cellHash';
import { createHeightSampler } from '../world/heightfield';
import { mulberry32 } from '../world/noise';

export interface LighthouseSite {
  cellX: number;
  cellZ: number;
  position: { x: number; y: number; z: number };
}

export interface Candidate {
  cellX: number;
  cellZ: number;
  angle: number;
  distance: number;
}

const SECTOR_COUNT = 6;

function sectorOf(angle: number): number {
  return Math.floor(((angle + Math.PI) / (2 * Math.PI)) * SECTOR_COUNT) % SECTOR_COUNT;
}

export function collectCandidates(radiusInCells: number): Candidate[] {
  const candidates: Candidate[] = [];
  for (let dz = -radiusInCells; dz <= radiusInCells; dz++) {
    for (let dx = -radiusInCells; dx <= radiusInCells; dx++) {
      if (dx === 0 && dz === 0) {
        continue;
      }
      const spec = islandSpecForCell(dx, dz);
      if (!spec) {
        continue;
      }
      const distance = Math.hypot(spec.centerX, spec.centerZ);
      if (distance < lighthouseConfig.minDistance || distance > lighthouseConfig.maxDistance) {
        continue;
      }
      candidates.push({
        cellX: dx,
        cellZ: dz,
        angle: Math.atan2(spec.centerZ, spec.centerX),
        distance,
      });
    }
  }
  return candidates;
}

export function pickFromCandidates(
  candidates: Candidate[],
  rand: () => number,
  target: number,
): Candidate[] {
  const remaining = [...candidates];
  const picked: Candidate[] = [];

  for (let sector = 0; sector < SECTOR_COUNT && picked.length < target; sector++) {
    const inSector = remaining.filter((c) => sectorOf(c.angle) === sector);
    if (inSector.length === 0) {
      continue;
    }
    const choice = inSector[Math.floor(rand() * inSector.length)];
    picked.push(choice);
    remaining.splice(remaining.indexOf(choice), 1);
  }

  while (picked.length < target && remaining.length > 0) {
    const index = Math.floor(rand() * remaining.length);
    picked.push(remaining[index]);
    remaining.splice(index, 1);
  }

  return picked;
}

function highestPoint(spec: IslandSpec): { x: number; y: number; z: number } {
  const sampler = createHeightSampler(spec);
  const ring = spec.radius * 0.35;
  let best = {
    x: spec.centerX,
    y: sampler(spec.centerX, spec.centerZ),
    z: spec.centerZ,
  };
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = spec.centerX + Math.cos(angle) * ring;
    const z = spec.centerZ + Math.sin(angle) * ring;
    const y = sampler(x, z);
    if (y > best.y) {
      best = { x, y, z };
    }
  }
  return best;
}

export function pickLighthouseSites(seed: number): LighthouseSite[] {
  const rand = mulberry32(seed);
  const target =
    lighthouseConfig.countMin +
    Math.floor(rand() * (lighthouseConfig.countMax - lighthouseConfig.countMin + 1));

  let candidates = collectCandidates(lighthouseConfig.scanRadiusInCells);
  if (candidates.length < lighthouseConfig.countMin) {
    candidates = collectCandidates(lighthouseConfig.fallbackScanRadiusInCells);
  }

  return pickFromCandidates(candidates, rand, target)
    .map((candidate) => {
      const spec = islandSpecForCell(candidate.cellX, candidate.cellZ);
      if (!spec) {
        return null;
      }
      return { cellX: candidate.cellX, cellZ: candidate.cellZ, position: highestPoint(spec) };
    })
    .filter((site): site is LighthouseSite => site !== null)
    .sort((a, b) => Math.atan2(a.position.z, a.position.x) - Math.atan2(b.position.z, b.position.x));
}
