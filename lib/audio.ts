export interface HighwayAudioEngine {
  unlock: () => void;
  playCardFlip: () => void;
  playBoosterOpen: () => void;
  playDoorLatch: () => void;
  playBrakeScreech: () => void;
  updateEngineSpeed: (speedKmh: number, driving: boolean) => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
}

/**
 * Pure Web Audio synthesizer for The Long Blind:
 * - Warm dual-oscillator lowpass engine purr modulated smoothly by speed (zero harsh WAV loops)
 * - Crisp filtered noise + pitch envelope transients for card flips, booster packs, and door latches
 */
class WebAudioHighwayEngine implements HighwayAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private oscSub: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private lastBrakeMs = 0;

  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.35);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
  }

  private ensureRunning(): AudioContext | null {
    if (this.muted) return null;
    this.unlock();
    if (!this.ctx || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  playCardFlip(): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + 0.055);
      bp.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.07);
    }

    const ping = ctx.createOscillator();
    ping.type = "triangle";
    ping.frequency.setValueAtTime(520, now);
    ping.frequency.exponentialRampToValueAtTime(880, now + 0.05);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.06, now);
    pg.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
    ping.connect(pg).connect(ctx.destination);
    ping.start(now);
    ping.stop(now + 0.065);
  }

  playBoosterOpen(): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [330, 440, 554.37, 659.25];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.038;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(notes[i]!, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    }
  }

  playDoorLatch(): void {
    const ctx = this.ensureRunning();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.1);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playBrakeScreech(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBrakeMs < 900) return;
    this.lastBrakeMs = nowMs;
    const ctx = this.ensureRunning();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1250, now);
    bp.Q.value = 6.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.19);
  }

  updateEngineSpeed(speedKmh: number, driving: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== "running") {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.oscSub || !this.oscHarm || !this.engineFilter || !this.engineGain) {
      const sub = this.ctx.createOscillator();
      sub.type = "sawtooth";
      sub.frequency.value = 52;

      const harm = this.ctx.createOscillator();
      harm.type = "triangle";
      harm.frequency.value = 104;

      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 220;
      lp.Q.value = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      sub.connect(lp);
      harm.connect(lp);
      lp.connect(gain);
      gain.connect(this.ctx.destination);
      sub.start();
      harm.start();

      this.oscSub = sub;
      this.oscHarm = harm;
      this.engineFilter = lp;
      this.engineGain = gain;
    }

    const clamped = Math.max(0, Math.min(speedKmh, 380));
    const u = clamped / 380;
    const baseHz = 46 + u * 118;
    const cutoffHz = 180 + u * 640;
    const targetGain = driving ? 0.022 + u * 0.048 : 0;
    const now = this.ctx.currentTime;

    this.oscSub.frequency.setTargetAtTime(baseHz, now, 0.07);
    this.oscHarm.frequency.setTargetAtTime(baseHz * 1.5, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(cutoffHz, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }
}

let singletonAudio: HighwayAudioEngine | null = null;

export function getHighwayAudio(): HighwayAudioEngine {
  if (!singletonAudio) {
    singletonAudio = new WebAudioHighwayEngine();
  }
  return singletonAudio;
}
