# 《言灵之树 · VoxSpire》关卡形式重构交接文档（V1.0 → 关卡改版）

> **用途**：供新开对话的 Agent 在 1 分钟内完整掌握项目基线、技术红线、可复用核心与当前关卡系统耦合点，直接和用户共创并落地全新的关卡形式。
> **创建日期**：2026-12-27 ｜ **基准提交**：`1a523ae`（`main`）

---

## 1. 当前项目基线与线上环境

- **仓库路径**：`/Users/messmac/Documents/VoxDungeon`（GitHub：`https://github.com/GiaoGen/VoxSpire`）
- **当前状态**：V1.0 全阶段（阶段 0–6）已完成并通过验收，**60 / 60 Vitest 单测全绿**、**87 张正式像素 PNG 零违规**、零 TypeScript / ESLint 报错。
- **线上部署**：`https://voxspire.vercel.app`（Vercel 项目 `voxspire` / `prj_sZBy0sv2DQ0z1i14r7q2E5kjeVrx`，团队 `team_HdERlM3ZEizexkGrjPNJ8sZq`，函数区域 `hkg1`）。已绑定 GitHub `main` 分支，**每次 `git push origin main` 自动触发生产部署**。
- **常用校验命令**：
  ```bash
  npm run assets && npm run typecheck && npm run lint && npm run test
  npx next build --webpack   # 沙盒环境下用 --webpack；Vercel 云端正常执行 next build
  ```
- **权威历史文档**：[doc/execution/LEDGER.md](./LEDGER.md)（完整决策池 Q-01~Q-05 与变更记录 CR-001~016）、[doc/execution/04_art_and_animation_spec.md](./04_art_and_animation_spec.md)。

---

## 2. 必须严格保留的红线与已锁定设计（重构关卡时不可破坏）

1. **像素与调色板红线**：
   - 严格锁定 **61 色森林调色板**（`src/game/core/palette.ts`），**禁止 `#000000`**；
   - `public/assets/` 下任何新增/修改的 PNG 必须经管线生成并通过 `npm run assets`（`check-palette.mjs` 0 违规）；
   - 逻辑画布 `640×360`、严格整数缩放（`Viewport.ts` + `--px` + `box-content`）、HUD **禁止任何 `<svg>` 矢量图标**；
   - PixiJS v8 保持 **`preference: 'canvas'` 默认渲染器**（`CR-011`，保证跨环境零 WebGL 空白帧且 30 怪 91–157 FPS）、`scaleMode: 'nearest'`、`roundPixels: true`。
2. **引擎架构红线**：
   - `src/game/` 纯 TypeScript，**禁止引入 React / Zustand**；
   - 所有游戏内逻辑计时乘以 `effectiveDt`（顿帧/时缓/暂停自动生效）；UI 快照 `≤15Hz` 推送到 `useGameStore`；
   - **无 API Key 必须完整可玩**（文本模拟 + 本地启发式 Wow/抬杠/战报兜底零报错）。
3. **已签收的角色、动作与打击感规范**：
   - **Q-01/02/03 & CR-006**：英雄 32×32 / 小怪 24×24 / 精英 40×40 / Boss 80×80；左右镜像 + 360° 独立旋转武器；三职业攻击严格区分（橡果骑士正反手挥剑斩击波 / 萤火织者曲线追踪球+星爆 / 羽叶游侠穿透箭+5 层金羽箭）+ 铁匠铺 Lv.1–5 三阶外观进化；
   - **CR-010**：仅经过滤/AI 有效转化的词条才在**武器命中瞬间弹出在被击小怪头顶**（`PixelGlyphCache` 二值化像素字体），Wow Point 触发全屏超级爽感绝招演出。

---

## 3. 架构边界：哪些模块直接复用 vs 哪些属于关卡重构面

### 3.1 ✅ 底层核心资产与系统（与关卡形式解耦，建议保持不动）

| 领域 | 关键文件 | 说明 |
| :--- | :--- | :--- |
| **语音管线** | `public/worklets/vad-processor.js`<br>`src/voice/{VadEngine,OnsetDetector,wavEncoder,VadRestSttProvider,MockTextVoiceProvider,MicMeter}.ts`<br>`src/app/api/stt/route.ts` | 16kHz VAD、音节检测、150ms 回声防护、300ms Space 预录、12s 蓄力、BYOK/限流 |
| **战斗数学与 AI 大脑** | `src/combat-math/{density,fillers,keywordMatch,localWow}.ts`<br>`src/ai/{AIProvider,schemas,prompts,fallbacks,rateLimit}.ts`<br>`src/app/api/{analyze,topic-prep,summary}/route.ts` | 密度公式 v2、双通道破防、30 语料 100% 离线校准、6 议题×中英 + 71 条抬杠兜底 |
| **三职业战斗与特效** | `src/game/core/{palette,Viewport,AssetLoader,PixelGlyphCache,AudioSynth,BgmPlayer,events,constants}.ts`<br>`src/game/entities/{Player,VoiceBolt,WordBullet,Coin}.ts`<br>`src/game/systems/{TargetingSystem,CombatSystem,FxSystem,BubbleLayer,WowSystem,AiQueueSystem,Telemetry}.ts` | 英雄呼吸/小跑/受击/言灵护体、三职业弹道、5 大 Wow 绝招、羊皮纸气泡与破防炸字、8-bit 音效与 BGM 压低 |
| **局外存档、海报与容错** | `src/store/useMetaStore.ts`<br>`src/utils/exportPoster.ts`<br>`src/components/{ErrorBoundary,SettingsModal,MicPermissionGuide,SummaryView,TelemetryOverlay}.tsx` | 金币/武器 Lv.1–5/最佳纪录/20 条战报持久化、纯 Canvas `1080×1440` 像素海报导出 |

