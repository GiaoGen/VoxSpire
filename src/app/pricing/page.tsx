'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  SUBSCRIPTION_PLANS,
  VOICE_PASS_PACKS,
  type BillingInterval,
  type PaidPlanTierId,
  type VoicePassPackId,
} from '@/config/plans';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';

type CheckoutPayload =
  | { kind: 'subscription'; tier: PaidPlanTierId; interval: BillingInterval }
  | { kind: 'voice_pass'; packId: VoicePassPackId };

export default function PricingPage() {
  const { locale, isEn, pickL } = useT();
  const updateSettings = useMetaStore((s) => s.updateSettings);
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: 'info' | 'success';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const handleCheckout = async (key: string, payload: CheckoutPayload) => {
    setLoadingKey(key);
    setNotice(null);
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
        environment?: string;
        reason?: string;
      } | null;

      if (res.ok && data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (res.ok && data?.ready && data?.priceId) {
        setNotice({
          tone: 'success',
          text: pickL(
            `Paddle Checkout is ready (${data.environment ?? 'sandbox'} · ${data.priceId}). Sign in to link your purchase to your VoxSpire account.`,
            `Paddle 结账已就绪（${data.environment ?? 'sandbox'} · ${data.priceId}）。登录后即可将权益绑定至你的 VoxSpire 账号。`
          ),
        });
        return;
      }

      setNotice({
        tone: 'info',
        text: pickL(
          'Paddle Checkout activates at public launch — your free local & browser mic runs are ready right now!',
          'Paddle 全球收银台将在正式公测上线 —— 你的免费本地与浏览器麦克风对局现在就已就绪！'
        ),
      });
    } catch {
      setNotice({
        tone: 'info',
        text: pickL(
          'Paddle Checkout activates at public launch — your free local & browser mic runs are ready right now!',
          'Paddle 全球收银台将在正式公测上线 —— 你的免费本地与浏览器麦克风对局现在就已就绪！'
        ),
      });
    } finally {
      setLoadingKey(null);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#141A16] text-[#EAE3D2]">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Top Bar */}
        <header
          className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#4A6152] bg-[#1C251F] px-4 py-3"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 border-2 border-[#3A4D41] bg-[#151D17] px-3 py-1 font-pixel-12 text-xs text-[#E6C26E] transition-colors hover:border-[#E6C26E] hover:bg-[#232E27]"
          >
            <span>←</span>
            <span>{pickL('Back to VoxSpire', '返回 VoxSpire')}</span>
          </Link>

          {/* Monthly / Yearly Toggle Capsule */}
          <div
            role="group"
            aria-label={pickL('Billing interval', '计费周期')}
            className="flex items-center border-2 border-[#4A6152] bg-[#141A16] p-0.5"
          >
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              aria-pressed={interval === 'monthly'}
              className={`cursor-pointer px-3 py-1 font-pixel-12 text-xs transition-colors ${
                interval === 'monthly'
                  ? 'bg-[#232E27] font-bold text-[#E6C26E]'
                  : 'text-[#B5C4B9] hover:text-[#EAE3D2]'
              }`}
            >
              {pickL('Monthly', '按月订阅')}
            </button>
            <button
              type="button"
              onClick={() => setInterval('yearly')}
              aria-pressed={interval === 'yearly'}
              className={`flex cursor-pointer items-center gap-1.5 px-3 py-1 font-pixel-12 text-xs transition-colors ${
                interval === 'yearly'
                  ? 'bg-[#232E27] font-bold text-[#E6C26E]'
                  : 'text-[#B5C4B9] hover:text-[#EAE3D2]'
              }`}
            >
              <span>{pickL('Yearly', '按年订阅')}</span>
              <span className="border border-[#7AC77A] bg-[#1C251F] px-1 py-0.5 font-pixel-8 text-[8px] text-[#7AC77A]">
                {pickL('SAVE 20%', '省 20%')}
              </span>
            </button>
          </div>

          {/* EN | 中 Language Toggle */}
          <div
            role="group"
            aria-label="Language switch"
            className="flex items-center border-2 border-[#4A6152] bg-[#141A16]"
          >
            <button
              type="button"
              onClick={() => updateSettings({ locale: 'en-US' })}
              aria-pressed={isEn}
              className={`cursor-pointer px-2.5 py-1 font-pixel-8 text-[10px] transition-colors ${
                isEn
                  ? 'bg-[#232E27] text-[#E6C26E]'
                  : 'text-[#B5C4B9] hover:text-[#EAE3D2]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ locale: 'zh-CN' })}
              aria-pressed={!isEn}
              className={`cursor-pointer border-l border-[#3A4D41] px-2.5 py-1 font-pixel-12 text-xs transition-colors ${
                !isEn
                  ? 'bg-[#232E27] text-[#E6C26E]'
                  : 'text-[#B5C4B9] hover:text-[#EAE3D2]'
              }`}
            >
              {pickL('中', '中')}
            </button>
          </div>
        </header>

        {/* Hero Heading */}
        <section className="space-y-2 text-center">
          <div className="inline-block border border-[#7AC77A] bg-[#1C251F] px-2.5 py-0.5 font-pixel-8 text-[9px] tracking-widest text-[#7AC77A]">
            {pickL('CLOUD AI VOICE PLANS', '云端 AI 语音方案')}
          </div>
          <h1 className="font-pixel-12 text-2xl font-bold text-[#E6C26E] sm:text-3xl">
            {pickL(
              'Speak Faster. Climb Higher. Pay Only for Cloud Voice.',
              '畅快开麦，攀登语塔 —— 只为云端语音算力付费'
            )}
          </h1>
          <p className="mx-auto max-w-[680px] font-pixel-12 text-xs leading-relaxed text-[#EAE3D2] sm:text-sm">
            {pickL(
              'Start free with daily Cloud AI Voice runs and unlimited Browser Mic fallback. Upgrade anytime for higher daily & weekly quotas, priority low-latency STT, and deeper AI speech coaching.',
              '免费账号即享每日云端 AI 语音对局与无限浏览器麦克风兜底。随时升级解锁更高日/周额度、优先低延迟识别与 AI 表达教练复盘。'
            )}
          </p>
        </section>

        {/* Inline Checkout Preview Notice */}
        {notice && (
          <div
            role="status"
            className={`border-2 px-4 py-3 font-pixel-12 text-xs leading-relaxed ${
              notice.tone === 'success'
                ? 'border-[#7AC77A] bg-[#1C251F] text-[#7AC77A]'
                : 'border-[#E6C26E] bg-[#232E27] text-[#E6C26E]'
            }`}
            style={{ boxShadow: '3px 3px 0 #151D17' }}
          >
            ✦ {notice.text}
          </div>
        )}

        {/* 3 Subscription Plan Cards: Free / Plus / Pro */}
        <section
          aria-label={pickL('Subscription plans', '订阅套餐')}
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isPopular = Boolean(plan.popular);
            const isFree = plan.id === 'free';
            const displayPrice =
              interval === 'yearly' ? plan.yearlyUsd : plan.monthlyUsd;
            const features = isEn ? plan.featuresEn : plan.featuresZh;
            const checkoutKey = `${plan.id}:${interval}`;

            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between border-2 p-5 ${
                  isPopular
                    ? 'border-[#E6C26E] bg-[#232E27]'
                    : 'border-[#4A6152] bg-[#1C251F]'
                }`}
                style={{
                  boxShadow: isPopular
                    ? 'inset 0 0 0 1px #4A6152, 5px 5px 0 #151D17'
                    : '4px 4px 0 #151D17',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className={`font-pixel-12 text-base font-bold ${
                        isPopular
                          ? 'text-[#E6C26E]'
                          : plan.id === 'pro'
                            ? 'text-[#7AC77A]'
                            : 'text-[#EAE3D2]'
                      }`}
                    >
                      {isEn ? plan.nameEn : plan.nameZh}
                    </h2>
                    {isPopular && (
                      <span className="border border-[#E6C26E] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[9px] text-[#E6C26E]">
                        {pickL('MOST POPULAR', '最受欢迎')}
                      </span>
                    )}
                    {plan.id === 'pro' && (
                      <span className="border border-[#7AC77A] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[9px] text-[#7AC77A]">
                        ★ FLAGSHIP
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 font-pixel-12 text-xs leading-relaxed text-[#B5C4B9]">
                    {isEn ? plan.taglineEn : plan.taglineZh}
                  </p>

                  {/* Price */}
                  <div className="mt-4 flex items-baseline gap-1.5 border-y border-[#3A4D41] py-3">
                    <span className="font-pixel-tabular text-3xl font-bold text-[#EAE3D2]">
                      ${displayPrice}
                    </span>
                    <span className="font-pixel-12 text-xs text-[#B5C4B9]">
                      {isFree
                        ? pickL('/ forever', '/ 永久免费')
                        : interval === 'yearly'
                          ? pickL('/ year', '/ 年')
                          : pickL('/ month', '/ 月')}
                    </span>
                    {!isFree && interval === 'yearly' && (
                      <span className="ml-auto border border-[#7AC77A] bg-[#151D17] px-1.5 py-0.5 font-pixel-tabular text-[11px] text-[#7AC77A]">
                        ${(plan.yearlyUsd / 12).toFixed(0)}
                        {pickL('/mo', '/月')}
                      </span>
                    )}
                  </div>

                  {/* Quota Summary Pill */}
                  <div className="mt-3 flex items-center justify-between border border-[#3A4D41] bg-[#151D17] px-3 py-2 font-pixel-12 text-xs">
                    <span className="text-[#B5C4B9]">
                      {pickL('Cloud Voice Quota', '云端语音额度')}
                    </span>
                    <span className="font-pixel-tabular font-bold text-[#E6C26E]">
                      {plan.quotas.dailyRuns}
                      {pickL('/day', '/日')} · {plan.quotas.weeklyRuns}
                      {pickL('/wk', '/周')}
                    </span>
                  </div>

                  {/* Feature List */}
                  <ul className="mt-4 space-y-2 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
                    {features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="mt-0.5 shrink-0 text-[#7AC77A]">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-2">
                  {isFree ? (
                    <Link
                      href="/"
                      className="block w-full border-2 border-[#4A6152] bg-[#151D17] px-4 py-2.5 text-center font-pixel-12 text-xs font-bold text-[#EAE3D2] transition-colors hover:border-[#7AC77A] hover:text-[#7AC77A]"
                    >
                      {pickL('Play Free Now →', '立即免费开玩 →')}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingKey !== null}
                      onClick={() =>
                        void handleCheckout(checkoutKey, {
                          kind: 'subscription',
                          tier: plan.id as PaidPlanTierId,
                          interval,
                        })
                      }
                      className={`w-full cursor-pointer border-2 px-4 py-2.5 font-pixel-12 text-xs font-bold transition-colors active:translate-y-px disabled:cursor-wait disabled:opacity-70 ${
                        isPopular
                          ? 'border-[#E6C26E] bg-[#1C251F] text-[#E6C26E] hover:bg-[#2F3E34]'
                          : 'border-[#7AC77A] bg-[#151D17] text-[#7AC77A] hover:bg-[#232E27]'
                      }`}
                      style={{ boxShadow: '3px 3px 0 #141A16' }}
                    >
                      {loadingKey === checkoutKey
                        ? pickL('Opening Checkout...', '正在打开收银台...')
                        : pickL(
                            `Upgrade to ${plan.nameEn}`,
                            `升级至 ${plan.nameZh}`
                          )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {/* Extra AI Voice Pass Top-Ups */}
        <section
          aria-label={pickL('Extra AI Voice Pass Top-Ups', 'AI 语音加量包')}
          className="border-2 border-[#4A6152] bg-[#1C251F] p-5"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="font-pixel-8 text-[9px] tracking-widest text-[#E6C26E]">
                ONE-TIME TOP-UPS
              </span>
              <h2 className="mt-1 font-pixel-12 text-lg font-bold text-[#EAE3D2]">
                ✦{' '}
                {pickL(
                  'Extra AI Voice Pass Top-Ups',
                  '额外 AI 语音加量包（AI Voice Pass）'
                )}
              </h2>
            </div>
            <p className="font-pixel-12 text-xs text-[#7AC77A]">
              {pickL(
                'Never expires · Used only after daily/weekly plan runs',
                '永不过期 · 仅在每日/每周套餐额度用尽后自动消耗'
              )}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {VOICE_PASS_PACKS.map((pack) => {
              const key = `pass:${pack.id}`;
              return (
                <div
                  key={pack.id}
                  className="flex flex-col justify-between gap-3 border-2 border-[#3A4D41] bg-[#151D17] p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-pixel-12 text-sm font-bold text-[#EAE3D2]">
                        {isEn ? pack.nameEn : pack.nameZh}
                      </h3>
                      {pack.badgeEn && (
                        <span className="border border-[#E6C26E] bg-[#232E27] px-1.5 py-0.5 font-pixel-8 text-[8px] text-[#E6C26E]">
                          {isEn ? pack.badgeEn : pack.badgeZh}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-pixel-12 text-xs leading-relaxed text-[#B5C4B9]">
                      {pickL(
                        `${pack.runs} Cloud AI Voice runs · Never expires · Stays in your account even if you cancel a subscription.`,
                        `含 ${pack.runs} 局云端 AI 语音 · 永不过期 · 即使取消订阅也 100% 永久保留。`
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <div className="font-pixel-tabular text-xl font-bold text-[#E6C26E]">
                        ${pack.priceUsd}
                      </div>
                      <div className="font-pixel-tabular text-[11px] text-[#7AC77A]">
                        {pack.runs} {pickL('Runs', '局')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={loadingKey !== null}
                      onClick={() =>
                        void handleCheckout(key, {
                          kind: 'voice_pass',
                          packId: pack.id as VoicePassPackId,
                        })
                      }
                      className="cursor-pointer border-2 border-[#E6C26E] bg-[#232E27] px-3.5 py-2 font-pixel-12 text-xs font-bold text-[#E6C26E] transition-colors hover:bg-[#2F3E34] active:translate-y-px disabled:opacity-70"
                    >
                      {loadingKey === key
                        ? pickL('Opening...', '打开中...')
                        : pickL('Buy Pass', '购买加量包')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Fair Leaderboard — Zero Pay-to-Win Banner */}
        <section
          aria-label={pickL('Fair leaderboard pledge', '公平竞技承诺')}
          className="border-2 border-[#7AC77A] bg-[#1C251F] p-5"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="font-pixel-8 text-[9px] tracking-widest text-[#7AC77A]">
                COMPETITIVE INTEGRITY PLEDGE
              </div>
              <h2 className="font-pixel-12 text-base font-bold text-[#E6C26E]">
                ⚔{' '}
                {pickL(
                  '100% Fair Global Leaderboard — Zero Pay-to-Win',
                  '100% 公平全球排行榜 —— 绝无 Pay-to-Win'
                )}
              </h2>
              <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
                {pickL(
                  'VoxSpire NEVER sells HP, Attack Power, weapon upgrades, drop rates, or leaderboard score multipliers. Every Free, Plus, and Pro player competes with identical combat math and identical odds.',
                  'VoxSpire 永远不出售生命值、攻击力、武器升级、掉率或排行榜分数倍率。无论 Free、Plus 还是 Pro 玩家，战斗数值与竞技规则 100% 完全一致。'
                )}
              </p>
            </div>
            <div className="shrink-0 border border-[#4A6152] bg-[#151D17] px-3 py-2 font-pixel-12 text-xs text-[#B5C4B9]">
              <div>✓ {pickL('0% Stat Boosts', '0% 数值加成')}</div>
              <div>✓ {pickL('0% Score Multipliers', '0% 分数倍率')}</div>
              <div>✓ {pickL('Paddle Merchant of Record', 'Paddle 全球合规代收税费')}</div>
            </div>
          </div>
        </section>

        {/* Compliance Footer */}
        <footer className="flex flex-col items-center justify-between gap-3 border-t-2 border-[#3A4D41] pt-4 font-pixel-12 text-xs text-[#B5C4B9] sm:flex-row">
          <div>
            {pickL(
              'Billing & global taxes securely handled by Paddle (Merchant of Record).',
              '全球账单与税费由 Paddle（Merchant of Record）安全合规处理。'
            )}
          </div>
          <nav
            aria-label={pickL('Legal links', '法律与合规链接')}
            className="flex flex-wrap items-center gap-4"
          >
            <Link href="/privacy" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Privacy Policy', '隐私政策')}
            </Link>
            <Link href="/terms" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Terms of Service', '服务条款')}
            </Link>
            <Link href="/refund" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Refund Policy', '退款政策')}
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
