# Промты: три новых героя (ГР-1 … ГР-9)

| Код | Что | Герой |
|---|---|---|
| ГР-1 | Ходьба + портрет | Астрид — мифическая охотница |
| ГР-2 | Атака + эффекты | Астрид |
| ГР-3 | Иконки умений | Астрид |
| ГР-4 | Ходьба + портрет | Торнвуд — легендарный друид |
| ГР-5 | Атака + эффекты | Торнвуд |
| ГР-6 | Иконки умений | Торнвуд |
| ГР-7 | Ходьба + портрет | Элиана — редкая светоносица |
| ГР-8 | Атака + эффекты | Элиана |
| ГР-9 | Иконки умений | Элиана |

## Как отправлять
0. Результат как у Астрид (ГР-1, 31.12) — **подходит**: 7 рядов по 5 фигур слева и портрет справа на зелёном. Его и присылайте.
1. Один промт — одна картинка. PNG без сжатия, крупно (от 1500 px по ширине).
2. Приложите в генератор **образец стиля**: любой портрет героя из игры (например, `public/assets/heroes/ursus_portrait.png`
   или скриншот героя из игры). Для ГР-2/5/8 приложите ещё и готовую картинку ГР-1/4/7 — чтобы герой был тем же.
3. Пришлите результат с кодом («ГР-1»). Нарежу сам и покажу снимок из игры.
4. Лишние или перепутанные ряды — не страшно, напишите, что где.

---

## Строки героев (вставляются в промты ниже вместо `<HERO>`)

**Астрид (мифическая, охотница):**
`Astrid, the Star Huntress — a tall slender woman with long silver-white hair in a braid, glowing pale-blue eyes, a dark navy hooded cloak sprinkled with tiny glowing stars, light silver-and-midnight-blue leather armor with constellation patterns, a large elegant silver longbow whose string glows cyan, a quiver of glowing star-tipped arrows on her back.`

**Торнвуд (легендарный, друид):**
`Thornwood, the Thorn Warden — a huge broad-shouldered druid, half man half ancient tree: bark-like skin on his arms, a mossy beard with small leaves, antler-like branches growing from his head, armor of dark wood and green moss with sharp thorns, a heavy club made of a gnarled thorny root with a glowing green core.`

**Элиана (редкая, светоносица-лекарь):**
`Eliana, Sister of Dawn — a young gentle priestess with wavy golden-copper hair and warm amber eyes, a white-and-soft-gold robe with a peach-colored sash, a small golden sun pendant, holding a slim golden staff topped with a glowing warm-white lantern.`

---

## ГР-1, ГР-4, ГР-7 — ходьба и портрет

```
Pixel art game sprite sheet of ONE hero character, Diablo / Lineage 2 inspired pixel-art style, chibi-proportioned hero, dark outlines, crisp pixels.
Hero: <HERO>
LEFT PART: a walking animation, exactly 7 rows × 5 columns, a perfectly even grid, every frame the same size and scale.
Row order (direction the hero walks): row 1 — toward the viewer (down), row 2 — down-right (3/4 front, facing right), row 3 — right (side view),
row 4 — up-right: 3/4 BACK view, we see the back and the cloak, the face is hidden, walking away to the upper right (NOT the same as row 3), row 5 — away from the viewer (up, back visible), row 6 — down-left, row 7 — left.
Each row: a 5-frame walking loop (legs alternate, small bob, cloak/hair sway slightly). The hero holds exactly ONE weapon in every frame.
VERY IMPORTANT: large empty space around every figure — the whole figure including cloak, weapon, hair and branches fits inside its own cell with a wide margin, nothing touches the cell border or a neighbouring frame. Feet at the same height in every frame of a row.
RIGHT PART: a large painterly portrait of the same hero (head to waist, facing slightly toward the viewer), richer detail than the sprites, same colors and outfit.
Flat solid pure green #00FF00 background everywhere, no shadows on the background, no grid lines, no text, no numbers, no watermark.
```

## ГР-2, ГР-5, ГР-8 — атака и эффекты

