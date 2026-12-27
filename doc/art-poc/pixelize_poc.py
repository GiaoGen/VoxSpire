"""AI 概念图 -> 真像素资产 的最小管线（PoC）
步骤：抠洋红底 -> 裁切 -> 全分辨率先吸附到调色板 -> 按目标网格取"众数色"降采样 -> alpha 二值化 -> 补外描边 -> 输出 1x 与放大预览
"""
import sys, json
import numpy as np
from PIL import Image

FOREST_PALETTE = [
    # Umber 描边/阴影
    "#2A1A14", "#3B2621", "#5A3D30",
    # Shade 林荫暗部
    "#141A16", "#1F2A22",
    # Bark 树皮/平台
    "#3E2A20", "#563A2B", "#6E4B36", "#8A6244", "#A87F5A",
    # Leaf 树叶
    "#1E3A2A", "#2C5234", "#3F6E3A", "#5C8C3E", "#86AE4C", "#B5CF6A",
    # Moss
    "#4A5A30", "#66783A",
    # Blossom 藤花
    "#B8506A", "#E07A8E", "#F7B3BE",
    # Glow 萤火/阳光/金
    "#E07A3A", "#F5A84A", "#FFD166", "#FFF1B8",
    # Sky/Ice 天空/冰/时缓
    "#34506A", "#5F94B8", "#A9D8EC", "#E4F6FA",
    # Dusk 高空暮色
    "#2A2347", "#4A3A6E", "#7A5A8E",
    # Parchment UI
    "#7A5638", "#B8946A", "#DFC9A4", "#F4E6CC",
    # Skin
    "#7A4B3A", "#B87A5C", "#E8B48E", "#F7D6B5",
    # Knight 骑士蓝
    "#2C4466", "#4F81BD", "#93BCE6",
    # Mage 法师紫
    "#4E3366", "#8E62AE", "#C9A2E0",
    # Rust 游侠/松鼠橙
    "#6B3320", "#B25A2E", "#E39256",
    # Teal 鹦鹉
    "#2D6B6E", "#4FAFAE", "#9BE0D8",
    # Straw 稻草人
    "#7A5A2A", "#C2973F", "#E8C877",
    # Crimson 蘑菇/警示/血
    "#6A2430", "#A8383E", "#D9584E", "#F08A6E",
    # Cloud/Flash
    "#CFC4AE", "#FFF8E7",
]

def hex2rgb(h):
    h = h.lstrip("#"); return [int(h[i:i+2], 16) for i in (0, 2, 4)]

PAL = np.array([hex2rgb(h) for h in FOREST_PALETTE], dtype=np.float32)
OUTLINE_IDX = FOREST_PALETTE.index("#3B2621")

def to_lab_like(rgb):
    # 简化感知距离：加权 RGB（红 2 / 绿 4 / 蓝 3），足够用于吸附
    return rgb * np.array([2.0, 4.0, 3.0], dtype=np.float32) ** 0.5

PAL_W = to_lab_like(PAL)

def snap_indices(rgb):  # rgb: (N,3) float
    d = ((to_lab_like(rgb)[:, None, :] - PAL_W[None, :, :]) ** 2).sum(-1)
    return d.argmin(1)

def key_magenta(img, tol=110):
    a = np.asarray(img.convert("RGBA")).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dist = np.sqrt((r - 255) ** 2 + g ** 2 + (b - 255) ** 2)
    # 洋红底及其抗锯齿边缘（偏粉紫且绿色通道低）都视为背景
    bg = (dist < tol) | ((r > 150) & (b > 150) & (g < 110) & (np.abs(r - b) < 90))
    a[..., 3] = np.where(bg, 0, 255)
    return Image.fromarray(a.astype(np.uint8), "RGBA")

