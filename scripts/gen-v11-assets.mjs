import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  CRIMSON_HIT_IDX,
  FLASH_IDX,
  OUTLINE_IDX,
  PALETTE_INDEX_BY_HEX,
  PALETTE_RGB,
} from './art/palette-data.mjs';

const ROOT = process.cwd();
const WEAPONS_DIR = path.join(ROOT, 'public/assets/weapons');
const FX_DIR = path.join(ROOT, 'public/assets/fx');
const MONSTERS_DIR = path.join(ROOT, 'public/assets/monsters');
const PORTRAITS_DIR = path.join(ROOT, 'public/assets/portraits');

function hexToIdx(hex) {
  if (!hex) return -1;
  const idx = PALETTE_INDEX_BY_HEX.get(hex.toUpperCase());
  if (idx === undefined) {
    throw new Error(`[gen-v11-assets] Color "${hex}" is NOT in the 61-color forest palette!`);
  }
  return idx;
}

class IndexedCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.grid = new Int32Array(width * height).fill(-1);
  }

  px(x, y, hex) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    this.grid[iy * this.width + ix] = hex ? hexToIdx(hex) : -1;
  }

  getIdx(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return -1;
    return this.grid[y * this.width + x];
  }

  pxIfEmpty(x, y, hex) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    if (this.grid[iy * this.width + ix] < 0) {
      this.grid[iy * this.width + ix] = hexToIdx(hex);
    }
  }

  rect(x, y, w, h, hex) {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = Math.round(x + w);
    const y1 = Math.round(y + h);
    const idx = hex ? hexToIdx(hex) : -1;
    for (let py = y0; py < y1; py++) {
      if (py < 0 || py >= this.height) continue;
      for (let px = x0; px < x1; px++) {
        if (px < 0 || px >= this.width) continue;
        this.grid[py * this.width + px] = idx;
      }
    }
  }

  circle(cx, cy, r, hex) {
    const idx = hex ? hexToIdx(hex) : -1;
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      if (y < 0 || y >= this.height) continue;
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || x >= this.width) continue;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          this.grid[y * this.width + x] = idx;
        }
      }
    }
  }

  ellipse(cx, cy, rx, ry, hex) {
    const idx = hex ? hexToIdx(hex) : -1;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      if (y < 0 || y >= this.height) continue;
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (x < 0 || x >= this.width) continue;
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          this.grid[y * this.width + x] = idx;
        }
      }
    }
  }

  ring(cx, cy, rMin, rMax, hex) {
    const idx = hexToIdx(hex);
    const rMin2 = rMin * rMin;
    const rMax2 = rMax * rMax;
    for (let y = Math.floor(cy - rMax); y <= Math.ceil(cy + rMax); y++) {
      if (y < 0 || y >= this.height) continue;
      for (let x = Math.floor(cx - rMax); x <= Math.ceil(cx + rMax); x++) {
        if (x < 0 || x >= this.width) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 >= rMin2 && d2 <= rMax2) {
          this.grid[y * this.width + x] = idx;
        }
      }
    }
  }

  line(x0, y0, x1, y1, hex, thickness = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 2;
    const r = (thickness - 1) / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (thickness <= 1) {
        this.px(x, y, hex);
      } else {
        this.circle(x, y, r + 0.35, hex);
      }
    }
  }

  poly(points, hex) {
    if (points.length < 3) return;
    const idx = hexToIdx(hex);
    let minX = this.width;
    let maxX = 0;
    let minY = this.height;
    let maxY = 0;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.height - 1, Math.ceil(maxY));
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(this.width - 1, Math.ceil(maxX));

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const xi = points[i][0];
          const yi = points[i][1];
          const xj = points[j][0];
          const yj = points[j][1];
          const intersect =
            yi > y + 0.1 !== yj > y + 0.1 &&
            x + 0.1 < ((xj - xi) * (y + 0.1 - yi)) / (yj - yi) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) {
          this.grid[y * this.width + x] = idx;
        }
      }
    }
  }

  drawAscii(lines, colorMap, ox = 0, oy = 0) {
    for (let y = 0; y < lines.length; y++) {
      const row = lines[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        const hex = colorMap[ch];
        if (hex) this.px(ox + x, oy + y, hex);
      }
    }
  }

  addOutline(outlineHex = '#3B2621') {
    const outIdx = hexToIdx(outlineHex);
    const next = new Int32Array(this.grid);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const pos = y * this.width + x;
        if (this.grid[pos] >= 0) continue;
        const up = y > 0 && this.grid[(y - 1) * this.width + x] >= 0;
        const dn = y < this.height - 1 && this.grid[(y + 1) * this.width + x] >= 0;
        const lf = x > 0 && this.grid[y * this.width + (x - 1)] >= 0;
        const rt = x < this.width - 1 && this.grid[y * this.width + (x + 1)] >= 0;
        if (up || dn || lf || rt) {
          next[pos] = outIdx;
        }
      }
    }
    this.grid = next;
  }

  upscale(factor) {
    const out = new IndexedCanvas(this.width * factor, this.height * factor);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const v = this.grid[y * this.width + x];
        if (v < 0) continue;
        for (let dy = 0; dy < factor; dy++) {
          for (let dx = 0; dx < factor; dx++) {
            out.grid[(y * factor + dy) * out.width + (x * factor + dx)] = v;
          }
        }
      }
    }
    return out;
  }

  save(outPath) {
    saveIndexedGrid(this.grid, this.width, this.height, outPath);
  }
}

function saveIndexedGrid(grid, width, height, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = grid[y * width + x];
      const p = (y * width + x) * 4;
      if (idx < 0) {
        png.data[p] = 0;
        png.data[p + 1] = 0;
        png.data[p + 2] = 0;
        png.data[p + 3] = 0;
      } else {
        const [r, g, b] = PALETTE_RGB[idx];
        png.data[p] = r;
        png.data[p + 1] = g;
        png.data[p + 2] = b;
        png.data[p + 3] = 255;
      }
    }
  }
  fs.writeFileSync(outPath, PNG.sync.write(png));
}

// ============================================================================
// Pixel-exact sprite frame derivation (matches scripts/art/pixelize.mjs)
// ============================================================================

function addOutlineGrid(grid, width, height) {
  const out = new Int32Array(grid);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pos = y * width + x;
      if (grid[pos] >= 0) continue;
      const up = y > 0 && grid[(y - 1) * width + x] >= 0;
      const dn = y < height - 1 && grid[(y + 1) * width + x] >= 0;
      const lf = x > 0 && grid[y * width + (x - 1)] >= 0;
      const rt = x < width - 1 && grid[y * width + (x + 1)] >= 0;
      if (up || dn || lf || rt) out[pos] = OUTLINE_IDX;
    }
  }
  return out;
}

function stripOuterOutline(grid, width, height) {
  const out = new Int32Array(grid);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pos = y * width + x;
      if (grid[pos] !== OUTLINE_IDX) continue;
      const touchesTransparent =
        y === 0 ||
        y === height - 1 ||
        x === 0 ||
        x === width - 1 ||
        grid[(y - 1) * width + x] < 0 ||
        grid[(y + 1) * width + x] < 0 ||
        grid[y * width + (x - 1)] < 0 ||
        grid[y * width + (x + 1)] < 0;
      if (touchesTransparent) out[pos] = -1;
    }
  }
  return out;
}

function deriveIdle1(grid, width, height) {
  const inner = stripOuterOutline(grid, width, height);
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (inner[y * width + x] >= 0) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY <= minY) return new Int32Array(grid);

  const bodyH = maxY - minY + 1;
  const splitY = minY + Math.floor(bodyH * 0.68);
  const shifted = new Int32Array(width * height).fill(-1);

  for (let y = splitY; y <= maxY; y++) {
    for (let x = 0; x < width; x++) {
      shifted[y * width + x] = inner[y * width + x];
    }
  }
  for (let y = minY; y < splitY; y++) {
    const ny = Math.min(height - 2, y + 1);
    for (let x = 0; x < width; x++) {
      const v = inner[y * width + x];
      if (v >= 0) shifted[ny * width + x] = v;
    }
  }
  return addOutlineGrid(shifted, width, height);
}

function deriveAttackFrame(grid, width, height) {
  const inner = stripOuterOutline(grid, width, height);
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (inner[y * width + x] >= 0) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY <= minY) return new Int32Array(grid);

  const bodyH = maxY - minY + 1;
  const upperCut = minY + Math.floor(bodyH * 0.45);
  const midCut = minY + Math.floor(bodyH * 0.78);
  const lunge = new Int32Array(width * height).fill(-1);

  for (let y = minY; y <= maxY; y++) {
    const shiftX = y < upperCut ? 2 : y < midCut ? 1 : 0;
    const shiftY = y < midCut ? 1 : 0;
    for (let x = 0; x < width; x++) {
      const v = inner[y * width + x];
      if (v < 0) continue;
      const nx = x + shiftX;
      const ny = y + shiftY;
      if (nx >= 1 && nx < width - 1 && ny >= 1 && ny < height - 1) {
        lunge[ny * width + nx] = v;
      }
    }
  }
  return addOutlineGrid(lunge, width, height);
}

function deriveHurtFrames(grid, width, height) {
  const inner = stripOuterOutline(grid, width, height);
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (inner[y * width + x] >= 0) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY <= minY) {
    return { hurt: new Int32Array(grid), flash: new Int32Array(grid) };
  }

  const bodyH = maxY - minY + 1;
  const midY = minY + Math.floor(bodyH * 0.65);
  const recoil = new Int32Array(width * height).fill(-1);

  for (let y = minY; y <= maxY; y++) {
    const shiftX = y < midY ? -1 : 0;
    const shiftY = y < midY ? 1 : 0;
    for (let x = 0; x < width; x++) {
      const v = inner[y * width + x];
      if (v < 0) continue;
      const nx = x + shiftX;
      const ny = y + shiftY;
      if (nx >= 1 && nx < width - 1 && ny >= 1 && ny < height - 1) {
        recoil[ny * width + nx] = v;
      }
    }
  }

  const hurtWithOutline = addOutlineGrid(recoil, width, height);
  for (let y = minY; y < midY; y++) {
    for (let x = width - 2; x >= 1; x--) {
      if (recoil[y * width + x] >= 0) {
        hurtWithOutline[y * width + x] = CRIMSON_HIT_IDX;
        break;
      }
    }
  }

  const flashInner = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < recoil.length; i++) {
    if (recoil[i] >= 0) flashInner[i] = FLASH_IDX;
  }
  const flashWithOutline = addOutlineGrid(flashInner, width, height);

  return { hurt: hurtWithOutline, flash: flashWithOutline };
}