```
Pixel art game sprite sheet, Diablo / Lineage 2 inspired pixel-art style, dark outlines, crisp pixels — the SAME hero as in the attached image.
Hero: <HERO>
LEFT PART: the hero, exactly 7 rows × 5 columns, even grid, same size and scale as the walking sprites, wide empty margin around every figure.
Rows 1–5: the basic attack (5 frames: wind-up, strike, follow-through, recover), facing: row 1 — down, row 2 — down-right, row 3 — right, row 4 — up-right, row 5 — up.
Row 6: a second, heavier attack facing right. Row 7: casting a skill, facing the viewer (raises the weapon, glow around the hands).
RIGHT PART: magic effects, exactly 5 rows × 6 frames, separated from the hero by a wide gap:
<FX>
Flat solid pure black #000000 background everywhere, no grid lines, no text, no watermark.
```

Строки `<FX>` (эффекты):

**Астрид (ГР-2):**
`row 1 — a flying star arrow (glowing cyan arrow with a sparkling trail), row 2 — the arrow hit: a small cyan star burst, row 3 — a star trap on the ground: a glowing rune circle with a five-pointed star that snaps shut, row 4 — a volley: many thin falling starlight arrows, row 5 — a huge charged shot: a thick cyan-white beam of starlight.`

**Торнвуд (ГР-5):**
`row 1 — thorny vines bursting from the ground and wrapping around, row 2 — the club hit: green leaves and wood splinters, row 3 — a bark armor glow around a figure: brown-green shield with thorns, row 4 — a thorn sprout growing and whipping (small living thorn bush), row 5 — a wide ring of green earth energy spreading out.`

**Элиана (ГР-8):**
`row 1 — a warm golden healing light falling down like a soft column, row 2 — a small flying light orb (her basic attack projectile), row 3 — the orb hit: a soft white-gold burst, row 4 — a round golden protective bubble shield, row 5 — a blinding flash of dawn light spreading in a circle.`

## ГР-3, ГР-6, ГР-9 — иконки умений (4 штуки)

```
Fantasy MMORPG skill icons, hand-painted in the style of Diablo and Lineage 2 skill icons, square icons with rich detail and strong silhouettes,
4 icons in one row, equal size, separated by a wide black gap, flat solid black #000000 background, no text, no frames, no letters.
<ICONS>
```

**Астрид (ГР-3):**
`1) Star Trap — a glowing five-pointed star rune circle on the ground snapping shut like jaws; 2) Constellation Volley — many glowing arrows falling from a starry sky; 3) Heavenly Shot — a silver bow drawn to the full with a blazing cyan arrow; 4) passive Constellation — a hunter's eye with a constellation of stars connected by lines.`

**Торнвуд (ГР-6):**
`1) Thorn Grip — thorny vines bursting from the ground and grabbing; 2) Thorn Bark — an arm covered in thick bark armor with sharp thorns; 3) Wrath of the Forest — three small living thorn bushes lashing with vines; 4) passive Thorny Skin — a green glowing heart wrapped in thorns and moss.`

**Элиана (ГР-9):**
`1) Ray of Healing — a soft golden beam falling on open hands; 2) Dawn Ward — a golden bubble shield with a small sun in the center; 3) Dawn Flash — a blinding white-gold burst of light; 4) passive Warm Light — a glowing lantern with warm rays and a small heart of light.`

## ГР-1П, ГР-4П, ГР-7П — рисунок в полный рост (лобби и окно «Персонаж»)

Нужен отдельно: в ГР-1 портрет выходит по пояс, а в лобби и окне героя у всех героев — в полный рост.
Приложите образец стиля: `public/assets/heroes/talmira_portrait.png` или `ursus_portrait.png`, и картинку ГР-1 этого героя.

```
Full-body character art of ONE fantasy RPG hero, the SAME character as in the attached image (same face, hair, outfit, colors, weapon),
painterly pixel-art style like the attached style reference (Diablo / Lineage 2 inspired), rich detail, soft dramatic lighting.
Hero: <HERO>
FULL BODY from the top of the head (or hood, horns, branches) down to the feet and boots — the feet MUST be visible, nothing cut off.
Standing in a confident heroic pose, facing slightly toward the viewer, holding the weapon. Tall vertical composition (portrait orientation, about 2:3),
the figure fills the height with a small margin around it.
Flat solid pure green #00FF00 background, no shadows on the background, no ground, no frame, no text, no watermark.
```
