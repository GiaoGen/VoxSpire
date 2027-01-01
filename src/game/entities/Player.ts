import { Container, Sprite } from 'pixi.js';
import { HERO_CONFIGS } from '@/config/characters';
import {
  computeHeroLevelStats,
  type HeroLevelStats,
} from '@/config/progression';
import { getStarterWeaponId, getWeaponDef } from '@/config/weapons';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  HeroConfig,
  HeroId,
  Vec2,
  WeaponId,
  WeaponTier,
} from '@/game/core/types';

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface PlayerDamageResult {
  dealt: number;
  shielded: boolean;
  died: boolean;
  waveShieldAbsorbed?: boolean;
}

export interface PlayerTakeDamageOptions {
  invulnSec?: number;
  armorDamageReduction?: number; // 0..0.55
  speechShieldReduction?: number; // 0..0.75
}

export class Player {
  readonly container: Container;
  private readonly assets: AssetLoader;

  private readonly ultRingSprite: Sprite;
  private readonly shadowSprite: Sprite;
  private readonly bodySprite: Sprite;
  private readonly weaponSprite: Sprite;
  private readonly shieldSprite: Sprite;

  heroId: HeroId;
  heroLevel = 1;
  weaponId: WeaponId;
  weaponRefine = 0;
  weaponTier: WeaponTier;
  config: HeroConfig;

  x: number;
  y: number;
  vx = 0;
  vy = 0;

  hp: number;
  maxHp: number;
  dead = false;

  private restMaxHpBonus = 0;
  private equipmentMaxHpBonus = 0;
  private waveShieldLayers = 0;
  private slowTimer = 0;

  facing: 1 | -1 = 1;
  aimAngle = 0;

  speaking = false;
  private speechGraceTimer = 0;
  private invulnTimer = 0;
  private hurtTimer = 0;
  private flashTimer = 0;
  private castTimer = 0;
  private shieldFlashTimer = 0;

  private attackSwingTimer = 0;
  private attackSwingDuration = 0.22;
  private swingDir: 1 | -1 = 1;

  private charging = false;
  private chargeProgress = 0;
  private chargePhase = 0;

  private knockX = 0;
  private knockY = 0;

  private breathPhase = 0;
  private walkPhase = 0;
  private dustTimer = 0;
  private deathProgress = 0;
  private isMoving = false;

  constructor(
    assets: AssetLoader,
    heroId: HeroId,
    weaponTier: WeaponTier,
    startX: number,
    startY: number
  ) {
    this.assets = assets;
    this.heroId = heroId;
    this.heroLevel = 1;
    this.weaponId = getStarterWeaponId(heroId);
    this.weaponRefine = 0;
    this.weaponTier = weaponTier;
    this.config = HERO_CONFIGS[heroId];

    this.x = startX;
    this.y = startY;
    this.maxHp = this.config.maxHp;
    this.hp = this.maxHp;

    this.container = new Container();
    this.container.position.set(Math.round(startX), Math.round(startY));
    this.container.zIndex = Math.round(startY);

    // 1. Ultimate rune ring beneath feet
    this.ultRingSprite = new Sprite(assets.get('fx/ult_rune_ring'));
    this.ultRingSprite.anchor.set(0.5, 0.5);
    this.ultRingSprite.position.set(0, -4);
    this.ultRingSprite.visible = false;
    this.container.addChild(this.ultRingSprite);

    // 2. Ground foot shadow
    this.shadowSprite = new Sprite(assets.get('fx/foot_shadow'));
    this.shadowSprite.anchor.set(0.5, 0.5);
    this.shadowSprite.position.set(0, -1);
    this.shadowSprite.alpha = 0.45;
    this.container.addChild(this.shadowSprite);

    // 3. Body sprite anchored at bottom-center (0.5, 0.95)
    this.bodySprite = new Sprite(assets.get(`heroes/${heroId}_idle0`));
    this.bodySprite.anchor.set(0.5, 0.95);
    this.container.addChild(this.bodySprite);

    // 4. Independent 360-degree rotating weapon sprite (V1.1 18 bespoke weapons)
    const starterWeapon = getWeaponDef(this.weaponId);
    this.weaponSprite = new Sprite(assets.get(starterWeapon.textureKey));
    this.weaponSprite.anchor.set(
      starterWeapon.anchor[0],
      starterWeapon.anchor[1]
    );
    this.container.addChild(this.weaponSprite);

    // 5. Speech shield ripple overlay
    this.shieldSprite = new Sprite(assets.get('fx/shield_ripple'));
    this.shieldSprite.anchor.set(0.5, 0.5);
    this.shieldSprite.position.set(0, -15);
    this.shieldSprite.visible = false;
    this.container.addChild(this.shieldSprite);
  }

