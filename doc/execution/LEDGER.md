# 《言灵地牢 / 言灵之树》实施进度与变更账本（LEDGER）

> **维护规则**：每次开工、完成任务、调整方案、替换美术资产或变更设计决策，均同步更新本账本。
> **状态图例**：`[ ]` 未开始 · `[/]` 进行中 · `[x]` 已完成 · `[!]` 阻塞/待确认 · `[-]` 已取消/顺延

---

## 1. 全局阶段进度仪表盘

| 大阶段 | 子阶段 | 名称 | 状态 | 完成度 | 备注 |
| :--- | :---: | :--- | :---: | :---: | :--- |
| **第一阶段** | **阶段 0** | 美术管线、密林氛围定调与动效样张 | `[x]` | 8 / 8 | **已正式签收通过！87 张正式 PNG 全部 61 色零违规，已清理临时 PoC 目录，可无缝交接阶段 1** |
| **第一阶段** | **阶段 1** | 战斗手感与完整动作循环（L3 单层） | `[x]` | 8 / 8 | **已正式签收通过！L3 单层战斗、三职业差异、头顶弹词与 Wow 绝招闭环完成，进入阶段 2** |
| 第一阶段 | **阶段 2** | 真实语音管线、Space 时缓与话题火种 | `[x]` | 5 / 5 | **已完成并通过实测** |
| 第一阶段 | 关口 | 🚦 手感关口（5 人真麦实测） | `[x]` | 1 / 1 | **用户确认跳过/直入第二阶段推进** |
| **第二阶段** | **阶段 3** | AI 抬杠大脑、破防与绝招演出 | `[x]` | 6 / 6 | **已签收通过！进入阶段 4 多层攀登与双模式** |
| 第二阶段 | **阶段 4** | 言灵之树多层攀登、分层色调与双模式 | `[x]` | 7 / 7 | **已签收并推送 `8300fd6`！进入第三阶段** |
| **第三阶段** | **阶段 5** | 新手引导、树下营地大厅与局外成长 | `[x]` | 4 / 4 | **全部完工！L0 6 步教学、篝火营地大厅、铁匠铺 Lv.1–5 与持久化实测通过** |
| 第三阶段 | **阶段 6** | 金句战报、性能打磨与部署上线 | `[x]` | 4 / 4 | **V1.0 全部达成！60/60 单测、1080×1440 纯 Canvas 像素海报、错误边界、Docker 与 README 全部验收通过** |
| **V1.1 改版** | **V1.1-P1** | 美术资产扩展与色板验收（18 武器 / 13 怪物 / 3 立绘） | `[x]` | 1 / 1 | **已完工！新增 84 张 61 色 PNG（全量 171 张 0 违规），`AssetLoader` 全量注册，`/dev/style` 新增 V1.1 陈列室** |
| V1.1 改版 | **V1.1-P2** | 双模式去藤蔓重构 + 实时计分 + AI 内容价值加分 + 立绘切层 | `[x]` | 1 / 1 | **已完工！移除藤蔓/爬藤，落地 `ScoreSystem`/`contentValue`/`progression`/新版 `RunDirector`/`PortraitTransitionOverlay`，62/62 单测全绿** |
| V1.1 改版 | **V1.1-P3** | 极简金币商店 + 角色无限等级 + 13 种怪物生态 AI | `[ ]` | 0 / 1 | 待启动 |
| V1.1 改版 | **V1.1-P4** | 18 把酷炫武器实装与专属华丽打击动效/音效 | `[ ]` | 0 / 1 | 待启动 |
| V1.1 改版 | **V1.1-P5** | 动态电影镜头系统（`CameraSystem` + 世界/屏幕层分离） | `[ ]` | 0 / 1 | 待启动 |
| V1.1 改版 | **V1.1-P6** | 双层排行榜（Postgres-ready）+ 大厅/HUD/战报/海报/教学与终检 | `[ ]` | 0 / 1 | 待启动 |

---

## 2. 已确认决策池（全部锁定，阶段 1+ 必须沿用）

| 编号 | 涉及需求 | 问题概要 | 决策结论 | 状态 |
| :---: | :--- | :--- | :--- | :---: |
| **Q-01** | 需求一（朝向） | 角色和小怪朝向贴图方案 | **定案 A**：左右镜像 + 360° 独立旋转武器（元气骑士/泰拉瑞亚风） | `[x]` |
| **Q-02** | 需求二/三/四/五（动作帧） | 呼吸、平A、绝招、怪攻、受击帧数粒度 | **定案 A**：身体与武器拆分 + 轻量关键帧（2 帧真像素呼吸 + 绝招/攻击/受击/闪白帧）+ 程序化骨架动效 | `[x]` |
| **Q-03** | 角色尺寸与造型 | 画布高度与造型方向 | **定案 A**：英雄 32×32 / 小怪 24×24 / 精英 40×40 / Boss 80×80 | `[x]` |
| **Q-04** | 第 3 首 BGM 与旧目录清理 | 云顶 Boss 曲与 `art-src/0x72/` 处理 | **定案 B**：暂不转第 3 首 BGM（用户后续另找森林/星露谷风曲目）；已清理 `art-src/0x72/` 并更新 `LICENSES.md` | `[x]` |
| **Q-05** | 武器与打击感扩展（CR-006） | 三职业平 A 区分与多武器路线 | **定案**：三职业严格区分剑斩/追踪能量球+星爆/穿透射箭；采用**路线 1（三阶武器进阶进化 Lv.1→Lv.3→Lv.5）** | `[x]` |

---

## 3. 阶段 0 详细任务账本（8 / 8 完工签收）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S0-01** | 工程配置、61 色色板与 `Viewport` 初始化 | `[x]` | `src/game/core/{palette,Viewport}.ts`, `globals.css`, `LICENSES.md`, `package.json` | 清理 `art-src/0x72/`，补齐单测（3/3 通过），61 色无 `#000000` |
| **S0-02** | 编写《风格圣经》与 `assets.json` | `[x]` | `art/style-bible.md`, `art/assets.json` | 锁定 16 项 AI 资产（CR-005）、密林围合与 `darkenSteps: 0`（CR-004）、身体/武器拆分规范 |
| **S0-03** | 像素化管线 `pixelize / preview / palette-swap / check-palette` | `[x]` | `scripts/art/*.mjs`, `scripts/check-palette.mjs` | Node+sharp 管线完工：边缘泛洪抠底、3×3 去杂点、自动派生 `idle1/attack/hurt/flash`、L5+ 色板替换与全量色板校验 |
| **S0-04** | 生成并自检 5 层密林场景图 + 树皮贴图 + L5+ 变体 | `[x]` | `public/assets/bg/*.png`（9 张） | L0–L4 + `bark_tile` + L5 晚霞/星夜/极光全部像素化并视觉自检通过（已修复 L2/树皮互换及过暗问题） |
| **S0-05** | 生成并自检 3 位英雄 + 9 把三阶独立武器 | `[x]` | `public/assets/heroes/*.png`（15 张）、`public/assets/weapons/*.png`（9 张） | 3 英雄完整 5 帧（`idle0/idle1/cast/hurt/flash`）+ 每职业 Lv.1/Lv.3/Lv.5 三阶武器全部过检（已纠偏萤火织者 idle/cast 互换） |
| **S0-06** | 生成并自检 4 种怪物（含攻击/呼吸/受击/闪白帧） | `[x]` | `public/assets/monsters/*.png`（20 张） | 鹦鹉(24px)/松鼠(24px)/稻草人(40px)/枭王(80px) 全 5 帧全部视觉过检，灰度三层分离度优秀 |
| **S0-07** | 代码生成藤蔓、九宫格 UI、图标、武器与战斗特效 | `[x]` | `scripts/gen-assets.mjs`, `public/assets/{ui,fx,weapons}/*.png`（43 张） | 产出藤蔓 4、UI/卡牌/图标 13、三阶武器 9、剑气/箭矢/能量球/星爆/砸地波/法阵/护盾/问号/光圈/粒子等 21，全部零违规 |
| **S0-08** | 构建 `/dev/style` 画廊、静态样张与肉鸽动效实验室 | `[x]` | `src/app/dev/style/{page,StyleGalleryClient}.tsx` | 已含三职业专属平A（剑斩/能量球/射箭）+ Lv.1/3/5 进化 + 肉鸽高频连击 + 移动小跑 + L3/L4 样张 + `G` 键灰度，**用户验收通过** |

