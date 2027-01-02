// Мета-игра: инвентарь и экипировка, соединение (merge), руны, склад, магазины, призыв предметов,
// рынок и аукцион между игроками (с комиссией), батл-пасс, подписка, реклама, PvP-арена.
// Все действия приходят по сокету: socket.emit('act', { op, ... }, ack)
const I = require('./items');
const store = require('./store');

const DAY = 864e5;
const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
// Внешний вид: цвет имени и сияние видят все игроки, рамка аватара — у себя на панели. На силу не влияет.
// В каждом разделе две вещи за самоцветы (price, 💎), остальные — за GRAM (stars: цена в ⭐, в GRAM — по курсу, с GRAM-баланса)
const COSMETICS = {
  name: {
    // Красный и розовый цвет имени заняты опасным данжем (убийца / напавший) — у купивших они заменены на янтарный и бирюзовый
    crimson: { name: 'Янтарное имя', color: '#ffa64a', price: 900 }, azure: { name: 'Лазурное имя', color: '#6ac8ff', price: 900 },
    emerald: { name: 'Изумрудное имя', color: '#6aff9a', stars: 240 }, violet: { name: 'Фиолетовое имя', color: '#c890ff', stars: 240 },
    rose: { name: 'Бирюзовое имя', color: '#5ae6d0', stars: 240 }, gold: { name: 'Золотое имя', color: '#ffd36a', stars: 400 },
    reborn: { name: 'Имя Феникса', color: '#c6ff4a', grant: true }, // «Перерождение» (админка): прогресс с нуля по своей воле — не продаётся
  },
  aura: {
    frost: { name: 'Ледяное сияние', color: 0x8ad3ff, price: 1200 }, life: { name: 'Сияние жизни', color: 0x6aff8a, price: 1200 },
    flame: { name: 'Огненное сияние', color: 0xff6a2a, stars: 320 }, shadow: { name: 'Теневое сияние', color: 0x9a5aff, stars: 320 },
    gold: { name: 'Золотое сияние', color: 0xffd36a, stars: 400 },
    bloodny: { name: 'Сияние «Кровавая вьюга»', color: 0xb0123a, grant: true }, // Новый год: лавка Крампуса
    reborn: { name: 'Сияние Феникса', color: 0xfff0a0, grant: true }, // «Перерождение» (админка)
  },
  frame: {
    diamond: { name: 'Алмазная рамка', price: 1800 }, legend: { name: 'Легендарная рамка', price: 2700 },
    obsidian: { name: 'Обсидиановая рамка', stars: 720 }, celestial: { name: 'Небесная рамка', stars: 960 }, dragon: { name: 'Драконья рамка', stars: 1200 },
    pathfinder: { name: 'Рамка первопроходца', grant: true }, // новичкам за первую полную неделю входов — не продаётся
    founder: { name: 'Рамка основателя', grant: true }, // только в подарок основателям (первые 3 дня после открытия) — не продаётся
    veteran: { name: 'Рамка ветерана ЗБТ', grant: true }, // подарок участникам ЗБТ при релизе
    newyear: { name: 'Рамка «Новогодняя»', grant: true }, // Новый год: лавка Санты и финал «Письма Санте» (server/newyear.js)
    bloodny: { name: 'Рамка «Кровавая метель»', grant: true }, // Новый год: лавка Крампуса за кровавые снежинки
    ny2027: { name: 'Рамка «2027»', grant: true }, // 31.12: подарок «С Новым 2027!» при входе 31.12–2.01 (server/index.js)
    fortune: { name: 'Рамка Фортуны', grant: true }, // лотерея Фортуны: приз розыгрыша и лавка за пыль удачи (server/lottery.js)
    reborn: { name: 'Рамка Феникса', grant: true }, // «Перерождение» (админка); картинка — public/assets/ui/ava/reborn.webp
  },
  // 2.01: стили окон (рамка, заголовок, кнопки, разделители — public/assets/ui/skin/<id>_*.webp, CSS body.skin-<id>).
  // Цена — в GRAM (владелец), в ⭐ — столько же по курсу магазина (счёт ui_<id>: ⭐ или GRAM-баланс). Видны только владельцу
  ui: {
    eldmir: { name: 'Стиль окон «Эльдмир»', gram: 2 }, morgrat: { name: 'Стиль окон «Морграт»', gram: 5 },
    aelion: { name: 'Стиль окон «Аэлион»', gram: 5 }, obsidian: { name: 'Стиль окон «Обсидиан»', gram: 5 },
  },
};
// 2.01: пробная косметика (лотерея, ордена): на N дней, надевается сама, потом снимается и возвращается прежнее.
// pr.cosm.trial = { 'kind:id': до }, pr.cosm.tprev = { kind: что было надето }, pr.cosm.trem = { 'kind:id': напомнили }
const TRIAL_POOL = { ui: ['eldmir', 'morgrat', 'aelion', 'obsidian'], frame: ['obsidian', 'celestial', 'dragon'], name: ['emerald', 'violet', 'rose', 'gold'], aura: ['flame', 'shadow', 'gold'] };
const TRIAL_DAYS = { ui: 7, frame: 7, name: 5, aura: 3 };
const TRIAL_KIND = { ui: 'Стиль окон', frame: 'Рамка портрета', name: 'Цвет имени', aura: 'Сияние' };
const cosmHas = (pr, key) => { const C2 = pr.cosm || {}; return (C2.owned || []).includes(key) || ((C2.trial || {})[key] || 0) > Date.now(); };
function trialSweep(pr) {
  const C2 = pr.cosm; if (!C2 || !C2.trial) return false;
  let ch = false;
  for (const [key, until] of Object.entries(C2.trial)) {
    if (until > Date.now()) continue;
    delete C2.trial[key]; if (C2.trem) delete C2.trem[key]; ch = true;
    const [kind, id] = key.split(':');
    if (C2[kind] === id && !(C2.owned || []).includes(key)) { const pv = (C2.tprev || {})[kind]; C2[kind] = pv && cosmHas(pr, `${kind}:${pv}`) ? pv : null; }
  }
  return ch;
}
// Выдать пробную вещь вида kind (случайную из тех, что не куплены навсегда). Возвращает текст или null (всё уже куплено)
function trialGive(pr, kind, days = TRIAL_DAYS[kind]) {
  if (!TRIAL_POOL[kind]) return null;
  const C2 = (pr.cosm ??= { owned: [] }); C2.owned ??= []; C2.trial ??= {}; C2.tprev ??= {};
  trialSweep(pr);
  const free = TRIAL_POOL[kind].filter((id) => !C2.owned.includes(`${kind}:${id}`));
  if (!free.length) return null;
  const fresh = free.filter((id) => !(C2.trial[`${kind}:${id}`] > Date.now()));
  const id = (fresh.length ? fresh : free)[Math.floor(Math.random() * (fresh.length ? fresh : free).length)], key = `${kind}:${id}`;
  C2.trial[key] = Math.max(C2.trial[key] || 0, Date.now()) + days * 864e5;
  if (C2[kind] !== id) { if (!C2[kind] || (C2.owned.includes(`${kind}:${C2[kind]}`))) C2.tprev[kind] = C2[kind] || null; C2[kind] = id; }
  return `✨ ${COSMETICS[kind][id].name} — пробно на ${days} дн. (надето)`;
}
// ⭐ за стиль окон: GRAM × STAR_K / курс (при 0.004 GRAM за ⭐: 2 GRAM = 750 ⭐, 5 GRAM = 1875 ⭐) — оплата GRAM-балансом даёт ровно gram
const uiStars = (g) => Math.round((g / (Number(process.env.TON_PER_STAR) || 0.004)) * (Number(process.env.STAR_K) || 1.5));
// Награда за вход 7 дней подряд: день — по Москве; пропустил день — серия начинается заново, после 7-го — по кругу
const mskDay = (t = Date.now()) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
const LOGIN_REWARDS = [
  { gold: 1000, mats: { potHp: 5 } },
  { gold: 1500, mats: { dust: 1 } },
  { gems: 20, mats: { potHp2: 2 } },
  { gold: 2500, mats: { elxAtk: 1, elxDef: 1 } },
  { itemSpins: 1, mats: { dust: 2 } },
  { gems: 35, mats: { luckStone: 1 } },
  { heroSpins: 1, gems: 60, mats: { elxHero: 1, skillCrystal: 1 } },
];

// ---------- Баланс монетизации ----------
const SHOP = {
  bag: 60, bagSub: 80, wh: 150,
  marketFee: 0.10, marketFeeSub: 0.05, auctionFee: 0.12, marketSlots: 5, marketSlotsSub: 10, auctionSlots: 3,
  itemSpin: { price: 15, price10: 135 }, // Telegram Stars
  freeItemSpins: 1, freeItemSpinsSub: 2, // бесплатно каждый день
  pity: 80, // гарантированный легендарный предмет каждые 80 круток (добыча редкая — призыв за ⭐ не должен быть её заменой)
  gemsPerWish: 170, // было 100 → 125 → 170: снаряжение за самоцветы заметно дороже печатей // самоцветов за один призыв снаряжения, если печатей нет (≈ цене печати в ⭐; призыв героя — 160, server/wish.js)
  gems: { gems1: { gems: 330, amount: 50 }, gems2: { gems: 1090, amount: 150 }, gems3: { gems: 2240, amount: 300 }, gems4: { gems: 6480, amount: 800 } }, // пачки самоцветов за Stars
  pass: { levels: 30, xpPerLevel: 100, days: 30, xpK: 0.25, dayCap: 430 }, // опыт ордена ×0,25 и не больше 430 в день со всеми бонусами — весь орден (3000) не быстрее 7 дней
  // Сезонные ордена (Telegram Stars): каждый следующий включает все бонусы предыдущих, доплата — только разница в цене
  // Бесплатный орден — у всех игроков автоматически
  passFree: { tier: 0, id: 'free', icon: '🎖️', name: 'Орден Странника', price: 0, perks: ['Бесплатные награды всех 30 уровней сезона', 'Автобой 2 ч в день', 'Автобой без вас 1 ч в день'] },
  passTiers: [
    { tier: 1, id: 'bronze', icon: '🥉', name: 'Бронзовый орден', price: 104, perks: ['Хранилище клана: 5 вещей в сутки', 'Премиум-награды всех 30 уровней сезона', '+5% опыта и золота', 'Автобой 4 ч в день', 'Автобой без вас 2 ч в день'] },
    { tier: 2, id: 'silver', icon: '🥈', name: 'Серебряный орден', price: 209, perks: ['Хранилище клана: 5 вещей в сутки', 'Опыт ордена +15%', '+1 бесплатный призыв снаряжения в день', '+8% опыта и золота', 'Автобой 6 ч в день', 'Автобой без вас 3 ч в день'] },
    { tier: 3, id: 'gold', icon: '🥇', name: 'Золотой орден', price: 419, perks: ['Хранилище клана: 6 вещей в сутки', 'Автобой 10 ч в день', 'Автобой без вас 5 ч в день: выйдите из игры, герой фармит в данже сам', '+12% опыта и золота'] },
    { tier: 4, id: 'champion', icon: '👑', name: 'Орден Чемпиона', price: 839, perks: ['Хранилище клана: 6 вещей в сутки', 'Ресурсы и чертежи премиум-наград ×2', '+20% опыта и золота', 'Автобой без ограничений', 'Автобой без вас 8 ч в день'] },
    // Торговые ордена — только поверх Ордена Чемпиона: в цену входят все предыдущие ордена (server/trade.js — скидки комиссий)
    { tier: 5, id: 'merchant', icon: '🟢', name: 'Орден Купца', price: 1049, trade: true, perks: ['Хранилище клана: 7 вещей в сутки', 'Включает Орден Чемпиона и все предыдущие ордена', 'Автобой без ограничений', 'Автобой без вас 10 ч в день', 'Комиссия Торгового дома 17.5% вместо 20%', 'Комиссия вывода 9% вместо 10%', '+5 лотов в Торговом доме', 'Лоты висят 14 дней', 'Знак купца у ваших лотов', 'Выплаты — в первую очередь', '+1 печать снаряжения сразу'] },
    { tier: 6, id: 'magnate', icon: '🏦', name: 'Орден Магната', price: 1329, trade: true, perks: ['Хранилище клана: 7 вещей в сутки', 'Включает Орден Купца, Орден Чемпиона и все предыдущие ордена', 'Ресурсы и чертежи премиум-наград ×3', 'Автобой без вас 13 ч в день', 'Комиссия Торгового дома 15% вместо 20%', 'Комиссия вывода 7.5% вместо 10%', '+15 лотов в Торговом доме', 'Лоты висят 30 дней', 'Ваши лоты — вверху списка', 'Золотой знак магната у лотов', 'Выплаты — в первую очередь', '+3 печати снаряжения сразу'] },
    // Старшие ордена: больше автобоя и бонуса, комиссия снижается ступенями; полная скидка — в Ордене Вечности
    { tier: 7, id: 'warden', icon: '🛡️', name: 'Орден Хранителя', price: 1749, trade: true, perks: ['Хранилище клана: 8 вещей в сутки', 'Включает Орден Магната и все предыдущие ордена', 'Ресурсы и чертежи премиум-наград ×3', 'Автобой без вас 16 ч в день', '+20% опыта, +22% золота', 'Комиссия Торгового дома 14% вместо 20%', 'Комиссия вывода 7% вместо 10%', '+20 лотов в Торговом доме', '+5 печатей снаряжения сразу', '+1 бесплатный призыв снаряжения в день'] },
    { tier: 8, id: 'archon', icon: '⚜️', name: 'Орден Архонта', price: 2309, trade: true, perks: ['Хранилище клана: 8 вещей в сутки', 'Включает Орден Хранителя и все предыдущие ордена', 'Ресурсы и чертежи премиум-наград ×4', 'Автобой без вас 18 ч в день', '+20% опыта, +24% золота', 'Комиссия Торгового дома 13% вместо 20%', 'Комиссия вывода 6.5% вместо 10%', '+25 лотов в Торговом доме', '+7 печатей снаряжения сразу', '+500 💎 сразу'] },
    { tier: 9, id: 'dragon', icon: '🐉', name: 'Орден Дракона', price: 3009, trade: true, perks: ['Хранилище клана: 10 вещей в сутки', 'Включает Орден Архонта и все предыдущие ордена', 'Ресурсы и чертежи премиум-наград ×5', 'Мифический чертёж на 30 уровне', 'Автобой без вас 20 ч в день', '+20% опыта, +27% золота', 'Комиссия Торгового дома 12% вместо 20%', 'Комиссия вывода 6% вместо 10%', '+30 лотов в Торговом доме', '+10 печатей снаряжения сразу', '+1000 💎 сразу', 'Ещё +1 бесплатный призыв снаряжения в день'] },
    { tier: 10, id: 'eternal', icon: '💠', name: 'Орден Вечности', price: 3849, trade: true, perks: ['Хранилище клана: 10 вещей в сутки', 'Включает все ордена сезона', 'Ресурсы и чертежи премиум-наград ×6', 'Автобой без вас без ограничений', '+20% опыта, +30% золота', 'Комиссия Торгового дома 10% вместо 20%', 'Комиссия вывода 5% вместо 10%', '+40 лотов в Торговом доме', '+15 печатей снаряжения сразу', '+2000 💎 сразу', 'Два мифических чертежа на 30 уровне'] },
  ],
  autofarmTier: 3, // (старое) с какого ордена автобой был без лимита
  autofarmMin: { 0: 120, 1: 240, 2: 360, 3: 600, 4: -1, 5: -1, 6: -1, 7: -1, 8: -1, 9: -1, 10: -1 }, // минут автобоя в игре в день по ордену (−1 — без ограничений)
  autofarmOffMin: { 0: 60, 1: 120, 2: 180, 3: 300, 4: 480, 5: 600, 6: 780, 7: 960, 8: 1080, 9: 1200, 10: -1 }, // минут автобоя без игрока (вышел из игры) в день, отдельный запас; с Золотого ордена
  passXpGold: { 0: 0, 1: 0.05, 2: 0.08, 3: 0.12, 4: 0.2, 5: 0.2, 6: 0.2, 7: 0.22, 8: 0.24, 9: 0.27, 10: 0.3 }, // новый баланс: прокачка в десятки раз дольше — +30% было бы слишком сильно // бонус к опыту и золоту в бою по ордену (не складывается — берётся свой)
  sub: { price: 250, days: 30, xpBonus: 0.15, goldBonus: 0.15 },
  arena: { perDay: 5, perDaySub: 8 },
};
// Веса редкостей в призыве предметов (обычных нет)
// Баннер снаряжения: каждую неделю — свой «комплект недели» (класс), его вещи выпадают чаще
const gearBanner = (t = Date.now()) => {
  const week = Math.floor((t - Date.UTC(2024, 0, 1)) / (7 * DAY)), cls = Object.keys(I.CLASSES)[week % Object.keys(I.CLASSES).length];
  return { cls, name: I.CLASSES[cls].name, ends: Date.UTC(2024, 0, 1) + (week + 1) * 7 * DAY };
};
const ITEM_GACHA = { rare: 71.6, epic: 25, legendary: 3, mythic: 0.4 }; // эпик 30 → 25% (ценность вещей) // мифики редки и в добыче — призыв за ⭐ не должен быть проще

