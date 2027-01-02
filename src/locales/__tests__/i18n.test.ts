import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeUtterance, NoveltyHistory } from '@/combat-math/density';
import { normalizeEnglishContractions } from '@/combat-math/fillers';
import {
  ADHD_SEEDS,
  ADHD_SEED_WORDS,
  getAdhdSeedsForLocale,
} from '@/config/adhdSeeds';
import { WOW_REWARD_MAP } from '@/config/cards';
import { HERO_LIST } from '@/config/characters';
import { DIFFICULTY_LIST } from '@/config/difficulty';
import {
  generateGearItem,
  getGearAffixLabel,
} from '@/config/equipment';
import {
  SELECTABLE_MAPS,
  THORN_HIVE_LAYER,
  getLayerName,
} from '@/config/layers';
import {
  DEFAULT_PLAYER_NAME_EN,
  DEFAULT_PLAYER_NAME_ZH,
  ENDLESS_BOARD_KEY,
  LEADERBOARD_LIMITS,
  getBoardKeyForRun,
  getBoardSpec,
  getDefaultPlayerName,
  getLeaderboardBoardsForLocale,
  sanitizeLeaderboardDetail,
  sanitizePlayerName,
  utf8ByteLength,
} from '@/config/leaderboard';
import { MONSTER_CONFIGS } from '@/config/monsters';
import {
  ALL_DEBATE_TOPICS,
  getTopicById,
  getTopicsForLocale,
} from '@/config/topics';
import type { GearAffix } from '@/game/core/types';
import { getLocaleConfig } from '@/locales';
import {
  EN_MESSAGES,
  ZH_MESSAGES,
  detectDefaultLocale,
  pickL,
  t,
  type MessageKey,
} from '@/locales/i18n';
import {
  createDefaultMetaSettings,
  createDefaultPersistedMeta,
} from '@/store/useMetaStore';

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('V2.0-P1 i18n Core Dictionary & Pure TS Helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps EN_MESSAGES and ZH_MESSAGES 100% key-aligned with matching placeholders', () => {
    const enKeys = Object.keys(EN_MESSAGES).sort() as MessageKey[];
    const zhKeys = Object.keys(ZH_MESSAGES).sort() as MessageKey[];

    expect(enKeys.length).toBeGreaterThan(200);
    expect(zhKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(EN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(ZH_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(extractPlaceholders(ZH_MESSAGES[key])).toEqual(
        extractPlaceholders(EN_MESSAGES[key])
      );
    }
  });

  it('interpolates placeholders in t() and picks values cleanly in pickL()', () => {
    expect(t('en-US', 'brand.name')).toBe('VoxSpire');
    expect(t('zh-CN', 'brand.name')).toBe('言灵之树 · VoxSpire');
    expect(t('en-US', 'hud.micShield', { pct: 35 })).toBe('Mic Shield -35%');
    expect(t('zh-CN', 'hud.micShield', { pct: 35 })).toBe('护体 -35%');
    expect(t('en-US', 'hud.micShield')).toBe('Mic Shield -{pct}%');

    expect(pickL('en-US', 'Hot Take Arena', '议题辩论')).toBe('Hot Take Arena');
    expect(pickL('zh-CN', 'Hot Take Arena', '议题辩论')).toBe('议题辩论');
  });

  it('detectDefaultLocale() defaults to en-US and switches to zh-CN only for zh* browser locales', () => {
    vi.stubGlobal('navigator', undefined);
    expect(detectDefaultLocale()).toBe('en-US');

    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(detectDefaultLocale()).toBe('en-US');

    vi.stubGlobal('navigator', { language: 'fr-FR' });
    expect(detectDefaultLocale()).toBe('en-US');

    vi.stubGlobal('navigator', { language: 'zh-CN' });
    expect(detectDefaultLocale()).toBe('zh-CN');

    vi.stubGlobal('navigator', { language: 'zh-Hans-SG' });
    expect(detectDefaultLocale()).toBe('zh-CN');
  });

  it('keeps src/locales/i18n.ts completely free of React or Zustand imports', () => {
    const i18nPath = path.resolve(process.cwd(), 'src/locales/i18n.ts');
    const src = fs.readFileSync(i18nPath, 'utf8');
    expect(src).not.toMatch(/from\s+['"]react['"]/);
    expect(src).not.toMatch(/from\s+['"]zustand['"]/);
    expect(src).not.toMatch(/useMetaStore/);
  });

  it('defaults MetaStore locale & guest name deterministically to en-US (SSR-safe English-First)', () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    const settings = createDefaultMetaSettings();
    const meta = createDefaultPersistedMeta('guest-en');
    expect(settings.locale).toBe('en-US');
    expect(meta.playerName).toBe(DEFAULT_PLAYER_NAME_EN);

    // Even when navigator is zh-CN, initial store defaults stay en-US to avoid SSR hydration mismatches
    vi.stubGlobal('navigator', { language: 'zh-CN' });
    const zhEnvMeta = createDefaultPersistedMeta('guest-zh');
    expect(zhEnvMeta.settings.locale).toBe('en-US');
    expect(zhEnvMeta.playerName).toBe(DEFAULT_PLAYER_NAME_EN);
    expect(createDefaultMetaSettings('zh-CN').locale).toBe('zh-CN');
    expect(getDefaultPlayerName('zh-CN')).toBe(DEFAULT_PLAYER_NAME_ZH);
  });
});

describe('V2.0-P1 English Contractions, Stop Units & Filler Preservation', () => {
  const en = getLocaleConfig('en-US');

  it('normalizes contractions without splitting into bogus single-letter fragments', () => {
    expect(
      normalizeEnglishContractions(
        "I'm sure it's fine, don't say we've can't won't they'll you're"
      )
    ).toBe('Im sure its fine, dont say weve cant wont theyll youre');

    const res = analyzeUtterance(
      "I'm really just saying it's not what they'll do and we've didn't can't",
      en,
      new NoveltyHistory()
    );
    expect(res.contentUnits).not.toContain('t');
    expect(res.contentUnits).not.toContain('m');
    expect(res.contentUnits).not.toContain('s');
    expect(res.contentUnits).not.toContain('ll');
    expect(res.contentUnits).not.toContain('ve');
    expect(res.contentUnits).not.toContain('dont');
    expect(res.contentUnits).not.toContain('cant');
    expect(res.contentUnits).not.toContain('really');
    expect(res.contentUnits).not.toContain('just');
  });

  it('blocks contraction/function-word spam from critting while preserving "like" & "actually" in cleanText', () => {
    const spam = analyzeUtterance(
      "don't you think that it's just what we've been really about with them",
      en,
      new NoveltyHistory()
    );
    expect(spam.isCrit).toBe(false);
    expect(spam.contentUnits.length).toBeLessThanOrEqual(2);

    const analogy = analyzeUtterance(
      'Actually remote work is like a quiet lighthouse for deep thinkers',
      en,
      new NoveltyHistory()
    );
    expect(analogy.cleanText).toContain('actually');
    expect(analogy.cleanText).toContain('like');
    expect(analogy.isValid).toBe(true);
  });
});

describe('V2.0-P1 Bilingual Configs, Western Topic/Seed Pools & Leaderboard Limits', () => {
  it('curates 12 Western/global topics for en-US (without tofu) and 12 ZH topics for zh-CN', () => {
    expect(ALL_DEBATE_TOPICS).toHaveLength(16);
    const enTopics = getTopicsForLocale('en-US');
    const zhTopics = getTopicsForLocale('zh-CN');

    expect(enTopics).toHaveLength(12);
    expect(zhTopics).toHaveLength(12);

    expect(enTopics.some((t) => t.id === 'sweet_vs_salty_tofu')).toBe(false);
    expect(enTopics.some((t) => t.id === 'hot_dog_sandwich')).toBe(true);
    expect(enTopics.some((t) => t.id === 'tipping_culture')).toBe(true);
    expect(enTopics.some((t) => t.id === 'four_day_workweek')).toBe(true);
    expect(enTopics.some((t) => t.id === 'social_media_age_ban')).toBe(true);
    expect(zhTopics.some((t) => t.id === 'sweet_vs_salty_tofu')).toBe(true);

    for (const topic of ALL_DEBATE_TOPICS) {
      expect(getTopicById(topic.id)).toBeDefined();
      expect(topic.titleEn.length).toBeGreaterThan(5);
      expect(topic.titleZh.length).toBeGreaterThan(3);
      expect(topic.tagsEn.length).toBeGreaterThanOrEqual(3);
      expect(topic.tagsZh.length).toBeGreaterThanOrEqual(3);
      expect(topic.promptHintEn.length).toBeGreaterThan(5);
      expect(getBoardKeyForRun('topic', topic.id)).toBe(`topic:${topic.id}`);
      expect(getBoardSpec(`topic:${topic.id}`).topicId).toBe(topic.id);
    }

    expect(getLeaderboardBoardsForLocale('en-US')).toHaveLength(13);
    expect(getLeaderboardBoardsForLocale('zh-CN')).toHaveLength(13);
  });

  it('provides 36 locale-curated ADHD seeds for en-US (with 8 Western memes) and 36 for zh-CN', () => {
    expect(ADHD_SEEDS).toBe(ADHD_SEED_WORDS);
    const enSeeds = getAdhdSeedsForLocale('en-US');
    const zhSeeds = getAdhdSeedsForLocale('zh-CN');

    expect(enSeeds).toHaveLength(36);
    expect(zhSeeds).toHaveLength(36);

    const enIds = new Set(enSeeds.map((s) => s.id));
    for (const westernId of [
      'waffle_house_3am',
      'ikea_allen_wrench',
      'roman_empire',
      'costco_hot_dog',
      'hotel_mini_fridge',
      'plastic_lawn_flamingo',
      'loading_screen_tip',
      'sourdough_starter',
    ]) {
      expect(enIds.has(westernId)).toBe(true);
    }
    for (const zhOnlyId of [
      'electronic_muyu',
      'dumplings',
      'qin_shihuang',
      'spicy_hotpot',
      'midnight_ramen',
      'rooftop_watertank',
      'karaoke_mic',
      'late_convenience_store',
    ]) {
      expect(enIds.has(zhOnlyId)).toBe(false);
    }

    for (const seed of ADHD_SEED_WORDS) {
      expect(seed.starterHintEn.trim().length).toBeGreaterThan(5);
      expect(seed.wordEn.trim().length).toBeGreaterThan(2);
    }
  });

  it('exposes complete native English fields across heroes, biomes, gear affixes, cards, difficulty, and monsters', () => {
    for (const hero of HERO_LIST) {
      expect(hero.titleEn.length).toBeGreaterThan(3);
      expect(hero.passiveNameEn.length).toBeGreaterThan(3);
      expect(hero.passiveDescEn.length).toBeGreaterThan(10);
      expect(hero.passiveDescEn.length).toBeLessThanOrEqual(55);
      expect(hero.weaponNamesEn[1]).toBeTruthy();
      expect(hero.weaponNamesEn[3]).toBeTruthy();
      expect(hero.weaponNamesEn[5]).toBeTruthy();
    }

    expect(SELECTABLE_MAPS.map((m) => m.tagEn)).toEqual([
      'Swarm · +15% Gold',
      'Fungi · +8% Crit',
      'Sky · +10% Spd',
    ]);
    for (const map of SELECTABLE_MAPS) {
      expect(map.ecologyDescEn.length).toBeGreaterThan(20);
      expect(getLayerName(map.config, 'en-US')).toBe(map.nameEn);
    }
    expect(getLayerName(THORN_HIVE_LAYER, 'zh-CN')).toBe('荆棘虫巢');

    for (const card of Object.values(WOW_REWARD_MAP)) {
      expect(card.descriptionEn.length).toBeGreaterThan(10);
    }
    for (const diff of DIFFICULTY_LIST) {
      expect(diff.badgeEn.length).toBeGreaterThan(2);
    }

    expect(MONSTER_CONFIGS.parrot.nameEn).toBe('Echo Parrot');
    expect(MONSTER_CONFIGS.scarecrow.nameEn).toBe('Strawman Brute');
    expect(MONSTER_CONFIGS.owl_king.nameEn).toBe('Owl King, Lord of Nitpicks');

    // All 10 gear affixes format cleanly in English & Chinese
    const affixIds: GearAffix['id'][] = [
      'graze_counter',
      'graze_heal',
      'crit_chain',
      'thorns_wave',
      'speech_shield_bonus',
      'fever_extend',
      'wave_shield',
      'magnet_boost',
      'break_dmg_bonus',
      'invuln_extend',
    ];
    for (const id of affixIds) {
      const enLabel = getGearAffixLabel(
        { id, value: 0.2, labelZh: '中文词条' },
        'en-US'
      );
      expect(enLabel).toMatch(/^[A-Za-z0-9\s:+\-%.&]+$/);
      expect(enLabel.length).toBeGreaterThan(15);
    }
    const epicGear = generateGearItem({
      slot: 'ring',
      completedWave: 6,
      difficulty: 'standard',
      biomeId: 'thorn_hive',
      minRarity: 'epic',
    });
    expect(epicGear.affix).toBeDefined();
    expect(getGearAffixLabel(epicGear.affix!, 'en-US')).not.toMatch(
      /[\u4e00-\u9fff]/
    );
  });

  it('enforces English-friendly leaderboard caps while keeping serialized metadata <= 1024 bytes', () => {
    expect(getDefaultPlayerName('en-US')).toBe('Forest Wanderer');
    expect(getDefaultPlayerName('zh-CN')).toBe('林间旅人');
    expect(sanitizePlayerName('', 'en-US')).toBe('Forest Wanderer');

    expect(LEADERBOARD_LIMITS.MAX_PLAYER_NAME_CHARS).toBe(24);
    expect(LEADERBOARD_LIMITS.MAX_TOP_QUOTE_CHARS).toBe(72);
    expect(LEADERBOARD_LIMITS.MAX_AI_COMMENT_CHARS).toBe(96);
    expect(LEADERBOARD_LIMITS.MAX_TOPIC_TITLE_CHARS).toBe(56);
    expect(LEADERBOARD_LIMITS.MAX_ADHD_NODE_CHARS).toBe(24);

    // Worst-case dense 3-byte CJK payload still compresses safely under 1024 bytes
    const denseZh = '这是极限字节预算压力测试文案用来验证中文长评语与长金句绝不会突破一零二四字节上限'.repeat(
      4
    );
    const detail = sanitizeLeaderboardDetail(
      {
        highlights: [
          { text: `一${denseZh}`, wowType: 'ANALOGY' },
          { text: `二${denseZh}`, wowType: 'REBUTTAL' },
          { text: `三${denseZh}`, wowType: 'INSIGHT' },
        ],
        adhdRoute: Array.from({ length: 12 }, (_, i) => `超长节点${i}${denseZh}`),
        aiComment: denseZh,
        seedWord: denseZh,
        adhdMaxDrift: 95,
        adhdDomainsCount: 8,
      },
      ENDLESS_BOARD_KEY
    );
    expect(utf8ByteLength(JSON.stringify(detail))).toBeLessThanOrEqual(
      LEADERBOARD_LIMITS.MAX_METADATA_BYTES
    );
  });
});
