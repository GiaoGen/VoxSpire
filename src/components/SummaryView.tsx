'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useMemo, useState } from 'react';
import { WOW_REWARD_MAP } from '@/config/cards';
import { HERO_CONFIGS } from '@/config/characters';
import type {
  RunResultPayload,
  SummaryApiResponse,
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
  const score =
    result.kills * 0.5 +
    result.avgNoveltyRatio * 40 +
    result.wowCount * 12 +
    result.defenseBreaks * 6 +
    result.maxFloor * 8 +
    (result.mode === 'topic' && result.victory ? 20 : 0);

  const grade: SummaryApiResponse['grade'] =
    score >= 95 ? 'S' : score >= 65 ? 'A' : score >= 38 ? 'B' : 'C';

  const isEn = result.locale === 'en-US';
  let comment: string;
  if (isEn) {
    switch (grade) {
      case 'S':
        comment = `Reached ${result.altitudeMeters}m with razor-sharp rhetoric and unforgettable lines!`;
        break;
      case 'A':
        comment = `Climbed to ${result.altitudeMeters}m with strong momentum and crisp counter-arguments.`;
        break;
      case 'B':
        comment = `Steady climb to ${result.altitudeMeters}m! Add vivid analogies to spark more Wow cards.`;
        break;
      default:
        comment = `Warm-up ascent to ${result.altitudeMeters}m. Speak longer sentences to unleash dense volleys!`;
        break;
    }
  } else {
    switch (grade) {
      case 'S':
        comment = `直冲 ${result.altitudeMeters}m 云端，金句频出、逻辑锋利，整座言灵之树为你回响！`;
        break;
      case 'A':
        comment = `攀至 ${result.altitudeMeters}m 高空，观点鲜明且破防果断，距离传世评阶一步之遥！`;
        break;
      case 'B':
        comment = `稳健攀登至 ${result.altitudeMeters}m，多用类比与具体细节就能引爆更多 Wow 绝招！`;
        break;
      default:
        comment = `本次抵达 ${result.altitudeMeters}m，试着把句子说得更完整丰富，字弹火力会立刻翻倍！`;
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
    comment: comment.slice(0, 60),
    highlightIds,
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

  const quoteCards = useMemo(
    () => selectQuoteCards(result, effectiveSummary),
    [result, effectiveSummary]
  );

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
      await downloadPosterPng(result, effectiveSummary);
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
                    {result.mode === 'topic' ? '⚔ 论战攀登' : '🌿 自由攀登'}
                  </span>
                  {result.mode === 'topic' && result.topicTitle && (
                    <span className="max-w-[220px] truncate border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 text-[#FFD166]">
                      {result.topicTitle}
                    </span>
                  )}
                  <span className="border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-[#F4E6CC]">
                    {hero.name} · Lv.{result.weaponLevel}
                  </span>
                  <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[10px] text-[#A9D8EC]">
                    {result.locale}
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
                ✦ 树灵点评
              </span>
              <span className="border border-[#3B2621] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#B5CF6A]">
                {summarySource === 'loading'
                  ? '评议中...'
                  : summarySource === 'llm'
                    ? 'AI 精评'
                    : '林间评议'}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#FFF1B8]">
              {summarySource === 'loading'
                ? '正在聆听本局言灵回响，为你凝练专属评语...'
                : effectiveSummary.comment}
            </p>
          </div>

          {/* 2. Key Metrics Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="border-2 border-[#5A3D30] bg-[#141A16] px-3 py-2">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                最高层 · 攀登海拔
              </div>
              <div className="mt-1 text-base text-[#FFD166]">
                L{result.maxFloor} · {result.altitudeMeters}m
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
                本局收获金币
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-base text-[#FFD166]">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={18}
                  height={18}
                  className="pixel-art shrink-0"
                />
                <span>+{result.coinsEarned}</span>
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
