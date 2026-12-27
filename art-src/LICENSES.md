# 外部素材、字体与音乐许可清单（LICENSES）

> 本文件记录所有引入本项目的外部资源来源、作者与许可协议，以及 v3 美术管线产出说明，供阶段 0 验收与发布前核查。

## 字体（`public/fonts/`）

| 文件 | 名称 | 来源 | 许可 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| `fusion-pixel-12px-proportional-zh_hans.ttf.woff2` | Fusion Pixel Font 12px (proportional, zh_hans) | https://github.com/TakWolf/fusion-pixel-font (v2026.11.10) | SIL Open Font License 1.1 (`public/fonts/OFL.txt`) | 气泡、字幕、中文字弹 |
| `fusion-pixel-8px-proportional-zh_hans.ttf.woff2` | Fusion Pixel Font 8px (proportional, zh_hans) | https://github.com/TakWolf/fusion-pixel-font (v2026.11.10) | SIL Open Font License 1.1 (`public/fonts/OFL.txt`) | 伤害数字、HUD 小字、英文字弹 |

## 背景音乐（`public/audio/`）

| 文件 | 原始曲目 | 作者 | 来源 | 许可 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `bgm_lobby.ogg` | `Juhani Junkala [Retro Game Music Pack] Title Screen.wav` | Juhani Junkala (SubspaceAudio) | https://opengameart.org/content/5-chiptunes-action | CC0 1.0 Public Domain (`art-src/audio/INFO.txt`) | 已就绪（营地大厅暂用） |
| `bgm_battle.ogg` | `Juhani Junkala [Retro Game Music Pack] Level 1.wav` | Juhani Junkala (SubspaceAudio) | https://opengameart.org/content/5-chiptunes-action | CC0 1.0 Public Domain (`art-src/audio/INFO.txt`) | 已就绪（森林战斗暂用） |
| `bgm_boss.ogg` | *待定（后续替换更偏森林/星露谷风曲目）* | — | — | — | 按 CR-002 暂缓转换 |

> 原始 WAV 包保留在 `art-src/audio/`，后续可随时用 `ffmpeg` 替换或补转。

## 场景、角色、武器与怪物像素资产（`public/assets/`）

* **v3 管线变更**：已废弃 v2 外部精灵包方案（已移除 `art-src/0x72/`），改用自研管线「AI 概念图（缓存于 `art-src/raw/`）→ `scripts/art/pixelize.mjs` 像素化与 61 色森林调色板锁定 → Agent 视觉自检 → 人工确认」。
* 藤蔓、九宫格 UI、图标、粒子、光圈与战斗特效由 `scripts/gen-assets.mjs` 纯代码按调色板生成。
