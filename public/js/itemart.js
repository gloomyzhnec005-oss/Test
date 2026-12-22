// Нарисованные предметы: public/assets/items/<категория>_<шаблон>.webp и mat_<ресурс>.webp (нарезка — tools/cut_items.py).
// Чего нет в списке — показывается эмодзи.
window.ITEM_ART = [
  'mat_sealTicket', // Печать испытания (медальон)
  'mat_chestWander', 'mat_bpBox', 'mat_profScroll', 'mat_enchBless', 'mat_enchWard', 'mat_shardE', 'mat_shardL', 'mat_shardA', 'mat_shardM', // 22.12 (осколки — одна картинка на все миры)
  'slot_bag', // сумки (пока одна картинка на все)
  'weapon_greatsword', 'weapon_mace', 'weapon_crossbow', 'weapon_claws', 'weapon_orb', 'weapon_scythe', 'weapon_scepter',
  'helm_horned', 'helm_bandana', 'helm_crown', 'armor_brigandine', 'armor_studded', 'armor_vestment',
  'gloves_leatherGl', 'gloves_runeGl', 'boots_stalker', 'boots_ironBoots', 'boots_slippers',
  'ring_ringLife', 'ring_ringMind', 'ring_ringBlood', 'ring_ringGuard', 'ring_ringStar',
  'amulet_amuFury', 'amulet_amuWind', 'amulet_amuGuard', 'amulet_amuStar', 'amulet_amuGold',
  'bag_common', 'bag_rare', 'bag_epic', 'bag_legendary', 'bag_mythic',
  'earring_earRuby', 'earring_earPearl', 'earring_earMoon', 'earring_earWind',
  'cloak_travelCloak', 'cloak_battleCloak', 'cloak_duskCloak', 'cloak_mageCloak',
  'belt_warBelt', 'belt_leatherBelt', 'belt_pouchBelt', 'belt_sash',
  'weapon_sword', 'weapon_axe', 'weapon_staff', 'weapon_bow', 'weapon_daggers', 'weapon_hammer', 'weapon_spear', 'weapon_wand',
  'helm_cap', 'helm_helmet', 'helm_circlet', 'helm_hood', 'gloves_bracers', 'gloves_grips', 'gloves_gauntlet', 'gloves_silk',
  'ring_ringPow', 'ring_ringAgi', 'ring_ringWind', 'ring_bracer', 'amulet_amuLife', 'amulet_amuMind', 'amulet_amuBlood',
  'armor_leather', 'armor_chain', 'armor_plate', 'armor_robe', 'armor_cloak', 'armor_scale', 'boots_boots', 'boots_greaves', 'boots_sandals',
  'rune_fury', 'rune_life', 'rune_edge', 'rune_haste', 'rune_blood', 'rune_wisdom', 'rune_time', 'rune_stone', 'rune_wind', 'rune_fortune',
  'mat_meat', 'mat_mushroom', 'mat_spices', 'mat_foodStew', 'mat_foodPie', 'mat_foodSoup', 'mat_foodCakes', 'mat_moonLeaf', 'mat_fireBloom', 'mat_bloodRoot', 'mat_ore1', 'mat_ore2', 'mat_ore3', 'mat_ore4', 'mat_ess1', 'mat_ess2', 'mat_ess3', 'mat_ess4', 'mat_core1', 'mat_core2', 'mat_core3', 'mat_core4',
  'mat_scrollR', 'mat_scrollE', 'mat_scrollL', 'mat_scrollM', 'mat_bp', 'mat_tpScroll', 'mat_kitSmith', 'mat_chestSet', 'mat_chestLegend',
  'mat_luckStone', 'mat_potHp', 'mat_potHp2', 'mat_potRes', 'mat_elxAtk', 'mat_elxDef', 'mat_elxAgi', 'mat_elxMind', 'mat_elxXp', 'mat_elxLuck', 'mat_dust', 'mat_skillCrystal', 'mat_elxWind', 'mat_elxVamp', 'mat_elxFury', 'mat_elxGold', 'mat_elxXp2', 'mat_elxGold2', 'mat_elxLuck2', 'mat_elxHero', 'mat_elxTitan',
];
// Ресурсы данжей (22.12): mat_dr<мир>_<данж> и mat_drr… — добавлять сюда по мере готовности
window.ITEM_ART.push(...['dr1_0', 'dr1_1', 'dr1_2', 'dr1_3', 'dr1_4', 'dr1_5', 'drr1_0', 'drr1_1', 'drr1_2', 'drr1_3', 'drr1_4', 'drr1_5',
  'dr2_0', 'dr2_1', 'dr2_2', 'dr2_3', 'dr2_4', 'dr2_5', 'drr2_0', 'drr2_1', 'drr2_2', 'drr2_3', 'drr2_4', 'drr2_5',
  'dr3_0', 'dr3_1', 'dr3_2', 'dr3_3', 'dr3_4', 'dr3_5', 'drr3_0', 'drr3_1', 'drr3_2', 'drr3_3', 'drr3_4', 'drr3_5',
  'dr4_0', 'dr4_1', 'dr4_2', 'dr4_3', 'dr4_4', 'dr4_5', 'drr4_0', 'drr4_1', 'drr4_2', 'drr4_3', 'drr4_4', 'drr4_5'].map((k) => 'mat_' + k));
// Комплекты классов: 7 вещей <слот>_set_<класс> и герб crest_<класс>
const SET_ART = ['warrior', 'knight', 'rogue', 'hunter', 'elemental', 'dark', 'nature', 'holy'];
for (const c of SET_ART) {
  for (const s of ['weapon', 'helm', 'armor', 'gloves', 'boots', 'ring', 'amulet']) window.ITEM_ART.push(`${s}_set_${c}`);
  window.ITEM_ART.push('crest_' + c);
}
// Свои картинки миров II–IV (Морграт, Аэлион, Северный мир): <слот>_<вид>_t<мир> (в bag.js берутся раньше общих)
for (const k of ['weapon_sword', 'weapon_hammer', 'weapon_daggers', 'weapon_bow', 'weapon_staff', 'armor_plate', 'armor_leather', 'armor_robe',
  'helm_helmet', 'helm_hood', 'helm_circlet', 'gloves_gauntlet', 'gloves_leatherGl', 'gloves_silk', 'boots_greaves', 'boots_stalker', 'boots_slippers',
  'ring_ringPow', 'ring_ringAgi', 'ring_ringMind', 'amulet_amuFury', 'amulet_amuLife', 'amulet_amuMind', 'cloak_battleCloak', 'belt_leatherBelt', 'earring_earRuby']) for (const t of [2, 3, 4]) window.ITEM_ART.push(k + '_t' + t);
// Групповые комплекты: шлем, доспех, сапоги — мир I (общая) и мир II (_t2)
// миры II–IV — все 5 вещей (_t2, _t3, _t4)
for (const g of ['fighter', 'defender', 'agile', 'mage']) {
  for (const s of ['helm', 'armor', 'boots']) window.ITEM_ART.push(`${s}_grp_${g}`);
  for (const s of ['weapon', 'helm', 'armor', 'gloves', 'boots']) for (const t of [2, 3, 4]) window.ITEM_ART.push(`${s}_grp_${g}_t${t}`);
}
