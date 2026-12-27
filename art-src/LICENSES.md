# 外部素材、字体与音乐许可清单（LICENSES · V1.0）

> 本文件记录《言灵之树 · VoxSpire》V1.0 引入的全部外部资源来源、作者与许可协议，以及自研 v3 像素美术与程序化音频管线资产说明，供发布核查与合规留档。

---

## 1. 像素字体（`public/fonts/`）

| 文件 | 名称 | 来源 | 许可 | 用途 |
| :--- | :--- | :--- | :--- | :--- |
| `fusion-pixel-12px-proportional-zh_hans.ttf.woff2` | Fusion Pixel Font 12px (proportional, zh_hans) | https://github.com/TakWolf/fusion-pixel-font (v2026.11.10) | SIL Open Font License 1.1 (`public/fonts/OFL.txt`) | 对话气泡、字幕、中文字弹、战报海报 |
| `fusion-pixel-8px-proportional-zh_hans.ttf.woff2` | Fusion Pixel Font 8px (proportional, zh_hans) | https://github.com/TakWolf/fusion-pixel-font (v2026.11.10) | SIL Open Font License 1.1 (`public/fonts/OFL.txt`) | 伤害数字、HUD 小字、英文字弹、遥测面板 |

---

## 2. 背景音乐与音效（`public/audio/`）

| 文件 / 模块 | 原始曲目 | 作者 | 来源 | 许可 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/audio/bgm_lobby.ogg` | `Juhani Junkala [Retro Game Music Pack] Title Screen.wav` | Juhani Junkala (SubspaceAudio) | https://opengameart.org/content/5-chiptunes-action | CC0 1.0 Public Domain (`art-src/audio/INFO.txt`) | V1.0 启用（L0 树下营地大厅 & 教学房） |
| `public/audio/bgm_battle.ogg` | `Juhani Junkala [Retro Game Music Pack] Level 1.wav` | Juhani Junkala (SubspaceAudio) | https://opengameart.org/content/5-chiptunes-action | CC0 1.0 Public Domain (`art-src/audio/INFO.txt`) | V1.0 启用（L1–L5+ 森林与云顶战斗） |
| `src/game/core/AudioSynth.ts` | 原创 Web Audio 程序化 8-bit 音效合成器 | 项目自研 | 本仓库源代码 | 项目内源码许可 | V1.0 启用（零外部音频素材依赖） |

> 原始 CC0 WAV 曲包留档于 `art-src/audio/`；V1.0 Boss 战动态复用 `bgm_battle.ogg`，后续如需独立 `bgm_boss.ogg` 可直接由 `ffmpeg` 转码替换。

---

## 3. 场景、角色、武器与怪物像素资产（`public/assets/`）

* **自研 v3 像素管线**：已废弃早期外部精灵包方案，全面采用「AI 概念图（缓存于 `art-src/raw/`）→ `scripts/art/pixelize.mjs` 像素化与 61 色森林调色板锁定 → `scripts/art/palette-swap.mjs` 高空变体派生 → `scripts/check-palette.mjs` 全量校验（零 `#000000`）」。
* **V1.0 资产清单**：
  * `public/assets/bg/`：世界树 8 张关卡背景（`l0_camp`、`l1_roots`、`l2_trunk`、`l3_canopy`、`l4_cloud`、`l5_dusk`、`l5_night`、`l5_aurora`）与 64×64 无缝树皮砖 `bark_tile.png`。
  * `public/assets/heroes/`：3 位英雄（`acorn_knight`、`firefly_weaver`、`feather_ranger`）× 5 帧（`idle0`、`idle1`、`cast`、`hurt`、`flash`）。
  * `public/assets/monsters/`：4 类怪物（`parrot`、`squirrel`、`scarecrow`、`owl_king`）及派生待机/受击/闪白/攻击帧。
  * `public/assets/weapons/`：3 位英雄 × 铁匠铺 3 阶进化武器（`Lv.1` / `Lv.3` / `Lv.5`，共 9 张，由 `scripts/gen-assets.mjs` 按 61 色调色板纯代码生成）。
  * `public/assets/ui/`、`fx/`、`vine/`：九宫格木牌/羊皮纸面板、大招卡图标、金币/心形图标、藤蔓节段、粒子、光晕与武器斩击/箭矢/星爆特效（全部由 `scripts/gen-assets.mjs` 纯代码按调色板生成）。
