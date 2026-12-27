import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PNG } from 'pngjs';
import {
  PALETTE_RGB,
  OUTLINE_IDX,
  FLASH_IDX,
  CRIMSON_HIT_IDX,
  snapRgbToPaletteIndex,
  darkenPaletteIndex,
} from './palette-data.mjs';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'art/assets.json');
const RAW_DIR = path.join(ROOT, 'art-src/raw');
const OUT_ROOT = path.join(ROOT, 'public/assets');

function parseArgs() {
  const args = process.argv.slice(2);
  let onlyId = null;
  let includePoc = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--id' && args[i + 1]) {
      onlyId = args[i + 1];
      i++;
    } else if (args[i] === '--poc') {
      includePoc = true;
    }
  }
  return { onlyId, includePoc };
}

function saveIndexedPng(grid, width, height, outPath) {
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

function isMagentaLike(r, g, b, tol = 118) {
  const dr = r - 255;
  const dg = g;
  const db = b - 255;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  if (dist < tol) return true;
  // Soft magenta fringe (bright pink-purple with very low green and balanced R/B)
  if (r > 165 && b > 165 && g < 115 && Math.abs(r - b) < 75) return true;
  return false;
}

/**
 * Flood-fill magenta background removal starting from image edges.
 * Protects interior purple/crimson pixels (e.g., Firefly Weaver cloak, Owl King cape).
 */
function keyMagentaFloodFill(rgba, width, height) {
  const bg = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const pos = y * width + x;
    if (bg[pos]) return;
    const p = pos * 4;
    if (rgba[p + 3] < 128 || isMagentaLike(rgba[p], rgba[p + 1], rgba[p + 2], 145)) {
      bg[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    const neighbors = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const npos = ny * width + nx;
      if (bg[npos]) continue;
      const p = npos * 4;
      if (rgba[p + 3] < 128 || isMagentaLike(rgba[p], rgba[p + 1], rgba[p + 2], 120)) {
        bg[npos] = 1;
        queue[tail++] = npos;
      }
    }
  }

  // Also strip 1px-2px anti-aliased pink halo strictly adjacent to detected bg
  const halo = new Uint8Array(bg);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pos = y * width + x;
      if (bg[pos]) continue;
      if (bg[pos - 1] || bg[pos + 1] || bg[pos - width] || bg[pos + width]) {
        const p = pos * 4;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        if (r > 130 && b > 130 && g < 115 && r + b - 2 * g > 120) {
          halo[pos] = 1;
        }
      }
    }
  }
  return halo;
}

/**
 * Cleans isolated single-pixel noise using 3x3 majority filter while protecting dark eyes/outlines.
 */
function cleanIsolatedPixels(grid, width, height, protectDark = true) {
  const out = new Int32Array(grid);
  const counts = new Int32Array(PALETTE_RGB.length);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pos = y * width + x;
      const cur = grid[pos];
      if (cur < 0) continue;
      if (protectDark && cur === OUTLINE_IDX) continue;

      let sameNeighbors = 0;
      counts.fill(0);
      let bestColor = cur;
      let bestCount = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nv = grid[(y + dy) * width + (x + dx)];
          if (nv < 0) continue;
          if (nv === cur) sameNeighbors++;
          const c = ++counts[nv];
          if (c > bestCount) {
            bestCount = c;
            bestColor = nv;
          }
        }
      }

      if (sameNeighbors === 0 && bestCount >= 4) {
        out[pos] = bestColor;
      }
    }
  }
  return out;
}

function addOutline(grid, width, height) {
  const out = new Int32Array(grid);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pos = y * width + x;
      if (grid[pos] >= 0) continue;
      const up = y > 0 && grid[(y - 1) * width + x] >= 0;
      const dn = y < height - 1 && grid[(y + 1) * width + x] >= 0;
      const lf = x > 0 && grid[y * width + (x - 1)] >= 0;
      const rt = x < width - 1 && grid[y * width + (x + 1)] >= 0;
      if (up || dn || lf || rt) {
        out[pos] = OUTLINE_IDX;
      }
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
      if (touchesTransparent) {
        out[pos] = -1;
      }
    }
  }
  return out;
}

/**
 * Pixel-exact 2nd breathing frame (idle1) derived directly from idle0:
 * Keeps feet rows anchored, shifts upper ~68% down by 1px for crisp authentic pixel squash/breathing.
 */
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

  // Copy lower legs/feet unchanged
  for (let y = splitY; y <= maxY; y++) {
    for (let x = 0; x < width; x++) {
      shifted[y * width + x] = inner[y * width + x];
    }
  }
  // Shift upper body/head down 1px
  for (let y = minY; y < splitY; y++) {
    const ny = Math.min(height - 2, y + 1);
    for (let x = 0; x < width; x++) {
      const v = inner[y * width + x];
      if (v >= 0) shifted[ny * width + x] = v;
    }
  }
  return addOutline(shifted, width, height);
}

