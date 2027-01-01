'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import type { CameraMotionMode } from '@/game/core/types';
import { DEFAULT_BYOK_CONFIG, useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onReplayTutorial?: () => void;
}

export default function SettingsModal({
  open,
  onClose,
  onReplayTutorial,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <SettingsModalDialog
      onClose={onClose}
      onReplayTutorial={onReplayTutorial}
    />
  );
}

interface SettingsModalDialogProps {
  onClose: () => void;
  onReplayTutorial?: () => void;
}

function SettingsModalDialog({
  onClose,
  onReplayTutorial,
}: SettingsModalDialogProps) {
  const settings = useMetaStore((s) => s.settings);
  const updateSettings = useMetaStore((s) => s.updateSettings);
  const resetTutorialFlag = useMetaStore((s) => s.resetTutorialFlag);
  const resetAllSaveData = useMetaStore((s) => s.resetAllSaveData);

  const [bgmPercent, setBgmPercent] = useState(() =>
    Math.round(Math.max(0, Math.min(1, settings.bgmVolume)) * 100)
  );
  const [sfxPercent, setSfxPercent] = useState(() =>
    Math.round(Math.max(0, Math.min(1, settings.sfxVolume)) * 100)
  );
  const [autoCastCards, setAutoCastCards] = useState(
    () => settings.autoCastCards
  );
  const [autoBuyEquipment, setAutoBuyEquipment] = useState(
    () => settings.autoBuyEquipment
  );
  const [showDebugBar, setShowDebugBar] = useState(() => settings.showDebugBar);
  const [cameraMotion, setCameraMotion] = useState<CameraMotionMode>(
    () => settings.cameraMotion ?? 'standard'
  );

  const [apiKey, setApiKey] = useState(() => settings.byok.apiKey ?? '');
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState(
    () => settings.byok.baseUrl || DEFAULT_BYOK_CONFIG.baseUrl
  );
  const [sttModel, setSttModel] = useState(
    () => settings.byok.sttModel || DEFAULT_BYOK_CONFIG.sttModel
  );
  const [llmModelFast, setLlmModelFast] = useState(
    () =>
      settings.byok.llmModelFast ||
      DEFAULT_BYOK_CONFIG.llmModelFast ||
      'Qwen/Qwen2.5-14B-Instruct'
  );
  const [llmModelSmart, setLlmModelSmart] = useState(
    () =>
      settings.byok.llmModelSmart ||
      DEFAULT_BYOK_CONFIG.llmModelSmart ||
      'deepseek-ai/DeepSeek-V3'
  );

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDoneNotice, setResetDoneNotice] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSaveAndClose = () => {
    const nextByok = {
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

    updateSettings({
      bgmVolume: Math.max(0, Math.min(1, bgmPercent / 100)),
      sfxVolume: Math.max(0, Math.min(1, sfxPercent / 100)),
      autoCastCards,
      autoBuyEquipment,
      showDebugBar,
      cameraMotion,
      byok: nextByok,
    });

    // Keep live runtime game store in sync
    const gameStore = useGameStore.getState();
    gameStore.setByok(nextByok);
    gameStore.setDebugBarOpen(showDebugBar);

    onClose();
  };

  const handleResetByokDefaults = () => {
    setBaseUrl(DEFAULT_BYOK_CONFIG.baseUrl);
    setSttModel(DEFAULT_BYOK_CONFIG.sttModel);
    setLlmModelFast(
      DEFAULT_BYOK_CONFIG.llmModelFast || 'Qwen/Qwen2.5-14B-Instruct'
    );
    setLlmModelSmart(
      DEFAULT_BYOK_CONFIG.llmModelSmart || 'deepseek-ai/DeepSeek-V3'
    );
  };

  const handleReplayTutorial = () => {
    resetTutorialFlag();
    onClose();
    onReplayTutorial?.();
  };

  const handleConfirmResetSave = () => {
    resetAllSaveData();
    const fresh = useMetaStore.getState().settings;
    setBgmPercent(Math.round(fresh.bgmVolume * 100));
    setSfxPercent(Math.round(fresh.sfxVolume * 100));
    setAutoCastCards(fresh.autoCastCards);
    setAutoBuyEquipment(fresh.autoBuyEquipment);
    setShowDebugBar(fresh.showDebugBar);
    setCameraMotion(fresh.cameraMotion);
    setApiKey(fresh.byok.apiKey);
    setBaseUrl(fresh.byok.baseUrl || DEFAULT_BYOK_CONFIG.baseUrl);
    setSttModel(fresh.byok.sttModel || DEFAULT_BYOK_CONFIG.sttModel);
    setLlmModelFast(
      fresh.byok.llmModelFast ||
        DEFAULT_BYOK_CONFIG.llmModelFast ||
        'Qwen/Qwen2.5-14B-Instruct'
    );
    setLlmModelSmart(
      fresh.byok.llmModelSmart ||
        DEFAULT_BYOK_CONFIG.llmModelSmart ||
        'deepseek-ai/DeepSeek-V3'
    );
    useGameStore.getState().setByok(fresh.byok);
    setConfirmReset(false);
    setResetDoneNotice(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="营地与全局设置"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141A16]/85 p-3 text-[#F4E6CC]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-[580px] flex-col overflow-hidden border-2 border-[#FFD166] bg-[#1F2A22]"
        style={{
          boxShadow: 'inset 0 0 0 1px #5A3D30, 6px 6px 0 #2A1A14',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-[#5A3D30] bg-[#2A1A14] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <img
              src="/assets/ui/icon_settings.png"
              alt=""
              width={16}
              height={16}
              className="pixel-art shrink-0"
            />
            <h2 className="text-sm tracking-wide text-[#FFF1B8] sm:text-base">
              营地设置 · SETTINGS
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="cursor-pointer border border-[#5A3D30] bg-[#141A16] px-2 py-0.5 text-xs text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex flex-col gap-4 overflow-y-auto px-4 py-3.5 text-xs">
          {/* Section 1: Audio & Controls */}
          <section className="flex flex-col gap-2.5 border-2 border-[#3B2621] bg-[#141A16]/80 p-3">
            <div className="font-pixel-8 text-[10px] tracking-wider text-[#B5CF6A]">
              音频与操作 · AUDIO &amp; CONTROLS
            </div>

            {/* BGM Volume */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-bgm-volume" className="text-[#F4E6CC]">
                  背景音乐音量 (BGM)
                </label>
                <span className="font-pixel-8 text-[11px] text-[#FFD166]">
                  {bgmPercent}%
                </span>
              </div>
              <input
                id="settings-bgm-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={bgmPercent}
                onChange={(e) => setBgmPercent(Number(e.target.value))}
                className="w-full cursor-pointer accent-[#FFD166]"
              />
            </div>

            {/* SFX Volume */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-sfx-volume" className="text-[#F4E6CC]">
                  战斗音效音量 (SFX)
                </label>
                <span className="font-pixel-8 text-[11px] text-[#FFD166]">
                  {sfxPercent}%
                </span>
              </div>
              <input
                id="settings-sfx-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={sfxPercent}
                onChange={(e) => setSfxPercent(Number(e.target.value))}
                className="w-full cursor-pointer accent-[#B5CF6A]"
              />
            </div>

            {/* Toggles */}
            <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                role="switch"
                aria-checked={autoCastCards}
                onClick={() => setAutoCastCards((v) => !v)}
                className={`flex cursor-pointer items-center justify-between border-2 px-3 py-2 text-left transition-colors ${
                  autoCastCards
                    ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div>
                  <div>自动释放绝招</div>
                  <div className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                    Wow 获卡后自动触发
                  </div>
                </div>
                <span
                  className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    autoCastCards
                      ? 'border-[#FFD166] bg-[#3F6E3A] text-[#FFF1B8]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {autoCastCards ? '开 ON' : '关 OFF'}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={showDebugBar}
                onClick={() => setShowDebugBar((v) => !v)}
                className={`flex cursor-pointer items-center justify-between border-2 px-3 py-2 text-left transition-colors ${
                  showDebugBar
                    ? 'border-[#A9D8EC] bg-[#34506A] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div>
                  <div>默认展开调试栏</div>
                  <div className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                    快捷键 Shift+D 切换
                  </div>
                </div>
                <span
                  className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    showDebugBar
                      ? 'border-[#E4F6FA] bg-[#5F94B8] text-[#141A16]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {showDebugBar ? '开 ON' : '关 OFF'}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={autoBuyEquipment}
                onClick={() => setAutoBuyEquipment((v) => !v)}
                className={`flex cursor-pointer items-center justify-between border-2 px-3 py-2 text-left transition-colors sm:col-span-2 ${
                  autoBuyEquipment
                    ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div>
                  <div>🤖 铁匠铺倒计时结束自动代购最优装备</div>
                  <div className="font-pixel-8 text-[10px] text-[#DFC9A4]">
                    10 秒树心铁匠铺结束时自动购入最高战力提升装备
                  </div>
                </div>
                <span
                  className={`border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    autoBuyEquipment
                      ? 'border-[#FFD166] bg-[#563A2B] text-[#FFF1B8]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {autoBuyEquipment ? '开 ON' : '关 OFF'}
                </span>
              </button>
            </div>

            {/* V1.1-P5 Camera Motion Accessibility Selector */}
            <div className="mt-1 flex flex-col gap-1.5 border-2 border-[#5A3D30] bg-[#1F2A22] px-3 py-2">
              <div className="flex items-center justify-between">
                <span className="text-[#F4E6CC]">镜头动态推拉 · CAMERA MOTION</span>
                <span className="font-pixel-8 text-[9px] text-[#9BE0D8]">
                  防晕无障碍选项
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'standard', label: '标准 (1.42×)', desc: '电影感推拉' },
                    { id: 'gentle', label: '柔和 (1.18×)', desc: '轻量微缩放' },
                    { id: 'off', label: '关闭 (1.0×)', desc: '锁定全景' },
                  ] as const
                ).map((opt) => {
                  const active = cameraMotion === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCameraMotion(opt.id)}
                      className={`cursor-pointer border-2 px-2 py-1.5 text-center transition-none ${
                        active
                          ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF1B8]'
                          : 'border-[#3B2621] bg-[#141A16] text-[#DFC9A4] hover:border-[#86AE4C]'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-none">
                        {opt.label}
                      </div>
                      <div className="mt-1 font-pixel-8 text-[9px] leading-none text-[#B8946A]">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 2: BYOK Model Config */}
          <section className="flex flex-col gap-2.5 border-2 border-[#3B2621] bg-[#141A16]/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-pixel-8 text-[10px] tracking-wider text-[#FFD166]">
                BYOK 模型配置 · BRING YOUR OWN KEY
              </span>
              <button
                type="button"
                onClick={handleResetByokDefaults}
                className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-2 py-0.5 font-pixel-8 text-[10px] text-[#DFC9A4] hover:border-[#FFD166] hover:text-[#FFF1B8]"
              >
                恢复默认模型
              </button>
            </div>

            <p className="border border-[#3B2621] bg-[#1F2A22] px-2.5 py-1.5 font-pixel-8 text-[10px] leading-relaxed text-[#DFC9A4]">
              🔒 隐私说明：您的 API Key 仅保存在当前浏览器的{' '}
              <span className="text-[#FFD166]">localStorage</span>{' '}
              本地存储中，仅在您发起语音识别或 AI 评判请求时作为临时请求头转发，绝不落库留存。
            </p>

            {/* API Key */}
            <div className="flex flex-col gap-1">
              <label htmlFor="settings-api-key" className="text-[#DFC9A4]">
                API Key
              </label>
              <div className="flex gap-1.5">
                <input
                  id="settings-api-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-...（留空则使用服务端默认 Key 或本地兜底）"
                  className="flex-1 border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="cursor-pointer border-2 border-[#5A3D30] bg-[#2A1A14] px-2.5 py-1 text-xs text-[#DFC9A4] hover:border-[#FFD166]"
                >
                  {showKey ? '隐藏' : '显示'}
                </button>
              </div>
            </div>

            {/* Base URL */}
            <div className="flex flex-col gap-1">
              <label htmlFor="settings-base-url" className="text-[#DFC9A4]">
                Base URL
              </label>
              <input
                id="settings-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.siliconflow.cn/v1"
                className="w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
              />
            </div>

            {/* Models */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="settings-stt-model" className="text-[#DFC9A4]">
                  STT Model
                </label>
                <input
                  id="settings-stt-model"
                  type="text"
                  value={sttModel}
                  onChange={(e) => setSttModel(e.target.value)}
                  placeholder="FunAudioLLM/SenseVoiceSmall"
                  className="w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="settings-llm-fast" className="text-[#DFC9A4]">
                  LLM Fast Model
                </label>
                <input
                  id="settings-llm-fast"
                  type="text"
                  value={llmModelFast}
                  onChange={(e) => setLlmModelFast(e.target.value)}
                  placeholder="Qwen/Qwen2.5-14B-Instruct"
                  className="w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="settings-llm-smart" className="text-[#DFC9A4]">
                  LLM Smart Model
                </label>
                <input
                  id="settings-llm-smart"
                  type="text"
                  value={llmModelSmart}
                  onChange={(e) => setLlmModelSmart(e.target.value)}
                  placeholder="deepseek-ai/DeepSeek-V3"
                  className="w-full border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#FFF8E7] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Tutorial & Save Data */}
          <section className="flex flex-col gap-2.5 border-2 border-[#3B2621] bg-[#141A16]/80 p-3">
            <div className="font-pixel-8 text-[10px] tracking-wider text-[#F08A6E]">
              引导与存档 · TUTORIAL &amp; SAVE DATA
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReplayTutorial}
                className="cursor-pointer border-2 border-[#5C8C3E] bg-[#1E3A2A] px-3 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#2C5234] active:translate-y-px"
              >
                🌿 重玩 L0 新手教学
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(true);
                    setResetDoneNotice(false);
                  }}
                  className="cursor-pointer border-2 border-[#A8383E] bg-[#6A2430]/75 px-3 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#A8383E] active:translate-y-px"
                >
                  清空本地存档
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-2 border-[#D9584E] bg-[#6A2430] px-2.5 py-1.5">
                  <span className="text-[#FFF8E7]">
                    确认清空全部金币、武器等级与战报？
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmResetSave}
                    className="cursor-pointer border border-[#FFD166] bg-[#D9584E] px-2 py-0.5 text-[#FFF8E7] hover:bg-[#F08A6E]"
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="cursor-pointer border border-[#DFC9A4] bg-[#2A1A14] px-2 py-0.5 text-[#DFC9A4] hover:text-[#FFF8E7]"
                  >
                    取消
                  </button>
                </div>
              )}
            </div>

            {resetDoneNotice && (
              <div className="border border-[#B5CF6A] bg-[#1E3A2A] px-2.5 py-1 text-xs text-[#FFF8E7]">
                ✓ 本地存档已重置为初始状态。
              </div>
            )}
          </section>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t-2 border-[#5A3D30] bg-[#2A1A14] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer border-2 border-[#5A3D30] bg-[#141A16] px-4 py-1.5 text-xs text-[#DFC9A4] hover:border-[#B8946A] hover:text-[#FFF8E7]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-5 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
          >
            ✓ 保存并关闭
          </button>
        </div>
      </div>
    </div>
  );
}
