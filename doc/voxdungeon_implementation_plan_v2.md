# 《言灵地牢（VoxDungeon）》V1.0 实施文档 · 第二版（v2）

> **文档定位**：面向**实施 Agent（Coding Agent）**，可按阶段逐项落地。
> **文档优先级**：本文档 **>** [voxdungeon_implementation_plan.md](./voxdungeon_implementation_plan.md)（v1 实施文档，已废弃，仅供追溯）**>** [voxdungeon_v1_0_prd.md](./voxdungeon_v1_0_prd.md)（产品愿景仍然有效）。三者冲突时以本文档为准。
> **本版核心变化**：重做「说话 → 攻击」的手感（双层伤害）、修正密度公式漏洞、让抬杠气泡和 Wow Point 变成可学习的机制、补上局内构筑与新手引导、美术改为「CC0 成品精灵 + 统一色阶调色板」管线，并在阶段之间加入「美术样张」与「手感验证」两道关口。

---

## 目录

1. 设计支柱与体验指标
2. 相对 v1 实施文档的变更表
3. 核心玩法规格
4. 美术与视听规范
5. 技术架构
6. 语音管线规格
7. 异步 AI 规格
8. 分阶段实施清单（阶段 0–5 + 手感关口）
9. 执行守则
10. V1.1+ Backlog

---

## 1. 设计支柱与体验指标

### 1.1 四条设计支柱（所有取舍以此为准）

| # | 支柱 | 含义 | 落到机制上 |
| :---: | :--- | :--- | :--- |
| 1 | **开口即开火** | 玩家一出声，画面上必须立刻有攻击 | 声波弹由本地 VAD 驱动，不等语音识别 |
| 2 | **说得好 > 说得长** | 废话、复读、报数要明显弱于有新信息的话；真正的大招来自"妙" | 内容单元 + 本局新信息占比；大伤害留给 Wow Point 与蓄力 |
| 3 | **奖励可学习** | 玩家能总结出"怎么说会得到什么" | Wow 类型 → 奖励固定映射；反驳关键词命中当场破防 |
| 4 | **文字即弹药** | 玩家说出的字在画面里是有形的 | 字弹、刻着原话的陨石、碎成字块的气泡、金句海报 |

### 1.2 体验指标（手感关口与上线前验收使用）

| 指标 | 目标值 |
| :--- | :--- |
| 开口 → 第一颗声波弹 | **≤ 50ms**（本地） |
| 一句话说完 → 字弹飞出（国内网络，P50 / P90） | **≤ 1.2s / ≤ 2.0s** |
| 无尽模式单局时长（普通玩家） | **4–6 分钟** |
| Topic 模式单局时长 | **5–7 分钟** |
| Wow Point 触发频率 | 约 **每 40–60 秒 1 次**（认真说话的玩家） |
| 废话句的字弹数 | **≤ 1 颗**；有信息量的长句 **≥ 6 颗并暴击** |
| 帧率 | 同屏 36 怪 + 满屏字弹下，**≥ 55 FPS**（M1 MacBook / 中端 Windows 本，Chrome） |
| 无 API Key | 能**零报错**地完整打完教学、无尽、Topic 4 波并导出海报 |

---

## 2. 相对 v1 实施文档的变更表

| 模块 | v1 写法 | **v2 定稿** | 原因 |
| :--- | :--- | :--- | :--- |
| **攻击模型** | 每句话结算一次攻击 | **双层伤害**：本地 VAD 音节 → **声波弹**（0ms）；STT 文字回来 → **字弹**（句中每个不重复的内容字/词各一颗） | v1 每句要等约 1s、射速 0.2–0.5 发/秒、长句打单体严重溢出、密度不可见 |
| **密度公式** | lz-string 压缩率 | **内容单元 + 新信息占比**：语气词黑名单、停用词、本局历史去重；倍率封顶，暴击需"够长且够新" | 实测 v1 公式下废话（2.62×）比正常句（2.01×）伤害更高，英文废话也能暴击，20 字以上全部封顶 |
| **抬杠气泡** | 纯装饰 | 带气泡的怪有「嘴硬」状态；**本地反驳关键词命中**或 AI 判定反驳 → 「破防」 | 不给奖励，玩家边说话边不会去读 |
| **Wow Point** | LLM 直接挑奖励 ID | LLM 只判 `wowType` + `score`，**游戏按固定表映射奖励**；无 Key 时用本地启发式判类型 | 让奖励可学习，形成策略层 |
| **屏息咏唱** | AI 随机 / 兜底解锁 | 作为**局内升级卡**，首次选卡必定出现 | 获取路径确定、玩家主动选择 |
| **局内构筑** | 无 | 无尽每 60 秒 / Topic 每波之间 **三选一升级，念卡名来选** | 补上肉鸽的局内决策；同时是嗓子休息时间 |
| **新手引导** | 无 | **教学房**（首次必进）+ **话题火种**（沉默时轮播提示） | 解决"不知道说什么"的开口焦虑 |
| **怪物主题** | 换色区分 | 复读史莱姆会复述你的话；抬杠哥布林扛着一根杠；稻草人精英会**歪曲你的话**（稻草人谬误） | 主题双关，零成本加深记忆点 |
| **美术来源** | 代码矩阵生成全部 20 张 | **角色/武器/怪物用 CC0 成品像素包**（主选 0x72 DungeonTileset II）重着色；地砖/墙/UI/特效/稻草人用代码生成 | 代码手写角色矩阵基本不可能好看 |
| **网格尺寸** | 角色 32×32、Boss 64×64 | **16px 网格**：英雄约 16×28、小怪 16×16、精英 32×32、Boss 32×36 + 叠加件 | 与 CC0 包一致；640×360 下同屏 36 怪不拥挤 |
| **调色板** | "24 色"（实列 28 色），缺肤色/冷色/色阶 | **58 色、按色阶组织**（每组暗/中/亮），含肤色、冰蓝、各英雄与怪物色阶 | 像素画需要色阶；修复哥布林与青苔撞色 |
| **签名视觉** | 无 | **言灵之光**：说话时光圈扩大，沉默时黑暗收拢 | 让"说话"在画面上有最直观的反馈 |
| **缩放** | 整数倍或等比 contain | **只用整数倍**；多出的屏幕空间扩展内部分辨率显示暗色外围 | 非整数缩放会让像素大小不一 |
| **HUD 像素** | 未规定 | React HUD 一律用 `calc(N * var(--px))` 计尺寸 | 防止 HUD 与游戏画面像素粗细不一 |
| **游戏内文字** | 未规定 | 统一 **BitmapText**；数字/小字用 8px 像素字 | 普通 Text 会抗锯齿变糊 |
| **音频采集** | `ScriptProcessorNode` | **`AudioWorklet`** + 持续自适应底噪 + 回声防护 + 200ms 前置缓冲 | ScriptProcessor 已废弃；外放音效会误触 VAD |
| **限流** | 统一 20 次/分 | **STT 与 LLM 分开限额**（60 / 20 次每分钟每 IP） | 话多的玩家一分钟就有 20–30 段语音 |
| **BGM** | 未定义来源 | 2 首 CC0 循环曲（大厅 / 战斗）+ 说话时自动压低音量 | 只有合成音效会显得廉价，也需要用它测回声 |
| **部署** | Vercel | `next build` standalone：**国内首选香港 VPS（Docker）**，海外用 Vercel；SiliconFlow 国内站/国际站可配置 | `*.vercel.app` 在中国大陆基本不可用 |
| **阶段顺序** | 骨架 → 语音 → 大厅 → AI → 战报 | **美术样张 → 战斗手感 → 真语音 → 手感关口 → AI 大脑 → 引导/构筑/大厅 → 战报部署** | 先验证最大风险（手感、观感），差异化功能（AI）提前 |

> 以下 v1 内容**保持不变**并沿用：Next.js + PixiJS v8 + Zustand + Tailwind 技术栈、解耦红线、SenseVoice 标签清洗、`MockTextVoiceProvider`、Space 两态时缓基本设计、Topic 4 波结构与 Boss 双通道破盾（v2 扩展为三通道）、BYOK、战报 Canvas 2D 海报、铁匠铺 Lv.1–5。

---

## 3. 核心玩法规格

### 3.1 核心循环

```mermaid
flowchart LR
    L["营火大厅：选角色 / 模式 / 语言，测麦"] --> T{"首次游玩?"}
    T -->|"是"| TR["教学房 60–90s"]
    T -->|"否"| B
    TR --> B["战斗：说话开火"]
    B --> U["定时三选一升级（念卡名）"]
    U --> B
    B --> E{"通关 / 阵亡"}
    E --> S["金句战报 + 海报"]
    S --> M["金币 → 铁匠铺升级"]
    M --> L
```

战斗内一句话的完整流程：

```mermaid
flowchart LR
    A["开口"] --> V["本地 VAD：音节起始点"]
    V -->|"0ms"| VB["声波弹：小而快，保底清杂兵"]
    A --> SEG["静音 450ms 切段"]
    SEG --> STT["/api/stt 识别"]
    STT -->|"约 1s"| D["本地分析：内容单元 + 新信息"]
    D --> WB["字弹：每个内容字/词一颗"]
    D --> KW["反驳关键词匹配 → 破防"]
    D --> Q["进入异步 AI 队列"]
    Q -->|"1–3s"| AI["Wow 判定 / 新抬杠气泡 / AI 反驳判定"]
```

