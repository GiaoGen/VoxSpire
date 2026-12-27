#!/usr/bin/env node
/**
 * VoxDungeon S3-06 Wow Point 30-Sample Calibration Harness
 *
 * Usage:
 *   node scripts/calibrate-wow.mjs           # Offline local heuristic calibration
 *   node scripts/calibrate-wow.mjs --live    # Live SiliconFlow LLM calibration (requires SILICONFLOW_API_KEY)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env.local'));
loadEnvFile(path.join(ROOT_DIR, '.env'));

const SAMPLES = [
  // 10 Positive Wow samples across all 5 WowTypes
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
  // 20 Negative samples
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

// --- Offline local heuristic (mirrors src/combat-math/localWow.ts) ---
const ZH_FILLERS =
  /(?:那个那个|就是就是|然后然后|对对对|哈哈哈|呵呵呵|嘿嘿嘿|嘻嘻嘻|我觉得|怎么说呢|怎么说|就是说|也就是说|老实说|说实话|那个|就是|然后|其实吧|哈哈|呵呵|嘿嘿|嘻嘻|嗯嗯|啊啊|呃呃|[嗯啊呃诶哎哦噢唉吧嘛呀呢啦呐呗])/g;
const EN_FILLERS =
  /\b(?:you know|i mean|kind of|sort of|basically|literally|actually|hahaha|haha|hehe|umm|um|uhh|uh|erm|er|hmm|hm|ah|oh|like|so|well|okay|ok|yeah|yep)\b/gi;
const ZH_STOPS = new Set('的了是在也都和与而我你他她它们吗呢吧啊这那就'.split(''));
const EN_STOPS = new Set(
  'the a an is are was were be to of in on at and or i you he she it we they this that'.split(' ')
);
const ZH_COUNT = new Set('零一二三四五六七八九十百千万两第个'.split(''));
const EN_COUNT = new Set(
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen twenty thirty hundred first second third fourth fifth'.split(' ')
);

const ZH_RULES = [
  { type: 'ANALOGY', pats: [/就像/, /好像/, /如同/, /好比/, /仿佛/, /宛如/, /犹如/, /比作/, /简直是/, /像[\u4e00-\u9fff]{1,8}一样/] },
  { type: 'HUMOR', pats: [/离谱/, /笑死/, /荒谬/, /干脆/, /除非/, /难道/, /笑不活/, /开玩笑/, /不如直接/, /怕不是/] },
  {
    type: 'STORY',
    pats: [/昨天/, /去年/, /记得/, /有一次/, /当时/, /清晨/, /小时候/, /那年/, /凌晨/, /那次/],
    detail: [/[0-9零一二三四五六七八九十两]+[点分秒岁次块碗杯年天月]/, /雨|雪|风|巷|街|店|摊|站|茶|碗|热气|灯|车|海|山|树|奶奶|爷爷|朋友|老板|同事|地铁|机场|厨房|阳台|冬天|夏天|校门|楼下/],
  },
  { type: 'INSIGHT', pats: [/本质/, /核心/, /意味/, /稀缺/, /选择/, /定义/, /灵魂/, /价值/, /意义/, /代价/, /真相/, /自由/, /边界/, /创造力/, /尊严/] },
  { type: 'REBUTTAL', pats: [/但是/, /然而/, /恰恰相反/, /其实/, /反而/, /并非/, /并不是/, /不是[\u4e00-\u9fff]{1,10}而是/, /与其说[\u4e00-\u9fff]{1,10}不如说/, /未必/, /凭什么/, /才不是/] },
];

const EN_RULES = [
  { type: 'ANALOGY', pats: [/\blike an?\b/i, /\bas if\b/i, /\bmetaphor\b/i, /\bjust like\b/i, /\breminds me of\b/i] },
  { type: 'HUMOR', pats: [/\bplot twist\b/i, /\babsurd\b/i, /\bironically\b/i, /\bhilarious\b/i, /\bmight as well\b/i, /\bridiculous\b/i, /\bunless\b/i] },
  {
    type: 'STORY',
    pats: [/\blast year\b/i, /\byesterday\b/i, /\bremember when\b/i, /\bone time\b/i, /\bback in\b/i, /\bwhen i was\b/i, /\blast winter\b/i, /\blast summer\b/i],
    detail: [/\b\d+\b/, /\b(?:rain|snow|train|airport|kitchen|street|coffee|grandma|midnight|morning|hours?|miles?|corner|bakery|cat|dog|winter|summer|alley|station|soup|steam)\b/i],
  },
  { type: 'INSIGHT', pats: [/\bessence\b/i, /\bactually about\b/i, /\bscarcer\b/i, /\bscarce\b/i, /\bdefines?\b/i, /\bchoice\b/i, /\bchoosing\b/i, /\bsoul\b/i, /\bmeaning\b/i, /\bvalue\b/i, /\bcreativity\b/i, /\bfreedom\b/i] },
  { type: 'REBUTTAL', pats: [/\bbut\b/i, /\bhowever\b/i, /\bactually\b/i, /\bon the contrary\b/i, /\binstead\b/i, /\bwhereas\b/i, /\bnot\b.+\bbut\b/i] },
];

function evaluateOffline(text, locale) {
  const stripped = text.replace(/<\|[^|]*\|>/g, '').trim();
  let clean = stripped.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').trim();
  for (let i = 0; i < 6; i++) {
    const next = clean
      .replace(locale === 'zh-CN' ? ZH_FILLERS : EN_FILLERS, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (next === clean) break;
    clean = next;
  }

  const tokens =
    locale === 'zh-CN'
      ? clean.match(/[\u4e00-\u9fff\u3400-\u4dbf]|[a-z0-9]+/g) ?? []
      : clean.match(/[a-z0-9]+/g) ?? [];
  const stops = locale === 'zh-CN' ? ZH_STOPS : EN_STOPS;
  const content = tokens.filter((t) => !stops.has(t));
  const uniqueContent = new Set(content);

  if (locale === 'zh-CN') {
    if (tokens.join('').length < 11 || uniqueContent.size < 8) {
      return { triggered: false, wowType: 'NONE', score: 0 };
    }
  } else if (tokens.length < 8 || uniqueContent.size < 6) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }

  if (/(.)\1{3,}/u.test(stripped.replace(/\s+/g, ''))) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }
  const uniqueRatio = new Set(tokens).size / tokens.length;
  if (uniqueRatio < (locale === 'zh-CN' ? 0.62 : 0.64)) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }
  const bigrams = new Map();
  for (let i = 0; i < tokens.length - 1; i++) {
    const bg = `${tokens[i]}_${tokens[i + 1]}`;
    const c = (bigrams.get(bg) ?? 0) + 1;
    if (c >= 3) return { triggered: false, wowType: 'NONE', score: 0 };
    bigrams.set(bg, c);
  }
  const countSet = locale === 'zh-CN' ? ZH_COUNT : EN_COUNT;
  const numCount = tokens.filter((t) => /^\d+$/.test(t) || countSet.has(t)).length;
  if (numCount / tokens.length >= 0.35) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }
  const listParts = stripped.split(/[、,，]+/).filter((s) => s.trim().length > 0);
  if (
    listParts.length >= 5 &&
    listParts.reduce((a, b) => a + b.trim().length, 0) / listParts.length <= 10
  ) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }

  const rules = locale === 'zh-CN' ? ZH_RULES : EN_RULES;
  const matched = [];
  for (const r of rules) {
    const hits = r.pats.filter((p) => p.test(stripped)).length;
    if (!hits) continue;
    if (r.detail && !r.detail.some((d) => d.test(stripped))) continue;
    matched.push({ type: r.type, hits });
  }
  if (matched.length === 0) {
    return { triggered: false, wowType: 'NONE', score: 0 };
  }

  let primary = matched[0];
  if (
    primary.type === 'INSIGHT' &&
    matched.some(
      (m) =>
        m.type === 'REBUTTAL' &&
        /恰恰相反|不是[\u4e00-\u9fff]{1,10}而是|与其说|on the contrary|not\b.+\bbut\b/i.test(
          stripped
        )
    )
  ) {
    primary = matched.find((m) => m.type === 'REBUTTAL') ?? primary;
  }

  const rich =
    locale === 'zh-CN' ? tokens.join('').length >= 16 : tokens.length >= 12;
  const score = Math.min(5, 3 + (rich ? 1 : 0) + (matched.length >= 2 || primary.hits >= 2 ? 1 : 0));
  return { triggered: true, wowType: primary.type, score };
}

async function evaluateLive(sample, apiKey, baseUrl, model) {
  const system =
    sample.locale === 'zh-CN'
      ? '你是严格的金句裁判。只输出 JSON：{"triggered":boolean,"wowType":"ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE","score":0..5,"quoteSnippet":string}。只有真正出彩的类比/反驳/幽默/洞见/具体故事细节才给 triggered:true 且 score>=3；语气词、复读、报数、报菜名、平淡流水账必须 triggered:false, score:0。'
      : 'You are a strict Wow Point judge. Output ONLY JSON: {"triggered":boolean,"wowType":"ANALOGY"|"REBUTTAL"|"HUMOR"|"INSIGHT"|"STORY"|"NONE","score":0..5,"quoteSnippet":string}. Only genuinely vivid analogy/rebuttal/humor/insight/story lines trigger (score 3-5). Fillers, repeats, counting, grocery lists, and bland statements MUST return triggered:false, score:0.';

  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify({ text: sample.text }) },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const payload = await res.json();
  const content = String(payload?.choices?.[0]?.message?.content ?? '').trim();
  const match = content.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(match ? match[0] : content);
  const score = Number(parsed.score ?? 0);
  const triggered = Boolean(parsed.triggered) && score >= 3;
  return {
    triggered,
    wowType: triggered ? String(parsed.wowType ?? 'NONE') : 'NONE',
    score: triggered ? score : 0,
  };
}

async function main() {
  const live = process.argv.includes('--live');
  const apiKey = process.env.SILICONFLOW_API_KEY?.trim() ?? '';
  const baseUrl =
    process.env.SILICONFLOW_BASE_URL?.trim() || 'https://api.siliconflow.cn/v1';
  const model =
    process.env.LLM_MODEL_FAST?.trim() || 'Qwen/Qwen2.5-14B-Instruct';

  if (live && !apiKey) {
    console.error('Error: --live requires SILICONFLOW_API_KEY to be set.');
    process.exit(1);
  }

  console.log(
    `\n=== VoxDungeon Wow Calibration (${live ? `LIVE: ${model}` : 'OFFLINE localWow'}) ===\n`
  );

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let typeMatches = 0;

  for (const s of SAMPLES) {
    const out = live
      ? await evaluateLive(s, apiKey, baseUrl, model)
      : evaluateOffline(s.text, s.locale);

    let verdict = 'TN';
    if (s.expectedWow && out.triggered) {
      tp += 1;
      verdict = 'TP';
      if (s.expectedType === out.wowType) typeMatches += 1;
    } else if (!s.expectedWow && out.triggered) {
      fp += 1;
      verdict = 'FP';
    } else if (s.expectedWow && !out.triggered) {
      fn += 1;
      verdict = 'FN';
    } else {
      tn += 1;
      verdict = 'TN';
    }

    const expectedLabel = s.expectedWow ? s.expectedType : 'NONE';
    const okMark = verdict === 'TP' || verdict === 'TN' ? 'OK ' : 'ERR';
    console.log(
      `[${okMark}] ${s.id} (${s.locale}) ${verdict} | exp=${expectedLabel.padEnd(8)} got=${String(out.wowType).padEnd(8)} score=${out.score} | ${s.text.slice(0, 36)}`
    );
  }

  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 =
    precision + recall === 0
      ? 0
      : (2 * precision * recall) / (precision + recall);

  console.log('\n--- Summary ---');
  console.log(`TP=${tp} FP=${fp} FN=${fn} TN=${tn}`);
  console.log(`Precision: ${(precision * 100).toFixed(1)}% (target >= 70.0%)`);
  console.log(`Recall:    ${(recall * 100).toFixed(1)}%`);
  console.log(`F1 Score:  ${(f1 * 100).toFixed(1)}%`);
  console.log(`Type Exact Match (among TP): ${typeMatches}/${tp}`);

  if (precision < 0.7) {
    console.error('\nCalibration FAILED: precision < 70%');
    process.exit(1);
  }
  console.log('\nCalibration PASSED!\n');
}

main().catch((err) => {
  console.error('Calibration script error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
