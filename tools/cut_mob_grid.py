"""Монстр из ряда кадров на пурпурном фоне (#FF00FF), когда кадры атаки слипаются со снарядами и эффектами.
Ряд делится на N равных колонок; граница — самый пустой столбец около N-й доли (±5% ширины).
python3 tools/cut_mob_grid.py ряд.png <id> [кадров=7] [рост=48] [ширина_ячейки] [высота_ячейки]
Рост — по медиане кадров ходьбы (1–4). Ноги — по низу ячейки, по центру ступней. Выход: public/assets/mobs/<id>.png,
печатает строку для public/js/mobart.js (w, h, body)."""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage

src, mid = sys.argv[1], sys.argv[2]
N = int(sys.argv[3]) if len(sys.argv) > 3 else 7
HP = int(sys.argv[4]) if len(sys.argv) > 4 else 48
A = np.asarray(Image.open(src).convert('RGB')).astype(np.int32)
r, g, b = A[..., 0], A[..., 1], A[..., 2]
bg = (r > 150) & (b > 150) & (g < 110) & (np.abs(r - b) < 90)
rgb = A.astype(np.uint8).copy()
edge = ~bg & ndimage.binary_dilation(bg, iterations=2) & (r > 110) & (b > 110) & (g < np.minimum(r, b) - 40)
rgb[edge, 0] = np.minimum(rgb[edge, 0], rgb[edge, 1] + 30); rgb[edge, 2] = np.minimum(rgb[edge, 2], rgb[edge, 1] + 30)
al = ~bg
H, W = al.shape
pc = al.sum(0)
cuts = [0]
for k in range(1, N):
    c0, w = int(W * k / N), int(W * 0.05)
    cuts.append(c0 - w + int(np.argmin(pc[c0 - w:c0 + w])))
cuts.append(W)
tiles = []
for k in range(N):
    m = al[:, cuts[k]:cuts[k + 1]]
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))
    sz = ndimage.sum(m, lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(sz) if s > 0.01 * sz.max()]) & m
    ys, xs = np.nonzero(keep)
    t = np.dstack([rgb[:, cuts[k]:cuts[k + 1]], keep * 255]).astype(np.uint8)[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    tiles.append(t)
S = HP / float(np.median([t.shape[0] for t in tiles[:4]]))
out = []
for t in tiles:
    a = t[..., 3] > 0
    feet = a[int(a.shape[0] * 0.8):]
    cx = np.nonzero(feet.any(0))[0].mean() if feet.any() else a.shape[1] / 2
    im = Image.fromarray(t).resize((max(1, round(t.shape[1] * S)), max(1, round(t.shape[0] * S))), Image.LANCZOS)
    q = np.asarray(im).copy(); q[..., 3] = np.where(q[..., 3] > 110, 255, 0)
    out.append((q, cx * S))
Wc = int(sys.argv[5]) if len(sys.argv) > 5 else int(max(2 * max(cx, q.shape[1] - cx) for q, cx in out)) + 2
Hc = int(sys.argv[6]) if len(sys.argv) > 6 else max(q.shape[0] for q, _ in out) + 2
sheet = Image.new('RGBA', (Wc * N, Hc))
for k, (q, cx) in enumerate(out):
    im = Image.fromarray(q)
    x = k * Wc + round(Wc / 2 - cx)
    # не вылезать в соседнюю ячейку
    if x < k * Wc: im = im.crop((k * Wc - x, 0, im.width, im.height)); x = k * Wc
    if x + im.width > (k + 1) * Wc: im = im.crop((0, 0, (k + 1) * Wc - x, im.height))
    if im.height > Hc - 1: im = im.crop((0, im.height - (Hc - 1), im.width, im.height))
    sheet.alpha_composite(im, (x, Hc - 1 - im.height))
dst = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'mobs', mid + '.png')
sheet.save(dst, optimize=True)
print(f'"{mid}": {{"body": {HP}, "h": {Hc}, "scale": 0.86, "w": {Wc}}}', 'cuts', cuts)
