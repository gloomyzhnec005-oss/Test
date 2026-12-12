# Промты: ресурсы данжей, чертежи, ларцы (КР-1 … КР-6)

Для новой ковки (план — `docs/CRAFT_PLAN.md`). В каждом данже 2 ресурса: обычный (со всех монстров) и редкий (с полубоссов и боссов). Названия рабочие, их можно менять: на картинки они не влияют.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («КР-2»).
- Приложите образец `public/assets/items/mat_ore3.webp`: тогда размер и стиль совпадут с нынешними материалами.
- Если генератор нарисовал другое число предметов или перепутал порядок, напишите, что где. Я вырежу сам.

| Код | Что | Штук | Фон |
|---|---|---|---|
| КР-1 | Ресурсы I мира | 12 | зелёный |
| КР-2 | Ресурсы II мира | 12 | зелёный |
| КР-3 | Ресурсы III мира | 12 | зелёный |
| КР-4 | Ресурсы IV мира | 12 | пурпурный |
| КР-5 | Рамки чертежей по редкостям | 7 | зелёный |
| КР-6 | Новые ларцы | 4 | зелёный |

Итого 6 картинок. Иконки чертежей рисовать не нужно: игра кладёт картинку вещи в рамку из КР-5. Для вещей новой редкости отдельные картинки тоже не нужны: подойдут картинки вещей IV мира, а сияние цвета редкости добавит игра.

## Общий текст (вставить в начало КР-1 … КР-4 и КР-6)

```
Fantasy MMORPG crafting material icons, hand-painted digital art matching the attached reference icon EXACTLY in style, size, lighting and level of detail (Diablo and Lineage 2 inventory icons), 3/4 view, strong readable silhouette at 40 px, soft rim light, painterly texture.
Each object is isolated and centered in its own cell, fills about 75% of the cell, does not touch or overlap neighbours. Flat solid pure green #00FF00 background everywhere, no shadows on the background, no ground, no text, no letters, no numbers, no frame, no watermark.
One image with exactly 12 icons arranged in a strict grid of 4 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
```
Для КР-4 замените `pure green #00FF00` на `pure magenta #FF00FF`: снег и лёд на нём вырезаются чище.

---

### КР-1 — ресурсы I мира (лес, кладбище, холмы)
| # | Данж | Ресурс |
|---|---|---|
| 1, 2 | Гоблинская опушка | Гоблинская медь · Тотем шамана |
| 3, 4 | Волчья чаща | Клык варга · Перо грифона |
| 5, 6 | Старое кладбище | Могильный прах · Осколок короны скелета |
| 7, 8 | Орочий лагерь | Орочья сталь · Бивень вождя |
| 9, 10 | Дикие холмы | Рунный камень · Осколок титана |
| 11, 12 | Логово дракончика | Драконья скорлупа · Пламенная чешуйка |
```
1) goblin copper: a crude lumpy green-tinted copper nugget with scratch marks;
2) shaman totem: a small carved wooden totem with feathers and a glowing green rune;
3) warg fang: a long curved yellowed wolf fang on a leather cord;
4) griffin feather: a large golden-brown feather with a white tip, faint shine;
5) grave dust: a small cloth pouch spilling grey-violet ash with tiny bone bits;
6) skeleton crown shard: a broken piece of a rusty iron crown with a dim purple gem;
7) orcish steel: a rough dark steel ingot with crude orc tally marks and rust;
8) chieftain tusk: a huge chipped ivory tusk with red war paint stripes;
9) rune stone: a grey river stone with a carved glowing blue rune;
10) titan shard: a chunk of living rock with cracks of molten orange light;
11) dragon eggshell: a curved fragment of a red-orange speckled dragon egg;
12) flame scale: a small glossy red dragon scale with a flickering flame edge.
```

### КР-2 — ресурсы II мира (Бездна, тени, пепел)
| # | Данж | Ресурс |
|---|---|---|
| 1, 2 | Пепельные топи | Болотная смола · Чернила кракена |
| 3, 4 | Клыки Бездны | Адский рог · Звено цепи цербера |
| 5, 6 | Склепы теней | Теневой саван · Филактерия лича |
| 7, 8 | Крепость падших | Проклятое железо · Печать демона |
| 9, 10 | Разлом душ | Осколок души · Глаз Бездны |
| 11, 12 | Гнездо пепельного змея | Пепельная чешуя · Коготь древнего дракона |
```
1) swamp resin: a sticky dark green-brown lump of resin with trapped bubbles;
2) kraken ink: a small corked glass vial of swirling black-purple ink;
3) hellish horn: a curved black demon horn with glowing red cracks;
4) cerberus chain link: one massive blackened iron chain link, hot red glow inside;
5) shadow shroud: a folded piece of translucent black cloth with wisps of smoke;
6) lich phylactery: a small ornate silver box with a glowing green skull gem;
7) cursed iron: a dark iron ingot wrapped in faint purple runes and chains;
8) demon seal: a round red wax seal with a horned demon sigil, glowing;
9) soul shard: a jagged pale-blue crystal with a ghostly face faintly inside;
10) abyss eye: a dark violet orb looking like an eye with a slit pupil;
11) ash scale: a large grey-black scale with glowing ember edges and soot;
12) ancient dragon claw: a long black dragon talon with a gold-orange inner glow.
```

