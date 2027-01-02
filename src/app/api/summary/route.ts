import { z } from 'zod';
import { truncateAtWordBoundary } from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  SummaryRequestSchema,
  SummaryResponseSchema,
  type SummaryRequest,
} from '@/ai/schemas';
import { evaluateRunContentSummary } from '@/combat-math/contentValue';
import { computeSettlementBonus } from '@/config/progression';
import type { SummaryApiResponse } from '@/game/core/types';
import { hasConfiguredLlmProvider, routeLlmJson } from '@/server/llmRouter';

export const runtime = 'nodejs';

const SUMMARY_TIMEOUT_MS = 5500;

const SummaryV2RequestSchema = SummaryRequestSchema.extend({
  tier: z.enum(['free', 'plus', 'pro']).optional().default('free'),
});

type SummaryV2Request = z.infer<typeof SummaryV2RequestSchema>;

const SummaryCoachingSchema = z.object({
  strengths: z.array(z.string().trim().min(1).max(120)).min(1).max(3),
  improvements: z.array(z.string().trim().min(1).max(120)).min(1).max(3),
  topRewrite: z.string().trim().max(180).optional(),
});

type SummaryCoaching = z.infer<typeof SummaryCoachingSchema>;

const SummaryV2ResponseSchema = SummaryResponseSchema.extend({
  coaching: SummaryCoachingSchema.optional(),
});

type SummaryV2ApiResponse = SummaryApiResponse & {
  coaching?: SummaryCoaching;
};

function pickFallbackHighlightIds(req: SummaryRequest): string[] {
  const seen = new Set<string>();
  const picked: string[] = [];

  if (req.wowHighlights.length > 0) {
    const sorted = [...req.wowHighlights].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.quoteSnippet.length - a.quoteSnippet.length;
    });
    for (const item of sorted) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      picked.push(item.id);
      if (picked.length >= 3) break;
    }
    return picked;
  }

  const sortedUtterances = [...req.utterances].sort(
    (a, b) => b.text.trim().length - a.text.trim().length
  );
  for (const utt of sortedUtterances) {
    if (!utt.text.trim() || seen.has(utt.id)) continue;
    seen.add(utt.id);
    picked.push(utt.id);
    if (picked.length >= 3) break;
  }

  return picked;
}

function buildFallbackCoaching(
  req: SummaryV2Request,
  valuation: number
): SummaryCoaching {
  const isZh = req.locale === 'zh-CN';
  const topLine =
    req.wowHighlights[0]?.quoteSnippet ||
    req.utterances[0]?.text?.trim() ||
    '';

  if (isZh) {
    return {
      strengths: [
        req.wowCount > 0
          ? `本局触发 ${req.wowCount} 次高光金句，表达有画面感。`
          : '全程敢于持续开口输出，节奏稳定不怯场。',
        valuation >= 65
          ? '论点信息密度较高，能结合具体因果展开。'
          : '能围绕主题持续延伸，具备清晰的观点立场。',
      ],
      improvements: [
        req.defenseBreaks < 2
          ? '遇到反方反驳时，优先抓住对方关键词正面拆解以触发破防。'
          : '可在强论点后补充一个反直觉类比，进一步冲刺 S 级评价。',
      ],
      ...(topLine
        ? {
            topRewrite: `精修示例：把「${truncateAtWordBoundary(topLine, 24)}」改成先抛反差结论再补生活细节，冲击力翻倍。`,
          }
        : {}),
    };
  }

  return {
    strengths: [
      req.wowCount > 0
        ? `Landed ${req.wowCount} standout Wow moment(s) with memorable phrasing.`
        : 'Kept steady vocal momentum and stayed engaged throughout the run.',
      valuation >= 65
        ? 'Strong reasoning density with concrete cause-and-effect points.'
        : 'Held a clear stance and kept building arguments under pressure.',
    ],
    improvements: [
      req.defenseBreaks < 2
        ? 'Target opponent counter-keywords directly to trigger more Defense Breaks.'
        : 'Pair your sharpest claim with a vivid everyday analogy to push into S-rank.',
    ],
    ...(topLine
      ? {
          topRewrite: `Punchier framing: lead with the bold contrast behind "${truncateAtWordBoundary(topLine, 42)}", then land a concrete example.`,
        }
      : {}),
  };
}

/**
 * Deterministic weighted fallback scorer & post-run content valuation
 * when no API key is configured or when the upstream LLM request times out / fails.
 */
