import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { hexToRgb } from './art/palette-data.mjs';

const ROOT = process.cwd();
const UI_DIR = path.join(ROOT, 'public/assets/ui');
const FX_DIR = path.join(ROOT, 'public/assets/fx');
const WEAPONS_DIR = path.join(ROOT, 'public/assets/weapons');

class PixelCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.png = new PNG({ width, height });
    this.png.data.fill(0);
  }

  px(x, y, hex) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const p = (iy * this.width + ix) * 4;
    if (!hex) {
      this.png.data[p] = 0;
      this.png.data[p + 1] = 0;
      this.png.data[p + 2] = 0;
      this.png.data[p + 3] = 0;
      return;
    }
    const [r, g, b] = hexToRgb(hex);
    this.png.data[p] = r;
    this.png.data[p + 1] = g;
    this.png.data[p + 2] = b;
    this.png.data[p + 3] = 255;
  }

  rect(x, y, w, h, hex) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.px(x + dx, y + dy, hex);
      }
    }
  }

  circle(cx, cy, r, hex) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r * r) this.px(x, y, hex);
      }
    }
  }

  ring(cx, cy, rMin, rMax, hex) {
    for (let y = Math.floor(cy - rMax); y <= Math.ceil(cy + rMax); y++) {
      for (let x = Math.floor(cx - rMax); x <= Math.ceil(cx + rMax); x++) {
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 >= rMin * rMin && d2 <= rMax * rMax) this.px(x, y, hex);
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

  save(outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, PNG.sync.write(this.png));
  }
}

function genNineSliceBox(outPath, w, h, border, innerShadow, fill, highlight, tail = false) {
  const c = new PixelCanvas(w, h);
  const bodyH = tail ? h - 4 : h;
  c.rect(1, 0, w - 2, bodyH, border);
  c.rect(0, 1, w, bodyH - 2, border);
  c.rect(1, 1, w - 2, bodyH - 2, fill);
  // Top highlight & bottom inner shadow
  c.rect(2, 1, w - 4, 1, highlight);
  c.rect(1, bodyH - 2, w - 2, 1, innerShadow);
  // Corner notches
  c.px(1, 1, innerShadow);
  c.px(w - 2, 1, innerShadow);
  if (tail) {
    const cx = Math.floor(w / 2);
    c.rect(cx - 2, bodyH - 1, 5, 1, fill);
    c.px(cx - 3, bodyH - 1, border);
    c.px(cx + 3, bodyH - 1, border);
    c.rect(cx - 1, bodyH, 3, 1, fill);
    c.px(cx - 2, bodyH, border);
    c.px(cx + 2, bodyH, border);
    c.px(cx, bodyH + 1, fill);
    c.px(cx - 1, bodyH + 1, border);
    c.px(cx + 1, bodyH + 1, border);
    c.px(cx, bodyH + 2, border);
  }
  c.save(outPath);
}

