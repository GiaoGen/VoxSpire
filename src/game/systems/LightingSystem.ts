import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { ENGINE_CONSTANTS } from '../core/constants';
import { hexToNumber, hexToRgb } from '../core/palette';
import type { LayerConfig } from '../core/types';

const LIGHTMAP_W = ENGINE_CONSTANTS.LOGICAL_WIDTH / 2; // 320
const LIGHTMAP_H = ENGINE_CONSTANTS.LOGICAL_HEIGHT / 2; // 180

interface SunbeamSpec {
  baseX: number;
  baseY: number;
  rx: number;
  ry: number;
  phase: number;
  swayX: number;
  baseAlpha: number;
}

interface CloudMistBand {
  y: number;
  height: number;
  speed: number;
  width: number;
  offset: number;
  bright: boolean;
}

const CANOPY_SUNBEAMS: readonly SunbeamSpec[] = [
  { baseX: 165, baseY: 118, rx: 46, ry: 20, phase: 0.3, swayX: 7, baseAlpha: 0.055 },
  { baseX: 335, baseY: 168, rx: 62, ry: 26, phase: 1.9, swayX: 9, baseAlpha: 0.06 },
  { baseX: 472, baseY: 132, rx: 44, ry: 18, phase: 3.4, swayX: 6, baseAlpha: 0.05 },
];

const CLOUD_MIST_BANDS: readonly CloudMistBand[] = [
  { y: 12, height: 18, speed: 12, width: 140, offset: 20, bright: true },
  { y: 44, height: 22, speed: 9, width: 170, offset: 150, bright: false },
  { y: 82, height: 24, speed: 15, width: 160, offset: 65, bright: true },
  { y: 122, height: 22, speed: 11, width: 185, offset: 210, bright: false },
  { y: 154, height: 18, speed: 14, width: 150, offset: 95, bright: true },
];

const CLOUD_MIST_TINT_RGB = hexToRgb('#A9D8EC');
const CLOUD_MIST_BRIGHT_RGB = hexToRgb('#E4F6FA');

/**
 * Multi-layer dense-forest darkness mask + L4+ Cloud Mist dispersal + 4-step pixel-crisp
 * "Light of Speech" cutout, warm lantern halos, swaying canopy beams, Boss shield crimson-dusk
 * pressure, Free-mode final 30s countdown pulse, Space focus vignette, hurt vignette, and Wow/Frost flashes.
 */
export class LightingSystem {
  readonly worldContainer: Container;
  readonly screenContainer: Container;

  get container(): Container {
    return this.worldContainer;
  }

  private config: LayerConfig;
  private overlayRgb: [number, number, number];
  private readonly lightCanvas: HTMLCanvasElement | null = null;
  private readonly lightCtx: CanvasRenderingContext2D | null = null;
  private readonly lightTexture: Texture | null = null;
  private readonly lightSprite: Sprite | null = null;

  private readonly ambientGlowLayer: Graphics;
  private readonly bossPressureLayer: Graphics;
  private readonly countdownPulseLayer: Graphics;
  private readonly focusVignetteLayer: Graphics;
  private readonly redVignetteLayer: Graphics;
  private readonly goldFlashLayer: Graphics;
  private readonly frostFlashLayer: Graphics;

  private currentRadius: number = ENGINE_CONSTANTS.LIGHT_BASE_RADIUS;
  private speakStreakSec = 0;
  private silenceSec = 0;
  private lastSpeaking = false;

  private bossShieldPressureActive = false;
  private bossPressureAlpha = 0;

  private countdownPulseActive = false;
  private countdownRemainingSec = 30;
  private countdownFadeAlpha = 0;

  private focusSlowMoActive = false;
  private focusVignetteAlpha = 0;
  private redVignetteIntensity = 0;
  private goldFlashIntensity = 0;
  private frostFlashIntensity = 0;
  private lightmapAccumSec = 99;

