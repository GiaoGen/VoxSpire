import { ADHD_SEED_WORDS } from '@/config/adhdSeeds';
import {
  ALL_DEBATE_TOPICS,
  DEBATE_TOPICS,
  getTopicById,
  getTopicsForLocale,
} from '@/config/topics';
import type {
  GameMode,
  LeaderboardChallengeTarget,
  LeaderboardEntry,
  LeaderboardHighlight,
  WowType,
} from '@/game/core/types';
import type { LocaleId } from '@/locales/types';

export const ENDLESS_BOARD_KEY = 'endless';
export const CUSTOM_TOPIC_BOARD_KEY = 'topic:custom';
export const DEFAULT_PLAYER_NAME = '林间旅人';
export const DEFAULT_PLAYER_NAME_EN = 'Forest Wanderer';
export const DEFAULT_PLAYER_NAME_ZH = '林间旅人';
export const MAX_LEADERBOARD_ENTRIES = 20;

export function getDefaultPlayerName(locale: LocaleId): string {
  return locale === 'zh-CN' ? DEFAULT_PLAYER_NAME_ZH : DEFAULT_PLAYER_NAME_EN;
}

/**
 * V1.4 + V2.0 English-friendly hard caps (guaranteed <= 1024B metadata JSONB
 * and < 1.5KB per Postgres row, safely under the 2KB TOAST threshold; zero raw transcripts).
 */
export const LEADERBOARD_LIMITS = {
  MAX_PLAYER_NAME_CHARS: 24,
  MAX_TOP_QUOTE_CHARS: 72,
  MAX_HIGHLIGHTS: 3,
  MAX_HIGHLIGHT_TEXT_CHARS: 72,
  MAX_ADHD_ROUTE_NODES: 10,
  MAX_ADHD_NODE_CHARS: 24,
  MAX_ADHD_NODE_BYTES: 36,
  MAX_AI_COMMENT_CHARS: 96,
  MAX_TOPIC_TITLE_CHARS: 56,
  MAX_SEED_WORD_CHARS: 24,
  MAX_SEED_WORD_BYTES: 48,
  MAX_METADATA_BYTES: 1024,
  MAX_POST_BODY_BYTES: 4096,
} as const;

const VALID_WOW_TYPES = new Set<WowType>([
  'ANALOGY',
  'REBUTTAL',
  'HUMOR',
  'INSIGHT',
  'STORY',
]);

export interface LeaderboardBoardSpec {
  readonly key: string;
  readonly kind: 'endless' | 'topic' | 'custom';
  readonly labelZh: string;
  readonly labelEn: string;
  readonly shortZh: string;
  readonly shortEn: string;
  readonly emoji?: string;
  readonly categoryZh?: string;
  readonly categoryEn?: string;
  readonly topicId?: string;
}

/**
 * V1.4 curated boards: ADHD Mind-Drift + 12 official debate topics.
 * Legacy `topic:custom` is intentionally omitted from default tabs while
 * remaining readable via `getBoardSpec` & `isValidBoardKey`.
 */
const ENDLESS_BOARD_SPEC: LeaderboardBoardSpec = {
  key: ENDLESS_BOARD_KEY,
  kind: 'endless',
  labelZh: '⚡ ADHD 思维漫游榜',
  labelEn: 'ADHD Mind-Drift',
  shortZh: 'ADHD 漫游榜',
  shortEn: 'ADHD Drift',
  emoji: '⚡',
};

function topicToBoardSpec(
  t: (typeof ALL_DEBATE_TOPICS)[number]
): LeaderboardBoardSpec {
  return {
    key: `topic:${t.id}`,
    kind: 'topic',
    labelZh: `${t.emoji} ${t.titleZh}`,
    labelEn: `${t.emoji} ${t.titleEn}`,
    shortZh: t.titleZh,
    shortEn: t.titleEn,
    emoji: t.emoji,
    categoryZh: t.categoryZh,
    categoryEn: t.categoryEn,
    topicId: t.id,
  };
}

/**
 * V1.4 curated boards: ADHD Mind-Drift + 12 default topics (preserved for backwards compat).
 * For locale-tailored tabs (12 EN or 12 ZH), call `getLeaderboardBoardsForLocale(locale)`.
 */
export const LEADERBOARD_BOARDS: readonly LeaderboardBoardSpec[] = [
  ENDLESS_BOARD_SPEC,
  ...DEBATE_TOPICS.map(topicToBoardSpec),
];

const ALL_BOARD_SPECS_BY_KEY = new Map<string, LeaderboardBoardSpec>([
  [ENDLESS_BOARD_KEY, ENDLESS_BOARD_SPEC],
  ...ALL_DEBATE_TOPICS.map((t): [string, LeaderboardBoardSpec] => [
    `topic:${t.id}`,
    topicToBoardSpec(t),
  ]),
]);