### 3.2 阶段 1 详细任务账本（8 / 8 · 已完工待签收）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S1-01** | `GameEngine` 主循环、资源加载、事件总线与状态快照 | `[x]` | `src/game/core/{types,constants,events,AssetLoader,PixelGlyphCache,GameEngine}.ts`, `src/store/useGameStore.ts` | 纯 TS `effectiveDt` 主循环、71 张阶段 1 资产预加载、`PixelGlyphCache` 二值化像素字体缓存、≤15Hz 快照进 Zustand，默认 PixiJS v8 `canvas` 渲染（CR-011） |
| **S1-02** | `LayerStage` 场景容器、L3 多边形、环境粒子与静态藤蔓 | `[x]` | `src/config/{layers,characters,monsters}.ts`, `src/game/map/LayerStage.ts`, `src/game/entities/Vine.ts` | 贴合 `l3_canopy.png` 八角木台边界配置 `walkPolygon`/6 刷怪点/双挂灯/静态藤蔓/落叶与萤火粒子，`P` 键多边形叠加核验对齐准确 |
| **S1-03** | `AutoMoveSystem` 智能风筝走位与需求一朝向状态机 | `[x]` | `src/game/entities/Player.ts`, `src/game/systems/{AutoMoveSystem,TargetingSystem}.ts` | 多边形内自动风筝 + 躲避前摇怪 + 底部安全区避让；锁定目标优先朝向 + `\|dx\| < 6px` 死区防抖 + 360° 独立旋转武器 |
| **S1-04** | 密度公式 v2、`fillers` 语言表与 Vitest 单元测试 | `[x]` | `src/combat-math/{density,fillers}.ts`, `src/combat-math/__tests__/density.test.ts`, `src/locales/{types,zh-CN,en-US,index}.ts` | 全部 8 条基线单测 + 扩展检查 9/9 通过（总计 12/12 全绿）；废话 0 弹、长句暴击、复读衰减、SenseVoice 标签清洗均实测通过 |
| **S1-05** | 双层伤害、三职业专属平A（CR-006）、命中头顶字显与全屏 Wow 绝招（CR-010） | `[x]` | `src/game/entities/{VoiceBolt,WordBullet,Coin}.ts`, `src/game/systems/CombatSystem.ts`, `src/voice/{types,MockTextVoiceProvider}.ts` | 0ms 声波弹 + 有效语句字弹（按血量防溢出、命中瞬间在被击小怪头顶弹出像素词）；三职业严格区分剑斩/追踪球+星爆/穿透箭+5 层金羽箭 + Lv.1/3/5 进化；Wow 全屏金句绝招打击实测通过 |
| **S1-06** | 需求二（呼吸待机/小跑）与需求四（怪物攻击循环） | `[x]` | `src/game/entities/Monster.ts`, `src/game/systems/TempSpawnSystem.ts` | 全实体随机相位 2 帧呼吸 + Q 弹小跑落尘；鹦鹉扑啄/松鼠举杠砸地波/稻草人横扫完整前摇→打击→冷却状态机；30 怪上限压测通过 |
| **S1-07** | 需求五（受击反馈、言灵护体、伤害合并与阵亡爆散） | `[x]` | `src/game/systems/FxSystem.ts`（联动 `Player` / `Monster` / `CombatSystem`） | 英雄受击红白闪+后仰+0.6s 无敌闪烁+红边暗角+说话 -30% 言灵护体+0.25× 慢放阵亡；怪物 80ms 闪白+击退+150ms 伤害合并+暴击顿帧+60ms 爆散+金币磁吸 |
| **S1-08** | `LightingSystem`、`AudioSynth`、`DebugVoiceBar`、`F3` 与页面集成 | `[x]` | `src/game/systems/{LightingSystem,Telemetry}.ts`, `src/game/core/AudioSynth.ts`, `src/components/{BattleCanvas,DebugVoiceBar,TelemetryOverlay}.tsx`, `src/app/page.tsx` | L3 遮罩 `#1F2A22/0.32` + 20Hz 4 级阶梯言灵之光光圈 + 双灯暖光；8-bit 音效；首页 `/` 直入实战台，`Shift+D`/`V`/`F3`/`P`/`G`/`R` 全通，30 怪 91–109 FPS |

### 3.3 阶段 2 详细任务账本（5 / 5 · 已完工待签收）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S2-01** | AudioWorklet + 自适应底噪 VAD + Onset + 回声防护 + WAV 编码 | `[x]` | `public/worklets/vad-processor.js`, `src/voice/{wavEncoder,OnsetDetector,VadEngine,VadRestSttProvider,MicMeter}.ts`, `src/voice/__tests__/voicePipeline.test.ts` | 16kHz 10ms 帧、自适应底噪 EMA、200ms 前置缓冲、450ms 切段、300ms 预录防吞字、150ms 1.8× 回声防护、并发 ≤2 与 5s 超时、ScriptProcessor 降级，单测 11/11 通过 |
| **S2-02** | `/api/stt` 路由、SenseVoice 清洗、BYOK 与独立限流 | `[x]` | `src/ai/rateLimit.ts`, `src/ai/__tests__/rateLimit.test.ts`, `src/app/api/stt/route.ts` | ≤2MB 校验、按 IP 独立限流（60/min）、BYOK 豁免全局预算且不落盘、SenseVoice 标签清洗、无 Key 返回 `200 STT_UNAVAILABLE` 零报错，单测 4/4 通过 |
| **S2-03** | `BgmPlayer` 播放、说话压低音量与总线低通滤波 | `[x]` | `src/game/core/BgmPlayer.ts`, `src/game/core/AudioSynth.ts` | `bgm_battle.ogg` 无缝循环，说话时 BGM `-8dB` / SFX `-4dB`（120ms 过渡），时缓低通 `16kHz → 800Hz`，强音联动 150ms 回声防护 |
| **S2-04** | Space 时缓状态机、灵感槽与屏息咏唱蓄力演出（需求三延伸） | `[x]` | `src/game/core/GameEngine.ts`, `src/game/entities/Player.ts`, `src/game/systems/{CombatSystem,FxSystem,LightingSystem,Telemetry}.ts` | `NORMAL / FOCUS_PAUSED（300ms 预录） / FOCUS_CHARGING（12s 上限）`、6s 灵感槽消耗/回充、冷蓝暗角 `#34506A`、聚能姿态 + 65ms 顿帧金色爆发（实测 24 颗金字弹） |
| **S2-05** | `BattleHUD` 基础版、话题火种、权限引导与 F3 试玩日志导出 | `[x]` | `src/config/sparks.ts`, `src/components/{BattleHUD,MicPermissionGuide,TelemetryOverlay,DebugVoiceBar,BattleCanvas}.tsx`, `src/store/useGameStore.ts` | 中/英各 50 条话题火种（沉默 4s 出现、开口消失）、羊皮纸字幕条+声波格+灵感槽、麦克风权限引导与 BYOK 设置、F3 VAD/延迟 P50/P90 与 JSON 试玩日志下载实测通过 |

