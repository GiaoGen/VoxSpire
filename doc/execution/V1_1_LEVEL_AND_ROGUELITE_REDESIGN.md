# 《言灵之树 · VoxSpire》V1.1 关卡重构与肉鸽体验升级执行文档

> **文档角色**：V1.1 完整产品设计 + 工程架构 + 美术管线 + 分阶段执行手册，供执行 Agent 直接按步骤落地。
> **创建日期**：2026-12-27 ｜ **基准版本**：V1.0（`1a523ae`，已上线 `https://voxspire.vercel.app`）
> **关联权威文档**：[HANDOFF_LEVEL_REDESIGN.md](./HANDOFF_LEVEL_REDESIGN.md) · [LEDGER.md](./LEDGER.md) · [04_art_and_animation_spec.md](./04_art_and_animation_spec.md)

---

## 0. 不可破坏的技术与美术红线（执行前必读）

执行 Agent 在整个 V1.1 改造中，**必须严格遵守** V1.0 签收锁定的所有底层红线：

1. **像素与调色板红线**：
   - 严格锁定 **61 色森林调色板**（`src/game/core/palette.ts`），**禁止 `#000000` 纯黑**；
   - `public/assets/` 下任何新增或修改的 PNG 必须经管线生成并通过 `npm run assets`（`scripts/check-palette.mjs` **0 违规**）；
   - 逻辑画布维持 `640×360` 严格整数缩放（`Viewport.ts` + `--px` + `box-content`），HUD **禁止任何 `<svg>` 矢量图标**；
   - PixiJS v8 保持 **`preference: 'canvas'` 默认渲染器**（`CR-011`）、`scaleMode: 'nearest'`、`roundPixels: true`。
2. **引擎架构红线**：
   - `src/game/` 纯 TypeScript，**禁止引入 React / Zustand**；
   - 所有游戏逻辑计时乘以 `effectiveDt`（相机/UI/顿帧/蓄力计时按规则使用 `rawDt`）；UI 快照 `≤15Hz` 推送到 `useGameStore`；
   - **无 API Key 必须完整可玩**：文本模拟、离线内容价值评估、离线结算加分、本地排行榜、离线抬杠/Wow 兜底全链路零报错。
3. **保留的核心战斗手感**：
   - 底层语音管线（`VadEngine` / `OnsetDetector` / `/api/stt` / 150ms 回声防护 / 300ms 预录 / 12s 蓄力）保持不动；
   - `Q-01/02/03` 左右镜像 + 360° 独立旋转武器、呼吸/Q 弹小跑/受击闪白/言灵护体保持不变；
   - `CR-010` 命中瞬间在被击小怪头顶弹出像素词条（`PixelGlyphCache`）+ Wow Point 全屏绝招爽感演出保持并增强。
4. **验证命令**：
   ```bash
   npm run assets && npm run typecheck && npm run lint && npm run test
   npx next build --webpack   # 沙盒环境使用 --webpack；本地/Vercel 正常 next build
   ```

---

## 1. V1.0 → V1.1 核心改动对照总览

| 维度 | V1.0 现状 | V1.1 目标设计 |
| :--- | :--- | :--- |
| **无尽模式（原自由攀登）** | L1–L5+ 多层切图 + 灌满藤蔓 + 3s 竖向爬藤动画 | **单一固定大场景**（不分层、不爬藤、无攀爬动画）；**累计分数驱动波次难度**，分越高波次怪越强并逐步解锁高阶怪物与波次首领 |
| **议题模式（论战闯关）** | 击杀论点精英灌满藤蔓 → 3s 爬藤切层 | **保留 4 层结构（L1–L4），但删掉藤蔓机制与爬藤动画**；每层设**严格晋级分数门槛**（叠加精英高分/清场激励），达标直切下一层并播放**专属英雄立绘转场演出** |
| **怪物种类** | 仅 4 种（鹦鹉/松鼠/稻草人/枭王），各层换汤不换药 | **扩充至 13 种**（每层完全不同的生态普通怪 + 专属精英 + L4 枭王 Boss），无尽模式随分数解锁全图鉴混编 |
| **分数与评价体系** | 仅计击杀/高度，无实时总分，无排行 | **实时加权总分**（击杀分 + 即时密度分 + **AI 异步延迟返回的内容价值加权分**）；**局后总结根据对话内容价值额外加分** |
| **排行榜** | 仅本地记录 `bestAltitudeMeters` | **无尽总榜（1 个）+ 每个 Topic 独立榜（各 1 个）**；本地持久化即刻可用 + **Postgres-ready Repository 抽象与 `guestId` 游客无缝转正预留**（直通 V1.2 登录/付费体系） |
| **局内肉鸽成长** | 爬藤后固定免费三选一（10 张卡，含藤蔓亲和），铁匠铺限 Lv.1–5 | **极简直观肉鸽**：打怪掉局内金币 → 合适时机弹出**金币兑换窗口**（买 Buff / 买大招卡 / 买酷炫武器 / 买回血或额外升级） |
| **角色与怪物等级** | 武器上限 Lv.5，角色无局内等级概念 | **角色局内等级不设限（Lv.1 → ∞）**，每次进入金币兑换窗口自动升级（还可花金币追加磨砺升级），属性持续成长，怪物按分数/波次同步变强 |
| **动态镜头** | 固定 `(0,0)` `1.0×` 缩放，仅简单震屏 | 新增 **`CameraSystem`**：开战自动推近角色特写再推回；战斗高光适时推近再推回；**按住 Space 蓄力推近，放开释放时弹性推回** |
| **武器与打击动效** | 3 职业 × 3 阶 = 9 把基础武器 | **3 职业 × 6 把 = 18 把极致酷炫像素武器**（代码精绘 61 色零违规）+ **独立武器弹道机制与专属华丽打击动效** |

---

## 2. 双模式关卡重塑（去藤蔓、单场景无尽、严苛分层议题）

### 2.1 彻底废弃与移除项

执行 Agent 需移除以下耦合逻辑（相关文件删除或清理引用）：
- 删除/下线 `src/game/entities/Vine.ts`、`src/game/systems/VineSystem.ts`、`src/game/map/ClimbCutscene.ts`；
- 移除 `LayerConfig.vineAnchor`（或置为可选废弃字段），移除 `LayerStage` 中右侧藤蔓挂载；
- 移除 `UpgradeId` 中的 `'vine_affinity'`；
- 移除 `RunPhase` 中的 `'VINE_READY'`、`'CLIMB'`；
- 移除 HUD 右侧竖向小树进度条与 `altitudeMeters`（海拔米数）主指标（历史存档中保留旧字段只读兼容，防止老用户 `localStorage` 反序列化报错）；
- `DebugVoiceBar` 移除「灌满藤蔓」按钮，改为 V1.1 调试工具。

### 2.2 无尽模式（Endless Mode，枚举值建议复用 `'free'` 或新增别名 `'endless'` 并兼容旧存档）

> **兼容建议**：内部枚举继续兼容 `'free'`（或在类型中统一为 `'endless' | 'topic'` 并在 `useMetaStore` 反序列化时将 `'free'` 自动映射为 `'endless'`，推荐直接规范化为 `'endless' | 'topic'` 并做旧存档迁移）。

- **单一固定场景**：
  - 全程在同一张战斗擂台进行（**默认 `L3 · 树冠叶海`** 经典八角密林木台；大厅可选场景皮肤：`树根回声洞 / 树干藤廊 / 树冠叶海 / 云顶擂台`，纯视觉偏好，不影响波次难度与公平冲榜）。
  - 不换层、无爬藤过渡。随着分数飙升，可通过 `LightingSystem` 轻微演进氛围光色（例如进入高危波次或首领波时环境边缘微压暗 + 金色/绯红微光脉动），保持视觉新鲜感。
- **累计分数驱动波次与怪物强化**：
  - 不设强制时间结束（默认**无限生存冲分**，战斗直到 HP 归零或玩家主动点击暂停「立即结算」；若用户想玩限时冲榜，可在大厅保留可选「限时 5 分钟冲榜」子开关，默认「无限生存」）。
  - 引入 **波次里程碑（Wave）** 与 **威胁等级（Threat Level）**：
    - `threatLevel = 1 + Math.floor(score / 600)`（每涨 600 分威胁 +1，无上限）。
    - **波次切换与商店弹出节奏**：每当满足以下任一条件即触发「波次清点 → 打开金币兑换商店 + 角色升级」：
      - 战斗经过 `45 秒` 且至少击杀 `8` 只怪物；或
      - 累计分数跨越下一个「补给分数节点」（`[450, 1100, 2000, 3200, 4700, 6500, ...]`，之后每 `+2200` 分触发一次）。
      - 触发时设最小冷却 `20s`，避免一次高分爆发连续弹窗打断节奏。
    - **波次首领事件**：每跨越 `2500 分`（`2500 / 5000 / 7500 / ...`）在同场景中央降临一只强化精英首领 / 枭王幻影（带护盾与追问，击杀掉落大量金币 + 高额加分），制造无尽模式的高潮节奏！
    - **怪物池按分数阶梯解锁**：见 §6.3。

### 2.3 议题模式（Topic Mode · 严苛积分晋级四层闯关）

保留 4 层主题场景递进，每层生态妖怪完全不同，**晋级更严格**：

