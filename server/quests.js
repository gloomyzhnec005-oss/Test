// Задания (окно «Квесты»): ежедневные, еженедельные и ежемесячные.
// Прогресс хранится в профиле: pr.quests[period] = { key, prog: { id: n }, claimed: { id: true } }.
// Новый период (день по UTC, неделя с понедельника, месяц) — прогресс обнуляется.
// track(uid, type, n, info) вызывается из боя и меты: kill, elite, boss, world, dungeon, survival (рекорд волны), summon, arena.
// Награда забирается вручную кнопкой; за каждое задание — очки событий для месячного задания.

const PERIODS = ['daily', 'weekly', 'monthly'];
const POINTS = { daily: 10, weekly: 40, monthly: 0 };

// [id, иконка, название, описание, тип, цель, мир (null — любой), награда]
// Награда: gems — самоцветы (160 = призыв); gold умножается на мир игрока (×1…×4), mats ore/ess/core — материалы мира
const DEFS = {
  daily: [
    ['d_kill1', '🗡️', 'Охотник долины', 'Победите 60 монстров мира Эльдмира', 'kill', 60, 1, { gold: 300, gems: 10, passXp: 15 }],
    ['d_kill2', '🔥', 'Пепельная жатва', 'Победите 100 монстров мира Морграта', 'kill', 100, 2, { gold: 400, gems: 10, passXp: 15 }],
    ['d_kill3', '☁️', 'Небесный дозор', 'Победите 150 монстров мира Аэлиона', 'kill', 150, 3, { gold: 500, gems: 10, passXp: 15 }],
    ['d_kill4', '❄️', 'Северный дозор', 'Победите 200 монстров мира Нордхальма', 'kill', 200, 4, { gold: 600, gems: 10, passXp: 15 }],
    ['d_elite', '⭐', 'Охота на сильных', 'Победите 10 усиленных, редких монстров или полубоссов', 'elite', 10, null, { gold: 250, gems: 10, mats: { ess: 6 }, passXp: 10 }],
    ['d_dungeon', '🗺️', 'Покоритель лабиринта', 'Победите полубоссов или боссов в данжах: 2', 'dungeon', 2, null, { gold: 400, gems: 10, mats: { ore: 10 }, passXp: 20 }],
    ['d_summon', '🎰', 'Удача дня', 'Сделайте 1 призыв героя или предмета', 'summon', 1, null, { gold: 100, gems: 10, passXp: 10 }],
    ['d_party', '🤝', 'Отряд', 'Победите 30 монстров в группе — союзник должен быть рядом, в той же локации', 'partyKill', 30, null, { gold: 300, gems: 10, mats: { ess: 3 }, passXp: 10 }],
    ['d_arena', '🏟️', 'Разминка на арене', 'Проведите 3 боя на PvP-арене', 'arena', 3, null, { gold: 200, gems: 10, passXp: 10 }],
    ['d_lot', '🎟️', 'Билеты удачи', 'Получите 10 билетов лотереи в бою, за Билет дня или боссов', 'lot', 10, null, { gold: 200, gems: 10, passXp: 10 }], // видно, когда лотерея включена
  ],
  weekly: [
    ['w_kill', '⚔️', 'Крестовый поход', 'Победите 1200 монстров в любых мирах', 'kill', 1200, null, { gold: 1600, gems: 80, mats: { ess: 20 }, passXp: 60 }],
    ['w_boss', '👑', 'Гроза боссов', 'Победите 7 боссов данжей', 'boss', 7, null, { gold: 1400, gems: 80, itemSpins: 1, passXp: 60 }],
    ['w_dungeon', '🏰', 'Знаток подземелий', 'Победите 15 полубоссов или боссов данжей', 'dungeon', 15, null, { gold: 1600, gems: 80, mats: { core: 2 }, passXp: 70 }],
    ['w_survival', '💀', 'Несломленный', 'Дойдите до 10-й волны в данже выживания', 'survival', 10, null, { gold: 700, gems: 80, mats: { chestWander: 1 }, passXp: 50 }],
    ['w_party', '🛡️', 'Плечом к плечу', 'Победите 300 монстров в группе (союзник рядом, в той же локации)', 'partyKill', 300, null, { gold: 1800, gems: 60, mats: { ess: 15 }, passXp: 60 }],
    ['w_partyDg', '⚔️', 'Братство подземелий', 'Победите 5 полубоссов или боссов данжей в группе', 'partyDungeon', 5, null, { gold: 2200, gems: 80, mats: { core: 1 }, passXp: 70 }],
    ['w_trade', '⚖️', 'Честная сделка', 'Купите или продайте вещь в Торговом доме', 'trade', 1, null, { gold: 1000, gems: 30, passXp: 30 }],
    ['w_patron', '💎', 'Покровитель Mystic Horizon', 'Совершите любую покупку за Stars или GRAM (магазин, Рынок, Торговый дом, ордена)', 'purchase', 1, null, { gold: 1500, gems: 60, itemSpins: 2, passXp: 40 }],
    ['w_world', '🐉', 'Победитель исполина', 'Победите мирового босса 2 раза', 'world', 2, null, { gold: 2200, gems: 80, itemSpins: 2, passXp: 80 }],
  ],
  monthly: [
    ['m_points', '🏆', 'Герой месяца', 'Наберите 1200 очков событий: 10 за ежедневное задание, 40 за еженедельное', 'points', 1200, null, { gold: 5000, gems: 400, itemSpins: 3, mats: { bpBox: 1 }, passXp: 200 }],
    ['m_dungeon', '🗝️', 'Хозяин лабиринтов', 'Победите 60 полубоссов или боссов данжей', 'dungeon', 60, null, { gold: 4000, gems: 400, mats: { core: 4 }, passXp: 150 }],
    ['m_heroes', '🧙', 'Коллекционер', 'Соберите 15 разных героев', 'heroes', 15, null, { gold: 2000, gems: 400, itemSpins: 2, passXp: 120 }],
  ],
};
// ---------- Сюжет: цепочка шагов, ведущая по игре ----------
// [id, глава, иконка, название, подсказка (что сделать и где), тип, цель, награда]
// Типы: события (как у заданий) + dungeonEnter, equip, buy, socket, arena; level и town — по значению (уровень героя, номер мира)
const STORY = [
  ['s1', 1, '🌀', 'Путь в подземелье', 'Порталы в данжи стоят на севере Эльдмира. Подойдите к «Гоблинской опушке» — вход сработает сам.', 'dungeonEnter', 1, { gold: 100, gems: 20 }],
  ['s2', 1, '🗡️', 'Первая охота', 'Победите 10 монстров в данже. Тап по монстру — герой сам подойдёт и ударит.', 'kill', 10, { gold: 150, mats: { potHp: 3 } }],
  ['s3', 1, '🛡️', 'Снаряжение героя', 'Откройте «Герой» → тап по ячейке → наденьте подходящую вещь из гардероба.', 'equip', 1, { gold: 150, gems: 20 }],
  ['s4', 1, '🧪', 'Лавка припасов', 'Купите любой товар в лавке снаряжения и припасов в городе (вкладка «Припасы») — зелья лечат в бою.', 'buy', 1, { gold: 200 }],
  ['s5', 1, '⬆️', 'Растущая сила', 'Достигните 5 уровня героя — охотьтесь в данжах.', 'level', 5, { gold: 300, gems: 40 }],
  ['s6', 1, '🎰', 'Алтарь призыва', 'Сделайте призыв героя или снаряжения («Призыв» внизу экрана).', 'summon', 1, { gems: 80 }],
  ['s7', 1, '⭐', 'Сильные противники', 'Победите 3 усиленных или редких монстра (синие и жёлтые имена).', 'elite', 3, { gold: 300, mats: { ess1: 3 } }],
  ['s8', 1, '💠', 'Сила рун', 'Вставьте руну в оружие: карточка руны → «Вставить», руны продаются в кузнице (вкладка «Купить руны»).', 'socket', 1, { gold: 300, gems: 40 }],
  ['s9', 1, '🏟️', 'Испытание арены', 'Проведите бой на PvP-арене — например, с клоном (дом арены в городе).', 'arena', 1, { gold: 400, gems: 40 }],
  ['s10', 1, '⭐', 'Страж лабиринта', 'Победите полубосса в данже — они появляются каждый час.', 'dungeon', 1, { gold: 500, gems: 60, mats: { ore1: 10 } }],
  ['s11', 1, '⬆️', 'Закалённый боец', 'Достигните 10 уровня.', 'level', 10, { gold: 600, itemSpins: 1 }],
  ['s12', 1, '👑', 'Хозяин подземелья', 'Победите босса данжа вместе с группой — он приходит в 12:00, 18:00 и 23:00 МСК, ворота его комнаты откроются.', 'boss', 1, { gold: 800, gems: 100 }],
  ['s13', 2, '⬆️', 'Готов к Бездне', 'Достигните 15 уровня — откроется путь в Морграт.', 'level', 15, { gold: 2000, gems: 160 }],
  ['s14', 2, '🏰', 'Город над Бездной', 'Телепорт в центре Эльдмира → Морграт.', 'town', 2, { gold: 1500, gems: 100, mats: { core2: 1 } }],
  ['s15', 2, '👹', 'Победитель исполина', 'Победите мирового босса вместе с другими игроками (портал «Мировой босс» в городе).', 'world', 1, { gold: 2000, gems: 160, itemSpins: 1 }],
  ['s16', 2, '⬆️', 'Путь к небесам', 'Достигните 30 уровня.', 'level', 30, { gold: 6000, gems: 320 }],
  ['s17', 3, '☁️', 'Небесная цитадель', 'Телепорт → Аэлион.', 'town', 3, { gold: 4000, gems: 200, mats: { core3: 1 } }],
  ['s18', 3, '🌟', 'Легенда Аэлиона', 'Достигните 40 уровня и станьте легендой мира.', 'level', 40, { gold: 16000, gems: 800, itemSpins: 6 }],
  ['s19', 4, '⬆️', 'Зов севера', 'Достигните 45 уровня — откроется путь в Нордхальм.', 'level', 45, { gold: 12000, gems: 320 }],
  ['s20', 4, '❄️', 'Край вечной зимы', 'Телепорт → Нордхальм.', 'town', 4, { gold: 6000, gems: 200, mats: { core4: 1 } }],
  ['s21', 4, '🏔️', 'Ярл севера', 'Достигните 55 уровня.', 'level', 55, { gold: 24000, gems: 800, itemSpins: 6 }],
].map(([id, ch, icon, name, desc, type, goal, reward]) => ({ id, ch, icon, name, desc, type, goal, reward }));
// ---------- Проводник (13.12): ведёт новичка по городу за руку — стрелка к зданию или порталу, подсветка кнопки ----------
// [id, иконка, название, что сделать, куда вести {place | portal | nav}, событие, сколько, текст кнопки для подсветки]
// События: из игры (buy, equip, dungeonEnter, kill, enchant, prof, summon, arena) и из клиента: open:<место>, town
const GUIDE = [
  ['g1', '⚔️', 'Лавка снаряжения', 'Подойдите к лавке «Снаряжение и припасы» — стрелка покажет дорогу.', { place: 'equip' }, 'open:equip', 1],
  ['g2', '🧪', 'Первая покупка', 'В лавке откройте вкладку «🧪 Припасы» и купите зелье лечения.', { place: 'equip' }, 'buy', 1, '🧪 Припасы'],
  ['g3', '🛡️', 'Снаряжение героя', 'Нажмите «Герой» внизу → тап по ячейке → наденьте вещь.', { nav: 'hero' }, 'equip', 1],
  ['g4', '🌀', 'Путь в данж', 'Идите к порталу данжа — вход сработает сам.', { portal: 'portal1' }, 'dungeonEnter', 1],
  ['g5', '🗡️', 'Первая охота', 'Победите 10 монстров. Тап по монстру — герой атакует сам.', null, 'kill', 10],
  ['g6', '🏠', 'Домой', 'Нажмите «В город» внизу экрана.', { nav: 'play' }, 'town', 1, 'В город'],
  ['g7', '🔨', 'Кузница', 'Зайдите в кузницу: здесь куют вещи по чертежам и улучшают их.', { place: 'smith' }, 'open:smith', 1],
  ['g8', '✨', 'Заточка', 'В кузнице выберите вещь и сделайте заточку.', { place: 'smith' }, 'enchant', 1],
  ['g9', '🛠️', 'Профессия', 'Зайдите в Дом ремёсел и выберите профессию.', { place: 'alchemy' }, 'prof', 1, 'Выбрать'],
  ['g10', '🎰', 'Призыв', 'Нажмите «Призыв» внизу и призовите героя или снаряжение.', { nav: 'gacha' }, 'summon', 1],
  ['g11', '🏛️', 'Торговый дом', 'Зайдите в Торговый дом: здесь игроки продают друг другу вещи за GRAM.', { place: 'auction' }, 'open:auction', 1],
  ['g12', '🏪', 'Рынок', 'А это Рынок — магазин самой игры, не игроков. Загляните.', { place: 'market' }, 'open:market', 1],
  ['g13', '🍺', 'Таверна', 'Таверна: кости, драка и контракты. Загляните.', { place: 'runes' }, 'open:runes', 1],
  ['g14', '🏟️', 'Арена', 'Зайдите на PvP-арену и проведите бой — можно с клоном.', { place: 'arena' }, 'arena', 1],
  ['g15', '📜', 'Задания', 'Откройте «Квесты»: ежедневные задания и сюжет поведут дальше.', { nav: 'quests' }, 'open:quests', 1],
].map(([id, icon, name, desc, go, ev, n, hl]) => ({ id, icon, name, desc, go, ev, n, hl }));
const GUIDE_STEP = { gold: 150 }, GUIDE_END = { gold: 1500, gems: 100 };
const CHAPTERS = { 1: 'Глава I · Солнечная долина', 2: 'Глава II · Город над Бездной', 3: 'Глава III · Небесная цитадель', 4: 'Глава IV · Край вечной зимы' };
const BY_ID = {};
// «Путь новичка»: первые 7 дней после регистрации — каждый день одно особое задание, ведущее по игре
// (показывается в ежедневных только в свой день; прогресс — как у ежедневных)
const NOVICE = [
  ['n1', '🌱', 'Путь новичка · день 1', 'Победите 30 монстров в данже — порталы на севере города', 'kill', 30, null, { gold: 300, gems: 40, mats: { ore: 5 } }],
  ['n2', '🌱', 'Путь новичка · день 2', 'Купите что-нибудь в лавке города (зелья — у алхимика)', 'buy', 1, null, { gold: 200, gems: 40 }],
  ['n3', '🌱', 'Путь новичка · день 3', 'Победите 5 сильных монстров — синие и жёлтые имена', 'elite', 5, null, { gold: 300, gems: 50, mats: { ess: 5 } }],
  ['n4', '🌱', 'Путь новичка · день 4', 'Проведите бой на PvP-арене (можно с клоном) — дом арены в городе', 'arena', 1, null, { gold: 300, gems: 50 }],
  ['n5', '🌱', 'Путь новичка · день 5', 'Победите полубосса в данже (вместе — легче)', 'dungeon', 1, null, { gold: 400, gems: 60, mats: { chestWander: 1 } }],
  ['n6', '🌱', 'Путь новичка · день 6', 'Сделайте призыв героя или снаряжения', 'summon', 1, null, { gold: 300, gems: 80 }],
  ['n7', '🌱', 'Путь новичка · день 7', 'Победите 20 монстров в группе (союзник рядом)', 'partyKill', 20, null, { gold: 600, gems: 160, itemSpins: 1 }],
];
DEFS.daily.push(...NOVICE);
// Задания на автобой (14.12): каждое — +1 ч к запасу на сегодня. В игре — по ~10 минут, без вас — по ~20 минут (сложнее).
// Скрыты, если этот запас у игрока и так без ограничений (орден)
const AF_Q = [
  ['af_on1', '🤖', 'Автобой: разминка', 'Победите 60 монстров', 'kill', 60, null, { af: 60 }],
  ['af_on2', '🤖', 'Автобой: сильный враг', 'Победите 4 усиленных, редких монстров или полубоссов', 'elite', 4, null, { af: 60 }],
  ['af_on3', '🤖', 'Автобой: вылазка', 'Победите полубосса или босса в данже', 'dungeon', 1, null, { af: 60 }],
  ['af_off1', '🌙', 'Автобой без вас: охота', 'Победите 120 монстров', 'kill', 120, null, { afOff: 60 }],
  ['af_off2', '🌙', 'Автобой без вас: сильные враги', 'Победите 8 усиленных, редких монстров или полубоссов', 'elite', 8, null, { afOff: 60 }],
  ['af_off3', '🌙', 'Автобой без вас: зачистка', 'Победите полубоссов или боссов в данжах: 3', 'dungeon', 3, null, { afOff: 60 }],
];
DEFS.daily.push(...AF_Q);
for (const per of PERIODS) for (const d of DEFS[per]) BY_ID[d[0]] = { per, id: d[0], icon: d[1], name: d[2], desc: d[3], type: d[4], goal: d[5], tier: d[6], reward: d[7] };
NOVICE.forEach((d, i) => { BY_ID[d[0]].nov = i; });
const freeGems = (n) => (n > 0 ? Math.max(5, Math.round(n * require('./config').FREE_GEMS_K / 5) * 5) : n); // бесплатные самоцветы ×0,6, кратно 5
for (const d of Object.values(BY_ID)) if (d.reward && d.reward.gems) d.reward.gems = freeGems(d.reward.gems);
for (const st of STORY) if (st.reward && st.reward.gems) st.reward.gems = freeGems(st.reward.gems);
const novDay = (pr) => Math.floor((Date.now() - (pr.created || Date.now())) / 864e5); // 0 — день регистрации