const EN_LEADERBOARD_BOARDS: readonly LeaderboardBoardSpec[] = [
  ENDLESS_BOARD_SPEC,
  ...getTopicsForLocale('en-US').map(topicToBoardSpec),
];

const ZH_LEADERBOARD_BOARDS: readonly LeaderboardBoardSpec[] = [
  ENDLESS_BOARD_SPEC,
  ...getTopicsForLocale('zh-CN').map(topicToBoardSpec),
];

export function getLeaderboardBoardsForLocale(
  locale: LocaleId
): readonly LeaderboardBoardSpec[] {
  return locale === 'zh-CN' ? ZH_LEADERBOARD_BOARDS : EN_LEADERBOARD_BOARDS;
}

const KNOWN_TOPIC_IDS = new Set<string>(ALL_DEBATE_TOPICS.map((t) => t.id));
const BOARD_KEY_PATTERN = /^(endless|topic:[a-z0-9_-]{1,48})$/;

export function isValidBoardKey(boardKey: string): boolean {
  return BOARD_KEY_PATTERN.test(boardKey);
}

export function getBoardKeyForRun(
  mode: GameMode,
  topicId?: string | null
): string {
  if (mode !== 'topic') return ENDLESS_BOARD_KEY;
  if (topicId && KNOWN_TOPIC_IDS.has(topicId)) {
    return `topic:${topicId}`;
  }
  return CUSTOM_TOPIC_BOARD_KEY;
}

export function getBoardSpec(boardKey: string): LeaderboardBoardSpec {
  const found = ALL_BOARD_SPECS_BY_KEY.get(boardKey);
  if (found) return found;
  return {
    key: boardKey,
    kind: boardKey === ENDLESS_BOARD_KEY ? 'endless' : 'custom',
    labelZh:
      boardKey === ENDLESS_BOARD_KEY ? '⚡ ADHD 思维漫游榜' : '✦ 历史议题榜',
    labelEn:
      boardKey === ENDLESS_BOARD_KEY ? 'ADHD Mind-Drift' : 'Archive Topics',
    shortZh: boardKey === ENDLESS_BOARD_KEY ? 'ADHD 漫游榜' : '历史议题',
    shortEn: boardKey === ENDLESS_BOARD_KEY ? 'ADHD Drift' : 'Archive',
  };
}

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x7f) bytes += 1;
    else if (cp <= 0x7ff) bytes += 2;
    else if (cp <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

export function truncateByCharsAndBytes(
  raw: string,
  maxChars: number,
  maxBytes?: number
): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  let out = '';
  let chars = 0;
  let bytes = 0;
  for (const ch of collapsed) {
    if (chars >= maxChars) break;
    const chBytes = utf8ByteLength(ch);
    if (maxBytes !== undefined && bytes + chBytes > maxBytes) break;
    out += ch;
    chars += 1;
    bytes += chBytes;
  }
  return out.trim();
}

export function sanitizePlayerName(raw: unknown, locale?: LocaleId): string {
  const fallback = locale ? getDefaultPlayerName(locale) : DEFAULT_PLAYER_NAME;
  if (typeof raw !== 'string') return fallback;
  const clean = truncateByCharsAndBytes(
    raw,
    LEADERBOARD_LIMITS.MAX_PLAYER_NAME_CHARS
  );
  return clean || fallback;
}

export function sanitizeTopQuote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return truncateByCharsAndBytes(raw, LEADERBOARD_LIMITS.MAX_TOP_QUOTE_CHARS);
}

export function sanitizeHighlights(raw: unknown): LeaderboardHighlight[] {
  if (!Array.isArray(raw)) return [];
  const out: LeaderboardHighlight[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= LEADERBOARD_LIMITS.MAX_HIGHLIGHTS) break;
    let rawText = '';
    let rawWowType: unknown;
    if (typeof item === 'string') {
      rawText = item;
    } else if (item && typeof item === 'object') {
      const obj = item as { text?: unknown; wowType?: unknown };
      rawText = typeof obj.text === 'string' ? obj.text : '';
      rawWowType = obj.wowType;
    }
    const text = truncateByCharsAndBytes(
      rawText,
      LEADERBOARD_LIMITS.MAX_HIGHLIGHT_TEXT_CHARS
    );
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const wowType =
      typeof rawWowType === 'string' &&
      VALID_WOW_TYPES.has(rawWowType as WowType)
        ? (rawWowType as WowType)
        : undefined;
    out.push(wowType ? { text, wowType } : { text });
  }
  return out;
}

