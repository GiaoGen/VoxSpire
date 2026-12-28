'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { HERO_CONFIGS } from '@/config/characters';
import {
  ENDLESS_BOARD_KEY,
  LEADERBOARD_BOARDS,
  MAX_LEADERBOARD_ENTRIES,
  getBoardSpec,
  mergeLeaderboardEntries,
} from '@/config/leaderboard';
import {
  WEAPON_RARITY_META,
  getStarterWeaponId,
  getWeaponDef,
} from '@/config/weapons';
import type {
  LeaderboardEntry,
  LeaderboardStorageMode,
  WeaponId,
} from '@/game/core/types';
import { useMetaStore } from '@/store/useMetaStore';

export interface LeaderboardPanelProps {
  initialBoardKey?: string;
  highlightRunId?: string;
  compact?: boolean;
  isEn?: boolean;
  onSelectTopicToPlay?: (topicId: string) => void;
}

interface LeaderboardApiResponse {
  ok?: boolean;
  storage?: LeaderboardStorageMode;
  boardKey?: string;
  entries?: LeaderboardEntry[];
}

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

export default function LeaderboardPanel({
  initialBoardKey = ENDLESS_BOARD_KEY,
  highlightRunId,
  compact = false,
  isEn = false,
  onSelectTopicToPlay,
}: LeaderboardPanelProps) {
  const localLeaderboards = useMetaStore((s) => s.leaderboards);
  const guestId = useMetaStore((s) => s.guestId);

  const [selection, setSelection] = useState<{ base: string; active: string }>({
    base: initialBoardKey,
    active: initialBoardKey,
  });
  const selectedKey =
    selection.base === initialBoardKey ? selection.active : initialBoardKey;
  const setSelectedKey = useCallback(
    (nextKey: string) => {
      setSelection({ base: initialBoardKey, active: nextKey });
    },
    [initialBoardKey]
  );

  const [cloudEntries, setCloudEntries] = useState<LeaderboardEntry[]>([]);
  const [storageMode, setStorageMode] =
    useState<LeaderboardStorageMode>('local');
  const [expanded, setExpanded] = useState(!compact);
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

  const visibleEntries = useMemo(
    () => (expanded ? mergedEntries : mergedEntries.slice(0, 5)),
    [expanded, mergedEntries]
  );

  const currentBoard = getBoardSpec(selectedKey);
  const isEndless = selectedKey === ENDLESS_BOARD_KEY;

  return (
    <div
      className="border-2 border-[#8A6244] bg-[#1F2A22]/96 p-3"
      style={{
        boxShadow: 'inset 0 0 0 1px #3B2621, 4px 4px 0 #2A1A14',
      }}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3B2621] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
            {isEn ? '🏆 LEADERBOARDS' : '🏆 言灵荣耀榜'}
          </span>
          <h2 className="text-sm text-[#FFF1B8]">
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
                ? '☁ Cloud Postgres'
                : '☁ 云端榜单'
              : isEn
                ? '💾 Local Board'
                : '💾 本地榜单'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {currentBoard.topicId && onSelectTopicToPlay && (
            <button
              type="button"
              onClick={() => onSelectTopicToPlay(currentBoard.topicId!)}
              className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-1 font-pixel-8 text-[10px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
            >
              {isEn ? '⚔ Challenge Topic' : '⚔ 挑战此题'}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-1 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#B5CF6A] hover:text-[#FFF8E7] disabled:opacity-60"
          >
            {loading ? '...' : isEn ? '↻ Refresh' : '↻ 刷新'}
          </button>
        </div>
      </div>

      {/* Board Switcher Tabs: Endless Global + 6 Topics + Custom */}
      {!compact && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {LEADERBOARD_BOARDS.map((board) => {
            const active = board.key === selectedKey;
            const localCount = (localLeaderboards[board.key] ?? []).length;
            return (
              <button
                key={board.key}
                type="button"
                onClick={() => setSelectedKey(board.key)}
                className={`flex cursor-pointer items-center gap-1.5 border-2 px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? board.kind === 'endless'
                      ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                      : 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                    : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244] hover:text-[#FFF1B8]'
                }`}
              >
                <span>{isEn ? board.shortEn : board.labelZh}</span>
                {localCount > 0 && (
                  <span className="border border-[#5A3D30] bg-[#1F2A22] px-1 font-pixel-8 text-[9px] text-[#B5CF6A]">
                    {localCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Entries Table */}
      <div className="mt-3 flex flex-col gap-1.5">
        {visibleEntries.length === 0 ? (
          <div className="border-2 border-[#3B2621] bg-[#141A16]/90 px-4 py-6 text-center">
            <div className="text-sm text-[#FFD166]">
              {isEn
                ? 'No chronicles recorded on this board yet.'
                : '该榜单虚位以待，尚未留下战绩！'}
            </div>
            <p className="mt-1 text-xs text-[#B8946A]">
              {isEn
                ? 'Complete a run to claim the #1 spot on the canopy chronicle.'
                : '完成一局冲分即可自动登榜，成为本榜首位传奇榜首。'}
            </p>
          </div>
        ) : (
          visibleEntries.map((entry, idx) => {
            const rank = idx + 1;
            const rankStyle = getRankStyle(rank);
            const hero = HERO_CONFIGS[entry.heroId] ?? HERO_CONFIGS.acorn_knight;
            const weaponDef =
              getWeaponDef(entry.finalWeaponId as WeaponId) ??
              getWeaponDef(getStarterWeaponId(entry.heroId));
            const weaponLabel = isEn ? weaponDef.nameEn : weaponDef.nameZh;
            const rarityMeta = WEAPON_RARITY_META[weaponDef.rarity];
            const isHighlighted =
              Boolean(highlightRunId) && entry.id === highlightRunId;
            const isMine = entry.guestId === guestId;

            return (
              <div
                key={entry.id}
                className={`border-2 px-2.5 py-2 transition-colors ${
                  isHighlighted
                    ? 'border-[#FFD166] bg-[#3E2A20]/95'
                    : 'border-[#3B2621] bg-[#141A16]/92 hover:border-[#5A3D30]'
                }`}
                style={
                  isHighlighted
                    ? { boxShadow: 'inset 0 0 0 1px #FFF1B8' }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Left: Rank + Hero/Weapon Icons + Player Name */}
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-flex min-w-[46px] shrink-0 items-center justify-center border px-1.5 py-0.5 font-pixel-8 text-[10px]"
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
                        width={26}
                        height={26}
                        className="pixel-art"
                      />
                    </div>

                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center border bg-[#1F2A22]"
                      style={{ borderColor: rarityMeta.borderHex }}
                      title={weaponLabel}
                    >
                      <img
                        src={weaponDef.iconPath}
                        alt={weaponLabel}
                        width={22}
                        height={22}
                        className="pixel-art object-contain"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs text-[#FFF8E7] sm:text-sm">
                          {entry.playerName}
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
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-pixel-8 text-[9px] text-[#B8946A]">
                        <span style={{ color: hero.accentHex }}>
                          {isEn ? hero.nameEn : hero.name}
                        </span>
                        <span style={{ color: rarityMeta.textHex }}>
                          {weaponLabel}
                        </span>
                        <span>Lv.{entry.heroLevel}</span>
                        <span>
                          {isEndless
                            ? `Wave ${entry.maxFloor}`
                            : `L${entry.maxFloor}`}
                        </span>
                        <span>击杀 {entry.kills}</span>
                        <span>{formatDuration(entry.durationSec)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Score + Breakdown + Grade */}
                  <div className="flex shrink-0 items-center gap-2.5">
                    <div className="text-right">
                      <div className="font-pixel-12 text-sm text-[#FFD166] sm:text-base">
                        {entry.finalScore.toLocaleString()}
                      </div>
                      <div className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                        {entry.realtimeScore.toLocaleString()} +{' '}
                        {entry.settlementBonus.toLocaleString()}
                      </div>
                    </div>
                    <span
                      className="inline-flex h-7 w-7 items-center justify-center border-2 bg-[#2A1A14] text-sm font-bold"
                      style={{
                        borderColor: getGradeColor(entry.grade),
                        color: getGradeColor(entry.grade),
                      }}
                    >
                      {entry.grade}
                    </span>
                  </div>
                </div>

                {entry.topQuote && (
                  <div className="mt-1.5 border-t border-[#2A1A14] pt-1 text-[11px] text-[#DFC9A4]">
                    「{entry.topQuote}」
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Compact Expand Toggle */}
      {compact && mergedEntries.length > 5 && (
        <div className="mt-2 text-center">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="cursor-pointer border border-[#5A3D30] bg-[#141A16] px-3 py-1 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
          >
            {expanded
              ? isEn
                ? 'Show Top 5'
                : '收起至前 5 名'
              : isEn
                ? `Show All Top ${mergedEntries.length}`
                : `展开全部前 ${mergedEntries.length} 名`}
          </button>
        </div>
      )}
    </div>
  );
}