### 3.4 阶段 3 详细任务账本（6 / 6 · 已完工待签收）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S3-01** | `AIProvider` + Zod Schemas + Prompts + `fallbacks.ts` 静态库 | `[x]` | `src/ai/{AIProvider,schemas,prompts,fallbacks}.ts`, `src/config/{cards,topics}.ts` | OpenAI 兼容客户端、BYOK 透传不落盘、LLM 20/min 限流、6 议题×中英 + 45 中/26 英抬杠句 + 稻草人模板 + 12×2 守卫追问全部落地 |
| **S3-02** | `/api/analyze` 服务端后处理 + 前端 `AiQueueSystem` 防并发/防过期 | `[x]` | `src/app/api/analyze/route.ts`, `src/game/systems/AiQueueSystem.ts` | 原文子串校验 + `wowOnCooldown` 硬拦截 + 2 句/6s 触发 + 并发 1 + 6s 超时与过期丢弃，无 Key 返回 `200 source: fallback` 零报错 |
| **S3-03** | `BubbleLayer` + `keywordMatch.ts` + 双通道破防 + 嘴硬/眩晕演出 | `[x]` | `src/combat-math/keywordMatch.ts`, `src/combat-math/__tests__/keywordMatch.test.ts`, `src/game/systems/BubbleLayer.ts`, `src/game/entities/Monster.ts` | 2 行羊皮纸气泡与防重叠、复读鹦鹉/抬杠松鼠嘴硬(-50%)/稻草人谬误、关键词+AI 双通道破防、1.5s 眩晕摇晃问号+气泡炸字+×2易伤×3金币，单测 8/8 通过 |
| **S3-04** | `localWow.ts` + `WowSystem` 卡槽 + 5 大绝招/Buff 专属起手与全屏演出 | `[x]` | `src/combat-math/localWow.ts`, `src/game/systems/WowSystem.ts`, `src/game/systems/FxSystem.ts`, `src/components/{BattleHUD,DebugVoiceBar}.tsx` | 5 种 Wow 演出（刻字巨型橡果陨石 / 3 落叶旋风 / 霜露冻结 / 灵感过载光柱 / 哑口无言波）、3 格卡槽+`1/2/3`释放+自动释放开关、萤火织者 +35% 被动全部实测通过 |
| **S3-05** | `/api/topic-prep`（`topic` + `guardian` 双模式超时兜底） | `[x]` | `src/app/api/topic-prep/route.ts` | `topic` 4s / `guardian` 3s 超时自动切静态库，无 Key 实测返回完整论点与追问 JSON |
| **S3-06** | 30 条标注语料 Wow 校准脚本与单测（精确率 ≥ 70%） | `[x]` | `scripts/calibrate-wow.mjs`, `src/ai/__tests__/wowCalibration.test.ts` | 10 正例 + 20 负例离线校准 **TP=10 FP=0 FN=0 TN=20（Precision 100%, Recall 100%, 10/10 精确匹配类型）**，支持 `--live` 真模型实测 |

### 3.5 阶段 4 详细任务账本（7 / 7 · 已完工待签收）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S4-01** | `RunDirector` 状态机、计时暂停规则与高度计 | `[x]` | `src/config/run.ts`, `src/game/systems/RunDirector.ts`, `src/game/systems/__tests__/runDirector.test.ts` | 全状态机流转、爬藤/选卡/守卫/时间到计时暂停与每层 30m 高度计，12 条新单测全部通过（总 51/51） |
| **S4-02** | `VineSystem`、动态生长开花藤蔓与 3s `ClimbCutscene` | `[x]` | `src/game/systems/VineSystem.ts`, `src/game/entities/Vine.ts`, `src/game/map/ClimbCutscene.ts` | 论战精英/自由内容涨能（声波弹 0 能量）、能量飘字、分节弹性生长开花+残怪逃离、3s 树皮 120px/s 视差爬藤过场实测通过 |
| **S4-03** | L1–L5+ 多层配置、分层明暗色调曲线与战局动态微调 | `[x]` | `src/config/layers.ts`, `src/game/core/AssetLoader.ts`, `src/game/map/LayerStage.ts`, `src/game/systems/LightingSystem.ts` | L1 极暗根洞(0.62) → L2 暗藤廊(0.48) → L3 叶海(0.32) → L4 云顶(0.28) → L5+ 晚霞/星夜/极光循环；枭王展盾压暗与最后 30s 红脉动 |
| **S4-04** | 10 张三选一升级池、`UpgradeSystem` 与 `UpgradePicker`（语音+点击） | `[x]` | `src/config/upgrades.ts`, `src/game/systems/UpgradeSystem.ts`, `src/components/UpgradePicker.tsx` | 10 张卡含「藤蔓亲和」、首次必出「屏息咏唱」、叠层上限 3 级、支持 `picking` 语音念卡名/序号及点击/`1/2/3` 选择 |
| **S4-05** | 论战攀登、150s 论点动摇与杠精枭王 Boss 战动作/三通道破盾 | `[x]` | `src/game/entities/Monster.ts`, `src/game/systems/{AutoMoveSystem,SpawnSystem,CombatSystem}.ts` | L1(2)/L2(2)/L3(3) 论点精英 + 150s 动摇；L4 枭王 3 层 80 盾、2s 审题时缓、三通道破盾 2.5s 眩晕、8s 红线俯冲躲避、12s 召鹦鹉实测通过 |
| **S4-06** | 自由攀登时长、`TimeUpPanel`、攀登进度 HUD 与开发开局/暂停菜单 | `[x]` | `src/components/{TimeUpPanel,RunSetupModal,BattleHUD,DebugVoiceBar,BattleCanvas}.tsx`, `src/store/useGameStore.ts` | 3/5/8 分钟/不限时、云顶守卫 AI 引用追问、`TimeUpPanel` 三选、右侧小树高度计、暂停下树结算、无 Key 双模式完整可玩 |
| **S4-07** | 难度曲线公式与阶段 4 视听音效 | `[x]` | `src/config/run.ts`, `src/game/core/{AudioSynth,BgmPlayer,GameEngine}.ts` | `(1+0.25×层)×(1+0.04×分)` 难度曲线、30 怪上限、新增 `vine_grow`/`vine_bloom`/`climb`/`owl_hoot`/`time_up` 音效、L4+ BGM 强度强化 |

### 3.6 第三阶段（阶段 5 + 阶段 6）详细任务账本（8 / 8 · V1.0 全部完工）

| 任务 ID | 任务名称 | 状态 | 目标产出 | 验收记录 |
| :---: | :--- | :---: | :--- | :--- |
| **S5-01** | L0 树下营地 6 步新手教学房 `TutorialDirector` | `[x]` | `src/config/layers.ts` (`L0_CAMP_LAYER`), `src/game/systems/TutorialDirector.ts`, `src/game/systems/__tests__/tutorialDirector.test.ts` | 6 步完整教学、首次清空存档自动进入、支持跳过与重玩、完成后 +20 金币，单测 3/3 通过 |
| **S5-02** | `LobbyView` 树下营地大厅（呼吸/平A预览、模式/议题/时长、测麦） | `[x]` | `src/components/LobbyView.tsx`, `src/components/GameShell.tsx` | L0 暮林篝火动效 + 角色呼吸与切角/升级招牌平A预览 + 双模式/议题/时长 + 实时 `MicMeter` 测麦与耳机提示 |
| **S5-03** | 铁匠铺武器 Lv.1–5 数值与三阶视觉进化（CR-006） | `[x]` | `src/store/useMetaStore.ts`, `src/components/LobbyView.tsx`, `src/game/systems/CombatSystem.ts` | 每级 `BaseAtk × 1.12`，费用 `[0, 30, 70, 140, 240]`，Lv.1–2/3–4/5 三阶像素外观与弹道实测进化 |
| **S5-04** | `SettingsModal` + `useMetaStore` SSR 安全持久化 | `[x]` | `src/components/SettingsModal.tsx`, `src/store/useMetaStore.ts`, `src/store/__tests__/metaStore.test.ts` | 金币、武器等级、历史战报（上限 20）、最佳高度、BYOK/音量/自动释放/调试栏与教学标记刷新持久化保留，单测 6/6 通过 |
| **S6-01** | `/api/summary` + `SummaryView` 金句战报页 | `[x]` | `src/app/api/summary/route.ts`, `src/components/SummaryView.tsx` | 强模型评级 `S/A/B/C` + ≤60 字短评 + ≤3 条高光，无 Key 本地加权兜底实测通过，完整战报与金句卡展示 |
| **S6-02** | `exportPoster.ts` 纯 Canvas 像素锐利 `1080×1440` 海报导出 | `[x]` | `src/utils/exportPoster.ts` | 纯 Canvas 2D `360×480 → 3× 最近邻 1080×1440` PNG 导出（零 `html2canvas`），浏览器实测下载并目视确认像素锐利、中文零缺字 |
| **S6-03** | 全局错误边界、`AudioContext` 恢复与多视口稳定性打磨 | `[x]` | `src/components/ErrorBoundary.tsx`, `src/game/core/{AudioSynth,BgmPlayer}.ts` | React 错误边界、挂起音频自动恢复、零 Hydration 警告、全链路端到端浏览器实测通过 |
| **S6-04** | `Dockerfile`、Vercel 部署说明、`README.md` 与 `LICENSES.md` 终检 | `[x]` | `Dockerfile`, `README.md`, `art-src/LICENSES.md` | Standalone 多阶段 Docker 镜像、Vercel `hkg1`/`sin1` 与香港 VPS 说明、快捷键与美术管线手册、许可终检完成 |

