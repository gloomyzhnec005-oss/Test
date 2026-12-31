// Предметы: 7 слотов экипировки (оружие, шлем, доспех, перчатки, сапоги, кольцо, амулет) и руны.
// Редкость: обычный → редкий → эпический → легендарный → мифический.
// Базовые статы задаются шаблоном и растут с редкостью и уровнем мира (не суммируются при соединении).
// Случайные атрибуты выпадают при получении; соединение 5 → 1 берёт 3 случайных атрибута из пяти предметов.
// Дубликат (тот же шаблон, редкость и мир) усиливает оригинал на 5% за копию, до +50%.
//
// Комплекты: 8 классов героев × 3 мира = 24 комплекта по 7 предметов. Бонус комплекта (2 / 4 / 7 вещей)
// работает только у героев своего класса — комплект общий для 5–6 героев, а не личный.
// Материалы, свитки, чертежи и расходники — складываются в стопки (pr.mats), их можно продавать на рынке.

// «Древний» (11.12) — между легендарным и мифическим; «Вечный» — в запасе (V мир), пока нигде не выпадает
const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'ancient', 'mythic', 'eternal'];
// Ранг редкости для расчёта силы (не номер в списке: вставка «Древнего» не должна усиливать мифики)
const RAR_RANK = { common: 0, rare: 1, epic: 2, legendary: 3, ancient: 3.5, mythic: 4, eternal: 5 };
// Прежняя цепочка улучшений (соединение, свитки): «Древний» и «Вечный» в неё не входят
const NEXT_RAR = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'mythic' };
const ITEM_RARITIES = {
  common:    { name: 'Обычный',     color: '#b8c4d6', mult: 1,   attrs: [1, 1], sockets: 1, sell: 10 },
  rare:      { name: 'Редкий',      color: '#4da3ff', mult: 1.5, attrs: [1, 2], sockets: 1, sell: 40 },
  epic:      { name: 'Эпический',   color: '#b86bff', mult: 2.2, attrs: [2, 3], sockets: 2, sell: 150 },
  legendary: { name: 'Легендарный', color: '#ffb340', mult: 3,   attrs: [3, 3], sockets: 2, sell: 600 },
  ancient:   { name: 'Древний',     color: '#2fe0c6', mult: 3.5, attrs: [3, 4], sockets: 3, sell: 1200 },
  mythic:    { name: 'Мифический',  color: '#ff4d6a', mult: 4,   attrs: [3, 4], sockets: 3, sell: 2500 },
  eternal:   { name: 'Вечный',      color: '#fff1c9', mult: 5.2, attrs: [4, 5], sockets: 4, sell: 6000 },
};
const TIER_MULT = { 1: 1, 2: 2.2, 3: 4.5, 4: 9 }; // базовые статы и цены предметов мира 1 / 2 / 3 / 4
const TIER_ATTR = { 1: 1, 2: 1.5, 3: 2.2, 4: 3.2 }; // сила случайных атрибутов
const TIER_NAME = { 1: '', 2: ' Бездны', 3: ' Небес', 4: ' Севера' };
const DUPE_STEP = 0.05, DUPE_MAX = 10;
// Предел звёзд по редкости (05.12): легендарка с 5 ★ (×3,75) слабее мифика без звёзд (×4) — мифик остаётся лучшей вещью
const STAR_CAP = { common: 2, rare: 3, epic: 4, legendary: 5, ancient: 7, mythic: 10, eternal: 12 };
const starCap = (it) => STAR_CAP[it.rar] ?? DUPE_MAX;
// Заточка в кузнице: +1…+10, каждый уровень +4% ко всем статам вещи. До +3 — всегда успешно, дальше шанс падает;
// неудача с +7 и выше опускает заточку на 1 (вещь не ломается). Камень удачи: +10% к шансу.
// 31.12: +11…+15 — только легендарные и выше: +3% за уровень, шанс 25/20/15/10/6%, золото ×2, те же правила (откат на 1, свиток защиты)
const ENCH = { max: 15, maxLow: 10, step: 0.04, stepHi: 0.03, chance: [1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15, 0.1, 0.06], dropFrom: 7, luck: 0.1 };
const ENCH_HI = new Set(['legendary', 'ancient', 'mythic', 'eternal']);
const enchMax = (it) => (ENCH_HI.has(it && it.rar) ? ENCH.max : ENCH.maxLow);
const enchK = (e) => 1 + ENCH.step * Math.min(ENCH.maxLow, e || 0) + ENCH.stepHi * Math.max(0, (e || 0) - ENCH.maxLow);
const ENCH_RAR = { common: 1, rare: 1.5, epic: 2, legendary: 3, ancient: 3.5, mythic: 4, eternal: 5 };

// Атрибуты: [название, единица, мин, макс] для обычного предмета первого мира
const ATTRS = {
  atkP:    ['Урон', '%', 2, 5],
  hpP:     ['Здоровье', '%', 2, 5],
  def:     ['Защита', '%', 1, 3],
  crit:    ['Шанс крита', '%', 1, 3],
  critDmg: ['Крит. урон', '%', 3, 7],
  aspd:    ['Скорость атаки', '%', 2, 5],
  ls:      ['Вампиризм', '%', 0.5, 1.5],
  skill:   ['Сила умений', '%', 2, 6],
  cdr:     ['Перезарядка', '−%', 1, 3],
  ms:      ['Скорость бега', '%', 1, 3],
  gold:    ['Золото', '%', 3, 8],
  xp:      ['Опыт', '%', 3, 8],
};
// Предел суммарных процентов (экипировка + комплекты + эликсиры), чтобы топ-билды не ломали игру
// Мягкие пределы (убывающая отдача): итог = предел × (1 − e^(−сумма/предел)). Предел никогда не достигается —
// каждая новая вещь, заточка и руна всё равно добавляют, но всё меньше. Пока сумма мала, работает почти как есть
// (сумма 10 при пределе 45 → +9). Числа подобраны так, чтобы с мификами 3-го мира +10 выйти примерно на 90% предела:
// бег ≈ +28%, крит ≈ 40%, крит. урон ≈ +125%, скорость атаки ≈ +56% — без «нереальной» игры
const CAPS = { def: 60, crit: 45, critDmg: 200, aspd: 65, ls: 20, cdr: 40, ms: 30, atkP: 150, skill: 180, hpP: 160 };
const softCap = (v, cap) => (v > 0 ? Math.round(cap * (1 - Math.exp(-v / cap)) * 10) / 10 : v);

// ---------- Классы героев (для комплектов) ----------
const CLASSES = {
  warrior:   { name: 'Воитель',   icon: '🪓', heroes: ['vebrand', 'vayald', 'caldero', 'emet', 'zefira', 'wugazh'] },
  knight:    { name: 'Рыцарь',    icon: '🛡️', heroes: ['brendan', 'valerian', 'kelto', 'morvenKnight', 'talmira', 'gardin'] },
  rogue:     { name: 'Тень',      icon: '🗡️', heroes: ['kira', 'kassian', 'nairi', 'malakor', 'tibor', 'bohai'] },
  hunter:    { name: 'Охотник',   icon: '🏹', heroes: ['faelin', 'ursus', 'medea', 'ingrid', 'astrid'] },
  elemental: { name: 'Стихийник', icon: '🔥', heroes: ['aurelius', 'ilyria', 'itilior', 'blaze', 'flare', 'sirocco', 'brilda', 'torden'] },
  dark:      { name: 'Чернокнижник', icon: '💀', heroes: ['orion', 'zukra', 'sanguine', 'gideon', 'elnaeris', 'leblanc'] },
  nature:    { name: 'Друид',     icon: '🌿', heroes: ['nimue', 'taliesin', 'alamariel', 'voldan', 'thornwood'] },
  holy:      { name: 'Светоносец', icon: '✨', heroes: ['justina', 'selena', 'giacomo', 'galatea', 'eliana'] },
};
const CLASS_ORDER = Object.keys(CLASSES);
const classOf = (heroId) => CLASS_ORDER.find((c) => CLASSES[c].heroes.includes(heroId)) || null;

// ---------- Что может носить класс ----------
// Оружие — по виду; шлем, доспех, перчатки и сапоги — по типу брони (тяжёлая / лёгкая / ткань); кольца и амулеты — все.
// Вещи комплектов — только свой класс. Неподходящая вещь не надевается, а надетая раньше — не даёт статов этому герою.
const CLASS_GEAR = {
  warrior:   { weapon: ['axe', 'hammer', 'sword', 'spear', 'greatsword', 'mace'], armor: ['heavy'] },
  knight:    { weapon: ['sword', 'hammer', 'spear', 'greatsword', 'mace'], armor: ['heavy'] },
  rogue:     { weapon: ['daggers', 'sword', 'claws'], armor: ['light'] },
  hunter:    { weapon: ['bow', 'spear', 'crossbow'], armor: ['light'] },
  elemental: { weapon: ['staff', 'wand', 'orb'], armor: ['cloth'] },
  dark:      { weapon: ['wand', 'staff', 'orb', 'scythe'], armor: ['cloth'] },
  nature:    { weapon: ['staff', 'wand', 'spear', 'claws'], armor: ['light', 'cloth'] },
  holy:      { weapon: ['staff', 'wand', 'hammer', 'mace', 'scepter'], armor: ['cloth'] },
};
const ARMOR_TYPE = {
  helm: { cap: 'light', helmet: 'heavy', circlet: 'cloth', hood: 'light', horned: 'heavy', bandana: 'light', crown: 'cloth' },
  armor: { leather: 'light', chain: 'heavy', plate: 'heavy', robe: 'cloth', cloak: 'light', scale: 'heavy', brigandine: 'heavy', studded: 'light', vestment: 'cloth' },
  gloves: { bracers: 'heavy', grips: 'light', gauntlet: 'heavy', silk: 'cloth', leatherGl: 'light', runeGl: 'cloth' },
  boots: { boots: 'light', greaves: 'heavy', sandals: 'cloth', stalker: 'light', ironBoots: 'heavy', slippers: 'cloth' },
  belt: { warBelt: 'heavy', leatherBelt: 'light', pouchBelt: 'light', sash: 'cloth' },
};
const ARMOR_NAMES = { heavy: 'тяжёлая броня', light: 'лёгкая броня', cloth: 'ткань' };
// Классы, которым подходит вещь (null — всем)
function classesFor(it) {
  if (!it) return null;
  const sc = it.tpl && it.tpl.startsWith('set_') ? it.tpl.slice(4) : null;
  if (sc && CLASSES[sc]) return [sc];
  const gc = it.tpl && it.tpl.startsWith('grp_') ? it.tpl.slice(4) : null;
  if (gc && SET_GROUPS[gc]) return [...SET_GROUPS[gc].classes]; // комплект группы — оба класса, без ограничений по оружию и броне
  if (it.cat === 'weapon') return CLASS_ORDER.filter((c) => CLASS_GEAR[c].weapon.includes(it.tpl));
  const t = ARMOR_TYPE[it.cat] && ARMOR_TYPE[it.cat][it.tpl];
  return t ? CLASS_ORDER.filter((c) => CLASS_GEAR[c].armor.includes(t)) : null;
}
const canWear = (it, heroId) => { const l = classesFor(it); return !l || l.includes(classOf(heroId)); };
// ---------- Требуемый уровень героя: мир вещи + редкость ----------
// Мир I — с 1 ур., II — с 15, III — с 30, IV — с 45; редкость добавляет: редкий +2, эпический +5, легендарный +8, мифический +12.
// Руны требований не имеют. Надетая раньше вещь выше уровня героя остаётся в слоте, но статов не даёт.
const TIER_LEVEL = { 1: 1, 2: 15, 3: 30, 4: 45 };
const RARITY_LEVEL = { common: 0, rare: 2, epic: 5, legendary: 8, ancient: 10, mythic: 12, eternal: 15 };
const reqLevel = (it) => (!it || it.cat === 'rune' ? 1 : (TIER_LEVEL[it.tier] || 1) + (RARITY_LEVEL[it.rar] || 0));
const heroLevel = (pr, heroId) => (pr && pr.chars && pr.chars[heroId] && pr.chars[heroId].level) || 1;
// Может ли герой носить вещь: класс и уровень (pr нужен для уровня)
const usable = (it, heroId, pr) => canWear(it, heroId) && (!pr || heroLevel(pr, heroId) >= reqLevel(it));
// Шаблоны категории, подходящие классу (для добычи и магазина)
const tplsForClass = (cat, cls) => plainTpls(cat).filter((k) => !cls || canWearTpl(cat, k, cls));
const canWearTpl = (cat, tpl, cls) => { const l = classesFor({ cat, tpl }); return !l || l.includes(cls); };

// ---------- Слоты и обычные шаблоны ----------
// Слоты комплектов (у каждого класса — вещь на каждый из них)
const SET_SLOTS = ['weapon', 'helm', 'armor', 'gloves', 'boots', 'ring', 'amulet'];
// Кузница: все предметы героя — и вещи комплектов, и плащ, пояс, серьги (у них реликвия — обычная вещь класса, без комплекта)
const CRAFT_SLOTS = [...SET_SLOTS, 'cloak', 'belt', 'earring'];
// Категории надеваемых вещей: + плащ, пояс, серьги (без вещей комплектов)
const WEAR_CATS = [...SET_SLOTS, 'cloak', 'belt', 'earring'];
// Слоты на герое: категории + второе кольцо (в него идёт вещь категории «кольцо»)
const SLOT_ORDER = ['weapon', 'helm', 'armor', 'cloak', 'gloves', 'belt', 'boots', 'ring', 'ring2', 'amulet', 'earring'];
const slotCat = (slot) => (slot === 'ring2' ? 'ring' : slot);
// Сумка — отдельный слот: в SLOT_ORDER не входит (не даёт статов, не падает обычной добычей, не продаётся в лавке как обычная вещь)
const SLOTS = Object.fromEntries([...WEAR_CATS, 'bag'].map((s) => [s, s]));
const SLOT_NAMES = { weapon: 'Оружие', helm: 'Шлем', armor: 'Доспех', cloak: 'Плащ', gloves: 'Перчатки', belt: 'Пояс', boots: 'Сапоги',
  ring: 'Кольцо', ring2: 'Второе кольцо', amulet: 'Амулет', earring: 'Серьги', bag: 'Сумка' };