export function sanitizeAdhdRoute(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const node = truncateByCharsAndBytes(
      item,
      LEADERBOARD_LIMITS.MAX_ADHD_NODE_CHARS,
      LEADERBOARD_LIMITS.MAX_ADHD_NODE_BYTES
    );
    if (!node) continue;
    if (cleaned[cleaned.length - 1] === node) continue;
    cleaned.push(node);
  }
  const maxNodes = LEADERBOARD_LIMITS.MAX_ADHD_ROUTE_NODES;
  if (cleaned.length <= maxNodes) return cleaned;

  // Uniformly sample while strictly keeping start (index 0) and end (last)
  const sampled: string[] = [cleaned[0]];
  const innerSlots = maxNodes - 2;
  const span = cleaned.length - 1;
  for (let i = 1; i <= innerSlots; i++) {
    const idx = Math.round((i * span) / (innerSlots + 1));
    sampled.push(cleaned[idx]);
  }
  sampled.push(cleaned[cleaned.length - 1]);
  return sampled;
}

export function sanitizeAiComment(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return truncateByCharsAndBytes(raw, LEADERBOARD_LIMITS.MAX_AI_COMMENT_CHARS);
}

export function sanitizeTopicTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return truncateByCharsAndBytes(raw, LEADERBOARD_LIMITS.MAX_TOPIC_TITLE_CHARS);
}

export function sanitizeSeedWord(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return truncateByCharsAndBytes(
    raw,
    LEADERBOARD_LIMITS.MAX_SEED_WORD_CHARS,
    LEADERBOARD_LIMITS.MAX_SEED_WORD_BYTES
  );
}

