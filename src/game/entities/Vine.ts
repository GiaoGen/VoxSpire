import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { AssetLoader } from '../core/AssetLoader';
import { FOREST_PALETTE_RAMPS, hexToNumber } from '../core/palette';

interface VineSegmentNode {
  stem: Sprite;
  leaf: Sprite | null;
  leafSide: 1 | -1;
  baseY: number;
  heightRatio: number;
  phase: number;
  popTimer: number;
  popping: boolean;
}

interface BlossomPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
}

const STEM_STEP_PX = 14;
const SEGMENT_POP_SEC = 0.24;
const BUD_BLOOM_POP_SEC = 0.3;
const BLOSSOM_COLORS = FOREST_PALETTE_RAMPS.blossom.map((hex) =>
  hexToNumber(hex)
);

/**
 * Dynamic World Tree climbing vine (v3 §5.7):
 * - Grows segment by segment from 1..maxSegments as vine energy fills (`0..1`).
 * - Each newly unlocked segment pops in with elastic scale (`0 -> 1.22 -> 1.0` over `0.24s`).
 * - At `progress >= 1`, swaps top `bud` to `fx/vine_bloom`, pops scale (`1.35 -> 1.0`),
 *   and emits Blossom pixel petals (`#B8506A`, `#E07A8E`, `#F7B3BE`).
 */
export class Vine {
  readonly container: Container;

  private readonly stemTex: Texture;
  private readonly leafTex: Texture;
  private readonly budTex: Texture;
  private readonly bloomTex: Texture;

  private readonly segmentsContainer: Container;
  private readonly bud: Sprite;
  private readonly petalGraphics: Graphics;

  private readonly nodes: VineSegmentNode[] = [];
  private readonly petals: BlossomPetal[] = [];

  private maxSegments = 2;
  private visibleSegments = 1;
  private progress = 0;
  private bloomed = false;
  private budBaseY = -STEM_STEP_PX + 2;
  private budPopTimer = BUD_BLOOM_POP_SEC;
  private budPopFrom = 1.0;
  private ambientPetalTimer = 0;
  private petalSeed = 0;

  constructor(
    assets: AssetLoader,
    baseX: number,
    baseY: number,
    maxSegments: number
  ) {
    this.stemTex = assets.get('fx/vine_stem');
    this.leafTex = assets.get('fx/vine_leaf');
    this.budTex = assets.get('fx/vine_bud');
    this.bloomTex = assets.get('fx/vine_bloom');

    this.container = new Container();
    this.segmentsContainer = new Container();
    this.bud = new Sprite(this.budTex);
    this.bud.anchor.set(0.5, 0.85);
    this.petalGraphics = new Graphics();

    this.container.addChild(
      this.segmentsContainer,
      this.bud,
      this.petalGraphics
    );

    this.setAnchor(baseX, baseY, maxSegments);
  }

  setAnchor(baseX: number, baseY: number, maxSegments: number): void {
    this.container.position.set(Math.round(baseX), Math.round(baseY));

    // Clear previous segment sprites cleanly
    const removed = this.segmentsContainer.removeChildren();
    for (let i = 0; i < removed.length; i++) {
      removed[i].destroy();
    }
    this.nodes.length = 0;

    const safeSegments = Math.max(2, Math.round(maxSegments));
    this.maxSegments = safeSegments;

    for (let i = 0; i < safeSegments; i++) {
      const segY = -i * STEM_STEP_PX;
      const heightRatio = (i + 1) / safeSegments;

      const stem = new Sprite(this.stemTex);
      stem.anchor.set(0.5, 1);
      stem.position.set(0, segY);
      this.segmentsContainer.addChild(stem);

      let leaf: Sprite | null = null;
      const leafSide: 1 | -1 = i % 2 === 0 ? -1 : 1;

      if (i > 0) {
        leaf = new Sprite(this.leafTex);
        // Pivot near the leaf petiole so breeze gently tilts it off the stem
        leaf.anchor.set(0.18, 0.55);
        leaf.scale.x = leafSide;
        leaf.position.set(leafSide * 3, segY - 8);
        this.segmentsContainer.addChild(leaf);
      }

      this.nodes.push({
        stem,
        leaf,
        leafSide,
        baseY: segY,
        heightRatio,
        phase: i * 0.55,
        popTimer: SEGMENT_POP_SEC,
        popping: false,
      });
    }

    this.resetProgress();
  }

