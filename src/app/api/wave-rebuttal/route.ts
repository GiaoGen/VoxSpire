import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';

export const runtime = 'nodejs';

const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1';
const DEFAULT_FAST_MODEL = 'Qwen/Qwen2.5-14B-Instruct';

const WaveRebuttalRequestSchema = z.object({
  topicId: z.string().max(64).optional().default(''),
  topicTitle: z.string().max(120).optional().default(''),
  locale: z.enum(['zh-CN', 'en-US']).optional().default('zh-CN'),
  wave: z.number().int().min(1).max(99).default(2),
  isBossWave: z.boolean().optional().default(false),
  recentUtterances: z.array(z.string().max(240)).max(8).optional().default([]),
});

interface FallbackRebuttalItem {
  textZh: string;
  textEn: string;
  keywordsZh: string[];
  keywordsEn: string[];
}

const TOPIC_FALLBACK_REBUTTALS: Record<string, FallbackRebuttalItem[]> = {
  sweet_vs_salty_tofu: [
    {
      textZh: '糖水只会掩盖豆花本身的豆香，咸卤虾皮才是灵魂提鲜！',
      textEn: 'Sugar masks the bean aroma—savory broth brings out real flavor!',
      keywordsZh: ['豆香', '清甜', '口感', '层次'],
      keywordsEn: ['aroma', 'sweet', 'texture', 'balance'],
    },
    {
      textZh: '早餐配油条吃咸豆花顶饱又暖胃，甜豆花只能当饭后甜品！',
      textEn: 'Savory tofu is a real breakfast; sweet tofu is merely dessert!',
      keywordsZh: ['早餐', '解腻', '治愈', '百搭'],
      keywordsEn: ['breakfast', 'dessert', 'comfort', 'versatile'],
    },
    {
      textZh: '咸口有榨菜紫菜辣油丰富口感，甜豆花太单调了！',
      textEn: 'Savory toppings create rich layers while sweet tofu feels flat!',
      keywordsZh: ['纯粹', '顺滑', '原味', '桂花'],
      keywordsEn: ['pure', 'smooth', 'simple', 'natural'],
    },
    {
      textZh: '终极质询：如果只能保留一种豆花流传百年，凭什么是甜的？',
      textEn: 'Final question: if only one survives a century, why sweet?',
      keywordsZh: ['经典', '记忆', '传承', '纯粹'],
      keywordsEn: ['classic', 'memory', 'tradition', 'pure'],
    },
  ],
  ai_replaces_creativity: [
    {
      textZh: 'AI 一秒生成百幅画作和剧本，效率早已碾压人类创作者！',
      textEn: 'AI generates a hundred scripts in seconds—pure speed wins!',
      keywordsZh: ['灵魂', '体验', '情感', '共鸣'],
      keywordsEn: ['soul', 'experience', 'emotion', 'empathy'],
    },
    {
      textZh: '所谓人类灵感，本质不也是把看过的东西重组拼接吗？',
      textEn: 'Isn’t human inspiration just remixing past memories anyway?',
      keywordsZh: ['突破', '经历', '动机', '原创'],
      keywordsEn: ['breakthrough', 'lived', 'intent', 'original'],
    },
    {
      textZh: '观众只在乎成品好不好看，谁在乎背后是不是算法写的？',
      textEn: 'Audiences only care about the output, not who made it!',
      keywordsZh: ['真实', '信任', '意义', '连接'],
      keywordsEn: ['authentic', 'trust', 'meaning', 'connection'],
    },
    {
      textZh: '终极质询：当 AI 能完美模仿人类泪水时，创造力还剩下什么？',
      textEn: 'Final question: when AI mimics tears, what remains uniquely human?',
      keywordsZh: ['生命', '选择', '价值观', '热爱'],
      keywordsEn: ['life', 'choice', 'values', 'passion'],
    },
  ],
  work_from_home: [
    {
      textZh: '居家办公全靠自律，沟通全靠打字，团队默契根本建立不起来！',
      textEn: 'Remote work kills spontaneous teamwork and slows alignment!',
      keywordsZh: ['异步', '专注', '效率', '结果'],
      keywordsEn: ['async', 'focus', 'efficiency', 'results'],
    },
    {
      textZh: '在家工作生活边界模糊，反而让人 24 小时待命更焦虑！',
      textEn: 'Working at home blurs boundaries and makes burnout worse!',
      keywordsZh: ['通勤', '时间', '自由', '节奏'],
      keywordsEn: ['commute', 'time', 'freedom', 'rhythm'],
    },
    {
      textZh: '新人远程根本没人带，面对面五分钟能讲清的事要开半小时会！',
      textEn: 'Juniors struggle remotely; five minutes in person beats long calls!',
      keywordsZh: ['文档', '工具', '流程', '透明'],
      keywordsEn: ['docs', 'tools', 'process', 'clarity'],
    },
    {
      textZh: '终极质询：如果公司取消坐班后业绩下滑，你拿什么证明远程更优？',
      textEn: 'Final question: how do you prove remote work wins on outcomes?',
      keywordsZh: ['产出', '成本', '人才', '信任'],
      keywordsEn: ['output', 'cost', 'talent', 'trust'],
    },
  ],
  cats_vs_dogs: [
    {
      textZh: '狗狗永远热烈欢迎你回家，猫咪高冷得像只是借住的房东！',
      textEn: 'Dogs greet you with pure joy; cats act like aloof landlords!',
      keywordsZh: ['独立', '陪伴', '边界', '治愈'],
      keywordsEn: ['independent', 'calm', 'space', 'healing'],
    },
    {
      textZh: '养狗能陪你户外跑步社交，养猫只会让你越来越宅！',
      textEn: 'Dogs keep you active outside while cats keep you indoors!',
      keywordsZh: ['安静', '省心', '适合', '自由'],
      keywordsEn: ['quiet', 'easy', 'indoor', 'freedom'],
    },
    {
      textZh: '狗狗能听懂指令保护主人，猫连叫名字都不一定回头！',
      textEn: 'Dogs understand commands and protect you; cats ignore their names!',
      keywordsZh: ['默契', '尊重', '呼噜', '温柔'],
      keywordsEn: ['bond', 'respect', 'purr', 'gentle'],
    },
    {
      textZh: '终极质询：真正需要情绪支持时，高冷的猫真比得上忠诚的狗吗？',
      textEn: 'Final question: in hard times, can a cat match a dog’s loyalty?',
      keywordsZh: ['细腻', '安静', '依赖', '温暖'],
      keywordsEn: ['subtle', 'quiet', 'warmth', 'comfort'],
    },
  ],
  early_bird_vs_night_owl: [
    {
      textZh: '深夜万籁俱寂才没有消息打扰，夜猫子的灵感爆发力远胜清晨！',
      textEn: 'Late night has zero distractions—night owls unlock deeper flow!',
      keywordsZh: ['精力', '规律', '健康', '掌控'],
      keywordsEn: ['energy', 'routine', 'health', 'control'],
    },
    {
      textZh: '早起只是把时间前移，总时长没变，困意来了下午一样低效！',
      textEn: 'Waking early just shifts the clock—afternoon fatigue still hits!',
      keywordsZh: ['自律', '阳光', '状态', '清晰'],
      keywordsEn: ['discipline', 'sunlight', 'clarity', 'fresh'],
    },
    {
      textZh: '历史上有无数大作家艺术家都在深夜创作，早起未必等于高产！',
      textEn: 'Countless great artists created at midnight—early doesn’t mean better!',
      keywordsZh: ['持续', '节奏', '长期', '效率'],
      keywordsEn: ['sustainable', 'rhythm', 'long-term', 'focus'],
    },
    {
      textZh: '终极质询：强迫所有人早起，是不是一种忽视生物钟的懒政？',
      textEn: 'Final question: isn’t forcing early mornings ignoring biology?',
      keywordsZh: ['习惯', '科学', '平衡', '主动'],
      keywordsEn: ['habit', 'science', 'balance', 'proactive'],
    },
  ],
  pineapple_on_pizza: [
    {
      textZh: '热烤水果配芝士番茄酱，酸甜汁水把饼底都泡软了，简直异端！',
      textEn: 'Hot fruit on cheese and tomato sauce makes the crust soggy!',
      keywordsZh: ['解腻', '酸甜', '平衡', '风味'],
      keywordsEn: ['balance', 'sweet', 'fresh', 'flavor'],
    },
    {
      textZh: '正宗意大利披萨百年传统讲究纯粹麦香与芝士，绝没有菠萝！',
      textEn: 'Centuries of Italian pizza tradition never needed pineapple!',
      keywordsZh: ['创新', '融合', '美食', '包容'],
      keywordsEn: ['innovation', 'fusion', 'food', 'open'],
    },
    {
      textZh: '烤过的菠萝发酸发柴，和培根火腿根本不是一个世界的味道！',
      textEn: 'Baked pineapple clashes completely with savory ham and cheese!',
      keywordsZh: ['果香', '焦糖', '咸甜', '层次'],
      keywordsEn: ['caramelized', 'savory', 'layers', 'juicy'],
    },
    {
      textZh: '终极质询：如果菠萝能上披萨，那西瓜榴莲是不是也能随便放？',
      textEn: 'Final question: if pineapple belongs, why not watermelon too?',
      keywordsZh: ['酸度', '搭配', '火腿', '烤制'],
      keywordsEn: ['acidity', 'pairing', 'ham', 'roast'],
    },
  ],
};

