import type { LayerConfig, Vec2 } from '@/game/core/types';
import type { LocaleId } from '@/locales/types';

export interface LocalizedLayerConfig extends LayerConfig {
  readonly nameEn: string;
}

/**
 * L0 · 树下营地 (640×360 cozy campfire clearing beneath the World Tree for Tutorial).
 */
export const L0_CAMP_LAYER: LocalizedLayerConfig = {
  id: 'l0_camp',
  name: 'L0 · 树下营地',
  nameEn: 'L0 · Base Camp',
  bgTextureKey: 'bg/l0_camp',
  overlayHex: '#141A16',
  overlayAlpha: 0.35,
  walkPolygon: [
    { x: 186, y: 150 },
    { x: 454, y: 150 },
    { x: 532, y: 212 },
    { x: 516, y: 284 },
    { x: 424, y: 310 },
    { x: 216, y: 310 },
    { x: 124, y: 284 },
    { x: 108, y: 212 },
  ],
  spawnPoints: [
    { x: 104, y: 178 },
    { x: 536, y: 178 },
    { x: 94, y: 252 },
    { x: 546, y: 252 },
    { x: 320, y: 326 },
  ],
  lightPoints: [
    { x: 312, y: 128, radius: 84, colorHex: '#F5A84A', alpha: 0.44 },
  ],
  ambientParticles: 'leaves_fireflies',
  monsterWeights: {
    parrot: 1,
  },
};

/**
 * L1 · 树根回声洞 (640×360 underground root cavern with glowing mushrooms).
 */
export const L1_ROOTS_LAYER: LocalizedLayerConfig = {
  id: 'l1_roots',
  name: 'L1 · 树根回声洞',
  nameEn: 'L1 · Echoing Roots',
  bgTextureKey: 'bg/l1_roots',
  overlayHex: '#141A16',
  overlayAlpha: 0.62,
  walkPolygon: [
    { x: 210, y: 96 },
    { x: 430, y: 96 },
    { x: 535, y: 152 },
    { x: 545, y: 236 },
    { x: 445, y: 296 },
    { x: 195, y: 296 },
    { x: 98, y: 236 },
    { x: 108, y: 152 },
  ],
  spawnPoints: [
    { x: 76, y: 142 },
    { x: 320, y: 74 },
    { x: 564, y: 142 },
    { x: 70, y: 248 },
    { x: 572, y: 248 },
    { x: 320, y: 318 },
  ],
  lightPoints: [
    { x: 142, y: 118, radius: 44, colorHex: '#9BE0D8', alpha: 0.34 },
    { x: 498, y: 118, radius: 44, colorHex: '#9BE0D8', alpha: 0.34 },
    { x: 126, y: 268, radius: 40, colorHex: '#4FAFAE', alpha: 0.3 },
    { x: 514, y: 268, radius: 40, colorHex: '#4FAFAE', alpha: 0.3 },
  ],
  ambientParticles: 'spores',
  monsterWeights: {
    parrot: 0.4,
    mushroom_goblin: 0.35,
    mole_nitpicker: 0.25,
  },
  topicEliteKind: 'root_golem',
};

/**
 * L2 · 树干藤廊 (640×360 wooden trunk walkways, vine bridges, and treehouse stairs).
 */
export const L2_TRUNK_LAYER: LocalizedLayerConfig = {
  id: 'l2_trunk',
  name: 'L2 · 树干藤廊',
  nameEn: 'L2 · Vine Corridor',
  bgTextureKey: 'bg/l2_trunk',
  overlayHex: '#1F2A22',
  overlayAlpha: 0.48,
  walkPolygon: [
    { x: 214, y: 126 },
    { x: 426, y: 126 },
    { x: 508, y: 170 },
    { x: 508, y: 232 },
    { x: 436, y: 292 },
    { x: 204, y: 292 },
    { x: 132, y: 232 },
    { x: 132, y: 170 },
  ],
  spawnPoints: [
    { x: 102, y: 162 },
    { x: 320, y: 98 },
    { x: 538, y: 162 },
    { x: 104, y: 254 },
    { x: 536, y: 254 },
  ],
  lightPoints: [
    { x: 164, y: 116, radius: 48, colorHex: '#FFD166', alpha: 0.34 },
    { x: 476, y: 116, radius: 48, colorHex: '#FFD166', alpha: 0.34 },
    { x: 320, y: 104, radius: 44, colorHex: '#F5A84A', alpha: 0.28 },
  ],
  ambientParticles: 'bark_fireflies',
  monsterWeights: {
    squirrel: 0.4,
    thorn_beetle: 0.32,
    vine_bat: 0.28,
  },
  topicEliteKind: 'scarecrow',
};

