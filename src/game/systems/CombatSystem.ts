import { Container, Graphics, Sprite } from 'pixi.js';
import { computeHeroLevelStats } from '@/config/progression';
import {
  getWeaponDef,
  getWeaponRefineDamageMult,
  type WeaponArchetype,
} from '@/config/weapons';
import { analyzeUtterance, NoveltyHistory } from '@/combat-math/density';
import {
  buildParrotStutter,
  matchesCounterKeywords,
} from '@/combat-math/keywordMatch';
import type { AssetLoader } from '@/game/core/AssetLoader';
import type { AudioSynth } from '@/game/core/AudioSynth';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameEventBus } from '@/game/core/events';
import { hexToNumber } from '@/game/core/palette';
import type { PixelGlyphCache } from '@/game/core/PixelGlyphCache';
import type {
  BubbleKind,
  DensityResult,
  EnemyProjectileReadonly,
  EquipmentBonuses,
  GameMode,
  GroundHazardReadonly,
  MonsterBubble,
  PickupReadonly,
  UltimateCard,
  WeaponTier,
  WowHighlightItem,
} from '@/game/core/types';
import type {
  BossDiveLane,
  Monster,
  MonsterHazardSpawn,
  MonsterProjectileSpawn,
} from '@/game/entities/Monster';
import type { Player } from '@/game/entities/Player';
import { Coin } from '@/game/entities/Coin';
import { VoiceBolt } from '@/game/entities/VoiceBolt';
import { WordBullet } from '@/game/entities/WordBullet';
import type { BubbleLayer } from '@/game/systems/BubbleLayer';
import type { FxSystem } from '@/game/systems/FxSystem';
import type { LightingSystem } from '@/game/systems/LightingSystem';
import type { ScoreSystem } from '@/game/systems/ScoreSystem';
import { pickL } from '@/locales/i18n';
import type { TargetingSystem } from '@/game/systems/TargetingSystem';
import type { Telemetry } from '@/game/systems/Telemetry';
import type { UpgradeSystem } from '@/game/systems/UpgradeSystem';
import type { WowSystem } from '@/game/systems/WowSystem';
import { getLocaleConfig } from '@/locales';
import type { LocaleCode } from '@/locales/types';
import type { UtteranceResult } from '@/voice/types';

interface QueuedWordShot {
  delay: number;
  targetMonsterId?: string;
  fallbackX: number;
  fallbackY: number;
  damage: number;
  impactWord: string;
  isCrit: boolean;
  isGolden: boolean;
}

interface EnemyProjectile {
  id: string;
  textureKey: string;
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  age: number;
  maxAge: number;
  grazed: boolean;
  splitAtAge?: number;
  splitPattern?: 'plus' | 'cross';
  onHitSlowSec?: number;
}

interface GroundHazard {
  id: string;
  shape: 'circle' | 'capsule';
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius: number;
  phase: 'telegraph' | 'active';
  timeLeft: number;
  totalDuration: number;
  activeSec: number;
  damage: number;
  tickIntervalSec: number;
  tickTimer: number;
  colorHex: string;
}

interface DewPickup {
  container: Container;
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  age: number;
  magnetActive: boolean;
  healAmount: number;
}

interface GrazeTagFx {
  sprite: Sprite;
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

const DEFAULT_EQUIPMENT_BONUSES: EquipmentBonuses = {
  armor: 0,
  damageReduction: 0,
  maxHpBonus: 0,
  moveSpeedPct: 0,
  dodgeAgilityPct: 0,
  atkPct: 0,
  fireRatePct: 0,
  critChance: 0,
  critDmg: 0,
  killHealAmount: 0,
  coinBonusPct: 0,
  grazeCounterDamage: 0,
  grazeHealAmount: 0,
  critChainChance: 0,
  thornsWaveDamage: 0,
  speechShieldBonus: 0,
  feverExtendSec: 0,
  waveStartShield: 0,
  magnetRadiusPct: 0,
  breakDmgBonus: 0,
  invulnBonusSec: 0,
};

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(
    0,
    Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq)
  );
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

type PendingWeaponEffect =
  | {
      kind: 'saw_rend';
      delay: number;
      monsterId: string;
      damage: number;
      isCrit: boolean;
    }
  | {
      kind: 'genesis_starfall';
      delay: number;
      x: number;
      y: number;
      radius: number;
      damage: number;
      scale: number;
      impactWord?: string;
      isGolden: boolean;
    }
  | {
      kind: 'skyfall_arrow';
      delay: number;
      x: number;
      y: number;
      damage: number;
      scale: number;
    };

export interface CombatCallbacks {
  onRequestHitStop: (sec: number) => void;
  onRequestShake: (power: number, durationSec: number) => void;
  onHeroDied: () => void;
  onWowStrike: (quote: string, wowType: string) => void;
  onDefenseBreak?: (info: {
    monsterId: string;
    channel: 'keyword' | 'ai';
    bubbleText: string;
  }) => void;
  onRefillInspiration?: () => void;
  onUtteranceProcessed?: (info: {
    density: DensityResult;
    utterance: UtteranceResult;
    instantLangScore: number;
  }) => void;
  onBossShieldDeployed?: (
    boss: Monster,
    phase: number,
    question: { line: string; counterKeywords: string[] }
  ) => void;
  onBossDefeated?: (boss: Monster) => void;
  onTopicEliteDefeated?: (monster: Monster) => void;
  getStageScoreMult?: () => number;
  onMonsterKilled?: (monster: Monster, scoreGained: number) => void;
  onWordBulletHit?: () => void;
  onGraze?: () => void;
}

const MAX_UTTERANCE_LOG_SHORT = 40;
const MAX_WOW_HIGHLIGHTS = 20;

/**
 * Clamps Blacksmith weapon level into the valid 1..5 range (pure TS helper).
 */
export function clampWeaponLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(5, Math.round(level)));
}

/**
 * Maps Blacksmith weapon level (1..5) to visual weapon tier sprite (1 / 3 / 5).
 */
export function weaponTierFromLevel(level: number): WeaponTier {
  const lv = clampWeaponLevel(level);
  if (lv >= 5) return 5;
  if (lv >= 3) return 3;
  return 1;
}

/**
 * Exact v3 §4.9 Blacksmith attack multiplier: 1.12^(lv - 1).
 */
export function weaponAtkMultFromLevel(level: number): number {
  return Math.pow(1.12, clampWeaponLevel(level) - 1);
}

/**
 * Splits or pairs content units cleanly into crisp display words for CR-010
 * impact popups above struck monsters.
 */
function buildImpactWordsList(
  convertedWords: string[] | undefined,
  contentUnits: string[],
  bulletCount: number,
  locale: LocaleCode
): string[] {
  if (convertedWords && convertedWords.length > 0) {
    const cleaned = convertedWords
      .map((w) => w.trim())
      .filter((w) => w.length > 0);
    if (cleaned.length > 0) return cleaned;
  }

  if (contentUnits.length === 0) return [];

  // For zh-CN single-char tokens, group into crisp 2-char phrases if more units than bullets
  if (locale === 'zh-CN' && contentUnits.length > bulletCount) {
    const grouped: string[] = [];
    for (let i = 0; i < contentUnits.length; i += 2) {
      const a = contentUnits[i] ?? '';
      const b = contentUnits[i + 1] ?? '';
      // Only merge two single CJK characters
      if (a.length === 1 && b.length === 1) {
        grouped.push(a + b);
      } else {
        grouped.push(a);
        if (b) grouped.push(b);
      }
    }
    return grouped;
  }

  return contentUnits;
}

export class CombatSystem {
  private readonly assets: AssetLoader;
  private readonly glyphs: PixelGlyphCache | null;
  private readonly entityLayer: Container;
  private readonly fxLayer: Container;
  private readonly hazardGfx: Graphics;
  private readonly player: Player;
  private readonly targeting: TargetingSystem;
  private readonly fx: FxSystem;
  private readonly bubbleLayer: BubbleLayer;
  private readonly wowSystem: WowSystem;
  private readonly upgradeSystem: UpgradeSystem;
  private readonly scoreSystem: ScoreSystem;
  private readonly lighting: LightingSystem;
  private readonly audio: AudioSynth;
  private readonly telemetry: Telemetry;
  private readonly bus: GameEventBus;
  private readonly callbacks: CombatCallbacks;

  private readonly noveltyHistory = new NoveltyHistory();
  private readonly ricochetBullets = new WeakSet<WordBullet>();
  private locale: LocaleCode;
  private mode: GameMode = 'free';
  private weaponLevel = 1;
  private difficultyFireRateMult = 1.0;
  private baseSpeechShieldReduction: number =
    ENGINE_CONSTANTS.SPEECH_SHIELD_REDUCTION;
  private equipmentBonuses: EquipmentBonuses = { ...DEFAULT_EQUIPMENT_BONUSES };
  private biomeCoinMult = 1.0;
  private biomeCritBonus = 0;
  private lowHpDesperation = false;

  readonly voiceBolts: VoiceBolt[] = [];
  readonly wordBullets: WordBullet[] = [];
  readonly coins: Coin[] = [];
  private readonly dews: DewPickup[] = [];
  private readonly enemyProjectiles: EnemyProjectile[] = [];
  private readonly groundHazards: GroundHazard[] = [];
  private readonly grazeTags: GrazeTagFx[] = [];
  private readonly pendingVolley: QueuedWordShot[] = [];
  private readonly pendingWeaponEffects: PendingWeaponEffect[] = [];
  private currentMonstersRef: readonly Monster[] = [];

  kills = 0;
  collectedCoins = 0;
  defenseBreaks = 0;
  rangerCombo = 0;
  estimatedVineEnergyTotal = 0;

  // Stage 6 run summary analytics
  private maxSingleUtteranceBullets = 0;
  private validUtteranceCount = 0;
  private noveltySum = 0;
  private readonly wowHighlights: WowHighlightItem[] = [];
  private readonly utteranceLogShort: Array<{ id: string; text: string }> = [];

  private voiceBoltCooldown = 0;
  private swingParity = 1;
  private bubbleUid = 0;
  private enemyProjUid = 0;
  private hazardUid = 0;
  private stormDamageTimer = 0;
  private grazeFireRateTimer = 0;
  private grazeHealIcd = 0;
  private knightCritHealIcd = 0;
  private killHealCounter = 0;
  private killHealIcd = 0;
  private feverSplitParity = 0;
  private hazardAnimTime = 0;

  constructor(opts: {
    assets: AssetLoader;
    glyphs?: PixelGlyphCache;
    entityLayer: Container;
    fxLayer: Container;
    player: Player;
    targeting: TargetingSystem;
    fx: FxSystem;
    bubbleLayer: BubbleLayer;
    wowSystem: WowSystem;
    upgradeSystem: UpgradeSystem;
    scoreSystem: ScoreSystem;
    lighting: LightingSystem;
    audio: AudioSynth;
    telemetry: Telemetry;
    bus: GameEventBus;
    locale: LocaleCode;
    callbacks: CombatCallbacks;
  }) {
    this.assets = opts.assets;
    this.glyphs = opts.glyphs ?? null;
    this.entityLayer = opts.entityLayer;
    this.fxLayer = opts.fxLayer;
    this.hazardGfx = new Graphics();
    this.fxLayer.addChildAt(this.hazardGfx, 0);
    this.player = opts.player;
    this.targeting = opts.targeting;
    this.fx = opts.fx;
    this.bubbleLayer = opts.bubbleLayer;
    this.wowSystem = opts.wowSystem;
    this.upgradeSystem = opts.upgradeSystem;
    this.scoreSystem = opts.scoreSystem;
    this.lighting = opts.lighting;
    this.audio = opts.audio;
    this.telemetry = opts.telemetry;
    this.bus = opts.bus;
    this.locale = opts.locale;
    this.callbacks = opts.callbacks;
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
  }

  setWeaponLevel(level: number): void {
    this.weaponLevel = clampWeaponLevel(level);
  }

  setDifficultyModifiers(opts: {
    fireRateMult: number;
    baseSpeechShieldReduction: number;
  }): void {
    this.difficultyFireRateMult = Math.max(
      0.5,
      Math.min(2.5, Number.isFinite(opts.fireRateMult) ? opts.fireRateMult : 1)
    );
    this.baseSpeechShieldReduction = Math.max(
      0.1,
      Math.min(
        0.75,
        Number.isFinite(opts.baseSpeechShieldReduction)
          ? opts.baseSpeechShieldReduction
          : ENGINE_CONSTANTS.SPEECH_SHIELD_REDUCTION
      )
    );
  }

  setEquipmentBonuses(bonuses: EquipmentBonuses): void {
    this.equipmentBonuses = { ...bonuses };
  }

  setBiomeModifiers(opts: { coinMult?: number; critBonus?: number }): void {
    this.biomeCoinMult = Math.max(
      0.5,
      Math.min(2.5, opts.coinMult ?? 1.0)
    );
    this.biomeCritBonus = Math.max(0, Math.min(0.5, opts.critBonus ?? 0));
  }

  setLowHpDesperation(active: boolean): void {
    this.lowHpDesperation = active;
  }

  getReadonlyProjectiles(): EnemyProjectileReadonly[] {
    const out: EnemyProjectileReadonly[] = [];
    for (let i = 0; i < this.enemyProjectiles.length; i++) {
      const p = this.enemyProjectiles[i];
      out.push({
        id: p.id,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        radius: p.radius,
        damage: p.damage,
        age: p.age,
        maxAge: p.maxAge,
        grazed: p.grazed,
        splitAtAge: p.splitAtAge,
      });
    }
    return out;
  }

  getReadonlyHazards(monsters?: readonly Monster[]): GroundHazardReadonly[] {
    const out: GroundHazardReadonly[] = [];
    for (let i = 0; i < this.groundHazards.length; i++) {
      const h = this.groundHazards[i];
      out.push({
        id: h.id,
        shape: h.shape,
        x1: h.x1,
        y1: h.y1,
        x2: h.x2,
        y2: h.y2,
        radius: h.radius,
        phase: h.phase,
        timeLeft: h.timeLeft,
        totalDuration: h.totalDuration,
        damage: h.damage,
      });
    }
    if (monsters) {
      for (let i = 0; i < monsters.length; i++) {
        const em = monsters[i].getEmergingHazard();
        if (em) out.push(em);
      }
    }
    return out;
  }

  getReadonlyPickups(): PickupReadonly[] {
    const out: PickupReadonly[] = [];
    for (let i = 0; i < this.dews.length; i++) {
      out.push({ x: this.dews[i].x, y: this.dews[i].y, kind: 'dew' });
    }
    for (let i = 0; i < this.coins.length; i++) {
      out.push({ x: this.coins[i].x, y: this.coins[i].y, kind: 'coin' });
    }
    return out;
  }

