import { clampPointToPolygon, polygonCenter } from '@/config/layers';
import type {
  EnemyProjectileReadonly,
  GroundHazardReadonly,
  PickupReadonly,
  Vec2,
} from '@/game/core/types';
import type { Monster } from '@/game/entities/Monster';
import type { Player } from '@/game/entities/Player';

const HUD_AVOID_START_Y = 272;
const DIRECTION_COUNT = 16;
const LOOKAHEAD_T1 = 0.18;
const LOOKAHEAD_T2 = 0.36;
const TCPA_WINDOW_SEC = 0.85;
const PROJECTILE_SAFE_PAD = 24;
const HAZARD_SAFE_PAD = 14;
const DIRECTION_INERTIA_BONUS = 0.12;

const SIDESTEP_TRIGGER_SEC = 0.24;
const SIDESTEP_DURATION_SEC = 0.16;
const SIDESTEP_SPEED_MULT = 2.1;
const SIDESTEP_BASE_CD_SEC = 1.8;
const SIDESTEP_MIN_CD_SEC = 1.0;

export interface AutoMoveThreats {
  projectiles?: readonly EnemyProjectileReadonly[];
  hazards?: readonly GroundHazardReadonly[];
  pickups?: readonly PickupReadonly[];
  dodgeAgilityPct?: number;
  lowHpDesperation?: boolean;
  onSidestep?: (x: number, y: number, dirX: number, dirY: number) => void;
}

interface CandidateDir {
  readonly dx: number;
  readonly dy: number;
  readonly isStationary: boolean;
}

const CANDIDATE_DIRS: readonly CandidateDir[] = (() => {
  const dirs: CandidateDir[] = [{ dx: 0, dy: 0, isStationary: true }];
  for (let i = 0; i < DIRECTION_COUNT; i++) {
    const angle = (i * Math.PI * 2) / DIRECTION_COUNT;
    dirs.push({
      dx: Math.cos(angle),
      dy: Math.sin(angle),
      isStationary: false,
    });
  }
  return dirs;
})();

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    return Math.hypot(px - x1, py - y1);
  }
  const t = Math.max(
    0,
    Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq)
  );
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

function distToHazard(
  px: number,
  py: number,
  hazard: GroundHazardReadonly
): number {
  if (
    hazard.shape === 'capsule' &&
    hazard.x2 !== undefined &&
    hazard.y2 !== undefined
  ) {
    return distToSegment(px, py, hazard.x1, hazard.y1, hazard.x2, hazard.y2);
  }
  return Math.hypot(px - hazard.x1, py - hazard.y1);
}

function computeTcpa(
  px: number,
  py: number,
  vx: number,
  vy: number,
  qx: number,
  qy: number,
  qvx: number,
  qvy: number,
  maxWindow: number
): { tcpa: number; minDist: number } {
  const rx = px - qx;
  const ry = py - qy;
  const rvx = vx - qvx;
  const rvy = vy - qvy;
  const rvSq = rvx * rvx + rvy * rvy;
  const tcpa =
    rvSq > 1e-4
      ? Math.max(0, Math.min(maxWindow, -(rx * rvx + ry * rvy) / rvSq))
      : 0;
  const minDist = Math.hypot(rx + rvx * tcpa, ry + rvy * tcpa);
  return { tcpa, minDist };
}

interface AnalyzedProjectile {
  readonly proj: EnemyProjectileReadonly;
  readonly maxWin: number;
  readonly speed: number;
  readonly ux: number;
  readonly uy: number;
  readonly stayTcpa: number;
  readonly stayMinDist: number;
  readonly threatening: boolean;
}

interface DiveLaneThreat {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly progress: number;
}

export class AutoMoveSystem {
  private walkPolygon: readonly Vec2[];
  private center: Vec2;
  private orbitAngle = 0;
  private speedMult = 1.0;

  private lastMoveDirX = 0;
  private lastMoveDirY = 0;

  private sidestepTimer = 0;
  private sidestepCooldown = 0;
  private sidestepDirX = 0;
  private sidestepDirY = 0;

  constructor(walkPolygon: readonly Vec2[]) {
    this.walkPolygon = walkPolygon;
    this.center = polygonCenter(walkPolygon);
  }

