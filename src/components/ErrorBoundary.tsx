'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';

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
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string' && error.trim()
          ? error
          : '言灵森林遇到了一阵意料之外的迷雾';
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
              FOREST RECOVERY · 林间自愈屏障
            </div>

            <h1 className="mt-1.5 text-xl text-[#FFD166]">
              言灵之树暂时陷入沉睡
            </h1>

            <p className="mt-2 text-xs leading-relaxed text-[#DFC9A4]">
              刚才的画面渲染遇到了意外波动，你的金币与武器存档仍安全保存在营地木匣中。
            </p>

            {this.state.errorMessage && (
              <div className="mt-3 break-words border border-[#5A3D30] bg-[#141A16] px-3 py-2 text-left font-pixel-8 text-[10px] leading-relaxed text-[#F08A6E]">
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
                🌿 重新唤醒言灵之树
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="cursor-pointer border-2 border-[#5A3D30] bg-[#3E2A20] px-4 py-2 text-xs text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px"
                style={{ boxShadow: '2px 2px 0 #141A16' }}
              >
                刷新页面
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }
}
