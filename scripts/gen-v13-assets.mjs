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
const MONSTERS_DIR = path.join(ROOT, 'public/assets/monsters');
const FX_DIR = path.join(ROOT, 'public/assets/fx');
const UI_DIR = path.join(ROOT, 'public/assets/ui');

function hexToIdx(hex) {
  if (!hex) return -1;
  const idx = PALETTE_INDEX_BY_HEX.get(hex.toUpperCase());
  if (idx === undefined) {
    throw new Error(`[gen-v13-assets] Color "${hex}" is NOT in the 61-color forest palette!`);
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
// Pixel-exact 5-frame sprite derivation (matches gen-v11-assets.mjs)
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
// PART 1: 5 NEW REGULAR MONSTERS (24x24, x5 frames)
// ============================================================================

function genRegularMonsters() {
  // 1. sting_wasp (24x24) — 金黑毒针飞蜂 (Gold & dark umber sniper wasp)
  {
    const c = new IndexedCanvas(24, 24);
    // Translucent ice-blue swept wings
    c.ellipse(10, 7.5, 5.2, 2.8, '#5F94B8');
    c.ellipse(10, 7, 4.0, 2.0, '#A9D8EC');
    c.ellipse(15, 7, 4.2, 2.2, '#A9D8EC');
    c.px(9, 6, '#E4F6FA');
    c.px(15, 6, '#E4F6FA');
    // Striped gold & dark umber abdomen curving down-left
    c.ellipse(9, 15.5, 5.0, 3.6, '#2A1A14');
    c.ellipse(9.5, 15, 4.4, 3.0, '#FFD166');
    c.rect(6, 13, 2, 5, '#2A1A14');
    c.rect(10, 13, 2, 5, '#2A1A14');
    c.px(8, 13, '#FFF1B8');
    // Needle-sharp stinger at rear
    c.poly([[5, 17], [1, 20], [6, 19]], '#FFF8E7');
    c.px(2, 19, '#D9584E');
    // Sleek armored thorax
    c.circle(14.5, 13, 3.4, '#2A1A14');
    c.circle(14.5, 12.5, 2.6, '#E07A3A');
    c.px(14, 11, '#FFD166');
    // Wasp head facing right + crimson compound eye + antennae
    c.circle(18.5, 12, 3.0, '#2A1A14');
    c.circle(18.5, 11.8, 2.3, '#FFD166');
    c.rect(19, 11, 2, 2, '#D9584E');
    c.px(20, 11, '#FFF8E7');
    c.line(18, 9, 21, 5, '#2A1A14', 1);
    c.line(20, 9, 22, 6, '#2A1A14', 1);
    c.px(21, 5, '#FFD166');
    saveMonsterSet('sting_wasp', c);
  }

  // 2. thorn_spider (24x24) — 暗紫绯红织网毒蛛
  {
    const c = new IndexedCanvas(24, 24);
    // 8 splayed thorny dark-violet spider legs
    const legLines = [
      [8, 13, 2, 9], [2, 9, 2, 15],
      [9, 15, 3, 15], [3, 15, 2, 20],
      [15, 13, 21, 9], [21, 9, 21, 15],
      [15, 15, 21, 15], [21, 15, 21, 20],
      [10, 17, 5, 21],
      [14, 17, 19, 21],
    ];
    for (const [x0, y0, x1, y1] of legLines) {
      c.line(x0, y0, x1, y1, '#2A2347', 1);
    }
    // Thorny crimson joints on legs
    for (const [jx, jy] of [[2, 9], [3, 15], [21, 9], [21, 15]]) {
      c.px(jx, jy, '#D9584E');
    }
    // Bulbous dark-purple thorny abdomen with crimson hourglass crest
    c.ellipse(10.5, 11.5, 6.0, 5.2, '#2A2347');
    c.ellipse(10.5, 11, 5.0, 4.2, '#4E3366');
    c.ellipse(10, 10, 3.4, 2.8, '#8E62AE');
    // Crimson diamond marking & dorsal thorns
    c.poly([[10, 8], [12, 10.5], [10, 13], [8, 10.5]], '#D9584E');
    c.px(10, 10, '#F08A6E');
    c.px(7, 6, '#D9584E');
    c.px(11, 5, '#F08A6E');
    // Front cephalothorax facing right + 4 glowing crimson spider eyes + fangs
    c.circle(16, 14.5, 3.8, '#2A2347');
    c.circle(16, 14, 3.0, '#4E3366');
    c.px(15, 13, '#D9584E');
    c.px(17, 12, '#FFF1B8');
    c.px(18, 13, '#D9584E');
    c.px(16, 14, '#F08A6E');
    // Pale venom fangs
    c.px(18, 17, '#FFF8E7');
    c.px(20, 17, '#FFF8E7');
    saveMonsterSet('thorn_spider', c);
  }

  // 3. acid_grub (24x24) — 翠绿毒囊酸液虫
  {
    const c = new IndexedCanvas(24, 24);
    // Segmented emerald-green plump caterpillar body
    c.circle(6.5, 16.5, 3.6, '#1E3A2A');
    c.circle(6.5, 16, 2.9, '#3F6E3A');
    c.circle(11.5, 15.5, 4.6, '#2C5234');
    c.circle(11.5, 14.8, 3.8, '#5C8C3E');
    c.circle(16.5, 15.5, 4.2, '#2C5234');
    c.circle(16.5, 14.8, 3.4, '#86AE4C');
    // Glowing toxic lime-yellow acid sacs bulging on its back!
    c.circle(7, 12.5, 2.4, '#86AE4C');
    c.circle(7, 12, 1.5, '#B5CF6A');
    c.px(7, 11, '#FFF1B8');
    c.circle(12, 10.5, 3.2, '#86AE4C');
    c.circle(12, 10, 2.2, '#B5CF6A');
    c.circle(12, 9.5, 1.1, '#FFF1B8');
    c.px(11, 9, '#FFF8E7');
    // Stubby grub legs underneath
    c.rect(5, 19, 2, 2, '#1E3A2A');
    c.rect(10, 19, 2, 2, '#1E3A2A');
    c.rect(15, 19, 2, 2, '#1E3A2A');
    // Expressive glowing eyes & spitting acid mouth on right
    c.rect(17, 13, 2, 2, '#2A1A14');
    c.px(18, 13, '#FFF1B8');
    c.circle(20.5, 15.5, 1.6, '#B5CF6A');
    c.px(21, 15, '#FFF8E7');
    // Floating acid droplet
    c.px(15, 6, '#B5CF6A');
    saveMonsterSet('acid_grub', c);
  }

  // 4. glow_mycelium (24x24) — 荧光青灯笼菌
  {
    const c = new IndexedCanvas(24, 24);
    // Dangling luminous cyan & blossom spore tendrils
    c.line(8, 15, 7, 21, '#2D6B6E', 1);
    c.line(11, 16, 11, 22, '#4FAFAE', 1);
    c.line(14, 16, 15, 21, '#4FAFAE', 1);
    c.line(17, 15, 18, 20, '#2D6B6E', 1);
    c.px(7, 21, '#9BE0D8');
    c.px(11, 22, '#FFF8E7');
    c.px(15, 21, '#F7B3BE');
    // Lantern-like inner glowing bell core
    c.ellipse(12.5, 14, 4.5, 3.8, '#4E3366');
    c.ellipse(12.5, 14, 3.2, 2.6, '#9BE0D8');
    c.circle(12.5, 14, 1.5, '#FFF8E7');
    // Wide translucent-look bioluminescent cyan dome cap
    c.ellipse(12.5, 9.5, 8.5, 5.4, '#2D6B6E');
    c.ellipse(12.5, 8.8, 7.6, 4.5, '#4FAFAE');
    c.ellipse(12, 7.5, 5.8, 2.8, '#9BE0D8');
    c.ellipse(11.5, 6.5, 3.2, 1.4, '#E4F6FA');
    // Glowing lantern spots & rim frill
    c.px(7, 8, '#FFF8E7');
    c.px(12, 6, '#FFF8E7');
    c.px(17, 8, '#F7B3BE');
    c.px(6, 12, '#9BE0D8');
    c.px(19, 12, '#9BE0D8');
    // Cute eerie dark eyes inside the lantern glow
    c.rect(10, 13, 2, 2, '#2A2347');
    c.px(11, 13, '#FFF8E7');
    c.rect(14, 13, 2, 2, '#2A2347');
    c.px(15, 13, '#FFF8E7');
    saveMonsterSet('glow_mycelium', c);
  }

  // 5. gale_falcon (24x24) — 青金唤雷风雀
  {
    const c = new IndexedCanvas(24, 24);
    // Swept teal-blue thunder wings raised dynamically
    c.poly([[11, 12], [2, 4], [4, 12], [9, 14]], '#34506A');
    c.poly([[11, 12], [4, 6], [6, 12], [10, 13]], '#4FAFAE');
    c.line(3, 5, 10, 11, '#9BE0D8', 1);
    c.px(2, 4, '#FFD166');
    c.px(4, 9, '#FFD166');
    // Forked lightning tail feathers
    c.poly([[8, 16], [2, 19], [5, 21], [10, 18]], '#34506A');
    c.line(3, 19, 8, 17, '#FFD166', 1);
    // Aerodynamic teal & cream falcon chest
    c.ellipse(13, 13.5, 5.2, 4.4, '#2D6B6E');
    c.ellipse(13.5, 13, 4.2, 3.4, '#4FAFAE');
    c.ellipse(14.5, 14, 2.8, 2.4, '#E4F6FA');
    // Fierce falcon head + golden thunder-crest + hooked beak
    c.circle(16.5, 9.5, 3.6, '#34506A');
    c.circle(16.5, 9.2, 2.8, '#9BE0D8');
    c.poly([[14, 6], [11, 3], [16, 6]], '#FFD166');
    c.px(12, 4, '#FFF8E7');
    c.poly([[19, 8], [22, 10.5], [18, 11.5]], '#FFD166');
    c.px(21, 10, '#FFF8E7');
    // Fierce glowing gold eye
    c.rect(16, 8, 2, 2, '#FFD166');
    c.px(17, 8, '#FFF8E7');
    // Golden talons
    c.rect(11, 18, 2, 3, '#E07A3A');
    c.rect(15, 18, 2, 3, '#FFD166');
    saveMonsterSet('gale_falcon', c);
  }
}

// ============================================================================
// PART 2: 4 NEW ELITE MONSTERS (40x40, x5 frames)
// ============================================================================

function genEliteMonsters() {
  // 1. brood_mantis (40x40) — 翠绿双镰螳螂
  {
    const c = new IndexedCanvas(40, 40);
    // Spiky rear mantis legs & elevated armored abdomen
    c.line(13, 25, 6, 35, '#1E3A2A', 3);
    c.line(16, 26, 13, 36, '#2C5234', 3);
    c.line(21, 26, 24, 36, '#2C5234', 3);
    c.ellipse(11, 23, 8.0, 5.2, '#1E3A2A');
    c.ellipse(11, 22, 7.0, 4.2, '#3F6E3A');
    c.ellipse(10, 20.5, 5.0, 2.4, '#86AE4C');
    // Spiny dorsal ridge along abdomen
    c.px(6, 17, '#B5CF6A');
    c.px(10, 16, '#B5CF6A');
    c.px(14, 17, '#B5CF6A');
    // Tall slender upright thorax
    c.poly([[16, 24], [21, 12], [26, 14], [22, 26]], '#2C5234');
    c.poly([[18, 23], [22, 13], [25, 15], [21, 24]], '#5C8C3E');
    c.line(21, 14, 19, 23, '#B5CF6A', 1);
    // Back scythe arm (raised high)
    c.line(22, 15, 29, 8, '#5C8C3E', 3);
    c.poly([[29, 7], [37, 13], [35, 18], [28, 11]], '#FFD166');
    c.line(29, 8, 36, 14, '#FFF8E7', 1);
    // Front massive razor thorn scythe arm!
    c.line(23, 18, 31, 22, '#3F6E3A', 4);
    c.poly([[31, 21], [37, 32], [32, 35], [26, 25]], '#86AE4C');
    c.poly([[32, 22], [37, 32], [34, 33], [29, 24]], '#FFD166');
    c.line(33, 23, 37, 32, '#FFF8E7', 1);
    // Triangular predatory mantis head + sweeping antennae + glowing crimson eyes
    c.poly([[19, 9], [28, 9], [24, 15]], '#3F6E3A');
    c.poly([[20, 9], [27, 9], [24, 14]], '#86AE4C');
    c.circle(20, 9.5, 2.2, '#D9584E');
    c.px(20, 9, '#FFF8E7');
    c.circle(27, 9.5, 2.4, '#D9584E');
    c.px(27, 9, '#FFF8E7');
    c.line(22, 8, 17, 2, '#5C8C3E', 1);
    c.line(25, 8, 29, 2, '#86AE4C', 1);
    saveMonsterSet('brood_mantis', c);
  }

  // 2. spore_effigy (40x40) — 青粉菌化稻草魇
  {
    const c = new IndexedCanvas(40, 40);
    // Gnarled ancient wooden cross-post
    c.rect(18, 8, 4, 29, '#563A2B');
    c.rect(19, 9, 2, 27, '#6E4B36');
    c.rect(6, 17, 28, 3, '#563A2B');
    c.rect(7, 18, 26, 1, '#8A6244');
    // Tattered twilight-purple & fungal-moss cloak draped on cross-post
    c.poly([[11, 18], [29, 18], [32, 33], [25, 30], [20, 35], [15, 30], [8, 33]], '#2A2347');
    c.poly([[13, 19], [27, 19], [29, 31], [20, 33], [11, 31]], '#4E3366');
    // Glowing cyan mycelium veins running down tattered cloak
    c.line(16, 20, 14, 30, '#4FAFAE', 1);
    c.line(20, 20, 20, 32, '#9BE0D8', 1);
    c.line(24, 20, 26, 30, '#4FAFAE', 1);
    // Sprouting blossom-pink mushroom clusters on both shoulders/arms
    c.ellipse(9, 16, 5.5, 3.2, '#B8506A');
    c.ellipse(9, 15.2, 4.5, 2.2, '#E07A8E');
    c.px(8, 14, '#F7B3BE');
    c.ellipse(31, 16, 5.5, 3.2, '#B8506A');
    c.ellipse(31, 15.2, 4.5, 2.2, '#E07A8E');
    c.px(32, 14, '#F7B3BE');
    // Straw tufts sticking from sleeves
    c.line(5, 19, 2, 22, '#C2973F', 1);
    c.line(35, 19, 38, 22, '#C2973F', 1);
    // Eerie fungal burlap head & towering bioluminescent mushroom witch-hat!
    c.circle(20, 14, 5.5, '#C2973F');
    c.circle(20, 13.5, 4.5, '#E8C877');
    // Glowing cyan hollow eyes & stitched grin
    c.rect(17, 12, 3, 3, '#2A2347');
    c.rect(18, 13, 2, 1, '#9BE0D8');
    c.px(18, 13, '#FFF8E7');
    c.rect(22, 12, 3, 3, '#2A2347');
    c.rect(23, 13, 2, 1, '#9BE0D8');
    c.px(23, 13, '#FFF8E7');
    c.rect(18, 16, 5, 1, '#4E3366');
    // Large crooked glowing cyan-pink fungal cap hat
    c.ellipse(20, 8.5, 11.5, 4.2, '#2D6B6E');
    c.ellipse(20, 7.8, 10.2, 3.4, '#4FAFAE');
    c.poly([[12, 7], [22, 2], [29, 7]], '#9BE0D8');
    c.circle(15, 7, 1.4, '#F7B3BE');
    c.circle(23, 5.5, 1.6, '#FFF8E7');
    c.circle(27, 8, 1.3, '#E07A8E');
    saveMonsterSet('spore_effigy', c);
  }

  // 3. sky_griffin (40x40) — 金白苍穹剑雕
  {
    const c = new IndexedCanvas(40, 40);
    // Broad soaring white-gold wings tipped with sky-blue blade feathers
    c.poly([[17, 19], [3, 6], [6, 20], [15, 22]], '#5F94B8');
    c.poly([[17, 18], [6, 9], [9, 19], [16, 21]], '#E4F6FA');
    c.poly([[17, 17], [10, 12], [12, 18], [16, 19]], '#FFD166');
    c.line(4, 7, 14, 15, '#FFF8E7', 1);
    c.poly([[23, 17], [36, 5], [34, 18], [25, 20]], '#5F94B8');
    c.poly([[23, 17], [33, 8], [31, 17], [25, 19]], '#E4F6FA');
    c.line(35, 6, 26, 15, '#FFF8E7', 1);
    // Golden lion-eagle hind body & tail blade
    c.poly([[10, 27], [3, 29], [6, 33], [13, 29]], '#E07A3A');
    c.px(4, 30, '#FFD166');
    c.ellipse(17, 25, 8.5, 6.2, '#E07A3A');
    c.ellipse(17, 24, 7.5, 5.2, '#F5A84A');
    c.ellipse(18, 22.5, 5.5, 3.5, '#FFD166');
    // Radiant white feathered chest & armored gold breastplate
    c.ellipse(23, 22, 6.8, 6.8, '#DFC9A4');
    c.ellipse(24, 21, 5.8, 5.8, '#F4E6CC');
    c.ellipse(25, 20, 4.0, 4.0, '#FFF8E7');
    c.rect(21, 22, 7, 3, '#FFD166');
    c.px(24, 23, '#A9D8EC');
    // Regal eagle head facing right + golden sword-crest + hooked beak
    c.circle(27, 13.5, 5.2, '#DFC9A4');
    c.circle(27, 13, 4.4, '#FFF8E7');
    c.poly([[24, 9], [19, 4], [27, 8]], '#FFD166');
    c.poly([[27, 8], [24, 3], [29, 8]], '#FFF1B8');
    c.poly([[31, 11], [37, 14.5], [31, 16]], '#E07A3A');
    c.poly([[31, 12], [36, 14.5], [31, 15]], '#FFD166');
    c.rect(28, 11, 2, 2, '#34506A');
    c.px(29, 11, '#A9D8EC');
    // Sharp golden-white talons
    c.line(15, 30, 14, 36, '#E07A3A', 2);
    c.line(22, 29, 24, 36, '#FFD166', 2);
    c.line(26, 29, 30, 35, '#FFD166', 2);
    c.px(30, 36, '#FFF8E7');
    saveMonsterSet('sky_griffin', c);
  }

  // 4. storm_owl_guard (40x40) — 蓝金雷羽守卫
  {
    const c = new IndexedCanvas(40, 40);
    // Floating golden lightning halo behind head
    c.ring(20, 13, 9.5, 11.0, '#FFD166');
    c.px(20, 2, '#FFF8E7');
    c.px(9, 12, '#A9D8EC');
    c.px(31, 12, '#A9D8EC');
    // Swept storm-blue armored cloak-wings
    c.poly([[11, 18], [4, 29], [11, 32], [16, 22]], '#2C4466');
    c.poly([[12, 19], [6, 28], [11, 30], [15, 22]], '#4F81BD');
    c.poly([[29, 18], [36, 29], [29, 32], [24, 22]], '#2C4466');
    c.poly([[28, 19], [34, 28], [29, 30], [25, 22]], '#4F81BD');
    // Sturdy royal-blue armored owl body
    c.ellipse(20, 24, 9.5, 10.2, '#2C4466');
    c.ellipse(20, 23, 8.2, 9.0, '#4F81BD');
    c.ellipse(20, 24, 5.5, 6.8, '#93BCE6');
    // Golden thunder chest sigil & shoulder pauldrons
    c.ellipse(12, 19, 4.2, 2.8, '#E07A3A');
    c.ellipse(12, 18.5, 3.2, 1.8, '#FFD166');
    c.ellipse(28, 19, 4.2, 2.8, '#E07A3A');
    c.ellipse(28, 18.5, 3.2, 1.8, '#FFD166');
    c.poly([[20, 19], [17, 25], [21, 25], [19, 30], [23, 24], [19, 24]], '#FFD166');
    c.px(20, 23, '#FFF8E7');
    // Wise & fierce owl-helm head + lightning ear-tufts
    c.circle(20, 13, 6.8, '#2C4466');
    c.circle(20, 13, 5.6, '#4F81BD');
    c.ellipse(20, 14, 4.6, 3.2, '#E4F6FA');
    // Golden ear-horns
    c.poly([[14, 10], [9, 4], [17, 8]], '#FFD166');
    c.poly([[26, 10], [31, 4], [23, 8]], '#FFD166');
    // Blazing cyan-gold owl eyes & beak
    c.circle(17, 13, 2.0, '#2A2347');
    c.px(17, 13, '#A9D8EC');
    c.px(17, 12, '#FFF8E7');
    c.circle(23, 13, 2.0, '#2A2347');
    c.px(23, 13, '#A9D8EC');
    c.px(23, 12, '#FFF8E7');
    c.poly([[19, 14], [21, 14], [20, 17]], '#FFD166');
    // Armored talons
    c.rect(14, 34, 4, 3, '#FFD166');
    c.rect(22, 34, 4, 3, '#FFD166');
    saveMonsterSet('storm_owl_guard', c);
  }
}

// ============================================================================
// PART 3: 2 NEW BIOME BOSSES (80x80, x5 frames)
// ============================================================================

function genBiomeBosses() {
  // 1. hive_queen (80x80) — 金绯巨型荆棘蜂后
  {
    const c = new IndexedCanvas(80, 80);

    // Grand translucent dual crystal-amber & sky wings behind thorax
    c.poly([[36, 34], [6, 10], [10, 32], [30, 40]], '#34506A');
    c.poly([[35, 33], [10, 14], [13, 30], [30, 38]], '#5F94B8');
    c.poly([[34, 32], [15, 18], [17, 28], [30, 36]], '#A9D8EC');
    c.line(10, 15, 31, 33, '#E4F6FA', 2);
    c.line(13, 23, 29, 34, '#FFF8E7', 1);

    c.poly([[44, 32], [74, 8], [70, 30], [50, 38]], '#34506A');
    c.poly([[45, 31], [70, 12], [67, 28], [50, 36]], '#5F94B8');
    c.poly([[46, 30], [65, 16], [63, 26], [50, 34]], '#A9D8EC');
    c.line(70, 13, 49, 31, '#E4F6FA', 2);
    c.line(67, 21, 51, 32, '#FFF8E7', 1);

    // Lower secondary wings
    c.poly([[34, 42], [12, 38], [16, 52], [32, 50]], '#5F94B8');
    c.poly([[33, 43], [16, 41], [19, 49], [32, 48]], '#A9D8EC');
    c.poly([[46, 42], [68, 38], [64, 52], [48, 50]], '#5F94B8');
    c.poly([[47, 43], [64, 41], [61, 49], [48, 48]], '#A9D8EC');

    // Colossal striped crimson & gold royal abdomen curving below
    c.ellipse(34, 57, 17, 13, '#6A2430');
    c.ellipse(35, 56, 15, 11.5, '#A8383E');
    c.ellipse(36, 54, 13, 9.5, '#D9584E');
    // Bold golden royal stripes & venom-emerald gems along abdomen
    c.rect(24, 48, 5, 16, '#FFD166');
    c.rect(34, 46, 5, 19, '#FFD166');
    c.rect(44, 48, 4, 15, '#FFD166');
    c.rect(25, 49, 2, 10, '#FFF1B8');
    c.rect(35, 47, 2, 12, '#FFF1B8');
    c.circle(36, 55, 2.6, '#5C8C3E');
    c.px(36, 54, '#B5CF6A');
    // Wicked curved giant crimson-ivory tail stinger!
    c.poly([[20, 62], [6, 73], [24, 68]], '#6A2430');
    c.poly([[19, 63], [8, 72], [22, 67]], '#FFD166');
    c.line(9, 71, 20, 64, '#FFF8E7', 1);

    // Armored thorny royal thorax with vine-thorn shoulder mantle
    c.ellipse(42, 40, 15, 13, '#6A2430');
    c.ellipse(42, 39, 13, 11, '#A8383E');
    c.ellipse(42, 37, 10, 8, '#D9584E');
    // Emerald thorn-vine collar around thorax
    c.ellipse(42, 33, 14, 4.5, '#1E3A2A');
    c.ellipse(42, 32, 12.5, 3.4, '#3F6E3A');
    for (const [tx, ty] of [[30, 30], [36, 29], [48, 29], [54, 30]]) {
      c.poly([[tx - 2, ty + 2], [tx, ty - 3], [tx + 2, ty + 2]], '#B5CF6A');
    }
    // Glowing golden heart-core on chest
    c.circle(42, 41, 4.5, '#E07A3A');
    c.circle(42, 41, 3.2, '#FFD166');
    c.circle(42, 41, 1.6, '#FFF8E7');

    // Armored grasping forelimbs / thorn spears
    c.line(30, 42, 22, 54, '#6A2430', 4);
    c.line(22, 54, 27, 62, '#FFD166', 3);
    c.line(54, 42, 64, 52, '#6A2430', 4);
    c.line(64, 52, 60, 62, '#FFD166', 3);
    c.px(60, 63, '#FFF8E7');

    // Fierce Queen Head + Golden Thorn Tiara Crown!
    c.circle(43, 23, 10.5, '#6A2430');
    c.circle(43, 22.5, 9.2, '#E07A3A');
    c.circle(43, 22, 7.6, '#FFD166');
    // Blazing crimson compound eyes with white specular glints
    c.ellipse(38, 23, 3.4, 4.2, '#6A2430');
    c.ellipse(38, 22.5, 2.4, 3.0, '#D9584E');
    c.rect(37, 20, 2, 2, '#FFF8E7');
    c.ellipse(48, 23, 3.4, 4.2, '#6A2430');
    c.ellipse(48, 22.5, 2.4, 3.0, '#D9584E');
    c.rect(47, 20, 2, 2, '#FFF8E7');
    // Sharp golden mandibles
    c.poly([[39, 30], [41, 35], [43, 31]], '#FFF8E7');
    c.poly([[47, 30], [45, 35], [43, 31]], '#FFF8E7');
    // Royal Crown of Gold & Crimson Thorns
    c.poly([[34, 15], [32, 6], [39, 13]], '#FFD166');
    c.poly([[39, 13], [43, 3], [47, 13]], '#FFD166');
    c.poly([[47, 13], [54, 6], [52, 15]], '#FFD166');
    c.rect(35, 13, 16, 3, '#E07A3A');
    c.circle(43, 11, 2.2, '#D9584E');
    c.px(43, 10, '#FFF8E7');
    // Swept regal antennae
    c.line(37, 12, 27, 5, '#3B2621', 2);
    c.line(49, 12, 59, 5, '#3B2621', 2);
    c.px(27, 5, '#FFD166');
    c.px(59, 5, '#FFD166');

    saveMonsterSet('hive_queen', c);
  }

  // 2. mycelium_matriarch (80x80) — 盘根荧光古菌菌母
  {
    const c = new IndexedCanvas(80, 80);

    // Massive gnarled ancient roots anchoring base & writhing sideways
    c.poly([[16, 74], [24, 52], [56, 52], [64, 74], [52, 74], [46, 64], [34, 64], [28, 74]], '#3E2A20');
    c.poly([[20, 72], [27, 52], [53, 52], [60, 72], [51, 72], [44, 62], [36, 62], [29, 72]], '#563A2B');
    c.line(25, 58, 10, 68, '#563A2B', 5);
    c.line(10, 68, 5, 62, '#6E4B36', 3);
    c.line(55, 58, 70, 68, '#563A2B', 5);
    c.line(70, 68, 75, 62, '#6E4B36', 3);
    c.line(28, 50, 12, 46, '#6E4B36', 4);
    c.line(52, 50, 68, 46, '#6E4B36', 4);
    // Glowing cyan mycelium veins climbing the roots
    c.line(20, 70, 32, 52, '#4FAFAE', 2);
    c.line(60, 70, 48, 52, '#4FAFAE', 2);
    c.line(12, 66, 26, 58, '#9BE0D8', 1);
    c.line(68, 66, 54, 58, '#9BE0D8', 1);

    // Central ancient fungal trunk & mystical luminous face-hollow
    c.ellipse(40, 47, 15, 16, '#563A2B');
    c.ellipse(40, 46, 13, 14, '#6E4B36');
    c.ellipse(40, 45, 10, 11, '#4E3366');
    c.ellipse(40, 45, 8.5, 9.5, '#2A2347');
    // Glowing triple spirit eyes & pulsing core inside hollow!
    c.ellipse(35, 44, 2.8, 2.2, '#4FAFAE');
    c.px(35, 44, '#FFF8E7');
    c.ellipse(45, 44, 2.8, 2.2, '#4FAFAE');
    c.px(45, 44, '#FFF8E7');
    c.circle(40, 39, 2.2, '#E07A8E');
    c.px(40, 39, '#FFF8E7');
    // Luminous breath-maw runes
    c.rect(36, 49, 8, 3, '#4FAFAE');
    c.rect(38, 50, 4, 1, '#FFF8E7');

    // Hanging glowing spore lanterns under giant cap
    for (const [lx, ly] of [[16, 42], [23, 46], [57, 46], [64, 42]]) {
      c.line(lx, ly - 8, lx, ly, '#4FAFAE', 1);
      c.circle(lx, ly, 3.0, '#4FAFAE');
      c.circle(lx, ly, 1.8, '#9BE0D8');
      c.px(lx, ly, '#FFF8E7');
    }

    // Secondary flanking blossom-pink shelf mushrooms on shoulders
    c.ellipse(18, 36, 11, 5.5, '#B8506A');
    c.ellipse(18, 35, 9.5, 4.2, '#E07A8E');
    c.ellipse(17, 34, 6.0, 2.2, '#F7B3BE');
    c.ellipse(62, 36, 11, 5.5, '#B8506A');
    c.ellipse(62, 35, 9.5, 4.2, '#E07A8E');
    c.ellipse(63, 34, 6.0, 2.2, '#F7B3BE');

    // Colossal tiered glowing cyan ancient matriarch umbrella cap!
    c.ellipse(40, 26, 30, 15, '#2D6B6E');
    c.ellipse(40, 24.5, 28, 13.5, '#4FAFAE');
    c.ellipse(40, 21.5, 23, 9.5, '#9BE0D8');
    c.ellipse(40, 18.5, 14, 5.0, '#E4F6FA');
    // Under-cap glowing purple-pink ribbed gills
    c.ellipse(40, 32, 23, 4.5, '#4E3366');
    c.ellipse(40, 32, 18, 3.0, '#8E62AE');
    for (let gx = 24; gx <= 56; gx += 4) {
      c.line(gx, 30, gx, 34, '#C9A2E0', 1);
    }

    // Top crown mini-cap spire
    c.ellipse(40, 11, 12, 6.5, '#B8506A');
    c.ellipse(40, 10, 10, 5.0, '#E07A8E');
    c.ellipse(40, 8.5, 6.5, 2.8, '#F7B3BE');
    c.circle(40, 8, 2.0, '#FFF8E7');

    // Bioluminescent cap constellation spots
    const spots = [
      [21, 23, 3.0, '#F7B3BE'],
      [30, 18, 3.4, '#FFF8E7'],
      [48, 17, 3.6, '#FFF8E7'],
      [59, 23, 2.8, '#F7B3BE'],
      [39, 24, 2.6, '#E4F6FA'],
    ];
    for (const [sx, sy, sr, col] of spots) {
      c.circle(sx, sy, sr, col);
      c.px(sx, sy - 1, '#FFF8E7');
    }

    saveMonsterSet('mycelium_matriarch', c);
  }
}

// ============================================================================
// PART 4: 3 GILDED TREASURE MONSTERS (24x24, x5 frames)
// ============================================================================

function genTreasureMonsters() {
  // 1. golden_scarab (24x24) — 金蜜甲虫 (Gilded Thorn Beetle with jewel sheen)
  {
    const c = new IndexedCanvas(24, 24);
    c.rect(5, 19, 3, 3, '#7A5A2A');
    c.rect(10, 19, 3, 3, '#7A5A2A');
    c.rect(15, 19, 3, 3, '#7A5A2A');
    // Gleaming golden carapace dome
    c.ellipse(11, 14.5, 8.2, 6.0, '#E07A3A');
    c.ellipse(11, 13.5, 7.5, 5.2, '#F5A84A');
    c.ellipse(10.5, 12.0, 6.0, 3.6, '#FFD166');
    c.rect(7, 10, 6, 2, '#FFF1B8');
    c.rect(8, 10, 3, 1, '#FFF8E7');
    // Emerald jewel inlaid on golden shell
    c.circle(11, 13.5, 1.8, '#4FAFAE');
    c.px(11, 13, '#FFF8E7');
    // Golden dorsal spines
    c.poly([[7, 9], [6, 5], [9, 8]], '#FFD166');
    c.poly([[12, 8], [12, 4], [14, 8]], '#FFF1B8');
    // Head + gleaming golden scarab horn
    c.ellipse(17.5, 15.5, 3.5, 3.5, '#E07A3A');
    c.poly([[18, 14], [22, 9], [21, 15]], '#FFF1B8');
    c.px(21, 10, '#FFF8E7');
    c.rect(17, 14, 2, 2, '#9BE0D8');
    c.px(18, 14, '#FFF8E7');
    // Floating treasure sparkles
    c.px(3, 7, '#FFF8E7');
    c.px(19, 5, '#FFF1B8');
    saveMonsterSet('golden_scarab', c);
  }

  // 2. golden_truffle (24x24) — 星光金菇 (Gilded Starlight Mushroom)
  {
    const c = new IndexedCanvas(24, 24);
    // Warm gilded cream stalk + bouncy feet
    c.ellipse(12, 16.5, 5.5, 5.0, '#DFC9A4');
    c.ellipse(12, 16, 4.5, 4.0, '#FFF1B8');
    c.rect(7, 20, 4, 2, '#C2973F');
    c.rect(13, 20, 4, 2, '#C2973F');
    // Radiant golden treasure cap
    c.ellipse(12, 9.5, 9.2, 5.8, '#E07A3A');
    c.ellipse(12, 8.8, 8.6, 5.0, '#F5A84A');
    c.ellipse(11.5, 7.5, 6.6, 3.2, '#FFD166');
    c.ellipse(11, 6.8, 3.6, 1.5, '#FFF1B8');
    // Bright starlight pearl spots
    c.circle(7, 8, 1.5, '#FFF8E7');
    c.circle(13, 6, 1.8, '#FFF8E7');
    c.circle(17, 9.5, 1.4, '#FFF1B8');
    c.rect(6, 13, 12, 1, '#B25A2E');
    // Joyful sparkling eyes
    c.rect(10, 15, 2, 2, '#3B2621');
    c.px(11, 15, '#FFF8E7');
    c.rect(15, 15, 2, 2, '#3B2621');
    c.px(16, 15, '#FFF8E7');
    c.rect(12, 18, 3, 1, '#E07A3A');
    // Floating star glints
    c.px(4, 4, '#FFF8E7');
    c.px(20, 5, '#FFF1B8');
    saveMonsterSet('golden_truffle', c);
  }

  // 3. golden_parrot (24x24) — 金羽招财鹦 (Gilded Treasure Parrot)
  {
    const c = new IndexedCanvas(24, 24);
    // Gleaming golden wings & fanned tail
    c.poly([[8, 15], [3, 19], [6, 21], [11, 18]], '#E07A3A');
    c.px(4, 19, '#FFD166');
    c.ellipse(12, 14.5, 6.2, 5.4, '#E07A3A');
    c.ellipse(12.5, 13.8, 5.2, 4.4, '#F5A84A');
    c.ellipse(13, 13, 3.8, 3.2, '#FFD166');
    c.ellipse(10, 13.5, 3.2, 2.2, '#FFF1B8');
    // Royal crest feathers & shiny head
    c.circle(15.5, 9.5, 4.2, '#F5A84A');
    c.circle(15.5, 9, 3.4, '#FFD166');
    c.circle(15, 8.2, 2.0, '#FFF1B8');
    c.poly([[13, 6], [11, 2], [15, 5]], '#E07A8E');
    c.poly([[15, 5], [15, 2], [17, 5]], '#FFF8E7');
    // Curved pearl-gold beak holding a tiny glint
    c.poly([[18, 8], [22, 10], [19, 12]], '#FFF1B8');
    c.px(21, 10, '#FFF8E7');
    // Sparkling emerald eye
    c.rect(16, 8, 2, 2, '#2D6B6E');
    c.px(17, 8, '#FFF8E7');
    // Golden feet + sparkles
    c.rect(10, 19, 2, 3, '#C2973F');
    c.rect(14, 19, 2, 3, '#C2973F');
    c.px(5, 6, '#FFF8E7');
    c.px(20, 4, '#FFF1B8');
    saveMonsterSet('golden_parrot', c);
  }
}

// ============================================================================
// PART 5: 6 ENEMY PROJECTILES & PICKUP TEXTURES (12x12 ~ 16x16)
// ============================================================================

function genV13ProjectilesAndPickups() {
  // 1. fx/proj_stinger.png (14x12, pointing right) — 毒针飞蜂高速尾针
  {
    const c = new IndexedCanvas(14, 12);
    c.poly([[2, 5], [9, 3], [12, 5.5], [9, 8], [2, 6]], '#E07A3A');
    c.poly([[3, 5], [9, 4], [12, 5.5], [9, 7], [3, 6]], '#FFD166');
    c.line(4, 5.5, 12, 5.5, '#FFF8E7', 1);
    c.px(3, 3, '#D9584E');
    c.px(3, 8, '#D9584E');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_stinger.png'));
  }

  // 2. fx/proj_web.png (14x14) — 织网毒蛛蛛丝弹
  {
    const c = new IndexedCanvas(14, 14);
    c.ring(6.5, 6.5, 4.2, 5.6, '#8E62AE');
    c.ring(6.5, 6.5, 2.2, 3.6, '#C9A2E0');
    c.line(6.5, 1, 6.5, 12, '#E4F6FA', 1);
    c.line(1, 6.5, 12, 6.5, '#E4F6FA', 1);
    c.line(2.5, 2.5, 10.5, 10.5, '#C9A2E0', 1);
    c.line(10.5, 2.5, 2.5, 10.5, '#C9A2E0', 1);
    c.circle(6.5, 6.5, 1.8, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_web.png'));
  }

  // 3. fx/proj_acid.png (14x14) — 酸液毒虫翠绿毒液球
  {
    const c = new IndexedCanvas(14, 14);
    c.circle(6.5, 6.5, 4.8, '#2C5234');
    c.circle(6.5, 6.5, 3.9, '#5C8C3E');
    c.circle(6.5, 6.2, 2.8, '#86AE4C');
    c.circle(6, 5.5, 1.8, '#B5CF6A');
    c.px(5, 5, '#FFF1B8');
    c.px(9, 8, '#B5CF6A');
    c.px(11, 3, '#B5CF6A');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_acid.png'));
  }

  // 4. fx/proj_spore_orb.png (14x14) — 幽菌荧光孢子球
  {
    const c = new IndexedCanvas(14, 14);
    c.circle(6.5, 6.5, 4.8, '#2D6B6E');
    c.circle(6.5, 6.5, 3.8, '#4FAFAE');
    c.circle(6.5, 6.5, 2.6, '#9BE0D8');
    c.circle(6, 6, 1.4, '#E4F6FA');
    c.px(6, 5, '#FFF8E7');
    c.px(9, 4, '#F7B3BE');
    c.px(4, 9, '#F7B3BE');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_spore_orb.png'));
  }

  // 5. fx/proj_feather.png (16x12, pointing right) — 云顶羽刃弹
  {
    const c = new IndexedCanvas(16, 12);
    c.poly([[2, 5.5], [7, 2.5], [14, 5.5], [7, 8.5]], '#5F94B8');
    c.poly([[3, 5.5], [7, 3.5], [13, 5.5], [7, 7.5]], '#A9D8EC');
    c.line(2, 5.5, 13, 5.5, '#FFF8E7', 1);
    c.px(13, 5, '#FFD166');
    c.px(14, 5, '#FFF8E7');
    c.px(4, 4, '#FFD166');
    c.px(4, 7, '#FFD166');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'proj_feather.png'));
  }

  // 6. fx/pickup_dew.png (14x14) — 青绿回血露珠
  {
    const c = new IndexedCanvas(14, 14);
    // Teardrop silhouette
    c.poly([[6.5, 1.5], [10.8, 7.5], [6.5, 11.5], [2.2, 7.5]], '#2D6B6E');
    c.circle(6.5, 8.2, 4.2, '#2D6B6E');
    c.poly([[6.5, 2.5], [9.8, 7.5], [6.5, 10.8], [3.2, 7.5]], '#4FAFAE');
    c.circle(6.5, 8.2, 3.4, '#4FAFAE');
    c.circle(6.0, 7.8, 2.2, '#9BE0D8');
    c.px(5, 6, '#E4F6FA');
    c.px(5, 7, '#FFF8E7');
    c.px(6, 5, '#FFF8E7');
    // Tiny emerald leaf highlight at top
    c.px(8, 3, '#86AE4C');
    c.px(9, 2, '#B5CF6A');
    c.addOutline('#3B2621');
    c.save(path.join(FX_DIR, 'pickup_dew.png'));
  }
}

// ============================================================================
// PART 6: 4 GENERIC GEAR SLOT PIXEL ICONS (24x24)
// ============================================================================

function genGearIcons() {
  // 1. ui/gear_armor.png (24x24) — 护甲槽位图标
  {
    const c = new IndexedCanvas(24, 24);
    // Pauldrons
    c.ellipse(5.5, 8.5, 3.8, 3.2, '#2C4466');
    c.ellipse(5.5, 8.0, 2.8, 2.2, '#4F81BD');
    c.px(5, 7, '#93BCE6');
    c.ellipse(18.5, 8.5, 3.8, 3.2, '#2C4466');
    c.ellipse(18.5, 8.0, 2.8, 2.2, '#4F81BD');
    c.px(18, 7, '#93BCE6');
    // Breastplate body
    c.poly([[6, 6], [18, 6], [17, 18], [12, 21], [7, 18]], '#2C4466');
    c.poly([[7, 7], [17, 7], [16, 17], [12, 19.5], [8, 17]], '#4F81BD');
    c.poly([[8, 8], [16, 8], [14.5, 14], [12, 15.5], [9.5, 14]], '#93BCE6');
    // Collar cutout & gold filigree trim
    c.rect(9, 5, 6, 2, '#FFD166');
    c.rect(11, 7, 2, 12, '#FFD166');
    c.rect(8, 15, 8, 2, '#E07A3A');
    c.rect(9, 15, 6, 1, '#FFD166');
    // Forest emerald core gem on chest
    c.circle(12, 11.5, 2.0, '#3F6E3A');
    c.px(12, 11, '#B5CF6A');
    c.px(11, 11, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(UI_DIR, 'gear_armor.png'));
  }

  // 2. ui/gear_boots.png (24x24) — 战靴槽位图标
  {
    const c = new IndexedCanvas(24, 24);
    // Swift feathered wing on back ankle
    c.poly([[9, 11], [2, 5], [3, 10], [8, 14]], '#5F94B8');
    c.poly([[9, 11], [4, 7], [5, 10], [8, 13]], '#A9D8EC');
    c.line(4, 6, 8, 11, '#FFF8E7', 1);
    // Tall leather-gold boot shaft & cuffed collar
    c.rect(8, 5, 7, 11, '#6B3320');
    c.rect(9, 6, 5, 9, '#B25A2E');
    c.rect(10, 6, 2, 8, '#E39256');
    c.rect(7, 4, 9, 3, '#E07A3A');
    c.rect(8, 5, 7, 1, '#FFD166');
    // Foot & reinforced toe-cap pointing right
    c.poly([[8, 15], [16, 15], [20, 17], [20, 20], [8, 20]], '#6B3320');
    c.poly([[9, 16], [15, 16], [19, 18], [19, 19], [9, 19]], '#B25A2E');
    c.rect(16, 17, 4, 2, '#FFD166');
    c.px(18, 17, '#FFF8E7');
    // Sole
    c.rect(8, 20, 12, 1, '#3E2A20');
    c.addOutline('#3B2621');
    c.save(path.join(UI_DIR, 'gear_boots.png'));
  }

  // 3. ui/gear_ring.png (24x24) — 徽戒槽位图标
  {
    const c = new IndexedCanvas(24, 24);
    // Golden band ring
    c.ring(12, 14, 5.2, 7.6, '#E07A3A');
    c.ring(12, 14, 5.8, 7.0, '#FFD166');
    c.px(7, 11, '#FFF1B8');
    c.px(16, 11, '#FFF1B8');
    c.px(12, 20, '#F5A84A');
    // Ornate prong crown setting on top
    c.rect(9, 6, 6, 3, '#E07A3A');
    c.rect(10, 7, 4, 2, '#FFD166');
    // Faceted glowing crimson-ruby crest gem!
    c.poly([[12, 2], [16, 5.5], [14, 8.5], [10, 8.5], [8, 5.5]], '#A8383E');
    c.poly([[12, 3], [15, 5.5], [13.5, 7.5], [10.5, 7.5], [9, 5.5]], '#D9584E');
    c.rect(11, 4, 2, 2, '#F7B3BE');
    c.px(11, 4, '#FFF8E7');
    // Sparkles
    c.px(5, 4, '#FFF1B8');
    c.px(19, 4, '#FFF8E7');
    c.addOutline('#3B2621');
    c.save(path.join(UI_DIR, 'gear_ring.png'));
  }

  // 4. ui/gear_amulet.png (24x24) — 护符槽位图标
  {
    const c = new IndexedCanvas(24, 24);
    // Braided necklace cord
    c.line(7, 3, 10, 8, '#A87F5A', 1);
    c.line(17, 3, 14, 8, '#A87F5A', 1);
    c.line(8, 2, 16, 2, '#DFC9A4', 1);
    // Golden filigree frame around pendant
    c.poly([[12, 7], [18, 13], [12, 21], [6, 13]], '#E07A3A');
    c.poly([[12, 8], [17, 13], [12, 20], [7, 13]], '#FFD166');
    // Luminous forest-teal sacred gem core
    c.poly([[12, 10], [15, 13], [12, 18], [9, 13]], '#2D6B6E');
    c.poly([[12, 11], [14, 13], [12, 16.5], [10, 13]], '#4FAFAE');
    c.rect(11, 12, 2, 2, '#9BE0D8');
    c.px(11, 12, '#FFF8E7');
    // Leaf filigree accents
    c.px(7, 9, '#86AE4C');
    c.px(17, 9, '#86AE4C');
    c.px(12, 6, '#FFF1B8');
    c.addOutline('#3B2621');
    c.save(path.join(UI_DIR, 'gear_amulet.png'));
  }
}

function main() {
  genRegularMonsters();
  genEliteMonsters();
  genBiomeBosses();
  genTreasureMonsters();
  genV13ProjectilesAndPickups();
  genGearIcons();
  console.log(
    '[ok] gen-v13-assets generated 14 new monsters (70 frames: 5 regular, 4 elite, 2 biome bosses, 3 gilded treasure), 6 enemy projectiles/pickups, and 4 gear icons strictly within the 61-color forest palette.'
  );
}

main();