### 3.2 双层伤害

#### A. 声波弹（Voice Bolt，伤害下限）
* **触发**：`OnsetDetector` 在说话状态下检测到音节起始点（规格见 §6.3），每个起始点发射 1 颗。完全不依赖 STT，断网也可用。
* **伤害**：`BaseAtk × 0.35`，自动瞄准最近敌人。
* **射速上限**（同时也是职业差异）：骑士 4 发/秒、法师 6 发/秒、游侠 7 发/秒。
* **不触发的情况**：`FOCUS_PAUSED`、升级选卡暂停、教学房的讲解步骤。

#### B. 字弹（Word Bullet，伤害主体）
* **触发**：STT 结果返回后，经 §3.3 分析得到 `bulletCount` 和 `contentUnits`，从角色头顶依次"吐出"像素字形（中文为单字，英文为单词，最长截断为 8 个字母），每颗间隔 40ms。
* **伤害**：每颗 `BaseAtk × bulletDamageMult`（见 §3.3）。
* **目标分配**（`TargetingSystem`）：
  1. 若本句命中某只怪的反驳关键词 → 这一句的全部字弹优先打这只怪；
  2. 否则按距离从近到远遍历敌人，按"预测伤害 ≥ 剩余血量"依次分配，**打死就换下一只**，避免溢出；
  3. 字弹多于敌人时，剩余的回到最近敌人。
* **视觉**：字形用英雄强调色描边 + 羊皮纸白填充；暴击时变成金色 `#FFD166` 并带 1px 拖尾；命中时碎成 2×2 像素方块。

#### C. 三职业在双层伤害上的差异

| 职业 | 声波弹形态 | 字弹形态 | 被动 |
| :--- | :--- | :--- | :--- |
| **言灵骑士**（男，HP 120，BaseAtk 18） | 短程半月剑气（半径 56px，小范围 AOE，击退 6px） | 字形先汇聚到剑上，再以扇形斩出（射程 120px，击退 10px） | **厚积薄发**：高密度暴击时回复 5 HP |
| **秘语织者**（女，HP 80，BaseAtk 16） | 追踪小星火 | 追踪字弹，命中后小范围星爆（半径 16px，溅射 50%） | **妙语连珠**：Wow 奖励的 Buff 持续时间与大招伤害 +35% |
| **疾风游侠**（男，HP 100，BaseAtk 15） | 高速细针，穿透 1 | 字弹排成一列直线射出，穿透 3 | **唇枪舌剑**：每句有效发言 +1 连击层，满 5 层自动射出 1 发金羽箭（穿透整条直线，3× BaseAtk） |

### 3.3 密度公式 v2：内容单元 + 新信息

#### A. 计算流程（`src/combat-math/density.ts`，纯同步）

```ts
export interface DensityResult {
  cleanText: string;
  contentUnits: string[];   // 去重后的内容单元，同时是字弹字形来源
  noveltyRatio: number;     // 0~1，本句新信息占比
  bulletCount: number;
  bulletDamageMult: number; // 每颗字弹倍率（不含 BaseAtk）
  isValid: boolean;
  isCrit: boolean;
}

export function analyzeUtterance(
  rawText: string,
  cfg: LocaleConfig,
  history: NoveltyHistory,          // 本局历史，每局重置
  opts: { isCharged: boolean; chargeSec: number; bulletCapBonus: number }
): DensityResult {
  // 1. 清洗：剥离 SenseVoice 标签 → 英文转小写 → 按"最长优先"删除语气词短语 → 去标点/符号
  const clean = cfg.removeFillers(stripSenseVoiceTags(rawText));
  // 2. 切分：中文/日文按单字，英文按单词
  const tokens = cfg.tokenize(clean);
  // 3. 内容单元：去掉停用词后去重
  const contentUnits = dedupe(tokens.filter((t) => !cfg.stopUnits.has(t)));
  if (contentUnits.length < cfg.minValidUnits) return invalidResult(clean);
  // 4. 新信息：中文用"去停用词后的字二元组"，英文用内容词；与本局历史比对
  const keys = cfg.noveltyKeys(tokens);
  const novel = keys.filter((k) => !history.has(k)).length;
  const noveltyRatio = keys.length === 0 ? 0 : novel / keys.length;
  history.addAll(keys);
  // 5. 字弹数量
  const cap = (opts.isCharged ? 24 : 16) + opts.bulletCapBonus;
  const units = contentUnits.length * cfg.unitWeight;
  const bulletCount = clamp(Math.round(units * (0.4 + 0.6 * noveltyRatio)), 1, cap);
  // 6. 暴击：够长且够新
  const isCrit = contentUnits.length >= cfg.critUnits && noveltyRatio >= 0.6;
  // 7. 单颗倍率
  const chargeBonus = opts.isCharged ? 1.5 + Math.min(opts.chargeSec / 4, 1.5) : 1;
  const bulletDamageMult = 0.55 * (isCrit ? 1.6 : 1) * chargeBonus;
  return { cleanText: clean, contentUnits, noveltyRatio, bulletCount, bulletDamageMult, isValid: true, isCrit };
}
```

> **设计说明**：本地公式只衡量"新信息的**量**"（报一串水果名也算有内容，这可以接受），"**妙不妙**"交给 AI 的 Wow Point 判定。所以本地单句总伤害控制在约 1.5–6× BaseAtk，并分散到多只怪；真正的大数字来自 Wow 大招和蓄力。

#### B. 语言配置（`src/locales/`）

| 字段 | `zh-CN` | `en-US` | `ja-JP`（预留） |
| :--- | :---: | :---: | :---: |
| `tokenize` | 单字 | 单词 | 单字（汉字 + 假名） |
| `fillers`（语气词短语，示例） | 嗯 / 啊 / 呃 / 那个 / 就是 / 然后 / 我觉得 / 哈哈 / 呵呵 / 对对对 | um / uh / er / like / you know / i mean / so / well / haha | えーと / あの / なんか / まあ |
| `stopUnits`（示例） | 的 了 是 在 也 都 和 与 而 我 你 他 她 它 们 吗 呢 吧 啊 这 那 就 | the a an is are was were be to of in on at and or i you he she it we they this that | の は が を に で と も |
| `unitWeight` | `0.6` | `1.2` | `0.55` |
| `minValidUnits` | `2` | `1` | `2` |
| `critUnits` | `12` | `7` | `12` |
| `maxBubbleUnits` | `10` 字（最多 2 行） | `6` 词 | `10` 字 |
| `aiBubbleLimitHint` | `10字以内` | `6 words max` | `10文字以内` |
| `pickWords`（选卡用） | 一/二/三、第一/第二/第三 | one/two/three、first/second/third | いち/に/さん |

#### C. 单元测试基线（`src/combat-math/__tests__/density.test.ts`，Vitest）

| 输入（首次说出） | 期望 |
| :--- | :--- |
| `哈哈哈哈哈哈` / `um um um so like you know` | `isValid = false`，0 颗字弹（声波弹照常） |
| `嗯嗯嗯那个那个就是就是我觉得吧` | ≤ 1 颗 |
| `吃豆花` / `I agree` | 1–2 颗 |
| `今天天气不错` / `the weather is nice today` | 2–4 颗，不暴击 |
| `我觉得甜豆花才是早餐的灵魂，咸的更像汤` | ≥ 6 颗，**暴击** |
| `Creativity is about choosing not producing and AI makes choice scarcer` | ≥ 6 颗，**暴击** |
| 同一句长句**第二次**说出 | 字弹数 ≤ 首次的 50%，**不暴击** |
| 句子带 SenseVoice 标签 `<\|zh\|><\|NEUTRAL\|>...` | 结果与无标签时完全相同 |

### 3.4 Space 时缓状态机

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> FOCUS_PAUSED: 按住 Space（未持有屏息咏唱，灵感 > 0.2s）
    FOCUS_PAUSED --> NORMAL: 松开 Space 或灵感耗尽
    NORMAL --> FOCUS_CHARGING: 按住 Space（持有屏息咏唱，灵感 > 0.2s）
    FOCUS_CHARGING --> RELEASE_BURST: 松开 Space 或灵感耗尽
    RELEASE_BURST --> NORMAL: 上传蓄力音频并释放蓄力字弹
    NORMAL --> PASSIVE_READ_SLOW: 精英 / Boss 抛出新论点（2s，不耗灵感）
    PASSIVE_READ_SLOW --> NORMAL: 2s 结束
```

* **时间缩放**：`NORMAL 1.0`；`FOCUS_PAUSED / FOCUS_CHARGING 0.2`；`PASSIVE_READ_SLOW 0.25`；升级选卡 `0`。
* **灵感槽**：上限 6.0s；时缓期间每秒消耗 1.0s；每句有效发言回充 0.8s，暴击额外回充 0.6s。
* **`FOCUS_PAUSED`**：不施法（不发声波弹、不上传 STT），但 VAD 持续运行并保留最近 **300ms 预录缓冲**；松开 Space 时如果玩家已经开口，预录内容拼到下一段开头，**不会吞掉第一个字**。
* **`FOCUS_CHARGING`**：持续收音（上限 12s），松开时整段上传，标记 `isCharged = true`；释放时字弹上限 24 颗、单颗倍率乘以 `chargeBonus`、65ms 顿帧、金色波纹。
* **视听反馈**：冷蓝暗角（`#34506A`，alpha 0.35）淡入；总线低通滤波从 16kHz 平滑降到 800Hz；底部提示 `⏸ 思考中 · 暂停施法` 或 `⚡ 屏息咏唱蓄力中 · 松开轰击！`。