  getWeaponLevel(): number {
    return this.weaponLevel;
  }

  getWeaponAtkMultiplier(): number {
    const blacksmithMult = weaponAtkMultFromLevel(this.weaponLevel);
    const weaponDef = getWeaponDef(this.player.weaponId);
    const refineMult = getWeaponRefineDamageMult(this.player.weaponRefine);
    return blacksmithMult * weaponDef.damageMult * refineMult;
  }

  private getEffectiveHeroStats() {
    const lvStats = computeHeroLevelStats(
      this.player.heroLevel,
      this.player.config.baseAtk,
      this.player.config.maxHp
    );
    const weaponMult = this.getWeaponAtkMultiplier();
    const b = this.equipmentBonuses;
    const grazeRateMult = this.grazeFireRateTimer > 0 ? 1.12 : 1.0;
    return {
      effectiveAtk: lvStats.effectiveBaseAtk * weaponMult * (1 + b.atkPct),
      attackCadenceMult:
        lvStats.attackCadenceMult * (1 + b.fireRatePct) * grazeRateMult,
      critChanceBonus:
        lvStats.critChanceBonus +
        b.critChance +
        this.biomeCritBonus +
        (this.lowHpDesperation ? 0.15 : 0),
      critDmgBonus: b.critDmg,
    };
  }

  spendCoins(amount: number): boolean {
    const safe = Math.max(0, Math.round(amount));
    if (safe > this.collectedCoins) return false;
    this.collectedCoins -= safe;
    return true;
  }

  clearEnemyProjectiles(): void {
    for (const p of this.enemyProjectiles) {
      p.sprite.destroy();
    }
    this.enemyProjectiles.length = 0;
    this.groundHazards.length = 0;
    this.hazardGfx.clear();
  }