const BAG_SLOTS = { common: 5, rare: 10, epic: 20, legendary: 35, ancient: 42, mythic: 50, eternal: 60 }; // +ячеек инвентаря от надетой сумки
const CATEGORIES = { ...SLOT_NAMES, rune: 'Руна' };

// base — статы обычного предмета первого мира. atk/hp растут с редкостью сильнее, проценты — мягче.
const TEMPLATES = {
  weapon: {
    sword:  { name: 'Меч', icon: '🗡️', base: { atk: 6 } },
    axe:    { name: 'Секира', icon: '🪓', base: { atk: 7, critDmg: 4 } },
    staff:  { name: 'Посох', icon: '🪄', base: { atk: 5, skill: 4 } },
    bow:    { name: 'Лук', icon: '🏹', base: { atk: 5, crit: 2 } },
    daggers:{ name: 'Кинжалы', icon: '🔪', base: { atk: 4, aspd: 4 } },
    hammer: { name: 'Молот', icon: '🔨', base: { atk: 8 } },
    spear:  { name: 'Копьё', icon: '🔱', base: { atk: 6, ls: 0.5 } },
    wand:   { name: 'Жезл', icon: '✨', base: { atk: 4, cdr: 2 } },
    // Новые виды (art — картинка похожего вида, пока нет своей)
    greatsword: { name: 'Двуручный меч', icon: '⚔️', base: { atk: 8, critDmg: 3 }, art: 'weapon_sword' },
    mace:   { name: 'Булава', icon: '🔨', base: { atk: 6, def: 1 }, art: 'weapon_hammer' },
    crossbow: { name: 'Арбалет', icon: '🏹', base: { atk: 6, critDmg: 4 }, art: 'weapon_bow' },
    claws:  { name: 'Когти', icon: '🐾', base: { atk: 4, aspd: 3, ls: 0.5 }, art: 'weapon_daggers' },
    orb:    { name: 'Сфера', icon: '🔮', base: { atk: 4, skill: 5 }, art: 'weapon_wand' },
    scythe: { name: 'Коса', icon: '☠️', base: { atk: 6, ls: 1 }, art: 'weapon_spear' },
    scepter:{ name: 'Скипетр', icon: '🔱', base: { atk: 4, skill: 3, cdr: 1 }, art: 'weapon_wand' },
  },
  helm: {
    cap:    { name: 'Кожаный капюшон', icon: '🎩', base: { hp: 10, ms: 1 } },
    helmet: { name: 'Железный шлем', icon: '⛑️', base: { hp: 14, def: 1.5 } },
    circlet:{ name: 'Обруч мага', icon: '👑', base: { hp: 8, skill: 2.5 } },
    hood:   { name: 'Капюшон тени', icon: '🥷', base: { hp: 9, crit: 1.5 } },
    horned: { name: 'Рогатый шлем', icon: '⛑️', base: { hp: 12, critDmg: 3 }, art: 'helm_helmet' },
    bandana:{ name: 'Повязка следопыта', icon: '🎩', base: { hp: 9, aspd: 1.5 }, art: 'helm_cap' },
    crown:  { name: 'Венец мудреца', icon: '👑', base: { hp: 7, cdr: 1.5 }, art: 'helm_circlet' },
  },
  armor: {
    leather:{ name: 'Кожаная куртка', icon: '🦺', base: { hp: 25, def: 2 } },
    chain:  { name: 'Кольчуга', icon: '⛓️', base: { hp: 30, def: 3 } },
    plate:  { name: 'Латы', icon: '🛡️', base: { hp: 40, def: 4 } },
    robe:   { name: 'Мантия', icon: '🥻', base: { hp: 20, skill: 3 } },
    cloak:  { name: 'Плащ теней', icon: '🧥', base: { hp: 20, ms: 2 } },
    scale:  { name: 'Чешуйчатый доспех', icon: '🐉', base: { hp: 35, def: 3 } },
    brigandine: { name: 'Бригантина', icon: '🛡️', base: { hp: 34, def: 2.5, atkP: 1 }, art: 'armor_chain' },
    studded:{ name: 'Клёпаная кожа', icon: '🦺', base: { hp: 24, crit: 1.5 }, art: 'armor_leather' },
    vestment: { name: 'Риза', icon: '🥻', base: { hp: 22, cdr: 1.5 }, art: 'armor_robe' },
  },
  gloves: {
    bracers:{ name: 'Наручи', icon: '🧤', base: { atk: 2, def: 1 } },
    grips:  { name: 'Перчатки ловкача', icon: '🧤', base: { atk: 1.5, aspd: 2.5 } },
    gauntlet:{ name: 'Латные рукавицы', icon: '🥊', base: { atk: 2.5, critDmg: 3 } },
    silk:   { name: 'Шёлковые перчатки', icon: '🧤', base: { atk: 1, cdr: 1.5 } },
    leatherGl: { name: 'Кожаные перчатки', icon: '🧤', base: { atk: 2, crit: 1 }, art: 'gloves_grips' },
    runeGl: { name: 'Рунные перчатки', icon: '🧤', base: { atk: 1, skill: 2 }, art: 'gloves_silk' },
  },
  boots: {
    boots:  { name: 'Походные сапоги', icon: '🥾', base: { hp: 10, ms: 3 } },
    greaves:{ name: 'Латные поножи', icon: '🦿', base: { hp: 16, def: 1.5 } },
    sandals:{ name: 'Сандалии странника', icon: '🩴', base: { hp: 8, ms: 2, cdr: 1 } },
    stalker:{ name: 'Сапоги следопыта', icon: '🥾', base: { hp: 9, ms: 2, aspd: 1 }, art: 'boots_boots' },
    ironBoots: { name: 'Железные сапоги', icon: '🦿', base: { hp: 18, ms: 1 }, art: 'boots_greaves' },
    slippers: { name: 'Туфли чародея', icon: '🩴', base: { hp: 7, skill: 2 }, art: 'boots_sandals' },
  },
  ring: {
    ringPow:{ name: 'Кольцо силы', icon: '💍', base: { atk: 2, critDmg: 3 } },
    ringAgi:{ name: 'Кольцо ловкости', icon: '💍', base: { crit: 2, aspd: 2 } },
    ringWind:{ name: 'Кольцо ветра', icon: '💍', base: { ms: 2, aspd: 2 } },
    bracer: { name: 'Браслет удачи', icon: '🧿', base: { crit: 1.5, critDmg: 3 } },
    ringLife: { name: 'Кольцо жизни', icon: '💍', base: { hp: 12, hpP: 1.5 }, art: 'ring_ringPow' },
    ringMind: { name: 'Перстень мудреца', icon: '💍', base: { skill: 3, cdr: 1 }, art: 'ring_ringWind' },
    ringBlood:{ name: 'Кольцо вампира', icon: '💍', base: { atk: 1.5, ls: 1 }, art: 'ring_ringAgi' },
    ringGuard:{ name: 'Кольцо стража', icon: '💍', base: { hp: 8, def: 1.5 }, art: 'ring_ringPow' },
    ringStar: { name: 'Звёздный перстень', icon: '💍', base: { crit: 1.5, critDmg: 4 }, art: 'ring_ringAgi' },
  },
  amulet: {
    amuLife:{ name: 'Амулет жизни', icon: '📿', base: { hp: 20 } },
    amuMind:{ name: 'Амулет мудрости', icon: '📿', base: { skill: 3, cdr: 1 } },
    amuBlood:{ name: 'Амулет крови', icon: '🩸', base: { hp: 10, ls: 1 } },
    amuFury: { name: 'Амулет ярости', icon: '📿', base: { atk: 2, crit: 1.5 }, art: 'amulet_amuBlood' },
    amuWind: { name: 'Амулет ветра', icon: '📿', base: { ms: 2, aspd: 2 }, art: 'amulet_amuMind' },
    amuGuard:{ name: 'Оберег стража', icon: '📿', base: { hp: 15, def: 2 }, art: 'amulet_amuLife' },
    amuStar: { name: 'Звёздный кулон', icon: '📿', base: { critDmg: 6, crit: 1 }, art: 'amulet_amuMind' },
    amuGold: { name: 'Кулон торговца', icon: '🪙', base: { hp: 14, def: 1 }, art: 'amulet_amuLife' },
  },
  // Плащ (всем классам), пояс (по типу брони), серьги (всем)
  cloak: {
    travelCloak: { name: 'Дорожный плащ', icon: '🧥', base: { hp: 12, ms: 2 } },
    battleCloak: { name: 'Боевой плащ', icon: '🧥', base: { hp: 16, def: 1.5 } },
    duskCloak:   { name: 'Плащ сумерек', icon: '🧥', base: { hp: 9, crit: 1.5, aspd: 1.5 } },
    mageCloak:   { name: 'Плащ чародея', icon: '🧥', base: { hp: 8, skill: 3 } },
  },
  belt: {
    warBelt:     { name: 'Боевой пояс', icon: '🎗️', base: { hp: 14, def: 1 } },
    leatherBelt: { name: 'Кожаный пояс', icon: '🎗️', base: { hp: 10, aspd: 1.5 } },
    pouchBelt:   { name: 'Пояс с подсумками', icon: '🎗️', base: { hp: 11, ms: 1.5 } },
    sash:        { name: 'Кушак мага', icon: '🎗️', base: { hp: 8, skill: 2.5 } },
  },
  earring: {
    earRuby:  { name: 'Серьги с рубином', icon: '💎', base: { atk: 1.5, critDmg: 3 } },
    earPearl: { name: 'Жемчужные серьги', icon: '💎', base: { hp: 10, cdr: 1 } },
    earMoon:  { name: 'Лунные серьги', icon: '💎', base: { skill: 2, crit: 1 } },
    earWind:  { name: 'Серьги ветра', icon: '💎', base: { ms: 1.5, aspd: 1.5 } },
  },
  // Сумка: не даёт статов, добавляет места в инвентаре (BAG_SLOTS по редкости). Редкая и дорогая
  bag: {
    bag: { name: 'Сумка', icon: '🎒', base: {}, art: 'slot_bag',
      rarNames: { common: 'Холщовая котомка', rare: 'Дорожная сумка', epic: 'Рюкзак искателя', legendary: 'Сума гномьего торговца', ancient: 'Сума древних', mythic: 'Бездонная сума', eternal: 'Вечная сума' } },
  },
  rune: {
    fury:   { name: 'Руна ярости', icon: '🔴', base: { atkP: 3 } },
    life:   { name: 'Руна жизни', icon: '🟢', base: { hpP: 3 } },
    edge:   { name: 'Руна остроты', icon: '🟠', base: { crit: 2 } },
    haste:  { name: 'Руна скорости', icon: '🟡', base: { aspd: 3 } },
    blood:  { name: 'Руна крови', icon: '🩸', base: { ls: 1 } },
    wisdom: { name: 'Руна мудрости', icon: '🔵', base: { skill: 4 } },
    time:   { name: 'Руна времени', icon: '⏳', base: { cdr: 2 } },
    stone:  { name: 'Руна стойкости', icon: '⚫', base: { def: 2 } },
    wind:   { name: 'Руна ветра', icon: '⚪', base: { ms: 2 } },
    fortune:{ name: 'Руна удачи', icon: '🟣', base: { crit: 1, critDmg: 4 } },
  },
};

