# Промты: что осталось для IV мира и звук игры

IV мир уже в игре. Ниже — всё, чего в нём ещё нет: 3 картинки, музыка и звуки.
Одна картинка — один промт, PNG без сжатия, от 1200 px по ширине. В сообщении укажите код («СН-35»).
Где сказано «приложите образец», приложите этот файл из игры: так размер и стиль совпадут с другими мирами.

| Код | Что | Зачем |
|---|---|---|
| СН-32 | Украшения города (16 штук) | Сейчас Нордхальм украшен только деревьями и объектами, на площади и в кварталах пусто |
| СН-35 | Двор замка | Без него у IV мира нет замка для осады |
| СН-41 | Кристалл замка (4 кадра) | Нужен вместе с СН-35 |
| ЗВ-1…ЗВ-8 | Музыка | Данжи, опасные данжи, бои, таверна, башня — сейчас там тишина или чужой трек |
| ЗВ-9 | Короткие звуки (8 штук) | Сейчас игра синтезирует их сама — звучат как «бипы» |

---

## СН-32 — украшения города (16 штук)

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

## СН-35 — двор замка

Приложите образцы: `public/assets/world/castle/sky.webp` и `public/assets/world/arena/sky.webp`.
Разметку стен и колонн менять нельзя: от неё зависит, где можно ходить.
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

## СН-41 — кристалл замка (4 кадра)

Приложите образец: `public/assets/mobs/castleCrystal3.png`.
```
Pixel art game sprite sheet, a huge magic castle crystal on a carved stone pedestal, 3/4 top-down view,
same pixel-art style, palette, size and outline thickness as the attached reference sprite (Diablo / Lineage 2 inspired, dark outlines).
The crystal is tall and faceted, floating slightly above the pedestal, glowing from inside, small runes orbiting it.
Layout: ONE row of 4 frames, perfectly even grid, same size and position in every frame —
an idle loop: the crystal slowly pulses (glow brighter → dimmer), the runes rotate a little each frame.
Large empty space around the crystal in every frame, nothing touches the cell border.
Flat solid pure magenta #FF00FF background, no shadow on the background, no text, no watermark.
Ice-blue crystal with white frost inside, grey stone pedestal covered in snow and icicles, glowing blue runes.
```

---

## Музыка (Suno или аналог)

Образец по длине и громкости: `public/assets/music/aelion.mp3`. Каждый трек: инструментал без слов, 2–3 минуты,
конец плавно переходит в начало (трек играет по кругу), без резких громких ударов.

Общее начало каждого промта:
```
Instrumental fantasy MMORPG soundtrack, loopable, 2–3 minutes, no vocals with words, smooth ending that loops back into the start.
```
Дальше — строка трека:

| Код | Где играет | Строка |
|---|---|---|
| ЗВ-1 | Данжи Эльдмира | `Mysterious forest dungeon: low strings, soft hand drums, wooden flute, distant echoes, tension without fear.` |
| ЗВ-2 | Данжи Морграта | `Dark abyss dungeon: deep drones, slow heavy percussion, eerie choir pads, crackling fire ambience.` |
| ЗВ-3 | Данжи Аэлиона | `Ancient sky ruins dungeon: airy choir, harp arpeggios, slow strings, wind ambience, mystical and cold.` |
| ЗВ-4 | Данжи Нордхальма | `Frozen caves dungeon: low cello, icy bells, throat-singing drone, howling wind, slow frame drum.` |
| ЗВ-5 | Опасные данжи (PvP) | `Dangerous battlefield: tense ostinato strings, war drums building slowly, dark brass hits, a feeling of being hunted.` |
| ЗВ-6 | PvP-арена, Королевская битва, осада замков | `Epic arena battle: driving taiko drums, heroic brass, fast strings, energetic but not chaotic.` |
| ЗВ-7 | Таверна | `Cozy medieval tavern: lute, fiddle, tin whistle, hand claps, cheerful folk dance.` |
| ЗВ-8 | Бесконечная башня и Данж выживания | `Endless trial: steady pulsing rhythm, rising strings, choir swells, determination and pressure.` |

Самое нужное — ЗВ-4…ЗВ-8. ЗВ-1…ЗВ-3 нужны, чтобы музыка играла и в данжах I–III мира; пока их нет, там тишина.

## ЗВ-9 — короткие звуки (8 штук)

Каждый звук — отдельный файл MP3 или WAV, 0,3–1,5 с, тишина в начале не больше 0,02 с, без эха в конце.
Подойдут сайты звуков (freesound, zapsplat) или генератор (ElevenLabs Sound Effects). Для генератора:
```
Short fantasy game UI sound effect, clean, no music, no voice, [СТРОКА]
```

| Файл | Когда звучит | Строка |
|---|---|---|
| levelup | Новый уровень | `triumphant magical chime rising upward with a sparkle, 1.5 seconds` |
| loot | Подобрал добычу | `quick bright pickup jingle, small sparkle, 0.4 seconds` |
| reward | Забрал награду | `rewarding fanfare of four bell notes, 0.8 seconds` |
| gacha | Призыв | `magical whoosh with shimmering rising sparkles, 1.2 seconds` |
| open | Открыл окно | `soft paper and leather book opening, 0.3 seconds` |
| click | Нажал кнопку | `soft wooden button click, 0.1 seconds` |
| error | Ошибка, нельзя | `low soft dull thud with a short buzz, 0.3 seconds` |
| boom | Взрыв | `deep magical explosion with rumble, 0.8 seconds` |
