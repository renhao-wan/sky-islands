import { describe, expect, it } from 'vitest';
import { createAudio, rainGain, windCutoff, windGain } from './audio';

describe('windCutoff', () => {
  it('随速度升高并封顶', () => {
    expect(windCutoff(0)).toBe(300);
    expect(windCutoff(55)).toBe(1200);
    expect(windCutoff(200)).toBe(1200);
  });
});

describe('windGain', () => {
  it('随速度升高并封顶', () => {
    expect(windGain(0)).toBe(0);
    expect(windGain(55)).toBeCloseTo(0.08, 6);
    expect(windGain(200)).toBeCloseTo(0.08, 6);
  });
});

describe('rainGain', () => {
  it('随雨强升高并夹在 0..1', () => {
    expect(rainGain(0)).toBe(0);
    expect(rainGain(1)).toBeCloseTo(0.05, 6);
    expect(rainGain(-1)).toBe(0);
    expect(rainGain(3)).toBeCloseTo(0.05, 6);
  });
});

describe('createAudio', () => {
  it('无 window 环境静默降级，不抛错', () => {
    const audio = createAudio();
    expect(() => {
      audio.unlock();
      audio.setSpeed(55);
      audio.setWeather(1);
      audio.playThunder(0.5);
      audio.playIgnite();
      audio.playCompletion();
      audio.toggleMute();
      audio.dispose();
    }).not.toThrow();
  });
});
