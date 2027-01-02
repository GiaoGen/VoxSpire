import {
  computeGearItemLevel,
  GEAR_SLOT_LIST,
  generateGearItem,
  getGearAffixLabel,
  getGuaranteedShopRarity,
  getNextRarity,
  getRarityRank,
  maxRarity,
} from '@/config/equipment';
import type {
  BiomeId,
  BlacksmithOffer,
  BlacksmithShopSnapshot,
  DifficultyId,
  EquipmentBonuses,
  GearItem,
  GearRarity,
  GearSlot,
  GearStats,
} from '@/game/core/types';
import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';

export const BLACKSMITH_DURATION_SEC = 10.0;
export const TRADE_IN_REFUND_RATIO = 0.3;
export const ARMOR_DR_CAP = 0.55;
export const ARMOR_DR_CONSTANT = 40;

export type BlacksmithVoiceAction =
  | { type: 'buy'; slotIndex: number }
  | { type: 'reroll' }
  | { type: 'skip' };

export interface OpenBlacksmithOptions {
  completedWave: number;
  difficulty: DifficultyId;
  biomeId?: BiomeId;
  runCoins: number;
  locale?: LocaleCode;
}

export interface RerollBlacksmithOptions {
  completedWave?: number;
  difficulty?: DifficultyId;
  biomeId?: BiomeId;
  runCoins: number;
  locale?: LocaleCode;
}

export interface BuyOfferResult {
  ok: boolean;
  netCost: number;
  item: GearItem | null;
  replacedItem: GearItem | null;
  maxHpDelta: number;
}

export interface AutoBuyOfferResult extends BuyOfferResult {
  slotIndex: number;
}

export function computeBlacksmithRerollCost(completedWave: number): number {
  return 20 + Math.max(0, Math.floor(completedWave)) * 4;
}

export function computeArmorDamageReduction(armor: number): number {
  if (armor <= 0) return 0;
  return Math.min(ARMOR_DR_CAP, armor / (armor + ARMOR_DR_CONSTANT));
}

interface StatDiffSpec {
  readonly key: keyof GearStats;
  readonly labelEn: string;
  readonly labelZh: string;
  readonly isPct: boolean;
  readonly prefixPlus: boolean;
}

const STAT_DIFF_SPECS: readonly StatDiffSpec[] = [
  { key: 'armor', labelEn: 'Armor', labelZh: '护甲', isPct: false, prefixPlus: true },
  { key: 'maxHpBonus', labelEn: 'Max HP', labelZh: '生命', isPct: false, prefixPlus: true },
  { key: 'moveSpeedPct', labelEn: 'Move Spd', labelZh: '移速', isPct: true, prefixPlus: true },
  { key: 'dodgeAgilityPct', labelEn: 'Agility', labelZh: '闪避灵巧', isPct: true, prefixPlus: true },
  { key: 'atkPct', labelEn: 'ATK', labelZh: '攻击', isPct: true, prefixPlus: true },
  { key: 'fireRatePct', labelEn: 'Fire Rate', labelZh: '攻速', isPct: true, prefixPlus: true },
  { key: 'critChance', labelEn: 'Crit Rate', labelZh: '暴击率', isPct: true, prefixPlus: true },
  { key: 'critDmg', labelEn: 'Crit DMG', labelZh: '暴击伤害', isPct: true, prefixPlus: true },
  { key: 'killHealAmount', labelEn: 'Kill Heal', labelZh: '击杀回血', isPct: false, prefixPlus: true },
  { key: 'coinBonusPct', labelEn: 'Gold Bonus', labelZh: '金币加成', isPct: true, prefixPlus: true },
];

function formatStatVal(val: number, spec: StatDiffSpec): string {
  const numStr = spec.isPct
    ? `${Math.round(val * 100)}%`
    : `${Math.round(val)}`;
  return spec.prefixPlus && val > 0 ? `+${numStr}` : numStr;
}

