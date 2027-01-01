import { WOW_REWARD_MAP } from '@/config/cards';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  ActiveBuffsSnapshot,
  HeroId,
  UltimateCard,
  WowType,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';

export interface WordStormTornado {
  x: number;
  y: number;
  phase: number;
}

export interface SmartAutoCastContext {
  aliveMonsterCount: number;
  nearbyMonsterCount: number;
  hasBoss: boolean;
  hpRatio: number;
}

export interface GrantWowOptions {
  wowType: WowType;
  score: number;
  quoteSnippet: string;
  locale: LocaleCode;
  heroId: HeroId;
  elapsedSec: number;
}

export interface GrantWowResult {
  bannerText: string;
  bannerType: string;
  autoCastCard?: UltimateCard;
  immediateEffect?: 'overload' | 'speechless';
  legendary: boolean;
  bonusCoins: number;
}

const STORM_ORBIT_RADIUS_PX = 48;
const STORM_ANGULAR_SPEED_RAD = 3.2;
const LEGENDARY_BONUS_COINS = 10;

/**
 * Manages the Stage 3 Wow reward system:
 * - 20s global Wow cooldown
 * - 3-slot Ultimate Card Hand (ANALOGY -> meteor, HUMOR -> storm, STORY -> frost)
 * - Auto-cast toggle & overflow auto-cast when hand exceeds 3 cards
 * - Immediate Buff (INSIGHT -> Overload x1.5 dmg & x2 bullets) & Debuff (REBUTTAL -> Speechless)
 * - Firefly Weaver passive (+35% buff duration & ultimate damage)
 * - 3 orbiting Word Storm tornados around the hero
 */
export class WowSystem {
  readonly cards: UltimateCard[] = [];
  autoCastCards = true;
  wowCount = 0;

  overloadRemainingSec = 0;
  speechlessRemainingSec = 0;
  stormRemainingSec = 0;
  frostRemainingSec = 0;

  private cooldownRemainingSec = 0;
  private stormOrbitAngle = 0;
  private stormLegendary = false;
  private nextCardUid = 0;

  getPassiveMultiplier(heroId: HeroId): number {
    return heroId === 'firefly_weaver'
      ? ENGINE_CONSTANTS.FIREFLY_PASSIVE_BONUS
      : 1.0;
  }

  setAutoCastCards(enabled: boolean): void {
    this.autoCastCards = enabled;
  }

  grantWow(opts: GrantWowOptions): GrantWowResult {
    const spec = WOW_REWARD_MAP[opts.wowType];
    const legendary = opts.score >= 5;
    const bonusCoins = legendary ? LEGENDARY_BONUS_COINS : 0;
    const passiveMult = this.getPassiveMultiplier(opts.heroId);
    const legendaryMult = legendary ? 1.5 : 1.0;

    this.cooldownRemainingSec = ENGINE_CONSTANTS.WOW_COOLDOWN_SEC;
    this.wowCount += 1;

    const cleanQuote = opts.quoteSnippet.trim().slice(0, 22);
    const isEn = opts.locale === 'en-US';
    const badge = isEn ? spec.badgeEn : spec.badge;
    const rewardName = isEn ? spec.nameEn : spec.name;
    const legendarySuffix = legendary ? (isEn ? ' ★LEGEND' : ' ★传说') : '';
    const bannerText = cleanQuote
      ? isEn
        ? `${badge} "${cleanQuote}" → ${rewardName}${legendarySuffix}`
        : `${badge}「${cleanQuote}」→ ${rewardName}${legendarySuffix}`
      : `${badge} ${rewardName}${legendarySuffix}`;

    if (spec.rewardKind === 'card') {
      const card: UltimateCard = {
        id: `card_${++this.nextCardUid}`,
        kind: spec.cardKind ?? 'meteor',
        wowType: opts.wowType,
        name: rewardName,
        badge,
        quoteSnippet: cleanQuote,
        iconPath: spec.iconPath,
        legendary,
        createdAtSec: opts.elapsedSec,
      };

      this.cards.push(card);
      if (this.cards.length > ENGINE_CONSTANTS.WOW_MAX_CARDS) {
        const oldest = this.cards.shift();
        return {
          bannerText,
          bannerType: opts.wowType,
          autoCastCard: oldest,
          legendary,
          bonusCoins,
        };
      }

      return {
        bannerText,
        bannerType: opts.wowType,
        legendary,
        bonusCoins,
      };
    }

    if (spec.rewardKind === 'buff') {
      const duration =
        ENGINE_CONSTANTS.WOW_OVERLOAD_DURATION_SEC * passiveMult * legendaryMult;
      this.overloadRemainingSec = Math.max(this.overloadRemainingSec, duration);
      return {
        bannerText,
        bannerType: opts.wowType,
        immediateEffect: 'overload',
        legendary,
        bonusCoins,
      };
    }

    // REBUTTAL -> speechless debuff
    const duration =
      ENGINE_CONSTANTS.WOW_SPEECHLESS_DURATION_SEC * passiveMult * legendaryMult;
    this.speechlessRemainingSec = Math.max(
      this.speechlessRemainingSec,
      duration
    );
    return {
      bannerText,
      bannerType: opts.wowType,
      immediateEffect: 'speechless',
      legendary,
      bonusCoins,
    };
  }

