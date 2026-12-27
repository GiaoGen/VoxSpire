import type { z } from 'zod';

export interface AiCallOptions {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs: number;
  tier: 'fast' | 'smart';
}

export interface ResolvedAiCredentials {
  apiKey: string;
  baseUrl: string;
  model: string;
  isByok: boolean;
}

const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1';
const DEFAULT_FAST_MODEL = 'Qwen/Qwen2.5-14B-Instruct';
const DEFAULT_SMART_MODEL = 'deepseek-ai/DeepSeek-V3';

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolves AI API credentials from BYOK request headers first, then environment
 * variables. Never logs or returns secrets to logs.
 */
export function resolveAiCredentials(
  req: Request,
  tier: 'fast' | 'smart'
): ResolvedAiCredentials {
  const byokKey = req.headers.get('x-ai-api-key')?.trim() ?? '';
  const byokBaseUrl = req.headers.get('x-ai-base-url')?.trim() ?? '';
  const byokFastModel = req.headers.get('x-llm-model-fast')?.trim() ?? '';
  const byokSmartModel = req.headers.get('x-llm-model-smart')?.trim() ?? '';

  const apiKey = byokKey || process.env.SILICONFLOW_API_KEY?.trim() || '';
  const rawBaseUrl =
    byokBaseUrl ||
    process.env.SILICONFLOW_BASE_URL?.trim() ||
    DEFAULT_BASE_URL;
  const baseUrl = rawBaseUrl.replace(/\/+$/, '');

  const model =
    tier === 'fast'
      ? byokFastModel ||
        process.env.LLM_MODEL_FAST?.trim() ||
        DEFAULT_FAST_MODEL
      : byokSmartModel ||
        process.env.LLM_MODEL_SMART?.trim() ||
        DEFAULT_SMART_MODEL;

  return {
    apiKey,
    baseUrl,
    model,
    isByok: Boolean(byokKey),
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Calls an OpenAI-compatible `/chat/completions` endpoint expecting JSON output,
 * strips markdown code fences, parses JSON, and validates with the given Zod schema.
 */
export async function callOpenAiJson<T>(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  schema: z.ZodType<T>,
  opts: AiCallOptions
): Promise<T> {
  const apiKey = opts.apiKey?.trim() || process.env.SILICONFLOW_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('AI_API_KEY_MISSING');
  }

  const baseUrl = (
    opts.baseUrl?.trim() ||
    process.env.SILICONFLOW_BASE_URL?.trim() ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, '');

  if (!isValidHttpUrl(baseUrl)) {
    throw new Error('AI_INVALID_BASE_URL');
  }

  const model =
    opts.model?.trim() ||
    (opts.tier === 'fast'
      ? process.env.LLM_MODEL_FAST?.trim() || DEFAULT_FAST_MODEL
      : process.env.LLM_MODEL_SMART?.trim() || DEFAULT_SMART_MODEL);

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.tier === 'fast' ? 0.35 : 0.5,
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(opts.timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`AI_UPSTREAM_HTTP_${response.status}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };

  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('AI_EMPTY_CONTENT');
  }

  const jsonText = stripJsonCodeFences(content);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('AI_INVALID_JSON');
  }

  return schema.parse(parsed);
}