| 层数 | 场景与主题 | 晋级严格门槛（须同时满足） | 层内专属精英 / Boss |
| :---: | :--- | :--- | :--- |
| **L1** | `L1 · 树根回声洞` | 累计得分 `≥ 1,200` **且** 击败本层 `2` 名论点精英 | 2× 论点精英（古根石像鬼，携带议题反方气泡） |
| **L2** | `L2 · 树干藤廊` | 累计得分 `≥ 3,000` **且** 击败本层 `2` 名论点精英 | 2× 论点精英（稻草人精英，携带议题反方气泡） |
| **L3** | `L3 · 树冠叶海` | 累计得分 `≥ 5,500` **且** 击败本层 `3` 名论点精英 | 3× 论点精英（毒舌大胡蜂，携带议题反方气泡） |
| **L4** | `L4 · 云顶决战` | 击破 **杠精枭王** 3 阶段言灵护盾并击败 Boss | Boss：杠精枭王（3 阶段追问 + 俯冲 + 召唤云雾乌鸦） |

- **严苛机制亮点**：
  - 单纯靠无营养水词刷小怪很难凑够晋级分数——**高质量对话（AI 内容价值分）+ 关键词破防论点精英 + 击杀连击** 才是快速达标的核心手段！
  - HUD 顶部清晰显示双进度条：`当前分 / 目标晋级分`（如 `840 / 1,200`）与 `论点精英 1/2`；当精英清完但分数还不够时，刷怪持续强化并提示「继续深度阐述，凑足晋级分！」，彻底杜绝划水过关。
  - **晋级直切流程**：一旦同时达到本层分数门槛与精英条件 → 瞬间进入 `STAGE_CLEAR`（0.7s：残怪消散、全屏金币极速磁吸至角色身上、金色闪光 + 音效）→ 进入 `PORTRAIT_TRANSITION`（2.0s 英雄立绘切层动画）→ 直接加载下一层背景/光照/新生态怪物 → 弹出 `SHOP_OPEN`（角色自动升级 Lv.+1 + 金币兑换商店）→ 关闭商店后进入 `LAYER_INTRO` → 开战！
  - 同时，在每层战斗中途（如达到本层目标分增量的 50% 时），额外触发 1 次**层中金币商店 + 升级**，保证议题模式全程成长爽感不断档。

### 2.4 角色立绘切层转场演出（`PortraitTransitionOverlay`）

替代原 3s 爬藤过场，采用**酷炫像素风角色立绘定格转场**（总时长 `2.0s`，支持点击或按 `Space`/`Enter` 在 `0.6s` 后跳过）：

- **视觉分层**（纯像素风格，严守 61 色，零 `<svg>`）：
  1. **背景斜切幕布**：全屏深林暗色 `#141A16` 伴随新层主题色斜向色带（L2 苔绿 `#2C5234`、L3 琥珀金 `#C2973F`、L4 云海蓝 `#34506A`）以像素阶梯形式从右向左极速切入；
  2. **动态速度线 + 飘落像素粒子**：横向高速像素光束与落叶/星点；
  3. **英雄半身像素立绘（主角特写）**：
     - 资产路径：`public/assets/portraits/{acorn_knight,firefly_weaver,feather_ranger}_portrait.png`（规格 **`160×180`** 像素，整数倍渲染，61 色调色板，零抗锯齿）；
     - 动画轨迹：从左侧 `-180px` 弹性滑入停驻在画面左中偏下，伴随微幅呼吸与武器高光粒子；
  4. **右侧层级宣言卡片**：
     - 顶部像素徽章：`STAGE CLEAR · 突破成功`；
     - 大号主标题：`L2 · 树干藤廊`（或英文对应）；
     - 英雄随机专属热血短台词（每英雄 4 条，如橡果骑士：「言锋所指，密林皆开！」、萤火织者：「以思辨为光，照亮更高树冠！」、羽叶游侠：「下一层的风，会更喧嚣吗？」）；
     - 底部实时战果条：`当前总分 XXXX · 英雄等级 Lv.X`。
- **实现位置**：独立 React 像素覆层组件 `src/components/PortraitTransitionOverlay.tsx`（在 `BattleCanvas` 内渲染于 `z-25`，与引擎 `PORTRAIT_TRANSITION` 阶段精准同步，且期间 `activeVoice.setMode('paused_focus')` 暂停收音，音效播放 `playStageClearFanfare()`）。

### 2.5 `RunDirector` V1.1 状态机

```mermaid
stateDiagram-v2
    [*] --> RUN_INTRO: startNewRun()
    RUN_INTRO --> COMBAT: 1.8s 开战特写镜头推回
    COMBAT --> SHOP_OPEN: 达到波次/层中补给节点
    SHOP_OPEN --> COMBAT: 关闭商店继续战斗
    COMBAT --> STAGE_CLEAR: [议题模式] 达到严格分数门槛且清完论点精英
    STAGE_CLEAR --> PORTRAIT_TRANSITION: 0.7s 清场吸金币完成
    PORTRAIT_TRANSITION --> SHOP_OPEN: 2.0s 英雄立绘切层完成(切至新层)
    SHOP_OPEN --> LAYER_INTRO: 新层商店购买完毕
    LAYER_INTRO --> COMBAT: L1-L3 1.2s 层名展示完毕
    LAYER_INTRO --> BOSS: L4 云顶决战
    BOSS --> VICTORY: 击败杠精枭王
    COMBAT --> PAUSED: Esc / 暂停
    BOSS --> PAUSED: Esc / 暂停
    PAUSED --> COMBAT: 继续
    PAUSED --> VICTORY: 主动提前结算
    COMBAT --> DEATH: HP 归零
    BOSS --> DEATH: HP 归零
```

---

## 3. 实时加权计分、内容价值评价加分与排行榜系统

### 3.1 实时计分系统（`src/game/systems/ScoreSystem.ts`）

总分 = **`combatScore`（即时战斗分） + `fluencyScore`（即时语言密度分） + `aiContentScore`（AI 延迟内容价值分）**，对战中实时滚动累加并展示于 HUD 正中上方。

#### ① 即时战斗分（0ms 生效）
受难度系数 `stageMult = 1 + 0.15 * (threatOrFloor - 1)` 加权：
- 击杀普通怪：`+30 × stageMult`（高阶怪物基础分更高，见 §6.1 表，范围 `30 ~ 65`）
- 击杀精英怪：`+180 × stageMult`
- 击杀波次首领 / Boss：`+800 × stageMult`
- 关键词/AI 破防成功：`+120 × stageMult`
- 连续有效发言连击倍率（`speechCombo`，每次有效发言 +1，断声 12s 清零）：`comboMult = Math.min(2.0, 1 + speechCombo * 0.08)`，作用于语言类得分。

#### ② 即时语言密度分（STT 返回即刻生效，0 额外等待）
直接复用 `src/combat-math/density.ts` 输出：
```ts
// 仅对 isValid === true 的有效发言计分；废话/复读得 0 分
const instantLangScore = Math.round(
  (density.contentUnits.length * 8) *
  (0.6 + 0.8 * density.noveltyRatio) *
  (density.isCrit ? 1.35 : 1.0) *
  (utterance.isCharged ? 1.25 : 1.0) *
  comboMult
);
```
> 效果：玩家一说完有信息量的长句，立刻看到实时总分跳涨，手感和反馈 0 延迟。

#### ③ AI 内容价值加权分（异步延迟返回，~1.5s–4s）
复用现有 `/api/analyze` 与 `AiQueueSystem`（**不额外增加 HTTP 请求次数**），在 `AnalyzeResponseSchema` 中扩展 `contentEval` 字段：

```ts
// src/ai/schemas.ts 新增
export const ContentEvalSchema = z.object({
  densityScore: z.number().int().min(0).max(25).default(0),      // 信息密度（具体事实/案例/细节）
  depthScore: z.number().int().min(0).max(35).default(0),        // 思维深度（因果/洞察/反直觉/结构化）
  originalityScore: z.number().int().min(0).max(20).default(0),  // 表达亮点（类比/幽默/故事感）
  relevanceScore: z.number().int().min(0).max(20).default(0),    // 切题/论证力（无尽模式评估连贯性）
  totalQuality: z.number().int().min(0).max(100).default(0),     // 四项总和 0..100
  highlightTag: z.string().max(16).default(''),                  // 如 "深度洞察" / "犀利论证" / "妙语类比"
});
```

- **加权换算公式**（在引擎 `ScoreSystem.applyAiContentEval()` 计算，防模型乱填超大数字）：
  - 若 `totalQuality < 35`（流水账/水话）：`aiBonus = 0`；
  - 若 `totalQuality >= 35`：
    ```ts
    // 议题模式更看重切题与深度（×1.25 权重）；无尽模式按通用内容质量加权
    const modeWeight = mode === 'topic' ? 1.25 : 1.0;
    const rawBonus = Math.pow((totalQuality - 25) / 10, 1.55) * 28 * modeWeight;
    const aiBonus = Math.round(Math.min(450, rawBonus));
    ```
    - 示例：`totalQuality = 55` → 约 `+150` 分；`75` → 约 `+340` 分；`90+` → 封顶 `+450` 分！
