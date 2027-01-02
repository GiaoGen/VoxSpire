import { stripSenseVoiceTags } from '@/combat-math/fillers';

export type SttPrimaryProvider = 'deepgram' | 'groq' | 'openai';
export type SttProviderName = SttPrimaryProvider | 'siliconflow';

export const STT_MIN_AUDIO_BYTES = 9600; // 300ms @ 16kHz 16-bit mono PCM
export const STT_MAX_AUDIO_BYTES = 512 * 1024; // 512KB hard cap
export const STT_PROVIDER_TIMEOUT_MS = 2200;

const DEFAULT_PRIMARY_ORDER: readonly SttPrimaryProvider[] = [
  'groq',
  'openai',
  'deepgram',
];

const DEEPGRAM_ENDPOINT = 'https://api.deepgram.com/v1/listen';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const OPENAI_ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';
const SILICONFLOW_DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1';
const SILICONFLOW_DEFAULT_MODEL = 'FunAudioLLM/SenseVoiceSmall';

export interface SttAttemptFailure {
  provider: SttProviderName;
  status?: number;
  reason: string;
  latencyMs: number;
}

export interface SttRouterSuccess {
  ok: true;
  text: string;
  provider: SttProviderName;
  latencyMs: number;
  durationSecEstimate: number;
}

export interface SttRouterFailure {
  ok: false;
  error: string;
  code: 'STT_UNAVAILABLE';
  fallbackRecommended: true;
  attempts: SttAttemptFailure[];
}

export type SttRouterResult = SttRouterSuccess | SttRouterFailure;

export interface SttRouteInput {
  audioBytes: Uint8Array;
  fileName?: string;
  contentType?: string;
  locale?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

/**
 * Burst-traffic cost-saving switch: when enabled via env, Chrome clients
 * can default to free built-in Web Speech API instead of cloud STT.
 */
export function isFreeChromeWebSpeechDefault(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return env.FREE_CHROME_DEFAULT_WEBSPEECH === 'true';
}

function normalizeLanguage(locale?: string): 'en' | 'zh' {
  const trimmed = (locale ?? '').trim().toLowerCase();
  if (trimmed.startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

function getProviderApiKey(
  provider: SttProviderName,
  env: NodeJS.ProcessEnv
): string {
  switch (provider) {
    case 'deepgram':
      return env.DEEPGRAM_API_KEY?.trim() ?? '';
    case 'groq':
      return env.GROQ_API_KEY?.trim() ?? '';
    case 'openai':
      return env.OPENAI_API_KEY?.trim() ?? '';
    case 'siliconflow':
      return env.SILICONFLOW_API_KEY?.trim() ?? '';
  }
}

function parsePrimaryProvider(
  raw?: string
): SttPrimaryProvider | null {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (
    normalized === 'deepgram' ||
    normalized === 'groq' ||
    normalized === 'openai'
  ) {
    return normalized;
  }
  return null;
}

/**
 * Resolves the ordered list of configured STT providers:
 * - Honors `STT_PRIMARY_PROVIDER` ('deepgram' | 'groq' | 'openai') first.
 * - Otherwise auto-orders configured keys: groq -> openai -> deepgram.
 * - Uses `SILICONFLOW_API_KEY` strictly as a dev-only last resort when none
 *   of the 3 primary global providers are configured.
 */
export function resolveSttProviderChain(
  env: NodeJS.ProcessEnv = process.env
): SttProviderName[] {
  const primary = parsePrimaryProvider(env.STT_PRIMARY_PROVIDER);
  const candidateOrder: SttPrimaryProvider[] = primary
    ? [primary, ...DEFAULT_PRIMARY_ORDER.filter((p) => p !== primary)]
    : [...DEFAULT_PRIMARY_ORDER];

  const configuredPrimary = candidateOrder.filter(
    (provider) => getProviderApiKey(provider, env).length > 0
  );

  if (configuredPrimary.length > 0) {
    return configuredPrimary;
  }

  if (getProviderApiKey('siliconflow', env).length > 0) {
    return ['siliconflow'];
  }

  return [];
}

/**
 * Estimates audio duration in seconds from 16kHz 16-bit mono WAV/PCM payload size.
 */
export function estimateAudioDurationSec(byteLength: number): number {
  const pcmBytes = Math.max(0, byteLength - 44);
  return Number((pcmBytes / 32000).toFixed(2));
}

function isTimeoutOrAbortError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    /abort|timeout/i.test(err.message)
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`STT upstream timeout after ${timeoutMs}ms`));
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseOpenAiLikeText(res: Response): Promise<string> {
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const payload = (await res.json()) as { text?: unknown };
    return typeof payload?.text === 'string' ? payload.text : '';
  }
  const bodyText = await res.text();
  try {
    const parsed = JSON.parse(bodyText) as { text?: unknown };
    return typeof parsed?.text === 'string' ? parsed.text : bodyText;
  } catch {
    return bodyText;
  }
}

async function parseDeepgramText(res: Response): Promise<string> {
  const payload = (await res.json()) as {
    results?: {
      channels?: Array<{
        alternatives?: Array<{ transcript?: unknown }>;
      }>;
    };
  };
  const transcript =
    payload?.results?.channels?.[0]?.alternatives?.[0]?.transcript;
  return typeof transcript === 'string' ? transcript : '';
}

