'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  applyViewportCssVar,
  computeResponsiveViewport,
  type ViewportMetrics,
} from '@/game/core/Viewport';
import type {
  CameraMotionMode,
  EngineSnapshot,
  GameEngineHandle,
  RunResultPayload,
  RunStartOptions,
} from '@/game/core/types';
import {
  INITIAL_ENGINE_SNAPSHOT,
  useGameStore,
} from '@/store/useGameStore';
import {
  getWeaponTierForLevel,
  useMetaStore,
} from '@/store/useMetaStore';
import { t as translateForLocale } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import BattleHUD from '@/components/BattleHUD';
import CombatFeedRail from '@/components/CombatFeedRail';
import TelemetryOverlay from '@/components/TelemetryOverlay';
import DebugVoiceBar from '@/components/DebugVoiceBar';
import MicPermissionGuide from '@/components/MicPermissionGuide';
import PortraitTransitionOverlay from '@/components/PortraitTransitionOverlay';
import TimeUpPanel from '@/components/TimeUpPanel';
import RunSetupModal from '@/components/RunSetupModal';
import WaveIntermissionOverlay from '@/components/WaveIntermissionOverlay';

export interface BattleCanvasProps {
  initialRunOpts?: RunStartOptions;
  isTutorial?: boolean;
  weaponLevel?: number;
  bgmVolume?: number;
  sfxVolume?: number;
  cameraMotion?: CameraMotionMode;
  autoCastCards?: boolean;
  onRunComplete?: (result: RunResultPayload) => void;
  onTutorialComplete?: () => void;
  onReturnLobby?: () => void;
  onOpenSettings?: () => void;
}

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

