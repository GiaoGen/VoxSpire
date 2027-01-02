'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import type { GameEngineHandle } from '@/game/core/types';
import { t as translateForLocale, type LocaleId } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';

interface MicPermissionGuideProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

interface ErrorGuideCopy {
  title: string;
  detail: string;
  steps: readonly string[];
  accentHex: string;
}

function getErrorCopy(code: string | null, locale: LocaleId): ErrorGuideCopy {
  switch (code) {
    case 'MIC_PERMISSION_DENIED':
      return {
        title: translateForLocale(locale, 'micGuide.deniedTitle'),
        detail: translateForLocale(locale, 'micGuide.deniedSummary'),
        steps: [
          translateForLocale(locale, 'micGuide.deniedStep1'),
          translateForLocale(locale, 'micGuide.deniedStep2'),
          translateForLocale(locale, 'micGuide.deniedStep3'),
        ],
        accentHex: '#F08A6E',
      };
    case 'MIC_NOT_FOUND':
      return {
        title: translateForLocale(locale, 'micGuide.notFoundTitle'),
        detail: translateForLocale(locale, 'micGuide.notFoundSummary'),
        steps: [
          translateForLocale(locale, 'micGuide.notFoundStep1'),
          translateForLocale(locale, 'micGuide.notFoundStep2'),
          translateForLocale(locale, 'micGuide.notFoundStep3'),
        ],
        accentHex: '#FFD166',
      };
    case 'MIC_UNSUPPORTED':
      return {
        title: translateForLocale(locale, 'micGuide.unsupportedTitle'),
        detail: translateForLocale(locale, 'micGuide.unsupportedSummary'),
        steps: [
          translateForLocale(locale, 'micGuide.unsupportedStep1'),
          translateForLocale(locale, 'micGuide.unsupportedStep2'),
          translateForLocale(locale, 'micGuide.unsupportedStep3'),
        ],
        accentHex: '#F5A84A',
      };
    default:
      return {
        title: translateForLocale(locale, 'micGuide.defaultTitle'),
        detail: translateForLocale(locale, 'micGuide.defaultSummary'),
        steps: [
          translateForLocale(locale, 'micGuide.defaultStep1'),
          translateForLocale(locale, 'micGuide.defaultStep2'),
          translateForLocale(locale, 'micGuide.defaultStep3'),
        ],
        accentHex: '#B5CF6A',
      };
  }
}

export default function MicPermissionGuide({
  engineRef,
}: MicPermissionGuideProps) {
  const micGuideOpen = useGameStore((s) => s.micGuideOpen);

  if (!micGuideOpen) return null;

  return <MicPermissionGuideDialog engineRef={engineRef} />;
}

interface MicPermissionGuideDialogProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

function MicPermissionGuideDialog({
  engineRef,
}: MicPermissionGuideDialogProps) {
  const setMicGuideOpen = useGameStore((s) => s.setMicGuideOpen);
  const setDebugBarOpen = useGameStore((s) => s.setDebugBarOpen);
  const snapshot = useGameStore((s) => s.snapshot);
  const { locale, t } = useT();

  const [retrying, setRetrying] = useState(false);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMicGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setMicGuideOpen]);

  const copy = getErrorCopy(snapshot.micErrorCode, locale);

  const handleRetryMic = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const ok = await engineRef.current?.setVoiceInputSource('mic');
      if (ok) {
        setMicGuideOpen(false);
      }
    } finally {
      setRetrying(false);
    }
  };

  const handleUseMock = () => {
    void engineRef.current?.setVoiceInputSource('mock');
    setDebugBarOpen(true);
    setMicGuideOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('micGuide.aria')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/85 p-4 text-[#F4E6CC]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setMicGuideOpen(false);
      }}
    >
      <div
        className="w-full max-w-[500px] border-2 border-[#FFD166] bg-[#1F2A22] text-xs"
        style={{ boxShadow: '6px 6px 0 #2A1A14' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#3B2621] bg-[#3B2621] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <img
              src="/assets/ui/icon_mic.png"
              alt=""
              width={16}
              height={16}
              className="pixel-art shrink-0"
            />
            <h2 className="text-sm text-[#FFD166]">{t('micGuide.header')}</h2>
          </div>
          <button
            type="button"
            onClick={() => setMicGuideOpen(false)}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            title={t('runSetup.closeEscTitle')}
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 p-4">
          {/* Status / Error Box */}
          <div
            className="border-2 bg-[#141A16] p-3"
            style={{ borderColor: copy.accentHex }}
          >
            <div
              className="text-sm leading-snug"
              style={{ color: copy.accentHex }}
            >
              {copy.title}
            </div>
            <p className="mt-1.5 font-pixel-12 text-xs leading-relaxed text-[#DFC9A4]">
              {copy.detail}
            </p>
            <ul className="mt-2 space-y-1 font-pixel-12 text-xs leading-snug text-[#F4E6CC]">
              {copy.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="font-pixel-8 text-[10px] text-[#FFD166]">
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Headphone Recommendation Tip */}
          <div className="flex items-center gap-2 border-2 border-[#5F94B8] bg-[#34506A]/65 px-3 py-2 font-pixel-12 text-xs text-[#E4F6FA]">
            <span className="inline-block h-2.5 w-2.5 shrink-0 bg-[#FFD166]" />
            <span>
              <strong>{t('micGuide.headphoneTip')}</strong>
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#3B2621] pt-3">
            <button
              type="button"
              onClick={handleUseMock}
              className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-3 py-1.5 text-xs text-[#DFC9A4] hover:border-[#DFC9A4] hover:text-[#FFF8E7]"
            >
              {t('micGuide.useMock')}
            </button>

            <button
              type="button"
              onClick={() => void handleRetryMic()}
              disabled={retrying}
              className="cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-3 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px disabled:opacity-60"
            >
              {retrying ? t('micGuide.retrying') : t('micGuide.retryMic')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
