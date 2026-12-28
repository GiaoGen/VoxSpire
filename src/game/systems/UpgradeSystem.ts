import { UPGRADE_DEFS, UPGRADE_MAP } from '@/config/upgrades';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  UpgradeChoiceSnapshot,
  UpgradeDef,
  UpgradeId,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';

export interface UpgradeModifiers {
  chargeUnlocked: boolean;
  ricochetChance: number;
  chargeMaxSec: number;
  chargeBonusAdd: number;
  wowCooldownSec: number;
  voiceBoltDamageMult: number;
  bulletCapBonus: number;
  bulletDamageMult: number;
  speechShieldReduction: number;
  maxInspirationSec: number;
  inspirationRechargeMult: number;
  breakVulnMult: number;
  breakHealHp: number;
  coinDropMult: number;
  critChanceBonus: number;
  critDamageBonus: number;
}

const RICOCHET_CHANCE_BY_STACK = [0, 0.3, 0.55, 0.8] as const;
const WOW_COOLDOWN_BY_STACK = [20, 14, 10, 8] as const;
const SHIELD_REDUCTION_BY_STACK = [0.3, 0.4, 0.5, 0.6] as const;
const BREAK_VULN_BY_STACK = [2.0, 3.0, 3.5, 4.0] as const;

const ASCII_ONLY_RE = /^[a-z0-9\s+-]+$/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAlias(normalizedText: string, alias: string): boolean {
  const lower = alias.trim().toLowerCase();
  if (!lower) return false;

  if (ASCII_ONLY_RE.test(lower)) {
    const core = lower.replace(/\+$/, '');
    if (!core) return false;
    const re = new RegExp(`\\b${escapeRegex(core)}\\b`, 'i');
    return re.test(normalizedText);
  }

  return normalizedText.includes(lower);
}