  setProgress(progress: number): { grewSegment: boolean; justBloomed: boolean } {
    const clamped = Math.max(0, Math.min(1, progress));
    this.progress = clamped;

    const targetSegments =
      clamped >= 1
        ? this.maxSegments
        : Math.min(
            this.maxSegments,
            Math.max(1, 1 + Math.floor(clamped * (this.maxSegments - 1)))
          );

    let grewSegment = false;
    let justBloomed = false;

    if (targetSegments > this.visibleSegments) {
      grewSegment = true;
      for (let i = this.visibleSegments; i < targetSegments; i++) {
        const node = this.nodes[i];
        if (!node) continue;
        node.stem.visible = true;
        node.stem.scale.set(0.01, 0.01);
        if (node.leaf) {
          node.leaf.visible = true;
          node.leaf.scale.set(node.leafSide * 0.01, 0.01);
        }
        node.popTimer = 0;
        node.popping = true;
      }
      this.visibleSegments = targetSegments;
      this.budBaseY = -this.visibleSegments * STEM_STEP_PX + 2;
      this.bud.y = this.budBaseY;
      // Gentle bud hop on segment growth
      if (!this.bloomed) {
        this.budPopFrom = 1.18;
        this.budPopTimer = 0;
      }
    } else if (targetSegments < this.visibleSegments) {
      for (let i = targetSegments; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        node.stem.visible = false;
        if (node.leaf) node.leaf.visible = false;
        node.popping = false;
        node.popTimer = SEGMENT_POP_SEC;
      }
      this.visibleSegments = targetSegments;
      this.budBaseY = -this.visibleSegments * STEM_STEP_PX + 2;
      this.bud.y = this.budBaseY;
    }

    if (clamped >= 1 && !this.bloomed) {
      this.bloomed = true;
      justBloomed = true;
      this.bud.texture = this.bloomTex;
      this.budPopFrom = 1.35;
      this.budPopTimer = 0;
      this.bud.scale.set(1.35, 1.35);
      this.emitBlossomBurst(16);
    } else if (clamped < 1 && this.bloomed) {
      this.bloomed = false;
      this.bud.texture = this.budTex;
      this.budPopFrom = 1.0;
      this.budPopTimer = BUD_BLOOM_POP_SEC;
      this.bud.scale.set(1, 1);
    }

    return { grewSegment, justBloomed };
  }

  resetProgress(): void {
    this.progress = 0;
    this.visibleSegments = 1;
    this.bloomed = false;
    this.budBaseY = -STEM_STEP_PX + 2;
    this.budPopTimer = BUD_BLOOM_POP_SEC;
    this.budPopFrom = 1.0;
    this.ambientPetalTimer = 0;

    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const show = i === 0;
      node.stem.visible = show;
      node.stem.scale.set(1, 1);
      if (node.leaf) {
        node.leaf.visible = show;
        node.leaf.scale.set(node.leafSide, 1);
      }
      node.popping = false;
      node.popTimer = SEGMENT_POP_SEC;
    }

    this.bud.texture = this.budTex;
    this.bud.scale.set(1, 1);
    this.bud.position.set(0, this.budBaseY);