### КР-3 — ресурсы III мира (небо, хрусталь, звёзды)
| # | Данж | Ресурс |
|---|---|---|
| 1, 2 | Облачные луга | Облачный пух · Перо феникса |
| 3, 4 | Ветреные утёсы | Ветряной камень · Осколок нимба |
| 5, 6 | Хрустальные руины | Хрустальная друза · Глаз горгоны |
| 7, 8 | Бастион бурь | Грозовое стекло · Осколок короны хаоса |
| 9, 10 | Звёздные острова | Ночной шёлк · Звёздный клык |
| 11, 12 | Трон небесного дракона | Небесный янтарь · Глаз небесного дракона |
```
1) cloud down: a soft white fluffy tuft that looks like a small cloud, sky-blue shading;
2) phoenix feather: a long fiery feather in gold, orange and crimson with sparks;
3) wind stone: a smooth white-blue stone with swirling air currents carved and glowing;
4) halo shard: a broken golden ring fragment with soft holy white light;
5) crystal druse: a cluster of clear and light-blue crystals on a marble base;
6) gorgon eye: a green-gold reptile eye gem set in a stone, serpent pupil;
7) storm glass: a jagged shard of dark glass with a tiny lightning bolt frozen inside;
8) chaos crown shard: a twisted gold crown fragment with a swirling purple gem;
9) night silk: a small rolled spool of shimmering dark-blue silk with star sparkles;
10) star fang: a white glowing fang covered in tiny star-like sparkles;
11) sky amber: a polished golden amber drop with a small cloud swirl inside;
12) sky dragon eye: a large icy-blue gem eye with a gold slit pupil, set in white scales.
```

### КР-4 — ресурсы IV мира (снег, лёд, курганы)
| # | Данж | Ресурс |
|---|---|---|
| 1, 2 | Заметённый тракт | Заиндевелый мех · Рог вожака |
| 3, 4 | Ледяные пещеры | Тысячелетний лёд · Ледяная друза |
| 5, 6 | Курганы зимних королей | Курганное серебро · Осколок короны зимнего короля |
| 7, 8 | Белая чаща | Белая смола · Снежный цветок |
| 9, 10 | Цитадель великанов | Великанская бронза · Обломок рунного молота |
| 11, 12 | Логово змея | Ледяная чешуя змея · Зуб змея |
```
1) frosted fur: a folded grey wolf pelt covered in white frost crystals;
2) pack leader horn: a curved pale horn with blue frost patterns;
3) thousand-year ice: a perfect cube of clear blue ice with a white glowing core;
4) ice druse: a cluster of sharp blue-white ice crystals;
5) barrow silver: an old tarnished silver ingot with Nordic knotwork;
6) winter king crown shard: a fragment of a silver crown with a frozen blue gem;
7) white resin: a pale amber-white drop of resin on a frosted pine twig;
8) snow flower: a delicate white-blue flower made of ice petals, faint glow;
9) giant bronze: a huge heavy bronze ingot with giant handprints and frost;
10) rune hammer fragment: a broken stone hammer head with a glowing blue rune;
11) ice serpent scale: a large translucent blue scale with a white frost edge;
12) serpent tooth: a long curved ice-blue fang with a dark frozen root.
```

### КР-5 — рамки чертежей по редкостям
Приложите образец `public/assets/items/mat_bp.webp`.
```
Fantasy MMORPG blueprint frame icons, hand-painted digital art matching the attached reference EXACTLY in style and size. Each icon is a square sheet of old parchment with curled corners and small technical drawing lines and measurement marks near the EDGES only; the CENTER 60% of the parchment is left completely EMPTY and plain (the game will place an item picture there). The parchment edge, corners and a thin ornamental border are tinted in the rarity colour.
Flat solid pure green #00FF00 background, no text, no letters, no numbers, no watermark.
One image with exactly 8 cells in a strict grid of 4 columns × 2 rows, equal cells, generous space between. Order left to right, top to bottom:
1) common: plain grey-beige parchment, simple grey border;
2) rare: blue border and blue wax seal in a corner;
3) epic: violet border, violet wax seal, small silver corner caps;
4) legendary: gold border, gold wax seal, gold corner caps;
5) ancient: turquoise border, turquoise crystal seal, silver-turquoise corner caps, soft turquoise glow;
6) mythic: crimson border, crimson wax seal, gold corner caps, faint red glow;
7) eternal: white-gold border with a faint rainbow shimmer, glowing white seal, radiant light;
8) leave this cell empty (only the green background).
```

### КР-6 — новые ларцы
Приложите образец `public/assets/items/mat_chestSet.webp`.
```
One image with exactly 4 icons arranged in a strict grid of 4 columns × 1 row, all cells equal size, generous empty space between icons. Order left to right:
1) miner's chest: a sturdy iron-bound wooden chest, lid slightly open showing ore chunks and a glowing crystal, a small pickaxe tied on top;
2) wanderer's chest: a travel chest with leather straps and a rolled map on top, lid open showing assorted feathers, fangs and pouches;
3) blueprint chest: a slim elegant chest of dark wood with gold corners, rolled parchment scrolls with coloured wax seals sticking out;
4) master's chest: a rich purple and gold chest with an anvil emblem on the lid, glowing orange light from inside.
```
