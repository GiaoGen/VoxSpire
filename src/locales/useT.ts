'use client';

import { useCallback } from 'react';
import {
  pickL as pickLForLocale,
  t as translateForLocale,
  type LocaleId,
  type MessageKey,
} from '@/locales/i18n';
import { useMetaStore } from '@/store/useMetaStore';

export interface UseTResult {
  readonly locale: LocaleId;
  readonly isEn: boolean;
  readonly isZh: boolean;
  readonly t: (
    key: MessageKey,
    vars?: Record<string, string | number>
  ) => string;
  readonly pickL: <T = string>(en: T, zh: T) => T;
}

/**
 * Client-only React hook bound to `useMetaStore(s => s.settings.locale)`.
 * Keep `src/game/` strictly importing pure `@/locales/i18n` instead of this hook.
 */
export function useT(): UseTResult {
  const locale = useMetaStore((s) => s.settings.locale);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) =>
      translateForLocale(locale, key, vars),
    [locale]
  );

  const pickL = useCallback(
    <T = string,>(en: T, zh: T): T => pickLForLocale(locale, en, zh),
    [locale]
  );

  return {
    locale,
    isEn: locale !== 'zh-CN',
    isZh: locale === 'zh-CN',
    t,
    pickL,
  };
}