const isSub = (pr) => (pr.subUntil || 0) > Date.now();
// Размер инвентаря: база (подписка — больше) + надетая сумка
const bagBonus = (pr) => { const b = pr.equip && pr.equip.bag && I.findItem(pr, pr.equip.bag); return b ? I.BAG_SLOTS[b.rar] || 0 : 0; };
const bagSize = (pr) => (isSub(pr) ? SHOP.bagSub : SHOP.bag) + bagBonus(pr) + require('./vip').bag(pr); // 31.12: +5 мест за уровень VIP
// Склад: улучшается за золото (и самоцветы на последних уровнях)
const WH_UPGRADES = [
  { slots: 50, gold: 25000 }, // первый уровень — за золото, дальше — только за Stars
  { slots: 50, gold: 0, stars: 99, kind: 'whUp2' }, { slots: 50, gold: 0, stars: 149, kind: 'whUp3' },
  { slots: 50, gold: 0, stars: 199, kind: 'whUp4' }, { slots: 50, gold: 0, stars: 249, kind: 'whUp5' },
];
const whSize = (pr) => SHOP.wh + WH_UPGRADES.slice(0, pr.whLvl || 0).reduce((s, u) => s + u.slots, 0);
const inBagCount = (pr) => (pr.items || []).filter((i) => i.loc !== 'wh').length;

// ---------- Батл-пасс ----------
// Сезон орденов (30 дней) отсчитывается от релиза: первый сезон — с момента релиза. До релиза — прежний календарный сезон,
// но кончается он в момент релиза (всё равно обнуление). relAt — дата релиза из админки
let relAtFn = () => 0; // задаётся в createMeta (deps.relAt)
const relAt = () => relAtFn() || 0;
const SEASON_MS = SHOP.pass.days * DAY;
const CARRY_MS = 7 * DAY; // куплен за 7 дней до конца сезона — действует и весь следующий
// 2.01.2027: с 1 февраля сезон = календарный месяц по МСК (id = год*12 + месяц). Сезон, что идёт сейчас, тянется до 1.02 00:00 МСК
// (короткий «огрызок» старого 30-дневного сезона до 1.02 не начинается)
const MON0 = Date.UTC(2027, 0, 31, 21, 0), STUB = 15 * DAY;
const mskYM = (t) => { const d = new Date(t + 3 * 36e5); return [d.getUTCFullYear(), d.getUTCMonth()]; };
const monStart = (y, m) => Date.UTC(y, m, 1) - 3 * 36e5;
const oldK = (t, r) => { let k = Math.floor((t - r) / SEASON_MS); if (k > 0 && r + k * SEASON_MS > MON0 - STUB) k--; return k; };
const passSeason = (t = Date.now()) => {
  if (t >= MON0) { const [y, m] = mskYM(t); return y * 12 + m; }
  const r = relAt(); return r && t >= r ? 1000 + oldK(t, r) : Math.floor(t / SEASON_MS);
};
const passEnds = (t = Date.now()) => {
  if (t >= MON0) { const [y, m] = mskYM(t); return monStart(y, m + 1); }
  const r = relAt();
  if (r && t >= r) { const e = r + (oldK(t, r) + 1) * SEASON_MS; return e > MON0 - STUB ? MON0 : e; }
  const e = (Math.floor(t / SEASON_MS) + 1) * SEASON_MS; return r && r > t ? Math.min(e, r) : e;
};
const passStarts = (t = Date.now()) => {
  if (t >= MON0) { const [y, m] = mskYM(t); return monStart(y, m); }
  const r = relAt(); return r && t >= r ? r + oldK(t, r) * SEASON_MS : Math.floor(t / SEASON_MS) * SEASON_MS;
};
const nextSeason = () => passSeason(passEnds() + 1);
// Множитель ресурсов и чертежей премиум-наград по ордену (14.12) — по цене ордена; мифических чертежей на 30 уровне: Дракон 1, Вечность 2
const ORDER_K = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 3, 7: 3, 8: 4, 9: 5, 10: 6 };
const PASS_MYTH = (tier) => (tier >= 10 ? 2 : tier >= 9 ? 1 : 0);
const PASS_REWARDS = Array.from({ length: SHOP.pass.levels }, (_, i) => {
  const lvl = i + 1;
  const TRIAL = { 8: 'aura', 14: 'name', 22: 'frame', 26: 'ui' }; // 2.01: пробная косметика в бесплатной ветке ордена
  const free = TRIAL[lvl] ? { trial: TRIAL[lvl] } : lvl % 10 === 0 ? { heroSpins: 1 } : lvl % 5 === 0 ? { itemSpins: 1 } : lvl % 3 === 0 ? { gems: 50 } : { gold: 80 + lvl * 20 };
  // 14.12: вместо готовых вещей — чертежи мира героя (не старше III мира): lo — младшей редкости мира, hi — старшей, box — 30% старшей.
  // Мифические чертежи — только Орден Дракона (1) и Орден Вечности (2) на 30 уровне (passClaim)
  const RARE = { 5: 'lo', 10: 'lo', 15: 'lo', 20: 'hi', 25: 'hi', 30: 'hi' };
  // Материалы ордена ×1,5 к прежним (ковка стала ×2): за сезон 6 свитков мастера (было 4), 3 грандмастера (было 2), 8 сердец (было 5)
  const MATS = { 3: { chestWander: 2 }, 7: { ore: 30, ess: 15 }, 9: 'box1', 12: { core: 3 }, 17: { chestWander: 3 }, 21: 'box2', 24: { core: 5 }, 27: 'box1', 29: 'box2' }; // свитки → ларцы странника и свёртки с чертежами (12.12)
  const prem = RARE[lvl] ? { bp: RARE[lvl], n: 1 } : typeof MATS[lvl] === 'string' ? { bp: 'box', n: +MATS[lvl].slice(3) } : MATS[lvl] ? { mats: MATS[lvl] } : lvl % 2 ? { gold: 250 + lvl * 50 } : { itemSpins: 1 };
  return { lvl, free, prem };
});
function passOf(pr) {
  const s = passSeason();
  if (!pr.pass || pr.pass.season !== s) {
    // Орден, купленный за последние 7 дней сезона, переходит и на следующий сезон
    const c = pr.pass && pr.pass.carry && pr.pass.carry.season === s ? pr.pass.carry.tier : 0;
    const had = pr.pass && pr.pass.season !== s ? pr.pass.tier || 0 : 0; // для напоминания «новый сезон» (index.js)
    pr.pass = { season: s, xp: 0, tier: c, free: [], prem: [], had };
  }
  if (pr.pass.tier === undefined) pr.pass.tier = pr.pass.premium ? 2 : 0; // старый «премиум» за 300 ⭐ = Серебряный орден
  return pr.pass;
}
// ×2 на первую покупку пачки самоцветов: не покупал её — или покупал до «Снова ×2» в админке (старая отметка 1 < даты)
let gemX2At = () => 0;
const gemX2 = (pr, id) => { const t = (pr.gemFirst || {})[id]; return !t || t < gemX2At(); };
const passTier = (pr) => passOf(pr).tier;
// Сколько наград сезона уже можно забрать (светящаяся точка в меню)
const passReady = (pr) => {
  const ps = passOf(pr), lvl = Math.floor(ps.xp / SHOP.pass.xpPerLevel);
  let n = 0;
  for (let l = 1; l <= Math.min(lvl, SHOP.pass.levels); l++) { if (!ps.free.includes(l)) n++; if (ps.tier >= 1 && !ps.prem.includes(l)) n++; }
  return n;
};
function addPassXp(pr, n, raw = false) {
  const ps = passOf(pr);
  if (raw) { ps.xp = Math.min(SHOP.pass.levels * SHOP.pass.xpPerLevel, ps.xp + n); return; } // админка — как есть, без множителя и дневного предела
  const k = ps.tier >= 2 ? 1.15 : 1; // Серебряный орден и выше: опыт пропуска +15%
  const f = n * SHOP.pass.xpK * k * (1 + require('./collection').k(pr, 'passXp')); // Светоносцы в коллекции — опыт ордена быстрее
  const day = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // сутки МСК
  if (ps.day !== day) { ps.day = day; ps.dayXp = 0; }
  const add = Math.min(Math.max(0, SHOP.pass.dayCap - ps.dayXp), Math.floor(f) + (Math.random() < f % 1 ? 1 : 0));
  ps.dayXp += add;
  ps.xp = Math.min(SHOP.pass.levels * SHOP.pass.xpPerLevel, ps.xp + add);
}
// Счёт на орден: цена — разница с уже купленным в этом сезоне
// Личная цена ордена (админка → игрок → «Личная цена ордена»): { tier, stars } — разово, на один указанный орден.
// Пока орден не куплен — в окне орденов и в счёте цена из неё (без скидки первой покупки); после оплаты сгорает
const passDeal = (pr, tier) => (pr.passDeal && pr.passDeal.tier === tier && passTier(pr) < tier ? pr.passDeal : null);
function passInvoice(pr, tier) {
  const t = SHOP.passTiers[tier - 1], cur = passTier(pr);
  if (!t) return { error: 'Неизвестный орден' };
  if (cur >= tier) return { error: 'Этот орден уже открыт' };
  const paid = cur ? SHOP.passTiers[cur - 1].price : 0, deal = passDeal(pr, tier);
  if (deal) return { title: `${t.name} · личная цена`, description: `${cur ? 'Улучшение до ордена' : 'Сезонный орден'}: ${t.perks.join(', ')}`.slice(0, 255), amount: deal.stars, personal: true };
  return { title: `${t.name} · сезон`, description: cur ? `Улучшение до ордена: ${t.perks.join(', ')}` : `Сезонный орден: ${t.perks.join(', ')}`, amount: t.price - paid };
}

// ---------- Арена (асинхронное PvP: бой со снимком героя другого игрока) ----------
function fighter(deps, pr, heroId, name) {
  const C = deps.C, h = C.HEROES[heroId];
  const lvl = (pr.chars[heroId] || { level: 1 }).level;
  const st = deps.statsFor(heroId, lvl, pr);
  const g = I.gearStats(pr, heroId);
  return { name, hero: heroId, heroName: h.name, lvl, hp: st.maxHp, maxHp: st.maxHp, dmg: st.dmg,
    cd: h.cooldown / (1 + (g.aspd || 0) / 100), crit: 0.15 + (g.crit || 0) / 100, critDmg: 2 + (g.critDmg || 0) / 100,
    def: (g.def || 0) / 100, ls: (g.ls || 0) / 100, skill: 1 + (g.skill || 0) / 100, skills: deps.unlockedSkills(pr, heroId),
    power: Math.round(st.maxHp * 0.4 + st.dmg * 6 * (1 + (g.crit || 0) / 100) * (1 + (g.aspd || 0) / 100)) };
}
function simulate(a, b) {
  const log = [];
  const t = { [a.name]: 0, [b.name]: 0 };
  const sk = { a: 0, b: 0 };
  for (let time = 0; time < 60000; time += 100) {
    for (const [me, foe, key] of [[a, b, 'a'], [b, a, 'b']]) {
      if (me.hp <= 0 || foe.hp <= 0) continue;
      t[me.name] += 100;
      if (t[me.name] >= me.cd) {
        t[me.name] = 0;
        const crit = Math.random() < me.crit;
        const dmg = me.dmg * (0.85 + Math.random() * 0.3) * (crit ? me.critDmg : 1) * (1 - foe.def);
        foe.hp -= dmg; me.hp = Math.min(me.maxHp, me.hp + dmg * me.ls);
      }
      // Умения: чем больше открыто, тем чаще мощные удары
      sk[key] += 100;
      if (me.skills > 0 && sk[key] >= 6000 / me.skills) {
        sk[key] = 0;
        foe.hp -= me.dmg * 1.8 * me.skill * (1 - foe.def);
      }
    }
    if (a.hp <= 0 || b.hp <= 0) { log.push(time); break; }
  }
  const win = a.hp > 0 && (b.hp <= 0 || a.hp / a.maxHp >= b.hp / b.maxHp);
  return { win, aHp: Math.max(0, Math.round(a.hp)), bHp: Math.max(0, Math.round(b.hp)), time: log[0] || 60000 };
}

