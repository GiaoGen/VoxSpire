import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { CameraMotionMode, Vec2 } from '@/game/core/types';

export type CameraMode =
  | 'OVERVIEW'
  | 'RUN_INTRO'
  | 'SPACE_CHARGE'
  | 'RELEASE_SNAP'
  | 'CHEST_FOCUS'
  | 'HIGHLIGHT_PULSE';

export interface CameraTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
  focusX: number;
  focusY: number;
  shakeX: number;
  shakeY: number;
  mode: CameraMode;
}

export interface HighlightPulseOptions {
  focusX: number;
  focusY: number;
  zoom?: number;
  holdSec?: number;
  priority?: 'major' | 'ambient';
}

const LOGICAL_W = ENGINE_CONSTANTS.LOGICAL_WIDTH;
const LOGICAL_H = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
const CENTER_X = LOGICAL_W / 2;
const CENTER_Y = LOGICAL_H / 2;

const RUN_INTRO_HOLD_SEC = 1.5;
const RUN_INTRO_PULLBACK_SEC = 0.65;
const HIGHLIGHT_IN_SEC = 0.28;
const HIGHLIGHT_OUT_SEC = 0.55;
const HIGHLIGHT_COOLDOWN_SEC = 10.0;
const MAJOR_MIN_GAP_SEC = 3.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

/**
 * V1.1-P5 Cinematic Dynamic Camera System (pure TS, rawDt-driven).
 *
 * Priority state machine:
 * 1. SPACE_CHARGE (1.26x -> 1.42x on hero) + RELEASE_SNAP punch on release
 * 2. RUN_INTRO (1.38x close-up for 1.5s -> 0.65s easeOutCubic pullback to 1.0x)
 * 3. HIGHLIGHT_PULSE (1.18x - 1.28x on Wow, Boss break/arrival, Lv.5 milestones, or battle beats)
 * 4. OVERVIEW (1.0x centered at 320x180)
 *
 * Strictly clamps viewport focus so zoom >= 1.0 NEVER exposes off-map edges.
 */
export class CameraSystem {
  private motionMode: CameraMotionMode = 'standard';
  private _mode: CameraMode = 'OVERVIEW';

  private _zoom = 1.0;
  private _focusX = CENTER_X;
  private _focusY = CENTER_Y;
  private _offsetX = 0;
  private _offsetY = 0;

  // Priority 1: Space Charge & Release Snap
  private spaceChargeActive = false;
  private spaceChargeProgress = 0;
  private spaceFocusX = CENTER_X;
  private spaceFocusY = CENTER_Y;
  private releaseSnapAge = 0;
  private releaseSnapActive = false;
  private releaseSnapStartZoom = 1.28;

  // Priority 2: Run Intro close-up
  private introAge = 0;
  private introActive = false;
  private introFocusX = CENTER_X;
  private introFocusY = CENTER_Y;

  // Priority 1.5: Chest opening celebration zoom-in
  private chestFocusActive = false;
  private chestFocusX = CENTER_X;
  private chestFocusY = CENTER_Y;
  private chestFocusZoom = 1.48;

  // Priority 3: Highlight Pulse
  private highlightActive = false;
  private highlightPriority: 'major' | 'ambient' = 'ambient';
  private highlightAge = 0;
  private highlightHoldSec = 0.95;
  private highlightPeakZoom = 1.22;
  private highlightFocusX = CENTER_X;
  private highlightFocusY = CENTER_Y;
  private highlightCooldownSec = 0;
  private majorHighlightCooldownSec = 0;
  private timeSinceLastHighlightSec = 0;
  private nextAmbientPulseSec = 28;

  // Camera shake (rawDt)
  private shakeTimer = 0;
  private shakePower = 0;
  private shakeSeed = 0;
  private shakeX = 0;
  private shakeY = 0;

  get zoom(): number {
    return this._zoom;
  }

  get offsetX(): number {
    return this._offsetX;
  }

  get offsetY(): number {
    return this._offsetY;
  }

  get mode(): CameraMode {
    return this._mode;
  }

  getMotionMode(): CameraMotionMode {
    return this.motionMode;
  }

  setMotionMode(mode: CameraMotionMode): void {
    this.motionMode = mode;
    if (mode === 'off') {
      this._zoom = 1.0;
      this._focusX = CENTER_X;
      this._focusY = CENTER_Y;
      this.recomputeOffsets();
    }
  }

