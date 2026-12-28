import { describe, expect, it } from 'vitest';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { CameraSystem } from '@/game/systems/CameraSystem';

const W = ENGINE_CONSTANTS.LOGICAL_WIDTH;
const H = ENGINE_CONSTANTS.LOGICAL_HEIGHT;

describe('V1.1-P5 CameraSystem', () => {
  it('strictly clamps viewport offsets so zoom >= 1.0 never exposes off-map borders even on corners', () => {
    const cam = new CameraSystem();

    const corners = [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: 0, y: H },
      { x: W, y: H },
      { x: 40, y: 20 },
      { x: 600, y: 345 },
    ];

    for (const pt of corners) {
      cam.reset();
      cam.triggerRunIntro(pt.x, pt.y);
      const t = cam.getTransform();
      expect(t.zoom).toBeCloseTo(1.38, 2);
      // Top-left edge must cover x=0, y=0 (offsetX <= 0, offsetY <= 0)
      expect(t.offsetX).toBeLessThanOrEqual(0);
      expect(t.offsetY).toBeLessThanOrEqual(0);
      // Bottom-right edge must cover x=640, y=360
      expect(W * t.zoom + t.offsetX).toBeGreaterThanOrEqual(W - 1);
      expect(H * t.zoom + t.offsetY).toBeGreaterThanOrEqual(H - 1);
    }
  });

  it('projects worldToScreen consistently with camera zoom and offset', () => {
    const cam = new CameraSystem();
    cam.triggerRunIntro(320, 194); // focusY = 180 (exact center)
    const t = cam.getTransform();

    const centerScreen = cam.worldToScreen(320, 180);
    expect(Math.abs(centerScreen.x - 320)).toBeLessThanOrEqual(1);
    expect(Math.abs(centerScreen.y - 180)).toBeLessThanOrEqual(1);

    const ptScreen = cam.worldToScreen(400, 220);
    expect(ptScreen.x).toBeCloseTo(400 * t.zoom + t.offsetX, 3);
    expect(ptScreen.y).toBeCloseTo(220 * t.zoom + t.offsetY, 3);
  });

  it('executes RUN_INTRO 1.38x hold (1.5s) then smooth easeOutCubic pullback to 1.0x', () => {
    const cam = new CameraSystem();
    cam.triggerRunIntro(320, 194);
    expect(cam.mode).toBe('RUN_INTRO');
    expect(cam.zoom).toBeCloseTo(1.38, 2);

    // Still holding at 1.0s
    for (let i = 0; i < 20; i++) {
      cam.update(0.05, { x: 320, y: 194 });
    }
    expect(cam.zoom).toBeCloseTo(1.38, 2);

    // Pullback completes after 1.5s + 0.65s = 2.15s total
    for (let i = 0; i < 30; i++) {
      cam.update(0.05, { x: 320, y: 194 });
    }
    expect(cam.zoom).toBeCloseTo(1.0, 2);
  });

  it('prioritizes SPACE_CHARGE (1.26x -> 1.42x) and snaps back via RELEASE_SNAP without dipping below 1.0x', () => {
    const cam = new CameraSystem();
    cam.setSpaceCharge(true, 0, 300, 200);
    for (let i = 0; i < 15; i++) {
      cam.update(0.05, { x: 300, y: 200 });
    }
    expect(cam.mode).toBe('SPACE_CHARGE');
    expect(cam.zoom).toBeGreaterThan(1.22);

    // Full charge pushes toward 1.42x
    cam.setSpaceCharge(true, 1.0, 300, 200);
    for (let i = 0; i < 25; i++) {
      cam.update(0.05, { x: 300, y: 200 });
    }
    expect(cam.zoom).toBeGreaterThan(1.38);
    expect(cam.zoom).toBeLessThanOrEqual(1.425);

    // Release triggers RELEASE_SNAP and never exposes edges (zoom >= 1.0)
    cam.setSpaceCharge(false, 0, 300, 200);
    for (let i = 0; i < 10; i++) {
      const t = cam.update(0.04, { x: 300, y: 200 });
      expect(t.zoom).toBeGreaterThanOrEqual(1.0);
    }
    expect(cam.zoom).toBeCloseTo(1.0, 2);
  });

  it('respects gentle (<= 1.18x) and off (strict 1.0x) accessibility modes', () => {
    const gentle = new CameraSystem();
    gentle.setMotionMode('gentle');
    gentle.setSpaceCharge(true, 1.0, 320, 200);
    for (let i = 0; i < 30; i++) {
      gentle.update(0.05, { x: 320, y: 200 });
    }
    expect(gentle.zoom).toBeLessThanOrEqual(1.181);
    expect(gentle.zoom).toBeGreaterThan(1.15);

    const off = new CameraSystem();
    off.setMotionMode('off');
    off.triggerRunIntro(320, 200);
    off.setSpaceCharge(true, 1.0, 320, 200);
    for (let i = 0; i < 20; i++) {
      const t = off.update(0.05, { x: 320, y: 200 });
      expect(t.zoom).toBe(1.0);
    }
  });

  it('enforces cooldown on ambient highlight pulses while letting major events interrupt ambient beats', () => {
    const cam = new CameraSystem();
    const ok1 = cam.triggerHighlightPulse({
      focusX: 300,
      focusY: 180,
      zoom: 1.18,
      priority: 'ambient',
    });
    expect(ok1).toBe(true);

    // Second ambient pulse immediately rejected
    expect(
      cam.triggerHighlightPulse({
        focusX: 310,
        focusY: 180,
        zoom: 1.18,
        priority: 'ambient',
      })
    ).toBe(false);

    // Major highlight (e.g., Wow or Boss break) interrupts ambient cleanly
    expect(
      cam.triggerHighlightPulse({
        focusX: 320,
        focusY: 170,
        zoom: 1.28,
        priority: 'major',
      })
    ).toBe(true);
  });
});
