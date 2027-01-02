'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { t, type LocaleId } from '@/locales/i18n';
import { useMetaStore } from '@/store/useMetaStore';

function getCurrentLocale(): LocaleId {
  try {
    return useMetaStore.getState().settings.locale;
  } catch {
    return 'en-US';
  }
}

export interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export default class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const locale = getCurrentLocale();
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string' && error.trim()
          ? error
          : t(locale, 'error.fallbackMsg');
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[VoxSpire ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const locale = getCurrentLocale();

    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-[#141A16] p-4 text-[#F4E6CC]">
        <div
          role="alert"
          className="w-full max-w-[460px] border-2 border-[#FFD166] bg-[#1F2A22] p-1 text-center"
          style={{ boxShadow: '5px 5px 0 #2A1A14' }}
        >
          <div className="border border-[#5A3D30] bg-[#1F2A22] px-6 py-6">
            <div className="mx-auto flex h-14 w-14 items-center justify-center border-2 border-[#5A3D30] bg-[#141A16]">
              <img
                src="/assets/heroes/acorn_knight_hurt.png"
                alt=""
                width={40}
                height={40}
                className="pixel-art"
              />
            </div>

            <div className="mt-3 font-pixel-8 text-[10px] tracking-widest text-[#F5A84A]">
              {t(locale, 'error.badge')}
            </div>

            <h1 className="mt-1.5 text-xl text-[#FFD166]">
              {t(locale, 'error.title')}
            </h1>

            <p className="mt-2 font-pixel-12 text-xs leading-relaxed text-[#DFC9A4]">
              {t(locale, 'error.desc')}
            </p>

            {this.state.errorMessage && (
              <div className="mt-3 break-words border border-[#5A3D30] bg-[#141A16] px-3 py-2 text-left font-pixel-12 text-[11px] leading-snug text-[#F08A6E]">
                {this.state.errorMessage}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={this.handleReset}
                className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-4 py-2 text-sm text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
                style={{ boxShadow: '2px 2px 0 #141A16' }}
              >
                {t(locale, 'error.recoverBtn')}
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="cursor-pointer border-2 border-[#5A3D30] bg-[#3E2A20] px-4 py-2 text-xs text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
                style={{ boxShadow: '2px 2px 0 #141A16' }}
              >
                {t(locale, 'error.reloadBtn')}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }
}
