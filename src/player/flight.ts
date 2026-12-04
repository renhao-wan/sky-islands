export interface FlightInput {
  /** -1 俯冲 … +1 拉升。松开为 0，姿态自动回中。 */
  pitch: number;
  /** -1 右压坡 … +1 左压坡。松开为 0，机翼自动改平。 */
  bank: number;
}

export interface FlightState {
  /** 沿机头方向的气流速度（m/s）。 */
  speed: number;
  /** 俯仰角（弧度），正值抬头。 */
  pitch: number;
  /** 坡度（弧度），正值左翼下沉。 */
  bank: number;
}

export interface FlightConfig {
  /** 松杆时的巡航速度。 */
  trimSpeed: number;
  minSpeed: number;
  maxSpeed: number;
  /** W/S 把姿态推向目标值的角速度（rad/s）。 */
  pitchRate: number;
  /** 松杆后姿态回中的角速度（rad/s）。 */
  pitchReturnRate: number;
  /** 最大俯冲角（低头，弧度）。 */
  maxPitch: number;
  /**
   * 最大抬头角（弧度）。缺省与 maxPitch 相同。
   * 抬头过大时速度会被压得很低，滑翔翼看起来像急刹悬停，所以单独收窄。
   */
  maxClimbPitch?: number;
  bankRate: number;
  bankReturnRate: number;
  maxBank: number;
  /** 重力，用于「高度换速度」。 */
  gravity: number;
  /** 俯冲/爬升转换为速度变化的效率。 */
  energyGain: number;
  /** 速度回归巡航速度的速率（1/s）。 */
  dragRate: number;
  /** 平飞时的下沉率（m/s）。 */
  sinkRate: number;
  /** 坡度转弯系数：ω = gain · g · tan(bank) / speed。 */
  turnGain: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** 以固定角速度逼近目标值，避免姿态瞬间跳变。 */
export function approach(current: number, target: number, rate: number, dt: number): number {
  const delta = target - current;
  const step = rate * dt;
  if (Math.abs(delta) <= step) {
    return target;
  }
  return current + Math.sign(delta) * step;
}

export function createFlightState(speed: number): FlightState {
  return { speed, pitch: 0, bank: 0 };
}

/**
 * 姿态保持（attitude hold）飞行模型：
 * - W/S 设定目标俯仰，松手自动回平；
 * - A/D 设定目标坡度，松手自动改平；
 * - 俯冲把高度换成速度，爬升再把速度换回高度，中性时阻力拉回巡航速度。
 */
export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig,
): void {
  const pitchInput = clamp(input.pitch, -1, 1);
  // 抬头与俯冲允许的角度不同：低头可以压到 maxPitch，抬头只到 maxClimbPitch。
  const pitchLimit =
    pitchInput > 0 ? (config.maxClimbPitch ?? config.maxPitch) : config.maxPitch;
  const pitchTarget = pitchInput * pitchLimit;
  state.pitch = approach(
    state.pitch,
    pitchTarget,
    input.pitch === 0 ? config.pitchReturnRate : config.pitchRate,
    dt,
  );

  const bankTarget = clamp(input.bank, -1, 1) * config.maxBank;
  state.bank = approach(
    state.bank,
    bankTarget,
    input.bank === 0 ? config.bankReturnRate : config.bankRate,
    dt,
  );

  // 低头（pitch < 0）时 diveAccel 为正，速度上升；抬头时反之。
  const diveAccel = -Math.sin(state.pitch) * config.gravity * config.energyGain;
  const drag = (state.speed - config.trimSpeed) * config.dragRate;
  state.speed = clamp(
    state.speed + (diveAccel - drag) * dt,
    config.minSpeed,
    config.maxSpeed,
  );
}

/** 竖直速度：机头指向决定爬升/下沉，平飞时仍有固定下沉率。 */
export function verticalSpeed(state: FlightState, config: FlightConfig): number {
  return (
    state.speed * Math.sin(state.pitch) -
    config.sinkRate * Math.cos(state.pitch)
  );
}

/** 水平速度：俯仰角越大，水平分量越小。 */
export function horizontalSpeed(state: FlightState): number {
  return state.speed * Math.cos(state.pitch);
}

/** 坡度产生的协调转弯角速度（rad/s），正值左转。 */
export function turnRate(state: FlightState, config: FlightConfig): number {
  return (
    (config.turnGain * config.gravity * Math.tan(state.bank)) /
    Math.max(state.speed, 1)
  );
}

/** 把飞行状态和水平朝向合成为世界速度。 */
export function flightVelocity(
  state: FlightState,
  headingX: number,
  headingZ: number,
  config: FlightConfig,
  out: { x: number; y: number; z: number },
): void {
  const horizontal = horizontalSpeed(state);
  const length = Math.hypot(headingX, headingZ);
  const hx = length > 1e-4 ? headingX / length : 0;
  const hz = length > 1e-4 ? headingZ / length : -1;
  out.x = hx * horizontal;
  out.y = verticalSpeed(state, config);
  out.z = hz * horizontal;
}

/**
 * 近地辅助：离岛面越近，给机头越多抬头偏置（以 -1..1 的输入量表示），
 * 让玩家在贴地飞行时不会因为一直平飞而刮到树冠或岛面。
 */
export function terrainPitchBias(
  heightAboveGround: number | null,
  range: number,
  strength: number,
): number {
  if (heightAboveGround === null || heightAboveGround >= range) {
    return 0;
  }
  const t = 1 - clamp(heightAboveGround, 0, range) / range;
  return t * t * strength;
}

/** 坡度转弯时把相机朝向绕世界 Y 轴转过 delta 弧度。 */
export function shortestAngleDelta(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}
