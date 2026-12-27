import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { AssetLoader } from '../core/AssetLoader';
import { ENGINE_CONSTANTS } from '../core/constants';
import { hexToNumber, SHADE_DARK_HEX } from '../core/palette';
import type { HeroId } from '../core/types';

interface ClimbDustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

interface ForegroundLeafCluster {
  side: -1 | 1;
  xOffset: number;
  y: number;
  width: number;
  height: number;
  shade: number;
  highlight: number;
}

interface ParallaxLeafSprite {
  sprite: Sprite;
  x: number;
  y: number;
  swayAmp: number;
  phase: number;
}

const BARK_TILE_SIZE = 64;
const BARK_SCROLL_SPEED = 120; // px/s downward -> creates upward climb illusion
const FOREGROUND_PARALLAX = 1.6;
const FOREGROUND_SCROLL_SPEED = BARK_SCROLL_SPEED * FOREGROUND_PARALLAX; // 192 px/s
const VINE_STEP_PX = 14;
const VINE_WRAP_PX = VINE_STEP_PX * 2; // 28px preserves alternating left/right leaves
const CLIMB_STEP_CADENCE_SEC = 0.22;
const FADE_IN_SEC = 0.2;
const FADE_OUT_SEC = 0.25;

const DUST_COLORS = [
  hexToNumber('#8A6244'),
  hexToNumber('#A87F5A'),
  hexToNumber('#5C8C3E'),
  hexToNumber('#86AE4C'),
  hexToNumber('#DFC9A4'),
];

/**
 * 3.0s vertical parallax climbing cutscene between World Tree layers (v3 §5.7):
 * - Full-screen tiled 64×64 `bg/bark_tile` scrolling DOWN at 120 px/s.
 * - Central pixel climbing vine scrolling DOWN at 120 px/s.
 * - Foreground dark-forest leaf silhouettes scrolling DOWN at 192 px/s (1.6× parallax).
 * - Hero sprite alternating left/right flip (`scale.x = ±1`) + rhythmic 0.22s climb hop
 *   with tiny wood & leaf dust puffs.
 * - Smooth fade-in (0.2s) and fade-out (0.25s) using deep forest shade `#141A16`.
 */
export class ClimbCutscene {
  readonly container: Container;

  private readonly assets: AssetLoader;
  private readonly barkContainer: Container;
  private readonly edgeAtmosphere: Graphics;
  private readonly vineContainer: Container;
  private readonly dustGraphics: Graphics;
  private readonly heroSprite: Sprite;
  private readonly fgSilhouetteGraphics: Graphics;
  private readonly fgLeavesContainer: Container;
  private readonly fadeOverlay: Graphics;

  private readonly fgClusters: ForegroundLeafCluster[] = [];
  private readonly fgLeafSprites: ParallaxLeafSprite[] = [];
  private readonly dustPuffs: ClimbDustPuff[] = [];

  private heroIdle0: Texture;
  private heroIdle1: Texture;

  private active = false;
  private elapsedSec = 0;
  private readonly durationSec: number = ENGINE_CONSTANTS.CLIMB_CUTSCENE_SEC;
  private barkScrollY = 0;
  private vineScrollY = 0;
  private lastStepIndex = -1;
  private dustSeed = 0;

  private fromFloor = 1;
  private toFloor = 2;
  private targetLayerName = '';
  private onStepCallback: (() => void) | null = null;

  constructor(assets: AssetLoader) {
    this.assets = assets;
    this.container = new Container();
    this.container.visible = false;

    this.barkContainer = new Container();
    this.edgeAtmosphere = new Graphics();
    this.vineContainer = new Container();
    this.dustGraphics = new Graphics();

    this.heroIdle0 = assets.get('heroes/acorn_knight_idle0');
    this.heroIdle1 = assets.get('heroes/acorn_knight_idle1');
    this.heroSprite = new Sprite(this.heroIdle0);
    this.heroSprite.anchor.set(0.5, 0.72);
    this.heroSprite.position.set(
      Math.round(ENGINE_CONSTANTS.LOGICAL_WIDTH * 0.5),
      Math.round(ENGINE_CONSTANTS.LOGICAL_HEIGHT * 0.52)
    );

    this.fgSilhouetteGraphics = new Graphics();
    this.fgLeavesContainer = new Container();
    this.fadeOverlay = new Graphics();

    this.container.addChild(
      this.barkContainer,
      this.edgeAtmosphere,
      this.vineContainer,
      this.dustGraphics,
      this.heroSprite,
      this.fgSilhouetteGraphics,
      this.fgLeavesContainer,
      this.fadeOverlay
    );

    this.buildBarkTiles();
    this.buildCentralVine();
    this.buildForegroundParallax();
  }

