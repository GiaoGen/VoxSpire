import { HERO_CONFIGS } from '@/config/characters';
import { WOW_REWARD_MAP } from '@/config/cards';
import { computeMetaCoinsReward } from '@/config/progression';
import { getStarterWeaponId, getWeaponDef } from '@/config/weapons';
import type {
  LeaderboardHighlight,
  RunResultPayload,
  SummaryApiResponse,
  WeaponId,
  WowHighlightItem,
} from '@/game/core/types';
import { pickL, t, type LocaleId } from '@/locales/i18n';
import { getWeaponTierForLevel } from '@/store/useMetaStore';

export interface PosterExportOptions {
  locale?: LocaleId;
  rank?: number;
  isNewRecord?: boolean;
  playerName?: string;
  boardLabel?: string;
  metaCoinsAwarded?: number;
  /** V1.4 lean leaderboard fields compatibility */
  highlights?: ReadonlyArray<LeaderboardHighlight>;
  adhdRoute?: ReadonlyArray<string>;
  aiComment?: string;
  topicTitle?: string;
  seedWord?: string;
  adhdMaxDrift?: number;
}

const LOGICAL_WIDTH = 360;
const LOGICAL_HEIGHT = 480;
const EXPORT_SCALE = 3;
const OUTPUT_WIDTH = LOGICAL_WIDTH * EXPORT_SCALE; // 1080
const OUTPUT_HEIGHT = LOGICAL_HEIGHT * EXPORT_SCALE; // 1440

const FONT_12 = '12px "FusionPixel12", monospace';
const FONT_8 = '8px "FusionPixel8", monospace';
const FONT_24 = '24px "FusionPixel12", monospace';

// Forest 61-color palette constants (no pure black)
const PALETTE = {
  shadeDark: '#141A16',
  shadeMid: '#1F2A22',
  umberDark: '#2A1A14',
  outline: '#3B2621',
  umberLight: '#5A3D30',
  parchmentDark: '#7A5638',
  parchmentMid: '#B8946A',
  parchmentSoft: '#DFC9A4',
  parchmentLight: '#F4E6CC',
  gold: '#FFD166',
  goldBright: '#FFF1B8',
  blossom: '#E07A8E',
  leafBright: '#B5CF6A',
  knightLight: '#93BCE6',
  creamLight: '#FFF8E7',
} as const;

const KNOWN_BG_LAYERS = new Set([
  'l0_camp',
  'l1_roots',
  'l2_trunk',
  'l3_canopy',
  'l4_cloud',
  'l5_dusk',
  'l5_night',
  'l5_aurora',
]);

async function waitForPixelFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Proceed even if font readiness API throws
  }
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const ellipsis = '…';
  const ellipsisW = ctx.measureText(ellipsis).width;
  let acc = '';
  for (const ch of clean) {
    if (ctx.measureText(acc + ch).width + ellipsisW > maxWidth) break;
    acc += ch;
  }
  return acc + ellipsis;
}

function wrapPixelText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const normalized = rawText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized || maxLines <= 0) return [];

  const lines: string[] = [];
  let current = '';

  const chars = Array.from(normalized);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const candidate = current + ch;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    let pushed = current;
    let carry = ch;
    const lastSpace = current.lastIndexOf(' ');
    if (
      lastSpace > 0 &&
      /[A-Za-z0-9]/.test(ch) &&
      current.length - lastSpace <= 14
    ) {
      pushed = current.slice(0, lastSpace).trimEnd();
      carry = current.slice(lastSpace + 1) + ch;
    }

    lines.push(pushed.trimEnd());
    if (lines.length === maxLines) {
      const lastIdx = maxLines - 1;
      const base = lines[lastIdx];
      const ellipsis = '…';
      let trimmed = base;
      while (
        trimmed.length > 0 &&
        ctx.measureText(trimmed + ellipsis).width > maxWidth
      ) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[lastIdx] = trimmed + ellipsis;
      return lines;
    }

    current = carry.trimStart();
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function drawPixelRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  border?: string,
  borderWidth = 1
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);

  ctx.fillStyle = fill;
  ctx.fillRect(rx, ry, rw, rh);

  if (border && borderWidth > 0) {
    ctx.fillStyle = border;
    ctx.fillRect(rx, ry, rw, borderWidth);
    ctx.fillRect(rx, ry + rh - borderWidth, rw, borderWidth);
    ctx.fillRect(rx, ry, borderWidth, rh);
    ctx.fillRect(rx + rw - borderWidth, ry, borderWidth, rh);
  }
}

function drawShadowedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  shadowColor: string = PALETTE.outline
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.fillStyle = shadowColor;
  ctx.fillText(text, rx + 1, ry + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, rx, ry);
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDateStamp(iso: string): string {
  if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso)) {
    return iso.slice(0, 10);
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function wrapQuote(text: string, locale: LocaleId): string {
  return pickL(locale, `“${text}”`, `「${text}」`);
}

function pickFeaturedQuote(
  result: RunResultPayload,
  summary: SummaryApiResponse,
  locale: LocaleId,
  opts?: PosterExportOptions
): { badge: string; quote: string; isWow: boolean } {
  const isZh = locale === 'zh-CN';

  // 1. Prefer summary-selected highlight ID matching wowHighlights
  let chosenWow: WowHighlightItem | undefined;
  for (const id of summary.highlightIds ?? []) {
    const found = result.wowHighlights.find((w) => w.id === id);
    if (found) {
      chosenWow = found;
      break;
    }
  }
  if (!chosenWow && result.wowHighlights.length > 0) {
    chosenWow = [...result.wowHighlights].sort((a, b) => b.score - a.score)[0];
  }

  if (chosenWow) {
    const spec = WOW_REWARD_MAP[chosenWow.wowType];
    const badge = isZh ? spec.badge : spec.badgeEn;
    const text = (chosenWow.fullText || chosenWow.quoteSnippet).trim();
    if (text) {
      return { badge, quote: wrapQuote(text, locale), isWow: true };
    }
  }

  // 2. Fallback to summary-selected utterance or longest utterance
  let chosenUtt = '';
  for (const id of summary.highlightIds ?? []) {
    const found = result.utterances.find((u) => u.id === id && u.text.trim());
    if (found) {
      chosenUtt = found.text.trim();
      break;
    }
  }
  if (!chosenUtt && result.utterances.length > 0) {
    const longest = [...result.utterances].sort(
      (a, b) => b.text.trim().length - a.text.trim().length
    )[0];
    chosenUtt = longest?.text.trim() ?? '';
  }

  if (chosenUtt) {
    return {
      badge: t(locale, 'summary.posterFeatured'),
      quote: wrapQuote(chosenUtt, locale),
      isWow: false,
    };
  }

  // 3. Fallback to V1.4 lean highlights array if provided
  const leanFirst = opts?.highlights?.[0];
  if (leanFirst?.text?.trim()) {
    const spec = leanFirst.wowType ? WOW_REWARD_MAP[leanFirst.wowType] : null;
    return {
      badge: spec
        ? isZh
          ? spec.badge
          : spec.badgeEn
        : t(locale, 'summary.posterFeatured'),
      quote: wrapQuote(leanFirst.text.trim(), locale),
      isWow: Boolean(spec),
    };
  }

  return {
    badge: t(locale, 'summary.posterChronicle'),
    quote: t(locale, 'summary.posterDefaultQuote'),
    isWow: false,
  };
}

function getGradeColor(grade: SummaryApiResponse['grade']): string {
  switch (grade) {
    case 'S':
      return PALETTE.gold;
    case 'A':
      return PALETTE.leafBright;
    case 'B':
      return PALETTE.knightLight;
    default:
      return PALETTE.parchmentSoft;
  }
}

/**
 * Pure-Canvas 2D pixel-crisp 1080×1440 poster generator (360×480 logical scaled
 * 3× integer nearest-neighbor). Pure Canvas 2D only, no pure black.
 */
export async function renderPosterCanvas(
  result: RunResultPayload,
  summary: SummaryApiResponse,
  opts?: PosterExportOptions
): Promise<HTMLCanvasElement> {
  await waitForPixelFonts();

  const logical = document.createElement('canvas');
  logical.width = LOGICAL_WIDTH;
  logical.height = LOGICAL_HEIGHT;
  const ctx = logical.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for poster export');
  }

  ctx.imageSmoothingEnabled = false;
  ctx.textBaseline = 'top';

  const heroCfg = HERO_CONFIGS[result.heroId] ?? HERO_CONFIGS.acorn_knight;
  const weaponLevel = Math.max(
    1,
    Math.min(5, Math.floor(result.weaponLevel || 1))
  );
  const weaponTier = getWeaponTierForLevel(weaponLevel);
  const heroLevel = Math.max(1, Math.floor(result.heroLevel ?? 1));
  const finalWeaponDef =
    (result.finalWeaponId
      ? getWeaponDef(result.finalWeaponId as WeaponId)
      : undefined) ?? getWeaponDef(getStarterWeaponId(heroCfg.id));
  const weaponRefine = Math.max(0, Math.floor(result.weaponRefine ?? 0));
  const weaponImgPath =
    finalWeaponDef?.iconPath ??
    `/assets/${heroCfg.weaponTextures[weaponTier]}.png`;
  const locale: LocaleId =
    opts?.locale ?? (result.locale === 'zh-CN' ? 'zh-CN' : 'en-US');
  const isZh = locale === 'zh-CN';

  const realtimeScore = Math.max(0, Math.floor(result.realtimeScore ?? 0));
  const settlementBonus = Math.max(
    0,
    Math.floor(summary.settlementBonusPoints ?? 0)
  );
  const finalScore = realtimeScore + settlementBonus;
  const metaCoins =
    typeof opts?.metaCoinsAwarded === 'number' && opts.metaCoinsAwarded > 0
      ? opts.metaCoinsAwarded
      : computeMetaCoinsReward(finalScore, result.victory);

  const effectiveTopicTitle = (opts?.topicTitle ?? result.topicTitle ?? '').trim();
  const effectiveSeedWord = (opts?.seedWord ?? result.adhdSeedWord ?? '').trim();
  const effectiveDrift = opts?.adhdMaxDrift ?? result.adhdMaxDrift;
  const effectiveAdhdRoute =
    result.mode === 'free'
      ? (opts?.adhdRoute && opts.adhdRoute.length > 0
          ? opts.adhdRoute
          : (result.adhdChain ?? []))
      : [];
  const effectiveComment = (opts?.aiComment ?? summary.comment ?? '').trim();

  const layerKey = KNOWN_BG_LAYERS.has(result.maxLayerId)
    ? result.maxLayerId
    : 'l3_canopy';

  // Load images in parallel with safe fallback
  const [primaryBg, fallbackBg, heroImg, weaponImg] = await Promise.all([
    loadImageSafe(`/assets/bg/${layerKey}.png`),
    layerKey === 'l3_canopy'
      ? Promise.resolve(null)
      : loadImageSafe('/assets/bg/l3_canopy.png'),
    loadImageSafe(`/assets/heroes/${heroCfg.id}_idle0.png`),
    loadImageSafe(weaponImgPath),
  ]);

  const bgImg = primaryBg ?? fallbackBg;

  // 1. Background layer (exact integer 2× center crop of 640×360 -> 180×240 scaled to 360×480)
  ctx.fillStyle = PALETTE.shadeDark;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  if (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
    const srcW = Math.min(180, bgImg.naturalWidth);
    const srcH = Math.min(240, bgImg.naturalHeight);
    const sx = Math.floor((bgImg.naturalWidth - srcW) / 2);
    const sy = Math.floor((bgImg.naturalHeight - srcH) / 2);
    ctx.drawImage(
      bgImg,
      sx,
      sy,
      srcW,
      srcH,
      0,
      0,
      LOGICAL_WIDTH,
      LOGICAL_HEIGHT
    );
  }

  // Atmospheric forest shade veil (rgba of #141A16, never pure black)
  ctx.fillStyle = 'rgba(20, 26, 22, 0.45)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = 'rgba(20, 26, 22, 0.28)';
  ctx.fillRect(0, 310, LOGICAL_WIDTH, LOGICAL_HEIGHT - 310);

  // Crisp double pixel frame (#5A3D30 outer + #FFD166 inner + corner rivets)
  drawPixelRect(ctx, 6, 6, 348, 468, 'transparent', PALETTE.umberLight, 2);
  drawPixelRect(ctx, 10, 10, 340, 460, 'transparent', PALETTE.gold, 1);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(10, 10, 4, 4);
  ctx.fillRect(346, 10, 4, 4);
  ctx.fillRect(10, 466, 4, 4);
  ctx.fillRect(346, 466, 4, 4);

  // 2. Top Header: Title + Mode + Final Score & Rank Badge + Grade Seal
  ctx.font = FONT_12;
  ctx.textAlign = 'left';
  drawShadowedText(
    ctx,
    pickL(locale, 'VOXSPIRE · SPEAK TO STRIKE', '言灵之树 · VoxSpire'),
    20,
    20,
    PALETTE.goldBright
  );

  const modeLabel =
    result.mode === 'topic'
      ? pickL(
          locale,
          `Hot Take Arena · ${effectiveTopicTitle || t(locale, 'summary.posterTopicFallback')}`,
          `议题辩论 · ${effectiveTopicTitle || t(locale, 'summary.posterTopicFallback')}`
        )
      : effectiveSeedWord
        ? pickL(
            locale,
            `ADHD Mind-Drift · ${effectiveSeedWord}${typeof effectiveDrift === 'number' ? ` (${effectiveDrift}%)` : ''}`,
            `ADHD 漫游 · 起点「${effectiveSeedWord}」${typeof effectiveDrift === 'number' ? ` (${effectiveDrift}%)` : ''}`
          )
        : t(locale, 'summary.posterAdhdFallback');
  ctx.font = FONT_12;
  drawShadowedText(
    ctx,
    truncateToWidth(ctx, modeLabel, 258),
    20,
    38,
    PALETTE.parchmentSoft
  );

  // Final Score + Rank Badge
  const rankBadge =
    opts?.rank && opts.rank > 0
      ? opts.isNewRecord
        ? ` · ★ #${opts.rank} NEW!`
        : ` · #${opts.rank}`
      : '';
  const scoreText = `${t(locale, 'common.score')} ${finalScore.toLocaleString()}${rankBadge}`;
  ctx.font = FONT_12;
  const scoreTrunc = truncateToWidth(ctx, scoreText, 248);
  const scoreW = Math.min(
    262,
    Math.ceil(ctx.measureText(scoreTrunc).width) + 14
  );
  drawPixelRect(
    ctx,
    20,
    56,
    scoreW,
    20,
    PALETTE.shadeMid,
    opts?.isNewRecord ? PALETTE.gold : PALETTE.leafBright,
    1
  );
  ctx.fillStyle = opts?.isNewRecord ? PALETTE.gold : PALETTE.leafBright;
  ctx.fillText(scoreTrunc, 27, 60);

  // Grade Seal (top right 54×57)
  const gradeColor = getGradeColor(summary.grade);
  drawPixelRect(ctx, 286, 19, 54, 57, PALETTE.shadeMid, PALETTE.outline, 2);
  drawPixelRect(ctx, 289, 22, 48, 51, PALETTE.umberDark, gradeColor, 1);
  ctx.font = FONT_8;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.parchmentSoft;
  ctx.fillText('RANK', 313, 27);
  ctx.font = FONT_24;
  drawShadowedText(ctx, summary.grade, 313, 40, gradeColor, PALETTE.outline);
  ctx.textAlign = 'left';

  // 3. Hero Showcase Medallion (y = 84..174)
  drawPixelRect(ctx, 20, 84, 320, 90, PALETTE.shadeMid, PALETTE.umberLight, 2);
  drawPixelRect(ctx, 22, 86, 316, 86, PALETTE.shadeMid, PALETTE.outline, 1);

  drawPixelRect(ctx, 30, 92, 126, 74, PALETTE.umberDark, PALETTE.parchmentMid, 1);

  if (heroImg && heroImg.naturalWidth > 0) {
    const hw = heroImg.naturalWidth * 2;
    const hh = heroImg.naturalHeight * 2;
    const hx = 34 + Math.floor((68 - hw) / 2);
    const hy = 94 + Math.floor((70 - hh) / 2);
    ctx.drawImage(heroImg, hx, hy, hw, hh);
  }

  if (weaponImg && weaponImg.naturalWidth > 0) {
    const scale = weaponImg.naturalWidth <= 24 ? 2 : 1;
    const ww = weaponImg.naturalWidth * scale;
    const wh = weaponImg.naturalHeight * scale;
    const wx = 104 + Math.floor((48 - ww) / 2);
    const wy = 94 + Math.floor((70 - wh) / 2);
    ctx.drawImage(weaponImg, wx, wy, ww, wh);
  }

  const heroDisplayName = isZh ? heroCfg.name : heroCfg.nameEn;
  const nameLine = opts?.playerName
    ? `${opts.playerName} · Lv.${heroLevel}`
    : `${heroDisplayName} · Lv.${heroLevel}`;
  ctx.font = FONT_12;
  drawShadowedText(
    ctx,
    truncateToWidth(ctx, nameLine, 164),
    166,
    95,
    PALETTE.goldBright
  );

  const weaponNameRaw = finalWeaponDef
    ? isZh
      ? finalWeaponDef.nameZh
      : finalWeaponDef.nameEn
    : (isZh
        ? heroCfg.weaponNames[weaponTier]
        : heroCfg.weaponNamesEn[weaponTier]
      ).replace(/^Lv\.\d+\s*/, '');
  const weaponLabel = `${weaponNameRaw}${weaponRefine > 0 ? ` +${weaponRefine}` : ''}`;
  drawShadowedText(
    ctx,
    truncateToWidth(ctx, weaponLabel, 164),
    166,
    114,
    PALETTE.gold
  );

  const progressTag =
    result.mode === 'topic'
      ? `L${result.maxFloor}`
      : `Wave ${result.waveReached ?? result.maxFloor}`;
  const statusText = result.settledEarly
    ? t(locale, 'summary.posterSettled', { progress: progressTag })
    : result.victory
      ? t(locale, 'summary.posterVictory', { progress: progressTag })
      : t(locale, 'summary.posterJourney', { progress: progressTag });
  const statusColor = result.victory ? PALETTE.leafBright : PALETTE.blossom;
  const statusW = Math.min(
    164,
    Math.ceil(ctx.measureText(statusText).width) + 12
  );
  drawPixelRect(ctx, 166, 134, statusW, 18, PALETTE.umberDark, statusColor, 1);
  ctx.fillStyle = statusColor;
  ctx.fillText(truncateToWidth(ctx, statusText, statusW - 8), 172, 137);

  ctx.font = FONT_8;
  ctx.fillStyle = PALETTE.parchmentSoft;
  ctx.fillText(
    `RT ${realtimeScore} + AI ${settlementBonus} · ${formatDuration(result.durationSec)}`,
    166,
    157
  );

  // 4. Heroic Golden Quote Card (#F4E6CC parchment + #3B2621 2px pixel border)
  drawPixelRect(
    ctx,
    20,
    184,
    320,
    122,
    PALETTE.parchmentLight,
    PALETTE.outline,
    2
  );
  drawPixelRect(
    ctx,
    22,
    186,
    316,
    118,
    PALETTE.parchmentLight,
    PALETTE.creamLight,
    1
  );

  const featured = pickFeaturedQuote(result, summary, locale, opts);
  ctx.font = FONT_12;
  const badgeText = truncateToWidth(ctx, featured.badge, 280);
  const badgeW = Math.min(296, Math.ceil(ctx.measureText(badgeText).width) + 14);
  drawPixelRect(
    ctx,
    30,
    194,
    badgeW,
    20,
    featured.isWow ? PALETTE.outline : PALETTE.umberLight,
    featured.isWow ? PALETTE.gold : PALETTE.parchmentMid,
    1
  );
  ctx.fillStyle = featured.isWow ? PALETTE.gold : PALETTE.creamLight;
  ctx.fillText(badgeText, 37, 198);

  const hasRouteLine = effectiveAdhdRoute.length >= 2;
  ctx.font = FONT_12;
  ctx.fillStyle = PALETTE.outline;
  const quoteLines = wrapPixelText(
    ctx,
    featured.quote,
    296,
    hasRouteLine ? 2 : 3
  );
  quoteLines.forEach((line, idx) => {
    ctx.fillText(line, 32, 222 + idx * 19);
  });

  if (hasRouteLine) {
    // Crisp 1-line ADHD route strip inside the quote card
    const routePreview = `⚡ ${effectiveAdhdRoute.slice(0, 6).join(' → ')}`;
    drawPixelRect(
      ctx,
      30,
      264,
      300,
      16,
      PALETTE.umberDark,
      PALETTE.parchmentDark,
      1
    );
    ctx.font = FONT_8;
    ctx.fillStyle = PALETTE.leafBright;
    ctx.fillText(truncateToWidth(ctx, routePreview, 290), 35, 268);
  }

  // Attribution line inside bottom-right of quote card
  ctx.font = FONT_12;
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.parchmentDark;
  ctx.fillText(
    pickL(locale, `— ${heroDisplayName}`, `—— ${heroDisplayName}`),
    328,
    286
  );
  ctx.textAlign = 'left';

  // 5. Stats Strip (5 equal 60px cells, 5px gap -> total 320px)
  const noveltyPct = Math.round(
    Math.max(0, Math.min(1, result.avgNoveltyRatio)) * 100
  );
  const stats = [
    {
      label: pickL(locale, 'KILLS', '击杀'),
      value: String(result.kills),
      color: PALETTE.creamLight,
    },
    {
      label: pickL(locale, 'BREAK', '破防'),
      value: String(result.defenseBreaks),
      color: PALETTE.blossom,
    },
    {
      label: pickL(locale, 'WOW', '妙语'),
      value: String(result.wowCount),
      color: PALETTE.gold,
    },
    {
      label: pickL(locale, 'NOVEL', '新意'),
      value: `${noveltyPct}%`,
      color: PALETTE.leafBright,
    },
    {
      label: pickL(locale, 'COINS', '松果币'),
      value: `+${metaCoins}`,
      color: PALETTE.goldBright,
    },
  ];

  stats.forEach((stat, idx) => {
    const cx = 20 + idx * 65;
    drawPixelRect(ctx, cx, 314, 60, 44, PALETTE.shadeMid, PALETTE.umberLight, 1);
    ctx.textAlign = 'center';
    ctx.font = isZh ? FONT_12 : FONT_8;
    ctx.fillStyle = PALETTE.parchmentSoft;
    ctx.fillText(stat.label, cx + 30, isZh ? 320 : 322);
    ctx.font = FONT_12;
    drawShadowedText(ctx, stat.value, cx + 30, 338, stat.color);
  });
  ctx.textAlign = 'left';

  // AI / Local short comment box (wrapped cleanly to 2 lines)
  drawPixelRect(ctx, 20, 366, 320, 70, PALETTE.shadeMid, PALETTE.outline, 2);
  drawPixelRect(ctx, 22, 368, 316, 66, PALETTE.shadeMid, PALETTE.umberLight, 1);

  ctx.font = FONT_12;
  ctx.fillStyle = PALETTE.gold;
  ctx.fillText(t(locale, 'summary.posterVerdict'), 30, 374);

  ctx.font = FONT_12;
  ctx.fillStyle = PALETTE.parchmentLight;
  const commentLines = wrapPixelText(ctx, effectiveComment, 300, 2);
  commentLines.forEach((line, idx) => {
    ctx.fillText(line, 30, 394 + idx * 18);
  });

  // 6. Footer: brand + date
  ctx.fillStyle = PALETTE.umberLight;
  ctx.fillRect(20, 444, 320, 1);

  ctx.font = FONT_12;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.parchmentSoft;
  ctx.fillText(
    truncateToWidth(ctx, t(locale, 'brand.posterFooter'), 264),
    20,
    451
  );

  ctx.font = FONT_8;
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.parchmentMid;
  ctx.fillText(formatDateStamp(result.finishedAt), 340, 454);
  ctx.textAlign = 'left';

  // Scale exact 3× integer nearest-neighbor onto 1080×1440 output canvas
  const output = document.createElement('canvas');
  output.width = OUTPUT_WIDTH;
  output.height = OUTPUT_HEIGHT;
  const outCtx = output.getContext('2d');
  if (!outCtx) {
    throw new Error('Failed to acquire 2D output context for poster export');
  }

  outCtx.imageSmoothingEnabled = false;
  outCtx.drawImage(
    logical,
    0,
    0,
    LOGICAL_WIDTH,
    LOGICAL_HEIGHT,
    0,
    0,
    OUTPUT_WIDTH,
    OUTPUT_HEIGHT
  );

  return output;
}

/**
 * Renders the 1080×1440 pixel poster and triggers a browser PNG download.
 */
export async function downloadPosterPng(
  result: RunResultPayload,
  summary: SummaryApiResponse,
  opts?: PosterExportOptions
): Promise<void> {
  const canvas = await renderPosterCanvas(result, summary, opts);
  const finalScore =
    Math.max(0, Math.floor(result.realtimeScore ?? 0)) +
    Math.max(0, Math.floor(summary.settlementBonusPoints ?? 0));
  const filename = `voxspire-poster-${finalScore}pts.png`;

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png');
  });

  if (blob) {
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return;
  }

  // Fallback for environments where canvas.toBlob returns null
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