- **延迟入账视效（关键体验细节）**：
  - 当 AI 评估完成并返回 `aiBonus > 0` 时：
    1. HUD 总分槽下方弹出一条金色像素浮条：`✦ AI内容评价「深度洞察」 +240`（持续 `2.4s` 并向上淡出）；
    2. 总分数字快速滚动上涨，伴随轻脆的 `playScoreBonusChime()` 音效；
    3. 同步记录到 `contentEvalHistory`，供局后结算与海报展示平均内容质量分。
- **离线无 Key 兜底（`src/combat-math/contentValue.ts`）**：
  - 当无 API Key 或超时降级时，本地确定性算法根据 `recentUtterances` 的实词密度、新颖度、逻辑连接词（如「因为/所以/但是/其实/本质/如果/就像/反而/证明/because/however/actually/like/means」）、去重词汇多样性、是否触发 `localWow` 计算 `0..100` 的 `contentEval`，并在 `AiQueueSystem` 返回流程中模拟 `800ms` 轻延迟后入账，确保离线体验与线上完全一致。

### 3.2 局后结算内容评价额外加分

升级 `/api/summary`（`src/app/api/summary/route.ts`）与 `SummaryResponseSchema`：

```ts
export const SummaryResponseSchema = z.object({
  grade: z.enum(['S', 'A', 'B', 'C']),
  comment: z.string().min(1).max(80),
  highlightIds: z.array(z.string()).max(3),
  // V1.1 新增：整体内容价值评估与额外结算加分
  contentValuationScore: z.number().int().min(0).max(100).default(50),
  dimensions: z.object({
    density: z.number().int().min(0).max(100).default(50),
    depth: z.number().int().min(0).max(100).default(50),
    coherence: z.number().int().min(0).max(100).default(50),
    wit: z.number().int().min(0).max(100).default(50),
  }).optional(),
  bonusReason: z.string().max(48).default(''),
});
```

- **结算额外加分公式**（服务端 & 本地兜底统一计算，确保公平防漂移）：
  ```ts
  // 根据局后综合内容评价分 (0..100) + 评级 + 有效发言条数计算额外加分
  const gradeBase: Record<'S' | 'A' | 'B' | 'C', number> = {
    S: 900,
    A: 550,
    B: 260,
    C: 80,
  };
  const validSpeakerFactor = Math.min(1.0, validUtteranceCount / 6); // 至少说够 6 句有效话才能拿满额加分，防刷短局
  const settlementBonusPoints = Math.round(
    (gradeBase[grade] + contentValuationScore * 6) * validSpeakerFactor
  );
  // 最终总分 = 局内实时总分 + 局后内容评价额外加分
  const finalScore = realtimeScore + settlementBonusPoints;
  ```
- **结算页（`SummaryView.tsx`）展示与入榜闭环**：
  1. 进入结算页先展示 `局内实时分` + 「AI 正在深度品评本局发言内容...」；
  2. `/api/summary` 返回（或本地兜底完成）后，动画展开：
     - `战斗与语言实时分：3,420`
     - `+ 内容价值评价加分（A 级 · 82/100）：+1,042`（附四维像素进度条：密度 / 深度 / 连贯 / 机智）
     - `= 最终总分：4,462`（大号金色数字滚屏 + 若刷新个人/榜单纪录弹出 `★ NEW RECORD #1!` 徽章！）
  3. **在拿到 `finalScore` 后**，正式写入对应排行榜并结算发放局外奖励币（防重复写入，通过 `recordedFinalScoreRunIds` 去重）。

### 3.3 排行榜系统（无尽总榜 + 每个 Topic 独立榜）

- **榜单分桶规则**：
  - 无尽模式总榜：`boardKey = 'endless'`
  - 议题模式独立榜：`boardKey = 'topic:' + topicId`（6 个内置议题各自独立一榜；自定义议题统一归入 `'topic:custom'` 或按标准化标题哈希 `'topic:custom:<slug>'`，推荐 6 个内置议题各自独立展示 + 1 个「自定义议题榜」标签，界面整洁）
- **榜单条目数据结构（`LeaderboardEntry`，直通 V1.2 登录与云存档）**：
  ```ts
  export interface LeaderboardEntry {
    id: string;                 // runId (UUID)
    boardKey: string;           // 'endless' | 'topic:sweet_vs_salty_tofu' | ...
    guestId: string;            // 客户端持久化游客 UUID，用于 V1.2 登录后一键认领历史战绩
    userId: string | null;      // V1.1 恒为 null；V1.2 登录系统接入后写入真实账号 ID
    playerName: string;         // 玩家代号（默认「林间旅人」，可在大厅/结算前修改）
    heroId: HeroId;
    finalWeaponId: string;
    heroLevel: number;
    finalScore: number;
    realtimeScore: number;
    settlementBonus: number;
    grade: 'S' | 'A' | 'B' | 'C';
    kills: number;
    maxFloor: number;           // 无尽模式记录最高波次 waveReached
    durationSec: number;
    topQuote: string;           // 本局最佳金句（≤36字）
    createdAt: string;
  }
  ```
- **面向 V1.2 登录/付费演进的双层存储架构（Postgres 优先，零返工）**：
  > **架构选型说明**：后续 V1.2 将接入用户登录、云存档、付费/AI 额度账单等强关系型与事务业务，纯 Redis 无法承担系统主库职责。因此 V1.1 排行榜直接采用 **Postgres（Supabase / Neon，Vercel 原生生态）** 作为标准云端存储，并在无 `DATABASE_URL` 时自动优雅降级为本地持久化。
  1. **本地持久榜 + 游客标识（必做，`useMetaStore` v2）**：
     - 在 `voxspire_meta_v2` 中持久化生成唯一 `guestId`（`crypto.randomUUID()` 兜底）、`playerName` 以及 `leaderboards: Record<string, LeaderboardEntry[]>`（每桶按 `finalScore` 降序保留 Top 20）；
     - 未来 V1.2 接入登录时，只需将本地 `guestId` 传给认领接口，即可将游客期全部榜单成绩、局外币与战报历史无缝迁移至正式账号。
  2. **Repository 抽象层（`src/server/leaderboardRepo.ts`）与 `/api/leaderboard`**：
     - 定义统一接口 `LeaderboardRepository`：
       - `getTopEntries(boardKey: string, limit: number): Promise<LeaderboardEntry[]>`
       - `submitEntry(entry: LeaderboardEntry): Promise<{ entry: LeaderboardEntry; rank: number }>`
       - `claimGuestEntries(guestId: string, userId: string): Promise<number>`（预留给 V1.2 登录认领）
     - `/api/leaderboard`（`GET ?boardKey=endless&limit=20`、`POST` 带 Zod 校验与 IP 限流）仅调用该抽象接口：
       - 若环境变量 `DATABASE_URL` 已配置：通过轻量 Postgres 驱动（如 `pg` 或 `@neondatabase/serverless` / Supabase PostgREST，按项目实际依赖按需选用；V1.1 若尚未安装 Postgres 驱动可先提供带清晰连接桩的 `PostgresLeaderboardRepo` 或轻量原生 `supabase-rest` / `pg` 适配）读写 Postgres；
       - **若未配置 `DATABASE_URL`**：自动切换为 `NoopLocalRepo`，API 返回 `{ ok: true, storage: 'local', entries: [] }`，前端零报错展示本地排行榜并标注「本地榜单」。
  3. **预置标准 SQL 表结构（`db/schema.sql`，为 V1.2 登录/付费留好外键位）**：
     ```sql
     -- V1.1 排行榜主表（兼容 Supabase / Neon 任意 Postgres 15+）
     CREATE TABLE IF NOT EXISTS leaderboard_entries (
       id               TEXT PRIMARY KEY,
       board_key        TEXT NOT NULL,
       guest_id         TEXT NOT NULL,
       user_id          TEXT NULL,                 -- V1.2 接入 Auth 后关联 users(id)
       player_name      TEXT NOT NULL,
       hero_id          TEXT NOT NULL,
       final_weapon_id  TEXT NOT NULL,
       hero_level       INTEGER NOT NULL DEFAULT 1,
       final_score      INTEGER NOT NULL,
       realtime_score   INTEGER NOT NULL,
       settlement_bonus INTEGER NOT NULL DEFAULT 0,
       grade            TEXT NOT NULL,
       kills            INTEGER NOT NULL DEFAULT 0,
       max_floor        INTEGER NOT NULL DEFAULT 1,
       duration_sec     INTEGER NOT NULL DEFAULT 0,
       top_quote        TEXT NOT NULL DEFAULT '',
       metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
       created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
     );

     CREATE INDEX IF NOT EXISTS idx_lb_board_score
       ON leaderboard_entries (board_key, final_score DESC, created_at ASC);
     CREATE INDEX IF NOT EXISTS idx_lb_guest_id
       ON leaderboard_entries (guest_id);
     CREATE INDEX IF NOT EXISTS idx_lb_user_id
       ON leaderboard_entries (user_id) WHERE user_id IS NOT NULL;

     -- V1.2 预留扩展表（本阶段仅注释占位，不建表）：
     -- users / user_meta_saves / billing_orders / user_entitlements / ai_credit_ledger
     ```

---

## 4. 极简肉鸽经济、金币兑换商店与无限等级成长

### 4.1 极简双轨经济（局内爽花 + 局外积累）

