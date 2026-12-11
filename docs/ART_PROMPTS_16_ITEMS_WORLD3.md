# Промты: свои предметы III мира «Небес» (НБ-1 … НБ-16)

**Зачем.** Сейчас у всех миров одни и те же картинки: «Меч» I мира и «Меч Небес» выглядят одинаково —
игроки на это жалуются. Здесь — те же вещи, но в облике Аэлиона: белый мрамор, золото, небесно-голубые
кристаллы, перья, звёздный свет. Что за вещь, видно по форме (меч остаётся мечом), а мир — по цвету и отделке.

Когда картинки придут, игра будет показывать для вещи III мира её картинку `<категория>_<шаблон>_t3.webp`,
а если какой-то нет — старую. Можно присылать по частям.

**Как отправлять:** одна картинка — один промт, PNG без сжатия, квадрат или 4:3, от 1200 px. В сообщении — код («НБ-3»).
К каждому промту **приложите образец** — указанную картинку из игры. Так размер и стиль совпадут с нынешними.
**Фон:** ярко-зелёный (#00FF00), как у всех предметов.

| Код | Что | Штук | Образец |
|---|---|---|---|
| НБ-1, НБ-2 | Оружие | 8 + 7 | `public/assets/items/weapon_sword.webp` |
| НБ-3 | Шлемы | 7 | `helm_helmet.webp` |
| НБ-4 | Доспехи | 9 | `armor_plate.webp` |
| НБ-5 | Перчатки и сапоги | 6 + 6 | `gloves_gauntlet.webp` |
| НБ-6 | Кольца | 9 | `ring_ringPow.webp` |
| НБ-7 | Амулеты | 8 | `amulet_amuLife.webp` |
| НБ-8 | Плащи, пояса, серьги | 4 + 4 + 4 | `cloak_battleCloak.webp` |
| НБ-9 … НБ-16 | Комплекты III мира (по классу) | 8 × 7 | `<слот>_set_<класс>.webp` того же класса |

Итого 16 картинок, 128 предметов.

## Общий текст (вставить в начало каждого промта)

```
Fantasy MMORPG inventory item icons, hand-painted digital art matching the attached reference icon EXACTLY in style, size, lighting and level of detail (Diablo and Lineage 2 item icons), 3/4 view, strong readable silhouette at 48 px, soft rim light, painterly texture, high detail.
World theme — the celestial sky citadel: polished white marble and ivory, bright gold filigree, sky-blue and azure crystals, small white feathers and wing motifs, faint starlight glow. Every item keeps the classic shape of its type, only the materials and decoration follow the theme.
Each object is isolated and centered in its own cell, fills about 80% of the cell, does not touch or overlap neighbours. Flat solid pure green #00FF00 background everywhere, no shadows on the background, no ground, no text, no letters, no numbers, no frame, no watermark.
```
Дальше — строка про сетку и список. Сетку пишите ровно как указано.

---

### НБ-1 — оружие (1)
```
One image with exactly 8 icons arranged in a strict grid of 4 columns × 2 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a longsword with a white-gold blade and a winged crossguard
  2) a double-bladed battle axe with azure crystal edges
  3) a mage staff of white wood topped with a floating sky crystal between golden wings
  4) a recurve bow of ivory with feathered limbs and gold string
  5) a pair of curved daggers with sky-blue crystal blades
  6) a heavy two-handed war hammer of white marble and gold
  7) a long spear with a gold winged spearhead
  8) a short wand with a glowing star crystal at the tip
```
Файлы: `weapon_sword_t3, weapon_axe_t3, weapon_staff_t3, weapon_bow_t3, weapon_daggers_t3, weapon_hammer_t3, weapon_spear_t3, weapon_wand_t3`

### НБ-2 — оружие (2)
```
One image with exactly 7 icons arranged in a strict grid of 4 columns × 2 rows (the last cell stays empty), all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a huge two-handed greatsword with a white-gold blade and feathered wing guard
  2) a flanged mace with a gold head set with azure crystals
  3) a crossbow of ivory and gold with a sky-blue crystal bolt
  4) a pair of claw weapons with long white-gold blades shaped like talons
  5) a floating magic orb of sky-blue crystal in a gold ring frame
  6) a scythe with a crescent blade of white crystal and a gold shaft
  7) a royal scepter of gold with a radiant star crystal
```
Файлы: `weapon_greatsword_t3, weapon_mace_t3, weapon_crossbow_t3, weapon_claws_t3, weapon_orb_t3, weapon_scythe_t3, weapon_scepter_t3`

### НБ-3 — шлемы
```
One image with exactly 7 icons arranged in a strict grid of 4 columns × 2 rows (the last cell stays empty), all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a white leather hood with gold trim
  2) a polished white-steel helmet with small gold wings on the sides
  3) a gold mage circlet with a sky-blue gem
  4) a pale grey hood with a silver mask of a calm face
  5) a horned helmet with curved gold horns and white plates
  6) a pathfinder headband of white cloth with a feather
  7) a sage crown of gold leaves and stars
```
Файлы: `helm_cap_t3, helm_helmet_t3, helm_circlet_t3, helm_hood_t3, helm_horned_t3, helm_bandana_t3, helm_crown_t3`

### НБ-4 — доспехи
```
One image with exactly 9 icons arranged in a strict grid of 3 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a white leather jacket with gold stitching
  2) a fine silver chainmail shirt with a sky-blue tabard
  3) full white-gold plate armor with wing-shaped pauldrons
  4) a white mage robe with gold star embroidery
  5) a pale grey shadow cloak with silver feather edges
  6) scale armor of overlapping white-gold feather-shaped plates
  7) a brigandine of sky-blue cloth with gold rivets
  8) studded white leather armor with small crystal studs
  9) a priest vestment of white and gold with a sun symbol
```
Файлы: `armor_leather_t3, armor_chain_t3, armor_plate_t3, armor_robe_t3, armor_cloak_t3, armor_scale_t3, armor_brigandine_t3, armor_studded_t3, armor_vestment_t3`

### НБ-5 — перчатки и сапоги
```
One image with exactly 12 icons arranged in a strict grid of 4 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) white leather bracers with gold wing patterns
  2) fingerless agile gloves of white leather with silver studs
  3) heavy white-gold plate gauntlets
  4) silk mage gloves of sky-blue with gold star embroidery
  5) plain white leather gloves with gold cuffs
  6) rune gloves with glowing sky-blue runes
  7) white travel boots with gold buckles
  8) white-gold plate greaves
  9) wanderer sandals with gold straps and tiny wings at the ankles
  10) pathfinder boots of white leather with a feather
  11) heavy white-steel boots with gold trim
  12) mage slippers of sky-blue silk with gold toes
```
Файлы: `gloves_bracers_t3, gloves_grips_t3, gloves_gauntlet_t3, gloves_silk_t3, gloves_leatherGl_t3, gloves_runeGl_t3, boots_boots_t3, boots_greaves_t3, boots_sandals_t3, boots_stalker_t3, boots_ironBoots_t3, boots_slippers_t3`

### НБ-6 — кольца
```
One image with exactly 9 icons arranged in a strict grid of 3 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a gold ring of power with a fiery sky crystal
  2) a gold ring of agility with a green crystal and small wings
  3) a silver ring of wind with a pale blue crystal
  4) a lucky charm bracelet of gold links with a star bead
  5) a gold ring of life with a glowing green crystal
  6) a sage signet ring of white gold with a blue gem
  7) a vampire ring of gold with a red crystal drop
  8) a guardian ring with a tiny gold shield
  9) a star ring with a radiant white crystal
```
Файлы: `ring_ringPow_t3, ring_ringAgi_t3, ring_ringWind_t3, ring_bracer_t3, ring_ringLife_t3, ring_ringMind_t3, ring_ringBlood_t3, ring_ringGuard_t3, ring_ringStar_t3`

### НБ-7 — амулеты
```
One image with exactly 8 icons arranged in a strict grid of 4 columns × 2 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) an amulet of life: gold wings around a green crystal
  2) an amulet of wisdom: gold frame with a blue crystal eye
  3) a blood amulet: gold vial with a glowing red crystal
  4) an amulet of fury: gold sunburst with a red-orange gem
  5) an amulet of wind: a white feather in a gold ring
  6) a guardian charm: small gold shield with a blue gem
  7) a star pendant: a radiant white crystal star on a chain
  8) a merchant pendant: a gold coin with a winged emblem
```
Файлы: `amulet_amuLife_t3, amulet_amuMind_t3, amulet_amuBlood_t3, amulet_amuFury_t3, amulet_amuWind_t3, amulet_amuGuard_t3, amulet_amuStar_t3, amulet_amuGold_t3`

### НБ-8 — плащи, пояса, серьги
```
One image with exactly 12 icons arranged in a strict grid of 4 columns × 3 rows, all cells equal size, generous empty space between icons. Order left to right, top to bottom:
  1) a white travel cloak with a gold clasp
  2) a battle cloak of sky-blue with gold trim and a winged clasp
  3) a dusk cloak fading from deep blue to violet with silver stars
  4) a mage cloak of white with gold star embroidery
  5) a war belt of white leather with a gold winged buckle
  6) a plain white leather belt with a gold buckle
  7) a belt with small pouches of white leather and gold clasps
  8) a mage sash of sky-blue silk with gold tassels
  9) gold earrings with rubies
  10) gold earrings with white pearls
  11) silver crescent moon earrings with blue crystals
  12) gold earrings shaped like tiny feathers
```
Файлы: `cloak_travelCloak_t3, cloak_battleCloak_t3, cloak_duskCloak_t3, cloak_mageCloak_t3, belt_warBelt_t3, belt_leatherBelt_t3, belt_pouchBelt_t3, belt_sash_t3, earring_earRuby_t3, earring_earPearl_t3, earring_earMoon_t3, earring_earWind_t3`

---

## Комплекты III мира (НБ-9 … НБ-16)

Одна картинка — один класс, 7 вещей: оружие, шлем, доспех, перчатки, сапоги, кольцо, амулет.
Сетка для всех: `One image with exactly 7 icons arranged in a strict grid of 4 columns × 2 rows (the last cell stays empty), all cells equal size, generous empty space between icons. Order left to right, top to bottom:`
Приложите образец того же класса из I мира, например для Воителя — `weapon_set_warrior.webp`: форма та же, отделка — небесная и богаче.

| Код | Класс и комплект | Список (вставить после строки сетки) |
|---|---|---|
| НБ-9 | Воитель — «Громовержец» | `1) a giant two-handed axe of white-gold crackling with blue lightning 2) a horned helmet with gold horns and lightning runes 3) heavy armor of white fur and gold plates with storm runes 4) spiked gauntlets sparking with lightning 5) heavy boots with gold storm plates 6) a ring of rage with a crackling blue crystal fang 7) a pendant of a gold lightning bolt in a wing ring` |
| НБ-10 | Рыцарь — «Небесный легион» | `1) a knight sword of white steel and gold with a winged hilt 2) a closed great helm with gold wings on the sides 3) full white-gold plate armor with a sky-blue cape clasp 4) white-gold plate gauntlets 5) white-gold sabatons 6) a legion signet ring with a winged shield 7) an oath medal: a gold winged shield on a sky-blue ribbon` |
| НБ-11 | Тень — «Звёздный клинок» | `1) twin curved blades of dark blue steel with silver star sparkles 2) a night-blue assassin mask with a silver star 3) a deep blue leather cloak armor with constellation embroidery 4) dark blue thief gloves with silver star studs 5) silent dark blue boots with silver trim 6) a ring with a black crystal full of tiny stars 7) a medallion of a silver crescent and stars` |
| НБ-12 | Охотник — «Соколиное око» | `1) a longbow of ivory with falcon-wing limbs 2) a white hood with a falcon beak visor 3) a hunter jacket of white leather with falcon feathers 4) archer bracers with gold falcon engravings 5) hunter boots with small feather wings 6) a ring with a golden falcon-eye gem 7) a falcon talon talisman in gold` |
| НБ-13 | Стихийник — «Архимаг бурь» | `1) a staff of elements topped with a swirling storm cloud and lightning in a gold frame 2) a circlet of gold with four small storm crystals 3) a robe of sky-blue and white with lightning embroidery 4) sorcerer gloves with crackling blue sparks 5) levitation slippers with tiny clouds under them 6) a ring of sparks with a lightning crystal 7) a floating sphere with a miniature thunderstorm inside` |
| НБ-14 | Чернокнижник — «Падшая звезда» | `1) a wand with a dark violet falling-star crystal and black wings 2) a hood of dark violet with a cracked silver halo 3) a robe of black and violet with falling-star patterns 4) clawed gloves of black with violet starlight 5) dark boots with broken silver wing plates 6) a ring with a dark violet star crystal 7) an amulet of a black star with a fading violet glow` |
| НБ-15 | Друид — «Небесная роща» | `1) a druid staff of white birch wood with glowing blue leaves and a floating seed of light 2) a crown of white branches with small blue blossoms 3) armor of pale bark with glowing blue moss 4) herbalist gloves of white leather with living vines 5) boots of white moss with tiny blue flowers 6) a ring with a glowing blue seed 7) a glowing white acorn amulet with gold leaves` |
| НБ-16 | Светоносец — «Сияющий нимб» | `1) a scepter of light with a radiant sun crystal and gold wings 2) a halo diadem of pure gold light 3) a white-gold priest vestment with a glowing sun 4) blessing gloves of white silk with gold light 5) pilgrim sandals of gold with tiny wings 6) a prayer ring with a radiant white crystal 7) a holy symbol of a gold sun with wings` |

Файлы комплектов: `weapon_set_<класс>_t3, helm_set_<класс>_t3, armor_set_<класс>_t3, gloves_set_<класс>_t3, boots_set_<класс>_t3, ring_set_<класс>_t3, amulet_set_<класс>_t3`
(классы: warrior, knight, rogue, hunter, elemental, dark, nature, holy).
