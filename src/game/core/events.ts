import type { DensityResult, HeroId, MonsterId, WeaponTier } from './types';
import type { UtteranceResult } from '@/voice/types';

export interface GameEventMap {
  'voice:onset': { level: number };
  'voice:speaking': { speaking: boolean; level: number };
  'voice:utterance': { utterance: UtteranceResult; density: DensityResult };
  'combat:hero_attack': {
    heroId: HeroId;
    weaponTier: WeaponTier;
    kind: 'voice_bolt' | 'word_bullet';
    isCrit: boolean;
    targetX: number;
    targetY: number;
  };
  'combat:monster_hit': {
    monsterId: string;
    monsterKind: MonsterId;
    x: number;
    y: number;
    damage: number;
    isCrit: boolean;
    /** CR-010: Meaningful converted word to pop over monster's head on impact */
    impactWord?: string;
    isWordGolden?: boolean;
  };
  'combat:monster_killed': {
    monsterId: string;
    monsterKind: MonsterId;
    x: number;
    y: number;
    coins: number;
    sparkColors: readonly [string, string];
  };
  'combat:hero_hurt': {
    x: number;
    y: number;
    damage: number;
    shielded: boolean;
    hp: number;
    maxHp: number;
  };
  'combat:hero_healed': {
    x: number;
    y: number;
    amount: number;
  };
  'combat:hero_dead': {
    x: number;
    y: number;
  };
  'combat:monster_attack': {
    monsterKind: MonsterId;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
  };
  'combat:wow_strike': {
    quote: string;
    wowType: 'ANALOGY' | 'REBUTTAL' | 'HUMOR' | 'INSIGHT' | 'STORY';
    heroX: number;
    heroY: number;
  };
  'combat:coin_collected': {
    x: number;
    y: number;
    amount: number;
  };
  'combat:defense_break': {
    monsterId: string;
    x: number;
    y: number;
    channel: 'keyword' | 'ai';
    bubbleText: string;
  };
  'combat:card_cast': {
    kind: 'meteor' | 'storm' | 'frost';
    quoteSnippet: string;
    legendary: boolean;
  };
}

type Listener<T> = (payload: T) => void;

export class GameEventBus {
  private readonly listeners = new Map<
    keyof GameEventMap,
    Set<Listener<unknown>>
  >();

  on<K extends keyof GameEventMap>(
    event: K,
    listener: Listener<GameEventMap[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => {
      set?.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<GameEventMap[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