function buildStatDiffs(
  equipped: GearItem | undefined,
  candidate: GearItem,
  locale: LocaleCode
): Array<{ label: string; deltaText: string; positive: boolean }> {
  const diffs: Array<{ label: string; deltaText: string; positive: boolean }> =
    [];

  for (const spec of STAT_DIFF_SPECS) {
    const oldVal = equipped?.stats[spec.key] ?? 0;
    const newVal = candidate.stats[spec.key] ?? 0;
    if (oldVal === 0 && newVal === 0) continue;

    const label = pickL(locale, spec.labelEn, spec.labelZh);
    if (oldVal === 0) {
      diffs.push({
        label,
        deltaText: formatStatVal(newVal, spec),
        positive: newVal > 0,
      });
    } else if (Math.abs(newVal - oldVal) > 1e-6) {
      diffs.push({
        label,
        deltaText: `${formatStatVal(oldVal, spec)} → ${formatStatVal(newVal, spec)}`,
        positive: newVal > oldVal,
      });
    } else {
      diffs.push({
        label,
        deltaText: pickL(
          locale,
          `${formatStatVal(newVal, spec)} (Even)`,
          `${formatStatVal(newVal, spec)} (持平)`
        ),
        positive: true,
      });
    }
  }

  const affixHeading = pickL(locale, 'Affix', '词条');
  if (candidate.affix) {
    const sameAffix = equipped?.affix?.id === candidate.affix.id;
    const affixImproved =
      !sameAffix ||
      candidate.affix.value >= (equipped?.affix?.value ?? 0);
    diffs.push({
      label: affixHeading,
      deltaText: getGearAffixLabel(candidate.affix, locale),
      positive: affixImproved,
    });
  } else if (equipped?.affix) {
    const lostLabel = getGearAffixLabel(equipped.affix, locale);
    diffs.push({
      label: affixHeading,
      deltaText: pickL(locale, `Lost: ${lostLabel}`, `失去：${lostLabel}`),
      positive: false,
    });
  }

  return diffs;
}

/**
 * Pure TypeScript V1.3 Equipment & Wave-Rest Blacksmith System.
 * Zero React/Zustand dependencies.
 */
export class EquipmentSystem {
  private readonly rng: () => number;
  private locale: LocaleCode = 'en-US';
  private equipped: Partial<Record<GearSlot, GearItem>> = {};
  private shopOpen = false;
  private offers: BlacksmithOffer[] = [];
  private remainingSec = BLACKSMITH_DURATION_SEC;
  private readonly totalSec = BLACKSMITH_DURATION_SEC;
  private rerollCost = computeBlacksmithRerollCost(3);
  private rerollUsed = false;
  private autoBuyEnabled = true;
  private lastAutoBoughtName: string | null = null;
  private playerActedThisVisit = false;
  private boughtAnyThisVisit = false;
  private lastVisitContext: {
    completedWave: number;
    difficulty: DifficultyId;
    biomeId?: BiomeId;
  } | null = null;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  reset(): void {
    this.equipped = {};
    this.shopOpen = false;
    this.offers = [];
    this.remainingSec = this.totalSec;
    this.rerollCost = computeBlacksmithRerollCost(3);
    this.rerollUsed = false;
    this.autoBuyEnabled = true;
    this.lastAutoBoughtName = null;
    this.playerActedThisVisit = false;
    this.boughtAnyThisVisit = false;
    this.lastVisitContext = null;
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
    if (this.shopOpen && this.offers.length > 0) {
      this.offers = this.offers.map((offer) => ({
        ...offer,
        statDiffs: buildStatDiffs(
          this.equipped[offer.item.slot],
          offer.item,
          this.locale
        ),
      }));
    }
  }

  getLocale(): LocaleCode {
    return this.locale;
  }

  isShopOpen(): boolean {
    return this.shopOpen;
  }

  isAutoBuyEnabled(): boolean {
    return this.autoBuyEnabled;
  }

  setAutoBuyEnabled(enabled: boolean): void {
    this.autoBuyEnabled = enabled;
  }

