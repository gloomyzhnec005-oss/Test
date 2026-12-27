// Добыча с монстров (новая ковка, 12.12): руда и эссенция мира, ресурсы данжей, чертежи вещей.
// Готовые вещи — только с боссов (босс данжа, мировой босс) и редко. Свитков повышения редкости больше нет.
const I = require('./items');

// Шансы обычных монстров по рангу: усиленные (синие) ×2, редкие (жёлтые) — своя колонка таблицы чертежей
const RANK_K = { normal: 1, summon: 0.3, magic: 2, rare: 4 };
// Материалы старших миров падают реже — их приходится фармить: множитель шанса и количества по миру
const TIER_DROP = { 1: 1, 2: 0.6, 3: 0.35, 4: 0.2 };
// Добыча новой ковки — ×0,6 к плану (решение 12.12: «срезать 40%»)
const DROP_K = 0.6;
// Чертежи: шанс за убийство по миру → [редкость, обычный, жёлтый, полубосс, босс, мировой босс (за участие)]
const BP_DROP = {
  1: [['common', 0.003, 0.02, 0.05, 0.08, 0], ['rare', 0.0008, 0.01, 0.04, 0.06, 0.1]],
  2: [['epic', 0, 0.003, 0.02, 0.05, 0.1], ['legendary', 0, 0, 0.005, 0.015, 0.04]],
  3: [['ancient', 0, 0.001, 0.005, 0.015, 0.04]],
  4: [['mythic', 0, 0.0005, 0.003, 0.01, 0.03]],
};
// Чертежи младшего мира в старшем (15.12): легендарные II мира падают и в III — героям выше 40 уровня не нужно
// возвращаться во II мир за цепочкой «легендарная → древняя → мифическая». [редкость, мир чертежа, ...шансы как в BP_DROP]
const BP_DROP_LOW = { 3: [['legendary', 2, 0, 0, 0.005, 0.015, 0.04]] };
const BP_COL = { normal: 1, summon: 1, magic: 1, rare: 2, mini: 3, boss: 4, world: 5 };
// Готовые вещи: босс данжа 1%, мировой босс 3% (× DROP_K). Редкость — старшая в мире (30%) или младшая
const ITEM_P = { boss: 0.01, world: 0.03 };
const ITEM_RAR = { 1: ['rare', 'common'], 2: ['legendary', 'epic'], 3: ['ancient', 'ancient'], 4: ['mythic', 'ancient'] };
// Руны (16.12): снова падают — с «жёлтых», полубоссов, боссов и мировых боссов (× DROP_K). Редкость — по миру
const RUNE_P = { rare: 0.01, mini: 0.05, boss: 0.1, world: 0.12 };
const RUNE_RAR = { 1: { common: 70, rare: 30 }, 2: { rare: 60, epic: 35, legendary: 5 }, 3: { rare: 25, epic: 50, legendary: 18, ancient: 7 }, 4: { epic: 50, legendary: 30, ancient: 15, mythic: 5 } };
// Ресурс обычного монстра данжа: ~8% (× DROP_K)
const RES_P = 0.08;

