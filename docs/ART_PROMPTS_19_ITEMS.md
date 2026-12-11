# Промты: вещи всех миров по новому списку (ПР-1 … ПР-13)

Список вещей и правила — в `docs/CRAFT_PLAN.md`. В каждом мире 26 обычных вещей и по 4 комплекта (Бойцы, Защитники, Ловкачи, Маги). Редкость показывает рамка в игре, поэтому каждую вещь рисуем один раз на мир.

Этот файл заменяет промты НБ-1…16 (`ART_PROMPTS_16_ITEMS_WORLD3.md`). Если какие-то картинки НБ уже нарисованы, пришлите их: подходящие вещи я возьму.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («ПР-7»).
- К каждому промту **приложите образец**, указанный в таблице: тогда размер и стиль совпадут с нынешними.
- Если генератор нарисовал не столько предметов или перепутал порядок, напишите, что где. Я вырежу сам.

**Фон:** ярко-зелёный (#00FF00), как у всех предметов. Для IV мира — пурпурный (#FF00FF): снег и лёд на нём вырезаются чище.

| Код | Мир | Что | Штук | Образец |
|---|---|---|---|---|
| ПР-1 | I | Комплекты (по 3 вещи) | 12 | `armor_set_warrior.webp` |
| ПР-2 | II | Оружие и доспехи | 8 | `weapon_sword.webp` |
| ПР-3 | II | Шлемы, перчатки, сапоги | 9 | `helm_helmet.webp` |
| ПР-4 | II | Кольца, амулеты, плащ, пояс, серьги | 9 | `ring_ringPow.webp` |
| ПР-5 | II | Комплекты (по 5 вещей) | 20 | `armor_set_warrior.webp` |
| ПР-6 … ПР-9 | III | то же, что ПР-2 … ПР-5 | 8 + 9 + 9 + 20 | те же |
| ПР-10 … ПР-13 | IV | то же, что ПР-2 … ПР-5 | 8 + 9 + 9 + 20 | те же |

Итого 13 картинок, 150 предметов. Обычные вещи I мира уже есть в игре.

## Общий текст (вставить в начало каждого промта)

```
Fantasy MMORPG inventory item icons, hand-painted digital art matching the attached reference icon EXACTLY in style, size, lighting and level of detail (Diablo and Lineage 2 item icons), 3/4 view, strong readable silhouette at 48 px, soft rim light, painterly texture, high detail.
{WORLD THEME}
Every item keeps the classic shape of its type; only materials and decoration follow the world theme.
Each object is isolated and centered in its own cell, fills about 80% of the cell, does not touch or overlap neighbours. Flat solid pure green #00FF00 background everywhere, no shadows on the background, no ground, no text, no letters, no numbers, no frame, no watermark.
```
Вместо `{WORLD THEME}` вставьте строку своего мира:

- **II мир (Морграт, Бездна и пепел):**
  `World theme — the ashen abyss: blackened iron and dark steel, obsidian, bone and horn details, crimson and ember-orange glowing cracks and runes, soot and ash, demonic spikes.`
- **III мир (Аэлион, небеса):**
  `World theme — the celestial sky citadel: polished white marble and ivory, bright gold filigree, sky-blue and azure crystals, small white feathers and wing motifs, faint starlight glow.`
- **IV мир (Нордхальм, вечная зима):** вместо `pure green #00FF00` пишите `pure magenta #FF00FF`.
  `World theme — the frozen north: frosted silver and cold steel, dark wood, white fur trim, Nordic knotwork, clear blue ice crystals, glowing pale-blue runes, light frost on edges.`

Дальше — сетка и список. Сетку пишите ровно как указано.

---

## Обычные вещи (одинаковый список для II, III, IV мира)

### ПР-2 · ПР-6 · ПР-10 — оружие и доспехи
```
One image with exactly 8 icons in a strict grid of 4 columns × 2 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
1) sword: a one-handed straight sword;
2) war hammer: a one-handed hammer with a heavy head;
3) twin daggers: two crossed curved daggers;
4) bow: a recurve longbow with a string;
5) staff: a tall mage staff with a glowing crystal at the top;
6) plate armor: a heavy plate breastplate with pauldrons;
7) leather jacket: a fitted leather armor vest with straps and buckles;
8) robe: a long mage robe with wide sleeves and embroidered trim.
```

### ПР-3 · ПР-7 · ПР-11 — шлемы, перчатки, сапоги
```
One image with exactly 9 icons in a strict grid of 3 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
1) iron helmet: a closed heavy knight helmet;
2) hood: a leather hood with a short cape;
3) mage circlet: a thin metal circlet with a gem on the forehead;
4) plate gauntlets: heavy armored gauntlets;
5) leather gloves: fitted leather gloves with straps;
6) silk gloves: elegant long cloth gloves with embroidery;
7) plate greaves: heavy armored boots;
8) ranger boots: tall soft leather boots with laces;
9) sorcerer shoes: light pointed cloth shoes with ornaments.
```

### ПР-4 · ПР-8 · ПР-12 — украшения и мелочи
```
One image with exactly 9 icons in a strict grid of 3 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
1) ring of strength: a massive ring with a red gem;
2) ring of agility: a slim ring with a green gem;
3) sage's ring: an ornate ring with a blue gem;
4) amulet of fury: a pendant with a red jagged gem on a chain;
5) amulet of life: a pendant with a green heart-shaped gem on a chain;
6) amulet of wisdom: a pendant with a blue round gem on a chain;
7) cloak: a folded cloak with a clasp;
8) belt: a wide belt with a decorated buckle and pouches;
9) earrings: a pair of earrings with small gems.
```

## Комплекты

Строки — группы, столбцы — вещи. Вещи одного комплекта должны быть явно в одном стиле и цвете, а комплекты разных групп заметно отличаться друг от друга.

### ПР-1 — комплекты I мира (по 3 вещи)
Тема I мира: `World theme — the forest kingdom: wood, leather, bronze and plain iron, green and brown cloth, simple Celtic ornaments.`
```
One image with exactly 12 icons in a strict grid of 3 columns × 4 rows, all cells equal size, generous empty space between icons. Columns: helmet, chest armor, boots. Each row is one matching set:
row 1 — Fighters set: rugged fighter gear with fur and leather straps and wolf motifs;
row 2 — Defenders set: sturdy plate gear with shield-like plates and a lion emblem;
row 3 — Agile set: dark green hooded leather gear with stitched patterns;
row 4 — Mages set: blue and silver cloth gear with simple rune embroidery.
```

### ПР-5 · ПР-9 · ПР-13 — комплекты II, III, IV мира (по 5 вещей)
```
One image with exactly 20 icons in a strict grid of 5 columns × 4 rows, all cells equal size, generous empty space between icons. Columns: weapon, helmet, chest armor, gloves, boots. Each row is one matching set:
row 1 — Fighters set: aggressive heavy gear with fur, spikes and beast motifs; weapon — a glaive (long polearm with a broad curved blade);
row 2 — Defenders set: massive plate gear with shield shapes and a lion emblem; weapon — a large war hammer;
row 3 — Agile set: sleek dark leather gear with a hood and many straps; weapon — a pair of throwing blades;
row 4 — Mages set: flowing robe-style gear with glowing runes; weapon — an ornate staff with a large crystal.
```
