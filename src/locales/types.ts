export type LocaleCode = 'zh-CN' | 'en-US';
export type LocaleId = LocaleCode;

export interface LocaleConfig {
  readonly code: LocaleCode;
  readonly label: string;
  readonly fillers: readonly string[];
  readonly stopUnits: ReadonlySet<string>;
  readonly unitWeight: number;
  readonly minValidUnits: number;
  readonly critUnits: number;
  readonly maxBubbleUnits: number;
  readonly removeFillers: (text: string) => string;
  readonly tokenize: (cleanText: string) => string[];
  readonly noveltyKeys: (tokens: string[]) => string[];
}
