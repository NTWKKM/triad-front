/**
 * Web Audio mixing graph & Fire Emblem-inspired adaptive tactical BGM/SFX engine.
 *
 * Bus hierarchy (audio-design):
 *   MasterGain -> MasterLimiter (DynamicsCompressorNode, -1.5 dBFS ceiling) -> destination
 *     ├── MusicDuckGain <- MusicGain (Base + Combat + Crisis vertical layers)
 *     ├── SfxGain (pitch/gain-varied, polyphony-capped combat & event cues)
 *     └── UiGain (clean interface clicks, build/upgrade chimes)
 */

export type SfxCue =
  | 'hit_melee'
  | 'hit_ranged'
  | 'hit_siege'
  | 'hit_crit'
  | 'splash'
  | 'heal'
  | 'death'
  | 'tower_destroyed'
  | 'tech_upgraded'
  | 'center_captured'
  | 'event_warning'
  | 'meteor_strike'
  | 'unit_awakened'
  | 'boss_spawned'
  | 'boss_recruited'
  | 'ultimate_cast'
  | 'wave_start'
  | 'wave_clear'
  | 'ui_click'
  | 'build'
  | 'sell'
  | 'upgrade'
  | 'power_card_offer'
  | 'power_card_pick'
  | 'victory'
  | 'defeat';

export interface AudioSettings {
  muted: boolean;
  master: number; // 0..1 slider
  music: number;  // 0..1 slider
  sfx: number;    // 0..1 slider
}

