'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState } from 'react';
import { pickRandomAdhdSeed, type AdhdSeedWord } from '@/config/adhdSeeds';
import { HERO_CONFIGS, HERO_LIST } from '@/config/characters';
import { DIFFICULTY_LIST } from '@/config/difficulty';
import { DEFAULT_MAP_ID, SELECTABLE_MAPS } from '@/config/layers';
import { FREE_DURATION_OPTIONS } from '@/config/run';
import {
  getTopicById,
  getTopicsForLocale,
  pickRandomTopic,
  type TopicDef,
} from '@/config/topics';
import type {
  DifficultyId,
  FreeDurationOption,
  GameEngineHandle,
  GameMode,
  HeroId,
} from '@/game/core/types';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

interface RunSetupModalProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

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
  const { locale, isEn, t } = useT();

  // State A: Run Setup Launcher (highest priority overlay inside viewport)
  if (runSetupOpen) {
    const defaultTopic = getTopicsForLocale(locale)[0];
    return (
      <RunSetupDialog
        engineRef={engineRef}
        initialMode={snapshot.mode}
        initialTopicId={snapshot.topicId || defaultTopic.id}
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
        aria-label={t('runSetup.pauseAria')}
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
              {t('runSetup.pausedTitle')}
            </span>
          </div>

          <h2 className="mt-1 text-lg text-[#FFF1B8]">{snapshot.layerName}</h2>
          <p className="mt-1 text-xs text-[#DFC9A4]">
            {snapshot.mode === 'topic'
              ? `⚔ ${t('mode.topic.name')}`
              : `⚡ ${t('mode.adhd.name')}`}{' '}
            ·{' '}
            <strong className="font-pixel-tabular text-[#FFD166]">
              {t('runSetup.currentScore', {
                score: snapshot.score.toLocaleString(),
              })}
            </strong>
          </p>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className="w-full cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-4 py-2 text-sm text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
            >
              {t('runSetup.resumeClimb')}
            </button>

            <button
              type="button"
              onClick={() => engineRef.current?.settleRunNow()}
              className="w-full cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-4 py-2 text-sm text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
            >
              {t('runSetup.settleAndReturn')}
            </button>

            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="w-full cursor-pointer border-2 border-[#5A3D30] bg-[#141A16] px-4 py-2 text-xs text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
            >
              {t('runSetup.switchModeRestart')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // State C: Victory / End-of-Run Fallback Summary (also handles snapshot.dead)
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

    const heroCfg = HERO_CONFIGS[snapshot.heroId] ?? HERO_CONFIGS.acorn_knight;
    const heroName = isEn ? heroCfg.nameEn : heroCfg.name;

    const headline = isVictory
      ? isTopicVictory
        ? t('runSetup.victoryTitle')
        : t('runSetup.settledTitle')
      : t('runSetup.defeatTitle');

    const subline = isVictory
      ? isTopicVictory
        ? t('runSetup.victorySub')
        : t('runSetup.settledSub', { hero: heroName })
      : t('runSetup.defeatSub', { hero: heroName, layer: snapshot.layerName });

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('runSetup.resultAria')}
        className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/86 p-3 text-[#F4E6CC]"
      >
        <div
          className="w-full max-w-[440px] border-2 bg-[#1F2A22] px-5 py-4 text-center"
          style={{
            borderColor: isVictory ? '#FFD166' : '#D9584E',
            boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
          }}
        >
          <div
            className="font-pixel-8 text-[10px] tracking-widest"
            style={{ color: isVictory ? '#B5CF6A' : '#F08A6E' }}
          >
            {isVictory
              ? t('runSetup.victoryHeader')
              : t('runSetup.defeatHeader')}
          </div>
          <h2
            className="mt-1 text-xl"
            style={{ color: isVictory ? '#FFD166' : '#F08A6E' }}
          >
            {headline}
          </h2>
          <p className="mt-1 text-xs leading-snug text-[#DFC9A4]">{subline}</p>

          {/* Mode & Topic Badge */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
            <span className="border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-[#FFD166]">
              {snapshot.mode === 'topic'
                ? `⚔ ${t('mode.topic.name')}`
                : `⚡ ${t('mode.adhd.name')}`}
            </span>
            {snapshot.mode === 'topic' && snapshot.topicTitle && (
              <span className="max-w-[240px] truncate border border-[#3B2621] bg-[#2A1A14] px-2 py-0.5 text-[#F4E6CC]">
                {snapshot.topicTitle}
              </span>
            )}
            <span className="font-pixel-tabular border border-[#3B2621] bg-[#141A16] px-2 py-0.5 text-[#A9D8EC]">
              {t('runSetup.duration', {
                time: formatDuration(snapshot.elapsedSec),
              })}
            </span>
          </div>

          {/* Stats Grid */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 border-y-2 border-[#3B2621] py-2.5 text-xs">
            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-12 text-[11px] text-[#B8946A]">
                {t('runSetup.scoreProgress')}
              </div>
              <div className="mt-0.5 font-pixel-tabular text-sm text-[#FFD166]">
                {snapshot.score.toLocaleString()} ·{' '}
                {snapshot.mode === 'topic'
                  ? `L${snapshot.floor}`
                  : `W${snapshot.wave}`}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                {t('common.kills')}
              </div>
              <div className="mt-0.5 font-pixel-tabular text-sm text-[#B5CF6A]">
                {snapshot.kills}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                {t('common.breaks')}
              </div>
              <div className="mt-0.5 font-pixel-tabular text-sm text-[#F5A84A]">
                {snapshot.defenseBreaks}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                {t('common.wow')}
              </div>
              <div className="mt-0.5 font-pixel-tabular text-sm text-[#F7B3BE]">
                {snapshot.wowCount}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                {t('common.coins')}
              </div>
              <div className="mt-0.5 font-pixel-tabular text-sm text-[#FFD166]">
                {snapshot.coins}
              </div>
            </div>

            <div className="border border-[#3B2621] bg-[#141A16]/90 px-2 py-1.5">
              <div className="font-pixel-12 text-[11px] text-[#B8946A]">
                {t('runSetup.ownedUpgrades')}
              </div>
              <div className="mt-0.5 text-xs text-[#9BE0D8]">
                {t('runSetup.ownedUpgradesVal', {
                  kinds: ownedUpgradeKinds,
                  stacks: ownedUpgradeStacks,
                })}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-3 grid grid-cols-2 gap-2">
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
                  locale,
                })
              }
              className="cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-3 py-2 text-sm text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
            >
              {t('runSetup.playAgain')}
            </button>
            <button
              type="button"
              onClick={() => setRunSetupOpen(true)}
              className="cursor-pointer border-2 border-[#86AE4C] bg-[#1E3A2A] px-3 py-2 text-sm text-[#B5CF6A] hover:bg-[#2C5234] active:translate-y-px"
            >
              {t('runSetup.switchMode')}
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
  const { locale, isEn, t } = useT();

  const [mode, setMode] = useState<GameMode>(initialMode);
  const [selectedTopic, setSelectedTopic] = useState<TopicDef>(() => {
    const found = getTopicById(initialTopicId);
    const pool = getTopicsForLocale(locale);
    if (found && pool.some((item) => item.id === found.id)) {
      return found;
    }
    return pickRandomTopic(undefined, locale);
  });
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
    pickRandomAdhdSeed(undefined, locale)
  );

  const handleStart = () => {
    setSelectedDifficulty(difficulty);
    setSelectedMap(mapId);
    engineRef.current?.startNewRun({
      mode,
      topicId: mode === 'topic' ? selectedTopic.id : undefined,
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
      locale,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('runSetup.modalAria')}
      className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#141A16]/88 p-2.5 text-[#F4E6CC]"
    >
      <div
        className="flex max-h-full w-full max-w-[660px] flex-col overflow-hidden border-2 border-[#FFD166] bg-[#1F2A22] text-xs"
        style={{ boxShadow: '5px 5px 0 #2A1A14' }}
      >
        {/* Header (~36px) */}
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
              {t('runSetup.modalTitle')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            title={t('runSetup.closeEscTitle')}
          >
            ×
          </button>
        </div>

        {/* Compact Zero-Scroll Body (~340px) */}
        <div className="space-y-2.5 overflow-y-auto p-3">
          {/* 1. Mode Selection */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('topic')}
              className={`cursor-pointer border-2 px-3 py-1.5 text-left ${
                mode === 'topic'
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                  : 'border-[#3B2621] bg-[#141A16] text-[#B8946A] hover:border-[#5A3D30] hover:text-[#F4E6CC]'
              }`}
            >
              <div className="text-xs font-bold">⚔ {t('mode.topic.name')}</div>
              <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                {t('mode.topic.modalDesc')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('free')}
              className={`cursor-pointer border-2 px-3 py-1.5 text-left ${
                mode === 'free'
                  ? 'border-[#B5CF6A] bg-[#1E3A2A] text-[#FFF8E7]'
                  : 'border-[#3B2621] bg-[#141A16] text-[#B8946A] hover:border-[#5A3D30] hover:text-[#F4E6CC]'
              }`}
            >
              <div className="text-xs font-bold">⚡ {t('mode.adhd.name')}</div>
              <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                {t('mode.adhd.modalDesc')}
              </div>
            </button>
          </div>

          {/* 2. Mode Card: Single Official Curated Topic OR ADHD Seed + Duration */}
          {mode === 'topic' ? (
            <div className="flex items-center justify-between gap-2.5 border-2 border-[#FFD166] bg-[#141A16] px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-pixel-12 text-[11px] text-[#FFD166]">
                    {t('lobby.officialTopic')}
                  </span>
                  <span className="border border-[#5A3D30] bg-[#2A1A14] px-1.5 py-0.5 font-pixel-8 text-[9px] uppercase text-[#B5CF6A]">
                    {isEn ? selectedTopic.categoryEn : selectedTopic.categoryZh}
                  </span>
                </div>
                <div className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug text-[#FFF1B8]">
                  {selectedTopic.emoji}{' '}
                  {isEn ? selectedTopic.titleEn : selectedTopic.titleZh}
                </div>
                <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                  {t('lobby.thinkingAngles', {
                    hint: isEn
                      ? selectedTopic.promptHintEn
                      : selectedTopic.promptHintZh,
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedTopic((prev) => pickRandomTopic(prev.id, locale))
                }
                className="shrink-0 cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-2.5 py-1.5 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
              >
                {t('lobby.rerollTopic')}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 border-2 border-[#B5CF6A] bg-[#141A16] px-3 py-1.5">
                <div className="min-w-0">
                  <div className="font-pixel-12 text-[11px] text-[#B5CF6A]">
                    {t('lobby.randomSeed')}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-bold text-[#FFF1B8]">
                    {adhdSeed.emoji}{' '}
                    {isEn ? adhdSeed.wordEn : adhdSeed.wordZh}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAdhdSeed((prev) => pickRandomAdhdSeed(prev.id, locale))
                  }
                  className="shrink-0 cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-2.5 py-1 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
                >
                  {t('lobby.rerollSeed')}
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
                      className={`cursor-pointer border px-2 py-1 text-center ${
                        active
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                      }`}
                    >
                      <span className="text-[11px] font-bold">
                        {isEn ? opt.labelEn : opt.labelZh}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Hero & Difficulty Compact Row */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <div className="mb-1 font-pixel-12 text-[11px] text-[#DFC9A4]">
                {t('runSetup.heroClass')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {HERO_LIST.map((hero) => {
                  const active = heroId === hero.id;
                  return (
                    <button
                      key={hero.id}
                      type="button"
                      onClick={() => setHeroId(hero.id)}
                      className={`cursor-pointer border-2 px-1.5 py-1 text-left ${
                        active
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#5A3D30]'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <span
                          className="inline-block h-2 w-2 shrink-0"
                          style={{ backgroundColor: hero.accentHex }}
                        />
                        <span className="truncate text-[11px] font-bold">
                          {isEn ? hero.nameEn : hero.name}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-pixel-12 text-[10px] text-[#B8946A]">
                        HP {hero.maxHp} · ATK {hero.baseAtk}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1 font-pixel-12 text-[11px] text-[#DFC9A4]">
                {t('runSetup.intensity')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {DIFFICULTY_LIST.map((preset) => {
                  const active = difficulty === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDifficulty(preset.id)}
                      className="cursor-pointer border-2 px-1.5 py-1 text-left"
                      style={{
                        borderColor: active ? preset.accentHex : '#3B2621',
                        backgroundColor: active ? preset.bgHex : '#141A16',
                      }}
                    >
                      <div
                        className="truncate text-[11px] font-bold"
                        style={{ color: active ? preset.accentHex : '#DFC9A4' }}
                      >
                        {isEn ? preset.labelEn : preset.labelZh}
                      </div>
                      <div className="mt-0.5 truncate font-pixel-12 text-[10px] text-[#B8946A]">
                        {t('runSetup.intensityBadge', {
                          badge: isEn ? preset.badgeEn : preset.badgeZh,
                          sec: preset.restDurationSec,
                        })}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. Compact 3 Biome Ecology Map Cards */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-pixel-12 text-[11px] text-[#DFC9A4]">
                {t('runSetup.biomeHeading')}
              </span>
              <span className="font-pixel-12 text-[11px] text-[#B5CF6A]">
                {t('runSetup.biomeSingleMap')}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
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
                    <div className="relative h-10 w-full overflow-hidden border-b border-[#3B2621] bg-[#141A16]">
                      <img
                        src={m.thumbPath}
                        alt={isEn ? m.nameEn : m.nameZh}
                        className="pixel-art h-full w-full object-cover opacity-85 group-hover:opacity-100"
                      />
                      {active && (
                        <span className="absolute top-0.5 right-0.5 border border-[#FFD166] bg-[#3E2A20]/95 px-1 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                          ★
                        </span>
                      )}
                    </div>
                    <div className="p-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-bold">
                          {isEn ? m.nameEn : m.nameZh}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#B5CF6A]">
                        {isEn ? m.tagEn : m.tagZh}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions (~44px) */}
        <div className="flex items-center justify-end gap-2 border-t-2 border-[#3B2621] bg-[#141A16] px-3.5 py-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-3 py-1 text-xs text-[#DFC9A4] hover:border-[#DFC9A4] hover:text-[#FFF8E7]"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-4 py-1 text-xs font-bold text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
          >
            {t('runSetup.startClimb')}
          </button>
        </div>
      </div>
    </div>
  );
}
