import { polygonCenter } from '@/config/layers';
import { computeDifficultyMultipliers } from '@/config/run';
import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { LayerConfig, MonsterBubble, MonsterId } from '@/game/core/types';
import {
  Monster,
  type ConfigureBossOptions,
} from '@/game/entities/Monster';

export interface SpawnUpdateOptions {
  isBossFight?: boolean;
  allowElites?: boolean;
  mode?: 'free' | 'topic';
  score?: number;
  wave?: number;
}

export interface SpawnBossOptions extends Omit<ConfigureBossOptions, 'hpMult'> {
  elapsedSec?: number;
}

let nextTopicBubbleUid = 1;

/**
 * Stage 4 multi-layer enemy spawner (evolution of TempSpawnSystem):
 * - Scales HP & spawn cadence across World Tree floors via `computeDifficultyMultipliers`
 * - Respects layer `monsterWeights` and `MAX_MONSTERS = 30`
 * - Supports Topic Mode elites, Free Mode 50%-vine Strawman, Owl King / Cloud Guardian bosses,
 *   and Boss-summoned parrots.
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

  private pickWeightedBasicMonster(): MonsterId {
    const parrotW = this.layer.monsterWeights.parrot ?? 0.55;
    const squirrelW = this.layer.monsterWeights.squirrel ?? 0.45;
    const total = Math.max(0.01, parrotW + squirrelW);
    return Math.random() * total < parrotW ? 'parrot' : 'squirrel';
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

  spawnMonster(
    kind: MonsterId,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    opts?: {
      initialBubble?: MonsterBubble;
      hpMult?: number;
      x?: number;
      y?: number;
      preferredSpawnIdx?: number;
    }
  ): Monster | null {
    if (kind !== 'owl_king' && monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) {
      return null;
    }
    const pt =
      opts?.x !== undefined && opts?.y !== undefined
        ? { x: opts.x, y: opts.y }
        : this.pickSpawnPoint(opts?.preferredSpawnIdx);
    const monster = new Monster(
      this.assets,
      kind,
      pt.x,
      pt.y,
      opts?.hpMult ?? 1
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
    elapsedSec = 0
  ): void {
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    const count = 4;
    for (let i = 0; i < count; i++) {
      const kind = this.pickWeightedBasicMonster();
      this.spawnMonster(kind, monsters, onSpawn, {
        hpMult,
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
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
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
      const elite = this.spawnMonster('scarecrow', monsters, onSpawn, {
        initialBubble: bubble,
        hpMult,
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
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    return this.spawnMonster('scarecrow', monsters, onSpawn, {
      initialBubble: strawmanBubble,
      hpMult,
    });
  }

  spawnBoss(
    opts: SpawnBossOptions,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void
  ): Monster {
    const { hpMult } = computeDifficultyMultipliers(
      this.floor,
      opts.elapsedSec ?? 0
    );
    const center = polygonCenter(this.layer.walkPolygon);
    const bossX = Math.round(center.x);
    const bossY = Math.max(118, Math.round(center.y - 36));

    const boss = new Monster(this.assets, 'owl_king', bossX, bossY, 1);
    boss.configureBoss({
      isGuardian: opts.isGuardian,
      hpMult,
      questions: opts.questions,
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
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    const spawned: Monster[] = [];
    const safeCount = Math.max(1, Math.min(4, count));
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
      const m = this.spawnMonster('parrot', monsters, onSpawn, {
        hpMult,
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
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    return this.spawnMonster('squirrel', monsters, onSpawn, {
      initialBubble: bubble,
      hpMult,
    });
  }

  spawnEliteScarecrow(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    bubble?: MonsterBubble,
    elapsedSec = 0
  ): Monster | null {
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    return this.spawnMonster('scarecrow', monsters, onSpawn, {
      initialBubble: bubble,
      hpMult,
    });
  }

  spawnStressWave(
    count: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    elapsedSec = 0
  ): number {
    const { hpMult } = computeDifficultyMultipliers(this.floor, elapsedSec);
    const targetCount = Math.min(
      ENGINE_CONSTANTS.MAX_MONSTERS,
      monsters.length + Math.max(1, count)
    );
    let spawned = 0;
    while (monsters.length < targetCount) {
      const kind: MonsterId =
        spawned > 0 && spawned % 10 === 0
          ? 'scarecrow'
          : this.pickWeightedBasicMonster();
      const created = this.spawnMonster(kind, monsters, onSpawn, { hpMult });
      if (!created) break;
      spawned++;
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

    const diff = computeDifficultyMultipliers(this.floor, elapsedSec, {
      mode: opts?.mode,
      score: opts?.score,
      wave: opts?.wave,
    });
    const isBossFight = Boolean(opts?.isBossFight);

    if (isBossFight) {
      // Keep ambient add count low during boss fights so Owl King's duel stays readable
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
        this.spawnMonster(this.pickWeightedBasicMonster(), monsters, onSpawn, {
          hpMult: diff.hpMult,
        });
      }
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = diff.spawnIntervalSec;
      this.spawnMonster(this.pickWeightedBasicMonster(), monsters, onSpawn, {
        hpMult: diff.hpMult,
      });
    }

    if (opts?.allowElites !== false) {
      this.eliteTimer -= dt;
      if (this.eliteTimer <= 0) {
        this.eliteTimer = Math.max(11.0, 17.5 - (this.floor - 1) * 1.2);
        this.spawnMonster('scarecrow', monsters, onSpawn, {
          hpMult: diff.hpMult,
        });
      }
    }
  }
}