### 3.5 言灵护体与言灵之光

* **言灵护体（玩法）**：VAD 处于说话状态（或停止说话 300ms 内）时，受到的伤害 **−30%**。死亡因此可以归因到"我刚才沉默了"，强化"开口 = 安全"。
* **言灵之光（视觉 + 玩法）**：
  * 房间整体覆盖一层暖黑暗（`#1A1210`，alpha 0.5），英雄与火把处挖出光圈。
  * 英雄光圈半径：基础 72px；说话时按平滑后的音量扩大，最多 +48px；连续说话每秒再 +4px（上限 +32px）；沉默超过 3s 后缓慢收缩到 56px。
  * 光圈用 **4 级阶梯式渐变**（不是平滑渐变），保持像素感。
  * 新怪一律从光圈外的暗处生成。

### 3.6 抬杠气泡与反驳击破

| 气泡来源 | 载体 | 机制 | 无 Key 兜底 |
| :--- | :--- | :--- | :--- |
| **抬杠**（无尽模式） | 下一只生成的哥布林 | 「嘴硬」：受到伤害 −50%，直到被反驳 | `fallbacks.ts` 句库（每条自带关键词） |
| **复读**（无尽 / Topic） | 30% 的史莱姆 | 结巴复述玩家上一句（如 `甜豆花…甜…豆花？`），**纯趣味，无嘴硬** | 纯本地，无需 AI |
| **稻草人谬误**（无尽每 90s 一只） | 精英稻草人 | 「嘴硬」；气泡是 AI 故意歪曲玩家刚说的话 | 本地模板：`所以你是说「{摘要}」全都不对咯？` |
| **反方论点**（Topic） | 精英稻草人 | 「嘴硬」；气泡是该议题的反方分论点 | 6 个议题 × 中/英静态库 |
| **Boss 追问**（Topic 第 4 波） | Boss | 护盾（见 §3.9） | 静态库 |

* **反驳判定（两个通道，任意一个成立即破防）**：
  1. **本地关键词**（即时、确定）：每个气泡带 3–6 个 `counterKeywords`。玩家下一句话的清洗文本里只要包含任意一个（中文子串匹配；英文小写后去掉 `s/es/ed/ing` 再比较），立即破防。
  2. **AI 判定**（1–3s 后）：`/api/analyze` 的 `countersTargets` 包含该气泡 ID。
* **「破防」效果**：气泡碎成字块飞散 + 眩晕 1.5s + 之后受到伤害 ×2 + 金币 ×3 + 「破防！」飘字 + `shield_break` 音效。
* **同屏气泡上限**：无尽 2 个、Topic 3 个；超出时排队等待。

### 3.7 Wow Point：类型 → 奖励固定映射

| `wowType` | 含义 | 奖励 | 效果 |
| :--- | :--- | :--- | :--- |
| `ANALOGY` | 类比 / 比喻 | 大招卡 **逻辑陨石** | 陨石**刻着触发它的原话**砸向房间中心：全屏巨额伤害，清空普通杂兵 |
| `REBUTTAL` | 有力反驳 | 怪物减益 **哑口无言** | 8s 全场减速 50% + 易伤 25%；Topic 中同时视为 Boss 反驳 |
| `HUMOR` | 幽默 / 神吐槽 | 大招卡 **言灵风暴** | 3 道旋转龙卷绕身 6s，绞杀近身怪并吸取金币 |
| `INSIGHT` | 洞见 / 金句 | 角色增益 **灵感过载** | 8s 内伤害 ×1.5、字弹数 ×2 |
| `STORY` | 具体细节 / 亲身经历 | 大招卡 **降维打击** | 冰蓝冲击波冻结全场 4s，并回满灵感槽 |

* **触发规则**：`score ≥ 3` 才触发；`score = 5` 为"传说级"：奖励效果 +50% 并额外掉 10 金币。两次 Wow 之间至少间隔 **20s**（可被升级卡缩短）。
* **归因**：卡片和飘字顶部必须写明类型和原话，例如 `✨ 神类比！「甜豆花才是灵魂」`。
* **大招手牌**：最多 3 格；按 `1/2/3` 或点击释放；满 3 张时再获得新卡，自动释放最老的一张；「自动释放」开关默认关闭，开启后获得卡片 1.2s（展示原话）后自动释放。
* **本地启发式兜底**（无 Key / 超时）：暴击句有 30% 概率触发，按关键词判类型——含 `像/好比/如同/like/as if` → `ANALOGY`；含 `但是/不过/其实/but/however/actually` → `REBUTTAL`；含数字、时间、地名 → `STORY`；其余随机分到 `INSIGHT` 或 `HUMOR`。**规则和 AI 版一致，玩家学到的东西不会失效。**

### 3.8 局内三选一升级（念卡名选择）

* **时机**：无尽模式每 60s 一次；Topic 模式在第 1、2、3 波清空后各一次。
* **流程**：时间缩放设为 0 → 弹出 3 张卡（大号像素字卡名）→ 玩家**念出卡名**或「一/二/三」→ 本地匹配（卡名子串或 `pickWords`）→ 选中卡片高亮 0.6s 后恢复战斗。也支持点击或按 `1/2/3`。**不设倒计时**，这段时间同时是嗓子休息时间。
* **首次选卡**：若未持有「屏息咏唱」，3 张中必定有 1 张是它。
* **卡池（V1 共 10 张，数值类最多叠 3 级）**：

| 卡名 | 效果 |
| :--- | :--- |
| 屏息咏唱 | 解锁 Space 蓄力（只能获得 1 次） |
| 回音 | 字弹命中后有 30% 概率弹射到另一个敌人（每级 +15%） |
| 长篇大论 | 蓄力时长上限 +4s，`chargeBonus` +0.5 |
| 金句收藏家 | Wow 冷却 20s → 14s → 10s → 8s |
| 声如洪钟 | 声波弹伤害 +40%（每级） |
| 字字珠玑 | 字弹上限 +4，单颗伤害 +10%（每级） |
| 言灵护体+ | 说话减伤 30% → 40% → 50% → 60% |
| 灵感泉涌 | 灵感槽上限 +2s，回充 +40%（每级） |
| 破防专家 | 破防后易伤 ×2 → ×3，并回复 5 HP |
| 心灯 | 光圈半径 +25%，金币吸附范围 +60%（每级） |

### 3.9 三种局

#### A. 教学房（首次进入必进，之后可在大厅重玩或跳过；全程 60–90s）

| 步骤 | 提示文案（zh-CN 示例） | 完成条件 |
| :---: | :--- | :--- |
| 1 | 「随便说点什么，比如：你好！」 | 声波弹击杀 3 只史莱姆 |
| 2 | 「再说一句长一点的话，说说你今天做了什么」 | 一句话打出 ≥ 5 颗字弹 |
| 3 | 「按住 Space，时间会变慢——这是你的思考时间」 | 时缓持续 ≥ 1s |
| 4 | 「这只哥布林在抬杠！反驳它，试试提到『××』」 | 关键词破防（**仅教学时高亮关键词**） |
| 5 | 「你说了一句妙语，获得大招卡！按 1 释放」 | 释放脚本发放的逻辑陨石 |

完成后获得 20 金币，返回大厅。全程可用 `MockTextVoiceProvider` 走完，也不依赖 AI。

#### B. 无尽模式（目标 4–6 分钟）
* 初始每 1.6s 生成 1 只怪；**每 30s** 怪物血量 ×1.10、生成速率 ×1.10；同屏上限 36 只。
* 怪物构成：前 90s 史莱姆 60% / 哥布林 40%，之后逐步变为 40% / 60%；每 90s 生成一只稻草人精英（稻草人谬误）。
* 每 60s 一次三选一；血量归零结算。

#### C. Topic 模式（单房间 4 波，目标 5–7 分钟）

| 波次 | 内容 |
| :---: | :--- |
| 1 | 6 只怪（含 2 只精英，带反方论点），分 2 批、在 10s 内生成 |
| 2 | 8 只怪（含 2 只精英） |
| 3 | 10 只怪（含 3 只精英） |
| 4 | Boss 大杠精领主 + 每 12s 召唤 2 只小怪 |

* 每波清空后进入三选一升级。
* **Boss**：HP 420，在开场、剩 66%、剩 33% 时各展开一层 80 点护盾并抛出一句追问（触发 2s 审题时缓）；有护盾时本体免伤。
* **Boss 破盾（三通道）**：① 伤害逐步磨掉护盾；② 本句命中该追问的反驳关键词 → 直接破盾；③ AI 判定 `countersTargets` 含 Boss 或触发 `REBUTTAL` 型 Wow → 直接破盾并眩晕 2.5s。
* **Boss 冲撞**：每 8s 一次，先有 0.8s 红色预警线，`AutoMoveSystem` 会优先躲开预警区域——给 Boss 战一点危险感和节奏。
* 击败 Boss 即通关；中途阵亡也会结算。
* **自定义议题**（有 Key 时可用，可延后）：大厅输入任意议题，由 `/api/topic-prep` 生成论点与关键词；无 Key 时该入口置灰。

