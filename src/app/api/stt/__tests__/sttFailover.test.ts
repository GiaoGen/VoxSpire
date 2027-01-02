import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/stt/route';
import {
  STT_MAX_AUDIO_BYTES,
  STT_MIN_AUDIO_BYTES,
  STT_PROVIDER_TIMEOUT_MS,
  isFreeChromeWebSpeechDefault,
  resolveSttProviderChain,
} from '@/server/sttRouter';
import {
  MAX_SEGMENT_FRAMES,
  MAX_SEGMENT_MS,
  SILENCE_CUT_FRAMES,
  SILENCE_CUT_MS,
} from '@/voice/VadEngine';

const ENV_KEYS = [
  'STT_PRIMARY_PROVIDER',
  'DEEPGRAM_API_KEY',
  'GROQ_API_KEY',
  'OPENAI_API_KEY',
  'SILICONFLOW_API_KEY',
  'FREE_CHROME_DEFAULT_WEBSPEECH',
] as const;

let ipCounter = 1;

function nextClientIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

function makeAudioRequest(opts: {
  byteLength: number;
  locale?: string;
  headers?: Record<string, string>;
}): Request {
  const bytes = new Uint8Array(opts.byteLength);
  bytes.fill(0x2a);
  const formData = new FormData();
  formData.append('file', new Blob([bytes], { type: 'audio/wav' }), 'clip.wav');
  if (opts.locale) {
    formData.append('locale', opts.locale);
  }
  return new Request('http://localhost/api/stt', {
    method: 'POST',
    headers: {
      'x-forwarded-for': nextClientIp(),
      ...(opts.headers ?? {}),
    },
    body: formData,
  });
}