  castCard(index: number): UltimateCard | null {
    if (index < 0 || index >= this.cards.length) return null;
    const [removed] = this.cards.splice(index, 1);
    return removed ?? null;
  }

  /**
   * V1.3 Smart Auto-Cast card selector:
   * - Overflow protection: hand full (3 cards) -> immediately cast oldest when enemies present
   * - Frost: hpRatio < 0.65 or >= 3 nearby monsters
   * - Meteor: >= 5 alive monsters or active Boss
   * - Storm: >= 3 nearby monsters
   */
  pickSmartAutoCastIndex(ctx: SmartAutoCastContext): number {
    if (!this.autoCastCards || this.cards.length === 0) return -1;
    if (ctx.aliveMonsterCount <= 0 && !ctx.hasBoss) return -1;

    // 1. Tactical priority check first
    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (
        card.kind === 'frost' &&
        (ctx.hpRatio < 0.65 || ctx.nearbyMonsterCount >= 3)
      ) {
        return i;
      }
      if (
        card.kind === 'meteor' &&
        (ctx.aliveMonsterCount >= 5 || ctx.hasBoss)
      ) {
        return i;
      }
      if (card.kind === 'storm' && ctx.nearbyMonsterCount >= 3) {
        return i;
      }
    }

    // 2. Full hand (3 cards): immediately cast oldest to prevent overflow
    if (this.cards.length >= ENGINE_CONSTANTS.WOW_MAX_CARDS) {
      return 0;
    }