  reset(): void {
    this._mode = 'OVERVIEW';
    this._zoom = 1.0;
    this._focusX = CENTER_X;
    this._focusY = CENTER_Y;
    this.spaceChargeActive = false;
    this.spaceChargeProgress = 0;
    this.releaseSnapActive = false;
    this.releaseSnapAge = 0;
    this.introActive = false;
    this.introAge = 0;
    this.chestFocusActive = false;
    this.chestFocusX = CENTER_X;
    this.chestFocusY = CENTER_Y;
    this.chestFocusZoom = 1.48;
    this.highlightActive = false;
    this.highlightAge = 0;
    this.highlightCooldownSec = 0;
    this.majorHighlightCooldownSec = 0;
    this.timeSinceLastHighlightSec = 0;
    this.nextAmbientPulseSec = 26;
    this.shakeTimer = 0;
    this.shakePower = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.recomputeOffsets();
  }

  addShake(power: number, durationSec: number): void {
    const scale = this.motionMode === 'gentle' ? 0.65 : this.motionMode === 'off' ? 0.35 : 1.0;
    const effPower = power * scale;
    if (effPower >= this.shakePower || this.shakeTimer <= 0) {
      this.shakePower = effPower;
      this.shakeTimer = Math.max(this.shakeTimer, durationSec);
    }
  }

  /** Priority 2: 1.38x opening close-up on hero, holding 1.5s then pulling back smoothly in 0.65s */
  triggerRunIntro(heroX: number, heroY: number): void {
    this.introFocusX = heroX;
    this.introFocusY = heroY - 14;
    this.introAge = 0;
    this.introActive = true;
    this.highlightActive = false;
    this.releaseSnapActive = false;

    const startZoom = this.applyMotionCap(1.38);
    this._zoom = startZoom;
    this._focusX = this.introFocusX;
    this._focusY = this.introFocusY;
    this._mode = this.motionMode === 'off' ? 'OVERVIEW' : 'RUN_INTRO';
    this.recomputeOffsets();
  }

  /** Priority 1.5: Smooth cinematic close-up when hero opens a Treasure Chest */
  setChestFocus(
    active: boolean,
    focusX?: number,
    focusY?: number,
    zoom = 1.48
  ): void {
    this.chestFocusActive = active;
    if (active && focusX !== undefined && focusY !== undefined) {
      this.chestFocusX = focusX;
      this.chestFocusY = focusY;
      this.chestFocusZoom = clamp(zoom, 1.15, 1.65);
      this.introActive = false;
      this.highlightActive = false;
    }
  }

  /** Priority 1: Space Charge dynamic zoom (1.26x -> 1.42x) */
  setSpaceCharge(
    active: boolean,
    progress: number,
    heroX: number,
    heroY: number
  ): void {
    const wasActive = this.spaceChargeActive;
    this.spaceChargeActive = active;
    this.spaceChargeProgress = clamp(progress, 0, 1);
    this.spaceFocusX = heroX;
    this.spaceFocusY = heroY - 14;

    if (active) {
      this.introActive = false;
      this.releaseSnapActive = false;
    } else if (wasActive && !active) {
      // Trigger punchy RELEASE_SNAP on Space release
      this.releaseSnapActive = true;
      this.releaseSnapAge = 0;
      this.releaseSnapStartZoom = this._zoom;
    }
  }

  /** Priority 3: Event highlight zoom pulse (Wow, Boss break/arrival, Lv.5 breakthrough, ambient battle) */
  triggerHighlightPulse(opts: HighlightPulseOptions): boolean {
    if (this.motionMode === 'off') return false;
    if (this.spaceChargeActive || this.introActive) return false;

    const priority = opts.priority ?? 'ambient';
    if (priority === 'ambient') {
      if (this.highlightActive || this.highlightCooldownSec > 0) {
        return false;
      }
    } else {
      // Major events can interrupt ambient pulses and use a shorter 3.5s guard
      if (this.highlightActive && this.highlightPriority === 'major') {
        return false;
      }
      if (this.majorHighlightCooldownSec > 0) {
        return false;
      }
    }

    this.highlightActive = true;
    this.highlightPriority = priority;
    this.highlightAge = 0;
    this.highlightPeakZoom = opts.zoom ?? (priority === 'major' ? 1.26 : 1.18);
    this.highlightHoldSec = opts.holdSec ?? (priority === 'major' ? 1.05 : 0.85);
    this.highlightFocusX = opts.focusX;
    this.highlightFocusY = opts.focusY;
    this.highlightCooldownSec = HIGHLIGHT_COOLDOWN_SEC;
    if (priority === 'major') {
      this.majorHighlightCooldownSec = MAJOR_MIN_GAP_SEC;
    }
    this.timeSinceLastHighlightSec = 0;
    return true;
  }

