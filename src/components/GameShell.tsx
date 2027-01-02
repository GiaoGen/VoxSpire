'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import BattleCanvas from '@/components/BattleCanvas';
import LobbyView from '@/components/LobbyView';
import SettingsModal from '@/components/SettingsModal';
import SummaryView from '@/components/SummaryView';
import { ADHD_SEED_WORDS, pickRandomAdhdSeed } from '@/config/adhdSeeds';
import { getTopicById, getTopicsForLocale } from '@/config/topics';
import type {
  AppViewStage,
  HeroId,
  LeaderboardChallengeTarget,
  RunResultPayload,
  RunStartOptions,
} from '@/game/core/types';
import { t as translateForLocale } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
import { getWeaponTierForLevel, useMetaStore } from '@/store/useMetaStore';

function resolveAdhdSeedEmoji(
  seedWord: string,
  explicitEmoji?: string
): string {
  if (explicitEmoji && explicitEmoji.trim().length > 0) {
    return explicitEmoji.trim();
  }
  const normalized = seedWord.trim().toLowerCase();
  const matched = ADHD_SEED_WORDS.find(
    (item) =>
      item.wordZh.toLowerCase() === normalized ||
      item.wordEn.toLowerCase() === normalized
  );
  return matched?.emoji ?? '⚡';
}

