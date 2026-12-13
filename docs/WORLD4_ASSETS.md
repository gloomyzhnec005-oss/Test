# IV мир «Нордхальм» (тема snow): что уже нарезано

Нарезано 11.12 из присланных архивов (СН-1…СН-10, СН-21, СН-23). **Подключено в коде 13.12** (ветка claude/world4):
город `town4` (server/world.js), данжи, мировые боссы и опасный данж (server/mobs.js), механики мировых боссов (server/dungeon.js),
предметы, комплекты, материалы и ресурсы IV мира (server/items.js, loot.js, trade.js), задания NPC и сюжет (npcq.js, quests.js).

**Дорисовано 13.12** (СН-32, СН-35, СН-41): 16 украшений города `snow/deco/` (chapel, warriorStatue, iceFountain, dragonIce,
chest, banner, stall, signpost, shrine, bonfire, ruins, crystalSpire, tuskArch, bench, obelisk, cart — списки в `DECO.snow`,
server/world.js и public/js/worldart.js), двор замка `castle/snow.webp` (своя сетка непроходимых клеток — колонны и частоколы
посередине стоят иначе, чем у трёх других дворов) и кристалл `mobs/castleCrystal4.png` (4 кадра). Замок Нордхальма включён:
`TOWNS` и `crystal.town4 = 65` в server/castle.js. Музыка города — `music/nordhalm.mp3` (прислана 13.12).

**Решения владельца (13.12):** вход в город IV мира — с **45 уровня** (`minLevel: 45` в `WORLDS`, server/world.js).
Вместе с IV миром потолок уровня — **60** (`MAX_LEVEL` в server/mobs.js); уровни 50–59 длиннее (`XP_HI` там же, множитель — в админке: Настройки → «Длина уровней 50–59», по умолчанию 2,5 —
включается сам, когда `MAX_LEVEL > 50`). Мастерство на 50 при этом замораживается.

- **Город** (`public/assets/world/snow/`): `tiles.png` (16 тайлов), `objects/` 12, `buildings/` 12, `portals/` 6 + `pk.png` (кровавый портал).
  Объекты: tree, goldTree, bush, crystal, boulder, dragonStatue, lantern, sled, totem, fountain, logs, runeStone.
- **Материалы ковки:** `public/assets/items/mat_ore4.webp`, `mat_ess4.webp`, `mat_core4.webp` (ледяная сталь, эссенция пурги, сердце великана).
- **Монстры** (`public/assets/mobs/<id>.png`, 4 кадра ходьбы + 3 удара). Строки для `MOB_ART`:

```
"barrowArcher": {"body": 72, "h": 80, "scale": 0.86, "w": 155}
"barrowWarrior": {"body": 72, "h": 85, "scale": 0.86, "w": 101}
"blizzardArcher": {"body": 72, "h": 82, "scale": 0.86, "w": 172}
"blizzardRaider": {"body": 72, "h": 88, "scale": 0.86, "w": 101}
"blizzardWitch": {"body": 86, "h": 91, "scale": 0.86, "w": 126}
"frostGiant": {"body": 90, "h": 100, "scale": 0.86, "w": 107}
"frostTreant": {"body": 84, "h": 87, "scale": 0.86, "w": 109}
"frostTroll": {"body": 82, "h": 99, "scale": 0.86, "w": 107}
"frozenChampion": {"body": 88, "h": 94, "scale": 0.86, "w": 111}
"iceBat": {"body": 56, "h": 67, "scale": 0.86, "w": 153}
"iceElemental": {"body": 76, "h": 79, "scale": 0.86, "w": 157}
"iceKnight": {"body": 76, "h": 78, "scale": 0.86, "w": 147}
"iceSpider": {"body": 56, "h": 60, "scale": 0.86, "w": 130}
"iceWhelp": {"body": 86, "h": 95, "scale": 0.86, "w": 194}
"iceWraith": {"body": 74, "h": 77, "scale": 0.86, "w": 116}
"rimeDruid": {"body": 72, "h": 78, "scale": 0.86, "w": 112}
"runeSmith": {"body": 74, "h": 84, "scale": 0.86, "w": 99}
"sabretooth": {"body": 62, "h": 79, "scale": 0.86, "w": 140}
"snowHunter": {"body": 72, "h": 75, "scale": 0.86, "w": 157}
"snowWolf": {"body": 54, "h": 66, "scale": 0.86, "w": 150}
"warMammoth": {"body": 92, "h": 96, "scale": 0.86, "w": 145}
"winterPriest": {"body": 74, "h": 87, "scale": 0.86, "w": 95}
"wyrmCultist": {"body": 72, "h": 74, "scale": 0.86, "w": 110}
"yeti": {"body": 82, "h": 100, "scale": 0.86, "w": 111}
```

| Данж | Монстры | Полубосс |
|---|---|---|
| Заметённый тракт | snowWolf, blizzardRaider, blizzardArcher, yeti | warMammoth |
| Ледяные пещеры | iceSpider, iceElemental, frostTroll, iceBat | blizzardWitch |
| Курганы зимних королей | barrowWarrior, barrowArcher, iceWraith, winterPriest | frozenChampion |
| Белая чаща | sabretooth, frostTreant, rimeDruid, snowHunter | warMammoth |
| Цитадель великанов | frostGiant, iceKnight, runeSmith | frozenChampion |
| Логово ледяного змея | wyrmCultist + старые ледяные | iceWhelp |

- **Боссы данжей** (лист 4 ходьбы + 3 удара, `{"body": 132, "h": 176, "scale": 0.47, "w": 320}` как у боссов других миров):
  yetiChief (Вожак йети), crystalBrood (Хрустальная матка), winterKing (Зимний король), rimeAncient (Древень инея),
  giantJarl (Ярл великанов), iceWyrm (Ледяной змей).
- **Мировые боссы** (тот же размер, как у прежних мировых): blizzardColossus (Колосс бурана), winterQueen (Владычица вечной зимы).
  Выбраны первые варианты (Колосс 1, Владычица 1).

- **Данжи:** двери `public/assets/world/gates/snow_*.webp` и `snow_side_*.webp` (закрыта, приоткрыта, открыта, печать),
  пятна на полу `snow/dungeon/` (bones, grate, blood, rune — вариант 1).
- **Земля** `snow/ground/`: grass (свежий снег — из тайла города, отдельной текстуры нет), flowers (снег с цветами и хвоей),
  path (снежная дорога), plaza (площадь), water (замёрзшее озеро), floor (пол с инеем), floor2 (пол под толстым льдом), dwall (ледяная стена).
  При подключении мира: `GROUND.snow = ['grass','path','plaza','water','floor','floor2','dwall','flowers']` в `public/js/worldart.js`.
- **Арена мирового босса:** `public/assets/world/arena/snow.webp`.

- **NPC** `public/assets/npc/town4_*` (резка `tools/cut_npc.py`, размеры как у town1…3): cap (Хальвар), herb (Сигне), track (Эйнар),
  guard_d/u/r (стражник). Город мира должен иметь id `town4` и попасть в `GameScene.NPC_ART`.
  Портреты `portrait_town4_{cap,herb,track}.webp` — вариант 1.
- **Фоны лобби** `public/assets/lobby/snow_1..3.jpg` (ночной город, ледяной перевал, логово змея), уже в `LOBBY.snow`.

Весь арт мира IV на месте; осталось подключить мир в коде.
