'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useRef, useState } from 'react';
import {
  FOREST_PALETTE_RAMPS,
  LAYER_ATMOSPHERES,
  type LayerAtmosphereSpec,
} from '@/game/core/palette';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeIntegerViewport,
} from '@/game/core/Viewport';

export interface AssetInventory {
  existingFiles: string[];
  manifestItems: Array<{
    id: string;
    type: string;
    publicPath: string;
    targetSize: [number, number];
    notes: string;
    ready: boolean;
  }>;
  formalFiles: string[];
  codeGenFiles: string[];
}

type TabId = 'motion' | 'mockups' | 'assets' | 'palette' | 'v11';
type HeroId = 'acorn_knight' | 'firefly_weaver' | 'feather_ranger';
type WeaponTier = 1 | 3 | 5;
type MonsterId = 'parrot' | 'squirrel' | 'scarecrow' | 'owl_king';
type ActionState =
  | 'idle'
  | 'move'
  | 'basic_attack'
  | 'roguelike_combo'
  | 'ultimate'
  | 'monster_attack'
  | 'hero_hurt'
  | 'monster_hurt_stun';

interface HeroVisualDef {
  name: string;
  attackSummary: string;
  weaponFiles: Record<WeaponTier, string>;
  weaponNames: Record<WeaponTier, string>;
  weaponOffset: [number, number];
  accent: string;
  comboIntervalSec: number;
}

const HERO_DEFS: Record<HeroId, HeroVisualDef> = {
  acorn_knight: {
    name: '橡果骑士（剑斩）',
    attackSummary: '近中程正反手交替挥剑斩击 + 宽幅月牙剑气波（不发魔法球）',
    weaponFiles: {
      1: '/assets/weapons/acorn_sword.png',
      3: '/assets/weapons/acorn_sword_lv3.png',
      5: '/assets/weapons/acorn_sword_lv5.png',
    },
    weaponNames: {
      1: 'Lv.1 木质符文剑',
      3: 'Lv.3 琥珀符文阔剑',
      5: 'Lv.5 圣树光刃',
    },
    weaponOffset: [10, -10],
    accent: '#93BCE6',
    comboIntervalSec: 0.28,
  },
  firefly_weaver: {
    name: '萤火织者（能量球）',
    attackSummary: '法杖点亮发射曲线追踪萤火能量球 + 命中范围像素星爆',
    weaponFiles: {
      1: '/assets/weapons/firefly_staff.png',
      3: '/assets/weapons/firefly_staff_lv3.png',
      5: '/assets/weapons/firefly_staff_lv5.png',
    },
    weaponNames: {
      1: 'Lv.1 萤火灯笼杖',
      3: 'Lv.3 辉光双灯法杖',
      5: 'Lv.5 星树圣杖',
    },
    weaponOffset: [11, -11],
    accent: '#C9A2E0',
    comboIntervalSec: 0.24,
  },
  feather_ranger: {
    name: '羽叶游侠（射箭）',
    attackSummary: '高速拉弓连射穿透羽箭 + 满层贯屏金羽重箭',
    weaponFiles: {
      1: '/assets/weapons/leaf_bow.png',
      3: '/assets/weapons/leaf_bow_lv3.png',
      5: '/assets/weapons/leaf_bow_lv5.png',
    },
    weaponNames: {
      1: 'Lv.1 古木叶片长弓',
      3: 'Lv.3 疾风双翼猎弓',
      5: 'Lv.5 曜金穿云神弓',
    },
    weaponOffset: [11, -12],
    accent: '#E39256',
    comboIntervalSec: 0.2,
  },
};

const MONSTER_DEFS: Record<
  MonsterId,
  { name: string; size: number; label: string; sparkColors: [string, string] }
> = {
  parrot: {
    name: '复读鹦鹉',
    size: 24,
    label: '24×24 小怪（扑咬+音波）',
    sparkColors: ['#4FAFAE', '#9BE0D8'],
  },
  squirrel: {
    name: '抬杠松鼠',
    size: 24,
    label: '24×24 小怪（举杠砸地波）',
    sparkColors: ['#E39256', '#FFD166'],
  },
  scarecrow: {
    name: '稻草人精英',
    size: 40,
    label: '40×40 精英（横扫稻草）',
    sparkColors: ['#E8C877', '#C2973F'],
  },
  owl_king: {
    name: '杠精枭王',
    size: 80,
    label: '80×80 Boss（红线预警俯冲）',
    sparkColors: ['#FFF8E7', '#D9584E'],
  },
};

const V11_WEAPONS_SHOWCASE = [
  {
    group: '⚔️ 橡果骑士 · Acorn Knight（6 把）',
    accent: '#93BCE6',
    items: [
      { id: 'knight_acorn_blade', name: '橡果符文剑', rarity: '普通', fx: '/assets/fx/slash_arc.png' },
      { id: 'knight_amber_greatsword', name: '琥珀烈焰巨剑', rarity: '稀有', fx: '/assets/fx/slash_flame.png' },
      { id: 'knight_thorn_chainsaw', name: '荆棘链锯刃', rarity: '稀有', fx: '/assets/fx/slash_thorn.png' },
      { id: 'knight_thunder_claymore', name: '雷霆圣树大剑', rarity: '史诗', fx: '/assets/fx/lightning_arc.png' },
      { id: 'knight_dawn_prismblade', name: '破晓星穹双光刃', rarity: '史诗', fx: '/assets/fx/slash_cross.png' },
      { id: 'knight_crimson_dragonblade', name: '绯红龙息圣剑', rarity: '传说', fx: '/assets/fx/slash_dragon.png' },
    ],
  },
  {
    group: '✨ 萤火织者 · Firefly Weaver（6 把）',
    accent: '#C9A2E0',
    items: [
      { id: 'mage_firefly_lantern', name: '萤火灯笼杖', rarity: '普通', fx: '/assets/fx/orb_firefly.png' },
      { id: 'mage_frost_grimoire', name: '霜晶秘典', rarity: '稀有', fx: '/assets/fx/burst_frost.png' },
      { id: 'mage_storm_scepter', name: '唤雷天穹杖', rarity: '稀有', fx: '/assets/fx/pillar_thunder.png' },
      { id: 'mage_void_astrolabe', name: '虚空星仪轮', rarity: '史诗', fx: '/assets/fx/orb_void.png' },
      { id: 'mage_aurora_prismstaff', name: '极光折射权杖', rarity: '史诗', fx: '/assets/fx/burst_aurora.png' },
      { id: 'mage_genesis_codex', name: '圣树创世圣典', rarity: '传说', fx: '/assets/fx/burst_genesis.png' },
    ],
  },
  {
    group: '🏹 羽叶游侠 · Feather Ranger（6 把）',
    accent: '#E39256',
    items: [
      { id: 'ranger_leaf_bow', name: '古木叶片长弓', rarity: '普通', fx: '/assets/fx/arrow_leaf.png' },
      { id: 'ranger_gale_crossbow', name: '疾风三连弩', rarity: '稀有', fx: '/assets/fx/arrow_gale.png' },
      { id: 'ranger_pinecone_cannon', name: '爆裂松果炮', rarity: '稀有', fx: '/assets/fx/burst_explosion.png' },
      { id: 'ranger_rail_goldbow', name: '磁轨金羽狙击弓', rarity: '史诗', fx: '/assets/fx/arrow_gold.png' },
      { id: 'ranger_moon_boomerang', name: '幻影回旋月刃', rarity: '史诗', fx: '/assets/fx/proj_moonblade.png' },
      { id: 'ranger_skyfall_divinebow', name: '苍穹箭雨神弓', rarity: '传说', fx: '/assets/fx/burst_skyfall.png' },
    ],
  },
] as const;

const V11_MONSTERS_SHOWCASE = [
  { id: 'parrot', name: '复读鹦鹉', layer: 'L1', role: '普通 24×24', isNew: false },
  { id: 'mushroom_goblin', name: '回声毒菇怪', layer: 'L1', role: '普通 24×24', isNew: true },
  { id: 'mole_nitpicker', name: '钻地挑刺鼹', layer: 'L1', role: '普通 24×24', isNew: true },
  { id: 'root_golem', name: '古根石像鬼', layer: 'L1 精英', role: '精英 40×40', isNew: true },
  { id: 'squirrel', name: '抬杠松鼠', layer: 'L2', role: '普通 24×24', isNew: false },
  { id: 'thorn_beetle', name: '硬壳甲虫', layer: 'L2', role: '普通 24×24', isNew: true },
  { id: 'vine_bat', name: '回音垂藤蝠', layer: 'L2', role: '普通 24×24', isNew: true },
  { id: 'scarecrow', name: '稻草人精英', layer: 'L2 精英', role: '精英 40×40', isNew: false },
  { id: 'pollen_wisp', name: '诡辩花粉灵', layer: 'L3', role: '普通 24×24', isNew: true },
  { id: 'chameleon_sophist', name: '诡辩变色蜥', layer: 'L3', role: '普通 24×24', isNew: true },
  { id: 'hornet_heckler', name: '毒舌大胡蜂', layer: 'L3 精英', role: '精英 40×40', isNew: true },
  { id: 'cloud_crow', name: '云雾乌鸦', layer: 'L4', role: '普通 24×24', isNew: true },
  { id: 'owl_king', name: '杠精枭王', layer: 'L4 Boss', role: 'Boss 80×80', isNew: false },
] as const;

