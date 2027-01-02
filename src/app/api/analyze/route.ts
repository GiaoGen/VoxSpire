import { z } from 'zod';
import {
  buildFallbackStrawman,
  pickFallbackRebuttal,
} from '@/ai/fallbacks';
import {
  buildAnalyzePrompts,
  truncateAtWordBoundary,
  type AdhdContext,
  type MergedAdhdDecision,
} from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  AnalyzeRequestSchema,
  ContentEvalSchema,
  WowTypeOrNoneSchema,
  type AnalyzeResponse,
} from '@/ai/schemas';
import { evaluateAdhdFallback } from '@/combat-math/adhdScoring';
import { evaluateLocalContentValue } from '@/combat-math/contentValue';
import { matchesCounterKeywords } from '@/combat-math/keywordMatch';
import { evaluateLocalWow } from '@/combat-math/localWow';
import { hasConfiguredLlmProvider, routeLlmJson } from '@/server/llmRouter';

export const runtime = 'nodejs';

const ANALYZE_TIMEOUT_MS = 5500;

const AdhdContextSchema = z.object({
  seedWord: z.string().trim().min(1).max(60),
  currentNode: z.string().trim().min(1).max(60),
  visitedNodes: z.array(z.string().max(60)).max(60).default([]),
  recentChain: z.array(z.string().max(60)).max(40).default([]),
  round: z.number().int().min(0).max(999).default(1),
  domainsVisited: z.array(z.string().max(40)).max(30).optional(),
  pendingRejectedTarget: z.string().max(40).nullable().optional(),
});

const AnalyzeV2RequestSchema = AnalyzeRequestSchema.extend({
  adhdContext: AdhdContextSchema.nullable().optional(),
});

type AnalyzeV2Request = z.infer<typeof AnalyzeV2RequestSchema>;

const MergedAdhdDecisionSchema = z.object({
  verdict: z.enum([
    'logical_leap',
    'minor_step',
    'same_topic',
    'nonsense_jump',
  ]),
  nextNode: z.string().max(40).nullable().default(null),
  bridgeReason: z.string().max(120).default(''),
  distanceDelta: z.number().min(0).max(50).default(0),
  scoreBonus: z.number().int().min(0).max(5000).default(0),
  tag: z.string().max(32).default(''),
  rebuttal: z.string().max(80).default(''),
  domain: z.string().max(30).optional(),
  logicScore: z.number().min(0).max(100).optional(),
  driftFromSeed: z.number().min(0).max(100).optional(),
});

const AnalyzeV2ResponseSchema = z.object({
  wow: z.object({
    triggered: z.boolean(),
    utteranceId: z.string().default(''),
    wowType: WowTypeOrNoneSchema.default('NONE'),
    score: z.number().int().min(0).max(5).default(0),
    quoteSnippet: z.string().max(64).default(''),
    comment: z.string().max(80).default(''),
  }),
  rebuttal: z
    .object({
      text: z.string().min(1).max(100),
      tone: z.enum(['sassy', 'curious', 'logic']).default('sassy'),
      counterKeywords: z.array(z.string().min(1).max(20)).min(3).max(6),
    })
    .nullable()
    .default(null),
  strawman: z
    .object({
      text: z.string().min(1).max(100),
      counterKeywords: z.array(z.string().min(1).max(20)).min(3).max(6),
    })
    .nullable()
    .default(null),
  countersTargets: z.array(z.string()).default([]),
  contentEval: ContentEvalSchema.optional(),
  adhdDecision: MergedAdhdDecisionSchema.nullable().optional(),
});

type AnalyzeV2Response = AnalyzeResponse & {
  adhdDecision?: MergedAdhdDecision | null;
};

function buildFallbackAdhdDecision(
  req: AnalyzeV2Request,
  adhdContext: AdhdContext
): MergedAdhdDecision {
  const chain =
    adhdContext.recentChain.length > 0
      ? adhdContext.recentChain
      : [adhdContext.seedWord, adhdContext.currentNode].filter(Boolean);
  const local = evaluateAdhdFallback({
    seedWord: adhdContext.seedWord,
    chain,
    domainsVisited: adhdContext.domainsVisited ?? [],
    pendingRejectedTarget: adhdContext.pendingRejectedTarget ?? null,
    recentUtterances: req.recentUtterances.map((u) => u.text),
    locale: req.language,
  });

  const isEn = req.language === 'en-US';
  const maxRebuttal = isEn ? 65 : 32;

  if (local.verdict === 'logic_break') {
    return {
      verdict: 'nonsense_jump',
      nextNode: local.rejectedTarget ?? null,
      bridgeReason: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
      distanceDelta: 0,
      scoreBonus: 0,
      tag: isEn ? 'Logic Snap' : '逻辑断链',
      rebuttal: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
      domain: local.domain,
      logicScore: local.logicScore,
      driftFromSeed: local.driftFromSeed,
    };
  }

  if (local.verdict === 'orbit_stay' || !local.newNode) {
    return {
      verdict: 'same_topic',
      nextNode: null,
      bridgeReason: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
      distanceDelta: 0,
      scoreBonus: 0,
      tag: isEn ? 'Orbiting' : '原地打转',
      rebuttal: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
      domain: local.domain,
      logicScore: local.logicScore,
      driftFromSeed: local.driftFromSeed,
    };
  }

  const isBigLeap = local.isNewDomain || local.logicScore >= 80;
  return {
    verdict: isBigLeap ? 'logical_leap' : 'minor_step',
    nextNode: local.newNode,
    bridgeReason: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
    distanceDelta: isBigLeap ? 18 : 10,
    scoreBonus: isBigLeap ? 320 : 140,
    tag: isBigLeap
      ? isEn
        ? 'Logical Leap'
        : '高分跨界'
      : isEn
        ? 'Smooth Step'
        : '顺滑延伸',
    rebuttal: truncateAtWordBoundary(local.bridgeSummary, maxRebuttal),
    domain: local.domain,
    logicScore: local.logicScore,
    driftFromSeed: local.driftFromSeed,
  };
}

