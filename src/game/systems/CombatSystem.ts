import { Sprite, type Container } from 'pixi.js';
import { computeHeroLevelStats } from '@/config/progression';
import { getWeaponDef, getWeaponRefineDamageMult } from '@/config/weapons';
import { analyzeUtterance, NoveltyHistory } from '@/combat-math/density';
import {
  buildParrotStutter,
  matchesCounterKeywords,
} from '@/combat-math/keywordMatch';
import type { AssetLoader } from '@/game/core/AssetLoader';
import type { AudioSynth } from '@/game/core/AudioSynth';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameEventBus } from '@/game/core/events';
import type {
  BubbleKind,
  DensityResult,
  GameMode,
  MonsterBubble,
  UltimateCard,
  WeaponTier,
  WowHighlightItem,
} from '@/game/core/types';
import type { BossDiveLane, Monster } from '@/game/entities/Monster';
import type { Player } from '@/game/entities/Player';
import { Coin } from '@/game/entities/Coin';
import { VoiceBolt } from '@/game/entities/VoiceBolt';
import { WordBullet } from '@/game/entities/WordBullet';
import type { BubbleLayer } from '@/game/systems/BubbleLayer';
import type { FxSystem } from '@/game/systems/FxSystem';
import type { LightingSystem } from '@/game/systems/LightingSystem';
import type { ScoreSystem } from '@/game/systems/ScoreSystem';
import type { TargetingSystem } from '@/game/systems/TargetingSystem';
import type { Telemetry } from '@/game/systems/Telemetry';
import type { UpgradeSystem } from '@/game/systems/UpgradeSystem';
import type { WowSystem } from '@/game/systems/WowSystem';
import { getLocaleConfig } from '@/locales';
import type { LocaleCode } from '@/locales/types';
import type { UtteranceResult } from '@/voice/types';

interface QueuedWordShot {
  delay: number;
  targetMonsterId?: string;
  fallbackX: number;
  fallbackY: number;
  damage: number;
  impactWord: string;
  isCrit: boolean;
  isGolden: boolean;
}

interface EnemyPollenProjectile {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  age: number;
  maxAge: number;
}

export interface CombatCallbacks {
  onRequestHitStop: (sec: number) => void;
  onRequestShake: (power: number, durationSec: number) => void;
  onHeroDied: () => void;
  onWowStrike: (quote: string, wowType: string) => void;
  onDefenseBreak?: (info: {
    monsterId: string;
    channel: 'keyword' | 'ai';
    bubbleText: string;
  }) => void;
  onRefillInspiration?: () => void;
  onUtteranceProcessed?: (info: {
    density: DensityResult;
    utterance: UtteranceResult;
    instantLangScore: number;
  }) => void;
  onBossShieldDeployed?: (
    boss: Monster,
    phase: number,
    question: { line: string; counterKeywords: string[] }
  ) => void;
  onBossDefeated?: (boss: Monster) => void;
  onTopicEliteDefeated?: (monster: Monster) => void;
  getStageScoreMult?: () => number;
  onMonsterKilled?: (monster: Monster, scoreGained: number) => void;
  onWordBulletHit?: () => void;
}

const MAX_UTTERANCE_LOG_SHORT = 40;
const MAX_WOW_HIGHLIGHTS = 20;

/**
 * Clamps Blacksmith weapon level into the valid 1..5 range (pure TS helper).
 */
export function clampWeaponLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(5, Math.round(level)));
}

/**
 * Maps Blacksmith weapon level (1..5) to visual weapon tier sprite (1 / 3 / 5).
 */
export function weaponTierFromLevel(level: number): WeaponTier {
  const lv = clampWeaponLevel(level);
  if (lv >= 5) return 5;
  if (lv >= 3) return 3;
  return 1;
}

/**
 * Exact v3 §4.9 Blacksmith attack multiplier: 1.12^(lv - 1).
 */
export function weaponAtkMultFromLevel(level: number): number {
  return Math.pow(1.12, clampWeaponLevel(level) - 1);
}

/**
 * Splits or pairs content units cleanly into crisp display words for CR-010
 * impact popups above struck monsters.
 */
function buildImpactWordsList(
  convertedWords: string[] | undefined,
  contentUnits: string[],
  bulletCount: number,
  locale: LocaleCode
): string[] {
  if (convertedWords && convertedWords.length > 0) {
    const cleaned = convertedWords
      .map((w) => w.trim())
      .filter((w) => w.length > 0);
    if (cleaned.length > 0) return cleaned;
  }

  if (contentUnits.length === 0) return [];

  // For zh-CN single-char tokens, group into crisp 2-char phrases if more units than bullets
  if (locale === 'zh-CN' && contentUnits.length > bulletCount) {
    const grouped: string[] = [];
    for (let i = 0; i < contentUnits.length; i += 2) {
      const a = contentUnits[i] ?? '';
      const b = contentUnits[i + 1] ?? '';
      // Only merge two single CJK characters
      if (a.length === 1 && b.length === 1) {
        grouped.push(a + b);
      } else {
        grouped.push(a);
        if (b) grouped.push(b);
      }
    }
    return grouped;
  }

  return contentUnits;
}

export class CombatSystem {
  private readonly assets: AssetLoader;
  private readonly entityLayer: Container;
  private readonly fxLayer: Container;
  private readonly player: Player;
  private readonly targeting: TargetingSystem;
  private readonly fx: FxSystem;
  private readonly bubbleLayer: BubbleLayer;
  private readonly wowSystem: WowSystem;
  private readonly upgradeSystem: UpgradeSystem;
  private readonly scoreSystem: ScoreSystem;
  private readonly lighting: LightingSystem;
  private readonly audio: AudioSynth;
  private readonly telemetry: Telemetry;
  private readonly bus: GameEventBus;
  private readonly callbacks: CombatCallbacks;

  private readonly noveltyHistory = new NoveltyHistory();
  private readonly ricochetBullets = new WeakSet<WordBullet>();
  private locale: LocaleCode;
  private mode: GameMode = 'free';
  private weaponLevel = 1;

  readonly voiceBolts: VoiceBolt[] = [];
  readonly wordBullets: WordBullet[] = [];
  readonly coins: Coin[] = [];
  private readonly enemyProjectiles: EnemyPollenProjectile[] = [];
  private readonly pendingVolley: QueuedWordShot[] = [];

  kills = 0;
  collectedCoins = 0;
  defenseBreaks = 0;
  rangerCombo = 0;
  estimatedVineEnergyTotal = 0;

  // Stage 6 run summary analytics
  private maxSingleUtteranceBullets = 0;
  private validUtteranceCount = 0;
  private noveltySum = 0;
  private readonly wowHighlights: WowHighlightItem[] = [];
  private readonly utteranceLogShort: Array<{ id: string; text: string }> = [];

  private voiceBoltCooldown = 0;
  private swingParity = 1;
  private bubbleUid = 0;
  private stormDamageTimer = 0;

  constructor(opts: {
    assets: AssetLoader;
    entityLayer: Container;
    fxLayer: Container;
    player: Player;
    targeting: TargetingSystem;
    fx: FxSystem;
    bubbleLayer: BubbleLayer;
    wowSystem: WowSystem;
    upgradeSystem: UpgradeSystem;
    scoreSystem: ScoreSystem;
    lighting: LightingSystem;
    audio: AudioSynth;
    telemetry: Telemetry;
    bus: GameEventBus;
    locale: LocaleCode;
    callbacks: CombatCallbacks;
  }) {
    this.assets = opts.assets;
    this.entityLayer = opts.entityLayer;
    this.fxLayer = opts.fxLayer;
    this.player = opts.player;
    this.targeting = opts.targeting;
    this.fx = opts.fx;
    this.bubbleLayer = opts.bubbleLayer;
    this.wowSystem = opts.wowSystem;
    this.upgradeSystem = opts.upgradeSystem;
    this.scoreSystem = opts.scoreSystem;
    this.lighting = opts.lighting;
    this.audio = opts.audio;
    this.telemetry = opts.telemetry;
    this.bus = opts.bus;
    this.locale = opts.locale;
    this.callbacks = opts.callbacks;
  }