### 3.10 数值基线（全部写进 `src/config/`，手感关口后统一调整）

#### 怪物（`monsters.ts`）

| ID | 名称 | 尺寸 | HP | 移速 (px/s) | 碰撞伤害 | 金币 | 特性 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `slime` | 复读史莱姆 | 16×16 | 20 | 28 | 8 | 1 | 30% 带复读气泡 |
| `goblin` | 抬杠哥布林 | 16×16（+ 16×4 的杠） | 34 | 42 | 12 | 2 | 携带抬杠气泡 + 嘴硬 |
| `scarecrow` | 稻草人（精英） | 32×32 | 95 | 24 | 16 | 6 | 稻草人谬误 / 反方论点 + 嘴硬 |
| `boss` | 大杠精领主 | 32×36（+ 皇冠 / 披风叠加件） | 420 | 26 | 20 | 50 | 三层护盾、冲撞、召唤 |

* 英雄受击后有 0.6s 无敌时间。
* **铁匠铺**：每个角色武器 Lv.1–5，每级 `BaseAtk × 1.12`；升级费用 `[0, 30, 70, 140, 240]` 金币。视觉上 Lv.3–4 武器带暖金描边微光、字弹放大 1.2×；Lv.5 字弹带 2 颗星屑拖尾、放大 1.35×（放大只作用于粒子和拖尾，**字形本身不缩放**）。

---

## 4. 美术与视听规范

### 4.1 渲染与缩放
* **房间**：固定 `640 × 352` 世界（40 × 22 块 16px 地砖），居中显示。
* **整数缩放**：`scale = max(1, floor(min(vw / 640, vh / 360)))`；内部渲染分辨率 = `floor(vw / scale) × floor(vh / scale)`，房间以外的区域显示 Hearth 暗色背景 + 暗角。例如 1440×900 → 2× 缩放，内部 720×450。
* **PixiJS v8**：`TextureStyle.defaultOptions.scaleMode = 'nearest'`；`antialias: false`；`roundPixels: true`；`resolution: 1`。
* **CSS**：`canvas { image-rendering: pixelated; }`；HUD 根节点写入 `--px: <scale>px`，所有 HUD 尺寸、边框、字号都用 `calc(N * var(--px))`。
* **HUD 安全区**（游戏像素）：左上 128×32、右上 64×20、底部 48 高的整条区域内不刷怪；`AutoMoveSystem` 会避开这些区域。

### 4.2 调色板（58 色，按色阶组织，暗 → 亮）

> **红线**：禁止 `#000000`；禁止调色板以外的颜色出现在任何 PNG 中（由 `scripts/check-palette.mjs` 自动校验）。Hex 值可在阶段 0 样张中微调，**但色阶结构和用途锁定**。

| 色阶 | 用途 | Hex（暗 → 亮） |
| :--- | :--- | :--- |
| Umber | 通用描边 / 阴影 | `#241814` `#3B2621` `#5A3D30` |
| Hearth | 外围背景 / 黑暗遮罩 | `#1A1210` `#2B1D19` |
| Floor | 地面（**偏暗、低对比、低饱和**） | `#3F352F` `#4B3F37` `#574A40` `#645548` |
| Wall | 墙体 / 木梁 | `#4A352A` `#63483A` `#7D5D49` `#9A7658` |
| Moss | 青苔（暗、低饱和，避免和哥布林撞色） | `#3A4630` `#4D5C3B` |
| Ember | 火光 / 金币 / 暴击金 | `#B8482E` `#E07A3A` `#F5A84A` `#FFD166` `#FFF1B8` |
| Parchment | UI 羊皮纸 / 字形填充 | `#7A5638` `#B8946A` `#DFC9A4` `#F4E6CC` |
| Skin | 肤色 | `#7A4B3A` `#B87A5C` `#E8B48E` `#F7D6B5` |
| Knight | 骑士蓝 | `#2C4466` `#4F81BD` `#93BCE6` |
| Mage | 法师紫 | `#4E3366` `#8E62AE` `#C9A2E0` |
| Ranger | 游侠绿 | `#2E5A3E` `#4F9460` `#96CF86` |
| Ice | 冰冻 / 时缓 / 声波弹 | `#34506A` `#5F94B8` `#A9D8EC` `#E4F6FA` |
| Slime | 史莱姆青 | `#2D6B6E` `#4FAFAE` `#9BE0D8` |
| Goblin | 哥布林亮草绿 | `#4F7A2A` `#8DBF45` `#CFE88A` |
| Straw | 稻草黄 | `#7A5A2A` `#C2973F` `#E8C877` |
| Bone | 骨白 / 皇冠底 | `#9A8E7C` `#CFC4AE` `#EFE8D8` |
| Crimson | 血条 / Boss / 警示 | `#6A2430` `#A8383E` `#D9584E` `#F08A6E` |
| Flash | 受击闪白 | `#FFF8E7` |

### 4.3 素材来源与管线

| 类别 | 来源 | 处理方式 |
| :--- | :--- | :--- |
| 英雄 ×3、哥布林、史莱姆类、Boss 基底（大恶魔类）、武器 | **0x72 DungeonTileset II**（itch.io，CC0）；备选 **Kenney Tiny Dungeon**（CC0） | `recolor-sprite.mjs` 按色阶映射到调色板；保留包内的 4 帧待机 / 奔跑动画 |
| 地砖 ×3、墙顶 / 墙面、火把（含 3 帧火苗）、羊皮纸九宫格气泡与面板、卡牌图标 ×5、红心、金币、麦克风 | `scripts/gen-assets.mjs` 代码生成 | 直接用调色板色值绘制 |
| 稻草人精英（32×32） | 代码生成（稻草人本身就是简单几何造型：十字木架 + 麻袋头 + 补丁） | 同上 |
| 哥布林的「杠」（16×4）、Boss 皇冠 / 披风叠加件 | 代码生成 | 作为挂件叠加在精灵上 |
| 光圈阶梯渐变、粒子方块 | 代码生成 | 同上 |
| 大厅营火插画、标题 Logo、海报边框（**可延后**） | AI 生图作为草稿 | 高分辨率生成 → 最近邻缩放 → 调色板量化 → 人工清理杂点；必须通过 `check-palette` |

> ⚠️ **需要用户手动操作**：itch.io 素材需在浏览器里手动下载，解压到 `art-src/0x72/`，并在 `art-src/LICENSES.md` 中记录来源和许可。阶段 0 的第一步就是确认许可确为 CC0，以及包内实际包含哪些精灵（缺的部分改用代码生成或备选包补齐）。

**`recolor-sprite.mjs` 算法（色阶 → 色阶，不逐像素找最近色）**：
1. 读取精灵的全部不透明颜色，按色相分组，组内按亮度排序，得到"源色阶"；
2. 按 `art-src/recolor-map.json` 为每组指定目标色阶（例如骑士盔甲 → Knight 或 Bone，皮肤 → Skin），按亮度名次一一对应（源色阶比目标长时等比合并）；
3. 原图中最暗的描边色统一映射为 Umber `#3B2621`；
4. Alpha 二值化（> 0.5 → 不透明，否则全透明）；
5. 输出到 `public/assets/`，并自动运行 `check-palette`。

### 4.4 精灵规格

| 类别 | 尺寸 | 锚点 | 备注 |
| :--- | :---: | :---: | :--- |
| 地砖 / 墙 | 16×16 | (0, 0) | 必须无缝平铺；地砖 3 种变体（普通 / 裂纹 / 青苔） |
| 英雄 | 约 16×28（以素材实际尺寸为准） | (0.5, 0.95) | 4 帧待机 + 4 帧奔跑，每帧 100ms |
| 武器 | 以素材实际尺寸为准 | 握柄处 | 朝右，运行时旋转指向目标 |
| 小怪 | 16×16 | (0.5, 0.95) | |
| 精英 | 32×32 | (0.5, 0.95) | |
| Boss | 32×36 + 叠加件 | (0.5, 0.95) | 体量感靠脚底大阴影、护盾光环、血条和镜头震动来营造（64px 定制 Boss 放到 V1.1） |
| 图标 | 16×16（卡牌图标 24×24） | (0.5, 0.5) | |

### 4.5 可读性：三层明度
1. **地面层**：Floor 色阶，最暗、最低对比；
2. **角色层**：中高明度 + Umber 描边 + 脚底阴影（Umber，alpha 0.35 椭圆）；
3. **弹幕层**：Ice 亮色（声波弹）、Parchment 白 / Ember 金（字弹）、金币，是全屏最亮、饱和度最高的元素。

* **敌我规则**：友方弹幕只用冷亮色或白 / 金；敌人身上不出现 Ice 亮色。
* **灰度检查**：调试快捷键 `G` 给整个舞台加去饱和滤镜，三层必须一眼可分。这一条写进每个阶段的验收标准。