  /**
   * Advances camera state using `rawDt` (so zooms remain smooth during hit-stop & slow-mo).
   * Optional `liveHeroPos` allows Space Charge, Run Intro, and ambient battle beats to track the hero smoothly.
   */
  update(
    rawDt: number,
    liveHeroPos?: Vec2,
    opts?: { allowAmbientPulse?: boolean }
  ): CameraTransform {
    const dt = Math.max(0, Math.min(0.1, rawDt));

    if (this.highlightCooldownSec > 0) {
      this.highlightCooldownSec = Math.max(0, this.highlightCooldownSec - dt);
    }
    if (this.majorHighlightCooldownSec > 0) {
      this.majorHighlightCooldownSec = Math.max(
        0,
        this.majorHighlightCooldownSec - dt
      );
    }

    // Ambient battle close-up trigger if 25-35s elapsed with no highlights during combat
    if (
      opts?.allowAmbientPulse &&
      liveHeroPos &&
      !this.spaceChargeActive &&
      !this.introActive &&
      !this.highlightActive &&
      this.motionMode !== 'off'
    ) {
      this.timeSinceLastHighlightSec += dt;
      if (this.timeSinceLastHighlightSec >= this.nextAmbientPulseSec) {
        this.nextAmbientPulseSec = 26 + ((Math.floor(liveHeroPos.x) % 9));
        this.triggerHighlightPulse({
          focusX: liveHeroPos.x,
          focusY: liveHeroPos.y - 14,
          zoom: 1.18,
          holdSec: 0.85,
          priority: 'ambient',
        });
      }
    }

    // Update camera shake on rawDt
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakeSeed += dt * 95;
      const decay = Math.min(1, this.shakeTimer / 0.14);
      this.shakeX = Math.round(
        Math.sin(this.shakeSeed * 1.1) * this.shakePower * decay
      );
      this.shakeY = Math.round(
        Math.cos(this.shakeSeed * 1.37) * this.shakePower * 0.75 * decay
      );
      if (this.shakeTimer <= 0) {
        this.shakePower = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.motionMode === 'off') {
      this._mode = 'OVERVIEW';
      this._zoom = 1.0;
      this._focusX = CENTER_X;
      this._focusY = CENTER_Y;
      this.recomputeOffsets();
      return this.getTransform();
    }

    // Resolve desired zoom & focus by priority
    let targetZoom = 1.0;
    let targetFocusX = CENTER_X;
    let targetFocusY = CENTER_Y;
    let lerpSpeed = 5.5;

    if (this.spaceChargeActive) {
      this._mode = 'SPACE_CHARGE';
      if (liveHeroPos) {
        this.spaceFocusX = liveHeroPos.x;
        this.spaceFocusY = liveHeroPos.y - 14;
      }
      targetZoom = this.applyMotionCap(1.26 + this.spaceChargeProgress * 0.16);
      targetFocusX = this.spaceFocusX;
      targetFocusY = this.spaceFocusY;
      lerpSpeed = 6.5;
    } else if (this.releaseSnapActive) {
      this._mode = 'RELEASE_SNAP';
      this.releaseSnapAge += dt;
      if (this.releaseSnapAge < 0.08) {
        // Fast punch pullback to 1.0x
        const p = easeOutCubic(this.releaseSnapAge / 0.08);
        this._zoom = Math.max(1.0, this.releaseSnapStartZoom + (1.0 - this.releaseSnapStartZoom) * p);
      } else if (this.releaseSnapAge < 0.25) {
        // Subtle 1.04x elastic micro-rebound back to 1.0x (never < 1.0x so zero edge bleed)
        const p = (this.releaseSnapAge - 0.08) / 0.17;
        const rebound = Math.sin(p * Math.PI) * 0.04;
        this._zoom = this.applyMotionCap(1.0 + rebound);
      } else {
        this.releaseSnapActive = false;
        this._zoom = 1.0;
      }
      const focusT = 1 - Math.exp(-12 * dt);
      this._focusX += (CENTER_X - this._focusX) * focusT;
      this._focusY += (CENTER_Y - this._focusY) * focusT;
      this.recomputeOffsets();
      return this.getTransform();
    } else if (this.chestFocusActive) {
      this._mode = 'CHEST_FOCUS';
      targetZoom = this.applyMotionCap(this.chestFocusZoom);
      targetFocusX = this.chestFocusX;
      targetFocusY = this.chestFocusY;
      lerpSpeed = 4.8;
    } else if (this.introActive) {
      this._mode = 'RUN_INTRO';
      if (liveHeroPos) {
        this.introFocusX = liveHeroPos.x;
        this.introFocusY = liveHeroPos.y - 14;
      }
      this.introAge += dt;
      const peakZoom = this.applyMotionCap(1.38);
      if (this.introAge < RUN_INTRO_HOLD_SEC) {
        this._zoom = peakZoom;
        this._focusX = this.introFocusX;
        this._focusY = this.introFocusY;
      } else if (this.introAge < RUN_INTRO_HOLD_SEC + RUN_INTRO_PULLBACK_SEC) {
        const p = easeOutCubic(
          (this.introAge - RUN_INTRO_HOLD_SEC) / RUN_INTRO_PULLBACK_SEC
        );
        this._zoom = peakZoom + (1.0 - peakZoom) * p;
        this._focusX = this.introFocusX + (CENTER_X - this.introFocusX) * p;
        this._focusY = this.introFocusY + (CENTER_Y - this.introFocusY) * p;
      } else {
        this.introActive = false;
        this._zoom = 1.0;
        this._focusX = CENTER_X;
        this._focusY = CENTER_Y;
      }
      this.recomputeOffsets();
      return this.getTransform();
    } else if (this.highlightActive) {
      this._mode = 'HIGHLIGHT_PULSE';
      this.highlightAge += dt;
      const peakZoom = this.applyMotionCap(this.highlightPeakZoom);
      const totalDur =
        HIGHLIGHT_IN_SEC + this.highlightHoldSec + HIGHLIGHT_OUT_SEC;

      if (this.highlightAge < HIGHLIGHT_IN_SEC) {
        const p = easeOutCubic(this.highlightAge / HIGHLIGHT_IN_SEC);
        targetZoom = 1.0 + (peakZoom - 1.0) * p;
        targetFocusX = CENTER_X + (this.highlightFocusX - CENTER_X) * p;
        targetFocusY = CENTER_Y + (this.highlightFocusY - CENTER_Y) * p;
        lerpSpeed = 14;
      } else if (this.highlightAge < HIGHLIGHT_IN_SEC + this.highlightHoldSec) {
        targetZoom = peakZoom;
        targetFocusX = this.highlightFocusX;
        targetFocusY = this.highlightFocusY;
        lerpSpeed = 8;
      } else if (this.highlightAge < totalDur) {
        const p = easeOutCubic(
          (this.highlightAge - HIGHLIGHT_IN_SEC - this.highlightHoldSec) /
            HIGHLIGHT_OUT_SEC
        );
        targetZoom = peakZoom + (1.0 - peakZoom) * p;
        targetFocusX =
          this.highlightFocusX + (CENTER_X - this.highlightFocusX) * p;
        targetFocusY =
          this.highlightFocusY + (CENTER_Y - this.highlightFocusY) * p;
        lerpSpeed = 12;
      } else {
        this.highlightActive = false;
        targetZoom = 1.0;
        targetFocusX = CENTER_X;
        targetFocusY = CENTER_Y;
      }
    } else {
      this._mode = 'OVERVIEW';
      targetZoom = 1.0;
      targetFocusX = CENTER_X;
      targetFocusY = CENTER_Y;
      lerpSpeed = 6.0;
    }

    const alpha = 1 - Math.exp(-lerpSpeed * dt);
    this._zoom += (targetZoom - this._zoom) * alpha;
    if (Math.abs(this._zoom - 1.0) < 0.001 && targetZoom === 1.0) {
      this._zoom = 1.0;
    }
    this._zoom = Math.max(1.0, this._zoom);

    this._focusX += (targetFocusX - this._focusX) * alpha;
    this._focusY += (targetFocusY - this._focusY) * alpha;

    this.recomputeOffsets();
    return this.getTransform();
  }

