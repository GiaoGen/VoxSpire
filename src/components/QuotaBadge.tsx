'use client';

import React, { useEffect, useState } from 'react';
import type { PlanTierId } from '@/config/plans';
import { useT } from '@/locales/useT';

export interface QuotaBadgeProps {
  /** Called when a Guest clicks the badge (typically opens AuthModal). */
  onOpenAuth: () => void;
  /** Called when a signed-in Free/Plus/Pro user clicks the badge (typically opens UpgradeModal). */
  onOpenUpgrade: () => void;
  /** Optional refresh key to re-fetch `/api/billing/me` after sign-in. */
  refreshKey?: number;
}

interface BillingMePayload {
  authenticated?: boolean;
  tier?: PlanTierId;
  entitlement?: {
    tier?: PlanTierId;
    voicePackRuns?: number;
  } | null;
  voicePackRuns?: number;
}

const TIER_STYLES: Record<
  PlanTierId,
  { border: string; bg: string; badgeText: string; labelEn: string; labelZh: string }
> = {
  guest: {
    border: '#4A6152',
    bg: '#1C251F',
    badgeText: '#EAE3D2',
    labelEn: 'Guest',
    labelZh: '游客',
  },
  free: {
    border: '#7AC77A',
    bg: '#1C251F',
    badgeText: '#7AC77A',
    labelEn: 'Free',
    labelZh: '免费',
  },
  plus: {
    border: '#E6C26E',
    bg: '#232E27',
    badgeText: '#E6C26E',
    labelEn: 'Plus',
    labelZh: 'Plus',
  },
  pro: {
    border: '#E6C26E',
    bg: '#2A3324',
    badgeText: '#E6C26E',
    labelEn: 'Pro',
    labelZh: 'Pro',
  },
};

export function QuotaBadge({
  onOpenAuth,
  onOpenUpgrade,
  refreshKey = 0,
}: QuotaBadgeProps) {
  const { isEn, pickL } = useT();
  const [tier, setTier] = useState<PlanTierId>('guest');
  const [packRuns, setPackRuns] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    void fetch('/api/billing/me', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<BillingMePayload>) : null))
      .then((data) => {
        if (cancelled || !data) return;
        const resolvedTier = data.entitlement?.tier ?? data.tier;
        if (
          data.authenticated === false ||
          !resolvedTier ||
          resolvedTier === 'guest'
        ) {
          setTier('guest');
          setPackRuns(0);
          return;
        }
        if (
          resolvedTier === 'free' ||
          resolvedTier === 'plus' ||
          resolvedTier === 'pro'
        ) {
          setTier(resolvedTier);
          const packs =
            data.entitlement?.voicePackRuns ?? data.voicePackRuns ?? 0;
          setPackRuns(Math.max(0, Math.floor(packs)));
        }
      })
      .catch(() => {
        // Silent fallback to Guest — never block Lobby rendering
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [refreshKey]);

  const style = TIER_STYLES[tier];
  const isGuest = tier === 'guest';
  const tierLabel = isEn ? style.labelEn : style.labelZh;

  return (
    <button
      type="button"
      onClick={isGuest ? onOpenAuth : onOpenUpgrade}
      title={
        isGuest
          ? pickL('Sign in to claim 3 free daily runs', '登录领取每日 3 局免费云语音')
          : pickL('Manage Cloud Voice plan & passes', '管理云语音方案与加量包')
      }
      className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-2 px-2 py-0.5 text-xs transition-colors hover:border-[#E6C26E] active:translate-y-px"
      style={{
        borderColor: style.border,
        backgroundColor: style.bg,
      }}
    >
      <span
        className="font-pixel-8 text-[9px] uppercase"
        style={{ color: style.badgeText }}
      >
        {tier === 'pro' ? `★ ${tierLabel}` : tier === 'plus' ? `✦ ${tierLabel}` : tierLabel}
      </span>
      {packRuns > 0 && (
        <span className="font-pixel-tabular text-[10px] text-[#7AC77A]">
          +{packRuns}
        </span>
      )}
      <span className="border-l border-[#3A4D41] pl-1.5 font-pixel-12 text-[11px] text-[#E6C26E]">
        {isGuest
          ? pickL('Sign In', '登录')
          : tier === 'pro'
            ? pickL('Plan', '方案')
            : pickL('Upgrade', '升级')}
      </span>
    </button>
  );
}

export default QuotaBadge;
