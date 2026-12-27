/**
 * Calm Event Soundtrack & SFX engine for Vecna's Paradox.
 * Supports a custom calm MP4/MP3/M4A/WAV soundtrack (URL or local uploaded file blob)
 * with a gentle built-in warm ambient pad fallback so audio never irritates participants.
 */
const CALM_CHORDS = [
  [130.81, 164.81, 196.0, 246.94], // Cmaj7
  [110.0, 130.81, 164.81, 196.0],  // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [146.83, 174.61, 220.0, 261.63], // Dm7
];

class RiftAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private padFilter: BiquadFilterNode | null = null;
  private padGain: GainNode | null = null;
  private chordTimer: number | null = null;
  private chordIndex = 0;

  // Custom MP4/MP3 playback element
  private mediaEl: HTMLAudioElement | null = null;
  private mediaSourceUrl = '';
  private mediaVolume = 0.35;
  private enabled = false;
  private tickAlternator = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.masterGain) {
      const master = this.ctx.createGain();
      master.gain.value = 0.7;
      master.connect(this.ctx.destination);
      this.masterGain = master;
    }
    return this.ctx;
  }

  private ensureMediaEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.mediaEl) {
      const el = document.createElement('audio');
      el.loop = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.setAttribute('playsinline', '');
      this.mediaEl = el;
    }
    return this.mediaEl;
  }

  public setCustomSource(url: string | null): void {
    const clean = (url || '').trim();
    if (clean === this.mediaSourceUrl) return;
    this.mediaSourceUrl = clean;

    if (!clean) {
      if (this.mediaEl) {
        this.mediaEl.pause();
        this.mediaEl.removeAttribute('src');
        this.mediaEl.load();
      }
      if (this.enabled) {
        this.startCalmPad();
      }
      return;
    }

    const el = this.ensureMediaEl();
    if (!el) return;
    el.src = clean;
    el.volume = Math.max(0, Math.min(1, this.mediaVolume));
    this.stopCalmPad();

    if (this.enabled) {
      void el.play().catch(() => {
        // Fallback gently if browser blocks remote media or CORS fails
        this.startCalmPad();
      });
    }
  }

  public setVolume(volume: number): void {
    this.mediaVolume = Math.max(0, Math.min(1, volume));
    if (this.mediaEl) {
      this.mediaEl.volume = this.mediaVolume;
    }
    if (this.padGain && this.ctx && this.enabled && !this.mediaSourceUrl) {
      this.padGain.gain.setTargetAtTime(0.055 * this.mediaVolume + 0.015, this.ctx.currentTime, 0.2);
    }
  }

  private startCalmPad(): void {
    if (this.mediaSourceUrl) return; // Custom MP4/MP3 takes priority
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.padOscs.length === 0) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 0.5;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      const chord = CALM_CHORDS[this.chordIndex % CALM_CHORDS.length];
      const oscs = chord.map((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start();
        return osc;
      });

      filter.connect(gain);
      gain.connect(this.masterGain);

      this.padOscs = oscs;
      this.padFilter = filter;
      this.padGain = gain;
    }

    const targetGain = 0.055 * this.mediaVolume + 0.02;
    this.padGain?.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.8);

    if (this.chordTimer === null) {
      this.chordTimer = window.setInterval(() => {
        if (!this.enabled || !this.ctx || this.padOscs.length === 0) return;
        this.chordIndex = (this.chordIndex + 1) % CALM_CHORDS.length;
        const nextChord = CALM_CHORDS[this.chordIndex];
        this.padOscs.forEach((osc, i) => {
          osc.frequency.setTargetAtTime(nextChord[i], this.ctx!.currentTime, 1.4);
        });
      }, 6500);
    }
  }

  private stopCalmPad(): void {
    if (this.chordTimer !== null) {
      window.clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.padGain && this.ctx) {
      this.padGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      if (this.mediaSourceUrl) {
        const el = this.ensureMediaEl();
        if (el) {
          el.volume = Math.max(0, Math.min(1, this.mediaVolume));
          void el.play().catch(() => {
            this.startCalmPad();
          });
        }
      } else {
        this.startCalmPad();
      }
    } else {
      this.mediaEl?.pause();
      this.stopCalmPad();
    }
  }

  public updateTension(tensionLevel: number, isLive: boolean): void {
    if (!this.enabled) return;
    if (this.mediaSourceUrl) {
      // Keep custom calm soundtrack steady and pleasant
      if (this.mediaEl) {
        this.mediaEl.volume = Math.max(0, Math.min(1, this.mediaVolume));
      }
      return;
    }
    if (!this.ctx || !this.padFilter || !this.padGain) return;
    const clamped = Math.max(0, Math.min(1, tensionLevel));
    const cutoff = isLive ? 280 + clamped * 160 : 260;
    const gainTarget = (isLive ? 0.065 : 0.045) * this.mediaVolume + 0.015;
    this.padFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.8);
    this.padGain.gain.setTargetAtTime(gainTarget, this.ctx.currentTime, 0.8);
  }

  public playClockTick(tensionLevel: number): void {
    // Only emit a very gentle soft wood-tick near the end so participants stay calm & focused
    if (!this.enabled || tensionLevel < 0.85) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.tickAlternator = !this.tickAlternator;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.tickAlternator ? 520 : 440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.035);

    const vol = Math.max(0.015, 0.04 * this.mediaVolume);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.055);
  }

  public playEscapeChime(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.1;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.92);
    });
  }

  public playRiftSlam(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(34, ctx.currentTime + 0.65);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.72);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.75);
  }

  public dispose(): void {
    this.stopCalmPad();
    this.padOscs.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Ignore already stopped
      }
    });
    this.padOscs = [];
    this.padFilter = null;
    this.padGain = null;
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.removeAttribute('src');
      this.mediaEl = null;
    }
    this.masterGain = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const riftAudio = new RiftAudioEngine();