### 3.2 🔧 当前关卡与流程耦合面（本次改版的主要修改点）

当前 V1.0 的关卡设计是**「固定单屏 640×360 多边形木台 + 灌满右侧藤蔓 + 3s 竖向爬藤切换 L1→L5+」**，相关逻辑集中在以下文件：

| 文件 | 当前职责 | 改版时重点关注 |
| :--- | :--- | :--- |
| `src/config/layers.ts` | 定义 `L0_CAMP` / `L1_ROOTS` / `L2_TRUNK` / `L3_CANOPY` / `L4_CLOUD` / `L5+` 静态整图、可行走多边形 `walkPolygon`、刷怪点、光源、遮罩 | 若改为房间制、大地图卷轴、分岔节点或波次竞技场，优先重构这里的关卡数据结构 |
| `src/config/run.ts` | 难度缩放、自由模式各层能量表、论战各层精英数、`isBossFloor` | 随新关卡进度与节奏规则同步调整 |
| `src/game/map/LayerStage.ts` | 挂载背景图、静态/动态藤蔓、5 类环境粒子、Y 排序 `entityLayer`、`debugLayer`（`P` 键） | 目前相机固定在 `(0,0)`；若引入卷轴/跟随镜头/拼接瓦片，需在此与 `LightingSystem`/`BubbleLayer` 同步相机坐标 |
| `src/game/systems/RunDirector.ts` | 状态机（`LAYER_INTRO/COMBAT/BOSS/VINE_READY/CLIMB/UPGRADE_PICK/TIME_UP/PAUSED/VICTORY/DEATH`）、计时暂停规则与 30m 高度计 | **新关卡流程的核心状态机**，决定如何进入下一关/房间/事件/Boss |
| `src/game/systems/VineSystem.ts`<br>`src/game/entities/Vine.ts`<br>`src/game/map/ClimbCutscene.ts` | 灌满藤蔓进层 + 开花逃怪 + 3s 树皮视差爬藤过场 | 若取消“爬藤分层”改用传送门/清房间开门/路线图选择/场景横移，可直接替换这三者 |
| `src/game/systems/SpawnSystem.ts`<br>`src/game/systems/AutoMoveSystem.ts`<br>`src/game/entities/Monster.ts` | 多边形内风筝走位、刷怪波次/精英/枭王 Boss 机制 | 走位边界（目前依赖 `walkPolygon`）与刷怪节奏需适配新地图形态 |
| `src/game/core/GameEngine.ts` | 串联 `RunDirector`、`LayerStage`、`VineSystem`、`TutorialDirector`、`LightingSystem` | 调整新关卡生命周期与发给 UI 的 `EngineSnapshot` 字段（同步改 `src/game/core/types.ts`） |
| `src/components/{BattleHUD,LobbyView,RunSetupModal,DebugVoiceBar,GameShell}.tsx` | 右侧小树进度/海拔、顶部模式与 Boss 条、大厅模式入口、调试栏 `L1–L5` 与 `灌满藤蔓` | 同步更新关卡进度展示、选关/路线 UI 及调试快捷按钮（另注：目前 `useMetaStore` 中 `showDebugBar` 默认 `true`，对外发布前用户可能希望改默认隐藏或拆出精简输入框） |

---

## 4. 美术资源与管线速查（如新关卡需要新增地图/物件/怪物）

- **现有 87 张正式 PNG**（全部位于 `public/assets/`）：
  - `bg/`（9 张）：`l0_camp`, `l1_roots`, `l2_trunk`, `l3_canopy`, `l4_cloud`, `l5_dusk`, `l5_night`, `l5_aurora`, `bark_tile`（64×64 无缝树皮）
  - `heroes/`（15 张）：3 英雄 × 5 帧（`idle0/idle1/cast/hurt/flash`）
  - `weapons/`（9 张）：3 职业 × Lv.1/3/5 三阶武器
  - `monsters/`（20 张）：`parrot`, `squirrel`, `scarecrow`, `owl_king` × 5 帧
  - `ui/`（13 张）& `fx/`（21 张）：气泡/面板九宫格、5 卡牌图标、藤蔓 4 件、三职业弹道/斩击/星爆/护盾/法阵/问号/光圈等
- **扩展管线**：
  - 几何/UI/地块/传送门/特效：直接扩展 `scripts/gen-assets.mjs` 并运行 `npm run assets`（自动跑 `check-palette.mjs`）；
  - 新场景/新角色/新怪物：在 `art/assets.json` 注册条目 → 原图存 `art-src/raw/` → 运行 `npm run art && npm run assets`（`darkenSteps: 0`，明暗由 `LightingSystem` 统一控制，详见 `CR-004`）。

---

## 5. 新对话开场建议（直接复制发给新 Agent）

> 请先阅读 `doc/execution/HANDOFF_LEVEL_REDESIGN.md` 和 `doc/execution/LEDGER.md`（§2 与 §6）。当前 V1.0 已上线 `https://voxspire.vercel.app`，底层语音/AI/三职业战斗都满意，但我不太喜欢目前「L1–L5 固定单屏爬树分层」的关卡形式，想重新设计关卡结构。我的想法是：【在这里写你的新关卡构想】。请先和我对齐方案并拆解改动影响面，再开始改代码。