/**
 * L3 · 树冠叶海 (640×360 octagonal wooden duel deck inside dense forest canopy).
 */
export const L3_CANOPY_LAYER: LocalizedLayerConfig = {
  id: 'l3_canopy',
  name: 'L3 · 树冠叶海',
  nameEn: 'L3 · Canopy Deck',
  bgTextureKey: 'bg/l3_canopy',
  overlayHex: '#1F2A22',
  overlayAlpha: 0.32,
  walkPolygon: [
    { x: 252, y: 124 },
    { x: 388, y: 124 },
    { x: 476, y: 170 },
    { x: 482, y: 226 },
    { x: 394, y: 280 },
    { x: 246, y: 280 },
    { x: 158, y: 226 },
    { x: 164, y: 170 },
  ],
  spawnPoints: [
    { x: 120, y: 152 },
    { x: 320, y: 96 },
    { x: 520, y: 152 },
    { x: 116, y: 246 },
    { x: 524, y: 246 },
    { x: 320, y: 318 },
  ],
  lightPoints: [
    { x: 193, y: 93, radius: 52, colorHex: '#FFD166', alpha: 0.32 },
    { x: 448, y: 93, radius: 52, colorHex: '#FFD166', alpha: 0.32 },
  ],
  ambientParticles: 'leaves_fireflies',
  monsterWeights: {
    pollen_wisp: 0.48,
    chameleon_sophist: 0.52,
  },
  topicEliteKind: 'hornet_heckler',
};

/**
 * L4 · 云顶决战 (640×360 treetop wooden arena above the sea of clouds).
 */
export const L4_CLOUD_LAYER: LocalizedLayerConfig = {
  id: 'l4_cloud',
  name: 'L4 · 云顶决战',
  nameEn: 'L4 · Cloudtop Duel',
  bgTextureKey: 'bg/l4_cloud',
  overlayHex: '#A9D8EC',
  overlayAlpha: 0.28,
  isCloudMist: true,
  walkPolygon: [
    { x: 268, y: 106 },
    { x: 372, y: 106 },
    { x: 468, y: 152 },
    { x: 482, y: 212 },
    { x: 402, y: 270 },
    { x: 238, y: 270 },
    { x: 158, y: 212 },
    { x: 172, y: 152 },
  ],
  spawnPoints: [
    { x: 132, y: 146 },
    { x: 320, y: 82 },
    { x: 508, y: 146 },
    { x: 126, y: 238 },
    { x: 514, y: 238 },
  ],
  lightPoints: [
    { x: 212, y: 110, radius: 52, colorHex: '#FFF1B8', alpha: 0.3 },
    { x: 428, y: 110, radius: 52, colorHex: '#FFF1B8', alpha: 0.3 },
  ],
  ambientParticles: 'wind_clouds',
  monsterWeights: {
    cloud_crow: 1.0,
  },
  topicEliteKind: 'hornet_heckler',
};

const L5_SKY_VARIANTS = [
  {
    id: 'l5_dusk',
    suffix: '云上晚霞',
    suffixEn: 'Cloudtop Dusk',
    bgTextureKey: 'bg/l5_dusk',
    overlayHex: '#4A3A6E',
    overlayAlpha: 0.22,
  },
  {
    id: 'l5_night',
    suffix: '云上星夜',
    suffixEn: 'Starlit Sky',
    bgTextureKey: 'bg/l5_night',
    overlayHex: '#2A2347',
    overlayAlpha: 0.28,
  },
  {
    id: 'l5_aurora',
    suffix: '云上极光',
    suffixEn: 'Cloudtop Aurora',
    bgTextureKey: 'bg/l5_aurora',
    overlayHex: '#2D6B6E',
    overlayAlpha: 0.22,
  },
] as const;

