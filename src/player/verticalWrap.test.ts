import { describe, expect, it } from 'vitest';
import { worldWrapConfig } from '../config';
import { applyVerticalWrap } from './verticalWrap';

describe('applyVerticalWrap', () => {
  it('高于循环底部时不动', () => {
    const position = { x: 1, y: worldWrapConfig.bottom, z: 2 };
    expect(applyVerticalWrap(position)).toBe(false);
    expect(position.y).toBe(worldWrapConfig.bottom);
    expect(position.x).toBe(1);
    expect(position.z).toBe(2);
  });

  it('低于循环底部时整体抬回顶部，水平位置不变', () => {
    const overshoot = 12;
    const position = { x: 5, y: worldWrapConfig.bottom - overshoot, z: -3 };
    expect(applyVerticalWrap(position)).toBe(true);
    expect(position.y).toBe(worldWrapConfig.top - overshoot);
    expect(position.x).toBe(5);
    expect(position.z).toBe(-3);
  });
});
