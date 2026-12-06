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

const SAMPLE_URLS = {
  booster: "/sounds/booster.wav",
  brake: "/sounds/brake.wav",
  cardFlip: "/sounds/card_flip.wav",
  door: "/sounds/door.wav",
  engine: "/sounds/engine.wav",
} as const;

type SampleKey = keyof typeof SAMPLE_URLS;

class WebAudioHighwayEngine implements HighwayAudioEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SampleKey, AudioBuffer>();
  private loading = false;
  private muted = false;
  private engineSource: AudioBufferSourceNode | null = null;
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
    if (!this.loading) {
      this.loading = true;
      void this.preloadSamples();
    }
  }

  private async preloadSamples(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SAMPLE_URLS) as [SampleKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok || !this.ctx) return;
          const arrayBuffer = await res.arrayBuffer();
          const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
          this.buffers.set(key, audioBuffer);
        } catch {
          // Non-fatal in headless or autoplay-blocked browsers
        }
      }),
    );
  }

  private playOneShot(key: SampleKey, volume = 0.35, rate = 1.0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== "running") return;
    const buffer = this.buffers.get(key);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(this.ctx.destination);
    source.start(0);
  }

  playCardFlip(): void {
    this.playOneShot("cardFlip", 0.38, 0.96 + Math.random() * 0.08);
  }

  playBoosterOpen(): void {
    this.playOneShot("booster", 0.42, 1.0);
  }

  playDoorLatch(): void {
    this.playOneShot("door", 0.4, 1.0);
  }

  playBrakeScreech(): void {
    const now = performance.now();
    if (now - this.lastBrakeMs < 900) return;
    this.lastBrakeMs = now;
    this.playOneShot("brake", 0.24, 0.95);
  }

  updateEngineSpeed(speedKmh: number, driving: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== "running") {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    const engineBuffer = this.buffers.get("engine");
    if (!engineBuffer) return;

    if (!this.engineSource || !this.engineGain) {
      const source = this.ctx.createBufferSource();
      source.buffer = engineBuffer;
      source.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(this.ctx.destination);
      source.start(0);
      this.engineSource = source;
      this.engineGain = gain;
    }

    const clampedSpeed = Math.max(0, Math.min(speedKmh, 380));
    const targetGain = driving ? 0.04 + (clampedSpeed / 380) * 0.14 : 0;
    const targetRate = 0.65 + (clampedSpeed / 220) * 1.45;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
    this.engineSource.playbackRate.setTargetAtTime(targetRate, now, 0.08);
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
