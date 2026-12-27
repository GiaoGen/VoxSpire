import { checkRateLimit, getClientIp } from '@/ai/rateLimit';
import { stripSenseVoiceTags } from '@/combat-math/fillers';

export const runtime = 'nodejs';

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 5000;
const DEFAULT_BASE_URL = 'https://api.siliconflow.cn/v1';
const DEFAULT_STT_MODEL = 'FunAudioLLM/SenseVoiceSmall';

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  const byokKey = req.headers.get('x-ai-api-key')?.trim() ?? '';
  const byokBaseUrl = req.headers.get('x-ai-base-url')?.trim() ?? '';
  const byokModel = req.headers.get('x-stt-model')?.trim() ?? '';

  const ip = getClientIp(req);
  const rate = checkRateLimit('stt', ip, { isByok: Boolean(byokKey) });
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
          'Retry-After': String(rate.retryAfterSec),
        },
      }
    );
  }

  const apiKey = byokKey || process.env.SILICONFLOW_API_KEY?.trim() || '';
  const baseUrl = (
    byokBaseUrl ||
    process.env.SILICONFLOW_BASE_URL?.trim() ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, '');
  const model =
    byokModel || process.env.STT_MODEL?.trim() || DEFAULT_STT_MODEL;

  if (!apiKey) {
    return Response.json(
      {
        ok: false,
        error: 'STT_UNAVAILABLE',
        message: '未配置 STT API Key，可使用文本模拟或填写 BYOK',
      },
      { status: 200 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json(
      {
        ok: false,
        error: 'INVALID_FORM_DATA',
        message: '无法解析音频表单数据',
      },
      { status: 400 }
    );
  }

  const fileEntry = formData.get('file');
  const localeEntry = formData.get('locale');
  const locale = typeof localeEntry === 'string' ? localeEntry.trim() : '';

  if (!(fileEntry instanceof Blob) || fileEntry.size <= 0) {
    return Response.json(
      {
        ok: false,
        error: 'MISSING_AUDIO_FILE',
        message:
          locale === 'en-US'
            ? 'Audio file is required'
            : '缺少有效的音频文件',
      },
      { status: 400 }
    );
  }

  if (fileEntry.size > MAX_AUDIO_BYTES) {
    return Response.json(
      {
        ok: false,
        error: 'AUDIO_TOO_LARGE',
        message:
          locale === 'en-US'
            ? 'Audio file exceeds the 2MB limit'
            : '音频文件超过 2MB 限制',
      },
      { status: 413 }
    );
  }

  if (!isValidHttpUrl(baseUrl)) {
    return Response.json(
      {
        ok: false,
        error: 'STT_UNAVAILABLE',
        message:
          locale === 'en-US'
            ? 'Invalid STT API base URL'
            : 'STT 接口地址无效，请检查设置',
      },
      { status: 200 }
    );
  }

  const upstreamForm = new FormData();
  const fileName =
    fileEntry instanceof File && fileEntry.name ? fileEntry.name : 'audio.wav';
  upstreamForm.append('file', fileEntry, fileName);
  upstreamForm.append('model', model);

  const startedAt = Date.now();
  try {
    const upstreamRes = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: upstreamForm,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const latencyMs = Math.max(0, Date.now() - startedAt);

    if (!upstreamRes.ok) {
      return Response.json(
        {
          ok: false,
          error: 'STT_UNAVAILABLE',
          message:
            locale === 'en-US'
              ? `STT upstream returned HTTP ${upstreamRes.status}`
              : `语音识别服务暂时不可用（HTTP ${upstreamRes.status}）`,
        },
        { status: 200 }
      );
    }

    const contentType = upstreamRes.headers.get('content-type') ?? '';
    let rawText = '';

    if (contentType.includes('application/json')) {
      const payload = (await upstreamRes.json()) as { text?: unknown };
      rawText = typeof payload?.text === 'string' ? payload.text : '';
    } else {
      const bodyText = await upstreamRes.text();
      try {
        const parsed = JSON.parse(bodyText) as { text?: unknown };
        rawText = typeof parsed?.text === 'string' ? parsed.text : bodyText;
      } catch {
        rawText = bodyText;
      }
    }

    const text = stripSenseVoiceTags(rawText);
    return Response.json(
      {
        ok: true,
        text,
        latencyMs,
      },
      { status: 200 }
    );
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError');
    return Response.json(
      {
        ok: false,
        error: 'STT_UNAVAILABLE',
        message: isTimeout
          ? locale === 'en-US'
            ? 'STT request timed out'
            : '语音识别请求超时，请稍后再试'
          : locale === 'en-US'
            ? 'STT service is currently unavailable'
            : '语音识别服务连接失败，可切换文本模拟',
      },
      { status: 200 }
    );
  }
}
