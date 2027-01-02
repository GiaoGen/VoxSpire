'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getDifficultyPreset } from '@/config/difficulty';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';

const PIXEL_SCORE_SHADOW =
  '2px 0 0 #2A1A14, -2px 0 0 #2A1A14, 0 2px 0 #2A1A14, 0 -2px 0 #2A1A14, 2px 2px 0 #141A16, -2px 2px 0 #141A16, 2px -2px 0 #141A16, -2px -2px 0 #141A16';

const PIXEL_SUB_SHADOW =
  '1px 1px 0 #141A16, -1px -1px 0 #141A16, 1px -1px 0 #141A16, -1px 1px 0 #141A16';

const TIER3_STAR_PARTICLES = [
  { tx: '-64px', ty: '-20px', color: '#FFF8E7', size: 4, delay: '0ms' },
  { tx: '64px', ty: '-18px', color: '#FFD166', size: 4, delay: '20ms' },
  { tx: '-48px', ty: '18px', color: '#F5A84A', size: 3, delay: '35ms' },
  { tx: '50px', ty: '16px', color: '#F08A6E', size: 3, delay: '15ms' },
  { tx: '-26px', ty: '-28px', color: '#FFD166', size: 3, delay: '45ms' },
  { tx: '28px', ty: '-26px', color: '#FFF1B8', size: 4, delay: '10ms' },
  { tx: '-74px', ty: '2px', color: '#F7B3BE', size: 3, delay: '50ms' },
  { tx: '76px', ty: '-2px', color: '#FFD166', size: 3, delay: '30ms' },
  { tx: '-14px', ty: '24px', color: '#FFF8E7', size: 3, delay: '60ms' },
  { tx: '18px', ty: '22px', color: '#F5A84A', size: 4, delay: '40ms' },
] as const;

const SCORE_KEYFRAMES_CSS = `
@keyframes voxScoreTier1 {
  0% { transform: scale(1); }
  45% { transform: scale(1.08); }
  100% { transform: scale(1); }
}
@keyframes voxScoreTier2 {
  0% { transform: scale(1) rotate(0deg); color: #FFF8E7; }
  22% { transform: scale(1.35) rotate(-3deg); color: #FFF8E7; }
  48% { transform: scale(1.22) rotate(3deg); color: #FFF1B8; }
  74% { transform: scale(1.08) rotate(-1.5deg); color: #FFD166; }
  100% { transform: scale(1) rotate(0deg); color: #FFD166; }
}
@keyframes voxScoreTier3 {
  0% {
    transform: scale(1) rotate(0deg);
    color: #FFF8E7;
    text-shadow: 0 0 12px #FFF8E7, 2px 2px 0 #2A1A14, -2px -2px 0 #2A1A14;
  }
  16% {
    transform: scale(1.58) rotate(-4deg);
    color: #FFF8E7;
    text-shadow: 0 0 16px #FFD166, 2px 0 0 #E07A3A, -2px 0 0 #E07A3A, 0 2px 0 #D9584E, 0 -2px 0 #D9584E;
  }
  34% {
    transform: scale(1.46) rotate(4deg);
    color: #FFD166;
    text-shadow: 0 0 14px #D9584E, 2px 0 0 #D9584E, -2px 0 0 #D9584E, 0 2px 0 #A8383E, 0 -2px 0 #A8383E;
  }
  52% {
    transform: scale(1.32) rotate(-3deg);
    color: #FFF1B8;
    text-shadow: 0 0 12px #E07A3A, 2px 0 0 #A8383E, -2px 0 0 #A8383E, 0 2px 0 #2A1A14, 0 -2px 0 #2A1A14;
  }
  72% {
    transform: scale(1.16) rotate(2deg);
    color: #FFD166;
    text-shadow: 0 0 8px #F5A84A, 2px 2px 0 #2A1A14, -2px -2px 0 #2A1A14;
  }
  100% {
    transform: scale(1) rotate(0deg);
    color: #FFD166;
  }
}
@keyframes voxScoreReasonFloat {
  0% { opacity: 0; transform: translateY(6px) scale(0.9); }
  14% { opacity: 1; transform: translateY(0px) scale(1.06); }
  72% { opacity: 1; transform: translateY(-6px) scale(1); }
  100% { opacity: 0; transform: translateY(-16px) scale(0.96); }
}
@keyframes voxScoreStarBurst {
  0% { opacity: 1; transform: translate(0px, 0px) scale(1.1); }
  65% { opacity: 0.95; }
  100% { opacity: 0; transform: translate(var(--vox-tx), var(--vox-ty)) scale(0.35); }
}
`;

