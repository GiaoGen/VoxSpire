'use client';

import React, { useState } from 'react';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameEngineHandle } from '@/game/core/types';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
import type { VoiceState } from '@/voice/types';

interface TelemetryOverlayProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

function fpsColorClass(fps: number): string {
  if (fps >= 55) return 'text-[#B5CF6A] border-[#5C8C3E] bg-[#1E3A2A]';
  if (fps >= 40) return 'text-[#FFD166] border-[#E07A3A] bg-[#3E2A20]';
  return 'text-[#F08A6E] border-[#D9584E] bg-[#6A2430]';
}

function noveltyColorClass(ratio: number): string {
  if (ratio >= 0.8) return 'text-[#B5CF6A]';
  if (ratio >= 0.4) return 'text-[#FFD166]';
  return 'text-[#F08A6E]';
}

function latencyColorClass(ms: number | null): string {
  if (ms === null) return 'text-[#B8946A]';
  if (ms <= 1200) return 'text-[#B5CF6A]';
  if (ms <= 2000) return 'text-[#FFD166]';
  return 'text-[#F08A6E]';
}

function vadStateClass(state: VoiceState): string {
  switch (state) {
    case 'speaking':
      return 'border-[#5C8C3E] bg-[#1E3A2A] text-[#B5CF6A]';
    case 'charging':
      return 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]';
    case 'paused_focus':
      return 'border-[#5F94B8] bg-[#34506A] text-[#E4F6FA]';
    case 'listening':
      return 'border-[#4FAFAE] bg-[#1F2A22] text-[#9BE0D8]';
    case 'error':
      return 'border-[#D9584E] bg-[#6A2430] text-[#F08A6E]';
    default:
      return 'border-[#5A3D30] bg-[#1F2A22] text-[#B8946A]';
  }
}

function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return `${Math.round(ms)}ms`;
}

