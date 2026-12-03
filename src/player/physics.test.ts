import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { integrateVelocity, resolveCollision } from './physics';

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
