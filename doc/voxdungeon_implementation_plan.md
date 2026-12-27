# 《言灵地牢（VoxDungeon）》V1.0 五阶段完整实施文档

> **文档定位**：本文档面向**实施 Agent（Coding Agent）**，可直接按阶段逐项落地执行。
> **关联需求**：原始需求见 [voxdungeon_v1_0_prd.md](./voxdungeon_v1_0_prd.md)。凡本文档与原 PRD 有冲突处，**一律以本文档为准**（详见第 1 节「最终拍板变更表」）。

---

## 1. 最终拍板变更表（相对原 PRD 的关键调整）

| 模块 | 原 PRD 写法 | **最终拍板方案（以本节为准）** | 原因 |
| :--- | :--- | :--- | :--- |
| **语音识别（STT）** | 浏览器原生 `Web Speech API` 为主 | **默认主用 `前端 VAD + /api/stt`（SiliconFlow `FunAudioLLM/SenseVoiceSmall`）**；预留 `MockTextVoiceProvider`（文本模拟输入）与可选 `WebSpeechProvider` | 同时兼容中国大陆与海外网络；全浏览器（含 Safari/Firefox）通吃；无需自建 WebSocket 服务器；免费/极低成本 |
| **异步 AI 大模型** | `Gemini 2.5 Flash / GPT-4o-mini` | **默认接 SiliconFlow OpenAI 兼容接口**（便宜的中国开源模型，如 `Qwen/Qwen2.5-7B-Instruct` / `Qwen/Qwen2.5-14B-Instruct` / `deepseek-ai/DeepSeek-V3`），抽象 `AIProvider` 支持环境变量与 BYOK 切换 | 一个 API Key 同时搞定 STT + LLM；小范围测试成本极低；国内外均稳通 |
| **凝神时缓（Space）** | 按住时缓，说话仍照常出伤回充 | **两态设计**：① **基础态**：按住 `Space` 进入 20% 慢动作并**暂停接受语音施法**（仅思考看题），松开恢复；② **进阶态（获得「屏息咏唱」Buff 后）**：按住 `Space` 说话进入蓄力槽，**松开瞬间**按整段内容密度轰出超强蓄力攻击 | 思考与爆发层次更强，且天然契合 VAD 分段录音管线 |
| **Topic Boss 护盾** | 语音反驳击破护盾 | **双通道破盾**：① 普通语音伤害按比例磨盾；② AI 判定切题反驳 / 触发 Wow Point 时**直接秒破当前护盾并眩晕 Boss 2.5s** | 防止 API 超时/无 Key 导致 Boss 战卡死 |
| **美术资产管线** | AI 直接生成 18 张透明底像素图 | **禁止 AI 直出假像素图上屏**。采用「固定 24 色温暖调色板 + `640×360` 整数倍缩放 + 场景/UI/弹道纯代码矩阵生成 + 角色/武器/怪物优先 CC0 像素包重着色（前期先用代码精绘矩阵占位）」 | 彻底杜绝 Mixels、模糊抗锯齿、假透明底与廉价 AI 塑料味 |
| **多语言范围** | 中 / 英 / 日 | **架构配置化**（`src/locales/` + `languageScale` + `maxBubbleUnits`）；V1.0 首发精打磨 **`zh-CN` + `en-US`**，`ja-JP` 预留配置开关可低成本开启；西班牙语等欧美小语种延后至 V1.1 | 避免内容翻译、字体缺字、气泡爆框和压缩率校准拖慢 V1 首发 |
| **战报海报导出** | `html2canvas` | **原生 Canvas 2D 模板绘制 `1080×1440` PNG 并导出** | 像素字体与精灵 100% 锐利，无跨域与缩放模糊问题 |
| **大招卡自动释放** | 未指定默认值 | 默认**关闭**（`1/2/3` 或点击释放，卡槽满 3 张时自动释放最老 1 张）；开启自动释放时延迟 **1.2s** 展示 `quoteSnippet` 后再施放 | 保证玩家看清触发奖励的原话，避免归因断层 |

---

## 2. 技术栈、依赖与环境变量

### 2.1 技术栈清单
* **框架**：Next.js 15+（App Router）+ React 19 + TypeScript（`strict: true`）
* **渲染**：PixiJS v8（`pixi.js`）
* **状态管理**：Zustand（`zustand`）
* **样式**：Tailwind CSS v4
* **核心工具库**：
  * `lz-string`（同步 0ms 压缩率计算）
  * `zod`（API 请求/响应严格校验）
  * `pngjs`（仅 `devDependencies`，供本地脚本将像素矩阵生成真 PNG）
* **严禁引入**：不要用 `lucide-react` / 矢量 SVG 图标混进游戏内像素 HUD，所有游戏图标统一用真像素 PNG。

### 2.2 环境变量（`.env.example`）
```env
# === SiliconFlow 一站式低成本开源模型（STT + LLM 共用） ===
SILICONFLOW_API_KEY=
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1

# 语音识别模型（默认免费/超低成本，支持中/英/日/韩/粤）
STT_MODEL=FunAudioLLM/SenseVoiceSmall

# 异步 AI 大脑模型（OpenAI 兼容，按需切换）
# 推荐：Qwen/Qwen2.5-7B-Instruct（最便宜最快）或 Qwen/Qwen2.5-14B-Instruct / deepseek-ai/DeepSeek-V3
LLM_MODEL=Qwen/Qwen2.5-7B-Instruct

# === 运行时策略 ===
NEXT_PUBLIC_DEFAULT_LOCALE=zh-CN
# 是否默认展示可折叠的「文本模拟语音输入」调试面板（生产可设为 false，仍支持快捷键 Shift+D 呼出）
NEXT_PUBLIC_ENABLE_DEBUG_INPUT=true
# 预留日文选项开关（true 时大厅语言列表展示 日本語）
NEXT_PUBLIC_ENABLE_JA=false

# === 成本风控 ===
RATE_LIMIT_PER_MIN=20
DAILY_AI_BUDGET_CALLS=1000
```

> **强约束**：即使 `SILICONFLOW_API_KEY` 为空，整个游戏也必须能**零报错启动、进入战斗、用文本模拟输入打完无尽和 Topic 4 波、结算并下载海报**（自动走本地兜底逻辑）。

---

## 3. 架构原则与完整目录结构

