'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useCallback, useState } from 'react';
import { HERO_LIST } from '@/config/characters';
import { getWeaponsForHero } from '@/config/weapons';
import type {
  GameEngineHandle,
  WowType,
} from '@/game/core/types';
import { pickL } from '@/locales/i18n';
import type { LocaleCode } from '@/locales/types';
import { useT } from '@/locales/useT';
import { useGameStore } from '@/store/useGameStore';
import { useMetaStore } from '@/store/useMetaStore';

interface DebugVoiceBarProps {
  engineRef: React.RefObject<GameEngineHandle | null>;
}

const DEBUG_FLOORS: readonly number[] = [1, 2, 3, 4, 5];

interface QuickSentencePreset {
  short: string;
  crit: string;
  filler: string;
  wowQuote: string;
  chargeBurst: string;
}

function getQuickSentences(locale: LocaleCode): QuickSentencePreset {
  return {
    short: pickL(locale, 'the weather is nice today', '今天天气不错'),
    crit: pickL(
      locale,
      'Creativity is about choosing not producing and AI makes choice scarcer',
      '我觉得甜豆花才是早餐的灵魂，咸的更像汤'
    ),
    filler: pickL(
      locale,
      'um um um so like you know',
      '嗯嗯嗯那个那个就是就是我觉得吧'
    ),
    wowQuote: pickL(
      locale,
      'Creativity is choosing what matters!',
      '甜豆花才是早餐的灵魂！'
    ),
    chargeBurst: pickL(
      locale,
      'When everyone repeats the same hollow echo, one sharp original perspective cuts through the dense canopy mist like dawn light and turns every clear phrase into golden thunder',
      '当所有人都用同样的声音重复标准答案时，真正锋利的独立思考会像晨光一样劈开森林迷雾，让每个鲜活词语都化作破晓的箭矢与回响'
    ),
  };
}

const LEVEL_SEGMENTS = 10;

const WOW_DEMO_CYCLE: ReadonlyArray<{
  wowType: WowType;
  shortLabelEn: string;
  shortLabelZh: string;
  zhQuote: string;
  enQuote: string;
}> = [
  {
    wowType: 'ANALOGY',
    shortLabelEn: 'Meteor',
    shortLabelZh: '陨石',
    zhQuote: '甜豆花就像清晨的第一缕阳光，温柔又提神！',
    enQuote: 'A hot dog is like a pocket taco waking up the whole stadium!',
  },
  {
    wowType: 'HUMOR',
    shortLabelEn: 'Storm',
    shortLabelZh: '旋风',
    zhQuote: '难道咸豆花不是伪装成早餐的一碗紫菜汤吗？',
    enQuote: 'Plot twist: calling cereal a soup is technically correct and morally illegal!',
  },
  {
    wowType: 'STORY',
    shortLabelEn: 'Frost',
    shortLabelZh: '冻结',
    zhQuote: '去年冬天我在巷口老店喝的那碗热豆花至今难忘！',
    enQuote: 'Last winter at a midnight diner I heard a debate that settled it forever!',
  },
  {
    wowType: 'INSIGHT',
    shortLabelEn: 'Overload',
    shortLabelZh: '过载',
    zhQuote: '创造力的本质从来不是堆砌产量，而是做出有态度的选择！',
    enQuote: 'Creativity is fundamentally about choosing what matters, not mass output!',
  },
  {
    wowType: 'REBUTTAL',
    shortLabelEn: 'Silence',
    shortLabelZh: '哑口',
    zhQuote: '恰恰相反，清甜和豆香互相成就，根本不单调！',
    enQuote: 'On the contrary, pineapple acidity cuts right through the rich melted cheese!',
  },
];

