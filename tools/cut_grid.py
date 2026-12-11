"""Нарезка листа на пурпурном фоне (#FF00FF): ряды и фигуры в ряду ищутся сами (по пустым полосам фона).
python3 tools/cut_grid.py вход.png --list                                — показать найденную сетку
python3 tools/cut_grid.py вход.png --row 1 --h 54 --out лист.png        — ряд 1 → лист кадров одной ширины, высота фигур 54
python3 tools/cut_grid.py вход.png --row 1 --h 54 --cell 60x54 ...      — размер ячейки задан (питомцы: как у остальных)
python3 tools/cut_grid.py вход.png --each --h 60 --out папка/ --names a,b,c   — каждая фигура отдельно (декор), высота самой высокой = 60
Ряды/кадры нумеруются с 1. Масштаб общий на всё, что режется за один запуск; ноги — внизу кадра, по центру.
"""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage

args = sys.argv[1:]
src = args[0]
opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
A = np.asarray(Image.open(src).convert('RGB')).astype(np.int32)
r, g, b = A[..., 0], A[..., 1], A[..., 2]
bg = (r > 150) & (b > 150) & (g < 110) & (np.abs(r - b) < 90)
bg = ndimage.binary_opening(bg, iterations=1) | (bg & ~ndimage.binary_dilation(~bg, iterations=1))
rgb = A.astype(np.uint8).copy()
# пурпурная кайма по краю фигуры — приглушаем
edge = ~bg & ndimage.binary_dilation(bg, iterations=2) & (r > 110) & (b > 110) & (g < np.minimum(r, b) - 40)
rgb[edge, 0] = np.minimum(rgb[edge, 0], rgb[edge, 1] + 30); rgb[edge, 2] = np.minimum(rgb[edge, 2], rgb[edge, 1] + 30)
alpha = np.where(bg, 0, 255).astype(np.uint8)
# мелкий мусор (точки фона) — убрать
lab, n = ndimage.label(alpha > 0)
if n:
    sz = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    alpha[np.isin(lab, np.nonzero(sz < 12)[0] + 1)] = 0
img = np.dstack([rgb, alpha])

def runs(mask, gap):
    out, s0, empty = [], None, 0
    for i, v in enumerate(mask):
        if v:
            if s0 is None: s0 = i
            empty = 0; e0 = i
        elif s0 is not None:
            empty += 1
            if empty >= gap: out.append([s0, e0 + 1]); s0 = None
    if s0 is not None: out.append([s0, e0 + 1])
    return out

H, W = alpha.shape
rows = [rr for rr in runs((alpha > 0).sum(1) > 2, max(4, H // 60)) if rr[1] - rr[0] > H // 30]
grid = []
for y0, y1 in rows:
    cols = [c for c in runs((alpha[y0:y1] > 0).sum(0) > 1, max(4, W // 80)) if c[1] - c[0] > W // 40]
    grid.append([(y0, y1, x0, x1) for x0, x1 in cols])
if '--list' in args:
    for i, row in enumerate(grid): print('ряд', i + 1, 'кадров', len(row), [(x1 - x0, y1 - y0) for y0, y1, x0, x1 in row])
    sys.exit()

def crop(y0, y1, x0, x1):
    a = img[y0:y1, x0:x1]
    ys, xs = np.nonzero(a[..., 3] > 0)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

def shrink(a, k):
    im = Image.fromarray(a).resize((max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))), Image.LANCZOS)
    o = np.asarray(im).copy(); o[..., 3] = np.where(o[..., 3] > 110, 255, 0)
    return o

h = int(opt('--h'))
out = opt('--out')
if '--each' in args:
    figs = [crop(*c) for row in grid for c in row]
    k = h / max(f.shape[0] for f in figs)
    names = opt('--names', '').split(',')
    os.makedirs(out, exist_ok=True)
    for i, f in enumerate(figs):
        o = shrink(f, k); nm = names[i] if i < len(names) and names[i] else str(i + 1)
        Image.fromarray(o).save(os.path.join(out, nm + '.png'), optimize=True); print(nm, o.shape[1], 'x', o.shape[0])
    sys.exit()

sel = [int(x) for x in opt('--row').split(',')]
for ri in sel:
    figs = [crop(*c) for c in grid[ri - 1]]
    k = h / max(f.shape[0] for f in figs)
    fr = [shrink(f, k) for f in figs]
    cw, ch = (int(v) for v in opt('--cell').split('x')) if opt('--cell') else (max(f.shape[1] for f in fr) + 4, h)
    sheet = np.zeros((ch, cw * len(fr), 4), np.uint8)
    for i, f in enumerate(fr):
        if f.shape[1] > cw or f.shape[0] > ch:
            kk = min(cw / f.shape[1], ch / f.shape[0]); f = shrink(f, kk)
        x = i * cw + (cw - f.shape[1]) // 2
        sheet[ch - f.shape[0]:, x:x + f.shape[1]] = f
    dst = out if len(sel) == 1 else out.replace('.png', f'_{ri}.png')
    Image.fromarray(sheet).save(dst, optimize=True); print(dst, sheet.shape[1], 'x', sheet.shape[0], 'кадров', len(fr))