### 3.1 解耦红线
1. **游戏循环在 `src/game/`（纯 TypeScript，严禁依赖 React Hook）**。
2. **高频数据严禁进入 Zustand**：怪物坐标、子弹位置、粒子数组、每帧动画仅存在于 `GameEngine` 内存中。Zustand 只接收低频 UI 快照（HP、金币、波次、时缓能量、蓄力状态、字幕、手牌、Wow Point 提示、游戏阶段），节流频率 ≤ 15Hz 或事件驱动更新。
3. **单一时间基准**：所有游戏内移动、攻击冷却、动画、粒子、波次计时器都必须乘以 `effectiveDt = rawDt * timeScale`（Hit-Stop 期间仅暂停实体逻辑，保留震屏衰减与 UI）。

### 3.2 目录结构
```text
/
├── scripts/
│   ├── gen-assets.mjs            # 程序化生成真像素 PNG（地砖/墙壁/火把/图标/初版精灵）
│   ├── recolor-sprite.mjs        # 可选：将外部 CC0 像素精灵重着色吸附到统一 24 色暖色调色板
│   └── test-density.mjs          # 校验中/英/日测试语料的信息密度与暴击阈值脚本
├── public/
│   ├── assets/
│   │   ├── tiles/                # floor_0.png, floor_1.png, floor_2.png, wall_top.png, wall_front.png, torch.png
│   │   ├── sprites/              # hero_knight.png, hero_mage.png, hero_ranger.png, wp_sword.png, wp_staff.png, wp_bow.png
│   │   ├── monsters/             # m_slime.png, m_goblin.png, m_scarecrow.png, m_boss.png
│   │   └── ui/                   # heart.png, heart_empty.png, coin.png, mic.png, card_meteor.png, card_freeze.png, card_storm.png, card_charge.png
│   └── fonts/                    # FusionPixel-12px（可选本地化放置，配 CDN/系统回退）
├── src/
│   ├── app/
│   │   ├── layout.tsx            # 全局像素字体、关闭抗锯齿样式
│   │   ├── page.tsx              # 阶段路由容器：lobby | playing | summary
│   │   └── api/
│   │       ├── stt/route.ts      # POST multipart 音频 → SiliconFlow SenseVoiceSmall
│   │       ├── analyze/route.ts  # POST 最近发言 → Wow Point + 抬杠气泡（Zod 校验 + 兜底）
│   │       ├── topic-prep/route.ts # POST Topic → 精英反方论点 & Boss 三阶段台词
│   │       └── summary/route.ts  # POST 全场发言与战绩 → S/A/B/C 综合评级 + 短评
│   ├── game/
│   │   ├── core/
│   │   │   ├── types.ts          # 实体/事件/Snapshot 类型定义
│   │   │   ├── constants.ts      # 画布 640×360、调色板 Hex、物理与战斗常量
│   │   │   ├── AssetLoader.ts    # PixiJS Texture 加载（强制 nearest）
│   │   │   ├── AudioSynth.ts     # Web Audio API 8-bit 合成音效 + LowPass 时缓滤波
│   │   │   └── GameEngine.ts     # 主循环、timeScale、Hit-Stop、状态机、对外 API
│   │   ├── map/
│   │   │   └── DungeonRoom.ts    # 16×16 整数瓦片地图、四面墙、火把暖光晕、琥珀浮尘
│   │   ├── entities/
│   │   │   ├── Player.ts         # 玩家实体、脚底阴影、旋转武器、Lv1-5 光效、蓄力光环
│   │   │   ├── Monster.ts        # 4 种怪、精英、Boss 护盾与受击闪白
│   │   │   ├── Projectile.ts     # 阔剑弧光、追踪奥术星弹、穿透羽箭、蓄力巨波
│   │   │   └── Coin.ts           # 金币掉落与磁铁吸附
│   │   └── systems/
│   │       ├── AutoMoveSystem.ts # 自动轻量风筝走位 + 边界推力 + 无敌帧
│   │       ├── CombatSystem.ts   # 索敌、伤害结算、暴击、连击被动、蓄力爆射
│   │       ├── WaveSystem.ts     # 无尽 45s 递增 / Topic 4 波 + Boss 阶段护盾
│   │       ├── FxSystem.ts       # 像素方块粒子池、伤害飘字、陨石/冰冻/风暴/震屏/暗角
│   │       └── BubbleLayer.ts    # 怪物头顶高对比像素气泡（世界坐标跟随 + 防重叠）
│   ├── voice/
│   │   ├── types.ts              # VoiceProvider / UtteranceEvent / VoiceStatus
│   │   ├── wavEncoder.ts         # AudioBuffer/Float32 PCM → 16kHz 单声道 16-bit WAV
│   │   ├── VadRestSttProvider.ts # 主力：本地 VAD 能量检测 + 切片 POST /api/stt
│   │   ├── MockTextVoiceProvider.ts # 调试：文本输入模拟说话与蓄力
│   │   ├── WebSpeechProvider.ts  # 可选：浏览器原生 STT 适配器（默认不激活）
│   │   └── MicMeter.ts           # 大厅实时音量格（AnalyserNode）
│   ├── combat-math/
│   │   └── density.ts            # 清洗文本 + lz-string 同步密度 I + 语言系数 + 暴击/蓄力伤害
│   ├── ai/
│   │   ├── AIProvider.ts         # OpenAI 兼容客户端（支持服务端 Key 与 BYOK Header）
│   │   ├── schemas.ts            # Zod Schema
│   │   ├── prompts.ts            # 多语言 System/User Prompts
│   │   ├── fallbacks.ts          # 无 Key/超时/限流兜底库 & 6 个 Topic 预设反方论点
│   │   └── rateLimit.ts          # IP 频率限制 + 单日全局熔断计数
│   ├── config/
│   │   ├── characters.ts         # 3 角色 + 武器 Lv1-5 曲线
│   │   ├── monsters.ts           # 4 怪物基础数值
│   │   ├── cards.ts              # Buff/Debuff（含屏息咏唱蓄力）+ 3 张大招卡
│   │   └── topics.ts             # 6 个精选议题 ID 与多语言元信息
│   ├── locales/
│   │   ├── types.ts              # LocaleConfig（含 languageScale / critThreshold / maxBubbleUnits）
│   │   ├── zh-CN.ts
│   │   ├── en-US.ts
│   │   └── ja-JP.ts              # 预留，受 NEXT_PUBLIC_ENABLE_JA 控制
│   ├── store/
│   │   ├── useGameStore.ts       # 运行时低频 UI 状态
│   │   └── useMetaStore.ts       # localStorage 持久化（金币/武器等级/历史战报/BYOK/设置）
│   ├── utils/
│   │   └── exportPoster.ts       # 原生 Canvas 2D 绘制 1080×1440 战报海报 PNG
│   └── components/
│       ├── LobbyView.tsx         # 营火选人 + 铁匠铺 + 模式/语言 + 麦克风测试条
│       ├── BattleHUD.tsx         # 左上状态 + 底部羊皮纸字幕 + 时缓/蓄力条 + 右下卡槽
│       ├── DebugVoiceBar.tsx     # 可折叠文本模拟语音条（国内无麦/自动化测试用）
│       ├── SummaryView.tsx       # 局后金句战报页 + 下载海报
│       └── SettingsModal.tsx     # BYOK API Key / 自动释放 / STT 模式切换
```

