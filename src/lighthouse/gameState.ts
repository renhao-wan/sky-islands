import { lighthouseConfig } from '../config';
import type { LighthouseSite } from './placement';

export type LighthousePhase = 'playing' | 'completed';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LighthouseGame {
  readonly total: number;
  readonly litCount: number;
  readonly phase: LighthousePhase;
  readonly elapsed: number;
  readonly sites: readonly LighthouseSite[];
  isLit(index: number): boolean;
  start(): void;
  update(position: Vec3, dt: number): { ignited: LighthouseSite | null; completed: boolean };
}

export function createLighthouseGame(sites: LighthouseSite[]): LighthouseGame {
  const lit = new Set<number>();
  let phase: LighthousePhase = 'playing';
  let elapsed = 0;
  let started = false;

  return {
    total: sites.length,
    get litCount(): number {
      return lit.size;
    },
    get phase(): LighthousePhase {
      return phase;
    },
    get elapsed(): number {
      return elapsed;
    },
    sites,
    isLit(index: number): boolean {
      return lit.has(index);
    },
    start(): void {
      started = true;
    },
    update(position: Vec3, dt: number): { ignited: LighthouseSite | null; completed: boolean } {
      if (!started || phase === 'completed') {
        return { ignited: null, completed: false };
      }

      elapsed += dt;

      // 水平与垂直判定分开：水平用圆形半径，垂直用固定高度差。
      const radiusSq = lighthouseConfig.igniteRadius * lighthouseConfig.igniteRadius;
      let ignited: LighthouseSite | null = null;
      let ignitedIndex = -1;

      for (let i = 0; i < sites.length; i++) {
        if (lit.has(i)) {
          continue;
        }
        const dx = position.x - sites[i].position.x;
        const dz = position.z - sites[i].position.z;
        const dy = position.y - sites[i].position.y;
        // 严格小于：恰好等于半径或高度时不算进入。
        if (dx * dx + dz * dz >= radiusSq) {
          continue;
        }
        if (Math.abs(dy) >= lighthouseConfig.igniteHeight) {
          continue;
        }
        ignited = sites[i];
        ignitedIndex = i;
        break;
      }

      if (ignitedIndex >= 0) {
        lit.add(ignitedIndex);
      }

      // 空列表不算通关，避免没有灯塔的极端情况直接结束。
      const completed = sites.length > 0 && lit.size === sites.length;
      if (completed) {
        phase = 'completed';
      }

      return { ignited, completed };
    },
  };
}