  isSpeechShieldActive(): boolean {
    return this.speaking || this.speechGraceTimer > 0;
  }

  setSpeaking(speaking: boolean): void {
    if (this.speaking && !speaking) {
      this.speechGraceTimer = ENGINE_CONSTANTS.SPEECH_SHIELD_GRACE_SEC;
    }
    this.speaking = speaking;
    if (speaking) {
      this.speechGraceTimer = ENGINE_CONSTANTS.SPEECH_SHIELD_GRACE_SEC;
    }
  }

  setHero(heroId: HeroId): void {
    if (this.heroId === heroId) return;
    const hpRatio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.heroId = heroId;
    this.config = HERO_CONFIGS[heroId];
    this.recomputeMaxHp();
    this.hp = this.dead
      ? 0
      : Math.max(1, Math.min(this.maxHp, Math.round(hpRatio * this.maxHp)));
    this.bodySprite.texture = this.assets.get(`heroes/${heroId}_idle0`);
    this.setWeaponId(getStarterWeaponId(heroId), 0);
  }

  private recomputeMaxHp(): void {
    this.maxHp = Math.max(
      1,
      Math.round(
        this.config.maxHp + this.restMaxHpBonus + this.equipmentMaxHpBonus
      )
    );
  }

  /**
   * V1.3: MaxHP only grows during Wave Rest intermissions ("树心滋养 +15 MaxHP").
   */
  addRestMaxHp(amount: number): number {
    const safe = Math.max(0, Math.round(amount));
    if (safe <= 0) return 0;
    this.restMaxHpBonus += safe;
    this.recomputeMaxHp();
    if (!this.dead) {
      this.hp = Math.min(this.maxHp, this.hp + safe);
    }
    return safe;
  }

  /**
   * V1.3: Dynamically adjusts MaxHP when equipping/swapping armor in the Blacksmith.
   */
  setEquipmentMaxHpBonus(bonus: number): number {
    const safe = Math.max(0, Math.round(bonus));
    const delta = safe - this.equipmentMaxHpBonus;
    if (delta === 0) return 0;
    this.equipmentMaxHpBonus = safe;
    this.recomputeMaxHp();
    if (!this.dead) {
      if (delta > 0) {
        this.hp = Math.min(this.maxHp, this.hp + delta);
      } else if (this.hp > this.maxHp) {
        this.hp = this.maxHp;
      }
    }
    return delta;
  }

  /**
   * V1.3: Grants wave-start immunity shield layers (absorbs 1 hit completely per layer).
   */
  grantWaveShield(layers = 1): void {
    const safe = Math.max(0, Math.floor(layers));
    this.waveShieldLayers = Math.max(this.waveShieldLayers, safe);
  }

  getWaveShieldLayers(): number {
    return this.waveShieldLayers;
  }

  applySlow(sec: number): void {
    if (this.dead || sec <= 0) return;
    this.slowTimer = Math.max(this.slowTimer, sec);
  }

  isSlowed(): boolean {
    return this.slowTimer > 0;
  }

  getMoveSpeedSlowMult(): number {
    return this.slowTimer > 0 ? 0.68 : 1.0;
  }

  setWeaponId(weaponId: WeaponId, refine = 0): void {
    const def = getWeaponDef(weaponId);
    if (!def) return;
    this.weaponId = weaponId;
    this.weaponRefine = Math.max(0, Math.floor(refine));
    this.weaponSprite.texture = this.assets.get(def.textureKey);
    this.weaponSprite.anchor.set(def.anchor[0], def.anchor[1]);
  }