/**
 * Pixel-exact hurt recoil frame derived from idle0:
 * Shifts upper body 1px backward (left) and 1px down (recoil/flinch) with crimson rim highlight,
 * plus a pure Flash (#FFF8E7) flash silhouette frame for 80ms hit-flash.
 */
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

  // Add subtle crimson pain-rim on top-right edge of hurt frame
  const hurtWithOutline = addOutline(recoil, width, height);
  for (let y = minY; y < midY; y++) {
    for (let x = width - 2; x >= 1; x--) {
      if (recoil[y * width + x] >= 0) {
        hurtWithOutline[y * width + x] = CRIMSON_HIT_IDX;
        break;
      }
    }
  }

  // Pure Flash (#FFF8E7) silhouette with Umber outline
  const flashInner = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < recoil.length; i++) {
    if (recoil[i] >= 0) flashInner[i] = FLASH_IDX;
  }
  const flashWithOutline = addOutline(flashInner, width, height);

  return { hurt: hurtWithOutline, flash: flashWithOutline };
}

/**
 * Pixel-exact aggressive forward lunge/attack frame derived from idle0 (used when no separate AI attack raw exists):
 * Shears upper ~72% forward (+2px right) and dips 1px for crisp strike momentum with warm gold impact highlight.
 */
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
  return addOutline(lunge, width, height);
}

async function processBackground(asset, rawPath, outPath) {
  const [tw, th] = asset.targetSize;
  const { data } = await sharp(rawPath)
    .resize(tw * 2, th * 2, { fit: 'cover', position: 'centre' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const hiW = tw * 2;
  const hiH = th * 2;
  const snapped = new Int32Array(hiW * hiH);
  for (let i = 0; i < hiW * hiH; i++) {
    snapped[i] = snapRgbToPaletteIndex(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  }

  const out = new Int32Array(tw * th);
  const counts = new Int32Array(PALETTE_RGB.length);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      counts.fill(0);
      const a = snapped[(y * 2) * hiW + (x * 2)];
      const b = snapped[(y * 2) * hiW + (x * 2 + 1)];
      const c = snapped[(y * 2 + 1) * hiW + (x * 2)];
      const d = snapped[(y * 2 + 1) * hiW + (x * 2 + 1)];
      let best = a;
      let bestC = 0;
      for (const v of [a, b, c, d]) {
        const cnt = ++counts[v];
        if (cnt > bestC) {
          bestC = cnt;
          best = v;
        }
      }
      out[y * tw + x] = best;
    }
  }

  let cleaned = cleanIsolatedPixels(out, tw, th, false);
  const steps = asset.darkenSteps ?? 0;
  if (steps > 0) {
    for (let i = 0; i < cleaned.length; i++) {
      cleaned[i] = darkenPaletteIndex(cleaned[i], steps);
    }
  }

  if (asset.type === 'tile') {
    // Enforce vertical seamlessness on top/bottom 3px rows by mirroring subtle blend
    for (let x = 0; x < tw; x++) {
      cleaned[(th - 1) * tw + x] = cleaned[x];
      if (x % 2 === 0) {
        cleaned[(th - 2) * tw + x] = cleaned[tw + x];
      }
    }
  }

  saveIndexedPng(cleaned, tw, th, outPath);
}

async function processSprite(asset, rawPath, outPath) {
  const [canvasW, canvasH] = asset.targetSize;
  const { data, info } = await sharp(rawPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;
  const bg = keyMagentaFloodFill(data, W, H);

  let minX = W;
  let minY = H;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!bg[y * W + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    throw new Error(`Empty foreground after magenta keying for ${asset.id}`);
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  // Reserve 2px total (1px per side) for crisp outer outline
  const maxInnerW = canvasW - 2;
  const maxInnerH = canvasH - 2;
  const scale = Math.min(maxInnerW / cropW, maxInnerH / cropH);
  const targetW = Math.max(1, Math.round(cropW * scale));
  const targetH = Math.max(1, Math.round(cropH * scale));

  const cellW = cropW / targetW;
  const cellH = cropH / targetH;
  const innerGrid = new Int32Array(targetW * targetH).fill(-1);
  const counts = new Int32Array(PALETTE_RGB.length);

  for (let ty = 0; ty < targetH; ty++) {
    const sy0 = minY + Math.floor(ty * cellH);
    const sy1 = Math.min(maxY + 1, Math.max(sy0 + 1, minY + Math.floor((ty + 1) * cellH)));
    for (let tx = 0; tx < targetW; tx++) {
      const sx0 = minX + Math.floor(tx * cellW);
      const sx1 = Math.min(maxX + 1, Math.max(sx0 + 1, minX + Math.floor((tx + 1) * cellW)));
      let fgCount = 0;
      let total = 0;
      counts.fill(0);
      let bestColor = -1;
      let bestCount = 0;

      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          total++;
          const pos = sy * W + sx;
          if (bg[pos]) continue;
          fgCount++;
          const p = pos * 4;
          const idx = snapRgbToPaletteIndex(data[p], data[p + 1], data[p + 2]);
          const c = ++counts[idx];
          if (c > bestCount) {
            bestCount = c;
            bestColor = idx;
          }
        }
      }

      if (total > 0 && fgCount / total >= 0.45 && bestColor >= 0) {
        innerGrid[ty * targetW + tx] = bestColor;
      }
    }
  }

  const cleanedInner = cleanIsolatedPixels(innerGrid, targetW, targetH, true);

  // Place inside fixed target canvas (bottom-aligned for characters/monsters, centered for weapons)
  const canvas = new Int32Array(canvasW * canvasH).fill(-1);
  const offsetX = Math.floor((canvasW - targetW) / 2);
  const offsetY =
    asset.type === 'weapon'
      ? Math.floor((canvasH - targetH) / 2)
      : canvasH - 1 - targetH;

  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const v = cleanedInner[y * targetW + x];
      if (v >= 0) {
        const cx = offsetX + x;
        const cy = offsetY + y;
        if (cx >= 1 && cx < canvasW - 1 && cy >= 1 && cy < canvasH - 1) {
          canvas[cy * canvasW + cx] = v;
        }
      }
    }
  }

  const finalGrid = addOutline(canvas, canvasW, canvasH);
  saveIndexedPng(finalGrid, canvasW, canvasH, outPath);

  if (asset.deriveIdle1) {
    const idle1Path = outPath.replace(/_idle0\.png$/, '_idle1.png');
    const idle1Grid = deriveIdle1(finalGrid, canvasW, canvasH);
    saveIndexedPng(idle1Grid, canvasW, canvasH, idle1Path);
  }
  if (asset.deriveHurt) {
    const hurtPath = outPath.replace(/_idle0\.png$/, '_hurt.png');
    const flashPath = outPath.replace(/_idle0\.png$/, '_flash.png');
    const { hurt, flash } = deriveHurtFrames(finalGrid, canvasW, canvasH);
    saveIndexedPng(hurt, canvasW, canvasH, hurtPath);
    saveIndexedPng(flash, canvasW, canvasH, flashPath);
  }
  if (asset.deriveAttack) {
    const attackPath = outPath.replace(/_idle0\.png$/, '_attack.png');
    const attackGrid = deriveAttackFrame(finalGrid, canvasW, canvasH);
    saveIndexedPng(attackGrid, canvasW, canvasH, attackPath);
  }
}

