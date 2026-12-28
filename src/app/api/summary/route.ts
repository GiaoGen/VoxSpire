import { callOpenAiJson, resolveAiCredentials } from '@/ai/AIProvider';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  SummaryRequestSchema,
  SummaryResponseSchema,
  type SummaryRequest,
} from '@/ai/schemas';
import { evaluateRunContentSummary } from '@/combat-math/contentValue';
import { computeSettlementBonus } from '@/config/progression';
import type { SummaryApiResponse } from '@/game/core/types';

export const runtime = 'nodejs';

const SUMMARY_TIMEOUT_MS = 5000;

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

/**
 * Deterministic V1.1 weighted fallback scorer & post-run content valuation
 * when no API key is configured or when the upstream LLM request times out / fails.
 */
function computeFallbackSummary(req: SummaryRequest): SummaryApiResponse {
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
      ? Math.round(localContent.contentValuationScore * 0.65 + req.avgContentQuality * 0.35)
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
    req.validUtteranceCount > 0 ? req.validUtteranceCount : req.utterances.length;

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

  return {
    grade,
    comment: comment.slice(0, 80),
    highlightIds: pickFallbackHighlightIds(req),
    contentValuationScore: combinedValuation,
    dimensions: localContent.dimensions,
    bonusReason: localContent.bonusReason,
    settlementBonusPoints,
  };
}

function buildSummaryPrompts(
  req: SummaryRequest
): Array<{ role: 'system' | 'user'; content: string }> {
  const isZh = req.locale === 'zh-CN';

  const system = isZh
    ? [
        '你是森林像素言灵肉鸽游戏《言灵之树 · VoxSpire》的局后战报评委。',
        '请根据玩家的战斗得分与发言内容价值，只输出合法 JSON，不要任何解释或 Markdown 代码块。',
        '严格 JSON 格式：',
        '{ "grade": "S"|"A"|"B"|"C", "comment": string(<=72字), "highlightIds": string[](最多3个), "contentValuationScore": 0..100, "dimensions": { "density": 0..100, "depth": 0..100, "coherence": 0..100, "wit": 0..100 }, "bonusReason": string(<=40字) }',
        '要求：',
        '1. comment 温暖、幽默、有鼓励感，结合本次表现或金句亮点，严禁超过 72 字。',
        '2. highlightIds 必须仅从传入的 wowHighlights 或 utterances 的 id 中挑选最出彩的 1-3 条。',
        '3. contentValuationScore 与四维（density/depth/coherence/wit）公正评估本局发言整体含金量，bonusReason 简述加分理由。',
      ].join('\n')
    : [
        'You are the post-run judge for the pixel voice roguelite "VoxSpire: Tree of Words".',
        'Output ONLY valid raw JSON with NO prose and NO markdown fences.',
        'Strict JSON format: { "grade": "S"|"A"|"B"|"C", "comment": string(<=78 chars), "highlightIds": string[](max 3), "contentValuationScore": 0..100, "dimensions": { "density": 0..100, "depth": 0..100, "coherence": 0..100, "wit": 0..100 }, "bonusReason": string(<=48 chars) }',
        'Rules:',
        '1. comment must be warm, witty, and highlight the run performance, strictly <= 78 chars.',
        '2. highlightIds must pick up to 3 standout IDs strictly from wowHighlights or utterances.',
        '3. contentValuationScore & 4 dimensions rate overall speech quality fairly; bonusReason briefly explains the content bonus.',
      ].join('\n');

  const user = JSON.stringify({
    mode: req.mode,
    locale: req.locale,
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
  raw: {
    grade: 'S' | 'A' | 'B' | 'C';
    comment: string;
    highlightIds: string[];
    contentValuationScore: number;
    dimensions?: {
      density: number;
      depth: number;
      coherence: number;
      wit: number;
    };
    bonusReason: string;
  },
  req: SummaryRequest,
  fallback: SummaryApiResponse
): SummaryApiResponse {
  const validIds = new Set<string>([
    ...req.wowHighlights.map((w) => w.id),
    ...req.utterances.map((u) => u.id),
  ]);

  const filteredIds = Array.from(
    new Set(raw.highlightIds.filter((id) => validIds.has(id)))
  ).slice(0, 3);

  const comment = raw.comment.trim().slice(0, 80) || fallback.comment;
  const contentValuationScore = Math.max(
    0,
    Math.min(100, Math.round(raw.contentValuationScore ?? fallback.contentValuationScore))
  );
  const validUtteranceCount =
    req.validUtteranceCount > 0 ? req.validUtteranceCount : req.utterances.length;

  const settlementBonusPoints = computeSettlementBonus({
    grade: raw.grade,
    contentValuationScore,
    validUtteranceCount,
  });

  return {
    grade: raw.grade,
    comment,
    highlightIds:
      filteredIds.length > 0 ? filteredIds : fallback.highlightIds,
    contentValuationScore,
    dimensions: raw.dimensions ?? fallback.dimensions,
    bonusReason: raw.bonusReason.trim().slice(0, 48) || fallback.bonusReason,
    settlementBonusPoints,
  };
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

  const parsedReq = SummaryRequestSchema.safeParse(body);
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
  const creds = resolveAiCredentials(req, 'smart');
  const ip = getClientIp(req);

  if (creds.apiKey) {
    const rate = checkRateLimit('llm', ip, { isByok: creds.isByok });
    if (rate.allowed) {
      try {
        const messages = buildSummaryPrompts(summaryReq);
        const llmData = await callOpenAiJson(messages, SummaryResponseSchema, {
          apiKey: creds.apiKey,
          baseUrl: creds.baseUrl,
          model: creds.model,
          timeoutMs: SUMMARY_TIMEOUT_MS,
          tier: 'smart',
        });
        const data = sanitizeSummaryResponse(llmData, summaryReq, fallback);
        return Response.json(
          { ok: true, source: 'llm' as const, data },
          { status: 200 }
        );
      } catch {
        // Fall through to deterministic local fallback
      }
    }
  }

  return Response.json(
    { ok: true, source: 'fallback' as const, data: fallback },
    { status: 200 }
  );
}
