export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;

export interface ViewportMetrics {
  /** Integer pixel scale factor (>= 1) */
  scale: number;
  /** Rendered canvas CSS width in physical CSS pixels (LOGICAL_WIDTH * scale) */
  displayWidth: number;
  /** Rendered canvas CSS height in physical CSS pixels (LOGICAL_HEIGHT * scale) */
  displayHeight: number;
  /** Host container width */
  containerWidth: number;
  /** Host container height */
  containerHeight: number;
}

/**
 * Computes strict integer scaling so pixels never blur or distort (anti-mixel rule).
 */
export function computeIntegerViewport(
  containerWidth: number,
  containerHeight: number,
  logicalWidth = LOGICAL_WIDTH,
  logicalHeight = LOGICAL_HEIGHT
): ViewportMetrics {
  const safeW = Math.max(logicalWidth, Math.floor(containerWidth));
  const safeH = Math.max(logicalHeight, Math.floor(containerHeight));
  const scale = Math.max(
    1,
    Math.floor(Math.min(safeW / logicalWidth, safeH / logicalHeight))
  );
  return {
    scale,
    displayWidth: logicalWidth * scale,
    displayHeight: logicalHeight * scale,
    containerWidth: safeW,
    containerHeight: safeH,
  };
}

/**
 * Syncs `--px` CSS variable on the target root element so React HUD
 * elements sized via `calc(N * var(--px))` stay pixel-locked with the canvas.
 */
export function applyViewportCssVar(
  element: HTMLElement | null,
  scale: number
): void {
  if (!element) return;
  element.style.setProperty('--px', `${scale}px`);
}
