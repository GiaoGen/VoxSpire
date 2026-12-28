import { UPGRADE_DEFS } from '@/config/upgrades';
import {
  getWeaponDef,
  getWeaponsForHero,
  type WeaponDef,
} from '@/config/weapons';
import type {
  HeroId,
  ShopLevelUpBanner,
  ShopSlotSnapshot,
  ShopStateSnapshot,
  UltimateCardKind,
  UpgradeDef,
  WeaponId,
  WeaponRarity,
} from '@/game/core/types';
import type { UpgradeSystem } from '@/game/systems/UpgradeSystem';
import type { LocaleCode } from '@/locales/types';

export type ShopVoiceAction =
  | { type: 'buy_slot'; index: number }
  | { type: 'reroll' }
  | { type: 'hone_level' }
  | { type: 'close' };

export interface OpenShopParams {
  heroId: HeroId;
  heroLevel: number;
  equippedWeaponId: WeaponId;
  weaponRefine: number;
  runCoins: number;
  hpRatio: number;
  upgradeSystem: UpgradeSystem;
  levelUpBanner: ShopLevelUpBanner | null;
}

export interface RerollShopParams {
  heroId: HeroId;
  heroLevel: number;
  equippedWeaponId: WeaponId;
  weaponRefine: number;
  runCoins: number;
  hpRatio: number;
  upgradeSystem: UpgradeSystem;
}

interface CardOfferSpec {
  kind: UltimateCardKind;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  iconPath: string;
  accentHex: string;
  price: number;
  rarity: WeaponRarity;
}

const CARD_OFFERS: readonly CardOfferSpec[] = [
  {
    kind: 'meteor',
    nameZh: '逻辑陨石卡',
    nameEn: 'Logic Meteor Card',
    descZh: '立即存入底栏卡槽：召唤巨型橡果陨石轰击全屏敌人',
    descEn: 'Adds a Logic Meteor card to your hand: massive screen-wide impact',
    iconPath: '/assets/ui/card_meteor.png',
    accentHex: '#FFD166',
    price: 30,
    rarity: 'rare',
  },
  {
    kind: 'storm',
    nameZh: '言灵风暴卡',
    nameEn: 'Word Storm Card',
    descZh: '立即存入底栏卡槽：召唤翠金环绕飓风撕裂近身怪并狂吸金币',
    descEn: 'Adds a Word Storm card: orbiting tornados shred foes & vacuum coins',
    iconPath: '/assets/ui/card_storm.png',
    accentHex: '#86AE4C',
    price: 28,
    rarity: 'rare',
  },
  {
    kind: 'frost',
    nameZh: '霜露冻结卡',
    nameEn: 'Frost Freeze Card',
    descZh: '立即存入底栏卡槽：冻结全场敌人并立即回满灵感时缓槽',
    descEn: 'Adds a Frost Dew card: freezes all enemies and refills Focus gauge',
    iconPath: '/assets/ui/card_frost.png',
    accentHex: '#A9D8EC',
    price: 26,
    rarity: 'rare',
  },
];

export function computeHoneLevelCost(heroLevel: number): number {
  const lv = Math.max(1, Math.floor(heroLevel));
  return 25 + (lv - 1) * 12;
}

export function computeRerollCost(rerollCountThisVisit: number): number {
  return 10 + Math.max(0, Math.floor(rerollCountThisVisit)) * 8;
}

/**
 * Pure TypeScript V1.1 Roguelite Gold Exchange Shop System (§4.2).
 * Fixed 4-slot layout:
 *  - Slot 0: Class Weapon (unowned upgrade or +1 Refine on equipped weapon)
 *  - Slot 1: Combat Buff from UpgradeSystem pool
 *  - Slot 2: Active Ultimate Card OR Forest Nectar (45% HP heal)
 *  - Slot 3: Mystery Special (discounted Buff / Epic-Legendary weapon / Card / Heal)
 * Includes low-coin safeguard (<15 coins -> free gift or <=10g discount on Slot 1/2).
 */
export class ShopSystem {
  private readonly rng: () => number;
  private open = false;
  private visitNumber = 0;
  private rerollCount = 0;
  private honeLevelCost = computeHoneLevelCost(1);
  private levelUpBanner: ShopLevelUpBanner | null = null;
  private slots: ShopSlotSnapshot[] = [];
  private uidSeq = 1;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  reset(): void {
    this.open = false;
    this.visitNumber = 0;
    this.rerollCount = 0;
    this.honeLevelCost = computeHoneLevelCost(1);
    this.levelUpBanner = null;
    this.slots = [];
  }

