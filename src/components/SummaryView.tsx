'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateRunContentSummary } from '@/combat-math/contentValue';
import { AuthModal } from '@/components/AuthModal';
import { LeaderboardModal } from '@/components/LeaderboardPanel';
import { WOW_REWARD_MAP } from '@/config/cards';
import { HERO_CONFIGS } from '@/config/characters';
import {
  LEADERBOARD_LIMITS,
  getBoardKeyForRun,
  getBoardSpec,
  sanitizeAdhdRoute,
  sanitizeLeaderboardDetail,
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
  LeaderboardChallengeTarget,
  LeaderboardEntry,
  LeaderboardHighlight,
  LeaderboardStorageMode,
  RunResultPayload,
  SummaryApiResponse,
  WeaponId,
  WowHighlightItem,
} from '@/game/core/types';
import { t as translateForLocale, type LocaleId, type MessageKey } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';
import { downloadPosterPng } from '@/utils/exportPoster';

export interface SummaryViewProps {
  result: RunResultPayload;
  onClimbAgain: () => void;
  onReturnLobby: () => void;
  onChallenge?: (target: LeaderboardChallengeTarget) => void;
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
  labelKey: MessageKey;
}

const GRADE_STYLES: Record<SummaryApiResponse['grade'], GradeStyleSpec> = {
  S: {
    borderHex: '#FFD166',
    bgHex: '#3E2A20',
    textHex: '#FFD166',
    innerHex: '#FFF1B8',
    labelKey: 'summary.gradeS',
  },
  A: {
    borderHex: '#B5CF6A',
    bgHex: '#1E3A2A',
    textHex: '#B5CF6A',
    innerHex: '#E8F5B8',
    labelKey: 'summary.gradeA',
  },
  B: {
    borderHex: '#A9D8EC',
    bgHex: '#253C4F',
    textHex: '#A9D8EC',
    innerHex: '#E4F6FA',
    labelKey: 'summary.gradeB',
  },
  C: {
    borderHex: '#DFC9A4',
    bgHex: '#3B2621',
    textHex: '#F4E6CC',
    innerHex: '#DFC9A4',
    labelKey: 'summary.gradeC',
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
  const commentLocale: LocaleId =
    result.locale === 'zh-CN' ? 'zh-CN' : 'en-US';
  const commentKey: MessageKey =
    grade === 'S'
      ? 'summary.commentS'
      : grade === 'A'
        ? 'summary.commentA'
        : grade === 'B'
          ? 'summary.commentB'
          : 'summary.commentC';
  const comment = translateForLocale(commentLocale, commentKey, {
    score: finalScore.toLocaleString(),
  });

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
  onChallenge,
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
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [dimsPopoverOpen, setDimsPopoverOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [isGuest, setIsGuest] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    void fetch('/api/billing/me', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              authenticated?: boolean;
              tier?: string;
              entitlement?: { tier?: string } | null;
            }>)
          : null
      )
      .then((data) => {
        if (cancelled || !data) return;
        const resolvedTier = data.entitlement?.tier ?? data.tier;
        if (
          data.authenticated === true ||
          (data.authenticated !== false &&
            resolvedTier &&
            resolvedTier !== 'guest')
        ) {
          setIsGuest(false);
        }
      })
      .catch(() => {
        // Silent fallback to guest mode
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const storedPlayerName = useMetaStore((s) => s.playerName);
  const guestId = useMetaStore((s) => s.guestId);
  const setPlayerName = useMetaStore((s) => s.setPlayerName);
  const { locale, isEn, t, pickL } = useT();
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
          headers: { 'Content-Type': 'application/json' },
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

  const leanDetail = useMemo(
    () =>
      sanitizeLeaderboardDetail(
        {
          highlights: quoteCards.slice(0, 3).map(
            (card): LeaderboardHighlight =>
              card.isWow && card.wowType
                ? { text: card.quoteText, wowType: card.wowType }
                : { text: card.quoteText }
          ),
          aiComment: effectiveSummary.comment,
          topicTitle: result.mode === 'topic' ? result.topicTitle : undefined,
          seedWord: result.mode === 'free' ? result.adhdSeedWord : undefined,
          adhdRoute: result.mode === 'free' ? result.adhdChain : undefined,
          adhdMaxDrift:
            result.mode === 'free' ? result.adhdMaxDrift : undefined,
          adhdDomainsCount:
            result.mode === 'free' ? result.adhdDomainsCount : undefined,
        },
        boardKey
      ),
    [quoteCards, effectiveSummary.comment, result, boardKey]
  );

  const leanAdhdRoute = useMemo(
    () =>
      result.mode === 'free'
        ? (leanDetail.adhdRoute ?? sanitizeAdhdRoute(result.adhdChain))
        : [],
    [result.mode, result.adhdChain, leanDetail.adhdRoute]
  );

  const buildLeaderboardEntry = useCallback(
    (playerName: string): LeaderboardEntry => {
      const isAdhd = result.mode === 'free';
      return {
        id: result.id,
        boardKey,
        guestId,
        userId: null,
        playerName,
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
          isAdhd && result.adhdRouteSummary
            ? result.adhdRouteSummary
            : (quoteCards[0]?.quoteText ?? '')
        ),
        createdAt: result.finishedAt || new Date().toISOString(),
        ...leanDetail,
      };
    },
    [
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
      leanDetail,
    ]
  );

  // Record settled finalScore to local leaderboard + award metaCoins (deduped) + POST /api/leaderboard
  useEffect(() => {
    if (summarySource === 'loading') return;
    const submitKey = `${result.id}:${finalScore}:${effectiveSummary.grade}`;
    if (submittedRunKeyRef.current === submitKey) return;
    submittedRunKeyRef.current = submitKey;

    const entry = buildLeaderboardEntry(useMetaStore.getState().playerName);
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
    result.id,
    result.victory,
    finalScore,
    effectiveSummary.grade,
    buildLeaderboardEntry,
  ]);

  const handleCommitPlayerName = () => {
    if (nameDraft === null) return;
    const clean = setPlayerName(nameDraft);
    setNameDraft(null);
    if (summarySource !== 'loading') {
      const updatedEntry = buildLeaderboardEntry(clean);
      useMetaStore.getState().submitLeaderboardEntry({
        entry: updatedEntry,
        victory: result.victory,
      });
      void fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedEntry),
      }).catch(() => {});
    }
  };

  const isTopicVictory = result.victory && !result.settledEarly;
  const headline = isTopicVictory
    ? t('summary.victoryTitle')
    : result.settledEarly || result.victory
      ? t('summary.settledTitle')
      : t('summary.defeatTitle');

  const noveltyPct = Math.round(
    Math.max(0, Math.min(1, result.avgNoveltyRatio)) * 100
  );

  const handleDownloadPoster = async () => {
    if (posterState === 'exporting') return;
    setPosterState('exporting');
    try {
      await downloadPosterPng(result, effectiveSummary, {
        locale,
        rank: boardRankInfo?.rank,
        isNewRecord: boardRankInfo?.isNewRecord,
        playerName: storedPlayerName,
        boardLabel: isEn ? boardSpec.shortEn : boardSpec.shortZh,
        metaCoinsAwarded: displayedMetaCoins,
        highlights: leanDetail.highlights,
        adhdRoute: leanAdhdRoute,
        aiComment: effectiveSummary.comment,
        topicTitle: result.topicTitle,
        seedWord: result.adhdSeedWord,
        adhdMaxDrift: result.adhdMaxDrift,
      });
      setPosterState('done');
    } catch (err) {
      console.error('[SummaryView] Poster export failed:', err);
      setPosterState('error');
    }
  };

  const bgPath = `/assets/bg/${result.maxLayerId || 'l3_canopy'}.png`;
  const dims = effectiveSummary.dimensions;
  const hasAdhdRoute = result.mode === 'free' && leanAdhdRoute.length > 0;

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto bg-[#141A16] px-3 py-3 text-[#F4E6CC] lg:h-screen lg:overflow-hidden lg:py-2.5">
      {/* Atmospheric pixel backdrop from the highest layer reached */}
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
        aria-label={t('summary.aria')}
        className="relative z-10 w-full max-w-[1040px] border-2 border-[#FFD166] bg-[#1F2A22]/96 p-1"
        style={{ boxShadow: '6px 6px 0 #2A1A14' }}
      >
        <div className="border border-[#5A3D30] bg-[#1F2A22] px-4 py-3 sm:px-5 sm:py-3.5">
          {/* ZONE A: Heroic Banner + Giant Score & Pixel Grade Seal (~104px) */}
          <div className="flex flex-col gap-3 border-b-2 border-[#3B2621] pb-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Left: Hero Medallion + Title + Build Strip */}
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center border-2 bg-[#141A16]"
                style={{
                  borderColor: hero.accentHex,
                  boxShadow: '2px 2px 0 #2A1A14',
                }}
              >
                <img
                  src={`/assets/heroes/${result.heroId}_idle0.png`}
                  alt={isEn ? hero.nameEn : hero.name}
                  width={44}
                  height={44}
                  className="pixel-art"
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-pixel-8 text-[9px] tracking-widest text-[#B5CF6A]">
                    VOXSPIRE CHRONICLE
                  </span>
                  <span className="border border-[#C2973F] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] text-[#FFF1B8]">
                    {result.mode === 'topic'
                      ? `⚔ ${t('mode.topic.name')}`
                      : `⚡ ${t('mode.adhd.name')}`}
                  </span>
                  <span className="font-pixel-tabular border border-[#3B2621] bg-[#141A16] px-1.5 py-0.5 text-[11px] text-[#DFC9A4]">
                    ⏱ {formatDuration(result.durationSec)}
                  </span>
                </div>

                <h1 className="mt-0.5 truncate text-xl text-[#FFD166] sm:text-2xl">
                  {headline}
                </h1>

                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {result.mode === 'topic' && result.topicTitle && (
                    <span className="max-w-[280px] truncate border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 text-[#FFD166]">
                      {result.topicTitle}
                    </span>
                  )}
                  {result.mode === 'free' && result.adhdSeedWord && (
                    <span className="border border-[#B5CF6A] bg-[#1E3A2A] px-2 py-0.5 text-[#B5CF6A]">
                      {t('summary.seedDrift', {
                        seed: result.adhdSeedWord,
                        drift: result.adhdMaxDrift ?? 0,
                      })}
                    </span>
                  )}
                  <span className="border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5 text-[#F4E6CC]">
                    {isEn ? hero.nameEn : hero.name} · Lv.{heroLevel}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 border bg-[#141A16] px-1.5 py-0.5"
                    style={{
                      borderColor: weaponRarity.borderHex,
                      color: weaponRarity.textHex,
                    }}
                  >
                    <img
                      src={finalWeaponDef.iconPath}
                      alt={isEn ? finalWeaponDef.nameEn : finalWeaponDef.nameZh}
                      width={13}
                      height={13}
                      className="pixel-art shrink-0"
                    />
                    <span className="truncate">
                      {isEn ? finalWeaponDef.nameEn : finalWeaponDef.nameZh}
                      {weaponRefine > 0 ? ` +${weaponRefine}` : ''}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Giant Final Score + Clickable Rank + Inline Handle + Grade Seal */}
            <div className="flex shrink-0 items-center justify-between gap-3.5 lg:justify-end">
              <div className="flex flex-col items-start lg:items-end">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-pixel-8 text-[9px] text-[#DFC9A4]">
                    FINAL SCORE
                  </span>
                  <strong className="font-pixel-tabular text-2xl leading-none text-[#FFD166] sm:text-3xl">
                    {finalScore.toLocaleString()}
                  </strong>
                  <span className="inline-flex items-center gap-1 border border-[#C2973F] bg-[#2A1A14] px-1.5 py-0.5 text-xs text-[#FFD166]">
                    <img
                      src="/assets/ui/icon_coin.png"
                      alt=""
                      width={13}
                      height={13}
                      className="pixel-art shrink-0"
                    />
                    <span className="font-pixel-tabular">
                      +{displayedMetaCoins}
                    </span>
                  </span>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#DFC9A4]">
                  <span>
                    {t('summary.combatScore')}{' '}
                    <strong className="font-pixel-tabular text-[#FFF8E7]">
                      {realtimeScore.toLocaleString()}
                    </strong>
                  </span>
                  <span className="text-[#86AE4C]">+</span>
                  <span>
                    {t('summary.contentBonus')}{' '}
                    <strong className="font-pixel-tabular text-[#B5CF6A]">
                      +{settlementBonusPts.toLocaleString()}
                    </strong>
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
                    title={t('summary.openLeaderboardTitle')}
                  >
                    <span className="max-w-[180px] truncate">
                      🏆 {isEn ? boardSpec.shortEn : boardSpec.shortZh}{' '}
                      {boardRankInfo && boardRankInfo.rank > 0
                        ? `#${boardRankInfo.rank}`
                        : '...'}
                    </span>
                    {boardRankInfo?.isNewRecord && (
                      <span className="bg-[#B25A2E] px-1 font-pixel-8 text-[9px] text-[#FFF8E7]">
                        ★NEW
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1 border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5">
                    <label
                      htmlFor="summary-player-name"
                      className="font-pixel-8 text-[9px] text-[#B8946A]"
                    >
                      {t('lobby.callsign')}
                    </label>
                    <input
                      id="summary-player-name"
                      type="text"
                      maxLength={LEADERBOARD_LIMITS.MAX_PLAYER_NAME_CHARS}
                      value={nameDraft ?? storedPlayerName}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={handleCommitPlayerName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-24 bg-transparent text-xs text-[#FFF1B8] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Giant Pixel Grade Seal */}
              <div
                aria-label={t('summary.gradeAria', {
                  grade: effectiveSummary.grade,
                })}
                className="flex h-[84px] w-[88px] shrink-0 flex-col items-center justify-center border-2 p-1 text-center"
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
                  className="mt-1 w-full truncate font-pixel-12 text-[10px] leading-none"
                  style={{ color: gradeStyle.innerHex }}
                >
                  {t(gradeStyle.labelKey)}
                </span>
              </div>
            </div>
          </div>

          {/* ZONE B: Tree Spirit Comment Strip + 1×5 Compact Micro-Stats Strip */}
          <div className="mt-2.5 space-y-2">
            {/* Compact AI Comment Bar with optional Popover for 4D details */}
            <div className="relative border border-[#5A3D30] bg-[#141A16]/90 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-pixel-12 text-[11px] text-[#FFD166]">
                    {t('summary.spiritReview')}
                  </span>
                  <span className="border border-[#3B2621] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-12 text-[11px] text-[#B5CF6A]">
                    {summarySource === 'loading'
                      ? t('summary.aiJudging')
                      : summarySource === 'llm'
                        ? t('summary.aiTag')
                        : t('summary.localTag')}
                  </span>
                </div>

                {dims && (
                  <button
                    type="button"
                    onClick={() => setDimsPopoverOpen((v) => !v)}
                    onMouseEnter={() => setDimsPopoverOpen(true)}
                    onMouseLeave={() => setDimsPopoverOpen(false)}
                    className="cursor-pointer border border-[#5A3D30] bg-[#1F2A22] px-2 py-0.5 font-pixel-12 text-[11px] text-[#9BE0D8] hover:border-[#FFD166] hover:text-[#FFD166]"
                  >
                    {t('summary.contentValuation', {
                      score: effectiveSummary.contentValuationScore,
                    })}
                  </button>
                )}
              </div>

              <p className="mt-1 line-clamp-2 text-xs leading-snug text-[#FFF1B8] sm:text-[13px]">
                {summarySource === 'loading'
                  ? t('summary.evaluatingSpeech')
                  : effectiveSummary.comment}
              </p>

              {/* Zero-layout-height Popover for 4-Dimension Breakdown */}
              {dims && dimsPopoverOpen && (
                <div
                  className="absolute top-full right-0 z-30 mt-1 w-72 border-2 border-[#FFD166] bg-[#1F2A22] p-2.5 text-xs"
                  style={{ boxShadow: '4px 4px 0 #141A16' }}
                  onMouseEnter={() => setDimsPopoverOpen(true)}
                  onMouseLeave={() => setDimsPopoverOpen(false)}
                >
                  <div className="mb-1.5 font-pixel-12 text-[11px] text-[#FFD166]">
                    {t('summary.dimensionsTitle')}
                  </div>
                  <div className="space-y-1.5">
                    {(
                      [
                        [t('summary.dimDensity'), dims.density, '#9BE0D8'],
                        [t('summary.dimDepth'), dims.depth, '#FFD166'],
                        [t('summary.dimCoherence'), dims.coherence, '#B5CF6A'],
                        [t('summary.dimWit'), dims.wit, '#F08A6E'],
                      ] as const
                    ).map(([label, val, color]) => (
                      <div key={label}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#DFC9A4]">{label}</span>
                          <span
                            className="font-pixel-tabular"
                            style={{ color }}
                          >
                            {val}
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full bg-[#141A16]">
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
                  {effectiveSummary.bonusReason && (
                    <div className="mt-2 border-t border-[#3B2621] pt-1.5 font-pixel-12 text-[11px] leading-snug text-[#9BE0D8]">
                      ✦ {effectiveSummary.bonusReason}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 1×5 Compact Micro-Stats Strip (~38px) */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              <div className="flex items-center justify-between border border-[#5A3D30] bg-[#141A16] px-2.5 py-1.5">
                <span className="font-pixel-12 text-[11px] text-[#B8946A]">
                  {result.mode === 'topic'
                    ? t('summary.maxFloor')
                    : t('summary.maxWave')}
                </span>
                <strong className="font-pixel-tabular text-xs text-[#FFD166] sm:text-sm">
                  {result.mode === 'topic'
                    ? `L${result.maxFloor}`
                    : `W${result.waveReached ?? result.maxFloor}`}
                </strong>
              </div>

              <div className="flex items-center justify-between border border-[#3B2621] bg-[#141A16] px-2.5 py-1.5">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('common.kills')}
                </span>
                <strong className="font-pixel-tabular text-xs text-[#B5CF6A] sm:text-sm">
                  {result.kills}
                </strong>
              </div>

              <div className="flex items-center justify-between border border-[#3B2621] bg-[#141A16] px-2.5 py-1.5">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('common.breaks')}
                </span>
                <strong className="font-pixel-tabular text-xs text-[#F5A84A] sm:text-sm">
                  {result.defenseBreaks}
                </strong>
              </div>

              <div className="flex items-center justify-between border border-[#3B2621] bg-[#141A16] px-2.5 py-1.5">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('common.wow')}
                </span>
                <strong className="font-pixel-tabular text-xs text-[#F7B3BE] sm:text-sm">
                  {result.wowCount}
                </strong>
              </div>

              <div className="col-span-2 flex items-center justify-between border border-[#3B2621] bg-[#141A16] px-2.5 py-1.5 sm:col-span-1">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('common.novelty')}
                </span>
                <strong className="font-pixel-tabular text-xs text-[#9BE0D8] sm:text-sm">
                  {noveltyPct}%
                </strong>
              </div>
            </div>
          </div>

          {/* ZONE C: Visual Hero — ADHD Route Ribbon + 3-Col Golden Quote Cards */}
          <div className="mt-2.5">
            {hasAdhdRoute && (
              <div className="mb-2 border border-[#B5CF6A] bg-[#1E3A2A]/75 px-3 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 font-pixel-12 text-[11px] text-[#B5CF6A]">
                  <span>{t('summary.adhdTrailTitle')}</span>
                  <span className="text-[#FFD166]">
                    {t('summary.adhdTrailStats', {
                      jumps: Math.max(0, (result.adhdChain?.length ?? 1) - 1),
                      drift: result.adhdMaxDrift ?? 0,
                      domains: result.adhdDomainsCount ?? 1,
                    })}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-[#FFF1B8]">
                  {leanAdhdRoute.map((node, idx) => (
                    <React.Fragment key={`${node}-${idx}`}>
                      <span
                        className={`border px-1.5 py-0.5 leading-none ${
                          idx === 0
                            ? 'border-[#B5CF6A] bg-[#141A16] text-[#B5CF6A]'
                            : idx === leanAdhdRoute.length - 1
                              ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                              : 'border-[#5A3D30] bg-[#141A16]/85 text-[#FFF1B8]'
                        }`}
                      >
                        {node}
                      </span>
                      {idx < leanAdhdRoute.length - 1 && (
                        <span className="font-pixel-8 text-[9px] text-[#8A6244]">
                          →
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h2 className="font-pixel-12 text-[11px] tracking-wider text-[#FFD166]">
                {t('summary.featuredQuotes', {
                  count: quoteCards.length || 1,
                })}
              </h2>
              <span className="hidden font-pixel-12 text-[11px] text-[#B8946A] sm:inline">
                {boardRankInfo?.storage === 'postgres'
                  ? t('summary.syncedCloud')
                  : t('summary.savedLocal')}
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
                      <div className="flex items-center justify-between gap-1.5 border-b border-[#B8946A] pb-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {rewardSpec ? (
                            <img
                              src={rewardSpec.iconPath}
                              alt={isEn ? rewardSpec.nameEn : rewardSpec.name}
                              width={18}
                              height={18}
                              className="pixel-art shrink-0"
                            />
                          ) : (
                            <img
                              src="/assets/ui/icon_mic.png"
                              alt=""
                              width={15}
                              height={15}
                              className="pixel-art shrink-0"
                            />
                          )}
                          <span className="truncate text-[11px] font-bold text-[#6A2430]">
                            {rewardSpec
                              ? isEn
                                ? rewardSpec.badgeEn
                                : rewardSpec.badge
                              : t('summary.runEcho')}
                          </span>
                        </div>
                        {rewardSpec && (
                          <span className="shrink-0 border border-[#5A3D30] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-12 text-[10px] text-[#FFD166]">
                            {isEn ? rewardSpec.nameEn : rewardSpec.name}
                          </span>
                        )}
                      </div>

                      <p
                        className={`mt-1.5 break-words text-xs leading-relaxed text-[#2A1A14] ${
                          hasAdhdRoute ? 'line-clamp-3' : 'line-clamp-4'
                        }`}
                      >
                        {pickL(`“${item.quoteText}”`, `「${item.quoteText}」`)}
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
                {t('summary.emptyQuoteFallback')}
              </div>
            )}
          </div>

          {/* Compact Guest Conversion Strip (Guest-only, zero-scroll safe) */}
          {isGuest && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border border-[#E6C26E] bg-[#151D17] px-3 py-1.5">
              <span className="font-pixel-12 text-xs text-[#EAE3D2]">
                ✦{' '}
                {pickL(
                  `Save Your ${effectiveSummary.grade}-Rank & Claim 3 Free Daily Runs`,
                  `保存你的 ${effectiveSummary.grade} 级战绩并领取每日 3 局免费云语音`
                )}
              </span>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="shrink-0 cursor-pointer border border-[#E6C26E] bg-[#232E27] px-2.5 py-0.5 font-pixel-12 text-xs font-bold text-[#E6C26E] transition-colors hover:bg-[#2F3E34] active:translate-y-px"
              >
                {pickL('→ Sign in with Google', '→ 使用 Google 登录')}
              </button>
            </div>
          )}

          {/* ZONE D: Primary Action Row (~52px) */}
          <div className="mt-2.5 flex flex-col gap-2 border-t-2 border-[#3B2621] pt-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPoster()}
                disabled={posterState === 'exporting'}
                className={`cursor-pointer border-2 px-3.5 py-2 text-xs font-bold active:translate-y-px disabled:cursor-wait disabled:opacity-80 sm:text-sm ${
                  posterState === 'done'
                    ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#E8F5B8]'
                    : posterState === 'error'
                      ? 'border-[#F08A6E] bg-[#6A2430] text-[#FFF1B8]'
                      : 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166] hover:bg-[#563A2B]'
                }`}
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                {posterState === 'exporting'
                  ? t('summary.exportingPoster')
                  : posterState === 'done'
                    ? t('summary.posterDownloaded')
                    : posterState === 'error'
                      ? t('summary.exportFailed')
                      : t('summary.downloadPoster')}
              </button>

              <button
                type="button"
                onClick={() => setLeaderboardOpen(true)}
                className="cursor-pointer border-2 border-[#FFD166] bg-[#2A1A14] px-3.5 py-2 text-xs font-bold text-[#FFF1B8] hover:bg-[#3E2A20] active:translate-y-px sm:text-sm"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                {t('summary.viewLeaderboard')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                onClick={onClimbAgain}
                className="flex-1 cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-4 py-2 text-xs font-bold text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px sm:flex-none sm:text-sm"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                {t('summary.playAgain')}
              </button>

              <button
                type="button"
                onClick={onReturnLobby}
                className="flex-1 cursor-pointer border-2 border-[#C2973F] bg-[#3B2621] px-4 py-2 text-xs font-bold text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#563A2B] active:translate-y-px sm:flex-none sm:text-sm"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                {t('summary.backToCamp')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Unified Leaderboard Modal with Detail View & Challenge Action */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        initialBoardKey={boardKey}
        highlightRunId={result.id}
        isEn={isEn}
        onChallenge={
          onChallenge
            ? (target) => {
                setLeaderboardOpen(false);
                onChallenge(target);
              }
            : undefined
        }
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        subtitle={pickL(
          `Sign in to save your ${effectiveSummary.grade}-Rank (${finalScore.toLocaleString()} pts) and claim 3 free Cloud AI Voice runs daily.`,
          `登录即可保存你的 ${effectiveSummary.grade} 级战绩（${finalScore.toLocaleString()} 分）并领取每日 3 局免费云端 AI 语音。`
        )}
        onAuthSuccess={() => setIsGuest(false)}
      />
    </main>
  );
}
