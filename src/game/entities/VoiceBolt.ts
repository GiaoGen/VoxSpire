import { Container, Graphics, Sprite } from 'pixi.js';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { HeroId, WeaponTier } from '@/game/core/types';
import type { Monster } from './Monster';

export type ProjectileArchetype = 'slash_wave' | 'mage_orb' | 'ranger_arrow';

export interface VoiceBoltOptions {
  heroId: HeroId;
  weaponTier: WeaponTier;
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
 * CR-006 strict 3-class VoiceBolt (0ms syllable fallback — carries NO display word):
 * - acorn_knight: traveling crescent sword cleave wave (slash_arc / slash_crit / slash_lv5)
 * - firefly_weaver: Bezier-curving homing energy orb (orb_firefly / orb_star) -> starburst AoE
 * - feather_ranger: high-speed piercing arrow (arrow_leaf / arrow_gold), pierces 1 enemy
 */
export class VoiceBolt {
  readonly container: Container;
  readonly archetype: ProjectileArchetype;
  readonly heroId: HeroId;
  readonly weaponTier: WeaponTier;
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
  private age: number;
  private readonly duration: number;
  private maxHits: number;
  private readonly sprite: Sprite;
  private readonly streakGfx: Graphics | null = null;
  private trailTimer = 0;

  constructor(assets: AssetLoader, opts: VoiceBoltOptions) {
    this.heroId = opts.heroId;
    this.weaponTier = opts.weaponTier;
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

    const baseAngle =
      Math.atan2(opts.targetY - opts.startY, opts.targetX - opts.startX) +
      (opts.spreadAngle ?? 0);

    this.container = new Container();
    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.visible = this.age >= 0;

    if (opts.heroId === 'acorn_knight') {
      this.archetype = 'slash_wave';
      const speed = opts.weaponTier === 5 ? 255 : 215;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = opts.weaponTier === 5 ? 0.38 : 0.3;
      this.hitRadius = opts.weaponTier === 5 ? 24 : 20;
      this.knockback = 7;
      this.splashRadius = 0;
      this.maxHits = 99; // Sweeping cleave hits all monsters in its path

      const texKey =
        opts.weaponTier === 5
          ? 'fx/slash_lv5'
          : opts.weaponTier === 3 || this.isCrit
            ? 'fx/slash_crit'
            : 'fx/slash_arc';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
      this.sprite.scale.set(
        opts.weaponTier === 5 ? 1.15 : 0.95,
        this.arcSign >= 0 ? 1 : -1
      );
      this.container.addChild(this.sprite);
    } else if (opts.heroId === 'firefly_weaver') {
      this.archetype = 'mage_orb';
      this.duration = 0.36;
      this.hitRadius = 12;
      this.knockback = 5;
      this.splashRadius = 14;
      this.maxHits = 1;

      const texKey =
        opts.weaponTier === 5 || this.isCrit ? 'fx/orb_star' : 'fx/orb_firefly';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.container.addChild(this.sprite);
    } else {
      this.archetype = 'ranger_arrow';
      const speed = opts.weaponTier === 5 ? 410 : 350;
      this.vx = Math.cos(baseAngle) * speed;
      this.vy = Math.sin(baseAngle) * speed;
      this.duration = 0.9;
      this.hitRadius = 11;
      this.knockback = 5;
      this.splashRadius = 0;
      this.maxHits = 2; // Voice bolt pierces 1 enemy (hits up to 2)

      // Crisp speed streak behind arrow
      this.streakGfx = new Graphics();
      this.streakGfx
        .rect(-18, -1, 14, this.isCrit ? 3 : 2)
        .fill({ color: this.isCrit ? 0xffd166 : 0xe4f6fa, alpha: 0.7 });
      this.streakGfx.rotation = baseAngle;
      this.container.addChild(this.streakGfx);

      const texKey =
        this.isCrit || opts.weaponTier === 5
          ? 'fx/arrow_gold'
          : 'fx/arrow_leaf';
      this.sprite = new Sprite(assets.get(texKey));
      this.sprite.anchor.set(0.5, 0.5);
      this.sprite.rotation = baseAngle;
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
    onTrailSpark?: (x: number, y: number, colorHex: string) => void
  ): { arrivedOrb?: boolean } {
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
      const grow = (this.weaponTier === 5 ? 1.15 : 0.95) + p * 0.25;
      this.sprite.scale.set(grow, this.arcSign >= 0 ? grow : -grow);

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.04;
        onTrailSpark(
          this.x,
          this.y,
          this.weaponTier === 5 ? '#FFD166' : '#93BCE6'
        );
      }

      if (this.age >= this.duration) {
        this.dead = true;
      }
    } else if (this.archetype === 'mage_orb') {
      // Homing update if target monster is still alive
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
      const curveAmp = Math.min(48, Math.max(20, dist * 0.35)) * this.arcSign;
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
      this.sprite.rotation += dt * 8;

      this.trailTimer -= dt;
      if (this.trailTimer <= 0 && onTrailSpark) {
        this.trailTimer = 0.03;
        onTrailSpark(
          this.x,
          this.y,
          this.weaponTier === 5 || this.isCrit ? '#FFD166' : '#C9A2E0'
        );
      }

      if (u >= 0.98) {
        this.dead = true;
        this.container.position.set(Math.round(this.x), Math.round(this.y));
        return { arrivedOrb: true };
      }
    } else {
      // Ranger fast piercing arrow
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      if (
        this.age >= this.duration ||
        this.x < -30 ||
        this.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 30 ||
        this.y < -30 ||
        this.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 30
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
