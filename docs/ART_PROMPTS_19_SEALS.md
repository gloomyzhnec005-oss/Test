# Промты: данж «Чертог трёх печатей» (ПЧ-1 … ПЧ-17)

Рабочее название данжа: **Чертог трёх печатей**. Билет на вход: **Печать испытания**. Названия можно поменять, на картинки они не влияют.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («ПЧ-5»).
Где сказано «приложите образец», приложите указанный файл из игры, тогда размер и стиль совпадут.
Фон везде **пурпурный** (#FF00FF), кроме тайлов пола.

## Как устроен данж (для понимания картинок)

- Вход в городе — справа от логова мирового босса, зеркально опасному данжу. Свой вход в каждом из 4 миров, в стиле мира.
- Пускают группу от 3 человек, у каждого должна быть Печать испытания. Уровень героя не важен.
- 3 уровня по 12 комнат, как катакомбы. В конце уровней 1 и 2 стоит босс данжа мира (уже есть в игре). Пока он жив, портал на следующий уровень закрыт.
- Монстры — из трёх последних данжей мира, в 3 раза крепче. Золото и опыт с них тоже ×3.
- В конце уровня 3 — новый босс, **Страж печатей**. Своё обличье в каждом мире. Его уровень = самый высокий уровень героя в группе. Рассчитан минимум на 3 игроков.
- Механики стража:
  1. **Три кристалла-печати.** На 75%, 50% и 25% здоровья страж становится неуязвимым и поднимает 3 кристалла по краям зала. Все три надо разбить за 10 секунд, поэтому нужны трое. Не успели — кристаллы вырастают снова, а страж лечится на 5%.
  2. **Слабое место.** На спине стража светится ядро. Удары сзади наносят ×1,5 урона.
  3. **Удар печати.** Перед ударом на полу загорается круг рун. Кто не вышел из круга, получает сильный урон.

## Решения (14.12)

- Билет падает с мирового босса — 25% каждому участнику, с босса обычного данжа — 10%.
- Шанс выпадения готовой вещи со Стража — 0,3%.
- Цена билета в магазине — ждёт решения.

## Что нужно

| Код | Что | Картинок |
|---|---|---|
| ПЧ-1…ПЧ-4 | Вход в данж — по одному на мир | 4 |
| ПЧ-5…ПЧ-8 | Тайлы данжа — по одному набору на мир | 4 |
| ПЧ-9…ПЧ-12 | Страж печатей — по одному на мир | 4 |
| ПЧ-13 | Кристаллы-печати (4 мира на одной картинке) | 1 |
| ПЧ-14 | Портал на следующий уровень (закрыт / открыт) | 1 |
| ПЧ-15 | Иконка билета «Печать испытания» | 1 |
| ПЧ-16 | Круг руны «Удар печати» на полу | 1 |
| ПЧ-17 | Сундук стража (награда) | 1 |

Итого 17 картинок. Подписи в игре я сделаю сам.

**Миры:** I — Эльдмир (`green`, солнечная долина, лес, светлый камень); II — Морграт (`abyss`, бездна, обсидиан, лава, демоны); III — Аэлион (`sky`, небесная цитадель, белый мрамор, золото, облака); IV — Нордхальм (`snow`, вечная зима, лёд, руны).

---

## 1. Вход в данж (ПЧ-1 … ПЧ-4)

Приложите образцы: `public/assets/world/<мир>/portals/arch.png` и `public/assets/world/<мир>/portals/pk.png` (вместо `<мир>` — green, abyss, sky или snow).
```
Pixel art game asset, a single dungeon portal gate, front view (slightly from above, 3/4 top-down like the attached references),
same pixel-art style, palette, outline thickness and scale as the attached reference portal (Diablo / Lineage 2 inspired, dark outlines).
The gate marks a SPECIAL GROUP TRIAL dungeon: solemn, ancient and valuable — NOT bloody. Three big round seal sockets are carved into the arch, each holding a glowing violet-gold crystal seal.
The inner opening of the arch is EMPTY (fully transparent / magenta), no swirl, no glow inside the opening — the game fills it with color itself.
Size: about 1.5× the attached normal arch, the gate centered, wide margin around it, standing on a stone base with three steps.
Theme: [СТРОКА МИРА]
Flat solid pure magenta #FF00FF background, no shadow on the background, no text, no watermark.
```

| Код | Мир | Строка мира |
|---|---|---|
| ПЧ-1 | I Эльдмир | `sunlit forest valley — pale limestone arch overgrown with ivy and white flowers, golden leaf carvings, two old stone guardian statues with lanterns.` |
| ПЧ-2 | II Морграт | `abyss city — black obsidian arch with veins of glowing lava, chained demon horns on top, small braziers of purple fire.` |
| ПЧ-3 | III Аэлион | `sky citadel — white marble and gold arch with folded angel wings on top, floating small stone fragments and thin clouds around the base.` |
| ПЧ-4 | IV Нордхальм | `frozen north — dark ice and grey rune stones, snow on the ledges, blue rune glow, a carved Nordic owl on top.` |

---

## 2. Тайлы данжа (ПЧ-5 … ПЧ-8)

Стиль должен отличаться от обычных данжей мира, но оставаться в теме мира. Это «зал испытаний», а не пещера.
Приложите образец обычного данжа этого мира, например `public/assets/world/<мир>/dungeon/rune.png`, чтобы совпал масштаб пикселей.
```
Pixel art top-down fantasy RPG dungeon tileset, Lineage 2 / Diablo pixel art style, same pixel style as the attached reference, seen from above.
One image, strict 4×4 grid of equal SQUARE tiles touching each other, no gaps, no text, no grid lines, no characters.
Every floor tile must be SEAMLESS and tileable on all four sides.
Theme: an ancient TRIAL HALL sealed by three magic seals — ceremonial, ornate, with violet-gold seal glyphs. [СТРОКА МИРА]
Row 1 — four floor variants: plain ceremonial slabs; slabs with an inlaid violet-gold seal line; worn cracked slabs; slabs with small scattered debris.
Row 2 — four wall tiles: wall top seen from above; wall front face; wall front face with a violet-flame brazier; wall front face with a carved seal emblem.
Row 3 — floor with a small seal mosaic; floor with a dark stain; floor with a large glowing violet seal circle; stairs going down.
Row 4 — closed heavy door with three seal locks; open door; magic barrier gate of violet light; collapsed rubble.
```

| Код | Мир | Строка мира |
|---|---|---|
| ПЧ-5 | I Эльдмир | `Materials: pale limestone, mossy bricks, roots in cracks, golden leaf ornaments.` |
| ПЧ-6 | II Морграт | `Materials: black obsidian, red-hot cracks, iron chains, purple fire.` |
| ПЧ-7 | III Аэлион | `Materials: white marble, gold inlays, sky-blue crystal, small clouds in the corners.` |
| ПЧ-8 | IV Нордхальм | `Materials: dark blue stone, glacier ice, frost, Nordic rune carvings.` |

---

## 3. Страж печатей (ПЧ-9 … ПЧ-12)

На **спине** стража должно быть видно светящееся ядро (слабое место). У всех четырёх стражей на теле три гнезда печатей.
```
High quality pixel art fantasy RPG boss sprite sheet, Lineage 2 / Diablo style, top-down 3/4 view, large detailed sprite with clean crisp pixels, strong silhouette, rich shading and rim light, no blur.
HUGE boss, twice the size of a normal boss.
ONE boss only: [СТРОКА СТРАЖА] On its BACK a big glowing violet core is clearly visible (weak spot); three empty round seal sockets on its chest glow violet-gold.
Pure bright magenta background (#FF00FF) everywhere, no text, no grid lines, no ground shadows.
Strict grid: 3 rows × 4 frames, all frames the same size, the boss fills about 75% of each frame height, generous empty space between frames, nothing crosses into a neighbouring frame.
The boss faces RIGHT in every frame. Row 1: 4-frame walk cycle. Row 2: attack — wind-up, strike, impact (effect kept inside the frame), recover.
Row 3: SEALED state — the boss kneels inside a violet-gold protective dome, 4 frames of a pulsing dome.
Same character, same size and same colors in all 12 frames.
```

| Код | Мир | Строка стража |
|---|---|---|
| ПЧ-9 | I Эльдмир | `Grove Seal Warden: giant guardian knight of living limestone and ancient oak, mossy shoulder plates, golden leaf crown, a huge stone tower shield and a long spear; attack = spear thrust that cracks the ground.` |
| ПЧ-10 | II Морграт | `Abyss Seal Warden: colossal chained demon jailer of black obsidian with lava veins, four arms holding chains and a giant key-mace, horned helmet with purple fire; attack = key-mace ground slam with a ring of fire.` |
| ПЧ-11 | III Аэлион | `Sky Seal Warden: towering winged celestial sentinel of white marble and gold, faceless golden mask, six stone wings, a huge halberd of light; attack = halberd sweep leaving an arc of light.` |
| ПЧ-12 | IV Нордхальм | `Frost Seal Warden: massive rune golem of glacier ice and grey stone, Nordic rune tattoos glowing blue, a frozen crown, a giant rune hammer; attack = hammer slam with an ice shockwave.` |

---

## 4. Мелочи

### ПЧ-13 — кристаллы-печати (одна картинка)

```
Pixel art game asset sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view.
Strict grid: 4 columns × 2 rows, equal frames, wide empty space between frames, pure magenta #FF00FF background, no text.
Each column is one magical seal crystal (about the size of a human) standing on a small rune pedestal:
column 1 — limestone pedestal, golden-green crystal; column 2 — obsidian pedestal, purple-fire crystal; column 3 — marble-gold pedestal, sky-blue crystal; column 4 — ice-rune pedestal, pale blue crystal.
Row 1: the crystal whole and glowing. Row 2: the same crystal shattered into pieces on the pedestal, glow gone.
```

### ПЧ-14 — портал на следующий уровень

Приложите образец: `public/assets/world/sky/portals/exit.png`.
```
Pixel art game asset, same style and scale as the attached reference portal. Strict grid: 2 frames side by side, pure magenta #FF00FF background, no text.
A round floor portal framed by a ring of three seal stones.
Frame 1 — CLOSED: the three seals are dark, a cracked violet barrier covers the portal, a chain lies across it.
Frame 2 — OPEN: the three seals glow violet-gold, a bright swirling violet-gold portal.
```

### ПЧ-15 — иконка билета «Печать испытания»

Приложите образец любой иконки предмета из `public/assets/items/`.
```
Pixel art RPG item icon, same style and size as the attached reference icon, single centered object, pure magenta #FF00FF background, no text.
A heavy round wax-and-metal seal medallion: violet-gold metal ring, three small glowing crystals around the edge, an engraved gate symbol in the center, a short torn ribbon.
```

### ПЧ-16 — круг «Удар печати» на полу

```
Pixel art magic effect, seen straight from above (top-down), square, pure magenta #FF00FF background, no text.
Strict grid: 4 frames in one row. A wide circle of violet-gold seal runes on the floor:
frame 1 — thin faint outline; frame 2 — runes lighting up; frame 3 — bright full circle with rising sparks; frame 4 — burst of light.
```

### ПЧ-17 — сундук стража

Приложите образец: `public/assets/world/sky/portals/chest.png`.
```
Pixel art game asset, same style and scale as the attached reference chest, pure magenta #FF00FF background, no text.
Strict grid: 2 frames side by side. A large ornate treasure chest of dark wood and violet-gold metal with three seal locks.
Frame 1 — closed, locks glowing. Frame 2 — open, violet-gold light and blueprints scrolls inside.
```
