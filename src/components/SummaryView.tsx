'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { evaluateRunContentSummary } from '@/combat-math/contentValue';
import LeaderboardPanel from '@/components/LeaderboardPanel';
import { WOW_REWARD_MAP } from '@/config/cards';
import { HERO_CONFIGS } from '@/config/characters';
import {
  getBoardKeyForRun,
  getBoardSpec,
  sanitizeTopQuote,
} from '@/config/leaderboard';
import {
  computeMetaCoinsReward,
  computeSettlementBonus,
} from '@/config/progression';
import {
  WEAPON_RARITY_META,
  getStarterWeaponId,
  getWeaponDef,
} from '@/config/weapons';
import type {
  LeaderboardEntry,
  LeaderboardStorageMode,
  RunResultPayload,
  SummaryApiResponse,
  WeaponId,
  WowHighlightItem,
} from '@/game/core/types';
import { useMetaStore } from '@/store/useMetaStore';
import { downloadPosterPng } from '@/utils/exportPoster';

export interface SummaryViewProps {
  result: RunResultPayload;
  onClimbAgain: () => void;
  onReturnLobby: () => void;
}

interface SummaryApiEnvelope {
  ok?: boolean;
  source?: 'llm' | 'fallback';
  data?: SummaryApiResponse;
}

interface GradeStyleSpec {
  borderHex: string;
  bgHex: string;
  textHex: string;
  innerHex: string;
  labelZh: string;
  labelEn: string;
}

const GRADE_STYLES: Record<SummaryApiResponse['grade'], GradeStyleSpec> = {
  S: {
    borderHex: '#FFD166',
    bgHex: '#3E2A20',
    textHex: '#FFD166',
    innerHex: '#FFF1B8',
    labelZh: '传世言灵',
    labelEn: 'LEGENDARY VOICE',
  },
  A: {
    borderHex: '#B5CF6A',
    bgHex: '#1E3A2A',
    textHex: '#B5CF6A',
    innerHex: '#E8F5B8',
    labelZh: '林冠妙语',
    labelEn: 'CANOPY ORATOR',
  },
  B: {
    borderHex: '#A9D8EC',
    bgHex: '#253C4F',
    textHex: '#A9D8EC',
    innerHex: '#E4F6FA',
    labelZh: '清风论道',
    labelEn: 'BREEZE SPEAKER',
  },
  C: {
    borderHex: '#DFC9A4',
    bgHex: '#3B2621',
    textHex: '#F4E6CC',
    innerHex: '#DFC9A4',
    labelZh: '初探言林',
    labelEn: 'FOREST INITIATE',
  },
};

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function trimUtterancesForApi(
  utterances: ReadonlyArray<{ id: string; text: string }>
): Array<{ id: string; text: string }> {
  const out: Array<{ id: string; text: string }> = [];
  let charBudget = 2800;
  for (let i = 0; i < utterances.length; i++) {
    const item = utterances[i];
    const clean = item.text.trim().slice(0, 300);
    if (!clean) continue;
    if (clean.length > charBudget) break;
    out.push({ id: item.id, text: clean });
    charBudget -= clean.length;
    if (out.length >= 25) break;
  }
  return out;
}