async function invokeProvider(
  provider: SttProviderName,
  apiKey: string,
  audioBytes: Uint8Array,
  fileName: string,
  contentType: string,
  language: 'en' | 'zh',
  timeoutMs: number,
  env: NodeJS.ProcessEnv
): Promise<{ text: string } | { status?: number; reason: string }> {
  const arrayBuffer = audioBytes.buffer.slice(
    audioBytes.byteOffset,
    audioBytes.byteOffset + audioBytes.byteLength
  ) as ArrayBuffer;

  try {
    if (provider === 'deepgram') {
      const dgModel = language === 'zh' ? 'nova-2' : 'nova-3';
      const url = `${DEEPGRAM_ENDPOINT}?model=${dgModel}&language=${language}&smart_format=true`;
      const res = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            Authorization: `Token ${apiKey}`,
            'Content-Type': contentType || 'audio/wav',
          },
          body: arrayBuffer,
        },
        timeoutMs
      );
      if (!res.ok) {
        return { status: res.status, reason: `HTTP ${res.status}` };
      }
      const rawText = await parseDeepgramText(res);
      return { text: stripSenseVoiceTags(rawText) };
    }

    if (provider === 'groq') {
      const form = new FormData();
      form.append(
        'file',
        new Blob([arrayBuffer], { type: contentType || 'audio/wav' }),
        fileName
      );
      form.append('model', 'whisper-large-v3-turbo');
      form.append('language', language);
      form.append('response_format', 'json');

      const res = await fetchWithTimeout(
        GROQ_ENDPOINT,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: form,
        },
        timeoutMs
      );
      if (!res.ok) {
        return { status: res.status, reason: `HTTP ${res.status}` };
      }
      const rawText = await parseOpenAiLikeText(res);
      return { text: stripSenseVoiceTags(rawText) };
    }

    if (provider === 'openai') {
      const form = new FormData();
      form.append(
        'file',
        new Blob([arrayBuffer], { type: contentType || 'audio/wav' }),
        fileName
      );
      form.append('model', 'gpt-4o-mini-transcribe');
      form.append('language', language);

      const res = await fetchWithTimeout(
        OPENAI_ENDPOINT,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: form,
        },
        timeoutMs
      );
      if (!res.ok) {
        return { status: res.status, reason: `HTTP ${res.status}` };
      }
      const rawText = await parseOpenAiLikeText(res);
      return { text: stripSenseVoiceTags(rawText) };
    }

    // siliconflow dev-only last resort
    const sfBaseUrl = (
      env.SILICONFLOW_BASE_URL?.trim() || SILICONFLOW_DEFAULT_BASE_URL
    ).replace(/\/+$/, '');
    const sfModel = env.STT_MODEL?.trim() || SILICONFLOW_DEFAULT_MODEL;
    const form = new FormData();
    form.append(
      'file',
      new Blob([arrayBuffer], { type: contentType || 'audio/wav' }),
      fileName
    );
    form.append('model', sfModel);

    const res = await fetchWithTimeout(
      `${sfBaseUrl}/audio/transcriptions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: form,
      },
      timeoutMs
    );
    if (!res.ok) {
      return { status: res.status, reason: `HTTP ${res.status}` };
    }
    const rawText = await parseOpenAiLikeText(res);
    return { text: stripSenseVoiceTags(rawText) };
  } catch (err) {
    if (isTimeoutOrAbortError(err)) {
      return { reason: `TIMEOUT_${timeoutMs}MS` };
    }
    const msg = err instanceof Error ? err.message : 'NETWORK_ERROR';
    return { reason: msg || 'NETWORK_ERROR' };
  }
}

/**
 * Executes automatic multi-engine STT failover across configured cloud providers.
 * Any HTTP 429, 5xx, non-2xx, network error, or >2200ms timeout automatically
 * overflows to the next configured provider in the chain.
 */
export async function routeSttTranscription(
  input: SttRouteInput
): Promise<SttRouterResult> {
  const env = input.env ?? process.env;
  const timeoutMs = input.timeoutMs ?? STT_PROVIDER_TIMEOUT_MS;
  const language = normalizeLanguage(input.locale);
  const fileName = input.fileName?.trim() || 'utterance.wav';
  const contentType = input.contentType?.trim() || 'audio/wav';
  const durationSecEstimate = estimateAudioDurationSec(
    input.audioBytes.byteLength
  );

  const chain = resolveSttProviderChain(env);
  if (chain.length === 0) {
    return {
      ok: false,
      error: 'No cloud STT providers are configured.',
      code: 'STT_UNAVAILABLE',
      fallbackRecommended: true,
      attempts: [],
    };
  }

  const attempts: SttAttemptFailure[] = [];

  for (const provider of chain) {
    const apiKey = getProviderApiKey(provider, env);
    if (!apiKey) continue;

    const startedAt = Date.now();
    const outcome = await invokeProvider(
      provider,
      apiKey,
      input.audioBytes,
      fileName,
      contentType,
      language,
      timeoutMs,
      env
    );
    const latencyMs = Math.max(0, Date.now() - startedAt);

    if ('text' in outcome) {
      return {
        ok: true,
        text: outcome.text,
        provider,
        latencyMs,
        durationSecEstimate,
      };
    }

    attempts.push({
      provider,
      status: outcome.status,
      reason: outcome.reason,
      latencyMs,
    });
  }

  return {
    ok: false,
    error: 'All configured cloud STT providers failed or timed out.',
    code: 'STT_UNAVAILABLE',
    fallbackRecommended: true,
    attempts,
  };
}