export function sanitizeAdhdMaxDrift(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function sanitizeAdhdDomainsCount(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.max(0, Math.min(50, Math.round(raw)));
}

export interface LeaderboardDetailFields {
  highlights?: LeaderboardHighlight[];
  adhdRoute?: string[];
  aiComment?: string;
  topicTitle?: string;
  seedWord?: string;
  adhdMaxDrift?: number;
  adhdDomainsCount?: number;
}

/**
 * Enforces per-field limits, mode mutual exclusion (Topic vs ADHD), and the
 * Postgres metadata JSONB byte ceiling (<= 1024 bytes).
 */
export function sanitizeLeaderboardDetail(
  raw: Partial<LeaderboardDetailFields> | null | undefined,
  boardKey: string
): LeaderboardDetailFields {
  if (!raw || typeof raw !== 'object') return {};
  const isEndless = boardKey === ENDLESS_BOARD_KEY;
  const detail: LeaderboardDetailFields = {};

  const highlights = sanitizeHighlights(raw.highlights);
  if (highlights.length > 0) detail.highlights = highlights;

  const aiComment = sanitizeAiComment(raw.aiComment);
  if (aiComment) detail.aiComment = aiComment;

  if (isEndless) {
    const seedWord = sanitizeSeedWord(raw.seedWord);
    if (seedWord) detail.seedWord = seedWord;
    const adhdRoute = sanitizeAdhdRoute(raw.adhdRoute);
    if (adhdRoute.length > 0) detail.adhdRoute = adhdRoute;
    const maxDrift = sanitizeAdhdMaxDrift(raw.adhdMaxDrift);
    if (maxDrift !== undefined) detail.adhdMaxDrift = maxDrift;
    const domainsCount = sanitizeAdhdDomainsCount(raw.adhdDomainsCount);
    if (domainsCount !== undefined) detail.adhdDomainsCount = domainsCount;
  } else {
    const topicTitle = sanitizeTopicTitle(raw.topicTitle);
    if (topicTitle) detail.topicTitle = topicTitle;
  }

  // Final hard byte-budget guard so serialized JSONB never exceeds 1024 bytes
  const fitsBudget = (d: LeaderboardDetailFields): boolean =>
    utf8ByteLength(JSON.stringify(d)) <= LEADERBOARD_LIMITS.MAX_METADATA_BYTES;

  if (!fitsBudget(detail) && detail.highlights && detail.highlights.length > 2) {
    detail.highlights = detail.highlights.slice(0, 2);
  }
  if (!fitsBudget(detail) && detail.highlights) {
    detail.highlights = detail.highlights.map((h) => ({
      ...h,
      text: truncateByCharsAndBytes(h.text, 48, 96),
    }));
  }
  if (!fitsBudget(detail) && detail.aiComment) {
    detail.aiComment = truncateByCharsAndBytes(detail.aiComment, 48, 96);
  }
  if (!fitsBudget(detail) && detail.adhdRoute && detail.adhdRoute.length > 6) {
    detail.adhdRoute = [
      detail.adhdRoute[0],
      ...detail.adhdRoute.slice(1, 5),
      detail.adhdRoute[detail.adhdRoute.length - 1],
    ];
  }
  if (!fitsBudget(detail) && detail.highlights && detail.highlights.length > 1) {
    detail.highlights = detail.highlights.slice(0, 1);
  }
  if (!fitsBudget(detail) && detail.aiComment) {
    detail.aiComment = truncateByCharsAndBytes(detail.aiComment, 28, 60);
  }
  if (!fitsBudget(detail) && detail.adhdRoute) {
    detail.adhdRoute = detail.adhdRoute.map((node) =>
      truncateByCharsAndBytes(node, 14, 21)
    );
  }
  if (!fitsBudget(detail) && detail.topicTitle) {
    detail.topicTitle = truncateByCharsAndBytes(detail.topicTitle, 28, 64);
  }
  if (!fitsBudget(detail) && detail.highlights) {
    delete detail.highlights;
  }

  return detail;
}

export function buildLeaderboardMetadataJson(
  entry: Pick<
    LeaderboardEntry,
    | 'boardKey'
    | 'highlights'
    | 'adhdRoute'
    | 'aiComment'
    | 'topicTitle'
    | 'seedWord'
    | 'adhdMaxDrift'
    | 'adhdDomainsCount'
  >
): Record<string, unknown> {
  return sanitizeLeaderboardDetail(entry, entry.boardKey) as Record<
    string,
    unknown
  >;
}

export function extractLeaderboardDetailFromMetadata(
  metadata: unknown,
  boardKey: string
): LeaderboardDetailFields {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  return sanitizeLeaderboardDetail(
    metadata as Partial<LeaderboardDetailFields>,
    boardKey
  );
}

export function resolveAdhdSeedEmoji(seedWord?: string | null): string {
  if (!seedWord) return '⚡';
  const normalized = seedWord.trim().toLowerCase();
  if (!normalized) return '⚡';
  const matched = ADHD_SEED_WORDS.find(
    (s) =>
      s.wordZh.toLowerCase() === normalized ||
      s.wordEn.toLowerCase() === normalized
  );
  return matched?.emoji ?? '⚡';
}

export function buildChallengeTargetFromEntry(
  entry: LeaderboardEntry,
  fallbackBoardKey?: string,
  locale?: LocaleId
): LeaderboardChallengeTarget {
  const boardKey = entry.boardKey || fallbackBoardKey || ENDLESS_BOARD_KEY;
  if (boardKey === ENDLESS_BOARD_KEY) {
    const seedWord =
      sanitizeSeedWord(entry.seedWord) ||
      sanitizeSeedWord(entry.adhdRoute?.[0]) ||
      undefined;
    return {
      mode: 'free',
      boardKey,
      adhdSeedWord: seedWord,
      adhdSeedEmoji: seedWord ? resolveAdhdSeedEmoji(seedWord) : undefined,
      targetScore: entry.finalScore,
      targetPlayerName: entry.playerName,
      sourceEntryId: entry.id,
    };
  }

  const rawTopicId = boardKey.startsWith('topic:')
    ? boardKey.slice('topic:'.length)
    : undefined;
  const official = rawTopicId ? getTopicById(rawTopicId) : undefined;
  const isEn = locale === 'en-US';
  const fallbackTopic = locale
    ? getTopicsForLocale(locale)[0]
    : DEBATE_TOPICS[0];
  return {
    mode: 'topic',
    boardKey,
    topicId: official?.id ?? fallbackTopic.id,
    topicTitle:
      (isEn ? official?.titleEn : official?.titleZh) ??
      entry.topicTitle ??
      (isEn ? fallbackTopic.titleEn : fallbackTopic.titleZh),
    targetScore: entry.finalScore,
    targetPlayerName: entry.playerName,
    sourceEntryId: entry.id,
  };
}

export function sortLeaderboardEntries(
  entries: ReadonlyArray<LeaderboardEntry>
): LeaderboardEntry[] {
  return [...entries].sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (a.createdAt !== b.createdAt) {
      return a.createdAt < b.createdAt ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function mergeLeaderboardEntries(
  primary: ReadonlyArray<LeaderboardEntry>,
  secondary: ReadonlyArray<LeaderboardEntry>,
  limit = MAX_LEADERBOARD_ENTRIES
): LeaderboardEntry[] {
  const byId = new Map<string, LeaderboardEntry>();
  for (const item of secondary) {
    if (item && typeof item.id === 'string' && item.id) {
      byId.set(item.id, item);
    }
  }
  for (const item of primary) {
    if (item && typeof item.id === 'string' && item.id) {
      byId.set(item.id, item);
    }
  }
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  return sortLeaderboardEntries(Array.from(byId.values())).slice(0, safeLimit);
}

export function computeRankInEntries(
  entries: ReadonlyArray<LeaderboardEntry>,
  entryId: string
): number {
  const sorted = sortLeaderboardEntries(entries);
  const idx = sorted.findIndex((e) => e.id === entryId);
  return idx >= 0 ? idx + 1 : 0;
}