---

## 4. 阶段 0 美术资产台账（87 张正式 PNG 全部签收）

| 资产 ID | 类别 | 规格与文件数 | 当前版本 | 调色板校验 | Agent 自检 | 人工确认 | 修改备注 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `bg_l0_camp` | 场景 | 640×360 (1) | **v1.1** | `[x]` | 2 | `[x]` | `darkenSteps: 0`，暮林紫蓝天际 + 篝火帐篷 + 密林盘根 |
| `bg_l1_roots` | 场景 | 640×360 (1) | **v1.1** | `[x]` | 2 | `[x]` | `darkenSteps: 0`，盘根洞口与发光蘑菇纹理清晰 |
| `bg_l2_trunk` | 场景 | 640×360 (1) | **v1.1** | `[x]` | 2 | `[x]` | 修复原图互换 + `darkenSteps: 0`，巨树主干与垂藤栈道 |
| `bg_l3_canopy` | 场景 | 640×360 (1) | **v1.1** | `[x]` | 2 | `[x]` | `darkenSteps: 0`，密林紧迫八角木台 + 斑驳光束 |
| `bg_l4_cloud` | 场景 | 640×360 (1) | **v1.0** | `[x]` | 1 | `[x]` | 云顶古树梢与翻涌云海擂台 |
| `bg_l5_variants` | 色板替换 | 640×360 (3) | **v1.0** | `[x]` | 1 | `[x]` | `l5_dusk` / `l5_night` / `l5_aurora` 自动色板替换 |
| `tile_bark` | 贴图 | 64×64 (1) | **v1.0** | `[x]` | 1 | `[x]` | 爬藤过场用竖向无缝古树皮 |
| `hero_acorn_knight` | 英雄 | 32×32 (5) | **v1.0** | `[x]` | 1 | `[x]` | `acorn_knight_{idle0,idle1,cast,hurt,flash}.png` |
| `hero_firefly_weaver` | 英雄 | 32×32 (5) | **v1.1** | `[x]` | 2 | `[x]` | `firefly_weaver_{idle0,idle1,cast,hurt,flash}.png`（已修互换，紫斗篷完整） |
| `hero_feather_ranger` | 英雄 | 32×32 (5) | **v1.0** | `[x]` | 1 | `[x]` | `feather_ranger_{idle0,idle1,cast,hurt,flash}.png`（Rust 锈橙避开绿叶） |
| `weapon_tiers` | 三阶武器 | 9 张 (每职业 Lv.1/3/5) | **v1.1** | `[x]` | 1 | `[x]` | `acorn_sword{,_lv3,_lv5}`, `firefly_staff{,_lv3,_lv5}`, `leaf_bow{,_lv3,_lv5}` |
| `mon_parrot` | 小怪 | 24×24 (5) | **v1.0** | `[x]` | 1 | `[x]` | `parrot_{idle0,idle1,attack,hurt,flash}.png` |
| `mon_squirrel` | 小怪 | 24×24 (5) | **v1.0** | `[x]` | 1 | `[x]` | `squirrel_{idle0,idle1,attack,hurt,flash}.png` |
| `mon_scarecrow` | 精英 | 40×40 (5) | **v1.0** | `[x]` | 1 | `[x]` | `scarecrow_{idle0,idle1,attack,hurt,flash}.png` |
| `mon_owl_king` | Boss | 80×80 (5) | **v1.0** | `[x]` | 1 | `[x]` | `owl_king_{idle0,idle1,attack,hurt,flash}.png`（绯红披风完整） |
| `ui_and_fx_pack` | 代码生成 | 34 张 (UI 13 + FX/藤蔓 21) | **v1.2** | `[x]` | 1 | `[x]` | 含九宫格气泡/面板、5 卡牌图标、藤蔓 4 件、剑气/箭矢/能量球/星爆/砸地波/护盾/法阵/问号/光圈/阴影/粒子 |

---

## 5. 阶段 1–6 里程碑清单（概览索引）

### 第一阶段（续）
- [x] **S1-01** `GameEngine` 主循环、事件总线、UI 快照
- [x] **S1-02** `LayerStage`（L3 多边形、刷怪点、光源、粒子、`P` 键）
- [x] **S1-03** `AutoMoveSystem` + 需求一朝向优先级状态机
- [x] **S1-04** `density.ts` 密度公式 v2 + Vitest 单元测试
- [x] **S1-05** 双层伤害（声波弹 + 字弹防溢出）+ 需求三/CR-006（三职业专属平A + 武器 Lv.1/3/5）+ CR-010（命中头顶弹词 + Wow 全屏绝招）
- [x] **S1-06** 需求二（呼吸待机 + Q弹移动小跑）+ 需求四（鹦鹉/松鼠/稻草人攻击动作与特效）
- [x] **S1-07** 需求五（英雄/小怪受击、无敌闪烁、言灵护体、阵亡爆散）
- [x] **S1-08** `LightingSystem`（L3 遮罩与光圈）、`AudioSynth`、`DebugVoiceBar`、`F3` 面板
- [x] **S2-01** AudioWorklet + 自适应底噪 VAD + Onset + 回声防护
- [x] **S2-02** `/api/stt`（SenseVoice 标签清洗、BYOK、限流、无 Key 降级）
- [x] **S2-03** `BgmPlayer` 播放与说话压低音量
- [x] **S2-04** Space 时缓状态机 + 需求三（屏息咏唱蓄力姿态与爆发动作）
- [x] **S2-05** `BattleHUD` 基础版 + 话题火种 + 权限引导 + 试玩日志导出
- [ ] **GATE-1** 🚦 手感关口（5 人真麦实测 + 每分钟藤蔓能量采集）

### 第二阶段
- [x] **S3-01** `AIProvider` + Zod + Prompts + 限流 + `fallbacks.ts` 静态库
- [x] **S3-02** `/api/analyze` 服务端后处理 + 前端防并发/丢弃过期
- [x] **S3-03** `BubbleLayer` + 双通道破防 + 需求五（嘴硬格挡 + 破防眩晕摇晃）
- [x] **S3-04** Wow 映射 + 卡槽 + 需求三（3 大招 + Buff 专属起手与全屏演出）
- [x] **S3-05** `/api/topic-prep`（`topic` + `guardian` 双模式）
- [x] **S3-06** 30 条标注语料 Wow 校准（精确率 ≥ 70%）
- [x] **S4-01** `RunDirector` 状态机、计时暂停与高度计
- [x] **S4-02** `VineSystem`、藤蔓生长开花与 3s `ClimbCutscene`
- [x] **S4-03** L1–L5+ 配置 + 需求六（分层明暗色调体系 + 战局动态微调）
- [x] **S4-04** 三选一升级（`picking` 念卡名 + 10 张卡池）
- [x] **S4-05** 论战攀登 + 需求四/五（杠精枭王俯冲/召唤/展盾/破盾眩晕动作）
- [x] **S4-06** 自由攀登（时长、能量表、云顶守卫、`TimeUpPanel`）
- [x] **S4-07** 难度曲线与 L1–L3 / L4+ BGM 切换

### 第三阶段
- [x] **S5-01** L0 树下营地 6 步新手教学房 `TutorialDirector`
- [x] **S5-02** `LobbyView`（暮林篝火营地、选角待机呼吸/平A预览、模式/议题/测麦）
- [x] **S5-03** 铁匠铺 Lv.1–5 数值与三阶武器视觉进化（CR-006）
- [x] **S5-04** `SettingsModal` + `useMetaStore` 持久化
- [x] **S6-01** `/api/summary` + `SummaryView` 金句战报页
- [x] **S6-02** `exportPoster.ts` 像素锐利 `1080×1440` 海报导出
- [x] **S6-03** 10 分钟稳定性压测、多视口与错误边界
- [x] **S6-04** `Dockerfile`、Vercel 说明、`README.md` 与 `LICENSES.md` 终检

