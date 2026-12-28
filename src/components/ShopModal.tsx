'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { getWeaponDef, WEAPON_RARITY_META } from '@/config/weapons';
import type { GameEngineHandle } from '@/game/core/types';
import { useGameStore } from '@/store/useGameStore';

interface ShopModalProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const VOICE_NUM_HINTS_ZH = ['买一', '买二', '买三', '买四'] as const;
const VOICE_NUM_HINTS_EN = ['Buy 1', 'Buy 2', 'Buy 3', 'Buy 4'] as const;

export default function ShopModal({ engineRef }: ShopModalProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const runSetupOpen = useGameStore((s) => s.runSetupOpen);

  const shop = snapshot.shop;
  if (runSetupOpen || snapshot.runPhase !== 'SHOP_OPEN' || !shop || !shop.open) {
    return null;
  }

  const isEn = snapshot.locale === 'en-US';
  const equippedWeapon = getWeaponDef(snapshot.weaponId);
  const canAffordHone = snapshot.coins >= shop.honeLevelCost;
  const canAffordReroll = snapshot.coins >= shop.rerollCost;
  const banner = shop.levelUpBanner;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Forest Gold Exchange Shop' : '树灵金币兑换商店'}
      className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#141A16]/88 p-2 text-[#F4E6CC] sm:p-3"
    >
      <div
        className="flex max-h-full w-full max-w-[780px] flex-col overflow-y-auto border-2 border-[#FFD166] bg-[#1F2A22] p-2.5 sm:p-3.5"
        style={{
          boxShadow: 'inset 0 0 0 1px #5A3D30, 5px 5px 0 #2A1A14',
        }}
      >
        {/* Top LEVEL UP + Gold Balance + Equipped Weapon Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3B2621] pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="border-2 border-[#FFD166] bg-[#3E2A20] px-2 py-0.5 font-pixel-8 text-[10px] leading-none text-[#FFD166] sm:text-xs"
              style={{ boxShadow: '2px 2px 0 #141A16' }}
            >
              ★ LEVEL UP! Lv.
              {banner ? `${banner.fromLevel}→${snapshot.heroLevel}` : snapshot.heroLevel}
            </span>
            <span className="text-[11px] leading-none text-[#B5CF6A] sm:text-xs">
              ATK +{banner?.atkPctGain ?? 15}% · MAX HP +{banner?.maxHpGain ?? 15}
              {banner && banner.healedHp > 0 ? ` · +${banner.healedHp} HP` : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Equipped Weapon Mini Pill */}
            <div className="flex items-center gap-1.5 border border-[#5A3D30] bg-[#141A16] px-2 py-0.5">
              <img
                src={equippedWeapon.iconPath}
                alt={equippedWeapon.nameZh}
                width={18}
                height={18}
                className="pixel-art h-4 w-5 object-contain"
              />
              <span className="text-[11px] leading-none text-[#FFF1B8]">
                {isEn ? equippedWeapon.nameEn : equippedWeapon.nameZh}
                {snapshot.weaponRefine > 0 && (
                  <strong className="ml-1 text-[#FFD166]">
                    +{snapshot.weaponRefine}
                  </strong>
                )}
              </span>
            </div>

            {/* Run Gold Balance */}
            <div
              className="flex items-center gap-1 border-2 border-[#FFD166] bg-[#3E2A20] px-2 py-0.5"
              style={{ boxShadow: '2px 2px 0 #141A16' }}
            >
              <img
                src="/assets/ui/icon_coin.png"
                alt=""
                width={14}
                height={14}
                className="pixel-art h-3.5 w-3.5"
              />
              <span className="font-pixel-12 text-xs leading-none text-[#FFD166] sm:text-sm">
                {snapshot.coins}
              </span>
            </div>
          </div>
        </div>

        {/* 4-Slot Pixel Shop Shelf */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shop.slots.slice(0, 4).map((slot, idx) => {
            const keyNum = idx + 1;
            const rarityMeta = WEAPON_RARITY_META[slot.rarity];
            const canAfford = !slot.sold && snapshot.coins >= slot.price;
            const discounted = slot.price < slot.originalPrice;
            const name = isEn ? slot.nameEn : slot.nameZh;
            const desc = isEn ? slot.descEn : slot.descZh;
            const tag = isEn ? slot.tagEn : slot.tagZh;
            const voiceHint = isEn
              ? VOICE_NUM_HINTS_EN[idx]
              : VOICE_NUM_HINTS_ZH[idx];

            return (
              <button
                key={slot.id}
                type="button"
                disabled={!canAfford}
                onClick={() => engineRef.current?.buyShopSlot(idx)}
                className={`group relative flex flex-col items-center justify-between border-2 p-2 text-center transition-none ${
                  slot.sold
                    ? 'cursor-default border-[#3B2621] bg-[#141A16]/75 opacity-60'
                    : canAfford
                      ? 'cursor-pointer border-[#5A3D30] bg-[#141A16] hover:border-[#FFD166] hover:bg-[#2A1A14] active:translate-y-px'
                      : 'cursor-not-allowed border-[#3B2621] bg-[#141A16]/85 opacity-75'
                }`}
                style={{
                  boxShadow: slot.sold ? 'none' : '3px 3px 0 #2A1A14',
                }}
              >
                {/* Top Rarity Strip */}
                <span
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: rarityMeta.borderHex }}
                  aria-hidden="true"
                />

                {/* Key Badge */}
                <span
                  className="absolute left-1.5 top-2 border border-[#FFD166] bg-[#3E2A20] px-1 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFF1B8]"
                  aria-hidden="true"
                >
                  {keyNum}
                </span>

                {/* Rarity Badge */}
                <span
                  className="absolute right-1.5 top-2 border px-1 py-0.5 font-pixel-8 text-[8px] leading-none"
                  style={{
                    borderColor: rarityMeta.borderHex,
                    backgroundColor: rarityMeta.bgHex,
                    color: rarityMeta.textHex,
                  }}
                >
                  {isEn ? rarityMeta.labelEn : rarityMeta.labelZh}
                </span>

                {/* Pixel Icon Box */}
                <div
                  className="mt-5 flex h-11 w-12 items-center justify-center border-2 bg-[#1F2A22] sm:h-12 sm:w-14"
                  style={{ borderColor: slot.accentHex || rarityMeta.borderHex }}
                >
                  <img
                    src={slot.iconPath}
                    alt={name}
                    width={36}
                    height={36}
                    className="pixel-art max-h-9 max-w-11 object-contain"
                  />
                </div>

                {/* Title & Tag */}
                <div className="mt-1.5 w-full">
                  <div className="truncate text-xs font-bold leading-tight text-[#FFF1B8] group-hover:text-[#FFD166]">
                    {name}
                  </div>
                  <div className="mt-0.5 truncate font-pixel-8 text-[8px] leading-none text-[#9BE0D8]">
                    {tag}
                  </div>
                </div>

                {/* Description */}
                <p className="mt-1.5 min-h-[30px] text-[10px] leading-snug text-[#DFC9A4]">
                  {desc}
                </p>

                {/* Price Footer */}
                <div className="mt-2 flex w-full items-center justify-between border-t border-[#3B2621] pt-1.5">
                  <span className="font-pixel-8 text-[8px] leading-none text-[#86AE4C]">
                    「{voiceHint}」
                  </span>
                  {slot.sold ? (
                    <span className="font-pixel-8 text-[9px] leading-none text-[#B5CF6A]">
                      {isEn ? 'SOLD' : '✓ 已购'}
                    </span>
                  ) : slot.price === 0 ? (
                    <span className="border border-[#FFD166] bg-[#2C5234] px-1.5 py-0.5 font-pixel-8 text-[9px] leading-none text-[#FFD166]">
                      {isEn ? 'FREE' : '免费领'}
                    </span>
                  ) : (
                    <span
                      className={`flex items-center gap-0.5 font-pixel-8 text-[10px] leading-none ${
                        canAfford ? 'text-[#FFD166]' : 'text-[#F08A6E]'
                      }`}
                    >
                      {discounted && (
                        <span className="mr-0.5 text-[8px] text-[#7A5638] line-through">
                          {slot.originalPrice}
                        </span>
                      )}
                      <img
                        src="/assets/ui/icon_coin.png"
                        alt=""
                        width={10}
                        height={10}
                        className="pixel-art h-2.5 w-2.5"
                      />
                      <span>{slot.price}</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom 3-Button Minimal Roguelite Action Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#3B2621] pt-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* 1. Hone Level Up (Unbounded Lv.+1) */}
            <button
              type="button"
              disabled={!canAffordHone}
              onClick={() => engineRef.current?.buyShopLevelUp()}
              className={`flex items-center gap-1.5 border-2 px-2.5 py-1.5 text-xs leading-none transition-none ${
                canAffordHone
                  ? 'cursor-pointer border-[#C2973F] bg-[#3E2A20] text-[#FFF1B8] hover:border-[#FFD166] hover:bg-[#563A2B] active:translate-y-px'
                  : 'cursor-not-allowed border-[#3B2621] bg-[#141A16] text-[#7A5638]'
              }`}
              title="按 U 或说「磨砺升级」：消耗金币无限提升角色等级（+15% ATK, +15 MaxHP）"
            >
              <span>
                {isEn
                  ? `Hone Lv.${snapshot.heroLevel}→${snapshot.heroLevel + 1} (U)`
                  : `⚔ 磨砺升级 Lv.${snapshot.heroLevel}→${snapshot.heroLevel + 1} (U)`}
              </span>
              <span className="flex items-center gap-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={10}
                  height={10}
                  className="pixel-art h-2.5 w-2.5"
                />
                {shop.honeLevelCost}
              </span>
            </button>

            {/* 2. Reroll Shelf */}
            <button
              type="button"
              disabled={!canAffordReroll}
              onClick={() => engineRef.current?.rerollShop()}
              className={`flex items-center gap-1.5 border-2 px-2.5 py-1.5 text-xs leading-none transition-none ${
                canAffordReroll
                  ? 'cursor-pointer border-[#5F94B8] bg-[#253C4F] text-[#E4F6FA] hover:border-[#FFD166] hover:text-[#FFF1B8] active:translate-y-px'
                  : 'cursor-not-allowed border-[#3B2621] bg-[#141A16] text-[#7A5638]'
              }`}
              title="按 R 或说「刷新」：刷新 4 格货架商品"
            >
              <span>{isEn ? 'Reroll (R)' : '↻ 刷新货架 (R)'}</span>
              <span className="flex items-center gap-0.5 font-pixel-8 text-[10px] text-[#FFD166]">
                <img
                  src="/assets/ui/icon_coin.png"
                  alt=""
                  width={10}
                  height={10}
                  className="pixel-art h-2.5 w-2.5"
                />
                {shop.rerollCost}
              </span>
            </button>
          </div>

          {/* 3. Continue Fighting */}
          <button
            type="button"
            onClick={() => engineRef.current?.closeShop()}
            className="cursor-pointer border-2 border-[#FFD166] bg-[#2C5234] px-3.5 py-1.5 text-xs font-bold leading-none text-[#FFF8E7] hover:bg-[#3F6E3A] active:translate-y-px"
            style={{ boxShadow: '2px 2px 0 #141A16' }}
          >
            {isEn ? 'Continue Fighting (Space / Enter)' : '▶ 继续战斗 (Space / Enter)'}
          </button>
        </div>

        {/* Voice Control Hint Footer */}
        <div className="mt-2 flex items-center justify-center gap-1.5 border border-[#3B2621] bg-[#141A16]/90 px-2 py-1 text-[10px] text-[#B5CF6A]">
          <img
            src="/assets/ui/icon_mic.png"
            alt=""
            width={11}
            height={11}
            className="pixel-art shrink-0"
          />
          <span>
            {isEn
              ? `Voice Ready · Say "Buy 1-4", "Reroll", "Level Up", or "Continue" · Score ${snapshot.score.toLocaleString()}`
              : `语音直控已开启 · 说「买一~四」「刷新」「磨砺升级」「继续」 · 当前总分 ${snapshot.score.toLocaleString()}`}
          </span>
        </div>
      </div>
    </div>
  );
}
