'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { HERO_CONFIGS } from '@/config/characters';
import type { GameEngineHandle, HeroId } from '@/game/core/types';
import { pickL, t as translateForLocale, type LocaleId } from '@/locales/i18n';
import { useGameStore } from '@/store/useGameStore';

interface PortraitTransitionOverlayProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

function getHeroBattleLine(
  heroId: HeroId,
  quoteIndex: number,
  locale: LocaleId
): string {
  const lines: readonly string[] =
    heroId === 'acorn_knight'
      ? [
          pickL(locale, 'Where words strike true, the forest parts!', '言锋所指，密林皆开！'),
          pickL(locale, 'The blade of logic never yields an inch!', '真理之刃，从不退缩半步！'),
          pickL(locale, 'Mere sophistry shatters in one swing!', '区区诡辩，一剑破之！'),
          pickL(locale, 'Higher up the canopy, our voice echoes!', '树冠之上，自有回响！'),
        ]
      : heroId === 'firefly_weaver'
        ? [
            pickL(locale, 'Weave thought into light across the canopy!', '以思辨为光，照亮更高树冠！'),
            pickL(locale, 'Small sparks gather into a blazing galaxy!', '萤火虽微，聚而成星河！'),
            pickL(locale, 'Every true phrase weaves the coming dawn!', '每一句真言，都会织就破晓！'),
            pickL(locale, 'Listen closely — the ancient tree answers!', '听见了吗？那是森林的共鸣！'),
          ]
        : [
            pickL(locale, 'Will the wind howl louder on the next tier?', '下一层的风，会更喧嚣吗？'),
            pickL(locale, 'Lock onto the flaw — every arrow hits home!', '瞄准逻辑破绽，箭无虚发！'),
            pickL(locale, 'Ride the breeze straight past the boughs!', '顺风疾驰，越过这片叶海！'),
            pickL(locale, 'The real duel awaits above the clouds!', '好戏还在云顶等着呢！'),
          ];
  return lines[quoteIndex % lines.length];
}

const SPEED_LINES = [
  { top: '12%', width: '48%', left: '52%', color: '#FFF1B8', opacity: 0.45 },
  { top: '24%', width: '62%', left: '38%', color: '#FFD166', opacity: 0.35 },
  { top: '39%', width: '40%', left: '60%', color: '#E4F6FA', opacity: 0.35 },
  { top: '57%', width: '56%', left: '44%', color: '#FFF1B8', opacity: 0.4 },
  { top: '74%', width: '45%', left: '55%', color: '#FFD166', opacity: 0.3 },
  { top: '86%', width: '65%', left: '35%', color: '#B5CF6A', opacity: 0.35 },
] as const;

const PIXEL_MOTES = [
  { left: '16%', top: '18%', size: 4, color: '#FFD166' },
  { left: '32%', top: '14%', size: 6, color: '#FFF1B8' },
  { left: '44%', top: '78%', size: 4, color: '#B5CF6A' },
  { left: '72%', top: '16%', size: 4, color: '#E4F6FA' },
  { left: '84%', top: '72%', size: 6, color: '#FFD166' },
  { left: '62%', top: '84%', size: 4, color: '#FFF1B8' },
] as const;

/**
 * V1.1 §2.4 Hero Bust Portrait Stage-Clear Cut-in Overlay (2.0s, skippable after 0.6s).
 * Strictly 61-color forest palette, pixel-stepped geometry, zero <svg>.
 */