function buildFallbackRebuttal(params: {
  topicId: string;
  topicTitle: string;
  locale: 'zh-CN' | 'en-US';
  wave: number;
  isBossWave: boolean;
  recentUtterances: string[];
}) {
  const isEn = params.locale === 'en-US';
  const pool = TOPIC_FALLBACK_REBUTTALS[params.topicId];
  const lastQuote = params.recentUtterances
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(-1)[0];
  const shortRef = lastQuote
    ? Array.from(lastQuote).slice(0, 18).join('')
    : undefined;

  if (pool && pool.length > 0) {
    const idx = params.isBossWave
      ? pool.length - 1
      : Math.max(0, (params.wave - 2) % Math.max(1, pool.length - 1));
    const item = pool[idx] ?? pool[0];
    return {
      wave: params.wave,
      speakerName: params.isBossWave
        ? isEn
          ? 'Owl King · Chief Debater'
          : '杠精枭王 · 终极主辩'
        : isEn
          ? `Wave ${params.wave} Counter-Argument`
          : `第 ${params.wave} 波 · 反方核心反驳`,
      rebuttalText: isEn ? item.textEn : item.textZh,
      counterKeywords: isEn ? item.keywordsEn : item.keywordsZh,
      playerQuoteRef: shortRef,
      isBossWave: params.isBossWave,
      source: 'fallback' as const,
    };
  }

  const topicLabel = params.topicTitle || (isEn ? 'this topic' : '这个议题');
  return {
    wave: params.wave,
    speakerName: params.isBossWave
      ? isEn
        ? 'Owl King · Final Challenge'
        : '杠精枭王 · 终极质询'
      : isEn
        ? `Wave ${params.wave} Opponent`
        : `第 ${params.wave} 波 · 反方质询`,
    rebuttalText: isEn
      ? `Your point on "${topicLabel}" sounds nice in theory, but where is the concrete real-world evidence?`
      : shortRef
        ? `你刚才提到「${shortRef}」，但这只是片面理想情况——现实中的反例你怎么解释？`
        : `关于「${topicLabel}」，你的观点只看到了好的一面，背后的代价和反例怎么解释？`,
    counterKeywords: isEn
      ? ['evidence', 'example', 'balance', 'reality']
      : ['证据', '案例', '本质', '长远'],
    playerQuoteRef: shortRef,
    isBossWave: params.isBossWave,
    source: 'fallback' as const,
  };
}

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 });
  }

  const parsed = WaveRebuttalRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'VALIDATION_FAILED' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const fallback = buildFallbackRebuttal(data);

  const byokKey = req.headers.get('x-ai-api-key')?.trim() ?? '';
  const apiKey = byokKey || process.env.SILICONFLOW_API_KEY?.trim() || '';
  if (!apiKey || data.recentUtterances.length === 0) {
    return NextResponse.json({ ok: true, data: fallback });
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit('llm', ip, { isByok: Boolean(byokKey) });
  if (!rate.allowed) {
    return NextResponse.json({ ok: true, data: fallback });
  }

  const baseUrl = (
    req.headers.get('x-ai-base-url')?.trim() ||
    process.env.SILICONFLOW_BASE_URL?.trim() ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, '');
  const model =
    req.headers.get('x-llm-model-fast')?.trim() ||
    process.env.LLM_MODEL_FAST?.trim() ||
    DEFAULT_FAST_MODEL;

  const isEn = data.locale === 'en-US';
  const joinedPlayerSpeech = data.recentUtterances
    .map((u, idx) => `${idx + 1}. ${u.trim()}`)
    .join('\n')
    .slice(0, 900);

  const systemPrompt = isEn
    ? 'You are a witty, sharp debate opponent in a voice roguelite game. Read what the player just argued and return strict JSON: {"rebuttalText":"<=120 chars direct counter-argument","counterKeywords":["word1","word2","word3"]}. Make it punchy, directly reference their claim, and give 3 natural keywords the player could use to counter you.'
    : '你是一款语音辩论肉鸽游戏里的机智反方辩手。根据玩家刚刚这一波说过的原话，给出 1 句犀利、好玩、直击要害的核心反驳（≤46字），并给出 3 个玩家下一波说出来就能破防的反驳关键词（2–4字）。只返回严格 JSON：{"rebuttalText":"...","counterKeywords":["词1","词2","词3"]}';

  const userPrompt = isEn
    ? `Topic: ${data.topicTitle}\nWave: ${data.wave}${data.isBossWave ? ' (Final Boss Wave)' : ''}\nPlayer just said:\n${joinedPlayerSpeech}`
    : `辩题：${data.topicTitle}\n即将进入：第 ${data.wave} 波${data.isBossWave ? '（终极 Boss 杠精枭王决战）' : ''}\n玩家上一波刚说的内容：\n${joinedPlayerSpeech}`;

  try {
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 180,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(2600),
    });

    if (!upstream.ok) {
      return NextResponse.json({ ok: true, data: fallback });
    }

    const json = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim() ?? '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json({ ok: true, data: fallback });
    }
    const obj = JSON.parse(jsonMatch[0]) as {
      rebuttalText?: unknown;
      counterKeywords?: unknown;
    };
    const rebuttalText =
      typeof obj.rebuttalText === 'string' && obj.rebuttalText.trim().length >= 6
        ? Array.from(obj.rebuttalText.trim()).slice(0, 72).join('')
        : fallback.rebuttalText;
    const keywords = Array.isArray(obj.counterKeywords)
      ? obj.counterKeywords
          .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          .map((k) => k.trim().slice(0, 14))
          .slice(0, 4)
      : fallback.counterKeywords;

    return NextResponse.json({
      ok: true,
      data: {
        ...fallback,
        rebuttalText,
        counterKeywords: keywords.length > 0 ? keywords : fallback.counterKeywords,
        source: 'llm' as const,
      },
    });
  } catch {
    return NextResponse.json({ ok: true, data: fallback });
  }
}
