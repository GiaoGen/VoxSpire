# 《言灵地牢（VoxDungeon）》V1.0 实施文档 · 第三版（v3 · 言灵之树）

> **文档定位**：面向**实施 Agent（Coding Agent）**，可按阶段逐项落地。
> **文档优先级**：本文档 **>** [v2](./voxdungeon_implementation_plan_v2.md) **>** [v1](./voxdungeon_implementation_plan.md) **>** [PRD](./voxdungeon_v1_0_prd.md)。冲突时以本文档为准；PRD 中「表达即战力」「下限低、上限爆炸」的产品愿景仍然有效。
> **本版核心变化**：
> 1. 美术风格从「地牢」改为**森林**，整个游戏发生在**一棵巨树「言灵之树」上**；
> 2. 关卡从单房间波次改为**逐层攀登**：树根 → 树干 → 树冠 → **云顶之战**，靠「藤蔓能量」爬藤进入下一层；
> 3. 无尽模式改为**「自由攀登」**：开局可设时长，时间到可以选择结算、加时或不限时；
> 4. 美术管线**放弃外部精灵包**，改为「AI 概念图 → 自研像素化脚本 → 调色板锁定 → Agent 视觉自检 → 人工确认」。这条管线已做过概念验证，见 §5.1。
>
> 暂定名「言灵地牢」可在后续改名（例如「言灵之树」），本文档不依赖名称。

---

## 目录

1. 设计支柱与体验指标
2. 相对 v2 的变更表
3. 世界与关卡结构：言灵之树
4. 核心战斗规格
5. 美术与视听规范
6. 技术架构
7. 语音管线规格
8. 异步 AI 规格
9. 分阶段实施清单（阶段 0–6 + 手感关口）
10. 执行守则
11. V1.1+ Backlog

---

## 1. 设计支柱与体验指标

### 1.1 五条设计支柱

| # | 支柱 | 含义 | 落到机制上 |
| :---: | :--- | :--- | :--- |
| 1 | **开口即开火** | 玩家一出声，画面上必须立刻有攻击 | 声波弹由本地 VAD 驱动，不等语音识别 |
| 2 | **说得好 > 说得长** | 废话、复读、报数要明显弱于有新信息的话 | 内容单元 + 新信息占比；大伤害留给 Wow 和蓄力 |
| 3 | **奖励可学习** | 玩家能总结出"怎么说会得到什么" | Wow 类型 → 奖励固定映射；反驳关键词当场破防 |
| 4 | **文字即弹药** | 玩家说出的字在画面里是有形的 | 字弹、刻着原话的陨石、碎成字块的气泡、金句海报 |
| 5 | **越说越高** | 说话的成果直接变成"往上爬"的进度 | 藤蔓能量、逐层攀登、高度计、云顶之战 |

### 1.2 体验指标

| 指标 | 目标值 |
| :--- | :--- |
| 开口 → 第一颗声波弹 | **≤ 50ms** |
| 一句话说完 → 字弹飞出（国内网络，P50 / P90） | **≤ 1.2s / ≤ 2.0s** |
| 论战攀登（Topic）单局时长 | **5–7 分钟** |
| 自由攀登默认时长 | **5 分钟**（普通玩家刚好能爬到云顶附近；说得好的玩家能冲进云上层） |
| 每层战斗时长 | **60–90 秒**（不含爬藤和选卡） |
| Wow Point 触发频率 | 约每 40–60 秒 1 次 |
| 废话句的字弹数 | ≤ 1 颗；有信息量的长句 ≥ 6 颗并暴击 |
| 帧率 | 同屏 30 怪 + 满屏字弹下 ≥ 55 FPS（M1 MacBook / 中端 Windows 本，Chrome） |
| 无 API Key | 零报错地完整打完教学、两种模式并导出海报 |

---

## 2. 相对 v2 的变更表

| 模块 | v2 | **v3 定稿** | 原因 |
| :--- | :--- | :--- | :--- |
| **美术风格** | 温暖复古地牢 | **温暖森林**：Q 版角色 × 星露谷式暖色像素；场景是巨树上的各层平台 | 用户定调 |
| **关卡结构** | 单房间波次 | **四层攀登**：树根·回声洞 → 树干·藤廊 → 树冠·叶海 → 云顶；层与层之间爬藤过渡 | 用户定调；"往上爬"本身就是进度反馈 |
| **进入下一层** | 清空一波 | **藤蔓能量**：论战攀登 = 驳倒本层全部论点精英；自由攀登 = 靠说话积攒能量灌满藤蔓（§3.3） | 推进必须来自"说话的质量"，而不是挂机时间 |
| **无尽模式** | 无限波次直到阵亡 | **自由攀登**：可设 3 / 5 / 8 分钟或不限时；时间到弹出「结算 / 再说 2 分钟 / 不限时」；云顶之上还有无限的「云上层」 | 用户提议：总会有人没说完、没说够 |
| **美术来源** | CC0 精灵包 + 代码生成 | **AI 概念图 → 像素化脚本 → 调色板锁定 → 视觉自检 → 人工确认**；只有特效、UI、藤蔓这类简单几何元素用代码生成 | 精灵包只能覆盖一部分素材，风格对不上，新增角色仍需另画；森林风格也没有合适的包 |
| **场景构成** | 16px 瓦片拼房间 | **每层一张 640×360 的完整像素场景图** + 可行走多边形 + 刷怪点配置 | 整图比瓦片更有氛围；AI 管线天然适合出整图 |
| **精灵尺寸** | 16px 网格 | 英雄 32×32 画布、小怪 24×24、精英 40×40、Boss 80×80 | 不再受素材包限制；32px 左右能保留脸部表情（见 §5.1 对比） |
| **调色板** | 58 色地牢色板 | **61 色森林色板**（树皮、树叶、苔藓、藤花、萤火、天空、暮色等色阶） | 配合新风格 |
| **怪物** | 史莱姆 / 哥布林 / 稻草人 / 骷髅领主 | **复读鹦鹉 / 抬杠松鼠 / 稻草人 / 杠精枭王** | 森林化，保留全部双关梗 |
| **英雄** | 言灵骑士 / 秘语织者 / 疾风游侠 | **橡果骑士 / 萤火织者 / 羽叶游侠**（职业、性别、数值不变；名称暂定） | 森林化 |
| **言灵之光** | 单一暗色遮罩 | 遮罩随层变化：树根最暗 → 树干林荫 → 树冠斑驳光 → 云顶云雾（说话驱散云雾） | 每层视觉都不同，机制保持一致 |
| **三选一升级** | 无尽每 60s / Topic 每波之后 | **每爬上一层选一次**（论战攀登 L1–L3 之后，自由攀登每层之后） | 和攀登节奏绑定 |
| **阶段划分** | 0–5 | **0–6**：攀登结构和双模式单独成为一个阶段 | 新结构工作量更大 |

> **沿用 v2 不变**：技术栈、解耦红线、双层伤害、密度公式 v2、Space 时缓状态机、气泡反驳击破、Wow 类型映射、语音管线（AudioWorklet / VAD / 回声防护）、AI 接口与兜底、限流与 BYOK、战报海报、部署方案、手感关口。

---

## 3. 世界与关卡结构：言灵之树

### 3.1 世界观（一句话）
森林中央有一棵会把话语变成力量的巨树「言灵之树」。树上住满了爱抬杠的动物；最顶端的云海上，坐着最能杠的**杠精枭王**。玩家从树下营地出发，一边说话一边往上爬，用言灵驳倒一路上的杠精。

### 3.2 层级设计

| 层 | 名称 | 场景要点 | 光照遮罩（颜色 / 强度） | 环境粒子 | 怪物出场方式 |
| :---: | :--- | :--- | :--- | :--- | :--- |
| L0 | **树下营地**（大厅 / 教学） | 巨树根部的营火、帐篷、木牌；背景是高耸入云的巨树 | Shade `#1F2A22` / 0.25 | 萤火、营火火星 | 教学怪从草丛里跳出来 |
| L1 | **树根·回声洞** | 盘根错节的地下空腔、发光蘑菇、根须围成的平台 | Shade `#141A16` / 0.55 | 孢子光点 | 从根洞里爬出 |
| L2 | **树干·藤廊** | 绕着树干搭建的木栈道和树屋平台、树洞 | Shade `#1F2A22` / 0.35 | 飘落的树皮屑、萤火 | 从平台边缘攀上来 |
| L3 | **树冠·叶海** | 大枝干上的木台，四周是茂密的叶丛（**PoC 场景**，见 §5.1） | Shade `#1F2A22` / 0.15 + 斑驳光斑 | 落叶、萤火 | 从叶丛里跳下 |
| L4 | **云顶** | 树梢穿出云海，云上的木台，四周是蓝天 | 云雾 `#E4F6FA` / 0.25（说话驱散） | 风线、云絮 | 从云里飞来 |
| L5+ | **云上**（仅自由攀登） | 复用云顶场景，通过**调色板替换**依次变成晚霞 → 星夜 → 极光（循环） | Dusk 色阶 / 0.2 | 星屑 | 飞来 |

> 调色板锁定的额外好处：L5+ 的天色变化只需把 Sky 色阶整体替换成 Dusk 色阶，不用重新画图。

### 3.3 推进规则：藤蔓能量

每层平台右侧都有一根**藤蔓**（场景内实物，同时是进度条）。藤蔓长满、顶端开花时，就可以爬到上一层。

