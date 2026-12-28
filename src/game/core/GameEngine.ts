import { Application, TextureStyle, type Ticker } from 'pixi.js';
import {
  buildFallbackStrawman,
  getFallbackGuardianQuestion,
  getFallbackTopicPrep,
  pickFallbackRebuttal,
} from '@/ai/fallbacks';
import type {
  AnalyzeResponse,
  GuardianPrepResponse,
  TopicPrepResponse,
} from '@/ai/schemas';
import { WOW_REWARD_MAP } from '@/config/cards';
import {
  getLayerConfigForFloor,
  L0_CAMP_LAYER,
  L1_ROOTS_LAYER,
  polygonCenter,
} from '@/config/layers';
import { computeEndlessScaling } from '@/config/progression';
import { isBossFloor, TOPIC_ELITES_BY_FLOOR } from '@/config/run';
import { pickRandomSpark } from '@/config/sparks';
import { getTopicById } from '@/config/topics';
import { getStarterWeaponId, getWeaponDef } from '@/config/weapons';
import { AssetLoader } from '@/game/core/AssetLoader';
import { AudioSynth } from '@/game/core/AudioSynth';
import { BgmPlayer } from '@/game/core/BgmPlayer';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { GameEventBus } from '@/game/core/events';
import { PixelGlyphCache } from '@/game/core/PixelGlyphCache';
import type {
  CameraMotionMode,
  EngineSnapshot,
  FocusState,
  GameEngineHandle,
  HeroId,
  LayerConfig,
  MonsterBubble,
  PlaytestReport,
  RunPhase,
  RunResultPayload,
  RunStartOptions,
  UltimateCard,
  WeaponId,
  WeaponTier,
  WowType,
} from '@/game/core/types';
import type { Monster } from '@/game/entities/Monster';
import { Player } from '@/game/entities/Player';
import { LayerStage } from '@/game/map/LayerStage';
import { AiQueueSystem } from '@/game/systems/AiQueueSystem';
import { AutoMoveSystem } from '@/game/systems/AutoMoveSystem';
import { BubbleLayer } from '@/game/systems/BubbleLayer';
import { CameraSystem } from '@/game/systems/CameraSystem';
import {
  clampWeaponLevel,
  CombatSystem,
  weaponTierFromLevel,
} from '@/game/systems/CombatSystem';
import { FxSystem } from '@/game/systems/FxSystem';
import { LightingSystem } from '@/game/systems/LightingSystem';
import { RunDirector } from '@/game/systems/RunDirector';
import { ScoreSystem } from '@/game/systems/ScoreSystem';
import { ShopSystem } from '@/game/systems/ShopSystem';
import { SpawnSystem } from '@/game/systems/SpawnSystem';
import { TargetingSystem } from '@/game/systems/TargetingSystem';
import { Telemetry } from '@/game/systems/Telemetry';
import { TutorialDirector } from '@/game/systems/TutorialDirector';
import { UpgradeSystem } from '@/game/systems/UpgradeSystem';
import { WowSystem } from '@/game/systems/WowSystem';
import type { LocaleCode } from '@/locales/types';
import { MockTextVoiceProvider } from '@/voice/MockTextVoiceProvider';
import { VadRestSttProvider } from '@/voice/VadRestSttProvider';
import type {
  ByokConfig,
  UtteranceResult,
  VadDiagnostics,
  VoiceError,
  VoiceInputSource,
  VoiceProvider,
} from '@/voice/types';

export interface GameEngineInitOptions {
  heroId?: HeroId;
  weaponTier?: WeaponTier;
  weaponLevel?: number;
  locale?: LocaleCode;
  rendererPreference?: 'webgl' | 'canvas';
  bgmVolume?: number;
  sfxVolume?: number;
  cameraMotion?: CameraMotionMode;
  autoCastCards?: boolean;
  isTutorial?: boolean;
  initialRunOpts?: RunStartOptions;
  onRunFinished?: (result: RunResultPayload) => void;
  onTutorialFinished?: () => void;
}

const BGM_LOBBY_URL = '/audio/bgm_lobby.ogg';
const BGM_BATTLE_URL = '/audio/bgm_battle.ogg';

interface TopicPrepApiEnvelope<T> {
  ok?: boolean;
  source?: 'llm' | 'fallback';
  data?: T;
}

function classifyMicError(err: unknown, fallbackCode: string | null): string {
  if (fallbackCode && fallbackCode.startsWith('MIC_')) {
    return fallbackCode;
  }
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (code.startsWith('MIC_')) return code;
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  ) {
    return 'MIC_PERMISSION_DENIED';
  }
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return 'MIC_NOT_FOUND';
  }
  return 'MIC_UNSUPPORTED';
}

function formatSttNotice(err: VoiceError): string {
  if (err.message && err.message.trim().length > 0) {
    return err.message.trim();
  }
  switch (err.code) {
    case 'STT_RATE_LIMITED':
      return 'STT 请求过于频繁，请稍候或配置 BYOK Key';
    case 'STT_TIMEOUT':
      return 'STT 识别超时，已保留 0ms 声波弹攻击';
    case 'STT_REPEATED_FAILURE':
      return 'STT 连续失败，建议切换到文本模拟模式或填写 BYOK Key';
    case 'STT_NETWORK_ERROR':
      return 'STT 网络连接异常，请检查网络或切换文本模拟';
    default:
      return 'STT 暂不可用，可继续使用声波弹或切换文本模拟';
  }
}

