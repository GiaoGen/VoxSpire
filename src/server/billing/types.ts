import type {
  BillingInterval,
  PaidPlanTierId,
  PlanTierId,
  TierQuotaSpec,
  VoicePassPackId,
} from '@/config/plans';

/**
 * Supported Merchant-of-Record / Payment providers.
 * Paddle Billing v2 is the primary launch provider; Creem and Stripe are
 * reserved behind the same normalized contract for future expansion.
 */
export type BillingProviderId = 'paddle' | 'creem' | 'stripe';

export type PaddleEnvironment = 'sandbox' | 'production';

export type EntitlementTier = Exclude<PlanTierId, 'guest'>;

export interface EntitlementRecord {
  userId: string;
  tier: EntitlementTier;
  billingInterval: BillingInterval | null;
  planExpiresAt: string | null;
  voicePackRuns: number;
  updatedAt: string;
}

export type NormalizedBillingEventType =
  | 'subscription_activated'
  | 'subscription_updated'
  | 'subscription_canceled'
  | 'voice_pass_purchased';

export interface NormalizedBillingEvent {
  provider: BillingProviderId;
  eventId: string;
  eventType: NormalizedBillingEventType;
  rawEventType: string;
  occurredAt: string;
  userId: string;
  customerId: string | null;
  subscriptionId: string | null;
  transactionId: string | null;
  priceId: string | null;
  tier?: EntitlementTier;
  billingInterval?: BillingInterval | null;
  planExpiresAt?: string | null;
  subscriptionStatus?: string;
  packId?: VoicePassPackId;
  runsToAdd?: number;
  payloadSummary?: Record<string, unknown>;
}

export type CheckoutItemRequest =
  | {
      kind: 'subscription';
      tier: PaidPlanTierId;
      interval: BillingInterval;
    }
  | {
      kind: 'voice_pass';
      packId: VoicePassPackId;
    };

export type MappedPaddleProduct =
  | {
      kind: 'subscription';
      tier: PaidPlanTierId;
      interval: BillingInterval;
      priceId: string;
    }
  | {
      kind: 'voice_pass';
      packId: VoicePassPackId;
      runs: number;
      priceId: string;
    };

export interface CheckoutIntentResponse {
  ready: boolean;
  provider: BillingProviderId;
  environment: PaddleEnvironment;
  clientToken: string | null;
  priceId: string | null;
  customData: Record<string, string>;
  customerEmail: string | null;
  description: string;
  reason?: 'BILLING_NOT_CONFIGURED' | 'PRICE_NOT_CONFIGURED';
}

export interface ApplyBillingEventResult {
  applied: boolean;
  duplicate: boolean;
  storage: 'supabase' | 'memory';
  entitlement: EntitlementRecord | null;
}

export interface EntitlementSnapshot {
  authenticated: boolean;
  userId: string | null;
  tier: PlanTierId;
  billingInterval: BillingInterval | null;
  planExpiresAt: string | null;
  voicePackRuns: number;
  quotas: TierQuotaSpec;
  updatedAt: string | null;
}

export interface BillingProviderAdapter {
  readonly provider: BillingProviderId;
  verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string | null,
    secret: string,
    nowMs?: number
  ): boolean;
  parseWebhookEvent(
    payload: unknown,
    env?: Record<string, string | undefined>
  ): NormalizedBillingEvent | null;
}