function resolveRawPath(rawFile) {
  const direct = path.join(RAW_DIR, rawFile);
  if (fs.existsSync(direct)) return direct;
  const stem = rawFile.replace(/\.[^.]+$/, '');
  for (const ext of ['.png', '.jpeg', '.jpg', '.webp']) {
    const candidate = path.join(RAW_DIR, stem + ext);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function main() {
  const { onlyId, includePoc } = parseArgs();
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));
  let processed = 0;
  let skipped = 0;

  if (includePoc) {
    const pocRawDir = path.join(ROOT, 'doc/art-poc/raw');
    const pocJobs = [
      {
        id: 'poc_bg_canopy_dark',
        type: 'bg',
        raw: path.join(pocRawDir, 'bg_canopy.jpg'),
        out: path.join(OUT_ROOT, 'poc/bg_canopy_dark.png'),
        targetSize: [640, 360],
        darkenSteps: 1,
      },
      {
        id: 'poc_hero_knight',
        type: 'sprite',
        raw: path.join(pocRawDir, 'hero_acorn_knight.jpg'),
        out: path.join(OUT_ROOT, 'poc/hero_acorn_knight_idle0.png'),
        targetSize: [32, 32],
        deriveIdle1: true,
        deriveHurt: true,
      },
      {
        id: 'poc_mon_squirrel',
        type: 'sprite',
        raw: path.join(pocRawDir, 'monster_squirrel.jpg'),
        out: path.join(OUT_ROOT, 'poc/mon_squirrel_idle0.png'),
        targetSize: [24, 24],
        deriveIdle1: true,
        deriveHurt: true,
      },
    ];
    for (const job of pocJobs) {
      if (!fs.existsSync(job.raw)) continue;
      if (job.type === 'bg') {
        await processBackground(job, job.raw, job.out);
      } else {
        await processSprite(job, job.raw, job.out);
      }
      console.log(`[ok] ${job.id} -> ${path.relative(ROOT, job.out)}`);
      processed++;
    }
  }

  for (const asset of manifest.assets) {
    if (onlyId && asset.id !== onlyId) continue;
    const rawPath = resolveRawPath(asset.rawFile);
    if (!rawPath) {
      console.log(`[skip] ${asset.id} (missing raw: art-src/raw/${asset.rawFile})`);
      skipped++;
      continue;
    }
    const outPath = path.join(OUT_ROOT, asset.outputFile);
    if (asset.type === 'bg' || asset.type === 'tile') {
      await processBackground(asset, rawPath, outPath);
    } else {
      await processSprite(asset, rawPath, outPath);
    }
    console.log(`[ok] ${asset.id} -> public/assets/${asset.outputFile}`);
    processed++;
  }
  console.log(`pixelize done: ${processed} processed, ${skipped} skipped.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