// ---------- Наценка на звёзды ----------
// Telegram оставляет разработчику ~65% цены звезды. Товары за ⭐ дороже в STAR_K раз, а оплата в GRAM/TON считается
// от базовой цены (⭐ / STAR_K) — выручка с обеих оплат почти одинаковая, а GRAM для игрока на треть дешевле и приходит сразу.
// Цены, которые и так только в GRAM (внешний вид, Рынок, взносы), не трогаем.
const STAR_K = Number(process.env.STAR_K) || 1.5;
const starPrice = (n) => Math.round(n * STAR_K); // ровно ×STAR_K — тогда цена в GRAM (⭐ / STAR_K) совпадает с прежней
if (STAR_K !== 1) {
  SHOP.itemSpin.price = starPrice(SHOP.itemSpin.price); SHOP.itemSpin.price10 = starPrice(SHOP.itemSpin.price10);
  for (const g of Object.values(SHOP.gems)) g.amount = starPrice(g.amount);
  for (const t of SHOP.passTiers) t.price = starPrice(t.price);
  SHOP.sub.price = starPrice(SHOP.sub.price);
  for (const u of WH_UPGRADES) if (u.stars) u.stars = starPrice(u.stars);
  { const C = require('./config'); C.GACHA.spinPrice = starPrice(C.GACHA.spinPrice); C.GACHA.spin10Price = starPrice(C.GACHA.spin10Price);
    for (const b of C.LOBBY_BACKGROUNDS) if (b.price > 0) b.price = starPrice(b.price); }
}
// Сколько золота вложено в ветку героя (для возврата при сбросе). Уровни, купленные до учёта, — по прежней цене (честно: не больше, чем платили)
function treeSpentInit(ch) {
  if (ch.treeGold !== undefined) return;
  let g = 0; for (const L of Object.values(ch.tree || {})) for (let i = 0; i < (L || 0); i++) g += I.treeCostOld(i);
  ch.treeGold = g;
}
module.exports = function createMeta(deps) {
  if (deps.gemX2At) gemX2At = deps.gemX2At;
  if (deps.relAt) relAtFn = deps.relAt;
  const { C, getProfile, saveProfiles, players, refreshPlayer, notifyUid, profiles } = deps;
  let market = { lots: [], auctions: [], seq: 1 };
  market = { ...market, ...store.readJSON('market.json', {}) };
  let saveTm = null;
  const save = () => {
    saveProfiles();
    clearTimeout(saveTm);
    saveTm = setTimeout(() => { try { store.writeJSON('market.json', market); } catch (e) { console.error('market save', e.message); } }, 300);
  };
  const tierOf = (p) => p.zoneTier || 1;
  const heroTier = (p) => Math.max(tierOf(p), p.char && p.char.level >= 30 ? 3 : p.char && p.char.level >= 15 ? 2 : 1);
  const F = (t) => I.TIER_MULT[t] || 1;
  const grant = (pr, item) => I.addItem(pr, item, bagSize(pr));
  // Ивент «Мастер кузни»: очки за редкость выкованного
  const FORGE_PTS = { rare: 1, epic: 3, legendary: 10, ancient: 20, mythic: 30, eternal: 60 };
  const MERGE_OFF = 'Соединения вещей больше нет: ненужные вещи разберите в кузнице — осколки идут в ковку';
  const FORGE_OFF = 'Кузница обновилась: вещи куются по чертежам — вкладка «📜 Ковка»';
  // Где добыть материал рецепта (подсказка в кузнице)
  // Обмен осколков: какой осколок нужен рецептам → из каких (3 штуки любого мира ступенью ниже) и за сколько золота
  const SHARD_SWAP = {
    shardL2: { from: ['shardE1', 'shardE2', 'shardE3', 'shardE4'], n: 3, gold: 10000 },
    shardA3: { from: ['shardL1', 'shardL2', 'shardL3', 'shardL4'], n: 3, gold: 30000 },
  };
  // 27.12: обмен ресурсов между соседними мирами: из младшего — 4 за 1, из старшего — 1 за 2 (+ золото)
  const resParts = (k) => { let m = /^(ore|ess|core)([1-4])$/.exec(k); if (m) return { pre: m[1], t: +m[2], suf: '' }; m = /^(drr?)([1-4])_(\d)$/.exec(k); return m ? { pre: m[1], t: +m[2], suf: '_' + m[3] } : null; };
  const resSwapOf = (k, M) => {
    const r = resParts(k); if (!r) return null;
    const opts = [];
    if (r.t < 4 && I.MATS[`${r.pre}${r.t + 1}${r.suf}`]) opts.push({ to: k, from: `${r.pre}${r.t + 1}${r.suf}`, n: 1, get: 2, gold: 100 * r.t });
    if (r.t > 1 && I.MATS[`${r.pre}${r.t - 1}${r.suf}`]) opts.push({ to: k, from: `${r.pre}${r.t - 1}${r.suf}`, n: 4, get: 1, gold: 200 * r.t });
    if (!opts.length) return null;
    const o = opts.find((x) => (M[x.from] || 0) >= x.n) || opts[0];
    return { ...o, fromName: I.MATS[o.from].name, have: M[o.from] || 0 };
  };
  const srcOf = (k) => { const m = I.MATS[k]; if (!m) return ''; if (m.kind === 'res') return `Данж «${I.DG_NAMES[m.tier][m.dg]}»${m.rareRes ? ', полубосс и босс' : ''}`; if (m.kind === 'shard') return 'Разбор вещей'; return ''; };
  const UPGRADE_OFF = 'Повышения редкости больше нет: вещи куются по чертежам';
  const forgePts = (p, rar) => { if (FORGE_PTS[rar] && deps.quest) try { deps.quest(p.uid, 'forge', FORGE_PTS[rar]); } catch { /* ивент — не главное */ } }; // добыча и призыв: дубликат усиливает оригинал
  const put = (pr, item) => I.addItem(pr, item, bagSize(pr), false); // покупка: предмет как есть
  const grantMsg = (res) => (res.dupe ? `Дубликат! ${I.itemView(res.item).name} усилен` : `Получено: ${I.itemView(res.item).name}`);
  const matName = (id, n) => `${I.MATS[id].icon} ${I.MATS[id].name}${n > 1 ? ` ×${n}` : ''}`;
  // Подпись награды пропуска с материалами (свитки, руда, сердца — для мира игрока); у остальных наград подпись строит клиент
  const rwT = (r, tier) => (r.trial ? { ...r, t: `✨ ${TRIAL_KIND[r.trial]} · ${TRIAL_DAYS[r.trial]} дн. (пробно)` } : r.mats ? { ...r, t: Object.entries(r.mats).map(([k, n]) => matName(matKey(k, tier), n)).join(', ') } : r);
  // Премиум-награды ордена (14.12): ресурсы и чертежи × множитель ордена (ORDER_K), золото и печати ×2 с Ордена Чемпиона
  const passPrem = (r, tier) => { const k = ORDER_K[tier] || 1, g = tier >= 4 ? 2 : 1;
    return { ...r, n: r.n && r.n * k, gold: r.gold && r.gold * g, itemSpins: r.itemSpins && r.itemSpins * g,
      mats: r.mats && Object.fromEntries(Object.entries(r.mats).map(([m, n]) => [m, n * k])) }; };
  const bpWorld = (p) => Math.min(3, heroTier(p)); // чертежи ордена — не старше III мира; мифические (IV мир) — только на 30 уровне старших орденов
  const rarLow = (r) => I.ITEM_RARITIES[r].name.toLowerCase();
  const bpLabel = (p, kind, n) => { const R = I.BP_RAR[bpWorld(p)];
    const t = kind === 'myth' ? 'мифический' : kind === 'hi' ? rarLow(R[R.length - 1]) : kind === 'lo' ? rarLow(R[0]) : `${rarLow(R[0])} или ${rarLow(R[R.length - 1])}`;
    return R[0] === R[R.length - 1] && kind === 'box' ? `📜 ${rarLow(R[0])} чертёж${n > 1 ? ` ×${n}` : ''}` : `📜 ${t} чертёж${n > 1 ? ` ×${n}` : ''}`; };
  function passBp(p, pr, kind, n) {
    const bt = kind === 'myth' ? 4 : bpWorld(p), R = I.BP_RAR[bt], cls = I.classOf(p.heroId), out = [];
    for (let i = 0; i < n; i++) {
      const rar = kind === 'myth' ? 'mythic' : kind === 'hi' || (kind === 'box' && Math.random() < 0.3) ? R[R.length - 1] : R[0];
      const bp = I.rollBlueprint(bt, rar, false, cls); if (!bp) continue;
      I.addMat(pr, bp, 1); out.push(`${matName(bp, 1)} (${rarLow(rar)})`);
    }
    return out.join(', ');
  }
  function passPremView(p, r, tier) {
    const x = passPrem(r.prem, tier || 1), myth = r.lvl === SHOP.pass.levels ? PASS_MYTH(tier) : 0;
    const t = (x.bp ? bpLabel(p, x.bp, x.n) : rwT(x, heroTier(p)).t || '') + (myth ? ` + ${bpLabel(p, 'myth', myth)}` : '');
    return t ? { ...x, t } : x;
  }
  // Ключи 'ore' / 'ess' / 'core' в наградах — материал мира tier
  const matKey = (k, tier) => (['ore', 'ess', 'core'].includes(k) ? `${k}${tier}` : k);
  // Цена материала в лавке мира tier (у материалов мира цена своя, свитки и зелья дорожают по миру лавки)
// Новый баланс: золота с монстров вчетверо меньше — цены лавок снижены, чтобы ~1 час фарма своего мира хватало
  // на запас зелий и пару эликсиров, а вещи лавки оставались запасным вариантом (дешевле продажи назад не бывает)
  const B2K = { potion: 0.4, elixir: 0.25, mat: 0.4, scroll: 0.5 }; // зелья — вдвое дороже прежнего снижения: осторожнее в бою, автобой тратит золото
  const b2k = (kind) => (require('./mobs').bal2() ? B2K[kind] || 1 : 1);
  const shopPrice = (id, tier) => Math.max(Math.round(I.MATS[id].price * (I.MATS[id].tier ? 1 : F(tier)) * b2k(I.MATS[id].kind)), Math.round((I.MATS[id].buy || 0) * (I.MATS[id].tier ? 1 : F(tier)) * 1.5));

  // ---------- Витрины магазинов (обновляются раз в день, свои в каждом мире) ----------
  const shopCache = new Map();
  const ITEM_PRICE = { common: 400, rare: 2000, epic: 9000 }; // лавка — запасной вариант: хорошие вещи дают боссы, кузница и призыв
  const RUNE_PRICE = { common: 800, rare: 3500, epic: 12000 };
  // Вставка и извлечение рун — дорогие, чтобы руны не переставляли «когда захочется»: [золото вставки, золото извлечения, 💎 извлечения]
  // по редкости руны, × множитель мира руны. Извлечение в тот же день (МСК) дорожает: 2-е ×2, 3-е ×3…
  const RUNE_SOCK = { common: [300, 1000, 0], rare: [1200, 4000, 0], epic: [4000, 12000, 0], legendary: [12000, 30000, 50], ancient: [20000, 50000, 100], mythic: [30000, 75000, 150] };
  const sockCost = (rune) => Math.round((RUNE_SOCK[rune.rar] || RUNE_SOCK.common)[0] * F(rune.tier || 1));
  const unsockCost = (pr, rune) => {
    const day = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
    if (!pr.unsock || pr.unsock.day !== day) pr.unsock = { day, n: 0 };
    const k = 1 + pr.unsock.n, c = RUNE_SOCK[rune.rar] || RUNE_SOCK.common;
    return { gold: Math.round(c[1] * F(rune.tier || 1) * k), gems: c[2] * k, k };
  };
  function offers(kind, tier, cls = null) {
    if (kind !== 'equip') cls = null; // снаряжение — под класс героя, остальное одинаково для всех
    const key = `${dayKey()}:${kind}:${tier}:${cls || ''}`;
    if (shopCache.has(key)) return shopCache.get(key);
    const list = [];
    const B2 = require('./mobs').bal2();
    const price = (rar) => Math.round(ITEM_PRICE[rar] * F(tier) * (B2 ? 0.35 : 1));
    const matOffer = (mat, limit = 0, price = 0) => list.push({ oid: list.length, mat, price: price || shopPrice(mat, tier), limit: limit || I.MATS[mat].limit || 0 });
    if (kind === 'equip') {
      // По обычному и редкому предмету на каждый слот и два эпических на день
      // Только то, что может надеть класс героя
      const mk = (cat, rar) => { const fit = I.TEMPLATES[cat] && I.plainTpls(cat).filter((t) => !cls || I.canWear({ cat, tpl: t }, I.CLASSES[cls].heroes[0])); return I.createItem(cat, rar, tier, fit && fit.length ? fit[Math.floor(Math.random() * fit.length)] : null); };
      for (const cat of I.WEAR_CATS) for (const rar of ['common', 'rare']) list.push({ oid: list.length, item: mk(cat, rar), price: price(rar) });
      list.push({ oid: list.length, item: I.createBag('rare', tier), price: Math.round(40000 * F(tier) * (B2 ? 0.4 : 1)) }); // сумка — дорогое удовольствие
    } else if (kind === 'runes') {
      for (const rar of ['common', 'common', 'common', 'rare', 'rare', 'rare', 'epic']) list.push({ oid: list.length, item: I.createItem('rune', rar, tier), price: Math.round(RUNE_PRICE[rar] * F(tier) * (B2 ? 0.4 : 1)) });
    } else if (kind === 'smith') {
      // Руда и эссенция: в Эльдмире дёшево, в мирах II–IV — своего мира, дороже и с меньшим лимитом
      // Цена и дневной лимит — чтобы покупка не заменяла фарм целиком (руда 25 💰, до 40 в день; эссенция 60 💰, до 20 в день)
      if (tier === 1) { matOffer('ore1', 40, 25); matOffer('ess1', 20, 60); }
      // Миры II–IV: материалы своего мира вдвое дороже обычной цены и вдвое меньше лимит — основной путь всё равно фарм
      else if (I.MATS['ore' + tier]) { matOffer('ore' + tier, 20, I.MATS['ore' + tier].price * 2); matOffer('ess' + tier, 10, I.MATS['ess' + tier].price * 2); }
    } else {
      for (const m of ['potHp', 'potHp2', 'potRes', 'elxAtk', 'elxDef', 'elxAgi', 'elxMind', 'elxWind', 'elxFury', 'elxVamp']) matOffer(m); // свиток возвращения убран: в город ведёт кнопка навигации
    }
    shopCache.set(key, list);
    return list;
  }
  const SHOP_KINDS = ['equip', 'alchemy', 'runes', 'smith'];

  function invView(p) {
    const pr = getProfile(p.uid);
    const st = I.setState(pr, p.heroId);
    return {
      items: (pr.items || []).map(I.itemView), equip: pr.equip, gear: I.gearStats(pr, p.heroId), gold: pr.gold, memory: require('./collection').view(pr), heroesN: (pr.heroes || []).length,
      mats: Object.entries(pr.mats || {}).filter(([id, n]) => n > 0 && I.MATS[id]).map(([id, n]) => I.matView(id, n, tierOf(p))),
      sets: { counts: st.counts, active: st.active, cls: st.cls, clsName: st.cls ? I.CLASSES[st.cls].name : null },
      bagSize: bagSize(pr), bagBase: isSub(pr) ? SHOP.bagSub : SHOP.bag, whSize: whSize(pr), whLvl: pr.whLvl || 0, whNext: WH_UPGRADES[pr.whLvl || 0] || null, whMax: WH_UPGRADES.length, sub: isSub(pr) ? pr.subUntil : 0, buffs: pr.buffs || {}, tier: tierOf(p),
      hero: { id: p.heroId, level: p.char.level, dupes: (pr.heroDupes || {})[p.heroId] || 0, unlocked: deps.unlockedSkills(pr, p.heroId), cls: I.classOf(p.heroId),
        skillUp: C.HEROES[p.heroId].skills.map((sk, i) => { const L = skillLv(pr, p.heroId, i); return { lvl: L, max: p.char.level, bonus: Math.round((I.skillMul(L) - 1) * 100), next: Math.round((I.skillMul(L + 1) - 1) * 100), cost: I.skillUpCost(L) }; }),
        dust: (pr.mats || {}).dust || 0, crystals: (pr.mats || {}).skillCrystal || 0,
        // Зал мастеров: ветка характеристик и мастерство пассивки
        tree: Object.fromEntries(Object.entries(I.TREE).map(([k, n]) => { const L = ((p.char.tree || {})[k]) || 0; return [k, { name: n.name, desc: n.desc, per: n.stats, lvl: L, max: I.TREE_MAX, req: I.treeReq(L), cost: I.treeCost(L) }]; })),
        skillReset: skillBack(pr, p.heroId),
        treeReset: { ...I.TREE_RESET, back: (() => { treeSpentInit(p.char); return Math.floor(p.char.treeGold * I.TREE_RESET.refund); })() },
        pas: (() => { const L = p.char.pasLv || 1; return { lvl: L, max: I.PAS_MAX, req: I.pasReq(L), cost: I.pasCost(L), pct: Math.round(I.pasPct(L) * 100), next: Math.round(I.pasPct(L + 1) * 100) }; })() },
      // Все характеристики героя с учётом снаряжения, комплектов, эликсиров, спутника и Зала мастеров
      full: (() => {
        const raw = {}, g = I.gearStats(pr, p.heroId, raw), H = C.HEROES[p.heroId], st = deps.statsFor(p.heroId, p.char.level, pr);
        return { hp: st.maxHp, dmg: st.dmg, res: st.resMax, resName: H.resource.name, regen: H.resource.regen, range: H.range,
          atkSec: Math.round(1000 / (H.cooldown / (1 + (g.aspd || 0) / 100)) * 100) / 100, aspd: g.aspd || 0, atkP: g.atkP || 0, hpP: g.hpP || 0,
          crit: Math.round((15 + (g.crit || 0)) * 10) / 10, critDmg: 200 + (g.critDmg || 0), def: g.def || 0, ls: g.ls || 0, skill: g.skill || 0, cdr: g.cdr || 0,
          ms: Math.round(H.speed * (1 + (g.ms || 0) / 100)), msP: g.ms || 0, gold: g.gold || 0, xp: g.xp || 0, bp: deps.bonusParts ? deps.bonusParts(p, pr) : null, luck: Math.round((I.buffLuck(pr) - 1) * 100), caps: I.CAPS, raw };
      })(),
      classNames: Object.fromEntries(Object.entries(I.CLASSES).map(([k, c]) => [k, `${c.icon} ${c.name}`])),
      power: (({ hp, dmg, crit, power }) => ({ hp, dmg: Math.round(dmg), crit: Math.round(crit * 100), power }))(fighter(deps, { ...pr, buffs: {}, food: null }, p.heroId, '')), // без эликсиров и еды — как в рейтинге
      itemSpins: pr.itemSpins || 0, heroSpins: pr.paidSpins || 0, freeItemSpins: freeSpinsLeft(pr), pity: typeof pr.pity === 'number' ? pr.pity : 0, pityMax: SHOP.pity, pityE: pr.pityE || 0, gems: pr.gems || 0, glitter: pr.glitter || 0, gemsPerWish: SHOP.gemsPerWish, gearBanner: gearBanner(),
      attrs: I.ATTRS, rarities: I.ITEM_RARITIES, rarOrder: I.RARITY_ORDER, cats: I.CATEGORIES, slots: I.SLOT_ORDER, slotNames: I.SLOT_NAMES,
    };
  }
  const freeSpinsLeft = (pr) => (pr.freeItemDay === dayKey() ? pr.freeItemLeft || 0 : (isSub(pr) ? SHOP.freeItemSpinsSub : SHOP.freeItemSpins) + (passTier(pr) >= 2 ? 1 : 0) + (passTier(pr) >= 7 ? 1 : 0) + (passTier(pr) >= 9 ? 1 : 0)); // Серебряный, Хранитель, Дракон: +1 в день
  // Какой день серии забирать сегодня: next — номер (0–6), streak — дней подряд
  function loginState(pr) {
    const L = pr.login || {}, today = mskDay(), yest = mskDay(Date.now() - 864e5);
    if (L.last === today) return { last: L.last, next: L.day, streak: L.streak || 1, done: true };
    const cont = L.last === yest;
    return { last: L.last, next: cont ? ((L.day ?? -1) + 1) % 7 : 0, streak: cont ? L.streak || 0 : 0, done: false };
  }
  function loginView(p, pr) {
    const L = loginState(pr), t = tierOf(p);
    const label = (r) => [r.gold && `💰 ${r.gold}`, r.gems && `💎 ${r.gems}`, r.itemSpins && `🎁 ×${r.itemSpins}`, r.heroSpins && `🔮 ×${r.heroSpins}`,
      ...Object.entries(r.mats || {}).map(([k, n]) => `${I.MATS[matKey(k, t)].name}${n > 1 ? ' ×' + n : ''}`)].filter(Boolean);
    const nb = weekGift(pr); // новичку на 7-й день первой недели — ещё рамка и мифическая вещь
    return { card: cardReady(pr), day: L.next, done: L.done, streak: L.streak, days: LOGIN_REWARDS.map((r, i) => ({ i, items: [...label(r), ...(i === 6 && nb ? ['🖼️ Рамка первопроходца', '✨ Мифическая вещь (личная)'] : [])],
      art: Object.keys(r.mats || {}).map((k) => matKey(k, t))[0] || null, big: i === 6, nb: i === 6 && nb })) };
  }
  // Подарок первой недели: только новичкам и только один раз (за первую полную серию из 7 дней)
  const weekGift = (pr) => !pr.week1 && !!(deps.newbie && deps.newbie(pr));
  const STARTER_MS = 72 * 3600e3;
  // Набор новичка — 72 ч от регистрации, но не раньше релиза (02.12): у ветеранов ЗБТ дата регистрации ноябрьская, а начали они заново
  const starterFrom = (pr) => Math.max(pr.created || 0, relAt());
  const mskDayKey = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  // Можно ли купить особый товар (null — можно, иначе причина)
  function canBuy(kind, pr) {
    if (kind === 'step') return pr.stepBought ? 'Пакет «Первый шаг» уже куплен' : null;
    if (/^ui_/.test(kind)) return ((pr.cosm && pr.cosm.owned) || []).includes('ui:' + kind.slice(3)) ? 'Этот стиль уже куплен' : null;
    if (kind !== 'starter') return null;
    if (pr.starterBought) return 'Набор новичка уже куплен';
    if (Date.now() > starterFrom(pr) + STARTER_MS) return 'Предложение для новичков закончилось';
    return null;
  }
  const cardReady = (pr) => !!(pr.card && pr.card.until > Date.now() && pr.card.last !== mskDayKey());
  function compView(pr) {
    const C2 = pr.comp || { owned: [], active: null };
    return { gems: pr.gems || 0, active: C2.active || null, list: Object.entries(I.COMPANIONS).filter(([id, c]) => !c.grant || C2.owned.includes(id)).map(([id, c]) => ({ id, name: c.name, rare: c.rare, price: c.price, art: c.art, w: c.w, h: c.h,
      bonus: Object.entries(c.bonus).map(([k, v]) => `${I.ATTRS[k] ? I.ATTRS[k][0] : k} +${v}%`).join(', '), owned: C2.owned.includes(id) })) };
  }
  function cosmView(pr) {
    trialSweep(pr);
    const C2 = pr.cosm || { owned: [] };
    const sale = deps.uiSale ? deps.uiSale() : null;
    return { gems: pr.gems || 0, sale, cur: { name: C2.name || null, aura: C2.aura || null, frame: C2.frame || null, ui: C2.ui || null },
      list: Object.entries(COSMETICS).flatMap(([kind, L]) => Object.entries(L).filter(([id, c]) => !c.grant || C2.owned.includes(`${kind}:${id}`)).map(([id, c]) => ({ grant: !!c.grant, id: `${kind}:${id}`, kind, key: id, name: c.name, price: c.price || 0, gram: c.gram ? c.gram * 1e9 : c.stars ? deps.gram.nano(c.stars) : 0, xtr: c.gram ? uiStars(c.gram) : 0, trial: ((C2.trial || {})[`${kind}:${id}`] || 0) > Date.now() ? C2.trial[`${kind}:${id}`] : 0,
        color: typeof c.color === 'number' ? '#' + c.color.toString(16).padStart(6, '0') : c.color || null, owned: C2.owned.includes(`${kind}:${id}`) }))) };
  }
  // Что видно другим: цвет имени и цвет сияния
  const cosmLook = (pr) => { trialSweep(pr); const C2 = pr.cosm || {}; return { nc: C2.name ? COSMETICS.name[C2.name].color : null, au: C2.aura ? COSMETICS.aura[C2.aura].color : null, fr: C2.frame || null, st: C2.st || null }; }; // st — короткий статус над ником («Перерождение»)
  const skillLv = (pr, heroId, i) => ((pr.skillLv || {})[heroId] || [])[i] || 1;
  // Сброс умений героя (22.12): 300 💎 + 3 пыли (как сброс ветки); назад — вся пыль и кристаллы мастерства, 50% золота
  const skillBack = (pr, heroId) => {
    const b = { gems: I.TREE_RESET.gems, dust: I.TREE_RESET.dust, refund: I.TREE_RESET.refund, backDust: 0, backCrystal: 0, back: 0, any: false };
    for (const L0 of (pr.skillLv || {})[heroId] || []) for (let L = 1; L < (L0 || 1); L++) {
      const c = I.skillUpCost(L); b.backDust += c.dust; b.backCrystal += c.skillCrystal || 0; b.back += c.gold; b.any = true;
    }
    b.back = Math.floor(b.back * b.refund);
    return b;
  };
  const equipped = (pr, id) => Object.values(pr.equip || {}).includes(id);
  // Журнал покупок в лавках за сегодня (для возврата)
  const todayBuys = (pr) => (pr.buys || []).filter((b) => b.day === dayKey());
  const logBuy = (pr, b) => {
    pr.buys = [...todayBuys(pr), { ...b, id: Math.random().toString(36).slice(2, 9), day: dayKey(), at: Date.now() }].slice(-60);
  };

  // Выдать награду (батл-пасс, реклама)
  function reward(pr, r, tier) {
    const out = [];
    if (r.gold) { pr.gold += r.gold; out.push(`💰 ${r.gold}`); }
    if (r.itemSpins) { pr.itemSpins = (pr.itemSpins || 0) + r.itemSpins; out.push(`🎁 печать снаряжения ×${r.itemSpins}`); }
    if (r.gems) { pr.gems = (pr.gems || 0) + r.gems; out.push(`💎 ${r.gems} самоцветов`); }
    if (r.heroSpins) { pr.paidSpins = (pr.paidSpins || 0) + r.heroSpins; out.push(`🔮 печать призыва ×${r.heroSpins}`); }
    if (r.trial) { const t = trialGive(pr, r.trial); if (t) out.push(t); else { pr.gold += 1000; out.push('💰 1000 (эта косметика уже куплена навсегда)'); } }
    if (r.item) out.push(grantMsg(grant(pr, I.rollItem(tier, { [r.item]: 1 }))));
    for (const [k, n] of Object.entries(r.mats || {})) { const id = matKey(k, tier); I.addMat(pr, id, n); out.push(matName(id, n)); }
    return out.join(', ');
  }
  // Открыть платный ларец
  function openChest(p, pr, id, d) {
    const t = tierOf(p);
    // Новая ковка (12.12): ларцы дают чертежи и ресурсы вместо свитков и готовых вещей
    const got = {}, add = (k, n = 1) => { if (k && n > 0) { I.addMat(pr, k, n); got[k] = (got[k] || 0) + n; } };
    const res = (n, rare = false) => { for (let i = 0; i < n; i++) add(I.resId(t, Math.floor(Math.random() * 6), rare)); };
    const R = I.BP_RAR[t] || I.BP_RAR[1], hi = R[R.length - 1], cls = I.CLASSES[d && d.cls] ? d.cls : I.classOf(p.heroId);
    if (id === 'kitSmith') { add(`ore${t}`, 45); add(`ess${t}`, 23); res(10); res(1, true); }
    else if (id === 'chestLegend') { add(I.rollBlueprint(t, hi, false, cls)); res(3, true); add(`core${t}`, 2); }
    else if (id === 'chestSet') { // «Ларец мастера»: чертёж вещи комплекта своей группы и все ресурсы данжей к нему
      const bp = I.rollBlueprint(t, Math.random() < 0.15 ? hi : R[0], true, cls, true);
      add(bp); if (bp) for (const [k, n] of Object.entries(I.bpRecipe(bp).need)) if (I.MATS[k].kind === 'res') add(k, n);
    }
    else if (id === 'chestWander') { res(5); if (Math.random() < 0.25) res(1, true); }
    else if (id === 'bpBox') add(I.rollBlueprint(t, Math.random() < 0.3 ? hi : R[0], false, cls));
    else return null;
    return Object.entries(got).map(([k, n]) => matName(k, n)).join(', ');
  }

  // Полученные титулы: награды (pr.titles), мастерство по достигнутому уровню и текущий (старые титулы, выданные до списка)
  const MS_TITLE_LV = { 5: 'Мастер Горизонта', 15: 'Великий мастер', 30: 'Легенда Горизонта', 50: 'Вечный странник' }; // как MASTERY.titles в index.js
  const titleList = (pr) => {
    const ms = (pr.mastery && pr.mastery.lv) || 0;
    return [...new Set([...(pr.titles || []), ...Object.entries(MS_TITLE_LV).filter(([lv]) => ms >= +lv).map(([, t]) => t), ...(pr.title ? [pr.title] : [])])];
  };
  const OPS = {
    inv: (p) => ({ inv: invView(p) }),
    // ---------- Спутники ----------
    companions(p, d, pr) { return { comp: compView(pr) }; },
    companionBuy(p, d, pr) {
      const id = String(d.id || ''), c = Object.hasOwn(I.COMPANIONS, id) ? I.COMPANIONS[id] : null;
      if (!c || !c.art || c.grant) return { error: 'Этот спутник пока недоступен' };
      const C2 = (pr.comp ??= { owned: [], active: null });
      if (C2.owned.includes(id)) return { error: 'Уже есть' };
      if ((pr.gems || 0) < c.price) return { error: `Нужно ${c.price} 💎` };
      pr.gems -= c.price; C2.owned.push(id); C2.active = id;
      deps.companionChanged(p.uid);
      return { toast: `🐾 ${c.name} теперь с вами!`, comp: compView(pr) };
    },
    companionSet(p, d, pr) {
      const id = d.id ? String(d.id) : null, C2 = (pr.comp ??= { owned: [], active: null });
      if (id && !C2.owned.includes(id)) return { error: 'Сначала получите этого спутника' };
      C2.active = id;
      deps.companionChanged(p.uid);
      return { toast: id ? `🐾 ${I.COMPANIONS[id].name} рядом с вами` : 'Спутник отдыхает', comp: compView(pr) };
    },
    // ---------- Титулы (17.12): выбрать один из полученных — его видят в профиле игрока ----------
    titles(p, d, pr) { return { titles: titleList(pr), cur: pr.title || null }; },
    titleSet(p, d, pr) {
      const t = d.t ? String(d.t) : null;
      if (t && !titleList(pr).includes(t)) return { error: 'Этого титула у вас нет' };
      if (pr.title && !Object.values(MS_TITLE_LV).includes(pr.title) && !(pr.titles || []).includes(pr.title)) (pr.titles ??= []).push(pr.title); // старый титул (например, «Ветеран ЗБТ») не теряется
      pr.title = t;
      return { toast: t ? `🎖️ Титул «${t}»` : 'Титул снят', titles: titleList(pr), cur: pr.title || null };
    },
    // ---------- Внешний вид ----------
    cosmetics(p, d, pr) { return { cosm: cosmView(pr) }; },
    cosmeticBuy(p, d, pr) {
      const [kind, id] = String(d.id || '').split(':'), c = COSMETICS[kind] && Object.hasOwn(COSMETICS[kind], id) ? COSMETICS[kind][id] : null;
      if (!c) return { error: 'Нет такого' };
      if (c.grant) return { error: 'Это не продаётся — только подарок основателям' };
      if (kind === 'ui') return { error: 'Стиль окон — через оплату ⭐ или GRAM' };
      const C2 = (pr.cosm ??= { owned: [] });
      if (C2.owned.includes(d.id)) return { error: 'Уже куплено' };
      if (c.stars) { // за GRAM — с GRAM-баланса (server/trade.js)
        const nano = deps.gram.nano(c.stars);
        if (!deps.gram.spend(p.uid, nano, `Внешний вид: ${c.name}`)) return { error: `Нужно ${deps.gram.fmt(nano)} GRAM — пополните GRAM-кошелёк`, needGram: true };
      } else {
        if ((pr.gems || 0) < c.price) return { error: `Нужно ${c.price} 💎` };
        pr.gems -= c.price;
      }
      C2.owned.push(d.id); C2[kind] = id;
      deps.cosmeticsChanged(p.uid);
      return { toast: `✨ ${c.name} — куплено и надето`, cosm: cosmView(pr) };
    },
    cosmeticSet(p, d, pr) {
      const kind = String(d.kind || ''), id = d.id ? String(d.id) : null;
      if (!COSMETICS[kind] || !Object.hasOwn(COSMETICS, kind)) return { error: 'Нет такого' };
      const C2 = (pr.cosm ??= { owned: [] });
      if (id && !cosmHas(pr, `${kind}:${id}`)) return { error: 'Сначала купите' };
      C2[kind] = id;
      deps.cosmeticsChanged(p.uid);
      if (kind !== 'ui' || !id) { if (C2.tprev) delete C2.tprev[kind]; } // выбрал сам — после пробной вещи вернём его выбор
      return { toast: id ? `✨ ${COSMETICS[kind][id].name} — надето` : 'Снято', cosm: cosmView(pr) };
    },
    // Уведомления в Telegram: вкл/выкл (Настройки)
    notify(p, d, pr) { if (typeof d.on === 'boolean') { pr.notifyOff = !d.on; if (d.on) pr.pushBlocked = false; } return { notify: !pr.notifyOff, tg: String(p.uid).startsWith('tg') }; },
    // ---------- Награда за вход ----------
    login(p, d, pr) { return { login: loginView(p, pr) }; },
    // «Путь новичка»: награды за 5 / 10 / 15 / 20 уровень забираются кнопкой (index.js — newbieView, newbieClaim)
    newbie(p, d, pr) { return { newbie: deps.newbieView(p, pr) }; },
    // Награда за Перерождение (админка): окно при входе, кнопка «Забрать»
    rbGift(p, d, pr) {
      const g = pr.rbGift;
      if (!g) return { rbGift: null };
      const comp = g.comp && I.COMPANIONS[g.comp];
      const list = ['Ник и сияние Феникса', ...(g.frame ? ['Рамка Феникса'] : []), `Статус «${g.st}» над ником`, 'Титул «🔥 Перерождённый»', ...(comp ? [`Спутник «${comp.name}»`] : []), ...(g.gems ? [`${g.gems} 💎`] : []), 'Бесплатная смена ника', 'Следующий призыв героя — легендарный', 'Место в Зале славы энциклопедии'];
      if (!d.claim) return { rbGift: { list } };
      const C2 = (pr.cosm ??= { owned: [] }); C2.owned ??= [];
      for (const k of ['name:reborn', 'aura:reborn', ...(g.frame ? ['frame:reborn'] : [])]) if (!C2.owned.includes(k)) C2.owned.push(k);
      C2.name = 'reborn'; C2.aura = 'reborn'; if (g.frame) C2.frame = 'reborn'; C2.st = g.st;
      const title = '🔥 Перерождённый'; (pr.titles ??= []); if (!pr.titles.includes(title)) pr.titles.push(title); pr.title = title;
      if (comp) { const CP = (pr.comp ??= { owned: [], active: null }); CP.owned ??= []; if (!CP.owned.includes(g.comp)) CP.owned.push(g.comp); CP.active = g.comp; }
      if (g.gems) pr.gems = (pr.gems || 0) + g.gems;
      pr.nickAuto = true; pr.legGuar = (pr.legGuar || 0) + 1;
      delete pr.rbGift;
      refreshPlayer(p);
      return { rbGift: null, claimed: true, toast: '🔥 Награда Феникса получена' };
    },
    // Открытие Чертога трёх печатей (14.12): каждому игроку — один билет «Печать испытания», окном «Забрать» при входе
    sealGift(p, d, pr) {
      if (pr.sealGift) return { sealGift: null };
      if (!d.claim) return { sealGift: { n: 1 } };
      pr.sealGift = 1; I.addMat(pr, 'sealTicket', 1);
      refreshPlayer(p);
      return { sealGift: null, claimed: true, toast: '🎟️ Билет «Печать испытания» — в сумке' };
    },
    newbieClaim(p, d, pr) { return deps.newbieClaim(p, pr, d.lvl, d.id ? String(d.id) : null); },
    loginClaim(p, d, pr) {
      const L = loginState(pr), today = mskDay();
      if (L.last === today) return { error: 'Сегодня награда уже получена — приходите завтра', login: loginView(p, pr) };
      const r = LOGIN_REWARDS[L.next];
      let msg = reward(pr, r, tierOf(p));
      if (L.next === 6 && weekGift(pr)) {
        pr.week1 = Date.now();
        const C2 = (pr.cosm ??= { owned: [] });
        if (!C2.owned.includes('frame:pathfinder')) C2.owned.push('frame:pathfinder');
        const it = deps.newbieItem(p, pr, 'mythic');
        msg += ` · 🖼️ Рамка первопроходца · ${it ? I.itemView(it).name : 'мифическая вещь'}`;
        refreshPlayer(p);
      }
      pr.login = { last: today, day: L.next, streak: L.streak + 1 };
      return { toast: `🎁 День ${L.next + 1}: ${msg}`, login: loginView(p, pr) };
    },
    // Улучшение умения: до уровня героя, за волшебную пыль, золото и (на 10/20/30/40) кристаллы мастерства
    skillUp(p, d, pr) {
      const i = Math.floor(Number(d.i)), H = C.HEROES[p.heroId];
      if (!(i >= 0 && i < H.skills.length)) return { error: 'Нет такого умения' };
      if (i >= deps.unlockedSkills(pr, p.heroId)) return { error: 'Сначала откройте это умение' };
      const L = skillLv(pr, p.heroId, i);
      if (L >= p.char.level) return { error: `Умение не выше уровня героя (${p.char.level}) — поднимите уровень` };
      const c = I.skillUpCost(L), mats = pr.mats || {};
      if ((mats.dust || 0) < c.dust) return { error: `Нужно ✨ ${c.dust} волшебной пыли (есть ${mats.dust || 0}) — она падает с полубоссов, боссов и мировых боссов` };
      if (c.skillCrystal && (mats.skillCrystal || 0) < c.skillCrystal) return { error: `Нужно 💠 ${c.skillCrystal} кристалл(а) мастерства — редкая добыча боссов` };
      if (pr.gold < c.gold) return { error: `Нужно ${c.gold} 💰` };
      I.takeMats(pr, c.skillCrystal ? { dust: c.dust, skillCrystal: c.skillCrystal } : { dust: c.dust });
      pr.gold -= c.gold;
      ((pr.skillLv ??= {})[p.heroId] ??= [])[i] = L + 1;
      return { toast: `${H.skills[i].icon} ${H.skills[i].name}: уровень ${L + 1} · сила +${Math.round((I.skillMul(L + 1) - 1) * 100)}%`, inv: invView(p) };
    },

    // Зал мастеров: +1 уровень узла ветки характеристик (не выше половины уровня героя, за золото)
    treeUp(p, d, pr) {
      const n = I.TREE[d.k];
      if (!n || !Object.hasOwn(I.TREE, d.k)) return { error: 'Нет такой характеристики' };
      const t = (p.char.tree ??= {}), L = t[d.k] || 0;
      if (L >= I.TREE_MAX) return { error: `${n.name}: максимальный уровень` };
      if (p.char.level < I.treeReq(L)) return { error: `Нужен ${I.treeReq(L)} уровень героя (сейчас ${p.char.level})` };
      const cost = I.treeCost(L);
      if (pr.gold < cost) return { error: `Нужно ${cost.toLocaleString('ru-RU')} 💰` };
      treeSpentInit(p.char);
      pr.gold -= cost; t[d.k] = L + 1; p.char.treeGold += cost;
      refreshPlayer(p);
      return { toast: `${n.name}: уровень ${L + 1}`, inv: invView(p) };
    },
    skillReset(p, d, pr) {
      const b = skillBack(pr, p.heroId), mats = pr.mats || {};
      if (!b.any) return { error: 'Умения ещё не улучшены — сбрасывать нечего' };
      if ((pr.gems || 0) < b.gems) return { error: `Нужно ${b.gems} 💎 (есть ${pr.gems || 0})` };
      if ((mats.dust || 0) < b.dust) return { error: `Нужно ✨ ${b.dust} волшебной пыли (есть ${mats.dust || 0})` };
      pr.gems -= b.gems; mats.dust -= b.dust; pr.mats = mats;
      I.addMat(pr, 'dust', b.backDust); if (b.backCrystal) I.addMat(pr, 'skillCrystal', b.backCrystal);
      pr.gold = (pr.gold || 0) + b.back;
      delete pr.skillLv[p.heroId];
      refreshPlayer(p);
      return { toast: `Умения сброшены: возвращено ✨ ${b.backDust}${b.backCrystal ? ` · 💠 ${b.backCrystal}` : ''} · ${b.back.toLocaleString('ru-RU')} 💰`, inv: invView(p) };
    },
    // Сброс ветки характеристик героя: 300 💎 + волшебная пыль; возвращается 50% золота, вложенного в ветку этого героя
    treeReset(p, d, pr) {
      const t = p.char.tree || {}, lv = Object.values(t).reduce((a, n) => a + (n || 0), 0);
      if (!lv) return { error: 'Ветка ещё не прокачана — сбрасывать нечего' };
      const R = I.TREE_RESET, mats = pr.mats || {};
      if ((pr.gems || 0) < R.gems) return { error: `Нужно ${R.gems} 💎 (есть ${pr.gems || 0})` };
      if ((mats.dust || 0) < R.dust) return { error: `Нужно ✨ ${R.dust} волшебной пыли (есть ${mats.dust || 0})` };
      treeSpentInit(p.char);
      const back = Math.floor(p.char.treeGold * R.refund);
      pr.gems -= R.gems; mats.dust -= R.dust; pr.mats = mats;
      pr.gold = (pr.gold || 0) + back;
      p.char.tree = {}; p.char.treeGold = 0;
      refreshPlayer(p);
      return { toast: `Ветка сброшена: возвращено ${back.toLocaleString('ru-RU')} 💰`, inv: invView(p) };
    },
    // Мастерство пассивного навыка: уровень не выше половины уровня героя, за золото и волшебную пыль
    pasUp(p, d, pr) {
      const H = C.HEROES[p.heroId];
      if (!H.passive) return { error: 'У героя нет пассивного навыка' };
      const L = p.char.pasLv || 1;
      if (L >= I.PAS_MAX) return { error: 'Пассивный навык уже максимального уровня' };
      if (p.char.level < I.pasReq(L)) return { error: `Нужен ${I.pasReq(L)} уровень героя (сейчас ${p.char.level})` };
      const c = I.pasCost(L), mats = pr.mats || {};
      if ((mats.dust || 0) < c.dust) return { error: `Нужно ✨ ${c.dust} волшебной пыли (есть ${mats.dust || 0})` };
      if (pr.gold < c.gold) return { error: `Нужно ${c.gold.toLocaleString('ru-RU')} 💰` };
      I.takeMats(pr, { dust: c.dust }); pr.gold -= c.gold; p.char.pasLv = L + 1;
      refreshPlayer(p);
      return { toast: `${H.passive.icon} ${H.passive.name}: уровень ${L + 1} · сила пассивки +${Math.round(I.pasPct(L + 1) * 100)}%`, inv: invView(p) };
    },

    equip(p, d, pr) {
      if ((pr.karma || 0) > 0) return { error: '🔴 Пока вы красный, снимать и менять надетые вещи нельзя' };
      const it = I.findItem(pr, d.id);
      if (!it || !I.SLOTS[it.cat]) return { error: 'Этот предмет нельзя надеть' };
      if (!I.canWear(it, p.heroId)) { // класс героя: «Лучник не носит посох»
        const names = (I.classesFor(it) || []).map((c) => I.CLASSES[c].name).join(', ');
        return { error: `${C.HEROES[p.heroId].name} не может это надеть — только для: ${names}` };
      }
      if (p.char.level < I.reqLevel(it)) return { error: `Нужен ${I.reqLevel(it)} уровень героя — у ${C.HEROES[p.heroId].name} сейчас ${p.char.level}` };
      if (it.cat === 'bag') { // меньшая сумка: вещи должны поместиться
        const cap = bagSize(pr) - bagBonus(pr) + (I.BAG_SLOTS[it.rar] || 0);
        if (inBagCount(pr) > cap) return { error: `В эту сумку не поместится: освободите ${inBagCount(pr) - cap} ячеек (перенесите на склад)` };
      }
      pr.equip ??= {};
      // Слот: для кольца — указанный (ring / ring2) или первый свободный из двух
      let slot = it.cat;
      if (it.cat === 'ring') slot = d.slot === 'ring2' || d.slot === 'ring' ? d.slot : !pr.equip.ring ? 'ring' : !pr.equip.ring2 ? 'ring2' : 'ring';
      for (const s of Object.keys(pr.equip)) if (pr.equip[s] === it.id) pr.equip[s] = null;
      pr.equip[slot] = it.id;
      it.loc = 'bag';
      // Новый баланс: надетая мифическая вещь привязывается к владельцу — продать или передать её больше нельзя
      const bind = require('./mobs').bal2() && it.rar === 'mythic' && !it.bound;
      if (bind) it.bound = 1;
      refreshPlayer(p);
      return { toast: `Надето: ${I.itemView(it).name}${bind ? ' · 🔒 привязана к вам' : ''}${it.dur !== undefined && it.dur <= 0 ? ' · 🔧 сломана — не даёт статов, почините' : ''}` };
    },
    // Карточка вещи: сколько урона и здоровья станет, если надеть её вместо текущей (или снять, если надета).
    // Считаем по-настоящему — с заточкой, рунами, комплектами и убывающей отдачей процентов; профиль не меняется
    gain(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it || !I.SLOTS[it.cat] || it.cat === 'bag' || !I.canWear(it, p.heroId)) return { gain: null };
      const eq = pr.equip || {}, was = { ...eq };
      const on = Object.keys(eq).find((s) => eq[s] === it.id);
      const st = () => deps.statsFor(p.heroId, p.char.level, pr);
      const now = st();
      let slot = on;
      try {
        pr.equip = { ...eq };
        if (on) pr.equip[on] = null;
        else {
          slot = it.cat === 'ring' ? (d.slot === 'ring2' || d.slot === 'ring' ? d.slot : !eq.ring ? 'ring' : !eq.ring2 ? 'ring2' : 'ring') : it.cat;
          pr.equip[slot] = it.id;
        }
        const then = st();
        const lvl = p.char.level < I.reqLevel(it);
        return { gain: { on: !!on, slot, lvl, dmg: [now.dmg, then.dmg], hp: [now.maxHp, then.maxHp] } };
      } finally { pr.equip = was; }
    },
    // Ремонт в кузнице: одна вещь (d.id) или всё надетое (d.all)
    repair(p, d, pr) {
      const list = d.all ? Object.values(pr.equip || {}).map((id) => id && I.findItem(pr, id)).filter(Boolean) : [I.findItem(pr, d.id)].filter(Boolean);
      const need = list.filter((it) => I.repairCost(it) > 0);
      if (!need.length) return { error: 'Чинить нечего' };
      const cost = need.reduce((a, it) => a + I.repairCost(it), 0);
      if ((pr.gold || 0) < cost) return { error: `Нужно ${cost} 💰` };
      pr.gold -= cost;
      for (const it of need) it.dur = 100;
      refreshPlayer(p);
      return { toast: `🔧 Починено: ${need.length} · −${cost} 💰`, gold: pr.gold };
    },
    unequip(p, d, pr) {
      if ((pr.karma || 0) > 0) return { error: '🔴 Пока вы красный, снимать и менять надетые вещи нельзя' };
      if (!pr.equip?.[d.slot]) return { error: 'Слот пуст' };
      if (d.slot === 'bag' && inBagCount(pr) > bagSize(pr) - bagBonus(pr)) {
        return { error: `Без сумки вещи не поместятся: освободите ${inBagCount(pr) - (bagSize(pr) - bagBonus(pr))} ячеек` };
      }
      pr.equip[d.slot] = null;
      refreshPlayer(p);
      return {};
    },
    // Соединение 5 → 1 и автосоединение убраны (новая ковка, 12.12): вещи куются по чертежам, ненужные — в разбор (осколки идут в ковку)
    mergeAuto() { return { error: MERGE_OFF }; },
    merge() { return { error: MERGE_OFF }; },

    // ---------- Кузница: ковка по чертежам (12.12). Реликвии и ковка из осколков убраны: осколки идут в рецепты ----------
    recipes() { return { error: FORGE_OFF }; },
    craft() { return { error: FORGE_OFF }; },
    shardRecipes() { return { error: FORGE_OFF }; },
    shardCraft() { return { error: FORGE_OFF }; },
    // Чертежи игрока и их рецепты: t — мир (по умолчанию — где герой); куют только в кузнице своего мира
    bpList(p, d, pr) {
      const M = pr.mats || {}, here = tierOf(p);
      const list = Object.keys(M).filter((k) => M[k] > 0 && I.MATS[k] && I.MATS[k].kind === 'bp').map((id) => {
        const r = I.bpRecipe(id), B = I.MATS[id], T = I.TEMPLATES[B.cat][B.tpl];
        const mats = Object.entries(r.need).map(([k, n]) => ({ ...I.matView(k, n), need: n, have: M[k] || 0, src: srcOf(k), ...(!SHARD_SWAP[k] && resSwapOf(k, M) ? { rswap: resSwapOf(k, M) } : {}), ...(SHARD_SWAP[k] ? { swap: { to: k, n: SHARD_SWAP[k].n, gold: SHARD_SWAP[k].gold, from: I.MATS[SHARD_SWAP[k].from[0]].name.replace(/ [IV]+$/, ''), have: SHARD_SWAP[k].from.reduce((a, x) => a + (M[x] || 0), 0) } } : {}) }));
        return { id, n: M[id], name: T.name, cat: B.cat, tpl: B.tpl, slotName: I.SLOT_NAMES[B.cat], rar: B.rar, rarName: I.ITEM_RARITIES[B.rar].name, color: I.ITEM_RARITIES[B.rar].color,
          tier: B.tier, set: B.set, setName: B.set ? I.SETS[`${T.setGrp}${B.tier}`].name : '', icon: T.icon, gold: r.gold, chance: r.chance, mats, here: B.tier === here,
          wear: (I.classesFor({ cat: B.cat, tpl: B.tpl }) || []).map((c) => I.CLASSES[c] && I.CLASSES[c].name).filter(Boolean),
          ok: mats.every((m) => m.have >= m.need) && pr.gold >= r.gold };
      }).sort((a, b) => b.here - a.here || a.tier - b.tier || I.RARITY_ORDER.indexOf(b.rar) - I.RARITY_ORDER.indexOf(a.rar) || a.name.localeCompare(b.name));
      if (deps.prof) for (const b of list) { const pm = deps.prof.forgeMods(pr, b); b.gold = Math.round(b.gold * pm.goldK); if (b.chance < 1) b.chance = Math.min(1, b.chance + pm.chance); b.ok = b.mats.every((m) => m.have >= m.need) && pr.gold >= b.gold; b.lose = pm.lose; b.mw = pm.mw; }
      return { tier: here, gold: pr.gold, stones: M.luckStone || 0, stone: { ...I.LUCK_STONE, ...I.matView('luckStone') }, list };
    },
    // Обмен осколков (15.12): 3 осколка ступенью ниже (любого мира) + золото → осколок, нужный рецепту
    // 27.12: какая вещь выйдет из чертежа — базовые свойства, классы, комплект; случайные свойства — числом
    // Опрос игроков (server/poll.js): голос — +20 💎, с 5 уровня
    poll(p) { return { poll: deps.Poll ? deps.Poll.view(p.uid) : null }; },
    pollVote(p, d, pr) { if (!deps.Poll) return { error: 'Опроса нет' }; const r = deps.Poll.vote(p.uid, d); if (!r.error) { r.gems = pr.gems; refreshPlayer(p); } return r; },
    bpPreview(p, d) {
      const B = I.MATS[String(d.id || '')];
      if (!B || B.kind !== 'bp') return { error: 'Это не чертёж' };
      const item = I.itemView({ id: 'bpprev', cat: B.cat, tpl: B.tpl, rar: B.rar, tier: B.tier, attrs: [], dupes: 0 });
      return { item, rnd: (I.ITEM_RARITIES[B.rar].attrs || [0])[0] };
    },
    resSwap(p, d, pr) {
      const to = String(d.to || ''), from = String(d.from || ''), M = pr.mats || {};
      const o = resSwapOf(to, { [from]: 1e9 }); // проверка пары и курса
      if (!o || o.from !== from) return { error: 'Такой обмен невозможен' };
      if ((M[from] || 0) < o.n) return { error: `Нужно ${o.n} × «${I.MATS[from].name}», у вас ${M[from] || 0}` };
      if ((pr.gold || 0) < o.gold) return { error: `Нужно ${o.gold.toLocaleString('ru-RU')} 💰` };
      pr.gold -= o.gold; I.takeMats(pr, { [from]: o.n }); I.addMat(pr, to, o.get);
      refreshPlayer(p);
      return { ok: true, toast: `🔄 Получено: ${I.MATS[to].icon} ${I.MATS[to].name} ×${o.get}` };
    },
    shardSwap(p, d, pr) {
      const to = String(d.to || ''), S = SHARD_SWAP[to];
      if (!S) return { error: 'Такой осколок не обменивают' };
      const M = pr.mats || {}, have = S.from.reduce((a, k) => a + (M[k] || 0), 0);
      if (have < S.n) return { error: `Нужно ${S.n} осколка: ${I.MATS[S.from[0]].name.replace(/ [IV]+$/, '')} (любого мира), у вас ${have}` };
      if ((pr.gold || 0) < S.gold) return { error: `Нужно ${S.gold.toLocaleString('ru-RU')} 💰` };
      pr.gold -= S.gold;
      let left = S.n;
      for (const k of [...S.from].sort((x, y) => (M[y] || 0) - (M[x] || 0))) { const n = Math.min(left, M[k] || 0); if (n) { I.takeMats(pr, { [k]: n }); left -= n; } if (!left) break; }
      I.addMat(pr, to, 1);
      refreshPlayer(p);
      return { ok: true, toast: `🔄 Получен: ${I.MATS[to].icon} ${I.MATS[to].name}` };
    },
    // Ковка по чертежу: удача — вещь (свободная, её можно продать), чертёж расходуется; неудача — чертёж остаётся, половина ресурсов сгорает
    bpCraft(p, d, pr) {
      const id = String(d.id || ''), r = I.bpRecipe(id);
      if (!r || !((pr.mats || {})[id] > 0)) return { error: 'Нет такого чертежа' };
      if (r.tier !== tierOf(p)) return { error: `Этот чертёж куют только в кузнице мира ${['', 'I', 'II', 'III', 'IV'][r.tier]}` };
      const pm = deps.prof ? deps.prof.forgeMods(pr, r) : { goldK: 1, chance: 0, lose: 0.5, mw: 0 }; // профессия Мастер (server/craft.js)
      const gold = Math.round(r.gold * pm.goldK);
      if ((pr.gold || 0) < gold) return { error: `Нужно ${gold.toLocaleString('ru-RU')} 💰` };
      const miss = Object.entries(r.need).filter(([k, n]) => ((pr.mats || {})[k] || 0) < n);
      if (miss.length) return { error: `Не хватает: ${miss.map(([k, n]) => matName(k, n - ((pr.mats || {})[k] || 0))).join(', ')}` };
      if ((pr.items || []).filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место' };
      const st = Math.max(0, Math.min(I.LUCK_STONE.max, Math.floor(+d.stones || 0), (pr.mats || {}).luckStone || 0)); // камни удачи
      const chance = Math.min(r.chance >= 1 ? 1 : I.LUCK_STONE.cap + pm.chance, r.chance + pm.chance + st * I.LUCK_STONE.per);
      pr.gold -= gold;
      if (st) I.takeMats(pr, { luckStone: st });
      if (Math.random() >= chance) {
        const lost = Object.fromEntries(Object.entries(r.need).map(([k, n]) => [k, Math.ceil(n * pm.lose)]));
        I.takeMats(pr, lost);
        if (deps.prof) deps.prof.onForge(p, pr, r, false);
        return { failed: true, toast: `💥 Ковка не удалась (шанс был ${Math.round(chance * 100)}%): чертёж цел, сгорела ${pm.lose < 0.5 ? 'четверть' : 'половина'} ресурсов и золото` };
      }
      I.takeMats(pr, { ...r.need, [id]: 1 });
      const out = put(pr, I.createItem(r.cat, r.rar, r.tier, r.tpl));
      if (out.error) return { error: out.error };
      out.item.smith = p.name;
      if (pm.mw) out.item.mw = Math.round(pm.mw * 10) / 10; // «работа мастера» — Оружейник / Бронник
      if (deps.prof) deps.prof.onForge(p, pr, r, true);
      forgePts(p, r.rar);
      refreshPlayer(p);
      return { result: I.itemView(out.item), toast: `⚒️ Выковано: ${I.itemView(out.item).name} (${I.ITEM_RARITIES[r.rar].name})` };
    },

    // ---------- Кузница: улучшение, вещи комплектов, разбор ----------
    craftInfo(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it) return { error: 'Предмет не найден' };
      const up = null; // повышение редкости убрано (12.12)
      const bps = [], canSet = false; // вещи комплекта — только по чертежам (12.12)
      const cells = (need) => Object.entries(need).map(([k, n]) => ({ ...I.matView(k, n), need: n, have: (pr.mats || {})[k] || 0 }));
      const why = '';
      return { why, up: up && { ...up, cells: cells(up.need), nextName: I.ITEM_RARITIES[up.next].name, nextColor: I.ITEM_RARITIES[up.next].color, have: Object.fromEntries(Object.keys(up.need).map((k) => [k, (pr.mats || {})[k] || 0])), names: Object.fromEntries(Object.keys(up.need).map((k) => [k, matName(k, 1)])) },
        sets: canSet ? bps.map((bp) => { const c = I.setCraftCost(it, I.MATS[bp].set); return { bp, name: I.SETS[I.MATS[bp].set].name, ...c, cells: cells(c.need), have: Object.fromEntries(Object.keys(c.need).map((k) => [k, (pr.mats || {})[k] || 0])), names: Object.fromEntries(Object.keys(c.need).map((k) => [k, matName(k, 1)])) }; }) : [],
        salvage: Object.entries(I.salvage({ ...it, rar: it.rar })).map(([k, n]) => matName(k, n)).join(', '),
        absorb: (() => { const c = I.absorbCost(it); if (!c || (it.dupes || 0) >= c.cap) return null;
          const foods = (pr.items || []).filter((x) => x !== it && x.cat === it.cat && x.rar === it.rar && x.loc !== 'wh' && !equipped(pr, x.id) && !x.sack && !(x.runes || []).length && !x.ltd);
          return { ...c, cells: cells(c.need), foods: foods.map(I.itemView), stones: (pr.mats || {}).luckStone || 0, stone: I.LUCK_STONE }; })() };
    },
    // Повышение редкости за свитки убрано (новая ковка, 12.12): редкость не поднимается — вещи куются по чертежам
    upgrade() { return { error: UPGRADE_OFF }; },
    // Поглощение: вещь d.id (легендарная/мифическая) поглощает d.food — вещь того же слота и редкости → +1 звезда
    absorb(p, d, pr) {
      const it = I.findItem(pr, d.id), food = I.findItem(pr, d.food);
      if (!it || !food || it === food) return { error: 'Выберите вещь и что она поглотит' };
      const c = I.absorbCost(it);
      if (!c) return { error: 'Поглощать могут только легендарные и мифические вещи' };
      if (food.cat !== it.cat || food.rar !== it.rar) return { error: 'Поглотить можно только вещь того же слота и той же редкости' };
      if ((it.dupes || 0) >= c.cap) return { error: `У вещи уже ${c.cap} ★ — это предел для её редкости` };
      if (equipped(pr, food.id)) return { error: 'Снимите вещь, которую хотите отдать' };
      if (food.sack || it.sack) return { error: 'Сначала достаньте вещи из мешка добычи' };
      if ((food.runes || []).length) return { error: 'Выньте руны из вещи, которую отдаёте' };
      if (food.ltd) return { error: 'Лимитированные вещи поглощать нельзя' };
      if (pr.gold < c.gold) return { error: `Нужно ${c.gold.toLocaleString('ru-RU')} 💰` };
      const miss = Object.entries(c.need).filter(([k, n]) => ((pr.mats || {})[k] || 0) < n);
      if (miss.length) return { error: `Не хватает: ${miss.map(([k, n]) => matName(k, n - ((pr.mats || {})[k] || 0))).join(', ')}` };
      const st = Math.max(0, Math.min(I.LUCK_STONE.max, Math.floor(+d.stones || 0), (pr.mats || {}).luckStone || 0)); // камни удачи
      I.takeMats(pr, st ? { ...c.need, luckStone: st } : c.need);
      pr.gold -= c.gold;
      I.detach(pr, food);
      pr.items = pr.items.filter((x) => x !== food);
      if (food.bound) it.bound = 1; // отдали личную — вещь становится личной
      const chance = Math.min(I.LUCK_STONE.cap, c.chance + st * I.LUCK_STONE.per);
      if (c.chance < 1 && Math.random() >= chance) { refreshPlayer(p); return { result: I.itemView(it), fail: true, toast: `💥 Поглощение не удалось (шанс был ${Math.round(chance * 100)}%) — вещь и ресурсы потрачены, звёзды остались: ${it.dupes || 0} ★` }; }
      it.dupes = Math.min(c.cap, (it.dupes || 0) + 1);
      if (deps.prof) deps.prof.onAbsorb(p, pr, it);
      refreshPlayer(p);
      return { result: I.itemView(it), toast: `✨ ${I.itemView(it).name}: +1 ★ (теперь ${it.dupes})` };
    },
    setCraft() { return { error: FORGE_OFF }; },
    // Заточка вещи (кузница): цена — I.enchCost, шанс падает с +4; с +7 неудача снижает заточку на 1
    enchant(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it || it.cat === 'rune' || it.cat === 'bag' || !I.WEAR_CATS.includes(it.cat)) return { error: 'Заточить можно только снаряжение' };
      const L = it.ench || 0;
      if (L >= I.enchMax(it)) return { error: I.enchMax(it) < I.ENCH.max ? `Максимальная заточка +${I.ENCH.maxLow}. До +${I.ENCH.max} — только легендарные и лучше вещи` : `Максимальная заточка +${I.ENCH.max}` };
      const c = I.enchCost(it), luck = !!d.luck && L >= 3, bless = !luck && !!d.bless && L >= 3, ward = !!d.ward && L >= I.ENCH.dropFrom; // свитки Зачарователя
      if (pr.gold < c.gold) return { error: `Нужно ${c.gold} 💰` };
      for (const [k, n] of Object.entries(c.mats)) if (((pr.mats || {})[k] || 0) < n) return { error: `Не хватает: ${I.MATS[k].name} ×${n}` };
      if (luck && !((pr.mats || {}).luckStone > 0)) return { error: 'Нет камня удачи' };
      if (bless && !((pr.mats || {}).enchBless > 0)) return { error: 'Нет свитка заточки' };
      if (ward && !((pr.mats || {}).enchWard > 0)) return { error: 'Нет свитка защиты заточки' };
      pr.gold -= c.gold;
      I.takeMats(pr, { ...c.mats, ...(luck ? { luckStone: 1 } : {}), ...(bless ? { enchBless: 1 } : {}), ...(ward ? { enchWard: 1 } : {}) });
      const chance = Math.min(1, c.chance + (luck ? I.ENCH.luck : 0) + (bless ? 0.15 : 0));
      const ok = Math.random() < chance;
      let msg;
      if (ok) { it.ench = L + 1; msg = `⚒ Успех! Заточка +${it.ench}`; }
      else if (L >= I.ENCH.dropFrom && ward) msg = '💥 Неудача — свиток защиты сохранил заточку';
      else if (L >= I.ENCH.dropFrom) { it.ench = L - 1; msg = `💥 Неудача — заточка упала до +${it.ench}`; }
      else msg = '💥 Неудача — заточка не изменилась';
      if (equipped(pr, it.id)) refreshPlayer(p);
      if (deps.prof) deps.prof.onEnchant(p, pr, it);
      deps.quest(p.uid, 'enchant', 1);
      return { toast: msg, ok, ench: it.ench || 0, item: I.itemView(it) };
    },
    salvage(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it || equipped(pr, it.id)) return { error: 'Снимите предмет перед разбором' };
      if (I.inSack(pr, it)) return { error: I.SACK_MSG };
      const out = I.salvage(it);
      if (deps.prof) deps.prof.onSalvage(p, pr, out, it); // Старатель — больше руды и эссенции
      I.detach(pr, it);
      pr.items = pr.items.filter((i) => i !== it);
      for (const [k, n] of Object.entries(out)) I.addMat(pr, k, n);
      return { toast: `Разобрано: ${Object.entries(out).map(([k, n]) => matName(k, n)).join(', ')}` };
    },

    // Разбор нескольких вещей сразу: quote — только показать, что выйдет (ядро у легендарных — с шансом 30%)
    salvageMany(p, d, pr) {
      const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map(String))].slice(0, 200);
      const list = ids.map((id) => I.findItem(pr, id)).filter((it) => it && !equipped(pr, it.id) && it.loc !== 'wh' && !it.sack); // мешок добычи — не разбирается
      if (!list.length) return { error: 'Выберите вещи для разбора' };
      if (d.quote) {
        const sure = {}; let coreChance = 0;
        for (const it of list) {
          for (const [k, n] of Object.entries(I.salvage(it, true))) sure[k] = (sure[k] || 0) + n;
          if (it.rar === 'legendary') coreChance++;
        }
        return { quote: { n: list.length, mats: Object.entries(sure).filter(([, n]) => n > 0).map(([k, n]) => matName(k, n)), icons: Object.entries(sure).filter(([, n]) => n > 0).map(([k, n]) => I.matView(k, n, tierOf(p))), coreChance } };
      }
      const got = {};
      for (const it of list) {
        const out = I.salvage(it);
        if (deps.prof) deps.prof.onSalvage(p, pr, out, it);
        I.detach(pr, it);
        pr.items = pr.items.filter((i) => i !== it);
        for (const [k, n] of Object.entries(out)) { I.addMat(pr, k, n); got[k] = (got[k] || 0) + n; }
      }
      return { toast: `♻️ Разобрано вещей: ${list.length} → ${Object.entries(got).map(([k, n]) => matName(k, n)).join(', ')}` };
    },

    // ---------- Расходники и ларцы ----------
    useMat(p, d, pr) {
      // Кнопка зелья: самое сильное из имеющихся (зелья целителя IV…I, большое, малое)
      const id = d.mat === 'potBest' ? (['potHpA4', 'potHpA3', 'potHpA2', 'potHpA1', 'potHp2', 'potHp'].find((k) => (pr.mats || {})[k] > 0) || 'potHp') : d.mat, m = I.MATS[id];
      if (!m || !(pr.mats || {})[id]) return { error: 'Нет такого предмета' };
      const now = Date.now();
      let msg = '', healed = 0;
      if (m.kind === 'potion') {
        if (p.dead) return { error: 'Герой повержен' };
        if (/^surv\d/.test(String(p.zone))) return { error: 'В данже выживания зелья запрещены — только сила героя' };
        if (/^pvp/.test(String(p.zone))) return { error: 'На арене зелья запрещены — только сила героя' };
        // Зелья здоровья и зелье энергии — у каждого своя перезарядка 8 с (выпил ману — лечиться можно сразу)
        const cdKey = m.res && !m.heal ? 'potionResAt' : 'potionAt';
        if (now < (p[cdKey] || 0)) return { error: `Зелье будет готово через ${Math.ceil((p[cdKey] - now) / 1000)} с` };
        if (m.heal && !m.res && p.hp >= p.maxHp) return { error: 'Здоровье и так полное' }; // не тратим зелье впустую
        if (m.res && !m.heal && p.resMax > 0 && p.res >= p.resMax) return { error: 'Ресурс и так полный' };
        p[cdKey] = now + 8000;
        const pkz = /^pk_/.test(String(p.zone)); // опасный данж: зелья на 70% слабее (и лечение, и ресурс)
        const hk = m.heal ? m.heal * (1 + require('./collection').k(pr, 'potion')) * (pkz ? 0.3 : 1) : 0; // Друиды в коллекции — зелья сильнее
        if (m.heal) { healed = Math.round(Math.min(p.maxHp - p.hp, p.maxHp * hk)); p.hp = Math.min(p.maxHp, p.hp + p.maxHp * hk); msg = `${m.icon} +${healed} здоровья`; }
        if (m.res) { p.res = Math.min(p.resMax, p.res + p.resMax * m.res * (pkz ? 0.3 : 1)); msg = `${m.icon} ресурс восстановлен`; }
      } else if (m.kind === 'elixir') {
        pr.buffs ??= {};
        // Эликсир алхимика и лавочный того же вида не складываются: более сильный заменяет слабый, слабее действующего — нельзя
        const fam = m.fam || m.buff;
        for (const [k, until] of Object.entries(pr.buffs)) {
          const km = I.MATS[I.ELIXIR_OF[k]];
          if (k === m.buff || !(until > now) || !km || (km.fam || km.buff) !== fam) continue;
          if ((km.alch || 0) > (m.alch || 0)) return { error: `Уже действует более сильный: ${km.name}` };
          delete pr.buffs[k];
        }
        const mins = Math.round((m.mins || 30) * (1 + require('./collection').k(pr, 'elixir'))); // Стихийники в коллекции — дольше
        pr.buffs[m.buff] = Math.max(now, pr.buffs[m.buff] || 0) + mins * 60000;
        msg = `${m.icon} ${m.name}: ещё ${mins >= 60 && mins % 60 === 0 ? `${mins / 60} ч` : `${mins} минут`}`;
      } else if (m.kind === 'food') {
        if (/^surv\d/.test(String(p.zone)) || /^pvp/.test(String(p.zone))) return { error: 'Здесь есть нельзя — только сила героя' };
        const cur = pr.food && pr.food.until > now ? pr.food : null;
        // То же блюдо — продлевает (до 3 часов), другое — заменяет прежнее
        const until = cur && cur.k === m.food ? Math.min(now + 3 * 3600e3, cur.until + I.FOOD_MIN * 60e3) : now + I.FOOD_MIN * 60e3;
        pr.food = { k: m.food, id, until };
        msg = `${m.icon} ${m.name}: ${Math.round((until - now) / 60e3)} минут${cur && cur.k !== m.food ? ' (прежняя еда заменена)' : ''}`;
      } else if (m.kind === 'scrollTp') {
        if (!deps.toTown(p)) return { error: /^pk_/.test(String(p.zone)) ? '☠️ Из опасного данжа — только через порталы «В город» (их 4 на карте)' : 'Вы уже в городе' };
        msg = `${m.icon} Возвращение в город`;
      } else if (m.kind === 'chest') {
        // 2.01: «Открыть все» — до 50 за раз (d.all)
        const cnt = d.all ? Math.min(50, pr.mats[id]) : 1;
        if (cnt > 1) {
          const got = [];
          for (let i = 0; i < cnt; i++) { got.push(openChest(p, pr, id, d)); I.takeMats(pr, { [id]: 1 }); }
          refreshPlayer(p);
          return { toast: `${m.icon} ${m.name} ×${cnt}: ${got.join(' · ')}`.slice(0, 600) };
        }
        msg = `${m.icon} ${m.name}: ${openChest(p, pr, id, d)}`;
      } else return { error: 'Этот предмет используется в кузнице' };
      I.takeMats(pr, { [id]: 1 });
      refreshPlayer(p);
      return { toast: msg, healed };
    },
    sellMat(p, d, pr) {
      const m = I.MATS[d.mat], n = Math.floor(Number(d.n) || 1);
      if (!m || !(n > 0) || ((pr.mats || {})[d.mat] || 0) < n) return { error: 'Не хватает' };
      if (!m.buy) return { error: 'Торговец это не покупает' };
      if (I.sackMat(pr, d.mat)) return { error: I.SACK_MSG };
      // Цена скупки — одна во всех мирах (03.12): раньше зелья и свитки без мира скупались по множителю мира лавки (×2,2 / ×4,5),
      // и купленное в 1-м мире продавалось во 2-м дороже, чем стоило (эликсир вампира: 325 → 352). Скупка всегда ниже цены лавки 1-го мира
      const v = Math.round(m.buy) * n;
      I.takeMats(pr, { [d.mat]: n });
      pr.gold += v;
      return { toast: `Продано: ${matName(d.mat, n)} за ${v} 💰` };
    },
    socket(p, d, pr) {
      const w = I.findItem(pr, d.weapon), rune = I.findItem(pr, d.rune);
      if (!w || w.cat !== 'weapon') return { error: 'Выберите оружие' };
      if (!rune || rune.cat !== 'rune') return { error: 'Выберите руну' };
      w.runes ??= [];
      if (w.runes.length >= I.ITEM_RARITIES[w.rar].sockets) return { error: 'Все гнёзда заняты' };
      if (w.runes.some((r) => r.tpl === rune.tpl)) return { error: 'Такая руна уже стоит в этом оружии — нужны разные руны' };
      const cost = sockCost(rune);
      if (d.quote) return { quote: { gold: cost, gems: 0 } };
      if ((pr.gold || 0) < cost) return { error: `Вставка руны стоит ${cost.toLocaleString('ru-RU')} 💰` };
      pr.gold -= cost;
      pr.items = pr.items.filter((i) => i !== rune);
      delete rune.loc;
      w.runes.push(rune);
      refreshPlayer(p);
      return { toast: `${I.itemView(rune).name} вставлена в ${I.itemView(w).name} (−${cost.toLocaleString('ru-RU')} 💰)` };
    },
    unsocket(p, d, pr) {
      const w = I.findItem(pr, d.weapon);
      if (!w || !w.runes || !w.runes[d.idx]) return { error: 'Руна не найдена' };
      const c = unsockCost(pr, w.runes[d.idx]);
      if (d.quote) return { quote: c };
      if ((pr.gold || 0) < c.gold || (pr.gems || 0) < c.gems) return { error: `Извлечение стоит ${c.gold.toLocaleString('ru-RU')} 💰${c.gems ? ` и ${c.gems} 💎` : ''}` };
      const toStack = !!(pr.items || []).find((i) => i.cat === 'rune' && !!i.bound === !!w.runes[d.idx].bound && i.tpl === w.runes[d.idx].tpl && i.rar === w.runes[d.idx].rar && i.tier === w.runes[d.idx].tier && (i.dupes || 0) + 1 + (w.runes[d.idx].dupes || 0) <= I.starCap(i));
      if (!toStack && pr.items.filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место' };
      pr.gold -= c.gold; if (c.gems) pr.gems -= c.gems;
      pr.unsock.n++;
      const [rune] = w.runes.splice(d.idx, 1);
      if (!I.mergeRune(pr, rune)) { rune.loc = 'bag'; pr.items.push(rune); }
      refreshPlayer(p);
      return { toast: `Руна извлечена (−${c.gold.toLocaleString('ru-RU')} 💰${c.gems ? `, −${c.gems} 💎` : ''})` };
    },
    // Улучшение склада: +50 ячеек за уровень, до 5 уровней
    whUpgrade(p, d, pr) {
      const lvl = pr.whLvl || 0, u = WH_UPGRADES[lvl];
      if (!u) return { error: 'Склад уже улучшен до максимума' };
      if (u.stars) return { error: `Этот уровень склада — за ${u.stars} ⭐`, buy: u.kind };
      if ((pr.gold || 0) < u.gold) return { error: `Нужно ${u.gold.toLocaleString('ru-RU')} 💰` };
      if (u.gems && (pr.gems || 0) < u.gems) return { error: `Нужно ${u.gems} 💎` };
      pr.gold -= u.gold;
      if (u.gems) pr.gems -= u.gems;
      pr.whLvl = lvl + 1;
      return { toast: `Склад улучшен: ${whSize(pr)} ячеек` };
    },
    store(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it || equipped(pr, it.id)) return { error: 'Снимите предмет перед переносом' };
      const toWh = it.loc !== 'wh';
      const count = pr.items.filter((i) => (i.loc === 'wh') === toWh).length;
      if (count >= (toWh ? whSize(pr) : bagSize(pr))) return { error: toWh ? 'Склад полон — улучшите его' : 'Сумка полна' };
      it.loc = toWh ? 'wh' : 'bag';
      return { toast: toWh ? 'Перенесено на склад' : 'Перенесено в сумку' };
    },
    sell(p, d, pr) {
      const it = I.findItem(pr, d.id);
      if (!it || equipped(pr, it.id)) return { error: 'Снимите предмет перед продажей' };
      if (I.inSack(pr, it)) return { error: I.SACK_MSG };
      const v = I.itemView(it).sell;
      I.detach(pr, it);
      pr.items = pr.items.filter((i) => i !== it);
      pr.gold += v;
      return { toast: `Продано за ${v} 💰` };
    },

    // ---------- Магазины ----------
    shop(p, d, pr) {
      const kind = SHOP_KINDS.includes(d.kind) ? d.kind : 'equip';
      const list = offers(kind, tierOf(p), I.classOf(p.heroId));
      const bought = pr.shopDay === dayKey() ? pr.shopBought || [] : [];
      const cnt = (o) => bought.filter((k) => k === `${kind}:${tierOf(p)}:${o.oid}`).length;
      return { offers: list.map((o) => ({ oid: o.oid, price: o.price, sold: o.item ? cnt(o) > 0 : o.limit ? cnt(o) >= o.limit : false,
        left: o.limit ? o.limit - cnt(o) : null, item: o.item ? I.itemView(o.item) : null, mat: o.mat ? I.matView(o.mat, 1, tierOf(p)) : null })) };
    },
    buy(p, d, pr) {
      const kind = SHOP_KINDS.includes(d.kind) ? d.kind : 'equip';
      const o = offers(kind, tierOf(p), I.classOf(p.heroId)).find((x) => x.oid === d.oid);
      if (!o) return { error: 'Товар не найден' };
      if (pr.shopDay !== dayKey()) { pr.shopDay = dayKey(); pr.shopBought = []; }
      const key = `${kind}:${tierOf(p)}:${o.oid}`;
      const done = pr.shopBought.filter((k) => k === key).length;
      if (o.mat) {
        let n = Math.max(1, Math.min(50, Math.floor(Number(d.n) || 1)));
        if (o.limit) n = Math.min(n, o.limit - done);
        if (n <= 0) return { error: 'Лимит на сегодня исчерпан — завтра будет снова' };
        if (pr.gold < o.price * n) return { error: 'Не хватает золота' };
        pr.gold -= o.price * n;
        I.addMat(pr, o.mat, n);
        if (o.limit) for (let i = 0; i < n; i++) pr.shopBought.push(key);
        logBuy(pr, { kind, mat: o.mat, n, gold: o.price * n, key: o.limit ? key : null });
        return { toast: `Куплено: ${matName(o.mat, n)} · вернуть можно сегодня во вкладке «Возврат»` };
      }
      // Каждый предмет витрины можно купить раз в день
      if (done) return { error: 'Уже куплено сегодня — витрина обновится завтра' };
      if (pr.items.filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место или перенесите вещи на склад' };
      if (pr.gold < o.price) return { error: 'Не хватает золота' };
      pr.gold -= o.price;
      pr.shopBought.push(key);
      const copy = { ...JSON.parse(JSON.stringify(o.item)), id: I.createItem(o.item.cat, o.item.rar).id };
      const res = put(pr, copy);
      logBuy(pr, { kind, itemId: res.item.id, name: I.itemView(res.item).name, gold: o.price, key });
      return { toast: grantMsg(res) + ' · вернуть можно сегодня во вкладке «Возврат»' };
    },
    // ---------- Возврат покупок из лавок (только золото, в тот же день) ----------
    buys(p, d, pr) {
      const list = todayBuys(pr).map((b) => {
        const it = b.itemId ? I.findItem(pr, b.itemId) : null;
        const ok = b.itemId ? !!it && !equipped(pr, it.id) && !(it.dupes || 0) && !it.ench && !(it.runes || []).length : (pr.mats || {})[b.mat] >= b.n;
        return { id: b.id, gold: b.gold, at: b.at, n: b.n || 1, item: it ? I.itemView(it) : null, mat: b.mat ? I.matView(b.mat, b.n, tierOf(p)) : null, name: b.name, ok,
          why: ok ? '' : b.itemId ? (!it ? 'предмета уже нет' : equipped(pr, it.id) ? 'снимите предмет' : 'предмет изменён') : 'не хватает в сумке' };
      });
      return { buys: list.reverse() };
    },
    refund(p, d, pr) {
      const all = todayBuys(pr), b = all.find((x) => x.id === d.id);
      if (!b) return { error: 'Вернуть можно только сегодняшние покупки' };
      if (b.itemId) {
        const it = I.findItem(pr, b.itemId);
        if (!it) return { error: 'Предмета уже нет' };
        if (equipped(pr, it.id)) return { error: 'Сначала снимите предмет' };
        if ((it.dupes || 0) || it.ench || (it.runes || []).length) return { error: 'Предмет усилен или с рунами — вернуть нельзя' };
        pr.items = pr.items.filter((i) => i !== it);
      } else if (!I.takeMats(pr, { [b.mat]: b.n })) return { error: 'В сумке уже нет столько — вернуть нельзя' };
      pr.gold += b.gold;
      if (b.key && pr.shopDay === dayKey()) for (let i = 0; i < (b.itemId ? 1 : b.n); i++) { const k = pr.shopBought.indexOf(b.key); if (k >= 0) pr.shopBought.splice(k, 1); }
      pr.buys = (pr.buys || []).filter((x) => x.id !== b.id);
      refreshPlayer(p);
      return { toast: `Возвращено: +${b.gold.toLocaleString('ru-RU')} 💰` };
    },

    // ---------- Призыв предметов ----------
    itemSpin(p, d, pr) {
      const n = d.n === 10 ? 10 : 1;
      if (pr.pity && typeof pr.pity === 'object') pr.pity = 0; // старый формат счётчика гаранта героя
      const free = freeSpinsLeft(pr);
      const useFree = Math.min(free, n), tickets = Math.min(pr.itemSpins || 0, n - useFree), gems = (n - useFree - tickets) * SHOP.gemsPerWish;
      if ((pr.gems || 0) < gems) return { error: 'Не хватает печатей или самоцветов', needPayment: true };
      if (pr.freeItemDay !== dayKey()) { pr.freeItemDay = dayKey(); pr.freeItemLeft = free; }
      pr.freeItemLeft -= useFree;
      pr.itemSpins = (pr.itemSpins || 0) - tickets;
      pr.gems = (pr.gems || 0) - gems;
      deps.quest(p.uid, 'summon', n);
      const results = [], feat = gearBanner();
      for (let i = 0; i < n; i++) {
        pr.pity = (pr.pity || 0) + 1;
        pr.pityE = (pr.pityE || 0) + 1;
        let rar = I.rollRarity(ITEM_GACHA);
        if (pr.pity >= SHOP.pity && I.RARITY_ORDER.indexOf(rar) < 3) rar = 'legendary';
        else if (pr.pityE >= 10 && I.RARITY_ORDER.indexOf(rar) < 2) rar = 'epic'; // эпический и лучше — не реже раза в 10
        if (I.RARITY_ORDER.indexOf(rar) >= 3) pr.pity = 0;
        if (I.RARITY_ORDER.indexOf(rar) >= 2) pr.pityE = 0;
        // Комплект недели: легендарная и лучше — в половине случаев его вещь; эпическая — с шансом 25% вещь комплекта
        const hi = I.RARITY_ORDER.indexOf(rar) >= 3;
        const setPiece = hi ? Math.random() < 0.5 : I.RARITY_ORDER.indexOf(rar) >= 2 && Math.random() < 0.25;
        const cls = hi ? feat.cls : Math.random() < 0.5 ? I.classOf(p.heroId) : null;
        // 22.12: печать «по миру героя» (мир — где открыта, как у ларцов). Ступень по выпавшей редкости:
        // редкая (71,6%) — ресурсы мира; эпическая (25%) — чертёж младшей редкости мира (I–II; в III–IV — ларец странника);
        // легендарная и гарант — чертёж старшей редкости мира (I — редкий, II — легендарный, III — древний, IV — мифический);
        // мифическая (0,4%) — чертёж следующего мира (в IV — мифический)
        const t = tierOf(p), R = I.BP_RAR[t] || I.BP_RAR[1], step = I.RARITY_ORDER.indexOf(rar);
        const giveMat = (k, c) => { if (!k || !(c > 0)) return; I.addMat(pr, k, c); results.push({ ...I.matView(k, c, t), rar: I.MATS[k].rar || 'rare' }); };
        if (step <= 1) { // ресурсы мира героя
          const ri = Math.floor(Math.random() * 6);
          giveMat(I.resId(t, ri), 3); giveMat(`ore${t}`, 6); giveMat(`ess${t}`, 3);
          if (Math.random() < 0.3) giveMat(`core${t}`, 1); // 24.12: и ядро мира — 30%
          continue;
        }
        let bt = t, bRar;
        if (step === 2) {
          if (t >= 3) { giveMat('chestWander', 1); continue; }
          bRar = t === 1 ? 'rare' : R[0];
        } else if (step === 3) bRar = R[R.length - 1];
        else if (t >= 4) bRar = 'mythic';
        else { bt = t + 1; bRar = I.BP_RAR[bt][0]; }
        const bp = I.rollBlueprint(bt, bRar, setPiece, cls || I.classOf(p.heroId), !!cls && hi) || I.rollBlueprint(bt, bRar, false, I.classOf(p.heroId));
        if (!bp) continue;
        I.addMat(pr, bp, 1);
        results.push({ ...I.matView(bp, 1, bt), rar: bRar, bp: true });
      }
      addPassXp(pr, 5 * n);
      refreshPlayer(p);
      return { results };
    },

    // Рынок и аукцион за золото убраны: торговля — за GRAM (server/trade.js: Рынок и Торговый дом)

    // ---------- Профиль другого игрока (тап по персонажу на карте) ----------
    inspect(p, d) {
      const t = players.get(String(d.id || '')) || (typeof d.name === 'string' && d.name ? [...players.values()].find((o) => o.name === d.name && o.socket && !o.offline) : null);
      if (!t) return { error: 'Игрок уже вышел из игры' };
      const pr = getProfile(t.uid), items = pr.items || [];
      const worn = Object.entries(pr.equip || {}).map(([slot, id]) => {
        const it = items.find((i) => i.id === id);
        return it ? { ...I.itemView(it), slot } : null;
      }).filter(Boolean);
      const f = fighter(deps, { ...pr, buffs: {}, food: null }, t.heroId, ''); // «Сила» без эликсиров и еды — как в рейтинге
      const a = pr.arena || {};
      return { player: {
        id: t.id, name: t.name, hero: t.heroId, level: t.char.level, dupes: (pr.heroDupes || {})[t.heroId] || 0,
        power: { hp: f.hp, dmg: Math.round(f.dmg), crit: Math.round(f.crit * 100), power: f.power },
        worn, slots: I.SLOT_ORDER, slotNames: I.SLOT_NAMES, rating: a.hero ? a.rating : null,
        heroes: (pr.heroes || []).length, title: pr.title || null, ms: (pr.mastery && pr.mastery.lv) || 0, me: t.id === p.id, party: t.party || null, myParty: p.party || null,
      } };
    },

    // ---------- Батл-пасс ----------
    pass(p, d, pr) {
      const ps = passOf(pr);
      const paid = ps.tier ? SHOP.passTiers[ps.tier - 1].price : 0;
      return { pass: { ...ps, premium: ps.tier >= 1, level: Math.floor(ps.xp / SHOP.pass.xpPerLevel), xpPerLevel: SHOP.pass.xpPerLevel,
        ends: passEnds(), carry: passEnds() - Date.now() < CARRY_MS, rewards: PASS_REWARDS.map((r) => ({ ...r, free: rwT(r.free, tierOf(p)), prem: passPremView(p, r, ps.tier) })),
        freeOrder: SHOP.passFree, tiers: SHOP.passTiers.map((t) => { const deal = passDeal(pr, t.tier); return { ...t, cost: deal ? deal.stars : Math.max(0, t.price - paid), deal: !!deal, owned: ps.tier >= t.tier }; }) } };
    },
    passClaim(p, d, pr) {
      const ps = passOf(pr), lvl = +d.lvl, track = d.track === 'prem' ? 'prem' : 'free';
      const rw = PASS_REWARDS[lvl - 1];
      if (!rw || Math.floor(ps.xp / SHOP.pass.xpPerLevel) < lvl) return { error: 'Уровень ещё не достигнут' };
      if (track === 'prem' && ps.tier < 1) return { error: 'Нужен сезонный орден' };
      if (ps[track].includes(lvl)) return { error: 'Уже получено' };
      ps[track].push(lvl);
      const wt = heroTier(p); // вещи ордена — мира героя по уровню (1–14 → I, 15–29 → II, 30+ → III), где бы он ни забирал награду
      const r = track === 'prem' ? passPrem(rw.prem, ps.tier) : rw.free;
      let msg = r.bp ? passBp(p, pr, r.bp, r.n) : reward(pr, r, wt);
      const myth = track === 'prem' && lvl === SHOP.pass.levels ? PASS_MYTH(ps.tier) : 0; // мифические чертежи — Дракон и Вечность
      if (myth) msg += ' · ' + passBp(p, pr, 'myth', myth);
      refreshPlayer(p);
      if (r.trial) deps.cosmeticsChanged(p.uid);
      return { toast: `Награда: ${msg}`, uiSkin: r.trial === 'ui' ? (pr.cosm || {}).ui || null : undefined };
    },

    shopInfo(p, d, pr) {
      return { vip: require('./vip').info(pr), firstBuy: !pr.paidOnce, sub: isSub(pr) ? pr.subUntil : 0, subPrice: SHOP.sub.price, passTier: passTier(pr), passTiers: SHOP.passTiers,
        itemSpin: SHOP.itemSpin, gemPacks: Object.entries(SHOP.gems).map(([id, g]) => ({ id, ...g, x2: gemX2(pr, id) })), gems: pr.gems || 0, gold: pr.gold,
        chests: Object.entries(CHESTS).filter(([, c]) => !c.special && !c.prof).map(([k, c]) => ({ id: k, title: c.title, desc: c.description, amount: c.amount, bag: !!c.bag, elixir: !!c.elixir, ticket: !!c.ticket })),
        starter: canBuy('starter', pr) ? null : { left: starterFrom(pr) + STARTER_MS - Date.now(), amount: CHESTS.starter.amount, desc: CHESTS.starter.description },
        step: pr.stepBought ? null : { amount: CHESTS.step.amount, desc: CHESTS.step.description },
        card: { amount: CHESTS.card30.amount, desc: CHESTS.card30.description, until: pr.card && pr.card.until > Date.now() ? pr.card.until : 0, ready: cardReady(pr) } };
    },
    // Карта месяца: 100 самоцветов в день
    cardClaim(p, d, pr) {
      if (!cardReady(pr)) return { error: pr.card && pr.card.until > Date.now() ? 'Сегодня уже получено — приходите завтра' : 'Карта месяца не активна' };
      pr.card.last = mskDayKey();
      pr.gems = (pr.gems || 0) + 100;
      return { toast: `💎 +100 самоцветов · карта действует ещё ${Math.ceil((pr.card.until - Date.now()) / DAY)} дн.` };
    },

    // ---------- PvP-арена ----------
    arena(p, d, pr) {
      const a = arenaOf(pr);
      a.hero = p.heroId; // защищается текущим героем
      const me = fighter(deps, pr, p.heroId, p.name);
      const rivals = Object.entries(profiles).filter(([uid, o]) => uid !== p.uid && o.arena && o.arena.hero && C.HEROES[o.arena.hero])
        .map(([uid, o]) => ({ uid, name: o.arena.name || 'Герой', rating: o.arena.rating, hero: o.arena.hero }))
        .sort((x, y) => Math.abs(x.rating - a.rating) - Math.abs(y.rating - a.rating)).slice(0, 3);
      while (rivals.length < 3) rivals.push({ uid: 'bot' + rivals.length, name: ['Тень арены', 'Страж ворот', 'Бродячий гладиатор'][rivals.length], rating: a.rating + (rivals.length - 1) * 40, bot: true, hero: p.heroId });
      const top = Object.values(profiles).filter((o) => o.arena && o.arena.hero).sort((x, y) => y.arena.rating - x.arena.rating).slice(0, 10)
        .map((o) => ({ name: o.arena.name || 'Герой', rating: o.arena.rating, hero: C.HEROES[o.arena.hero]?.name || '' }));
      return { arena: { rating: a.rating, wins: a.wins, losses: a.losses, left: arenaLeft(pr), power: me.power, rivals, top } };
    },
    arenaFight(p, d, pr) {
      const a = arenaOf(pr);
      if (arenaLeft(pr) <= 0) return { error: 'Бои на сегодня закончились' };
      const me = fighter(deps, pr, p.heroId, p.name);
      let foe, foeArena = null;
      if (String(d.uid).startsWith('bot')) {
        const k = 0.85 + Math.random() * 0.25 + Number(String(d.uid).slice(3)) * 0.08;
        foe = { ...me, name: 'Соперник', hp: me.maxHp * k, maxHp: me.maxHp * k, dmg: me.dmg * k };
        foeArena = { rating: a.rating + (Number(String(d.uid).slice(3)) - 1) * 40 };
      } else {
        const op = profiles[d.uid];
        if (!op || !op.arena || !op.arena.hero) return { error: 'Соперник не найден' };
        foe = fighter(deps, op, op.arena.hero, op.arena.name || 'Герой');
        foeArena = op.arena;
      }
      a.fightsDay = dayKey(); a.fights = (a.fights || 0) + 1;
      deps.quest(p.uid, 'arena');
      const res = simulate({ ...me }, { ...foe, name: foe.name + ' ' });
      const exp = 1 / (1 + 10 ** ((foeArena.rating - a.rating) / 400));
      const delta = Math.round(32 * ((res.win ? 1 : 0) - exp));
      a.rating = Math.max(0, a.rating + delta);
      if (res.win) a.wins++; else a.losses++;
      if (!String(d.uid).startsWith('bot')) foeArena.rating = Math.max(0, foeArena.rating - delta);
      const gold = res.win ? 120 + Math.round(a.rating / 10) : 40;
      pr.gold += gold;
      addPassXp(pr, res.win ? 15 : 5);
      return { fight: { ...res, delta, rating: a.rating, gold, foe: foe.name.trim(), foeHero: C.HEROES[foe.hero]?.name } };
    },
  };
  const arenaOf = (pr) => (pr.arena ??= { rating: 1000, wins: 0, losses: 0, fights: 0, fightsDay: '' });
  const arenaLeft = (pr) => {
    const a = arenaOf(pr);
    if (a.fightsDay !== dayKey()) { a.fightsDay = dayKey(); a.fights = 0; }
    return (isSub(pr) ? SHOP.arena.perDaySub : SHOP.arena.perDay) - a.fights;
  };

  // Лот рынка/аукциона: предмет или стопка материалов
  const lotView = (l) => (l.mat ? { ...I.matView(l.mat, l.n), name: `${I.MATS[l.mat].name} ×${l.n}` } : I.itemView(l.item));
  function takeForLot(pr, d) {
    if (d.mat) {
      const n = Math.floor(Number(d.n) || 0);
      if (!I.MATS[d.mat] || !(n > 0)) return { error: 'Укажите количество' };
      if (!I.takeMats(pr, { [d.mat]: n })) return { error: 'Не хватает материалов' };
      return { mat: d.mat, n };
    }
    const it = I.findItem(pr, d.id);
    if (!it || equipped(pr, it.id)) return { error: 'Снимите предмет перед продажей' };
    pr.items = pr.items.filter((i) => i !== it);
    return { item: it };
  }
  function giveLot(pr, l) {
    if (l.mat) { I.addMat(pr, l.mat, l.n); return `Получено: ${matName(l.mat, l.n)}`; }
    l.item.loc = 'bag';
    return grantMsg(put(pr, l.item));
  }

  // Торговля за золото закрыта: оставшиеся лоты рынка и аукциона — продавцам, ставки — тем, кто ставил (один раз)
  // Запускается после полной загрузки сервера (уведомления игрокам ещё не готовы в момент создания меты) и не может его уронить
  if ((market.lots || []).length || (market.auctions || []).length) setImmediate(() => { try {
    let n = 0;
    for (const l of market.lots || []) { giveLot(getProfile(l.seller), l); notifyUid(l.seller, 'Рынок за золото закрыт — ваш лот вернулся в сумку. Торговля теперь за GRAM в Торговом доме'); n++; }
    for (const a of market.auctions || []) {
      if (a.bidder) { getProfile(a.bidder).gold += a.bid; notifyUid(a.bidder, 'Аукцион закрыт — ваша ставка вернулась'); }
      giveLot(getProfile(a.seller), a); notifyUid(a.seller, 'Аукцион закрыт — ваш лот вернулся в сумку. Торговля теперь за GRAM в Торговом доме'); n++;
    }
    market.lots = []; market.auctions = [];
    console.log(`[meta] рынок и аукцион за золото закрыты: возвращено лотов ${n}`);
    save();
  } catch (e) { console.error('[meta] возврат лотов рынка и аукциона:', e); } });

  // Эликсир закончился — пересчитать статы героя
  setInterval(() => {
    const now = Date.now();
    for (const p of players.values()) {
      const pr = getProfile(p.uid);
      const sig = Object.keys(I.BUFF_STATS).filter((k) => (pr.buffs || {})[k] > now).join() + (pr.food && pr.food.until > now ? '|' + pr.food.k : '');
      if (p.buffSig !== undefined && p.buffSig !== sig) refreshPlayer(p);
      p.buffSig = sig;
    }
  }, 3000);

  function handle(p, d) {
    const fn = d && typeof d.op === 'string' && Object.hasOwn(OPS, d.op) ? OPS[d.op] : null;
    if (!fn) return { error: 'Неизвестное действие' };
    const pr = getProfile(p.uid);
    if (p.name && pr.arena) pr.arena.name = p.name;
    const res = fn(p, d, pr) || {};
    if (!res.error && ['equip', 'buy', 'socket'].includes(d.op)) deps.quest(p.uid, d.op); // шаги сюжета
    if (!res.error && !['inv', 'inspect', 'buys', 'shop', 'pass', 'shopInfo', 'arena', 'craftInfo', 'recipes', 'login', 'gain', 'newbie'].includes(d.op)) save();
    res.gold = pr.gold;
    return res;
  }

  const PASS_GIFTS = [[5, 1, 0], [6, 3, 0], [7, 5, 0], [8, 7, 500], [9, 10, 1000], [10, 15, 2000]];
  // Покупки за Stars (зачисляются ботом после оплаты)
  function onPaid(kind, pr) {
    if (/^ui_/.test(kind)) { const id = kind.slice(3), C2 = (pr.cosm ??= { owned: [] }); if (!COSMETICS.ui[id]) return false; if (!C2.owned.includes('ui:' + id)) C2.owned.push('ui:' + id); if (C2.trial) delete C2.trial['ui:' + id]; C2.ui = id; return true; }
    if (/^whUp[2-5]$/.test(kind)) { const lv = +kind[4] - 1; if ((pr.whLvl || 0) === lv) pr.whLvl = lv + 1; return true; }
    if (kind === 'ispin') pr.itemSpins = (pr.itemSpins || 0) + 1;
    else if (kind === 'ispin10') pr.itemSpins = (pr.itemSpins || 0) + 10;
    else if (SHOP.gems[kind]) { // первая покупка каждой пачки — самоцветы ×2 (один раз на пачку; отметка — в том же сохранении, что и самоцветы)
      const gf = (pr.gemFirst ??= {}), x2 = gemX2(pr, kind);
      pr.gems = (pr.gems || 0) + SHOP.gems[kind].gems * (x2 ? 2 : 1); gf[kind] = Date.now();
    }
    else if (kind === 'pass') passOf(pr).tier = Math.max(passOf(pr).tier, 2); // старые счета премиум-пропуска
    else if (/^pass([1-9]|10)$/.test(kind)) {
      const was = passOf(pr).tier;
      passOf(pr).tier = Math.max(was, +kind.slice(4));
      if (passEnds() - Date.now() < CARRY_MS) passOf(pr).carry = { season: nextSeason(), tier: passOf(pr).tier };
      // Старшие ордена: печати снаряжения и кристаллы при первом получении в сезоне (за каждую новую ступень)
      for (const [t, spins, gems] of PASS_GIFTS) if (passOf(pr).tier >= t && was < t) { pr.itemSpins = (pr.itemSpins || 0) + spins; pr.gems = (pr.gems || 0) + gems; }
      if (pr.passDeal && passOf(pr).tier >= pr.passDeal.tier) delete pr.passDeal; // личная цена использована
    }
    else if (kind === 'sub') pr.subUntil = Math.max(Date.now(), pr.subUntil || 0) + SHOP.sub.days * DAY;
    else if (kind === 'starter') {
      pr.starterBought = true;
      pr.gems = (pr.gems || 0) + 300; pr.paidSpins = (pr.paidSpins || 0) + 3; pr.itemSpins = (pr.itemSpins || 0) + 5;
      grant(pr, I.createBag('epic', 1));
      I.addMat(pr, 'elxXp2', 2); I.addMat(pr, 'elxHero', 1); I.addMat(pr, 'potHp2', 10);
    } else if (kind === 'step') { // 31.12: «Первый шаг» — дешёвый пакет, один раз на аккаунт
      pr.stepBought = true;
      pr.gems = (pr.gems || 0) + 150; pr.paidSpins = (pr.paidSpins || 0) + 1; pr.itemSpins = (pr.itemSpins || 0) + 1;
    } else if (kind === 'card30') {
      pr.gems = (pr.gems || 0) + 300;
      pr.card = { until: Math.max(Date.now(), (pr.card && pr.card.until) || 0) + 30 * DAY, last: (pr.card && pr.card.last) || '' };
    }
    else if (CHESTS[kind] && CHESTS[kind].bag) grant(pr, I.createBag(CHESTS[kind].bag, 1)); // сумка за Stars — сразу в инвентарь
    else if (CHESTS[kind]) I.addMat(pr, CHESTS[kind].mat || kind, CHESTS[kind].n);
    else return false;
    return true;
  }
  // Ларцы за Stars: попадают в сумку, открываются там (мир — по месту открытия)
  const CHESTS_BASE = {
    bagEpic: { n: 1, amount: 199, bag: 'epic', title: 'Рюкзак искателя', description: 'Эпическая сумка: +20 ячеек инвентаря' },
    bagLegend: { n: 1, amount: 499, bag: 'legendary', title: 'Сума гномьего торговца', description: 'Легендарная сумка: +35 ячеек инвентаря' },
    kitSmith: { n: 1, amount: 49, title: 'Сундук кузнеца', description: '45 руды, 23 эссенции, 10 ресурсов данжей и 1 редкий ресурс' },
    chestSet: { n: 1, amount: 199, title: 'Ларец мастера', description: 'Чертёж вещи комплекта вашего класса и все ресурсы данжей к нему; 15% — старшей редкости мира' },
    // Билет в Чертог трёх печатей (14.12): 50 ⭐ (~0,7 GRAM) за штуку, 5 штук — со скидкой 10%
    sealTicket: { n: 1, amount: 33, ticket: true, title: 'Печать испытания', description: 'Билет в Чертог трёх печатей: вход для одного героя группы' },
    sealTicket5: { n: 5, amount: 150, ticket: true, title: 'Печати испытания ×5', description: 'Пять билетов в Чертог трёх печатей со скидкой 10%' },
    chestSet5: { n: 5, amount: 899, title: 'Ларцы мастера ×5', description: 'Пять ларцов мастера со скидкой 10%' },
    // Свиток перемены пути (профессии): 5 400 ⭐ без наценки → 8 100 ⭐ / ~130 GRAM (≈ $100 чистыми). Продаётся только в Доме ремёсел
    profScroll: { n: 1, amount: 5400, prof: true, title: 'Свиток перемены пути', description: 'Смена ветки профессии с сохранением уровня ремесла' },
    chestLegend: { n: 1, amount: 149, title: 'Ларец грандмастера', description: 'Чертёж старшей редкости мира, 3 редких ресурса данжей и 2 редких материала' },
    // Особые предложения (своя витрина в магазине)
    starter: { special: true, amount: 99, title: 'Набор новичка', description: '300 💎, 3 печати призыва, 5 печатей снаряжения, эпическая сумка, 2 великих эликсира опыта, эликсир героя, 10 больших зелий' },
    step: { special: true, amount: 17, title: 'Первый шаг', description: '150 💎, печать призыва героя и печать снаряжения' },
    card30: { special: true, amount: 199, title: 'Карта месяца', description: '300 💎 сразу и ещё 100 💎 каждый день 30 дней — всего 3300 💎' },
    // Великие эликсиры — в сумку, пьются оттуда (1 час)
    elxXp2: { n: 1, amount: 49, elixir: true, title: 'Великий эликсир опыта', description: '+20% опыта на 1 час' },
    elxXp2x5: { n: 5, amount: 199, elixir: true, title: 'Великий эликсир опыта ×5', description: '5 эликсиров: +20% опыта на 1 час каждый, скидка 20%' },
    elxGold2: { n: 1, amount: 49, elixir: true, title: 'Великий эликсир богатства', description: '+50% золота с монстров на 1 час' },
    elxLuck2: { n: 1, amount: 59, elixir: true, title: 'Великий эликсир удачи', description: 'Предметы и материалы падают на 30% чаще 1 час' },
    elxHero: { n: 1, amount: 69, elixir: true, title: 'Эликсир героя', description: '+15% урона и здоровья, +5% крита, +10% скорости атаки на 1 час' },
    elxTitan: { n: 1, amount: 59, elixir: true, title: 'Эликсир титана', description: '+15% защиты, +25% здоровья, 2% вампиризма на 1 час' },
  };
  const CHESTS = Object.fromEntries(Object.entries(CHESTS_BASE).map(([k, c]) => [k, { ...c, amount: starPrice(c.amount) }])); // цены за ⭐ — с наценкой
  CHESTS.step.amount = 25; // ровно 25 ⭐
  CHESTS.chestSet5.mat = 'chestSet';
  CHESTS.sealTicket5.mat = 'sealTicket';
  CHESTS.elxXp2x5.mat = 'elxXp2';
  const INVOICES = {
    ...Object.fromEntries(Object.entries(CHESTS).map(([k, c]) => [k, { title: c.title, description: c.description, amount: c.amount }])),
    ispin: { title: 'Призыв предмета', description: 'Одна крутка призыва предметов', amount: SHOP.itemSpin.price },
    ispin10: { title: 'Призыв предметов ×10', description: 'Десять круток призыва предметов', amount: SHOP.itemSpin.price10 },
    ...Object.fromEntries(Object.entries(SHOP.gems).map(([k, g]) => [k, { title: `Самоцветы ×${g.gems}`, description: `${g.gems} самоцветов: 160 = призыв героя, 100 = призыв снаряжения`, amount: g.amount }])),
    ...Object.fromEntries(Object.entries(COSMETICS.ui).map(([k, c]) => [`ui_${k}`, { title: c.name, description: 'Рамки окон, заголовки и кнопки в этом стиле — навсегда. Видно только вам', amount: uiStars(c.gram) }])),
    sub: { title: 'Подписка на 30 дней', description: '+15% опыта и золота, +3 лота в Торговом доме, больше сумка', amount: SHOP.sub.price },
    ...Object.fromEntries(WH_UPGRADES.filter((u) => u.stars).map((u) => [u.kind, { title: `Склад: уровень ${u.kind.slice(4)}`, description: '+50 ячеек склада навсегда', amount: u.stars }])),
  };

  // Сила лучшего героя игрока (рейтинг «Сила»)
  const powerOf = (pr) => Math.max(0, ...(pr.heroes || []).map((h) => { try { return fighter(deps, pr, h, '').power; } catch { return 0; } }));
  // 25.12: «Сила» — одно число везде (окно героя, профиль игрока, рейтинг): герой и снаряжение, без эликсиров и еды
  const powerNoBuff = (pr, h) => { try { return fighter(deps, { ...pr, buffs: {}, food: null }, h, ''); } catch { return null; } };
  // Рейтинг: герой, которым игрок играет (последний вход), если его нет — самый сильный
  const powerMain = (pr) => {
    if (pr.mainHero && (pr.heroes || []).includes(pr.mainHero)) { const f = powerNoBuff(pr, pr.mainHero); if (f) return { v: f.power, hero: pr.mainHero }; }
    let v = 0, hero = null; for (const h of pr.heroes || []) { const f = powerNoBuff(pr, h); if (f && f.power > v) { v = f.power; hero = h; } } return { v, hero };
  };
  // 21.12: разово — ордена, купленные за последние 15 дней текущего сезона, действуют и весь следующий (подарки — получателю)
  function carryLate(ms) {
    const from = passEnds() - ms, seen = new Set();
    for (const [uid, pr] of Object.entries(profiles)) {
      for (const x of pr.payments || []) {
        if (!/^pass([1-9]|10)?$/.test(x.kind || '') || x.refunded || !(x.t >= from)) continue;
        const to = x.giftTo ? profiles[x.giftTo] : pr; if (!to) continue;
        const ps = passOf(to); if (!ps.tier) continue;
        ps.carry = { season: nextSeason(), tier: ps.tier }; seen.add(x.giftTo || uid);
      }
    }
    return seen.size;
  }
  // 2.01: исправление — продление 21.12 сработало один раз в день выкладки: ордена, купленные с 21.12 до начала 7-дневного окна,
  // не продлились, хотя в новости обещаны «последние 15 дней». Разово: покупки за 15 дней до начала ТЕКУЩЕГО сезона → орден и в нём.
  // Возвращает [{ uid, tier }] — кому вернули (уведомление — в index.js)
  function restoreLate(ms) {
    const st = passStarts(), from = st - ms, out = [];
    for (const [uid, pr] of Object.entries(profiles)) {
      for (const x of pr.payments || []) {
        if (!/^pass([1-9]|10)?$/.test(x.kind || '') || x.refunded || !(x.t >= from && x.t < st)) continue;
        const tid = x.giftTo || uid, to = profiles[tid]; if (!to) continue;
        const tier = x.kind === 'pass' ? 2 : +x.kind.slice(4), ps = passOf(to);
        if ((ps.tier || 0) >= tier) continue;
        ps.tier = tier; out.push({ uid: tid, tier });
      }
    }
    return out;
  }
  return { loginStreak: (pr) => { const L = loginState(pr); return L.done ? L.streak : L.next === 0 ? 0 : L.streak; }, passEnds, passStarts, passSeason, carryLate, restoreLate, cosmLook, powerOf, powerMain, canBuy, handle, addPassXp, passOf, passTier, passReady, passInvoice, isSub, bagSize, whSize, onPaid, INVOICES, SHOP, reward, grant: (pr, item) => I.addItem(pr, item, bagSize(pr)) };
};
module.exports.simulate = simulate;
module.exports.STAR_K = STAR_K;
module.exports.trialGive = trialGive; module.exports.trialSweep = trialSweep; module.exports.TRIAL_DAYS = TRIAL_DAYS; module.exports.COSMETICS = COSMETICS;
