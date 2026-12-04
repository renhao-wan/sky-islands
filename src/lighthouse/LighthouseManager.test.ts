import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { createLighthouseManager } from './LighthouseManager';
import type { LighthouseSite } from './placement';

function site(x: number, z: number): LighthouseSite {
  return { cellX: 0, cellZ: 0, position: { x, y: 0, z } };
}

describe('createLighthouseManager', () => {
  it('玩家进入半径后触发 onIgnite 并更新进度', () => {
    const ignited: number[] = [];
    const manager = createLighthouseManager(new Scene(), [site(0, 0), site(500, 0)], {
      onIgnite: (index) => ignited.push(index),
      onComplete: () => {},
      setCloudDissolve: () => {},
    });
    manager.game.start();
    manager.update(1 / 60, { x: 0, y: 0, z: 0 });
    expect(ignited).toEqual([0]);
    expect(manager.game.litCount).toBe(1);
    manager.dispose();
  });

  it('全部点亮后只触发一次 onComplete，并推进云海消散', () => {
    let completions = 0;
    const dissolve: number[] = [];
    const manager = createLighthouseManager(new Scene(), [site(0, 0), site(10, 0)], {
      onIgnite: () => {},
      onComplete: () => {
        completions += 1;
      },
      setCloudDissolve: (radius) => dissolve.push(radius),
    });
    manager.game.start();
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    manager.update(1 / 60, { x: 5, y: 0, z: 0 });
    expect(completions).toBe(1);
    expect(dissolve.length).toBeGreaterThan(1);
    expect(dissolve[dissolve.length - 1]).toBeGreaterThan(0);
    manager.dispose();
  });

  it('dispose 不抛错', () => {
    const manager = createLighthouseManager(new Scene(), [site(0, 0)], {
      onIgnite: () => {},
      onComplete: () => {},
      setCloudDissolve: () => {},
    });
    manager.dispose();
    expect(() => manager.dispose()).not.toThrow();
  });
});