// ---------- Комплекты ----------
// Предметы комплекта сильнее обычных: базовые статы ×1.2 и класс-специфичный упор.
// Бонусы: 2 / 4 / 7 надетых вещей (только герой своего класса); в мирах II и III бонусы ×1.3 / ×1.6.
const SET_KIT = {
  warrior: {
    names: ['Дикого вождя', 'Пепельного берсерка', 'Громовержца'],
    pieces: { weapon: ['Двуручная секира', '🪓', { atk: 8, critDmg: 5 }], helm: ['Рогатый шлем', '⛑️', { hp: 15, atkP: 1 }], armor: ['Доспех из шкур', '🦺', { hp: 34, def: 2.5 }],
      gloves: ['Боевые рукавицы', '🥊', { atk: 3, critDmg: 3 }], boots: ['Сапоги натиска', '🥾', { hp: 12, ms: 2.5 }], ring: ['Кольцо ярости', '💍', { atk: 2.5, ls: 0.5 }], amulet: ['Клык вожака', '🦷', { hp: 14, critDmg: 4 }] },
    bonus: [[2, { atkP: 8 }], [4, { ls: 4, hpP: 10 }], [7, { atkP: 20, critDmg: 30 }]],
  },
  knight: {
    names: ['Стального обета', 'Чёрного бастиона', 'Небесного легиона'],
    pieces: { weapon: ['Рыцарский меч', '⚔️', { atk: 7, hp: 10 }], helm: ['Закрытый шлем', '⛑️', { hp: 18, def: 2 }], armor: ['Полные латы', '🛡️', { hp: 48, def: 5 }],
      gloves: ['Латные перчатки', '🧤', { atk: 2, def: 1.5 }], boots: ['Поножи стража', '🦿', { hp: 18, def: 1.5 }], ring: ['Печать ордена', '💍', { hp: 10, def: 1 }], amulet: ['Знак обета', '🎖️', { hp: 20, atkP: 1 }] },
    bonus: [[2, { def: 6 }], [4, { hpP: 15 }], [7, { def: 10, atkP: 12, hpP: 15 }]],
  },
  rogue: {
    names: ['Ночного ветра', 'Безмолвной гильдии', 'Звёздного клинка'],
    pieces: { weapon: ['Парные клинки', '🔪', { atk: 5, aspd: 5, crit: 1 }], helm: ['Маска убийцы', '🎭', { hp: 10, crit: 2 }], armor: ['Кожаный плащ', '🧥', { hp: 24, ms: 2.5 }],
      gloves: ['Перчатки карманника', '🧤', { atk: 2, aspd: 3 }], boots: ['Бесшумные сапоги', '🥾', { hp: 10, ms: 3.5 }], ring: ['Кольцо тени', '💍', { crit: 2.5, critDmg: 3 }], amulet: ['Медальон гильдии', '📿', { hp: 10, crit: 2 }] },
    bonus: [[2, { crit: 6 }], [4, { aspd: 12 }], [7, { critDmg: 40, atkP: 12 }]],
  },
  hunter: {
    names: ['Лесного следопыта', 'Пепельного ловчего', 'Соколиного ока'],
    pieces: { weapon: ['Длинный лук', '🏹', { atk: 6, crit: 2.5 }], helm: ['Капюшон следопыта', '🎩', { hp: 11, crit: 1.5 }], armor: ['Куртка ловчего', '🦺', { hp: 28, ms: 2 }],
      gloves: ['Наручи лучника', '🧤', { atk: 2, aspd: 2.5 }], boots: ['Сапоги охотника', '🥾', { hp: 11, ms: 3 }], ring: ['Кольцо меткости', '💍', { crit: 2, atk: 1.5 }], amulet: ['Коготь зверя', '🦷', { hp: 12, aspd: 2 }] },
    bonus: [[2, { atkP: 8 }], [4, { crit: 6, ms: 6 }], [7, { aspd: 15, critDmg: 30 }]],
  },
  elemental: {
    names: ['Ученика стихий', 'Огненной Бездны', 'Архимага бурь'],
    pieces: { weapon: ['Посох стихий', '🪄', { atk: 6, skill: 5 }], helm: ['Обруч стихий', '👑', { hp: 9, skill: 3 }], armor: ['Мантия стихий', '🥻', { hp: 24, skill: 4 }],
      gloves: ['Перчатки чародея', '🧤', { atk: 1.5, cdr: 2 }], boots: ['Туфли левитации', '🩴', { hp: 9, ms: 2, cdr: 1 }], ring: ['Кольцо искр', '💍', { atk: 2, skill: 2 }], amulet: ['Сфера стихий', '🔮', { hp: 12, skill: 3 }] },
    bonus: [[2, { skill: 10 }], [4, { cdr: 8 }], [7, { skill: 25, atkP: 10 }]],
  },
  dark: {
    names: ['Могильщика', 'Кровавого ковена', 'Падшей звезды'],
    pieces: { weapon: ['Жезл костей', '☠️', { atk: 6, skill: 4, ls: 0.5 }], helm: ['Капюшон некроманта', '🥷', { hp: 10, skill: 3 }], armor: ['Роба ковена', '🥻', { hp: 26, ls: 1 }],
      gloves: ['Перчатки жнеца', '🧤', { atk: 2, ls: 0.8 }], boots: ['Сапоги склепа', '🥾', { hp: 11, ms: 2 }], ring: ['Перстень душ', '💍', { skill: 2.5, ls: 0.5 }], amulet: ['Череп-оберег', '💀', { hp: 14, skill: 2 }] },
    bonus: [[2, { skill: 8 }], [4, { ls: 5 }], [7, { skill: 20, hpP: 15, ls: 5 }]],
  },
  nature: {
    names: ['Древнего леса', 'Топей и корней', 'Небесной рощи'],
    pieces: { weapon: ['Посох друида', '🌿', { atk: 5, skill: 3, hp: 10 }], helm: ['Венец из ветвей', '🌱', { hp: 14, skill: 2 }], armor: ['Доспех из коры', '🌳', { hp: 38, def: 3 }],
      gloves: ['Перчатки травника', '🧤', { atk: 1.5, cdr: 1.5 }], boots: ['Сапоги из мха', '🥾', { hp: 14, ms: 2 }], ring: ['Кольцо семени', '💍', { hp: 10, skill: 2 }], amulet: ['Желудь жизни', '🌰', { hp: 22 }] },
    bonus: [[2, { hpP: 10 }], [4, { skill: 10, cdr: 5 }], [7, { hpP: 15, skill: 15, def: 6 }]],
  },
  holy: {
    names: ['Послушника', 'Пепельного пилигрима', 'Сияющего нимба'],
    pieces: { weapon: ['Скипетр света', '🔱', { atk: 5, skill: 4, cdr: 1 }], helm: ['Нимб-диадема', '😇', { hp: 12, cdr: 1.5 }], armor: ['Риза жреца', '🥻', { hp: 30, def: 2 }],
      gloves: ['Перчатки благословения', '🧤', { atk: 1.5, skill: 2 }], boots: ['Сандалии паломника', '🩴', { hp: 11, ms: 2.5 }], ring: ['Кольцо молитвы', '💍', { hp: 8, cdr: 1.5 }], amulet: ['Святой символ', '✝️', { hp: 18, skill: 2 }] },
    bonus: [[2, { hpP: 8 }], [4, { cdr: 8 }], [7, { skill: 20, def: 8, hpP: 12 }]],
  },
};
const SET_TIER_K = { 1: 1, 2: 1.3, 3: 1.6, 4: 1.9 };
const SETS = {}; // id → { id, cls, tier, name, bonus }
for (const cls of CLASS_ORDER) {
  const kit = SET_KIT[cls];
  for (const tier of [1, 2, 3]) {
    const id = `${cls}${tier}`;
    SETS[id] = { id, cls, tier, name: `Комплект ${kit.names[tier - 1]}`, short: kit.names[tier - 1],
      bonus: kit.bonus.map(([n, st]) => [n, Object.fromEntries(Object.entries(st).map(([k, v]) => [k, Math.round(v * SET_TIER_K[tier] * 10) / 10]))]) };
  }
  // Шаблоны предметов комплекта (по одному на слот и класс; мир задаёт предмет, а не шаблон)
  for (const slot of SET_SLOTS) {
    const [name, icon, base] = kit.pieces[slot];
    TEMPLATES[slot][`set_${cls}`] = { name, icon, base, setCls: cls };
  }
}
// Прежние классовые комплекты (24) больше не выдаются: вещи у игроков работают как раньше
for (const sid of Object.keys(SETS)) SETS[sid].old = true;

// ---------- Комплекты групп (11.12): 4 группы по 2 класса ----------
// I мир — 3 вещи (шлем, доспех, сапоги), бонусы за 2 и 3; II мир и дальше — 5 вещей, бонусы за 2, 4 и 5.
// Вещи комплекта носят оба класса группы, без ограничений по оружию и броне. Кольца и амулеты в комплекты не входят
const SET_GROUPS = {
  fighter:  { name: 'Бойцы',     classes: ['warrior', 'nature'],  kit: 'warrior',   weapon: ['Глефа', '🔱'],
    names: ['Лесного зверя', 'Пепельного берсерка', 'Громовержца', 'Ледяного ярла'] },
  defender: { name: 'Защитники', classes: ['knight', 'holy'],     kit: 'knight',    weapon: ['Боевой молот', '🔨'],
    names: ['Стального обета', 'Чёрного бастиона', 'Небесного легиона', 'Северной стены'] },
  agile:    { name: 'Ловкачи',   classes: ['rogue', 'hunter'],    kit: 'rogue',     weapon: ['Метательные клинки', '🗡️'],
    names: ['Ночного ветра', 'Безмолвной гильдии', 'Звёздного клинка', 'Снежной рыси'] },
  mage:     { name: 'Маги',      classes: ['elemental', 'dark'],  kit: 'elemental', weapon: ['Посох чародея', '🪄'],
    names: ['Ученика стихий', 'Кровавого ковена', 'Архимага бурь', 'Зимней вьюги'] },
};
const GROUP_ORDER = Object.keys(SET_GROUPS);
const groupOf = (cls) => GROUP_ORDER.find((g) => SET_GROUPS[g].classes.includes(cls)) || null;
const grpSlots = (tier) => (tier === 1 ? ['helm', 'armor', 'boots'] : ['weapon', 'helm', 'armor', 'gloves', 'boots']);
const GRP_SLOTS_ALL = ['weapon', 'helm', 'armor', 'gloves', 'boots'];
for (const g of GROUP_ORDER) {
  const G = SET_GROUPS[g], kit = SET_KIT[G.kit];
  for (const slot of GRP_SLOTS_ALL) {
    const [name, icon, base] = kit.pieces[slot];
    TEMPLATES[slot][`grp_${g}`] = slot === 'weapon' ? { name: G.weapon[0], icon: G.weapon[1], base, setGrp: g, setCls: g } : { name, icon, base, setGrp: g, setCls: g };
  }
  for (const tier of [1, 2, 3, 4]) {
    const id = `${g}${tier}`, b = kit.bonus, k = SET_TIER_K[tier];
    const sc = (st) => Object.fromEntries(Object.entries(st).map(([kk, v]) => [kk, Math.round(v * k * 10) / 10]));
    SETS[id] = { id, grp: g, classes: G.classes, tier, name: `Комплект ${G.names[tier - 1]}`, short: G.names[tier - 1], pieces: grpSlots(tier).length,
      bonus: tier === 1 ? [[2, sc(b[0][1])], [3, sc(b[1][1])]] : [[2, sc(b[0][1])], [4, sc(b[1][1])], [5, sc(b[2][1])]] };
  }
}
const setIdOf = (it) => {
  const t = TEMPLATES[it.cat] && TEMPLATES[it.cat][it.tpl];
  return t && t.setCls ? `${t.setCls}${it.tier}` : null;
};
// Короткий список обычных вещей (11.12): 28 видов (18.12: пояса — тяжёлый, лёгкий и тканевый, раньше был только лёгкий). Прежние виды у игроков остаются, но больше не создаются
const NEW_TPLS = {
  weapon: ['sword', 'hammer', 'daggers', 'bow', 'staff'], helm: ['helmet', 'hood', 'circlet'], armor: ['plate', 'leather', 'robe'],
  gloves: ['gauntlet', 'leatherGl', 'silk'], boots: ['greaves', 'stalker', 'slippers'], ring: ['ringPow', 'ringAgi', 'ringMind'],
  amulet: ['amuFury', 'amuLife', 'amuMind'], cloak: ['battleCloak'], belt: ['warBelt', 'leatherBelt', 'sash'], earring: ['earRuby'],
};
// Обычные шаблоны (без комплектов) — для случайной добычи и витрин
const plainTpls = (cat) => (NEW_TPLS[cat] || Object.keys(TEMPLATES[cat]).filter((k) => !TEMPLATES[cat][k].setCls)).filter((k) => TEMPLATES[cat][k]);

// ---------- Материалы, свитки, чертежи, расходники (стопки в pr.mats) ----------
// price — цена в лавке (если продаётся), buy — сколько даёт торговец при продаже ему.
const MATS = {};
const TIER_TAG = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const MAT_DEFS = [
  ['ore', ['Железная руда', 'Обсидиановый слиток', 'Небесное серебро', 'Ледяная сталь'], ['⛏️', '🪨', '🥈', '🧊'], '#c8b89a', 'Материал ковки мира {t}. Падает с монстров мира {t}.', 25, 5],
  ['ess', ['Пыль духов', 'Эссенция Бездны', 'Звёздная пыль', 'Эссенция пурги'], ['✨', '🟣', '🌟', '❄️'], '#8ad3ff', 'Магический материал мира {t}. Падает с монстров мира {t}, чаще с усиленных и редких.', 60, 12],
  ['core', ['Сердце леса', 'Демоническое сердце', 'Драконья чешуя', 'Сердце великана'], ['💚', '❤️‍🔥', '🐉', '💙'], '#ffb340', 'Редкий материал мира {t}: полубоссы, боссы и мировые боссы. В лавках не продаётся.', 0, 300],
];
for (const [base, names, icons, color, desc, price, buy] of MAT_DEFS) {
  for (const t of [1, 2, 3, 4]) {
    MATS[`${base}${t}`] = { name: names[t - 1], icon: icons[t - 1], color, tier: t, kind: 'mat', desc: desc.replaceAll('{t}', TIER_TAG[t]),
      price: price ? Math.round(price * TIER_MULT[t]) : 0, buy: Math.round(buy * TIER_MULT[t]) };
  }
}
// Свитки улучшения (для ковки на следующую редкость) — универсальные для всех миров
Object.assign(MATS, {
  scrollR: { name: 'Свиток подмастерья', icon: '📜', color: '#4da3ff', kind: 'scroll', to: 'rare', desc: 'Ковка: обычный → редкий. Падает с монстров везде.', price: 250, buy: 40 },
  scrollE: { name: 'Свиток мастера', icon: '📜', color: '#b86bff', kind: 'scroll', to: 'epic', desc: 'Ковка: редкий → эпический. Полубоссы и боссы, в мирах II–III — и обычные монстры.', price: 1800, buy: 250, limit: 2 },
  scrollL: { name: 'Свиток грандмастера', icon: '📜', color: '#ffb340', kind: 'scroll', to: 'legendary', desc: 'Ковка: эпический → легендарный. Боссы миров II–III и мировые боссы. В лавках не продаётся.', price: 0, buy: 1500 },
  scrollM: { name: 'Свиток легенды', icon: '📜', color: '#ff4d6a', kind: 'scroll', to: 'mythic', desc: 'Ковка: легендарный → мифический. Боссы мира III и мировые боссы. В лавках не продаётся.', price: 0, buy: 6000 },
});
// Чертежи комплектов: падают только в «своём» данже
for (const [id, s] of Object.entries(SETS)) {
  MATS[`bp_${id}`] = { name: `Чертёж: ${s.short}`, icon: '🗺️', color: '#ffd36a', kind: 'blueprint', set: id, tier: s.tier,
    desc: `Превращает эпический или лучший предмет мира ${TIER_TAG[s.tier]} в вещь «${s.name}» того же слота и редкости.`, price: 0, buy: 400 * TIER_MULT[s.tier] };
}
// Осколки вещей: разбор эпической и лучшей вещи даёт 1 осколок её редкости и мира. Осколки личные (не продаются,
// не передаются) — из них в кузнице куют новую вещь той же редкости любого слота и класса (SHARD_CRAFT), и она уже свободная
const SHARD_RAR = { epic: ['shardE', 'Эпический осколок', '#b86bff', '🔮'], legendary: ['shardL', 'Легендарный осколок', '#ffb340', '🔶'], ancient: ['shardA', 'Древний осколок', '#2fe0c6', '💠'], mythic: ['shardM', 'Мифический осколок', '#ff4d6a', '❤️‍🔥'] };
for (const [rar, [id, name, color, icon]] of Object.entries(SHARD_RAR)) {
  for (const t of [1, 2, 3, 4]) if (!(rar === 'mythic' && t === 1)) MATS[`${id}${t}`] = { name: `${name} ${TIER_TAG[t]}`, icon, color, tier: t, kind: 'shard', rar, personal: true,
    desc: `Остаётся от разбора ${{ epic: 'эпической', legendary: 'легендарной', ancient: 'древней' }[rar] || 'мифической'} вещи мира ${TIER_TAG[t]}. В кузнице мира ${TIER_TAG[t]} из осколков куют новую вещь той же редкости — любого слота и класса, и её уже можно продать. Личный: не продаётся и не передаётся.`, price: 0, buy: 0 };
}
const shardOf = (rar, t) => (SHARD_RAR[rar] && MATS[`${SHARD_RAR[rar][0]}${t}`] ? `${SHARD_RAR[rar][0]}${t}` : null); // мификов I мира не куют — их осколков нет
// Ковка из осколков: осколки × 2 + материалы мира + золото (× мир). Успех 100%, свойства — случайные
// Материалы — не меньше, чем даёт разбор двух вещей: ковка «съедает» всё, что дал разбор, и ещё сверху
const SHARD_CRAFT = {
  epic:      { shards: 4, ore: 24,  ess: 12, core: 0,  gold: 600 },
  legendary: { shards: 4, ore: 60,  ess: 32, core: 4,  gold: 2500 },
  ancient:   { shards: 3, ore: 100, ess: 50, core: 6,  gold: 5000 },
  mythic:    { shards: 2, ore: 160, ess: 80, core: 10, gold: 10000 },
};
function shardCraftCost(rar, t) {
  const c = SHARD_CRAFT[rar];
  if (!c || ![1, 2, 3, 4].includes(t) || (rar === 'mythic' && t < 2)) return null; // мифики — со второго мира
  const need = { [shardOf(rar, t)]: c.shards, [`ore${t}`]: c.ore, [`ess${t}`]: c.ess };
  if (c.core) need[`core${t}`] = c.core;
  return { need, gold: Math.round(c.gold * TIER_MULT[t]) };
}
// Камень удачи: +10% к шансу ковки за штуку, до 3 камней на одну ковку (сгорает и при удаче, и при неудаче)
const LUCK_STONE = { per: 0.1, max: 3, cap: 0.95 };