- **局内金币（`runCoins`）**：
  - 击杀普通怪掉 `2–5` 枚、精英怪掉 `15–25` 枚、破防击杀 `×2` 金币、Boss 掉 `60–100` 枚；
  - 仅用于本局内金币兑换商店消费，开局归 `0`，玩家**没有任何囤钱焦虑，有钱就买买买！**
- **局外松果币（`metaCoins`，原 `useMetaStore.coins`）**：
  - 局后结算发放：`Math.max(10, Math.floor(finalScore / 45)) + (victory ? 40 : 0)`；
  - 用于大厅「营地铁匠/祝福台」永久提升起始能力（如初始基础攻击/初始金币/解锁更多初始武器选择），与局内货币彻底解耦。

### 4.2 金币兑换窗口（`ShopModal.tsx`）

替代原 `UpgradePicker.tsx`，将「升级 + 买 Buff + 买大招卡 + 买酷炫武器」合而为一，流程极致简单：

- **弹出时机**：
  - **无尽模式**：每完成一个波次周期（默认 45s 战斗且 ≥8 击杀，或跨过分数补给节点）自动弹出；
  - **议题模式**：每层 50% 进度小休弹出 1 次 + 每次立绘切层进入新层时弹出 1 次；
  - **打开瞬间自动触发「角色升级」**：`heroLevel += 1`，顶部播放醒目的像素金光升级横幅 **`★ LEVEL UP! Lv.{N-1} → Lv.{N}`**，同时展示属性增幅（`ATK +15% · MAX HP +15 · 回复 20% HP`）。
- **货架布局（固定 4 张像素商品卡，可在一屏内轻松扫视）**：
  - **槽位 1 · 酷炫武器槽**：随机刷新 1 把当前职业尚未装备的高品质酷炫武器（或已持有武器的「星级精炼 +1」强化，提升武器倍率与特效规模），标注品质色（绿/蓝/紫/金）与武器专属动效标签；
  - **槽位 2 · 战斗 Buff 槽**：从精简后的高爽感肉鸽 Buff 池抽取（回音弹射、声如洪钟、字字珠玑、长篇大论、破防专家、言灵护体、灵感泉涌、金句收藏家、吸金狂潮、暴击大师——**已移除 `vine_affinity`，且 `屏息咏唱` 默认直接解锁，不再占首次必出槽位，让玩家第一秒就能体验按住 Space 蓄力推镜！**）；
  - **槽位 3 · 主动大招卡 / 急救槽**：随机出售 1 张强力大招卡（逻辑陨石 / 言灵风暴 / 霜露冻结，直接进底部卡槽）或「森林蜜露（立即回复 45% HP）」；
  - **槽位 4 · 神秘特惠槽**：随机出现折扣 Buff / 高阶传说武器 / 稀有通用奇物。
- **底部极简操作栏（3 个按钮）**：
  1. **`磨砺升级 (花金币立即 Lv.+1)`**：费用 `25 + (heroLevel - 1) * 12`，允许金币富余的玩家无限叠加等级；
  2. **`刷新货架 (Reroll)`**：本次商店首次 `10` 金币，每次刷新 `+8` 金币；
  3. **`继续战斗 (Space / Enter)`**：随时关闭商店恢复战斗（无倒计时压迫，语音也可说「继续」「买一」「买二」「刷新」直控！）。
- **经济平衡兜底**：若玩家打开商店时金币极少（`< 15`），自动将槽位 2/3 中至少 1 件商品打折至免费赠礼或低价 `10` 金币，保证每次进商店都有正向收获感！

### 4.3 角色无限等级与怪物同步缩放公式

创建 `src/config/progression.ts` 集中管理所有平衡参数：

```ts
// 角色无限等级成长（heroLevel >= 1，无上限）
export function computeHeroLevelStats(heroLevel: number, baseAtk: number, baseMaxHp: number) {
  const lv = Math.max(1, Math.floor(heroLevel));
  const atkMult = 1 + (lv - 1) * 0.15;                  // Lv.1=1.00, Lv.5=1.60, Lv.10=2.35, Lv.20=3.85...
  const maxHp = baseMaxHp + (lv - 1) * 15;              // 每级 +15 MaxHP
  const attackCadenceMult = Math.min(1.8, 1 + (lv - 1) * 0.04); // 弹幕连发节奏上限 1.8x
  const critChanceBonus = Math.min(0.35, (lv - 1) * 0.02);      // 额外暴击率上限 +35%
  return {
    heroLevel: lv,
    atkMult,
    effectiveBaseAtk: Math.round(baseAtk * atkMult),
    maxHp,
    attackCadenceMult,
    critChanceBonus,
  };
}

// 无尽模式：累计分数驱动怪物缩放（score >= 0，无上限）
export function computeEndlessScaling(score: number, wave: number) {
  const threat = 1 + Math.floor(Math.max(0, score) / 600);
  const hpMult = 1 + 0.18 * (threat - 1) + 0.028 * Math.pow(Math.max(0, threat - 1), 1.35);
  const dmgMult = 1 + 0.08 * (threat - 1);
  const speedMult = Math.min(1.55, 1 + 0.028 * (threat - 1));
  const spawnIntervalSec = Math.max(0.48, 1.55 / (1 + 0.12 * (threat - 1)));
  const eliteChance = Math.min(0.32, 0.06 + 0.025 * (threat - 1));
  const scoreMult = 1 + 0.15 * (threat - 1);
  return { threat, wave, hpMult, dmgMult, speedMult, spawnIntervalSec, eliteChance, scoreMult };
}

// 议题模式：严苛分层缩放（floor 1..4）
export const TOPIC_FLOOR_RULES = {
  1: { targetScore: 1200, elitesRequired: 2, hpMult: 1.0,  dmgMult: 1.0,  speedMult: 1.0,  spawnIntervalSec: 1.50 },
  2: { targetScore: 3000, elitesRequired: 2, hpMult: 1.45, dmgMult: 1.15, speedMult: 1.08, spawnIntervalSec: 1.25 },
  3: { targetScore: 5500, elitesRequired: 3, hpMult: 2.05, dmgMult: 1.32, speedMult: 1.16, spawnIntervalSec: 1.05 },
  4: { targetScore: 5500, elitesRequired: 0, hpMult: 2.50, dmgMult: 1.45, speedMult: 1.20, spawnIntervalSec: 2.60 }, // Boss 战
} as const;
```

---

## 5. 动态电影感镜头系统（`src/game/systems/CameraSystem.ts`）

### 5.1 场景层级重构（核心避坑点！）

为了让 `640×360` 像素画布在镜头缩放时**不露黑边、不糊 HUD/气泡、光照精准同步**，必须将 `LayerStage` 拆分为两个根容器：

```text
app.stage
 ├── stage.worldRoot          ← 相机变换应用在此层（scale + position + 震屏偏移）
 │    ├── groundLayer         (640×360 背景图)
 │    ├── entityLayer         (Y 排序英雄、怪物、弹道、金币)
 │    ├── fxLayer             (环境粒子、斩击/雷电/爆破/伤害字/命中头顶词)
 │    └── lighting.worldLayer (黑暗遮罩 + 言灵之光光圈 + 挂灯暖光，随世界同步缩放！)
 └── stage.screenRoot         ← 固定 1:1 屏幕空间 (0,0)，永不缩放！
      ├── bubbleLayer         (怪物气泡，每帧将怪物的世界坐标经 camera.worldToScreen() 投影)
      ├── lighting.screenFx   (冷蓝蓄力暗角 / 受击红边 / 全屏金闪 / 霜冻闪)
      ├── fx.wowOverlayRoot   (全屏 Wow 绝招金句横幅)
      └── debugLayer          (P 键多边形可挂载在 worldRoot 以精准对齐地形)
```

> **重要实现约束**：
> 1. 相机缩放后，焦点 `(focusX, focusY)` 必须做**视口边界夹紧（Viewport Clamping）**：
>    ```ts
>    const halfW = (LOGICAL_WIDTH / 2) / zoom;
>    const halfH = (LOGICAL_HEIGHT / 2) / zoom;
>    const clampedX = Math.max(halfW, Math.min(LOGICAL_WIDTH - halfW, focusX));
>    const clampedY = Math.max(halfH, Math.min(LOGICAL_HEIGHT - halfH, focusY));
>    // worldRoot 变换：
>    worldRoot.scale.set(zoom, zoom);
>    worldRoot.position.set(
>      Math.round(LOGICAL_WIDTH / 2 - clampedX * zoom + shakeX),
>      Math.round(LOGICAL_HEIGHT / 2 - clampedY * zoom + shakeY)
>    );
>    ```
>    这样在任意 `zoom >= 1.0` 下，画面四角**绝对不会露出地图外黑边**！
> 2. **坐标投影辅助函数**：`CameraSystem.worldToScreen(wx, wy)` 返回 `{ x: wx * zoom + offsetX, y: wy * zoom + offsetY }`，`BubbleLayer` 使用此函数放置气泡位置，保证气泡文字在任何镜头缩放倍率下都保持 **100% 原生清晰像素字体** 且不被放大出屏幕边界！
> 3. **LightingSystem 拆分**：将原 `LightingSystem` 拆分为 `worldContainer`（放 `ambientGlowLayer` + `lightSprite` 320×180 光照贴图，挂进 `worldRoot`）和 `screenContainer`（放 `bossPressureLayer` / `countdownPulseLayer` / `focusVignetteLayer` / `redVignetteLayer` / `goldFlashLayer` / `frostFlashLayer`，挂进 `screenRoot`）。

