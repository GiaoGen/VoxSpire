'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AuthModal } from '@/components/AuthModal';
import { LeaderboardModal } from '@/components/LeaderboardPanel';
import { QuotaBadge } from '@/components/QuotaBadge';
import { UpgradeModal } from '@/components/UpgradeModal';
import {
  ADHD_SEED_WORDS,
  getAdhdSeedsForLocale,
  pickRandomAdhdSeed,
  type AdhdSeedWord,
} from '@/config/adhdSeeds';
import { HERO_CONFIGS, HERO_LIST } from '@/config/characters';
import {
  DIFFICULTY_LIST,
  getDifficultyPreset,
} from '@/config/difficulty';
import { SELECTABLE_MAPS } from '@/config/layers';
import { ENDLESS_BOARD_KEY, LEADERBOARD_LIMITS } from '@/config/leaderboard';
import { FREE_DURATION_OPTIONS } from '@/config/run';
import {
  getTopicById,
  getTopicsForLocale,
  pickRandomTopic,
  type TopicDef,
} from '@/config/topics';
import {
  WEAPON_RARITY_META,
  getWeaponsForHero,
  type WeaponDef,
} from '@/config/weapons';
import type {
  DifficultyId,
  FreeDurationOption,
  GameMode,
  HeroId,
  LeaderboardChallengeTarget,
  RunStartOptions,
  WeaponId,
  WeaponTier,
} from '@/game/core/types';
import { t as translateForLocale, type LocaleId } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';
import { MicMeter, type MicMeterError } from '@/voice/MicMeter';

export interface LobbyViewProps {
  onStartRun: (opts: RunStartOptions) => void;
  onChallenge?: (target: LeaderboardChallengeTarget) => void;
  onReplayTutorial: () => void;
  onOpenSettings: () => void;
}

const SHOWCASE_WIDTH = 240;
const SHOWCASE_HEIGHT = 140;
const MIC_SEGMENTS = 12;

// Crop center campfire clearing from 640x360 public/assets/bg/l0_camp.png
const CAMP_CROP_X = 200;
const CAMP_CROP_Y = 56;
// Campfire pit position in showcase logical coordinates
const FIRE_X = 110;
const FIRE_Y = 74;
// Hero standing beside the campfire facing right
const HERO_X = 76;
const HERO_Y = 118;

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  life: number;
  maxLife: number;
  size: number;
}

interface PreviewSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface PreviewProjectile {
  kind: 'slash' | 'orb' | 'arrow';
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  arcSign: number;
  golden: boolean;
  tier: WeaponTier;
  age: number;
  duration: number;
  burstDone: boolean;
}

interface StarburstRing {
  x: number;
  y: number;
  age: number;
  duration: number;
}

function getMicErrorNotice(code: string, locale: LocaleId): string {
  switch (code) {
    case 'MIC_PERMISSION_DENIED':
      return translateForLocale(locale, 'lobby.micErrDenied');
    case 'MIC_NOT_FOUND':
      return translateForLocale(locale, 'lobby.micErrNotFound');
    default:
      return translateForLocale(locale, 'lobby.micErrUnsupported');
  }
}

interface WeaponDetailModalProps {
  weapons: readonly WeaponDef[];
  activeWeaponId: WeaponId;
  heroName: string;
  heroAccentHex: string;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onClose: () => void;
  onPreviewAttack: () => void;
}

