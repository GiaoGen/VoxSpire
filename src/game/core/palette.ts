export interface PaletteRamp {
  readonly name: string;
  readonly colors: readonly string[];
}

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
} as const;

export type PaletteRampName = keyof typeof FOREST_PALETTE_RAMPS;

export const FOREST_PALETTE: readonly string[] = Object.values(
  FOREST_PALETTE_RAMPS
).flat();

export const OUTLINE_HEX = '#3B2621' as const;
export const SHADE_DARK_HEX = '#141A16' as const;
export const SHADE_MID_HEX = '#1F2A22' as const;
export const FLASH_HEX = '#FFF8E7' as const;

export function hexToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = hexToNumber(hex);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const PALETTE_SET: ReadonlySet<string> = new Set(
  FOREST_PALETTE.map((h) => h.toUpperCase())
);

/**
 * Layer atmosphere configuration for the World Tree (L0 - L5+).
 * Encodes the dense-forest darker baseline and per-stage luminance/hue progression.
 */
export interface LayerAtmosphereSpec {
  readonly id: string;
  readonly name: string;
  readonly nameZh: string;
  readonly overlayHex: string;
  readonly overlayAlpha: number;
  readonly tintLabel: string;
  readonly tintLabelZh: string;
  readonly darkenSteps: number;
  readonly description: string;
  readonly descriptionZh: string;
}

export const LAYER_ATMOSPHERES: readonly LayerAtmosphereSpec[] = [
  {
    id: 'l0_camp',
    name: 'L0 · Base Camp',
    nameZh: 'L0 · 树下营地',
    overlayHex: '#141A16',
    overlayAlpha: 0.35,
    tintLabel: 'Deep Twilight Forest + Warm Amber Campfire',
    tintLabelZh: '暮林深绿 + 暖琥珀篝火',
    darkenSteps: 1,
    description:
      'Ancient roots cradle the clearing while a warm central campfire lights the safe haven',
    descriptionZh: '密林古树根紧紧环抱营地，中央温暖营火照亮安全区',
  },
  {
    id: 'l1_roots',
    name: 'L1 · Root Echo Cavern',
    nameZh: 'L1 · 树根回声洞',
    overlayHex: '#141A16',
    overlayAlpha: 0.62,
    tintLabel: 'Dark Emerald Abyss + Glowing Mushrooms',
    tintLabelZh: '最暗幽绿深渊 + 发光蘑菇',
    darkenSteps: 2,
    description:
      'Tangled ancient roots enclose the cavern in deep twilight and heavy tension',
    descriptionZh: '粗壮盘根密不透风，极低环境亮度，强压迫感',
  },
  {
    id: 'l2_trunk',
    name: 'L2 · Trunk Vine Gallery',
    nameZh: 'L2 · 树干藤廊',
    overlayHex: '#1F2A22',
    overlayAlpha: 0.48,
    tintLabel: 'Cool Moss Green + Deep Bark Umber',
    tintLabelZh: '暗郁青苔冷绿 + 深褐树皮',
    darkenSteps: 1,
    description:
      'Massive trunks and hanging vines press close to the wooden walkway in shadowy ambush',
    descriptionZh: '粗壮树干与垂藤紧逼木栈道，幽深林间伏击氛围',
  },
  {
    id: 'l3_canopy',
    name: 'L3 · Canopy Leaf Sea',
    nameZh: 'L3 · 树冠叶海',
    overlayHex: '#1F2A22',
    overlayAlpha: 0.32,
    tintLabel: 'Deep Forest Green + Dappled Amber Shimmer',
    tintLabelZh: '深林墨绿 + 斑驳琥珀微光',
    darkenSteps: 1,
    description:
      'Layered dense canopy wraps around the duel deck with filtered sunlit embers',
    descriptionZh: '层叠浓密树冠紧紧包夹战斗木台，树荫低照度决斗感',
  },
  {
    id: 'l4_cloud',
    name: 'L4 · Cloudtop Showdown',
    nameZh: 'L4 · 云顶决战',
    overlayHex: '#34506A',
    overlayAlpha: 0.24,
    tintLabel: 'High-Altitude Cool Blue + Pale Mist',
    tintLabelZh: '高空冷蓝 + 苍白雾岚',
    darkenSteps: 0,
    description:
      'Above the treetops, ancient boughs and rolling clouds frame the sky arena',
    descriptionZh: '破出密林树梢，四周古树梢尖与翻涌云墙围成高空擂台',
  },
  {
    id: 'l5_dusk',
    name: 'L5+ · Cloudtop Dusk',
    nameZh: 'L5+ · 云上晚霞',
    overlayHex: '#4A3A6E',
    overlayAlpha: 0.22,
    tintLabel: 'Radiant Sunset Afterglow',
    tintLabelZh: '炽烈暮色晚霞',
    darkenSteps: 0,
    description: 'High-altitude dusk sunset palette swap variant',
    descriptionZh: '高空晚霞色板替换变体',
  },
  {
    id: 'l5_night',
    name: 'L5+ · Cloudtop Starlight',
    nameZh: 'L5+ · 云上星夜',
    overlayHex: '#2A2347',
    overlayAlpha: 0.28,
    tintLabel: 'Serene Starlit Indigo',
    tintLabelZh: '静谧星夜靛紫',
    darkenSteps: 0,
    description: 'High-altitude starlit night palette swap variant',
    descriptionZh: '高空星夜色板替换变体',
  },
  {
    id: 'l5_aurora',
    name: 'L5+ · Cloudtop Aurora',
    nameZh: 'L5+ · 云上极光',
    overlayHex: '#2D6B6E',
    overlayAlpha: 0.22,
    tintLabel: 'Iridescent Aurora Teal-Violet',
    tintLabelZh: '幻彩极光青紫',
    darkenSteps: 0,
    description: 'High-altitude aurora palette swap variant',
    descriptionZh: '高空极光色板替换变体',
  },
] as const;
