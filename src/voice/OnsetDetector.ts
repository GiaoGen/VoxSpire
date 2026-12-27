/**
 * Local syllable onset detector (v3 §7.3).
 *
 * Maintains a 30ms smoothed RMS envelope (3-frame moving average at 10ms/frame)
 * and fires when:
 *   1. `speaking === true`
 *   2. `smoothed > minLast80ms * 1.35`
 *   3. `smoothed > openThreshold`
 *   4. At least 120ms have elapsed since the previous onset.
 */

const SMOOTH_WINDOW_MS = 30;
const MIN_HISTORY_WINDOW_MS = 80;
const RISE_RATIO = 1.35;
const REFRACTORY_MS = 120;

export class OnsetDetector {
  private readonly rawWindow: number[] = [];
  private readonly smoothedHistory: number[] = [];
  private msSinceLastOnset = REFRACTORY_MS;

  processFrame(
    rms: number,
    openThreshold: number,
    speaking: boolean,
    frameDurationMs = 10
  ): boolean {
    const dt = frameDurationMs > 0 ? frameDurationMs : 10;
    const safeRms = Number.isFinite(rms) && rms > 0 ? rms : 0;

    this.msSinceLastOnset += dt;

    const smoothLen = Math.max(1, Math.round(SMOOTH_WINDOW_MS / dt));
    this.rawWindow.push(safeRms);
    if (this.rawWindow.length > smoothLen) {
      this.rawWindow.shift();
    }

    let sum = 0;
    for (let i = 0; i < this.rawWindow.length; i += 1) {
      sum += this.rawWindow[i];
    }
    const smoothed = sum / this.rawWindow.length;

    const historyLen = Math.max(1, Math.round(MIN_HISTORY_WINDOW_MS / dt));
    let minLast80ms = smoothed;
    for (let i = 0; i < this.smoothedHistory.length; i += 1) {
      if (this.smoothedHistory[i] < minLast80ms) {
        minLast80ms = this.smoothedHistory[i];
      }
    }

    this.smoothedHistory.push(smoothed);
    if (this.smoothedHistory.length > historyLen) {
      this.smoothedHistory.shift();
    }

    if (!speaking) {
      return false;
    }

    const fired =
      smoothed > minLast80ms * RISE_RATIO &&
      smoothed > openThreshold &&
      this.msSinceLastOnset >= REFRACTORY_MS;

    if (fired) {
      this.msSinceLastOnset = 0;
      return true;
    }

    return false;
  }

  reset(): void {
    this.rawWindow.length = 0;
    this.smoothedHistory.length = 0;
    this.msSinceLastOnset = REFRACTORY_MS;
  }
}
