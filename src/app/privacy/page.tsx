'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useT } from '@/locales/useT';
import { useMetaStore } from '@/store/useMetaStore';

export default function PrivacyPage() {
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

        {/* Main Document Card */}
        <article
          className="space-y-6 border-2 border-[#4A6152] bg-[#1C251F] p-5 sm:p-7"
          style={{ boxShadow: '4px 4px 0 #151D17' }}
        >
          <div className="border-b-2 border-[#3A4D41] pb-4">
            <span className="border border-[#7AC77A] bg-[#151D17] px-2 py-0.5 font-pixel-8 text-[9px] text-[#7AC77A]">
              PRIVACY POLICY
            </span>
            <h1 className="mt-2 font-pixel-12 text-2xl font-bold text-[#E6C26E]">
              {pickL('VoxSpire Privacy Policy', 'VoxSpire 隐私政策')}
            </h1>
            <p className="mt-1 font-pixel-12 text-xs text-[#B5C4B9]">
              {pickL(
                'Effective Date: January 1, 2026 · Applies to voxspire.app and related web services',
                '生效日期：2026 年 1 月 1 日 · 适用于 voxspire.app 及相关网页服务'
              )}
            </p>
          </div>

          {/* Core Voice Privacy Highlight Box */}
          <div className="border-2 border-[#7AC77A] bg-[#151D17] p-4">
            <div className="font-pixel-12 text-sm font-bold text-[#7AC77A]">
              ✦{' '}
              {pickL(
                'Voice Privacy Guarantee: Audio is transcribed in real time and NEVER stored on our servers.',
                '语音隐私核心承诺：你的语音仅作实时转写，绝不在我们的服务器上保存任何录音文件。'
              )}
            </div>
            <p className="mt-1.5 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'When you play VoxSpire with Cloud AI Voice, short audio chunks are streamed strictly for live speech-to-text transcription and immediately discarded in memory. We do not archive, replay, sell, or train AI models on your voice recordings.',
                '当你使用云端 AI 语音游玩 VoxSpire 时，短音频片段仅用于即时语音转文字并在内存中立即丢弃。我们绝不归档、回放、出售你的录音，也不会用你的录音训练任何模型。'
              )}
            </p>
          </div>

          {/* Section 1 */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('1. Information We Collect', '1. 我们收集的信息')}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'We keep data collection minimal and strictly limited to operating VoxSpire:',
                '我们坚持最小化数据收集原则，仅收集维持 VoxSpire 正常运行所需的必要信息：'
              )}
            </p>
            <ul className="space-y-1.5 pl-4 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              <li>
                •{' '}
                {pickL(
                  'Account Identity: When you sign in via Google OAuth (openid, email, profile scopes only), GitHub OAuth, or Email 6-Digit OTP, we store your email address, display name, and avatar URL to authenticate your account.',
                  '登录基础信息：当你通过 Google OAuth（仅申请 openid、email、profile 最小权限）、GitHub OAuth 或邮箱 6 位验证码登录时，我们仅保存你的邮箱、昵称与头像链接用于身份验证。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Gameplay Scores & Featured Quotes: Final run scores, hero/weapon build metadata, leaderboard rank, and up to 3 short featured quote snippets from your completed run so you can view history and share posters.',
                  '战绩与精选金句：对局分数、英雄与武器配置、排行榜名次，以及单局最多 3 条精选短金句，用于战绩回溯与结算海报生成。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Cloud Saves & Usage Quotas: Your unlocked progression state, active subscription tier, and daily/weekly Cloud Voice run counters.',
                  '云存档与额度计数：你的局外成长存档、当前订阅档位以及每日/每周云端语音使用计数。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Guest Sessions: Guests playing without sign-in receive a random browser ID and a signed HttpOnly cookie to protect trial scores until you optionally claim them.',
                  '游客会话：未登录游客仅生成随机标识与签名 HttpOnly Cookie，用于保护试玩成绩并在你自愿登录时认领。'
                )}
              </li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('2. How We Process Voice & AI Requests', '2. 语音与 AI 请求的处理方式')}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'In Free Browser Mic mode, speech recognition runs directly in your browser. In Cloud AI Voice mode, transient audio buffers are sent to our speech-to-text providers (such as Deepgram or Groq Whisper) purely to return live text, and short text transcripts are sent to our AI judge models to compute combat triggers and end-of-run summaries. Neither raw audio nor full session transcripts are permanently retained.',
                '在免费浏览器麦克风模式下，语音识别完全在你的浏览器本地运行。在云端 AI 语音模式下，临时音频缓冲仅发送至语音识别服务商（如 Deepgram 或 Groq Whisper）换取实时文本，短文本交由 AI 裁判模型计算战斗触发与结算评语。原始音频与完整逐字稿均不作永久留存。'
              )}
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('3. Third-Party Infrastructure & Billing', '3. 第三方基础设施与支付')}
            </h2>
            <ul className="space-y-1.5 pl-4 font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              <li>
                •{' '}
                {pickL(
                  'Database & Auth: Supabase (PostgreSQL with Row Level Security) stores account records, cloud saves, and verified leaderboard entries.',
                  '数据库与认证：使用 Supabase（启用行级安全策略的 PostgreSQL）存储账号信息、云存档与认证排行榜记录。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Payments: Paddle acts as our Merchant of Record. VoxSpire never sees or stores your full credit card number or banking credentials.',
                  '支付处理：由 Paddle 作为 Merchant of Record 处理全球支付与税费。VoxSpire 永远不会接触或存储你的完整银行卡号与支付凭据。'
                )}
              </li>
              <li>
                •{' '}
                {pickL(
                  'Bot Protection: Cloudflare Turnstile may verify guest sessions to prevent automated abuse without invasive tracking cookies.',
                  '防刷保护：可能使用 Cloudflare Turnstile 校验游客会话以防自动化滥用，不使用侵入式广告追踪 Cookie。'
                )}
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('4. Account & Data Deletion', '4. 账号与数据删除')}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'You own your data. You may request full deletion of your VoxSpire account, cloud saves, and leaderboard entries at any time by emailing privacy@voxspire.app from your registered email address (or using the in-app account deletion option when signed in). Verified requests are permanently completed within 30 days, except billing tax records that Paddle is legally required to retain.',
                '你完全掌控自己的数据。你可以随时使用注册邮箱发送邮件至 privacy@voxspire.app（或在登录后使用应用内注销入口）申请永久删除你的 VoxSpire 账号、云存档与排行榜记录。除 Paddle 依法须留存的税务账单记录外，经核实的删除请求将在 30 天内彻底完成。'
              )}
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-2">
            <h2 className="font-pixel-12 text-sm font-bold text-[#E6C26E]">
              {pickL('5. Contact Us', '5. 联系我们')}
            </h2>
            <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
              {pickL(
                'Questions about privacy or Google OAuth data usage? Contact us at privacy@voxspire.app.',
                '如对隐私政策或 Google OAuth 数据使用有任何疑问，请联系 privacy@voxspire.app。'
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