// ---------- Новая ковка (12.12): ресурсы данжей, чертежи вещей, постоянные рецепты ----------
// Ресурсы данжей: по 2 на данж (обычный — со всех монстров данжа, редкий — с полубосса и босса). Падают только в своём данже
const DG_RES = {
  1: [['Гоблинская медь', '🟢', 'Тотем шамана', '🗿'], ['Клык варга', '🦷', 'Перо грифона', '🪶'], ['Могильный прах', '⚱️', 'Осколок короны скелета', '👑'],
    ['Орочья сталь', '🔩', 'Бивень вождя', '🦴'], ['Рунный камень', '🪨', 'Осколок титана', '🌋'], ['Драконья скорлупа', '🥚', 'Пламенная чешуйка', '🔥']],
  2: [['Болотная смола', '🟤', 'Чернила кракена', '🦑'], ['Адский рог', '😈', 'Звено цепи цербера', '⛓️'], ['Теневой саван', '🌫️', 'Филактерия лича', '💀'],
    ['Проклятое железо', '⚙️', 'Печать демона', '🔴'], ['Осколок души', '👻', 'Глаз Бездны', '👁️'], ['Пепельная чешуя', '🌑', 'Коготь древнего дракона', '🐲']],
  3: [['Облачный пух', '☁️', 'Перо феникса', '🪶'], ['Ветряной камень', '🌀', 'Осколок нимба', '😇'], ['Хрустальная друза', '💎', 'Глаз горгоны', '🐍'],
    ['Грозовое стекло', '⚡', 'Осколок короны хаоса', '👑'], ['Ночной шёлк', '🧵', 'Звёздный клык', '⭐'], ['Небесный янтарь', '🟡', 'Глаз небесного дракона', '🔵']],
  4: [['Мёрзлая хвоя', '🌲', 'Клык вожака йети', '🦷'], ['Пещерный лёд', '🧊', 'Хрустальное яйцо', '🥚'], ['Курганное серебро', '🪙', 'Корона зимнего короля', '👑'],
    ['Белая кора', '🪵', 'Сердцевина древня', '🌳'], ['Рунная плита', '🪨', 'Печать ярла', '🔱'], ['Змеиная чешуя', '🔹', 'Глаз ледяного змея', '🔵']],
};
const DG_NAMES = {
  1: ['Гоблинская опушка', 'Волчья чаща', 'Старое кладбище', 'Орочий лагерь', 'Дикие холмы', 'Логово дракончика'],
  2: ['Пепельные топи', 'Клыки Бездны', 'Склепы теней', 'Крепость падших', 'Разлом душ', 'Гнездо пепельного змея'],
  3: ['Облачные луга', 'Ветреные утёсы', 'Хрустальные руины', 'Бастион бурь', 'Звёздные острова', 'Трон небесного дракона'],
  4: ['Заметённый тракт', 'Ледяные пещеры', 'Курганы зимних королей', 'Белая чаща', 'Цитадель великанов', 'Логово ледяного змея'],
};
const resId = (t, i, rare = false) => `dr${rare ? 'r' : ''}${t}_${i}`;
for (const [t, list] of Object.entries(DG_RES)) {
  list.forEach(([n1, i1, n2, i2], i) => {
    const dg = DG_NAMES[t][i];
    MATS[resId(+t, i)] = { name: n1, icon: i1, color: '#9ad0a0', tier: +t, kind: 'res', dg: i, desc: `Ресурс для ковки по чертежам. Падает со всех монстров данжа «${dg}».`, price: 0, buy: Math.round(15 * TIER_MULT[t]) };
    MATS[resId(+t, i, true)] = { name: n2, icon: i2, color: '#ffb340', tier: +t, kind: 'res', dg: i, rareRes: true, desc: `Редкий ресурс для ковки по чертежам. Падает с полубосса и босса данжа «${dg}».`, price: 0, buy: Math.round(120 * TIER_MULT[t]) };
  });
}
// Какие редкости куются по чертежам в каком мире
const BP_RAR = { 1: ['common', 'rare'], 2: ['epic', 'legendary'], 3: ['ancient'], 4: ['mythic'] };
const BP_TIER = { common: 1, rare: 1, epic: 2, legendary: 2, ancient: 3, mythic: 4 };
// Рецепт по редкости: видов ресурсов, штук обычного, штук редкого, золото (× цены мира), шанс
const BP_RECIPE = {
  common:    { kinds: 4, n: 3,  r: 0, gold: 100,   chance: 1 },
  rare:      { kinds: 5, n: 5,  r: 0, gold: 400,   chance: 0.9 },
  epic:      { kinds: 6, n: 8,  r: 1, gold: 1500,  chance: 0.75 },
  legendary: { kinds: 7, n: 12, r: 2, gold: 5000,  chance: 0.6 },
  ancient:   { kinds: 8, n: 15, r: 2, gold: 9000,  chance: 0.5 },
  mythic:    { kinds: 9, n: 20, r: 3, gold: 20000, chance: 0.4 },
};
// Осколок в рецепте: от разбора вещи на ступень ниже (легендарная — эпический осколок II мира и т. д.)
const BP_SHARD = { legendary: 'shardE2', ancient: 'shardL2', mythic: 'shardA3' };
const bpId = (cat, tpl, rar) => `bpi_${cat}_${tpl}_${rar}`;
// Вещи мира для чертежей: 26 обычных видов + вещи комплектов 4 групп (I мир — 3 слота, II+ — 5)
function bpItems(t) {
  const out = [];
  for (const [cat, tpls] of Object.entries(NEW_TPLS)) for (const tpl of tpls) if (TEMPLATES[cat][tpl]) out.push({ cat, tpl, set: false });
  for (const g of GROUP_ORDER) for (const slot of grpSlots(t)) out.push({ cat: slot, tpl: `grp_${g}`, set: true, grp: g });
  return out;
}
const RAR_GEN = { common: 'обычной', rare: 'редкой', epic: 'эпической', legendary: 'легендарной', ancient: 'древней', mythic: 'мифической' };
for (const t of [1, 2, 3, 4]) for (const rar of BP_RAR[t]) for (const b of bpItems(t)) {
  const T = TEMPLATES[b.cat][b.tpl];
  // Чертёж вещи комплекта — видно сразу: «Чертёж комплекта» в названии и строка о комплекте и классах в описании
  const G = b.set ? SET_GROUPS[b.grp] : null, gTxt = G ? ` Вещь комплекта «${G.names[t - 1]}» (${G.name}: ${G.classes.map((c) => CLASSES[c].name).join(', ')}) — несколько вещей одного комплекта дают его бонусы.` : ' Обычная вещь, не из комплекта.';
  MATS[bpId(b.cat, b.tpl, rar)] = { name: `${G ? 'Чертёж комплекта' : 'Чертёж'}: ${T.name}`, icon: '📜', color: ITEM_RARITIES[rar].color, tier: t, kind: 'bp', cat: b.cat, tpl: b.tpl, rar, set: b.set,
    desc: `По нему в кузнице мира ${TIER_TAG[t]} куют ${RAR_GEN[rar]} вещь «${T.name}».${gTxt} При неудаче чертёж остаётся.`, price: 0, buy: Math.round({ common: 20, rare: 80, epic: 300, legendary: 1200, ancient: 3000, mythic: 6000 }[rar] * TIER_MULT[t]) };
}
const BP_LIST = Object.keys(MATS).filter((k) => MATS[k].kind === 'bp');
// Случайный чертёж мира: rar — редкость, set — вещь комплекта, cls — 50% под класс героя
function rollBlueprint(t, rar, set = false, cls = null, strict = false) {
  let list = BP_LIST.filter((k) => MATS[k].tier === t && MATS[k].rar === rar && MATS[k].set === set);
  if (cls && (strict || Math.random() < 0.5)) {
    const mine = list.filter((k) => (set ? TEMPLATES[MATS[k].cat][MATS[k].tpl].setGrp === groupOf(cls) : canWearTpl(MATS[k].cat, MATS[k].tpl, cls)));
    if (mine.length) list = mine;
  }
  return list.length ? pick(list) : null;
}
// Постоянный рецепт чертежа: состав выбирается «случайно», но всегда один и тот же для этой вещи (зерно — id чертежа)
const seeded = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
const BP_CACHE = new Map();
function bpRecipe(id) {
  if (BP_CACHE.has(id)) return BP_CACHE.get(id);
  const B = MATS[id];
  if (!B || B.kind !== 'bp') return null;
  const R = BP_RECIPE[B.rar], t = B.tier, rnd = seeded(id);
  const take = (arr, k) => { const a = [...arr], out = []; while (out.length < k && a.length) out.push(a.splice(Math.floor(rnd() * a.length), 1)[0]); return out; };
  const need = { [`ore${t}`]: R.n, [`ess${t}`]: R.n };
  let kinds = R.kinds + (B.set ? 1 : 0) - 2;
  if (R.r && ['legendary', 'ancient', 'mythic'].includes(B.rar)) { need[`core${t}`] = R.r; if (MATS[BP_SHARD[B.rar]]) need[BP_SHARD[B.rar]] = 1; kinds -= 2; }
  const own = [0, 1, 2, 3, 4, 5];
  if (B.rar === 'epic' || B.rar === 'ancient' || B.rar === 'mythic') { const [i] = take(own, 1); need[resId(t, i, true)] = R.r; kinds--; } // редкий ресурс своего мира
  const low = B.rar === 'ancient' || B.rar === 'mythic' ? 2 : RAR_RANK[B.rar] >= 2 ? 1 : 0; // ресурсы младших миров
  for (let k = 0; k < low && kinds > 0; k++) { const lt = t - 1 - (k % Math.max(1, t - 1)); if (lt >= 1 && DG_RES[lt]) { need[resId(lt, Math.floor(rnd() * 6))] = R.n; kinds--; } }
  for (const i of take(own.filter((i) => !need[resId(t, i)]), kinds)) need[resId(t, i)] = R.n;
  const r = { id, need, gold: Math.round(R.gold * TIER_MULT[t]), chance: R.chance, tier: t, rar: B.rar, cat: B.cat, tpl: B.tpl, set: B.set };
  BP_CACHE.set(id, r);
  return r;
}
// Улучшение умений героя (server/meta.js → skillUp): только с полубоссов, боссов и мировых боссов, в лавках не продаются
MATS.dust = { name: 'Волшебная пыль', icon: '✨', color: '#c99bff', kind: 'mat', desc: 'Улучшение умений героя. Падает с полубоссов (редко), боссов данжей и мировых боссов. В лавках не продаётся.', price: 0, buy: 300 };
MATS.skillCrystal = { name: 'Кристалл мастерства', icon: '💠', color: '#ff7ad9', kind: 'mat', desc: 'Нужен, чтобы поднять умение на 10, 20, 30 и 40 уровень. Редко падает с боссов данжей и мировых боссов.', price: 0, buy: 1500 };
// Сколько стоит поднять умение с уровня L на L+1 и насколько оно сильнее на уровне L
const SKILL_UP = { per: 0.03 };
const skillUpCost = (L) => ({ dust: 1 + Math.floor(L / 3), skillCrystal: (L + 1) % 10 === 0 ? (L + 1) / 10 : 0, gold: 525 * L }); // золото ×3,5 к прежнему
const skillMul = (L) => 1 + SKILL_UP.per * (Math.max(1, L) - 1);
MATS.luckStone = { name: 'Камень удачи', icon: '🔷', color: '#5ad8ff', kind: 'mat', desc: 'Кладётся в кузнице к рецепту: +10% к шансу успешной ковки (до 3 камней). Редко падает с полубоссов, боссов и мировых боссов.', price: 0, buy: 500 };
MATS.sealTicket = { name: 'Печать испытания', icon: '🎟️', color: '#c080ff', kind: 'mat', desc: 'Билет в Чертог трёх печатей: нужен каждому в группе (от 3 героев), сгорает при входе. Падает с мировых боссов (25%) и боссов данжей (10%), продаётся в магазине.', price: 0, buy: 0 };
// Расходники
Object.assign(MATS, {
  potHp: { name: 'Зелье здоровья', icon: '🧪', color: '#ff6a6a', kind: 'potion', heal: 0.15, desc: 'Сразу восстанавливает 15% здоровья. Раз в 8 с.', price: 90, buy: 6 },
  potHp2: { name: 'Большое зелье здоровья', icon: '⚗️', color: '#ff3a3a', kind: 'potion', heal: 0.35, desc: 'Сразу восстанавливает 35% здоровья. Раз в 8 с. Сильнее — у Алхимика.', price: 360, buy: 24 },
  potRes: { name: 'Зелье энергии', icon: '🫙', color: '#5a9aff', kind: 'potion', res: 0.5, desc: 'Восстанавливает 50% маны, энергии или ярости. Раз в 8 с.', price: 150, buy: 8 },
  // Эликсиры за золото (лавка эликсиров): 30 минут, сгорают при гибели
  elxAtk: { name: 'Эликсир силы', icon: '🍷', color: '#ff8a5a', kind: 'elixir', buff: 'atk', desc: '+4% урона на 30 минут.', price: 900, buy: 120 },
  elxDef: { name: 'Эликсир стойкости', icon: '🛡️', color: '#c8d8e8', kind: 'elixir', buff: 'def', desc: '+3% защиты и +4% здоровья на 30 минут.', price: 900, buy: 120 },
  elxAgi: { name: 'Эликсир ловкости', icon: '🌀', color: '#7ad8a0', kind: 'elixir', buff: 'agi', desc: '+4% скорости атаки и +2% шанса крита на 30 минут.', price: 900, buy: 120 },
  elxMind: { name: 'Эликсир мудрости', icon: '🔮', color: '#b88aff', kind: 'elixir', buff: 'mind', desc: '+5% силы умений и −2% перезарядки на 30 минут.', price: 900, buy: 120 },
  elxXp: { removed: true, name: 'Эликсир опыта', icon: '📘', color: '#8ad3ff', kind: 'elixir', buff: 'xp', desc: '+20% опыта на 30 минут.', price: 1200, buy: 150 },
  elxLuck: { removed: true, name: 'Эликсир удачи', icon: '🍀', color: '#7dff8a', kind: 'elixir', buff: 'luck', desc: 'Предметы и материалы падают на 15% чаще 30 минут.', price: 1500, buy: 180 },
  elxWind: { name: 'Эликсир ветра', icon: '🪶', color: '#bfe8ff', kind: 'elixir', buff: 'wind', desc: '+5% скорости бега на 30 минут.', price: 800, buy: 100 },
  elxVamp: { name: 'Эликсир вампира', icon: '🩸', color: '#d0304a', kind: 'elixir', buff: 'vamp', desc: '1% нанесённого урона лечит героя, 30 минут.', price: 1300, buy: 160 },
  elxFury: { name: 'Эликсир ярости', icon: '💢', color: '#ff5a2a', kind: 'elixir', buff: 'fury', desc: '+8% критического урона на 30 минут.', price: 1100, buy: 140 },
  elxGold: { removed: true, name: 'Эликсир богатства', icon: '🪙', color: '#ffd36a', kind: 'elixir', buff: 'gold', desc: '+40% золота с монстров на 30 минут.', price: 600, buy: 130 },
  // Великие эликсиры (Telegram Stars или GRAM, магазин): 1 час, сильнее обычных; действуют вместе с ними
  elxXp2: { name: 'Великий эликсир опыта', icon: '📗', color: '#4dffb0', kind: 'elixir', buff: 'xp2', mins: 60, desc: '+20% опыта на 1 час.', price: 0, buy: 0 },
  elxLuck2: { name: 'Великий эликсир удачи', icon: '☘️', color: '#3aff6a', kind: 'elixir', buff: 'luck2', mins: 60, desc: 'Предметы и материалы падают на 30% чаще 1 час.', price: 0, buy: 0 },
  elxGold2: { name: 'Великий эликсир богатства', icon: '💰', color: '#ffd36a', kind: 'elixir', buff: 'gold2', mins: 60, desc: '+50% золота с монстров на 1 час.', price: 0, buy: 0 },
  elxHero: { name: 'Эликсир героя', icon: '👑', color: '#ffb340', kind: 'elixir', buff: 'hero', mins: 60, desc: '+15% урона, +15% здоровья, +5% крита и +10% скорости атаки на 1 час.', price: 0, buy: 0 },
  elxTitan: { name: 'Эликсир титана', icon: '🗿', color: '#c8b89a', kind: 'elixir', buff: 'titan', mins: 60, desc: '+15% защиты, +25% здоровья и 2% вампиризма на 1 час.', price: 0, buy: 0 },
  tpScroll: { name: 'Свиток возвращения', icon: '🌀', color: '#5fd1c8', kind: 'scrollTp', desc: 'Мгновенно переносит в город текущего мира.', price: 60, buy: 10 },
  // Платные ларцы (Telegram Stars) — открываются в сумке, мир берётся по месту открытия
  kitSmith: { name: 'Сундук кузнеца', icon: '🧰', color: '#ffd36a', kind: 'chest', desc: '45 руды, 23 эссенции, 10 ресурсов данжей и 1 редкий ресурс мира, где вы его открыли.', price: 0, buy: 0 },
  chestSet: { name: 'Ларец мастера', icon: '🎁', color: '#ffb340', kind: 'chest', desc: 'Чертёж вещи комплекта вашего класса и ресурсы данжей к нему — мира, где вы открыли ларец. Младшая редкость мира, 15% — старшая.', price: 0, buy: 0 },
  chestLegend: { name: 'Ларец грандмастера', icon: '👑', color: '#ff4d6a', kind: 'chest', desc: 'Чертёж старшей редкости, 3 редких ресурса данжей и 2 редких материала мира, где вы его открыли.', price: 0, buy: 0 },
  // Новая ковка (12.12): награды вместо свитков — открываются в сумке, мир берётся по месту открытия
  chestWander: { name: 'Ларец странника', icon: '🧳', color: '#9ad0a0', kind: 'chest', desc: '5 ресурсов данжей мира, где вы его открыли; с шансом 25% — ещё редкий ресурс.', price: 0, buy: 0 },
  // Профессии (13.12): смена выбранной ветки с сохранением уровня ремесла (Дом ремёсел), за ⭐ или GRAM
  // Травы (16.12): собирают на точках «Лунные травы» в городах и данжах; из них Алхимик варит зелья и эликсиры
  moonLeaf: { name: 'Лунный лист', icon: '🍃', color: '#bcd8ff', kind: 'herb', desc: 'Трава с точек сбора «Лунные травы». Алхимик варит из неё зелья здоровья и энергии и Эликсир мудрости.', price: 0, buy: 10 },
  fireBloom: { name: 'Огнецвет', icon: '🌺', color: '#ff7a3a', kind: 'herb', desc: 'Трава с точек сбора «Лунные травы». Алхимик варит из неё эликсиры силы, ярости и ловкости.', price: 0, buy: 10 },
  bloodRoot: { name: 'Кровяной корень', icon: '🫚', color: '#d0304a', kind: 'herb', desc: 'Трава с точек сбора «Лунные травы». Алхимик варит из неё эликсиры стойкости и вампира.', price: 0, buy: 10 },
  // Повар (16.12): ингредиенты и блюда. Еда — свой баф на 1 час, отдельно от эликсиров, при гибели не пропадает
  meat: { name: 'Мясо зверя', icon: '🥩', color: '#e06a5a', kind: 'ingr', desc: 'Ингредиент для повара. Падает с монстров данжей.', price: 0, buy: 8 },
  mushroom: { name: 'Лесные грибы', icon: '🍄', color: '#c89a6a', kind: 'ingr', desc: 'Ингредиент для повара. Иногда растут у точек «Лунные травы» — собираются вместе с травой.', price: 0, buy: 8 },
  spices: { name: 'Мешочек специй', icon: '🧂', color: '#e8b04a', kind: 'ingr', desc: 'Ингредиент для повара. Падает с «жёлтых» монстров, полубоссов и боссов данжей, повар может купить в Доме ремёсел.', price: 0, buy: 15 },
  foodStew: { name: 'Мясное рагу', icon: '🍲', color: '#ff9a5a', kind: 'food', food: 'stew', desc: '+6% здоровья и +3% урона на 1 час. Еда не пропадает при гибели и действует вместе с эликсирами.', price: 0, buy: 20 },
  foodPie: { name: 'Пирог охотника', icon: '🥧', color: '#e8c070', kind: 'food', food: 'pie', desc: '+4% защиты и +5% здоровья на 1 час. Еда не пропадает при гибели и действует вместе с эликсирами.', price: 0, buy: 20 },
  foodSoup: { name: 'Грибной суп', icon: '🥣', color: '#c8b48a', kind: 'food', food: 'soup', desc: '+6% силы умений и −2% перезарядки на 1 час. Еда не пропадает при гибели и действует вместе с эликсирами.', price: 0, buy: 20 },
  foodCakes: { name: 'Медовые лепёшки', icon: '🥞', color: '#ffd36a', kind: 'food', food: 'cakes', desc: '+4% скорости атаки, +4% скорости бега и +1% крита на 1 час. Еда не пропадает при гибели и действует вместе с эликсирами.', price: 0, buy: 20 },
  profScroll: { name: 'Свиток перемены пути', icon: '📜', color: '#ff4d6a', kind: 'scroll', personal: true, desc: 'Позволяет сменить ветку профессии, выбранную на 30 или 60 уровне ремесла, сохранив уровень. Используется в Доме ремёсел.', price: 0, buy: 0 },
  bpBox: { name: 'Свёрток с чертежом', icon: '📜', color: '#ffd36a', kind: 'chest', desc: 'Случайный чертёж вещи мира, где вы его открыли: младшей редкости (70%) или старшей (30%).', price: 0, buy: 0 },
});
// Бонусы эликсиров (добавляются к статам экипировки, пока действуют)
// 14.12: эликсиры лавки ослаблены (~÷2,5) — сильные будет варить алхимик
const BUFF_STATS = { atk: { atkP: 4 }, def: { def: 3, hpP: 4 }, agi: { aspd: 4, crit: 2 }, mind: { skill: 5, cdr: 2 },
  xp: { xp: 20 }, wind: { ms: 5 }, vamp: { ls: 1 }, fury: { critDmg: 8 }, gold: { gold: 40 },
  xp2: { xp: 20 }, gold2: { gold: 50 }, hero: { atkP: 15, hpP: 15, crit: 5, aspd: 10 }, titan: { def: 15, hpP: 25, ls: 2 } };