  private spawnEnemyProjectile(spec: MonsterProjectileSpawn): void {
    const texKey = this.assets.has(spec.textureKey)
      ? spec.textureKey
      : 'fx/proj_pollen';
    const sp = new Sprite(this.assets.get(texKey));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(spec.startX), Math.round(spec.startY));
    if (
      texKey === 'fx/proj_stinger' ||
      texKey === 'fx/proj_feather'
    ) {
      sp.rotation = Math.atan2(spec.vy, spec.vx);
    }
    this.fxLayer.addChild(sp);
    this.enemyProjectiles.push({
      id: `ep_${++this.enemyProjUid}`,
      textureKey: texKey,
      sprite: sp,
      x: spec.startX,
      y: spec.startY,
      vx: spec.vx,
      vy: spec.vy,
      radius: Math.max(3, spec.radius),
      damage: Math.max(1, Math.round(spec.damage)),
      age: 0,
      maxAge: spec.maxAge ?? 2.6,
      grazed: false,
      splitAtAge: spec.splitAtAge,
      splitPattern: spec.splitPattern,
      onHitSlowSec: spec.onHitSlowSec,
    });
  }

  private spawnGroundHazard(spec: MonsterHazardSpawn): void {
    const tel = Math.max(0.15, spec.telegraphSec);
    this.groundHazards.push({
      id: `hz_${++this.hazardUid}`,
      shape: spec.shape,
      x1: spec.x1,
      y1: spec.y1,
      x2: spec.x2,
      y2: spec.y2,
      radius: Math.max(8, spec.radius),
      phase: 'telegraph',
      timeLeft: tel,
      totalDuration: tel,
      activeSec: Math.max(0.25, spec.activeSec),
      damage: Math.max(1, Math.round(spec.damage)),
      tickIntervalSec: Math.max(0.2, spec.tickIntervalSec ?? 0.55),
      tickTimer: 0,
      colorHex: spec.colorHex ?? '#D9584E',
    });
  }

  private spawnDewPickup(x: number, y: number, healAmount = 12): void {
    const container = new Container();
    container.position.set(Math.round(x), Math.round(y));
    container.zIndex = Math.round(y);
    const texKey = this.assets.has('fx/pickup_dew')
      ? 'fx/pickup_dew'
      : 'ui/icon_heart';
    const sprite = new Sprite(this.assets.get(texKey));
    sprite.anchor.set(0.5, 0.5);
    container.addChild(sprite);
    this.entityLayer.addChild(container);

    const ang = Math.random() * Math.PI * 2;
    const spd = 22 + Math.random() * 28;
    this.dews.push({
      container,
      sprite,
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd * 0.65,
      z: 6,
      vz: 82 + Math.random() * 24,
      age: 0,
      magnetActive: false,
      healAmount,
    });
  }

  private spawnGrazeTag(x: number, y: number): void {
    if (!this.glyphs) return;
    const tex = this.glyphs.getGlyphTexture(
      pickL(this.locale, 'Graze!', '闪!'),
      {
        size: 8,
        fillHex: '#9BE0D8',
        outlineHex: '#3B2621',
        bold: true,
      }
    );
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(x), Math.round(y - 24));
    this.fxLayer.addChild(sp);
    this.grazeTags.push({
      sprite: sp,
      x,
      y: y - 24,
      age: 0,
      maxAge: 0.48,
    });
  }

  private triggerGrazeCounter(
    damage: number,
    monsters: readonly Monster[]
  ): void {
    if (damage <= 0 || this.player.dead) return;
    const target = this.targeting.findNearestMonster(
      this.player.x,
      this.player.y,
      monsters
    );
    if (!target) return;
    const sx = this.player.x;
    const sy = this.player.y - 12;
    this.fx.spawnPixelBeam(sx, sy, target.x, target.getCenterY(), {
      outerHex: '#9BE0D8',
      coreHex: '#FFD166',
      width: 3,
      maxAge: 0.16,
    });
    this.fx.spawnSparks(
      target.x,
      target.getCenterY(),
      ['#9BE0D8', '#FFD166', '#FFF8E7'],
      7,
      0.95
    );
    this.applyMonsterHit(
      target,
      Math.max(1, Math.round(damage)),
      target.x - sx,
      target.y - sy,
      5,
      false,
      undefined,
      false,
      true
    );
  }

  private spawnEnemyPollenOrb(opts: {
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    speed: number;
    damage: number;
  }): void {
    const dx = opts.targetX - opts.startX;
    const dy = opts.targetY - opts.startY;
    const len = Math.max(1, Math.hypot(dx, dy));
    this.spawnEnemyProjectile({
      textureKey: 'fx/proj_pollen',
      startX: opts.startX,
      startY: opts.startY,
      vx: (dx / len) * opts.speed,
      vy: (dy / len) * opts.speed,
      radius: 5,
      damage: opts.damage,
      maxAge: 2.8,
    });
  }

  private applyHeroDamage(rawDamage: number, srcX: number, srcY: number): void {
    if (this.player.dead) return;
    const mods = this.upgradeSystem.getModifiers();
    const b = this.equipmentBonuses;
    const effectiveSpeechReduction = Math.min(
      0.75,
      Math.max(this.baseSpeechShieldReduction, mods.speechShieldReduction) +
        b.speechShieldBonus
    );
    const invulnSec = ENGINE_CONSTANTS.HERO_INVULN_SEC + b.invulnBonusSec;

    const res = this.player.takeDamage(rawDamage, srcX, srcY, {
      invulnSec,
      armorDamageReduction: b.damageReduction,
      speechShieldReduction: effectiveSpeechReduction,
    });
    if (res) {
      this.audio.playHeroHurt(res.shielded);
      if (!res.waveShieldAbsorbed) {
        this.lighting.triggerRedVignette(res.shielded ? 0.35 : 0.72);
      } else {
        this.lighting.triggerGoldFlash(0.28);
      }
      this.callbacks.onRequestShake(res.shielded ? 2 : 3.2, 0.16);
      this.fx.spawnSparks(
        this.player.x,
        this.player.y - 14,
        res.shielded
          ? ['#9BE0D8', '#FFD166', '#FFF8E7']
          : ['#D9584E', '#FFF8E7'],
        res.shielded ? 8 : 6
      );

      // Equipment affix: Thorns Wave counter shockwave on hurt!
      if (b.thornsWaveDamage > 0 && this.currentMonstersRef.length > 0) {
        this.fx.spawnShockwaveSlam(this.player.x, this.player.y, 1.35);
        this.fx.spawnSparks(
          this.player.x,
          this.player.y - 10,
          ['#FFD166', '#E07A3A', '#FFF8E7'],
          12,
          1.2
        );
        for (let i = 0; i < this.currentMonstersRef.length; i++) {
          const m = this.currentMonstersRef[i];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - this.player.x, m.y - this.player.y);
          if (dist <= 78 + m.config.size * 0.4) {
            this.applyMonsterHit(
              m,
              Math.max(1, Math.round(b.thornsWaveDamage)),
              m.x - this.player.x,
              m.y - this.player.y,
              14,
              false,
              undefined,
              false,
              true
            );
          }
        }
      }

      this.bus.emit('combat:hero_hurt', {
        x: this.player.x,
        y: this.player.y,
        damage: res.dealt,
        shielded: res.shielded,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
      });

      if (res.died) {
        this.bus.emit('combat:hero_dead', {
          x: this.player.x,
          y: this.player.y,
        });
        this.callbacks.onHeroDied();
      }
    }
  }

  recordWowHighlight(item: WowHighlightItem): void {
    if (this.wowHighlights.length >= MAX_WOW_HIGHLIGHTS) {
      this.wowHighlights.shift();
    }
    this.wowHighlights.push({ ...item });
  }

  getMaxSingleUtteranceBullets(): number {
    return this.maxSingleUtteranceBullets;
  }

  getAvgNoveltyRatio(): number {
    if (this.validUtteranceCount <= 0) return 0;
    return Number((this.noveltySum / this.validUtteranceCount).toFixed(3));
  }

  getWowHighlights(): WowHighlightItem[] {
    return this.wowHighlights.map((item) => ({ ...item }));
  }

  getUtteranceLogShort(): Array<{ id: string; text: string }> {
    return this.utteranceLogShort.map((entry) => ({ ...entry }));
  }

  private getMaxBubbles(): number {
    return this.mode === 'topic'
      ? ENGINE_CONSTANTS.MAX_BUBBLES_TOPIC
      : ENGINE_CONSTANTS.MAX_BUBBLES_FREE;
  }

  private getStageScoreMult(): number {
    return Math.max(1, this.callbacks.getStageScoreMult?.() ?? 1);
  }

  addWowScoreBonus(legendary: boolean): number {
    const pts = Math.round((legendary ? 240 : 140) * this.getStageScoreMult());
    const gained = this.scoreSystem.addBonusScore(
      pts,
      legendary
        ? pickL(this.locale, 'Legendary Wow', '传说妙语')
        : pickL(this.locale, 'Wow Burst', '妙语爆发')
    );
    if (gained > 0) {
      this.fx.spawnEnergyFloat(
        this.player.x,
        this.player.y - 34,
        gained,
        legendary
          ? pickL(this.locale, 'Legendary Wow!', '传说妙语！')
          : pickL(this.locale, 'Wow!', '妙语！')
      );
    }
    return gained;
  }

  private applyBreakMasterHeal(): void {
    const mods = this.upgradeSystem.getModifiers();
    if (mods.breakHealHp <= 0 || this.player.dead) return;
    const healed = this.player.heal(mods.breakHealHp);
    if (healed > 0) {
      this.audio.playHeroHeal();
      this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
      this.bus.emit('combat:hero_healed', {
        x: this.player.x,
        y: this.player.y,
        amount: healed,
      });
    }
  }

  /**
   * Shatters Owl King / Cloud Guardian's active shield (Channel 2 keyword, Channel 3 AI, or REBUTTAL Wow).
   */
  breakBossShield(
    boss: Monster,
    channel: 'keyword' | 'ai'
  ): boolean {
    if (!boss.isAlive() || !boss.config.isBoss || boss.shieldHp <= 0) {
      return false;
    }
    const bubbleText = boss.bubble?.text ?? '';
    const bubbleY = boss.y - boss.config.size - 12;
    const broke = boss.forceBreakShield(
      ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC
    );
    if (!broke) return false;

    this.onBossShieldShatteredFx(boss, bubbleY, bubbleText, channel);
    return true;
  }

  /**
   * Channel 3 helper: triggers instant boss shield break on any alive shielded boss (e.g. REBUTTAL Wow).
   */
  breakActiveBossShield(
    monsters: readonly Monster[],
    channel: 'keyword' | 'ai' = 'ai'
  ): boolean {
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive() && m.config.isBoss && m.shieldHp > 0) {
        return this.breakBossShield(m, channel);
      }
    }
    return false;
  }

  private onBossShieldShatteredFx(
    boss: Monster,
    bubbleY: number,
    bubbleText: string,
    channel: 'keyword' | 'ai'
  ): void {
    if (bubbleText) {
      this.bubbleLayer.shatterBubble(boss.id, boss.x, bubbleY, bubbleText);
    }
    this.fx.spawnDefenseBreakBanner(boss.x, boss.y - boss.config.size - 10);
    this.fx.spawnSparks(
      boss.x,
      boss.getCenterY(),
      ['#A9D8EC', '#FFD166', '#FFF8E7', '#F7B3BE'],
      28,
      1.45
    );
    this.audio.playShieldBreak();
    this.lighting.triggerGoldFlash(0.5);
    this.callbacks.onRequestHitStop(0.05);
    this.callbacks.onRequestShake(4.5, 0.24);

    this.defenseBreaks += 1;
    const breakPts = this.scoreSystem.recordDefenseBreak(this.getStageScoreMult());
    this.fx.spawnEnergyFloat(
      boss.x,
      boss.y - boss.config.size - 20,
      breakPts,
      pickL(this.locale, 'Guard Break!', '破盾！')
    );
    this.applyBreakMasterHeal();

    this.bus.emit('combat:defense_break', {
      monsterId: boss.id,
      x: boss.x,
      y: boss.y,
      channel,
      bubbleText,
    });
    this.callbacks.onDefenseBreak?.({
      monsterId: boss.id,
      channel,
      bubbleText,
    });
  }

  /**
   * Stage 4 VINE_READY: rapidly magnetizes and collects all dropped coins on the deck.
   */
  collectAllCoinsFast(dt: number): void {
    if (this.player.dead) return;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      const dx = this.player.x - coin.x;
      const dy = this.player.y - 8 - coin.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const pull = 480 * dt;
        coin.x += (dx / dist) * Math.min(dist, pull);
        coin.y += (dy / dist) * Math.min(dist, pull);
      }
      const collected = coin.update(
        dt,
        { x: this.player.x, y: this.player.y },
        true
      );
      if (collected) {
        this.collectedCoins += coin.value;
        this.audio.playCoin();
        this.fx.spawnSparks(
          this.player.x,
          this.player.y - 12,
          ['#FFD166', '#FFF8E7'],
          4,
          0.6
        );
        this.bus.emit('combat:coin_collected', {
          x: coin.x,
          y: coin.y,
          amount: coin.value,
        });
        coin.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  getProjectileCount(): number {
    return (
      this.voiceBolts.length +
      this.wordBullets.length +
      this.enemyProjectiles.length
    );
  }

  getCoinCount(): number {
    return this.coins.length;
  }

  reset(): void {
    this.noveltyHistory.reset();
    this.kills = 0;
    this.collectedCoins = 0;
    this.defenseBreaks = 0;
    this.rangerCombo = 0;
    this.estimatedVineEnergyTotal = 0;
    this.maxSingleUtteranceBullets = 0;
    this.validUtteranceCount = 0;
    this.noveltySum = 0;
    this.wowHighlights.length = 0;
    this.utteranceLogShort.length = 0;
    this.voiceBoltCooldown = 0;
    this.stormDamageTimer = 0;
    this.grazeFireRateTimer = 0;
    this.grazeHealIcd = 0;
    this.knightCritHealIcd = 0;
    this.killHealCounter = 0;
    this.killHealIcd = 0;
    this.feverSplitParity = 0;
    this.lowHpDesperation = false;
    this.equipmentBonuses = { ...DEFAULT_EQUIPMENT_BONUSES };
    this.pendingVolley.length = 0;
    this.pendingWeaponEffects.length = 0;
    this.fx.renderWordStormTornados([]);
    this.fx.renderBossDiveLane(null);
    this.bubbleLayer.clear();

    for (const b of this.voiceBolts) b.destroy();
    this.voiceBolts.length = 0;

    for (const w of this.wordBullets) w.destroy();
    this.wordBullets.length = 0;

    for (const c of this.coins) c.destroy();
    this.coins.length = 0;

    for (const d of this.dews) d.container.destroy({ children: true });
    this.dews.length = 0;

    for (const gt of this.grazeTags) gt.sprite.destroy();
    this.grazeTags.length = 0;

    this.clearEnemyProjectiles();
  }

  countActiveBubbles(monsters: readonly Monster[]): number {
    let count = 0;
    for (let i = 0; i < monsters.length; i++) {
      if (monsters[i].isAlive() && monsters[i].bubble !== null) {
        count += 1;
      }
    }
    return count;
  }

  createBubble(opts: {
    monsterId?: string;
    kind: BubbleKind;
    text: string;
    counterKeywords: readonly string[];
    stubborn: boolean;
    tone?: 'sassy' | 'curious' | 'logic';
  }): MonsterBubble {
    return {
      id: `bub_${++this.bubbleUid}`,
      monsterId: opts.monsterId ?? '',
      kind: opts.kind,
      text: opts.text.trim(),
      counterKeywords: [...opts.counterKeywords],
      stubborn: opts.stubborn,
      tone: opts.tone,
    };
  }

  triggerDefenseBreak(monster: Monster, channel: 'keyword' | 'ai'): boolean {
    if (!monster.isAlive() || !monster.bubble) return false;
    if (monster.config.isBoss && monster.shieldHp > 0) {
      return this.breakBossShield(monster, channel);
    }

    const bubbleText = monster.bubble.text;
    const bubbleY = monster.y - monster.config.size - 12;

    this.bubbleLayer.shatterBubble(monster.id, monster.x, bubbleY, bubbleText);
    monster.applyDefenseBreak(ENGINE_CONSTANTS.DEFENSE_BREAK_STUN_SEC);
    this.fx.spawnDefenseBreakBanner(
      monster.x,
      monster.y - monster.config.size - 8
    );
    this.audio.playShieldBreak();
    this.callbacks.onRequestHitStop(0.035);
    this.callbacks.onRequestShake(3.2, 0.16);

    this.defenseBreaks += 1;
    const breakPts = this.scoreSystem.recordDefenseBreak(this.getStageScoreMult());
    this.fx.spawnEnergyFloat(
      monster.x,
      monster.y - monster.config.size - 18,
      breakPts,
      pickL(this.locale, 'Guard Break!', '破防！')
    );
    this.applyBreakMasterHeal();

    this.bus.emit('combat:defense_break', {
      monsterId: monster.id,
      x: monster.x,
      y: monster.y,
      channel,
      bubbleText,
    });
    this.callbacks.onDefenseBreak?.({
      monsterId: monster.id,
      channel,
      bubbleText,
    });
    return true;
  }

  applyAiCountersTargets(
    bubbleIds: readonly string[],
    monsters: readonly Monster[]
  ): number {
    if (bubbleIds.length === 0) return 0;
    const targetSet = new Set(bubbleIds);
    let broken = 0;

    if (targetSet.has('boss')) {
      if (this.breakActiveBossShield(monsters, 'ai')) {
        broken += 1;
      }
    }

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || !m.bubble) continue;
      if (targetSet.has(m.bubble.id)) {
        if (this.triggerDefenseBreak(m, 'ai')) {
          broken += 1;
        }
      }
    }
    return broken;
  }

  applyAiRebuttal(
    rebuttal: {
      text: string;
      tone?: 'sassy' | 'curious' | 'logic';
      counterKeywords: string[];
    },
    monsters: Monster[],
    spawnSquirrelFn: (bubble: MonsterBubble) => Monster | null
  ): Monster | null {
    const text = rebuttal.text.trim();
    if (!text) return null;

    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      return null;
    }

    // Prefer an alive squirrel without an existing bubble (nearest to hero)
    let bestSquirrel: Monster | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || m.kind !== 'squirrel' || m.bubble !== null) continue;
      const dSq = (m.x - this.player.x) ** 2 + (m.y - this.player.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSquirrel = m;
      }
    }

    const bubble = this.createBubble({
      monsterId: bestSquirrel?.id ?? '',
      kind: 'rebuttal',
      text,
      counterKeywords: rebuttal.counterKeywords,
      stubborn: true,
      tone: rebuttal.tone ?? 'sassy',
    });

    if (bestSquirrel) {
      bestSquirrel.attachBubble(bubble);
      return bestSquirrel;
    }

    return spawnSquirrelFn(bubble);
  }

  applyAiStrawman(
    strawman: { text: string; counterKeywords: string[] },
    monsters: readonly Monster[]
  ): Monster | null {
    const text = strawman.text.trim();
    if (!text) return null;

    let targetScarecrow: Monster | null = null;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive() && m.kind === 'scarecrow' && m.bubble === null) {
        targetScarecrow = m;
        break;
      }
    }
    if (!targetScarecrow) return null;

    // Respect max bubble cap; if full, recycle a non-stubborn parrot repeat bubble
    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      const parrotWithBubble = monsters.find(
        (m) => m.isAlive() && m.bubble?.kind === 'parrot_repeat'
      );
      if (parrotWithBubble) {
        parrotWithBubble.clearBubble();
      } else {
        return null;
      }
    }

    const bubble = this.createBubble({
      monsterId: targetScarecrow.id,
      kind: 'strawman',
      text,
      counterKeywords: strawman.counterKeywords,
      stubborn: true,
      tone: 'logic',
    });
    targetScarecrow.attachBubble(bubble);
    return targetScarecrow;
  }

  maybeAttachParrotRepeat(
    monster: Monster,
    lastUtteranceText: string,
    monsters: readonly Monster[]
  ): boolean {
    if (!monster.isAlive() || monster.kind !== 'parrot' || monster.bubble) {
      return false;
    }
    if (!lastUtteranceText.trim()) return false;
    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      return false;
    }
    if (Math.random() >= 0.3) return false;

    const stutter = buildParrotStutter(lastUtteranceText, this.locale);
    if (!stutter.trim()) return false;

    monster.attachBubble(
      this.createBubble({
        monsterId: monster.id,
        kind: 'parrot_repeat',
        text: stutter,
        counterKeywords: [],
        stubborn: false,
      })
    );
    return true;
  }

  grantBonusCoins(amount: number): void {
    const safe = Math.max(0, Math.round(amount));
    if (safe <= 0) return;
    this.collectedCoins += safe;
    this.audio.playCoin();
    this.fx.spawnSparks(
      this.player.x,
      this.player.y - 16,
      ['#FFD166', '#FFF8E7', '#FFF1B8'],
      12,
      1.15
    );
    this.bus.emit('combat:coin_collected', {
      x: this.player.x,
      y: this.player.y - 12,
      amount: safe,
    });
  }

  executeUltimateCard(card: UltimateCard, monsters: readonly Monster[]): void {
    if (this.player.dead) return;

    const passiveMult = this.wowSystem.getPassiveMultiplier(this.player.heroId);
    const legendaryMult = card.legendary ? 1.5 : 1.0;
    const heroStats = this.getEffectiveHeroStats();

    this.player.triggerUltimateCast();
    this.bus.emit('combat:card_cast', {
      kind: card.kind,
      quoteSnippet: card.quoteSnippet,
      legendary: card.legendary,
    });

    if (card.kind === 'meteor') {
      const quote =
        card.quoteSnippet.trim() ||
        (this.locale === 'en-US' ? 'Logic Meteor!' : '逻辑陨石！');
      this.fx.triggerMeteorAcornStrike(quote, card.legendary);
      this.fx.triggerWowScreenStrike(
        quote,
        card.wowType,
        this.player.x,
        this.player.y
      );
      this.lighting.triggerGoldFlash(card.legendary ? 0.95 : 0.8);
      this.audio.playMeteorImpact();
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.WOW_HITSTOP_SEC);
      this.callbacks.onRequestShake(6, 0.45);

      const dmg = Math.max(
        10,
        Math.round(heroStats.effectiveAtk * 7 * passiveMult * legendaryMult)
      );
      const impactLabel =
        quote.slice(0, 4) || pickL(this.locale, 'BOOM', '陨石');
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m.isAlive()) continue;
        this.applyMonsterHit(
          m,
          dmg,
          m.x - this.player.x,
          m.y - this.player.y,
          18,
          true,
          impactLabel,
          true
        );
      }
      return;
    }

    if (card.kind === 'storm') {
      this.wowSystem.startStorm(this.player.heroId, card.legendary);
      this.audio.playStormCast();
      this.lighting.triggerGoldFlash(card.legendary ? 0.65 : 0.45);
      this.callbacks.onRequestShake(3.2, 0.25);
      this.fx.spawnSparks(
        this.player.x,
        this.player.y - 14,
        ['#B5CF6A', '#FFD166', '#FFF8E7'],
        22,
        1.45
      );
      return;
    }

    // card.kind === 'frost' (STORY -> Frost Dew Freeze + Inspiration refill)
    const freezeSec = this.wowSystem.startFrost(
      this.player.heroId,
      card.legendary
    );
    const quote =
      card.quoteSnippet.trim() ||
      (this.locale === 'en-US' ? 'Frost Dew Freeze!' : '霜露冻结！');
    this.fx.triggerFrostWave(
      this.player.x,
      this.player.y,
      quote,
      card.legendary
    );
    this.lighting.triggerFrostFlash(card.legendary ? 0.9 : 0.75);
    this.audio.playFrostFreeze();
    this.callbacks.onRequestHitStop(0.04);
    this.callbacks.onRequestShake(3.0, 0.22);

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive()) {
        m.applyFreeze(freezeSec);
      }
    }
    this.callbacks.onRefillInspiration?.();
  }

  executeWowImmediate(
    kind: 'overload' | 'speechless',
    quote: string,
    legendary: boolean,
    monsters: readonly Monster[]
  ): void {
    if (this.player.dead) return;
    this.player.triggerUltimateCast();

    if (kind === 'overload') {
      this.fx.triggerOverloadColumn(
        this.player.x,
        this.player.y,
        quote,
        legendary
      );
      this.lighting.triggerGoldFlash(legendary ? 0.85 : 0.65);
      this.audio.playBuffChime();
      this.callbacks.onRequestShake(2.6, 0.2);
      return;
    }

    // speechless debuff: -50% speed & +25% incoming damage on all alive monsters
    const passiveMult = this.wowSystem.getPassiveMultiplier(this.player.heroId);
    const duration =
      ENGINE_CONSTANTS.WOW_SPEECHLESS_DURATION_SEC *
      passiveMult *
      (legendary ? 1.5 : 1.0);
    this.fx.triggerSpeechlessWave(
      this.player.x,
      this.player.y,
      quote,
      legendary
    );
    this.audio.playDebuffWave();
    this.callbacks.onRequestShake(2.8, 0.22);
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive()) {
        m.applySpeechless(duration);
      }
    }
  }

  /**
   * 0ms Voice Onset fallback: fires class-specific VoiceBolt (NO display word!)
   * respecting the hero's `voiceBoltRateCap`.
   */
  handleVoiceOnset(level: number, monsters: readonly Monster[]): void {
    if (this.player.dead || this.voiceBoltCooldown > 0) return;

    const heroStats = this.getEffectiveHeroStats();
    const rateCap = Math.max(
      1,
      this.player.config.voiceBoltRateCap *
        heroStats.attackCadenceMult *
        this.difficultyFireRateMult
    );
    this.voiceBoltCooldown = 1 / rateCap;

    const target = this.targeting.findNearestMonster(
      this.player.x,
      this.player.y,
      monsters
    );
    const targetX = target ? target.x : this.player.x + this.player.facing * 96;
    const targetY = target ? target.getCenterY() : this.player.y - 12;

    this.player.triggerAttack(targetX, targetY, false);
    this.swingParity *= -1;

    const tip = this.player.getWeaponTipWorldPos();
    const tier = this.player.weaponTier;
    const weaponDef = getWeaponDef(this.player.weaponId);
    const archetype = weaponDef.archetype;
    const refine = this.player.weaponRefine;
    const refineScale = 1 + Math.min(0.6, refine * 0.12);
    const buffDmgMult = this.wowSystem.getDamageMultiplier();
    const mods = this.upgradeSystem.getModifiers();
    // VoiceBolt is light 0ms fallback (~0.55x EffectiveAtk, boosted by Overload Buff & Booming Voice)
    const dmg = Math.max(
      1,
      Math.round(
        heroStats.effectiveAtk *
          0.55 *
          buffDmgMult *
          mods.voiceBoltDamageMult
      )
    );

    if (this.player.heroId === 'acorn_knight') {
      const slashTex = this.getKnightSlashTex(archetype, tier, false);
      if (archetype === 'melee_chain_lightning') {
        this.audio.playLightningZap();
      } else if (
        archetype === 'melee_heavy_flame' ||
        archetype === 'melee_dragon_wave'
      ) {
        this.audio.playCannonBoom();
      } else {
        this.audio.playSwordSlash(tier, false);
      }

      this.fx.spawnKnightMeleeSlash(
        tip.x,
        tip.y,
        this.player.aimAngle,
        tier,
        this.player.getLastSwingDir(),
        slashTex,
        (archetype === 'melee_heavy_flame' || archetype === 'melee_dragon_wave'
          ? 1.3
          : 1.0) * refineScale
      );

      if (archetype === 'melee_cross_wave') {
        for (const spread of [-0.22, 0.22]) {
          this.spawnVoiceBolt({
            heroId: 'acorn_knight',
            weaponTier: tier,
            weaponId: this.player.weaponId,
            weaponArchetype: archetype,
            weaponRefine: refine,
            startX: tip.x,
            startY: tip.y,
            targetX,
            targetY,
            damage: Math.max(1, Math.round(dmg * 0.72)),
            arcSign: spread < 0 ? -1 : 1,
            spreadAngle: spread,
          });
        }
      } else if (archetype === 'melee_dragon_wave') {
        for (const spread of [-0.24, 0.24]) {
          this.spawnVoiceBolt({
            heroId: 'acorn_knight',
            weaponTier: tier,
            weaponId: this.player.weaponId,
            weaponArchetype: archetype,
            weaponRefine: refine,
            startX: tip.x,
            startY: tip.y,
            targetX,
            targetY,
            damage: Math.max(1, Math.round(dmg * 0.78)),
            arcSign: this.player.getLastSwingDir(),
            spreadAngle: spread,
          });
        }
      } else {
        this.spawnVoiceBolt({
          heroId: 'acorn_knight',
          weaponTier: tier,
          weaponId: this.player.weaponId,
          weaponArchetype: archetype,
          weaponRefine: refine,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: dmg,
          arcSign: this.player.getLastSwingDir(),
        });
      }
    } else if (this.player.heroId === 'firefly_weaver') {
      if (archetype === 'mage_thunder_pillar') {
        this.executeThunderPillarStrike(
          targetX,
          targetY,
          dmg,
          false,
          refineScale,
          monsters
        );
      } else if (archetype === 'mage_prism_split') {
        this.executeAuroraPrismBeam(
          tip.x,
          tip.y,
          target,
          targetX,
          targetY,
          dmg,
          false,
          refineScale,
          monsters
        );
      } else if (archetype === 'mage_rune_meteor') {
        this.executeGenesisRuneCast(
          targetX,
          targetY,
          dmg,
          false,
          refineScale,
          2
        );
      } else if (archetype === 'mage_void_helix') {
        this.audio.playMageOrb(tier);
        const perOrb = Math.max(1, Math.round(dmg * 0.62));
        for (const sign of [-1, 1]) {
          this.spawnVoiceBolt({
            heroId: 'firefly_weaver',
            weaponTier: tier,
            weaponId: this.player.weaponId,
            weaponArchetype: archetype,
            weaponRefine: refine,
            startX: tip.x,
            startY: tip.y,
            targetX,
            targetY,
            targetMonsterId: target?.id,
            damage: perOrb,
            arcSign: sign,
          });
        }
        this.fx.spawnLightningChain(
          [
            { x: tip.x, y: tip.y },
            { x: targetX, y: targetY },
          ],
          '#C9A2E0',
          '#FFF1B8',
          2
        );
      } else {
        this.audio.playMageOrb(tier);
        const orbCount = tier === 5 ? 2 : 1;
        const perOrbDmg = Math.max(
          1,
          Math.round(dmg * (orbCount === 1 ? 1 : 0.65))
        );
        for (let k = 0; k < orbCount; k++) {
          this.spawnVoiceBolt({
            heroId: 'firefly_weaver',
            weaponTier: tier,
            weaponId: this.player.weaponId,
            weaponArchetype: archetype,
            weaponRefine: refine,
            startX: tip.x,
            startY: tip.y,
            targetX,
            targetY,
            targetMonsterId: target?.id,
            damage: perOrbDmg,
            arcSign: k === 0 ? this.swingParity : -this.swingParity,
            delaySec: k * 0.04,
          });
        }
      }
    } else {
      if (archetype === 'ranger_rail_beam') {
        this.executeRailgunBeam(
          tip.x,
          tip.y,
          targetX,
          targetY,
          dmg,
          false,
          refineScale,
          monsters
        );
      } else if (archetype === 'ranger_spread_bolt') {
        this.audio.playBowShot(false);
        this.fx.spawnFeatherBurst(tip.x, tip.y, false);
        const perBolt = Math.max(1, Math.round(dmg * 0.56));
        for (const spread of [-0.16, 0, 0.16]) {
          this.spawnVoiceBolt({
            heroId: 'feather_ranger',
            weaponTier: tier,
            weaponId: this.player.weaponId,
            weaponArchetype: archetype,
            weaponRefine: refine,
            startX: tip.x,
            startY: tip.y,
            targetX,
            targetY,
            damage: perBolt,
            spreadAngle: spread,
          });
        }
      } else if (archetype === 'ranger_aoe_bomb') {
        this.audio.playBowShot(true);
        this.spawnVoiceBolt({
          heroId: 'feather_ranger',
          weaponTier: tier,
          weaponId: this.player.weaponId,
          weaponArchetype: archetype,
          weaponRefine: refine,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: dmg,
        });
      } else if (archetype === 'ranger_boomerang') {
        this.audio.playBoomerangThrow();
        this.spawnVoiceBolt({
          heroId: 'feather_ranger',
          weaponTier: tier,
          weaponId: this.player.weaponId,
          weaponArchetype: archetype,
          weaponRefine: refine,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: Math.max(1, Math.round(dmg * 0.85)),
        });
      } else {
        this.audio.playBowShot(tier === 5 || archetype === 'ranger_arrow_rain');
        this.fx.spawnFeatherBurst(
          tip.x,
          tip.y,
          tier === 5 || archetype === 'ranger_arrow_rain'
        );
        this.spawnVoiceBolt({
          heroId: 'feather_ranger',
          weaponTier: tier,
          weaponId: this.player.weaponId,
          weaponArchetype: archetype,
          weaponRefine: refine,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: dmg,
        });
      }
    }

    this.bus.emit('voice:onset', { level });
    this.bus.emit('combat:hero_attack', {
      heroId: this.player.heroId,
      weaponTier: tier,
      kind: 'voice_bolt',
      isCrit: false,
      targetX,
      targetY,
    });
  }

  private spawnVoiceBolt(
    opts: ConstructorParameters<typeof VoiceBolt>[1]
  ): void {
    const bolt = new VoiceBolt(this.assets, opts);
    this.fxLayer.addChild(bolt.container);
    this.voiceBolts.push(bolt);
  }

  /**
   * Utterance arrival: runs Channel 1 instant keyword defense-break, density formula v2,
   * and queues anti-overflow staggered WordBullet volleys (boosted by Overload Buff).
   * Returns density + defense-break count so GameEngine can route WowSystem & AiQueueSystem.
   */
  handleUtterance(
    utterance: UtteranceResult,
    monsters: readonly Monster[]
  ): { density: DensityResult; brokenCount: number; instantLangScore: number } {
    const localeCfg = getLocaleConfig(this.locale);
    const mods = this.upgradeSystem.getModifiers();
    const isCharged = Boolean(utterance.isCharged);
    const chargeSec = isCharged ? Math.max(0, utterance.chargeSec || 0) : 0;

    const rawDensity = analyzeUtterance(
      utterance.text,
      localeCfg,
      this.noveltyHistory,
      {
        isCharged,
        chargeSec,
        bulletCapBonus: mods.bulletCapBonus,
      }
    );

    // For valid charged utterances, ensure multi-second charges produce juicy golden bursts
    // while strictly respecting density formula v2 (fillers remain invalid -> 0 bullets).
    let effectiveBulletCount = rawDensity.bulletCount;
    const maxChargedCap = 24 + mods.bulletCapBonus;
    if (isCharged && rawDensity.isValid && chargeSec >= 2) {
      const chargeFloor = Math.min(maxChargedCap, Math.round(chargeSec * 2.7));
      effectiveBulletCount = Math.min(
        maxChargedCap,
        Math.max(rawDensity.bulletCount, chargeFloor)
      );
    }

    const density: DensityResult =
      effectiveBulletCount === rawDensity.bulletCount
        ? rawDensity
        : { ...rawDensity, bulletCount: effectiveBulletCount };

    const impactWords = buildImpactWordsList(
      utterance.convertedWords,
      density.contentUnits,
      Math.max(1, density.bulletCount),
      this.locale
    );

    this.telemetry.setLastUtterance({
      rawText: utterance.text,
      cleanText: density.cleanText,
      contentUnitsCount: density.contentUnits.length,
      noveltyRatio: density.noveltyRatio,
      bulletCount: density.bulletCount,
      isValid: density.isValid,
      isCrit: density.isCrit,
      isWow: Boolean(utterance.isWow),
      isCharged,
      chargeSec,
      sttLatencyMs: utterance.sttLatencyMs,
      source: utterance.source,
      convertedWords:
        utterance.isWow ||
        density.isValid ||
        Boolean(utterance.convertedWords?.length)
          ? impactWords
          : [],
    });

    this.bus.emit('voice:utterance', { utterance, density });

    // Record Stage 6 run summary analytics for valid utterances
    if (density.isValid) {
      this.validUtteranceCount += 1;
      this.noveltySum += density.noveltyRatio;
      this.maxSingleUtteranceBullets = Math.max(
        this.maxSingleUtteranceBullets,
        density.bulletCount
      );
      const trimmedText = utterance.text.trim();
      if (trimmedText) {
        if (this.utteranceLogShort.length >= MAX_UTTERANCE_LOG_SHORT) {
          this.utteranceLogShort.shift();
        }
        this.utteranceLogShort.push({
          id: utterance.id,
          text: trimmedText.slice(0, 140),
        });
      }
    }

    let instantLangScore = 0;

    if (this.player.dead) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: 0, instantLangScore };
    }

    // V1.1 / V1.3: 0ms instant language density score & Fever charging on valid utterances
    if (density.isValid) {
      instantLangScore = this.scoreSystem.recordUtteranceDensity(density, {
        isCharged,
        feverExtendSec: this.equipmentBonuses.feverExtendSec,
      });
    }

    // Stage 3 Channel 1 (0ms instant): scan alive monsters with counterKeywords
    const brokenMonsters: Monster[] = [];
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || !m.bubble || m.bubble.counterKeywords.length === 0) {
        continue;
      }
      const match = matchesCounterKeywords(
        utterance.text,
        m.bubble.counterKeywords,
        this.locale
      );
      if (match.matched && this.triggerDefenseBreak(m, 'keyword')) {
        brokenMonsters.push(m);
      }
    }

    // Branch A: Explicit Wow demo utterance -> handled via WowSystem in GameEngine
    if (utterance.isWow) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: brokenMonsters.length, instantLangScore };
    }

    // Branch B: Valid converted utterance (or instant keyword defense break!) -> WordBullet volley
    const hasExplicitWords = Boolean(
      utterance.convertedWords && utterance.convertedWords.length > 0
    );
    if (!density.isValid && !hasExplicitWords && brokenMonsters.length === 0) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: 0, instantLangScore };
    }

    const heroStats = this.getEffectiveHeroStats();
    const buffDmgMult = this.wowSystem.getDamageMultiplier();
    const buffBulletMult = this.wowSystem.getBulletCountMultiplier();

    const baseBullets = Math.max(
      brokenMonsters.length > 0 ? 2 : 1,
      density.bulletCount || utterance.convertedWords?.length || 1
    );
    const bulletCount = Math.min(
      28 + mods.bulletCapBonus * 2,
      baseBullets * buffBulletMult
    );
    if (density.isValid) {
      this.maxSingleUtteranceBullets = Math.max(
        this.maxSingleUtteranceBullets,
        bulletCount
      );
    }

    const totalCritChance = Math.min(
      0.85,
      heroStats.critChanceBonus + mods.critChanceBonus
    );
    const bonusCritRoll = !density.isCrit && Math.random() < totalCritChance;
    const isVolleyCrit = density.isCrit || bonusCritRoll;
    const critMult = isVolleyCrit
      ? 1.45 + mods.critDamageBonus + heroStats.critDmgBonus
      : 1.0;

    const chargeMultAdd = isCharged ? mods.chargeBonusAdd : 0;
    const perBulletDmg = Math.max(
      1,
      Math.round(
        heroStats.effectiveAtk *
          Math.max(0.85, density.bulletDamageMult + chargeMultAdd) *
          critMult *
          buffDmgMult *
          mods.bulletDamageMult
      )
    );

    // Stage 2: Breathless Chant charged release burst FX
    if (isCharged) {
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.CHARGE_BURST_HITSTOP_SEC);
      this.callbacks.onRequestShake(ENGINE_CONSTANTS.CHARGE_BURST_SHAKE_PX, 0.34);
      this.fx.triggerChargeBurstRing(this.player.x, this.player.y, chargeSec);
      this.lighting.triggerGoldFlash(0.75);
      this.audio.playChargeBurst();
      this.player.triggerChargeBurst();
    }

    // Acorn Knight passive: high-density crit heals +5 HP (with 3.5s ICD in V1.3!)
    if (
      this.player.heroId === 'acorn_knight' &&
      density.isCrit &&
      this.knightCritHealIcd <= 0
    ) {
      const healed = this.player.heal(ENGINE_CONSTANTS.KNIGHT_CRIT_HEAL);
      if (healed > 0) {
        this.knightCritHealIcd = ENGINE_CONSTANTS.KNIGHT_CRIT_HEAL_ICD_SEC;
        this.audio.playHeroHeal();
        this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
        this.bus.emit('combat:hero_healed', {
          x: this.player.x,
          y: this.player.y,
          amount: healed,
        });
      }
    }

    // Route ALL word bullets preferentially to defense-broken monster(s)!
    const targets: Array<Monster | null> =
      brokenMonsters.length > 0
        ? Array.from(
            { length: bulletCount },
            (_, idx) => brokenMonsters[idx % brokenMonsters.length] ?? null
          )
        : this.targeting.allocateWordTargets(
            this.player.x,
            this.player.y,
            bulletCount,
            perBulletDmg,
            monsters
          );

    const wordsPool =
      impactWords.length > 0
        ? impactWords
        : [
            density.cleanText.slice(0, 4) ||
              utterance.text.trim().slice(0, 4) ||
              pickL(this.locale, 'VOX', '言灵'),
          ];

    const staggerSec =
      (isCharged ? 0.03 : ENGINE_CONSTANTS.WORD_BULLET_STAGGER_SEC) /
      Math.min(1.5, heroStats.attackCadenceMult);

    for (let i = 0; i < bulletCount; i++) {
      const target = targets[i];
      this.pendingVolley.push({
        delay: i * staggerSec,
        targetMonsterId: target?.id,
        fallbackX: target
          ? target.x
          : this.player.x + this.player.facing * 110,
        fallbackY: target ? target.getCenterY() : this.player.y - 12,
        damage: perBulletDmg,
        impactWord: wordsPool[i % wordsPool.length],
        isCrit: isVolleyCrit || brokenMonsters.length > 0,
        isGolden: isCharged || isVolleyCrit || brokenMonsters.length > 0,
      });
    }

    this.callbacks.onUtteranceProcessed?.({
      density,
      utterance,
      instantLangScore,
    });

    return { density, brokenCount: brokenMonsters.length, instantLangScore };
  }

  private fireQueuedWordShot(
    shot: QueuedWordShot,
    monsters: readonly Monster[]
  ): void {
    if (this.player.dead) return;

    // Resolve live target or retarget nearest alive monster if original died
    let target = shot.targetMonsterId
      ? monsters.find((m) => m.id === shot.targetMonsterId && m.isAlive()) ??
        null
      : null;
    if (!target) {
      target = this.targeting.findNearestMonster(
        this.player.x,
        this.player.y,
        monsters
      );
    }

    const targetX = target ? target.x : shot.fallbackX;
    const targetY = target ? target.getCenterY() : shot.fallbackY;

    // Ranger 5-stack Golden Feather Heavy Arrow passive!
    let isHeavyGoldenArrow = false;
    let damage = shot.damage;
    let isCrit = shot.isCrit;
    let isGolden = shot.isGolden;

    if (this.player.heroId === 'feather_ranger') {
      this.rangerCombo += 1;
      if (this.rangerCombo >= ENGINE_CONSTANTS.RANGER_GOLDEN_COMBO) {
        this.rangerCombo = 0;
        isHeavyGoldenArrow = true;
        isCrit = true;
        isGolden = true;
        const heroStats = this.getEffectiveHeroStats();
        damage = Math.max(damage, Math.round(heroStats.effectiveAtk * 3.0));
      }
    }

    this.player.triggerAttack(targetX, targetY, isCrit);
    this.swingParity *= -1;
    const tip = this.player.getWeaponTipWorldPos();
    const tier = this.player.weaponTier;
    const weaponDef = getWeaponDef(this.player.weaponId);
    const archetype = weaponDef.archetype;
    const refine = this.player.weaponRefine;
    const refineScale = 1 + Math.min(0.6, refine * 0.12);

    const pushWordBullet = (extra?: {
      spreadAngle?: number;
      arcSign?: number;
      damageScale?: number;
      includeWord?: boolean;
    }) => {
      const bullet = new WordBullet(this.assets, {
        heroId: this.player.heroId,
        weaponTier: tier,
        weaponId: this.player.weaponId,
        weaponArchetype: archetype,
        weaponRefine: refine,
        startX: tip.x,
        startY: tip.y,
        targetX,
        targetY,
        targetMonsterId: target?.id,
        damage: Math.max(1, Math.round(damage * (extra?.damageScale ?? 1))),
        impactWord: extra?.includeWord === false ? '' : shot.impactWord,
        isCrit,
        isGolden,
        isHeavyGoldenArrow,
        arcSign: extra?.arcSign ?? this.swingParity,
        spreadAngle: extra?.spreadAngle,
      });
      this.fxLayer.addChild(bullet.container);
      this.wordBullets.push(bullet);
    };

    if (this.player.heroId === 'acorn_knight') {
      const slashTex = this.getKnightSlashTex(archetype, isCrit ? 5 : tier, isCrit);
      if (archetype === 'melee_chain_lightning') {
        this.audio.playLightningZap();
      } else if (
        archetype === 'melee_heavy_flame' ||
        archetype === 'melee_dragon_wave'
      ) {
        this.audio.playCannonBoom();
      } else if (archetype === 'melee_cross_wave') {
        this.audio.playLaserRail();
      } else {
        this.audio.playSwordSlash(tier, isCrit);
      }

      this.fx.spawnKnightMeleeSlash(
        tip.x,
        tip.y,
        this.player.aimAngle,
        isCrit ? 5 : tier,
        this.player.getLastSwingDir(),
        slashTex,
        (archetype === 'melee_heavy_flame' || archetype === 'melee_dragon_wave'
          ? 1.4
          : 1.1) * refineScale
      );

      if (archetype === 'melee_cross_wave') {
        pushWordBullet({ spreadAngle: -0.22, arcSign: -1, damageScale: 0.72, includeWord: true });
        pushWordBullet({ spreadAngle: 0.22, arcSign: 1, damageScale: 0.72, includeWord: false });
      } else if (archetype === 'melee_dragon_wave') {
        pushWordBullet({ spreadAngle: 0, arcSign: this.swingParity, damageScale: 0.85, includeWord: true });
        pushWordBullet({ spreadAngle: -0.32, arcSign: -1, damageScale: 0.65, includeWord: false });
        pushWordBullet({ spreadAngle: 0.32, arcSign: 1, damageScale: 0.65, includeWord: false });
        this.callbacks.onRequestShake(3.2, 0.14);
      } else {
        pushWordBullet();
      }
    } else if (this.player.heroId === 'firefly_weaver') {
      if (archetype === 'mage_thunder_pillar') {
        this.executeThunderPillarStrike(
          targetX,
          targetY,
          damage,
          isCrit,
          refineScale,
          monsters,
          shot.impactWord,
          isGolden,
          true
        );
      } else if (archetype === 'mage_prism_split') {
        this.executeAuroraPrismBeam(
          tip.x,
          tip.y,
          target,
          targetX,
          targetY,
          damage,
          isCrit,
          refineScale,
          monsters,
          shot.impactWord,
          isGolden,
          true
        );
      } else if (archetype === 'mage_rune_meteor') {
        this.executeGenesisRuneCast(
          targetX,
          targetY,
          damage,
          isGolden,
          refineScale,
          3,
          shot.impactWord
        );
      } else if (archetype === 'mage_void_helix') {
        this.audio.playMageOrb(tier);
        pushWordBullet({ arcSign: -1, damageScale: 0.68, includeWord: true });
        pushWordBullet({ arcSign: 1, damageScale: 0.68, includeWord: false });
        this.fx.spawnLightningChain(
          [
            { x: tip.x, y: tip.y },
            { x: targetX, y: targetY },
          ],
          '#C9A2E0',
          '#FFD166',
          3
        );
      } else {
        this.audio.playMageOrb(tier);
        pushWordBullet();
      }
    } else {
      if (archetype === 'ranger_rail_beam') {
        this.executeRailgunBeam(
          tip.x,
          tip.y,
          targetX,
          targetY,
          damage,
          isCrit,
          refineScale,
          monsters,
          shot.impactWord,
          isGolden,
          true
        );
      } else if (archetype === 'ranger_spread_bolt') {
        this.audio.playBowShot(isGolden || isHeavyGoldenArrow);
        this.fx.spawnFeatherBurst(tip.x, tip.y, isGolden || isHeavyGoldenArrow);
        pushWordBullet({ spreadAngle: 0, damageScale: 0.64, includeWord: true });
        pushWordBullet({ spreadAngle: -0.17, damageScale: 0.56, includeWord: false });
        pushWordBullet({ spreadAngle: 0.17, damageScale: 0.56, includeWord: false });
      } else if (archetype === 'ranger_aoe_bomb') {
        this.audio.playBowShot(true);
        pushWordBullet();
      } else if (archetype === 'ranger_boomerang') {
        this.audio.playBoomerangThrow();
        pushWordBullet();
      } else {
        this.audio.playBowShot(isGolden || isHeavyGoldenArrow);
        this.fx.spawnFeatherBurst(tip.x, tip.y, isGolden || isHeavyGoldenArrow);
        pushWordBullet();
      }
    }

    // Speech Flow Fever bonus: extra golden split projectile on alternating shots!
    if (this.scoreSystem.isFeverActive()) {
      this.feverSplitParity += 1;
      if (this.feverSplitParity % 2 === 1) {
        const splitSide = this.feverSplitParity % 4 === 1 ? 0.16 : -0.16;
        pushWordBullet({
          spreadAngle: splitSide,
          arcSign: splitSide > 0 ? 1 : -1,
          damageScale: 0.55,
          includeWord: false,
        });
      }
    }

    this.bus.emit('combat:hero_attack', {
      heroId: this.player.heroId,
      weaponTier: tier,
      kind: 'word_bullet',
      isCrit,
      targetX,
      targetY,
    });
  }

  private getKnightSlashTex(
    archetype: WeaponArchetype,
    tier: WeaponTier,
    isCrit: boolean
  ): string {
    switch (archetype) {
      case 'melee_heavy_flame':
        return 'fx/slash_flame';
      case 'melee_bleed_saw':
        return 'fx/slash_thorn';
      case 'melee_chain_lightning':
        return 'fx/lightning_arc';
      case 'melee_cross_wave':
        return 'fx/slash_cross';
      case 'melee_dragon_wave':
        return 'fx/slash_dragon';
      default:
        return tier === 5
          ? 'fx/slash_lv5'
          : isCrit || tier === 3
            ? 'fx/slash_crit'
            : 'fx/slash_arc';
    }
  }

  /** V1.1-P4: Thunder Claymore chain lightning jumping to 2-3 nearby monsters */
  private triggerChainLightning(
    source: Monster,
    baseDamage: number,
    isCrit: boolean,
    monsters: readonly Monster[]
  ): void {
    const chainPts: Array<{ x: number; y: number }> = [
      { x: source.x, y: source.getCenterY() },
    ];
    const visited = new Set<string>([source.id]);
    let curr = source;
    const maxJumps = isCrit ? 3 : 2;
    const jumpDmg = Math.max(1, Math.round(baseDamage * 0.65));

    for (let hop = 0; hop < maxJumps; hop++) {
      let best: Monster | null = null;
      let bestDistSq = 140 * 140;
      for (let i = 0; i < monsters.length; i++) {
        const cand = monsters[i];
        if (!cand.isAlive() || visited.has(cand.id)) continue;
        const dSq = (cand.x - curr.x) ** 2 + (cand.y - curr.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = cand;
        }
      }
      if (!best) break;
      visited.add(best.id);
      chainPts.push({ x: best.x, y: best.getCenterY() });
      this.applyMonsterHit(
        best,
        jumpDmg,
        best.x - curr.x,
        best.y - curr.y,
        4,
        false,
        undefined,
        false,
        true
      );
      curr = best;
    }

    if (chainPts.length >= 2) {
      this.audio.playLightningZap();
      this.fx.spawnLightningChain(chainPts, '#A9D8EC', '#FFF8E7', 3);
    }
  }

  /** V1.1-P4: Storm Scepter instant overhead pixel thunder pillar */
  private executeThunderPillarStrike(
    x: number,
    y: number,
    damage: number,
    isCrit: boolean,
    scale: number,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean,
    isWordBullet = false
  ): void {
    this.audio.playLightningZap();
    this.fx.spawnThunderPillar(x, y, scale);
    const radius = Math.round(38 * scale);
    let poppedWord = false;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const dist = Math.hypot(m.x - x, m.getCenterY() - y);
      if (dist <= radius + m.config.size * 0.4) {
        if (isWordBullet && !poppedWord) {
          this.callbacks.onWordBulletHit?.();
        }
        const word = !poppedWord ? impactWord : undefined;
        if (word) poppedWord = true;
        this.applyMonsterHit(
          m,
          dist <= 18 ? damage : Math.max(1, Math.round(damage * 0.72)),
          m.x - x,
          m.y - y,
          8,
          isCrit && dist <= 18,
          word,
          isWordGolden
        );
      }
    }
  }

  /** V1.1-P4: Aurora Prism Staff main 3-color beam + 3-way refraction split */
  private executeAuroraPrismBeam(
    startX: number,
    startY: number,
    primary: Monster | null,
    targetX: number,
    targetY: number,
    damage: number,
    isCrit: boolean,
    scale: number,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean,
    isWordBullet = false
  ): void {
    this.audio.playLaserRail();
    const hx = primary ? primary.x : targetX;
    const hy = primary ? primary.getCenterY() : targetY;
    this.fx.spawnPixelBeam(startX, startY, hx, hy, {
      outerHex: '#9BE0D8',
      coreHex: '#FFF8E7',
      width: Math.round(6 * scale),
      maxAge: 0.24,
    });
    this.fx.spawnPixelBeam(startX, startY, hx, hy, {
      outerHex: '#C9A2E0',
      coreHex: '#FFD166',
      width: Math.round(3 * scale),
      maxAge: 0.2,
    });
    this.fx.spawnWeaponBurstSprite('fx/burst_aurora', hx, hy, {
      startScale: 0.65 * scale,
      endScale: 1.45 * scale,
      maxAge: 0.28,
      spin: 2.2,
    });

    if (primary && primary.isAlive()) {
      if (isWordBullet) this.callbacks.onWordBulletHit?.();
      this.applyMonsterHit(
        primary,
        damage,
        hx - startX,
        hy - startY,
        7,
        isCrit,
        impactWord,
        isWordGolden
      );
    }

    // Refract to up to 3 nearby enemies!
    const candidates = monsters
      .filter((m) => m.isAlive() && m !== primary)
      .map((m) => ({ m, d: Math.hypot(m.x - hx, m.getCenterY() - hy) }))
      .filter((e) => e.d <= 160 * scale)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);

    const splitColors = ['#9BE0D8', '#C9A2E0', '#FFD166'] as const;
    const splitDmg = Math.max(1, Math.round(damage * 0.68));
    for (let i = 0; i < candidates.length; i++) {
      const m = candidates[i].m;
      this.fx.spawnPixelBeam(hx, hy, m.x, m.getCenterY(), {
        outerHex: splitColors[i % splitColors.length],
        coreHex: '#FFF8E7',
        width: 4,
        maxAge: 0.22,
      });
      this.applyMonsterHit(m, splitDmg, m.x - hx, m.y - hy, 5, false);
    }
  }

  /** V1.1-P4: Genesis Codex spinning golden rune circle + 3 consecutive starfalls */
  private executeGenesisRuneCast(
    x: number,
    y: number,
    damage: number,
    isGolden: boolean,
    scale: number,
    burstCount: number,
    impactWord?: string
  ): void {
    this.audio.playBuffChime();
    this.fx.spawnGenesisRuneCircle(x, y, scale);
    const perBurstDmg = Math.max(1, Math.round(damage * 0.68));
    for (let i = 0; i < burstCount; i++) {
      const ang = (i / Math.max(1, burstCount)) * Math.PI * 2 + Math.random();
      const off = i === 0 ? 0 : 18;
      this.pendingWeaponEffects.push({
        kind: 'genesis_starfall',
        delay: 0.14 + i * 0.14,
        x: x + Math.cos(ang) * off,
        y: y + Math.sin(ang) * off * 0.7,
        radius: Math.round(52 * scale),
        damage: perBurstDmg,
        scale,
        impactWord: i === 0 ? impactWord : undefined,
        isGolden,
      });
    }
  }

  /** V1.1-P4: Goldfeather Railbow full-screen piercing golden railgun beam */
  private executeRailgunBeam(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    damage: number,
    isCrit: boolean,
    scale: number,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean,
    isWordBullet = false
  ): void {
    this.audio.playLaserRail();
    const dx = targetX - startX;
    const dy = targetY - startY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const beamLen = 720;
    const endX = startX + ux * beamLen;
    const endY = startY + uy * beamLen;

    this.fx.spawnPixelBeam(startX, startY, endX, endY, {
      outerHex: '#FFD166',
      coreHex: '#FFF8E7',
      width: Math.round((isCrit ? 8 : 6) * scale),
      maxAge: 0.26,
      sonicRings: true,
    });
    this.callbacks.onRequestShake(isCrit ? 3.2 : 2.0, 0.12);

    const beamHalfWidth = 18 * scale;
    let poppedWord = false;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const mx = m.x - startX;
      const my = m.getCenterY() - startY;
      const proj = mx * ux + my * uy;
      if (proj < -6 || proj > beamLen) continue;
      const perpDist = Math.abs(mx * -uy + my * ux);
      if (perpDist <= beamHalfWidth + m.config.size * 0.35) {
        if (isWordBullet && !poppedWord) {
          this.callbacks.onWordBulletHit?.();
        }
        const word = !poppedWord ? impactWord : undefined;
        if (word) poppedWord = true;
        this.applyMonsterHit(
          m,
          damage,
          ux,
          uy,
          9,
          isCrit,
          word,
          isWordGolden
        );
      }
    }
  }

  /** V1.1-P4: Blast Pinecone Cannon 54px fireball AoE explosion */
  private detonatePineconeBomb(
    x: number,
    y: number,
    damage: number,
    knockback: number,
    radius: number,
    isCrit: boolean,
    scale: number,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean
  ): void {
    this.audio.playCannonBoom();
    this.fx.spawnWeaponBurstSprite('fx/burst_explosion', x, y, {
      startScale: 0.75 * scale,
      endScale: 1.65 * scale,
      maxAge: 0.32,
    });
    this.fx.spawnShockwaveSlam(x, y + 4, 1.35 * scale);
    this.fx.spawnSparks(
      x,
      y,
      ['#FFD166', '#E07A3A', '#D9584E', '#FFF8E7'],
      16,
      1.35
    );
    this.callbacks.onRequestShake(3.6, 0.16);

    let poppedWord = false;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const dist = Math.hypot(m.x - x, m.getCenterY() - y);
      if (dist <= radius + m.config.size * 0.4) {
        const word = !poppedWord ? impactWord : undefined;
        if (word) poppedWord = true;
        this.applyMonsterHit(
          m,
          dist <= radius * 0.5 ? damage : Math.max(1, Math.round(damage * 0.8)),
          m.x - x,
          m.y - y,
          knockback,
          isCrit && dist <= radius * 0.5,
          word,
          isWordGolden
        );
      }
    }
  }

  /** V1.1-P4: Skyfall Divine Bow queues 6 falling divine light arrows around impact */
  private queueSkyfallRain(
    x: number,
    y: number,
    baseDamage: number,
    scale: number,
    count = 6
  ): void {
    const perArrowDmg = Math.max(1, Math.round(baseDamage * 0.45));
    const spreadRad = 54 * scale;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 12 + Math.random() * spreadRad;
      this.pendingWeaponEffects.push({
        kind: 'skyfall_arrow',
        delay: 0.05 + i * 0.055,
        x: Math.max(40, Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 40, x + Math.cos(ang) * dist)),
        y: Math.max(60, Math.min(ENGINE_CONSTANTS.LOGICAL_HEIGHT - 40, y + Math.sin(ang) * dist * 0.72)),
        damage: perArrowDmg,
        scale,
      });
    }
  }

  /** Shared on-hit hook for Knight & Ranger bespoke weapon special effects */
  private triggerWeaponOnHitSpecial(
    weaponArchetype: WeaponArchetype,
    monster: Monster,
    damage: number,
    isCrit: boolean,
    refineScale: number,
    monsters: readonly Monster[],
    isWordBullet: boolean
  ): void {
    if (weaponArchetype === 'melee_heavy_flame') {
      this.fx.spawnSparks(
        monster.x,
        monster.getCenterY(),
        ['#F5A84A', '#E07A3A', '#FFD166'],
        8,
        1.15
      );
    } else if (weaponArchetype === 'melee_bleed_saw') {
      const bonus = monster.brokenVulnerable ? 0.65 : 0.45;
      this.pendingWeaponEffects.push({
        kind: 'saw_rend',
        delay: 0.12,
        monsterId: monster.id,
        damage: Math.max(1, Math.round(damage * bonus)),
        isCrit: false,
      });
    } else if (weaponArchetype === 'melee_chain_lightning') {
      this.triggerChainLightning(monster, damage, isCrit, monsters);
    } else if (weaponArchetype === 'melee_dragon_wave') {
      this.fx.spawnShockwaveSlam(monster.x, monster.y, 1.15 * refineScale);
      this.fx.spawnSparks(
        monster.x,
        monster.getCenterY(),
        ['#D9584E', '#FFD166', '#E07A3A'],
        10,
        1.25
      );
      if (isCrit) {
        this.lighting.triggerGoldFlash(0.25);
      }
    } else if (weaponArchetype === 'ranger_arrow_rain' && isWordBullet) {
      this.queueSkyfallRain(
        monster.x,
        monster.getCenterY(),
        damage,
        refineScale,
        6
      );
    }
  }

  private maybeSpawnEchoRicochet(
    sourceMonster: Monster,
    sourceBullet: WordBullet,
    monsters: readonly Monster[]
  ): void {
    if (this.ricochetBullets.has(sourceBullet)) return;
    const mods = this.upgradeSystem.getModifiers();
    const feverBonus = this.scoreSystem.isFeverActive() ? 0.45 : 0;
    const chance = Math.min(0.9, mods.ricochetChance + feverBonus);
    if (chance <= 0 || Math.random() >= chance) {
      return;
    }

    let best: Monster | null = null;
    let bestDistSq = 185 * 185;
    for (let i = 0; i < monsters.length; i++) {
      const cand = monsters[i];
      if (!cand.isAlive() || cand.id === sourceMonster.id) continue;
      const dSq =
        (cand.x - sourceMonster.x) ** 2 + (cand.y - sourceMonster.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = cand;
      }
    }
    if (!best) return;

    const ricochet = new WordBullet(this.assets, {
      heroId: this.player.heroId,
      weaponTier: this.player.weaponTier,
      startX: sourceMonster.x,
      startY: sourceMonster.getCenterY(),
      targetX: best.x,
      targetY: best.getCenterY(),
      targetMonsterId: best.id,
      damage: Math.max(1, Math.round(sourceBullet.damage * 0.72)),
      impactWord: sourceBullet.impactWord,
      isCrit: sourceBullet.isCrit,
      isGolden: true,
      arcSign: -this.swingParity,
    });
    ricochet.registerHit(sourceMonster.id);
    this.ricochetBullets.add(ricochet);
    this.fxLayer.addChild(ricochet.container);
    this.wordBullets.push(ricochet);
  }

  private applyMonsterHit(
    monster: Monster,
    damage: number,
    dirX: number,
    dirY: number,
    knockForce: number,
    isCrit: boolean,
    impactWord?: string,
    isWordGolden?: boolean,
    fromChain = false
  ): void {
    if (!monster.isAlive()) return;

    const prevBubbleText = monster.bubble?.text ?? '';
    const prevBubbleY = monster.y - monster.config.size - 12;
    const mods = this.upgradeSystem.getModifiers();
    const effectiveBreakVuln =
      mods.breakVulnMult + this.equipmentBonuses.breakDmgBonus;

    const {
      dealt,
      wasStubborn,
      hitShield,
      shieldJustBroke,
      armorJustShattered,
    } = monster.takeDamage(
      damage,
      dirX,
      dirY,
      knockForce,
      isCrit,
      effectiveBreakVuln
    );

    if (
      isCrit &&
      !fromChain &&
      !wasStubborn &&
      !hitShield &&
      this.equipmentBonuses.critChainChance > 0 &&
      this.currentMonstersRef.length > 0 &&
      Math.random() < this.equipmentBonuses.critChainChance
    ) {
      this.triggerChainLightning(monster, damage, false, this.currentMonstersRef);
    }

    if (shieldJustBroke) {
      this.onBossShieldShatteredFx(monster, prevBubbleY, prevBubbleText, 'keyword');
    } else if (armorJustShattered) {
      this.audio.playShieldBreak();
      this.fx.spawnSparks(
        monster.x,
        monster.getCenterY(),
        ['#A9D8EC', '#4F81BD', '#FFF8E7'],
        14,
        1.25
      );
    } else if (hitShield) {
      this.audio.playHit(false);
    } else if (wasStubborn) {
      this.audio.playStubbornBlock();
      this.fx.spawnStubbornTag(monster.x, monster.y - monster.config.size - 2);
    } else {
      this.audio.playHit(isCrit);
    }

    const hitY = monster.getCenterY();
    const sparkPalette = hitShield
      ? ['#A9D8EC', '#FFD166', '#FFF8E7']
      : wasStubborn
        ? ['#DFC9A4', '#8A6244', '#FFF8E7']
        : isCrit
          ? ['#FFD166', '#FFF8E7', monster.config.sparkColors[0]]
          : [
              monster.config.sparkColors[0],
              monster.config.sparkColors[1],
              '#FFF8E7',
            ];
    this.fx.spawnSparks(monster.x, hitY, sparkPalette, isCrit ? 10 : 6);
    this.fx.spawnDamageNumber(
      monster.id,
      monster.x,
      monster.y - monster.config.size,
      dealt,
      isCrit && !wasStubborn && !hitShield
    );

    // CR-010: Pop the meaningful converted word directly above the struck monster's head!
    if (impactWord) {
      this.fx.spawnImpactWord(
        monster.x,
        monster.y - monster.config.size - 6,
        impactWord,
        Boolean(isWordGolden || isCrit),
        this.player.config.accentHex,
        monster.id
      );
    }

    if (isCrit && !wasStubborn) {
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.CRIT_HITSTOP_SEC);
      this.callbacks.onRequestShake(3.5, 0.14);
    } else {
      this.callbacks.onRequestShake(wasStubborn ? 1.0 : 1.6, 0.06);
    }

    this.bus.emit('combat:monster_hit', {
      monsterId: monster.id,
      monsterKind: monster.kind,
      x: monster.x,
      y: hitY,
      damage: dealt,
      isCrit,
      impactWord,
      isWordGolden,
    });
  }

  private detonateMageOrb(
    x: number,
    y: number,
    damage: number,
    knockback: number,
    splashRadius: number,
    splashRatio: number,
    isCrit: boolean,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean,
    isWordBullet = false,
    sourceWordBullet?: WordBullet,
    weaponArchetype: WeaponArchetype = 'mage_homing_orb',
    refineScale = 1
  ): void {
    if (weaponArchetype === 'mage_frost_ring') {
      this.fx.spawnWeaponBurstSprite('fx/burst_frost', x, y, {
        startScale: 0.65 * refineScale,
        endScale: 1.55 * refineScale,
        maxAge: 0.32,
      });
      this.fx.spawnSparks(
        x,
        y,
        ['#E4F6FA', '#A9D8EC', '#5F94B8'],
        10,
        1.0
      );
    } else if (weaponArchetype === 'mage_void_helix') {
      this.fx.spawnStarburst(x, y, 1.15 * refineScale);
      this.fx.spawnSparks(
        x,
        y,
        ['#8E62AE', '#C9A2E0', '#FFD166'],
        10,
        1.1
      );
    } else {
      this.fx.spawnStarburst(x, y, (splashRadius >= 20 ? 1.2 : 0.9) * refineScale);
    }
    let primaryHit: Monster | null = null;
    let primaryDist = Infinity;

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const dist = Math.hypot(m.x - x, m.getCenterY() - y);
      const hitThreshold = Math.max(16, m.config.size * 0.52);
      if (dist <= hitThreshold && dist < primaryDist) {
        primaryDist = dist;
        primaryHit = m;
      }
    }

    if (primaryHit) {
      if (isWordBullet) {
        this.callbacks.onWordBulletHit?.();
      }
      if (weaponArchetype === 'mage_frost_ring') {
        primaryHit.applyChill(2.0);
      }
      this.applyMonsterHit(
        primaryHit,
        damage,
        primaryHit.x - this.player.x,
        primaryHit.y - this.player.y,
        knockback,
        isCrit,
        impactWord,
        isWordGolden
      );
      if (sourceWordBullet) {
        this.maybeSpawnEchoRicochet(primaryHit, sourceWordBullet, monsters);
      }
    }

    // Word-infused Mage orb splashes damage within AoE radius (and chills for Frost Grimoire!)
    if (splashRadius > 0 && splashRatio > 0) {
      const splashDmg = Math.max(1, Math.round(damage * splashRatio));
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m.isAlive() || m === primaryHit) continue;
        const dist = Math.hypot(m.x - x, m.getCenterY() - y);
        if (dist <= splashRadius + m.config.size * 0.4) {
          if (weaponArchetype === 'mage_frost_ring') {
            m.applyChill(2.0);
          }
          this.applyMonsterHit(
            m,
            splashDmg,
            m.x - x,
            m.y - y,
            knockback * 0.65,
            false
          );
        }
      }
    }
  }

  update(dt: number, monsters: Monster[]): void {
    this.currentMonstersRef = monsters;
    this.hazardAnimTime += dt;

    if (this.voiceBoltCooldown > 0) {
      this.voiceBoltCooldown = Math.max(0, this.voiceBoltCooldown - dt);
    }
    if (this.grazeFireRateTimer > 0) {
      this.grazeFireRateTimer = Math.max(0, this.grazeFireRateTimer - dt);
    }
    if (this.grazeHealIcd > 0) {
      this.grazeHealIcd = Math.max(0, this.grazeHealIcd - dt);
    }
    if (this.knightCritHealIcd > 0) {
      this.knightCritHealIcd = Math.max(0, this.knightCritHealIcd - dt);
    }
    if (this.killHealIcd > 0) {
      this.killHealIcd = Math.max(0, this.killHealIcd - dt);
    }

    // 1. Drain staggered WordBullet volley queue (40ms stagger)
    for (let i = this.pendingVolley.length - 1; i >= 0; i--) {
      const item = this.pendingVolley[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.pendingVolley.splice(i, 1);
        this.fireQueuedWordShot(item, monsters);
      }
    }

    // 1b. Drain V1.1-P4 delayed bespoke weapon effects (saw rend, genesis starfall, skyfall rain)
    for (let i = this.pendingWeaponEffects.length - 1; i >= 0; i--) {
      const eff = this.pendingWeaponEffects[i];
      eff.delay -= dt;
      if (eff.delay > 0) continue;
      this.pendingWeaponEffects.splice(i, 1);

      if (eff.kind === 'saw_rend') {
        const target = monsters.find(
          (m) => m.id === eff.monsterId && m.isAlive()
        );
        if (target) {
          this.fx.spawnSparks(
            target.x,
            target.getCenterY(),
            ['#B5CF6A', '#86AE4C', '#FFF8E7'],
            8,
            1.1
          );
          this.applyMonsterHit(
            target,
            eff.damage,
            target.x - this.player.x,
            target.y - this.player.y,
            4,
            eff.isCrit
          );
        }
      } else if (eff.kind === 'genesis_starfall') {
        this.audio.playCannonBoom();
        this.fx.spawnWeaponBurstSprite('fx/burst_genesis', eff.x, eff.y, {
          startScale: 0.7 * eff.scale,
          endScale: 1.65 * eff.scale,
          maxAge: 0.34,
          spin: 1.8,
        });
        this.fx.spawnShockwaveSlam(eff.x, eff.y + 4, 1.3 * eff.scale);
        this.fx.spawnSparks(
          eff.x,
          eff.y,
          ['#FFD166', '#FFF8E7', '#C9A2E0'],
          12,
          1.25
        );
        let popped = false;
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - eff.x, m.getCenterY() - eff.y);
          if (dist <= eff.radius + m.config.size * 0.4) {
            const word = !popped ? eff.impactWord : undefined;
            if (word) {
              popped = true;
              this.callbacks.onWordBulletHit?.();
            }
            this.applyMonsterHit(
              m,
              eff.damage,
              m.x - eff.x,
              m.y - eff.y,
              9,
              eff.isGolden,
              word,
              eff.isGolden
            );
          }
        }
      } else if (eff.kind === 'skyfall_arrow') {
        this.audio.playBowShot(true);
        this.fx.spawnSkyfallArrow(eff.x, eff.y, eff.scale);
        const hitRad = 28 * eff.scale;
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - eff.x, m.getCenterY() - eff.y);
          if (dist <= hitRad + m.config.size * 0.4) {
            this.applyMonsterHit(
              m,
              eff.damage,
              m.x - eff.x,
              m.y - eff.y,
              6,
              false
            );
          }
        }
      }
    }

    // 2. Update monsters & resolve Requirement 4 strike impacts (NO passive contact bump!)
    for (let i = monsters.length - 1; i >= 0; i--) {
      const m = monsters[i];
      m.update(
        dt,
        { x: this.player.x, y: this.player.y },
        !this.player.dead,
        monsters,
        (evt) => {
          this.audio.playMonsterAttack(evt.monster.kind);
          if (evt.projectiles && evt.projectiles.length > 0) {
            for (let pi = 0; pi < evt.projectiles.length; pi++) {
              this.spawnEnemyProjectile(evt.projectiles[pi]);
            }
          }
          if (evt.hazards && evt.hazards.length > 0) {
            for (let hi = 0; hi < evt.hazards.length; hi++) {
              this.spawnGroundHazard(evt.hazards[hi]);
            }
          }
          if (evt.rangedProjectile) {
            this.spawnEnemyPollenOrb(evt.rangedProjectile);
            this.fx.spawnSparks(
              evt.rangedProjectile.startX,
              evt.rangedProjectile.startY,
              ['#FFD166', '#FFF1B8'],
              5,
              0.7
            );
          } else if (evt.monster.kind === 'parrot') {
            this.fx.spawnParrotSonicRing(
              evt.impactX,
              evt.impactY - 6,
              evt.monster.facing
            );
          } else if (evt.monster.kind === 'mushroom_goblin') {
            this.fx.spawnSporeRing(evt.impactX, evt.impactY, 1.0);
          } else if (evt.monster.kind === 'root_golem') {
            this.fx.spawnShockwaveSlam(evt.impactX, evt.impactY, 1.45);
            this.fx.spawnWoodChips(evt.impactX, evt.impactY);
          } else if (evt.monster.kind === 'squirrel') {
            this.fx.spawnShockwaveSlam(evt.impactX, evt.impactY, 0.9);
            this.fx.spawnWoodChips(evt.impactX, evt.impactY);
          } else if (evt.monster.kind === 'scarecrow') {
            this.fx.spawnStrawParticles(evt.impactX, evt.impactY - 8);
          } else if (evt.monster.kind === 'hornet_heckler') {
            this.fx.spawnSparks(
              evt.impactX,
              evt.impactY - 6,
              ['#D9584E', '#FFD166', '#FFF8E7'],
              10,
              1.15
            );
          } else if (evt.monster.kind === 'cloud_crow') {
            this.fx.spawnSparks(
              evt.impactX,
              evt.impactY - 6,
              ['#E4F6FA', '#5F94B8'],
              8,
              1.0
            );
          }

          this.bus.emit('combat:monster_attack', {
            monsterKind: evt.monster.kind,
            x: evt.monster.x,
            y: evt.monster.y,
            targetX: this.player.x,
            targetY: this.player.y,
          });

          if (evt.reach <= 0) {
            return;
          }

          // Damage ONLY lands if hero is still within strike reach at hit-moment!
          const distToHero = Math.hypot(
            this.player.x - evt.monster.x,
            this.player.y - evt.monster.y
          );
          if (distToHero <= evt.reach) {
            const rawDmg = evt.monster.config.contactDamage * evt.monster.dmgMult;
            this.applyHeroDamage(rawDmg, evt.monster.x, evt.monster.y);
          }
        }
      );

      // Silently remove monsters that fled off-screen during VINE_READY
      if (m.fledOffscreen) {
        m.clearBubble();
        m.destroy();
        monsters.splice(i, 1);
        continue;
      }

      // Remove monsters after their 60ms squash-pop death -> burst particles, score & drop coins!
      if (m.dead) {
        m.clearBubble();
        this.kills += 1;
        const scoreGained = this.scoreSystem.recordKill(m.kind, {
          isElite: Boolean(m.config.isElite || m.isTopicElite),
          isBoss: Boolean(m.config.isBoss),
          stageMult: this.getStageScoreMult(),
        });
        this.callbacks.onMonsterKilled?.(m, scoreGained);

        if (m.config.isBoss) {
          this.callbacks.onBossDefeated?.(m);
        } else if (m.isTopicElite) {
          this.callbacks.onTopicEliteDefeated?.(m);
          this.fx.spawnEnergyFloat(
            m.x,
            m.y - m.config.size - 8,
            scoreGained,
            pickL(this.locale, 'Claim Broken!', '论点破除！')
          );
        } else if (m.config.isElite) {
          this.fx.spawnEnergyFloat(
            m.x,
            m.y - m.config.size - 8,
            scoreGained,
            pickL(this.locale, 'Elite Slain!', '精英击破！')
          );
        }

        this.audio.playMonsterKill();
        this.fx.spawnDeathBurst(
          m.x,
          m.getCenterY(),
          m.config.sparkColors,
          m.config.size
        );

        // V1.3 Death-rattle projectiles (e.g. mushroom_goblin 4-way spores)
        const deathProjs = m.getDeathProjectiles();
        for (let dp = 0; dp < deathProjs.length; dp++) {
          this.spawnEnemyProjectile(deathProjs[dp]);
        }

        // V1.3 Amulet kill-heal (every 10 kills, 4.0s ICD)
        if (this.equipmentBonuses.killHealAmount > 0 && !this.player.dead) {
          this.killHealCounter += 1;
          if (this.killHealCounter >= 10 && this.killHealIcd <= 0) {
            this.killHealCounter = 0;
            this.killHealIcd = 4.0;
            const healed = this.player.heal(this.equipmentBonuses.killHealAmount);
            if (healed > 0) {
              this.audio.playHeroHeal();
              this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
              this.bus.emit('combat:hero_healed', {
                x: this.player.x,
                y: this.player.y,
                amount: healed,
              });
            }
          }
        }

        // V1.3 Guaranteed Healing Dew (+12 HP) drop from Elites & Gilded Treasure monsters
        if (m.config.isElite || m.isTopicElite || m.config.isTreasure) {
          this.spawnDewPickup(m.x, m.y - 4, 12);
        }

        const coinMult = m.brokenVulnerable
          ? ENGINE_CONSTANTS.DEFENSE_BREAK_COIN_MULT
          : 1;
        const dropMult = this.upgradeSystem.getModifiers().coinDropMult;
        const gearCoinMult = 1 + this.equipmentBonuses.coinBonusPct;
        const feverCoinMult = this.scoreSystem.isFeverActive() ? 1.25 : 1.0;
        const totalCoins = Math.max(
          1,
          Math.round(
            m.config.coins *
              coinMult *
              dropMult *
              gearCoinMult *
              this.biomeCoinMult *
              feverCoinMult
          )
        );
        const coinSprites = Math.min(12, Math.max(1, totalCoins));
        const baseCoinVal = Math.floor(totalCoins / coinSprites);
        let remainder = totalCoins - baseCoinVal * coinSprites;
        for (let c = 0; c < coinSprites; c++) {
          const val = baseCoinVal + (remainder > 0 ? 1 : 0);
          if (remainder > 0) remainder -= 1;
          const coin = new Coin(this.assets, m.x, m.y - 4, val);
          this.entityLayer.addChild(coin.container);
          this.coins.push(coin);
        }

        this.bus.emit('combat:monster_killed', {
          monsterId: m.id,
          monsterKind: m.kind,
          x: m.x,
          y: m.y,
          coins: totalCoins,
          sparkColors: m.config.sparkColors,
        });
        m.destroy();
        monsters.splice(i, 1);
      }
    }

    // 2b. Stage 3: Update WowSystem buffs/cooldown & Word Storm orbiting tornados
    const tornados = this.wowSystem.update(dt, this.player.x, this.player.y);
    this.fx.renderWordStormTornados(tornados);

    if (tornados.length > 0 && !this.player.dead) {
      this.stormDamageTimer += dt;
      if (this.stormDamageTimer >= 0.25) {
        this.stormDamageTimer -= 0.25;
        const heroStats = this.getEffectiveHeroStats();
        const passiveMult = this.wowSystem.getPassiveMultiplier(
          this.player.heroId
        );
        const legendaryMult = this.wowSystem.isStormLegendary() ? 1.5 : 1.0;
        const stormDmg = Math.max(
          2,
          Math.round(
            heroStats.effectiveAtk *
              0.9 *
              passiveMult *
              legendaryMult *
              this.wowSystem.getDamageMultiplier()
          )
        );
        const hitThisTick = new Set<string>();
        for (let t = 0; t < tornados.length; t++) {
          const torn = tornados[t];
          for (let j = 0; j < monsters.length; j++) {
            const m = monsters[j];
            if (!m.isAlive() || hitThisTick.has(m.id)) continue;
            const dist = Math.hypot(m.x - torn.x, m.getCenterY() - torn.y);
            if (dist <= 28 + m.config.size * 0.4) {
              hitThisTick.add(m.id);
              this.applyMonsterHit(
                m,
                stormDmg,
                m.x - torn.x,
                m.y - torn.y,
                10,
                false
              );
            }
          }
        }
      }
    } else {
      this.stormDamageTimer = 0;
    }

    // 2c. Sync BubbleLayer with all alive monsters carrying bubbles + render active Boss dive lane
    const bubbleEntries: Array<{
      monsterId: string;
      bubble: MonsterBubble;
      x: number;
      y: number;
      monsterHeight: number;
    }> = [];
    let activeDiveLane: BossDiveLane | null = null;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      if (m.bubble) {
        bubbleEntries.push({
          monsterId: m.id,
          bubble: m.bubble,
          x: m.x,
          y: m.y,
          monsterHeight: m.config.size,
        });
      }
      if (!activeDiveLane) {
        activeDiveLane = m.getActiveDiveLane();
      }
    }
    this.bubbleLayer.sync(bubbleEntries, dt);
    this.fx.renderBossDiveLane(activeDiveLane);

    // 3. Update VoiceBolts & collisions (NO display word)
    const heroPos = { x: this.player.x, y: this.player.y };
    for (let i = this.voiceBolts.length - 1; i >= 0; i--) {
      const bolt = this.voiceBolts[i];
      const res = bolt.update(
        dt,
        monsters,
        (tx, ty, hex) => {
          this.fx.spawnTrailSpark(tx, ty, hex);
        },
        heroPos
      );

      if (res.arrivedOrb) {
        this.detonateMageOrb(
          bolt.x,
          bolt.y,
          bolt.damage,
          bolt.knockback,
          bolt.splashRadius,
          bolt.weaponArchetype === 'mage_frost_ring' ? 0.55 : 0.3,
          bolt.isCrit,
          monsters,
          undefined,
          false,
          false,
          undefined,
          bolt.weaponArchetype,
          bolt.refineScale
        );
      } else if (res.explodedBomb) {
        this.detonatePineconeBomb(
          bolt.x,
          bolt.y,
          bolt.damage,
          bolt.knockback,
          bolt.splashRadius || 48,
          bolt.isCrit,
          bolt.refineScale,
          monsters
        );
      } else if (bolt.isActive() && bolt.archetype !== 'mage_orb') {
        const dir = bolt.getTravelDir();
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - bolt.x, m.getCenterY() - bolt.y);
          if (dist <= bolt.hitRadius + m.config.size * 0.4) {
            if (bolt.registerHit(m.id)) {
              if (bolt.weaponArchetype === 'ranger_aoe_bomb') {
                this.detonatePineconeBomb(
                  bolt.x,
                  bolt.y,
                  bolt.damage,
                  bolt.knockback,
                  bolt.splashRadius || 48,
                  bolt.isCrit,
                  bolt.refineScale,
                  monsters
                );
              } else {
                const effDmg =
                  bolt.weaponArchetype === 'melee_bleed_saw' && m.brokenVulnerable
                    ? Math.round(bolt.damage * 1.35)
                    : bolt.damage;
                this.applyMonsterHit(
                  m,
                  effDmg,
                  dir.x,
                  dir.y,
                  bolt.knockback,
                  bolt.isCrit
                );
                this.triggerWeaponOnHitSpecial(
                  bolt.weaponArchetype,
                  m,
                  effDmg,
                  bolt.isCrit,
                  bolt.refineScale,
                  monsters,
                  false
                );
              }
              if (bolt.dead) break;
            }
          }
        }
      }

      if (bolt.dead) {
        bolt.destroy();
        this.voiceBolts.splice(i, 1);
      }
    }

    // 4. Update WordBullets & collisions (pops CR-010 impactWord above struck monster's head!)
    for (let i = this.wordBullets.length - 1; i >= 0; i--) {
      const wb = this.wordBullets[i];
      const res = wb.update(
        dt,
        monsters,
        (tx, ty, hex) => {
          this.fx.spawnTrailSpark(tx, ty, hex);
        },
        heroPos
      );

      if (res.arrivedOrb) {
        this.detonateMageOrb(
          wb.x,
          wb.y,
          wb.damage,
          wb.knockback,
          wb.splashRadius,
          wb.splashDamageRatio,
          wb.isCrit,
          monsters,
          wb.impactWord,
          wb.isGolden,
          true,
          wb,
          wb.weaponArchetype,
          wb.refineScale
        );
      } else if (res.explodedBomb) {
        this.detonatePineconeBomb(
          wb.x,
          wb.y,
          wb.damage,
          wb.knockback,
          wb.splashRadius || 54,
          wb.isCrit,
          wb.refineScale,
          monsters,
          wb.impactWord,
          wb.isGolden
        );
      } else if (!wb.dead && wb.archetype !== 'mage_orb') {
        const dir = wb.getTravelDir();
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - wb.x, m.getCenterY() - wb.y);
          if (dist <= wb.hitRadius + m.config.size * 0.42) {
            if (wb.registerHit(m.id)) {
              this.callbacks.onWordBulletHit?.();
              const wordForThisHit = !wb.wordPopped ? wb.impactWord : undefined;
              wb.wordPopped = true;
              if (wb.weaponArchetype === 'ranger_aoe_bomb') {
                this.detonatePineconeBomb(
                  wb.x,
                  wb.y,
                  wb.damage,
                  wb.knockback,
                  wb.splashRadius || 54,
                  wb.isCrit,
                  wb.refineScale,
                  monsters,
                  wordForThisHit,
                  wb.isGolden
                );
              } else {
                const effDmg =
                  wb.weaponArchetype === 'melee_bleed_saw' && m.brokenVulnerable
                    ? Math.round(wb.damage * 1.35)
                    : wb.damage;
                this.applyMonsterHit(
                  m,
                  effDmg,
                  dir.x,
                  dir.y,
                  wb.knockback,
                  wb.isCrit,
                  wordForThisHit,
                  wb.isGolden
                );
                this.triggerWeaponOnHitSpecial(
                  wb.weaponArchetype,
                  m,
                  effDmg,
                  wb.isCrit,
                  wb.refineScale,
                  monsters,
                  true
                );
                this.maybeSpawnEchoRicochet(m, wb, monsters);
              }
              if (wb.dead) break;
            }
          }
        }
      }

      if (wb.dead) {
        wb.destroy();
        this.wordBullets.splice(i, 1);
      }
    }

    // 4b. Update Enemy Projectiles (splitting orbs, slow webs, Graze 14-30px detection!)
    const heroCenterY = this.player.y - 12;
    const toSpawnChildren: MonsterProjectileSpawn[] = [];
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.sprite.position.set(Math.round(p.x), Math.round(p.y));
      if (
        p.textureKey === 'fx/proj_stinger' ||
        p.textureKey === 'fx/proj_feather'
      ) {
        p.sprite.rotation = Math.atan2(p.vy, p.vx);
      } else {
        p.sprite.rotation += dt * 4.5;
      }

      // Check delayed mid-air split (e.g. glow_mycelium 1.2s cross split)
      if (p.splitAtAge !== undefined && p.age >= p.splitAtAge) {
        const baseAngle = p.splitPattern === 'cross' ? Math.PI * 0.25 : 0;
        const childSpd = 84;
        const childDmg = Math.max(1, Math.round(p.damage * 0.85));
        for (let k = 0; k < 4; k++) {
          const a = baseAngle + (k * Math.PI) / 2;
          toSpawnChildren.push({
            textureKey: p.textureKey,
            startX: p.x,
            startY: p.y,
            vx: Math.cos(a) * childSpd,
            vy: Math.sin(a) * childSpd,
            radius: 4.5,
            damage: childDmg,
            maxAge: 1.85,
          });
        }
        this.fx.spawnSparks(p.x, p.y, ['#9BE0D8', '#E07A8E', '#FFF8E7'], 8, 0.9);
        p.sprite.destroy();
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      const outOfBounds =
        p.age >= p.maxAge ||
        p.x < -24 ||
        p.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 24 ||
        p.y < -24 ||
        p.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 24;

      const distToHero = Math.hypot(p.x - this.player.x, p.y - heroCenterY);
      const hitHero = !this.player.dead && distToHero <= p.radius + 7;

      // V1.3 Graze detection (14-30px near miss!)
      if (
        !hitHero &&
        !this.player.dead &&
        !p.grazed &&
        distToHero >= 14 &&
        distToHero <= 30
      ) {
        p.grazed = true;
        this.grazeFireRateTimer = 2.0;
        this.callbacks.onGraze?.();
        this.fx.spawnSparks(
          (p.x + this.player.x) * 0.5,
          (p.y + heroCenterY) * 0.5,
          ['#FFD166', '#9BE0D8', '#FFF8E7'],
          8,
          0.95
        );
        this.spawnGrazeTag(this.player.x, this.player.y);

        if (this.equipmentBonuses.grazeCounterDamage > 0) {
          this.triggerGrazeCounter(
            this.equipmentBonuses.grazeCounterDamage,
            monsters
          );
        }
        if (
          this.equipmentBonuses.grazeHealAmount > 0 &&
          this.grazeHealIcd <= 0
        ) {
          this.grazeHealIcd = 3.0;
          const healed = this.player.heal(this.equipmentBonuses.grazeHealAmount);
          if (healed > 0) {
            this.audio.playHeroHeal();
            this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
            this.bus.emit('combat:hero_healed', {
              x: this.player.x,
              y: this.player.y,
              amount: healed,
            });
          }
        }
      }

      if (hitHero) {
        this.applyHeroDamage(p.damage, p.x, p.y);
        if (p.onHitSlowSec && p.onHitSlowSec > 0) {
          this.player.applySlow(p.onHitSlowSec);
          this.fx.spawnSparks(p.x, p.y, ['#8E62AE', '#C9A2E0', '#FFF8E7'], 7, 0.85);
        } else {
          this.fx.spawnSparks(p.x, p.y, ['#FFD166', '#FFF1B8'], 6, 0.8);
        }
      }

      if (hitHero || outOfBounds) {
        p.sprite.destroy();
        this.enemyProjectiles.splice(i, 1);
      }
    }
    for (let i = 0; i < toSpawnChildren.length; i++) {
      this.spawnEnemyProjectile(toSpawnChildren[i]);
    }

    // 4c. Update & render GroundHazards (telegraph circles / capsule lasers -> active damage)
    const hg = this.hazardGfx;
    hg.clear();
    for (let i = this.groundHazards.length - 1; i >= 0; i--) {
      const h = this.groundHazards[i];
      h.timeLeft -= dt;
      const col = hexToNumber(h.colorHex);

      if (h.phase === 'telegraph') {
        const progress = Math.max(
          0,
          Math.min(1, 1 - Math.max(0, h.timeLeft) / Math.max(0.05, h.totalDuration))
        );
        const pulse = 0.5 + 0.5 * Math.sin(this.hazardAnimTime * 22);

        if (h.shape === 'circle') {
          hg.circle(Math.round(h.x1), Math.round(h.y1), h.radius).stroke({
            width: 2,
            color: col,
            alpha: 0.65 + pulse * 0.25,
          });
          hg.circle(
            Math.round(h.x1),
            Math.round(h.y1),
            Math.max(2, h.radius * progress)
          ).fill({ color: col, alpha: 0.22 + progress * 0.2 });
        } else if (h.x2 !== undefined && h.y2 !== undefined) {
          hg.moveTo(Math.round(h.x1), Math.round(h.y1))
            .lineTo(Math.round(h.x2), Math.round(h.y2))
            .stroke({
              width: Math.max(4, h.radius * 1.6),
              color: col,
              alpha: 0.18 + progress * 0.22,
            });
          hg.moveTo(Math.round(h.x1), Math.round(h.y1))
            .lineTo(Math.round(h.x2), Math.round(h.y2))
            .stroke({
              width: 2,
              color: 0xd9584e,
              alpha: 0.72 + pulse * 0.25,
            });
        }

        if (h.timeLeft <= 0) {
          h.phase = 'active';
          h.timeLeft = h.activeSec;
          h.totalDuration = h.activeSec;
          h.tickTimer = 0; // immediate impact check on activation!
          this.fx.spawnSparks(
            h.x1,
            h.y1,
            [h.colorHex, '#FFF8E7', '#FFD166'],
            10,
            1.1
          );
          if (h.shape === 'circle' && h.activeSec < 0.8) {
            this.fx.spawnShockwaveSlam(h.x1, h.y1, 1.15);
          }
        }
        continue;
      }

      // Active hazard phase
      const fade = Math.min(1, Math.max(0.2, h.timeLeft / Math.min(0.35, h.totalDuration)));
      if (h.shape === 'circle') {
        hg.circle(Math.round(h.x1), Math.round(h.y1), h.radius).fill({
          color: col,
          alpha: 0.36 * fade,
        });
        hg.circle(Math.round(h.x1), Math.round(h.y1), h.radius).stroke({
          width: 2,
          color: col,
          alpha: 0.82 * fade,
        });
        // Bubbling acid / crackling lightning inner pips
        const bx = Math.round(h.x1 + Math.sin(this.hazardAnimTime * 9 + i) * h.radius * 0.45);
        const by = Math.round(h.y1 + Math.cos(this.hazardAnimTime * 7 + i) * h.radius * 0.35);
        hg.circle(bx, by, 3).fill({ color: 0xfff8e7, alpha: 0.65 * fade });
      } else if (h.x2 !== undefined && h.y2 !== undefined) {
        hg.moveTo(Math.round(h.x1), Math.round(h.y1))
          .lineTo(Math.round(h.x2), Math.round(h.y2))
          .stroke({
            width: Math.max(6, h.radius * 1.7),
            color: col,
            alpha: 0.65 * fade,
          });
        hg.moveTo(Math.round(h.x1), Math.round(h.y1))
          .lineTo(Math.round(h.x2), Math.round(h.y2))
          .stroke({
            width: Math.max(3, Math.round(h.radius * 0.7)),
            color: 0xfff8e7,
            alpha: 0.9 * fade,
          });
      }

      // Damage tick collision check (every tickIntervalSec = 0.55s)
      h.tickTimer -= dt;
      if (h.tickTimer <= 0 && !this.player.dead) {
        const dHero =
          h.shape === 'capsule' && h.x2 !== undefined && h.y2 !== undefined
            ? distPointToSegment(
                this.player.x,
                heroCenterY,
                h.x1,
                h.y1,
                h.x2,
                h.y2
              )
            : Math.hypot(this.player.x - h.x1, this.player.y - h.y1);
        if (dHero <= h.radius + 5) {
          h.tickTimer = h.tickIntervalSec;
          this.applyHeroDamage(h.damage, h.x1, h.y1);
        }
      }

      if (h.timeLeft <= 0) {
        this.groundHazards.splice(i, 1);
      }
    }

    // 4d. Update lightweight Graze "闪!" pixel floating tags
    for (let i = this.grazeTags.length - 1; i >= 0; i--) {
      const gt = this.grazeTags[i];
      gt.age += dt;
      const p = Math.min(1, gt.age / gt.maxAge);
      gt.sprite.position.set(Math.round(gt.x), Math.round(gt.y - p * 14));
      gt.sprite.alpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
      if (gt.age >= gt.maxAge) {
        gt.sprite.destroy();
        this.grazeTags.splice(i, 1);
      }
    }

    // 5. Update Coins & Healing Dews with equipment-boosted magnet radius!
    const stormActive = tornados.length > 0 && !this.player.dead;
    const magnetRadius =
      ENGINE_CONSTANTS.COIN_MAGNET_RADIUS *
      (1 + this.equipmentBonuses.magnetRadiusPct);

    for (let i = this.dews.length - 1; i >= 0; i--) {
      const d = this.dews[i];
      d.age += dt;
      if (d.z > 0 || d.vz > 0) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.vz -= 290 * dt;
        if (d.z <= 0) {
          d.z = 0;
          d.vz = 0;
          d.vx = 0;
          d.vy = 0;
        }
      }

      if (!this.player.dead && d.age >= 0.16) {
        const dx = this.player.x - d.x;
        const dy = this.player.y - 8 - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= ENGINE_CONSTANTS.COIN_COLLECT_RADIUS + 2) {
          const healed = this.player.heal(d.healAmount);
          this.audio.playHeroHeal();
          this.fx.spawnHealNumber(
            this.player.x,
            this.player.y,
            healed > 0 ? healed : d.healAmount
          );
          this.fx.spawnSparks(
            this.player.x,
            this.player.y - 12,
            ['#9BE0D8', '#B5CF6A', '#FFF8E7'],
            8,
            0.9
          );
          if (healed > 0) {
            this.bus.emit('combat:hero_healed', {
              x: this.player.x,
              y: this.player.y,
              amount: healed,
            });
          }
          d.container.destroy({ children: true });
          this.dews.splice(i, 1);
          continue;
        }
        if (stormActive || dist <= magnetRadius) {
          d.magnetActive = true;
        }
        if (d.magnetActive && dist > 0.01) {
          const pull = (stormActive ? 340 : 220) * dt;
          d.x += (dx / dist) * Math.min(dist, pull);
          d.y += (dy / dist) * Math.min(dist, pull);
        }
      }

      const bob = d.z === 0 ? Math.sin(d.age * 6.5) * 2 : 0;
      d.sprite.position.set(0, Math.round(-d.z - 5 + bob));
      d.container.position.set(Math.round(d.x), Math.round(d.y));
      d.container.zIndex = Math.round(d.y);
    }

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (!this.player.dead) {
        const dx = this.player.x - coin.x;
        const dy = this.player.y - 8 - coin.y;
        const dist = Math.hypot(dx, dy);
        if (stormActive && dist > 1) {
          const pull = 340 * dt;
          coin.x += (dx / dist) * Math.min(dist, pull);
          coin.y += (dy / dist) * Math.min(dist, pull);
        } else if (
          dist > ENGINE_CONSTANTS.COIN_MAGNET_RADIUS &&
          dist <= magnetRadius &&
          dist > 1
        ) {
          const pull = 220 * dt;
          coin.x += (dx / dist) * Math.min(dist, pull);
          coin.y += (dy / dist) * Math.min(dist, pull);
        }
      }
      const collected = coin.update(
        dt,
        { x: this.player.x, y: this.player.y },
        !this.player.dead
      );
      if (collected) {
        this.collectedCoins += coin.value;
        this.audio.playCoin();
        this.fx.spawnSparks(
          this.player.x,
          this.player.y - 12,
          ['#FFD166', '#FFF8E7'],
          4,
          0.6
        );
        this.bus.emit('combat:coin_collected', {
          x: coin.x,
          y: coin.y,
          amount: coin.value,
        });
        coin.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.reset();
  }
}
