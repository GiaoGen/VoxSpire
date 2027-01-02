'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { HERO_CONFIGS } from '@/config/characters';
import {
  GEAR_RARITY_META,
  GEAR_SLOT_LIST,
  GEAR_SLOT_META,
  getGearAffixLabel,
} from '@/config/equipment';
import { UPGRADE_MAP } from '@/config/upgrades';
import { WEAPON_RARITY_META, getWeaponDef } from '@/config/weapons';
import type {
  GameEngineHandle,
  GearItem,
  UpgradeId,
} from '@/game/core/types';
import { t as translateForLocale, type LocaleId } from '@/locales/i18n';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

interface WaveIntermissionOverlayProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const PIXEL_OUTLINE_SHADOW =
  '2px 2px 0 #141A16, -2px -2px 0 #141A16, 2px -2px 0 #141A16, -2px 2px 0 #141A16';

function formatPrimaryGearSummary(item: GearItem, locale: LocaleId): string {
  const parts: string[] = [];
  if (item.stats.armor) {
    parts.push(
      translateForLocale(locale, 'intermission.statArmor', {
        val: item.stats.armor,
      })
    );
  }
  if (item.stats.maxHpBonus) {
    parts.push(
      translateForLocale(locale, 'intermission.statHp', {
        val: item.stats.maxHpBonus,
      })
    );
  }
  if (item.stats.moveSpeedPct) {
    parts.push(
      translateForLocale(locale, 'intermission.statSpd', {
        val: Math.round(item.stats.moveSpeedPct * 100),
      })
    );
  }
  if (item.stats.dodgeAgilityPct) {
    parts.push(
      translateForLocale(locale, 'intermission.statDodge', {
        val: Math.round(item.stats.dodgeAgilityPct * 100),
      })
    );
  }
  if (item.stats.atkPct) {
    parts.push(
      `${translateForLocale(locale, 'intermission.statAtk')}+${Math.round(item.stats.atkPct * 100)}%`
    );
  }
  if (item.stats.critChance) {
    parts.push(
      `${translateForLocale(locale, 'intermission.statCrit')}+${Math.round(item.stats.critChance * 100)}%`
    );
  }
  if (item.stats.fireRatePct) {
    parts.push(
      `${translateForLocale(locale, 'intermission.statFireRate')}+${Math.round(item.stats.fireRatePct * 100)}%`
    );
  }
  if (item.stats.killHealAmount) {
    parts.push(
      translateForLocale(locale, 'intermission.statKillHeal', {
        val: item.stats.killHealAmount,
      })
    );
  }
  if (item.stats.critDmg) {
    parts.push(
      translateForLocale(locale, 'intermission.statCritDmg', {
        val: Math.round(item.stats.critDmg * 100),
      })
    );
  }
  if (item.stats.coinBonusPct) {
    parts.push(
      translateForLocale(locale, 'intermission.statGold', {
        val: Math.round(item.stats.coinBonusPct * 100),
      })
    );
  }
  return (
    parts.slice(0, 2).join(' · ') ||
    `${translateForLocale(locale, 'common.power')} ${item.gearPower}`
  );
}

/**
 * V1.3 Wave Intermission Overlay (only during safe WAVE_REST):
 * 1. CHEST_APPROACH: minimal floating golden text at top while hero runs to chest.
 * 2. CHEST_CELEBRATE: zero center modal — lets player watch zoomed-in chest celebration!
 * 3. STATUS_PREVIEW: 4.5s auto-closing Hero Status, Tree Heart +15 MaxHP & 4-Slot Equipped Gear Preview.
 * 4. REBUTTAL_PREP: pure transparent GIANT RED COUNTDOWN (+ Topic rebuttal / ADHD trail) -> enters 10s Blacksmith!
 * 5. BLACKSMITH_SHOP: 10s auto-closing Tree Heart Blacksmith Shop with 3 scaling universal gear cards & auto-buy switch!
 */
