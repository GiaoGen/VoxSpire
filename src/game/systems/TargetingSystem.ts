import type { Monster } from '@/game/entities/Monster';

export class TargetingSystem {
  findNearestMonster(
    x: number,
    y: number,
    monsters: readonly Monster[]
  ): Monster | null {
    let best: Monster | null = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const dx = m.x - x;
      const dy = m.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = m;
      }
    }
    return best;
  }

  /**
   * Anti-overflow word-bullet target allocation:
   * Allocates N bullets across alive monsters sorted nearest -> farthest,
   * decrementing each monster's projected HP and switching to the next
   * monster as soon as projected HP reaches <= 0. Any overflow wraps back
   * to the nearest alive monster.
   */
  allocateWordTargets(
    originX: number,
    originY: number,
    bulletCount: number,
    damagePerBullet: number,
    monsters: readonly Monster[]
  ): Array<Monster | null> {
    const alive = monsters
      .filter((m) => m.isAlive())
      .sort((a, b) => {
        const da = (a.x - originX) ** 2 + (a.y - originY) ** 2;
        const db = (b.x - originX) ** 2 + (b.y - originY) ** 2;
        return da - db;
      });

    if (alive.length === 0) {
      return new Array<Monster | null>(bulletCount).fill(null);
    }

    const projectedHp = alive.map((m) => m.hp);
    const plan: Array<Monster | null> = [];
    const safeDmg = Math.max(1, damagePerBullet);
    let cursor = 0;

    for (let i = 0; i < bulletCount; i++) {
      // Advance cursor to next monster with remaining projected HP
      while (cursor < alive.length && projectedHp[cursor] <= 0) {
        cursor++;
      }

      if (cursor < alive.length) {
        plan.push(alive[cursor]);
        projectedHp[cursor] -= safeDmg;
      } else {
        // Overflow wraps to nearest alive monster
        plan.push(alive[0]);
      }
    }

    return plan;
  }
}