  hasPlayerActedThisVisit(): boolean {
    return this.playerActedThisVisit;
  }

  getEquipped(): Partial<Record<GearSlot, GearItem>> {
    return { ...this.equipped };
  }

  getEquippedInSlot(slot: GearSlot): GearItem | undefined {
    return this.equipped[slot];
  }

  equipItem(item: GearItem): { replaced: GearItem | null; maxHpDelta: number } {
    const prev = this.equipped[item.slot] ?? null;
    const prevHp = prev?.stats.maxHpBonus ?? 0;
    const nextHp = item.stats.maxHpBonus ?? 0;
    this.equipped[item.slot] = item;
    return {
      replaced: prev,
      maxHpDelta: nextHp - prevHp,
    };
  }

  openBlacksmith(opts: OpenBlacksmithOptions): BlacksmithShopSnapshot {
    if (opts.locale) {
      this.locale = opts.locale;
    }
    this.shopOpen = true;
    this.remainingSec = this.totalSec;
    this.rerollCost = computeBlacksmithRerollCost(opts.completedWave);
    this.rerollUsed = false;
    this.lastAutoBoughtName = null;
    this.playerActedThisVisit = false;
    this.boughtAnyThisVisit = false;
    this.lastVisitContext = {
      completedWave: opts.completedWave,
      difficulty: opts.difficulty,
      biomeId: opts.biomeId,
    };

    this.offers = this.generateThreeOffers(opts);
    return this.getSnapshot()!;
  }

  tickBlacksmith(dt: number): { expired: boolean; remainingSec: number } {
    if (!this.shopOpen) {
      return { expired: false, remainingSec: 0 };
    }
    const safeDt = Math.max(0, dt);
    this.remainingSec = Math.max(0, this.remainingSec - safeDt);
    return {
      expired: this.remainingSec <= 0,
      remainingSec: this.remainingSec,
    };
  }

  closeBlacksmith(): void {
    this.shopOpen = false;
    this.offers = [];
  }

  rerollOffers(opts: RerollBlacksmithOptions): {
    ok: boolean;
    cost: number;
    snapshot: BlacksmithShopSnapshot | null;
  } {
    if (!this.shopOpen) {
      return { ok: false, cost: 0, snapshot: null };
    }
    if (this.rerollUsed) {
      return { ok: false, cost: this.rerollCost, snapshot: this.getSnapshot() };
    }
    const cost = this.rerollCost;
    if (opts.runCoins < cost) {
      return { ok: false, cost, snapshot: this.getSnapshot() };
    }

    const completedWave =
      opts.completedWave ?? this.lastVisitContext?.completedWave ?? 3;
    const difficulty =
      opts.difficulty ?? this.lastVisitContext?.difficulty ?? 'standard';
    const biomeId = opts.biomeId ?? this.lastVisitContext?.biomeId;
    if (opts.locale) {
      this.locale = opts.locale;
    }

    this.rerollUsed = true;
    this.playerActedThisVisit = true;
    this.lastVisitContext = { completedWave, difficulty, biomeId };
    this.offers = this.generateThreeOffers({
      completedWave,
      difficulty,
      biomeId,
      runCoins: Math.max(0, opts.runCoins - cost),
    });

    return {
      ok: true,
      cost,
      snapshot: this.getSnapshot(),
    };
  }

  buyOffer(slotIndex: number, runCoins: number): BuyOfferResult {
    if (!this.shopOpen || slotIndex < 0 || slotIndex >= this.offers.length) {
      return {
        ok: false,
        netCost: 0,
        item: null,
        replacedItem: null,
        maxHpDelta: 0,
      };
    }
    const offer = this.offers[slotIndex];
    if (!offer || offer.sold) {
      return {
        ok: false,
        netCost: offer ? offer.netPrice : 0,
        item: null,
        replacedItem: null,
        maxHpDelta: 0,
      };
    }
    if (runCoins < offer.netPrice) {
      return {
        ok: false,
        netCost: offer.netPrice,
        item: null,
        replacedItem: null,
        maxHpDelta: 0,
      };
    }

    const { replaced, maxHpDelta } = this.equipItem(offer.item);
    offer.sold = true;
    this.playerActedThisVisit = true;
    this.boughtAnyThisVisit = true;

    return {
      ok: true,
      netCost: offer.netPrice,
      item: offer.item,
      replacedItem: replaced,
      maxHpDelta,
    };
  }

