import { describe, expect, it } from 'vitest';
import { FOREST_PALETTE, LAYER_ATMOSPHERES } from '@/game/core/palette';
import { computeIntegerViewport } from '@/game/core/Viewport';

describe('Stage 0 forest palette and integer viewport', () => {
  it('enforces 61 unique forest colors with zero pure black (#000000)', () => {
    expect(FOREST_PALETTE.length).toBe(61);
    const upper = FOREST_PALETTE.map((c) => c.toUpperCase());
    expect(new Set(upper).size).toBe(61);
    expect(upper).not.toContain('#000000');
  });

  it('defines atmosphere progression from L0 camp through L5+ cloud variants', () => {
    expect(LAYER_ATMOSPHERES.length).toBeGreaterThanOrEqual(8);
    const l1 = LAYER_ATMOSPHERES.find((l) => l.id === 'l1_roots');
    const l3 = LAYER_ATMOSPHERES.find((l) => l.id === 'l3_canopy');
    const l4 = LAYER_ATMOSPHERES.find((l) => l.id === 'l4_cloud');
    expect(l1 && l3 && l4).toBeTruthy();
    expect(l1!.overlayAlpha).toBeGreaterThan(l3!.overlayAlpha);
    expect(l3!.overlayAlpha).toBeGreaterThan(l4!.overlayAlpha);
  });

  it('computes strict integer viewport scales for common desktop resolutions', () => {
    expect(computeIntegerViewport(1280, 720).scale).toBe(2);
    expect(computeIntegerViewport(1440, 900).scale).toBe(2);
    expect(computeIntegerViewport(1920, 1080).scale).toBe(3);
    expect(computeIntegerViewport(2560, 1440).scale).toBe(4);
    expect(computeIntegerViewport(800, 500).scale).toBe(1);
  });
});