    return -1;
  }

  /** V1.1 Shop: adds a purchased Ultimate Card directly into the 3-slot hand. */
  addPurchasedCard(
    kind: UltimateCard['kind'],
    locale: LocaleCode,
    elapsedSec: number
  ): UltimateCard {
    const wowType: WowType =
      kind === 'meteor' ? 'ANALOGY' : kind === 'storm' ? 'HUMOR' : 'STORY';
    const spec = WOW_REWARD_MAP[wowType];
    const isEn = locale === 'en-US';
    const card: UltimateCard = {
      id: `shop_card_${++this.nextCardUid}`,
      kind,
      wowType,
      name: isEn ? spec.nameEn : spec.name,
      badge: isEn ? '★ SHOP' : '★ 商店秘技',
      quoteSnippet: isEn ? spec.nameEn : spec.name,
      iconPath: spec.iconPath,
      legendary: false,
      createdAtSec: elapsedSec,
    };
    this.cards.push(card);
    if (this.cards.length > ENGINE_CONSTANTS.WOW_MAX_CARDS) {
      this.cards.shift();
    }
    return card;
  }

  startStorm(heroId: HeroId, legendary: boolean): number {
    const passiveMult = this.getPassiveMultiplier(heroId);
    const duration =
      ENGINE_CONSTANTS.WOW_STORM_DURATION_SEC *
      passiveMult *
      (legendary ? 1.5 : 1.0);
    this.stormRemainingSec = Math.max(this.stormRemainingSec, duration);
    this.stormLegendary = this.stormLegendary || legendary;
    return duration;
  }

  startFrost(heroId: HeroId, legendary: boolean): number {
    const passiveMult = this.getPassiveMultiplier(heroId);
    const duration =
      ENGINE_CONSTANTS.WOW_FROST_DURATION_SEC *
      passiveMult *
      (legendary ? 1.5 : 1.0);
    this.frostRemainingSec = Math.max(this.frostRemainingSec, duration);
    return duration;
  }

  isStormLegendary(): boolean {
    return this.stormLegendary;
  }

  update(dt: number, heroX: number, heroY: number): WordStormTornado[] {
    const safeDt = Math.max(0, dt);

    if (this.cooldownRemainingSec > 0) {
      this.cooldownRemainingSec = Math.max(
        0,
        this.cooldownRemainingSec - safeDt
      );
    }
    if (this.overloadRemainingSec > 0) {
      this.overloadRemainingSec = Math.max(
        0,
        this.overloadRemainingSec - safeDt
      );
    }
    if (this.speechlessRemainingSec > 0) {
      this.speechlessRemainingSec = Math.max(
        0,
        this.speechlessRemainingSec - safeDt
      );
    }
    if (this.frostRemainingSec > 0) {
      this.frostRemainingSec = Math.max(0, this.frostRemainingSec - safeDt);
    }

    if (this.stormRemainingSec > 0) {
      this.stormRemainingSec = Math.max(0, this.stormRemainingSec - safeDt);
      if (this.stormRemainingSec <= 0) {
        this.stormLegendary = false;
        return [];
      }

      this.stormOrbitAngle += safeDt * STORM_ANGULAR_SPEED_RAD;
      const tornados: WordStormTornado[] = [];
      const centerY = heroY - 10;
      for (let i = 0; i < 3; i++) {
        const angle = this.stormOrbitAngle + (i * Math.PI * 2) / 3;
        tornados.push({
          x: heroX + Math.cos(angle) * STORM_ORBIT_RADIUS_PX,
          y: centerY + Math.sin(angle) * STORM_ORBIT_RADIUS_PX * 0.78,
          phase: this.stormOrbitAngle * 2.2 + i * 2.1,
        });
      }
      return tornados;
    }

    this.stormLegendary = false;
    return [];
  }

  getActiveBuffs(): ActiveBuffsSnapshot {
    return {
      overloadRemainingSec: Number(this.overloadRemainingSec.toFixed(1)),
      speechlessRemainingSec: Number(this.speechlessRemainingSec.toFixed(1)),
      stormRemainingSec: Number(this.stormRemainingSec.toFixed(1)),
      frostRemainingSec: Number(this.frostRemainingSec.toFixed(1)),
    };
  }

  getCardsSnapshot(): UltimateCard[] {
    return [...this.cards];
  }

  getDamageMultiplier(): number {
    return this.overloadRemainingSec > 0 ? 1.5 : 1.0;
  }

  getBulletCountMultiplier(): number {
    return this.overloadRemainingSec > 0 ? 2 : 1;
  }

  isOnCooldown(): boolean {
    return this.cooldownRemainingSec > 0;
  }

  getCooldownRemaining(): number {
    return Number(this.cooldownRemainingSec.toFixed(1));
  }

  reset(): void {
    this.cards.length = 0;
    this.wowCount = 0;
    this.overloadRemainingSec = 0;
    this.speechlessRemainingSec = 0;
    this.stormRemainingSec = 0;
    this.frostRemainingSec = 0;
    this.cooldownRemainingSec = 0;
    this.stormOrbitAngle = 0;
    this.stormLegendary = false;
  }
}