  applyHeroLevel(
    nextLevel: number,
    opts?: { grantHpGain?: boolean }
  ): { maxHpGain: number; stats: HeroLevelStats } {
    const stats = computeHeroLevelStats(
      nextLevel,
      this.config.baseAtk,
      this.config.maxHp
    );
    const prevMaxHp = this.maxHp;
    this.heroLevel = stats.heroLevel;
    this.recomputeMaxHp();
    const maxHpGain = Math.max(0, this.maxHp - prevMaxHp);
    if (opts?.grantHpGain !== false && maxHpGain > 0 && !this.dead) {
      this.hp = Math.min(this.maxHp, this.hp + maxHpGain);
    } else if (this.hp > this.maxHp) {
      this.hp = this.maxHp;
    }
    return { maxHpGain, stats };
  }

  setWeaponTier(tier: WeaponTier): void {
    if (this.weaponTier === tier) return;
    this.weaponTier = tier;
  }

  reset(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.heroLevel = 1;
    this.config = HERO_CONFIGS[this.heroId];
    this.restMaxHpBonus = 0;
    this.equipmentMaxHpBonus = 0;
    this.waveShieldLayers = 0;
    this.slowTimer = 0;
    this.maxHp = this.config.maxHp;
    this.hp = this.maxHp;
    this.setWeaponId(getStarterWeaponId(this.heroId), 0);
    this.dead = false;
    this.facing = 1;
    this.aimAngle = 0;
    this.invulnTimer = 0;
    this.hurtTimer = 0;
    this.flashTimer = 0;
    this.castTimer = 0;
    this.shieldFlashTimer = 0;
    this.attackSwingTimer = 0;
    this.charging = false;
    this.chargeProgress = 0;
    this.chargePhase = 0;
    this.knockX = 0;
    this.knockY = 0;
    this.deathProgress = 0;
    this.bodySprite.alpha = 1;
    this.bodySprite.tint = 0xffffff;
    this.bodySprite.rotation = 0;
    this.bodySprite.position.set(0, 0);
    this.weaponSprite.visible = true;
    this.weaponSprite.alpha = 1;
    this.weaponSprite.tint = 0xffffff;
    this.weaponSprite.rotation = 0;
    this.ultRingSprite.visible = false;
    this.ultRingSprite.tint = 0xffffff;
    this.ultRingSprite.scale.set(1, 1);
    this.container.position.set(Math.round(x), Math.round(y));
    this.container.zIndex = Math.round(y);
  }

  /**
   * Requirement 1: Target-locked facing priority with 6px hysteresis deadzone,
   * falling back to movement facing, plus smooth 360-degree weapon aiming.
   */
  updateFacingAndAim(
    target: Vec2 | null,
    moveVx: number,
    moveVy: number,
    dt: number
  ): void {
    if (this.dead) return;

    let desiredAngle = this.aimAngle;
    if (target) {
      const dx = target.x - this.x;
      const dy = target.y - 12 - (this.y - 12);
      if (Math.abs(dx) >= ENGINE_CONSTANTS.FACING_HYSTERESIS_PX) {
        this.facing = dx >= 0 ? 1 : -1;
      }
      desiredAngle = Math.atan2(dy, dx);
    } else if (Math.hypot(moveVx, moveVy) > 5) {
      if (Math.abs(moveVx) >= ENGINE_CONSTANTS.FACING_HYSTERESIS_PX * 0.5) {
        this.facing = moveVx >= 0 ? 1 : -1;
      }
      desiredAngle = this.facing === 1 ? 0 : Math.PI;
    } else {
      desiredAngle = this.facing === 1 ? 0 : Math.PI;
    }

    const diff = normalizeAngle(desiredAngle - this.aimAngle);
    const maxStep = Math.min(1, dt * 18);
    this.aimAngle = normalizeAngle(this.aimAngle + diff * maxStep);
  }