  constructor(config: LayerConfig) {
    this.config = config;
    this.overlayRgb = hexToRgb(config.overlayHex);
    this.worldContainer = new Container();
    this.screenContainer = new Container();

    // 1. Warm canopy sunbeams + lantern glow layer (world space, scales with CameraSystem)
    this.ambientGlowLayer = new Graphics();
    this.worldContainer.addChild(this.ambientGlowLayer);

    // 2. 320x180 offscreen pixel lightmap scaled 2x nearest to 640x360 (world space)
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = LIGHTMAP_W;
      canvas.height = LIGHTMAP_H;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        this.lightCanvas = canvas;
        this.lightCtx = ctx;

        const tex = Texture.from(canvas);
        tex.source.scaleMode = 'nearest';
        tex.source.autoGenerateMipmaps = false;
        this.lightTexture = tex;

        const sprite = new Sprite(tex);
        sprite.position.set(0, 0);
        sprite.scale.set(2, 2);
        this.lightSprite = sprite;
        this.worldContainer.addChild(sprite);
      }
    }

    // 3. Boss shield crimson-dusk pressure border (#6A2430 / #A8383E) — fixed 1:1 screen space
    this.bossPressureLayer = new Graphics();
    this.bossPressureLayer.visible = false;
    this.screenContainer.addChild(this.bossPressureLayer);

    // 4. Free-mode final 30s countdown rhythmic crimson edge pulse — screen space
    this.countdownPulseLayer = new Graphics();
    this.countdownPulseLayer.visible = false;
    this.screenContainer.addChild(this.countdownPulseLayer);

    // 5. Space Focus Slow-Mo cool-blue pixel vignette (#34506A) — screen space
    this.focusVignetteLayer = new Graphics();
    this.focusVignetteLayer.visible = false;
    this.screenContainer.addChild(this.focusVignetteLayer);

    // 6. Hero hurt red edge vignette — screen space
    this.redVignetteLayer = new Graphics();
    this.redVignetteLayer.visible = false;
    this.screenContainer.addChild(this.redVignetteLayer);

    // 7. Wow full-screen golden flash — screen space
    this.goldFlashLayer = new Graphics();
    this.goldFlashLayer.visible = false;
    this.screenContainer.addChild(this.goldFlashLayer);

    // 8. Stage 3 Frost Dew Freeze full-screen icy flash — screen space
    this.frostFlashLayer = new Graphics();
    this.frostFlashLayer.visible = false;
    this.screenContainer.addChild(this.frostFlashLayer);
  }

  setLayerConfig(config: LayerConfig): void {
    this.config = config;
    this.overlayRgb = hexToRgb(config.overlayHex);
    // Force immediate lightmap & ambient glow redraw on next update
    this.lightmapAccumSec = 99;
  }

  setBossShieldPressure(active: boolean): void {
    this.bossShieldPressureActive = active;
  }

  setFinalCountdownPulse(active: boolean, remainingSec: number): void {
    this.countdownPulseActive = active;
    this.countdownRemainingSec = Math.max(0, remainingSec);
  }

  setFocusSlowMo(active: boolean): void {
    this.focusSlowMoActive = active;
  }

  triggerRedVignette(intensity = 0.85): void {
    this.redVignetteIntensity = Math.min(
      1,
      Math.max(this.redVignetteIntensity, intensity)
    );
  }

  triggerGoldFlash(intensity = 0.85): void {
    this.goldFlashIntensity = Math.min(
      1,
      Math.max(this.goldFlashIntensity, intensity)
    );
  }

  triggerFrostFlash(intensity = 0.75): void {
    this.frostFlashIntensity = Math.min(
      1,
      Math.max(this.frostFlashIntensity, intensity)
    );
  }

  getCurrentRadius(): number {
    return this.currentRadius;
  }

  update(
    dt: number,
    heroX: number,
    heroY: number,
    speaking: boolean,
    voiceLevel: number,
    elapsedSec: number,
    rawDt?: number
  ): void {
    const safeDt = Math.max(0, dt);
    const uiDt = Math.max(0, rawDt ?? safeDt);
    const clampedLevel = Math.max(0, Math.min(1, voiceLevel));
    this.lastSpeaking = speaking;

    // Track continuous speech streak vs silence duration
    if (speaking) {
      this.silenceSec = 0;
      this.speakStreakSec = Math.min(
        ENGINE_CONSTANTS.LIGHT_STREAK_BONUS_MAX /
          ENGINE_CONSTANTS.LIGHT_STREAK_RATE_PER_SEC,
        this.speakStreakSec + safeDt
      );
    } else {
      this.silenceSec += safeDt;
      this.speakStreakSec = Math.max(0, this.speakStreakSec - safeDt * 1.8);
    }

    // Compute target Light of Speech radius
    let targetRadius: number = ENGINE_CONSTANTS.LIGHT_BASE_RADIUS;
    if (speaking) {
      const volBonus = clampedLevel * ENGINE_CONSTANTS.LIGHT_VOLUME_BONUS_MAX;
      const streakBonus = Math.min(
        ENGINE_CONSTANTS.LIGHT_STREAK_BONUS_MAX,
        this.speakStreakSec * ENGINE_CONSTANTS.LIGHT_STREAK_RATE_PER_SEC
      );
      targetRadius = ENGINE_CONSTANTS.LIGHT_BASE_RADIUS + volBonus + streakBonus;
    } else if (
      this.silenceSec >= ENGINE_CONSTANTS.LIGHT_SILENCE_SHRINK_DELAY_SEC
    ) {
      targetRadius = ENGINE_CONSTANTS.LIGHT_SILENCE_RADIUS;
    }

    const lerpRate = speaking ? 9.5 : 3.2;
    const t = 1 - Math.exp(-lerpRate * safeDt);
    this.currentRadius += (targetRadius - this.currentRadius) * t;

    // Smoothly interpolate Boss shield crimson-dusk pressure (0 <-> 1 over ~0.35s)
    const targetPressure = this.bossShieldPressureActive ? 1 : 0;
    const pressureRate = 1 / 0.35;
    if (this.bossPressureAlpha < targetPressure) {
      this.bossPressureAlpha = Math.min(
        targetPressure,
        this.bossPressureAlpha + uiDt * pressureRate
      );
    } else if (this.bossPressureAlpha > targetPressure) {
      this.bossPressureAlpha = Math.max(
        targetPressure,
        this.bossPressureAlpha - uiDt * pressureRate
      );
    }
    if (this.bossPressureAlpha > 0.005) {
      this.renderBossPressure(this.bossPressureAlpha, elapsedSec);
    } else if (this.bossPressureLayer.visible) {
      this.bossPressureAlpha = 0;
      this.bossPressureLayer.visible = false;
    }

    // Smoothly interpolate Free-mode final 30s crimson edge countdown pulse
    const targetCountdown = this.countdownPulseActive ? 1 : 0;
    const countdownRate = 1 / 0.25;
    if (this.countdownFadeAlpha < targetCountdown) {
      this.countdownFadeAlpha = Math.min(
        targetCountdown,
        this.countdownFadeAlpha + uiDt * countdownRate
      );
    } else if (this.countdownFadeAlpha > targetCountdown) {
      this.countdownFadeAlpha = Math.max(
        targetCountdown,
        this.countdownFadeAlpha - uiDt * countdownRate
      );
    }
    if (this.countdownFadeAlpha > 0.005) {
      this.renderCountdownPulse(this.countdownFadeAlpha, elapsedSec);
    } else if (this.countdownPulseLayer.visible) {
      this.countdownFadeAlpha = 0;
      this.countdownPulseLayer.visible = false;
    }

    // Throttle 320x180 lightmap GPU upload & ambient glow redraw to ~20Hz
    // for crisp performance (>= 55 FPS under 30 monsters + full particles)
    this.lightmapAccumSec += safeDt;
    if (this.lightmapAccumSec >= 0.05) {
      this.lightmapAccumSec = 0;
      this.renderLightmap(heroX, heroY - 12, elapsedSec);
      this.renderAmbientGlows(elapsedSec);
    }

    // Smoothly interpolate Space Focus Slow-Mo cool-blue pixel vignette (0 -> 1 in ~0.18s)
    const targetFocus = this.focusSlowMoActive ? 1 : 0;
    const focusRate = 1 / 0.18;
    if (this.focusVignetteAlpha < targetFocus) {
      this.focusVignetteAlpha = Math.min(
        targetFocus,
        this.focusVignetteAlpha + uiDt * focusRate
      );
    } else if (this.focusVignetteAlpha > targetFocus) {
      this.focusVignetteAlpha = Math.max(
        targetFocus,
        this.focusVignetteAlpha - uiDt * focusRate
      );
    }
    if (this.focusVignetteAlpha > 0.005) {
      this.renderFocusVignette(this.focusVignetteAlpha);
    } else if (this.focusVignetteLayer.visible) {
      this.focusVignetteAlpha = 0;
      this.focusVignetteLayer.visible = false;
    }

    // Decay & render red hurt vignette
    if (this.redVignetteIntensity > 0.005) {
      this.redVignetteIntensity = Math.max(
        0,
        this.redVignetteIntensity - safeDt * 2.6
      );
      this.renderRedVignette(this.redVignetteIntensity);
    } else if (this.redVignetteLayer.visible) {
      this.redVignetteIntensity = 0;
      this.redVignetteLayer.visible = false;
    }

    // Decay & render Wow golden flash
    if (this.goldFlashIntensity > 0.005) {
      this.goldFlashIntensity = Math.max(
        0,
        this.goldFlashIntensity - safeDt * 2.1
      );
      this.renderGoldFlash(this.goldFlashIntensity);
    } else if (this.goldFlashLayer.visible) {
      this.goldFlashIntensity = 0;
      this.goldFlashLayer.visible = false;
    }

    // Decay & render Frost Dew Freeze icy flash
    if (this.frostFlashIntensity > 0.005) {
      this.frostFlashIntensity = Math.max(
        0,
        this.frostFlashIntensity - safeDt * 1.9
      );
      this.renderFrostFlash(this.frostFlashIntensity);
    } else if (this.frostFlashLayer.visible) {
      this.frostFlashIntensity = 0;
      this.frostFlashLayer.visible = false;
    }
  }

  destroy(): void {
    if (this.lightTexture) {
      this.lightTexture.destroy(true);
    }
    if (this.lightCanvas) {
      // Release Safari per-page Canvas2D memory budget cleanly on teardown
      this.lightCanvas.width = 0;
      this.lightCanvas.height = 0;
    }
    this.worldContainer.destroy({ children: true });
    this.screenContainer.destroy({ children: true });
  }

  private renderLightmap(
    heroX: number,
    heroY: number,
    elapsedSec: number
  ): void {
    const ctx = this.lightCtx;
    if (!ctx || !this.lightTexture) return;

    const [r, g, b] = this.overlayRgb;
    const bossExtraDark = this.bossPressureAlpha * 0.09;
    const effectiveOverlayAlpha = Math.min(
      0.85,
      this.config.overlayAlpha + bossExtraDark
    );

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);

    if (this.config.isCloudMist) {
      // L4+ Cloud Mist mode: base cool sky/dusk tint + pale sky/cloud mist (#A9D8EC / #E4F6FA)
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${effectiveOverlayAlpha * 0.72})`;
      ctx.fillRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);

      const [mr, mg, mb] = CLOUD_MIST_TINT_RGB;
      const [br, bg, bb] = CLOUD_MIST_BRIGHT_RGB;
      const mistBaseAlpha = this.lastSpeaking ? 0.2 : 0.28;
      ctx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, ${mistBaseAlpha})`;
      ctx.fillRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);

      // Drifting horizontal pixel-stepped cloud mist bands that disperse inside Light of Speech
      for (let i = 0; i < CLOUD_MIST_BANDS.length; i++) {
        const band = CLOUD_MIST_BANDS[i];
        const span = LIGHTMAP_W + band.width;
        const bx =
          Math.floor((elapsedSec * band.speed + band.offset) % span) -
          band.width;
        const alpha = band.bright ? 0.16 : 0.13;
        ctx.fillStyle = band.bright
          ? `rgba(${br}, ${bg}, ${bb}, ${alpha})`
          : `rgba(${mr}, ${mg}, ${mb}, ${alpha})`;
        ctx.fillRect(bx, band.y, band.width, band.height);
        // Stepped upper/lower cloud edge pixels
        ctx.fillRect(bx + 12, band.y - 4, Math.max(16, band.width - 24), 4);
        ctx.fillRect(
          bx + 16,
          band.y + band.height,
          Math.max(16, band.width - 32),
          4
        );
      }
    } else {
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${effectiveOverlayAlpha})`;
      ctx.fillRect(0, 0, LIGHTMAP_W, LIGHTMAP_H);
    }

    // Punch crisp 4-step pixel radial cutouts (disperses forest darkness OR cloud mist cleanly!)
    ctx.globalCompositeOperation = 'destination-out';

    const hx = Math.round(heroX * 0.5);
    const hy = Math.round(heroY * 0.5);
    const pulse = Math.sin(elapsedSec * 3.1) * 1.2;
    const cloudBonus =
      this.config.isCloudMist && this.lastSpeaking ? 16 : 0;
    const hr = Math.max(
      12,
      Math.round((this.currentRadius + cloudBonus + pulse) * 0.5)
    );

    this.punch4StepPixelHalo(ctx, hx, hy, hr, 1.0);

    // Static warm lantern / sky beacon cutouts
    for (let i = 0; i < this.config.lightPoints.length; i++) {
      const lp = this.config.lightPoints[i];
      const flicker = Math.sin(elapsedSec * 4.3 + i * 2.1) * 1.1;
      const lx = Math.round(lp.x * 0.5);
      const ly = Math.round(lp.y * 0.5);
      const lr = Math.max(8, Math.round((lp.radius + flicker) * 0.5));
      this.punch4StepPixelHalo(ctx, lx, ly, lr, 0.88);
    }

    ctx.globalCompositeOperation = 'source-over';
    this.lightTexture.source.update();
  }

  /**
   * Draws 4 concentric, strictly un-antialiased pixel-stepped circles via
   * integer scanline `fillRect` spans for authentic chunky pixel lighting.
   */
  private punch4StepPixelHalo(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerRadius: number,
    strength: number
  ): void {
    const steps: readonly (readonly [number, number])[] = [
      [1.0, 0.24 * strength],
      [0.78, 0.34 * strength],
      [0.56, 0.52 * strength],
      [0.36, 0.95 * strength],
    ];

    for (let s = 0; s < steps.length; s++) {
      const rad = Math.max(2, Math.round(outerRadius * steps[s][0]));
      const alpha = Math.min(1, steps[s][1]);
      ctx.fillStyle = `rgba(255, 248, 231, ${alpha})`;
      this.fillPixelCircle(ctx, cx, cy, rad);
    }
  }

  private fillPixelCircle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number
  ): void {
    const r2 = radius * radius;
    for (let dy = -radius; dy <= radius; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= LIGHTMAP_H) continue;
      const span = Math.floor(Math.sqrt(r2 - dy * dy));
      const x0 = Math.max(0, cx - span);
      const x1 = Math.min(LIGHTMAP_W - 1, cx + span);
      if (x1 >= x0) {
        ctx.fillRect(x0, py, x1 - x0 + 1, 1);
      }
    }
  }

  private renderAmbientGlows(elapsedSec: number): void {
    const g = this.ambientGlowLayer;
    g.clear();

    // Subtle swaying dappled canopy sunbeams on canopy/trunk/camp layers
    if (!this.config.isCloudMist && this.config.ambientParticles !== 'spores') {
      const beamColor = hexToNumber('#FFF1B8');
      for (let i = 0; i < CANOPY_SUNBEAMS.length; i++) {
        const b = CANOPY_SUNBEAMS[i];
        const sx = Math.round(
          b.baseX + Math.sin(elapsedSec * 0.55 + b.phase) * b.swayX
        );
        const sy = Math.round(
          b.baseY + Math.cos(elapsedSec * 0.42 + b.phase) * 3
        );
        const alpha =
          b.baseAlpha * (0.8 + 0.2 * Math.sin(elapsedSec * 0.9 + b.phase));
        g.ellipse(sx, sy, b.rx, b.ry);
        g.fill({ color: beamColor, alpha });
      }
    }

    // Warm / bioluminescent stepped light pools
    for (let i = 0; i < this.config.lightPoints.length; i++) {
      const lp = this.config.lightPoints[i];
      const flicker = 0.88 + 0.12 * Math.sin(elapsedSec * 5.2 + i * 2.4);
      const col = hexToNumber(lp.colorHex);
      const baseAlpha = lp.alpha * flicker;

      g.circle(lp.x, lp.y, Math.round(lp.radius * 0.85));
      g.fill({ color: col, alpha: baseAlpha * 0.32 });

      g.circle(lp.x, lp.y, Math.round(lp.radius * 0.45));
      g.fill({ color: hexToNumber('#FFF1B8'), alpha: baseAlpha * 0.42 });
    }
  }

  private renderBossPressure(alphaNorm: number, elapsedSec: number): void {
    const g = this.bossPressureLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const pulse = 0.84 + 0.16 * Math.sin(elapsedSec * 2.8);
    const crimsonDusk = hexToNumber('#6A2430');
    const crimsonAccent = hexToNumber('#A8383E');

    // Subtle crimson-dusk ambient wash
    g.rect(0, 0, w, h);
    g.fill({ color: crimsonDusk, alpha: alphaNorm * 0.09 * pulse });

    // Outer stepped crimson-dusk pressure border
    const outerThick = 20;
    g.rect(0, 0, w, outerThick);
    g.rect(0, h - outerThick, w, outerThick);
    g.rect(0, outerThick, outerThick, h - outerThick * 2);
    g.rect(w - outerThick, outerThick, outerThick, h - outerThick * 2);
    g.fill({ color: crimsonDusk, alpha: alphaNorm * 0.32 * pulse });

    // Inner stepped crimson accent band
    const innerPad = 20;
    const innerThick = 12;
    g.rect(innerPad, innerPad, w - innerPad * 2, innerThick);
    g.rect(innerPad, h - innerPad - innerThick, w - innerPad * 2, innerThick);
    g.rect(
      innerPad,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.rect(
      w - innerPad - innerThick,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.fill({ color: crimsonAccent, alpha: alphaNorm * 0.18 * pulse });
  }

  private renderCountdownPulse(alphaNorm: number, elapsedSec: number): void {
    const g = this.countdownPulseLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

    // Escalate pulse urgency as remaining time drops from 30s -> 0s
    const urgency =
      1 -
      Math.max(
        0,
        Math.min(1, this.countdownRemainingSec / ENGINE_CONSTANTS.FINAL_COUNTDOWN_SEC)
      );
    const freq = 3.2 + urgency * 5.6; // ~0.5Hz to ~1.4Hz rhythmic heartbeat
    const wave = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(elapsedSec * freq));
    const strength = alphaNorm * wave * (0.72 + urgency * 0.28);

    const outerColor = hexToNumber('#6A2430');
    const midColor = hexToNumber('#A8383E');
    const rimColor = hexToNumber('#D9584E');

    const outerThick = 14;
    g.rect(0, 0, w, outerThick);
    g.rect(0, h - outerThick, w, outerThick);
    g.rect(0, outerThick, outerThick, h - outerThick * 2);
    g.rect(w - outerThick, outerThick, outerThick, h - outerThick * 2);
    g.fill({ color: outerColor, alpha: strength * 0.36 });

    const innerPad = 14;
    const innerThick = 8;
    g.rect(innerPad, innerPad, w - innerPad * 2, innerThick);
    g.rect(innerPad, h - innerPad - innerThick, w - innerPad * 2, innerThick);
    g.rect(
      innerPad,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.rect(
      w - innerPad - innerThick,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.fill({ color: midColor, alpha: strength * 0.24 });

    // Crisp 2px crimson warning edge line
    const lineThick = 2;
    g.rect(0, 0, w, lineThick);
    g.rect(0, h - lineThick, w, lineThick);
    g.rect(0, lineThick, lineThick, h - lineThick * 2);
    g.rect(w - lineThick, lineThick, lineThick, h - lineThick * 2);
    g.fill({ color: rimColor, alpha: strength * 0.55 });
  }

  private renderFocusVignette(alphaNorm: number): void {
    const g = this.focusVignetteLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const coolBlue = hexToNumber('#34506A');
    const skyAccent = hexToNumber('#A9D8EC');

    // Gentle cool-blue overall tint
    g.rect(0, 0, w, h);
    g.fill({ color: coolBlue, alpha: alphaNorm * 0.14 });

    // Outer stepped pixel border (alpha 0.35 per v3 §4.4)
    const outerThick = 24;
    g.rect(0, 0, w, outerThick);
    g.rect(0, h - outerThick, w, outerThick);
    g.rect(0, outerThick, outerThick, h - outerThick * 2);
    g.rect(w - outerThick, outerThick, outerThick, h - outerThick * 2);
    g.fill({ color: coolBlue, alpha: alphaNorm * 0.35 });

    // Inner stepped pixel border
    const innerPad = 24;
    const innerThick = 16;
    g.rect(innerPad, innerPad, w - innerPad * 2, innerThick);
    g.rect(innerPad, h - innerPad - innerThick, w - innerPad * 2, innerThick);
    g.rect(
      innerPad,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.rect(
      w - innerPad - innerThick,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.fill({ color: coolBlue, alpha: alphaNorm * 0.2 });

    // Subtle crisp 2px cool-sky inner frame highlight
    const framePad = 8;
    const frameThick = 2;
    g.rect(framePad, framePad, w - framePad * 2, frameThick);
    g.rect(framePad, h - framePad - frameThick, w - framePad * 2, frameThick);
    g.rect(
      framePad,
      framePad + frameThick,
      frameThick,
      h - (framePad + frameThick) * 2
    );
    g.rect(
      w - framePad - frameThick,
      framePad + frameThick,
      frameThick,
      h - (framePad + frameThick) * 2
    );
    g.fill({ color: skyAccent, alpha: alphaNorm * 0.2 });
  }

  private renderRedVignette(intensity: number): void {
    const g = this.redVignetteLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const outerColor = hexToNumber('#A8383E');
    const innerColor = hexToNumber('#D9584E');

    // Stepped pixel border frames (outer thick + inner soft)
    const outerThick = 16;
    const outerAlpha = intensity * 0.42;
    g.rect(0, 0, w, outerThick);
    g.rect(0, h - outerThick, w, outerThick);
    g.rect(0, outerThick, outerThick, h - outerThick * 2);
    g.rect(w - outerThick, outerThick, outerThick, h - outerThick * 2);
    g.fill({ color: outerColor, alpha: outerAlpha });

    const innerPad = 16;
    const innerThick = 12;
    const innerAlpha = intensity * 0.22;
    g.rect(innerPad, innerPad, w - innerPad * 2, innerThick);
    g.rect(innerPad, h - innerPad - innerThick, w - innerPad * 2, innerThick);
    g.rect(
      innerPad,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.rect(
      w - innerPad - innerThick,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.fill({ color: innerColor, alpha: innerAlpha });
  }

  private renderGoldFlash(intensity: number): void {
    const g = this.goldFlashLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

    // Full-screen warm golden wash
    g.rect(0, 0, w, h);
    g.fill({ color: hexToNumber('#FFF1B8'), alpha: intensity * 0.34 });

    // Golden radiant border framing the Wow strike
    const border = 10;
    g.rect(0, 0, w, border);
    g.rect(0, h - border, w, border);
    g.rect(0, border, border, h - border * 2);
    g.rect(w - border, border, border, h - border * 2);
    g.fill({ color: hexToNumber('#FFD166'), alpha: intensity * 0.52 });
  }

  private renderFrostFlash(intensity: number): void {
    const g = this.frostFlashLayer;
    g.visible = true;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const frostLight = hexToNumber('#E4F6FA');
    const frostMid = hexToNumber('#A9D8EC');
    const frostDeep = hexToNumber('#5F94B8');

    // Full-screen icy crystalline wash
    g.rect(0, 0, w, h);
    g.fill({ color: frostLight, alpha: intensity * 0.3 });

    // Outer stepped icy pixel border
    const outer = 12;
    g.rect(0, 0, w, outer);
    g.rect(0, h - outer, w, outer);
    g.rect(0, outer, outer, h - outer * 2);
    g.rect(w - outer, outer, outer, h - outer * 2);
    g.fill({ color: frostMid, alpha: intensity * 0.56 });

    // Inner bright frost highlight step
    const innerPad = 12;
    const innerThick = 6;
    g.rect(innerPad, innerPad, w - innerPad * 2, innerThick);
    g.rect(innerPad, h - innerPad - innerThick, w - innerPad * 2, innerThick);
    g.rect(
      innerPad,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.rect(
      w - innerPad - innerThick,
      innerPad + innerThick,
      innerThick,
      h - (innerPad + innerThick) * 2
    );
    g.fill({ color: frostLight, alpha: intensity * 0.42 });

    // Corner pixel frost crystal clusters
    const c = 18;
    g.rect(0, 0, c, c);
    g.rect(w - c, 0, c, c);
    g.rect(0, h - c, c, c);
    g.rect(w - c, h - c, c, c);
    g.fill({ color: frostDeep, alpha: intensity * 0.36 });
  }
}
