import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildAdhdJudgePrompts,
  truncateAtWordBoundary,
} from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  evaluateAdhdFallback,
  type AdhdJudgeDecision,
} from '@/combat-math/adhdScoring';
import { hasConfiguredLlmProvider, routeLlmJson } from '@/server/llmRouter';

export const runtime = 'nodejs';

const AdhdJudgeRequestSchema = z.object({
  seedWord: z.string().trim().min(1).max(60),
  chain: z.array(z.string().trim().min(1).max(40)).max(40).default([]),
  domainsVisited: z.array(z.string().trim().min(1).max(30)).max(30).default([]),
  pendingRejectedTarget: z.string().trim().max(40).nullable().optional(),
  recentUtterances: z.array(z.string().trim().min(1).max(280)).min(1).max(6),
  language: z.enum(['zh-CN', 'en-US']).optional(),
  locale: z.enum(['zh-CN', 'en-US']).optional(),
});

const LlmAdhdJudgeSchema = z.object({
  verdict: z.enum(['valid_jump', 'logic_break', 'orbit_stay', 'comeback']),
  newNode: z.string().trim().max(32).nullable(),
  domain: z.string().trim().min(1).max(24),
  logicScore: z.number().min(0).max(100),
  driftFromSeed: z.number().min(0).max(100),
  stepNovelty: z.number().min(0).max(100),
  bridgeSummary: z.string().trim().min(1).max(100),
  rejectedTarget: z.string().trim().max(32).nullable().optional(),
});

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
  } = parsed.data;
  const language: 'zh-CN' | 'en-US' =
    parsed.data.language ?? parsed.data.locale ?? 'en-US';

  const fallbackDecision = evaluateAdhdFallback({
    seedWord,
    chain: chain.length > 0 ? chain : [seedWord],
    domainsVisited,
    pendingRejectedTarget: pendingRejectedTarget ?? null,
    recentUtterances,
    locale: language,
  });

  if (!hasConfiguredLlmProvider('fast')) {
    return NextResponse.json({
      ok: true,
      source: 'fallback',
      data: fallbackDecision,
    });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit('llm', ip, { isByok: false });
  if (!rl.allowed) {
    return NextResponse.json({
      ok: true,
      source: 'fallback',
      data: fallbackDecision,
    });
  }

  const messages = buildAdhdJudgePrompts({
    seedWord,
    chain: chain.length > 0 ? chain : [seedWord],
    domainsVisited,
    pendingRejectedTarget: pendingRejectedTarget ?? null,
    recentUtterances,
    language,
  });

  const routed = await routeLlmJson('fast', messages, LlmAdhdJudgeSchema, {
    timeoutMs: 4000,
    temperature: 0.25,
    maxTokens: 240,
  });

  if (routed.ok) {
    const d = routed.data;
    const enforcedVerdict =
      d.verdict === 'valid_jump' && d.logicScore < 52
        ? 'logic_break'
        : d.verdict;
    const isNewDomain =
      (enforcedVerdict === 'valid_jump' || enforcedVerdict === 'comeback') &&
      !domainsVisited.includes(d.domain);
    const maxSummary = language === 'en-US' ? 65 : 32;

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
      bridgeSummary: truncateAtWordBoundary(d.bridgeSummary, maxSummary),
      rejectedTarget:
        enforcedVerdict === 'logic_break'
          ? d.rejectedTarget || d.newNode || fallbackDecision.rejectedTarget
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

  return NextResponse.json({
    ok: true,
    source: 'fallback',
    data: fallbackDecision,
  });
}