// Зелья и эликсиры Алхимика (17.12): сила и время — от уровня ремесла (ступени I–IV). В лавке не продаются — только у алхимиков
// и в Торговом доме. Эликсир алхимика заменяет обычный того же вида (вместе не складываются)
const ALCH_TIER = [null, { lv: 30, heal: 0.45, k: 1.5, mins: 40 }, { lv: 45, heal: 0.55, k: 1.85, mins: 50 }, { lv: 60, heal: 0.65, k: 2.2, mins: 60 }, { lv: 80, heal: 0.75, k: 2.5, mins: 75 }];
const ALCH_ELX = ['elxAtk', 'elxDef', 'elxAgi', 'elxMind', 'elxWind', 'elxVamp', 'elxFury'];
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const BUFF_TXT = { atkP: 'урона', def: 'защиты', hpP: 'здоровья', aspd: 'скорости атаки', crit: 'шанса крита', skill: 'силы умений', ms: 'скорости бега', critDmg: 'критического урона' };
const buffDesc = (st) => Object.entries(st).map(([k, v0]) => [k, String(v0).replace('.', ',')]).map(([k, v]) => (k === 'cdr' ? `−${v}% перезарядки` : k === 'ls' ? `${v}% нанесённого урона лечит героя` : `+${v}% ${BUFF_TXT[k] || k}`)).join(', ');
for (let t = 1; t <= 4; t++) {
  const A = ALCH_TIER[t];
  MATS[`potHpA${t}`] = { name: `Зелье целителя ${ROMAN[t]}`, icon: '❤️‍🩹', color: '#ff4a7a', kind: 'potion', heal: A.heal, alch: t, desc: `Сразу восстанавливает ${Math.round(A.heal * 100)}% здоровья. Раз в 8 с. Варит Алхимик с ${A.lv} уровня ремесла.`, price: 120 * t, buy: 0 };
  for (const e of ALCH_ELX) {
    const B = MATS[e], st = Object.fromEntries(Object.entries(BUFF_STATS[B.buff]).map(([k, v]) => [k, Math.round(v * A.k * 10) / 10]));
    BUFF_STATS[`${B.buff}A${t}`] = st;
    MATS[`${e}A${t}`] = { name: `${B.name} ${ROMAN[t]}`, icon: B.icon, color: B.color, kind: 'elixir', buff: `${B.buff}A${t}`, fam: B.buff, alch: t, mins: A.mins,
      desc: `Алхимия: ${buffDesc(st)} на ${A.mins} минут. Заменяет обычный эликсир этого вида.`, price: Math.round(B.price * A.k), buy: 0 };
  }
}
const alchTier = (lv) => { let t = 0; for (let i = 1; i <= 4; i++) if (lv >= ALCH_TIER[i].lv) t = i; return t; };
// Свитки Зачарователя (17.12): к заточке
MATS.enchBless = { name: 'Свиток заточки', icon: '📃', color: '#7fd8ff', kind: 'mat', desc: 'Заточка: +15% к шансу успеха (вместо камня удачи). Делает Зачарователь.', price: 300, buy: 0 };
MATS.enchWard = { name: 'Свиток защиты заточки', icon: '🛡️', color: '#ffd36a', kind: 'mat', desc: 'Заточка с +7: при неудаче уровень заточки не падает. Делает Зачарователь.', price: 800, buy: 0 };
// Удача эликсиров: прибавка к шансу добычи
// Еда повара (одна за раз, 1 час): ключ — MATS[...].food
const FOOD_STATS = { stew: { hpP: 6, atkP: 3 }, pie: { def: 4, hpP: 5 }, soup: { skill: 6, cdr: 2 }, cakes: { aspd: 4, ms: 4, crit: 1 } };
const FOOD_MIN = 60;
const BUFF_LUCK = { luck: 0.15, luck2: 0.3 };
const buffLuck = (pr, now = Date.now()) => 1 + Object.entries(BUFF_LUCK).reduce((s, [k, v]) => s + ((pr.buffs || {})[k] > now ? v : 0), 0) + require('./collection').k(pr, 'luck'); // + Охотники в коллекции
// Эликсир по ключу баффа (значок в HUD)
const ELIXIR_OF = Object.fromEntries(Object.entries(MATS).filter(([, m]) => m.kind === 'elixir').map(([id, m]) => [m.buff, id]));

