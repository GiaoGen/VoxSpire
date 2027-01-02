import type { z } from 'zod';

export type LlmProfile = 'fast' | 'creative';

export interface LlmChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LlmRouteOptions {
  timeoutMs?: number;
  temperature?: number;
  maxTokens?: number;
}

export interface LlmRouteSuccess<T> {
  ok: true;
  data: T;
  provider: 'gemini' | 'openai' | 'legacy';
  model: string;
  usedFallbackProvider: boolean;
}

export interface LlmRouteFailure {
  ok: false;
  noProvider: boolean;
  reason: string;
}

export type LlmRouteResult<T> = LlmRouteSuccess<T> | LlmRouteFailure;

interface ProviderCandidate {
  provider: 'gemini' | 'openai' | 'legacy';
  url: string;
  apiKey: string;
  model: string;
  disableReasoning: boolean;
}

const GEMINI_OPENAI_URL =
  'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_LEGACY_BASE_URL = 'https://api.siliconflow.cn/v1';

const GEMINI_FAST_MODEL = 'gemini-2.5-flash-lite';
const OPENAI_FAST_MODEL = 'gpt-4.1-nano';
const OPENAI_CREATIVE_MODEL = 'gpt-4o-mini';
const DEFAULT_LEGACY_FAST_MODEL = 'Qwen/Qwen2.5-14B-Instruct';
const DEFAULT_LEGACY_CREATIVE_MODEL = 'deepseek-ai/DeepSeek-V3';

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function stripJsonCodeFences(raw: string): string {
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
 * Resolves the ordered provider failover chain strictly from server environment
 * variables (zero BYOK request-header trust / zero SSRF surface).
 */
export function resolveProviderChain(profile: LlmProfile): ProviderCandidate[] {
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? '';
  const chain: ProviderCandidate[] = [];

  if (profile === 'fast') {
    if (geminiKey) {
      chain.push({
        provider: 'gemini',
        url: GEMINI_OPENAI_URL,
        apiKey: geminiKey,
        model: GEMINI_FAST_MODEL,
        disableReasoning: true,
      });
    }
    if (openaiKey) {
      chain.push({
        provider: 'openai',
        url: OPENAI_CHAT_URL,
        apiKey: openaiKey,
        model: OPENAI_FAST_MODEL,
        disableReasoning: false,
      });
    }
  } else {
    if (openaiKey) {
      chain.push({
        provider: 'openai',
        url: OPENAI_CHAT_URL,
        apiKey: openaiKey,
        model: OPENAI_CREATIVE_MODEL,
        disableReasoning: false,
      });
    }
    if (geminiKey) {
      chain.push({
        provider: 'gemini',
        url: GEMINI_OPENAI_URL,
        apiKey: geminiKey,
        model: GEMINI_FAST_MODEL,
        disableReasoning: true,
      });
    }
  }

  // Legacy fallback ONLY when neither GEMINI_API_KEY nor OPENAI_API_KEY is set
  if (chain.length === 0) {
    const legacyKey =
      process.env.SILICONFLOW_API_KEY?.trim() ||
      process.env.AI_API_KEY?.trim() ||
      '';
    if (legacyKey) {
      const rawBase = (
        process.env.SILICONFLOW_BASE_URL?.trim() ||
        process.env.AI_BASE_URL?.trim() ||
        DEFAULT_LEGACY_BASE_URL
      ).replace(/\/+$/, '');
      if (isValidHttpUrl(rawBase)) {
        const model =
          profile === 'fast'
            ? process.env.LLM_MODEL_FAST?.trim() || DEFAULT_LEGACY_FAST_MODEL
            : process.env.LLM_MODEL_SMART?.trim() ||
              DEFAULT_LEGACY_CREATIVE_MODEL;
        chain.push({
          provider: 'legacy',
          url: `${rawBase}/chat/completions`,
          apiKey: legacyKey,
          model,
          disableReasoning: false,
        });
      }
    }
  }

  return chain;
}

export function hasConfiguredLlmProvider(profile: LlmProfile = 'fast'): boolean {
  return resolveProviderChain(profile).length > 0;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500 || status === 408;
}

/**
 * Unified multi-model JSON router with automatic failover on 429/5xx/timeout.
 * - `fast`: gemini-2.5-flash-lite (reasoning_effort: 'none') -> gpt-4.1-nano -> legacy
 * - `creative`: gpt-4o-mini -> gemini-2.5-flash-lite (reasoning_effort: 'none') -> legacy
 * Never throws on missing keys; returns `{ ok: false, noProvider: true }` for clean fallback.
 */
export async function routeLlmJson<T>(
  profile: LlmProfile,
  messages: LlmChatMessage[],
  schema: z.ZodType<T>,
  opts: LlmRouteOptions = {}
): Promise<LlmRouteResult<T>> {
  const candidates = resolveProviderChain(profile);
  if (candidates.length === 0) {
    return {
      ok: false,
      noProvider: true,
      reason: 'NO_PROVIDER',
    };
  }

  const timeoutMs = opts.timeoutMs ?? (profile === 'fast' ? 4500 : 5000);
  const temperature = opts.temperature ?? (profile === 'fast' ? 0.3 : 0.6);
  let lastReason = 'ALL_PROVIDERS_FAILED';

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const body: Record<string, unknown> = {
      model: candidate.model,
      messages,
      temperature,
      response_format: { type: 'json_object' },
    };

    if (typeof opts.maxTokens === 'number' && opts.maxTokens > 0) {
      body.max_tokens = opts.maxTokens;
    }

    // Explicitly disable implicit thinking tokens on Gemini 2.5 Flash-Lite
    if (candidate.disableReasoning) {
      body.reasoning_effort = 'none';
    }

    try {
      const response = await fetch(candidate.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${candidate.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        lastReason = `HTTP_${response.status}`;
        if (isRetryableStatus(response.status) || i < candidates.length - 1) {
          continue;
        }
        return { ok: false, noProvider: false, reason: lastReason };
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };

      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        lastReason = 'EMPTY_CONTENT';
        continue;
      }

      const jsonText = stripJsonCodeFences(content);
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(jsonText);
      } catch {
        lastReason = 'INVALID_JSON';
        continue;
      }

      const validated = schema.safeParse(parsedJson);
      if (!validated.success) {
        lastReason = 'SCHEMA_VALIDATION_FAILED';
        continue;
      }

      return {
        ok: true,
        data: validated.data,
        provider: candidate.provider,
        model: candidate.model,
        usedFallbackProvider: i > 0,
      };
    } catch (err) {
      lastReason =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'TIMEOUT'
          : 'NETWORK_ERROR';
      continue;
    }
  }

  return {
    ok: false,
    noProvider: false,
    reason: lastReason,
  };
}
