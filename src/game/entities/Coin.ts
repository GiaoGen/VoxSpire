import { Container, Sprite } from 'pixi.js';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { Vec2 } from '@/game/core/types';

export class Coin {
  readonly container: Container;
  readonly value: number;

  x: number;
  y: number;
  collected = false;

  private vx: number;
  private vy: number;
  private z = 4;
  private vz: number;
  private age = 0;
  private magnetActive = false;
  private readonly sprite: Sprite;

  constructor(assets: AssetLoader, x: number, y: number, value = 1) {
    this.x = x;
    this.y = y;
    this.value = value;

    const angle = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * 44;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed * 0.65;
    this.vz = 75 + Math.random() * 35;

    this.container = new Container();
    this.container.position.set(Math.round(x), Math.round(y));
    this.container.zIndex = Math.round(y);

    this.sprite = new Sprite(assets.get('ui/icon_coin'));
    this.sprite.anchor.set(0.5, 0.5);
    this.container.addChild(this.sprite);
  }

  update(dt: number, heroPos: Vec2, heroAlive: boolean): boolean {
    if (this.collected) return false;
    this.age += dt;

    // Parabolic bounce physics on spawn
    if (this.z > 0 || this.vz > 0) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      this.vz -= 290 * dt;
      if (this.z <= 0) {
        this.z = 0;
        if (Math.abs(this.vz) > 28) {
          this.vz = -this.vz * 0.42;
          this.vx *= 0.55;
          this.vy *= 0.55;
        } else {
          this.vz = 0;
          this.vx = 0;
          this.vy = 0;
        }
      }
    }

    // Magnetize toward hero once briefly settled
    if (heroAlive && this.age >= 0.18) {
      const dx = heroPos.x - this.x;
      const dy = heroPos.y - 8 - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= ENGINE_CONSTANTS.COIN_COLLECT_RADIUS) {
        this.collected = true;
        return true;
      }

      if (dist <= ENGINE_CONSTANTS.COIN_MAGNET_RADIUS) {
        this.magnetActive = true;
      }

      if (this.magnetActive && dist > 0.01) {
        const pullSpeed = 210 + Math.min(180, this.age * 90);
        this.x += (dx / dist) * pullSpeed * dt;
        this.y += (dy / dist) * pullSpeed * dt;
        this.z = Math.max(0, this.z - 40 * dt);
      }
    }

    // Gentle idle bob + shimmer
    const bob = this.z === 0 ? Math.sin(this.age * 7) * 1.5 : 0;
    this.sprite.position.set(0, Math.round(-this.z - 4 + bob));
    const shimmer = 0.85 + Math.abs(Math.sin(this.age * 6)) * 0.15;
    this.sprite.scale.set(shimmer, 1);

    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.zIndex = Math.round(this.y);
    return false;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
