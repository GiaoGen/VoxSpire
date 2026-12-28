'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState } from 'react';
import Link from 'next/link';
import { getWeaponDef } from '@/config/weapons';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameEngineHandle } from '@/game/core/types';
import type { ViewportMetrics } from '@/game/core/Viewport';
import { useGameStore } from '@/store/useGameStore';

export interface BattleHUDProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
  viewport: ViewportMetrics;
  onReturnLobby?: () => void;
  onOpenSettings?: () => void;
}

const TOTAL_HEARTS = 5;
const SPEAKING_BARS = 5;
const CARD_SLOT_COUNT = 3;

interface ActiveBuffPillSpec {
  key: string;
  label: string;
  remainingSec: number;
  iconPath: string;
  borderHex: string;
  bgHex: string;
  textHex: string;
}

function formatCountdown(sec: number): string {
  const safe = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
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

  const iconSizePx = 16 * Math.min(2, viewport.scale);
  const hudScaleCompact = viewport.scale <= 1;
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
      if (!ok) {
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
    } finally {
      setMicSwitching(false);
    }
  };

  const isMicMode = snapshot.voiceInputSource === 'mic';
  const isCharging = snapshot.focusState === 'FOCUS_CHARGING';
  const isFocusPaused = snapshot.focusState === 'FOCUS_PAUSED';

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

  const cardIconSizePx = hudScaleCompact ? 16 : 24;

  const elitesCleared = Math.max(
    0,
    snapshot.elitesTotal - snapshot.elitesRemaining
  );
  const supplyPct = Math.round(
    Math.max(0, Math.min(1, snapshot.supplyProgress)) * 100
  );
  const topicScoreMet = snapshot.score >= snapshot.targetFloorScore;
  const topicElitesMet = snapshot.elitesRemaining <= 0;
  const needMoreTopicScore =
    snapshot.mode === 'topic' &&
    snapshot.floor < 4 &&
    topicElitesMet &&
    !topicScoreMet &&
    snapshot.runPhase === 'COMBAT';

  const boss = snapshot.boss;
  const bossHpRatio = boss
    ? Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)))
    : 0;
  const bossShieldRatio =
    boss && boss.maxShieldHp > 0
      ? Math.max(0, Math.min(1, boss.shieldHp / boss.maxShieldHp))
      : 0;

  const subtitlePlaceholder = isMicMode
    ? '真实麦克风已就绪 · 开口即开火 · 按住 Space 蓄力时缓'
    : '按住 V 实时发声 · 按住 Space 蓄力时缓 · 或在下方输入模拟语句';

  const formattedScore = String(Math.max(0, Math.floor(snapshot.score))).padStart(
    6,
    '0'
  );

  const modeCenterPill = (
    <div className="flex flex-col items-center gap-1">
      {/* Main Real-time Score Readout */}
      <div
        className="flex items-center gap-2 border-2 border-[#FFD166] bg-[#141A16]/94 px-3 py-0.5 leading-none"
        style={{ boxShadow: '2px 2px 0 #2A1A14' }}
        aria-label="实时总分"
      >
        <span className="font-pixel-8 text-[9px] tracking-widest text-[#DFC9A4]">
          SCORE
        </span>
        <span
          className={`font-pixel-12 tracking-wider text-[#FFD166] ${
            hudScaleCompact ? 'text-sm' : 'text-base'
          }`}
        >
          {formattedScore}
        </span>
        {snapshot.speechCombo >= 2 && (
          <span className="border border-[#E07A3A] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[9px] text-[#FFF1B8]">
            ×{snapshot.comboMult.toFixed(1)}
          </span>
        )}
      </div>

      {/* Mode Sub-bar */}
      {snapshot.mode === 'free' ? (
        <div
          className={`flex items-center gap-1.5 border px-2 py-0.5 leading-none ${
            snapshot.isFinalCountdown
              ? 'animate-pulse border-[#D9584E] bg-[#6A2430]/95 text-[#FFF1B8]'
              : 'border-[#5A3D30] bg-[#141A16]/90 text-[#DFC9A4]'
          }`}
          style={{ boxShadow: '2px 2px 0 #2A1A14' }}
        >
          <span className="text-[10px] text-[#B5CF6A]">
            无尽 · Wave {snapshot.wave}
          </span>
          <span className="text-[#5A3D30]">|</span>
          <span className="font-pixel-8 text-[9px] text-[#F5A84A]">
            威胁 Lv.{snapshot.threatLevel}
          </span>
          <span className="text-[#5A3D30]">|</span>
          <div className="flex items-center gap-1" title="下次金币补给进度">
            <span className="font-pixel-8 text-[9px] text-[#9BE0D8]">补给</span>
            <div className="h-1.5 w-10 border border-[#3B2621] bg-[#1F2A22]">
              <div
                className="h-full bg-[#FFD166]"
                style={{ width: `${supplyPct}%` }}
              />
            </div>
          </div>
          {snapshot.remainingTimeSec !== null && (
            <>
              <span className="text-[#5A3D30]">|</span>
              <span className="font-pixel-8 text-[10px] text-[#FFD166]">
                ⏱ {formatCountdown(snapshot.remainingTimeSec)}
              </span>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-1">
          <div
            className={`flex items-center gap-1.5 border px-2 py-0.5 leading-none ${
              topicScoreMet && topicElitesMet && snapshot.floor < 4
                ? 'animate-pulse border-[#FFD166] bg-[#3E2A20]/95 text-[#FFF8E7]'
                : 'border-[#C2973F] bg-[#141A16]/92 text-[#FFF1B8]'
            }`}
            style={{ boxShadow: '2px 2px 0 #2A1A14' }}
          >
            <span className="font-pixel-8 text-[10px] text-[#FFD166]">
              ⚔ L{snapshot.floor}
            </span>
            <span className="max-w-[110px] truncate text-[10px] text-[#DFC9A4]">
              {snapshot.topicTitle || '议题闯关'}
            </span>
            {snapshot.floor < 4 && (
              <>
                <span className="text-[#5A3D30]">|</span>
                <span className="whitespace-nowrap text-[10px]">
                  晋级{' '}
                  <strong
                    className={
                      topicScoreMet ? 'text-[#B5CF6A]' : 'text-[#FFD166]'
                    }
                  >
                    {snapshot.score.toLocaleString()}/
                    {snapshot.targetFloorScore.toLocaleString()}
                  </strong>
                </span>
              </>
            )}
            {snapshot.elitesTotal > 0 && (
              <>
                <span className="text-[#5A3D30]">|</span>
                <span className="whitespace-nowrap text-[10px] text-[#DFC9A4]">
                  精英{' '}
                  <strong
                    className={
                      topicElitesMet ? 'text-[#B5CF6A]' : 'text-[#F5A84A]'
                    }
                  >
                    {elitesCleared}/{snapshot.elitesTotal}
                  </strong>
                </span>
              </>
            )}
          </div>

          {needMoreTopicScore && (
            <div
              role="status"
              className="border border-[#FFD166] bg-[#3E2A20]/95 px-2 py-0.5 text-[10px] leading-none text-[#FFF1B8]"
            >
              ✦ 继续深度阐述，凑足晋级分！
            </div>
          )}

          {snapshot.elitesShaken && (
            <div
              role="status"
              className="animate-pulse border border-[#FFD166] bg-[#3E2A20]/95 px-2 py-0.5 text-[10px] leading-none text-[#FFD166]"
            >
              ⚡ 它们开始动摇了！
            </div>
          )}
        </div>
      )}

      {/* Delayed AI Content Value Bonus Flyout */}
      {snapshot.recentBonusPopup && (
        <div
          key={snapshot.recentBonusPopup.id}
          role="status"
          className="border-2 border-[#FFD166] bg-[#3E2A20]/95 px-2.5 py-0.5 text-[11px] leading-none text-[#FFF1B8]"
          style={{ boxShadow: '2px 2px 0 #141A16' }}
        >
          ✦ AI内容评价「{snapshot.recentBonusPopup.tag}」{' '}
          <strong className="text-[#FFD166]">
            +{snapshot.recentBonusPopup.points}
          </strong>
        </div>
      )}
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2">
      {/* Top Bar: Left Stats + Right Action Strip */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Hearts, HP, Coins, Kills, Ranger Combo, Speech Shield */}
          <div className="flex flex-col gap-1.5">
            <div
              className="flex flex-wrap items-center gap-2 border-2 border-[#3B2621] bg-[#141A16]/92 px-2 py-1"
              style={{ boxShadow: '2px 2px 0 #2A1A14' }}
            >
              {/* 5 Pixel Hearts */}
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

              {/* Exact HP Text */}
              <span
                className={`font-pixel-12 leading-none ${
                  snapshot.hp <= snapshot.maxHp * 0.3
                    ? 'text-[#F08A6E]'
                    : 'text-[#F4E6CC]'
                } ${hudScaleCompact ? 'text-xs' : 'text-sm'}`}
              >
                {Math.max(0, Math.ceil(snapshot.hp))}/{snapshot.maxHp}
              </span>

              {/* Hero Infinite Level Gold Badge */}
              <span className="border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFD166]">
                Lv.{snapshot.heroLevel}
              </span>

              <span className="text-[#5A3D30]">|</span>

              {/* Pixel Coin Icon & Count */}
              <div className="flex items-center gap-1" aria-label="金币">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={iconSizePx}
                  height={iconSizePx}
                  className="pixel-art"
                />
                <span
                  className={`leading-none text-[#FFD166] ${
                    hudScaleCompact ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {snapshot.coins}
                </span>
              </div>

              <span className="text-[#5A3D30]">|</span>

              {/* Kills */}
              <span
                className={`leading-none text-[#DFC9A4] ${
                  hudScaleCompact ? 'text-xs' : 'text-sm'
                }`}
              >
                击杀{' '}
                <strong className="text-[#B5CF6A]">{snapshot.kills}</strong>
              </span>

              <span className="text-[#5A3D30]">|</span>

              {/* Defense Breaks */}
              <span
                className={`leading-none text-[#DFC9A4] ${
                  hudScaleCompact ? 'text-xs' : 'text-sm'
                }`}
              >
                破防{' '}
                <strong className="text-[#FFD166]">
                  {snapshot.defenseBreaks}
                </strong>
              </span>
            </div>

            {/* Secondary Status Row: Equipped Weapon + Ranger Combo + Speech Shield */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(() => {
                const wDef = getWeaponDef(snapshot.weaponId);
                return (
                  <div
                    className="flex items-center gap-1 border border-[#5A3D30] bg-[#141A16]/90 px-1.5 py-0.5"
                    title={wDef.descriptionZh}
                  >
                    <img
                      src={wDef.iconPath}
                      alt={wDef.nameZh}
                      width={16}
                      height={14}
                      className="pixel-art h-3.5 w-4 object-contain"
                    />
                    <span className="text-[10px] leading-none text-[#FFF1B8]">
                      {snapshot.locale === 'en-US' ? wDef.nameEn : wDef.nameZh}
                      {snapshot.weaponRefine > 0 && (
                        <strong className="ml-1 text-[#FFD166]">
                          +{snapshot.weaponRefine}
                        </strong>
                      )}
                    </span>
                  </div>
                );
              })()}

              {snapshot.heroId === 'feather_ranger' && (
                <div className="flex items-center gap-1 border border-[#6B3320] bg-[#141A16]/90 px-2 py-0.5">
                  <span className="font-pixel-8 text-[10px] text-[#E39256]">
                    金羽连击
                  </span>
                  <div className="flex items-center gap-0.5">
                    {Array.from({
                      length: ENGINE_CONSTANTS.RANGER_GOLDEN_COMBO,
                    }).map((_, i) => {
                      const filled = i < snapshot.rangerCombo;
                      return (
                        <span
                          key={i}
                          className="inline-block h-2.5 w-2.5 border border-[#3B2621]"
                          style={{
                            backgroundColor: filled ? '#FFD166' : '#2A1A14',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {snapshot.speechShieldActive && (
                <div className="flex items-center gap-1 border border-[#4FAFAE] bg-[#1E3A2A]/95 px-2 py-0.5 text-[11px] leading-none text-[#9BE0D8]">
                  <span className="inline-block h-2 w-2 bg-[#9BE0D8]" />
                  <span>言灵护体 -30%</span>
                </div>
              )}
            </div>
          </div>

          {/* Top-Right: Mic/Mock Toggle, BGM, Pause, Mode, P/G/F3/R Controls, Style Gallery */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
            <div className="flex items-center border border-[#5A3D30] bg-[#141A16]/95">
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
                title="切换到真实麦克风输入（若未授权将弹出引导）"
              >
                <img
                  src="/assets/ui/icon_mic.png"
                  alt=""
                  width={12}
                  height={12}
                  className="pixel-art shrink-0"
                />
                <span>{micSwitching && !isMicMode ? '连接中...' : '真实麦'}</span>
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
                  : 'border-[#5A3D30] bg-[#141A16]/90 text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]'
              }`}
              title="快捷键 Esc：暂停 / 继续攀登"
            >
              <img
                src="/assets/ui/icon_pause.png"
                alt=""
                width={10}
                height={10}
                className="pixel-art shrink-0"
              />
              <span>暂停</span>
            </button>

            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="flex cursor-pointer items-center gap-1 border border-[#C2973F] bg-[#3E2A20]/95 px-1.5 py-1 text-[11px] leading-none text-[#FFD166] hover:border-[#FFD166] hover:bg-[#563A2B]"
              title="打开模式切换与重新开局面板"
            >
              <img
                src="/assets/ui/icon_settings.png"
                alt=""
                width={10}
                height={10}
                className="pixel-art shrink-0"
              />
              <span>模式</span>
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.setBgmMuted(!snapshot.bgmMuted)}
              className={`cursor-pointer border px-1.5 py-1 text-[11px] leading-none ${
                snapshot.bgmMuted
                  ? 'border-[#5A3D30] bg-[#2A1A14]/90 text-[#B8946A] hover:border-[#DFC9A4]'
                  : 'border-[#86AE4C] bg-[#1E3A2A]/95 text-[#B5CF6A] hover:border-[#FFD166]'
              }`}
              title="开关森林战斗背景音乐（BGM）"
            >
              {snapshot.bgmMuted ? 'BGM关' : 'BGM开'}
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleDebugPolygon()}
              className={`cursor-pointer border px-1.5 py-1 text-[11px] leading-none ${
                snapshot.debugPolygon
                  ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                  : 'border-[#5A3D30] bg-[#141A16]/90 text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]'
              }`}
              title="快捷键 P：切换可行走多边形与刷怪点"
            >
              P
            </button>

            <button
              type="button"
              onClick={toggleGrayscale}
              className={`cursor-pointer border px-1.5 py-1 text-[11px] leading-none ${
                grayscale
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                  : 'border-[#5A3D30] bg-[#141A16]/90 text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]'
              }`}
              title="快捷键 G：灰度可读性检查"
            >
              G
            </button>

            <button
              type="button"
              onClick={toggleTelemetry}
              className={`cursor-pointer border px-1.5 py-1 text-[11px] leading-none ${
                telemetryOpen
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                  : 'border-[#5A3D30] bg-[#141A16]/90 text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]'
              }`}
              title="快捷键 F3：开关实时遥测面板"
            >
              F3
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.resetSession()}
              className="cursor-pointer border border-[#5A3D30] bg-[#141A16]/90 px-1.5 py-1 text-[11px] leading-none text-[#DFC9A4] hover:border-[#F08A6E] hover:text-[#FFF1B8]"
              title="快捷键 R：立即重新开战"
            >
              R
            </button>

            {!debugBarOpen && (
              <button
                type="button"
                onClick={toggleDebugBar}
                className="cursor-pointer border border-[#86AE4C] bg-[#1E3A2A]/95 px-1.5 py-1 text-[11px] leading-none text-[#B5CF6A] hover:bg-[#2C5234]"
                title="快捷键 Shift+D：展开语音调试栏"
              >
                调试栏
              </button>
            )}

            {onReturnLobby && (
              <button
                type="button"
                onClick={onReturnLobby}
                className="cursor-pointer border border-[#C2973F] bg-[#3B2621]/95 px-1.5 py-1 text-[11px] leading-none text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#563A2B]"
                title="返回树下营地大厅"
              >
                🏕 营地
              </button>
            )}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex cursor-pointer items-center gap-1 border border-[#5A3D30] bg-[#141A16]/90 px-1.5 py-1 text-[11px] leading-none text-[#FFD166] hover:border-[#FFD166] hover:bg-[#3E2A20]"
                title="打开音频、BYOK 与教学设置"
                aria-label="打开设置"
              >
                <img
                  src="/assets/ui/icon_settings.png"
                  alt=""
                  width={10}
                  height={10}
                  className="pixel-art shrink-0"
                />
                <span>⚙</span>
              </button>
            )}

            <Link
              href="/dev/style"
              className="border border-[#5A3D30] bg-[#3B2621]/95 px-1.5 py-1 text-[11px] leading-none text-[#FFD166] hover:border-[#FFD166] hover:bg-[#563A2B]"
            >
              画廊
            </Link>
          </div>
        </div>

        {/* Top-Center: L0 Tutorial Banner OR Mode Timer/Topic + Boss Bar + Wow Banner + Buffs */}
        <div className="flex flex-col items-center gap-1">
          {snapshot.tutorial ? (
            <div
              role="region"
              aria-label="L0 新手教学引导"
              className="pointer-events-auto w-full border-2 border-[#FFD166] bg-[#141A16]/95 p-0.5 text-[#F4E6CC]"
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
                      title="跳过新手教学，直接进入树下营地"
                    >
                      跳过教学
                    </button>
                  </div>
                </div>

                <div
                  className={`mt-1 leading-snug text-[#FFF8E7] ${
                    hudScaleCompact ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {snapshot.locale === 'en-US'
                    ? snapshot.tutorial.promptEn
                    : snapshot.tutorial.promptZh}
                </div>

                {snapshot.tutorial.highlightKeyword && (
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                      反驳关键词：
                    </span>
                    <span
                      className="animate-pulse border-2 border-[#FFD166] bg-[#6A2430] px-2 py-0.5 text-xs font-bold leading-none text-[#FFF1B8]"
                      style={{
                        boxShadow: '0 0 0 1px #E07A3A, 2px 2px 0 #141A16',
                      }}
                    >
                      「{snapshot.tutorial.highlightKeyword}」
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            modeCenterPill
          )}

          {/* Boss Shield & HP Bar */}
          {boss && (
            <div
              className={`w-full border-2 bg-[#141A16]/94 px-2.5 py-1.5 ${
                boss.stunned ? 'border-[#FFD166]' : 'border-[#A8383E]'
              }`}
              style={{
                maxWidth: hudScaleCompact ? '290px' : '380px',
                boxShadow: '3px 3px 0 #2A1A14',
              }}
              aria-label="Boss 状态栏"
            >
              <div className="flex items-center justify-between gap-2 leading-none">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="truncate text-xs font-bold text-[#FFD166]">
                    👑 {boss.name}
                  </span>
                  <span className="shrink-0 border border-[#5A3D30] bg-[#3B2621] px-1 py-0.5 font-pixel-8 text-[9px] text-[#DFC9A4]">
                    Phase {boss.phase}/{boss.totalPhases}
                  </span>
                </div>

                {boss.stunned ? (
                  <span className="shrink-0 animate-pulse border border-[#FFD166] bg-[#6A2430] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#FFF1B8]">
                    ✦ 眩晕破盾！
                  </span>
                ) : (
                  <span className="shrink-0 font-pixel-8 text-[10px] text-[#F08A6E]">
                    {Math.max(0, Math.ceil(boss.hp))}/{boss.maxHp}
                  </span>
                )}
              </div>

              {/* Crimson HP Bar */}
              <div className="mt-1 h-2.5 w-full overflow-hidden border border-[#5A3D30] bg-[#2A1A14]">
                <div
                  className="h-full bg-[#D9584E]"
                  style={{ width: `${Math.round(bossHpRatio * 100)}%` }}
                >
                  <div className="h-[35%] w-full bg-[#F08A6E]" />
                </div>
              </div>

              {/* Bright Sky/Gold Shield Bar (only when shield > 0) */}
              {boss.shieldHp > 0 && (
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-2 flex-1 overflow-hidden border border-[#FFD166] bg-[#34506A]">
                    <div
                      className="h-full bg-[#A9D8EC]"
                      style={{
                        width: `${Math.round(bossShieldRatio * 100)}%`,
                      }}
                    >
                      <div className="h-[40%] w-full bg-[#FFF1B8]" />
                    </div>
                  </div>
                  <span className="shrink-0 font-pixel-8 text-[9px] leading-none text-[#A9D8EC]">
                    护盾 {Math.ceil(boss.shieldHp)}/{boss.maxShieldHp}
                  </span>
                </div>
              )}
            </div>
          )}

          {snapshot.wowBannerText && (
            <div
              role="status"
              className="max-w-[82%] border-2 border-[#FFD166] bg-[#3E2A20]/95 p-[2px]"
              style={{ boxShadow: '3px 3px 0 #141A16' }}
            >
              <div className="border border-[#FFD166] px-2.5 py-0.5 text-center text-xs leading-snug text-[#FFF1B8]">
                {snapshot.wowBannerText.startsWith('✨')
                  ? snapshot.wowBannerText
                  : `✨ ${snapshot.wowBannerText}`}
              </div>
            </div>
          )}

          {activeBuffPills.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {activeBuffPills.map((pill) => (
                <div
                  key={pill.key}
                  className="flex items-center gap-1 border px-1.5 py-0.5 text-[11px] leading-none"
                  style={{
                    borderColor: pill.borderHex,
                    backgroundColor: pill.bgHex,
                    color: pill.textHex,
                    boxShadow: '2px 2px 0 #141A16',
                  }}
                >
                  <img
                    src={pill.iconPath}
                    alt=""
                    width={12}
                    height={12}
                    className="pixel-art shrink-0"
                  />
                  <span>{pill.label}</span>
                  <span className="font-pixel-8 text-[10px]">
                    {pill.remainingSec.toFixed(1)}s
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Non-blocking Dismissible STT Notice Toast (Top-Center) */}
        {snapshot.sttNotice && (
          <div className="pointer-events-auto flex justify-center">
            <div
              role="status"
              className="flex max-w-[90%] flex-wrap items-center gap-2 border-2 border-[#F5A84A] bg-[#2A1A14]/95 px-2.5 py-1 text-[11px] text-[#FFF1B8]"
              style={{ boxShadow: '2px 2px 0 #141A16' }}
            >
              <span className="inline-block h-2 w-2 shrink-0 bg-[#F5A84A]" />
              <span className="leading-snug">{snapshot.sttNotice}</span>
              <button
                type="button"
                onClick={() => setMicGuideOpen(true)}
                className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 text-[10px] leading-none text-[#FFD166] hover:bg-[#563A2B]"
              >
                麦/BYOK 设置
              </button>
              {isMicMode && (
                <button
                  type="button"
                  onClick={() =>
                    void engineRef.current?.setVoiceInputSource('mock')
                  }
                  className="cursor-pointer border border-[#5F94B8] bg-[#34506A] px-1.5 py-0.5 text-[10px] leading-none text-[#E4F6FA] hover:bg-[#5F94B8]"
                >
                  切文本模拟
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.dismissSttNotice()}
                className="cursor-pointer border border-[#5A3D30] bg-[#3B2621] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#DFC9A4] hover:text-[#FFF8E7]"
                title="关闭提示"
              >
                ×
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Center Layer / Run Intro Title Card */}
      {!runSetupOpen &&
        (snapshot.runPhase === 'LAYER_INTRO' ||
          snapshot.runPhase === 'RUN_INTRO') &&
        snapshot.layerIntroTitle && (
          <div
            role="status"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4"
          >
            <div
              className="border-2 border-[#FFD166] bg-[#141A16]/90 p-1 text-center"
              style={{ boxShadow: '4px 4px 0 #2A1A14' }}
            >
              <div className="border border-[#5A3D30] bg-[#1F2A22]/95 px-6 py-3">
                <div className="flex items-center justify-center gap-2 font-pixel-8 text-[10px] tracking-widest text-[#B5CF6A]">
                  <span className="inline-block h-1.5 w-1.5 bg-[#86AE4C]" />
                  <span>
                    {snapshot.mode === 'topic'
                      ? `FLOOR ${snapshot.floor} · 议题闯关`
                      : `WAVE ${snapshot.wave} · 无尽生存`}
                  </span>
                  <span className="inline-block h-1.5 w-1.5 bg-[#86AE4C]" />
                </div>
                <div
                  className={`mt-1.5 font-bold tracking-wider text-[#FFF1B8] ${
                    hudScaleCompact ? 'text-base' : 'text-xl'
                  }`}
                >
                  {snapshot.layerIntroTitle}
                </div>
                <div className="mt-1 font-pixel-8 text-[10px] text-[#DFC9A4]">
                  总分 {snapshot.score.toLocaleString()}
                  {snapshot.mode === 'topic' && snapshot.topicTitle
                    ? ` · ${snapshot.topicTitle}`
                    : ''}
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Bottom Area: Bottom-Left Inspiration Gauge + Bottom-Center Focus/Spark/Subtitle */}
      <div className="relative flex w-full items-end justify-center pb-0.5">
        {/* Bottom-Left: Inspiration Gauge (80x10 pixel bar feel) */}
        <div
          className="absolute bottom-0.5 left-0 flex flex-col gap-1 border-2 bg-[#141A16]/92 px-2 py-1"
          style={{
            borderColor: snapshot.chargeUnlocked ? '#FFD166' : '#3B2621',
            boxShadow: '2px 2px 0 #2A1A14',
          }}
        >
          <div className="flex items-center justify-between gap-2 leading-none">
            <span
              className={`font-pixel-8 text-[10px] ${
                snapshot.chargeUnlocked ? 'text-[#FFD166]' : 'text-[#A9D8EC]'
              }`}
            >
              {snapshot.chargeUnlocked ? 'Space 屏息咏唱' : 'Space 时缓'}
            </span>
            <span className="font-pixel-8 text-[10px] text-[#F4E6CC]">
              {snapshot.inspirationSec.toFixed(1)}s
            </span>
          </div>

          <div
            className="relative overflow-hidden border bg-[#1F2A22]"
            style={{
              width: 'calc(80 * var(--px))',
              height: 'calc(10 * var(--px))',
              minWidth: '80px',
              maxWidth: '176px',
              minHeight: '10px',
              maxHeight: '20px',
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

        {/* Bottom-Center: Focus/Charge Banner + Topic Spark Pill + Parchment Subtitle Strip */}
        <div
          className={`flex flex-col items-center gap-1 ${
            hudScaleCompact ? 'max-w-[46%]' : 'max-w-[54%]'
          }`}
        >
          {/* Focus / Charge Banner */}
          {isFocusPaused && (
            <div
              className="border-2 border-[#A9D8EC] bg-[#34506A]/95 px-2.5 py-1 text-center text-[11px] leading-tight text-[#E4F6FA]"
              style={{ boxShadow: '2px 2px 0 #141A16' }}
            >
              ⏳ 时缓思考中… 松开 Space 立刻开火（防吞字预录中）
            </div>
          )}

          {isCharging && (
            <div
              className="flex flex-col items-center gap-1 border-2 border-[#FFD166] bg-[#3E2A20]/95 px-3 py-1 text-center text-[11px] leading-tight text-[#FFF1B8]"
              style={{ boxShadow: '0 0 0 1px #E07A3A, 2px 2px 0 #141A16' }}
            >
              <span>
                ⚡ 屏息咏唱蓄力中 {snapshot.chargeElapsedSec.toFixed(1)}s /{' '}
                {Math.round(snapshot.maxChargeSec)}s — 松开释放爆发字弹！
              </span>
              <div className="h-1.5 w-full border border-[#5A3D30] bg-[#141A16]">
                <div
                  className="h-full bg-[#FFD166]"
                  style={{ width: `${Math.round(chargeRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Topic Spark Pill (appears after 4s silence, disappears immediately on speech) */}
          {snapshot.activeSpark && (
            <div
              className="border-2 border-[#FFD166] bg-[#3E2A20]/95 px-2.5 py-0.5 text-center text-[11px] leading-snug text-[#FFF1B8]"
              style={{
                boxShadow: 'inset 0 0 0 1px #8A6244, 2px 2px 0 #141A16',
              }}
            >
              💡 试试说：「{snapshot.activeSpark}」
            </div>
          )}

          {/* Parchment Subtitle Strip */}
          <div
            className={`flex max-w-full items-center gap-2 border-2 px-2.5 py-1 ${
              snapshot.speaking
                ? 'border-[#FFD166] bg-[#F4E6CC]'
                : 'border-[#3B2621] bg-[#DFC9A4]/95'
            }`}
            style={{
              boxShadow: snapshot.speaking
                ? 'inset 0 0 0 1px #E07A3A, 2px 2px 0 #2A1A14'
                : 'inset 0 0 0 1px #7A5638, 2px 2px 0 #2A1A14',
            }}
          >
            <img
              src="/assets/ui/icon_mic.png"
              alt=""
              width={16}
              height={16}
              className="pixel-art shrink-0"
            />

            {/* 5-Bar Live Voice Wave */}
            <div
              className="flex h-3.5 shrink-0 items-end gap-0.5"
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

            {/* Optional compact Wow tag */}
            {snapshot.wowBannerText && (
              <span className="shrink-0 border border-[#FFD166] bg-[#6A2430] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]">
                ✦ {snapshot.wowBannerType ?? 'WOW'}
              </span>
            )}

            {/* Subtitle Text */}
            <span
              className={`truncate ${
                snapshot.lastSubtitle ? 'text-[#2A1A14]' : 'text-[#5A3D30]'
              } ${hudScaleCompact ? 'text-xs' : 'text-sm'}`}
            >
              {snapshot.lastSubtitle || subtitlePlaceholder}
            </span>
          </div>
        </div>

        {/* Bottom-Right: 3-Slot Ultimate Card Hand + Auto-Cast Toggle */}
        <div className="pointer-events-auto absolute bottom-0.5 right-0 flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <span className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#DFC9A4]">
              绝招手牌
            </span>
            <button
              type="button"
              onClick={() =>
                engineRef.current?.setAutoCastCards(!snapshot.autoCastCards)
              }
              className={`cursor-pointer border px-1.5 py-0.5 text-[10px] leading-none ${
                snapshot.autoCastCards
                  ? 'border-[#FFD166] bg-[#3E2A20]/95 text-[#FFD166]'
                  : 'border-[#5A3D30] bg-[#141A16]/90 text-[#B8946A] hover:border-[#DFC9A4] hover:text-[#F4E6CC]'
              }`}
              title="开启后获得 Wow 绝招卡将自动释放；关闭时保留在手牌槽中按 1/2/3 手动施放"
            >
              自动释放: {snapshot.autoCastCards ? '开' : '关'}
            </button>
          </div>

          <div
            className="flex items-end gap-1"
            aria-label="绝招手牌槽位"
          >
            {Array.from({ length: CARD_SLOT_COUNT }).map((_, slotIdx) => {
              const card = snapshot.cards[slotIdx] ?? null;
              const keyLabel = slotIdx + 1;

              if (!card) {
                return (
                  <div
                    key={slotIdx}
                    className={`relative flex flex-col items-center justify-center border-2 border-dashed border-[#3B2621] bg-[#141A16]/75 ${
                      hudScaleCompact
                        ? 'h-[44px] w-[46px]'
                        : 'h-[58px] w-[62px]'
                    }`}
                    title={`绝招槽位 ${keyLabel}（空）· 触发 Wow 金句获得绝招卡`}
                  >
                    <span className="absolute left-1 top-0.5 font-pixel-8 text-[9px] leading-none text-[#7A5638]">
                      {keyLabel}
                    </span>
                    <span className="font-pixel-8 text-[10px] text-[#5A3D30]">
                      —
                    </span>
                  </div>
                );
              }

              const tooltipText = card.quoteSnippet
                ? `${card.badge} ${card.name} [按键 ${keyLabel}]\n「${card.quoteSnippet}」`
                : `${card.badge} ${card.name} [按键 ${keyLabel}]`;

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => engineRef.current?.castCardSlot(slotIdx)}
                  title={tooltipText}
                  className={`relative flex cursor-pointer flex-col items-center justify-between border-2 px-1 py-1 text-center active:translate-y-px ${
                    hudScaleCompact
                      ? 'h-[46px] w-[48px]'
                      : 'h-[60px] w-[66px]'
                  } ${
                    card.legendary
                      ? 'border-[#FFD166] bg-[#3E2A20]/95 text-[#FFF1B8] hover:bg-[#563A2B]'
                      : 'border-[#C2973F] bg-[#1F2A22]/95 text-[#F4E6CC] hover:border-[#FFD166] hover:bg-[#2C3A2F]'
                  }`}
                  style={{
                    boxShadow: card.legendary
                      ? 'inset 0 0 0 1px #FFF1B8, 0 0 0 1px #E07A3A, 2px 2px 0 #141A16'
                      : '2px 2px 0 #2A1A14',
                  }}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 border px-1 font-pixel-8 text-[9px] leading-none ${
                      card.legendary
                        ? 'border-[#FFD166] bg-[#6A2430] text-[#FFF1B8]'
                        : 'border-[#5A3D30] bg-[#141A16] text-[#FFD166]'
                    }`}
                  >
                    {keyLabel}
                  </span>

                  {card.legendary && (
                    <span
                      className="absolute right-0.5 top-0.5 font-pixel-8 text-[9px] leading-none text-[#FFD166]"
                      aria-label="传说金句"
                    >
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

                  <span
                    className={`w-full truncate leading-none ${
                      hudScaleCompact ? 'text-[9px]' : 'text-[10px]'
                    }`}
                  >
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