const STORAGE_KEY = 'triad_front_audio_v1';
const DEFAULT_SETTINGS: AudioSettings = {
  muted: false,
  master: 0.78,
  music: 0.55,
  sfx: 0.8,
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

/** Squared slider-to-gain curve: spreads audible range evenly, true silence at 0. */
function sliderToGain(slider01: number): number {
  const s = clamp01(slider01);
  return s <= 0 ? 0 : s * s;
}

/** Random pitch multiplier within +/- semitones. */
function pitchJitter(semitones = 1.0): number {
  const offset = (Math.random() * 2 - 1) * semitones;
  return Math.pow(2, offset / 12);
}

/** Random gain multiplier within +/- dB. */
function gainJitter(db = 2.0): number {
  const offset = (Math.random() * 2 - 1) * db;
  return Math.pow(10, offset / 20);
}

const CUE_COOLDOWNS_MS: Partial<Record<SfxCue, number>> = {
  hit_melee: 55,
  hit_ranged: 60,
  hit_siege: 85,
  hit_crit: 90,
  splash: 95,
  heal: 180,
  death: 70,
  meteor_strike: 110,
  ui_click: 35,
};

// D minor tactical march progression (MIDI note numbers)
const BASS_PATTERN = [50, 50, 57, 50, 53, 53, 55, 57, 58, 58, 57, 55, 52, 55, 57, 45];
const ARP_PATTERN = [62, 65, 69, 74, 65, 69, 72, 77, 67, 70, 74, 79, 64, 69, 73, 76];
const LEAD_PATTERN = [74, 0, 77, 76, 74, 0, 72, 69, 70, 0, 74, 72, 69, 73, 76, 0];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private baseLayerGain: GainNode | null = null;
  private combatLayerGain: GainNode | null = null;
  private crisisLayerGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private settings: AudioSettings;
  private lastPlayedMs = new Map<SfxCue, number>();
  private activeVoices = 0;
  private readonly maxVoices = 18;

  // BGM sequencer state
  private bgmRunning = false;
  private bgmTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private readonly bpm = 122;
  private combatLevel = 0;
  private crisisLevel = 0;

  constructor() {
    this.settings = this.loadSettings();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.visibilityState === 'visible' && this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      });
    }
  }

  private loadSettings(): AudioSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        muted: Boolean(parsed.muted),
        master: clamp01(parsed.master ?? DEFAULT_SETTINGS.master),
        music: clamp01(parsed.music ?? DEFAULT_SETTINGS.music),
        sfx: clamp01(parsed.sfx ?? DEFAULT_SETTINGS.sfx),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;

    const master = ctx.createGain();
    const musicDuck = ctx.createGain();
    musicDuck.gain.value = 1;
    const music = ctx.createGain();
    const sfx = ctx.createGain();
    const ui = ctx.createGain();

    const baseLayer = ctx.createGain();
    baseLayer.gain.value = 0.72;
    const combatLayer = ctx.createGain();
    combatLayer.gain.value = 0;
    const crisisLayer = ctx.createGain();
    crisisLayer.gain.value = 0;

    baseLayer.connect(music);
    combatLayer.connect(music);
    crisisLayer.connect(music);
    music.connect(musicDuck);
    musicDuck.connect(master);
    sfx.connect(master);
    ui.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);

    // Read-only analyser tap post-limiter (no second connection to speakers)
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    limiter.connect(analyser);

    // Precompute 1s white-noise buffer for percussive/explosion SFX
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, sampleRate, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.ctx = ctx;
    this.masterLimiter = limiter;
    this.masterGain = master;
    this.musicDuckGain = musicDuck;
    this.musicGain = music;
    this.sfxGain = sfx;
    this.uiGain = ui;
    this.baseLayerGain = baseLayer;
    this.combatLayerGain = combatLayer;
    this.crisisLayerGain = crisisLayer;
    this.analyser = analyser;
    this.noiseBuffer = buffer;

    this.applyGains();
    return ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!this.bgmRunning) {
      this.startBgm();
    }
  }

  public setMuted(muted: boolean): void {
    this.settings.muted = muted;
    this.saveSettings();
    this.applyGains();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  public setMasterVolume(slider01: number): void {
    this.settings.master = clamp01(slider01);
    this.saveSettings();
    this.applyGains();
  }

  public setMusicVolume(slider01: number): void {
    this.settings.music = clamp01(slider01);
    this.saveSettings();
    this.applyGains();
  }

  public setSfxVolume(slider01: number): void {
    this.settings.sfx = clamp01(slider01);
    this.saveSettings();
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.uiGain) return;
    const now = this.ctx.currentTime;
    const masterVal = this.settings.muted ? 0 : sliderToGain(this.settings.master);
    const musicVal = sliderToGain(this.settings.music) * 0.42;
    const sfxVal = sliderToGain(this.settings.sfx) * 0.72;
    const uiVal = sliderToGain(this.settings.sfx) * 0.55;

    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.02);
    this.musicGain.gain.setTargetAtTime(musicVal, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(sfxVal, now, 0.02);
    this.uiGain.gain.setTargetAtTime(uiVal, now, 0.02);
  }

  /** Duck the music bus temporarily without modifying the user's Music slider. */
  public duckMusic(durationSec = 0.55, targetGain = 0.3): void {
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(targetGain, now, 0.015);
    this.musicDuckGain.gain.setTargetAtTime(1.0, now + durationSec, 0.22);
  }

  /** Smoothly drive adaptive vertical BGM layers based on battle state. */
  public updateBattleIntensity(unitCount: number, bossActive: boolean, eventActive: boolean, paused: boolean): void {
    this.combatLevel = paused ? 0.1 : clamp01((unitCount - 3) / 18);
    this.crisisLevel = paused ? 0 : bossActive || eventActive ? 1.0 : unitCount >= 26 ? 0.65 : 0;

    if (!this.ctx || !this.combatLayerGain || !this.crisisLayerGain) return;
    const now = this.ctx.currentTime;
    this.combatLayerGain.gain.setTargetAtTime(this.combatLevel * 0.75, now, 0.45);
    this.crisisLayerGain.gain.setTargetAtTime(this.crisisLevel * 0.68, now, 0.55);
  }

  public startBgm(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.bgmRunning) return;
    this.bgmRunning = true;
    this.nextStepTime = ctx.currentTime + 0.06;
    this.bgmTimer = window.setInterval(() => this.scheduleBgmSteps(), 30);
  }

  public stopBgm(): void {
    this.bgmRunning = false;
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleBgmSteps(): void {
    if (!this.ctx || !this.bgmRunning || this.ctx.state !== 'running') return;
    const secondsPer16th = 60 / this.bpm / 4;
    const lookahead = 0.14;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.stepIndex, this.nextStepTime, secondsPer16th);
      this.nextStepTime += secondsPer16th;
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number): void {
    if (!this.ctx || !this.baseLayerGain || !this.combatLayerGain || !this.crisisLayerGain) return;
    const barStep = step % 16;

    // Layer 1 (Base): Tactical harpsichord/strings pulse every eighth note
    if (step % 2 === 0) {
      const idx = Math.floor(barStep / 2) % BASS_PATTERN.length;
      const note = BASS_PATTERN[idx];
      if (note !== undefined) {
        this.scheduleTone(this.baseLayerGain, 'triangle', midiToHz(note), time, stepDur * 1.8, 0.16, 950);
      }
    }
    if (step % 8 === 0) {
      const chordRoot = step < 16 ? 62 : 58; // Dm -> Bb
      this.scheduleTone(this.baseLayerGain, 'sine', midiToHz(chordRoot), time, stepDur * 7.5, 0.09);
      this.scheduleTone(this.baseLayerGain, 'sine', midiToHz(chordRoot + 7), time, stepDur * 7.5, 0.07);
    }

    // Layer 2 (Combat): Driving horn bassline + marching snare/hat
    if (this.combatLevel > 0.02) {
      const bassNote = BASS_PATTERN[barStep];
      if (step % 2 === 0 && bassNote !== undefined) {
        this.scheduleTone(this.combatLayerGain, 'sawtooth', midiToHz(bassNote - 12), time, stepDur * 1.4, 0.14, 520);
      }
      if (barStep % 4 === 2) {
        this.scheduleNoise(this.combatLayerGain, time, 0.055, 0.09, 1800, 'bandpass'); // Snare tick
      } else if (barStep % 2 === 1) {
        this.scheduleNoise(this.combatLayerGain, time, 0.025, 0.04, 5200, 'highpass'); // Hat
      }
    }

    // Layer 3 (Crisis): Urgent Fire Emblem heroic lead & arpeggio
    if (this.crisisLevel > 0.02) {
      const arpNote = ARP_PATTERN[barStep];
      if (arpNote !== undefined) {
        this.scheduleTone(this.crisisLayerGain, 'square', midiToHz(arpNote), time, stepDur * 0.85, 0.065, 2200);
      }
      if (step % 2 === 0) {
        const leadNote = LEAD_PATTERN[Math.floor(barStep / 2) + (step >= 16 ? 8 : 0)];
        if (leadNote !== undefined && leadNote > 0) {
          this.scheduleTone(this.crisisLayerGain, 'sawtooth', midiToHz(leadNote), time, stepDur * 1.9, 0.09, 2600);
        }
      }
    }
  }

  private scheduleTone(
    dest: AudioNode,
    type: OscillatorType,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    filterHz?: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (filterHz) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private scheduleNoise(
    dest: AudioNode,
    startTime: number,
    duration: number,
    peakGain: number,
    freqHz: number,
    filterType: BiquadFilterType
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqHz, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  public playSfx(cue: SfxCue): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.uiGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const nowMs = performance.now();
    const cooldown = CUE_COOLDOWNS_MS[cue] ?? 0;
    const prevMs = this.lastPlayedMs.get(cue) ?? 0;
    if (cooldown > 0 && nowMs - prevMs < cooldown) return;
    if (this.activeVoices >= this.maxVoices) return;

    this.lastPlayedMs.set(cue, nowMs);
    const now = ctx.currentTime;
    const isUi =
      cue === 'ui_click' ||
      cue === 'build' ||
      cue === 'sell' ||
      cue === 'upgrade' ||
      cue === 'power_card_offer' ||
      cue === 'power_card_pick';
    const bus = isUi ? this.uiGain : this.sfxGain;
    const p = isUi ? 1 : pitchJitter(1.0);
    const g = isUi ? 1 : gainJitter(2.0);

    this.activeVoices++;
    let releaseMs = 220;

    switch (cue) {
      case 'hit_melee':
        this.scheduleNoise(bus, now, 0.055, 0.24 * g, 2400 * p, 'bandpass');
        this.scheduleTone(bus, 'triangle', 175 * p, now, 0.07, 0.22 * g);
        releaseMs = 100;
        break;
      case 'hit_ranged':
        this.scheduleTone(bus, 'triangle', 620 * p, now, 0.075, 0.16 * g, 1800);
        this.scheduleNoise(bus, now, 0.04, 0.12 * g, 3800 * p, 'highpass');
        releaseMs = 100;
        break;
      case 'hit_siege':
        this.scheduleTone(bus, 'sine', 95 * p, now, 0.22, 0.36 * g);
        this.scheduleNoise(bus, now, 0.16, 0.3 * g, 520 * p, 'lowpass');
        releaseMs = 240;
        break;
      case 'hit_crit':
        // Fire Emblem crystalline critical ping + heavy strike
        this.scheduleTone(bus, 'sine', 1174.66 * p, now, 0.18, 0.26 * g);
        this.scheduleTone(bus, 'triangle', 1760 * p, now + 0.03, 0.22, 0.22 * g);
        this.scheduleNoise(bus, now, 0.09, 0.24 * g, 2600, 'bandpass');
        releaseMs = 260;
        break;
      case 'splash':
        this.scheduleTone(bus, 'sine', 78 * p, now, 0.26, 0.34 * g);
        this.scheduleNoise(bus, now, 0.2, 0.26 * g, 680, 'lowpass');
        releaseMs = 280;
        break;
      case 'heal':
        this.scheduleTone(bus, 'sine', 587.33 * p, now, 0.18, 0.14 * g);
        this.scheduleTone(bus, 'sine', 880 * p, now + 0.06, 0.22, 0.14 * g);
        releaseMs = 280;
        break;
      case 'death':
        this.scheduleTone(bus, 'sawtooth', 140 * p, now, 0.11, 0.12 * g, 420);
        releaseMs = 130;
        break;
      case 'tower_destroyed':
        this.scheduleNoise(bus, now, 0.35, 0.38 * g, 420, 'lowpass');
        this.scheduleTone(bus, 'sine', 68, now, 0.32, 0.38 * g);
        releaseMs = 380;
        break;
      case 'tech_upgraded':
        [587.33, 739.99, 880, 1174.66].forEach((hz, i) => {
          this.scheduleTone(bus, 'triangle', hz, now + i * 0.065, 0.22, 0.22);
        });
        releaseMs = 460;
        break;
      case 'center_captured':
        this.scheduleTone(bus, 'sawtooth', 293.66, now, 0.24, 0.18, 1400);
        this.scheduleTone(bus, 'sawtooth', 440, now + 0.08, 0.32, 0.2, 1600);
        releaseMs = 420;
        break;
      case 'event_warning':
        this.scheduleTone(bus, 'sawtooth', 220, now, 0.28, 0.18, 900);
        this.scheduleTone(bus, 'sawtooth', 207.65, now + 0.24, 0.34, 0.2, 900);
        releaseMs = 600;
        break;
      case 'meteor_strike':
        this.scheduleNoise(bus, now, 0.28, 0.34 * g, 720, 'lowpass');
        this.scheduleTone(bus, 'sine', 82 * p, now, 0.26, 0.32 * g);
        releaseMs = 300;
        break;
      case 'unit_awakened':
        [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
          this.scheduleTone(bus, 'sine', hz, now + i * 0.045, 0.3, 0.2);
        });
        releaseMs = 460;
        break;
      case 'boss_spawned':
        this.duckMusic(0.75, 0.28);
        this.scheduleTone(bus, 'sawtooth', 110, now, 0.55, 0.3, 420);
        this.scheduleTone(bus, 'sawtooth', 146.83, now + 0.12, 0.55, 0.26, 620);
        this.scheduleNoise(bus, now, 0.45, 0.28, 320, 'lowpass');
        releaseMs = 700;
        break;
      case 'boss_recruited':
        this.duckMusic(0.65, 0.32);
        [293.66, 440, 587.33, 739.99].forEach((hz, i) => {
          this.scheduleTone(bus, 'triangle', hz, now + i * 0.07, 0.32, 0.24);
        });
        releaseMs = 600;
        break;
      case 'ultimate_cast':
        this.duckMusic(0.7, 0.26);
        this.scheduleTone(bus, 'sawtooth', 220, now, 0.45, 0.24, 1800);
        this.scheduleTone(bus, 'triangle', 659.25, now + 0.08, 0.45, 0.24);
        this.scheduleNoise(bus, now, 0.35, 0.26, 1200, 'bandpass');
        releaseMs = 550;
        break;
      case 'wave_start':
        this.scheduleTone(bus, 'sawtooth', 196, now, 0.24, 0.16, 850);
        this.scheduleTone(bus, 'sawtooth', 293.66, now + 0.1, 0.26, 0.18, 1000);
        releaseMs = 380;
        break;
      case 'wave_clear':
        [440, 554.37, 659.25].forEach((hz, i) => {
          this.scheduleTone(bus, 'triangle', hz, now + i * 0.06, 0.22, 0.2);
        });
        releaseMs = 380;
        break;
      case 'ui_click':
        this.scheduleTone(bus, 'triangle', 740, now, 0.04, 0.14);
        releaseMs = 60;
        break;
      case 'build':
        this.scheduleTone(bus, 'triangle', 392, now, 0.08, 0.18);
        this.scheduleTone(bus, 'triangle', 523.25, now + 0.045, 0.1, 0.18);
        releaseMs = 160;
        break;
      case 'sell':
        this.scheduleTone(bus, 'sine', 880, now, 0.06, 0.14);
        this.scheduleTone(bus, 'sine', 659.25, now + 0.045, 0.09, 0.14);
        releaseMs = 150;
        break;
      case 'upgrade':
        this.scheduleTone(bus, 'triangle', 440, now, 0.09, 0.18);
        this.scheduleTone(bus, 'triangle', 659.25, now + 0.06, 0.12, 0.2);
        releaseMs = 200;
        break;
      case 'power_card_offer':
        this.scheduleTone(bus, 'sine', 523.25, now, 0.16, 0.18);
        this.scheduleTone(bus, 'sine', 783.99, now + 0.07, 0.2, 0.18);
        releaseMs = 280;
        break;
      case 'power_card_pick':
        [587.33, 880, 1174.66].forEach((hz, i) => {
          this.scheduleTone(bus, 'triangle', hz, now + i * 0.045, 0.18, 0.2);
        });
        releaseMs = 320;
        break;
      case 'victory':
        this.duckMusic(1.0, 0.2);
        [293.66, 369.99, 440, 587.33].forEach((hz, i) => {
          this.scheduleTone(bus, 'triangle', hz, now + i * 0.09, 0.45, 0.24);
        });
        releaseMs = 800;
        break;
      case 'defeat':
        this.duckMusic(1.0, 0.2);
        [293.66, 261.63, 233.08, 220].forEach((hz, i) => {
          this.scheduleTone(bus, 'sawtooth', hz, now + i * 0.12, 0.4, 0.18, 900);
        });
        releaseMs = 850;
        break;
    }

    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, releaseMs);
  }

  /** Dev/test helper (audio-design §8): returns RMS amplitude from post-limiter analyser. */
  public measureOutputRms(): number {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const sample = buf[i] ?? 0;
      sum += sample * sample;
    }
    return Math.sqrt(sum / buf.length);
  }
}

export const audioManager = new AudioManager();
