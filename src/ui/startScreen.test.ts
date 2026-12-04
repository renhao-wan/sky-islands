import { describe, expect, it } from 'vitest';
import { shouldShowOnUnlock } from './startScreen';

describe('shouldShowOnUnlock', () => {
  it('通关后解锁指针不再恢复开始遮罩', () => {
    expect(shouldShowOnUnlock('completed')).toBe(false);
  });

  it('游戏中解锁指针恢复开始遮罩', () => {
    expect(shouldShowOnUnlock('playing')).toBe(true);
  });

  it('通关面板关闭后解锁指针恢复开始遮罩', () => {
    expect(shouldShowOnUnlock('completed', false)).toBe(true);
  });
});
