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
 * Computes 16:9 full-viewport responsive pixel-sharp dimensions (paired with
 * CSS `image-rendering: pixelated`) so the 640x360 battlefield fills the user's
 * browser window cleanly without snapping down to 1x and leaving huge borders.
 */
export function computeResponsiveViewport(
  containerWidth: number,
  containerHeight: number,
  logicalWidth = LOGICAL_WIDTH,
  logicalHeight = LOGICAL_HEIGHT
): ViewportMetrics {
  const safeW = Math.max(320, Math.floor(containerWidth));
  const safeH = Math.max(180, Math.floor(containerHeight));
  const ratio = logicalWidth / logicalHeight;

  let displayWidth = safeW;
  let displayHeight = Math.floor(displayWidth / ratio);
  if (displayHeight > safeH) {
    displayHeight = safeH;
    displayWidth = Math.floor(displayHeight * ratio);
  }

  const scale = Math.max(1, Number((displayWidth / logicalWidth).toFixed(3)));
  return {
    scale,
    displayWidth,
    displayHeight,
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