---

## 4. 核心子系统技术规格

### 4.1 美术与渲染管线规格（防廉价 AI 味）

#### A. 硬性渲染参数
* 内部逻辑分辨率：**`640 × 360`**（16:9，正好容纳 `40 × 22.5` 块 `16×16` 地砖）。
* 外层自适应：以最大整数倍或等比 `object-contain` 缩放铺满视口（`1280×720` 下严格 2×，`1920×1080` 下严格 3×）。
* PixiJS v8 初始化：
  ```ts
  import { Application, TextureStyle } from 'pixi.js';
  TextureStyle.defaultOptions.scaleMode = 'nearest';
  // app.init({ width: 640, height: 360, antialias: false, roundPixels: true, backgroundColor: 0x33241f })
  ```
* CSS 全局强制：`canvas { image-rendering: pixelated; image-rendering: crisp-edges; }`。

#### B. 统一 24 色温暖手绘调色板（`《元气骑士》骨架 × 《星露谷》色调`）
> **红线**：全项目禁止使用纯黑 `#000000` 和高饱和荧光霓虹色。

| 用途 | 名称 | Hex |
| :--- | :--- | :--- |
| 通用深描边 / 阴影基底 | Warm Umber | `#3B2621` |
| 地牢外框背景 | Deep Hearth | `#2B1D19` |
| 石砖（暗/中/亮/裂纹） | Tile 1–4 | `#5E5046` / `#6F5E51` / `#837162` / `#9A8776` |
| 青苔点缀（暗/亮） | Moss 1–2 | `#536B3D` / `#789451` |
| 墙体木梁与砖墙（暗/中/亮） | Wall 1–3 | `#4A352A` / `#63483A` / `#7D5D49` |
| 火把与琥珀光（芯/橙/暖晕） | Ember 1–3 | `#FFE28A` / `#F59B42` / `#D96236` |
| 羊皮纸 UI 底色（亮/暗/边线） | Parchment 1–3 | `#F4E6CC` / `#DFC9A4` / `#7A5638` |
| 英雄强调色（骑士蓝/法师紫/游侠绿） | Hero Accents | `#4F81BD` / `#9B6DB8` / `#5FA36C` |
| 怪物色（史莱姆青/哥布林草/稻草黄/骷髅骨） | Monster Bases | `#5BC0BE` / `#7FA650` / `#C99E4E` / `#E6DCC8` |
| 凝神时缓冷蓝 / 蓄力金光 | Focus / Charge | `#4A6B8A` / `#FFD166` |
| 血红 / 受击纯暖白 | Heart / Flash | `#D94E4E` / `#FFF8E7` |

#### C. 静态像素资产清单（共 20 张真 PNG，全部由 `scripts/gen-assets.mjs` 首发生成）
| 分类 | 文件名 | 尺寸 | 锚点（pivot） | 说明 |
| :--- | :--- | :---: | :---: | :--- |
| 地砖/墙 | `floor_0.png`, `floor_1.png`, `floor_2.png` | 16×16 | (0,0) | 普通砖、裂纹砖、青苔砖，必须无缝平铺 |
| 地砖/墙 | `wall_top.png`, `wall_front.png`, `torch.png` | 16×16 | (0,0) | 墙顶、砖立面、火把架 |
| 角色 | `hero_knight.png`, `hero_mage.png`, `hero_ranger.png` | 32×32 | (0.5, 0.92) | Q 版二头身，3/4 正面微侧，`#3B2621` 描边 |
| 武器 | `wp_sword.png`, `wp_staff.png`, `wp_bow.png` | 24×12 | (0.2, 0.5) | 朝右绘制，游戏内旋转指向最近敌人 |
| 怪物 | `m_slime.png`, `m_goblin.png` | 32×32 | (0.5, 0.92) | 史莱姆、抬杠哥布林 |
| 怪物 | `m_scarecrow.png` | 48×48 | (0.5, 0.94) | 精英稻草人傀儡 |
| 怪物 | `m_boss.png` | 64×64 | (0.5, 0.94) | 大杠精领主（披风+皇冠） |
| UI 徽章 | `heart.png`, `heart_empty.png`, `coin.png`, `mic.png` | 16×16 | (0.5, 0.5) | HUD 与掉落物 |
| 大招图标 | `card_meteor.png`, `card_freeze.png`, `card_storm.png`, `card_charge.png` | 24×24 | (0.5, 0.5) | 陨石 / 冰晶 / 风暴 / 屏息咏唱 |

> **后续美化通道**：同时提供 `scripts/recolor-sprite.mjs`，未来用户从 itch.io / Kenney 导入 CC0 像素包时，只需执行脚本即可自动把外部精灵吸附到上述 24 色调色板并统一描边，无需改任何游戏代码。