// dungeon: { index } — номер данжа в мире (0–5) или 'pk' (опасный данж — ресурсы случайного данжа мира); cls — класс героя
// luck — множитель руды и эссенции (как раньше), luckN — множитель новой добычи (чертежи, ресурсы данжей, вещи с боссов)
function rollMats(m, tier, dungeon, luck = 1, cls = null, luckN = luck) {
  const mats = {}, items = [];
  const add = (id, n = 1) => { if (n > 0 && I.MATS[id]) mats[id] = (mats[id] || 0) + n; };
  const chance = (p) => Math.random() < p * luck;
  const chanceN = (p) => Math.random() < p * luckN;
  const n = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const rank = m.rank || 'normal', big = rank === 'mini' || rank === 'boss' || rank === 'world';
  const td = TIER_DROP[tier] || 1;
  const dgi = () => (dungeon && Number.isInteger(dungeon.index) ? dungeon.index : Math.floor(Math.random() * 6));
  // Чертежи
  for (const [rar, ...ps] of BP_DROP[tier] || []) {
    let p = ps[BP_COL[rank] - 1] || 0;
    if (!big) p *= rank === 'rare' ? 1 : RANK_K[rank] || 1;
    if (p && chanceN(p * DROP_K)) { const bp = I.rollBlueprint(tier, rar, (rank === 'boss' || rank === 'world') && Math.random() < 0.3, cls); if (bp) add(bp); }
  }
  for (const [rar, bt, ...ps] of BP_DROP_LOW[tier] || []) {
    const p = ps[BP_COL[rank] - 1] || 0;
    if (p && chanceN(p * DROP_K)) { const bp = I.rollBlueprint(bt, rar, (rank === 'boss' || rank === 'world') && Math.random() < 0.3, cls); if (bp) add(bp); }
  }
  if (RUNE_P[rank] && chanceN(RUNE_P[rank] * DROP_K)) items.push(I.rollItem(tier, RUNE_RAR[tier] || RUNE_RAR[1], 'rune'));
  // Готовые вещи — только боссы
  if (ITEM_P[rank] && chanceN(ITEM_P[rank] * DROP_K)) {
    const [hi, lo] = ITEM_RAR[tier] || ITEM_RAR[1];
    items.push(I.rollItem(tier, { [Math.random() < 0.3 ? hi : lo]: 1 }, null, null));
  }
  if (!big) {
    const k = RANK_K[rank] || 1;
    if (chance(0.22 * k * td)) add(`ore${tier}`, 1);
    if (chance(0.08 * k * td)) add(`ess${tier}`, 1);
    if (dungeon && chanceN(RES_P * DROP_K * k)) add(I.resId(tier, dgi()));
    if (dungeon && chance(0.03 * k)) add('meat'); // ингредиенты повара (16.12)
    if (dungeon && rank === 'rare' && chance(0.1)) add('spices');
    if (chance(0.03 * k)) add('potHp');
    return { mats, items };
  }
  const few = (a, b) => Math.max(1, Math.round(n(a, b) * td)); // количество — меньше в старших мирах
  if (rank === 'mini') {
    add(`ore${tier}`, few(2, 4)); add(`ess${tier}`, few(1, 2));
    if (chance(0.12 * td)) add(`core${tier}`); // 17.12: ядра мира вдвое чаще (были под старым «÷4» баланса)
    if (tier >= 3 && chance(0.08)) add('core2'); // 27.12: Демоническое сердце для легендарных чертежей — и в III–IV мирах
    if (chance(0.015)) add('luckStone');
    if (chance(0.3)) add('dust');
    if (dungeon) { const i = dgi(); add(I.resId(tier, i), n(1, 2)); if (chanceN(0.3 * DROP_K)) add(I.resId(tier, i, true)); }
    add('potHp', n(0, 1));
    if (dungeon && chance(0.3)) add('meat');
    if (dungeon && chance(0.2)) add('spices');
  } else if (rank === 'boss') {
    add(`ore${tier}`, few(5, 8)); add(`ess${tier}`, few(3, 5));
    if (chance(0.7 * td)) add(`core${tier}`);
    if (chance(0.05)) add('luckStone');
    add('dust', n(2, 4));
    if (chance(0.1)) add('skillCrystal');
    if (dungeon) { const i = dgi(); add(I.resId(tier, i), n(1, 3)); if (chanceN(DROP_K)) add(I.resId(tier, i, true)); if (chanceN(0.5 * DROP_K)) add(I.resId(tier, i, true)); add('meat', n(1, 2)); if (chance(0.5)) add('spices'); } // редкий: 1–2 штуки × 0,6
    add('potHp2', 1);
  } else {
    // Мировой босс — награда каждому участнику (вызывается по вкладу): ресурсы разных данжей мира
    add(`ore${tier}`, few(10, 15)); add(`ess${tier}`, few(6, 10)); add(`core${tier}`, few(1, 3));
    if (tier === 3) add('core2', n(1, 2)); // 27.12: мировой босс III мира — и Демонические сердца
    for (let j = n(2, 3); j > 0; j--) add(I.resId(tier, n(0, 5)));
    if (chanceN(DROP_K)) add(I.resId(tier, n(0, 5), true));
    if (chance(0.12)) add('luckStone');
    add('dust', n(3, 6));
    if (chance(0.25)) add('skillCrystal');
  }
  return { mats, items };
}

module.exports = { rollMats, BP_DROP, BP_DROP_LOW, DROP_K, RES_P, RUNE_P };