### 5.2 四种镜头行为与优先级状态机

`CameraSystem` 使用 **`rawDt`** 驱动（这样在顿帧和 Space 时缓 `0.2×` 期间，镜头推拉依然丝滑流畅不卡顿！）：

| 优先级 | 模式 | 触发时机 | 目标倍率 `targetZoom` | 焦点 | 时长与推回曲线 |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **1（最高）** | `SPACE_CHARGE` | 按住 `Space` 进入蓄力/时缓 | 起始推近 `1.26×`，随蓄力时长线性逼近至 `1.42×` | 英雄身体中心 `(player.x, player.y - 14)` | 按住期间平滑逼近（`lerpSpeed = 6.5`）；**松开 Space 释放瞬间触发 `RELEASE_SNAP`**（快速回弹至 `0.97×` 再在 `0.25s` 内弹回 `1.0×` + 配合蓄力爆发顿帧震屏） |
| **2** | `RUN_INTRO` | 肉鸽对战启动（开战瞬间） | `1.38×` | 英雄中心 | 停留特写 `1.5s`（英雄摆出备战/挥武起手姿，显示「言灵已燃 · 开战！」）→ `0.65s` 平滑 easeOutCubic 推回 `1.0×` |
| **3** | `HIGHLIGHT_PULSE` | 战斗中合适时机自动推镜：<br>① 触发 Wow 全屏绝招<br>② 击破 Boss 护盾 / 精英破防<br>③ 阶段首领降临<br>④ 角色每升 5 级突破<br>⑤ 连续激战 25s–35s 无高光时的一次轻柔「战意特写」 | `1.18× ~ 1.28×`（按事件级别区分） | 英雄或 Boss 焦点 | 推近 `0.28s` → 保持 `0.85s ~ 1.25s` → 平滑推回 `0.55s`；内置 **10s 全局防晕冷却**（高优先级事件如 Wow/Boss 破盾可打断普通战意特写） |
| **4（默认）** | `OVERVIEW` | 常态战斗 | `1.0×` | 画布中心 `(320, 180)` | 平滑归位 `1.0×`，叠加 `shakeX / shakeY` 打击震屏 |

- **设置项无障碍支持**：`SettingsModal` 增加「镜头动态推拉：`标准` / `柔和`（最大倍率封顶 `1.18×`）/ `关闭`（锁定 `1.0×`）」，持久化到 `useMetaStore.settings.cameraMotion`。

---

## 6. 怪物图鉴大扩充（4 种 → 13 种，每层专属生态）

### 6.1 全部 13 种怪物完整规格表

所有怪物严格遵守 `Q-03` 尺寸体系（普通 `24×24` / 精英 `40×40` / Boss `80×80`）、61 色调色板（高饱和主体与暗调场景分离，绝不撞色融背景）、5 帧贴图规范（`idle0/idle1/attack/hurt/flash`）：

| # | `MonsterId` | 中文名 / 英文名 | 所属生态层 | 尺寸 | 定位 | HP | 速度 | 金币 | 基础分 | 主色阶（61色） | 专属行为与打击特点 |
| :-: | :--- | :--- | :---: | :-: | :---: | :-: | :-: | :-: | :-: | :--- | :--- |
| 1 | `parrot` | 复读鹦鹉 / Repeat Parrot | **L1** | 24 | 普通 | 20 | 32 | 2 | 30 | Teal `#4FAFAE/#9BE0D8` | 保留：近战扑啄，30% 复读玩家刚说的话 |
| 2 | `mushroom_goblin` | 回声毒菇怪 / Echo Shroom | **L1** | 24 | 普通 | 28 | 24 | 3 | 36 | Blossom `#E07A8E/#F7B3BE` | **新增**：慢速靠近，攻击时释放一圈紫色孢子小震荡波（范围 34px） |
| 3 | `mole_nitpicker` | 钻地挑刺鼹 / Nitpick Mole | **L1** | 24 | 普通 | 22 | 46 | 3 | 38 | Parchment `#DFC9A4/#B8946A` | **新增**：周期性钻地半透明高速突进一小段，破土冒出尘土粒子偷袭 |
| 4 | `root_golem` | 古根石像鬼 / Root Golem | **L1 精英** | 40 | **精英** | 105 | 20 | 14 | 180 | Moss+Glow `#86AE4C/#FFD166` | **新增**：高血量重装精英，前摇举起粗根猛砸地面释放大震地波；L1 议题论点载体 |
| 5 | `squirrel` | 抬杠松鼠 / Contrarian Squirrel | **L2** | 24 | 普通 | 36 | 42 | 3 | 42 | Rust `#E39256/#FFD166` | 保留：高速举木杠砸地，嘴硬抬杠气泡核心载体 |
| 6 | `thorn_beetle` | 硬壳甲虫 / Thorn Beetle | **L2** | 24 | 普通 | 48 | 28 | 4 | 48 | Knight+Sky `#4F81BD/#A9D8EC` | **新增**：背负反光硬甲，常态正面受字弹伤害 `-25%`，暴击/破防/大招可震碎甲壳进入易伤 |
| 7 | `vine_bat` | 回音垂藤蝠 / Echo Bat | **L2** | 24 | 普通 | 26 | 54 | 3 | 44 | Mage `#8E62AE/#C9A2E0` | **新增**：高速 Z 字蛇形振翅靠近，低血高机动，考验范围/追踪武器 |
| 8 | `scarecrow` | 稻草人精英 / Strawman Scarecrow | **L2 精英** | 40 | **精英** | 115 | 24 | 16 | 200 | Straw `#E8C877/#C2973F` | 保留：诡辩稻草人横扫攻击；L2 议题论点载体 |
| 9 | `pollen_wisp` | 诡辩花粉灵 / Pollen Wisp | **L3** | 24 | 普通 | 38 | 34 | 4 | 52 | Glow `#FFD166/#FFF1B8` | **新增**：保持中距离（90–130px）停下蓄力，向英雄吐出慢速发光花粉球（英雄自动走位可闪避） |
| 10 | `chameleon_sophist` | 诡辩变色蜥 / Sophist Chameleon | **L3** | 24 | 普通 | 42 | 48 | 5 | 56 | Teal+Blossom `#9BE0D8/#E07A8E` | **新增**：周期性半隐身（`alpha 0.35`）绕侧接近，显形瞬间吐舌快速直刺 |
| 11 | `hornet_heckler` | 毒舌大胡蜂 / Heckler Hornet | **L3 精英** | 40 | **精英** | 135 | 40 | 20 | 240 | Crimson+Gold `#D9584E/#FFD166` | **新增**：高机动空中精英，带红线短距冲刺连蜇；L3 议题论点载体 |
| 12 | `cloud_crow` | 云雾乌鸦 / Cloud Crow | **L4** | 24 | 普通 | 45 | 56 | 5 | 60 | Sky+Light `#E4F6FA/#5F94B8` | **新增**：L4 专属护卫 & 枭王召唤物，带风刃拖尾斜向高速掠袭 |
| 13 | `owl_king` | 杠精枭王 / Owl King | **L4 Boss** | 80 | **Boss** | 480 | 28 | 80 | 800 | Light+Crimson `#FFF8E7/#D9584E` | 保留并升级：3 阶段言灵护盾 + 追问 + 红线俯冲 + 召唤 `cloud_crow`；无尽模式每 2500 分作为「枭王幻影」降临 |

*(注：共 13 种，其中保留 4 种经典怪 + 新增 9 种特色怪，每层完全独立无重复生态！)*

### 6.2 议题模式各层怪物配比（`src/config/layers.ts`）

- **L1 树根回声洞**：普通怪 `parrot (0.40)`, `mushroom_goblin (0.35)`, `mole_nitpicker (0.25)`；论点精英：`root_golem`
- **L2 树干藤廊**：普通怪 `squirrel (0.40)`, `thorn_beetle (0.32)`, `vine_bat (0.28)`；论点精英：`scarecrow`
- **L3 树冠叶海**：普通怪 `pollen_wisp (0.48)`, `chameleon_sophist (0.52)`；论点精英：`hornet_heckler`
- **L4 云顶决战**：Boss `owl_king` + 伴生/召唤怪 `cloud_crow`

### 6.3 无尽模式按累计分数解锁波次生态表

| 累计分数区间 | 解锁普通怪池 | 可刷精英池 | 特殊首领波 |
| :--- | :--- | :--- | :--- |
| `0 – 1,199` | `parrot`, `mushroom_goblin`, `mole_nitpicker` | `root_golem`（600分后） | — |
| `1,200 – 2,999` | 加入 `squirrel`, `thorn_beetle`, `vine_bat` | `root_golem`, `scarecrow` | `2,500` 分：枭王幻影降临（1 阶段盾） |
| `3,000 – 5,499` | 加入 `pollen_wisp`, `chameleon_sophist` | `scarecrow`, `hornet_heckler` | `5,000` 分：枭王幻影降临（2 阶段盾） |
| `5,500+` | 全普通怪混编 + 加入 `cloud_crow` | 全精英混编 + 双精英波 | 每 `+2,500` 分强化首领降临（3 阶段盾） |

### 6.4 新怪物与英雄立绘双轨资产生产规范