  setWalkPolygon(poly: readonly Vec2[]): void {
    this.walkPolygon = poly;
    this.center = polygonCenter(poly);
  }

  setSpeedMult(mult: number): void {
    this.speedMult = Math.max(
      0.5,
      Math.min(2.0, Number.isFinite(mult) ? mult : 1)
    );
  }

  isSidestepping(): boolean {
    return this.sidestepTimer > 0;
  }

  getSidestepCooldown(): number {
    return this.sidestepCooldown;
  }

  reset(): void {
    this.orbitAngle = 0;
    this.lastMoveDirX = 0;
    this.lastMoveDirY = 0;
    this.sidestepTimer = 0;
    this.sidestepCooldown = 0;
    this.sidestepDirX = 0;
    this.sidestepDirY = 0;
  }

  private clampToArena(x: number, y: number): Vec2 {
    return clampPointToPolygon(
      { x, y: Math.min(HUD_AVOID_START_Y, y) },
      this.walkPolygon,
      8
    );
  }

  update(
    dt: number,
    player: Player,
    monsters: readonly Monster[],
    threats?: AutoMoveThreats
  ): void {
    if (player.dead || dt <= 0) {
      player.vx = 0;
      player.vy = 0;
      return;
    }

    if (this.sidestepCooldown > 0) {
      this.sidestepCooldown = Math.max(0, this.sidestepCooldown - dt);
    }

    const lowHpDesperation = Boolean(threats?.lowHpDesperation);
    const baseSpeed =
      player.config.moveSpeed *
      this.speedMult *
      (lowHpDesperation ? 1.12 : 1.0);

    // Continue active sidestep burst if still in progress
    if (this.sidestepTimer > 0) {
      this.sidestepTimer = Math.max(0, this.sidestepTimer - dt);
      const stepSpeed = baseSpeed * SIDESTEP_SPEED_MULT;
      player.vx = this.sidestepDirX * stepSpeed;
      player.vy = this.sidestepDirY * stepSpeed;
      this.applyClampedMovement(dt, player);
      return;
    }

    const projectiles = threats?.projectiles ?? [];
    const hazards = threats?.hazards ?? [];
    const pickups = threats?.pickups ?? [];

    // 1. Pre-analyze projectiles, boss dive lanes, and living monsters
    const analyzedProj: AnalyzedProjectile[] = [];
    let imminentImpact = false;
    let hasHighThreat = false;

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const maxWin = Math.min(
        TCPA_WINDOW_SEC,
        Math.max(0.05, p.maxAge - p.age)
      );
      const speed = Math.hypot(p.vx, p.vy);
      const ux = speed > 1e-4 ? p.vx / speed : 0;
      const uy = speed > 1e-4 ? p.vy / speed : 0;
      const { tcpa: stayTcpa, minDist: stayMinDist } = computeTcpa(
        player.x,
        player.y,
        0,
        0,
        p.x,
        p.y,
        p.vx,
        p.vy,
        maxWin
      );
      const safeRad = p.radius + PROJECTILE_SAFE_PAD;
      const threatening = stayMinDist < safeRad + 12;
      if (threatening) {
        hasHighThreat = true;
      }
      if (stayTcpa < SIDESTEP_TRIGGER_SEC && stayMinDist < p.radius + 16) {
        imminentImpact = true;
      }
      analyzedProj.push({
        proj: p,
        maxWin,
        speed,
        ux,
        uy,
        stayTcpa,
        stayMinDist,
        threatening,
      });
    }

    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      const dNow = distToHazard(player.x, player.y, h);
      if (dNow < h.radius + HAZARD_SAFE_PAD + 10) {
        hasHighThreat = true;
      }
      if (
        dNow < h.radius + 10 &&
        (h.phase === 'active' || h.timeLeft < SIDESTEP_TRIGGER_SEC)
      ) {
        imminentImpact = true;
      }
    }

    const aliveMonsters: Monster[] = [];
    const diveLanes: DiveLaneThreat[] = [];
    let nearestMonster: Monster | null = null;
    let nearestMonsterDist = Infinity;

    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i];
      if (!m.isAlive()) continue;
      aliveMonsters.push(m);
      const dist = Math.hypot(player.x - m.x, player.y - m.y);
      if (dist < nearestMonsterDist) {
        nearestMonsterDist = dist;
        nearestMonster = m;
      }
      const dangerR =
        m.state === 'telegraph' || m.state === 'strike'
          ? m.config.attackRange + 74
          : 108;
      if (dist < dangerR) {
        hasHighThreat = true;
      }
      const lane = m.getActiveDiveLane();
      if (lane) {
        diveLanes.push(lane);
        const laneDist = distToSegment(
          player.x,
          player.y,
          lane.x1,
          lane.y1,
          lane.x2,
          lane.y2
        );
        if (laneDist < 68) {
          hasHighThreat = true;
          if (laneDist < 46 && lane.progress >= 0.72) {
            imminentImpact = true;
          }
        }
      }
    }

    // 2. Check Auto-Sidestep trigger when facing imminent guaranteed hit
    if (imminentImpact && this.sidestepCooldown <= 0) {
      const sidestepDir = this.chooseBestDirection({
        player,
        evalSpeed: baseSpeed * SIDESTEP_SPEED_MULT,
        t1: 0.1,
        t2: SIDESTEP_DURATION_SEC,
        forSidestep: true,
        analyzedProj,
        hazards,
        diveLanes,
        aliveMonsters,
        pickups,
        nearestMonster,
        nearestMonsterDist,
        hasHighThreat: true,
        lowHpDesperation,
      });

      if (!sidestepDir.isStationary) {
        const agility = Math.max(
          0,
          Math.min(0.6, threats?.dodgeAgilityPct ?? 0)
        );
        const cd = Math.max(
          SIDESTEP_MIN_CD_SEC,
          SIDESTEP_BASE_CD_SEC * (1 - agility)
        );
        this.sidestepDirX = sidestepDir.dx;
        this.sidestepDirY = sidestepDir.dy;
        this.sidestepTimer = Math.max(0, SIDESTEP_DURATION_SEC - dt);
        this.sidestepCooldown = cd;
        this.lastMoveDirX = sidestepDir.dx;
        this.lastMoveDirY = sidestepDir.dy;

        threats?.onSidestep?.(
          player.x,
          player.y,
          sidestepDir.dx,
          sidestepDir.dy
        );

        const stepSpeed = baseSpeed * SIDESTEP_SPEED_MULT;
        player.vx = this.sidestepDirX * stepSpeed;
        player.vy = this.sidestepDirY * stepSpeed;
        this.applyClampedMovement(dt, player);
        return;
      }
    }

    // 3. Advance calm orbit angle when arena is peaceful
    if (!hasHighThreat) {
      this.orbitAngle += dt * 1.1;
    }

    // 4. 16-direction + stationary Context Steering lookahead evaluation
    const bestDir = this.chooseBestDirection({
      player,
      evalSpeed: baseSpeed,
      t1: LOOKAHEAD_T1,
      t2: LOOKAHEAD_T2,
      forSidestep: false,
      analyzedProj,
      hazards,
      diveLanes,
      aliveMonsters,
      pickups,
      nearestMonster,
      nearestMonsterDist,
      hasHighThreat,
      lowHpDesperation,
    });

    const desiredVx = bestDir.dx * baseSpeed;
    const desiredVy = bestDir.dy * baseSpeed;
    const blend = Math.min(1, dt * (hasHighThreat ? 18 : 11));
    player.vx += (desiredVx - player.vx) * blend;
    player.vy += (desiredVy - player.vy) * blend;

    const achievedLen = Math.hypot(player.vx, player.vy);
    if (achievedLen > 2) {
      this.lastMoveDirX = player.vx / achievedLen;
      this.lastMoveDirY = player.vy / achievedLen;
    } else if (bestDir.isStationary) {
      this.lastMoveDirX = 0;
      this.lastMoveDirY = 0;
    }

    this.applyClampedMovement(dt, player);
  }

  private applyClampedMovement(dt: number, player: Player): void {
    const candidate: Vec2 = {
      x: player.x + player.vx * dt,
      y: Math.min(HUD_AVOID_START_Y, player.y + player.vy * dt),
    };
    const clamped = clampPointToPolygon(candidate, this.walkPolygon, 8);
    if (dt > 0.0001) {
      player.vx = (clamped.x - player.x) / dt;
      player.vy = (clamped.y - player.y) / dt;
    }
    player.x = clamped.x;
    player.y = clamped.y;
  }

  private chooseBestDirection(ctx: {
    player: Player;
    evalSpeed: number;
    t1: number;
    t2: number;
    forSidestep: boolean;
    analyzedProj: readonly AnalyzedProjectile[];
    hazards: readonly GroundHazardReadonly[];
    diveLanes: readonly DiveLaneThreat[];
    aliveMonsters: readonly Monster[];
    pickups: readonly PickupReadonly[];
    nearestMonster: Monster | null;
    nearestMonsterDist: number;
    hasHighThreat: boolean;
    lowHpDesperation: boolean;
  }): CandidateDir {
    const {
      player,
      evalSpeed,
      t1,
      t2,
      forSidestep,
      analyzedProj,
      hazards,
      diveLanes,
      aliveMonsters,
      pickups,
      nearestMonster,
      nearestMonsterDist,
      hasHighThreat,
      lowHpDesperation,
    } = ctx;

    const hpRatio = player.maxHp > 0 ? player.hp / player.maxHp : 1;
    const stepDist2 = Math.max(1, evalSpeed * t2);

    // Check if there is an active dew or coin target
    let hasUrgentDew = false;
    if (hpRatio < 0.75) {
      for (let i = 0; i < pickups.length; i++) {
        const pk = pickups[i];
        if (
          pk.kind === 'dew' &&
          Math.hypot(pk.x - player.x, pk.y - player.y) < 260
        ) {
          hasUrgentDew = true;
          break;
        }
      }
    }

    const patrolX = this.center.x + Math.cos(this.orbitAngle) * 32;
    const patrolY = this.center.y + Math.sin(this.orbitAngle * 1.3) * 16;

    let bestDir: CandidateDir = CANDIDATE_DIRS[0];
    let bestScore = -Infinity;

    const startIdx = forSidestep ? 1 : 0;
    for (let c = startIdx; c < CANDIDATE_DIRS.length; c++) {
      const cand = CANDIDATE_DIRS[c];
      const vx = cand.dx * evalSpeed;
      const vy = cand.dy * evalSpeed;

      const raw1x = player.x + vx * t1;
      const raw1y = player.y + vy * t1;
      const raw2x = player.x + vx * t2;
      const raw2y = player.y + vy * t2;

      const p1 = this.clampToArena(raw1x, raw1y);
      const p2 = this.clampToArena(raw2x, raw2y);

      let score = 0;

      // A. Arena wall & bottom HUD avoidance
      const clip1 = Math.hypot(raw1x - p1.x, raw1y - p1.y);
      const clip2 = Math.hypot(raw2x - p2.x, raw2y - p2.y);
      score -= clip1 * 0.45 + clip2 * 0.35;

      if (p1.y > HUD_AVOID_START_Y - 12) {
        score -= ((p1.y - (HUD_AVOID_START_Y - 12)) / 12) * 3.0;
      }
      if (p2.y > HUD_AVOID_START_Y - 12) {
        score -= ((p2.y - (HUD_AVOID_START_Y - 12)) / 12) * 2.0;
      }

      // B. Projectile TCPA prediction (0..0.85s) + perpendicular cut priority
      for (let i = 0; i < analyzedProj.length; i++) {
        const ap = analyzedProj[i];
        const p = ap.proj;
        const safeRad = p.radius + PROJECTILE_SAFE_PAD;

        const phase1Win = forSidestep ? Math.min(t2, ap.maxWin) : ap.maxWin;
        const { tcpa } = computeTcpa(
          player.x,
          player.y,
          vx,
          vy,
          p.x,
          p.y,
          p.vx,
          p.vy,
          phase1Win
        );

        const heroAtTcpa = this.clampToArena(
          player.x + vx * tcpa,
          player.y + vy * tcpa
        );
        const projAtTcpaX = p.x + p.vx * tcpa;
        const projAtTcpaY = p.y + p.vy * tcpa;
        let dClosest = Math.hypot(
          heroAtTcpa.x - projAtTcpaX,
          heroAtTcpa.y - projAtTcpaY
        );

        // After sidestep ends at t2, verify hero is truly clear of the bullet's continuing line
        if (forSidestep && ap.maxWin > t2) {
          const post = computeTcpa(
            p2.x,
            p2.y,
            0,
            0,
            p.x + p.vx * t2,
            p.y + p.vy * t2,
            p.vx,
            p.vy,
            ap.maxWin - t2
          );
          if (post.minDist < dClosest) {
            dClosest = post.minDist;
          }
        }

        if (t1 <= ap.maxWin) {
          const d1 = Math.hypot(
            p1.x - (p.x + p.vx * t1),
            p1.y - (p.y + p.vy * t1)
          );
          if (d1 < dClosest) dClosest = d1;
        }
        if (t2 <= ap.maxWin) {
          const d2 = Math.hypot(
            p2.x - (p.x + p.vx * t2),
            p2.y - (p.y + p.vy * t2)
          );
          if (d2 < dClosest) dClosest = d2;
        }

        if (dClosest < safeRad) {
          const closeness = 1 - dClosest / safeRad;
          const urgency = Math.min(
            4.5,
            1 / Math.max(0.15, ap.stayTcpa + 0.1)
          );
          score -= (closeness * closeness * 22 + closeness * 7) * urgency;
        }

        // Strongly prefer cutting perpendicular to an incoming projectile trajectory
        if (ap.threatening && ap.speed > 1 && !cand.isStationary) {
          const perpDot = Math.abs(cand.dx * -ap.uy + cand.dy * ap.ux);
          const parallelDot = Math.abs(cand.dx * ap.ux + cand.dy * ap.uy);
          const perpBoost = forSidestep ? 6.0 : 3.4;
          score += perpDot * perpBoost - parallelDot * (forSidestep ? 3.5 : 1.8);

          const latNow = Math.abs(
            (player.x - p.x) * -ap.uy + (player.y - p.y) * ap.ux
          );
          const latNext = Math.abs(
            (p2.x - p.x) * -ap.uy + (p2.y - p.y) * ap.ux
          );
          score += Math.max(-2.5, Math.min(5.0, (latNext - latNow) * 0.18));
        }
      }

      // C. Circle & Capsule GroundHazard avoidance (weighted by 1 / max(0.15, timeLeft))
      for (let i = 0; i < hazards.length; i++) {
        const h = hazards[i];
        const timeWeight =
          Math.min(8.0, 1 / Math.max(0.15, h.timeLeft)) *
          (h.phase === 'active' ? 1.35 : 1.0);
        const safeRad = h.radius + HAZARD_SAFE_PAD;

        const d1 = distToHazard(p1.x, p1.y, h);
        const d2 = distToHazard(p2.x, p2.y, h);

        if (d1 < safeRad) {
          const c1 = 1 - d1 / safeRad;
          score -= (c1 * c1 * 14 + c1 * 5) * timeWeight * 0.6;
          if (d1 < h.radius) score -= 10 * timeWeight * 0.6;
        }
        if (d2 < safeRad) {
          const c2 = 1 - d2 / safeRad;
          score -= (c2 * c2 * 14 + c2 * 5) * timeWeight * 0.4;
          if (d2 < h.radius) score -= 10 * timeWeight * 0.4;
        }
      }

      // D. Boss crimson dive lanes
      for (let i = 0; i < diveLanes.length; i++) {
        const lane = diveLanes[i];
        const laneWeight = 4.5 + lane.progress * 3.5;
        const laneSafe = 68;
        const d1 = distToSegment(p1.x, p1.y, lane.x1, lane.y1, lane.x2, lane.y2);
        const d2 = distToSegment(p2.x, p2.y, lane.x1, lane.y1, lane.x2, lane.y2);
        if (d1 < laneSafe) {
          const c1 = 1 - d1 / laneSafe;
          score -= (c1 * c1 * 14 + c1 * 5) * laneWeight * 0.6;
        }
        if (d2 < laneSafe) {
          const c2 = 1 - d2 / laneSafe;
          score -= (c2 * c2 * 14 + c2 * 5) * laneWeight * 0.4;
        }
      }

      // E. Monster & telegraph/strike avoidance + anti-encirclement openness
      let crowdedCount = 0;
      for (let i = 0; i < aliveMonsters.length; i++) {
        const m = aliveMonsters[i];
        const isWindup = m.state === 'telegraph' || m.state === 'strike';
        const dangerRadius = isWindup ? m.config.attackRange + 74 : 108;
        const stateBoost =
          m.state === 'telegraph' ? 2.6 : m.state === 'strike' ? 2.1 : 1.0;

        const d1 = Math.hypot(p1.x - m.x, p1.y - m.y);
        const d2 = Math.hypot(p2.x - m.x, p2.y - m.y);

        if (d1 < dangerRadius) {
          const c1 = 1 - d1 / dangerRadius;
          score -= (c1 * c1 * 6.5 + c1 * 1.6) * stateBoost * 0.6;
        }
        if (d2 < dangerRadius) {
          const c2 = 1 - d2 / dangerRadius;
          score -= (c2 * c2 * 6.5 + c2 * 1.6) * stateBoost * 0.4;
        }
        if (d2 < 118) {
          crowdedCount++;
        }
      }

      // Penalize diving into crowded encirclement pockets
      if (crowdedCount >= 3) {
        score -= (crowdedCount - 2) * 1.45;
      }

      // Soft center openness bias (prevents corner trapping)
      const centerDist2 = Math.hypot(
        p2.x - this.center.x,
        p2.y - this.center.y
      );
      const edgeExcess = Math.max(0, centerDist2 - 56) / 92;
      score -= edgeExcess * edgeExcess * (lowHpDesperation ? 2.6 : 1.75);

      // F. Directional inertia (+0.12) for smooth non-jittery arcs
      if (
        !forSidestep &&
        !cand.isStationary &&
        (this.lastMoveDirX !== 0 || this.lastMoveDirY !== 0)
      ) {
        score +=
          (cand.dx * this.lastMoveDirX + cand.dy * this.lastMoveDirY) *
          DIRECTION_INERTIA_BONUS;
      }

      // G. Pickup interest: high priority dew when HP < 75%, opportunistic coin when safe
      if (!forSidestep && pickups.length > 0) {
        for (let i = 0; i < pickups.length; i++) {
          const pk = pickups[i];
          const dNow = Math.hypot(pk.x - player.x, pk.y - player.y);
          const d2 = Math.hypot(pk.x - p2.x, pk.y - p2.y);
          const progress = (dNow - d2) / stepDist2;

          if (pk.kind === 'dew' && hpRatio < 0.75 && dNow < 260) {
            const desperation = (0.75 - hpRatio) / 0.75;
            const w =
              ((3.6 + desperation * 4.4) * (lowHpDesperation ? 1.35 : 1.0)) /
              (1 + dNow / 150);
            score += progress * w;
          } else if (pk.kind === 'coin' && !hasHighThreat && dNow < 155) {
            const w = 0.85 * (1 - dNow / 155);
            score += progress * w;
          }
        }
      }

      // H. Knight gentle engagement & peaceful arena sway
      if (!forSidestep && !hasHighThreat) {
        if (
          player.heroId === 'acorn_knight' &&
          nearestMonster &&
          nearestMonsterDist > 105 &&
          !hasUrgentDew
        ) {
          const d2 = Math.hypot(
            nearestMonster.x - p2.x,
            nearestMonster.y - p2.y
          );
          score += ((nearestMonsterDist - d2) / stepDist2) * 0.65;
        } else if (!hasUrgentDew) {
          const dNow = Math.hypot(patrolX - player.x, patrolY - player.y);
          if (dNow > 6) {
            const d2 = Math.hypot(patrolX - p2.x, patrolY - p2.y);
            score += ((dNow - d2) / stepDist2) * 0.45;
          }
        }
      }

      // Slight stationary tie-break penalty under threat so hero decisively dodges
      if (cand.isStationary && hasHighThreat) {
        score -= 0.1;
      }

      if (score > bestScore) {
        bestScore = score;
        bestDir = cand;
      }
    }

    return bestDir;
  }
}
