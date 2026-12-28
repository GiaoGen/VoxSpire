import { Container, Graphics, Sprite } from 'pixi.js';
import type { WeaponArchetype } from '@/config/weapons';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { HeroId, WeaponId, WeaponTier } from '@/game/core/types';
import type { Monster } from './Monster';
import type { ProjectileArchetype } from './VoiceBolt';

export interface WordBulletOptions {
  heroId: HeroId;
  weaponTier: WeaponTier;
  weaponId?: WeaponId;
  weaponArchetype?: WeaponArchetype;
  weaponRefine?: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetMonsterId?: string;
  damage: number;
  impactWord: string;
  isCrit: boolean;
  isGolden: boolean;
  isHeavyGoldenArrow?: boolean;
  arcSign?: number;
  spreadAngle?: number;
}

/**
 * CR-006 + CR-010 + V1.1-P4 WordBullet:
 * Carries `impactWord` (popped above struck monster's head) and adapts its sprite,
 * trajectory, hit radius, knockback, splash, and return arc across all 18 bespoke weapons!
 */
export class WordBullet {
  readonly container: Container;
  readonly archetype: ProjectileArchetype;
  readonly weaponArchetype: WeaponArchetype;
  readonly heroId: HeroId;
  readonly weaponTier: WeaponTier;
  readonly refineScale: number;
  readonly damage: number;
  readonly knockback: number;
  readonly impactWord: string;
  readonly isCrit: boolean;
  readonly isGolden: boolean;
  readonly isHeavyGoldenArrow: boolean;
  readonly hitRadius: number;
  readonly splashRadius: number;
  readonly splashDamageRatio: number;
  readonly hitMonsterIds = new Set<string>();

  wordPopped = false;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  dead = false;

  private readonly startX: number;
  private readonly startY: number;
  private targetX: number;
  private targetY: number;
  private readonly targetMonsterId?: string;
  private readonly arcSign: number;
  private readonly trailColorHex: string;
  private readonly spinSpeed: number;
  private readonly baseScale: number;
  private readonly isBoomerang: boolean;
  private readonly isBomb: boolean;
  private returning = false;
  private age = 0;
  private readonly duration: number;
  private maxHits: number;
  private readonly sprite: Sprite;
  private trailTimer = 0;

