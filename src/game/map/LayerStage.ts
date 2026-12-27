import { Container, Graphics, Sprite } from 'pixi.js';
import type { AssetLoader } from '../core/AssetLoader';
import { ENGINE_CONSTANTS } from '../core/constants';
import { hexToNumber } from '../core/palette';
import type { LayerConfig } from '../core/types';
import { Vine } from '../entities/Vine';

interface AmbientLeaf {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rotSpeed: number;
}

interface AmbientFirefly {
  sprite: Sprite;
  baseX: number;
  baseY: number;
  orbitX: number;
  orbitY: number;
  speedX: number;
  speedY: number;
  pulseFreq: number;
  phase: number;
}

interface AmbientSpore {
  sprite: Sprite;
  x: number;
  y: number;
  vy: number;
  swayAmp: number;
  swayFreq: number;
  pulseFreq: number;
  phase: number;
}

interface AmbientBarkSpeck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  swayAmp: number;
  phase: number;
  w: number;
  h: number;
  color: number;
  alpha: number;
}

interface AmbientWindStreak {
  x: number;
  y: number;
  vx: number;
  length: number;
  height: number;
  color: number;
  alpha: number;
  isCloudWisp: boolean;
  phase: number;
}

interface AmbientStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pulseFreq: number;
  phase: number;
  color: number;
  cross: boolean;
}

/**
 * Multi-layer scene graph container for World Tree layers (L0 - L5+).
 * Manages background, dynamic growing Vine, Y-sorted entity layer,
 * layer-specific ambient particles (all 5 types), lighting overlay mount point,
 * and debug walk-polygon/safe-zone overlay.
 */
export class LayerStage {
  readonly root: Container;
  readonly groundLayer: Container;
  readonly entityLayer: Container;
  readonly fxLayer: Container;
  readonly overlayLayer: Container;
  readonly debugLayer: Container;
  readonly vine: Vine;

  private _config: LayerConfig;
  private readonly assets: AssetLoader;
  private readonly bgSprite: Sprite;
  private readonly ambientContainer: Container;
  private readonly ambientGraphics: Graphics;
  private readonly debugGraphics: Graphics;

  private readonly leaves: AmbientLeaf[] = [];
  private readonly fireflies: AmbientFirefly[] = [];
  private readonly spores: AmbientSpore[] = [];
  private readonly barkSpecks: AmbientBarkSpeck[] = [];
  private readonly windStreaks: AmbientWindStreak[] = [];
  private readonly stars: AmbientStar[] = [];

  private debugVisible = false;

  constructor(assets: AssetLoader, config: LayerConfig) {
    this.assets = assets;
    this._config = config;

    this.root = new Container();
    this.groundLayer = new Container();
    this.entityLayer = new Container();
    this.entityLayer.sortableChildren = true;
    this.fxLayer = new Container();
    this.overlayLayer = new Container();
    this.debugLayer = new Container();
    this.debugLayer.visible = false;

    this.root.addChild(
      this.groundLayer,
      this.entityLayer,
      this.fxLayer,
      this.overlayLayer,
      this.debugLayer
    );

    // 1. Background sprite (640x360)
    this.bgSprite = new Sprite(assets.get(config.bgTextureKey));
    this.bgSprite.position.set(0, 0);
    this.bgSprite.width = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    this.bgSprite.height = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    this.groundLayer.addChild(this.bgSprite);

    // 2. Dynamic right-side vine on groundLayer
    this.vine = new Vine(
      assets,
      config.vineAnchor.baseX,
      config.vineAnchor.baseY,
      config.vineAnchor.segments
    );
    this.groundLayer.addChild(this.vine.container);

    // 3. Ambient particles container + pixel graphics layer on fxLayer
    this.ambientContainer = new Container();
    this.ambientGraphics = new Graphics();
    this.fxLayer.addChild(this.ambientContainer, this.ambientGraphics);
    this.initAmbientParticles();

    // 4. Debug polygon, spawn points, light points, and HUD safe zone
    this.debugGraphics = new Graphics();
    this.debugLayer.addChild(this.debugGraphics);
    this.drawDebugOverlay();
  }

  get config(): LayerConfig {
    return this._config;
  }

  getVine(): Vine {
    return this.vine;
  }