### 4.6 签名视觉
* **言灵之光**：见 §3.5。实现方式：`LightingSystem` 每帧在一张 RenderTexture 上铺满暗色，用 `erase` 混合模式盖上英雄 / 火把的阶梯光圈贴图，再叠加到世界层之上；火把另外叠一层 `add` 混合的暖橙光晕（alpha `0.14 + sin(t·7) · 0.03`）。
* **文字即弹药**：字弹（§3.2）；陨石表面用 BitmapText 刻着触发原话；气泡破防时每个字变成独立粒子飞散；海报以金句大字为视觉主体。
* **主题双关**：哥布林真的扛着一根杠；史莱姆会复读；稻草人代表稻草人谬误。

### 4.7 程序化动效参数
* **待机 / 移动**：优先播放素材自带帧动画；无帧动画的精灵（稻草人、Boss 叠加件）用正弦挤压拉伸：`scaleY = 1 + sin(t·14)·0.08`、`scaleX = 1 − sin(t·14)·0.06`。
* **受击**：Flash 色闪白 80ms + 沿受击方向击退（阻尼衰减）+ 4–6 颗主色 2×2 方块。
* **暴击**：顿帧 40ms + 镜头衰减震动 3–6px（180ms）+ 金色伤害数字（放大 1.35 后弹回）。
* **伤害数字合并**：同一目标 150ms 内的伤害合并成一个数字，防止满屏数字。
* **蓄力释放**：顿帧 65ms + 金色环形波纹 + 震动 6px。
* **破防**：气泡逐字飞散 + 怪物头顶冒出旋转的问号像素。

### 4.8 字体与游戏内文字
* **字体**：Fusion Pixel 12px（中 / 英 / 日字形齐全）用于气泡、字幕、字弹；Fusion Pixel 8px 用于伤害数字、HUD 小字和英文字弹。
* **Pixi 内文字一律用 BitmapText**（动态生成字形，`resolution: 1`，字形纹理 `nearest`）。字号严格等于字体的设计字号，坐标取整。若字形边缘出现半透明像素，对字形纹理做 alpha 二值化。
* **气泡**：九宫格羊皮纸框 + 指向怪物的小尾巴；单行最多 10 个中文字，最多 2 行；跟随世界坐标，不超出屏幕，相互之间不严重重叠。

### 4.9 HUD 布局（游戏像素坐标，React 叠层）

| 区域 | 位置与尺寸 | 内容 |
| :--- | :--- | :--- |
| 左上 | (8, 8)，128×32 | 像素红心血条、金币数；Topic 模式下显示波次和议题标题 |
| 右上 | 64×20 | 设置、暂停、调试按钮（像素 PNG 图标，**禁止矢量图标**） |
| 底部中央 | 宽 300、高 28，距底 8 | 羊皮纸字幕条（实时字幕 + 声波格） |
| 字幕条上方 | 宽 300、高 14 | **话题火种**：沉默 ≥ 4s 时淡入一条提示，沉默期间每 6s 换一条；开口即淡出。Topic 模式改为反驳提示（"试着反驳：……"） |
| 底部左侧 | 宽 80、高 10 | 灵感槽（标注 `Space 思考`；持有屏息咏唱时变金色） |
| 底部右侧 | 3 × (28×36) + 开关 | 大招卡槽（`1/2/3` 角标 + 原话小字）+ 自动释放开关 |
| 全屏居中 | — | 三选一升级面板、Wow 卡片飞入动画 |

### 4.10 音频
* **`AudioSynth`（Web Audio 程序化 8-bit 音效）**：`bolt_tick`（声波弹，极短、音量很小）、`word_pop`（字弹）、`crit_boom`、`charge_release`、`hit_soft`、`coin_pick`、`bubble_pop`、`shield_break`、`card_drop`、`meteor_impact`、`freeze_wave`、`storm_loop`、`player_hurt`、`level_up`、`pick_confirm`。
* **`BgmPlayer`**：`public/audio/bgm_lobby.ogg`、`bgm_battle.ogg`（CC0，例如来自 OpenGameArt；在 `LICENSES.md` 中记录来源）；Boss 战时战斗曲播放速度提高到 1.05×。
* **总线**：`SFX / BGM → Master LowPass（常态 16kHz / 时缓 800Hz）→ 输出`。
* **说话时压低音量**：VAD 处于说话状态时，BGM 降低 8dB、音效降低 4dB（过渡 120ms），这样既不盖过玩家声音，也能减少回声。

---

## 5. 技术架构

### 5.1 技术栈
* Next.js 15+（App Router，`output: 'standalone'`）+ React 19 + TypeScript（`strict: true`）
* PixiJS v8、Zustand、Tailwind CSS v4、Zod
* 依赖：`pixi.js`、`zustand`、`zod`；开发依赖：`pngjs`、`vitest`
* **移除** `lz-string`（v2 公式不再使用）
* **禁止**：`lucide-react` 或任何矢量图标进入游戏 HUD；`html2canvas`

### 5.2 解耦红线（沿用 v1，补充第 4 条）
1. 游戏循环代码放在 `src/game/`，纯 TypeScript，不依赖 React Hook。
2. 高频数据（坐标、子弹、粒子）只存在于 `GameEngine` 内存；Zustand 只接收低频 UI 快照（≤ 15Hz 或事件驱动）。
3. 所有游戏内计时都乘以 `effectiveDt = rawDt × timeScale`；顿帧只暂停实体逻辑，镜头震动和 UI 照常衰减。
4. **语音、AI 与游戏之间只通过类型化事件总线通信**（`utterance:final`、`voice:onset`、`ai:wow`、`ai:bubble`、`bubble:broken`……），便于用 Mock 驱动和写测试。

### 5.3 环境变量（`.env.example`）
```env
# === SiliconFlow（STT + LLM 共用一个 Key）===
SILICONFLOW_API_KEY=
# 国内站 https://api.siliconflow.cn/v1；国际站 https://api.siliconflow.com/v1（国际站需单独注册 Key）
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1
STT_MODEL=FunAudioLLM/SenseVoiceSmall
# 快模型：抬杠气泡 + Wow 判定（调用频繁）
LLM_MODEL_FAST=Qwen/Qwen2.5-14B-Instruct
# 强模型：Topic 论点生成 + 局后总结（调用少）
LLM_MODEL_SMART=deepseek-ai/DeepSeek-V3
# ↑ 模型名仅为示例：开工前到 SiliconFlow 模型广场核对是否仍在提供及价格，优先选择同价位的新一代模型

# === 运行时 ===
NEXT_PUBLIC_DEFAULT_LOCALE=zh-CN
NEXT_PUBLIC_ENABLE_DEBUG_INPUT=true
NEXT_PUBLIC_ENABLE_JA=false

# === 成本风控（按 IP 分别限流）===
STT_RATE_LIMIT_PER_MIN=60
LLM_RATE_LIMIT_PER_MIN=20
DAILY_AI_BUDGET_CALLS=3000
```

### 5.4 目录结构
```text
/
├── art-src/                          # 原始 CC0 素材（用户手动下载）
│   ├── 0x72/
│   ├── recolor-map.json              # 每个精灵的色阶映射配置
│   └── LICENSES.md                   # 所有外部素材 / 音乐 / 字体的来源与许可
├── scripts/
│   ├── gen-assets.mjs                # 代码生成：地砖/墙/火把/九宫格/图标/稻草人/杠/皇冠/光圈
│   ├── recolor-sprite.mjs            # CC0 精灵色阶映射 → public/assets
│   └── check-palette.mjs             # 校验所有 PNG：颜色 ∈ 调色板、无半透明像素
├── public/
│   ├── assets/{tiles,heroes,weapons,monsters,ui,fx}/
│   ├── audio/                        # bgm_lobby.ogg, bgm_battle.ogg
│   ├── fonts/                        # Fusion Pixel 8px / 12px
│   └── worklets/vad-processor.js     # AudioWorklet：16kHz 降采样 + 10ms 帧 RMS
├── src/
│   ├── app/
│   │   ├── layout.tsx / page.tsx     # 阶段容器：lobby | tutorial | playing | summary
│   │   ├── dev/style/page.tsx        # 仅开发环境：美术样张 + 色板 + 灰度开关
│   │   └── api/{stt,analyze,topic-prep,summary}/route.ts
│   ├── game/
│   │   ├── core/{types,constants,palette,events,Viewport,AssetLoader,AudioSynth,BgmPlayer,GameEngine}.ts
│   │   ├── map/DungeonRoom.ts
│   │   ├── entities/{Player,Monster,VoiceBolt,WordBullet,Coin}.ts
│   │   └── systems/
│   │       ├── AutoMoveSystem.ts     # 风筝走位、边界推力、避开 HUD 安全区和 Boss 预警区
│   │       ├── TargetingSystem.ts    # 字弹分配（反驳目标优先 → 按血量分配防溢出）
│   │       ├── CombatSystem.ts       # 伤害、暴击、被动、护体、嘴硬/破防
│   │       ├── WaveSystem.ts         # 教学 / 无尽 / Topic 波次与 Boss
│   │       ├── UpgradeSystem.ts      # 三选一卡池与叠层
│   │       ├── LightingSystem.ts     # 言灵之光
│   │       ├── FxSystem.ts           # 粒子池、伤害数字合并、陨石/冰冻/风暴、震动、暗角
│   │       ├── BubbleLayer.ts        # 气泡布局、防重叠、逐字破碎
│   │       ├── TutorialDirector.ts   # 教学房脚本
│   │       └── Telemetry.ts          # 延迟/射速/字弹数/Wow 次数统计，F3 面板 + 导出试玩日志
│   ├── voice/{types,VadEngine,OnsetDetector,wavEncoder,VadRestSttProvider,MockTextVoiceProvider,WebSpeechProvider,MicMeter}.ts
│   ├── combat-math/{density,fillers,keywordMatch,localWow}.ts + __tests__/
│   ├── ai/{AIProvider,schemas,prompts,fallbacks,rateLimit}.ts
│   ├── config/{characters,monsters,cards,upgrades,topics,sparks}.ts   # sparks = 话题火种库
│   ├── locales/{types,zh-CN,en-US,ja-JP}.ts
│   ├── store/{useGameStore,useMetaStore}.ts
│   ├── utils/exportPoster.ts
│   └── components/{LobbyView,BattleHUD,UpgradePicker,DebugVoiceBar,TelemetryOverlay,MicPermissionGuide,SummaryView,SettingsModal}.tsx
├── Dockerfile                        # standalone 镜像（香港 VPS 部署用）
└── README.md
```