def pixelize_sprite(src, target_h, outline=True):
    img = key_magenta(Image.open(src))
    bbox = img.getbbox(); img = img.crop(bbox)
    a = np.asarray(img).astype(np.float32)
    H, W = a.shape[:2]
    cell = H / target_h
    tw = max(1, round(W / cell))
    rgb = a[..., :3].reshape(-1, 3)
    idx_full = snap_indices(rgb).reshape(H, W)
    alpha = a[..., 3] > 127
    out = np.full((target_h, tw), -1, dtype=np.int32)
    for y in range(target_h):
        for x in range(tw):
            y0, y1 = int(y * cell), max(int((y + 1) * cell), int(y * cell) + 1)
            x0, x1 = int(x * cell), max(int((x + 1) * cell), int(x * cell) + 1)
            m = alpha[y0:y1, x0:x1]
            if m.mean() < 0.5:
                continue
            vals = idx_full[y0:y1, x0:x1][m]
            out[y, x] = np.bincount(vals, minlength=len(PAL)).argmax()
    if outline:
        pad = np.pad(out, 1, constant_values=-1)
        res = pad.copy()
        for y in range(1, pad.shape[0] - 1):
            for x in range(1, pad.shape[1] - 1):
                if pad[y, x] == -1 and (pad[y-1, x] >= 0 or pad[y+1, x] >= 0 or pad[y, x-1] >= 0 or pad[y, x+1] >= 0):
                    res[y, x] = OUTLINE_IDX
        out = res
    return render(out)

def pixelize_bg(src, tw, th):
    img = Image.open(src).convert("RGB")
    # 先等比裁切到目标比例，再按格取众数
    W, H = img.size; ratio = tw / th
    if W / H > ratio:
        nw = int(H * ratio); img = img.crop(((W - nw) // 2, 0, (W - nw) // 2 + nw, H))
    else:
        nh = int(W / ratio); img = img.crop((0, (H - nh) // 2, W, (H - nh) // 2 + nh))
    # 先缩到 2x 目标降低计算量，再在 2x2 格内取众数
    small = img.resize((tw * 2, th * 2), Image.BOX)
    a = np.asarray(small).astype(np.float32)
    idx = snap_indices(a.reshape(-1, 3)).reshape(th * 2, tw * 2)
    out = np.zeros((th, tw), dtype=np.int32)
    for y in range(th):
        for x in range(tw):
            out[y, x] = np.bincount(idx[y*2:y*2+2, x*2:x*2+2].ravel(), minlength=len(PAL)).argmax()
    return render(out)

def render(out):
    h, w = out.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    m = out >= 0
    rgba[m, :3] = PAL[out[m]].astype(np.uint8)
    rgba[m, 3] = 255
    return Image.fromarray(rgba, "RGBA")

def upscale(img, k):
    return img.resize((img.width * k, img.height * k), Image.NEAREST)

if __name__ == "__main__":
    cfg = json.loads(sys.argv[1])
    outdir = cfg["out"]
    hero = pixelize_sprite(cfg["hero"], cfg.get("hero_h", 28))
    mon = pixelize_sprite(cfg["monster"], cfg.get("monster_h", 20))
    bg = pixelize_bg(cfg["bg"], 640, 360)
    hero.save(f"{outdir}/hero_1x.png"); mon.save(f"{outdir}/monster_1x.png"); bg.save(f"{outdir}/bg_1x.png")
    upscale(hero, 10).save(f"{outdir}/hero_x10.png"); upscale(mon, 10).save(f"{outdir}/monster_x10.png")
    # 合成样张：背景 + 英雄居中 + 3 只怪
    scene = bg.copy()
    cx, cy = 320, 200
    scene.alpha_composite(hero, (cx - hero.width // 2, cy - hero.height))
    for (mx, my) in [(230, 150), (420, 170), (380, 250)]:
        scene.alpha_composite(mon, (mx - mon.width // 2, my - mon.height))
    upscale(scene, 3).save(f"{outdir}/scene_x3.png")
    # 对照组：AI 原图直接最近邻缩小（不做调色板/众数），展示"假像素"问题
    raw = key_magenta(Image.open(cfg["hero"])); raw = raw.crop(raw.getbbox())
    naive = raw.resize((round(raw.width * cfg.get("hero_h", 28) / raw.height), cfg.get("hero_h", 28)), Image.BILINEAR)
    upscale(naive, 10).save(f"{outdir}/hero_naive_x10.png")
    colors = len(set(map(tuple, np.asarray(naive.convert("RGB")).reshape(-1, 3))))
    print("hero", hero.size, "monster", mon.size, "naive colors", colors, "palette colors", len(FOREST_PALETTE))
