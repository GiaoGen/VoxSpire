/**
 * Pure TypeScript i18n utilities (ZERO React / Zustand dependencies).
 * Safe to import from PixiJS `src/game/`, `src/utils/exportPoster.ts`, API routes, and Node tests.
 */

import { EN_MESSAGES, type MessageKey } from '@/locales/messages/en-US';
import { ZH_MESSAGES } from '@/locales/messages/zh-CN';
import type { LocaleId } from '@/locales/types';

export type { LocaleId, MessageKey };
export { EN_MESSAGES, ZH_MESSAGES };

const VAR_INTERPOLATION_RE = /\{([a-zA-Z0-9_]+)\}/g;

/**
 * Translates a strongly-typed message key for the given locale, interpolating `{var}` placeholders.
 */
export function t(
  locale: LocaleId,
  key: MessageKey,
  vars?: Record<string, string | number>
): string {
  const dict = locale === 'zh-CN' ? ZH_MESSAGES : EN_MESSAGES;
  const template: string = dict[key] ?? EN_MESSAGES[key];
  if (!vars) return template;

  return template.replace(VAR_INTERPOLATION_RE, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) {
      return String(vars[name]);
    }
    return match;
  });
}

/**
 * Picks between English (default) and Simplified Chinese values for the given locale.
 */
export function pickL<T = string>(locale: LocaleId, en: T, zh: T): T {
  return locale === 'zh-CN' ? zh : en;
}

/**
 * Detects default locale from browser language when no saved preference exists.
 * Defaults to `'en-US'` everywhere (including SSR/Node) unless `navigator.language` starts with `'zh'`.
 */
export function detectDefaultLocale(): LocaleId {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.language === 'string' &&
    navigator.language.toLowerCase().startsWith('zh')
  ) {
    return 'zh-CN';
  }
  return 'en-US';
}
