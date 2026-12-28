import { callOpenAiJson, resolveAiCredentials } from '@/ai/AIProvider';
import {
  buildFallbackStrawman,
  pickFallbackRebuttal,
} from '@/ai/fallbacks';
import { buildAnalyzePrompts } from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  type AnalyzeRequest,
  type AnalyzeResponse,
} from '@/ai/schemas';
import { evaluateLocalContentValue } from '@/combat-math/contentValue';
import { matchesCounterKeywords } from '@/combat-math/keywordMatch';
import { evaluateLocalWow } from '@/combat-math/localWow';

export const runtime = 'nodejs';

const ANALYZE_TIMEOUT_MS = 6000;

function postProcessAnalyzeResponse(
  raw: AnalyzeResponse,
  req: AnalyzeRequest
): AnalyzeResponse {
  const wow = { ...raw.wow };

  if (req.wowOnCooldown) {
    wow.triggered = false;
    wow.utteranceId = '';
    wow.wowType = 'NONE';
    wow.score = 0;
    wow.quoteSnippet = '';
    wow.comment = '';
  } else if (!wow.triggered || wow.score < 3 || wow.wowType === 'NONE') {
    wow.triggered = false;
    wow.utteranceId = '';
    wow.wowType = 'NONE';
    wow.score = 0;
    wow.quoteSnippet = '';
    wow.comment = '';
  } else {
    const matchedUtterance =
      req.recentUtterances.find((u) => u.id === wow.utteranceId) ??
      req.recentUtterances[req.recentUtterances.length - 1];
    wow.utteranceId = matchedUtterance.id;

    const trimmedSnippet = wow.quoteSnippet.trim();
    if (!trimmedSnippet || !matchedUtterance.text.includes(trimmedSnippet)) {
      wow.quoteSnippet = matchedUtterance.text.trim().slice(0, 12);
    } else if (trimmedSnippet.length > 24) {
      wow.quoteSnippet = trimmedSnippet.slice(0, 24);
    } else {
      wow.quoteSnippet = trimmedSnippet;
    }
  }

  const validTargetIds = new Set(req.activeBubbles.map((b) => b.id));
  if (req.bossQuestion) {
    validTargetIds.add('boss');
  }
  const countersTargets = Array.from(
    new Set(raw.countersTargets.filter((id) => validTargetIds.has(id)))
  );

  // Sanitize contentEval (or compute local fallback if LLM omitted it)
  const mode = req.mode === 'topic' ? 'topic' : 'free';
  const localContentEval = evaluateLocalContentValue(req.recentUtterances, {
    locale: req.language,
    mode,
    topic: req.topic,
  });

  const rawEval = raw.contentEval;
  let contentEval = localContentEval;
  if (rawEval) {
    const densityScore = Math.max(0, Math.min(25, Math.round(rawEval.densityScore)));
    const depthScore = Math.max(0, Math.min(35, Math.round(rawEval.depthScore)));
    const originalityScore = Math.max(0, Math.min(20, Math.round(rawEval.originalityScore)));
    const relevanceScore = Math.max(0, Math.min(20, Math.round(rawEval.relevanceScore)));
    const sum = densityScore + depthScore + originalityScore + relevanceScore;
    const totalQuality =
      sum > 0
        ? Math.max(0, Math.min(100, sum))
        : Math.max(0, Math.min(100, Math.round(rawEval.totalQuality)));
    contentEval = {
      densityScore,
      depthScore,
      originalityScore,
      relevanceScore,
      totalQuality,
      highlightTag:
        totalQuality >= 35
          ? (rawEval.highlightTag.trim().slice(0, 16) || localContentEval.highlightTag)
          : '',
    };
  }

  return {
    wow,
    rebuttal: raw.rebuttal,
    strawman: req.needStrawman ? raw.strawman : null,
    countersTargets,
    contentEval,
  };
}

function buildLocalFallbackAnalyze(req: AnalyzeRequest): AnalyzeResponse {
  const latest = req.recentUtterances[req.recentUtterances.length - 1];

  // 1. Evaluate Wow across recent utterances if not on cooldown
  let bestWow: AnalyzeResponse['wow'] = {
    triggered: false,
    utteranceId: '',
    wowType: 'NONE',
    score: 0,
    quoteSnippet: '',
    comment: '',
  };

  if (!req.wowOnCooldown) {
    for (const utt of req.recentUtterances) {
      const local = evaluateLocalWow(utt.text, req.language, {
        forceDeterministic: true,
      });
      if (local.triggered && local.score >= bestWow.score) {
        bestWow = {
          triggered: true,
          utteranceId: utt.id,
          wowType: local.wowType,
          score: local.score,
          quoteSnippet: local.quoteSnippet,
          comment: local.comment,
        };
      }
    }
  }

  // 2. Match active bubbles via keywordMatch
  const countersTargets: string[] = [];
  for (const bubble of req.activeBubbles) {
    const keywords = bubble.counterKeywords ?? [];
    if (keywords.length === 0) continue;
    const hit = req.recentUtterances.some(
      (u) => matchesCounterKeywords(u.text, keywords, req.language).matched
    );
    if (hit) {
      countersTargets.push(bubble.id);
    }
  }

  // 3. Pick contextual fallback rebuttal
  const excludeTexts = req.activeBubbles.map((b) => b.text);
  const picked = pickFallbackRebuttal(req.language, latest.text, excludeTexts);
  const rebuttal: AnalyzeResponse['rebuttal'] = {
    text: picked.text,
    tone: picked.tone,
    counterKeywords: [...picked.counterKeywords],
  };

  // 4. Optional strawman when requested
  const strawman = req.needStrawman
    ? buildFallbackStrawman(req.language, latest.text)
    : null;

  // 5. Offline deterministic content valuation (0..100)
  const contentEval = evaluateLocalContentValue(req.recentUtterances, {
    locale: req.language,
    mode: req.mode === 'topic' ? 'topic' : 'free',
    topic: req.topic,
  });

  return {
    wow: bestWow,
    rebuttal,
    strawman,
    countersTargets,
    contentEval,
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

  const parsedReq = AnalyzeRequestSchema.safeParse(body);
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

  const analyzeReq = parsedReq.data;
  const creds = resolveAiCredentials(req, 'fast');
  const ip = getClientIp(req);

  let source: 'llm' | 'fallback' = 'fallback';
  let rawResult: AnalyzeResponse | null = null;

  if (creds.apiKey) {
    const rate = checkRateLimit('llm', ip, { isByok: creds.isByok });
    if (rate.allowed) {
      try {
        const messages = buildAnalyzePrompts(analyzeReq);
        rawResult = await callOpenAiJson(messages, AnalyzeResponseSchema, {
          apiKey: creds.apiKey,
          baseUrl: creds.baseUrl,
          model: creds.model,
          timeoutMs: ANALYZE_TIMEOUT_MS,
          tier: 'fast',
        });
        source = 'llm';
      } catch {
        rawResult = null;
        source = 'fallback';
      }
    }
  }

  if (!rawResult) {
    rawResult = buildLocalFallbackAnalyze(analyzeReq);
    source = 'fallback';
  }

  const data = postProcessAnalyzeResponse(rawResult, analyzeReq);

  return Response.json(
    {
      ok: true,
      source,
      data,
    },
    { status: 200 }
  );
}
