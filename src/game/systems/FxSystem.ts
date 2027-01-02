import { Container, Graphics, Sprite } from 'pixi.js';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { hexToNumber } from '@/game/core/palette';
import type { PixelGlyphCache } from '@/game/core/PixelGlyphCache';
import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';
import type { WeaponTier } from '@/game/core/types';

interface PixelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  color: number;
  size: number;
  age: number;
  maxAge: number;
}

interface SpriteBurstFx {
  sprite: Sprite;
  age: number;
  maxAge: number;
  startScaleX: number;
  startScaleY: number;
  endScaleX: number;
  endScaleY: number;
  spin: number;
}

interface SonicRingFx {
  x: number;
  y: number;
  facing: 1 | -1;
  age: number;
  maxAge: number;
}

interface ChargeInwardMote {
  targetX: number;
  targetY: number;
  startAngle: number;
  startRadius: number;
  swirlDir: 1 | -1;
  color: number;
  size: number;
  age: number;
  maxAge: number;
}

interface ChargeBurstRingFx {
  x: number;
  y: number;
  maxRadius: number;
  age: number;
  maxAge: number;
}

interface JaggedArcFx {
  points: Array<{ x: number; y: number }>;
  outerColor: number;
  coreColor: number;
  width: number;
  age: number;
  maxAge: number;
}

interface PixelBeamFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  outerColor: number;
  coreColor: number;
  width: number;
  sonicRings: boolean;
  age: number;
  maxAge: number;
}

interface SkyfallArrowFx {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  age: number;
  duration: number;
}

interface DamagePopup {
  monsterId: string;
  sprite: Sprite;
  damage: number;
  isCrit: boolean;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  mergeAge: number;
}

interface HealPopup {
  sprite: Sprite;
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface ImpactWordPopup {
  sprite: Sprite;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  shattered: boolean;
  golden: boolean;
  accentColor: number;
}

interface FloatingBannerPopup {
  sprite: Sprite;
  x: number;
  y: number;
  age: number;
  maxAge: number;
  isBreak: boolean;
}

interface EnergyFloatPopup {
  sprite: Sprite;
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

interface TopCinemaBanner {
  root: Container;
  bgGfx: Graphics;
  age: number;
  duration: number;
  accentColor: number;
  legendary: boolean;
}

interface MeteorAcornStrikeState {
  age: number;
  impactTime: number;
  duration: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  legendary: boolean;
  impacted: boolean;
  trailAccum: number;
  acornRoot: Container;
}

interface FrostWaveState {
  x: number;
  y: number;
  age: number;
  duration: number;
  legendary: boolean;
}

interface OverloadColumnState {
  x: number;
  y: number;
  age: number;
  duration: number;
  legendary: boolean;
  moteAccum: number;
}

interface SpeechlessWaveState {
  x: number;
  y: number;
  age: number;
  duration: number;
  legendary: boolean;
}

interface DriftingIceCrystal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  color: number;
  age: number;
  maxAge: number;
}

type WowCategory = 'ANALOGY' | 'REBUTTAL' | 'HUMOR' | 'INSIGHT' | 'STORY';

const WOW_BADGE_LABELS_EN: Readonly<Record<WowCategory, string>> = {
  ANALOGY: '★ Golden Analogy!',
  REBUTTAL: '★ Sharp Rebuttal!',
  HUMOR: '★ Comedy Crit!',
  INSIGHT: '★ Deep Insight!',
  STORY: '★ Vivid Story!',
};

function getWowBadgeLabel(wowType: WowCategory, locale: LocaleCode): string {
  switch (wowType) {
    case 'ANALOGY':
      return pickL(locale, WOW_BADGE_LABELS_EN.ANALOGY, '★ 神类比！');
    case 'REBUTTAL':
      return pickL(locale, WOW_BADGE_LABELS_EN.REBUTTAL, '★ 犀利反驳！');
    case 'HUMOR':
      return pickL(locale, WOW_BADGE_LABELS_EN.HUMOR, '★ 幽默暴击！');
    case 'INSIGHT':
      return pickL(locale, WOW_BADGE_LABELS_EN.INSIGHT, '★ 灵魂洞察！');
    case 'STORY':
      return pickL(locale, WOW_BADGE_LABELS_EN.STORY, '★ 绝妙故事！');
    default:
      return pickL(locale, '★ Wow Burst!', '★ 言灵爆发！');
  }
}

interface WowStrikeState {
  age: number;
  duration: number;
  heroX: number;
  heroY: number;
  quoteSprite: Sprite;
  badgeSprite: Sprite;
  quoteBaseScale: number;
  blastsTriggered: number;
  blastPositions: Array<{ x: number; y: number; time: number }>;
}

const MAX_PARTICLES = 450;

export class FxSystem {
  private readonly assets: AssetLoader;
  private readonly glyphs: PixelGlyphCache;
  private readonly fxLayer: Container;
  private readonly overlayLayer: Container;
  private locale: LocaleCode = 'en-US';

  private readonly diveLaneGfx: Graphics;
  private readonly particleGfx: Graphics;
  private readonly ringGfx: Graphics;
  private readonly tornadoGfx: Graphics;
  private readonly spectacleRoot: Container;
  private readonly spectacleGfx: Graphics;
  private readonly wowOverlayRoot: Container;
  private readonly wowBarsGfx: Graphics;
  private readonly wowRingsGfx: Graphics;

  private readonly particles: PixelParticle[] = [];
  private readonly chargeMotes: ChargeInwardMote[] = [];
  private readonly iceCrystals: DriftingIceCrystal[] = [];
  private readonly spriteBursts: SpriteBurstFx[] = [];
  private readonly sonicRings: SonicRingFx[] = [];
  private readonly chargeBurstRings: ChargeBurstRingFx[] = [];
  private readonly jaggedArcs: JaggedArcFx[] = [];
  private readonly pixelBeams: PixelBeamFx[] = [];
  private readonly skyfallArrows: SkyfallArrowFx[] = [];
  private readonly damagePopups: DamagePopup[] = [];
  private readonly healPopups: HealPopup[] = [];
  private readonly impactWords: ImpactWordPopup[] = [];
  private readonly floatingBanners: FloatingBannerPopup[] = [];
  private readonly energyFloats: EnergyFloatPopup[] = [];
  private readonly frostWaves: FrostWaveState[] = [];
  private readonly overloadColumns: OverloadColumnState[] = [];
  private readonly speechlessWaves: SpeechlessWaveState[] = [];
  private readonly wordStackTracker = new Map<
    string,
    { slot: number; expiresAt: number }
  >();

  private activeWow: WowStrikeState | null = null;
  private activeMeteor: MeteorAcornStrikeState | null = null;
  private topBanner: TopCinemaBanner | null = null;
  private lastStubbornTagTime = -99;
  private internalTime = 0;

  constructor(
    assets: AssetLoader,
    glyphs: PixelGlyphCache,
    fxLayer: Container,
    overlayLayer: Container
  ) {
    this.assets = assets;
    this.glyphs = glyphs;
    this.fxLayer = fxLayer;
    this.overlayLayer = overlayLayer;

    this.diveLaneGfx = new Graphics();
    this.particleGfx = new Graphics();
    this.ringGfx = new Graphics();
    this.tornadoGfx = new Graphics();
    this.fxLayer.addChild(this.diveLaneGfx);
    this.fxLayer.addChild(this.ringGfx);
    this.fxLayer.addChild(this.tornadoGfx);
    this.fxLayer.addChild(this.particleGfx);

    this.spectacleRoot = new Container();
    this.spectacleGfx = new Graphics();
    this.spectacleRoot.addChild(this.spectacleGfx);
    this.overlayLayer.addChild(this.spectacleRoot);

    this.wowOverlayRoot = new Container();
    this.wowBarsGfx = new Graphics();
    this.wowRingsGfx = new Graphics();
    this.wowOverlayRoot.addChild(this.wowRingsGfx);
    this.wowOverlayRoot.addChild(this.wowBarsGfx);
    this.overlayLayer.addChild(this.wowOverlayRoot);
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
  }

  getLocale(): LocaleCode {
    return this.locale;
  }

  getParticleCount(): number {
    return (
      this.particles.length +
      this.chargeMotes.length +
      this.iceCrystals.length +
      this.spriteBursts.length +
      this.impactWords.length +
      this.damagePopups.length +
      this.floatingBanners.length +
      this.energyFloats.length
    );
  }

