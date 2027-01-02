import { Container, Graphics, Sprite } from 'pixi.js';
import { MONSTER_CONFIGS } from '@/config/monsters';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  BossSnapshot,
  GroundHazardReadonly,
  MonsterBubble,
  MonsterConfig,
  MonsterId,
  MonsterSpawnStyle,
  Vec2,
} from '@/game/core/types';
import { pickL, t } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';

export type MonsterState =
  | 'emerging'
  | 'chase'
  | 'telegraph'
  | 'strike'
  | 'cooldown'
  | 'dying';

export interface BossDiveLane {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  progress: number;
}

export interface BossQuestionItem {
  line: string;
  counterKeywords: string[];
}

export interface ConfigureBossOptions {
  isGuardian: boolean;
  hpMult: number;
  questions: BossQuestionItem[];
  locale?: LocaleCode;
  onBossShieldDeployed?: (
    boss: Monster,
    phase: number,
    question: BossQuestionItem
  ) => void;
  onBossShieldBroken?: (boss: Monster) => void;
  onBossDiveWarning?: (boss: Monster, lane: BossDiveLane) => void;
  onBossSummonParrots?: (x: number, y: number) => void;
}

export interface MonsterProjectileSpawn {
  textureKey: string;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  maxAge?: number;
  splitAtAge?: number;
  splitPattern?: 'plus' | 'cross';
  onHitSlowSec?: number;
}

export interface MonsterHazardSpawn {
  shape: 'circle' | 'capsule';
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius: number;
  telegraphSec: number;
  activeSec: number;
  damage: number;
  tickIntervalSec?: number;
  colorHex?: string;
}

export interface MonsterStrikeEvent {
  monster: Monster;
  impactX: number;
  impactY: number;
  reach: number;
  rangedProjectile?: {
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    speed: number;
    damage: number;
  };
  projectiles?: MonsterProjectileSpawn[];
  hazards?: MonsterHazardSpawn[];
}

export interface MonsterDamageResult {
  killed: boolean;
  dealt: number;
  wasStubborn: boolean;
  hitShield: boolean;
  shieldJustBroke: boolean;
  armorJustShattered?: boolean;
}

const EMERGE_DURATION_SEC = 0.55;
const TREASURE_LIFETIME_SEC = 12.0;

let nextMonsterUid = 1;

export class Monster {
  readonly id: string;
  readonly kind: MonsterId;
  readonly config: MonsterConfig;
  readonly container: Container;

  private readonly assets: AssetLoader;
  private readonly shadowSprite: Sprite;
  private readonly bodySprite: Sprite;
  private readonly stunSprite: Sprite;
  private readonly indicatorGfx: Graphics;
  private readonly hpBarGfx: Graphics;

  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dmgMult: number;
  speedMult: number;
  facing: 1 | -1 = -1;

  state: MonsterState = 'emerging';
  stateTimer = EMERGE_DURATION_SEC;
  dead = false;
  fledOffscreen = false;

  private readonly emergeStyle: MonsterSpawnStyle;

  // Stage 3: Bubble, defense break, stun, freeze, chill & speechless states
  bubble: MonsterBubble | null = null;
  brokenVulnerable = false;
  armorBroken = false;
  stunTimer = 0;
  freezeTimer = 0;
  chillTimer = 0;
  speechlessTimer = 0;

  // Stage 4: Topic elite, vine-bloom flee & Biome Boss state
  isTopicElite = false;
  isFleeing = false;
  fleeTargetX = 0;
  fleeTargetY = 0;

  isGuardian = false;
  shieldHp = 0;
  maxShieldHp = 0;
  bossPhase = 1;
  totalPhases = 3;
  bossQuestions: BossQuestionItem[] = [];
  private bossLocale: LocaleCode = 'en-US';

  private onBossShieldDeployed?: (
    boss: Monster,
    phase: number,
    question: BossQuestionItem
  ) => void;
  private onBossShieldBroken?: (boss: Monster) => void;
  private onBossDiveWarning?: (boss: Monster, lane: BossDiveLane) => void;
  private onBossSummonParrots?: (x: number, y: number) => void;

  private divePhase: 'none' | 'telegraph' | 'diving' | 'recover' = 'none';
  private divePhaseTimer = 0;
  private diveCooldownTimer: number = ENGINE_CONSTANTS.BOSS_DIVE_INTERVAL_SEC * 0.65;
  private diveLane: BossDiveLane | null = null;
  private diveHitDelivered = false;
  private summonTimer: number = ENGINE_CONSTANTS.BOSS_SUMMON_INTERVAL_SEC * 0.75;
  private bossMoveCycle = 0;
  private bossSpiralOffset = 0;

  private strikeOriginX = 0;
  private strikeOriginY = 0;
  private strikeTargetX = 0;
  private strikeTargetY = 0;
  private strikeHitDelivered = false;

  // Aim tracking & lock for sniper / lock_beam / mortar / dash_lane
  private aimAngle = 0;
  private aimLocked = false;
  private aimTargetX = 0;
  private aimTargetY = 0;

  // Treasure monster flee timer (escapes after 12s)
  private treasureElapsedSec = 0;

  private flashTimer = 0;
  private hurtTimer = 0;
  private knockX = 0;
  private knockY = 0;
  private statusPhase = 0;

  private breathPhase: number;
  private readonly breathSpeed: number;
  private walkPhase: number;
  private behaviorPhase: number;
  private specialTimer: number;
  private specialActiveTimer = 0;
  private flankSign: 1 | -1;

  constructor(
    assets: AssetLoader,
    kind: MonsterId,
    startX: number,
    startY: number,
    hpMult = 1,
    dmgMult = 1,
    speedMult = 1
  ) {
    this.id = `mon_${nextMonsterUid++}`;
    this.kind = kind;
    this.config = MONSTER_CONFIGS[kind];
    this.assets = assets;
    this.emergeStyle = this.config.spawnStyle ?? 'edge';

    this.x = startX;
    this.y = startY;
    this.maxHp = Math.max(1, Math.round(this.config.maxHp * Math.max(0.2, hpMult)));
    this.hp = this.maxHp;
    this.dmgMult = Math.max(0, dmgMult);
    this.speedMult = Math.max(0.6, Math.min(1.85, speedMult));

    // Randomized breathPhase so 30 monsters breathe out of phase
    this.breathPhase = Math.random() * Math.PI * 2;
    this.breathSpeed = (Math.PI * 2) / (1.8 + Math.random() * 0.6);
    this.walkPhase = Math.random() * Math.PI * 2;
    this.behaviorPhase = Math.random() * Math.PI * 2;
    this.specialTimer = 1.4 + Math.random() * 1.8;
    this.flankSign = Math.random() < 0.5 ? 1 : -1;

    this.container = new Container();
    this.container.position.set(Math.round(startX), Math.round(startY));
    this.container.zIndex = Math.round(startY);

    // Shadow scaled to monster footprint
    this.shadowSprite = new Sprite(assets.get('fx/foot_shadow'));
    this.shadowSprite.anchor.set(0.5, 0.5);
    this.shadowSprite.position.set(0, -1);
    this.shadowSprite.alpha = 0.45;
    const shadowWScale =
      this.config.size >= 80 ? 2.5 : this.config.size >= 40 ? 1.45 : 0.95;
    this.shadowSprite.scale.set(shadowWScale, 1);
    this.container.addChild(this.shadowSprite);

    // Body anchored at bottom-center (0.5, 0.95)
    this.bodySprite = new Sprite(assets.get(`monsters/${kind}_idle0`));
    this.bodySprite.anchor.set(0.5, 0.95);
    this.container.addChild(this.bodySprite);

    // Rotating stun / speechless question mark icon above head
    this.stunSprite = new Sprite(assets.get('fx/stun_question'));
    this.stunSprite.anchor.set(0.5, 0.5);
    this.stunSprite.position.set(0, -this.config.size - 10);
    this.stunSprite.visible = false;
    this.container.addChild(this.stunSprite);

    // Telegraph glint / warning indicator / emerging FX
    this.indicatorGfx = new Graphics();
    this.container.addChild(this.indicatorGfx);

    // Compact pixel HP bar (shown when damaged or elite/boss)
    this.hpBarGfx = new Graphics();
    this.container.addChild(this.hpBarGfx);
    this.redrawHpBar();
  }

  isAlive(): boolean {
    return !this.dead && !this.fledOffscreen && this.state !== 'dying' && this.hp > 0;
  }

  isEmerging(): boolean {
    return this.isAlive() && this.state === 'emerging';
  }

  getEmergingHazard(): GroundHazardReadonly | null {
    if (!this.isEmerging() || this.emergeStyle === 'edge') {
      return null;
    }
    return {
      id: `emerge_${this.id}`,
      shape: 'circle',
      x1: this.x,
      y1: this.y,
      radius: Math.max(20, Math.round(this.config.size * 0.72)),
      phase: 'telegraph',
      timeLeft: Math.max(0.05, this.stateTimer),
      totalDuration: EMERGE_DURATION_SEC,
      damage: this.config.contactDamage * Math.max(0.5, this.dmgMult),
    };
  }

  getCenterY(): number {
    return this.y - Math.round(this.config.size * 0.45);
  }

  /**
   * Death-rattle projectiles spawned when this monster dies (e.g. mushroom_goblin 4-way spores).
   */
  getDeathProjectiles(): MonsterProjectileSpawn[] {
    if (this.kind !== 'mushroom_goblin') {
      return [];
    }
    const speed = 78 * this.speedMult;
    const dmg = Math.max(
      1,
      Math.round((this.config.projectileDamage ?? 10) * Math.max(0.5, this.dmgMult))
    );
    const cy = this.getCenterY();
    const out: MonsterProjectileSpawn[] = [];
    for (let i = 0; i < 4; i++) {
      const ang = Math.PI * 0.25 + (i * Math.PI) / 2;
      out.push({
        textureKey: 'fx/proj_spore_orb',
        startX: this.x,
        startY: cy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        radius: 5,
        damage: dmg,
        maxAge: 2.2,
      });
    }
    return out;
  }

  attachBubble(bubble: MonsterBubble): void {
    if (!this.isAlive()) return;
    this.bubble = { ...bubble, monsterId: this.id };
  }

  clearBubble(): void {
    this.bubble = null;
  }

  isStubborn(): boolean {
    return Boolean(this.bubble?.stubborn);
  }

