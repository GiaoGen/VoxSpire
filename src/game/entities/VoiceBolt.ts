import { Container, Graphics, Sprite } from 'pixi.js';
import type { WeaponArchetype } from '@/config/weapons';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { HeroId, WeaponId, WeaponTier } from '@/game/core/types';
import type { Monster } from './Monster';

export type ProjectileArchetype = 'slash_wave' | 'mage_orb' | 'ranger_arrow';

export interface VoiceBoltOptions {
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
  isCrit?: boolean;
  arcSign?: number;
  delaySec?: number;
  spreadAngle?: number;
}

/**
 * CR-006 + V1.1-P4 VoiceBolt (0ms syllable fallback — carries NO display word):
 * Dispatches bespoke visuals, trajectories, and hit geometry across all 18 weapons.
 */
export class VoiceBolt {
  readonly container: Container;
  readonly archetype: ProjectileArchetype;
  readonly weaponArchetype: WeaponArchetype;
  readonly heroId: HeroId;
  readonly weaponTier: WeaponTier;
  readonly refineScale: number;
  readonly damage: number;
  readonly knockback: number;
  readonly isCrit: boolean;
  readonly hitRadius: number;
  readonly splashRadius: number;
  readonly hitMonsterIds = new Set<string>();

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
  private age: number;
  private readonly duration: number;
  private maxHits: number;
  private readonly sprite: Sprite;
  private readonly streakGfx: Graphics | null = null;
  private trailTimer = 0;

  constructor(assets: AssetLoader, opts: VoiceBoltOptions) {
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
    this.isCrit = Boolean(opts.isCrit);
    this.startX = opts.startX;
    this.startY = opts.startY;
    this.x = opts.startX;
    this.y = opts.startY;
    this.targetX = opts.targetX;
    this.targetY = opts.targetY;
    this.targetMonsterId = opts.targetMonsterId;
    this.arcSign = opts.arcSign ?? 1;
    this.age = -(opts.delaySec ?? 0);
    this.isBoomerang = this.weaponArchetype === 'ranger_boomerang';
    this.isBomb = this.weaponArchetype === 'ranger_aoe_bomb';

    const baseAngle =
      Math.atan2(opts.targetY - opts.startY, opts.targetX - opts.startX) +
      (opts.spreadAngle ?? 0);

    this.container = new Container();
    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.visible = this.age >= 0;

    if (opts.heroId === 'acorn_knight') {
      this.archetype = 'slash_wave';
      const w = this.weaponArchetype;
      const speed =
        w === 'melee_cross_wave'
          ? 320
          : w === 'melee_dragon_wave'
            ? 275
            : w === 'melee_heavy_flame'
              ? 220
              : 230;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration =
        w === 'melee_cross_wave'
          ? 0.58
          : w === 'melee_dragon_wave'
            ? 0.52
            : 0.34;
      this.hitRadius =
        Math.round(
          (w === 'melee_heavy_flame'
            ? 34
            : w === 'melee_dragon_wave'
              ? 32
              : 22) * this.refineScale
        );
      this.knockback =
        w === 'melee_heavy_flame' ? 14 : w === 'melee_dragon_wave' ? 12 : 7;
      this.splashRadius = 0;
      this.maxHits = 99;
      this.spinSpeed = 0;
      this.baseScale =
        (w === 'melee_heavy_flame' || w === 'melee_dragon_wave' ? 1.25 : 1.0) *
        this.refineScale;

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
                  : opts.weaponTier === 5
                    ? 'fx/slash_lv5'
                    : this.isCrit
                      ? 'fx/slash_crit'
                      : 'fx/slash_arc';

      this.trailColorHex =
        w === 'melee_heavy_flame' || w === 'melee_dragon_wave'
          ? '#F5A84A'
          : w === 'melee_bleed_saw'
            ? '#B5CF6A'
            : w === 'melee_chain_lightning'
              ? '#A9D8EC'
              : w === 'melee_cross_wave'
                ? '#C9A2E0'
                : '#93BCE6';

      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(
        this.baseScale,
        this.arcSign >= 0 ? this.baseScale : -this.baseScale
      );
      this.container.addChild(this.sprite);
    } else if (opts.heroId === 'firefly_weaver') {
      this.archetype = 'mage_orb';
      const w = this.weaponArchetype;
      this.duration = w === 'mage_void_helix' ? 0.4 : 0.35;
      this.hitRadius = Math.round(13 * this.refineScale);
      this.knockback = 5;
      this.splashRadius = Math.round(
        (w === 'mage_frost_ring' ? 36 : 16) * this.refineScale
      );
      this.maxHits = 1;
      this.spinSpeed = w === 'mage_void_helix' ? 13 : 8;
      this.baseScale = this.refineScale;

      const texKey =
        w === 'mage_frost_ring'
          ? 'fx/orb_frost'
          : w === 'mage_void_helix'
            ? 'fx/orb_void'
            : opts.weaponTier === 5 || this.isCrit
              ? 'fx/orb_star'
              : 'fx/orb_firefly';
      this.trailColorHex =
        w === 'mage_frost_ring'
          ? '#A9D8EC'
          : w === 'mage_void_helix'
            ? '#C9A2E0'
            : '#FFD166';

      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.scale.set(this.baseScale, this.baseScale);
      this.container.addChild(this.sprite);
    } else {
      this.archetype = 'ranger_arrow';
      const w = this.weaponArchetype;
      const speed =
        w === 'ranger_aoe_bomb'
          ? 245
          : w === 'ranger_boomerang'
            ? 320
            : w === 'ranger_spread_bolt'
              ? 395
              : 360;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = w === 'ranger_boomerang' ? 0.92 : w === 'ranger_aoe_bomb' ? 0.72 : 0.9;
      this.hitRadius = Math.round(
        (w === 'ranger_aoe_bomb' || w === 'ranger_boomerang' ? 15 : 11) *
          this.refineScale
      );
      this.knockback = w === 'ranger_aoe_bomb' ? 14 : 5;
      this.splashRadius =
        w === 'ranger_aoe_bomb' ? Math.round(48 * this.refineScale) : 0;
      this.maxHits = w === 'ranger_aoe_bomb' ? 1 : w === 'ranger_boomerang' ? 99 : 2;
      this.spinSpeed = w === 'ranger_boomerang' ? 18 : w === 'ranger_aoe_bomb' ? 9 : 0;
      this.baseScale = this.refineScale;

      this.trailColorHex =
        w === 'ranger_spread_bolt'
          ? '#9BE0D8'
          : w === 'ranger_aoe_bomb'
            ? '#F5A84A'
            : w === 'ranger_boomerang'
              ? '#A9D8EC'
              : '#E4F6FA';

      if (w !== 'ranger_aoe_bomb' && w !== 'ranger_boomerang') {
        this.streakGfx = new Graphics();
        this.streakGfx
          .rect(-18, -1, 14, this.isCrit ? 3 : 2)
          .fill({
            color:
              w === 'ranger_spread_bolt'
                ? 0x9be0d8
                : this.isCrit
                  ? 0xffd166
                  : 0xe4f6fa,
            alpha: 0.7,
          });
        this.streakGfx.rotation = baseAngle;
        this.container.addChild(this.streakGfx);
      }

      const texKey =
        w === 'ranger_spread_bolt'
          ? 'fx/arrow_gale'
          : w === 'ranger_aoe_bomb'
            ? 'fx/proj_pinecone'
            : w === 'ranger_boomerang'
              ? 'fx/proj_moonblade'
              : this.isCrit || opts.weaponTier === 5 || w === 'ranger_arrow_rain'
                ? 'fx/arrow_gold'
                : 'fx/arrow_leaf';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(this.baseScale, this.baseScale);
      this.container.addChild(this.sprite);
    }
  }

