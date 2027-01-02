import { computeWaveScaling } from '@/config/difficulty';
import {
  clampPointToPolygon,
  pointInPolygon,
  polygonCenter,
} from '@/config/layers';
import { MONSTER_CONFIGS } from '@/config/monsters';
import { computeDifficultyMultipliers } from '@/config/run';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type {
  DifficultyId,
  LayerConfig,
  MonsterBubble,
  MonsterId,
  Vec2,
} from '@/game/core/types';
import {
  Monster,
  type ConfigureBossOptions,
} from '@/game/entities/Monster';

export interface WaveSpawnUpdateOptions {
  wave: number;
  difficulty: DifficultyId;
  mode: 'free' | 'topic';
  remainingToSpawn: number;
  elitesRemainingToSpawn: number;
  isBossFight?: boolean;
  heroPos?: Vec2;
  spawnIntervalMult?: number;
}

export interface SpawnUpdateOptions {
  isBossFight?: boolean;
  allowElites?: boolean;
  mode?: 'free' | 'topic';
  score?: number;
  wave?: number;
}

export interface SpawnBossOptions extends Omit<ConfigureBossOptions, 'hpMult'> {
  elapsedSec?: number;
  mode?: 'free' | 'topic';
  score?: number;
  wave?: number;
}

let nextTopicBubbleUid = 1;

const ENDLESS_BASIC_TIER_1: readonly MonsterId[] = [
  'parrot',
  'mushroom_goblin',
  'mole_nitpicker',
];
const ENDLESS_BASIC_TIER_2: readonly MonsterId[] = [
  ...ENDLESS_BASIC_TIER_1,
  'squirrel',
  'thorn_beetle',
  'vine_bat',
];
const ENDLESS_BASIC_TIER_3: readonly MonsterId[] = [
  ...ENDLESS_BASIC_TIER_2,
  'pollen_wisp',
  'chameleon_sophist',
];
const ENDLESS_BASIC_TIER_4: readonly MonsterId[] = [
  ...ENDLESS_BASIC_TIER_3,
  'cloud_crow',
];

/**
 * V1.1 multi-layer & score-tiered ecological enemy spawner:
 * - Topic Mode: spawns layer-specific basic ecology (L1-L4) and floor-specific argument elites
 *   (L1: root_golem, L2: scarecrow, L3: hornet_heckler, L4: owl_king + cloud_crow).
 * - Endless Mode: unlocks monsters progressively by cumulative score (§6.3) and applies
 *   score-driven hpMult / dmgMult / speedMult scaling.
 */
export class SpawnSystem {
  private readonly assets: AssetLoader;
  private layer: LayerConfig;
  private floor = 1;

  private spawnTimer = 0.6;
  private eliteTimer = 16.0;
  private lastSpawnIdx = -1;

  constructor(assets: AssetLoader, layer: LayerConfig, floor = 1) {
    this.assets = assets;
    this.layer = layer;
    this.floor = Math.max(1, Math.round(floor));
  }

  setLayer(config: LayerConfig, floor: number): void {
    this.layer = config;
    this.floor = Math.max(1, Math.round(floor));
    this.reset();
  }

  reset(): void {
    this.spawnTimer = 0.6;
    this.eliteTimer = 16.0;
    this.lastSpawnIdx = -1;
  }

  private pickWeightedBasicMonster(
    mode: 'free' | 'topic' = 'topic',
    score = 0
  ): MonsterId {
    if (mode === 'free') {
      const pool =
        score >= 5500
          ? ENDLESS_BASIC_TIER_4
          : score >= 3000
            ? ENDLESS_BASIC_TIER_3
            : score >= 1200
              ? ENDLESS_BASIC_TIER_2
              : ENDLESS_BASIC_TIER_1;
      const idx = Math.floor(Math.random() * pool.length);
      return pool[Math.min(pool.length - 1, idx)] ?? 'parrot';
    }

    const entries = Object.entries(this.layer.monsterWeights).filter(
      ([, w]) => typeof w === 'number' && w > 0
    ) as Array<[MonsterId, number]>;
    if (entries.length === 0) {
      return 'parrot';
    }
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let roll = Math.random() * Math.max(0.01, total);
    for (let i = 0; i < entries.length; i++) {
      roll -= entries[i][1];
      if (roll <= 0) return entries[i][0];
    }
    return entries[entries.length - 1][0];
  }

