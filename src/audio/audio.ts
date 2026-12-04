const MAX_SPEED = 55;
const WIND_BASE_HZ = 300;
const WIND_RANGE_HZ = 900;
const WIND_MAX_GAIN = 0.08;

export function windCutoff(speed: number): number {
  return WIND_BASE_HZ + Math.min(Math.max(speed, 0) / MAX_SPEED, 1) * WIND_RANGE_HZ;
}

export function windGain(speed: number): number {
  return Math.min(Math.max(speed, 0) / MAX_SPEED, 1) * WIND_MAX_GAIN;
}

export interface GameAudio {
  unlock(): void;
  setSpeed(speed: number): void;
  playIgnite(): void;
  playCompletion(): void;
  toggleMute(): void;
  dispose(): void;
}

export function createAudio(): GameAudio {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let windGainNode: GainNode | null = null;
  let windFilter: BiquadFilterNode | null = null;
  let muted = false;
  let disposed = false;

  const ensureContext = (): AudioContext | null => {
    if (context || disposed) {
      return context;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return null;
    }

    context = new AudioCtor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = WIND_BASE_HZ;

    windGainNode = context.createGain();
    windGainNode.gain.value = 0;

    source.connect(windFilter);
    windFilter.connect(windGainNode);
    windGainNode.connect(master);
    source.start();

    return context;
  };

  const tone = (
    frequency: number,
    duration: number,
    peak: number,
    type: OscillatorType,
    attack: number,
  ): void => {
    if (!context || !master) {
      return;
    }
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.05);
  };

  const chord = (
    frequencies: number[],
    fadeIn: number,
    hold: number,
    decay: number,
    peak: number,
  ): void => {
    if (!context || !master) {
      return;
    }
    const now = context.currentTime;
    const total = fadeIn + hold + decay;
    for (const frequency of frequencies) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(peak, now + fadeIn);
      gain.gain.setValueAtTime(peak, now + fadeIn + hold);
      gain.gain.linearRampToValueAtTime(0, now + total);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(now);
      oscillator.stop(now + total + 0.1);
    }
  };

  const toggleMute = (): void => {
    muted = !muted;
    if (context && master) {
      master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'KeyM') {
      toggleMute();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  return {
    unlock(): void {
      const created = ensureContext();
      if (created && created.state === 'suspended') {
        void created.resume();
      }
    },
    setSpeed(speed: number): void {
      if (!context || !windFilter || !windGainNode) {
        return;
      }
      const now = context.currentTime;
      windFilter.frequency.setTargetAtTime(windCutoff(speed), now, 0.15);
      windGainNode.gain.setTargetAtTime(windGain(speed), now, 0.15);
    },
    playIgnite(): void {
      if (!context) {
        return;
      }
      tone(880, 1.2, 0.15, 'triangle', 0.02);
      tone(1320, 1.2, 0.15, 'triangle', 0.02);
    },
    playCompletion(): void {
      if (!context) {
        return;
      }
      chord([523.25, 659.25, 783.99], 2, 2, 3, 0.08);
    },
    toggleMute,
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
      }
      if (context) {
        void context.close();
        context = null;
      }
      master = null;
      windGainNode = null;
      windFilter = null;
    },
  };
}