  switchLayer(config: LayerConfig): void {
    this._config = config;

    // 1. Swap background sprite texture
    this.bgSprite.texture = this.assets.get(config.bgTextureKey);
    this.bgSprite.width = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    this.bgSprite.height = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

    // 2. Reposition & reset dynamic vine
    this.vine.setAnchor(
      config.vineAnchor.baseX,
      config.vineAnchor.baseY,
      config.vineAnchor.segments
    );

    // 3. Rebuild ambient particles for the new layer type
    this.clearAmbientParticles();
    this.initAmbientParticles();

    // 4. Redraw debug overlay
    this.drawDebugOverlay();
  }

  setDebugPolygonVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.debugLayer.visible = visible;
  }

  isDebugPolygonVisible(): boolean {
    return this.debugVisible;
  }

  update(dt: number, elapsedSec: number): void {
    const safeDt = Math.max(0, dt);
    this.vine.update(safeDt, elapsedSec);

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

    // Update drifting canopy leaves
    for (let i = 0; i < this.leaves.length; i++) {
      const leaf = this.leaves[i];
      leaf.x += leaf.vx * safeDt;
      leaf.y += leaf.vy * safeDt;

      if (leaf.y > h + 12) {
        leaf.y = -12;
        leaf.x = ((leaf.x + 173) % (w + 40)) - 20;
      }
      if (leaf.x < -16) {
        leaf.x = w + 12;
      } else if (leaf.x > w + 16) {
        leaf.x = -12;
      }

      const swayOffset =
        Math.sin(elapsedSec * leaf.swayFreq + leaf.phase) * leaf.swayAmp;
      leaf.sprite.x = Math.round(leaf.x + swayOffset);
      leaf.sprite.y = Math.round(leaf.y);
      leaf.sprite.rotation =
        Math.sin(elapsedSec * leaf.rotSpeed + leaf.phase) * 0.45;
    }

    // Update glowing forest fireflies
    for (let i = 0; i < this.fireflies.length; i++) {
      const fly = this.fireflies[i];
      const fx =
        fly.baseX + Math.sin(elapsedSec * fly.speedX + fly.phase) * fly.orbitX;
      const fy =
        fly.baseY + Math.cos(elapsedSec * fly.speedY + fly.phase) * fly.orbitY;
      fly.sprite.x = Math.round(fx);
      fly.sprite.y = Math.round(fy);
      fly.sprite.alpha =
        0.35 +
        0.55 * (0.5 + 0.5 * Math.sin(elapsedSec * fly.pulseFreq + fly.phase));
    }

    // Update L1 glowing cyan/gold slow-rising cave spores
    for (let i = 0; i < this.spores.length; i++) {
      const sp = this.spores[i];
      sp.y -= sp.vy * safeDt;
      if (sp.y < -10) {
        sp.y = h + 10;
        sp.x = (sp.x + 137) % w;
      }
      const sway = Math.sin(elapsedSec * sp.swayFreq + sp.phase) * sp.swayAmp;
      sp.sprite.x = Math.round(sp.x + sway);
      sp.sprite.y = Math.round(sp.y);
      sp.sprite.alpha =
        0.28 +
        0.64 * (0.5 + 0.5 * Math.sin(elapsedSec * sp.pulseFreq + sp.phase));
    }

    // Render vector-free pixel graphics particles (bark specks, wind/clouds, stars)
    const g = this.ambientGraphics;
    g.clear();

    // L2 falling bark specks
    for (let i = 0; i < this.barkSpecks.length; i++) {
      const speck = this.barkSpecks[i];
      speck.x += speck.vx * safeDt;
      speck.y += speck.vy * safeDt;
      if (speck.y > h + 8) {
        speck.y = -8;
        speck.x = (speck.x + 151) % w;
      }
      if (speck.x < -8) speck.x = w + 6;
      else if (speck.x > w + 8) speck.x = -6;

      const sx = Math.round(
        speck.x + Math.sin(elapsedSec * 1.9 + speck.phase) * speck.swayAmp
      );
      const sy = Math.round(speck.y);
      g.rect(sx, sy, speck.w, speck.h);
      g.fill({ color: speck.color, alpha: speck.alpha });
    }

    // L4 fast horizontal pale-sky wind streaks & cloud wisps
    for (let i = 0; i < this.windStreaks.length; i++) {
      const streak = this.windStreaks[i];
      streak.x += streak.vx * safeDt;
      if (streak.x > w + streak.length + 12) {
        streak.x = -streak.length - 12;
        streak.y = 14 + ((streak.y + 89) % (h - 56));
      }
      const rx = Math.round(streak.x);
      const ry = Math.round(
        streak.y + Math.sin(elapsedSec * 1.5 + streak.phase) * 1.5
      );
      if (streak.isCloudWisp) {
        // Stepped pixel cloud wisp silhouette (3 stacked pixel bands)
        g.rect(rx + 6, ry - 2, Math.max(8, streak.length - 12), 2);
        g.rect(rx, ry, streak.length, streak.height);
        g.rect(rx + 4, ry + streak.height, Math.max(8, streak.length - 8), 2);
        g.fill({ color: streak.color, alpha: streak.alpha });
      } else {
        g.rect(rx, ry, streak.length, streak.height);
        g.fill({ color: streak.color, alpha: streak.alpha });
      }
    }

    // L5+ twinkling pale-gold/dusk starlight motes
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      star.x += star.vx * safeDt;
      star.y += star.vy * safeDt;
      if (star.x > w + 8) star.x = -6;
      else if (star.x < -8) star.x = w + 6;
      if (star.y < -8) star.y = h + 6;
      else if (star.y > h + 8) star.y = -6;

      const twinkle =
        0.5 + 0.5 * Math.sin(elapsedSec * star.pulseFreq + star.phase);
      const alpha = 0.25 + twinkle * 0.72;
      const sx = Math.round(star.x);
      const sy = Math.round(star.y);

      if (star.cross && twinkle > 0.55) {
        // Crisp 5px pixel diamond/plus twinkle
        g.rect(sx - 2, sy, 5, 1);
        g.rect(sx, sy - 2, 1, 5);
        g.fill({ color: star.color, alpha });
      } else {
        g.rect(sx, sy, 2, 2);
        g.fill({ color: star.color, alpha });
      }
    }
  }

  destroy(): void {
    this.clearAmbientParticles();
    this.vine.destroy();
    this.root.destroy({ children: true });
  }

  private clearAmbientParticles(): void {
    const removed = this.ambientContainer.removeChildren();
    for (let i = 0; i < removed.length; i++) {
      removed[i].destroy();
    }
    this.ambientGraphics.clear();
    this.leaves.length = 0;
    this.fireflies.length = 0;
    this.spores.length = 0;
    this.barkSpecks.length = 0;
    this.windStreaks.length = 0;
    this.stars.length = 0;
  }

  private initAmbientParticles(): void {
    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const kind = this._config.ambientParticles;

    const leafTex = this.assets.get('fx/particle_leaf');
    const fireflyTex = this.assets.get('fx/particle_firefly');

    if (kind === 'spores') {
      // L1 · 树根回声洞: glowing cyan/gold slow-rising cave spores
      const sporeTints = [
        hexToNumber('#4FAFAE'),
        hexToNumber('#9BE0D8'),
        hexToNumber('#FFD166'),
        hexToNumber('#FFF1B8'),
      ];
      for (let i = 0; i < 24; i++) {
        const sprite = new Sprite(fireflyTex);
        sprite.anchor.set(0.5);
        sprite.tint = sporeTints[i % sporeTints.length];
        this.ambientContainer.addChild(sprite);

        this.spores.push({
          sprite,
          x: 24 + ((i * 59 + 17) % (w - 48)),
          y: 16 + ((i * 41 + 29) % (h - 32)),
          vy: 5.5 + (i % 5) * 2.1,
          swayAmp: 6 + (i % 4) * 3,
          swayFreq: 0.75 + (i % 4) * 0.22,
          pulseFreq: 1.6 + (i % 5) * 0.45,
          phase: i * 1.37,
        });
      }
      return;
    }

    if (kind === 'bark_fireflies') {
      // L2 · 树干藤廊: falling bark specks + warm amber/gold fireflies
      const barkColors = [
        hexToNumber('#6E4B36'),
        hexToNumber('#8A6244'),
        hexToNumber('#A87F5A'),
        hexToNumber('#4A5A30'),
      ];
      for (let i = 0; i < 18; i++) {
        this.barkSpecks.push({
          x: (i * 53 + 19) % w,
          y: (i * 37 + 11) % h,
          vx: -4 - (i % 3) * 2.2,
          vy: 14 + (i % 5) * 4.5,
          swayAmp: 3 + (i % 3) * 2,
          phase: i * 1.19,
          w: i % 3 === 0 ? 3 : 2,
          h: 2,
          color: barkColors[i % barkColors.length],
          alpha: 0.65 + (i % 3) * 0.1,
        });
      }

      const warmTints = [
        hexToNumber('#F5A84A'),
        hexToNumber('#FFD166'),
        hexToNumber('#FFF1B8'),
      ];
      for (let i = 0; i < 16; i++) {
        const sprite = new Sprite(fireflyTex);
        sprite.anchor.set(0.5);
        sprite.tint = warmTints[i % warmTints.length];
        this.ambientContainer.addChild(sprite);

        this.fireflies.push({
          sprite,
          baseX: 32 + ((i * 57 + 23) % (w - 64)),
          baseY: 28 + ((i * 43 + 19) % (h - 68)),
          orbitX: 9 + (i % 4) * 5,
          orbitY: 6 + (i % 3) * 4,
          speedX: 0.48 + (i % 5) * 0.14,
          speedY: 0.62 + (i % 4) * 0.15,
          pulseFreq: 2.2 + (i % 5) * 0.5,
          phase: i * 1.63,
        });
      }
      return;
    }

    if (kind === 'wind_clouds') {
      // L4 · 云顶决战: fast horizontal pale-sky wind streaks & cloud wisps
      const streakColors = [
        hexToNumber('#E4F6FA'),
        hexToNumber('#A9D8EC'),
        hexToNumber('#5F94B8'),
      ];
      for (let i = 0; i < 16; i++) {
        const isWisp = i % 3 === 0;
        this.windStreaks.push({
          x: (i * 71 + 13) % (w + 60),
          y: 16 + ((i * 29 + 19) % (h - 52)),
          vx: isWisp ? 34 + (i % 4) * 12 : 95 + (i % 5) * 28,
          length: isWisp ? 32 + (i % 4) * 14 : 18 + (i % 4) * 12,
          height: isWisp ? 4 : 2,
          color: streakColors[i % streakColors.length],
          alpha: isWisp ? 0.24 : 0.32 + (i % 3) * 0.08,
          isCloudWisp: isWisp,
          phase: i * 1.41,
        });
      }

      // A few bright high-altitude sky motes
      const skyMotes = [hexToNumber('#E4F6FA'), hexToNumber('#FFF8E7')];
      for (let i = 0; i < 8; i++) {
        const sprite = new Sprite(fireflyTex);
        sprite.anchor.set(0.5);
        sprite.tint = skyMotes[i % skyMotes.length];
        this.ambientContainer.addChild(sprite);

        this.fireflies.push({
          sprite,
          baseX: 40 + ((i * 79 + 21) % (w - 80)),
          baseY: 26 + ((i * 47 + 15) % (h - 66)),
          orbitX: 16 + (i % 3) * 6,
          orbitY: 5 + (i % 3) * 3,
          speedX: 0.9 + (i % 4) * 0.2,
          speedY: 0.7 + (i % 3) * 0.2,
          pulseFreq: 2.8 + (i % 4) * 0.6,
          phase: i * 1.9,
        });
      }
      return;
    }

    if (kind === 'stars') {
      // L5+ · 云上晚霞/星夜/极光: twinkling pale-gold/dusk starlight motes
      const starColors = [
        hexToNumber('#FFF1B8'),
        hexToNumber('#FFD166'),
        hexToNumber('#C9A2E0'),
        hexToNumber('#E4F6FA'),
        hexToNumber('#9BE0D8'),
      ];
      for (let i = 0; i < 30; i++) {
        this.stars.push({
          x: (i * 61 + 17) % w,
          y: 10 + ((i * 31 + 13) % (h - 44)),
          vx: 4 + (i % 4) * 2.5,
          vy: -2.5 - (i % 3) * 1.5,
          pulseFreq: 1.8 + (i % 6) * 0.55,
          phase: i * 1.29,
          color: starColors[i % starColors.length],
          cross: i % 3 === 0,
        });
      }

      // Soft high-altitude dusk wind wisps
      for (let i = 0; i < 6; i++) {
        this.windStreaks.push({
          x: (i * 113 + 27) % (w + 40),
          y: 28 + ((i * 53 + 17) % (h - 70)),
          vx: 46 + (i % 3) * 16,
          length: 26 + (i % 3) * 12,
          height: 2,
          color: i % 2 === 0 ? hexToNumber('#C9A2E0') : hexToNumber('#FFF1B8'),
          alpha: 0.18,
          isCloudWisp: false,
          phase: i * 2.05,
        });
      }
      return;
    }

    // Default: 'leaves_fireflies' (L3 · 树冠叶海 & L0)
    const leafCount = 11;
    const fireflyCount = 16;

    for (let i = 0; i < leafCount; i++) {
      const sprite = new Sprite(leafTex);
      sprite.anchor.set(0.5);
      sprite.alpha = 0.72 + (i % 3) * 0.08;
      this.ambientContainer.addChild(sprite);

      const x = (i * 67 + 29) % w;
      const y = (i * 43 + 17) % h;
      this.leaves.push({
        sprite,
        x,
        y,
        vx: -8 - (i % 4) * 3.2,
        vy: 12 + (i % 5) * 3.5,
        swayAmp: 6 + (i % 3) * 3,
        swayFreq: 1.4 + (i % 4) * 0.35,
        phase: i * 1.13,
        rotSpeed: 1.1 + (i % 3) * 0.4,
      });
    }

    const fireflyTints = [
      hexToNumber('#FFD166'),
      hexToNumber('#FFF1B8'),
      hexToNumber('#B5CF6A'),
    ];

    for (let i = 0; i < fireflyCount; i++) {
      const sprite = new Sprite(fireflyTex);
      sprite.anchor.set(0.5);
      sprite.tint = fireflyTints[i % fireflyTints.length];
      this.ambientContainer.addChild(sprite);

      const baseX = 36 + ((i * 53 + 19) % (w - 72));
      const baseY = 30 + ((i * 37 + 23) % (h - 70));
      this.fireflies.push({
        sprite,
        baseX,
        baseY,
        orbitX: 10 + (i % 4) * 6,
        orbitY: 7 + (i % 3) * 5,
        speedX: 0.45 + (i % 5) * 0.14,
        speedY: 0.6 + (i % 4) * 0.16,
        pulseFreq: 2.1 + (i % 5) * 0.55,
        phase: i * 1.71,
      });
    }
  }

  private drawDebugOverlay(): void {
    const g = this.debugGraphics;
    g.clear();

    const w = ENGINE_CONSTANTS.LOGICAL_WIDTH;
    const h = ENGINE_CONSTANTS.LOGICAL_HEIGHT;
    const safeY = ENGINE_CONSTANTS.HUD_BOTTOM_SAFE_Y;

    // 1. Walkable polygon fill + crisp outline
    if (this._config.walkPolygon.length >= 3) {
      const flatPoints: number[] = [];
      for (const pt of this._config.walkPolygon) {
        flatPoints.push(pt.x, pt.y);
      }

      g.poly(flatPoints, true);
      g.fill({ color: hexToNumber('#4FAFAE'), alpha: 0.16 });
      g.stroke({ color: hexToNumber('#9BE0D8'), width: 1, alpha: 0.9 });

      for (const pt of this._config.walkPolygon) {
        g.circle(pt.x, pt.y, 2);
        g.fill({ color: hexToNumber('#FFF1B8'), alpha: 0.95 });
      }
    }

    // 2. Spawn points (crimson circles + crosshairs)
    for (const sp of this._config.spawnPoints) {
      g.circle(sp.x, sp.y, 6);
      g.fill({ color: hexToNumber('#D9584E'), alpha: 0.28 });
      g.stroke({ color: hexToNumber('#F08A6E'), width: 1, alpha: 0.95 });

      g.moveTo(sp.x - 4, sp.y);
      g.lineTo(sp.x + 4, sp.y);
      g.moveTo(sp.x, sp.y - 4);
      g.lineTo(sp.x, sp.y + 4);
      g.stroke({ color: hexToNumber('#FFF8E7'), width: 1, alpha: 0.85 });
    }

    // 3. Static light points (gold center + radius ring)
    for (const lp of this._config.lightPoints) {
      g.circle(lp.x, lp.y, lp.radius);
      g.stroke({ color: hexToNumber('#FFD166'), width: 1, alpha: 0.45 });

      g.circle(lp.x, lp.y, 3);
      g.fill({ color: hexToNumber('#FFF1B8'), alpha: 0.95 });
      g.stroke({ color: hexToNumber('#E07A3A'), width: 1, alpha: 0.95 });
    }

    // 4. HUD bottom safe zone band & boundary line
    g.rect(0, safeY, w, h - safeY);
    g.fill({ color: hexToNumber('#6A2430'), alpha: 0.2 });

    g.moveTo(0, safeY);
    g.lineTo(w, safeY);
    g.stroke({ color: hexToNumber('#F5A84A'), width: 1, alpha: 0.95 });
  }
}
