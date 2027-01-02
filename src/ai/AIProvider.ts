import type { z } from 'zod';
import {
  hasConfiguredLlmProvider,
  routeLlmJson,
  type LlmProfile,
} from '@/server/llmRouter';

export interface AiCallOptions {
  timeoutMs: number;
  tier: 'fast' | 'smart';
  temperature?: number;
  maxTokens?: number;
}

export interface ResolvedAiCredentials {
  hasProvider: boolean;
  profile: LlmProfile;
  isByok: false;
}

/**
 * Resolves server-managed LLM availability without ever reading BYOK request
 * headers (x-ai-api-key / x-ai-base-url are permanently disabled to prevent SSRF).
 */
export function resolveAiCredentials(
  _req: Request,
  tier: 'fast' | 'smart'
): ResolvedAiCredentials {
  const profile: LlmProfile = tier === 'fast' ? 'fast' : 'creative';
  return {
    hasProvider: hasConfiguredLlmProvider(profile),
    profile,
    isByok: false,
  };
}

/**
 * Delegates JSON LLM calls to the unified multi-model server router.
 */
export async function callOpenAiJson<T>(
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  schema: z.ZodType<T>,
  opts: AiCallOptions
): Promise<T> {
  const profile: LlmProfile = opts.tier === 'fast' ? 'fast' : 'creative';
  const result = await routeLlmJson(profile, messages, schema, {
    timeoutMs: opts.timeoutMs,
    temperature: opts.temperature,
    maxTokens: opts.maxTokens,
  });

  if (!result.ok) {
    throw new Error(
      result.noProvider ? 'AI_API_KEY_MISSING' : `AI_ROUTER_${result.reason}`
    );
  }

  return result.data;
}