function saveMonsterSet(id, canvas) {
  canvas.addOutline('#3B2621');
  const w = canvas.width;
  const h = canvas.height;
  saveIndexedGrid(canvas.grid, w, h, path.join(MONSTERS_DIR, `${id}_idle0.png`));
  saveIndexedGrid(deriveIdle1(canvas.grid, w, h), w, h, path.join(MONSTERS_DIR, `${id}_idle1.png`));
  saveIndexedGrid(deriveAttackFrame(canvas.grid, w, h), w, h, path.join(MONSTERS_DIR, `${id}_attack.png`));
  const { hurt, flash } = deriveHurtFrames(canvas.grid, w, h);
  saveIndexedGrid(hurt, w, h, path.join(MONSTERS_DIR, `${id}_hurt.png`));
  saveIndexedGrid(flash, w, h, path.join(MONSTERS_DIR, `${id}_flash.png`));
}

// ============================================================================
// PART 1: 18 COOL V1.1 WEAPONS (6 Knight + 6 Mage + 6 Ranger)
// ============================================================================

function genV11Weapons() {
  // --- ACORN KNIGHT (6 weapons) ---

  // 1. knight_acorn_blade (18x12) — 橡果符文剑
  {
    const c = new IndexedCanvas(18, 12);
    c.drawAscii(
      [
        '..................',
        '....oo............',
        '...oGGo...........',
        '...oYYo.ooooooo...',
        '.ooBYYooLLLCCLLoo.',
        'oHHBYYoLBCCCCCLLBo',
        'oHHBYYoLLCCLLLLBBo',
        '.ooBYYooGGGGGGGGoo',
        '...oYYo.ooooooo...',
        '...oGGo...........',
        '....oo............',
        '..................',
      ],
      {
        o: '#3B2621',
        H: '#6E4B36',
        B: '#A87F5A',
        G: '#3F6E3A',
        L: '#86AE4C',
        Y: '#FFD166',
        C: '#A9D8EC',
      }
    );
    c.px(11, 5, '#FFF8E7');
    c.px(15, 5, '#FFF1B8');
    c.save(path.join(WEAPONS_DIR, 'knight_acorn_blade.png'));
  }

  // 2. knight_amber_greatsword (24x14) — 琥珀烈焰巨剑
  {
    const c = new IndexedCanvas(24, 14);
    c.drawAscii(
      [
        '........................',
        '.....ooo................',
        '....oROYo..oOOo..oOOo...',
        '...oROYYooOYYYYOOYYYYoo.',
        '.ooHROYYoOYYWWWWYYYYWWYo',
        'oHHHROYYoOYWWWWWWWWWWWWo',
        'oHHHROYYoOYWWWWWWWWWWWWo',
        '.ooHROYYoOYYWWWWYYYYWWYo',
        '...oROYYooRRRRROORRRRoo.',
        '....oROYo..oRRo..oRRo...',
        '.....ooo................',
        '........................',
      ],
      {
        o: '#3B2621',
        H: '#563A2B',
        R: '#D9584E',
        O: '#E07A3A',
        Y: '#FFD166',
        W: '#FFF1B8',
      },
      0,
      1
    );
    c.px(22, 6, '#FFF8E7');
    c.px(21, 7, '#FFF8E7');
    c.px(14, 6, '#FFF8E7');
    c.save(path.join(WEAPONS_DIR, 'knight_amber_greatsword.png'));
  }

  // 3. knight_thorn_chainsaw (24x14) — 荆棘链锯刃
  {
    const c = new IndexedCanvas(24, 14);
    // Mechanical bark motor housing + emerald saw teeth top/bottom
    c.rect(2, 4, 6, 6, '#6E4B36');
    c.rect(3, 5, 4, 4, '#A87F5A');
    c.rect(1, 5, 2, 4, '#563A2B');
    c.px(5, 6, '#FFD166');
    c.px(5, 7, '#E07A3A');
    // Blade rail
    c.rect(8, 4, 13, 6, '#2C5234');
    c.rect(9, 5, 11, 4, '#3F6E3A');
    c.rect(10, 6, 9, 2, '#DFC9A4');
    c.px(11, 6, '#86AE4C');
    c.px(15, 6, '#86AE4C');
    c.px(19, 6, '#B5CF6A');
    // Rounded nose
    c.rect(21, 5, 2, 4, '#5C8C3E');
    // Jagged emerald & pale-ivory thorn teeth along top & bottom
    for (let x = 9; x <= 20; x += 3) {
      c.px(x, 3, '#B5CF6A');
      c.px(x + 1, 2, '#FFF1B8');
      c.px(x + 1, 10, '#B5CF6A');
      c.px(x, 11, '#86AE4C');
    }
    c.px(22, 4, '#FFF1B8');
    c.px(22, 9, '#B5CF6A');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'knight_thorn_chainsaw.png'));
  }

  // 4. knight_thunder_claymore (26x16) — 雷霆圣树大剑
  {
    const c = new IndexedCanvas(26, 16);
    // Pommel & handle
    c.rect(2, 6, 4, 4, '#2C4466');
    c.px(2, 7, '#FFD166');
    c.px(2, 8, '#FFD166');
    // Winged lightning crossguard
    c.rect(6, 3, 3, 10, '#4F81BD');
    c.rect(7, 4, 1, 8, '#A9D8EC');
    c.px(5, 2, '#FFD166');
    c.px(5, 13, '#FFD166');
    c.px(7, 7, '#FFF8E7');
    c.px(7, 8, '#FFF8E7');
    // Split lightning claymore blade with crackling cyan-white plasma core
    c.rect(9, 4, 12, 8, '#4F81BD');
    c.rect(9, 5, 13, 6, '#93BCE6');
    c.rect(10, 6, 13, 4, '#A9D8EC');
    c.rect(22, 6, 2, 4, '#E4F6FA');
    c.px(24, 7, '#FFF8E7');
    c.px(24, 8, '#FFF8E7');
    // Zigzag lightning core
    const zig = [
      [10, 7], [11, 7], [12, 6], [13, 7], [14, 8], [15, 7],
      [16, 6], [17, 7], [18, 8], [19, 7], [20, 7], [21, 7], [22, 7],
    ];
    for (const [zx, zy] of zig) {
      c.px(zx, zy, '#FFF8E7');
      c.px(zx, zy + 1, '#E4F6FA');
    }
    // Floating electric sparks
    c.px(13, 2, '#E4F6FA');
    c.px(18, 13, '#FFD166');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'knight_thunder_claymore.png'));
  }

  // 5. knight_dawn_prismblade (26x16) — 破晓星穹双光刃
  {
    const c = new IndexedCanvas(26, 16);
    // Elegant celestial hilt
    c.rect(2, 6, 4, 4, '#4A3A6E');
    c.px(2, 7, '#FFD166');
    c.px(2, 8, '#FFF1B8');
    // Star crossguard
    c.rect(6, 2, 3, 12, '#FFD166');
    c.rect(7, 3, 1, 10, '#FFF8E7');
    c.px(8, 7, '#9BE0D8');
    c.px(8, 8, '#E4F6FA');
    // Twin parallel radiant prism blades with glowing slit between them
    c.rect(9, 3, 12, 3, '#A9D8EC');
    c.rect(10, 4, 13, 2, '#E4F6FA');
    c.rect(21, 4, 3, 2, '#FFF8E7');
    c.rect(9, 10, 12, 3, '#FFD166');
    c.rect(10, 10, 13, 2, '#FFF1B8');
    c.rect(21, 10, 3, 2, '#FFF8E7');
    // Floating prism diamond core in the center slit
    c.rect(12, 7, 6, 2, '#9BE0D8');
    c.rect(14, 7, 2, 2, '#FFF8E7');
    c.px(24, 5, '#FFF8E7');
    c.px(24, 10, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'knight_dawn_prismblade.png'));
  }

  // 6. knight_crimson_dragonblade (28x18) — 绯红龙息圣剑 (LEGENDARY)
  {
    const c = new IndexedCanvas(28, 18);
    // Dragon tail pommel + grip
    c.rect(2, 7, 5, 4, '#6A2430');
    c.rect(2, 8, 4, 2, '#FFD166');
    c.px(1, 8, '#FFF1B8');
    // Swept dragon-wing golden-crimson crossguard
    c.poly([[7, 2], [11, 5], [10, 8], [7, 7]], '#D9584E');
    c.poly([[7, 15], [11, 12], [10, 9], [7, 10]], '#D9584E');
    c.rect(7, 5, 3, 8, '#FFD166');
    c.rect(8, 6, 2, 6, '#FFF1B8');
    // Eye gem
    c.px(8, 8, '#A9D8EC');
    c.px(8, 9, '#FFF8E7');
    // Massive serrated crimson-gold dragon blade
    c.poly([[10, 4], [22, 4], [26, 8], [26, 9], [22, 13], [10, 13]], '#A8383E');
    c.poly([[10, 5], [21, 5], [25, 8], [25, 9], [21, 12], [10, 12]], '#D9584E');
    c.poly([[11, 6], [20, 6], [24, 8], [24, 9], [20, 11], [11, 11]], '#F5A84A');
    // Blazing core
    c.rect(11, 8, 12, 2, '#FFD166');
    c.rect(13, 8, 8, 2, '#FFF8E7');
    // Dragon spine flame notches
    c.px(14, 3, '#FFD166');
    c.px(18, 3, '#F5A84A');
    c.px(14, 14, '#FFD166');
    c.px(18, 14, '#F5A84A');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'knight_crimson_dragonblade.png'));
  }

  // --- FIREFLY WEAVER (6 weapons) ---

  // 7. mage_firefly_lantern (18x14) — 萤火灯笼杖
  {
    const c = new IndexedCanvas(18, 14);
    // Curved wooden branch staff
    c.rect(1, 6, 10, 2, '#8A6244');
    c.rect(1, 7, 10, 1, '#563A2B');
    c.px(10, 5, '#8A6244');
    c.px(11, 4, '#6E4B36');
    // Sprouting emerald leaf
    c.rect(8, 3, 3, 2, '#5C8C3E');
    c.px(9, 2, '#B5CF6A');
    // Hanging glowing firefly lantern on right tip
    c.rect(12, 4, 4, 7, '#E07A3A');
    c.rect(13, 5, 2, 5, '#FFD166');
    c.rect(13, 6, 2, 3, '#FFF1B8');
    c.px(14, 7, '#FFF8E7');
    c.rect(12, 3, 4, 1, '#563A2B');
    c.rect(12, 11, 4, 1, '#563A2B');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_firefly_lantern.png'));
  }

  // 8. mage_frost_grimoire (20x18) — 霜晶秘典
  {
    const c = new IndexedCanvas(20, 18);
    // Open floating frost book covers (left & right angled wings)
    c.poly([[2, 4], [10, 6], [10, 15], [2, 13]], '#34506A');
    c.poly([[17, 4], [10, 6], [10, 15], [17, 13]], '#34506A');
    // Crisp parchment/ice pages
    c.poly([[3, 5], [9, 7], [9, 14], [3, 12]], '#E4F6FA');
    c.poly([[16, 5], [11, 7], [11, 14], [16, 12]], '#A9D8EC');
    // Spine
    c.rect(9, 6, 2, 9, '#5F94B8');
    // Glowing frost crystal sigil hovering above open pages
    c.line(10, 1, 10, 9, '#FFF8E7', 1);
    c.line(6, 5, 14, 5, '#A9D8EC', 1);
    c.px(8, 3, '#E4F6FA');
    c.px(12, 3, '#E4F6FA');
    c.px(8, 7, '#E4F6FA');
    c.px(12, 7, '#E4F6FA');
    c.circle(10, 5, 1.4, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_frost_grimoire.png'));
  }

  // 9. mage_storm_scepter (24x14) — 唤雷天穹杖
  {
    const c = new IndexedCanvas(24, 14);
    // Storm-metal shaft
    c.rect(1, 6, 14, 2, '#5F94B8');
    c.rect(1, 7, 14, 1, '#34506A');
    c.rect(5, 5, 2, 4, '#FFD166');
    c.rect(12, 5, 2, 4, '#FFD166');
    // Forked golden lightning crown prongs
    c.line(14, 6, 19, 2, '#FFD166', 2);
    c.line(19, 2, 22, 4, '#FFF1B8', 1);
    c.line(14, 7, 19, 11, '#FFD166', 2);
    c.line(19, 11, 22, 9, '#FFF1B8', 1);
    // Crackling sky-storm orb suspended in fork
    c.circle(18, 6.5, 2.8, '#5F94B8');
    c.circle(18, 6.5, 2.0, '#A9D8EC');
    c.circle(18, 6.5, 1.1, '#FFF8E7');
    c.px(21, 6, '#FFF8E7');
    c.px(22, 7, '#E4F6FA');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_storm_scepter.png'));
  }

  // 10. mage_void_astrolabe (22x22) — 虚空星仪轮
  {
    const c = new IndexedCanvas(22, 22);
    // Outer golden-violet astrolabe ring
    c.ring(10.5, 10.5, 7.2, 9.0, '#8E62AE');
    c.ring(10.5, 10.5, 7.8, 8.6, '#FFD166');
    // Tilted inner orbital ring
    for (let deg = 0; deg < 360; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const ex = Math.cos(a) * 6.5;
      const ey = Math.sin(a) * 3.2;
      const rx = ex * 0.7 - ey * 0.7;
      const ry = ex * 0.7 + ey * 0.7;
      c.px(10.5 + rx, 10.5 + ry, '#C9A2E0');
    }
    // Cardinal star spikes
    c.rect(10, 1, 2, 3, '#FFD166');
    c.rect(10, 18, 2, 3, '#FFD166');
    c.rect(1, 10, 3, 2, '#FFD166');
    c.rect(18, 10, 3, 2, '#FFD166');
    // Glowing void-star core
    c.circle(10.5, 10.5, 3.2, '#4E3366');
    c.circle(10.5, 10.5, 2.1, '#FFD166');
    c.px(10, 10, '#FFF8E7');
    c.px(11, 11, '#FFF1B8');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_void_astrolabe.png'));
  }

  // 11. mage_aurora_prismstaff (26x16) — 极光折射权杖
  {
    const c = new IndexedCanvas(26, 16);
    // Sleek violet-gold staff body
    c.rect(1, 7, 14, 2, '#C9A2E0');
    c.rect(1, 8, 14, 1, '#8E62AE');
    c.rect(3, 6, 2, 4, '#FFD166');
    // Crescent cradle holding floating prism crystal
    c.line(14, 7, 17, 3, '#FFD166', 2);
    c.line(14, 8, 17, 12, '#FFD166', 2);
    // Multi-faceted aurora crystal (teal + violet + gold + white highlight)
    c.poly([[16, 7], [20, 2], [24, 7], [20, 13]], '#4FAFAE');
    c.poly([[17, 7], [20, 3], [22, 7], [20, 11]], '#9BE0D8');
    c.poly([[20, 3], [23, 7], [20, 8]], '#C9A2E0');
    c.poly([[20, 8], [23, 7], [20, 12]], '#FFD166');
    c.rect(19, 6, 2, 3, '#FFF8E7');
    c.px(24, 3, '#FFF1B8');
    c.px(24, 12, '#9BE0D8');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_aurora_prismstaff.png'));
  }

  // 12. mage_genesis_codex (24x20) — 圣树创世圣典 (LEGENDARY)
  {
    const c = new IndexedCanvas(24, 20);
    // Golden radiant sacred halo behind tome
    c.ring(11.5, 9.5, 7.2, 8.6, '#FFD166');
    c.px(11, 1, '#FFF8E7');
    c.px(12, 1, '#FFF8E7');
    c.px(2, 9, '#FFF1B8');
    c.px(21, 9, '#FFF1B8');
    // Ornate emerald & gold sacred grimoire
    c.rect(5, 4, 14, 13, '#3F6E3A');
    c.rect(6, 5, 12, 11, '#86AE4C');
    // Gold filigree border & clasp
    c.rect(5, 4, 14, 1, '#FFD166');
    c.rect(5, 16, 14, 1, '#FFD166');
    c.rect(5, 4, 2, 13, '#E07A3A');
    c.rect(18, 9, 2, 3, '#FFD166');
    // Glowing World Tree crest on cover
    c.rect(11, 11, 2, 4, '#FFF1B8');
    c.circle(11.5, 9, 3, '#FFF1B8');
    c.circle(11.5, 9, 1.8, '#FFF8E7');
    c.px(9, 8, '#B5CF6A');
    c.px(14, 8, '#B5CF6A');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'mage_genesis_codex.png'));
  }

  // --- FEATHER RANGER (6 weapons) ---

  // 13. ranger_leaf_bow (16x22) — 古木叶片长弓
  {
    const c = new IndexedCanvas(16, 22);
    // Bowstring
    c.line(4, 3, 4, 18, '#F4E6CC', 1);
    // Curved wooden bow limbs
    c.line(4, 2, 9, 6, '#8A6244', 2);
    c.line(9, 6, 11, 11, '#A87F5A', 2);
    c.line(11, 11, 9, 15, '#A87F5A', 2);
    c.line(9, 15, 4, 19, '#8A6244', 2);
    // Grip wrap
    c.rect(10, 9, 2, 4, '#B25A2E');
    // Emerald leaf accents at both tips
    c.rect(4, 1, 4, 2, '#86AE4C');
    c.px(6, 1, '#B5CF6A');
    c.rect(4, 19, 4, 2, '#86AE4C');
    c.px(6, 20, '#B5CF6A');
    // Nocked mini leaf arrow hint
    c.line(4, 11, 13, 11, '#DFC9A4', 1);
    c.px(14, 11, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_leaf_bow.png'));
  }

  // 14. ranger_gale_crossbow (22x14) — 疾风三连弩
  {
    const c = new IndexedCanvas(22, 14);
    // Crossbow stock
    c.rect(2, 6, 15, 3, '#6E4B36');
    c.rect(3, 6, 13, 1, '#A87F5A');
    c.rect(2, 8, 3, 3, '#563A2B');
    // Swept teal wind-wing prod limbs
    c.line(14, 6, 10, 2, '#4FAFAE', 2);
    c.line(14, 8, 10, 12, '#4FAFAE', 2);
    c.px(9, 2, '#9BE0D8');
    c.px(9, 12, '#9BE0D8');
    // Bowstring
    c.line(10, 2, 8, 7, '#E4F6FA', 1);
    c.line(10, 12, 8, 7, '#E4F6FA', 1);
    // Triple loaded wind bolts
    c.line(11, 5, 19, 4, '#A9D8EC', 1);
    c.line(11, 7, 20, 7, '#FFF8E7', 1);
    c.line(11, 9, 19, 10, '#A9D8EC', 1);
    c.px(20, 4, '#FFF8E7');
    c.px(20, 10, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_gale_crossbow.png'));
  }

  // 15. ranger_pinecone_cannon (24x16) — 爆裂松果炮
  {
    const c = new IndexedCanvas(24, 16);
    // Wooden shoulder stock & grip
    c.rect(2, 7, 5, 5, '#6E4B36');
    c.rect(3, 8, 3, 3, '#8A6244');
    // Chunky barrel with brass bands
    c.rect(6, 4, 14, 8, '#563A2B');
    c.rect(7, 5, 12, 5, '#8A6244');
    c.rect(8, 5, 10, 2, '#A87F5A');
    // Brass reinforcement rings
    c.rect(8, 4, 2, 8, '#E07A3A');
    c.rect(8, 5, 2, 3, '#FFD166');
    c.rect(14, 4, 2, 8, '#E07A3A');
    c.rect(14, 5, 2, 3, '#FFD166');
    // Flared muzzle with glowing ember core
    c.rect(19, 3, 3, 10, '#E07A3A');
    c.rect(20, 4, 2, 8, '#FFD166');
    c.rect(21, 6, 2, 4, '#D9584E');
    c.px(22, 7, '#FFF1B8');
    c.px(22, 8, '#FFF8E7');
    // Mini pinecone hopper on top
    c.circle(11, 3, 2, '#B25A2E');
    c.px(11, 2, '#E39256');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_pinecone_cannon.png'));
  }

  // 16. ranger_rail_goldbow (22x24) — 磁轨金羽狙击弓
  {
    const c = new IndexedCanvas(22, 24);
    // High-energy cyan plasma bowstring
    c.line(4, 3, 4, 20, '#A9D8EC', 1);
    // Twin-rail armored golden bow arms
    c.line(4, 2, 11, 6, '#FFD166', 2);
    c.line(11, 6, 13, 11, '#E07A3A', 2);
    c.line(13, 12, 11, 17, '#E07A3A', 2);
    c.line(11, 17, 4, 21, '#FFD166', 2);
    // Twin rail accelerator barrel projecting forward
    c.rect(8, 9, 11, 2, '#FFD166');
    c.rect(8, 13, 11, 2, '#FFD166');
    c.rect(10, 9, 9, 1, '#FFF1B8');
    c.rect(10, 14, 9, 1, '#FFF1B8');
    // Glowing cyan-white laser rail core
    c.rect(5, 11, 15, 2, '#A9D8EC');
    c.rect(8, 11, 12, 1, '#FFF8E7');
    c.px(20, 11, '#FFF8E7');
    // Scope sight
    c.rect(11, 7, 3, 2, '#4F81BD');
    c.px(12, 7, '#E4F6FA');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_rail_goldbow.png'));
  }

  // 17. ranger_moon_boomerang (20x20) — 幻影回旋月刃
  {
    const c = new IndexedCanvas(20, 20);
    // Crescent outer cyan-silver blade
    for (let deg = -135; deg <= 135; deg += 3) {
      const a = (deg * Math.PI) / 180;
      for (let r = 5.5; r <= 8.4; r += 0.6) {
        const x = 9.5 + Math.cos(a) * r;
        const y = 9.5 + Math.sin(a) * r;
        const col = r >= 7.5 ? '#FFF8E7' : r >= 6.6 ? '#9BE0D8' : '#4FAFAE';
        c.px(x, y, col);
      }
    }
    // Golden center crescent hub & grip gem
    c.circle(15, 9.5, 2.2, '#FFD166');
    c.px(15, 9, '#FFF8E7');
    c.px(4, 4, '#FFD166');
    c.px(4, 15, '#FFD166');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_moon_boomerang.png'));
  }

  // 18. ranger_skyfall_divinebow (24x26) — 苍穹箭雨神弓 (LEGENDARY)
  {
    const c = new IndexedCanvas(24, 26);
    // Radiant bowstring
    c.line(5, 3, 5, 22, '#FFF1B8', 1);
    // Sweeping celestial wing-bow limbs
    c.poly([[4, 2], [11, 3], [16, 9], [13, 10], [8, 5]], '#FFD166');
    c.poly([[4, 23], [11, 22], [16, 16], [13, 15], [8, 20]], '#FFD166');
    // Feather wing highlights
    c.line(6, 3, 14, 8, '#FFF8E7', 1);
    c.line(6, 22, 14, 17, '#FFF8E7', 1);
    c.line(9, 2, 14, 5, '#A9D8EC', 1);
    c.line(9, 23, 14, 20, '#A9D8EC', 1);
    // Central sky-crystal crest & grip
    c.rect(14, 9, 4, 8, '#5F94B8');
    c.rect(15, 10, 2, 6, '#E4F6FA');
    c.circle(16.5, 12.5, 2.2, '#FFD166');
    c.px(16, 12, '#FFF8E7');
    // Ready divine star arrow
    c.line(5, 12.5, 21, 12.5, '#FFD166', 1);
    c.poly([[19, 10], [23, 12.5], [19, 15]], '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(WEAPONS_DIR, 'ranger_skyfall_divinebow.png'));
  }
}

// ============================================================================
// PART 2: 18 NEW WEAPON & MONSTER COMBAT FX
// ============================================================================

function genV11Fx() {
  // 1. fx/slash_flame.png (38x38) — 炽金宽幅烈焰弧斩
  {
    const c = new IndexedCanvas(38, 38);
    for (let deg = -82; deg <= 82; deg += 1.2) {
      const rad = (deg * Math.PI) / 180;
      const flutter = Math.sin(deg * 0.25) * 1.4;
      for (let r = 9; r <= 17 + flutter; r += 0.7) {
        const x = 13 + Math.cos(rad) * r;
        const y = 19 + Math.sin(rad) * r;
        const col =
          r >= 15.5 ? '#FFF8E7' : r >= 13.5 ? '#FFD166' : r >= 11.2 ? '#E07A3A' : '#D9584E';
        c.px(x, y, col);
      }
    }
    // Flame embers
    for (const [ex, ey] of [[28, 7], [32, 14], [31, 24], [26, 31]]) {
      c.rect(ex, ey, 2, 2, '#FFD166');
      c.px(ex, ey, '#FFF8E7');
    }
    c.save(path.join(FX_DIR, 'slash_flame.png'));
  }

  // 2. fx/slash_thorn.png (36x36) — 翠绿锯齿交叉裂痕
  {
    const c = new IndexedCanvas(36, 36);
    for (let i = 0; i <= 26; i++) {
      const jag = i % 3 === 0 ? 1 : 0;
      c.circle(5 + i, 5 + i + jag, 2.0, '#2C5234');
      c.circle(5 + i, 5 + i + jag, 1.2, '#86AE4C');
      c.px(5 + i, 5 + i + jag, '#FFF1B8');

      c.circle(30 - i, 5 + i - jag, 2.0, '#2C5234');
      c.circle(30 - i, 5 + i - jag, 1.2, '#B5CF6A');
      c.px(30 - i, 5 + i - jag, '#FFF8E7');
    }
    // Thorn spikes bursting out
    for (const [sx, sy] of [[18, 4], [18, 31], [4, 18], [31, 18]]) {
      c.rect(sx - 1, sy - 1, 3, 3, '#B5CF6A');
      c.px(sx, sy, '#FFF8E7');
    }
    c.save(path.join(FX_DIR, 'slash_thorn.png'));
  }

  // 3. fx/lightning_arc.png (32x14) — 青白像素折线闪电
  {
    const c = new IndexedCanvas(32, 14);
    const pts = [
      [1, 7], [6, 3], [11, 10], [17, 2], [22, 9], [27, 4], [30, 7],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], '#5F94B8', 3);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], '#A9D8EC', 2);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], '#FFF8E7', 1);
    }
    c.save(path.join(FX_DIR, 'lightning_arc.png'));
  }

  // 4. fx/slash_cross.png (40x40) — 双层青金交叉十字光斩
  {
    const c = new IndexedCanvas(40, 40);
    // Horizontal & vertical radiant prism blades
    c.poly([[2, 19], [20, 14], [38, 19], [20, 25]], '#9BE0D8');
    c.poly([[5, 19], [20, 16], [35, 19], [20, 23]], '#E4F6FA');
    c.poly([[19, 2], [25, 20], [19, 38], [14, 20]], '#FFD166');
    c.poly([[19, 5], [23, 20], [19, 35], [16, 20]], '#FFF1B8');
    // Diagonal prism accents
    c.line(8, 8, 32, 32, '#A9D8EC', 2);
    c.line(32, 8, 8, 32, '#FFD166', 2);
    c.circle(19.5, 19.5, 4, '#FFF8E7');
    c.save(path.join(FX_DIR, 'slash_cross.png'));
  }

  // 5. fx/slash_dragon.png (44x44) — 绯红金焰龙息巨斩
  {
    const c = new IndexedCanvas(44, 44);
    for (let deg = -92; deg <= 92; deg += 1.1) {
      const rad = (deg * Math.PI) / 180;
      const wave = Math.sin(deg * 0.22) * 1.8;
      for (let r = 10; r <= 20 + wave; r += 0.7) {
        const x = 15 + Math.cos(rad) * r;
        const y = 22 + Math.sin(rad) * r;
        const col =
          r >= 18.5
            ? '#FFF8E7'
            : r >= 16
              ? '#FFD166'
              : r >= 13.5
                ? '#D9584E'
                : '#A8383E';
        c.px(x, y, col);
      }
    }
    // Dragon fire sparks
    for (const [sx, sy] of [[34, 8], [38, 17], [38, 27], [33, 35], [27, 4]]) {
      c.circle(sx, sy, 1.5, '#FFD166');
      c.px(sx, sy, '#FFF8E7');
    }
    c.save(path.join(FX_DIR, 'slash_dragon.png'));
  }

  // 6. fx/orb_frost.png (14x14) — 冰蓝八角霜晶弹
  {
    const c = new IndexedCanvas(14, 14);
    c.poly([[6.5, 1], [12, 6.5], [6.5, 12], [1, 6.5]], '#5F94B8');
    c.poly([[6.5, 2], [11, 6.5], [6.5, 11], [2, 6.5]], '#A9D8EC');
    c.rect(5, 5, 4, 4, '#E4F6FA');
    c.rect(6, 6, 2, 2, '#FFF8E7');
    c.px(3, 3, '#E4F6FA');
    c.px(10, 3, '#E4F6FA');
    c.px(3, 10, '#E4F6FA');
    c.px(10, 10, '#E4F6FA');
    c.addOutline('#34506A');
    c.save(path.join(FX_DIR, 'orb_frost.png'));
  }

  // 7. fx/burst_frost.png (36x36) — 像素霜花冰环裂纹
  {
    const c = new IndexedCanvas(36, 36);
    c.ring(17.5, 17.5, 13.5, 16.0, '#5F94B8');
    c.ring(17.5, 17.5, 11.5, 13.5, '#A9D8EC');
    c.ring(17.5, 17.5, 6.0, 7.5, '#E4F6FA');
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      c.line(
        17.5 + Math.cos(a) * 3,
        17.5 + Math.sin(a) * 3,
        17.5 + Math.cos(a) * 16,
        17.5 + Math.sin(a) * 16,
        '#E4F6FA',
        2
      );
      c.line(
        17.5 + Math.cos(a) * 4,
        17.5 + Math.sin(a) * 4,
        17.5 + Math.cos(a) * 15,
        17.5 + Math.sin(a) * 15,
        '#FFF8E7',
        1
      );
    }
    c.circle(17.5, 17.5, 3, '#FFF8E7');
    c.save(path.join(FX_DIR, 'burst_frost.png'));
  }

  // 8. fx/pillar_thunder.png (24x64) — 贯顶像素落雷柱
  {
    const c = new IndexedCanvas(24, 64);
    // Outer blue aura column
    c.rect(6, 0, 12, 58, '#4F81BD');
    c.rect(8, 0, 8, 58, '#A9D8EC');
    c.rect(10, 0, 4, 58, '#FFF8E7');
    // Jagged electric side bolts
    for (let y = 4; y < 54; y += 10) {
      const side = (y / 10) % 2 === 0 ? -1 : 1;
      c.line(12, y, 12 + side * 8, y + 4, '#E4F6FA', 1);
      c.line(12 + side * 8, y + 4, 12 + side * 4, y + 8, '#FFD166', 1);
    }
    // Impact ground ring
    c.ellipse(11.5, 58, 10, 4, '#FFD166');
    c.ellipse(11.5, 58, 7, 2.5, '#FFF8E7');
    c.save(path.join(FX_DIR, 'pillar_thunder.png'));
  }

  // 9. fx/orb_void.png (14x14) — 紫金双螺旋星轨球
  {
    const c = new IndexedCanvas(14, 14);
    c.ring(6.5, 6.5, 4.5, 6.0, '#4E3366');
    c.circle(6.5, 6.5, 4.4, '#8E62AE');
    c.circle(6.5, 6.5, 2.8, '#C9A2E0');
    c.circle(6.5, 6.5, 1.5, '#FFF8E7');
    // Twin golden orbiting satellites
    c.rect(1, 2, 2, 2, '#FFD166');
    c.rect(11, 10, 2, 2, '#FFD166');
    c.save(path.join(FX_DIR, 'orb_void.png'));
  }

  // 10. fx/burst_aurora.png (36x36) — 折射棱镜多边形星爆
  {
    const c = new IndexedCanvas(36, 36);
    c.ring(17.5, 17.5, 13, 15.5, '#4FAFAE');
    c.ring(17.5, 17.5, 9.5, 12, '#C9A2E0');
    c.ring(17.5, 17.5, 6, 8, '#FFD166');
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const col = i % 3 === 0 ? '#9BE0D8' : i % 3 === 1 ? '#C9A2E0' : '#FFD166';
      c.line(17.5, 17.5, 17.5 + Math.cos(a) * 16, 17.5 + Math.sin(a) * 16, col, 2);
    }
    c.poly([[17.5, 11], [24, 17.5], [17.5, 24], [11, 17.5]], '#FFF8E7');
    c.save(path.join(FX_DIR, 'burst_aurora.png'));
  }

  // 11. fx/burst_genesis.png (44x44) — 圣树创世星陨冲击波
  {
    const c = new IndexedCanvas(44, 44);
    c.ring(21.5, 21.5, 17.5, 20.5, '#5C8C3E');
    c.ring(21.5, 21.5, 14.5, 17.0, '#FFD166');
    c.ring(21.5, 21.5, 10.0, 12.2, '#FFF1B8');
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      c.line(
        21.5 + Math.cos(a) * 6,
        21.5 + Math.sin(a) * 6,
        21.5 + Math.cos(a) * 20,
        21.5 + Math.sin(a) * 20,
        i % 2 === 0 ? '#FFF8E7' : '#B5CF6A',
        2
      );
    }
    c.circle(21.5, 21.5, 6.5, '#FFD166');
    c.circle(21.5, 21.5, 4.0, '#FFF8E7');
    c.save(path.join(FX_DIR, 'burst_genesis.png'));
  }

  // 12. fx/arrow_gale.png (16x7) — 青白风刃短箭
  {
    const c = new IndexedCanvas(16, 7);
    c.drawAscii(
      [
        '..........oo....',
        '.oo......oCCo...',
        'oTTooooooCWWCo..',
        'oCCWWWWWWWWWWWo.',
        'oTTooooooCWWCo..',
        '.oo......oCCo...',
        '..........oo....',
      ],
      { o: '#2D6B6E', T: '#4FAFAE', C: '#9BE0D8', W: '#E4F6FA' }
    );
    c.px(14, 3, '#FFF8E7');
    c.save(path.join(FX_DIR, 'arrow_gale.png'));
  }

  // 13. fx/proj_pinecone.png (16x16) — 滚动燃烧巨型松果弹
  {
    const c = new IndexedCanvas(16, 16);
    c.circle(7.5, 7.5, 6.2, '#6B3320');
    c.circle(7.5, 7.5, 5.2, '#B25A2E');
    c.circle(7, 7, 3.8, '#E39256');
    // Pinecone scale diamond pattern
    for (const [sx, sy] of [[5, 5], [9, 5], [7, 7], [5, 9], [9, 9]]) {
      c.px(sx, sy, '#3B2621');
      c.px(sx + 1, sy, '#FFD166');
    }
    // Fiery rim sparks
    c.px(3, 3, '#FFD166');
    c.px(12, 4, '#FFF1B8');
    c.px(4, 12, '#D9584E');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_pinecone.png'));
  }

  // 14. fx/burst_explosion.png (42x42) — 像素多层爆破火球冲击环
  {
    const c = new IndexedCanvas(42, 42);
    c.ring(20.5, 20.5, 16, 19.5, '#A8383E');
    c.ring(20.5, 20.5, 12.5, 16.5, '#D9584E');
    c.circle(20.5, 20.5, 12.5, '#E07A3A');
    c.circle(20.5, 20.5, 9.5, '#F5A84A');
    c.circle(20.5, 20.5, 6.5, '#FFD166');
    c.circle(20.5, 20.5, 3.6, '#FFF8E7');
    // Jagged fiery burst puffs around perimeter
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.2;
      c.circle(20.5 + Math.cos(a) * 14, 20.5 + Math.sin(a) * 14, 3.2, '#F5A84A');
      c.circle(20.5 + Math.cos(a) * 14, 20.5 + Math.sin(a) * 14, 1.8, '#FFF1B8');
    }
    c.save(path.join(FX_DIR, 'burst_explosion.png'));
  }

  // 15. fx/proj_moonblade.png (18x18) — 旋转青金弯月刃
  {
    const c = new IndexedCanvas(18, 18);
    for (let deg = -140; deg <= 140; deg += 3) {
      const a = (deg * Math.PI) / 180;
      for (let r = 5.0; r <= 7.8; r += 0.6) {
        const x = 8.5 + Math.cos(a) * r;
        const y = 8.5 + Math.sin(a) * r;
        c.px(x, y, r >= 7.0 ? '#FFF8E7' : r >= 6.0 ? '#9BE0D8' : '#4FAFAE');
      }
    }
    c.circle(13.5, 8.5, 1.8, '#FFD166');
    c.save(path.join(FX_DIR, 'proj_moonblade.png'));
  }

  // 16. fx/burst_skyfall.png (38x38) — 苍穹箭雨连环金色光柱爆点
  {
    const c = new IndexedCanvas(38, 38);
    // Vertical golden skybeam shaft + ground burst ring
    c.rect(14, 1, 10, 28, '#E07A3A');
    c.rect(16, 1, 6, 28, '#FFD166');
    c.rect(18, 1, 2, 28, '#FFF8E7');
    c.ellipse(18.5, 29, 15, 6, '#E07A3A');
    c.ellipse(18.5, 29, 11, 4.5, '#FFD166');
    c.ellipse(18.5, 29, 6, 2.5, '#FFF8E7');
    // Radiant falling star motes
    for (const [mx, my] of [[7, 12], [30, 10], [9, 22], [29, 21]]) {
      c.rect(mx, my, 2, 4, '#FFF1B8');
    }
    c.save(path.join(FX_DIR, 'burst_skyfall.png'));
  }

  // 17. fx/proj_pollen.png (12x12) — 诡辩花粉灵吐出的发光花粉球
  {
    const c = new IndexedCanvas(12, 12);
    c.circle(5.5, 5.5, 4.4, '#E07A3A');
    c.circle(5.5, 5.5, 3.4, '#FFD166');
    c.circle(5.5, 5.5, 2.1, '#FFF1B8');
    c.px(5, 5, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_pollen.png'));
  }

  // 18. fx/spore_ring.png (36x36) — 回声毒菇怪紫色孢子震荡波
  {
    const c = new IndexedCanvas(36, 36);
    c.ring(17.5, 17.5, 13.5, 16.0, '#4E3366');
    c.ring(17.5, 17.5, 11.2, 14.0, '#B8506A');
    c.ring(17.5, 17.5, 9.5, 11.5, '#E07A8E');
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      c.circle(17.5 + Math.cos(a) * 12.5, 17.5 + Math.sin(a) * 12.5, 2.0, '#F7B3BE');
      c.px(17.5 + Math.cos(a) * 12.5, 17.5 + Math.sin(a) * 12.5, '#FFF8E7');
    }
    c.save(path.join(FX_DIR, 'spore_ring.png'));
  }
}