  constructor(assets: AssetLoader, opts: WordBulletOptions) {
    this.heroId = opts.heroId;
    this.weaponTier = opts.weaponTier;
    this.refineScale = 1 + Math.min(0.6, Math.max(0, opts.weaponRefine ?? 0) * 0.12);
    this.weaponArchetype =
      opts.weaponArchetype ??
      (opts.heroId === 'acorn_knight'
        ? 'melee_cleave'
        : opts.heroId === 'firefly_weaver'
          ? 'mage_homing_orb'
          : 'ranger_pierce_arrow');
    this.damage = opts.damage;
    this.impactWord = opts.impactWord;
    this.isCrit = opts.isCrit;
    this.isGolden =
      opts.isGolden || opts.isCrit || Boolean(opts.isHeavyGoldenArrow);
    this.isHeavyGoldenArrow = Boolean(opts.isHeavyGoldenArrow);
    this.startX = opts.startX;
    this.startY = opts.startY;
    this.x = opts.startX;
    this.y = opts.startY;
    this.targetX = opts.targetX;
    this.targetY = opts.targetY;
    this.targetMonsterId = opts.targetMonsterId;
    this.arcSign = opts.arcSign ?? 1;
    this.isBoomerang = this.weaponArchetype === 'ranger_boomerang';
    this.isBomb = this.weaponArchetype === 'ranger_aoe_bomb';

    const baseAngle =
      Math.atan2(opts.targetY - opts.startY, opts.targetX - opts.startX) +
      (opts.spreadAngle ?? 0);

    this.container = new Container();
    this.container.position.set(Math.round(this.x), Math.round(this.y));

    if (opts.heroId === 'acorn_knight') {
      this.archetype = 'slash_wave';
      const w = this.weaponArchetype;
      const speed =
        w === 'melee_cross_wave'
          ? 340
          : w === 'melee_dragon_wave'
            ? 300
            : 285;
      const reachPx =
        w === 'melee_cross_wave'
          ? 230
          : w === 'melee_dragon_wave'
            ? 190
            : w === 'melee_heavy_flame'
              ? 140
              : 125;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = reachPx / speed;
      this.hitRadius = Math.round(
        (w === 'melee_heavy_flame'
          ? 38
          : w === 'melee_dragon_wave'
            ? 36
            : w === 'melee_cross_wave'
              ? 30
              : 28) * this.refineScale
      );
      this.knockback =
        w === 'melee_heavy_flame' ? 16 : w === 'melee_dragon_wave' ? 14 : 10;
      this.splashRadius = 0;
      this.splashDamageRatio = 0;
      this.maxHits = 99;
      this.spinSpeed = 0;
      this.baseScale =
        (w === 'melee_heavy_flame'
          ? 1.45
          : w === 'melee_dragon_wave'
            ? 1.4
            : 1.25) * this.refineScale;

      const texKey =
        w === 'melee_heavy_flame'
          ? 'fx/slash_flame'
          : w === 'melee_bleed_saw'
            ? 'fx/slash_thorn'
            : w === 'melee_chain_lightning'
              ? 'fx/lightning_arc'
              : w === 'melee_cross_wave'
                ? 'fx/slash_cross'
                : w === 'melee_dragon_wave'
                  ? 'fx/slash_dragon'
                  : opts.weaponTier === 5 || this.isGolden
                    ? 'fx/slash_lv5'
                    : 'fx/slash_crit';

      this.trailColorHex =
        w === 'melee_heavy_flame' || w === 'melee_dragon_wave'
          ? '#F5A84A'
          : w === 'melee_bleed_saw'
            ? '#B5CF6A'
            : w === 'melee_chain_lightning'
              ? '#A9D8EC'
              : w === 'melee_cross_wave'
                ? '#C9A2E0'
                : this.isGolden
                  ? '#FFD166'
                  : '#FFF1B8';

      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(
        this.baseScale,
        this.arcSign >= 0 ? this.baseScale : -this.baseScale
      );
      if (this.isGolden && w === 'melee_cleave') {
        this.sprite.tint = 0xfff1b8;
      }
      this.container.addChild(this.sprite);
    } else if (opts.heroId === 'firefly_weaver') {
      this.archetype = 'mage_orb';
      const w = this.weaponArchetype;
      this.duration = w === 'mage_void_helix' ? 0.38 : 0.34;
      this.hitRadius = Math.round(14 * this.refineScale);
      this.knockback = 7;
      this.splashRadius = Math.round(
        (w === 'mage_frost_ring' ? 42 : w === 'mage_void_helix' ? 24 : 20) *
          this.refineScale
      );
      this.splashDamageRatio = w === 'mage_frost_ring' ? 0.6 : 0.5;
      this.maxHits = 1;
      this.spinSpeed = w === 'mage_void_helix' ? 15 : 11;
      this.baseScale = (this.isGolden ? 1.25 : 1.08) * this.refineScale;

      const auraColor =
        w === 'mage_frost_ring'
          ? 0xa9d8ec
          : w === 'mage_void_helix'
            ? 0x8e62ae
            : this.isGolden
              ? 0xffd166
              : 0xc9a2e0;
      const aura = new Graphics();
      aura
        .circle(0, 0, Math.round((this.isGolden ? 8 : 6) * this.refineScale))
        .fill({ color: auraColor, alpha: 0.3 });
      this.container.addChild(aura);

      const texKey =
        w === 'mage_frost_ring'
          ? 'fx/orb_frost'
          : w === 'mage_void_helix'
            ? 'fx/orb_void'
            : 'fx/orb_star';
      this.trailColorHex =
        w === 'mage_frost_ring'
          ? '#A9D8EC'
          : w === 'mage_void_helix'
            ? '#C9A2E0'
            : this.isGolden
              ? '#FFD166'
              : '#C9A2E0';

      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.scale.set(this.baseScale, this.baseScale);
      this.container.addChild(this.sprite);
    } else {
      this.archetype = 'ranger_arrow';
      const w = this.weaponArchetype;
      const speed =
        w === 'ranger_aoe_bomb'
          ? 275
          : w === 'ranger_boomerang'
            ? 355
            : w === 'ranger_spread_bolt'
              ? 425
              : this.isHeavyGoldenArrow
                ? 470
                : 390;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration =
        w === 'ranger_boomerang' ? 1.05 : w === 'ranger_aoe_bomb' ? 0.78 : 1.1;
      this.hitRadius = Math.round(
        (w === 'ranger_aoe_bomb' || w === 'ranger_boomerang'
          ? 16
          : this.isHeavyGoldenArrow
            ? 16
            : 12) * this.refineScale
      );
      this.knockback =
        w === 'ranger_aoe_bomb' ? 16 : this.isHeavyGoldenArrow ? 12 : 7;
      this.splashRadius =
        w === 'ranger_aoe_bomb' ? Math.round(54 * this.refineScale) : 0;
      this.splashDamageRatio = w === 'ranger_aoe_bomb' ? 0.85 : 0;
      this.maxHits =
        w === 'ranger_aoe_bomb'
          ? 1
          : w === 'ranger_boomerang' || this.isHeavyGoldenArrow
            ? 999
            : w === 'ranger_spread_bolt'
              ? 2
              : 4;
      this.spinSpeed =
        w === 'ranger_boomerang' ? 20 : w === 'ranger_aoe_bomb' ? 11 : 0;
      this.baseScale =
        (this.isHeavyGoldenArrow ? 1.45 : this.isGolden ? 1.15 : 1.05) *
        this.refineScale;

      this.trailColorHex =
        w === 'ranger_spread_bolt'
          ? '#9BE0D8'
          : w === 'ranger_aoe_bomb'
            ? '#F5A84A'
            : w === 'ranger_boomerang'
              ? '#A9D8EC'
              : this.isHeavyGoldenArrow
                ? '#FFD166'
                : this.isGolden
                  ? '#FFF1B8'
                  : '#E39256';

      if (w !== 'ranger_aoe_bomb' && w !== 'ranger_boomerang') {
        const streak = new Graphics();
        const streakLen = this.isHeavyGoldenArrow ? 30 : 20;
        const streakH = this.isHeavyGoldenArrow ? 4 : 2;
        streak
          .rect(-streakLen - 2, -Math.floor(streakH / 2), streakLen, streakH)
          .fill({
            color:
              w === 'ranger_spread_bolt'
                ? 0x9be0d8
                : this.isGolden
                  ? 0xffd166
                  : 0xfff1b8,
            alpha: this.isHeavyGoldenArrow ? 0.9 : 0.75,
          });
        streak.rotation = baseAngle;
        this.container.addChild(streak);
      }

      const texKey =
        w === 'ranger_spread_bolt'
          ? 'fx/arrow_gale'
          : w === 'ranger_aoe_bomb'
            ? 'fx/proj_pinecone'
            : w === 'ranger_boomerang'
              ? 'fx/proj_moonblade'
              : this.isGolden ||
                  opts.weaponTier === 5 ||
                  w === 'ranger_arrow_rain'
                ? 'fx/arrow_gold'
                : 'fx/arrow_leaf';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(this.baseScale, this.baseScale);
      this.container.addChild(this.sprite);
    }
  }

