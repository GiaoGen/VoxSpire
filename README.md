# 言灵之树 · VoxSpire

> **开口即开火的森林像素言灵肉鸽游戏**  
> 基于 Next.js + React 19 + PixiJS 8 + Web Audio + AI 语音与语义裁判打造的 640×360 原生整数缩放像素肉鸽。说出你的想法、反驳抬杠动物、靠金句与洞见一路攀登世界树直冲云顶！

---

## 核心特色

- **开口即开火，表达即战斗力**：实时 VAD 声波弹（<50ms 首帧响应）+ 语义信息密度与新颖度引擎，越言之有物弹幕越密集，水字/复读会自动衰减。
- **反驳破防 & Wow 绝招卡**：复读鹦鹉、抬杠松鼠、稻草人精英与云顶 Boss「杠精枭王」会抛出反驳气泡；直接反驳即可触发破防眩晕，说出精彩类比/洞见/幽默/故事更会奖励全屏大招卡。
- **3 位英雄 + 铁匠铺武器 Lv.1–5 三阶进化**：橡果骑士、萤火织者、羽叶游侠拥有独立被动与专属武器进化贴图/特效（Lv.1 → Lv.3 → Lv.5）。
- **双模式攀登 + L0 新手教学房**：支持「论战攀登（6 精选议题 + BYOK 自定义议题）」与「自由攀登（3/5/8 分钟或不限时）」，首次进入自动体验 60–90 秒 L0 树下营地教学。
- **纯 Canvas `1080×1440` 像素锐利战报海报**：零 `html2canvas`、零模糊，360×480 逻辑像素画布精确 3× 最近邻放大导出。
- **无 Key 完整可玩**：未配置任何 API Key 时仍可体验完整教学、文本模拟战斗、本地启发式 Wow 判定、本地抬杠台词、局后评分与像素战报导出。

---

## 快速启动

### 环境要求

- Node.js `>= 22`
- npm `>= 10`

### 本地运行

```bash
npm install
cp .env.example .env.local
npm run dev
```

