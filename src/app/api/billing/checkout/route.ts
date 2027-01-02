import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SUBSCRIPTION_PLANS, getVoicePassById } from '@/config/plans';
import {
  getPaddleClientToken,
  getPaddleEnvironment,
  resolvePaddlePriceId,
} from '@/server/billing/paddle';
import type {
  CheckoutIntentResponse,
  CheckoutItemRequest,
} from '@/server/billing/types';

export const runtime = 'nodejs';

const SubscriptionCheckoutSchema = z.object({
  kind: z.literal('subscription'),
  tier: z.enum(['plus', 'pro']),
  interval: z.enum(['monthly', 'yearly']).optional().default('monthly'),
  userId: z.string().trim().min(1).max(128).optional(),
  email: z.string().trim().email().max(254).optional(),
});

const VoicePassCheckoutSchema = z.object({
  kind: z.literal('voice_pass'),
  packId: z.enum(['voice_pass_25', 'voice_pass_60']),
  userId: z.string().trim().min(1).max(128).optional(),
  email: z.string().trim().email().max(254).optional(),
});

const CheckoutRequestSchema = z.discriminatedUnion('kind', [
  SubscriptionCheckoutSchema,
  VoicePassCheckoutSchema,
]);

function buildCheckoutDescription(item: CheckoutItemRequest): string {
  if (item.kind === 'subscription') {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === item.tier);
    const planName = plan?.nameEn ?? `VoxSpire ${item.tier.toUpperCase()}`;
    const priceLabel =
      item.interval === 'yearly'
        ? `$${plan?.yearlyUsd ?? 0}/year`
        : `$${plan?.monthlyUsd ?? 0}/month`;
    return `${planName} (${item.interval}, ${priceLabel}) — Cloud AI Voice compute subscription. Zero gameplay or leaderboard stat boosts.`;
  }

  const pack = getVoicePassById(item.packId);
  return (
    pack?.checkoutDescEn ??
    'One-time AI Cloud Voice compute pass. Never expires. Zero gameplay or stat advantage.'
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  const parsed = CheckoutRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: 'VALIDATION_FAILED',
        issues: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const item: CheckoutItemRequest =
    data.kind === 'subscription'
      ? {
          kind: 'subscription',
          tier: data.tier,
          interval: data.interval,
        }
      : {
          kind: 'voice_pass',
          packId: data.packId,
        };

  const environment = getPaddleEnvironment();
  const clientToken = getPaddleClientToken();
  const priceId = resolvePaddlePriceId(item);
  const description = buildCheckoutDescription(item);

  const customData: Record<string, string> = {
    product_kind: item.kind,
  };
  if (data.userId) {
    customData.user_id = data.userId;
  }
  if (item.kind === 'subscription') {
    customData.tier = item.tier;
    customData.interval = item.interval;
  } else {
    customData.pack_id = item.packId;
  }

  if (!clientToken || !priceId) {
    const response: CheckoutIntentResponse & { ok: true } = {
      ok: true,
      ready: false,
      provider: 'paddle',
      environment,
      clientToken: null,
      priceId,
      customData,
      customerEmail: data.email ?? null,
      description,
      reason: 'BILLING_NOT_CONFIGURED',
    };
    return NextResponse.json(response, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const response: CheckoutIntentResponse & { ok: true } = {
    ok: true,
    ready: true,
    provider: 'paddle',
    environment,
    clientToken,
    priceId,
    customData,
    customerEmail: data.email ?? null,
    description,
  };

  return NextResponse.json(response, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