  isOpen(): boolean {
    return this.open;
  }

  getHoneLevelCost(heroLevel: number): number {
    return computeHoneLevelCost(heroLevel);
  }

  getRerollCost(): number {
    return computeRerollCost(this.rerollCount);
  }

  openShop(params: OpenShopParams): ShopStateSnapshot {
    this.open = true;
    this.visitNumber += 1;
    this.rerollCount = 0;
    this.honeLevelCost = computeHoneLevelCost(params.heroLevel);
    this.levelUpBanner = params.levelUpBanner
      ? { ...params.levelUpBanner }
      : null;

    this.slots = this.generateFourSlots(params, true);
    return this.getSnapshot()!;
  }

  reroll(params: RerollShopParams): {
    ok: boolean;
    cost: number;
    snapshot: ShopStateSnapshot | null;
  } {
    if (!this.open) {
      return { ok: false, cost: 0, snapshot: null };
    }
    const cost = this.getRerollCost();
    if (params.runCoins < cost) {
      return { ok: false, cost, snapshot: this.getSnapshot() };
    }
    this.rerollCount += 1;
    this.honeLevelCost = computeHoneLevelCost(params.heroLevel);
    this.slots = this.generateFourSlots(
      {
        ...params,
        runCoins: params.runCoins - cost,
      },
      false
    );
    return { ok: true, cost, snapshot: this.getSnapshot() };
  }

  buySlot(
    index: number,
    runCoins: number
  ): { ok: boolean; cost: number; slot: ShopSlotSnapshot | null } {
    if (!this.open || index < 0 || index >= this.slots.length) {
      return { ok: false, cost: 0, slot: null };
    }
    const slot = this.slots[index];
    if (!slot || slot.sold) {
      return { ok: false, cost: 0, slot: null };
    }
    if (runCoins < slot.price) {
      return { ok: false, cost: slot.price, slot };
    }
    slot.sold = true;
    return { ok: true, cost: slot.price, slot: { ...slot } };
  }

  onHeroLevelChanged(newHeroLevel: number): void {
    this.honeLevelCost = computeHoneLevelCost(newHeroLevel);
    if (this.levelUpBanner) {
      this.levelUpBanner = {
        ...this.levelUpBanner,
        toLevel: newHeroLevel,
      };
    }
  }

  closeShop(): void {
    this.open = false;
    this.slots = [];
    this.levelUpBanner = null;
  }

  getSnapshot(): ShopStateSnapshot | null {
    if (!this.open) return null;
    return {
      open: this.open,
      visitNumber: this.visitNumber,
      rerollCost: this.getRerollCost(),
      honeLevelCost: this.honeLevelCost,
      levelUpBanner: this.levelUpBanner ? { ...this.levelUpBanner } : null,
      slots: this.slots.map((s) => ({ ...s })),
    };
  }

  private pickRandom<T>(items: readonly T[]): T | null {
    if (items.length === 0) return null;
    const idx = Math.floor(this.rng() * items.length);
    return items[Math.min(items.length - 1, Math.max(0, idx))] ?? null;
  }