function computeLocalFallbackSummary(
  result: RunResultPayload
): SummaryApiResponse {
  const localContent = evaluateRunContentSummary(result.utterances, {
    locale: result.locale,
    mode: result.mode,
    topic: result.topicTitle,
    wowCount: result.wowCount,
    defenseBreaks: result.defenseBreaks,
    avgNoveltyRatio: result.avgNoveltyRatio,
  });
  const combinedValuation =
    (result.avgContentQuality ?? 0) > 0
      ? Math.round(
          localContent.contentValuationScore * 0.65 +
            (result.avgContentQuality ?? 0) * 0.35
        )
      : localContent.contentValuationScore;

  const gradeMetric =
    result.kills * 0.45 +
    result.avgNoveltyRatio * 30 +
    combinedValuation * 0.45 +
    result.wowCount * 12 +
    result.defenseBreaks * 6 +
    result.maxFloor * 6 +
    (result.mode === 'topic' && result.victory ? 18 : 0);

  const grade: SummaryApiResponse['grade'] =
    gradeMetric >= 98
      ? 'S'
      : gradeMetric >= 68
        ? 'A'
        : gradeMetric >= 40
          ? 'B'
          : 'C';

  const validUtteranceCount =
    (result.validUtteranceCount ?? 0) > 0
      ? (result.validUtteranceCount ?? 0)
      : result.utterances.length;

  const settlementBonusPoints = computeSettlementBonus({
    grade,
    contentValuationScore: combinedValuation,
    validUtteranceCount,
  });

  const finalScore = (result.realtimeScore ?? 0) + settlementBonusPoints;
  const isEn = result.locale === 'en-US';
  let comment: string;
  if (isEn) {
    switch (grade) {
      case 'S':
        comment = `S-rank with ${finalScore.toLocaleString()} pts! Razor-sharp rhetoric and unforgettable lines!`;
        break;
      case 'A':
        comment = `A-rank with ${finalScore.toLocaleString()} pts! Strong momentum and crisp counter-arguments.`;
        break;
      case 'B':
        comment = `B-rank with ${finalScore.toLocaleString()} pts! Add vivid analogies to spark even bigger bonuses.`;
        break;
      default:
        comment = `C-rank with ${finalScore.toLocaleString()} pts! Speak fuller ideas to boost your content score!`;
        break;
    }
  } else {
    switch (grade) {
      case 'S':
        comment = `S 级斩获 ${finalScore.toLocaleString()} 分！金句频出、逻辑锋利，整座密林为你回响！`;
        break;
      case 'A':
        comment = `A 级拿下 ${finalScore.toLocaleString()} 分！观点鲜明且破防果断，距离传世评阶一步之遥！`;
        break;
      case 'B':
        comment = `B 级获得 ${finalScore.toLocaleString()} 分！多用类比与具体细节就能引爆更高内容加分！`;
        break;
      default:
        comment = `C 级收获 ${finalScore.toLocaleString()} 分！试着把句子说得更完整丰富，总分会立刻翻倍！`;
        break;
    }
  }

  const highlightIds: string[] = [];
  if (result.wowHighlights.length > 0) {
    const sorted = [...result.wowHighlights].sort((a, b) => b.score - a.score);
    for (let i = 0; i < Math.min(3, sorted.length); i++) {
      highlightIds.push(sorted[i].id);
    }
  } else if (result.utterances.length > 0) {
    const sorted = [...result.utterances].sort(
      (a, b) => b.text.length - a.text.length
    );
    for (let i = 0; i < Math.min(3, sorted.length); i++) {
      highlightIds.push(sorted[i].id);
    }
  }

  return {
    grade,
    comment: comment.slice(0, 80),
    highlightIds,
    contentValuationScore: combinedValuation,
    dimensions: localContent.dimensions,
    bonusReason: localContent.bonusReason,
    settlementBonusPoints,
  };
}

interface QuoteDisplayItem {
  id: string;
  isWow: boolean;
  wowType?: WowHighlightItem['wowType'];
  quoteText: string;
  score?: number;
}

function selectQuoteCards(
  result: RunResultPayload,
  summary: SummaryApiResponse
): QuoteDisplayItem[] {
  const wowById = new Map<string, WowHighlightItem>();
  for (const item of result.wowHighlights) {
    wowById.set(item.id, item);
  }
  const uttById = new Map<string, { id: string; text: string }>();
  for (const u of result.utterances) {
    uttById.set(u.id, u);
  }

  const picked: QuoteDisplayItem[] = [];
  const seen = new Set<string>();

  // 1. Prioritize summary.highlightIds matched against wowHighlights
  for (const id of summary.highlightIds) {
    if (picked.length >= 3) break;
    const wow = wowById.get(id);
    if (wow && !seen.has(wow.id)) {
      seen.add(wow.id);
      picked.push({
        id: wow.id,
        isWow: true,
        wowType: wow.wowType,
        quoteText: wow.quoteSnippet || wow.fullText,
        score: wow.score,
      });
    }
  }

  // 2. Fill remaining slots with top-scoring wowHighlights
  if (picked.length < 3 && result.wowHighlights.length > 0) {
    const sortedWows = [...result.wowHighlights].sort(
      (a, b) => b.score - a.score
    );
    for (const wow of sortedWows) {
      if (picked.length >= 3) break;
      if (seen.has(wow.id)) continue;
      seen.add(wow.id);
      picked.push({
        id: wow.id,
        isWow: true,
        wowType: wow.wowType,
        quoteText: wow.quoteSnippet || wow.fullText,
        score: wow.score,
      });
    }
  }

  // 3. Fallback when no Wow triggered: highlightIds in utterances, then longest utterances
  if (picked.length === 0 && result.utterances.length > 0) {
    for (const id of summary.highlightIds) {
      if (picked.length >= 3) break;
      const utt = uttById.get(id);
      if (utt && utt.text.trim() && !seen.has(utt.id)) {
        seen.add(utt.id);
        picked.push({
          id: utt.id,
          isWow: false,
          quoteText: utt.text.trim(),
        });
      }
    }

    if (picked.length === 0) {
      const sortedUtt = [...result.utterances]
        .filter((u) => u.text.trim().length > 0)
        .sort((a, b) => b.text.length - a.text.length);
      for (const utt of sortedUtt.slice(0, 3)) {
        picked.push({
          id: utt.id,
          isWow: false,
          quoteText: utt.text.trim(),
        });
      }
    }
  }

  return picked;
}