- **零阻塞交付（执行 Agent 必须一步到位）**：
  - 扩展 `scripts/gen-assets.mjs`（或拆出 `scripts/gen-v11-assets.mjs` 并由 `npm run assets` 统一串联执行），使用高精度结构化像素绘制函数，严格使用 61 色调色板与 `#3B2621` 深棕描边，一次性生成：
    1. 9 种新怪物的 `idle0.png` 并复用 `pixelize` 同款像素派生算法自动产出 `idle1 / attack / hurt / flash`（9 × 5 = **45 张 PNG**）；
    2. 3 位英雄的 `160×180` 像素半身立绘（`public/assets/portraits/{acorn_knight,firefly_weaver,feather_ranger}_portrait.png`，**3 张 PNG**），细节包含标志性头盔/兜帽/羽帽、眼神高光、披风飘动与胸甲纹理；
  - 运行 `npm run assets` 确保全部新增资产 **100% 通过 `check-palette.mjs` 0 违规校验**。
- **AI 精修热替换预留**：
  - 同步在 `art/assets.json` 中补齐这 9 种新怪物与 3 张英雄立绘的标准 Prompt 注册项，未来若用户用外部 AI 生图并放入 `art-src/raw/`，执行 `npm run art && npm run assets` 即可无缝热替换，无需改一行游戏代码！

---

## 7. 极致酷炫武器库大扩充（9 把 → 18 把）与专属打击动效

### 7.1 武器设计原则

- 全部 **18 把武器** 由 `scripts/gen-assets.mjs` 高精像素代码绘产出（不再受 16×16 狭小框限制，史诗/传说武器可使用 `24×24` 或 `28×18` 画布以展现浮空符文、双翼弓臂、星环法杖、龙息巨剑等极致造型，锚点按武器自定义，61 色调色板 0 违规）。
- 每把武器拥有**独立 `attackArchetype`（弹道/攻击模式）** + **独立 `vfxStyle`（专属华丽打击动效）** + **独立贴图与武器精炼等级（Lv.1 → ∞）**。
- 局内可在金币商店购买新武器，**立即装备并播放帅气的「换装炫光」特效**；若买到当前已装备武器，则为其 **精炼 +1（`weaponRefine + 1`，伤害额外 +18%，特效半径/粒子数升级）**。

### 7.2 18 把武器完整设定表（`src/config/weapons.ts`）

#### ⚔️ 橡果骑士（Acorn Knight · 近战斩击与剑气系，6 把）

| ID | 武器名称 | 品质 | 商店价 | 画布 | 攻击机制（区别化） | 专属酷炫打击动效（VFX） |
| :--- | :--- | :---: | :-: | :-: | :--- | :--- |
| `knight_acorn_blade` | 橡果符文剑（初始） | 普通 | 0 | 18×12 | 经典正反手扇形剑斩 + 中程月牙剑气 | 翠金月牙斩击波 `slash_arc` + 落叶火花 |
| `knight_amber_greatsword` | 琥珀烈焰巨剑 | 稀有 | 35 | 24×14 | 宽幅 150° 大范围重斩，伤害 `×1.25`，附带强击退 | 炽金宽幅烈焰弧斩 `fx/slash_flame` + 地面灼烧余烬颗粒四溅 |
| `knight_thorn_chainsaw` | 荆棘链锯刃 | 稀有 | 40 | 24×14 | 命中触发 2 段高频撕裂追加伤害，对破防怪额外 `+35%` | 翠绿锯齿交叉裂痕 `fx/slash_thorn` + 荆棘尖刺爆散 + 密集微顿帧 |
| `knight_thunder_claymore` | 雷霆圣树大剑 | 史诗 | 65 | 26×16 | 斩击命中后自动向附近 2–3 只怪跳弹**连锁闪电链** | 青白像素折线闪电 `fx/lightning_arc`（Graphics 像素锯齿链）+ 落雷电环爆闪 |
| `knight_dawn_prismblade` | 破晓星穹双光刃 | 史诗 | 75 | 26×16 | 一击挥出**交叉 X 型双重贯屏光刃**，穿透整条直线敌人 | 双层青金交叉十字光斩 `fx/slash_cross` + 剑气像素残影拖尾 |
| `knight_crimson_dragonblade` | 绯红龙息圣剑 | **传说** | 110 | 28×18 | 暴击/长句挥出**3 道扇形烈焰龙息剑波** + 命中范围爆燃 | 绯红金焰龙息巨斩 `fx/slash_dragon` + 地面熔岩冲击环 + 强震屏金闪 |

#### ✨ 萤火织者（Firefly Weaver · 追踪法术与星爆系，6 把）

| ID | 武器名称 | 品质 | 商店价 | 画布 | 攻击机制（区别化） | 专属酷炫打击动效（VFX） |
| :--- | :--- | :---: | :-: | :-: | :--- | :--- |
| `mage_firefly_lantern` | 萤火灯笼杖（初始） | 普通 | 0 | 18×14 | 曲线追踪萤火球 + 命中十字星爆 | 暖黄萤火球 `orb_firefly` + 十字星爆 `starburst_fx` |
| `mage_frost_grimoire` | 霜晶秘典 | 稀有 | 35 | 20×18 | 浮空书页发射冰晶棱弹，命中炸开冰环使周围怪减速 `40%` 2s | 冰蓝八角霜晶弹 `fx/orb_frost` + 像素霜花冰环裂纹 `fx/burst_frost` |
| `mage_storm_scepter` | 唤雷天穹杖 | 稀有 | 45 | 24×14 | 不发飞行球，直接在目标头顶**0.08s 瞬降天雷柱** + 小范围 AOE | 贯顶像素落雷柱 `fx/pillar_thunder` + 地面焦黑电环扩散 |
| `mage_void_astrolabe` | 虚空星仪轮 | 史诗 | 70 | 22×22 | 发射螺旋双子星轨球，并在弹道间拉出紫色星能电弧切割沿途敌人 | 紫金双螺旋星轨球 `fx/orb_void` + 星穹连线光束 + 紫金星尘爆散 |
| `mage_aurora_prismstaff` | 极光折射权杖 | 史诗 | 80 | 26×16 | 发射极光主光束，命中首目标后**三叉折射分裂**打向周边 3 怪 | 青紫金三色极光射线 + 折射棱镜多边形星爆 `fx/burst_aurora` |
| `mage_genesis_codex` | 圣树创世圣典 | **传说** | 115 | 24×20 | 在密集怪群脚下瞬间展开**巨型金色言灵法阵**，0.2s 后连续引爆 3 颗星陨 | 地面旋转金色符文法阵 `ult_rune_ring` + 连续星陨天降冲击波 `fx/burst_genesis` |

#### 🏹 羽叶游侠（Feather Ranger · 高速穿透与箭雨系，6 把）

| ID | 武器名称 | 品质 | 商店价 | 画布 | 攻击机制（区别化） | 专属酷炫打击动效（VFX） |
| :--- | :--- | :---: | :-: | :-: | :--- | :--- |
| `ranger_leaf_bow` | 古木叶片长弓（初始） | 普通 | 0 | 16×22 | 经典高速穿透羽箭 + 5 层连击金羽重箭 | 翠绿羽箭 `arrow_leaf` + 金羽箭 `arrow_gold` |
| `ranger_gale_crossbow` | 疾风三连弩 | 稀有 | 35 | 22×14 | 每次射击并发 **3 支小扇形疾风短箭**，近中程倾泻压制极强 | 青白风刃短箭 `fx/arrow_gale` + 螺旋风压气旋拖尾 |
| `ranger_pinecone_cannon` | 爆裂松果炮 | 稀有 | 45 | 24×16 | 发射重型燃烧松果弹，命中产生 **54px 半径大爆炸 AOE** + 强击飞 | 滚动巨型松果弹 `fx/proj_pinecone` + 像素多层爆破火球冲击环 `fx/burst_explosion` |
| `ranger_rail_goldbow` | 磁轨金羽狙击弓 | 史诗 | 70 | 22×24 | 瞬现一道细长金色激光瞄准线，随后轰出**全屏瞬时穿透超能金光束** | 贯屏瞬发光束（粗芯 `#FFF8E7` + 亮金描边 `#FFD166`）+ 沿线音爆光环 |
| `ranger_moon_boomerang` | 幻影回旋月刃 | 史诗 | 75 | 20×20 | 掷出高速旋转的双月光刃，穿透一路怪后**弧线飞回英雄造成二次回程打击** | 旋转青金弯月刃 `fx/proj_moonblade` + 残影弧线 + 切割金属火花 |
| `ranger_skyfall_divinebow` | 苍穹箭雨神弓 | **传说** | 115 | 24×26 | 主箭命中后在目标区域上方撕开金色像素光幕，**降下 6 支倾泻光羽箭雨** | 天空金色光裂隙 + 6 支斜落光箭雨 + 落地连环金色光柱爆点 `fx/burst_skyfall` |

### 7.3 武器系统工程架构解耦

