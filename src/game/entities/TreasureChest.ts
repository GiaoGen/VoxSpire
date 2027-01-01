import { Container, Graphics } from 'pixi.js';
import { hexToNumber } from '@/game/core/palette';

/**
 * Pure pixel-art Treasure Chest entity spawned during WAVE_REST intermissions
 * using strictly the 61-color forest palette (no pure black).
 */
export class TreasureChest {
  readonly container: Container;
  private readonly haloGfx: Graphics;
  private readonly bodyGfx: Graphics;
  private readonly arrowGfx: Graphics;

  x: number;
  y: number;
  opened = false;
  private ageSec = 0;
  private openAgeSec = 0;
  private lootBurstCount = 1;

  constructor(x: number, y: number) {
    this.x = Math.round(x);
    this.y = Math.round(y);

    this.container = new Container();
    this.container.position.set(this.x, this.y);
    this.container.zIndex = Math.round(this.y);

    this.haloGfx = new Graphics();
    this.bodyGfx = new Graphics();
    this.arrowGfx = new Graphics();

    this.container.addChild(this.haloGfx, this.bodyGfx, this.arrowGfx);
    this.drawChest();
  }

  open(lootCount = 1): void {
    if (this.opened) return;
    this.opened = true;
    this.openAgeSec = 0;
    this.lootBurstCount = Math.max(1, Math.min(3, lootCount));
    this.drawChest();
  }

  update(dt: number): void {
    this.ageSec += Math.max(0, dt);
    if (this.opened) {
      this.openAgeSec += Math.max(0, dt);
    }

    // Pulsing golden beacon ring underneath chest
    const pulse = 0.5 + 0.5 * Math.sin(this.ageSec * 6.5);
    this.haloGfx.clear();
    this.haloGfx.ellipse(0, 2, 16 + pulse * 4, 7 + pulse * 2);
    this.haloGfx.fill({
      color: hexToNumber(this.opened ? '#FFF1B8' : '#FFD166'),
      alpha: this.opened ? 0.25 + pulse * 0.14 : 0.16 + pulse * 0.14,
    });
    this.haloGfx.ellipse(0, 2, 11 + pulse * 2, 4.5 + pulse);
    this.haloGfx.stroke({
      color: hexToNumber('#FFD166'),
      width: 1,
      alpha: 0.45 + pulse * 0.35,
    });

    // Bouncing arrow when closed, OR rising golden light beam + jumping loot stars during open celebration!
    this.arrowGfx.clear();
    if (!this.opened) {
      const bob = Math.round(Math.sin(this.ageSec * 7.5) * 3);
      const ay = -26 + bob;
      this.arrowGfx.rect(-1, ay - 5, 2, 5);
      this.arrowGfx.fill({ color: hexToNumber('#FFD166') });
      this.arrowGfx.rect(-4, ay, 8, 2);
      this.arrowGfx.fill({ color: hexToNumber('#FFF1B8') });
      this.arrowGfx.rect(-2, ay + 2, 4, 2);
      this.arrowGfx.fill({ color: hexToNumber('#FFD166') });
    } else if (this.openAgeSec < 2.4) {
      const fade = Math.max(0, 1 - Math.max(0, this.openAgeSec - 1.4) / 1.0);
      const beamH = Math.min(68, 18 + this.openAgeSec * 90);
      // Warm vertical golden light shaft
      this.arrowGfx.rect(-7, -14 - beamH, 14, beamH);
      this.arrowGfx.fill({
        color: hexToNumber('#FFD166'),
        alpha: 0.22 * fade,
      });
      this.arrowGfx.rect(-3, -14 - beamH, 6, beamH);
      this.arrowGfx.fill({
        color: hexToNumber('#FFF8E7'),
        alpha: 0.38 * fade,
      });

      // Bouncing radiant loot orbs representing 1..3 rolled treasures!
      const orbColors = ['#FFD166', '#A9D8EC', '#F7B3BE'];
      for (let i = 0; i < this.lootBurstCount; i++) {
        const spreadX =
          this.lootBurstCount === 1
            ? 0
            : (i - (this.lootBurstCount - 1) / 2) * 14;
        const lift = Math.min(1, this.openAgeSec / 0.55);
        const arcY =
          -18 - lift * 24 - Math.abs(Math.sin(this.openAgeSec * 5 + i)) * 5;
        const ox = Math.round(spreadX * lift);
        const oy = Math.round(arcY);
        this.arrowGfx.rect(ox - 3, oy - 3, 6, 6);
        this.arrowGfx.fill({
          color: hexToNumber(orbColors[i % orbColors.length]),
          alpha: 0.95 * fade,
        });
        this.arrowGfx.rect(ox - 1, oy - 1, 2, 2);
        this.arrowGfx.fill({
          color: hexToNumber('#FFF8E7'),
          alpha: fade,
        });
      }
    }
  }

  private drawChest(): void {
    const g = this.bodyGfx;
    g.clear();

    const outline = hexToNumber('#3B2621');
    const woodDark = hexToNumber('#5A3D30');
    const woodMid = hexToNumber('#8A6244');
    const woodLight = hexToNumber('#B8946A');
    const gold = hexToNumber('#FFD166');
    const goldBright = hexToNumber('#FFF1B8');
    const shadow = hexToNumber('#141A16');

    // Ground shadow
    g.ellipse(0, 2, 12, 4);
    g.fill({ color: shadow, alpha: 0.45 });

    // Outer border (22x16 base)
    g.rect(-11, -15, 22, 16);
    g.fill({ color: outline });

    // Chest lower body
    g.rect(-9, -8, 18, 8);
    g.fill({ color: woodDark });
    g.rect(-8, -7, 16, 6);
    g.fill({ color: woodMid });

    if (!this.opened) {
      // Closed lid
      g.rect(-10, -15, 20, 7);
      g.fill({ color: woodMid });
      g.rect(-9, -14, 18, 4);
      g.fill({ color: woodLight });
      // Gold vertical bands
      g.rect(-7, -15, 2, 15);
      g.rect(5, -15, 2, 15);
      g.fill({ color: gold });
      // Center gold clasp
      g.rect(-2, -10, 4, 5);
      g.fill({ color: goldBright });
      g.rect(-1, -9, 2, 2);
      g.fill({ color: outline });
    } else {
      // Open lid tilted up + glowing treasure inside
      g.rect(-10, -21, 20, 6);
      g.fill({ color: outline });
      g.rect(-9, -20, 18, 4);
      g.fill({ color: woodLight });
      // Glowing interior treasure shimmer
      g.rect(-8, -14, 16, 6);
      g.fill({ color: gold });
      g.rect(-6, -13, 12, 3);
      g.fill({ color: goldBright });
      // Gold side trims
      g.rect(-7, -8, 2, 8);
      g.rect(5, -8, 2, 8);
      g.fill({ color: gold });
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
