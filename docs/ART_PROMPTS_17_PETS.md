# Промты: спутники — ходьба в разные стороны (СП-1 … СП-15)

**Зачем.** Сейчас у каждого спутника один ряд из 4 кадров — вид сбоку. Когда герой идёт вверх или вниз,
спутник всё равно бежит боком. Нужны листы с тремя направлениями: к нам, вбок, от нас.
Влево — зеркало правого, его рисовать не надо.

**Как отправлять:**
1. В генератор приложите **образец спутника** (`СП-N_<id>_образец.png` — увеличенный текущий лист, присылал архивом).
   Генератор должен повторить **того же** спутника: облик, цвета, стиль.
2. Вставьте общий промт и строку спутника.
3. Пришлите результат с кодом («СП-3»). PNG без сжатия, от 1200 px по ширине.
4. Я нарежу (`tools/cut_grid.py`), подключу и покажу снимок из игры.

## Общий промт

```
Pixel art game sprite sheet of ONE small pet companion, matching the attached reference image EXACTLY:
the same creature, the same colors, proportions and the same pixel-art style (Diablo / Lineage 2 inspired, cute, dark outlines).
Layout: exactly 3 rows × 4 columns, a perfectly even grid, every frame the same size and the same scale.
Row 1 — moving toward the viewer (front view, face visible).
Row 2 — moving to the right (side view, facing right).
Row 3 — moving away from the viewer (back view).
Each row: a smooth 4-frame movement loop.
VERY IMPORTANT: large empty space around every figure — wings, tails, horns, sparkles and effects must fit inside the cell
with a wide margin; nothing may touch or cross the cell border, nothing may overlap a neighbouring frame.
The creature is the same size in every row; its feet (or the lowest point for flyers) at the same height in every frame of a row.
Flat solid pure magenta #FF00FF background everywhere, no shadows on the background, no grid lines, no text, no numbers, no watermark.
```

## Строки спутников

Ходячим — «walking loop», летающим — «flying loop: wings flap, small up-down hover».

| Код | Спутник | Строка |
|---|---|---|
| СП-1 | Огненный дракончик | `Pet: a small red fire dragon with orange belly and little wings. Movement: flying loop — wings flap, small up-down hover.` |
| СП-2 | Лисёнок-светлячок | `Pet: an orange fox cub with a glowing yellow firefly tail tip. Movement: walking loop, tail sways, the tail glow flickers.` |
| СП-3 | Сова-мудрец | `Pet: a brown wise owl with big eyes and spread wings. Movement: flying loop — wings flap, small up-down hover.` |
| СП-4 | Каменный голем | `Pet: a small mossy stone golem with a glowing blue eye. Movement: heavy walking loop, slow steps.` |
| СП-5 | Призрачный кот | `Pet: a translucent glowing cyan ghost cat with a wispy tail. Movement: floating walking loop, the wispy tail trails behind.` |
| СП-6 | Ледяной волчонок | `Pet: a white wolf cub with blue ice crystals on its back. Movement: walking loop, tail sways.` |
| СП-7 | Феникс | `Pet: a small fire phoenix bird with flame wings and a flame tail. Movement: flying loop — flame wings flap, small up-down hover.` |
| СП-8 | Единорог | `Pet: a white baby unicorn with a rainbow mane and tail and a golden horn. Movement: trotting loop, mane and tail sway.` |
| СП-9 | Теневой дракончик | `Pet: a small dark purple shadow dragon with violet glowing details and wisps of shadow. Movement: flying loop — wings flap, small up-down hover.` |
| СП-10 | Золотой грифон | `Pet: a small golden griffin — eagle head, lion body, golden wings. Movement: walking loop with wings half-open.` |
| СП-11 | Лесная фея | `Pet: a tiny forest fairy with green leaf dress and translucent wings, sparkles around. Movement: flying loop — wings flutter, small up-down hover.` |
| СП-12 | Механический жук | `Pet: a bronze clockwork beetle with blue glowing parts and a small antenna. Movement: walking loop, legs move, antenna sways.` |
| СП-13 | Крампусёнок | `Pet: a little Krampus imp — dark red-brown fur, curved horns, a small chain. Movement: walking loop, chain swings.` |
| СП-14 | Снеговичок | `Pet: a small snowman with a black top hat, red scarf and carrot nose. Movement: hopping loop, scarf sways.` |
| СП-15 | Оленёнок | `Pet: a brown baby reindeer fawn with small antlers and a red scarf. Movement: walking loop, scarf sways.` |

## Что сделаю в игре

Пока новых листов нет, спутник ходит как сейчас. Пришёл лист — у этого спутника три направления:
идёт вниз — повёрнут к нам, вверх — спиной, вбок — сбоку. Рядом с героем он держится так, чтобы не закрывать его при ходьбе вверх и вниз.
