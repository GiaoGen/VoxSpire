'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import type { GameEngineHandle } from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';

interface UpgradePickerProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const VOICE_NUM_HINTS = ['一 / 第一', '二 / 第二', '三 / 第三'] as const;

export default function UpgradePicker({ engineRef }: UpgradePickerProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);

  if (
    runSetupOpen ||
    snapshot.runPhase !== 'SHOP_OPEN' ||
    snapshot.upgradeChoices.length === 0
  ) {
    return null;
  }

  const isEn = snapshot.locale === 'en-US';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="攀登成长三选一"
      className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/85 p-3 text-[#F4E6CC]"
    >
      <div
        className="flex max-h-full w-full max-w-[660px] flex-col overflow-y-auto border-2 border-[#FFD166] bg-[#1F2A22] p-3 sm:p-4"
        style={{
          boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
        }}
      >
        {/* Header */}
        <div className="border-b-2 border-[#3B2621] pb-2 text-center">
          <div className="flex items-center justify-center gap-2">
            <span className="inline-block h-2 w-2 bg-[#86AE4C]" />
            <h2 className="text-base text-[#FFD166] sm:text-lg">
              🌿 攀登成长 · 三选一
            </h2>
            <span className="inline-block h-2 w-2 bg-[#86AE4C]" />
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#DFC9A4] sm:text-xs">
            回复 20% 生命 · 说出卡名 /「一·二·三」或按 1/2/3 选择（无倒计时）
          </p>
        </div>

        {/* 3 Side-by-Side Pixel Upgrade Cards */}
        <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
          {snapshot.upgradeChoices.slice(0, 3).map((choice, idx) => {
            const keyNum = idx + 1;
            const nextStacks = Math.min(
              choice.maxStacks,
              choice.currentStacks + 1
            );
            const desc = isEn ? choice.descEn : choice.descZh;
            const accent = choice.accentHex || '#FFD166';

            return (
              <button
                key={choice.id}
                type="button"
                onClick={() => engineRef.current?.pickUpgrade(idx)}
                className="group relative flex cursor-pointer flex-col items-center justify-between border-2 border-[#5A3D30] bg-[#141A16] p-2.5 text-center transition-none hover:border-[#FFD166] hover:bg-[#2A1A14] active:translate-y-px sm:p-3"
                style={{
                  boxShadow: '3px 3px 0 #2A1A14',
                }}
              >
                {/* Top Accent Bar */}
                <span
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: accent }}
                  aria-hidden="true"
                />

                {/* Key Badge */}
                <span
                  className="absolute left-1.5 top-2 border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]"
                  aria-hidden="true"
                >
                  {keyNum}
                </span>

                {/* Stack Indicator Badge */}
                <span className="absolute right-1.5 top-2 border border-[#3B2621] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#B5CF6A]">
                  Lv.{choice.currentStacks}→{nextStacks}/{choice.maxStacks}
                </span>

                {/* Icon Frame */}
                <div
                  className="mt-5 flex h-12 w-12 items-center justify-center border-2 bg-[#1F2A22] sm:h-14 sm:w-14"
                  style={{ borderColor: accent }}
                >
                  <img
                    src={choice.iconPath}
                    alt={choice.nameZh}
                    width={32}
                    height={32}
                    className="pixel-art h-8 w-8 sm:h-10 sm:w-10"
                  />
                </div>

                {/* Names */}
                <div className="mt-2 w-full">
                  <div className="text-xs font-bold leading-tight text-[#FFF1B8] group-hover:text-[#FFD166] sm:text-sm">
                    {choice.nameZh}
                  </div>
                  <div className="mt-0.5 truncate font-pixel-8 text-[9px] leading-none text-[#B8946A]">
                    {choice.nameEn}
                  </div>
                </div>

                {/* Description */}
                <p className="mt-2 min-h-[34px] text-[11px] leading-snug text-[#DFC9A4] sm:text-xs">
                  {desc}
                </p>

                {/* Voice / Key Footer */}
                <div className="mt-2.5 w-full border-t border-[#3B2621] pt-1.5 font-pixel-8 text-[9px] leading-none text-[#86AE4C] group-hover:text-[#FFD166]">
                  按 {keyNum} · 说「{VOICE_NUM_HINTS[idx] ?? String(keyNum)}」
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Voice Prompt */}
        <div className="mt-2.5 flex items-center justify-center gap-2 border border-[#3B2621] bg-[#141A16]/90 px-2.5 py-1 text-[11px] text-[#B5CF6A]">
          <img
            src="/assets/ui/icon_mic.png"
            alt=""
            width={12}
            height={12}
            className="pixel-art shrink-0"
          />
          <span>
            ★ LEVEL UP! Lv.{snapshot.heroLevel} · 语音直选已开启（
            {snapshot.mode === 'topic'
              ? `第 ${snapshot.floor} 层`
              : `Wave ${snapshot.wave}`}{' '}
            · 总分 {snapshot.score.toLocaleString()}）
          </span>
        </div>
      </div>
    </div>
  );
}
