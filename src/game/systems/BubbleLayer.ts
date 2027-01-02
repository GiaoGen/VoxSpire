import { Container, Graphics, Sprite } from 'pixi.js';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { hexToNumber } from '@/game/core/palette';
import type { PixelGlyphCache } from '@/game/core/PixelGlyphCache';
import type { BubbleKind, MonsterBubble } from '@/game/core/types';

export interface BubbleSyncEntry {
  monsterId: string;
  bubble: MonsterBubble;
  x: number;
  y: number;
  monsterHeight: number;
}

interface BubbleTheme {
  readonly borderHex: string;
  readonly accentHex: string;
  readonly accentDarkHex: string;
  readonly pipHex: string;
}

interface ActiveBubbleView {
  monsterId: string;
  bubbleId: string;
  kind: BubbleKind;
  text: string;
  stubborn: boolean;
  root: Container;
  tailGfx: Graphics;
  width: number;
  height: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  anchorX: number;
  age: number;
  phase: number;
  initialized: boolean;
}

interface ShatteredChar {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  spin: number;
  age: number;
  maxAge: number;
}

interface ShatterSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  color: number;
  size: number;
  age: number;
  maxAge: number;
}

interface BoxRect {
  monsterId: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

const PARCHMENT_FILL = hexToNumber('#F4E6CC');
const PARCHMENT_TRIM = hexToNumber('#DFC9A4');
const PARCHMENT_HIGHLIGHT = hexToNumber('#FFF8E7');

const CLAMP_MIN_X = 10;
const CLAMP_MAX_X = 630;
const CLAMP_MIN_Y = 64;
const CLAMP_MAX_Y = 290;

const CJK_REGEX = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const CJK_BREAK_PUNCT = new Set(['，', '。', '？', '！', '、', '：', '；', ' ']);

const BUBBLE_THEMES: Record<BubbleKind, BubbleTheme> = {
  strawman: {
    borderHex: '#7A5A2A',
    accentHex: '#E8C877',
    accentDarkHex: '#C2973F',
    pipHex: '#E8C877',
  },
  rebuttal: {
    borderHex: '#3B2621',
    accentHex: '#E39256',
    accentDarkHex: '#B25A2E',
    pipHex: '#E39256',
  },
  parrot_repeat: {
    borderHex: '#2D6B6E',
    accentHex: '#9BE0D8',
    accentDarkHex: '#4FAFAE',
    pipHex: '#9BE0D8',
  },
  topic_argument: {
    borderHex: '#4E3366',
    accentHex: '#C9A2E0',
    accentDarkHex: '#8E62AE',
    pipHex: '#FFD166',
  },
  boss_question: {
    borderHex: '#6A2430',
    accentHex: '#FFD166',
    accentDarkHex: '#D9584E',
    pipHex: '#FFD166',
  },
};

export const ENGLISH_BUBBLE_MAX_WIDTH = 236;
export const CJK_BUBBLE_MAX_WIDTH = 216;
export const ENGLISH_BUBBLE_MAX_LINES = 3;
const ENGLISH_MAX_CHARS_PER_LINE = 28;

export function resolveBubbleGlyphSize(text: string, kind: BubbleKind): 8 | 12 {
  const hasCjk = CJK_REGEX.test(text);
  // English lowercase is unreadable at 8px; always keep crisp 12px for Latin/English text.
  if (!hasCjk) return 12;
  return kind === 'parrot_repeat' ? 8 : 12;
}

export function resolveBubbleMaxWidth(text: string): number {
  return CJK_REGEX.test(text) ? CJK_BUBBLE_MAX_WIDTH : ENGLISH_BUBBLE_MAX_WIDTH;
}

export function wrapBubbleText(raw: string): string[] {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return ['…'];

  if (CJK_REGEX.test(cleaned)) {
    const chars = Array.from(cleaned);
    if (chars.length <= 10) {
      return [cleaned];
    }

    // Try a natural punctuation break between chars 6..10
    let splitAt = 10;
    for (let i = 9; i >= 5; i--) {
      if (CJK_BREAK_PUNCT.has(chars[i])) {
        splitAt = i + 1;
        break;
      }
    }

    const line1 = chars.slice(0, splitAt).join('').trim();
    const rest = chars.slice(splitAt);
    if (rest.length === 0) {
      return [line1];
    }
    if (rest.length <= 10) {
      return [line1, rest.join('').trim()];
    }
    const line2 = `${rest.slice(0, 9).join('').trim()}…`;
    return [line1, line2];
  }

  // English / space-delimited wrapping: up to 3 short lines on strict word boundaries
  // (never splits inside an English word).
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let currentWords: string[] = [];
  let currentLen = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const nextLen =
      currentLen === 0 ? word.length : currentLen + 1 + word.length;
    const fitsLine =
      currentWords.length === 0 ||
      (currentWords.length < 7 && nextLen <= ENGLISH_MAX_CHARS_PER_LINE);

    if (fitsLine) {
      currentWords.push(word);
      currentLen = nextLen;
      continue;
    }

    lines.push(currentWords.join(' '));
    if (lines.length >= ENGLISH_BUBBLE_MAX_LINES) {
      currentWords = [];
      break;
    }
    currentWords = [word];
    currentLen = word.length;
  }