  /**
   * Called when the 10s blacksmith timer expires and the player hasn't manually acted.
   * Buys the single affordable unsold offer with the highest strictly positive powerDelta.
   * NEVER buys a downgrade (powerDelta <= 0).
   */
  autoBuyBestOffer(runCoins: number): AutoBuyOfferResult {
    if (!this.shopOpen || !this.autoBuyEnabled || this.boughtAnyThisVisit) {
      return {
        ok: false,
        slotIndex: -1,
        netCost: 0,
        item: null,
        replacedItem: null,
        maxHpDelta: 0,
      };
    }

    let best: BlacksmithOffer | null = null;
    for (const offer of this.offers) {
      if (offer.sold) continue;
      if (offer.powerDelta <= 0) continue;
      if (offer.netPrice > runCoins) continue;

      if (
        !best ||
        offer.powerDelta > best.powerDelta ||
        (offer.powerDelta === best.powerDelta &&
          offer.item.gearPower > best.item.gearPower) ||
        (offer.powerDelta === best.powerDelta &&
          offer.item.gearPower === best.item.gearPower &&
          offer.netPrice < best.netPrice)
      ) {
        best = offer;
      }
    }

    if (!best) {
      return {
        ok: false,
        slotIndex: -1,
        netCost: 0,
        item: null,
        replacedItem: null,
        maxHpDelta: 0,
      };
    }

    const bought = this.buyOffer(best.slotIndex, runCoins);
    if (bought.ok && bought.item) {
      this.lastAutoBoughtName = pickL(
        this.locale,
        bought.item.nameEn,
        bought.item.nameZh
      );
    }
    return {
      ...bought,
      slotIndex: best.slotIndex,
    };
  }

  getBonuses(): EquipmentBonuses {
    let armor = 0;
    let maxHpBonus = 0;
    let moveSpeedPct = 0;
    let dodgeAgilityPct = 0;
    let atkPct = 0;
    let fireRatePct = 0;
    let critChance = 0;
    let critDmg = 0;
    let killHealAmount = 0;
    let coinBonusPct = 0;

    let grazeCounterDamage = 0;
    let grazeHealAmount = 0;
    let critChainChance = 0;
    let thornsWaveDamage = 0;
    let speechShieldBonus = 0;
    let feverExtendSec = 0;
    let waveStartShield = 0;
    let magnetRadiusPct = 0;
    let breakDmgBonus = 0;
    let invulnBonusSec = 0;

    for (const slot of GEAR_SLOT_LIST) {
      const item = this.equipped[slot];
      if (!item) continue;
      const s = item.stats;
      armor += s.armor ?? 0;
      maxHpBonus += s.maxHpBonus ?? 0;
      moveSpeedPct += s.moveSpeedPct ?? 0;
      dodgeAgilityPct += s.dodgeAgilityPct ?? 0;
      atkPct += s.atkPct ?? 0;
      fireRatePct += s.fireRatePct ?? 0;
      critChance += s.critChance ?? 0;
      critDmg += s.critDmg ?? 0;
      killHealAmount += s.killHealAmount ?? 0;
      coinBonusPct += s.coinBonusPct ?? 0;

      if (item.affix) {
        switch (item.affix.id) {
          case 'graze_counter':
            grazeCounterDamage += item.affix.value;
            break;
          case 'graze_heal':
            grazeHealAmount += item.affix.value;
            break;
          case 'crit_chain':
            critChainChance += item.affix.value;
            break;
          case 'thorns_wave':
            thornsWaveDamage += item.affix.value;
            break;
          case 'speech_shield_bonus':
            speechShieldBonus += item.affix.value;
            break;
          case 'fever_extend':
            feverExtendSec += item.affix.value;
            break;
          case 'wave_shield':
            waveStartShield += item.affix.value;
            break;
          case 'magnet_boost':
            magnetRadiusPct += item.affix.value;
            break;
          case 'break_dmg_bonus':
            breakDmgBonus += item.affix.value;
            break;
          case 'invuln_extend':
            invulnBonusSec += item.affix.value;
            break;
        }
      }
    }

    return {
      armor,
      damageReduction: computeArmorDamageReduction(armor),
      maxHpBonus,
      moveSpeedPct,
      dodgeAgilityPct,
      atkPct,
      fireRatePct,
      critChance,
      critDmg,
      killHealAmount,
      coinBonusPct,
      grazeCounterDamage,
      grazeHealAmount,
      critChainChance,
      thornsWaveDamage,
      speechShieldBonus,
      feverExtendSec,
      waveStartShield,
      magnetRadiusPct,
      breakDmgBonus,
      invulnBonusSec,
    };
  }