#### A. 论战攀登（Topic 模式）
* **进层条件**：**驳倒（击败）本层全部论点精英**。L1 有 2 只、L2 有 2 只、L3 有 3 只，每驳倒一只，藤蔓长一段。
* **压力来源**：精英存活期间，小怪会持续刷新。
* **防卡关**：在同一层超过 150s，剩余精英进入「论点动摇」状态（取消嘴硬、血量 −50%），并提示「它们开始动摇了！」。
* **L4 云顶**：杠精枭王 Boss 战，击败即通关。

#### B. 自由攀登（无尽模式）
* **进层条件**：藤蔓能量灌满。

| 能量来源 | 能量 |
| :--- | :---: |
| 字弹命中 | +1 / 颗 |
| 击杀小怪 / 精英 | +1 / +6 |
| 破防 | +8 |
| 触发 Wow（score 5 为传说级） | +15（传说级 +25） |
| 蓄力释放 | +5 |
| 声波弹 | **不提供能量**（只有说出内容才能往上爬，单纯哼哼、喊叫爬不上去） |

* **各层需求**：L1 120、L2 150、L3 180；L4 云顶为「云顶守卫」战（击败即可继续）；L5 起每层 `200 × 1.08^(n−5)`，每隔 3 层出现一次更强的云顶守卫。所有数值写在配置里，以手感关口的实测为准。
* **云顶守卫**：同样是枭王，但只有 1 层护盾、血量较低，**追问内容由 AI 从玩家本局说过的话里提炼**（"你刚才说 XX，那 YY 怎么解释？"）；无 Key 时用通用模板。

#### C. 爬藤过渡（两种模式通用）
1. 藤蔓满 → 场上剩余小怪惊慌逃离（掉落的金币自动收集）→ 藤蔓开花动画；
2. **爬藤过场 3s**：竖向卷轴，英雄沿藤蔓向上攀爬，树皮背景和叶子做视差滚动；
3. 到达新层：回复 20% 最大生命值 → **三选一升级** → 新层标题卡 2s（如「第二层 · 树干藤廊」）→ 开战。

### 3.4 自由攀登的时长与「时间到」

* **大厅设置**：时长可选 **3 / 5 / 8 分钟 / 不限时**（默认 5 分钟）。
* **计时暂停**：爬藤过场、选卡、云顶守卫战、「时间到」面板期间计时暂停。如果时间在守卫战中耗尽，打完守卫再弹出面板。
* **时间到面板**（游戏暂停，语音或点击都可以选）：

| 选项 | 语音关键词 | 结果 |
| :--- | :--- | :--- |
| **结算** | 结算 / 结束 / end | 进入金句战报 |
| **再说 2 分钟** | 继续 / 再来 / more | 加时 2 分钟，可以反复选择 |
| **不限时** | 不限时 / 说到尽兴 / unlimited | 切换为不限时，直到阵亡或在暂停菜单里主动结算 |

* **任何时候**都可以在暂停菜单里选择「下树结算」。阵亡则直接结算。
* **高度计**：每层记为 30m，层内进度按能量比例折算（例如 L2 能量 50% = 45m）。战报显示「最高攀登高度」，大厅显示个人最佳。

### 3.5 一局的状态机（`RunDirector`）

```mermaid
stateDiagram-v2
    [*] --> LAYER_INTRO
    LAYER_INTRO --> COMBAT: 标题卡 2s
    COMBAT --> VINE_READY: 藤蔓长满
    VINE_READY --> CLIMB: 小怪逃离 + 开花
    CLIMB --> ARRIVE: 爬藤 3s
    ARRIVE --> UPGRADE_PICK: 回复 20% HP
    UPGRADE_PICK --> LAYER_INTRO: 选定升级
    COMBAT --> BOSS: 到达云顶（L4 或每 3 层的云上守卫）
    BOSS --> VICTORY: 论战攀登击败枭王
    BOSS --> VINE_READY: 自由攀登击败守卫
    COMBAT --> TIME_UP: 自由攀登计时归零
    TIME_UP --> COMBAT: 再说 2 分钟 / 不限时
    TIME_UP --> SUMMARY: 结算
    COMBAT --> DEATH: 生命归零
    BOSS --> DEATH: 生命归零
    DEATH --> SUMMARY
    VICTORY --> SUMMARY
```

### 3.6 难度曲线

* **怪物血量系数** = `(1 + 0.25 × 层序号) × (1 + 0.04 × 已进行分钟数)`；**刷怪速率**同理（基础每 1.6s 一只）；同屏上限 30 只。
* **怪物构成**：L1 以鹦鹉为主；L2 起松鼠占比逐步提高；自由攀登中，每层能量达到 50% 时出现一只稻草人（稻草人谬误）。
* **论战攀登精英**：L1 2 只、L2 2 只、L3 3 只，各自携带一条反方论点；小怪按上面的系数持续刷新。

---

## 4. 核心战斗规格

### 4.1 战斗内一句话的流程

```mermaid
flowchart LR
    A["开口"] --> V["本地 VAD：音节起始点"]
    V -->|"0ms"| VB["声波弹：小而快，保底清杂兵"]
    A --> SEG["静音 450ms 切段"]
    SEG --> STT["/api/stt 识别"]
    STT -->|"约 1s"| D["本地分析：内容单元 + 新信息"]
    D --> WB["字弹 + 藤蔓能量"]
    D --> KW["反驳关键词匹配 → 破防"]
    D --> Q["进入异步 AI 队列"]
    Q -->|"1–3s"| AI["Wow 判定 / 新抬杠气泡 / AI 反驳判定"]
```

### 4.2 双层伤害（沿用 v2）

#### A. 声波弹（伤害下限）
* 每检测到一个音节起始点发射 1 颗（§7.3），`BaseAtk × 0.35`，自动瞄准最近敌人；不提供藤蔓能量。
* 职业射速上限：骑士 4 发/秒、法师 6 发/秒、游侠 7 发/秒。
* 在 `FOCUS_PAUSED`、选卡、时间到面板、爬藤过场期间不触发。

#### B. 字弹（伤害主体）
* STT 结果返回后，句子里**去重的内容字 / 词**变成像素字形，从英雄头顶依次吐出（每颗间隔 40ms），每颗伤害 `BaseAtk × bulletDamageMult`。
* **目标分配**：本句命中某只怪的反驳关键词 → 这一句全部字弹优先打它；否则按距离从近到远、按剩余血量依次分配，打死就换下一只；字弹多于敌人时，剩余的回到最近敌人。
* **视觉**：羊皮纸白填充 + 英雄强调色描边；暴击时变金色 `#FFD166` 并带拖尾；命中时碎成 2×2 方块。

#### C. 三位英雄（森林化，数值沿用 v2）

| 英雄（暂定名） | 造型 | HP / BaseAtk | 声波弹 | 字弹 | 被动 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **橡果骑士**（男） | 橡果壳头盔、蓝色叶纹短袍、木质符文剑（PoC 已出图） | 120 / 18 | 短程半月剑气（半径 56px，击退 6px） | 字形汇聚到剑上，以扇形斩出（射程 120px，击退 10px） | **厚积薄发**：高密度暴击时回复 5 HP |
| **萤火织者**（女） | 叶片兜帽、紫色斗篷、挂着萤火虫灯笼的法杖 | 80 / 16 | 追踪萤火 | 追踪字弹，命中后小范围星爆（半径 16px，溅射 50%） | **妙语连珠**：Wow 奖励的 Buff 持续时间与大招伤害 +35% |
| **羽叶游侠**（男） | 锈橙色围巾、羽毛帽、叶片长弓（**主色避开树叶绿**） | 100 / 15 | 高速细针，穿透 1 | 字弹排成一列直线射出，穿透 3 | **唇枪舌剑**：每句有效发言 +1 连击层，满 5 层射出 1 发金羽箭（穿透整条直线，3× BaseAtk） |

### 4.3 密度公式 v2（沿用，完整保留）

```ts
export function analyzeUtterance(rawText, cfg: LocaleConfig, history: NoveltyHistory,
  opts: { isCharged: boolean; chargeSec: number; bulletCapBonus: number }): DensityResult {
  const clean = cfg.removeFillers(stripSenseVoiceTags(rawText));      // 去标签 → 小写 → 删语气词 → 去标点
  const tokens = cfg.tokenize(clean);                                  // 中日按单字，英文按单词
  const contentUnits = dedupe(tokens.filter((t) => !cfg.stopUnits.has(t)));
  if (contentUnits.length < cfg.minValidUnits) return invalidResult(clean);
  const keys = cfg.noveltyKeys(tokens);                                // 中文：字二元组；英文：内容词
  const novel = keys.filter((k) => !history.has(k)).length;
  const noveltyRatio = keys.length === 0 ? 0 : novel / keys.length;
  history.addAll(keys);
  const cap = (opts.isCharged ? 24 : 16) + opts.bulletCapBonus;
  const bulletCount = clamp(Math.round(contentUnits.length * cfg.unitWeight * (0.4 + 0.6 * noveltyRatio)), 1, cap);
  const isCrit = contentUnits.length >= cfg.critUnits && noveltyRatio >= 0.6;
  const chargeBonus = opts.isCharged ? 1.5 + Math.min(opts.chargeSec / 4, 1.5) : 1;
  const bulletDamageMult = 0.55 * (isCrit ? 1.6 : 1) * chargeBonus;
  return { cleanText: clean, contentUnits, noveltyRatio, bulletCount, bulletDamageMult, isValid: true, isCrit };
}
```

**语言配置**：