export interface SelectableMapSpec {
  readonly id: string;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly tagZh: string;
  readonly tagEn: string;
  readonly ecologyDescZh: string;
  readonly ecologyDescEn: string;
  readonly thumbPath: string;
  readonly config: LocalizedLayerConfig;
}

export const L5_DUSK_LAYER: LocalizedLayerConfig = {
  ...L4_CLOUD_LAYER,
  id: 'l5_dusk',
  name: '云上晚霞',
  nameEn: 'Cloudtop Dusk',
  bgTextureKey: 'bg/l5_dusk',
  overlayHex: '#4A3A6E',
  overlayAlpha: 0.22,
  ambientParticles: 'stars',
  isCloudMist: false,
};

export const L5_AURORA_LAYER: LocalizedLayerConfig = {
  ...L4_CLOUD_LAYER,
  id: 'l5_aurora',
  name: '云上极光',
  nameEn: 'Cloudtop Aurora',
  bgTextureKey: 'bg/l5_aurora',
  overlayHex: '#2D6B6E',
  overlayAlpha: 0.22,
  ambientParticles: 'stars',
  isCloudMist: false,
};

/**
 * V1.3 Biome 1 · 荆棘虫巢 (Thorn Hive — Swarm / Stinger / Acid Pool ecology).
 * Reuses bg/l2_trunk with top walkPolygon raised to y=114 (376x158px net arena above HUD).
 */
export const THORN_HIVE_LAYER: LocalizedLayerConfig = {
  id: 'thorn_hive',
  name: '荆棘虫巢',
  nameEn: 'Thorn Hive',
  bgTextureKey: 'bg/l2_trunk',
  overlayHex: '#1F2A22',
  overlayAlpha: 0.34,
  walkPolygon: [
    { x: 214, y: 114 },
    { x: 426, y: 114 },
    { x: 508, y: 162 },
    { x: 508, y: 232 },
    { x: 436, y: 292 },
    { x: 204, y: 292 },
    { x: 132, y: 232 },
    { x: 132, y: 162 },
  ],
  spawnPoints: [
    { x: 102, y: 158 },
    { x: 320, y: 92 },
    { x: 538, y: 158 },
    { x: 104, y: 254 },
    { x: 536, y: 254 },
  ],
  lightPoints: [
    { x: 164, y: 112, radius: 52, colorHex: '#FFD166', alpha: 0.36 },
    { x: 476, y: 112, radius: 52, colorHex: '#FFD166', alpha: 0.36 },
    { x: 320, y: 100, radius: 46, colorHex: '#F5A84A', alpha: 0.3 },
  ],
  ambientParticles: 'bark_fireflies',
  biomeId: 'thorn_hive',
  biomeCoinMult: 1.15,
  biomeEnemySpeedMult: 1.08,
  biomeRoster: {
    early: ['thorn_beetle', 'sting_wasp'],
    mid: ['thorn_beetle', 'sting_wasp', 'thorn_spider'],
    late: ['thorn_beetle', 'sting_wasp', 'thorn_spider', 'acid_grub'],
    elites: ['hornet_heckler', 'brood_mantis'],
    bossKind: 'hive_queen',
    bossSummonKind: 'sting_wasp',
    treasureKind: 'golden_scarab',
  },
  monsterWeights: {
    thorn_beetle: 0.3,
    sting_wasp: 0.28,
    thorn_spider: 0.24,
    acid_grub: 0.18,
  },
  topicEliteKind: 'hornet_heckler',
};

/**
 * V1.3 Biome 2 · 幽菌回声窟 (Spore Cavern — Underground bioluminescent ring/beam ecology).
 * Reuses bg/l1_roots with brighter overlayAlpha 0.44 for crisp projectile readability.
 */