  private pickEndlessEliteKind(score: number): MonsterId | null {
    if (score < 600) return null;
    if (score < 1200) return 'root_golem';
    if (score < 3000) {
      return Math.random() < 0.5 ? 'root_golem' : 'scarecrow';
    }
    if (score < 5500) {
      return Math.random() < 0.5 ? 'scarecrow' : 'hornet_heckler';
    }
    const allElites: readonly MonsterId[] = [
      'root_golem',
      'scarecrow',
      'hornet_heckler',
    ];
    return allElites[Math.floor(Math.random() * allElites.length)] ?? 'scarecrow';
  }

  private pickSpawnPoint(preferredIndex?: number): { x: number; y: number } {
    const pts = this.layer.spawnPoints;
    if (pts.length === 0) {
      return { x: 120, y: 152 };
    }
    let idx: number;
    if (preferredIndex !== undefined) {
      idx = ((preferredIndex % pts.length) + pts.length) % pts.length;
    } else {
      idx = Math.floor(Math.random() * pts.length);
      if (pts.length > 1 && idx === this.lastSpawnIdx) {
        idx = (idx + 1) % pts.length;
      }
    }
    this.lastSpawnIdx = idx;
    const pt = pts[idx] ?? { x: 120, y: 152 };
    return {
      x: pt.x + (Math.random() - 0.5) * 14,
      y: pt.y + (Math.random() - 0.5) * 10,
    };
  }

  /**
   * V1.3: Picks a random interior spawn point inside walkPolygon for burrow/bloom/drop monsters,
   * staying at least 72px away from heroPos and y <= 262 (above bottom HUD).
   */
  pickInteriorSpawnPoint(heroPos?: Vec2): Vec2 {
    const poly = this.layer.walkPolygon;
    const center = polygonCenter(poly);
    if (poly.length < 3) {
      return { x: center.x, y: Math.min(262, center.y) };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      if (poly[i].x < minX) minX = poly[i].x;
      if (poly[i].x > maxX) maxX = poly[i].x;
      if (poly[i].y < minY) minY = poly[i].y;
      if (poly[i].y > maxY) maxY = poly[i].y;
    }
    const cappedMaxY = Math.min(262, maxY - 8);
    const safeMinY = Math.min(cappedMaxY, minY + 10);
    const safeMinX = minX + 14;
    const safeMaxX = Math.max(safeMinX + 10, maxX - 14);

    let bestPt: Vec2 = { x: center.x, y: Math.min(262, center.y) };
    let bestHeroDist = -1;

    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate: Vec2 = {
        x: safeMinX + Math.random() * (safeMaxX - safeMinX),
        y: safeMinY + Math.random() * Math.max(1, cappedMaxY - safeMinY),
      };
      if (!pointInPolygon(candidate, poly)) continue;
      const clamped = clampPointToPolygon(candidate, poly, 10);
      if (clamped.y > 262) continue;

      if (!heroPos) {
        return clamped;
      }
      const dist = Math.hypot(clamped.x - heroPos.x, clamped.y - heroPos.y);
      if (dist >= 72) {
        return clamped;
      }
      if (dist > bestHeroDist) {
        bestHeroDist = dist;
        bestPt = clamped;
      }
    }

