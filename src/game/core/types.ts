import type { LocaleCode } from '@/locales/types';
import type {
  ByokConfig,
  VadDiagnostics,
  VoiceInputSource,
} from '@/voice/types';

export type HeroId = 'acorn_knight' | 'firefly_weaver' | 'feather_ranger';
export type DifficultyId = 'chill' | 'standard' | 'hyper';
export type CameraMotionMode = 'standard' | 'gentle' | 'off';
export type WeaponTier = 1 | 3 | 5;
export type WeaponRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type WeaponId =
  | 'knight_acorn_blade'
  | 'knight_amber_greatsword'
  | 'knight_thorn_chainsaw'
  | 'knight_thunder_claymore'
  | 'knight_dawn_prismblade'
  | 'knight_crimson_dragonblade'
  | 'mage_firefly_lantern'
  | 'mage_frost_grimoire'
  | 'mage_storm_scepter'
  | 'mage_void_astrolabe'
  | 'mage_aurora_prismstaff'
  | 'mage_genesis_codex'
  | 'ranger_leaf_bow'
  | 'ranger_gale_crossbow'
  | 'ranger_pinecone_cannon'
  | 'ranger_rail_goldbow'
  | 'ranger_moon_boomerang'
  | 'ranger_skyfall_divinebow';
export type MonsterId =
  | 'parrot'
  | 'mushroom_goblin'
  | 'mole_nitpicker'
  | 'root_golem'
  | 'squirrel'
  | 'thorn_beetle'
  | 'vine_bat'
  | 'scarecrow'
  | 'pollen_wisp'
  | 'chameleon_sophist'
  | 'hornet_heckler'
  | 'cloud_crow'
  | 'owl_king'
  // V1.3 Biome-exclusive additions (Thorn Hive, Spore Cavern, Cloudtop Aerie)
  | 'sting_wasp'
  | 'thorn_spider'
  | 'acid_grub'
  | 'brood_mantis'
  | 'hive_queen'
  | 'glow_mycelium'
  | 'spore_effigy'
  | 'mycelium_matriarch'
  | 'gale_falcon'
  | 'sky_griffin'
  | 'storm_owl_guard'
  // V1.3 Biome gilded treasure monsters
  | 'golden_scarab'
  | 'golden_truffle'
  | 'golden_parrot';

export type MonsterSpawnStyle = 'edge' | 'burrow' | 'bloom' | 'drop';

export type MonsterAttackPattern =
  | 'melee'
  | 'aimed_bolt'
  | 'fan_spread'
  | 'mortar_zone'
  | 'dash_lane'
  | 'ring_burst'
  | 'lock_beam'
  | 'treasure_flee';

export type BiomeId = 'thorn_hive' | 'spore_cavern' | 'cloudtop_aerie';

export type GearSlot = 'armor' | 'boots' | 'ring' | 'amulet';
export type GearRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface GearAffix {
  readonly id:
    | 'graze_counter'
    | 'graze_heal'
    | 'crit_chain'
    | 'thorns_wave'
    | 'speech_shield_bonus'
    | 'fever_extend'
    | 'wave_shield'
    | 'magnet_boost'
    | 'break_dmg_bonus'
    | 'invuln_extend';
  readonly labelZh: string;
  readonly labelEn?: string;
  readonly value: number;
}

export interface GearStats {
  armor?: number;
  maxHpBonus?: number;
  moveSpeedPct?: number; // e.g. 0.18 = +18%
  dodgeAgilityPct?: number;
  atkPct?: number;
  fireRatePct?: number;
  critChance?: number; // 0..0.35
  critDmg?: number; // +0.15..0.55
  killHealAmount?: number; // heals every 10 kills (4s ICD)
  coinBonusPct?: number;
}

export interface GearItem {
  id: string;
  slot: GearSlot;
  rarity: GearRarity;
  itemLevel: number;
  nameZh: string;
  nameEn: string;
  iconPath: string;
  stats: GearStats;
  affix?: GearAffix;
  gearPower: number;
  price: number;
  biomeFlavor?: BiomeId;
}

export interface BlacksmithOffer {
  slotIndex: number;
  item: GearItem;
  sold: boolean;
  tradeInRefund: number;
  netPrice: number;
  powerDelta: number;
  statDiffs: Array<{ label: string; deltaText: string; positive: boolean }>;
  discounted?: boolean;
}