export const SPORE_CAVERN_LAYER: LocalizedLayerConfig = {
  id: 'spore_cavern',
  name: '幽菌回声窟',
  nameEn: 'Spore Cavern',
  bgTextureKey: 'bg/l1_roots',
  overlayHex: '#141A16',
  overlayAlpha: 0.44,
  walkPolygon: L1_ROOTS_LAYER.walkPolygon,
  spawnPoints: L1_ROOTS_LAYER.spawnPoints,
  lightPoints: [
    { x: 142, y: 118, radius: 48, colorHex: '#9BE0D8', alpha: 0.38 },
    { x: 498, y: 118, radius: 48, colorHex: '#9BE0D8', alpha: 0.38 },
    { x: 126, y: 268, radius: 44, colorHex: '#4FAFAE', alpha: 0.34 },
    { x: 514, y: 268, radius: 44, colorHex: '#4FAFAE', alpha: 0.34 },
  ],
  ambientParticles: 'spores',
  biomeId: 'spore_cavern',
  biomeCritBonus: 0.08,
  biomeRoster: {
    early: ['mole_nitpicker', 'mushroom_goblin'],
    mid: ['mole_nitpicker', 'mushroom_goblin', 'vine_bat'],
    late: ['mole_nitpicker', 'mushroom_goblin', 'vine_bat', 'glow_mycelium'],
    elites: ['root_golem', 'spore_effigy'],
    bossKind: 'mycelium_matriarch',
    bossSummonKind: 'vine_bat',
    treasureKind: 'golden_truffle',
  },
  monsterWeights: {
    mole_nitpicker: 0.26,
    mushroom_goblin: 0.28,
    vine_bat: 0.26,
    glow_mycelium: 0.2,
  },
  topicEliteKind: 'root_golem',
};

/**
 * V1.3 Biome 3 · 云顶风巢 (Cloudtop Aerie — High-altitude avian / gale / lightning ecology).
 * Reuses bg/l4_cloud with crisp sky-blue overlayAlpha 0.20.
 */
export const CLOUDTOP_AERIE_LAYER: LocalizedLayerConfig = {
  id: 'cloudtop_aerie',
  name: '云顶风巢',
  nameEn: 'Cloudtop Aerie',
  bgTextureKey: 'bg/l4_cloud',
  overlayHex: '#34506A',
  overlayAlpha: 0.2,
  walkPolygon: L4_CLOUD_LAYER.walkPolygon,
  spawnPoints: L4_CLOUD_LAYER.spawnPoints,
  lightPoints: L4_CLOUD_LAYER.lightPoints,
  ambientParticles: 'wind_clouds',
  biomeId: 'cloudtop_aerie',
  biomeMoveSpeedMult: 1.1,
  biomeRoster: {
    early: ['parrot', 'pollen_wisp'],
    mid: ['parrot', 'pollen_wisp', 'cloud_crow'],
    late: ['parrot', 'pollen_wisp', 'cloud_crow', 'gale_falcon'],
    elites: ['sky_griffin', 'storm_owl_guard'],
    bossKind: 'owl_king',
    bossSummonKind: 'cloud_crow',
    treasureKind: 'golden_parrot',
  },
  monsterWeights: {
    parrot: 0.28,
    pollen_wisp: 0.28,
    cloud_crow: 0.24,
    gale_falcon: 0.2,
  },
  topicEliteKind: 'sky_griffin',
  isCloudMist: false,
};

/**
 * V1.3 Selectable 3 distinct biome battle maps (zero monster overlap between biomes).
 */
