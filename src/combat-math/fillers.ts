/**
 * SenseVoice ASR tag stripping and locale-aware filler/punctuation removal.
 */

const SENSE_VOICE_TAG_RE = /<\|[^|]*\|>/g;
const PUNCTUATION_AND_SYMBOLS_RE = /[^\p{L}\p{N}\s]+/gu;
const ASCII_ONLY_RE = /^[a-z0-9\s]+$/i;

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strips SenseVoice inline metadata tags such as `<|zh|><|NEUTRAL|><|Speech|>`
 * and trims leading/trailing whitespace.
 */
export function stripSenseVoiceTags(raw: string): string {
  return raw.replace(SENSE_VOICE_TAG_RE, '').trim();
}

/**
 * Builds a deterministic text cleaner that:
 * 1. Strips SenseVoice tags
 * 2. Lowercases text
 * 3. Replaces punctuation/symbols with spaces
 * 4. Iteratively removes configured fillers (longest-first; ASCII fillers respect
 *    alphanumeric word boundaries so substrings inside real words like `weather`
 *    or `scarcer` are never corrupted)
 * 5. Collapses and trims whitespace
 */
export function buildFillerRemover(
  fillers: readonly string[]
): (text: string) => string {
  const uniqueNormalized = Array.from(
    new Set(
      fillers
        .map((f) => f.trim().toLowerCase().replace(/\s+/g, ' '))
        .filter((f) => f.length > 0)
    )
  ).sort((a, b) => b.length - a.length);

  const asciiFillers: string[] = [];
  const nonAsciiFillers: string[] = [];

  for (const filler of uniqueNormalized) {
    if (ASCII_ONLY_RE.test(filler)) {
      asciiFillers.push(filler);
    } else {
      nonAsciiFillers.push(filler);
    }
  }

  const asciiRegex =
    asciiFillers.length > 0
      ? new RegExp(
          `(?<![a-z0-9])(?:${asciiFillers
            .map((f) => escapeRegExp(f).replace(/\\ /g, '\\s+'))
            .join('|')})(?![a-z0-9])`,
          'g'
        )
      : null;

  const nonAsciiRegex =
    nonAsciiFillers.length > 0
      ? new RegExp(
          `(?:${nonAsciiFillers
            .map((f) => escapeRegExp(f).replace(/\\ /g, '\\s*'))
            .join('|')})`,
          'g'
        )
      : null;

  return (text: string): string => {
    let out = stripSenseVoiceTags(text)
      .toLowerCase()
      .replace(PUNCTUATION_AND_SYMBOLS_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!out) return '';

    for (let pass = 0; pass < 8; pass++) {
      let next = out;
      if (nonAsciiRegex) {
        next = next.replace(nonAsciiRegex, ' ');
      }
      if (asciiRegex) {
        next = next.replace(asciiRegex, ' ');
      }
      next = next.replace(/\s+/g, ' ').trim();
      if (next === out) break;
      out = next;
    }

    return out;
  };
}