function computeFallbackSummary(req: SummaryV2Request): SummaryV2ApiResponse {
  const effectiveMode = req.mode === 'topic' ? 'topic' : 'free';
  const localContent = evaluateRunContentSummary(req.utterances, {
    locale: req.locale,
    mode: effectiveMode,
    topic: req.topicTitle,
    wowCount: req.wowCount,
    defenseBreaks: req.defenseBreaks,
    avgNoveltyRatio: req.avgNoveltyRatio,
  });

  const combinedValuation =
    req.avgContentQuality > 0
      ? Math.round(
          localContent.contentValuationScore * 0.65 +
            req.avgContentQuality * 0.35
        )
      : localContent.contentValuationScore;

  const gradeMetric =
    req.kills * 0.45 +
    req.avgNoveltyRatio * 30 +
    combinedValuation * 0.45 +
    req.wowCount * 12 +
    req.defenseBreaks * 6 +
    req.maxFloor * 6 +
    (effectiveMode === 'topic' && req.victory ? 18 : 0);

  const grade: SummaryApiResponse['grade'] =
    gradeMetric >= 98
      ? 'S'
      : gradeMetric >= 68
        ? 'A'
        : gradeMetric >= 40
          ? 'B'
          : 'C';

  const validUtteranceCount =
    req.validUtteranceCount > 0
      ? req.validUtteranceCount
      : req.utterances.length;

  const settlementBonusPoints = computeSettlementBonus({
    grade,
    contentValuationScore: combinedValuation,
    validUtteranceCount,
  });

  const totalPreview = req.realtimeScore + settlementBonusPoints;
  const isZh = req.locale === 'zh-CN';

  let comment: string;
  if (isZh) {
    switch (grade) {
      case 'S':
        comment = `S 级斩获 ${totalPreview} 分！言锋如炬，连杠精枭王都甘拜下风。`;
        break;
      case 'A':
        comment = `A 级拿下 ${totalPreview} 分！论证犀利流畅，整片密林都被说服。`;
        break;
      case 'B':
        comment = `B 级获得 ${totalPreview} 分！节奏稳健有章法，多用类比必破新高。`;
        break;
      default:
        comment = `C 级收获 ${totalPreview} 分！开口就是胜利，下局继续火力全开。`;
        break;
    }
  } else {
    switch (grade) {
      case 'S':
        comment = `S-rank with ${totalPreview} pts! Razor-sharp wit swept the canopy.`;
        break;
      case 'A':
        comment = `A-rank with ${totalPreview} pts! Crisp arguments won the forest over.`;
        break;
      case 'B':
        comment = `B-rank with ${totalPreview} pts! Solid flow—drop a bold analogy next.`;
        break;
      default:
        comment = `C-rank with ${totalPreview} pts! Great warm-up—keep those words flying.`;
        break;
    }
  }

  const base: SummaryV2ApiResponse = {
    grade,
    comment: truncateAtWordBoundary(comment, 80),
    highlightIds: pickFallbackHighlightIds(req),
    contentValuationScore: combinedValuation,
    dimensions: localContent.dimensions,
    bonusReason: localContent.bonusReason,
    settlementBonusPoints,
  };

  if (req.tier === 'plus' || req.tier === 'pro') {
    base.coaching = buildFallbackCoaching(req, combinedValuation);
  }

  return base;
}

