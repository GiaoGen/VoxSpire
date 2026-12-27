'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  applyViewportCssVar,
  computeIntegerViewport,
  type ViewportMetrics,
} from '@/game/core/Viewport';
import type {
  EngineSnapshot,
  GameEngineHandle,
} from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';
import BattleHUD from '@/components/BattleHUD';
import TelemetryOverlay from '@/components/TelemetryOverlay';
import DebugVoiceBar from '@/components/DebugVoiceBar';
import MicPermissionGuide from '@/components/MicPermissionGuide';
import UpgradePicker from '@/components/UpgradePicker';
import TimeUpPanel from '@/components/TimeUpPanel';
import RunSetupModal from '@/components/RunSetupModal';

const TIME_UP_SLOT_ACTIONS = ['settle', 'extend_2m', 'unlimited'] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export default function BattleCanvas() {
  const snapshot = useGameStore((s) => s.snapshot);
  const debugBarOpen = useGameStore((s) => s.debugBarOpen);
  const telemetryOpen = useGameStore((s) => s.telemetryOpen);
  const grayscale = useGameStore((s) => s.grayscale);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngineHandle | null>(null);

  const [initError, setInitError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<ViewportMetrics>(() =>
    computeIntegerViewport(LOGICAL_WIDTH, LOGICAL_HEIGHT)
  );

  // Compute strict integer viewport on mount, resize, and debugBar toggle
  useEffect(() => {
    const updateViewport = () => {
      const reservedBottom = debugBarOpen ? 98 : 20;
      const availW = Math.max(LOGICAL_WIDTH, window.innerWidth - 20);
      const availH = Math.max(
        LOGICAL_HEIGHT,
        window.innerHeight - reservedBottom
      );
      const metrics = computeIntegerViewport(availW, availH);
      setViewport(metrics);
      applyViewportCssVar(wrapperRef.current, metrics.scale);
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateViewport);
      ro.observe(document.documentElement);
    }
    return () => {
      window.removeEventListener('resize', updateViewport);
      ro?.disconnect();
    };
  }, [debugBarOpen]);

  // Keep --px synced whenever wrapperRef mounts or scale updates
  useEffect(() => {
    applyViewportCssVar(wrapperRef.current, viewport.scale);
  }, [viewport.scale]);

  // Mount PixiJS GameEngine (SSR-safe & React StrictMode double-mount safe)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let instance: GameEngineHandle | null = null;

    const boot = async () => {
      try {
        const { GameEngine } = await import('@/game/core/GameEngine');
        if (disposed) return;

        host.innerHTML = '';
        const storeState = useGameStore.getState();
        const params =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search)
            : null;
        const rendererParam = params?.get('renderer');
        const rendererPreference =
          rendererParam === 'webgl' ? 'webgl' : 'canvas';
        const engine = new GameEngine(
          host,
          (nextSnapshot: EngineSnapshot) => {
            if (!disposed) {
              useGameStore.getState().setSnapshot(nextSnapshot);
            }
          },
          {
            heroId: storeState.snapshot.heroId,
            weaponTier: storeState.snapshot.weaponTier,
            locale: storeState.snapshot.locale,
            rendererPreference,
          }
        );

        instance = engine;
        await engine.init();

        if (disposed) {
          engine.destroy();
          host.innerHTML = '';
          return;
        }

        const latestStore = useGameStore.getState();
        engine.setByokConfig(latestStore.byok);
        engine.setMockLatency(latestStore.mockLatencyMs);
        engineRef.current = engine;
        setInitError(null);
      } catch (err) {
        if (!disposed) {
          const message =
            err instanceof Error ? err.message : 'GameEngine 初始化失败';
          setInitError(message);
        }
      }
    };

    void boot();

    return () => {
      disposed = true;
      engineRef.current = null;
      if (instance) {
        instance.destroy();
        instance = null;
      }
      host.innerHTML = '';
    };
  }, []);

  // Global keyboard controls (Space focus/charge + Escape pause + 1/2/3 modal/card routing + V/P/G/R/F3/Shift+D)
  useEffect(() => {
    const releaseAllHolds = () => {
      engineRef.current?.setSimulatedVoiceHold(false);
      engineRef.current?.setSpaceFocusHold(false);
    };

    const routeDigitSlot = (slotIdx: 0 | 1 | 2) => {
      const phase = useGameStore.getState().snapshot.runPhase;
      if (phase === 'UPGRADE_PICK') {
        engineRef.current?.pickUpgrade(slotIdx);
      } else if (phase === 'TIME_UP') {
        engineRef.current?.chooseTimeUpAction(TIME_UP_SLOT_ACTIONS[slotIdx]);
      } else {
        engineRef.current?.castCardSlot(slotIdx);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F3' || e.key === 'F3') {
        e.preventDefault();
        useGameStore.getState().toggleTelemetry();
        return;
      }

      const storeState = useGameStore.getState();

      if (storeState.micGuideOpen) {
        return;
      }

      if (isEditableTarget(e.target)) {
        return;
      }

      if (e.code === 'Escape' || e.key === 'Escape') {
        e.preventDefault();
        if (storeState.runSetupOpen) {
          storeState.setRunSetupOpen(false);
        } else {
          engineRef.current?.togglePause();
        }
        return;
      }

      if (storeState.runSetupOpen) {
        return;
      }

      if (e.shiftKey && e.code === 'KeyD') {
        e.preventDefault();
        storeState.toggleDebugBar();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          if (
            document.activeElement instanceof HTMLButtonElement ||
            document.activeElement instanceof HTMLAnchorElement
          ) {
            document.activeElement.blur();
          }
          if (!e.repeat) {
            engineRef.current?.setSpaceFocusHold(true);
          }
          break;
        case 'KeyV':
          if (!e.repeat) {
            e.preventDefault();
            engineRef.current?.setSimulatedVoiceHold(true);
          }
          break;
        case 'KeyP':
          e.preventDefault();
          engineRef.current?.toggleDebugPolygon();
          break;
        case 'KeyG':
          e.preventDefault();
          storeState.toggleGrayscale();
          break;
        case 'KeyR':
          e.preventDefault();
          engineRef.current?.resetSession();
          break;
        case 'Digit1':
          e.preventDefault();
          routeDigitSlot(0);
          break;
        case 'Digit2':
          e.preventDefault();
          routeDigitSlot(1);
          break;
        case 'Digit3':
          e.preventDefault();
          routeDigitSlot(2);
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (!isEditableTarget(e.target)) {
          e.preventDefault();
        }
        engineRef.current?.setSpaceFocusHold(false);
      } else if (e.code === 'KeyV') {
        engineRef.current?.setSimulatedVoiceHold(false);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        releaseAllHolds();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAllHolds);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAllHolds);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center gap-2 bg-[#141A16] px-2.5 py-2 text-[#F4E6CC]">
      {/* Strict Integer-Scaled 640x360 Viewport Wrapper (box-content preserves exact integer canvas dimensions) */}
      <div
        ref={wrapperRef}
        className={`box-content relative shrink-0 overflow-hidden border-2 border-[#5A3D30] bg-[#141A16] shadow-[0_0_0_2px_#3B2621] ${
          grayscale ? 'grayscale-check' : ''
        }`}
        style={{
          width: `${viewport.displayWidth}px`,
          height: `${viewport.displayHeight}px`,
        }}
      >
        {/* F3 Developer Telemetry Overlay (anchored inside viewport, below top-right buttons) */}
        {telemetryOpen && <TelemetryOverlay engineRef={engineRef} />}

        {/* PixiJS Canvas Host */}
        <div
          ref={canvasHostRef}
          className="h-full w-full [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full [&_canvas]:[image-rendering:pixelated]"
        />

        {/* Loading Overlay */}
        {!snapshot.ready && !initError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#141A16]/80">
            <div className="border-2 border-[#5A3D30] bg-[#1F2A22] px-5 py-3 text-center">
              <div className="text-sm text-[#FFD166]">
                正在唤醒 {snapshot.layerName}...
              </div>
              <div className="mt-1 font-pixel-8 text-[10px] text-[#DFC9A4]">
                LOADING PIXEL ASSETS & AUDIO SYNTH
              </div>
            </div>
          </div>
        )}

        {/* Init Error Fallback */}
        {initError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/90 p-4">
            <div className="max-w-md border-2 border-[#D9584E] bg-[#1F2A22] px-5 py-4 text-center">
              <div className="text-sm text-[#F08A6E]">引擎初始化异常</div>
              <p className="mt-2 break-words text-xs text-[#DFC9A4]">
                {initError}
              </p>
            </div>
          </div>
        )}

        {/* Stage 4 In-Viewport Pixel HUD Overlay */}
        <BattleHUD engineRef={engineRef} viewport={viewport} />

        {/* Stage 4 Modals: Upgrade 3-Pick, Time-Up Panel, Run Setup / Pause / Victory & Death Summary */}
        <UpgradePicker engineRef={engineRef} />
        <TimeUpPanel engineRef={engineRef} />
        <RunSetupModal engineRef={engineRef} />
      </div>

      {/* Stage 2 Voice, Charge & Combat Debug Bar (docked neatly below canvas) */}
      {debugBarOpen && <DebugVoiceBar engineRef={engineRef} />}

      {/* Mic Permission Guide & Optional BYOK STT Config Modal */}
      <MicPermissionGuide engineRef={engineRef} />
    </main>
  );
}
