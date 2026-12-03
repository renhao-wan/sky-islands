import { describe, expect, it } from 'vitest';
import { bloomStrengthChanged } from './postprocessing';

describe('bloomStrengthChanged', () => {
  it('差值小于 0.01 时不更新', () => {
    expect(bloomStrengthChanged(0.3, 0.305)).toBe(false);
    expect(bloomStrengthChanged(0.3, 0.295)).toBe(false);
  });

  it('差值达到 0.01 时更新', () => {
    expect(bloomStrengthChanged(0.3, 0.31)).toBe(true);
    expect(bloomStrengthChanged(0.3, 0.29)).toBe(true);
  });
});