  setLocale(locale: LocaleCode): void {
    this.locale = locale;
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
  }

  setWeaponLevel(level: number): void {
    this.weaponLevel = clampWeaponLevel(level);
  }

  getWeaponLevel(): number {
    return this.weaponLevel;
  }

  getWeaponAtkMultiplier(): number {
    const blacksmithMult = weaponAtkMultFromLevel(this.weaponLevel);
    const weaponDef = getWeaponDef(this.player.weaponId);
    const refineMult = getWeaponRefineDamageMult(this.player.weaponRefine);
    return blacksmithMult * weaponDef.damageMult * refineMult;
  }

  private getEffectiveHeroStats() {
    const lvStats = computeHeroLevelStats(
      this.player.heroLevel,
      this.player.config.baseAtk,
      this.player.config.maxHp
    );
    const weaponMult = this.getWeaponAtkMultiplier();
    return {
      effectiveAtk: lvStats.effectiveBaseAtk * weaponMult,
      attackCadenceMult: lvStats.attackCadenceMult,
      critChanceBonus: lvStats.critChanceBonus,
    };
  }

  spendCoins(amount: number): boolean {
    const safe = Math.max(0, Math.round(amount));
    if (safe > this.collectedCoins) return false;
    this.collectedCoins -= safe;
    return true;
  }

  clearEnemyProjectiles(): void {
    for (const p of this.enemyProjectiles) {
      p.sprite.destroy();
    }
    this.enemyProjectiles.length = 0;
  }

  private spawnEnemyPollenOrb(opts: {
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    speed: number;
    damage: number;
  }): void {
    const dx = opts.targetX - opts.startX;
    const dy = opts.targetY - opts.startY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const sp = new Sprite(this.assets.get('fx/proj_pollen'));
    sp.anchor.set(0.5, 0.5);
    sp.position.set(Math.round(opts.startX), Math.round(opts.startY));
    this.fxLayer.addChild(sp);
    this.enemyProjectiles.push({
      sprite: sp,
      x: opts.startX,
      y: opts.startY,
      vx: (dx / len) * opts.speed,
      vy: (dy / len) * opts.speed,
      damage: opts.damage,
      age: 0,
      maxAge: 2.8,
    });
  }

  private applyHeroDamage(rawDamage: number, srcX: number, srcY: number): void {
    if (this.player.dead) return;
    const mods = this.upgradeSystem.getModifiers();
    let incomingDamage = rawDamage;
    if (this.player.isSpeechShieldActive()) {
      const baseMult = 1 - ENGINE_CONSTANTS.SPEECH_SHIELD_REDUCTION;
      const upgradedMult = 1 - mods.speechShieldReduction;
      incomingDamage = incomingDamage * (upgradedMult / Math.max(0.1, baseMult));
    }
    const res = this.player.takeDamage(incomingDamage, srcX, srcY);
    if (res) {
      this.audio.playHeroHurt(res.shielded);
      this.lighting.triggerRedVignette(res.shielded ? 0.35 : 0.72);
      this.callbacks.onRequestShake(res.shielded ? 2 : 3.2, 0.16);
      this.fx.spawnSparks(
        this.player.x,
        this.player.y - 14,
        res.shielded
          ? ['#9BE0D8', '#FFD166', '#FFF8E7']
          : ['#D9584E', '#FFF8E7'],
        res.shielded ? 8 : 6
      );

      this.bus.emit('combat:hero_hurt', {
        x: this.player.x,
        y: this.player.y,
        damage: res.dealt,
        shielded: res.shielded,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
      });

      if (res.died) {
        this.bus.emit('combat:hero_dead', {
          x: this.player.x,
          y: this.player.y,
        });
        this.callbacks.onHeroDied();
      }
    }
  }

  recordWowHighlight(item: WowHighlightItem): void {
    if (this.wowHighlights.length >= MAX_WOW_HIGHLIGHTS) {
      this.wowHighlights.shift();
    }
    this.wowHighlights.push({ ...item });
  }

  getMaxSingleUtteranceBullets(): number {
    return this.maxSingleUtteranceBullets;
  }

  getAvgNoveltyRatio(): number {
    if (this.validUtteranceCount <= 0) return 0;
    return Number((this.noveltySum / this.validUtteranceCount).toFixed(3));
  }

  getWowHighlights(): WowHighlightItem[] {
    return this.wowHighlights.map((item) => ({ ...item }));
  }

  getUtteranceLogShort(): Array<{ id: string; text: string }> {
    return this.utteranceLogShort.map((entry) => ({ ...entry }));
  }

  private getMaxBubbles(): number {
    return this.mode === 'topic'
      ? ENGINE_CONSTANTS.MAX_BUBBLES_TOPIC
      : ENGINE_CONSTANTS.MAX_BUBBLES_FREE;
  }

  private getStageScoreMult(): number {
    return Math.max(1, this.callbacks.getStageScoreMult?.() ?? 1);
  }

  addWowScoreBonus(legendary: boolean): number {
    const pts = Math.round((legendary ? 240 : 140) * this.getStageScoreMult());
    const gained = this.scoreSystem.addBonusScore(
      pts,
      legendary ? '传说妙语' : '妙语爆发'
    );
    if (gained > 0) {
      this.fx.spawnEnergyFloat(
        this.player.x,
        this.player.y - 34,
        gained,
        legendary ? '传说妙语！' : '妙语！'
      );
    }
    return gained;
  }

  private applyBreakMasterHeal(): void {
    const mods = this.upgradeSystem.getModifiers();
    if (mods.breakHealHp <= 0 || this.player.dead) return;
    const healed = this.player.heal(mods.breakHealHp);
    if (healed > 0) {
      this.audio.playHeroHeal();
      this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
      this.bus.emit('combat:hero_healed', {
        x: this.player.x,
        y: this.player.y,
        amount: healed,
      });
    }
  }

  /**
   * Shatters Owl King / Cloud Guardian's active shield (Channel 2 keyword, Channel 3 AI, or REBUTTAL Wow).
   */
  breakBossShield(
    boss: Monster,
    channel: 'keyword' | 'ai'
  ): boolean {
    if (!boss.isAlive() || boss.kind !== 'owl_king' || boss.shieldHp <= 0) {
      return false;
    }
    const bubbleText = boss.bubble?.text ?? '';
    const bubbleY = boss.y - boss.config.size - 12;
    const broke = boss.forceBreakShield(
      ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC
    );
    if (!broke) return false;

    this.onBossShieldShatteredFx(boss, bubbleY, bubbleText, channel);
    return true;
  }