export default function SummaryView({
  result,
  onClimbAgain,
  onReturnLobby,
}: SummaryViewProps) {
  const localFallback = useMemo(
    () => computeLocalFallbackSummary(result),
    [result]
  );

  const [apiSummary, setApiSummary] = useState<SummaryApiResponse | null>(null);
  const [summarySource, setSummarySource] = useState<
    'loading' | 'llm' | 'fallback'
  >('loading');
  const [posterState, setPosterState] = useState<
    'idle' | 'exporting' | 'done' | 'error'
  >('idle');

  const storedPlayerName = useMetaStore((s) => s.playerName);
  const guestId = useMetaStore((s) => s.guestId);
  const setPlayerName = useMetaStore((s) => s.setPlayerName);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [boardRankInfo, setBoardRankInfo] = useState<{
    rank: number;
    isNewRecord: boolean;
    metaCoinsAwarded: number;
    storage: LeaderboardStorageMode;
  } | null>(null);
  const submittedRunKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const fetchSummary = async () => {
      setSummarySource('loading');
      setApiSummary(null);

      try {
        const byok = useMetaStore.getState().settings.byok;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (byok?.apiKey?.trim()) {
          headers['x-ai-api-key'] = byok.apiKey.trim();
        }
        if (byok?.baseUrl?.trim()) {
          headers['x-ai-base-url'] = byok.baseUrl.trim();
        }
        if (byok?.llmModelSmart?.trim()) {
          headers['x-llm-model-smart'] = byok.llmModelSmart.trim();
        }
        if (byok?.llmModelFast?.trim()) {
          headers['x-llm-model-fast'] = byok.llmModelFast.trim();
        }

        const payload = {
          mode: result.mode,
          locale: result.locale,
          heroId: result.heroId,
          victory: result.victory,
          maxFloor: Math.max(1, Math.min(99, Math.floor(result.maxFloor || 1))),
          altitudeMeters: Math.max(0, result.altitudeMeters || 0),
          realtimeScore: Math.max(0, Math.floor(result.realtimeScore || 0)),
          validUtteranceCount: Math.max(
            0,
            Math.floor(result.validUtteranceCount || result.utterances.length)
          ),
          avgContentQuality: Math.max(
            0,
            Math.min(100, Math.round(result.avgContentQuality || 0))
          ),
          topicTitle: (result.topicTitle || '').slice(0, 120),
          kills: Math.max(0, Math.floor(result.kills || 0)),
          defenseBreaks: Math.max(0, Math.floor(result.defenseBreaks || 0)),
          wowCount: Math.max(0, Math.floor(result.wowCount || 0)),
          avgNoveltyRatio: Math.max(0, Math.min(1, result.avgNoveltyRatio || 0)),
          wowHighlights: result.wowHighlights.slice(0, 15).map((w, idx) => ({
            id: (w.id || `wow-${idx}`).slice(0, 80),
            wowType: w.wowType,
            quoteSnippet: (w.quoteSnippet || '').slice(0, 120),
            fullText: (w.fullText || '').slice(0, 600),
            score: Math.max(0, Math.min(5, w.score ?? 3)),
          })),
          utterances: trimUtterancesForApi(result.utterances),
        };

        const resp = await fetch('/api/summary', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!resp.ok) {
          throw new Error(`HTTP_${resp.status}`);
        }

        const json = (await resp.json()) as
          | SummaryApiEnvelope
          | SummaryApiResponse;

        if (cancelled) return;

        if ('data' in json && json.data && typeof json.data.grade === 'string') {
          setApiSummary(json.data);
          setSummarySource(json.source === 'llm' ? 'llm' : 'fallback');
        } else if ('grade' in json && typeof json.grade === 'string') {
          setApiSummary(json);
          setSummarySource('fallback');
        } else {
          setApiSummary(localFallback);
          setSummarySource('fallback');
        }
      } catch {
        if (!cancelled) {
          setApiSummary(localFallback);
          setSummarySource('fallback');
        }
      }
    };

    void fetchSummary();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [result, localFallback]);

  const effectiveSummary = apiSummary ?? localFallback;
  const gradeStyle = GRADE_STYLES[effectiveSummary.grade];
  const hero = HERO_CONFIGS[result.heroId];
  const isEn = result.locale === 'en-US';
  const boardKey = getBoardKeyForRun(result.mode, result.topicId);
  const boardSpec = getBoardSpec(boardKey);
  const finalWeaponDef =
    (result.finalWeaponId
      ? getWeaponDef(result.finalWeaponId as WeaponId)
      : undefined) ?? getWeaponDef(getStarterWeaponId(result.heroId));
  const weaponRarity = WEAPON_RARITY_META[finalWeaponDef.rarity];
  const heroLevel = Math.max(1, Math.floor(result.heroLevel ?? 1));
  const weaponRefine = Math.max(0, Math.floor(result.weaponRefine ?? 0));

  const realtimeScore = Math.max(0, Math.floor(result.realtimeScore ?? 0));
  const settlementBonusPts = Math.max(
    0,
    Math.floor(effectiveSummary.settlementBonusPoints ?? 0)
  );
  const finalScore = realtimeScore + settlementBonusPts;
  const displayedMetaCoins =
    boardRankInfo && boardRankInfo.metaCoinsAwarded > 0
      ? boardRankInfo.metaCoinsAwarded
      : computeMetaCoinsReward(finalScore, result.victory);

  const quoteCards = useMemo(
    () => selectQuoteCards(result, effectiveSummary),
    [result, effectiveSummary]
  );

  // Record settled finalScore to local v2 leaderboard + award metaCoins (deduped) + POST /api/leaderboard
  useEffect(() => {
    if (summarySource === 'loading') return;
    const submitKey = `${result.id}:${finalScore}:${effectiveSummary.grade}`;
    if (submittedRunKeyRef.current === submitKey) return;
    submittedRunKeyRef.current = submitKey;

    const entry: LeaderboardEntry = {
      id: result.id,
      boardKey,
      guestId,
      userId: null,
      playerName: useMetaStore.getState().playerName,
      heroId: result.heroId,
      finalWeaponId: finalWeaponDef.id,
      heroLevel,
      finalScore,
      realtimeScore,
      settlementBonus: settlementBonusPts,
      grade: effectiveSummary.grade,
      kills: Math.max(0, Math.floor(result.kills || 0)),
      maxFloor:
        result.mode === 'topic'
          ? Math.max(1, Math.floor(result.maxFloor || 1))
          : Math.max(1, Math.floor(result.waveReached ?? result.maxFloor ?? 1)),
      durationSec: Math.max(0, Math.floor(result.durationSec || 0)),
      topQuote: sanitizeTopQuote(
        result.mode === 'free' && result.adhdRouteSummary
          ? result.adhdRouteSummary
          : (quoteCards[0]?.quoteText ?? '')
      ),
      createdAt: result.finishedAt || new Date().toISOString(),
    };

    const localOutcome = useMetaStore.getState().submitLeaderboardEntry({
      entry,
      victory: result.victory,
    });

    let cancelled = false;
    void fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            ok?: boolean;
            storage?: LeaderboardStorageMode;
            rank?: number;
          } | null
        ) => {
          if (cancelled) return;
          const useCloud =
            Boolean(json?.ok) &&
            json?.storage === 'postgres' &&
            Boolean(json?.rank && json.rank > 0);
          setBoardRankInfo((prev) => ({
            rank: useCloud ? json!.rank! : localOutcome.rank,
            isNewRecord:
              localOutcome.isNewRecord || Boolean(prev?.isNewRecord),
            metaCoinsAwarded:
              localOutcome.metaCoinsAwarded ||
              prev?.metaCoinsAwarded ||
              computeMetaCoinsReward(finalScore, result.victory),
            storage: useCloud ? 'postgres' : 'local',
          }));
        }
      )
      .catch(() => {
        if (cancelled) return;
        setBoardRankInfo((prev) => ({
          rank: localOutcome.rank,
          isNewRecord: localOutcome.isNewRecord || Boolean(prev?.isNewRecord),
          metaCoinsAwarded:
            localOutcome.metaCoinsAwarded ||
            prev?.metaCoinsAwarded ||
            computeMetaCoinsReward(finalScore, result.victory),
          storage: 'local',
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [
    summarySource,
    result,
    boardKey,
    guestId,
    finalWeaponDef.id,
    heroLevel,
    finalScore,
    realtimeScore,
    settlementBonusPts,
    effectiveSummary.grade,
    quoteCards,
  ]);

  const handleCommitPlayerName = () => {
    if (nameDraft === null) return;
    const clean = setPlayerName(nameDraft);
    setNameDraft(null);
    if (summarySource !== 'loading') {
      const updatedEntry: LeaderboardEntry = {
        id: result.id,
        boardKey,
        guestId,
        userId: null,
        playerName: clean,
        heroId: result.heroId,
        finalWeaponId: finalWeaponDef.id,
        heroLevel,
        finalScore,
        realtimeScore,
        settlementBonus: settlementBonusPts,
        grade: effectiveSummary.grade,
        kills: Math.max(0, Math.floor(result.kills || 0)),
        maxFloor:
          result.mode === 'topic'
            ? Math.max(1, Math.floor(result.maxFloor || 1))
            : Math.max(
                1,
                Math.floor(result.waveReached ?? result.maxFloor ?? 1)
              ),
        durationSec: Math.max(0, Math.floor(result.durationSec || 0)),
        topQuote: sanitizeTopQuote(
        result.mode === 'free' && result.adhdRouteSummary
          ? result.adhdRouteSummary
          : (quoteCards[0]?.quoteText ?? '')
      ),
        createdAt: result.finishedAt || new Date().toISOString(),
      };
      void fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedEntry),
      }).catch(() => {});
    }
  };

  const isTopicVictory = result.victory && !result.settledEarly;
  const headline = isTopicVictory
    ? isEn
      ? '🏆 SUMMIT VICTORY!'
      : '🏆 登顶凯旋！'
    : result.settledEarly || result.victory
      ? isEn
        ? '🌿 SAFE DESCENT'
        : '🌿 满载下树结算'
      : isEn
        ? '🍂 VOICE RESTED'
        : '🍂 言灵暂歇';

  const subline = isTopicVictory
    ? isEn
      ? `${hero.nameEn} conquered the Crown Owl King at ${result.maxLayerName}!`
      : `${hero.name} 已折服云顶枭王，声震 ${result.maxLayerName}！`
    : result.settledEarly || result.victory
      ? isEn
        ? `${hero.nameEn} returned safely from ${result.maxLayerName}`
        : `${hero.name} 满载金句从 ${result.maxLayerName} 平安下树`
      : isEn
        ? `${hero.nameEn} paused at ${result.maxLayerName}`
        : `${hero.name} 止步于 ${result.maxLayerName}`;

  const noveltyPct = Math.round(
    Math.max(0, Math.min(1, result.avgNoveltyRatio)) * 100
  );

  const handleDownloadPoster = async () => {
    if (posterState === 'exporting') return;
    setPosterState('exporting');
    try {
      await downloadPosterPng(result, effectiveSummary, {
        rank: boardRankInfo?.rank,
        isNewRecord: boardRankInfo?.isNewRecord,
        playerName: storedPlayerName,
        boardLabel: isEn ? boardSpec.shortEn : boardSpec.shortZh,
        metaCoinsAwarded: displayedMetaCoins,
      });
      setPosterState('done');
    } catch (err) {
      console.error('[SummaryView] Poster export failed:', err);
      setPosterState('error');
    }
  };

  const bgPath = `/assets/bg/${result.maxLayerId || 'l3_canopy'}.png`;

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto bg-[#141A16] px-3 py-5 text-[#F4E6CC]">
      {/* Subtle atmospheric pixel backdrop from the highest layer reached */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage: `url(${bgPath})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          imageRendering: 'pixelated',
        }}
      />

      <section
        aria-label="攀登金句战报"
        className="relative z-10 w-full max-w-[760px] border-2 border-[#FFD166] bg-[#1F2A22]/96 p-1.5"
        style={{ boxShadow: '6px 6px 0 #2A1A14' }}
      >
        <div className="border border-[#5A3D30] bg-[#1F2A22] px-4 py-4 sm:px-6 sm:py-5">
          {/* 1. Heroic Header + Giant Pixel Grade Seal */}
          <div className="flex flex-col gap-4 border-b-2 border-[#3B2621] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              {/* Hero Pixel Medallion */}
              <div
                className="flex h-16 w-16 shrink-0 flex-col items-center justify-center border-2 bg-[#141A16]"
                style={{
                  borderColor: hero.accentHex,
                  boxShadow: '2px 2px 0 #2A1A14',
                }}
              >
                <img
                  src={`/assets/heroes/${result.heroId}_idle0.png`}
                  alt={hero.name}
                  width={48}
                  height={48}
                  className="pixel-art"
                />
              </div>

              <div className="min-w-0">
                <div className="font-pixel-8 text-[10px] tracking-widest text-[#B5CF6A]">
                  VOXSPIRE CHRONICLE · 言灵之树战报
                </div>
                <h1 className="mt-1 text-xl text-[#FFD166] sm:text-2xl">
                  {headline}
                </h1>
                <p className="mt-0.5 text-xs text-[#DFC9A4]">{subline}</p>

                {/* Mode / Hero / Weapon / Locale / Time Tags */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="border border-[#C2973F] bg-[#3E2A20] px-2 py-0.5 text-[#FFF1B8]">
                    {result.mode === 'topic' ? '⚔ 议题辩论' : '⚡ ADHD 漫游'}
                  </span>
                  {result.mode === 'free' && result.adhdSeedWord && (
                    <span className="border border-[#B5CF6A] bg-[#1E3A2A] px-2 py-0.5 text-[#B5CF6A]">
                      起点：{result.adhdSeedWord} · 最远跨度 {result.adhdMaxDrift ?? 0}%
                    </span>
                  )}
                  {result.mode === 'topic' && result.topicTitle && (
                    <span className="max-w-[220px] truncate border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 text-[#FFD166]">
                      {result.topicTitle}
                    </span>
                  )}
                  <span className="border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-[#F4E6CC]">
                    {hero.name} · Lv.{heroLevel}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 border bg-[#141A16] px-2 py-0.5"
                    style={{
                      borderColor: weaponRarity.borderHex,
                      color: weaponRarity.textHex,
                    }}
                  >
                    <img
                      src={finalWeaponDef.iconPath}
                      alt={isEn ? finalWeaponDef.nameEn : finalWeaponDef.nameZh}
                      width={14}
                      height={14}
                      className="pixel-art shrink-0"
                    />
                    <span>
                      {isEn ? finalWeaponDef.nameEn : finalWeaponDef.nameZh}
                      {weaponRefine > 0 ? ` +${weaponRefine}` : ''}
                    </span>
                  </span>
                  <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
                    ⏱ {formatDuration(result.durationSec)}
                  </span>
                </div>
              </div>
            </div>

            {/* Giant Pixel Grade Seal */}
            <div className="flex shrink-0 items-center justify-center sm:justify-end">
              <div
                aria-label={`综合评级 ${effectiveSummary.grade}`}
                className="flex h-[88px] w-[88px] flex-col items-center justify-center border-2 p-1 text-center"
                style={{
                  borderColor: gradeStyle.borderHex,
                  backgroundColor: gradeStyle.bgHex,
                  boxShadow: `inset 0 0 0 2px ${gradeStyle.innerHex}, 4px 4px 0 #141A16`,
                }}
              >
                <span className="font-pixel-8 text-[9px] leading-none text-[#DFC9A4]">
                  GRADE
                </span>
                <span
                  className="mt-0.5 text-4xl font-bold leading-none"
                  style={{ color: gradeStyle.textHex }}
                >
                  {effectiveSummary.grade}
                </span>
                <span
                  className="mt-1 font-pixel-8 text-[9px] leading-none"
                  style={{ color: gradeStyle.innerHex }}
                >
                  {isEn ? gradeStyle.labelEn : gradeStyle.labelZh}
                </span>
              </div>
            </div>
          </div>

          {/* AI / Local Short Comment Strip */}
          <div
            className="mt-3.5 border-2 border-[#5A3D30] bg-[#141A16]/90 px-3.5 py-2.5"
            style={{ boxShadow: '2px 2px 0 #2A1A14' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-pixel-8 text-[10px] text-[#FFD166]">
                ✦ 树灵点评 · 内容价值结算
              </span>
              <span className="border border-[#3B2621] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#B5CF6A]">
                {summarySource === 'loading'
                  ? 'AI 正在深度品评本局发言...'
                  : summarySource === 'llm'
                    ? 'AI 精评'
                    : '林间评议'}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#FFF1B8]">
              {summarySource === 'loading'
                ? '正在聆听本局言灵回响，计算内容价值额外加分...'
                : effectiveSummary.comment}
            </p>

            {/* V1.1 Final Score Breakdown + 4-Dimension Pixel Bars */}
            {(() => {
              const rtScore = Math.max(0, Math.floor(result.realtimeScore ?? 0));
              const bonusPts = Math.max(
                0,
                Math.floor(effectiveSummary.settlementBonusPoints ?? 0)
              );
              const finalScore = rtScore + bonusPts;
              const dims = effectiveSummary.dimensions;
              return (
                <div className="mt-3 border-t border-[#3B2621] pt-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#DFC9A4]">
                      <span>
                        实时战功分{' '}
                        <strong className="text-[#FFF8E7]">
                          {rtScore.toLocaleString()}
                        </strong>
                      </span>
                      <span className="text-[#86AE4C]">+</span>
                      <span>
                        内容加分（{effectiveSummary.grade} 级 ·{' '}
                        {effectiveSummary.contentValuationScore}/100）{' '}
                        <strong className="text-[#B5CF6A]">
                          +{bonusPts.toLocaleString()}
                        </strong>
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="mr-1.5 font-pixel-8 text-[9px] text-[#DFC9A4]">
                        FINAL SCORE
                      </span>
                      <strong className="font-pixel-12 text-lg text-[#FFD166] sm:text-xl">
                        {finalScore.toLocaleString()}
                      </strong>
                    </div>
                  </div>
                  {/* V1.1 Leaderboard Rank Banner + Editable Player Handle */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border border-[#5A3D30] bg-[#1F2A22]/90 px-2.5 py-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
                        🏆 {isEn ? boardSpec.shortEn : boardSpec.shortZh}{' '}
                        {boardRankInfo && boardRankInfo.rank > 0
                          ? `#${boardRankInfo.rank}`
                          : '统计中...'}
                      </span>
                      {boardRankInfo?.isNewRecord && (
                        <span className="border border-[#FFF1B8] bg-[#B25A2E] px-1.5 py-0.5 font-pixel-8 text-[10px] text-[#FFF8E7]">
                          ★ NEW RECORD #1!
                        </span>
                      )}
                      <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                        {boardRankInfo?.storage === 'postgres'
                          ? '☁ 云端已同步'
                          : '💾 本地已入榜'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="summary-player-name"
                        className="font-pixel-8 text-[9px] text-[#DFC9A4]"
                      >
                        代号
                      </label>
                      <input
                        id="summary-player-name"
                        type="text"
                        maxLength={16}
                        value={nameDraft ?? storedPlayerName}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onBlur={handleCommitPlayerName}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-28 border border-[#8A6244] bg-[#141A16] px-1.5 py-0.5 text-xs text-[#FFF1B8] focus:border-[#FFD166] focus:outline-none"
                      />
                    </div>
                  </div>
                  {effectiveSummary.bonusReason && (
                    <div className="mt-1 text-[11px] text-[#9BE0D8]">
                      ✦ {effectiveSummary.bonusReason}
                    </div>
                  )}
                  {result.mode === 'free' &&
                    result.adhdChain &&
                    result.adhdChain.length > 0 && (
                      <div className="mt-2.5 border border-[#B5CF6A] bg-[#1E3A2A]/70 px-2.5 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-1 font-pixel-8 text-[10px] text-[#B5CF6A]">
                          <span>⚡ 本局 ADHD 思维漫游路线图</span>
                          <span className="text-[#FFD166]">
                            跳跃 {Math.max(0, result.adhdChain.length - 1)} 阶 · 跨度{' '}
                            {result.adhdMaxDrift ?? 0}% · 跨越{' '}
                            {result.adhdDomainsCount ?? 1} 领域
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-[#FFF1B8]">
                          {result.adhdChain.map((node, idx) => (
                            <React.Fragment key={`${node}-${idx}`}>
                              <span
                                className={`border px-1.5 py-0.5 ${
                                  idx === 0
                                    ? 'border-[#B5CF6A] bg-[#141A16] text-[#B5CF6A]'
                                    : idx === result.adhdChain!.length - 1
                                      ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                                      : 'border-[#5A3D30] bg-[#141A16]/85 text-[#FFF1B8]'
                                }`}
                              >
                                {node}
                              </span>
                              {idx < result.adhdChain!.length - 1 && (
                                <span className="font-pixel-8 text-[10px] text-[#8A6244]">
                                  →
                                </span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}
                  {dims && (
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          ['信息密度', dims.density, '#9BE0D8'],
                          ['思维深度', dims.depth, '#FFD166'],
                          ['连贯论证', dims.coherence, '#B5CF6A'],
                          ['机智亮点', dims.wit, '#F08A6E'],
                        ] as const
                      ).map(([label, val, color]) => (
                        <div
                          key={label}
                          className="border border-[#3B2621] bg-[#1F2A22]/80 px-2 py-1"
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-[#DFC9A4]">{label}</span>
                            <span style={{ color }}>{val}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-[#141A16]">
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.max(0, Math.min(100, val))}%`,
                                backgroundColor: color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* 2. Key Metrics Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="border-2 border-[#5A3D30] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                {result.mode === 'topic' ? '抵达层级 · 等级' : '最高波次 · 等级'}
              </div>
              <div className="mt-1 text-base text-[#FFD166]">
                {result.mode === 'topic'
                  ? `L${result.maxFloor}`
                  : `Wave ${result.waveReached ?? result.maxFloor}`}{' '}
                · Lv.{result.heroLevel ?? 1}
              </div>
              <div className="mt-0.5 truncate text-[10px] text-[#DFC9A4]">
                {result.maxLayerName}
              </div>
            </div>

            <div className="border-2 border-[#3B2621] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                击杀杂兵 / 精英
              </div>
              <div className="mt-1 text-base text-[#B5CF6A]">
                {result.kills}
              </div>
              <div className="mt-0.5 text-[10px] text-[#8A6244]">
                Wow 金句 {result.wowCount} 次
              </div>
            </div>

            <div className="border-2 border-[#3B2621] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                单句最高字弹
              </div>
              <div className="mt-1 text-base text-[#A9D8EC]">
                {result.maxSingleUtteranceBullets} 颗
              </div>
              <div className="mt-0.5 text-[10px] text-[#8A6244]">
                有效发言 {result.utterances.length} 句
              </div>
            </div>

            <div className="border-2 border-[#3B2621] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                平均新信息占比
              </div>
              <div className="mt-1 text-base text-[#9BE0D8]">
                {noveltyPct}%
              </div>
              <div className="mt-0.5 text-[10px] text-[#8A6244]">
                言辞凝练度
              </div>
            </div>

            <div className="border-2 border-[#3B2621] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                论战破防次数
              </div>
              <div className="mt-1 text-base text-[#F5A84A]">
                {result.defenseBreaks}
              </div>
              <div className="mt-0.5 text-[10px] text-[#8A6244]">
                击碎抬杠防线
              </div>
            </div>

            <div className="border-2 border-[#C2973F] bg-[#2A1A14] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#DFC9A4]">
                本局局外松果币奖励
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-base text-[#FFD166]">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={18}
                  height={18}
                  className="pixel-art shrink-0"
                />
                <span>+{displayedMetaCoins}</span>
              </div>
              <div className="mt-0.5 text-[10px] text-[#B8946A]">
                已存入营地金库
              </div>
            </div>
          </div>

          {/* 3. 1-3 Wow Golden Quote Cards */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
                ✦ 本局精选金句（{quoteCards.length || 1}）
              </h2>
              <span className="text-[10px] text-[#B8946A]">
                可印制到 1080×1440 像素锐利战报海报
              </span>
            </div>

            {quoteCards.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {quoteCards.map((item) => {
                  const rewardSpec =
                    item.isWow && item.wowType
                      ? WOW_REWARD_MAP[item.wowType]
                      : null;

                  return (
                    <article
                      key={item.id}
                      className="flex flex-col justify-between border-2 border-[#FFD166] bg-[#F4E6CC] p-2.5 text-[#2A1A14]"
                      style={{
                        boxShadow: 'inset 0 0 0 1px #C2973F, 3px 3px 0 #141A16',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5 border-b border-[#B8946A] pb-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {rewardSpec ? (
                            <img
                              src={rewardSpec.iconPath}
                              alt={rewardSpec.name}
                              width={20}
                              height={20}
                              className="pixel-art shrink-0"
                            />
                          ) : (
                            <img
                              src="/assets/ui/icon_mic.png"
                              alt=""
                              width={16}
                              height={16}
                              className="pixel-art shrink-0"
                            />
                          )}
                          <span className="truncate text-[11px] font-bold text-[#6A2430]">
                            {rewardSpec
                              ? isEn
                                ? rewardSpec.badgeEn
                                : rewardSpec.badge
                              : isEn
                                ? '💬 Memorable Line'
                                : '💬 本局回响'}
                          </span>
                        </div>
                        {rewardSpec && (
                          <span className="shrink-0 border border-[#5A3D30] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[9px] text-[#FFD166]">
                            {rewardSpec.name}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 break-words text-xs leading-relaxed text-[#2A1A14]">
                        「{item.quoteText}」
                      </p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div
                className="border-2 border-[#5A3D30] bg-[#F4E6CC] px-3.5 py-3 text-xs leading-relaxed text-[#3B2621]"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                「言灵之树已记录本次攀登足迹——下次试着用精妙类比、犀利反驳或生动故事唤醒传说 Wow 金句卡！」
              </div>
            )}
          </div>

          {/* 3.5 Current Board Top Rankings Preview */}
          <div className="mt-4">
            <LeaderboardPanel
              initialBoardKey={boardKey}
              highlightRunId={result.id}
              compact
              isEn={isEn}
            />
          </div>

          {/* 4. Action Row */}
          <div className="mt-5 flex flex-col gap-2 border-t-2 border-[#3B2621] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => void handleDownloadPoster()}
              disabled={posterState === 'exporting'}
              className={`cursor-pointer border-2 px-4 py-2.5 text-sm font-bold active:translate-y-px disabled:cursor-wait disabled:opacity-80 ${
                posterState === 'done'
                  ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#E8F5B8]'
                  : posterState === 'error'
                    ? 'border-[#F08A6E] bg-[#6A2430] text-[#FFF1B8]'
                    : 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166] hover:bg-[#563A2B]'
              }`}
              style={{ boxShadow: '3px 3px 0 #141A16' }}
            >
              {posterState === 'exporting'
                ? '⏳ 正在绘制 1080×1440 海报...'
                : posterState === 'done'
                  ? '✅ 已下载 1080×1440 战报海报'
                  : posterState === 'error'
                    ? '⚠️ 海报导出失败 · 点击重试'
                    : '📸 下载 1080×1440 战报海报'}
            </button>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                onClick={onClimbAgain}
                className="flex-1 cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-4 py-2.5 text-sm font-bold text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px sm:flex-none"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                🌿 再爬一次
              </button>

              <button
                type="button"
                onClick={onReturnLobby}
                className="flex-1 cursor-pointer border-2 border-[#C2973F] bg-[#3B2621] px-4 py-2.5 text-sm font-bold text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#563A2B] active:translate-y-px sm:flex-none"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                🏕 回营地升级
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