function formatShortTimer(sec: number): string {
  const safe = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

interface ActiveBurstView {
  nonce: number;
  tier: 1 | 2 | 3;
  delta: number;
  tag: string;
  accentHex: string;
}

export default function ScoreDisplay() {
  const snapshot = useGameStore((s) => s.snapshot);
  const { isEn, t } = useT();
  const targetScore = Math.max(0, Math.floor(snapshot.score));
  const lastScoreBurst = snapshot.lastScoreBurst;

  const [displayScore, setDisplayScore] = useState<number>(targetScore);
  const [burstView, setBurstView] = useState<ActiveBurstView | null>(null);
  const [reasonView, setReasonView] = useState<ActiveBurstView | null>(null);

  const displayScoreRef = useRef<number>(targetScore);
  const prevTargetRef = useRef<number>(targetScore);
  const lastBurstIdRef = useRef<string | null>(null);
  const burstNonceRef = useRef<number>(0);

  // Smooth requestAnimationFrame rolling score counter
  useEffect(() => {
    const startValue = displayScoreRef.current;
    const prevTarget = prevTargetRef.current;
    prevTargetRef.current = targetScore;

    if (targetScore === startValue) return;

    let rafId = 0;

    // Instant reset when starting a fresh run
    if (targetScore < startValue) {
      displayScoreRef.current = targetScore;
      rafId = requestAnimationFrame(() => {
        setDisplayScore(targetScore);
      });
      return () => {
        cancelAnimationFrame(rafId);
      };
    }

    const delta = targetScore - startValue;
    const durationMs = Math.max(220, Math.min(680, 220 + delta * 0.55));
    let startTs = 0;
    const shouldPulseTier1 =
      targetScore > prevTarget &&
      delta < 100 &&
      (!lastScoreBurst || lastScoreBurst.id === lastBurstIdRef.current);
    let tier1Queued = false;

    const step = (ts: number) => {
      if (startTs === 0) {
        startTs = ts;
        if (shouldPulseTier1 && !tier1Queued) {
          tier1Queued = true;
          burstNonceRef.current += 1;
          const nonce = burstNonceRef.current;
          setBurstView((prev) =>
            prev && prev.tier >= 2
              ? prev
              : {
                  nonce,
                  tier: 1,
                  delta,
                  tag: '',
                  accentHex: '#FFD166',
                }
          );
        }
      }
      const t = Math.min(1, (ts - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = Math.round(startValue + delta * eased);
      displayScoreRef.current = nextVal;
      setDisplayScore(nextVal);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        displayScoreRef.current = targetScore;
        setDisplayScore(targetScore);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [targetScore, lastScoreBurst]);

  // Trigger 3-tier burst animations + floating reason toast from snapshot.lastScoreBurst
  useEffect(() => {
    if (!lastScoreBurst) return;
    if (lastScoreBurst.id === lastBurstIdRef.current) return;
    lastBurstIdRef.current = lastScoreBurst.id;

    burstNonceRef.current += 1;
    const nextView: ActiveBurstView = {
      nonce: burstNonceRef.current,
      tier: lastScoreBurst.tier,
      delta: Math.max(0, Math.round(lastScoreBurst.delta)),
      tag: lastScoreBurst.tag,
      accentHex: lastScoreBurst.accentHex || '#FFD166',
    };

    let clearAnimTimer: number | undefined;
    let clearReasonTimer: number | undefined;

    const rafId = requestAnimationFrame(() => {
      setBurstView(nextView);

      const animMs =
        nextView.tier === 3 ? 520 : nextView.tier === 2 ? 320 : 240;
      clearAnimTimer = window.setTimeout(() => {
        setBurstView((cur) => (cur?.nonce === nextView.nonce ? null : cur));
      }, animMs);

      if (nextView.tier >= 2) {
        setReasonView(nextView);
        const reasonMs = nextView.tier === 3 ? 1650 : 1500;
        clearReasonTimer = window.setTimeout(() => {
          setReasonView((cur) => (cur?.nonce === nextView.nonce ? null : cur));
        }, reasonMs);
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (clearAnimTimer !== undefined) {
        window.clearTimeout(clearAnimTimer);
      }
      if (clearReasonTimer !== undefined) {
        window.clearTimeout(clearReasonTimer);
      }
    };
  }, [lastScoreBurst]);

  if (snapshot.tutorial) {
    return null;
  }

  const diffPreset = getDifficultyPreset(snapshot.difficulty);
  const feverActive = Boolean(snapshot.fever?.active);
  const hasCombo = snapshot.speechCombo >= 2;
  const formattedScore = displayScore.toLocaleString('en-US');

  const activeTier: 0 | 1 | 2 | 3 = burstView ? burstView.tier : 0;
  const scoreAnimationStyle: React.CSSProperties =
    activeTier === 3
      ? {
          animation: 'voxScoreTier3 450ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
        }
      : activeTier === 2
        ? {
            animation: 'voxScoreTier2 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
          }
        : activeTier === 1
          ? {
              animation: 'voxScoreTier1 200ms ease-out forwards',
            }
          : {};

  // Build ultra-thin 10px status sub-line
  const adhd = snapshot.mode === 'free' ? snapshot.adhd : null;
  const waveText =
    snapshot.mode === 'topic'
      ? `W${snapshot.wave}/${snapshot.totalWaves ?? 9}`
      : `W${snapshot.wave}`;

  const renderTier3Particles = (burst: ActiveBurstView) => {
    if (burst.tier !== 3) return null;
    return (
      <div
        key={`sparks-${burst.nonce}`}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        {TIER3_STAR_PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="absolute block"
            style={
              {
                width: `${p.size}px`,
                height: `${p.size}px`,
                backgroundColor: p.color,
                boxShadow: '1px 1px 0 #2A1A14',
                animation: `voxScoreStarBurst 520ms ease-out ${p.delay} forwards`,
                '--vox-tx': p.tx,
                '--vox-ty': p.ty,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    );
  };

  return (
    <div
      aria-label={t('score.aria')}
      className="pointer-events-none absolute top-1 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center select-none"
    >
      <style>{SCORE_KEYFRAMES_CSS}</style>

      {/* Main Frameless Score Row + Inline Right Combo / Fever Flame Tag */}
      <div className="relative flex items-center justify-center leading-none">
        {burstView && renderTier3Particles(burstView)}

        <span
          key={burstView ? `score-anim-${burstView.nonce}` : 'score-steady'}
          className="font-pixel-tabular inline-block text-2xl tracking-wider text-[#FFD166] sm:text-3xl"
          style={{
            textShadow: PIXEL_SCORE_SHADOW,
            ...scoreAnimationStyle,
          }}
        >
          {formattedScore}
        </span>

        {/* Inline Right Fever / Combo Flame Badge (anchored right of digits so score stays dead-center) */}
        {(feverActive || hasCombo) && (
          <div
            className="absolute left-full top-1/2 ml-2 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap leading-none"
            style={{ textShadow: PIXEL_SUB_SHADOW }}
          >
            {feverActive && (
              <span className="font-pixel-tabular animate-pulse text-[11px] text-[#FFF1B8] sm:text-xs">
                {t('score.feverMult')}
              </span>
            )}
            {hasCombo && (
              <span className="font-pixel-tabular text-[11px] text-[#F5A84A]">
                ×{snapshot.comboMult.toFixed(1)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Ultra-thin Status Sub-line */}
      <div
        className="mt-0.5 flex items-center gap-1 whitespace-nowrap font-pixel-12 text-[11px] leading-none text-[#DFC9A4]"
        style={{ textShadow: PIXEL_SUB_SHADOW }}
      >
        {adhd ? (
          <>
            <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
              {waveText}
            </span>
            <span className="text-[#8A6244]">·</span>
            <span className="max-w-[140px] truncate text-[#FFF1B8]">
              {adhd.seedEmoji} {adhd.currentNode}
            </span>
            <span className="text-[#8A6244]">·</span>
            <span className="font-pixel-tabular text-[#A9D8EC]">
              {t('score.drift', { pct: adhd.currentDrift })}
            </span>
            {adhd.streak >= 2 && (
              <>
                <span className="text-[#8A6244]">·</span>
                <span className="font-pixel-tabular text-[#FFD166]">
                  {t('score.streak', { count: adhd.streak })}
                </span>
              </>
            )}
            {snapshot.remainingTimeSec !== null && (
              <>
                <span className="text-[#8A6244]">·</span>
                <span
                  className={`font-pixel-tabular ${
                    snapshot.isFinalCountdown
                      ? 'animate-pulse text-[#F08A6E]'
                      : 'text-[#A9D8EC]'
                  }`}
                >
                  ⏱{formatShortTimer(snapshot.remainingTimeSec)}
                </span>
              </>
            )}
          </>
        ) : (
          <>
            <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
              {waveText}
            </span>
            {snapshot.runPhase === 'COMBAT' && (
              <>
                <span className="text-[#8A6244]">·</span>
                <span className="font-pixel-tabular text-[#F4E6CC]">
                  {formatShortTimer(snapshot.waveTimeRemainingSec)}
                </span>
              </>
            )}
            {snapshot.remainingTimeSec !== null && (
              <>
                <span className="text-[#8A6244]">·</span>
                <span
                  className={`font-pixel-tabular ${
                    snapshot.isFinalCountdown
                      ? 'animate-pulse text-[#F08A6E]'
                      : 'text-[#A9D8EC]'
                  }`}
                >
                  ⏱{formatShortTimer(snapshot.remainingTimeSec)}
                </span>
              </>
            )}
            <span className="text-[#8A6244]">·</span>
            <span style={{ color: diffPreset.accentHex }}>
              {isEn ? diffPreset.badgeEn : diffPreset.badgeZh}
            </span>
          </>
        )}
      </div>

      {/* Tier 2 / Tier 3 Frameless Bright Floating Score Reason Toast */}
      {reasonView && (
        <div
          key={`reason-${reasonView.nonce}`}
          className={`pointer-events-none absolute top-full mt-0.5 whitespace-nowrap font-pixel-12 leading-none ${
            reasonView.tier === 3
              ? 'text-sm tracking-wide sm:text-base'
              : 'text-xs sm:text-sm'
          }`}
          style={{
            color:
              reasonView.tier === 3
                ? '#FFF8E7'
                : reasonView.accentHex || '#FFD166',
            textShadow:
              reasonView.tier === 3
                ? '0 0 10px #D9584E, 2px 2px 0 #2A1A14, -2px -2px 0 #2A1A14'
                : PIXEL_SCORE_SHADOW,
            animation: `voxScoreReasonFloat ${
              reasonView.tier === 3 ? 1650 : 1500
            }ms ease-out forwards`,
          }}
        >
          +{reasonView.delta} {reasonView.tag}
        </div>
      )}
    </div>
  );
}
