import { describe, expect, it } from 'vitest';
import {
  approach,
  createFlightState,
  flightVelocity,
  horizontalSpeed,
  shortestAngleDelta,
  stepFlight,
  terrainPitchBias,
  turnRate,
  verticalSpeed,
  type FlightConfig,
  type FlightState,
} from './flight';

const config: FlightConfig = {
  trimSpeed: 34,
  minSpeed: 12,
  maxSpeed: 85,
  pitchRate: Math.PI / 4,
  pitchReturnRate: Math.PI / 3,
  maxPitch: (30 * Math.PI) / 180,
  maxClimbPitch: (18 * Math.PI) / 180,
  bankRate: Math.PI / 3,
  bankReturnRate: Math.PI / 3,
  maxBank: (45 * Math.PI) / 180,
  gravity: 9.81,
  energyGain: 1,
  dragRate: 0.6,
  sinkRate: 2.4,
  turnGain: 1,
};

function makeState(overrides: Partial<FlightState> = {}): FlightState {
  return { ...createFlightState(config.trimSpeed), ...overrides };
}

describe('approach', () => {
  it('按角速度逼近目标且不越过', () => {
    expect(approach(0, 1, 2, 0.25)).toBeCloseTo(0.5);
    expect(approach(0.9, 1, 2, 0.25)).toBe(1);
    expect(approach(-0.9, -1, 2, 0.25)).toBe(-1);
  });
});

describe('stepFlight 姿态保持', () => {
  it('W 压低头、S 抬起头的方向正确', () => {
    const down = makeState();
    stepFlight(down, { pitch: -1, bank: 0 }, 0.1, config);
    expect(down.pitch).toBeLessThan(0);

    const up = makeState();
    stepFlight(up, { pitch: 1, bank: 0 }, 0.1, config);
    expect(up.pitch).toBeGreaterThan(0);
  });

  it('松开俯仰输入后自动回平', () => {
    const state = makeState({ pitch: config.maxPitch });
    stepFlight(state, { pitch: 0, bank: 0 }, 0.1, config);
    expect(Math.abs(state.pitch)).toBeLessThan(config.maxPitch);
    for (let i = 0; i < 60; i++) {
      stepFlight(state, { pitch: 0, bank: 0 }, 1 / 60, config);
    }
    expect(state.pitch).toBeCloseTo(0, 5);
  });

  it('松开坡度输入后自动改平', () => {
    const state = makeState({ bank: config.maxBank });
    for (let i = 0; i < 60; i++) {
      stepFlight(state, { pitch: 0, bank: 0 }, 1 / 60, config);
    }
    expect(state.bank).toBeCloseTo(0, 5);
  });

  it('俯冲把高度换成速度，爬升让速度回落', () => {
    const dive = makeState();
    for (let i = 0; i < 120; i++) {
      stepFlight(dive, { pitch: -1, bank: 0 }, 1 / 60, config);
    }
    expect(dive.speed).toBeGreaterThan(config.trimSpeed);
    expect(verticalSpeed(dive, config)).toBeLessThan(0);

    const climb = makeState({ speed: 60 });
    for (let i = 0; i < 120; i++) {
      stepFlight(climb, { pitch: 1, bank: 0 }, 1 / 60, config);
    }
    expect(climb.speed).toBeLessThan(60);
  });

  it('抬头幅度小于俯冲幅度，拉杆不会变成急刹悬停', () => {
    const climb = makeState();
    for (let i = 0; i < 120; i++) {
      stepFlight(climb, { pitch: 1, bank: 0 }, 1 / 60, config);
    }
    expect(climb.pitch).toBeCloseTo(config.maxClimbPitch!, 5);
    expect(climb.pitch).toBeLessThan(config.maxPitch);

    const dive = makeState();
    for (let i = 0; i < 120; i++) {
      stepFlight(dive, { pitch: -1, bank: 0 }, 1 / 60, config);
    }
    expect(dive.pitch).toBeCloseTo(-config.maxPitch, 5);
  });

  it('速度被限制在区间内', () => {
    const fast = makeState({ speed: config.maxSpeed });
    for (let i = 0; i < 600; i++) {
      stepFlight(fast, { pitch: -1, bank: 0 }, 1 / 60, config);
    }
    expect(fast.speed).toBeLessThanOrEqual(config.maxSpeed);

    const slow = makeState({ speed: config.minSpeed });
    for (let i = 0; i < 600; i++) {
      stepFlight(slow, { pitch: 1, bank: 0 }, 1 / 60, config);
    }
    expect(slow.speed).toBeGreaterThanOrEqual(config.minSpeed);
  });
});

describe('flightVelocity', () => {
  it('水平速度随俯仰角减小，垂直速度符号正确', () => {
    const level = makeState({ pitch: 0 });
    const target = { x: 0, y: 0, z: 0 };
    flightVelocity(level, 0, -1, config, target);
    expect(target.x).toBeCloseTo(0, 6);
    expect(target.z).toBeCloseTo(-config.trimSpeed, 6);
    expect(target.y).toBeCloseTo(-config.sinkRate, 6);
    expect(horizontalSpeed(level)).toBeCloseTo(config.trimSpeed, 6);

    const dive = makeState({ pitch: -0.3 });
    flightVelocity(dive, 0, -1, config, target);
    expect(target.y).toBeLessThan(0);
    expect(Math.abs(target.z)).toBeLessThan(horizontalSpeed(level));
  });

  it('朝向会被归一化', () => {
    const state = makeState();
    const target = { x: 0, y: 0, z: 0 };
    flightVelocity(state, 3, -4, config, target);
    expect(Math.hypot(target.x, target.z)).toBeCloseTo(
      horizontalSpeed(state),
      5,
    );
  });
});

describe('turnRate', () => {
  it('左坡左转、右坡右转，速度越快转得越慢', () => {
    const left = makeState({ bank: config.maxBank });
    const right = makeState({ bank: -config.maxBank });
    expect(turnRate(left, config)).toBeGreaterThan(0);
    expect(turnRate(right, config)).toBeLessThan(0);
    expect(Math.abs(turnRate(makeState({ bank: config.maxBank, speed: 70 }), config))).toBeLessThan(
      Math.abs(turnRate(left, config)),
    );
  });

  it('无坡度时不转弯', () => {
    expect(turnRate(makeState(), config)).toBe(0);
  });
});

describe('terrainPitchBias', () => {
  it('离地越近抬头偏置越大，超出范围为零', () => {
    expect(terrainPitchBias(null, 25, 0.8)).toBe(0);
    expect(terrainPitchBias(30, 25, 0.8)).toBe(0);
    const high = terrainPitchBias(20, 25, 0.8);
    const low = terrainPitchBias(5, 25, 0.8);
    expect(low).toBeGreaterThan(high);
    expect(low).toBeLessThanOrEqual(0.8);
  });
});

describe('shortestAngleDelta', () => {
  it('跨过 ±π 时取最短方向', () => {
    expect(shortestAngleDelta(0.1, 0.2)).toBeCloseTo(0.1);
    expect(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(shortestAngleDelta(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2);
  });
});
