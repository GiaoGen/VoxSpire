import { Application, TextureStyle, type Ticker } from 'pixi.js';
import {
  buildFallbackStrawman,
  getFallbackGuardianQuestion,
  getFallbackTopicPrep,
  pickFallbackRebuttal,
} from '@/ai/fallbacks';
import type {
  GuardianPrepResponse,
  TopicPrepResponse,
} from '@/ai/schemas';
import { matchesCounterKeywords } from '@/combat-math/keywordMatch';
import { pickRandomAdhdSeed } from '@/config/adhdSeeds';
import { WOW_REWARD_MAP } from '@/config/cards';
import {
  BASE_WAVE_DURATION_SEC,
  computeWaveScaling,
  getDifficultyPreset,
  TOPIC_TOTAL_WAVES,
  WAVES_PER_REST,
} from '@/config/difficulty';
import {
  clampPointToPolygon,
  DEFAULT_MAP_ID,
  getLayerConfigById,
  getLayerConfigForFloor,
  getLayerName,
  L0_CAMP_LAYER,
  L1_ROOTS_LAYER,
  polygonCenter,
} from '@/config/layers';
import {
  computeHeroLevelStats,
  REST_MAX_HP_BONUS,
} from '@/config/progression';
import { isBossFloor, TOPIC_ELITES_BY_FLOOR } from '@/config/run';
import { pickRandomSpark } from '@/config/sparks';
import { getTopicById } from '@/config/topics';
import {
  getStarterWeaponId,
  getWeaponDef,
  getWeaponRefineDamageMult,
} from '@/config/weapons';
import { AssetLoader } from '@/game/core/AssetLoader';
import { AudioSynth } from '@/game/core/AudioSynth';
import { BgmPlayer } from '@/game/core/BgmPlayer';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import { GameEventBus } from '@/game/core/events';
import { PixelGlyphCache } from '@/game/core/PixelGlyphCache';
import type {
  CameraMotionMode,
  ChestLootItem,
  CombatFeedItem,
  DifficultyId,
  EngineSnapshot,
  FocusState,
  GameEngineHandle,
  HeroId,
  HeroStatusSnapshot,
  LayerConfig,
  MonsterBubble,
  PlaytestReport,
  RunPhase,
  RunResultPayload,
  RunStartOptions,
  UltimateCard,
  WaveIntermissionSnapshot,
  WaveRebuttalSnapshot,
  WaveRestSubStage,
  WeaponId,
  WeaponTier,
  WowType,
} from '@/game/core/types';
import type { Monster } from '@/game/entities/Monster';
import { Player } from '@/game/entities/Player';
import { TreasureChest } from '@/game/entities/TreasureChest';
import { LayerStage } from '@/game/map/LayerStage';
import {
  AdhdSystem,
  type AdhdJudgeResultEvent,
} from '@/game/systems/AdhdSystem';
import {
  AiQueueSystem,
  type AnalyzeResponseWithAdhd,
} from '@/game/systems/AiQueueSystem';
import { AutoMoveSystem } from '@/game/systems/AutoMoveSystem';
import { BubbleLayer } from '@/game/systems/BubbleLayer';
import { CameraSystem } from '@/game/systems/CameraSystem';
import { rollChestLoot } from '@/game/systems/ChestLootSystem';
import {
  clampWeaponLevel,
  CombatSystem,
  weaponTierFromLevel,
} from '@/game/systems/CombatSystem';
import { EquipmentSystem } from '@/game/systems/EquipmentSystem';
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
import { pickL, t } from '@/locales/i18n';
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

function formatSttNotice(err: VoiceError, locale: LocaleCode): string {
  if (err.message && err.message.trim().length > 0) {
    return err.message.trim();
  }
  switch (err.code) {
    case 'STT_RATE_LIMITED':
      return t(locale, 'engine.sttRateLimited');
    case 'STT_TIMEOUT':
      return t(locale, 'engine.sttTimeout');
    case 'STT_REPEATED_FAILURE':
      return t(locale, 'engine.sttConsecutiveFail');
    case 'STT_NETWORK_ERROR':
      return t(locale, 'engine.sttNetworkError');
    default:
      return t(locale, 'engine.sttUnavailable');
  }
}

/**
 * Guards against an upstream PixiJS v8.24 bug in `getMaxFragmentPrecision()`:
 * even when running `CanvasRenderer`, `DefaultBatcher` constructs a `GlProgram`
 * that calls `gl.getShaderPrecisionFormat(FRAGMENT_SHADER, HIGH_FLOAT).precision`
 * without null-checking the return value (which can be `null` on macOS Safari /
 * Hackintosh WebGL drivers, silently crashing the PixiJS ticker into a black screen).
 */