| 字段 | `zh-CN` | `en-US` | `ja-JP`（预留） |
| :--- | :---: | :---: | :---: |
| `fillers`（示例） | 嗯 / 啊 / 呃 / 那个 / 就是 / 然后 / 我觉得 / 哈哈 / 呵呵 / 对对对 | um / uh / er / like / you know / i mean / so / well / haha | えーと / あの / なんか / まあ |
| `stopUnits`（示例） | 的 了 是 在 也 都 和 与 而 我 你 他 她 它 们 吗 呢 吧 啊 这 那 就 | the a an is are was were be to of in on at and or i you he she it we they this that | の は が を に で と も |
| `unitWeight` | 0.6 | 1.2 | 0.55 |
| `minValidUnits` | 2 | 1 | 2 |
| `critUnits` | 12 | 7 | 12 |
| `maxBubbleUnits` | 10 字（最多 2 行） | 6 词 | 10 字 |
| `pickWords`（选卡用） | 一/二/三、第一/第二/第三 | one/two/three、first/second/third | いち/に/さん |
| `timeUpWords` | 结算/结束、继续/再来、不限时/说到尽兴 | end/finish、more/continue、unlimited | 終わり、続ける、無制限 |

**单元测试基线**（Vitest）：

| 输入（首次说出） | 期望 |
| :--- | :--- |
| `哈哈哈哈哈哈` / `um um um so like you know` | 无效，0 颗字弹 |
| `嗯嗯嗯那个那个就是就是我觉得吧` | ≤ 1 颗 |
| `吃豆花` / `I agree` | 1–2 颗 |
| `今天天气不错` / `the weather is nice today` | 2–4 颗，不暴击 |
| `我觉得甜豆花才是早餐的灵魂，咸的更像汤` | ≥ 6 颗，暴击 |
| `Creativity is about choosing not producing and AI makes choice scarcer` | ≥ 6 颗，暴击 |
| 同一句长句第二次说出 | ≤ 首次的 50%，不暴击 |
| 句子带 SenseVoice 标签 | 结果与无标签时完全相同 |

### 4.4 Space 时缓（沿用 v2）
* `NORMAL 1.0`；`FOCUS_PAUSED / FOCUS_CHARGING 0.2`；`PASSIVE_READ_SLOW 0.25`（精英 / 枭王抛出新论点时自动触发 2s）；选卡、时间到面板 `0`。
* 灵感槽上限 6s，时缓期间每秒消耗 1s；每句有效发言回充 0.8s，暴击额外回充 0.6s。
* `FOCUS_PAUSED`：不施法，但保留 300ms 预录，松开 Space 的瞬间开口不吞字。
* `FOCUS_CHARGING`（需持有「屏息咏唱」）：持续收音（上限 12s），松开时整段识别；字弹上限 24 颗，单颗倍率 × `chargeBonus`，65ms 顿帧，金色波纹。
* 视听：冷蓝暗角（`#34506A`，0.35）+ 低通滤波 16kHz → 800Hz + 底部状态提示。

### 4.5 言灵护体与言灵之光
* **言灵护体**：说话中（或停止说话 300ms 内）受到的伤害 −30%。
* **言灵之光**：每层一张遮罩（颜色和强度见 §3.2），英雄周围挖出光圈：基础半径 72px，说话时按音量最多扩大 48px，连续说话每秒再 +4px（上限 +32px），沉默超过 3s 收缩到 56px；4 级阶梯渐变。L1–L3 是"照亮黑暗"，L4+ 是"驱散云雾"。新怪一律从光圈外出现。

### 4.6 抬杠气泡与反驳击破（森林化）

| 气泡 | 载体 | 机制 | 无 Key 兜底 |
| :--- | :--- | :--- | :--- |
| **抬杠** | 抬杠松鼠 | 「嘴硬」：受到伤害 −50%，直到被反驳 | 本地句库（每条自带关键词） |
| **复读** | 30% 的复读鹦鹉 | 结巴复述玩家上一句（`甜豆花…甜…豆花？`），纯趣味 | 纯本地 |
| **稻草人谬误**（自由攀登） | 稻草人精英 | 嘴硬；AI 故意歪曲玩家刚说的话 | 模板：`所以你是说「{摘要}」全都不对咯？` |
| **反方论点**（论战攀登） | 稻草人精英 | 嘴硬；该议题的反方分论点 | 6 个议题 × 中/英静态库 |
| **枭王追问** | 杠精枭王 / 云顶守卫 | 护盾（§4.9） | 静态库 / 通用模板 |

* **破防的两个通道**：① 下一句话命中任意 `counterKeywords`（中文子串匹配；英文小写后去掉 `s/es/ed/ing` 再比较）；② AI 判定 `countersTargets` 含该气泡。
* **破防效果**：气泡碎成字块 + 眩晕 1.5s + 之后受到伤害 ×2 + 金币 ×3 + 「破防！」飘字。
* **同屏气泡上限**：自由攀登 2 个、论战攀登 3 个。

### 4.7 Wow Point（沿用 v2 映射）

| `wowType` | 奖励 | 效果 |
| :--- | :--- | :--- |
| `ANALOGY` 类比 | 大招卡 **逻辑陨石**（森林版：**刻着原话的巨型橡果**） | 全屏巨额伤害，清空普通杂兵 |
| `REBUTTAL` 反驳 | 减益 **哑口无言** | 8s 全场减速 50% + 易伤 25%；论战攀登中同时视为对枭王的反驳 |
| `HUMOR` 幽默 | 大招卡 **言灵风暴**（森林版：**落叶旋风**） | 3 道旋风绕身 6s，绞杀近身怪并吸取金币 |
| `INSIGHT` 洞见 | 增益 **灵感过载** | 8s 内伤害 ×1.5、字弹数 ×2 |
| `STORY` 具体细节 | 大招卡 **降维打击**（森林版：**霜露冻结**） | 冻结全场 4s，并回满灵感槽 |

* `score ≥ 3` 才触发；`score = 5` 为传说级（效果 +50%，额外掉 10 金币）；两次 Wow 至少间隔 20s。
* 卡片写明类型和原话：`✨ 神类比！「甜豆花才是灵魂」`。
* 手牌最多 3 张；按 `1/2/3` 或点击释放；满槽时自动释放最老的一张；自动释放开关默认关闭。
* **无 Key 时**用本地启发式：暴击句有 30% 概率触发，按关键词判断类型（`像/好比/like` → 类比；`但是/其实/but` → 反驳；含数字、时间、地名 → 细节；其余随机分到洞见或幽默）。

### 4.8 三选一升级（与攀登绑定）
* **时机**：每次爬上新层后（§3.3-C）。论战攀登共 3 次，自由攀登每层 1 次。
* 念出卡名或「一/二/三」选择，也可以点击或按 `1/2/3`；**不设倒计时**。
* 首次选卡时，如果还没有「屏息咏唱」，3 张中必定有它。
* **卡池（10 张，数值类最多叠 3 级）**：屏息咏唱 / 回音（字弹 30% 弹射）/ 长篇大论（蓄力上限 +4s、`chargeBonus` +0.5）/ 金句收藏家（Wow 冷却 20 → 14 → 10 → 8s）/ 声如洪钟（声波弹 +40%）/ 字字珠玑（字弹上限 +4、单颗 +10%）/ 言灵护体+（减伤 30 → 40 → 50 → 60%）/ 灵感泉涌（灵感槽 +2s、回充 +40%）/ 破防专家（破防易伤 ×2 → ×3，并回复 5 HP）/ **藤蔓亲和**（藤蔓能量获取 +20%，替换 v2 的「心灯」）。

### 4.9 怪物与 Boss

| ID | 名称 | 画布尺寸 | HP | 移速 (px/s) | 碰撞伤害 | 金币 | 特性 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `parrot` | 复读鹦鹉 | 24×24 | 20 | 30 | 8 | 1 | 一蹦一跳地移动；30% 带复读气泡 |
| `squirrel` | 抬杠松鼠 | 24×24 | 34 | 42 | 12 | 2 | 肩上扛着一根木杠（"抬杠"）；抬杠气泡 + 嘴硬（PoC 已出图） |
| `scarecrow` | 稻草人（精英） | 40×40 | 95 | 24 | 16 | 6 | 枝条和稻草扎成；稻草人谬误或反方论点 + 嘴硬 |
| `owl_king` | 杠精枭王（Boss） | 80×80 | 420 | 26 | 20 | 50 | 戴学士帽和皇冠的猫头鹰，坐镇云顶 |

* **枭王（论战攀登 L4）**：开场、剩 66%、剩 33% 时各展开一层 80 点护盾，同时抛出一句追问（触发 2s 审题时缓），有护盾时本体免伤。
  * **破盾三通道**：① 伤害磨盾；② 命中追问的反驳关键词直接破盾；③ AI 判定为反驳或触发 `REBUTTAL` 型 Wow，直接破盾并眩晕 2.5s。
  * **俯冲**：每 8s 一次，先有 0.8s 红色预警线，`AutoMoveSystem` 优先躲开。
  * **召唤**：每 12s 召唤 2 只鹦鹉。
* **云顶守卫（自由攀登）**：枭王的较弱版本：HP `300 × 层数系数`，1 层护盾，追问来自玩家本局发言（§8.2）。
* 英雄受击后有 0.6s 无敌时间。
* **铁匠铺**（大厅里树下营地的木匠台）：武器 Lv.1–5，每级 `BaseAtk × 1.12`，升级费用 `[0, 30, 70, 140, 240]` 金币；Lv.3 起字弹带暖金微光，Lv.5 带萤火拖尾。

### 4.10 教学房（L0 树下营地，首次必进，60–90s）

