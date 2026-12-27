import { describe, expect, it } from 'vitest';
import { POST as analyzePost } from '@/app/api/analyze/route';
import { POST as topicPrepPost } from '@/app/api/topic-prep/route';
import {
  buildFallbackStrawman,
  FALLBACK_REBUTTALS,
  getFallbackGuardianQuestion,
  getFallbackTopicPrep,
} from '@/ai/fallbacks';
import {
  AnalyzeResponseSchema,
  GuardianPrepResponseSchema,
  TopicPrepResponseSchema,
} from '@/ai/schemas';
import { evaluateLocalWow } from '@/combat-math/localWow';
import { DEBATE_TOPICS } from '@/config/topics';
import type { WowType } from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';

interface CalibrationSample {
  id: string;
  locale: LocaleCode;
  text: string;
  expectedWow: boolean;
  expectedType?: WowType;
  category:
    | 'positive_analogy'
    | 'positive_rebuttal'
    | 'positive_humor'
    | 'positive_insight'
    | 'positive_story'
    | 'negative_filler'
    | 'negative_repeat'
    | 'negative_counting'
    | 'negative_list'
    | 'negative_bland';
}

const CALIBRATION_SAMPLES: readonly CalibrationSample[] = [
  // --- 10 Positive Wow samples across all 5 WowTypes ---
  {
    id: 'pos-01',
    locale: 'zh-CN',
    text: '甜豆花就像冬日清晨的一盏暖灯，咸豆花更像一碗急匆匆的配菜汤',
    expectedWow: true,
    expectedType: 'ANALOGY',
    category: 'positive_analogy',
  },
  {
    id: 'pos-02',
    locale: 'en-US',
    text: 'Working from home is like a quiet cabin where deep thoughts finally land safely',
    expectedWow: true,
    expectedType: 'ANALOGY',
    category: 'positive_analogy',
  },
  {
    id: 'pos-03',
    locale: 'zh-CN',
    text: '不是居家办公让人变懒，恰恰相反，每天通勤两小时才是在消耗灵魂',
    expectedWow: true,
    expectedType: 'REBUTTAL',
    category: 'positive_rebuttal',
  },
  {
    id: 'pos-04',
    locale: 'en-US',
    text: 'Cats are not cold at all, on the contrary they teach us genuine mutual respect',
    expectedWow: true,
    expectedType: 'REBUTTAL',
    category: 'positive_rebuttal',
  },
  {
    id: 'pos-05',
    locale: 'zh-CN',
    text: '照你这么说，那干脆往披萨上撒一把跳跳糖配香菜算了，真是笑死我了',
    expectedWow: true,
    expectedType: 'HUMOR',
    category: 'positive_humor',
  },
  {
    id: 'pos-06',
    locale: 'en-US',
    text: 'Plot twist, if warm fruit ruins pizza then we might as well ban tomato sauce too',
    expectedWow: true,
    expectedType: 'HUMOR',
    category: 'positive_humor',
  },
  {
    id: 'pos-07',
    locale: 'zh-CN',
    text: '创造力的本质是判断与选择，人工智能让生产变廉价反而让好品味更稀缺',
    expectedWow: true,
    expectedType: 'INSIGHT',
    category: 'positive_insight',
  },
  {
    id: 'pos-08',
    locale: 'en-US',
    text: 'Creativity is actually about choosing rather than producing, and technology makes taste scarcer',
    expectedWow: true,
    expectedType: 'INSIGHT',
    category: 'positive_insight',
  },
  {
    id: 'pos-09',
    locale: 'zh-CN',
    text: '记得去年下雪凌晨五点，巷口老奶奶那碗冒着热气的姜汁甜豆花彻底救了我',
    expectedWow: true,
    expectedType: 'STORY',
    category: 'positive_story',
  },
  {
    id: 'pos-10',
    locale: 'en-US',
    text: 'Last winter at 5 in the morning in pouring rain, a hot bowl of ginger soup at the corner alley saved my entire shift',
    expectedWow: true,
    expectedType: 'STORY',
    category: 'positive_story',
  },

  // --- 20 Negative samples: fillers, repeats, counting, grocery lists, bland ---
  {
    id: 'neg-01',
    locale: 'zh-CN',
    text: '嗯嗯嗯那个那个就是就是我觉得吧哈哈哈哈',
    expectedWow: false,
    category: 'negative_filler',
  },
  {
    id: 'neg-02',
    locale: 'zh-CN',
    text: '呃怎么说呢然后那个就是啊对对对呵呵呵',
    expectedWow: false,
    category: 'negative_filler',
  },
  {
    id: 'neg-03',
    locale: 'en-US',
    text: 'um uh like you know basically I mean so well haha',
    expectedWow: false,
    category: 'negative_filler',
  },
  {
    id: 'neg-04',
    locale: 'en-US',
    text: 'yeah okay well like um uh totally you know right',
    expectedWow: false,
    category: 'negative_filler',
  },
  {
    id: 'neg-05',
    locale: 'zh-CN',
    text: '甜豆花甜豆花甜豆花甜豆花甜豆花甜豆花',
    expectedWow: false,
    category: 'negative_repeat',
  },
  {
    id: 'neg-06',
    locale: 'zh-CN',
    text: '明天上班明天上班明天上班明天上班明天上班',
    expectedWow: false,
    category: 'negative_repeat',
  },
  {
    id: 'neg-07',
    locale: 'en-US',
    text: 'sweet tofu sweet tofu sweet tofu sweet tofu sweet tofu',
    expectedWow: false,
    category: 'negative_repeat',
  },
  {
    id: 'neg-08',
    locale: 'en-US',
    text: 'cats are cool cats are cool cats are cool cats are cool',
    expectedWow: false,
    category: 'negative_repeat',
  },
  {
    id: 'neg-09',
    locale: 'zh-CN',
    text: '一二三四五六七八九十十一十二十三十四十五',
    expectedWow: false,
    category: 'negative_counting',
  },
  {
    id: 'neg-10',
    locale: 'en-US',
    text: 'one two three four five six seven eight nine ten eleven twelve',
    expectedWow: false,
    category: 'negative_counting',
  },
  {
    id: 'neg-11',
    locale: 'zh-CN',
    text: '第一第二第三第四第五第六第七第八第九第十',
    expectedWow: false,
    category: 'negative_counting',
  },
  {
    id: 'neg-12',
    locale: 'zh-CN',
    text: '苹果、香蕉、橘子、西瓜、草莓、葡萄、牛奶、鸡蛋、面包',
    expectedWow: false,
    category: 'negative_list',
  },
  {
    id: 'neg-13',
    locale: 'en-US',
    text: 'apples, bananas, oranges, milk, bread, eggs, butter, cheese, rice',
    expectedWow: false,
    category: 'negative_list',
  },
  {
    id: 'neg-14',
    locale: 'zh-CN',
    text: '土豆，白菜，萝卜，西红柿，黄瓜，茄子，洋葱，青椒',
    expectedWow: false,
    category: 'negative_list',
  },
  {
    id: 'neg-15',
    locale: 'zh-CN',
    text: '今天天气挺不错的，我待会准备出门散散步顺便买点晚饭吃',
    expectedWow: false,
    category: 'negative_bland',
  },
  {
    id: 'neg-16',
    locale: 'zh-CN',
    text: '我早上八点起床洗漱完坐地铁去公司开完会就回家休息了',
    expectedWow: false,
    category: 'negative_bland',
  },
  {
    id: 'neg-17',
    locale: 'zh-CN',
    text: '吃豆花',
    expectedWow: false,
    category: 'negative_bland',
  },
  {
    id: 'neg-18',
    locale: 'en-US',
    text: 'The weather is pretty nice today and I plan to walk outside after lunch',
    expectedWow: false,
    category: 'negative_bland',
  },
  {
    id: 'neg-19',
    locale: 'en-US',
    text: 'I woke up early this morning, brushed my teeth, and walked to the bus stop',
    expectedWow: false,
    category: 'negative_bland',
  },
  {
    id: 'neg-20',
    locale: 'en-US',
    text: 'I agree with that',
    expectedWow: false,
    category: 'negative_bland',
  },
];

