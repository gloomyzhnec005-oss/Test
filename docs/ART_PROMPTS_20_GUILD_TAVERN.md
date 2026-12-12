# Промты: Дом ремёсел и Таверна (ДТ-1…ДТ-3)

Дом ремёсел встаёт на место лавки алхимика, Таверна — на место лавки рун, в каждом из 4 миров.
Фон — пурпурный #FF00FF, как у прежних зданий.

### ДТ-1 — здания (8 штук)

Приложите образец: `public/assets/world/green/buildings/alchemy.png` (размер и угол).
Порядок важен: столбцы — миры, строки — здания.
```
Pixel art fantasy RPG town buildings sprite sheet, Lineage 2 / Diablo pixel art style, top-down 3/4 view, same pixel style, angle and scale as the attached reference building.
Pure bright magenta background (#FF00FF), no text, no letters on signs, no grid lines, no ground shadows.
Strict grid: 2 rows × 4 buildings, all cells the same size, generous empty magenta space between buildings, buildings never touch.
Columns are four different towns: 1) forest kingdom — light stone and dark timber, green roofs, ivy, warm lanterns; 2) ash abyss — black basalt, rusty iron, glowing lava cracks, red banners; 3) celestial citadel — white marble, gold trim, blue crystals, small white wings on the roof; 4) northern winter town — dark timber longhouse, grey stone, thick snow on steep roofs, icicles, blue banners.
Row 1 (all four columns): guild hall of crafts — a wide two-storey workshop hall; on the front three small signs side by side: a pickaxe, a hammer over an anvil, a glowing potion flask; a workbench and crates outside, light smoke from a small chimney.
Row 2 (all four columns): tavern — a cozy inn with a big hanging sign of a foaming beer mug, warm light in many windows, barrels and a wooden bench by the door, a small dice table outside.
```

### ДТ-2 — значки мест в окнах (2 штуки)

Приложите образец: `public/assets/ui/place_alchemy.webp`.
```
Pixel art fantasy RPG UI icons, same style, size and framing as the attached reference icon.
Pure bright magenta background (#FF00FF), no text, no grid lines.
Strict grid: 1 row × 2 icons, same cell size, icons never touch.
1) guild hall of crafts — a crossed pickaxe and hammer in front of a glowing potion flask;
2) tavern — a foaming wooden beer mug with two dice beside it.
```

### ДТ-3 — значки профессий и мини-игр (6 штук)

Приложите образец: `public/assets/ui/place_alchemy.webp`.
```
Pixel art fantasy RPG UI icons, same style, size and framing as the attached reference icon.
Pure bright magenta background (#FF00FF), no text, no grid lines.
Strict grid: 2 rows × 3 icons, same cell size, icons never touch.
Row 1: 1) gatherer profession — a pickaxe over a pile of ore and green herbs; 2) craftsman profession — a hammer striking a glowing anvil with sparks; 3) mystic profession — a glowing rune stone with a small potion flask.
Row 2: 4) dice game — two ivory dice on green cloth with gold coins; 5) tavern brawl — two crossed fists in leather bracers; 6) contract — a rolled parchment with a red wax seal and a small dagger.
```

### ДТ-4 — драка в таверне: два бойца (нужно)

Экран драки: слева вы, справа соперник, на теле подсвечиваются 8 мест (голова, руки, грудь, ноги — по два).
Приложите образец стиля: любой портрет героя из `public/assets/heroes/*_portrait.png`.
```
Pixel art fantasy RPG, two bare-knuckle tavern brawlers standing face to face in fighting stance, full body, front 3/4 view, same pixel style as the attached reference.
Left fighter: a broad human in a sleeveless leather vest and wrist wraps. Right fighter: a lean orc in torn trousers and leather bracers. Both clearly show head, both arms, chest and both legs (nothing hidden behind the body), so separate zones can be highlighted later.
Pure bright magenta background (#FF00FF), no text, no grid lines, no ground shadows.
Strict grid: 1 row × 2 figures, same cell size, figures never touch.
```

### ДТ-5 — трактирщик и фон окна таверны (по желанию)

Приложите образец: портрет NPC из `public/assets/ui/ava/` и любой фон лобби.
```
1) Pixel art fantasy RPG NPC portrait, same style and framing as the attached reference portrait: a cheerful stout tavern keeper with a thick beard and an apron, holding a foaming mug. Pure bright magenta background (#FF00FF), no text.
2) Pixel art fantasy RPG background, 16:9, inside a warm cozy tavern: wooden beams, fireplace, round tables, a dice table and a small fighting ring made of rope in the corner, notice board with parchment contracts on the wall. No characters, no text.
```