---

## 6. 语音管线规格

### 6.1 统一接口（`src/voice/types.ts`）
```ts
export type VoiceState = 'idle' | 'listening' | 'speaking' | 'paused_focus' | 'charging' | 'picking' | 'error';

export interface UtteranceResult {
  id: string;
  seq: number;              // 切段序号；结果可能乱序返回，仅用于日志和字幕排序
  text: string;
  durationMs: number;
  isCharged: boolean;
  chargeSec: number;
  sttLatencyMs: number;     // 从切段结束到收到结果
  source: 'stt' | 'mock' | 'webspeech';
}

export interface VoiceProvider {
  start(locale: LocaleCode): Promise<void>;
  stop(): void;
  setMode(mode: 'active' | 'paused_focus' | 'charging' | 'picking'): void;
  flushCharge(): Promise<void>;
  getLevel(): number;                          // 0~1 平滑音量
  on(evt: 'onset', cb: () => void): void;      // 驱动声波弹
  on(evt: 'speaking', cb: (s: boolean) => void): void;
  on(evt: 'utterance', cb: (u: UtteranceResult) => void): void;
  on(evt: 'error', cb: (e: VoiceError) => void): void;
}
```

### 6.2 采集与 VAD（`VadEngine.ts` + `vad-processor.js`）
* `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })` → `AudioWorkletNode`：降采样到 16kHz，每 10ms 一帧（160 个采样点）连同 RMS 发给主线程。
* **自适应底噪**：只在非说话帧上更新指数移动平均（`α = 0.02`）；开口阈值 = `max(0.015, noiseFloor × 2.6)`。
* **开口**：连续 3 帧（30ms）高于阈值；切段时自动向前补 **200ms 前置缓冲**，避免吃掉第一个辅音。
* **切段**（`active` 模式）：静音 ≥ 450ms，或单段 ≥ 5s（此时在之后 300ms 内找能量最低的帧切开，避免切在字中间）；丢弃 < 300ms 的片段。
* **回声防护**：`AudioSynth` 每次播放较响的音效时通知 VAD，接下来 150ms 内开口阈值 ×1.8；大厅提示推荐佩戴耳机。
* **各模式行为**：`paused_focus` 只维护 300ms 预录环形缓冲；`charging` 持续累积（上限 12s）；`picking` 正常切段，但识别结果交给选卡逻辑，不进入战斗。

### 6.3 音节起始检测（`OnsetDetector.ts`，驱动声波弹）
* 只在说话状态下运行；对 RMS 包络做 30ms 平滑。
* 判定条件：当前值 > 最近 80ms 内最小值 × 1.35，且高于开口阈值，且距上一次起始点 ≥ 120ms。
* 每个起始点发出 `onset` 事件，由 `CombatSystem` 按职业射速上限节流。

### 6.4 上传与容错（`VadRestSttProvider.ts`）
* 前端编码为 16kHz / 16-bit / 单声道 WAV（5s 约 160KB），`POST /api/stt`（FormData：`audio`、`locale`）。
* 并发上限 2，超时 5s；结果按到达顺序处理（不等前面的段）。
* 失败时只在 HUD 角落轻提示，**绝不中断游戏**（声波弹不受影响）；连续 3 次失败时提示"可展开文本模拟或填写 BYOK"。
* 识别结果为空，或清洗后只剩语气词 → 静默丢弃（STT 在噪声上常输出"嗯""。"）。

### 6.5 `/api/stt`
* 校验 `audio ≤ 2MB`；按 `STT_RATE_LIMIT_PER_MIN` 限流；BYOK 从请求头 `x-ai-api-key` / `x-ai-base-url` 读取（不落盘、不打印日志）。
* 调用 `${baseUrl}/audio/transcriptions`（`model = STT_MODEL`），服务端用 `stripSenseVoiceTags` 清洗（前端再清洗一次兜底）：
  ```ts
  export const stripSenseVoiceTags = (raw: string) => raw.replace(/<\|[^|]*\|>/g, '').trim();
  ```
* 无 Key 或上游报错时返回 `{ ok: false, error: 'STT_UNAVAILABLE' }`。

### 6.6 `MockTextVoiceProvider`
* 底部可折叠的文本输入条（`Shift + D` 呼出）。回车后**模拟真实时序**：按每秒 4 个音节的速度触发 `onset`（字数 ÷ 4 秒），之后延迟 `mockLatencyMs`（默认 600ms，自动化测试时设为 0）再发出 `utterance`。
* 快捷按钮：`普通短句` / `长句暴击` / `废话句` / `复读上一句` / `反驳当前气泡`（自动带上当前气泡的一个关键词）。
* 按住 Space 且持有屏息咏唱时，输入内容进入蓄力队列，松开时合并为一次蓄力发言。

---

## 7. 异步 AI 规格

### 7.1 `/api/analyze`（快模型）
* **触发**：累计 2–3 句新发言，或距上次请求 ≥ 6s 且有新发言；同一时间最多 1 个请求在途；超时 6s。
* **请求**：
  ```json
  {
    "mode": "endless",
    "topic": null,
    "language": "zh-CN",
    "recentUtterances": [{ "id": "u_07", "text": "我觉得甜豆花才是早餐的灵魂，咸的更像汤" }],
    "activeBubbles": [{ "id": "b_03", "text": "咸豆花配油条才叫绝配！" }],
    "bossQuestion": null,
    "wowOnCooldown": false
  }
  ```
* **响应（Zod）**：
  ```ts
  const AnalyzeResponseSchema = z.object({
    wow: z.object({
      triggered: z.boolean(),
      utteranceId: z.string().default(''),
      wowType: z.enum(['ANALOGY', 'REBUTTAL', 'HUMOR', 'INSIGHT', 'STORY', 'NONE']).default('NONE'),
      score: z.number().int().min(0).max(5).default(0),
      quoteSnippet: z.string().max(24).default(''),   // 必须是原话的子串
      comment: z.string().max(40).default(''),        // 一句话点评，用于卡片和战报
    }),
    rebuttal: z.object({
      text: z.string().max(40),
      tone: z.enum(['sassy', 'curious', 'logic']).default('sassy'),
      counterKeywords: z.array(z.string().max(8)).min(3).max(6),
    }).nullable(),
    strawman: z.object({                              // 仅当请求标记需要稻草人时返回
      text: z.string().max(40),
      counterKeywords: z.array(z.string().max(8)).min(3).max(6),
    }).nullable().default(null),
    countersTargets: z.array(z.string()).default([]), // 被本批发言有效反驳的气泡 ID，Boss 用 "boss"
  });
  ```
* **服务端后处理**：`quoteSnippet` 若不是原话子串，就截取原话前 12 个字代替；`wowOnCooldown = true` 时强制 `triggered = false`（只保留类型用于战报统计）；校验失败 → 走本地兜底。
* **Prompt 要点**（`prompts.ts`，中 / 英双版本）：
  * Wow 判定标准严格，附正例和反例；语气词、复读、报菜名一律不给 Wow；`score` 用 1–5 打分并给出锚点说明。
  * 抬杠气泡要荒诞、好笑、和玩家刚说的话直接相关，长度不超过 `aiBubbleLimitHint`。
  * `counterKeywords` 是**反驳这句话时自然会说出口的词**（对立概念、关键名词、常见同义词），中文 1–4 字、英文单个单词。
  * 输出语言与玩家语言一致；只输出 JSON。

### 7.2 `/api/topic-prep`（强模型）
* 选择议题后立即调用；超时 4s 直接使用静态库，**开局零等待**。
* 返回：6 条反方论点 `{ text, counterKeywords[] }` + Boss 三阶段追问 `{ line, counterKeywords[] }`。
* `fallbacks.ts` 内置：6 个议题 × 中 / 英的完整静态数据；无尽模式抬杠句库（每种语言 ≥ 40 条，每条带关键词）；稻草人模板。

### 7.3 `/api/summary`（强模型）
* 输入：战绩、全部有效发言（截断到 3000 字）、Wow 列表、破防次数。
* 输出：`{ grade: 'S'|'A'|'B'|'C', comment: string(≤60), highlightIds: string[](≤3) }`。
* **本地兜底评级**：`分数 = 击杀 × 0.5 + 平均新信息占比 × 40 + Wow 次数 × 12 + 破防次数 × 6`（Topic 通关 +20），按阈值分为 S / A / B / C。

