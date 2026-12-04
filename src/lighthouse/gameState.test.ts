import { describe, expect, it } from 'vitest';
import { createLighthouseGame } from './gameState';
import type { LighthouseSite } from './placement';

function site(x: number, y: number, z: number): LighthouseSite {
  return { cellX: 0, cellZ: 0, position: { x, y, z } };
}

const far = site(1000, 0, 0);

describe('createLighthouseGame', () => {
  it('start 之前不判定也不计时', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    const result = game.update({ x: 0, y: 0, z: 0 }, 1);
    expect(result.ignited).toBeNull();
    expect(game.elapsed).toBe(0);
    expect(game.litCount).toBe(0);
  });

  it('进入水平与垂直半径内点亮一次', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const first = game.update({ x: 20, y: 10, z: 0 }, 1 / 60);
    expect(first.ignited).not.toBeNull();
    expect(game.litCount).toBe(1);
    const second = game.update({ x: 20, y: 10, z: 0 }, 1 / 60);
    expect(second.ignited).toBeNull();
    expect(game.litCount).toBe(1);
  });

  it('垂直距离超限不点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const result = game.update({ x: 0, y: 61, z: 0 }, 1 / 60);
    expect(result.ignited).toBeNull();
  });

  it('水平距离超限不点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    const result = game.update({ x: 31, y: 0, z: 0 }, 1 / 60);
    expect(result.ignited).toBeNull();
  });

  it('水平距离恰好等于半径不点亮（严格小于）', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 30, y: 0, z: 0 }, 1 / 60).ignited).toBeNull();
  });

  it('水平距离略小于半径时点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 29.99, y: 0, z: 0 }, 1 / 60).ignited).not.toBeNull();
  });

  it('垂直距离恰好等于高度不点亮（严格小于）', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 0, y: 60, z: 0 }, 1 / 60).ignited).toBeNull();
  });

  it('垂直距离略小于高度时点亮', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 0, y: 59.99, z: 0 }, 1 / 60).ignited).not.toBeNull();
  });

  it('一帧最多点亮一座', () => {
    const game = createLighthouseGame([site(0, 0, 0), site(10, 0, 0)]);
    game.start();
    const first = game.update({ x: 5, y: 0, z: 0 }, 1 / 60);
    expect(first.ignited).not.toBeNull();
    expect(game.litCount).toBe(1);
    const second = game.update({ x: 5, y: 0, z: 0 }, 1 / 60);
    expect(second.ignited).not.toBeNull();
    expect(game.litCount).toBe(2);
  });

  it('全部点亮只返回一次 completed', () => {
    const game = createLighthouseGame([site(0, 0, 0)]);
    game.start();
    expect(game.update({ x: 0, y: 0, z: 0 }, 1 / 60).completed).toBe(true);
    expect(game.update({ x: 0, y: 0, z: 0 }, 1 / 60).completed).toBe(false);
    expect(game.phase).toBe('completed');
  });

  it('完成后计时冻结且不再判定', () => {
    const game = createLighthouseGame([site(0, 0, 0), far]);
    game.start();
    game.update({ x: 0, y: 0, z: 0 }, 2);
    expect(game.phase).toBe('playing');
    const elapsed = game.elapsed;
    game.update({ x: 1000, y: 0, z: 0 }, 2);
    expect(game.litCount).toBe(2);
    expect(game.elapsed).toBeGreaterThan(elapsed);
    const frozen = game.elapsed;
    const after = game.update({ x: 0, y: 0, z: 0 }, 5);
    expect(after.ignited).toBeNull();
    expect(game.elapsed).toBe(frozen);
  });

  it('空灯塔列表不会立即通关', () => {
    const game = createLighthouseGame([]);
    game.start();
    expect(game.update({ x: 0, y: 0, z: 0 }, 1).completed).toBe(false);
    expect(game.phase).toBe('playing');
  });
});
