import { describe, expect, it } from 'vitest';
import { formatElapsed } from './hud';

describe('formatElapsed', () => {
  it('格式化为 mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(65)).toBe('01:05');
    expect(formatElapsed(3599)).toBe('59:59');
  });

  it('负数与小数向下取整', () => {
    expect(formatElapsed(-3)).toBe('00:00');
    expect(formatElapsed(59.9)).toBe('00:59');
  });
});