---

## 6. 变更记录（Change Log）

| 变更编号 | 日期 | 触发来源 | 变更内容摘要 | 影响阶段 |
| :---: | :--- | :--- | :--- | :--- |
| **CR-001** | 2026-12-26 | 用户需求 | 建立 `doc/execution/` 三阶段执行文档包与账本；纳入 6 项美术/动作/氛围核心要求：① 角色与小怪多位置朝向；② 静止呼吸感；③ 平A与绝招动作分别设计；④ 小怪攻击动作；⑤ 受击动作反馈；⑥ 密林树木更密集紧迫、整体更暗且分阶段明暗色调递进。明确 L3 正式场景需重制。 | 阶段 0、1、2、3、4、5 |
| **CR-002** | 2026-12-26 | 用户确认 | 锁定阶段 0 四项决策：Q-01 选 A（左右镜像 + 360° 独立旋转武器）；Q-02 选 A（身体与武器拆分 + 轻量关键帧：2 帧真像素呼吸 + 绝招/攻击/受击关键帧 + 程序化动效）；Q-03 选 A（英雄 32×32 / 小怪 24×24 / 精英 40×40 / Boss 80×80）；Q-04 选 B（暂不转第 3 首 BGM，清理 `art-src/0x72/` 并更新 `LICENSES.md`）。 | 阶段 0、1、3、4 |
| **CR-003** | 2026-12-26 | 外部配额阻塞 | 内置 `image-generator` 触发 HTTP 429 后，成功转由 Gemini 网页端完成全部 16 张原图生成并存入 `art-src/raw/`，全部经 `scripts/art/pixelize.mjs` 像素化并通过视觉自检。 | 阶段 0 |
| **CR-004** | 2026-12-26 | 用户反馈 | 修复 L0–L3 场景因“暗调 Prompt + `darkenSteps` + 运行时遮罩”导致三重压暗的问题；所有场景图 `darkenSteps` 统一设为 `0`，层次明暗完全由运行时 `LightingSystem` 遮罩精准控制。 | 阶段 0、1、4 |
| **CR-005** | 2026-12-26 | 用户确认（方案 A） | 独立小武器改由 `gen-assets.mjs` 代码精绘；4 只怪物仅需 AI 生成基础本体，其 `attack` 前倾打击帧连同 `idle1/hurt/flash` 由 `pixelize.mjs` 像素级自动派生。 | 阶段 0、1 |
| **CR-006** | 2026-12-27 | 用户反馈 | 确立三职业严格区分攻击形态（骑士挥剑斩击 / 法师追踪能量球+星爆 / 游侠拉弓穿透箭，禁止复用小蓝球）并强化肉鸽高频打击感与特效；采用「路线 1：武器三阶进阶进化（Lv.1→Lv.3→Lv.5）」补齐 6 把进阶武器与 7 套战斗特效贴图，在 `/dev/style` 验收通过。 | 阶段 0、1、5 |
| **CR-007** | 2026-12-27 | 用户签收 | 用户验收通过阶段 0；清理临时目录 `public/assets/poc/`，最终保留 **87 张正式 PNG**（`check-palette` 零违规），整理 §7 阶段 1 交接清单。 | 阶段 0 → 阶段 1 |
| **CR-008** | 2026-12-27 | 用户定名 | 正式启用新项目名 **《言灵之树（VoxSpire）》**（原暂定名「言灵地牢 / VoxDungeon」），已同步页面标题并推送至 `https://github.com/GiaoGen/VoxSpire`。 | 全局 |
| **CR-009** | 2026-12-27 | 阶段 1 启动规划 | 完成阶段 1（`S1-01` ~ `S1-08`）工程架构拆解、L3 八角木台几何与刷怪点规划、PixiJS v8 像素字弹缓存方案（`PixelGlyphCache`）及预期验收效果说明，并同步建立 `§3.2 阶段 1 详细任务账本`。 | 阶段 1 |
| **CR-010** | 2026-12-27 | 用户确认与补充需求 | ① 确认首页 `/` 直接作为阶段 1 L3 实战台入口（保留跳 `/dev/style` 链接）；② 调整中英文字弹显示逻辑：**仅经过过滤/AI 判定有必要转化的有效语句才触发文字显示，且在武器/弹道命中怪物瞬间弹出在被击小怪头顶**（预留 AI 返回语句字段接口）；③ **Wow Point 触发全屏超级爽感绝招打击**（全屏像素金句横幅 + 英雄施法阵 + 全场冲击波/陨石/星爆打击 + 强顿帧震屏 + 暴击爆散），阶段 1 先落地完整演出管线与调试触发。 | 阶段 1、3 |
| **CR-011** | 2026-12-27 | 浏览器实测修复 | PixiJS v8 在 640×360 像素画布下默认改用原生 `canvas` 渲染器（保留 `?renderer=webgl` 切换），彻底消除无 GPU/软件 WebGL 环境空白帧问题，同时配合 `LightingSystem` 20Hz 光照图节流使 30 怪满屏压测帧率跃升至 **91–109 FPS**；修复 `BattleCanvas` `box-content` 严格整数尺寸与 `F3` 面板锚定位置。 | 阶段 1+ |
| **CR-012** | 2026-12-27 | 阶段 1 签收 → 阶段 2 启动 | 用户验收通过阶段 1，正式启动阶段 2（`S2-01 ~ S2-05`）：真实麦克风 AudioWorklet+VAD+回声防护、`/api/stt`（BYOK/限流/无 Key 降级）、`BgmPlayer` 压低音量与低通、Space 时缓与屏息咏唱蓄力动作、话题火种与 F3 试玩日志导出。 | 阶段 2 |
| **CR-013** | 2026-12-27 | 启动阶段 3 | 正式启动第二阶段 · 阶段 3（`S3-01 ~ S3-06`）：AI 抬杠大脑（`/api/analyze`、`/api/topic-prep`、静态兜底库）、九宫格羊皮纸气泡层与双通道破防、嘴硬/眩晕演出、5 大 Wow 绝招与 3 格卡槽、30 条语料 Wow 校准。 | 阶段 3 |
| **CR-014** | 2026-12-27 | 启动阶段 4 | 阶段 3 验收通过，正式启动阶段 4（`S4-01 ~ S4-07`）：`RunDirector` 多层攀登状态机、L1–L5+ 分层明暗色调演进、藤蔓生长开花与 3s 爬藤过场、10 张三选一升级（支持语音念卡名）、论战/自由双模式与杠精枭王/云顶守卫 Boss 战。 | 阶段 4 |
| **CR-015** | 2026-12-27 | 启动第三阶段（V1.0 冲刺） | 第二阶段已签收并推送 `8300fd6`，正式启动第三阶段（阶段 5 + 阶段 6，`S5-01 ~ S6-04`）：L0 营地 6 步新手教学、树下营地大厅、铁匠铺 Lv.1–5 三阶视觉进化、设置持久化、`/api/summary` + `SummaryView`、纯 Canvas `1080×1440` 像素海报、错误边界与 Docker/README 上线交付。 | 阶段 5、6 |
| **CR-016** | 2026-12-27 | V1.0 上线与关卡重构交接 | 清理 `TempSpawnSystem.ts`，新增 `vercel.json`（`hkg1`），推送 V1.0（`1a523ae`）并绑定 Vercel 自动部署上线 `https://voxspire.vercel.app`；编写 `doc/execution/HANDOFF_LEVEL_REDESIGN.md` 供新对话重构关卡形式。 | 全局 → 关卡改版 |
| **CR-017** | 2026-12-27 | 启动 V1.1 关卡重构与肉鸽升级 | 按 `doc/execution/V1_1_LEVEL_AND_ROGUELITE_REDESIGN.md` 分 6 阶段实施 V1.1；完成 **V1.1-P1**：新增 `scripts/gen-v11-assets.mjs` 并串联至 `npm run assets`，生成 18 把职业武器 + 18 张武器/怪物打击特效 + 9 种新怪物（×5 帧 = 45 张）+ 3 张 `160×180` 英雄半身立绘（共新增 84 张 PNG，全库 **171 张 PNG 0 违规**）；在 `art/assets.json` 补齐 AI 精修 Prompt 登记、`AssetLoader.ts` 完成全量 163 贴图 Key 注册、`/dev/style` 新增 V1.1 资产陈列页签。 | V1.1-P1 |
| **CR-018** | 2026-12-27 | 完成 V1.1-P2 双模式去藤蔓与实时计分 | 删除 `Vine.ts` / `VineSystem.ts` / `ClimbCutscene.ts` 与 `vine_affinity`；新增 `progression.ts`、`contentValue.ts`、`ScoreSystem.ts` 与 `PortraitTransitionOverlay.tsx`；重写 `RunDirector.ts`（无尽单场景分数波次 + 2500 分首领波 / 议题 4 层严苛分数+精英双门槛 + 2.0s 立绘切层转场）；升级 `/api/analyze`（`contentEval` 实时内容价值分，离线模拟 800ms 延迟飞分）与 `/api/summary`（四维评价 + 局后结算额外加分）；同步改造 `GameEngine`、`CombatSystem`、`BattleHUD`（移除右侧小树进度条，新增顶部实时总分板与 AI 延迟飞分条）、`SummaryView` 与 `TutorialDirector`；62/62 单测、typecheck、lint、171 张资产校验全绿。 | V1.1-P2 |
| **CR-019** | 2026-12-27 | 完成 V1.1-P3 金币兑换商店、角色无限等级与 13 种生态怪物 | 新增 `src/config/weapons.ts`（18 把职业武器完整档案与精炼倍率）、`src/game/systems/ShopSystem.ts`（4 格货架、低金币免费/10金保底、刷新涨价、磨砺升级无限叠加与中英语音直控）与 `src/components/ShopModal.tsx`（含顶部 `★ LEVEL UP!` 金光横幅、品质色边框与 3 按钮底栏），正式删除 `UpgradePicker.tsx`；新增 `coin_magnet`（吸金狂潮）与 `crit_master`（暴击大师）词条；在 `Player.ts` / `CombatSystem.ts` / `GameEngine.ts` 实装角色无限等级属性增长（ATK/MaxHP/攻速/暴击率）与换装炫光；将怪物图鉴从 4 种扩充至 **13 种**（9 种新生态怪专属 AI：毒菇孢子波、钻地鼹半透明突进、古根石像鬼大震地、硬壳甲虫 -25% 护甲破壳、垂藤蝠 Z 字飞行、花粉灵中距远程花粉弹、变色蜥半隐身绕侧突刺、大胡蜂红线冲刺连蜇、云雾乌鸦掠袭与枭王召唤），同步改造 `layers.ts`（L1–L4 差异生态与专属论点精英）与 `SpawnSystem.ts`（无尽模式按分数阶梯解锁波次）；在 `BattleHUD` 展示当前武器图标与精炼、`DebugVoiceBar` 新增 `+100金`/`开商店`/`W1–W6` 切武器；新增 `shopSystem.test.ts`，68/68 单测与构建全绿。 | V1.1-P3 |
| **CR-020** | 2026-12-27 | 完成 V1.1-P4 18 把酷炫武器独立弹道机制与专属动效/音效 | 全面升级 `VoiceBolt.ts`、`WordBullet.ts`、`CombatSystem.ts`、`FxSystem.ts`、`AudioSynth.ts` 与 `Monster.ts`（新增 `chillTimer` `-40%` 霜冻缓速），为三大职业全部 **18 把武器** 实装 18 套独立 `WeaponArchetype` 机制与 61 色像素特效/合成音效：骑士 6 剑（月牙剑气、150° 琥珀烈焰宽斩、荆棘链锯延迟二段撕裂+破防增伤 35%、雷霆圣树大剑 2–3 跳像素连锁闪电、破晓双光刃 X 型贯屏交叉波、绯红龙息圣剑 3 道扇形龙息波+熔岩环）；法师 6 杖/典（追踪萤火、霜晶秘典 42px 冰环缓速、唤雷天穹杖 0 延迟贯顶天雷柱、虚空星仪轮双子螺旋星轨+紫金电弧、极光折射权杖三色主光束+三叉折射分裂、圣树创世圣典旋转法阵+3 连星陨轰炸）；游侠 6 弓/炮（穿透羽箭、疾风三连弩 3 支扇形风刃箭、爆裂松果炮 54px 火球大爆炸、磁轨金羽狙击弓全屏瞬时穿透金光束+音爆环、幻影回旋月刃去程穿透+回程二次切割、苍穹箭雨神弓命中触发 6 支斜落光羽箭雨）；精炼等级 `+N` 同步放大所有武器特效规模；新增 `weapons.test.ts`，全量单测、lint、typecheck 与生产构建全绿。 | V1.1-P4 |
| **CR-021** | 2026-12-27 | 完成 V1.1-P5 动态电影感镜头系统与视口解耦 | 新增 `src/game/systems/CameraSystem.ts`（纯 TS、`rawDt` 驱动、4 优先级状态机：开战 `RUN_INTRO` 1.38× 英雄特写 1.5s 后平滑推回 / `SPACE_CHARGE` 蓄力 1.26×→1.42× 推近与释放回弹 `RELEASE_SNAP` / `HIGHLIGHT_PULSE` 覆盖 Wow、破防、Boss 降临、每 5 级突破与 25–35s 战意特写 + 防晕冷却 / 常态 `OVERVIEW` 1.0×，严格视口边界夹紧零黑边露底）；重构 `LayerStage.ts` 拆分 `worldRoot` 与 `screenRoot`，同步拆分 `LightingSystem.ts` 为 `worldContainer`（光照遮罩与光圈随世界缩放）+ `screenContainer`（蓄力暗角/受击红边/金闪/霜冻闪 1:1 屏幕空间），升级 `BubbleLayer.ts` 通过 `CameraSystem.worldToScreen()` 投影坐标确保任意缩放下气泡 100% 锐利且不裁边；在 `AudioSynth.ts` 新增 `playZoomWhoosh`，在 `useMetaStore.ts` 与 `SettingsModal.tsx` 实装并持久化「镜头动态推拉（标准 / 柔和 / 关闭）」无障碍选项；新增 `cameraSystem.test.ts`，全量单测与构建全绿。 | V1.1-P5 |
| **CR-022** | 2026-12-27 | 完成 V1.1-P6 双层排行榜（Postgres-ready）与全链路终检收官 | 新增 Postgres 15+ 建表脚本 `db/schema.sql`（`leaderboard_entries` 主表 + 三组索引 + V1.2 `users/billing/entitlements` 预留位）、`src/config/leaderboard.ts`（无尽总榜 `endless` + 6 个内置议题独立榜 `topic:<id>` + 自定义议题榜）、`src/server/leaderboardRepo.ts`（`LeaderboardRepository` 统一抽象层：配置 `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` 自动走 Postgres PostgREST，未配置时零报错降级 `NoopLocalLeaderboardRepo`，预留 V1.2 `claimGuestEntries`）与 `/api/leaderboard`（GET/POST + Zod 校验 + IP 限流）；升级 `useMetaStore.ts` 至 `voxspire_meta_v2`（无缝迁移 `v1` 存档、持久化 `guestId`、`playerName`、`bestScore`、分桶 Top-20 本地榜与防重复结算发奖，默认关闭调试栏 `showDebugBar: false`）；新增 `LeaderboardPanel.tsx` 并联调 `LobbyView.tsx`（模式文案更新、代号编辑、6 把职业武器库展示与「🏆 排行榜」标签页）、`SummaryView.tsx`（实时排名徽章、`★ NEW RECORD #1!`、最终武器与局外松果币奖励、内嵌榜单）、`exportPoster.ts`（总分 + 排名 + 最终武器像素图 `1080×1440` 海报）与 `GameShell.tsx`；新增 `leaderboard.test.ts`，全量终检 **171 张 PNG 0 违规 / typecheck 0 错 / lint 0 错 / 15 测试套件 82/82 全绿 / `next build --webpack` 成功**，V1.1 全部 6 个阶段（P1–P6）正式收官。 | V1.1-P6（V1.1 收官） |
| **CR-023** | 2026-12-28 | Safari 全面兼容适配（黑苹果真麦实测支持） | ① 新增 Safari 原生支持的 MP3 音轨 `public/audio/bgm_{lobby,battle}.mp3`，升级 `BgmPlayer.ts` 自动检测 `canPlayType('audio/ogg; codecs="vorbis"')` 优先加载 MP3 并支持双回调/Promise `decodeAudioData` 及中断恢复；② 升级 `MicMeter.ts` 与 `VadRestSttProvider.ts` 在点击手势同步阶段先创建并 `resume()` `AudioContext` 再调用 `getUserMedia()`，补充 `OverconstrainedError/NotReadableError` 自动降级 `{ audio: true }`，为 `MicMeter` 的 `AnalyserNode` 接静音汇节点解决 WebKit 零电平问题；③ 为 `VadRestSttProvider.ts` 新增无云端 API Key 时自动启用的 `SpeechRecognition / webkitSpeechRecognition` 兜底（同时保留 0ms VAD 声波弹，填入 BYOK 后自动切回极速 `/api/stt`）；④ `AudioSynth.ts` 与 `GameEngine.ts` 增加开麦后输出上下文自动恢复；⑤ 修复 `globals.css` 的 `image-rendering: pixelated` 顺序与 `MicPermissionGuide.tsx` Safari 授权指引。 | Safari 适配补丁 |
| **CR-024** | 2026-12-28 | 修复 Safari 战斗/教学画布偶发黑屏（PixiJS v8 CanvasRenderer 竞态与 WebKit 合成修复） | ① 重写 `AssetLoader.ts` 彻底绕过 PixiJS v8 默认的 `blob:` Web Worker + `createImageBitmap`（改为主线程 `new Image()` + `img.decode()` 限流并发 20 加载并复用模块级 `ImageSource` 贴图缓存，同时全局关闭 `loadTextures.config.preferWorkers / preferCreateImageBitmap`）；② 在 `GameEngine.ts` 的 `app.init()` 启用 `autoStart: false` + `backgroundAlpha: 0`（绕开 WebKit `getContext('2d', { alpha: false })` 刷新首次不重绘黑屏 Bug），待资源与场景全部初始化完成并预渲染首帧光照与镜头后再 `app.render()` + `app.start()`；③ `BattleCanvas.tsx` 为 `canvasHostRef` 补充 `absolute inset-0` 与显式像素尺寸防止 Safari `box-content` 高度塌陷；④ `GameEngine.destroy()` 与 `LightingSystem.destroy()` 归零 canvas 宽高释放 Safari 单页画布显存配额并保留共享贴图缓存；⑤ 补丁 `patchSafariWebGLPrecisionGuard()` 解决黑苹果 Safari `getShaderPrecisionFormat` 返回 `null` 导致的 PixiJS v8 `getMaxFragmentPrecision` 崩溃。 | Safari 黑屏热修 |
| **CR-025** | 2026-12-28 | V1.2 实玩体验深度重塑（去局前/局中铁匠铺、右侧文字流、波次制+随机宝箱+休整反驳、固定单场景选图、三档强度平衡） | ① **营地改造**（`LobbyView.tsx`、`GameShell.tsx`）：移除铁匠铺与开局前升级逻辑，放大展示当前英雄局内可获得的 **6 把专属武器图鉴**；右侧「语言」下方新增 **6 张对战地图场景选择**（`SELECTABLE_MAPS`）与 **三档战斗强度**（`chill` 悠闲畅聊 / `standard` 标准论战 / `hyper` 极速狂潮）；② **对战文字视野清理**（`CombatFeedRail.tsx`、`FxSystem.ts`、`BattleHUD.tsx`、`BattleCanvas.tsx`）：移除怪物头顶命中词与中央大字横幅/AI 飞分/STT 提示/话题火种，改为对局画面内部右侧无底透明瞬时浮字（3.6–4.2s 自动淡出）与完整技能卡弹窗，视口升级为 16:9 像素锐利撑满全屏；③ **连续肉鸽波次 + 约 2.5–3 分钟休整 + 镜头推进开箱 + 状态预览 + 红色大字倒计时**（`TreasureChest.ts`、`ChestLootSystem.ts`、`WaveIntermissionOverlay.tsx`、`CameraSystem.ts`、`Monster.ts`、`/api/wave-rebuttal`、`RunDirector.ts`、`SpawnSystem.ts`、`GameEngine.ts`）：移除局内商店弹窗、HUD Boss 框与 Boss 头顶气泡（Boss 改为头顶加长专属血条与护盾条），每 3 波连续刷怪后进入休整空档，宝箱按 1>2>3 加权掉落，英雄开箱时镜头平滑推近 1.48× 庆祝，随后弹出 4.5s 自动关闭的状态预览并切入红色超大字倒计时（按 `Space` 直接开波）；④ **双模式固定单场景**与**三档强度数值重做**。 | V1.2 体验重塑 |
| **CR-026** | 2026-12-30 | 无尽模式升级为「⚡ ADHD 思维漫游模式」（随机起点词 + 异步 AI 严格逻辑裁判 + 硬跳激怒惩罚 + 神级圆场） | ① 新增 36 组双语趣味起点词库 `src/config/adhdSeeds.ts`、纯 TS 语义跨度计分与本地降级裁判 `src/combat-math/adhdScoring.ts`、异步逻辑裁判接口 `POST /api/adhd-judge` 与滑动窗口状态引擎 `src/game/systems/AdhdSystem.ts`；② 战斗保持 0ms 零阻塞，每 2 句/约 7.5s 异步评估思维链逻辑桥接（允许有解释的奇思妙想/类比/谐音，严格拦截无铺垫硬跳与原地打转）：有效跃迁按「离起点语义跨度 × 逻辑分 × 新领域 1.38× × 连跳倍率」发放高额加分并触发跨界技能卡掉落；硬跳触发 **方案 B 硬核惩罚**（清零连跳、右侧红字吐槽并激怒怪群 6 秒 + 刷出 3 只狂暴高速怪）；下一句巧妙圆回则触发 **「🌀 神级圆场」2× 逆转加分 + 眩晕怪群 + 掉落完整技能卡**；③ 同步改造 `LobbyView.tsx`、`BattleHUD.tsx`、`WaveIntermissionOverlay.tsx`、`RunSetupModal.tsx`、`SummaryView.tsx` 及 `leaderboard.ts`（升级为「⚡ ADHD 思维漫游榜」）。 | V1.2 ADHD 模式 |
| **CR-027** | 2026-12-30 | V1.3 Talk-First 肉鸽终极打磨（16向自动躲子弹+擦弹、3大0重叠生态+破土/绽放/空降出场、去战中涨MaxHP、4格动态装备+10秒自动铁匠铺、大号动效分数系统） | ① **16 方向 Context Steering 自动躲弹与擦弹**（`AutoMoveSystem.ts`、`CombatSystem.ts`）：预测 0.85s 敌方弹幕 TCPA + 圆形/胶囊 `GroundHazard` + 破土点规避 + 自动应急闪步（CD `1.8s→1.0s`）+ `14–30px` 擦弹 `闪!` 反馈（火花/灵感回充/+12%射速/战靴飞针反击）；② **3 大零重叠生态地图 + 27 怪图鉴 + 4 种出场演出**（`gen-v13-assets.mjs`、`AssetLoader.ts`、`layers.ts`、`monsters.ts`、`Monster.ts`、`SpawnSystem.ts`）：全库扩至 **251 张 61 色 PNG（0 违规）**；精简为 `thorn_hive`（荆棘虫巢）/ `spore_cavern`（幽菌回声窟）/ `cloudtop_aerie`（云顶风巢），每图 4 常规 + 2 精英 + 1 生态 Boss + 1 鎏金宝藏怪（0 重叠），实装 6 类标准弹幕模板与 `burrow`（破土钻出）/`bloom`（菌雾绽放）/`drop`（空中扑落）/`edge` 出场动画（0.55s 无伤预警）；③ **根治战中无敌 & 肉鸽高潮**（`progression.ts`、`characters.ts`、`difficulty.ts`、`constants.ts`、`Player.ts`、`ScoreSystem.ts`、`GameEngine.ts`）：移除战中涨 MaxHP/免费奶，改为休整入场「树心滋养 +15 MaxHP」，护甲乘算减伤上限 55%，骑士暴击回血 3.5s ICD，新增残血背水一战（`<30% HP`）、W2 宝藏怪+回血露珠、W3 末 15s 弹幕狂潮与 8s「语流沸腾 Fever」；④ **4 格动态缩放装备 + 10 秒自动铁匠铺 + Talk-First 自动化**（`equipment.ts`、`EquipmentSystem.ts`、`WaveIntermissionOverlay.tsx`、`WowSystem.ts`、`BattleCanvas.tsx`、`useMetaStore.ts`）：护甲/战靴/徽戒/护符按波次+难度动态升阶（W6 绝迹白装、W12+ 绝迹白蓝）、30% 旧装折抵、红字倒计时后自动切入 10s 铁匠铺（点击/1-3/语音买装、超时自动代购最优正向升级），绝招卡默认智能自动释放、麦克风跨局保持；⑤ **顶部大号无框动效分数**（`ScoreDisplay.tsx`、`BattleHUD.tsx`）：顶部天空区大号千分位平滑滚涨金字 + 3 档暴涨放大/震动/爆星粒子动画。 | V1.3 肉鸽打磨 |
| **CR-028** | 2027-01-01 | V1.4 桌面全屏零滚动重构、清理全部 API Key 入口、官方无立场精选议题与可挑战精简排行榜架构 | ① **全屏桌面端 0 滚动排版重构**（`LobbyView.tsx`、`SummaryView.tsx`、`RunSetupModal.tsx`、`SettingsModal.tsx`）：大厅与结算页均升级为 `lg:h-screen lg:overflow-hidden` 一屏无滚动呈现；大厅角色展示窗右侧改为 `2×3` 纯像素武器图标格（默认无文字，点击弹窗看详情）；结算页重构视觉层级（放大总分/评级/排名徽章 + 3 列横排羊皮纸金句卡/ADHD 思维路线条 + 2 行树灵评语/悬停四维明细 + 1×5 极简微数据带，原内嵌长排行榜改为按钮弹 `LeaderboardModal`）；② **彻底清理全部前端 API Key / BYOK 入口**（`LobbyView.tsx`、`SettingsModal.tsx`、`MicPermissionGuide.tsx`、`DebugVoiceBar.tsx`、`CombatFeedRail.tsx`、`BattleHUD.tsx`、`GameEngine.ts`、`SummaryView.tsx`、`api/stt/route.ts`）；③ **官方 12 题无立场精选议题库 + 后端友好防膨胀排行榜（单行 <1.2KB）**（`topics.ts`、`leaderboard.ts`、`db/schema.sql`、`leaderboardRepo.ts`、`api/leaderboard/route.ts`、`useMetaStore.ts`、`LeaderboardPanel.tsx`、`GameShell.tsx`、`exportPoster.ts`）：移除预设“立场”与自定义议题输入，改用随机推荐 `🎲 换一题`；三端共用严格裁剪器将 `highlights`（≤3×36字）、`adhdRoute`（≤10节点）、`aiComment`（≤50字）、`seedWord`/`topicTitle` 存入 `metadata JSONB`（`octet_length <= 1024B` + API `413` 防护 + 保持克制 3 索引）；新增双栏 `LeaderboardModal`，点任意名次查看分数拆解、金句/思维路线与评语，并可一键 **`⚔ 挑战`** 该议题或同一起点词直接开局！ | V1.4 排版与后端数据定型 |

