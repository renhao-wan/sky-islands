import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { World, cellKey } from './World';

describe('cellKey', () => {
  it('相同坐标相同 key', () => {
    expect(cellKey(1, -2)).toBe(cellKey(1, -2));
    expect(cellKey(1, -2)).not.toBe(cellKey(-2, 1));
  });
});

describe('World', () => {
  it('初始化后 spawnPoint 在出生岛上方', () => {
    const scene = new Scene();
    const world = new World(scene);
    const spawn = world.spawnPoint();
    expect(spawn.y).toBeGreaterThan(0);
    world.dispose();
  });

  it('update 后激活出生岛附近的岛', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    expect(world.activeCount).toBeGreaterThan(0);
    world.dispose();
  });

  it('出生岛中心处能查询到地面', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    const center = world.spawnLookTarget();
    expect(world.sampleGround(center.x, center.z)).not.toBeNull();
    world.dispose();
  });

  it('出生点位于出生岛外侧上方', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    const spawn = world.spawnPoint();
    expect(world.sampleGround(spawn.x, spawn.z)).toBeNull();
    world.dispose();
  });

  it('远在岛群之外查询不到地面', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    expect(world.sampleGround(100000, 100000)).toBeNull();
    world.dispose();
  });
});
