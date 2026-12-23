export interface AudioSettings {
  master: number; // 0..1
  bgm: number; // 0..1
  sfx: number; // 0..1
  muted: boolean;
}

const AUDIO_STORAGE_KEY = 'salt_and_signal_audio_v1';

class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private tensionMode: 'calm' | 'combat' | 'boss' = 'calm';
  private settings: AudioSettings = {
    master: 0.7,
    bgm: 0.45,
    sfx: 0.8,
    muted: false,
  };

  constructor() {
    this.loadSettings();
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private loadSettings(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      this.settings = {
        master: typeof parsed.master === 'number' ? parsed.master : 0.7,
        bgm: typeof parsed.bgm === 'number' ? parsed.bgm : 0.45,
        sfx: typeof parsed.sfx === 'number' ? parsed.sfx : 0.8,
        muted: Boolean(parsed.muted),
      };
    } catch {
      // ignore
    }
  }

  updateSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // ignore
    }
    this.applyGains();
  }

  toggleMute(): boolean {
    this.updateSettings({ muted: !this.settings.muted });
    return this.settings.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;

      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
      this.applyGains();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master * this.settings.master;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.bgmGain.gain.setTargetAtTime(this.settings.bgm * this.settings.bgm * 0.45, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx * this.settings.sfx, now, 0.03);
  }

  setMusicMode(mode: 'calm' | 'combat' | 'boss'): void {
    this.tensionMode = mode;
  }

  startBgm(): void {
    if (typeof window === 'undefined') return;
    this.ensureContext();
    if (this.bgmTimer !== null) return;
    this.bgmTimer = window.setInterval(() => {
      this.tickBgm();
    }, 520);
  }

  stopBgm(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private tickBgm(): void {
    if (!this.ctx || !this.bgmGain || this.settings.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const step = this.bgmStep++ % 16;

    // Deep maritime D-minor / Dorian pulse
    const bassNotes = this.tensionMode === 'boss'
      ? [73.42, 73.42, 82.41, 87.31, 73.42, 73.42, 65.41, 69.3]
      : [73.42, 0, 73.42, 0, 87.31, 0, 82.41, 0];
    const note = bassNotes[step % bassNotes.length];

    if (note > 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = this.tensionMode === 'boss' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(note, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.tensionMode === 'calm' ? 220 : 340, now);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.bgmGain);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    // Subtle sonar ping harmonic every 8 beats
    if (step === 0 || (this.tensionMode !== 'calm' && step === 8)) {
      const ping = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(step === 0 ? 587.33 : 659.25, now);
      pg.gain.setValueAtTime(0.001, now);
      pg.gain.linearRampToValueAtTime(0.045, now + 0.02);
      pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.9);
      ping.connect(pg);
      pg.connect(this.bgmGain);
      ping.start(now);
      ping.stop(now + 0.95);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    jitter = 0.06
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const now = ctx.currentTime;
    const pitchMult = 1 + (Math.random() * 2 - 1) * jitter;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd * pitchMult), now + duration);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.settings.muted) return;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
  }

  playHover(): void {
    this.playTone(620, 680, 0.04, 'sine', 0.05, 0.03);
  }

  playSelect(): void {
    this.playTone(440, 660, 0.08, 'triangle', 0.14, 0.04);
  }

  playMove(): void {
    this.playTone(190, 140, 0.12, 'triangle', 0.16, 0.06);
    this.playNoiseBurst(0.07, 450, 0.08);
  }

  playRam(): void {
    this.playTone(160, 48, 0.18, 'sawtooth', 0.28, 0.05);
    this.playNoiseBurst(0.14, 700, 0.22);
  }

  playHarpoon(): void {
    this.playTone(920, 260, 0.16, 'sawtooth', 0.18, 0.05);
    this.playTone(320, 540, 0.14, 'triangle', 0.12, 0.04);
  }

  playMortar(): void {
    this.playTone(320, 110, 0.24, 'sine', 0.24, 0.05);
    this.playNoiseBurst(0.2, 340, 0.18);
  }

  playSwap(): void {
    this.playTone(380, 760, 0.12, 'sine', 0.16, 0.03);
    setTimeout(() => this.playTone(760, 420, 0.12, 'sine', 0.14, 0.03), 65);
  }

  playBump(): void {
    this.playTone(130, 55, 0.15, 'square', 0.25, 0.06);
    this.playNoiseBurst(0.11, 520, 0.2);
  }

  playSplash(): void {
    this.playNoiseBurst(0.32, 900, 0.26);
    this.playTone(280, 90, 0.22, 'sine', 0.16, 0.08);
  }

  playKill(): void {
    this.playTone(220, 52, 0.28, 'sawtooth', 0.26, 0.06);
    this.playNoiseBurst(0.24, 600, 0.24);
  }

  playStructureHit(): void {
    this.playTone(240, 115, 0.28, 'sawtooth', 0.28, 0.02);
    setTimeout(() => this.playTone(180, 90, 0.25, 'square', 0.2, 0.02), 80);
  }

  playRepair(): void {
    this.playTone(440, 660, 0.14, 'sine', 0.16, 0.02);
    setTimeout(() => this.playTone(660, 880, 0.16, 'sine', 0.16, 0.02), 90);
  }

  playUndo(): void {
    this.playTone(520, 310, 0.11, 'triangle', 0.14, 0.02);
  }

  playTurnChime(): void {
    this.playTone(523.25, 659.25, 0.18, 'sine', 0.15, 0.01);
  }

  playVictory(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.01, 0.26, 'triangle', 0.2, 0.01), idx * 100);
    });
  }

  playDefeat(): void {
    const notes = [293.66, 261.63, 220, 146.83];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 0.98, 0.34, 'sawtooth', 0.18, 0.01), idx * 140);
    });
  }
}

export const audioEngine = new ProceduralAudioEngine();
