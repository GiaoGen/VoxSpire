import { EN_US_LOCALE } from '@/locales/en-US';
import type { LocaleCode, LocaleConfig } from '@/locales/types';
import { ZH_CN_LOCALE } from '@/locales/zh-CN';

export const LOCALES: Record<LocaleCode, LocaleConfig> = {
  'zh-CN': ZH_CN_LOCALE,
  'en-US': EN_US_LOCALE,
};

export function getLocaleConfig(code: LocaleCode): LocaleConfig {
  return LOCALES[code];
}

export { EN_US_LOCALE, ZH_CN_LOCALE };
export type { LocaleCode, LocaleConfig };