#### D. 环境氛围与程序化动效参数
* **接地阴影**：所有角色/怪物脚底挂一个半透明椭圆（`color: #3B2621, alpha: 0.35`）。
* **火把暖光**：房间四角（及左右中墙共 6 盏）挂载像素火把 + 2–3 帧程序化火苗方块 + 半径 `72px` 的径向暖橙渐变光晕（`alpha: 0.14 + sin(t*7)*0.03`, `blendMode: 'add'`）。
* **琥珀浮尘**：16 颗 `1×1` / `2×2` 暖黄像素粒子缓慢向上漂浮循环。
* **待机/移动（Squash & Stretch）**：移动时 `scaleY = 1 + sin(t*14)*0.08`, `scaleX = 1 - sin(t*14)*0.06`, `rotation = sin(t*7)*0.08`。
* **受击三件套**：纯暖白 Tint 闪 `80ms` + 沿受击向量击退 `10px`（阻尼衰减）+ 喷射 `4–6` 颗对应主色 `2×2` 像素方块。
* **高密度暴击**：`Hit-Stop = 40ms` + 镜头衰减震屏 `3–6px`（180ms）+ 金色 `#FFD166` 放大飘字（`scale 1.35` 弹跳）。
* **武器 Lv.1–5 视觉进化**（无需多画图）：Lv.1–2 原图；Lv.3–4 叠加暖金描边微光 + 弹道放大 `1.2×`；Lv.5 发射时附带 `2` 颗星辰像素拖尾 + 弹道放大 `1.35×`。
* **像素字体**：优先加载 `Fusion Pixel 12px`（缝合像素体，原生覆盖中/英/日），配置 `font-display: swap` 与等宽像素回退；数字 HUD 严格整数对齐。

---

### 4.2 语音管线规格（`VAD + /api/stt` 国内外全通）

#### A. 统一接口（`src/voice/types.ts`）
```ts
export type VoiceState = 'idle' | 'listening' | 'speaking' | 'paused_focus' | 'charging' | 'transcribing' | 'error';

export interface UtteranceResult {
  id: string;
  text: string;
  durationMs: number;
  isCharged: boolean;     // 是否来自「屏息咏唱」松开后的蓄力整段
  source: 'stt' | 'mock' | 'webspeech';
}

export interface VoiceProvider {
  start(locale: LocaleCode): Promise<void>;
  stop(): void;
  setMode(mode: 'active' | 'paused_focus' | 'charging'): void;
  /** 在 charging → active 切换时，立即将当前已收集音频送去识别并回调 isCharged=true */
  flushCharge(): Promise<void>;
  getLevel(): number; // 0~1 实时音量
}
```

#### B. `VadRestSttProvider` 核心参数
* 采集：`getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })` + `AudioContext` + `ScriptProcessorNode`（或 `AudioWorkletNode`）采集单声道 `Float32Array` 并降采样为 **16kHz**。
* **本地 VAD（0ms 实时反馈）**：
  * 前 400ms 采样环境底噪均方根 `noiseFloor`；
  * 判定开口阈值：`rms > max(0.018, noiseFloor * 2.6)`；
  * 一旦开口，立即通知 `GameEngine` 点亮角色脚下“言灵蓄力光环” + 更新 HUD 声波条；
  * **普通模式（`active`）切片条件**：连续静音 `>= 450ms` **或** 单段时长 `>= 5000ms`；丢弃时长 `< 300ms` 的短噪声（咳嗽/键盘声）；
  * **思考暂停模式（`paused_focus`）**：丢弃输入音频，不发送 `/api/stt` 请求，UI 显示「思考中 · 暂停施法」；
  * **蓄力模式（`charging`）**：持续往 `chargePcmBuffer` 追加音频（上限 `12s` 保护），不切片不发送；松开 `Space` 调用 `flushCharge()` 一次性封装 WAV 发往 `/api/stt` 并标记 `isCharged = true`。
* **编码与上传**：使用 `wavEncoder.ts` 在前端直接打包为 `16kHz 16-bit mono WAV`（5 秒音频仅 ~160KB，兼容性远优于跨浏览器 WebM），`POST /api/stt`（`FormData` 字段：`audio`、`locale`）。
* **串行与容错**：维护并发上限 `2`、超时 `5000ms`；识别失败时仅在 HUD 右下角轻提示，绝不中断游戏。

#### C. `/api/stt` 服务端规格
* 读取请求 `FormData` 中的 `audio`（限流与体积校验：≤ 2MB）与 `locale`。
* 若支持 BYOK：允许从请求头 `x-ai-api-key`、`x-ai-base-url` 读取（不落盘、不打印日志）。
* 调用 `${baseUrl}/audio/transcriptions`（`Authorization: Bearer ${key}`，`model: STT_MODEL`，`file: audio.wav`）。
* **关键清洗（必做！）**：`FunAudioLLM/SenseVoiceSmall` 返回文本常含控制标签（如 `<|zh|><|NEUTRAL|><|Speech|><|withitn|>今天吃了甜豆花`），服务端与前端都要用正则彻底剥离：
  ```ts
  export function stripSenseVoiceTags(raw: string): string {
    return raw.replace(/<\|[^|]*\|>/g, '').trim();
  }
  ```
* 无 Key 或上游报错时返回 `{ ok: false, error: 'STT_UNAVAILABLE' }`（HTTP 200 或 503），前端提示可展开文本模拟框或填入 BYOK Key。

#### D. `MockTextVoiceProvider`（中国大陆/无麦测试必备）
* 可通过右上角调试图标或快捷键 `Shift + D` 展开/收起（若 `NEXT_PUBLIC_ENABLE_DEBUG_INPUT=true` 默认以轻巧可折叠条展示在底部下方）。
* 支持：
  * 回车直接发送模拟短句（走与真实 STT 完全相同的 `density.ts` → 攻击 → 异步 AI 队列）；
  * 快捷一键测试按钮：`普通短句` / `高密度暴击句` / `反驳 Boss 句`；
  * 当玩家按住 `Space` 且处于「屏息咏唱」Buff 时，输入内容进入 `mockChargeQueue`，松开 `Space` 一次性合并触发蓄力爆射！

---

### 4.3 0ms 信息密度公式与多语言配置表