  startFlee(awayFromX: number, awayFromY: number): void {
    if (!this.isAlive() || this.isFleeing) return;
    this.isFleeing = true;
    this.bubble = null;
    this.stunTimer = 0;
    this.freezeTimer = 0;
    this.state = 'chase';
    this.stateTimer = 0;
    this.divePhase = 'none';
    this.diveLane = null;

    let dx = this.x - awayFromX;
    let dy = this.y - awayFromY;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      const ang = Math.random() * Math.PI * 2;
      dx = Math.cos(ang);
      dy = Math.sin(ang);
    } else {
      dx /= len;
      dy /= len;
    }

    this.fleeTargetX = this.x + dx * 460;
    this.fleeTargetY = this.y + dy * 460;
    this.facing = dx >= 0 ? 1 : -1;
    this.indicatorGfx.clear();
  }

  applyShaken(): void {
    if (!this.isAlive()) return;
    if (this.bubble) {
      this.bubble = { ...this.bubble, stubborn: false };
    }
    this.hp = Math.max(1, Math.ceil(this.hp * 0.5));
    this.flashTimer = 0.14;
    this.redrawHpBar();
  }

  configureBoss(opts: ConfigureBossOptions): void {
    this.isGuardian = opts.isGuardian;
    this.bossLocale = opts.locale ?? 'en-US';
    this.totalPhases = opts.isGuardian ? 1 : 3;
    this.bossPhase = 1;
    const baseHp = this.config.maxHp || 500;
    this.maxHp = opts.isGuardian
      ? Math.max(160, Math.round(baseHp * 0.65 * Math.max(0.5, opts.hpMult)))
      : Math.max(360, Math.round(baseHp * Math.max(0.75, opts.hpMult * 0.92)));
    this.hp = this.maxHp;

    this.bossQuestions =
      opts.questions.length > 0
        ? opts.questions.map((q) => ({
            line: q.line,
            counterKeywords: [...q.counterKeywords],
          }))
        : [
            {
              line: pickL(
                this.bossLocale,
                'Prove your core claim with real evidence!',
                '证明你的核心观点吧！'
              ),
              counterKeywords: pickL(
                this.bossLocale,
                ['core', 'because', 'facts', 'proof'],
                ['核心', '因为', '事实', '证明']
              ),
            },
          ];

    this.onBossShieldDeployed = opts.onBossShieldDeployed;
    this.onBossShieldBroken = opts.onBossShieldBroken;
    this.onBossDiveWarning = opts.onBossDiveWarning;
    this.onBossSummonParrots = opts.onBossSummonParrots;

    this.divePhase = 'none';
    this.divePhaseTimer = 0;
    this.diveLane = null;
    this.diveHitDelivered = false;
    this.bossMoveCycle = 0;
    this.bossSpiralOffset = 0;
    this.diveCooldownTimer = 3.8;
    this.summonTimer = ENGINE_CONSTANTS.BOSS_SUMMON_INTERVAL_SEC * 0.75;

    this.deployBossPhaseShield(1);
  }

  private deployBossPhaseShield(phase: number): void {
    this.bossPhase = phase;
    this.maxShieldHp = ENGINE_CONSTANTS.BOSS_SHIELD_HP;
    this.shieldHp = this.maxShieldHp;
    this.brokenVulnerable = false;

    const qIdx = Math.min(
      Math.max(0, phase - 1),
      Math.max(0, this.bossQuestions.length - 1)
    );
    const q = this.bossQuestions[qIdx] ?? {
      line: pickL(
        this.bossLocale,
        'Can you really refute my final challenge?',
        '你能反驳本王的质问吗？'
      ),
      counterKeywords: pickL(
        this.bossLocale,
        ['because', 'reason', 'logic', 'facts'],
        ['因为', '理由', '逻辑', '事实']
      ),
    };

    // Never attach blocking parchment bubbles over any Boss's head
    this.bubble = null;
    this.redrawHpBar();
    this.onBossShieldDeployed?.(this, phase, q);
  }

  forceBreakShield(
    stunSec: number = ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC
  ): boolean {
    if (!this.isAlive() || !this.config.isBoss || this.shieldHp <= 0) {
      return false;
    }
    this.shieldHp = 0;
    this.bubble = null;
    this.brokenVulnerable = true;
    this.stunTimer = Math.max(this.stunTimer, stunSec);
    this.divePhase = 'none';
    this.divePhaseTimer = 0;
    this.diveLane = null;
    this.diveHitDelivered = false;
    if (this.state === 'telegraph' || this.state === 'strike') {
      this.state = 'chase';
      this.stateTimer = 0;
    }
    this.redrawHpBar();
    this.onBossShieldBroken?.(this);
    return true;
  }

  getActiveDiveLane(): BossDiveLane | null {
    if (
      !this.isAlive() ||
      !this.diveLane ||
      (this.divePhase !== 'telegraph' && this.divePhase !== 'diving')
    ) {
      return null;
    }
    return this.diveLane;
  }

  getBossSnapshot(locale?: LocaleCode): BossSnapshot | null {
    if (!this.config.isBoss || !this.isAlive()) {
      return null;
    }
    const loc = locale ?? this.bossLocale;
    const baseName = pickL(loc, this.config.nameEn, this.config.name);
    return {
      name: this.isGuardian
        ? t(loc, 'engine.bossPhantom', { name: baseName })
        : baseName,
      isGuardian: this.isGuardian,
      hp: this.hp,
      maxHp: this.maxHp,
      shieldHp: this.shieldHp,
      maxShieldHp: this.maxShieldHp,
      phase: this.bossPhase,
      totalPhases: this.totalPhases,
      questionText: this.bubble?.text ?? null,
      questionKeywordHint: this.bubble?.counterKeywords[0] ?? null,
      stunned: this.stunTimer > 0,
    };
  }

  applyDefenseBreak(
    stunSec: number = ENGINE_CONSTANTS.DEFENSE_BREAK_STUN_SEC
  ): void {
    if (!this.isAlive()) return;
    if (this.config.isBoss && this.shieldHp > 0) {
      this.forceBreakShield(
        Math.max(stunSec, ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC)
      );
      return;
    }
    this.bubble = null;
    this.brokenVulnerable = true;
    this.stunTimer = Math.max(this.stunTimer, stunSec);
    if (this.state === 'telegraph' || this.state === 'strike') {
      this.state = 'chase';
      this.stateTimer = 0;
    }
    this.redrawHpBar();
  }

  applyChill(sec: number): void {
    if (!this.isAlive()) return;
    this.chillTimer = Math.max(this.chillTimer, sec);
  }

  applyFreeze(sec: number): void {
    if (!this.isAlive()) return;
    this.freezeTimer = Math.max(this.freezeTimer, sec);
    if (this.divePhase === 'telegraph' || this.divePhase === 'diving') {
      this.divePhase = 'none';
      this.diveLane = null;
    }
    if (this.state === 'telegraph' || this.state === 'strike') {
      this.state = 'chase';
      this.stateTimer = 0;
    }
  }

  applySpeechless(sec: number): void {
    if (!this.isAlive()) return;
    this.speechlessTimer = Math.max(this.speechlessTimer, sec);
  }

  takeDamage(
    amount: number,
    knockDirX: number,
    knockDirY: number,
    knockForce: number,
    isCrit: boolean,
    breakVulnMult: number = ENGINE_CONSTANTS.DEFENSE_BREAK_VULN_MULT
  ): MonsterDamageResult {
    if (!this.isAlive()) {
      return {
        killed: false,
        dealt: 0,
        wasStubborn: false,
        hitShield: false,
        shieldJustBroke: false,
      };
    }

    // Boss shield absorbs ALL incoming damage while active (body immune!)
    if (this.config.isBoss && this.shieldHp > 0) {
      const shieldDealt = Math.max(1, Math.round(amount));
      this.shieldHp = Math.max(0, this.shieldHp - shieldDealt);
      this.flashTimer = ENGINE_CONSTANTS.MONSTER_FLASH_SEC;
      this.hurtTimer = 0.14;

      let shieldJustBroke = false;
      if (this.shieldHp <= 0) {
        shieldJustBroke = true;
        this.bubble = null;
        this.brokenVulnerable = true;
        this.stunTimer = Math.max(
          this.stunTimer,
          ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC
        );
        this.divePhase = 'none';
        this.divePhaseTimer = 0;
        this.diveLane = null;
        this.diveHitDelivered = false;
        if (this.state === 'telegraph' || this.state === 'strike') {
          this.state = 'chase';
          this.stateTimer = 0;
        }
        this.onBossShieldBroken?.(this);
      }

      this.redrawHpBar();
      return {
        killed: false,
        dealt: shieldDealt,
        wasStubborn: false,
        hitShield: true,
        shieldJustBroke,
      };
    }

    const wasStubborn = this.isStubborn();
    let effectiveAmount = amount;
    let armorJustShattered = false;

    // Slight spawn protection during 0.55s emerging animation
    if (this.state === 'emerging') {
      effectiveAmount *= 0.6;
    }

    // Thorn Beetle armored carapace (-25% normal damage; crit/break shatters carapace!)
    if (
      this.kind === 'thorn_beetle' &&
      !this.armorBroken &&
      !this.brokenVulnerable
    ) {
      if (isCrit) {
        this.armorBroken = true;
        armorJustShattered = true;
      } else {
        effectiveAmount *= 0.75;
      }
    }

    if (wasStubborn) {
      effectiveAmount *= ENGINE_CONSTANTS.STUBBORN_DAMAGE_MULT;
    }
    if (this.brokenVulnerable) {
      effectiveAmount *= breakVulnMult;
    }
    if (this.speechlessTimer > 0) {
      effectiveAmount *= 1.25;
    }

    const dealt = Math.max(1, Math.round(effectiveAmount));
    this.hp = Math.max(0, this.hp - dealt);
    this.flashTimer = ENGINE_CONSTANTS.MONSTER_FLASH_SEC;
    this.hurtTimer = 0.22;

    if (this.state !== 'emerging') {
      const resist = this.config.isBoss
        ? 0.25
        : this.config.isElite
          ? 0.5
          : this.config.isTreasure
            ? 0.4
            : 1.0;
      const stubbornKbMult = wasStubborn ? 0.5 : 1.0;
      const force =
        knockForce * (isCrit ? 1.35 : 1.0) * resist * stubbornKbMult;
      const len = Math.max(0.001, Math.hypot(knockDirX, knockDirY));
      this.knockX += (knockDirX / len) * force;
      this.knockY += (knockDirY / len) * force;
    }

    // Generalized 3-phase automatic Boss shield deployment at <66% (Phase 2) & <33% (Phase 3)
    if (
      this.config.isBoss &&
      !this.isGuardian &&
      this.hp > 0 &&
      this.shieldHp <= 0
    ) {
      const ratio = this.hp / Math.max(1, this.maxHp);
      if (this.bossPhase < 2 && ratio < 0.66) {
        this.deployBossPhaseShield(2);
      } else if (this.bossPhase < 3 && ratio < 0.33) {
        this.deployBossPhaseShield(3);
      }
    }

    this.redrawHpBar();

    if (this.hp <= 0) {
      this.bubble = null;
      this.divePhase = 'none';
      this.diveLane = null;
      this.state = 'dying';
      this.stateTimer = ENGINE_CONSTANTS.MONSTER_DEATH_POP_SEC;
      this.stunSprite.visible = false;
      this.indicatorGfx.clear();
      this.hpBarGfx.clear();
      return {
        killed: true,
        dealt,
        wasStubborn,
        hitShield: false,
        shieldJustBroke: false,
        armorJustShattered,
      };
    }

    return {
      killed: false,
      dealt,
      wasStubborn,
      hitShield: false,
      shieldJustBroke: false,
      armorJustShattered,
    };
  }

  private redrawHpBar(): void {
    this.hpBarGfx.clear();
    if (!this.isAlive()) return;
    const show =
      this.hp < this.maxHp ||
      this.shieldHp > 0 ||
      Boolean(this.config.isElite || this.config.isBoss || this.config.isTreasure);
    if (!show) return;

    const barW = this.config.isBoss
      ? 68
      : this.config.size >= 40
        ? 28
        : this.config.isTreasure
          ? 24
          : 18;
    const barH = this.config.isBoss ? 6 : 3;
    const bx = -Math.round(barW / 2);
    const by = -this.config.size - (this.config.isBoss ? 7 : 5);
    const ratio = Math.max(0, Math.min(1, this.hp / Math.max(1, this.maxHp)));

    this.hpBarGfx
      .rect(bx - 1, by - 1, barW + 2, barH + 2)
      .fill(
        this.brokenVulnerable || this.config.isTreasure
          ? 0xffd166
          : this.config.isBoss
            ? 0x5a3d30
            : 0x3b2621
      );
    this.hpBarGfx.rect(bx, by, barW, barH).fill(0x1f2a22);
    if (ratio > 0) {
      const fillW = Math.max(1, Math.round(barW * ratio));
      const fillColor = this.config.isTreasure
        ? 0xffd166
        : this.config.isBoss
          ? 0xd9584e
          : this.config.isElite
            ? 0xe07a3a
            : ratio < 0.35
              ? 0xd9584e
              : 0x86ae4c;
      this.hpBarGfx.rect(bx, by, fillW, barH).fill(fillColor);
      if (this.config.isBoss) {
        this.hpBarGfx.rect(bx, by, fillW, 2).fill(0xf08a6e);
      }
    }

    // Thorn Beetle intact carapace indicator pip
    if (
      this.kind === 'thorn_beetle' &&
      !this.armorBroken &&
      !this.brokenVulnerable
    ) {
      this.hpBarGfx.rect(bx, by - 2, barW, 1).fill(0xa9d8ec);
    }

    // Generalized Boss bright sky/gold shield bar stacked neatly above HP bar
    if (this.config.isBoss && this.shieldHp > 0 && this.maxShieldHp > 0) {
      const sRatio = Math.max(0, Math.min(1, this.shieldHp / this.maxShieldHp));
      const sBarH = 4;
      const sby = by - sBarH - 2;
      this.hpBarGfx
        .rect(bx - 1, sby - 1, barW + 2, sBarH + 2)
        .fill(0x3b2621);
      this.hpBarGfx.rect(bx, sby, barW, sBarH).fill(0x1f2a22);
      this.hpBarGfx
        .rect(bx, sby, Math.max(1, Math.round(barW * sRatio)), sBarH)
        .fill(0xa9d8ec);
      this.hpBarGfx
        .rect(bx, sby, Math.max(1, Math.round(barW * sRatio)), 1)
        .fill(0xffd166);
    }
  }

  private getScaledProjDamage(fallback = 10): number {
    const base = this.config.projectileDamage ?? this.config.contactDamage ?? fallback;
    return Math.max(1, Math.round(base * Math.max(0.4, this.dmgMult)));
  }

  private getScaledProjSpeed(fallback = 105): number {
    return (this.config.projectileSpeed ?? fallback) * this.speedMult;
  }

  private renderEmergingState(dt: number, dxToPlayer: number): void {
    this.stateTimer -= dt;
    if (Math.abs(dxToPlayer) >= 2) {
      this.facing = dxToPlayer >= 0 ? 1 : -1;
    }

    const p = Math.max(
      0,
      Math.min(1, 1 - Math.max(0, this.stateTimer) / EMERGE_DURATION_SEC)
    );
    const easeOut = 1 - (1 - p) * (1 - p);

    this.indicatorGfx.clear();
    this.stunSprite.visible = false;

    const shadowBaseX =
      this.config.size >= 80 ? 2.5 : this.config.size >= 40 ? 1.45 : 0.95;

    let offsetY = 0;
    let scaleX = this.facing;
    let scaleY = 1;
    let alpha = 1;
    let rot = 0;

    if (this.emergeStyle === 'burrow') {
      // Ground crack lines + vibrating dirt mound + soil splash particles
      const shake = Math.sin(p * Math.PI * 12) * (1 - p) * 2.2;
      const moundR = 9 + Math.round(this.config.size * 0.25);
      this.indicatorGfx
        .ellipse(Math.round(shake), -1, moundR, Math.round(moundR * 0.45))
        .fill({ color: 0x5a3d2b, alpha: 0.78 * (1 - p * 0.45) });
      // Crack lines
      this.indicatorGfx
        .moveTo(-moundR - 3, 0)
        .lineTo(-4, -3)
        .lineTo(5, 2)
        .lineTo(moundR + 3, -1)
        .stroke({ width: 1.5, color: 0x2a1a14, alpha: 0.85 * (1 - p * 0.35) });
      // Flying soil lumps
      for (let i = 0; i < 4; i++) {
        const dir = i % 2 === 0 ? -1 : 1;
        const spread = (6 + i * 4) * p * dir;
        const arcY = -Math.sin(p * Math.PI) * (14 + (i % 3) * 6);
        this.indicatorGfx
          .rect(Math.round(spread), Math.round(arcY - 2), 3, 3)
          .fill({ color: i % 2 === 0 ? 0x8a6244 : 0xdfc9a4, alpha: 1 - p * 0.65 });
      }
      offsetY = (1 - easeOut) * 10;
      scaleY = 0.25 + easeOut * 0.75;
      scaleX = this.facing * (0.72 + easeOut * 0.28);
      alpha = 0.45 + easeOut * 0.55;
      this.shadowSprite.scale.set(shadowBaseX * (0.5 + p * 0.5), 0.5 + p * 0.5);
    } else if (this.emergeStyle === 'bloom') {
      // Bioluminescent cyan/pink spore rings expanding on the ground
      const rOuter = (10 + this.config.size * 0.45) * (0.35 + easeOut * 0.85);
      const rInner = rOuter * 0.62;
      this.indicatorGfx
        .ellipse(0, -1, rOuter, rOuter * 0.48)
        .stroke({ width: 2, color: 0x9be0d8, alpha: 0.9 * (1 - p * 0.45) });
      this.indicatorGfx
        .ellipse(0, -1, rInner, rInner * 0.48)
        .stroke({ width: 1.5, color: 0xe07a8e, alpha: 0.85 * (1 - p * 0.35) });
      // Floating spore motes
      for (let i = 0; i < 4; i++) {
        const ang = p * 3.5 + (i * Math.PI) / 2;
        const sx = Math.cos(ang) * rInner;
        const sy = -4 - p * 16 + Math.sin(ang) * 4;
        this.indicatorGfx
          .rect(Math.round(sx), Math.round(sy), 2, 2)
          .fill({ color: i % 2 === 0 ? 0x9be0d8 : 0xf7b3be, alpha: 1 - p * 0.5 });
      }
      const bloomScale = p < 0.75 ? 0.22 + (p / 0.75) * 0.88 : 1.1 - ((p - 0.75) / 0.25) * 0.1;
      scaleX = this.facing * bloomScale;
      scaleY = bloomScale;
      alpha = 0.35 + easeOut * 0.65;
      this.shadowSprite.scale.set(shadowBaseX * (0.3 + p * 0.7), 0.3 + p * 0.7);
    } else if (this.emergeStyle === 'drop') {
      // Expanding ground shadow + swooping down from y - 68
      const shadowScale = 0.25 + p * 0.75;
      this.shadowSprite.scale.set(shadowBaseX * shadowScale, shadowScale);
      const ringR = Math.max(8, Math.round(this.config.size * 0.42 * (1.2 - p * 0.4)));
      this.indicatorGfx
        .ellipse(0, -1, ringR, ringR * 0.45)
        .stroke({ width: 1.5, color: 0xffd166, alpha: 0.65 * (1 - p * 0.35) });
      const dropH = (1 - p * p) * 68;
      offsetY = -dropH;
      if (p > 0.85) {
        const landP = (p - 0.85) / 0.15;
        scaleX = this.facing * (1 + Math.sin(landP * Math.PI) * 0.16);
        scaleY = 1 - Math.sin(landP * Math.PI) * 0.16;
      } else {
        scaleX = this.facing * 0.92;
        scaleY = 1.08;
      }
      alpha = Math.min(1, 0.35 + p * 1.1);
    } else {
      // Classic fast edge run-in
      const hop = Math.abs(Math.sin(p * Math.PI * 3)) * 4;
      offsetY = -hop;
      alpha = 0.35 + easeOut * 0.65;
      rot = Math.sin(p * Math.PI * 3) * 0.1;
      this.shadowSprite.scale.set(shadowBaseX, 1);
    }

    const bodyTex =
      this.flashTimer > 0
        ? `monsters/${this.kind}_flash`
        : `monsters/${this.kind}_idle0`;
    this.bodySprite.texture = this.assets.get(bodyTex);
    this.bodySprite.tint = 0xffffff;
    this.bodySprite.alpha = alpha;
    this.bodySprite.position.set(0, Math.round(offsetY));
    this.bodySprite.rotation = rot;
    this.bodySprite.scale.set(scaleX, scaleY);
    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.zIndex = Math.round(this.y);

    if (this.stateTimer <= 0) {
      this.state = 'chase';
      this.stateTimer = 0;
      this.bodySprite.alpha = 1;
      this.indicatorGfx.clear();
    }
  }

  private updateBossSpecials(
    dt: number,
    playerPos: Vec2,
    playerAlive: boolean,
    dxToPlayer: number,
    dyToPlayer: number,
    distToPlayer: number,
    onStrikeImpact: (evt: MonsterStrikeEvent) => void
  ): boolean {
    // Shield aura visualization for all 3 Biome Bosses
    if (this.shieldHp > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.statusPhase * 5.2);
      this.indicatorGfx
        .ellipse(0, -34, 38, 30)
        .stroke({
          width: 2,
          color: pulse > 0.5 ? 0xa9d8ec : 0xffd166,
          alpha: 0.55 + pulse * 0.25,
        });
    }

    // Periodic biome minion summon when alive & not mid-dive
    if (playerAlive && this.divePhase === 'none') {
      this.summonTimer -= dt;
      if (this.summonTimer <= 0) {
        this.summonTimer = ENGINE_CONSTANTS.BOSS_SUMMON_INTERVAL_SEC;
        this.onBossSummonParrots?.(this.x, this.y);
      }
    }

    // Boss special rotation cooldown (differentiated across Hive Queen, Mycelium Matriarch, Owl King)
    if (this.divePhase === 'none') {
      if (playerAlive && this.state === 'chase') {
        this.diveCooldownTimer -= dt;
        if (this.diveCooldownTimer <= 0) {
          const moveIdx = this.bossMoveCycle % 3;
          this.bossMoveCycle += 1;
          this.diveCooldownTimer = this.bossPhase >= 3 ? 5.2 : 6.4;

          if (this.kind === 'hive_queen') {
            if (moveIdx === 0) {
              // Spiral Stinger Ring (10 needles)
              this.bossSpiralOffset += 0.35;
              const speed = this.getScaledProjSpeed(112);
              const dmg = this.getScaledProjDamage(16);
              const cy = this.getCenterY();
              const projs: MonsterProjectileSpawn[] = [];
              for (let i = 0; i < 10; i++) {
                const ang = this.bossSpiralOffset + (i * Math.PI * 2) / 10;
                projs.push({
                  textureKey: 'fx/proj_stinger',
                  startX: this.x,
                  startY: cy,
                  vx: Math.cos(ang) * speed,
                  vy: Math.sin(ang) * speed,
                  radius: 5,
                  damage: dmg,
                  maxAge: 2.6,
                });
              }
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: cy,
                reach: 0,
                projectiles: projs,
              });
              this.state = 'cooldown';
              this.stateTimer = 0.85;
              return false;
            }
            if (moveIdx === 1) {
              // Acid Rain (3 acid pools around player & arena)
              const dmg = this.getScaledProjDamage(15);
              const hazards: MonsterHazardSpawn[] = [
                {
                  shape: 'circle',
                  x1: playerPos.x,
                  y1: playerPos.y,
                  radius: 30,
                  telegraphSec: 0.85,
                  activeSec: 3.0,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#86AE4C',
                },
                {
                  shape: 'circle',
                  x1: Math.max(160, Math.min(480, playerPos.x + 64)),
                  y1: Math.max(124, Math.min(256, playerPos.y - 26)),
                  radius: 26,
                  telegraphSec: 0.95,
                  activeSec: 3.0,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#86AE4C',
                },
                {
                  shape: 'circle',
                  x1: Math.max(160, Math.min(480, playerPos.x - 64)),
                  y1: Math.max(124, Math.min(256, playerPos.y + 24)),
                  radius: 26,
                  telegraphSec: 1.05,
                  activeSec: 3.0,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#86AE4C',
                },
              ];
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: this.getCenterY(),
                reach: 0,
                hazards,
              });
              this.state = 'cooldown';
              this.stateTimer = 0.9;
              return false;
            }
            // moveIdx === 2 -> falls through to Royal Dive!
          } else if (this.kind === 'mycelium_matriarch') {
            if (moveIdx === 0) {
              // 6 Splitting Spore Orbs
              const speed = this.getScaledProjSpeed(78);
              const dmg = this.getScaledProjDamage(16);
              const cy = this.getCenterY();
              const baseAng = Math.atan2(dyToPlayer, dxToPlayer);
              const projs: MonsterProjectileSpawn[] = [];
              for (let i = 0; i < 6; i++) {
                const ang = baseAng + (i * Math.PI * 2) / 6;
                projs.push({
                  textureKey: 'fx/proj_spore_orb',
                  startX: this.x,
                  startY: cy,
                  vx: Math.cos(ang) * speed,
                  vy: Math.sin(ang) * speed,
                  radius: 7,
                  damage: dmg,
                  maxAge: 2.2,
                  splitAtAge: 1.15,
                  splitPattern: 'cross',
                });
              }
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: cy,
                reach: 0,
                projectiles: projs,
              });
              this.state = 'cooldown';
              this.stateTimer = 1.0;
              return false;
            }
            if (moveIdx === 1) {
              // Crossed Mycelium Lasers (2 capsule beams)
              const dmg = this.getScaledProjDamage(18);
              const cy = this.getCenterY();
              const baseAng = Math.atan2(playerPos.y - cy, playerPos.x - this.x);
              const hazards: MonsterHazardSpawn[] = [-0.28, 0.28].map((off) => {
                const a = baseAng + off;
                return {
                  shape: 'capsule' as const,
                  x1: this.x,
                  y1: cy,
                  x2: this.x + Math.cos(a) * 240,
                  y2: cy + Math.sin(a) * 240,
                  radius: 12,
                  telegraphSec: 0.85,
                  activeSec: 0.55,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#E07A8E',
                };
              });
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: cy,
                reach: 0,
                hazards,
              });
              this.state = 'cooldown';
              this.stateTimer = 1.0;
              return false;
            }
            // moveIdx === 2: Spore Spike Circles (4 bursts)
            const dmg = this.getScaledProjDamage(17);
            const hazards: MonsterHazardSpawn[] = [];
            for (let i = 0; i < 4; i++) {
              const ang = (i * Math.PI) / 2 + 0.4;
              const dist = i === 0 ? 0 : 54;
              hazards.push({
                shape: 'circle',
                x1: Math.max(150, Math.min(490, playerPos.x + Math.cos(ang) * dist)),
                y1: Math.max(118, Math.min(258, playerPos.y + Math.sin(ang) * dist * 0.72)),
                radius: 26,
                telegraphSec: 0.8 + i * 0.08,
                activeSec: 0.45,
                damage: dmg,
                tickIntervalSec: 0.55,
                colorHex: '#9BE0D8',
              });
            }
            onStrikeImpact({
              monster: this,
              impactX: this.x,
              impactY: this.getCenterY(),
              reach: 0,
              hazards,
            });
            this.state = 'cooldown';
            this.stateTimer = 1.0;
            return false;
          } else {
            // Owl King (Cloudtop Aerie Boss)
            if (moveIdx === 1) {
              // 7-Blade Feather Barrage
              const speed = this.getScaledProjSpeed(136);
              const dmg = this.getScaledProjDamage(16);
              const cy = this.getCenterY();
              const baseAng = Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
              const projs: MonsterProjectileSpawn[] = [];
              for (let i = -3; i <= 3; i++) {
                const a = baseAng + i * 0.16;
                projs.push({
                  textureKey: 'fx/proj_feather',
                  startX: this.x,
                  startY: cy,
                  vx: Math.cos(a) * speed,
                  vy: Math.sin(a) * speed,
                  radius: 5,
                  damage: dmg,
                  maxAge: 2.3,
                });
              }
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: cy,
                reach: 0,
                projectiles: projs,
              });
              this.state = 'cooldown';
              this.stateTimer = 0.85;
              return false;
            }
            if (moveIdx === 2) {
              // Storm Thunder Circles + Locked Gale Laser
              const dmg = this.getScaledProjDamage(18);
              const cy = this.getCenterY();
              const ang = Math.atan2(playerPos.y - cy, playerPos.x - this.x);
              const hazards: MonsterHazardSpawn[] = [
                {
                  shape: 'capsule',
                  x1: this.x,
                  y1: cy,
                  x2: this.x + Math.cos(ang) * 250,
                  y2: cy + Math.sin(ang) * 250,
                  radius: 12,
                  telegraphSec: 0.8,
                  activeSec: 0.45,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#4F81BD',
                },
                {
                  shape: 'circle',
                  x1: Math.max(165, Math.min(475, playerPos.x + 56)),
                  y1: Math.max(116, Math.min(256, playerPos.y - 20)),
                  radius: 26,
                  telegraphSec: 0.78,
                  activeSec: 0.45,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#9BE0D8',
                },
                {
                  shape: 'circle',
                  x1: Math.max(165, Math.min(475, playerPos.x - 56)),
                  y1: Math.max(116, Math.min(256, playerPos.y + 20)),
                  radius: 26,
                  telegraphSec: 0.88,
                  activeSec: 0.45,
                  damage: dmg,
                  tickIntervalSec: 0.55,
                  colorHex: '#9BE0D8',
                },
              ];
              onStrikeImpact({
                monster: this,
                impactX: this.x,
                impactY: cy,
                reach: 0,
                hazards,
              });
              this.state = 'cooldown';
              this.stateTimer = 0.9;
              return false;
            }
            // moveIdx === 0 -> falls through to Crimson Dive!
          }

          // Start Crimson Dive (Owl King & Hive Queen)
          this.divePhase = 'telegraph';
          this.divePhaseTimer = ENGINE_CONSTANTS.BOSS_DIVE_TELEGRAPH_SEC;
          this.diveHitDelivered = false;

          const dLen = Math.max(1, distToPlayer);
          const dirX = dxToPlayer / dLen;
          const dirY = dyToPlayer / dLen;
          const travel = Math.min(230, Math.max(115, distToPlayer + 48));
          const tx = Math.max(170, Math.min(470, this.x + dirX * travel));
          const ty = Math.max(116, Math.min(262, this.y + dirY * travel));

          this.diveLane = {
            x1: this.x,
            y1: this.y,
            x2: tx,
            y2: ty,
            progress: 0,
          };
          if (Math.abs(tx - this.x) > 4) {
            this.facing = tx >= this.x ? 1 : -1;
          }
          this.onBossDiveWarning?.(this, this.diveLane);
        }
      }
      return false;
    }

    let bodyTexKey = `monsters/${this.kind}_idle0`;
    let bodyTint = 0xffffff;
    let hop = 0;
    let rot = 0;
    let scaleX: number = this.facing;
    let scaleY = 1;

    if (this.divePhase === 'telegraph') {
      this.divePhaseTimer -= dt;
      const p =
        1 -
        Math.max(0, this.divePhaseTimer) /
          Math.max(0.05, ENGINE_CONSTANTS.BOSS_DIVE_TELEGRAPH_SEC);
      if (this.diveLane) {
        this.diveLane.progress = p;
      }
      hop = 12 + p * 18;
      rot = -this.facing * (0.15 + p * 0.2);
      scaleX = this.facing * (1 + p * 0.08);
      scaleY = 1 + p * 0.06;
      this.indicatorGfx
        .rect(-3, -this.config.size - 16, 6, 8)
        .fill(0xd9584e);
      this.indicatorGfx
        .rect(-3, -this.config.size - 6, 6, 3)
        .fill(0xffd166);

      if (this.divePhaseTimer <= 0) {
        this.divePhase = 'diving';
        this.divePhaseTimer = 0.34;
        if (this.diveLane) {
          this.diveLane.progress = 1;
        }
      }
    } else if (this.divePhase === 'diving') {
      this.divePhaseTimer -= dt;
      const p = 1 - Math.max(0, this.divePhaseTimer) / 0.34;
      bodyTexKey = `monsters/${this.kind}_attack`;
      if (this.diveLane) {
        this.x = this.diveLane.x1 + (this.diveLane.x2 - this.diveLane.x1) * p;
        this.y = this.diveLane.y1 + (this.diveLane.y2 - this.diveLane.y1) * p;
      }
      hop = Math.max(0, (1 - p) * 14);
      rot = this.facing * 0.28;
      scaleX = this.facing * 1.14;
      scaleY = 0.9;

      const dNow = Math.hypot(playerPos.x - this.x, playerPos.y - this.y);
      if (!this.diveHitDelivered && (dNow <= 34 || p >= 0.6)) {
        this.diveHitDelivered = true;
        // Landing burst fan
        const cy = this.getCenterY();
        const baseAng = Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
        const tex =
          this.kind === 'hive_queen' ? 'fx/proj_stinger' : 'fx/proj_feather';
        const spd = this.getScaledProjSpeed(120);
        const dmg = this.getScaledProjDamage(16);
        const projs: MonsterProjectileSpawn[] = [];
        for (let i = -2; i <= 2; i++) {
          const a = baseAng + i * 0.22;
          projs.push({
            textureKey: tex,
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            radius: 5,
            damage: dmg,
            maxAge: 2.0,
          });
        }
        onStrikeImpact({
          monster: this,
          impactX: this.x,
          impactY: this.y,
          reach: 38,
          projectiles: projs,
        });
      }

      if (this.divePhaseTimer <= 0) {
        this.divePhase = 'recover';
        this.divePhaseTimer = 0.45;
        this.diveLane = null;
      }
    } else if (this.divePhase === 'recover') {
      this.divePhaseTimer -= dt;
      scaleY = 0.94 + Math.sin(this.breathPhase) * 0.03;
      if (this.divePhaseTimer <= 0) {
        this.divePhase = 'none';
      }
    }

    if (this.flashTimer > 0) {
      bodyTexKey = `monsters/${this.kind}_flash`;
      bodyTint = 0xffffff;
    }
    this.bodySprite.texture = this.assets.get(bodyTexKey);
    this.bodySprite.tint = bodyTint;
    this.bodySprite.position.set(0, Math.round(-hop));
    this.bodySprite.rotation = rot;
    this.bodySprite.scale.set(scaleX, scaleY);

    const hopScale = Math.max(0.65, 1 - hop * 0.015);
    this.shadowSprite.scale.set(2.5 * hopScale, hopScale);
    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.zIndex = Math.round(this.y);
    return true;
  }

  private emitPatternStrike(
    playerPos: Vec2,
    lungeOffsetX: number,
    lungeOffsetY: number,
    onStrikeImpact: (evt: MonsterStrikeEvent) => void
  ): void {
    const pattern = this.config.attackPattern ?? 'melee';
    const cy = this.getCenterY();
    const tex = this.config.projectileTexture ?? 'fx/proj_pollen';
    const speed = this.getScaledProjSpeed(110);
    const dmg = this.getScaledProjDamage(10);

    if (pattern === 'aimed_bolt') {
      const ang = this.aimLocked
        ? this.aimAngle
        : Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
      const projs: MonsterProjectileSpawn[] = [];
      if (this.kind === 'pollen_wisp') {
        // 3-round staggered burst
        const offsets = [-0.07, 0, 0.07];
        const spdMults = [0.86, 1.0, 1.14];
        for (let i = 0; i < 3; i++) {
          const a = ang + offsets[i];
          const s = speed * spdMults[i];
          projs.push({
            textureKey: tex,
            startX: this.x + Math.cos(a) * 6,
            startY: cy + Math.sin(a) * 6,
            vx: Math.cos(a) * s,
            vy: Math.sin(a) * s,
            radius: 5,
            damage: dmg,
            maxAge: 2.5,
          });
        }
      } else if (this.kind === 'cloud_crow') {
        // Parallel dual feather blades
        const px = -Math.sin(ang);
        const py = Math.cos(ang);
        for (const side of [-7, 7]) {
          projs.push({
            textureKey: 'fx/proj_feather',
            startX: this.x + px * side,
            startY: cy + py * side,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            radius: 5,
            damage: dmg,
            maxAge: 2.4,
          });
        }
      } else {
        // sting_wasp sniper bolt or generic aimed bolt
        projs.push({
          textureKey: tex,
          startX: this.x + Math.cos(ang) * 8,
          startY: cy + Math.sin(ang) * 8,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          radius: 5,
          damage: dmg,
          maxAge: 2.4,
        });
      }
      onStrikeImpact({
        monster: this,
        impactX: this.x,
        impactY: cy,
        reach: 0,
        projectiles: projs,
      });
      return;
    }

    if (pattern === 'fan_spread') {
      const baseAng = Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
      const projs: MonsterProjectileSpawn[] = [];
      let meleeReach = 0;

      if (this.kind === 'thorn_spider') {
        // 3-way slowing web fan
        for (const off of [-0.32, 0, 0.32]) {
          const a = baseAng + off;
          projs.push({
            textureKey: 'fx/proj_web',
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 6,
            damage: dmg,
            maxAge: 2.4,
            onHitSlowSec: 1.6,
          });
        }
      } else if (this.kind === 'vine_bat') {
        // 2-way wide sonic wave
        for (const off of [-0.28, 0.28]) {
          const a = baseAng + off;
          projs.push({
            textureKey: 'fx/proj_spore_orb',
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 6,
            damage: dmg,
            maxAge: 2.2,
          });
        }
      } else if (this.kind === 'hornet_heckler') {
        // 5-needle fan + swoop lunge
        for (const off of [-0.44, -0.22, 0, 0.22, 0.44]) {
          const a = baseAng + off;
          projs.push({
            textureKey: 'fx/proj_stinger',
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 5,
            damage: dmg,
            maxAge: 2.3,
          });
        }
        meleeReach = 40;
      } else if (this.kind === 'brood_mantis') {
        // Dual crossed crescent waves
        const specs = [
          { off: -0.14, mult: 1.05, lateral: 8 },
          { off: 0.14, mult: 1.05, lateral: -8 },
          { off: -0.34, mult: 0.84, lateral: -6 },
          { off: 0.34, mult: 0.84, lateral: 6 },
        ];
        const px = -Math.sin(baseAng);
        const py = Math.cos(baseAng);
        for (const s of specs) {
          const a = baseAng + s.off;
          projs.push({
            textureKey: 'fx/proj_stinger',
            startX: this.x + px * s.lateral,
            startY: cy + py * s.lateral,
            vx: Math.cos(a) * speed * s.mult,
            vy: Math.sin(a) * speed * s.mult,
            radius: 6,
            damage: dmg,
            maxAge: 2.2,
          });
        }
      } else {
        for (const off of [-0.26, 0, 0.26]) {
          const a = baseAng + off;
          projs.push({
            textureKey: tex,
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 5,
            damage: dmg,
            maxAge: 2.3,
          });
        }
      }

      onStrikeImpact({
        monster: this,
        impactX: this.x + lungeOffsetX,
        impactY: this.y + lungeOffsetY - 4,
        reach: meleeReach,
        projectiles: projs,
      });
      return;
    }

    if (pattern === 'mortar_zone') {
      const tx = Math.max(125, Math.min(515, this.aimTargetX || playerPos.x));
      const ty = Math.max(108, Math.min(266, this.aimTargetY || playerPos.y));
      const isAcid = this.kind === 'acid_grub';
      onStrikeImpact({
        monster: this,
        impactX: tx,
        impactY: ty,
        reach: 0,
        hazards: [
          {
            shape: 'circle',
            x1: tx,
            y1: ty,
            radius: isAcid ? 30 : 28,
            telegraphSec: isAcid ? 0.85 : 0.75,
            activeSec: isAcid ? 3.0 : 0.45,
            damage: dmg,
            tickIntervalSec: 0.55,
            colorHex: isAcid ? '#86AE4C' : '#9BE0D8',
          },
        ],
      });
      return;
    }

    if (pattern === 'dash_lane') {
      const baseAng = this.aimLocked
        ? this.aimAngle
        : Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
      if (this.kind === 'root_golem') {
        // Ground slam + 3 radial shockwaves
        const projs: MonsterProjectileSpawn[] = [];
        for (const off of [-0.45, 0, 0.45]) {
          const a = baseAng + off;
          projs.push({
            textureKey: 'fx/proj_spore_orb',
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 8,
            damage: dmg,
            maxAge: 2.2,
          });
        }
        onStrikeImpact({
          monster: this,
          impactX: this.x + lungeOffsetX,
          impactY: this.y + lungeOffsetY,
          reach: 44,
          projectiles: projs,
        });
      } else if (this.kind === 'sky_griffin') {
        // Long dive + 3 feather wind blades
        const projs: MonsterProjectileSpawn[] = [];
        for (const off of [-0.32, 0, 0.32]) {
          const a = baseAng + off;
          projs.push({
            textureKey: 'fx/proj_feather',
            startX: this.x,
            startY: cy,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 6,
            damage: dmg,
            maxAge: 2.3,
          });
        }
        onStrikeImpact({
          monster: this,
          impactX: this.x + lungeOffsetX,
          impactY: this.y + lungeOffsetY,
          reach: 38,
          projectiles: projs,
        });
      } else {
        // thorn_beetle short armored dash
        onStrikeImpact({
          monster: this,
          impactX: this.x + lungeOffsetX,
          impactY: this.y + lungeOffsetY,
          reach: 32,
        });
      }
      return;
    }

    if (pattern === 'ring_burst') {
      if (this.kind === 'glow_mycelium') {
        // Slow splitting spore orb (splits into + cross at 1.2s)
        const ang = Math.atan2(playerPos.y - 10 - cy, playerPos.x - this.x);
        const slowSpd = 76 * this.speedMult;
        onStrikeImpact({
          monster: this,
          impactX: this.x,
          impactY: cy,
          reach: 0,
          projectiles: [
            {
              textureKey: 'fx/proj_spore_orb',
              startX: this.x,
              startY: cy,
              vx: Math.cos(ang) * slowSpd,
              vy: Math.sin(ang) * slowSpd,
              radius: 7,
              damage: dmg,
              maxAge: 2.2,
              splitAtAge: 1.2,
              splitPattern: 'plus',
            },
          ],
        });
      } else {
        // mushroom_goblin 6-way slow spore ring (and Boss fallback ring)
        const count = this.config.isBoss ? 8 : 6;
        const projs: MonsterProjectileSpawn[] = [];
        for (let i = 0; i < count; i++) {
          const ang = (i * Math.PI * 2) / count + this.behaviorPhase * 0.15;
          projs.push({
            textureKey: tex,
            startX: this.x,
            startY: cy,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            radius: 5,
            damage: dmg,
            maxAge: 2.5,
          });
        }
        onStrikeImpact({
          monster: this,
          impactX: this.x,
          impactY: cy,
          reach: this.kind === 'mushroom_goblin' ? 30 : 0,
          projectiles: projs,
        });
      }
      return;
    }

    if (pattern === 'lock_beam') {
      // 0.70s telegraph tracking already completed -> spawn 0.25s locked capsule laser -> 0.45s active burst
      const ang = this.aimAngle;
      const beamLen = 210;
      onStrikeImpact({
        monster: this,
        impactX: this.x,
        impactY: cy,
        reach: 0,
        hazards: [
          {
            shape: 'capsule',
            x1: this.x,
            y1: cy,
            x2: this.x + Math.cos(ang) * beamLen,
            y2: cy + Math.sin(ang) * beamLen,
            radius: 11,
            telegraphSec: 0.25,
            activeSec: 0.48,
            damage: dmg,
            tickIntervalSec: 0.55,
            colorHex: this.kind === 'spore_effigy' ? '#E07A8E' : '#4F81BD',
          },
        ],
      });
      return;
    }

    // Default melee strike
    const strikeReach = this.config.attackRange + 9;
    onStrikeImpact({
      monster: this,
      impactX: this.x + lungeOffsetX + this.facing * 6,
      impactY: this.y + lungeOffsetY - 4,
      reach: strikeReach,
    });
  }

  update(
    dt: number,
    playerPos: Vec2,
    playerAlive: boolean,
    neighbors: readonly Monster[],
    onStrikeImpact: (evt: MonsterStrikeEvent) => void
  ): void {
    if (this.dead || this.fledOffscreen) return;

    // Dying 60ms squash-pop before particle burst
    if (this.state === 'dying') {
      this.stunSprite.visible = false;
      this.stateTimer -= dt;
      const p =
        1 -
        Math.max(0, this.stateTimer) / ENGINE_CONSTANTS.MONSTER_DEATH_POP_SEC;
      this.bodySprite.texture = this.assets.get(`monsters/${this.kind}_flash`);
      this.bodySprite.tint = 0xffffff;
      this.bodySprite.scale.set(
        this.facing * (1 + p * 0.42),
        Math.max(0.55, 1 - p * 0.38)
      );
      this.bodySprite.rotation = 0;
      this.container.position.set(
        Math.round(this.x + this.knockX),
        Math.round(this.y + this.knockY)
      );
      if (this.stateTimer <= 0) {
        this.dead = true;
      }
      return;
    }

    // Stage 4: Vine-bloom flee sprint off the deck!
    if (this.isFleeing) {
      this.stunSprite.visible = false;
      this.indicatorGfx.clear();
      this.hpBarGfx.clear();
      const fdx = this.fleeTargetX - this.x;
      const fdy = this.fleeTargetY - this.y;
      const fDist = Math.max(1, Math.hypot(fdx, fdy));
      const fleeSpeed = Math.max(110, this.config.moveSpeed * 2.8);
      this.x += (fdx / fDist) * fleeSpeed * dt;
      this.y += (fdy / fDist) * fleeSpeed * dt;
      if (Math.abs(fdx) > 2) {
        this.facing = fdx >= 0 ? 1 : -1;
      }
      this.walkPhase += dt * 18;
      const hop = Math.abs(Math.sin(this.walkPhase)) * 5;
      const rot = Math.sin(this.walkPhase) * 0.16;
      const frame = Math.sin(this.walkPhase) > 0 ? 'idle1' : 'idle0';
      this.bodySprite.texture = this.assets.get(`monsters/${this.kind}_${frame}`);
      this.bodySprite.tint = 0xffffff;
      this.bodySprite.position.set(0, Math.round(-hop));
      this.bodySprite.rotation = rot;
      this.bodySprite.scale.set(this.facing, 1);
      this.container.position.set(Math.round(this.x), Math.round(this.y));
      this.container.zIndex = Math.round(this.y);

      if (
        this.x < -48 ||
        this.x > ENGINE_CONSTANTS.LOGICAL_WIDTH + 48 ||
        this.y < -48 ||
        this.y > ENGINE_CONSTANTS.LOGICAL_HEIGHT + 48
      ) {
        this.fledOffscreen = true;
      }
      return;
    }

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }
    if (this.hurtTimer > 0) {
      this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    }
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
    }
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    }
    if (this.chillTimer > 0) {
      this.chillTimer = Math.max(0, this.chillTimer - dt);
    }
    if (this.speechlessTimer > 0) {
      this.speechlessTimer = Math.max(0, this.speechlessTimer - dt);
    }
    this.statusPhase += dt;

    const dxToPlayer = playerPos.x - this.x;
    const dyToPlayer = playerPos.y - this.y;
    const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);

    // V1.3 Emerging spawn animation (0.55s, no contact damage!)
    if (this.state === 'emerging') {
      this.renderEmergingState(dt, dxToPlayer);
      return;
    }

    // Damped knockback applied smoothly to world coordinates
    if (Math.abs(this.knockX) > 0.05 || Math.abs(this.knockY) > 0.05) {
      const prevX = this.knockX;
      const prevY = this.knockY;
      const damp = Math.pow(0.0012, dt);
      this.knockX *= damp;
      this.knockY *= damp;
      const kbFactor = this.freezeTimer > 0 ? 0.2 : 1.0;
      this.x += (prevX - this.knockX) * kbFactor;
      this.y += (prevY - this.knockY) * kbFactor;
    } else {
      this.knockX = 0;
      this.knockY = 0;
    }

    // Frozen state: solid ice-blue #A9D8EC tint, halts all movement & attacks
    if (this.freezeTimer > 0) {
      this.indicatorGfx.clear();
      this.stunSprite.visible = false;

      let bodyTexKey = `monsters/${this.kind}_idle0`;
      let bodyTint = 0xa9d8ec;
      let scaleX = this.facing;
      let scaleY = 1;
      let rot = 0;

      const half = Math.round(this.config.size * 0.45);
      this.indicatorGfx
        .rect(-half, -this.config.size, 3, 2)
        .rect(half - 2, -Math.round(this.config.size * 0.55), 2, 3)
        .fill({ color: 0xe4f6fa, alpha: 0.85 });

      if (this.flashTimer > 0) {
        bodyTexKey = `monsters/${this.kind}_flash`;
        bodyTint = 0xe4f6fa;
        scaleX = this.facing * 1.12;
        scaleY = 0.88;
        rot = -this.facing * 0.1;
      }

      this.bodySprite.texture = this.assets.get(bodyTexKey);
      this.bodySprite.tint = bodyTint;
      this.bodySprite.position.set(0, 0);
      this.bodySprite.rotation = rot;
      this.bodySprite.scale.set(scaleX, scaleY);
      this.container.position.set(Math.round(this.x), Math.round(this.y));
      this.container.zIndex = Math.round(this.y);
      return;
    }

    // Stunned state (1.5s defense break): wobble side-to-side + rotating stun_question
    if (this.stunTimer > 0) {
      this.indicatorGfx.clear();
      let bodyTexKey = `monsters/${this.kind}_hurt`;
      const bodyTint = 0xffffff;
      let rot = Math.sin(this.statusPhase * 22) * 0.18;
      let scaleX = this.facing;
      let scaleY = 1 + Math.sin(this.statusPhase * 11) * 0.04;
      const hop = Math.abs(Math.sin(this.statusPhase * 11)) * 1.4;

      if (this.flashTimer > 0) {
        bodyTexKey = `monsters/${this.kind}_flash`;
        scaleX = this.facing * 1.18;
        scaleY = 0.84;
        rot = -this.facing * 0.16;
      }

      this.stunSprite.visible = true;
      this.stunSprite.tint = 0xffd166;
      this.stunSprite.scale.set(1, 1);
      this.stunSprite.rotation = Math.sin(this.statusPhase * 7) * 0.42;
      this.stunSprite.position.set(
        Math.round(Math.sin(this.statusPhase * 9) * 3),
        Math.round(
          -this.config.size - 11 - Math.abs(Math.sin(this.statusPhase * 6)) * 2
        )
      );

      this.bodySprite.texture = this.assets.get(bodyTexKey);
      this.bodySprite.tint = bodyTint;
      this.bodySprite.position.set(0, Math.round(-hop));
      this.bodySprite.rotation = rot;
      this.bodySprite.scale.set(scaleX, scaleY);

      this.container.position.set(Math.round(this.x), Math.round(this.y));
      this.container.zIndex = Math.round(this.y);
      return;
    }

    // V1.3 Treasure Flee behavior (golden_scarab / golden_truffle / golden_parrot: 12s escape timer)
    if (this.config.attackPattern === 'treasure_flee') {
      this.treasureElapsedSec += dt;
      this.indicatorGfx.clear();
      this.stunSprite.visible = false;

      if (this.treasureElapsedSec >= TREASURE_LIFETIME_SEC) {
        this.fledOffscreen = true;
        return;
      }

      // High-speed evasive orbit around arena center away from hero
      const arenaCenterX = 320;
      const arenaCenterY = 192;
      const awayX = distToPlayer > 1 ? -dxToPlayer / distToPlayer : 1;
      const awayY = distToPlayer > 1 ? -dyToPlayer / distToPlayer : 0;
      const orbitX = -(this.y - arenaCenterY) * 0.015 * this.flankSign;
      const orbitY = (this.x - arenaCenterX) * 0.015 * this.flankSign;
      let mx = awayX * 0.72 + orbitX;
      let my = awayY * 0.72 + orbitY;
      // Soft inward tether so it loops cleanly inside arena
      if (this.x < 155) mx += 0.9;
      if (this.x > 485) mx -= 0.9;
      if (this.y < 126) my += 0.9;
      if (this.y > 256) my -= 0.9;

      const mLen = Math.max(0.01, Math.hypot(mx, my));
      const chillMult = this.chillTimer > 0 ? 0.65 : 1.0;
      const spd = this.config.moveSpeed * this.speedMult * chillMult;
      this.x = Math.max(135, Math.min(505, this.x + (mx / mLen) * spd * dt));
      this.y = Math.max(115, Math.min(266, this.y + (my / mLen) * spd * dt));
      if (Math.abs(mx) > 0.05) {
        this.facing = mx >= 0 ? 1 : -1;
      }

      this.walkPhase += dt * 16;
      const hop = Math.abs(Math.sin(this.walkPhase)) * 5;
      const rot = Math.sin(this.walkPhase) * 0.14;
      const frame = Math.sin(this.walkPhase) > 0 ? 'idle1' : 'idle0';
      let bodyTex = `monsters/${this.kind}_${frame}`;
      if (this.flashTimer > 0) bodyTex = `monsters/${this.kind}_flash`;

      // Golden shimmer glint + subtle countdown arc
      const glint = 0.5 + 0.5 * Math.sin(this.statusPhase * 12);
      this.indicatorGfx
        .ellipse(0, -1, 14, 6)
        .stroke({ width: 1.5, color: 0xffd166, alpha: 0.45 + glint * 0.4 });
      if (this.treasureElapsedSec > 8.5) {
        const blink = Math.floor(this.statusPhase * 10) % 2 === 0;
        if (blink) {
          this.indicatorGfx.rect(-2, -this.config.size - 12, 4, 4).fill(0xffd166);
        }
      }

      this.bodySprite.texture = this.assets.get(bodyTex);
      this.bodySprite.tint = 0xffffff;
      this.bodySprite.alpha =
        this.treasureElapsedSec > 10.5
          ? 0.5 + 0.5 * Math.sin(this.statusPhase * 24)
          : 1;
      this.bodySprite.position.set(0, Math.round(-hop));
      this.bodySprite.rotation = rot;
      this.bodySprite.scale.set(this.facing, 1);
      this.container.position.set(Math.round(this.x), Math.round(this.y));
      this.container.zIndex = Math.round(this.y);
      return;
    }

    // Speechless debuff small '?' indicator when not stunned/frozen
    if (this.speechlessTimer > 0) {
      this.stunSprite.visible = true;
      this.stunSprite.tint = 0x9be0d8;
      this.stunSprite.scale.set(0.65, 0.65);
      this.stunSprite.rotation = Math.sin(this.statusPhase * 4) * 0.16;
      this.stunSprite.position.set(
        this.facing * 6,
        Math.round(-this.config.size - 9 + Math.sin(this.statusPhase * 5) * 1.5)
      );
    } else {
      this.stunSprite.visible = false;
    }

    // Face player during chase & telegraph; preserve facing during knockback
    if (
      (this.state === 'chase' || this.state === 'telegraph') &&
      this.hurtTimer <= 0 &&
      Math.abs(dxToPlayer) >= ENGINE_CONSTANTS.FACING_HYSTERESIS_PX
    ) {
      this.facing = dxToPlayer >= 0 ? 1 : -1;
    }

    // Breath & walk rhythm
    this.breathPhase += dt * this.breathSpeed;
    const breathFrame = Math.sin(this.breathPhase) > 0.2 ? 'idle1' : 'idle0';
    let bodyTexKey = `monsters/${this.kind}_${breathFrame}`;
    let bodyTint = 0xffffff;
    let hop = 0;
    let rot = 0;
    let scaleX: number = this.facing;
    let scaleY = 1 + Math.sin(this.breathPhase) * 0.03;
    let lungeOffsetX = 0;
    let lungeOffsetY = 0;

    this.indicatorGfx.clear();

    // Generalized Biome Boss specials (Hive Queen, Mycelium Matriarch, Owl King)
    if (this.config.isBoss) {
      const handledDive = this.updateBossSpecials(
        dt,
        playerPos,
        playerAlive,
        dxToPlayer,
        dyToPlayer,
        distToPlayer,
        onStrikeImpact
      );
      if (handledDive) {
        return;
      }
    }

    this.behaviorPhase += dt * 3.8;
    let bodyAlpha = 1.0;

    // Species periodic stealth / burrow cycles during chase
    if (this.kind === 'mole_nitpicker' || this.kind === 'chameleon_sophist') {
      if (this.state === 'chase' && playerAlive) {
        if (this.specialActiveTimer > 0) {
          this.specialActiveTimer = Math.max(0, this.specialActiveTimer - dt);
        } else {
          this.specialTimer -= dt;
          if (this.specialTimer <= 0) {
            this.specialActiveTimer =
              this.kind === 'mole_nitpicker' ? 1.05 : 1.55;
            this.specialTimer =
              this.kind === 'mole_nitpicker' ? 3.5 : 4.2;
          }
        }
      } else {
        this.specialActiveTimer = 0;
      }

      if (this.specialActiveTimer > 0) {
        bodyAlpha = this.kind === 'mole_nitpicker' ? 0.38 : 0.35;
        if (this.kind === 'mole_nitpicker') {
          this.indicatorGfx.rect(-7, -2, 4, 2).fill(0xb8946a);
          this.indicatorGfx.rect(3, -3, 4, 2).fill(0xdfc9a4);
        }
      }
    }

    const pattern = this.config.attackPattern ?? 'melee';
    const isRangedKiter =
      pattern === 'aimed_bolt' ||
      pattern === 'mortar_zone' ||
      pattern === 'lock_beam' ||
      this.kind === 'glow_mycelium';

    if (this.state === 'chase') {
      const canTelegraph =
        playerAlive && distToPlayer <= this.config.attackRange;

      if (canTelegraph) {
        this.state = 'telegraph';
        this.stateTimer = this.config.telegraphSec;
        this.specialActiveTimer = 0;
        bodyAlpha = 1.0;
        this.aimLocked = false;
        this.aimTargetX = playerPos.x;
        this.aimTargetY = playerPos.y;
        this.aimAngle = Math.atan2(
          playerPos.y - 10 - this.getCenterY(),
          playerPos.x - this.x
        );
      } else {
        let moveX = distToPlayer > 1 ? dxToPlayer / distToPlayer : 0;
        let moveY = distToPlayer > 1 ? dyToPlayer / distToPlayer : 0;

        if (!playerAlive) {
          moveX = 0;
          moveY = 0;
        } else {
          const perpX = -moveY;
          const perpY = moveX;

          if (isRangedKiter && distToPlayer < 72) {
            moveX = -moveX * 0.65 + perpX * 0.45 * this.flankSign;
            moveY = -moveY * 0.65 + perpY * 0.45 * this.flankSign;
          } else if (this.kind === 'vine_bat' || this.kind === 'sting_wasp') {
            const zig = Math.sin(this.behaviorPhase * 2.1) * 0.7;
            moveX += perpX * zig;
            moveY += perpY * zig;
          } else if (this.kind === 'chameleon_sophist') {
            const flankBias = this.specialActiveTimer > 0 ? 0.55 : 0.25;
            moveX += perpX * flankBias * this.flankSign;
            moveY += perpY * flankBias * this.flankSign;
          } else if (
            this.kind === 'cloud_crow' ||
            this.kind === 'gale_falcon' ||
            this.kind === 'sky_griffin'
          ) {
            const swoop = Math.sin(this.behaviorPhase * 1.4) * 0.36;
            moveX += perpX * swoop;
            moveY += perpY * swoop;
          }

          const sepRadius = this.config.size * 0.85;
          for (let i = 0; i < neighbors.length; i++) {
            const other = neighbors[i];
            if (other === this || !other.isAlive()) continue;
            const sdx = this.x - other.x;
            const sdy = this.y - other.y;
            const sdistSq = sdx * sdx + sdy * sdy;
            if (sdistSq > 0.01 && sdistSq < sepRadius * sepRadius) {
              const sdist = Math.sqrt(sdistSq);
              const push = (sepRadius - sdist) / sepRadius;
              moveX += (sdx / sdist) * push * 0.9;
              moveY += (sdy / sdist) * push * 0.9;
            }
          }
          const mLen = Math.hypot(moveX, moveY);
          if (mLen > 0.01) {
            const speechlessMult = this.speechlessTimer > 0 ? 0.5 : 1.0;
            const chillMult = this.chillTimer > 0 ? 0.6 : 1.0;
            const burrowBurst =
              this.kind === 'mole_nitpicker' && this.specialActiveTimer > 0
                ? 1.65
                : this.kind === 'chameleon_sophist' &&
                    this.specialActiveTimer > 0
                  ? 1.25
                  : 1.0;
            const spd =
              this.config.moveSpeed *
              this.speedMult *
              burrowBurst *
              speechlessMult *
              chillMult *
              (this.hurtTimer > 0 ? 0.35 : 1);
            this.x += (moveX / mLen) * spd * dt;
            this.y += (moveY / mLen) * spd * dt;
          }
        }

        // Species-specific locomotion flavor
        if (playerAlive) {
          const isAerial =
            this.kind === 'vine_bat' ||
            this.kind === 'hornet_heckler' ||
            this.kind === 'sting_wasp' ||
            this.kind === 'cloud_crow' ||
            this.kind === 'gale_falcon' ||
            this.kind === 'sky_griffin' ||
            this.kind === 'storm_owl_guard' ||
            this.kind === 'pollen_wisp' ||
            this.kind === 'hive_queen' ||
            this.kind === 'owl_king';
          const walkRate = isAerial
            ? 14
            : this.kind === 'parrot' || this.kind === 'mole_nitpicker'
              ? 11
              : this.kind === 'scarecrow' ||
                  this.kind === 'root_golem' ||
                  this.kind === 'spore_effigy'
                ? 5.5
                : 9.5;
          this.walkPhase += dt * walkRate;
          if (isAerial) {
            hop = 5.5 + Math.sin(this.walkPhase) * 2.8;
            rot = Math.sin(this.walkPhase * 0.7) * 0.1;
          } else if (this.kind === 'parrot') {
            hop = Math.abs(Math.sin(this.walkPhase)) * 4.2;
            rot = Math.sin(this.walkPhase) * 0.09;
          } else if (
            this.kind === 'scarecrow' ||
            this.kind === 'root_golem' ||
            this.kind === 'spore_effigy'
          ) {
            hop = Math.abs(Math.sin(this.walkPhase)) * 1.4;
            rot = Math.sin(this.walkPhase) * 0.11;
          } else if (
            this.kind === 'mole_nitpicker' &&
            this.specialActiveTimer > 0
          ) {
            hop = -2;
            rot = Math.sin(this.walkPhase * 2) * 0.06;
          } else {
            hop = Math.abs(Math.sin(this.walkPhase)) * 3.0;
            rot = Math.sin(this.walkPhase) * 0.07;
          }
        }
      }
    } else if (this.state === 'telegraph') {
      this.stateTimer -= dt;
      const totalTel = Math.max(0.05, this.config.telegraphSec);
      const elapsedTel = totalTel - Math.max(0, this.stateTimer);
      const p = Math.max(0, Math.min(1, elapsedTel / totalTel));

      // Pattern-specific aim tracking & telegraph visuals
      if (this.kind === 'sting_wasp') {
        // 0.30s aiming + 0.25s locked sniper sightline
        if (elapsedTel <= 0.3) {
          this.aimAngle = Math.atan2(
            playerPos.y - 10 - this.getCenterY(),
            playerPos.x - this.x
          );
          this.aimLocked = false;
        } else {
          this.aimLocked = true;
        }
        hop = 6;
        const lineLen = 145;
        const cyOff = -Math.round(this.config.size * 0.45);
        this.indicatorGfx
          .moveTo(0, cyOff)
          .lineTo(
            Math.round(Math.cos(this.aimAngle) * lineLen),
            Math.round(cyOff + Math.sin(this.aimAngle) * lineLen)
          )
          .stroke({
            width: this.aimLocked ? 2 : 1,
            color: this.aimLocked ? 0xd9584e : 0xffd166,
            alpha: this.aimLocked ? 0.9 : 0.5,
          });
      } else if (pattern === 'lock_beam') {
        // 0.70s tracking laser sightline
        this.aimAngle = Math.atan2(
          playerPos.y - 10 - this.getCenterY(),
          playerPos.x - this.x
        );
        this.aimLocked = true;
        const lineLen = 205;
        const cyOff = -Math.round(this.config.size * 0.45);
        const col = this.kind === 'spore_effigy' ? 0xe07a8e : 0x4f81bd;
        this.indicatorGfx
          .moveTo(0, cyOff)
          .lineTo(
            Math.round(Math.cos(this.aimAngle) * lineLen),
            Math.round(cyOff + Math.sin(this.aimAngle) * lineLen)
          )
          .stroke({ width: 1.5, color: col, alpha: 0.45 + p * 0.45 });
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xffd166);
      } else if (pattern === 'mortar_zone') {
        if (p < 0.65) {
          this.aimTargetX = playerPos.x;
          this.aimTargetY = playerPos.y;
        }
        scaleY = 1 + Math.sin(p * Math.PI) * 0.18;
        const col = this.kind === 'acid_grub' ? 0x86ae4c : 0x9be0d8;
        this.indicatorGfx
          .circle(0, -this.config.size - 6, 3 + p * 3)
          .stroke({ width: 1.5, color: col, alpha: 0.85 });
      } else if (pattern === 'dash_lane') {
        if (p < 0.55) {
          this.aimAngle = Math.atan2(dyToPlayer, dxToPlayer);
          this.aimLocked = true;
        }
        lungeOffsetX = -Math.cos(this.aimAngle) * p * 5;
        lungeOffsetY = -Math.sin(this.aimAngle) * p * 5;
        const stripLen =
          this.kind === 'sky_griffin' ? 104 : this.kind === 'thorn_beetle' ? 54 : 44;
        this.indicatorGfx
          .moveTo(0, -6)
          .lineTo(
            Math.round(Math.cos(this.aimAngle) * stripLen),
            Math.round(-6 + Math.sin(this.aimAngle) * stripLen)
          )
          .stroke({ width: 3, color: 0xd9584e, alpha: 0.45 + p * 0.45 });
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xd9584e);
      } else if (pattern === 'ring_burst') {
        scaleX = this.facing * (1 + p * 0.16);
        scaleY = 1 - p * 0.14;
        bodyTint = p > 0.45 ? 0xf7b3be : 0xffffff;
        const ringCol = this.kind === 'glow_mycelium' ? 0x9be0d8 : 0xe07a8e;
        this.indicatorGfx
          .ellipse(0, -2, 10 + p * 14, 5 + p * 7)
          .stroke({ width: 1.5, color: ringCol, alpha: 0.78 });
      } else if (pattern === 'fan_spread') {
        lungeOffsetX = -this.facing * p * 5;
        rot = -this.facing * 0.2;
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xd9584e);
        this.indicatorGfx
          .rect(-2, -this.config.size - 5, 4, 2)
          .fill(0xffd166);
      } else if (this.kind === 'pollen_wisp') {
        hop = 6 + Math.sin(p * Math.PI * 3) * 2;
        scaleY = 1 + p * 0.12;
        const r = Math.round(3 + p * 3);
        this.indicatorGfx
          .rect(-r, -16 - r, r * 2, r * 2)
          .stroke({ width: 1, color: 0xffd166, alpha: 0.85 });
      } else {
        lungeOffsetX = -this.facing * p * 4;
        rot = -this.facing * (0.15 + p * 0.16);
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xf08a6e);
      }

      if (this.stateTimer <= 0) {
        this.state = 'strike';
        this.stateTimer = this.config.strikeSec;
        this.strikeOriginX = this.x;
        this.strikeOriginY = this.y;
        const dirLen = Math.max(1, distToPlayer);
        const dirX = this.aimLocked ? Math.cos(this.aimAngle) : dxToPlayer / dirLen;
        const dirY = this.aimLocked ? Math.sin(this.aimAngle) : dyToPlayer / dirLen;

        const lungeDist =
          this.kind === 'sky_griffin'
            ? 106
            : this.kind === 'thorn_beetle'
              ? 54
              : this.kind === 'hornet_heckler'
                ? 34
                : pattern === 'aimed_bolt' ||
                    pattern === 'mortar_zone' ||
                    pattern === 'lock_beam' ||
                    pattern === 'ring_burst'
                  ? 4
                  : 18;
        this.strikeTargetX = Math.max(
          110,
          Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 110, this.x + dirX * lungeDist)
        );
        this.strikeTargetY = Math.max(
          104,
          Math.min(266, this.y + dirY * lungeDist)
        );
        this.strikeHitDelivered = false;
      }
    } else if (this.state === 'strike') {
      this.stateTimer -= dt;
      const p =
        1 - Math.max(0, this.stateTimer) / Math.max(0.05, this.config.strikeSec);
      const snap = Math.sin(p * Math.PI);

      bodyTexKey = `monsters/${this.kind}_attack`;

      // Actual world displacement for dash_lane dashes (thorn_beetle, sky_griffin)
      if (this.kind === 'thorn_beetle' || this.kind === 'sky_griffin') {
        this.x =
          this.strikeOriginX + (this.strikeTargetX - this.strikeOriginX) * p;
        this.y =
          this.strikeOriginY + (this.strikeTargetY - this.strikeOriginY) * p;
        rot = this.facing * 0.28;
        if (this.kind === 'sky_griffin') {
          hop = (1 - p) * 10;
        }
      } else {
        lungeOffsetX = (this.strikeTargetX - this.strikeOriginX) * snap;
        lungeOffsetY = (this.strikeTargetY - this.strikeOriginY) * snap;
        rot = this.facing * snap * 0.24;
      }

      if (!this.strikeHitDelivered && p >= 0.42) {
        this.strikeHitDelivered = true;
        this.emitPatternStrike(playerPos, lungeOffsetX, lungeOffsetY, onStrikeImpact);
      }

      if (this.stateTimer <= 0) {
        this.state = 'cooldown';
        this.stateTimer = this.config.cooldownSec;
      }
    } else if (this.state === 'cooldown') {
      this.stateTimer -= dt;
      scaleY = 1 + Math.sin(this.breathPhase) * 0.025;
      if (this.stateTimer <= 0) {
        this.state = 'chase';
      }
    }

    // Hit flash (80ms _flash.png) + squash deformation + backward lean
    if (this.flashTimer > 0) {
      bodyTexKey = `monsters/${this.kind}_flash`;
      bodyTint = 0xffffff;
      bodyAlpha = 1.0;
      scaleX = this.facing * 1.18;
      scaleY = 0.84;
      rot = -this.facing * 0.16;
    } else if (this.hurtTimer > 0 && this.state !== 'strike') {
      bodyTexKey = `monsters/${this.kind}_hurt`;
      bodyAlpha = 1.0;
      rot = -this.facing * 0.14;
    }

    this.bodySprite.texture = this.assets.get(bodyTexKey);
    this.bodySprite.tint = bodyTint;
    this.bodySprite.alpha = bodyAlpha;
    this.bodySprite.position.set(
      Math.round(lungeOffsetX),
      Math.round(-hop + lungeOffsetY)
    );
    this.bodySprite.rotation = rot;
    this.bodySprite.scale.set(scaleX, scaleY);

    const shadowBaseX =
      this.config.size >= 80 ? 2.5 : this.config.size >= 40 ? 1.45 : 0.95;
    const hopScale = Math.max(0.75, 1 - hop * 0.05);
    this.shadowSprite.scale.set(shadowBaseX * hopScale, hopScale);

    this.container.position.set(Math.round(this.x), Math.round(this.y));
    this.container.zIndex = Math.round(this.y);
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