// Ключ и конец периода (UTC)
function periodKey(per, t = Date.now()) {
  const d = new Date(t);
  if (per === 'daily') return d.toISOString().slice(0, 10);
  if (per === 'monthly') return d.toISOString().slice(0, 7);
  const day = (d.getUTCDay() + 6) % 7; // понедельник = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}
function periodEnd(per, t = Date.now()) {
  const d = new Date(t);
  if (per === 'daily') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  if (per === 'monthly') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const day = (d.getUTCDay() + 6) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 7);
}

module.exports = function createQuests(deps) {
  // Новый баланс: золото за задания вдвое меньше (золото с монстров — вчетверо), самоцветы и материалы как были
  const qGold = (g, tier) => Math.round(g * tier * (require('./mobs').bal2() ? 0.5 : 1));
  // deps: { getProfile, notifyUid, reward(pr, r, tier), addPassXp(pr, n), save() }
  function state(pr, per) {
    pr.quests = pr.quests || {};
    const key = periodKey(per);
    if (!pr.quests[per] || pr.quests[per].key !== key) pr.quests[per] = { key, prog: {}, claimed: {} };
    return pr.quests[per];
  }
  // Сюжет: pr.story = { i — номер текущего шага, prog, done — шаг выполнен, награда ждёт }
  const storyOf = (pr) => (pr.story ??= { i: 0, prog: 0 });
  const maxLevel = (pr) => Math.max(1, ...Object.values(pr.chars || {}).map((c) => c.level || 1));
  function storyProg(pr) {
    const s = storyOf(pr), q = STORY[s.i];
    if (!q) return 0;
    if (q.type === 'level') return Math.min(q.goal, maxLevel(pr));
    if (q.type === 'town') return (pr.townMax || 1) >= q.goal ? q.goal : 0;
    return Math.min(q.goal, s.prog);
  }
  function storyTrack(uid, pr, type, n) {
    const s = storyOf(pr), q = STORY[s.i];
    if (!q || q.type !== type || type === 'level' || type === 'town' || s.prog >= q.goal) return;
    s.prog = Math.min(q.goal, s.prog + n);
    if (s.prog >= q.goal) deps.notifyUid(uid, `📜 Сюжет: «${q.name}» выполнено — заберите награду в «Квестах»`);
  }
  function storyView(pr, tier) {
    const s = storyOf(pr), q = STORY[s.i];
    return { step: s.i, total: STORY.length, chapter: q ? CHAPTERS[q.ch] : 'Сюжет пройден',
      cur: q ? { id: q.id, icon: q.icon, name: q.name, desc: q.desc, goal: q.goal, prog: storyProg(pr), reward: rewardText(q.reward, tier) } : null,
      done: STORY.slice(0, s.i).map((x) => ({ id: x.id, icon: x.icon, name: x.name })) };
  }
  function storyClaim(pr, tier) {
    const s = storyOf(pr), q = STORY[s.i];
    if (!q) return { error: 'Сюжет пройден' };
    if (storyProg(pr) < q.goal) return { error: 'Шаг ещё не выполнен' };
    const msg = deps.reward(pr, { gold: q.reward.gold, gems: q.reward.gems, itemSpins: q.reward.itemSpins, mats: q.reward.mats }, tier);
    s.i += 1; s.prog = 0;
    deps.save();
    const nx = STORY[s.i];
    return { toast: `📖 ${q.name}: ${msg}${nx ? ` · дальше: «${nx.name}»` : ' · сюжет пройден!'}` };
  }
  const progOf = (pr, q) => (q.type === 'heroes' ? (pr.heroes || []).length : state(pr, q.per).prog[q.id] || 0);

  // Засчитать действие; n — количество (для survival — номер волны, берётся максимум)
  // Проводник: pr.guide = { on, i, prog, paid — до какого шага награды уже выданы (повтор после включения — без наград) }
  function guideOf(pr) {
    if (!pr.guide) pr.guide = { on: (deps.maxLv ? deps.maxLv(pr) : 1) < 5, i: 0, prog: 0, paid: 0 };
    return pr.guide;
  }
  function guideView(pr) {
    const g = guideOf(pr), s = GUIDE[g.i];
    return { on: !!g.on, step: g.i, total: GUIDE.length, cur: g.on && s ? { id: s.id, icon: s.icon, name: s.name, desc: s.desc, go: s.go, ev: s.ev, n: s.n, prog: g.prog, hl: s.hl || null } : null };
  }
  function guideTrack(uid, pr, ev, n = 1) {
    const g = guideOf(pr), s = GUIDE[g.i];
    if (!g.on || !s || s.ev !== ev) return;
    g.prog = Math.min(s.n, g.prog + n);
    if (g.prog < s.n) { if (deps.emitUid) deps.emitUid(uid, 'guide', guideView(pr)); return; }
    let msg = '';
    if (g.i >= (g.paid || 0)) { msg = deps.reward(pr, { ...GUIDE_STEP }, 1); g.paid = g.i + 1; }
    g.i += 1; g.prog = 0;
    const end = g.i >= GUIDE.length;
    if (end) { if (!g.endPaid) { g.endPaid = 1; msg = deps.reward(pr, { gold: GUIDE_END.gold, gems: freeGems(GUIDE_END.gems) }, 1); } g.on = false; }
    deps.save();
    if (deps.emitUid) deps.emitUid(uid, 'guide', { ...guideView(pr), done: { icon: s.icon, name: s.name, msg, end } });
  }
  function track(uid, type, n = 1, info = {}) {
    const pr = deps.getProfile(uid);
    if (!pr) return;
    if (type !== 'town') guideTrack(uid, pr, type, n);
    if (type === 'town') pr.townMax = Math.max(pr.townMax || 1, n);
    storyTrack(uid, pr, type, type === 'town' ? 0 : n);
    if (type === 'level' || type === 'town') { const q = STORY[storyOf(pr).i]; if (q && q.type === type && storyProg(pr) >= q.goal && !storyOf(pr).told) { storyOf(pr).told = q.id; deps.notifyUid(uid, `📜 Сюжет: «${q.name}» выполнено — заберите награду в «Квестах»`); } }
    const done = [];
    for (const q of Object.values(BY_ID)) {
      if (q.type !== type || (q.tier && q.tier !== info.tier)) continue;
      // 17.12: «Путь новичка» — только в свой день, задания автобоя — только если они видны (иначе «выполнено», а забрать негде)
      if (q.nov !== undefined && q.nov !== novDay(pr)) continue;
      if ((q.reward.af && deps.afUnlim && deps.afUnlim(pr, false)) || (q.reward.afOff && deps.afUnlim && deps.afUnlim(pr, true))) continue;
      const st = state(pr, q.per);
      const before = st.prog[q.id] || 0;
      if (before >= q.goal) continue;
      st.prog[q.id] = type === 'survival' ? Math.max(before, n) : before + n;
      if (st.prog[q.id] >= q.goal) { st.prog[q.id] = q.goal; done.push(q); }
    }
    for (const q of done) deps.notifyUid(uid, `📜 Задание выполнено: «${q.name}» — заберите награду в «Квестах»`);
  }

  function view(pr, tier) {
    const out = {};
    for (const per of PERIODS) {
      const st = state(pr, per);
      out[per] = {
        endsIn: periodEnd(per) - Date.now(),
        list: DEFS[per].map((d) => BY_ID[d[0]])
          .filter((q) => !(q.reward.af && deps.afUnlim && deps.afUnlim(pr, false)) && !(q.reward.afOff && deps.afUnlim && deps.afUnlim(pr, true)))
          .filter((q) => q.type !== 'lot' || (deps.lotOn && deps.lotOn(pr)))
          .filter((q) => (q.nov === undefined ? !q.tier || q.tier === tier || (st.prog[q.id] || 0) > 0 : q.nov === novDay(pr)))
          .map((q) => ({ id: q.id, icon: q.icon, name: q.name, desc: q.desc, goal: q.goal, prog: Math.min(q.goal, progOf(pr, q)), claimed: !!st.claimed[q.id],
            reward: rewardText(q.reward, tier), points: POINTS[per] })),
      };
    }
    return out;
  }
  function rewardText(r, tier) {
    const parts = [];
    if (r.gold) parts.push(`💰 ${qGold(r.gold, tier)}`);
    if (r.gems) parts.push(`💎 ${r.gems}`);
    if (r.itemSpins) parts.push(`🎁 ×${r.itemSpins}`);
    if (r.mats) parts.push(...Object.entries(r.mats).map(([k, n]) => `${{ ore: '⛏️', ess: '✨', core: '💠', chestWander: '🧳', bpBox: '📜' }[k] || '📦'} ×${n}`));
    if (r.passXp) parts.push(`🎟️ +${r.passXp}`);
    if (r.af) parts.push('🤖 +1 ч автобоя');
    if (r.afOff) parts.push('🌙 +1 ч автобоя без вас');
    return parts.join(' · ');
  }

  function claim(pr, id, tier, uid) {
    const q = BY_ID[id];
    if (!q) return { error: 'Нет такого задания' };
    if (q.nov !== undefined && q.nov !== novDay(pr)) return { error: 'Это задание уже недоступно' };
    const st = state(pr, q.per);
    if (st.claimed[id]) return { error: 'Награда уже получена' };
    if (progOf(pr, q) < q.goal) return { error: 'Задание ещё не выполнено' };
    st.claimed[id] = true;
    const r = q.reward;
    const msg = deps.reward(pr, { gold: qGold(r.gold || 0, tier), gems: r.gems, itemSpins: r.itemSpins, mats: r.mats }, tier);
    if (r.passXp) deps.addPassXp(pr, r.passXp);
    if ((r.af || r.afOff) && deps.afBonus) deps.afBonus(pr, !!r.afOff, r.af || r.afOff);
    if (POINTS[q.per]) {
      const m = state(pr, 'monthly');
      const pq = BY_ID.m_points;
      m.prog.m_points = Math.min(pq.goal, (m.prog.m_points || 0) + POINTS[q.per]);
    }
    let lot = ''; if (q.per === 'daily' && uid && deps.onDaily) try { lot = deps.onDaily(pr, uid); } catch (e) { console.error('lottery daily', e); } // 20.12: билеты лотереи
    deps.save();
    return { toast: `Награда: ${[msg, lot, r.passXp && `опыт пропуска +${r.passXp}`, r.af && '🤖 +1 ч автобоя на сегодня', r.afOff && '🌙 +1 ч автобоя без вас на сегодня'].filter(Boolean).join(' · ')}`, gold: pr.gold };
  }

  // Операции окна: quests — список, questClaim — забрать награду
  function handle(p, d) {
    const pr = deps.getProfile(p.uid), tier = p.zoneTier || 1;
    if (d.op === 'questClaim') { const r = claim(pr, String(d.id || ''), tier, p.uid); return { ...r, quests: view(pr, tier), story: storyView(pr, tier) }; }
    if (d.op === 'questGuide') { // проводник: вид, событие из клиента (open:<место>, town), включить/выключить
      const g = guideOf(pr);
      if (d.on !== undefined) { g.on = !!d.on; if (g.on && g.i >= GUIDE.length) { g.i = 0; g.prog = 0; } if (g.on && d.restart) { g.i = 0; g.prog = 0; } deps.save(); }
      if (typeof d.ev === 'string' && /^(open:[a-z]+|town)$/.test(d.ev)) guideTrack(p.uid, pr, d.ev, 1);
      return { guide: guideView(pr) };
    }
    if (d.op === 'storyClaim') { const r = storyClaim(pr, tier); return { ...r, quests: view(pr, tier), story: storyView(pr, tier) }; }
    return { quests: view(pr, tier), story: storyView(pr, tier) };
  }
  // Сколько наград ждёт (для значка на кнопке «Квесты»)
  function ready(pr, tier) {
    let n = 0;
    for (const per of PERIODS) for (const q of view(pr, tier)[per].list) if (q.prog >= q.goal && !q.claimed) n++;
    const sc = STORY[storyOf(pr).i];
    if (sc && storyProg(pr) >= sc.goal) n++;
    return n;
  }

  // Текущий шаг сюжета — для подсказки на экране
  const storyNow = (pr, tier) => storyView(pr, tier).cur;
  // Для карты мира: текущий шаг сюжета — тип, глава (мир) и цель
  const storyRaw = (pr) => { const q = STORY[storyOf(pr).i]; return q ? { id: q.id, ch: q.ch, icon: q.icon, name: q.name, type: q.type, goal: q.goal, prog: storyProg(pr) } : null; };
  return { track, handle, ready, storyNow, storyRaw, DEFS: BY_ID };
};
