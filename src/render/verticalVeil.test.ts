import { describe, expect, it } from 'vitest';
import { worldWrapConfig } from '../config';
import { createVeilState, stepVeil } from './verticalVeil';

const { bottom, veilRange, veilFadeSeconds } = worldWrapConfig;

describe('stepVeil', () => {
  it('远离底部时完全透明', () => {
    const state = createVeilState();
    stepVeil(state, bottom + veilRange + 500, false, 0.016);
    expect(state.opacity).toBe(0);
  });

  it('接近底部时按高度线性变白', () => {
    const state = createVeilState();
    stepVeil(state, bottom + veilRange * 0.25, false, 0.016);
    expect(state.opacity).toBeCloseTo(0.75, 6);
  });

  it('到达底部时完全被云雾遮住', () => {
    const state = createVeilState();
    stepVeil(state, bottom, false, 0.016);
    expect(state.opacity).toBe(1);
  });

  it('瞬移那一帧锁满白，随后线性淡出', () => {
    const state = createVeilState();
    stepVeil(state, worldWrapConfig.top, true, 0.016);
    expect(state.opacity).toBe(1);

    stepVeil(state, worldWrapConfig.top, false, veilFadeSeconds / 2);
    expect(state.opacity).toBeCloseTo(0.5, 6);

    stepVeil(state, worldWrapConfig.top, false, veilFadeSeconds / 2);
    expect(state.opacity).toBe(0);
  });

  it('暂停（dt 为 0）时不衰减', () => {
    const state = createVeilState();
    stepVeil(state, worldWrapConfig.top, true, 0.016);
    stepVeil(state, worldWrapConfig.top, false, 0);
    expect(state.opacity).toBe(1);
  });
});
