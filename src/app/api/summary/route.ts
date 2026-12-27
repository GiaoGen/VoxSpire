import { callOpenAiJson, resolveAiCredentials } from '@/ai/AIProvider';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  SummaryRequestSchema,
  SummaryResponseSchema,
  type SummaryRequest,
} from '@/ai/schemas';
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
 * Deterministic v3 §8.3 weighted fallback scorer when no API key is configured
 * or when the upstream LLM request times out / fails.
 */
function computeFallbackSummary(
  req: SummaryRequest
): SummaryApiResponse {
  const score =
    req.kills * 0.5 +
    req.avgNoveltyRatio * 40 +
    req.wowCount * 12 +
    req.defenseBreaks * 6 +
    req.maxFloor * 8 +
    (req.mode === 'topic' && req.victory ? 20 : 0);

  const grade: SummaryApiResponse['grade'] =
    score >= 95 ? 'S' : score >= 65 ? 'A' : score >= 38 ? 'B' : 'C';

  const alt = Math.max(0, Math.round(req.altitudeMeters));
  const isZh = req.locale === 'zh-CN';

  let comment: string;
  if (isZh) {
    switch (grade) {
      case 'S':
        comment = `S 级直冲 ${alt}m 云端！字字珠玑，连杠精枭王都甘拜下风。`;
        break;
      case 'A':
        comment = `A 级登临 ${alt}m 高空！表达犀利流畅，整片森林都被说服。`;
        break;
      case 'B':
        comment = `B 级攀登至 ${alt}m！节奏稳健有章法，再抛个类比就能破云。`;
        break;
      default:
        comment = `C 级抵达 ${alt}m 树影间！开口就是胜利，下局继续火力全开。`;
        break;
    }
  } else {
    switch (grade) {
      case 'S':
        comment = `S-rank at ${alt}m! Razor-sharp wit swept the whole canopy.`;
        break;
      case 'A':
        comment = `A-rank at ${alt}m! Crisp ideas won the whole forest over.`;
        break;
      case 'B':
        comment = `B-rank at ${alt}m! Solid flow—drop a bold analogy next.`;
        break;
      default:
        comment = `C-rank at ${alt}m! Great warm-up—keep those words flying.`;
        break;
    }
  }

  return {
    grade,
    comment: comment.slice(0, 60),
    highlightIds: pickFallbackHighlightIds(req),
  };
}

function buildSummaryPrompts(
  req: SummaryRequest
): Array<{ role: 'system' | 'user'; content: string }> {
  const isZh = req.locale === 'zh-CN';

  const system = isZh
    ? [
        '你是森林像素言灵肉鸽游戏《言灵之树 · VoxSpire》的局后战报评委。',
        '请根据玩家的攀登数据与发言内容，只输出合法 JSON，不要任何解释或 Markdown 代码块。',
        '严格 JSON 格式：{ "grade": "S"|"A"|"B"|"C", "comment": string(<=60字), "highlightIds": string[](最多3个) }',
        '要求：',
        '1. comment 温暖、幽默、有鼓励感，结合本次攀登高度或亮点，严禁超过 60 字。',
        '2. highlightIds 必须仅从传入的 wowHighlights 或 utterances 的 id 中挑选最出彩的 1-3 条。',
      ].join('\n')
    : [
        'You are the post-run judge for the pixel voice roguelite "VoxSpire: Tree of Words".',
        'Output ONLY valid raw JSON with NO prose and NO markdown fences.',
        'Strict JSON format: { "grade": "S"|"A"|"B"|"C", "comment": string(<=60 chars), "highlightIds": string[](max 3) }',
        'Rules:',
        '1. comment must be warm, witty, and reference the climb altitude or wit, strictly <= 60 characters.',
        '2. highlightIds must pick up to 3 standout IDs strictly from wowHighlights or utterances.',
      ].join('\n');

  const user = JSON.stringify({
    mode: req.mode,
    locale: req.locale,
    heroId: req.heroId,
    victory: req.victory,
    maxFloor: req.maxFloor,
    altitudeMeters: req.altitudeMeters,
    kills: req.kills,
    defenseBreaks: req.defenseBreaks,
    wowCount: req.wowCount,
    avgNoveltyRatio: Number(req.avgNoveltyRatio.toFixed(2)),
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
  raw: SummaryApiResponse,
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

  const comment = raw.comment.trim().slice(0, 60) || fallback.comment;

  return {
    grade: raw.grade,
    comment,
    highlightIds:
      filteredIds.length > 0 ? filteredIds : fallback.highlightIds,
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
