'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import type { GameEngineHandle } from '@/game/core/types';
import { DEFAULT_BYOK_CONFIG, useGameStore } from '@/store/useGameStore';

interface MicPermissionGuideProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

interface ErrorGuideCopy {
  title: string;
  detail: string;
  steps: readonly string[];
  accentHex: string;
}

function getErrorCopy(code: string | null): ErrorGuideCopy {
  switch (code) {
    case 'MIC_PERMISSION_DENIED':
      return {
        title: '麦克风权限被拒绝（MIC_PERMISSION_DENIED）',
        detail:
          '浏览器当前阻止了本页面访问麦克风，因此无法采集真实语音。你可以授权后重试，或直接使用文本模拟模式体验全部战斗与蓄力机制。',
        steps: [
          'Safari：打开顶部菜单「Safari 浏览器 → 此网站的设置」，将「麦克风」设为「允许」；',
          'Chrome / Edge：点击地址栏左侧「锁形 / 站点设置」图标，将「麦克风」设为「允许」；',
          '若 macOS 仍拦截，请检查「系统设置 → 隐私与安全性 → 麦克风」并点击下方「重试开启麦克风」。',
        ],
        accentHex: '#F08A6E',
      };
    case 'MIC_NOT_FOUND':
      return {
        title: '未检测到麦克风设备（MIC_NOT_FOUND）',
        detail:
          '系统未找到可用的音频输入设备。请检查麦克风或耳机连接，或者先使用文本模拟模式游玩。',
        steps: [
          '确认耳机/外接麦克风已正确插入并在系统声音设置中启用；',
          '若使用蓝牙耳机，确认输入设备已切换至免提/麦克风通道；',
          '连接完成后点击「重试开启麦克风」。',
        ],
        accentHex: '#FFD166',
      };
    case 'MIC_UNSUPPORTED':
      return {
        title: '当前环境不支持麦克风采集（MIC_UNSUPPORTED）',
        detail:
          '浏览器需要安全上下文（localhost 或 HTTPS）及 Web Audio / MediaDevices 支持才能开启实时语音识别。',
        steps: [
          '请使用最新桌面版 Chrome / Edge / Safari；',
          '确认通过 localhost 或 HTTPS 打开页面；',
          '若处于受限预览环境，请直接继续使用文本模拟模式。',
        ],
        accentHex: '#F5A84A',
      };
    default:
      return {
        title: '真实麦克风与 BYOK 语音识别配置',
        detail:
          '开启真实麦克风即可「开口 ≤50ms 发声波弹 + 实时转字弹」；若服务端未配置默认 Key，可在此填写你自己的 SiliconFlow / OpenAI 兼容 STT Key。',
        steps: [
          '支持 16kHz 本地 VAD 切段、200ms 前置缓冲与 150ms 回声防护；',
          '按住 Space 时缓思考，解锁「屏息咏唱」后按住 Space 可蓄力最长 12s；',
          '无 API Key 时亦可随时切换至文本模拟模式完整体验。',
        ],
        accentHex: '#B5CF6A',
      };
  }
}

export default function MicPermissionGuide({
  engineRef,
}: MicPermissionGuideProps) {
  const micGuideOpen = useGameStore((s) => s.micGuideOpen);
  const byok = useGameStore((s) => s.byok);

  if (!micGuideOpen) return null;

  return (
    <MicPermissionGuideDialog
      engineRef={engineRef}
      initialApiKey={byok.apiKey}
      initialBaseUrl={byok.baseUrl || DEFAULT_BYOK_CONFIG.baseUrl}
      initialSttModel={byok.sttModel || DEFAULT_BYOK_CONFIG.sttModel}
      initialLlmModelFast={
        byok.llmModelFast ||
        DEFAULT_BYOK_CONFIG.llmModelFast ||
        'Qwen/Qwen2.5-14B-Instruct'
      }
      initialLlmModelSmart={
        byok.llmModelSmart ||
        DEFAULT_BYOK_CONFIG.llmModelSmart ||
        'deepseek-ai/DeepSeek-V3'
      }
    />
  );
}

interface MicPermissionGuideDialogProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
  initialApiKey: string;
  initialBaseUrl: string;
  initialSttModel: string;
  initialLlmModelFast: string;
  initialLlmModelSmart: string;
}