  triggerAttack(targetX: number, targetY: number, isCrit: boolean): void {
    if (this.dead) return;
    const dx = targetX - this.x;
    const dy = targetY - (this.y - 12);
    if (Math.abs(dx) >= ENGINE_CONSTANTS.FACING_HYSTERESIS_PX) {
      this.facing = dx >= 0 ? 1 : -1;
    }
    this.aimAngle = Math.atan2(dy, dx);
    this.swingDir = this.swingDir === 1 ? -1 : 1;
    this.attackSwingDuration =
      this.heroId === 'acorn_knight'
        ? isCrit
          ? 0.26
          : 0.21
        : this.heroId === 'firefly_weaver'
          ? 0.22
          : 0.18;
    this.attackSwingTimer = this.attackSwingDuration;
  }

  getLastSwingDir(): 1 | -1 {
    return this.swingDir;
  }

  triggerUltimateCast(): void {
    if (this.dead) return;
    this.charging = false;
    this.chargeProgress = 0;
    this.castTimer = 0.45;
  }

  /**
   * Stage 2: Breathless Chant (屏息咏唱) crouching/channeling pose while holding Space.
   * `progress` is normalized 0..1 across up to 12s of charging.
   */
  setCharging(charging: boolean, progress: number): void {
    this.charging = charging;
    this.chargeProgress = charging ? Math.max(0, Math.min(1, progress)) : 0;
    if (!charging) {
      this.weaponSprite.tint = 0xffffff;
    }
  }

  /**
   * Brief radiant release pose on letting go of a charged utterance.
   */
  triggerChargeBurst(): void {
    if (this.dead) return;
    this.charging = false;
    this.chargeProgress = 0;
    this.castTimer = 0.42;
  }

  getWeaponTipWorldPos(): Vec2 {
    const [ox, oy] = this.config.weaponOffset;
    const baseX = this.x + this.facing * ox;
    const baseY = this.y + oy;
    const reach = this.heroId === 'acorn_knight' ? 14 : 11;
    return {
      x: baseX + Math.cos(this.aimAngle) * reach,
      y: baseY + Math.sin(this.aimAngle) * reach,
    };
  }

  takeDamage(
    rawDamage: number,
    sourceX: number,
    sourceY: number,
    opts?: PlayerTakeDamageOptions
  ): PlayerDamageResult | null {
    if (this.dead || this.invulnTimer > 0) return null;

    const invulnDuration = Math.max(
      0.15,
      opts?.invulnSec ?? ENGINE_CONSTANTS.HERO_INVULN_SEC
    );

    // Wave-start immunity shield absorbs 1 full hit cleanly
    if (this.waveShieldLayers > 0) {
      this.waveShieldLayers -= 1;
      this.invulnTimer = invulnDuration;
      this.shieldFlashTimer = 0.36;
      const dx = this.x - sourceX;
      const dy = this.y - sourceY;
      const dist = Math.max(1, Math.hypot(dx, dy));
      this.knockX = (dx / dist) * 4;
      this.knockY = (dy / dist) * 4;
      return {
        dealt: 0,
        shielded: true,
        died: false,
        waveShieldAbsorbed: true,
      };
    }

    const shielded = this.isSpeechShieldActive();
    const speechRed = shielded
      ? Math.max(
          0,
          Math.min(
            0.75,
            opts?.speechShieldReduction ??
              ENGINE_CONSTANTS.SPEECH_SHIELD_REDUCTION
          )
        )
      : 0;
    const armorRed = Math.max(
      0,
      Math.min(0.55, opts?.armorDamageReduction ?? 0)
    );
    const mult = (1 - speechRed) * (1 - armorRed);
    const dealt = Math.max(1, Math.round(rawDamage * mult));

    this.hp = Math.max(0, this.hp - dealt);
    this.flashTimer = 0.12;
    this.hurtTimer = 0.28;
    this.invulnTimer = invulnDuration;
    if (shielded) {
      this.shieldFlashTimer = 0.32;
    }

    const dx = this.x - sourceX;
    const dy = this.y - sourceY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const kbForce = shielded ? 5 : 9;
    this.knockX = (dx / dist) * kbForce;
    this.knockY = (dy / dist) * kbForce;

    const died = this.hp <= 0;
    if (died) {
      this.dead = true;
      this.deathProgress = 0;
      this.vx = 0;
      this.vy = 0;
    }

    return { dealt, shielded, died };
  }

  heal(amount: number): number {
    if (this.dead || amount <= 0) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - before;
  }

