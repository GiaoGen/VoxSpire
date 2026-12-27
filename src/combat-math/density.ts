import { stripSenseVoiceTags } from '@/combat-math/fillers';
import type { DensityResult } from '@/game/core/types';
import type { LocaleConfig } from '@/locales/types';

export interface AnalyzeUtteranceOptions {
  isCharged?: boolean;
  chargeSec?: number;
  bulletCapBonus?: number;
}

/**
 * Tracks previously spoken novelty keys within a run so repeated sentences
 * decay in bullet output and cannot repeatedly crit.
 */
export class NoveltyHistory {
  private readonly keys = new Set<string>();

  has(key: string): boolean {
    return this.keys.has(key);
  }

  addAll(keys: Iterable<string>): void {
    for (const key of keys) {
      this.keys.add(key);
    }
  }

  reset(): void {
    this.keys.clear();
  }

  size(): number {
    return this.keys.size;
  }
}

function dedupe(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function invalidResult(cleanText: string, contentUnits: string[]): DensityResult {
  return {
    cleanText,
    contentUnits,
    noveltyRatio: 0,
    bulletCount: 0,
    bulletDamageMult: 0,
    isValid: false,
    isCrit: false,
  };
}

/**
 * Density Formula v2 (v3 §4.3):
 * Converts a spoken utterance into deduplicated content units, novelty ratio,
 * word-bullet count, damage multiplier, and critical-hit state.
 */
export function analyzeUtterance(
  rawText: string,
  cfg: LocaleConfig,
  history: NoveltyHistory,
  opts?: AnalyzeUtteranceOptions
): DensityResult {
  const isCharged = opts?.isCharged ?? false;
  const chargeSec = opts?.chargeSec ?? 0;
  const bulletCapBonus = opts?.bulletCapBonus ?? 0;

  const clean = cfg.removeFillers(stripSenseVoiceTags(rawText));
  const tokens = cfg.tokenize(clean);
  const contentUnits = dedupe(tokens.filter((t) => !cfg.stopUnits.has(t)));

  if (contentUnits.length < cfg.minValidUnits) {
    return invalidResult(clean, contentUnits);
  }

  const keys = cfg.noveltyKeys(tokens);
  const novel = keys.filter((k) => !history.has(k)).length;
  const noveltyRatio = keys.length === 0 ? 0 : novel / keys.length;
  history.addAll(keys);

  const cap = (isCharged ? 24 : 16) + bulletCapBonus;
  const bulletCount = clamp(
    Math.round(contentUnits.length * cfg.unitWeight * (0.4 + 0.6 * noveltyRatio)),
    1,
    cap
  );
  const isCrit = contentUnits.length >= cfg.critUnits && noveltyRatio >= 0.6;
  const chargeBonus = isCharged ? 1.5 + Math.min(chargeSec / 4, 1.5) : 1;
  const bulletDamageMult = 0.55 * (isCrit ? 1.6 : 1) * chargeBonus;

  return {
    cleanText: clean,
    contentUnits,
    noveltyRatio,
    bulletCount,
    bulletDamageMult,
    isValid: true,
    isCrit,
  };
}