  private pushParticle(p: PixelParticle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  spawnSparks(
    x: number,
    y: number,
    colors: readonly string[],
    count: number,
    speedScale = 1
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (32 + Math.random() * 88) * speedScale;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        gravity: 165,
        color: hexToNumber(colors[i % colors.length] ?? '#FFF8E7'),
        size: Math.random() > 0.55 ? 3 : 2,
        age: 0,
        maxAge: 0.22 + Math.random() * 0.2,
      });
    }
  }

  spawnTrailSpark(x: number, y: number, colorHex: string): void {
    this.pushParticle({
      x: x + (Math.random() - 0.5) * 3,
      y: y + (Math.random() - 0.5) * 3,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 18,
      gravity: 10,
      color: hexToNumber(colorHex),
      size: 2,
      age: 0,
      maxAge: 0.14 + Math.random() * 0.08,
    });
  }

  spawnFootDust(x: number, y: number): void {
    for (let i = 0; i < 2; i++) {
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 18,
        vy: -8 - Math.random() * 14,
        gravity: 25,
        color: i === 0 ? 0xb8946a : 0xdfc9a4,
        size: 2,
        age: 0,
        maxAge: 0.2 + Math.random() * 0.1,
      });
    }
  }

  spawnWoodChips(x: number, y: number): void {
    this.spawnSparks(x, y, ['#8A6244', '#C2973F', '#DFC9A4'], 8, 1.05);
  }

  spawnStrawParticles(x: number, y: number): void {
    this.spawnSparks(x, y, ['#E8C877', '#C2973F', '#7A5A2A'], 9, 1.1);
  }

  spawnFeatherBurst(x: number, y: number, golden: boolean): void {
    const colors = golden
      ? ['#FFD166', '#FFF8E7', '#F5A84A']
      : ['#E39256', '#FFF1B8', '#B25A2E'];
    this.spawnSparks(x, y, colors, golden ? 8 : 4, golden ? 1.1 : 0.75);
  }

  spawnDeathBurst(
    x: number,
    y: number,
    sparkColors: readonly [string, string],
    size: number
  ): void {
    const count = size >= 40 ? 22 : 14;
    const palette = [sparkColors[0], sparkColors[1], '#FFF8E7', '#FFD166'];
    this.spawnSparks(x, y, palette, count, size >= 40 ? 1.35 : 1.05);
  }

  spawnStarburst(x: number, y: number, scale = 1): void {
    const sp = new Sprite(this.assets.get('fx/starburst_fx'));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y));
    sp.scale.set(0.55 * scale, 0.55 * scale);
    this.fxLayer.addChild(sp);
    this.spriteBursts.push({
      sprite: sp,
      age: 0,
      maxAge: 0.26,
      startScaleX: 0.55 * scale,
      startScaleY: 0.55 * scale,
      endScaleX: 1.4 * scale,
      endScaleY: 1.4 * scale,
      spin: 2.5,
    });
  }

  spawnShockwaveSlam(x: number, y: number, scale = 1): void {
    const sp = new Sprite(this.assets.get('fx/shockwave_slam'));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y));
    sp.scale.set(0.6 * scale, 0.6 * scale);
    this.fxLayer.addChild(sp);
    this.spriteBursts.push({
      sprite: sp,
      age: 0,
      maxAge: 0.34,
      startScaleX: 0.6 * scale,
      startScaleY: 0.6 * scale,
      endScaleX: 1.55 * scale,
      endScaleY: 1.55 * scale,
      spin: 0,
    });
  }

  spawnSporeRing(x: number, y: number, scale = 1): void {
    const sp = new Sprite(this.assets.get('fx/spore_ring'));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y));
    sp.scale.set(0.5 * scale, 0.5 * scale);
    this.fxLayer.addChild(sp);
    this.spriteBursts.push({
      sprite: sp,
      age: 0,
      maxAge: 0.36,
      startScaleX: 0.5 * scale,
      startScaleY: 0.5 * scale,
      endScaleX: 1.45 * scale,
      endScaleY: 1.45 * scale,
      spin: 1.2,
    });
    this.spawnSparks(x, y, ['#E07A8E', '#F7B3BE', '#C9A2E0'], 8, 0.85);
  }

  spawnKnightMeleeSlash(
    x: number,
    y: number,
    aimAngle: number,
    tier: WeaponTier,
    swingDir: 1 | -1,
    customTexKey?: string,
    scaleMult = 1
  ): void {
    const texKey =
      customTexKey ??
      (tier === 5
        ? 'fx/slash_lv5'
        : tier === 3
          ? 'fx/slash_crit'
          : 'fx/slash_arc');
    const sp = new Sprite(this.assets.get(texKey));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y));
    sp.rotation = aimAngle;
    const base = (tier === 5 ? 1.25 : 1.0) * scaleMult;
    sp.scale.set(base, swingDir * base);
    this.fxLayer.addChild(sp);
    this.spriteBursts.push({
      sprite: sp,
      age: 0,
      maxAge: 0.17,
      startScaleX: base,
      startScaleY: swingDir * base,
      endScaleX: base * 1.22,
      endScaleY: swingDir * base * 1.15,
      spin: 0,
    });
  }

  /** V1.1-P4: Generic weapon sprite burst (frost/aurora/genesis/explosion/skyfall/rune ring) */
  spawnWeaponBurstSprite(
    texKey: string,
    x: number,
    y: number,
    opts?: {
      startScale?: number;
      endScale?: number;
      maxAge?: number;
      spin?: number;
      rotation?: number;
      tint?: number;
    }
  ): void {
    const sp = new Sprite(this.assets.get(texKey));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y));
    const s0 = opts?.startScale ?? 0.65;
    const s1 = opts?.endScale ?? 1.45;
    sp.scale.set(s0, s0);
    if (opts?.rotation !== undefined) {
      sp.rotation = opts.rotation;
    }
    if (opts?.tint !== undefined) {
      sp.tint = opts.tint;
    }
    this.fxLayer.addChild(sp);
    this.spriteBursts.push({
      sprite: sp,
      age: 0,
      maxAge: opts?.maxAge ?? 0.3,
      startScaleX: s0,
      startScaleY: s0,
      endScaleX: s1,
      endScaleY: s1,
      spin: opts?.spin ?? 0,
    });
  }

  /** V1.1-P4: Pixel jagged lightning chain / void astral arc between points */
  spawnLightningChain(
    points: ReadonlyArray<{ x: number; y: number }>,
    outerHex = '#A9D8EC',
    coreHex = '#FFF8E7',
    width = 3
  ): void {
    if (points.length < 2) return;
    const jagged: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / dist;
      const perpY = dx / dist;
      const segs = Math.max(3, Math.min(7, Math.round(dist / 16)));
      if (i === 0) jagged.push({ x: a.x, y: a.y });
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        const jitter = (Math.random() - 0.5) * 14;
        jagged.push({
          x: Math.round(a.x + dx * t + perpX * jitter),
          y: Math.round(a.y + dy * t + perpY * jitter),
        });
      }
      jagged.push({ x: Math.round(b.x), y: Math.round(b.y) });
    }
    this.jaggedArcs.push({
      points: jagged,
      outerColor: hexToNumber(outerHex),
      coreColor: hexToNumber(coreHex),
      width,
      age: 0,
      maxAge: 0.2,
    });
  }

  /** V1.1-P4: Crisp multi-layer pixel laser / aurora prism ray */
  spawnPixelBeam(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    opts?: {
      outerHex?: string;
      coreHex?: string;
      width?: number;
      maxAge?: number;
      sonicRings?: boolean;
    }
  ): void {
    this.pixelBeams.push({
      x1,
      y1,
      x2,
      y2,
      outerColor: hexToNumber(opts?.outerHex ?? '#FFD166'),
      coreColor: hexToNumber(opts?.coreHex ?? '#FFF8E7'),
      width: opts?.width ?? 6,
      sonicRings: Boolean(opts?.sonicRings),
      age: 0,
      maxAge: opts?.maxAge ?? 0.24,
    });
  }

  /** V1.1-P4: Overhead pixel thunder pillar strike (Storm Scepter) */
  spawnThunderPillar(x: number, y: number, scale = 1): void {
    this.spawnLightningChain(
      [
        { x: x + (Math.random() - 0.5) * 12, y: Math.max(0, y - 160) },
        { x, y },
      ],
      '#93BCE6',
      '#FFF8E7',
      4
    );
    this.spawnWeaponBurstSprite('fx/pillar_thunder', x, y - 14, {
      startScale: 0.9 * scale,
      endScale: 1.25 * scale,
      maxAge: 0.24,
    });
    this.spawnShockwaveSlam(x, y + 4, 0.85 * scale);
    this.spawnSparks(x, y - 6, ['#A9D8EC', '#FFF8E7', '#FFD166'], 10, 1.15);
  }

  /** V1.1-P4: Spinning golden genesis rune circle (Genesis Codex) */
  spawnGenesisRuneCircle(x: number, y: number, scale = 1): void {
    this.spawnWeaponBurstSprite('fx/ult_rune_ring', x, y, {
      startScale: 0.85 * scale,
      endScale: 1.45 * scale,
      maxAge: 0.56,
      spin: 3.4,
      tint: 0xffd166,
    });
  }

  /** V1.1-P4: Falling diagonal divine light arrow (Skyfall Divine Bow) */
  spawnSkyfallArrow(targetX: number, targetY: number, scale = 1): void {
    this.skyfallArrows.push({
      startX: targetX - 38,
      startY: Math.max(0, targetY - 120),
      targetX,
      targetY,
      age: 0,
      duration: 0.16,
    });
    this.spawnWeaponBurstSprite('fx/burst_skyfall', targetX, targetY - 6, {
      startScale: 0.65 * scale,
      endScale: 1.35 * scale,
      maxAge: 0.26,
    });
    this.spawnSparks(
      targetX,
      targetY - 4,
      ['#FFD166', '#FFF8E7', '#F5A84A'],
      6,
      0.95
    );
  }

  spawnParrotSonicRing(x: number, y: number, facing: 1 | -1): void {
    this.sonicRings.push({
      x,
      y,
      facing,
      age: 0,
      maxAge: 0.24,
    });
  }

  /**
   * Stage 2: Spawns glowing pixel motes at radius 36-58px around the hero that
   * accelerate inward toward (heroX, heroY - 14) during FOCUS_CHARGING.
   */
  spawnChargeInwardParticle(
    heroX: number,
    heroY: number,
    progress: number
  ): void {
    const clampedProgress = Math.max(0, Math.min(1, progress));
    const palette =
      clampedProgress > 0.45
        ? ['#FFD166', '#FFF1B8', '#FFD166', '#A9D8EC']
        : ['#A9D8EC', '#FFF1B8', '#FFD166'];
    const count = clampedProgress > 0.55 ? 2 : 1;

    for (let i = 0; i < count; i++) {
      if (this.chargeMotes.length >= 96) {
        this.chargeMotes.shift();
      }
      const hex = palette[Math.floor(Math.random() * palette.length)] ?? '#FFD166';
      this.chargeMotes.push({
        targetX: heroX,
        targetY: heroY - 14,
        startAngle: Math.random() * Math.PI * 2,
        startRadius: 36 + Math.random() * 22,
        swirlDir: Math.random() > 0.5 ? 1 : -1,
        color: hexToNumber(hex),
        size: clampedProgress > 0.5 && Math.random() > 0.5 ? 3 : 2,
        age: 0,
        maxAge: 0.085 + Math.random() * 0.035,
      });
    }
  }

  /**
   * Stage 2: Expanding golden pixel shockwave ring + 24 radial gold sparks + starburst_fx
   * when releasing a charged Breathless Chant utterance.
   */
  triggerChargeBurstRing(
    heroX: number,
    heroY: number,
    chargeSec: number
  ): void {
    const centerY = heroY - 14;
    const clampedSec = Math.max(0.5, Math.min(12, chargeSec));

    this.chargeBurstRings.push({
      x: heroX,
      y: centerY,
      maxRadius: 84 + clampedSec * 5.5,
      age: 0,
      maxAge: 0.42,
    });

    // 24 radial gold sparks bursting outward
    const sparkPalette = ['#FFD166', '#FFF8E7', '#FFF1B8', '#F5A84A'];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      const spd = 72 + Math.random() * 88;
      this.pushParticle({
        x: heroX,
        y: centerY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 12,
        gravity: 95,
        color: hexToNumber(sparkPalette[i % sparkPalette.length]),
        size: i % 3 === 0 ? 3 : 2,
        age: 0,
        maxAge: 0.28 + Math.random() * 0.18,
      });
    }

    this.spawnStarburst(heroX, centerY, 1.35 + clampedSec * 0.035);
  }

  /**
   * 150ms per-monster merged floating damage numbers (1.35x gold bounce on crit).
   */
  spawnDamageNumber(
    monsterId: string,
    x: number,
    y: number,
    damage: number,
    isCrit: boolean
  ): void {
    const rounded = Math.max(1, Math.round(damage));

    // Merge into an existing popup for this monster within 150ms
    const existing = this.damagePopups.find(
      (p) =>
        p.monsterId === monsterId &&
        p.mergeAge <= ENGINE_CONSTANTS.DAMAGE_MERGE_WINDOW_SEC
    );

    if (existing) {
      existing.damage += rounded;
      existing.isCrit = existing.isCrit || isCrit;
      existing.age = Math.min(existing.age, 0.08);
      existing.mergeAge = 0;
      const label = existing.isCrit
        ? `${existing.damage}!`
        : `${existing.damage}`;
      existing.sprite.texture = this.glyphs.getGlyphTexture(label, {
        size: existing.isCrit ? 12 : 8,
        fillHex: existing.isCrit ? '#FFD166' : '#FFF8E7',
        outlineHex: '#3B2621',
        bold: existing.isCrit,
      });
      return;
    }

    const label = isCrit ? `${rounded}!` : `${rounded}`;
    const tex = this.glyphs.getGlyphTexture(label, {
      size: isCrit ? 12 : 8,
      fillHex: isCrit ? '#FFD166' : '#FFF8E7',
      outlineHex: '#3B2621',
      bold: isCrit,
    });
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const jx = x + (Math.random() - 0.5) * 10;
    const jy = y - 2;
    sp.position.set(Math.round(jx), Math.round(jy));
    this.fxLayer.addChild(sp);

    this.damagePopups.push({
      monsterId,
      sprite: sp,
      damage: rounded,
      isCrit,
      x: jx,
      y: jy,
      age: 0,
      maxAge: isCrit ? 0.65 : 0.52,
      mergeAge: 0,
    });
  }

  spawnHealNumber(x: number, y: number, amount: number): void {
    const tex = this.glyphs.getGlyphTexture(`+${amount} HP`, {
      size: 8,
      fillHex: '#B5CF6A',
      outlineHex: '#3B2621',
      bold: true,
    });
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y - 26));
    this.fxLayer.addChild(sp);
    this.healPopups.push({
      sprite: sp,
      x,
      y: y - 26,
      age: 0,
      maxAge: 0.75,
    });
  }

  /**
   * Stage 4: Glowing vine-energy float popup (`#B5CF6A` / `#FFD166`), e.g. `+8 破防！` or `+15 妙语！`.
   */
  spawnEnergyFloat(x: number, y: number, amount: number, label?: string): void {
    const safeAmt = Math.max(0, Math.round(amount));
    if (safeAmt <= 0 && !label) return;
    const text = label
      ? label.startsWith('+')
        ? label
        : `+${safeAmt} ${label}`
      : pickL(this.locale, `+${safeAmt} Pts`, `+${safeAmt} 藤蔓`);

    const isMajor = safeAmt >= 10;
    const tex = this.glyphs.getGlyphTexture(text, {
      size: isMajor ? 12 : 8,
      fillHex: isMajor ? '#FFD166' : '#B5CF6A',
      outlineHex: '#3B2621',
      bold: true,
    });
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const sx = Math.max(
      42,
      Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 42, x + (Math.random() - 0.5) * 10)
    );
    const sy = Math.max(26, y - 8);
    sp.position.set(Math.round(sx), Math.round(sy));
    sp.scale.set(0.7, 0.7);
    this.fxLayer.addChild(sp);

    this.energyFloats.push({
      sprite: sp,
      x: sx,
      y: sy,
      age: 0,
      maxAge: isMajor ? 1.0 : 0.82,
    });
  }

  /**
   * Stage 4: Renders crisp flashing crimson `#D9584E` / `#F08A6E` stepped pixel
   * warning strip on the arena floor during Owl King's 0.8s dive telegraph.
   */
  renderBossDiveLane(
    lane: {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      progress: number;
    } | null
  ): void {
    const g = this.diveLaneGfx;
    g.clear();
    if (!lane) return;

    const dx = lane.x2 - lane.x1;
    const dy = lane.y2 - lane.y1;
    const len = Math.hypot(dx, dy);
    if (len < 4) return;

    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    const flash = 0.5 + 0.5 * Math.sin(this.internalTime * 28);
    const fillAlpha = 0.24 + lane.progress * 0.24 + flash * 0.14;
    const halfW = 13;

    // Stepped pixel crimson warning corridor built from crisp 6px blocks along lane
    const steps = Math.max(4, Math.floor(len / 6));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = lane.x1 + dx * t;
      const cy = lane.y1 + dy * t;
      const isLead = t <= lane.progress;
      const col = isLead ? 0xd9584e : 0xf08a6e;
      const alpha = isLead ? fillAlpha : fillAlpha * 0.6;

      // Center strip pixel block
      g.rect(Math.round(cx - 4), Math.round(cy - 4), 8, 8).fill({
        color: col,
        alpha,
      });
      // Outer corridor edges
      g.rect(
        Math.round(cx + px * halfW - 2),
        Math.round(cy + py * halfW - 2),
        4,
        4
      ).fill({ color: 0xf08a6e, alpha: 0.72 + flash * 0.22 });
      g.rect(
        Math.round(cx - px * halfW - 2),
        Math.round(cy - py * halfW - 2),
        4,
        4
      ).fill({ color: 0xf08a6e, alpha: 0.72 + flash * 0.22 });

      // Animated golden directional chevron pips marching along the lane
      if (i % 4 === Math.floor(this.internalTime * 16) % 4) {
        g.rect(Math.round(cx - 2), Math.round(cy - 2), 4, 4).fill({
          color: 0xffd166,
          alpha: 0.9,
        });
      }
    }

    // Target impact crosshair diamond at (x2, y2)
    const tx = Math.round(lane.x2);
    const ty = Math.round(lane.y2);
    g.rect(tx - 10, ty - 2, 20, 4).fill({ color: 0xd9584e, alpha: 0.85 });
    g.rect(tx - 2, ty - 10, 4, 20).fill({ color: 0xd9584e, alpha: 0.85 });
    g.rect(tx - 4, ty - 4, 8, 8).fill({
      color: flash > 0.5 ? 0xffd166 : 0xfff8e7,
      alpha: 0.9,
    });
  }

  /**
   * CR-010 Impact Head Words:
   * Pops the meaningful converted word directly ABOVE the struck monster's head!
   * - Elastic pop-in (0.6 -> 1.25 -> 1.0)
   * - Vertical slot stagger per monster so rapid hits stack cleanly
   * - Readable hang (~0.45s), then floats up and shatters into 2x2 pixel blocks
   */
  /**
   * V1.2: All combat word text moved to the Right-Side CombatFeedRail so the
   * 640x360 battlefield stays 100% clear; emits crisp accent sparks on impact.
   */
  spawnImpactWord(
    x: number,
    y: number,
    word: string,
    golden: boolean,
    accentHex = '#FFF8E7',
    monsterId?: string
  ): void {
    void word;
    void monsterId;
    this.spawnSparks(
      x,
      y - 10,
      golden ? ['#FFD166', '#FFF1B8', accentHex] : [accentHex, '#FFF8E7'],
      golden ? 6 : 3,
      golden ? 1.05 : 0.75
    );
  }

  private _unusedImpactWordLegacy(
    x: number,
    y: number,
    word: string,
    golden: boolean,
    accentHex = '#FFF8E7',
    monsterId?: string
  ): void {
    const trimmed = word.trim();
    if (!trimmed) return;

    let slot = 0;
    if (monsterId) {
      const prev = this.wordStackTracker.get(monsterId);
      if (prev && prev.expiresAt > this.internalTime) {
        slot = (prev.slot + 1) % 4;
      }
      this.wordStackTracker.set(monsterId, {
        slot,
        expiresAt: this.internalTime + 0.55,
      });
    }

    const tex = this.glyphs.getGlyphTexture(trimmed, {
      size: 12,
      fillHex: golden ? '#FFD166' : '#FFF8E7',
      outlineHex: '#3B2621',
      bold: golden,
    });

    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 1.0);
    const staggerX = slot % 2 === 0 ? (slot === 0 ? 0 : 7) : -7;
    const baseX = Math.max(
      24,
      Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 24, x + staggerX)
    );
    const baseY = Math.max(24, y - 6 - slot * 14);
    sp.position.set(Math.round(baseX), Math.round(baseY));
    sp.scale.set(0.6, 0.6);
    this.fxLayer.addChild(sp);

    this.impactWords.push({
      sprite: sp,
      x: baseX,
      y: baseY,
      age: 0,
      maxAge: 0.85,
      shattered: false,
      golden,
      accentColor: hexToNumber(golden ? '#FFD166' : accentHex),
    });
  }

  /**
   * CR-010 Full-Screen Wow Ultimate Strike:
   * - Dramatic dark-gold focus bars across top & bottom
   * - Expanding radial golden/crimson shockwave rings across the 640x360 arena
   * - 6 staggered meteor/starburst blast columns sweeping the octagonal deck
   * - COLOSSAL centered pixel quote (size 16 scaled 2x nearest) + gold/blossom confetti
   */
  triggerWowScreenStrike(
    quote: string,
    wowType: WowCategory,
    heroX: number,
    heroY: number
  ): void {
    this.clearWowOverlay();

    const cleanQuote =
      quote.trim().slice(0, 22) ||
      pickL(
        this.locale,
        'Speak to strike — every sharp line blazes!',
        '开口即开火，妙语震慑全场！'
      );
    const framedQuote = pickL(
      this.locale,
      `"${cleanQuote}"`,
      `「${cleanQuote}」`
    );
    const badgeLabel = getWowBadgeLabel(wowType, this.locale);

    const quoteTex = this.glyphs.getGlyphTexture(framedQuote, {
      size: 16,
      fillHex: '#FFD166',
      outlineHex: '#3B2621',
      bold: true,
    });
    const quoteSprite = new Sprite(quoteTex);
    quoteSprite.anchor.set(0.5, 0.5);
    quoteSprite.position.set(
      ENGINE_CONSTANTS.LOGICAL_WIDTH / 2,
      ENGINE_CONSTANTS.LOGICAL_HEIGHT / 2 - 14
    );

    // Target 2x nearest scale for colossal pixel readability, fitting inside 592px width
    const targetScale =
      quoteTex.width * 2 <= 592
        ? 2
        : Math.max(1, Math.min(1.5, 592 / Math.max(1, quoteTex.width)));
    quoteSprite.scale.set(targetScale * 1.6, targetScale * 1.6);

    const badgeTex = this.glyphs.getGlyphTexture(badgeLabel, {
      size: 12,
      fillHex: '#FFF8E7',
      outlineHex: '#3B2621',
      bold: true,
    });
    const badgeSprite = new Sprite(badgeTex);
    badgeSprite.anchor.set(0.5, 0.5);
    badgeSprite.position.set(
      ENGINE_CONSTANTS.LOGICAL_WIDTH / 2,
      ENGINE_CONSTANTS.LOGICAL_HEIGHT / 2 - 44
    );

    // V1.2: Keep epic Wow shockwaves & blasts on canvas, route quote/badge text to Right-Side CombatFeedRail
    quoteSprite.visible = false;
    badgeSprite.visible = false;
    this.wowOverlayRoot.addChild(quoteSprite);
    this.wowOverlayRoot.addChild(badgeSprite);

    // 6 staggered meteor/starburst blast pillars across the octagonal platform
    const blastPositions = [
      { x: 215, y: 175, time: 0.04 },
      { x: 425, y: 175, time: 0.1 },
      { x: 320, y: 155, time: 0.16 },
      { x: 245, y: 245, time: 0.22 },
      { x: 395, y: 245, time: 0.28 },
      { x: 320, y: 215, time: 0.34 },
    ];

    this.activeWow = {
      age: 0,
      duration: 1.85,
      heroX,
      heroY,
      quoteSprite,
      badgeSprite,
      quoteBaseScale: targetScale,
      blastsTriggered: 0,
      blastPositions,
    };

    // Immediate celebratory confetti burst around center and hero
    this.spawnSparks(
      heroX,
      heroY - 16,
      ['#FFD166', '#FFF8E7', '#E07A8E', '#F7B3BE'],
      28,
      1.75
    );
    this.spawnSparks(
      ENGINE_CONSTANTS.LOGICAL_WIDTH / 2,
      ENGINE_CONSTANTS.LOGICAL_HEIGHT / 2 - 14,
      ['#FFD166', '#FFF1B8', '#E07A8E', '#F5A84A'],
      32,
      1.6
    );
  }

  /**
   * Stage 3: Pops crisp warm-gray/wood sparks + tiny `嘴硬` pixel tag above a
   * stubborn monster hit (throttled cleanly so rapid hits stay readable).
   */
  spawnStubbornTag(x: number, y: number): void {
    this.spawnSparks(
      x,
      y - 10,
      ['#CFC4AE', '#8A6244', '#DFC9A4', '#B8946A'],
      6,
      0.75
    );

    if (this.internalTime - this.lastStubbornTagTime < 0.36) {
      return;
    }
    this.lastStubbornTagTime = this.internalTime;

    const tex = this.glyphs.getGlyphTexture(
      pickL(this.locale, 'Stubborn!', '嘴硬'),
      {
        size: 8,
        fillHex: '#DFC9A4',
        outlineHex: '#3B2621',
        bold: true,
      }
    );
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const sx = Math.max(
      24,
      Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 24, x + (Math.random() - 0.5) * 10)
    );
    const sy = Math.max(24, y - 22);
    sp.position.set(Math.round(sx), Math.round(sy));
    sp.scale.set(0.85, 0.85);
    this.fxLayer.addChild(sp);

    this.floatingBanners.push({
      sprite: sp,
      x: sx,
      y: sy,
      age: 0,
      maxAge: 0.56,
      isBreak: false,
    });
  }

  /**
   * Stage 3: Pops bold golden `破防！` pixel text + celebratory `#FFD166` /
   * `#FFF8E7` / `#F7B3BE` spark burst when a monster's bubble is shattered.
   */
  spawnDefenseBreakBanner(x: number, y: number): void {
    this.spawnSparks(
      x,
      y - 14,
      ['#FFD166', '#FFF8E7', '#F7B3BE', '#F5A84A'],
      24,
      1.35
    );
    this.spawnStarburst(x, y - 14, 1.25);

    this.chargeBurstRings.push({
      x,
      y: y - 14,
      maxRadius: 48,
      age: 0,
      maxAge: 0.32,
    });

    const tex = this.glyphs.getGlyphTexture(
      pickL(this.locale, 'Guard Break!', '破防！'),
      {
        size: 16,
        fillHex: '#FFD166',
        outlineHex: '#3B2621',
        bold: true,
      }
    );
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    const sx = Math.max(
      36,
      Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 36, x)
    );
    const sy = Math.max(36, y - 30);
    sp.position.set(Math.round(sx), Math.round(sy));
    sp.scale.set(0.6, 0.6);
    this.fxLayer.addChild(sp);

    this.floatingBanners.push({
      sprite: sp,
      x: sx,
      y: sy,
      age: 0,
      maxAge: 0.95,
      isBreak: true,
    });
  }

  /**
   * Stage 3: Logic Meteor (逻辑陨石 · 巨型橡果) full-screen spectacle!
   * Red/gold target reticle at arena center -> colossal pixel acorn engraved
   * with player's quote slams diagonally from top-right -> massive shockwave &
   * leaf/bark/gold explosion + top cinema attribution banner.
   */
  triggerMeteorAcornStrike(quote: string, legendary: boolean): void {
    this.clearMeteorStrike();

    const cleanQuote =
      quote.trim().slice(0, 14) ||
      pickL(this.locale, 'Logic Meteor', '逻辑陨石');
    const badge = legendary
      ? pickL(this.locale, '★ LEGEND · Logic Meteor', '★ 传说 · 逻辑陨石')
      : pickL(this.locale, '★ Logic Meteor', '★ 逻辑陨石');
    this.spawnTopCinemaBanner(
      badge,
      cleanQuote,
      legendary ? 0xe07a8e : 0xffd166,
      legendary,
      1.85
    );

    const acornRoot = this.buildColossalPixelAcorn(cleanQuote, legendary);
    const startX = 560;
    const startY = -56;
    acornRoot.position.set(startX, startY);
    acornRoot.rotation = -0.35;
    this.spectacleRoot.addChild(acornRoot);

    this.activeMeteor = {
      age: 0,
      impactTime: 0.34,
      duration: 1.75,
      startX,
      startY,
      targetX: ENGINE_CONSTANTS.LOGICAL_WIDTH / 2,
      targetY: 198,
      legendary,
      impacted: false,
      trailAccum: 0,
      acornRoot,
    };
  }

  /**
   * Stage 3: Frost Dew Freeze (降维打击 · 霜露冻结) spectacle!
   * Concentric stepped ice-blue shockwaves sweeping entire 640x360 arena +
   * drifting ice crystal squares + top cinema banner.
   */
  triggerFrostWave(
    heroX: number,
    heroY: number,
    quote: string,
    legendary: boolean
  ): void {
    const cleanQuote =
      quote.trim().slice(0, 16) || pickL(this.locale, 'Frost Dew', '降维打击');
    const badge = legendary
      ? pickL(this.locale, '❄ LEGEND · Frost Dew', '❄ 传说 · 降维打击')
      : pickL(this.locale, '❄ Frost Dew', '❄ 降维打击');
    this.spawnTopCinemaBanner(badge, cleanQuote, 0xa9d8ec, legendary, 1.65);

    this.frostWaves.push({
      x: heroX,
      y: heroY - 12,
      age: 0,
      duration: 1.15,
      legendary,
    });

    // Immediate icy crystal burst around hero
    this.spawnSparks(
      heroX,
      heroY - 14,
      ['#E4F6FA', '#A9D8EC', '#5F94B8', '#FFF8E7'],
      22,
      1.45
    );

    // Drifting ice crystal squares scattered across the entire 640x360 arena
    const iceColors = [0xe4f6fa, 0xa9d8ec, 0x5f94b8];
    const crystalCount = legendary ? 52 : 38;
    for (let i = 0; i < crystalCount; i++) {
      if (this.iceCrystals.length >= 96) {
        this.iceCrystals.shift();
      }
      this.iceCrystals.push({
        x: 14 + Math.random() * (ENGINE_CONSTANTS.LOGICAL_WIDTH - 28),
        y: 16 + Math.random() * (ENGINE_CONSTANTS.LOGICAL_HEIGHT - 56),
        vx: (Math.random() - 0.5) * 18,
        vy: 14 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2,
        size: i % 4 === 0 ? 4 : i % 2 === 0 ? 3 : 2,
        color: iceColors[i % iceColors.length],
        age: 0,
        maxAge: 1.4 + Math.random() * 1.1,
      });
    }
  }

  /**
   * Stage 3: Inspiration Overload (灵感过载 Buff) spectacle!
   * Vertical golden light pillar shooting skyward from hero + rising golden
   * rune motes + top cinema banner.
   */
  triggerOverloadColumn(
    heroX: number,
    heroY: number,
    quote: string,
    legendary: boolean
  ): void {
    const cleanQuote =
      quote.trim().slice(0, 16) || pickL(this.locale, 'Overload', '灵感过载');
    const badge = legendary
      ? pickL(this.locale, '⚡ LEGEND · Overload', '⚡ 传说 · 灵感过载')
      : pickL(this.locale, '⚡ Overload', '⚡ 灵感过载');
    this.spawnTopCinemaBanner(badge, cleanQuote, 0xffd166, legendary, 1.55);

    this.overloadColumns.push({
      x: heroX,
      y: heroY + 2,
      age: 0,
      duration: 1.45,
      legendary,
      moteAccum: 0,
    });

    // Immediate upward burst of golden rune motes
    const colors = ['#FFD166', '#FFF1B8', '#FFF8E7', '#F5A84A'];
    for (let i = 0; i < 24; i++) {
      this.pushParticle({
        x: heroX + (Math.random() - 0.5) * 34,
        y: heroY - Math.random() * 24,
        vx: (Math.random() - 0.5) * 26,
        vy: -75 - Math.random() * 95,
        gravity: -28,
        color: hexToNumber(colors[i % colors.length]),
        size: i % 3 === 0 ? 3 : 2,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.45,
      });
    }
    this.spawnStarburst(heroX, heroY - 16, legendary ? 1.65 : 1.35);
  }

  /**
   * Stage 3: Speechless (哑口无言 Debuff) spectacle!
   * Deep dusk-violet/teal intimidation sonic ring expanding across arena +
   * top cinema banner.
   */
  triggerSpeechlessWave(
    heroX: number,
    heroY: number,
    quote: string,
    legendary: boolean
  ): void {
    const cleanQuote =
      quote.trim().slice(0, 16) ||
      pickL(this.locale, 'Speechless', '哑口无言');
    const badge = legendary
      ? pickL(this.locale, '💬 LEGEND · Speechless', '💬 传说 · 哑口无言')
      : pickL(this.locale, '💬 Speechless', '💬 哑口无言');
    this.spawnTopCinemaBanner(badge, cleanQuote, 0x9be0d8, legendary, 1.5);

    this.speechlessWaves.push({
      x: heroX,
      y: heroY - 12,
      age: 0,
      duration: 1.15,
      legendary,
    });

    this.spawnSparks(
      heroX,
      heroY - 14,
      ['#7A5A8E', '#C9A2E0', '#4FAFAE', '#9BE0D8'],
      22,
      1.35
    );
  }

  /**
   * Stage 3: Renders 3 swirling emerald-gold pixel leaf-text whirlwinds
   * orbiting the hero during Word Storm (言灵风暴). Clears cleanly when empty.
   */
  renderWordStormTornados(
    tornados: ReadonlyArray<{ x: number; y: number; phase: number }>
  ): void {
    const g = this.tornadoGfx;
    g.clear();
    if (tornados.length === 0) return;

    const bandColors = [0x3f6e3a, 0x5c8c3e, 0x86ae4c, 0xb5cf6a, 0xffd166];

    for (let i = 0; i < tornados.length; i++) {
      const t = tornados[i];
      const baseX = Math.round(t.x);
      const baseY = Math.round(t.y);

      // Ground swirl shadow
      g.ellipse(baseX, baseY + 2, 10, 4).fill({ color: 0x1e3a2a, alpha: 0.45 });

      // 7 stacked stepped horizontal pixel funnel ribbons (narrow bottom -> wide top)
      for (let layer = 0; layer < 7; layer++) {
        const yOff = layer * 5;
        const halfW = 4 + Math.floor(layer * 2.2);
        const sway = Math.round(Math.sin(t.phase * 4.5 + layer * 0.95) * (2.5 + layer * 0.4));
        const col = bandColors[(layer + Math.floor(t.phase * 6)) % bandColors.length];

        g.rect(baseX + sway - halfW, baseY - yOff - 3, halfW * 2, 3).fill({
          color: col,
          alpha: 0.86 - layer * 0.04,
        });

        // Bright golden-cream wind core edge highlight
        if (layer % 2 === 1) {
          const hlX =
            baseX +
            sway +
            Math.round(Math.cos(t.phase * 6 + layer) * Math.max(2, halfW - 3));
          g.rect(hlX - 2, baseY - yOff - 3, 4, 2).fill({
            color: 0xfff1b8,
            alpha: 0.9,
          });
        }
      }

      // 5 orbiting leaf & golden rune pixel flecks spiraling around the funnel
      for (let k = 0; k < 5; k++) {
        const ang = t.phase * 5.2 + k * ((Math.PI * 2) / 5);
        const heightFrac = ((k * 0.23 + t.phase * 0.35) % 1 + 1) % 1;
        const rad = 7 + heightFrac * 11;
        const px = Math.round(baseX + Math.cos(ang) * rad);
        const py = Math.round(baseY - 4 - heightFrac * 30 + Math.sin(ang) * 2);
        const fleckCol =
          k % 3 === 0 ? 0xffd166 : k % 2 === 0 ? 0xb5cf6a : 0x5c8c3e;
        g.rect(px, py, k % 3 === 0 ? 3 : 2, 2).fill({
          color: fleckCol,
          alpha: 0.92,
        });
      }
    }
  }

  private buildColossalPixelAcorn(
    quote: string,
    legendary: boolean
  ): Container {
    const root = new Container();
    const g = new Graphics();

    // Chunky pixel-art acorn centered around (0, 0), ~84x92 logical px
    const outline = 0x3b2621;
    const capDark = 0x563a2b;
    const capMid = 0x6e4b36;
    const capLight = 0x8a6244;
    const bodyDark = 0x8a6244;
    const bodyMid = 0xa87f5a;
    const bodyLight = 0xc2973f;
    const bodyHighlight = 0xfff1b8;
    const runeGold = legendary ? 0xffd166 : 0xf5a84a;

    // Fiery comet tail behind upper-right of acorn
    g.rect(14, -60, 26, 10).fill({ color: 0xe07a3a, alpha: 0.55 });
    g.rect(24, -74, 22, 10).fill({ color: 0xf5a84a, alpha: 0.45 });
    g.rect(34, -86, 16, 8).fill({ color: 0xffd166, alpha: 0.35 });

    // Stem
    g.rect(-6, -50, 12, 12).fill({ color: outline });
    g.rect(-4, -48, 8, 8).fill({ color: capDark });
    g.rect(-2, -48, 4, 6).fill({ color: capLight });

    // Chunky stepped acorn cap (outer outline + fill)
    const capRows: readonly (readonly [number, number, number])[] = [
      [-30, -38, 60],
      [-38, -32, 76],
      [-42, -24, 84],
      [-40, -16, 80],
    ];
    for (let i = 0; i < capRows.length; i++) {
      const [rx, ry, rw] = capRows[i];
      g.rect(rx - 2, ry - 2, rw + 4, 12).fill({ color: outline });
    }
    for (let i = 0; i < capRows.length; i++) {
      const [rx, ry, rw] = capRows[i];
      g.rect(rx, ry, rw, 8).fill({ color: i < 2 ? capMid : capDark });
    }
    // Cross-hatched pixel scales on acorn cap
    for (let x = -34; x <= 26; x += 10) {
      g.rect(x, -30, 6, 4).fill({ color: capLight });
      g.rect(x + 4, -22, 6, 4).fill({ color: capLight });
    }
    // Golden rune trim along cap rim
    g.rect(-38, -14, 76, 4).fill({ color: runeGold });
    g.rect(-34, -14, 68, 2).fill({ color: 0xfff8e7, alpha: 0.7 });

    // Stepped acorn nut body
    const bodyRows: readonly (readonly [number, number, number])[] = [
      [-34, -10, 68],
      [-36, 0, 72],
      [-32, 10, 64],
      [-24, 20, 48],
      [-14, 30, 28],
      [-6, 38, 12],
    ];
    for (let i = 0; i < bodyRows.length; i++) {
      const [rx, ry, rw] = bodyRows[i];
      g.rect(rx - 2, ry - 2, rw + 4, 14).fill({ color: outline });
    }
    for (let i = 0; i < bodyRows.length; i++) {
      const [rx, ry, rw] = bodyRows[i];
      g.rect(rx, ry, rw, 10).fill({ color: i >= 3 ? bodyDark : bodyMid });
    }
    // Bright sunlit body left-center plane + specular glint
    g.rect(-28, -6, 40, 28).fill({ color: bodyLight });
    g.rect(-22, -2, 8, 18).fill({ color: bodyHighlight, alpha: 0.75 });
    g.rect(-12, 0, 4, 10).fill({ color: 0xfff8e7, alpha: 0.7 });

    // Engraved dark wood plaque band across acorn waist for crisp quote readability
    g.rect(-34, -2, 68, 18).fill({ color: 0x2a1a14, alpha: 0.72 });
    g.rect(-34, -2, 68, 2).fill({ color: runeGold, alpha: 0.9 });
    g.rect(-34, 14, 68, 2).fill({ color: runeGold, alpha: 0.9 });

    root.addChild(g);

    // Player's quote engraved across the acorn body via PixelGlyphCache
    const trimmed =
      quote.trim().slice(0, 10) || pickL(this.locale, 'METEOR', '逻辑陨石');
    const quoteTex = this.glyphs.getGlyphTexture(trimmed, {
      size: 12,
      fillHex: legendary ? '#FFF8E7' : '#FFD166',
      outlineHex: '#3B2621',
      bold: true,
    });
    const quoteSp = new Sprite(quoteTex);
    quoteSp.anchor.set(0.5, 0.5);
    const maxW = 64;
    const fitScale = quoteTex.width > maxW ? maxW / quoteTex.width : 1;
    quoteSp.scale.set(fitScale, fitScale);
    quoteSp.position.set(0, 7);
    root.addChild(quoteSp);

    return root;
  }

  private spawnTopCinemaBanner(
    _badge: string,
    _quote: string,
    _accentColor: number,
    _legendary: boolean,
    _duration: number
  ): void {
    // V1.2: Cinema banner text moved to Right-Side CombatFeedRail to keep arena unobstructed
    void _badge;
    void _quote;
    void _accentColor;
    void _legendary;
    void _duration;
    this.clearTopBanner();
  }

  private _unusedLegacyTopBanner(
    badge: string,
    quote: string,
    accentColor: number,
    legendary: boolean,
    duration: number
  ): void {
    this.clearTopBanner();

    const root = new Container();
    const bgGfx = new Graphics();
    root.addChild(bgGfx);

    const badgeTex = this.glyphs.getGlyphTexture(badge, {
      size: 8,
      fillHex: legendary ? '#FFD166' : '#FFF8E7',
      outlineHex: '#3B2621',
      bold: true,
    });
    const badgeSp = new Sprite(badgeTex);
    badgeSp.anchor.set(0.5, 0.5);
    badgeSp.position.set(ENGINE_CONSTANTS.LOGICAL_WIDTH / 2, 16);

    const quoteTex = this.glyphs.getGlyphTexture(`「${quote}」`, {
      size: 12,
      fillHex: '#FFD166',
      outlineHex: '#3B2621',
      bold: true,
    });
    const quoteSp = new Sprite(quoteTex);
    quoteSp.anchor.set(0.5, 0.5);
    const maxQuoteW = 460;
    const qScale = quoteTex.width > maxQuoteW ? maxQuoteW / quoteTex.width : 1;
    quoteSp.scale.set(qScale, qScale);
    quoteSp.position.set(ENGINE_CONSTANTS.LOGICAL_WIDTH / 2, 31);

    root.addChild(badgeSp);
    root.addChild(quoteSp);
    this.spectacleRoot.addChild(root);

    this.topBanner = {
      root,
      bgGfx,
      age: 0,
      duration,
      accentColor,
      legendary,
    };
  }

  private clearTopBanner(): void {
    if (this.topBanner) {
      this.topBanner.root.destroy({ children: true });
      this.topBanner = null;
    }
  }

  private clearMeteorStrike(): void {
    if (this.activeMeteor) {
      this.activeMeteor.acornRoot.destroy({ children: true });
      this.activeMeteor = null;
    }
  }

  private clearWowOverlay(): void {
    if (this.activeWow) {
      this.activeWow.quoteSprite.destroy();
      this.activeWow.badgeSprite.destroy();
      this.activeWow = null;
    }
    this.wowBarsGfx.clear();
    this.wowRingsGfx.clear();
  }

  update(dt: number): void {
    this.internalTime += dt;

    // 1. Update & batch-render pixel square particles
    this.particleGfx.clear();
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const alpha = Math.max(0, 1 - (p.age / p.maxAge) * 0.85);
      this.particleGfx
        .rect(Math.round(p.x), Math.round(p.y), p.size, p.size)
        .fill({ color: p.color, alpha });
    }

    // 1b. Update & render inward-accelerating Breathless Chant charge motes
    for (let i = this.chargeMotes.length - 1; i >= 0; i--) {
      const m = this.chargeMotes[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.chargeMotes.splice(i, 1);
        continue;
      }
      const u = m.age / m.maxAge;
      const accel = u * u;
      const radius = m.startRadius * (1 - accel);
      const angle = m.startAngle + m.swirlDir * u * 0.65;
      const mx = m.targetX + Math.cos(angle) * radius;
      const my = m.targetY + Math.sin(angle) * radius * 0.85;
      const alpha = u < 0.2 ? u / 0.2 : Math.max(0.2, 1 - (u - 0.75) * 3.2);
      this.particleGfx
        .rect(Math.round(mx), Math.round(my), m.size, m.size)
        .fill({ color: m.color, alpha: Math.min(1, alpha) });
    }

    // 2. Update sprite bursts (starburst_fx, shockwave_slam, knight slash)
    for (let i = this.spriteBursts.length - 1; i >= 0; i--) {
      const b = this.spriteBursts[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        b.sprite.destroy();
        this.spriteBursts.splice(i, 1);
        continue;
      }
      const u = b.age / b.maxAge;
      const sx = b.startScaleX + (b.endScaleX - b.startScaleX) * u;
      const sy = b.startScaleY + (b.endScaleY - b.startScaleY) * u;
      b.sprite.scale.set(sx, sy);
      b.sprite.rotation += b.spin * dt;
      b.sprite.alpha = Math.max(0, 1 - u);
    }

    // 3. Parrot white sonic rings + Breathless Chant golden burst shockwave rings
    this.ringGfx.clear();
    for (let i = this.sonicRings.length - 1; i >= 0; i--) {
      const r = this.sonicRings[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.sonicRings.splice(i, 1);
        continue;
      }
      const u = r.age / r.maxAge;
      const radius = 4 + u * 14;
      this.ringGfx
        .circle(Math.round(r.x + r.facing * u * 10), Math.round(r.y), radius)
        .stroke({ width: 2, color: 0xfff8e7, alpha: 1 - u });
    }

    for (let i = this.chargeBurstRings.length - 1; i >= 0; i--) {
      const br = this.chargeBurstRings[i];
      br.age += dt;
      if (br.age >= br.maxAge) {
        this.chargeBurstRings.splice(i, 1);
        continue;
      }
      const u = br.age / br.maxAge;
      const easeOut = 1 - (1 - u) * (1 - u);
      const outerR = Math.round(10 + easeOut * br.maxRadius);
      const innerR = Math.max(4, Math.round(outerR * 0.76));
      const alpha = Math.max(0, 1 - u);
      this.ringGfx
        .circle(Math.round(br.x), Math.round(br.y), outerR)
        .stroke({ width: 3, color: 0xffd166, alpha: alpha * 0.92 });
      this.ringGfx
        .circle(Math.round(br.x), Math.round(br.y), innerR)
        .stroke({ width: 2, color: 0xfff8e7, alpha: alpha * 0.78 });
    }

    // 3b. V1.1-P4 Jagged Pixel Lightning Chains & Void Astral Arcs
    for (let i = this.jaggedArcs.length - 1; i >= 0; i--) {
      const arc = this.jaggedArcs[i];
      arc.age += dt;
      if (arc.age >= arc.maxAge) {
        this.jaggedArcs.splice(i, 1);
        continue;
      }
      const alpha = Math.max(0, 1 - arc.age / arc.maxAge);
      if (arc.points.length >= 2) {
        this.ringGfx.moveTo(arc.points[0].x, arc.points[0].y);
        for (let k = 1; k < arc.points.length; k++) {
          this.ringGfx.lineTo(arc.points[k].x, arc.points[k].y);
        }
        this.ringGfx.stroke({
          width: arc.width + 2,
          color: arc.outerColor,
          alpha: alpha * 0.85,
        });

        this.ringGfx.moveTo(arc.points[0].x, arc.points[0].y);
        for (let k = 1; k < arc.points.length; k++) {
          this.ringGfx.lineTo(arc.points[k].x, arc.points[k].y);
        }
        this.ringGfx.stroke({
          width: Math.max(1, arc.width - 1),
          color: arc.coreColor,
          alpha,
        });
      }
    }

    // 3c. V1.1-P4 Pixel Railgun / Aurora Prism Beams
    for (let i = this.pixelBeams.length - 1; i >= 0; i--) {
      const b = this.pixelBeams[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.pixelBeams.splice(i, 1);
        continue;
      }
      const u = b.age / b.maxAge;
      const alpha = Math.max(0, 1 - u);
      const w = Math.max(2, Math.round(b.width * (1 - u * 0.55)));
      this.ringGfx
        .moveTo(Math.round(b.x1), Math.round(b.y1))
        .lineTo(Math.round(b.x2), Math.round(b.y2))
        .stroke({ width: w + 2, color: b.outerColor, alpha: alpha * 0.85 });
      this.ringGfx
        .moveTo(Math.round(b.x1), Math.round(b.y1))
        .lineTo(Math.round(b.x2), Math.round(b.y2))
        .stroke({
          width: Math.max(1, Math.round(w * 0.5)),
          color: b.coreColor,
          alpha,
        });

      if (b.sonicRings) {
        const dx = b.x2 - b.x1;
        const dy = b.y2 - b.y1;
        for (let r = 1; r <= 3; r++) {
          const t = r * 0.25;
          const rx = Math.round(b.x1 + dx * t);
          const ry = Math.round(b.y1 + dy * t);
          this.ringGfx
            .circle(rx, ry, Math.round(5 + u * 14))
            .stroke({ width: 2, color: b.outerColor, alpha: alpha * 0.75 });
        }
      }
    }

    // 3d. V1.1-P4 Skyfall Falling Divine Light Arrows
    for (let i = this.skyfallArrows.length - 1; i >= 0; i--) {
      const a = this.skyfallArrows[i];
      a.age += dt;
      if (a.age >= a.duration) {
        this.skyfallArrows.splice(i, 1);
        continue;
      }
      const p = Math.min(1, a.age / a.duration);
      const cx = a.startX + (a.targetX - a.startX) * p;
      const cy = a.startY + (a.targetY - a.startY) * p;
      const tailX = cx - (a.targetX - a.startX) * 0.28;
      const tailY = cy - (a.targetY - a.startY) * 0.28;
      this.ringGfx
        .moveTo(Math.round(tailX), Math.round(tailY))
        .lineTo(Math.round(cx), Math.round(cy))
        .stroke({ width: 4, color: 0xffd166, alpha: 0.9 });
      this.ringGfx
        .moveTo(Math.round(tailX), Math.round(tailY))
        .lineTo(Math.round(cx), Math.round(cy))
        .stroke({ width: 2, color: 0xfff8e7, alpha: 1 });
    }

    // 4. Merged floating damage numbers
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const d = this.damagePopups[i];
      d.age += dt;
      d.mergeAge += dt;
      if (d.age >= d.maxAge) {
        d.sprite.destroy();
        this.damagePopups.splice(i, 1);
        continue;
      }
      const u = d.age / d.maxAge;
      const bounce =
        d.age < 0.1
          ? 0.8 + (d.age / 0.1) * (d.isCrit ? 0.55 : 0.3)
          : d.isCrit
            ? Math.max(1.15, 1.35 - (d.age - 0.1) * 0.6)
            : 1.0;
      d.sprite.scale.set(bounce, bounce);
      d.sprite.position.set(
        Math.round(d.x),
        Math.round(d.y - u * (d.isCrit ? 26 : 20))
      );
      d.sprite.alpha = u > 0.68 ? Math.max(0, (1 - u) / 0.32) : 1;
    }

    // 5. Heal popups
    for (let i = this.healPopups.length - 1; i >= 0; i--) {
      const h = this.healPopups[i];
      h.age += dt;
      if (h.age >= h.maxAge) {
        h.sprite.destroy();
        this.healPopups.splice(i, 1);
        continue;
      }
      const u = h.age / h.maxAge;
      h.sprite.position.set(Math.round(h.x), Math.round(h.y - u * 18));
      h.sprite.alpha = u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
    }

    // 6. CR-010 Impact Head Words (pop-in -> readable hang -> shatter into 2x2 pixel blocks)
    for (let i = this.impactWords.length - 1; i >= 0; i--) {
      const w = this.impactWords[i];
      w.age += dt;
      if (w.age >= w.maxAge) {
        w.sprite.destroy();
        this.impactWords.splice(i, 1);
        continue;
      }

      if (w.age < 0.08) {
        // 0.6 -> 1.25 elastic rise
        const p = w.age / 0.08;
        const sc = 0.6 + p * 0.65;
        w.sprite.scale.set(sc, sc);
        w.sprite.position.set(Math.round(w.x), Math.round(w.y - p * 4));
      } else if (w.age < 0.16) {
        // 1.25 -> 1.0 settle
        const p = (w.age - 0.08) / 0.08;
        const sc = 1.25 - p * 0.25;
        w.sprite.scale.set(sc, sc);
        w.sprite.position.set(Math.round(w.x), Math.round(w.y - 4));
      } else if (w.age < 0.6) {
        // Crisp readable hang (~0.44s)
        const p = (w.age - 0.16) / 0.44;
        w.sprite.scale.set(1, 1);
        w.sprite.position.set(Math.round(w.x), Math.round(w.y - 4 - p * 5));
      } else {
        // Float up and shatter into 2x2 pixel blocks
        const p = (w.age - 0.6) / (w.maxAge - 0.6);
        if (!w.shattered) {
          w.shattered = true;
          const colors = w.golden
            ? ['#FFD166', '#FFF8E7', '#F5A84A']
            : ['#FFF8E7', '#DFC9A4'];
          for (let k = 0; k < 7; k++) {
            const spreadX = (Math.random() - 0.5) * 20;
            this.pushParticle({
              x: w.x + spreadX,
              y: w.y - 10 + (Math.random() - 0.5) * 6,
              vx: spreadX * 2.4 + (Math.random() - 0.5) * 24,
              vy: -22 - Math.random() * 28,
              gravity: 95,
              color:
                k % 3 === 0
                  ? w.accentColor
                  : hexToNumber(colors[k % colors.length]),
              size: 2,
              age: 0,
              maxAge: 0.28 + Math.random() * 0.14,
            });
          }
        }
        w.sprite.position.set(Math.round(w.x), Math.round(w.y - 9 - p * 10));
        w.sprite.alpha = Math.max(0, 1 - p * 1.4);
      }
    }

    // 7. CR-010 Full-Screen Wow Ultimate Strike Animation
    if (this.activeWow) {
      const wow = this.activeWow;
      wow.age += dt;
      if (wow.age >= wow.duration) {
        this.clearWowOverlay();
      } else {
        const W = ENGINE_CONSTANTS.LOGICAL_WIDTH;
        const H = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

        // Trigger staggered meteor/starburst blast columns across the arena
        while (
          wow.blastsTriggered < wow.blastPositions.length &&
          wow.age >= wow.blastPositions[wow.blastsTriggered].time
        ) {
          const bp = wow.blastPositions[wow.blastsTriggered];
          wow.blastsTriggered++;
          this.spawnStarburst(bp.x, bp.y - 12, 1.55);
          this.spawnShockwaveSlam(bp.x, bp.y, 1.4);
          this.spawnSparks(
            bp.x,
            bp.y - 8,
            ['#FFD166', '#FFF8E7', '#E07A3A', '#F7B3BE'],
            14,
            1.4
          );
        }

        // Cinema focus bars (dark forest #141A16 with #FFD166 gold edge trim)
        this.wowBarsGfx.clear();
        let barProgress = 1;
        if (wow.age < 0.12) {
          barProgress = wow.age / 0.12;
        } else if (wow.age > wow.duration - 0.35) {
          barProgress = Math.max(0, (wow.duration - wow.age) / 0.35);
        }
        const barH = Math.round(28 * barProgress);
        if (barH > 0) {
          this.wowBarsGfx.rect(0, 0, W, barH).fill({ color: 0x141a16, alpha: 0.88 });
          this.wowBarsGfx.rect(0, barH, W, 2).fill({ color: 0xffd166, alpha: 0.9 });
          this.wowBarsGfx
            .rect(0, H - barH, W, barH)
            .fill({ color: 0x141a16, alpha: 0.88 });
          this.wowBarsGfx
            .rect(0, H - barH - 2, W, 2)
            .fill({ color: 0xffd166, alpha: 0.9 });
        }

        // Dramatic backdrop band behind the colossal quote for razor-sharp contrast
        const bandAlpha = barProgress * 0.52;
        this.wowBarsGfx
          .rect(0, Math.round(H / 2 - 56), W, 80)
          .fill({ color: 0x141a16, alpha: bandAlpha });
        this.wowBarsGfx
          .rect(0, Math.round(H / 2 - 56), W, 2)
          .fill({ color: 0xffd166, alpha: bandAlpha * 1.4 });
        this.wowBarsGfx
          .rect(0, Math.round(H / 2 + 24), W, 2)
          .fill({ color: 0xffd166, alpha: bandAlpha * 1.4 });

        // Expanding full-screen golden & crimson radial shockwave rings + vertical blast pillars
        this.wowRingsGfx.clear();
        if (wow.age < 0.9) {
          const p1 = Math.min(1, wow.age / 0.7);
          const r1 = 22 + p1 * 390;
          this.wowRingsGfx
            .circle(Math.round(wow.heroX), Math.round(wow.heroY - 12), r1)
            .stroke({ width: 4, color: 0xffd166, alpha: (1 - p1) * 0.85 });

          if (wow.age > 0.08) {
            const p2 = Math.min(1, (wow.age - 0.08) / 0.78);
            const r2 = 14 + p2 * 360;
            this.wowRingsGfx
              .circle(Math.round(wow.heroX), Math.round(wow.heroY - 12), r2)
              .stroke({ width: 3, color: 0xe07a8e, alpha: (1 - p2) * 0.72 });
          }

          // Vertical golden light pillars at active blast columns
          for (let k = 0; k < wow.blastsTriggered; k++) {
            const bp = wow.blastPositions[k];
            const bAge = wow.age - bp.time;
            if (bAge >= 0 && bAge < 0.34) {
              const bpAlpha = (1 - bAge / 0.34) * 0.65;
              const colW = Math.max(4, Math.round(18 * (1 - bAge / 0.34)));
              this.wowRingsGfx
                .rect(Math.round(bp.x - colW / 2), 0, colW, Math.round(bp.y))
                .fill({ color: 0xfff1b8, alpha: bpAlpha });
            }
          }
        }

        // Elastic slam-in scale for the colossal quote
        let qScale = wow.quoteBaseScale;
        if (wow.age < 0.14) {
          const p = wow.age / 0.14;
          qScale = wow.quoteBaseScale * (1.75 - p * 0.85); // 1.75 -> 0.90
        } else if (wow.age < 0.24) {
          const p = (wow.age - 0.14) / 0.1;
          qScale = wow.quoteBaseScale * (0.9 + p * 0.12); // 0.90 -> 1.02
        } else {
          qScale = wow.quoteBaseScale * (1 + Math.sin(wow.age * 8) * 0.02);
        }

        const fadeOut =
          wow.age > wow.duration - 0.35
            ? Math.max(0, (wow.duration - wow.age) / 0.35)
            : 1;

        wow.quoteSprite.scale.set(qScale, qScale);
        wow.quoteSprite.alpha = fadeOut;
        wow.badgeSprite.alpha = fadeOut;
      }
    }

    // 8. Stage 3 Floating Banners (`嘴硬` & `破防！`)
    for (let i = this.floatingBanners.length - 1; i >= 0; i--) {
      const fb = this.floatingBanners[i];
      fb.age += dt;
      if (fb.age >= fb.maxAge) {
        fb.sprite.destroy();
        this.floatingBanners.splice(i, 1);
        continue;
      }
      const u = fb.age / fb.maxAge;
      if (fb.isBreak) {
        let sc = 1.05;
        if (fb.age < 0.09) {
          sc = 0.6 + (fb.age / 0.09) * 0.78; // 0.6 -> 1.38
        } else if (fb.age < 0.18) {
          sc = 1.38 - ((fb.age - 0.09) / 0.09) * 0.33; // 1.38 -> 1.05
        }
        fb.sprite.scale.set(sc, sc);
        fb.sprite.position.set(Math.round(fb.x), Math.round(fb.y - u * 22));
        fb.sprite.alpha = u > 0.7 ? Math.max(0, (1 - u) / 0.3) : 1;
      } else {
        fb.sprite.position.set(Math.round(fb.x), Math.round(fb.y - u * 14));
        fb.sprite.alpha = u > 0.55 ? Math.max(0, (1 - u) / 0.45) : 0.95;
      }
    }

    // 8b. Stage 4 Vine Energy floats (`+8 破防！`, `+15 妙语！`)
    for (let i = this.energyFloats.length - 1; i >= 0; i--) {
      const ef = this.energyFloats[i];
      ef.age += dt;
      if (ef.age >= ef.maxAge) {
        ef.sprite.destroy();
        this.energyFloats.splice(i, 1);
        continue;
      }
      const u = ef.age / ef.maxAge;
      let sc = 1.0;
      if (ef.age < 0.08) {
        sc = 0.7 + (ef.age / 0.08) * 0.48;
      } else if (ef.age < 0.16) {
        sc = 1.18 - ((ef.age - 0.08) / 0.08) * 0.18;
      }
      ef.sprite.scale.set(sc, sc);
      ef.sprite.position.set(Math.round(ef.x), Math.round(ef.y - u * 24));
      ef.sprite.alpha = u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
    }

    // 9. Stage 3 Full-Screen Hero Ultimate Spectacles
    this.updateStage3Spectacles(dt);
  }

  private updateStage3Spectacles(dt: number): void {
    const g = this.spectacleGfx;
    g.clear();
    const W = ENGINE_CONSTANTS.LOGICAL_WIDTH;

    // 9a. Logic Meteor (巨型橡果)
    if (this.activeMeteor) {
      const m = this.activeMeteor;
      m.age += dt;
      if (m.age >= m.duration) {
        this.clearMeteorStrike();
      } else if (m.age < m.impactTime) {
        const p = m.age / m.impactTime;
        const easeIn = p * p;

        // Target reticle shadow at arena center
        const shadowRx = Math.round(14 + p * 44);
        const shadowRy = Math.round(6 + p * 18);
        g.ellipse(m.targetX, m.targetY + 8, shadowRx, shadowRy).fill({
          color: 0x141a16,
          alpha: 0.25 + p * 0.45,
        });
        g.ellipse(m.targetX, m.targetY + 8, shadowRx + 4, shadowRy + 2).stroke({
          width: 2,
          color: 0xd9584e,
          alpha: 0.65 + p * 0.3,
        });
        g.ellipse(
          m.targetX,
          m.targetY + 8,
          Math.max(6, Math.round(shadowRx * 0.55)),
          Math.max(3, Math.round(shadowRy * 0.55))
        ).stroke({
          width: 2,
          color: 0xffd166,
          alpha: 0.85,
        });
        // Crisp pixel crosshair ticks
        g.rect(m.targetX - shadowRx - 8, m.targetY + 7, 10, 2).fill({
          color: 0xffd166,
          alpha: 0.9,
        });
        g.rect(m.targetX + shadowRx - 2, m.targetY + 7, 10, 2).fill({
          color: 0xffd166,
          alpha: 0.9,
        });

        // Diagonal slam trajectory from top-right into center
        const ax = m.startX + (m.targetX - m.startX) * easeIn;
        const ay = m.startY + (m.targetY - 22 - m.startY) * easeIn;
        m.acornRoot.position.set(Math.round(ax), Math.round(ay));
        const sc = 0.8 + easeIn * (m.legendary ? 0.55 : 0.35);
        m.acornRoot.scale.set(sc, sc);
        m.acornRoot.rotation = -0.38 + easeIn * 0.3;

        // Fiery bark & golden trail sparks during descent
        m.trailAccum += dt;
        if (m.trailAccum >= 0.025) {
          m.trailAccum = 0;
          this.spawnSparks(
            ax + 12,
            ay - 18,
            ['#FFD166', '#E07A3A', '#F5A84A', '#B5CF6A'],
            4,
            0.85
          );
        }
      } else {
        // Trigger massive impact burst once
        if (!m.impacted) {
          m.impacted = true;
          this.spawnShockwaveSlam(
            m.targetX,
            m.targetY + 4,
            m.legendary ? 2.4 : 2.0
          );
          this.spawnStarburst(
            m.targetX,
            m.targetY - 10,
            m.legendary ? 2.1 : 1.75
          );
          this.spawnSparks(
            m.targetX,
            m.targetY - 6,
            [
              '#5C8C3E',
              '#B5CF6A',
              '#8A6244',
              '#A87F5A',
              '#FFD166',
              '#FFF8E7',
              '#E07A3A',
            ],
            m.legendary ? 56 : 42,
            1.85
          );
        }

        const postAge = m.age - m.impactTime;
        const postDur = m.duration - m.impactTime;
        const u = Math.min(1, postAge / postDur);

        // Expanding colossal impact shockwave rings across arena
        if (postAge < 0.72) {
          const rp = postAge / 0.72;
          const r1 = Math.round(24 + rp * 270);
          g.ellipse(m.targetX, m.targetY + 6, r1, Math.round(r1 * 0.48)).stroke({
            width: 4,
            color: 0xffd166,
            alpha: (1 - rp) * 0.9,
          });
          const r2 = Math.round(14 + rp * 210);
          g.ellipse(m.targetX, m.targetY + 6, r2, Math.round(r2 * 0.45)).stroke({
            width: 3,
            color: m.legendary ? 0xe07a8e : 0xe07a3a,
            alpha: (1 - rp) * 0.75,
          });
        }

        // Acorn squash-rebound at impact, then fade & crack away cleanly
        if (postAge < 0.12) {
          const sp = postAge / 0.12;
          const baseSc = m.legendary ? 1.35 : 1.15;
          m.acornRoot.position.set(m.targetX, m.targetY - 18 + Math.round(sp * 8));
          m.acornRoot.scale.set(baseSc * (1 + sp * 0.22), baseSc * (1 - sp * 0.22));
          m.acornRoot.rotation = 0;
        } else {
          const fadeU = Math.min(1, (postAge - 0.12) / 0.55);
          const baseSc = m.legendary ? 1.35 : 1.15;
          m.acornRoot.position.set(
            m.targetX,
            Math.round(m.targetY - 10 - fadeU * 14)
          );
          m.acornRoot.scale.set(
            baseSc * (1.1 - fadeU * 0.2),
            baseSc * (0.9 + fadeU * 0.15)
          );
          m.acornRoot.alpha = Math.max(0, 1 - fadeU * 1.15);
          if (fadeU >= 1) {
            m.acornRoot.visible = false;
          }
        }

        // Glowing crater residue fading on arena floor
        g.ellipse(m.targetX, m.targetY + 8, 52, 20).fill({
          color: 0x3e2a20,
          alpha: Math.max(0, (1 - u) * 0.42),
        });
      }
    }

    // 9b. Frost Dew Freeze concentric stepped ice-blue shockwaves
    for (let i = this.frostWaves.length - 1; i >= 0; i--) {
      const fw = this.frostWaves[i];
      fw.age += dt;
      if (fw.age >= fw.duration) {
        this.frostWaves.splice(i, 1);
        continue;
      }

      const ringConfigs: readonly (readonly [number, number, number])[] = [
        [0, 0xe4f6fa, 4],
        [0.09, 0xa9d8ec, 4],
        [0.19, 0x5f94b8, 3],
      ];
      for (let r = 0; r < ringConfigs.length; r++) {
        const [delay, col, width] = ringConfigs[r];
        const local = fw.age - delay;
        if (local <= 0) continue;
        const p = Math.min(1, local / (fw.duration - delay));
        const ease = 1 - (1 - p) * (1 - p);
        const rad = Math.round(14 + ease * 520);
        const alpha = Math.max(0, (1 - p) * 0.88);
        g.circle(Math.round(fw.x), Math.round(fw.y), rad).stroke({
          width,
          color: col,
          alpha,
        });

        // Pixel diamond crystal facets riding the shockwave perimeter
        if (r === 0 && alpha > 0.15) {
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + p * 0.35;
            const cx = Math.round(fw.x + Math.cos(ang) * rad);
            const cy = Math.round(fw.y + Math.sin(ang) * rad);
            g.rect(cx - 2, cy - 2, 4, 4).fill({ color: 0xe4f6fa, alpha });
          }
        }
      }
    }

    // 9c. Drifting ice crystal squares across 640x360 arena
    for (let i = this.iceCrystals.length - 1; i >= 0; i--) {
      const ic = this.iceCrystals[i];
      ic.age += dt;
      if (ic.age >= ic.maxAge) {
        this.iceCrystals.splice(i, 1);
        continue;
      }
      ic.x += (ic.vx + Math.sin(ic.age * 4 + ic.phase) * 12) * dt;
      ic.y += ic.vy * dt;
      const u = ic.age / ic.maxAge;
      const alpha = u < 0.15 ? u / 0.15 : Math.max(0, (1 - u) / 0.85);
      const ix = Math.round(ic.x);
      const iy = Math.round(ic.y);
      g.rect(ix, iy, ic.size, ic.size).fill({ color: ic.color, alpha: alpha * 0.9 });
      if (ic.size >= 3) {
        g.rect(ix + 1, iy - 1, ic.size - 2, ic.size + 2).fill({
          color: 0xe4f6fa,
          alpha: alpha * 0.55,
        });
      }
    }

    // 9d. Inspiration Overload vertical golden light pillar
    for (let i = this.overloadColumns.length - 1; i >= 0; i--) {
      const oc = this.overloadColumns[i];
      oc.age += dt;
      if (oc.age >= oc.duration) {
        this.overloadColumns.splice(i, 1);
        continue;
      }
      const u = oc.age / oc.duration;
      const env =
        u < 0.14 ? u / 0.14 : u > 0.65 ? Math.max(0, (1 - u) / 0.35) : 1;
      const pulse = 1 + Math.sin(oc.age * 24) * 0.08;
      const outerW = Math.max(4, Math.round((oc.legendary ? 54 : 42) * env * pulse));
      const midW = Math.max(2, Math.round(outerW * 0.58));
      const coreW = Math.max(2, Math.round(outerW * 0.24));
      const colH = Math.max(12, Math.round(oc.y));
      const cx = Math.round(oc.x);

      g.rect(cx - Math.floor(outerW / 2), 0, outerW, colH).fill({
        color: 0xf5a84a,
        alpha: env * 0.32,
      });
      g.rect(cx - Math.floor(midW / 2), 0, midW, colH).fill({
        color: 0xffd166,
        alpha: env * 0.52,
      });
      g.rect(cx - Math.floor(coreW / 2), 0, coreW, colH).fill({
        color: 0xfff8e7,
        alpha: env * 0.78,
      });

      // Stepped pixel ground rune halo
      const ringR = Math.round(18 + (1 - env) * 14);
      g.ellipse(cx, Math.round(oc.y), ringR, Math.round(ringR * 0.42)).stroke({
        width: 2,
        color: 0xffd166,
        alpha: env * 0.85,
      });

      // Spawn continuous rising golden rune motes during active phase
      oc.moteAccum += dt;
      if (u < 0.72 && oc.moteAccum >= 0.05) {
        oc.moteAccum = 0;
        this.pushParticle({
          x: oc.x + (Math.random() - 0.5) * outerW * 0.9,
          y: oc.y - Math.random() * 18,
          vx: (Math.random() - 0.5) * 14,
          vy: -85 - Math.random() * 85,
          gravity: -20,
          color: Math.random() > 0.4 ? 0xffd166 : 0xfff8e7,
          size: Math.random() > 0.5 ? 3 : 2,
          age: 0,
          maxAge: 0.45 + Math.random() * 0.3,
        });
      }
    }

    // 9e. Speechless deep dusk-violet/teal intimidation sonic waves
    for (let i = this.speechlessWaves.length - 1; i >= 0; i--) {
      const sw = this.speechlessWaves[i];
      sw.age += dt;
      if (sw.age >= sw.duration) {
        this.speechlessWaves.splice(i, 1);
        continue;
      }

      const bands: readonly (readonly [number, number, number])[] = [
        [0, 0x4a3a6e, 5],
        [0.08, 0x7a5a8e, 4],
        [0.16, 0x4fafae, 3],
        [0.24, 0x9be0d8, 2],
      ];
      for (let b = 0; b < bands.length; b++) {
        const [delay, col, width] = bands[b];
        const local = sw.age - delay;
        if (local <= 0) continue;
        const p = Math.min(1, local / (sw.duration - delay));
        const ease = 1 - (1 - p) * (1 - p);
        const rad = Math.round(12 + ease * 460);
        const wobble = Math.round(Math.sin(sw.age * 28 + b * 2) * 3);
        const alpha = Math.max(0, (1 - p) * 0.85);
        g.circle(Math.round(sw.x), Math.round(sw.y), Math.max(4, rad + wobble)).stroke({
          width,
          color: col,
          alpha,
        });
      }
    }

    // 9f. Top cinema attribution banner (shared across Stage 3 Ultimates)
    if (this.topBanner) {
      const tb = this.topBanner;
      tb.age += dt;
      if (tb.age >= tb.duration) {
        this.clearTopBanner();
      } else {
        let slide = 1;
        if (tb.age < 0.12) {
          slide = tb.age / 0.12;
        } else if (tb.age > tb.duration - 0.28) {
          slide = Math.max(0, (tb.duration - tb.age) / 0.28);
        }

        const bannerH = 40;
        const yOff = Math.round((1 - slide) * -bannerH);
        tb.root.position.set(0, yOff);
        tb.root.alpha = Math.min(1, slide * 1.25);

        tb.bgGfx.clear();
        tb.bgGfx
          .rect(0, 0, W, bannerH)
          .fill({ color: 0x141a16, alpha: 0.82 });
        tb.bgGfx
          .rect(0, bannerH, W, 2)
          .fill({ color: tb.accentColor, alpha: 0.92 });
        if (tb.legendary) {
          tb.bgGfx
            .rect(0, bannerH + 2, W, 1)
            .fill({ color: 0xffd166, alpha: 0.85 });
        }
      }
    }
  }

  clear(): void {
    this.particles.length = 0;
    this.chargeMotes.length = 0;
    this.iceCrystals.length = 0;
    this.diveLaneGfx.clear();
    this.particleGfx.clear();
    this.ringGfx.clear();
    this.tornadoGfx.clear();
    this.spectacleGfx.clear();
    this.sonicRings.length = 0;
    this.chargeBurstRings.length = 0;
    this.jaggedArcs.length = 0;
    this.pixelBeams.length = 0;
    this.skyfallArrows.length = 0;
    this.frostWaves.length = 0;
    this.overloadColumns.length = 0;
    this.speechlessWaves.length = 0;

    for (const b of this.spriteBursts) b.sprite.destroy();
    this.spriteBursts.length = 0;

    for (const d of this.damagePopups) d.sprite.destroy();
    this.damagePopups.length = 0;

    for (const h of this.healPopups) h.sprite.destroy();
    this.healPopups.length = 0;

    for (const w of this.impactWords) w.sprite.destroy();
    this.impactWords.length = 0;

    for (const fb of this.floatingBanners) fb.sprite.destroy();
    this.floatingBanners.length = 0;

    for (const ef of this.energyFloats) ef.sprite.destroy();
    this.energyFloats.length = 0;

    this.wordStackTracker.clear();
    this.clearWowOverlay();
    this.clearMeteorStrike();
    this.clearTopBanner();
    this.lastStubbornTagTime = -99;
  }

  destroy(): void {
    this.clear();
    this.diveLaneGfx.destroy();
    this.particleGfx.destroy();
    this.ringGfx.destroy();
    this.tornadoGfx.destroy();
    this.spectacleRoot.destroy({ children: true });
    this.wowOverlayRoot.destroy({ children: true });
  }
}
