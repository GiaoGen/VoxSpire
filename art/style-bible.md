# 《言灵之树（VoxDungeon）》美术风格圣经（Style Bible v3.1）

> 本文件定义本项目所有像素资产的统一视觉语法、密林氛围原则、角色/武器拆分与轻量关键帧规格。任何新增资产（英雄、怪物、场景）都必须遵循本规范，并通过 `scripts/check-palette.mjs` 零违规校验。

---

## 1. 核心风格锚点

- **视觉公式**：《元气骑士》Q 版二头身轮廓与清晰战斗可读性 × 《星露谷物语》暖色手绘像素质感 × **深林密境决斗氛围**。
- **视角**：俯视 3/4（Top-down 3/4 view）。
- **光源方向**：统一**左上光源**（阴影落在右下）。
- **描边红线**：严禁 `#000000` 纯黑；所有角色、武器、怪物统一使用 Umber 暖深褐 `#3B2621` 1px 外描边。
- **调色板锁定**：全局唯一 61 色森林调色板（见 `src/game/core/palette.ts`），禁止任何未定义颜色、渐变抗锯齿或半透明边缘（Alpha 强制 0 或 255）。

---

## 2. 通用 Prompt 锚点

### 2.1 全局风格前缀
`top-down 3/4 view 2D pixel art game asset, chunky clearly visible square pixels, chibi 2-head-tall proportions like Soul Knight, warm handcrafted retro palette like Stardew Valley, dark warm-brown outlines (#3B2621, no pure black), flat cel shading with 2-3 tones per color, top-left lighting, no gradients, no blur, no anti-aliasing, no text`

### 2.2 精灵类约束（英雄 / 武器 / 怪物）
- `single character, full body, facing right (3/4 front-right profile), centered, ~70% of frame height, flat solid pure magenta #FF00FF background, no floor shadow, big readable shapes, large expressive eyes, minimal tiny noise details`
- **身体与武器严格拆分**：
  - 英雄基础图**不画主武器**（双手自然微握或留出持握位），武器独立绘制为水平朝右的 24×12 贴图，运行时围绕英雄 360° 旋转并随左右翻转镜像。
  - **禁止英雄主色使用 Leaf 绿色阶**：橡果骑士用 `Knight` 蓝、萤火织者用 `Mage` 紫、羽叶游侠用 `Rust` 锈橙，确保在深绿密林背景上瞬间辨识。

### 2.3 密林场景约束（CR-001 强化版）
- **密集紧迫围合**：`dense claustrophobic ancient forest duel arena, thick tightly packed gnarled tree trunks, overlapping dark lush canopy foliage and hanging vines tightly framing all four edges, dark shaded forest atmosphere, low ambient light, moody high contrast`
- **中央可读区**：`center battle floor clear, uncluttered, dark weathered wood/earth tones with low contrast so colorful pixel characters and glowing projectiles pop sharply, 16:9`
- **分层亮度与色调曲线**：
  - **L0 树下营地**：暮林深绿 + 暖琥珀篝火（压暗 1 档）
  - **L1 树根·回声洞**：极暗幽绿深渊 + 发光蘑菇微光（压暗 2 档）
  - **L2 树干·藤廊**：暗郁潮湿青苔冷绿 + 粗壮树干垂藤（压暗 1 档）
  - **L3 树冠·叶海**：深林墨绿层叠树冠紧包木台 + 数束斑驳微光（压暗 1 档，不露大片亮蓝天）
  - **L4 云顶**：古树梢尖与翻涌浓云墙环抱高空木台 + 冷蓝肃杀高空（压暗 0 档，云雾遮罩驱动）
  - **L5+ 云上**：通过 `palette-swap.mjs` 替换 Sky/Cloud 色阶为晚霞 / 星夜 / 极光。

---

## 3. 尺寸、朝向与轻量关键帧规格（CR-002 锁定）

| 类别 | 目标画布 | 锚点 | 朝向方式 | 阶段 0 产出帧 |
| :--- | :---: | :---: | :--- | :--- |
| 场景图（L0–L4 + L5×3） | 640×360 | (0, 0) | 静态整图 | 1 帧整图 |
| 树皮无缝贴图 | 64×64 | (0, 0) | 竖向滚动 | 1 帧无缝块 |
| 英雄 ×3 | 32×32 | (0.5, 0.95) | 默认朝右，左右镜像翻转 | `idle0`（AI 原图）+ `idle1`（像素级呼吸帧）+ `cast`（绝招施法帧）+ `hurt`（受击后仰帧） |
| 武器 ×3 | 24×12 | 握柄处 | 默认朝右，360° 独立旋转 | 1 帧独立武器图 |
| 小怪（鹦鹉/松鼠） | 24×24 | (0.5, 0.95) | 默认朝右，左右镜像翻转 | `idle0` + `idle1`（呼吸）+ `attack`（啄击/举杠重砸）+ `hurt` |
| 精英（稻草人） | 40×40 | (0.5, 0.95) | 默认朝右，左右镜像翻转 | `idle0` + `idle1`（微风摆动）+ `attack`（挥臂拍击）+ `hurt` |
| Boss（杠精枭王） | 80×80 | (0.5, 0.95) | 默认朝右，左右镜像翻转 | `idle0` + `idle1`（胸羽/微翼起伏）+ `attack`（展翅俯冲）+ `hurt` |

---

## 4. 质量自检清单（Agent 视觉自检必查）

1. **调色板校验**：`check-palette.mjs` 报告 0 违规（0 纯黑、0 越界色、0 半透明边缘）。
2. **杂点与轮廓**：经 3×3 孤立像素清理后无飞点，1× 缩放下角色轮廓、眼睛与表情清晰可辨。
3. **风格统一性**：3 位英雄均以已确认的橡果骑士为参考图生成，头身比、描边粗细、明暗层次一致。
4. **灰度可读性**：开启灰度滤镜后，**地面层（暗低对比） < 角色/怪物层（中高明度 + 深描边） < 弹幕/光效层（最亮）** 三层一眼分离。