export default function WaveIntermissionOverlay({
  engineRef,
}: WaveIntermissionOverlayProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);
  const { locale, isEn, t, pickL } = useT();

  if (
    runSetupOpen ||
    snapshot.runPhase !== 'WAVE_REST' ||
    !snapshot.intermission
  ) {
    return null;
  }

  const inter = snapshot.intermission;
  const restSec = Math.max(0, Math.ceil(inter.remainingRestSec));

  // Sub-stage 1: Hero auto-approaching random map chest (no heavy box!)
  if (inter.subStage === 'CHEST_APPROACH') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-14 z-25 flex justify-center px-3">
        <div
          className="text-center"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <div className="font-pixel-12 text-sm tracking-wider text-[#FFD166]">
            {t('intermission.chestApproaching')}
          </div>
        </div>
      </div>
    );
  }

  // Sub-stage 2: Zoomed-in Chest Opening Celebration (leave center completely open!)
  if (inter.subStage === 'CHEST_CELEBRATE') {
    const count = inter.loot.length;
    return (
      <div className="pointer-events-none absolute inset-x-0 top-14 z-25 flex justify-center px-3">
        <div
          className="text-center"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <div className="font-pixel-12 text-base tracking-widest text-[#FFD166]">
            {count >= 3
              ? t('intermission.chestJackpot3')
              : count === 2
                ? t('intermission.chestJackpot2')
                : t('intermission.chestJackpot1')}
          </div>
        </div>
      </div>
    );
  }

  // Sub-stage 3: Brief Hero Status, Tree-Heart Nourish +15 MaxHP, 4-Slot Equipped Gear & Chest Loot Preview
  if (inter.subStage === 'STATUS_PREVIEW' && inter.heroStatus) {
    const st = inter.heroStatus;
    const heroCfg = HERO_CONFIGS[st.heroId];
    const heroName = isEn ? heroCfg.nameEn : heroCfg.name;
    const weaponDef = getWeaponDef(st.weaponId);
    const weaponRarity = WEAPON_RARITY_META[weaponDef.rarity];
    const ownedList = Object.entries(st.ownedUpgrades).filter(
      ([id, count]) => id !== 'breathless_chant' && (count ?? 0) > 0
    ) as Array<[UpgradeId, number]>;
    const previewPct = Math.max(
      0,
      Math.min(100, Math.round((inter.statusPreviewRemainingSec / 4.5) * 100))
    );
    const equippedGear = st.equippedGear ?? snapshot.equippedGear ?? {};
    const maxHpGained = st.maxHpGained ?? 15;

    return (
      <div
        role="dialog"
        aria-label={t('intermission.statusAria')}
        className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/55 p-3 text-[#F4E6CC]"
      >
        <div
          className="max-h-full w-full max-w-[580px] overflow-y-auto border-2 border-[#FFD166] bg-[#1F2A22]/96 p-3"
          style={{
            boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #141A16',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3B2621] pb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-12 text-[11px] text-[#FFD166]">
                {t('intermission.chestLootTitle', { level: st.heroLevel })}
              </span>
              <span className="text-sm text-[#FFF1B8]">
                {t('intermission.heroStatusSub', { hero: heroName })}
              </span>
              {maxHpGained > 0 && (
                <span className="border border-[#86AE4C] bg-[#1E3A2A] px-2 py-0.5 font-pixel-12 text-[11px] text-[#B5CF6A]">
                  {t('intermission.heartwoodNourish', { hp: maxHpGained })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-pixel-tabular text-[11px] text-[#B5CF6A]">
                {t('intermission.autoCloseSec', {
                  sec: Math.max(1, Math.ceil(inter.statusPreviewRemainingSec)),
                })}
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.dismissStatusPreview()}
                className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-12 text-[11px] text-[#FFD166] hover:bg-[#563A2B]"
              >
                {t('common.continue')}
              </button>
            </div>
          </div>

          {inter.loot.length > 0 && (
            <div className="mt-2.5">
              <div className="mb-1.5 font-pixel-12 text-[11px] text-[#FFD166]">
                {t('intermission.lootGranted', { count: inter.loot.length })}
              </div>
              <div
                className={`grid gap-2 ${
                  inter.loot.length >= 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : inter.loot.length === 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1'
                }`}
              >
                {inter.loot.map((item) => {
                  const rm = WEAPON_RARITY_META[item.rarity];
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between border-2 bg-[#141A16]/95 p-2"
                      style={{ borderColor: rm.borderHex }}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center border bg-[#1F2A22]"
                          style={{ borderColor: rm.borderHex }}
                        >
                          <img
                            src={item.iconPath}
                            alt={isEn ? item.nameEn : item.nameZh}
                            width={22}
                            height={22}
                            className="pixel-art h-5 w-5 object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div
                            className="truncate text-xs"
                            style={{ color: rm.textHex }}
                          >
                            {isEn ? item.nameEn : item.nameZh}
                          </div>
                          <div className="font-pixel-12 text-[11px] text-[#DFC9A4]">
                            {isEn ? item.tagEn : item.tagZh}
                          </div>
                        </div>
                      </div>
                      <p className="mt-1 font-pixel-12 text-[11px] leading-snug text-[#B8946A]">
                        {isEn ? item.descEn : item.descZh}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hero Live Stats */}
          <div className="mt-2.5 grid grid-cols-1 gap-2 border-t-2 border-[#3B2621] pt-2.5 sm:grid-cols-12">
            <div className="flex items-center gap-2.5 border border-[#5A3D30] bg-[#141A16]/90 p-2 sm:col-span-5">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center border-2 bg-[#1F2A22]"
                style={{ borderColor: heroCfg.accentHex }}
              >
                <img
                  src={`/assets/heroes/${st.heroId}_idle0.png`}
                  alt={heroName}
                  width={32}
                  height={32}
                  className="pixel-art"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="truncate text-xs"
                    style={{ color: heroCfg.accentHex }}
                  >
                    {heroName}
                  </span>
                  <span className="shrink-0 font-pixel-tabular text-[11px] text-[#FFD166]">
                    {t('common.power')} {st.powerRating}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <img
                    src={weaponDef.iconPath}
                    alt={isEn ? weaponDef.nameEn : weaponDef.nameZh}
                    width={16}
                    height={16}
                    className="pixel-art h-4 w-4 shrink-0 object-contain"
                  />
                  <span
                    className="truncate text-[11px]"
                    style={{ color: weaponRarity.textHex }}
                  >
                    {isEn ? weaponDef.nameEn : weaponDef.nameZh}
                    {st.weaponRefine > 0 ? ` +${st.weaponRefine}` : ''}
                  </span>
                </div>
                <div className="mt-0.5 font-pixel-tabular text-[11px] text-[#B5CF6A]">
                  HP {Math.ceil(st.hp)}/{st.maxHp}
                  {st.healedHp > 0 ? ` (+${st.healedHp})` : ''}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:col-span-7">
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('intermission.statAtk')}
                </div>
                <div className="mt-0.5 font-pixel-tabular text-sm text-[#FFD166]">
                  {st.effectiveAtk}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('intermission.statFireRate')}
                </div>
                <div className="mt-0.5 font-pixel-tabular text-sm text-[#9BE0D8]">
                  ×{st.cadenceMult.toFixed(2)}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('intermission.statCrit')}
                </div>
                <div className="mt-0.5 font-pixel-tabular text-sm text-[#F08A6E]">
                  {st.critChancePct}%
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[9px] text-[#B8946A]">
                  {t('intermission.statShield')}
                </div>
                <div className="mt-0.5 font-pixel-tabular text-sm text-[#B5CF6A]">
                  -{st.speechShieldPct}%
                </div>
              </div>
            </div>
          </div>

          {/* 4-Slot Equipped Universal Gear Bar */}
          <div className="mt-2.5 border-t border-[#3B2621] pt-2">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-pixel-12 text-[11px] text-[#DFC9A4]">
                {t('intermission.equippedGearTitle')}
              </span>
              <span className="font-pixel-12 text-[11px] text-[#B8946A]">
                {t('intermission.blacksmithSoon')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {GEAR_SLOT_LIST.map((slot) => {
                const slotMeta = GEAR_SLOT_META[slot];
                const gear = equippedGear[slot];
                const rarityMeta = gear ? GEAR_RARITY_META[gear.rarity] : null;
                return (
                  <div
                    key={slot}
                    className={`flex items-center gap-1.5 border px-1.5 py-1.5 ${
                      gear
                        ? 'bg-[#141A16]/95'
                        : 'border-dashed border-[#3B2621] bg-[#141A16]/65'
                    }`}
                    style={
                      rarityMeta
                        ? {
                            borderColor: rarityMeta.borderHex,
                            boxShadow: `inset 0 0 0 1px ${rarityMeta.bgHex}`,
                          }
                        : undefined
                    }
                  >
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center border bg-[#1F2A22]"
                      style={{
                        borderColor: rarityMeta
                          ? rarityMeta.borderHex
                          : '#3B2621',
                      }}
                    >
                      <img
                        src={slotMeta.iconPath}
                        alt={isEn ? slotMeta.nameEn : slotMeta.nameZh}
                        width={20}
                        height={20}
                        className={`pixel-art h-5 w-5 object-contain ${
                          gear ? '' : 'opacity-45'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="truncate text-[11px] leading-none"
                          style={{
                            color: rarityMeta ? rarityMeta.textHex : '#7A5638',
                          }}
                        >
                          {gear
                            ? isEn
                              ? gear.nameEn
                              : gear.nameZh
                            : t('intermission.slotEmpty', {
                                slot: isEn ? slotMeta.nameEn : slotMeta.nameZh,
                              })}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-pixel-12 text-[10px] leading-none text-[#DFC9A4]">
                        {gear
                          ? `iLv.${gear.itemLevel} · ${formatPrimaryGearSummary(gear, locale)}`
                          : isEn
                            ? slotMeta.roleEn
                            : slotMeta.roleZh}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {ownedList.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {ownedList.map(([id, count]) => {
                const def = UPGRADE_MAP[id];
                if (!def) return null;
                return (
                  <span
                    key={id}
                    className="border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5 font-pixel-12 text-[11px] text-[#FFF1B8]"
                  >
                    {isEn ? def.nameEn : def.nameZh} ×{count}
                  </span>
                );
              })}
            </div>
          )}

          <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-[#141A16]">
            <div
              className="h-full bg-[#FFD166] transition-[width] duration-150"
              style={{ width: `${previewPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  // Sub-stage 5: 10-Second Auto-Closing Heartwood Forge!
  if (inter.subStage === 'BLACKSMITH_SHOP') {
    const bs = inter.blacksmith;
    const remainingSec = bs ? Math.max(0, Math.ceil(bs.remainingSec)) : 0;
    const totalSec = bs ? Math.max(0.1, bs.totalSec) : 10;
    const progressPct = bs
      ? Math.max(0, Math.min(100, (bs.remainingSec / totalSec) * 100))
      : 0;
    const urgent = remainingSec <= 3;
    const autoBuyEnabled = bs?.autoBuyEnabled ?? true;

    const handleToggleAutoBuy = () => {
      const next = !autoBuyEnabled;
      engineRef.current?.setAutoBuyEquipment(next);
      useMetaStore.getState().updateSettings({ autoBuyEquipment: next });
    };

    return (
      <div
        role="dialog"
        aria-label={t('intermission.blacksmithAria')}
        className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/72 p-2.5 text-[#F4E6CC]"
      >
        <div
          className="flex max-h-full w-full max-w-[660px] flex-col overflow-hidden border-2 border-[#FFD166] bg-[#1F2A22]/96"
          style={{
            boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #141A16',
          }}
        >
          {/* Top Header: Title + Gold + Auto-Buy Toggle + Countdown */}
          <div className="border-b-2 border-[#3B2621] bg-[#2A1A14] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-pixel-12 text-sm text-[#FFD166] sm:text-base">
                  {t('intermission.blacksmithTitle')}
                </span>
                <div className="flex items-center gap-1 border border-[#C2973F] bg-[#141A16] px-2 py-0.5 text-xs text-[#FFD166]">
                  <img
                    src="/assets/ui/icon_coin.png"
                    alt={t('hud.coinsAria')}
                    width={13}
                    height={13}
                    className="pixel-art shrink-0"
                  />
                  <span className="font-pixel-tabular">{snapshot.coins}</span>
                </div>
                {bs?.lastAutoBoughtName && (
                  <span className="border border-[#B5CF6A] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-12 text-[11px] text-[#B5CF6A]">
                    {t('intermission.autoBought', {
                      name: bs.lastAutoBoughtName,
                    })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Auto-Buy Toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoBuyEnabled}
                  onClick={handleToggleAutoBuy}
                  className={`flex cursor-pointer items-center gap-1.5 border px-2 py-1 font-pixel-12 text-[11px] leading-none transition-colors ${
                    autoBuyEnabled
                      ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#B8946A] hover:border-[#FFD166]'
                  }`}
                >
                  <span>{t('intermission.autoBuyToggle')}</span>
                  <span
                    className={`border px-1 py-0.5 font-pixel-8 text-[9px] ${
                      autoBuyEnabled
                        ? 'border-[#FFD166] bg-[#3F6E3A] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#2A1A14] text-[#B8946A]'
                    }`}
                  >
                    {autoBuyEnabled ? t('common.on') : t('common.off')}
                  </span>
                </button>

                {/* Prominent Red/Gold Countdown Number */}
                <div
                  className={`flex items-baseline gap-0.5 border-2 px-2 py-0.5 leading-none ${
                    urgent
                      ? 'animate-pulse border-[#D9584E] bg-[#6A2430] text-[#FFF1B8]'
                      : 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                  }`}
                >
                  <span className="font-pixel-tabular text-lg">
                    {remainingSec}
                  </span>
                  <span className="font-pixel-8 text-[10px]">s</span>
                </div>
              </div>
            </div>

            {/* Shrinking Countdown Bar */}
            <div className="mt-2 h-1.5 w-full overflow-hidden border border-[#3B2621] bg-[#141A16]">
              <div
                className="h-full transition-[width] duration-100"
                style={{
                  width: `${progressPct}%`,
                  backgroundColor: urgent ? '#D9584E' : '#FFD166',
                }}
              />
            </div>
          </div>

          {/* Center: 3 Random Scaling Universal Equipment Cards */}
          <div className="overflow-y-auto p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(bs?.offers ?? []).map((offer) => {
                const { item } = offer;
                const rm = GEAR_RARITY_META[item.rarity];
                const sm = GEAR_SLOT_META[item.slot];
                const canAfford = snapshot.coins >= offer.netPrice;
                const keyNum = offer.slotIndex + 1;

                return (
                  <div
                    key={`${item.id}-${offer.slotIndex}`}
                    className={`relative flex flex-col justify-between border-2 p-2.5 ${
                      offer.sold ? 'opacity-75' : ''
                    }`}
                    style={{
                      borderColor: rm.borderHex,
                      backgroundColor: '#141A16',
                      boxShadow: `inset 0 2px 0 ${rm.borderHex}, 3px 3px 0 #2A1A14`,
                    }}
                  >
                    <div>
                      {/* Top Badge Row: Rarity + iLv + Power Delta */}
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span
                            className="border px-1.5 py-0.5 font-pixel-8 text-[9px] uppercase leading-none"
                            style={{
                              borderColor: rm.borderHex,
                              backgroundColor: rm.bgHex,
                              color: rm.textHex,
                            }}
                          >
                            {isEn ? rm.nameEn : rm.nameZh}
                          </span>
                          <span className="font-pixel-tabular text-[11px] text-[#DFC9A4]">
                            iLv.{item.itemLevel}
                          </span>
                          {offer.discounted && (
                            <span className="border border-[#FFD166] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                              {t('intermission.discounted')}
                            </span>
                          )}
                        </div>

                        {offer.powerDelta > 0 ? (
                          <span className="border border-[#86AE4C] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#B5CF6A]">
                            {t('intermission.powerGain', {
                              delta: offer.powerDelta,
                            })}
                          </span>
                        ) : offer.powerDelta < 0 ? (
                          <span className="border border-[#A8383E] bg-[#6A2430]/75 px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#F08A6E]">
                            {t('intermission.powerLoss', {
                              delta: offer.powerDelta,
                            })}
                          </span>
                        ) : (
                          <span className="border border-[#5A3D30] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#DFC9A4]">
                            {t('intermission.powerEven')}
                          </span>
                        )}
                      </div>

                      {/* Gear Icon + Name + Slot */}
                      <div className="mt-2 flex items-center gap-2">
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center border-2"
                          style={{
                            borderColor: rm.borderHex,
                            backgroundColor: rm.bgHex,
                          }}
                        >
                          <img
                            src={item.iconPath || sm.iconPath}
                            alt={isEn ? item.nameEn : item.nameZh}
                            width={28}
                            height={28}
                            className="pixel-art h-7 w-7 object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-xs font-bold leading-snug"
                            style={{ color: rm.textHex }}
                          >
                            {isEn ? item.nameEn : item.nameZh}
                          </div>
                          <div className="mt-0.5 font-pixel-12 text-[11px] text-[#B8946A]">
                            {sm.emoji} {isEn ? sm.nameEn : sm.nameZh} ·{' '}
                            {t('common.power')} {item.gearPower}
                          </div>
                        </div>
                      </div>

                      {/* Line-by-Line Green / Red Stat Diff Comparison */}
                      <div className="mt-2 space-y-1 border-y border-[#3B2621] py-1.5">
                        {offer.statDiffs.map((diff, idx) => (
                          <div
                            key={`${diff.label}-${idx}`}
                            className="flex items-center justify-between gap-1 text-[11px] leading-tight"
                          >
                            <span className="text-[#DFC9A4]">{diff.label}</span>
                            <span
                              className={`font-pixel-tabular text-[11px] ${
                                diff.positive
                                  ? 'text-[#B5CF6A]'
                                  : 'text-[#F08A6E]'
                              }`}
                            >
                              {diff.deltaText}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Special Affix */}
                      {item.affix && (
                        <div className="mt-1.5 border border-[#5A3D30] bg-[#2A1A14]/90 px-1.5 py-1 font-pixel-12 text-[11px] leading-snug text-[#FFF1B8]">
                          ✦ {getGearAffixLabel(item.affix, locale)}
                        </div>
                      )}

                      {/* 30% Trade-In Refund Notice */}
                      {offer.tradeInRefund > 0 && !offer.sold && (
                        <div className="mt-1.5 font-pixel-12 text-[11px] text-[#9BE0D8]">
                          {t('intermission.tradeInNote', {
                            refund: offer.tradeInRefund,
                            price: item.price,
                          })}
                        </div>
                      )}
                    </div>

                    {/* Prominent Buy Button [1/2/3] or Equipped Badge */}
                    <div className="mt-2.5">
                      {offer.sold ? (
                        <div className="w-full border-2 border-[#86AE4C] bg-[#1E3A2A] py-1.5 text-center text-xs text-[#B5CF6A]">
                          {t('intermission.equipped')}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() =>
                            engineRef.current?.buyBlacksmithOffer(
                              offer.slotIndex
                            )
                          }
                          className={`flex w-full items-center justify-center gap-1.5 border-2 px-2 py-1.5 text-xs transition-colors ${
                            canAfford
                              ? 'cursor-pointer border-[#FFD166] bg-[#3E2A20] text-[#FFF8E7] hover:bg-[#563A2B] active:translate-y-px'
                              : 'cursor-not-allowed border-[#3B2621] bg-[#1F2A22] text-[#7A5638]'
                          }`}
                        >
                          <span className="border border-[#FFD166]/70 bg-[#2A1A14] px-1 font-pixel-8 text-[9px] text-[#FFD166]">
                            {keyNum}
                          </span>
                          <span>
                            {canAfford
                              ? t('intermission.buyEquip')
                              : t('intermission.notEnoughGold')}
                          </span>
                          <img
                            src="/assets/ui/icon_coin.png"
                            alt=""
                            width={12}
                            height={12}
                            className="pixel-art shrink-0"
                          />
                          <strong
                            className={`font-pixel-tabular ${
                              canAfford ? 'text-[#FFD166]' : 'text-[#7A5638]'
                            }`}
                          >
                            {offer.netPrice}
                          </strong>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer: Reroll [R] + Voice Command Hint + Skip [Space] */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#3B2621] bg-[#141A16] px-3 py-2">
            <button
              type="button"
              disabled={
                !bs || bs.rerollUsed || snapshot.coins < (bs?.rerollCost ?? 999)
              }
              onClick={() => engineRef.current?.rerollBlacksmithOffers()}
              className={`border-2 px-2.5 py-1 text-xs ${
                bs && !bs.rerollUsed && snapshot.coins >= bs.rerollCost
                  ? 'cursor-pointer border-[#C2973F] bg-[#3E2A20] text-[#FFF1B8] hover:border-[#FFD166] active:translate-y-px'
                  : 'cursor-not-allowed border-[#3B2621] bg-[#1F2A22] text-[#7A5638]'
              }`}
            >
              {bs?.rerollUsed
                ? t('intermission.rerolled')
                : t('intermission.rerollBtn', { cost: bs?.rerollCost ?? 0 })}
            </button>

            <span className="font-pixel-12 text-[11px] text-[#A9D8EC]">
              {t('intermission.voiceShopHint')}
            </span>

            <button
              type="button"
              onClick={() => engineRef.current?.skipWaveRest()}
              className="cursor-pointer border-2 border-[#86AE4C] bg-[#2C5234] px-3 py-1 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
            >
              {t('intermission.skipToBattle')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Sub-stage 4 (REBUTTAL_PREP): Clean Transparent Center GIANT RED COUNTDOWN (+ Topic Rebuttal OR ADHD Mind-Drift Trail)
  const reb = inter.rebuttal;
  const isTopic = snapshot.mode === 'topic';
  const adhd = snapshot.adhd;

  return (
    <div
      role="status"
      aria-label={t('intermission.restAria')}
      className="pointer-events-none absolute inset-0 z-25 flex flex-col items-center justify-center px-6 text-center"
    >
      {/* Topic Mode: Big-Font Debate Rebuttal directly addressing player's last round */}
      {isTopic && reb && (
        <div
          className="mb-4 max-w-[680px]"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <div className="font-pixel-12 text-xs tracking-wider text-[#F08A6E]">
            {reb.speakerName}
            {reb.playerQuoteRef
              ? t('intermission.targetingQuote', { quote: reb.playerQuoteRef })
              : ''}
          </div>
          <p className="mt-1.5 text-xl leading-snug text-[#FFF8E7] sm:text-2xl">
            {pickL(`“${reb.rebuttalText}”`, `「${reb.rebuttalText}」`)}
          </p>
          {reb.counterKeywords.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <span className="font-pixel-12 text-xs text-[#DFC9A4]">
                {t('intermission.breakKeywords')}
              </span>
              {reb.counterKeywords.map((kw) => (
                <span
                  key={kw}
                  className="font-pixel-12 text-sm text-[#FFD166]"
                >
                  [{kw}]
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADHD Mode: Current Mind-Drift Route Trail above Red Countdown */}
      {!isTopic && adhd && (
        <div
          className="mb-4 max-w-[680px]"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <div className="font-pixel-12 text-xs tracking-wider text-[#B5CF6A]">
            {t('intermission.adhdTrailHeading', {
              drift: adhd.maxDrift,
              domains: adhd.domainsVisited.length,
            })}
          </div>
          <p className="mt-1.5 text-base leading-relaxed text-[#FFF1B8] sm:text-lg">
            {adhd.seedEmoji}{' '}
            {adhd.chain
              .slice(-5)
              .map((n) => n.label)
              .join(' → ')}
          </p>
          <div className="mt-1 text-xs text-[#DFC9A4]">
            {t('intermission.adhdNextHint', {
              node: pickL(`“${adhd.currentNode}”`, `「${adhd.currentNode}」`),
            })}
          </div>
        </div>
      )}

      {/* GIANT RED COUNTDOWN NUMBER */}
      <div style={{ textShadow: '3px 3px 0 #2A1A14, -2px -2px 0 #2A1A14' }}>
        <div className="font-pixel-12 text-xs tracking-widest text-[#F08A6E]">
          {t('intermission.nextWaveCountdown', { wave: inter.nextWave })}
        </div>
        <div className="font-pixel-tabular mt-1 text-6xl leading-none text-[#D9584E] sm:text-7xl">
          {restSec}
        </div>
        <div className="mt-2 font-pixel-12 text-xs tracking-wide text-[#FFD166]">
          {t('intermission.autoEnterForge')}
        </div>
      </div>

      {/* Interactive Space Skip Button -> jumps straight into 10s Heartwood Forge */}
      <button
        type="button"
        onClick={() => engineRef.current?.skipWaveRest()}
        className="pointer-events-auto mt-4 cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20]/92 px-5 py-2 text-xs text-[#FFF8E7] hover:bg-[#563A2B] active:translate-y-px"
        style={{ boxShadow: '3px 3px 0 #141A16' }}
      >
        {t('intermission.enterForgeNow')}
      </button>
    </div>
  );
}