export default function PortraitTransitionOverlay({
  engineRef,
}: PortraitTransitionOverlayProps) {
  const snapshot = useGameStore((s) => s.snapshot);

  if (
    snapshot.runPhase !== 'PORTRAIT_TRANSITION' ||
    !snapshot.portraitTransition
  ) {
    return null;
  }

  const info = snapshot.portraitTransition;
  const locale: LocaleId = snapshot.locale === 'zh-CN' ? 'zh-CN' : 'en-US';
  const isEn = locale !== 'zh-CN';
  const hero = HERO_CONFIGS[info.heroId];
  const battleLine = getHeroBattleLine(info.heroId, info.quoteIndex, locale);

  // Progress 0..1 across 2.0s cut-in
  const t = Math.max(0, Math.min(1, info.elapsedSec / Math.max(0.1, info.durationSec)));
  // Smooth ease-out slide for hero portrait (-180px -> 0px over first 0.35s)
  const slideT = Math.min(1, info.elapsedSec / 0.32);
  const easeOut = 1 - Math.pow(1 - slideT, 3);
  const portraitOffsetPx = Math.round(-160 * (1 - easeOut));
  const breathOffsetPx = Math.round(Math.sin(info.elapsedSec * 7.5) * 2);

  // Diagonal pixel-stepped band sweep in from right
  const bandSweepPct = Math.round(Math.min(1, info.elapsedSec / 0.25) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={translateForLocale(locale, 'transition.aria')}
      onClick={() => {
        if (info.canSkip) {
          engineRef.current?.skipPortraitTransition();
        }
      }}
      className={`pointer-events-auto absolute inset-0 z-25 overflow-hidden select-none bg-[#141A16]/95 text-[#F4E6CC] ${
        info.canSkip ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Stepped Diagonal Pixel Theme Curtain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          transform: `translateX(${100 - bandSweepPct}%)`,
        }}
      >
        <div
          className="absolute inset-x-0 top-[14%] h-[72%] border-y-4 border-[#FFD166]"
          style={{ backgroundColor: info.themeHex }}
        />
        {/* Pixel-stepped diagonal top/bottom notch accents */}
        <div
          className="absolute right-0 top-[10%] h-[4%] w-[68%]"
          style={{ backgroundColor: info.themeHex }}
        />
        <div
          className="absolute left-0 bottom-[10%] h-[4%] w-[68%]"
          style={{ backgroundColor: info.themeHex }}
        />
        <div className="absolute inset-x-0 top-[14%] h-1.5 bg-[#FFF1B8]/40" />
        <div className="absolute inset-x-0 bottom-[14%] h-1.5 bg-[#141A16]/50" />
      </div>

      {/* Horizontal Pixel Speed Lines */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {SPEED_LINES.map((line, idx) => (
          <div
            key={idx}
            className="absolute h-[2px]"
            style={{
              top: line.top,
              left: line.left,
              width: line.width,
              backgroundColor: line.color,
              opacity: line.opacity,
            }}
          />
        ))}
        {PIXEL_MOTES.map((m, idx) => (
          <div
            key={idx}
            className="absolute"
            style={{
              left: m.left,
              top: m.top,
              width: `${m.size}px`,
              height: `${m.size}px`,
              backgroundColor: m.color,
              opacity: 0.75,
            }}
          />
        ))}
      </div>

      {/* Main Content Split: Hero Bust Portrait (Left) + Stage Declaration Card (Right) */}
      <div className="relative z-10 flex h-full w-full items-center justify-between gap-4 px-5 py-4 sm:px-10">
        {/* Left: Crisp 160x180 Hero Bust Pixel Portrait */}
        <div
          className="relative flex shrink-0 items-end justify-center"
          style={{
            transform: `translate(${portraitOffsetPx}px, ${breathOffsetPx}px)`,
          }}
        >
          <div
            className="border-2 border-[#FFD166] bg-[#141A16]/55 p-1.5"
            style={{ boxShadow: '4px 4px 0 #2A1A14' }}
          >
            <img
              src={`/assets/portraits/${info.heroId}_portrait.png`}
              alt={isEn ? hero.nameEn : hero.name}
              width={160}
              height={180}
              className="pixel-art block h-[156px] w-[138px] sm:h-[196px] sm:w-[174px]"
            />
          </div>
          <div
            className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap border-2 border-[#3B2621] bg-[#3E2A20] px-2.5 py-0.5 text-[11px] text-[#FFD166]"
            style={{ boxShadow: '2px 2px 0 #141A16' }}
          >
            {isEn ? hero.nameEn : hero.name}
          </div>
        </div>

        {/* Right: Declaration Banner Card */}
        <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-2 sm:gap-3">
          {/* Top Pixel Badge */}
          <div
            className="inline-flex items-center gap-1.5 border-2 border-[#FFD166] bg-[#141A16] px-2.5 py-1 font-pixel-8 text-[10px] tracking-widest text-[#FFD166]"
            style={{ boxShadow: '3px 3px 0 #2A1A14' }}
          >
            <span className="inline-block h-2 w-2 bg-[#FFD166]" />
            <span>{translateForLocale(locale, 'transition.stageClear')}</span>
          </div>

          {/* Next Layer Big Headline */}
          <div
            className="w-full border-2 border-[#3B2621] bg-[#141A16]/90 px-4 py-2.5"
            style={{ boxShadow: '4px 4px 0 #2A1A14' }}
          >
            <div className="font-pixel-12 text-[11px] tracking-wider text-[#B5CF6A]">
              {translateForLocale(locale, 'transition.enteringFloor', {
                floor: info.toFloor,
              })}
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-wider text-[#FFF8E7] sm:text-2xl">
              {info.nextLayerName}
            </h2>
            <p className="mt-1.5 border-t border-[#3B2621] pt-1.5 text-xs text-[#FFF1B8] sm:text-sm">
              {pickL(locale, `“${battleLine}”`, `「${battleLine}」`)}
            </p>
          </div>

          {/* Live Run Score & Hero Level Strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="border-2 border-[#C2973F] bg-[#141A16]/92 px-2.5 py-1 text-[#FFD166]"
              style={{ boxShadow: '2px 2px 0 #2A1A14' }}
            >
              {translateForLocale(locale, 'common.score')}{' '}
              <strong className="font-pixel-tabular text-[#FFF8E7]">
                {info.score.toLocaleString()}
              </strong>
            </span>
            <span
              className="border-2 border-[#86AE4C] bg-[#1E3A2A]/92 px-2.5 py-1 text-[#B5CF6A]"
              style={{ boxShadow: '2px 2px 0 #2A1A14' }}
            >
              {translateForLocale(locale, 'common.level')}{' '}
              <strong className="text-[#FFF1B8]">Lv.{info.heroLevel}</strong>
            </span>
          </div>

          {/* Progress Bar + Skip Hint */}
          <div className="mt-0.5 flex w-full items-center gap-3">
            <div className="h-2 flex-1 border border-[#3B2621] bg-[#141A16]">
              <div
                className="h-full bg-[#FFD166]"
                style={{ width: `${Math.round(t * 100)}%` }}
              />
            </div>
            <span className="shrink-0 font-pixel-12 text-[11px] text-[#DFC9A4]">
              {info.canSkip
                ? translateForLocale(locale, 'transition.skipHint')
                : '...'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