function MicPermissionGuideDialog({
  engineRef,
  initialApiKey,
  initialBaseUrl,
  initialSttModel,
  initialLlmModelFast,
  initialLlmModelSmart,
}: MicPermissionGuideDialogProps) {
  const setMicGuideOpen = useGameStore((s) => s.setMicGuideOpen);
  const setDebugBarOpen = useGameStore((s) => s.setDebugBarOpen);
  const setByok = useGameStore((s) => s.setByok);
  const snapshot = useGameStore((s) => s.snapshot);

  const [apiKey, setApiKey] = useState(initialApiKey);
  const [baseUrl, setBaseUrl] = useState(initialBaseUrl);
  const [sttModel, setSttModel] = useState(initialSttModel);
  const [llmModelFast, setLlmModelFast] = useState(initialLlmModelFast);
  const [llmModelSmart, setLlmModelSmart] = useState(initialLlmModelSmart);
  const [savedBanner, setSavedBanner] = useState(false);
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

  const copy = getErrorCopy(snapshot.micErrorCode);

  const commitByok = () => {
    const next = {
      apiKey: apiKey.trim(),
      baseUrl: baseUrl.trim() || DEFAULT_BYOK_CONFIG.baseUrl,
      sttModel: sttModel.trim() || DEFAULT_BYOK_CONFIG.sttModel,
      llmModelFast:
        llmModelFast.trim() ||
        DEFAULT_BYOK_CONFIG.llmModelFast ||
        'Qwen/Qwen2.5-14B-Instruct',
      llmModelSmart:
        llmModelSmart.trim() ||
        DEFAULT_BYOK_CONFIG.llmModelSmart ||
        'deepseek-ai/DeepSeek-V3',
    };
    setByok(next);
    engineRef.current?.setByokConfig(next);
    return next;
  };

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault();
    commitByok();
    setSavedBanner(true);
  };

  const handleRetryMic = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      commitByok();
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
      aria-label="麦克风权限与 BYOK STT 配置"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/85 p-4 text-[#F4E6CC]"
    >
      <div
        className="w-full max-w-[520px] border-2 border-[#FFD166] bg-[#1F2A22] text-xs"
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
            <h2 className="text-sm text-[#FFD166]">
              真实语音接入 & BYOK 配置
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setMicGuideOpen(false)}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
            title="关闭窗口 (Esc)"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[80vh] space-y-3 overflow-y-auto p-4">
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
            <p className="mt-1.5 leading-relaxed text-[#DFC9A4]">
              {copy.detail}
            </p>
            <ul className="mt-2 space-y-1 text-[#F4E6CC]">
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
          <div className="flex items-center gap-2 border-2 border-[#5F94B8] bg-[#34506A]/65 px-3 py-2 text-[#E4F6FA]">
            <span className="inline-block h-2.5 w-2.5 shrink-0 bg-[#FFD166]" />
            <span>
              <strong>推荐佩戴耳机，避免扬声器外放 BGM 触发回声</strong>
            </span>
          </div>

          {/* Optional BYOK STT Configuration */}
          <form
            onSubmit={handleSaveByok}
            className="space-y-2.5 border-2 border-[#3B2621] bg-[#141A16] p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#FFD166]">
                可选 · BYOK STT & LLM 配置（自带 API Key）
              </span>
              <span className="font-pixel-8 text-[10px] text-[#B8946A]">
                LOCALSTORAGE ONLY
              </span>
            </div>

            <div className="space-y-2">
              <label className="block">
                <span className="mb-1 block font-pixel-8 text-[10px] text-[#DFC9A4]">
                  API KEY
                </span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value);
                    setSavedBanner(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape') e.stopPropagation();
                  }}
                  placeholder="sk-...（留空时使用服务端默认环境 Key）"
                  autoComplete="off"
                  className="h-8 w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-pixel-8 text-[10px] text-[#DFC9A4]">
                    BASE URL
                  </span>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value);
                      setSavedBanner(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') e.stopPropagation();
                    }}
                    placeholder={DEFAULT_BYOK_CONFIG.baseUrl}
                    className="h-8 w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block font-pixel-8 text-[10px] text-[#DFC9A4]">
                    STT MODEL
                  </span>
                  <input
                    type="text"
                    value={sttModel}
                    onChange={(e) => {
                      setSttModel(e.target.value);
                      setSavedBanner(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') e.stopPropagation();
                    }}
                    placeholder={DEFAULT_BYOK_CONFIG.sttModel}
                    className="h-8 w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block font-pixel-8 text-[10px] text-[#DFC9A4]">
                    LLM FAST MODEL
                  </span>
                  <input
                    type="text"
                    value={llmModelFast}
                    onChange={(e) => {
                      setLlmModelFast(e.target.value);
                      setSavedBanner(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') e.stopPropagation();
                    }}
                    placeholder={
                      DEFAULT_BYOK_CONFIG.llmModelFast ??
                      'Qwen/Qwen2.5-14B-Instruct'
                    }
                    className="h-8 w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block font-pixel-8 text-[10px] text-[#DFC9A4]">
                    LLM SMART MODEL
                  </span>
                  <input
                    type="text"
                    value={llmModelSmart}
                    onChange={(e) => {
                      setLlmModelSmart(e.target.value);
                      setSavedBanner(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') e.stopPropagation();
                    }}
                    placeholder={
                      DEFAULT_BYOK_CONFIG.llmModelSmart ??
                      'deepseek-ai/DeepSeek-V3'
                    }
                    className="h-8 w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            <p className="leading-relaxed text-[11px] text-[#B8946A]">
              隐私说明：你的 API Key 仅保存在当前浏览器{' '}
              <code className="text-[#DFC9A4]">localStorage</code>{' '}
              中，可同时驱动 <code className="text-[#DFC9A4]">/api/stt</code>、
              <code className="text-[#DFC9A4]">/api/analyze</code> 与{' '}
              <code className="text-[#DFC9A4]">/api/topic-prep</code>，
              请求时通过 HTTP 请求头透传，
              <strong className="text-[#DFC9A4]">绝不在服务端落盘或写入日志</strong>。
            </p>

            {savedBanner && (
              <div className="border border-[#5C8C3E] bg-[#1E3A2A] px-2.5 py-1 text-[11px] text-[#B5CF6A]">
                已保存 BYOK 配置并实时同步到语音引擎！
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#3B2621] pt-3">
              <button
                type="button"
                onClick={handleUseMock}
                className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-3 py-1.5 text-xs text-[#DFC9A4] hover:border-[#DFC9A4] hover:text-[#FFF8E7]"
              >
                继续使用文本模拟模式
              </button>

              <button
                type="submit"
                className="cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-3 py-1.5 text-xs text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
              >
                保存 BYOK 配置
              </button>

              <button
                type="button"
                onClick={() => void handleRetryMic()}
                disabled={retrying}
                className="cursor-pointer border-2 border-[#B5CF6A] bg-[#2C5234] px-3 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px disabled:opacity-60"
              >
                {retrying ? '正在请求麦克风...' : '重试开启麦克风'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
