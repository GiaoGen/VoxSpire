import { Container, Graphics, Sprite } from 'pixi.js';
import { MONSTER_CONFIGS } from '@/config/monsters';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  BossSnapshot,
  MonsterBubble,
  MonsterConfig,
  MonsterId,
  Vec2,
} from '@/game/core/types';

export type MonsterState =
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
  onBossShieldDeployed?: (
    boss: Monster,
    phase: number,
    question: BossQuestionItem
  ) => void;
  onBossShieldBroken?: (boss: Monster) => void;
  onBossDiveWarning?: (boss: Monster, lane: BossDiveLane) => void;
  onBossSummonParrots?: (x: number, y: number) => void;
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
}

export interface MonsterDamageResult {
  killed: boolean;
  dealt: number;
  wasStubborn: boolean;
  hitShield: boolean;
  shieldJustBroke: boolean;
  armorJustShattered?: boolean;
}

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

  state: MonsterState = 'chase';
  stateTimer = 0;
  dead = false;
  fledOffscreen = false;

  // Stage 3: Bubble, defense break, stun, freeze, chill & speechless states
  bubble: MonsterBubble | null = null;
  brokenVulnerable = false;
  armorBroken = false;
  stunTimer = 0;
  freezeTimer = 0;
  chillTimer = 0;
  speechlessTimer = 0;

  // Stage 4: Topic elite, vine-bloom flee & Owl King / Cloud Guardian boss state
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

  private strikeOriginX = 0;
  private strikeOriginY = 0;
  private strikeTargetX = 0;
  private strikeTargetY = 0;
  private strikeHitDelivered = false;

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

    this.x = startX;
    this.y = startY;
    this.maxHp = Math.max(1, Math.round(this.config.maxHp * Math.max(0.2, hpMult)));
    this.hp = this.maxHp;
    this.dmgMult = Math.max(0.5, dmgMult);
    this.speedMult = Math.max(0.6, Math.min(1.65, speedMult));

    // Requirement 2: Randomized breathPhase so 30 monsters breathe out of phase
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

    // Telegraph glint / warning indicator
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

  getCenterY(): number {
    return this.y - Math.round(this.config.size * 0.45);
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
    this.totalPhases = opts.isGuardian ? 1 : 3;
    this.bossPhase = 1;
    this.maxHp = opts.isGuardian
      ? Math.max(120, Math.round(300 * Math.max(0.5, opts.hpMult)))
      : 420;
    this.hp = this.maxHp;

    this.bossQuestions =
      opts.questions.length > 0
        ? opts.questions.map((q) => ({
            line: q.line,
            counterKeywords: [...q.counterKeywords],
          }))
        : [
            {
              line: '证明你的核心观点吧！',
              counterKeywords: ['核心', '因为', '事实', '证明'],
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
    this.diveCooldownTimer = ENGINE_CONSTANTS.BOSS_DIVE_INTERVAL_SEC * 0.65;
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
      line: '你能反驳本王的质问吗？',
      counterKeywords: ['因为', '理由', '逻辑', '事实'],
    };

    this.attachBubble({
      id: `boss_q_${this.id}_p${phase}`,
      monsterId: this.id,
      kind: 'boss_question',
      text: q.line,
      counterKeywords: [...q.counterKeywords],
      stubborn: true,
      tone: 'logic',
    });

    this.redrawHpBar();
    this.onBossShieldDeployed?.(this, phase, q);
  }

  forceBreakShield(
    stunSec: number = ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC
  ): boolean {
    if (!this.isAlive() || this.kind !== 'owl_king' || this.shieldHp <= 0) {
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
      this.kind !== 'owl_king' ||
      !this.diveLane ||
      (this.divePhase !== 'telegraph' && this.divePhase !== 'diving')
    ) {
      return null;
    }
    return this.diveLane;
  }

  getBossSnapshot(): BossSnapshot | null {
    if (this.kind !== 'owl_king' || !this.isAlive()) {
      return null;
    }
    return {
      name: this.isGuardian ? '云顶守卫' : this.config.name,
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

  applyDefenseBreak(stunSec: number = ENGINE_CONSTANTS.DEFENSE_BREAK_STUN_SEC): void {
    if (!this.isAlive()) return;
    if (this.kind === 'owl_king' && this.shieldHp > 0) {
      this.forceBreakShield(Math.max(stunSec, ENGINE_CONSTANTS.BOSS_SHIELD_BREAK_STUN_SEC));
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
    if (this.kind === 'owl_king' && this.shieldHp > 0) {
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

    // V1.1 Thorn Beetle armored carapace (-25% normal damage; crit/break shatters carapace!)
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

    const resist = this.config.isBoss ? 0.25 : this.config.isElite ? 0.5 : 1.0;
    const stubbornKbMult = wasStubborn ? 0.5 : 1.0;
    const force =
      knockForce * (isCrit ? 1.35 : 1.0) * resist * stubbornKbMult;
    const len = Math.max(0.001, Math.hypot(knockDirX, knockDirY));
    this.knockX += (knockDirX / len) * force;
    this.knockY += (knockDirY / len) * force;

    // Owl King 3-phase automatic shield deployment at <66% (Phase 2) & <33% (Phase 3)
    if (
      this.kind === 'owl_king' &&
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
      Boolean(this.config.isElite || this.config.isBoss);
    if (!show) return;

    const barW = this.config.size >= 80 ? 48 : this.config.size >= 40 ? 28 : 18;
    const barH = this.config.size >= 80 ? 4 : 3;
    const bx = -Math.round(barW / 2);
    const by = -this.config.size - 5;
    const ratio = Math.max(0, Math.min(1, this.hp / Math.max(1, this.maxHp)));

    this.hpBarGfx
      .rect(bx - 1, by - 1, barW + 2, barH + 2)
      .fill(this.brokenVulnerable ? 0xffd166 : 0x3b2621);
    this.hpBarGfx.rect(bx, by, barW, barH).fill(0x1f2a22);
    if (ratio > 0) {
      const fillColor = this.config.isBoss
        ? 0xd9584e
        : this.config.isElite
          ? 0xe07a3a
          : ratio < 0.35
            ? 0xd9584e
            : 0x86ae4c;
      this.hpBarGfx
        .rect(bx, by, Math.max(1, Math.round(barW * ratio)), barH)
        .fill(fillColor);
    }

    // Thorn Beetle intact carapace indicator pip
    if (this.kind === 'thorn_beetle' && !this.armorBroken && !this.brokenVulnerable) {
      this.hpBarGfx.rect(bx, by - 2, barW, 1).fill(0xa9d8ec);
    }

    // Boss bright sky/gold shield bar stacked neatly above HP bar
    if (this.kind === 'owl_king' && this.shieldHp > 0 && this.maxShieldHp > 0) {
      const sRatio = Math.max(0, Math.min(1, this.shieldHp / this.maxShieldHp));
      const sby = by - barH - 2;
      this.hpBarGfx
        .rect(bx - 1, sby - 1, barW + 2, barH + 2)
        .fill(0x3b2621);
      this.hpBarGfx.rect(bx, sby, barW, barH).fill(0x1f2a22);
      this.hpBarGfx
        .rect(bx, sby, Math.max(1, Math.round(barW * sRatio)), barH)
        .fill(0xa9d8ec);
      this.hpBarGfx
        .rect(bx, sby, Math.max(1, Math.round(barW * sRatio)), 1)
        .fill(0xffd166);
    }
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

    const dxToPlayer = playerPos.x - this.x;
    const dyToPlayer = playerPos.y - this.y;
    const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);

    // Frozen state: solid ice-blue #A9D8EC tint, halts all movement & attacks
    if (this.freezeTimer > 0) {
      this.indicatorGfx.clear();
      this.stunSprite.visible = false;

      let bodyTexKey = `monsters/${this.kind}_idle0`;
      let bodyTint = 0xa9d8ec;
      let scaleX = this.facing;
      let scaleY = 1;
      let rot = 0;

      // Subtle icy glint corner pixels around frozen monster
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

    // Stunned state (1.5s defense break): wobble side-to-side + rotating stun_question, skip chase/attack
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
        Math.round(-this.config.size - 11 - Math.abs(Math.sin(this.statusPhase * 6)) * 2)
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

    // Requirement 1: Face player during chase & telegraph; preserve facing during knockback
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
    let scaleX = this.facing;
    let scaleY = 1 + Math.sin(this.breathPhase) * 0.03;
    let lungeOffsetX = 0;
    let lungeOffsetY = 0;

    this.indicatorGfx.clear();

    // Stage 4: Owl King / Cloud Guardian special Dive Attack + Summon Parrots + Shield Aura
    if (this.kind === 'owl_king') {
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

      // Summon Parrots every 12s when alive & not mid-dive
      if (playerAlive && this.divePhase === 'none') {
        this.summonTimer -= dt;
        if (this.summonTimer <= 0) {
          this.summonTimer = ENGINE_CONSTANTS.BOSS_SUMMON_INTERVAL_SEC;
          this.onBossSummonParrots?.(this.x, this.y);
        }
      }

      // Dive Attack state machine (every 8s -> 0.8s soaring telegraph -> fast claw dive -> recover)
      if (this.divePhase === 'none') {
        if (playerAlive && this.state === 'chase') {
          this.diveCooldownTimer -= dt;
          if (this.diveCooldownTimer <= 0) {
            this.diveCooldownTimer = ENGINE_CONSTANTS.BOSS_DIVE_INTERVAL_SEC;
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
      } else if (this.divePhase === 'telegraph') {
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
          onStrikeImpact({
            monster: this,
            impactX: this.x,
            impactY: this.y,
            reach: 38,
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

      if (this.divePhase !== 'none') {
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
        return;
      }
    }

    // Requirement 4: Full attack cycle state machine (chase -> telegraph -> strike -> cooldown)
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
          // Dirt burrow trail puffs
          this.indicatorGfx
            .rect(-7, -2, 4, 2)
            .fill(0xb8946a);
          this.indicatorGfx
            .rect(3, -3, 4, 2)
            .fill(0xdfc9a4);
        }
      }
    }

    if (this.state === 'chase') {
      const canTelegraph =
        this.kind === 'pollen_wisp'
          ? playerAlive && distToPlayer <= this.config.attackRange && distToPlayer >= 55
          : playerAlive && distToPlayer <= this.config.attackRange;

      if (canTelegraph) {
        // Enter telegraph windup
        this.state = 'telegraph';
        this.stateTimer = this.config.telegraphSec;
        this.specialActiveTimer = 0;
        bodyAlpha = 1.0;
      } else {
        // Move toward player with species-specific movement patterns & gentle crowd separation
        let moveX = distToPlayer > 1 ? dxToPlayer / distToPlayer : 0;
        let moveY = distToPlayer > 1 ? dyToPlayer / distToPlayer : 0;

        if (!playerAlive) {
          moveX = 0;
          moveY = 0;
        } else {
          const perpX = -moveY;
          const perpY = moveX;

          if (this.kind === 'pollen_wisp' && distToPlayer < 78) {
            // Back off to maintain mid-range 90-130px casting sweet spot
            moveX = -moveX * 0.75 + perpX * 0.4 * this.flankSign;
            moveY = -moveY * 0.75 + perpY * 0.4 * this.flankSign;
          } else if (this.kind === 'vine_bat') {
            // Fast sinusoidal Z-pattern zigzag weave
            const zig = Math.sin(this.behaviorPhase * 2.1) * 0.72;
            moveX += perpX * zig;
            moveY += perpY * zig;
          } else if (this.kind === 'chameleon_sophist') {
            // Semi-stealth flank circling toward player side
            const flankBias = this.specialActiveTimer > 0 ? 0.55 : 0.25;
            moveX += perpX * flankBias * this.flankSign;
            moveY += perpY * flankBias * this.flankSign;
          } else if (this.kind === 'cloud_crow') {
            // Sweeping diagonal wind-swoop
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
                : this.kind === 'chameleon_sophist' && this.specialActiveTimer > 0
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

        // Species-specific locomotion flavor (Req 2)
        if (playerAlive) {
          const walkRate =
            this.kind === 'vine_bat' || this.kind === 'hornet_heckler' || this.kind === 'cloud_crow'
              ? 14
              : this.kind === 'parrot' || this.kind === 'mole_nitpicker'
                ? 11
                : this.kind === 'scarecrow' || this.kind === 'root_golem'
                  ? 5.5
                  : 9.5;
          this.walkPhase += dt * walkRate;
          if (
            this.kind === 'vine_bat' ||
            this.kind === 'hornet_heckler' ||
            this.kind === 'cloud_crow' ||
            this.kind === 'pollen_wisp'
          ) {
            // Aerial hovering / wing flutter
            hop = 5.5 + Math.sin(this.walkPhase) * 2.8;
            rot = Math.sin(this.walkPhase * 0.7) * 0.1;
          } else if (this.kind === 'parrot') {
            hop = Math.abs(Math.sin(this.walkPhase)) * 4.2;
            rot = Math.sin(this.walkPhase) * 0.09;
          } else if (this.kind === 'scarecrow' || this.kind === 'root_golem') {
            hop = Math.abs(Math.sin(this.walkPhase)) * 1.4;
            rot = Math.sin(this.walkPhase) * 0.11;
          } else if (this.kind === 'mole_nitpicker' && this.specialActiveTimer > 0) {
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
      const p =
        1 - Math.max(0, this.stateTimer) / Math.max(0.05, this.config.telegraphSec);

      if (this.kind === 'parrot' || this.kind === 'cloud_crow' || this.kind === 'vine_bat') {
        lungeOffsetX = -this.facing * p * 5;
        hop = 3 + Math.sin(p * Math.PI * 4) * 1.8;
        rot = -this.facing * (0.14 + p * 0.18);
        this.indicatorGfx
          .rect(-1, -this.config.size - 12, 2, 5)
          .fill(0xf08a6e);
        this.indicatorGfx
          .rect(-1, -this.config.size - 6, 2, 2)
          .fill(0xffd166);
      } else if (this.kind === 'pollen_wisp') {
        // Golden orb charge glint
        hop = 6 + Math.sin(p * Math.PI * 3) * 2;
        scaleY = 1 + p * 0.12;
        const r = Math.round(3 + p * 3);
        this.indicatorGfx
          .rect(-r, -16 - r, r * 2, r * 2)
          .stroke({ width: 1, color: 0xffd166, alpha: 0.85 });
      } else if (this.kind === 'mushroom_goblin') {
        // Swells up before releasing purple spore ring
        scaleX = this.facing * (1 + p * 0.16);
        scaleY = 1 - p * 0.14;
        bodyTint = p > 0.45 ? 0xf7b3be : 0xffffff;
        this.indicatorGfx
          .ellipse(0, -2, 10 + p * 14, 5 + p * 7)
          .stroke({ width: 1, color: 0xe07a8e, alpha: 0.7 });
      } else if (this.kind === 'hornet_heckler') {
        // Short crimson dash warning line toward player
        hop = 7;
        lungeOffsetX = -this.facing * p * 6;
        rot = -this.facing * 0.22;
        const dLen = Math.max(1, distToPlayer);
        const lx = (dxToPlayer / dLen) * 34;
        const ly = (dyToPlayer / dLen) * 34;
        this.indicatorGfx
          .moveTo(0, -14)
          .lineTo(Math.round(lx), Math.round(-14 + ly))
          .stroke({ width: 2, color: 0xd9584e, alpha: 0.85 });
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xd9584e);
      } else if (this.kind === 'squirrel' || this.kind === 'root_golem') {
        lungeOffsetX = -this.facing * p * 4;
        rot = -this.facing * (0.16 + p * 0.2);
        scaleY = 1 + p * 0.12;
        const gx = -this.facing * 4;
        const gy = -this.config.size - 4;
        const r = Math.round(2 + Math.sin(p * Math.PI) * 3);
        this.indicatorGfx.rect(gx - r, gy, r * 2 + 1, 1).fill(0xfff8e7);
        this.indicatorGfx.rect(gx, gy - r, 1, r * 2 + 1).fill(0xfff8e7);
        this.indicatorGfx.rect(gx - 1, gy - 1, 3, 3).fill(0xffd166);
      } else if (this.kind === 'scarecrow') {
        lungeOffsetX = -this.facing * p * 5;
        rot = -this.facing * (0.18 + p * 0.16);
        bodyTint = p > 0.45 ? 0xf08a6e : 0xffffff;
        this.indicatorGfx
          .rect(-2, -this.config.size - 13, 4, 6)
          .fill(0xd9584e);
        this.indicatorGfx
          .rect(-2, -this.config.size - 6, 4, 2)
          .fill(0xffd166);
      } else {
        // Mole, Thorn Beetle, Chameleon, Owl King windup
        lungeOffsetX = -this.facing * p * 4;
        rot = -this.facing * 0.18;
        this.indicatorGfx
          .rect(-2, -this.config.size - 12, 4, 6)
          .fill(0xd9584e);
      }

      if (this.stateTimer <= 0) {
        this.state = 'strike';
        this.stateTimer = this.config.strikeSec;
        this.strikeOriginX = this.x;
        this.strikeOriginY = this.y;
        const dirLen = Math.max(1, distToPlayer);
        const lungeDist =
          this.kind === 'pollen_wisp'
            ? 4
            : this.kind === 'hornet_heckler'
              ? 34
              : this.kind === 'cloud_crow'
                ? 24
                : this.kind === 'chameleon_sophist'
                  ? 20
                  : this.kind === 'parrot' || this.kind === 'vine_bat' || this.kind === 'mole_nitpicker'
                    ? 17
                    : this.kind === 'squirrel' || this.kind === 'thorn_beetle' || this.kind === 'mushroom_goblin'
                      ? 11
                      : this.kind === 'scarecrow' || this.kind === 'root_golem'
                        ? 15
                        : 26;
        this.strikeTargetX = this.x + (dxToPlayer / dirLen) * lungeDist;
        this.strikeTargetY = this.y + (dyToPlayer / dirLen) * lungeDist;
        this.strikeHitDelivered = false;
      }
    } else if (this.state === 'strike') {
      this.stateTimer -= dt;
      const p =
        1 - Math.max(0, this.stateTimer) / Math.max(0.05, this.config.strikeSec);
      const snap = Math.sin(p * Math.PI);

      bodyTexKey = `monsters/${this.kind}_attack`;
      lungeOffsetX = (this.strikeTargetX - this.strikeOriginX) * snap;
      lungeOffsetY = (this.strikeTargetY - this.strikeOriginY) * snap;

      if (this.kind === 'parrot' || this.kind === 'cloud_crow' || this.kind === 'vine_bat') {
        hop = snap * 5;
        rot = this.facing * snap * 0.28;
      } else if (this.kind === 'squirrel' || this.kind === 'root_golem') {
        rot = this.facing * snap * 0.3;
        scaleY = 1 - snap * 0.14;
        scaleX = this.facing * (1 + snap * 0.14);
      } else if (this.kind === 'hornet_heckler') {
        hop = 5;
        rot = this.facing * snap * 0.32;
      } else {
        rot = this.facing * snap * 0.22;
      }

      if (!this.strikeHitDelivered && p >= 0.42) {
        this.strikeHitDelivered = true;
        if (this.kind === 'pollen_wisp') {
          onStrikeImpact({
            monster: this,
            impactX: this.x + this.facing * 8,
            impactY: this.getCenterY(),
            reach: 0,
            rangedProjectile: {
              startX: this.x + this.facing * 8,
              startY: this.getCenterY(),
              targetX: playerPos.x,
              targetY: playerPos.y - 10,
              speed: 105 * this.speedMult,
              damage: Math.max(1, Math.round(this.config.contactDamage * this.dmgMult)),
            },
          });
        } else {
          const strikeReach =
            this.kind === 'mushroom_goblin'
              ? 36
              : this.kind === 'root_golem'
                ? 46
                : this.kind === 'hornet_heckler'
                  ? 44
                  : this.config.attackRange + 9;
          onStrikeImpact({
            monster: this,
            impactX: this.x + lungeOffsetX + this.facing * 6,
            impactY: this.y + lungeOffsetY - 4,
            reach: strikeReach,
          });
        }
      }

      if (this.stateTimer <= 0) {
        this.state = 'cooldown';
        this.stateTimer = this.config.cooldownSec;
      }
    } else if (this.state === 'cooldown') {
      this.stateTimer -= dt;
      // Gentle recovery breathing in place
      scaleY = 1 + Math.sin(this.breathPhase) * 0.025;
      if (this.stateTimer <= 0) {
        this.state = 'chase';
      }
    }

    // Requirement 5: Hit flash (80ms _flash.png) + squash deformation + backward lean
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