    return bestPt;
  }

  spawnMonster(
    kind: MonsterId,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts?: {
      initialBubble?: MonsterBubble;
      hpMult?: number;
      dmgMult?: number;
      speedMult?: number;
      x?: number;
      y?: number;
      preferredSpawnIdx?: number;
      heroPos?: Vec2;
    }
  ): Monster | null {
    const cfg = MONSTER_CONFIGS[kind];
    if (!cfg.isBoss && !cfg.isTreasure && monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) {
      return null;
    }

    let pt: Vec2;
    if (opts?.x !== undefined && opts?.y !== undefined) {
      pt = { x: opts.x, y: opts.y };
    } else {
      const style = cfg.spawnStyle ?? 'edge';
      if (style === 'burrow' || style === 'bloom' || style === 'drop') {
        pt = this.pickInteriorSpawnPoint(opts?.heroPos);
      } else {
        pt = this.pickSpawnPoint(opts?.preferredSpawnIdx);
      }
    }

    const biomeSpeedMult = cfg.isTreasure
      ? 1.0
      : (this.layer.biomeEnemySpeedMult ?? 1.0);
    const monster = new Monster(
      this.assets,
      kind,
      pt.x,
      pt.y,
      opts?.hpMult ?? 1,
      opts?.dmgMult ?? 1,
      (opts?.speedMult ?? 1) * biomeSpeedMult
    );
    if (opts?.initialBubble) {
      monster.attachBubble(opts.initialBubble);
    }
    monsters.push(monster);
    onSpawn(monster);
    return monster;
  }

  spawnInitialWave(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0,
    opts?: { mode?: 'free' | 'topic'; score?: number; wave?: number }
  ): void {
    const mode = opts?.mode ?? 'topic';
    const score = opts?.score ?? 0;
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec, {
      mode,
      score,
      wave: opts?.wave,
    });
    const count = 4;
    for (let i = 0; i < count; i++) {
      const kind = this.pickWeightedBasicMonster(mode, score);
      this.spawnMonster(kind, monsters, onSpawn, {
        hpMult: diff.hpMult,
        dmgMult: diff.dmgMult,
        speedMult: diff.speedMult,
        preferredSpawnIdx: i,
      });
    }
  }

  spawnTopicElites(
    argumentsList: ReadonlyArray<{ text: string; counterKeywords: string[] }>,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0
  ): Monster[] {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec, {
      mode: 'topic',
    });
    const eliteKind: MonsterId = this.layer.topicEliteKind ?? 'scarecrow';
    const spawned: Monster[] = [];
    const ptsCount = Math.max(1, this.layer.spawnPoints.length);

    for (let i = 0; i < argumentsList.length; i++) {
      const arg = argumentsList[i];
      const spawnIdx = Math.floor((i * ptsCount) / Math.max(1, argumentsList.length));
      const bubble: MonsterBubble = {
        id: `topic_arg_${nextTopicBubbleUid++}`,
        monsterId: '',
        kind: 'topic_argument',
        text: arg.text.trim(),
        counterKeywords: [...arg.counterKeywords],
        stubborn: true,
        tone: 'logic',
      };
      const elite = this.spawnMonster(eliteKind, monsters, onSpawn, {
        initialBubble: bubble,
        hpMult: diff.hpMult,
        dmgMult: diff.dmgMult,
        speedMult: diff.speedMult,
        preferredSpawnIdx: spawnIdx,
      });
      if (elite) {
        elite.isTopicElite = true;
        spawned.push(elite);
      }
    }
    return spawned;
  }

  spawnHalfwayStrawman(
    strawmanBubble: MonsterBubble,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0
  ): Monster | null {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec);
    return this.spawnMonster('scarecrow', monsters, onSpawn, {
      initialBubble: strawmanBubble,
      hpMult: diff.hpMult,
      dmgMult: diff.dmgMult,
      speedMult: diff.speedMult,
    });
  }

  spawnBoss(
    opts: SpawnBossOptions,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void
  ): Monster {
    const diff = computeDifficultyMultipliers(
      this.floor,
      opts.elapsedSec ?? 0,
      {
        mode: opts.mode ?? (opts.isGuardian ? 'free' : 'topic'),
        score: opts.score,
        wave: opts.wave,
      }
    );
    const center = polygonCenter(this.layer.walkPolygon);
    const bossX = Math.round(center.x);
    const bossY = Math.max(118, Math.round(center.y - 36));
    const bossKind: MonsterId = this.layer.biomeRoster?.bossKind ?? 'owl_king';
    const biomeSpeedMult = this.layer.biomeEnemySpeedMult ?? 1.0;

    const boss = new Monster(
      this.assets,
      bossKind,
      bossX,
      bossY,
      1,
      diff.dmgMult,
      diff.speedMult * biomeSpeedMult
    );
    boss.configureBoss({
      isGuardian: opts.isGuardian,
      hpMult: diff.hpMult,
      questions: opts.questions,
      locale: opts.locale,
      onBossShieldDeployed: opts.onBossShieldDeployed,
      onBossShieldBroken: opts.onBossShieldBroken,
      onBossDiveWarning: opts.onBossDiveWarning,
      onBossSummonParrots: opts.onBossSummonParrots,
    });
    monsters.push(boss);
    onSpawn(boss);
    return boss;
  }

  spawnSummonedParrots(
    x: number,
    y: number,
    count: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0
  ): Monster[] {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec);
    const spawned: Monster[] = [];
    const safeCount = Math.max(1, Math.min(4, count));
    const summonKind: MonsterId =
      this.layer.biomeRoster?.bossSummonKind ??
      (this.floor >= 3 ? 'cloud_crow' : 'parrot');
    for (let i = 0; i < safeCount; i++) {
      if (monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) break;
      const angle = (i / safeCount) * Math.PI * 2 + Math.random() * 0.6;
      const sx = Math.max(
        110,
        Math.min(ENGINE_CONSTANTS.LOGICAL_WIDTH - 110, x + Math.cos(angle) * 46)
      );
      const sy = Math.max(
        104,
        Math.min(ENGINE_CONSTANTS.LOGICAL_HEIGHT - 88, y + Math.sin(angle) * 28)
      );
      const m = this.spawnMonster(summonKind, monsters, onSpawn, {
        hpMult: diff.hpMult,
        dmgMult: diff.dmgMult,
        speedMult: diff.speedMult,
        x: sx,
        y: sy,
      });
      if (m) spawned.push(m);
    }
    return spawned;
  }

  spawnRebuttalSquirrel(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    bubble: MonsterBubble,
    elapsedSec = 0
  ): Monster | null {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec);
    return this.spawnMonster('squirrel', monsters, onSpawn, {
      initialBubble: bubble,
      hpMult: diff.hpMult,
      dmgMult: diff.dmgMult,
      speedMult: diff.speedMult,
    });
  }

  spawnEliteScarecrow(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    bubble?: MonsterBubble,
    elapsedSec = 0
  ): Monster | null {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec);
    const eliteKind: MonsterId = this.layer.topicEliteKind ?? 'scarecrow';
    return this.spawnMonster(eliteKind, monsters, onSpawn, {
      initialBubble: bubble,
      hpMult: diff.hpMult,
      dmgMult: diff.dmgMult,
      speedMult: diff.speedMult,
    });
  }

  spawnStressWave(
    count: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0
  ): number {
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec);
    const targetCount = Math.min(
      ENGINE_CONSTANTS.MAX_MONSTERS,
      monsters.length + Math.max(1, count)
    );
    const allBasic: readonly MonsterId[] = ENDLESS_BASIC_TIER_4;
    const allElites: readonly MonsterId[] = [
      'root_golem',
      'scarecrow',
      'hornet_heckler',
    ];
    let spawned = 0;
    while (monsters.length < targetCount) {
      const kind: MonsterId =
        spawned > 0 && spawned % 10 === 0
          ? allElites[Math.floor(spawned / 10) % allElites.length]
          : allBasic[spawned % allBasic.length];
      const created = this.spawnMonster(kind, monsters, onSpawn, {
        hpMult: diff.hpMult,
        dmgMult: diff.dmgMult,
        speedMult: diff.speedMult,
      });
      if (!created) break;
      spawned++;
    }
    return spawned;
  }

  /**
   * V1.2 Wave-quota spawner respecting difficulty preset & progressive wave unlocks.
   * Never attaches interrupting overhead bubbles to monsters during combat.
   */
  updateWaveCombat(
    dt: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts: WaveSpawnUpdateOptions
  ): { spawnedBasic: number; spawnedElite: number } {
    const scaling = computeWaveScaling(opts.wave, opts.difficulty, opts.mode);
    let spawnedBasic = 0;
    let spawnedElite = 0;

    if (opts.isBossFight) {
      let nonBossCount = 0;
      for (let i = 0; i < monsters.length; i++) {
        if (monsters[i].isAlive() && !monsters[i].config.isBoss) {
          nonBossCount++;
        }
      }
      const addCap = opts.difficulty === 'chill' ? 3 : opts.difficulty === 'hyper' ? 6 : 4;
      if (nonBossCount >= addCap) return { spawnedBasic, spawnedElite };
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(3.4, scaling.spawnIntervalSec * 3.2);
        const addKind =
          this.layer.biomeRoster?.bossSummonKind ??
          this.pickWaveBasicMonster(opts.wave);
        const created = this.spawnMonster(addKind, monsters, onSpawn, {
          hpMult: scaling.hpMult,
          dmgMult: scaling.dmgMult,
          speedMult: scaling.speedMult,
          heroPos: opts.heroPos,
        });
        if (created) spawnedBasic += 1;
      }
      return { spawnedBasic, spawnedElite };
    }

    if (opts.remainingToSpawn <= 0 && opts.elitesRemainingToSpawn <= 0) {
      return { spawnedBasic, spawnedElite };
    }

    if (monsters.length >= scaling.maxActiveMonsters) {
      return { spawnedBasic, spawnedElite };
    }

    const intervalMult =
      opts.spawnIntervalMult !== undefined && opts.spawnIntervalMult > 0
        ? opts.spawnIntervalMult
        : 1.0;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = Math.max(0.24, scaling.spawnIntervalSec * intervalMult);
      // Spawn an elite mid-wave when quota has elites remaining
      const shouldSpawnElite =
        opts.elitesRemainingToSpawn > 0 &&
        (opts.remainingToSpawn <= opts.elitesRemainingToSpawn ||
          Math.random() < 0.28);

      if (shouldSpawnElite) {
        const eliteKind = this.pickWaveEliteMonster(opts.wave);
        const created = this.spawnMonster(eliteKind, monsters, onSpawn, {
          hpMult: scaling.hpMult,
          dmgMult: scaling.dmgMult,
          speedMult: scaling.speedMult,
          heroPos: opts.heroPos,
        });
        if (created) {
          created.isTopicElite = opts.mode === 'topic';
          spawnedElite += 1;
        }
      } else if (opts.remainingToSpawn > 0) {
        const kind = this.pickWaveBasicMonster(opts.wave);
        const created = this.spawnMonster(kind, monsters, onSpawn, {
          hpMult: scaling.hpMult,
          dmgMult: scaling.dmgMult,
          speedMult: scaling.speedMult,
          heroPos: opts.heroPos,
        });
        if (created) spawnedBasic += 1;
      }
    }

    return { spawnedBasic, spawnedElite };
  }

  pickWaveBasicMonster(wave: number): MonsterId {
    const roster = this.layer.biomeRoster;
    if (roster) {
      const pool =
        wave >= 5 ? roster.late : wave >= 3 ? roster.mid : roster.early;
      return pool[Math.floor(Math.random() * pool.length)] ?? roster.early[0];
    }

    const pool =
      wave >= 4
        ? ENDLESS_BASIC_TIER_4
        : wave >= 3
          ? ENDLESS_BASIC_TIER_3
          : wave >= 2
            ? ENDLESS_BASIC_TIER_2
            : ENDLESS_BASIC_TIER_1;
    return pool[Math.floor(Math.random() * pool.length)] ?? 'parrot';
  }

  pickWaveEliteMonster(wave: number): MonsterId {
    const roster = this.layer.biomeRoster;
    if (roster) {
      if (wave <= 3) return roster.elites[0];
      return Math.random() < 0.5 ? roster.elites[0] : roster.elites[1];
    }

    if (wave <= 2) return 'root_golem';
    if (wave === 3) return Math.random() < 0.5 ? 'root_golem' : 'scarecrow';
    const elites: readonly MonsterId[] = [
      'root_golem',
      'scarecrow',
      'hornet_heckler',
    ];
    return elites[Math.floor(Math.random() * elites.length)] ?? 'scarecrow';
  }

  /**
   * V1.3: Spawns the biome's gilded treasure monster mid-W2 inside the arena.
   */
  spawnBiomeTreasureMonster(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts: {
      wave: number;
      difficulty: DifficultyId;
      mode: 'free' | 'topic';
      heroPos?: Vec2;
    }
  ): Monster | null {
    const treasureKind: MonsterId =
      this.layer.biomeRoster?.treasureKind ?? 'golden_scarab';
    const scaling = computeWaveScaling(opts.wave, opts.difficulty, opts.mode);
    const pos = this.pickInteriorSpawnPoint(opts.heroPos);
    return this.spawnMonster(treasureKind, monsters, onSpawn, {
      hpMult: Math.max(0.85, scaling.hpMult),
      dmgMult: 0,
      speedMult: 1.0,
      x: pos.x,
      y: pos.y,
      heroPos: opts.heroPos,
    });
  }

  spawnWaveOpeningPack(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts: {
      wave: number;
      difficulty: DifficultyId;
      mode: 'free' | 'topic';
      heroPos?: Vec2;
    }
  ): number {
    const scaling = computeWaveScaling(opts.wave, opts.difficulty, opts.mode);
    const packCount =
      opts.difficulty === 'chill'
        ? 3
        : opts.difficulty === 'hyper'
          ? 5
          : 4;
    let spawned = 0;
    for (let i = 0; i < Math.min(packCount, scaling.totalMonstersInWave); i++) {
      const kind = this.pickWaveBasicMonster(opts.wave);
      const m = this.spawnMonster(kind, monsters, onSpawn, {
        hpMult: scaling.hpMult,
        dmgMult: scaling.dmgMult,
        speedMult: scaling.speedMult,
        preferredSpawnIdx: i,
        heroPos: opts.heroPos,
      });
      if (m) spawned += 1;
    }
    return spawned;
  }

  update(
    dt: number,
    elapsedSec: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts?: SpawnUpdateOptions
  ): void {
    if (monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) return;

    const mode = opts?.mode ?? 'topic';
    const score = opts?.score ?? 0;
    const diff = computeDifficultyMultipliers(this.floor, elapsedSec, {
      mode,
      score,
      wave: opts?.wave,
    });
    const isBossFight = Boolean(opts?.isBossFight);

    if (isBossFight) {
      let nonBossCount = 0;
      for (let i = 0; i < monsters.length; i++) {
        if (monsters[i].isAlive() && !monsters[i].config.isBoss) {
          nonBossCount++;
        }
      }
      if (nonBossCount >= 6) return;
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(3.2, diff.spawnIntervalSec * 3.0);
        const addKind: MonsterId =
          mode === 'topic' && this.floor >= 4
            ? 'cloud_crow'
            : this.pickWeightedBasicMonster(mode, score);
        this.spawnMonster(addKind, monsters, onSpawn, {
          hpMult: diff.hpMult,
          dmgMult: diff.dmgMult,
          speedMult: diff.speedMult,
        });
      }
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = diff.spawnIntervalSec;
      this.spawnMonster(
        this.pickWeightedBasicMonster(mode, score),
        monsters,
        onSpawn,
        {
          hpMult: diff.hpMult,
          dmgMult: diff.dmgMult,
          speedMult: diff.speedMult,
        }
      );
    }

    if (opts?.allowElites !== false) {
      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        const eliteKind =
          mode === 'free'
            ? this.pickEndlessEliteKind(score)
            : this.layer.topicEliteKind ?? 'scarecrow';
        this.eliteTimer = Math.max(10.0, 17.0 - Math.floor(score / 1200) * 1.1);
        if (eliteKind) {
          this.spawnMonster(eliteKind, monsters, onSpawn, {
            hpMult: diff.hpMult,
            dmgMult: diff.dmgMult,
            speedMult: diff.speedMult,
          });
          // Dual elite wave in Endless mode at 5500+ score (§6.3)
          if (mode === 'free' && score >= 5500 && Math.random() < 0.45) {
            const second = this.pickEndlessEliteKind(score);
            if (second) {
              this.spawnMonster(second, monsters, onSpawn, {
                hpMult: diff.hpMult,
                dmgMult: diff.dmgMult,
                speedMult: diff.speedMult,
              });
            }
          }
        }
      }
    }
  }
}