---

## 7. 阶段 0 → 阶段 1 交接清单（Stage 1 Handoff Brief）

给即将接棒的 **阶段 1 实施 Agent**，开工前请先阅读以下要点（结合 [01_phase1_art_and_core_combat.md](./01_phase1_art_and_core_combat.md) 与 [04_art_and_animation_spec.md](./04_art_and_animation_spec.md)）：

### 7.1 已就绪可直接复用的核心代码与资源
- **调色板与层级明暗配置**：`src/game/core/palette.ts`（导出 `FOREST_PALETTE`、`OUTLINE_HEX`、`LAYER_ATMOSPHERES` 等；已配单测 `src/game/core/__tests__/stage0.test.ts`）。
- **整数缩放视口工具**：`src/game/core/Viewport.ts`（`LOGICAL_WIDTH = 640`, `LOGICAL_HEIGHT = 360`, `computeIntegerViewport`, `applyViewportCssVar`）。
- **像素字体与样式**：`src/app/globals.css` 已注册 `FusionPixel12` / `FusionPixel8`（位于 `public/fonts/`），页面底色为 `#141A16`。
- **动作手感参考实现**：`src/app/dev/style/StyleGalleryClient.tsx` 已验证三职业武器挂载偏移、正反手挥剑、贝塞尔追踪法球+星爆、穿透羽箭+金箭、Q 弹小跑、受击闪白/击退/顿帧/震屏参数，可直接迁移到 PixiJS `CombatSystem` / `FxSystem` / `Player` / `Monster`。
- **音频素材**：`public/audio/bgm_lobby.ogg`、`public/audio/bgm_battle.ogg` 已就绪（按 CR-002 暂不生成 `bgm_boss.ogg`）。

