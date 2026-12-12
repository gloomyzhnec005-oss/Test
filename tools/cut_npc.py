"""Нарезка листа NPC города (промт СН-22 и подобные): ряды по 4 кадра на пурпурном фоне (#FF00FF).
Ряды 1–3 — поручители (капитан, травница, следопыт), ряды 4–6 — стражник идёт вниз, вверх, вправо.
Фон снимается мягко (полупрозрачные края и пар изо рта не розовеют), ноги — внизу кадра.
Размеры кадров как у town1…3: cap/track 59×54, herb 57×52, guard 64×59.

python3 tools/cut_npc.py лист.png town4
"""
import sys
import numpy as np
from PIL import Image

src, town = sys.argv[1], sys.argv[2]
OUT = 'public/assets/npc'
A = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W = A.shape[:2]
M = np.median(np.concatenate([A[:4].reshape(-1, 3), A[-4:].reshape(-1, 3)]), 0)  # цвет фона
d = np.sqrt(((A - M) ** 2).sum(-1))
alpha = np.clip((d - 60) / 110, 0, 1)
F = (A - (1 - alpha[..., None]) * M) / np.maximum(alpha[..., None], 1e-3)  # цвет без примеси фона
F = np.clip(F, 0, 255)
# остатки пурпура: светлое (пар изо рта) — в бело-голубой, тёмное (рамки снегоступов, контуры) — в коричневый
r_, g_, b_ = F[..., 0], F[..., 1], F[..., 2]
mag = (r_ > g_ + 30) & (b_ > g_ + 30)
light = mag & (g_ > 100)
F[light] = np.stack([g_[light] * 0.95, g_[light], np.minimum(255, g_[light] * 1.05 + 10)], -1)
dark = mag & ~light
v = np.maximum(r_[dark], b_[dark]) * 0.8
F[dark] = np.stack([v, v * 0.65, v * 0.45], -1)
RGBA = np.dstack([F, alpha * 255]).astype(np.uint8)
fg = alpha > 0.05


def runs(ix, gap=3):
    out, s, p = [], ix[0], ix[0]
    for i in ix[1:]:
        if i > p + gap:
            out.append((s, p)); s = i
        p = i
    out.append((s, p))
    return out


rows = runs(np.where(fg.sum(1) > 2)[0], 6)
rows = [r for r in rows if r[1] - r[0] > 40]
assert len(rows) == 6, rows
cols = runs(np.where(fg.sum(0) > 2)[0], 20)
cols = [c for c in cols if c[1] - c[0] > 40]
assert len(cols) == 4, cols
# границы ячеек — середины промежутков
cx = [0] + [(cols[i][1] + cols[i + 1][0]) // 2 for i in range(3)] + [W]
ry = [0] + [(rows[i][1] + rows[i + 1][0]) // 2 for i in range(5)] + [H]

# (имя, ширина кадра, высота кадра, рост фигуры как у town1…3)
names = [('cap', 59, 54, 44), ('herb', 57, 52, 42), ('track', 59, 54, 44), ('guard_d', 64, 59, 48), ('guard_u', 64, 59, 48), ('guard_r', 64, 59, 48)]
groups = [[0], [1], [2], [3, 4, 5]]  # у стражника один масштаб на все три направления
scale = {}
for g in groups:
    hmax = wmax = 0
    for ri in g:
        for ci in range(4):
            m = fg[ry[ri]:ry[ri + 1], cx[ci]:cx[ci + 1]]
            ys, xs = np.where(m)
            hmax = max(hmax, ys.max() - ys.min() + 1); wmax = max(wmax, xs.max() - xs.min() + 1)
    _, fw, fh, th = names[g[0]]
    s = min(th / hmax, (fw - 2) / wmax)
    for ri in g:
        scale[ri] = s

for ri, (nm, fw, fh, _) in enumerate(names):
    s = scale[ri]
    sheet = Image.new('RGBA', (fw * 4, fh))
    for ci in range(4):
        y0, y1, x0, x1 = ry[ri], ry[ri + 1], cx[ci], cx[ci + 1]
        m = fg[y0:y1, x0:x1]
        ys, xs = np.where(m)
        # окно шириной в кадр вокруг центра ячейки (одинаковая привязка у всех кадров ряда)
        half = fw / s / 2; mid = (cols[ci][0] + cols[ci][1]) / 2
        a0, a1 = int(round(mid - half)), int(round(mid + half))
        pad = np.zeros((ys.max() - ys.min() + 1, a1 - a0, 4), np.uint8)
        b0, b1 = max(a0, 0), min(a1, W)
        pad[:, b0 - a0:b1 - a0] = RGBA[y0 + ys.min():y0 + ys.max() + 1, b0:b1]
        crop = Image.fromarray(pad).resize((fw, max(1, round(pad.shape[0] * s))), Image.LANCZOS)
        sheet.alpha_composite(crop, (ci * fw, fh - 3 - crop.height + 1))
    path = f'{OUT}/{town}_{nm}.png'
    sheet.save(path, optimize=True)
    print(path, sheet.size, 'scale %.3f' % s)