describe('Wow 30-sample calibration suite (S3-06)', () => {
  it('contains exactly 30 labeled samples (10 positive across all 5 WowTypes + 20 negative)', () => {
    expect(CALIBRATION_SAMPLES).toHaveLength(30);
    const positives = CALIBRATION_SAMPLES.filter((s) => s.expectedWow);
    const negatives = CALIBRATION_SAMPLES.filter((s) => !s.expectedWow);
    expect(positives).toHaveLength(10);
    expect(negatives).toHaveLength(20);

    const coveredTypes = new Set(positives.map((s) => s.expectedType));
    expect(coveredTypes).toEqual(
      new Set(['ANALOGY', 'REBUTTAL', 'HUMOR', 'INSIGHT', 'STORY'])
    );
  });

  it('achieves >= 0.70 precision, high recall, zero false positives on fillers/repeats, and exact quoteSnippet substrings', () => {
    let tp = 0;
    let fp = 0;
    let fn = 0;

    for (const sample of CALIBRATION_SAMPLES) {
      const res = evaluateLocalWow(sample.text, sample.locale, {
        forceDeterministic: true,
      });

      if (res.triggered) {
        expect(res.score).toBeGreaterThanOrEqual(3);
        expect(res.score).toBeLessThanOrEqual(5);
        expect(res.quoteSnippet.length).toBeGreaterThan(0);
        expect(res.quoteSnippet.length).toBeLessThanOrEqual(20);
        // Critical invariant: quoteSnippet is ALWAYS an exact substring of the original utterance
        expect(sample.text.includes(res.quoteSnippet)).toBe(true);
      }

      if (sample.expectedWow && res.triggered) {
        tp += 1;
        if (sample.expectedType) {
          expect(res.wowType).toBe(sample.expectedType);
        }
      } else if (!sample.expectedWow && res.triggered) {
        fp += 1;
      } else if (sample.expectedWow && !res.triggered) {
        fn += 1;
      }

      // Zero false positives allowed on fillers, repeats, counting, or lists
      if (
        sample.category === 'negative_filler' ||
        sample.category === 'negative_repeat' ||
        sample.category === 'negative_counting' ||
        sample.category === 'negative_list'
      ) {
        expect(res.triggered).toBe(false);
      }
    }

    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);

    expect(precision).toBeGreaterThanOrEqual(0.7);
    expect(recall).toBeGreaterThanOrEqual(0.8);
  });

  it('validates all fallback banks against Zod schemas and count requirements', () => {
    expect(FALLBACK_REBUTTALS['zh-CN'].length).toBeGreaterThanOrEqual(42);
    expect(FALLBACK_REBUTTALS['en-US'].length).toBeGreaterThanOrEqual(24);

    for (const locale of ['zh-CN', 'en-US'] as const) {
      for (const reb of FALLBACK_REBUTTALS[locale]) {
        expect(reb.counterKeywords.length).toBeGreaterThanOrEqual(3);
        expect(reb.counterKeywords.length).toBeLessThanOrEqual(6);
        const parsed = AnalyzeResponseSchema.safeParse({
          wow: {
            triggered: false,
            utteranceId: '',
            wowType: 'NONE',
            score: 0,
            quoteSnippet: '',
            comment: '',
          },
          rebuttal: reb,
          strawman: buildFallbackStrawman(
            locale,
            locale === 'zh-CN' ? '甜豆花才是早餐灵魂' : 'Sweet tofu is breakfast soul'
          ),
          countersTargets: [],
        });
        expect(parsed.success).toBe(true);
      }

      for (const topic of DEBATE_TOPICS) {
        const prep = getFallbackTopicPrep(topic.id, locale);
        expect(TopicPrepResponseSchema.safeParse(prep).success).toBe(true);
      }

      const genericGuardian = getFallbackGuardianQuestion(locale);
      expect(GuardianPrepResponseSchema.safeParse(genericGuardian).success).toBe(
        true
      );

      const quotedGuardian = getFallbackGuardianQuestion(locale, [
        locale === 'zh-CN'
          ? '我觉得甜豆花才是早晨的灵魂所在'
          : 'I think sweet tofu pudding is the real soul of breakfast',
      ]);
      expect(GuardianPrepResponseSchema.safeParse(quotedGuardian).success).toBe(
        true
      );
    }
  });

  it('serves /api/analyze and /api/topic-prep cleanly in fallback mode with mandatory post-processing', async () => {
    const savedKey = process.env.SILICONFLOW_API_KEY;
    delete process.env.SILICONFLOW_API_KEY;

    try {
      // 1. /api/analyze triggers Wow + strawman + keyword counter when not on cooldown
      const req1 = new Request('http://localhost/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'free',
          language: 'zh-CN',
          recentUtterances: [
            {
              id: 'u-1',
              text: '甜豆花就像冬日清晨的一盏暖灯，证据就在大家的早餐碗里',
            },
          ],
          activeBubbles: [
            {
              id: 'b-1',
              text: '这只是你的感觉吧，证据呢？',
              counterKeywords: ['证据', '事实'],
            },
          ],
          wowOnCooldown: false,
          needStrawman: true,
        }),
      });
      const res1 = await analyzePost(req1);
      expect(res1.status).toBe(200);
      const json1 = (await res1.json()) as {
        ok: boolean;
        source: string;
        data: ReturnType<typeof AnalyzeResponseSchema.parse>;
      };
      expect(json1.ok).toBe(true);
      expect(json1.source).toBe('fallback');
      expect(AnalyzeResponseSchema.safeParse(json1.data).success).toBe(true);
      expect(json1.data.wow.triggered).toBe(true);
      expect(json1.data.wow.wowType).toBe('ANALOGY');
      expect(
        '甜豆花就像冬日清晨的一盏暖灯，证据就在大家的早餐碗里'.includes(
          json1.data.wow.quoteSnippet
        )
      ).toBe(true);
      expect(json1.data.countersTargets).toContain('b-1');
      expect(json1.data.strawman).not.toBeNull();
      expect(json1.data.rebuttal).not.toBeNull();

      // 2. /api/analyze enforces wowOnCooldown suppression
      const req2 = new Request('http://localhost/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'free',
          language: 'zh-CN',
          recentUtterances: [
            {
              id: 'u-2',
              text: '甜豆花就像冬日清晨的一盏暖灯，暖到心里去了',
            },
          ],
          activeBubbles: [],
          wowOnCooldown: true,
          needStrawman: false,
        }),
      });
      const res2 = await analyzePost(req2);
      const json2 = (await res2.json()) as {
        ok: boolean;
        source: string;
        data: ReturnType<typeof AnalyzeResponseSchema.parse>;
      };
      expect(res2.status).toBe(200);
      expect(json2.data.wow.triggered).toBe(false);
      expect(json2.data.wow.wowType).toBe('NONE');
      expect(json2.data.wow.score).toBe(0);
      expect(json2.data.strawman).toBeNull();

      // 3. /api/topic-prep topic mode
      const topicRes = await topicPrepPost(
        new Request('http://localhost/api/topic-prep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'topic',
            topic: 'sweet_vs_salty_tofu',
            language: 'en-US',
          }),
        })
      );
      expect(topicRes.status).toBe(200);
      const topicJson = (await topicRes.json()) as {
        ok: boolean;
        source: string;
        data: unknown;
      };
      expect(topicJson.ok).toBe(true);
      expect(topicJson.source).toBe('fallback');
      expect(TopicPrepResponseSchema.safeParse(topicJson.data).success).toBe(
        true
      );

      // 4. /api/topic-prep guardian mode
      const guardRes = await topicPrepPost(
        new Request('http://localhost/api/topic-prep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'guardian',
            language: 'zh-CN',
            playerUtterances: ['居家办公能省下每天两小时通勤时间'],
          }),
        })
      );
      expect(guardRes.status).toBe(200);
      const guardJson = (await guardRes.json()) as {
        ok: boolean;
        source: string;
        data: unknown;
      };
      expect(guardJson.ok).toBe(true);
      expect(guardJson.source).toBe('fallback');
      expect(GuardianPrepResponseSchema.safeParse(guardJson.data).success).toBe(
        true
      );
    } finally {
      if (savedKey !== undefined) {
        process.env.SILICONFLOW_API_KEY = savedKey;
      }
    }
  });
});
