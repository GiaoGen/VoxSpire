import {
  getFreeEnergyRequired,
  isBossFloor,
  TOPIC_ELITES_BY_FLOOR,
} from '@/config/run';
import { ENGINE_CONSTANTS } from '@/game/core/constants';
import type { GameMode } from '@/game/core/types';

export interface VineEnergyAddResult {
  gained: number;
  justFilled: boolean;
  crossedHalfway: boolean;
}

export class VineSystem {
  private mode: GameMode = 'free';
  private floor = 1;
  private energy = 0;
  private energyRequired = 120;
  private elitesDefeated = 0;
  private elitesTotal = 0;
  private floorElapsedSec = 0;
  private elitesShaken = false;
  private halfwayStrawmanSpawned = false;
  private forceFilled = false;

  configureFloor(mode: GameMode, floor: number): void {
    this.mode = mode;
    this.floor = Math.max(1, Math.floor(floor));
    this.energy = 0;
    this.elitesDefeated = 0;
    this.floorElapsedSec = 0;
    this.elitesShaken = false;
    this.halfwayStrawmanSpawned = false;
    this.forceFilled = false;

    if (mode === 'free') {
      this.energyRequired = getFreeEnergyRequired(this.floor);
      this.elitesTotal = 0;
    } else {
      this.energyRequired = 0;
      this.elitesTotal = isBossFloor('topic', this.floor)
        ? 0
        : (TOPIC_ELITES_BY_FLOOR[this.floor] ?? 3);
    }
  }

  addEnergy(rawAmount: number, vineEnergyMult = 1): VineEnergyAddResult {
    if (
      this.mode !== 'free' ||
      rawAmount <= 0 ||
      this.isFull() ||
      isBossFloor('free', this.floor)
    ) {
      return { gained: 0, justFilled: false, crossedHalfway: false };
    }

    const mult = Math.max(0, vineEnergyMult);
    const prevProgress = this.getProgress();
    const wasFull = this.isFull();
    const rawGain = rawAmount * mult;
    if (rawGain <= 0) {
      return { gained: 0, justFilled: false, crossedHalfway: false };
    }

    const prevEnergy = this.energy;
    this.energy = Math.min(this.energyRequired, this.energy + rawGain);
    if (this.energy >= this.energyRequired - 1e-6) {
      this.energy = this.energyRequired;
    }
    const gained = this.energy - prevEnergy;
    const nextProgress = this.getProgress();
    const justFilled = !wasFull && this.isFull();
    const crossedHalfway =
      !this.halfwayStrawmanSpawned && prevProgress < 0.5 && nextProgress >= 0.5;

    return { gained, justFilled, crossedHalfway };
  }

  recordEliteDefeated(): { justFilled: boolean } {
    if (this.mode !== 'topic' || this.elitesTotal <= 0) {
      return { justFilled: false };
    }
    const wasFull = this.isFull();
    this.elitesDefeated = Math.min(this.elitesTotal, this.elitesDefeated + 1);
    return { justFilled: !wasFull && this.isFull() };
  }

  forceFill(): void {
    this.forceFilled = true;
    if (this.mode === 'free') {
      this.energy = this.energyRequired;
    } else {
      this.elitesDefeated = this.elitesTotal;
    }
  }

  update(dt: number): { justBecameShaken: boolean } {
    if (
      dt <= 0 ||
      this.mode !== 'topic' ||
      isBossFloor('topic', this.floor) ||
      this.isFull()
    ) {
      return { justBecameShaken: false };
    }

    this.floorElapsedSec += dt;
    if (
      !this.elitesShaken &&
      this.floorElapsedSec >= ENGINE_CONSTANTS.TOPIC_ELITE_STALL_SEC
    ) {
      this.elitesShaken = true;
      return { justBecameShaken: true };
    }

    return { justBecameShaken: false };
  }

  getProgress(): number {
    if (this.forceFilled) return 1;
    if (this.mode === 'free') {
      if (this.energyRequired <= 0) return 0;
      return Math.max(0, Math.min(1, this.energy / this.energyRequired));
    }
    if (this.elitesTotal <= 0) return 0;
    return Math.max(0, Math.min(1, this.elitesDefeated / this.elitesTotal));
  }

  isFull(): boolean {
    if (this.forceFilled) return true;
    if (this.mode === 'free') {
      return (
        !isBossFloor('free', this.floor) &&
        this.energyRequired > 0 &&
        this.energy >= this.energyRequired - 1e-6
      );
    }
    return this.elitesTotal > 0 && this.elitesDefeated >= this.elitesTotal;
  }

  getEnergy(): number {
    return Math.min(this.energyRequired, Math.floor(this.energy + 1e-6));
  }

  getEnergyRequired(): number {
    return this.energyRequired;
  }

  getElitesRemaining(): number {
    return Math.max(0, this.elitesTotal - this.elitesDefeated);
  }

  getElitesTotal(): number {
    return this.elitesTotal;
  }

  isElitesShaken(): boolean {
    return this.elitesShaken;
  }

  hasTriggeredHalfwayStrawman(): boolean {
    return this.halfwayStrawmanSpawned;
  }

  markHalfwayStrawmanSpawned(): void {
    this.halfwayStrawmanSpawned = true;
  }
}
