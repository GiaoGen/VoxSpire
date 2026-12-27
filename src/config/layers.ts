import type { LayerConfig, Vec2 } from '@/game/core/types';

/**
 * L0 · 树下营地 (640×360 cozy campfire clearing beneath the World Tree for Tutorial).
 */
export const L0_CAMP_LAYER: LayerConfig = {
  id: 'l0_camp',
  name: 'L0 · 树下营地',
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
  vineAnchor: {
    baseX: 520,
    baseY: 258,
    segments: 5,
  },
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
export const L1_ROOTS_LAYER: LayerConfig = {
  id: 'l1_roots',
  name: 'L1 · 树根回声洞',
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
  vineAnchor: {
    baseX: 548,
    baseY: 252,
    segments: 8,
  },
  lightPoints: [
    { x: 142, y: 118, radius: 44, colorHex: '#9BE0D8', alpha: 0.34 },
    { x: 498, y: 118, radius: 44, colorHex: '#9BE0D8', alpha: 0.34 },
    { x: 126, y: 268, radius: 40, colorHex: '#4FAFAE', alpha: 0.3 },
    { x: 514, y: 268, radius: 40, colorHex: '#4FAFAE', alpha: 0.3 },
  ],
  ambientParticles: 'spores',
  monsterWeights: {
    parrot: 0.78,
    squirrel: 0.22,
  },
};

/**
 * L2 · 树干藤廊 (640×360 wooden trunk walkways, vine bridges, and treehouse stairs).
 */
export const L2_TRUNK_LAYER: LayerConfig = {
  id: 'l2_trunk',
  name: 'L2 · 树干藤廊',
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
  vineAnchor: {
    baseX: 526,
    baseY: 256,
    segments: 8,
  },
  lightPoints: [
    { x: 164, y: 116, radius: 48, colorHex: '#FFD166', alpha: 0.34 },
    { x: 476, y: 116, radius: 48, colorHex: '#FFD166', alpha: 0.34 },
    { x: 320, y: 104, radius: 44, colorHex: '#F5A84A', alpha: 0.28 },
  ],
  ambientParticles: 'bark_fireflies',
  monsterWeights: {
    parrot: 0.55,
    squirrel: 0.45,
  },
};

/**
 * L3 · 树冠叶海 (640×360 octagonal wooden duel deck inside dense forest canopy).
 */
export const L3_CANOPY_LAYER: LayerConfig = {
  id: 'l3_canopy',
  name: 'L3 · 树冠叶海',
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
  vineAnchor: {
    baseX: 526,
    baseY: 256,
    segments: 7,
  },
  lightPoints: [
    { x: 193, y: 93, radius: 52, colorHex: '#FFD166', alpha: 0.32 },
    { x: 448, y: 93, radius: 52, colorHex: '#FFD166', alpha: 0.32 },
  ],
  ambientParticles: 'leaves_fireflies',
  monsterWeights: {
    parrot: 0.42,
    squirrel: 0.58,
  },
};

/**
 * L4 · 云顶决战 (640×360 treetop wooden arena above the sea of clouds).
 */
export const L4_CLOUD_LAYER: LayerConfig = {
  id: 'l4_cloud',
  name: 'L4 · 云顶决战',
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
  vineAnchor: {
    baseX: 504,
    baseY: 244,
    segments: 8,
  },
  lightPoints: [
    { x: 212, y: 110, radius: 52, colorHex: '#FFF1B8', alpha: 0.3 },
    { x: 428, y: 110, radius: 52, colorHex: '#FFF1B8', alpha: 0.3 },
  ],
  ambientParticles: 'wind_clouds',
  monsterWeights: {
    parrot: 0.4,
    squirrel: 0.6,
  },
};

const L5_SKY_VARIANTS = [
  {
    id: 'l5_dusk',
    suffix: '云上晚霞',
    bgTextureKey: 'bg/l5_dusk',
    overlayHex: '#4A3A6E',
    overlayAlpha: 0.22,
  },
  {
    id: 'l5_night',
    suffix: '云上星夜',
    bgTextureKey: 'bg/l5_night',
    overlayHex: '#2A2347',
    overlayAlpha: 0.28,
  },
  {
    id: 'l5_aurora',
    suffix: '云上极光',
    bgTextureKey: 'bg/l5_aurora',
    overlayHex: '#2D6B6E',
    overlayAlpha: 0.22,
  },
] as const;

/**
 * Returns the LayerConfig for any 1-indexed World Tree floor.
 * Floors 1-4 map to L1-L4; floors 5+ cycle L4 geometry across dusk/night/aurora skies.
 */
export function getLayerConfigForFloor(floor: number): LayerConfig {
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