// ============================================================================
// PART 3: 9 NEW MONSTERS x 5 FRAMES = 45 PNGs (24x24 Normal / 40x40 Elite)
// ============================================================================

function genV11Monsters() {
  // 1. mushroom_goblin (24x24, L1 Normal) — 回声毒菇怪 (Blossom #E07A8E/#F7B3BE)
  {
    const c = new IndexedCanvas(24, 24);
    // Stubby cream mushroom stalk body + feet
    c.ellipse(12, 16.5, 5.5, 5.0, '#DFC9A4');
    c.ellipse(12, 16, 4.5, 4.0, '#F4E6CC');
    c.rect(7, 20, 4, 2, '#B8946A');
    c.rect(13, 20, 4, 2, '#B8946A');
    // Plump blossom-pink toxic mushroom cap
    c.ellipse(12, 9.5, 9.2, 5.8, '#B8506A');
    c.ellipse(12, 8.8, 8.6, 5.0, '#E07A8E');
    c.ellipse(11, 7.5, 6.2, 3.0, '#F7B3BE');
    // Glowing pale cream spots on cap
    c.circle(7, 8, 1.5, '#FFF1B8');
    c.circle(13, 6, 1.8, '#FFF8E7');
    c.circle(17, 9.5, 1.4, '#FFF1B8');
    // Under-cap gills shadow
    c.rect(6, 13, 12, 1, '#7A5638');
    // Mischievous glowing eyes & cheeky grin (facing right)
    c.rect(10, 15, 2, 2, '#3B2621');
    c.px(11, 15, '#FFF8E7');
    c.rect(15, 15, 2, 2, '#3B2621');
    c.px(16, 15, '#FFF8E7');
    c.rect(12, 18, 3, 1, '#B8506A');
    saveMonsterSet('mushroom_goblin', c);
  }

  // 2. mole_nitpicker (24x24, L1 Normal) — 钻地挑刺鼹 (Parchment #DFC9A4/#B8946A)
  {
    const c = new IndexedCanvas(24, 24);
    // Chubby warm-brown & parchment mole body
    c.ellipse(11.5, 14.5, 7.5, 6.5, '#6E4B36');
    c.ellipse(11.5, 13.8, 6.5, 5.5, '#8A6244');
    // Pale parchment belly & snout
    c.ellipse(13, 16.5, 4.5, 3.8, '#DFC9A4');
    c.ellipse(13, 16, 3.2, 2.5, '#F4E6CC');
    // Hard-hat mining helmet with tiny glowing lamp!
    c.ellipse(11.5, 8.5, 6.2, 3.2, '#C2973F');
    c.ellipse(11.5, 7.8, 5.2, 2.2, '#FFD166');
    c.rect(15, 6, 3, 3, '#FFF1B8');
    c.px(17, 7, '#FFF8E7');
    // Cute pink star-nose pointing right + sharp digging claws
    c.rect(17, 13, 3, 2, '#E07A8E');
    c.px(19, 13, '#F7B3BE');
    // Nitpicking monocle eye
    c.rect(13, 11, 3, 3, '#A9D8EC');
    c.px(14, 12, '#3B2621');
    c.px(13, 11, '#FFF8E7');
    // Big digging claws in front
    c.rect(16, 17, 4, 3, '#DFC9A4');
    c.px(20, 17, '#FFF8E7');
    c.px(20, 19, '#FFF8E7');
    c.rect(7, 20, 4, 2, '#563A2B');
    c.rect(13, 20, 4, 2, '#563A2B');
    saveMonsterSet('mole_nitpicker', c);
  }

  // 3. root_golem (40x40, L1 Elite) — 古根石像鬼 (Moss+Glow #86AE4C/#FFD166)
  {
    const c = new IndexedCanvas(40, 40);
    // Massive gnarled trunk legs
    c.rect(10, 29, 7, 9, '#563A2B');
    c.rect(11, 29, 5, 8, '#6E4B36');
    c.rect(23, 29, 7, 9, '#563A2B');
    c.rect(24, 29, 5, 8, '#6E4B36');
    // Broad ancient root torso
    c.ellipse(20, 21, 12, 11, '#563A2B');
    c.ellipse(20, 20, 10.5, 9.5, '#6E4B36');
    c.ellipse(19, 18, 8, 6.5, '#8A6244');
    // Thick lush moss shoulders & horned root crown
    c.ellipse(11, 13, 6.5, 4.5, '#3F6E3A');
    c.ellipse(11, 12, 5.2, 3.2, '#86AE4C');
    c.ellipse(10, 11, 3.0, 1.8, '#B5CF6A');
    c.ellipse(29, 13, 6.5, 4.5, '#3F6E3A');
    c.ellipse(29, 12, 5.2, 3.2, '#86AE4C');
    c.ellipse(28, 11, 3.0, 1.8, '#B5CF6A');
    // Crown horns
    c.poly([[14, 11], [10, 3], [17, 9]], '#6E4B36');
    c.poly([[26, 11], [30, 3], [23, 9]], '#6E4B36');
    c.ellipse(20, 10, 7, 4.5, '#5C8C3E');
    c.ellipse(20, 9, 5, 2.8, '#86AE4C');
    // Heavy swinging root fists
    c.ellipse(6, 23, 4.5, 6.5, '#563A2B');
    c.ellipse(6, 22, 3.5, 5.2, '#8A6244');
    c.ellipse(34, 24, 5.0, 7.0, '#563A2B');
    c.ellipse(34, 23, 3.8, 5.5, '#8A6244');
    c.rect(32, 27, 5, 3, '#A87F5A');
    // Glowing amber-gold rune eyes & chest core!
    c.rect(16, 14, 4, 3, '#E07A3A');
    c.rect(17, 14, 2, 2, '#FFF1B8');
    c.rect(24, 14, 4, 3, '#E07A3A');
    c.rect(25, 14, 2, 2, '#FFF1B8');
    // Glowing runic chest core
    c.circle(21, 23, 4.0, '#E07A3A');
    c.circle(21, 23, 2.8, '#FFD166');
    c.circle(21, 23, 1.5, '#FFF8E7');
    saveMonsterSet('root_golem', c);
  }

  // 4. thorn_beetle (24x24, L2 Normal) — 硬壳甲虫 (Knight+Sky #4F81BD/#A9D8EC)
  {
    const c = new IndexedCanvas(24, 24);
    // Stubby dark legs underneath
    c.rect(5, 19, 3, 3, '#2C4466');
    c.rect(10, 19, 3, 3, '#2C4466');
    c.rect(15, 19, 3, 3, '#2C4466');
    // Shiny armored beetle carapace dome
    c.ellipse(11, 14.5, 8.2, 6.0, '#2C4466');
    c.ellipse(11, 13.5, 7.5, 5.2, '#4F81BD');
    c.ellipse(10, 11.8, 5.8, 3.2, '#93BCE6');
    // Specular metallic glint strip across shell
    c.rect(7, 10, 6, 2, '#A9D8EC');
    c.rect(8, 10, 3, 1, '#E4F6FA');
    // Sharp dorsal spikes on shell
    c.poly([[7, 9], [6, 5], [9, 8]], '#A9D8EC');
    c.poly([[12, 8], [12, 4], [14, 8]], '#E4F6FA');
    // Armored head & upward rhino-beetle horn pointing right
    c.ellipse(17.5, 15.5, 3.5, 3.5, '#2C4466');
    c.poly([[18, 14], [22, 9], [21, 15]], '#FFD166');
    c.px(21, 10, '#FFF8E7');
    // Bright amber eye
    c.rect(17, 14, 2, 2, '#FFD166');
    c.px(18, 14, '#FFF8E7');
    saveMonsterSet('thorn_beetle', c);
  }

  // 5. vine_bat (24x24, L2 Normal) — 回音垂藤蝠 (Mage #8E62AE/#C9A2E0)
  {
    const c = new IndexedCanvas(24, 24);
    // Wide spread scalloped purple bat wings
    c.poly([[11, 11], [2, 6], [2, 13], [6, 12], [8, 15]], '#4E3366');
    c.poly([[11, 11], [3, 8], [4, 12], [8, 13]], '#8E62AE');
    c.poly([[13, 11], [22, 6], [22, 13], [18, 12], [16, 15]], '#4E3366');
    c.poly([[13, 11], [21, 8], [20, 12], [16, 13]], '#8E62AE');
    // Fluffy round bat head/body
    c.circle(12, 12.5, 4.8, '#8E62AE');
    c.circle(12, 11.8, 3.6, '#C9A2E0');
    // Big pointed ears
    c.poly([[8, 9], [7, 4], [11, 8]], '#8E62AE');
    c.px(8, 6, '#F7B3BE');
    c.poly([[16, 9], [17, 4], [13, 8]], '#8E62AE');
    c.px(16, 6, '#F7B3BE');
    // Bright yellow glowing eyes & tiny fangs
    c.rect(10, 11, 2, 2, '#FFD166');
    c.px(11, 11, '#FFF8E7');
    c.rect(14, 11, 2, 2, '#FFD166');
    c.px(15, 11, '#FFF8E7');
    c.px(11, 15, '#FFF8E7');
    c.px(14, 15, '#FFF8E7');
    // Trailing emerald vine tendrils below
    c.line(10, 17, 9, 21, '#5C8C3E', 1);
    c.line(14, 17, 15, 21, '#86AE4C', 1);
    c.px(15, 20, '#B5CF6A');
    saveMonsterSet('vine_bat', c);
  }

  // 6. pollen_wisp (24x24, L3 Normal) — 诡辩花粉灵 (Glow #FFD166/#FFF1B8)
  {
    const c = new IndexedCanvas(24, 24);
    // Floating golden dandelion-pollen puff body
    c.circle(12, 13, 7.0, '#E07A3A');
    c.circle(12, 12.5, 6.2, '#F5A84A');
    c.circle(12, 12, 5.2, '#FFD166');
    c.circle(11.5, 11, 3.6, '#FFF1B8');
    // Crown of dandelion petals / golden puff tufts
    for (const [tx, ty] of [[6, 7], [9, 5], [12, 4], [15, 5], [18, 7]]) {
      c.circle(tx, ty, 1.8, '#FFF1B8');
      c.px(tx, ty, '#FFF8E7');
    }
    // Floating leaf collar underneath
    c.ellipse(12, 19, 4.5, 1.8, '#5C8C3E');
    c.rect(10, 18, 4, 1, '#B5CF6A');
    // Playful smug eyes & little mouth
    c.rect(10, 11, 2, 2, '#3B2621');
    c.px(11, 11, '#FFF8E7');
    c.rect(15, 11, 2, 2, '#3B2621');
    c.px(16, 11, '#FFF8E7');
    c.rect(12, 14, 3, 1, '#E07A3A');
    // Orbiting pollen specks
    c.px(3, 12, '#FFF1B8');
    c.px(20, 13, '#FFF8E7');
    saveMonsterSet('pollen_wisp', c);
  }

  // 7. chameleon_sophist (24x24, L3 Normal) — 诡辩变色蜥 (Teal+Blossom #9BE0D8/#E07A8E)
  {
    const c = new IndexedCanvas(24, 24);
    // Curled spiral tail on left
    c.ring(6, 17, 2.0, 3.6, '#2D6B6E');
    c.ring(6, 17, 2.3, 3.1, '#4FAFAE');
    // Sleek chameleon body with teal-to-blossom camouflage stripes
    c.ellipse(12.5, 14.5, 6.0, 4.8, '#4FAFAE');
    c.ellipse(12.5, 13.8, 5.2, 3.8, '#9BE0D8');
    c.rect(10, 11, 2, 6, '#E07A8E');
    c.rect(14, 11, 2, 6, '#F7B3BE');
    // Crested helmet head facing right
    c.poly([[13, 9], [16, 5], [20, 11], [19, 15], [14, 14]], '#4FAFAE');
    c.poly([[15, 7], [18, 10], [17, 13], [14, 11]], '#9BE0D8');
    // Spiky dorsal ridge
    c.px(9, 9, '#FFD166');
    c.px(11, 8, '#FFD166');
    c.px(13, 8, '#FFD166');
    // Big turret eye
    c.circle(17, 10.5, 2.2, '#FFF1B8');
    c.px(17, 10, '#3B2621');
    c.px(18, 10, '#D9584E');
    // Curled pink tongue flicking out right
    c.line(19, 13, 22, 13, '#E07A8E', 1);
    c.px(22, 12, '#F7B3BE');
    // Feet
    c.rect(9, 19, 3, 3, '#2D6B6E');
    c.rect(15, 19, 3, 3, '#2D6B6E');
    saveMonsterSet('chameleon_sophist', c);
  }

  // 8. hornet_heckler (40x40, L3 Elite) — 毒舌大胡蜂 (Crimson+Gold #D9584E/#FFD166)
  {
    const c = new IndexedCanvas(40, 40);
    // Translucent-look pale sky-blue double pixel wings
    c.ellipse(13, 12, 8.5, 4.5, '#5F94B8');
    c.ellipse(13, 11, 7.2, 3.5, '#A9D8EC');
    c.ellipse(12, 10, 4.5, 2.0, '#E4F6FA');
    c.ellipse(24, 10, 7.5, 4.0, '#5F94B8');
    c.ellipse(24, 9, 6.2, 3.0, '#A9D8EC');
    c.ellipse(24, 8, 3.5, 1.6, '#E4F6FA');
    // Striped crimson & gold abdomen with wicked stinger on lower-left
    c.ellipse(14, 26, 8.5, 6.2, '#6A2430');
    c.ellipse(14, 25, 7.5, 5.2, '#D9584E');
    // Bold golden warning stripes
    c.rect(9, 21, 3, 9, '#FFD166');
    c.rect(15, 20, 3, 10, '#FFD166');
    c.rect(10, 22, 1, 5, '#FFF1B8');
    c.rect(16, 21, 1, 5, '#FFF1B8');
    // Stinger spike
    c.poly([[7, 27], [2, 32], [9, 30]], '#FFF8E7');
    // Armored thorax
    c.circle(23, 21, 6.8, '#A8383E');
    c.circle(23, 20, 5.5, '#D9584E');
    c.ellipse(23, 17, 4.5, 2.2, '#FFD166');
    // Fierce hornet head facing right + antennae + mandibles
    c.circle(30, 19, 5.8, '#A8383E');
    c.circle(30, 18.5, 4.8, '#FFD166');
    // Fierce crimson-glow compound eyes
    c.ellipse(32, 18, 2.4, 3.0, '#6A2430');
    c.rect(32, 17, 2, 2, '#FFF1B8');
    // Sharp antennae
    c.line(29, 13, 33, 7, '#3B2621', 2);
    c.line(31, 13, 36, 9, '#3B2621', 2);
    c.px(33, 7, '#FFD166');
    c.px(36, 9, '#FFD166');
    // Mandibles
    c.poly([[31, 24], [36, 26], [33, 22]], '#FFF8E7');
    saveMonsterSet('hornet_heckler', c);
  }

  // 9. cloud_crow (24x24, L4 Normal) — 云雾乌鸦 (Sky+Light #E4F6FA/#5F94B8)
  {
    const c = new IndexedCanvas(24, 24);
    // Swept sky-mist wings in swooping silhouette
    c.poly([[11, 11], [2, 5], [4, 13], [9, 14]], '#34506A');
    c.poly([[11, 11], [4, 7], [6, 12], [10, 13]], '#5F94B8');
    c.line(4, 6, 9, 10, '#E4F6FA', 1);
    // Tail wind feathers
    c.poly([[7, 16], [2, 19], [5, 21], [10, 18]], '#5F94B8');
    c.px(3, 19, '#A9D8EC');
    // Plump pale cloud-feathered body
    c.ellipse(12.5, 14, 5.5, 4.8, '#5F94B8');
    c.ellipse(13, 13.5, 4.5, 3.8, '#A9D8EC');
    c.ellipse(13.5, 13, 3.2, 2.5, '#E4F6FA');
    // Crow head crest + sharp golden beak
    c.circle(16, 10, 3.6, '#34506A');
    c.circle(16, 9.5, 2.6, '#5F94B8');
    c.px(14, 7, '#E4F6FA');
    c.poly([[18, 9], [22, 10.5], [18, 12]], '#FFD166');
    c.px(20, 10, '#FFF8E7');
    // Sharp glowing eye
    c.rect(16, 9, 2, 2, '#FFF8E7');
    c.px(17, 9, '#D9584E');
    // Talons
    c.rect(11, 19, 2, 2, '#E07A3A');
    c.rect(15, 19, 2, 2, '#E07A3A');
    saveMonsterSet('cloud_crow', c);
  }
}

