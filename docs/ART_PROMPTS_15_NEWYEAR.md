# Промты: Новый год (НГ-1 … НГ-10)

План праздника — `docs/NEW_YEAR_PLAN.md`. Здесь только картинки.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («НГ-4»).
- Если генератор нарисовал другое число кадров или предметов, напишите, что где. Я вырежу сам.
- Где сказано «приложите образец», приложите указанный файл из игры. Тогда размер и стиль совпадут с игрой.

**Фон:** пурпурный (#FF00FF) — снег и белое на нём вырезаются чисто. Зелёный здесь не годится: ёлки зелёные.

| Очередь | Код | Что | Картинок |
|---|---|---|---|
| 1 — без этого праздник не включить | НГ-1 | Новогодний декор города (16 штук) | 1 ✅ получено |
| 1 | НГ-2 | Большая ёлка площади | 1 ✅ получено |
| 1 | НГ-3 | Санта и помощники (NPC) | 1 ✅ получено |
| 1 | НГ-7 | Значки: снежинка, подарки, сундуки, письмо | 1 ✅ получено |
| 2 | НГ-4, НГ-5 | Праздничные монстры и полубосс | 2 ✅ получено |
| 2 | НГ-6 | Крампус — мировой босс | 1 ✅ получено |
| 3 — красота | НГ-8 | Рамка аватара «Новогодняя» | 1 ✅ получено |
| 3 | НГ-9 | Питомец «Снеговичок» и «Оленёнок» | 1 ✅ получено |
| 3 | НГ-10 | Баннер праздника для окна ивента | 1 ✅ получено |

Итого 10 картинок. Подписи в игре сделаю сам, рисовать их не нужно.

---

### НГ-1 — новогодний декор города (16 штук)

Приложите образец: `public/assets/world/green/deco/chapel.png`.
Один набор на все три мира — поэтому нейтральные цвета: красный, золото, белый снег, тёмная хвоя.
```
Pixel art fantasy RPG town decorations sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style and scale as the attached reference.
Theme: a cozy fantasy winter holiday festival — snow, red ribbons, gold baubles, warm candle and lantern light, dark green fir.
Pure bright magenta background (#FF00FF), no text, no letters, no grid lines, no ground shadows.
Strict grid: 4 rows × 4 objects, all cells the same size, generous empty magenta space between objects, objects never touch.
Row 1: 1) a small decorated fir tree with red and gold baubles and a gold star; 2) a friendly snowman with a carrot nose, red scarf and a wooden bucket hat; 3) a pile of wrapped gift boxes with ribbons (red, gold, blue); 4) a wooden sleigh loaded with a big sack of gifts.
Row 2: 5) a street lantern on a black iron post wrapped with a garland of small warm lights and a red bow; 6) a giant candy cane stuck in snow; 7) an ice sculpture of a reindeer on a snowy pedestal; 8) a wooden festive arch covered with fir branches, red ribbons and small lights.
Row 3: 9) a market stall with a red-and-white striped roof selling gingerbread and hot drinks; 10) a snowy wooden bench with a wreath; 11) a big wrapped gift box taller than a person with a gold bow; 12) a stack of snowballs and a small snow fort wall.
Row 4: 13) a wooden signpost with snow and a wreath (no letters); 14) a bonfire with a cauldron of mulled drink and steam; 15) three small fir trees in a row with snow on branches; 16) a decorated wooden well with snow and a garland.
```

### НГ-2 — большая ёлка площади

Приложите образец: `public/assets/world/green/deco/chapel.png` (для масштаба: ёлка примерно в 2,5 раза выше часовни).
Рисуется 2 кадра: огни горят и огни другого цвета — в игре будут мигать.
```
Pixel art fantasy RPG town centerpiece, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style as the attached reference, but much larger: a giant decorated fir tree about 2.5 times taller than the reference building.
The tree: tall dark green fir dusted with snow, spiral garland of small lights, red and gold baubles, gold ribbons, a big glowing gold star on top, a ring of wrapped gift boxes at its base on a round stone platform with snow.
Two frames side by side, exactly the same tree in the same position and size: frame 1 — garland lights warm yellow; frame 2 — garland lights alternate red and blue. Everything else identical.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows, generous empty space between the two frames.
```

### НГ-3 — Санта и помощники (NPC)

Формат как у NPC городов: 6 рядов × 4 кадра.
```
Pixel art fantasy RPG NPC sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same scale as small RPG hero sprites (characters about 44 pixels tall), crisp pixels, clean dark outline, warm festive colors.
Pure bright magenta background (#FF00FF), no text, no grid lines, no shadows on the ground.
Strict grid: 6 rows × 4 frames, all frames the same size, generous empty magenta space between frames, characters never touch.
Rows 1–3: standing characters facing the viewer, 4-frame idle loop (breathing, small gesture), feet on the same baseline in every frame.
Row 1 — Santa: a jolly old man with a big white beard, a long red fur-trimmed coat with a gold-buckled black belt, a red hat with white fur, a big sack of gifts over one shoulder; idle: waves a hand and laughs, sack bounces.
Row 2 — gift elf: a small cheerful elf with pointy ears in a green and red outfit with a striped scarf, holding a wrapped gift box; idle: hops and raises the gift.
Row 3 — snow maiden: a young woman in a long light-blue fur-trimmed coat embroidered with silver snowflakes, a white fur hat, a long blonde braid, holding a small glowing snowflake; idle: the snowflake sparkles in her palm.
Rows 4–6: gift elf walking, 4-frame walk cycle loop, carrying a gift box.
Row 4 — walking toward the viewer (down). Row 5 — walking away from the viewer (up, back visible). Row 6 — walking to the RIGHT (side view).
```

### НГ-4 — праздничные монстры

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette. Mischievous winter-holiday monsters, a bit funny but still enemies.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Gift Thief Goblin: small green goblin in a stolen red hat, running with a big bulging sack of gifts on his back; frames 5–7 = throws a stolen gift box.
Row 2 — Evil Snowman: snowman with an angry coal face, twig arms, a dented bucket hat and a crooked carrot nose, sliding on snow; attack = throwing a big snowball.
Row 3 — Gingerbread Golem: big walking gingerbread man with white icing patterns, gumdrop buttons and a cracked candy-cane club; attack = club smash with crumbs flying.
Row 4 — Mimic Fir: a decorated fir tree with an angry mouth full of icicle teeth in the trunk, walking on roots, baubles swinging; attack = lunging bite with branches spread.
```

### НГ-5 — олень и полубосс

```
Pixel art fantasy RPG mini-boss sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Bigger and more detailed than regular enemies, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 2 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Ice Reindeer: wild reindeer made of glowing blue ice with frosty antlers, snow trailing from its hooves; attack = charging antler ram.
Row 2 — Ice Golem: huge golem of packed snow and blue ice blocks, red ribbon wrapped around its body like a stolen decoration, coal eyes glowing; attack = both fists smashing down with ice shards.
```

### НГ-6 — Крампус, мировой босс праздника

```
High quality pixel art fantasy RPG boss sprite sheet, Lineage 2 / Diablo style, top-down 3/4 view, large detailed sprite with clean crisp pixels, strong silhouette, rich shading and rim light, no blur.
ONE boss only: Krampus, the winter goat-demon of folklore: huge hunched horned beast with long curved ram horns, dark brown-black shaggy fur dusted with snow, cloven hooves, a long red tongue, glowing orange eyes, rusty chains and small bells around his body, a wicker basket on his back, a bundle of birch switches in one hand; attack = swinging the heavy chain overhead and slamming it down with a burst of snow and sparks.
Pure bright magenta background (#FF00FF) everywhere, no text, no grid lines, no ground shadows.
Strict grid: 2 rows × 4 frames, all frames the same size, the boss fills about 75% of each frame height, generous empty space between frames, nothing crosses into a neighbouring frame.
The boss faces RIGHT in every frame. Row 1: 4-frame walk cycle. Row 2: attack — wind-up, strike, impact (effect kept inside the frame), recover.
Same character, same size and same colors in all 8 frames.
```

### НГ-7 — значки праздника (как предметы в сумке)

Приложите образец: `public/assets/items/mat_chestSet.webp`.
```
Fantasy MMORPG inventory item icons, hand-painted digital art matching the attached reference icon EXACTLY in style, lighting and level of detail (Diablo and Lineage 2 item icons), 3/4 view, strong readable silhouette at 48 px, soft rim light, painterly texture. Winter holiday theme.
Each object is isolated and centered in its own cell, fills about 80% of the cell, does not touch or overlap neighbours. Flat solid pure magenta #FF00FF background everywhere, no shadows on the background, no ground, no text, no letters, no numbers, no frame, no watermark.
One image with exactly 8 icons arranged in a strict grid of 4 columns × 2 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a glowing ice-blue snowflake crystal (holiday currency)
  2) a small wrapped gift box with a red ribbon
  3) a festive treasure chest painted red and gold with fir branches and a bow on the lid
  4) a big ornate chest with a gold Santa-style bow and glowing light from inside (Santa's gift)
  5) a sealed letter in an envelope with a red wax seal and a fir sprig
  6) a shiny glass tree bauble ornament, red with gold pattern
  7) a gingerbread cookie in the shape of a little man
  8) a perfect snowball with sparkles
