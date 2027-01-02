'use client';

import React, { useEffect, useState } from 'react';
import { useT } from '@/locales/useT';

export interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  /** Optional contextual prompt shown under the title (e.g. from SummaryView guest bar). */
  subtitle?: string;
  /** Called after successful email OTP verification so parent can refresh quota/session. */
  onAuthSuccess?: () => void;
}

type OtpStep = 'collapsed' | 'enter_email' | 'enter_code' | 'verified';

export function AuthModal({
  open,
  onClose,
  subtitle,
  onAuthSuccess,
}: AuthModalProps) {
  const { pickL } = useT();
  const [otpStep, setOtpStep] = useState<OtpStep>('collapsed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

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

  const handleClose = () => {
    setNotice(null);
    setBusy(false);
    onClose();
  };

  if (!open) return null;

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setNotice({
        tone: 'error',
        text: pickL(
          'Please enter a valid email address.',
          '请输入有效的电子邮箱地址。'
        ),
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', email: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
      } | null;

      if (!res.ok || data?.ok === false) {
        setNotice({
          tone: 'info',
          text:
            data?.message ||
            pickL(
              'Email sign-in activates once cloud auth is configured. You can keep playing locally right now!',
              '云端登录配置完成后即可使用邮箱验证码登录，现在可直接本地畅玩！'
            ),
        });
        return;
      }

      setOtpStep('enter_code');
      setNotice({
        tone: 'success',
        text: pickL(
          `6-digit code sent to ${trimmed}. Check your inbox.`,
          `6 位验证码已发送至 ${trimmed}，请查收邮件。`
        ),
      });
    } catch {
      setNotice({
        tone: 'info',
        text: pickL(
          'Could not reach the auth service right now. Local & browser mic runs remain ready!',
          '暂时无法连接认证服务，本地与浏览器麦克风对局仍可正常游玩！'
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\s+/g, '');
    if (cleanCode.length !== 6) {
      setNotice({
        tone: 'error',
        text: pickL(
          'Enter the 6-digit code from your email.',
          '请输入邮件中的 6 位数字验证码。'
        ),
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          email: email.trim(),
          code: cleanCode,
          token: cleanCode,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
      } | null;

      if (!res.ok || data?.ok === false) {
        setNotice({
          tone: 'error',
          text:
            data?.message ||
            pickL(
              'Invalid or expired code. Please try again.',
              '验证码无效或已过期，请重试。'
            ),
        });
        return;
      }

      setOtpStep('verified');
      setNotice({
        tone: 'success',
        text: pickL(
          'Signed in! Your cloud saves and 3 free daily runs are ready.',
          '登录成功！云存档与每日 3 局免费云端语音已就绪。'
        ),
      });
      onAuthSuccess?.();
    } catch {
      setNotice({
        tone: 'error',
        text: pickL(
          'Verification failed due to a network error. Please retry.',
          '网络异常导致验证失败，请稍后重试。'
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/88 p-4 text-[#EAE3D2]"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="w-full max-w-[440px] border-2 border-[#E6C26E] bg-[#1C251F]"
        style={{
          boxShadow: 'inset 0 0 0 1px #3A4D41, 6px 6px 0 #151D17',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3A4D41] bg-[#232E27] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="border border-[#7AC77A] bg-[#1C251F] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#7AC77A]">
              AUTH
            </span>
            <h2
              id="auth-modal-title"
              className="truncate font-pixel-12 text-sm font-bold text-[#E6C26E]"
            >
              {pickL('Sign In to VoxSpire', '登录 VoxSpire')}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={pickL('Close sign-in dialog', '关闭登录窗口')}
            className="cursor-pointer border border-[#4A6152] bg-[#141A16] px-2 py-0.5 font-pixel-8 text-[10px] text-[#EAE3D2] hover:border-[#E6C26E] hover:text-[#E6C26E]"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 p-4">
          <p className="font-pixel-12 text-xs leading-relaxed text-[#EAE3D2]">
            {subtitle ||
              pickL(
                'Unlock 3 free Cloud AI Voice runs daily, sync your scores to the Global Leaderboard, and auto-claim your Guest Trial records.',
                '解锁每日 3 局免费云端 AI 语音、同步全球认证排行榜，并自动认领你的游客试玩成绩。'
              )}
          </p>

          {/* OAuth Providers */}
          <div className="space-y-2">
            <a
              href="/api/auth/oauth?provider=google"
              className="flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-[#E6C26E] bg-[#232E27] px-4 py-2.5 font-pixel-12 text-xs font-bold text-[#EAE3D2] transition-colors hover:bg-[#2F3E34] hover:text-[#E6C26E] active:translate-y-px"
              style={{ boxShadow: '3px 3px 0 #141A16' }}
            >
              <span className="border border-[#E6C26E] bg-[#141A16] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#E6C26E]">
                G
              </span>
              <span>{pickL('Continue with Google', '使用 Google 账号继续')}</span>
            </a>

            <a
              href="/api/auth/oauth?provider=github"
              className="flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-[#4A6152] bg-[#151D17] px-4 py-2.5 font-pixel-12 text-xs font-bold text-[#EAE3D2] transition-colors hover:border-[#7AC77A] hover:bg-[#232E27] active:translate-y-px"
              style={{ boxShadow: '3px 3px 0 #141A16' }}
            >
              <span className="border border-[#7AC77A] bg-[#1C251F] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#7AC77A]">
                GH
              </span>
              <span>{pickL('Continue with GitHub', '使用 GitHub 账号继续')}</span>
            </a>
          </div>

          {/* Divider */}
          <div className="flex items-center gap-2 py-0.5">
            <div className="h-px flex-1 bg-[#3A4D41]" />
            <span className="font-pixel-8 text-[9px] text-[#7AC77A]">
              {pickL('OR', '或')}
            </span>
            <div className="h-px flex-1 bg-[#3A4D41]" />
          </div>

          {/* Expandable Email 6-Digit Code */}
          {otpStep === 'collapsed' ? (
            <button
              type="button"
              onClick={() => {
                setOtpStep('enter_email');
                setNotice(null);
              }}
              className="flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-[#3A4D41] bg-[#141A16] px-4 py-2 font-pixel-12 text-xs text-[#EAE3D2] transition-colors hover:border-[#E6C26E] hover:text-[#E6C26E]"
            >
              <span>✉</span>
              <span>{pickL('Email 6-Digit Code', '邮箱 6 位验证码登录')}</span>
            </button>
          ) : otpStep === 'enter_email' ? (
            <form
              onSubmit={handleSendCode}
              className="space-y-2 border-2 border-[#3A4D41] bg-[#151D17] p-3"
            >
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-otp-email"
                  className="font-pixel-8 text-[9px] text-[#E6C26E]"
                >
                  {pickL('EMAIL 6-DIGIT CODE', '邮箱 6 位验证码')}
                </label>
                <button
                  type="button"
                  onClick={() => setOtpStep('collapsed')}
                  className="cursor-pointer font-pixel-12 text-[11px] text-[#7AC77A] hover:underline"
                >
                  {pickL('Cancel', '收起')}
                </button>
              </div>
              <input
                id="auth-otp-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full border-2 border-[#4A6152] bg-[#141A16] px-2.5 py-2 font-pixel-12 text-xs text-[#EAE3D2] placeholder-[#7C8F82] focus:border-[#E6C26E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full cursor-pointer border-2 border-[#7AC77A] bg-[#232E27] px-3 py-2 font-pixel-12 text-xs font-bold text-[#7AC77A] hover:bg-[#2F3E34] disabled:cursor-wait disabled:opacity-70"
              >
                {busy
                  ? pickL('Sending code...', '正在发送验证码...')
                  : pickL('Send 6-Digit Code', '发送 6 位验证码')}
              </button>
            </form>
          ) : otpStep === 'enter_code' ? (
            <form
              onSubmit={handleVerifyCode}
              className="space-y-2 border-2 border-[#7AC77A] bg-[#151D17] p-3"
            >
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-otp-code"
                  className="font-pixel-8 text-[9px] text-[#7AC77A]"
                >
                  {pickL('ENTER 6-DIGIT CODE', '输入 6 位验证码')}
                </label>
                <button
                  type="button"
                  onClick={() => setOtpStep('enter_email')}
                  className="cursor-pointer font-pixel-12 text-[11px] text-[#E6C26E] hover:underline"
                >
                  {pickL('Change email', '更换邮箱')}
                </button>
              </div>
              <input
                id="auth-otp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                }
                placeholder="123456"
                className="font-pixel-tabular w-full border-2 border-[#4A6152] bg-[#141A16] px-2.5 py-2 text-center text-sm tracking-[0.35em] text-[#E6C26E] placeholder-[#7C8F82] focus:border-[#E6C26E] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full cursor-pointer border-2 border-[#E6C26E] bg-[#232E27] px-3 py-2 font-pixel-12 text-xs font-bold text-[#E6C26E] hover:bg-[#2F3E34] disabled:cursor-wait disabled:opacity-70"
              >
                {busy
                  ? pickL('Verifying...', '正在验证...')
                  : pickL('Verify & Sign In', '验证并登录')}
              </button>
            </form>
          ) : (
            <div className="border-2 border-[#7AC77A] bg-[#151D17] p-3 text-center">
              <p className="font-pixel-12 text-xs font-bold text-[#7AC77A]">
                ✓ {pickL('Signed in successfully!', '登录成功！')}
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="mt-2 cursor-pointer border border-[#E6C26E] bg-[#232E27] px-4 py-1 font-pixel-12 text-xs text-[#E6C26E] hover:bg-[#2F3E34]"
              >
                {pickL('Back to Game', '返回游戏')}
              </button>
            </div>
          )}

          {/* Status / Error Notice */}
          {notice && (
            <div
              className={`border px-3 py-2 font-pixel-12 text-xs leading-relaxed ${
                notice.tone === 'error'
                  ? 'border-[#E07A5F] bg-[#36201D] text-[#EAE3D2]'
                  : notice.tone === 'success'
                    ? 'border-[#7AC77A] bg-[#1E3125] text-[#EAE3D2]'
                    : 'border-[#E6C26E] bg-[#2A281D] text-[#EAE3D2]'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Privacy Trust Footer */}
          <div className="border-t border-[#3A4D41] pt-2.5 text-center font-pixel-12 text-[11px] leading-relaxed text-[#B5C4B9]">
            ✦{' '}
            {pickL(
              'Audio is transcribed live and never stored. Only your score & top quotes are saved.',
              '语音仅实时转写、绝不存储录音。服务器仅保存你的分数与精选金句。'
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuthModal;
