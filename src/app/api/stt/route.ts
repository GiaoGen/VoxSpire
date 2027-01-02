import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import {
  STT_MAX_AUDIO_BYTES,
  STT_MIN_AUDIO_BYTES,
  isFreeChromeWebSpeechDefault,
  resolveSttProviderChain,
  routeSttTranscription,
} from '@/server/sttRouter';

export const runtime = 'nodejs';

function buildBaseHeaders(): Record<string, string> {
  return {
    'X-Free-Chrome-WebSpeech': isFreeChromeWebSpeechDefault()
      ? 'true'
      : 'false',
  };
}

/**
 * Lightweight STT health & feature-flag probe for clients.
 */
export async function GET(): Promise<Response> {
  const providers = resolveSttProviderChain();
  const freeChromeWebSpeechDefault = isFreeChromeWebSpeechDefault();
  return Response.json(
    {
      ok: true,
      available: providers.length > 0,
      providers,
      freeChromeWebSpeechDefault,
    },
    {
      status: 200,
      headers: buildBaseHeaders(),
    }
  );
}

export async function POST(req: Request): Promise<Response> {
  const baseHeaders = buildBaseHeaders();

  // Security redline: never accept client-supplied x-ai-api-key / x-ai-base-url
  // headers (prevents SSRF and daily budget bypass).
  const ip = getClientIp(req);
  const rate = checkRateLimit('stt', ip);
  if (!rate.allowed) {
    return Response.json(
      {
        ok: false,
        error: 'STT_RATE_LIMITED',
        retryAfterSec: rate.retryAfterSec,
      },
      {
        status: 429,
        headers: {
          ...baseHeaders,
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json(
      {
        ok: false,
        error: 'Invalid multipart form data.',
        code: 'INVALID_FORM_DATA',
      },
      { status: 400, headers: baseHeaders }
    );
  }

  const fileEntry = formData.get('file');
  const localeEntry = formData.get('locale');
  const locale = typeof localeEntry === 'string' ? localeEntry.trim() : '';

  if (!(fileEntry instanceof Blob) || fileEntry.size <= 0) {
    return Response.json(
      {
        ok: false,
        error: 'Audio file is required.',
        code: 'MISSING_AUDIO_FILE',
      },
      { status: 400, headers: baseHeaders }
    );
  }

  if (fileEntry.size > STT_MAX_AUDIO_BYTES) {
    return Response.json(
      {
        ok: false,
        error: 'Audio file exceeds the 512KB limit.',
        code: 'AUDIO_TOO_LARGE',
      },
      { status: 413, headers: baseHeaders }
    );
  }

  if (fileEntry.size < STT_MIN_AUDIO_BYTES) {
    return Response.json(
      {
        ok: false,
        error:
          'Audio payload is too short (minimum 9600 bytes / 300ms required).',
        code: 'AUDIO_TOO_SHORT',
      },
      { status: 400, headers: baseHeaders }
    );
  }

  const fileName =
    fileEntry instanceof File && fileEntry.name
      ? fileEntry.name
      : 'utterance.wav';
  const contentType = fileEntry.type || 'audio/wav';
  const audioBytes = new Uint8Array(await fileEntry.arrayBuffer());

  const result = await routeSttTranscription({
    audioBytes,
    fileName,
    contentType,
    locale,
  });

  if (!result.ok) {
    return Response.json(
      {
        ok: false,
        error: result.error,
        code: result.code,
        fallbackRecommended: result.fallbackRecommended,
      },
      { status: 503, headers: baseHeaders }
    );
  }

  return Response.json(
    {
      ok: true,
      text: result.text,
      provider: result.provider,
      latencyMs: result.latencyMs,
      durationSecEstimate: result.durationSecEstimate,
    },
    { status: 200, headers: baseHeaders }
  );
}
