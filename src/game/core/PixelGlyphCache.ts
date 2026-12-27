import { Texture } from 'pixi.js';
import { FLASH_HEX, OUTLINE_HEX, hexToRgb } from './palette';

export interface PixelGlyphOptions {
  size: 8 | 12 | 16;
  fillHex: string;
  outlineHex?: string;
  bold?: boolean;
}

const MAX_CACHE_ENTRIES = 400;
const ALPHA_THRESHOLD = 110;

const NEIGHBORS_4: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const NEIGHBORS_8: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/**
 * Renders crisp, binarized (zero anti-alias blur) pixel-art textures for
 * Chinese/English combat words, damage numbers, and colossal Wow quotes.
 */
export class PixelGlyphCache {
  private readonly cache = new Map<string, Texture>();
  private measureCanvas: HTMLCanvasElement | null = null;
  private measureCtx: CanvasRenderingContext2D | null = null;

  getGlyphTexture(text: string, opts: PixelGlyphOptions): Texture {
    const normalized = text.trim();
    if (!normalized || typeof document === 'undefined') {
      return Texture.EMPTY;
    }

    const outlineHex = opts.outlineHex ?? OUTLINE_HEX;
    const bold = Boolean(opts.bold);
    const cacheKey = `${opts.size}|${opts.fillHex.toUpperCase()}|${outlineHex.toUpperCase()}|${bold ? 1 : 0}|${normalized}`;

    const existing = this.cache.get(cacheKey);
    if (existing) {
      // Refresh LRU ordering
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, existing);
      return existing;
    }

    const texture = this.renderGlyphTexture(normalized, {
      size: opts.size,
      fillHex: opts.fillHex,
      outlineHex,
      bold,
    });

    if (texture === Texture.EMPTY) {
      return texture;
    }

    this.cache.set(cacheKey, texture);
    this.evictIfNeeded();
    return texture;
  }

  getSize(): number {
    return this.cache.size;
  }

  destroy(): void {
    for (const tex of this.cache.values()) {
      if (tex !== Texture.EMPTY) {
        tex.destroy(true);
      }
    }
    this.cache.clear();
    this.measureCanvas = null;
    this.measureCtx = null;
  }

  private evictIfNeeded(): void {
    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestTex = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldestTex && oldestTex !== Texture.EMPTY) {
        oldestTex.destroy(true);
      }
    }
  }

  private getMeasureContext(): CanvasRenderingContext2D | null {
    if (!this.measureCtx && typeof document !== 'undefined') {
      this.measureCanvas = document.createElement('canvas');
      this.measureCanvas.width = 16;
      this.measureCanvas.height = 16;
      this.measureCtx = this.measureCanvas.getContext('2d', {
        willReadFrequently: true,
      });
    }
    return this.measureCtx;
  }

  private renderGlyphTexture(
    text: string,
    opts: {
      size: 8 | 12 | 16;
      fillHex: string;
      outlineHex: string;
      bold: boolean;
    }
  ): Texture {
    const mCtx = this.getMeasureContext();
    if (!mCtx) {
      return Texture.EMPTY;
    }

    const fontFamily =
      opts.size === 8 ? '"FusionPixel8", monospace' : '"FusionPixel12", monospace';
    const fontStr = `${opts.size}px ${fontFamily}`;

    mCtx.font = fontStr;
    const metrics = mCtx.measureText(text);
    const pad = 4;
    const rawW = Math.max(
      1,
      Math.ceil(metrics.width) + pad * 2 + (opts.bold ? 2 : 0)
    );
    const rawH = Math.max(1, Math.ceil(opts.size * 1.6) + pad * 2);

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = rawW;
    srcCanvas.height = rawH;
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) {
      return Texture.EMPTY;
    }

    srcCtx.clearRect(0, 0, rawW, rawH);
    srcCtx.imageSmoothingEnabled = false;
    srcCtx.font = fontStr;
    srcCtx.textBaseline = 'top';
    srcCtx.textAlign = 'left';
    srcCtx.fillStyle = FLASH_HEX;
    srcCtx.fillText(text, pad, pad);
    if (opts.bold) {
      // Crisp 1px pixel-bold stamp without blurry synthetic weights
      srcCtx.fillText(text, pad + 1, pad);
    }

    const imgData = srcCtx.getImageData(0, 0, rawW, rawH);
    const data = imgData.data;

    // Binarize alpha and compute tight bounding box
    const mask = new Uint8Array(rawW * rawH);
    let minX = rawW;
    let minY = rawH;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < rawH; y++) {
      const rowOffset = y * rawW;
      for (let x = 0; x < rawW; x++) {
        const idx = rowOffset + x;
        const alpha = data[idx * 4 + 3];
        if (alpha >= ALPHA_THRESHOLD) {
          mask[idx] = 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return Texture.EMPTY;
    }

    const tightW = maxX - minX + 1;
    const tightH = maxY - minY + 1;
    const border = 1;
    const outW = tightW + border * 2;
    const outH = tightH + border * 2;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      return Texture.EMPTY;
    }

    const outImg = outCtx.createImageData(outW, outH);
    const outData = outImg.data;
    const [fillR, fillG, fillB] = hexToRgb(opts.fillHex);
    const [outR, outG, outB] = hexToRgb(opts.outlineHex);
    const neighbors = opts.size === 16 ? NEIGHBORS_8 : NEIGHBORS_4;

    // Pass 1: Stamp 1px crisp pixel outline around foreground pixels
    for (let ty = 0; ty < tightH; ty++) {
      const srcY = minY + ty;
      const srcRow = srcY * rawW;
      for (let tx = 0; tx < tightW; tx++) {
        if (mask[srcRow + minX + tx] !== 1) continue;
        const ox = tx + border;
        const oy = ty + border;

        for (let n = 0; n < neighbors.length; n++) {
          const nx = ox + neighbors[n][0];
          const ny = oy + neighbors[n][1];
          if (nx < 0 || nx >= outW || ny < 0 || ny >= outH) continue;
          const p = (ny * outW + nx) * 4;
          outData[p] = outR;
          outData[p + 1] = outG;
          outData[p + 2] = outB;
          outData[p + 3] = 255;
        }
      }
    }

    // Pass 2: Paint crisp binarized foreground pixels on top
    for (let ty = 0; ty < tightH; ty++) {
      const srcY = minY + ty;
      const srcRow = srcY * rawW;
      for (let tx = 0; tx < tightW; tx++) {
        if (mask[srcRow + minX + tx] !== 1) continue;
        const p = ((ty + border) * outW + (tx + border)) * 4;
        outData[p] = fillR;
        outData[p + 1] = fillG;
        outData[p + 2] = fillB;
        outData[p + 3] = 255;
      }
    }

    outCtx.putImageData(outImg, 0, 0);

    const texture = Texture.from(outCanvas);
    texture.source.scaleMode = 'nearest';
    texture.source.autoGenerateMipmaps = false;
    return texture;
  }
}