  getTravelDir(): { x: number; y: number } {
    const len = Math.hypot(this.vx, this.vy);
    if (len > 0.01) return { x: this.vx / len, y: this.vy / len };
    const dx = this.targetX - this.startX;
    const dy = this.targetY - this.startY;
    const d = Math.max(0.01, Math.hypot(dx, dy));
    return { x: dx / d, y: dy / d };
  }

  registerHit(monsterId: string): boolean {
    if (this.hitMonsterIds.has(monsterId)) return false;
    this.hitMonsterIds.add(monsterId);
    this.maxHits -= 1;
    if (this.maxHits <= 0) {
      this.dead = true;
    }
    return true;
  }

  update(
    dt: number,
    monsters: readonly Monster[],
    onTrailSpark?: (x: number, y: number, colorHex: string) => void,
    heroPos?: { x: number; y: number }
  ): { arrivedOrb?: boolean; explodedBomb?: boolean } {
    if (this.dead) return {};

    this.age += dt;

    if (this.archetype === 'slash_wave') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const p = Math.min(1, this.age / this.duration);
      this.sprite.alpha = Math.max(0.28, 1 - p * 0.75);
      const sc = this.baseScale + p * 0.28;
      this.sprite.scale.set(sc, this.arcSign >= 0 ? sc : -sc);

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.026;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      if (this.age >= this.duration) {
        this.dead = true;
      }
    } else if (this.archetype === 'mage_orb') {
      if (this.targetMonsterId) {
        const target = monsters.find(
          (m) => m.id === this.targetMonsterId && m.isAlive()
        );
        if (target) {
          this.targetX = target.x;
          this.targetY = target.getCenterY();
        }
      }

      const u = Math.min(1, this.age / this.duration);
      const midX = (this.startX + this.targetX) * 0.5;
      const midY = (this.startY + this.targetY) * 0.5;
      const dx = this.targetX - this.startX;
      const dy = this.targetY - this.startY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / dist;
      const perpY = dx / dist;
      const ampMult = this.weaponArchetype === 'mage_void_helix' ? 1.4 : 1.0;
      const curveAmp =
        Math.min(60, Math.max(22, dist * 0.36)) * ampMult * this.arcSign;
      const ctrlX = midX + perpX * curveAmp;
      const ctrlY = midY + perpY * curveAmp;

      const inv = 1 - u;
      const nextX =
        inv * inv * this.startX + 2 * inv * u * ctrlX + u * u * this.targetX;
      const nextY =
        inv * inv * this.startY + 2 * inv * u * ctrlY + u * u * this.targetY;
      this.vx = dt > 0 ? (nextX - this.x) / dt : 0;
      this.vy = dt > 0 ? (nextY - this.y) / dt : 0;
      this.x = nextX;
      this.y = nextY;
      this.sprite.rotation += dt * this.spinSpeed;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.024;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      if (u >= 0.98) {
        this.dead = true;
        this.container.position.set(Math.round(this.x), Math.round(this.y));
        return { arrivedOrb: true };
      }
    } else if (this.isBoomerang) {
      if (!this.returning && this.age >= 0.36) {
        this.returning = true;
        this.hitMonsterIds.clear();
      }
      if (this.returning && heroPos) {
        const dx = heroPos.x - this.x;
        const dy = heroPos.y - 12 - this.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        if (dist <= 16) {
          this.dead = true;
        } else {
          const retSpeed = 385;
          this.vx += ((dx / dist) * retSpeed - this.vx) * Math.min(1, dt * 11);
          this.vy += ((dy / dist) * retSpeed - this.vy) * Math.min(1, dt * 11);
        }
      }
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.sprite.rotation += dt * this.spinSpeed;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.022;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      if (this.age >= this.duration) {
        this.dead = true;
      }
    } else {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.spinSpeed > 0) {
        this.sprite.rotation += dt * this.spinSpeed;
      }

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = this.isHeavyGoldenArrow ? 0.018 : 0.032;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      const expired =
        this.age >= this.duration ||
        this.x < -36 ||
        this.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 36 ||
        this.y < -36 ||
        this.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 36;
      if (expired) {
        this.dead = true;
        if (this.isBomb) {
          this.container.position.set(Math.round(this.x), Math.round(this.y));
          return { explodedBomb: true };
        }
      }
    }

    this.container.position.set(Math.round(this.x), Math.round(this.y));
    return {};
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
