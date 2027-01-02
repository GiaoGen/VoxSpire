import {
  getFallbackGuardianQuestion,
  getFallbackTopicPrep,
} from '@/ai/fallbacks';
import { buildTopicPrepPrompts } from '@/ai/prompts';
import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  GuardianPrepResponseSchema,
  TopicPrepRequestSchema,
  TopicPrepResponseSchema,
  type GuardianPrepResponse,
  type TopicPrepResponse,
} from '@/ai/schemas';
import {
  getPrebakedTopicPrep,
  TOPIC_PREP_CACHE_CONTROL,
} from '@/config/topicPrepCache';
import { hasConfiguredLlmProvider, routeLlmJson } from '@/server/llmRouter';

export const runtime = 'nodejs';

const TOPIC_TIMEOUT_MS = 4000;
const GUARDIAN_TIMEOUT_MS = 3000;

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

  const parsedReq = TopicPrepRequestSchema.safeParse(body);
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

  const prepReq = parsedReq.data;

  // Official topic pre-baked cache: $0 / 0ms, zero LLM fetch, 24h CDN Cache-Control
  if (prepReq.mode === 'topic') {
    const cached = getPrebakedTopicPrep(prepReq.topic, prepReq.language);
    if (cached) {
      return Response.json(
        {
          ok: true,
          source: 'cache' as const,
          variantIndex: cached.variantIndex,
          data: cached.data,
        },
        {
          status: 200,
          headers: {
            'Cache-Control': TOPIC_PREP_CACHE_CONTROL,
          },
        }
      );
    }
  }

  const ip = getClientIp(req);
  const canCallLlm = hasConfiguredLlmProvider('fast')
    ? checkRateLimit('llm', ip, { isByok: false }).allowed
    : false;

  if (prepReq.mode === 'guardian') {
    let data: GuardianPrepResponse | null = null;
    let source: 'llm' | 'fallback' = 'fallback';

    if (canCallLlm) {
      const messages = buildTopicPrepPrompts(prepReq);
      const routed = await routeLlmJson(
        'fast',
        messages,
        GuardianPrepResponseSchema,
        {
          timeoutMs: GUARDIAN_TIMEOUT_MS,
          temperature: 0.45,
          maxTokens: 160,
        }
      );
      if (routed.ok) {
        data = routed.data;
        source = 'llm';
      }
    }

    if (!data) {
      data = getFallbackGuardianQuestion(
        prepReq.language,
        prepReq.playerUtterances
      );
      source = 'fallback';
    }

    return Response.json({ ok: true, source, data }, { status: 200 });
  }

  // mode === 'topic' (custom user topic or non-cached locale combo)
  let data: TopicPrepResponse | null = null;
  let source: 'llm' | 'fallback' = 'fallback';

  if (canCallLlm) {
    const messages = buildTopicPrepPrompts(prepReq);
    const routed = await routeLlmJson(
      'fast',
      messages,
      TopicPrepResponseSchema,
      {
        timeoutMs: TOPIC_TIMEOUT_MS,
        temperature: 0.5,
        maxTokens: 600,
      }
    );
    if (routed.ok) {
      data = routed.data;
      source = 'llm';
    }
  }

  if (!data) {
    data = getFallbackTopicPrep(prepReq.topic, prepReq.language);
    source = 'fallback';
  }

  return Response.json({ ok: true, source, data }, { status: 200 });
}