  isActive(): boolean {
    return !this.dead && this.age >= 0;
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
    if (this.age < 0) {
      this.container.visible = false;
      return {};
    }
    this.container.visible = true;

    if (this.archetype === 'slash_wave') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const p = Math.min(1, this.age / this.duration);
      this.sprite.alpha = Math.max(0.2, 1 - p * 0.85);
      const grow = this.baseScale + p * 0.25;
      this.sprite.scale.set(grow, this.arcSign >= 0 ? grow : -grow);

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.036;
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
      const ampMult = this.weaponArchetype === 'mage_void_helix' ? 1.35 : 1.0;
      const curveAmp =
        Math.min(58, Math.max(20, dist * 0.35)) * ampMult * this.arcSign;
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
        this.trailTimer = 0.03;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      if (u >= 0.98) {
        this.dead = true;
        this.container.position.set(Math.round(this.x), Math.round(this.y));
        return { arrivedOrb: true };
      }
    } else if (this.isBoomerang) {
      // Phantom Moon Boomerang: flies outward then arcs back to hero, resetting hit set at apex!
      if (!this.returning && this.age >= 0.34) {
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
          const retSpeed = 350;
          this.vx += ((dx / dist) * retSpeed - this.vx) * Math.min(1, dt * 11);
          this.vy += ((dy / dist) * retSpeed - this.vy) * Math.min(1, dt * 11);
        }
      }
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.sprite.rotation += dt * this.spinSpeed;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.025;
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
        this.trailTimer = 0.035;
        onTrailSpark(this.x, this.y, this.trailColorHex);
      }

      const expired =
        this.age >= this.duration ||
        this.x < -30 ||
        this.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 30 ||
        this.y < -30 ||
        this.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 30;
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