export default function GameShell() {
  const hydrated = useMetaStore((s) => s.hydrated);
  const tutorialCompleted = useMetaStore((s) => s.tutorialCompleted);
  const selectedHeroId = useMetaStore((s) => s.selectedHeroId);
  const selectedMapId = useMetaStore((s) => s.selectedMapId);
  const selectedDifficulty = useMetaStore((s) => s.selectedDifficulty);
  const settings = useMetaStore((s) => s.settings);
  const { locale, t } = useT();

  const [stage, setStage] = useState<AppViewStage | null>(null);
  const [activeRunOpts, setActiveRunOpts] = useState<RunStartOptions | null>(
    null
  );
  const [lastResult, setLastResult] = useState<RunResultPayload | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [tutorialKey, setTutorialKey] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);

  const stageBootstrappedRef = useRef(false);
  const lastRecordedRunIdRef = useRef<string | null>(null);

  // Hydrate persisted meta save safely on client mount (ZERO SSR hydration mismatch)
  useEffect(() => {
    useMetaStore.getState().hydrate();
  }, []);

  // Keep <html lang> synchronized with active locale for font & typography rules
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  // Once hydrated, route first-time players to mandatory L0 tutorial, returning players to Lobby
  useEffect(() => {
    if (!hydrated || stageBootstrappedRef.current) return;
    stageBootstrappedRef.current = true;
    useGameStore.getState().setDebugBarOpen(settings.showDebugBar);
    setStage(tutorialCompleted ? 'lobby' : 'tutorial');
  }, [hydrated, tutorialCompleted, settings.showDebugBar]);

  // Keep debug bar visibility synced when toggled in SettingsModal
  useEffect(() => {
    if (!hydrated) return;
    useGameStore.getState().setDebugBarOpen(settings.showDebugBar);
  }, [hydrated, settings.showDebugBar]);

  // Auto-dismiss lobby welcome/reward toast after 5 seconds
  useEffect(() => {
    if (!lobbyToast) return;
    const timer = window.setTimeout(() => {
      setLobbyToast(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [lobbyToast]);

  const handleTutorialComplete = useCallback(() => {
    const meta = useMetaStore.getState();
    const firstCompletion = !meta.tutorialCompleted;
    const activeLocale = meta.settings.locale;
    meta.completeTutorial(20);
    if (firstCompletion) {
      setLobbyToast(translateForLocale(activeLocale, 'lobby.toastTutorialDone'));
    } else {
      setLobbyToast(translateForLocale(activeLocale, 'lobby.toastReturnedCamp'));
    }
    setStage('lobby');
  }, []);

  const handleReplayTutorial = useCallback(() => {
    setSettingsOpen(false);
    setLobbyToast(null);
    useGameStore
      .getState()
      .setDebugBarOpen(useMetaStore.getState().settings.showDebugBar);
    setTutorialKey((k) => k + 1);
    setStage('tutorial');
  }, []);

  const handleStartRun = useCallback((opts: RunStartOptions) => {
    const meta = useMetaStore.getState();
    const heroId: HeroId = opts.heroId ?? meta.selectedHeroId;
    const enrichedOpts: RunStartOptions = {
      ...opts,
      heroId,
      difficulty: opts.difficulty ?? meta.selectedDifficulty,
      mapId: opts.mapId ?? meta.selectedMapId,
      weaponLevel: 1,
      weaponTier: 1,
      locale: opts.locale ?? meta.settings.locale,
      isTutorial: false,
    };

    setLobbyToast(null);
    setActiveRunOpts(enrichedOpts);
    useGameStore.getState().setDebugBarOpen(meta.settings.showDebugBar);
    setRunKey((k) => k + 1);
    setStage('run');
  }, []);

  const handleChallengeFromLeaderboard = useCallback(
    (target: LeaderboardChallengeTarget) => {
      const meta = useMetaStore.getState();
      const activeLocale = meta.settings.locale;
      const isEn = activeLocale !== 'zh-CN';

      if (target.mode === 'topic') {
        const candidateId =
          target.topicId ??
          (target.boardKey.startsWith('topic:')
            ? target.boardKey.slice('topic:'.length)
            : undefined);
        const localeTopics = getTopicsForLocale(activeLocale);
        const resolvedTopic =
          (candidateId ? getTopicById(candidateId) : undefined) ??
          localeTopics[0];

        handleStartRun({
          mode: 'topic',
          topicId: resolvedTopic?.id ?? localeTopics[0].id,
          heroId: meta.selectedHeroId,
          difficulty: meta.selectedDifficulty,
          mapId: meta.selectedMapId,
          weaponLevel: 1,
          weaponTier: 1,
          locale: activeLocale,
        });
        return;
      }

      const trimmedSeed = target.adhdSeedWord?.trim();
      if (trimmedSeed) {
        handleStartRun({
          mode: 'free',
          freeDurationSec: 0,
          adhdSeedWord: trimmedSeed,
          adhdSeedEmoji: resolveAdhdSeedEmoji(
            trimmedSeed,
            target.adhdSeedEmoji
          ),
          heroId: meta.selectedHeroId,
          difficulty: meta.selectedDifficulty,
          mapId: meta.selectedMapId,
          weaponLevel: 1,
          weaponTier: 1,
          locale: activeLocale,
        });
        return;
      }

      const fallbackSeed = pickRandomAdhdSeed(undefined, activeLocale);
      handleStartRun({
        mode: 'free',
        freeDurationSec: 0,
        adhdSeedWord: isEn ? fallbackSeed.wordEn : fallbackSeed.wordZh,
        adhdSeedEmoji: fallbackSeed.emoji,
        heroId: meta.selectedHeroId,
        difficulty: meta.selectedDifficulty,
        mapId: meta.selectedMapId,
        weaponLevel: 1,
        weaponTier: 1,
        locale: activeLocale,
      });
    },
    [handleStartRun]
  );

  const handleRunComplete = useCallback((result: RunResultPayload) => {
    if (lastRecordedRunIdRef.current !== result.id) {
      lastRecordedRunIdRef.current = result.id;
      // V1.1 dual economy: in-run coins are spent in ShopModal; post-run metaCoins
      // are awarded once finalScore settles inside SummaryView.
      useMetaStore.getState().recordRunResult({
        ...result,
        coinsEarned: 0,
      });
    }
    setLastResult(result);
    setStage('summary');
  }, []);

  const handleClimbAgain = useCallback(() => {
    const meta = useMetaStore.getState();
    const heroId: HeroId =
      activeRunOpts?.heroId ?? lastResult?.heroId ?? meta.selectedHeroId;
    const nextOpts: RunStartOptions = {
      mode: activeRunOpts?.mode ?? lastResult?.mode ?? 'free',
      topicId: activeRunOpts?.topicId ?? lastResult?.topicId,
      freeDurationSec: activeRunOpts?.freeDurationSec ?? 0,
      adhdSeedWord: undefined, // Roll a fresh random ADHD seed word on replay!
      adhdSeedEmoji: undefined,
      heroId,
      difficulty: activeRunOpts?.difficulty ?? meta.selectedDifficulty,
      mapId: activeRunOpts?.mapId ?? meta.selectedMapId,
      weaponLevel: 1,
      weaponTier: 1,
      locale: meta.settings.locale,
      isTutorial: false,
    };

    setActiveRunOpts(nextOpts);
    useGameStore.getState().setDebugBarOpen(meta.settings.showDebugBar);
    setRunKey((k) => k + 1);
    setStage('run');
  }, [activeRunOpts, lastResult]);

  const handleReturnLobby = useCallback(() => {
    setSettingsOpen(false);
    setStage('lobby');
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  // Pre-hydration dark forest loading card (identical on SSR & initial client render)
  if (!hydrated || stage === null) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-[#141A16] p-4 text-[#F4E6CC]">
        <div
          className="w-full max-w-[360px] border-2 border-[#5A3D30] bg-[#1F2A22] p-1 text-center"
          style={{ boxShadow: '4px 4px 0 #2A1A14' }}
        >
          <div className="border border-[#3B2621] bg-[#1F2A22] px-6 py-5">
            <div className="font-pixel-8 text-[10px] tracking-widest text-[#B5CF6A]">
              {t('lobby.loadingTitle')}
            </div>
            <div className="mt-2 font-pixel-12 text-sm text-[#FFD166]">
              {t('lobby.loadingCamp')}
            </div>
            <div className="mt-1.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
              RESTORING CAMPFIRE ARCHIVE
            </div>
          </div>
        </div>
      </main>
    );
  }

  const tutorialHeroLevel = 1;
  const runWeaponLevel = 1;

  return (
    <div className="relative min-h-screen w-full bg-[#141A16] text-[#F4E6CC]">
      {/* Lobby Reward Toast (+20 Coins on first tutorial completion) */}
      {stage === 'lobby' && lobbyToast && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3">
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-2 border-2 border-[#FFD166] bg-[#3E2A20]/96 px-3.5 py-2 text-xs text-[#FFF1B8]"
            style={{ boxShadow: '3px 3px 0 #141A16' }}
          >
            <img
              src="/assets/ui/icon_coin.png"
              alt=""
              width={16}
              height={16}
              className="pixel-art shrink-0"
            />
            <span>{lobbyToast}</span>
            <button
              type="button"
              onClick={() => setLobbyToast(null)}
              className="ml-1 cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-1.5 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:text-[#FFF8E7]"
              aria-label={t('lobby.closeToastAria')}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Stage 1: L0 Campfire Lobby */}
      {stage === 'lobby' && (
        <LobbyView
          onStartRun={handleStartRun}
          onChallenge={handleChallengeFromLeaderboard}
          onReplayTutorial={handleReplayTutorial}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {/* Stage 2: Mandatory First-Visit / Replayable L0 Tutorial */}
      {stage === 'tutorial' && (
        <BattleCanvas
          key={`tutorial-${tutorialKey}`}
          isTutorial
          initialRunOpts={{
            mode: 'free',
            heroId: selectedHeroId,
            weaponLevel: tutorialHeroLevel,
            weaponTier: getWeaponTierForLevel(tutorialHeroLevel),
            locale: settings.locale,
            isTutorial: true,
          }}
          weaponLevel={tutorialHeroLevel}
          bgmVolume={settings.bgmVolume}
          sfxVolume={settings.sfxVolume}
          cameraMotion={settings.cameraMotion}
          autoCastCards={settings.autoCastCards}
          onTutorialComplete={handleTutorialComplete}
          onReturnLobby={handleReturnLobby}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {/* Stage 3: Live Climbing Run */}
      {stage === 'run' && (
        <BattleCanvas
          key={`run-${runKey}`}
          initialRunOpts={
            activeRunOpts ?? {
              mode: 'free',
              freeDurationSec: 0,
              heroId: selectedHeroId,
              difficulty: selectedDifficulty,
              mapId: selectedMapId,
              weaponLevel: 1,
              weaponTier: 1,
              locale: settings.locale,
            }
          }
          weaponLevel={runWeaponLevel}
          bgmVolume={settings.bgmVolume}
          sfxVolume={settings.sfxVolume}
          cameraMotion={settings.cameraMotion}
          autoCastCards={settings.autoCastCards}
          onRunComplete={handleRunComplete}
          onReturnLobby={handleReturnLobby}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {/* Stage 4: Post-Run AI/Local Summary & 1080x1440 Poster Export */}
      {stage === 'summary' && lastResult && (
        <SummaryView
          result={lastResult}
          onClimbAgain={handleClimbAgain}
          onReturnLobby={handleReturnLobby}
          onChallenge={handleChallengeFromLeaderboard}
        />
      )}

      {/* Global Pixel Settings Modal (accessible from any stage) */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onReplayTutorial={handleReplayTutorial}
      />
    </div>
  );
}
