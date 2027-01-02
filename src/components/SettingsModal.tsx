'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import type { CameraMotionMode } from '@/game/core/types';
import type { LocaleCode } from '@/locales/types';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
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
  const { locale, t, pickL } = useT();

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
    updateSettings({
      bgmVolume: Math.max(0, Math.min(1, bgmPercent / 100)),
      sfxVolume: Math.max(0, Math.min(1, sfxPercent / 100)),
      autoCastCards,
      autoBuyEquipment,
      showDebugBar,
      cameraMotion,
    });

    // Keep live runtime game store in sync
    const gameStore = useGameStore.getState();
    gameStore.setDebugBarOpen(showDebugBar);

    onClose();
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
    setConfirmReset(false);
    setResetDoneNotice(true);
  };

  const handleLocaleSwitch = (nextLocale: LocaleCode) => {
    updateSettings({ locale: nextLocale });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.aria')}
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
              {t('settings.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.closeAria')}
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
              {t('settings.audioSection')}
            </div>

            {/* Language Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#5A3D30] bg-[#1F2A22] px-3 py-2">
              <div>
                <div className="text-[#F4E6CC]">{t('settings.languageTitle')}</div>
                <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                  {t('settings.languageDesc')}
                </div>
              </div>
              <div className="flex items-center border border-[#5A3D30] bg-[#141A16]">
                <button
                  type="button"
                  onClick={() => handleLocaleSwitch('en-US')}
                  className={`cursor-pointer px-2.5 py-1 text-xs transition-colors ${
                    locale === 'en-US'
                      ? 'bg-[#3E2A20] text-[#FFD166]'
                      : 'text-[#DFC9A4] hover:text-[#FFF1B8]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleLocaleSwitch('zh-CN')}
                  className={`cursor-pointer border-l border-[#3B2621] px-2.5 py-1 text-xs transition-colors ${
                    locale === 'zh-CN'
                      ? 'bg-[#3E2A20] text-[#FFD166]'
                      : 'text-[#DFC9A4] hover:text-[#FFF1B8]'
                  }`}
                >
                  {pickL('中文', '中文')}
                </button>
              </div>
            </div>

            {/* BGM Volume */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor="settings-bgm-volume" className="text-[#F4E6CC]">
                  {t('settings.bgmVolume')}
                </label>
                <span className="font-pixel-tabular text-xs text-[#FFD166]">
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
                  {t('settings.sfxVolume')}
                </label>
                <span className="font-pixel-tabular text-xs text-[#FFD166]">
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
                className={`flex cursor-pointer items-center justify-between gap-2 border-2 px-3 py-2 text-left transition-colors ${
                  autoCastCards
                    ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div className="min-w-0">
                  <div>{t('settings.autoCastTitle')}</div>
                  <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                    {t('settings.autoCastDesc')}
                  </div>
                </div>
                <span
                  className={`shrink-0 border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    autoCastCards
                      ? 'border-[#FFD166] bg-[#3F6E3A] text-[#FFF1B8]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {autoCastCards ? t('common.on') : t('common.off')}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={showDebugBar}
                onClick={() => setShowDebugBar((v) => !v)}
                className={`flex cursor-pointer items-center justify-between gap-2 border-2 px-3 py-2 text-left transition-colors ${
                  showDebugBar
                    ? 'border-[#A9D8EC] bg-[#34506A] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div className="min-w-0">
                  <div>{t('settings.debugBarTitle')}</div>
                  <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                    {t('settings.debugBarDesc')}
                  </div>
                </div>
                <span
                  className={`shrink-0 border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    showDebugBar
                      ? 'border-[#E4F6FA] bg-[#5F94B8] text-[#141A16]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {showDebugBar ? t('common.on') : t('common.off')}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={autoBuyEquipment}
                onClick={() => setAutoBuyEquipment((v) => !v)}
                className={`flex cursor-pointer items-center justify-between gap-2 border-2 px-3 py-2 text-left transition-colors sm:col-span-2 ${
                  autoBuyEquipment
                    ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFF8E7]'
                    : 'border-[#5A3D30] bg-[#1F2A22] text-[#DFC9A4]'
                }`}
              >
                <div className="min-w-0">
                  <div>{t('settings.autoBuyTitle')}</div>
                  <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#DFC9A4]">
                    {t('settings.autoBuyDesc')}
                  </div>
                </div>
                <span
                  className={`shrink-0 border px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    autoBuyEquipment
                      ? 'border-[#FFD166] bg-[#563A2B] text-[#FFF1B8]'
                      : 'border-[#3B2621] bg-[#141A16] text-[#B8946A]'
                  }`}
                >
                  {autoBuyEquipment ? t('common.on') : t('common.off')}
                </span>
              </button>
            </div>

            {/* V1.1-P5 Camera Motion Accessibility Selector */}
            <div className="mt-1 flex flex-col gap-1.5 border-2 border-[#5A3D30] bg-[#1F2A22] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#F4E6CC]">
                  {t('settings.cameraMotion')}
                </span>
                <span className="font-pixel-12 text-[11px] text-[#9BE0D8]">
                  {t('settings.cameraMotionSub')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      id: 'standard',
                      label: t('settings.camStandard'),
                      desc: t('settings.camStandardDesc'),
                    },
                    {
                      id: 'gentle',
                      label: t('settings.camGentle'),
                      desc: t('settings.camGentleDesc'),
                    },
                    {
                      id: 'off',
                      label: t('settings.camOff'),
                      desc: t('settings.camOffDesc'),
                    },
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
                      <div className="text-[11px] font-bold leading-snug">
                        {opt.label}
                      </div>
                      <div className="mt-0.5 font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 2: Tutorial & Save Data */}
          <section className="flex flex-col gap-2.5 border-2 border-[#3B2621] bg-[#141A16]/80 p-3">
            <div className="font-pixel-8 text-[10px] tracking-wider text-[#F08A6E]">
              {t('settings.dataSection')}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReplayTutorial}
                className="cursor-pointer border-2 border-[#5C8C3E] bg-[#1E3A2A] px-3 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#2C5234] active:translate-y-px"
              >
                {t('settings.replayTutorial')}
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
                  {t('settings.clearSave')}
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-2 border-[#D9584E] bg-[#6A2430] px-2.5 py-1.5">
                  <span className="text-[#FFF8E7]">
                    {t('settings.clearConfirm')}
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmResetSave}
                    className="cursor-pointer border border-[#FFD166] bg-[#D9584E] px-2 py-0.5 text-[#FFF8E7] hover:bg-[#F08A6E]"
                  >
                    {t('settings.confirmClear')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="cursor-pointer border border-[#DFC9A4] bg-[#2A1A14] px-2 py-0.5 text-[#DFC9A4] hover:text-[#FFF8E7]"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              )}
            </div>

            {resetDoneNotice && (
              <div className="border border-[#B5CF6A] bg-[#1E3A2A] px-2.5 py-1 text-xs text-[#FFF8E7]">
                {t('settings.clearedNotice')}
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
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-5 py-1.5 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
          >
            {t('common.saveAndClose')}
          </button>
        </div>
      </div>
    </div>
  );
}