function WeaponDetailModal({
  weapons,
  activeWeaponId,
  heroName,
  heroAccentHex,
  onSelectWeapon,
  onClose,
  onPreviewAttack,
}: WeaponDetailModalProps) {
  const { isEn, t } = useT();
  const activeIdx = Math.max(
    0,
    weapons.findIndex((w) => w.id === activeWeaponId)
  );
  const weapon = weapons[activeIdx] ?? weapons[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && weapons.length > 1) {
        e.preventDefault();
        const prev = weapons[(activeIdx - 1 + weapons.length) % weapons.length];
        if (prev) onSelectWeapon(prev.id);
      } else if (e.key === 'ArrowRight' && weapons.length > 1) {
        e.preventDefault();
        const next = weapons[(activeIdx + 1) % weapons.length];
        if (next) onSelectWeapon(next.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIdx, weapons, onSelectWeapon, onClose]);

  if (!weapon) return null;

  const rm = WEAPON_RARITY_META[weapon.rarity];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? weapon.nameEn : weapon.nameZh}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/82 p-4 text-[#F4E6CC]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[440px] border-2 bg-[#1F2A22]"
        style={{
          borderColor: rm.borderHex,
          boxShadow: 'inset 0 0 0 1px #3B2621, 6px 6px 0 #141A16',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3B2621] bg-[#2A1A14] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="shrink-0 border px-1.5 py-0.5 font-pixel-8 text-[9px]"
              style={{
                borderColor: rm.borderHex,
                backgroundColor: rm.bgHex,
                color: rm.textHex,
              }}
            >
              {isEn ? rm.labelEn : rm.labelZh}
            </span>
            <h3
              className="truncate text-sm font-bold tracking-wide"
              style={{ color: rm.textHex }}
            >
              {isEn ? weapon.nameEn : weapon.nameZh}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('lobby.weaponCloseAria')}
            className="cursor-pointer border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-3.5">
            {/* Pixel Icon Pedestal */}
            <div
              className="relative flex h-20 w-20 shrink-0 items-center justify-center border-2 bg-[#141A16]"
              style={{
                borderColor: rm.borderHex,
                boxShadow: `inset 0 0 14px ${rm.borderHex}33`,
              }}
            >
              <img
                src={weapon.iconPath}
                alt={isEn ? weapon.nameEn : weapon.nameZh}
                width={56}
                height={56}
                className="pixel-art h-14 w-14 object-contain"
              />
              <span
                className="absolute right-1 bottom-1 block h-2 w-2"
                style={{ backgroundColor: rm.borderHex }}
              />
            </div>

            {/* Key Attributes */}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#3B2621] pb-1">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('lobby.weaponClass')}
                </span>
                <span style={{ color: heroAccentHex }}>{heroName}</span>
              </div>
              <div className="flex items-center justify-between border-b border-[#3B2621] pb-1">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('lobby.weaponVfx')}
                </span>
                <span className="text-[#FFF1B8]">
                  {isEn ? weapon.vfxTagEn : weapon.vfxTagZh}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-[#3B2621] pb-1">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('lobby.weaponDmgMult')}
                </span>
                <span className="font-pixel-tabular text-xs text-[#FFD166]">
                  ×{weapon.damageMult.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('lobby.weaponAcquire')}
                </span>
                <span className="text-[#B5CF6A]">
                  {weapon.shopPrice === 0
                    ? t('lobby.weaponAcquireDefault')
                    : t('lobby.weaponAcquireShop', { price: weapon.shopPrice })}
                </span>
              </div>
            </div>
          </div>

          {/* Description Parchment */}
          <div className="border-2 border-[#3B2621] bg-[#141A16]/95 p-3">
            <div className="font-pixel-8 text-[9px] tracking-wider text-[#B8946A]">
              {t('lobby.weaponChronicle')}
            </div>
            <p className="mt-1.5 font-pixel-12 text-xs leading-relaxed text-[#FFF8E7]">
              {isEn ? weapon.descriptionEn : weapon.descriptionZh}
            </p>
          </div>

          {/* Mini 6-Icon Switcher Strip */}
          <div className="grid grid-cols-6 gap-1.5">
            {weapons.map((item) => {
              const itemRm = WEAPON_RARITY_META[item.rarity];
              const isCurrent = item.id === weapon.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectWeapon(item.id)}
                  title={isEn ? item.nameEn : item.nameZh}
                  className={`flex h-11 cursor-pointer items-center justify-center border-2 transition-transform ${
                    isCurrent
                      ? 'scale-105 bg-[#2A1A14]'
                      : 'bg-[#141A16]/85 opacity-70 hover:opacity-100'
                  }`}
                  style={{
                    borderColor: isCurrent ? '#FFF1B8' : itemRm.borderHex,
                  }}
                >
                  <img
                    src={item.iconPath}
                    alt={isEn ? item.nameEn : item.nameZh}
                    width={24}
                    height={24}
                    className="pixel-art h-6 w-6 object-contain"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-2 border-t-2 border-[#3B2621] bg-[#2A1A14] px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const prev =
                  weapons[(activeIdx - 1 + weapons.length) % weapons.length];
                if (prev) onSelectWeapon(prev.id);
              }}
              className="cursor-pointer border border-[#5A3D30] bg-[#141A16] px-2 py-1 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            >
              ◀
            </button>
            <span className="font-pixel-8 text-[10px] text-[#B8946A]">
              {activeIdx + 1} / {weapons.length}
            </span>
            <button
              type="button"
              onClick={() => {
                const next = weapons[(activeIdx + 1) % weapons.length];
                if (next) onSelectWeapon(next.id);
              }}
              className="cursor-pointer border border-[#5A3D30] bg-[#141A16] px-2 py-1 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            >
              ▶
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPreviewAttack();
              }}
              className="cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-3 py-1 text-xs text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
            >
              {t('lobby.previewAttack')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer border-2 border-[#5A3D30] bg-[#141A16] px-3 py-1 text-xs text-[#DFC9A4] hover:border-[#B8946A] hover:text-[#FFF8E7]"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LobbyView({
  onStartRun,
  onChallenge,
  onReplayTutorial,
  onOpenSettings,
}: LobbyViewProps) {
  const coins = useMetaStore((s) => s.coins);
  const bestScore = useMetaStore((s) => s.bestScore);
  const playerName = useMetaStore((s) => s.playerName);
  const runHistory = useMetaStore((s) => s.runHistory);
  const selectedHeroId = useMetaStore((s) => s.selectedHeroId);
  const selectedMapId = useMetaStore((s) => s.selectedMapId);
  const selectedDifficulty = useMetaStore((s) => s.selectedDifficulty);
  const settings = useMetaStore((s) => s.settings);
  const setSelectedHero = useMetaStore((s) => s.setSelectedHero);
  const setSelectedMap = useMetaStore((s) => s.setSelectedMap);
  const setSelectedDifficulty = useMetaStore((s) => s.setSelectedDifficulty);
  const setPlayerName = useMetaStore((s) => s.setPlayerName);
  const updateSettings = useMetaStore((s) => s.updateSettings);
  const { locale, isEn, t, pickL } = useT();

  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardBoardKey, setLeaderboardBoardKey] =
    useState<string>(ENDLESS_BOARD_KEY);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [quotaRefreshKey, setQuotaRefreshKey] = useState(0);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [mode, setMode] = useState<GameMode>('topic');
  const [selectedTopic, setSelectedTopic] = useState<TopicDef>(
    () => getTopicsForLocale(settings.locale)[0]
  );
  const [freeDurationSec, setFreeDurationSec] =
    useState<FreeDurationOption>(0);
  const [selectedAdhdSeed, setSelectedAdhdSeed] = useState<AdhdSeedWord>(() =>
    pickRandomAdhdSeed(undefined, settings.locale)
  );
  const [inspectWeaponId, setInspectWeaponId] = useState<WeaponId | null>(null);

  const localeTopics = getTopicsForLocale(locale);
  const activeTopic = localeTopics.some((item) => item.id === selectedTopic.id)
    ? selectedTopic
    : localeTopics[0];
  const localeSeeds = getAdhdSeedsForLocale(locale);
  const adhdSeed = localeSeeds.some((item) => item.id === selectedAdhdSeed.id)
    ? selectedAdhdSeed
    : localeSeeds[0];

  // Keep <html lang> synced when LobbyView renders standalone or switches locale
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  // Showcase attack preview trigger (starts at 0 so initial mount idles calmly)
  const [previewTrigger, setPreviewTrigger] = useState<{
    nonce: number;
    fromUpgrade: boolean;
  }>({ nonce: 0, fromUpgrade: false });

  // MicMeter test state
  const micMeterRef = useRef<MicMeter | null>(null);
  const micRafRef = useRef<number>(0);
  const [micTesting, setMicTesting] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micErrorCode, setMicErrorCode] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const heroConfig = HERO_CONFIGS[selectedHeroId] ?? HERO_CONFIGS.acorn_knight;
  const currentWeaponTier = 1 as WeaponTier;
  const activeDifficultyPreset = getDifficultyPreset(selectedDifficulty);
  const activeMapSpec =
    SELECTABLE_MAPS.find((m) => m.id === selectedMapId) ?? SELECTABLE_MAPS[0];

  const lastRun = runHistory.length > 0 ? runHistory[0] : null;
  const heroArsenal = getWeaponsForHero(selectedHeroId);

  const handleCommitPlayerName = () => {
    if (nameDraft !== null) {
      setPlayerName(nameDraft);
      setNameDraft(null);
    }
  };

  const stopMicTest = useCallback(() => {
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (micMeterRef.current) {
      micMeterRef.current.stop();
      micMeterRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      stopMicTest();
    };
  }, [stopMicTest]);

  const handleToggleMicTest = async () => {
    if (micBusy) return;
    if (micTesting) {
      stopMicTest();
      return;
    }

    setMicBusy(true);
    setMicErrorCode(null);
    const meter = new MicMeter();
    try {
      await meter.start();
      micMeterRef.current = meter;
      setMicTesting(true);

      const sampleLoop = () => {
        const activeMeter = micMeterRef.current;
        if (!activeMeter || !activeMeter.isRunning()) {
          setMicLevel(0);
          return;
        }
        setMicLevel(activeMeter.getLevel());
        micRafRef.current = requestAnimationFrame(sampleLoop);
      };
      micRafRef.current = requestAnimationFrame(sampleLoop);
    } catch (err) {
      meter.stop();
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as MicMeterError).code)
          : 'MIC_UNSUPPORTED';
      setMicErrorCode(code);
      setMicTesting(false);
      setMicLevel(0);
    } finally {
      setMicBusy(false);
    }
  };

  const handleSelectHero = (heroId: HeroId) => {
    setSelectedHero(heroId);
    setInspectWeaponId(null);
    setPreviewTrigger((prev) => ({
      nonce: prev.nonce + 1,
      fromUpgrade: false,
    }));
  };

  const handleLocaleChange = (nextLocale: LocaleCode) => {
    updateSettings({ locale: nextLocale });
    const nextTopics = getTopicsForLocale(nextLocale);
    if (!nextTopics.some((item) => item.id === activeTopic.id)) {
      setSelectedTopic(pickRandomTopic(undefined, nextLocale));
    }
    const nextSeeds = getAdhdSeedsForLocale(nextLocale);
    if (!nextSeeds.some((item) => item.id === adhdSeed.id)) {
      setSelectedAdhdSeed(pickRandomAdhdSeed(undefined, nextLocale));
    }
  };

  const openLeaderboard = useCallback((boardKey: string) => {
    setLeaderboardBoardKey(boardKey);
    setLeaderboardOpen(true);
  }, []);

  const handleStartRun = () => {
    stopMicTest();
    onStartRun({
      mode,
      topicId: mode === 'topic' ? activeTopic.id : undefined,
      freeDurationSec: mode === 'free' ? freeDurationSec : undefined,
      adhdSeedWord:
        mode === 'free' ? (isEn ? adhdSeed.wordEn : adhdSeed.wordZh) : undefined,
      adhdSeedEmoji: mode === 'free' ? adhdSeed.emoji : undefined,
      heroId: selectedHeroId,
      difficulty: selectedDifficulty,
      mapId: selectedMapId,
      weaponLevel: 1,
      weaponTier: 1,
      locale,
    });
  };

  const handleChallengeFromModal = useCallback(
    (target: LeaderboardChallengeTarget) => {
      stopMicTest();
      setLeaderboardOpen(false);
      setMode(target.mode);

      if (target.mode === 'topic') {
        const candidateId =
          target.topicId ??
          (target.boardKey.startsWith('topic:')
            ? target.boardKey.slice('topic:'.length)
            : undefined);
        const matchedTopic =
          (candidateId ? getTopicById(candidateId) : undefined) ??
          getTopicsForLocale(locale)[0];
        if (matchedTopic) {
          setSelectedTopic(matchedTopic);
        }
      } else if (target.adhdSeedWord?.trim()) {
        const normalized = target.adhdSeedWord.trim().toLowerCase();
        const matchedSeed = ADHD_SEED_WORDS.find(
          (item) =>
            item.wordZh.toLowerCase() === normalized ||
            item.wordEn.toLowerCase() === normalized
        );
        if (matchedSeed) {
          setSelectedAdhdSeed(matchedSeed);
        }
      }

      if (onChallenge) {
        onChallenge(target);
        return;
      }

      // Direct fallback if LobbyView is mounted standalone without GameShell's onChallenge
      if (target.mode === 'topic') {
        onStartRun({
          mode: 'topic',
          topicId: target.topicId ?? activeTopic.id,
          heroId: selectedHeroId,
          difficulty: selectedDifficulty,
          mapId: selectedMapId,
          weaponLevel: 1,
          weaponTier: 1,
          locale,
        });
      } else {
        const fallbackSeed = pickRandomAdhdSeed(undefined, locale);
        onStartRun({
          mode: 'free',
          freeDurationSec: 0,
          adhdSeedWord:
            target.adhdSeedWord?.trim() ||
            (isEn ? fallbackSeed.wordEn : fallbackSeed.wordZh),
          adhdSeedEmoji: target.adhdSeedEmoji || fallbackSeed.emoji,
          heroId: selectedHeroId,
          difficulty: selectedDifficulty,
          mapId: selectedMapId,
          weaponLevel: 1,
          weaponTier: 1,
          locale,
        });
      }
    },
    [
      stopMicTest,
      onChallenge,
      onStartRun,
      activeTopic.id,
      selectedHeroId,
      selectedDifficulty,
      selectedMapId,
      locale,
      isEn,
    ]
  );

  // Campfire Hero Showcase Canvas 2D Loop (240x140 logical -> nearest neighbor)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const weaponAssetKey = heroConfig.weaponTextures[currentWeaponTier];
    const urls = {
      bg: '/assets/bg/l0_camp.png',
      h0: `/assets/heroes/${selectedHeroId}_idle0.png`,
      h1: `/assets/heroes/${selectedHeroId}_idle1.png`,
      weapon: `/assets/${weaponAssetKey}.png`,
      shadow: '/assets/fx/foot_shadow.png',
      slashArc: '/assets/fx/slash_arc.png',
      slashCrit: '/assets/fx/slash_crit.png',
      slashLv5: '/assets/fx/slash_lv5.png',
      orbFirefly: '/assets/fx/orb_firefly.png',
      orbStar: '/assets/fx/orb_star.png',
      starburst: '/assets/fx/starburst_fx.png',
      arrowLeaf: '/assets/fx/arrow_leaf.png',
      arrowGold: '/assets/fx/arrow_gold.png',
      firefly: '/assets/fx/particle_firefly.png',
    };

    const imgs: Partial<Record<keyof typeof urls, HTMLImageElement>> = {};
    let cancelled = false;

    (Object.keys(urls) as Array<keyof typeof urls>).forEach((key) => {
      const img = new Image();
      img.src = urls[key];
      img.onload = () => {
        if (!cancelled) {
          imgs[key] = img;
        }
      };
    });

    // Persistent rising campfire embers
    const embers: EmberParticle[] = Array.from({ length: 16 }, (_, idx) => ({
      x: FIRE_X + ((idx * 7) % 13) - 6,
      y: FIRE_Y - (idx % 12) * 4,
      vx: ((idx % 5) - 2) * 2.4,
      vy: -(12 + (idx % 4) * 5),
      phase: idx * 0.9,
      life: (idx * 0.14) % 1.8,
      maxLife: 1.3 + (idx % 5) * 0.25,
      size: idx % 3 === 0 ? 2 : 1,
    }));

    const sparks: PreviewSpark[] = [];
    const projectiles: PreviewProjectile[] = [];
    const bursts: StarburstRing[] = [];

    const spawnSparks = (
      x: number,
      y: number,
      colors: readonly string[],
      count: number
    ) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 26 + Math.random() * 68;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 14,
          color: colors[i % colors.length],
          size: i % 2 === 0 ? 2 : 1,
          life: 0,
          maxLife: 0.24 + Math.random() * 0.26,
        });
      }
    };

    const fireClassPreviewShot = (shotIndex: number) => {
      const targetX = 188;
      const targetY = HERO_Y - 14;
      const tier = currentWeaponTier;

      if (selectedHeroId === 'acorn_knight') {
        projectiles.push({
          kind: 'slash',
          startX: HERO_X + 18,
          startY: HERO_Y - 14,
          targetX,
          targetY,
          x: HERO_X + 18,
          y: HERO_Y - 14,
          vx: tier === 5 ? 195 : 165,
          vy: 0,
          arcSign: shotIndex % 2 === 0 ? 1 : -1,
          golden: tier >= 3,
          tier,
          age: 0,
          duration: tier === 5 ? 0.55 : 0.44,
          burstDone: false,
        });
        if (tier === 5) {
          projectiles.push({
            kind: 'slash',
            startX: HERO_X + 12,
            startY: HERO_Y - 16,
            targetX,
            targetY,
            x: HERO_X + 12,
            y: HERO_Y - 16,
            vx: 225,
            vy: 0,
            arcSign: shotIndex % 2 === 0 ? -1 : 1,
            golden: true,
            tier: 5,
            age: -0.07,
            duration: 0.58,
            burstDone: false,
          });
        }
        spawnSparks(
          HERO_X + 22,
          HERO_Y - 14,
          tier >= 3
            ? ['#FFD166', '#FFF8E7', '#93BCE6']
            : ['#93BCE6', '#FFF8E7', '#B5CF6A'],
          7
        );
      } else if (selectedHeroId === 'firefly_weaver') {
        const orbCount = tier === 5 ? 3 : tier === 3 ? 2 : 1;
        for (let k = 0; k < orbCount; k += 1) {
          const sign =
            orbCount === 1
              ? shotIndex % 2 === 0
                ? -1
                : 1
              : k === 0
                ? -1
                : k === 1
                  ? 1
                  : 0.45;
          projectiles.push({
            kind: 'orb',
            startX: HERO_X + 15,
            startY: HERO_Y - 16 + (k - (orbCount - 1) / 2) * 4,
            targetX: 186 + (k % 2) * 8,
            targetY: HERO_Y - 16 + (k - 1) * 5,
            x: HERO_X + 15,
            y: HERO_Y - 16,
            vx: 0,
            vy: 0,
            arcSign: sign,
            golden: tier === 5,
            tier,
            age: -k * 0.055,
            duration: 0.42,
            burstDone: false,
          });
        }
        spawnSparks(
          HERO_X + 15,
          HERO_Y - 18,
          ['#C9A2E0', '#FFD166', '#FFF8E7'],
          5
        );
      } else {
        const arrowCount = tier === 5 ? 3 : tier === 3 ? 2 : 1;
        for (let k = 0; k < arrowCount; k += 1) {
          const offsetIdx = k - (arrowCount - 1) / 2;
          const isGold =
            tier === 5 && k === Math.floor(arrowCount / 2)
              ? true
              : tier >= 3 && shotIndex === 1 && k === 0;
          projectiles.push({
            kind: 'arrow',
            startX: HERO_X + 16,
            startY: HERO_Y - 15 + offsetIdx * 3,
            targetX: 236,
            targetY: HERO_Y - 15 + offsetIdx * 14,
            x: HERO_X + 16,
            y: HERO_Y - 15 + offsetIdx * 3,
            vx: isGold ? 290 : 240,
            vy: offsetIdx * 18,
            arcSign: 1,
            golden: isGold,
            tier,
            age: -k * 0.035,
            duration: 0.62,
            burstDone: false,
          });
        }
        spawnSparks(
          HERO_X + 16,
          HERO_Y - 15,
          ['#E39256', '#FFD166', '#FFF8E7', '#B5CF6A'],
          8
        );
      }
    };

    const shouldPreviewAttack = previewTrigger.nonce > 0;
    let shotsFired = 0;
    let lastShotAt = -1;
    let previewElapsed = 0;
    let prevTs = 0;

    if (shouldPreviewAttack && previewTrigger.fromUpgrade) {
      spawnSparks(
        HERO_X + 10,
        HERO_Y - 14,
        ['#FFD166', '#FFF1B8', '#F5A84A', '#B5CF6A'],
        14
      );
    }

    let rafId = 0;

    const renderFrame = (ts: number) => {
      if (cancelled) return;
      if (prevTs === 0) prevTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - prevTs) / 1000));
      prevTs = ts;
      const t = ts / 1000;
      previewElapsed += dt;

      if (shouldPreviewAttack && shotsFired < 2) {
        const triggerTime = shotsFired === 0 ? 0.04 : 0.34;
        if (previewElapsed >= triggerTime) {
          lastShotAt = previewElapsed;
          fireClassPreviewShot(shotsFired);
          shotsFired += 1;
        }
      }

      const timeSinceShot =
        lastShotAt >= 0 ? Math.max(0, previewElapsed - lastShotAt) : 99;
      const inAttackPose = shouldPreviewAttack && timeSinceShot < 0.28;

      ctx.clearRect(0, 0, SHOWCASE_WIDTH, SHOWCASE_HEIGHT);

      if (imgs.bg) {
        ctx.drawImage(
          imgs.bg,
          CAMP_CROP_X,
          CAMP_CROP_Y,
          SHOWCASE_WIDTH,
          SHOWCASE_HEIGHT,
          0,
          0,
          SHOWCASE_WIDTH,
          SHOWCASE_HEIGHT
        );
      } else {
        ctx.fillStyle = '#1F2A22';
        ctx.fillRect(0, 0, SHOWCASE_WIDTH, SHOWCASE_HEIGHT);
      }

      const flicker = Math.sin(t * 9.5) * 0.5 + Math.cos(t * 14.3) * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.14 + flicker * 0.03;
      ctx.fillStyle = '#E07A3A';
      ctx.beginPath();
      ctx.arc(FIRE_X, FIRE_Y, 44 + flicker * 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.16 + flicker * 0.04;
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(FIRE_X, FIRE_Y, 22 + flicker * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (const e of embers) {
        e.life += dt;
        if (e.life >= e.maxLife) {
          e.life = 0;
          e.x = FIRE_X + (Math.random() - 0.5) * 12;
          e.y = FIRE_Y - 2;
          e.vx = (Math.random() - 0.5) * 9;
          e.vy = -(13 + Math.random() * 14);
        }
        e.x += (e.vx + Math.sin(t * 4.5 + e.phase) * 7) * dt;
        e.y += e.vy * dt;
        const ratio = e.life / e.maxLife;
        ctx.fillStyle =
          ratio < 0.3 ? '#FFF1B8' : ratio < 0.7 ? '#FFD166' : '#E07A3A';
        ctx.globalAlpha = Math.max(0, 1 - ratio);
        ctx.fillRect(Math.round(e.x), Math.round(e.y), e.size, e.size);
      }
      ctx.globalAlpha = 1;

      for (let f = 0; f < 4; f += 1) {
        const fx = Math.round(
          26 + f * 62 + Math.sin(t * 1.3 + f * 2.1) * 10
        );
        const fy = Math.round(
          26 + (f % 2) * 28 + Math.cos(t * 1.8 + f * 1.7) * 6
        );
        const alpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 3.2 + f * 1.9));
        ctx.globalAlpha = alpha;
        if (imgs.firefly) {
          ctx.drawImage(imgs.firefly, fx, fy);
        } else {
          ctx.fillStyle = '#B5CF6A';
          ctx.fillRect(fx, fy, 2, 2);
        }
      }
      ctx.globalAlpha = 1;

      if (imgs.shadow) {
        ctx.drawImage(
          imgs.shadow,
          HERO_X - Math.round(imgs.shadow.width / 2),
          HERO_Y - Math.round(imgs.shadow.height / 2)
        );
      }

      const breathFrame = Math.sin(t * 3.2) > 0.2 ? 1 : 0;
      const heroSprite = breathFrame === 1 ? imgs.h1 ?? imgs.h0 : imgs.h0;
      let hx = HERO_X;
      let hy = HERO_Y;
      let heroRot = 0;
      let weaponAngle = Math.sin(t * 3.2) * 0.06;
      let weaponOffX = heroConfig.weaponOffset[0];
      let weaponOffY = heroConfig.weaponOffset[1];

      if (inAttackPose) {
        const p = Math.min(1, timeSinceShot / 0.24);
        const snap = Math.sin(p * Math.PI);
        if (selectedHeroId === 'acorn_knight') {
          const swingDir = shotsFired % 2 === 1 ? 1 : -1;
          hx += Math.round(snap * 8);
          heroRot = snap * 0.14;
          weaponAngle =
            swingDir === 1 ? -1.45 + p * 2.8 : 1.35 - p * 2.75;
          weaponOffX += Math.round(snap * 5);
        } else if (selectedHeroId === 'firefly_weaver') {
          hy -= Math.round(snap * 2);
          weaponAngle = -0.55 + snap * 0.75;
          weaponOffY -= Math.round(snap * 5);
        } else {
          hx -= Math.round(snap * 3);
          weaponOffX -= Math.round(snap * 4);
          weaponAngle = -snap * 0.12;
        }
      }

      if (heroSprite) {
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(heroRot);
        const scaleY = 1 + Math.sin(t * 3.2) * 0.025;
        ctx.scale(1, scaleY);
        ctx.drawImage(
          heroSprite,
          -Math.round(heroSprite.width / 2),
          -heroSprite.height
        );
        ctx.restore();
      }

      if (imgs.weapon) {
        ctx.save();
        ctx.translate(hx + weaponOffX, hy + weaponOffY);
        ctx.rotate(weaponAngle);
        ctx.drawImage(
          imgs.weapon,
          -Math.round(imgs.weapon.width * 0.25),
          -Math.round(imgs.weapon.height / 2)
        );
        ctx.restore();
      }

      for (let i = projectiles.length - 1; i >= 0; i -= 1) {
        const pr = projectiles[i];
        pr.age += dt;
        if (pr.age < 0) continue;
        if (pr.age >= pr.duration) {
          if (pr.kind === 'orb' && !pr.burstDone) {
            pr.burstDone = true;
            bursts.push({ x: pr.x, y: pr.y, age: 0, duration: 0.28 });
            spawnSparks(
              pr.x,
              pr.y,
              pr.golden
                ? ['#FFD166', '#FFF8E7', '#C9A2E0']
                : ['#C9A2E0', '#B5CF6A', '#FFF8E7'],
              9
            );
          }
          projectiles.splice(i, 1);
          continue;
        }

        const progress = pr.age / pr.duration;
        if (pr.kind === 'slash') {
          pr.x += pr.vx * dt;
          const img =
            pr.tier === 5
              ? imgs.slashLv5 ?? imgs.slashCrit
              : pr.golden
                ? imgs.slashCrit ?? imgs.slashArc
                : imgs.slashArc;
          if (img) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - progress * 0.85);
            ctx.translate(Math.round(pr.x), Math.round(pr.y));
            ctx.scale(1, pr.arcSign);
            ctx.drawImage(
              img,
              -Math.round(img.width / 2),
              -Math.round(img.height / 2)
            );
            ctx.restore();
          }
        } else if (pr.kind === 'orb') {
          const ctrlX = (pr.startX + pr.targetX) * 0.5;
          const ctrlY = (pr.startY + pr.targetY) * 0.5 + pr.arcSign * 26;
          const inv = 1 - progress;
          pr.x =
            inv * inv * pr.startX +
            2 * inv * progress * ctrlX +
            progress * progress * pr.targetX;
          pr.y =
            inv * inv * pr.startY +
            2 * inv * progress * ctrlY +
            progress * progress * pr.targetY;

          const img = pr.golden
            ? imgs.orbStar ?? imgs.orbFirefly
            : imgs.orbFirefly;
          if (img) {
            ctx.drawImage(
              img,
              Math.round(pr.x - img.width / 2),
              Math.round(pr.y - img.height / 2)
            );
          }
        } else {
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          const img = pr.golden
            ? imgs.arrowGold ?? imgs.arrowLeaf
            : imgs.arrowLeaf;
          if (img) {
            ctx.save();
            ctx.translate(Math.round(pr.x), Math.round(pr.y));
            ctx.rotate(Math.atan2(pr.vy, pr.vx));
            ctx.drawImage(
              img,
              -Math.round(img.width / 2),
              -Math.round(img.height / 2)
            );
            ctx.restore();
          }
        }
      }

      for (let i = bursts.length - 1; i >= 0; i -= 1) {
        const b = bursts[i];
        b.age += dt;
        if (b.age >= b.duration) {
          bursts.splice(i, 1);
          continue;
        }
        const ratio = b.age / b.duration;
        if (imgs.starburst) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - ratio);
          ctx.drawImage(
            imgs.starburst,
            Math.round(b.x - imgs.starburst.width / 2),
            Math.round(b.y - imgs.starburst.height / 2)
          );
          ctx.restore();
        }
      }

      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 80 * dt;
        ctx.globalAlpha = Math.max(0, 1 - sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.size, sp.size);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [selectedHeroId, currentWeaponTier, heroConfig, previewTrigger]);

  const litMicSegments = micTesting
    ? Math.round(Math.max(0, Math.min(1, micLevel)) * MIC_SEGMENTS)
    : 0;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#141A16] text-[#F4E6CC] min-[900px]:flex min-[900px]:h-screen min-[900px]:items-center min-[900px]:justify-center min-[900px]:overflow-hidden">
      {/* Integer-crisp L0 Campfire pixel backdrop behind forest veil */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-35"
        style={{
          backgroundImage: 'url(/assets/bg/l0_camp.png)',
          imageRendering: 'pixelated',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 24%, rgba(31, 42, 34, 0.35) 0%, rgba(20, 26, 22, 0.88) 72%, rgba(20, 26, 22, 0.96) 100%)',
        }}
      />

      {/* Zero-scroll desktop shell: fits 720px–900px strictly within h-screen, centered on 1080p+ */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1260px] flex-col gap-2 px-3 py-2 sm:px-4 min-[900px]:h-full min-[900px]:min-h-0 min-[900px]:max-h-[860px]">
        {/* Row 1: Compact Single-Line Top Header Bar (~44px) */}
        <header
          className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-2 border-[#5A3D30] bg-[#1F2A22]/95 px-3 py-1.5 min-[900px]:flex-nowrap"
          style={{
            boxShadow: 'inset 0 0 0 1px #3B2621, 3px 3px 0 #2A1A14',
          }}
        >
          <div className="flex shrink-0 items-center gap-2">
            <h1 className="whitespace-nowrap text-sm tracking-wide text-[#FFF1B8] sm:text-base">
              {t('brand.name')}
            </h1>
            <span className="hidden whitespace-nowrap border border-[#3F6E3A] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-12 text-[11px] leading-none text-[#B5CF6A] xl:inline-block">
              {t('brand.campTag')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-[900px]:flex-nowrap">
            {/* Editable Player Nickname */}
            <div className="flex shrink-0 items-center gap-1 border-2 border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-xs">
              <label
                htmlFor="lobby-player-name"
                className="font-pixel-8 text-[9px] text-[#B8946A]"
              >
                {t('lobby.callsign')}
              </label>
              <input
                id="lobby-player-name"
                type="text"
                maxLength={LEADERBOARD_LIMITS.MAX_PLAYER_NAME_CHARS}
                value={nameDraft ?? playerName}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={handleCommitPlayerName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                className="w-20 bg-transparent text-xs text-[#FFF1B8] focus:outline-none xl:w-24"
                title={t('lobby.editCallsignTitle')}
              />
            </div>

            {/* Coin Balance */}
            <div className="flex shrink-0 items-center gap-1 border-2 border-[#8A6244] bg-[#2A1A14] px-2 py-0.5 text-xs text-[#FFD166]">
              <img
                src="/assets/ui/icon_coin.png"
                alt={t('lobby.pineCoinAlt')}
                width={14}
                height={14}
                className="pixel-art shrink-0"
              />
              <span className="font-pixel-tabular">{coins}</span>
            </div>

            {/* Personal Best Score */}
            <div className="shrink-0 whitespace-nowrap border-2 border-[#3F6E3A] bg-[#1E3A2A] px-2 py-0.5 text-xs text-[#FFF8E7]">
              <span className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                {t('lobby.bestScore')}
              </span>{' '}
              <strong className="font-pixel-tabular text-[#FFD166]">
                {bestScore.toLocaleString()}
              </strong>
            </div>

            {/* Account Tier / Quota Pill */}
            <QuotaBadge
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenUpgrade={() => setUpgradeModalOpen(true)}
              refreshKey={quotaRefreshKey}
            />

            {/* Lightweight Pricing Link */}
            <Link
              href="/pricing"
              className="shrink-0 whitespace-nowrap border-2 border-[#4A6152] bg-[#1C251F] px-2 py-0.5 font-pixel-12 text-xs text-[#E6C26E] transition-colors hover:border-[#E6C26E] hover:bg-[#232E27]"
            >
              {pickL('Pricing', '定价')}
            </Link>

            {/* EN | 中 Language Toggle Pill */}
            <div
              role="group"
              aria-label="Language switch"
              className="flex shrink-0 items-center border-2 border-[#5A3D30] bg-[#141A16]"
            >
              <button
                type="button"
                onClick={() => handleLocaleChange('en-US')}
                aria-pressed={isEn}
                className={`cursor-pointer px-2 py-0.5 font-pixel-8 text-[10px] leading-snug transition-colors ${
                  isEn
                    ? 'bg-[#3E2A20] text-[#FFD166]'
                    : 'text-[#B8946A] hover:text-[#FFF1B8]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleLocaleChange('zh-CN')}
                aria-pressed={!isEn}
                className={`cursor-pointer border-l border-[#3B2621] px-2 py-0.5 text-[11px] leading-snug transition-colors ${
                  !isEn
                    ? 'bg-[#3E2A20] text-[#FFD166]'
                    : 'text-[#B8946A] hover:text-[#FFF1B8]'
                }`}
              >
                {pickL('中', '中')}
              </button>
            </div>

            {/* Replay Tutorial */}
            <button
              type="button"
              onClick={onReplayTutorial}
              className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 text-xs text-[#DFC9A4] transition-colors hover:border-[#B5CF6A] hover:text-[#FFF8E7] active:translate-y-px"
            >
              {t('lobby.replayTutorial')}
            </button>

            {/* Settings */}
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex cursor-pointer items-center gap-1 border-2 border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 text-xs text-[#DFC9A4] transition-colors hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
            >
              <img
                src="/assets/ui/icon_settings.png"
                alt=""
                width={12}
                height={12}
                className="pixel-art shrink-0"
              />
              <span>{t('lobby.settings')}</span>
            </button>
          </div>
        </header>

        {/* Row 2: Main 12-Column Workspace (fills remaining desktop viewport with zero scroll) */}
        <main className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 min-[900px]:grid-cols-12">
          {/* LEFT COLUMN (7 cols): Campfire Showcase + Right 6-Weapon Icon Dock + 3 Hero Cards + 1-Line Last Run */}
          <section className="flex min-h-0 flex-col gap-2 min-[900px]:col-span-7">
            {/* Zone L1: Full-Bleed Campfire Hero Showcase with 6 Weapon Icons Floating Directly on Right */}
            <div
              className="relative min-h-[210px] flex-1 overflow-hidden border-2 border-[#8A6244] bg-[#141A16]"
              style={{
                boxShadow: 'inset 0 0 0 1px #3B2621, 3px 3px 0 #2A1A14',
              }}
            >
              {/* Full-bleed Campfire Showcase Canvas filling 100% of the container */}
              <canvas
                ref={canvasRef}
                width={SHOWCASE_WIDTH}
                height={SHOWCASE_HEIGHT}
                onClick={() =>
                  setPreviewTrigger((prev) => ({
                    nonce: prev.nonce + 1,
                    fromUpgrade: false,
                  }))
                }
                title={t('lobby.previewAttackTitle')}
                className="block h-full w-full cursor-pointer object-cover"
                style={{ imageRendering: 'pixelated' }}
              />

              {/* Top-Left Hero Tag */}
              <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5 border border-[#5A3D30] bg-[#141A16]/82 px-2 py-0.5 text-xs">
                <span style={{ color: heroConfig.accentHex }}>
                  {isEn ? heroConfig.nameEn : heroConfig.name}
                </span>
                <span className="text-[#B8946A]">·</span>
                <span className="text-[#FFD166]">
                  {isEn ? heroConfig.titleEn : heroConfig.title}
                </span>
              </div>

              {/* Bottom-Left Preview Trigger (stays completely clear of the right weapon icons) */}
              <button
                type="button"
                onClick={() =>
                  setPreviewTrigger((prev) => ({
                    nonce: prev.nonce + 1,
                    fromUpgrade: false,
                  }))
                }
                className="absolute bottom-2.5 left-2.5 z-10 cursor-pointer border border-[#8A6244] bg-[#2A1A14]/88 px-2.5 py-0.5 font-pixel-12 text-[11px] text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#3E2A20]"
              >
                {t('lobby.previewAttack')}
              </button>

              {/* 6 Class Weapon Pixel Icons Floating Directly Over the Right Side of the Campfire Scene */}
              <div
                aria-label={t('lobby.heroWeaponsAria')}
                className="absolute top-1/2 right-3 z-10 grid -translate-y-1/2 grid-cols-2 gap-2"
              >
                {heroArsenal.map((w) => {
                  const rm = WEAPON_RARITY_META[w.rarity];
                  const isLegendary = w.rarity === 'legendary';
                  const isEpic = w.rarity === 'epic';
                  const weaponName = isEn ? w.nameEn : w.nameZh;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectWeaponId(w.id);
                      }}
                      aria-label={t('lobby.weaponDetailAria', {
                        name: weaponName,
                      })}
                      title={t('lobby.weaponDetailTitle', { name: weaponName })}
                      className="group relative flex h-12 w-12 cursor-pointer items-center justify-center border-2 bg-[#141A16]/68 p-1.5 backdrop-blur-[1px] transition-all hover:-translate-y-0.5 hover:bg-[#1F2A22]/90 sm:h-[52px] sm:w-[52px]"
                      style={{
                        borderColor: rm.borderHex,
                        boxShadow: isLegendary
                          ? 'inset 0 0 10px rgba(255, 209, 102, 0.3), 2px 2px 0 rgba(20, 26, 22, 0.85)'
                          : isEpic
                            ? 'inset 0 0 8px rgba(201, 162, 224, 0.24), 2px 2px 0 rgba(20, 26, 22, 0.85)'
                            : '2px 2px 0 rgba(20, 26, 22, 0.85)',
                      }}
                    >
                      <img
                        src={w.iconPath}
                        alt={weaponName}
                        width={36}
                        height={36}
                        className="pixel-art h-8 w-8 object-contain transition-transform group-hover:scale-110 sm:h-9 sm:w-9"
                      />
                      {/* Subtle rarity corner gem pip */}
                      <span
                        aria-hidden="true"
                        className="absolute right-1 bottom-1 block h-1.5 w-1.5"
                        style={{ backgroundColor: rm.borderHex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Zone L2: 3 Hero Selection Cards (compact equal-height) */}
            <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3">
              {HERO_LIST.map((hero) => {
                const isSelected = hero.id === selectedHeroId;
                const starterWeapon = getWeaponsForHero(hero.id)[0];
                const heroName = isEn ? hero.nameEn : hero.name;
                const heroTitle = isEn ? hero.titleEn : hero.title;
                const passiveName = isEn
                  ? hero.passiveNameEn
                  : hero.passiveName;
                const passiveDesc = isEn
                  ? hero.passiveDescEn
                  : hero.passiveDesc;

                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => handleSelectHero(hero.id)}
                    className={`flex cursor-pointer flex-col justify-between border-2 p-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[#FFD166] bg-[#2A1A14]/95'
                        : 'border-[#5A3D30] bg-[#1F2A22]/90 hover:border-[#B8946A]'
                    }`}
                    style={
                      isSelected
                        ? {
                            boxShadow:
                              'inset 0 0 0 1px #8A6244, 3px 3px 0 #3B2621',
                          }
                        : undefined
                    }
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-[#5A3D30] bg-[#141A16]">
                          <img
                            src={`/assets/heroes/${hero.id}_idle0.png`}
                            alt={heroName}
                            width={34}
                            height={34}
                            className="pixel-art"
                          />
                        </div>
                        <div className="min-w-0">
                          <div
                            className="truncate text-sm leading-tight"
                            style={{ color: hero.accentHex }}
                          >
                            {heroName}
                          </div>
                          <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                            {heroTitle}
                          </div>
                        </div>
                      </div>

                      {/* Stats row */}
                      <div className="mt-1.5 flex items-center gap-3 border-y border-[#3B2621] py-1 text-[11px]">
                        <span className="flex items-center gap-1 text-[#F08A6E]">
                          <img
                            src="/assets/ui/icon_heart.png"
                            alt="HP"
                            width={11}
                            height={11}
                            className="pixel-art"
                          />
                          HP {hero.maxHp}
                        </span>
                        <span className="text-[#FFD166]">
                          ATK {hero.baseAtk}
                        </span>
                      </div>

                      {/* Passive */}
                      <p className="mt-1.5 line-clamp-2 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                        <span className="text-[#B5CF6A]">
                          {pickL(`[${passiveName}] `, `【${passiveName}】`)}
                        </span>
                        {passiveDesc}
                      </p>
                    </div>

                    {/* Starter weapon mini strip */}
                    {starterWeapon && (
                      <div className="mt-1.5 flex items-center justify-between gap-1 border border-[#3B2621] bg-[#141A16]/85 px-1.5 py-0.5">
                        <span className="truncate font-pixel-12 text-[11px] leading-snug text-[#FFF1B8]">
                          {t('lobby.starterWeapon', {
                            name: isEn
                              ? starterWeapon.nameEn
                              : starterWeapon.nameZh,
                          })}
                        </span>
                        <img
                          src={starterWeapon.iconPath}
                          alt={
                            isEn ? starterWeapon.nameEn : starterWeapon.nameZh
                          }
                          className="pixel-art h-3.5 w-auto shrink-0"
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Zone L3: Compact 1-Line Recent Run Strip (only when history exists) */}
            {lastRun && (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-2 border-[#3B2621] bg-[#141A16]/92 px-3 py-1.5 text-[11px]">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-pixel-8 text-[9px] text-[#B5CF6A]">
                    {t('lobby.lastRun')}
                  </span>
                  <span
                    className={`font-pixel-8 text-[9px] ${
                      lastRun.victory ? 'text-[#FFD166]' : 'text-[#F08A6E]'
                    }`}
                  >
                    {lastRun.victory ? t('lobby.victory') : t('lobby.defeat')}
                  </span>
                  <span className="truncate font-pixel-12 text-[11px] text-[#F4E6CC]">
                    {lastRun.mode === 'topic'
                      ? `L${lastRun.maxFloor}`
                      : `W${lastRun.waveReached ?? lastRun.maxFloor}`}{' '}
                    · Lv.{lastRun.heroLevel ?? 1} ·{' '}
                    <strong className="font-pixel-tabular text-[#FFD166]">
                      {t('lobby.lastRunStats', {
                        score: (lastRun.realtimeScore ?? 0).toLocaleString(),
                        kills: lastRun.kills,
                      })}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openLeaderboard(
                      lastRun.mode === 'topic' && lastRun.topicId
                        ? `topic:${lastRun.topicId}`
                        : ENDLESS_BOARD_KEY
                    )
                  }
                  className="shrink-0 cursor-pointer font-pixel-12 text-[11px] text-[#FFD166] hover:underline"
                >
                  {t('lobby.viewLeaderboard')}
                </button>
              </div>
            )}
          </section>

          {/* RIGHT COLUMN (5 cols): Mode + Symmetrical Topic/ADHD Card w/ Leaderboard CTA + Intensity/Lang + 3-Col Biome Grid */}
          <section className="flex min-h-0 flex-col min-[900px]:col-span-5">
            <div
              className="flex min-h-0 flex-1 flex-col justify-between gap-2 border-2 border-[#5A3D30] bg-[#1F2A22]/95 p-2.5"
              style={{
                boxShadow: 'inset 0 0 0 1px #3B2621, 3px 3px 0 #2A1A14',
              }}
            >
              {/* R1: Mode Toggle */}
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-pixel-8 text-[9px] tracking-wider text-[#B5CF6A]">
                    {t('lobby.modeHeading')}
                  </span>
                  <span className="truncate font-pixel-12 text-[11px] text-[#B8946A]">
                    {mode === 'topic'
                      ? t('mode.topic.sub')
                      : t('mode.adhd.sub')}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('topic')}
                    className={`cursor-pointer border-2 px-2.5 py-1.5 text-left transition-colors ${
                      mode === 'topic'
                        ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                        : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      ⚔ {t('mode.topic.name')}
                    </div>
                    <div className="mt-0.5 line-clamp-1 font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                      {t('mode.topic.desc')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('free')}
                    className={`cursor-pointer border-2 px-2.5 py-1.5 text-left transition-colors ${
                      mode === 'free'
                        ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                        : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                    }`}
                  >
                    <div className="text-xs font-bold">
                      ⚡ {t('mode.adhd.name')}
                    </div>
                    <div className="mt-0.5 line-clamp-1 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                      {t('mode.adhd.desc')}
                    </div>
                  </button>
                </div>
              </div>

              {/* R2: Unified Official Topic Card OR ADHD Seed Word Card + Prominent Leaderboard Button */}
              {mode === 'topic' ? (
                <div className="flex flex-col gap-2 border-2 border-[#FFD166]/90 bg-[#141A16]/95 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-pixel-12 text-[11px] tracking-wide text-[#FFD166]">
                        {t('lobby.officialTopic')}
                      </span>
                      <span className="border border-[#5A3D30] bg-[#2A1A14] px-1.5 py-0.5 font-pixel-8 text-[8px] uppercase text-[#DFC9A4]">
                        {isEn ? activeTopic.categoryEn : activeTopic.categoryZh}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedTopic((prev) =>
                          pickRandomTopic(prev.id, locale)
                        )
                      }
                      className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
                    >
                      {t('lobby.rerollTopic')}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="shrink-0 text-xl leading-none">
                      {activeTopic.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-bold leading-snug text-[#FFF1B8] sm:text-base">
                        {isEn ? activeTopic.titleEn : activeTopic.titleZh}
                      </div>
                      <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                        {t('lobby.thinkingAngles', {
                          hint: isEn
                            ? activeTopic.promptHintEn
                            : activeTopic.promptHintZh,
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openLeaderboard(`topic:${activeTopic.id}`)}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-[#FFD166] bg-[#3E2A20] px-3 py-1.5 text-xs font-bold text-[#FFF1B8] transition-colors hover:bg-[#563A2B] active:translate-y-px"
                    style={{ boxShadow: '2px 2px 0 #2A1A14' }}
                  >
                    <span>{t('lobby.leaderboard')}</span>
                    <span className="truncate font-pixel-12 text-[11px] font-normal text-[#FFD166]">
                      {t('lobby.leaderboardTopicHint')}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 border-2 border-[#B5CF6A]/90 bg-[#141A16]/95 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-pixel-12 text-[11px] tracking-wide text-[#B5CF6A]">
                        {t('lobby.randomSeed')}
                      </span>
                      <span className="border border-[#3F6E3A] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-8 text-[8px] uppercase text-[#E8F5B8]">
                        {isEn ? adhdSeed.domainEn : adhdSeed.domainZh}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAdhdSeed((prev) =>
                          pickRandomAdhdSeed(prev.id, locale)
                        )
                      }
                      className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
                    >
                      {t('lobby.rerollSeed')}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="shrink-0 text-xl leading-none">
                      {adhdSeed.emoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-[#FFF1B8] sm:text-base">
                        {isEn ? adhdSeed.wordEn : adhdSeed.wordZh}
                      </div>
                      <div className="mt-0.5 truncate font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                        {t('lobby.driftHints', {
                          hint: isEn
                            ? adhdSeed.starterHintEn
                            : adhdSeed.starterHintZh,
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Compact Duration Pills */}
                  <div className="grid grid-cols-4 gap-1">
                    {FREE_DURATION_OPTIONS.map((opt) => {
                      const active = freeDurationSec === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setFreeDurationSec(opt.value)}
                          className={`cursor-pointer border px-1.5 py-1 text-center font-pixel-12 text-[11px] transition-colors ${
                            active
                              ? 'border-[#FFD166] bg-[#2C5234] text-[#FFF1B8]'
                              : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4] hover:border-[#8A6244]'
                          }`}
                        >
                          {isEn ? opt.labelEn : opt.labelZh}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => openLeaderboard(ENDLESS_BOARD_KEY)}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-[#B5CF6A] bg-[#2C5234] px-3 py-1.5 text-xs font-bold text-[#FFF8E7] transition-colors hover:bg-[#3F6E3A] active:translate-y-px"
                    style={{ boxShadow: '2px 2px 0 #141A16' }}
                  >
                    <span>{t('lobby.leaderboard')}</span>
                    <span className="truncate font-pixel-12 text-[11px] font-normal text-[#E8F5B8]">
                      {t('lobby.leaderboardAdhdHint')}
                    </span>
                  </button>
                </div>
              )}

              {/* R3: Intensity (3-Col) + Single-Row Speech Language Toggle */}
              <div className="flex flex-col gap-1.5 border-t border-[#3B2621] pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel-8 text-[9px] tracking-wider text-[#FFD166]">
                    {t('lobby.intensityHeading')}
                  </span>
                  <span className="truncate font-pixel-12 text-[11px] text-[#B5CF6A]">
                    {t('lobby.intensityMeta', {
                      mult: activeDifficultyPreset.scoreMult.toFixed(2),
                      sec: activeDifficultyPreset.restDurationSec,
                    })}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DIFFICULTY_LIST.map((preset) => {
                    const active = selectedDifficulty === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setSelectedDifficulty(preset.id as DifficultyId)
                        }
                        title={isEn ? preset.descEn : preset.descZh}
                        className={`cursor-pointer border-2 px-2 py-1 text-left transition-colors ${
                          active
                            ? 'text-[#FFF8E7]'
                            : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                        }`}
                        style={
                          active
                            ? {
                                borderColor: preset.accentHex,
                                backgroundColor: preset.bgHex,
                              }
                            : undefined
                        }
                      >
                        <div className="truncate text-[11px] leading-tight">
                          {isEn ? preset.labelEn : preset.labelZh}
                        </div>
                        <div
                          className="mt-0.5 truncate font-pixel-12 text-[10px] leading-snug"
                          style={{ color: preset.accentHex }}
                        >
                          {isEn ? preset.badgeEn : preset.badgeZh} · ×
                          {preset.scoreMult.toFixed(2)}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Inline Speech Language Row */}
                <div className="flex items-center justify-between gap-2 border border-[#3B2621] bg-[#141A16]/90 px-2 py-1">
                  <span className="font-pixel-12 text-[11px] text-[#A9D8EC]">
                    {t('lobby.voiceLanguage')}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleLocaleChange('en-US')}
                      className={`cursor-pointer border px-2.5 py-0.5 text-[11px] transition-colors ${
                        isEn
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      {t('lobby.langEn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLocaleChange('zh-CN')}
                      className={`cursor-pointer border px-2.5 py-0.5 text-[11px] transition-colors ${
                        !isEn
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#1F2A22] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      {t('lobby.langZh')}
                    </button>
                  </div>
                </div>
              </div>

              {/* R4: 3-Column Biome Arena Visual Cards + Selected Biome 2-Line Ecology Summary */}
              <div className="flex flex-col gap-1.5 border-t border-[#3B2621] pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel-8 text-[9px] tracking-wider text-[#B5CF6A]">
                    {t('lobby.biomeArena')}
                  </span>
                  <span className="truncate font-pixel-12 text-[11px] text-[#DFC9A4]">
                    {t('lobby.biomeSub')}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {SELECTABLE_MAPS.map((map) => {
                    const active = selectedMapId === map.id;
                    const mapName = isEn ? map.nameEn : map.nameZh;
                    const mapTag = isEn ? map.tagEn : map.tagZh;
                    const mapEcology = isEn
                      ? map.ecologyDescEn
                      : map.ecologyDescZh;
                    return (
                      <button
                        key={map.id}
                        type="button"
                        onClick={() => setSelectedMap(map.id)}
                        title={mapEcology}
                        className={`group flex cursor-pointer flex-col overflow-hidden border-2 text-left transition-colors ${
                          active
                            ? 'border-[#FFD166] bg-[#3E2A20]/95'
                            : 'border-[#3B2621] bg-[#141A16]/95 hover:border-[#8A6244]'
                        }`}
                      >
                        <div className="relative h-14 w-full overflow-hidden border-b border-[#5A3D30] bg-[#141A16]">
                          <img
                            src={map.thumbPath}
                            alt={mapName}
                            className="pixel-art h-full w-full object-cover opacity-85 group-hover:opacity-100"
                          />
                          {active && (
                            <span className="absolute top-0.5 left-0.5 border border-[#FFD166] bg-[#3E2A20]/95 px-1 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                              ★
                            </span>
                          )}
                        </div>
                        <div className="px-1.5 py-1">
                          <div
                            className={`truncate text-[11px] font-bold leading-tight ${
                              active ? 'text-[#FFF1B8]' : 'text-[#F4E6CC]'
                            }`}
                          >
                            {mapName}
                          </div>
                          <div className="mt-0.5 truncate font-pixel-12 text-[10px] leading-snug text-[#B5CF6A]">
                            {mapTag}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Biome Ecology Summary (compact 2-line max) */}
                {activeMapSpec && (
                  <p className="line-clamp-2 border border-[#3B2621] bg-[#141A16]/85 px-2 py-1 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                    <span className="text-[#FFD166]">
                      {isEn
                        ? `${activeMapSpec.nameEn}: `
                        : `${activeMapSpec.nameZh}：`}
                    </span>
                    {isEn
                      ? activeMapSpec.ecologyDescEn
                      : activeMapSpec.ecologyDescZh}
                  </p>
                )}
              </div>
            </div>
          </section>
        </main>

        {/* Row 3: Compact Bottom Launch Bar (~52px) */}
        <footer
          className="flex shrink-0 flex-col gap-2 border-2 border-[#8A6244] bg-[#1F2A22]/95 px-3 py-2 md:flex-row md:items-center md:justify-between"
          style={{
            boxShadow: 'inset 0 0 0 1px #3B2621, 3px 3px 0 #2A1A14',
          }}
        >
          {/* Live MicMeter Test Strip + Headphone Hint */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={micBusy}
              onClick={handleToggleMicTest}
              className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-2 px-2.5 py-1 text-xs transition-colors ${
                micTesting
                  ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7] hover:bg-[#3F6E3A]'
                  : 'border-[#5A3D30] bg-[#2A1A14] text-[#FFF1B8] hover:border-[#FFD166]'
              }`}
            >
              <img
                src="/assets/ui/icon_mic.png"
                alt=""
                width={13}
                height={13}
                className="pixel-art shrink-0"
              />
              <span>
                {micBusy
                  ? t('lobby.micConnecting')
                  : micTesting
                    ? t('lobby.micStopTest')
                    : t('lobby.micTest')}
              </span>
            </button>

            {/* 12-Segment Pixel Volume Meter */}
            <div
              aria-label={t('lobby.micMeterAria')}
              className="flex shrink-0 items-center gap-1 border-2 border-[#3B2621] bg-[#141A16] px-2 py-1"
            >
              {Array.from({ length: MIC_SEGMENTS }, (_, idx) => {
                const lit = idx < litMicSegments;
                let segBg = '#1F2A22';
                if (lit) {
                  segBg =
                    idx >= 10 ? '#F08A6E' : idx >= 7 ? '#FFD166' : '#86AE4C';
                }
                return (
                  <span
                    key={idx}
                    className="block h-3 w-1.5 border border-[#3B2621]"
                    style={{ backgroundColor: segBg }}
                  />
                );
              })}
            </div>

            {micErrorCode ? (
              <span className="min-w-0 flex-1 truncate border border-[#F08A6E] bg-[#6A2430]/80 px-2 py-0.5 text-[11px] text-[#FFF8E7]">
                {getMicErrorNotice(micErrorCode, locale)}
              </span>
            ) : (
              <span className="truncate text-[11px] text-[#DFC9A4]">
                {micTesting
                  ? litMicSegments >= 2
                    ? t('lobby.micReady')
                    : t('lobby.micSpeakPrompt')
                  : `🎧 ${t('micGuide.headphoneTip')}`}
              </span>
            )}
          </div>

          {/* Prominent Golden Pixel Launch CTA */}
          <button
            type="button"
            onClick={handleStartRun}
            className="shrink-0 cursor-pointer border-2 border-[#FFD166] bg-[#E07A3A] px-7 py-2 text-sm font-bold tracking-wider text-[#FFF8E7] transition-colors hover:bg-[#F5A84A] hover:text-[#2A1A14] active:translate-y-px sm:text-base"
            style={{
              boxShadow: 'inset 0 0 0 1px #FFF1B8, 3px 3px 0 #2A1A14',
            }}
          >
            {t('lobby.startRun')}
          </button>
        </footer>
      </div>

      {/* Pixel Weapon Detail Popup Modal */}
      {inspectWeaponId && (
        <WeaponDetailModal
          weapons={heroArsenal}
          activeWeaponId={inspectWeaponId}
          heroName={isEn ? heroConfig.nameEn : heroConfig.name}
          heroAccentHex={heroConfig.accentHex}
          onSelectWeapon={setInspectWeaponId}
          onClose={() => setInspectWeaponId(null)}
          onPreviewAttack={() =>
            setPreviewTrigger((prev) => ({
              nonce: prev.nonce + 1,
              fromUpgrade: false,
            }))
          }
        />
      )}

      {/* Unified Leaderboard Modal with Entry Details & Direct Challenge */}
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        initialBoardKey={leaderboardBoardKey}
        isEn={isEn}
        onChallenge={handleChallengeFromModal}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={() => setQuotaRefreshKey((k) => k + 1)}
      />

      <UpgradeModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        reason="upgrade"
      />
    </div>
  );
}