#### A. 清洗与同步计算（`src/combat-math/density.ts`）
```ts
import LZString from 'lz-string';

export interface DensityResult {
  cleanText: string;
  rawBytes: number;
  compBytes: number;
  effectiveInfo: number; // I
  isValid: boolean;
  isCrit: boolean;
  damageMultiplier: number; // 不含 BaseAtk
}

export function computeDensity(text: string, localeCfg: LocaleConfig, baseAtk: number): DensityResult {
  const clean = stripSenseVoiceTags(text)
    .replace(/[\p{P}\p{S}\s]+/gu, '') // 去除所有标点、符号与空格
    .trim();

  const unitCount = localeCfg.countUnits(text); // 中文/日文按字符数，英文按词数
  if (unitCount < localeCfg.minValidUnits) {
    return { cleanText: clean, rawBytes: 0, compBytes: 0, effectiveInfo: 0, isValid: false, isCrit: false, damageMultiplier: 0 };
  }

  const encoder = new TextEncoder();
  const rawBytes = Math.max(1, encoder.encode(clean).length);
  const compArr = LZString.compressToUint8Array(clean);
  // 短句字典头部可能造成 compArr.length > rawBytes，这里做上限钳制防虚高
  const compBytes = Math.min(compArr.length, rawBytes);

  const rawInfo = compBytes * (0.4 + 0.6 * (compBytes / rawBytes));
  const effectiveInfo = rawInfo * localeCfg.languageScale;

  const isCrit = effectiveInfo > localeCfg.critThreshold;
  const critMult = isCrit ? 1.8 : 1.0;
  const damageMultiplier = (1.0 + Math.min(effectiveInfo / 12, 4.5)) * critMult;

  return { cleanText: clean, rawBytes, compBytes, effectiveInfo, isValid: true, isCrit, damageMultiplier };
}
```
* **蓄力释放加成（`isCharged === true` 且持有「屏息咏唱」）**：
  * `chargeBonus = 1.5 + Math.min(durationSec / 4, 1.5)`（最高额外 `3.0×` 倍率，必带大范围穿透金色波纹与 65ms 强烈顿帧）。

#### B. 语言配置表（`src/locales/`）
| 字段 | `zh-CN` | `en-US` | `ja-JP`（预留） |
| :--- | :---: | :---: | :---: |
| `languageScale` | `1.0` | `1.35` | `1.05` |
| `critThreshold` | `28` | `28` | `28` |
| `minValidUnits` | `2`（字） | `2`（词） | `2`（字） |
| `maxBubbleUnits` | `14`（字） | `9`（词） | `14`（字） |
| `aiBubbleLimitHint` | `12字以内` | `8 words max` | `12文字以内` |

> 实现后必须运行 `scripts/test-density.mjs` 对各语言典型废话（"哈哈哈"/"um um um"）、短句（"吃豆花"/"I agree"）、高密度句分别校验输出分布，确保废话伤害低、短句能秒普通史莱姆、高密度句稳定暴击。

---

### 4.4 新版「凝神时缓 Space」状态机

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> FOCUS_PAUSED: 按住 Space (无蓄力Buff 且 灵感>0.2s)
    FOCUS_PAUSED --> NORMAL: 松开 Space 或 灵感归零
    NORMAL --> FOCUS_CHARGING: 按住 Space (持有「屏息咏唱」且 灵感>0.2s)
    FOCUS_CHARGING --> RELEASE_BURST: 松开 Space 或 灵感归零
    RELEASE_BURST --> NORMAL: 发送蓄力音频并触发爆发波
    NORMAL --> PASSIVE_READ_SLOW: Topic 精英/Boss 抛出新反驳 (2s, 不耗灵感)
    PASSIVE_READ_SLOW --> NORMAL: 2s 结束
```

* **时间缩放**：`NORMAL = 1.0`；`FOCUS_PAUSED / FOCUS_CHARGING = 0.2`；`PASSIVE_READ_SLOW = 0.25`。
* **灵感槽**：上限 `6.0s`；主动时缓每秒消耗 `1.0s`；常态下每次有效语音攻击回充 `0.8s`，暴击额外回充 `0.6s`。
* **视听反馈**：
  * 时缓期间淡入暖蓝 `#4A6B8A` 像素暗角遮罩；
  * `AudioSynth` 的 Master `BiquadFilterNode (lowpass)` 截止频率平滑降至 `800Hz`（常态 `16000Hz`）；
  * `FOCUS_PAUSED` 在底部提示 `⏸ 思考中 · 暂停施法`；
  * `FOCUS_CHARGING` 在角色周身显示不断膨胀的金色符文蓄力环，底部提示 `⚡ 屏息咏唱蓄力中 · 松开轰击！`。

---

### 4.5 异步 AI 接口、Wow Point 卡池与兜底降级

#### A. `/api/analyze`（每累计 2–3 句新发言或每 6s 有新发言时触发，不阻塞战斗）
* **Request**：
  ```json
  {
    "mode": "endless",
    "topic": null,
    "language": "zh-CN",
    "recentUtterances": [{ "id": "u_01", "text": "我觉得甜豆花才是早餐的灵魂，咸的更像汤" }],
    "monsterCount": 8,
    "hasChargeBuff": false
  }
  ```
* **Response（Zod 校验）**：
  ```ts
  const AnalyzeResponseSchema = z.object({
    wowPoint: z.object({
      triggered: z.boolean(),
      quoteSnippet: z.string().max(40).default(''),
      fullSentence: z.string().default(''),
      reason: z.string().max(80).default(''),
      rewardType: z.enum(['BUFF', 'DEBUFF', 'ULTIMATE_CARD', 'NONE']).default('NONE'),
      rewardId: z.enum([
        'INSPIRATION_OVERLOAD', // 角色Buff：8s内普攻×1.5且双倍弹道
        'SPEECHLESS',           // 怪物Debuff：8s内减速50%+易伤25%
        'BREATH_CHANT',         // 特殊Buff（本局永久生效）：解锁「屏息咏唱」Space蓄力！
        'METEOR_LOGIC',         // 大招卡：逻辑陨石（全屏清场）
        'DIMENSIONAL_FREEZE',   // 大招卡：降维打击（冰冻4s+回满灵感槽）
        'WORD_STORM',           // 大招卡：言灵风暴（3道旋转龙卷6s）
        'NONE'
      ]).default('NONE'),
    }),
    rebuttalBubble: z.object({
      text: z.string().max(60),
      tone: z.enum(['sassy', 'curious', 'logic']).default('sassy'),
    }).nullable(),
    countersBoss: z.boolean().default(false), // Topic Boss 战时用于触发秒破护盾
  });
  ```
* **「屏息咏唱（BREATH_CHANT）」获得途径**：
  1. 局内首次触发高光 Wow Point 且当前未持有时，高概率（如 45%）直接奖励解锁；
  2. 兜底规则下，本局累计完成 2 次「高密度暴击」或进入 Topic 第 2 波后自动解锁体验，确保每位玩家都能玩到新版 Space 蓄力机制。