function genVines() {
  // 16x16 vine stem segment
  const stem = new PixelCanvas(16, 16);
  stem.drawAscii(
    [
      '......oGLo......',
      '.....oGGLGo.....',
      '.....oDGGLo.....',
      '.....oDGGoo.....',
      '....oDGGLGo.....',
      '....oGGLGDo.....',
      '....oGLGDoo.....',
      '.....oGGLGo.....',
      '.....oDGGLo.....',
      '......oGGLo.....',
      '.....oGGLGo.....',
      '.....oDGGLo.....',
      '....oDGGLGo.....',
      '....oGGLGDo.....',
      '.....oGGLo......',
      '......oGLo......',
    ],
    { o: '#3B2621', D: '#2C5234', G: '#3F6E3A', L: '#86AE4C' }
  );
  stem.save(path.join(FX_DIR, 'vine_stem.png'));

  // 16x16 vine leaf
  const leaf = new PixelCanvas(16, 16);
  leaf.drawAscii(
    [
      '................',
      '................',
      '.......oooo.....',
      '.....ooLLBBo....',
      '....oGGLLBBo....',
      '...oDGGLLGo.....',
      '..oDDGGGGo......',
      '.ooDDGGoo.......',
      '..oooo..........',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    { o: '#3B2621', D: '#1E3A2A', G: '#3F6E3A', L: '#86AE4C', B: '#B5CF6A' }
  );
  leaf.save(path.join(FX_DIR, 'vine_leaf.png'));

  // 16x16 vine bud
  const bud = new PixelCanvas(16, 16);
  bud.drawAscii(
    [
      '................',
      '......oooo......',
      '.....oPPPPo.....',
      '....oPPRRPPo....',
      '....oPRRRPPo....',
      '....oPPRRPo.....',
      '.....oGGGo......',
      '.....oDGLo......',
      '......oGLo......',
      '......oDGo......',
      '.......oo.......',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
    { o: '#3B2621', P: '#E07A8E', R: '#F7B3BE', G: '#3F6E3A', D: '#2C5234', L: '#86AE4C' }
  );
  bud.save(path.join(FX_DIR, 'vine_bud.png'));

  // 16x16 vine blossom (bloomed)
  const bloom = new PixelCanvas(16, 16);
  bloom.drawAscii(
    [
      '.....oooooo.....',
      '....oPPWWPPo....',
      '...oPPRRRRPPo...',
      '..oPRRYYYYRRPo..',
      '.oPPRYWWWWYRPPo.',
      '.oPPRYWYYWYRPPo.',
      '..oPRRYYYYRRPo..',
      '...oPPRRRRPPo...',
      '....oPDDDDPPo...',
      '.....ooGGoo.....',
      '......oDGLo.....',
      '.....oGGGLGo....',
      '......oDGLo.....',
      '.......oo.......',
      '................',
      '................',
    ],
    {
      o: '#3B2621',
      P: '#B8506A',
      R: '#E07A8E',
      W: '#F7B3BE',
      Y: '#FFD166',
      D: '#B8506A',
      G: '#3F6E3A',
      L: '#86AE4C',
    }
  );
  bloom.save(path.join(FX_DIR, 'vine_bloom.png'));
}

function genUiIcons() {
  // Heart 16x16
  const heart = new PixelCanvas(16, 16);
  heart.drawAscii(
    [
      '................',
      '................',
      '...ooo....ooo...',
      '..oRRRo..oRRRo..',
      '.oRWWWRooRRRRRo.',
      '.oRWWWRRRRRRRRo.',
      '.oRRRRRRRRRRRRo.',
      '..oRRRRRRRRRRo..',
      '...oRRRRRRRRo...',
      '....oRRRRRRo....',
      '.....oDRRDo.....',
      '......oDDo......',
      '.......oo.......',
      '................',
      '................',
      '................',
    ],
    { o: '#3B2621', R: '#D9584E', W: '#F08A6E', D: '#A8383E' }
  );
  heart.save(path.join(UI_DIR, 'icon_heart.png'));

  // Heart empty 16x16
  const heartEmpty = new PixelCanvas(16, 16);
  heartEmpty.drawAscii(
    [
      '................',
      '................',
      '...ooo....ooo...',
      '..oDDDo..oDDDo..',
      '.oDDDDDooDDDDDo.',
      '.oDDDDDDDDDDDDo.',
      '.oDDDDDDDDDDDDo.',
      '..oDDDDDDDDDDo..',
      '...oDDDDDDDDo...',
      '....oDDDDDDo....',
      '.....oDDDDo.....',
      '......oDDo......',
      '.......oo.......',
      '................',
      '................',
      '................',
    ],
    { o: '#3B2621', D: '#5A3D30' }
  );
  heartEmpty.save(path.join(UI_DIR, 'icon_heart_empty.png'));

  // Coin 16x16
  const coin = new PixelCanvas(16, 16);
  coin.drawAscii(
    [
      '................',
      '.....oooooo.....',
      '...ooYYYYYYoo...',
      '..oYYWWWWYYYYo..',
      '..oYWWYYYYGGYo..',
      '.oYYWYYYYYGGYYo.',
      '.oYYWYYGGYGGYYo.',
      '.oYYWYYGGYGGYYo.',
      '.oYYWYYYYYGGYYo.',
      '..oYYYYYYYGGYo..',
      '..oYGGGGGGGGYo..',
      '...ooGGGGGGoo...',
      '.....oooooo.....',
      '................',
      '................',
      '................',
    ],
    { o: '#3B2621', Y: '#FFD166', W: '#FFF1B8', G: '#E07A3A' }
  );
  coin.save(path.join(UI_DIR, 'icon_coin.png'));

  // Mic 16x16
  const mic = new PixelCanvas(16, 16);
  mic.drawAscii(
    [
      '................',
      '......oooo......',
      '.....oWWWWo.....',
      '.....oWPPWo.....',
      '.....oWPPWo.....',
      '.....oWPPWo.....',
      '...o.oPPPPo.o...',
      '...o.oDDDDoo....',
      '...oo.oooo.oo...',
      '....oooooooo....',
      '.......oo.......',
      '.......oo.......',
      '.....oooooo.....',
      '....oDDDDDDo....',
      '.....oooooo.....',
      '................',
    ],
    { o: '#3B2621', W: '#FFF8E7', P: '#DFC9A4', D: '#B8946A' }
  );
  mic.save(path.join(UI_DIR, 'icon_mic.png'));

  // Pause & Settings & Debug icons (16x16 pixel UI)
  const pause = new PixelCanvas(16, 16);
  pause.rect(3, 2, 4, 12, '#3B2621');
  pause.rect(4, 3, 2, 10, '#F4E6CC');
  pause.rect(9, 2, 4, 12, '#3B2621');
  pause.rect(10, 3, 2, 10, '#F4E6CC');
  pause.save(path.join(UI_DIR, 'icon_pause.png'));

  const gear = new PixelCanvas(16, 16);
  gear.circle(7.5, 7.5, 5, '#3B2621');
  gear.circle(7.5, 7.5, 4, '#DFC9A4');
  gear.circle(7.5, 7.5, 2, '#3B2621');
  gear.rect(6, 1, 4, 2, '#DFC9A4');
  gear.rect(6, 13, 4, 2, '#DFC9A4');
  gear.rect(1, 6, 2, 4, '#DFC9A4');
  gear.rect(13, 6, 2, 4, '#DFC9A4');
  gear.save(path.join(UI_DIR, 'icon_settings.png'));

  // 5 Card Icons (24x24)
  // 1. Acorn Meteor
  const meteor = new PixelCanvas(24, 24);
  meteor.circle(12, 13, 8, '#3B2621');
  meteor.circle(12, 13, 7, '#B25A2E');
  meteor.circle(11, 12, 5, '#E39256');
  meteor.rect(5, 6, 14, 4, '#3B2621');
  meteor.rect(6, 7, 12, 3, '#6E4B36');
  meteor.rect(11, 3, 2, 4, '#3B2621');
  meteor.px(12, 4, '#8A6244');
  meteor.ring(12, 13, 8, 9.5, '#FFD166');
  meteor.save(path.join(UI_DIR, 'card_meteor.png'));

  // 2. Leaf Storm
  const storm = new PixelCanvas(24, 24);
  storm.rect(4, 5, 16, 3, '#5C8C3E');
  storm.rect(6, 9, 12, 3, '#86AE4C');
  storm.rect(8, 13, 8, 3, '#B5CF6A');
  storm.rect(10, 17, 4, 3, '#FFF1B8');
  storm.px(3, 6, '#3B2621');
  storm.px(20, 6, '#3B2621');
  storm.px(5, 10, '#3B2621');
  storm.px(18, 10, '#3B2621');
  storm.px(18, 4, '#FFD166');
  storm.px(5, 15, '#FFD166');
  storm.save(path.join(UI_DIR, 'card_storm.png'));

  // 3. Frost Dew
  const frost = new PixelCanvas(24, 24);
  frost.rect(11, 3, 2, 18, '#A9D8EC');
  frost.rect(3, 11, 18, 2, '#A9D8EC');
  for (let i = 5; i <= 18; i++) {
    frost.px(i, i, '#E4F6FA');
    frost.px(23 - i, i, '#E4F6FA');
  }
  frost.circle(11.5, 11.5, 3, '#FFF8E7');
  frost.ring(11.5, 11.5, 4, 5, '#5F94B8');
  frost.save(path.join(UI_DIR, 'card_frost.png'));

  // 4. Focus Charge (屏息咏唱)
  const charge = new PixelCanvas(24, 24);
  charge.ring(11.5, 11.5, 7, 9, '#5F94B8');
  charge.ring(11.5, 11.5, 4, 6, '#FFD166');
  charge.circle(11.5, 11.5, 3, '#FFF1B8');
  charge.save(path.join(UI_DIR, 'card_charge.png'));

  // 5. Speechless Debuff (哑口无言)
  const speechless = new PixelCanvas(24, 24);
  speechless.circle(12, 12, 9, '#3B2621');
  speechless.circle(12, 12, 8, '#8E62AE');
  speechless.rect(9, 6, 6, 2, '#FFF1B8');
  speechless.rect(13, 8, 2, 3, '#FFF1B8');
  speechless.rect(11, 11, 2, 2, '#FFF1B8');
  speechless.rect(11, 15, 2, 2, '#FFF1B8');
  speechless.save(path.join(UI_DIR, 'card_speechless.png'));

  // Nine-slice parchment bubble & panel
  genNineSliceBox(
    path.join(UI_DIR, 'bubble_9slice.png'),
    24,
    24,
    '#3B2621',
    '#B8946A',
    '#F4E6CC',
    '#FFF8E7',
    true
  );
  genNineSliceBox(
    path.join(UI_DIR, 'panel_9slice.png'),
    24,
    24,
    '#3B2621',
    '#7A5638',
    '#DFC9A4',
    '#F4E6CC',
    false
  );
}

function genCombatFx() {
  // Sword slash arc 28x28
  const slash = new PixelCanvas(28, 28);
  for (let deg = -65; deg <= 65; deg += 2) {
    const rad = (deg * Math.PI) / 180;
    for (let r = 8; r <= 12; r++) {
      const x = 10 + Math.cos(rad) * r;
      const y = 14 + Math.sin(rad) * r;
      const color = r >= 11 ? '#FFF8E7' : r >= 10 ? '#A9D8EC' : '#5F94B8';
      slash.px(x, y, color);
    }
  }
  slash.save(path.join(FX_DIR, 'slash_arc.png'));

  // Crit golden slash arc 32x32
  const critSlash = new PixelCanvas(32, 32);
  for (let deg = -75; deg <= 75; deg += 2) {
    const rad = (deg * Math.PI) / 180;
    for (let r = 9; r <= 14; r++) {
      const x = 12 + Math.cos(rad) * r;
      const y = 16 + Math.sin(rad) * r;
      const color = r >= 13 ? '#FFF1B8' : r >= 11 ? '#FFD166' : '#F5A84A';
      critSlash.px(x, y, color);
    }
  }
  critSlash.save(path.join(FX_DIR, 'slash_crit.png'));

  // Stun question mark 12x12 (for guard-break dizzy animation)
  const stunQ = new PixelCanvas(12, 12);
  stunQ.drawAscii(
    [
      '...oooooo...',
      '..oYYYYYYo..',
      '..oYYooYYo..',
      '..ooo..YYo..',
      '......oYYo..',
      '.....oYYo...',
      '.....oYYo...',
      '.....oooo...',
      '.....oYYo...',
      '.....oYYo...',
      '.....oooo...',
      '............',
    ],
    { o: '#3B2621', Y: '#FFD166' }
  );
  stunQ.save(path.join(FX_DIR, 'stun_question.png'));

  // Shield ripple 36x36 (言灵护体减伤护盾弧光 / 绝招起手波纹)
  const ripple = new PixelCanvas(36, 36);
  ripple.ring(17.5, 17.5, 15, 16.5, '#5F94B8');
  ripple.ring(17.5, 17.5, 13.5, 14.8, '#A9D8EC');
  ripple.ring(17.5, 17.5, 11.8, 12.6, '#E4F6FA');
  ripple.save(path.join(FX_DIR, 'shield_ripple.png'));

  // Ultimate cast rune ring 48x48
  const ultRing = new PixelCanvas(48, 48);
  ultRing.ring(23.5, 23.5, 20, 22, '#E07A3A');
  ultRing.ring(23.5, 23.5, 17, 19, '#FFD166');
  ultRing.ring(23.5, 23.5, 12, 13.5, '#FFF1B8');
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ultRing.circle(23.5 + Math.cos(a) * 18, 23.5 + Math.sin(a) * 18, 1.5, '#FFF8E7');
  }
  ultRing.save(path.join(FX_DIR, 'ult_rune_ring.png'));

  // 4-step quantized pixel light halo (160x160, using strictly palette colors for preview/mask reference)
  const halo = new PixelCanvas(160, 160);
  halo.circle(80, 80, 76, '#1F2A22');
  halo.circle(80, 80, 62, '#3E2A20');
  halo.circle(80, 80, 46, '#E07A3A');
  halo.circle(80, 80, 28, '#FFF1B8');
  halo.save(path.join(FX_DIR, 'light_halo_4step.png'));

  // Voice bolt 8x8
  const bolt = new PixelCanvas(8, 8);
  bolt.circle(3.5, 3.5, 3.2, '#5F94B8');
  bolt.circle(3.5, 3.5, 2.2, '#A9D8EC');
  bolt.circle(3.5, 3.5, 1.1, '#E4F6FA');
  bolt.save(path.join(FX_DIR, 'voice_bolt.png'));

  // Particle squares 4x4 (firefly, leaf, spark)
  const firefly = new PixelCanvas(4, 4);
  firefly.rect(0, 0, 4, 4, '#F5A84A');
  firefly.rect(1, 1, 2, 2, '#FFF1B8');
  firefly.save(path.join(FX_DIR, 'particle_firefly.png'));

  const leafP = new PixelCanvas(4, 4);
  leafP.px(1, 0, '#86AE4C');
  leafP.px(2, 1, '#5C8C3E');
  leafP.px(1, 1, '#B5CF6A');
  leafP.px(2, 2, '#3F6E3A');
  leafP.save(path.join(FX_DIR, 'particle_leaf.png'));

  // Foot shadow 20x8 (Umber ellipse)
  const shadow = new PixelCanvas(20, 8);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 20; x++) {
      const dx = (x - 9.5) / 9;
      const dy = (y - 3.5) / 3;
      if (dx * dx + dy * dy <= 1) shadow.px(x, y, '#2A1A14');
    }
  }
  shadow.save(path.join(FX_DIR, 'foot_shadow.png'));

  // --- CR-006: Class-Specific Combat Projectiles & Impact FX ---

  // 1. Ranger Leaf Arrow (16x7, pointing right)
  const arrowLeaf = new PixelCanvas(16, 7);
  arrowLeaf.drawAscii(
    [
      '...........oo...',
      '.oo.......oCCo..',
      'oLLooooooooCCCo.',
      'oBBBBBBBBBBWWWCo',
      'oLLooooooooCCCo.',
      '.oo.......oCCo..',
      '...........oo...',
    ],
    { o: '#3B2621', L: '#86AE4C', B: '#DFC9A4', C: '#A9D8EC', W: '#FFF8E7' }
  );
  arrowLeaf.save(path.join(FX_DIR, 'arrow_leaf.png'));

  // 2. Ranger Golden Piercing Heavy Arrow (20x9, pointing right)
  const arrowGold = new PixelCanvas(20, 9);
  arrowGold.drawAscii(
    [
      '..............oo....',
      '.ooo.........oYYo...',
      'oOOYo.......oYWWYo..',
      'oYYYOoooooooYWWWWYo.',
      'oWWYYYYYYYYYWWWWWWYo',
      'oYYYOoooooooYWWWWYo.',
      'oOOYo.......oYWWYo..',
      '.ooo.........oYYo...',
      '..............oo....',
    ],
    { o: '#3B2621', O: '#E07A3A', Y: '#FFD166', W: '#FFF8E7' }
  );
  arrowGold.save(path.join(FX_DIR, 'arrow_gold.png'));

  // 3. Mage Homing Firefly Energy Orb (12x12)
  const orbFirefly = new PixelCanvas(12, 12);
  orbFirefly.circle(5.5, 5.5, 5.2, '#4E3366');
  orbFirefly.circle(5.5, 5.5, 4.1, '#8E62AE');
  orbFirefly.circle(5.5, 5.5, 3.0, '#C9A2E0');
  orbFirefly.circle(5.5, 5.5, 1.9, '#FFF1B8');
  orbFirefly.px(5, 5, '#FFF8E7');
  orbFirefly.save(path.join(FX_DIR, 'orb_firefly.png'));

  // 4. Mage Evolved Starburst Energy Orb (14x14)
  const orbStar = new PixelCanvas(14, 14);
  orbStar.circle(6.5, 6.5, 5.8, '#8E62AE');
  orbStar.circle(6.5, 6.5, 4.4, '#FFD166');
  orbStar.circle(6.5, 6.5, 2.8, '#FFF1B8');
  orbStar.rect(6, 0, 2, 14, '#FFF8E7');
  orbStar.rect(0, 6, 14, 2, '#FFF8E7');
  orbStar.circle(6.5, 6.5, 3.2, '#FFF1B8');
  orbStar.px(6, 6, '#FFF8E7');
  orbStar.save(path.join(FX_DIR, 'orb_star.png'));

  // 5. Mage Starburst Impact Ring (32x32)
  const starburst = new PixelCanvas(32, 32);
  starburst.ring(15.5, 15.5, 11.5, 13.5, '#8E62AE');
  starburst.ring(15.5, 15.5, 8.5, 10.5, '#C9A2E0');
  starburst.ring(15.5, 15.5, 5.0, 6.5, '#FFD166');
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    for (let r = 4; r <= 14; r += 2) {
      starburst.px(15.5 + Math.cos(a) * r, 15.5 + Math.sin(a) * r, r > 10 ? '#FFF1B8' : '#FFF8E7');
    }
  }
  starburst.save(path.join(FX_DIR, 'starburst_fx.png'));

  // 6. Knight Lv.5 Sacred Radiant Slash Arc (40x40)
  const slashLv5 = new PixelCanvas(40, 40);
  for (let deg = -88; deg <= 88; deg += 1.5) {
    const rad = (deg * Math.PI) / 180;
    for (let r = 11; r <= 18; r++) {
      const x = 14 + Math.cos(rad) * r;
      const y = 20 + Math.sin(rad) * r;
      const color =
        r >= 17 ? '#FFF8E7' : r >= 15 ? '#FFD166' : r >= 13 ? '#B5CF6A' : '#5C8C3E';
      slashLv5.px(x, y, color);
    }
  }
  slashLv5.save(path.join(FX_DIR, 'slash_lv5.png'));

  // 7. Monster Ground Slam / Soundwave Shockwave (32x14)
  const slam = new PixelCanvas(32, 14);
  for (let y = 0; y < 14; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x - 15.5) / 14;
      const dy = (y - 6.5) / 5.5;
      const d = dx * dx + dy * dy;
      if (d <= 1 && d >= 0.58) {
        slam.px(x, y, d >= 0.82 ? '#E07A3A' : '#FFD166');
      }
    }
  }
  slam.save(path.join(FX_DIR, 'shockwave_slam.png'));
}