function postProcessAnalyzeResponse(
  raw: AnalyzeV2Response,
  req: AnalyzeV2Request
): AnalyzeV2Response {
  const isEn = req.language === 'en-US';
  const maxQuoteChars = isEn ? 48 : 24;
  const maxRebuttalChars = isEn ? 65 : 32;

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
      wow.quoteSnippet = truncateAtWordBoundary(
        matchedUtterance.text.trim(),
        maxQuoteChars
      );
    } else {
      wow.quoteSnippet = truncateAtWordBoundary(trimmedSnippet, maxQuoteChars);
    }
  }

  const validTargetIds = new Set(req.activeBubbles.map((b) => b.id));
  if (req.bossQuestion) {
    validTargetIds.add('boss');
  }
  const countersTargets = Array.from(
    new Set(raw.countersTargets.filter((id) => validTargetIds.has(id)))
  );

  // Sanitize rebuttal & strawman lengths at word boundaries
  const rebuttal = raw.rebuttal
    ? {
        ...raw.rebuttal,
        text: truncateAtWordBoundary(raw.rebuttal.text, maxRebuttalChars),
      }
    : null;

  const strawman =
    req.needStrawman && raw.strawman
      ? {
          ...raw.strawman,
          text: truncateAtWordBoundary(raw.strawman.text, maxRebuttalChars),
        }
      : null;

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
    const densityScore = Math.max(
      0,
      Math.min(25, Math.round(rawEval.densityScore))
    );
    const depthScore = Math.max(
      0,
      Math.min(35, Math.round(rawEval.depthScore))
    );
    const originalityScore = Math.max(
      0,
      Math.min(20, Math.round(rawEval.originalityScore))
    );
    const relevanceScore = Math.max(
      0,
      Math.min(20, Math.round(rawEval.relevanceScore))
    );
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
          ? rawEval.highlightTag.trim().slice(0, 16) ||
            localContentEval.highlightTag
          : '',
    };
  }

  let adhdDecision: MergedAdhdDecision | undefined;
  if (req.adhdContext) {
    const rawAdhd =
      raw.adhdDecision ?? buildFallbackAdhdDecision(req, req.adhdContext);
    adhdDecision = {
      ...rawAdhd,
      nextNode: rawAdhd.nextNode
        ? truncateAtWordBoundary(rawAdhd.nextNode, isEn ? 32 : 12)
        : null,
      bridgeReason: truncateAtWordBoundary(
        rawAdhd.bridgeReason,
        maxRebuttalChars
      ),
      rebuttal: truncateAtWordBoundary(rawAdhd.rebuttal, maxRebuttalChars),
      distanceDelta: Math.max(0, Math.min(50, Math.round(rawAdhd.distanceDelta))),
      scoreBonus: Math.max(0, Math.min(5000, Math.round(rawAdhd.scoreBonus))),
      tag: truncateAtWordBoundary(rawAdhd.tag, isEn ? 24 : 12),
    };
  }

  const out: AnalyzeV2Response = {
    wow,
    rebuttal,
    strawman,
    countersTargets,
    contentEval,
  };
  if (adhdDecision) {
    out.adhdDecision = adhdDecision;
  }
  return out;
}

function buildLocalFallbackAnalyze(req: AnalyzeV2Request): AnalyzeV2Response {
  const latest = req.recentUtterances[req.recentUtterances.length - 1];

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

  const excludeTexts = req.activeBubbles.map((b) => b.text);
  const picked = pickFallbackRebuttal(req.language, latest.text, excludeTexts);
  const rebuttal: AnalyzeResponse['rebuttal'] = {
    text: picked.text,
    tone: picked.tone,
    counterKeywords: [...picked.counterKeywords],
  };

  const strawman = req.needStrawman
    ? buildFallbackStrawman(req.language, latest.text)
    : null;

  const contentEval = evaluateLocalContentValue(req.recentUtterances, {
    locale: req.language,
    mode: req.mode === 'topic' ? 'topic' : 'free',
    topic: req.topic,
  });

  const out: AnalyzeV2Response = {
    wow: bestWow,
    rebuttal,
    strawman,
    countersTargets,
    contentEval,
  };

  if (req.adhdContext) {
    out.adhdDecision = buildFallbackAdhdDecision(req, req.adhdContext);
  }

  return out;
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

  const parsedReq = AnalyzeV2RequestSchema.safeParse(body);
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
  const ip = getClientIp(req);

  let source: 'llm' | 'fallback' = 'fallback';
  let rawResult: AnalyzeV2Response | null = null;

  // Strictly server-managed routing (zero BYOK headers read)
  if (hasConfiguredLlmProvider('fast')) {
    const rate = checkRateLimit('llm', ip, { isByok: false });
    if (rate.allowed) {
      const messages = buildAnalyzePrompts(analyzeReq);
      const routed = await routeLlmJson(
        'fast',
        messages,
        AnalyzeV2ResponseSchema,
        {
          timeoutMs: ANALYZE_TIMEOUT_MS,
          temperature: 0.3,
          maxTokens: analyzeReq.adhdContext ? 420 : 320,
        }
      );
      if (routed.ok) {
        rawResult = routed.data;
        source = 'llm';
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