### 7.4 Provider、限流与 BYOK
* `AIProvider.ts`：OpenAI 兼容客户端，`response_format: json_object`；请求头中的 BYOK 优先于服务端 Key。
* `rateLimit.ts`：内存滑动窗口，STT 与 LLM 分开计数 + 全局每日调用熔断；使用 BYOK 的请求不计入全局预算（仍按 IP 限流）。注释中说明大流量时可替换为 Upstash Redis。
* `SettingsModal`：可填写 `apiKey / baseUrl / llmModelFast / llmModelSmart / sttModel`，只存在 `localStorage`。

---

## 8. 分阶段实施清单

> **通用规则**：每个阶段结束时必须通过 `npm run typecheck && npm run lint && npm run test && npm run build`，然后逐项汇报验收清单。每个阶段都要通过灰度检查（`G` 键）。

```mermaid
flowchart LR
    S0["阶段 0：美术样张"] --> S1["阶段 1：战斗手感"]
    S1 --> S2["阶段 2：真实语音"]
    S2 --> G{"手感关口"}
    G -->|"通过"| S3["阶段 3：AI 大脑与双模式"]
    G -->|"不通过"| S1
    S3 --> S4["阶段 4：引导 / 构筑 / 大厅"]
    S4 --> S5["阶段 5：战报 / 打磨 / 部署"]
```

---

### 阶段 0：工程初始化与美术样张

* **目标**：在写任何战斗逻辑之前，先把"这个游戏长什么样"定下来。
* **前置（用户操作）**：下载 0x72 DungeonTileset II（或备选包）解压到 `art-src/0x72/`；下载 Fusion Pixel 8px / 12px 字体和 2 首 CC0 BGM。
* **产出**：项目骨架（Next.js、TS strict、Tailwind、Vitest、ESLint、`.env.example`）；`src/game/core/palette.ts`；`scripts/{gen-assets,recolor-sprite,check-palette}.mjs`；`art-src/{recolor-map.json,LICENSES.md}`；`src/game/core/Viewport.ts`；`/dev/style` 样张页面。
* **任务**：
  1. 初始化工程，安装依赖，配置 `npm run typecheck / lint / test / build / assets`。
  2. 确认素材许可，列出包内可用精灵清单，写入 `LICENSES.md`。
  3. 实现 `gen-assets.mjs`：地砖 ×3、墙顶 / 墙面、火把 3 帧、九宫格气泡与面板、卡牌图标 ×5、红心（满 / 空）、金币、麦克风、稻草人 32×32、杠 16×4、皇冠 / 披风叠加件、4 级阶梯光圈。
  4. 实现 `recolor-sprite.mjs`，处理英雄 ×3、哥布林、史莱姆、Boss 基底、武器 ×3。
  5. 实现 `check-palette.mjs`，接入 `npm run assets`（生成 → 重着色 → 校验）。
  6. 实现整数缩放 `Viewport` 与 `--px` CSS 变量。
  7. 在 `/dev/style` 用 PixiJS 拼出一张**静态战斗样张**：房间 + 6 盏火把 + 言灵之光遮罩 + 英雄 + 5 只怪（含 1 只稻草人和 1 只扛杠哥布林）+ 2 个气泡（中 / 英各一）+ 一串静止的字弹 + HUD 样稿；页面同时展示色板色块和灰度开关。
* **验收**：
  - [ ] `npm run assets` 一键生成全部 PNG，`check-palette` 零违规；
  - [ ] 1280×720（2×）、1920×1080（3×）、1440×900（2×，四周有暗色外围）下像素锐利、大小一致；
  - [ ] 灰度模式下地面 / 角色 / 弹幕三层清晰可分；哥布林站在青苔砖上依然醒目；
  - [ ] 中英文气泡文字锐利无糊边，单行 10 个中文字不超出气泡；
  - [ ] **用户确认样张后才能进入阶段 1**（Hex 微调在这一步完成）。
* **不做**：任何游戏逻辑、语音、AI。

---

### 阶段 1：战斗舞台与双层伤害手感（Mock 驱动）

* **目标**：不接麦克风，用 Mock 先把"说话开火"的爽感做出来。
* **产出**：`GameEngine`、`DungeonRoom`、全部实体、`AutoMove / Targeting / Combat / Fx / Lighting` 系统、`AudioSynth`、`events.ts`、`density.ts` + `fillers.ts` + 单元测试、`MockTextVoiceProvider`、`DebugVoiceBar`、`Telemetry` + `TelemetryOverlay`（F3）、`config/{characters,monsters}.ts`、`useGameStore`。
* **任务**：
  1. 引擎主循环：`timeScale`、顿帧、镜头震动、事件总线、≤ 15Hz 的 UI 快照。
  2. 房间渲染（地砖变体随机、墙、火把动画与光晕、琥珀浮尘 16 颗）+ 言灵之光（音量先由 Mock 模拟）。
  3. `AutoMoveSystem`：远离最近威胁、向空旷处移动、边界软推力、避开 HUD 安全区、0.6s 受击无敌。
  4. 完成 `density.ts` v2 及 §3.3-C 的全部单元测试。
  5. 声波弹（由 Mock 的模拟音节驱动，另加调试键：按住 `V` 模拟说话）+ 字弹（字形吐出、目标分配、防溢出、暴击变金）。
  6. 三职业武器、弹道差异 + 骑士 / 游侠被动（法师被动依赖 Wow，放到阶段 3）。
  7. 临时无尽刷怪（固定速率，用于测手感）、受击三件套、金币掉落与吸附、伤害数字合并、全部基础音效。
  8. 言灵护体（以 Mock 的"说话中"状态为准）。
  9. F3 面板：FPS、实体数量、声波弹每秒发数、每句字弹数、新信息占比。
* **验收**：
  - [ ] Mock 发送一句话：声波弹立即出现，约 600ms 后字弹从头顶依次吐出；
  - [ ] 废话句 ≤ 1 颗字弹；长句 ≥ 6 颗并暴击（金字 + 顿帧 + 震动）；复读同一句明显变弱；
  - [ ] 字弹按血量分配给多只怪，不出现"10 颗字弹全砸在一只史莱姆上"；
  - [ ] 三职业手感差异明显（扇形斩 / 追踪星爆 / 直线穿透）；
  - [ ] 同屏 36 怪 + 满屏字弹 ≥ 55 FPS；
  - [ ] 灰度检查通过。
* **不做**：真实麦克风、AI、Space、大厅。

---

### 阶段 2：真实语音管线、Space 时缓与话题火种

* **目标**：接入真实麦克风，在国内外网络下都能"开口即开火"。
* **产出**：`vad-processor.js`、`VadEngine`、`OnsetDetector`、`wavEncoder`、`VadRestSttProvider`、`WebSpeechProvider`（可选，默认不启用）、`MicMeter`、`/api/stt`、`rateLimit.ts`（STT 部分）、`BgmPlayer`、`config/sparks.ts`、`BattleHUD` 基础版、`locales/*`。
* **任务**：
  1. 按 §6.2–6.5 实现 AudioWorklet 采集、自适应底噪、200ms 前置缓冲、切段、音节起始检测、回声防护、并发与超时。
  2. `/api/stt`：调用 SenseVoice、清洗标签、BYOK、独立限流、无 Key 时优雅降级。
  3. 接入 BGM，实现说话时自动压低音量（同时用来测回声防护）。
  4. 完整的 Space 状态机（`FOCUS_PAUSED` 含 300ms 预录、`FOCUS_CHARGING` 蓄力；屏息咏唱先用调试开关解锁）+ 冷蓝暗角 + 低通滤波。
  5. `BattleHUD` 基础版：字幕条 + 声波格、灵感槽、血条金币；话题火种（中 / 英各 ≥ 40 条）。
  6. 麦克风权限被拒或没有设备时，引导切换到文本模拟。
  7. F3 面板增加：VAD 状态、底噪值、STT 延迟 P50 / P90；支持「导出试玩日志」（JSON：每句的时间戳、延迟、字弹数、新信息占比，以及死亡时间）。
* **验收**：
  - [ ] 有 Key：开口后声波弹 ≤ 50ms 出现；STT 延迟 P50 ≤ 1.2s；识别结果中没有 `<|zh|>` 之类的标签；
  - [ ] 外放 BGM 和音效时，不说话就不会触发幽灵攻击（在 MacBook 内置扬声器上实测）；
  - [ ] 松开 Space 的瞬间开口说话，第一个字不丢；
  - [ ] 蓄力 6s 后松开，释放 ≥ 16 颗金色字弹 + 强烈顿帧；
  - [ ] 无 Key 时文本模拟能完整验证以上全部机制（延迟项除外）；
  - [ ] 沉默 4s 后出现话题火种，开口即消失。
* **不做**：AI、气泡、波次、大厅。

---

### 🚦 手感关口（阶段 2 结束后，必须通过才能进入阶段 3）