  /**
   * Channel 3 helper: triggers instant boss shield break on any alive shielded boss (e.g. REBUTTAL Wow).
   */
  breakActiveBossShield(
    monsters: readonly Monster[],
    channel: 'keyword' | 'ai' = 'ai'
  ): boolean {
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive() && m.kind === 'owl_king' && m.shieldHp > 0) {
        return this.breakBossShield(m, channel);
      }
    }
    return false;
  }

  private onBossShieldShatteredFx(
    boss: Monster,
    bubbleY: number,
    bubbleText: string,
    channel: 'keyword' | 'ai'
  ): void {
    if (bubbleText) {
      this.bubbleLayer.shatterBubble(boss.id, boss.x, bubbleY, bubbleText);
    }
    this.fx.spawnDefenseBreakBanner(boss.x, boss.y - boss.config.size - 10);
    this.fx.spawnSparks(
      boss.x,
      boss.getCenterY(),
      ['#A9D8EC', '#FFD166', '#FFF8E7', '#F7B3BE'],
      28,
      1.45
    );
    this.audio.playShieldBreak();
    this.lighting.triggerGoldFlash(0.5);
    this.callbacks.onRequestHitStop(0.05);
    this.callbacks.onRequestShake(4.5, 0.24);

    this.defenseBreaks += 1;
    const breakPts = this.scoreSystem.recordDefenseBreak(this.getStageScoreMult());
    this.fx.spawnEnergyFloat(
      boss.x,
      boss.y - boss.config.size - 20,
      breakPts,
      '破盾！'
    );
    this.applyBreakMasterHeal();

    this.bus.emit('combat:defense_break', {
      monsterId: boss.id,
      x: boss.x,
      y: boss.y,
      channel,
      bubbleText,
    });
    this.callbacks.onDefenseBreak?.({
      monsterId: boss.id,
      channel,
      bubbleText,
    });
  }

  /**
   * Stage 4 VINE_READY: rapidly magnetizes and collects all dropped coins on the deck.
   */
  collectAllCoinsFast(dt: number): void {
    if (this.player.dead) return;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      const dx = this.player.x - coin.x;
      const dy = this.player.y - 8 - coin.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const pull = 480 * dt;
        coin.x += (dx / dist) * Math.min(dist, pull);
        coin.y += (dy / dist) * Math.min(dist, pull);
      }
      const collected = coin.update(
        dt,
        { x: this.player.x, y: this.player.y },
        true
      );
      if (collected) {
        this.collectedCoins += coin.value;
        this.audio.playCoin();
        this.fx.spawnSparks(
          this.player.x,
          this.player.y - 12,
          ['#FFD166', '#FFF8E7'],
          4,
          0.6
        );
        this.bus.emit('combat:coin_collected', {
          x: coin.x,
          y: coin.y,
          amount: coin.value,
        });
        coin.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  getProjectileCount(): number {
    return (
      this.voiceBolts.length +
      this.wordBullets.length +
      this.enemyProjectiles.length
    );
  }

  getCoinCount(): number {
    return this.coins.length;
  }

  reset(): void {
    this.noveltyHistory.reset();
    this.kills = 0;
    this.collectedCoins = 0;
    this.defenseBreaks = 0;
    this.rangerCombo = 0;
    this.estimatedVineEnergyTotal = 0;
    this.maxSingleUtteranceBullets = 0;
    this.validUtteranceCount = 0;
    this.noveltySum = 0;
    this.wowHighlights.length = 0;
    this.utteranceLogShort.length = 0;
    this.voiceBoltCooldown = 0;
    this.stormDamageTimer = 0;
    this.pendingVolley.length = 0;
    this.fx.renderWordStormTornados([]);
    this.fx.renderBossDiveLane(null);
    this.bubbleLayer.clear();

    for (const b of this.voiceBolts) b.destroy();
    this.voiceBolts.length = 0;

    for (const w of this.wordBullets) w.destroy();
    this.wordBullets.length = 0;

    for (const c of this.coins) c.destroy();
    this.coins.length = 0;

    this.clearEnemyProjectiles();
  }

  countActiveBubbles(monsters: readonly Monster[]): number {
    let count = 0;
    for (let i = 0; i < monsters.length; i++) {
      if (monsters[i].isAlive() && monsters[i].bubble !== null) {
        count += 1;
      }
    }
    return count;
  }

  createBubble(opts: {
    monsterId?: string;
    kind: BubbleKind;
    text: string;
    counterKeywords: readonly string[];
    stubborn: boolean;
    tone?: 'sassy' | 'curious' | 'logic';
  }): MonsterBubble {
    return {
      id: `bub_${++this.bubbleUid}`,
      monsterId: opts.monsterId ?? '',
      kind: opts.kind,
      text: opts.text.trim(),
      counterKeywords: [...opts.counterKeywords],
      stubborn: opts.stubborn,
      tone: opts.tone,
    };
  }

  triggerDefenseBreak(monster: Monster, channel: 'keyword' | 'ai'): boolean {
    if (!monster.isAlive() || !monster.bubble) return false;
    if (monster.kind === 'owl_king' && monster.shieldHp > 0) {
      return this.breakBossShield(monster, channel);
    }

    const bubbleText = monster.bubble.text;
    const bubbleY = monster.y - monster.config.size - 12;

    this.bubbleLayer.shatterBubble(monster.id, monster.x, bubbleY, bubbleText);
    monster.applyDefenseBreak(ENGINE_CONSTANTS.DEFENSE_BREAK_STUN_SEC);
    this.fx.spawnDefenseBreakBanner(
      monster.x,
      monster.y - monster.config.size - 8
    );
    this.audio.playShieldBreak();
    this.callbacks.onRequestHitStop(0.035);
    this.callbacks.onRequestShake(3.2, 0.16);

    this.defenseBreaks += 1;
    const breakPts = this.scoreSystem.recordDefenseBreak(this.getStageScoreMult());
    this.fx.spawnEnergyFloat(
      monster.x,
      monster.y - monster.config.size - 18,
      breakPts,
      '破防！'
    );
    this.applyBreakMasterHeal();

    this.bus.emit('combat:defense_break', {
      monsterId: monster.id,
      x: monster.x,
      y: monster.y,
      channel,
      bubbleText,
    });
    this.callbacks.onDefenseBreak?.({
      monsterId: monster.id,
      channel,
      bubbleText,
    });
    return true;
  }

  applyAiCountersTargets(
    bubbleIds: readonly string[],
    monsters: readonly Monster[]
  ): number {
    if (bubbleIds.length === 0) return 0;
    const targetSet = new Set(bubbleIds);
    let broken = 0;

    if (targetSet.has('boss')) {
      if (this.breakActiveBossShield(monsters, 'ai')) {
        broken += 1;
      }
    }

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || !m.bubble) continue;
      if (targetSet.has(m.bubble.id)) {
        if (this.triggerDefenseBreak(m, 'ai')) {
          broken += 1;
        }
      }
    }
    return broken;
  }

  applyAiRebuttal(
    rebuttal: {
      text: string;
      tone?: 'sassy' | 'curious' | 'logic';
      counterKeywords: string[];
    },
    monsters: Monster[],
    spawnSquirrelFn: (bubble: MonsterBubble) => Monster | null
  ): Monster | null {
    const text = rebuttal.text.trim();
    if (!text) return null;

    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      return null;
    }

    // Prefer an alive squirrel without an existing bubble (nearest to hero)
    let bestSquirrel: Monster | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || m.kind !== 'squirrel' || m.bubble !== null) continue;
      const dSq = (m.x - this.player.x) ** 2 + (m.y - this.player.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSquirrel = m;
      }
    }

    const bubble = this.createBubble({
      monsterId: bestSquirrel?.id ?? '',
      kind: 'rebuttal',
      text,
      counterKeywords: rebuttal.counterKeywords,
      stubborn: true,
      tone: rebuttal.tone ?? 'sassy',
    });

    if (bestSquirrel) {
      bestSquirrel.attachBubble(bubble);
      return bestSquirrel;
    }

    return spawnSquirrelFn(bubble);
  }

  applyAiStrawman(
    strawman: { text: string; counterKeywords: string[] },
    monsters: readonly Monster[]
  ): Monster | null {
    const text = strawman.text.trim();
    if (!text) return null;

    let targetScarecrow: Monster | null = null;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive() && m.kind === 'scarecrow' && m.bubble === null) {
        targetScarecrow = m;
        break;
      }
    }
    if (!targetScarecrow) return null;

    // Respect max bubble cap; if full, recycle a non-stubborn parrot repeat bubble
    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      const parrotWithBubble = monsters.find(
        (m) => m.isAlive() && m.bubble?.kind === 'parrot_repeat'
      );
      if (parrotWithBubble) {
        parrotWithBubble.clearBubble();
      } else {
        return null;
      }
    }

    const bubble = this.createBubble({
      monsterId: targetScarecrow.id,
      kind: 'strawman',
      text,
      counterKeywords: strawman.counterKeywords,
      stubborn: true,
      tone: 'logic',
    });
    targetScarecrow.attachBubble(bubble);
    return targetScarecrow;
  }

  maybeAttachParrotRepeat(
    monster: Monster,
    lastUtteranceText: string,
    monsters: readonly Monster[]
  ): boolean {
    if (!monster.isAlive() || monster.kind !== 'parrot' || monster.bubble) {
      return false;
    }
    if (!lastUtteranceText.trim()) return false;
    if (this.countActiveBubbles(monsters) >= this.getMaxBubbles()) {
      return false;
    }
    if (Math.random() >= 0.3) return false;

    const stutter = buildParrotStutter(lastUtteranceText, this.locale);
    if (!stutter.trim()) return false;

    monster.attachBubble(
      this.createBubble({
        monsterId: monster.id,
        kind: 'parrot_repeat',
        text: stutter,
        counterKeywords: [],
        stubborn: false,
      })
    );
    return true;
  }

  grantBonusCoins(amount: number): void {
    const safe = Math.max(0, Math.round(amount));
    if (safe <= 0) return;
    this.collectedCoins += safe;
    this.audio.playCoin();
    this.fx.spawnSparks(
      this.player.x,
      this.player.y - 16,
      ['#FFD166', '#FFF8E7', '#FFF1B8'],
      12,
      1.15
    );
    this.bus.emit('combat:coin_collected', {
      x: this.player.x,
      y: this.player.y - 12,
      amount: safe,
    });
  }

  executeUltimateCard(card: UltimateCard, monsters: readonly Monster[]): void {
    if (this.player.dead) return;

    const passiveMult = this.wowSystem.getPassiveMultiplier(this.player.heroId);
    const legendaryMult = card.legendary ? 1.5 : 1.0;
    const heroStats = this.getEffectiveHeroStats();

    this.player.triggerUltimateCast();
    this.bus.emit('combat:card_cast', {
      kind: card.kind,
      quoteSnippet: card.quoteSnippet,
      legendary: card.legendary,
    });

    if (card.kind === 'meteor') {
      const quote =
        card.quoteSnippet.trim() ||
        (this.locale === 'en-US' ? 'Logic Meteor!' : '逻辑陨石！');
      this.fx.triggerMeteorAcornStrike(quote, card.legendary);
      this.fx.triggerWowScreenStrike(
        quote,
        card.wowType,
        this.player.x,
        this.player.y
      );
      this.lighting.triggerGoldFlash(card.legendary ? 0.95 : 0.8);
      this.audio.playMeteorImpact();
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.WOW_HITSTOP_SEC);
      this.callbacks.onRequestShake(6, 0.45);

      const dmg = Math.max(
        10,
        Math.round(heroStats.effectiveAtk * 7 * passiveMult * legendaryMult)
      );
      const impactLabel = quote.slice(0, 4) || '陨石';
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m.isAlive()) continue;
        this.applyMonsterHit(
          m,
          dmg,
          m.x - this.player.x,
          m.y - this.player.y,
          18,
          true,
          impactLabel,
          true
        );
      }
      return;
    }

    if (card.kind === 'storm') {
      this.wowSystem.startStorm(this.player.heroId, card.legendary);
      this.audio.playStormCast();
      this.lighting.triggerGoldFlash(card.legendary ? 0.65 : 0.45);
      this.callbacks.onRequestShake(3.2, 0.25);
      this.fx.spawnSparks(
        this.player.x,
        this.player.y - 14,
        ['#B5CF6A', '#FFD166', '#FFF8E7'],
        22,
        1.45
      );
      return;
    }

    // card.kind === 'frost' (STORY -> Frost Dew Freeze + Inspiration refill)
    const freezeSec = this.wowSystem.startFrost(
      this.player.heroId,
      card.legendary
    );
    const quote =
      card.quoteSnippet.trim() ||
      (this.locale === 'en-US' ? 'Frost Dew Freeze!' : '霜露冻结！');
    this.fx.triggerFrostWave(
      this.player.x,
      this.player.y,
      quote,
      card.legendary
    );
    this.lighting.triggerFrostFlash(card.legendary ? 0.9 : 0.75);
    this.audio.playFrostFreeze();
    this.callbacks.onRequestHitStop(0.04);
    this.callbacks.onRequestShake(3.0, 0.22);

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive()) {
        m.applyFreeze(freezeSec);
      }
    }
    this.callbacks.onRefillInspiration?.();
  }

  executeWowImmediate(
    kind: 'overload' | 'speechless',
    quote: string,
    legendary: boolean,
    monsters: readonly Monster[]
  ): void {
    if (this.player.dead) return;
    this.player.triggerUltimateCast();

    if (kind === 'overload') {
      this.fx.triggerOverloadColumn(
        this.player.x,
        this.player.y,
        quote,
        legendary
      );
      this.lighting.triggerGoldFlash(legendary ? 0.85 : 0.65);
      this.audio.playBuffChime();
      this.callbacks.onRequestShake(2.6, 0.2);
      return;
    }

    // speechless debuff: -50% speed & +25% incoming damage on all alive monsters
    const passiveMult = this.wowSystem.getPassiveMultiplier(this.player.heroId);
    const duration =
      ENGINE_CONSTANTS.WOW_SPEECHLESS_DURATION_SEC *
      passiveMult *
      (legendary ? 1.5 : 1.0);
    this.fx.triggerSpeechlessWave(
      this.player.x,
      this.player.y,
      quote,
      legendary
    );
    this.audio.playDebuffWave();
    this.callbacks.onRequestShake(2.8, 0.22);
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (m.isAlive()) {
        m.applySpeechless(duration);
      }
    }
  }

  /**
   * 0ms Voice Onset fallback: fires class-specific VoiceBolt (NO display word!)
   * respecting the hero's `voiceBoltRateCap`.
   */
  handleVoiceOnset(level: number, monsters: readonly Monster[]): void {
    if (this.player.dead || this.voiceBoltCooldown > 0) return;

    const heroStats = this.getEffectiveHeroStats();
    const rateCap = Math.max(
      1,
      this.player.config.voiceBoltRateCap * heroStats.attackCadenceMult
    );
    this.voiceBoltCooldown = 1 / rateCap;

    const target = this.targeting.findNearestMonster(
      this.player.x,
      this.player.y,
      monsters
    );
    const targetX = target ? target.x : this.player.x + this.player.facing * 96;
    const targetY = target ? target.getCenterY() : this.player.y - 12;

    this.player.triggerAttack(targetX, targetY, false);
    this.swingParity *= -1;

    const tip = this.player.getWeaponTipWorldPos();
    const tier = this.player.weaponTier;
    const buffDmgMult = this.wowSystem.getDamageMultiplier();
    const mods = this.upgradeSystem.getModifiers();
    // VoiceBolt is light 0ms fallback (~0.55x EffectiveAtk, boosted by Overload Buff & Booming Voice)
    const dmg = Math.max(
      1,
      Math.round(
        heroStats.effectiveAtk *
          0.55 *
          buffDmgMult *
          mods.voiceBoltDamageMult
      )
    );

    if (this.player.heroId === 'acorn_knight') {
      this.audio.playSwordSlash(tier, false);
      this.fx.spawnKnightMeleeSlash(
        tip.x,
        tip.y,
        this.player.aimAngle,
        tier,
        this.player.getLastSwingDir()
      );
      this.spawnVoiceBolt({
        heroId: 'acorn_knight',
        weaponTier: tier,
        startX: tip.x,
        startY: tip.y,
        targetX,
        targetY,
        damage: dmg,
        arcSign: this.player.getLastSwingDir(),
      });
      if (tier === 5) {
        // Lv.5 fires dual radiant crescent waves!
        this.spawnVoiceBolt({
          heroId: 'acorn_knight',
          weaponTier: 5,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: Math.max(1, Math.round(dmg * 0.7)),
          arcSign: -this.player.getLastSwingDir(),
          delaySec: 0.055,
        });
      }
    } else if (this.player.heroId === 'firefly_weaver') {
      this.audio.playMageOrb(tier);
      const orbCount = tier === 5 ? 3 : tier === 3 ? 2 : 1;
      const perOrbDmg = Math.max(
        1,
        Math.round(dmg * (orbCount === 1 ? 1 : orbCount === 2 ? 0.65 : 0.5))
      );
      for (let k = 0; k < orbCount; k++) {
        const arcSign =
          orbCount === 1
            ? this.swingParity
            : k === 0
              ? -1
              : k === 1
                ? 1
                : 0.45 * this.swingParity;
        this.spawnVoiceBolt({
          heroId: 'firefly_weaver',
          weaponTier: tier,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          targetMonsterId: target?.id,
          damage: perOrbDmg,
          arcSign,
          delaySec: k * 0.04,
        });
      }
    } else {
      this.audio.playBowShot(tier === 5);
      this.fx.spawnFeatherBurst(tip.x, tip.y, tier === 5);
      const arrowCount = tier === 5 ? 3 : tier === 3 ? 2 : 1;
      const perArrowDmg = Math.max(
        1,
        Math.round(dmg * (arrowCount === 1 ? 1 : arrowCount === 2 ? 0.68 : 0.52))
      );
      for (let k = 0; k < arrowCount; k++) {
        const spread =
          arrowCount === 1 ? 0 : (k - (arrowCount - 1) / 2) * 0.11;
        this.spawnVoiceBolt({
          heroId: 'feather_ranger',
          weaponTier: tier,
          startX: tip.x,
          startY: tip.y,
          targetX,
          targetY,
          damage: perArrowDmg,
          spreadAngle: spread,
          delaySec: k * 0.025,
        });
      }
    }

    this.bus.emit('voice:onset', { level });
    this.bus.emit('combat:hero_attack', {
      heroId: this.player.heroId,
      weaponTier: tier,
      kind: 'voice_bolt',
      isCrit: false,
      targetX,
      targetY,
    });
  }

  private spawnVoiceBolt(
    opts: ConstructorParameters<typeof VoiceBolt>[1]
  ): void {
    const bolt = new VoiceBolt(this.assets, opts);
    this.fxLayer.addChild(bolt.container);
    this.voiceBolts.push(bolt);
  }

  /**
   * Utterance arrival: runs Channel 1 instant keyword defense-break, density formula v2,
   * and queues anti-overflow staggered WordBullet volleys (boosted by Overload Buff).
   * Returns density + defense-break count so GameEngine can route WowSystem & AiQueueSystem.
   */
  handleUtterance(
    utterance: UtteranceResult,
    monsters: readonly Monster[]
  ): { density: DensityResult; brokenCount: number; instantLangScore: number } {
    const localeCfg = getLocaleConfig(this.locale);
    const mods = this.upgradeSystem.getModifiers();
    const isCharged = Boolean(utterance.isCharged);
    const chargeSec = isCharged ? Math.max(0, utterance.chargeSec || 0) : 0;

    const rawDensity = analyzeUtterance(
      utterance.text,
      localeCfg,
      this.noveltyHistory,
      {
        isCharged,
        chargeSec,
        bulletCapBonus: mods.bulletCapBonus,
      }
    );

    // For valid charged utterances, ensure multi-second charges produce juicy golden bursts
    // while strictly respecting density formula v2 (fillers remain invalid -> 0 bullets).
    let effectiveBulletCount = rawDensity.bulletCount;
    const maxChargedCap = 24 + mods.bulletCapBonus;
    if (isCharged && rawDensity.isValid && chargeSec >= 2) {
      const chargeFloor = Math.min(maxChargedCap, Math.round(chargeSec * 2.7));
      effectiveBulletCount = Math.min(
        maxChargedCap,
        Math.max(rawDensity.bulletCount, chargeFloor)
      );
    }

    const density: DensityResult =
      effectiveBulletCount === rawDensity.bulletCount
        ? rawDensity
        : { ...rawDensity, bulletCount: effectiveBulletCount };

    const impactWords = buildImpactWordsList(
      utterance.convertedWords,
      density.contentUnits,
      Math.max(1, density.bulletCount),
      this.locale
    );

    this.telemetry.setLastUtterance({
      rawText: utterance.text,
      cleanText: density.cleanText,
      contentUnitsCount: density.contentUnits.length,
      noveltyRatio: density.noveltyRatio,
      bulletCount: density.bulletCount,
      isValid: density.isValid,
      isCrit: density.isCrit,
      isWow: Boolean(utterance.isWow),
      isCharged,
      chargeSec,
      sttLatencyMs: utterance.sttLatencyMs,
      source: utterance.source,
      convertedWords:
        utterance.isWow ||
        density.isValid ||
        Boolean(utterance.convertedWords?.length)
          ? impactWords
          : [],
    });

    this.bus.emit('voice:utterance', { utterance, density });

    // Record Stage 6 run summary analytics for valid utterances
    if (density.isValid) {
      this.validUtteranceCount += 1;
      this.noveltySum += density.noveltyRatio;
      this.maxSingleUtteranceBullets = Math.max(
        this.maxSingleUtteranceBullets,
        density.bulletCount
      );
      const trimmedText = utterance.text.trim();
      if (trimmedText) {
        if (this.utteranceLogShort.length >= MAX_UTTERANCE_LOG_SHORT) {
          this.utteranceLogShort.shift();
        }
        this.utteranceLogShort.push({
          id: utterance.id,
          text: trimmedText.slice(0, 140),
        });
      }
    }

    let instantLangScore = 0;

    if (this.player.dead) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: 0, instantLangScore };
    }

    // V1.1 §3.1 ②: 0ms instant language density score on valid utterances
    if (density.isValid) {
      instantLangScore = this.scoreSystem.recordUtteranceDensity(density, {
        isCharged,
      });
    }

    // Stage 3 Channel 1 (0ms instant): scan alive monsters with counterKeywords
    const brokenMonsters: Monster[] = [];
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive() || !m.bubble || m.bubble.counterKeywords.length === 0) {
        continue;
      }
      const match = matchesCounterKeywords(
        utterance.text,
        m.bubble.counterKeywords,
        this.locale
      );
      if (match.matched && this.triggerDefenseBreak(m, 'keyword')) {
        brokenMonsters.push(m);
      }
    }

    // Branch A: Explicit Wow demo utterance -> handled via WowSystem in GameEngine
    if (utterance.isWow) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: brokenMonsters.length, instantLangScore };
    }

    // Branch B: Valid converted utterance (or instant keyword defense break!) -> WordBullet volley
    const hasExplicitWords = Boolean(
      utterance.convertedWords && utterance.convertedWords.length > 0
    );
    if (!density.isValid && !hasExplicitWords && brokenMonsters.length === 0) {
      this.callbacks.onUtteranceProcessed?.({
        density,
        utterance,
        instantLangScore,
      });
      return { density, brokenCount: 0, instantLangScore };
    }

    const heroStats = this.getEffectiveHeroStats();
    const buffDmgMult = this.wowSystem.getDamageMultiplier();
    const buffBulletMult = this.wowSystem.getBulletCountMultiplier();

    const baseBullets = Math.max(
      brokenMonsters.length > 0 ? 2 : 1,
      density.bulletCount || utterance.convertedWords?.length || 1
    );
    const bulletCount = Math.min(
      28 + mods.bulletCapBonus * 2,
      baseBullets * buffBulletMult
    );
    if (density.isValid) {
      this.maxSingleUtteranceBullets = Math.max(
        this.maxSingleUtteranceBullets,
        bulletCount
      );
    }

    const totalCritChance = Math.min(
      0.85,
      heroStats.critChanceBonus + mods.critChanceBonus
    );
    const bonusCritRoll = !density.isCrit && Math.random() < totalCritChance;
    const isVolleyCrit = density.isCrit || bonusCritRoll;
    const critMult = isVolleyCrit ? 1.45 + mods.critDamageBonus : 1.0;

    const chargeMultAdd = isCharged ? mods.chargeBonusAdd : 0;
    const perBulletDmg = Math.max(
      1,
      Math.round(
        heroStats.effectiveAtk *
          Math.max(0.85, density.bulletDamageMult + chargeMultAdd) *
          critMult *
          buffDmgMult *
          mods.bulletDamageMult
      )
    );

    // Stage 2: Breathless Chant charged release burst FX
    if (isCharged) {
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.CHARGE_BURST_HITSTOP_SEC);
      this.callbacks.onRequestShake(ENGINE_CONSTANTS.CHARGE_BURST_SHAKE_PX, 0.34);
      this.fx.triggerChargeBurstRing(this.player.x, this.player.y, chargeSec);
      this.lighting.triggerGoldFlash(0.75);
      this.audio.playChargeBurst();
      this.player.triggerChargeBurst();
    }

    // Acorn Knight passive: high-density crit heals +5 HP
    if (this.player.heroId === 'acorn_knight' && density.isCrit) {
      const healed = this.player.heal(ENGINE_CONSTANTS.KNIGHT_CRIT_HEAL);
      if (healed > 0) {
        this.audio.playHeroHeal();
        this.fx.spawnHealNumber(this.player.x, this.player.y, healed);
        this.bus.emit('combat:hero_healed', {
          x: this.player.x,
          y: this.player.y,
          amount: healed,
        });
      }
    }

    // Route ALL word bullets preferentially to defense-broken monster(s)!
    const targets: Array<Monster | null> =
      brokenMonsters.length > 0
        ? Array.from(
            { length: bulletCount },
            (_, idx) => brokenMonsters[idx % brokenMonsters.length] ?? null
          )
        : this.targeting.allocateWordTargets(
            this.player.x,
            this.player.y,
            bulletCount,
            perBulletDmg,
            monsters
          );

    const wordsPool =
      impactWords.length > 0
        ? impactWords
        : [density.cleanText.slice(0, 4) || utterance.text.trim().slice(0, 4) || '言灵'];

    const staggerSec =
      (isCharged ? 0.03 : ENGINE_CONSTANTS.WORD_BULLET_STAGGER_SEC) /
      Math.min(1.5, heroStats.attackCadenceMult);

    for (let i = 0; i < bulletCount; i++) {
      const target = targets[i];
      this.pendingVolley.push({
        delay: i * staggerSec,
        targetMonsterId: target?.id,
        fallbackX: target
          ? target.x
          : this.player.x + this.player.facing * 110,
        fallbackY: target ? target.getCenterY() : this.player.y - 12,
        damage: perBulletDmg,
        impactWord: wordsPool[i % wordsPool.length],
        isCrit: isVolleyCrit || brokenMonsters.length > 0,
        isGolden: isCharged || isVolleyCrit || brokenMonsters.length > 0,
      });
    }

    this.callbacks.onUtteranceProcessed?.({
      density,
      utterance,
      instantLangScore,
    });

    return { density, brokenCount: brokenMonsters.length, instantLangScore };
  }

  private fireQueuedWordShot(
    shot: QueuedWordShot,
    monsters: readonly Monster[]
  ): void {
    if (this.player.dead) return;

    // Resolve live target or retarget nearest alive monster if original died
    let target = shot.targetMonsterId
      ? monsters.find((m) => m.id === shot.targetMonsterId && m.isAlive()) ??
        null
      : null;
    if (!target) {
      target = this.targeting.findNearestMonster(
        this.player.x,
        this.player.y,
        monsters
      );
    }

    const targetX = target ? target.x : shot.fallbackX;
    const targetY = target ? target.getCenterY() : shot.fallbackY;

    // Ranger 5-stack Golden Feather Heavy Arrow passive!
    let isHeavyGoldenArrow = false;
    let damage = shot.damage;
    let isCrit = shot.isCrit;
    let isGolden = shot.isGolden;

    if (this.player.heroId === 'feather_ranger') {
      this.rangerCombo += 1;
      if (this.rangerCombo >= ENGINE_CONSTANTS.RANGER_GOLDEN_COMBO) {
        this.rangerCombo = 0;
        isHeavyGoldenArrow = true;
        isCrit = true;
        isGolden = true;
        const heroStats = this.getEffectiveHeroStats();
        damage = Math.max(damage, Math.round(heroStats.effectiveAtk * 3.0));
      }
    }

    this.player.triggerAttack(targetX, targetY, isCrit);
    this.swingParity *= -1;
    const tip = this.player.getWeaponTipWorldPos();
    const tier = this.player.weaponTier;

    if (this.player.heroId === 'acorn_knight') {
      this.audio.playSwordSlash(tier, isCrit);
      this.fx.spawnKnightMeleeSlash(
        tip.x,
        tip.y,
        this.player.aimAngle,
        isCrit ? 5 : tier,
        this.player.getLastSwingDir()
      );
    } else if (this.player.heroId === 'firefly_weaver') {
      this.audio.playMageOrb(tier);
    } else {
      this.audio.playBowShot(isGolden || isHeavyGoldenArrow);
      this.fx.spawnFeatherBurst(tip.x, tip.y, isGolden || isHeavyGoldenArrow);
    }

    const bullet = new WordBullet(this.assets, {
      heroId: this.player.heroId,
      weaponTier: tier,
      startX: tip.x,
      startY: tip.y,
      targetX,
      targetY,
      targetMonsterId: target?.id,
      damage,
      impactWord: shot.impactWord,
      isCrit,
      isGolden,
      isHeavyGoldenArrow,
      arcSign: this.swingParity,
    });
    this.fxLayer.addChild(bullet.container);
    this.wordBullets.push(bullet);

    this.bus.emit('combat:hero_attack', {
      heroId: this.player.heroId,
      weaponTier: tier,
      kind: 'word_bullet',
      isCrit,
      targetX,
      targetY,
    });
  }

  private maybeSpawnEchoRicochet(
    sourceMonster: Monster,
    sourceBullet: WordBullet,
    monsters: readonly Monster[]
  ): void {
    if (this.ricochetBullets.has(sourceBullet)) return;
    const mods = this.upgradeSystem.getModifiers();
    if (mods.ricochetChance <= 0 || Math.random() >= mods.ricochetChance) {
      return;
    }

    let best: Monster | null = null;
    let bestDistSq = 185 * 185;
    for (let i = 0; i < monsters.length; i++) {
      const cand = monsters[i];
      if (!cand.isAlive() || cand.id === sourceMonster.id) continue;
      const dSq =
        (cand.x - sourceMonster.x) ** 2 + (cand.y - sourceMonster.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = cand;
      }
    }
    if (!best) return;

    const ricochet = new WordBullet(this.assets, {
      heroId: this.player.heroId,
      weaponTier: this.player.weaponTier,
      startX: sourceMonster.x,
      startY: sourceMonster.getCenterY(),
      targetX: best.x,
      targetY: best.getCenterY(),
      targetMonsterId: best.id,
      damage: Math.max(1, Math.round(sourceBullet.damage * 0.72)),
      impactWord: sourceBullet.impactWord,
      isCrit: sourceBullet.isCrit,
      isGolden: true,
      arcSign: -this.swingParity,
    });
    ricochet.registerHit(sourceMonster.id);
    this.ricochetBullets.add(ricochet);
    this.fxLayer.addChild(ricochet.container);
    this.wordBullets.push(ricochet);
  }

  private applyMonsterHit(
    monster: Monster,
    damage: number,
    dirX: number,
    dirY: number,
    knockForce: number,
    isCrit: boolean,
    impactWord?: string,
    isWordGolden?: boolean
  ): void {
    if (!monster.isAlive()) return;

    const prevBubbleText = monster.bubble?.text ?? '';
    const prevBubbleY = monster.y - monster.config.size - 12;
    const mods = this.upgradeSystem.getModifiers();

    const {
      dealt,
      wasStubborn,
      hitShield,
      shieldJustBroke,
      armorJustShattered,
    } = monster.takeDamage(
      damage,
      dirX,
      dirY,
      knockForce,
      isCrit,
      mods.breakVulnMult
    );

    if (shieldJustBroke) {
      this.onBossShieldShatteredFx(monster, prevBubbleY, prevBubbleText, 'keyword');
    } else if (armorJustShattered) {
      this.audio.playShieldBreak();
      this.fx.spawnSparks(
        monster.x,
        monster.getCenterY(),
        ['#A9D8EC', '#4F81BD', '#FFF8E7'],
        14,
        1.25
      );
    } else if (hitShield) {
      this.audio.playHit(false);
    } else if (wasStubborn) {
      this.audio.playStubbornBlock();
      this.fx.spawnStubbornTag(monster.x, monster.y - monster.config.size - 2);
    } else {
      this.audio.playHit(isCrit);
    }

    const hitY = monster.getCenterY();
    const sparkPalette = hitShield
      ? ['#A9D8EC', '#FFD166', '#FFF8E7']
      : wasStubborn
        ? ['#DFC9A4', '#8A6244', '#FFF8E7']
        : isCrit
          ? ['#FFD166', '#FFF8E7', monster.config.sparkColors[0]]
          : [
              monster.config.sparkColors[0],
              monster.config.sparkColors[1],
              '#FFF8E7',
            ];
    this.fx.spawnSparks(monster.x, hitY, sparkPalette, isCrit ? 10 : 6);
    this.fx.spawnDamageNumber(
      monster.id,
      monster.x,
      monster.y - monster.config.size,
      dealt,
      isCrit && !wasStubborn && !hitShield
    );

    // CR-010: Pop the meaningful converted word directly above the struck monster's head!
    if (impactWord) {
      this.fx.spawnImpactWord(
        monster.x,
        monster.y - monster.config.size - 6,
        impactWord,
        Boolean(isWordGolden || isCrit),
        this.player.config.accentHex,
        monster.id
      );
    }

    if (isCrit && !wasStubborn) {
      this.callbacks.onRequestHitStop(ENGINE_CONSTANTS.CRIT_HITSTOP_SEC);
      this.callbacks.onRequestShake(3.5, 0.14);
    } else {
      this.callbacks.onRequestShake(wasStubborn ? 1.0 : 1.6, 0.06);
    }

    this.bus.emit('combat:monster_hit', {
      monsterId: monster.id,
      monsterKind: monster.kind,
      x: monster.x,
      y: hitY,
      damage: dealt,
      isCrit,
      impactWord,
      isWordGolden,
    });
  }

  private detonateMageOrb(
    x: number,
    y: number,
    damage: number,
    knockback: number,
    splashRadius: number,
    splashRatio: number,
    isCrit: boolean,
    monsters: readonly Monster[],
    impactWord?: string,
    isWordGolden?: boolean,
    isWordBullet = false,
    sourceWordBullet?: WordBullet
  ): void {
    this.fx.spawnStarburst(x, y, splashRadius >= 20 ? 1.2 : 0.9);
    let primaryHit: Monster | null = null;
    let primaryDist = Infinity;

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const dist = Math.hypot(m.x - x, m.getCenterY() - y);
      const hitThreshold = Math.max(16, m.config.size * 0.52);
      if (dist <= hitThreshold && dist < primaryDist) {
        primaryDist = dist;
        primaryHit = m;
      }
    }

    if (primaryHit) {
      if (isWordBullet) {
        this.callbacks.onWordBulletHit?.();
      }
      this.applyMonsterHit(
        primaryHit,
        damage,
        primaryHit.x - this.player.x,
        primaryHit.y - this.player.y,
        knockback,
        isCrit,
        impactWord,
        isWordGolden
      );
      if (sourceWordBullet) {
        this.maybeSpawnEchoRicochet(primaryHit, sourceWordBullet, monsters);
      }
    }

    // Word-infused Mage orb splashes 50% damage within 20px AoE radius!
    if (splashRadius > 0 && splashRatio > 0) {
      const splashDmg = Math.max(1, Math.round(damage * splashRatio));
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        if (!m.isAlive() || m === primaryHit) continue;
        const dist = Math.hypot(m.x - x, m.getCenterY() - y);
        if (dist <= splashRadius + m.config.size * 0.4) {
          this.applyMonsterHit(
            m,
            splashDmg,
            m.x - x,
            m.y - y,
            knockback * 0.65,
            false
          );
        }
      }
    }
  }

  update(dt: number, monsters: Monster[]): void {
    if (this.voiceBoltCooldown > 0) {
      this.voiceBoltCooldown = Math.max(0, this.voiceBoltCooldown - dt);
    }

    // 1. Drain staggered WordBullet volley queue (40ms stagger)
    for (let i = this.pendingVolley.length - 1; i >= 0; i--) {
      const item = this.pendingVolley[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.pendingVolley.splice(i, 1);
        this.fireQueuedWordShot(item, monsters);
      }
    }

    // 2. Update monsters & resolve Requirement 4 strike impacts (NO passive contact bump!)
    for (let i = monsters.length - 1; i >= 0; i--) {
      const m = monsters[i];
      m.update(
        dt,
        { x: this.player.x, y: this.player.y },
        !this.player.dead,
        monsters,
        (evt) => {
          this.audio.playMonsterAttack(evt.monster.kind);
          if (evt.rangedProjectile) {
            this.spawnEnemyPollenOrb(evt.rangedProjectile);
            this.fx.spawnSparks(
              evt.rangedProjectile.startX,
              evt.rangedProjectile.startY,
              ['#FFD166', '#FFF1B8'],
              5,
              0.7
            );
          } else if (evt.monster.kind === 'parrot') {
            this.fx.spawnParrotSonicRing(
              evt.impactX,
              evt.impactY - 6,
              evt.monster.facing
            );
          } else if (evt.monster.kind === 'mushroom_goblin') {
            this.fx.spawnSporeRing(evt.impactX, evt.impactY, 1.0);
          } else if (evt.monster.kind === 'root_golem') {
            this.fx.spawnShockwaveSlam(evt.impactX, evt.impactY, 1.45);
            this.fx.spawnWoodChips(evt.impactX, evt.impactY);
          } else if (evt.monster.kind === 'squirrel') {
            this.fx.spawnShockwaveSlam(evt.impactX, evt.impactY, 0.9);
            this.fx.spawnWoodChips(evt.impactX, evt.impactY);
          } else if (evt.monster.kind === 'scarecrow') {
            this.fx.spawnStrawParticles(evt.impactX, evt.impactY - 8);
          } else if (evt.monster.kind === 'hornet_heckler') {
            this.fx.spawnSparks(
              evt.impactX,
              evt.impactY - 6,
              ['#D9584E', '#FFD166', '#FFF8E7'],
              10,
              1.15
            );
          } else if (evt.monster.kind === 'cloud_crow') {
            this.fx.spawnSparks(
              evt.impactX,
              evt.impactY - 6,
              ['#E4F6FA', '#5F94B8'],
              8,
              1.0
            );
          }

          this.bus.emit('combat:monster_attack', {
            monsterKind: evt.monster.kind,
            x: evt.monster.x,
            y: evt.monster.y,
            targetX: this.player.x,
            targetY: this.player.y,
          });

          if (evt.rangedProjectile) {
            return;
          }

          // Damage ONLY lands if hero is still within strike reach at hit-moment!
          const distToHero = Math.hypot(
            this.player.x - evt.monster.x,
            this.player.y - evt.monster.y
          );
          if (distToHero <= evt.reach) {
            const rawDmg = evt.monster.config.contactDamage * evt.monster.dmgMult;
            this.applyHeroDamage(rawDmg, evt.monster.x, evt.monster.y);
          }
        }
      );

      // Silently remove monsters that fled off-screen during VINE_READY
      if (m.fledOffscreen) {
        m.clearBubble();
        m.destroy();
        monsters.splice(i, 1);
        continue;
      }

      // Remove monsters after their 60ms squash-pop death -> burst particles, score & drop coins!
      if (m.dead) {
        m.clearBubble();
        this.kills += 1;
        const scoreGained = this.scoreSystem.recordKill(m.kind, {
          isElite: Boolean(m.config.isElite || m.isTopicElite),
          isBoss: Boolean(m.config.isBoss),
          stageMult: this.getStageScoreMult(),
        });
        this.callbacks.onMonsterKilled?.(m, scoreGained);

        if (m.config.isBoss) {
          this.callbacks.onBossDefeated?.(m);
        } else if (m.isTopicElite) {
          this.callbacks.onTopicEliteDefeated?.(m);
          this.fx.spawnEnergyFloat(
            m.x,
            m.y - m.config.size - 8,
            scoreGained,
            '论点破除！'
          );
        } else if (m.config.isElite) {
          this.fx.spawnEnergyFloat(
            m.x,
            m.y - m.config.size - 8,
            scoreGained,
            '精英击破！'
          );
        }

        this.audio.playMonsterKill();
        this.fx.spawnDeathBurst(
          m.x,
          m.getCenterY(),
          m.config.sparkColors,
          m.config.size
        );

        const coinMult = m.brokenVulnerable
          ? ENGINE_CONSTANTS.DEFENSE_BREAK_COIN_MULT
          : 1;
        const dropMult = this.upgradeSystem.getModifiers().coinDropMult;
        const totalCoins = Math.max(
          1,
          Math.round(m.config.coins * coinMult * dropMult)
        );
        const coinSprites = Math.min(12, Math.max(1, totalCoins));
        const baseCoinVal = Math.floor(totalCoins / coinSprites);
        let remainder = totalCoins - baseCoinVal * coinSprites;
        for (let c = 0; c < coinSprites; c++) {
          const val = baseCoinVal + (remainder > 0 ? 1 : 0);
          if (remainder > 0) remainder -= 1;
          const coin = new Coin(this.assets, m.x, m.y - 4, val);
          this.entityLayer.addChild(coin.container);
          this.coins.push(coin);
        }

        this.bus.emit('combat:monster_killed', {
          monsterId: m.id,
          monsterKind: m.kind,
          x: m.x,
          y: m.y,
          coins: totalCoins,
          sparkColors: m.config.sparkColors,
        });
        m.destroy();
        monsters.splice(i, 1);
      }
    }

    // 2b. Stage 3: Update WowSystem buffs/cooldown & Word Storm orbiting tornados
    const tornados = this.wowSystem.update(dt, this.player.x, this.player.y);
    this.fx.renderWordStormTornados(tornados);

    if (tornados.length > 0 && !this.player.dead) {
      this.stormDamageTimer += dt;
      if (this.stormDamageTimer >= 0.25) {
        this.stormDamageTimer -= 0.25;
        const heroStats = this.getEffectiveHeroStats();
        const passiveMult = this.wowSystem.getPassiveMultiplier(
          this.player.heroId
        );
        const legendaryMult = this.wowSystem.isStormLegendary() ? 1.5 : 1.0;
        const stormDmg = Math.max(
          2,
          Math.round(
            heroStats.effectiveAtk *
              0.9 *
              passiveMult *
              legendaryMult *
              this.wowSystem.getDamageMultiplier()
          )
        );
        const hitThisTick = new Set<string>();
        for (let t = 0; t < tornados.length; t++) {
          const torn = tornados[t];
          for (let j = 0; j < monsters.length; j++) {
            const m = monsters[j];
            if (!m.isAlive() || hitThisTick.has(m.id)) continue;
            const dist = Math.hypot(m.x - torn.x, m.getCenterY() - torn.y);
            if (dist <= 28 + m.config.size * 0.4) {
              hitThisTick.add(m.id);
              this.applyMonsterHit(
                m,
                stormDmg,
                m.x - torn.x,
                m.y - torn.y,
                10,
                false
              );
            }
          }
        }
      }
    } else {
      this.stormDamageTimer = 0;
    }

    // 2c. Sync BubbleLayer with all alive monsters carrying bubbles + render active Boss dive lane
    const bubbleEntries: Array<{
      monsterId: string;
      bubble: MonsterBubble;
      x: number;
      y: number;
      monsterHeight: number;
    }> = [];
    let activeDiveLane: BossDiveLane | null = null;
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      if (m.bubble) {
        bubbleEntries.push({
          monsterId: m.id,
          bubble: m.bubble,
          x: m.x,
          y: m.y,
          monsterHeight: m.config.size,
        });
      }
      if (!activeDiveLane) {
        activeDiveLane = m.getActiveDiveLane();
      }
    }
    this.bubbleLayer.sync(bubbleEntries, dt);
    this.fx.renderBossDiveLane(activeDiveLane);

    // 3. Update VoiceBolts & collisions (NO display word)
    for (let i = this.voiceBolts.length - 1; i >= 0; i--) {
      const bolt = this.voiceBolts[i];
      const res = bolt.update(dt, monsters, (tx, ty, hex) => {
        this.fx.spawnTrailSpark(tx, ty, hex);
      });

      if (res.arrivedOrb) {
        this.detonateMageOrb(
          bolt.x,
          bolt.y,
          bolt.damage,
          bolt.knockback,
          bolt.splashRadius,
          0.3,
          bolt.isCrit,
          monsters
        );
      } else if (bolt.isActive() && bolt.archetype !== 'mage_orb') {
        const dir = bolt.getTravelDir();
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - bolt.x, m.getCenterY() - bolt.y);
          if (dist <= bolt.hitRadius + m.config.size * 0.4) {
            if (bolt.registerHit(m.id)) {
              this.applyMonsterHit(
                m,
                bolt.damage,
                dir.x,
                dir.y,
                bolt.knockback,
                bolt.isCrit
              );
              if (bolt.dead) break;
            }
          }
        }
      }

      if (bolt.dead) {
        bolt.destroy();
        this.voiceBolts.splice(i, 1);
      }
    }

    // 4. Update WordBullets & collisions (pops CR-010 impactWord above struck monster's head!)
    for (let i = this.wordBullets.length - 1; i >= 0; i--) {
      const wb = this.wordBullets[i];
      const res = wb.update(dt, monsters, (tx, ty, hex) => {
        this.fx.spawnTrailSpark(tx, ty, hex);
      });

      if (res.arrivedOrb) {
        this.detonateMageOrb(
          wb.x,
          wb.y,
          wb.damage,
          wb.knockback,
          wb.splashRadius,
          wb.splashDamageRatio,
          wb.isCrit,
          monsters,
          wb.impactWord,
          wb.isGolden,
          true,
          wb
        );
      } else if (!wb.dead && wb.archetype !== 'mage_orb') {
        const dir = wb.getTravelDir();
        for (let j = 0; j < monsters.length; j++) {
          const m = monsters[j];
          if (!m.isAlive()) continue;
          const dist = Math.hypot(m.x - wb.x, m.getCenterY() - wb.y);
          if (dist <= wb.hitRadius + m.config.size * 0.42) {
            if (wb.registerHit(m.id)) {
              this.callbacks.onWordBulletHit?.();
              const wordForThisHit = !wb.wordPopped ? wb.impactWord : undefined;
              wb.wordPopped = true;
              this.applyMonsterHit(
                m,
                wb.damage,
                dir.x,
                dir.y,
                wb.knockback,
                wb.isCrit,
                wordForThisHit,
                wb.isGolden
              );
              this.maybeSpawnEchoRicochet(m, wb, monsters);
              if (wb.dead) break;
            }
          }
        }
      }

      if (wb.dead) {
        wb.destroy();
        this.wordBullets.splice(i, 1);
      }
    }

    // 4b. Update Enemy Pollen Projectiles (Pollen Wisp ranged attack)
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.sprite.position.set(Math.round(p.x), Math.round(p.y));
      p.sprite.rotation += dt * 4.5;

      const outOfBounds =
        p.age >= p.maxAge ||
        p.x < -20 ||
        p.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 20 ||
        p.y < -20 ||
        p.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 20;

      const hitHero =
        !this.player.dead &&
        Math.hypot(p.x - this.player.x, p.y - (this.player.y - 12)) <= 13;

      if (hitHero) {
        this.applyHeroDamage(p.damage, p.x, p.y);
        this.fx.spawnSparks(p.x, p.y, ['#FFD166', '#FFF1B8'], 6, 0.8);
      }

      if (hitHero || outOfBounds) {
        p.sprite.destroy();
        this.enemyProjectiles.splice(i, 1);
      }
    }

    // 5. Update Coins & magnet collection (Word Storm pulls ALL coins rapidly!)
    const stormActive = tornados.length > 0 && !this.player.dead;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (stormActive) {
        const dx = this.player.x - coin.x;
        const dy = this.player.y - 8 - coin.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const pull = 340 * dt;
          coin.x += (dx / dist) * Math.min(dist, pull);
          coin.y += (dy / dist) * Math.min(dist, pull);
        }
      }
      const collected = coin.update(
        dt,
        { x: this.player.x, y: this.player.y },
        !this.player.dead
      );
      if (collected) {
        this.collectedCoins += coin.value;
        this.audio.playCoin();
        this.fx.spawnSparks(
          this.player.x,
          this.player.y - 12,
          ['#FFD166', '#FFF8E7'],
          4,
          0.6
        );
        this.bus.emit('combat:coin_collected', {
          x: coin.x,
          y: coin.y,
          amount: coin.value,
        });
        coin.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  destroy(): void {
    this.reset();
  }
}
