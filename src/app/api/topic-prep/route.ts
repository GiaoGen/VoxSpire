import { callOpenAiJson, resolveAiCredentials } from '@/ai/AIProvider';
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
  const creds = resolveAiCredentials(req, 'smart');
  const ip = getClientIp(req);

  const canCallLlm = Boolean(creds.apiKey)
    ? checkRateLimit('llm', ip, { isByok: creds.isByok }).allowed
    : false;

  if (prepReq.mode === 'guardian') {
    let data: GuardianPrepResponse | null = null;
    let source: 'llm' | 'fallback' = 'fallback';

    if (canCallLlm) {
      try {
        const messages = buildTopicPrepPrompts(prepReq);
        data = await callOpenAiJson(messages, GuardianPrepResponseSchema, {
          apiKey: creds.apiKey,
          baseUrl: creds.baseUrl,
          model: creds.model,
          timeoutMs: GUARDIAN_TIMEOUT_MS,
          tier: 'smart',
        });
        source = 'llm';
      } catch {
        data = null;
        source = 'fallback';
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

  // mode === 'topic'
  let data: TopicPrepResponse | null = null;
  let source: 'llm' | 'fallback' = 'fallback';

  if (canCallLlm) {
    try {
      const messages = buildTopicPrepPrompts(prepReq);
      data = await callOpenAiJson(messages, TopicPrepResponseSchema, {
        apiKey: creds.apiKey,
        baseUrl: creds.baseUrl,
        model: creds.model,
        timeoutMs: TOPIC_TIMEOUT_MS,
        tier: 'smart',
      });
      source = 'llm';
    } catch {
      data = null;
      source = 'fallback';
    }
  }

  if (!data) {
    data = getFallbackTopicPrep(prepReq.topic, prepReq.language);
    source = 'fallback';
  }

  return Response.json({ ok: true, source, data }, { status: 200 });
}
