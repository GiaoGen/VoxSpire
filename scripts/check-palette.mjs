import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { FOREST_PALETTE, rgbToHex } from './art/palette-data.mjs';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public/assets');
const ALLOWED = new Set(FOREST_PALETTE.map((h) => h.toUpperCase()));

function walkPngs(dir, list = []) {
  if (!fs.existsSync(dir)) return list;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkPngs(full, list);
    } else if (entry.isFile() && entry.name.endsWith('.png')) {
      list.push(full);
    }
  }
  return list;
}

function main() {
  const files = walkPngs(ASSETS_DIR);
  if (files.length === 0) {
    console.log('check-palette: no PNG files found in public/assets yet.');
    return;
  }

  let totalViolations = 0;
  for (const file of files) {
    const png = PNG.sync.read(fs.readFileSync(file));
    const badColors = new Set();
    let badAlphaCount = 0;
    let pureBlackCount = 0;

    for (let i = 0; i < png.data.length; i += 4) {
      const r = png.data[i];
      const g = png.data[i + 1];
      const b = png.data[i + 2];
      const a = png.data[i + 3];

      if (a !== 0 && a !== 255) {
        badAlphaCount++;
        continue;
      }
      if (a === 0) continue;

      if (r === 0 && g === 0 && b === 0) {
        pureBlackCount++;
      }
      const hex = rgbToHex(r, g, b);
      if (!ALLOWED.has(hex)) {
        badColors.add(hex);
      }
    }

    if (badColors.size > 0 || badAlphaCount > 0 || pureBlackCount > 0) {
      totalViolations++;
      const rel = path.relative(ROOT, file);
      console.error(
        `[FAIL] ${rel}: badColors=${badColors.size} (${[...badColors].slice(0, 6).join(',')}), pureBlack=${pureBlackCount}, semiAlpha=${badAlphaCount}`
      );
    }
  }

  if (totalViolations > 0) {
    console.error(`check-palette FAILED: ${totalViolations}/${files.length} files violated palette rules.`);
    process.exit(1);
  }
  console.log(`check-palette PASSED: ${files.length} PNG files verified against 61-color forest palette (0 violations).`);
}

main();