// Цена вещи в лавке материалов с учётом мира
const matPrice = (id) => (MATS[id] ? MATS[id].price * (MATS[id].tier ? 1 : 1) : 0);
// Мат. стоимости: с учётом мира для свитков/расходников (они без мира — цену умножают по миру лавки)
const matView = (id, n = 1, tier = 1) => {
  const m = MATS[id];
  if (!m) return null;
  const scale = m.tier ? 1 : TIER_MULT[tier] || 1;
  return { id: 'mat:' + id, mat: id, cat: 'mat', kind: m.kind, name: m.name + (m.tier && m.kind === 'mat' ? '' : ''), icon: m.icon, color: m.color,
    rarName: { bp: 'Чертёж', res: m.rareRes ? 'Редкий ресурс данжа' : 'Ресурс данжа', shard: 'Осколок', mat: 'Материал', scroll: 'Свиток', blueprint: 'Чертёж', potion: 'Зелье', elixir: 'Эликсир', scrollTp: 'Свиток', chest: 'Ларец' }[m.kind] || '',
    desc: m.desc, n, tier: m.tier || 0, personal: !!m.personal, dupes: 0, attrs: [], stats: {}, runes: [], sockets: 0, sell: Math.round(m.buy || 0), // скупка — одна во всех мирах (см. meta.sellMat)
    usable: ['potion', 'elixir', 'scrollTp', 'chest', 'food'].includes(m.kind),
    ...(m.kind === 'bp' ? { rar: m.rar, set: m.set, bpCat: m.cat, bpTpl: m.tpl } : {}) };
};
function addMat(pr, id, n = 1) {
  if (!MATS[id] || !(n > 0)) return 0;
  pr.mats ??= {};
  pr.mats[id] = (pr.mats[id] || 0) + Math.floor(n);
  return n;
}
function takeMats(pr, need) {
  pr.mats ??= {};
  for (const [id, n] of Object.entries(need)) if ((pr.mats[id] || 0) < n) return false;
  for (const [id, n] of Object.entries(need)) { pr.mats[id] -= n; if (!pr.mats[id]) delete pr.mats[id]; }
  return true;
}

// ---------- Создание предметов ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const round1 = (v) => Math.round(v * 10) / 10;
let seq = Date.now() % 1e7;
const newId = () => 'i' + (seq++).toString(36) + Math.floor(Math.random() * 36 * 36).toString(36);

// Золото и опыт с вещей убраны (только боевые свойства); старые такие свойства не действуют и не показываются
const NO_ITEM_ATTR = new Set(['gold', 'xp']);
function rollAttr(rar, tier, exclude = []) {
  const keys = Object.keys(ATTRS).filter((k) => !exclude.includes(k) && !NO_ITEM_ATTR.has(k));
  const k = pick(keys);
  const [, , lo, hi] = ATTRS[k];
  const r = RAR_RANK[rar] || 0;
  return { k, v: round1(rnd(lo, hi) * (1 + 0.35 * r) * TIER_ATTR[tier]) };
}
const rollAttrs = (rar, tier) => {
  const [lo, hi] = ITEM_RARITIES[rar].attrs;
  const n = Math.round(rnd(lo, hi));
  const attrs = [];
  for (let i = 0; i < n; i++) attrs.push(rollAttr(rar, tier, attrs.map((a) => a.k)));
  return attrs;
};

// cls — класс героя: 75% вещей — подходящего ему вида (чтобы добыча не была бесполезной)
// strict — только под класс (ковка, стартовый набор); без него — добыча: 75% под класс, остальное любое
function createItem(cat, rar, tier = 1, tpl = null, cls = null, strict = false) {
  const fit = cls && !tpl && tplsForClass(cat, cls);
  tpl = tpl || (fit && fit.length && (strict || Math.random() < 0.75) ? pick(fit) : pick(plainTpls(cat)));
  const item = { id: newId(), cat, tpl, rar, tier, attrs: cat === 'bag' || cat === 'rune' ? [] : rollAttrs(rar, tier), dupes: 0 };
  if (cat === 'weapon') item.runes = [];
  return item;
}
// Вещь комплекта: класс (или случайный), слот (или случайный)
// Вещь из призыва снаряжения — «отборная»: случайные свойства на 25% сильнее и одно дополнительное (до 4).
// Так лучшие вещи дают призыв, боссы и кузница, а не лавка
function refineItem(it) {
  if (!it || it.cat === 'bag' || it.cat === 'rune') return it;
  for (const a of it.attrs) a.v = round1(a.v * 1.25);
  if (it.attrs.length < 4) { const a = rollAttr(it.rar, it.tier, it.attrs.map((x) => x.k)); a.v = round1(a.v * 1.25); it.attrs.push(a); }
  it.fine = true;
  return it;
}
// Обмен под новую ковку (11.12): старая вещь — на ступень ниже, по трудозатратам новой ковки.
// Мифик III мира — древний. Купленные за GRAM (paid) и тиражные не трогаем; руны и сумки — тоже.
// Свойства пересчитываются как при улучшении, только вниз; заточка, звёзды и руны сохраняются (лишние руны — наружу)
const DOWN_RAR = { epic: 'rare', legendary: 'epic', mythic: 'legendary' };
function downgradeItem(it) {
  if (!it || it.cat === 'rune' || it.cat === 'bag' || it.paid || it.ltd || it.craftMig) return null;
  const to = it.rar === 'mythic' && it.tier >= 3 ? 'ancient' : DOWN_RAR[it.rar];
  if (!to || !ITEM_RARITIES[to]) return null;
  const k = (1 + 0.35 * RAR_RANK[to]) / (1 + 0.35 * RAR_RANK[it.rar]);
  for (const a of it.attrs || []) a.v = round1(a.v * k);
  const from = it.rar, cap = ITEM_RARITIES[to].sockets;
  it.rar = to; it.craftMig = 1;
  const extra = Array.isArray(it.runes) && it.runes.length > cap ? it.runes.splice(cap) : [];
  return { from, to, extra };
}
// Название вещи без заточки и звёзд — чтобы узнать купленную вещь по записи в журнале GRAM
const baseName = (s) => String(s || '').replace(/^⚒\+\d+\s+/, '').replace(/\s+\+\d+$/, '').trim();
// Вещь комплекта группы этого класса (cls — класс или группа; без него — случайная группа). Слот вне комплекта мира — случайный
function createSetItem(cls, tier, rar = 'epic', slot = null) {
  const g = SET_GROUPS[cls] ? cls : groupOf(cls) || pick(GROUP_ORDER), slots = grpSlots(tier);
  return createItem(slots.includes(slot) ? slot : pick(slots), rar, tier, `grp_${g}`);
}

// Случайная категория и редкость по весам
function rollRarity(weights) {
  let r = Math.random() * Object.values(weights).reduce((s, w) => s + w, 0);
  for (const k of RARITY_ORDER) { if (weights[k] && (r -= weights[k]) <= 0) return k; }
  return 'common';
}
const DROP_CATS = [...WEAR_CATS, 'weapon', 'armor', 'rune']; // оружие и доспехи падают чаще
const createBag = (rar, tier = 1) => createItem('bag', rar, tier, 'bag');
function rollItem(tier, weights, cat = null, heroId = null) {
  return createItem(cat || pick(DROP_CATS), rollRarity(weights), tier, null, heroId ? classOf(heroId) : null);
}

// Итоговые статы одного предмета (база × редкость × мир + атрибуты, всё × бонус дубликатов)
function itemStats(it) {
  const t = TEMPLATES[it.cat][it.tpl];
  const ek = enchK(it.ench); // заточка
  const k = (1 + DUPE_STEP * (it.dupes || 0)) * (t.setCls ? 1.2 : 1) * ek * (it.ltd ? 1.1 : 1) * (1 + (it.mw || 0) / 100); // лимитированная — +10%; «работа мастера» (Оружейник/Бронник) — +mw%
  const out = {};
  const add = (key, v) => { out[key] = round1((out[key] || 0) + v); };
  for (const [key, v] of Object.entries(t.base)) {
    // Абсолютные статы (атака, здоровье) растут сильнее, проценты — мягче
    const flat = key === 'atk' || key === 'hp';
    if (NO_ITEM_ATTR.has(key)) continue;
    add(key, v * (flat ? ITEM_RARITIES[it.rar].mult * TIER_MULT[it.tier] : 1 + 0.5 * (RAR_RANK[it.rar] || 0) + 0.4 * (it.tier - 1)) * k);
  }
  if (it.cat !== 'rune') for (const a of it.attrs) if (!NO_ITEM_ATTR.has(a.k)) add(a.k, a.v * (1 + DUPE_STEP * (it.dupes || 0)) * ek * (1 + (it.mw || 0) / 100)); // «работа мастера» — и на доп. свойства; у рун старые доп. свойства не действуют
  return out;
}

// Сколько вещей каждого комплекта надето и какие бонусы активны для героя
function setState(pr, heroId) {
  const cls = classOf(heroId);
  const counts = {};
  for (const slot of SLOT_ORDER) {
    const it = findItem(pr, pr.equip?.[slot]);
    const sid = it && usable(it, heroId, pr) && setIdOf(it);
    if (sid) counts[sid] = (counts[sid] || 0) + 1;
  }
  const active = [];
  for (const [sid, n] of Object.entries(counts)) {
    const s = SETS[sid];
    for (const [need, st] of s.bonus) if (n >= need && (s.classes ? s.classes.includes(cls) : s.cls === cls)) active.push({ set: sid, need, stats: st });
  }
  return { counts, active, cls };
}