export const SELECTABLE_MAPS: readonly SelectableMapSpec[] = [
  {
    id: 'thorn_hive',
    nameZh: '荆棘虫巢',
    nameEn: 'Thorn Hive',
    tagZh: '虫群 · 掉金+15%',
    tagEn: 'Swarm · +15% Gold',
    ecologyDescZh:
      '硬壳甲虫、毒针飞蜂、织网毒蛛与酸液虫蜂拥突袭，高密针弹与毒潭压迫；怪速 +8%、掉金 +15%，首领「荆棘蜂后」。',
    ecologyDescEn:
      'Armored beetles, sting wasps, web spiders & acid grubs swarm fast. Enemy Spd +8%, Gold +15%. Boss: Hive Queen.',
    thumbPath: '/assets/bg/l2_trunk.png',
    config: THORN_HIVE_LAYER,
  },
  {
    id: 'spore_cavern',
    nameZh: '幽菌回声窟',
    nameEn: 'Spore Cavern',
    tagZh: '幽菌 · 暴击+8%',
    tagEn: 'Fungi · +8% Crit',
    ecologyDescZh:
      '地下荧光盘根洞窟，毒菇环弹、垂藤蝠声波、幽光分裂菌与射线稻草魇交织；英雄暴击 +8%，首领「古菌菌母」。',
    ecologyDescEn:
      'Bioluminescent root cavern packed with spore rings, echo bats & beam effigies. Hero Crit +8%. Boss: Mycelium Matriarch.',
    thumbPath: '/assets/bg/l1_roots.png',
    config: SPORE_CAVERN_LAYER,
  },
  {
    id: 'cloudtop_aerie',
    nameZh: '云顶风巢',
    nameEn: 'Cloudtop Aerie',
    tagZh: '羽灵 · 移速+10%',
    tagEn: 'Sky · +10% Spd',
    ecologyDescZh:
      '高空云海八角擂台，羽刃连射、乘风絮灵点射、唤雷风雀落雷与苍穹剑雕俯冲齐发；英雄移速 +10%，首领「杠精枭王」。',
    ecologyDescEn:
      'High-altitude sky arena of feather volleys, lightning falcons & diving griffins. Hero Spd +10%. Boss: Owl King, Lord of Nitpicks.',
    thumbPath: '/assets/bg/l4_cloud.png',
    config: CLOUDTOP_AERIE_LAYER,
  },
] as const;

export const DEFAULT_MAP_ID = 'thorn_hive';

const LEGACY_MAP_REDIRECT: Readonly<Record<string, LocalizedLayerConfig>> = {
  l2_trunk: THORN_HIVE_LAYER,
  l3_canopy: THORN_HIVE_LAYER,
  l1_roots: SPORE_CAVERN_LAYER,
  l4_cloud: CLOUDTOP_AERIE_LAYER,
  l5_dusk: CLOUDTOP_AERIE_LAYER,
  l5_night: CLOUDTOP_AERIE_LAYER,
  l5_aurora: CLOUDTOP_AERIE_LAYER,
  l0_camp: L0_CAMP_LAYER,
};

export function getLayerConfigById(mapId?: string | null): LocalizedLayerConfig {
  if (mapId) {
    const found = SELECTABLE_MAPS.find((m) => m.id === mapId);
    if (found) return found.config;
    const mapped = LEGACY_MAP_REDIRECT[mapId];
    if (mapped) return mapped;
    if (mapId.startsWith('l5_')) return CLOUDTOP_AERIE_LAYER;
  }
  return THORN_HIVE_LAYER;
}

/**
 * Returns the localized display name for any layer config.
 */
export function getLayerName(
  layer: LayerConfig | LocalizedLayerConfig,
  locale: LocaleId
): string {
  if (locale === 'zh-CN') return layer.name;
  if ('nameEn' in layer && typeof layer.nameEn === 'string' && layer.nameEn) {
    return layer.nameEn;
  }
  return layer.name;
}

/**
 * Returns the LayerConfig for any 1-indexed World Tree floor.
 * Floors 1-4 map to L1-L4; floors 5+ cycle L4 geometry across dusk/night/aurora skies.
 */
export function getLayerConfigForFloor(floor: number): LocalizedLayerConfig {
  const f = Math.max(1, Math.floor(floor));
  if (f === 1) return L1_ROOTS_LAYER;
  if (f === 2) return L2_TRUNK_LAYER;
  if (f === 3) return L3_CANOPY_LAYER;
  if (f === 4) return L4_CLOUD_LAYER;

  const variant = L5_SKY_VARIANTS[(f - 5) % L5_SKY_VARIANTS.length];
  return {
    ...L4_CLOUD_LAYER,
    id: variant.id,
    name: `L${f} · ${variant.suffix}`,
    nameEn: `L${f} · ${variant.suffixEn}`,
    bgTextureKey: variant.bgTextureKey,
    overlayHex: variant.overlayHex,
    overlayAlpha: variant.overlayAlpha,
    ambientParticles: 'stars',
    isCloudMist: true,
  };
}

const EPSILON = 1e-6;

function distSqToSegment(p: Vec2, a: Vec2, b: Vec2): { distSq: number; closest: Vec2 } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPSILON) {
    const ox = p.x - a.x;
    const oy = p.y - a.y;
    return { distSq: ox * ox + oy * oy, closest: { x: a.x, y: a.y } };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  const ox = p.x - cx;
  const oy = p.y - cy;
  return { distSq: ox * ox + oy * oy, closest: { x: cx, y: cy } };
}

