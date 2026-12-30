"""Нарезка листа иконок 4×4 на чёрном фоне в прозрачные webp (интерфейс, эффекты).
python3 tools/cut_ui_icons.py sheet.png name1,...,name16 out_dir [size=128] [prefix]
Чёрный фон → прозрачность (мягко, по яркости), иконка по центру квадрата."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage

def main():
    src, names, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
    size = int(sys.argv[4]) if len(sys.argv) > 4 else 128
    pre = sys.argv[5] if len(sys.argv) > 5 else ''
    im = np.asarray(Image.open(src).convert('RGB')).astype(float)
    H, W, _ = im.shape
    lum = im.max(2)
    for k, name in enumerate(names):
        if name == '-': continue
        r, c = divmod(k, 4)
        y0, y1, x0, x1 = int(r * H / 4), int((r + 1) * H / 4), int(c * W / 4), int((c + 1) * W / 4)
        cell, l = im[y0:y1, x0:x1], lum[y0:y1, x0:x1]
        # фон — тёмное, связанное с краем клетки; внутри иконки тёмное оставляем
        dark = l < 28
        lab, n = ndimage.label(dark)
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        bg = np.isin(lab, list(edge))
        alpha = np.where(bg, np.clip((l - 8) / 20, 0, 1), 1.0)
        # мелкий мусор вокруг (не главная фигура) убираем
        fg = alpha > 0.3
        lab2, n2 = ndimage.label(ndimage.binary_dilation(fg, iterations=3))
        if n2 > 1:
            sizes = ndimage.sum(fg, lab2, range(1, n2 + 1)); keep = int(np.argmax(sizes)) + 1
            big = [i + 1 for i, s in enumerate(sizes) if s > sizes.max() * 0.08]
            alpha = np.where(np.isin(lab2, big), alpha, 0)
        ys, xs = np.nonzero(alpha > 0.05)
        by0, by1, bx0, bx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        side = int(max(by1 - by0, bx1 - bx0) * 1.06)
        rgba = np.dstack([cell, alpha * 255]).astype(np.uint8)
        crop = Image.fromarray(rgba[by0:by1, bx0:bx1], 'RGBA')
        sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        sq.paste(crop, ((side - (bx1 - bx0)) // 2, (side - (by1 - by0)) // 2))
        sq.resize((size, size), Image.LANCZOS).save(f'{out}/{pre}{name}.webp', quality=88, method=6)
    print('готово', len([n for n in names if n != '-']))

main()