// ============================================================================
// PART 4: 3 HERO BUST PORTRAITS (160x180, crafted at 80x90 -> crisp 2x upscale)
// ============================================================================

function drawPortraitEyes(c, lx, rx, y, irisDark, irisBright) {
  // Left eye (facing slightly right, 3/4 view)
  c.rect(lx, y, 6, 7, '#3B2621');
  c.rect(lx + 1, y + 1, 4, 5, '#FFF8E7');
  c.rect(lx + 2, y + 1, 3, 5, irisDark);
  c.rect(lx + 2, y + 3, 3, 2, irisBright);
  c.rect(lx + 2, y + 1, 2, 2, '#FFF8E7'); // top-left specular sparkle
  c.px(lx + 4, y + 4, '#FFF1B8'); // lower glint

  // Right eye (slightly narrower in 3/4 perspective)
  c.rect(rx, y, 5, 7, '#3B2621');
  c.rect(rx + 1, y + 1, 3, 5, '#FFF8E7');
  c.rect(rx + 1, y + 1, 3, 5, irisDark);
  c.rect(rx + 1, y + 3, 3, 2, irisBright);
  c.rect(rx + 1, y + 1, 2, 2, '#FFF8E7');
  c.px(rx + 3, y + 4, '#FFF1B8');
}

