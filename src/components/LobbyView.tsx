'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import LeaderboardPanel from '@/components/LeaderboardPanel';
import {
  pickRandomAdhdSeed,
  type AdhdSeedWord,
} from '@/config/adhdSeeds';
import { HERO_CONFIGS, HERO_LIST } from '@/config/characters';
import {
  DIFFICULTY_LIST,
  getDifficultyPreset,
} from '@/config/difficulty';
import { SELECTABLE_MAPS } from '@/config/layers';
import { ENDLESS_BOARD_KEY } from '@/config/leaderboard';
import { FREE_DURATION_OPTIONS } from '@/config/run';
import { DEBATE_TOPICS } from '@/config/topics';
import { WEAPON_RARITY_META, getWeaponsForHero } from '@/config/weapons';
import type {
  DifficultyId,
  FreeDurationOption,
  GameMode,
  HeroId,
  RunStartOptions,
  WeaponTier,
} from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import { useMetaStore } from '@/store/useMetaStore';
import { MicMeter, type MicMeterError } from '@/voice/MicMeter';

export interface LobbyViewProps {
  onStartRun: (opts: RunStartOptions) => void;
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

function getMicErrorNotice(code: string): string {
  switch (code) {
    case 'MIC_PERMISSION_DENIED':
      return '麦克风权限被拒绝：请在浏览器地址栏允许麦克风，或直接开局使用内置「模拟发言」体验全部战斗！';
    case 'MIC_NOT_FOUND':
      return '未检测到麦克风设备：请检查耳机/麦连接，或直接开局切换「模拟发言」模式。';
    default:
      return '当前环境暂不支持麦克风采集：可直接开局使用「模拟发言」模式完整游玩。';
  }
}

export default function LobbyView({
  onStartRun,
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

  const [activeTab, setActiveTab] = useState<'camp' | 'leaderboard'>('camp');
  const [leaderboardBoardKey, setLeaderboardBoardKey] =
    useState<string>(ENDLESS_BOARD_KEY);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [mode, setMode] = useState<GameMode>('topic');
  const [topicId, setTopicId] = useState<string>(DEBATE_TOPICS[0].id);
  const [customTopicTitle, setCustomTopicTitle] = useState('');
  const [freeDurationSec, setFreeDurationSec] =
    useState<FreeDurationOption>(0);
  const [adhdSeed, setAdhdSeed] = useState<AdhdSeedWord>(() =>
    pickRandomAdhdSeed()
  );
  const [customAdhdWord, setCustomAdhdWord] = useState('');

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

  const hasByokKey = Boolean(
    settings.byok?.apiKey && settings.byok.apiKey.trim().length > 0
  );
  const isEn = settings.locale === 'en-US';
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
    setPreviewTrigger((prev) => ({
      nonce: prev.nonce + 1,
      fromUpgrade: false,
    }));
  };

  const handleLocaleChange = (locale: LocaleCode) => {
    updateSettings({ locale });
  };

  const handleStartRun = () => {
    stopMicTest();
    const trimmedCustom = customTopicTitle.trim();
    const trimmedAdhd = customAdhdWord.trim();
    onStartRun({
      mode,
      topicId: mode === 'topic' ? topicId : undefined,
      customTopicTitle:
        mode === 'topic' && hasByokKey && trimmedCustom
          ? trimmedCustom
          : undefined,
      freeDurationSec: mode === 'free' ? freeDurationSec : undefined,
      adhdSeedWord:
        mode === 'free'
          ? trimmedAdhd || (isEn ? adhdSeed.wordEn : adhdSeed.wordZh)
          : undefined,
      adhdSeedEmoji:
        mode === 'free' ? (trimmedAdhd ? '⚡' : adhdSeed.emoji) : undefined,
      heroId: selectedHeroId,
      difficulty: selectedDifficulty,
      mapId: selectedMapId,
      weaponLevel: 1,
      weaponTier: 1,
      locale: settings.locale,
    });
  };

  // Campfire Hero Showcase Canvas 2D Loop (240x140 logical -> 2x nearest)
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
        // Feather burst on bow release
        spawnSparks(
          HERO_X + 16,
          HERO_Y - 15,
          ['#E39256', '#FFD166', '#FFF8E7', '#B5CF6A'],
          8
        );
      }
    };

    // If triggered by hero switch / upgrade / click, play a crisp 2-beat signature attack preview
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

      // Schedule 2 rapid signature swings/shots during attack preview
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

      // 1. Cropped Campfire Backdrop from l0_camp.png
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

      // 2. Warm Flickering Campfire Glow (stepped forest-palette rings)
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

      // 3. Animated Rising Campfire Embers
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

      // Subtle drifting forest fireflies near tree roots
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

      // 4. Ground Shadow
      if (imgs.shadow) {
        ctx.drawImage(
          imgs.shadow,
          HERO_X - Math.round(imgs.shadow.width / 2),
          HERO_Y - Math.round(imgs.shadow.height / 2)
        );
      }

      // 5. Hero 2-Frame Breathing Idle + Attack Pose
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

      // 6. Hero Blacksmith-Evolved Weapon Sprite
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

      // 7. Signature Attack Projectiles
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
          // Quadratic Bezier homing curve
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
          // Ranger arrow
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

      // 8. Starburst Impact Rings (Firefly Weaver)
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

      // 9. Hit / Forge / Feather Sparks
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
  }, [activeTab, selectedHeroId, currentWeaponTier, heroConfig, previewTrigger]);

  const litMicSegments = micTesting
    ? Math.round(Math.max(0, Math.min(1, micLevel)) * MIC_SEGMENTS)
    : 0;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#141A16] text-[#F4E6CC]">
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

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1160px] flex-col gap-3 px-3 py-3 sm:px-5 sm:py-4">
        {/* Top Header Bar */}
        <header
          className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#5A3D30] bg-[#1F2A22]/95 px-3.5 py-2.5"
          style={{
            boxShadow: 'inset 0 0 0 1px #3B2621, 4px 4px 0 #2A1A14',
          }}
        >
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-base tracking-wide text-[#FFF1B8] sm:text-lg">
                言灵之树 · VoxSpire
              </h1>
              <p className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                L0 树下营地 · 暮林篝火休整区
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Editable Player Nickname */}
            <div className="flex items-center gap-1.5 border-2 border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-xs">
              <label
                htmlFor="lobby-player-name"
                className="font-pixel-8 text-[9px] text-[#B8946A]"
              >
                代号
              </label>
              <input
                id="lobby-player-name"
                type="text"
                maxLength={16}
                value={nameDraft ?? playerName}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={handleCommitPlayerName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                className="w-24 bg-transparent text-xs text-[#FFF1B8] focus:outline-none"
                title="点击修改你的排行榜玩家代号"
              />
            </div>

            {/* Camp vs Leaderboard Switcher */}
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'leaderboard') {
                  setActiveTab('camp');
                } else {
                  setLeaderboardBoardKey(
                    mode === 'topic' ? `topic:${topicId}` : ENDLESS_BOARD_KEY
                  );
                  setActiveTab('leaderboard');
                }
              }}
              className={`cursor-pointer border-2 px-2.5 py-1 text-xs transition-colors active:translate-y-px ${
                activeTab === 'leaderboard'
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                  : 'border-[#B5CF6A] bg-[#1E3A2A] text-[#FFF8E7] hover:bg-[#2C5234]'
              }`}
            >
              {activeTab === 'leaderboard' ? '🏕 返回营地' : '🏆 排行榜'}
            </button>

            {/* Coin Balance */}
            <div className="flex items-center gap-1.5 border-2 border-[#8A6244] bg-[#2A1A14] px-2.5 py-1 text-xs text-[#FFD166]">
              <img
                src="/assets/ui/icon_coin.png"
                alt="松果币"
                width={16}
                height={16}
                className="pixel-art shrink-0"
              />
              <span>{coins}</span>
            </div>

            {/* Personal Best Score */}
            <div className="border-2 border-[#3F6E3A] bg-[#1E3A2A] px-2.5 py-1 text-xs text-[#FFF8E7]">
              最高得分{' '}
              <strong className="text-[#FFD166]">
                {bestScore.toLocaleString()}
              </strong>
            </div>

            {/* Replay Tutorial */}
            <button
              type="button"
              onClick={onReplayTutorial}
              className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-2.5 py-1 text-xs text-[#DFC9A4] transition-colors hover:border-[#B5CF6A] hover:text-[#FFF8E7] active:translate-y-px"
            >
              重玩教学
            </button>

            {/* Settings */}
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex cursor-pointer items-center gap-1.5 border-2 border-[#5A3D30] bg-[#2A1A14] px-2.5 py-1 text-xs text-[#DFC9A4] transition-colors hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
            >
              <img
                src="/assets/ui/icon_settings.png"
                alt=""
                width={14}
                height={14}
                className="pixel-art shrink-0"
              />
              <span>⚙ 设置</span>
            </button>

            {/* Style Gallery */}
            <Link
              href="/dev/style"
              className="border-2 border-[#5A3D30] bg-[#141A16] px-2.5 py-1 text-xs text-[#A9D8EC] transition-colors hover:border-[#A9D8EC] hover:text-[#E4F6FA]"
            >
              美术画廊
            </Link>
          </div>
        </header>

        {/* Main Workspace: Campfire Setup OR Full Leaderboard Panel */}
        {activeTab === 'leaderboard' ? (
          <main className="flex flex-1 flex-col gap-3">
            <LeaderboardPanel
              initialBoardKey={leaderboardBoardKey}
              isEn={isEn}
              onSelectTopicToPlay={(pickedTopicId) => {
                setMode('topic');
                setTopicId(pickedTopicId);
                setCustomTopicTitle('');
                setActiveTab('camp');
              }}
            />
          </main>
        ) : (
        <main className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left Column: Campfire Showcase + Hero Selection + Blacksmith */}
          <section className="flex flex-col gap-3 lg:col-span-7">
            {/* Live Pixel Campfire Hero Showcase Canvas (240x140 logical scaled 2x nearest) */}
            <div
              className="flex flex-col items-center border-2 border-[#8A6244] bg-[#1F2A22]/95 p-3"
              style={{
                boxShadow: 'inset 0 0 0 1px #3B2621, 4px 4px 0 #2A1A14',
              }}
            >
              <div className="relative w-full max-w-[480px] overflow-hidden border-2 border-[#3B2621] bg-[#141A16]">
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
                  title="点击播放招牌攻击演武"
                  className="block aspect-[240/140] w-full cursor-pointer"
                  style={{ imageRendering: 'pixelated' }}
                />

                {/* Showcase Top-Left Hero Tag */}
                <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5 border border-[#5A3D30] bg-[#141A16]/85 px-2 py-0.5 text-[11px]">
                  <span style={{ color: heroConfig.accentHex }}>
                    {heroConfig.name}
                  </span>
                  <span className="text-[#B8946A]">·</span>
                  <span className="text-[#FFD166]">
                    {heroConfig.title} · 局内开箱获取 6 把专属武器
                  </span>
                </div>

                {/* Showcase Bottom-Right Preview Trigger */}
                <button
                  type="button"
                  onClick={() =>
                    setPreviewTrigger((prev) => ({
                      nonce: prev.nonce + 1,
                      fromUpgrade: false,
                    }))
                  }
                  className="absolute right-2 bottom-2 cursor-pointer border border-[#8A6244] bg-[#2A1A14]/90 px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#3E2A20]"
                >
                  ⚔ 演武预览
                </button>
              </div>
            </div>

            {/* Hero Selection Cards */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {HERO_LIST.map((hero) => {
                const isSelected = hero.id === selectedHeroId;
                const starterWeapon = getWeaponsForHero(hero.id)[0];

                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => handleSelectHero(hero.id)}
                    className={`flex cursor-pointer flex-col justify-between border-2 p-2.5 text-left transition-colors ${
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
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-[#5A3D30] bg-[#141A16]">
                            <img
                              src={`/assets/heroes/${hero.id}_idle0.png`}
                              alt={hero.name}
                              width={40}
                              height={40}
                              className="pixel-art"
                            />
                          </div>
                          <div>
                            <div
                              className="text-sm font-normal"
                              style={{ color: hero.accentHex }}
                            >
                              {hero.name}
                            </div>
                            <div className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                              {hero.title}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Stats row */}
                      <div className="mt-2 flex items-center gap-3 border-y border-[#3B2621] py-1 text-[11px]">
                        <span className="flex items-center gap-1 text-[#F08A6E]">
                          <img
                            src="/assets/ui/icon_heart.png"
                            alt="HP"
                            width={12}
                            height={12}
                            className="pixel-art"
                          />
                          HP {hero.maxHp}
                        </span>
                        <span className="text-[#FFD166]">
                          ATK {hero.baseAtk}
                        </span>
                      </div>

                      {/* Passive */}
                      <p className="mt-1.5 text-[11px] leading-snug text-[#DFC9A4]">
                        <span className="text-[#B5CF6A]">
                          【{hero.passiveName}】
                        </span>
                        {hero.passiveDesc}
                      </p>
                    </div>

                    {/* Starter weapon footer */}
                    {starterWeapon && (
                      <div className="mt-2 flex items-center justify-between gap-1.5 border border-[#3B2621] bg-[#141A16]/85 px-2 py-1">
                        <span className="truncate font-pixel-8 text-[10px] text-[#FFF1B8]">
                          初始：{starterWeapon.nameZh}
                        </span>
                        <img
                          src={starterWeapon.iconPath}
                          alt={starterWeapon.nameZh}
                          className="pixel-art h-4 w-auto shrink-0"
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* V1.2 Hero 6-Weapon Arsenal Showcase (Replaces Blacksmith — fair roguelite chest drops) */}
            <div
              className="border-2 border-[#8A6244] bg-[#2A1A14]/95 p-3"
              style={{
                boxShadow: 'inset 0 0 0 1px #5A3D30, 4px 4px 0 #141A16',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#5A3D30] pb-2">
                <div className="flex items-center gap-2">
                  <span className="border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
                    武器图鉴
                  </span>
                  <span className="text-sm text-[#FFF1B8]">
                    {heroConfig.name} · 局内宝箱可获得 6 把专属武器
                  </span>
                </div>
                <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                  每波休整自动开箱成长
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {heroArsenal.map((w) => {
                  const rm = WEAPON_RARITY_META[w.rarity];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() =>
                        setPreviewTrigger((prev) => ({
                          nonce: prev.nonce + 1,
                          fromUpgrade: false,
                        }))
                      }
                      className="flex cursor-pointer flex-col justify-between border-2 bg-[#141A16]/92 p-2 text-left transition-colors hover:bg-[#1F2A22]"
                      style={{ borderColor: rm.borderHex }}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center border bg-[#1F2A22]"
                          style={{ borderColor: rm.borderHex }}
                        >
                          <img
                            src={w.iconPath}
                            alt={w.nameZh}
                            width={26}
                            height={26}
                            className="pixel-art h-6 w-6 object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div
                            className="truncate text-xs"
                            style={{ color: rm.textHex }}
                          >
                            {isEn ? w.nameEn : w.nameZh}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 font-pixel-8 text-[9px]">
                            <span
                              className="border px-1"
                              style={{
                                borderColor: rm.borderHex,
                                color: rm.textHex,
                              }}
                            >
                              {isEn ? rm.labelEn : rm.labelZh}
                            </span>
                            <span className="truncate text-[#DFC9A4]">
                              {isEn ? w.vfxTagEn : w.vfxTagZh}
                            </span>
                          </div>
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[10px] leading-snug text-[#B8946A]">
                        {isEn ? w.descriptionEn : w.descriptionZh}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right Column: Dual Mode, Topic/Duration, Language & Recent History */}
          <section className="flex flex-col gap-3 lg:col-span-5">
            <div
              className="flex flex-1 flex-col justify-between gap-3 border-2 border-[#5A3D30] bg-[#1F2A22]/95 p-3.5"
              style={{
                boxShadow: 'inset 0 0 0 1px #3B2621, 4px 4px 0 #2A1A14',
              }}
            >
              <div className="flex flex-col gap-3">
                {/* Mode Toggle */}
                <div>
                  <div className="mb-1.5 font-pixel-8 text-[10px] tracking-wider text-[#B5CF6A]">
                    攀登模式 · MODE
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMode('topic')}
                      className={`cursor-pointer border-2 px-3 py-2 text-left transition-colors ${
                        mode === 'topic'
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      <div className="text-xs sm:text-sm">⚔ 议题辩论</div>
                      <div className="mt-0.5 font-pixel-8 text-[10px] text-[#B8946A]">
                        3 轮肉鸽辩论 · 休整大字反驳
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode('free')}
                      className={`cursor-pointer border-2 px-3 py-2 text-left transition-colors ${
                        mode === 'free'
                          ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                          : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      <div className="text-xs sm:text-sm">⚡ ADHD 模式</div>
                      <div className="mt-0.5 font-pixel-8 text-[10px] text-[#DFC9A4]">
                        随机起词 · 逻辑发散越远越爽
                      </div>
                    </button>
                  </div>
                </div>

                {/* Mode-specific Selector */}
                {mode === 'topic' ? (
                  <div className="flex flex-col gap-2">
                    <div className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
                      精选辩题（6 选 1）
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {DEBATE_TOPICS.map((topic) => {
                        const active =
                          topicId === topic.id &&
                          !(hasByokKey && customTopicTitle.trim());
                        return (
                          <button
                            key={topic.id}
                            type="button"
                            onClick={() => {
                              setTopicId(topic.id);
                              setCustomTopicTitle('');
                            }}
                            className={`cursor-pointer border-2 px-2.5 py-1.5 text-left transition-colors ${
                              active
                                ? 'border-[#FFD166] bg-[#2A1A14] text-[#FFF1B8]'
                                : 'border-[#3B2621] bg-[#141A16]/90 text-[#DFC9A4] hover:border-[#8A6244]'
                            }`}
                          >
                            <div className="text-xs">
                              {isEn ? topic.titleEn : topic.titleZh}
                            </div>
                            <div className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                              立场：{isEn ? topic.sideEn : topic.sideZh}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Topic Input (disabled when no BYOK API Key) */}
                    <div className="mt-1 border-t border-[#3B2621] pt-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label
                          htmlFor="lobby-custom-topic"
                          className="font-pixel-8 text-[10px] text-[#DFC9A4]"
                        >
                          自定义议题（可选）
                        </label>
                        {!hasByokKey && (
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            title="需配置 BYOK API Key"
                            className="cursor-pointer font-pixel-8 text-[10px] text-[#F5A84A] underline hover:text-[#FFD166]"
                          >
                            需配置 BYOK API Key
                          </button>
                        )}
                      </div>
                      <input
                        id="lobby-custom-topic"
                        type="text"
                        maxLength={48}
                        value={customTopicTitle}
                        disabled={!hasByokKey}
                        title={
                          hasByokKey
                            ? '输入任意辩题，进入论战攀登'
                            : '需配置 BYOK API Key'
                        }
                        onChange={(e) => setCustomTopicTitle(e.target.value)}
                        placeholder={
                          hasByokKey
                            ? '输入你想辩论的自定义议题...'
                            : '需配置 BYOK API Key 才可启用自定义议题'
                        }
                        className={`w-full border-2 px-2.5 py-1.5 text-xs focus:outline-none ${
                          hasByokKey
                            ? 'border-[#5A3D30] bg-[#141A16] text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166]'
                            : 'cursor-not-allowed border-[#3B2621] bg-[#141A16]/60 text-[#7A5638] placeholder-[#7A5638]'
                        }`}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {/* ADHD Random Seed Word Card + Reroll Button */}
                    <div className="border-2 border-[#B5CF6A] bg-[#141A16]/95 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-pixel-8 text-[10px] tracking-wider text-[#B5CF6A]">
                          ⚡ 本局随机起点词 · SEED WORD
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAdhdSeed((prev) => pickRandomAdhdSeed(prev.id));
                            setCustomAdhdWord('');
                          }}
                          className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFD166] hover:bg-[#563A2B] active:translate-y-px"
                        >
                          🎲 换一词
                        </button>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xl leading-none">
                          {customAdhdWord.trim() ? '⚡' : adhdSeed.emoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-base text-[#FFF1B8]">
                            {customAdhdWord.trim() ||
                              (isEn ? adhdSeed.wordEn : adhdSeed.wordZh)}
                          </div>
                          {!customAdhdWord.trim() && (
                            <div className="mt-0.5 font-pixel-8 text-[9px] text-[#B8946A]">
                              联想方向提示：{adhdSeed.starterHintZh}
                            </div>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        maxLength={20}
                        value={customAdhdWord}
                        onChange={(e) => setCustomAdhdWord(e.target.value)}
                        placeholder="或输入任意自定义起点词（留空用上方随机词）..."
                        className="mt-2 w-full border border-[#5A3D30] bg-[#1F2A22] px-2 py-1 text-[11px] text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                      />
                    </div>

                    {/* Optional Session Duration */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {FREE_DURATION_OPTIONS.map((opt) => {
                        const active = freeDurationSec === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setFreeDurationSec(opt.value)}
                            className={`cursor-pointer border px-2 py-1.5 text-center transition-colors ${
                              active
                                ? 'border-[#FFD166] bg-[#2C5234] text-[#FFF1B8]'
                                : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                            }`}
                          >
                            <div className="text-[11px]">
                              {isEn ? opt.labelEn : opt.labelZh}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <p className="border border-[#3B2621] bg-[#141A16]/80 p-2 text-[11px] leading-relaxed text-[#DFC9A4]">
                      ⚡ 从起点词出发，用<strong className="text-[#FFD166]">说得通的逻辑</strong>越聊越远，跨界越远分越高！生硬硬跳会触发<strong className="text-[#F08A6E]">逻辑断层激怒怪群</strong>；下一句巧妙圆回来直接拿<strong className="text-[#F7B3BE]">神级圆场双倍分 + 技能卡</strong>！
                    </p>
                  </div>
                )}

                {/* Difficulty / Intensity Selector */}
                <div className="border-t border-[#3B2621] pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
                      战斗强度 · INTENSITY
                    </span>
                    <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                      得分 ×{activeDifficultyPreset.scoreMult.toFixed(2)}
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
                          className={`cursor-pointer border-2 px-2 py-1.5 text-left transition-colors ${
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
                          <div className="text-[11px] leading-tight">
                            {isEn ? preset.labelEn : preset.labelZh}
                          </div>
                          <div
                            className="mt-0.5 font-pixel-8 text-[9px]"
                            style={{ color: preset.accentHex }}
                          >
                            {preset.badgeZh} · 休整 {preset.restDurationSec}s
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-[#DFC9A4]">
                    {isEn
                      ? activeDifficultyPreset.descEn
                      : activeDifficultyPreset.descZh}
                  </p>
                </div>

                {/* Language Toggle */}
                <div className="border-t border-[#3B2621] pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-pixel-8 text-[10px] tracking-wider text-[#A9D8EC]">
                      识别与发言语言 · LANGUAGE
                    </span>
                    <span className="font-pixel-8 text-[10px] text-[#B8946A]">
                      {settings.locale}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleLocaleChange('zh-CN')}
                      className={`cursor-pointer border-2 px-3 py-1.5 text-xs transition-colors ${
                        settings.locale === 'zh-CN'
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      简体中文 (zh-CN)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLocaleChange('en-US')}
                      className={`cursor-pointer border-2 px-3 py-1.5 text-xs transition-colors ${
                        settings.locale === 'en-US'
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#8A6244]'
                      }`}
                    >
                      English (en-US)
                    </button>
                  </div>
                </div>

                {/* V1.3 3 Large Biome Ecology Map Cards (Below Language Toggle) */}
                <div className="border-t border-[#3B2621] pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-pixel-8 text-[10px] tracking-wider text-[#B5CF6A]">
                      生态对战地图 · BIOME ARENA（3 大生态）
                    </span>
                    <span className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                      专属怪群 · 专属首领
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {SELECTABLE_MAPS.map((map) => {
                      const active = selectedMapId === map.id;
                      return (
                        <button
                          key={map.id}
                          type="button"
                          onClick={() => setSelectedMap(map.id)}
                          className={`group flex cursor-pointer items-stretch gap-2.5 overflow-hidden border-2 p-1.5 text-left transition-colors ${
                            active
                              ? 'border-[#FFD166] bg-[#3E2A20]/95'
                              : 'border-[#3B2621] bg-[#141A16]/95 hover:border-[#8A6244]'
                          }`}
                          style={
                            active
                              ? {
                                  boxShadow:
                                    'inset 0 0 0 1px #8A6244, 3px 3px 0 #2A1A14',
                                }
                              : undefined
                          }
                        >
                          <div className="relative h-16 w-24 shrink-0 overflow-hidden border border-[#5A3D30] bg-[#141A16]">
                            <img
                              src={map.thumbPath}
                              alt={map.nameZh}
                              className="pixel-art h-full w-full object-cover opacity-85 group-hover:opacity-100"
                            />
                            {active && (
                              <span className="absolute top-0.5 left-0.5 border border-[#FFD166] bg-[#3E2A20]/95 px-1 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                                ★ 已选
                              </span>
                            )}
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span
                                className={`text-xs font-bold leading-none ${
                                  active ? 'text-[#FFF1B8]' : 'text-[#F4E6CC]'
                                }`}
                              >
                                {isEn ? map.nameEn : map.nameZh}
                              </span>
                              <span
                                className={`border px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none ${
                                  active
                                    ? 'border-[#FFD166] bg-[#2A1A14] text-[#FFD166]'
                                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#B5CF6A]'
                                }`}
                              >
                                {map.tagZh}
                              </span>
                            </div>
                            <p className="mt-1 text-[10px] leading-snug text-[#DFC9A4]">
                              {map.ecologyDescZh}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Compact Recent History Badge */}
              {lastRun && (
                <div className="border-2 border-[#3B2621] bg-[#141A16]/90 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                      上次攀登记录（共 {runHistory.length} 局）
                    </span>
                    <span
                      className={`font-pixel-8 text-[10px] ${
                        lastRun.victory ? 'text-[#FFD166]' : 'text-[#F08A6E]'
                      }`}
                    >
                      {lastRun.victory ? '✓ 凯旋/结算' : '✦ 败退'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[#F4E6CC]">
                    <span>
                      {lastRun.mode === 'topic'
                        ? `L${lastRun.maxFloor}`
                        : `Wave ${lastRun.waveReached ?? lastRun.maxFloor}`}{' '}
                      · Lv.{lastRun.heroLevel ?? 1} ·{' '}
                      <strong className="text-[#FFD166]">
                        {(lastRun.realtimeScore ?? 0).toLocaleString()} 分
                      </strong>{' '}
                      · 击杀 {lastRun.kills}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLeaderboardBoardKey(
                          lastRun.mode === 'topic'
                            ? `topic:${lastRun.topicId}`
                            : ENDLESS_BOARD_KEY
                        );
                        setActiveTab('leaderboard');
                      }}
                      className="cursor-pointer font-pixel-8 text-[10px] text-[#B5CF6A] underline hover:text-[#FFD166]"
                    >
                      查看榜单 →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </main>
        )}

        {/* Bottom Launch Bar: Live MicMeter Strip + Headphone Tip + Launch CTA */}
        <footer
          className="flex flex-col gap-2.5 border-2 border-[#8A6244] bg-[#1F2A22]/95 px-3.5 py-3 md:flex-row md:items-center md:justify-between"
          style={{
            boxShadow: 'inset 0 0 0 1px #3B2621, 4px 4px 0 #2A1A14',
          }}
        >
          {/* Live MicMeter Test Strip */}
          <div className="flex flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={micBusy}
                onClick={handleToggleMicTest}
                className={`flex cursor-pointer items-center gap-1.5 border-2 px-3 py-1.5 text-xs transition-colors ${
                  micTesting
                    ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7] hover:bg-[#3F6E3A]'
                    : 'border-[#5A3D30] bg-[#2A1A14] text-[#FFF1B8] hover:border-[#FFD166]'
                }`}
              >
                <img
                  src="/assets/ui/icon_mic.png"
                  alt=""
                  width={14}
                  height={14}
                  className="pixel-art shrink-0"
                />
                <span>
                  {micBusy ? '连接中...' : micTesting ? '停止测麦' : '测麦'}
                </span>
              </button>

              {/* 12-Segment Pixel Volume Meter */}
              <div
                aria-label="麦克风实时音量条"
                className="flex items-center gap-1 border-2 border-[#3B2621] bg-[#141A16] px-2 py-1.5"
              >
                {Array.from({ length: MIC_SEGMENTS }, (_, idx) => {
                  const lit = idx < litMicSegments;
                  let segBg = '#1F2A22';
                  if (lit) {
                    segBg =
                      idx >= 10
                        ? '#F08A6E'
                        : idx >= 7
                          ? '#FFD166'
                          : '#86AE4C';
                  }
                  return (
                    <span
                      key={idx}
                      className="block h-3.5 w-2 border border-[#3B2621]"
                      style={{ backgroundColor: segBg }}
                    />
                  );
                })}
              </div>

              <span className="text-xs text-[#DFC9A4]">
                {micTesting
                  ? litMicSegments >= 2
                    ? '✓ 收音清晰，开口即可开火！'
                    : '请对着麦克风说句话测试音量...'
                  : '点击「测麦」检测实时音量'}
              </span>
            </div>

            {micErrorCode && (
              <div className="border border-[#F08A6E] bg-[#6A2430]/75 px-2.5 py-1 text-xs text-[#FFF8E7]">
                {getMicErrorNotice(micErrorCode)}
              </div>
            )}

            <div className="font-pixel-8 text-[10px] text-[#A9D8EC]">
              🎧 建议佩戴耳机，防止扬声器回声干扰语音识别
            </div>
          </div>

          {/* Prominent Golden Pixel Launch CTA */}
          <button
            type="button"
            onClick={handleStartRun}
            className="shrink-0 cursor-pointer border-2 border-[#FFD166] bg-[#E07A3A] px-7 py-3 text-base tracking-wider text-[#FFF8E7] transition-colors hover:bg-[#F5A84A] hover:text-[#2A1A14] active:translate-y-px"
            style={{
              boxShadow: 'inset 0 0 0 1px #FFF1B8, 4px 4px 0 #2A1A14',
            }}
          >
            🌿 开始攀登
          </button>
        </footer>
      </div>
    </div>
  );
}
