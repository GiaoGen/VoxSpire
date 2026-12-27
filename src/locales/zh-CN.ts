import { buildFillerRemover } from '@/combat-math/fillers';
import type { LocaleConfig } from '@/locales/types';

const ZH_CN_FILLERS: readonly string[] = [
  '那个那个',
  '就是就是',
  '然后然后',
  '对对对',
  '哈哈哈',
  '呵呵呵',
  '嘿嘿嘿',
  '嘻嘻嘻',
  '我觉得',
  '怎么说呢',
  '怎么说',
  '就是说',
  '也就是说',
  '老实说',
  '说实话',
  '那个',
  '就是',
  '然后',
  '其实吧',
  '哈哈',
  '呵呵',
  '嘿嘿',
  '嘻嘻',
  '嗯嗯',
  '啊啊',
  '呃呃',
  '嗯',
  '啊',
  '呃',
  '诶',
  '哎',
  '哦',
  '噢',
  '唉',
  '吧',
  '嘛',
  '呀',
  '呢',
  '啦',
  '呐',
  '呗',
];

const ZH_CN_STOP_UNITS: ReadonlySet<string> = new Set([
  '的',
  '了',
  '是',
  '在',
  '也',
  '都',
  '和',
  '与',
  '而',
  '我',
  '你',
  '他',
  '她',
  '它',
  '们',
  '吗',
  '呢',
  '吧',
  '啊',
  '这',
  '那',
  '就',
]);

const CJK_OR_ASCII_TOKEN_RE = /[\u4e00-\u9fff\u3400-\u4dbf]|[a-z0-9]+/g;
const SINGLE_CJK_RE = /^[\u4e00-\u9fff\u3400-\u4dbf]$/;

function tokenizeZhCn(cleanText: string): string[] {
  const matches = cleanText.toLowerCase().match(CJK_OR_ASCII_TOKEN_RE);
  return matches ?? [];
}

function noveltyKeysZhCn(tokens: string[]): string[] {
  const keys: string[] = [];
  const usedInBigram = new Array<boolean>(tokens.length).fill(false);

  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (!SINGLE_CJK_RE.test(cur)) {
      keys.push(cur);
      continue;
    }
    if (i + 1 < tokens.length && SINGLE_CJK_RE.test(tokens[i + 1])) {
      keys.push(cur + tokens[i + 1]);
      usedInBigram[i] = true;
      usedInBigram[i + 1] = true;
    } else if (!usedInBigram[i]) {
      keys.push(cur);
    }
  }

  return keys;
}

export const ZH_CN_LOCALE: LocaleConfig = {
  code: 'zh-CN',
  label: '中文 (zh-CN)',
  fillers: ZH_CN_FILLERS,
  stopUnits: ZH_CN_STOP_UNITS,
  unitWeight: 0.6,
  minValidUnits: 2,
  critUnits: 12,
  maxBubbleUnits: 10,
  removeFillers: buildFillerRemover(ZH_CN_FILLERS),
  tokenize: tokenizeZhCn,
  noveltyKeys: noveltyKeysZhCn,
};
