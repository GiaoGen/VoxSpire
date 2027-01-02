'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import type { GameEngineHandle } from '@/game/core/types';
import type { MessageKey } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';

interface CombatFeedRailProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const PIXEL_OUTLINE_SHADOW =
  '1px 1px 0 #141A16, -1px -1px 0 #141A16, 1px -1px 0 #141A16, -1px 1px 0 #141A16, 0 2px 3px rgba(20,26,22,0.85)';

const CARD_EFFECT_DESC_KEY: Record<string, MessageKey> = {
  meteor: 'feed.cardMeteorDesc',
  storm: 'feed.cardStormDesc',
  frost: 'feed.cardFrostDesc',
};

/**
 * V1.2 In-Viewport Right-Side Transparent Floating Feed.
 * - Mounted INSIDE the battlefield viewport on the right edge (zero external window!).
 * - Text items have NO container box and NO opaque background, and auto-fade out after ~3.8s.
 * - Mid-combat Skill Card drops render the COMPLETE pixel card briefly on the right side (~4.2s)
 *   before fading away into the bottom-right hand.
 */
export default function CombatFeedRail({ engineRef }: CombatFeedRailProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const setMicGuideOpen = useGameStore((s) => s.setMicGuideOpen);
  const { t, pickL } = useT();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Lightweight 250ms tick only while there are live floating items so fade-outs & expiry are snappy
  const hasLiveItems = snapshot.combatFeed.length > 0;
  useEffect(() => {
    if (!hasLiveItems) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [hasLiveItems]);

  if (snapshot.runPhase === 'WAVE_REST') {
    return null;
  }

  const isMicMode = snapshot.voiceInputSource === 'mic';
  const liveItems = snapshot.combatFeed
    .filter((item) => item.expiresAtMs > nowMs)
    .slice(0, 4);

  if (liveItems.length === 0 && !snapshot.sttNotice && !snapshot.activeSpark) {
    return null;
  }

  return (
    <div
      aria-label={t('feed.railAria')}
      className="pointer-events-none absolute right-3 top-14 bottom-20 z-20 flex w-[210px] flex-col items-end justify-start gap-2.5 overflow-hidden text-right sm:w-[250px]"
    >
      {/* Non-blocking STT Notice (compact transparent floating text + inline quick action) */}
      {snapshot.sttNotice && (
        <div className="pointer-events-auto flex flex-col items-end gap-1">
          <div
            className="text-[11px] leading-snug text-[#F5A84A]"
            style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
          >
            ⚠ {snapshot.sttNotice}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMicGuideOpen(true)}
              className="cursor-pointer border border-[#FFD166] bg-[#141A16]/75 px-1.5 py-0.5 text-[11px] text-[#FFD166]"
            >
              {t('feed.micGuide')}
            </button>
            {isMicMode && (
              <button
                type="button"
                onClick={() =>
                  void engineRef.current?.setVoiceInputSource('mock')
                }
                className="cursor-pointer border border-[#5F94B8] bg-[#141A16]/75 px-1.5 py-0.5 text-[11px] text-[#A9D8EC]"
              >
                {t('feed.switchMock')}
              </button>
            )}
            <button
              type="button"
              onClick={() => engineRef.current?.dismissSttNotice()}
              className="cursor-pointer border border-[#5A3D30] bg-[#141A16]/75 px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#DFC9A4]"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Gentle ephemeral speaking spark (pure transparent outlined text) */}
      {snapshot.activeSpark && (
        <div
          className="text-xs leading-snug text-[#FFF1B8]"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <span className="font-pixel-12 text-[11px] text-[#B5CF6A]">
            {t('feed.sparkPrefix')}{' '}
          </span>
          {snapshot.activeSpark}
        </div>
      )}

      {/* Ephemeral Right-Side Floating Items (Auto-Fade after ~3.8-4.2s) */}
      {liveItems.map((item) => {
        const remainingMs = Math.max(0, item.expiresAtMs - nowMs);
        const opacity =
          remainingMs < 750 ? Math.max(0.08, remainingMs / 750) : 1;

        // Complete Visual Skill Card Popup on the right edge!
        if (item.kind === 'card' && item.card) {
          const card = item.card;
          const descKey = CARD_EFFECT_DESC_KEY[card.kind];
          return (
            <div
              key={item.id}
              className="w-[184px] border-2 bg-[#1F2A22]/94 p-2 text-left transition-opacity duration-200"
              style={{
                opacity,
                borderColor: card.legendary ? '#FFD166' : '#C2973F',
                boxShadow: card.legendary
                  ? 'inset 0 0 0 1px #FFF1B8, 3px 3px 0 #141A16'
                  : '3px 3px 0 #141A16',
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-pixel-12 text-[11px] text-[#FFD166]">
                  {item.title}
                </span>
                {card.legendary && (
                  <span className="font-pixel-8 text-[9px] text-[#FFF1B8]">
                    {t('common.legendary')}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#FFD166] bg-[#141A16]">
                  <img
                    src={card.iconPath}
                    alt={card.name}
                    width={32}
                    height={32}
                    className="pixel-art h-8 w-8 object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-[#FFF8E7]">
                    {card.name}
                  </div>
                  <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#B5CF6A]">
                    {card.badge}
                  </div>
                </div>
              </div>

              <p className="mt-1.5 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                {descKey ? t(descKey) : t('feed.cardFallbackDesc')}
              </p>
              {card.quoteSnippet && (
                <div className="mt-1 truncate font-pixel-12 text-[11px] text-[#FFD166]">
                  {pickL(`“${card.quoteSnippet}”`, `「${card.quoteSnippet}」`)}
                </div>
              )}
            </div>
          );
        }

        // Pure Container-Free, Background-Free Floating Pixel Text!
        return (
          <div
            key={item.id}
            className="max-w-full transition-opacity duration-200"
            style={{ opacity, textShadow: PIXEL_OUTLINE_SHADOW }}
          >
            <div className="flex items-center justify-end gap-1.5">
              {item.points !== undefined && item.points > 0 && (
                <span className="font-pixel-tabular text-xs text-[#FFD166]">
                  +{item.points}
                </span>
              )}
              <span
                className="font-pixel-12 text-[11px]"
                style={{ color: item.accentHex }}
              >
                {item.title}
              </span>
            </div>
            {item.body && (
              <div className="mt-0.5 break-words text-xs leading-snug text-[#FFF8E7]">
                {item.body}
              </div>
            )}
            {item.keywords && item.keywords.length > 0 && (
              <div className="mt-0.5 font-pixel-12 text-[11px] text-[#FFD166]">
                {item.keywords.map((kw) => `#${kw}`).join(' ')}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