export interface BlacksmithShopSnapshot {
  offers: BlacksmithOffer[];
  remainingSec: number;
  totalSec: number;
  rerollCost: number;
  rerollUsed: boolean;
  autoBuyEnabled: boolean;
  lastAutoBoughtName?: string | null;
}

export interface EquipmentBonuses {
  armor: number;
  damageReduction: number; // armor / (armor + 40), capped 0.55
  maxHpBonus: number;
  moveSpeedPct: number;
  dodgeAgilityPct: number;
  atkPct: number;
  fireRatePct: number;
  critChance: number;
  critDmg: number;
  killHealAmount: number;
  coinBonusPct: number;
  grazeCounterDamage: number;
  grazeHealAmount: number;
  critChainChance: number;
  thornsWaveDamage: number;
  speechShieldBonus: number;
  feverExtendSec: number;
  waveStartShield: number;
  magnetRadiusPct: number;
  breakDmgBonus: number;
  invulnBonusSec: number;
}

export interface ScoreBurstEvent {
  id: string;
  delta: number;
  tier: 1 | 2 | 3;
  tag: string;
  accentHex: string;
  createdAtMs: number;
}

export interface FeverSnapshot {
  charge: number; // 0..1
  active: boolean;
  remainingSec: number;
  totalSec: number;
}

export interface EnemyProjectileReadonly {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly radius: number;
  readonly damage: number;
  readonly age: number;
  readonly maxAge: number;
  readonly grazed: boolean;
  readonly splitAtAge?: number;
}

export interface GroundHazardReadonly {
  readonly id: string;
  readonly shape: 'circle' | 'capsule';
  readonly x1: number;
  readonly y1: number;
  readonly x2?: number;
  readonly y2?: number;
  readonly radius: number;
  readonly phase: 'telegraph' | 'active';
  readonly timeLeft: number;
  readonly totalDuration: number;
  readonly damage: number;
}

export interface PickupReadonly {
  readonly x: number;
  readonly y: number;
  readonly kind: 'coin' | 'dew';
}
export type FocusState =
  | 'NORMAL'
  | 'FOCUS_PAUSED'
  | 'FOCUS_CHARGING'
  | 'PASSIVE_READ_SLOW';
export type WowType = 'ANALOGY' | 'REBUTTAL' | 'HUMOR' | 'INSIGHT' | 'STORY';
export type UltimateCardKind = 'meteor' | 'storm' | 'frost';
export type GameMode = 'topic' | 'free';
export type AppViewStage = 'lobby' | 'tutorial' | 'run' | 'summary';
export type FreeDurationOption = 180 | 300 | 480 | 0; // 3m, 5m, 8m, 0=unlimited
export type RunPhase =
  | 'RUN_INTRO'
  | 'LAYER_INTRO'
  | 'COMBAT'
  | 'BOSS'
  | 'WAVE_REST'
  | 'STAGE_CLEAR'
  | 'PORTRAIT_TRANSITION'
  | 'SHOP_OPEN'
  | 'TIME_UP'
  | 'PAUSED'
  | 'VICTORY'
  | 'DEATH';

export type WaveRestSubStage =
  | 'CHEST_APPROACH'
  | 'CHEST_CELEBRATE'
  | 'STATUS_PREVIEW'
  | 'REBUTTAL_PREP'
  | 'BLACKSMITH_SHOP';

export interface ChestLootItem {
  id: string;
  kind: 'weapon' | 'weapon_refine' | 'upgrade' | 'card';
  rarity: WeaponRarity;
  nameZh: string;
  nameEn: string;
  tagZh: string;
  tagEn: string;
  descZh: string;
  descEn: string;
  iconPath: string;
  accentHex: string;
  weaponId?: WeaponId;
  upgradeId?: UpgradeId;
  cardKind?: UltimateCardKind;
}

export interface HeroStatusSnapshot {
  heroId: HeroId;
  heroLevel: number;
  hp: number;
  maxHp: number;
  healedHp: number;
  maxHpGained?: number;
  effectiveAtk: number;
  critChancePct: number;
  cadenceMult: number;
  speechShieldPct: number;
  armorPct?: number;
  moveSpeedPct?: number;
  weaponId: WeaponId;
  weaponRefine: number;
  powerRating: number;
  ownedUpgrades: Partial<Record<UpgradeId, number>>;
  equippedGear?: Partial<Record<GearSlot, GearItem>>;
}

