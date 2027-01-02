import { NextResponse } from 'next/server';
import { applyBillingEventIdempotently } from '@/server/billing/entitlementStore';
import {
  parsePaddleWebhookEvent,
  verifyPaddleWebhookSignature,
} from '@/server/billing/paddle';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const secret = (process.env.PADDLE_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'BILLING_WEBHOOK_NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  // Always read the raw UTF-8 body BEFORE any JSON parsing so HMAC verification
  // matches the exact byte sequence signed by Paddle.
  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_BODY' },
      { status: 400 }
    );
  }

  const signatureHeader = request.headers.get('paddle-signature');
  const isValid = verifyPaddleWebhookSignature(
    rawBody,
    signatureHeader,
    secret
  );
  if (!isValid) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_SIGNATURE' },
      { status: 401 }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const event = parsePaddleWebhookEvent(payload);
  if (!event) {
    // Acknowledge unhandled Paddle event types (e.g. customer.created or
    // non-pass transaction.completed) with 200 so Paddle does not retry.
    return NextResponse.json({
      ok: true,
      applied: false,
      duplicate: false,
      ignored: true,
    });
  }

  try {
    const result = await applyBillingEventIdempotently(event);
    return NextResponse.json({
      ok: true,
      applied: result.applied,
      duplicate: result.duplicate,
      eventId: event.eventId,
      eventType: event.eventType,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'BILLING_PERSIST_FAILED';
    return NextResponse.json(
      { ok: false, error: 'BILLING_PERSIST_FAILED', detail: message },
      { status: 500 }
    );
  }
}