打开浏览器访问 [http://localhost:3000](http://localhost:3000)（美术画廊调试页位于 `/dev/style`）。

---

## 环境变量与模型配置（`.env.local`）

本项目通过 OpenAI 兼容接口接入语音识别（STT）与裁判/总结大模型（LLM），默认适配 **SiliconFlow**（STT 与 LLM 共用一个 Key）：

```bash
# === SiliconFlow（STT + LLM 共用一个 Key）===
SILICONFLOW_API_KEY=

# 国内站（推荐国内直连）: https://api.siliconflow.cn/v1
# 国际站（需在国际站单独注册 Key）: https://api.siliconflow.com/v1
SILICONFLOW_BASE_URL=https://api.siliconflow.cn/v1

STT_MODEL=FunAudioLLM/SenseVoiceSmall
LLM_MODEL_FAST=Qwen/Qwen2.5-14B-Instruct
LLM_MODEL_SMART=deepseek-ai/DeepSeek-V3

# === 运行时默认配置 ===
NEXT_PUBLIC_DEFAULT_LOCALE=zh-CN
NEXT_PUBLIC_ENABLE_DEBUG_INPUT=true
NEXT_PUBLIC_ENABLE_JA=false

# === 成本风控（按 IP 限流 + 全站每日调用熔断）===
STT_RATE_LIMIT_PER_MIN=60
LLM_RATE_LIMIT_PER_MIN=20
DAILY_AI_BUDGET_CALLS=3000
```

### 无 Key 完整可玩 & BYOK（自带 Key）

1. **无 Key 模式**：留空 `SILICONFLOW_API_KEY` 即可运行。所有 AI 路由（`/api/analyze`、`/api/topic-prep`、`/api/summary`）均内置确定性本地兜底策略，同时可在战斗内一键切换「文本模拟输入」完整体验全部流程。
2. **BYOK（Bring Your Own Key）**：玩家可在营地大厅或战斗右上角点击 `⚙ 设置` 填入自己的 `API Key`、`Base URL` 与模型名（仅保存在浏览器 `localStorage`，不落库），且 BYOK 请求不计入服务端 `DAILY_AI_BUDGET_CALLS` 配额。
3. **国内站 vs 国际站**：`api.siliconflow.cn` 与 `api.siliconflow.com` 账号及 Key 相互独立，请确保 `SILICONFLOW_BASE_URL` 与 Key 所属站点一致。

---

## 快捷键一览

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Space`（按住） | 凝神时缓（时间减速供思考） / 解锁蓄力后按住可蓄力释放强力言灵 |
| `1` / `2` / `3` | 释放对应槽位的 Wow 大招卡（或在升级三选一阶段快速选卡） |
| `V`（按住） | 文本模拟模式下的按住模拟发声（实时触发声波弹与说话护盾） |
| `Shift + D` | 展开 / 收起底部调试工具栏（模拟发声、文本注入、跳层、灌满藤蔓） |
| `F3` | 显示 / 隐藏实时性能与 VAD/AI 遥测面板（FPS、帧耗时、延迟 P50/P90） |
| `P` | 切换碰撞多边形 / 可行走区域调试线框覆盖层 |
| `G` | 切换灰度明度检查模式（用于核查画面明暗层次与前景对比度） |
| `R` | 快速重置当前演示会话（调试模式） |
| `Esc` | 暂停 / 恢复攀登（或关闭当前弹窗） |

---

## 常用工程脚本

```bash
npm run typecheck   # TypeScript 严格类型检查
npm run lint        # ESLint 检查
npm run test        # 运行 Vitest 单元测试
npm run build       # 生产构建（standalone）
npm run art         # 运行 AI 概念图像素化 + 61 色调色板锁定 + 变体派生
npm run assets      # 重新生成程序化像素 UI/武器/特效并执行全量色板校验
```

---

## 部署指南

### 1. Docker 部署（推荐：香港 / 国内 VPS）

`next.config.ts` 已开启 `output: "standalone"`，仓库根目录内置多阶段 `node:22-alpine` 生产 `Dockerfile`：

```bash
# 构建镜像
docker build -t voxspire:v1 .

# 启动容器（传入 .env.local 或独立环境变量）
docker run -d \
  --name voxspire \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env.local \
  voxspire:v1
```

> 建议在 VPS 前置 Nginx / Caddy 配置 HTTPS（浏览器 `getUserMedia` 麦克风 API 在非 `localhost` 环境下必须使用 HTTPS），并将 `/api/stt` 请求体限制调至 `>= 10MB`。

### 2. Vercel 部署（推荐：海外 `hkg1` / `sin1`）

1. 导入仓库至 Vercel，Framework Preset 选择 **Next.js**。
2. 在 Project Settings → **Functions** 中将区域固定至 `hkg1`（香港）或 `sin1`（新加坡），以降低东亚玩家的 STT 与 LLM 往返延迟。
3. 在 Environment Variables 中配置 `SILICONFLOW_API_KEY`、`SILICONFLOW_BASE_URL` 等变量（如使用国际站请设为 `https://api.siliconflow.com/v1`）。
4. 触发部署即可上线。

---

## 美术管线扩展手册（新增英雄 / 怪物 / 世界树层级）

本项目所有像素资产严格遵守 **61 色森林调色板**（定义于 `src/game/core/palette.ts`，**禁止 `#000000` 纯黑**，描边统一为暖深棕 `#3B2621`）。新增资产请按以下标准流程执行：

### 步骤 1：在 `art/assets.json` 注册资产清单

编辑 `art/assets.json` 的 `assets` 数组，按类型添加条目：

- **新增英雄**（`type: "sprite"`，`targetSize: [32, 32]`）：
  - 身体与武器分离绘制（提示词标明 `UNARMED`），同时配置基础待机帧（开启 `deriveIdle1: true`、`deriveHurt: true`）与 `cast` 释放关键帧。
  - 参考现有 `hero_acorn_knight` 保持 2 头身比例、3/4 俯视角与纯洋红 `#FF00FF` 抠图底色。
- **新增怪物**（`type: "sprite"`，`24×24` 杂兵 / `40×40` 精英 / `80×80` Boss）：
  - 开启 `deriveIdle1: true`、`deriveHurt: true`、`deriveAttack: true` 自动生成呼吸、受击、攻击派生帧。
- **新增世界树层级背景**（`type: "bg"`，`targetSize: [640, 360]`）：
  - 可将原图放在 `art-src/raw/`，或在 `scripts/art/palette-swap.mjs` 中为高空云顶层配置色板替换变体（如 `l5_dusk` / `l5_night` / `l5_aurora`）。

### 步骤 2：放入原图并执行自动化像素化

将 AI 概念图或手绘高分辨率原图放入 `art-src/raw/<rawFile>`，然后运行：

```bash
npm run art
```

该命令会依次执行：
1. `scripts/art/pixelize.mjs`：去底色、缩放至 `targetSize`、映射到 61 色森林调色板并派生 `idle1` / `hurt` / `flash` / `attack` 帧；
2. `scripts/art/palette-swap.mjs`：生成高空层色板变体；
3. `scripts/art/preview.mjs`：生成拼版预览图供人工核查。

### 步骤 3：生成程序化武器/UI 并通过全量色板校验

若同时新增了程序化武器（Lv.1 / Lv.3 / Lv.5）、UI 图标或战斗特效，请在 `scripts/gen-assets.mjs` 中补充绘制逻辑并运行：

```bash
npm run assets
```

`scripts/check-palette.mjs` 会扫描 `public/assets/` 下全部 PNG，确保 100% 像素落在 61 色调色板内且**零 `#000000`**。

### 步骤 4：接入游戏配置与画廊验收

1. **新英雄**：在 `src/game/core/types.ts` 扩展 `HeroId`，在 `src/config/characters.ts` 注册属性与三阶武器贴图路径，并在 `src/store/useMetaStore.ts` 初始化默认武器等级。
2. **新怪物**：在 `src/config/monsters.ts` 注册数值，在 `src/config/layers.ts` 权重表中加入刷新权重。
3. **新层级**：在 `src/config/layers.ts` 与 `src/game/core/palette.ts` 添加层级配置（行走多边形、刷新点、藤蔓锚点、光照点）。
4. 访问 `http://localhost:3000/dev/style` 在像素画廊与灰度模式（`G`）下完成最终视觉验收。

---

## 素材与许可声明

第三方字体、音乐与自研像素资产清单详见 [art-src/LICENSES.md](art-src/LICENSES.md)。