export interface WaveRebuttalSnapshot {
  wave: number;
  speakerName: string;
  rebuttalText: string;
  counterKeywords: string[];
  playerQuoteRef?: string;
  isBossWave: boolean;
  source: 'llm' | 'fallback';
}

export interface WaveIntermissionSnapshot {
  subStage: WaveRestSubStage;
  completedWave: number;
  nextWave: number;
  totalRestSec: number;
  remainingRestSec: number;
  statusPreviewRemainingSec: number;
  loot: ChestLootItem[];
  heroStatus: HeroStatusSnapshot | null;
  rebuttal: WaveRebuttalSnapshot | null;
  rebuttalLoading: boolean;
  blacksmith: BlacksmithShopSnapshot | null;
  canSkipToNextWave: boolean;
}

export type CombatFeedKind =
  | 'utterance'
  | 'ai_bonus'
  | 'wow'
  | 'rebuttal'
  | 'loot'
  | 'card'
  | 'system';

export interface CombatFeedItem {
  id: string;
  kind: CombatFeedKind;
  title: string;
  body: string;
  badge?: string;
  accentHex: string;
  keywords?: string[];
  points?: number;
  card?: UltimateCard;
  timestampSec: number;
  /** Wall-clock ms when this ephemeral floating item expires and vanishes */
  expiresAtMs: number;
}

export type UpgradeId =
  | 'breathless_chant'
  | 'echo_ricochet'
  | 'long_winded'
  | 'quote_collector'
  | 'booming_voice'
  | 'pearls_of_wisdom'
  | 'speech_shield_plus'
  | 'inspiration_spring'
  | 'break_master'
  | 'coin_magnet'
  | 'crit_master';

export type ShopItemKind =
  | 'weapon'
  | 'weapon_refine'
  | 'upgrade'
  | 'card'
  | 'heal';

export interface ShopSlotSnapshot {
  slotIndex: number;
  id: string;
  kind: ShopItemKind;
  rarity: WeaponRarity;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  tagZh: string;
  tagEn: string;
  iconPath: string;
  accentHex: string;
  price: number;
  originalPrice: number;
  sold: boolean;
  weaponId?: WeaponId;
  upgradeId?: UpgradeId;
  cardKind?: UltimateCardKind;
  healRatio?: number;
  currentStacks?: number;
  maxStacks?: number;
}

export interface ShopLevelUpBanner {
  fromLevel: number;
  toLevel: number;
  atkPctGain: number;
  maxHpGain: number;
  healedHp: number;
}

export interface ShopStateSnapshot {
  open: boolean;
  visitNumber: number;
  rerollCost: number;
  honeLevelCost: number;
  levelUpBanner: ShopLevelUpBanner | null;
  slots: ShopSlotSnapshot[];
}

export interface ScoreBonusPopupSnapshot {
  id: number;
  points: number;
  tag: string;
  quality: number;
}

export interface PortraitTransitionSnapshot {
  heroId: HeroId;
  fromFloor: number;
  toFloor: number;
  nextLayerId: string;
  nextLayerName: string;
  themeHex: string;
  quoteIndex: number;
  elapsedSec: number;
  durationSec: number;
  canSkip: boolean;
  score: number;
  heroLevel: number;
}

export interface UpgradeDef {
  readonly id: UpgradeId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly descZh: string;
  readonly descEn: string;
  readonly maxStacks: number;
  readonly accentHex: string;
  readonly iconPath: string;
  readonly voiceAliasesZh: readonly string[];
  readonly voiceAliasesEn: readonly string[];
}

export interface UpgradeChoiceSnapshot {
  id: UpgradeId;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  currentStacks: number;
  maxStacks: number;
  accentHex: string;
  iconPath: string;
}

export interface BossSnapshot {
  name: string;
  isGuardian: boolean;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: number;
  totalPhases: number;
  questionText: string | null;
  questionKeywordHint: string | null;
  stunned: boolean;
}

export interface TutorialStepSnapshot {
  step: number; // 1..6
  totalSteps: number; // 6
  titleZh: string;
  titleEn: string;
  promptZh: string;
  promptEn: string;
  progressText: string;
  highlightKeyword: string | null;
  completed: boolean;
}