- 新增 `src/config/weapons.ts`：定义 `WeaponId`（18 个 ID）、`WeaponDef`（含 `heroId`, `rarity`, `shopPrice`, `textureKey`, `anchor`, `damageMult`, `archetype`, `vfxStyle`, `descriptionZh/En`）。
- `Player.ts`：将原有的 `weaponTier: 1|3|5` 升级为 **`weaponId: WeaponId`**（保留兼容映射，如旧 Lv.1/3/5 映射到初始/进阶武器），支持每把武器独立 `textureKey`、独立 `anchor` 与挥舞/射击动作参数。
- `CombatSystem.ts` & `FxSystem.ts`：按 `weaponDef.archetype` 分发弹道和打击演出（例如 `melee_cleave` / `melee_chain_lightning` / `melee_cross_wave` / `mage_homing_orb` / `mage_thunder_pillar` / `mage_prism_split` / `mage_rune_meteor` / `ranger_pierce_arrow` / `ranger_spread_bolt` / `ranger_aoe_bomb` / `ranger_rail_beam` / `ranger_boomerang` / `ranger_arrow_rain`），确保 18 把武器每把都**手感不同、视觉拉满**！
- **大厅展示 & 调试**：
  - `LobbyView.tsx` 铁匠铺调整为「**营地武器图鉴 & 初始祝福**」，展示该职业的酷炫武器并支持用局外松果币提升初始精通等级（永久基础攻击 +5%/级）与解锁起始武器；
  - `DebugVoiceBar.tsx` 提供「一键切换当前职业全部 6 把武器」按钮，开局 10 秒内即可全数试玩验收！

---

## 8. 教学、HUD、战报、海报与调试栏同步改造

### 8.1 新手教学房（`TutorialDirector.ts`）去藤蔓改造

保持 6 步结构，无缝引入 V1.1 核心玩法：
1. **Step 1（开口即攻击）**：击杀 3 只复读鹦鹉（不变）；
2. **Step 2（长句字弹连射）**：说一句长句射出 ≥5 颗字弹（不变）；
3. **Step 3（语言价值得分）**：替换原「藤蔓充能」→ 演示「你的话越有内容，实时分数飙升越快」，累计达到 `150 分` 过关；
4. **Step 4（按住 Space 推镜蓄力）**：按住 Space 体验 **镜头推近 + 时缓蓄力** 满 1 秒，松开释放镜头疾速推回爆发！
5. **Step 5（关键词破防反驳）**：反驳抬杠松鼠（提到「证据」）（不变）；
6. **Step 6（妙语大招 + 商店初体验）**：按 `1` 释放陨石大招 → 自动弹出教学版金币兑换窗口免费挑选 1 把酷炫新武器体验 → 播放英雄立绘转场完成教学进入大厅！

### 8.2 `BattleHUD.tsx` 布局焕新

- **顶部正中（最醒目视觉焦点）**：
  - 大号像素实时总分板：**`SCORE 004,280`**（滚动数字 + 紧邻其下方的 AI 延迟内容加分飘条 `✦ 深度洞察 +240`）；
  - **无尽模式副条**：`无尽模式 · Wave 4 · 威胁 Lv.5`（含下一次补给商店进度细条）；
  - **议题模式副条**：`⚔ L2 树干藤廊 · 晋级分 1,840 / 3,000 · 论点精英 1/2`（双达标前锁标，达标瞬间金光闪烁）。
- **左上角角色状态条**：
  - 5 颗像素红心 + 精确 HP + **角色无限等级金徽章 `Lv.7`** + 局内金币 `🪙 85` + 击杀数 + **当前装备武器迷你图标与名称**。
- **右侧区域**：彻底删除旧版竖向小树攀登进度条与海拔米数，画面更宽阔透气，聚焦中央肉鸽战斗与动态镜头！

### 8.3 `SummaryView.tsx` & `exportPoster.ts`（1080×1440 纯 Canvas 海报）

- **战报主数据区**：
  - 顶部大字呈现 **`最终总分`**，并清晰拆分：`实时战功分 + 内容评价额外加分（含四维评分条）`；
  - 显示本局在对应榜单（无尽总榜 或 该 Topic 独立榜）的**实时排名**（如 `无尽总榜 #2` / `NEW RECORD #1!`）与可编辑玩家代号；
  - 展示最终角色等级 `Lv.X`、最终手持酷炫武器像素图、最高波次/层数、击杀与破防统计、金句高光卡。
- **纯 Canvas 像素海报同步更新**：将海报主视觉数字从 `海拔 XXm` 升级为 **`最终总分 + 排名徽章 + 评级 + 角色立绘/精灵 + 最终酷炫武器 + 金句`**，保持 `360×480 → 3× 1080×1440` 锐利最近邻导出。

### 8.4 `LobbyView.tsx` 营地大厅升级

- 模式切换明确为：**`⚔ 议题闯关（4 层严苛积分 + 立绘过场）`** 与 **`🔥 无尽生存（单场景冲分）`**；
- 新增 **「🏆 排行榜」标签页/面板**：顶部一键切换 `无尽总榜` 与 6 个 `议题独立榜`，展示 Top 20 排名、玩家代号、英雄/最终武器图标、总分、等级与金句；
- 大厅顶部支持自定义「玩家代号」（持久化到 `useMetaStore`）；
- `useMetaStore.settings.showDebugBar` 默认值建议调整为 **`false`**（按 `Shift+D` 或设置弹窗可随时一键开启），让线上普通玩家看到干净纯粹的像素游戏画面。

---

## 9. 改动影响面全量拆解清单

### 9.1 ✅ 保持不动的核心模块（零改动）
- 语音管线：`public/worklets/vad-processor.js`、`src/voice/*`、`src/app/api/stt/route.ts`
- 基础密度与关键词算法：`src/combat-math/{density,fillers,keywordMatch,localWow}.ts`
- 核心渲染/音频/字体基础设施：`src/game/core/{palette,Viewport,PixelGlyphCache,BgmPlayer,events}.ts`、`src/components/{ErrorBoundary,MicPermissionGuide}.tsx`
- AI 基础代理与限流：`src/ai/{AIProvider,rateLimit}.ts`、`src/app/api/topic-prep/route.ts`

### 9.2 🗑️ 删除 / 下线的模块
- `src/game/entities/Vine.ts`
- `src/game/systems/VineSystem.ts`
- `src/game/map/ClimbCutscene.ts`
- `src/config/upgrades.ts` 中的 `vine_affinity` 词条
- `src/components/UpgradePicker.tsx`（被 `ShopModal.tsx` 替代）

### 9.3 🆕 新增文件清单
| 路径 | 职责 |
| :--- | :--- |
| `src/config/weapons.ts` | 18 把酷炫武器定义、品质、价格、弹道原型与特效映射 |
| `src/config/progression.ts` | 角色无限等级公式、无尽分数难度缩放公式、议题四层严格门槛配置 |
| `src/combat-math/contentValue.ts` | 离线无 Key 内容价值多维评估器（密度/深度/原创/相关性 0–100） |
| `src/game/systems/ScoreSystem.ts` | 实时加权计分（战斗分 + 语言密度分 + AI 延迟入账分 + 飘字事件） |
| `src/game/systems/ShopSystem.ts` | 金币兑换商店货架生成、刷新、购买、磨砺升级、语音选品匹配 |
| `src/game/systems/CameraSystem.ts` | 动态电影镜头系统（开战推镜、Space 蓄力推近/释放推回、高光推镜、边界夹紧、`worldToScreen`） |
| `src/components/ShopModal.tsx` | 极简肉鸽金币兑换商店 UI（含 LEVEL UP 升级展示 + 4 槽位 + 刷新 + 磨砺升级） |
| `src/components/PortraitTransitionOverlay.tsx` | 议题模式英雄像素立绘切层转场演出覆层 |
| `src/components/LeaderboardPanel.tsx` | 无尽总榜 + 每个 Topic 独立排行榜面板组件 |
| `src/server/leaderboardRepo.ts` | `LeaderboardRepository` 抽象层（Postgres 适配 + 无 `DATABASE_URL` 本地降级 + `claimGuestEntries` V1.2 预留） |
| `src/app/api/leaderboard/route.ts` | 排行榜 REST API（GET/POST + Zod 校验 + 限流，调用 `leaderboardRepo`） |
| `db/schema.sql` | Postgres 排行榜建表脚本与索引（含 `guest_id` / `user_id NULLABLE` 及 V1.2 登录/付费扩展位） |
| `scripts/gen-v11-assets.mjs` | V1.1 批量代码生成资产：18 把高精武器 + 15+ 新武器打击特效 + 9 种新怪物(×5帧) + 3 张英雄半身像素立绘 |
| 单测文件（4 个） | `src/game/systems/__tests__/{scoreSystem,cameraSystem,shopSystem}.test.ts`、`src/combat-math/__tests__/contentValue.test.ts` |

