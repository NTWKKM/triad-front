// Procedural cozy indie Web Audio foley synthesizer (no external files needed)

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, volume: number, delay = 0): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime + delay;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  private jitter(): number {
    return 0.94 + Math.random() * 0.12;
  }

  select(): void {
    this.playTone(520 * this.jitter(), 620, 0.08, 'triangle', 0.09);
  }

  hover(): void {
    this.playTone(440 * this.jitter(), 460, 0.035, 'sine', 0.035);
  }

  step(): void {
    this.playTone(230 * this.jitter(), 130, 0.09, 'triangle', 0.11);
    this.playNoise(0.06, 900, 0.05);
  }

  attack(): void {
    this.playNoise(0.11, 1800, 0.12);
    this.playTone(300 * this.jitter(), 95, 0.14, 'sawtooth', 0.08);
  }

  slam(): void {
    this.playTone(150 * this.jitter(), 48, 0.22, 'triangle', 0.22);
    this.playNoise(0.18, 650, 0.18);
  }

  fallKo(): void {
    this.playTone(480, 120, 0.36, 'sine', 0.15);
    this.playTone(720, 960, 0.18, 'triangle', 0.08, 0.18);
  }

  fire(): void {
    this.playNoise(0.28, 1200, 0.16);
    this.playTone(190 * this.jitter(), 80, 0.22, 'sawtooth', 0.09);
  }

  shock(): void {
    this.playTone(880 * this.jitter(), 1480, 0.09, 'square', 0.06);
    this.playTone(620 * this.jitter(), 1240, 0.12, 'triangle', 0.07, 0.04);
  }

  heal(): void {
    this.playTone(523, 659, 0.18, 'sine', 0.08);
    this.playTone(659, 784, 0.22, 'sine', 0.08, 0.08);
  }

  shield(): void {
    this.playTone(392, 523, 0.16, 'triangle', 0.11);
    this.playTone(587, 587, 0.18, 'sine', 0.07, 0.05);
  }

  endTurn(): void {
    this.playTone(330, 294, 0.14, 'triangle', 0.08);
    this.playTone(262, 247, 0.18, 'sine', 0.06, 0.07);
  }

  victory(): void {
    const notes = [392, 494, 587, 784];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.01, 0.38, 'triangle', 0.1, i * 0.09);
    });
  }

  defeat(): void {
    const notes = [330, 294, 247, 196];
    notes.forEach((n, i) => {
      this.playTone(n, n * 0.98, 0.36, 'sine', 0.1, i * 0.11);
    });
  }
}

export const sound = new SoundEngine();