  getSnapshot(): BlacksmithShopSnapshot | null {
    if (!this.shopOpen) return null;
    return {
      offers: this.offers.map((o) => ({
        ...o,
        item: {
          ...o.item,
          stats: { ...o.item.stats },
          affix: o.item.affix ? { ...o.item.affix } : undefined,
        },
        statDiffs: o.statDiffs.map((d) => ({ ...d })),
      })),
      remainingSec: Number(this.remainingSec.toFixed(2)),
      totalSec: this.totalSec,
      rerollCost: this.rerollCost,
      rerollUsed: this.rerollUsed,
      autoBuyEnabled: this.autoBuyEnabled,
      lastAutoBoughtName: this.lastAutoBoughtName,
    };
  }

  /**
   * Matches voice commands while blacksmith shop is open (CN & EN):
   * - 买一/二/三 / 第1/2/3 / buy 1/2/3 -> { type: 'buy', slotIndex }
   * - 护甲/靴子/戒指/护符 / armor/boots/ring/amulet -> { type: 'buy', slotIndex }
   * - 刷新 / reroll -> { type: 'reroll' }
   * - 跳过 / skip / continue -> { type: 'skip' }
   */
  matchVoiceCommand(
    text: string,
    locale: LocaleCode = this.locale
  ): BlacksmithVoiceAction | null {
    if (!this.shopOpen) return null;
    const raw = text.trim().toLowerCase();
    if (!raw) return null;

    // 1. Skip / close
    if (
      /(跳过|不买|继续|离开|出发|关闭|取消|开打|好了|不用了)/.test(raw) ||
      /\b(skip|pass|continue|leave|close|exit|done|go|fight|next)\b/i.test(raw)
    ) {
      return { type: 'skip' };
    }

    // 2. Reroll
    if (
      /(刷新|换一批|重刷|再抽|换货|重随)/.test(raw) ||
      /\b(reroll|re-roll|refresh|shuffle)\b/i.test(raw)
    ) {
      return { type: 'reroll' };
    }

    // 3. Exact or substring item name match on unsold offers
    let bestNameIdx: number | null = null;
    let bestNameLen = 0;
    for (const offer of this.offers) {
      if (offer.sold) continue;
      for (const candidateName of [offer.item.nameZh, offer.item.nameEn]) {
        const lower = candidateName.trim().toLowerCase();
        if (lower.length >= 2 && raw.includes(lower) && lower.length > bestNameLen) {
          bestNameLen = lower.length;
          bestNameIdx = offer.slotIndex;
        }
      }
    }
    if (bestNameIdx !== null) {
      return { type: 'buy', slotIndex: bestNameIdx };
    }

    // 4. Match by gear slot name (护甲 / 靴子 / 戒指 / 护符)
    const slotKeywordMatchers: Array<{ slot: GearSlot; re: RegExp }> = [
      {
        slot: 'armor',
        re: /(护甲|盔甲|铠甲|战甲|胸甲|甲壳|\barmor\b|\bplate\b|\bmail\b)/i,
      },
      {
        slot: 'boots',
        re: /(靴子|战靴|鞋子|鞋|跑鞋|\bboots?\b|\bgreaves\b|\bshoes?\b)/i,
      },
      {
        slot: 'ring',
        re: /(戒指|徽戒|指环|戒子|\bring\b|\bsignet\b|\bband\b)/i,
      },
      {
        slot: 'amulet',
        re: /(护符|符咒|项链|吊坠|挂坠|\bamulet\b|\btalisman\b|\bcharm\b|\bpendant\b)/i,
      },
    ];
    for (const matcher of slotKeywordMatchers) {
      if (matcher.re.test(raw)) {
        const target = this.offers.find(
          (o) => !o.sold && o.item.slot === matcher.slot
        );
        if (target) {
          return { type: 'buy', slotIndex: target.slotIndex };
        }
      }
    }

    // 5. Match by ordinal index (1..3)
    const matchZh = (): number | null => {
      if (/(买一|买1|第一|第1|选一|选1|一号|1号|左边)/.test(raw)) return 0;
      if (/(买二|买2|买两|第二|第2|选二|选2|二号|2号|中间)/.test(raw))
        return 1;
      if (/(买三|买3|第三|第3|选三|选3|三号|3号|右边)/.test(raw)) return 2;
      const compact = raw.replace(/[\s,.;:!?，。！？、~～"'“”‘’()（）]/g, '');
      if (/^(?:一|1)$/.test(compact)) return 0;
      if (/^(?:二|两|2)$/.test(compact)) return 1;
      if (/^(?:三|3)$/.test(compact)) return 2;
      return null;
    };

    const matchEn = (): number | null => {
      if (/\b(buy\s*1|first|1st|one|slot\s*1|left|1)\b/i.test(raw)) return 0;
      if (/\b(buy\s*2|second|2nd|two|slot\s*2|middle|2)\b/i.test(raw)) return 1;
      if (/\b(buy\s*3|third|3rd|three|slot\s*3|right|3)\b/i.test(raw)) return 2;
      return null;
    };

    const idx =
      locale === 'en-US' ? (matchEn() ?? matchZh()) : (matchZh() ?? matchEn());
    if (idx !== null && idx >= 0 && idx < this.offers.length) {
      return { type: 'buy', slotIndex: idx };
    }

    return null;
  }

  private pickThreeDistinctSlots(): [GearSlot, GearSlot, GearSlot] {
    const pool: GearSlot[] = [...GEAR_SLOT_LIST];
    // Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return [pool[0], pool[1], pool[2]];
  }

  private buildOffer(slotIndex: number, item: GearItem): BlacksmithOffer {
    const current = this.equipped[item.slot];
    const tradeInRefund = current
      ? Math.round(current.price * TRADE_IN_REFUND_RATIO)
      : 0;
    const netPrice = Math.max(0, item.price - tradeInRefund);
    const powerDelta = item.gearPower - (current?.gearPower ?? 0);
    const statDiffs = buildStatDiffs(current, item, this.locale);

    return {
      slotIndex,
      item,
      sold: false,
      tradeInRefund,
      netPrice,
      powerDelta,
      statDiffs,
    };
  }

  private forgeUpgradeAttempt(
    slot: GearSlot,
    current: GearItem,
    previousCandidate: GearItem,
    opts: OpenBlacksmithOptions,
    minFloorRarity: GearRarity,
    extraBonus: number
  ): GearItem {
    const baseILv = computeGearItemLevel(opts.completedWave, opts.difficulty, 0);
    const levelGap = Math.max(0, current.itemLevel - baseILv);
    const upgradedMinRarity = maxRarity(
      minFloorRarity,
      getNextRarity(maxRarity(previousCandidate.rarity, current.rarity))
    );
    const forceBonusLevel = Math.max(1, levelGap + 1 + extraBonus);

    return generateGearItem({
      slot,
      completedWave: opts.completedWave,
      difficulty: opts.difficulty,
      biomeId: opts.biomeId,
      minRarity: upgradedMinRarity,
      forceBonusLevel,
      rng: this.rng,
    });
  }

  private generateThreeOffers(opts: OpenBlacksmithOptions): BlacksmithOffer[] {
    const slots = this.pickThreeDistinctSlots();
    const guaranteedRarity = getGuaranteedShopRarity(opts.completedWave);
    const guaranteedIdx = Math.min(2, Math.floor(this.rng() * 3));

    const items: GearItem[] = slots.map((slot, idx) => {
      const minRarity = idx === guaranteedIdx ? guaranteedRarity : undefined;
      let item = generateGearItem({
        slot,
        completedWave: opts.completedWave,
        difficulty: opts.difficulty,
        biomeId: opts.biomeId,
        minRarity,
        rng: this.rng,
      });

      // Anti-downgrade Step 1: if <= currently equipped in same slot, auto-reroll once with upgraded rarity / forge bonus
      const equipped = this.equipped[slot];
      if (equipped && item.gearPower <= equipped.gearPower) {
        item = this.forgeUpgradeAttempt(
          slot,
          equipped,
          item,
          opts,
          minRarity ?? 'common',
          0
        );
      }

      return item;
    });

    // Guarantee at least 1 item meets the wave's guaranteed rarity floor
    const hasGuaranteed = items.some(
      (it) => getRarityRank(it.rarity) >= getRarityRank(guaranteedRarity)
    );
    if (!hasGuaranteed) {
      items[guaranteedIdx] = generateGearItem({
        slot: slots[guaranteedIdx],
        completedWave: opts.completedWave,
        difficulty: opts.difficulty,
        biomeId: opts.biomeId,
        minRarity: guaranteedRarity,
        rng: this.rng,
      });
    }

    // Anti-downgrade Step 2: ensure at least 2 of the 3 offers are strictly positive upgrades (powerDelta > 0)
    const countPositive = (): number =>
      items.filter((it) => {
        const eq = this.equipped[it.slot];
        return !eq || it.gearPower > eq.gearPower;
      }).length;

    if (countPositive() < 2) {
      for (let i = 0; i < items.length && countPositive() < 2; i++) {
        const eq = this.equipped[items[i].slot];
        if (!eq || items[i].gearPower > eq.gearPower) continue;
        const floorRarity = i === guaranteedIdx ? guaranteedRarity : 'common';
        for (let attempt = 1; attempt <= 6; attempt++) {
          const boosted = this.forgeUpgradeAttempt(
            items[i].slot,
            eq,
            items[i],
            opts,
            floorRarity,
            attempt
          );
          items[i] = boosted;
          if (boosted.gearPower > eq.gearPower) break;
        }
      }
    }

    const offers = items.map((item, idx) => this.buildOffer(idx, item));

    // Low-coin safeguard ("Apprentice Discount"):
    // If runCoins < cheapest netPrice, discount the cheapest offer to floor(runCoins * 0.85),
    // or FREE (0g) if W3 (<=3) and runCoins < 25.
    let cheapestIdx = 0;
    for (let i = 1; i < offers.length; i++) {
      if (
        offers[i].netPrice < offers[cheapestIdx].netPrice ||
        (offers[i].netPrice === offers[cheapestIdx].netPrice &&
          offers[i].powerDelta > offers[cheapestIdx].powerDelta)
      ) {
        cheapestIdx = i;
      }
    }

    const cheapest = offers[cheapestIdx];
    if (cheapest && opts.runCoins < cheapest.netPrice) {
      if (opts.completedWave <= 3 && opts.runCoins < 25) {
        cheapest.netPrice = 0;
      } else {
        cheapest.netPrice = Math.max(0, Math.floor(opts.runCoins * 0.85));
      }
      cheapest.discounted = true;
    }

    return offers;
  }
}
