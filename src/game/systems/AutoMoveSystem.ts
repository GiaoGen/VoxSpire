import { clampPointToPolygon, polygonCenter } from '@/config/layers';
import type { Vec2 } from '@/game/core/types';
import type { Monster } from '@/game/entities/Monster';
import type { Player } from '@/game/entities/Player';

const HUD_AVOID_START_Y = 272;

export class AutoMoveSystem {
  private walkPolygon: readonly Vec2[];
  private center: Vec2;
  private orbitAngle = 0;

  constructor(walkPolygon: readonly Vec2[]) {
    this.walkPolygon = walkPolygon;
    this.center = polygonCenter(walkPolygon);
  }

  setWalkPolygon(poly: readonly Vec2[]): void {
    this.walkPolygon = poly;
    this.center = polygonCenter(poly);
  }

  update(
    dt: number,
    player: Player,
    monsters: readonly Monster[]
  ): void {
    if (player.dead || dt <= 0) {
      player.vx = 0;
      player.vy = 0;
      return;
    }

    let steerX = 0;
    let steerY = 0;
    let nearestDist = Infinity;
    let nearestMonster: Monster | null = null;
    let threatCount = 0;
    let dodgingDive = false;

    // 0. Stage 4: High-priority perpendicular dodge away from Owl King crimson dive lane!
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      const lane = m.getActiveDiveLane();
      if (!lane) continue;

      const lx = lane.x2 - lane.x1;
      const ly = lane.y2 - lane.y1;
      const lenSq = lx * lx + ly * ly;
      if (lenSq < 1) continue;
      const len = Math.sqrt(lenSq);
      const t = Math.max(
        0,
        Math.min(1, ((player.x - lane.x1) * lx + (player.y - lane.y1) * ly) / lenSq)
      );
      const closestX = lane.x1 + lx * t;
      const closestY = lane.y1 + ly * t;
      const offX = player.x - closestX;
      const offY = player.y - closestY;
      const perpDist = Math.hypot(offX, offY);

      if (perpDist < 68) {
        dodgingDive = true;
        threatCount++;
        const perpX = -ly / len;
        const perpY = lx / len;
        let sideSign: number;
        if (perpDist > 4) {
          sideSign = offX * perpX + offY * perpY >= 0 ? 1 : -1;
        } else {
          // Right on the line: dodge toward arena center so hero stays cleanly on deck
          const toCenterDot =
            (this.center.x - player.x) * perpX +
            (this.center.y - player.y) * perpY;
          sideSign = toCenterDot >= 0 ? 1 : -1;
        }
        const urgency = 1 - perpDist / 68;
        const dodgeWeight = 2.8 + urgency * 5.2;
        steerX += perpX * sideSign * dodgeWeight;
        steerY += perpY * sideSign * dodgeWeight;
      }
    }

    // 1. Repulsion from nearby monsters (2.5x stronger during telegraph/strike)
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;

      const dx = player.x - m.x;
      const dy = player.y - m.y;
      const dist = Math.hypot(dx, dy);

      if (dist < nearestDist) {
        nearestDist = dist;
        nearestMonster = m;
      }

      const dangerRadius =
        m.state === 'telegraph' || m.state === 'strike'
          ? m.config.attackRange + 74
          : 108;

      if (dist < dangerRadius) {
        threatCount++;
        const safeDist = Math.max(8, dist);
        const nx = dx / safeDist;
        const ny = dy / safeDist;
        const closeness = 1 - dist / dangerRadius;
        const telegraphBoost =
          m.state === 'telegraph'
            ? 2.6
            : m.state === 'strike'
              ? 2.1
              : 1.0;
        const weight = (closeness * closeness * 2.4 + 0.35) * telegraphBoost;
        steerX += nx * weight;
        steerY += ny * weight;

        // Add subtle perpendicular strafe when a monster is telegraphing to dodge lunges
        if (m.state === 'telegraph' || m.state === 'strike') {
          const cross =
            (this.center.x - player.x) * ny - (this.center.y - player.y) * nx;
          const strafeSign = cross >= 0 ? -1 : 1;
          steerX += -ny * strafeSign * 0.75 * closeness;
          steerY += nx * strafeSign * 0.75 * closeness;
        }
      }
    }

    // 2. Soft pull toward deck center when near edges or far from center
    const toCenterX = this.center.x - player.x;
    const toCenterY = this.center.y - player.y;
    const centerDist = Math.hypot(toCenterX, toCenterY);
    if (centerDist > 18) {
      const edgeFactor = Math.max(0, (centerDist - 52) / 90);
      const centerWeight = 0.25 + edgeFactor * edgeFactor * 1.9;
      steerX += (toCenterX / centerDist) * centerWeight;
      steerY += (toCenterY / centerDist) * centerWeight;
    }

    // 3. Avoid bottom HUD safe zone (y > 272)
    if (player.y > HUD_AVOID_START_Y - 12) {
      const depth = Math.min(1, (player.y - (HUD_AVOID_START_Y - 12)) / 24);
      steerY -= depth * 2.4;
    }

    // 4. Knight gentle engagement positioning when safe and enemies are far
    if (
      player.heroId === 'acorn_knight' &&
      nearestMonster &&
      threatCount === 0 &&
      nearestDist > 105
    ) {
      const dx = nearestMonster.x - player.x;
      const dy = nearestMonster.y - player.y;
      const d = Math.max(1, nearestDist);
      steerX += (dx / d) * 0.65;
      steerY += (dy / d) * 0.65;
    }

    // 5. Gentle figure-8 / orbit sway when arena is calm so hero feels alive
    if (threatCount === 0 && Math.hypot(steerX, steerY) < 0.35) {
      this.orbitAngle += dt * 1.1;
      const patrolX = this.center.x + Math.cos(this.orbitAngle) * 32;
      const patrolY = this.center.y + Math.sin(this.orbitAngle * 1.3) * 16;
      const pdx = patrolX - player.x;
      const pdy = patrolY - player.y;
      const pd = Math.hypot(pdx, pdy);
      if (pd > 6) {
        steerX += (pdx / pd) * 0.45;
        steerY += (pdy / pd) * 0.45;
      }
    }

    // Normalize desired velocity and smoothly blend
    const steerLen = Math.hypot(steerX, steerY);
    let desiredVx = 0;
    let desiredVy = 0;
    if (steerLen > 0.14) {
      const speedScale = Math.min(1, steerLen);
      const diveBoost = dodgingDive ? 1.22 : 1.0;
      const spd = player.config.moveSpeed * speedScale * diveBoost;
      desiredVx = (steerX / steerLen) * spd;
      desiredVy = (steerY / steerLen) * spd;
    }

    const blend = Math.min(1, dt * (dodgingDive ? 15 : 10));
    player.vx += (desiredVx - player.vx) * blend;
    player.vy += (desiredVy - player.vy) * blend;

    const candidate: Vec2 = {
      x: player.x + player.vx * dt,
      y: Math.min(HUD_AVOID_START_Y, player.y + player.vy * dt),
    };

    const clamped = clampPointToPolygon(candidate, this.walkPolygon, 8);
    // Recompute actual achieved velocity so wall sliding feels natural and animation stays truthful
    if (dt > 0.0001) {
      player.vx = (clamped.x - player.x) / dt;
      player.vy = (clamped.y - player.y) / dt;
    }
    player.x = clamped.x;
    player.y = clamped.y;
  }
}
