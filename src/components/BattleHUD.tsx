'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState } from 'react';
import Link from 'next/link';
import ScoreDisplay from '@/components/ScoreDisplay';
import { getDifficultyPreset } from '@/config/difficulty';
import { getWeaponDef } from '@/config/weapons';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameEngineHandle } from '@/game/core/types';
import type { ViewportMetrics } from '@/game/core/Viewport';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

export interface BattleHUDProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
  viewport: ViewportMetrics;
  onReturnLobby?: () => void;
  onOpenSettings?: () => void;
}

const TOTAL_HEARTS = 5;
const SPEAKING_BARS = 5;
const CARD_SLOT_COUNT = 3;

const PIXEL_OUTLINE_SHADOW =
  '1px 1px 0 #141A16, -1px -1px 0 #141A16, 1px -1px 0 #141A16, -1px 1px 0 #141A16';

const HUD_KEYFRAMES_CSS = `
@keyframes voxLowHpEdgePulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.85; }
}
@keyframes voxFeverFullFlash {
  0%, 100% { background-color: #FFD166; box-shadow: 0 0 6px #F5A84A; }
  50% { background-color: #D9584E; box-shadow: 0 0 8px #D9584E; }
}
`;

interface ActiveBuffPillSpec {
  key: string;
  label: string;
  remainingSec: number;
  iconPath: string;
  borderHex: string;
  bgHex: string;
  textHex: string;
}

