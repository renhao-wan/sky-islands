import { audioConfig } from '../config';

export function windCutoff(speed: number): number {
  return (
    audioConfig.windBaseHz +
    Math.min(Math.max(speed, 0) / audioConfig.maxSpeed, 1) * audioConfig.windRangeHz
  );
}

export function windGain(speed: number): number {
  return Math.min(Math.max(speed, 0) / audioConfig.maxSpeed, 1) * audioConfig.windMaxGain;
}

export function rainGain(rain: number): number {
  return Math.min(Math.max(rain, 0), 1) * audioConfig.rainMaxGain;
}

export interface GameAudio {
  unlock(): void;
  setSpeed(speed: number): void;
  setWeather(rain: number): void;
  playThunder(delaySeconds: number): void;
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
  let rainGainNode: GainNode | null = null;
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

    // AudioContext 创建或建图失败时静默降级（spec 5.6），不能阻断游戏。
    try {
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
      windFilter.frequency.value = audioConfig.windBaseHz;

      windGainNode = context.createGain();
      windGainNode.gain.value = 0;

      source.connect(windFilter);
      windFilter.connect(windGainNode);
      windGainNode.connect(master);
      source.start();

      const rainSource = context.createBufferSource();
      rainSource.buffer = buffer;
      rainSource.loop = true;
      const rainFilter = context.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 900;
      rainGainNode = context.createGain();
      rainGainNode.gain.value = 0;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGainNode);
      rainGainNode.connect(master);
      rainSource.start();

      return context;
    } catch {
      const failed = context;
      context = null;
      master = null;
      windFilter = null;
      windGainNode = null;
      rainGainNode = null;
      if (failed) {
        try {
          void failed.close().catch(() => {});
        } catch {
          // 忽略关闭失败。
        }
      }
      return null;
    }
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
        void created.resume().catch(() => {});
      }
    },
    setSpeed(speed: number): void {
      if (!context || !windFilter || !windGainNode) {
        return;
      }
      const now = context.currentTime;
      windFilter.frequency.setTargetAtTime(windCutoff(speed), now, audioConfig.smoothing);
      windGainNode.gain.setTargetAtTime(windGain(speed), now, audioConfig.smoothing);
    },
    setWeather(rain: number): void {
      if (!context || !rainGainNode) {
        return;
      }
      rainGainNode.gain.setTargetAtTime(rainGain(rain), context.currentTime, audioConfig.smoothing);
    },
    playThunder(delaySeconds: number): void {
      if (!context || !master) {
        return;
      }
      const now = context.currentTime + Math.max(0, delaySeconds);
      const duration = 1.5;
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, rate * duration, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const decay = Math.exp(-i / (rate * 0.35));
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 280;
      const gain = context.createGain();
      gain.gain.value = 0.5;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(now);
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
      rainGainNode = null;
    },
  };
}