function genWeapons() {
  // 1. Acorn Knight Wooden Rune Broadsword (22x10, pointing right, handle on left)
  const sword = new PixelCanvas(22, 10);
  sword.drawAscii(
    [
      '......................',
      '.....oo...............',
      '....oGGo.oooooooooo...',
      '.oooGWWGoBBBCCBBBBBo..',
      'oHHHGWWGBBCCCCCBBBBBo.',
      'oHHHGWWGBBBCCBBBBBBBo.',
      '.oooGWWGoDDDDDDDDDDo..',
      '....oGGo.oooooooooo...',
      '.....oo...............',
      '......................',
    ],
    {
      o: '#3B2621',
      H: '#563A2B',
      G: '#E07A3A',
      W: '#FFD166',
      B: '#A87F5A',
      D: '#6E4B36',
      C: '#A9D8EC',
    }
  );
  // Bright rune gem sparkle in center of blade
  sword.px(12, 4, '#E4F6FA');
  sword.px(13, 4, '#FFF8E7');
  sword.save(path.join(WEAPONS_DIR, 'acorn_sword.png'));

  // 2. Firefly Weaver Lantern Staff (24x12, pointing right, glowing lantern at right tip)
  const staff = new PixelCanvas(24, 12);
  staff.drawAscii(
    [
      '...............ooo......',
      '..............oLLBo.....',
      '.............oGLLBo.....',
      '............ooGoo.ooo...',
      '.oooooooooooooBBooGGGo..',
      'oBBBBBBBBBBBBBBo.oGYYGo.',
      'oDDDDDDDDDDDDDDo.oYWWYo.',
      '.oooooooooooooo..oYWWYo.',
      '.................oGYYGo.',
      '..................oGGo..',
      '...................oo...',
      '........................',
    ],
    {
      o: '#3B2621',
      B: '#8A6244',
      D: '#563A2B',
      G: '#E07A3A',
      Y: '#FFD166',
      W: '#FFF1B8',
      L: '#86AE4C',
    }
  );
  // Correct leaf highlight pixel (use B as bright leaf on rows 1-2)
  staff.px(17, 1, '#B5CF6A');
  staff.px(17, 2, '#B5CF6A');
  staff.px(15, 2, '#5C8C3E');
  staff.px(14, 3, '#3F6E3A');
  staff.save(path.join(WEAPONS_DIR, 'firefly_staff.png'));

  // 3. Feather Ranger Leaf Longbow (14x20, vertical bow curving right, string on left)
  const bow = new PixelCanvas(14, 20);
  bow.drawAscii(
    [
      '....ooo.......',
      '...oYYYo......',
      '...oBBo.......',
      '...oS.oBo.....',
      '...oS..oBBo...',
      '...oS...oBBo..',
      '...oS....oBo..',
      '...oS....oGGo.',
      '...oS.....oGo.',
      '...oS.....oGo.',
      '...oS.....oGo.',
      '...oS....oGGo.',
      '...oS....oBo..',
      '...oS...oBBo..',
      '...oS..oBBo...',
      '...oS.oBo.....',
      '...oBBo.......',
      '...oYYYo......',
      '....ooo.......',
      '..............',
    ],
    {
      o: '#3B2621',
      B: '#A87F5A',
      G: '#B25A2E',
      Y: '#FFD166',
      S: '#F4E6CC',
    }
  );
  bow.save(path.join(WEAPONS_DIR, 'leaf_bow.png'));

  // --- CR-006 Route 1: Weapon Tier Evolution (Lv.3 & Lv.5 for all 3 heroes) ---

  // Knight Lv.3: Amber Rune Broadsword (26x12)
  const swordLv3 = new PixelCanvas(26, 12);
  swordLv3.drawAscii(
    [
      '..........................',
      '.....ooo..................',
      '....oYYYo.oooooooooooo....',
      '...oYWWWYooBBBBBYYBBBBoo..',
      '.ooHYWWWYBBBBCCYYYYBBBBBo.',
      'oHHHYWWWYBBBCCCCYYYYWWWBo.',
      'oHHHYWWWYBBBCCCCYYYYWWWBo.',
      '.ooHYWWWYBBBBCCYYYYBBBBBo.',
      '...oYWWWYooDDDDDYYDDDDoo..',
      '....oYYYo.oooooooooooo....',
      '.....ooo..................',
      '..........................',
    ],
    {
      o: '#3B2621',
      H: '#563A2B',
      Y: '#FFD166',
      W: '#FFF8E7',
      B: '#DFC9A4',
      D: '#A87F5A',
      C: '#A9D8EC',
    }
  );
  swordLv3.save(path.join(WEAPONS_DIR, 'acorn_sword_lv3.png'));

  // Knight Lv.5: Sacred Tree Radiant Greatsword (28x14)
  const swordLv5 = new PixelCanvas(28, 14);
  swordLv5.drawAscii(
    [
      '............................',
      '.....ooo....................',
      '....oYYYo..oooooooooooooo...',
      '...oYWWYo.oLLLLYYYYWWWWWWoo.',
      '..oGYWWYooLLBBYYYYWWWWWWWWo.',
      '.oHHYWWYLLBBBCCCYYYYWWWWWWWo',
      'oHHHYWWYLLBBCCCCCYYYYWWWWWWo',
      'oHHHYWWYLLBBCCCCCYYYYWWWWWWo',
      '.oHHYWWYLLBBBCCCYYYYWWWWWWWo',
      '..oGYWWYooGGGGYYYYYYYYYYWWo.',
      '...oYWWYo.oGGGGYYYYYYYYYYoo.',
      '....oYYYo..oooooooooooooo...',
      '.....ooo....................',
      '............................',
    ],
    {
      o: '#3B2621',
      H: '#6B3320',
      G: '#3F6E3A',
      L: '#86AE4C',
      B: '#B5CF6A',
      C: '#E4F6FA',
      Y: '#FFD166',
      W: '#FFF8E7',
    }
  );
  swordLv5.save(path.join(WEAPONS_DIR, 'acorn_sword_lv5.png'));

  // Mage Lv.3: Twin-Glow Amethyst Staff (26x14)
  const staffLv3 = new PixelCanvas(26, 14);
  staffLv3.drawAscii(
    [
      '................oooo......',
      '...............oPPPPo.....',
      '..............oPYYYYPo....',
      '.............oPYWWWWYPo...',
      '............ooPYYYYYPo....',
      '.oooooooooooooMBBPPPPoo...',
      'oBBBBBBBBBBBBBBMMBo.oYWo..',
      'oDDDDDDDDDDDDDDMMBo.oYWo..',
      '.ooooooooooooooMMoo..oo...',
      '...............oPYYPo.....',
      '................oWWo......',
      '.................oo.......',
      '..........................',
      '..........................',
    ],
    {
      o: '#3B2621',
      B: '#8A6244',
      D: '#563A2B',
      M: '#8E62AE',
      P: '#C9A2E0',
      Y: '#FFD166',
      W: '#FFF8E7',
    }
  );
  staffLv3.save(path.join(WEAPONS_DIR, 'firefly_staff_lv3.png'));

  // Mage Lv.5: Star-Tree Astral Scepter (28x16)
  const staffLv5 = new PixelCanvas(28, 16);
  staffLv5.drawAscii(
    [
      '...................oo.......',
      '..................oWWo......',
      '................ooYWWYoo....',
      '...............oPYWWWWYPo...',
      '..............oPYWWCCWWYPo..',
      '.............oMPYWWCCWWYPMo.',
      '.oooooooooooooMPPYWWWWYPPMo.',
      'oYYYYBBBBBBBBBMMPPYWWYPPMo..',
      'oOOOObbbbbbbbBMMPPYWWYPPMo..',
      '.oooooooooooooMPPYWWWWYPPMo.',
      '.............oMPYWWCCWWYPMo.',
      '..............oPYWWCCWWYPo..',
      '...............oPYWWWWYPo...',
      '................ooYWWYoo....',
      '..................oWWo......',
      '...................oo.......',
    ],
    {
      o: '#3B2621',
      B: '#C9A2E0',
      b: '#8E62AE',
      M: '#4E3366',
      P: '#C9A2E0',
      O: '#E07A3A',
      Y: '#FFD166',
      W: '#FFF8E7',
      C: '#E4F6FA',
    }
  );
  staffLv5.save(path.join(WEAPONS_DIR, 'firefly_staff_lv5.png'));

  // Ranger Lv.3: Twin-Wing Amber Recurve Bow (16x22)
  const bowLv3 = new PixelCanvas(16, 22);
  bowLv3.drawAscii(
    [
      '....oooo........',
      '...oYYYYo.......',
      '..oOYYYYYo......',
      '...oSo.oBBo.....',
      '...oS...oBBo....',
      '...oS....oBBo...',
      '...oS.....oYYo..',
      '...oS......oYYo.',
      '...oS......oOOo.',
      '...oS.......oGo.',
      '...oS.......oGo.',
      '...oS.......oGo.',
      '...oS......oOOo.',
      '...oS......oYYo.',
      '...oS.....oYYo..',
      '...oS....oBBo...',
      '...oS...oBBo....',
      '...oSo.oBBo.....',
      '..oOYYYYYo......',
      '...oYYYYo.......',
      '....oooo........',
      '................',
    ],
    {
      o: '#3B2621',
      B: '#DFC9A4',
      O: '#E07A3A',
      G: '#B25A2E',
      Y: '#FFD166',
      S: '#FFF1B8',
    }
  );
  bowLv3.save(path.join(WEAPONS_DIR, 'leaf_bow_lv3.png'));

  // Ranger Lv.5: Sunburst Golden Skybow (18x24)
  const bowLv5 = new PixelCanvas(18, 24);
  bowLv5.drawAscii(
    [
      '....ooooo.........',
      '...oWWWWWoo.......',
      '..oYWWWWWYYo......',
      '..oCSo..oYYYo.....',
      '...oS....oYWWo....',
      '...oS.....oYWWo...',
      '...oS......oYWWo..',
      '...oS.......oYYYo.',
      '...oS.......oCCYo.',
      '...oS........oWWo.',
      '...oS........oCCo.',
      '...oS........oCCo.',
      '...oS........oCCo.',
      '...oS........oWWo.',
      '...oS.......oCCYo.',
      '...oS.......oYYYo.',
      '...oS......oYWWo..',
      '...oS.....oYWWo...',
      '...oS....oYWWo....',
      '..oCSo..oYYYo.....',
      '..oYWWWWWYYo......',
      '...oWWWWWoo.......',
      '....ooooo.........',
      '..................',
    ],
    {
      o: '#3B2621',
      Y: '#FFD166',
      W: '#FFF8E7',
      C: '#A9D8EC',
      S: '#E4F6FA',
    }
  );
  bowLv5.save(path.join(WEAPONS_DIR, 'leaf_bow_lv5.png'));
}

function main() {
  genVines();
  genUiIcons();
  genCombatFx();
  genWeapons();
  console.log('[ok] gen-assets generated vines, UI 9-slice, icons, combat FX, and 9 tiered pixel weapons (Lv.1/Lv.3/Lv.5).');
}

main();