function patchSafariWebGLPrecisionGuard(): void {
  if (typeof globalThis === 'undefined') return;
  const g = globalThis as unknown as {
    WebGLRenderingContext?: { prototype?: Record<string, unknown> };
    WebGL2RenderingContext?: { prototype?: Record<string, unknown> };
  };
  const ctors = [g.WebGLRenderingContext, g.WebGL2RenderingContext];
  for (const ctor of ctors) {
    const proto = ctor?.prototype;
    if (!proto) continue;
    const orig = proto.getShaderPrecisionFormat as
      | ((
          shaderType: number,
          precisionType: number
        ) => WebGLShaderPrecisionFormat | null)
      | undefined;
    if (
      typeof orig !== 'function' ||
      (orig as { __voxPatched?: boolean }).__voxPatched
    ) {
      continue;
    }
    const wrapped = function (
      this: WebGLRenderingContext,
      shaderType: number,
      precisionType: number
    ): WebGLShaderPrecisionFormat {
      try {
        const res = orig.call(this, shaderType, precisionType);
        if (res) return res;
      } catch {
        // Fallback safely when WebGL driver throws on precision probe
      }
      return {
        rangeMin: 0,
        rangeMax: 0,
        precision: 0,
      } as WebGLShaderPrecisionFormat;
    };
    (wrapped as { __voxPatched?: boolean }).__voxPatched = true;
    proto.getShaderPrecisionFormat = wrapped;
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

  // V1.1 / V1.3 core systems
  private readonly runDirector = new RunDirector();
  private readonly scoreSystem = new ScoreSystem();
  private readonly shopSystem = new ShopSystem();
  private readonly equipmentSystem = new EquipmentSystem();
  private readonly camera = new CameraSystem();
  private readonly upgradeSystem = new UpgradeSystem();
  private readonly tutorial = new TutorialDirector();
  private readonly adhdSystem = new AdhdSystem();
  private heroLevel = 1;
  private weaponId: WeaponId;
  private weaponRefine = 0;
  private currentLayerConfig: LayerConfig = L1_ROOTS_LAYER;
  private topicPrep: TopicPrepResponse | null = null;
  private guardianQuestion: GuardianPrepResponse | null = null;
  private recentPlayerUtterances: string[] = [];
  private runSeq = 0;
  private wowHighlightUid = 0;

  // V1.2 Wave-Based Debate, Difficulty, Fixed Map, Auto-Chest & Right-Side Feed
  private difficulty: DifficultyId = 'standard';
  private mapId: string = DEFAULT_MAP_ID;
  private waveMonstersTotal = 8;
  private waveMonstersSpawned = 0;
  private waveMonstersKilled = 0;
  private waveElitesRemainingToSpawn = 0;
  private waveCombatElapsedSec = 0;
  private waveDurationSec: number = BASE_WAVE_DURATION_SEC;
  private waveCleanupActive = false;
  private waveCleanupTimer = 0;
  private killsSinceMidLevelUp = 0;
  private validUtterancesSinceCard = 0;
  private currentWaveUtterances: string[] = [];
  private activeChest: TreasureChest | null = null;
  private chestApproachTimer = 0;
  private chestCelebrateTimer = 0;
  private intermissionSubStage: WaveRestSubStage = 'CHEST_APPROACH';
  private intermissionCompletedWave = 0;
  private intermissionNextWave = 2;
  private statusPreviewTimer = 0;
  private lastRestHealedHp = 0;
  private lastRestMaxHpGained = 0;
  private restLoot: ChestLootItem[] = [];
  private restHeroStatus: HeroStatusSnapshot | null = null;
  private pendingWaveRebuttal: WaveRebuttalSnapshot | null = null;
  private rebuttalLoading = false;
  private activeWaveRebuttal: WaveRebuttalSnapshot | null = null;
  private activeWaveRebuttalBroken = false;
  private readonly combatFeed: CombatFeedItem[] = [];
  private combatFeedUid = 0;

  // V1.3 Blacksmith & wave pacing timers
  private waveTreasureSpawned = false;
  private waveFrenzyAnnounced = false;
  private autoCastPollTimer = 0;
  private blacksmithElapsedSec = 0;
  private blacksmithExtendedOnce = false;
  private blacksmithBonusTimeSec = 0;
  private blacksmithAllSoldTimer = -1;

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
    this.locale = initialOpts?.locale ?? 'en-US';
    this.scoreSystem.setLocale(this.locale);
    this.equipmentSystem.setLocale(this.locale);
    this.adhdSystem.setLocale(this.locale);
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
    this.initialAutoCastCards = initialOpts?.autoCastCards ?? true;
    this.initialIsTutorial = Boolean(initialOpts?.isTutorial);
    this.initialRunOpts = initialOpts?.initialRunOpts;
    this.onRunFinished = initialOpts?.onRunFinished;
    this.onTutorialFinished = initialOpts?.onTutorialFinished;
  }

  async init(): Promise<void> {
    if (this.initialized || this.destroyed) return;
    this.initialized = true;

    patchSafariWebGLPrecisionGuard();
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
    this.adhdSystem.setMergedAnalyzeMode(true);

    const fx = new FxSystem(
      assets,
      this.glyphs,
      stage.fxLayer,
      stage.overlayLayer
    );
    fx.setLocale(this.locale);

    const combat = new CombatSystem({
      assets,
      glyphs: this.glyphs,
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
        onGraze: () => {
          const mods = this.upgradeSystem.getModifiers();
          this.inspirationSec = Math.min(
            mods.maxInspirationSec,
            this.inspirationSec + 0.25
          );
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
          return computeWaveScaling(
            this.runDirector.wave,
            this.difficulty,
            this.runDirector.mode
          ).scoreMult;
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
          if (!monster.config.isBoss) {
            this.waveMonstersKilled += 1;
            this.killsSinceMidLevelUp += 1;
            // V1.3: Mid-combat offense-only battle spirit upgrade every 22 kills (no MaxHP bloat, no free heal!)
            if (
              this.killsSinceMidLevelUp >= 22 &&
              this.player &&
              !this.player.dead
            ) {
              this.killsSinceMidLevelUp = 0;
              this.heroLevel += 1;
              this.player.applyHeroLevel(this.heroLevel, {
                grantHpGain: false,
              });
              this.audio?.playLevelUp();
              this.fx?.spawnSparks(
                this.player.x,
                this.player.y - 14,
                ['#FFD166', '#FFF8E7', '#B5CF6A'],
                14,
                1.1
              );
              this.pushCombatFeed({
                kind: 'system',
                title: t(this.locale, 'engine.levelUpTitle', {
                  level: this.heroLevel,
                }),
                body: t(this.locale, 'engine.levelUpBody'),
                accentHex: '#FFD166',
              });
            }
            // Mid-combat direct skill card drop on Elite kill (45% chance when hand < 3)
            if (
              monster.config.isElite &&
              this.wowSystem &&
              this.wowSystem.cards.length < 3 &&
              Math.random() < 0.45
            ) {
              this.grantMidCombatSkillCard(t(this.locale, 'engine.eliteDrop'));
            }
          }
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
      if (m.isAlive() && m.config.isBoss) {
        return m;
      }
    }
    return null;
  }

  private isLowHpDesperation(): boolean {
    if (!this.player || this.player.dead || this.player.maxHp <= 0) {
      return false;
    }
    return this.player.hp > 0 && this.player.hp / this.player.maxHp < 0.3;
  }

  private updateEffectivePlayerMoveSpeed(): void {
    const diffPreset = getDifficultyPreset(this.difficulty);
    const biomeMove = this.currentLayerConfig.biomeMoveSpeedMult ?? 1.0;
    const gearMove = 1 + this.equipmentSystem.getBonuses().moveSpeedPct;
    const slowMult = this.player?.getMoveSpeedSlowMult() ?? 1.0;
    this.autoMove?.setSpeedMult(
      diffPreset.playerSpeedMult * biomeMove * gearMove * slowMult
    );
  }

  private syncEquipmentBonuses(): void {
    const bonuses = this.equipmentSystem.getBonuses();
    this.player?.setEquipmentMaxHpBonus(bonuses.maxHpBonus);
    this.combat?.setEquipmentBonuses(bonuses);
    this.scoreSystem.setFeverExtendSec(bonuses.feverExtendSec);
    this.updateEffectivePlayerMoveSpeed();
  }

  private pushCombatFeed(
    entry: Omit<CombatFeedItem, 'id' | 'timestampSec' | 'expiresAtMs'>,
    ttlMs = 3800
  ): void {
    const now = Date.now();
    // Prune already-expired entries first
    for (let i = this.combatFeed.length - 1; i >= 0; i--) {
      if (this.combatFeed[i].expiresAtMs <= now) {
        this.combatFeed.splice(i, 1);
      }
    }
    this.combatFeed.unshift({
      ...entry,
      id: `feed_${++this.combatFeedUid}`,
      timestampSec: Number(this.elapsedSec.toFixed(1)),
      expiresAtMs: now + ttlMs,
    });
    if (this.combatFeed.length > 5) {
      this.combatFeed.length = 5;
    }
  }

  private grantMidCombatSkillCard(sourceLabel: string): void {
    if (!this.wowSystem || this.wowSystem.cards.length >= 3 || !this.player) {
      return;
    }
    const kinds = ['meteor', 'storm', 'frost'] as const;
    const pickedKind = kinds[Math.floor(Math.random() * kinds.length)];
    const card = this.wowSystem.addPurchasedCard(
      pickedKind,
      this.locale,
      this.elapsedSec
    );
    if (!card) return;

    this.audio?.playBuffChime();
    this.lighting?.triggerGoldFlash(0.35);
    this.fx?.spawnSparks(
      this.player.x,
      this.player.y - 16,
      ['#FFD166', '#A9D8EC', '#FFF8E7'],
      14,
      1.2
    );
    this.pushCombatFeed(
      {
        kind: 'card',
        title: t(this.locale, 'engine.cardGainedTitle', {
          source: sourceLabel,
        }),
        body: card.name,
        badge: card.badge,
        accentHex: '#FFD166',
        card,
      },
      4200
    );
  }

  private clearActiveChest(): void {
    if (this.activeChest) {
      this.activeChest.destroy();
      this.activeChest = null;
    }
  }

  private pickRandomChestPoint(): { x: number; y: number } {
    const poly = this.currentLayerConfig.walkPolygon;
    const center = polygonCenter(poly);
    const px = this.player?.x ?? center.x;
    const py = this.player?.y ?? center.y;

    let best = { x: center.x, y: Math.min(252, center.y) };
    let bestDist = -1;

    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 52 + Math.random() * 82;
      const raw = {
        x: center.x + Math.cos(angle) * radius,
        y: Math.min(252, center.y + Math.sin(angle) * radius * 0.62),
      };
      const clamped = clampPointToPolygon(raw, poly, 16);
      const dist = Math.hypot(clamped.x - px, clamped.y - py);
      if (dist >= 58 && dist <= 135) {
        return clamped;
      }
      if (dist > bestDist) {
        bestDist = dist;
        best = clamped;
      }
    }

    return best;
  }

  private buildHeroStatusSnapshot(
    healedHp: number,
    maxHpGained = 0
  ): HeroStatusSnapshot | null {
    if (!this.player) return null;
    const diff = getDifficultyPreset(this.difficulty);
    const mods = this.upgradeSystem.getModifiers();
    const bonuses = this.equipmentSystem.getBonuses();
    const lvStats = computeHeroLevelStats(
      this.heroLevel,
      this.player.config.baseAtk,
      this.player.config.maxHp
    );
    const wDef = getWeaponDef(this.weaponId);
    const refineMult = getWeaponRefineDamageMult(this.weaponRefine);
    const effectiveAtk = Math.max(
      1,
      Math.round(
        lvStats.effectiveBaseAtk *
          wDef.damageMult *
          refineMult *
          (1 + bonuses.atkPct)
      )
    );
    const cadenceMult = Number(
      (
        lvStats.attackCadenceMult *
        diff.playerFireRateMult *
        (1 + bonuses.fireRatePct)
      ).toFixed(2)
    );
    const critChancePct = Math.min(
      95,
      Math.round(
        (0.1 +
          lvStats.critChanceBonus +
          bonuses.critChance +
          (this.currentLayerConfig.biomeCritBonus ?? 0)) *
          100
      )
    );
    const speechShieldPct = Math.min(
      75,
      Math.round(
        (Math.max(diff.baseSpeechShieldReduction, mods.speechShieldReduction) +
          bonuses.speechShieldBonus) *
          100
      )
    );
    const armorPct = Math.round(bonuses.damageReduction * 100);
    const moveSpeedPct = Math.round(
      (bonuses.moveSpeedPct +
        ((this.currentLayerConfig.biomeMoveSpeedMult ?? 1) - 1)) *
        100
    );
    const ownedUpgrades = this.upgradeSystem.getOwnedSnapshot();
    const upgradeStacks = Object.values(ownedUpgrades).reduce(
      (sum, n) => sum + (n ?? 0),
      0
    );
    const cardCount = this.wowSystem?.cards.length ?? 0;
    const powerRating = Math.round(
      effectiveAtk * 12 * cadenceMult +
        this.player.maxHp * 1.4 +
        bonuses.armor * 6 +
        upgradeStacks * 48 +
        cardCount * 65 +
        this.weaponRefine * 35
    );

    return {
      heroId: this.heroId,
      heroLevel: this.heroLevel,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      healedHp,
      maxHpGained,
      effectiveAtk,
      cadenceMult,
      critChancePct,
      speechShieldPct,
      armorPct,
      moveSpeedPct,
      weaponId: this.weaponId,
      weaponRefine: this.weaponRefine,
      ownedUpgrades,
      equippedGear: this.equipmentSystem.getEquipped(),
      powerRating,
    };
  }

  private beginWaveCombat(wave: number, opts?: { continuous?: boolean }): void {
    if (!this.spawner) return;
    if (!opts?.continuous) {
      this.clearActiveChest();
      this.camera.setChestFocus(false);
      this.restLoot = [];
      this.restHeroStatus = null;
      this.currentWaveUtterances = [];
      this.activeWaveRebuttalBroken = false;
    }
    this.waveCombatElapsedSec = 0;
    this.waveCleanupActive = false;
    this.waveCleanupTimer = 0;
    this.waveMonstersKilled = 0;
    this.waveMonstersSpawned = 0;
    this.waveTreasureSpawned = false;
    this.waveFrenzyAnnounced = false;

    // V1.3 Wave-start immunity shield from wave_shield equipment affix
    if (this.equipmentSystem.getBonuses().waveStartShield > 0) {
      this.player?.grantWaveShield(1);
    }

    const scaling = computeWaveScaling(
      wave,
      this.difficulty,
      this.runDirector.mode
    );
    this.waveDurationSec = scaling.waveDurationSec;
    this.waveMonstersTotal = scaling.totalMonstersInWave;
    this.waveElitesRemainingToSpawn = scaling.elitesInWave;

    // Promote pending Topic wave rebuttal to active combat focus
    if (!opts?.continuous && this.runDirector.mode === 'topic' && this.pendingWaveRebuttal) {
      this.activeWaveRebuttal = this.pendingWaveRebuttal;
      this.pendingWaveRebuttal = null;
      this.pushCombatFeed(
        {
          kind: 'rebuttal',
          title: t(this.locale, 'engine.rebuttalFocusTitle'),
          body: pickL(
            this.locale,
            `"${this.activeWaveRebuttal.rebuttalText}"`,
            `「${this.activeWaveRebuttal.rebuttalText}」`
          ),
          keywords: this.activeWaveRebuttal.counterKeywords,
          accentHex: '#F08A6E',
        },
        4500
      );
    }

    if (scaling.isBossWave) {
      this.bgm?.setBossIntensity(true);
      if (this.runDirector.mode === 'free') {
        this.prefetchGuardianQuestion();
      }
      this.spawnFloorBoss();
      this.pushCombatFeed(
        {
          kind: 'system',
          title:
            this.runDirector.mode === 'topic'
              ? t(this.locale, 'engine.bossFinalWave', {
                  wave,
                  total: TOPIC_TOTAL_WAVES,
                })
              : t(this.locale, 'engine.bossWaveArrive', { wave }),
          body: t(this.locale, 'engine.bossBreakShieldBody'),
          accentHex: '#D9584E',
        },
        4200
      );
    } else {
      this.bgm?.setBossIntensity(false);
      const spawned = this.spawner.spawnWaveOpeningPack(
        this.monsters,
        (m) => this.onMonsterSpawned(m),
        {
          wave,
          difficulty: this.difficulty,
          mode: this.runDirector.mode,
          heroPos: this.player
            ? { x: this.player.x, y: this.player.y }
            : undefined,
        }
      );
      this.waveMonstersSpawned = spawned;
      const adhdNode =
        this.adhdSystem.getSnapshot()?.currentNode ??
        this.adhdSystem.getSeedWord();
      this.pushCombatFeed(
        {
          kind: 'system',
          title: opts?.continuous
            ? t(this.locale, 'engine.waveRushTitle', { wave })
            : this.runDirector.mode === 'topic'
              ? t(this.locale, 'engine.waveTopicStart', {
                  wave,
                  total: TOPIC_TOTAL_WAVES,
                })
              : t(this.locale, 'engine.waveAdhdStart', { wave }),
          body: scaling.triggersRestAfterWave
            ? t(this.locale, 'engine.waveSurviveForChest')
            : this.runDirector.mode === 'free' && this.adhdSystem.isActive()
              ? t(this.locale, 'engine.waveAdhdContinue', { node: adhdNode })
              : t(this.locale, 'engine.waveKeepFlow'),
          accentHex: '#B5CF6A',
        },
        3600
      );
    }

    this.activeVoice?.setMode('active');
    this.pushSnapshotNow();
  }

  private fetchNextWaveRebuttal(
    completedWave: number,
    nextWave: number
  ): void {
    const topicDef = getTopicById(this.runDirector.topicId);
    const utterances = this.currentWaveUtterances.slice(-10);
    const fallbackQuote =
      utterances.length > 0
        ? utterances[utterances.length - 1].slice(0, 26)
        : undefined;
    const prep =
      this.topicPrep ??
      getFallbackTopicPrep(this.runDirector.topicId, this.locale);
    const argIdx = Math.min(
      Math.max(0, nextWave - 2),
      Math.max(0, prep.arguments.length - 1)
    );
    const fallbackArg = prep.arguments[argIdx];
    const isBossWave = nextWave >= TOPIC_TOTAL_WAVES;

    const topicDisplay = topicDef
      ? pickL(this.locale, topicDef.titleEn, topicDef.titleZh)
      : '';
    const fallbackRebuttal: WaveRebuttalSnapshot = {
      wave: nextWave,
      isBossWave,
      speakerName: isBossWave
        ? t(this.locale, 'engine.owlKingFinalQuery')
        : t(this.locale, 'engine.waveRebuttalSpeaker', { wave: nextWave }),
      rebuttalText:
        fallbackArg?.text ??
        (topicDisplay
          ? pickL(
              this.locale,
              `Your argument on "${topicDisplay}" sounds nice in theory, but does it actually hold up in reality?`,
              `你刚才围绕「${topicDisplay}」说的理由太理想化了，现实里真的行得通吗？`
            )
          : pickL(
              this.locale,
              'Your take only looks at one side — flip the perspective and it falls apart!',
              '你刚才的观点只看到了一面，如果换个立场看，根本站不住脚！'
            )),
      counterKeywords:
        fallbackArg?.counterKeywords ??
        pickL(
          this.locale,
          ['reality', 'evidence', 'example'],
          ['现实', '本质', '例子']
        ),
      playerQuoteRef: fallbackQuote,
      source: 'fallback',
    };

    this.pendingWaveRebuttal = null;
    this.rebuttalLoading = true;
    if (typeof fetch !== 'function') {
      this.pendingWaveRebuttal = fallbackRebuttal;
      this.rebuttalLoading = false;
      return;
    }

    const seq = this.runSeq;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    void (async () => {
      try {
        const resp = await fetch('/api/wave-rebuttal', {
          method: 'POST',
          headers: this.buildAiHeaders(),
          body: JSON.stringify({
            topicId: this.runDirector.topicId,
            topicTitle: this.runDirector.topicTitle,
            wave: nextWave,
            completedWave,
            nextWave,
            totalWaves: TOPIC_TOTAL_WAVES,
            locale: this.locale,
            language: this.locale,
            isBossWave,
            recentUtterances: utterances,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error('wave-rebuttal http error');
        const json = (await resp.json()) as {
          ok?: boolean;
          source?: 'llm' | 'fallback';
          data?: {
            speakerName?: string;
            rebuttalText?: string;
            counterKeywords?: string[];
            playerQuoteRef?: string;
          };
        };
        if (this.destroyed || seq !== this.runSeq) return;
        if (json?.ok && json.data?.rebuttalText) {
          this.pendingWaveRebuttal = {
            wave: nextWave,
            isBossWave,
            speakerName: json.data.speakerName || fallbackRebuttal.speakerName,
            rebuttalText: json.data.rebuttalText,
            counterKeywords:
              json.data.counterKeywords && json.data.counterKeywords.length > 0
                ? json.data.counterKeywords
                : fallbackRebuttal.counterKeywords,
            playerQuoteRef:
              json.data.playerQuoteRef ?? fallbackRebuttal.playerQuoteRef,
            source: json.source ?? 'fallback',
          };
        } else {
          this.pendingWaveRebuttal = fallbackRebuttal;
        }
      } catch {
        if (!this.destroyed && seq === this.runSeq) {
          this.pendingWaveRebuttal = fallbackRebuttal;
        }
      } finally {
        clearTimeout(timeoutId);
        if (!this.destroyed && seq === this.runSeq) {
          this.rebuttalLoading = false;
          this.pushSnapshotNow();
        }
      }
    })();
  }

  private onEnterWaveRest(completedWave: number, nextWave: number): void {
    if (
      this.focusState === 'FOCUS_PAUSED' ||
      this.focusState === 'FOCUS_CHARGING'
    ) {
      this.releaseSpaceFocus();
    }
    this.bossReadSlowTimer = 0;
    this.focusState = 'NORMAL';
    this.lighting?.setBossShieldPressure(false);

    // Clear stray monsters and enemy projectiles so rest feels genuinely calm
    for (const m of this.monsters) {
      m.destroy();
    }
    this.monsters.length = 0;
    this.combat?.clearEnemyProjectiles();
    this.bubbleLayer?.clear();
    this.fx?.renderBossDiveLane(null);

    // V1.3: Only on Wave Rest entry -> "树心滋养 +15 MaxHP + 休整回血"
    const diff = getDifficultyPreset(this.difficulty);
    this.heroLevel += 1;
    let healedHp = 0;
    let maxHpGained = 0;
    if (this.player) {
      this.player.applyHeroLevel(this.heroLevel, { grantHpGain: false });
      maxHpGained = this.player.addRestMaxHp(REST_MAX_HP_BONUS);
      const healAmt = Math.max(
        1,
        Math.round(this.player.maxHp * diff.restHealRatio)
      );
      healedHp = this.player.heal(healAmt);
      if (healedHp > 0) {
        this.fx?.spawnHealNumber(this.player.x, this.player.y, healedHp);
      }
    }
    this.lastRestHealedHp = healedHp;
    this.lastRestMaxHpGained = maxHpGained;

    // Spawn golden random Treasure Chest on the map
    this.clearActiveChest();
    const chestPos = this.pickRandomChestPoint();
    const chest = new TreasureChest(chestPos.x, chestPos.y);
    this.activeChest = chest;
    this.stage?.entityLayer.addChild(chest.container);

    this.intermissionCompletedWave = completedWave;
    this.intermissionNextWave = nextWave;
    this.intermissionSubStage = 'CHEST_APPROACH';
    this.chestApproachTimer = 0;
    this.statusPreviewTimer = 0;
    this.blacksmithElapsedSec = 0;
    this.blacksmithExtendedOnce = false;
    this.blacksmithBonusTimeSec = 0;
    this.blacksmithAllSoldTimer = -1;
    this.restLoot = [];
    this.restHeroStatus = null;

    this.audio?.playStageClearFanfare();
    this.audio?.playLevelUp();
    this.lighting?.triggerGoldFlash(0.45);

    const healPart =
      healedHp > 0
        ? t(this.locale, 'engine.waveClearedHealPart', { hp: healedHp })
        : '';
    this.pushCombatFeed({
      kind: 'system',
      title: t(this.locale, 'engine.waveClearedTitle', {
        wave: completedWave,
        hp: maxHpGained,
      }),
      body: t(this.locale, 'engine.waveClearedBody', {
        sec: diff.restDurationSec,
        healPart,
      }),
      accentHex: '#FFD166',
    });

    if (this.runDirector.mode === 'topic') {
      this.fetchNextWaveRebuttal(completedWave, nextWave);
    } else {
      this.pendingWaveRebuttal = null;
      this.rebuttalLoading = false;
    }

    this.pushSnapshotNow();
  }

  private startChestCelebration(): void {
    if (!this.player) return;

    const rolled = rollChestLoot({
      heroId: this.heroId,
      currentWeaponId: this.weaponId,
      weaponRefine: this.weaponRefine,
      ownedUpgrades: this.upgradeSystem.getOwnedSnapshot(),
      currentCardCount: this.wowSystem?.cards.length ?? 0,
      difficulty: this.difficulty,
      wave: this.runDirector.wave,
    });
    this.restLoot = rolled;
    this.activeChest?.open(rolled.length);

    for (const item of rolled) {
      if (item.kind === 'weapon' && item.weaponId) {
        this.weaponId = item.weaponId;
        this.weaponRefine = 0;
        this.player.setWeaponId(item.weaponId, 0);
      } else if (item.kind === 'weapon_refine') {
        this.weaponRefine += 1;
        this.player.setWeaponId(this.weaponId, this.weaponRefine);
      } else if (item.kind === 'upgrade' && item.upgradeId) {
        const prevMaxInsp = this.upgradeSystem.getModifiers().maxInspirationSec;
        this.upgradeSystem.grantUpgrade(item.upgradeId);
        const nextMaxInsp = this.upgradeSystem.getModifiers().maxInspirationSec;
        if (nextMaxInsp > prevMaxInsp) {
          this.inspirationSec = Math.min(
            nextMaxInsp,
            this.inspirationSec + (nextMaxInsp - prevMaxInsp)
          );
        }
      } else if (item.kind === 'card' && item.cardKind && this.wowSystem) {
        this.wowSystem.addPurchasedCard(
          item.cardKind,
          this.locale,
          this.elapsedSec
        );
      }
    }

    this.restHeroStatus = this.buildHeroStatusSnapshot(
      this.lastRestHealedHp,
      this.lastRestMaxHpGained
    );
    this.intermissionSubStage = 'CHEST_CELEBRATE';
    this.chestCelebrateTimer = 1.55;

    // Cinematic camera zoom-in on hero + chest + celebratory hero pose & golden burst!
    const focusX = this.activeChest
      ? (this.player.x + this.activeChest.x) * 0.5
      : this.player.x;
    const focusY = this.activeChest
      ? (this.player.y + this.activeChest.y) * 0.5 - 12
      : this.player.y - 14;
    this.camera.setChestFocus(true, focusX, focusY, 1.48);
    this.player.triggerUltimateCast();

    this.audio?.playZoomWhoosh(true);
    this.audio?.playLevelUp();
    this.audio?.playShopBuy();
    this.lighting?.triggerGoldFlash(0.55);
    this.fx?.spawnSparks(
      this.activeChest?.x ?? this.player.x,
      (this.activeChest?.y ?? this.player.y) - 14,
      ['#FFD166', '#FFF8E7', '#B5CF6A', '#A9D8EC', '#F7B3BE'],
      30,
      1.55
    );

    this.pushSnapshotNow();
  }

  private enterStatusPreviewAfterCelebrate(): void {
    this.intermissionSubStage = 'STATUS_PREVIEW';
    this.statusPreviewTimer = 4.5;
    this.pushSnapshotNow();
  }

  private enterBlacksmithShop(): void {
    this.camera.setChestFocus(false);
    this.equipmentSystem.openBlacksmith({
      completedWave: Math.max(1, this.intermissionCompletedWave),
      difficulty: this.difficulty,
      biomeId: this.currentLayerConfig.biomeId,
      runCoins: this.combat?.collectedCoins ?? 0,
      locale: this.locale,
    });
    this.intermissionSubStage = 'BLACKSMITH_SHOP';
    this.blacksmithElapsedSec = 0;
    this.blacksmithExtendedOnce = false;
    this.blacksmithBonusTimeSec = 0;
    this.blacksmithAllSoldTimer = -1;
    this.audio?.playShopOpen();
    this.activeVoice?.setMode('picking');
    this.pushSnapshotNow();
  }

  private finishBlacksmithAndStartWave(allowAutoBuy: boolean): void {
    if (allowAutoBuy && this.combat && this.equipmentSystem.isShopOpen()) {
      const autoRes = this.equipmentSystem.autoBuyBestOffer(
        this.combat.collectedCoins
      );
      if (autoRes.ok && autoRes.item) {
        if (autoRes.netCost > 0) {
          this.combat.spendCoins(autoRes.netCost);
        }
        this.syncEquipmentBonuses();
        this.audio?.playShopBuy();
        if (this.player) {
          this.fx?.spawnSparks(
            this.player.x,
            this.player.y - 16,
            ['#FFD166', '#FFF8E7', '#9BE0D8'],
            18,
            1.25
          );
        }
        const autoName = pickL(
          this.locale,
          autoRes.item.nameEn,
          autoRes.item.nameZh
        );
        this.pushCombatFeed(
          {
            kind: 'loot',
            title: t(this.locale, 'engine.autoForgeTitle'),
            body: t(this.locale, 'engine.autoForgeBody', {
              name: autoName,
              cost: autoRes.netCost,
            }),
            badge: t(this.locale, 'engine.autoForgeBadge'),
            accentHex: '#FFD166',
          },
          4200
        );
      }
    }
    this.equipmentSystem.closeBlacksmith();
    this.blacksmithBonusTimeSec = 0;
    this.blacksmithAllSoldTimer = -1;
    this.activeVoice?.setMode('active');
    const res = this.runDirector.finishWaveRest();
    if (res.phaseChanged && res.startNextWave) {
      this.beginWaveCombat(this.runDirector.wave);
    } else {
      this.pushSnapshotNow();
    }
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
    boss: Monster,
    _phase: number,
    question: { line: string; counterKeywords: string[] }
  ): void {
    void _phase;
    this.audio?.playOwlHoot();
    this.lighting?.setBossShieldPressure(true);
    const baseBossName = pickL(
      this.locale,
      boss.config.nameEn,
      boss.config.name
    );
    const displayBossName = boss.isGuardian
      ? t(this.locale, 'engine.bossPhantom', { name: baseBossName })
      : baseBossName;
    this.pushCombatFeed(
      {
        kind: 'rebuttal',
        title: t(this.locale, 'engine.bossShieldQuery', {
          name: displayBossName,
        }),
        body: pickL(this.locale, `"${question.line}"`, `「${question.line}」`),
        keywords: question.counterKeywords.slice(0, 3),
        accentHex: '#F08A6E',
      },
      4200
    );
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
    } else if (phase === 'WAVE_REST') {
      this.onEnterWaveRest(
        this.runDirector.wave,
        this.runDirector.wave + 1
      );
      return;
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
    this.clearActiveChest();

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
        locale: this.locale,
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
    return {
      'Content-Type': 'application/json',
    };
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
    // V1.2: Never attach interrupting overhead bubbles to monsters during live waves.
    // Tutorial Step 5 still receives its scripted rebuttal bubble explicitly via spawnMonster({ initialBubble }).
    if (this.tutorial.isActive()) {
      return;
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
    const wowPts = this.combat.addWowScoreBonus(granted.legendary);
    this.pushCombatFeed({
      kind: 'wow',
      title: t(this.locale, 'engine.wowBurstTitle', {
        type: granted.bannerType,
      }),
      body: pickL(this.locale, `"${cleanQuote}"`, `「${cleanQuote}」`),
      points: wowPts,
      badge: granted.legendary
        ? pickL(this.locale, 'LEGEND', '传说')
        : undefined,
      accentHex: '#FFD166',
    });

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
      this.pushCombatFeed(
        {
          kind: 'card',
          title: t(this.locale, 'engine.autoCastCardTitle'),
          body: granted.autoCastCard.name,
          badge: granted.autoCastCard.badge,
          accentHex: '#FFD166',
          card: granted.autoCastCard,
        },
        4000
      );
      this.combat.executeUltimateCard(granted.autoCastCard, this.monsters);
    } else if (granted.immediateEffect) {
      this.combat.executeWowImmediate(
        granted.immediateEffect,
        opts.quoteSnippet,
        granted.legendary,
        this.monsters
      );
    } else {
      // Card added to 3-slot hand: celebratory chime + golden flash & full right-side card popup!
      const newestCard =
        this.wowSystem.cards[this.wowSystem.cards.length - 1] ?? null;
      if (newestCard) {
        this.pushCombatFeed(
          {
            kind: 'card',
            title: t(this.locale, 'engine.wowCardGainedTitle'),
            body: newestCard.name,
            badge: newestCard.badge,
            accentHex: '#FFD166',
            card: newestCard,
          },
          4200
        );
      }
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

  private handleAiAnalyzeResult(
    res: AnalyzeResponseWithAdhd,
    source: 'llm' | 'fallback' = 'fallback'
  ): void {
    if (this.destroyed || !this.combat || !this.wowSystem || !this.player) {
      return;
    }

    // 0. V2.0 Merged ADHD decision from the same `/api/analyze` call
    if (
      res.adhdDecision &&
      this.runDirector.mode === 'free' &&
      this.adhdSystem.isActive() &&
      !this.player.dead
    ) {
      const adhdScaling = computeWaveScaling(
        this.runDirector.wave,
        this.difficulty,
        'free'
      );
      this.adhdSystem.applyMergedDecision(
        res.adhdDecision,
        {
          locale: this.locale,
          difficultyScoreMult: adhdScaling.scoreMult,
          onResult: (evt) => this.handleAdhdJudgeResult(evt),
        },
        source
      );
    }

    // 1. Channel 2 / 3 async AI defense break (supports regular bubbles AND 'boss' shield!)
    if (res.countersTargets.length > 0) {
      this.combat.applyAiCountersTargets(res.countersTargets, this.monsters);
    }

    const canSpawnAdds =
      !this.player.dead &&
      (this.runDirector.phase === 'COMBAT' ||
        this.runDirector.phase === 'BOSS');

    // V1.2: No longer attach interrupting overhead rebuttal/strawman bubbles onto monsters.
    // Debate rebuttals happen cleanly once per wave during WAVE_REST!

    // 4. V1.1 Delayed AI / offline content valuation bonus score!
    if (res.contentEval && canSpawnAdds) {
      const evalRes = this.scoreSystem.applyAiContentEval(
        res.contentEval,
        this.runDirector.mode
      );
      if (evalRes.bonus > 0) {
        this.audio?.playScoreBonusChime();
        const tag =
          evalRes.popup?.tag ||
          res.contentEval.highlightTag ||
          t(this.locale, 'engine.aiDeepExpression');
        this.pushCombatFeed({
          kind: 'ai_bonus',
          title: t(this.locale, 'engine.aiBonusTitle', { tag }),
          body: t(this.locale, 'engine.aiBonusBody', {
            quality: Math.round(res.contentEval.totalQuality),
          }),
          points: evalRes.bonus,
          accentHex: '#FFD166',
        });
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

  private handleAdhdJudgeResult(evt: AdhdJudgeResultEvent): void {
    if (this.destroyed || !this.player || this.player.dead) return;

    // Option B: Hardcore Logic Break Penalty -> Monster Rage + Fast Ambush Spawn!
    if (evt.triggersRagePenalty) {
      this.audio?.playHeroHurt(false);
      this.lighting?.triggerRedVignette(0.85);
      this.camera.addShake(4.2, 0.28);

      if (this.spawner) {
        const scaling = computeWaveScaling(
          this.runDirector.wave,
          this.difficulty,
          'free'
        );
        for (let i = 0; i < 3; i++) {
          const kind = this.spawner.pickWaveBasicMonster(this.runDirector.wave);
          this.spawner.spawnMonster(
            kind,
            this.monsters,
            (m) => this.onMonsterSpawned(m),
            {
              hpMult: scaling.hpMult * 0.85,
              dmgMult: scaling.dmgMult,
              speedMult: Math.min(1.75, scaling.speedMult * 1.38),
            }
          );
        }
      }

      this.pushCombatFeed(
        {
          kind: 'rebuttal',
          title: t(this.locale, 'engine.logicSnapTitle'),
          body: evt.decision.bridgeSummary,
          badge: t(this.locale, 'engine.logicSnapBadge'),
          accentHex: '#D9584E',
        },
        4600
      );
      this.pushSnapshotNow();
      return;
    }

    // Orbit stay warning when lingering in the same narrow concept
    if (evt.decision.verdict === 'orbit_stay') {
      if (evt.orbitCount >= 2) {
        this.pushCombatFeed(
          {
            kind: 'system',
            title: t(this.locale, 'engine.orbitStayTitle', {
              node: evt.fromNode,
            }),
            body: evt.decision.bridgeSummary,
            accentHex: '#F5A84A',
          },
          3600
        );
        this.pushSnapshotNow();
      }
      return;
    }

    // Valid logical mind-drift jump OR Epic Comeback!
    const isComeback = evt.decision.verdict === 'comeback';
    const gained = this.scoreSystem.addBonusScore(
      evt.points,
      isComeback
        ? t(this.locale, 'engine.clutchSave')
        : t(this.locale, 'engine.mindLeap')
    );
    this.audio?.playScoreBonusChime();
    this.lighting?.triggerGoldFlash(isComeback ? 0.65 : 0.35);

    this.fx?.spawnSparks(
      this.player.x,
      this.player.y - 16,
      isComeback
        ? ['#FFD166', '#FFF8E7', '#F7B3BE', '#A9D8EC']
        : ['#FFD166', '#B5CF6A', '#FFF8E7'],
      isComeback ? 24 : 14,
      isComeback ? 1.4 : 1.1
    );

    if (isComeback) {
      for (let i = 0; i < this.monsters.length; i++) {
        const m = this.monsters[i];
        if (m.isAlive() && !m.config.isBoss) {
          m.applyDefenseBreak(2.0);
        }
      }
      this.camera.addShake(3.2, 0.22);
    }

    this.pushCombatFeed(
      {
        kind: isComeback ? 'wow' : 'ai_bonus',
        title: isComeback
          ? t(this.locale, 'engine.clutchSaveTitle', {
              from: evt.fromNode,
              to: evt.toNode ?? '',
            })
          : t(this.locale, 'engine.mindLeapTitle', {
              from: evt.fromNode,
              to: evt.toNode ?? '',
              drift: evt.decision.driftFromSeed,
            }),
        body: evt.decision.bridgeSummary,
        points: gained,
        badge: evt.decision.isNewDomain
          ? t(this.locale, 'engine.newDomainBadge', {
              domain: evt.decision.domain,
            })
          : evt.streak >= 2
            ? t(this.locale, 'engine.streakBadge', { streak: evt.streak })
            : undefined,
        accentHex: isComeback ? '#F7B3BE' : '#FFD166',
      },
      4400
    );

    if (evt.triggersCardReward) {
      this.grantMidCombatSkillCard(
        isComeback
          ? t(this.locale, 'engine.clutchSave')
          : t(this.locale, 'engine.crossDomainLeap')
      );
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

    if (phase === 'WAVE_REST') {
      if (this.intermissionSubStage === 'BLACKSMITH_SHOP') {
        // 0.5s voice anti-misclick guard upon entering Blacksmith Shop
        if (this.blacksmithElapsedSec >= 0.5) {
          const action = this.equipmentSystem.matchVoiceCommand(
            utterance.text,
            this.locale
          );
          if (action) {
            if (action.type === 'buy') {
              this.buyBlacksmithOffer(action.slotIndex);
            } else if (action.type === 'reroll') {
              this.rerollBlacksmithOffers();
            } else if (action.type === 'skip') {
              this.finishBlacksmithAndStartWave(false);
            }
            return;
          }
        }
        this.pushSnapshotNow();
        return;
      }

      // Allow speaking during calm REBUTTAL_PREP to still show up in the right-side feed
      if (utterance.text.trim()) {
        this.pushCombatFeed({
          kind: 'utterance',
          title: t(this.locale, 'engine.restMicCheck'),
          body: utterance.text.trim(),
          accentHex: '#9BE0D8',
        });
      }
      this.pushSnapshotNow();
      return;
    }

    if (!this.isCombatVoiceActivePhase()) {
      this.pushSnapshotNow();
      return;
    }

    const result = this.combat?.handleUtterance(utterance, this.monsters);

    if (result?.density.isValid) {
      const trimmedText = utterance.text.trim();
      this.currentWaveUtterances.push(trimmedText);
      if (this.currentWaveUtterances.length > 16) {
        this.currentWaveUtterances.shift();
      }
      this.pushCombatFeed(
        {
          kind: 'utterance',
          title: result.density.isCrit
            ? t(this.locale, 'engine.utteranceCrit', {
                count: result.density.bulletCount,
              })
            : t(this.locale, 'engine.utteranceSpeak', {
                count: result.density.bulletCount,
              }),
          body: trimmedText,
          keywords: result.density.contentUnits.slice(0, 4),
          points: result.instantLangScore,
          badge: utterance.isCharged
            ? t(this.locale, 'engine.chargedBadge')
            : undefined,
          accentHex: result.density.isCrit ? '#FFD166' : '#9BE0D8',
        },
        3600
      );

      // Mid-combat direct skill card reward on continuous speaking streak (every 7 valid utterances)
      this.validUtterancesSinceCard += 1;
      if (
        this.validUtterancesSinceCard >= 7 &&
        this.wowSystem &&
        this.wowSystem.cards.length < 3
      ) {
        this.validUtterancesSinceCard = 0;
        this.grantMidCombatSkillCard(t(this.locale, 'engine.fluentFlow'));
      }

      // ADHD Mode: feed valid utterances into asynchronous sliding-window Logic Drift Judge!
      if (this.runDirector.mode === 'free' && this.adhdSystem.isActive()) {
        this.adhdSystem.pushUtterance(trimmedText);
      }

      // V1.2 Topic Mode: Check if player's utterance directly counters this wave's big rebuttal!
      if (
        this.runDirector.mode === 'topic' &&
        this.activeWaveRebuttal &&
        !this.activeWaveRebuttalBroken &&
        this.activeWaveRebuttal.counterKeywords.length > 0 &&
        matchesCounterKeywords(
          trimmedText,
          this.activeWaveRebuttal.counterKeywords,
          this.locale
        )
      ) {
        this.activeWaveRebuttalBroken = true;
        const stageMult = computeWaveScaling(
          this.runDirector.wave,
          this.difficulty,
          this.runDirector.mode
        ).scoreMult;
        const breakPts = this.scoreSystem.recordDefenseBreak(stageMult);
        this.combat?.breakActiveBossShield(this.monsters, 'keyword');
        for (let i = 0; i < this.monsters.length; i++) {
          const m = this.monsters[i];
          if (m.isAlive() && !m.config.isBoss) {
            m.applyDefenseBreak(1.8);
          }
        }
        this.audio?.playShieldBreak();
        this.lighting?.triggerGoldFlash(0.48);
        this.camera.addShake(3.2, 0.2);
        this.pushCombatFeed({
          kind: 'rebuttal',
          title: t(this.locale, 'engine.guardBreakTitle'),
          body: t(this.locale, 'engine.guardBreakBody'),
          points: breakPts,
          badge: t(this.locale, 'engine.guardBreakBadge'),
          accentHex: '#FFD166',
        });
      }
    }

    if (utterance.isWow) {
      const wowType: WowType = utterance.wowType ?? 'ANALOGY';
      const quoteSnippet =
        utterance.wowQuote?.trim() ||
        utterance.text.trim().slice(0, 20) ||
        pickL(
          this.locale,
          "Hot dogs have a bun and a filling, so structurally they're basically tacos.",
          '甜豆花才是早餐的灵魂！'
        );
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
    this.sttNotice = formatSttNotice(err, this.locale);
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

    // 2.5 V1.2 WAVE_REST Intermission (~18-28s calm rest: random chest -> hero auto-open -> status preview -> rebuttal prep)
    if (phase === 'WAVE_REST') {
      this.timeScale = 1.0;
      this.animTimeSec += rawDt;
      this.scoreSystem.update(0, rawDt);
      this.activeChest?.update(rawDt);
      this.combat.collectAllCoinsFast(rawDt);

      if (this.intermissionSubStage === 'CHEST_APPROACH') {
        this.chestApproachTimer += rawDt;
        if (this.activeChest) {
          const dx = this.activeChest.x - this.player.x;
          const dy = this.activeChest.y + 8 - this.player.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 18 || this.chestApproachTimer >= 2.2) {
            this.player.vx = 0;
            this.player.vy = 0;
            this.startChestCelebration();
          } else {
            const spd = this.player.config.moveSpeed * 1.3;
            this.player.vx = (dx / dist) * spd;
            this.player.vy = (dy / dist) * spd;
            const nextPos = clampPointToPolygon(
              {
                x: this.player.x + this.player.vx * rawDt,
                y: this.player.y + this.player.vy * rawDt,
              },
              this.currentLayerConfig.walkPolygon,
              8
            );
            this.player.x = nextPos.x;
            this.player.y = nextPos.y;
          }
          this.player.updateFacingAndAim(
            { x: this.activeChest.x, y: this.activeChest.y },
            this.player.vx,
            this.player.vy,
            rawDt
          );
        } else {
          this.startChestCelebration();
        }
      } else if (this.intermissionSubStage === 'CHEST_CELEBRATE') {
        // Hold zoomed-in celebration for ~1.55s with continuous sparkle pops before showing status preview
        this.player.vx = 0;
        this.player.vy = 0;
        this.chestCelebrateTimer = Math.max(0, this.chestCelebrateTimer - rawDt);
        if (Math.random() < rawDt * 8) {
          this.fx.spawnSparks(
            this.activeChest?.x ?? this.player.x,
            (this.activeChest?.y ?? this.player.y) - 18,
            ['#FFD166', '#FFF8E7', '#F7B3BE'],
            3,
            0.9
          );
        }
        if (this.chestCelebrateTimer <= 0) {
          this.enterStatusPreviewAfterCelebrate();
        }
      } else if (this.intermissionSubStage === 'STATUS_PREVIEW') {
        this.player.vx = 0;
        this.player.vy = 0;
        this.statusPreviewTimer = Math.max(0, this.statusPreviewTimer - rawDt);
        if (this.statusPreviewTimer <= 0) {
          this.camera.setChestFocus(false);
          this.audio?.playZoomWhoosh(false);
          this.intermissionSubStage = 'REBUTTAL_PREP';
          this.pushSnapshotNow();
        }
      } else if (this.intermissionSubStage === 'REBUTTAL_PREP') {
        // REBUTTAL_PREP: camera pulled back, calm red center countdown -> transitions to BLACKSMITH_SHOP!
        this.autoMove.update(rawDt, this.player, []);
        this.player.updateFacingAndAim(null, this.player.vx, this.player.vy, rawDt);
        const prepRes = this.runDirector.tickWaveRestPrep(rawDt);
        if (prepRes.expired) {
          this.enterBlacksmithShop();
        }
      } else if (this.intermissionSubStage === 'BLACKSMITH_SHOP') {
        // BLACKSMITH_SHOP: 10.0s auto-closing dynamic gear shop -> auto-buy best upgrade if idle -> start wave!
        this.autoMove.update(rawDt, this.player, []);
        this.player.updateFacingAndAim(null, this.player.vx, this.player.vy, rawDt);
        this.blacksmithElapsedSec += rawDt;

        if (this.blacksmithAllSoldTimer >= 0) {
          this.blacksmithAllSoldTimer -= rawDt;
          if (this.blacksmithAllSoldTimer <= 0) {
            this.finishBlacksmithAndStartWave(false);
            return;
          }
        } else {
          let tickDt = rawDt;
          if (this.blacksmithBonusTimeSec > 0) {
            const consumed = Math.min(this.blacksmithBonusTimeSec, tickDt);
            this.blacksmithBonusTimeSec -= consumed;
            tickDt -= consumed;
          }
          if (tickDt > 0) {
            const bsTick = this.equipmentSystem.tickBlacksmith(tickDt);
            if (bsTick.expired) {
              this.finishBlacksmithAndStartWave(true);
              return;
            }
          }
        }
      }

      this.player.update(rawDt, this.animTimeSec, (dx, dy) => {
        this.fx?.spawnFootDust(dx, dy);
      });
      const restCam = this.camera.update(
        rawDt,
        { x: this.player.x, y: this.player.y },
        { allowAmbientPulse: false }
      );
      this.stage.applyCameraTransform(
        restCam.zoom,
        restCam.offsetX,
        restCam.offsetY
      );
      this.fx.update(rawDt);
      this.stage.update(rawDt, this.animTimeSec);
      this.lighting.update(
        rawDt,
        this.player.x,
        this.player.y - 12,
        this.player.speaking,
        this.activeVoice?.getLevel() ?? 0,
        this.animTimeSec,
        rawDt
      );

      this.telemetry.recordFrame(rawDt, rawDt);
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

    // 4. Update ScoreSystem timers (with speaking flag for Fever decay) & advance RunDirector
    this.scoreSystem.update(effectiveDt, rawDt, this.player.speaking);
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
        this.beginWaveCombat(this.runDirector.wave);
      } else if (dirRes.phase === 'BOSS' && dirRes.startBoss) {
        this.beginWaveCombat(this.runDirector.wave);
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

    // 5. Continuous roguelite swarm spawning (~55s per wave, 3 waves ≈ 2.5–3 min before each Chest Rest)
    if (!this.player.dead) {
      if (activePhase === 'COMBAT') {
        this.waveCombatElapsedSec += effectiveDt;
        const scaling = computeWaveScaling(
          this.runDirector.wave,
          this.difficulty,
          this.runDirector.mode
        );

        if (!this.waveCleanupActive) {
          const heroPos = { x: this.player.x, y: this.player.y };

          // V1.3: Spawn biome gilded treasure monster mid-W2 (at 24s into wave 2 of each 3-wave cycle)
          if (
            !this.waveTreasureSpawned &&
            (this.runDirector.wave - 1) % WAVES_PER_REST === 1 &&
            this.waveCombatElapsedSec >= 24
          ) {
            this.waveTreasureSpawned = true;
            const spawnedTreasure = this.spawner.spawnBiomeTreasureMonster(
              this.monsters,
              (m) => this.onMonsterSpawned(m),
              {
                wave: this.runDirector.wave,
                difficulty: this.difficulty,
                mode: this.runDirector.mode,
                heroPos,
              }
            );
            if (spawnedTreasure) {
              this.audio?.playBuffChime();
              this.lighting?.triggerGoldFlash(0.3);
              const treasureName = pickL(
                this.locale,
                spawnedTreasure.config.nameEn,
                spawnedTreasure.config.name
              );
              this.pushCombatFeed(
                {
                  kind: 'loot',
                  title: t(this.locale, 'engine.treasureSpawnTitle', {
                    name: treasureName,
                  }),
                  body: t(this.locale, 'engine.treasureSpawnBody'),
                  badge: t(this.locale, 'engine.treasureBadge'),
                  accentHex: '#FFD166',
                },
                4400
              );
            }
          }

          // V1.3: W3 final 15s bullet frenzy (spawn interval x0.75)
          const remainingWaveSec = this.waveDurationSec - this.waveCombatElapsedSec;
          const isFrenzy =
            scaling.triggersRestAfterWave && remainingWaveSec <= 15;
          if (isFrenzy && !this.waveFrenzyAnnounced) {
            this.waveFrenzyAnnounced = true;
            this.audio?.playDebuffWave();
            this.pushCombatFeed(
              {
                kind: 'system',
                title: t(this.locale, 'engine.final15sTitle'),
                body: t(this.locale, 'engine.final15sBody'),
                accentHex: '#F08A6E',
              },
              3800
            );
          }

          // Keep monsters pouring in continuously throughout the full wave duration!
          const spawnRes = this.spawner.updateWaveCombat(
            effectiveDt,
            this.monsters,
            (m) => this.onMonsterSpawned(m),
            {
              wave: this.runDirector.wave,
              difficulty: this.difficulty,
              mode: this.runDirector.mode,
              remainingToSpawn: 999,
              elitesRemainingToSpawn: this.waveElitesRemainingToSpawn,
              isBossFight: false,
              heroPos,
              spawnIntervalMult: isFrenzy ? 0.75 : 1.0,
            }
          );
          this.waveMonstersSpawned +=
            spawnRes.spawnedBasic + spawnRes.spawnedElite;
          this.waveElitesRemainingToSpawn = Math.max(
            0,
            this.waveElitesRemainingToSpawn - spawnRes.spawnedElite
          );

          if (this.waveCombatElapsedSec >= this.waveDurationSec) {
            if (!scaling.triggersRestAfterWave) {
              // Seamless roguelite escalation into next mini-wave with ZERO interruption!
              this.runDirector.advanceContinuousWave();
              this.beginWaveCombat(this.runDirector.wave, { continuous: true });
            } else {
              // Every 3rd wave (~2.5-3 min): stop spawning and enter brief straggler cleanup -> Chest Rest!
              this.waveCleanupActive = true;
              this.waveCleanupTimer = 0;
              this.pushCombatFeed(
                {
                  kind: 'system',
                  title: pickL(
                    this.locale,
                    '✦ Swarm Clearing · Finish Stragglers for Chest!',
                    '✦ 怪潮平息 · 清理残兵准备开箱！'
                  ),
                  body: pickL(
                    this.locale,
                    'Clear the remaining foes to unlock the Supply Chest & Forge.',
                    '清完场上剩余怪兽即可进入休整开启随机宝箱'
                  ),
                  accentHex: '#FFD166',
                },
                3800
              );
            }
          }
        } else {
          this.waveCleanupTimer += effectiveDt;
          let aliveCount = 0;
          for (let i = 0; i < this.monsters.length; i++) {
            if (this.monsters[i].isAlive()) aliveCount += 1;
          }
          if (aliveCount === 0 || this.waveCleanupTimer >= 7.5) {
            const restRes = this.runDirector.completeCurrentWave();
            this.onEnterWaveRest(
              restRes.completedWave ?? this.runDirector.wave,
              restRes.nextWave ?? this.runDirector.wave + 1
            );
            return;
          }
        }
      } else if (activePhase === 'BOSS') {
        this.spawner.updateWaveCombat(
          effectiveDt,
          this.monsters,
          (m) => this.onMonsterSpawned(m),
          {
            wave: this.runDirector.wave,
            difficulty: this.difficulty,
            mode: this.runDirector.mode,
            remainingToSpawn: 99,
            elitesRemainingToSpawn: 0,
            isBossFight: true,
            heroPos: { x: this.player.x, y: this.player.y },
          }
        );
      } else if (activePhase === 'STAGE_CLEAR') {
        this.combat.collectAllCoinsFast(effectiveDt);
      }
    }

    // 6. Stage 3/4 async AI Queue (/api/analyze) + ADHD Logic Drift Judge (/api/adhd-judge)
    if (
      !this.player.dead &&
      (activePhase === 'COMBAT' || activePhase === 'BOSS') &&
      this.runDirector.mode === 'free' &&
      this.adhdSystem.isActive()
    ) {
      const adhdScaling = computeWaveScaling(
        this.runDirector.wave,
        this.difficulty,
        'free'
      );
      this.adhdSystem.update(effectiveDt, {
        locale: this.locale,
        difficultyScoreMult: adhdScaling.scoreMult,
        onResult: (evt) => this.handleAdhdJudgeResult(evt),
      });
    }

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

      const adhdContext =
        this.runDirector.mode === 'free' && this.adhdSystem.isActive()
          ? this.adhdSystem.getAnalyzeContext()
          : null;

      this.aiQueue.update(effectiveDt, {
        locale: this.locale,
        mode: this.runDirector.mode,
        topic: this.runDirector.topicTitle || undefined,
        activeBubbles,
        wowOnCooldown: this.getEffectiveWowCooldownRemaining() > 0,
        needStrawman,
        adhdContext,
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
        onResult: (res, src) => {
          this.handleAiAnalyzeResult(res, src);
        },
      });
    }

    // 7. V1.3 Low-HP desperation, biome speed, smart auto-cast cards, and Context Steering AutoMove!
    const lowHpDesperation = this.isLowHpDesperation();
    this.combat.setLowHpDesperation(lowHpDesperation);
    this.updateEffectivePlayerMoveSpeed();

    if (
      !this.player.dead &&
      (activePhase === 'COMBAT' || activePhase === 'BOSS') &&
      this.wowSystem?.autoCastCards &&
      this.wowSystem.cards.length > 0
    ) {
      this.autoCastPollTimer += effectiveDt;
      if (this.autoCastPollTimer >= 0.25) {
        this.autoCastPollTimer = 0;
        let aliveMonsterCount = 0;
        let nearbyMonsterCount = 0;
        let hasBoss = false;
        for (let i = 0; i < this.monsters.length; i++) {
          const m = this.monsters[i];
          if (!m.isAlive()) continue;
          aliveMonsterCount += 1;
          if (m.config.isBoss) hasBoss = true;
          if (Math.hypot(m.x - this.player.x, m.y - this.player.y) <= 84) {
            nearbyMonsterCount += 1;
          }
        }
        const hpRatio =
          this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
        const smartIdx = this.wowSystem.pickSmartAutoCastIndex({
          aliveMonsterCount,
          nearbyMonsterCount,
          hasBoss,
          hpRatio,
        });
        if (smartIdx >= 0) {
          this.castCardSlot(smartIdx);
        }
      }
    }

    const eqBonuses = this.equipmentSystem.getBonuses();
    this.autoMove.update(effectiveDt, this.player, this.monsters, {
      projectiles: this.combat.getReadonlyProjectiles(),
      hazards: this.combat.getReadonlyHazards(this.monsters),
      pickups: this.combat.getReadonlyPickups(),
      dodgeAgilityPct: eqBonuses.dodgeAgilityPct,
      lowHpDesperation,
      onSidestep: (sx, sy) => {
        this.fx?.spawnSparks(sx, sy - 10, ['#9BE0D8', '#FFF8E7'], 6, 0.9);
      },
    });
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
      const bossBias = m.config.isBoss ? -2_000_000 : 0;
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
            nextLayerName: getLayerName(L1_ROOTS_LAYER, this.locale),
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
      difficulty: this.difficulty,
      mapId: this.mapId,
      topicId: this.runDirector.topicId,
      topicTitle: this.runDirector.topicTitle,
      runPhase,
      floor: isTutorialActive ? 0 : this.runDirector.floor,
      layerId: this.currentLayerConfig.id,
      layerName: getLayerName(this.currentLayerConfig, this.locale),
      layerIntroTitle:
        !isTutorialActive &&
        (runPhase === 'LAYER_INTRO' || runPhase === 'RUN_INTRO')
          ? this.runDirector.mode === 'free'
            ? pickL(
                this.locale,
                `⚡ ADHD Seed: ${this.adhdSystem.getSnapshot()?.seedEmoji ?? '⚡'} ${this.adhdSystem.getSeedWord()}`,
                `⚡ ADHD 起点：${this.adhdSystem.getSnapshot()?.seedEmoji ?? '⚡'} ${this.adhdSystem.getSeedWord()}`
              )
            : pickL(
                this.locale,
                `${this.runDirector.topicTitle || 'Hot Take Arena'} · Debate Begins!`,
                `${this.runDirector.topicTitle || '辩论赛'} · 论战开始！`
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
      lastScoreBurst: scoreSnap.lastScoreBurst,
      fever: scoreSnap.fever,
      equippedGear: this.equipmentSystem.getEquipped(),
      lowHpDesperation: this.isLowHpDesperation(),
      wave: isTutorialActive ? 1 : this.runDirector.wave,
      totalWaves: isTutorialActive ? null : this.runDirector.totalWaves,
      waveMonstersRemaining: isTutorialActive
        ? 0
        : this.monsters.filter((m) => m.isAlive()).length,
      waveMonstersTotal: isTutorialActive ? 0 : this.waveMonstersTotal,
      waveTimeRemainingSec: isTutorialActive
        ? 0
        : Math.max(0, Math.ceil(this.waveDurationSec - this.waveCombatElapsedSec)),
      wavesUntilRest: isTutorialActive
        ? 0
        : WAVES_PER_REST - ((this.runDirector.wave - 1) % WAVES_PER_REST),
      intermission:
        !isTutorialActive && runPhase === 'WAVE_REST'
          ? (() => {
              const rawBs =
                this.intermissionSubStage === 'BLACKSMITH_SHOP'
                  ? this.equipmentSystem.getSnapshot()
                  : null;
              const blacksmith = rawBs
                ? {
                    ...rawBs,
                    remainingSec: Number(
                      Math.max(
                        0,
                        rawBs.remainingSec + this.blacksmithBonusTimeSec
                      ).toFixed(2)
                    ),
                  }
                : null;
              return {
                subStage: this.intermissionSubStage,
                completedWave: this.intermissionCompletedWave,
                nextWave: this.intermissionNextWave,
                remainingRestSec: Number(
                  this.runDirector.waveRestRemainingSec.toFixed(1)
                ),
                totalRestSec: this.runDirector.waveRestTotalSec,
                statusPreviewRemainingSec: Number(
                  this.statusPreviewTimer.toFixed(1)
                ),
                loot: this.restLoot,
                heroStatus: this.restHeroStatus,
                rebuttal: this.pendingWaveRebuttal,
                rebuttalLoading: this.rebuttalLoading,
                blacksmith,
                canSkipToNextWave:
                  this.intermissionSubStage === 'REBUTTAL_PREP' ||
                  this.intermissionSubStage === 'BLACKSMITH_SHOP',
              } satisfies WaveIntermissionSnapshot;
            })()
          : null,
      activeWaveRebuttal: isTutorialActive ? null : this.activeWaveRebuttal,
      adhd: isTutorialActive ? null : this.adhdSystem.getSnapshot(),
      combatFeed: (() => {
        const now = Date.now();
        return this.combatFeed
          .filter((item) => item.expiresAtMs > now)
          .slice(0, 4);
      })(),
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
        : this.runDirector.getPortraitTransitionSnapshot(
            this.heroLevel,
            this.locale
          ),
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
      boss: isTutorialActive
        ? null
        : (activeBoss?.getBossSnapshot(this.locale) ?? null),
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
      this.fx?.setLocale(opts.locale);
      this.scoreSystem.setLocale(opts.locale);
      this.equipmentSystem.setLocale(opts.locale);
      this.adhdSystem.setLocale(opts.locale);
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
    this.equipmentSystem.reset();
    this.lastRestMaxHpGained = 0;
    this.waveTreasureSpawned = false;
    this.waveFrenzyAnnounced = false;
    this.autoCastPollTimer = 0;
    this.blacksmithElapsedSec = 0;
    this.blacksmithExtendedOnce = false;
    this.blacksmithBonusTimeSec = 0;
    this.blacksmithAllSoldTimer = -1;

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
    this.equipmentSystem.reset();
    this.lastRestMaxHpGained = 0;
    this.waveTreasureSpawned = false;
    this.waveFrenzyAnnounced = false;
    this.autoCastPollTimer = 0;
    this.blacksmithElapsedSec = 0;
    this.blacksmithExtendedOnce = false;
    this.blacksmithBonusTimeSec = 0;
    this.blacksmithAllSoldTimer = -1;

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
    this.difficulty = opts.difficulty ?? this.difficulty ?? 'standard';
    this.mapId = opts.mapId ?? this.mapId ?? DEFAULT_MAP_ID;
    const chosenLayer = getLayerConfigById(this.mapId);
    const diffPreset = getDifficultyPreset(this.difficulty);

    const startFloor =
      opts.startFloor !== undefined
        ? Math.max(1, Math.min(4, Math.floor(opts.startFloor)))
        : 3;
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

    // Reset focus, cutscene, chest, feed, and per-run systems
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

    this.clearActiveChest();
    this.restLoot = [];
    this.restHeroStatus = null;
    this.pendingWaveRebuttal = null;
    this.rebuttalLoading = false;
    this.activeWaveRebuttal = null;
    this.activeWaveRebuttalBroken = false;
    this.currentWaveUtterances = [];
    this.combatFeed.length = 0;
    this.waveMonstersTotal = 22;
    this.waveMonstersSpawned = 0;
    this.waveMonstersKilled = 0;
    this.waveElitesRemainingToSpawn = 0;
    this.waveCombatElapsedSec = 0;
    this.waveDurationSec = BASE_WAVE_DURATION_SEC;
    this.waveCleanupActive = false;
    this.waveCleanupTimer = 0;
    this.killsSinceMidLevelUp = 0;
    this.validUtterancesSinceCard = 0;

    this.upgradeSystem.reset();
    this.inspirationSec = this.upgradeSystem.getModifiers().maxInspirationSec;

    this.combat.reset();
    this.combat.setMode(mode);
    this.combat.setDifficultyModifiers({
      fireRateMult: diffPreset.playerFireRateMult,
      baseSpeechShieldReduction: diffPreset.baseSpeechShieldReduction,
    });
    this.combat.setBiomeModifiers({
      coinMult: chosenLayer.biomeCoinMult ?? 1.0,
      critBonus: chosenLayer.biomeCritBonus ?? 0,
    });
    this.syncEquipmentBonuses();
    this.autoMove?.setSpeedMult(
      diffPreset.playerSpeedMult * (chosenLayer.biomeMoveSpeedMult ?? 1.0)
    );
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

    this.runDirector.setWaveIntermissionMode(true);
    this.runDirector.startRun({
      mode,
      topicId,
      topicTitle,
      freeDurationSec,
      difficulty: this.difficulty,
      mapId: this.mapId,
      startFloor,
      heroId: this.heroId,
    });

    if (mode === 'topic') {
      this.adhdSystem.disable();
      this.prefetchTopicPrep(topicId, topicTitle);
      const openingPrep = getFallbackTopicPrep(topicId, this.locale);
      const openingArg = openingPrep.arguments[0];
      if (openingArg) {
        this.activeWaveRebuttal = {
          wave: 1,
          isBossWave: false,
          speakerName: pickL(
            this.locale,
            '⚔ Opening Debate Stance',
            '⚔ 开场辩题立场'
          ),
          rebuttalText: openingArg.text,
          counterKeywords: openingArg.counterKeywords,
          source: 'fallback',
        };
      }
    } else {
      this.topicPrep = null;
      const randomSeed = pickRandomAdhdSeed(null, this.locale);
      const seedWord =
        opts.adhdSeedWord?.trim() ||
        (this.locale === 'en-US' ? randomSeed.wordEn : randomSeed.wordZh);
      const seedEmoji = opts.adhdSeedEmoji?.trim() || randomSeed.emoji;
      this.adhdSystem.reset({
        seedWord,
        seedEmoji,
        seedDomain:
          this.locale === 'en-US' ? randomSeed.domainEn : randomSeed.domainZh,
        locale: this.locale,
      });
    }

    // V1.2: Both Topic & Endless use the single chosen map arena (no floor switching!)
    this.currentLayerConfig = chosenLayer;
    this.clearArenaMonstersAndProjectiles();
    this.stage.switchLayer(chosenLayer);
    this.lighting?.setLayerConfig(chosenLayer);
    this.lighting?.setBossShieldPressure(false);
    this.autoMove?.setWalkPolygon(chosenLayer.walkPolygon);
    this.spawner?.setLayer(chosenLayer, 1);
    this.bgm?.setBossIntensity(false);
    this.bgm?.switchTrack(BGM_BATTLE_URL);

    const center = polygonCenter(chosenLayer.walkPolygon);
    this.player.reset(center.x, center.y);
    this.activeVoice?.setMode('active');

    const diffLabel = pickL(this.locale, diffPreset.labelEn, diffPreset.labelZh);
    const chosenLayerName = getLayerName(chosenLayer, this.locale);
    this.pushCombatFeed({
      kind: 'system',
      title:
        mode === 'topic'
          ? `${diffLabel} · ${chosenLayerName}`
          : pickL(
              this.locale,
              `⚡ ADHD Seed: ${this.adhdSystem.getSnapshot()?.seedEmoji ?? '⚡'} ${this.adhdSystem.getSeedWord()}`,
              `⚡ ADHD 起点：${this.adhdSystem.getSnapshot()?.seedEmoji ?? '⚡'} ${this.adhdSystem.getSeedWord()}`
            ),
      body:
        mode === 'topic'
          ? pickL(
              this.locale,
              `Topic: "${topicTitle}" — Speak to strike & conquer the waves!`,
              `辩论议题：「${topicTitle}」 · 连续割草开箱论战！`
            )
          : pickL(
              this.locale,
              'Drift logically farther for bigger multipliers — abrupt jumps enrage the swarm!',
              '顺着逻辑往远处发散联想，越远分越高；生硬硬跳会激怒怪群！'
            ),
      accentHex: diffPreset.accentHex,
    });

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

  dismissStatusPreview(): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'WAVE_REST' ||
      this.intermissionSubStage !== 'STATUS_PREVIEW'
    ) {
      return;
    }
    this.audio?.unlock();
    this.statusPreviewTimer = 0;
    this.camera.setChestFocus(false);
    this.audio?.playZoomWhoosh(false);
    this.intermissionSubStage = 'REBUTTAL_PREP';
    this.pushSnapshotNow();
  }

  skipWaveRest(): void {
    if (this.destroyed || this.runDirector.phase !== 'WAVE_REST') {
      return;
    }
    this.audio?.unlock();
    if (this.intermissionSubStage === 'CHEST_APPROACH') {
      this.startChestCelebration();
      return;
    }
    if (this.intermissionSubStage === 'CHEST_CELEBRATE') {
      this.chestCelebrateTimer = 0;
      this.enterStatusPreviewAfterCelebrate();
      return;
    }
    if (this.intermissionSubStage === 'STATUS_PREVIEW') {
      this.dismissStatusPreview();
      return;
    }
    if (this.intermissionSubStage === 'REBUTTAL_PREP') {
      this.enterBlacksmithShop();
      return;
    }
    if (this.intermissionSubStage === 'BLACKSMITH_SHOP') {
      this.finishBlacksmithAndStartWave(false);
      return;
    }
    const res = this.runDirector.finishWaveRest();
    if (res.phaseChanged && res.startNextWave) {
      this.beginWaveCombat(this.runDirector.wave);
    }
  }

  buyBlacksmithOffer(slotIndex: number): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'WAVE_REST' ||
      this.intermissionSubStage !== 'BLACKSMITH_SHOP' ||
      !this.combat ||
      !this.player
    ) {
      return;
    }
    const res = this.equipmentSystem.buyOffer(
      slotIndex,
      this.combat.collectedCoins
    );
    if (!res.ok || !res.item) return;

    this.audio?.unlock();
    if (res.netCost > 0) {
      this.combat.spendCoins(res.netCost);
    }
    this.syncEquipmentBonuses();
    this.audio?.playShopBuy();
    this.lighting?.triggerGoldFlash(0.32);
    this.fx?.spawnSparks(
      this.player.x,
      this.player.y - 16,
      ['#FFD166', '#FFF8E7', '#9BE0D8'],
      18,
      1.25
    );
    const boughtGearName = pickL(
      this.locale,
      res.item.nameEn,
      res.item.nameZh
    );
    this.pushCombatFeed(
      {
        kind: 'loot',
        title: pickL(
          this.locale,
          `⚒ Equipped "${boughtGearName}"`,
          `⚒ 装备「${boughtGearName}」`
        ),
        body: pickL(
          this.locale,
          `Spent ${res.netCost}G · PWR ${res.item.gearPower}`,
          `消耗 ${res.netCost}G · 战力 ${res.item.gearPower}`
        ),
        accentHex: '#FFD166',
      },
      3800
    );

    const bsSnap = this.equipmentSystem.getSnapshot();
    if (bsSnap) {
      const effectiveRem = bsSnap.remainingSec + this.blacksmithBonusTimeSec;
      // Extend timer once to 3.0s if player bought with <2.5s left
      if (effectiveRem < 2.5 && !this.blacksmithExtendedOnce) {
        this.blacksmithExtendedOnce = true;
        this.blacksmithBonusTimeSec += Math.max(0, 3.0 - effectiveRem);
      }
      // If all 3 offers are sold, auto-launch combat after 0.8s!
      if (bsSnap.offers.length > 0 && bsSnap.offers.every((o) => o.sold)) {
        this.blacksmithAllSoldTimer = 0.8;
      }
    }

    this.pushSnapshotNow();
  }

  rerollBlacksmithOffers(): void {
    if (
      this.destroyed ||
      this.runDirector.phase !== 'WAVE_REST' ||
      this.intermissionSubStage !== 'BLACKSMITH_SHOP' ||
      !this.combat
    ) {
      return;
    }
    const res = this.equipmentSystem.rerollOffers({
      completedWave: Math.max(1, this.intermissionCompletedWave),
      difficulty: this.difficulty,
      biomeId: this.currentLayerConfig.biomeId,
      runCoins: this.combat.collectedCoins,
      locale: this.locale,
    });
    if (!res.ok) return;

    this.audio?.unlock();
    if (res.cost > 0) {
      this.combat.spendCoins(res.cost);
    }
    this.audio?.playShopBuy();
    this.pushSnapshotNow();
  }

  setAutoBuyEquipment(enabled: boolean): void {
    this.equipmentSystem.setAutoBuyEnabled(enabled);
    this.pushSnapshotNow();
  }

  debugTriggerChestRest(): void {
    if (this.destroyed || !this.ready || this.tutorial.isActive()) return;
    if (
      this.runDirector.phase !== 'COMBAT' &&
      this.runDirector.phase !== 'BOSS'
    ) {
      return;
    }
    this.audio?.unlock();
    const restRes = this.runDirector.completeCurrentWave();
    this.onEnterWaveRest(
      restRes.completedWave ?? this.runDirector.wave,
      restRes.nextWave ?? this.runDirector.wave + 1
    );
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
      pickL(this.locale, 'Debug Bonus', '调试加分')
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
    this.fx?.setLocale(locale);
    this.scoreSystem.setLocale(locale);
    this.equipmentSystem.setLocale(locale);
    this.adhdSystem.setLocale(locale);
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
    this.adhdSystem.setByokConfig(this.byokConfig);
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
      maxLayerName: getLayerName(this.currentLayerConfig, this.locale),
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
      adhdSeedWord: this.adhdSystem.isActive()
        ? this.adhdSystem.getSeedWord()
        : undefined,
      adhdChain: this.adhdSystem.isActive()
        ? this.adhdSystem.getChainLabels()
        : undefined,
      adhdMaxDrift: this.adhdSystem.isActive()
        ? this.adhdSystem.getMaxDrift()
        : undefined,
      adhdDomainsCount: this.adhdSystem.isActive()
        ? (this.adhdSystem.getSnapshot()?.domainsVisited.length ?? 1)
        : undefined,
      adhdRouteSummary: this.adhdSystem.isActive()
        ? this.adhdSystem.getRouteSummary()
        : undefined,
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

    const cleanQuote =
      quote?.trim() ||
      pickL(
        this.locale,
        "Hot dogs have a bun and a filling, so structurally they're basically tacos.",
        '甜豆花才是早餐的灵魂！'
      );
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
      difficulty: this.difficulty,
      mapId: this.mapId,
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
    this.clearActiveChest();

    this.aiQueue?.destroy();
    this.aiQueue = null;
    this.adhdSystem.destroy();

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