  setOnStep(cb: (() => void) | null): void {
    this.onStepCallback = cb;
  }

  start(
    heroId: HeroId,
    fromFloor: number,
    toFloor: number,
    targetLayerName: string
  ): void {
    this.fromFloor = fromFloor;
    this.toFloor = toFloor;
    this.targetLayerName = targetLayerName;

    this.heroIdle0 = this.assets.get(`heroes/${heroId}_idle0`);
    this.heroIdle1 = this.assets.get(`heroes/${heroId}_idle1`);
    this.heroSprite.texture = this.heroIdle0;
    this.heroSprite.scale.set(1, 1);

    this.elapsedSec = 0;
    this.barkScrollY = 0;
    this.vineScrollY = 0;
    this.lastStepIndex = -1;
    this.dustPuffs.length = 0;
    this.dustGraphics.clear();

    this.active = true;
    this.container.visible = true;

    this.drawEdgeAtmosphere();
    this.renderFadeOverlay(1);
  }

  stop(): void {
    this.active = false;
    this.container.visible = false;
    this.dustPuffs.length = 0;
    this.dustGraphics.clear();
  }

  isActive(): boolean {
    return this.active;
  }

  getFromFloor(): number {
    return this.fromFloor;
  }

  getToFloor(): number {
    return this.toFloor;
  }

  getTargetLayerName(): string {
    return this.targetLayerName;
  }

  update(dt: number): boolean {
    if (!this.active) return false;

    const safeDt = Math.max(0, dt);
    this.elapsedSec += safeDt;

    if (this.elapsedSec >= this.durationSec) {
      this.stop();
      return false;
    }

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const centerX = Math.round(w * 0.5);
    const baseHeroY = Math.round(h * 0.52);

    // 1. Scroll 64x64 bark tiles DOWN at 120 px/s
    this.barkScrollY =
      (this.barkScrollY + BARK_SCROLL_SPEED * safeDt) % BARK_TILE_SIZE;
    this.barkContainer.y = Math.round(this.barkScrollY) - BARK_TILE_SIZE;

    // 2. Scroll central climbing vine DOWN at 120 px/s
    this.vineScrollY =
      (this.vineScrollY + BARK_SCROLL_SPEED * safeDt) % VINE_WRAP_PX;
    this.vineContainer.y = Math.round(this.vineScrollY) - VINE_WRAP_PX;

    // 3. Hero rhythmic alternating flip (scale.x = ±1) + 0.22s climb hop + dust puffs
    const stepIndex = Math.floor(this.elapsedSec / CLIMB_STEP_CADENCE_SEC);
    const stepPhase =
      (this.elapsedSec % CLIMB_STEP_CADENCE_SEC) / CLIMB_STEP_CADENCE_SEC;
    const flip: 1 | -1 = stepIndex % 2 === 0 ? 1 : -1;

    if (stepIndex !== this.lastStepIndex) {
      this.lastStepIndex = stepIndex;
      this.spawnStepDust(centerX + flip * 5, baseHeroY + 6, flip);
      if (this.onStepCallback) {
        this.onStepCallback();
      }
    }

    const hopArc = Math.sin(stepPhase * Math.PI);
    const hopOffsetY = -Math.round(hopArc * 7);
    this.heroSprite.texture =
      stepIndex % 2 === 0 ? this.heroIdle0 : this.heroIdle1;
    this.heroSprite.scale.set(flip, 1);
    this.heroSprite.position.set(centerX + flip * 3, baseHeroY + hopOffsetY);

    // 4. Update & draw wood/leaf dust puffs
    this.updateDustPuffs(safeDt);

    // 5. Scroll foreground dark-forest leaf silhouettes at 192 px/s (1.6x parallax)
    this.updateForegroundParallax(safeDt);

    // 6. Smooth fade-in (0.2s) and fade-out (0.25s) using #141A16
    let fadeAlpha = 0;
    if (this.elapsedSec < FADE_IN_SEC) {
      fadeAlpha = 1 - this.elapsedSec / FADE_IN_SEC;
    } else if (this.elapsedSec > this.durationSec - FADE_OUT_SEC) {
      fadeAlpha =
        (this.elapsedSec - (this.durationSec - FADE_OUT_SEC)) / FADE_OUT_SEC;
    }
    this.renderFadeOverlay(Math.max(0, Math.min(1, fadeAlpha)));

    return true;
  }