// Сумма статов: экипировка + руны + бонусы комплектов (для героя heroId) + действующие эликсиры
// Спутники героя: маленькое существо рядом с героем (видно всем) и небольшой бонус. Кадры — public/assets/pets/c_<id>.png.
// art: true — картинка готова (редкие появятся после листа К-2). w×h — размер кадра листа.
const COMPANIONS = {
  dragon: { name: 'Огненный дракончик', bonus: { atkP: 3 }, rare: false, price: 5000, art: true, w: 53, h: 38 },
  fox: { name: 'Лисёнок-светлячок', bonus: { gold: 5 }, rare: false, price: 5000, art: true, w: 49, h: 33 },
  owl: { name: 'Сова-мудрец', bonus: { xp: 5 }, rare: false, price: 5000, art: true, w: 57, h: 38 },
  golem: { name: 'Каменный голем', bonus: { def: 3 }, rare: false, price: 5000, art: true, w: 48, h: 40 },
  cat: { name: 'Призрачный кот', bonus: { crit: 3 }, rare: false, price: 5000, art: true, w: 52, h: 33 },
  wolf: { name: 'Ледяной волчонок', bonus: { ms: 3 }, rare: false, price: 5000, art: true, w: 54, h: 36 },
  phoenix: { name: 'Феникс', bonus: { atkP: 6 }, rare: true, price: 15000, art: true, w: 60, h: 40 },
  unicorn: { name: 'Единорог', bonus: { hpP: 8 }, rare: true, price: 15000, art: true, w: 56, h: 40 },
  shadow: { name: 'Теневой дракончик', bonus: { crit: 6 }, rare: true, price: 15000, art: true, w: 60, h: 38 },
  griffin: { name: 'Золотой грифон', bonus: { gold: 10 }, rare: true, price: 15000, art: true, w: 56, h: 40 },
  fairy: { name: 'Лесная фея', bonus: { xp: 10 }, rare: true, price: 15000, art: true, w: 52, h: 40 },
  beetle: { name: 'Механический жук', bonus: { aspd: 6 }, rare: true, price: 15000, art: true, w: 57, h: 36 },
  // Только за кровавые снежинки в «Лавке Крампуса» (Новый год, server/newyear.js) — не продаётся и не выпадает
  krampling: { name: 'Крампусёнок', bonus: { atkP: 5 }, rare: true, price: 0, grant: true, art: true, w: 60, h: 38 },
  // Только за снежинки в лавке Санты (Новый год)
  nysnow: { name: 'Снеговичок', bonus: { xp: 5 }, rare: true, price: 0, grant: true, art: true, w: 60, h: 38 },
  nyfawn: { name: 'Оленёнок', bonus: { gold: 5 }, rare: true, price: 0, grant: true, art: true, w: 60, h: 38 },
};
const companionOf = (pr) => { const id = pr && pr.comp && pr.comp.active; return id && Object.hasOwn(COMPANIONS, id) ? COMPANIONS[id] : null; };
// ---------- Зал мастеров: ветка характеристик и мастерство пассивки (у каждого героя своё) ----------
// Уровень узла не выше половины уровня героя (30 при 60 ур.; 31.12: было до 25), каждый уровень стоит золота — растёт быстро
const TREE = {
  str:  { name: 'Сила',         stats: { atkP: 1 },             desc: 'урон' },
  sta:  { name: 'Выносливость', stats: { hpP: 1.5 },            desc: 'здоровье' },
  agi:  { name: 'Ловкость',     stats: { aspd: 0.8 },           desc: 'скорость атаки' },
  int:  { name: 'Интеллект',    stats: { skill: 1.2 },          desc: 'сила умений' },
  luck: { name: 'Удача',        stats: { crit: 0.4, critDmg: 2 }, desc: 'шанс и урон крита' },
  def:  { name: 'Защита',       stats: { def: 0.6 },            desc: 'защита' },
};
const TREE_MAX = 30;
const treeReq = (L) => 2 * (L + 1);                                   // уровень героя для следующего уровня узла
const treeCostOld = (L) => Math.round(80 * Math.pow(L + 1, 1.5) / 10) * 10; // прежняя цена (до 30.11) — для возврата при сбросе за уровни, купленные по ней
const treeCost = (L) => Math.round(280 * Math.pow(L + 1, 1.5) / 10) * 10 * (L >= 25 ? 10 : 1); // золото за следующий уровень (×3,5 к прежней); 26–30 — ×10 (31.12: расход золота у сильных)
const TREE_RESET = { gems: 300, dust: 3, refund: 0.5 }; // сброс ветки героя: 300 💎 + 3 пыли, возвращается 50% вложенного золота (22.12: было 70%)
// Пассивка: 1 уровень — как есть; каждый следующий усиливает её множители на 4% и даёт +1% урона и здоровья
const PAS_MAX = 30, PAS_STEP = 0.04, PAS_STEP_HI = 0.02; // 31.12: до 30 (герои растут до 60); с 26-го — +2% за уровень
const pasPct = (L) => PAS_STEP * (Math.min(25, L || 1) - 1) + PAS_STEP_HI * Math.max(0, (L || 1) - 25);
const pasReq = (L) => 2 * L;                                          // L — текущий уровень пассивки
const pasCost = (L) => ({ gold: 1500 * L * (L >= 25 ? 10 : 1), dust: 1 + Math.floor(L / 2) }); // золото ×3 к прежнему; 26–30 — ×10
function treeStats(pr, heroId) {
  const ch = (pr.chars || {})[heroId] || {}, out = {};
  for (const [k, n] of Object.entries(TREE)) { const L = (ch.tree || {})[k] || 0; if (L) for (const [s, v] of Object.entries(n.stats)) out[s] = (out[s] || 0) + v * L; }
  const P = (ch.pasLv || 1) - 1;
  if (P > 0) { out.atkP = (out.atkP || 0) + P; out.hpP = (out.hpP || 0) + P; }
  return out;
}

function gearStats(pr, heroId = null, raw = null) { // raw — объект: туда запишутся суммы процентов до мягкого предела
  const total = {};
  const add = (st) => { for (const [k, v] of Object.entries(st)) total[k] = (total[k] || 0) + v; };
  for (const slot of SLOT_ORDER) {
    const it = findItem(pr, pr.equip?.[slot]);
    if (!it || (heroId && !usable(it, heroId, pr))) continue; // не для класса или уровня этого героя — без статов
    if (it.dur !== undefined && it.dur <= 0) continue; // сломана (прочность 0) — без статов, пока не починят
    add(itemStats(it));
    const seenRune = new Set();
    for (const r of it.runes || []) { if (seenRune.has(r.tpl)) continue; seenRune.add(r.tpl); add(itemStats(r)); } // одинаковые руны не складываются
  }
  if (heroId) for (const b of setState(pr, heroId).active) add(b.stats);
  const now = Date.now();
  // 27.12: эликсиры и еда — поверх мягкого предела (полная прибавка, а не доли процента у сильных героев)
  const over = {}; const addOver = (st) => { for (const [k, v] of Object.entries(st)) over[k] = (over[k] || 0) + v; };
  for (const [k, st] of Object.entries(BUFF_STATS)) if ((pr.buffs || {})[k] > now) addOver(st);
  if (pr.food && pr.food.until > now && FOOD_STATS[pr.food.k]) addOver(FOOD_STATS[pr.food.k]); // еда повара
  const cmp = companionOf(pr); if (cmp) add(cmp.bonus); // бонус спутника
  if (heroId) add(treeStats(pr, heroId)); // ветка характеристик и мастерство пассивки из Зала мастеров
  if (heroId) { const hp = require('./collection').perks(pr).hpP; if (hp) add({ hpP: hp }); } // «Память героев»: Воители — здоровье
  for (const [k, cap] of Object.entries(CAPS)) if (total[k]) { if (raw) raw[k] = round1(total[k]); total[k] = softCap(total[k], cap); }
  for (const [k, v] of Object.entries(over)) { total[k] = (total[k] || 0) + v; if (raw && CAPS[k]) raw[k] = round1((raw[k] || 0) + v); }
  for (const k of Object.keys(total)) total[k] = round1(total[k]);
  return total;
}

function findItem(pr, id) {
  if (!id) return null;
  return (pr.items || []).find((i) => i.id === id) || null;
}

// Руна в сумку: складывается с такой же (личная — только с личной), пока хватает звёзд; иначе — отдельной ячейкой
const sameRune = (a, b) => a !== b && a.cat === 'rune' && !((a.trophy || 0) > Date.now()) && !((b.trophy || 0) > Date.now()) && !!a.bound === !!b.bound && a.tpl === b.tpl && a.rar === b.rar && a.tier === b.tier;
function mergeRune(pr, rune) {
  const n = 1 + (rune.dupes || 0);
  const orig = (pr.items || []).find((i) => sameRune(i, rune) && (i.dupes || 0) + n <= starCap(i));
  if (!orig) return null;
  orig.dupes = (orig.dupes || 0) + n;
  return orig;
}

// Добавить предмет: дубликат усиливает оригинал, иначе — в сумку (если сумка полна — на склад)
function addItem(pr, item, bagSize, allowDupe = true) {
  pr.items ??= [];
  const orig = allowDupe && item.cat !== 'bag' && pr.items.find((i) => !!i.bound === !!item.bound && i.cat === item.cat && i.tpl === item.tpl && i.rar === item.rar && i.tier === item.tier && (i.dupes || 0) < starCap(i));
  if (orig) { orig.dupes = (orig.dupes || 0) + 1; return { dupe: true, item: orig }; }
  // Всегда в сумку — на склад вещи переносит только сам игрок. Полная сумка проверяется до вызова (добыча продаётся,
  // покупка в лавке не проходит); награды и покупки за Stars кладутся сверх лимита, чтобы не пропасть
  item.loc = 'bag';
  pr.items.push(item);
  return { dupe: false, item };
}

// Снять предмет отовсюду (экипировка) и вернуть руны в сумку
function detach(pr, it) {
  for (const r of it.runes || []) { r.loc = 'bag'; pr.items.push(r); }
  it.runes = it.cat === 'weapon' ? [] : undefined;
  for (const s of Object.keys(pr.equip || {})) if (pr.equip[s] === it.id) pr.equip[s] = null;
}

// Соединение: 5 предметов одной категории и редкости → 1 предмет следующей редкости
function mergeItems(pr, ids) {
  if (!Array.isArray(ids)) return { error: 'Нужно ровно 5 предметов' };
  const uniq = [...new Set(ids.map(String))];
  if (uniq.length !== 5) return { error: 'Нужно ровно 5 предметов' };
  const items = uniq.map((id) => findItem(pr, id));
  if (items.some((i) => !i)) return { error: 'Предмет не найден' };
  if (items.some((i) => Object.values(pr.equip || {}).includes(i.id))) return { error: 'Надетые предметы нельзя соединять — сначала снимите их' };
  if (items.some((i) => i.sack)) return { error: SACK_MSG };
  const { cat, rar } = items[0];
  if (items.some((i) => i.cat !== cat || i.rar !== rar)) return { error: 'Все 5 предметов должны быть одной категории и редкости' };
  const next = NEXT_RAR[rar];
  if (!next) return { error: 'Предметы этой редкости нельзя соединить' };
  // Мифик соединением не получить — только с мировых боссов, из ларцов и призыва (редкость должна оставаться редкостью)
  if (next === 'mythic') return { error: 'Легендарные предметы не соединяются в мифический — мифики выпадают с мировых боссов, из ларцов и призыва' };
  for (const it of items) detach(pr, it);
  // 3 случайных атрибута из всех атрибутов пяти предметов
  const pool = items.flatMap((i) => i.attrs).filter((a) => !NO_ITEM_ATTR.has(a.k)).sort(() => Math.random() - 0.5);
  const attrs = [];
  for (const a of pool) { if (attrs.length >= 3) break; if (!attrs.some((x) => x.k === a.k)) attrs.push({ ...a }); }
  // Мир новой вещи (10.12): вещи по миру от слабого к сильному — берётся мир второй. Сильный мир — только если из него
  // (или сильнее) не меньше 4 вещей из 5: 4 из 2-го + 1 из 1-го → 2-й мир; 3 + 2 → 1-й
  const tier = items.map((i) => i.tier || 1).sort((a, b) => a - b)[1];
  // Комплектная вещь получается, только если все пять — вещи одного комплекта
  const sameSet = items.every((i) => setIdOf(i) && setIdOf(i) === setIdOf(items[0]));
  const tpl = sameSet ? items[0].tpl : pick(items.filter((i) => !setIdOf(i)).map((i) => i.tpl).concat(plainTpls(cat)).slice(0, 5));
  const result = { id: newId(), cat, tpl: TEMPLATES[cat][tpl] ? tpl : pick(plainTpls(cat)), rar: next, tier, attrs, dupes: 0, loc: 'bag' };
  if (items.some((i) => i.bound)) result.bound = 1; // из личных вещей выходит личная
  if (cat === 'weapon') result.runes = [];
  pr.items = pr.items.filter((i) => !uniq.includes(i.id));
  pr.items.push(result);
  return { item: result, lost: pool.length - attrs.length };
}

// Поглощение (кузница, 05.12): легендарная или мифическая вещь «съедает» другую вещь того же слота и редкости — +1 звезда с шансом.
// Каждая следующая звезда дороже (+30%) и труднее; камни удачи — +10% (до 3). При неудаче вещь-корм и ресурсы пропадают, звёзды остаются
const ABSORB = {
  legendary: { ore: 60, ess: 20, dust: 2, gold: 8000, chance: [1, 0.8, 0.6, 0.45, 0.3] },
  ancient: { ore: 100, ess: 35, core: 1, dust: 3, gold: 15000, chance: [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2] },
  mythic: { ore: 150, ess: 50, core: 2, dust: 4, gold: 25000, chance: [1, 0.9, 0.75, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15] },
};
function absorbCost(it) {
  const a = ABSORB[it.rar];
  if (!a || it.cat === 'rune' || it.cat === 'bag') return null;
  const s = it.dupes || 0, k = 1 + 0.3 * s, t = it.tier, need = { [`ore${t}`]: Math.round(a.ore * k), [`ess${t}`]: Math.round(a.ess * k), dust: Math.round(a.dust * k) };
  if (a.core) need[`core${t}`] = Math.round(a.core * k);
  return { need, gold: Math.round(a.gold * k * TIER_MULT[t]), chance: a.chance[s] ?? 0, cap: starCap(it) };
}
// ---------- Ковка ----------
// Стоимость улучшения предмета до следующей редкости: свиток + материалы мира предмета + золото
// Материалы ковки ×2 (28.11): свитков и ресурсов нужно вдвое больше, золото прежнее. Свиток подмастерья (вход для новичков),
// свиток легенды и мифические осколки — самое редкое — не удваиваются
const UPGRADE = {
  rare:      { scroll: 'scrollR', n: 1, ore: 10,  ess: 0,   core: 0,  gold: 150 },
  epic:      { scroll: 'scrollE', n: 2, ore: 24,  ess: 10,  core: 0,  gold: 600 },
  legendary: { scroll: 'scrollL', n: 2, ore: 50,  ess: 30,  core: 2,  gold: 2500 },
  mythic:    { scroll: 'scrollM', n: 1, ore: 160, ess: 100, core: 10, gold: 15000 }, // дорого: мифик — редкость
};
const SET_CRAFT = { ore: 30, ess: 20, core: 2, gold: 1500 };
// Добыча с монстров: эпические и лучшие вещи и руны — личные (привязаны к добывшему). Продать нельзя, носить, вставить и разобрать — можно
function bindLoot(it) {
  if (it && SHARD_RAR[it.rar] && it.cat !== 'bag') { it.bound = 1; it.loot = 1; }
  return it;
}
// Мешок добычи опасного данжа: пока не вынесли — не продать, не передать, не разобрать и не соединить
const SACK_MSG = '🎒 Это в мешке добычи — сначала вынесите его из опасного данжа';
const inSack = (pr, it) => !!(it && it.sack);
const sackMat = (pr, id) => !!(pr && pr.sackOn && ((pr.sackMats || {})[id] || 0) > 0);
// Личная руна в оружии: такое оружие не продать и не передать, пока руну не извлекут
const boundRune = (it) => (it.runes || []).some((r) => r.bound);
function upgradeCost(it) {
  const next = NEXT_RAR[it.rar];
  if (!next || it.cat === 'rune') return null;
  const t = it.tier;
  if (next === 'mythic' && t < 2) return null; // мифические куются только из вещей второго и третьего мира
  const u = UPGRADE[next];
  const need = { [u.scroll]: u.n || 1, [`ore${t}`]: u.ore };
  if (u.ess) need[`ess${t}`] = u.ess;
  if (u.core) need[`core${t}`] = u.core;
  return { next, need, gold: Math.round(u.gold * TIER_MULT[t]) };
}
function setCraftCost(it, sid) {
  const t = it.tier;
  return { need: { [`bp_${sid}`]: 1, [`ore${t}`]: SET_CRAFT.ore, [`ess${t}`]: SET_CRAFT.ess, [`core${t}`]: SET_CRAFT.core }, gold: Math.round(SET_CRAFT.gold * TIER_MULT[t]) };
}
// Разбор: материалы мира предмета
function salvage(it, sure = false) { // sure — без случайного ядра (для показа «что выйдет»)
  const t = it.tier, r = RAR_RANK[it.rar] || 0;
  const out = { [`ore${t}`]: { common: 1, rare: 3, epic: 6, legendary: 12, ancient: 18, mythic: 25, eternal: 40 }[it.rar] || 1 };
  const ess = { epic: 3, legendary: 8, ancient: 14, mythic: 20, eternal: 30 }[it.rar] || 0;
  if (ess) out[`ess${t}`] = ess;
  const coreP = { legendary: 0.3, ancient: 0.6, mythic: 1, eternal: 1 }[it.rar] || 0;
  if (coreP >= 1 || (!sure && coreP && Math.random() < coreP)) out[`core${t}`] = 1;
  if (it.cat === 'rune') { out[`ess${t}`] = (out[`ess${t}`] || 0) + 1 + Math.floor(r); delete out[`ore${t}`]; }
  else if (it.cat !== 'bag' && shardOf(it.rar, t)) { out[shardOf(it.rar, t)] = 1; if (it.rar === 'ancient' && shardOf('legendary', t)) out[shardOf('legendary', t)] = 1; } // осколок для ковки новой вещи; 31.12: древняя — ещё +1 легендарный
  else if (it.cat !== 'bag' && it.rar === 'mythic') out[shardOf('legendary', t)] = 2; // мифик I мира — 2 легендарных осколка
  return out;
}