#### B. 其他两个 API 路由
* **`POST /api/topic-prep`**：开局选中 Topic 时调用，返回 6 条反方分论点（精英怪用）+ Boss 3 阶段追问台词。**静态兜底必须内置在 `src/ai/fallbacks.ts`（6 个 Topic × 中/英）**，超时 4s 立即切回静态库，开局零等待。
* **`POST /api/summary`**：局后调用，根据击杀、最高密度、累计发言与 Wow Point 列表返回 `{ grade: 'S'|'A'|'B'|'C', comment: string }`，失败则按本地公式评级。

#### C. 限流、BYOK 与离线兜底
* `rateLimit.ts`：内存滑动窗口（按 IP 每分钟限 `RATE_LIMIT_PER_MIN` 次）+ 单日总调用熔断开关 `DAILY_AI_BUDGET_CALLS`（同时预留注释说明大流量部署时可替换 Upstash Redis）。
* 前端 `SettingsModal` 允许填自定义 `apiKey / baseUrl / llmModel / sttModel`（仅存 `localStorage`），请求时通过 Header 透传，服务端不持久化。
* **本地兜底规则**：当无 Key、超额、限流或超时时，自动从 `fallbacks.ts` 随机抽取幽默抬杠气泡，并在玩家触发「高密度暴击」时以 35% 概率本地掉落大招卡/Buff，保证完整游戏体验不断档。

---

### 4.6 内容与数值基线表（V1.0 配置化）

#### 角色（`src/config/characters.ts`）
| ID | 名称 | HP | 武器与弹道 | BaseAtk | 专属被动 |
| :--- | :--- | :---: | :--- | :---: | :--- |
| `knight` | 言灵骑士（男） | 120 | 符文阔剑：半月形近中程 AOE 剑气 + 强击退 | 18 | **厚积薄发**：高密度暴击回复 5 HP |
| `mage` | 秘语织者（女） | 80 | 星辉法杖：追踪奥术飞弹 + 像素星爆 AOE | 16 | **妙语连珠**：Buff 持续与大招伤害 +35% |
| `ranger` | 疾风游侠（男） | 100 | 灵羽短弓：高速穿透箭矢（最多穿 3 怪） | 15 | **唇枪舌剑**：每次有效短句 +1 连击，满 5 层免费追加 1 发强力穿透箭 |

* **铁匠铺武器升级（Lv.1 → Lv.5）**：每级 `BaseAtk × 1.12`；升级费用：`[0, 30, 70, 140, 240]` 金币。

#### 怪物（`src/config/monsters.ts`）
| ID | 名称 | 基础 HP | 移速(px/s) | 碰撞伤害 | 金币掉落 | 特性 |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `slime` | 复读史莱姆 | 20 | 28 | 8 | 1 | 普攻 1–2 下即碎 |
| `goblin` | 抬杠哥布林 | 34 | 42 | 12 | 2 | 最常头顶 AI 抬杠气泡 |
| `scarecrow` | 稻草人傀儡（精英） | 95 | 24 | 16 | 6 | 体型 1.5×，Topic 携带核心反方论点 |
| `boss` | 大杠精领主（Boss） | 420 | 26 | 20 | 50 | 每掉 33% HP 展开阶段护盾（80 护盾值）并触发 2s 审题时缓 |

* **无尽模式递增**：每 `45s` 怪物血量 `+15%`、刷怪速率 `+12%`（设上限避免卡顿，同屏怪物上限 `36` 只）。
* **Topic 4 波**：第 1 波 6 怪（2 精英）；第 2 波 8 怪（2 精英）；第 3 波 10 怪（3 精英）；第 4 波 大杠精 Boss + 周期召唤 2 只小怪。
* **6 个内置议题**：甜豆花还是咸豆花 / 猫和狗谁是更好的伴侣 / 远程办公是否应该成为常态 / 社交媒体让人更亲近还是更孤独 / AI 艺术算不算真正的艺术 / 如果能永生你愿意吗。

---

### 4.7 音效与战报海报规格

* **`AudioSynth.ts`（Web Audio API 程序化 8-bit）**：
  * 主链路：`Oscillator/Noise → SFX Gain → Master LowPass Filter (常态 16kHz / 时缓 800Hz) → Destination`。
  * 预设音效：`attack_sword`, `attack_staff`, `attack_bow`, `crit_boom`, `charge_release`, `hit_soft`, `coin_pick`, `bubble_pop`, `card_drop`, `meteor_impact`, `freeze_wave`, `shield_break`, `player_hurt`, `level_up`。
* **`exportPoster.ts`（原生 Canvas 2D 海报）**：
  * 尺寸：`1080 × 1440` PNG；背景暖羊皮纸 `#F4E6CC` + 深木像素外框 `#63483A` + 标题像素字；
  * 内容：游戏标题、角色像素头像（`imageSmoothingEnabled = false` 放大 4×）、模式/语言、击杀/最高密度/Topic 评级徽章、精选 1–3 张 Wow Point 金句卡片（含玩家原话 + AI 短评）、本局金币数；
  * 生成 `canvas.toDataURL('image/png')` 触发浏览器直接下载。

---

## 5. 五阶段详细实施清单

> **执行规则**：每完成一个阶段，必须运行 `npm run typecheck && npm run build` 确保零错误，再对照该阶段的验收标准自检。

---

### 阶段 1：工程骨架、真像素地牢舞台与核心战斗手感
* **目标**：搭好 Next.js + PixiJS v8 + Zustand 骨架，做出**无模糊、有温暖氛围、打击感爽快**的可玩地牢雏形（先用键盘调试快捷键驱动攻击）。
* **核心产出文件**：
  * 项目初始化：`package.json`, `tsconfig.json`, `next.config.*`, `.env.example`, `src/app/layout.tsx`, `src/app/page.tsx`
  * 美术脚本：`scripts/gen-assets.mjs`（生成全部 20 张 24 色温暖真 PNG 静态素材到 `public/assets/`）+ `scripts/recolor-sprite.mjs`
  * 引擎核心：`src/game/core/{types,constants,AssetLoader,AudioSynth,GameEngine}.ts`、`src/game/map/DungeonRoom.ts`、`src/game/entities/{Player,Monster,Projectile,Coin}.ts`、`src/game/systems/{AutoMoveSystem,CombatSystem,FxSystem}.ts`
  * 配置与状态：`src/config/{characters,monsters,cards}.ts`、`src/store/useGameStore.ts`
  * 调试入口：`src/components/DebugVoiceBar.tsx`（最小版本：支持输入文字按回车或点击测试按钮开火）
