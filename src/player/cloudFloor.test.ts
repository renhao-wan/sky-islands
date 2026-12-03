import { describe, expect, it } from 'vitest';
import { cloudFloorConfig } from '../config';
import { applyCloudFloor } from './cloudFloor';

function state(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) {
  return { position: { x, y, z }, velocity: { x: vx, y: vy, z: vz } };
}

describe('applyCloudFloor', () => {
  it('高于影响高度时不做任何事', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 100, 0, 10, -20, 5);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(position.y).toBe(cloudFloorConfig.topY + 100);
    expect(velocity).toEqual({ x: 10, y: -20, z: 5 });
  });

  it('进入影响高度后产生向上加速度并衰减水平速度', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 20, 0, 20, -30, 0);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(velocity.y).toBeGreaterThan(-30);
    expect(Math.abs(velocity.x)).toBeLessThan(20);
    expect(Math.abs(velocity.z)).toBeLessThan(1e-9);
  });

  it('低于顶面时被夹住并清零向下的竖直速度', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY - 50, 0, 20, -60, 10);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(position.y).toBe(cloudFloorConfig.topY);
    expect(velocity.y).toBe(0);
  });

  it('水平速度方向保持不变', () => {
    const { position, velocity } = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 40);
    applyCloudFloor(position, velocity, 1 / 60);
    expect(velocity.x / velocity.z).toBeCloseTo(30 / 40, 6);
  });

  it('阻尼与帧率无关', () => {
    const a = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 0);
    const b = state(0, cloudFloorConfig.topY + 10, 0, 30, 0, 0);
    applyCloudFloor(a.position, a.velocity, 1 / 60);
    applyCloudFloor(b.position, b.velocity, 1 / 120);
    applyCloudFloor(b.position, b.velocity, 1 / 120);
    expect(a.velocity.x).toBeCloseTo(b.velocity.x, 3);
  });
});