export default function TelemetryOverlay({ engineRef }: TelemetryOverlayProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const toggleTelemetry = useGameStore((s) => s.toggleTelemetry);
  const { pickL } = useT();
  const [exportStatus, setExportStatus] = useState<'idle' | 'exported'>('idle');

  const { telemetry } = snapshot;
  const { vad } = telemetry;
  const u = telemetry.lastUtterance;

  const monsterCap = ENGINE_CONSTANTS.MAX_MONSTERS;
  const monsterPct = Math.min(
    100,
    Math.round((telemetry.monsterCount / monsterCap) * 100)
  );

  const handleExportJson = () => {
    const report = engineRef.current?.exportPlaytestReport();
    if (!report) return;

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19);
    const filename = `voxspire-playtest-${timestamp}.json`;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setExportStatus('exported');
    window.setTimeout(() => setExportStatus('idle'), 2000);
  };

  return (
    <aside
      aria-label="F3 Developer Telemetry Overlay"
      className="pointer-events-auto absolute right-2 top-9 z-30 flex max-h-[calc(100%-52px)] w-[328px] max-w-[calc(100%-16px)] flex-col border-2 border-[#5A3D30] bg-[#141A16]/95 text-[#DFC9A4] shadow-[4px_4px_0_#2A1A14]"
    >
      {/* Header (pinned) */}
      <div className="flex shrink-0 items-center justify-between border-b-2 border-[#3B2621] bg-[#1F2A22] px-2.5 py-1.5">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 bg-[#FFD166]" />
          <span className="font-pixel-12 text-xs tracking-wide text-[#FFD166]">
            {pickL('F3 · LIVE TELEMETRY', 'F3 · 实时遥测 TELEMETRY')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`border px-1.5 py-0.5 font-pixel-12 text-xs leading-none ${fpsColorClass(
              telemetry.fps
            )}`}
          >
            {Math.round(telemetry.fps)} FPS
          </span>
          <button
            type="button"
            onClick={toggleTelemetry}
            className="cursor-pointer border border-[#5A3D30] bg-[#3B2621] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#F4E6CC] hover:bg-[#563A2B]"
            title={pickL('Close F3 Telemetry', '关闭 F3 遥测')}
          >
            ×
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        style={{ scrollbarColor: '#5A3D30 #141A16', scrollbarWidth: 'thin' }}
      >
      {/* Core Engine Metrics */}
      <div className="grid grid-cols-3 gap-1.5 border-b-2 border-[#3B2621] p-2.5 text-xs">
        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">FRAME</div>
          <div className="mt-0.5 text-[#F4E6CC]">
            {telemetry.frameTimeMs.toFixed(1)}ms
          </div>
        </div>
        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">EFF DT</div>
          <div className="mt-0.5 text-[#F4E6CC]">
            {telemetry.effectiveDtMs.toFixed(1)}ms
          </div>
        </div>
        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">
            TIMESCALE
          </div>
          <div className="mt-0.5 text-[#FFD166]">
            {telemetry.timeScale.toFixed(2)}×
          </div>
        </div>

        <div className="col-span-3 border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="flex items-center justify-between">
            <span className="font-pixel-8 text-[10px] text-[#B8946A]">
              MONSTERS
            </span>
            <span
              className={
                telemetry.monsterCount >= monsterCap
                  ? 'text-[#F08A6E]'
                  : 'text-[#F4E6CC]'
              }
            >
              {telemetry.monsterCount} / {monsterCap}
            </span>
          </div>
          <div className="mt-1 h-2 w-full border border-[#3B2621] bg-[#141A16]">
            <div
              className="h-full"
              style={{
                width: `${monsterPct}%`,
                backgroundColor:
                  telemetry.monsterCount >= 25
                    ? '#D9584E'
                    : telemetry.monsterCount >= 16
                    ? '#F5A84A'
                    : '#86AE4C',
              }}
            />
          </div>
        </div>

        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">PROJ</div>
          <div className="mt-0.5 text-[#93BCE6]">
            {telemetry.projectileCount}
          </div>
        </div>
        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">
            PARTICLES
          </div>
          <div className="mt-0.5 text-[#C9A2E0]">{telemetry.particleCount}</div>
        </div>
        <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <div className="font-pixel-8 text-[10px] text-[#B8946A]">COINS</div>
          <div className="mt-0.5 text-[#FFD166]">{telemetry.coinCount}</div>
        </div>

        <div className="col-span-3 flex items-center justify-between border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <span className="font-pixel-8 text-[10px] text-[#B8946A]">
            LIGHT OF SPEECH RADIUS
          </span>
          <span className="text-[#FFF1B8]">
            {Math.round(telemetry.lightRadius)} px
          </span>
        </div>

        {telemetry.rendererInfo && (
          <div className="col-span-3 flex items-center justify-between border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <span className="font-pixel-8 text-[10px] text-[#B8946A]">
              RENDERER
            </span>
            <span className="font-pixel-8 text-[10px] text-[#9BE0D8]">
              {telemetry.rendererInfo}
            </span>
          </div>
        )}
      </div>

      {/* VAD & STT Diagnostics (Stage 2 + Gate 1 Baseline) */}
      <div className="space-y-1.5 border-b-2 border-[#3B2621] p-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-pixel-8 text-[10px] tracking-wider text-[#A9D8EC]">
            VAD & STT DIAGNOSTICS
          </span>
          <span
            className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none ${
              vad.echoGuardActive
                ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                : 'border-[#3B2621] bg-[#1F2A22] text-[#B8946A]'
            }`}
          >
            ECHO GUARD: {vad.echoGuardActive ? 'ON' : 'OFF'}
          </span>
        </div>

        <div className="flex items-center justify-between border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
          <span className="font-pixel-8 text-[10px] text-[#B8946A]">
            VAD STATE
          </span>
          <span
            className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none ${vadStateClass(
              vad.state
            )}`}
          >
            {vad.state}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              NOISE FLOOR
            </div>
            <div className="mt-0.5 text-[#DFC9A4]">
              {vad.noiseFloor.toFixed(4)}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              THRESHOLD
            </div>
            <div className="mt-0.5 text-[#A9D8EC]">
              {vad.openThreshold.toFixed(4)}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">RMS</div>
            <div className="mt-0.5 text-[#F4E6CC]">{vad.rms.toFixed(4)}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              STT P50
            </div>
            <div
              className={`mt-0.5 ${latencyColorClass(vad.sttLatencyP50Ms)}`}
            >
              {formatMs(vad.sttLatencyP50Ms)}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              STT P90
            </div>
            <div
              className={`mt-0.5 ${latencyColorClass(vad.sttLatencyP90Ms)}`}
            >
              {formatMs(vad.sttLatencyP90Ms)}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              IN-FLIGHT
            </div>
            <div className="mt-0.5 text-[#F4E6CC]">
              {vad.inFlightStt}
              {vad.consecutiveFailures > 0 && (
                <span className="ml-1 text-[#F08A6E]">
                  (err:{vad.consecutiveFailures})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border border-[#5C8C3E] bg-[#1E3A2A]/85 px-2 py-1">
          <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
            EST. VINE / MIN
          </span>
          <span className="text-[#FFF1B8]">
            {telemetry.estimatedVineEnergyPerMin.toFixed(1)}
          </span>
        </div>
      </div>

      {/* AI Brain & Bubbles Telemetry (Stage 3) */}
      <div className="space-y-1.5 border-b-2 border-[#3B2621] p-2.5 text-xs">
        <div className="flex items-center justify-between gap-1">
          <span className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
            AI BRAIN & BUBBLES
          </span>
          <div className="flex items-center gap-1">
            <span
              className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none uppercase ${
                telemetry.aiSource === 'llm'
                  ? 'border-[#5C8C3E] bg-[#1E3A2A] text-[#B5CF6A]'
                  : telemetry.aiSource === 'fallback'
                  ? 'border-[#E07A3A] bg-[#3E2A20] text-[#FFD166]'
                  : 'border-[#5A3D30] bg-[#1F2A22] text-[#B8946A]'
              }`}
            >
              {telemetry.aiSource}
            </span>
            {telemetry.aiInFlight && (
              <span className="border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]">
                IN-FLIGHT
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              BUBBLES
            </div>
            <div className="mt-0.5 text-[#A9D8EC]">
              {telemetry.activeBubblesCount}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              BREAKS
            </div>
            <div className="mt-0.5 text-[#FFD166]">
              {snapshot.defenseBreaks}
            </div>
          </div>
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
            <div className="font-pixel-8 text-[10px] text-[#B8946A]">
              WOW CD
            </div>
            <div
              className={`mt-0.5 ${
                telemetry.wowCooldownRemainingSec > 0
                  ? 'text-[#F5A84A]'
                  : 'text-[#B5CF6A]'
              }`}
            >
              {telemetry.wowCooldownRemainingSec.toFixed(1)}s
            </div>
          </div>
        </div>
      </div>

      {/* Last Utterance Breakdown */}
      <div className="border-b-2 border-[#3B2621] p-2.5 text-xs">
        <div className="mb-1.5 flex items-center justify-between gap-1">
          <span className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
            {pickL('LAST UTTERANCE', 'LAST UTTERANCE · 语句密度解析')}
          </span>
          {u && (
            <div className="flex flex-wrap items-center gap-1">
              <span
                className={`border px-1 py-0.5 font-pixel-8 text-[10px] leading-none ${
                  u.isValid
                    ? 'border-[#5C8C3E] bg-[#1E3A2A] text-[#B5CF6A]'
                    : 'border-[#A8383E] bg-[#6A2430] text-[#F08A6E]'
                }`}
              >
                {u.isValid ? 'VALID' : 'FILLER'}
              </span>
              {u.isCrit && (
                <span className="border border-[#FFD166] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFD166]">
                  ★ CRIT
                </span>
              )}
              {u.isCharged && (
                <span className="border border-[#F5A84A] bg-[#563A2B] px-1 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]">
                  ⚡ {(u.chargeSec ?? 0).toFixed(1)}s
                </span>
              )}
              {u.isWow && (
                <span className="border border-[#F7B3BE] bg-[#6A2430] px-1 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]">
                  ✦ WOW
                </span>
              )}
            </div>
          )}
        </div>

        {!u ? (
          <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-2 text-[11px] leading-snug text-[#B8946A]">
            {pickL(
              'No settled utterances yet — speak via Live Mic or send mock text in Debug Bar.',
              '尚无已结算语句 — 请开启真实麦克风说话，或通过下方 DebugVoiceBar 发送模拟文本。'
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
              <div className="flex items-center justify-between font-pixel-8 text-[10px] text-[#B8946A]">
                <span>RAW</span>
                {u.sttLatencyMs !== undefined && (
                  <span className={latencyColorClass(u.sttLatencyMs)}>
                    {u.source ?? 'mock'} · {Math.round(u.sttLatencyMs)}ms
                  </span>
                )}
              </div>
              <div className="mt-0.5 break-words text-[#F4E6CC]">
                {u.rawText || '—'}
              </div>
            </div>
            <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
              <div className="font-pixel-8 text-[10px] text-[#B8946A]">
                CLEAN
              </div>
              <div className="mt-0.5 break-words text-[#DFC9A4]">
                {u.cleanText || pickL('(empty)', '(空)')}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
                <div className="font-pixel-8 text-[10px] text-[#B8946A]">
                  UNITS
                </div>
                <div className="mt-0.5 text-[#F4E6CC]">
                  {u.contentUnitsCount}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
                <div className="font-pixel-8 text-[10px] text-[#B8946A]">
                  NOVELTY
                </div>
                <div
                  className={`mt-0.5 ${noveltyColorClass(u.noveltyRatio)}`}
                >
                  {Math.round(u.noveltyRatio * 100)}%
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1">
                <div className="font-pixel-8 text-[10px] text-[#B8946A]">
                  BULLETS
                </div>
                <div className="mt-0.5 text-[#FFD166]">{u.bulletCount}</div>
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#1F2A22] px-2 py-1.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-pixel-8 text-[10px] text-[#B8946A]">
                  CONVERTED WORDS ({u.convertedWords.length})
                </span>
              </div>
              {u.convertedWords.length === 0 ? (
                <div className="text-[11px] text-[#B8946A]">
                  {pickL('(no converted tokens)', '(无转化词条)')}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {u.convertedWords.map((word, idx) => (
                    <span
                      key={`${word}-${idx}`}
                      className="border border-[#5A3D30] bg-[#3B2621] px-1.5 py-0.5 text-[11px] leading-none text-[#FFD166]"
                    >
                      {word}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      </div>

      {/* Footer (pinned): Export Playtest Report JSON */}
      <div className="shrink-0 border-t-2 border-[#3B2621] bg-[#1F2A22] p-2">
        <button
          type="button"
          onClick={handleExportJson}
          className={`w-full cursor-pointer border-2 px-3 py-1.5 text-xs active:translate-y-px ${
            exportStatus === 'exported'
              ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
              : 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8] hover:bg-[#563A2B]'
          }`}
          title={pickL(
            'Export playtest JSON report (P50/P90 latency, bullet density, telemetry baseline)',
            '导出包含延迟 P50/P90、字弹密度、藤蔓能量基线的试玩 JSON 日志'
          )}
        >
          {exportStatus === 'exported'
            ? pickL('✓ Exported Playtest JSON', '✓ 已导出试玩日志 JSON')
            : pickL('Export Playtest JSON', '导出试玩日志 JSON')}
        </button>
      </div>
    </aside>
  );
}