export interface WowHighlightItem {
  id: string;
  wowType: WowType;
  quoteSnippet: string;
  fullText: string;
  score: number;
}

export interface RunResultPayload {
  id: string;
  finishedAt: string;
  mode: GameMode;
  locale: LocaleCode;
  heroId: HeroId;
  weaponLevel: number;
  topicId: string;
  topicTitle: string;
  victory: boolean;
  settledEarly: boolean;
  maxFloor: number;
  maxLayerId: string;
  maxLayerName: string;
  altitudeMeters: number;
  durationSec: number;
  kills: number;
  defenseBreaks: number;
  wowCount: number;
  coinsEarned: number;
  /** V1.1 real-time weighted score breakdown */
  realtimeScore?: number;
  combatScore?: number;
  fluencyScore?: number;
  aiContentScore?: number;
  avgContentQuality?: number;
  validUtteranceCount?: number;
  waveReached?: number;
  heroLevel?: number;
  finalWeaponId?: WeaponId;
  weaponRefine?: number;
  maxSingleUtteranceBullets: number;
  avgNoveltyRatio: number;
  ownedUpgrades: Partial<Record<UpgradeId, number>>;
  wowHighlights: WowHighlightItem[];
  utterances: Array<{ id: string; text: string }>;
  /** ADHD Mind-Drift Mode summary fields */
  adhdSeedWord?: string;
  adhdChain?: string[];
  adhdMaxDrift?: number;
  adhdDomainsCount?: number;
  adhdRouteSummary?: string;
}

export interface SummaryApiResponse {
  grade: 'S' | 'A' | 'B' | 'C';
  comment: string;
  highlightIds: string[];
  contentValuationScore: number;
  dimensions?: {
    density: number;
    depth: number;
    coherence: number;
    wit: number;
  };
  bonusReason: string;
  settlementBonusPoints: number;
}

export interface AdhdNodeItem {
  id: string;
  label: string;
  domain: string;
  driftFromSeed: number;
  logicScore: number;
  points: number;
  isComeback?: boolean;
}

export interface AdhdStateSnapshot {
  seedWord: string;
  seedEmoji: string;
  currentNode: string;
  chain: AdhdNodeItem[];
  domainsVisited: string[];
  currentDrift: number;
  maxDrift: number;
  streak: number;
  logicBreaks: number;
  comebacks: number;
  pendingRejectedTarget: string | null;
  rageRemainingSec: number;
  judgeInFlight: boolean;
  lastSource: 'llm' | 'fallback' | 'idle';
}

export interface RunStartOptions {
  mode: GameMode;
  topicId?: string;
  customTopicTitle?: string;
  freeDurationSec?: FreeDurationOption;
  adhdSeedWord?: string;
  adhdSeedEmoji?: string;
  heroId?: HeroId;
  difficulty?: DifficultyId;
  mapId?: string;
  weaponTier?: WeaponTier;
  weaponLevel?: number; // 1..5 legacy field (V1.2 always starts at 1 in fair runs)
  locale?: LocaleCode;
  startFloor?: number;
  isTutorial?: boolean;
}

export type BubbleKind =
  | 'rebuttal'
  | 'parrot_repeat'
  | 'strawman'
  | 'topic_argument'
  | 'boss_question';

export interface MonsterBubble {
  id: string;
  monsterId: string;
  kind: BubbleKind;
  text: string;
  counterKeywords: string[];
  stubborn: boolean;
  tone?: 'sassy' | 'curious' | 'logic';
}

export interface UltimateCard {
  id: string;
  kind: UltimateCardKind;
  wowType: WowType;
  name: string;
  badge: string;
  quoteSnippet: string;
  iconPath: string;
  legendary: boolean;
  createdAtSec: number;
}