  destroy(): void {
    this.fgClusters.length = 0;
    this.fgLeafSprites.length = 0;
    this.dustPuffs.length = 0;
    this.onStepCallback = null;
    this.container.destroy({ children: true });
  }

  private buildBarkTiles(): void {
    const barkTex = this.assets.get('bg/bark_tile');
    const cols = Math.ceil(ENGINE_CONSTANTS.LOGICAL_WIDTH / BARK_TILE_SIZE);
    const rows =
      Math.ceil(ENGINE_CONSTANTS.LOGICAL_HEIGHT / BARK_TILE_SIZE) + 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = new Sprite(barkTex);
        tile.position.set(c * BARK_TILE_SIZE, r * BARK_TILE_SIZE);
        tile.width = BARK_TILE_SIZE;
        tile.height = BARK_TILE_SIZE;
        this.barkContainer.addChild(tile);
      }
    }
  }

  private buildCentralVine(): void {
    const stemTex = this.assets.get('fx/vine_stem');
    const leafTex = this.assets.get('fx/vine_leaf');
    const centerX = Math.round(ENGINE_CONSTANTS.LOGICAL_WIDTH * 0.5);
    const totalSegs =
      Math.ceil((ENGINE_CONSTANTS.LOGICAL_HEIGHT + VINE_WRAP_PX * 2) / VINE_STEP_PX) +
      1;

    for (let i = 0; i < totalSegs; i++) {
      const y = i * VINE_STEP_PX;

      const stem = new Sprite(stemTex);
      stem.anchor.set(0.5, 0.5);
      stem.position.set(centerX, y);
      this.vineContainer.addChild(stem);

      const side: 1 | -1 = i % 2 === 0 ? -1 : 1;
      const leaf = new Sprite(leafTex);
      leaf.anchor.set(0.18, 0.55);
      leaf.scale.x = side;
      leaf.position.set(centerX + side * 4, y);
      this.vineContainer.addChild(leaf);
    }
  }

  private buildForegroundParallax(): void {
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const darkShade = hexToNumber('#141A16');
    const midLeaf = hexToNumber('#1E3A2A');
    const edgeLeaf = hexToNumber('#2C5234');

    // Stepped pixel silhouette leaf boughs along left & right edges
    for (let i = 0; i < 12; i++) {
      const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
      this.fgClusters.push({
        side,
        xOffset: (i % 3) * 14,
        y: (i * 42) % (h + 120) - 60,
        width: 56 + (i % 4) * 18,
        height: 22 + (i % 3) * 10,
        shade: i % 3 === 0 ? darkShade : midLeaf,
        highlight: edgeLeaf,
      });
    }

    // Fast rushing foreground dark-tinted leaf particles
    const leafTex = this.assets.get('fx/particle_leaf');
    const leafTints = [
      hexToNumber('#1E3A2A'),
      hexToNumber('#2C5234'),
      hexToNumber('#3F6E3A'),
    ];
    for (let i = 0; i < 10; i++) {
      const sprite = new Sprite(leafTex);
      sprite.anchor.set(0.5);
      sprite.tint = leafTints[i % leafTints.length];
      sprite.alpha = 0.85;
      sprite.scale.set(1.5, 1.5);
      this.fgLeavesContainer.addChild(sprite);

      // Cluster along left and right forest margins so hero stays crisp in center
      const onLeft = i % 2 === 0;
      const x = onLeft
        ? 18 + ((i * 29) % 150)
        : w - 18 - ((i * 31) % 150);
      this.fgLeafSprites.push({
        sprite,
        x,
        y: (i * 47) % (h + 40) - 20,
        swayAmp: 6 + (i % 3) * 3,
        phase: i * 1.31,
      });
    }
  }

  private drawEdgeAtmosphere(): void {
    const g = this.edgeAtmosphere;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const shadeDark = hexToNumber(SHADE_DARK_HEX);

    // Subtle cylindrical trunk shadow vignette on left/right edges
    g.rect(0, 0, 56, h);
    g.rect(w - 56, 0, 56, h);
    g.fill({ color: shadeDark, alpha: 0.42 });

    g.rect(56, 0, 44, h);
    g.rect(w - 100, 0, 44, h);
    g.fill({ color: shadeDark, alpha: 0.2 });

    // Subtle warm/sky upward light cue when climbing into L4+ Cloud / L5+ Sky layers
    if (this.toFloor >= 4) {
      const skyHint =
        this.toFloor >= 5 ? hexToNumber('#C9A2E0') : hexToNumber('#A9D8EC');
      g.rect(0, 0, w, 46);
      g.fill({ color: skyHint, alpha: 0.16 });
      g.rect(0, 46, w, 28);
      g.fill({ color: skyHint, alpha: 0.08 });
    }
  }

  private spawnStepDust(x: number, y: number, flip: 1 | -1): void {
    for (let i = 0; i < 4; i++) {
      this.dustSeed = (this.dustSeed + 1) % 997;
      const spreadX = -flip * (16 + ((this.dustSeed * 11) % 24)) + (i - 1.5) * 8;
      const spreadY = 30 + ((this.dustSeed * 7) % 34);
      this.dustPuffs.push({
        x: x + (i - 1.5) * 3,
        y: y + (i % 2) * 3,
        vx: spreadX,
        vy: spreadY,
        life: 0,
        maxLife: 0.28 + (i % 3) * 0.08,
        size: i % 2 === 0 ? 3 : 2,
        color: DUST_COLORS[this.dustSeed % DUST_COLORS.length],
      });
    }
  }

  private updateDustPuffs(dt: number): void {
    const g = this.dustGraphics;
    g.clear();
    if (this.dustPuffs.length === 0) return;

    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.dustPuffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += (p.vy + BARK_SCROLL_SPEED * 0.65) * dt;

      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      g.rect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      g.fill({ color: p.color, alpha: alpha * 0.9 });
    }
  }

  private updateForegroundParallax(dt: number): void {
    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const g = this.fgSilhouetteGraphics;
    g.clear();

    // 1. Dark forest bough silhouettes scrolling at 192 px/s (1.6x)
    for (let i = 0; i < this.fgClusters.length; i++) {
      const c = this.fgClusters[i];
      c.y += FOREGROUND_SCROLL_SPEED * dt;
      if (c.y > h + 48) {
        c.y = -c.height - 32;
      }

      const cy = Math.round(c.y);
      const x = c.side === -1 ? -8 + c.xOffset : w - c.width + 8 - c.xOffset;

      // Stepped pixel silhouette foliage cluster (3 stacked pixel blocks)
      g.rect(x, cy, c.width, c.height);
      g.rect(
        c.side === -1 ? x : x + 10,
        cy - 8,
        Math.max(16, c.width - 14),
        10
      );
      g.rect(
        c.side === -1 ? x : x + 14,
        cy + c.height - 2,
        Math.max(14, c.width - 18),
        8
      );
      g.fill({ color: c.shade, alpha: 0.92 });

      // Crisp 2px pixel highlight rim facing the bright center trunk
      const rimX = c.side === -1 ? x + c.width - 3 : x + 1;
      g.rect(rimX, cy + 2, 2, Math.max(4, c.height - 4));
      g.fill({ color: c.highlight, alpha: 0.65 });
    }

    // 2. Rushing foreground dark-leaf sprites at 192 px/s (1.6x)
    for (let i = 0; i < this.fgLeafSprites.length; i++) {
      const leaf = this.fgLeafSprites[i];
      leaf.y += FOREGROUND_SCROLL_SPEED * dt;
      if (leaf.y > h + 20) {
        leaf.y = -20;
      }
      const sway = Math.sin(this.elapsedSec * 5.2 + leaf.phase) * leaf.swayAmp;
      leaf.sprite.x = Math.round(leaf.x + sway);
      leaf.sprite.y = Math.round(leaf.y);
      leaf.sprite.rotation = Math.sin(this.elapsedSec * 4.5 + leaf.phase) * 0.5;
    }
  }

  private renderFadeOverlay(alpha: number): void {
    const g = this.fadeOverlay;
    g.clear();
    if (alpha <= 0.004) {
      g.visible = false;
      return;
    }
    g.visible = true;
    g.rect(0, 0, ENGINE_CONSTANTS.LOGICAL_WIDTH, ENGINE_CONSTANTS.LOGICAL_HEIGHT);
    g.fill({ color: hexToNumber(SHADE_DARK_HEX), alpha });
  }
}