  if (lines.length < ENGLISH_BUBBLE_MAX_LINES && currentWords.length > 0) {
    lines.push(currentWords.join(' '));
  }

  // Determine if words were truncated beyond 3 lines; trim on a word boundary so no word is chopped in half
  const renderedWordCount = lines.reduce(
    (sum, line) => sum + line.split(' ').length,
    0
  );
  if (renderedWordCount < words.length && lines.length === ENGLISH_BUBBLE_MAX_LINES) {
    const lastIdx = ENGLISH_BUBBLE_MAX_LINES - 1;
    const lastWords = lines[lastIdx].split(' ');
    while (
      lastWords.length > 1 &&
      lastWords.join(' ').length + 1 > ENGLISH_MAX_CHARS_PER_LINE
    ) {
      lastWords.pop();
    }
    lines[lastIdx] = `${lastWords.join(' ')}…`;
  }

  return lines.slice(0, ENGLISH_BUBBLE_MAX_LINES);
}

/**
 * Renders crisp pixel-art parchment speech bubbles above monsters with
 * kind-specific accents, 2-line PixelGlyphCache typography, anti-overlap layout,
 * and character-by-character shatter explosions on Defense Break.
 */
export class BubbleLayer {
  readonly container: Container;

  private readonly glyphs: PixelGlyphCache;
  private readonly bubbleRoot: Container;
  private readonly shatterRoot: Container;
  private readonly shatterParticleGfx: Graphics;

  private readonly active = new Map<string, ActiveBubbleView>();
  private readonly shatteredChars: ShatteredChar[] = [];
  private readonly shatterSparks: ShatterSpark[] = [];
  private projectToScreen: (wx: number, wy: number) => { x: number; y: number } =
    (wx, wy) => ({ x: wx, y: wy });
  private getCameraZoom: () => number = () => 1;

  constructor(assets: AssetLoader, glyphs: PixelGlyphCache) {
    void assets;
    this.glyphs = glyphs;
    this.container = new Container();

    this.bubbleRoot = new Container();
    this.shatterRoot = new Container();
    this.shatterParticleGfx = new Graphics();

    this.container.addChild(this.bubbleRoot);
    this.container.addChild(this.shatterParticleGfx);
    this.container.addChild(this.shatterRoot);
  }

  /** V1.1-P5: Projects monster world coordinates into 1:1 screen space under camera zoom */
  setCameraProjector(
    projectFn: (wx: number, wy: number) => { x: number; y: number },
    getZoomFn: () => number
  ): void {
    this.projectToScreen = projectFn;
    this.getCameraZoom = getZoomFn;
  }

  sync(entries: Array<BubbleSyncEntry>, dt: number): void {
    const safeDt = Math.max(0, dt);

    // 1. Track active monster IDs & add/update views
    const seenIds = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      seenIds.add(entry.monsterId);

      const existing = this.active.get(entry.monsterId);
      if (
        !existing ||
        existing.bubbleId !== entry.bubble.id ||
        existing.text !== entry.bubble.text ||
        existing.kind !== entry.bubble.kind ||
        existing.stubborn !== entry.bubble.stubborn
      ) {
        if (existing) {
          existing.root.destroy({ children: true });
          this.active.delete(entry.monsterId);
        }
        const created = this.createBubbleView(entry);
        this.active.set(entry.monsterId, created);
      }
    }