function matchIndexWord(normalizedText: string, locale: LocaleCode): number | null {
  const checkZh = (): number | null => {
    if (/(第一|选一|一号|第1|选1)/.test(normalizedText)) return 0;
    if (/(第二|选二|二号|第2|选2|第二个)/.test(normalizedText)) return 1;
    if (/(第三|选三|三号|第3|选3|第三个)/.test(normalizedText)) return 2;

    const compact = normalizedText.replace(
      /[\s,.;:!?，。！？、~～"'“”‘’()（）]/g,
      ''
    );
    if (!compact) return null;

    const has1 = compact.includes('一') || compact === '1';
    const has2 =
      compact.includes('二') || compact.includes('两') || compact === '2';
    const has3 = compact.includes('三') || compact === '3';
    const count = Number(has1) + Number(has2) + Number(has3);
    if (count === 1) {
      if (has1) return 0;
      if (has2) return 1;
      if (has3) return 2;
    }
    return null;
  };

  const checkEn = (): number | null => {
    if (/\b(first|one|1st|option\s*1|card\s*1|number\s*1|1)\b/i.test(normalizedText)) {
      return 0;
    }
    if (/\b(second|two|2nd|option\s*2|card\s*2|number\s*2|2)\b/i.test(normalizedText)) {
      return 1;
    }
    if (/\b(third|three|3rd|option\s*3|card\s*3|number\s*3|3)\b/i.test(normalizedText)) {
      return 2;
    }
    return null;
  };

  if (locale === 'en-US') {
    return checkEn() ?? checkZh();
  }
  return checkZh() ?? checkEn();
}

export class UpgradeSystem {
  private stacks: Partial<Record<UpgradeId, number>> = {};
  private currentChoices: UpgradeChoiceSnapshot[] = [];
  private hasPickedOnce = false;
  private chargeUnlockedOverride = false;
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  reset(): void {
    this.stacks = {};
    this.currentChoices = [];
    this.hasPickedOnce = false;
    this.chargeUnlockedOverride = false;
  }

  getStacks(id: UpgradeId): number {
    return this.stacks[id] ?? 0;
  }

  getOwnedSnapshot(): Partial<Record<UpgradeId, number>> {
    return { ...this.stacks };
  }

  setChargeUnlockedOverride(unlocked: boolean): void {
    this.chargeUnlockedOverride = unlocked;
  }

  getModifiers(): UpgradeModifiers {
    const breathless = this.getStacks('breathless_chant');
    const echo = Math.min(3, this.getStacks('echo_ricochet'));
    const longWinded = Math.min(3, this.getStacks('long_winded'));
    const quoteCollector = Math.min(3, this.getStacks('quote_collector'));
    const booming = Math.min(3, this.getStacks('booming_voice'));
    const pearls = Math.min(3, this.getStacks('pearls_of_wisdom'));
    const shield = Math.min(3, this.getStacks('speech_shield_plus'));
    const inspiration = Math.min(3, this.getStacks('inspiration_spring'));
    const breakMaster = Math.min(3, this.getStacks('break_master'));
    const coinMagnet = Math.min(3, this.getStacks('coin_magnet'));
    const critMaster = Math.min(3, this.getStacks('crit_master'));

    return {
      // V1.1 §4.2: Breathless Chant (Space charge) is unlocked by default from second 0!
      chargeUnlocked: true || this.chargeUnlockedOverride || breathless > 0,
      ricochetChance: RICOCHET_CHANCE_BY_STACK[echo],
      chargeMaxSec: ENGINE_CONSTANTS.CHARGE_MAX_SEC + 4 * longWinded,
      chargeBonusAdd: 0.5 * longWinded,
      wowCooldownSec: WOW_COOLDOWN_BY_STACK[quoteCollector],
      voiceBoltDamageMult: 1 + 0.4 * booming,
      bulletCapBonus: 4 * pearls,
      bulletDamageMult: 1 + 0.1 * pearls,
      speechShieldReduction: SHIELD_REDUCTION_BY_STACK[shield],
      maxInspirationSec: ENGINE_CONSTANTS.INSPIRATION_MAX_SEC + 2 * inspiration,
      inspirationRechargeMult: 1 + 0.4 * inspiration,
      breakVulnMult: BREAK_VULN_BY_STACK[breakMaster],
      breakHealHp: breakMaster > 0 ? 5 * breakMaster : 0,
      coinDropMult: 1 + 0.3 * coinMagnet,
      critChanceBonus: 0.08 * critMaster,
      critDamageBonus: 0.15 * critMaster,
    };
  }

  rollChoices(): UpgradeChoiceSnapshot[] {
    // V1.1: breathless_chant is unlocked by default, so skip it from random shop/upgrade picks
    const eligible = UPGRADE_DEFS.filter(
      (def) =>
        def.id !== 'breathless_chant' &&
        this.getStacks(def.id) < def.maxStacks
    );

    const chosen: UpgradeDef[] = [];
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    for (const def of shuffled) {
      if (chosen.length >= 3) break;
      chosen.push(def);
    }

    this.currentChoices = chosen.map((def) => ({
      id: def.id,
      nameZh: def.nameZh,
      nameEn: def.nameEn,
      descZh: def.descZh,
      descEn: def.descEn,
      currentStacks: this.getStacks(def.id),
      maxStacks: def.maxStacks,
      accentHex: def.accentHex,
      iconPath: def.iconPath,
    }));

    return [...this.currentChoices];
  }

  getCurrentChoices(): UpgradeChoiceSnapshot[] {
    return [...this.currentChoices];
  }

  grantUpgrade(id: UpgradeId): UpgradeDef | null {
    const def = UPGRADE_MAP[id];
    if (!def) return null;
    const curr = this.getStacks(id);
    if (curr >= def.maxStacks) return null;
    this.stacks[id] = curr + 1;
    this.hasPickedOnce = true;
    return def;
  }

  getEligibleUpgrades(): UpgradeDef[] {
    return UPGRADE_DEFS.filter(
      (def) =>
        def.id !== 'breathless_chant' &&
        this.getStacks(def.id) < def.maxStacks
    );
  }

  pickByIndex(index: number): UpgradeDef | null {
    if (index < 0 || index >= this.currentChoices.length) {
      return null;
    }
    const choice = this.currentChoices[index];
    const def = UPGRADE_MAP[choice.id];
    const nextStacks = Math.min(def.maxStacks, this.getStacks(def.id) + 1);
    this.stacks[def.id] = nextStacks;
    this.hasPickedOnce = true;
    this.currentChoices = [];
    return def;
  }

  matchVoiceChoice(utteranceText: string, locale: LocaleCode): number | null {
    if (this.currentChoices.length === 0) return null;
    const normalized = utteranceText.trim().toLowerCase();
    if (!normalized) return null;

    // 1. Match explicit card names or aliases (preferring the active locale first)
    let bestIndex: number | null = null;
    let bestLength = 0;

    for (let i = 0; i < this.currentChoices.length; i++) {
      const def = UPGRADE_MAP[this.currentChoices[i].id];
      const aliases =
        locale === 'en-US'
          ? [
              def.nameEn,
              ...def.voiceAliasesEn,
              def.nameZh,
              ...def.voiceAliasesZh,
            ]
          : [
              def.nameZh,
              ...def.voiceAliasesZh,
              def.nameEn,
              ...def.voiceAliasesEn,
            ];

      for (const alias of aliases) {
        if (matchesAlias(normalized, alias) && alias.length > bestLength) {
          bestLength = alias.length;
          bestIndex = i;
        }
      }
    }

    if (bestIndex !== null) {
      return bestIndex;
    }

    // 2. Match ordinal / number selection words (一/二/三, first/second/third, 1/2/3)
    const idx = matchIndexWord(normalized, locale);
    if (idx !== null && idx < this.currentChoices.length) {
      return idx;
    }

    return null;
  }
}
