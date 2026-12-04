import { describe, expect, it } from 'vitest';
import { formatElapsed, windArrowAngle, windDirectionName } from './hud';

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

describe('windDirectionName', () => {
  it('把方位角映射到八个方向', () => {
    expect(windDirectionName(0)).toBe('北');
    expect(windDirectionName(45)).toBe('东北');
    expect(windDirectionName(90)).toBe('东');
    expect(windDirectionName(180)).toBe('南');
    expect(windDirectionName(270)).toBe('西');
    expect(windDirectionName(315)).toBe('西北');
  });

  it('负角度与超过一圈的角度都能归一化', () => {
    expect(windDirectionName(-90)).toBe('西');
    expect(windDirectionName(450)).toBe('东');
    expect(windDirectionName(360)).toBe('北');
  });
});

describe('windArrowAngle', () => {
  it('把风向角归一化到 0–360', () => {
    expect(windArrowAngle(0)).toBe(0);
    expect(windArrowAngle(90)).toBe(90);
    expect(windArrowAngle(360)).toBe(0);
    expect(windArrowAngle(450)).toBe(90);
    expect(windArrowAngle(-90)).toBe(270);
  });
});