export default function BattleHUD({
  engineRef,
  viewport,
  onReturnLobby,
  onOpenSettings,
}: BattleHUDProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const debugBarOpen = useGameStore((s) => s.debugBarOpen);
  const telemetryOpen = useGameStore((s) => s.telemetryOpen);
  const grayscale = useGameStore((s) => s.grayscale);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);
  const toggleDebugBar = useGameStore((s) => s.toggleDebugBar);
  const toggleTelemetry = useGameStore((s) => s.toggleTelemetry);
  const toggleGrayscale = useGameStore((s) => s.toggleGrayscale);
  const setMicGuideOpen = useGameStore((s) => s.setMicGuideOpen);
  const setRunSetupOpen = useGameStore((s) => s.setRunSetupOpen);

  const [micSwitching, setMicSwitching] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  const filledHearts =
    snapshot.hp <= 0
      ? 0
      : Math.min(
          TOTAL_HEARTS,
          Math.max(
            1,
            Math.ceil(
              (snapshot.hp / Math.max(1, snapshot.maxHp)) * TOTAL_HEARTS
            )
          )
        );

  const hudScaleCompact = viewport.displayWidth < 920;
  const iconSizePx = hudScaleCompact ? 13 : 16;
  const cardIconSizePx = hudScaleCompact ? 18 : 24;

  const litBars = Math.round(
    Math.max(0, Math.min(1, snapshot.voiceLevel)) * SPEAKING_BARS
  );

  const inspirationRatio = Math.max(
    0,
    Math.min(
      1,
      snapshot.inspirationSec / Math.max(0.1, snapshot.maxInspirationSec)
    )
  );
  const chargeRatio = Math.max(
    0,
    Math.min(1, snapshot.chargeElapsedSec / Math.max(0.1, snapshot.maxChargeSec))
  );

  const handleSelectMic = async () => {
    if (micSwitching) return;
    const engine = engineRef.current;
    if (!engine) return;

    setMicSwitching(true);
    try {
      const ok = await engine.setVoiceInputSource('mic');
      if (ok) {
        useMetaStore.getState().updateSettings({ preferMic: true });
      } else {
        setMicGuideOpen(true);
      }
    } catch {
      setMicGuideOpen(true);
    } finally {
      setMicSwitching(false);
    }
  };

  const handleSelectMock = async () => {
    if (micSwitching) return;
    const engine = engineRef.current;
    if (!engine) return;

    setMicSwitching(true);
    try {
      await engine.setVoiceInputSource('mock');
      useMetaStore.getState().updateSettings({ preferMic: false });
    } finally {
      setMicSwitching(false);
    }
  };

  const isMicMode = snapshot.voiceInputSource === 'mic';
  const isCharging = snapshot.focusState === 'FOCUS_CHARGING';
  const isFocusPaused = snapshot.focusState === 'FOCUS_PAUSED';
  const diffPreset = getDifficultyPreset(snapshot.difficulty);
  const speechShieldPct = Math.round(diffPreset.baseSpeechShieldReduction * 100);
  const wDef = getWeaponDef(snapshot.weaponId);

  const activeBuffPills: ActiveBuffPillSpec[] = [];
  if (snapshot.activeBuffs.overloadRemainingSec > 0) {
    activeBuffPills.push({
      key: 'overload',
      label: '灵感过载',
      remainingSec: snapshot.activeBuffs.overloadRemainingSec,
      iconPath: '/assets/ui/card_charge.png',
      borderHex: '#FFD166',
      bgHex: '#3E2A20',
      textHex: '#FFF1B8',
    });
  }
  if (snapshot.activeBuffs.stormRemainingSec > 0) {
    activeBuffPills.push({
      key: 'storm',
      label: '言灵风暴',
      remainingSec: snapshot.activeBuffs.stormRemainingSec,
      iconPath: '/assets/ui/card_storm.png',
      borderHex: '#86AE4C',
      bgHex: '#1E3A2A',
      textHex: '#B5CF6A',
    });
  }
  if (snapshot.activeBuffs.frostRemainingSec > 0) {
    activeBuffPills.push({
      key: 'frost',
      label: '霜露冻结',
      remainingSec: snapshot.activeBuffs.frostRemainingSec,
      iconPath: '/assets/ui/card_frost.png',
      borderHex: '#A9D8EC',
      bgHex: '#34506A',
      textHex: '#E4F6FA',
    });
  }
  if (snapshot.activeBuffs.speechlessRemainingSec > 0) {
    activeBuffPills.push({
      key: 'speechless',
      label: '哑口无言',
      remainingSec: snapshot.activeBuffs.speechlessRemainingSec,
      iconPath: '/assets/ui/card_speechless.png',
      borderHex: '#C9A2E0',
      bgHex: '#3A2540',
      textHex: '#EBD8F8',
    });
  }

  const subtitlePlaceholder = isMicMode
    ? '真实麦克风已就绪 · 开口即开火 · 按住 Space 蓄力时缓'
    : '按住 V 实时发声 · 按住 Space 蓄力时缓 · 或在调试栏输入模拟语句';

  const fever = snapshot.fever ?? {
    charge: 0,
    active: false,
    remainingSec: 0,
    totalSec: 8,
  };
  const feverRatio = fever.active
    ? Math.max(0, Math.min(1, fever.remainingSec / Math.max(0.1, fever.totalSec)))
    : Math.max(0, Math.min(1, fever.charge));
  const feverFullOrActive = fever.active || fever.charge >= 0.99;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2">
      <style>{HUD_KEYFRAMES_CSS}</style>

      {/* Low-HP Desperation Subtle Red Pulsing Edge Vignette (HP < 30%) */}
      {snapshot.lowHpDesperation && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 border-2 border-[#D9584E]/60"
          style={{
            boxShadow: 'inset 0 0 26px 4px rgba(217, 88, 78, 0.36)',
            animation: 'voxLowHpEdgePulse 1.25s ease-in-out infinite',
          }}
        />
      )}

      {/* Top-Center Frameless Animated Score Display (hugs top sky y < 52px) */}
      <ScoreDisplay />

      {/* TOP EDGE: Single ultra-thin, non-wrapping perimeter row (ZERO center-screen invasion!) */}
      <div className="relative z-10 flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Hearts + HP + Lv + Coins + Kills, with tiny weapon/buff chips underneath */}
          <div className="flex flex-col gap-1">
            <div
              className="flex items-center gap-1.5 border border-[#3B2621] bg-[#141A16]/85 px-2 py-1"
              style={{ boxShadow: '2px 2px 0 rgba(20,26,22,0.75)' }}
            >
              <div className="flex items-center gap-0.5" aria-label="生命值">
                {Array.from({ length: TOTAL_HEARTS }).map((_, idx) => (
                  <img
                    key={idx}
                    src={
                      idx < filledHearts
                        ? '/assets/ui/icon_heart.png'
                        : '/assets/ui/icon_heart_empty.png'
                    }
                    alt=""
                    width={iconSizePx}
                    height={iconSizePx}
                    className="pixel-art"
                  />
                ))}
              </div>

              <span
                className={`font-pixel-12 text-xs leading-none ${
                  snapshot.hp <= snapshot.maxHp * 0.3
                    ? 'text-[#F08A6E]'
                    : 'text-[#F4E6CC]'
                }`}
              >
                {Math.max(0, Math.ceil(snapshot.hp))}/{snapshot.maxHp}
              </span>

              <span className="border border-[#FFD166] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFD166]">
                Lv.{snapshot.heroLevel}
              </span>

              <span className="text-[#5A3D30]">|</span>

              <div className="flex items-center gap-0.5" aria-label="金币">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={iconSizePx - 2}
                  height={iconSizePx - 2}
                  className="pixel-art"
                />
                <span className="text-xs leading-none text-[#FFD166]">
                  {snapshot.coins}
                </span>
              </div>

              <span className="text-[#5A3D30]">|</span>

              <span className="text-xs leading-none text-[#DFC9A4]">
                击杀 <strong className="text-[#B5CF6A]">{snapshot.kills}</strong>
              </span>
            </div>

            {/* Compact secondary tags tucked strictly under top-left */}
            <div className="flex flex-wrap items-center gap-1">
              <div
                className="flex items-center gap-1 bg-[#141A16]/70 px-1.5 py-0.5"
                title={wDef.descriptionZh}
              >
                <img
                  src={wDef.iconPath}
                  alt={wDef.nameZh}
                  width={14}
                  height={12}
                  className="pixel-art h-3 w-3.5 object-contain"
                />
                <span className="text-[10px] leading-none text-[#FFF1B8]">
                  {snapshot.locale === 'en-US' ? wDef.nameEn : wDef.nameZh}
                  {snapshot.weaponRefine > 0 && (
                    <strong className="ml-0.5 text-[#FFD166]">
                      +{snapshot.weaponRefine}
                    </strong>
                  )}
                </span>
              </div>

              {snapshot.heroId === 'feather_ranger' && (
                <div className="flex items-center gap-1 bg-[#141A16]/70 px-1.5 py-0.5">
                  <span className="font-pixel-8 text-[9px] text-[#E39256]">
                    金羽
                  </span>
                  <div className="flex items-center gap-0.5">
                    {Array.from({
                      length: ENGINE_CONSTANTS.RANGER_GOLDEN_COMBO,
                    }).map((_, i) => (
                      <span
                        key={i}
                        className="inline-block h-2 w-2 border border-[#3B2621]"
                        style={{
                          backgroundColor:
                            i < snapshot.rangerCombo ? '#FFD166' : '#2A1A14',
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {snapshot.lowHpDesperation && (
                <div className="animate-pulse border border-[#D9584E] bg-[#6A2430]/92 px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFF1B8]">
                  🔥 背水一战 (+15%暴击/+12%移速)
                </div>
              )}

              {snapshot.speechShieldActive && (
                <div className="flex items-center gap-1 bg-[#1E3A2A]/85 px-1.5 py-0.5 text-[10px] leading-none text-[#9BE0D8]">
                  <span className="inline-block h-1.5 w-1.5 bg-[#9BE0D8]" />
                  <span>护体 -{speechShieldPct}%</span>
                </div>
              )}

              {snapshot.adhd && snapshot.adhd.rageRemainingSec > 0 && (
                <div className="animate-pulse border border-[#D9584E] bg-[#6A2430]/90 px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFF1B8]">
                  💢 怪群暴怒 {Math.ceil(snapshot.adhd.rageRemainingSec)}s
                </div>
              )}

              {activeBuffPills.map((pill) => (
                <div
                  key={pill.key}
                  className="flex items-center gap-1 border px-1.5 py-0.5 text-[10px] leading-none"
                  style={{
                    borderColor: pill.borderHex,
                    backgroundColor: pill.bgHex,
                    color: pill.textHex,
                  }}
                >
                  <img
                    src={pill.iconPath}
                    alt=""
                    width={10}
                    height={10}
                    className="pixel-art shrink-0"
                  />
                  <span>{pill.label}</span>
                  <span className="font-pixel-8 text-[9px]">
                    {pill.remainingSec.toFixed(1)}s
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top-Right: Streamlined Single-Row Controls + Collapsible Tools Menu */}
          <div className="pointer-events-auto relative flex items-center justify-end gap-1">
            <div className="flex items-center border border-[#5A3D30] bg-[#141A16]/90">
              <button
                type="button"
                onClick={() => void handleSelectMic()}
                disabled={micSwitching}
                className={`flex cursor-pointer items-center gap-1 px-1.5 py-1 text-[11px] leading-none ${
                  isMicMode
                    ? snapshot.micActive
                      ? 'bg-[#2C5234] text-[#FFF8E7]'
                      : 'bg-[#3E2A20] text-[#FFD166]'
                    : 'text-[#DFC9A4] hover:bg-[#1F2A22] hover:text-[#FFF1B8]'
                }`}
                title="切换到真实麦克风输入"
              >
                <img
                  src="/assets/ui/icon_mic.png"
                  alt=""
                  width={11}
                  height={11}
                  className="pixel-art shrink-0"
                />
                <span>{micSwitching && !isMicMode ? '连接中' : '真实麦'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSelectMock()}
                disabled={micSwitching}
                className={`cursor-pointer border-l border-[#3B2621] px-1.5 py-1 text-[11px] leading-none ${
                  !isMicMode
                    ? 'bg-[#3E2A20] text-[#FFD166]'
                    : 'text-[#B8946A] hover:bg-[#1F2A22] hover:text-[#F4E6CC]'
                }`}
                title="切换到文本模拟输入模式"
              >
                模拟
              </button>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className={`flex cursor-pointer items-center gap-1 border px-1.5 py-1 text-[11px] leading-none ${
                snapshot.runPhase === 'PAUSED'
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                  : 'border-[#5A3D30] bg-[#141A16]/88 text-[#DFC9A4] hover:border-[#FFD166]'
              }`}
              title="暂停 / 继续 (Esc)"
            >
              <img
                src="/assets/ui/icon_pause.png"
                alt=""
                width={9}
                height={9}
                className="pixel-art shrink-0"
              />
              <span>暂停</span>
            </button>

            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="cursor-pointer border border-[#C2973F] bg-[#3E2A20]/90 px-1.5 py-1 text-[11px] leading-none text-[#FFD166] hover:border-[#FFD166]"
              title="切换模式 / 重新开局"
            >
              模式
            </button>

            {onReturnLobby && (
              <button
                type="button"
                onClick={onReturnLobby}
                className="cursor-pointer border border-[#5A3D30] bg-[#3B2621]/90 px-1.5 py-1 text-[11px] leading-none text-[#FFF1B8] hover:border-[#FFD166]"
                title="返回树下营地"
              >
                营地
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="cursor-pointer border border-[#5A3D30] bg-[#141A16]/88 px-1.5 py-1 text-[11px] leading-none text-[#FFD166] hover:border-[#FFD166]"
                title="音频、BYOK 与镜头设置"
                aria-label="打开设置"
              >
                ⚙
              </button>
            )}

            <button
              type="button"
              onClick={() => setToolsOpen((v) => !v)}
              className={`cursor-pointer border px-1.5 py-1 text-[11px] leading-none ${
                toolsOpen || debugBarOpen
                  ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#B5CF6A]'
                  : 'border-[#5A3D30] bg-[#141A16]/88 text-[#DFC9A4] hover:border-[#FFD166]'
              }`}
              title="展开/收起音乐与调试工具"
            >
              工具
            </button>

            {/* Compact Dropdown for Secondary & Dev Controls (never clutters main HUD!) */}
            {toolsOpen && (
              <div
                className="absolute right-0 top-7 z-30 flex w-[136px] flex-col gap-1 border-2 border-[#5A3D30] bg-[#141A16]/96 p-1.5 text-[11px]"
                style={{ boxShadow: '3px 3px 0 #141A16' }}
              >
                <button
                  type="button"
                  onClick={() => engineRef.current?.setBgmMuted(!snapshot.bgmMuted)}
                  className="cursor-pointer border border-[#3B2621] bg-[#1F2A22] px-2 py-1 text-left text-[#B5CF6A] hover:border-[#FFD166]"
                >
                  {snapshot.bgmMuted ? '🔇 BGM：关' : '🎵 BGM：开'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleDebugBar();
                    setToolsOpen(false);
                  }}
                  className="cursor-pointer border border-[#3B2621] bg-[#1F2A22] px-2 py-1 text-left text-[#FFD166] hover:border-[#FFD166]"
                >
                  {debugBarOpen ? '隐藏调试栏' : '展开调试栏'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.resetSession();
                    setToolsOpen(false);
                  }}
                  className="cursor-pointer border border-[#3B2621] bg-[#1F2A22] px-2 py-1 text-left text-[#F08A6E] hover:border-[#FFD166]"
                >
                  ↺ 重开本局 (R)
                </button>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleDebugPolygon()}
                    className={`cursor-pointer border py-0.5 text-center ${
                      snapshot.debugPolygon
                        ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                        : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4]'
                    }`}
                    title="可行走区域"
                  >
                    P
                  </button>
                  <button
                    type="button"
                    onClick={toggleGrayscale}
                    className={`cursor-pointer border py-0.5 text-center ${
                      grayscale
                        ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4]'
                    }`}
                    title="灰度检查"
                  >
                    G
                  </button>
                  <button
                    type="button"
                    onClick={toggleTelemetry}
                    className={`cursor-pointer border py-0.5 text-center ${
                      telemetryOpen
                        ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4]'
                    }`}
                    title="F3 遥测"
                  >
                    F3
                  </button>
                </div>
                <Link
                  href="/dev/style"
                  className="border border-[#3B2621] bg-[#3B2621] px-2 py-1 text-center text-[#FFD166] hover:border-[#FFD166]"
                >
                  像素画廊
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* L0 Tutorial Guided Banner ONLY (never shown during real runs!) */}
        {snapshot.tutorial && (
          <div className="flex justify-center">
            <div
              role="region"
              aria-label="L0 新手教学引导"
              className="pointer-events-auto w-full border-2 border-[#FFD166] bg-[#141A16]/94 p-0.5 text-[#F4E6CC]"
              style={{
                maxWidth: hudScaleCompact ? '430px' : '540px',
                boxShadow: '3px 3px 0 #2A1A14',
              }}
            >
              <div className="border border-[#5A3D30] bg-[#1F2A22]/96 px-3 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFD166]">
                      教学 {snapshot.tutorial.step}/{snapshot.tutorial.totalSteps}
                    </span>
                    <span className="text-xs font-bold text-[#FFF1B8]">
                      {snapshot.locale === 'en-US'
                        ? snapshot.tutorial.titleEn
                        : snapshot.tutorial.titleZh}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {snapshot.tutorial.progressText && (
                      <span
                        className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none ${
                          snapshot.tutorial.completed
                            ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                            : 'border-[#5F94B8] bg-[#253C4F] text-[#E4F6FA]'
                        }`}
                      >
                        {snapshot.tutorial.progressText}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => engineRef.current?.skipTutorial()}
                      className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-1.5 py-0.5 text-[10px] leading-none text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
                    >
                      跳过教学
                    </button>
                  </div>
                </div>

                <div className="mt-1 text-xs leading-snug text-[#FFF8E7] sm:text-sm">
                  {snapshot.locale === 'en-US'
                    ? snapshot.tutorial.promptEn
                    : snapshot.tutorial.promptZh}
                </div>

                {snapshot.tutorial.highlightKeyword && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                      反驳关键词：
                    </span>
                    <span className="animate-pulse border-2 border-[#FFD166] bg-[#6A2430] px-2 py-0.5 text-xs font-bold leading-none text-[#FFF1B8]">
                      「{snapshot.tutorial.highlightKeyword}」
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Brief Transparent Opening Headline (NO dark modal box covering the screen!) */}
      {!runSetupOpen &&
        (snapshot.runPhase === 'LAYER_INTRO' ||
          snapshot.runPhase === 'RUN_INTRO') &&
        snapshot.layerIntroTitle && (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4 text-center"
            style={{ textShadow: '2px 2px 0 #141A16, -2px -2px 0 #141A16' }}
          >
            <div>
              <div className="font-pixel-12 text-lg tracking-wider text-[#FFD166] sm:text-2xl">
                {snapshot.layerIntroTitle}
              </div>
            </div>
          </div>
        )}

      {/* Bottom Area: Bottom-Left Inspiration Gauge + Bottom-Center Compact Subtitle + Bottom-Right 3-Slot Card Hand */}
      <div className="relative flex w-full items-end justify-center pb-0.5">
        {/* Bottom-Left: Speech Fever Thin Gauge + Inspiration Gauge */}
        <div className="absolute bottom-0.5 left-0 flex flex-col gap-1">
          {/* Minimal Speech Fever Charge Bar */}
          <div
            className="flex flex-col gap-0.5 border bg-[#141A16]/85 px-2 py-1"
            style={{
              borderColor: feverFullOrActive ? '#D9584E' : '#5A3D30',
            }}
          >
            <div className="flex items-center justify-between gap-2 leading-none">
              <span
                className={`font-pixel-8 text-[9px] ${
                  feverFullOrActive
                    ? 'animate-pulse text-[#FFF1B8]'
                    : 'text-[#F5A84A]'
                }`}
              >
                {fever.active
                  ? `🔥 沸腾 ${fever.remainingSec.toFixed(1)}s`
                  : '🔥 语流沸腾'}
              </span>
              <span
                className={`font-pixel-8 text-[9px] ${
                  feverFullOrActive ? 'text-[#FFD166]' : 'text-[#DFC9A4]'
                }`}
              >
                {fever.active ? '×1.25' : `${Math.round(feverRatio * 100)}%`}
              </span>
            </div>

            <div
              className="relative h-1.5 w-24 overflow-hidden border bg-[#1F2A22] sm:w-32"
              style={{
                borderColor: feverFullOrActive ? '#FFD166' : '#5A3D30',
              }}
              aria-label="语流沸腾充能条"
            >
              <div
                className="h-full transition-[width] duration-100"
                style={{
                  width: `${Math.round(feverRatio * 100)}%`,
                  backgroundColor: feverFullOrActive ? '#FFD166' : '#E07A3A',
                  animation: feverFullOrActive
                    ? 'voxFeverFullFlash 450ms ease-in-out infinite'
                    : undefined,
                }}
              />
            </div>
          </div>

          {/* Inspiration Gauge */}
          <div
            className="flex flex-col gap-1 border border-[#3B2621] bg-[#141A16]/85 px-2 py-1"
            style={{
              borderColor: snapshot.chargeUnlocked ? '#FFD166' : '#3B2621',
            }}
          >
            <div className="flex items-center justify-between gap-2 leading-none">
              <span
                className={`font-pixel-8 text-[9px] ${
                  snapshot.chargeUnlocked ? 'text-[#FFD166]' : 'text-[#A9D8EC]'
                }`}
              >
                {snapshot.chargeUnlocked ? 'Space 屏息咏唱' : 'Space 时缓'}
              </span>
              <span className="font-pixel-8 text-[9px] text-[#F4E6CC]">
                {snapshot.inspirationSec.toFixed(1)}s
              </span>
            </div>

            <div
              className="relative h-2.5 w-24 overflow-hidden border bg-[#1F2A22] sm:w-32"
              style={{
                borderColor: snapshot.chargeUnlocked ? '#FFD166' : '#5F94B8',
              }}
              aria-label="灵感槽"
            >
              <div
                className="h-full"
                style={{
                  width: `${Math.round(inspirationRatio * 100)}%`,
                  backgroundColor: isCharging ? '#FFD166' : '#5F94B8',
                }}
              >
                <div
                  className="h-[35%] w-full"
                  style={{
                    backgroundColor: isCharging ? '#FFF1B8' : '#A9D8EC',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-Center: Compact Focus/Charge Cue + Parchment Subtitle Strip */}
        <div className="flex max-w-[48%] flex-col items-center gap-1">
          {isFocusPaused && (
            <div
              className="text-center text-[11px] leading-tight text-[#A9D8EC]"
              style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
            >
              ⏳ 时缓思考中… 松开 Space 立刻开火
            </div>
          )}

          {isCharging && (
            <div className="flex flex-col items-center gap-0.5">
              <span
                className="text-[11px] leading-tight text-[#FFD166]"
                style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
              >
                ⚡ 蓄力 {snapshot.chargeElapsedSec.toFixed(1)}s /{' '}
                {Math.round(snapshot.maxChargeSec)}s — 松开释放！
              </span>
              <div className="h-1.5 w-44 border border-[#5A3D30] bg-[#141A16]">
                <div
                  className="h-full bg-[#FFD166]"
                  style={{ width: `${Math.round(chargeRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div
            className={`flex max-w-full items-center gap-2 border-2 px-2.5 py-1 ${
              snapshot.speaking
                ? 'border-[#FFD166] bg-[#F4E6CC]'
                : 'border-[#3B2621] bg-[#DFC9A4]/92'
            }`}
            style={{
              boxShadow: '2px 2px 0 rgba(20,26,22,0.75)',
            }}
          >
            <img
              src="/assets/ui/icon_mic.png"
              alt=""
              width={14}
              height={14}
              className="pixel-art shrink-0"
            />

            <div
              className="flex h-3 shrink-0 items-end gap-0.5"
              aria-hidden="true"
            >
              {Array.from({ length: SPEAKING_BARS }).map((_, i) => {
                const active = snapshot.speaking && i < Math.max(1, litBars);
                return (
                  <span
                    key={i}
                    className="inline-block w-1"
                    style={{
                      height: `${4 + i * 2}px`,
                      backgroundColor: active
                        ? i >= 3
                          ? '#E07A3A'
                          : '#3F6E3A'
                        : '#B8946A',
                    }}
                  />
                );
              })}
            </div>

            <span
              className={`truncate text-xs sm:text-sm ${
                snapshot.lastSubtitle ? 'text-[#2A1A14]' : 'text-[#5A3D30]'
              }`}
            >
              {snapshot.lastSubtitle || subtitlePlaceholder}
            </span>
          </div>
        </div>

        {/* Bottom-Right: 3-Slot Ultimate Card Hand + Auto-Cast Toggle */}
        <div className="pointer-events-auto absolute bottom-0.5 right-0 flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <span className="bg-[#141A16]/80 px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#DFC9A4]">
              绝招手牌
            </span>
            <button
              type="button"
              onClick={() => {
                const next = !snapshot.autoCastCards;
                engineRef.current?.setAutoCastCards(next);
                useMetaStore.getState().updateSettings({ autoCastCards: next });
              }}
              className={`cursor-pointer border px-1.5 py-0.5 text-[10px] leading-none ${
                snapshot.autoCastCards
                  ? 'border-[#FFD166] bg-[#3E2A20]/95 text-[#FFD166]'
                  : 'border-[#5A3D30] bg-[#141A16]/85 text-[#B8946A] hover:border-[#DFC9A4]'
              }`}
            >
              自动: {snapshot.autoCastCards ? '开' : '关'}
            </button>
          </div>

          <div className="flex items-end gap-1" aria-label="绝招手牌槽位">
            {Array.from({ length: CARD_SLOT_COUNT }).map((_, slotIdx) => {
              const card = snapshot.cards[slotIdx] ?? null;
              const keyLabel = slotIdx + 1;

              if (!card) {
                return (
                  <div
                    key={slotIdx}
                    className={`relative flex flex-col items-center justify-center border border-dashed border-[#3B2621] bg-[#141A16]/70 ${
                      hudScaleCompact
                        ? 'h-[42px] w-[46px]'
                        : 'h-[54px] w-[60px]'
                    }`}
                    title={`绝招槽位 ${keyLabel}（空）`}
                  >
                    <span className="absolute left-1 top-0.5 font-pixel-8 text-[8px] leading-none text-[#7A5638]">
                      {keyLabel}
                    </span>
                    <span className="font-pixel-8 text-[10px] text-[#5A3D30]">
                      —
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => engineRef.current?.castCardSlot(slotIdx)}
                  title={`${card.badge} ${card.name} [按键 ${keyLabel}]`}
                  className={`relative flex cursor-pointer flex-col items-center justify-between border-2 px-1 py-1 text-center active:translate-y-px ${
                    hudScaleCompact
                      ? 'h-[44px] w-[48px]'
                      : 'h-[56px] w-[64px]'
                  } ${
                    card.legendary
                      ? 'border-[#FFD166] bg-[#3E2A20]/95 text-[#FFF1B8]'
                      : 'border-[#C2973F] bg-[#1F2A22]/95 text-[#F4E6CC] hover:border-[#FFD166]'
                  }`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 border px-1 font-pixel-8 text-[8px] leading-none ${
                      card.legendary
                        ? 'border-[#FFD166] bg-[#6A2430] text-[#FFF1B8]'
                        : 'border-[#5A3D30] bg-[#141A16] text-[#FFD166]'
                    }`}
                  >
                    {keyLabel}
                  </span>

                  {card.legendary && (
                    <span className="absolute right-0.5 top-0.5 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                      ★
                    </span>
                  )}

                  <img
                    src={card.iconPath}
                    alt={card.name}
                    width={cardIconSizePx}
                    height={cardIconSizePx}
                    className="pixel-art mt-1 shrink-0"
                  />

                  <span className="w-full truncate text-[9px] leading-none">
                    {card.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