* **详细任务**：
  1. 初始化 Next.js App Router + Tailwind + TS strict，安装 `pixi.js`, `zustand`, `lz-string`, `zod`, `pngjs`。
  2. 编写并运行 `scripts/gen-assets.mjs`，生成 24 色调色板下的地砖/墙体/火把/3 角色/3 武器/4 怪物/UI 徽章真 PNG。
  3. 搭建 `640×360` PixiJS v8 舞台（`nearest` + `roundPixels: true` + `image-rendering: pixelated`），渲染无缝石砖、四面墙、6 盏火把 + 暖橙光晕 + 琥珀浮尘 + 脚底阴影。
  4. 实现 `AutoMoveSystem`（自动远离最近威胁并向空旷处风筝，带房间边缘软推力与 0.6s 受击无敌帧）。
  5. 实现 3 职业弹道、受击纯暖白闪 80ms、击退、像素方块溅射、40ms Hit-Stop、衰减震屏、伤害飘字、金币掉落与磁铁吸附。
  6. 实现 `AudioSynth` 基础 8-bit 音效 + 低通滤波器预留接口。
  7. 接入临时调试输入触发攻击（按回车直接用 `density.ts` 占位计算出伤）。
* **验收标准**：
  - [ ] `1280×720` 下画面锐利无糊边、无纯黑描边、温暖复古氛围明显；
  - [ ] 切换 3 个角色能看到明显不同的武器旋转、弹道与打击手感；
  - [ ] 发送模拟短句/高密度暴击句能立刻触发清怪、暴击顿帧震屏、金币吸附与音效。
* **本阶段不做**：真实麦克风、AI API、大厅铁匠铺、气泡、战报。

---

### 阶段 2：VAD + `/api/stt` 语音管线、密度公式与新版 Space 时缓
* **目标**：跑通**国内外通吃**的真实语音输入、0ms 同步压缩率公式、以及**「基础暂停思考 + 屏息咏唱蓄力」**新版 Space 时缓。
* **核心产出文件**：
  * `src/locales/{types,zh-CN,en-US,ja-JP}.ts`
  * `src/combat-math/density.ts` + `scripts/test-density.mjs`
  * `src/voice/{types,wavEncoder,VadRestSttProvider,MockTextVoiceProvider,WebSpeechProvider,MicMeter}.ts`
  * `src/app/api/stt/route.ts`
  * 战斗底部 HUD 基础版（羊皮纸实时字幕条、麦克风声波格、Space 时缓能量条、蓄力状态指示）
* **详细任务**：
  1. 完成 `density.ts`（`lz-string` + 短句钳制 + `stripSenseVoiceTags` + `languageScale`），运行 `node scripts/test-density.mjs` 验证中/英/日废话、短句、高密度句分布。
  2. 实现 `wavEncoder.ts` 与 `VadRestSttProvider.ts`（底噪自适应、0ms 开口光环、450ms 静音切片、5s 强切、`<300ms` 丢弃、并发队列与超时）。
  3. 实现 `POST /api/stt` 调用 SiliconFlow `FunAudioLLM/SenseVoiceSmall` 并剥离富文本标签；无 Key 时优雅降级返回 `STT_UNAVAILABLE`。
  4. 完善 `MockTextVoiceProvider.ts`（支持正常发句、快捷键一键测暴击、按住 Space 蓄力模拟）。
  5. 实现完整 Space 时缓状态机：
     * 默认 `FOCUS_PAUSED`（20% 流速、暖蓝暗角、音频 800Hz 变闷、暂停语音施法）；
     * 解锁「屏息咏唱」测试开关（便于本阶段直接验收）后，按住 `Space` 进入 `FOCUS_CHARGING`（金色蓄力环、持续收音），松开轰出高倍率蓄力巨波。
* **验收标准**：
  - [ ] `scripts/test-density.mjs` 输出合理（废话 < 短句 < 高密度暴击）；
  - [ ] 无 Key 环境下使用模拟文本框可完整验证普通攻击、暴击、Space 暂停施法与蓄力爆射；
  - [ ] 有 `SILICONFLOW_API_KEY` 时真实说话可在 ~0.5s 内上屏开火且无 `<|zh|>` 等控制标签；
  - [ ] 按住 `Space` 时画面与音效同步变慢、灵感槽 6s 消耗且常态说话可快速回充。
* **本阶段不做**：异步 AI 大脑、Topic 4 波与 Boss、大厅铁匠铺、海报。

---

### 阶段 3：三职业被动、大厅营火配置页与铁匠铺局外成长
* **目标**：补齐完整开局流程、三职业差异化被动、`localStorage` 金币/武器 Lv.1–5 视觉进化与极简战斗 HUD。
* **核心产出文件**：
  * `src/store/useMetaStore.ts`（`localStorage` 持久化：金币、每角色武器等级、历史战报、BYOK Key、音效/自动释放开关）
  * `src/components/LobbyView.tsx`
  * `src/components/SettingsModal.tsx`
  * 更新 `src/components/BattleHUD.tsx` 与 `src/game/entities/Player.ts`
* **详细任务**：
  1. 实现三职业专属被动（骑士暴击回血 +5、法师 Buff/大招 +35%、游侠 5 层连击免费穿透箭）。
  2. 实现武器 Lv.1–5 数值与视觉进化（Lv.3 暖金微光+加粗弹道；Lv.5 星辰像素拖尾）。
  3. 打造营火地牢大厅 `LobbyView`：左侧选角色 + 展示被动 + 铁匠铺升级按钮；右侧选模式（无尽 / Topic 6 议题列表）与语言（`zh-CN` / `en-US`，`ja-JP` 受 env 控制）；底部真实 `MicMeter` 音量格测试条 + 「开始冒险」大按钮。
  4. 完成 `SettingsModal`（可选填 BYOK API Key / Base URL / 模型名、自动释放开关、音量静音、模拟调试栏显隐）。
  5. 完善像素羊皮纸风格 `BattleHUD`（左上红心/金币/波次，底部字幕+声波+时缓条，右下 3 格卡槽框架）。
* **验收标准**：
  - [ ] 大厅音量格随说话实时跳动；
  - [ ] 升级武器扣除金币、立刻提升攻击力并在 Lv.3/Lv.5 看到明显弹道与光效变化；
  - [ ] 刷新浏览器后金币、武器等级与设置项完整保留；
  - [ ] 3 职业被动均可肉眼验证生效。
