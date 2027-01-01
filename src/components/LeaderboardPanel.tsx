'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { HERO_CONFIGS } from '@/config/characters';
import {
  ENDLESS_BOARD_KEY,
  LEADERBOARD_BOARDS,
  MAX_LEADERBOARD_ENTRIES,
  buildChallengeTargetFromEntry,
  getBoardSpec,
  mergeLeaderboardEntries,
  resolveAdhdSeedEmoji,
} from '@/config/leaderboard';
import { DEBATE_TOPICS, getTopicById } from '@/config/topics';
import {
  WEAPON_RARITY_META,
  getStarterWeaponId,
  getWeaponDef,
} from '@/config/weapons';
import type {
  LeaderboardChallengeTarget,
  LeaderboardEntry,
  LeaderboardStorageMode,
  WeaponId,
  WowType,
} from '@/game/core/types';
import { useMetaStore } from '@/store/useMetaStore';

export interface LeaderboardPanelProps {
  initialBoardKey?: string;
  highlightRunId?: string;
  compact?: boolean;
  isEn?: boolean;
  onChallenge?: (target: LeaderboardChallengeTarget) => void;
  /** Legacy callback kept for backwards compatibility */
  onSelectTopicToPlay?: (topicId: string) => void;
  /** When rendered inside LeaderboardModal, provides modal header close button */
  onClose?: () => void;
  inModal?: boolean;
}

export interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  initialBoardKey?: string;
  highlightRunId?: string;
  isEn?: boolean;
  onChallenge?: (target: LeaderboardChallengeTarget) => void;
}

interface LeaderboardApiResponse {
  ok?: boolean;
  storage?: LeaderboardStorageMode;
  boardKey?: string;
  entries?: LeaderboardEntry[];
}

const WOW_BADGE_MAP: Readonly<
  Record<WowType, { zh: string; en: string; color: string; bg: string }>
> = {
  ANALOGY: { zh: '妙喻', en: 'ANALOGY', color: '#FFD166', bg: '#3E2A20' },
  REBUTTAL: { zh: '反杀', en: 'REBUTTAL', color: '#FF9E64', bg: '#3D221D' },
  HUMOR: { zh: '幽默', en: 'HUMOR', color: '#B5CF6A', bg: '#213426' },
  INSIGHT: { zh: '洞见', en: 'INSIGHT', color: '#A9D8EC', bg: '#1D3342' },
  STORY: { zh: '故事', en: 'STORY', color: '#E0B0FF', bg: '#33223F' },
};

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getRankStyle(rank: number): {
  border: string;
  bg: string;
  text: string;
  medal: string;
} {
  if (rank === 1) {
    return {
      border: '#FFD166',
      bg: '#3E2A20',
      text: '#FFD166',
      medal: '★ #1',
    };
  }
  if (rank === 2) {
    return {
      border: '#A9D8EC',
      bg: '#253C4F',
      text: '#E4F6FA',
      medal: '◆ #2',
    };
  }
  if (rank === 3) {
    return {
      border: '#F5A84A',
      bg: '#3B2621',
      text: '#F5A84A',
      medal: '▲ #3',
    };
  }
  return {
    border: '#5A3D30',
    bg: '#141A16',
    text: '#DFC9A4',
    medal: `#${rank}`,
  };
}

function getGradeColor(grade: LeaderboardEntry['grade']): string {
  switch (grade) {
    case 'S':
      return '#FFD166';
    case 'A':
      return '#B5CF6A';
    case 'B':
      return '#A9D8EC';
    default:
      return '#DFC9A4';
  }
}