| 步骤 | 提示文案（zh-CN 示例） | 完成条件 |
| :---: | :--- | :--- |
| 1 | 「随便说点什么，比如：你好！」 | 声波弹击杀 3 只鹦鹉 |
| 2 | 「再说一句长一点的话，说说你今天做了什么」 | 一句话打出 ≥ 5 颗字弹 |
| 3 | 「看，藤蔓在长！你说的内容会变成往上爬的力量」 | 藤蔓能量灌满一小段（教学专用的短藤蔓） |
| 4 | 「按住 Space，时间会变慢——这是你的思考时间」 | 时缓持续 ≥ 1s |
| 5 | 「这只松鼠在抬杠！反驳它，试试提到『××』」 | 关键词破防（仅教学时高亮关键词） |
| 6 | 「妙语获得大招卡！按 1 释放，然后爬上藤蔓出发吧」 | 释放大招 → 播放爬藤过场 → 回到大厅 |

完成后获得 20 金币。全程可用文本模拟走完，不依赖 AI。

---

## 5. 美术与视听规范

### 5.1 美术路线与概念验证

#### A. 为什么不用精灵包
精灵包只能解决角色和怪物，场景、UI、特效、Boss 仍然要另外设计；包的风格很难和其他素材统一；以后新增角色时，包里没有的还得重新画。**真正需要的不是一套素材，而是一条能持续产出同风格素材的管线。**

#### B. 为什么 Agent 不能直接"画"像素图
| 方式 | 问题 |
| :--- | :--- |
| Coding Agent 手写像素矩阵 | 相当于闭着眼睛报坐标画画，没有视觉反馈；地砖、图标这类几何图形可以，**带脸和姿态的角色基本画不好** |
| 图像模型直接出"像素风"图 | 只是**看起来像**像素：像素格大小不一、不对齐，边缘模糊，一张图几百上千种颜色，每次生成的角色长得都不一样 |
| 两者结合 | ✅ 图像模型负责**造型和美感**，确定性脚本负责**像素规范**，Agent 负责**看图自检**，人负责**最终拍板** |

#### C. 概念验证（已完成，文件在 [art-poc/](./art-poc/)）
用图像模型生成了 1 个英雄、1 只怪物、1 张树冠战斗场景，再用 [pixelize_poc.py](./art-poc/pixelize_poc.py) 转成真像素，并全部锁定到 61 色森林色板：

| 产出 | 文件 | 结论 |
| :--- | :--- | :--- |
| 合成样张（3× 放大） | [poc_scene_canopy_x3.png](./art-poc/poc_scene_canopy_x3.png) | **场景效果很好**，整图路线可行 |
| 英雄对比 | [poc_hero_compare.png](./art-poc/poc_hero_compare.png) | 左：直接缩小（模糊，489 色）；中：管线 34px 高（锐利，色板内）；右：管线 46px 高（脸更清楚，但有零散杂点） |
| 松鼠 | [poc_squirrel_x10.png](./art-poc/poc_squirrel_x10.png) | 轮廓可读；颜色和木地板接近，**需要可读性规则**（§5.5） |

**验证发现的待改进点**（阶段 0 要解决）：
1. 缩小到 32px 后，细节（橡果壳纹理、眼睛）会丢 → 生成时就要求"大色块、大眼睛、少细节"的造型，并加一道**孤立像素清理**；
2. 管线输出有零散杂点 → 加多数投票滤波，必要时由 Agent 在 10× 预览上逐像素修正；
3. 怪物与地板同为暖棕 → 背景整体压暗一档，怪物使用高饱和色阶并统一外描边。

#### D. 正式管线（`scripts/art/`）

```mermaid
flowchart LR
    SB["风格圣经 + 资产 prompt 表"] --> GEN["图像模型生成高分辨率概念图（纯洋红底）"]
    REF["已确认的英雄图作为参考图"] --> GEN
    GEN --> RAW["art-src/raw/ 缓存原图"]
    RAW --> PX["pixelize：抠底 → 裁切 → 色板吸附 → 众数降采样 → 杂点清理 → 外描边 → alpha 二值化"]
    PX --> CHK["check-palette 自动校验"]
    CHK --> REV["Agent 视觉自检：10× 预览 + 场景合成 + 灰度图"]
    REV -->|"不合格"| GEN
    REV -->|"合格"| HUM["/dev/style 画廊，人工确认"]
    HUM --> PUB["public/assets/"]
```

* **风格圣经**（`art/style-bible.md`）：
  * **统一风格锚点 prompt**（PoC 实际使用版）：`top-down 3/4 view 2D pixel art game asset, chunky clearly visible square pixels, chibi 2-head-tall proportions like Soul Knight, warm cozy hand-crafted palette like Stardew Valley, dark warm-brown outlines (no pure black), flat cel shading with 2-3 tones per color, no gradients, no blur, no anti-aliasing, no text`；
  * 精灵类素材额外要求：`single character, full body, centered, ~70% of frame height, flat solid pure magenta #FF00FF background, no shadow, big readable shapes, large eyes, minimal small details`；
  * 场景类素材额外要求：`center floor mostly empty and low-contrast so characters stand out, 16:9`；
  * 统一光源方向：左上；统一外描边色：`#3B2621`。