```
Файлы: `mat_snowflake, mat_nyGift, mat_nyChest, mat_santaChest, mat_nyLetter, mat_nyBauble, mat_gingerbread, mat_snowball`

### НГ-8 — рамка аватара «Новогодняя»

Приложите образец: `public/assets/ui/ava/founder.webp`.
```
Game UI avatar frame, a round portrait frame, matching the attached reference frame EXACTLY in size, shape, thickness and style
(painted fantasy, Diablo / Lineage 2 inspired). The CENTER of the frame is EMPTY (pure magenta) — the hero portrait goes there.
Theme: winter holiday — a ring of dark green fir branches with snow, red and gold baubles, small warm garland lights,
a red ribbon bow at the bottom, a glowing gold star at the top, a few falling snowflakes.
Square image, 1024×1024, the frame centered and filling the square like the reference.
Flat solid pure magenta #FF00FF background and center, no shadow, no text, no watermark.
```

### НГ-9 — питомцы «Снеговичок» и «Оленёнок»

Приложите образец: любой питомец из `public/assets/pets/`.
```
Pixel art fantasy RPG companion pet sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style and scale as the attached reference pet, crisp pixels, clean dark outline, rich colors.
Pure bright magenta background (#FF00FF), no text, no grid lines, no shadows on the ground.
Strict grid: 2 rows × 4 frames, all frames the same size, generous empty magenta space between frames, creatures never touch.
Every creature faces RIGHT. In each row: frames 1–4 = a looping movement cycle, small up-down bob, cute, small (half the height of a hero).
Row 1 — tiny snowman: little round snowman with a red scarf, a mini top hat and twig arms, hopping.
Row 2 — reindeer fawn: small brown reindeer calf with tiny antlers, a red bow and a little golden bell on the neck, trotting.
```

### НГ-10 — баннер праздника

Для окна ивента и канала. Горизонтальный, 1600×600.
```
Painted fantasy MMORPG event banner, Diablo / Lineage 2 inspired art, wide horizontal 1600×600 image.
A snowy fantasy town square at night: a giant decorated fir tree with a glowing gold star in the center, warm garland lights,
Santa with a sack of gifts and two elves on the left, a menacing horned Krampus silhouette with chains in the snowy mist on the right,
fireworks in the dark blue sky, falling snow, warm light from houses.
Leave the upper middle third calm and darker for a title (I will add the text myself). No text, no letters, no logo, no watermark.
```
Файл: `public/assets/ui/ny_banner.webp` — ✅ получено (вариант 2). Стоит вверху окна Санты и в окнах праздничных ивентов.

### НГ-11 — рамка аватара «Кровавая метель» и значок кровавой снежинки

Рамка — за кровавые снежинки (PvP) в «Лавке Крампуса». Приложите образец: `public/assets/ui/ava/founder.webp`.
```
Game UI avatar frame, a round portrait frame, matching the attached reference frame EXACTLY in size, shape, thickness and style
(painted fantasy, Diablo / Lineage 2 inspired). The CENTER of the frame is EMPTY (pure magenta) — the hero portrait goes there.
Theme: dark winter war — a ring of black iron chains and frozen thorny branches covered with frost, blood-red ice crystals,
small crimson snowflakes, two curved dark horns at the top (Krampus), a cracked red gem at the bottom, faint red glow.
Square image, 1024×1024, the frame centered and filling the square like the reference.
Flat solid pure magenta #FF00FF background and center, no shadow, no text, no watermark.
```
Файл рамки: `public/assets/ui/ava/bloodny.webp` — ✅ получено.

Значок (как НГ-7, образец `public/assets/items/mat_chestSet.webp`):
```
Fantasy MMORPG inventory item icon, hand-painted digital art matching the attached reference icon EXACTLY in style, lighting and level of detail, 3/4 view, strong readable silhouette at 48 px.
A sharp crystal snowflake made of blood-red ice with dark veins and a faint crimson glow.
Isolated, centered, fills about 80% of the image. Flat solid pure magenta #FF00FF background, no shadow, no text, no frame, no watermark.
```
Файл: `mat_bloodFlake`.

### НГ-12 — кровавая снежинка (значок валюты), крупно

Главный значок второй валюты праздника. Нужен для окна Санты, наград и сумки. Приложите образец: `public/assets/items/mat_chestSet.webp`.
```
Fantasy MMORPG currency icon, hand-painted digital art matching the attached reference icon EXACTLY in style, lighting and level of detail
(Diablo / Lineage 2 item icon), front view, strong readable silhouette even at 24 px.
A large six-pointed snowflake carved from blood-red ice: sharp crystal branches, dark crimson veins inside, frosty white edges,
a small glowing red core in the center, a faint red mist and two tiny drops of blood falling from the lowest tip.
Isolated, centered, fills about 85% of the image, square 512×512.
Flat solid pure magenta #FF00FF background, no shadow on the background, no text, no frame, no watermark.
```
Файл: `public/assets/items/mat_bloodFlake.webp` (и маленькая копия `public/assets/ui/ic_bloodFlake.webp`) — ✅ получено (вариант 1). Значок `mat_bloodFlake` из НГ-11 больше не нужен.

### НГ-13 — спутник «Крампусёнок»

Только в «Лавке Крампуса». Приложите образец: `public/assets/pets/c_shadow.png`.
```
Pixel art fantasy RPG companion pet sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style, size and frame layout as the attached reference pet, crisp pixels, clean dark outline, rich colors.
Pure bright magenta background (#FF00FF), no text, no grid lines, no shadows on the ground.
Same grid as the reference, every frame the same size, generous empty magenta space between frames, the creature never touches the frame edges.
The creature faces RIGHT. A looping hovering / walking cycle with a small up-down bob.
A tiny cute Krampus imp: dark brown fur, two curved black horns, a long red tongue, glowing red eyes, a little rusty chain around the waist
with a tiny golden bell, a small birch switch in one hand, a pinch of red snow sparkles around it. Cute but mischievous, half the height of a hero.
```
Файл: `public/assets/pets/c_krampling.png` — ✅ получено.

### НГ-14 — новогодние стикеры для чата (3 шт.)

Только в «Лавке Крампуса». Приложите образец: `public/assets/ui/stickers/gg.webp`.
```
Chat sticker set, hand-painted cartoon fantasy style matching the attached reference sticker EXACTLY (same outline thickness, colors, shading and proportions).
One image with exactly 3 stickers in one row, all cells equal size, generous empty space between them, each sticker centered in its cell with a thick white outline around the character.
Flat solid pure magenta #FF00FF background, no text, no letters, no frame, no watermark.
  1) Krampus laughing evilly, horns, long tongue, shaking a chain with gift boxes
  2) Santa winking and giving a thumbs up, with a sack of gifts on his shoulder
  3) a snowman with a red scarf throwing a snowball, happy face
