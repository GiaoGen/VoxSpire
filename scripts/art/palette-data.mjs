/**
 * Shared 61-color forest palette data and color utilities for scripts/art/ and scripts/gen-assets.mjs.
 * Must stay 100% identical to src/game/core/palette.ts.
 */

export const FOREST_PALETTE_RAMPS = {
  umber: ['#2A1A14', '#3B2621', '#5A3D30'],
  shade: ['#141A16', '#1F2A22'],
  bark: ['#3E2A20', '#563A2B', '#6E4B36', '#8A6244', '#A87F5A'],
  leaf: ['#1E3A2A', '#2C5234', '#3F6E3A', '#5C8C3E', '#86AE4C', '#B5CF6A'],
  moss: ['#4A5A30', '#66783A'],
  blossom: ['#B8506A', '#E07A8E', '#F7B3BE'],
  glow: ['#E07A3A', '#F5A84A', '#FFD166', '#FFF1B8'],
  sky: ['#34506A', '#5F94B8', '#A9D8EC', '#E4F6FA'],
  dusk: ['#2A2347', '#4A3A6E', '#7A5A8E'],
  parchment: ['#7A5638', '#B8946A', '#DFC9A4', '#F4E6CC'],
  skin: ['#7A4B3A', '#B87A5C', '#E8B48E', '#F7D6B5'],
  knight: ['#2C4466', '#4F81BD', '#93BCE6'],
  mage: ['#4E3366', '#8E62AE', '#C9A2E0'],
  rust: ['#6B3320', '#B25A2E', '#E39256'],
  teal: ['#2D6B6E', '#4FAFAE', '#9BE0D8'],
  straw: ['#7A5A2A', '#C2973F', '#E8C877'],
  crimson: ['#6A2430', '#A8383E', '#D9584E', '#F08A6E'],
  light: ['#CFC4AE', '#FFF8E7'],
};

export const FOREST_PALETTE = Object.values(FOREST_PALETTE_RAMPS).flat();

export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export const PALETTE_RGB = FOREST_PALETTE.map(hexToRgb);
export const PALETTE_INDEX_BY_HEX = new Map(
  FOREST_PALETTE.map((h, i) => [h.toUpperCase(), i])
);
export const OUTLINE_IDX = PALETTE_INDEX_BY_HEX.get('#3B2621');
export const FLASH_IDX = PALETTE_INDEX_BY_HEX.get('#FFF8E7');
export const CRIMSON_HIT_IDX = PALETTE_INDEX_BY_HEX.get('#D9584E');

// Weighted perceptual RGB distance (red 2, green 4, blue 3)
export function snapRgbToPaletteIndex(r, g, b) {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < PALETTE_RGB.length; i++) {
    const [pr, pg, pb] = PALETTE_RGB[i];
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Step-down map for darkening background layers while staying strictly in palette.
 * Keeps bright emissive accents (firefly glow / mushrooms) slightly controlled without killing them.
 */
const DARKEN_RAMPS = [
  ['#141A16', '#1F2A22'],
  ['#2A1A14', '#3B2621', '#5A3D30'],
  ['#2A1A14', '#3E2A20', '#563A2B', '#6E4B36', '#8A6244', '#A87F5A'],
  ['#141A16', '#1E3A2A', '#2C5234', '#3F6E3A', '#5C8C3E', '#86AE4C', '#B5CF6A'],
  ['#1E3A2A', '#4A5A30', '#66783A'],
  ['#563A2B', '#7A5638', '#B8946A', '#DFC9A4', '#F4E6CC'],
  ['#34506A', '#5F94B8', '#A9D8EC', '#E4F6FA'],
  ['#6B3320', '#B25A2E', '#E39256'],
  ['#7A5A2A', '#C2973F', '#E8C877'],
  ['#6A2430', '#A8383E', '#D9584E', '#F08A6E'],
  ['#7A5638', '#CFC4AE', '#FFF8E7'],
];

const DARKEN_ONE_STEP = new Map();
for (const ramp of DARKEN_RAMPS) {
  for (let i = 1; i < ramp.length; i++) {
    const fromIdx = PALETTE_INDEX_BY_HEX.get(ramp[i]);
    const toIdx = PALETTE_INDEX_BY_HEX.get(ramp[i - 1]);
    if (fromIdx !== undefined && toIdx !== undefined && !DARKEN_ONE_STEP.has(fromIdx)) {
      DARKEN_ONE_STEP.set(fromIdx, toIdx);
    }
  }
}

export function darkenPaletteIndex(idx, steps = 1) {
  let cur = idx;
  for (let s = 0; s < steps; s++) {
    cur = DARKEN_ONE_STEP.get(cur) ?? cur;
  }
  return cur;
}

/**
 * Palette-swap maps for L5+ sky variations (applied to L4 cloud arena).
 */
export const L5_SWAP_MAPS = {
  l5_dusk: {
    '#E4F6FA': '#FFF1B8',
    '#A9D8EC': '#F08A6E',
    '#5F94B8': '#B8506A',
    '#34506A': '#4A3A6E',
    '#CFC4AE': '#E07A8E',
    '#FFF8E7': '#FFF1B8',
  },
  l5_night: {
    '#E4F6FA': '#C9A2E0',
    '#A9D8EC': '#7A5A8E',
    '#5F94B8': '#4A3A6E',
    '#34506A': '#2A2347',
    '#CFC4AE': '#7A5A8E',
    '#FFF8E7': '#E4F6FA',
  },
  l5_aurora: {
    '#E4F6FA': '#9BE0D8',
    '#A9D8EC': '#4FAFAE',
    '#5F94B8': '#2D6B6E',
    '#34506A': '#2A2347',
    '#CFC4AE': '#8E62AE',
    '#FFF8E7': '#9BE0D8',
  },
};