  /**
   * Projects a world-space coordinate `(wx, wy)` into 640x360 screen space.
   * Used by BubbleLayer so speech bubbles remain crisp 1:1 pixel typography at any camera zoom.
   */
  worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: wx * this._zoom + this._offsetX,
      y: wy * this._zoom + this._offsetY,
    };
  }

  getTransform(): CameraTransform {
    return {
      zoom: this._zoom,
      offsetX: this._offsetX,
      offsetY: this._offsetY,
      focusX: this._focusX,
      focusY: this._focusY,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      mode: this._mode,
    };
  }

  private applyMotionCap(desiredZoom: number): number {
    if (this.motionMode === 'off') return 1.0;
    if (this.motionMode === 'gentle') {
      return Math.min(1.18, Math.max(1.0, desiredZoom));
    }
    return Math.max(1.0, desiredZoom);
  }

  private recomputeOffsets(): void {
    const z = Math.max(1.0, this._zoom);
    const halfW = CENTER_X / z;
    const halfH = CENTER_Y / z;
    const clampedX = clamp(this._focusX, halfW, LOGICAL_W - halfW);
    const clampedY = clamp(this._focusY, halfH, LOGICAL_H - halfH);

    // Clamp shake only if zoom === 1? Shake adds punchy pixel kick even at 1.0x (matches V1.0)
    this._offsetX = Math.round(CENTER_X - clampedX * z + this.shakeX);
    this._offsetY = Math.round(CENTER_Y - clampedY * z + this.shakeY);
  }
}