function signedDoubleArea(poly: readonly Vec2[]): number {
  let area2 = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2;
}

/**
 * Computes the geometric centroid of a simple polygon.
 */
export function polygonCenter(poly: readonly Vec2[]): Vec2 {
  const n = poly.length;
  if (n === 0) return { x: 0, y: 0 };
  if (n < 3) {
    let sx = 0;
    let sy = 0;
    for (const v of poly) {
      sx += v.x;
      sy += v.y;
    }
    return { x: sx / n, y: sy / n };
  }

  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }

  if (Math.abs(area2) <= EPSILON) {
    let sx = 0;
    let sy = 0;
    for (const v of poly) {
      sx += v.x;
      sy += v.y;
    }
    return { x: sx / n, y: sy / n };
  }

  return {
    x: cx / (3 * area2),
    y: cy / (3 * area2),
  };
}

/**
 * Returns true if point `p` lies inside or on the boundary of `poly`.
 */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  const n = poly.length;
  if (n < 3) return false;

  // Treat points on the boundary as inside
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if (distSqToSegment(p, a, b).distSq <= EPSILON) {
      return true;
    }
  }

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersects =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Builds an inset polygon by shifting each edge inward along its unit normal
 * by `margin`. Returns null if the margin collapses the polygon.
 */
function buildInsetPolygon(poly: readonly Vec2[], margin: number): Vec2[] | null {
  const n = poly.length;
  if (n < 3 || margin <= 0) return null;

  const area2 = signedDoubleArea(poly);
  if (Math.abs(area2) <= EPSILON) return null;
  const windingSign = area2 > 0 ? 1 : -1;

  // Compute offset line (point + direction) for each edge
  const lines: Array<{ px: number; py: number; dx: number; dy: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey);
    if (len <= EPSILON) return null;
    // Inward normal for screen-space CW (area2 > 0) is (-ey, ex) / len
    const nx = (-ey / len) * windingSign;
    const ny = (ex / len) * windingSign;
    lines.push({
      px: a.x + nx * margin,
      py: a.y + ny * margin,
      dx: ex / len,
      dy: ey / len,
    });
  }

  const inset: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const curr = lines[i];
    const denom = prev.dx * curr.dy - prev.dy * curr.dx;
    if (Math.abs(denom) <= EPSILON) {
      inset.push({ x: curr.px, y: curr.py });
      continue;
    }
    const rx = curr.px - prev.px;
    const ry = curr.py - prev.py;
    const t = (rx * curr.dy - ry * curr.dx) / denom;
    inset.push({
      x: prev.px + prev.dx * t,
      y: prev.py + prev.dy * t,
    });
  }

  // Reject collapsed/inverted inset polygons
  const insetArea2 = signedDoubleArea(inset);
  if (insetArea2 * area2 <= EPSILON) return null;
  for (const v of inset) {
    if (!pointInPolygon(v, poly)) return null;
  }
  return inset;
}

/**
 * Clamps point `p` to stay inside `poly` (optionally inset by `margin` pixels).
 * Projects exterior points smoothly onto the closest polygon edge.
 */
export function clampPointToPolygon(
  p: Vec2,
  poly: readonly Vec2[],
  margin = 0
): Vec2 {
  if (poly.length < 3) return { x: p.x, y: p.y };

  let target: readonly Vec2[] = poly;
  if (margin > 0) {
    const inset = buildInsetPolygon(poly, margin);
    if (!inset) {
      return polygonCenter(poly);
    }
    target = inset;
  }

  if (pointInPolygon(p, target)) {
    return { x: p.x, y: p.y };
  }

  let bestDistSq = Infinity;
  let bestPoint: Vec2 = polygonCenter(target);
  const n = target.length;
  for (let i = 0; i < n; i++) {
    const res = distSqToSegment(p, target[i], target[(i + 1) % n]);
    if (res.distSq < bestDistSq) {
      bestDistSq = res.distSq;
      bestPoint = res.closest;
    }
  }
  return bestPoint;
}