export default function DebugVoiceBar({ engineRef }: DebugVoiceBarProps) {
  const snapshot = useGameStore((s) => s.snapshot);
  const mockLatencyMs = useGameStore((s) => s.mockLatencyMs);
  const setMockLatencyMs = useGameStore((s) => s.setMockLatencyMs);
  const toggleDebugBar = useGameStore((s) => s.toggleDebugBar);
  const setMicGuideOpen = useGameStore((s) => s.setMicGuideOpen);
  const setRunSetupOpen = useGameStore((s) => s.setRunSetupOpen);

  const [inputText, setInputText] = useState('');
  const [lastSentText, setLastSentText] = useState('');
  const [pointerHolding, setPointerHolding] = useState(false);
  const [wowCycleIndex, setWowCycleIndex] = useState(0);
  const { isEn, pickL } = useT();

  const locale: LocaleCode = snapshot.locale;
  const presets = getQuickSentences(locale);
  const nextWowDemo = WOW_DEMO_CYCLE[wowCycleIndex % WOW_DEMO_CYCLE.length];
  const nextWowShortLabel = isEn
    ? nextWowDemo.shortLabelEn
    : nextWowDemo.shortLabelZh;

  const submitSentence = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      engineRef.current?.submitMockText(trimmed);
      setLastSentText(trimmed);
    },
    [engineRef]
  );

  const handleChargeBurstTest = useCallback(() => {
    engineRef.current?.submitMockText(presets.chargeBurst, {
      isCharged: true,
      chargeSec: 6,
    });
    setLastSentText(presets.chargeBurst);
  }, [engineRef, presets.chargeBurst]);

  const handleRebuttalBubble = useCallback(() => {
    const keyword = snapshot.activeBubbleHintKeyword;
    if (!keyword) return;
    const sentence =
      locale === 'zh-CN'
        ? `我恰恰相反，关于${keyword}这件事其实非常合理而且很有道理`
        : `Actually I disagree because ${keyword} makes complete sense when you think about it`;
    submitSentence(sentence);
  }, [locale, snapshot.activeBubbleHintKeyword, submitSentence]);

  const handleTriggerNextWowDemo = useCallback(() => {
    const quote =
      locale === 'zh-CN' ? nextWowDemo.zhQuote : nextWowDemo.enQuote;
    engineRef.current?.triggerWowDemo(quote, nextWowDemo.wowType);
    setWowCycleIndex((prev) => (prev + 1) % WOW_DEMO_CYCLE.length);
  }, [engineRef, locale, nextWowDemo]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    submitSentence(inputText);
    setInputText('');
  };

  const handleHoldStart = () => {
    setPointerHolding(true);
    engineRef.current?.setSimulatedVoiceHold(true);
  };

  const handleHoldEnd = () => {
    if (!pointerHolding) return;
    setPointerHolding(false);
    engineRef.current?.setSimulatedVoiceHold(false);
  };

  const handleLatencySelect = (ms: number) => {
    setMockLatencyMs(ms);
    engineRef.current?.setMockLatency(ms);
  };

  const handleLocaleSelect = (nextLocale: LocaleCode) => {
    engineRef.current?.setLocale(nextLocale);
    useMetaStore.getState().updateSettings({ locale: nextLocale });
  };

  const activeSegments = Math.round(
    Math.max(0, Math.min(1, snapshot.voiceLevel)) * LEVEL_SEGMENTS
  );
  const isSpeakingNow = snapshot.speaking || pointerHolding;

  return (
    <section
      aria-label="Stage 4 Debug Voice, Climb & Combat Bar"
      className="w-full max-w-[1280px] border-2 border-[#5A3D30] bg-[#1F2A22] px-2.5 py-1.5 text-xs text-[#F4E6CC] shadow-[4px_4px_0_#2A1A14]"
    >
      {/* Row 1: Text Input + Hold-V Voice Indicator + Stage 4 Quick-Climb Controls + Mic Guide + Hide */}
      <div className="flex flex-wrap items-center gap-1.5">
        <form
          onSubmit={handleFormSubmit}
          className="flex min-w-[200px] flex-1 items-center gap-1.5"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.currentTarget.blur();
                return;
              }
              if (e.key !== 'F3') {
                e.stopPropagation();
              }
            }}
            placeholder={pickL(
              'Type mock utterance & press Enter to fire (voice commands work in modals too)...',
              '输入模拟言灵语句按 Enter 开火（选卡/时间到时也可输入语音指令）...'
            )}
            className="h-7 flex-1 border-2 border-[#5A3D30] bg-[#141A16] px-2 text-xs text-[#F4E6CC] placeholder-[#7A5638] focus:border-[#FFD166] focus:outline-none"
          />
          <button
            type="submit"
            className="h-7 cursor-pointer border-2 border-[#FFD166] bg-[#3E2A20] px-2.5 text-xs text-[#FFF1B8] hover:bg-[#563A2B] active:translate-y-px"
          >
            {pickL('Fire', '发送开火')}
          </button>
        </form>

        {/* Hold V / Pointer Hold-to-Speak Indicator */}
        <button
          type="button"
          onPointerDown={handleHoldStart}
          onPointerUp={handleHoldEnd}
          onPointerLeave={handleHoldEnd}
          onPointerCancel={handleHoldEnd}
          className={`flex h-7 cursor-pointer select-none items-center gap-1.5 border-2 px-2 transition-none ${
            isSpeakingNow
              ? 'border-[#FFD166] bg-[#2C5234] text-[#FFF1B8]'
              : 'border-[#5A3D30] bg-[#141A16] text-[#DFC9A4] hover:border-[#86AE4C]'
          }`}
          title={pickL(
            'Hold V or press & hold to simulate continuous speech',
            '按住键盘 V 或长按此按钮模拟实时连续说话'
          )}
        >
          <img
            src="/assets/ui/icon_mic.png"
            alt="mic"
            width={14}
            height={14}
            className="pixel-art shrink-0"
          />
          <span className="whitespace-nowrap text-[11px]">
            {isSpeakingNow
              ? pickL('Speaking (V)', '发声中 (V)')
              : pickL('Hold V', '按住 V 发声')}
          </span>
          <span className="flex items-end gap-0.5" aria-hidden="true">
            {Array.from({ length: LEVEL_SEGMENTS }).map((_, i) => {
              const lit = i < activeSegments;
              const segColor =
                i >= 8 ? '#FFD166' : i >= 5 ? '#B5CF6A' : '#86AE4C';
              return (
                <span
                  key={i}
                  className="inline-block w-1"
                  style={{
                    height: `${5 + (i % 3) * 2 + (i > 5 ? 2 : 0)}px`,
                    backgroundColor: lit ? segColor : '#3B2621',
                  }}
                />
              );
            })}
          </span>
        </button>

        {/* Stage 4 Quick-Climb Strip: Jump L1-L5 + Fill Vine + Mode/Setup */}
        <div className="flex items-center gap-1 border border-[#3B2621] bg-[#141A16] px-1 py-0.5">
          {DEBUG_FLOORS.map((fl) => {
            const active = snapshot.floor === fl;
            return (
              <button
                key={fl}
                type="button"
                onClick={() => engineRef.current?.debugJumpFloor(fl)}
                className={`cursor-pointer px-1.5 py-0.5 font-pixel-8 text-[10px] leading-none ${
                  active
                    ? fl === 4
                      ? 'bg-[#6A2430] text-[#FFD166]'
                      : 'bg-[#2C5234] text-[#FFF8E7]'
                    : 'text-[#B8946A] hover:bg-[#1F2A22] hover:text-[#F4E6CC]'
                }`}
                title={pickL(`Jump directly to Floor ${fl}`, `调试跳层：直接跳转至第 ${fl} 层`)}
              >
                L{fl}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => engineRef.current?.debugAddScore(600)}
            className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] leading-none text-[#FFF1B8] hover:bg-[#563A2B] hover:text-[#FFF8E7]"
            title={pickL(
              'Debug +600 pts (shatters boss shield during boss wave)',
              '调试一键 +600 分（Boss 战时直接破盾/击杀）'
            )}
          >
            {pickL('✦ +600', '✦ +600分')}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.debugGrantCoins(100)}
            className="cursor-pointer border border-[#C2973F] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] leading-none text-[#FFD166] hover:bg-[#563A2B]"
            title={pickL('Debug +100 run gold', '调试一键 +100 局内金币')}
          >
            {pickL('+100G', '+100金')}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.debugOpenShop()}
            className="cursor-pointer border border-[#86AE4C] bg-[#1E3A2A] px-1.5 py-0.5 text-[11px] leading-none text-[#B5CF6A] hover:bg-[#2C5234]"
            title={pickL('Open gold supply shop', '调试立即弹出金币兑换商店与升级界面')}
          >
            {pickL('Shop', '开商店')}
          </button>
          <button
            type="button"
            onClick={() => setRunSetupOpen(true)}
            className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] leading-none text-[#FFF1B8] hover:bg-[#563A2B]"
            title={pickL('Open Mode & New Run setup', '打开模式/议题/时长与开局选择器')}
          >
            {pickL('⚔ Mode', '⚔ 模式/开局')}
          </button>
        </div>

        {/* Mic Permission Guide Modal Button */}
        <button
          type="button"
          onClick={() => setMicGuideOpen(true)}
          className="h-7 cursor-pointer border-2 border-[#5F94B8] bg-[#34506A] px-2 text-[11px] text-[#E4F6FA] hover:border-[#FFD166] hover:text-[#FFF1B8]"
          title={pickL('Open Mic Permission Guide', '打开麦克风权限与语音接入指引')}
        >
          {pickL('🎙 Mic', '🎙 麦克风')}
        </button>

        {/* Hide bar button */}
        <button
          type="button"
          onClick={toggleDebugBar}
          className="h-7 cursor-pointer border-2 border-[#3B2621] bg-[#141A16] px-1.5 text-[10px] text-[#B8946A] hover:border-[#5A3D30] hover:text-[#F4E6CC]"
          title={pickL('Toggle Debug Bar (Shift+D)', 'Shift+D 收起/展开调试栏')}
        >
          Shift+D
        </button>
      </div>

      {/* Row 2: Quick Test Buttons + Stage 2 Charge Controls + Hero / Weapon / Locale / Latency Switchers */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#3B2621] pt-1.5">
        {/* Quick Test Actions */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => submitSentence(presets.short)}
            className="cursor-pointer border border-[#5A3D30] bg-[#3B2621] px-1.5 py-0.5 text-[11px] text-[#F4E6CC] hover:border-[#DFC9A4] hover:bg-[#563A2B]"
            title={presets.short}
          >
            {pickL('Short', '普通短句')}
          </button>
          <button
            type="button"
            onClick={() => submitSentence(presets.crit)}
            className="cursor-pointer border border-[#E07A3A] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] text-[#FFD166] hover:border-[#FFD166] hover:bg-[#563A2B]"
            title={presets.crit}
          >
            {pickL('Crit Line', '长句暴击')}
          </button>
          <button
            type="button"
            onClick={() => submitSentence(presets.filler)}
            className="cursor-pointer border border-[#5A3D30] bg-[#2A1A14] px-1.5 py-0.5 text-[11px] text-[#B8946A] hover:border-[#A8383E] hover:text-[#F08A6E]"
            title={presets.filler}
          >
            {pickL('Filler', '废话句')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (lastSentText) {
                submitSentence(lastSentText);
              }
            }}
            disabled={!lastSentText}
            className={`border px-1.5 py-0.5 text-[11px] ${
              lastSentText
                ? 'cursor-pointer border-[#4FAFAE] bg-[#1E3A2A] text-[#9BE0D8] hover:bg-[#2D6B6E]'
                : 'cursor-not-allowed border-[#3B2621] bg-[#141A16] text-[#7A5638]'
            }`}
            title={
              lastSentText
                ? pickL(`Repeat: ${lastSentText}`, `复读: ${lastSentText}`)
                : pickL('Send a line first to test repeat decay', '先发送一句台词后再测试复读衰减')
            }
          >
            {pickL('Repeat', '复读上句')}
          </button>

          {/* Stage 2: Toggle Breathless Chant */}
          <button
            type="button"
            onClick={() =>
              engineRef.current?.setChargeUnlocked(!snapshot.chargeUnlocked)
            }
            className={`cursor-pointer border px-1.5 py-0.5 text-[11px] ${
              snapshot.chargeUnlocked
                ? 'border-[#FFD166] bg-[#3E2A20] text-[#FFD166]'
                : 'border-[#5F94B8] bg-[#141A16] text-[#A9D8EC] hover:border-[#FFD166]'
            }`}
            title={pickL(
              'Toggle Breathless Chant charge mode on Space hold',
              '开启后按住 Space 进入 FOCUS_CHARGING 屏息咏唱蓄力；关闭时按住 Space 为 FOCUS_PAUSED 时缓思考'
            )}
          >
            {pickL(
              `Chant:${snapshot.chargeUnlocked ? 'ON' : 'OFF'}`,
              `屏息:${snapshot.chargeUnlocked ? '开' : '关'}`
            )}
          </button>

          {/* Stage 2: One-Click 6s Charge Burst Verification */}
          <button
            type="button"
            onClick={handleChargeBurstTest}
            className="cursor-pointer border border-[#FFD166] bg-[#563A2B] px-1.5 py-0.5 text-[11px] text-[#FFF1B8] hover:bg-[#6E4B36]"
            title={pickL(
              'Simulate 6s Breathless Chant charged burst',
              '一键模拟 6s 屏息咏唱蓄力爆发（>=16 颗金色字弹 + 65ms 顿帧 + 金色环波）'
            )}
          >
            {pickL('⚡6s Charge', '⚡6s蓄力')}
          </button>

          {/* Stage 3: Instant Keyword Rebuttal for Active Monster Bubble */}
          <button
            type="button"
            onClick={handleRebuttalBubble}
            disabled={!snapshot.activeBubbleHintKeyword}
            className={`border px-1.5 py-0.5 text-[11px] ${
              snapshot.activeBubbleHintKeyword
                ? 'cursor-pointer border-[#FFD166] bg-[#2C5234] text-[#FFF1B8] hover:bg-[#3F6E3A]'
                : 'cursor-not-allowed border-[#3B2621] bg-[#141A16] text-[#7A5638]'
            }`}
            title={
              snapshot.activeBubbleHintKeyword
                ? pickL(
                    `Send rebuttal containing "${snapshot.activeBubbleHintKeyword}" to trigger Guard Break!`,
                    `${
                      snapshot.activeBubbleHintText
                        ? `当前气泡：「${snapshot.activeBubbleHintText}」 · `
                        : ''
                    }发送含「${snapshot.activeBubbleHintKeyword}」的反驳句一键破防`
                  )
                : pickL(
                    'Available when a monster has an active rebuttal bubble',
                    '场上出现带反驳气泡的怪物后可用'
                  )
            }
          >
            {snapshot.activeBubbleHintKeyword
              ? pickL(
                  `Break "${snapshot.activeBubbleHintKeyword}"`,
                  `反驳「${snapshot.activeBubbleHintKeyword}」`
                )
              : pickL('Break Bubble', '反驳气泡')}
          </button>

          <button
            type="button"
            onClick={handleTriggerNextWowDemo}
            className="cursor-pointer border border-[#FFD166] bg-[#6A2430] px-2 py-0.5 text-[11px] font-bold text-[#FFF1B8] hover:bg-[#A8383E]"
            title={pickL(
              `Cycle 5 Wow triggers; next: ${nextWowDemo.wowType} (${nextWowShortLabel})`,
              `点击循环测试 5 种 Wow 奖励与全屏特效，当前将触发：${nextWowDemo.wowType}（${nextWowShortLabel}）`
            )}
          >
            ✨Wow·{nextWowShortLabel}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.spawnRebuttalSquirrel()}
            className="cursor-pointer border border-[#E39256] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] text-[#FFD166] hover:bg-[#563A2B]"
            title={pickL('Spawn a rebuttal squirrel', '刷出一只带反驳气泡的嘴硬抬杠松鼠')}
          >
            {pickL('Squirrel', '松鼠')}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.spawnEliteScarecrow()}
            className="cursor-pointer border border-[#C2973F] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] text-[#E8C877] hover:bg-[#563A2B]"
          >
            {pickL('Strawman', '稻草人')}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.spawnStressWave(30)}
            className="cursor-pointer border border-[#D9584E] bg-[#6A2430] px-1.5 py-0.5 text-[11px] text-[#F7B3BE] hover:bg-[#A8383E]"
          >
            {pickL('30x Stress', '30怪压测')}
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.debugTriggerChestRest()}
            className="cursor-pointer border border-[#FFD166] bg-[#3E2A20] px-1.5 py-0.5 text-[11px] text-[#FFD166] hover:bg-[#563A2B]"
            title={pickL(
              'Trigger chest loot, rest countdown & Heartwood Forge',
              '一键进入波间开箱与红色倒计时休整流程'
            )}
          >
            {pickL('🎁 Chest', '🎁测宝箱')}
          </button>
        </div>

        {/* Live Switchers */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Hero Switcher */}
          <div className="flex items-center border border-[#3B2621] bg-[#141A16] p-0.5">
            {HERO_LIST.map((hero) => {
              const active = snapshot.heroId === hero.id;
              return (
                <button
                  key={hero.id}
                  type="button"
                  onClick={() => engineRef.current?.setHero(hero.id)}
                  className={`flex cursor-pointer items-center gap-1 px-2 py-0.5 text-[11px] ${
                    active
                      ? 'bg-[#3E2A20] text-[#FFF1B8]'
                      : 'text-[#B8946A] hover:text-[#F4E6CC]'
                  }`}
                >
                  <span
                    className="inline-block h-2 w-2"
                    style={{ backgroundColor: hero.accentHex }}
                  />
                  {isEn ? hero.nameEn : hero.name}
                </button>
              );
            })}
          </div>

          {/* V1.1 Class Weapon Switcher (All 6 Bespoke Weapons for Active Hero) */}
          <div className="flex items-center border border-[#3B2621] bg-[#141A16] p-0.5">
            {getWeaponsForHero(snapshot.heroId).map((w, idx) => {
              const active = snapshot.weaponId === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => engineRef.current?.setWeaponId(w.id)}
                  className={`cursor-pointer px-1.5 py-0.5 text-[10px] ${
                    active
                      ? 'bg-[#563A2B] text-[#FFD166]'
                      : 'text-[#B8946A] hover:text-[#F4E6CC]'
                  }`}
                  title={`${isEn ? w.nameEn : w.nameZh} (${isEn ? w.vfxTagEn : w.vfxTagZh})`}
                >
                  W{idx + 1}
                </button>
              );
            })}
          </div>

          {/* Locale Toggle */}
          <div className="flex items-center border border-[#3B2621] bg-[#141A16] p-0.5">
            {(['en-US', 'zh-CN'] as const).map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLocaleSelect(code)}
                  className={`cursor-pointer px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    active
                      ? 'bg-[#2C5234] text-[#B5CF6A]'
                      : 'text-[#B8946A] hover:text-[#F4E6CC]'
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>

          {/* Mock Latency Toggle */}
          <div className="flex items-center border border-[#3B2621] bg-[#141A16] p-0.5">
            {[600, 0].map((ms) => {
              const active = mockLatencyMs === ms;
              return (
                <button
                  key={ms}
                  type="button"
                  onClick={() => handleLatencySelect(ms)}
                  className={`cursor-pointer px-1.5 py-0.5 font-pixel-8 text-[10px] ${
                    active
                      ? 'bg-[#2D6B6E] text-[#9BE0D8]'
                      : 'text-[#B8946A] hover:text-[#F4E6CC]'
                  }`}
                  title={pickL(`Simulated ASR latency ${ms}ms`, `模拟 ASR 延迟 ${ms}ms`)}
                >
                  {ms}ms
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