### 9.4 🔧 需要修改的既有文件清单
| 文件 | 核心改造内容 |
| :--- | :--- |
| `src/game/core/types.ts` & `constants.ts` | 更新 `GameMode`、`RunPhase`、`MonsterId`（13 种）、`WeaponId`（18 把）、`EngineSnapshot`（分数/延迟加分事件/商店快照/英雄等级/武器/立绘转场）、`RunResultPayload`、`LeaderboardEntry` |
| `src/game/core/AssetLoader.ts` | 注册所有 V1.1 新增贴图 Key（18 武器、新打击特效、9 新怪×5 帧、3 立绘） |
| `src/game/core/AudioSynth.ts` | 新增 `playScoreBonusChime`、`playShopOpen`、`playShopBuy`、`playLevelUp`、`playStageClearFanfare`、`playLightningZap`、`playCannonBoom`、`playLaserRail`、`playZoomWhoosh` |
| `src/game/map/LayerStage.ts` | 拆分 `worldRoot` 与 `screenRoot`；移除右侧 `Vine` 挂载；暴露相机变换应用点 |
| `src/game/systems/LightingSystem.ts` | 拆分为 `worldContainer`（挂 `worldRoot`）与 `screenContainer`（挂 `screenRoot`），适配动态缩放 |
| `src/game/systems/BubbleLayer.ts` | 通过 `camera.worldToScreen()` 同步气泡坐标，确保缩放下气泡清晰且不裁边 |
| `src/config/monsters.ts` & `src/game/entities/Monster.ts` | 扩展至 13 种怪物，新增孢子波、钻地突进、硬壳减伤、Z 字飞行、远程花粉弹、半隐身突刺、冲刺连蜇、云鸦掠袭等 AI 行为；支持 `dmgMult / speedMult` 动态缩放 |
| `src/config/layers.ts` & `src/config/run.ts` | 清理 `vineAnchor`；配置 L1–L4 差异化怪物权重与论点精英种属；无尽单场景配置 |
| `src/game/systems/SpawnSystem.ts` | 接入无尽分数阶梯解锁波次、周期性首领波；议题模式按层刷专属生态怪与专属精英 |
| `src/game/entities/Player.ts` | 接入 `weaponId`（18 把独立贴图/锚点）、`heroLevel` 无限等级属性提升 |
| `src/game/systems/CombatSystem.ts` & `FxSystem.ts` | 接入 `ScoreSystem`、18 把武器 `archetype` 弹道分发与全部专属华丽打击动效、怪物远程花粉弹碰撞检测、移除藤蔓充能调用 |
| `src/game/systems/RunDirector.ts` | 重写为 V1.1 状态机（去藤蔓/爬藤，新增 `RUN_INTRO / STAGE_CLEAR / PORTRAIT_TRANSITION / SHOP_OPEN`） |
| `src/game/systems/UpgradeSystem.ts` & `src/config/upgrades.ts` | 删除 `vine_affinity`，默认解锁 `breathless_chant` 蓄力，与 `ShopSystem` 协同提供 Buff 叠加 |
| `src/game/systems/TutorialDirector.ts` | 6 步去藤蔓改造（改为得分 + 推镜蓄力 + 教学商店买武器） |
| `src/game/core/GameEngine.ts` | 串联 `ScoreSystem`、`CameraSystem`、`ShopSystem`、立绘转场、`HeroLevel`、18 武器切换与 AI 延迟内容加分入账 |
| `src/ai/{schemas,prompts}.ts` & `src/app/api/{analyze,summary}/route.ts` | `/api/analyze` 扩展 `contentEval` 内容价值打分；`/api/summary` 扩展 `contentValuationScore`、`dimensions`、`settlementBonusPoints` 局后评价额外加分 |
| `src/store/{useGameStore,useMetaStore}.ts` | `useMetaStore` 升级存储 schema（兼容迁移 v1 数据），新增 `guestId`、`playerName`、`leaderboards`（无尽总榜 + 分 Topic 榜）、`cameraMotion`、局外初始精通与 `showDebugBar` 默认配置 |
| `src/components/{BattleHUD,BattleCanvas,LobbyView,SummaryView,RunSetupModal,SettingsModal,DebugVoiceBar,GameShell}.tsx` | 接入分数面板+延迟飞分、严格晋级条、商店弹窗、立绘转场覆层、排行榜面板、镜头强度设置、新版调试栏 |
| `src/utils/exportPoster.ts` | 海报全面适配总分、排名、评级、角色等级与最终酷炫武器 |
| `package.json` & `art/assets.json` | `npm run assets` 串联 `gen-v11-assets.mjs` + `check-palette.mjs`；`art/assets.json` 登记新怪与立绘 Prompt |

---

## 10. 分阶段实施路线图（供执行 Agent 严格按序推进）

> **执行纪律**：每完成 1 个阶段必须跑通 `npm run assets && npm run typecheck && npm run lint && npm run test`，并同步更新 `doc/execution/LEDGER.md`（追加 `CR-017` 及 V1.1 进度表）。

### 阶段 V1.1-P1：美术资产扩展与色板验收
- 实现 `scripts/gen-v11-assets.mjs` 并接入 `package.json` 的 `assets` 脚本：
  - 生成 18 把酷炫武器 PNG + 15+ 张新武器打击特效 PNG；
  - 生成 9 种新怪物（×5 帧 = 45 张 PNG）；
  - 生成 3 张 `160×180` 英雄像素半身立绘 PNG；
- 更新 `art/assets.json` 预留 AI 精修 Prompt；更新 `AssetLoader.ts` 全量注册；
- **验收**：`npm run assets`（`check-palette.mjs` **0 违规**），可在 `/dev/style` 预览全部 18 把武器、13 种怪物与 3 张立绘。

### 阶段 V1.1-P2：双模式关卡去藤蔓重构 + 实时计分 + AI 内容价值加分
- 清理 `Vine` / `VineSystem` / `ClimbCutscene` / `vine_affinity`；
- 实现 `src/config/progression.ts`、`src/combat-math/contentValue.ts`、`src/game/systems/ScoreSystem.ts`；
- 升级 `/api/analyze`（`contentEval` 实时内容价值分）与 `/api/summary`（局后评价额外加分）；
- 重写 `RunDirector.ts` 状态机（无尽单场景分数波次 + 议题四层严格分数晋级 + `PORTRAIT_TRANSITION`）；
- 实现 `PortraitTransitionOverlay.tsx` 英雄立绘切层动画；
- **验收**：新增 `scoreSystem.test.ts`、`contentValue.test.ts`，更新 `runDirector.test.ts` 全绿；无 API Key 下实时分、延迟内容加分飘字、议题达标立绘切层全通。

### 阶段 V1.1-P3：极简金币兑换商店 + 角色无限等级 + 怪物图鉴 13 种生态实装
- 实现 `ShopSystem.ts` 与 `ShopModal.tsx`（含每次打开自动 `LEVEL UP!` + 4 槽位货架 + 刷新 + 花金币追加升级 + 语音/键盘直选）；
- 实现 9 种新怪物的专属 AI 行为与攻击特效（`Monster.ts`、`SpawnSystem.ts`、`layers.ts`）；
- 接通角色无限等级属性成长与无尽/议题怪物同步缩放；
- **验收**：新增 `shopSystem.test.ts` 全绿；实测角色可突破 Lv.10+ 无上限成长、无尽单场景按分数逐步刷出全图鉴新怪、议题 L1–L4 每层怪物完全不同。

### 阶段 V1.1-P4：18 把酷炫武器实装与专属华丽打击动效
- 实现 `src/config/weapons.ts`，升级 `Player.ts` 支持 18 把武器渲染与动态换装；
- 升级 `CombatSystem.ts` 与 `FxSystem.ts` 实现全部 12+ 种武器攻击原型与专属打击动效（闪电链、双十字斩、龙息、天雷柱、冰环、极光三叉折射、符文星陨、三连弩、松果爆破炮、贯屏磁轨金光束、回旋月刃、苍穹箭雨）；
- 更新 `AudioSynth.ts` 补齐新武器专属 8-bit 打击音效；
- **验收**：通过 `DebugVoiceBar` 一键轮切 18 把武器实测，每把武器弹道形态、击中特效、音效清晰独特，30 怪满屏帧率仍保持流畅（≥60 FPS）。

### 阶段 V1.1-P5：动态电影镜头系统（`CameraSystem`）
- 改造 `LayerStage.ts`（`worldRoot` / `screenRoot` 分离）、`LightingSystem.ts`、`BubbleLayer.ts`；
- 实现 `CameraSystem.ts`：
  - 开战角色特写推近 → 推回；
  - 战斗高光（Wow / 破盾 / 首领 / 里程碑）适时推近 → 推回（带冷却）；
  - **按住 Space 蓄力平滑推近，松开释放弹性疾速推回**；
- 在 `SettingsModal.tsx` 加入镜头强度无障碍开关；
- **验收**：新增 `cameraSystem.test.ts`（边界夹紧、坐标投影、优先级切换全绿）；浏览器实测全过程零黑边、气泡文字 1:1 清晰不糊、Space 蓄力推拉手感丝滑。

### 阶段 V1.1-P6：双层排行榜（Postgres-ready）、大厅/战报/海报/教学同步升级与终检上线
- 实现 `LeaderboardPanel.tsx`、`src/server/leaderboardRepo.ts`、`/api/leaderboard`、`db/schema.sql` 及 `useMetaStore.ts` v2 兼容迁移（含 `guestId` 持久化）；
- 更新 `BattleHUD.tsx`、`LobbyView.tsx`、`SummaryView.tsx`、`exportPoster.ts`、`TutorialDirector.ts`、`DebugVoiceBar.tsx`；
- 端到端回归测试（无尽冲分入总榜 + 议题闯关立绘切层入独立榜 + 结算内容加分 + 海报导出 + 新手教学 6 步）；
- **终检命令**：
  ```bash
  npm run assets && npm run typecheck && npm run lint && npm run test && npx next build --webpack
  ```
- 回写 `doc/execution/LEDGER.md`（记录 `CR-017` 及 V1.1 完整台账），全部通过后可推送上线 `https://voxspire.vercel.app`。
