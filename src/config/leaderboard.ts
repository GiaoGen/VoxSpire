import { DEBATE_TOPICS } from '@/config/topics';
import type { GameMode, LeaderboardEntry } from '@/game/core/types';

export const ENDLESS_BOARD_KEY = 'endless';
export const CUSTOM_TOPIC_BOARD_KEY = 'topic:custom';
export const DEFAULT_PLAYER_NAME = '林间旅人';
export const MAX_LEADERBOARD_ENTRIES = 20;

export interface LeaderboardBoardSpec {
  readonly key: string;
  readonly kind: 'endless' | 'topic' | 'custom';
  readonly labelZh: string;
  readonly labelEn: string;
  readonly shortZh: string;
  readonly shortEn: string;
  readonly topicId?: string;
}

export const LEADERBOARD_BOARDS: readonly LeaderboardBoardSpec[] = [
  {
    key: ENDLESS_BOARD_KEY,
    kind: 'endless',
    labelZh: '⚡ ADHD 思维漫游榜',
    labelEn: 'ADHD Mind-Drift',
    shortZh: 'ADHD 漫游榜',
    shortEn: 'ADHD Drift',
  },
  ...DEBATE_TOPICS.map((t) => ({
    key: `topic:${t.id}`,
    kind: 'topic' as const,
    labelZh: `⚔ ${t.titleZh}`,
    labelEn: t.titleEn,
    shortZh: t.titleZh,
    shortEn: t.titleEn,
    topicId: t.id,
  })),
  {
    key: CUSTOM_TOPIC_BOARD_KEY,
    kind: 'custom',
    labelZh: '✦ 自定义议题榜',
    labelEn: 'Custom Topics',
    shortZh: '自定义议题',
    shortEn: 'Custom',
  },
];

const KNOWN_TOPIC_IDS = new Set<string>(DEBATE_TOPICS.map((t) => t.id));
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
  const found = LEADERBOARD_BOARDS.find((b) => b.key === boardKey);
  if (found) return found;
  return {
    key: boardKey,
    kind: boardKey === ENDLESS_BOARD_KEY ? 'endless' : 'custom',
    labelZh:
      boardKey === ENDLESS_BOARD_KEY ? '⚡ ADHD 思维漫游榜' : '✦ 自定义议题榜',
    labelEn:
      boardKey === ENDLESS_BOARD_KEY ? 'ADHD Mind-Drift' : 'Custom Topics',
    shortZh: boardKey === ENDLESS_BOARD_KEY ? 'ADHD 漫游榜' : '自定义议题',
    shortEn: boardKey === ENDLESS_BOARD_KEY ? 'ADHD Drift' : 'Custom',
  };
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_PLAYER_NAME;
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return DEFAULT_PLAYER_NAME;
  return Array.from(collapsed).slice(0, 16).join('');
}

export function sanitizeTopQuote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  return Array.from(collapsed).slice(0, 36).join('');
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
