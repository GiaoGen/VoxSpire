import { Container, Graphics, Sprite } from 'pixi.js';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { HeroId, WeaponTier } from '@/game/core/types';
import type { Monster } from './Monster';
import type { ProjectileArchetype } from './VoiceBolt';

export interface WordBulletOptions {
  heroId: HeroId;
  weaponTier: WeaponTier;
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
}

/**
 * CR-006 + CR-010 WordBullet:
 * - Travels as the hero's signature energized class attack (NO generic blue orb!).
 * - Carries `impactWord`: when it strikes a monster, CombatSystem + FxSystem pop the
 *   pixel word directly ABOVE the struck monster's head!
 * - Knight: wider, longer-range infused crescent cleave wave (120px range, 10px knockback).
 * - Mage: bright homing star-orb that splashes 50% damage within 20px AoE starburst!
 * - Ranger: gleaming piercing arrow (pierces 3 enemies; 5-stack Golden Feather Heavy Arrow
 *   pierces the entire screen for 3x BaseAtk!).
 */
export class WordBullet {
  readonly container: Container;
  readonly archetype: ProjectileArchetype;
  readonly heroId: HeroId;
  readonly weaponTier: WeaponTier;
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
  private age = 0;
  private readonly duration: number;
  private maxHits: number;
  private readonly sprite: Sprite;
  private trailTimer = 0;

  constructor(assets: AssetLoader, opts: WordBulletOptions) {
    this.heroId = opts.heroId;
    this.weaponTier = opts.weaponTier;
    this.damage = opts.damage;
    this.impactWord = opts.impactWord;
    this.isCrit = opts.isCrit;
    this.isGolden = opts.isGolden || opts.isCrit || Boolean(opts.isHeavyGoldenArrow);
    this.isHeavyGoldenArrow = Boolean(opts.isHeavyGoldenArrow);
    this.startX = opts.startX;
    this.startY = opts.startY;
    this.x = opts.startX;
    this.y = opts.startY;
    this.targetX = opts.targetX;
    this.targetY = opts.targetY;
    this.targetMonsterId = opts.targetMonsterId;
    this.arcSign = opts.arcSign ?? 1;

    const baseAngle = Math.atan2(
      opts.targetY - opts.startY,
      opts.targetX - opts.startX
    );

    this.container = new Container();
    this.container.position.set(Math.round(this.x), Math.round(this.y));

    if (opts.heroId === 'acorn_knight') {
      this.archetype = 'slash_wave';
      // Word-infused knight cleave: 120px travel range, wider cleave arc, 10px knockback
      const speed = 285;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = 120 / speed; // ~0.42s -> 120px reach
      this.hitRadius = 28;
      this.knockback = 10;
      this.splashRadius = 0;
      this.splashDamageRatio = 0;
      this.maxHits = 99;

      const texKey =
        opts.weaponTier === 5 || this.isGolden ? 'fx/slash_lv5' : 'fx/slash_crit';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(1.25, this.arcSign >= 0 ? 1.25 : -1.25);
      if (this.isGolden) {
        this.sprite.tint = 0xfff1b8;
      }
      this.container.addChild(this.sprite);
    } else if (opts.heroId === 'firefly_weaver') {
      this.archetype = 'mage_orb';
      this.duration = 0.34;
      this.hitRadius = 14;
      this.knockback = 7;
      this.splashRadius = 20;
      this.splashDamageRatio = 0.5;
      this.maxHits = 1;

      // Subtle glowing halo ring around energized star orb
      const aura = new Graphics();
      aura
        .circle(0, 0, this.isGolden ? 8 : 6)
        .fill({ color: this.isGolden ? 0xffd166 : 0xc9a2e0, alpha: 0.28 });
      this.container.addChild(aura);

      this.sprite = new Sprite(assets.get('fx/orb_star'));
      this.sprite.anchor.set(0.5, 0.5);
      const sc = this.isGolden ? 1.25 : 1.05;
      this.sprite.scale.set(sc, sc);
      this.container.addChild(this.sprite);
    } else {
      this.archetype = 'ranger_arrow';
      const speed = this.isHeavyGoldenArrow ? 470 : 390;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = 1.1;
      this.hitRadius = this.isHeavyGoldenArrow ? 16 : 12;
      this.knockback = this.isHeavyGoldenArrow ? 12 : 7;
      this.splashRadius = 0;
      this.splashDamageRatio = 0;
      this.maxHits = this.isHeavyGoldenArrow ? 999 : 4; // Word arrows pierce 3 (hit 4); heavy pierces screen

      const streak = new Graphics();
      const streakLen = this.isHeavyGoldenArrow ? 30 : 20;
      const streakH = this.isHeavyGoldenArrow ? 4 : 2;
      streak
        .rect(-streakLen - 2, -Math.floor(streakH / 2), streakLen, streakH)
        .fill({
          color: this.isGolden ? 0xffd166 : 0xfff1b8,
          alpha: this.isHeavyGoldenArrow ? 0.9 : 0.75,
        });
      streak.rotation = baseAngle;
      this.container.addChild(streak);

      const texKey =
        this.isGolden || opts.weaponTier === 5
          ? 'fx/arrow_gold'
          : 'fx/arrow_leaf';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      if (this.isHeavyGoldenArrow) {
        this.sprite.scale.set(1.45, 1.45);
      } else if (this.isGolden) {
        this.sprite.scale.set(1.15, 1.15);
      }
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
    onTrailSpark?: (x: number, y: number, colorHex: string) => void
  ): { arrivedOrb?: boolean } {
    if (this.dead) return {};

    this.age += dt;

    if (this.archetype === 'slash_wave') {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const p = Math.min(1, this.age / this.duration);
      this.sprite.alpha = Math.max(0.28, 1 - p * 0.75);
      const sc = 1.25 + p * 0.3;
      this.sprite.scale.set(sc, this.arcSign >= 0 ? sc : -sc);

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.028;
        onTrailSpark(this.x, this.y, this.isGolden ? '#FFD166' : '#FFF1B8');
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
      const curveAmp = Math.min(52, Math.max(22, dist * 0.36)) * this.arcSign;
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
      this.sprite.rotation += dt * 11;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.025;
        onTrailSpark(this.x, this.y, this.isGolden ? '#FFD166' : '#C9A2E0');
      }

      if (u >= 0.98) {
        this.dead = true;
        this.container.position.set(Math.round(this.x), Math.round(this.y));
        return { arrivedOrb: true };
      }
    } else {
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = this.isHeavyGoldenArrow ? 0.018 : 0.035;
        onTrailSpark(
          this.x,
          this.y,
          this.isHeavyGoldenArrow
            ? '#FFD166'
            : this.isGolden
              ? '#FFF1B8'
              : '#E39256'
        );
      }

      if (
        this.age >= this.duration ||
        this.x < -36 ||
        this.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 36 ||
        this.y < -36 ||
        this.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 36
      ) {
        this.dead = true;
      }
    }

    this.container.position.set(Math.round(this.x), Math.round(this.y));
    return {};
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