export class GameEngine implements GameEngineHandle {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snapshot: EngineSnapshot) => void;

  private app: Application | null = null;
  private assets: AssetLoader | null = null;
  private glyphs: PixelGlyphCache | null = null;
  private audio: AudioSynth | null = null;
  private bgm: BgmPlayer | null = null;
  private bus: GameEventBus | null = null;
  private telemetry: Telemetry | null = null;
  private stage: LayerStage | null = null;
  private lighting: LightingSystem | null = null;
  private player: Player | null = null;
  private autoMove: AutoMoveSystem | null = null;
  private targeting: TargetingSystem | null = null;
  private spawner: SpawnSystem | null = null;
  private bubbleLayer: BubbleLayer | null = null;
  private wowSystem: WowSystem | null = null;
  private aiQueue: AiQueueSystem | null = null;
  private fx: FxSystem | null = null;
  private combat: CombatSystem | null = null;

  // V1.1 core systems
  private readonly runDirector = new RunDirector();
  private readonly scoreSystem = new ScoreSystem();
  private readonly shopSystem = new ShopSystem();
  private readonly camera = new CameraSystem();
  private readonly upgradeSystem = new UpgradeSystem();
  private readonly tutorial = new TutorialDirector();
  private heroLevel = 1;
  private weaponId: WeaponId;
  private weaponRefine = 0;
  private currentLayerConfig: LayerConfig = L1_ROOTS_LAYER;
  private topicPrep: TopicPrepResponse | null = null;
  private guardianQuestion: GuardianPrepResponse | null = null;
  private recentPlayerUtterances: string[] = [];
  private runSeq = 0;
  private wowHighlightUid = 0;

  // Stage 5/6 lifecycle callbacks & tutorial climb state
  private readonly initialAutoCastCards: boolean;
  private readonly initialIsTutorial: boolean;
  private readonly initialRunOpts?: RunStartOptions;
  private readonly onRunFinished?: (result: RunResultPayload) => void;
  private readonly onTutorialFinished?: () => void;
  private runFinishedNotified = false;
  private tutorialFinishedNotified = false;
  private tutorialFinishing = false;
  private tutorialFinishTimer = 0;
  private tutorialMeteorDelayTimer = 0;
  private settledEarly = false;

  private activeVoice: VoiceProvider | null = null;
  private mockVoice: MockTextVoiceProvider | null = null;
  private voiceInputSource: VoiceInputSource = 'mock';
  private micActive = false;
  private micErrorCode: string | null = null;
  private sttNotice: string | null = null;
  private sttNoticeTimer = 0;
  private byokConfig: Partial<ByokConfig> = {};
  private mockLatencyMs = 600;
  private voiceSwitchSeq = 0;
  private syntheticMockSeq = 0;

  private readonly monsters: Monster[] = [];
  private readonly voiceUnsubs: Array<() => void> = [];

  private heroId: HeroId;
  private weaponTier: WeaponTier;
  private weaponLevel: number;
  private locale: LocaleCode;
  private readonly rendererPreference: 'webgl' | 'canvas';
  private bgmVolume: number;
  private sfxVolume: number;

  private ready = false;
  private destroyed = false;
  private initialized = false;
  private rendererInfo = '';
  private frameCounter = 0;

  private elapsedSec = 0;
  private animTimeSec = 0;
  private hitStopTimer = 0;
  private deathSlowMoTimer = 0;
  private bossReadSlowTimer = 0;
  private timeScale = 1.0;

  // Stage 2: Space Focus Slow-Mo & Breathless Chant state
  private focusState: FocusState = 'NORMAL';
  private inspirationSec: number = ENGINE_CONSTANTS.INSPIRATION_MAX_SEC;
  private chargeElapsedSec = 0;
  private chargeParticleTimer = 0;
  private chargeTickTimer = 0;

  // Stage 2: Topic Sparks after 4s silence
  private silenceTimerSec = 0;
  private activeSpark: string | null = null;
  private lastSpark: string | null = null;

  private bgmMuted = false;

  private snapshotTimer = 0;
  private lastSubtitle = '';
  private wowBannerText: string | null = null;
  private wowBannerType: string | null = null;
  private wowBannerTimer = 0;

  private readonly handleUserGesture = (): void => {
    this.audio?.unlock();
    if (!this.bgmMuted) {
      this.bgm?.unlockAndPlay();
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible'
    ) {
      this.audio?.unlock();
      if (!this.bgmMuted) {
        this.bgm?.unlockAndPlay();
      }
    }
  };

  constructor(
    container: HTMLElement,
    onSnapshot: (s: EngineSnapshot) => void,
    initialOpts?: GameEngineInitOptions
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.heroId = initialOpts?.heroId ?? 'acorn_knight';
    this.weaponId = getStarterWeaponId(this.heroId);
    this.weaponRefine = 0;
    if (initialOpts?.weaponLevel !== undefined) {
      this.weaponLevel = clampWeaponLevel(initialOpts.weaponLevel);
      this.weaponTier = weaponTierFromLevel(this.weaponLevel);
    } else {
      this.weaponTier = initialOpts?.weaponTier ?? 1;
      this.weaponLevel = clampWeaponLevel(this.weaponTier);
    }
    this.locale = initialOpts?.locale ?? 'zh-CN';
    this.rendererPreference = initialOpts?.rendererPreference ?? 'canvas';
    this.bgmVolume =
      initialOpts?.bgmVolume !== undefined
        ? Math.max(0, Math.min(1, initialOpts.bgmVolume))
        : 1.0;
    this.sfxVolume =
      initialOpts?.sfxVolume !== undefined
        ? Math.max(0, Math.min(1, initialOpts.sfxVolume))
        : 1.0;
    if (initialOpts?.cameraMotion) {
      this.camera.setMotionMode(initialOpts.cameraMotion);
    }
    this.initialAutoCastCards = Boolean(initialOpts?.autoCastCards);
    this.initialIsTutorial = Boolean(initialOpts?.isTutorial);
    this.initialRunOpts = initialOpts?.initialRunOpts;
    this.onRunFinished = initialOpts?.onRunFinished;
    this.onTutorialFinished = initialOpts?.onTutorialFinished;
  }

  async init(): Promise<void> {
    if (this.initialized || this.destroyed) return;
    this.initialized = true;

    TextureStyle.defaultOptions.scaleMode = 'nearest';

    const app = new Application();
    try {
      await app.init({
        width: ENGINE_CONSTANTS.LOGICAL_WIDTH,
        height: ENGINE_CONSTANTS.LOGICAL_HEIGHT,
        preference: this.rendererPreference,
        autoStart: false,
        antialias: false,
        resolution: 1,
        roundPixels: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
        backgroundColor: '#141A16',
        // Keep alpha: true on Canvas2D to bypass Safari WebKit's opaque
        // ({ alpha: false }) backing-store blank paint bug on page refresh.
        backgroundAlpha: 0,
      });
    } catch {
      await app.init({
        width: ENGINE_CONSTANTS.LOGICAL_WIDTH,
        height: ENGINE_CONSTANTS.LOGICAL_HEIGHT,
        preference: 'canvas',
        autoStart: false,
        antialias: false,
        resolution: 1,
        roundPixels: true,
        backgroundColor: '#141A16',
        backgroundAlpha: 0,
      });
    }
    this.rendererInfo = app.renderer.name || this.rendererPreference;

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;

    // Style canvas for crisp integer-scaled pixel rendering inside host wrapper
    const canvas = app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.imageRendering = 'pixelated';
    canvas.style.transform = 'translateZ(0)';

    // Ensure host container has no leftover canvases
    this.container.innerHTML = '';
    this.container.appendChild(canvas);

    // Load formal pixel assets
    const assets = new AssetLoader();
    await assets.loadAll();

    if (this.destroyed) {
      return;
    }

    this.assets = assets;
    this.glyphs = new PixelGlyphCache();
    this.audio = new AudioSynth();
    this.bgm = new BgmPlayer();
    this.bus = new GameEventBus();
    this.telemetry = new Telemetry();

    // Wire loud SFX -> VAD echo protection hook & initial audio volumes
    this.audio.setOnLoudSound(() => {
      this.activeVoice?.notifyLoudAudio?.();
    });
    this.audio.setVolume(this.sfxVolume);
    this.bgm.setVolume(this.bgmVolume);
    this.bgm.setMuted(this.bgmMuted);

    // Stage 4: Default boot into L1 Roots World Tree climb
    const initialLayer = getLayerConfigForFloor(1);
    this.currentLayerConfig = initialLayer;

    const stage = new LayerStage(assets, initialLayer);
    const lighting = new LightingSystem(initialLayer);
    // V1.1-P5: Mount world lighting inside worldRoot (scales with CameraSystem)
    // and screen vignettes/flashes inside screenRoot (1:1 screen space, never scaled).
    const debugIdx = stage.worldRoot.getChildIndex(stage.debugLayer);
    stage.worldRoot.addChildAt(lighting.worldContainer, Math.max(0, debugIdx));
    stage.screenRoot.addChildAt(lighting.screenContainer, 0);
    app.stage.addChild(stage.root);

    this.stage = stage;
    this.lighting = lighting;

    // Create hero at center of L1 walk polygon
    const startCenter = polygonCenter(initialLayer.walkPolygon);
    const player = new Player(
      assets,
      this.heroId,
      this.weaponTier,
      startCenter.x,
      startCenter.y
    );
    stage.entityLayer.addChild(player.container);
    this.player = player;

    const autoMove = new AutoMoveSystem(initialLayer.walkPolygon);
    const targeting = new TargetingSystem();
    const spawner = new SpawnSystem(assets, initialLayer, 1);

    // Mount BubbleLayer onto screenRoot overlayLayer BEFORE FxSystem's wowOverlayRoot
    const bubbleLayer = new BubbleLayer(assets, this.glyphs);
    bubbleLayer.setCameraProjector(
      (wx, wy) => this.camera.worldToScreen(wx, wy),
      () => this.camera.zoom
    );
    stage.overlayLayer.addChild(bubbleLayer.container);

    const wowSystem = new WowSystem();
    wowSystem.setAutoCastCards(this.initialAutoCastCards);
    const aiQueue = new AiQueueSystem();
    aiQueue.setByokConfig(this.byokConfig);

    const fx = new FxSystem(
      assets,
      this.glyphs,
      stage.fxLayer,
      stage.overlayLayer
    );

    const combat = new CombatSystem({
      assets,
      entityLayer: stage.entityLayer,
      fxLayer: stage.fxLayer,
      player,
      targeting,
      fx,
      bubbleLayer,
      wowSystem,
      upgradeSystem: this.upgradeSystem,
      scoreSystem: this.scoreSystem,
      lighting,
      audio: this.audio,
      telemetry: this.telemetry,
      bus: this.bus,
      locale: this.locale,
      callbacks: {
        onRequestHitStop: (sec) => {
          this.hitStopTimer = Math.max(this.hitStopTimer, sec);
        },
        onRequestShake: (power, durationSec) => {
          this.camera.addShake(power, durationSec);
        },
        onHeroDied: () => {
          if (this.tutorial.isActive()) {
            // Hero cannot fail in L0 tutorial; softly revive with 35 HP
            if (this.player) {
              this.player.dead = false;
              this.player.hp = Math.max(35, Math.round(this.player.maxHp * 0.35));
            }
            this.pushSnapshotNow();
            return;
          }
          if (this.focusState !== 'NORMAL') {
            this.releaseSpaceFocus();
          }
          this.bossReadSlowTimer = 0;
          this.deathSlowMoTimer = ENGINE_CONSTANTS.DEATH_SLOWMO_SEC;
          this.runDirector.notifyHeroDied();
          this.lighting?.setBossShieldPressure(false);
          this.lighting?.setFinalCountdownPulse(false, 0);
          this.pushSnapshotNow();
          this.notifyRunFinishedOnce();
        },
        onWowStrike: (quote, wowType) => {
          this.wowBannerText = quote;
          this.wowBannerType = wowType;
          this.wowBannerTimer = 2.4;
          this.pushSnapshotNow();
        },
        onDefenseBreak: () => {
          if (this.player) {
            this.camera.triggerHighlightPulse({
              focusX: this.player.x,
              focusY: this.player.y - 14,
              zoom: 1.22,
              holdSec: 0.9,
              priority: 'major',
            });
          }
          if (this.tutorial.isActive()) {
            const adv = this.tutorial.onDefenseBreak();
            if (adv.stepAdvanced) {
              this.drainTutorialSpawnRequests();
            }
          }
          this.pushSnapshotNow();
        },
        getStageScoreMult: () => {
          if (this.runDirector.mode === 'free') {
            return computeEndlessScaling(
              this.scoreSystem.getTotalScore(),
              this.runDirector.wave
            ).scoreMult;
          }
          return 1 + 0.15 * Math.max(0, this.runDirector.floor - 1);
        },
        onMonsterKilled: (monster, scoreGained) => {
          if (this.tutorial.isActive()) {
            if (monster.kind === 'parrot') {
              const adv = this.tutorial.onParrotKilled();
              if (adv.stepAdvanced) {
                this.audio?.playBuffChime();
                this.lighting?.triggerGoldFlash(0.35);
                this.drainTutorialSpawnRequests();
              }
              this.pushSnapshotNow();
            }
            return;
          }
          void scoreGained;
          this.runDirector.recordMonsterKill(Boolean(monster.isTopicElite));
        },
        onWordBulletHit: () => {
          if (this.tutorial.isActive() && this.tutorial.getStep() === 3) {
            const adv = this.tutorial.addStep3Score(6);
            if (adv.stepAdvanced) {
              this.audio?.playScoreBonusChime();
              this.lighting?.triggerGoldFlash(0.4);
              this.drainTutorialSpawnRequests();
              this.pushSnapshotNow();
            }
          }
        },
        onRefillInspiration: () => {
          const mods = this.upgradeSystem.getModifiers();
          this.inspirationSec = mods.maxInspirationSec;
          this.pushSnapshotNow();
        },
        onBossShieldDeployed: (boss, phase, question) => {
          this.handleBossShieldDeployed(boss, phase, question);
        },
        onBossDefeated: (boss) => {
          this.handleBossDefeated(boss);
        },
        onTopicEliteDefeated: () => {
          this.pushSnapshotNow();
        },
        onUtteranceProcessed: ({ density, utterance }) => {
          // Recharge Inspiration Gauge on valid utterances (scaled by Inspiration Spring!)
          if (density.isValid) {
            const mods = this.upgradeSystem.getModifiers();
            let gain: number = ENGINE_CONSTANTS.INSPIRATION_RECHARGE_VALID_SEC;
            if (density.isCrit) {
              gain += ENGINE_CONSTANTS.INSPIRATION_RECHARGE_CRIT_BONUS_SEC;
            }
            gain *= mods.inspirationRechargeMult;
            this.inspirationSec = Math.min(
              mods.maxInspirationSec,
              this.inspirationSec + gain
            );
          }

          // Record Gate 1 playtest utterance entry
          this.telemetry?.recordUtteranceLog({
            timestampSec: Number(this.elapsedSec.toFixed(2)),
            rawText: utterance.text,
            cleanText: density.cleanText,
            contentUnitsCount: density.contentUnits.length,
            noveltyRatio: Number(density.noveltyRatio.toFixed(3)),
            bulletCount: density.bulletCount,
            isValid: density.isValid,
            isCrit: density.isCrit,
            isCharged: Boolean(utterance.isCharged),
            chargeSec: Number((utterance.chargeSec || 0).toFixed(2)),
            sttLatencyMs: Math.round(utterance.sttLatencyMs || 0),
            source: utterance.source,
          });
        },
      },
    });

    combat.setWeaponLevel(this.weaponLevel);
    this.autoMove = autoMove;
    this.targeting = targeting;
    this.spawner = spawner;
    this.bubbleLayer = bubbleLayer;
    this.wowSystem = wowSystem;
    this.aiQueue = aiQueue;
    this.fx = fx;
    this.combat = combat;

    // Default to MockTextVoiceProvider for zero-permission immediate play
    await this.activateMockProvider();

    if (this.destroyed) {
      return;
    }

    // Unlock Web Audio + BGM on first user interaction & recover on tab visibility return
    this.container.addEventListener('pointerdown', this.handleUserGesture, {
      passive: true,
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleUserGesture, {
        passive: true,
      });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        this.handleVisibilityChange
      );
    }

    this.ready = true;

    // Boot into L0 Tutorial, configured RunStartOptions, or default L1 Free Climb (5 min)
    if (this.initialIsTutorial || this.initialRunOpts?.isTutorial) {
      this.startTutorial({
        heroId: this.initialRunOpts?.heroId ?? this.heroId,
        weaponLevel: this.initialRunOpts?.weaponLevel ?? this.weaponLevel,
        locale: this.initialRunOpts?.locale ?? this.locale,
      });
    } else if (this.initialRunOpts) {
      this.startNewRun(this.initialRunOpts);
    } else {
      this.startNewRun({
        mode: 'free',
        freeDurationSec: 0,
        startFloor: 3,
      });
    }

    // Prime initial lighting & camera state and force first paint before ticker starts
    if (this.player && this.lighting && this.stage) {
      this.lighting.update(
        0,
        this.player.x,
        this.player.y,
        false,
        0,
        0,
        0
      );
      const initCam = this.camera.update(0, {
        x: this.player.x,
        y: this.player.y,
      });
      this.stage.applyCameraTransform(
        initCam.zoom,
        initCam.offsetX,
        initCam.offsetY
      );
    }

    app.render();
    app.ticker.add(this.tick);
    app.start();
  }

  private getEffectiveWowCooldownRemaining(): number {
    if (!this.wowSystem) return 0;
    const raw = this.wowSystem.getCooldownRemaining();
    if (raw <= 0) return 0;
    const targetCd = this.upgradeSystem.getModifiers().wowCooldownSec;
    const reduction = Math.max(0, ENGINE_CONSTANTS.WOW_COOLDOWN_SEC - targetCd);
    return Number(Math.max(0, raw - reduction).toFixed(1));
  }

  private findActiveBoss(): Monster | null {
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.isAlive() && m.kind === 'owl_king') {
        return m;
      }
    }
    return null;
  }

  private onEnterStageClearVisuals(): void {
    this.audio?.playStageClearFanfare();
    this.lighting?.triggerGoldFlash(0.55);
    const center = polygonCenter(this.currentLayerConfig.walkPolygon);
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.isAlive() && !m.config.isBoss) {
        m.startFlee(center.x, center.y);
      }
    }
    this.pushSnapshotNow();
  }

  private onEnterPortraitTransitionVisuals(): void {
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.bossReadSlowTimer = 0;
    this.focusState = 'NORMAL';
    this.clearArenaMonstersAndProjectiles();
    this.activeVoice?.setMode('paused_focus');
    this.audio?.playStageClearFanfare();
    this.pushSnapshotNow();
  }

  private onEnterShopOpen(opts?: {
    enteredLayer?: number;
    healHero?: boolean;
  }): void {
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.bossReadSlowTimer = 0;
    this.focusState = 'NORMAL';

    const fromLevel = this.heroLevel;
    this.heroLevel += 1;

    let maxHpGain = 15;
    let healedHp = 0;
    if (this.player) {
      const lvRes = this.player.applyHeroLevel(this.heroLevel, {
        grantHpGain: true,
      });
      maxHpGain = lvRes.maxHpGain;
      const healAmt = Math.max(
        1,
        Math.round(this.player.maxHp * ENGINE_CONSTANTS.STAGE_CLEAR_HEAL_RATIO)
      );
      healedHp = this.player.heal(healAmt);
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#FFF8E7', '#B5CF6A'],
        18,
        1.2
      );
      if (healedHp > 0) {
        this.fx?.spawnHealNumber(this.player.x, this.player.y, healedHp);
      }
    }

    if (opts?.enteredLayer !== undefined) {
      this.enterFloor(opts.enteredLayer, {
        resetPlayerHp: false,
        keepVoiceMode: true,
      });
    }

    this.audio?.playLevelUp();
    this.audio?.playShopOpen();

    this.shopSystem.openShop({
      heroId: this.heroId,
      heroLevel: this.heroLevel,
      equippedWeaponId: this.weaponId,
      weaponRefine: this.weaponRefine,
      runCoins: this.combat?.collectedCoins ?? 0,
      hpRatio: this.player
        ? this.player.hp / Math.max(1, this.player.maxHp)
        : 1,
      upgradeSystem: this.upgradeSystem,
      levelUpBanner: {
        fromLevel,
        toLevel: this.heroLevel,
        atkPctGain: 15,
        maxHpGain,
        healedHp,
      },
    });
    this.activeVoice?.setMode('picking');
    this.pushSnapshotNow();
  }

  private handleBossShieldDeployed(
    _boss: Monster,
    _phase: number,
    _question: { line: string; counterKeywords: string[] }
  ): void {
    void _boss;
    void _phase;
    void _question;
    this.audio?.playOwlHoot();
    this.lighting?.setBossShieldPressure(true);
    // PASSIVE_READ_SLOW (2.0s @ 0.25x) so player can read the boss's question cleanly!
    if (
      this.focusState === 'NORMAL' ||
      this.focusState === 'PASSIVE_READ_SLOW'
    ) {
      this.bossReadSlowTimer = ENGINE_CONSTANTS.BOSS_READ_SLOW_SEC;
      this.focusState = 'PASSIVE_READ_SLOW';
    }
    this.pushSnapshotNow();
  }

  private handleBossDefeated(_boss: Monster): void {
    void _boss;
    this.lighting?.setBossShieldPressure(false);
    this.bossReadSlowTimer = 0;
    if (this.focusState === 'PASSIVE_READ_SLOW') {
      this.focusState = 'NORMAL';
    }

    this.runDirector.notifyBossDefeated();

    const phase = this.runDirector.phase;
    if (phase === 'VICTORY') {
      this.audio?.playStageClearFanfare();
      this.lighting?.triggerGoldFlash(0.95);
      if (this.player) {
        this.fx?.spawnSparks(
          this.player.x,
          this.player.y - 20,
          ['#FFD166', '#FFF8E7', '#E07A8E', '#B5CF6A'],
          36,
          1.6
        );
      }
      this.activeVoice?.setMode('paused_focus');
      this.pushSnapshotNow();
      this.notifyRunFinishedOnce();
      return;
    } else if (phase === 'TIME_UP') {
      this.onEnterTimeUp();
    } else if (phase === 'SHOP_OPEN') {
      this.audio?.playStageClearFanfare();
      this.lighting?.triggerGoldFlash(0.65);
      this.onEnterShopOpen({ healHero: true });
      return;
    }

    this.pushSnapshotNow();
  }

  private onEnterTimeUp(): void {
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.bossReadSlowTimer = 0;
    if (this.focusState === 'PASSIVE_READ_SLOW') {
      this.focusState = 'NORMAL';
    }
    this.lighting?.setFinalCountdownPulse(false, 0);
    this.audio?.playTimeUp();
    this.activeVoice?.setMode('picking');
    this.pushSnapshotNow();
  }

  private clearArenaMonstersAndProjectiles(): void {
    for (const m of this.monsters) {
      m.destroy();
    }
    this.monsters.length = 0;

    if (this.combat) {
      for (const b of this.combat.voiceBolts) b.destroy();
      this.combat.voiceBolts.length = 0;
      for (const w of this.combat.wordBullets) w.destroy();
      this.combat.wordBullets.length = 0;
      for (const c of this.combat.coins) c.destroy();
      this.combat.coins.length = 0;
      this.combat.clearEnemyProjectiles();
    }
    this.bubbleLayer?.clear();
    this.fx?.renderBossDiveLane(null);
  }

  private enterFloor(
    floor: number,
    opts?: { resetPlayerHp?: boolean; keepVoiceMode?: boolean }
  ): void {
    const layerCfg = getLayerConfigForFloor(floor);
    this.currentLayerConfig = layerCfg;

    this.clearArenaMonstersAndProjectiles();
    this.stage?.switchLayer(layerCfg);
    this.lighting?.setLayerConfig(layerCfg);
    this.lighting?.setBossShieldPressure(false);
    this.autoMove?.setWalkPolygon(layerCfg.walkPolygon);
    this.spawner?.setLayer(layerCfg, floor);

    const bossFloor = isBossFloor(this.runDirector.mode, floor);
    this.bgm?.setBossIntensity(bossFloor || floor >= 4);

    const center = polygonCenter(layerCfg.walkPolygon);
    if (this.player) {
      if (opts?.resetPlayerHp) {
        this.player.reset(center.x, center.y);
      } else {
        this.player.x = center.x;
        this.player.y = center.y;
        this.player.vx = 0;
        this.player.vy = 0;
      }
    }

    // Free-mode Cloud Guardian floor: fire async /api/topic-prep (guardian mode, 3s timeout)
    if (this.runDirector.mode === 'free' && bossFloor) {
      this.prefetchGuardianQuestion();
    }

    if (!opts?.keepVoiceMode) {
      this.activeVoice?.setMode('active');
    }
  }

  private spawnFloorCombatContent(): void {
    if (!this.spawner) return;
    this.spawner.spawnInitialWave(
      this.monsters,
      (m) => this.onMonsterSpawned(m),
      this.elapsedSec,
      {
        mode: this.runDirector.mode,
        score: this.scoreSystem.getTotalScore(),
        wave: this.runDirector.wave,
      }
    );

    // Topic mode non-boss floors: spawn the floor's argument Scarecrow elites (L1:2 / L2:2 / L3:3)
    if (this.runDirector.mode === 'topic') {
      const floor = this.runDirector.floor;
      const prep =
        this.topicPrep ??
        getFallbackTopicPrep(this.runDirector.topicId, this.locale);
      const count = TOPIC_ELITES_BY_FLOOR[floor] ?? 3;
      const startIdx = floor === 1 ? 0 : floor === 2 ? 2 : 4;
      const slice = prep.arguments.slice(startIdx, startIdx + count);
      const argsList =
        slice.length > 0 ? slice : prep.arguments.slice(0, count);
      this.spawner.spawnTopicElites(
        argsList,
        this.monsters,
        (m) => this.onMonsterSpawned(m),
        this.elapsedSec
      );
    }
  }

  private spawnFloorBoss(): void {
    if (!this.spawner) return;
    const isGuardian = this.runDirector.mode === 'free';
    const questions = isGuardian
      ? [
          this.guardianQuestion ??
            getFallbackGuardianQuestion(
              this.locale,
              this.recentPlayerUtterances
            ),
        ]
      : (
          this.topicPrep ??
          getFallbackTopicPrep(this.runDirector.topicId, this.locale)
        ).bossQuestions;

    const spawnedBoss = this.spawner.spawnBoss(
      {
        isGuardian,
        elapsedSec: this.elapsedSec,
        mode: this.runDirector.mode,
        score: this.scoreSystem.getTotalScore(),
        wave: this.runDirector.wave,
        questions,
        onBossShieldDeployed: (boss, phase, q) => {
          this.handleBossShieldDeployed(boss, phase, q);
        },
        onBossShieldBroken: () => {
          this.lighting?.setBossShieldPressure(false);
          this.pushSnapshotNow();
        },
        onBossDiveWarning: () => {
          this.audio?.playBossDiveWarning();
        },
        onBossSummonParrots: (bx, by) => {
          if (!this.spawner) return;
          this.audio?.playOwlHoot();
          this.spawner.spawnSummonedParrots(
            bx,
            by,
            2,
            this.monsters,
            (m) => this.onMonsterSpawned(m),
            this.elapsedSec
          );
        },
      },
      this.monsters,
      (m) => this.onMonsterSpawned(m)
    );
    this.camera.triggerHighlightPulse({
      focusX: spawnedBoss.x,
      focusY: spawnedBoss.y - 24,
      zoom: 1.26,
      holdSec: 1.2,
      priority: 'major',
    });
    this.audio?.playZoomWhoosh(true);
  }

  private buildAiHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.byokConfig.apiKey?.trim()) {
      headers['x-ai-api-key'] = this.byokConfig.apiKey.trim();
    }
    if (this.byokConfig.baseUrl?.trim()) {
      headers['x-ai-base-url'] = this.byokConfig.baseUrl.trim();
    }
    if (this.byokConfig.llmModelFast?.trim()) {
      headers['x-llm-model-fast'] = this.byokConfig.llmModelFast.trim();
    }
    if (this.byokConfig.llmModelSmart?.trim()) {
      headers['x-llm-model-smart'] = this.byokConfig.llmModelSmart.trim();
    }
    return headers;
  }

  private prefetchTopicPrep(topicId: string, topicTitle: string): void {
    this.topicPrep = getFallbackTopicPrep(topicId, this.locale);
    if (typeof fetch !== 'function') return;

    const seq = this.runSeq;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    void (async () => {
      try {
        const resp = await fetch('/api/topic-prep', {
          method: 'POST',
          headers: this.buildAiHeaders(),
          body: JSON.stringify({
            mode: 'topic',
            topic: topicTitle || topicId,
            language: this.locale,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) return;
        const json =
          (await resp.json()) as TopicPrepApiEnvelope<TopicPrepResponse>;
        if (this.destroyed || seq !== this.runSeq) return;
        if (json?.ok && json.data?.arguments && json.data?.bossQuestions) {
          this.topicPrep = json.data;
        }
      } catch {
        // Fallback already populated immediately
      } finally {
        clearTimeout(timeoutId);
      }
    })();
  }

  private prefetchGuardianQuestion(): void {
    this.guardianQuestion = getFallbackGuardianQuestion(
      this.locale,
      this.recentPlayerUtterances
    );
    if (typeof fetch !== 'function') return;

    const seq = this.runSeq;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    void (async () => {
      try {
        const resp = await fetch('/api/topic-prep', {
          method: 'POST',
          headers: this.buildAiHeaders(),
          body: JSON.stringify({
            mode: 'guardian',
            language: this.locale,
            playerUtterances: this.recentPlayerUtterances.slice(-24),
          }),
          signal: controller.signal,
        });
        if (!resp.ok) return;
        const json =
          (await resp.json()) as TopicPrepApiEnvelope<GuardianPrepResponse>;
        if (this.destroyed || seq !== this.runSeq) return;
        if (json?.ok && json.data?.line) {
          this.guardianQuestion = json.data;
        }
      } catch {
        // Fallback already populated immediately
      } finally {
        clearTimeout(timeoutId);
      }
    })();
  }

  private detachActiveVoice(): void {
    for (const unsub of this.voiceUnsubs) {
      unsub();
    }
    this.voiceUnsubs.length = 0;

    if (this.activeVoice) {
      this.activeVoice.stop();
      this.activeVoice = null;
    }
    this.mockVoice = null;

    this.player?.setSpeaking(false);
    this.bgm?.setSpeakingDuck(false);
    this.audio?.setSpeakingDuck(false);
  }

  private isCombatVoiceActivePhase(): boolean {
    if (this.tutorial.isActive()) {
      return !this.tutorialFinishing;
    }
    const phase = this.runDirector.phase;
    return (
      phase === 'COMBAT' ||
      phase === 'BOSS' ||
      phase === 'RUN_INTRO' ||
      phase === 'LAYER_INTRO' ||
      phase === 'STAGE_CLEAR'
    );
  }

  private attachVoiceListeners(
    provider: VoiceProvider,
    onErrorCaptured?: (err: VoiceError) => void
  ): void {
    this.voiceUnsubs.push(
      provider.on('onset', () => {
        if (this.activeVoice !== provider) return;
        this.clearSparkAndSilence();
        if (
          this.isCombatVoiceActivePhase() &&
          (this.focusState === 'NORMAL' ||
            this.focusState === 'PASSIVE_READ_SLOW')
        ) {
          this.combat?.handleVoiceOnset(provider.getLevel(), this.monsters);
        }
      }),
      provider.on('speaking', (speaking) => {
        if (this.activeVoice !== provider) return;
        if (speaking) {
          this.clearSparkAndSilence();
        }
        this.player?.setSpeaking(speaking);
        this.bgm?.setSpeakingDuck(speaking);
        this.audio?.setSpeakingDuck(speaking);
        this.bus?.emit('voice:speaking', {
          speaking,
          level: provider.getLevel(),
        });
      }),
      provider.on('utterance', (utterance) => {
        if (this.activeVoice !== provider) return;
        this.handleIncomingUtterance(utterance);
      }),
      provider.on('error', (err) => {
        onErrorCaptured?.(err);
        if (this.activeVoice !== provider) return;
        this.handleVoiceError(err);
      })
    );
  }

  private onMonsterSpawned(monster: Monster): void {
    this.stage?.entityLayer.addChild(monster.container);

    // Keep L0 tutorial visually focused on scripted bubbles only
    if (this.tutorial.isActive()) {
      return;
    }

    // 30% chance on newly spawned parrot to attach a fun non-stubborn repeat bubble
    if (
      monster.kind === 'parrot' &&
      !monster.bubble &&
      this.lastSubtitle.trim().length > 0
    ) {
      this.combat?.maybeAttachParrotRepeat(
        monster,
        this.lastSubtitle,
        this.monsters
      );
    }

    // Regular scarecrows without an explicit bubble get a strawman bubble
    if (monster.kind === 'scarecrow' && !monster.bubble && this.combat) {
      const strawman = buildFallbackStrawman(this.locale, this.lastSubtitle);
      this.combat.applyAiStrawman(strawman, this.monsters);
    }
  }

  private applyWowReward(opts: {
    wowType: WowType;
    score: number;
    quoteSnippet: string;
  }): void {
    if (!this.wowSystem || !this.combat || !this.player || this.player.dead) {
      return;
    }

    const granted = this.wowSystem.grantWow({
      wowType: opts.wowType,
      score: opts.score,
      quoteSnippet: opts.quoteSnippet,
      locale: this.locale,
      heroId: this.player.heroId,
      elapsedSec: this.elapsedSec,
    });

    // Record Stage 6 Wow highlight for SummaryView & 1080x1440 Poster export
    const cleanQuote =
      opts.quoteSnippet.trim() || this.lastSubtitle.trim().slice(0, 22);
    this.combat.recordWowHighlight({
      id: `wow_${++this.wowHighlightUid}`,
      wowType: opts.wowType,
      quoteSnippet: cleanQuote,
      fullText: this.lastSubtitle.trim() || cleanQuote,
      score: opts.score,
    });

    // V1.1: Wow grants instant bonus score!
    this.combat.addWowScoreBonus(granted.legendary);

    // Stage 4 Boss Channel 3: REBUTTAL Wow instantly shatters Owl King / Guardian shield!
    if (opts.wowType === 'REBUTTAL') {
      this.combat.breakActiveBossShield(this.monsters, 'ai');
    }

    this.wowBannerText = granted.bannerText;
    this.wowBannerType = granted.bannerType;
    this.wowBannerTimer = 2.6;

    if (granted.bonusCoins > 0) {
      this.combat.grantBonusCoins(granted.bonusCoins);
    }

    this.bus?.emit('combat:wow_strike', {
      quote: opts.quoteSnippet,
      wowType: opts.wowType,
      heroX: this.player.x,
      heroY: this.player.y,
    });
    this.camera.triggerHighlightPulse({
      focusX: this.player.x,
      focusY: this.player.y - 14,
      zoom: 1.28,
      holdSec: 1.15,
      priority: 'major',
    });

    if (granted.autoCastCard) {
      this.combat.executeUltimateCard(granted.autoCastCard, this.monsters);
    } else if (granted.immediateEffect) {
      this.combat.executeWowImmediate(
        granted.immediateEffect,
        opts.quoteSnippet,
        granted.legendary,
        this.monsters
      );
    } else {
      // Card added to 3-slot hand: celebratory chime + golden flash & sparks
      this.audio?.playBuffChime();
      this.lighting?.triggerGoldFlash(granted.legendary ? 0.65 : 0.45);
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#FFF8E7', '#F7B3BE'],
        16,
        1.25
      );
    }
  }

  private handleAiAnalyzeResult(res: AnalyzeResponse): void {
    if (this.destroyed || !this.combat || !this.wowSystem || !this.player) {
      return;
    }

    // 1. Channel 2 / 3 async AI defense break (supports regular bubbles AND 'boss' shield!)
    if (res.countersTargets.length > 0) {
      this.combat.applyAiCountersTargets(res.countersTargets, this.monsters);
    }

    const canSpawnAdds =
      !this.player.dead &&
      (this.runDirector.phase === 'COMBAT' ||
        this.runDirector.phase === 'BOSS');

    // 2. Rebuttal bubble -> attach to alive squirrel or spawn one on the rim
    if (res.rebuttal && canSpawnAdds) {
      this.combat.applyAiRebuttal(res.rebuttal, this.monsters, (bubble) => {
        if (!this.spawner) return null;
        return this.spawner.spawnRebuttalSquirrel(
          this.monsters,
          (m) => this.onMonsterSpawned(m),
          bubble,
          this.elapsedSec
        );
      });
    }

    // 3. Strawman bubble -> attach to alive scarecrow without bubble
    if (res.strawman && canSpawnAdds) {
      this.combat.applyAiStrawman(res.strawman, this.monsters);
    }

    // 4. V1.1 Delayed AI / offline content valuation bonus score!
    if (res.contentEval && canSpawnAdds) {
      const evalRes = this.scoreSystem.applyAiContentEval(
        res.contentEval,
        this.runDirector.mode
      );
      if (evalRes.bonus > 0) {
        this.audio?.playScoreBonusChime();
      }
    }

    // 5. Wow reward (respecting Upgrade-reduced global cooldown)
    if (
      canSpawnAdds &&
      res.wow.triggered &&
      res.wow.wowType !== 'NONE' &&
      res.wow.score >= 3 &&
      this.getEffectiveWowCooldownRemaining() <= 0
    ) {
      this.applyWowReward({
        wowType: res.wow.wowType,
        score: res.wow.score,
        quoteSnippet: res.wow.quoteSnippet || this.lastSubtitle.slice(0, 18),
      });
    }

    this.pushSnapshotNow();
  }

  private handleIncomingUtterance(utterance: UtteranceResult): void {
    this.clearSparkAndSilence();
    this.lastSubtitle = utterance.text;

    // L0 Tutorial utterance routing (100% deterministic, zero AI dependency)
    if (this.tutorial.isActive()) {
      if (this.tutorialFinishing || this.tutorialMeteorDelayTimer > 0) {
        this.pushSnapshotNow();
        return;
      }
      const result = this.combat?.handleUtterance(utterance, this.monsters);
      if (result) {
        const step = this.tutorial.getStep();
        const bulletCount = result.density.isValid
          ? result.density.bulletCount
          : 0;
        const scoreForTutorial =
          step === 3 && result.density.isValid
            ? Math.max(result.instantLangScore, bulletCount * 15)
            : 0;
        const adv = this.tutorial.onUtteranceBullets(
          bulletCount,
          scoreForTutorial
        );
        if (adv.stepAdvanced) {
          this.audio?.playBuffChime();
          this.lighting?.triggerGoldFlash(0.38);
          this.drainTutorialSpawnRequests();
        }
      }
      this.pushSnapshotNow();
      return;
    }

    const phase = this.runDirector.phase;

    // V1.1 Voice Shopping during SHOP_OPEN (买一/二/三/四, 刷新, 磨砺升级, 继续)
    if (phase === 'SHOP_OPEN') {
      const action = this.shopSystem.matchVoiceAction(
        utterance.text,
        this.locale
      );
      if (action) {
        if (action.type === 'buy_slot') {
          this.buyShopSlot(action.index);
        } else if (action.type === 'reroll') {
          this.rerollShop();
        } else if (action.type === 'hone_level') {
          this.buyShopLevelUp();
        } else if (action.type === 'close') {
          this.closeShop();
        }
      } else {
        this.pushSnapshotNow();
      }
      return;
    }

    // Stage 4 Voice Picking during TIME_UP
    if (phase === 'TIME_UP') {
      const action = this.runDirector.matchTimeUpVoice(
        utterance.text,
        this.locale
      );
      if (action !== null) {
        this.chooseTimeUpAction(action);
      } else {
        this.pushSnapshotNow();
      }
      return;
    }

    if (!this.isCombatVoiceActivePhase()) {
      this.pushSnapshotNow();
      return;
    }

    const result = this.combat?.handleUtterance(utterance, this.monsters);

    if (utterance.isWow) {
      const wowType: WowType = utterance.wowType ?? 'ANALOGY';
      const quoteSnippet =
        utterance.wowQuote?.trim() ||
        utterance.text.trim().slice(0, 20) ||
        '甜豆花才是早餐的灵魂！';
      this.applyWowReward({
        wowType,
        score: 4,
        quoteSnippet,
      });
    } else if (result?.density.isValid) {
      this.recentPlayerUtterances.push(utterance.text.trim());
      if (this.recentPlayerUtterances.length > 40) {
        this.recentPlayerUtterances.shift();
      }
      this.aiQueue?.pushUtterance(utterance.id, utterance.text);
    }

    this.pushSnapshotNow();
  }

  private handleVoiceError(err: VoiceError): void {
    if (err.code.startsWith('MIC_')) {
      this.micErrorCode = err.code;
      this.micActive = false;
      this.pushSnapshotNow();
      return;
    }

    // Non-blocking STT error toast (auto-clears after 6s)
    this.sttNotice = formatSttNotice(err);
    this.sttNoticeTimer = 6.0;
    this.pushSnapshotNow();
  }

  private async activateMockProvider(): Promise<void> {
    this.detachActiveVoice();
    const mock = new MockTextVoiceProvider();
    mock.setLatencyMs(this.mockLatencyMs);
    this.activeVoice = mock;
    this.mockVoice = mock;
    this.voiceInputSource = 'mock';
    this.micActive = false;
    this.attachVoiceListeners(mock);
    await mock.start(this.locale);
  }

  private clearSparkAndSilence(): void {
    this.silenceTimerSec = 0;
    if (this.activeSpark !== null) {
      this.activeSpark = null;
    }
  }

  private releaseSpaceFocus(): void {
    const prevState = this.focusState;
    if (
      prevState !== 'FOCUS_PAUSED' &&
      prevState !== 'FOCUS_CHARGING'
    ) {
      return;
    }

    this.focusState =
      this.bossReadSlowTimer > 0 ? 'PASSIVE_READ_SLOW' : 'NORMAL';
    this.chargeElapsedSec = 0;
    this.chargeParticleTimer = 0;
    this.chargeTickTimer = 0;

    this.lighting?.setFocusSlowMo(false);
    this.bgm?.setFocusLowpass(false);
    this.audio?.setFocusLowpass(false);
    this.player?.setCharging(false, 0);
    if (this.player) {
      this.camera.setSpaceCharge(false, 0, this.player.x, this.player.y);
      this.audio?.playZoomWhoosh(false);
    }

    if (prevState === 'FOCUS_CHARGING') {
      void this.activeVoice?.flushCharge();
      this.activeVoice?.setMode('active');
    } else {
      // Leaving FOCUS_PAUSED: switch directly to 'active' to preserve 300ms pre-roll
      this.activeVoice?.setMode('active');
    }

    this.pushSnapshotNow();
  }

  private getCurrentVadDiagnostics(): VadDiagnostics {
    const phase = this.runDirector.phase;
    if (this.activeVoice?.getDiagnostics) {
      return this.activeVoice.getDiagnostics();
    }
    return {
      state:
        phase === 'SHOP_OPEN' || phase === 'TIME_UP'
          ? 'picking'
          : this.focusState === 'FOCUS_CHARGING'
            ? 'charging'
            : this.focusState === 'FOCUS_PAUSED'
              ? 'paused_focus'
              : this.player?.speaking
                ? 'speaking'
                : 'listening',
      rms: Number((this.activeVoice?.getLevel() ?? 0).toFixed(4)),
      noiseFloor: 0.008,
      openThreshold: 0.02,
      echoGuardActive: false,
      inFlightStt: 0,
      consecutiveFailures: 0,
      lastSttLatencyMs: null,
      sttLatencyP50Ms: null,
      sttLatencyP90Ms: null,
    };
  }

  private readonly tick = (ticker: Ticker): void => {
    if (this.destroyed || !this.ready) return;
    if (
      !this.player ||
      !this.autoMove ||
      !this.targeting ||
      !this.spawner ||
      !this.combat ||
      !this.fx ||
      !this.stage ||
      !this.lighting ||
      !this.telemetry
    ) {
      return;
    }

    const rawDt = Math.min(
      ENGINE_CONSTANTS.MAX_RAW_DT_SEC,
      Math.max(0, ticker.deltaMS / 1000)
    );

    // Non-blocking STT notice auto-clear timer (rawDt)
    if (this.sttNoticeTimer > 0) {
      this.sttNoticeTimer = Math.max(0, this.sttNoticeTimer - rawDt);
      if (this.sttNoticeTimer <= 0 && this.sttNotice !== null) {
        this.sttNotice = null;
      }
    }

    if (this.wowBannerTimer > 0) {
      this.wowBannerTimer = Math.max(0, this.wowBannerTimer - rawDt);
      if (this.wowBannerTimer <= 0) {
        this.wowBannerText = null;
        this.wowBannerType = null;
      }
    }

    // L0 Campfire Tutorial loop (steps 1..6 + 3s ClimbCutscene exit)
    if (this.tutorial.isActive()) {
      this.tickTutorial(rawDt);
      return;
    }

    const phase = this.runDirector.phase;

    // 1. Frozen modal / pause / victory phases
    if (
      phase === 'PAUSED' ||
      phase === 'SHOP_OPEN' ||
      phase === 'TIME_UP' ||
      phase === 'VICTORY'
    ) {
      this.timeScale = 0;
      this.stage.applyCameraTransform(1, 0, 0);
      this.lighting.setFinalCountdownPulse(false, 0);
      this.scoreSystem.update(0, rawDt);
      this.telemetry.recordFrame(rawDt, 0);
      this.snapshotTimer += rawDt;
      if (this.snapshotTimer >= ENGINE_CONSTANTS.UI_SNAPSHOT_INTERVAL_SEC) {
        this.snapshotTimer = 0;
        this.pushSnapshotNow();
      }
      return;
    }

    // 2. 2.0s Hero Portrait Cut-in Stage Transition phase (Topic Mode)
    if (phase === 'PORTRAIT_TRANSITION') {
      this.timeScale = 0;
      this.stage.applyCameraTransform(1, 0, 0);
      this.scoreSystem.update(0, rawDt);

      const dirRes = this.runDirector.update(
        rawDt,
        0,
        this.scoreSystem.getTotalScore()
      );
      if (dirRes.phaseChanged && dirRes.phase === 'SHOP_OPEN') {
        this.onEnterShopOpen({
          enteredLayer: dirRes.enteredLayer,
          healHero: true,
        });
      }

      this.telemetry.recordFrame(rawDt, 0);
      this.snapshotTimer += rawDt;
      if (this.snapshotTimer >= ENGINE_CONSTANTS.UI_SNAPSHOT_INTERVAL_SEC) {
        this.snapshotTimer = 0;
        this.pushSnapshotNow();
      }
      return;
    }

    // 3. Space Focus Slow-Mo inspiration drain & Breathless Chant accumulation (rawDt)
    const mods = this.upgradeSystem.getModifiers();
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      if (this.player.dead) {
        this.releaseSpaceFocus();
      } else {
        this.inspirationSec = Math.max(0, this.inspirationSec - rawDt);

        if (this.focusState === 'FOCUS_CHARGING') {
          this.chargeElapsedSec = Math.min(
            mods.chargeMaxSec,
            this.chargeElapsedSec + rawDt
          );
          const progress =
            this.chargeElapsedSec / Math.max(1, mods.chargeMaxSec);
          this.player.setCharging(true, progress);
          this.camera.setSpaceCharge(true, progress, this.player.x, this.player.y);

          this.chargeParticleTimer += rawDt;
          const moteInterval = Math.max(0.035, 0.085 - progress * 0.045);
          if (this.chargeParticleTimer >= moteInterval) {
            this.chargeParticleTimer = 0;
            this.fx.spawnChargeInwardParticle(
              this.player.x,
              this.player.y,
              progress
            );
          }

          this.chargeTickTimer += rawDt;
          if (this.chargeTickTimer >= 0.24) {
            this.chargeTickTimer = 0;
            this.audio?.playChargeTick(progress);
          }
        }

        if (
          this.inspirationSec <= 0 ||
          (this.focusState === 'FOCUS_CHARGING' &&
            this.chargeElapsedSec >= mods.chargeMaxSec)
        ) {
          this.releaseSpaceFocus();
        }
      }
    }

    // PASSIVE_READ_SLOW countdown (2.0s @ 0.25x whenever Boss deploys a shield/question)
    if (this.bossReadSlowTimer > 0) {
      this.bossReadSlowTimer = Math.max(0, this.bossReadSlowTimer - rawDt);
      if (
        this.bossReadSlowTimer <= 0 &&
        this.focusState === 'PASSIVE_READ_SLOW'
      ) {
        this.focusState = 'NORMAL';
      }
    }

    // Topic Sparks silence timer (rawDt)
    if (!this.player.dead && (phase === 'COMBAT' || phase === 'BOSS')) {
      if (this.player.speaking) {
        this.clearSparkAndSilence();
      } else {
        this.silenceTimerSec += rawDt;
        if (
          this.silenceTimerSec >= ENGINE_CONSTANTS.SPARK_SILENCE_DELAY_SEC &&
          !this.activeSpark
        ) {
          const nextSpark = pickRandomSpark(this.locale, this.lastSpark);
          this.activeSpark = nextSpark;
          this.lastSpark = nextSpark;
        }
      }
    }

    // Hit-stop, death slow-mo, Space focus, and PASSIVE_READ_SLOW timeScale
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.timeScale = 0.06;
    } else if (this.deathSlowMoTimer > 0) {
      this.deathSlowMoTimer = Math.max(0, this.deathSlowMoTimer - rawDt);
      this.timeScale = ENGINE_CONSTANTS.DEATH_SLOWMO_SCALE;
    } else if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.timeScale = ENGINE_CONSTANTS.FOCUS_TIME_SCALE;
    } else if (this.bossReadSlowTimer > 0) {
      this.timeScale = ENGINE_CONSTANTS.BOSS_READ_SLOW_SCALE;
    } else {
      this.timeScale = 1.0;
    }

    const effectiveDt = rawDt * this.timeScale;
    this.animTimeSec += effectiveDt;
    if (!this.player.dead) {
      this.elapsedSec += effectiveDt;
    }

    // V1.1-P5 Cinematic Dynamic Camera System (driven by rawDt so zooms stay silky during slow-mo/hit-stop)
    const cam = this.camera.update(
      rawDt,
      { x: this.player.x, y: this.player.y },
      { allowAmbientPulse: phase === 'COMBAT' && !this.player.dead }
    );
    this.stage.applyCameraTransform(cam.zoom, cam.offsetX, cam.offsetY);

    // 4. Update ScoreSystem timers & advance V1.1 RunDirector state machine
    this.scoreSystem.update(effectiveDt, rawDt);
    const dirRes = this.runDirector.update(
      rawDt,
      effectiveDt,
      this.scoreSystem.getTotalScore()
    );
    if (dirRes.justBecameShaken) {
      for (let i = 0; i < this.monsters.length; i++) {
        const m = this.monsters[i];
        if (m.isAlive() && m.isTopicElite) {
          m.applyShaken();
        }
      }
      this.audio?.playDebuffWave();
      this.camera.addShake(2.5, 0.22);
      this.pushSnapshotNow();
    }
    if (dirRes.phaseChanged) {
      if (dirRes.phase === 'COMBAT') {
        this.spawnFloorCombatContent();
        this.pushSnapshotNow();
      } else if (dirRes.phase === 'BOSS' && dirRes.startBoss) {
        if (dirRes.spawnEndlessBoss) {
          this.prefetchGuardianQuestion();
        }
        this.spawnFloorBoss();
        this.pushSnapshotNow();
      } else if (dirRes.phase === 'SHOP_OPEN' && dirRes.openShop) {
        this.onEnterShopOpen({
          enteredLayer: dirRes.enteredLayer,
          healHero: dirRes.shopReason === 'next_floor',
        });
        return;
      } else if (dirRes.phase === 'STAGE_CLEAR' && dirRes.triggerStageClear) {
        this.onEnterStageClearVisuals();
      } else if (
        dirRes.phase === 'PORTRAIT_TRANSITION' &&
        dirRes.startPortraitTransition
      ) {
        this.onEnterPortraitTransitionVisuals();
        return;
      } else if (dirRes.phase === 'TIME_UP' && dirRes.triggerTimeUp) {
        this.onEnterTimeUp();
        return;
      }
    }

    const activePhase = this.runDirector.phase;

    // 5. Phase-specific spawning and STAGE_CLEAR rapid coin vacuum
    if (!this.player.dead) {
      if (activePhase === 'COMBAT') {
        this.spawner.update(
          effectiveDt,
          this.elapsedSec,
          this.monsters,
          (m) => this.onMonsterSpawned(m),
          {
            isBossFight: false,
            allowElites: this.runDirector.mode === 'free',
            mode: this.runDirector.mode,
            score: this.scoreSystem.getTotalScore(),
            wave: this.runDirector.wave,
          }
        );
      } else if (activePhase === 'BOSS') {
        this.spawner.update(
          effectiveDt,
          this.elapsedSec,
          this.monsters,
          (m) => this.onMonsterSpawned(m),
          {
            isBossFight: true,
            allowElites: false,
            mode: this.runDirector.mode,
            score: this.scoreSystem.getTotalScore(),
            wave: this.runDirector.wave,
          }
        );
      } else if (activePhase === 'STAGE_CLEAR') {
        this.combat.collectAllCoinsFast(effectiveDt);
      }
    }

    // 6. Stage 3/4 async AI Queue (/api/analyze + seamless local fallback)
    if (
      !this.player.dead &&
      (activePhase === 'COMBAT' || activePhase === 'BOSS') &&
      this.aiQueue &&
      this.wowSystem
    ) {
      const activeBubbles: MonsterBubble[] = [];
      let needStrawman = false;
      for (let i = 0; i < this.monsters.length; i++) {
        const m = this.monsters[i];
        if (!m.isAlive()) continue;
        if (m.bubble) {
          // Map boss_question to topic_argument for AnalyzeBubbleSchema compatibility
          const wireBubble: MonsterBubble =
            m.bubble.kind === 'boss_question'
              ? { ...m.bubble, kind: 'topic_argument' }
              : m.bubble;
          activeBubbles.push(wireBubble);
        } else if (m.kind === 'scarecrow') {
          needStrawman = true;
        }
      }

      this.aiQueue.update(effectiveDt, {
        locale: this.locale,
        mode: this.runDirector.mode,
        topic: this.runDirector.topicTitle || undefined,
        activeBubbles,
        wowOnCooldown: this.getEffectiveWowCooldownRemaining() > 0,
        needStrawman,
        getLiveBubbleIds: () => {
          const ids = new Set<string>();
          for (let i = 0; i < this.monsters.length; i++) {
            const m = this.monsters[i];
            if (m.isAlive() && m.bubble) {
              ids.add(m.bubble.id);
            }
          }
          return ids;
        },
        onResult: (res) => {
          this.handleAiAnalyzeResult(res);
        },
      });
    }

    // 7. Hero autonomous kiting (including Owl King dive-lane dodge!) + 360-degree aim
    this.autoMove.update(effectiveDt, this.player, this.monsters);
    const nearest = this.targeting.findNearestMonster(
      this.player.x,
      this.player.y,
      this.monsters
    );
    this.player.updateFacingAndAim(
      nearest ? { x: nearest.x, y: nearest.y } : null,
      this.player.vx,
      this.player.vy,
      effectiveDt
    );
    this.player.update(effectiveDt, this.animTimeSec, (dx, dy) => {
      this.fx?.spawnFootDust(dx, dy);
    });

    // 8. Combat, monster AI/attacks, projectiles & coins
    this.combat.update(effectiveDt, this.monsters);

    // 9. FX, stage ambient particles/vine, and multi-layer dynamic LightingSystem
    const activeBoss = this.findActiveBoss();
    this.lighting.setBossShieldPressure(
      Boolean(activeBoss && activeBoss.shieldHp > 0)
    );
    this.lighting.setFinalCountdownPulse(
      this.runDirector.isFinalCountdown && activePhase === 'COMBAT',
      this.runDirector.remainingTimeSec ?? 30
    );

    this.fx.update(effectiveDt);
    this.stage.update(effectiveDt, this.animTimeSec);
    this.lighting.update(
      effectiveDt,
      this.player.x,
      this.player.y - 12,
      this.player.speaking,
      this.activeVoice?.getLevel() ?? 0,
      this.animTimeSec,
      rawDt
    );

    // 10. Telemetry & <= 15Hz React UI snapshot
    this.frameCounter += 1;
    if (this.frameCounter === 12 && this.app) {
      this.sampleCenterPixelDiagnostic();
    }
    this.telemetry.recordFrame(rawDt, effectiveDt);
    this.snapshotTimer += rawDt;
    if (this.snapshotTimer >= ENGINE_CONSTANTS.UI_SNAPSHOT_INTERVAL_SEC) {
      this.snapshotTimer = 0;
      this.pushSnapshotNow();
    }
  };

  private notifyRunFinishedOnce(): void {
    if (this.runFinishedNotified || this.tutorial.isActive()) return;
    const phase = this.runDirector.phase;
    if (phase !== 'VICTORY' && phase !== 'DEATH') return;
    this.runFinishedNotified = true;
    this.onRunFinished?.(this.getRunResultPayload());
  }

  private notifyTutorialFinishedOnce(): void {
    if (this.tutorialFinishedNotified) return;
    this.tutorialFinishedNotified = true;
    this.onTutorialFinished?.();
  }

  private startTutorialFinishCutin(): void {
    if (this.tutorialFinishing || !this.tutorial.isActive()) return;
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.tutorialFinishing = true;
    this.tutorialFinishTimer = ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC;
    this.clearArenaMonstersAndProjectiles();
    this.activeVoice?.setMode('paused_focus');
    this.audio?.playStageClearFanfare();
    this.pushSnapshotNow();
  }

  private drainTutorialSpawnRequests(): void {
    if (!this.spawner || !this.combat) return;

    let req = this.tutorial.getPendingSpawnRequest();
    while (req !== null) {
      if (req.kind === 'parrots') {
        for (let i = 0; i < req.count; i++) {
          this.spawner.spawnMonster(
            'parrot',
            this.monsters,
            (m) => this.onMonsterSpawned(m),
            { hpMult: req.hpMult, preferredSpawnIdx: i }
          );
        }
      } else if (req.kind === 'rebuttal_squirrel') {
        // Clear stray parrots so the arguing squirrel is the clear focal point of Step 5
        for (let i = this.monsters.length - 1; i >= 0; i--) {
          const m = this.monsters[i];
          if (m.kind !== 'squirrel') {
            m.clearBubble();
            m.destroy();
            this.monsters.splice(i, 1);
          }
        }
        const bubbleText =
          this.locale === 'en-US' ? req.bubbleTextEn : req.bubbleTextZh;
        const bubble = this.combat.createBubble({
          kind: 'rebuttal',
          text: bubbleText,
          counterKeywords: req.counterKeywords,
          stubborn: true,
          tone: 'sassy',
        });
        this.spawner.spawnMonster(
          'squirrel',
          this.monsters,
          (m) => this.onMonsterSpawned(m),
          { initialBubble: bubble, hpMult: req.hpMult, preferredSpawnIdx: 1 }
        );
      } else if (req.kind === 'grant_meteor_card' && this.wowSystem) {
        const spec = WOW_REWARD_MAP.ANALOGY;
        const isEn = this.locale === 'en-US';
        const quote = isEn ? req.quoteSnippetEn : req.quoteSnippetZh;
        const card: UltimateCard = {
          id: `tutorial_meteor_${this.runSeq}`,
          kind: 'meteor',
          wowType: 'ANALOGY',
          name: isEn ? spec.nameEn : spec.name,
          badge: isEn ? spec.badgeEn : spec.badge,
          quoteSnippet: quote,
          iconPath: spec.iconPath,
          legendary: false,
          createdAtSec: this.elapsedSec,
        };
        this.wowSystem.cards.length = 0;
        this.wowSystem.cards.push(card);
        this.wowBannerText = isEn
          ? `${card.badge} "${quote}" → ${card.name}`
          : `${card.badge}「${quote}」→ ${card.name}`;
        this.wowBannerType = 'ANALOGY';
        this.wowBannerTimer = 2.6;
        this.audio?.playBuffChime();
        this.lighting?.triggerGoldFlash(0.5);
      }

      req = this.tutorial.getPendingSpawnRequest();
    }
  }

  private tickTutorial(rawDt: number): void {
    if (
      !this.player ||
      !this.autoMove ||
      !this.targeting ||
      !this.spawner ||
      !this.combat ||
      !this.fx ||
      !this.stage ||
      !this.lighting ||
      !this.telemetry
    ) {
      return;
    }

    // 1. 2.0s Hero Portrait cut-in completion after Step 6 Logic Meteor
    if (this.tutorialFinishing) {
      this.timeScale = 0;
      this.stage.applyCameraTransform(1, 0, 0);
      this.tutorialFinishTimer -= rawDt;
      if (this.tutorialFinishTimer <= 0) {
        this.tutorialFinishing = false;
        this.tutorial.stop();
        this.notifyTutorialFinishedOnce();
        this.pushSnapshotNow();
        return;
      }

      this.telemetry.recordFrame(rawDt, 0);
      this.snapshotTimer += rawDt;
      if (this.snapshotTimer >= ENGINE_CONSTANTS.UI_SNAPSHOT_INTERVAL_SEC) {
        this.snapshotTimer = 0;
        this.pushSnapshotNow();
      }
      return;
    }

    // Brief celebration pause after Step 6 Logic Meteor strike before portrait cut-in
    if (this.tutorialMeteorDelayTimer > 0) {
      this.tutorialMeteorDelayTimer -= rawDt;
      if (this.tutorialMeteorDelayTimer <= 0) {
        this.tutorialMeteorDelayTimer = 0;
        this.startTutorialFinishCutin();
        return;
      }
    }

    // 2. Space Focus Slow-Mo handling & Step 4 cumulative 1.0s check
    const mods = this.upgradeSystem.getModifiers();
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.inspirationSec = Math.max(0, this.inspirationSec - rawDt);
      if (this.tutorial.getStep() === 4) {
        const adv = this.tutorial.onFocusHoldTick(rawDt);
        if (adv.stepAdvanced) {
          this.audio?.playBuffChime();
          this.lighting.triggerGoldFlash(0.42);
          this.drainTutorialSpawnRequests();
          this.pushSnapshotNow();
        }
      }
      if (this.inspirationSec <= 0) {
        this.releaseSpaceFocus();
      }
    } else {
      // Keep inspiration topped up gently so player always has focus gauge ready for Step 4
      this.inspirationSec = Math.min(
        mods.maxInspirationSec,
        this.inspirationSec + rawDt * 1.4
      );
    }

    // 3. Time scale & camera shake
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.timeScale = 0.06;
    } else if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.timeScale = ENGINE_CONSTANTS.FOCUS_TIME_SCALE;
    } else {
      this.timeScale = 1.0;
    }

    const effectiveDt = rawDt * this.timeScale;
    this.animTimeSec += effectiveDt;
    this.elapsedSec += effectiveDt;

    const tutCam = this.camera.update(rawDt, {
      x: this.player.x,
      y: this.player.y,
    });
    this.stage.applyCameraTransform(tutCam.zoom, tutCam.offsetX, tutCam.offsetY);

    // 4. Keep tutorial training targets populated & vine synced
    let aliveParrots = 0;
    let aliveRebuttalSquirrels = 0;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (!m.isAlive()) continue;
      if (m.kind === 'parrot') aliveParrots += 1;
      if (m.kind === 'squirrel' && m.bubble !== null) {
        aliveRebuttalSquirrels += 1;
      }
    }
    this.tutorial.replenishTargetsIfNeeded(
      aliveParrots,
      aliveRebuttalSquirrels
    );
    this.drainTutorialSpawnRequests();

    // Keep hero safely alive throughout tutorial
    if (this.player.hp < 25) {
      this.player.hp = 25;
    }

    // 5. Movement, combat, FX, stage & lighting
    this.autoMove.update(effectiveDt, this.player, this.monsters);
    const nearest = this.targeting.findNearestMonster(
      this.player.x,
      this.player.y,
      this.monsters
    );
    this.player.updateFacingAndAim(
      nearest ? { x: nearest.x, y: nearest.y } : null,
      this.player.vx,
      this.player.vy,
      effectiveDt
    );
    this.player.update(effectiveDt, this.animTimeSec, (dx, dy) => {
      this.fx?.spawnFootDust(dx, dy);
    });

    this.combat.update(effectiveDt, this.monsters);
    this.fx.update(effectiveDt);
    this.stage.update(effectiveDt, this.animTimeSec);
    this.lighting.update(
      effectiveDt,
      this.player.x,
      this.player.y - 12,
      this.player.speaking,
      this.activeVoice?.getLevel() ?? 0,
      this.animTimeSec,
      rawDt
    );

    this.frameCounter += 1;
    if (this.frameCounter === 12 && this.app) {
      this.sampleCenterPixelDiagnostic();
    }
    this.telemetry.recordFrame(rawDt, effectiveDt);
    this.snapshotTimer += rawDt;
    if (this.snapshotTimer >= ENGINE_CONSTANTS.UI_SNAPSHOT_INTERVAL_SEC) {
      this.snapshotTimer = 0;
      this.pushSnapshotNow();
    }
  }

  private pushSnapshotNow(): void {
    if (this.destroyed || !this.player || !this.combat || !this.telemetry) {
      return;
    }

    const vad = this.getCurrentVadDiagnostics();
    const mods = this.upgradeSystem.getModifiers();
    const estimatedVineEnergyPerMin =
      this.elapsedSec > 0.5
        ? Number(
            (
              (this.combat.estimatedVineEnergyTotal / this.elapsedSec) *
              60
            ).toFixed(1)
          )
        : 0;

    const activeBubblesCount = this.combat.countActiveBubbles(this.monsters);

    // Pick best counterable bubble hint (prefer boss question & stubborn bubbles nearest to hero)
    let hintMonster: Monster | null = null;
    let hintScore = Infinity;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (!m.isAlive() || !m.bubble || m.bubble.counterKeywords.length === 0) {
        continue;
      }
      const distSq = (m.x - this.player.x) ** 2 + (m.y - this.player.y) ** 2;
      const bossBias = m.kind === 'owl_king' ? -2_000_000 : 0;
      const priorityBias = m.bubble.stubborn ? 0 : 1_000_000;
      const score = distSq + bossBias + priorityBias;
      if (score < hintScore) {
        hintScore = score;
        hintMonster = m;
      }
    }

    const activeBoss = this.findActiveBoss();
    const isTutorialActive = this.tutorial.isActive();
    const scoreSnap = this.scoreSystem.getSnapshot();
    const runPhase: RunPhase = isTutorialActive
      ? this.tutorialFinishing
        ? 'PORTRAIT_TRANSITION'
        : 'COMBAT'
      : this.runDirector.phase;

    const tutorialPortrait =
      isTutorialActive && this.tutorialFinishing
        ? {
            heroId: this.heroId,
            fromFloor: 0,
            toFloor: 1,
            nextLayerId: L1_ROOTS_LAYER.id,
            nextLayerName: L1_ROOTS_LAYER.name,
            themeHex: '#2C5234',
            quoteIndex: 0,
            elapsedSec: Math.max(
              0,
              ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC -
                this.tutorialFinishTimer
            ),
            durationSec: ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC,
            canSkip:
              ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC -
                this.tutorialFinishTimer >=
              ENGINE_CONSTANTS.PORTRAIT_SKIP_UNLOCK_SEC,
            score: scoreSnap.totalScore,
            heroLevel: this.heroLevel,
          }
        : null;

    const telemetrySnap = this.telemetry.buildSnapshot({
      monsterCount: this.monsters.length,
      projectileCount: this.combat.getProjectileCount(),
      particleCount: this.fx?.getParticleCount() ?? 0,
      coinCount: this.combat.getCoinCount(),
      timeScale: this.timeScale,
      lightRadius:
        this.lighting?.getCurrentRadius() ?? ENGINE_CONSTANTS.LIGHT_BASE_RADIUS,
      rendererInfo: this.rendererInfo,
      vad,
      estimatedVineEnergyPerMin,
      aiInFlight: this.aiQueue?.inFlight ?? false,
      aiSource: this.aiQueue?.lastSource ?? 'idle',
      activeBubblesCount,
      wowCooldownRemainingSec: this.getEffectiveWowCooldownRemaining(),
    });

    this.onSnapshot({
      ready: this.ready,
      heroId: this.player.heroId,
      weaponId: this.player.weaponId,
      weaponRefine: this.player.weaponRefine,
      weaponTier: this.player.weaponTier,
      weaponLevel: this.weaponLevel,
      locale: this.locale,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      coins: this.combat.collectedCoins,
      kills: this.combat.kills,
      defenseBreaks: this.combat.defenseBreaks,
      wowCount: this.wowSystem?.wowCount ?? 0,
      rangerCombo: this.combat.rangerCombo,
      speaking: this.player.speaking,
      speechShieldActive: this.player.isSpeechShieldActive(),
      voiceLevel: this.activeVoice?.getLevel() ?? 0,
      voiceInputSource: this.voiceInputSource,
      micActive: this.micActive,
      micErrorCode: this.micErrorCode,
      sttNotice: this.sttNotice,
      focusState: this.focusState,
      inspirationSec: Number(this.inspirationSec.toFixed(2)),
      maxInspirationSec: mods.maxInspirationSec,
      chargeUnlocked: mods.chargeUnlocked,
      chargeElapsedSec: Number(this.chargeElapsedSec.toFixed(2)),
      maxChargeSec: mods.chargeMaxSec,
      activeSpark: isTutorialActive ? null : this.activeSpark,
      bgmMuted: this.bgmMuted,
      cards: this.wowSystem?.getCardsSnapshot() ?? [],
      autoCastCards: this.wowSystem?.autoCastCards ?? false,
      activeBuffs: this.wowSystem?.getActiveBuffs() ?? {
        overloadRemainingSec: 0,
        speechlessRemainingSec: 0,
        stormRemainingSec: 0,
        frostRemainingSec: 0,
      },
      activeBubbleHintKeyword:
        hintMonster?.bubble?.counterKeywords[0] ?? null,
      activeBubbleHintText: hintMonster?.bubble?.text ?? null,
      mode: this.runDirector.mode,
      topicId: this.runDirector.topicId,
      topicTitle: this.runDirector.topicTitle,
      runPhase,
      floor: isTutorialActive ? 0 : this.runDirector.floor,
      layerId: this.currentLayerConfig.id,
      layerName: this.currentLayerConfig.name,
      layerIntroTitle:
        !isTutorialActive &&
        (runPhase === 'LAYER_INTRO' || runPhase === 'RUN_INTRO')
          ? this.runDirector.mode === 'free'
            ? this.locale === 'en-US'
              ? 'ENDLESS ARENA · SPEAK TO FIGHT!'
              : '言灵已燃 · 无尽开战！'
            : this.runDirector.getLayerTitle(
                this.runDirector.floor,
                this.currentLayerConfig.name
              )
          : null,
      heroLevel: this.heroLevel,
      score: scoreSnap.totalScore,
      combatScore: scoreSnap.combatScore,
      fluencyScore: scoreSnap.fluencyScore,
      aiContentScore: scoreSnap.aiContentScore,
      speechCombo: scoreSnap.speechCombo,
      comboMult: scoreSnap.comboMult,
      avgContentQuality: scoreSnap.avgContentQuality,
      recentBonusPopup: scoreSnap.recentBonusPopup,
      wave: isTutorialActive ? 1 : this.runDirector.wave,
      threatLevel: isTutorialActive ? 1 : this.runDirector.threatLevel,
      nextSupplyScore: this.runDirector.getNextSupplyScore(),
      supplyProgress: Number(
        this.runDirector.getSupplyProgress(scoreSnap.totalScore).toFixed(3)
      ),
      targetFloorScore: this.runDirector.getTargetFloorScore(),
      floorStartScore: this.runDirector.getFloorStartScore(),
      elitesRemaining: isTutorialActive ? 0 : this.runDirector.elitesRemaining,
      elitesTotal: isTutorialActive ? 0 : this.runDirector.elitesTotal,
      elitesShaken: isTutorialActive ? false : this.runDirector.isElitesShaken,
      portraitTransition: isTutorialActive
        ? tutorialPortrait
        : this.runDirector.getPortraitTransitionSnapshot(this.heroLevel),
      freeDurationSec: this.runDirector.freeDurationSec,
      remainingTimeSec: isTutorialActive
        ? null
        : this.runDirector.remainingTimeSec !== null
          ? Math.ceil(this.runDirector.remainingTimeSec)
          : null,
      isFinalCountdown: isTutorialActive
        ? false
        : this.runDirector.isFinalCountdown,
      upgradeChoices: isTutorialActive
        ? []
        : this.upgradeSystem.getCurrentChoices(),
      shop: isTutorialActive ? null : this.shopSystem.getSnapshot(),
      ownedUpgrades: this.upgradeSystem.getOwnedSnapshot(),
      boss: isTutorialActive ? null : (activeBoss?.getBossSnapshot() ?? null),
      tutorial: this.tutorial.getSnapshot(this.locale),
      dead: this.player.dead,
      elapsedSec: this.elapsedSec,
      lastSubtitle: this.lastSubtitle,
      wowBannerText: this.wowBannerText,
      wowBannerType: this.wowBannerType,
      debugPolygon: this.stage?.isDebugPolygonVisible() ?? false,
      grayscale: false,
      telemetry: telemetrySnap,
    });
  }

  private sampleCenterPixelDiagnostic(): void {
    if (!this.app) return;
    const base = this.app.renderer.name || this.rendererPreference;
    try {
      const c = this.app.canvas;
      const gl =
        (c.getContext('webgl2') as WebGL2RenderingContext | null) ??
        (c.getContext('webgl') as WebGLRenderingContext | null);
      if (gl) {
        const px = new Uint8Array(4);
        gl.readPixels(320, 180, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const hex = `#${Array.from(px.slice(0, 3))
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()}`;
        this.rendererInfo = `${base} · center ${hex}`;
        return;
      }
      const ctx2d = c.getContext('2d');
      if (ctx2d) {
        const px = ctx2d.getImageData(320, 180, 1, 1).data;
        const hex = `#${[px[0], px[1], px[2]]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()}`;
        this.rendererInfo = `${base} · center ${hex}`;
      }
    } catch {
      this.rendererInfo = base;
    }
  }

  // --- Public GameEngineHandle methods ---

  startTutorial(opts?: {
    heroId?: HeroId;
    weaponLevel?: number;
    locale?: LocaleCode;
  }): void {
    if (this.destroyed || !this.player || !this.combat || !this.stage) return;

    this.runSeq += 1;
    this.audio?.unlock();

    if (opts?.heroId && opts.heroId !== this.heroId) {
      this.heroId = opts.heroId;
      this.player.setHero(opts.heroId);
    }
    if (opts?.weaponLevel !== undefined) {
      this.weaponLevel = clampWeaponLevel(opts.weaponLevel);
      this.weaponTier = weaponTierFromLevel(this.weaponLevel);
      this.player.setWeaponTier(this.weaponTier);
      this.combat.setWeaponLevel(this.weaponLevel);
    }
    if (opts?.locale && opts.locale !== this.locale) {
      this.locale = opts.locale;
      this.combat.setLocale(opts.locale);
    }

    this.runFinishedNotified = false;
    this.tutorialFinishedNotified = false;
    this.tutorialFinishing = false;
    this.tutorialFinishTimer = 0;
    this.tutorialMeteorDelayTimer = 0;
    this.settledEarly = false;
    this.heroLevel = 1;
    this.weaponId = getStarterWeaponId(this.heroId);
    this.weaponRefine = 0;
    this.scoreSystem.reset();
    this.shopSystem.reset();

    this.focusState = 'NORMAL';
    this.bossReadSlowTimer = 0;
    this.chargeElapsedSec = 0;
    this.chargeParticleTimer = 0;
    this.chargeTickTimer = 0;
    this.lighting?.setFocusSlowMo(false);
    this.lighting?.setBossShieldPressure(false);
    this.lighting?.setFinalCountdownPulse(false, 0);
    this.bgm?.setFocusLowpass(false);
    this.bgm?.setBossIntensity(false);
    this.audio?.setFocusLowpass(false);

    this.upgradeSystem.reset();
    this.inspirationSec = this.upgradeSystem.getModifiers().maxInspirationSec;

    this.clearArenaMonstersAndProjectiles();
    this.combat.reset();
    this.combat.setMode('free');
    this.wowSystem?.reset();
    this.aiQueue?.reset();
    this.fx?.clear();
    this.telemetry?.reset();

    this.elapsedSec = 0;
    this.hitStopTimer = 0;
    this.deathSlowMoTimer = 0;
    this.timeScale = 1.0;
    this.camera.reset();
    this.stage.applyCameraTransform(1, 0, 0);
    this.silenceTimerSec = 0;
    this.activeSpark = null;
    this.lastSubtitle = '';
    this.wowBannerText = null;
    this.wowBannerType = null;
    this.wowBannerTimer = 0;

    // Switch stage, lighting, and auto-move to L0 Campfire layer
    this.currentLayerConfig = L0_CAMP_LAYER;
    this.stage.switchLayer(L0_CAMP_LAYER);
    this.lighting?.setLayerConfig(L0_CAMP_LAYER);
    this.autoMove?.setWalkPolygon(L0_CAMP_LAYER.walkPolygon);
    this.spawner?.setLayer(L0_CAMP_LAYER, 1);

    const center = polygonCenter(L0_CAMP_LAYER.walkPolygon);
    this.player.reset(center.x, center.y);

    // Switch BGM to cozy campfire lobby track
    this.bgm?.switchTrack(BGM_LOBBY_URL);

    // Start 6-step TutorialDirector and spawn Step 1 targets
    this.tutorial.start();
    this.drainTutorialSpawnRequests();
    this.activeVoice?.setMode('active');
    this.pushSnapshotNow();
  }

  skipTutorial(): void {
    if (this.destroyed) return;
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.tutorialFinishing = false;
    this.tutorialFinishTimer = 0;
    this.tutorialMeteorDelayTimer = 0;
    this.tutorial.stop();
    this.notifyTutorialFinishedOnce();
    this.pushSnapshotNow();
  }

  startNewRun(opts: RunStartOptions): void {
    if (this.destroyed || !this.player || !this.combat || !this.stage) return;

    if (opts.isTutorial) {
      this.startTutorial({
        heroId: opts.heroId,
        weaponLevel: opts.weaponLevel,
        locale: opts.locale,
      });
      return;
    }

    this.runSeq += 1;
    this.audio?.unlock();

    // Exit any active tutorial state cleanly
    this.tutorial.stop();
    this.tutorialFinishing = false;
    this.tutorialFinishTimer = 0;
    this.tutorialMeteorDelayTimer = 0;
    this.runFinishedNotified = false;
    this.settledEarly = false;
    this.heroLevel = 1;
    this.scoreSystem.reset();
    this.shopSystem.reset();

    if (opts.heroId && opts.heroId !== this.heroId) {
      this.heroId = opts.heroId;
      this.player.setHero(opts.heroId);
    }
    this.weaponId = getStarterWeaponId(this.heroId);
    this.weaponRefine = 0;
    this.player.setWeaponId(this.weaponId, 0);
    if (opts.weaponLevel !== undefined) {
      this.weaponLevel = clampWeaponLevel(opts.weaponLevel);
      this.weaponTier = weaponTierFromLevel(this.weaponLevel);
      this.player.setWeaponTier(this.weaponTier);
      this.combat.setWeaponLevel(this.weaponLevel);
    } else if (opts.weaponTier && opts.weaponTier !== this.weaponTier) {
      this.weaponTier = opts.weaponTier;
      this.weaponLevel = clampWeaponLevel(opts.weaponTier);
      this.player.setWeaponTier(opts.weaponTier);
      this.combat.setWeaponLevel(this.weaponLevel);
    } else {
      this.combat.setWeaponLevel(this.weaponLevel);
    }
    if (opts.locale && opts.locale !== this.locale) {
      this.locale = opts.locale;
      this.combat.setLocale(opts.locale);
    }

    const mode = opts.mode;
    const freeDurationSec = opts.freeDurationSec ?? 0;
    // V1.1: Endless defaults to L3 Canopy single fixed arena; Topic starts at L1
    const startFloor =
      opts.startFloor !== undefined
        ? Math.max(1, Math.min(4, Math.floor(opts.startFloor)))
        : mode === 'free'
          ? 3
          : 1;
    const topicId = opts.topicId ?? 'sweet_vs_salty_tofu';
    const topicDef = getTopicById(topicId);
    const customTitle = opts.customTopicTitle?.trim();
    const topicTitle =
      mode === 'topic'
        ? customTitle ||
          (topicDef
            ? this.locale === 'en-US'
              ? topicDef.titleEn
              : topicDef.titleZh
            : topicId)
        : '';

    // Reset focus, cutscene, and per-run systems
    this.focusState = 'NORMAL';
    this.bossReadSlowTimer = 0;
    this.chargeElapsedSec = 0;
    this.chargeParticleTimer = 0;
    this.chargeTickTimer = 0;
    this.lighting?.setFocusSlowMo(false);
    this.lighting?.setBossShieldPressure(false);
    this.lighting?.setFinalCountdownPulse(false, 0);
    this.bgm?.setFocusLowpass(false);
    this.audio?.setFocusLowpass(false);

    this.upgradeSystem.reset();
    this.inspirationSec = this.upgradeSystem.getModifiers().maxInspirationSec;

    this.combat.reset();
    this.combat.setMode(mode);
    this.wowSystem?.reset();
    this.aiQueue?.reset();
    this.fx?.clear();
    this.telemetry?.reset();

    this.recentPlayerUtterances = [];
    this.guardianQuestion = null;
    this.elapsedSec = 0;
    this.hitStopTimer = 0;
    this.deathSlowMoTimer = 0;
    this.timeScale = 1.0;
    this.camera.reset();
    this.stage.applyCameraTransform(1, 0, 0);
    this.silenceTimerSec = 0;
    this.activeSpark = null;
    this.lastSubtitle = '';
    this.wowBannerText = null;
    this.wowBannerType = null;
    this.wowBannerTimer = 0;

    this.runDirector.startRun({
      mode,
      topicId,
      topicTitle,
      freeDurationSec,
      startFloor,
      heroId: this.heroId,
    });

    if (mode === 'topic') {
      this.prefetchTopicPrep(topicId, topicTitle);
    } else {
      this.topicPrep = null;
    }

    this.bgm?.switchTrack(BGM_BATTLE_URL);
    this.enterFloor(startFloor, { resetPlayerHp: true });
    if (this.player) {
      this.camera.triggerRunIntro(this.player.x, this.player.y);
      const introCam = this.camera.getTransform();
      this.stage.applyCameraTransform(
        introCam.zoom,
        introCam.offsetX,
        introCam.offsetY
      );
      this.audio?.playZoomWhoosh(true);
    }
    this.pushSnapshotNow();
  }

  pickUpgrade(index: number): void {
    this.buyShopSlot(index);
  }

  buyShopSlot(index: number): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'SHOP_OPEN' ||
      !this.combat ||
      !this.player
    ) {
      return;
    }

    const res = this.shopSystem.buySlot(index, this.combat.collectedCoins);
    if (!res.ok || !res.slot) {
      return;
    }

    this.audio?.unlock();
    if (res.cost > 0) {
      this.combat.spendCoins(res.cost);
    }

    const slot = res.slot;
    if (slot.kind === 'weapon' && slot.weaponId) {
      this.weaponId = slot.weaponId;
      this.weaponRefine = 0;
      this.player.setWeaponId(slot.weaponId, 0);
      this.audio?.playLevelUp();
      this.lighting?.triggerGoldFlash(0.42);
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#FFF8E7', getWeaponDef(slot.weaponId).accentHex],
        24,
        1.45
      );
    } else if (slot.kind === 'weapon_refine') {
      this.weaponRefine += 1;
      this.player.setWeaponId(this.weaponId, this.weaponRefine);
      this.audio?.playLevelUp();
      this.lighting?.triggerGoldFlash(0.35);
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#FFF8E7', '#F5A84A'],
        20,
        1.35
      );
    } else if (slot.kind === 'upgrade' && slot.upgradeId) {
      const prevMaxInsp = this.upgradeSystem.getModifiers().maxInspirationSec;
      this.upgradeSystem.grantUpgrade(slot.upgradeId);
      const nextMaxInsp = this.upgradeSystem.getModifiers().maxInspirationSec;
      if (nextMaxInsp > prevMaxInsp) {
        this.inspirationSec = Math.min(
          nextMaxInsp,
          this.inspirationSec + (nextMaxInsp - prevMaxInsp)
        );
      }
      this.audio?.playShopBuy();
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#B5CF6A', '#FFF8E7'],
        16,
        1.2
      );
    } else if (slot.kind === 'card' && slot.cardKind && this.wowSystem) {
      this.wowSystem.addPurchasedCard(
        slot.cardKind,
        this.locale,
        this.elapsedSec
      );
      this.audio?.playShopBuy();
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#A9D8EC', '#FFF8E7'],
        16,
        1.2
      );
    } else if (slot.kind === 'heal') {
      const amt = Math.max(
        1,
        Math.round(this.player.maxHp * (slot.healRatio ?? 0.45))
      );
      const healed = this.player.heal(amt);
      this.audio?.playHeroHeal();
      this.audio?.playShopBuy();
      if (healed > 0) {
        this.fx?.spawnHealNumber(this.player.x, this.player.y, healed);
      }
    }

    this.pushSnapshotNow();
  }

  rerollShop(): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'SHOP_OPEN' ||
      !this.combat ||
      !this.player
    ) {
      return;
    }
    const res = this.shopSystem.reroll({
      heroId: this.heroId,
      heroLevel: this.heroLevel,
      equippedWeaponId: this.weaponId,
      weaponRefine: this.weaponRefine,
      runCoins: this.combat.collectedCoins,
      hpRatio: this.player.hp / Math.max(1, this.player.maxHp),
      upgradeSystem: this.upgradeSystem,
    });
    if (!res.ok) return;
    this.audio?.unlock();
    this.combat.spendCoins(res.cost);
    this.audio?.playShopBuy();
    this.pushSnapshotNow();
  }

  buyShopLevelUp(): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'SHOP_OPEN' ||
      !this.combat ||
      !this.player
    ) {
      return;
    }
    const cost = this.shopSystem.getHoneLevelCost(this.heroLevel);
    if (this.combat.collectedCoins < cost) return;

    this.audio?.unlock();
    this.combat.spendCoins(cost);
    this.heroLevel += 1;
    this.player.applyHeroLevel(this.heroLevel, { grantHpGain: true });
    const bonusHeal = Math.max(1, Math.round(this.player.maxHp * 0.1));
    this.player.heal(bonusHeal);
    this.shopSystem.onHeroLevelChanged(this.heroLevel);

    this.audio?.playLevelUp();
    this.lighting?.triggerGoldFlash(0.32);
    this.fx?.spawnSparks(
      this.player.x,
      this.player.y - 16,
      ['#FFD166', '#FFF8E7', '#B5CF6A'],
      18,
      1.3
    );
    this.pushSnapshotNow();
  }

  closeShop(): void {
    if (this.destroyed || this.runDirector.phase !== 'SHOP_OPEN') return;
    this.audio?.unlock();
    this.shopSystem.closeShop();
    this.runDirector.completeShopClose();
    if (this.player && this.heroLevel > 1 && this.heroLevel % 5 === 0) {
      this.camera.triggerHighlightPulse({
        focusX: this.player.x,
        focusY: this.player.y - 14,
        zoom: 1.24,
        holdSec: 1.0,
        priority: 'major',
      });
    }
    this.activeVoice?.setMode('active');
    this.pushSnapshotNow();
  }

  debugGrantCoins(amount = 100): void {
    if (this.destroyed || !this.combat) return;
    this.audio?.unlock();
    this.combat.grantBonusCoins(amount);
    this.pushSnapshotNow();
  }

  debugOpenShop(): void {
    if (this.destroyed || !this.ready || this.tutorial.isActive()) return;
    if (!this.runDirector.openDebugShop()) return;
    this.audio?.unlock();
    this.onEnterShopOpen({ healHero: false });
  }

  skipPortraitTransition(): void {
    if (this.destroyed || !this.ready) return;
    if (this.tutorial.isActive() && this.tutorialFinishing) {
      const elapsed =
        ENGINE_CONSTANTS.PORTRAIT_TRANSITION_SEC - this.tutorialFinishTimer;
      if (elapsed >= ENGINE_CONSTANTS.PORTRAIT_SKIP_UNLOCK_SEC) {
        this.tutorialFinishTimer = 0;
        this.tutorialFinishing = false;
        this.tutorial.stop();
        this.notifyTutorialFinishedOnce();
        this.pushSnapshotNow();
      }
      return;
    }

    const res = this.runDirector.skipPortraitTransition();
    if (res && res.phaseChanged && res.phase === 'SHOP_OPEN') {
      this.onEnterShopOpen({
        enteredLayer: res.enteredLayer,
        healHero: true,
      });
    }
  }

  chooseTimeUpAction(action: 'settle' | 'extend_2m' | 'unlimited'): void {
    if (this.destroyed || this.runDirector.phase !== 'TIME_UP') return;
    this.audio?.unlock();
    this.runDirector.chooseTimeUpAction(action);

    if (action === 'settle') {
      this.settledEarly = false;
      this.audio?.playStageClearFanfare();
      this.activeVoice?.setMode('paused_focus');
      this.pushSnapshotNow();
      this.notifyRunFinishedOnce();
      return;
    } else {
      this.audio?.playBuffChime();
      this.activeVoice?.setMode('active');
    }
    this.pushSnapshotNow();
  }

  togglePause(): void {
    if (this.destroyed || !this.ready) return;
    const prev = this.runDirector.phase;
    this.runDirector.togglePause();
    const next = this.runDirector.phase;
    if (prev === next) return;

    if (next === 'PAUSED') {
      if (
        this.focusState === 'FOCUS_PAUSED' ||
        this.focusState === 'FOCUS_CHARGING'
      ) {
        this.releaseSpaceFocus();
      }
      this.activeVoice?.setMode('paused_focus');
    } else {
      this.activeVoice?.setMode('active');
    }
    this.pushSnapshotNow();
  }

  settleRunNow(): void {
    if (this.destroyed || !this.ready) return;
    if (this.tutorial.isActive()) {
      this.skipTutorial();
      return;
    }
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.settledEarly = true;
    this.runDirector.settleNow();
    this.audio?.playStageClearFanfare();
    this.activeVoice?.setMode('paused_focus');
    this.pushSnapshotNow();
    this.notifyRunFinishedOnce();
  }

  debugJumpFloor(floor: number): void {
    if (this.destroyed || !this.ready) return;
    const safeFloor = Math.max(1, Math.floor(floor));
    this.audio?.unlock();
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.bossReadSlowTimer = 0;
    this.focusState = 'NORMAL';
    this.runDirector.jumpToFloor(safeFloor);
    this.enterFloor(safeFloor, { resetPlayerHp: false });
    this.pushSnapshotNow();
  }

  debugAddScore(points = 600): void {
    if (this.destroyed || !this.ready) return;
    this.audio?.unlock();
    const phase = this.runDirector.phase;
    if (phase === 'BOSS') {
      const boss = this.findActiveBoss();
      if (boss) {
        if (boss.shieldHp > 0) {
          this.combat?.breakBossShield(boss, 'keyword');
        } else {
          boss.takeDamage(boss.maxHp * 2, 0, -1, 0, true);
        }
      }
      this.pushSnapshotNow();
      return;
    }

    const added = this.scoreSystem.addBonusScore(
      Math.max(100, Math.round(points)),
      '调试加分'
    );
    if (added > 0) {
      this.audio?.playScoreBonusChime();
    }
    if (this.tutorial.isActive() && this.tutorial.getStep() === 3) {
      const adv = this.tutorial.addStep3Score(added);
      if (adv.stepAdvanced) {
        this.drainTutorialSpawnRequests();
      }
    }
    this.pushSnapshotNow();
  }

  setHero(heroId: HeroId): void {
    this.heroId = heroId;
    this.weaponId = getStarterWeaponId(heroId);
    this.weaponRefine = 0;
    this.runDirector.setHeroId(heroId);
    this.player?.setHero(heroId);
    if (this.combat && heroId !== 'feather_ranger') {
      this.combat.rangerCombo = 0;
    }
    this.pushSnapshotNow();
  }

  setWeaponId(weaponId: WeaponId): void {
    const def = getWeaponDef(weaponId);
    if (!def) return;
    if (def.heroId !== this.heroId) {
      this.setHero(def.heroId);
    }
    this.weaponId = weaponId;
    this.weaponRefine = 0;
    this.player?.setWeaponId(weaponId, 0);
    if (this.player) {
      this.fx?.spawnSparks(
        this.player.x,
        this.player.y - 16,
        ['#FFD166', '#FFF8E7', def.accentHex],
        18,
        1.3
      );
    }
    this.pushSnapshotNow();
  }

  setWeaponTier(tier: WeaponTier): void {
    this.weaponTier = tier;
    this.weaponLevel = clampWeaponLevel(tier);
    this.player?.setWeaponTier(tier);
    this.combat?.setWeaponLevel(this.weaponLevel);
    this.pushSnapshotNow();
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
    this.combat?.setLocale(locale);
    if (this.activeSpark !== null) {
      const refreshed = pickRandomSpark(locale, null);
      this.activeSpark = refreshed;
      this.lastSpark = refreshed;
    }
    if (this.activeVoice) {
      void this.activeVoice.start(locale).catch(() => {});
    }
    this.pushSnapshotNow();
  }

  setMockLatency(ms: number): void {
    this.mockLatencyMs = Math.max(0, Math.round(ms));
    this.mockVoice?.setLatencyMs(this.mockLatencyMs);
  }

  setSimulatedVoiceHold(holding: boolean): void {
    if (holding) {
      this.audio?.unlock();
      if (!this.bgmMuted) this.bgm?.unlockAndPlay();
    }
    this.mockVoice?.setManualHold(holding);
  }

  async setVoiceInputSource(source: VoiceInputSource): Promise<boolean> {
    if (this.destroyed) return false;
    const switchSeq = ++this.voiceSwitchSeq;

    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }

    if (source === 'mock') {
      this.micErrorCode = null;
      await this.activateMockProvider();
      if (this.destroyed || switchSeq !== this.voiceSwitchSeq) return false;
      this.pushSnapshotNow();
      return true;
    }

    // Switching to real microphone (VadRestSttProvider)
    this.audio?.unlock();
    if (!this.bgmMuted) {
      this.bgm?.unlockAndPlay();
    }

    this.detachActiveVoice();
    this.micErrorCode = null;
    this.micActive = false;

    const mic = new VadRestSttProvider({ byok: this.byokConfig });
    this.activeVoice = mic;
    let capturedErrorCode: string | null = null;
    this.attachVoiceListeners(mic, (err) => {
      if (err.code.startsWith('MIC_')) {
        capturedErrorCode = err.code;
      }
    });

    try {
      await mic.start(this.locale);
      if (this.destroyed || switchSeq !== this.voiceSwitchSeq) {
        mic.stop();
        return false;
      }
      this.voiceInputSource = 'mic';
      this.micActive = true;
      this.micErrorCode = null;
      // Safari can temporarily suspend output AudioContexts while opening a mic stream;
      // gently re-unlock SFX & BGM right after mic acquisition succeeds.
      this.audio?.unlock();
      if (!this.bgmMuted) {
        this.bgm?.unlockAndPlay();
      }
      this.pushSnapshotNow();
      return true;
    } catch (err) {
      if (this.destroyed || switchSeq !== this.voiceSwitchSeq) {
        mic.stop();
        return false;
      }
      const errCode = classifyMicError(err, capturedErrorCode);
      this.detachActiveVoice();
      this.micErrorCode = errCode;
      this.micActive = false;
      // Clean fallback to mock text provider
      await this.activateMockProvider();
      if (this.destroyed || switchSeq !== this.voiceSwitchSeq) return false;
      this.pushSnapshotNow();
      return false;
    }
  }

  setByokConfig(config: Partial<ByokConfig>): void {
    this.byokConfig = { ...this.byokConfig, ...config };
    this.activeVoice?.setByokConfig?.(this.byokConfig);
    this.aiQueue?.setByokConfig(this.byokConfig);
  }

  setSpaceFocusHold(holding: boolean): void {
    if (this.destroyed || !this.ready || !this.player) return;

    if (holding) {
      this.audio?.unlock();
      if (!this.bgmMuted) {
        this.bgm?.unlockAndPlay();
      }
      if (this.player.dead) return;
      if (!this.isCombatVoiceActivePhase()) return;
      if (
        this.focusState === 'FOCUS_PAUSED' ||
        this.focusState === 'FOCUS_CHARGING'
      ) {
        return;
      }
      if (this.inspirationSec <= 0.15) return;

      const mods = this.upgradeSystem.getModifiers();
      if (mods.chargeUnlocked) {
        this.focusState = 'FOCUS_CHARGING';
        this.chargeElapsedSec = 0;
        this.chargeParticleTimer = 0;
        this.chargeTickTimer = 0;
        this.activeVoice?.setMode('charging');
        this.player.setCharging(true, 0);
      } else {
        this.focusState = 'FOCUS_PAUSED';
        this.activeVoice?.setMode('paused_focus');
      }

      this.lighting?.setFocusSlowMo(true);
      this.bgm?.setFocusLowpass(true);
      this.audio?.setFocusLowpass(true);
      this.camera.setSpaceCharge(true, 0, this.player.x, this.player.y);
      this.audio?.playZoomWhoosh(true);
      this.pushSnapshotNow();
    } else {
      if (
        this.focusState === 'FOCUS_PAUSED' ||
        this.focusState === 'FOCUS_CHARGING'
      ) {
        this.releaseSpaceFocus();
      }
    }
  }

  setChargeUnlocked(unlocked: boolean): void {
    this.upgradeSystem.setChargeUnlockedOverride(unlocked);
    this.pushSnapshotNow();
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.bgm?.setMuted(muted);
    if (!muted) {
      this.bgm?.unlockAndPlay();
    }
    this.pushSnapshotNow();
  }

  setVolumes(bgmVolume: number, sfxVolume: number): void {
    this.bgmVolume = Math.max(
      0,
      Math.min(1, Number.isFinite(bgmVolume) ? bgmVolume : 1)
    );
    this.sfxVolume = Math.max(
      0,
      Math.min(1, Number.isFinite(sfxVolume) ? sfxVolume : 1)
    );
    this.bgm?.setVolume(this.bgmVolume);
    this.audio?.setVolume(this.sfxVolume);
  }

  setCameraMotion(mode: CameraMotionMode): void {
    this.camera.setMotionMode(mode);
    const t = this.camera.getTransform();
    this.stage?.applyCameraTransform(t.zoom, t.offsetX, t.offsetY);
  }

  getRunResultPayload(): RunResultPayload {
    const scoreSnap = this.scoreSystem.getSnapshot();
    return {
      id: `run_${Date.now()}_${this.runSeq}`,
      finishedAt: new Date().toISOString(),
      mode: this.runDirector.mode,
      locale: this.locale,
      heroId: this.heroId,
      weaponLevel: this.weaponLevel,
      topicId: this.runDirector.topicId,
      topicTitle: this.runDirector.topicTitle,
      victory: this.runDirector.phase === 'VICTORY',
      settledEarly: this.settledEarly,
      maxFloor:
        this.runDirector.mode === 'free'
          ? this.runDirector.wave
          : this.runDirector.floor,
      maxLayerId: this.currentLayerConfig.id,
      maxLayerName: this.currentLayerConfig.name,
      altitudeMeters: 0,
      durationSec: Math.round(this.elapsedSec),
      kills: this.combat?.kills ?? 0,
      defenseBreaks: this.combat?.defenseBreaks ?? 0,
      wowCount: this.wowSystem?.wowCount ?? 0,
      coinsEarned: this.combat?.collectedCoins ?? 0,
      realtimeScore: scoreSnap.totalScore,
      combatScore: scoreSnap.combatScore,
      fluencyScore: scoreSnap.fluencyScore,
      aiContentScore: scoreSnap.aiContentScore,
      avgContentQuality: scoreSnap.avgContentQuality,
      validUtteranceCount: scoreSnap.validUtteranceCount,
      waveReached: this.runDirector.wave,
      heroLevel: this.heroLevel,
      finalWeaponId: this.weaponId,
      weaponRefine: this.weaponRefine,
      maxSingleUtteranceBullets:
        this.combat?.getMaxSingleUtteranceBullets() ?? 0,
      avgNoveltyRatio: this.combat?.getAvgNoveltyRatio() ?? 0,
      ownedUpgrades: this.upgradeSystem.getOwnedSnapshot(),
      wowHighlights: this.combat?.getWowHighlights() ?? [],
      utterances: this.combat?.getUtteranceLogShort() ?? [],
    };
  }

  setAutoCastCards(enabled: boolean): void {
    this.wowSystem?.setAutoCastCards(enabled);
    this.pushSnapshotNow();
  }

  castCardSlot(index: number): void {
    if (
      this.destroyed ||
      !this.ready ||
      !this.player ||
      this.player.dead ||
      !this.wowSystem ||
      !this.combat ||
      !this.isCombatVoiceActivePhase()
    ) {
      return;
    }
    const card = this.wowSystem.castCard(index);
    if (!card) return;

    this.audio?.unlock();
    if (!this.bgmMuted) {
      this.bgm?.unlockAndPlay();
    }
    this.combat.executeUltimateCard(card, this.monsters);

    if (this.tutorial.isActive()) {
      const castRes = this.tutorial.onCardCast();
      if (castRes.shouldFinishTutorial) {
        this.audio?.playStageClearFanfare();
        this.fx?.spawnSparks(
          this.player.x,
          this.player.y - 18,
          ['#FFD166', '#FFF8E7', '#E07A8E', '#B5CF6A'],
          28,
          1.45
        );
        this.tutorialMeteorDelayTimer = 0.55;
      }
    }

    this.pushSnapshotNow();
  }

  dismissSttNotice(): void {
    this.sttNotice = null;
    this.sttNoticeTimer = 0;
    this.pushSnapshotNow();
  }

  exportPlaytestReport(): PlaytestReport {
    const vad = this.getCurrentVadDiagnostics();
    if (!this.telemetry) {
      return {
        exportedAt: new Date().toISOString(),
        heroId: this.heroId,
        weaponTier: this.weaponTier,
        locale: this.locale,
        voiceInputSource: this.voiceInputSource,
        durationSec: Number(this.elapsedSec.toFixed(2)),
        kills: this.combat?.kills ?? 0,
        coins: this.combat?.collectedCoins ?? 0,
        estimatedVineEnergyTotal: this.combat?.estimatedVineEnergyTotal ?? 0,
        estimatedVineEnergyPerMin: 0,
        validUtterances: 0,
        fillerUtterances: 0,
        avgValidBullets: 0,
        avgFillerBullets: 0,
        sttLatencyP50Ms: vad.sttLatencyP50Ms,
        sttLatencyP90Ms: vad.sttLatencyP90Ms,
        avgFps: 60,
        utterances: [],
      };
    }

    return this.telemetry.buildPlaytestReport({
      heroId: this.heroId,
      weaponTier: this.weaponTier,
      locale: this.locale,
      voiceInputSource: this.voiceInputSource,
      durationSec: this.elapsedSec,
      kills: this.combat?.kills ?? 0,
      coins: this.combat?.collectedCoins ?? 0,
      estimatedVineEnergyTotal: this.combat?.estimatedVineEnergyTotal ?? 0,
      sttLatencyP50Ms: vad.sttLatencyP50Ms,
      sttLatencyP90Ms: vad.sttLatencyP90Ms,
    });
  }

  submitMockText(
    text: string,
    opts?: {
      convertedWords?: string[];
      isWow?: boolean;
      wowType?: 'ANALOGY' | 'REBUTTAL' | 'HUMOR' | 'INSIGHT' | 'STORY';
      wowQuote?: string;
      isCharged?: boolean;
      chargeSec?: number;
    }
  ): void {
    this.audio?.unlock();
    if (!this.bgmMuted) {
      this.bgm?.unlockAndPlay();
    }
    if (this.mockVoice) {
      this.mockVoice.submitText(text, opts);
      return;
    }

    // Allow debug text / 6s charge test buttons to fire even while real mic is active
    const trimmed = text.trim();
    if (!trimmed) return;
    const seq = ++this.syntheticMockSeq;
    const utterance: UtteranceResult = {
      id: `debug-mock-${seq}`,
      seq,
      text: trimmed,
      durationMs: Math.max(400, trimmed.length * 140),
      isCharged: Boolean(opts?.isCharged),
      chargeSec: opts?.isCharged ? Math.max(0.5, opts.chargeSec ?? 6) : 0,
      sttLatencyMs: 0,
      source: 'mock',
      convertedWords: opts?.convertedWords,
      isWow: opts?.isWow,
      wowType: opts?.wowType,
      wowQuote: opts?.wowQuote,
    };
    this.handleIncomingUtterance(utterance);
  }

  triggerWowDemo(quote?: string, wowType: WowType = 'ANALOGY'): void {
    this.audio?.unlock();
    if (!this.bgmMuted) {
      this.bgm?.unlockAndPlay();
    }
    if (this.mockVoice) {
      this.mockVoice.triggerWowDemo(quote, wowType);
      return;
    }

    const cleanQuote = quote?.trim() || '甜豆花才是早餐的灵魂！';
    const seq = ++this.syntheticMockSeq;
    const utterance: UtteranceResult = {
      id: `debug-wow-${seq}`,
      seq,
      text: cleanQuote,
      durationMs: 1800,
      isCharged: false,
      chargeSec: 0,
      sttLatencyMs: 0,
      source: 'mock',
      isWow: true,
      wowType,
      wowQuote: cleanQuote,
    };
    this.handleIncomingUtterance(utterance);
  }

  spawnRebuttalSquirrel(): void {
    if (!this.spawner || !this.stage || !this.combat) return;
    this.audio?.unlock();
    const picked = pickFallbackRebuttal(
      this.locale,
      this.lastSubtitle || undefined
    );
    const bubble = this.combat.createBubble({
      kind: 'rebuttal',
      text: picked.text,
      counterKeywords: picked.counterKeywords,
      stubborn: true,
      tone: picked.tone,
    });
    this.spawner.spawnRebuttalSquirrel(
      this.monsters,
      (m) => this.onMonsterSpawned(m),
      bubble,
      this.elapsedSec
    );
    this.pushSnapshotNow();
  }

  spawnStressWave(count = ENGINE_CONSTANTS.MAX_MONSTERS): void {
    if (!this.spawner || !this.stage) return;
    this.audio?.unlock();
    this.spawner.spawnStressWave(
      count,
      this.monsters,
      (m) => this.onMonsterSpawned(m),
      this.elapsedSec
    );
    this.pushSnapshotNow();
  }

  spawnEliteScarecrow(): void {
    if (!this.spawner || !this.stage || !this.combat) return;
    this.audio?.unlock();
    const strawman = buildFallbackStrawman(this.locale, this.lastSubtitle);
    const bubble = this.combat.createBubble({
      kind: 'strawman',
      text: strawman.text,
      counterKeywords: strawman.counterKeywords,
      stubborn: true,
      tone: 'logic',
    });
    this.spawner.spawnEliteScarecrow(
      this.monsters,
      (m) => this.onMonsterSpawned(m),
      bubble,
      this.elapsedSec
    );
    this.pushSnapshotNow();
  }

  toggleDebugPolygon(): void {
    if (!this.stage) return;
    this.stage.setDebugPolygonVisible(!this.stage.isDebugPolygonVisible());
    this.pushSnapshotNow();
  }

  resetSession(): void {
    this.startNewRun({
      mode: this.runDirector.mode,
      topicId: this.runDirector.topicId || 'sweet_vs_salty_tofu',
      freeDurationSec: this.runDirector.freeDurationSec,
      startFloor: 1,
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.ready = false;
    this.runSeq += 1;

    this.container.removeEventListener('pointerdown', this.handleUserGesture);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleUserGesture);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange
      );
    }

    this.audio?.setOnLoudSound(null);
    this.detachActiveVoice();

    if (this.app) {
      this.app.ticker.remove(this.tick);
    }

    for (const m of this.monsters) {
      m.destroy();
    }
    this.monsters.length = 0;

    this.aiQueue?.destroy();
    this.aiQueue = null;

    this.wowSystem?.reset();
    this.wowSystem = null;

    this.combat?.destroy();
    this.combat = null;

    this.bubbleLayer?.destroy();
    this.bubbleLayer = null;

    this.fx?.destroy();
    this.fx = null;

    this.player?.destroy();
    this.player = null;

    this.lighting?.destroy();
    this.lighting = null;

    this.stage?.destroy();
    this.stage = null;

    this.glyphs?.destroy();
    this.glyphs = null;

    this.bgm?.destroy();
    this.bgm = null;

    this.audio?.destroy();
    this.audio = null;

    this.bus?.clear();
    this.bus = null;

    if (this.app) {
      const canvas = this.app.canvas;
      this.app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
      // Release Safari per-page Canvas2D backing store cleanly
      canvas.width = 0;
      canvas.height = 0;
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
      this.app = null;
    }
  }
}