function genV11Portraits() {
  // 1. Acorn Knight Bust Portrait (80x90 -> 160x180)
  {
    const c = new IndexedCanvas(80, 90);

    // Flowing crimson-gold battle cape billowing behind shoulders
    c.poly([[8, 56], [28, 52], [26, 88], [4, 88]], '#6A2430');
    c.poly([[10, 58], [26, 54], [24, 88], [7, 88]], '#A8383E');
    c.poly([[12, 62], [22, 58], [18, 86], [9, 86]], '#D9584E');
    c.line(8, 57, 5, 87, '#FFD166', 2);

    // Broadsword blade peeking heroically behind right shoulder
    c.poly([[52, 46], [68, 18], [73, 22], [58, 50]], '#A9D8EC');
    c.poly([[54, 46], [69, 20], [71, 22], [57, 48]], '#FFF8E7');
    c.line(54, 48, 67, 56, '#FFD166', 3);
    c.px(60, 52, '#FFF8E7');

    // Torso: Royal-blue knight tunic & chestplate armor
    c.poly([[16, 62], [62, 62], [68, 88], [12, 88]], '#2C4466');
    c.poly([[20, 63], [58, 63], [63, 88], [16, 88]], '#4F81BD');
    c.poly([[26, 66], [52, 66], [55, 88], [24, 88]], '#93BCE6');

    // Armored oak-gold pauldrons (shoulders)
    c.ellipse(19, 66, 9, 6.5, '#6E4B36');
    c.ellipse(19, 65, 7.5, 5, '#A87F5A');
    c.ellipse(18, 63, 4.5, 2.5, '#FFD166');
    c.ellipse(60, 66, 9, 6.5, '#6E4B36');
    c.ellipse(60, 65, 7.5, 5, '#A87F5A');
    c.ellipse(59, 63, 4.5, 2.5, '#FFD166');

    // Leather cross-strap & shiny golden emblem buckle
    c.line(23, 62, 54, 87, '#563A2B', 4);
    c.line(24, 62, 54, 87, '#8A6244', 2);
    c.rect(36, 73, 10, 8, '#E07A3A');
    c.rect(37, 74, 8, 6, '#FFD166');
    c.rect(39, 76, 4, 2, '#FFF8E7');

    // Neck & warm scarf collar
    c.rect(34, 54, 12, 10, '#B87A5C');
    c.rect(35, 54, 10, 8, '#E8B48E');
    c.ellipse(40, 62, 15, 4.5, '#D9584E');
    c.ellipse(40, 61, 13, 3.2, '#F08A6E');

    // Head / Face (chibi-heroic 3/4 view facing right)
    c.ellipse(41, 41, 17, 16, '#E8B48E');
    c.ellipse(40, 40, 15, 14, '#F7D6B5');
    // Warm cheek blush & ear
    c.ellipse(23, 42, 3.5, 4.5, '#E8B48E');
    c.ellipse(24, 42, 2, 3, '#F7D6B5');
    c.rect(28, 45, 4, 2, '#F08A6E');
    c.rect(50, 45, 4, 2, '#F08A6E');

    // Chestnut bangs peeking under acorn helmet
    c.poly([[23, 31], [57, 31], [56, 37], [48, 34], [40, 38], [32, 34], [24, 38]], '#563A2B');
    c.poly([[25, 31], [55, 31], [52, 35], [40, 36], [28, 35]], '#8A6244');

    // Expressive hero eyes, determined eyebrows & confident smile
    drawPortraitEyes(c, 32, 46, 38, '#2C4466', '#4F81BD');
    c.line(31, 35, 38, 36, '#3B2621', 2);
    c.line(46, 36, 52, 35, '#3B2621', 2);
    c.rect(40, 48, 5, 2, '#7A4B3A');
    c.rect(41, 49, 3, 1, '#F7B3BE');

    // Iconic Acorn-Cap Helmet with cross-hatched rim & top stem!
    c.ellipse(40, 24, 23, 14, '#6B3320');
    c.ellipse(39, 23, 21, 12.5, '#B25A2E');
    c.ellipse(37, 20, 15, 7.5, '#E39256');
    c.ellipse(35, 18, 9, 4, '#FFD166');
    // Helmet woven rim band
    c.rect(17, 28, 46, 5, '#563A2B');
    c.rect(18, 29, 44, 3, '#8A6244');
    for (let x = 20; x <= 58; x += 4) {
      c.px(x, 30, '#FFD166');
    }
    // Cute acorn stem on top
    c.poly([[37, 11], [35, 4], [42, 3], [43, 11]], '#563A2B');
    c.poly([[38, 10], [37, 5], [41, 5], [41, 10]], '#8A6244');
    // Small oak leaf tucked into helmet rim
    c.poly([[54, 29], [65, 22], [63, 30], [56, 32]], '#5C8C3E');
    c.line(55, 29, 63, 25, '#B5CF6A', 1);

    // Floating emerald leaves & golden sparkles around bust
    c.rect(11, 22, 3, 2, '#B5CF6A');
    c.rect(68, 47, 3, 3, '#FFD166');
    c.px(69, 48, '#FFF8E7');

    c.addOutline('#3B2621');
    c.upscale(2).save(path.join(PORTRAITS_DIR, 'acorn_knight_portrait.png'));
  }

  // 2. Firefly Weaver Bust Portrait (80x90 -> 160x180)
  {
    const c = new IndexedCanvas(80, 90);

    // Wide flowing violet-purple mage cloak
    c.poly([[10, 56], [68, 56], [74, 88], [6, 88]], '#4E3366');
    c.poly([[14, 58], [64, 58], [70, 88], [10, 88]], '#8E62AE');
    c.poly([[20, 62], [58, 62], [62, 88], [18, 88]], '#C9A2E0');
    // Inner twilight-blue robe & gold trim
    c.poly([[30, 63], [50, 63], [54, 88], [26, 88]], '#2A2347');
    c.poly([[33, 64], [47, 64], [50, 88], [30, 88]], '#4A3A6E');
    c.line(28, 63, 25, 88, '#FFD166', 2);
    c.line(51, 63, 55, 88, '#FFD166', 2);

    // Golden leaf cloak clasp at collar
    c.ellipse(40, 63, 6, 4, '#E07A3A');
    c.ellipse(40, 62, 4.5, 3, '#FFD166');
    c.px(40, 61, '#FFF8E7');

    // Pointed cozy mage hood (back silhouette + folded tip curving left)
    c.poly([[10, 14], [38, 6], [64, 24], [66, 58], [14, 58], [16, 26]], '#4E3366');
    c.poly([[14, 16], [39, 9], [61, 25], [62, 56], [17, 56], [19, 27]], '#8E62AE');
    c.poly([[18, 17], [38, 12], [56, 23], [46, 26], [24, 25]], '#C9A2E0');
    // Hood inner shadow cave around hair
    c.ellipse(41, 41, 20, 19, '#2A2347');

    // Neck & soft face
    c.rect(35, 54, 10, 8, '#E8B48E');
    c.ellipse(41, 42, 16, 15, '#E8B48E');
    c.ellipse(41, 41, 14.5, 13.5, '#F7D6B5');

    // Chestnut flowing hair locks framing both sides of face
    c.poly([[23, 30], [58, 30], [59, 55], [52, 55], [53, 36], [28, 36], [29, 55], [22, 55]], '#6B3320');
    c.ellipse(41, 30, 16, 6, '#B25A2E');
    c.poly([[24, 30], [56, 30], [55, 37], [47, 33], [41, 38], [35, 33], [26, 37]], '#B25A2E');
    c.ellipse(41, 29, 12, 3.5, '#E39256');

    // Warm blush, bright starry violet-gold eyes & gentle confident smile
    c.rect(29, 46, 4, 2, '#F7B3BE');
    c.rect(50, 46, 4, 2, '#F7B3BE');
    drawPortraitEyes(c, 32, 46, 39, '#4E3366', '#C9A2E0');
    c.line(32, 36, 38, 37, '#563A2B', 1);
    c.line(46, 37, 52, 36, '#563A2B', 1);
    c.rect(39, 49, 6, 1, '#B8506A');
    c.rect(40, 50, 4, 1, '#E07A8E');

    // Hood gold rim trim
    c.line(21, 56, 21, 28, '#FFD166', 2);
    c.line(21, 28, 41, 18, '#FFD166', 2);
    c.line(41, 18, 60, 28, '#FFD166', 2);
    c.line(60, 28, 61, 56, '#FFD166', 2);

    // Floating glowing fireflies orbiting around her!
    for (const [fx, fy, r] of [[12, 34, 3], [69, 30, 3.5], [66, 52, 2.5], [14, 68, 2.5]]) {
      c.circle(fx, fy, r, '#F5A84A');
      c.circle(fx, fy, r - 1.2, '#FFF1B8');
      c.px(fx, fy, '#FFF8E7');
    }

    c.addOutline('#3B2621');
    c.upscale(2).save(path.join(PORTRAITS_DIR, 'firefly_weaver_portrait.png'));
  }

  // 3. Feather Ranger Bust Portrait (80x90 -> 160x180)
  {
    const c = new IndexedCanvas(80, 90);

    // Quiver with golden-fletched arrows slung behind left shoulder
    c.poly([[11, 38], [22, 34], [28, 62], [16, 64]], '#563A2B');
    c.poly([[13, 39], [20, 36], [25, 60], [18, 61]], '#8A6244');
    c.line(12, 36, 8, 25, '#DFC9A4', 2);
    c.line(17, 35, 14, 23, '#DFC9A4', 2);
    c.rect(6, 23, 4, 4, '#FFD166');
    c.rect(12, 21, 4, 4, '#86AE4C');

    // Brown leather explorer tunic & shoulder guard
    c.poly([[14, 62], [64, 62], [70, 88], [10, 88]], '#563A2B');
    c.poly([[18, 64], [60, 64], [65, 88], [15, 88]], '#8A6244');
    c.poly([[26, 66], [54, 66], [57, 88], [23, 88]], '#B25A2E');
    // Leather belt strap across chest
    c.line(20, 62, 55, 87, '#3E2A20', 4);
    c.line(21, 62, 56, 87, '#DFC9A4', 2);

    // Billowing rust-orange explorer scarf!
    c.poly([[6, 54], [28, 56], [24, 72], [4, 66]], '#B25A2E');
    c.poly([[8, 56], [26, 58], [22, 68], [7, 63]], '#E39256');
    c.ellipse(41, 61, 19, 6.5, '#B25A2E');
    c.ellipse(41, 60, 17, 5, '#E39256');
    c.rect(28, 58, 24, 2, '#FFD166');

    // Face & sporty expression
    c.rect(35, 53, 10, 7, '#E8B48E');
    c.ellipse(42, 41, 16, 15, '#E8B48E');
    c.ellipse(41, 40, 14.5, 13.5, '#F7D6B5');
    c.ellipse(25, 42, 3, 4, '#E8B48E');

    // Swept brown hair under explorer cap
    c.poly([[23, 29], [57, 29], [57, 38], [50, 34], [43, 39], [36, 33], [27, 40], [23, 38]], '#3E2A20');
    c.poly([[25, 29], [55, 29], [52, 35], [34, 34], [26, 36]], '#6E4B36');

    // Sharp confident emerald eyes + cocky grin
    drawPortraitEyes(c, 33, 47, 38, '#2C5234', '#86AE4C');
    c.line(32, 35, 39, 36, '#3B2621', 2);
    c.line(47, 36, 53, 34, '#3B2621', 2);
    c.line(39, 48, 46, 47, '#7A4B3A', 2);
    c.px(45, 47, '#FFF8E7');

    // Iconic Rust-Orange Explorer Cap with long forward brim
    c.ellipse(40, 22, 20, 12, '#6B3320');
    c.ellipse(39, 21, 18.5, 10.5, '#B25A2E');
    c.ellipse(38, 19, 14, 6.5, '#E39256');
    // Hat band
    c.rect(21, 26, 38, 4, '#3E2A20');
    c.rect(22, 27, 36, 2, '#FFD166');
    // Jaunty peaked brim extending right
    c.poly([[24, 28], [67, 29], [64, 33], [22, 31]], '#B25A2E');
    c.poly([[26, 29], [64, 30], [62, 31], [26, 30]], '#E39256');

    // Signature big bright Cream-Gold Feather tucked into cap!
    c.poly([[24, 27], [7, 8], [16, 4], [28, 16], [28, 27]], '#E07A3A');
    c.poly([[23, 25], [10, 9], [16, 6], [26, 17], [26, 25]], '#FFD166');
    c.poly([[21, 22], [12, 10], [16, 8], [24, 17]], '#FFF1B8');
    c.line(12, 9, 25, 25, '#FFF8E7', 1);

    // Wind streaks around portrait
    c.rect(62, 16, 10, 2, '#E4F6FA');
    c.rect(66, 44, 8, 2, '#9BE0D8');

    c.addOutline('#3B2621');
    c.upscale(2).save(path.join(PORTRAITS_DIR, 'feather_ranger_portrait.png'));
  }
}

function main() {
  genV11Weapons();
  genV11Fx();
  genV11Monsters();
  genV11Portraits();
  console.log(
    '[ok] gen-v11-assets generated 18 weapons, 18 combat/monster FX, 9 new monsters (45 frames), and 3 hero portraits (160x180) strictly within the 61-color forest palette.'
  );
}

main();