* **资产 prompt 表**（`art/assets.json`）：每项写明 `id / type(sprite|bg|tile|icon) / prompt / targetSize / referenceIds / notes`。
* **生成**：任意支持参考图的图像模型都可以（PoC 使用的是 Antigravity 内置的 image-generator / Nano Banana）。生成工具只在开发期使用，游戏运行时不依赖。⚠️ 图像模型有调用配额（PoC 期间就遇到过 429），所以原图必须缓存在 `art-src/raw/`，管线要能断点续跑。
* **一致性手段**：固定风格锚点 + 用已确认的图做参考图 + 统一锁定色板 + 统一描边后处理 + 统一目标尺寸。这五条加起来，就能让不同时间生成的素材看起来出自同一套美术。
* **像素化脚本**：把 PoC 的 Python 版移植为 `scripts/art/pixelize.mjs`（Node + `sharp`），并新增：
  * 孤立像素清理（3×3 多数投票，保留描边）；
  * 背景"压暗一档"选项（每个颜色映射到同色阶的暗一级）；
  * `--grid auto` 选项：评估接入 [unfake.js](https://github.com/jenissimo/unfake.js) 的网格检测，用于模型输出"伪像素图"时按原生网格还原，比重采样更准。
* **新增角色的标准流程**（以后扩展就靠它）：在 `assets.json` 加一条 → 生成（附上已有英雄作参考图）→ `npm run art -- --id hero_xxx` → 自检 → 人工确认。约 10 分钟一个角色，不依赖任何素材包。
* **可选付费增强**：**PixelLab**（原生像素生成，支持 4/8 方向、骨骼动画，提供 MCP 服务器可直接接入 Agent）或 **Retro Diffusion**（Replicate 上的像素专用模型）。如果免费管线做角色动画不理想，再考虑接入。

### 5.2 渲染与缩放（沿用 v2）
* 内部逻辑分辨率 640×360；每层场景图正好 640×360。
* 整数缩放：`scale = max(1, floor(min(vw / 640, vh / 360)))`，多出的区域用 Shade 暗色填充 + 暗角。
* PixiJS v8：`nearest`、`antialias: false`、`roundPixels: true`、`resolution: 1`；CSS `image-rendering: pixelated`。
* React HUD 一律用 `calc(N * var(--px))` 计尺寸。
* **每层配置**（`src/config/layers.ts`）：`walkPolygon`（平台可行走区域多边形）、`spawnPoints`（边缘刷怪点）、`vineAnchor`（藤蔓根部和顶端坐标）、`lightPoints`（发光蘑菇、萤火等固定光源）、`overlay`（遮罩颜色和强度）、`ambient`（环境粒子类型）、`monsterWeights`、`energyRequired`、`elites`。调试键 `P` 可以叠加显示多边形和刷怪点。

### 5.3 森林调色板（61 色，按色阶组织，暗 → 亮）

> **红线**：禁止 `#000000`；所有 PNG 只能使用色板内的颜色（`check-palette.mjs` 自动校验）。运行时的光照和遮罩混色不受此限制。

| 色阶 | 用途 | Hex（暗 → 亮） |
| :--- | :--- | :--- |
| Umber | 通用描边 / 阴影 | `#2A1A14` `#3B2621` `#5A3D30` |
| Shade | 林荫暗部 / 遮罩 / 外围 | `#141A16` `#1F2A22` |
| Bark | 树皮、木平台 | `#3E2A20` `#563A2B` `#6E4B36` `#8A6244` `#A87F5A` |
| Leaf | 树叶、叶丛 | `#1E3A2A` `#2C5234` `#3F6E3A` `#5C8C3E` `#86AE4C` `#B5CF6A` |
| Moss | 苔藓 | `#4A5A30` `#66783A` |
| Blossom | 藤花、开花特效 | `#B8506A` `#E07A8E` `#F7B3BE` |
| Glow | 萤火、阳光、金币、暴击金 | `#E07A3A` `#F5A84A` `#FFD166` `#FFF1B8` |
| Sky | 天空、冰冻、时缓、声波弹 | `#34506A` `#5F94B8` `#A9D8EC` `#E4F6FA` |
| Dusk | 高空暮色（L5+ 色板替换用） | `#2A2347` `#4A3A6E` `#7A5A8E` |
| Parchment | UI 羊皮纸、字弹填充 | `#7A5638` `#B8946A` `#DFC9A4` `#F4E6CC` |
| Skin | 肤色 | `#7A4B3A` `#B87A5C` `#E8B48E` `#F7D6B5` |
| Knight | 橡果骑士蓝 | `#2C4466` `#4F81BD` `#93BCE6` |
| Mage | 萤火织者紫 | `#4E3366` `#8E62AE` `#C9A2E0` |
| Rust | 羽叶游侠 / 松鼠橙 | `#6B3320` `#B25A2E` `#E39256` |
| Teal | 复读鹦鹉 | `#2D6B6E` `#4FAFAE` `#9BE0D8` |
| Straw | 稻草人 | `#7A5A2A` `#C2973F` `#E8C877` |
| Crimson | 血条、警示、枭王披风 | `#6A2430` `#A8383E` `#D9584E` `#F08A6E` |
| Light | 云、羽毛白、受击闪白 | `#CFC4AE` `#FFF8E7` |

### 5.4 精灵与素材规格

| 类别 | 尺寸 | 锚点 | 来源 |
| :--- | :---: | :---: | :--- |
| 场景图 ×5（L0 营地、L1–L4） | 640×360 | (0, 0) | AI 管线 |
| 爬藤过场：树皮无缝贴图 | 64×64 | (0, 0) | AI 管线（`tile` 类型，生成后做无缝处理） |
| 大厅主视觉（树下营地 + 巨树全景） | 640×360 | (0, 0) | AI 管线（可与 L0 共用） |
| 英雄 ×3 | 32×32 画布 | (0.5, 0.95) | AI 管线 |
| 武器 ×3（单独一张，运行时旋转） | ≤ 24×12 | 握柄处 | AI 管线 |
| 鹦鹉、松鼠 | 24×24 | (0.5, 0.95) | AI 管线 |
| 稻草人 | 40×40 | (0.5, 0.95) | AI 管线 |
| 杠精枭王 | 80×80 | (0.5, 0.95) | AI 管线 |
| 藤蔓（茎段、叶、花苞、花）| 16×16 拼接 | — | 代码生成（简单几何，适合代码） |
| 气泡九宫格、面板、按钮 | 九宫格 | — | 代码生成 |
| 红心、金币、麦克风、卡牌图标 ×5（橡果陨石 / 落叶旋风 / 霜露 / 屏息 / 哑口） | 16×16 / 24×24 | (0.5, 0.5) | 代码生成，效果不好时改用 AI 管线 |
| 粒子（萤火、落叶、孢子、云絮、星屑、2×2 方块） | 1–4px | — | 代码生成 |
| 光圈阶梯渐变 | 程序生成 | — | 代码生成 |

**动画策略（V1）**：
* **全部程序化**：待机呼吸（挤压拉伸）、移动时上下弹跳 + 左右倾斜、按朝向水平翻转、武器独立旋转、鹦鹉一蹦一跳、枭王扇翅（用缩放模拟）。参数：`scaleY = 1 + sin(t·14)·0.08`、`scaleX = 1 − sin(t·14)·0.06`、`rotation = sin(t·7)·0.08`。
* **可选 2 帧**：用图像模型的"编辑"能力，以已确认的角色为参考，生成迈步姿态，再走同一条管线（同色板保证一致）。
* 部件拆分动画（纸娃娃骨骼）和 PixelLab 骨骼动画放到 V1.1。

### 5.5 可读性规则（森林版）
森林场景的风险是**到处都是绿和棕**。
1. **平台地面**：Bark 色阶的中暗部、低对比；场景图在管线里统一"压暗一档"；
2. **角色**：必须有 Umber 外描边 + 脚底阴影；**主色禁止使用 Leaf 色阶**（游侠改用 Rust 色阶）；
3. **怪物**：使用 Teal / Rust 亮部 / Straw / Crimson 等高饱和色阶，与 Bark、Leaf 拉开距离；
4. **弹幕**：Sky 亮色（声波弹）、Parchment 白 / Glow 金（字弹）是全屏最亮的元素；
5. **灰度检查**：调试键 `G` 开启去饱和，地面 / 角色 / 弹幕三层必须一眼可分；每层场景都要单独检查。

### 5.6 签名视觉
* **言灵之光**：L1–L3 照亮黑暗，L4+ 驱散云雾（§4.5）。
* **会长的藤蔓**：场景里的藤蔓就是进度条，能量增加时一节节往上长，满了开花。
* **文字即弹药**：字弹；刻着原话的橡果陨石；气泡破防时逐字飞散；海报以金句大字为主体。
* **主题双关**：复读鹦鹉、扛着木杠的抬杠松鼠、稻草人（稻草人谬误）、杠精枭王。

### 5.7 动效参数
* 受击：闪白 80ms + 击退（阻尼衰减）+ 4–6 颗主色 2×2 方块。
* 暴击：顿帧 40ms + 镜头震动 3–6px（180ms）+ 金色伤害数字（1.35 倍弹跳）；同一目标 150ms 内的伤害合并成一个数字。
* 蓄力释放：顿帧 65ms + 金色环形波纹 + 震动 6px。
* 破防：气泡逐字飞散 + 头顶冒出旋转问号。
* 藤蔓生长：每增长一节，叶片弹出（缩放 0 → 1.2 → 1）；长满时花朵依次绽放 + 一小圈 Blossom 粒子。
* 爬藤过场：英雄精灵左右交替翻转 + 上下弹跳模拟攀爬；树皮贴图以 120px/s 向下滚动，前景叶片以 1.6 倍速度滚动（视差）。

### 5.8 字体与游戏内文字（沿用 v2）
* Fusion Pixel 12px（气泡、字幕、中文字弹）、8px（伤害数字、HUD 小字、英文字弹）。
* Pixi 内文字一律用 BitmapText（`resolution: 1`、`nearest`），字号等于设计字号，坐标取整；字形边缘有半透明时做 alpha 二值化。
* 气泡为九宫格羊皮纸 + 小尾巴，最多 2 行，单行最多 10 个中文字。

### 5.9 HUD 布局（游戏像素坐标）

| 区域 | 位置与尺寸 | 内容 |
| :--- | :--- | :--- |
| 左上 | (8, 8)，128×32 | 红心血条、金币；论战攀登显示议题标题 |
| 顶部中央 | 80×14 | 自由攀登：剩余时间（最后 30s 变红闪烁）；不限时显示 `∞` |
| 右侧竖条 | 12×120 | **攀登进度**：一棵小树的剪影，标出 L1–L4 和当前位置；自由攀登旁边显示高度（m） |
| 右上 | 64×20 | 设置、暂停、调试按钮（像素图标，禁止矢量图标） |
| 底部中央 | 宽 300、高 28 | 羊皮纸字幕条 + 声波格 |
| 字幕条上方 | 宽 300、高 14 | 话题火种（沉默 ≥ 4s 时出现，开口即消失） |
| 底部左侧 | 80×10 | 灵感槽 |
| 底部右侧 | 3 × (28×36) + 开关 | 大招卡槽 + 自动释放开关 |
| 全屏居中 | — | 三选一升级、时间到面板、层标题卡、Wow 卡片飞入 |

### 5.10 音频
* **`AudioSynth`**（程序化 8-bit 音效）：沿用 v2 列表，新增 `vine_grow`（藤蔓长一节）、`vine_bloom`（开花）、`climb`（攀爬过场）、`owl_hoot`（枭王出场）、`time_up`。
* **`BgmPlayer`**：3 首 CC0 循环曲——营地曲（大厅）、森林战斗曲（L1–L3）、云顶 Boss 曲（L4+），在 `LICENSES.md` 中记录来源。
* 总线低通（时缓 800Hz）；说话时 BGM −8dB、音效 −4dB（120ms 过渡）。

---

## 6. 技术架构

### 6.1 技术栈与红线（沿用 v2）
* Next.js 15+（App Router，`output: 'standalone'`）+ React 19 + TypeScript strict；PixiJS v8、Zustand、Tailwind v4、Zod；开发依赖 `vitest`、`sharp`、`pngjs`。
* **解耦红线**：游戏循环用纯 TS，不依赖 React Hook；高频数据不进 Zustand（UI 快照 ≤ 15Hz）；所有游戏计时乘以 `effectiveDt`；语音、AI 与游戏之间只通过类型化事件总线通信。
* **禁止**：矢量图标进入游戏 HUD、`html2canvas`、非整数缩放、调色板外的颜色出现在 PNG 中。

### 6.2 环境变量（`.env.example`）
```env
SILICONFLOW_API_KEY=
# 国内站 https://api.siliconflow.cn/v1；国际站 https://api.siliconflow.com/v1（需单独注册 Key）
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1
STT_MODEL=FunAudioLLM/SenseVoiceSmall
LLM_MODEL_FAST=Qwen/Qwen2.5-14B-Instruct
LLM_MODEL_SMART=deepseek-ai/DeepSeek-V3
# ↑ 模型名仅为示例，开工前到 SiliconFlow 模型广场核对

NEXT_PUBLIC_DEFAULT_LOCALE=zh-CN
NEXT_PUBLIC_ENABLE_DEBUG_INPUT=true
NEXT_PUBLIC_ENABLE_JA=false

STT_RATE_LIMIT_PER_MIN=60
LLM_RATE_LIMIT_PER_MIN=20
DAILY_AI_BUDGET_CALLS=3000
```

### 6.3 目录结构
```text
/
├── art/
│   ├── style-bible.md                # 风格锚点、色板说明、尺寸、光源、描边规则、参考图清单
│   └── assets.json                   # 每个资产的 prompt / 类型 / 目标尺寸 / 参考图
├── art-src/
│   ├── raw/                          # 图像模型原图缓存（断点续跑）
│   └── LICENSES.md                   # 字体 / 音乐等外部资源的来源与许可
├── doc/art-poc/                      # 已完成的概念验证（参考用）
├── scripts/
│   ├── art/pixelize.mjs              # 抠底 → 色板吸附 → 众数降采样 → 杂点清理 → 描边 → 二值化
│   ├── art/preview.mjs               # 输出 10× 预览、场景合成图、灰度图，供 Agent 视觉自检
│   ├── art/palette-swap.mjs          # 色阶替换（L5+ 天色、精英变体）
│   ├── gen-assets.mjs                # 代码生成：藤蔓、九宫格、图标、粒子、光圈
│   └── check-palette.mjs
├── public/
│   ├── assets/{bg,heroes,weapons,monsters,ui,fx}/
│   ├── audio/  fonts/  worklets/vad-processor.js
├── src/
│   ├── app/
│   │   ├── layout.tsx / page.tsx     # 阶段容器：lobby | tutorial | run | summary
│   │   ├── dev/style/page.tsx        # 美术画廊：全部资产 1×/4×、样张、色板、灰度开关
│   │   └── api/{stt,analyze,topic-prep,summary}/route.ts
│   ├── game/
│   │   ├── core/{types,constants,palette,events,Viewport,AssetLoader,AudioSynth,BgmPlayer,GameEngine}.ts
│   │   ├── map/{LayerStage,ClimbCutscene}.ts      # 场景图 + 可行走多边形 / 爬藤过场
│   │   ├── entities/{Player,Monster,VoiceBolt,WordBullet,Coin,Vine}.ts
│   │   └── systems/
│   │       ├── RunDirector.ts        # 一局状态机（§3.5）、计时、高度计
│   │       ├── VineSystem.ts         # 藤蔓能量与生长表现
│   │       ├── SpawnSystem.ts        # 按层配置刷怪、精英、Boss / 守卫
│   │       ├── AutoMoveSystem.ts     # 风筝走位，限制在 walkPolygon 内，躲避预警区
│   │       ├── TargetingSystem.ts  CombatSystem.ts  UpgradeSystem.ts
│   │       ├── LightingSystem.ts     # 每层遮罩 + 光圈
│   │       ├── FxSystem.ts  BubbleLayer.ts  TutorialDirector.ts  Telemetry.ts
│   ├── voice/{types,VadEngine,OnsetDetector,wavEncoder,VadRestSttProvider,MockTextVoiceProvider,WebSpeechProvider,MicMeter}.ts
│   ├── combat-math/{density,fillers,keywordMatch,localWow}.ts + __tests__/
│   ├── ai/{AIProvider,schemas,prompts,fallbacks,rateLimit}.ts
│   ├── config/{characters,monsters,layers,cards,upgrades,topics,sparks,run}.ts   # run = 时长选项、能量需求、难度系数
│   ├── locales/{types,zh-CN,en-US,ja-JP}.ts
│   ├── store/{useGameStore,useMetaStore}.ts
│   ├── utils/exportPoster.ts
│   └── components/{LobbyView,BattleHUD,UpgradePicker,TimeUpPanel,DebugVoiceBar,TelemetryOverlay,MicPermissionGuide,SummaryView,SettingsModal}.tsx
├── Dockerfile
└── README.md
```

---

## 7. 语音管线规格（沿用 v2）

### 7.1 接口
```ts
export type VoiceState = 'idle' | 'listening' | 'speaking' | 'paused_focus' | 'charging' | 'picking' | 'error';

export interface UtteranceResult {
  id: string; seq: number; text: string; durationMs: number;
  isCharged: boolean; chargeSec: number; sttLatencyMs: number;
  source: 'stt' | 'mock' | 'webspeech';
}

export interface VoiceProvider {
  start(locale: LocaleCode): Promise<void>;
  stop(): void;
  setMode(mode: 'active' | 'paused_focus' | 'charging' | 'picking'): void;  // picking：选卡 / 时间到面板
  flushCharge(): Promise<void>;
  getLevel(): number;
  on(evt: 'onset', cb: () => void): void;
  on(evt: 'speaking', cb: (s: boolean) => void): void;
  on(evt: 'utterance', cb: (u: UtteranceResult) => void): void;
  on(evt: 'error', cb: (e: VoiceError) => void): void;
}
```

### 7.2 采集与 VAD
* `getUserMedia`（开启回声消除、降噪、自动增益）→ `AudioWorkletNode`：降采样到 16kHz，每 10ms 一帧连同 RMS 发给主线程。
* **自适应底噪**：只在非说话帧上更新指数移动平均（α = 0.02）；开口阈值 = `max(0.015, noiseFloor × 2.6)`。
* **开口**：连续 3 帧高于阈值；切段时向前补 200ms 前置缓冲。
* **切段**：静音 ≥ 450ms，或单段 ≥ 5s（此时在之后 300ms 内找能量最低的帧切开）；丢弃 < 300ms 的片段。
* **回声防护**：较响的音效播放后 150ms 内，开口阈值 ×1.8；大厅提示推荐佩戴耳机。
* **各模式行为**：`paused_focus` 只维护 300ms 预录；`charging` 持续累积（上限 12s）；`picking` 正常切段，但识别结果交给选卡或时间到面板处理。

### 7.3 音节起始检测
说话状态下对 RMS 包络做 30ms 平滑；当前值 > 最近 80ms 内最小值 × 1.35、高于开口阈值、且距上一次起始点 ≥ 120ms 时，发出 `onset` 事件，由 `CombatSystem` 按职业射速上限节流。

### 7.4 上传与容错
* 前端编码为 16kHz / 16-bit / 单声道 WAV，`POST /api/stt`；并发上限 2，超时 5s；结果按到达顺序处理。
* 失败时只在 HUD 角落轻提示，不中断游戏；连续 3 次失败时提示"可展开文本模拟或填写 BYOK"。
* 结果为空、或清洗后只剩语气词 → 静默丢弃。

### 7.5 `/api/stt`
* 校验音频 ≤ 2MB；独立限流；BYOK 从请求头 `x-ai-api-key` / `x-ai-base-url` 读取（不落盘、不打日志）。
* 调用 `${baseUrl}/audio/transcriptions`，并用 `raw.replace(/<\|[^|]*\|>/g, '').trim()` 清洗 SenseVoice 标签（前端再清洗一次兜底）。
* 无 Key 或上游报错时返回 `{ ok: false, error: 'STT_UNAVAILABLE' }`。

### 7.6 `MockTextVoiceProvider`
* `Shift + D` 呼出文本条；回车后按每秒 4 个音节模拟触发 `onset`，延迟 `mockLatencyMs`（默认 600ms，测试时设为 0）后发出 `utterance`。
* 快捷按钮：`普通短句` / `长句暴击` / `废话句` / `复读上一句` / `反驳当前气泡`（自动带上关键词）/ `结算`、`继续`（测试时间到面板）。
* 按住 Space 且持有屏息咏唱时，输入内容进入蓄力队列，松开时合并为一次蓄力发言。

---

## 8. 异步 AI 规格（沿用 v2，新增守卫追问）

### 8.1 `/api/analyze`（快模型）
* **触发**：累计 2–3 句新发言，或距上次请求 ≥ 6s 且有新发言；同一时间最多 1 个请求在途；超时 6s；过期结果（对应气泡已消失）直接丢弃。
* **请求**：`{ mode, topic, language, recentUtterances[{id,text}], activeBubbles[{id,text}], bossQuestion, wowOnCooldown, needStrawman }`。
* **响应（Zod）**：
  ```ts
  const AnalyzeResponseSchema = z.object({
    wow: z.object({
      triggered: z.boolean(),
      utteranceId: z.string().default(''),
      wowType: z.enum(['ANALOGY', 'REBUTTAL', 'HUMOR', 'INSIGHT', 'STORY', 'NONE']).default('NONE'),
      score: z.number().int().min(0).max(5).default(0),
      quoteSnippet: z.string().max(24).default(''),
      comment: z.string().max(40).default(''),
    }),
    rebuttal: z.object({
      text: z.string().max(40),
      tone: z.enum(['sassy', 'curious', 'logic']).default('sassy'),
      counterKeywords: z.array(z.string().max(8)).min(3).max(6),
    }).nullable(),
    strawman: z.object({ text: z.string().max(40), counterKeywords: z.array(z.string().max(8)).min(3).max(6) })
      .nullable().default(null),
    countersTargets: z.array(z.string()).default([]),   // 被有效反驳的气泡 ID；Boss / 守卫用 "boss"
  });
  ```
* **服务端后处理**：`quoteSnippet` 必须是原话的子串，否则截取原话前 12 字；`wowOnCooldown` 时强制不触发；校验失败 → 本地兜底。
* **Prompt 要点**：Wow 标准严格（附正例和反例，语气词、复读、报菜名一律不给）；抬杠要荒诞、好笑、与原话直接相关，且不超过长度限制；`counterKeywords` 是反驳时自然会说出口的词；输出语言与玩家一致；只输出 JSON。
* **语气要求**：森林里的动物要可爱、嘴欠，但不刻薄、不攻击个人。

### 8.2 `/api/topic-prep`（强模型）
* `mode: 'topic'`：选择议题后立即调用，返回 7 条反方论点 `{ text, counterKeywords[] }`（L1 2 条、L2 2 条、L3 3 条）+ 枭王三阶段追问 `{ line, counterKeywords[] }`；超时 4s 即改用静态库，开局零等待。
* **`mode: 'guardian'`（新增）**：自由攀登进入云顶守卫战时调用，输入玩家本局全部有效发言（截断到 1500 字），返回 1 条追问 `{ line, counterKeywords[] }`，要求**引用玩家说过的某个观点**；超时 3s 即改用通用模板。
* `fallbacks.ts`：6 个议题 × 中/英的完整静态数据；≥ 40 条抬杠句（带关键词）；稻草人模板；守卫通用追问 ≥ 10 条。

### 8.3 `/api/summary`（强模型）
* 输入：模式、战绩（最高层 / 高度、击杀、破防、Wow 列表）、全部有效发言（截断到 3000 字）。
* 输出：`{ grade: 'S'|'A'|'B'|'C', comment: string(≤60), highlightIds: string[](≤3) }`。
* **本地兜底评级**：`分数 = 击杀 × 0.5 + 平均新信息占比 × 40 + Wow × 12 + 破防 × 6 + 攀登层数 × 8`（论战攀登通关 +20）。

### 8.4 Provider、限流与 BYOK（沿用 v2）
OpenAI 兼容客户端；STT 与 LLM 分开限流，另设每日调用熔断；BYOK 请求不计入全局预算（仍按 IP 限流）；`SettingsModal` 可填写 `apiKey / baseUrl / llmModelFast / llmModelSmart / sttModel`，只存在 `localStorage`。

---

## 9. 分阶段实施清单

> **通用规则**：每个阶段结束时必须通过 `npm run typecheck && npm run lint && npm run test && npm run build`，并逐项汇报验收结果；每个阶段都要做灰度检查（`G` 键）。

```mermaid
flowchart LR
    S0["阶段 0：美术管线与样张"] --> S1["阶段 1：战斗手感（单层）"]
    S1 --> S2["阶段 2：真实语音"]
    S2 --> G{"手感关口"}
    G -->|"通过"| S3["阶段 3：AI 大脑"]
    G -->|"不通过"| S1
    S3 --> S4["阶段 4：攀登结构与双模式"]
    S4 --> S5["阶段 5：引导 / 大厅 / 局外"]
    S5 --> S6["阶段 6：战报 / 打磨 / 部署"]
```

---

### 阶段 0：美术管线与样张

* **目标**：在写战斗逻辑之前，**跑通美术管线**，并定下整个游戏的样子。
* **前置（用户操作）**：下载 Fusion Pixel 8px / 12px 字体和 3 首 CC0 BGM（记录到 `LICENSES.md`）；准备好图像模型的使用方式（Antigravity image-generator 或其他图像 API）。
* **产出**：工程骨架（Next.js、TS strict、Tailwind、Vitest、ESLint、`.env.example`）；`art/{style-bible.md,assets.json}`；`scripts/art/{pixelize,preview,palette-swap}.mjs`；`scripts/{gen-assets,check-palette}.mjs`；`src/game/core/{palette,Viewport}.ts`；`/dev/style` 美术画廊。
* **任务**：
  1. 初始化工程，配置 `npm run typecheck / lint / test / build / art / assets`。
  2. 编写风格圣经和 `assets.json`（§5.1-D、§5.4 的全部条目）。
  3. 把 [pixelize_poc.py](./art-poc/pixelize_poc.py) 移植为 `pixelize.mjs`，并补齐孤立像素清理、背景压暗一档、外描边、alpha 二值化；评估 unfake.js 网格检测。
  4. 实现 `preview.mjs`：每个资产输出 10× 预览、放进对应层场景的合成图、灰度图。
  5. **生成并处理全部 AI 资产**：5 张场景图、树皮贴图、3 英雄 + 3 武器、4 种怪物。**先定橡果骑士**，之后的角色都用它作参考图。
  6. **Agent 视觉自检**：逐个查看预览，对照清单（1× 下轮廓可辨、脸部可辨、无杂点、光源一致、灰度下与背景拉得开），不合格就调整 prompt 重新生成，每个资产最多 3 轮。
  7. `gen-assets.mjs` 生成藤蔓、九宫格气泡和面板、图标、粒子、光圈；`palette-swap.mjs` 生成云顶的晚霞、星夜、极光三个变体。
  8. 实现整数缩放 `Viewport` 和 `--px`；在 `/dev/style` 展示：全部资产（1× / 4×）、色板、灰度开关，以及**两张静态样张**（L3 树冠战斗、L4 云顶枭王战），样张包含英雄、怪物、气泡、字弹、藤蔓、HUD 和言灵之光遮罩。
* **验收**：
  - [ ] `npm run art && npm run assets` 一键产出全部 PNG，`check-palette` 零违规；
  - [ ] 三位英雄放在一起看风格一致，1× 下能分辨职业和表情；
  - [ ] 每层场景的灰度检查通过；松鼠站在木地板上依然醒目；
  - [ ] 中英文气泡文字锐利无糊边；
  - [ ] **用户确认画廊和样张后才能进入阶段 1**（色板 Hex 和造型的调整在这一步完成）。
* **不做**：游戏逻辑、语音、AI。

---

### 阶段 1：战斗手感（单层，Mock 驱动）

* **目标**：在 L3 树冠这一层上，用 Mock 把"说话开火"的爽感做出来。
* **产出**：`GameEngine`、`LayerStage`（场景图 + 可行走多边形）、全部实体（含 `Vine` 的静态表现）、`AutoMove / Targeting / Combat / Fx / Lighting` 系统、`AudioSynth`、`events.ts`、`density.ts` + 测试、`MockTextVoiceProvider`、`DebugVoiceBar`、`Telemetry` + F3 面板、`config/{characters,monsters,layers}.ts`、`useGameStore`。
* **任务**：
  1. 引擎主循环：`timeScale`、顿帧、镜头震动、事件总线、UI 快照。
  2. `LayerStage`：加载场景图、可行走多边形、刷怪点、固定光源；环境粒子（落叶、萤火）；调试键 `P` 显示多边形。
  3. `AutoMoveSystem`：在可行走多边形内风筝走位，避开 HUD 安全区，受击后 0.6s 无敌。
  4. `density.ts` 及全部单元测试。
  5. 声波弹（由 Mock 模拟音节驱动，另可按住 `V` 模拟说话）+ 字弹（字形吐出、目标分配、防溢出、暴击变金）。
  6. 三位英雄的武器与弹道差异 + 骑士 / 游侠被动。
  7. 临时刷怪器（固定速率，只用于测手感）、受击三件套、金币吸附、伤害数字合并、基础音效。
  8. 言灵护体；L3 层遮罩 + 光圈（音量先由 Mock 模拟）。
* **验收**：
  - [ ] Mock 发一句话：声波弹立即出现，约 600ms 后字弹依次吐出；
  - [ ] 废话 ≤ 1 颗字弹；长句 ≥ 6 颗并暴击；复读明显变弱；
  - [ ] 字弹按血量分配给多只怪，没有严重溢出；
  - [ ] 英雄和怪物都不会走出平台多边形；
  - [ ] 三位英雄手感差异明显；30 怪 + 满屏字弹 ≥ 55 FPS；灰度检查通过。
* **不做**：真实麦克风、AI、Space、多层结构。

---

### 阶段 2：真实语音管线、Space 时缓与话题火种

* **目标**：接入真实麦克风，国内外网络下都能"开口即开火"。
* **产出**：`vad-processor.js`、`VadEngine`、`OnsetDetector`、`wavEncoder`、`VadRestSttProvider`、`WebSpeechProvider`（可选）、`MicMeter`、`/api/stt`、`rateLimit`（STT 部分）、`BgmPlayer`、`config/sparks.ts`、`BattleHUD` 基础版、`locales/*`。
* **任务**：
  1. 按 §7 实现采集、自适应底噪、前置缓冲、切段、音节检测、回声防护、并发与超时。
  2. `/api/stt`：SenseVoice、标签清洗、BYOK、独立限流、无 Key 降级。
  3. 接入 BGM 和说话时自动压低音量（同时用来测试回声防护）。
  4. Space 状态机（含 300ms 预录、蓄力；屏息咏唱先用调试开关解锁）+ 冷蓝暗角 + 低通滤波。
  5. `BattleHUD` 基础版：字幕条、声波格、灵感槽、血条、金币；话题火种（中 / 英各 ≥ 40 条）。
  6. 麦克风权限被拒或没有设备时，引导切换到文本模拟。
  7. F3 面板增加 VAD 状态、底噪、STT 延迟 P50 / P90；支持导出试玩日志（JSON）。
* **验收**：
  - [ ] 声波弹 ≤ 50ms；STT 延迟 P50 ≤ 1.2s；识别结果无 SenseVoice 标签；
  - [ ] MacBook 内置扬声器外放 BGM 和音效时，不说话不会触发幽灵攻击；
  - [ ] 松开 Space 的瞬间开口不吞字；蓄力 6s 松开释放 ≥ 16 颗金色字弹；
  - [ ] 无 Key 时文本模拟能验证以上全部机制（延迟项除外）；
  - [ ] 沉默 4s 后出现话题火种，开口即消失。

---

### 🚦 手感关口（必须通过才能进入阶段 3）

* 找 5 位玩家（至少 2 位不是开发者），每人用真实麦克风在 L3 单层玩 5 分钟，导出试玩日志并回答：①「你觉得是你说话在打怪吗？」（1–5 分）②「5 分钟后嗓子累吗？」（1–5 分）③「有没有不知道该说什么的时候？」
* **通过标准**：问题 ① 平均 ≥ 4；STT 延迟 P50 ≤ 1.2s；废话句平均字弹数 < 有效句的 25%；至少 4 人能坚持说满 5 分钟。
* **同时记录**每分钟平均能获得的藤蔓能量（按 §3.3 的规则离线计算），作为阶段 4 设定各层能量需求的依据。
* **不通过时的调整方向**：声波弹射速与伤害、切段静音阈值（450 → 350ms）、`unitWeight`、话题火种频率、刷怪速率。

---

### 阶段 3：AI 大脑、气泡反驳与 Wow Point

* **目标**：加入最有辨识度的部分：会抬杠的动物和可学习的金句奖励。
* **产出**：`ai/*`、`/api/{analyze,topic-prep}`（含 `guardian` 模式）、`combat-math/{keywordMatch,localWow}.ts` + 测试、`BubbleLayer`、`config/{cards,topics}.ts`、卡槽 HUD。
* **任务**：
  1. `AIProvider`（含 BYOK）、Zod schemas、中英 prompts、`rateLimit`（LLM 部分）、`fallbacks.ts`（全部静态数据带关键词）。
  2. `/api/analyze` + 服务端后处理；前端节流、控制在途请求、丢弃过期结果。
  3. `BubbleLayer`：九宫格气泡、2 行换行、同屏上限、防重叠、逐字破碎。
  4. 抬杠松鼠 + 嘴硬、复读鹦鹉、稻草人谬误；关键词 + AI 两条破防通道；破防效果。
  5. Wow 映射、3 张大招卡（橡果陨石刻原话 / 落叶旋风 / 霜露冻结）+ 2 种增益 / 减益、卡槽、萤火织者被动、本地启发式兜底。
  6. `/api/topic-prep` 两种模式及超时兜底。
  7. **Wow 校准**：准备 30 条标注语料（10 条应触发、20 条不应触发），写校准脚本跑当前模型；精确率 < 70% 时换强模型或改 prompt。
* **验收**：
  - [ ] 说 2–3 句后，新出现的松鼠顶着相关的抬杠气泡冲过来；说出反驳关键词当场破防；
  - [ ] 稻草人的气泡确实在歪曲玩家刚说的话（无 Key 时用模板）；
  - [ ] Wow 卡片标明类型和原话；同类说法能稳定拿到同类奖励；
  - [ ] 去掉 API Key 后零报错，全部机制可用；Wow 频率约每 40–60s 一次。
* **不做**：多层结构、Boss、大厅。

---

### 阶段 4：攀登结构与双模式

* **目标**：把单层战斗串成一棵完整的"言灵之树"。
* **产出**：`RunDirector`、`VineSystem`、`SpawnSystem`、`ClimbCutscene`、`UpgradeSystem` + `UpgradePicker`、`TimeUpPanel`、`config/{layers,run,upgrades}.ts`、攀登进度 HUD、临时的开发用开局菜单（选英雄 / 模式 / 议题 / 时长）。
* **任务**：
  1. `RunDirector` 状态机（§3.5），包括计时、计时暂停规则和高度计。
  2. `VineSystem`：两种模式的推进规则（§3.3），藤蔓分节生长与开花表现，能量飘字（`+8 破防！`）。
  3. L1–L4 共 4 层的配置（多边形、刷怪点、光源、遮罩、粒子、怪物权重）；L5+ 使用色板替换的天色循环。
  4. 爬藤过场（3s）→ 回复 20% HP → 三选一升级 → 层标题卡。
  5. 三选一：`picking` 语音模式、卡名 / 序号匹配、点击 / 按键兜底、首次必出屏息咏唱、10 张卡与叠层规则。
  6. 论战攀登：每层精英携带论点，驳倒全部精英后藤蔓长满；150s 论点动摇；L4 枭王（三层护盾、破盾三通道、俯冲预警、召唤鹦鹉、2s 审题时缓）。
  7. 自由攀登：时长选项、能量需求表（以手感关口实测的每分钟能量为依据）、云顶守卫（AI 追问引用玩家发言）、每 3 层一个更强的守卫、**时间到面板**（结算 / 再说 2 分钟 / 不限时，语音或点击），以及暂停菜单的「下树结算」。
  8. 难度系数（§3.6）。
* **验收**：
  - [ ] 论战攀登能从 L1 一路爬到云顶，击败枭王，三条破盾通道都能单独生效；
  - [ ] 自由攀登 5 分钟局：普通测试者能爬到 L3–L4，说得好的测试者能进入云上层；
  - [ ] 时间到面板的三个选项都能用语音和点击触发；守卫战中时间耗尽，会等打完再弹出；
  - [ ] 只发出声音但不说内容（例如一直"啊——"），藤蔓几乎不涨；
  - [ ] 念出卡名能选中升级卡（中 / 英都测试）；
  - [ ] 无 Key 时两种模式都能完整打完。
* **不做**：大厅、教学、铁匠铺、战报。

---

### 阶段 5：新手引导、营地大厅与局外成长

* **目标**：补齐从第一次打开到循环游玩的完整流程。
* **产出**：`TutorialDirector`、`LobbyView`、`SettingsModal`、`MicPermissionGuide`、`useMetaStore`。
* **任务**：
  1. 教学房 6 个步骤（§4.10），首次强制进入，之后可跳过或在大厅重玩。
  2. **树下营地大厅**：背景是营火和高耸的巨树；左侧选英雄（待机动画、被动说明、木匠台升级武器）；右侧选模式 → 论战攀登选议题（含自定义议题，无 Key 时置灰）/ 自由攀登选时长；语言选择；底部麦克风测试条 + 「建议佩戴耳机」提示 + 「开始攀登」；显示个人最佳高度。
  3. 铁匠铺 Lv.1–5 的数值与视觉进化。
  4. `SettingsModal`：BYOK、自动释放、BGM / 音效音量、调试条显示、重玩教学。
  5. `useMetaStore`：金币、武器等级、历史战报（最多 20 条）、个人最佳高度、设置、教学完成标记；所有 `localStorage` 访问都做 SSR 安全判断和 try/catch。
* **验收**：
  - [ ] 清空 `localStorage` 后首次打开 → 自动进入教学 → 爬藤回到营地，金币 +20；
  - [ ] 刷新后金币、武器等级、最佳高度、设置都保留；
  - [ ] 武器 Lv.3 / Lv.5 的视觉变化肉眼可见；
  - [ ] 拒绝麦克风权限时有友好引导，能一键切换到文本模拟。

---

### 阶段 6：金句战报、打磨与部署

* **目标**：完成传播闭环，达到可对外小范围试玩的 V1.0 状态。
* **产出**：`/api/summary`、`SummaryView`、`exportPoster.ts`、`Dockerfile`、`README.md`。
* **任务**：
  1. `SummaryView`：模式 / 语言 / 英雄；**最高攀登高度和到达的层**；击杀、最高单句字弹数、平均新信息占比、破防次数；评级与 AI 短评；1–3 张 Wow 金句卡（带类型徽章）；本局金币；「再爬一次」「回营地升级」。
  2. `exportPoster.ts`：在 360×480 游戏像素画布上绘制（背景用玩家到达那一层的场景图裁切，配上金句大字和高度徽章），再最近邻放大 3 倍输出 1080×1440 PNG，附游戏网址文字。
  3. 性能与稳定性：连续游玩 10 分钟（自由攀登不限时）后检查对象池、内存、帧率；检查各视口；全局错误边界；AudioContext 被挂起后的恢复。
  4. 部署：Dockerfile（国内首选香港 VPS）；Vercel 说明（海外，函数区域选 `hkg1` / `sin1`）；SiliconFlow 国内站 / 国际站切换说明。
  5. README：启动、配置、调试快捷键（`Shift+D` 文本模拟、`F3` 统计面板、`G` 灰度、`V` 模拟说话、`P` 显示多边形）、**新增角色 / 怪物 / 场景的美术管线操作说明**、`LICENSES.md`。
* **验收**：
  - [ ] 完整走通「营地测麦 → 攀登战斗 → 破防 / Wow / 蓄力 / 选卡 / 爬藤 → 云顶或时间到 → 结算 → 下载锐利海报 → 回营地升级」；
  - [ ] 海报像素锐利、中文无缺字；
  - [ ] `npm run build` 通过，控制台没有未捕获异常和 Hydration 警告；Docker 镜像本地运行正常。

---

## 10. 执行守则

1. **逐阶段推进**：每个阶段都要跑完整检查并汇报；阶段 0 画廊 / 样张和手感关口必须等用户确认后才能继续。
2. **美术红线**：所有 PNG 必须由管线产出并通过 `check-palette`；**禁止把未经像素化的 AI 原图放进游戏**；禁止 `#000000`、矢量图标、非整数缩放；Pixi 内文字一律用 BitmapText。
3. **无 Key 必须可玩**：教学、两种模式、战报在没有 API Key 时都必须完整可玩。
4. **数值全部写在配置里**：放在 `src/config/` 和 `src/locales/`；手感关口和阶段 4 之后的调整只改配置。
5. **不过度设计**：Backlog 内容明确不做；工期紧张时，自定义议题、可选 2 帧动画、L5+ 天色变体可以推迟。
6. **健壮性**：`localStorage`、AudioContext、麦克风权限、网络请求都要做 SSR 安全判断和 try/catch；语音或 AI 故障不能中断战斗。

---

## 11. V1.1+ Backlog（V1 明确不做）

1. **每层专属怪物**：树根层的回声蘑菇、树干层的啄木鸟（打断你说话）、树冠层的红鲱鱼雀（转移话题、引走火力）等，按"逻辑谬误图鉴"扩展。
2. 部件拆分骨骼动画 / PixelLab 骨骼动画；英雄皮肤。
3. 念卡名释放大招。
4. 流式 STT，把字弹延迟压到 0.5s 以下。
5. 开放 `ja-JP` 并完成校准。
6. 高熵乱码检测、Topic 跑题惩罚。
7. 分岔路线：同一层有两根藤蔓可选（例如"危险但奖励多"的路线）。
8. 无障碍文本输入模式。
9. 海报二维码、战报分享页、可选的匿名数据统计。
10. 移动端适配。
