import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  evaluateAdhdFallback,
  type AdhdJudgeDecision,
} from '@/combat-math/adhdScoring';

export const runtime = 'nodejs';

const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1';
const DEFAULT_FAST_MODEL = 'Qwen/Qwen2.5-14B-Instruct';

const AdhdJudgeRequestSchema = z.object({
  seedWord: z.string().trim().min(1).max(40),
  chain: z.array(z.string().trim().min(1).max(30)).max(40).default([]),
  domainsVisited: z.array(z.string().trim().min(1).max(30)).max(30).default([]),
  pendingRejectedTarget: z.string().trim().max(30).nullable().optional(),
  recentUtterances: z.array(z.string().trim().min(1).max(280)).min(1).max(6),
  language: z.enum(['zh-CN', 'en-US']).default('zh-CN'),
});

const LlmAdhdJudgeSchema = z.object({
  verdict: z.enum(['valid_jump', 'logic_break', 'orbit_stay', 'comeback']),
  newNode: z.string().trim().max(24).nullable(),
  domain: z.string().trim().min(1).max(20),
  logicScore: z.number().min(0).max(100),
  driftFromSeed: z.number().min(0).max(100),
  stepNovelty: z.number().min(0).max(100),
  bridgeSummary: z.string().trim().min(1).max(80),
  rejectedTarget: z.string().trim().max(24).nullable().optional(),
});

function buildSystemPrompt(language: 'zh-CN' | 'en-US'): string {
  if (language === 'en-US') {
    return [
      'You are the strict-but-fair Logic Drift Judge for the voice roguelite game "VoxSpire: ADHD Mode".',
      'Players start from a seed word and try to drift as far away semantically as possible while maintaining a REAL, explainable logical bridge at every step.',
      'Allowed bridges: causal links, vivid analogies, physical properties, historical origins, cultural connections, or witty puns ONLY IF explained.',
      'REJECT ("logic_break", logicScore < 55) if the player abruptly throws out unrelated nouns/topics with NO logical bridge or explanation.',
      'Return "orbit_stay" if the player is still talking about the same narrow concept/circle without moving to a genuinely new node, or backtracking to a visited node.',
      'Return "comeback" ONLY if pendingRejectedTarget was previously rejected and the player just cleverly explained a valid logical bridge for it!',
      'Output ONLY strict JSON matching:',
      '{"verdict":"valid_jump|logic_break|orbit_stay|comeback","newNode":"short 1-3 word concept or null","domain":"1-2 word knowledge domain","logicScore":0-100,"driftFromSeed":0-100,"stepNovelty":0-100,"bridgeSummary":"witty <=14 words summary","rejectedTarget":"short rejected concept or null"}',
    ].join('\n');
  }

  return [
    '你是语音肉鸽游戏《言灵之树 · ADHD 思维漫游模式》的「严格但爱才的逻辑跳跃裁判」。',
    '玩家从一个起始锚点词出发，目标是通过一连串「有道理的思维跳跃」聊得离起点越远越好。',
    '裁判尺度：',
    '1. 允许奇思妙想、生动类比、因果推理、属性关联、文化典故或有解释的谐音梗（例如“洗衣机总吞一只袜子，就像黑洞的事件视界只进不出”→ 算高分 valid_jump！）。',
    '2. 严厉拦截生硬堆砌无关名词或毫无铺垫的硬跳（例如刚说完“冰美式很苦”，下一句毫无理由直接说“恐龙太空飞船”→ 判 logic_break，logicScore < 50，并在 rejectedTarget 写下硬跳词）。',
    '3. 如果玩家一直在当前概念的同一小圈子里打转（如咖啡→拿铁→星巴克）或走回头路回到已访问节点，判 orbit_stay（newNode 设为 null）。',
    '4. 如果存在 pendingRejectedTarget（上一次被驳回的硬跳词），且玩家刚刚用巧妙合理的逻辑把它圆回来了，判 comeback（神级圆场）！',
    '5. driftFromSeed (0-100) 表示当前聊到的新概念距离【起点词】的语义跨度（越跨界越远越高）。',
    '6. 严禁输出任何解释文本，只输出合法 JSON：',
    '{"verdict":"valid_jump|logic_break|orbit_stay|comeback","newNode":"2-6字新节点或null","domain":"2-4字知识领域如饮食/物理/历史/心理/科技","logicScore":0-100,"driftFromSeed":0-100,"stepNovelty":0-100,"bridgeSummary":"一句<=22字精炼点评或吐槽","rejectedTarget":"被驳回的2-6字词或null"}',
  ].join('\n');
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = AdhdJudgeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_REQUEST' },
      { status: 400 }
    );
  }

  const {
    seedWord,
    chain,
    domainsVisited,
    pendingRejectedTarget,
    recentUtterances,
    language,
  } = parsed.data;

  const fallbackDecision = evaluateAdhdFallback({
    seedWord,
    chain: chain.length > 0 ? chain : [seedWord],
    domainsVisited,
    pendingRejectedTarget: pendingRejectedTarget ?? null,
    recentUtterances,
    locale: language,
  });

  const byokKey = req.headers.get('x-ai-api-key')?.trim() ?? '';
  const apiKey = byokKey || process.env.SILICONFLOW_API_KEY?.trim() || '';
  if (!apiKey) {
    return NextResponse.json({
      ok: true,
      source: 'fallback',
      data: fallbackDecision,
    });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('llm', ip, { isByok: Boolean(byokKey) });
  if (!rl.allowed) {
    return NextResponse.json({
      ok: true,
      source: 'fallback',
      data: fallbackDecision,
    });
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

  try {
    const userPrompt = JSON.stringify({
      seedWord,
      currentChain: chain.length > 0 ? chain : [seedWord],
      domainsVisited,
      pendingRejectedTarget: pendingRejectedTarget ?? null,
      playerRecentSpeech: recentUtterances,
    });

    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: 240,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt(language) },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (upstream.ok) {
      const json = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content?.trim() ?? '';
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const jsonObj = JSON.parse(jsonMatch[0]) as unknown;
        const checked = LlmAdhdJudgeSchema.safeParse(jsonObj);
        if (checked.success) {
          const d = checked.data;
          // Enforce strict score floor: logicScore < 52 always downgrades valid_jump to logic_break
          const enforcedVerdict =
            d.verdict === 'valid_jump' && d.logicScore < 52
              ? 'logic_break'
              : d.verdict;
          const isNewDomain =
            (enforcedVerdict === 'valid_jump' ||
              enforcedVerdict === 'comeback') &&
            !domainsVisited.includes(d.domain);
          const decision: AdhdJudgeDecision = {
            verdict: enforcedVerdict,
            newNode:
              enforcedVerdict === 'valid_jump' || enforcedVerdict === 'comeback'
                ? d.newNode || fallbackDecision.newNode
                : null,
            domain: d.domain,
            logicScore: Math.round(d.logicScore),
            driftFromSeed: Math.round(d.driftFromSeed),
            stepNovelty: Math.round(d.stepNovelty),
            bridgeSummary: d.bridgeSummary,
            rejectedTarget:
              enforcedVerdict === 'logic_break'
                ? d.rejectedTarget ||
                  d.newNode ||
                  fallbackDecision.rejectedTarget
                : null,
            isNewDomain,
            source: 'llm',
          };
          return NextResponse.json({
            ok: true,
            source: 'llm',
            data: decision,
          });
        }
      }
    }
  } catch {
    // Seamless local fallback
  }

  return NextResponse.json({
    ok: true,
    source: 'fallback',
    data: fallbackDecision,
  });
}