```
Файлы: `public/assets/ui/stickers/ny_krampus.webp, ny_santa.webp, ny_snowman.webp` — ✅ получено.

Сияние «Кровавая вьюга» и титул «Гроза Крампуса» рисовать не нужно: сияние — это цвет вокруг героя, титул — текст.

### НГ-15 — новогодний фон загрузки игры

Зимняя версия нынешней заставки. Приложите образец: `public/assets/ui/loading.webp` — та же композиция и стиль.
```
Vertical mobile game loading screen, painted fantasy MMORPG key art, Diablo / Lineage 2 inspired, highly detailed, cinematic lighting,
same composition and art style as the attached reference image, but in a festive WINTER NIGHT version.
Portrait 9:16, 1440×2560.
Top: the floating sky citadel with golden spires, now covered with snow, garlands of warm lights on the towers, a glowing star above the highest spire.
Middle: the dark purple abyss city with the same portal, light snow falling, frozen waterfalls, faint red glow of Krampus' eyes in the mist (small, not scary).
Lower middle: the green valley city is now a snowy valley: snow on the roofs, a giant decorated fir tree with a golden star in the town square,
warm windows, fireworks in the night sky, frozen river with lanterns.
Foreground: the same three heroes on a snowy rocky ledge seen from behind (warrior with red cloak, mage with a staff, archer),
snow on their shoulders, the mage's staff glowing ice-blue, a small gift sack next to them.
The BOTTOM 20% of the image is dark, calm and simple (deep snowy shadow) — a loading bar and text go there.
Colors: deep night blue and purple, warm gold lights, white snow, a few red accents. Falling snowflakes everywhere.
No text, no letters, no logo, no UI, no watermark.
```
Файл: `public/assets/ui/loading_ny.webp` (720×1280 или больше, вертикальный) — ✅ получено.

### НГ-16 — новогодний фон загрузки мира

Зимняя версия экрана перехода между мирами. Приложите образец: `public/assets/ui/loading_world.webp`.
```
Vertical mobile game loading screen, painted fantasy MMORPG art, Diablo / Lineage 2 inspired, highly detailed, cinematic lighting,
same composition and art style as the attached reference image, but in a festive WINTER NIGHT version.
Portrait 9:16, 1440×2560.
An ancient stone arch portal standing on floating rocks: the arch is covered with snow and icicles, wrapped with fir branches,
red ribbons and small glowing garland lights; a golden star ornament at the top of the arch.
Inside the portal a swirling vortex of ice-blue, white and gold light with snowflakes flying out of it, a faint green aurora.
A lone hero with a red cloak walks toward the portal along a snowy stone path, footprints in the snow.
Background: night sky with northern lights, floating islands with snowy castles, falling snow, a few distant fireworks.
The BOTTOM 35% of the image is dark, calm and simple (dark snowy mist) — the world name, a tip and a loading bar go there.
No text, no letters, no logo, no UI, no watermark.
```
Файл: `public/assets/ui/loading_world_ny.webp` (941×1672 или больше, вертикальный) — ✅ получено.

Обе заставки включаются сами, пока идёт «Новый год», и выключаются после него. Заставка загрузки игры появится со второго входа после начала праздника (при первом входе игра ещё не знает, что праздник идёт).