const V11_PORTRAITS_SHOWCASE = [
  { id: 'acorn_knight', name: '橡果骑士', band: '#2C5234', line: '言锋所指，密林皆开！' },
  { id: 'firefly_weaver', name: '萤火织者', band: '#4A3A6E', line: '以思辨为光，照亮更高树冠！' },
  { id: 'feather_ranger', name: '羽叶游侠', band: '#6B3320', line: '下一层的风，会更喧嚣吗？' },
] as const;

const RARITY_COLOR: Record<string, string> = {
  普通: '#B5CF6A',
  稀有: '#93BCE6',
  史诗: '#C9A2E0',
  传说: '#FFD166',
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface FloatingDmg {
  x: number;
  y: number;
  text: string;
  crit: boolean;
  life: number;
  maxLife: number;
}

interface ActiveShot {
  kind: 'slash_wave' | 'mage_orb' | 'ranger_arrow' | 'word_bullet';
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
  glyph?: string;
  age: number;
  duration: number;
  hitDone: boolean;
}

export default function StyleGalleryClient({
  inventory,
}: {
  inventory: AssetInventory;
}) {
  const [tab, setTab] = useState<TabId>('motion');
  const [grayscale, setGrayscale] = useState(false);
  const [zoom, setZoom] = useState<1 | 4>(4);
  const [layerIndex, setLayerIndex] = useState(3); // L3 canopy
  const [heroId, setHeroId] = useState<HeroId>('acorn_knight');
  const [weaponTier, setWeaponTier] = useState<WeaponTier>(1);
  const [monsterId, setMonsterId] = useState<MonsterId>('squirrel');
  const [facing, setFacing] = useState<1 | -1>(1);
  const [action, setAction] = useState<ActionState>('roguelike_combo');
  const [actionNonce, setActionNonce] = useState(0);
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);
  const [viewportScale, setViewportScale] = useState(2);

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const actionStartRef = useRef<number>(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'g' || e.key === 'G') {
        setGrayscale((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const updateScale = () => {
      const hostW = stageHostRef.current?.clientWidth ?? window.innerWidth - 48;
      const hostH = Math.min(window.innerHeight - 240, 720);
      const metrics = computeIntegerViewport(
        Math.max(LOGICAL_WIDTH, hostW),
        Math.max(LOGICAL_HEIGHT, hostH)
      );
      setViewportScale(metrics.scale);
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [tab]);

  const triggerAction = (next: ActionState) => {
    setAction(next);
    setActionNonce((n) => n + 1);
  };

  const activeLayer: LayerAtmosphereSpec =
    LAYER_ATMOSPHERES[layerIndex] ?? LAYER_ATMOSPHERES[3];
  const heroDef = HERO_DEFS[heroId];
  const monDef = MONSTER_DEFS[monsterId];

  const bgPath = `/assets/bg/${activeLayer.id}.png`;
  const weaponFile = heroDef.weaponFiles[weaponTier];
  const heroIdle0 = `/assets/heroes/${heroId}_idle0.png`;
  const heroIdle1 = `/assets/heroes/${heroId}_idle1.png`;
  const heroCast = `/assets/heroes/${heroId}_cast.png`;
  const heroHurt = `/assets/heroes/${heroId}_hurt.png`;
  const heroFlash = `/assets/heroes/${heroId}_flash.png`;

  const monIdle0 = `/assets/monsters/${monsterId}_idle0.png`;
  const monIdle1 = `/assets/monsters/${monsterId}_idle1.png`;
  const monAttack = `/assets/monsters/${monsterId}_attack.png`;
  const monHurt = `/assets/monsters/${monsterId}_hurt.png`;
  const monFlash = `/assets/monsters/${monsterId}_flash.png`;

  // Interactive 640x360 Canvas 2D Motion Lab loop
  useEffect(() => {
    if (tab !== 'motion') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const urls = {
      bg: bgPath,
      h0: heroIdle0,
      h1: heroIdle1,
      hCast: heroCast,
      hHurt: heroHurt,
      hFlash: heroFlash,
      weapon: weaponFile,
      m0: monIdle0,
      m1: monIdle1,
      mAttack: monAttack,
      mHurt: monHurt,
      mFlash: monFlash,
      slash: '/assets/fx/slash_arc.png',
      slashCrit: '/assets/fx/slash_crit.png',
      slashLv5: '/assets/fx/slash_lv5.png',
      arrowLeaf: '/assets/fx/arrow_leaf.png',
      arrowGold: '/assets/fx/arrow_gold.png',
      orbFirefly: '/assets/fx/orb_firefly.png',
      orbStar: '/assets/fx/orb_star.png',
      starburst: '/assets/fx/starburst_fx.png',
      shockwave: '/assets/fx/shockwave_slam.png',
      ultRing: '/assets/fx/ult_rune_ring.png',
      shield: '/assets/fx/shield_ripple.png',
      stunQ: '/assets/fx/stun_question.png',
      shadow: '/assets/fx/foot_shadow.png',
      vineStem: '/assets/fx/vine_stem.png',
      vineBloom: '/assets/fx/vine_bloom.png',
      firefly: '/assets/fx/particle_firefly.png',
    };

    const imgs: Partial<Record<keyof typeof urls, HTMLImageElement>> = {};
    let cancelled = false;
    (Object.keys(urls) as Array<keyof typeof urls>).forEach((k) => {
      const img = new Image();
      img.src = urls[k];
      img.onload = () => {
        if (!cancelled) imgs[k] = img;
      };
    });

    const particles: Particle[] = [];
    const dmgPopups: FloatingDmg[] = [];
    const shots: ActiveShot[] = [];
    const burstRings: Array<{ x: number; y: number; age: number; kind: 'star' | 'slam' }> = [];

    let swingIndex = 0;
    let lastSwingTime = -99;
    let monHitFlashTimer = 0;
    let monHurtTimer = 0;
    let monKnockX = 0;
    let shakeTimer = 0;
    let shakePower = 0;
    let hitStopTimer = 0;
    let prevNow = 0;
    let monsterSlamTriggered = false;

    const wordsPool = ['甜', '豆', '花', '灵', '魂', '破', '防', '妙'];

    const spawnSparks = (x: number, y: number, colors: string[], count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 35 + Math.random() * 85;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 18,
          color: colors[i % colors.length],
          size: Math.random() > 0.5 ? 3 : 2,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.22,
        });
      }
    };

    const triggerMonsterHit = (mx: number, my: number, isCrit: boolean, baseDmg: number) => {
      monHitFlashTimer = 0.085;
      monHurtTimer = 0.22;
      monKnockX = facing * (isCrit ? 12 : 7);
      shakeTimer = isCrit ? 0.14 : 0.07;
      shakePower = isCrit ? 4 : 2;
      if (isCrit) hitStopTimer = 0.035;
      const colors = isCrit
        ? ['#FFD166', '#FFF8E7', monDef.sparkColors[0]]
        : [monDef.sparkColors[0], monDef.sparkColors[1], '#FFF8E7'];
      spawnSparks(mx, my - Math.round(monDef.size * 0.45), colors, isCrit ? 10 : 6);
      dmgPopups.push({
        x: mx + Math.round((Math.random() - 0.5) * 14),
        y: my - monDef.size - 4,
        text: isCrit ? `${Math.round(baseDmg * 1.8)}!` : `${baseDmg}`,
        crit: isCrit,
        life: 0,
        maxLife: 0.55,
      });
    };

    const fireHeroAttack = (hx: number, hy: number, mx: number, my: number) => {
      swingIndex++;
      const isCrit = swingIndex % 3 === 0 || weaponTier === 5;
      const tierMult = weaponTier === 5 ? 1.7 : weaponTier === 3 ? 1.3 : 1.0;

      if (heroId === 'acorn_knight') {
        // Pure melee sword slash + traveling crescent wave (NEVER an orb!)
        shots.push({
          kind: 'slash_wave',
          startX: hx + facing * 18,
          startY: hy - 14,
          targetX: mx,
          targetY: my - Math.round(monDef.size * 0.45),
          x: hx + facing * 20,
          y: hy - 14,
          vx: facing * (weaponTier === 5 ? 250 : 210),
          vy: 0,
          arcSign: swingIndex % 2 === 0 ? 1 : -1,
          golden: weaponTier >= 3 || isCrit,
          tier: weaponTier,
          age: 0,
          duration: weaponTier === 5 ? 0.44 : 0.34,
          hitDone: false,
        });
        if (weaponTier === 5) {
          // Lv.5 second delayed radiant cleave wave
          shots.push({
            kind: 'slash_wave',
            startX: hx + facing * 12,
            startY: hy - 16,
            targetX: mx,
            targetY: my - Math.round(monDef.size * 0.45),
            x: hx + facing * 12,
            y: hy - 16,
            vx: facing * 290,
            vy: 0,
            arcSign: -(swingIndex % 2 === 0 ? 1 : -1),
            golden: true,
            tier: 5,
            age: -0.06,
            duration: 0.48,
            hitDone: false,
          });
        }
        // Word glyph infused into the sword swing
        shots.push({
          kind: 'word_bullet',
          startX: hx + facing * 14,
          startY: hy - 22,
          targetX: mx,
          targetY: my - Math.round(monDef.size * 0.5),
          x: hx + facing * 14,
          y: hy - 22,
          vx: facing * 195,
          vy: -8,
          arcSign: 1,
          golden: isCrit,
          tier: weaponTier,
          glyph: wordsPool[swingIndex % wordsPool.length],
          age: 0,
          duration: 0.52,
          hitDone: true,
        });
      } else if (heroId === 'firefly_weaver') {
        // Homing curving energy orbs + starburst explosion!
        const orbCount = weaponTier === 5 ? 3 : weaponTier === 3 ? 2 : 1;
        for (let k = 0; k < orbCount; k++) {
          const arcSign = k === 0 ? -1 : k === 1 ? 1 : 0;
          shots.push({
            kind: 'mage_orb',
            startX: hx + facing * 16,
            startY: hy - 15 + arcSign * 4,
            targetX: mx,
            targetY: my - Math.round(monDef.size * 0.48),
            x: hx + facing * 16,
            y: hy - 15,
            vx: 0,
            vy: 0,
            arcSign: arcSign === 0 ? (swingIndex % 2 === 0 ? 0.5 : -0.5) : arcSign,
            golden: weaponTier === 5 || isCrit,
            tier: weaponTier,
            age: -k * 0.045,
            duration: 0.36,
            hitDone: false,
          });
        }
      } else {
        // Feather Ranger: Rapid piercing arrows (+ golden heavy arrow on combo!)
        const arrowCount = weaponTier === 5 ? 3 : weaponTier === 3 ? 2 : 1;
        const isGoldenArrow = weaponTier === 5 || swingIndex % 3 === 0;
        for (let k = 0; k < arrowCount; k++) {
          const spreadY = arrowCount === 1 ? 0 : (k - (arrowCount - 1) / 2) * 26;
          shots.push({
            kind: 'ranger_arrow',
            startX: hx + facing * 16,
            startY: hy - 14 + (k - (arrowCount - 1) / 2) * 3,
            targetX: mx,
            targetY: my - Math.round(monDef.size * 0.45),
            x: hx + facing * 16,
            y: hy - 14,
            vx: facing * (isGoldenArrow ? 410 : 340),
            vy: spreadY,
            arcSign: 1,
            golden: isGoldenArrow && k === Math.floor(arrowCount / 2),
            tier: weaponTier,
            age: -k * 0.03,
            duration: 0.65,
            hitDone: false,
          });
        }
        // Bow feather puff
        spawnSparks(hx + facing * 16, hy - 14, ['#FFD166', '#FFF8E7', '#E39256'], 3);
      }

      // Base damage reference stored via closure
      void tierMult;
    };

    let rafId = 0;
    actionStartRef.current = 0;
    const drawFrame = (now: number) => {
      if (actionStartRef.current === 0) {
        actionStartRef.current = now;
        prevNow = now;
      }
      const rawDt = Math.min(0.05, Math.max(0, (now - prevNow) / 1000));
      prevNow = now;

      if (hitStopTimer > 0) {
        hitStopTimer = Math.max(0, hitStopTimer - rawDt);
      }
      const dt = hitStopTimer > 0 ? rawDt * 0.08 : rawDt;

      const t = now / 1000;
      const elapsed = (now - actionStartRef.current) / 1000;

      let curAction = action;
      if (
        action !== 'idle' &&
        action !== 'move' &&
        action !== 'roguelike_combo' &&
        elapsed > 1.8
      ) {
        curAction = 'idle';
      }

      // Hero & Monster anchor positions
      // Knight stands slightly closer for crisp melee cleave feel!
      const heroBaseX = heroId === 'acorn_knight' ? 278 : 246;
      const heroBaseY = 208;
      const monBaseX =
        facing === 1
          ? heroId === 'acorn_knight'
            ? 360
            : 396
          : heroId === 'acorn_knight'
            ? 196
            : 112;
      const monBaseY = 208;
      const monFacing = heroBaseX >= monBaseX ? 1 : -1;

      // Trigger attack cadence
      if (curAction === 'basic_attack' && swingIndex === 0) {
        lastSwingTime = elapsed;
        fireHeroAttack(heroBaseX, heroBaseY, monBaseX, monBaseY);
      } else if (curAction === 'roguelike_combo') {
        const speedFactor = weaponTier === 5 ? 0.78 : weaponTier === 3 ? 0.88 : 1.0;
        const interval = heroDef.comboIntervalSec * speedFactor;
        if (elapsed - lastSwingTime >= interval) {
          lastSwingTime = elapsed;
          fireHeroAttack(heroBaseX, heroBaseY, monBaseX, monBaseY);
        }
      }

      const timeSinceSwing = Math.max(0, elapsed - lastSwingTime);

      // Update timers
      monHitFlashTimer = Math.max(0, monHitFlashTimer - dt);
      monHurtTimer = Math.max(0, monHurtTimer - dt);
      monKnockX *= Math.pow(0.002, dt);
      shakeTimer = Math.max(0, shakeTimer - rawDt);

      // Screen shake
      let shakeX = 0;
      let shakeY = 0;
      if (shakeTimer > 0) {
        shakeX = Math.round(Math.sin(now * 0.11) * shakePower);
        shakeY = Math.round(Math.cos(now * 0.13) * shakePower * 0.7);
      } else if (curAction === 'ultimate' && elapsed > 0.25 && elapsed < 0.65) {
        shakeX = Math.round(Math.sin(now * 0.08) * 4);
        shakeY = Math.round(Math.cos(now * 0.09) * 3);
      } else if (curAction === 'hero_hurt' && elapsed < 0.22) {
        shakeX = Math.round(Math.sin(now * 0.1) * 2);
      }

      ctx.save();
      ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.translate(shakeX, shakeY);

      // 1. Background
      if (imgs.bg) {
        ctx.drawImage(imgs.bg, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      } else {
        ctx.fillStyle = '#1F2A22';
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      }

      // 2. Vine
      if (imgs.vineStem && imgs.vineBloom) {
        for (let i = 0; i < 6; i++) {
          ctx.drawImage(imgs.vineStem, 536, 240 - i * 16);
        }
        ctx.drawImage(imgs.vineBloom, 536, 132 + Math.round(Math.sin(t * 3) * 1));
      }

      // Hero animation pose
      const heroBreathFrame = Math.sin(t * 3.1) > 0.25 ? 1 : 0;
      let heroX = heroBaseX;
      let heroY = heroBaseY;
      const heroScaleX = facing;
      let heroScaleY = 1 + Math.sin(t * 3.1) * 0.025;
      let heroRot = 0;
      let heroAlpha = 1;
      let heroHop = 0;
      let heroSprite = heroBreathFrame === 1 ? imgs.h1 : imgs.h0;
      let weaponAngle = Math.sin(t * 3.1) * 0.06;
      let weaponOffsetX = heroDef.weaponOffset[0];
      let weaponOffsetY = heroDef.weaponOffset[1];
      let showWeapon = true;

      // Monster animation pose
      const monBreathFrame = Math.sin(t * 3.4 + 1.9) > 0.2 ? 1 : 0;
      let monX = monBaseX + Math.round(monKnockX);
      let monY = monBaseY;
      let monRot = 0;
      let monHop = 0;
      let monSprite = monBreathFrame === 1 ? imgs.m1 : imgs.m0;

      if (curAction === 'move') {
        const walkPhase = t * 12;
        heroHop = Math.round(Math.abs(Math.sin(walkPhase)) * 3.5);
        heroX += Math.round(Math.sin(t * 2.2) * 28);
        heroRot = Math.sin(walkPhase) * 0.09;
        heroScaleY = 1 + Math.cos(walkPhase * 2) * 0.05;
        weaponOffsetY += Math.round(Math.sin(walkPhase) * 1.5);

        const mWalk = t * 10 + 1.1;
        monHop = Math.round(Math.abs(Math.sin(mWalk)) * (monDef.size > 40 ? 2 : 3.5));
        monX += Math.round(Math.sin(t * 1.8 + 1.4) * 22);
        monRot = Math.sin(mWalk) * 0.08;

        ctx.fillStyle = '#B8946A';
        const dustPhase = (t * 8) % 1;
        ctx.fillRect(heroX - facing * Math.round(6 + dustPhase * 8), heroBaseY - 2, 2, 2);
        ctx.fillRect(monX - monFacing * Math.round(6 + dustPhase * 8), monBaseY - 2, 2, 2);
      } else if (curAction === 'basic_attack' || curAction === 'roguelike_combo') {
        const swingDur = 0.22;
        const p = Math.min(1, timeSinceSwing / swingDur);
        const snap = Math.sin(p * Math.PI);
        if (heroId === 'acorn_knight') {
          const dir = swingIndex % 2 === 0 ? 1 : -1;
          heroX += Math.round(facing * snap * 11);
          heroRot = facing * snap * 0.16;
          // Wide alternating forehand / backhand melee slash!
          weaponAngle = dir === 1 ? -1.45 + p * 2.85 : 1.4 - p * 2.85;
          weaponOffsetX += Math.round(snap * 5);
        } else if (heroId === 'firefly_weaver') {
          heroHop = Math.round(snap * 2);
          weaponAngle = -0.5 + snap * 0.7;
          weaponOffsetY -= Math.round(snap * 5);
        } else {
          // Bow draw recoil
          heroX -= Math.round(facing * snap * 3);
          weaponOffsetX -= Math.round(snap * 4);
          weaponAngle = -snap * 0.12;
        }
      } else if (curAction === 'ultimate') {
        heroSprite = imgs.hCast ?? imgs.h0;
        showWeapon = elapsed > 0.4;
        if (elapsed < 0.35) {
          heroY -= 3;
          heroScaleY = 1.06;
        } else {
          heroX += Math.round(facing * 6);
          weaponAngle = -0.7;
          weaponOffsetY -= 6;
        }
      } else if (curAction === 'hero_hurt') {
        if (elapsed < 0.1) {
          heroSprite = imgs.hFlash;
          heroX -= facing * 7;
          heroRot = -facing * 0.16;
        } else if (elapsed < 0.35) {
          heroSprite = imgs.hHurt;
          heroX -= Math.round(facing * (1 - elapsed / 0.35) * 6);
          heroRot = -facing * 0.12;
        } else if (elapsed < 0.95) {
          heroAlpha = Math.floor(now / 80) % 2 === 0 ? 0.45 : 1;
        }
      } else if (curAction === 'monster_attack') {
        if (elapsed < 0.38) {
          monX -= Math.round(monFacing * (elapsed / 0.38) * 10);
          monY -= 2;
          monRot = -monFacing * 0.2;
          // Owl King red dive warning line!
          if (monsterId === 'owl_king') {
            ctx.fillStyle = 'rgba(217, 88, 78, 0.55)';
            const lx = Math.min(heroBaseX, monBaseX);
            ctx.fillRect(lx, heroBaseY - 12, Math.abs(monBaseX - heroBaseX), 8);
          }
        } else if (elapsed < 0.68) {
          monSprite = imgs.mAttack ?? imgs.m0;
          const p = (elapsed - 0.38) / 0.3;
          monX += Math.round(monFacing * Math.sin(p * Math.PI) * 52);
          monRot = monFacing * 0.22;
          if (!monsterSlamTriggered && p > 0.42) {
            monsterSlamTriggered = true;
            burstRings.push({ x: heroBaseX + facing * 14, y: heroBaseY - 4, age: 0, kind: 'slam' });
            spawnSparks(heroBaseX + facing * 10, heroBaseY - 10, [monDef.sparkColors[0], '#FFD166', '#FFF8E7'], 8);
            shakeTimer = 0.14;
            shakePower = monsterId === 'owl_king' ? 5 : 3;
          }
        }
      } else if (curAction === 'monster_hurt_stun') {
        if (elapsed < 0.1) {
          monSprite = imgs.mFlash;
          monX -= monFacing * 10;
        } else if (elapsed < 0.32) {
          monSprite = imgs.mHurt;
          monX -= Math.round(monFacing * 8);
        } else {
          monRot = Math.sin(t * 18) * 0.16;
        }
      }

      // Apply live hit-flash / hurt pose during combo!
      if (monHitFlashTimer > 0 && imgs.mFlash) {
        monSprite = imgs.mFlash;
      } else if (monHurtTimer > 0 && imgs.mHurt) {
        monSprite = imgs.mHurt;
        monRot = -monFacing * 0.14;
      }

      // Ultimate rune ring
      if (curAction === 'ultimate' && imgs.ultRing) {
        ctx.save();
        ctx.translate(heroX, heroY - 4);
        ctx.rotate(t * 2.5);
        ctx.drawImage(imgs.ultRing, -24, -24);
        ctx.restore();
      }

      // Foot shadows
      if (imgs.shadow) {
        ctx.globalAlpha = 0.45;
        const hShadowScale = Math.max(0.75, 1 - heroHop * 0.06);
        ctx.drawImage(
          imgs.shadow,
          heroX - Math.round(10 * hShadowScale),
          heroBaseY - 4,
          Math.round(20 * hShadowScale),
          8
        );
        const mShadowW = Math.round(
          (monDef.size >= 80 ? 52 : monDef.size >= 40 ? 28 : 20) *
            Math.max(0.78, 1 - monHop * 0.05)
        );
        ctx.drawImage(
          imgs.shadow,
          monX - Math.round(mShadowW / 2),
          monBaseY - 4,
          mShadowW,
          8
        );
        ctx.globalAlpha = 1;
      }

      // Draw Hero
      if (heroSprite) {
        ctx.save();
        ctx.globalAlpha = heroAlpha;
        ctx.translate(heroX, heroY - heroHop);
        ctx.rotate(heroRot);
        ctx.scale(heroScaleX, heroScaleY);
        ctx.drawImage(heroSprite, -16, -31);
        ctx.restore();
      }

      // Draw Independent Weapon
      if (showWeapon && imgs.weapon) {
        ctx.save();
        ctx.globalAlpha = heroAlpha;
        ctx.translate(heroX + facing * weaponOffsetX, heroY - heroHop + weaponOffsetY);
        ctx.scale(facing, 1);
        ctx.rotate(weaponAngle);
        ctx.drawImage(
          imgs.weapon,
          -Math.round(imgs.weapon.width * 0.25),
          -Math.round(imgs.weapon.height / 2)
        );
        ctx.restore();
      }

      // Knight immediate melee cleave arc right in front of sword!
      if (
        (curAction === 'basic_attack' || curAction === 'roguelike_combo') &&
        heroId === 'acorn_knight' &&
        timeSinceSwing < 0.16
      ) {
        const arcImg =
          weaponTier === 5 ? imgs.slashLv5 : weaponTier === 3 ? imgs.slashCrit : imgs.slash;
        if (arcImg) {
          ctx.save();
          ctx.translate(heroX + facing * 24, heroY - 14);
          ctx.scale(facing * (weaponTier === 5 ? 1.25 : 1.05), swingIndex % 2 === 0 ? 1 : -1);
          ctx.drawImage(arcImg, -Math.round(arcImg.width / 2), -Math.round(arcImg.height / 2));
          ctx.restore();
        }
      }

      // Shield Ripple
      if ((curAction === 'hero_hurt' || voiceSpeaking) && imgs.shield) {
        ctx.save();
        ctx.globalAlpha = curAction === 'hero_hurt' ? 0.85 : 0.38;
        ctx.drawImage(imgs.shield, heroX - 18, heroY - heroHop - 34);
        ctx.restore();
      }

      // Draw Monster
      if (monSprite) {
        const halfW = Math.round(monDef.size / 2);
        ctx.save();
        ctx.translate(monX, monY - monHop);
        ctx.rotate(monRot);
        ctx.scale(monFacing, 1 + Math.sin(t * 3.4 + 1.9) * 0.03);
        ctx.drawImage(monSprite, -halfW, -(monDef.size - 1));
        ctx.restore();
      }

      // Update & Draw Active Class Projectiles / Waves
      const hitRadius = Math.max(18, monDef.size * 0.42);
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i];
        s.age += dt;
        if (s.age < 0) continue;
        if (s.age >= s.duration) {
          shots.splice(i, 1);
          continue;
        }

        if (s.kind === 'slash_wave') {
          s.x += s.vx * dt;
          const waveImg = s.tier === 5 ? imgs.slashLv5 : s.tier === 3 ? imgs.slashCrit : imgs.slash;
          if (waveImg) {
            ctx.save();
            ctx.globalAlpha = Math.max(0.25, 1 - s.age / s.duration);
            ctx.translate(Math.round(s.x), Math.round(s.y));
            ctx.scale(facing * (s.tier === 5 ? 1.15 : 0.95), s.arcSign);
            ctx.drawImage(waveImg, -Math.round(waveImg.width / 2), -Math.round(waveImg.height / 2));
            ctx.restore();
          }
          if (!s.hitDone && Math.abs(s.x - monBaseX) < hitRadius + 14) {
            s.hitDone = true;
            triggerMonsterHit(monBaseX, monBaseY, s.golden, s.tier === 5 ? 42 : s.tier === 3 ? 28 : 18);
          }
        } else if (s.kind === 'mage_orb') {
          // Graceful Bezier homing curve toward monster!
          const u = Math.min(1, s.age / s.duration);
          const ctrlX = (s.startX + s.targetX) / 2;
          const ctrlY = s.startY + s.arcSign * 42;
          const inv = 1 - u;
          s.x = inv * inv * s.startX + 2 * inv * u * ctrlX + u * u * s.targetX;
          s.y = inv * inv * s.startY + 2 * inv * u * ctrlY + u * u * s.targetY;

          // Trail spark
          if (Math.random() < 0.65) {
            particles.push({
              x: s.x,
              y: s.y,
              vx: (Math.random() - 0.5) * 14,
              vy: (Math.random() - 0.5) * 14,
              color: s.golden ? '#FFD166' : '#C9A2E0',
              size: 2,
              life: 0,
              maxLife: 0.16,
            });
          }

          const orbImg = s.tier >= 5 || s.golden ? imgs.orbStar : imgs.orbFirefly;
          if (orbImg) {
            ctx.drawImage(
              orbImg,
              Math.round(s.x - orbImg.width / 2),
              Math.round(s.y - orbImg.height / 2)
            );
          }

          if (u >= 0.96 && !s.hitDone) {
            s.hitDone = true;
            burstRings.push({ x: s.targetX, y: s.targetY, age: 0, kind: 'star' });
            triggerMonsterHit(monBaseX, monBaseY, s.golden, s.tier === 5 ? 36 : s.tier === 3 ? 24 : 16);
            shots.splice(i, 1);
          }
        } else if (s.kind === 'ranger_arrow') {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          // Crisp speed streak behind arrow
          ctx.fillStyle = s.golden ? '#FFD166' : '#E4F6FA';
          ctx.globalAlpha = 0.7;
          ctx.fillRect(Math.round(s.x - facing * 18), Math.round(s.y - 1), 16, s.golden ? 3 : 2);
          ctx.globalAlpha = 1;

          const arrImg = s.golden ? imgs.arrowGold : imgs.arrowLeaf;
          if (arrImg) {
            ctx.save();
            ctx.translate(Math.round(s.x), Math.round(s.y));
            ctx.scale(facing, 1);
            ctx.drawImage(arrImg, -Math.round(arrImg.width / 2), -Math.round(arrImg.height / 2));
            ctx.restore();
          }

          // Pierces right through the monster without disappearing!
          if (!s.hitDone && Math.abs(s.x - monBaseX) < hitRadius) {
            s.hitDone = true;
            triggerMonsterHit(monBaseX, monBaseY, s.golden, s.golden ? 45 : s.tier === 3 ? 22 : 15);
          }
        } else if (s.kind === 'word_bullet' && s.glyph) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          ctx.font = '12px FusionPixel12, monospace';
          ctx.fillStyle = '#3B2621';
          ctx.fillText(s.glyph, Math.round(s.x) + 1, Math.round(s.y) + 1);
          ctx.fillStyle = s.golden ? '#FFD166' : '#FFF1B8';
          ctx.fillText(s.glyph, Math.round(s.x), Math.round(s.y));
        }
      }

      // Draw Burst Rings (Starburst & Slam Shockwave)
      for (let i = burstRings.length - 1; i >= 0; i--) {
        const br = burstRings[i];
        br.age += dt;
        const maxAge = br.kind === 'star' ? 0.26 : 0.34;
        if (br.age >= maxAge) {
          burstRings.splice(i, 1);
          continue;
        }
        const p = br.age / maxAge;
        const img = br.kind === 'star' ? imgs.starburst : imgs.shockwave;
        if (img) {
          const sc = 0.65 + p * 0.85;
          ctx.save();
          ctx.globalAlpha = 1 - p;
          ctx.translate(Math.round(br.x), Math.round(br.y));
          ctx.scale(sc, sc);
          ctx.drawImage(img, -Math.round(img.width / 2), -Math.round(img.height / 2));
          ctx.restore();
        }
      }

      // Draw Pixel Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 150 * dt;
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      }

      // Draw Damage Popups
      for (let i = dmgPopups.length - 1; i >= 0; i--) {
        const dp = dmgPopups[i];
        dp.life += dt;
        if (dp.life >= dp.maxLife) {
          dmgPopups.splice(i, 1);
          continue;
        }
        const dy = Math.round(dp.life * 34);
        ctx.font = dp.crit ? '12px FusionPixel12, monospace' : '8px FusionPixel8, monospace';
        ctx.fillStyle = '#3B2621';
        ctx.fillText(dp.text, Math.round(dp.x) + 1, Math.round(dp.y - dy) + 1);
        ctx.fillStyle = dp.crit ? '#FFD166' : '#FFF8E7';
        ctx.fillText(dp.text, Math.round(dp.x), Math.round(dp.y - dy));
      }

      // Ultimate FX
      if (curAction === 'ultimate') {
        if (elapsed > 0.25 && elapsed < 0.85 && imgs.slashCrit) {
          ctx.save();
          ctx.translate(heroX + facing * 24, heroY - 16);
          ctx.scale(facing * 1.4, 1.4);
          ctx.drawImage(imgs.slashCrit, -16, -16);
          ctx.restore();
        }
        if (elapsed > 0.2 && elapsed < 1.3) {
          const dropY = Math.min(monBaseY - 16, Math.round(-20 + (elapsed - 0.2) * 340));
          ctx.fillStyle = '#3B2621';
          ctx.fillRect(monBaseX - 18, dropY - 14, 36, 26);
          ctx.fillStyle = '#E07A3A';
          ctx.fillRect(monBaseX - 16, dropY - 12, 32, 22);
          ctx.fillStyle = '#FFD166';
          ctx.font = '12px FusionPixel12, monospace';
          ctx.fillText('灵魂', monBaseX - 12, dropY + 3);
        }
        ctx.fillStyle = '#3B2621';
        ctx.fillRect(174, 38, 292, 22);
        ctx.fillStyle = '#DFC9A4';
        ctx.fillRect(176, 40, 288, 18);
        ctx.fillStyle = '#3B2621';
        ctx.font = '12px FusionPixel12, monospace';
        ctx.fillText('✨ 神类比！「甜豆花才是灵魂」', 202, 53);
      }

      if (curAction === 'monster_attack' && elapsed < 0.36) {
        ctx.fillStyle = '#D9584E';
        ctx.fillRect(monX - 2, monY - monDef.size - 12, 4, 8);
        ctx.fillRect(monX - 2, monY - monDef.size - 2, 4, 3);
      }
      if (curAction === 'monster_hurt_stun' && elapsed >= 0.25 && imgs.stunQ) {
        const qx = monX + Math.round(Math.cos(t * 7) * 9) - 6;
        const qy = monY - monDef.size - 10 + Math.round(Math.sin(t * 7) * 2);
        ctx.drawImage(imgs.stunQ, qx, qy);
        ctx.font = '12px FusionPixel12, monospace';
        ctx.fillStyle = '#3B2621';
        ctx.fillText('破防！', monX - 15, monY - monDef.size - 14);
        ctx.fillStyle = '#FFD166';
        ctx.fillText('破防！', monX - 16, monY - monDef.size - 15);
      }

      // Layer lighting overlay + 4-step Word-Light halo
      const haloRadius = voiceSpeaking ? 118 : 78;
      ctx.save();
      ctx.fillStyle = activeLayer.overlayHex;
      ctx.globalAlpha = activeLayer.overlayAlpha;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();

      const steps = [
        { r: haloRadius, a: 0.05 },
        { r: Math.round(haloRadius * 0.78), a: 0.07 },
        { r: Math.round(haloRadius * 0.56), a: 0.09 },
        { r: Math.round(haloRadius * 0.34), a: 0.11 },
      ];
      for (const s of steps) {
        ctx.beginPath();
        ctx.arc(heroX, heroY - 12, s.r, 0, Math.PI * 2);
        ctx.fillStyle =
          activeLayer.id === 'l4_cloud'
            ? `rgba(228, 246, 250, ${s.a})`
            : `rgba(255, 241, 184, ${s.a})`;
        ctx.fill();
      }

      // Floating fireflies
      if (imgs.firefly) {
        for (let i = 0; i < 6; i++) {
          const fx = Math.round(((i * 113 + t * 14) % 560) + 40);
          const fy = Math.round(80 + ((i * 47) % 190) + Math.sin(t * 2 + i) * 8);
          ctx.globalAlpha = 0.55 + Math.sin(t * 4 + i) * 0.35;
          ctx.drawImage(imgs.firefly, fx, fy);
        }
        ctx.globalAlpha = 1;
      }

      // Top-left status badge
      ctx.fillStyle = 'rgba(20, 26, 22, 0.84)';
      ctx.fillRect(8, 8, 340, 20);
      ctx.strokeStyle = '#5A3D30';
      ctx.strokeRect(8.5, 8.5, 339, 19);
      ctx.fillStyle = '#FFD166';
      ctx.font = '12px FusionPixel12, monospace';
      ctx.fillText(
        `${activeLayer.name} · ${heroDef.weaponNames[weaponTier]}`,
        14,
        22
      );

      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [
    tab,
    bgPath,
    heroId,
    weaponTier,
    weaponFile,
    heroDef.weaponOffset,
    heroDef.weaponNames,
    heroDef.comboIntervalSec,
    heroIdle0,
    heroIdle1,
    heroCast,
    heroHurt,
    heroFlash,
    monsterId,
    monDef.size,
    monDef.sparkColors,
    monIdle0,
    monIdle1,
    monAttack,
    monHurt,
    monFlash,
    facing,
    action,
    actionNonce,
    voiceSpeaking,
    activeLayer,
  ]);

  const readyFormalCount = inventory.manifestItems.filter((m) => m.ready).length;

  return (
    <div
      className={`min-h-screen bg-[#141A16] text-[#F4E6CC] ${grayscale ? 'grayscale-check' : ''}`}
      style={{ '--px': `${viewportScale}px` } as React.CSSProperties}
    >
      {/* Top Bar */}
      <header className="border-b-2 border-[#5A3D30] bg-[#1F2A22] px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#FFD166]">
              言灵之树 · 阶段 0 美术画廊与三职业肉鸽动效实验室
            </h1>
            <p className="mt-1 text-xs text-[#DFC9A4]">
              61 色森林色板 0 违规 · 武器三阶进化（Lv.1 / Lv.3 / Lv.5）· 整数缩放 {viewportScale}× · <kbd className="border border-[#B8946A] px-1">G</kbd> 键灰度检查
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="border border-[#86AE4C] bg-[#1E3A2A] px-2.5 py-1 text-[#FFF8E7]">
              AI 资产：{readyFormalCount} / {inventory.manifestItems.length} 就绪
            </span>
            <span className="border border-[#5A3D30] bg-[#141A16] px-2.5 py-1 text-[#9BE0D8]">
              全部校验 PNG：{inventory.existingFiles.length} 张
            </span>
            <button
              onClick={() => setGrayscale((g) => !g)}
              className={`cursor-pointer border-2 px-3 py-1 font-bold ${
                grayscale
                  ? 'border-[#FFD166] bg-[#FFD166] text-[#141A16]'
                  : 'border-[#B8946A] bg-[#3E2A20] text-[#F4E6CC]'
              }`}
            >
              灰度检查 (G)：{grayscale ? '开' : '关'}
            </button>
          </div>
        </div>

        {/* Nav Tabs */}
        <div className="mx-auto mt-4 flex max-w-7xl flex-wrap gap-2 text-xs">
          {(
            [
              ['motion', '1. 肉鸽动效实验室（剑斩 / 能量球 / 射箭 + 武器进化）'],
              ['mockups', '2. 静态战斗样张（L3 密林群战 & L4 云顶枭王）'],
              ['assets', '3. 全资产画廊（含全部 PNG 资产）'],
              ['palette', '4. 61 色森林色板'],
              ['v11', '5. V1.1 新资产陈列（18 武器 / 13 怪物 / 3 立绘）'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`cursor-pointer border-2 px-3 py-1.5 ${
                tab === id
                  ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                  : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#B8946A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main ref={stageHostRef} className="mx-auto max-w-7xl px-6 py-6">
        {/* TAB 1: INTERACTIVE MOTION LAB */}
        {tab === 'motion' && (
          <section className="space-y-3">
            {/* Row 1: Hero + Weapon Evolution Tier */}
            <div className="flex flex-wrap items-center gap-2 border-2 border-[#5A3D30] bg-[#1F2A22] p-3 text-xs">
              <span className="font-bold text-[#FFD166]">英雄职业：</span>
              {(Object.keys(HERO_DEFS) as HeroId[]).map((id) => (
                <button
                  key={id}
                  onClick={() => setHeroId(id)}
                  className={`cursor-pointer border px-2.5 py-1 ${
                    heroId === id
                      ? 'border-[#FFD166] bg-[#563A2B] text-[#FFF1B8]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
                  }`}
                >
                  {HERO_DEFS[id].name}
                </button>
              ))}

              <span className="ml-3 font-bold text-[#FFD166]">武器进化（路线 1）：</span>
              {([1, 3, 5] as WeaponTier[]).map((tier) => (
                <button
                  key={tier}
                  onClick={() => setWeaponTier(tier)}
                  className={`cursor-pointer border px-2.5 py-1 ${
                    weaponTier === tier
                      ? 'border-[#FFD166] bg-[#6B3320] text-[#FFF1B8]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
                  }`}
                >
                  {heroDef.weaponNames[tier]}
                </button>
              ))}
            </div>

            {/* Row 2: Monster + Facing + Action Triggers */}
            <div className="flex flex-wrap items-center gap-2 border-2 border-[#5A3D30] bg-[#1F2A22] p-3 text-xs">
              <span className="font-bold text-[#FFD166]">靶怪：</span>
              {(Object.keys(MONSTER_DEFS) as MonsterId[]).map((id) => (
                <button
                  key={id}
                  onClick={() => setMonsterId(id)}
                  className={`cursor-pointer border px-2 py-1 ${
                    monsterId === id
                      ? 'border-[#FFD166] bg-[#563A2B] text-[#FFF1B8]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
                  }`}
                >
                  {MONSTER_DEFS[id].name}
                </button>
              ))}

              <span className="ml-2 font-bold text-[#FFD166]">动作：</span>
              {(
                [
                  ['roguelike_combo', '🔥 肉鸽高频连击'],
                  ['basic_attack', '单次专属平A'],
                  ['ultimate', '释放绝招'],
                  ['idle', '静止呼吸'],
                  ['move', '移动小跑'],
                  ['monster_attack', '小怪攻击'],
                  ['hero_hurt', '英雄受击'],
                  ['monster_hurt_stun', '怪物破防眩晕'],
                ] as const
              ).map(([actId, actLabel]) => (
                <button
                  key={actId}
                  onClick={() => triggerAction(actId)}
                  className={`cursor-pointer border px-2.5 py-1 ${
                    action === actId
                      ? 'border-[#FFD166] bg-[#563A2B] text-[#FFF1B8]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
                  }`}
                >
                  {actLabel}
                </button>
              ))}

              <span className="ml-auto flex gap-1">
                <button
                  onClick={() => setFacing(-1)}
                  className={`cursor-pointer border px-2 py-1 ${
                    facing === -1 ? 'border-[#FFD166] bg-[#563A2B]' : 'border-[#5A3D30] bg-[#141A16]'
                  }`}
                >
                  ←
                </button>
                <button
                  onClick={() => setFacing(1)}
                  className={`cursor-pointer border px-2 py-1 ${
                    facing === 1 ? 'border-[#FFD166] bg-[#563A2B]' : 'border-[#5A3D30] bg-[#141A16]'
                  }`}
                >
                  →
                </button>
              </span>
            </div>

            {/* Row 3: Layer Atmosphere Selector */}
            <div className="flex flex-wrap items-center gap-2 border-2 border-[#5A3D30] bg-[#1F2A22] p-3 text-xs">
              <span className="font-bold text-[#FFD166]">层级明暗与色调：</span>
              {LAYER_ATMOSPHERES.map((layer, idx) => (
                <button
                  key={layer.id}
                  onClick={() => setLayerIndex(idx)}
                  className={`cursor-pointer border px-2 py-1 ${
                    idx === layerIndex
                      ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4]'
                  }`}
                >
                  {layer.name}
                </button>
              ))}
              <button
                onClick={() => setVoiceSpeaking((s) => !s)}
                className={`ml-auto cursor-pointer border px-2.5 py-1 ${
                  voiceSpeaking
                    ? 'border-[#9BE0D8] bg-[#2D6B6E] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#141A16]'
                }`}
              >
                言灵光圈+护体：{voiceSpeaking ? '开' : '关'}
              </button>
            </div>

            {/* Integer-Scaled 640x360 Canvas */}
            <div className="flex justify-center border-2 border-[#5A3D30] bg-[#141A16] p-4">
              <canvas
                ref={canvasRef}
                width={LOGICAL_WIDTH}
                height={LOGICAL_HEIGHT}
                style={{
                  width: LOGICAL_WIDTH * Math.min(viewportScale, 2),
                  height: LOGICAL_HEIGHT * Math.min(viewportScale, 2),
                }}
                className="pixel-art border-2 border-[#3B2621]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#5A3D30] bg-[#1F2A22] px-4 py-2 text-xs text-[#DFC9A4]">
              <div>
                <strong className="text-[#FFD166]">{heroDef.name}</strong>：{heroDef.attackSummary}
              </div>
              <div className="text-[#9BE0D8]">当前对手：{monDef.name}（{monDef.label}）</div>
            </div>
          </section>
        )}

        {/* TAB 2: STATIC BATTLE MOCKUPS */}
        {tab === 'mockups' && (
          <section className="space-y-8">
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[#FFD166]">
                样张 A：L3 树冠·叶海 密林群战（三职业专属攻击形态 + 气泡 + 字弹 + 藤蔓 + HUD）
              </h2>
              <div className="flex justify-center overflow-x-auto border-2 border-[#5A3D30] bg-[#141A16] p-4">
                <div
                  className="relative overflow-hidden border-2 border-[#3B2621]"
                  style={{ width: LOGICAL_WIDTH * 1.5, height: LOGICAL_HEIGHT * 1.5 }}
                >
                  <img
                    src="/assets/bg/l3_canopy.png"
                    alt="L3 Canopy"
                    className="pixel-art absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-[#1F2A22]/30" />

                  {/* Knight + Sword + Slash Arc */}
                  <img src="/assets/heroes/acorn_knight_idle0.png" alt="knight" className="pixel-art absolute left-[42%] top-[48%] h-12 w-12" />
                  <img src="/assets/weapons/acorn_sword_lv5.png" alt="sword" className="pixel-art absolute left-[46%] top-[52%] h-5 w-10" />
                  <img src="/assets/fx/slash_lv5.png" alt="slash" className="pixel-art absolute left-[51%] top-[46%] h-14 w-14" />

                  {/* Mage + Staff + Homing Orb */}
                  <img src="/assets/heroes/firefly_weaver_idle0.png" alt="mage" className="pixel-art absolute left-[30%] top-[56%] h-12 w-12" />
                  <img src="/assets/weapons/firefly_staff_lv3.png" alt="staff" className="pixel-art absolute left-[34.5%] top-[60%] h-5 w-10" />
                  <img src="/assets/fx/orb_star.png" alt="orb" className="pixel-art absolute left-[25%] top-[47%] h-5 w-5" />

                  {/* Ranger + Bow + Golden Arrow */}
                  <img src="/assets/heroes/feather_ranger_idle0.png" alt="ranger" className="pixel-art absolute left-[48%] top-[61%] h-12 w-12" />
                  <img src="/assets/weapons/leaf_bow_lv5.png" alt="bow" className="pixel-art absolute left-[52.5%] top-[61%] h-8 w-6" />
                  <img src="/assets/fx/arrow_gold.png" alt="arrow" className="pixel-art absolute left-[59%] top-[64%] h-3.5 w-8" />

                  {/* Monsters */}
                  <img src="/assets/monsters/parrot_idle0.png" alt="parrot" className="pixel-art absolute left-[22%] top-[41%] h-9 w-9" />
                  <img src="/assets/monsters/squirrel_idle0.png" alt="squirrel" className="pixel-art absolute left-[64%] top-[44%] h-9 w-9 -scale-x-100" />
                  <img src="/assets/monsters/scarecrow_idle0.png" alt="scarecrow" className="pixel-art absolute left-[68%] top-[58%] h-15 w-15 -scale-x-100" />

                  {/* Speech Bubble */}
                  <div className="absolute left-[57%] top-[28%] border-2 border-[#3B2621] bg-[#F4E6CC] px-2.5 py-1 text-[#3B2621] shadow">
                    <div className="font-pixel-12 text-xs leading-snug">咸豆花配油条才叫绝配！</div>
                    <div className="font-pixel-8 text-[10px] text-[#7A5638]">Savory tofu wins!</div>
                  </div>

                  {/* Growing Vine */}
                  <div className="absolute bottom-[18%] right-[11%] flex flex-col items-center">
                    <img src="/assets/fx/vine_bloom.png" alt="bloom" className="pixel-art h-6 w-6" />
                    <img src="/assets/fx/vine_stem.png" alt="stem" className="pixel-art h-6 w-6" />
                    <img src="/assets/fx/vine_stem.png" alt="stem" className="pixel-art h-6 w-6" />
                    <img src="/assets/fx/vine_stem.png" alt="stem" className="pixel-art h-6 w-6" />
                  </div>

                  {/* HUD */}
                  <div className="absolute left-3 top-3 flex items-center gap-2 border-2 border-[#3B2621] bg-[#1F2A22]/90 px-2.5 py-1.5">
                    <img src="/assets/ui/icon_heart.png" alt="hp" className="pixel-art h-4 w-4" />
                    <img src="/assets/ui/icon_heart.png" alt="hp" className="pixel-art h-4 w-4" />
                    <img src="/assets/ui/icon_heart_empty.png" alt="hp" className="pixel-art h-4 w-4" />
                    <img src="/assets/ui/icon_coin.png" alt="coin" className="pixel-art ml-2 h-4 w-4" />
                    <span className="font-pixel-8 text-xs text-[#FFD166]">48</span>
                  </div>
                  <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 border-2 border-[#3B2621] bg-[#DFC9A4]/95 px-4 py-1.5 text-xs text-[#3B2621]">
                    <img src="/assets/ui/icon_mic.png" alt="mic" className="pixel-art h-4 w-4" />
                    <span>「我觉得甜豆花才是早餐的灵魂，咸的更像汤！」</span>
                  </div>
                  <div className="absolute bottom-3 right-3 flex gap-1.5">
                    {['/assets/ui/card_meteor.png', '/assets/ui/card_storm.png', '/assets/ui/card_frost.png'].map(
                      (c, i) => (
                        <div key={c} className="relative border-2 border-[#3B2621] bg-[#F4E6CC] p-1">
                          <img src={c} alt="card" className="pixel-art h-7 w-7" />
                          <span className="font-pixel-8 absolute -right-1 -top-1 bg-[#3B2621] px-1 text-[9px] text-[#FFD166]">
                            {i + 1}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[#FFD166]">
                样张 B：L4 云顶·杠精枭王 Boss 战（80×80 枭王 + 追问气泡 + 三层护盾 + 高空云海）
              </h2>
              <div className="flex justify-center overflow-x-auto border-2 border-[#5A3D30] bg-[#141A16] p-4">
                <div
                  className="relative overflow-hidden border-2 border-[#3B2621]"
                  style={{ width: LOGICAL_WIDTH * 1.5, height: LOGICAL_HEIGHT * 1.5 }}
                >
                  <img
                    src="/assets/bg/l4_cloud.png"
                    alt="L4 Cloudtop"
                    className="pixel-art absolute inset-0 h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-[#34506A]/20" />
                  <img src="/assets/fx/ult_rune_ring.png" alt="rune" className="pixel-art absolute left-[31%] top-[53%] h-18 w-18 opacity-85" />
                  <img src="/assets/heroes/acorn_knight_cast.png" alt="knight cast" className="pixel-art absolute left-[34%] top-[52%] h-12 w-12" />
                  <img src="/assets/monsters/owl_king_idle0.png" alt="owl king" className="pixel-art absolute left-[57%] top-[36%] h-30 w-30 -scale-x-100" />
                  <img src="/assets/fx/shield_ripple.png" alt="shield" className="pixel-art absolute left-[56%] top-[38%] h-30 w-30 opacity-65" />
                  <div className="absolute left-[49%] top-[18%] border-2 border-[#3B2621] bg-[#F4E6CC] px-3 py-1.5 text-[#3B2621] shadow">
                    <div className="font-pixel-12 text-xs leading-snug">你刚才说创造力在于选择，那 AI 不也在选吗？</div>
                    <div className="font-pixel-8 text-[10px] text-[#A8383E]">护盾 80/80 · 反驳关键词破盾</div>
                  </div>
                  <div className="absolute left-1/2 top-3 -translate-x-1/2 border-2 border-[#3B2621] bg-[#1F2A22]/90 px-4 py-1 text-center">
                    <div className="font-pixel-12 text-xs text-[#FFD166]">杠精枭王 · 云顶之战</div>
                    <div className="mt-1 h-2.5 w-56 border border-[#3B2621] bg-[#2A1A14]">
                      <div className="h-full w-2/3 bg-[#D9584E]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: FULL ASSET GALLERY */}
        {tab === 'assets' && (
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#FFD166]">
                全量正式资产画廊（共 {inventory.formalFiles.length} 张 PNG，含 9 把三阶进化武器与全套战斗特效）
              </h2>
              <div className="flex gap-2 text-xs">
                <button
                  onClick={() => setZoom(1)}
                  className={`cursor-pointer border px-2.5 py-1 ${
                    zoom === 1 ? 'border-[#FFD166] bg-[#3E2A20]' : 'border-[#5A3D30]'
                  }`}
                >
                  1× 原始像素
                </button>
                <button
                  onClick={() => setZoom(4)}
                  className={`cursor-pointer border px-2.5 py-1 ${
                    zoom === 4 ? 'border-[#FFD166] bg-[#3E2A20]' : 'border-[#5A3D30]'
                  }`}
                >
                  4× 放大检视
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {inventory.formalFiles.map((src) => {
                const name = src.replace('/assets/', '');
                const isBg = src.startsWith('/assets/bg/') && !src.includes('bark_tile');
                const isPortrait = src.startsWith('/assets/portraits/');
                const isBig =
                  src.includes('owl_king') ||
                  src.includes('light_halo') ||
                  src.includes('pillar_thunder');
                const isElite =
                  src.includes('scarecrow') ||
                  src.includes('root_golem') ||
                  src.includes('hornet_heckler');
                const effZoom = isPortrait
                  ? 0.6
                  : isBig
                    ? Math.min(zoom, 1.5)
                    : isElite
                      ? Math.min(zoom, 2.2)
                      : zoom;
                return (
                  <div
                    key={src}
                    className="flex flex-col items-center justify-between border border-[#5A3D30] bg-[#1F2A22] p-3"
                  >
                    <div className="flex min-h-[112px] items-center justify-center overflow-hidden">
                      <img
                        src={src}
                        alt={name}
                        className="pixel-art"
                        style={
                          isBg
                            ? { width: 160, height: 90 }
                            : {
                                transform: `scale(${effZoom})`,
                                transformOrigin: 'center',
                              }
                        }
                      />
                    </div>
                    <span className="mt-2 break-all text-center text-[10px] text-[#DFC9A4]">
                      {name}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 4: 61-COLOR FOREST PALETTE */}
        {tab === 'palette' && (
          <section className="space-y-6">
            <h2 className="text-sm font-bold text-[#FFD166]">
              61 色森林调色板（按色阶暗 → 亮，禁止 #000000）
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {Object.entries(FOREST_PALETTE_RAMPS).map(([rampName, colors]) => (
                <div key={rampName} className="border border-[#5A3D30] bg-[#1F2A22] p-3">
                  <div className="mb-2 text-xs font-bold uppercase text-[#DFC9A4]">
                    {rampName} ({colors.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {colors.map((hex) => (
                      <div key={hex} className="flex flex-col items-center">
                        <div className="h-7 w-10 border border-[#3B2621]" style={{ backgroundColor: hex }} />
                        <span className="font-pixel-8 mt-1 text-[9px] text-[#DFC9A4]">{hex}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 5: V1.1 ASSET SHOWCASE (18 Weapons, 13 Monsters, 3 Hero Portraits) */}
        {tab === 'v11' && (
          <section className="space-y-8">
            {/* Hero Bust Portraits */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#FFD166]">
                V1.1 英雄像素半身立绘（160×180 · 议题模式切层转场演出）
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {V11_PORTRAITS_SHOWCASE.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-4 border-2 border-[#5A3D30] p-4"
                    style={{ backgroundColor: p.band }}
                  >
                    <img
                      src={`/assets/portraits/${p.id}_portrait.png`}
                      alt={p.name}
                      width={160}
                      height={180}
                      className="pixel-art shrink-0 border border-[#3B2621] bg-[#141A16]/40"
                    />
                    <div className="space-y-2 text-xs">
                      <div className="font-bold text-[#FFD166]">{p.name}</div>
                      <div className="text-[#F4E6CC]">「{p.line}」</div>
                      <div className="text-[10px] text-[#DFC9A4]">160×180 · 61 色零违规</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 18 Bespoke Weapons */}
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-[#FFD166]">
                V1.1 全职业 18 把酷炫像素武器与专属打击动效
              </h2>
              {V11_WEAPONS_SHOWCASE.map((group) => (
                <div key={group.group} className="space-y-2">
                  <h3 className="text-xs font-bold" style={{ color: group.accent }}>
                    {group.group}
                  </h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {group.items.map((w) => (
                      <div
                        key={w.id}
                        className="flex flex-col items-center justify-between border border-[#5A3D30] bg-[#1F2A22] p-3"
                      >
                        <div className="flex h-20 items-center justify-center gap-4">
                          <img
                            src={`/assets/weapons/${w.id}.png`}
                            alt={w.name}
                            className="pixel-art"
                            style={{ transform: 'scale(2.5)', transformOrigin: 'center' }}
                          />
                        </div>
                        <div className="mt-1 flex h-12 items-center justify-center border-t border-[#3E2A20] pt-2">
                          <img
                            src={w.fx}
                            alt={`${w.name} FX`}
                            className="pixel-art max-h-11"
                          />
                        </div>
                        <div className="mt-2 text-center text-xs font-bold text-[#F4E6CC]">
                          {w.name}
                        </div>
                        <span
                          className="mt-1 border px-1.5 py-0.5 text-[10px]"
                          style={{
                            borderColor: RARITY_COLOR[w.rarity],
                            color: RARITY_COLOR[w.rarity],
                          }}
                        >
                          {w.rarity}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* 13 Monsters Ecological Lineup */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#FFD166]">
                V1.1 全 13 种生态怪物图鉴（4 种经典 + 9 种新增，全部含 5 帧动画）
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                {V11_MONSTERS_SHOWCASE.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col items-center justify-between border border-[#5A3D30] bg-[#1F2A22] p-3"
                  >
                    <div className="flex w-full items-center justify-between text-[10px]">
                      <span className="text-[#9BE0D8]">{m.layer}</span>
                      {m.isNew && (
                        <span className="border border-[#FFD166] bg-[#6B3320] px-1 text-[#FFF1B8]">
                          NEW
                        </span>
                      )}
                    </div>
                    <div className="my-2 flex h-20 items-center justify-center gap-3">
                      <img
                        src={`/assets/monsters/${m.id}_idle0.png`}
                        alt={m.name}
                        className="pixel-art"
                        style={{
                          transform: m.id === 'owl_king' ? 'scale(0.9)' : m.role.includes('40') ? 'scale(1.6)' : 'scale(2.5)',
                          transformOrigin: 'center',
                        }}
                      />
                      <img
                        src={`/assets/monsters/${m.id}_attack.png`}
                        alt={`${m.name} attack`}
                        className="pixel-art opacity-85"
                        style={{
                          transform: m.id === 'owl_king' ? 'scale(0.75)' : m.role.includes('40') ? 'scale(1.3)' : 'scale(2)',
                          transformOrigin: 'center',
                        }}
                      />
                    </div>
                    <div className="text-xs font-bold text-[#F4E6CC]">{m.name}</div>
                    <div className="text-[10px] text-[#DFC9A4]">{m.role}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
