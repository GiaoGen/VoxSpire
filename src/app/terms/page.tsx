'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';

export default function TermsPage() {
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

        {/* Main Terms Card */}
        <article
          className="space-y-6 border-2 border-[#4A6152] bg-[#1C251F] p-5 sm:p-7"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <div className="border-b-2 border-[#3A4D41] pb-4">
            <span className="border border-[#E6C26E] bg-[#151D17] px-2 py-0.5 font-pixel-8 text-[9px] text-[#E6C26E]">
              TERMS OF SERVICE
            </span>
            <h1 className="mt-2 font-pixel-12 text-2xl font-bold text-[#E6C26E]">
              {pickL('VoxSpire Terms of Service', 'VoxSpire 服务条款')}
            </h1>
            <p className="mt-1 font-pixel-12 text-xs text-[#B5C4B9]">
              {pickL(
                'Effective Date: January 1, 2026 · By accessing VoxSpire, you agree to these terms.',
                '生效日期：2026 年 1 月 1 日 · 使用 VoxSpire 即表示你同意以下条款。'
              )}
            </p>
          </div>

          {/* Section 1: Fair-Use Quotas */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL(
                '1. Fair-Use Daily & Weekly Cloud Voice Quotas',
                '1. 云端语音公平使用（Fair-Use）每日与每周额度'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'Cloud AI Voice runs consume real-time speech-to-text and AI evaluation compute. To keep VoxSpire fast and sustainable for every player, each tier includes transparent daily and weekly run caps:',
                '云端 AI 语音对局会实时消耗语音识别与 AI 评判算力。为保障所有玩家的流畅体验，各档位均设有透明的每日与每周对局上限：'
              )}
            </p>
            <ul className="space-y-1.5 pl-4 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              <li>
                •{' '}
                {pickL(
                  'Guest Trial: 1 lifetime Cloud AI Voice run (plus unlimited Free Browser Mic).',
                  '游客试玩：1 局终生云端 AI 语音体验（可无限使用免费浏览器麦克风）。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Free Account: 3 runs/day, up to 12 runs/week (10-minute cloud cap per run).',
                  '免费账号：每日 3 局，每周上限 12 局（单局云语音上限 10 分钟）。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'VoxSpire Plus: 12 runs/day, up to 50 runs/week (10-minute cloud cap per run).',
                  'VoxSpire Plus：每日 12 局，每周上限 50 局（单局云语音上限 10 分钟）。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'VoxSpire Pro: 25 runs/day, up to 120 runs/week (15-minute marathon cloud cap per run).',
                  'VoxSpire Pro：每日 25 局，每周上限 120 局（单局马拉松云语音上限 15 分钟）。'
                )}
              </li>
            </ul>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#B5C4B9]">
              {pickL(
                'Automated scraping, audio looping, account sharing, or unattended idle farming to drain Cloud Voice compute violates Fair-Use and may result in temporary throttling or suspension.',
                '严禁使用自动化脚本、循环播放音频、共享账号或挂机脚本消耗云端语音算力，违规者可能被限流或封禁。'
              )}
            </p>
          </section>

          {/* Section 2: Zero Pay-to-Win */}
          <section className="space-y-2 border-2 border-[#7AC77A] bg-[#151D17] p-4">
            <h2 className="font-pixel-12 text-sm font-bold text-[#7AC77A]">
              ⚔{' '}
              {pickL(
                '2. Zero Pay-to-Win Commitment',
                '2. 零数值付费（Zero Pay-to-Win）声明'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'Paid subscriptions (Plus / Pro) and AI Voice Pass top-ups grant Cloud AI Voice compute capacity, priority transcription routing, extended history, AI coaching reports, and cosmetic badges/poster frames only. Paid tiers NEVER provide extra HP, Attack Power, weapon rarity boosts, or leaderboard score multipliers.',
                '付费订阅（Plus / Pro）与 AI 语音加量包仅提供云端语音算力额度、优先转写通道、更长战绩留存、AI 复盘报告与装饰性徽章/海报边框，绝不提供任何血量、攻击力、掉落率或排行榜分数加成。'
              )}
            </p>
          </section>

          {/* Section 3: Anti-Cheat Leaderboard Rules */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL(
                '3. Global Leaderboard & Anti-Cheat Guidelines',
                '3. 全球排行榜与防作弊准则'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'Verified leaderboard submissions are protected by signed single-use run tokens, server-side score math verification, and replay protection. Tampering with client scores, replaying submissions, feeding synthetic bot text/audio, or submitting abusive callsigns/quotes is prohibited. We reserve the right to remove fraudulent or offensive entries without notice.',
                '认证排行榜提交受一次性签名对局令牌、服务端分数一致性校验与防重放机制保护。禁止篡改客户端分数、重复提交战绩、使用机器人合成语音/文本刷榜，或提交辱骂/违法昵称与金句。我们保留在不另行通知的情况下清除违规记录的权利。'
              )}
            </p>
          </section>

          {/* Section 4: Billing & Paddle Merchant of Record */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL(
                '4. Billing, Taxes & Paddle as Merchant of Record',
                '4. 账单、税费与 Paddle（Merchant of Record）'
              )}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'All VoxSpire order processing, payment collection, invoicing, and global VAT/sales tax compliance are handled by Paddle.com as our Merchant of Record. By purchasing a subscription or AI Voice Pass, you also agree to Paddle’s Buyer Terms. Subscriptions renew automatically unless canceled prior to the next billing date.',
                'VoxSpire 的全部订单处理、收款、发票开具及全球增值税/销售税合规均由 Paddle.com 作为 Merchant of Record 全权负责。购买订阅或 AI 语音加量包即表示你同时同意 Paddle 买家条款。订阅在下一计费日前未取消将自动续费。'
              )}
            </p>
          </section>

          {/* Section 5: Contact */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('5. Contact & Updates', '5. 联系方式与条款更新')}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'We may update these Terms as VoxSpire evolves. Material changes will be posted on this page with an updated effective date. For legal or account inquiries, contact support@voxspire.app.',
                '随着 VoxSpire 的持续演进，我们可能会更新本服务条款，重大变更将在此页面公示并更新生效日期。如有任何问题，请联系 support@voxspire.app。'
              )}
            </p>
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
            <Link href="/refund" className="text-[#EAE3D2] hover:text-[#E6C26E] hover:underline">
              {pickL('Refund Policy', '退款政策')}
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