function buildSummaryPrompts(
  req: SummaryV2Request
): Array<{ role: 'system' | 'user'; content: string }> {
  const isZh = req.locale === 'zh-CN';
  const includeCoaching = req.tier === 'plus' || req.tier === 'pro';

  const coachingSpecZh = includeCoaching
    ? ', "coaching": { "strengths": [1-2条具体表达亮点], "improvements": [1-2条可执行提升建议], "topRewrite": "把玩家最关键一句改写得更有杀伤力的示范(<=90字)" }'
    : '';
  const coachingSpecEn = includeCoaching
    ? ', "coaching": { "strengths": [1-2 specific speaking strengths], "improvements": [1-2 concrete tips], "topRewrite": "a punchier rewrite of the player’s key line (<=140 chars)" }'
    : '';

  const system = isZh
    ? [
        '你是森林像素言灵肉鸽游戏《言灵之树 · VoxSpire》的局后战报评委。',
        '请根据玩家的战斗得分与发言内容价值，只输出合法 JSON，不要任何解释或 Markdown 代码块。',
        '严格 JSON 格式：',
        `{ "grade": "S"|"A"|"B"|"C", "comment": string(<=72字), "highlightIds": string[](最多3个), "contentValuationScore": 0..100, "dimensions": { "density": 0..100, "depth": 0..100, "coherence": 0..100, "wit": 0..100 }, "bonusReason": string(<=40字)${coachingSpecZh} }`,
        '要求：',
        '1. comment 温暖、幽默、有网感，结合本次表现或金句亮点，严禁超过 72 字。',
        '2. highlightIds 必须仅从传入的 wowHighlights 或 utterances 的 id 中挑选最出彩的 1-3 条。',
        '3. contentValuationScore 与四维公正评估本局发言整体含金量，bonusReason 简述加分理由。',
      ].join('\n')
    : [
        'You are the post-run judge & speaking coach for "VoxSpire: Tree of Words".',
        'Output ONLY valid raw JSON with NO prose and NO markdown fences.',
        `Strict JSON format: { "grade": "S"|"A"|"B"|"C", "comment": string(<=78 chars), "highlightIds": string[](max 3), "contentValuationScore": 0..100, "dimensions": { "density": 0..100, "depth": 0..100, "coherence": 0..100, "wit": 0..100 }, "bonusReason": string(<=48 chars)${coachingSpecEn} }`,
        'Rules:',
        '1. comment must be warm, punchy, witty, and strictly <= 78 chars.',
        '2. highlightIds must pick up to 3 standout IDs strictly from wowHighlights or utterances.',
        '3. contentValuationScore & 4 dimensions rate overall speech quality fairly; bonusReason briefly explains the content bonus.',
      ].join('\n');

  const user = JSON.stringify({
    mode: req.mode,
    locale: req.locale,
    tier: req.tier,
    heroId: req.heroId,
    topicTitle: req.topicTitle,
    victory: req.victory,
    maxFloor: req.maxFloor,
    realtimeScore: req.realtimeScore,
    kills: req.kills,
    defenseBreaks: req.defenseBreaks,
    wowCount: req.wowCount,
    avgNoveltyRatio: Number(req.avgNoveltyRatio.toFixed(2)),
    avgContentQuality: req.avgContentQuality,
    wowHighlights: req.wowHighlights.map((w) => ({
      id: w.id,
      wowType: w.wowType,
      quoteSnippet: w.quoteSnippet,
      score: w.score,
    })),
    utterances: req.utterances,
  });

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function sanitizeSummaryResponse(
  raw: z.infer<typeof SummaryV2ResponseSchema>,
  req: SummaryV2Request,
  fallback: SummaryV2ApiResponse
): SummaryV2ApiResponse {
  const validIds = new Set<string>([
    ...req.wowHighlights.map((w) => w.id),
    ...req.utterances.map((u) => u.id),
  ]);

  const filteredIds = Array.from(
    new Set(raw.highlightIds.filter((id) => validIds.has(id)))
  ).slice(0, 3);

  const comment =
    truncateAtWordBoundary(raw.comment, 80) || fallback.comment;
  const contentValuationScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(raw.contentValuationScore ?? fallback.contentValuationScore)
    )
  );
  const validUtteranceCount =
    req.validUtteranceCount > 0
      ? req.validUtteranceCount
      : req.utterances.length;

  const settlementBonusPoints = computeSettlementBonus({
    grade: raw.grade,
    contentValuationScore,
    validUtteranceCount,
  });

  const result: SummaryV2ApiResponse = {
    grade: raw.grade,
    comment,
    highlightIds: filteredIds.length > 0 ? filteredIds : fallback.highlightIds,
    contentValuationScore,
    dimensions: raw.dimensions ?? fallback.dimensions,
    bonusReason:
      truncateAtWordBoundary(raw.bonusReason, 48) || fallback.bonusReason,
    settlementBonusPoints,
  };

  if (req.tier === 'plus' || req.tier === 'pro') {
    result.coaching = raw.coaching ?? fallback.coaching;
  }

  return result;
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsedReq = SummaryV2RequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return Response.json(
      {
        ok: false,
        error: 'INVALID_REQUEST',
        issues: parsedReq.error.issues.slice(0, 5),
      },
      { status: 400 }
    );
  }

  const summaryReq = parsedReq.data;
  const fallback = computeFallbackSummary(summaryReq);
  const ip = getClientIp(req);

  if (hasConfiguredLlmProvider('creative')) {
    const rate = checkRateLimit('llm', ip, { isByok: false });
    if (rate.allowed) {
      const messages = buildSummaryPrompts(summaryReq);
      const routed = await routeLlmJson(
        'creative',
        messages,
        SummaryV2ResponseSchema,
        {
          timeoutMs: SUMMARY_TIMEOUT_MS,
          temperature: 0.6,
          maxTokens:
            summaryReq.tier === 'plus' || summaryReq.tier === 'pro' ? 420 : 260,
        }
      );
      if (routed.ok) {
        const data = sanitizeSummaryResponse(routed.data, summaryReq, fallback);
        return Response.json(
          { ok: true, source: 'llm' as const, data },
          { status: 200 }
        );
      }
    }
  }

  return Response.json(
    { ok: true, source: 'fallback' as const, data: fallback },
    { status: 200 }
  );
}