export default function BattleCanvas({
  initialRunOpts,
  isTutorial = false,
  weaponLevel,
  bgmVolume,
  sfxVolume,
  cameraMotion,
  autoCastCards,
  onRunComplete,
  onTutorialComplete,
  onReturnLobby,
  onOpenSettings,
}: BattleCanvasProps = {}) {
  const snapshot = useGameStore((s) => s.snapshot);
  const debugBarOpen = useGameStore((s) => s.debugBarOpen);
  const telemetryOpen = useGameStore((s) => s.telemetryOpen);
  const grayscale = useGameStore((s) => s.grayscale);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);
  const gameStoreByok = useGameStore((s) => s.byok);
  const metaByok = useMetaStore((s) => s.settings.byok);
  const metaCameraMotion = useMetaStore((s) => s.settings.cameraMotion);
  const metaAutoBuyEquipment = useMetaStore((s) => s.settings.autoBuyEquipment);
  const { t } = useT();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngineHandle | null>(null);

  const onRunCompleteRef = useRef(onRunComplete);
  const onTutorialCompleteRef = useRef(onTutorialComplete);
  const initialBootConfigRef = useRef({
    initialRunOpts,
    isTutorial,
    weaponLevel,
    bgmVolume,
    sfxVolume,
    cameraMotion,
    autoCastCards,
  });

  useEffect(() => {
    onRunCompleteRef.current = onRunComplete;
  }, [onRunComplete]);

  useEffect(() => {
    onTutorialCompleteRef.current = onTutorialComplete;
  }, [onTutorialComplete]);

  const [initError, setInitError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<ViewportMetrics>(() =>
    computeResponsiveViewport(LOGICAL_WIDTH * 2, LOGICAL_HEIGHT * 2)
  );

  // Compute full-window 16:9 pixel-sharp responsive viewport (fills screen cleanly without huge black borders)
  useEffect(() => {
    const updateViewport = () => {
      const reservedBottom = debugBarOpen ? 98 : 12;
      const availW = Math.max(320, window.innerWidth - 12);
      const availH = Math.max(180, window.innerHeight - reservedBottom);
      const metrics = computeResponsiveViewport(availW, availH);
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

    // Clear any prior run's terminal snapshot before booting a fresh session
    useGameStore.getState().setSnapshot(INITIAL_ENGINE_SNAPSHOT);
    useGameStore.getState().setRunSetupOpen(false);

    const boot = async () => {
      try {
        const { GameEngine } = await import('@/game/core/GameEngine');
        if (disposed) return;

        host.innerHTML = '';
        const storeState = useGameStore.getState();
        const metaState = useMetaStore.getState();
        const bootCfg = initialBootConfigRef.current;
        const params =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search)
            : null;
        const rendererParam = params?.get('renderer');
        const rendererPreference =
          rendererParam === 'webgl' ? 'webgl' : 'canvas';

        const resolvedWeaponLevel =
          bootCfg.weaponLevel ??
          bootCfg.initialRunOpts?.weaponLevel ??
          storeState.snapshot.weaponLevel ??
          1;
        const resolvedWeaponTier =
          bootCfg.initialRunOpts?.weaponTier ??
          getWeaponTierForLevel(resolvedWeaponLevel);
        const resolvedHeroId =
          bootCfg.initialRunOpts?.heroId ?? storeState.snapshot.heroId;
        const resolvedLocale =
          bootCfg.initialRunOpts?.locale ??
          metaState.settings.locale ??
          storeState.snapshot.locale;
        const resolvedBgmVolume =
          bootCfg.bgmVolume ?? metaState.settings.bgmVolume;
        const resolvedSfxVolume =
          bootCfg.sfxVolume ?? metaState.settings.sfxVolume;
        const resolvedAutoCast =
          bootCfg.autoCastCards ?? metaState.settings.autoCastCards;

        const engine = new GameEngine(
          host,
          (nextSnapshot: EngineSnapshot) => {
            if (!disposed) {
              useGameStore.getState().setSnapshot(nextSnapshot);
            }
          },
          {
            heroId: resolvedHeroId,
            weaponTier: resolvedWeaponTier,
            weaponLevel: resolvedWeaponLevel,
            locale: resolvedLocale,
            rendererPreference,
            bgmVolume: resolvedBgmVolume,
            sfxVolume: resolvedSfxVolume,
            cameraMotion:
              bootCfg.cameraMotion ?? metaState.settings.cameraMotion,
            autoCastCards: resolvedAutoCast,
            isTutorial: bootCfg.isTutorial,
            initialRunOpts: bootCfg.initialRunOpts,
            onRunFinished: (result: RunResultPayload) => {
              if (!disposed) {
                onRunCompleteRef.current?.(result);
              }
            },
            onTutorialFinished: () => {
              if (!disposed) {
                onTutorialCompleteRef.current?.();
              }
            },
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
        const latestMeta = useMetaStore.getState();
        const effectiveByok = latestMeta.settings.byok.apiKey
          ? latestMeta.settings.byok
          : latestStore.byok;
        engine.setByokConfig(effectiveByok);
        engine.setMockLatency(latestStore.mockLatencyMs);
        engine.setVolumes(
          bootCfg.bgmVolume ?? latestMeta.settings.bgmVolume,
          bootCfg.sfxVolume ?? latestMeta.settings.sfxVolume
        );
        engine.setAutoCastCards(
          bootCfg.autoCastCards ?? latestMeta.settings.autoCastCards
        );
        engine.setAutoBuyEquipment?.(latestMeta.settings.autoBuyEquipment);

        engineRef.current = engine;
        setInitError(null);

        // If the user previously succeeded with real mic, silently auto-enable it on new runs
        if (latestMeta.settings.preferMic) {
          void engine
            .setVoiceInputSource('mic')
            .then((ok) => {
              if (!ok && !disposed) {
                void engine.setVoiceInputSource('mock');
              }
            })
            .catch(() => {
              // Silent fallback to mock mode; never interrupt with MicPermissionGuide
            });
        }
      } catch (err) {
        if (!disposed) {
          const activeLocale = useMetaStore.getState().settings.locale;
          const message =
            err instanceof Error
              ? err.message
              : translateForLocale(activeLocale, 'hud.engineInitFallback');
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

  // Live-sync audio volumes whenever settings change
  useEffect(() => {
    if (bgmVolume === undefined && sfxVolume === undefined) return;
    const meta = useMetaStore.getState().settings;
    engineRef.current?.setVolumes(
      bgmVolume ?? meta.bgmVolume,
      sfxVolume ?? meta.sfxVolume
    );
  }, [bgmVolume, sfxVolume]);

  // Live-sync auto-cast cards preference whenever settings change
  useEffect(() => {
    if (autoCastCards === undefined) return;
    engineRef.current?.setAutoCastCards(autoCastCards);
  }, [autoCastCards]);

  // Live-sync camera motion intensity from SettingsModal
  useEffect(() => {
    engineRef.current?.setCameraMotion(cameraMotion ?? metaCameraMotion);
  }, [cameraMotion, metaCameraMotion]);

  // Live-sync blacksmith auto-buy equipment preference from SettingsModal / Blacksmith HUD
  useEffect(() => {
    engineRef.current?.setAutoBuyEquipment?.(metaAutoBuyEquipment);
  }, [metaAutoBuyEquipment]);

  // Live-sync BYOK config from SettingsModal (useMetaStore)
  useEffect(() => {
    engineRef.current?.setByokConfig(metaByok);
  }, [metaByok]);

  // Live-sync BYOK config from MicPermissionGuide (useGameStore)
  useEffect(() => {
    engineRef.current?.setByokConfig(gameStoreByok);
  }, [gameStoreByok]);

  // Global keyboard controls (Space focus/charge + Escape pause + 1/2/3 modal/card routing + V/P/G/R/F3/Shift+D)
  useEffect(() => {
    const releaseAllHolds = () => {
      engineRef.current?.setSimulatedVoiceHold(false);
      engineRef.current?.setSpaceFocusHold(false);
    };

    const isBlacksmithShopOpen = (snap: EngineSnapshot): boolean =>
      snap.runPhase === 'WAVE_REST' &&
      snap.intermission?.subStage === 'BLACKSMITH_SHOP';

    const routeDigitSlot = (slotIdx: 0 | 1 | 2 | 3) => {
      const snap = useGameStore.getState().snapshot;
      if (isBlacksmithShopOpen(snap) && slotIdx !== 3) {
        engineRef.current?.buyBlacksmithOffer(slotIdx);
      } else if (snap.runPhase === 'SHOP_OPEN') {
        engineRef.current?.buyShopSlot(slotIdx);
      } else if (snap.runPhase === 'TIME_UP' && slotIdx !== 3) {
        engineRef.current?.chooseTimeUpAction(TIME_UP_SLOT_ACTIONS[slotIdx]);
      } else if (slotIdx !== 3) {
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
            const phase = useGameStore.getState().snapshot.runPhase;
            if (phase === 'PORTRAIT_TRANSITION') {
              engineRef.current?.skipPortraitTransition();
            } else if (phase === 'WAVE_REST') {
              engineRef.current?.skipWaveRest();
            } else if (phase === 'SHOP_OPEN') {
              engineRef.current?.closeShop();
            } else {
              engineRef.current?.setSpaceFocusHold(true);
            }
          }
          break;
        case 'Enter': {
          const phase = useGameStore.getState().snapshot.runPhase;
          if (phase === 'PORTRAIT_TRANSITION') {
            e.preventDefault();
            engineRef.current?.skipPortraitTransition();
          } else if (phase === 'WAVE_REST') {
            e.preventDefault();
            engineRef.current?.skipWaveRest();
          } else if (phase === 'SHOP_OPEN') {
            e.preventDefault();
            engineRef.current?.closeShop();
          }
          break;
        }
        case 'KeyU':
          if (useGameStore.getState().snapshot.runPhase === 'SHOP_OPEN') {
            e.preventDefault();
            engineRef.current?.buyShopLevelUp();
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
        case 'KeyR': {
          e.preventDefault();
          const snap = useGameStore.getState().snapshot;
          if (isBlacksmithShopOpen(snap)) {
            engineRef.current?.rerollBlacksmithOffers();
          } else if (snap.runPhase === 'SHOP_OPEN') {
            engineRef.current?.rerollShop();
          } else {
            engineRef.current?.resetSession();
          }
          break;
        }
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
        case 'Digit4':
          e.preventDefault();
          routeDigitSlot(3);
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

  // When GameShell supplies onRunComplete, suppress RunSetupModal's fallback summary
  // so SummaryView takes over cleanly without duplicate modals.
  const isTerminalPhase =
    snapshot.runPhase === 'VICTORY' ||
    snapshot.runPhase === 'DEATH' ||
    snapshot.dead;
  const suppressRunSetupFallbackSummary =
    Boolean(onRunComplete) && isTerminalPhase && !runSetupOpen;

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center gap-1.5 bg-[#141A16] px-1.5 py-1.5 text-[#F4E6CC]">
      {/* Full-Viewport 16:9 Pixel-Sharp Battlefield Wrapper */}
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

        {/* PixiJS Canvas Host (explicit px dimensions prevent Safari box-content 0px height race) */}
        <div
          ref={canvasHostRef}
          className="absolute inset-0 h-full w-full [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full [&_canvas]:[image-rendering:pixelated]"
          style={{
            width: `${viewport.displayWidth}px`,
            height: `${viewport.displayHeight}px`,
          }}
        />

        {/* Loading Overlay */}
        {!snapshot.ready && !initError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#141A16]/80">
            <div className="border-2 border-[#5A3D30] bg-[#1F2A22] px-5 py-3 text-center">
              <div className="text-sm text-[#FFD166]">
                {t('hud.loadingLayer', {
                  layer: isTutorial ? t('brand.campTag') : snapshot.layerName,
                })}
              </div>
              <div className="mt-1 font-pixel-8 text-[10px] text-[#DFC9A4]">
                LOADING PIXEL ASSETS &amp; AUDIO SYNTH
              </div>
            </div>
          </div>
        )}

        {/* Init Error Fallback */}
        {initError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/90 p-4">
            <div className="max-w-md border-2 border-[#D9584E] bg-[#1F2A22] px-5 py-4 text-center">
              <div className="text-sm text-[#F08A6E]">
                {t('hud.engineInitError')}
              </div>
              <p className="mt-2 break-words text-xs text-[#DFC9A4]">
                {initError}
              </p>
            </div>
          </div>
        )}

        {/* Clean Zero-Obstruction Pixel HUD Overlay */}
        <BattleHUD
          engineRef={engineRef}
          viewport={viewport}
          onReturnLobby={onReturnLobby}
          onOpenSettings={onOpenSettings}
        />

        {/* In-Viewport Right-Side Transparent Floating Ephemeral Text & Full Skill Card Overlay */}
        {!isTutorial && <CombatFeedRail engineRef={engineRef} />}

        {/* V1.2 Wave Intermission: Auto-Chest -> Zoom Celebration -> Brief Status Preview -> Red Countdown */}
        {!isTutorial && <WaveIntermissionOverlay engineRef={engineRef} />}

        {/* Hero Portrait Cut-in (used only when completing L0 tutorial) */}
        {isTutorial && <PortraitTransitionOverlay engineRef={engineRef} />}

        {/* Modals: Time-Up Panel, Run Setup / Pause / Fallback Summary */}
        <TimeUpPanel engineRef={engineRef} />
        {!suppressRunSetupFallbackSummary && (
          <RunSetupModal engineRef={engineRef} />
        )}
      </div>

      {/* Stage 2 Voice, Charge & Combat Debug Bar (docked neatly below canvas) */}
      {debugBarOpen && <DebugVoiceBar engineRef={engineRef} />}

      {/* Mic Permission Guide & Optional BYOK STT Config Modal */}
      <MicPermissionGuide engineRef={engineRef} />
    </main>
  );
}
