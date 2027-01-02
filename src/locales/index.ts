import { EN_US_LOCALE } from '@/locales/en-US';
import {
  EN_MESSAGES,
  ZH_MESSAGES,
  detectDefaultLocale,
  pickL,
  t,
  type MessageKey,
} from '@/locales/i18n';
import type { LocaleCode, LocaleConfig, LocaleId } from '@/locales/types';
import { ZH_CN_LOCALE } from '@/locales/zh-CN';

export const LOCALES: Record<LocaleCode, LocaleConfig> = {
  'zh-CN': ZH_CN_LOCALE,
  'en-US': EN_US_LOCALE,
};

export function getLocaleConfig(code: LocaleCode): LocaleConfig {
  return LOCALES[code];
}

export {
  EN_MESSAGES,
  EN_US_LOCALE,
  ZH_CN_LOCALE,
  ZH_MESSAGES,
  detectDefaultLocale,
  pickL,
  t,
};
export type { LocaleCode, LocaleConfig, LocaleId, MessageKey };