  private pickWeightedWeapon(
    candidates: readonly WeaponDef[],
    heroLevel: number
  ): WeaponDef | null {
    if (candidates.length === 0) return null;
    const weights = candidates.map((w) => {
      if (w.rarity === 'rare') return heroLevel >= 5 ? 1.8 : 3.2;
      if (w.rarity === 'epic') return heroLevel >= 3 ? 2.4 : 1.2;
      if (w.rarity === 'legendary') return heroLevel >= 5 ? 1.7 : 0.65;
      return 0.5;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.rng() * total;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  private makeWeaponSlot(
    slotIndex: number,
    weapon: WeaponDef,
    discountFactor = 1
  ): ShopSlotSnapshot {
    const basePrice = Math.max(15, weapon.shopPrice);
    const price = Math.max(10, Math.round(basePrice * discountFactor));
    return {
      slotIndex,
      id: `shop_${this.uidSeq++}_${weapon.id}`,
      kind: 'weapon',
      rarity: weapon.rarity,
      nameZh: weapon.nameZh,
      nameEn: weapon.nameEn,
      descZh: `${weapon.descriptionZh}（基础倍率 ×${weapon.damageMult.toFixed(2)}）`,
      descEn: `${weapon.descriptionEn} (${weapon.damageMult.toFixed(2)}x dmg)`,
      tagZh: `酷炫武器 · ${weapon.vfxTagZh}`,
      tagEn: `WEAPON · ${weapon.vfxTagEn}`,
      iconPath: weapon.iconPath,
      accentHex: weapon.accentHex,
      price,
      originalPrice: basePrice,
      sold: false,
      weaponId: weapon.id,
    };
  }

  private makeRefineSlot(
    slotIndex: number,
    equippedWeaponId: WeaponId,
    weaponRefine: number,
    discountFactor = 1
  ): ShopSlotSnapshot {
    const def = getWeaponDef(equippedWeaponId);
    const basePrice = 30 + Math.max(0, weaponRefine) * 18;
    const price = Math.max(12, Math.round(basePrice * discountFactor));
    const nextRefine = weaponRefine + 1;
    return {
      slotIndex,
      id: `shop_${this.uidSeq++}_refine_${equippedWeaponId}`,
      kind: 'weapon_refine',
      rarity: nextRefine >= 3 ? 'legendary' : 'epic',
      nameZh: `${def.nameZh} +${nextRefine}`,
      nameEn: `${def.nameEn} +${nextRefine}`,
      descZh: `精炼当前武器至 +${nextRefine}：武器伤害额外 +18%，特效规模升级`,
      descEn: `Refine equipped weapon to +${nextRefine}: +18% weapon damage & bigger FX`,
      tagZh: '星级精炼 +1',
      tagEn: 'REFINE +1',
      iconPath: def.iconPath,
      accentHex: '#FFD166',
      price,
      originalPrice: basePrice,
      sold: false,
      weaponId: equippedWeaponId,
    };
  }

  private makeUpgradeSlot(
    slotIndex: number,
    def: UpgradeDef,
    currentStacks: number,
    discountFactor = 1
  ): ShopSlotSnapshot {
    const basePrice = 20 + currentStacks * 12;
    const price = Math.max(8, Math.round(basePrice * discountFactor));
    return {
      slotIndex,
      id: `shop_${this.uidSeq++}_upg_${def.id}`,
      kind: 'upgrade',
      rarity: currentStacks >= 2 ? 'epic' : 'rare',
      nameZh: def.nameZh,
      nameEn: def.nameEn,
      descZh: def.descZh,
      descEn: def.descEn,
      tagZh: `战斗词条 Lv.${currentStacks}→${Math.min(def.maxStacks, currentStacks + 1)}`,
      tagEn: `BUFF Lv.${currentStacks}->${Math.min(def.maxStacks, currentStacks + 1)}`,
      iconPath: def.iconPath,
      accentHex: def.accentHex,
      price,
      originalPrice: basePrice,
      sold: false,
      upgradeId: def.id,
      currentStacks,
      maxStacks: def.maxStacks,
    };
  }

  private makeCardSlot(
    slotIndex: number,
    spec: CardOfferSpec,
    discountFactor = 1
  ): ShopSlotSnapshot {
    const price = Math.max(10, Math.round(spec.price * discountFactor));
    return {
      slotIndex,
      id: `shop_${this.uidSeq++}_card_${spec.kind}`,
      kind: 'card',
      rarity: spec.rarity,
      nameZh: spec.nameZh,
      nameEn: spec.nameEn,
      descZh: spec.descZh,
      descEn: spec.descEn,
      tagZh: '主动大招卡',
      tagEn: 'ULTIMATE CARD',
      iconPath: spec.iconPath,
      accentHex: spec.accentHex,
      price,
      originalPrice: spec.price,
      sold: false,
      cardKind: spec.kind,
    };
  }

  private makeHealSlot(
    slotIndex: number,
    discountFactor = 1
  ): ShopSlotSnapshot {
    const basePrice = 18;
    const price = Math.max(6, Math.round(basePrice * discountFactor));
    return {
      slotIndex,
      id: `shop_${this.uidSeq++}_heal`,
      kind: 'heal',
      rarity: 'common',
      nameZh: '森林蜜露',
      nameEn: 'Forest Nectar',
      descZh: '甘甜的世界树蜜露，立即回复 45% 最大生命值',
      descEn: 'Sweet World Tree nectar restoring 45% Max HP immediately',
      tagZh: '生命急救 +45%',
      tagEn: 'HEAL +45% HP',
      iconPath: '/assets/ui/icon_heart.png',
      accentHex: '#B5CF6A',
      price,
      originalPrice: basePrice,
      sold: false,
      healRatio: 0.45,
    };
  }

  private generateFourSlots(
    params: {
      heroId: HeroId;
      heroLevel: number;
      equippedWeaponId: WeaponId;
      weaponRefine: number;
      runCoins: number;
      hpRatio: number;
      upgradeSystem: UpgradeSystem;
    },
    allowLowCoinSafeguard: boolean
  ): ShopSlotSnapshot[] {
    const heroWeapons = getWeaponsForHero(params.heroId).filter(
      (w) => w.shopPrice > 0
    );
    const otherWeapons = heroWeapons.filter(
      (w) => w.id !== params.equippedWeaponId
    );
    const equippedDef = getWeaponDef(params.equippedWeaponId);

    // Slot 0: Class Weapon (or +1 Refine if already wielding non-starter & roll hits refine)
    let slot0: ShopSlotSnapshot;
    const offerRefine =
      otherWeapons.length === 0 ||
      (equippedDef.shopPrice > 0 && this.rng() < 0.28);
    if (offerRefine) {
      slot0 = this.makeRefineSlot(0, params.equippedWeaponId, params.weaponRefine);
    } else {
      const pickedWeapon = this.pickWeightedWeapon(
        otherWeapons,
        params.heroLevel
      );
      slot0 = pickedWeapon
        ? this.makeWeaponSlot(0, pickedWeapon)
        : this.makeRefineSlot(0, params.equippedWeaponId, params.weaponRefine);
    }

    // Slot 1: Combat Buff from UpgradeSystem eligible pool
    const eligibleUpgrades = params.upgradeSystem.getEligibleUpgrades();
    const pickedBuff = this.pickRandom(eligibleUpgrades);
    const slot1: ShopSlotSnapshot = pickedBuff
      ? this.makeUpgradeSlot(
          1,
          pickedBuff,
          params.upgradeSystem.getStacks(pickedBuff.id)
        )
      : this.makeHealSlot(1);

    // Slot 2: Active Ultimate Card or Forest Nectar (higher heal odds if wounded)
    const wantHeal =
      params.hpRatio < 0.65 ? this.rng() < 0.65 : this.rng() < 0.32;
    const pickedCard = this.pickRandom(CARD_OFFERS) ?? CARD_OFFERS[0];
    const slot2: ShopSlotSnapshot = wantHeal
      ? this.makeHealSlot(2)
      : this.makeCardSlot(2, pickedCard);

    // Slot 3: Mystery Special (discounted 25%-35% off!)
    const discount = 0.7;
    const rollSpecial = this.rng();
    let slot3: ShopSlotSnapshot;
    const epicOrLegend = otherWeapons.filter(
      (w) =>
        (w.rarity === 'epic' || w.rarity === 'legendary') &&
        w.id !== slot0.weaponId
    );
    const secondBuffPool = eligibleUpgrades.filter(
      (u) => u.id !== pickedBuff?.id
    );

    if (rollSpecial < 0.36 && epicOrLegend.length > 0) {
      const specialWeapon = this.pickWeightedWeapon(
        epicOrLegend,
        params.heroLevel + 2
      );
      slot3 = specialWeapon
        ? this.makeWeaponSlot(3, specialWeapon, discount)
        : this.makeRefineSlot(3, params.equippedWeaponId, params.weaponRefine, discount);
    } else if (rollSpecial < 0.78 && secondBuffPool.length > 0) {
      const specialBuff = this.pickRandom(secondBuffPool)!;
      slot3 = this.makeUpgradeSlot(
        3,
        specialBuff,
        params.upgradeSystem.getStacks(specialBuff.id),
        discount
      );
    } else {
      const altCards = CARD_OFFERS.filter((c) => c.kind !== slot2.cardKind);
      const specialCard = this.pickRandom(altCards) ?? CARD_OFFERS[0];
      slot3 = this.makeCardSlot(3, specialCard, discount);
    }
    slot3.tagZh = `神秘特惠 · ${slot3.tagZh}`;
    slot3.tagEn = `SPECIAL · ${slot3.tagEn}`;

    const slots = [slot0, slot1, slot2, slot3];

    // V1.1 §4.2 Economic Safeguard: if player enters with < 15 coins, guarantee at least 1 gift/cheap item in Slot 1/2!
    if (allowLowCoinSafeguard && params.runCoins < 15) {
      const targetIdx = params.hpRatio < 0.55 ? 2 : 1;
      const target = slots[targetIdx];
      if (target) {
        if (params.runCoins < 10) {
          target.price = 0;
          target.tagZh = '树灵赠礼 · 免费';
          target.tagEn = 'FOREST GIFT · FREE';
        } else {
          target.price = Math.min(target.price, 10);
          target.tagZh = '树灵特惠 · 10金';
          target.tagEn = 'DISCOUNT · 10G';
        }
      }
    }

    return slots;
  }

  /**
   * Matches voice commands during SHOP_OPEN (CN & EN):
   * - "继续" / "离开" / "开打" / "continue" / "done" -> close
   * - "刷新" / "换一批" / "reroll" / "refresh" -> reroll
   * - "升级" / "磨砺" / "level up" / "upgrade" -> hone_level
   * - "买一/二/三/四" / "第一/二/三/四" / slot item name -> buy_slot(0..3)
   */
  matchVoiceAction(
    utteranceText: string,
    locale: LocaleCode
  ): ShopVoiceAction | null {
    if (!this.open) return null;
    const raw = utteranceText.trim().toLowerCase();
    if (!raw) return null;

    // 1. Continue / close shop
    if (
      /(继续|开始战斗|开打|离开|关闭|退出|出发|好了|跳过)/.test(raw) ||
      /\b(continue|resume|fight|leave|close|exit|done|skip|go)\b/i.test(raw)
    ) {
      return { type: 'close' };
    }

    // 2. Reroll shelf
    if (
      /(刷新|换一批|重刷|再抽|换货)/.test(raw) ||
      /\b(reroll|re-roll|refresh|shuffle)\b/i.test(raw)
    ) {
      return { type: 'reroll' };
    }

    // 3. Hone level up (only if not explicitly asking to buy a numbered slot)
    if (
      /(磨砺|升一级|加一级|直接升级|花钱升级)/.test(raw) ||
      ((raw === '升级' || raw === 'level up') && !/[一二三四1234]/.test(raw)) ||
      /\b(level\s*up|hone|train)\b/i.test(raw)
    ) {
      return { type: 'hone_level' };
    }

    // 4. Match exact item name or upgrade aliases on unsold slots
    let bestSlot: number | null = null;
    let bestLen = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (slot.sold) continue;
      const names: string[] = [slot.nameZh, slot.nameEn];
      if (slot.upgradeId) {
        const uDef = UPGRADE_DEFS.find((u) => u.id === slot.upgradeId);
        if (uDef) {
          names.push(...uDef.voiceAliasesZh, ...uDef.voiceAliasesEn);
        }
      }
      for (const alias of names) {
        const lower = alias.trim().toLowerCase();
        if (lower.length >= 2 && raw.includes(lower) && lower.length > bestLen) {
          bestLen = lower.length;
          bestSlot = i;
        }
      }
    }
    if (bestSlot !== null) {
      return { type: 'buy_slot', index: bestSlot };
    }

    // 5. Match ordinal / number slot selection (1..4)
    const matchZh = (): number | null => {
      if (/(买一|第一|选一|一号|第1|选1|买1)/.test(raw)) return 0;
      if (/(买二|第二|选二|二号|第2|选2|买2|第二个)/.test(raw)) return 1;
      if (/(买三|第三|选三|三号|第3|选3|买3|第三个)/.test(raw)) return 2;
      if (/(买四|第四|选四|四号|第4|选4|买4|第四个)/.test(raw)) return 3;
      const compact = raw.replace(/[\s,.;:!?，。！？、~～"'“”‘’()（）]/g, '');
      const has1 = compact === '一' || compact === '1';
      const has2 = compact === '二' || compact === '两' || compact === '2';
      const has3 = compact === '三' || compact === '3';
      const has4 = compact === '四' || compact === '4';
      if (has1) return 0;
      if (has2) return 1;
      if (has3) return 2;
      if (has4) return 3;
      return null;
    };
    const matchEn = (): number | null => {
      if (/\b(first|one|1st|buy\s*1|slot\s*1|1)\b/i.test(raw)) return 0;
      if (/\b(second|two|2nd|buy\s*2|slot\s*2|2)\b/i.test(raw)) return 1;
      if (/\b(third|three|3rd|buy\s*3|slot\s*3|3)\b/i.test(raw)) return 2;
      if (/\b(fourth|four|4th|buy\s*4|slot\s*4|4)\b/i.test(raw)) return 3;
      return null;
    };

    const idx =
      locale === 'en-US' ? matchEn() ?? matchZh() : matchZh() ?? matchEn();
    if (idx !== null && idx >= 0 && idx < this.slots.length) {
      return { type: 'buy_slot', index: idx };
    }

    return null;
  }
}