    // Remove bubbles whose monsters died or lost their bubble
    for (const [monsterId, view] of this.active) {
      if (!seenIds.has(monsterId)) {
        view.root.destroy({ children: true });
        this.active.delete(monsterId);
      }
    }

    // 2. Compute desired screen boxes (projected via CameraSystem.worldToScreen) & run lightweight anti-overlap pass
    const boxes: BoxRect[] = [];
    const screenAnchorById = new Map<string, { x: number; y: number }>();
    const zoom = Math.max(1, this.getCameraZoom());
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const screenPos = this.projectToScreen(entry.x, entry.y);
      screenAnchorById.set(entry.monsterId, screenPos);
      const view = this.active.get(entry.monsterId);
      if (!view) continue;

      const tailHeight = 5;
      const scaledMonsterH = entry.monsterHeight * zoom;
      const desiredLeft = screenPos.x - view.width / 2;
      const desiredTop =
        screenPos.y - scaledMonsterH - view.height - tailHeight - 8;

      boxes.push({
        monsterId: entry.monsterId,
        left: this.clampLeft(desiredLeft, view.width),
        top: this.clampTop(desiredTop, view.height),
        width: view.width,
        height: view.height,
      });
    }

    this.resolveOverlap(boxes);

    // 3. Apply smoothed positions, elastic pop-in, and dynamic tail offset
    const followRate = 1 - Math.exp(-15 * safeDt);
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const view = this.active.get(box.monsterId);
      const screenAnchor = screenAnchorById.get(box.monsterId);
      if (!view || !screenAnchor) continue;

      view.age += safeDt;
      view.targetX = box.left;
      view.targetY = box.top;
      view.anchorX = screenAnchor.x;

      if (!view.initialized) {
        view.x = box.left;
        view.y = box.top;
        view.initialized = true;
      } else {
        view.x += (view.targetX - view.x) * followRate;
        view.y += (view.targetY - view.y) * followRate;
      }

      // Elastic pop-in scale (0.55 -> 1.08 -> 1.0 over 0.18s)
      let scale = 1;
      if (view.age < 0.1) {
        const p = view.age / 0.1;
        scale = 0.55 + p * 0.53;
      } else if (view.age < 0.18) {
        const p = (view.age - 0.1) / 0.08;
        scale = 1.08 - p * 0.08;
      }

      const bob = Math.sin(view.age * 3.2 + view.phase) * 1.1;
      const drawX = Math.round(view.x + view.width / 2);
      const drawY = Math.round(view.y + view.height + bob);
      view.root.position.set(drawX, drawY);
      view.root.scale.set(scale, scale);

      // Keep downward pixel tail pointing toward projected monster X within bubble bounds
      const relTailX = screenAnchor.x - view.x;
      const clampedTailX = Math.max(
        8,
        Math.min(view.width - 8, relTailX)
      );
      view.tailGfx.position.set(
        Math.round(clampedTailX - view.width / 2),
        0
      );
    }

    // 4. Advance shattered character chunks & parchment/gold sparks
    this.updateShatterEffects(safeDt);
  }

  shatterBubble(
    monsterId: string,
    originX: number,
    originY: number,
    text: string
  ): void {
    const projectedOrigin = this.projectToScreen(originX, originY);
    let centerX = projectedOrigin.x;
    let centerY = projectedOrigin.y - 26;
    let spanWidth = 64;

    const existing = this.active.get(monsterId);
    if (existing) {
      centerX = existing.x + existing.width / 2;
      centerY = existing.y + existing.height / 2;
      spanWidth = Math.max(36, existing.width - 14);
      existing.root.destroy({ children: true });
      this.active.delete(monsterId);
    }

    // Spawn flying shattered character chunks rendered via PixelGlyphCache
    const chars = Array.from(text.replace(/\s+/g, '')).slice(0, 18);
    const charColors = ['#FFD166', '#FFF8E7', '#F4E6CC'];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const tex = this.glyphs.getGlyphTexture(ch, {
        size: 12,
        fillHex: charColors[i % charColors.length],
        outlineHex: '#3B2621',
        bold: i % 2 === 0,
      });
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.5);

      const t = chars.length > 1 ? i / (chars.length - 1) - 0.5 : 0;
      const startX = centerX + t * spanWidth + (Math.random() - 0.5) * 4;
      const startY = centerY + (Math.random() - 0.5) * 10;
      sp.position.set(Math.round(startX), Math.round(startY));
      this.shatterRoot.addChild(sp);

      const outVx = t * 130 + (Math.random() - 0.5) * 76;
      const outVy = -68 - Math.random() * 82;
      this.shatteredChars.push({
        sprite: sp,
        x: startX,
        y: startY,
        vx: outVx,
        vy: outVy,
        gravity: 270,
        spin: (Math.random() > 0.5 ? 1 : -1) * (4.2 + Math.random() * 6.5),
        age: 0,
        maxAge: 0.58 + Math.random() * 0.28,
      });
    }

    // Parchment + gold pixel sparks burst
    const sparkPalette = [
      '#F4E6CC',
      '#DFC9A4',
      '#FFD166',
      '#FFF8E7',
      '#E39256',
    ];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 48 + Math.random() * 105;
      this.shatterSparks.push({
        x: centerX + (Math.random() - 0.5) * (spanWidth * 0.6),
        y: centerY + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 34,
        gravity: 210,
        color: hexToNumber(sparkPalette[i % sparkPalette.length]),
        size: i % 3 === 0 ? 3 : 2,
        age: 0,
        maxAge: 0.34 + Math.random() * 0.24,
      });
    }
  }

  clear(): void {
    for (const view of this.active.values()) {
      view.root.destroy({ children: true });
    }
    this.active.clear();

    for (let i = 0; i < this.shatteredChars.length; i++) {
      this.shatteredChars[i].sprite.destroy();
    }
    this.shatteredChars.length = 0;

    this.shatterSparks.length = 0;
    this.shatterParticleGfx.clear();
  }

  destroy(): void {
    this.clear();
    this.container.destroy({ children: true });
  }

  private createBubbleView(entry: BubbleSyncEntry): ActiveBubbleView {
    const { bubble } = entry;
    const theme = BUBBLE_THEMES[bubble.kind] ?? BUBBLE_THEMES.rebuttal;
    const lines = wrapBubbleText(bubble.text);

    // Keep English bubbles crisp at 12px (never downscale lowercase English to 8px)
    const glyphSize: 8 | 12 = resolveBubbleGlyphSize(bubble.text, bubble.kind);
    const maxBubbleWidth = resolveBubbleMaxWidth(bubble.text);

    const lineSprites: Sprite[] = [];
    let maxTextW = 0;
    let totalTextH = 0;
    const lineGap = glyphSize === 12 ? 2 : 2;

    for (let i = 0; i < lines.length; i++) {
      const tex = this.glyphs.getGlyphTexture(lines[i], {
        size: glyphSize,
        fillHex: '#3B2621',
        outlineHex: '#FFF8E7',
        bold: false,
      });
      const sp = new Sprite(tex);
      sp.anchor.set(0, 0);
      lineSprites.push(sp);
      maxTextW = Math.max(maxTextW, tex.width);
      totalTextH += tex.height;
      if (i > 0) totalTextH += lineGap;
    }

    const accentStripW = 4;
    const padLeft = 5 + accentStripW;
    const padRight = 6;
    const padY = 4;

    const width = Math.max(
      44,
      Math.min(maxBubbleWidth, Math.ceil(maxTextW + padLeft + padRight))
    );
    const height = Math.max(18, Math.ceil(totalTextH + padY * 2));

    // Anchor root at bottom-center of bubble box so elastic pop-in grows upward from monster
    const root = new Container();
    const bgGfx = new Graphics();

    const bx = -Math.floor(width / 2);
    const by = -height;
    const borderCol = hexToNumber(theme.borderHex);
    const accentCol = hexToNumber(theme.accentHex);
    const accentDarkCol = hexToNumber(theme.accentDarkHex);
    const pipCol = hexToNumber(theme.pipHex);

    // Subtle 1px drop shadow beneath bubble (deep forest shade, no pure black)
    bgGfx
      .rect(bx + 2, by + height, width - 3, 1)
      .fill({ color: 0x141a16, alpha: 0.45 });
    bgGfx
      .rect(bx + width, by + 2, 1, height - 2)
      .fill({ color: 0x141a16, alpha: 0.4 });

    // Outer crisp 1px pixel border with 1px notched pixel corners
    bgGfx.rect(bx + 1, by, width - 2, 1).fill({ color: borderCol });
    bgGfx.rect(bx + 1, by + height - 1, width - 2, 1).fill({ color: borderCol });
    bgGfx.rect(bx, by + 1, 1, height - 2).fill({ color: borderCol });
    bgGfx.rect(bx + width - 1, by + 1, 1, height - 2).fill({ color: borderCol });

    // Parchment interior fill
    bgGfx
      .rect(bx + 1, by + 1, width - 2, height - 2)
      .fill({ color: PARCHMENT_FILL });

    // Crisp inner trim (#DFC9A4 along bottom & right, #FFF8E7 highlight along top)
    bgGfx
      .rect(bx + 1, by + 1, width - 2, 1)
      .fill({ color: PARCHMENT_HIGHLIGHT });
    bgGfx
      .rect(bx + 1, by + height - 2, width - 2, 1)
      .fill({ color: PARCHMENT_TRIM });
    bgGfx
      .rect(bx + width - 2, by + 1, 1, height - 2)
      .fill({ color: PARCHMENT_TRIM });

    // Kind-specific left accent bar + top-left corner pip badge
    bgGfx
      .rect(bx + 1, by + 1, accentStripW - 1, height - 2)
      .fill({ color: accentCol });
    bgGfx
      .rect(bx + accentStripW, by + 1, 1, height - 2)
      .fill({ color: accentDarkCol, alpha: 0.7 });

    // Subtle accent pip dot inside the strip (or twin dots for parrot_repeat / stubborn)
    if (bubble.kind === 'parrot_repeat') {
      bgGfx.rect(bx + 2, by + 4, 1, 2).fill({ color: borderCol });
      bgGfx.rect(bx + 2, by + 8, 1, 2).fill({ color: borderCol });
    } else if (bubble.stubborn) {
      // Tiny shield-like notch indicating stubborn defense
      bgGfx
        .rect(bx + 1, by + Math.floor(height / 2) - 2, 3, 4)
        .fill({ color: accentDarkCol });
      bgGfx
        .rect(bx + 2, by + Math.floor(height / 2) - 1, 1, 2)
        .fill({ color: PARCHMENT_HIGHLIGHT });
    } else {
      bgGfx
        .rect(bx + 2, by + Math.floor(height / 2) - 1, 1, 2)
        .fill({ color: pipCol });
    }

    root.addChild(bgGfx);

    // Downward pixel tail pointing cleanly at the monster
    const tailGfx = new Graphics();
    // Cover bottom border gap seamlessly with parchment fill
    tailGfx.rect(-3, -2, 6, 2).fill({ color: PARCHMENT_FILL });
    tailGfx.rect(-3, -1, 6, 1).fill({ color: PARCHMENT_TRIM });
    // Stepped downward pixel triangle
    tailGfx.rect(-3, 0, 1, 1).fill({ color: borderCol });
    tailGfx.rect(-2, 0, 4, 1).fill({ color: PARCHMENT_FILL });
    tailGfx.rect(2, 0, 1, 1).fill({ color: borderCol });

    tailGfx.rect(-2, 1, 1, 1).fill({ color: borderCol });
    tailGfx.rect(-1, 1, 2, 1).fill({ color: PARCHMENT_FILL });
    tailGfx.rect(1, 1, 1, 1).fill({ color: borderCol });

    tailGfx.rect(-1, 2, 1, 1).fill({ color: borderCol });
    tailGfx.rect(0, 2, 1, 1).fill({ color: PARCHMENT_TRIM });
    tailGfx.rect(1, 2, 1, 1).fill({ color: borderCol });

    tailGfx.rect(0, 3, 1, 1).fill({ color: borderCol });

    root.addChild(tailGfx);

    // Position wrapped pixel glyph lines inside bubble
    let cursorY = by + padY;
    for (let i = 0; i < lineSprites.length; i++) {
      const sp = lineSprites[i];
      sp.position.set(Math.round(bx + padLeft), Math.round(cursorY));
      root.addChild(sp);
      cursorY += sp.texture.height + lineGap;
    }

    this.bubbleRoot.addChild(root);

    return {
      monsterId: entry.monsterId,
      bubbleId: bubble.id,
      kind: bubble.kind,
      text: bubble.text,
      stubborn: bubble.stubborn,
      root,
      tailGfx,
      width,
      height,
      x: entry.x - width / 2,
      y: entry.y - entry.monsterHeight - height - 13,
      targetX: entry.x - width / 2,
      targetY: entry.y - entry.monsterHeight - height - 13,
      anchorX: entry.x,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      initialized: false,
    };
  }

  private clampLeft(left: number, width: number): number {
    return Math.max(CLAMP_MIN_X, Math.min(CLAMP_MAX_X - width, left));
  }

  private clampTop(top: number, height: number): number {
    return Math.max(CLAMP_MIN_Y, Math.min(CLAMP_MAX_Y - height, top));
  }

  private resolveOverlap(boxes: BoxRect[]): void {
    const pad = 4;
    const n = boxes.length;
    if (n <= 1) return;

    for (let iter = 0; iter < 5; iter++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = boxes[i];
          const b = boxes[j];

          const aCx = a.left + a.width / 2;
          const bCx = b.left + b.width / 2;
          const aCy = a.top + a.height / 2;
          const bCy = b.top + b.height / 2;

          const overlapX = (a.width + b.width) / 2 + pad - Math.abs(aCx - bCx);
          const overlapY = (a.height + b.height) / 2 + pad - Math.abs(aCy - bCy);

          if (overlapX > 0 && overlapY > 0) {
            moved = true;
            // Prefer vertical stacking push when bubbles are mostly aligned horizontally
            if (overlapY <= overlapX * 0.9) {
              const push = overlapY / 2 + 0.5;
              if (aCy <= bCy) {
                a.top = this.clampTop(a.top - push, a.height);
                b.top = this.clampTop(b.top + push, b.height);
              } else {
                a.top = this.clampTop(a.top + push, a.height);
                b.top = this.clampTop(b.top - push, b.height);
              }
            } else {
              const push = overlapX / 2 + 0.5;
              if (aCx <= bCx) {
                a.left = this.clampLeft(a.left - push, a.width);
                b.left = this.clampLeft(b.left + push, b.width);
              } else {
                a.left = this.clampLeft(a.left + push, a.width);
                b.left = this.clampLeft(b.left - push, b.width);
              }
            }
          }
        }
      }
      if (!moved) break;
    }
  }

  private updateShatterEffects(dt: number): void {
    for (let i = this.shatteredChars.length - 1; i >= 0; i--) {
      const c = this.shatteredChars[i];
      c.age += dt;
      if (c.age >= c.maxAge) {
        c.sprite.destroy();
        this.shatteredChars.splice(i, 1);
        continue;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += c.gravity * dt;
      c.sprite.position.set(Math.round(c.x), Math.round(c.y));
      c.sprite.rotation += c.spin * dt;
      const u = c.age / c.maxAge;
      c.sprite.alpha = u > 0.55 ? Math.max(0, (1 - u) / 0.45) : 1;
    }

    this.shatterParticleGfx.clear();
    for (let i = this.shatterSparks.length - 1; i >= 0; i--) {
      const p = this.shatterSparks[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.shatterSparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const alpha = Math.max(0, 1 - (p.age / p.maxAge) * 0.9);
      this.shatterParticleGfx
        .rect(Math.round(p.x), Math.round(p.y), p.size, p.size)
        .fill({ color: p.color, alpha });
    }
  }
}