export function LeaderboardPanel({
  initialBoardKey = ENDLESS_BOARD_KEY,
  highlightRunId,
  compact = false,
  isEn = false,
  onChallenge,
  onSelectTopicToPlay,
  onClose,
  inModal = false,
}: LeaderboardPanelProps) {
  const localLeaderboards = useMetaStore((s) => s.leaderboards);
  const guestId = useMetaStore((s) => s.guestId);

  const [selection, setSelection] = useState<{ base: string; active: string }>({
    base: initialBoardKey,
    active: initialBoardKey,
  });
  const [pickedEntryByBoard, setPickedEntryByBoard] = useState<
    Record<string, string>
  >({});
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const selectedKey =
    selection.base === initialBoardKey ? selection.active : initialBoardKey;
  const setSelectedKey = useCallback(
    (nextKey: string) => {
      setSelection({ base: initialBoardKey, active: nextKey });
      setMobileDetailOpen(false);
    },
    [initialBoardKey]
  );

  const [cloudEntries, setCloudEntries] = useState<LeaderboardEntry[]>([]);
  const [storageMode, setStorageMode] =
    useState<LeaderboardStorageMode>('local');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const requestKey = `${selectedKey}:${refreshNonce}`;
  const [fetchedRequestKey, setFetchedRequestKey] = useState<string>('');
  const loading = fetchedRequestKey !== requestKey;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const runFetch = async () => {
      try {
        const res = await fetch(
          `/api/leaderboard?boardKey=${encodeURIComponent(selectedKey)}&limit=${MAX_LEADERBOARD_ENTRIES}`,
          { method: 'GET', signal: controller.signal, cache: 'no-store' }
        );
        if (cancelled) return;
        if (!res.ok) {
          setCloudEntries([]);
          setStorageMode('local');
          return;
        }
        const json = (await res.json()) as LeaderboardApiResponse;
        if (cancelled) return;
        if (json.ok && Array.isArray(json.entries)) {
          setCloudEntries(json.entries);
          setStorageMode(json.storage === 'postgres' ? 'postgres' : 'local');
        } else {
          setCloudEntries([]);
          setStorageMode('local');
        }
      } catch {
        if (!cancelled) {
          setCloudEntries([]);
          setStorageMode('local');
        }
      } finally {
        if (!cancelled) {
          setFetchedRequestKey(requestKey);
        }
      }
    };

    void runFetch();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedKey, requestKey]);

  const localBucket = useMemo(
    () => localLeaderboards[selectedKey] ?? [],
    [localLeaderboards, selectedKey]
  );

  const mergedEntries = useMemo(
    () =>
      mergeLeaderboardEntries(
        cloudEntries,
        localBucket,
        MAX_LEADERBOARD_ENTRIES
      ),
    [cloudEntries, localBucket]
  );

  const selectedEntry = useMemo(() => {
    if (mergedEntries.length === 0) return null;
    const manualId = pickedEntryByBoard[selectedKey];
    if (manualId) {
      const found = mergedEntries.find((e) => e.id === manualId);
      if (found) return found;
    }
    if (highlightRunId) {
      const hi = mergedEntries.find((e) => e.id === highlightRunId);
      if (hi) return hi;
    }
    return mergedEntries[0] ?? null;
  }, [mergedEntries, pickedEntryByBoard, selectedKey, highlightRunId]);

  const selectedRank = useMemo(() => {
    if (!selectedEntry) return 0;
    const idx = mergedEntries.findIndex((e) => e.id === selectedEntry.id);
    return idx >= 0 ? idx + 1 : 0;
  }, [mergedEntries, selectedEntry]);

  const currentBoard = getBoardSpec(selectedKey);
  const isEndless = selectedKey === ENDLESS_BOARD_KEY;
  const topicBoards = useMemo(
    () => LEADERBOARD_BOARDS.filter((b) => b.kind === 'topic'),
    []
  );
  const lastTopicKey = useMemo(() => {
    if (!isEndless && currentBoard.kind === 'topic') return selectedKey;
    return `topic:${DEBATE_TOPICS[0].id}`;
  }, [isEndless, currentBoard.kind, selectedKey]);

  const endlessLocalCount = (localLeaderboards[ENDLESS_BOARD_KEY] ?? []).length;

  const fireChallenge = useCallback(
    (target: LeaderboardChallengeTarget) => {
      if (onChallenge) {
        onChallenge(target);
        onClose?.();
        return;
      }
      if (target.mode === 'topic' && target.topicId && onSelectTopicToPlay) {
        onSelectTopicToPlay(target.topicId);
        onClose?.();
      }
    },
    [onChallenge, onSelectTopicToPlay, onClose]
  );

  const handleChallengeSelected = useCallback(() => {
    if (selectedEntry) {
      fireChallenge(buildChallengeTargetFromEntry(selectedEntry, selectedKey));
      return;
    }
    if (isEndless) {
      fireChallenge({
        mode: 'free',
        boardKey: ENDLESS_BOARD_KEY,
      });
    } else {
      const topicId = currentBoard.topicId ?? DEBATE_TOPICS[0].id;
      const topicDef = getTopicById(topicId);
      fireChallenge({
        mode: 'topic',
        boardKey: `topic:${topicId}`,
        topicId,
        topicTitle: topicDef
          ? isEn
            ? topicDef.titleEn
            : topicDef.titleZh
          : undefined,
      });
    }
  }, [selectedEntry, selectedKey, isEndless, currentBoard.topicId, isEn, fireChallenge]);

  const handlePickRow = useCallback(
    (entryId: string) => {
      setPickedEntryByBoard((prev) => ({ ...prev, [selectedKey]: entryId }));
      setMobileDetailOpen(true);
    },
    [selectedKey]
  );

  const renderDetailPane = () => {
    if (!selectedEntry) {
      return (
        <div className="flex h-full flex-col justify-between border-2 border-[#3B2621] bg-[#141A16]/95 p-4 text-center">
          <div className="my-auto py-6">
            <div className="text-2xl">{isEndless ? '⚡' : currentBoard.emoji ?? '⚔'}</div>
            <div className="mt-2 text-sm text-[#FFD166]">
              {isEn ? 'Board Awaiting First Champion' : '本榜虚位以待'}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#B8946A]">
              {isEn
                ? 'Start a run now to claim the #1 throne and leave your quotes & trail for others to challenge.'
                : '立刻开局夺取首杀榜首，留下你的高光金句或思维路线，供后来者发起挑战！'}
            </p>
          </div>
          {(onChallenge || (!isEndless && onSelectTopicToPlay)) && (
            <button
              type="button"
              onClick={handleChallengeSelected}
              className="w-full cursor-pointer border-2 border-[#FFD166] bg-[#5E3A22] px-3 py-2.5 text-xs font-bold text-[#FFF8E7] transition-colors hover:bg-[#7A4D2E] active:translate-y-px"
              style={{ boxShadow: '0 3px 0 #2A1A14' }}
            >
              {isEn ? '⚔ Claim #1 Now' : '⚔ 立即开局 · 抢占榜首'}
            </button>
          )}
        </div>
      );
    }

    const rankStyle = getRankStyle(selectedRank);
    const hero = HERO_CONFIGS[selectedEntry.heroId] ?? HERO_CONFIGS.acorn_knight;
    const weaponDef =
      getWeaponDef(selectedEntry.finalWeaponId as WeaponId) ??
      getWeaponDef(getStarterWeaponId(selectedEntry.heroId));
    const weaponLabel = isEn ? weaponDef.nameEn : weaponDef.nameZh;
    const rarityMeta = WEAPON_RARITY_META[weaponDef.rarity];
    const isMine = selectedEntry.guestId === guestId;
    const isHighlighted =
      Boolean(highlightRunId) && selectedEntry.id === highlightRunId;

    const highlights =
      selectedEntry.highlights && selectedEntry.highlights.length > 0
        ? selectedEntry.highlights
        : selectedEntry.topQuote && !isEndless
          ? [{ text: selectedEntry.topQuote }]
          : [];
    const adhdRoute =
      selectedEntry.adhdRoute && selectedEntry.adhdRoute.length > 0
        ? selectedEntry.adhdRoute
        : [];
    const seedWord =
      selectedEntry.seedWord || adhdRoute[0] || '';
    const seedEmoji = resolveAdhdSeedEmoji(seedWord);
    const topicObj = currentBoard.topicId
      ? getTopicById(currentBoard.topicId)
      : undefined;
    const displayTopicTitle =
      (topicObj ? (isEn ? topicObj.titleEn : topicObj.titleZh) : undefined) ||
      selectedEntry.topicTitle ||
      (isEn ? currentBoard.shortEn : currentBoard.shortZh);

    const canChallenge = Boolean(
      onChallenge || (!isEndless && onSelectTopicToPlay)
    );

    return (
      <div className="flex h-full min-h-0 flex-col border-2 border-[#6B4A35] bg-[#141A16]/96">
        {/* Mobile Back Bar */}
        <div className="flex items-center justify-between border-b border-[#3B2621] bg-[#1D2720] px-3 py-1.5 md:hidden">
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="cursor-pointer font-pixel-8 text-[10px] text-[#B5CF6A] hover:text-[#FFF8E7]"
          >
            {isEn ? '← Back to Ranks' : '← 返回榜单'}
          </button>
          <span className="font-pixel-8 text-[10px] text-[#FFD166]">
            {rankStyle.medal}
          </span>
        </div>

        {/* Scrollable Dossier Body */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {/* Identity & Grade Header */}
          <div className="flex items-start justify-between gap-2 border-b border-[#3B2621] pb-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#5A3D30] bg-[#1F2A22]">
                <img
                  src={`/assets/heroes/${selectedEntry.heroId}_idle0.png`}
                  alt={hero.name}
                  width={34}
                  height={34}
                  className="pixel-art"
                />
                <span
                  className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center border bg-[#141A16]"
                  style={{ borderColor: rarityMeta.borderHex }}
                  title={weaponLabel}
                >
                  <img
                    src={weaponDef.iconPath}
                    alt={weaponLabel}
                    width={14}
                    height={14}
                    className="pixel-art object-contain"
                  />
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className="border px-1.5 py-0.5 font-pixel-8 text-[9px]"
                    style={{
                      borderColor: rankStyle.border,
                      backgroundColor: rankStyle.bg,
                      color: rankStyle.text,
                    }}
                  >
                    {rankStyle.medal}
                  </span>
                  <span className="truncate text-sm font-bold text-[#FFF8E7]">
                    {selectedEntry.playerName}
                  </span>
                  {isMine && (
                    <span className="border border-[#B5CF6A] bg-[#1E3A2A] px-1 font-pixel-8 text-[9px] text-[#E8F5B8]">
                      {isEn ? 'YOU' : '我'}
                    </span>
                  )}
                  {isHighlighted && (
                    <span className="border border-[#FFD166] bg-[#6B3320] px-1 font-pixel-8 text-[9px] text-[#FFD166]">
                      {isEn ? 'THIS RUN' : '本局'}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 font-pixel-8 text-[9px] text-[#B8946A]">
                  <span style={{ color: hero.accentHex }}>
                    {isEn ? hero.nameEn : hero.name}
                  </span>
                  <span>·</span>
                  <span style={{ color: rarityMeta.textHex }}>
                    {weaponLabel}
                  </span>
                  <span>Lv.{selectedEntry.heroLevel}</span>
                </div>
              </div>
            </div>

            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center border-2 bg-[#2A1A14] font-pixel-12 text-base font-bold"
              style={{
                borderColor: getGradeColor(selectedEntry.grade),
                color: getGradeColor(selectedEntry.grade),
              }}
            >
              {selectedEntry.grade}
            </span>
          </div>

          {/* Score Breakdown Card */}
          <div className="border border-[#5A3D30] bg-[#1D2720]/90 p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                {isEn ? 'FINAL SCORE' : '最终总分'}
              </span>
              <span className="font-pixel-12 text-lg text-[#FFD166]">
                {selectedEntry.finalScore.toLocaleString()}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between font-pixel-8 text-[9px] text-[#B5CF6A]">
              <span>
                {isEn ? 'Realtime' : '实时战斗'}{' '}
                {selectedEntry.realtimeScore.toLocaleString()}
              </span>
              <span>
                + {isEn ? 'AI Bonus' : 'AI 加分'}{' '}
                {selectedEntry.settlementBonus.toLocaleString()}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-[#3B2621] pt-2 text-center font-pixel-8 text-[9px]">
              <div className="border border-[#3B2621] bg-[#141A16] py-1">
                <div className="text-[#9E8060]">
                  {isEndless
                    ? isEn
                      ? 'WAVE'
                      : '波次'
                    : isEn
                      ? 'FLOOR'
                      : '层数'}
                </div>
                <div className="mt-0.5 text-[11px] text-[#FFF1B8]">
                  {isEndless
                    ? `W${selectedEntry.maxFloor}`
                    : `L${selectedEntry.maxFloor}`}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16] py-1">
                <div className="text-[#9E8060]">{isEn ? 'KILLS' : '击杀'}</div>
                <div className="mt-0.5 text-[11px] text-[#FFF1B8]">
                  {selectedEntry.kills}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16] py-1">
                <div className="text-[#9E8060]">{isEn ? 'TIME' : '用时'}</div>
                <div className="mt-0.5 text-[11px] text-[#FFF1B8]">
                  {formatDuration(selectedEntry.durationSec)}
                </div>
              </div>
            </div>
          </div>

          {/* Mode-Specific Block: Topic Title OR ADHD Mind-Drift Trail */}
          {isEndless ? (
            <div className="border border-[#5A3D30] bg-[#1A2422] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-pixel-8 text-[9px] text-[#FFD166]">
                  {isEn ? '⚡ ADHD MIND TRAIL' : '⚡ 思维漫游路线'}
                </span>
                <div className="flex items-center gap-1.5 font-pixel-8 text-[9px]">
                  {selectedEntry.adhdMaxDrift !== undefined && (
                    <span className="border border-[#86E0B8]/60 bg-[#1B3830] px-1.5 py-0.5 text-[#A7F3D0]">
                      {isEn
                        ? `Drift ${selectedEntry.adhdMaxDrift}%`
                        : `跨度 ${selectedEntry.adhdMaxDrift}%`}
                    </span>
                  )}
                  {selectedEntry.adhdDomainsCount !== undefined &&
                    selectedEntry.adhdDomainsCount > 0 && (
                      <span className="border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5 text-[#DFC9A4]">
                        {isEn
                          ? `${selectedEntry.adhdDomainsCount} Domains`
                          : `${selectedEntry.adhdDomainsCount} 领域`}
                      </span>
                    )}
                </div>
              </div>

              {seedWord && (
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[#FFF8E7]">
                  <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                    {isEn ? 'SEED:' : '起点词'}
                  </span>
                  <span className="border border-[#FFD166]/70 bg-[#3E2A20] px-2 py-0.5 text-xs text-[#FFD166]">
                    {seedEmoji} {seedWord}
                  </span>
                </div>
              )}

              {adhdRoute.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {adhdRoute.map((node, i) => (
                    <React.Fragment key={`${node}-${i}`}>
                      <span
                        className={`border px-1.5 py-0.5 text-[11px] ${
                          i === 0
                            ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                            : i === adhdRoute.length - 1
                              ? 'border-[#B5CF6A] bg-[#213B28] text-[#E8F5B8]'
                              : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4]'
                        }`}
                      >
                        {node}
                      </span>
                      {i < adhdRoute.length - 1 && (
                        <span className="font-pixel-8 text-[9px] text-[#8A6244]">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              ) : selectedEntry.topQuote ? (
                <div className="mt-1.5 text-xs text-[#DFC9A4]">
                  {selectedEntry.topQuote}
                </div>
              ) : (
                <div className="mt-1.5 text-[11px] text-[#8A755E]">
                  {isEn
                    ? 'Legacy record (route not recorded).'
                    : '早期历史战绩，未记录详细思维节点。'}
                </div>
              )}
            </div>
          ) : (
            <div className="border border-[#5A3D30] bg-[#1D2720]/80 px-2.5 py-2">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                  {isEn ? '⚔ DEBATE TOPIC' : '⚔ 辩论议题'}
                </span>
                {topicObj && (
                  <span className="border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#DFC9A4]">
                    {isEn ? topicObj.categoryEn : topicObj.categoryZh}
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs font-bold text-[#FFF1B8]">
                {topicObj?.emoji ? `${topicObj.emoji} ` : ''}
                {displayTopicTitle}
              </div>
            </div>
          )}

          {/* Top Highlights / Quotes */}
          <div className="space-y-1.5">
            <div className="font-pixel-8 text-[9px] text-[#FFD166]">
              {isEn ? '✦ GOLDEN QUOTES' : '✦ 本局高光金句'}
            </div>
            {highlights.length > 0 ? (
              <div className="space-y-1.5">
                {highlights.map((h, i) => {
                  const badge = h.wowType ? WOW_BADGE_MAP[h.wowType] : null;
                  return (
                    <div
                      key={`${h.text}-${i}`}
                      className="border border-[#4A3226] bg-[#211A15] px-2.5 py-1.5"
                    >
                      <div className="flex items-start gap-1.5">
                        {badge && (
                          <span
                            className="mt-0.5 shrink-0 border px-1 py-0.5 font-pixel-8 text-[8px]"
                            style={{
                              borderColor: badge.color,
                              backgroundColor: badge.bg,
                              color: badge.color,
                            }}
                          >
                            {isEn ? badge.en : badge.zh}
                          </span>
                        )}
                        <p className="text-xs leading-snug text-[#FFF3D1]">
                          「{h.text}」
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="border border-[#3B2621] bg-[#171C18] px-2.5 py-2 text-[11px] text-[#8A755E]">
                {isEn
                  ? 'No golden quotes archived for this run.'
                  : '本局未收录高光金句。'}
              </div>
            )}
          </div>

          {/* AI Comment */}
          {selectedEntry.aiComment && (
            <div className="border border-[#3B523E] bg-[#19281E] px-2.5 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                {isEn ? '🌿 CANOPY SPIRIT COMMENT' : '🌿 树灵评语'}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#E8F5B8]">
                {selectedEntry.aiComment}
              </p>
            </div>
          )}
        </div>

        {/* Bottom Sticky Challenge CTA */}
        {canChallenge && (
          <div className="border-t-2 border-[#3B2621] bg-[#1B251E] p-2.5">
            <button
              type="button"
              onClick={handleChallengeSelected}
              className="w-full cursor-pointer border-2 border-[#FFD166] bg-[#6B3B1E] px-3 py-2 text-xs font-bold text-[#FFF8E7] transition-colors hover:bg-[#844B27] active:translate-y-px"
              style={{ boxShadow: '0 3px 0 #2A1A14' }}
            >
              {isEndless
                ? seedWord
                  ? isEn
                    ? `⚔ Challenge "${seedWord}" (${selectedEntry.finalScore.toLocaleString()})`
                    : `⚔ 用「${seedWord}」挑战 · 冲击 ${selectedEntry.finalScore.toLocaleString()} 分`
                  : isEn
                    ? `⚔ Challenge ADHD Board`
                    : `⚔ 发起 ADHD 挑战 · 冲击 ${selectedEntry.finalScore.toLocaleString()} 分`
                : isEn
                  ? `⚔ Challenge Topic (${selectedEntry.finalScore.toLocaleString()})`
                  : `⚔ 挑战此议题 · 冲击 ${selectedEntry.finalScore.toLocaleString()} 分`}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`flex flex-col border-2 border-[#8A6244] bg-[#1B251E]/98 ${
        inModal ? 'h-full min-h-0 p-3' : 'p-3'
      }`}
      style={{
        boxShadow: 'inset 0 0 0 1px #3B2621, 5px 5px 0 #1A110D',
      }}
    >
      {/* Header Row */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-[#3B2621] pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
            {isEn ? '🏆 LEADERBOARDS' : '🏆 言灵荣耀榜'}
          </span>
          <h2 className="text-sm font-bold text-[#FFF1B8]">
            {isEn ? currentBoard.labelEn : currentBoard.labelZh}
          </h2>
          <span
            className={`border px-1.5 py-0.5 font-pixel-8 text-[9px] ${
              storageMode === 'postgres'
                ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#E8F5B8]'
                : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
            }`}
          >
            {storageMode === 'postgres'
              ? isEn
                ? '☁ Cloud'
                : '☁ 云端榜单'
              : isEn
                ? '💾 Local'
                : '💾 本地榜单'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-1 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#B5CF6A] hover:text-[#FFF8E7] disabled:opacity-60"
          >
            {loading ? '...' : isEn ? '↻ Refresh' : '↻ 刷新'}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close leaderboard' : '关闭排行榜'}
              className="cursor-pointer border border-[#8A6244] bg-[#2A1A14] px-2.5 py-1 font-pixel-8 text-[10px] text-[#FFD166] hover:border-[#FFD166] hover:bg-[#3E2A20]"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Compact Two-Part Board Switcher (0 vertical bloat for 12 topics) */}
      {!compact && (
        <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 border-b border-[#2F3F33] pb-2">
          <button
            type="button"
            onClick={() => setSelectedKey(ENDLESS_BOARD_KEY)}
            className={`flex cursor-pointer items-center gap-1.5 border-2 px-2.5 py-1 text-xs transition-colors ${
              isEndless
                ? 'border-[#FFD166] bg-[#3E2A20] font-bold text-[#FFD166]'
                : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
            }`}
          >
            <span>{isEn ? '⚡ ADHD Drift' : '⚡ ADHD 漫游榜'}</span>
            {endlessLocalCount > 0 && (
              <span className="border border-[#5A3D30] bg-[#1F2A22] px-1 font-pixel-8 text-[9px] text-[#B5CF6A]">
                {endlessLocalCount}
              </span>
            )}
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isEndless) setSelectedKey(lastTopicKey);
              }}
              className={`shrink-0 cursor-pointer border-2 px-2.5 py-1 text-xs transition-colors ${
                !isEndless
                  ? 'border-[#B5CF6A] bg-[#25442C] font-bold text-[#FFF8E7]'
                  : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
              }`}
            >
              {isEn ? '⚔ Topics (12)' : '⚔ 精选议题榜'}
            </button>

            <select
              aria-label={isEn ? 'Select official debate topic' : '选择官方精选议题榜'}
              value={!isEndless && currentBoard.kind === 'topic' ? selectedKey : lastTopicKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="min-w-[180px] flex-1 cursor-pointer border-2 border-[#5A3D30] bg-[#141A16] px-2 py-1 text-xs text-[#FFF1B8] outline-none hover:border-[#B5CF6A] focus:border-[#FFD166]"
            >
              {topicBoards.map((board) => {
                const cnt = (localLeaderboards[board.key] ?? []).length;
                const label = isEn
                  ? `${board.emoji ?? '⚔'} [${board.categoryEn ?? ''}] ${board.shortEn}`
                  : `${board.emoji ?? '⚔'} [${board.categoryZh ?? ''}] ${board.shortZh}`;
                return (
                  <option key={board.key} value={board.key}>
                    {cnt > 0 ? `${label} (${cnt})` : label}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      )}

      {/* Main Split View: Left Scrollable Top-20 List + Right Detail & Challenge Dossier */}
      <div
        className={`mt-2.5 grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-[minmax(0,1fr)_340px] ${
          inModal ? 'overflow-hidden' : ''
        }`}
      >
        {/* Left: Rank List */}
        <div
          className={`flex min-h-0 flex-col gap-1.5 overflow-y-auto pr-0.5 ${
            mobileDetailOpen ? 'hidden md:flex' : 'flex'
          } ${inModal ? '' : 'max-h-[460px]'}`}
        >
          {mergedEntries.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center border-2 border-[#3B2621] bg-[#141A16]/90 px-4 py-8 text-center">
              <div className="text-sm text-[#FFD166]">
                {isEn
                  ? 'No chronicles recorded on this board yet.'
                  : '该榜单尚未留下战绩，快去拿下首位榜首！'}
              </div>
              <p className="mt-1 text-xs text-[#B8946A]">
                {isEn
                  ? 'Finish any run to publish your score, golden quotes, and trail.'
                  : '完成一局即可自动登榜，点击任意名次可查看详情并发起挑战。'}
              </p>
            </div>
          ) : (
            mergedEntries.map((entry, idx) => {
              const rank = idx + 1;
              const rankStyle = getRankStyle(rank);
              const hero = HERO_CONFIGS[entry.heroId] ?? HERO_CONFIGS.acorn_knight;
              const weaponDef =
                getWeaponDef(entry.finalWeaponId as WeaponId) ??
                getWeaponDef(getStarterWeaponId(entry.heroId));
              const rarityMeta = WEAPON_RARITY_META[weaponDef.rarity];
              const isSelected = selectedEntry?.id === entry.id;
              const isHighlighted =
                Boolean(highlightRunId) && entry.id === highlightRunId;
              const isMine = entry.guestId === guestId;
              const rowSnippet = isEndless
                ? entry.seedWord
                  ? `${resolveAdhdSeedEmoji(entry.seedWord)} ${entry.seedWord}${
                      entry.adhdMaxDrift !== undefined
                        ? ` · 跨度 ${entry.adhdMaxDrift}%`
                        : ''
                    }`
                  : entry.topQuote
                : entry.highlights?.[0]?.text || entry.topQuote;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handlePickRow(entry.id)}
                  className={`w-full cursor-pointer border-2 px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[#FFD166] bg-[#36261C]'
                      : isHighlighted
                        ? 'border-[#B5CF6A] bg-[#213325]'
                        : 'border-[#3B2621] bg-[#141A16]/92 hover:border-[#6B4A35] hover:bg-[#1B221D]'
                  }`}
                  style={
                    isSelected
                      ? { boxShadow: 'inset 0 0 0 1px #FFF1B8' }
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-flex min-w-[44px] shrink-0 items-center justify-center border px-1.5 py-0.5 font-pixel-8 text-[10px]"
                        style={{
                          borderColor: rankStyle.border,
                          backgroundColor: rankStyle.bg,
                          color: rankStyle.text,
                        }}
                      >
                        {rankStyle.medal}
                      </span>

                      <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#5A3D30] bg-[#1F2A22]">
                        <img
                          src={`/assets/heroes/${entry.heroId}_idle0.png`}
                          alt={hero.name}
                          width={24}
                          height={24}
                          className="pixel-art"
                        />
                      </div>

                      <div
                        className="hidden h-7 w-7 shrink-0 items-center justify-center border bg-[#1F2A22] sm:flex"
                        style={{ borderColor: rarityMeta.borderHex }}
                      >
                        <img
                          src={weaponDef.iconPath}
                          alt={isEn ? weaponDef.nameEn : weaponDef.nameZh}
                          width={18}
                          height={18}
                          className="pixel-art object-contain"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-[#FFF8E7] sm:text-sm">
                            {entry.playerName}
                          </span>
                          {isMine && (
                            <span className="shrink-0 border border-[#B5CF6A] bg-[#1E3A2A] px-1 font-pixel-8 text-[8px] text-[#E8F5B8]">
                              {isEn ? 'YOU' : '我'}
                            </span>
                          )}
                          {isHighlighted && (
                            <span className="shrink-0 border border-[#FFD166] bg-[#6B3320] px-1 font-pixel-8 text-[8px] text-[#FFD166]">
                              {isEn ? 'RUN' : '本局'}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate font-pixel-8 text-[9px] text-[#B8946A]">
                          <span>
                            {isEndless ? `W${entry.maxFloor}` : `L${entry.maxFloor}`}
                          </span>
                          <span>·</span>
                          <span>{formatDuration(entry.durationSec)}</span>
                          {rowSnippet && (
                            <>
                              <span>·</span>
                              <span className="truncate text-[#DFC9A4]">
                                {rowSnippet}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <div className="font-pixel-12 text-sm text-[#FFD166]">
                          {entry.finalScore.toLocaleString()}
                        </div>
                      </div>
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center border bg-[#2A1A14] text-xs font-bold"
                        style={{
                          borderColor: getGradeColor(entry.grade),
                          color: getGradeColor(entry.grade),
                        }}
                      >
                        {entry.grade}
                      </span>
                      <span
                        className={`font-pixel-8 text-[10px] ${
                          isSelected ? 'text-[#FFD166]' : 'text-[#5A3D30]'
                        }`}
                      >
                        ▶
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Detail & Challenge Dossier */}
        <div
          className={`min-h-0 flex-col ${
            mobileDetailOpen ? 'flex' : 'hidden md:flex'
          }`}
        >
          {renderDetailPane()}
        </div>
      </div>
    </div>
  );
}

export function LeaderboardModal({
  open,
  onClose,
  initialBoardKey = ENDLESS_BOARD_KEY,
  highlightRunId,
  isEn = false,
  onChallenge,
}: LeaderboardModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'VoxSpire Leaderboards' : '言灵荣耀排行榜'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A0F0C]/80 p-3 backdrop-blur-[1px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(86vh,680px)] w-full max-w-[960px] flex-col overflow-hidden">
        <LeaderboardPanel
          initialBoardKey={initialBoardKey}
          highlightRunId={highlightRunId}
          isEn={isEn}
          onChallenge={onChallenge}
          onClose={onClose}
          inModal
        />
      </div>
    </div>
  );
}

export default LeaderboardPanel;