### 7.2 全部 87 张正式像素资产命名约定（`public/assets/`）
- **背景（9 张）**：`bg/{l0_camp,l1_roots,l2_trunk,l3_canopy,l4_cloud,l5_dusk,l5_night,l5_aurora,bark_tile}.png`
- **英雄（3 × 5 = 15 张，32×32，锚点 `0.5, 0.95`，默认朝右）**：
  - `heroes/{acorn_knight,firefly_weaver,feather_ranger}_{idle0,idle1,cast,hurt,flash}.png`
- **三阶武器（3 × 3 = 9 张，默认朝右，独立 360° 旋转）**：
  - `weapons/acorn_sword{,_lv3,_lv5}.png`
  - `weapons/firefly_staff{,_lv3,_lv5}.png`
  - `weapons/leaf_bow{,_lv3,_lv5}.png`
- **怪物（4 × 5 = 20 张，锚点 `0.5, 0.95`，默认朝右）**：
  - `monsters/{parrot,squirrel,scarecrow,owl_king}_{idle0,idle1,attack,hurt,flash}.png`
- **UI（13 张）**：`ui/{bubble_9slice,panel_9slice,icon_heart,icon_heart_empty,icon_coin,icon_mic,icon_pause,icon_settings,card_meteor,card_storm,card_frost,card_charge,card_speechless}.png`
- **特效与藤蔓（21 张）**：`fx/{vine_stem,vine_leaf,vine_bud,vine_bloom,slash_arc,slash_crit,slash_lv5,arrow_leaf,arrow_gold,orb_firefly,orb_star,starburst_fx,shockwave_slam,shield_ripple,ult_rune_ring,stun_question,light_halo_4step,voice_bolt,particle_firefly,particle_leaf,foot_shadow}.png`

