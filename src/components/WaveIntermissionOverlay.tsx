'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { HERO_CONFIGS } from '@/config/characters';
import {
  GEAR_RARITY_META,
  GEAR_SLOT_LIST,
  GEAR_SLOT_META,
} from '@/config/equipment';
import { UPGRADE_MAP } from '@/config/upgrades';
import { WEAPON_RARITY_META, getWeaponDef } from '@/config/weapons';
import type {
  GameEngineHandle,
  GearItem,
  UpgradeId,
} from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

interface WaveIntermissionOverlayProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const PIXEL_OUTLINE_SHADOW =
  '2px 2px 0 #141A16, -2px -2px 0 #141A16, 2px -2px 0 #141A16, -2px 2px 0 #141A16';

function formatPrimaryGearSummary(item: GearItem): string {
  const parts: string[] = [];
  if (item.stats.armor) parts.push(`护甲+${item.stats.armor}`);
  if (item.stats.maxHpBonus) parts.push(`生命+${item.stats.maxHpBonus}`);
  if (item.stats.moveSpeedPct)
    parts.push(`移速+${Math.round(item.stats.moveSpeedPct * 100)}%`);
  if (item.stats.dodgeAgilityPct)
    parts.push(`灵巧+${Math.round(item.stats.dodgeAgilityPct * 100)}%`);
  if (item.stats.atkPct)
    parts.push(`攻击+${Math.round(item.stats.atkPct * 100)}%`);
  if (item.stats.critChance)
    parts.push(`暴击+${Math.round(item.stats.critChance * 100)}%`);
  if (item.stats.fireRatePct)
    parts.push(`射速+${Math.round(item.stats.fireRatePct * 100)}%`);
  if (item.stats.killHealAmount)
    parts.push(`杀回+${item.stats.killHealAmount}`);
  if (item.stats.critDmg)
    parts.push(`暴伤+${Math.round(item.stats.critDmg * 100)}%`);
  if (item.stats.coinBonusPct)
    parts.push(`金币+${Math.round(item.stats.coinBonusPct * 100)}%`);
  return parts.slice(0, 2).join(' · ') || `战力 ${item.gearPower}`;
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

  if (
    runSetupOpen ||
    snapshot.runPhase !== 'WAVE_REST' ||
    !snapshot.intermission
  ) {
    return null;
  }

  const inter = snapshot.intermission;
  const isEn = snapshot.locale === 'en-US';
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
            🎁 地图刷出随机宝箱！英雄正在前往开启...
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
              ? '✨ 欧皇三连！宝箱爆出 3 件稀有战利品！✨'
              : count === 2
                ? '✦ 双喜临门！宝箱开启获得 2 件战利品！✦'
                : '✦ 宝箱开启！获得随机战利品！✦'}
          </div>
        </div>
      </div>
    );
  }

  // Sub-stage 3: Brief Hero Status, Tree-Heart Nourish +15 MaxHP, 4-Slot Equipped Gear & Chest Loot Preview
  if (inter.subStage === 'STATUS_PREVIEW' && inter.heroStatus) {
    const st = inter.heroStatus;
    const heroCfg = HERO_CONFIGS[st.heroId];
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
        aria-label="宝箱收获与角色状态预览"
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
              <span className="border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
                🎁 宝箱收获 · Lv.{st.heroLevel}
              </span>
              <span className="text-sm text-[#FFF1B8]">
                {heroCfg.name} · 当前状态
              </span>
              {maxHpGained > 0 && (
                <span className="border border-[#86AE4C] bg-[#1E3A2A] px-2 py-0.5 font-pixel-8 text-[10px] text-[#B5CF6A]">
                  🌳 树心滋养 +{maxHpGained} MaxHP
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-pixel-8 text-[10px] text-[#B5CF6A]">
                {Math.max(1, Math.ceil(inter.statusPreviewRemainingSec))}s 后自动关闭
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.dismissStatusPreview()}
                className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] text-[#FFD166] hover:bg-[#563A2B]"
              >
                继续 →
              </button>
            </div>
          </div>

          {inter.loot.length > 0 && (
            <div className="mt-2.5">
              <div className="mb-1.5 font-pixel-8 text-[9px] text-[#FFD166]">
                ✦ 获得 {inter.loot.length} 件随机战利品（已自动生效）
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
                            alt={item.nameZh}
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
                          <div className="font-pixel-8 text-[9px] text-[#DFC9A4]">
                            {item.tagZh}
                          </div>
                        </div>
                      </div>
                      <p className="mt-1 text-[10px] leading-snug text-[#B8946A]">
                        {item.descZh}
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
                  alt={heroCfg.name}
                  width={32}
                  height={32}
                  className="pixel-art"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs"
                    style={{ color: heroCfg.accentHex }}
                  >
                    {heroCfg.name}
                  </span>
                  <span className="font-pixel-8 text-[10px] text-[#FFD166]">
                    战力 {st.powerRating}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <img
                    src={weaponDef.iconPath}
                    alt={weaponDef.nameZh}
                    width={16}
                    height={16}
                    className="pixel-art h-4 w-4 shrink-0 object-contain"
                  />
                  <span
                    className="truncate text-[11px]"
                    style={{ color: weaponRarity.textHex }}
                  >
                    {weaponDef.nameZh}
                    {st.weaponRefine > 0 ? ` +${st.weaponRefine}` : ''}
                  </span>
                </div>
                <div className="mt-0.5 font-pixel-8 text-[9px] text-[#B5CF6A]">
                  HP {Math.ceil(st.hp)}/{st.maxHp}
                  {st.healedHp > 0 ? ` (+${st.healedHp})` : ''}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:col-span-7">
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[8px] text-[#B8946A]">攻击</div>
                <div className="mt-0.5 text-sm text-[#FFD166]">
                  {st.effectiveAtk}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[8px] text-[#B8946A]">射速</div>
                <div className="mt-0.5 text-sm text-[#9BE0D8]">
                  ×{st.cadenceMult.toFixed(2)}
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[8px] text-[#B8946A]">暴击</div>
                <div className="mt-0.5 text-sm text-[#F08A6E]">
                  {st.critChancePct}%
                </div>
              </div>
              <div className="border border-[#3B2621] bg-[#141A16]/90 px-1.5 py-1.5 text-center">
                <div className="font-pixel-8 text-[8px] text-[#B8946A]">护体</div>
                <div className="mt-0.5 text-sm text-[#B5CF6A]">
                  -{st.speechShieldPct}%
                </div>
              </div>
            </div>
          </div>

          {/* 4-Slot Equipped Universal Gear Bar */}
          <div className="mt-2.5 border-t border-[#3B2621] pt-2">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-pixel-8 text-[9px] text-[#DFC9A4]">
                ⚒ 已穿戴通用装备（4 格）
              </span>
              <span className="font-pixel-8 text-[9px] text-[#B8946A]">
                稍后进入 10 秒铁匠铺换装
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
                        alt={slotMeta.nameZh}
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
                          className="truncate text-[10px] leading-none"
                          style={{
                            color: rarityMeta ? rarityMeta.textHex : '#7A5638',
                          }}
                        >
                          {gear
                            ? isEn
                              ? gear.nameEn
                              : gear.nameZh
                            : `${slotMeta.nameZh} · 空`}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-pixel-8 text-[8px] leading-none text-[#DFC9A4]">
                        {gear
                          ? `iLv.${gear.itemLevel} · ${formatPrimaryGearSummary(gear)}`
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
                    className="border border-[#5A3D30] bg-[#141A16] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#FFF1B8]"
                  >
                    {def.nameZh} ×{count}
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

  // Sub-stage 5: 10-Second Auto-Closing Tree Heart Blacksmith Shop!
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
        aria-label="树心铁匠铺"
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
                  ⚒ 树心铁匠铺
                </span>
                <div className="flex items-center gap-1 border border-[#C2973F] bg-[#141A16] px-2 py-0.5 text-xs text-[#FFD166]">
                  <img
                    src="/assets/ui/icon_coin.png"
                    alt="金币"
                    width={13}
                    height={13}
                    className="pixel-art shrink-0"
                  />
                  <span>{snapshot.coins}</span>
                </div>
                {bs?.lastAutoBoughtName && (
                  <span className="border border-[#B5CF6A] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-8 text-[9px] text-[#B5CF6A]">
                    🤖 已代购：{bs.lastAutoBoughtName}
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
                  className={`flex cursor-pointer items-center gap-1.5 border px-2 py-1 font-pixel-8 text-[10px] leading-none transition-colors ${
                    autoBuyEnabled
                      ? 'border-[#B5CF6A] bg-[#2C5234] text-[#FFF8E7]'
                      : 'border-[#5A3D30] bg-[#141A16] text-[#B8946A] hover:border-[#FFD166]'
                  }`}
                >
                  <span>🤖 倒计时结束自动代购最优提升</span>
                  <span
                    className={`border px-1 py-0.5 text-[9px] ${
                      autoBuyEnabled
                        ? 'border-[#FFD166] bg-[#3F6E3A] text-[#FFF1B8]'
                        : 'border-[#3B2621] bg-[#2A1A14] text-[#B8946A]'
                    }`}
                  >
                    {autoBuyEnabled ? '开' : '关'}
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
                  <span className="font-pixel-12 text-lg">{remainingSec}</span>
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
                            className="border px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none"
                            style={{
                              borderColor: rm.borderHex,
                              backgroundColor: rm.bgHex,
                              color: rm.textHex,
                            }}
                          >
                            {isEn ? rm.nameEn : rm.nameZh}
                          </span>
                          <span className="font-pixel-8 text-[9px] text-[#DFC9A4]">
                            iLv.{item.itemLevel}
                          </span>
                          {offer.discounted && (
                            <span className="border border-[#FFD166] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[8px] leading-none text-[#FFD166]">
                              特惠
                            </span>
                          )}
                        </div>

                        {offer.powerDelta > 0 ? (
                          <span className="border border-[#86AE4C] bg-[#1E3A2A] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#B5CF6A]">
                            ▲ +{offer.powerDelta}战力
                          </span>
                        ) : offer.powerDelta < 0 ? (
                          <span className="border border-[#A8383E] bg-[#6A2430]/75 px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#F08A6E]">
                            ▼ {offer.powerDelta}战力
                          </span>
                        ) : (
                          <span className="border border-[#5A3D30] bg-[#1F2A22] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#DFC9A4]">
                            = 战力持平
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
                            alt={item.nameZh}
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
                          <div className="mt-0.5 font-pixel-8 text-[9px] text-[#B8946A]">
                            {sm.emoji} {isEn ? sm.nameEn : sm.nameZh} · 战力{' '}
                            {item.gearPower}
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
                              className={`font-pixel-8 text-[10px] ${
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
                        <div className="mt-1.5 border border-[#5A3D30] bg-[#2A1A14]/90 px-1.5 py-1 text-[10px] leading-snug text-[#FFF1B8]">
                          ✦ {item.affix.labelZh}
                        </div>
                      )}

                      {/* 30% Trade-In Refund Notice */}
                      {offer.tradeInRefund > 0 && !offer.sold && (
                        <div className="mt-1.5 font-pixel-8 text-[9px] text-[#9BE0D8]">
                          ♻ 旧装折抵 30%：-{offer.tradeInRefund}金（原价{' '}
                          {item.price}）
                        </div>
                      )}
                    </div>

                    {/* Prominent Buy Button [1/2/3] or Equipped Badge */}
                    <div className="mt-2.5">
                      {offer.sold ? (
                        <div className="w-full border-2 border-[#86AE4C] bg-[#1E3A2A] py-1.5 text-center text-xs text-[#B5CF6A]">
                          ✓ 已装备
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
                          <span>{canAfford ? '购入换装' : '金币不足'}</span>
                          <img
                            src="/assets/ui/icon_coin.png"
                            alt=""
                            width={12}
                            height={12}
                            className="pixel-art shrink-0"
                          />
                          <strong
                            className={
                              canAfford ? 'text-[#FFD166]' : 'text-[#7A5638]'
                            }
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
                ? '✓ 本次已刷新'
                : `[R] 刷新货架 (${bs?.rerollCost ?? 0}金)`}
            </button>

            <span className="font-pixel-8 text-[10px] text-[#A9D8EC]">
              🎙 支持喊：买一 / 买二 / 买护甲 / 跳过
            </span>

            <button
              type="button"
              onClick={() => engineRef.current?.skipWaveRest()}
              className="cursor-pointer border-2 border-[#86AE4C] bg-[#2C5234] px-3 py-1 text-xs text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
            >
              [Space] 跳过并立即开战 →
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
      aria-label="休整倒计时"
      className="pointer-events-none absolute inset-0 z-25 flex flex-col items-center justify-center px-6 text-center"
    >
      {/* Topic Mode: Big-Font Debate Rebuttal directly addressing player's last round */}
      {isTopic && reb && (
        <div
          className="mb-4 max-w-[680px]"
          style={{ textShadow: PIXEL_OUTLINE_SHADOW }}
        >
          <div className="font-pixel-8 text-xs tracking-wider text-[#F08A6E]">
            {reb.speakerName}
            {reb.playerQuoteRef ? ` · 针对「${reb.playerQuoteRef}…」` : ''}
          </div>
          <p className="mt-1.5 text-xl leading-snug text-[#FFF8E7] sm:text-2xl">
            「{reb.rebuttalText}」
          </p>
          {reb.counterKeywords.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <span className="font-pixel-8 text-[11px] text-[#DFC9A4]">
                破防关键词：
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
          <div className="font-pixel-8 text-xs tracking-wider text-[#B5CF6A]">
            ⚡ 当前思维漫游轨迹 · 最远跨度 {adhd.maxDrift}%（已跨{' '}
            {adhd.domainsVisited.length} 个领域）
          </div>
          <p className="mt-1.5 text-base leading-relaxed text-[#FFF1B8] sm:text-lg">
            {adhd.seedEmoji}{' '}
            {adhd.chain
              .slice(-5)
              .map((n) => n.label)
              .join(' → ')}
          </p>
          <div className="mt-1 text-xs text-[#DFC9A4]">
            下一轮继续从{' '}
            <strong className="text-[#FFD166]">「{adhd.currentNode}」</strong>{' '}
            往更远的地方有逻辑地跳跃！
          </div>
        </div>
      )}

      {/* GIANT RED COUNTDOWN NUMBER */}
      <div style={{ textShadow: '3px 3px 0 #2A1A14, -2px -2px 0 #2A1A14' }}>
        <div className="font-pixel-8 text-xs tracking-widest text-[#F08A6E]">
          下一波备战倒计时 · WAVE {inter.nextWave}
        </div>
        <div className="mt-1 font-pixel-12 text-6xl leading-none text-[#D9584E] sm:text-7xl">
          {restSec}
        </div>
        <div className="mt-2 font-pixel-8 text-xs tracking-wide text-[#FFD166]">
          ⚒ 倒计时结束后自动进入 10 秒铁匠铺
        </div>
      </div>

      {/* Interactive Space Skip Button -> jumps straight into 10s Blacksmith Shop */}
      <button
        type="button"
        onClick={() => engineRef.current?.skipWaveRest()}
        className="pointer-events-auto mt-4 cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20]/92 px-5 py-2 text-xs text-[#FFF8E7] hover:bg-[#563A2B] active:translate-y-px"
        style={{ boxShadow: '3px 3px 0 #141A16' }}
      >
        ⚒ 按 Space 立即进入 10 秒铁匠铺
      </button>
    </div>
  );
}
