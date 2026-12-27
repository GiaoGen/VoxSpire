import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'public/assets');
const PREVIEW_DIR = path.join(ROOT, 'art-src/previews');

async function upscaleNearest(srcPath, destPath, scale) {
  const meta = await sharp(srcPath).metadata();
  if (!meta.width || !meta.height) return;
  await sharp(srcPath)
    .resize(meta.width * scale, meta.height * scale, { kernel: 'nearest' })
    .png()
    .toFile(destPath);
}

async function makeStrip(paths, destPath, scale = 8) {
  const existing = paths.filter((p) => fs.existsSync(p));
  if (existing.length === 0) return;

  const buffers = [];
  let maxH = 0;
  let totalW = 0;
  const pad = 4 * scale;

  for (const p of existing) {
    const meta = await sharp(p).metadata();
    const w = (meta.width || 16) * scale;
    const h = (meta.height || 16) * scale;
    const buf = await sharp(p)
      .resize(w, h, { kernel: 'nearest' })
      .png()
      .toBuffer();
    buffers.push({ buf, w, h });
    totalW += w + pad;
    if (h > maxH) maxH = h;
  }

  const canvasW = totalW + pad;
  const canvasH = maxH + pad * 2;
  const composites = [];
  let curX = pad;
  for (const item of buffers) {
    composites.push({
      input: item.buf,
      left: curX,
      top: canvasH - pad - item.h,
    });
    curX += item.w + pad;
  }

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 31, g: 42, b: 34, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(destPath);
}

async function main() {
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });

  // 1. Hero & weapon strips (idle0 | idle1 | cast | hurt | weapon)
  const heroDefs = [
    ['acorn_knight', 'acorn_sword'],
    ['firefly_weaver', 'firefly_staff'],
    ['feather_ranger', 'leaf_bow'],
  ];
  for (const [hero, weapon] of heroDefs) {
    await makeStrip(
      [
        path.join(ASSETS_DIR, `heroes/${hero}_idle0.png`),
        path.join(ASSETS_DIR, `heroes/${hero}_idle1.png`),
        path.join(ASSETS_DIR, `heroes/${hero}_cast.png`),
        path.join(ASSETS_DIR, `heroes/${hero}_hurt.png`),
        path.join(ASSETS_DIR, `weapons/${weapon}.png`),
      ],
      path.join(PREVIEW_DIR, `strip_hero_${hero}.png`),
      8
    );
  }

  // 2. Monster strips (idle0 | idle1 | attack | hurt)
  for (const mon of ['parrot', 'squirrel', 'scarecrow', 'owl_king']) {
    const scale = mon === 'owl_king' ? 4 : mon === 'scarecrow' ? 6 : 8;
    await makeStrip(
      [
        path.join(ASSETS_DIR, `monsters/${mon}_idle0.png`),
        path.join(ASSETS_DIR, `monsters/${mon}_idle1.png`),
        path.join(ASSETS_DIR, `monsters/${mon}_attack.png`),
        path.join(ASSETS_DIR, `monsters/${mon}_hurt.png`),
      ],
      path.join(PREVIEW_DIR, `strip_mon_${mon}.png`),
      scale
    );
  }

  // 3. Composite scene check (L3 canopy + heroes + monsters at 2x + grayscale)
  const l3Path = path.join(ASSETS_DIR, 'bg/l3_canopy.png');
  if (fs.existsSync(l3Path)) {
    const overlays = [
      ['heroes/acorn_knight_idle0.png', 290, 175],
      ['heroes/firefly_weaver_idle0.png', 240, 195],
      ['heroes/feather_ranger_idle0.png', 340, 195],
      ['monsters/parrot_idle0.png', 190, 145],
      ['monsters/squirrel_idle0.png', 415, 165],
      ['monsters/scarecrow_idle0.png', 445, 200],
    ];
    const comps = [];
    for (const [rel, left, top] of overlays) {
      const fp = path.join(ASSETS_DIR, rel);
      if (fs.existsSync(fp)) {
        comps.push({ input: fp, left, top });
      }
    }
    const comp1x = path.join(PREVIEW_DIR, 'scene_l3_comp_1x.png');
    await sharp(l3Path).composite(comps).png().toFile(comp1x);
    await upscaleNearest(comp1x, path.join(PREVIEW_DIR, 'scene_l3_comp_x2.png'), 2);
    await sharp(path.join(PREVIEW_DIR, 'scene_l3_comp_x2.png'))
      .grayscale()
      .png()
      .toFile(path.join(PREVIEW_DIR, 'scene_l3_comp_gray_x2.png'));
  }

  // 4. Grayscale check for every generated background
  for (const bg of ['l0_camp', 'l1_roots', 'l2_trunk', 'l3_canopy', 'l4_cloud']) {
    const fp = path.join(ASSETS_DIR, `bg/${bg}.png`);
    if (fs.existsSync(fp)) {
      await sharp(fp)
        .grayscale()
        .png()
        .toFile(path.join(PREVIEW_DIR, `gray_${bg}.png`));
    }
  }

  // 5. PoC baseline strips (if poc/ exists)
  const pocDir = path.join(ASSETS_DIR, 'poc');
  if (fs.existsSync(pocDir)) {
    await makeStrip(
      [
        path.join(pocDir, 'hero_acorn_knight_idle0.png'),
        path.join(pocDir, 'hero_acorn_knight_idle1.png'),
        path.join(pocDir, 'hero_acorn_knight_hurt.png'),
        path.join(pocDir, 'hero_acorn_knight_flash.png'),
      ],
      path.join(PREVIEW_DIR, 'strip_poc_knight.png'),
      8
    );
    await makeStrip(
      [
        path.join(pocDir, 'mon_squirrel_idle0.png'),
        path.join(pocDir, 'mon_squirrel_idle1.png'),
        path.join(pocDir, 'mon_squirrel_hurt.png'),
        path.join(pocDir, 'mon_squirrel_flash.png'),
      ],
      path.join(PREVIEW_DIR, 'strip_poc_squirrel.png'),
      8
    );
  }

  console.log('[ok] previews written to art-src/previews/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