### 7.3 阶段 1 开发与验证注意事项
1. **严格遵守设计红线**：
   - PixiJS v8 必须设置 `TextureStyle.defaultOptions.scaleMode = 'nearest'`、`antialias: false`、`roundPixels: true`、`resolution: 1`；
   - 游戏循环纯 TS、禁止依赖 React Hook、UI 快照 ≤15Hz 进 Zustand、全部计时乘 `effectiveDt`；
   - **三职业平 A 形态严格区分**（骑士挥剑斩击、法师追踪能量球+星爆、游侠穿透羽箭，**绝不复用小蓝球**），支持在调试条中切换武器进化阶（Lv.1 / Lv.3 / Lv.5）预览效果；
   - `public/assets/` 下如新增任何代码生成 PNG，必须通过 `scripts/gen-assets.mjs` 与 `npm run assets`（`check-palette` 零违规）。
2. **构建验证说明**：
   - 常规命令：`npm run assets && npm run typecheck && npm run lint && npm run test`；
   - 在受限沙盒环境下，Next.js 16 默认 Turbopack 会因 `127.0.0.1` loopback IPC 被拦截报 `EPERM`，请使用 **`npx next build --webpack`** 进行生产构建验收（本地无沙盒直接 `npm run build` 亦可）。
3. **交接纪律**：阶段 1 每完成一个子任务（`S1-01` ~ `S1-08`），请及时回写本账本进度与变更记录。
