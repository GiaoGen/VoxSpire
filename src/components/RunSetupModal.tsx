'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState } from 'react';
import {
  pickRandomAdhdSeed,
  type AdhdSeedWord,
} from '@/config/adhdSeeds';
import { HERO_LIST } from '@/config/characters';
import { DIFFICULTY_LIST } from '@/config/difficulty';
import { DEFAULT_MAP_ID, SELECTABLE_MAPS } from '@/config/layers';
import { FREE_DURATION_OPTIONS } from '@/config/run';
import { DEBATE_TOPICS } from '@/config/topics';
import type {
  DifficultyId,
  FreeDurationOption,
  GameEngineHandle,
  GameMode,
  HeroId,
} from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

interface RunSetupModalProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const HERO_LABELS: Record<HeroId, string> = {
  acorn_knight: '橡果骑士',
  firefly_weaver: '萤火织者',
  feather_ranger: '羽叶游侠',
};

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function RunSetupModal({ engineRef }: RunSetupModalProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);
  const setRunSetupOpen = useGameStore((s) => s.setRunSetupOpen);

  // State A: Run Setup Launcher (highest priority overlay inside viewport)
  if (runSetupOpen) {
    return (
      <RunSetupDialog
        engineRef={engineRef}
        initialMode={snapshot.mode}
        initialTopicId={snapshot.topicId || DEBATE_TOPICS[0].id}
        initialDuration={snapshot.freeDurationSec}
        initialHeroId={snapshot.heroId}
        onClose={() => setRunSetupOpen(false)}
      />
    );
  }

  // State B: Pause Menu
  if (snapshot.runPhase === 'PAUSED') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="暂停菜单"
        className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/82 p-3 text-[#F4E6CC]"
      >
        <div
          className="w-full max-w-[340px] border-2 border-[#FFD166] bg-[#1F2A22] px-5 py-4 text-center"
          style={{
            boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
          }}
        >
          <div className="flex items-center justify-center gap-2">
            <img
              src="/assets/ui/icon_pause.png"
              alt=""
              width={14}
              height={14}
              className="pixel-art shrink-0"
            />
            <span className="font-pixel-8 text-[10px] tracking-widest text-[#FFD166]">
              PAUSED · 攀登暂停
            </span>
          </div>

          <h2 className="mt-1 text-lg text-[#FFF1B8]">{snapshot.layerName}</h2>
          <p className="mt-1 text-xs text-[#DFC9A4]">
            {snapshot.mode === 'topic' ? '议题闯关' : '无尽生存'} · 当前总分{' '}
            <strong className="text-[#FFD166]">
              {snapshot.score.toLocaleString()}
            </strong>
          </p>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className="w-full cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-4 py-2 text-sm text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
            >
              继续攀登 (Esc)
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.settleRunNow()}
              className="w-full cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-4 py-2 text-sm text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
            >
              🌿 下树结算
            </button>

            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="w-full cursor-pointer border-2 border-[#5A3D30] bg-[#141A16] px-4 py-2 text-xs text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
            >
              ⚔ 切换模式 / 重新开局
            </button>
          </div>
        </div>
      </div>
    );
  }

  // State C: Victory / End-of-Run Summary (also handles snapshot.dead)
  if (
    snapshot.runPhase === 'VICTORY' ||
    snapshot.runPhase === 'DEATH' ||
    snapshot.dead
  ) {
    const isVictory = snapshot.runPhase === 'VICTORY' && !snapshot.dead;
    const isTopicVictory =
      isVictory &&
      snapshot.mode === 'topic' &&
      snapshot.floor >= 4 &&
      !snapshot.boss;
    const ownedUpgradeStacks = Object.values(snapshot.ownedUpgrades).reduce(
      (sum, count) => sum + (count ?? 0),
      0
    );
    const ownedUpgradeKinds = Object.values(snapshot.ownedUpgrades).filter(
      (count) => (count ?? 0) > 0
    ).length;

    const headline = isVictory
      ? isTopicVictory
        ? '🏆 登顶凯旋！'
        : '🌿 下树结算'
      : '言灵熄灭';

    const subline = isVictory
      ? isTopicVictory
        ? '杠精枭王已被你的言灵折服，云顶归于清朗！'
        : `${HERO_LABELS[snapshot.heroId]} 满载金句平安下树`
      : `${HERO_LABELS[snapshot.heroId]} 倒在了 ${snapshot.layerName}`;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="本局攀登结算"
        className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/86 p-3 text-[#F4E6CC]"
      >
        <div
          className="max-h-full w-full max-w-[440px] overflow-y-auto border-2 bg-[#1F2A22] px-5 py-4 text-center"
          style={{
            borderColor: isVictory ? '#FFD166' : '#D9584E',
            boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
          }}
        >
          <div
            className="font-pixel-8 text-[10px] tracking-widest"
            style={{ color: isVictory ? '#B5CF6A' : '#F08A6E' }}
          >
            {isVictory ? 'RUN COMPLETE · 攀登战报' : 'DEFEATED · 言灵暂歇'}
          </div>
          <h2
            className="mt-1 text-xl"
            style={{ color: isVictory ? '#FFD166' : '#F08A6E' }}
          >
            {headline}
          </h2>
          <p className="mt-1 text-xs text-[#DFC9A4]">{subline}</p>

          {/* Mode & Topic Badge */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
            <span className="border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-[#FFD166]">
              {snapshot.mode === 'topic' ? '⚔ 论战攀登' : '🌿 自由攀登'}
            </span>
            {snapshot.mode === 'topic' && snapshot.topicTitle && (
              <span className="border border-[#3B2621] bg-[#2A1A14] px-2 py-0.5 text-[#F4E6CC]">
                {snapshot.topicTitle}
              </span>
            )}
            <span className="border border-[#3B2621] bg-[#141A16] px-2 py-0.5 text-[#A9D8EC]">
              用时 {formatDuration(snapshot.elapsedSec)}
            </span>
          </div>

          {/* Stats Grid */}
          <div className="mt-3 grid grid-cols-3 gap-2 border-y-2 border-[#3B2621] py-3 text-xs">
            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                当前总分 / 进度
              </div>
              <div className="mt-1 text-sm text-[#FFD166]">
                {snapshot.score.toLocaleString()} ·{' '}
                {snapshot.mode === 'topic'
                  ? `L${snapshot.floor}`
                  : `W${snapshot.wave}`}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">击杀</div>
              <div className="mt-1 text-sm text-[#B5CF6A]">
                {snapshot.kills}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">破防</div>
              <div className="mt-1 text-sm text-[#F5A84A]">
                {snapshot.defenseBreaks}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                Wow 金句
              </div>
              <div className="mt-1 text-sm text-[#F7B3BE]">
                {snapshot.wowCount}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">金币</div>
              <div className="mt-1 text-sm text-[#FFD166]">
                {snapshot.coins}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                持有升级
              </div>
              <div className="mt-1 text-sm text-[#9BE0D8]">
                {ownedUpgradeKinds} 项 ({ownedUpgradeStacks}级)
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                engineRef.current?.startNewRun({
                  mode: snapshot.mode,
                  topicId: snapshot.topicId,
                  freeDurationSec: snapshot.freeDurationSec,
                  difficulty: snapshot.difficulty,
                  mapId: snapshot.mapId,
                  heroId: snapshot.heroId,
                  weaponTier: snapshot.weaponTier,
                  locale: snapshot.locale,
                })
              }
              className="cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-3 py-2 text-sm text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
            >
              再爬一次
            </button>
            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="cursor-pointer border-2 border-[#86AE4C] bg-[#1E3A2A] px-3 py-2 text-sm text-[#B5CF6A] hover:bg-[#2C5234] active:translate-y-px"
            >
              切换模式
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

interface RunSetupDialogProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
  initialMode: GameMode;
  initialTopicId: string;
  initialDuration: FreeDurationOption;
  initialHeroId: HeroId;
  onClose: () => void;
}

function RunSetupDialog({
  engineRef,
  initialMode,
  initialTopicId,
  initialDuration,
  initialHeroId,
  onClose,
}: RunSetupDialogProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const setSelectedDifficulty = useMetaStore((s) => s.setSelectedDifficulty);
  const setSelectedMap = useMetaStore((s) => s.setSelectedMap);

  const [mode, setMode] = useState<GameMode>(initialMode);
  const [topicId, setTopicId] = useState<string>(initialTopicId);
  const [freeDurationSec, setFreeDurationSec] =
    useState<FreeDurationOption>(initialDuration);
  const [heroId, setHeroId] = useState<HeroId>(initialHeroId);
  const [difficulty, setDifficulty] = useState<DifficultyId>(
    snapshot.difficulty
  );
  const [mapId, setMapId] = useState<string>(() =>
    SELECTABLE_MAPS.some((m) => m.id === snapshot.mapId)
      ? snapshot.mapId
      : DEFAULT_MAP_ID
  );
  const [adhdSeed, setAdhdSeed] = useState<AdhdSeedWord>(() =>
    pickRandomAdhdSeed()
  );

  const isEn = snapshot.locale === 'en-US';

  const handleStart = () => {
    setSelectedDifficulty(difficulty);
    setSelectedMap(mapId);
    engineRef.current?.startNewRun({
      mode,
      topicId: mode === 'topic' ? topicId : undefined,
      freeDurationSec: mode === 'free' ? freeDurationSec : undefined,
      adhdSeedWord:
        mode === 'free'
          ? isEn
            ? adhdSeed.wordEn
            : adhdSeed.wordZh
          : undefined,
      adhdSeedEmoji: mode === 'free' ? adhdSeed.emoji : undefined,
      difficulty,
      mapId,
      heroId,
      weaponTier: 1,
      weaponLevel: 1,
      locale: snapshot.locale,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="攀登模式与开局配置"
      className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#141A16]/88 p-2.5 text-[#F4E6CC]"
    >
      <div
        className="flex max-h-full w-full max-w-[560px] flex-col overflow-hidden border-2 border-[#FFD166] bg-[#1F2A22] text-xs"
        style={{ boxShadow: '5px 5px 0 #2A1A14' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3B2621] bg-[#3B2621] px-3.5 py-2">
          <div className="flex items-center gap-2">
            <img
              src="/assets/ui/icon_settings.png"
              alt=""
              width={14}
              height={14}
              className="pixel-art shrink-0"
            />
            <h2 className="text-sm text-[#FFD166]">
              言灵之树 · 模式与攀登开局
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            title="关闭 (Esc)"
          >
            ×
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="space-y-3 overflow-y-auto p-3.5">
          {/* 1. Mode Selection */}
          <div>
            <div className="mb-1.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
              1. 选择攀登模式
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('topic')}
                className={`cursor-pointer border-2 px-3 py-2 text-left ${
                  mode === 'topic'
                    ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                    : 'border-[#3B2621] bg-[#141A16] text-[#B8946A] hover:border-[#5A3D30] hover:text-[#F4E6CC]'
                }`}
              >
                <div className="text-xs font-bold">⚔ 论战攀登 (Topic)</div>
                <div className="mt-0.5 text-[10px] leading-snug text-[#DFC9A4]">
                  驳倒每层论点精英 → L4 云顶决战杠精枭王
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('free')}
                className={`cursor-pointer border-2 px-3 py-2 text-left ${
                  mode === 'free'
                    ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#FFF8E7]'
                    : 'border-[#3B2621] bg-[#141A16] text-[#B8946A] hover:border-[#5A3D30] hover:text-[#F4E6CC]'
                }`}
              >
                <div className="text-xs font-bold">⚡ ADHD 模式</div>
                <div className="mt-0.5 text-[10px] leading-snug text-[#DFC9A4]">
                  随机起点词 → 逻辑发散越远分越高，硬跳激怒怪群！
                </div>
              </button>
            </div>
          </div>

          {/* 2. Conditional: Topic Picker OR Duration Picker */}
          {mode === 'topic' ? (
            <div>
              <div className="mb-1.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
                2. 选择辩论议题（6 个精选议题）
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {DEBATE_TOPICS.map((topic) => {
                  const active = topicId === topic.id;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setTopicId(topic.id)}
                      className={`cursor-pointer border px-2.5 py-1.5 text-left ${
                        active
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                      }`}
                    >
                      <div className="truncate text-xs">
                        {isEn ? topic.titleEn : topic.titleZh}
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-[#B8946A]">
                        立场：{isEn ? topic.sideEn : topic.sideZh}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between border border-[#B5CF6A] bg-[#141A16] px-2.5 py-2">
                <div>
                  <div className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                    ⚡ ADHD 随机起点词
                  </div>
                  <div className="mt-0.5 text-sm text-[#FFF1B8]">
                    {adhdSeed.emoji}{' '}
                    {isEn ? adhdSeed.wordEn : adhdSeed.wordZh}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAdhdSeed((prev) => pickRandomAdhdSeed(prev.id))}
                  className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-1 font-pixel-8 text-[10px] text-[#FFD166] hover:bg-[#563A2B]"
                >
                  🎲 换一词
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {FREE_DURATION_OPTIONS.map((opt) => {
                  const active = freeDurationSec === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFreeDurationSec(opt.value)}
                      className={`cursor-pointer border-2 px-2 py-1.5 text-center ${
                        active
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                      }`}
                    >
                      <div className="text-xs font-bold">
                        {isEn ? opt.labelEn : opt.labelZh}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Hero Picker */}
          <div>
            <div className="mb-1.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
              3. 选择英雄
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {HERO_LIST.map((hero) => {
                const active = heroId === hero.id;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => setHeroId(hero.id)}
                    className={`cursor-pointer border-2 px-2 py-1.5 text-left ${
                      active
                        ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0"
                        style={{ backgroundColor: hero.accentHex }}
                      />
                      <span className="truncate text-xs font-bold">
                        {hero.name}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[#B8946A]">
                      HP {hero.maxHp} · ATK {hero.baseAtk}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Difficulty Selection */}
          <div>
            <div className="mb-1.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
              4. 选择战斗强度
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTY_LIST.map((preset) => {
                const active = difficulty === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDifficulty(preset.id)}
                    className="cursor-pointer border-2 px-2 py-1.5 text-left"
                    style={{
                      borderColor: active ? preset.accentHex : '#3B2621',
                      backgroundColor: active ? preset.bgHex : '#141A16',
                    }}
                  >
                    <div
                      className="text-xs font-bold"
                      style={{ color: active ? preset.accentHex : '#DFC9A4' }}
                    >
                      {preset.labelZh}
                    </div>
                    <div className="mt-0.5 text-[9px] text-[#B8946A]">
                      {preset.badgeZh} · 休整 {preset.restDurationSec}s
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. V1.3 3 Large Biome Ecology Map Cards */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                5. 选择生态对战地图（3 大独立生态与专属首领）
              </span>
              <span className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                全场固定单图
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SELECTABLE_MAPS.map((m) => {
                const active = mapId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMapId(m.id)}
                    className={`group flex cursor-pointer flex-col overflow-hidden border-2 text-left transition-colors ${
                      active
                        ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                    }`}
                  >
                    <div className="relative h-14 w-full overflow-hidden border-b border-[#3B2621] bg-[#141A16]">
                      <img
                        src={m.thumbPath}
                        alt={m.nameZh}
                        className="pixel-art h-full w-full object-cover opacity-85 group-hover:opacity-100"
                      />
                      {active && (
                        <span className="absolute top-1 right-1 border border-[#FFD166] bg-[#3E2A20]/95 px-1 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                          ★ 已选
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold">
                          {isEn ? m.nameEn : m.nameZh}
                        </span>
                      </div>
                      <span
                        className={`mt-1 inline-block w-fit border px-1 py-0.5 font-pixel-8 text-[8px] leading-none ${
                          active
                            ? 'border-[#FFD166] bg-[#2A1A14] text-[#FFD166]'
                            : 'border-[#5A3D30] bg-[#1F2A22] text-[#B5CF6A]'
                        }`}
                      >
                        {m.tagZh}
                      </span>
                      <p className="mt-1.5 text-[10px] leading-snug text-[#DFC9A4]">
                        {m.ecologyDescZh}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t-2 border-[#3B2621] bg-[#141A16] px-3.5 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-3 py-1.5 text-xs text-[#DFC9A4] hover:border-[#DFC9A4] hover:text-[#FFF8E7]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-4 py-1.5 text-xs font-bold text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
          >
            🌿 开始攀登
          </button>
        </div>
      </div>
    </div>
  );
}
