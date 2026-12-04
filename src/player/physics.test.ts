import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GroundHit } from '../world/World';
import {
  integrateVelocity,
  resolveCollision,
  resolveIslandCollision,
  resolveObstacleCollision,
  type Obstacle,
} from './physics';

const options = {
  clearance: 2,
  stepTolerance: 8,
  pushMargin: 0.5,
  pushDepth: 80,
};

const island: GroundHit = {
  height: 40,
  centerX: 0,
  centerZ: 0,
  contourRadius: 50,
};

describe('integrateVelocity', () => {
  it('加速度会改变速度', () => {
    const velocity = new Vector3(0, 0, 0);
    integrateVelocity(velocity, new Vector3(10, 0, 0), 0.98, 0.5);
    expect(velocity.x).toBeGreaterThan(0);
  });

  it('阻尼按帧率解耦：一大步约等于两小步', () => {
    const big = new Vector3(5, 0, 0);
    const small = new Vector3(5, 0, 0);
    integrateVelocity(big, new Vector3(0, 0, 0), 0.98, 1 / 60);
    integrateVelocity(small, new Vector3(0, 0, 0), 0.98, 1 / 120);
    integrateVelocity(small, new Vector3(0, 0, 0), 0.98, 1 / 120);
    expect(big.x).toBeCloseTo(small.x, 10);
  });

  it('无加速度时速度按阻尼衰减', () => {
    const velocity = new Vector3(0, 0, 10);
    integrateVelocity(velocity, new Vector3(0, 0, 0), 0.5, 1 / 60);
    expect(velocity.z).toBeCloseTo(5, 10);
  });
});

describe('resolveCollision', () => {
  it('低于地表时抬升并清零向下速度', () => {
    const position = new Vector3(0, 1, 0);
    const velocity = new Vector3(0, -20, 0);
    const hit = resolveCollision(position, velocity, 10, 2);
    expect(hit).toBe(true);
    expect(position.y).toBe(12);
    expect(velocity.y).toBe(0);
  });

  it('高于地表时不改动', () => {
    const position = new Vector3(0, 30, 0);
    const velocity = new Vector3(0, -5, 0);
    const hit = resolveCollision(position, velocity, 10, 2);
    expect(hit).toBe(false);
    expect(position.y).toBe(30);
    expect(velocity.y).toBe(-5);
  });

  it('从下方进入时不抬升', () => {
    const position = new Vector3(0, 1, 0);
    const velocity = new Vector3(0, 5, 0);
    const hit = resolveCollision(position, velocity, 10, 2, false);
    expect(hit).toBe(false);
    expect(position.y).toBe(1);
    expect(velocity.y).toBe(5);
  });

  it('贴地时的向上速度保留', () => {
    const position = new Vector3(0, 11, 0);
    const velocity = new Vector3(0, 8, 0);
    resolveCollision(position, velocity, 10, 2);
    expect(position.y).toBe(12);
    expect(velocity.y).toBe(8);
  });
});

describe('resolveIslandCollision', () => {
  it('从岛外水平切入山壁时推回轮廓边缘，而不是瞬移到岛顶', () => {
    const position = new Vector3(30, 10, 0);
    const velocity = new Vector3(0, 0, 10);
    const result = resolveIslandCollision(position, velocity, null, 10, island, options);
    expect(result).toBe('push');
    expect(Math.hypot(position.x, position.z)).toBeCloseTo(50.5, 5);
    expect(position.y).toBe(10);
    expect(velocity.y).toBe(0);
  });

  it('从上方落下时吸附到地面 + 净空', () => {
    const position = new Vector3(0, 38, 0);
    const velocity = new Vector3(0, -20, 0);
    const previousGround: GroundHit = { ...island, height: 39 };
    const result = resolveIslandCollision(
      position,
      velocity,
      previousGround,
      45,
      island,
      options,
    );
    expect(result).toBe('land');
    expect(position.y).toBe(42);
    expect(velocity.y).toBe(0);
  });

  it('顺坡爬升在容差内时吸附而不是推回', () => {
    const position = new Vector3(0, 41, 0);
    const velocity = new Vector3(0, 0, 0);
    // 从岛外进入，上一帧比目标地面只低 1 米，在 12 米容差内视为顺坡。
    const result = resolveIslandCollision(
      position,
      velocity,
      null,
      41,
      { ...island, height: 40 },
      { ...options, stepTolerance: 12 },
    );
    expect(result).toBe('land');
    expect(position.y).toBe(42);
  });

  it('远低于岛顶时视为从岛底飞过，不参与碰撞', () => {
    const position = new Vector3(0, -50, 0);
    const velocity = new Vector3(0, -5, 0);
    const result = resolveIslandCollision(position, velocity, null, -50, island, options);
    expect(result).toBe('none');
    expect(position.x).toBe(0);
    expect(position.z).toBe(0);
    expect(position.y).toBe(-50);
  });

  it('已经高于岛顶时不改动', () => {
    const position = new Vector3(0, 60, 0);
    const velocity = new Vector3(0, -5, 0);
    const result = resolveIslandCollision(position, velocity, null, 60, island, options);
    expect(result).toBe('none');
    expect(position.y).toBe(60);
  });
});

describe('resolveObstacleCollision', () => {
  const tree: Obstacle = {
    x: 10,
    z: 0,
    radius: 4,
    bottom: 40,
    top: 47,
  };

  it('从侧面进入树冠时沿径向推到边缘，并消掉朝向树心的速度', () => {
    const position = new Vector3(10.5, 43, 0);
    const velocity = new Vector3(-5, 0, 3);
    const hit = resolveObstacleCollision(position, velocity, tree, 2);
    expect(hit).toBe(true);
    expect(position.x).toBe(14);
    expect(position.z).toBe(0);
    expect(position.y).toBe(43);
    expect(velocity.x).toBe(0);
    // 切向速度保留，掠过树冠时不会急停。
    expect(velocity.z).toBe(3);
  });

  it('高于树顶时不碰撞', () => {
    const position = new Vector3(10.5, 50, 0);
    const velocity = new Vector3(-5, 0, 0);
    expect(resolveObstacleCollision(position, velocity, tree, 2)).toBe(false);
    expect(position.x).toBe(10.5);
    expect(velocity.x).toBe(-5);
  });

  it('低于树底（从岛下方飞过）时不碰撞', () => {
    const position = new Vector3(10.5, 37, 0);
    const velocity = new Vector3(0, 0, 0);
    expect(resolveObstacleCollision(position, velocity, tree, 2)).toBe(false);
  });

  it('在圆柱半径之外时不碰撞', () => {
    const position = new Vector3(15, 43, 0);
    const velocity = new Vector3(0, 0, 0);
    expect(resolveObstacleCollision(position, velocity, tree, 2)).toBe(false);
  });

  it('正好位于障碍中心时按默认方向推出', () => {
    const position = new Vector3(10, 43, 0);
    const velocity = new Vector3(0, 0, 0);
    expect(resolveObstacleCollision(position, velocity, tree, 2)).toBe(true);
    expect(position.x).toBe(14);
    expect(position.z).toBe(0);
  });
});