// ---------- Совместимость со старыми профилями (слоты jewel1/jewel2) ----------
const OLD_JEWEL = { ringPow: 'ring', ringAgi: 'ring', bracer: 'ring', earring: 'ring', amuLife: 'amulet', amuMind: 'amulet' };
// Старые вещи со свойствами «Золото» / «Опыт» (убраны с предметов): свойство заменяется новым боевым той же силы редкости
function cleanItem(it) {
  if (!it || !Array.isArray(it.attrs) || !it.attrs.some((a) => NO_ITEM_ATTR.has(a.k))) return false;
  const keep = it.attrs.filter((a) => !NO_ITEM_ATTR.has(a.k)), n = it.attrs.length - keep.length;
  if (it.cat === 'rune' || it.cat === 'bag') { it.attrs = keep; return true; }
  for (let i = 0; i < n; i++) keep.push(rollAttr(it.rar, it.tier || 1, keep.map((a) => a.k)));
  it.attrs = keep;
  return true;
}
// 31.12: migrate вызывается при каждом getProfile (десятки раз в секунду на игрока), а проверка рун — перебор «каждая с каждой»:
// на проде это было ~40% процессора. Полная проверка — только если сумка изменилась (другой массив или другая длина)
const migSeen = new WeakMap();
function migrate(pr) {
  { // 25.12: снятые эликсиры из новогодних сундуков (в сумке их не видно): 2 эликсира опыта на 30 мин → 1 великий на час, эликсир богатства → 300 золота
    const M = pr.mats || {};
    if (M.elxXp > 0) { M.elxXp2 = (M.elxXp2 || 0) + Math.ceil(M.elxXp / 2); delete M.elxXp; }
    if (M.elxGold > 0) { pr.gold = (pr.gold || 0) + M.elxGold * 300; delete M.elxGold; }
  }
  const its = pr.items || [], mk = migSeen.get(pr);
  if (mk && mk.a === its && mk.n === its.length) return;
  for (const it of its) {
    cleanItem(it);
    if (it.cat === 'jewel') { it.cat = OLD_JEWEL[it.tpl] || 'ring'; if (it.tpl === 'earring') it.tpl = 'ringWind'; }
    if (!TEMPLATES[it.cat] || !TEMPLATES[it.cat][it.tpl]) { it.tpl = plainTpls(TEMPLATES[it.cat] ? it.cat : (it.cat = 'ring'))[0]; }
  }
  const eq = pr.equip || {};
  if ('jewel1' in eq || 'jewel2' in eq) {
    for (const s of ['jewel1', 'jewel2']) {
      const it = findItem(pr, eq[s]);
      if (it && !eq[it.cat]) eq[it.cat] = it.id;
      delete eq[s];
    }
  }
  pr.mats ??= {};
  // одинаковые руны, лежавшие отдельными ячейками (после извлечения из оружия), складываются
  if ((pr.items || []).some((it) => it.cat === 'rune')) for (const it of [...(pr.items || [])]) if (it.cat === 'rune' && pr.items.includes(it) && mergeRune(pr, it)) pr.items = pr.items.filter((i) => i !== it);
  migSeen.set(pr, { a: pr.items || its, n: (pr.items || its).length });
}

// Описание предмета для клиента
// Ремонт: доля потерянной прочности × 30% цены продажи вещи (мин. 10 золота)
function repairCost(it) {
  if (it.dur === undefined || it.dur >= 100) return 0;
  const R = ITEM_RARITIES[it.rar] || { sell: 10 };
  return Math.max(10, Math.ceil(R.sell * (TIER_MULT[it.tier] || 1) * (100 - it.dur) / 100 * 0.3));
}
// Комплект для клиента: классовый (прежний) или группы
function setView(S) {
  const classes = S.classes || [S.cls];
  return { id: S.id, name: S.name, cls: classes[0], classes, grp: S.grp || null, clsName: S.grp ? SET_GROUPS[S.grp].name : CLASSES[S.cls].name,
    heroes: classes.flatMap((c) => CLASSES[c].heroes), bonus: S.bonus, pieces: S.pieces || SET_SLOTS.length, tier: S.tier, old: !!S.old };
}
function itemView(it) {
  const t = TEMPLATES[it.cat][it.tpl];
  const R = ITEM_RARITIES[it.rar];
  const sid = setIdOf(it);
  const set = sid ? setView(SETS[sid]) : null;
  return {
    id: it.id, cat: it.cat, tpl: it.tpl, rar: it.rar, tier: it.tier, dupes: it.dupes || 0, loc: it.loc || 'bag',
    name: (it.ench ? `⚒+${it.ench} ` : '') + ((t.rarNames && t.rarNames[it.rar]) || t.name) + (set ? ` ${SETS[sid].short}` : TIER_NAME[it.tier]) + (it.ltd ? ` «${it.ltd.name}» #${it.ltd.n}/${it.ltd.of}` : '') + (it.dupes ? ` +${it.dupes}` : ''), ltd: it.ltd || null, icon: t.icon, color: R.color, rarName: R.name, ench: it.ench || 0,
    enchCost: it.cat !== 'rune' && it.cat !== 'bag' && (it.ench || 0) < enchMax(it) ? enchCost(it) : null, enchMax: enchMax(it), enchPct: Math.round((enchK(it.ench) - 1) * 100),
    art: it.cat === 'bag' ? `bag_${it.rar}` : t.art || null, artFallback: it.cat === 'bag' ? 'slot_bag' : null, // своя иконка сумки по редкости, пока нет — общая
    bagSlots: it.cat === 'bag' ? BAG_SLOTS[it.rar] : 0,
    attrs: it.attrs.filter((a) => !NO_ITEM_ATTR.has(a.k)), stats: itemStats(it), sockets: it.cat === 'weapon' ? R.sockets : 0, set,
    classes: classesFor(it), // какие классы могут носить (null — все)
    reqLevel: reqLevel(it), // с какого уровня героя можно надеть
    armor: ARMOR_TYPE[it.cat] && ARMOR_TYPE[it.cat][it.tpl] ? ARMOR_NAMES[ARMOR_TYPE[it.cat][it.tpl]] : null,
    dur: it.dur ?? null, bound: !!it.bound, loot: !!it.loot, smith: it.smith || null, mw: it.mw || 0, trophy: (it.trophy || 0) > Date.now() ? it.trophy : 0, repairCost: repairCost(it), // прочность (новый баланс) и привязка мифических
    runes: (it.runes || []).map(itemView), sell: Math.round(R.sell * TIER_MULT[it.tier] * (1 + 0.2 * (it.dupes || 0)) * (set ? 1.5 : 1) * (it.cat === 'bag' ? 4 : 1)),
  };
}

// ---------- Рецепты кузницы: у каждого мира свои ----------
// Шанс успеха chance: при неудаче материалы и золото пропадают, вещь остаётся.
// Заказ на вещь: предмет этого слота + материалы мира + свиток + золото → тот же предмет следующей редкости (атрибуты заново).
// Реликвия мира: вещь комплекта класса героя (слот на выбор) — только из материалов.
const WORLD_CRAFT = {
  1: { title: 'Кузница Эльдмира', from: 'common', to: 'rare', mats: { ore1: 16, ess1: 6, scrollR: 1 }, gold: 200, chance: 0.8,
    relic: { rar: 'epic', mats: { ore1: 60, ess1: 30, core1: 4 }, gold: 1500, chance: 0.6 } },
  2: { title: 'Горн Морграта', from: 'rare', to: 'epic', mats: { ore2: 24, ess2: 12, scrollE: 2 }, gold: 900, chance: 0.6,
    relic: { rar: 'legendary', mats: { ore2: 80, ess2: 40, core2: 6, scrollL: 2 }, gold: 6000, chance: 0.4 } },
  3: { title: 'Небесная наковальня Аэлиона', from: 'epic', to: 'legendary', mats: { ore3: 40, ess3: 20, core3: 2, scrollL: 2 }, gold: 4000, chance: 0.4,
    relic: { rar: 'mythic', mats: { ore3: 120, ess3: 60, core3: 10, scrollM: 1 }, gold: 20000, chance: 0.25 } },
};
const RECIPE_PREFIX = { 1: 'Эльдмирская ковка', 2: 'Закалка Бездны', 3: 'Небесная ковка', 4: 'Северная ковка' };
// Все рецепты мира tier: id → { kind, slot, needItem, mats, gold, rar }
function worldRecipes(tier) {
  const W = WORLD_CRAFT[tier];
  if (!W) return [];
  // Перековка (вещь → следующая редкость с шансом) убрана: редкость поднимает «Улучшение» в карточке вещи (100%)
  const list = [];
  for (const slot of CRAFT_SLOTS) list.push({ id: `r${tier}_${slot}`, tier, kind: 'relic', slot, name: `Реликвия мира: ${SLOT_NAMES[slot].toLowerCase()}`,
    needItem: null, rar: W.relic.rar, mats: W.relic.mats, gold: W.relic.gold, chance: W.relic.chance });
  return list;
}
const findRecipe = (id) => { const t = +String(id).slice(1, 2); return worldRecipes(t).find((r) => r.id === id) || null; };

// Цена следующей попытки заточки: золото растёт квадратично, с +3 — магические материалы мира, с +7 — сердце мира
function enchCost(it) {
  const L = it.ench || 0, t = it.tier || 1, rk = ENCH_RAR[it.rar] || 1;
  const mats = {};
  if (L >= 3) mats[`ess${t}`] = L - 1;
  if (L >= 7) mats[`core${t}`] = L - 6;
  return { gold: Math.round(150 * (L + 1) ** 2 * rk * TIER_MULT[t] * (L >= ENCH.maxLow ? 2 : 1) / 10) * 10, mats, chance: ENCH.chance[L] || 0 };
}
module.exports = {
  ENCH, enchCost, enchMax, enchK, repairCost, ALCH_TIER, ALCH_ELX, alchTier,
  LUCK_STONE, WORLD_CRAFT, worldRecipes, findRecipe, CRAFT_SLOTS, refineItem,
  RARITY_ORDER, RAR_RANK, NEXT_RAR, ITEM_RARITIES, TEMPLATES, ATTRS, CATEGORIES, SLOTS, SLOT_ORDER, SLOT_NAMES, SET_SLOTS, WEAR_CATS, slotCat, TIER_MULT, DUPE_MAX, DUPE_STEP,
  SKILL_UP, skillUpCost, absorbCost, STAR_CAP, starCap, mergeRune, skillMul, buffLuck, ELIXIR_OF, FOOD_STATS, FOOD_MIN, COMPANIONS, TREE, TREE_MAX, treeReq, treeCost, treeCostOld, TREE_RESET, pasPct, PAS_STEP_HI, PAS_MAX, PAS_STEP, pasReq, pasCost, CAPS, BUFF_LUCK,
  DG_RES, DG_NAMES, resId, BP_RAR, BP_TIER, BP_RECIPE, BP_LIST, bpId, bpItems, rollBlueprint, bpRecipe,
  CLASSES, CLASS_ORDER, classOf, SETS, setIdOf, downgradeItem, baseName, SET_GROUPS, GROUP_ORDER, groupOf, grpSlots, setView, NEW_TPLS, MATS, BUFF_STATS, UPGRADE, SET_CRAFT,
  createItem, createSetItem, rollItem, rollRarity, rollAttrs, rollAttr, itemStats, gearStats, setState, findItem, addItem, detach, mergeItems,
  SACK_MSG, inSack, sackMat, boundRune, SHARD_CRAFT, shardOf, shardCraftCost, bindLoot, upgradeCost, setCraftCost, salvage, addMat, takeMats, matView, matPrice, migrate, cleanItem, itemView, plainTpls, classesFor, canWear, CLASS_GEAR, reqLevel, heroLevel, usable, BAG_SLOTS, createBag,
};
