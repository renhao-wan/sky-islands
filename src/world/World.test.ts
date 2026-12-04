import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { playerConfig } from '../config';
import type { Obstacle } from '../player/physics';
import { islandSpecForCell } from './cellHash';
import { World, cellKey, shouldActivate, shouldDeactivate, shouldScatter } from './World';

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
    const ground = world.sampleGround(center.x, center.z);
    expect(ground).not.toBeNull();
    if (!ground) return;
    // 碰撞与相机遮挡需要知道命中的是哪座岛及其轮廓半径。
    expect(ground.centerX).toBeCloseTo(center.x, 5);
    expect(ground.centerZ).toBeCloseTo(center.z, 5);
    expect(ground.contourRadius).toBeGreaterThan(0);
    world.dispose();
  });

  it('出生点在出生岛体外侧', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    const spawn = world.spawnPoint();
    const center = world.spawnLookTarget();
    const spec = islandSpecForCell(0, 0);
    expect(spec).not.toBeNull();
    if (!spec) return;
    const horizontal = Math.hypot(spawn.x - center.x, spawn.z - center.z);
    expect(horizontal).toBeGreaterThan(spec.radius);
    world.dispose();
  });

  it('出生视线与出生点等高，不默认俯视', () => {
    const scene = new Scene();
    const world = new World(scene);
    const spawn = world.spawnPoint();
    const target = world.spawnLookTarget();
    expect(target.y).toBeCloseTo(spawn.y, 5);
    world.dispose();
  });

  it('resolveObstacles 把玩家从树石圆柱中推出', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));

    // 树石碰撞体挂在岛实例的散布组上，这里直接取第一个障碍验证推出行为。
    const instances = (
      world as unknown as {
        instances: Map<string, { scatter: { obstacles: Obstacle[] } | null }>;
      }
    ).instances;
    const obstacles = [...instances.values()].flatMap(
      (instance) => instance.scatter?.obstacles ?? [],
    );
    expect(obstacles.length).toBeGreaterThan(0);

    const obstacle = obstacles[0];
    const position = new Vector3(
      obstacle.x + 0.1,
      (obstacle.bottom + obstacle.top) / 2,
      obstacle.z,
    );
    const velocity = new Vector3(-10, 0, 0);
    world.resolveObstacles(position, velocity, playerConfig.clearance);

    expect(Math.hypot(position.x - obstacle.x, position.z - obstacle.z)).toBeCloseTo(
      obstacle.radius,
      5,
    );
    expect(velocity.x).toBe(0);
    world.dispose();
  });

  it('远在岛群之外查询不到地面', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    expect(world.sampleGround(100000, 100000)).toBeNull();
    world.dispose();
  });

  it('远离后卸载已激活的岛', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    const before = world.activeCount;
    expect(before).toBeGreaterThan(0);
    world.update(0.25, new Vector3(100000, 100, 0));
    expect(world.activeCount).toBeLessThan(before);
    world.dispose();
  });

  it('dispose 后场景清空', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));
    world.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('近距离岛屿挂载树石，远离后释放', () => {
    const scene = new Scene();
    const world = new World(scene);
    world.update(0.25, new Vector3(0, 100, 0));

    const root = scene.children[0];
    const mountedMesh = root.children.find((mesh) => mesh.children.length > 0);
    expect(mountedMesh).toBeDefined();
    if (!mountedMesh) return;

    world.update(0.25, new Vector3(1200, 100, 0));
    expect(mountedMesh.children).toHaveLength(0);
    expect(root.children).toContain(mountedMesh);

    world.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('shouldActivate / shouldDeactivate 使用 1500/2000 迟滞', () => {
    expect(shouldActivate(1500)).toBe(true);
    expect(shouldActivate(1501)).toBe(false);
    expect(shouldDeactivate(2000)).toBe(false);
    expect(shouldDeactivate(2001)).toBe(true);
  });

  it('shouldScatter 只在细网格上挂载树石', () => {
    expect(shouldScatter(1100, 1)).toBe(true);
    expect(shouldScatter(1101, 1)).toBe(false);
    // 刚从远处返回 990–1100 时 LOD 可能仍是 2，粗网格上不挂树石
    expect(shouldScatter(1050, 2)).toBe(false);
    expect(shouldScatter(990, 1)).toBe(true);
  });
});