  update(
    dt: number,
    elapsedSec: number,
    onFootDust?: (x: number, y: number) => void
  ): void {
    // Decrement timers with effectiveDt
    if (!this.speaking && this.speechGraceTimer > 0) {
      this.speechGraceTimer = Math.max(0, this.speechGraceTimer - dt);
    }
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
    if (this.hurtTimer > 0) {
      this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    }
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }
    if (this.castTimer > 0) {
      this.castTimer = Math.max(0, this.castTimer - dt);
    }
    if (this.shieldFlashTimer > 0) {
      this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - dt);
    }
    if (this.attackSwingTimer > 0) {
      this.attackSwingTimer = Math.max(0, this.attackSwingTimer - dt);
    }
    if (this.slowTimer > 0) {
      this.slowTimer = Math.max(0, this.slowTimer - dt);
    }

    // Damped knockback decay
    const damp = Math.pow(0.0018, dt);
    this.knockX *= damp;
    this.knockY *= damp;
    if (Math.abs(this.knockX) < 0.05) this.knockX = 0;
    if (Math.abs(this.knockY) < 0.05) this.knockY = 0;

    // Position container
    this.container.position.set(
      Math.round(this.x + this.knockX),
      Math.round(this.y + this.knockY)
    );
    this.container.zIndex = Math.round(this.y);

    // Requirement 5: Death fall-over & weapon drop
    if (this.dead) {
      this.deathProgress = Math.min(1, this.deathProgress + dt * 2.4);
      const p = this.deathProgress;
      const easeOut = 1 - (1 - p) * (1 - p);

      this.bodySprite.texture = this.assets.get(`heroes/${this.heroId}_hurt`);
      this.bodySprite.tint = 0xffffff;
      this.bodySprite.alpha = 1;
      this.bodySprite.scale.set(this.facing, 1);
      this.bodySprite.rotation = this.facing * easeOut * (Math.PI * 0.44);
      this.bodySprite.position.set(this.facing * easeOut * 4, easeOut * 3);

      this.weaponSprite.visible = true;
      this.weaponSprite.alpha = 1;
      this.weaponSprite.position.set(
        this.facing * (12 + easeOut * 10),
        -4 + easeOut * 5
      );
      this.weaponSprite.scale.set(this.facing, 1);
      this.weaponSprite.rotation = this.facing * (0.35 + easeOut * 0.9);

      this.ultRingSprite.visible = false;
      this.shieldSprite.visible = false;
      return;
    }

    // Requirement 2: Breathing (2.1s cycle) vs bouncy Q-hop movement
    this.breathPhase += dt * ((Math.PI * 2) / 2.1);
    const speed = Math.hypot(this.vx, this.vy);
    this.isMoving = speed > 8;

    let hop = 0;
    let bodyRot = 0;
    let scaleX = this.facing;
    let scaleY = 1;
    let lungeX = 0;
    let lungeY = 0;

    if (this.isMoving) {
      this.walkPhase += dt * 12;
      hop = Math.abs(Math.sin(this.walkPhase)) * 3.5;
      bodyRot = Math.sin(this.walkPhase) * 0.09;
      scaleY = 1 + Math.cos(this.walkPhase * 2) * 0.05;
      scaleX = this.facing * (1 - Math.cos(this.walkPhase * 2) * 0.03);

      this.dustTimer -= dt;
      if (this.dustTimer <= 0 && onFootDust) {
        this.dustTimer = 0.16;
        onFootDust(this.x - this.facing * 5, this.y - 1);
      }
    } else {
      const breathSin = Math.sin(this.breathPhase);
      scaleY = 1 + breathSin * 0.028;
      scaleX = this.facing * (1 - breathSin * 0.015);
    }

    // Body frame selection
    const breathFrame = Math.sin(this.breathPhase) > 0.25 ? 'idle1' : 'idle0';
    let bodyTexKey = `heroes/${this.heroId}_${breathFrame}`;
    let bodyTint = 0xffffff;

    // Requirement 3: Attack, Cast & Breathless Chant Charging poses
    let weaponAngleOffset = Math.sin(this.breathPhase) * 0.05;
    let weaponLocalOffX = this.facing * this.config.weaponOffset[0];
    let weaponLocalOffY = this.config.weaponOffset[1];
    let weaponTint = 0xffffff;
    let weaponScaleMag = 1;
    let overrideWeaponAngle: number | null = null;
    let showWeapon = true;

    if (this.castTimer > 0) {
      bodyTexKey = `heroes/${this.heroId}_cast`;
      hop = Math.max(hop, 3);
      scaleY = 1.06;
      showWeapon = this.castTimer < 0.12;
      this.ultRingSprite.visible = true;
      this.ultRingSprite.tint = 0xffd166;
      this.ultRingSprite.scale.set(1.12, 1.12);
      this.ultRingSprite.rotation = elapsedSec * 3.2;
      this.ultRingSprite.alpha = Math.min(1, this.castTimer / 0.12);
    } else if (this.charging) {
      // Dramatic low-gravity crouching/channeling pose with micro-tremble & raised glowing weapon
      this.chargePhase += dt * 4.5;
      const p = this.chargeProgress;
      const tremble = Math.sin(this.chargePhase * 48) * 1.2;
      const glowPulse = 0.5 + 0.5 * Math.sin(this.chargePhase * 18);

      bodyTexKey = `heroes/${this.heroId}_cast`;
      hop = Math.max(0, hop * 0.25) - 1.5;
      scaleY = 0.92 - p * 0.04;
      scaleX = this.facing * (1.06 + p * 0.04);
      bodyRot = -this.facing * (0.06 + p * 0.04);
      lungeX += tremble;

      // Weapon raised & glowing/pulsing
      showWeapon = true;
      weaponLocalOffX = this.facing * (this.config.weaponOffset[0] * 0.65);
      weaponLocalOffY = this.config.weaponOffset[1] - 7 - glowPulse * 1.8;
      overrideWeaponAngle = -Math.PI / 2 - this.facing * 0.18;
      weaponTint = glowPulse > 0.45 ? 0xffd166 : 0xfff8e7;
      weaponScaleMag = 1.04 + p * 0.1 + glowPulse * 0.06;

      // Softly visible & slowly spinning rune ring beneath feet
      this.ultRingSprite.visible = true;
      this.ultRingSprite.rotation = elapsedSec * 1.35;
      const ringScale = 0.78 + p * 0.34;
      this.ultRingSprite.scale.set(ringScale, ringScale);
      this.ultRingSprite.tint = p > 0.45 ? 0xffd166 : 0xa9d8ec;
      this.ultRingSprite.alpha = Math.min(0.88, 0.26 + p * 0.48 + glowPulse * 0.1);
    } else {
      this.ultRingSprite.visible = false;
      this.ultRingSprite.tint = 0xffffff;
      this.ultRingSprite.scale.set(1, 1);

      if (this.attackSwingTimer > 0) {
        const p = 1 - this.attackSwingTimer / this.attackSwingDuration;
        const snap = Math.sin(p * Math.PI);
        if (this.heroId === 'acorn_knight') {
          // Alternating forehand/backhand sword swing arc + forward step lunge
          lungeX = Math.cos(this.aimAngle) * snap * 7;
          lungeY = Math.sin(this.aimAngle) * snap * 4;
          bodyRot += this.facing * snap * 0.15;
          const arcLocal =
            this.swingDir === 1 ? -1.45 + p * 2.85 : 1.4 - p * 2.85;
          weaponAngleOffset = arcLocal * this.facing;
          weaponLocalOffX += Math.cos(this.aimAngle) * snap * 5;
          weaponLocalOffY += Math.sin(this.aimAngle) * snap * 3;
        } else if (this.heroId === 'firefly_weaver') {
          // Staff tip lift + hop pulse
          hop += snap * 2.5;
          weaponAngleOffset = (-0.45 + snap * 0.65) * this.facing;
          weaponLocalOffY -= snap * 5;
        } else {
          // Ranger bow draw recoil
          lungeX = -Math.cos(this.aimAngle) * snap * 3;
          lungeY = -Math.sin(this.aimAngle) * snap * 2;
          weaponLocalOffX -= Math.cos(this.aimAngle) * snap * 4;
          weaponLocalOffY -= Math.sin(this.aimAngle) * snap * 3;
          weaponAngleOffset = -snap * 0.1 * this.facing;
        }
      }
    }

    // Requirement 5: Hurt flash (120ms red-white blink) & backward lean
    if (this.flashTimer > 0) {
      const redPhase = Math.floor(this.flashTimer / 0.03) % 2 === 0;
      bodyTexKey = redPhase
        ? `heroes/${this.heroId}_flash`
        : `heroes/${this.heroId}_hurt`;
      bodyTint = redPhase ? 0xffffff : 0xd9584e;
      bodyRot = -this.facing * 0.18;
      scaleY = 0.88;
      scaleX = this.facing * 1.12;
    } else if (this.hurtTimer > 0) {
      bodyTexKey = `heroes/${this.heroId}_hurt`;
      bodyRot = -this.facing * 0.12;
    }

    // Invulnerability blinking (0.45 / 1.0 @ 80ms)
    const invulnAlpha =
      this.invulnTimer > 0
        ? Math.floor(elapsedSec / 0.08) % 2 === 0
          ? 0.45
          : 1.0
        : 1.0;

    // Apply body transform
    this.bodySprite.texture = this.assets.get(bodyTexKey);
    this.bodySprite.tint = bodyTint;
    this.bodySprite.alpha = invulnAlpha;
    this.bodySprite.position.set(
      Math.round(lungeX),
      Math.round(-hop + lungeY)
    );
    this.bodySprite.rotation = bodyRot;
    this.bodySprite.scale.set(scaleX, scaleY);

    // Shadow shrinks slightly during hop
    const shadowScale = Math.max(0.75, 1 - hop * 0.06);
    this.shadowSprite.scale.set(shadowScale, shadowScale);

    // Apply 360-degree weapon transform
    this.weaponSprite.visible = showWeapon;
    if (showWeapon) {
      const weaponBob = this.isMoving && !this.charging ? Math.sin(this.walkPhase) * 1.5 : 0;
      const finalAngle =
        overrideWeaponAngle !== null
          ? overrideWeaponAngle
          : this.aimAngle + weaponAngleOffset;
      const flipY =
        overrideWeaponAngle !== null
          ? this.facing
          : Math.cos(this.aimAngle) < 0
            ? -1
            : 1;
      this.weaponSprite.alpha = invulnAlpha;
      this.weaponSprite.tint = weaponTint;
      this.weaponSprite.position.set(
        Math.round(weaponLocalOffX + lungeX),
        Math.round(weaponLocalOffY - hop + weaponBob + lungeY)
      );
      this.weaponSprite.scale.set(weaponScaleMag, flipY * weaponScaleMag);
      this.weaponSprite.rotation = finalAngle;
    }

    // Speech shield / Wave-start shield visual ripple
    if (this.shieldFlashTimer > 0) {
      this.shieldSprite.visible = true;
      const sp = this.shieldFlashTimer / 0.32;
      this.shieldSprite.alpha = 0.45 + sp * 0.55;
      this.shieldSprite.tint = sp > 0.5 ? 0x9be0d8 : 0xffd166;
      const sc = 1 + (1 - sp) * 0.25;
      this.shieldSprite.scale.set(sc, sc);
      this.shieldSprite.position.set(0, Math.round(-15 - hop));
    } else if (this.waveShieldLayers > 0) {
      this.shieldSprite.visible = true;
      this.shieldSprite.alpha = 0.36 + Math.sin(elapsedSec * 6) * 0.1;
      this.shieldSprite.tint = 0xffd166;
      this.shieldSprite.scale.set(1.06, 1.06);
      this.shieldSprite.position.set(0, Math.round(-15 - hop));
    } else if (this.isSpeechShieldActive()) {
      this.shieldSprite.visible = true;
      this.shieldSprite.alpha = 0.26 + Math.sin(elapsedSec * 7) * 0.08;
      this.shieldSprite.tint = 0x9be0d8;
      this.shieldSprite.scale.set(1, 1);
      this.shieldSprite.position.set(0, Math.round(-15 - hop));
    } else {
      this.shieldSprite.visible = false;
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
