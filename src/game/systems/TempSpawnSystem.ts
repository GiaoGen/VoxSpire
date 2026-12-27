import type { AssetLoader } from '@/game/core/AssetLoader';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { LayerConfig, MonsterBubble, MonsterId } from '@/game/core/types';
import { Monster } from '@/game/entities/Monster';

export class TempSpawnSystem {
  private readonly assets: AssetLoader;
  private readonly layer: LayerConfig;

  private spawnTimer = 0.6;
  private eliteTimer = 15.0;
  private lastSpawnIdx = -1;

  constructor(assets: AssetLoader, layer: LayerConfig) {
    this.assets = assets;
    this.layer = layer;
  }

  reset(): void {
    this.spawnTimer = 0.5;
    this.eliteTimer = 15.0;
    this.lastSpawnIdx = -1;
  }

  private pickWeightedBasicMonster(): MonsterId {
    const parrotW = this.layer.monsterWeights.parrot ?? 0.55;
    const squirrelW = this.layer.monsterWeights.squirrel ?? 0.45;
    const total = parrotW + squirrelW;
    return Math.random() * total < parrotW ? 'parrot' : 'squirrel';
  }

  private pickSpawnPoint(): { x: number; y: number } {
    const pts = this.layer.spawnPoints;
    let idx = Math.floor(Math.random() * pts.length);
    if (pts.length > 1 && idx === this.lastSpawnIdx) {
      idx = (idx + 1) % pts.length;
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
    initialBubble?: MonsterBubble
  ): Monster | null {
    if (monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) return null;
    const pt = this.pickSpawnPoint();
    const monster = new Monster(this.assets, kind, pt.x, pt.y);
    if (initialBubble) {
      monster.attachBubble(initialBubble);
    }
    monsters.push(monster);
    onSpawn(monster);
    return monster;
  }

  spawnInitialWave(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void
  ): void {
    const starters: MonsterId[] = ['parrot', 'squirrel', 'parrot', 'squirrel'];
    for (const kind of starters) {
      this.spawnMonster(kind, monsters, onSpawn);
    }
  }

  spawnRebuttalSquirrel(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    bubble: MonsterBubble
  ): Monster | null {
    return this.spawnMonster('squirrel', monsters, onSpawn, bubble);
  }

  spawnEliteScarecrow(
    monsters: Monster[],
    onSpawn: (monster: Monster) => void,
    bubble?: MonsterBubble
  ): Monster | null {
    return this.spawnMonster('scarecrow', monsters, onSpawn, bubble);
  }

  spawnStressWave(
    count: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void
  ): number {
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
      const created = this.spawnMonster(kind, monsters, onSpawn);
      if (!created) break;
      spawned++;
    }
    return spawned;
  }

  update(
    dt: number,
    elapsedSec: number,
    monsters: Monster[],
    onSpawn: (monster: Monster) => void
  ): void {
    if (monsters.length >= ENGINE_CONSTANTS.MAX_MONSTERS) return;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const ramp = Math.min(0.45, elapsedSec * 0.005);
      this.spawnTimer = Math.max(
        1.0,
        ENGINE_CONSTANTS.BASE_SPAWN_INTERVAL_SEC - ramp
      );
      this.spawnMonster(this.pickWeightedBasicMonster(), monsters, onSpawn);
    }

    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0) {
      this.eliteTimer = 16.0;
      this.spawnMonster('scarecrow', monsters, onSpawn);
    }
  }
}
