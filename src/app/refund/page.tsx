'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';

export default function RefundPage() {
  const { locale, isEn, pickL } = useT();
  const updateSettings = useMetaStore((s) => s.updateSettings);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  return (
    <div className="min-h-screen w-full bg-[#141A16] text-[#EAE3D2]">
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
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

          <div className="flex items-center gap-2">
            <Link
              href="/pricing"
              className="border border-[#3A4D41] bg-[#151D17] px-2.5 py-1 font-pixel-12 text-xs text-[#EAE3D2] hover:border-[#E6C26E] hover:text-[#E6C26E]"
            >
              {pickL('Pricing', '定价')}
            </Link>
            <div
              role="group"
              aria-label="Language switch"
              className="flex items-center border-2 border-[#4A6152] bg-[#141A16]"
            >
              <button
                type="button"
                onClick={() => updateSettings({ locale: 'en-US' })}
                aria-pressed={isEn}
                className={`cursor-pointer px-2.5 py-1 font-pixel-8 text-[10px] ${
                  isEn ? 'bg-[#232E27] text-[#E6C26E]' : 'text-[#B5C4B9]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ locale: 'zh-CN' })}
                aria-pressed={!isEn}
                className={`cursor-pointer border-l border-[#3A4D41] px-2.5 py-1 font-pixel-12 text-xs ${
                  !isEn ? 'bg-[#232E27] text-[#E6C26E]' : 'text-[#B5C4B9]'
                }`}
              >
                {pickL('中', '中')}
              </button>
            </div>
          </div>
        </header>

        {/* Main Refund Card */}
        <article
          className="space-y-6 border-2 border-[#4A6152] bg-[#1C251F] p-5 sm:p-7"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <div className="border-b-2 border-[#3A4D41] pb-4">
            <span className="border border-[#7AC77A] bg-[#151D17] px-2 py-0.5 font-pixel-8 text-[9px] text-[#7AC77A]">
              REFUND &amp; CANCELLATION POLICY
            </span>
            <h1 className="mt-2 font-pixel-12 text-2xl font-bold text-[#E6C26E]">
              {pickL(
                'VoxSpire Refund & Cancellation Policy',
                'VoxSpire 退款与取消订阅政策'
              )}
            </h1>
            <p className="mt-1 font-pixel-12 text-xs text-[#B5C4B9]">
              {pickL(
                'Effective Date: January 1, 2026 · Processed securely via Paddle (Merchant of Record)',
                '生效日期：2026 年 1 月 1 日 · 由 Paddle（Merchant of Record）安全处理'
              )}
            </p>
          </div>

          {/* 14-Day Refund Highlight */}
          <div className="border-2 border-[#E6C26E] bg-[#151D17] p-4">
            <div className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              ★{' '}
              {pickL(
                '14-Day No-Questions-Asked Refund Guarantee',
                '14 天无理由全额退款保障'
              )}
            </div>
            <p className="mt-1.5 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'In line with Paddle’s consumer protection standards, you may request a full refund within 14 calendar days of any VoxSpire subscription or AI Voice Pass purchase — no hoops, no interrogation.',
                '遵循 Paddle 全球消费者保护标准，你可以在购买任何 VoxSpire 订阅或 AI 语音加量包后的 14 个自然日内申请全额退款，无需繁琐理由。'
              )}
            </p>
          </div>

          {/* Section 1: Subscriptions */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL(
                '1. Canceling a Subscription Anytime',
                '1. 随时取消订阅（保留权益至当期结束）'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'You can cancel your Plus or Pro subscription at any time with zero cancellation fees via your Paddle receipt link or billing portal. When you cancel, automatic renewal stops immediately and you keep full access to your Plus or Pro Cloud AI Voice quotas until the end of your current paid billing period. After the period ends, your account smoothly returns to the Free tier with all cloud saves and leaderboard records intact.',
                '你可以随时通过 Paddle 账单邮件链接或管理入口取消 Plus / Pro 订阅，无任何违约金。取消后将立即停止自动续费，你仍可完整享有当前计费周期内的全部云端 AI 语音权益直至到期。到期后账号将平滑回到免费版，所有云存档与排行榜记录 100% 保留。'
              )}
            </p>
          </section>

          {/* Section 2: AI Voice Pass Never Expires */}
          <section className="space-y-2 border-2 border-[#7AC77A] bg-[#151D17] p-4">
            <h2 className="font-pixel-12 text-sm font-bold text-[#7AC77A]">
              ✦{' '}
              {pickL(
                '2. Unused AI Voice Passes Never Expire',
                '2. 未使用的 AI 语音加量包永不过期'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'One-time AI Voice Pass top-ups (25-Run or 60-Run packs) NEVER expire and are NEVER cleared when you cancel or downgrade a subscription. They are automatically preserved in your account balance and consumed only after your daily or weekly plan runs are used.',
                '一次性购买的 AI 语音加量包（25 局 / 60 局）永不过期，且绝不会因取消或降级订阅而被清空。它们将永久保留在你的账号余额中，仅在你的每日或每周套餐额度用尽后才会扣减。'
              )}
            </p>
          </section>

          {/* Section 3: How to Request a Refund */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('3. How to Request a Refund', '3. 如何申请退款')}
            </h2>
            <ul className="space-y-1.5 pl-4 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              <li>
                •{' '}
                {pickL(
                  'Email support@voxspire.app with your account email and Paddle order/invoice ID, or reply directly via your Paddle checkout receipt.',
                  '发送你的注册邮箱与 Paddle 订单/发票号至 support@voxspire.app，或直接通过 Paddle 电子收据链接提交退款请求。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Approved refunds are issued back to your original payment method by Paddle, typically arriving within 3–5 business days depending on your card issuer.',
                  '退款获批后将由 Paddle 原路退回至你的原支付方式，通常在 3–5 个工作日内到账（视发卡行处理速度而定）。'
                )}
              </li>
            </ul>
          </section>
        </article>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#3A4D41] pt-4 font-pixel-12 text-xs text-[#B5C4B9]">
          <span>VoxSpire</span>
          <nav className="flex flex-wrap items-center gap-4">
            <Link href="/pricing" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Pricing', '定价')}
            </Link>
            <Link href="/privacy" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Privacy Policy', '隐私政策')}
            </Link>
            <Link href="/terms" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Terms of Service', '服务条款')}
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
