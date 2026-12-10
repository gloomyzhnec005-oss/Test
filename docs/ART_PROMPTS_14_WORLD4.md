# Промты: IV мир — снежный (СН-1 … СН-40)

Рабочие названия (можно менять, на картинки они не влияют):
- **Город:** Нордхальм, «Город вечной зимы». Тема `snow`.
- **Палитра:** снег, лёд, тёмная хвоя, тёмное дерево, железо, голубое свечение рун, тёплые огни очагов.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («СН-7»).
- Если генератор нарисовал другое число кадров или предметов, напишите, что где. Я вырежу сам.
- Где сказано «приложите образец», приложите указанный файл из игры. Тогда размер и стиль совпадут с остальными мирами.

**Фон:** почти всё рисуется на **пурпурном** фоне (#FF00FF). Снег и лёд на нём вырезаются чище, чем на зелёном.

---

## Что нужно и в каком порядке

| Очередь | Коды | Что | Картинок |
|---|---|---|---|
| 1 — без этого мир не открыть | СН-1…СН-4 | Город: тайлы, объекты, здания, порталы | 4 |
| 1 | СН-5…СН-10 | Обычные монстры (20) и полубоссы (4) | 6 |
| 1 | СН-11…СН-16 | Боссы 6 данжей | 6 |
| 1 | СН-17 | Тайлы данжей | 1 |
| 2 — нужно к открытию | СН-18, СН-19 | Мировые боссы | 2 |
| 2 | СН-20 | Арена мирового босса | 1 |
| 2 | СН-21 | Врата опасного данжа | 1 |
| 2 | СН-22 | NPC города | 1 |
| 2 | СН-23 | Материалы ковки IV мира | 1 |
| 3 — красота, можно после | СН-24…СН-31 | Текстуры земли | 8 |
| 3 | СН-32, СН-33 | Украшения города, пятна на полу данжей | 2 |
| 3 | СН-34 | Двери комнат в данжах | 1 |
| 3 | СН-35 | Двор замка | 1 |
| 3 | СН-36…СН-38 | Фоны лобби | 3 |
| 3 | СН-39 | Портреты поручителей | 1 |
| 3 | СН-40 | Музыка города (не картинка) | 1 |

Итого: 39 картинок и 1 трек. Подписи в игре (название города, данжей, монстров, комплектов IV мира) я сделаю сам, рисовать их не нужно.

**Данжи мира (для понимания, кто где живёт):**

| № | Данж | Обычные монстры | Полубоссы | Босс |
|---|---|---|---|---|
| 1 | Заметённый тракт | снежный волк, мародёр пурги, лучник пурги, йети | боевой мамонт | Вожак йети |
| 2 | Ледяные пещеры | ледяной паук, ледяной элементаль, морозный тролль, ледяной нетопырь | ведьма метели | Хрустальная матка |
| 3 | Курганы зимних королей | курганный мертвец, курганный лучник, ледяной призрак, жрец зимы | замёрзший чемпион | Зимний король |
| 4 | Белая чаща | саблезуб, морозный древень, друид инея, охотник-снежник | боевой мамонт | Древень инея |
| 5 | Цитадель великанов | инеистый великан, ледяной рыцарь, кузнец рун | замёрзший чемпион | Ярл великанов |
| 6 | Логово ледяного змея | культист змея и старые ледяные монстры игры | ледяной дракончик | Ледяной змей |
| ☠️ | Опасный данж «Кровавая пурга» | все монстры мира | все полубоссы | три последних босса |
| 🌍 | Мировые боссы | | | Владычица вечной зимы, Колосс бурана |

---

## 1. Город

### СН-1 — тайлы земли (12 квадратов)

```
Pixel art top-down fantasy RPG town tileset, Lineage 2 / Diablo pixel art style, same pixel style as the monsters, seen from above.
Theme: a northern town of eternal winter — deep snow, blue ice, dark pine needles, dark timber and grey stone.
One image, strict grid of 4 columns × 3 rows of equal SQUARE tiles, a thin magenta gap between tiles, no text, no grid lines, no characters.
Every tile must be SEAMLESS and tileable on all four sides, flat texture only, no objects on top.
Pure bright magenta background (#FF00FF) in the gaps.
Row 1: 1) fresh smooth snow; 2) snow with small footprints and tiny pebbles; 3) snow with small frozen blue flowers; 4) snow with patches of dark frozen moss.
Row 2: 5) frozen lake ice, blue with white cracks; 6) town road — packed snow over dark grey cobblestones; 7) frozen brown dirt with a thin frost; 8) town square — large grey stone slabs dusted with snow.
Row 3: 9) grey rock cliff covered in snow and icicles; 10) old ruined stone wall seen from above, snowy; 11) dungeon floor — dark blue ice-covered stone slabs; 12) dungeon wall — thick blue glacier ice wall seen from above.
```

### СН-2 — объекты города (12 штук)

Приложите образец: `public/assets/world/sky/objects/tree.png`.
```
Pixel art fantasy RPG town objects sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style and scale as the attached reference.
Theme: a northern town of eternal winter — snow, ice, dark pines, dark timber, warm fire lights.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 3 rows × 4 objects, all cells the same size, generous empty magenta space between objects, objects never touch.
Row 1: 1) a tall dark-green pine tree heavy with snow; 2) a magical silver-white pine with glowing blue needles; 3) a low snowy juniper bush; 4) a cluster of glowing blue ice crystals.
Row 2: 5) a big snow-capped grey boulder; 6) a stone statue of a frost dragon sitting upright, icicles hanging from its wings; 7) a wrought-iron street lantern with a warm orange flame and a snow cap; 8) a wooden sled loaded with firewood.
Row 3: 9) a tall carved wooden totem pole with a bear head and runes, snow on top; 10) a frozen stone fountain with an ice sculpture of a leaping fish; 11) a stack of chopped logs under a tiny wooden roof; 12) a tall standing rune stone with glowing blue runes.
```

### СН-3 — здания города (12 штук)

Приложите образец: `public/assets/world/sky/buildings/smith.png` (размер и угол).
Порядок важен: по нему я пойму, где какое здание.
```
Pixel art fantasy RPG town buildings sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style, angle and scale as the attached reference building.
Theme: a northern town of eternal winter — dark timber longhouses and grey stone, steep roofs covered in thick snow, icicles, carved dragon heads on the roof ends, warm orange light in the windows, blue banners with a white snowflake emblem.
Pure bright magenta background (#FF00FF), no text, no letters on signs, no grid lines, no ground shadows.
Strict grid: 3 rows × 4 buildings, all cells the same size, generous empty magenta space between buildings, buildings never touch.
Each building has a clear sign that shows what it is (a picture, not words).
Row 1: 1) warehouse — a big timber storehouse with wide doors and crates and barrels outside; 2) equipment shop — a stone shop with a shield and crossed swords sign; 3) alchemist — a small tower with a frosted glass dome, blue potion bottles in the windows; 4) blacksmith — an open forge with a glowing furnace, anvil and chimney smoke.
Row 2: 5) auction house — a grand stone hall with columns and a golden gavel sign; 6) market — a row of covered wooden stalls with fur, fish and goods; 7) rune master — a small dark stone hut with glowing blue runes carved on the walls; 8) trainer's hall — a longhouse with training dummies and weapon racks outside.
Row 3: 9) summoning shrine — a stone circle shrine with a glowing magic portal and floating crystals; 10) event hall — a festive longhouse with banners, garlands and lanterns; 11) arena — a round wooden-and-stone fighting ring with spiked fence; 12) survival trial gate — a heavy stone gate into a snowy cave with torches and skulls.
```

### СН-4 — порталы и знаки (6 штук)

Приложите образец: `public/assets/world/sky/portals/arch.png`.
```
Pixel art fantasy RPG portals sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style and scale as the attached reference.
Theme: a northern town of eternal winter — grey stone, blue ice, glowing blue runes.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 2 rows × 3 objects, all cells the same size, generous empty magenta space between objects, objects never touch.
Row 1: 1) a big round teleport platform of grey stone with a glowing blue rune circle and four small ice pillars; 2) a stone dungeon arch with icicles and blue runes, the opening EMPTY (magenta); 3) a large ominous boss gate carved from black ice with a horned frost skull on top, the opening EMPTY (magenta).
Row 2: 4) a small glowing blue exit portal circle on the floor; 5) a wooden signpost with snow on the arrows (no letters); 6) a small iron-bound treasure chest covered in frost.
```

---

## 2. Монстры

Для всех монстров общий формат: 4 ряда × 7 кадров, монстр **смотрит вправо**; кадры 1–4 — ходьба, кадры 5–7 — удар.
Каждый блок ниже копируйте целиком.

### СН-5 — Заметённый тракт

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Snow Wolf: big white-grey wolf with frost on its fur, icy blue eyes, breath steam; attack = lunging bite.
Row 2 — Blizzard Marauder: northern raider in thick furs and a horned iron helmet, frost-covered axe and round painted shield; attack = axe chop.
Row 3 — Blizzard Archer: hooded raider in white fur camouflage with a recurve bow; attack = drawing and shooting an arrow with an icy trail.
Row 4 — Yeti: hulking white-furred ape-like beast with blue-grey face and long arms; attack = double-fist ground pound.
```

### СН-6 — Ледяные пещеры

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Ice Spider: large spider with a translucent blue crystal body and sharp ice legs; attack = lunging bite with frost sparkles.
Row 2 — Ice Elemental: floating humanoid made of jagged blue ice shards with a glowing white core; attack = throwing an ice shard.
Row 3 — Frost Troll: tall blue-skinned troll with frost in its beard, bone necklace and a huge ice club; attack = club overhead smash.
Row 4 — Frost Bat: giant pale-blue cave bat with icy wing membranes; attack = diving claw strike.
```

### СН-7 — Курганы зимних королей

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Barrow Warrior: frozen undead northern warrior with grey-blue skin, rusted chainmail, glowing blue eyes, old sword and shield; attack = sword slash.
Row 2 — Barrow Archer: frozen undead archer with a tattered fur cloak and an old longbow; attack = shooting a glowing blue arrow.
Row 3 — Ice Wraith: floating ghost of pale blue mist with a hooded skull face and long icy claws, no legs; attack = claw swipe with cold mist.
Row 4 — Winter Priest: undead priest in frost-covered dark robes, antler crown, staff with a frozen skull; attack = raising the staff with a blue frost spark.
```

### СН-8 — Белая чаща

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Sabertooth: large white-and-grey striped prehistoric cat with long saber fangs; attack = pouncing bite.
Row 2 — Frost Treant: walking tree spirit with white bark, frozen branches and icicle fingers, glowing blue eyes; attack = branch arm slam.
Row 3 — Frost Druid: old druid in white fur and deer antlers, staff wrapped in frozen vines; attack = casting a swirling snow spell.
Row 4 — Snow Hunter: tall hooded hunter in white furs with a bone mask and a long spear; attack = spear thrust.
```

### СН-9 — Цитадель великанов и логово змея

```
Pixel art fantasy RPG monster sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Regular enemies: medium size, simpler than bosses, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — Rime Giant: big pale-blue giant (larger than the others in this sheet) in fur and iron bracers, frost-white beard, huge stone maul; attack = maul swing.
Row 2 — Ice Knight: knight in blue ice-crystal plate armor with a frozen visor, long ice sword; attack = heavy sword thrust.
Row 3 — Rune Smith: stocky giant-blooded smith with a leather apron, glowing blue rune hammer and a small anvil on the back; attack = hammer strike with blue sparks.
Row 4 — Wyrm Cultist: hooded cultist in dark blue robes with a scaled ice-dragon mask, curved frost dagger; attack = dagger stab with icy trail.
```

### СН-10 — полубоссы

```
Pixel art fantasy RPG mini-boss sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same style as the heroes. Mini-bosses: bigger and more detailed than regular enemies, strong readable silhouette.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 4 rows × 7 frames, all frames the same size, generous empty magenta space between frames, monsters never touch each other.
Every monster faces RIGHT. In each row: frames 1–4 = walk cycle, frames 5–7 = attack (wind-up, strike, recover).
Row 1 — War Mammoth: woolly mammoth with huge curved tusks, iron tusk caps and a small war saddle; attack = tusk charge.
Row 2 — Blizzard Witch: tall pale witch in a flowing white-and-blue gown, long silver hair whipped by wind, crown of icicles; attack = summoning a swirling blizzard between her hands.
Row 3 — Frozen Champion: huge undead champion encased in cracked blue ice, two-handed greatsword, tattered royal cloak; attack = overhead greatsword cleave.
Row 4 — Frost Drake: young ice dragon with white-blue scales, small wings and frost breath; attack = cone of frost breath (kept inside the frame).
```

---

## 3. Боссы данжей (один босс на картинку)

Общий текст одинаковый, меняется только строка `ONE boss only: …`.
```
High quality pixel art fantasy RPG boss sprite sheet, Lineage 2 / Diablo style, top-down 3/4 view, large detailed sprite with clean crisp pixels, strong silhouette, rich shading and rim light, no blur.
ONE boss only: [СТРОКА БОССА]
Pure bright magenta background (#FF00FF) everywhere, no text, no grid lines, no ground shadows.
Strict grid: 2 rows × 4 frames, all frames the same size, the boss fills about 75% of each frame height, generous empty space between frames, nothing crosses into a neighbouring frame.
The boss faces RIGHT in every frame. Row 1: 4-frame walk cycle. Row 2: attack — wind-up, strike, impact (effect kept inside the frame), recover.
Same character, same size and same colors in all 8 frames.
```

| Код | Босс | Строка босса |
|---|---|---|
| СН-11 | Вожак йети | `Yeti Chieftain: enormous white-furred yeti with grey scars, a crown of bones and icicles, a giant frozen log club; attack = club ground smash with flying snow.` |
| СН-12 | Хрустальная матка | `Crystal Broodmother: gigantic spider made of glowing blue crystal and ice, egg sacs of frost on her back, huge crystal fangs; attack = rearing up and stabbing down with front legs.` |
| СН-13 | Зимний король | `Winter King: tall undead king in frost-covered black armor and a jagged ice crown, long tattered blue cloak, glowing white eyes, a huge rune greatsword; attack = sword sweep leaving a trail of ice.` |
| СН-14 | Древень инея | `Rime Ancient: colossal walking tree of white bark and blue ice, roots like legs, branches full of icicles and snow, a glowing blue heart in the trunk; attack = both branch arms crashing down.` |
| СН-15 | Ярл великанов | `Giant Jarl: massive frost giant king with a braided white beard, iron crown, bear-fur cloak and a huge double-headed axe glowing with blue runes; attack = axe overhead chop.` |
| СН-16 | Ледяной змей | `Ice Wyrm: huge serpentine ice dragon with long body, white-blue crystal scales, frozen spikes along the spine, tattered wings; attack = rearing up and breathing a short burst of frost (kept inside the frame).` |

---

## 4. Мировые боссы и арена

### СН-17 — тайлы данжей

```
Pixel art top-down fantasy RPG dungeon tileset, Lineage 2 / Diablo pixel art style, same pixel style as the monsters, seen from above.
One image, strict 4×4 grid of equal SQUARE tiles touching each other, no gaps, no text, no grid lines, no characters.
Every floor tile must be SEAMLESS and tileable on all four sides.
Theme: frozen dungeons — dark blue stone, thick glacier ice, frost, old Nordic carvings.
Row 1 — four floor variants: plain dark stone slabs with frost; slabs with patches of blue ice; cracked frozen slabs; slabs with snow drifts and small bones.
Row 2 — four wall tiles: wall top seen from above; ice wall front face; wall front face with a blue-flame brazier; wall front face with hanging icicles and carved runes.
Row 3 — floor with a frozen drain grate; floor with a frozen blood stain; floor with a glowing blue rune circle; stairs going down into icy darkness.
Row 4 — closed iron door covered in frost; open door; ice-bar gate; collapsed ice and rock rubble.
```

Мировые боссы — тот же общий текст, что у боссов данжей (раздел 3), но в начале добавьте `HUGE world boss, twice the size of a normal boss.`

| Код | Босс | Строка босса |
|---|---|---|
| СН-18 | Владычица вечной зимы | `Queen of Eternal Winter: towering ice sorceress floating above the ground, flowing gown that turns into a blizzard, crown of huge ice spikes, two orbiting ice shards, cold glowing eyes; attack = raising both hands and unleashing a swirling storm of ice.` |
| СН-19 | Колосс бурана | `Blizzard Colossus: gigantic golem made of packed snow, glacier ice and grey boulders, a raging snowstorm swirling around its head and shoulders, glowing blue cracks; attack = both fists slamming the ground with an ice shockwave.` |

### СН-20 — арена мирового босса

Приложите образец: `public/assets/world/arena/sky.webp`.
```
Fantasy MMORPG world boss arena floor, painterly digital art in Diablo / Lineage 2 style, seen straight from above (top-down), square 1:1, matching the attached reference in angle, framing and size of the round arena.
A large round arena of frozen grey stone on a glacier: a glowing blue rune circle in the center, cracks filled with blue ice, broken Nordic rune pillars and ice spikes around the edge, deep snow and blizzard haze in the corners.
Empty — no characters, no monsters, no text, no UI.
```

### СН-21 — врата опасного данжа

Приложите образцы: `public/assets/world/sky/portals/arch.png` и `public/assets/world/sky/portals/pk.png`.
```
Pixel art game asset, a single dungeon portal gate, front view (slightly from above, 3/4 top-down like the attached references),
same pixel-art style, palette, outline thickness and scale as the attached reference portal (Diablo / Lineage 2 inspired, dark outlines).
The gate marks a DANGEROUS PvP dungeon: menacing and blood-red. The inner opening of the arch is EMPTY (fully transparent / magenta),
no swirl, no glow inside the opening — the game fills it with color itself.
Glowing crimson runes on the stones, small crimson flames, the whole gate standing on a cracked stone base.
Size: about 1.5× the attached normal arch (it is a special gate), the gate centered, wide margin around it.
Theme: frozen north. The arch is built from black ice and frozen bones, a huge horned frost-giant skull on top, red blood frozen in the ice, crimson runes glowing through frost.
Flat solid pure magenta #FF00FF background, no shadow on the background, no text, no watermark.
```

---

## 5. Город: NPC и ресурсы

### СН-22 — NPC города

Капитан стражи Хальвар · травница Сигне · следопыт Эйнар · стражник Нордхальма.
Формат как у других городов: 6 рядов × 4 кадра. Ряды 1–3 стоят, ряды 4–6 — стражник идёт.
```
Pixel art fantasy RPG NPC sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same scale as small RPG hero sprites (characters about 44 pixels tall), crisp pixels, clean dark outline, cold northern colors with warm fur and fire accents.
Pure bright magenta background (#FF00FF), no text, no grid lines, no shadows on the ground.
Strict grid: 6 rows × 4 frames, all frames the same size, generous empty magenta space between frames, characters never touch.
Rows 1–3: standing characters facing the viewer, 4-frame idle loop (breathing, small gesture), feet on the same baseline in every frame.
Row 1 — guard captain Halvar: broad-shouldered northern warrior with a long braided red beard, iron scale armor with a blue snowflake tabard, bear-fur cloak, big round shield on his back, hand on an axe; idle: strokes the beard, breath steam.
Row 2 — herbalist Signe: young woman with long white-blonde braids, blue wool dress with fur trim and an embroidered apron, basket of frost herbs and pine sprigs; idle: blows on her cold hands, holds up a glowing blue herb.
Row 3 — tracker Einar: lean hooded hunter in white wolf-pelt hood and leather armor, snowshoes on his back, bow and quiver; idle: shades his eyes looking into the distance.
Rows 4–6: town guard walking, 4-frame walk cycle loop: northern soldier in a conical iron helmet with a nose guard, chainmail over thick fur, blue snowflake tabard, round blue-and-white shield, spear held upright.
Row 4 — guard walking toward the viewer (down). Row 5 — guard walking away from the viewer (up, back visible). Row 6 — guard walking to the RIGHT (side view).
```

### СН-23 — материалы ковки IV мира

Приложите образец: `public/assets/items/mat_ore3.webp`.
```
Fantasy MMORPG inventory item icons, hand-painted digital art in the style of Diablo and Lineage 2 item icons, matching the attached reference icon in style, lighting and level of detail, 3/4 view, strong readable silhouette at 48 px, soft rim light. Each object is isolated and centered in its own cell, fills about 80% of the cell, does not touch or overlap neighbours. Flat solid pure magenta #FF00FF background everywhere, no shadows on the background, no text, no letters, no frame, no watermark.
One image with exactly 3 icons in one row, all cells equal size, generous empty space between icons. Left to right:
  1) an ingot of frost steel: pale blue metal ingot with frost crystals on its edges;
  2) blizzard essence: a small glass orb with a swirling miniature snowstorm inside, glowing white-blue;
  3) a frozen giant's heart: a large blue ice gem shaped like a heart with a dark core and cold glow.
```

---

## 6. Красота (можно после открытия мира)

### СН-24 … СН-31 — текстуры земли (одна текстура на картинку)

Приложите образец: `public/assets/world/sky/ground/grass.png`.
```
Seamless tileable top-down ground texture for a pixel art fantasy RPG, Lineage 2 / Diablo style, same pixel style and scale of details as the attached reference.
Square image, the texture fills the whole image edge to edge and tiles seamlessly on all four sides, no objects, no characters, no text, no border, no vignette.
Texture: [СТРОКА]
```

| Код | Файл | Строка |
|---|---|---|
| СН-24 | grass | `fresh soft snow with subtle drifts and tiny sparkles` |
| СН-25 | path | `packed snowy road over dark grey cobblestones, sled tracks` |
| СН-26 | plaza | `large grey stone town square slabs dusted with snow, frost in the joints` |
| СН-27 | water | `frozen lake — blue ice with white cracks and trapped air bubbles` |
| СН-28 | floor | `dungeon floor — dark blue stone slabs with frost` |
| СН-29 | floor2 | `dungeon floor — dark stone slabs half covered with thick blue ice` |
| СН-30 | dwall | `dungeon wall seen from above — thick glacier ice with dark rock inside` |
| СН-31 | flowers | `snow with small frozen blue flowers and dark pine needles` |

### СН-32 — украшения города (16 штук)

Приложите образец: `public/assets/world/sky/deco/chapel.png`.
```
Pixel art fantasy RPG town decorations sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style and scale as the attached reference.
Theme: a northern town of eternal winter — snow, ice, dark timber, grey stone, warm fire lights.
Pure bright magenta background (#FF00FF), no text, no letters, no grid lines, no ground shadows.
Strict grid: 4 rows × 4 objects, all cells the same size, generous empty magenta space between objects, objects never touch.
Row 1: 1) a small timber chapel with a snowy roof and a glowing round window; 2) a stone statue of a bearded warrior with an axe; 3) a frozen fountain with ice sculptures; 4) a stone ice-dragon statue on a pedestal.
Row 2: 5) a treasure chest half buried in snow; 6) a tall blue banner with a white snowflake on a pole; 7) a market stall with furs and fish; 8) a wooden signpost with snow (no letters).
Row 3: 9) a stone shrine with a blue flame bowl; 10) a large bonfire in a stone ring with logs around it; 11) ruins of an old stone tower half buried in snow; 12) a tall spire of blue ice crystals.
Row 4: 13) a giant mammoth skeleton arch made of two tusks; 14) a wooden bench with snow; 15) a carved rune obelisk; 16) a wooden cart with barrels on sled runners.
```

### СН-33 — пятна на полу данжей (4 штуки)

Приложите образец: `public/assets/world/sky/dungeon/rune.png`.
```
Pixel art top-down floor decals for a fantasy RPG dungeon, Lineage 2 / Diablo style, same pixel style and size as the attached reference, seen straight from above, soft fading edges.
Pure bright magenta background (#FF00FF), no text, no grid lines.
Strict grid: 1 row × 4 decals, all cells the same size, generous empty space between them.
1) a scatter of frozen bones and a skull in frost; 2) a round iron drain grate covered in ice; 3) a frozen dark-red blood stain under thin ice; 4) a glowing blue rune circle etched into frost.
```

### СН-34 — двери комнат в данжах (8 кадров)

Приложите образцы: `public/assets/world/gates/sky_closed.webp` и `sky_side_closed.webp`.
```
Pixel art dungeon door sprites for a top-down fantasy RPG, Lineage 2 / Diablo style, matching the attached reference doors EXACTLY in size, angle, framing and pixel style.
Theme: frozen dungeon — dark iron bound with frost, blue ice, glowing blue runes.
Pure bright magenta background (#FF00FF), no text, no grid lines.
Strict grid: 2 rows × 4 frames, all cells the same size, generous empty space between frames.
Row 1 — door in a wall seen from the front: 1) closed; 2) half open; 3) fully open; 4) sealed — closed with a glowing blue magic seal and chains of ice.
Row 2 — the same door in a side wall (seen from the side): 5) closed; 6) half open; 7) fully open; 8) sealed.
```

### СН-35 — двор замка

Приложите образцы: `public/assets/world/castle/sky.webp` и `public/assets/world/arena/sky.webp`.
Это промт ЗМ-3 из `docs/ART_PROMPTS_13.md`, с другой строкой мира. Разметку стен и колонн менять нельзя: от неё зависит, где можно ходить.
```
Top-down 2D game map background, a castle courtyard for a clan siege battle, painted pixel-art style matching the attached
reference images EXACTLY in layout of walls, gate and pillars (same top-down angle, same lighting and level of detail, Diablo / Lineage 2 inspired).
Portrait image, aspect ratio exactly 36:44 (for example 1440×1760). Layout, measured from the top of the image:
- the whole image is framed by a thick castle wall on all four sides (about 2.5% of the width/height);
- top 0–36%: the inner castle yard, paved with large stone slabs; at the top center (about 12% from the top) a round raised
  stone dais for a big magic crystal (leave the dais EMPTY — the crystal is drawn separately);
- at 36–39% from the top: a horizontal inner fortress wall across the whole width, with ONE open gateway in the exact center
  (the opening is about 17% of the image width), broken wooden gate doors pushed aside;
- 39–70%: the outer yard, stone slabs with cracks, a few barricades;
- bottom 70–100%: the attackers' camp on dirt ground: tents, siege ladders, campfires along the sides (keep the center free);
- square stone pillars (each about 5% of the width) at: (25%, 19%), (78%, 19%), (30%, 55%), (72%, 55%), (49%, 62%), (18%, 78%), (83%, 78%).
Theme: frozen northern fortress — grey stone walls covered in snow and icicles, frozen slabs, blue banners with a white snowflake, fur tents in the camp.
No characters, no text, no UI, no watermark.
```

### СН-36 … СН-38 — фоны лобби (вертикаль 9:16)

Приложите образец: `public/assets/lobby/sky_1.jpg`.
```
Fantasy MMORPG lobby background, painterly digital art in Diablo / Lineage 2 style, vertical 9:16 (for example 1080×1920), matching the attached reference in style, lighting and mood.
The lower third is calmer and darker (game buttons will be placed there). No characters in the foreground, no text, no logo, no UI.
Scene: [СТРОКА]
```

| Код | Строка |
|---|---|
| СН-36 | `the northern town of eternal winter at night: snowy timber longhouses with warm lit windows, a great hall with dragon-head roof carvings, aurora borealis in the sky, gentle snowfall` |
| СН-37 | `a frozen mountain pass with a huge glacier and an ancient stone gate carved into the ice, blue runes glowing, blizzard in the distance` |
| СН-38 | `the lair of the ice wyrm: an enormous ice cavern with frozen waterfalls, a coiled sleeping ice dragon in the far distance, cold blue light` |

### СН-39 — портреты поручителей

```
Fantasy RPG character portrait sheet, painterly digital art in Lineage 2 / Diablo style, rich detail, dramatic soft lighting.
Strict 1×3 row of three square bust portraits (head and shoulders, facing slightly toward the viewer), thin dark gap between cells, each portrait on its own dark snowy atmospheric background. No text, no frames, no UI.
1) guard captain Halvar — broad northern warrior with a long braided red beard, iron scale armor, bear-fur cloak, blue snowflake tabard;
2) herbalist Signe — young woman with white-blonde braids, blue wool dress with fur trim, holding a glowing blue frost herb;
3) tracker Einar — lean hunter in a white wolf-pelt hood, leather armor, bow on his back, frost on his eyebrows.
```

### СН-40 — музыка города (Suno или аналог, не картинка)

Образец по длине и громкости: `public/assets/music/aelion.mp3`.
```
Instrumental fantasy MMORPG town theme, loopable, 2–3 minutes, calm and majestic.
Northern winter mood: soft strings, low male choir humming, nyckelharpa or hurdy-gurdy melody, frame drum, gentle bells like falling snow, warm hearth feeling.
No vocals with words, no sudden loud drums, smooth ending that loops back into the start.
```
