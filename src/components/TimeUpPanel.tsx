'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import type { GameEngineHandle } from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';

interface TimeUpPanelProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

interface TimeUpChoice {
  keyNum: 1 | 2 | 3;
  action: 'settle' | 'extend_2m' | 'unlimited';
  title: string;
  voiceHint: string;
  subDesc: string;
  borderHex: string;
  bgHex: string;
  hoverBgHex: string;
  titleHex: string;
}

const TIME_UP_CHOICES: readonly TimeUpChoice[] = [
  {
    keyNum: 1,
    action: 'settle',
    title: '结算',
    voiceHint: '说「结算 / 结束」',
    subDesc: '结束本局攀登并查看战绩',
    borderHex: '#FFD166',
    bgHex: '#3E2A20',
    hoverBgHex: '#563A2B',
    titleHex: '#FFF1B8',
  },
  {
    keyNum: 2,
    action: 'extend_2m',
    title: '再说 2 分钟',
    voiceHint: '说「继续 / 再来」',
    subDesc: '立刻加时 +02:00 继续冲高',
    borderHex: '#86AE4C',
    bgHex: '#1E3A2A',
    hoverBgHex: '#2C5234',
    titleHex: '#B5CF6A',
  },
  {
    keyNum: 3,
    action: 'unlimited',
    title: '不限时',
    voiceHint: '说「不限时 / 说到尽兴」',
    subDesc: '切换 ∞ 自由畅说，随时可暂停结算',
    borderHex: '#A9D8EC',
    bgHex: '#34506A',
    hoverBgHex: '#426483',
    titleHex: '#E4F6FA',
  },
];

export default function TimeUpPanel({ engineRef }: TimeUpPanelProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);

  if (runSetupOpen || snapshot.runPhase !== 'TIME_UP') {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="自由攀登时间到"
      className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/85 p-3 text-[#F4E6CC]"
    >
      <div
        className="w-full max-w-[540px] border-2 border-[#FFD166] bg-[#1F2A22] p-4"
        style={{
          boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
        }}
      >
        {/* Header */}
        <div className="border-b-2 border-[#3B2621] pb-2.5 text-center">
          <div className="font-pixel-8 text-[10px] tracking-widest text-[#F5A84A]">
            TIME UP · ENDLESS RUN
          </div>
          <h2 className="mt-1 text-base text-[#FFD166] sm:text-lg">
            ⏱ 时间到！当前总分 {snapshot.score.toLocaleString()}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#DFC9A4]">
            <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5">
              当前 {snapshot.layerName}
            </span>
            <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5">
              击杀 <strong className="text-[#B5CF6A]">{snapshot.kills}</strong>
            </span>
            <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5">
              金句{' '}
              <strong className="text-[#FFD166]">{snapshot.wowCount}</strong>
            </span>
          </div>
        </div>

        {/* 3 Prominent Pixel Buttons */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {TIME_UP_CHOICES.map((opt) => (
            <button
              key={opt.action}
              type="button"
              onClick={() => engineRef.current?.chooseTimeUpAction(opt.action)}
              className="relative flex cursor-pointer flex-col items-center justify-between border-2 px-3 py-3 text-center transition-none hover:brightness-110 active:translate-y-px"
              style={{
                borderColor: opt.borderHex,
                backgroundColor: opt.bgHex,
                boxShadow: '3px 3px 0 #2A1A14',
              }}
            >
              <span className="absolute left-1.5 top-1.5 border border-[#FFD166] bg-[#141A16] px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFF1B8]">
                {opt.keyNum}
              </span>

              <div
                className="mt-2 text-sm font-bold sm:text-base"
                style={{ color: opt.titleHex }}
              >
                {opt.title}
              </div>

              <div className="mt-1.5 border border-[#3B2621] bg-[#141A16]/80 px-2 py-0.5 text-[11px] text-[#FFD166]">
                {opt.voiceHint}
              </div>

              <p className="mt-1.5 text-[10px] leading-snug text-[#DFC9A4]">
                {opt.subDesc}
              </p>
            </button>
          ))}
        </div>

        {/* Voice / Hotkey Footer */}
        <div className="mt-3 flex items-center justify-center gap-2 border border-[#3B2621] bg-[#141A16]/90 px-2.5 py-1 text-[11px] text-[#DFC9A4]">
          <img
            src="/assets/ui/icon_mic.png"
            alt=""
            width={12}
            height={12}
            className="pixel-art shrink-0"
          />
          <span>游戏已暂停 · 直接开口说出指令、点击按钮或按键盘 1 / 2 / 3</span>
        </div>
      </div>
    </div>
  );
}
