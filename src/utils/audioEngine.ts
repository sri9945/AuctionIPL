export type MusicTheme = 'lounge' | 'pulse' | 'broadcast';

class AuctionAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  private isPlaying = false;
  private isMuted = false;
  private voiceEnabled = true;
  private volume = 0.25;
  private theme: MusicTheme = 'lounge';
  private lastSpokenAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.08);
    }
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore headless speech errors
      }
    }
  }

  public setVoiceEnabled(enabled: boolean) {
    this.voiceEnabled = enabled;
    if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore headless speech errors
      }
    }
  }

  public getVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  public setTheme(theme: MusicTheme) {
    this.theme = theme;
    this.step = 0;
    if (this.isPlaying) {
      this.stopMusic();
      this.startMusic();
    }
  }

  public startMusic() {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.isPlaying = true;
    const intervalMs = this.theme === 'pulse' ? 480 : this.theme === 'broadcast' ? 620 : 750;

    const tick = () => {
      if (!this.isPlaying || !this.ctx || !this.masterGain || this.isMuted) return;
      this.playAmbientStep(this.ctx, this.masterGain);
    };

    tick();
    this.musicTimer = window.setInterval(tick, intervalMs);
  }

  public stopMusic() {
    this.isPlaying = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private speak(text: string, priority = false) {
    if (this.isMuted || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();
    if (!priority && now - this.lastSpokenAt < 950) return;
    this.lastSpokenAt = now;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.08;
      utter.pitch = 0.96;
      utter.volume = Math.min(1, Math.max(0.35, this.volume * 2.2));
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  }

  public announceBid(lakhs: number, teamName?: string) {
    const label =
      lakhs >= 100
        ? `${(lakhs / 100).toFixed(lakhs % 100 === 0 ? 0 : 2)} crore`
        : `${lakhs} lakh`;
    const phrase = teamName ? `${label}, ${teamName}!` : label;
    this.speak(phrase, false);
  }

  public announceHammer(sold: boolean, teamName?: string, lakhs?: number) {
    if (sold && teamName) {
      const priceLabel =
        lakhs && lakhs >= 100
          ? `${(lakhs / 100).toFixed(lakhs % 100 === 0 ? 0 : 2)} crore`
          : `${lakhs || 0} lakh`;
      this.speak(`Sold to ${teamName} for ${priceLabel}!`, true);
    } else {
      this.speak('Unsold.', true);
    }
  }

  private playAmbientStep(ctx: AudioContext, dest: GainNode) {
    const now = ctx.currentTime;

    // Gentle pentatonic/major9 progressions for mild studio background music
    const progressions: Record<MusicTheme, number[][]> = {
      lounge: [
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 349.23], // Fmaj7
        [196.0, 246.94, 293.66, 392.0], // G6
      ],
      pulse: [
        [293.66, 349.23, 440.0, 523.25], // Dm7
        [246.94, 293.66, 392.0, 440.0], // Gsus4
        [261.63, 329.63, 392.0, 523.25], // C
        [220.0, 261.63, 329.63, 440.0], // Am
      ],
      broadcast: [
        [233.08, 293.66, 349.23, 440.0], // Bbmaj7
        [196.0, 233.08, 293.66, 392.0], // Gm7
        [174.61, 220.0, 261.63, 349.23], // Fmaj7
        [261.63, 329.63, 392.0, 466.16], // C7sus
      ],
    };

    const chords = progressions[this.theme];
    const chordIdx = Math.floor(this.step / 4) % chords.length;
    const chord = chords[chordIdx];

    // Warm pad on beat 0 of every 4-step bar
    if (this.step % 4 === 0) {
      chord.slice(0, 3).forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * 0.5, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.06, now + 0.45);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 2.4);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + 2.5);
      });
    }

    // Soft marimba/kalimba arpeggio plucks
    const note = chord[this.step % chord.length];
    const pluck = ctx.createOscillator();
    const pluckGain = ctx.createGain();
    pluck.type = this.theme === 'pulse' ? 'triangle' : 'sine';
    pluck.frequency.setValueAtTime(note, now);
    pluckGain.gain.setValueAtTime(0.001, now);
    pluckGain.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
    pluckGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
    pluck.connect(pluckGain);
    pluckGain.connect(dest);
    pluck.start(now);
    pluck.stop(now + 0.6);

    this.step++;
  }

  public playBidChime() {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playGavelSold() {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      g.gain.setValueAtTime(0.14, now + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.35);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.38);
    });
  }

  public playUnsoldTone() {
    if (this.isMuted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.22);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.27);
  }
}

export const audioEngine = new AuctionAudioEngine();
