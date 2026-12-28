import { ENGINE_CONSTANTS } from './constants';
import type { MonsterId, WeaponTier } from './types';

type BrowserWindowWithWebkitAudio = Window & {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const MASTER_UNMUTED_GAIN = 0.34;
const MIN_EXP_VALUE = 0.0001;

/**
 * Pure Web Audio API 8-bit retro forest procedural chiptune synthesizer.
 * SSR-safe, auto-unlocks on user gesture, and throttles rapid overlapping bursts.
 *
 * Bus chain:
 * sources -> lowpassFilter (16kHz / 800Hz) -> duckGain (1.0 / 0.631 [-4dB])
 *         -> masterGain (0.34 / 0) -> ctx.destination
 */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private duckGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 1.0;
  private speaking = false;
  private focusActive = false;
  private onLoudSound: (() => void) | null = null;
  private climbStepParity = 0;
  private readonly lastPlayedMs = new Map<string, number>();

  unlock(): void {
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
      this.applyMasterGain();
    } catch {
      // Ignore unavailable audio environments gracefully
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
    this.applyMasterGain();
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    try {
      if (this.masterGain && this.ctx) {
        const target = this.muted ? 0 : MASTER_UNMUTED_GAIN * this.volume;
        this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
      }
    } catch {
      // No-op
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setSpeakingDuck(speaking: boolean): void {
    this.speaking = speaking;
    if (!this.duckGain || !this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      const target = speaking ? ENGINE_CONSTANTS.SFX_SPEECH_DUCK_GAIN : 1.0;
      const current = Math.max(MIN_EXP_VALUE, this.duckGain.gain.value);
      this.duckGain.gain.cancelScheduledValues(now);
      this.duckGain.gain.setValueAtTime(current, now);
      this.duckGain.gain.exponentialRampToValueAtTime(
        Math.max(MIN_EXP_VALUE, target),
        now + ENGINE_CONSTANTS.AUDIO_DUCK_RAMP_SEC
      );
    } catch {
      // No-op
    }
  }

  setFocusLowpass(active: boolean): void {
    this.focusActive = active;
    if (!this.lowpassFilter || !this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      const target = active
        ? ENGINE_CONSTANTS.LOWPASS_FOCUS_HZ
        : ENGINE_CONSTANTS.LOWPASS_NORMAL_HZ;
      const current = Math.max(20, this.lowpassFilter.frequency.value);
      this.lowpassFilter.frequency.cancelScheduledValues(now);
      this.lowpassFilter.frequency.setValueAtTime(current, now);
      this.lowpassFilter.frequency.exponentialRampToValueAtTime(
        target,
        now + ENGINE_CONSTANTS.AUDIO_DUCK_RAMP_SEC
      );
    } catch {
      // No-op
    }
  }

  setOnLoudSound(cb: (() => void) | null): void {
    this.onLoudSound = cb;
  }

  playSwordSlash(tier: WeaponTier, crit = false): void {
    if (!this.canTrigger('sword', 32)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const tierBoost = tier === 5 ? 1.25 : tier === 3 ? 1.12 : 1.0;

      // Filtered noise whoosh
      this.playFilteredNoise(
        ctx,
        now,
        0.095,
        1400 * tierBoost,
        360,
        crit ? 0.24 : 0.17,
        'bandpass',
        1.6
      );

      // Metallic triangle sweep
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 560 * tierBoost,
        endFreq: 190,
        startTime: now,
        duration: 0.085,
        peakGain: 0.16,
      });

      if (tier >= 3) {
        this.playTone(ctx, {
          type: 'square',
          startFreq: 840 * tierBoost,
          endFreq: 420,
          startTime: now + 0.012,
          duration: 0.06,
          peakGain: 0.06,
        });
      }

      if (crit) {
        this.playTone(ctx, {
          type: 'square',
          startFreq: 1180,
          endFreq: 1760,
          startTime: now + 0.02,
          duration: 0.08,
          peakGain: 0.11,
        });
      }
    } catch {
      // Ignore transient Web Audio errors
    }
  }

  playMageOrb(tier: WeaponTier): void {
    if (!this.canTrigger('mage', 36)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const notes =
        tier === 5
          ? [659.25, 880, 1174.66, 1567.98]
          : tier === 3
            ? [587.33, 783.99, 1046.5]
            : [523.25, 659.25, 783.99];

      for (let i = 0; i < notes.length; i++) {
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'sine' : 'triangle',
          startFreq: notes[i],
          endFreq: notes[i] * 1.04,
          startTime: now + i * 0.026,
          duration: 0.09,
          peakGain: 0.12 - i * 0.012,
        });
      }
    } catch {
      // Ignore
    }
  }

  playBowShot(golden = false): void {
    if (!this.canTrigger('bow', 30)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      // Snappy pitch-drop bowstring twang
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: golden ? 740 : 520,
        endFreq: golden ? 220 : 155,
        startTime: now,
        duration: 0.08,
        peakGain: 0.2,
      });

      this.playFilteredNoise(
        ctx,
        now,
        0.045,
        2400,
        1100,
        0.09,
        'highpass',
        1.2
      );

      if (golden) {
        this.playTone(ctx, {
          type: 'sine',
          startFreq: 1046.5,
          endFreq: 1567.98,
          startTime: now + 0.015,
          duration: 0.14,
          peakGain: 0.14,
        });
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: 1318.5,
          endFreq: 2093,
          startTime: now + 0.04,
          duration: 0.12,
          peakGain: 0.09,
        });
      }
    } catch {
      // Ignore
    }
  }

  playHit(crit = false): void {
    if (!this.canTrigger(crit ? 'hit_crit' : 'hit', 24)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      // Punchy square thud
      this.playTone(ctx, {
        type: 'square',
        startFreq: crit ? 220 : 175,
        endFreq: 58,
        startTime: now,
        duration: 0.065,
        peakGain: crit ? 0.19 : 0.14,
      });

      if (crit) {
        this.notifyLoudSound();
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: 1318.5,
          endFreq: 1975.5,
          startTime: now + 0.01,
          duration: 0.09,
          peakGain: 0.13,
        });
      }
    } catch {
      // Ignore
    }
  }

  playMonsterKill(): void {
    if (!this.canTrigger('kill', 36)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      // Satisfying descending pop
      this.playTone(ctx, {
        type: 'square',
        startFreq: 420,
        endFreq: 110,
        startTime: now,
        duration: 0.085,
        peakGain: 0.14,
      });
      // Bright reward chime
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 783.99,
        endFreq: 1046.5,
        startTime: now + 0.04,
        duration: 0.11,
        peakGain: 0.13,
      });
    } catch {
      // Ignore
    }
  }

  playMonsterAttack(kind: MonsterId): void {
    if (!this.canTrigger(`mon_atk_${kind}`, 70)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      if (kind === 'parrot' || kind === 'cloud_crow') {
        // Sharp twin chirp / wind shriek
        this.playTone(ctx, {
          type: 'square',
          startFreq: kind === 'cloud_crow' ? 760 : 980,
          endFreq: kind === 'cloud_crow' ? 1240 : 1420,
          startTime: now,
          duration: 0.045,
          peakGain: 0.1,
        });
        this.playTone(ctx, {
          type: 'square',
          startFreq: kind === 'cloud_crow' ? 1120 : 1260,
          endFreq: kind === 'cloud_crow' ? 680 : 860,
          startTime: now + 0.045,
          duration: 0.055,
          peakGain: 0.09,
        });
      } else if (kind === 'squirrel' || kind === 'root_golem') {
        // Heavy slam thud + ground rumble
        const isGolem = kind === 'root_golem';
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: isGolem ? 130 : 160,
          endFreq: isGolem ? 34 : 42,
          startTime: now,
          duration: isGolem ? 0.22 : 0.16,
          peakGain: isGolem ? 0.28 : 0.24,
        });
        this.playFilteredNoise(
          ctx,
          now,
          isGolem ? 0.18 : 0.12,
          420,
          100,
          isGolem ? 0.22 : 0.18,
          'lowpass',
          1.0
        );
      } else if (kind === 'mushroom_goblin' || kind === 'pollen_wisp') {
        // Soft bubbly spore pop / glowing pollen launch
        this.playTone(ctx, {
          type: 'sine',
          startFreq: kind === 'pollen_wisp' ? 620 : 340,
          endFreq: kind === 'pollen_wisp' ? 980 : 190,
          startTime: now,
          duration: 0.11,
          peakGain: 0.14,
        });
        this.playFilteredNoise(ctx, now, 0.08, 1200, 480, 0.1, 'bandpass', 2.4);
      } else if (
        kind === 'mole_nitpicker' ||
        kind === 'thorn_beetle' ||
        kind === 'chameleon_sophist'
      ) {
        // Snappy lunge / snap clack
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: kind === 'chameleon_sophist' ? 520 : 280,
          endFreq: 120,
          startTime: now,
          duration: 0.085,
          peakGain: 0.16,
        });
        this.playFilteredNoise(ctx, now, 0.07, 1600, 500, 0.12, 'bandpass', 2.0);
      } else if (kind === 'vine_bat' || kind === 'hornet_heckler') {
        // Buzzing dash sting
        const isHornet = kind === 'hornet_heckler';
        this.playTone(ctx, {
          type: 'sawtooth',
          startFreq: isHornet ? 440 : 660,
          endFreq: isHornet ? 240 : 360,
          startTime: now,
          duration: isHornet ? 0.13 : 0.08,
          peakGain: isHornet ? 0.14 : 0.09,
        });
      } else if (kind === 'scarecrow') {
        // Low ominous scythe whoosh
        this.playFilteredNoise(ctx, now, 0.15, 780, 220, 0.17, 'bandpass', 2.0);
        this.playTone(ctx, {
          type: 'sawtooth',
          startFreq: 210,
          endFreq: 88,
          startTime: now,
          duration: 0.14,
          peakGain: 0.12,
        });
      } else {
        // Owl King deep hoot-boom
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: 280,
          endFreq: 95,
          startTime: now,
          duration: 0.2,
          peakGain: 0.22,
        });
        this.playTone(ctx, {
          type: 'sine',
          startFreq: 440,
          endFreq: 220,
          startTime: now + 0.03,
          duration: 0.16,
          peakGain: 0.14,
        });
      }
    } catch {
      // Ignore
    }
  }

  playHeroHurt(shielded: boolean): void {
    if (!this.canTrigger('hero_hurt', 80)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      // Dull hurt buzz
      this.playTone(ctx, {
        type: 'sawtooth',
        startFreq: shielded ? 190 : 165,
        endFreq: 68,
        startTime: now,
        duration: shielded ? 0.09 : 0.14,
        peakGain: shielded ? 0.13 : 0.2,
      });

      if (shielded) {
        // Crystalline Speech Shield guard ding!
        this.playTone(ctx, {
          type: 'sine',
          startFreq: 1174.66,
          endFreq: 1396.91,
          startTime: now + 0.01,
          duration: 0.14,
          peakGain: 0.15,
        });
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: 1760,
          endFreq: 2093,
          startTime: now + 0.03,
          duration: 0.11,
          peakGain: 0.09,
        });
      }
    } catch {
      // Ignore
    }
  }

  playHeroHeal(): void {
    if (!this.canTrigger('heal', 90)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      const chord = [523.25, 659.25, 783.99];
      for (let i = 0; i < chord.length; i++) {
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: chord[i],
          endFreq: chord[i] * 1.02,
          startTime: now + i * 0.055,
          duration: 0.14,
          peakGain: 0.14,
        });
      }
    } catch {
      // Ignore
    }
  }

  playCoin(): void {
    if (!this.canTrigger('coin', 35)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.masterGain) return;

    try {
      const now = ctx.currentTime;
      this.playTone(ctx, {
        type: 'square',
        startFreq: 987.77, // B5
        endFreq: 987.77,
        startTime: now,
        duration: 0.055,
        peakGain: 0.1,
      });
      this.playTone(ctx, {
        type: 'square',
        startFreq: 1318.51, // E6
        endFreq: 1318.51,
        startTime: now + 0.055,
        duration: 0.12,
        peakGain: 0.11,
      });
    } catch {
      // Ignore
    }
  }

  playWowUltimate(): void {
    if (!this.canTrigger('wow', 180)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // 1. Epic impact boom
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 190,
        endFreq: 38,
        startTime: now,
        duration: 0.34,
        peakGain: 0.3,
      });
      this.playFilteredNoise(ctx, now, 0.24, 900, 140, 0.22, 'lowpass', 1.2);

      // 2. Dramatic major-9th chord swell
      const swellNotes = [261.63, 329.63, 392.0, 523.25];
      for (const freq of swellNotes) {
        this.playTone(ctx, {
          type: 'sawtooth',
          startFreq: freq,
          endFreq: freq * 1.01,
          startTime: now + 0.02,
          duration: 0.42,
          peakGain: 0.065,
          attack: 0.05,
        });
      }

      // 3. Glittering ascending chiptune fanfare arpeggio
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (let i = 0; i < fanfare.length; i++) {
        this.playTone(ctx, {
          type: i >= 4 ? 'sine' : 'square',
          startFreq: fanfare[i],
          endFreq: fanfare[i] * 1.03,
          startTime: now + 0.07 + i * 0.048,
          duration: i === fanfare.length - 1 ? 0.28 : 0.11,
          peakGain: 0.11,
        });
      }
    } catch {
      // Ignore
    }
  }

  playChargeTick(progress: number): void {
    if (!this.canTrigger('charge_tick', 90)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      const clamped = Math.max(0, Math.min(1, progress));
      const baseFreq = 440 + clamped * 660;

      this.playTone(ctx, {
        type: 'sine',
        startFreq: baseFreq,
        endFreq: baseFreq * 1.08,
        startTime: now,
        duration: 0.075,
        peakGain: 0.055 + clamped * 0.035,
        attack: 0.008,
      });

      this.playTone(ctx, {
        type: 'triangle',
        startFreq: baseFreq * 2,
        endFreq: baseFreq * 2.12,
        startTime: now + 0.012,
        duration: 0.06,
        peakGain: 0.025 + clamped * 0.02,
        attack: 0.006,
      });
    } catch {
      // Ignore
    }
  }

  playChargeBurst(): void {
    if (!this.canTrigger('charge_burst', 140)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // 1. Punchy golden bass thump
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 210,
        endFreq: 44,
        startTime: now,
        duration: 0.26,
        peakGain: 0.28,
      });
      this.playFilteredNoise(ctx, now, 0.16, 1200, 240, 0.16, 'bandpass', 1.4);

      // 2. Resonant golden chord burst
      const chord = [587.33, 739.99, 880, 1174.66, 1479.98];
      for (let i = 0; i < chord.length; i++) {
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          startFreq: chord[i],
          endFreq: chord[i] * 1.025,
          startTime: now + i * 0.022,
          duration: i === chord.length - 1 ? 0.3 : 0.19,
          peakGain: 0.13 - i * 0.012,
          attack: 0.006,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Crisp glass/wood shatter + triumphant ascending chime */
  playShieldBreak(): void {
    if (!this.canTrigger('shield_break', 90)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Crisp glass/parchment shatter noise + woody crack
      this.playFilteredNoise(ctx, now, 0.14, 3400, 950, 0.2, 'bandpass', 2.2);
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 420,
        endFreq: 130,
        startTime: now,
        duration: 0.075,
        peakGain: 0.17,
      });

      // Sharp crystalline shard pings
      this.playTone(ctx, {
        type: 'square',
        startFreq: 1760,
        endFreq: 2349.32,
        startTime: now + 0.01,
        duration: 0.055,
        peakGain: 0.08,
      });
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 2093,
        endFreq: 1567.98,
        startTime: now + 0.032,
        duration: 0.065,
        peakGain: 0.09,
      });

      // Triumphant ascending defense-break chime
      const chime = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < chime.length; i++) {
        this.playTone(ctx, {
          type: i === chime.length - 1 ? 'sine' : 'triangle',
          startFreq: chime[i],
          endFreq: chime[i] * 1.02,
          startTime: now + 0.055 + i * 0.042,
          duration: i === chime.length - 1 ? 0.22 : 0.11,
          peakGain: 0.13,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Dull woody clack for stubborn bubble damage reduction */
  playStubbornBlock(): void {
    if (!this.canTrigger('stubborn_block', 85)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      // Hollow wooden knock
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 310,
        endFreq: 135,
        startTime: now,
        duration: 0.055,
        peakGain: 0.15,
      });
      this.playTone(ctx, {
        type: 'square',
        startFreq: 480,
        endFreq: 215,
        startTime: now,
        duration: 0.032,
        peakGain: 0.06,
      });
      this.playFilteredNoise(ctx, now, 0.038, 1050, 420, 0.09, 'bandpass', 3.0);
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Heavy low boom + crunch noise + heroic chord for Logic Meteor */
  playMeteorImpact(): void {
    if (!this.canTrigger('meteor_impact', 180)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Sub-bass earth-shaking boom
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 155,
        endFreq: 32,
        startTime: now,
        duration: 0.42,
        peakGain: 0.32,
      });
      // Bark & acorn shell crunch noise
      this.playFilteredNoise(ctx, now, 0.3, 1250, 120, 0.26, 'lowpass', 1.3);
      this.playTone(ctx, {
        type: 'sawtooth',
        startFreq: 240,
        endFreq: 68,
        startTime: now + 0.015,
        duration: 0.19,
        peakGain: 0.14,
      });

      // Heroic major brassy chiptune chord
      const heroic = [261.63, 392.0, 523.25, 659.25, 783.99];
      for (let i = 0; i < heroic.length; i++) {
        this.playTone(ctx, {
          type: i < 2 ? 'sawtooth' : 'triangle',
          startFreq: heroic[i],
          endFreq: heroic[i] * 1.015,
          startTime: now + 0.07 + i * 0.025,
          duration: 0.36,
          peakGain: i < 2 ? 0.075 : 0.11,
          attack: 0.018,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Crystalline high-to-low icy chime sweep for Frost Dew Freeze */
  playFrostFreeze(): void {
    if (!this.canTrigger('frost_freeze', 150)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Shimmering icy wind sweep
      this.playFilteredNoise(ctx, now, 0.28, 4400, 1300, 0.14, 'highpass', 2.0);

      // Descending crystalline frost chimes
      const crystals = [2349.32, 2093.0, 1760.0, 1396.91, 1046.5, 783.99];
      for (let i = 0; i < crystals.length; i++) {
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'sine' : 'triangle',
          startFreq: crystals[i],
          endFreq: crystals[i] * 0.96,
          startTime: now + i * 0.038,
          duration: 0.16,
          peakGain: 0.11 - i * 0.008,
          attack: 0.004,
        });
      }

      // Cold deep freeze lock thump
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 260,
        endFreq: 92,
        startTime: now + 0.05,
        duration: 0.22,
        peakGain: 0.16,
      });
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Swirling filtered wind whoosh + emerald arpeggio for Word Storm */
  playStormCast(): void {
    if (!this.canTrigger('storm_cast', 150)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Swirling upward then downward forest wind whoosh
      this.playFilteredNoise(ctx, now, 0.22, 480, 2200, 0.18, 'bandpass', 2.4);
      this.playFilteredNoise(
        ctx,
        now + 0.12,
        0.26,
        2100,
        580,
        0.16,
        'bandpass',
        2.2
      );

      // Emerald pentatonic whirlwind arpeggio
      const notes = [440, 523.25, 659.25, 783.99, 1046.5, 1318.51];
      for (let i = 0; i < notes.length; i++) {
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          startFreq: notes[i],
          endFreq: notes[i] * 1.05,
          startTime: now + 0.02 + i * 0.04,
          duration: 0.13,
          peakGain: 0.11,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Bright uplifting power-up arpeggio for Inspiration Overload */
  playBuffChime(): void {
    if (!this.canTrigger('buff_chime', 140)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (let i = 0; i < arp.length; i++) {
        const isLast = i === arp.length - 1;
        this.playTone(ctx, {
          type: i >= 4 ? 'sine' : 'triangle',
          startFreq: arp[i],
          endFreq: arp[i] * 1.02,
          startTime: now + i * 0.042,
          duration: isLast ? 0.28 : 0.11,
          peakGain: isLast ? 0.14 : 0.11,
        });
      }

      // Warm golden shimmer overtone
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 2093.0,
        endFreq: 2349.32,
        startTime: now + 0.21,
        duration: 0.24,
        peakGain: 0.08,
        attack: 0.012,
      });
    } catch {
      // Ignore
    }
  }

  /** Stage 3: Descending comical intimidation wobble for Speechless Debuff */
  playDebuffWave(): void {
    if (!this.canTrigger('debuff_wave', 140)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Comical descending wobbly steps (muted chiptune brass feel)
      const steps: readonly (readonly [number, number])[] = [
        [493.88, 440.0],
        [415.3, 349.23],
        [329.63, 246.94],
        [220.0, 138.59],
      ];
      for (let i = 0; i < steps.length; i++) {
        const [from, to] = steps[i];
        this.playTone(ctx, {
          type: 'sawtooth',
          startFreq: from,
          endFreq: to,
          startTime: now + i * 0.072,
          duration: 0.09,
          peakGain: 0.095,
          attack: 0.008,
        });
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: from * 0.5,
          endFreq: to * 0.5,
          startTime: now + i * 0.072,
          duration: 0.1,
          peakGain: 0.12,
          attack: 0.008,
        });
      }

      // Intimidation sonic thrum
      this.playFilteredNoise(ctx, now, 0.22, 680, 190, 0.12, 'bandpass', 2.0);
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Bright organic ascending wooden pluck for vine segment growth */
  playVineGrow(): void {
    if (!this.canTrigger('vine_grow', 65)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      // Organic hollow wooden pluck
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 392.0, // G4
        endFreq: 523.25, // C5
        startTime: now,
        duration: 0.085,
        peakGain: 0.16,
        attack: 0.004,
      });
      // Bright sprouting leaf overtone
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 659.25, // E5
        endFreq: 783.99, // G5
        startTime: now + 0.04,
        duration: 0.11,
        peakGain: 0.12,
        attack: 0.006,
      });
      this.playFilteredNoise(ctx, now, 0.045, 1900, 900, 0.06, 'bandpass', 2.4);
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Lush sparkling floral chord arpeggio when the vine blooms */
  playVineBloom(): void {
    if (!this.canTrigger('vine_bloom', 160)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Soft petal breeze shimmer
      this.playFilteredNoise(ctx, now, 0.24, 1600, 3200, 0.08, 'bandpass', 1.8);

      // Lush Cmaj9 sparkling floral arpeggio
      const bloomNotes = [
        523.25, // C5
        659.25, // E5
        783.99, // G5
        987.77, // B5
        1174.66, // D6
        1567.98, // G6
      ];
      for (let i = 0; i < bloomNotes.length; i++) {
        const isTop = i >= bloomNotes.length - 2;
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'triangle' : 'sine',
          startFreq: bloomNotes[i],
          endFreq: bloomNotes[i] * 1.015,
          startTime: now + i * 0.052,
          duration: isTop ? 0.34 : 0.19,
          peakGain: isTop ? 0.12 : 0.11,
          attack: 0.008,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Light rhythmic woody scratch/hop during vertical climbing cutscene */
  playClimbStep(): void {
    if (!this.canTrigger('climb_step', 120)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      const alt = this.climbStepParity % 2 === 0 ? 1.0 : 1.12;
      this.climbStepParity = (this.climbStepParity + 1) % 2;

      // Crisp bark scratch rustle
      this.playFilteredNoise(
        ctx,
        now,
        0.045,
        1500 * alt,
        620,
        0.095,
        'bandpass',
        2.6
      );
      // Light woody step hop
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 240 * alt,
        endFreq: 330 * alt,
        startTime: now + 0.008,
        duration: 0.055,
        peakGain: 0.11,
        attack: 0.004,
      });
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Resonant two-tone mystical owl hoot for Owl King entrance / shield */
  playOwlHoot(): void {
    if (!this.canTrigger('owl_hoot', 240)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // First short resonant "hoo"
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 493.88, // B4
        endFreq: 440.0, // A4
        startTime: now,
        duration: 0.14,
        peakGain: 0.17,
        attack: 0.02,
      });
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 246.94,
        endFreq: 220.0,
        startTime: now,
        duration: 0.14,
        peakGain: 0.09,
        attack: 0.02,
      });

      // Second longer descending mystical "hoooo"
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 466.16, // Bb4
        endFreq: 329.63, // E4
        startTime: now + 0.19,
        duration: 0.38,
        peakGain: 0.2,
        attack: 0.03,
      });
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 233.08,
        endFreq: 164.81,
        startTime: now + 0.19,
        duration: 0.36,
        peakGain: 0.11,
        attack: 0.03,
      });
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Urgent high-pitched warning pulse for Owl King dive telegraph */
  playBossDiveWarning(): void {
    if (!this.canTrigger('boss_dive_warn', 180)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Rapid twin ascending alert pulses
      const pulses: readonly (readonly [number, number, number])[] = [
        [0, 1046.5, 1396.91],
        [0.11, 1174.66, 1567.98],
      ];
      for (let i = 0; i < pulses.length; i++) {
        const [delay, from, to] = pulses[i];
        this.playTone(ctx, {
          type: 'square',
          startFreq: from,
          endFreq: to,
          startTime: now + delay,
          duration: 0.08,
          peakGain: 0.11,
          attack: 0.004,
        });
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: from * 0.5,
          endFreq: to * 0.5,
          startTime: now + delay,
          duration: 0.09,
          peakGain: 0.1,
          attack: 0.004,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** Stage 4: Clear resonant bell chime signaling time's up in Free Climb mode */
  playTimeUp(): void {
    if (!this.canTrigger('time_up', 240)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;

      // Two clear bell strikes (G5 -> C6) with metallic harmonic overtones
      const strikes: readonly (readonly [number, number])[] = [
        [0, 783.99],
        [0.24, 1046.5],
      ];
      for (let i = 0; i < strikes.length; i++) {
        const [delay, freq] = strikes[i];
        const dur = i === 1 ? 0.52 : 0.28;
        this.playTone(ctx, {
          type: 'sine',
          startFreq: freq,
          endFreq: freq,
          startTime: now + delay,
          duration: dur,
          peakGain: 0.18,
          attack: 0.004,
        });
        this.playTone(ctx, {
          type: 'triangle',
          startFreq: freq * 2.0,
          endFreq: freq * 2.0,
          startTime: now + delay,
          duration: dur * 0.65,
          peakGain: 0.08,
          attack: 0.003,
        });
        this.playTone(ctx, {
          type: 'sine',
          startFreq: freq * 2.756,
          endFreq: freq * 2.756,
          startTime: now + delay,
          duration: dur * 0.4,
          peakGain: 0.045,
          attack: 0.003,
        });
      }
    } catch {
      // Ignore
    }
  }

  destroy(): void {
    this.lastPlayedMs.clear();
    this.noiseBuffer = null;
    this.onLoudSound = null;
    this.lowpassFilter = null;
    this.duckGain = null;
    if (this.ctx) {
      const toClose = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      void toClose.close().catch(() => {});
    }
  }

  private notifyLoudSound(): void {
    if (!this.onLoudSound) return;
    try {
      this.onLoudSound();
    } catch {
      // Never let external callback disrupt audio playback
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const win = window as BrowserWindowWithWebkitAudio;
    const AudioCtxCtor = win.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtxCtor) return null;

    const ctx = new AudioCtxCtor();
    const now = ctx.currentTime;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(0.707, now);
    lowpass.frequency.setValueAtTime(
      this.focusActive
        ? ENGINE_CONSTANTS.LOWPASS_FOCUS_HZ
        : ENGINE_CONSTANTS.LOWPASS_NORMAL_HZ,
      now
    );

    const duck = ctx.createGain();
    duck.gain.setValueAtTime(
      this.speaking ? ENGINE_CONSTANTS.SFX_SPEECH_DUCK_GAIN : 1.0,
      now
    );

    const master = ctx.createGain();
    master.gain.setValueAtTime(
      this.muted ? 0 : MASTER_UNMUTED_GAIN * this.volume,
      now
    );

    lowpass.connect(duck);
    duck.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.lowpassFilter = lowpass;
    this.duckGain = duck;
    this.masterGain = master;

    // Safari may pause output AudioContext while getUserMedia acquires the mic.
    ctx.onstatechange = () => {
      if (this.ctx !== ctx) return;
      if (ctx.state === 'suspended' && !this.muted && this.volume > 0) {
        void ctx.resume().catch(() => {});
      }
    };

    return ctx;
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted || this.volume <= 0) return null;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return null;
      if (ctx.state !== 'running') {
        void ctx.resume().catch(() => {});
      }
      if (ctx.state !== 'running') return null;
      return ctx;
    } catch {
      return null;
    }
  }

  private canTrigger(channel: string, minGapMs: number): boolean {
    if (this.muted || this.volume <= 0) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayedMs.get(channel) ?? -Infinity;
    if (now - prev < minGapMs) return false;
    this.lastPlayedMs.set(channel, now);
    return true;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    ctx: AudioContext,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      startTime: number;
      duration: number;
      peakGain: number;
      attack?: number;
    }
  ): void {
    if (!this.lowpassFilter) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.005;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(20, opts.startFreq), opts.startTime);
    if (opts.endFreq !== opts.startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.endFreq),
        opts.startTime + opts.duration
      );
    }

    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      opts.startTime + opts.duration
    );

    osc.connect(gain);
    gain.connect(this.lowpassFilter);

    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.01);
  }

  /** V1.1: Sparkling golden chime when async AI content bonus lands */
  playScoreBonusChime(): void {
    if (!this.canTrigger('score_bonus', 140)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      const notes = [880.0, 1108.73, 1318.51, 1760.0]; // A5 -> C#6 -> E6 -> A6
      for (let i = 0; i < notes.length; i++) {
        this.playTone(ctx, {
          type: i === notes.length - 1 ? 'sine' : 'triangle',
          startFreq: notes[i],
          endFreq: notes[i] * 1.01,
          startTime: now + i * 0.045,
          duration: i === notes.length - 1 ? 0.28 : 0.12,
          peakGain: 0.13,
          attack: 0.005,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** V1.1: Heroic pixel fanfare on Topic stage clear & portrait cut-in */
  playStageClearFanfare(): void {
    if (!this.canTrigger('stage_clear', 300)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51]; // C5 E5 G5 C6 E6
      for (let i = 0; i < notes.length; i++) {
        const last = i === notes.length - 1;
        this.playTone(ctx, {
          type: i % 2 === 0 ? 'square' : 'triangle',
          startFreq: notes[i],
          endFreq: notes[i] * 1.008,
          startTime: now + i * 0.075,
          duration: last ? 0.48 : 0.16,
          peakGain: last ? 0.15 : 0.11,
          attack: 0.008,
        });
      }
      this.playFilteredNoise(ctx, now, 0.22, 1800, 3400, 0.07, 'bandpass', 1.8);
    } catch {
      // Ignore
    }
  }

  /** V1.1: Cozy woody bell chime when Gold Exchange Shop opens */
  playShopOpen(): void {
    if (!this.canTrigger('shop_open', 200)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        this.playTone(ctx, {
          type: i === notes.length - 1 ? 'sine' : 'triangle',
          startFreq: notes[i],
          endFreq: notes[i] * 1.008,
          startTime: now + i * 0.05,
          duration: i === notes.length - 1 ? 0.26 : 0.12,
          peakGain: 0.13,
          attack: 0.006,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** V1.1: Crisp coin clink + magic sparkle when buying a shop item */
  playShopBuy(): void {
    if (!this.canTrigger('shop_buy', 90)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      this.playTone(ctx, {
        type: 'square',
        startFreq: 987.77,
        endFreq: 1318.51,
        startTime: now,
        duration: 0.07,
        peakGain: 0.12,
      });
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 1318.51,
        endFreq: 1760.0,
        startTime: now + 0.055,
        duration: 0.15,
        peakGain: 0.14,
      });
    } catch {
      // Ignore
    }
  }

  /** V1.1: Bright ascending arpeggio for unbounded Hero Level Up */
  playLevelUp(): void {
    if (!this.canTrigger('level_up', 160)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
      for (let i = 0; i < arp.length; i++) {
        const isLast = i === arp.length - 1;
        this.playTone(ctx, {
          type: isLast ? 'sine' : 'square',
          startFreq: arp[i],
          endFreq: arp[i] * 1.015,
          startTime: now + i * 0.04,
          duration: isLast ? 0.34 : 0.11,
          peakGain: isLast ? 0.15 : 0.1,
          attack: 0.006,
        });
      }
    } catch {
      // Ignore
    }
  }

  /** V1.1-P4: Crisp electric crackle + high-voltage zap for Thunder Claymore / Storm Scepter */
  playLightningZap(): void {
    if (!this.canTrigger('lightning_zap', 55)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      this.playFilteredNoise(ctx, now, 0.1, 4600, 1200, 0.2, 'bandpass', 2.6);
      this.playTone(ctx, {
        type: 'sawtooth',
        startFreq: 1680,
        endFreq: 420,
        startTime: now,
        duration: 0.085,
        peakGain: 0.14,
      });
      this.playTone(ctx, {
        type: 'square',
        startFreq: 2420,
        endFreq: 880,
        startTime: now + 0.025,
        duration: 0.065,
        peakGain: 0.09,
      });
    } catch {
      // Ignore
    }
  }

  /** V1.1-P4: Punchy low cannon thump + explosive crunch for Pinecone Cannon / Dragonblade */
  playCannonBoom(): void {
    if (!this.canTrigger('cannon_boom', 75)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 175,
        endFreq: 38,
        startTime: now,
        duration: 0.24,
        peakGain: 0.28,
      });
      this.playFilteredNoise(ctx, now, 0.19, 980, 140, 0.22, 'lowpass', 1.2);
      this.playTone(ctx, {
        type: 'sawtooth',
        startFreq: 260,
        endFreq: 72,
        startTime: now + 0.01,
        duration: 0.12,
        peakGain: 0.11,
      });
    } catch {
      // Ignore
    }
  }

  /** V1.1-P4: Piercing high-energy railgun discharge + harmonic shimmer for Railbow / Aurora Prism */
  playLaserRail(): void {
    if (!this.canTrigger('laser_rail', 65)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      this.notifyLoudSound();
      const now = ctx.currentTime;
      this.playTone(ctx, {
        type: 'sawtooth',
        startFreq: 1920,
        endFreq: 260,
        startTime: now,
        duration: 0.16,
        peakGain: 0.16,
      });
      this.playTone(ctx, {
        type: 'sine',
        startFreq: 2637.02,
        endFreq: 1318.51,
        startTime: now + 0.01,
        duration: 0.18,
        peakGain: 0.13,
      });
      this.playFilteredNoise(ctx, now, 0.12, 3600, 900, 0.12, 'highpass', 1.8);
    } catch {
      // Ignore
    }
  }

  /** V1.1-P4: Spinning boomerang whoosh for Phantom Moon Boomerang */
  playBoomerangThrow(): void {
    if (!this.canTrigger('boomerang', 60)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      this.playFilteredNoise(ctx, now, 0.14, 650, 2100, 0.13, 'bandpass', 2.4);
      this.playTone(ctx, {
        type: 'triangle',
        startFreq: 420,
        endFreq: 840,
        startTime: now,
        duration: 0.09,
        peakGain: 0.1,
      });
    } catch {
      // Ignore
    }
  }

  /** V1.1-P5: Subtle cinematic camera zoom whoosh (push-in or snap-out) */
  playZoomWhoosh(zoomIn: boolean): void {
    if (!this.canTrigger('zoom_whoosh', 240)) return;
    const ctx = this.getReadyContext();
    if (!ctx || !this.lowpassFilter) return;

    try {
      const now = ctx.currentTime;
      this.playFilteredNoise(
        ctx,
        now,
        0.18,
        zoomIn ? 360 : 1400,
        zoomIn ? 1400 : 320,
        0.09,
        'bandpass',
        2.2
      );
      this.playTone(ctx, {
        type: 'sine',
        startFreq: zoomIn ? 220 : 420,
        endFreq: zoomIn ? 380 : 180,
        startTime: now,
        duration: 0.16,
        peakGain: 0.06,
        attack: 0.02,
      });
    } catch {
      // Ignore
    }
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    startCutoff: number,
    endCutoff: number,
    peakGain: number,
    filterType: BiquadFilterType,
    q: number
  ): void {
    if (!this.lowpassFilter) return;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(40, startCutoff), startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, endCutoff),
      startTime + duration
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.lowpassFilter);

    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }
}
