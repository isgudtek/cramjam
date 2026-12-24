import { useEffect, useState } from 'react';

type Wave = OscillatorType;

/**
 * Zero-asset UI sound engine. Every effect is synthesized live with the
 * Web Audio API so the bundle ships no audio files.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private _muted = false;
  private listeners = new Set<(muted: boolean) => void>();

  constructor() {
    try {
      this._muted = localStorage.getItem('cramjam_muted') === '1';
    } catch {
      this._muted = false;
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  subscribe = (fn: (muted: boolean) => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  setMuted(muted: boolean): void {
    this._muted = muted;
    try {
      localStorage.setItem('cramjam_muted', muted ? '1' : '0');
    } catch {
      /* storage unavailable — ignore */
    }
    this.listeners.forEach((fn) => fn(muted));
  }

  toggle(): void {
    this.setMuted(!this._muted);
    if (!this._muted) this.pop();
  }

  private context(): AudioContext | null {
    if (this._muted) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, startOffset: number, duration: number, wave: Wave = 'sine', volume = 0.2, slideTo?: number): void {
    const ctx = this.context();
    if (!ctx) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  /** Soft pop for button clicks. */
  pop(): void {
    this.tone(620, 0, 0.09, 'triangle', 0.22, 420);
  }

  /** Tiny tick for countdown / input. */
  tick(): void {
    this.tone(880, 0, 0.05, 'square', 0.06);
  }

  /** Positive two-note chime. */
  correct(): void {
    this.tone(660, 0, 0.12, 'triangle', 0.2);
    this.tone(990, 0.1, 0.18, 'triangle', 0.2);
  }

  /** Bright ascending arpeggio: streak level 2 -> 2x, 3 -> 3x. */
  streak(level = 2): void {
    const notes = level >= 3 ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, i * 0.075, 0.16, 'triangle', 0.18));
  }

  /** Harsh descending buzz on a wrong answer. */
  wrong(): void {
    this.tone(170, 0, 0.18, 'sawtooth', 0.14, 110);
    this.tone(140, 0.16, 0.24, 'sawtooth', 0.14, 80);
  }

  /** Drum-roll style hit for boss damage. */
  hit(): void {
    this.tone(200, 0, 0.12, 'square', 0.14, 70);
  }

  /** Victory fanfare. */
  fanfare(): void {
    const now = [523.25, 659.25, 783.99, 1046.5];
    now.forEach((f, i) => this.tone(f, i * 0.11, 0.22, 'triangle', 0.2));
    this.tone(1046.5, 0.46, 0.5, 'triangle', 0.2);
    this.tone(1318.5, 0.46, 0.5, 'sine', 0.14);
    this.tone(1568, 0.46, 0.55, 'sine', 0.1);
  }

  /** Urgent beep as the timer runs out. */
  warn(): void {
    this.tone(440, 0, 0.08, 'square', 0.08);
  }
}

export const sound = new SoundEngine();

export function useSoundMuted(): boolean {
  const [muted, setMuted] = useState(sound.muted);
  useEffect(() => sound.subscribe(setMuted), []);
  return muted;
}