    this.petals.length = 0;
    this.petalGraphics.clear();
  }

  getTopWorldPos(): { x: number; y: number } {
    return {
      x: Math.round(this.container.x + this.bud.x),
      y: Math.round(this.container.y + this.budBaseY - 4),
    };
  }

  getProgress(): number {
    return this.progress;
  }

  update(dt: number, elapsedSec: number): void {
    const safeDt = Math.max(0, dt);
    const breeze = Math.sin(elapsedSec * 1.65);

    for (let i = 0; i < this.visibleSegments && i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const swayX =
        Math.sin(elapsedSec * 1.65 + node.phase) * 2.2 * node.heightRatio;
      node.stem.x = Math.round(swayX);
      node.stem.y = node.baseY;

      let scale = 1;
      if (node.popping) {
        node.popTimer += safeDt;
        if (node.popTimer >= SEGMENT_POP_SEC) {
          node.popTimer = SEGMENT_POP_SEC;
          node.popping = false;
          scale = 1;
        } else {
          scale = this.computeElasticPopScale(node.popTimer / SEGMENT_POP_SEC);
        }
        node.stem.scale.set(scale, scale);
      }

      if (node.leaf) {
        node.leaf.x = Math.round(swayX) + node.leafSide * 3;
        node.leaf.y = node.baseY - 8;
        node.leaf.scale.set(node.leafSide * scale, scale);
        node.leaf.rotation =
          node.leafSide *
          (0.06 + Math.sin(elapsedSec * 2.4 + node.phase) * 0.11);
      }
    }

    const topIndex = Math.max(0, this.visibleSegments - 1);
    const topRatio = this.visibleSegments / Math.max(1, this.maxSegments);
    const topSway =
      Math.sin(elapsedSec * 1.65 + (topIndex + 1) * 0.55) * 2.6 * topRatio;
    this.bud.x = Math.round(topSway);
    this.bud.y = this.budBaseY;
    this.bud.rotation = breeze * 0.08;

    // Bud / Bloom scale pop (`1.35 -> 1.0` on bloom)
    if (this.budPopTimer < BUD_BLOOM_POP_SEC) {
      this.budPopTimer = Math.min(BUD_BLOOM_POP_SEC, this.budPopTimer + safeDt);
      const t = this.budPopTimer / BUD_BLOOM_POP_SEC;
      // Smooth ease-out from budPopFrom down to 1.0
      const eased = 1 - (1 - t) * (1 - t);
      const s = this.budPopFrom + (1.0 - this.budPopFrom) * eased;
      this.bud.scale.set(s, s);
    } else if (this.bloomed) {
      // Gentle living blossom pulse while ready to climb
      const pulse = 1.0 + Math.sin(elapsedSec * 4.2) * 0.06;
      this.bud.scale.set(pulse, pulse);
    }

    // Periodic ambient petals while bloomed
    if (this.bloomed) {
      this.ambientPetalTimer += safeDt;
      if (this.ambientPetalTimer >= 0.32) {
        this.ambientPetalTimer = 0;
        this.emitBlossomBurst(2);
      }
    }

    this.updatePetals(safeDt, elapsedSec);
  }

  destroy(): void {
    this.nodes.length = 0;
    this.petals.length = 0;
    this.container.destroy({ children: true });
  }

  /** Elastic pop curve: `0 -> 1.22 -> 1.0` over normalized `t` in `[0, 1]`. */
  private computeElasticPopScale(t: number): number {
    const clamped = Math.max(0, Math.min(1, t));
    const peakT = 0.55;
    if (clamped <= peakT) {
      const u = clamped / peakT;
      return 1.22 * (1 - (1 - u) * (1 - u));
    }
    const u = (clamped - peakT) / (1 - peakT);
    const smooth = u * u * (3 - 2 * u);
    return 1.22 - 0.22 * smooth;
  }

  private emitBlossomBurst(count: number): void {
    const originX = this.bud.x;
    const originY = this.budBaseY - 6;

    for (let i = 0; i < count; i++) {
      this.petalSeed = (this.petalSeed + 1) % 997;
      const angle =
        (i / Math.max(1, count)) * Math.PI * 2 + (this.petalSeed % 17) * 0.19;
      const speed = 18 + ((this.petalSeed * 13) % 28);
      const color = BLOSSOM_COLORS[this.petalSeed % BLOSSOM_COLORS.length];

      this.petals.push({
        x: originX + Math.cos(angle) * 3,
        y: originY + Math.sin(angle) * 3,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 14,
        phase: this.petalSeed * 0.73,
        life: 0,
        maxLife: 0.85 + ((this.petalSeed * 7) % 10) * 0.06,
        color,
        size: this.petalSeed % 3 === 0 ? 3 : 2,
      });
    }
  }

  private updatePetals(dt: number, elapsedSec: number): void {
    const g = this.petalGraphics;
    g.clear();
    if (this.petals.length === 0) return;

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const p = this.petals[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.petals.splice(i, 1);
        continue;
      }

      // Gentle air drag + soft gravity + flutter
      const drag = Math.exp(-2.8 * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + 16 * dt;
      p.x += (p.vx + Math.sin(elapsedSec * 6.5 + p.phase) * 10) * dt;
      p.y += p.vy * dt;

      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      g.rect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      g.fill({ color: p.color, alpha: alpha * 0.92 });
    }
  }
}