* **测试方法**：找 5 位玩家（至少 2 位不是开发者），每人用真实麦克风玩 5 分钟临时无尽模式，玩完导出试玩日志，并回答 3 个问题：
  1. 「你觉得是你说话在打怪吗？」（1–5 分）
  2. 「5 分钟后嗓子累吗？」（1–5 分）
  3. 「有没有不知道该说什么的时候？」
* **通过标准**：问题 1 平均 ≥ 4；STT 延迟 P50 ≤ 1.2s；日志显示废话句平均字弹数 < 有效句的 25%；至少 4 人能坚持说满 5 分钟。
* **不通过时的调整方向**：声波弹射速与伤害、切段静音阈值（450 → 350ms）、`unitWeight`、话题火种的出现频率、刷怪速率。调整后重新测试。

---

### 阶段 3：AI 大脑、气泡反驳、Wow Point 与双模式闭环

* **目标**：加入这款游戏最有辨识度的部分——会抬杠的怪、可学习的金句奖励，以及完整的无尽 / Topic 模式。
* **产出**：`ai/*`、`/api/{analyze,topic-prep}`、`combat-math/{keywordMatch,localWow}.ts` + 测试、`BubbleLayer`、`WaveSystem`、`config/{cards,topics}.ts`、卡槽 HUD、临时的开发用开局菜单（选英雄 / 模式 / 议题）。
* **任务**：
  1. `AIProvider`（含 BYOK）、Zod schemas、中英 prompts、`rateLimit`（LLM 部分）、`fallbacks.ts`（6 议题 × 中 / 英 + ≥ 40 条抬杠句 + 稻草人模板，全部带关键词）。
  2. `/api/analyze` 及服务端后处理；前端触发节流、在途请求控制，并丢弃过期结果（对应的气泡已消失时直接忽略）。
  3. `BubbleLayer`：九宫格气泡、2 行换行、同屏上限、防重叠、逐字破碎动画。
  4. 气泡机制：哥布林抬杠 + 嘴硬、史莱姆复读、稻草人谬误；关键词匹配 + AI 判定两条破防通道；破防效果。
  5. Wow 映射表（§3.7）、3 种大招卡 + 2 种 Buff/Debuff 的特效与数值、卡槽（1/2/3、点击、满槽自动释放、自动释放开关）、陨石刻原话、法师被动。
  6. `localWow.ts` 启发式兜底。
  7. `WaveSystem`：无尽（30s 递增、每 90s 稻草人）+ Topic（4 波、Boss 三层护盾、三通道破盾、冲撞预警、召唤、2s 审题时缓）。
  8. `/api/topic-prep`：4s 超时后切换静态库。
  9. **Wow 校准**：准备 30 条标注语料（10 条应触发、20 条不应触发），写一个校准脚本跑当前模型；如果精确率 < 70%，把 analyze 换成强模型或调整 prompt。
* **验收**：
  - [ ] 无尽模式说 2–3 句后，新出现的哥布林顶着相关的抬杠气泡冲过来；说出反驳关键词后当场破防；
  - [ ] 稻草人的气泡确实是在歪曲玩家刚说的话（无 Key 时使用模板）；
  - [ ] Wow 卡片标明类型和原话；同类说法能稳定拿到同类奖励；
  - [ ] Topic 模式能完整打完 4 波；Boss 三条破盾通道都能单独生效；
  - [ ] 去掉 API Key 后零报错，完整通关并能拿到奖励；
  - [ ] Wow 触发频率在试玩日志中约为每 40–60s 一次。
* **不做**：大厅、教学房、三选一、铁匠铺、战报。

---

### 阶段 4：新手引导、局内构筑与营火大厅

* **目标**：补齐从第一次打开到循环游玩的完整流程。
* **产出**：`TutorialDirector`、`UpgradeSystem` + `UpgradePicker`、`config/upgrades.ts`、`LobbyView`、`SettingsModal`、`MicPermissionGuide`、`useMetaStore`。
* **任务**：
  1. 教学房 5 个步骤（§3.9-A），Mock 和真实语音都能走完；首次进入强制，之后可跳过。
  2. 三选一升级：`picking` 语音模式、卡名 / 序号匹配、点击 / 按键兜底、首次必出屏息咏唱、10 张卡与叠层规则（数值类最多 3 级）。
  3. 营火大厅：左侧选英雄（展示待机动画、被动说明、铁匠铺）；右侧选模式 / 议题（含自定义议题输入，无 Key 时置灰）和语言（`ja-JP` 受环境变量控制）；底部音量格测试条 + 「建议佩戴耳机」提示 + 「开始冒险」。
  4. 铁匠铺 Lv.1–5 数值与视觉进化。
  5. `SettingsModal`：BYOK、自动释放、BGM / 音效音量、调试条显示、重玩教学。
  6. `useMetaStore`：金币、武器等级、历史战报（最多 20 条）、设置、教学是否完成；所有 `localStorage` 访问都做 SSR 安全判断和 try/catch。
* **验收**：
  - [ ] 清空 `localStorage` 后首次打开 → 自动进入教学 → 完成后回到大厅，金币 +20；
  - [ ] 念出卡名能选中升级卡（中 / 英都测试）；首次选卡必有屏息咏唱；
  - [ ] 刷新页面后金币、武器等级、设置都保留；
  - [ ] 武器 Lv.3 / Lv.5 视觉变化肉眼可见；
  - [ ] 拒绝麦克风权限时有友好引导，并能一键切换到文本模拟。
* **不做**：战报海报、部署。

---

### 阶段 5：金句战报、打磨与部署

* **目标**：完成传播闭环，达到可对外小范围试玩的 V1.0 状态。
* **产出**：`/api/summary`、`SummaryView`、`exportPoster.ts`、`Dockerfile`、`README.md`。
* **任务**：
  1. `SummaryView`（羊皮纸木框）：模式 / 语言 / 英雄、击杀数、最高单句字弹数、平均新信息占比、破防次数、Topic 评级与 AI 短评、1–3 张 Wow 金句卡（带类型徽章）、本局金币、「再来一局」「回营火升级」。
  2. `exportPoster.ts`：先在 **360×480 的游戏像素画布**上绘制，再以 `imageSmoothingEnabled = false` 放大 3 倍输出 1080×1440 PNG。金句用大号像素字作为视觉主体，并附上游戏网址文字。
  3. 性能与稳定性：连续游玩 10 分钟后检查对象池回收、内存和帧率；检查各视口；全局错误边界；处理 AudioContext 被浏览器挂起后的恢复（标签页切走再切回）。
  4. 部署：`output: 'standalone'` + Dockerfile（国内首选香港 VPS）；Vercel 部署说明（海外，函数区域选 `hkg1` 或 `sin1`）；国内站 / 国际站 `SILICONFLOW_BASE_URL` 切换说明。
  5. README：启动、配置、调试快捷键（`Shift+D` 文本模拟、`F3` 统计面板、`G` 灰度、`V` 模拟说话）、素材替换流程（`npm run assets`）、`LICENSES.md` 说明。
* **验收**：
  - [ ] 完整走通「大厅测麦 → 战斗 → 破防 / Wow / 蓄力 / 大招 / 三选一 → 结算 → 下载锐利海报 → 回营火升级」；
  - [ ] 海报放大查看像素锐利，中文无缺字；
  - [ ] `npm run build` 通过；控制台没有未捕获异常和 Hydration 警告；
  - [ ] Docker 镜像本地运行正常。

---

## 9. 执行守则

1. **逐阶段推进**：每个阶段结束都要跑完整检查命令并汇报验收结果；阶段 0 的样张和手感关口必须等用户确认后才能继续。
2. **像素红线**：禁止 `#000000`、禁止调色板外的颜色、禁止矢量图标进入游戏 HUD、禁止非整数缩放、Pixi 内文字一律用 BitmapText。
3. **无 Key 必须可玩**：教学、无尽、Topic、战报在没有 API Key 时都必须完整可玩。
4. **数值全部写在配置里**：所有数值放在 `src/config/` 和 `src/locales/`，不得在系统代码中写死；手感关口后只改配置。
5. **不过度设计**：第 10 节 Backlog 中的内容明确不做；标注了「可延后」的条目（自定义议题、AI 生成的关键图）在工期紧张时可以推迟。
6. **健壮性**：`localStorage`、AudioContext、麦克风权限、网络请求都要做 SSR 安全判断和 try/catch；任何语音或 AI 故障都不能中断战斗。

---

## 10. V1.1+ Backlog（V1 明确不做）

1. **逻辑谬误怪物图鉴**：红鲱鱼（转移话题、引走火力）、滑坡（地面陷阱）、诉诸权威（给友军加护盾的精英）等。
2. **念卡名释放大招**（语音施放手牌）。
3. **流式 STT**（Deepgram / Whisper 流式接口），把字弹延迟压到 0.5s 以下。
4. 定制 64px Boss 精灵、更多英雄皮肤、大厅插画的正式美术。
5. 开放 `ja-JP` 并完成校准；跨语言新信息系数对齐。
6. 高熵乱码 / 无意义输入由 AI 标记并衰减伤害；Topic 跑题惩罚。
7. 多房间地牢与房间间的选路。
8. 无障碍文本输入模式（在安静场所或为言语障碍玩家提供）。
9. 海报二维码、战报分享页、可选的匿名数据统计。
10. 移动端适配（触屏按住思考、移动端麦克风策略）。