export interface ActiveBuffsSnapshot {
  overloadRemainingSec: number;
  speechlessRemainingSec: number;
  stormRemainingSec: number;
  frostRemainingSec: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface DensityResult {
  cleanText: string;
  contentUnits: string[];
  noveltyRatio: number;
  bulletCount: number;
  bulletDamageMult: number;
  isValid: boolean;
  isCrit: boolean;
}

export interface HeroConfig {
  readonly id: HeroId;
  readonly name: string;
  readonly nameEn: string;
  readonly title: string;
  readonly maxHp: number;
  readonly baseAtk: number;
  readonly moveSpeed: number;
  readonly voiceBoltRateCap: number;
  readonly accentHex: string;
  readonly weaponOffset: readonly [number, number];
  readonly passiveName: string;
  readonly passiveDesc: string;
  readonly weaponTextures: Readonly<Record<WeaponTier, string>>;
  readonly weaponNames: Readonly<Record<WeaponTier, string>>;
}

export interface MonsterConfig {
  readonly id: MonsterId;
  readonly name: string;
  readonly nameEn: string;
  readonly size: number;
  readonly maxHp: number;
  readonly moveSpeed: number;
  readonly contactDamage: number;
  readonly attackRange: number;
  readonly telegraphSec: number;
  readonly strikeSec: number;
  readonly cooldownSec: number;
  readonly coins: number;
  readonly isElite?: boolean;
  readonly isBoss?: boolean;
  readonly isTreasure?: boolean;
  readonly spawnStyle?: MonsterSpawnStyle;
  readonly attackPattern?: MonsterAttackPattern;
  readonly projectileSpeed?: number;
  readonly projectileDamage?: number;
  readonly projectileTexture?: string;
  readonly sparkColors: readonly [string, string];
}

export interface LightPointConfig {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly colorHex: string;
  readonly alpha: number;
}

export interface BiomeWaveRoster {
  readonly early: readonly MonsterId[];
  readonly mid: readonly MonsterId[];
  readonly late: readonly MonsterId[];
  readonly elites: readonly [MonsterId, MonsterId];
  readonly bossKind: MonsterId;
  readonly bossSummonKind: MonsterId;
  readonly treasureKind: MonsterId;
}

export interface LayerConfig {
  readonly id: string;
  readonly name: string;
  readonly bgTextureKey: string;
  readonly overlayHex: string;
  readonly overlayAlpha: number;
  readonly walkPolygon: readonly Vec2[];
  readonly spawnPoints: readonly Vec2[];
  readonly lightPoints: readonly LightPointConfig[];
  readonly ambientParticles:
    | 'leaves_fireflies'
    | 'spores'
    | 'bark_fireflies'
    | 'wind_clouds'
    | 'stars';
  readonly monsterWeights: Readonly<Partial<Record<MonsterId, number>>>;
  /** V1.3 biome-exclusive monster roster & subtle ecology trait */
  readonly biomeId?: BiomeId;
  readonly biomeRoster?: BiomeWaveRoster;
  readonly biomeCoinMult?: number;
  readonly biomeCritBonus?: number;
  readonly biomeMoveSpeedMult?: number;
  readonly biomeEnemySpeedMult?: number;
  /** V1.1 Topic mode floor-specific elite species */
  readonly topicEliteKind?: MonsterId;
  /** Optional cloud-mist mode (L4+): speaking disperses mist */
  readonly isCloudMist?: boolean;
}

export interface LastUtteranceTelemetry {
  rawText: string;
  cleanText: string;
  contentUnitsCount: number;
  noveltyRatio: number;
  bulletCount: number;
  isValid: boolean;
  isCrit: boolean;
  isWow: boolean;
  isCharged?: boolean;
  chargeSec?: number;
  sttLatencyMs?: number;
  source?: 'stt' | 'mock' | 'webspeech';
  convertedWords: string[];
}

export interface PlaytestUtteranceLog {
  timestampSec: number;
  rawText: string;
  cleanText: string;
  contentUnitsCount: number;
  noveltyRatio: number;
  bulletCount: number;
  isValid: boolean;
  isCrit: boolean;
  isCharged: boolean;
  chargeSec: number;
  sttLatencyMs: number;
  source: 'stt' | 'mock' | 'webspeech';
}

export interface PlaytestReport {
  exportedAt: string;
  heroId: HeroId;
  weaponTier: WeaponTier;
  locale: LocaleCode;
  voiceInputSource: VoiceInputSource;
  durationSec: number;
  kills: number;
  coins: number;
  estimatedVineEnergyTotal: number;
  estimatedVineEnergyPerMin: number;
  validUtterances: number;
  fillerUtterances: number;
  avgValidBullets: number;
  avgFillerBullets: number;
  sttLatencyP50Ms: number | null;
  sttLatencyP90Ms: number | null;
  avgFps: number;
  utterances: PlaytestUtteranceLog[];
}

export interface TelemetrySnapshot {
  fps: number;
  frameTimeMs: number;
  effectiveDtMs: number;
  monsterCount: number;
  projectileCount: number;
  particleCount: number;
  coinCount: number;
  timeScale: number;
  lightRadius: number;
  rendererInfo?: string;
  vad: VadDiagnostics;
  estimatedVineEnergyPerMin: number;
  aiInFlight: boolean;
  aiSource: 'llm' | 'fallback' | 'idle';
  activeBubblesCount: number;
  wowCooldownRemainingSec: number;
  lastUtterance: LastUtteranceTelemetry | null;
}

export interface EngineSnapshot {
  ready: boolean;
  heroId: HeroId;
  weaponId: WeaponId;
  weaponRefine: number;
  weaponTier: WeaponTier;
  weaponLevel: number;
  locale: LocaleCode;
  hp: number;
  maxHp: number;
  coins: number;
  kills: number;
  defenseBreaks: number;
  wowCount: number;
  rangerCombo: number;
  speaking: boolean;
  speechShieldActive: boolean;
  voiceLevel: number;
  voiceInputSource: VoiceInputSource;
  micActive: boolean;
  micErrorCode: string | null;
  sttNotice: string | null;
  focusState: FocusState;
  inspirationSec: number;
  maxInspirationSec: number;
  chargeUnlocked: boolean;
  chargeElapsedSec: number;
  maxChargeSec: number;
  activeSpark: string | null;
  bgmMuted: boolean;
  cards: UltimateCard[];
  autoCastCards: boolean;
  activeBuffs: ActiveBuffsSnapshot;
  activeBubbleHintKeyword: string | null;
  activeBubbleHintText: string | null;
  /** V1.1 / V1.2: Dual-mode wave progression, single-arena map, difficulty, intermission chest & right-side combat feed */
  mode: GameMode;
  difficulty: DifficultyId;
  mapId: string;
  topicId: string;
  topicTitle: string;
  runPhase: RunPhase;
  floor: number;
  layerId: string;
  layerName: string;
  layerIntroTitle: string | null;
  heroLevel: number;
  score: number;
  combatScore: number;
  fluencyScore: number;
  aiContentScore: number;
  speechCombo: number;
  comboMult: number;
  avgContentQuality: number;
  recentBonusPopup: ScoreBonusPopupSnapshot | null;
  lastScoreBurst: ScoreBurstEvent | null;
  fever: FeverSnapshot;
  equippedGear: Partial<Record<GearSlot, GearItem>>;
  lowHpDesperation: boolean;
  wave: number;
  totalWaves: number | null; // 9 (3 rounds) for Topic mode, null for Endless
  waveMonstersRemaining: number;
  waveMonstersTotal: number;
  waveTimeRemainingSec: number;
  wavesUntilRest: number;
  threatLevel: number;
  nextSupplyScore: number;
  supplyProgress: number; // 0..1 wave clear progress
  targetFloorScore: number;
  floorStartScore: number;
  elitesRemaining: number;
  elitesTotal: number;
  elitesShaken: boolean;
  portraitTransition: PortraitTransitionSnapshot | null;
  intermission: WaveIntermissionSnapshot | null;
  activeWaveRebuttal: WaveRebuttalSnapshot | null;
  adhd: AdhdStateSnapshot | null;
  combatFeed: CombatFeedItem[];
  freeDurationSec: FreeDurationOption;
  remainingTimeSec: number | null; // null = unlimited
  isFinalCountdown: boolean;
  upgradeChoices: UpgradeChoiceSnapshot[];
  shop: ShopStateSnapshot | null;
  ownedUpgrades: Partial<Record<UpgradeId, number>>;
  boss: BossSnapshot | null;
  tutorial: TutorialStepSnapshot | null;
  dead: boolean;
  elapsedSec: number;
  lastSubtitle: string;
  wowBannerText: string | null;
  wowBannerType: string | null;
  debugPolygon: boolean;
  grayscale: boolean;
  telemetry: TelemetrySnapshot;
}

/** Public control handle exposed by GameEngine to React UI components */
export interface GameEngineHandle {
  setHero(heroId: HeroId): void;
  setWeaponId(weaponId: WeaponId): void;
  setWeaponTier(tier: WeaponTier): void;
  setLocale(locale: LocaleCode): void;
  setMockLatency(ms: number): void;
  setSimulatedVoiceHold(holding: boolean): void;
  setVoiceInputSource(source: VoiceInputSource): Promise<boolean>;
  setByokConfig(config: Partial<ByokConfig>): void;
  setSpaceFocusHold(holding: boolean): void;
  setChargeUnlocked(unlocked: boolean): void;
  setBgmMuted(muted: boolean): void;
  setVolumes(bgmVolume: number, sfxVolume: number): void;
  setCameraMotion(mode: CameraMotionMode): void;
  setAutoCastCards(enabled: boolean): void;
  castCardSlot(index: number): void;
  dismissSttNotice(): void;
  exportPlaytestReport(): PlaytestReport;
  getRunResultPayload(): RunResultPayload;
  /** Stage 4-5 run, tutorial & climbing controls */
  startNewRun(opts: RunStartOptions): void;
  startTutorial(opts?: { heroId?: HeroId; weaponLevel?: number; locale?: LocaleCode }): void;
  skipTutorial(): void;
  pickUpgrade(index: number): void;
  buyShopSlot(index: number): void;
  rerollShop(): void;
  buyShopLevelUp(): void;
  closeShop(): void;
  chooseTimeUpAction(action: 'settle' | 'extend_2m' | 'unlimited'): void;
  togglePause(): void;
  settleRunNow(): void;
  skipPortraitTransition(): void;
  dismissStatusPreview(): void;
  skipWaveRest(): void;
  buyBlacksmithOffer(slotIndex: number): void;
  rerollBlacksmithOffers(): void;
  setAutoBuyEquipment(enabled: boolean): void;
  debugTriggerChestRest(): void;
  debugJumpFloor(floor: number): void;
  debugAddScore(points?: number): void;
  debugGrantCoins(amount?: number): void;
  debugOpenShop(): void;
  submitMockText(
    text: string,
    opts?: {
      convertedWords?: string[];
      isWow?: boolean;
      wowType?: WowType;
      wowQuote?: string;
      isCharged?: boolean;
      chargeSec?: number;
    }
  ): void;
  triggerWowDemo(quote?: string, wowType?: WowType): void;
  spawnRebuttalSquirrel(): void;
  spawnStressWave(count?: number): void;
  spawnEliteScarecrow(): void;
  toggleDebugPolygon(): void;
  resetSession(): void;
  destroy(): void;
}

export type LeaderboardStorageMode = 'postgres' | 'local';

export interface LeaderboardHighlight {
  text: string;
  wowType?: WowType;
}

export interface LeaderboardChallengeTarget {
  mode: GameMode;
  boardKey: string;
  topicId?: string;
  topicTitle?: string;
  adhdSeedWord?: string;
  adhdSeedEmoji?: string;
  targetScore?: number;
  targetPlayerName?: string;
  sourceEntryId?: string;
}

export interface LeaderboardEntry {
  id: string; // runId (UUID)
  boardKey: string; // 'endless' | 'topic:sweet_vs_salty_tofu' | ...
  guestId: string; // persisted client guest UUID (for V1.2 auth claim)
  userId: string | null; // V1.1 always null; V1.2 auth user id
  playerName: string; // display nickname (default '林间旅人')
  heroId: HeroId;
  finalWeaponId: string;
  heroLevel: number;
  finalScore: number;
  realtimeScore: number;
  settlementBonus: number;
  grade: 'S' | 'A' | 'B' | 'C';
  kills: number;
  maxFloor: number; // endless records waveReached; topic records floor 1..4
  durationSec: number;
  topQuote: string; // best quote (<=36 chars)
  /** V1.4 compact detail fields (persisted in Postgres `metadata` JSONB, hard-capped <1.2KB/row) */
  highlights?: LeaderboardHighlight[]; // <= 3 items, each text <= 36 chars
  adhdRoute?: string[]; // ADHD mode only: <= 10 nodes
  aiComment?: string; // <= 50 chars
  topicTitle?: string; // Topic mode only: <= 28 chars
  seedWord?: string; // ADHD mode only: <= 24 chars & <= 48 UTF-8 bytes
  adhdMaxDrift?: number; // ADHD mode only: int 0..100
  adhdDomainsCount?: number; // ADHD mode only: int 0..50
  createdAt: string;
}
