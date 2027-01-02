'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  SUBSCRIPTION_PLANS,
  VOICE_PASS_PACKS,
  type PaidPlanTierId,
  type VoicePassPackId,
} from '@/config/plans';
import { useT } from '@/locales/useT';

export interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  /** 'quota_exhausted' shows the smooth zero-pressure Browser Mic fallback CTA. */
  reason?: 'quota_exhausted' | 'upgrade';
  /** Optional callback when player chooses free browser mic fallback. */
  onPlayBrowserMic?: () => void;
}

type CheckoutPayload =
  | { kind: 'subscription'; tier: PaidPlanTierId; interval: 'monthly' }
  | { kind: 'voice_pass'; packId: VoicePassPackId };

export function UpgradeModal({
  open,
  onClose,
  reason = 'upgrade',
  onPlayBrowserMic,
}: UpgradeModalProps) {
  const { isEn, pickL } = useT();
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const plusPlan = SUBSCRIPTION_PLANS.find((p) => p.id === 'plus');
  const proPlan = SUBSCRIPTION_PLANS.find((p) => p.id === 'pro');
  const starterPass = VOICE_PASS_PACKS.find((p) => p.id === 'voice_pass_25');

  const triggerCheckout = async (key: string, payload: CheckoutPayload) => {
    setLoadingKey(key);
    setCheckoutNotice(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        ready?: boolean;
        checkoutUrl?: string;
        priceId?: string;
        reason?: string;
        description?: string;
      } | null;

      if (res.ok && data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (res.ok && data?.ready && data?.priceId) {
        setCheckoutNotice(
          pickL(
            `Paddle Checkout prepared (${data.priceId}). Complete payment on the full pricing page.`,
            `Paddle 结账已就绪（${data.priceId}），请前往完整定价页完成支付。`
          )
        );
        return;
      }

      setCheckoutNotice(
        pickL(
          'Paddle Checkout activates at public launch — your free local & browser mic runs are ready right now!',
          'Paddle 全球收银台将在正式公测上线 —— 你现在就可以免费使用本地与浏览器麦克风畅玩！'
        )
      );
    } catch {
      setCheckoutNotice(
        pickL(
          'Paddle Checkout activates at public launch — your free local & browser mic runs are ready right now!',
          'Paddle 全球收银台将在正式公测上线 —— 你现在就可以免费使用本地与浏览器麦克风畅玩！'
        )
      );
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/88 p-4 text-[#EAE3D2]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[560px] border-2 border-[#E6C26E] bg-[#1C251F]"
        style={{
          boxShadow: 'inset 0 0 0 1px #3A4D41, 6px 6px 0 #151D17',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3A4D41] bg-[#232E27] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="border border-[#E6C26E] bg-[#1C251F] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#E6C26E]">
              {reason === 'quota_exhausted' ? 'QUOTA' : 'CLOUD VOICE'}
            </span>
            <h2
              id="upgrade-modal-title"
              className="truncate font-pixel-12 text-sm font-bold text-[#E6C26E]"
            >
              {reason === 'quota_exhausted'
                ? pickL(
                    'Daily Cloud Voice Runs Used',
                    '今日云端 AI 语音额度已用完'
                  )
                : pickL('Upgrade Cloud AI Voice', '升级云端 AI 语音方案')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={pickL('Close upgrade dialog', '关闭升级窗口')}
            className="cursor-pointer border border-[#4A6152] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[10px] text-[#EAE3D2] hover:border-[#E6C26E] hover:text-[#E6C26E]"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 p-4">
          {reason === 'quota_exhausted' ? (
            <div className="flex flex-col gap-2 border-2 border-[#7AC77A] bg-[#151D17] p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="font-pixel-12 text-xs font-bold text-[#7AC77A]">
                  ✦{' '}
                  {pickL(
                    'Keep Playing Free — No Wait Required',
                    '无需等待，立刻免费继续游玩'
                  )}
                </div>
                <p className="mt-0.5 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
                  {pickL(
                    'Switch to Free Browser Mic for unlimited local voice runs right now, or expand your Cloud AI Voice capacity below.',
                    '立即切换免费浏览器麦克风无限畅玩，或在下方扩展云端 AI 语音额度。'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onPlayBrowserMic?.();
                  onClose();
                }}
                className="shrink-0 cursor-pointer border-2 border-[#7AC77A] bg-[#232E27] px-3.5 py-2 font-pixel-12 text-xs font-bold text-[#7AC77A] hover:bg-[#2F3E34] active:translate-y-px"
                style={{ boxShadow: '2px 2px 0 #141A16' }}
              >
                {pickL('Play Free (Browser Mic)', '免费玩（浏览器麦克风）')}
              </button>
            </div>
          ) : (
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'More daily Cloud AI Voice runs, priority low-latency STT, and deeper AI speech breakdowns. Zero stat or score boosts — 100% fair leaderboard.',
                '解锁更高每日云端语音额度、优先低延迟识别与 AI 表达复盘。绝不卖任何数值与分数加成，全服 100% 公平竞技。'
              )}
            </p>
          )}

          {/* 3 Compact Cards: Plus / Pro / 25-Run AI Voice Pass */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {/* Plus */}
            {plusPlan && (
              <div className="flex flex-col justify-between border-2 border-[#E6C26E] bg-[#232E27] p-3">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-pixel-12 text-xs font-bold text-[#E6C26E]">
                      {isEn ? 'Plus' : plusPlan.nameZh}
                    </span>
                    <span className="border border-[#E6C26E] bg-[#141A16] px-1 py-0.5 font-pixel-8 text-[8px] text-[#E6C26E]">
                      POPULAR
                    </span>
                  </div>
                  <div className="font-pixel-tabular mt-1.5 text-lg font-bold text-[#EAE3D2]">
                    ${plusPlan.monthlyUsd}
                    <span className="font-pixel-12 text-[11px] font-normal text-[#B5C4B9]">
                      {pickL('/mo', '/月')}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 font-pixel-12 text-[11px] leading-relaxed text-[#EAE3D2]">
                    <li>
                      ✓{' '}
                      {pickL(
                        `${plusPlan.quotas.dailyRuns}/day · ${plusPlan.quotas.weeklyRuns}/wk runs`,
                        `每日 ${plusPlan.quotas.dailyRuns} 局 · 每周 ${plusPlan.quotas.weeklyRuns} 局`
                      )}
                    </li>
                    <li>
                      ✓{' '}
                      {pickL('Priority Cloud STT', '优先低延迟云 STT')}
                    </li>
                    <li>
                      ✓{' '}
                      {pickL('AI Speech Breakdown', 'AI 表达力深度复盘')}
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() =>
                    void triggerCheckout('plus', {
                      kind: 'subscription',
                      tier: 'plus',
                      interval: 'monthly',
                    })
                  }
                  className="mt-3 w-full cursor-pointer border-2 border-[#E6C26E] bg-[#1C251F] px-2.5 py-1.5 font-pixel-12 text-xs font-bold text-[#E6C26E] hover:bg-[#2F3E34] disabled:opacity-70"
                >
                  {loadingKey === 'plus'
                    ? pickL('Opening...', '正在打开...')
                    : pickL('Choose Plus', '选择 Plus')}
                </button>
              </div>
            )}

            {/* Pro */}
            {proPlan && (
              <div className="flex flex-col justify-between border-2 border-[#4A6152] bg-[#151D17] p-3">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-pixel-12 text-xs font-bold text-[#7AC77A]">
                      {isEn ? 'Pro' : proPlan.nameZh}
                    </span>
                    <span className="border border-[#7AC77A] bg-[#1C251F] px-1 py-0.5 font-pixel-8 text-[8px] text-[#7AC77A]">
                      PRO
                    </span>
                  </div>
                  <div className="font-pixel-tabular mt-1.5 text-lg font-bold text-[#EAE3D2]">
                    ${proPlan.monthlyUsd}
                    <span className="font-pixel-12 text-[11px] font-normal text-[#B5C4B9]">
                      {pickL('/mo', '/月')}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 font-pixel-12 text-[11px] leading-relaxed text-[#EAE3D2]">
                    <li>
                      ✓{' '}
                      {pickL(
                        `${proPlan.quotas.dailyRuns}/day · ${proPlan.quotas.weeklyRuns}/wk runs`,
                        `每日 ${proPlan.quotas.dailyRuns} 局 · 每周 ${proPlan.quotas.weeklyRuns} 局`
                      )}
                    </li>
                    <li>
                      ✓{' '}
                      {pickL('15-min marathon cap', '单局 15 分钟马拉松上限')}
                    </li>
                    <li>
                      ✓{' '}
                      {pickL('Pro Coach & Crown', 'Pro 口语教练与皇冠')}
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() =>
                    void triggerCheckout('pro', {
                      kind: 'subscription',
                      tier: 'pro',
                      interval: 'monthly',
                    })
                  }
                  className="mt-3 w-full cursor-pointer border-2 border-[#7AC77A] bg-[#1C251F] px-2.5 py-1.5 font-pixel-12 text-xs font-bold text-[#7AC77A] hover:bg-[#232E27] disabled:opacity-70"
                >
                  {loadingKey === 'pro'
                    ? pickL('Opening...', '正在打开...')
                    : pickL('Choose Pro', '选择 Pro')}
                </button>
              </div>
            )}

            {/* 25-Run AI Voice Pass */}
            {starterPass && (
              <div className="flex flex-col justify-between border-2 border-[#4A6152] bg-[#151D17] p-3">
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-pixel-12 text-xs font-bold text-[#EAE3D2]">
                      {pickL('25-Run Pass', '25 局语音包')}
                    </span>
                    <span className="border border-[#4A6152] bg-[#1C251F] px-1 py-0.5 font-pixel-8 text-[8px] text-[#B5C4B9]">
                      ONE-TIME
                    </span>
                  </div>
                  <div className="font-pixel-tabular mt-1.5 text-lg font-bold text-[#EAE3D2]">
                    ${starterPass.priceUsd}
                    <span className="font-pixel-12 text-[11px] font-normal text-[#B5C4B9]">
                      {' '}
                      / {starterPass.runs} {pickL('runs', '局')}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 font-pixel-12 text-[11px] leading-relaxed text-[#EAE3D2]">
                    <li>
                      ✓ {pickL('Never expires', '永不过期')}
                    </li>
                    <li>
                      ✓ {pickL('Used only after plan runs', '仅在日/周额度后消耗')}
                    </li>
                    <li>
                      ✓ {pickL('No subscription needed', '无需订阅，随买随用')}
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={loadingKey !== null}
                  onClick={() =>
                    void triggerCheckout('voice_pass_25', {
                      kind: 'voice_pass',
                      packId: 'voice_pass_25',
                    })
                  }
                  className="mt-3 w-full cursor-pointer border-2 border-[#4A6152] bg-[#232E27] px-2.5 py-1.5 font-pixel-12 text-xs font-bold text-[#EAE3D2] hover:border-[#E6C26E] hover:text-[#E6C26E] disabled:opacity-70"
                >
                  {loadingKey === 'voice_pass_25'
                    ? pickL('Opening...', '正在打开...')
                    : pickL('Buy 25-Run Pass', '购买 25 局包')}
                </button>
              </div>
            )}
          </div>

          {checkoutNotice && (
            <div className="border border-[#E6C26E] bg-[#232E27] px-3 py-2 font-pixel-12 text-xs leading-relaxed text-[#E6C26E]">
              ✦ {checkoutNotice}
            </div>
          )}

          {/* Footer Link */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3A4D41] pt-2.5">
            <span className="font-pixel-12 text-[11px] text-[#B5C4B9]">
              ⚔{' '}
              {pickL(
                'Zero Pay-to-Win · 14-Day Refund Guarantee',
                '零数值付费 · 14 天无理由退款保障'
              )}
            </span>
            <Link
              href="/pricing"
              onClick={onClose}
              className="font-pixel-12 text-xs font-bold text-[#E6C26E] hover:underline"
            >
              {pickL('View Full Pricing →', '查看完整定价 →')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default UpgradeModal;