* **本阶段不做**：异步 AI 调用、大招效果、Topic Boss 战、海报下载。

---

### 阶段 4：异步开源 AI 大脑、抬杠气泡、Wow Point 卡牌与双模式闭环
* **目标**：注入游戏灵魂——**抬杠斗嘴、高光金句奖励、大招清场、Topic 4 波与双通道护盾 Boss 战**。
* **核心产出文件**：
  * `src/ai/{AIProvider,schemas,prompts,fallbacks,rateLimit}.ts`
  * `src/app/api/{analyze,topic-prep,summary}/route.ts`
  * `src/config/topics.ts`
  * `src/game/systems/{WaveSystem,BubbleLayer}.ts`
* **详细任务**：
  1. 实现 `AIProvider.ts`（OpenAI 兼容接口 + 超时 6s + BYOK 透传）与 `rateLimit.ts`（IP 限流 + 日熔断）。
  2. 编写 `fallbacks.ts`：包含 6 个内置 Topic 的高质量中/英反方论点与 Boss 3 阶段台词 + 无尽模式幽默抬杠句库 + 本地兜底发卡逻辑。
  3. 实现 `BubbleLayer.ts`：怪物头顶高对比羊皮纸像素漫画气泡（世界坐标跟随、防屏幕裁切、防严重重叠、超长自动换行）。
  4. 实现全部 Wow Point 奖励逻辑与特效：
     * 即时 Buff/Debuff：`INSPIRATION_OVERLOAD`（灵感过载 8s 双倍弹道）、`SPEECHLESS`（哑口无言 8s 减速+易伤）、`BREATH_CHANT`（解锁本局永久 Space 蓄力）；
     * 3 张大招卡：`METEOR_LOGIC`（巨型符文陨石全屏清场）、`DIMENSIONAL_FREEZE`（蓝色冲击波冰冻 4s + 回满灵感槽）、`WORD_STORM`（3 道旋转龙卷持续 6s）；
     * 手牌最多 3 格（`1/2/3` 或点击触发；自动释放开启时延迟 `1.2s` 展示 `quoteSnippet` 再释放；满槽自动放最老 1 张）。
  5. 完整实现 **无尽模式**（每 45s 难度微增，血量归零结算）与 **Topic 模式**（4 波结构 + 第 4 波 Boss 33% 血量护盾 + 2s 自动审题时缓 + **双通道破盾**）。
* **验收标准**：
  - [ ] 无尽模式连续说/输 2–3 句后，新刷出的哥布林会头顶相关抬杠气泡冲锋；
  - [ ] 触发 Wow Point 时卡片与飘字顶部显式标注 `「原话摘要」触发！`；
  - [ ] 所有 3 张大招卡 + 3 种 Buff/Debuff（含「屏息咏唱」）特效与数值均正常工作；
  - [ ] Topic 模式能完整打完第 1–3 波精英论点与第 4 波大杠精 Boss（含护盾双通道击破与 2s 自动审题时缓）；
  - [ ] 拔掉 API Key 时无报错，仍能通过本地兜底完整通关并拿到奖励。
* **本阶段不做**：海报导出样式打磨与生产部署文档。

---

### 阶段 5：局后金句战报海报、边界打磨与部署就绪
* **目标**：完成传播闭环、稳定性/异常兜底全面检查，达到可对外小范围试玩的 V1.0 状态。
* **核心产出文件**：
  * `src/utils/exportPoster.ts`
  * `src/components/SummaryView.tsx`
  * 更新 `README.md`（启动、配置 SiliconFlow Key、部署 Vercel/自定义域名、调试快捷键说明）
* **详细任务**：
  1. 实现 `SummaryView.tsx`（羊皮纸木框风格）：展示模式/语言、击杀/累计有效信息量/最高单句密度/Topic `S/A/B/C` 评级与 AI 短评、精选 1–3 张 Wow Point 金句卡片、本局金币与「再来一局」「返回营火升级」按钮。
  2. 实现 `exportPoster.ts`（原生 Canvas 2D 绘制 `1080×1440` 清晰像素战报海报并一键下载 PNG，确保放大不糊）。
  3. 异常与体验打磨：
     * 麦克风权限拒绝/无麦克风设备时的友好引导（提供重试按钮与一键切调试模拟）；
     * `1280×720` / `1440×900` / `1920×1080` 视口等比缩放检查，确保 HUD 不遮挡怪物核心区；
     * 连续战斗 10 分钟检查粒子/气泡/怪物对象回收，防止内存与帧率下降；
     * `npm run typecheck && npm run build` 完整构建通过并零 ESLint/TS 报错。
  4. 补充 `README.md` 与外部 CC0 像素素材替换指南（如何使用 `scripts/recolor-sprite.mjs`）。
* **验收标准**：
  - [ ] 完整走通「大厅测试麦 → 进局语音/文本战斗 → 触发 Wow Point/蓄力/大招 → 结算战报 → 下载锐利 PNG 海报 → 回营火用金币升级武器」闭环；
  - [ ] 生产构建 `npm run build` 成功；
  - [ ] 浏览器 Console 无未捕获异常与 Hydration 警告。

---

## 6. 给实施 Agent 的执行守则

1. **逐阶段提交与验证**：每做完一个阶段，运行 `npm run typecheck && npm run build` 并汇报验收清单结果；不要一次性盲写 5 个阶段后才第一次跑项目。
2. **严格遵守像素美学**：禁用 `#000000` 纯黑、禁用矢量 SVG 混入像素 HUD、禁用模糊缩放；所有游戏内视觉必须遵循第 4.1 节的 24 色温暖调色板。
3. **无 Key 必须可玩**：任何时候不得假设 `SILICONFLOW_API_KEY` 一定存在；必须随时保证本地兜底与文本模拟输入可用。
4. **控制文件与改动范围**：不要过度设计未要求的功能（PRD 第 7 节 Backlog 中的跨句复读防刷、高熵乱码拦截、跑题惩罚等 V1.1 内容**明确不做**）。
5. **代码健壮性**：涉及 `localStorage`、音频上下文、麦克风权限、API 请求处必须做好 SSR 安全判断与 `try/catch` 兜底，避免 Next.js Hydration 报错。