describe('STT multi-engine failover & security boundaries', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('rejects >512KB with HTTP 413 and <9.6KB with HTTP 400', async () => {
    process.env.GROQ_API_KEY = 'gsk_test';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const tooLargeReq = makeAudioRequest({
      byteLength: STT_MAX_AUDIO_BYTES + 1,
      locale: 'en-US',
    });
    const tooLargeRes = await POST(tooLargeReq);
    expect(tooLargeRes.status).toBe(413);
    const tooLargeBody = (await tooLargeRes.json()) as {
      ok: boolean;
      code: string;
    };
    expect(tooLargeBody.ok).toBe(false);
    expect(tooLargeBody.code).toBe('AUDIO_TOO_LARGE');

    const tooShortReq = makeAudioRequest({
      byteLength: STT_MIN_AUDIO_BYTES - 1,
      locale: 'en-US',
    });
    const tooShortRes = await POST(tooShortReq);
    expect(tooShortRes.status).toBe(400);
    const tooShortBody = (await tooShortRes.json()) as {
      ok: boolean;
      code: string;
      error: string;
    };
    expect(tooShortBody.ok).toBe(false);
    expect(tooShortBody.code).toBe('AUDIO_TOO_SHORT');
    expect(tooShortBody.error).toMatch(/too short|9600/i);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('completely ignores x-ai-api-key and x-ai-base-url headers (blocks SSRF & BYOK bypass)', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_key';

    const calledUrls: string[] = [];
    const calledAuthHeaders: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);
      const auth =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Authorization ?? ''
          : '';
      calledAuthHeaders.push(auth);
      return new Response(JSON.stringify({ text: 'server key only' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = makeAudioRequest({
      byteLength: 32044,
      locale: 'en-US',
      headers: {
        'x-ai-api-key': 'sk-attacker-byok-key',
        'x-ai-base-url': 'https://evil-ssrf.example.com/v1',
        'x-stt-model': 'evil-model',
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      text: string;
      provider: string;
    };
    expect(body.ok).toBe(true);
    expect(body.text).toBe('server key only');
    expect(body.provider).toBe('groq');

    expect(calledUrls).toEqual([
      'https://api.groq.com/openai/v1/audio/transcriptions',
    ]);
    expect(calledUrls.some((u) => u.includes('evil-ssrf.example.com'))).toBe(
      false
    );
    expect(calledAuthHeaders).toEqual(['Bearer gsk_server_key']);
  });

  it('fails over from Groq 429 to OpenAI gpt-4o-mini-transcribe seamlessly', async () => {
    process.env.GROQ_API_KEY = 'gsk_groq_key';
    process.env.OPENAI_API_KEY = 'sk_openai_key';

    const calls: Array<{ url: string; model?: string }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const model =
        init?.body instanceof FormData
          ? String(init.body.get('model') ?? '')
          : undefined;
      calls.push({ url, model });

      if (url.includes('api.groq.com')) {
        return new Response(JSON.stringify({ error: 'rate_limit_exceeded' }), {
          status: 429,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (url.includes('api.openai.com')) {
        return new Response(
          JSON.stringify({ text: 'Clear speech from OpenAI' }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }
        );
      }

      return new Response('unexpected', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = makeAudioRequest({
      byteLength: 48044, // ~1.5s @ 16kHz 16-bit mono
      locale: 'en-US',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      text: string;
      provider: string;
      latencyMs: number;
      durationSecEstimate: number;
    };

    expect(body.ok).toBe(true);
    expect(body.text).toBe('Clear speech from OpenAI');
    expect(body.provider).toBe('openai');
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
    expect(body.durationSecEstimate).toBeCloseTo(1.5, 2);

    expect(calls).toEqual([
      {
        url: 'https://api.groq.com/openai/v1/audio/transcriptions',
        model: 'whisper-large-v3-turbo',
      },
      {
        url: 'https://api.openai.com/v1/audio/transcriptions',
        model: 'gpt-4o-mini-transcribe',
      },
    ]);
  });

  it('fails over to Deepgram Nova-3 REST when primary engine exceeds 2200ms timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    process.env.GROQ_API_KEY = 'gsk_groq_key';
    process.env.DEEPGRAM_API_KEY = 'dg_deepgram_key';

    const calls: Array<{ url: string; auth: string }> = [];
    let notifyGroqCalled: (() => void) | null = null;
    const groqCalled = new Promise<void>((resolve) => {
      notifyGroqCalled = resolve;
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const auth =
        init?.headers && !Array.isArray(init.headers)
          ? (init.headers as Record<string, string>).Authorization ?? ''
          : '';
      calls.push({ url, auth });

      if (url.includes('api.groq.com')) {
        notifyGroqCalled?.();
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted due to timeout');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }

      if (url.includes('api.deepgram.com')) {
        return new Response(
          JSON.stringify({
            results: {
              channels: [
                {
                  alternatives: [
                    { transcript: 'Fast failover via Deepgram Nova-3' },
                  ],
                },
              ],
            },
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }
        );
      }

      return new Response('unexpected', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = makeAudioRequest({
      byteLength: 32044,
      locale: 'en-US',
    });

    const responsePromise = POST(req);
    await groqCalled;
    await vi.advanceTimersByTimeAsync(STT_PROVIDER_TIMEOUT_MS + 50);
    const res = await responsePromise;

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      text: string;
      provider: string;
    };

    expect(body.ok).toBe(true);
    expect(body.text).toBe('Fast failover via Deepgram Nova-3');
    expect(body.provider).toBe('deepgram');

    expect(calls).toEqual([
      {
        url: 'https://api.groq.com/openai/v1/audio/transcriptions',
        auth: 'Bearer gsk_groq_key',
      },
      {
        url: 'https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=true',
        auth: 'Token dg_deepgram_key',
      },
    ]);
  });

  it('returns graceful 503 with fallbackRecommended when no cloud STT providers are configured', async () => {
    const req = makeAudioRequest({
      byteLength: 32044,
      locale: 'en-US',
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
    const body = (await res.json()) as {
      ok: boolean;
      error: string;
      code: string;
      fallbackRecommended: boolean;
    };
    expect(body.ok).toBe(false);
    expect(body.code).toBe('STT_UNAVAILABLE');
    expect(body.fallbackRecommended).toBe(true);
    expect(body.error.length).toBeGreaterThan(0);
  });

  it('honors STT_PRIMARY_PROVIDER=deepgram and exposes FREE_CHROME_DEFAULT_WEBSPEECH via GET probe', async () => {
    process.env.STT_PRIMARY_PROVIDER = 'deepgram';
    process.env.DEEPGRAM_API_KEY = 'dg_key';
    process.env.GROQ_API_KEY = 'gsk_key';
    process.env.OPENAI_API_KEY = 'sk_key';
    process.env.FREE_CHROME_DEFAULT_WEBSPEECH = 'true';

    expect(resolveSttProviderChain()).toEqual(['deepgram', 'groq', 'openai']);
    expect(isFreeChromeWebSpeechDefault()).toBe(true);

    const probeRes = await GET();
    expect(probeRes.status).toBe(200);
    expect(probeRes.headers.get('X-Free-Chrome-WebSpeech')).toBe('true');
    const probeBody = (await probeRes.json()) as {
      ok: boolean;
      available: boolean;
      providers: string[];
      freeChromeWebSpeechDefault: boolean;
    };
    expect(probeBody).toEqual({
      ok: true,
      available: true,
      providers: ['deepgram', 'groq', 'openai'],
      freeChromeWebSpeechDefault: true,
    });
  });

  it('uses VadEngine cost-optimized defaults of 650ms silence cut and 9.0s max segment', () => {
    expect(SILENCE_CUT_FRAMES).toBe(65);
    expect(SILENCE_CUT_MS).toBe(650);
    expect(MAX_SEGMENT_FRAMES).toBe(900);
    expect(MAX_SEGMENT_MS).toBe(9000);
  });
});
