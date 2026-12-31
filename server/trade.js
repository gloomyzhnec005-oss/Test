// Торговля за GRAM (server/trade.js)
//
//  • GRAM-баланс игрока (pr.gram): пополнение переводом на кошелёк игры (server/ton.js → onDeposit),
//    траты на Рынке и в Торговом доме. Всё в нано-GRAM (целые числа, 1 GRAM = 1e9).
//      dep  — пополненные GRAM: тратятся в игре, вывести нельзя;
//      earn — деньги с продаж [{ a, at }]: вывести можно, когда наступит at (через HOLD_DAYS после продажи).
//    Тратится сначала dep, затем ещё не созревшие продажи, затем созревшие (дольше остаётся доступное к выводу).
//  • Рынок — полный каталог вещей игры от эпических за GRAM: каждый вид вещи каждого слота, все руны и вещи комплектов
//    любого класса — можно собрать нужный комплект. Вещь создаётся при покупке (доп. свойства — случайные).
//    Цена — от ожидаемой стоимости такой вещи в призыве снаряжения (×1.5: выбор слота и гарантия),
//    чтобы крутить и выбивать оставалось интереснее. Вещи с Рынка — обычные (отборные — только из призыва).
//  • Торговый дом — продажа между игроками за GRAM: эпические+ вещи и руны (в том числе с заточкой и рунами),
//    ценные материалы. Цена не ниже минимума (половина цены Рынка, + за заточку, руны, комплект, отборность)
//    и не выше максимума. Комиссия с продавца 20% (торговые ордена — меньше); деньги — через 3 дня к выводу.
//  • Вывод: заявка → комиссия 10% (ордена — меньше) → выплата вручную администратором (вечером 20:00–24:00 МСК).
//    Условия: герой 30+ уровня, аккаунту 7+ дней, одна заявка за раз.
//  • Журнал всех движений GRAM (gram.json) и сводка для админки.
const { Address } = require('@ton/core');

const NANO = 1e9;
const RAR_OK = ['epic', 'legendary', 'ancient', 'mythic', 'eternal'];
const RAR_SHOP = RAR_OK.filter((r) => r !== 'eternal'); // вечные (резерв) Рынок не продаёт и заявки на них не принимаются
const CFG = {
  fee: 0.20, wFee: 0.10, holdDays: 3,
  wMin: 1, wMaxDay: 50, /* живому игроку хватает с запасом, ферма ботов упирается в потолок */ wLevel: 20, wAgeDays: 7, depMin: 0.5,
  slots: 5, slotsSub: 3, lotDays: 7,
  // Цена на Рынке в ⭐ для мира I: ожидаемая цена вещи этой редкости в призыве снаряжения (15 ⭐ за крутку) × 1.5.
  // В GRAM — по курсу TON_PER_STAR (как остальные покупки)
  // Пересчёт под новые шансы призыва (эпик 30%, легендарка 3%, мифик 0,4%, гарант легендарки — 80 круток):
  // эпик ≈ 49 ⭐, легендарка ≈ 413 ⭐, мифик ≈ 3730 ⭐ → ×1.5 (выбор слота и гарантия)
  starsK: { epic: 90, legendary: 750, ancient: 2300, mythic: 6900, eternal: 20000 }, // древний — между легендаркой и мификом (среднее геометрическое) // ×1,25: свободных вещей стало меньше — Рынок не должен быть дешевле Торгового дома
  tierK: { 1: 1, 2: 1.3, 3: 1.6, 4: 2.4 }, // IV мир: вещь вдвое сильнее III — цена +50% к III (13.12)
  runeK: 0.4,      // руна — 40% цены вещи той же редкости
  minK: 0.5,       // минимум в Торговом доме — половина цены Рынка
  maxK: 1.5,       // максимум — в 1,5 раза дороже Рынка (было ×20: лоты стояли дороже Рынка и не продавались — 0 сделок за 30 дн. на 11.12)
  dupeK: 0.1,      // каждый дубликат +10% к минимуму
  enchK: 0.15,     // каждый уровень заточки в кузнице +15% к минимуму и максимуму
  setK: 2.5, fineK: 1.25, // вещь комплекта — в 2.5 раза дороже обычной той же редкости (сильнее и даёт бонусы комплекта)
  // Материалы, которые можно продавать, и их минимальная цена за штуку в ⭐ (дальше — по курсу)
  matMinStars: { core1: 20, core2: 30, core3: 45, core4: 65, luckStone: 30, skillCrystal: 60, dust: 10, chestWander: 8, bpBox: 15,
    kitSmith: 25, chestSet: 50, chestLegend: 75, elxXp2: 25, elxGold2: 25, elxLuck2: 30, elxHero: 35, elxTitan: 30, moonLeaf: 1, fireBloom: 1, bloodRoot: 1, meat: 1, mushroom: 1, spices: 1, foodStew: 2, foodPie: 2, foodSoup: 2, foodCakes: 2, enchBless: 5, enchWard: 15 },
  bpMinStars: 40, // чертёж старого комплекта: × мир
  // Новая ковка (12.12): чертёж вещи — по редкости (вещь комплекта ×1,5), ресурс данжа — обычный / редкий (× мир: 1 / 1,5 / 2)
  bpiStars: { common: 3, rare: 8, epic: 25, legendary: 200, ancient: 600, mythic: 1800 }, bpiSetK: 1.5, resStars: [2, 8], resTierK: { 1: 1, 2: 1.5, 3: 2, 4: 2.5 },
  // Лимитированный тираж сезона: мифические вещи с номером (#N/of), +10% к статам, только на Рынке и пока не кончились,
  // не больше perUser в одни руки; дальше — только перепродажа в Торговом доме (цена ×k к обычной мифической)
  ltd: { id: 's1', name: 'Первый Рассвет', of: 100, perUser: 3, k: 1.5, rar: 'mythic' },
  // 31.12: второй тираж — легендарный, доступнее: «Зимняя звезда», 200 вещей, по 3 в одни руки
  ltd2: { id: 'w1', name: 'Зимняя звезда', of: 200, perUser: 3, k: 1.5, rar: 'legendary' },
  orders: {
    tord1: { id: 'merchant', name: 'Орден Купца', icon: '🟢', stars: 299, days: 30, fee: 0.025, wFee: 0.01, slots: 5, lotDays: 14, top: false, itemSpins: 1,
      perks: ['Комиссия Торгового дома 17.5% вместо 20%', 'Комиссия вывода 9% вместо 10%', '+5 лотов в Торговом доме', 'Лоты висят 14 дней', 'Знак купца у ваших лотов', 'Выплаты — в первую очередь', '+1 печать снаряжения сразу'] },
    tord2: { id: 'magnate', name: 'Орден Магната', icon: '👑', stars: 699, days: 30, fee: 0.05, wFee: 0.025, slots: 15, lotDays: 30, top: true, itemSpins: 3,
      perks: ['Комиссия Торгового дома 15% вместо 20%', 'Комиссия вывода 7.5% вместо 10%', '+15 лотов в Торговом доме', 'Лоты висят 30 дней', 'Ваши лоты — вверху списка', 'Золотой знак магната у лотов', 'Выплаты — в первую очередь', '+3 печати снаряжения сразу'] },
    // Старшие ордена — только ступени сезонных орденов (отдельно не продаются)
    tord3: { id: 'warden', pass: true, name: 'Орден Хранителя', icon: '🛡️', fee: 0.06, wFee: 0.03, slots: 20, lotDays: 30, top: true },
    tord4: { id: 'archon', pass: true, name: 'Орден Архонта', icon: '⚜️', fee: 0.07, wFee: 0.035, slots: 25, lotDays: 30, top: true },
    tord5: { id: 'dragon', pass: true, name: 'Орден Дракона', icon: '🐉', fee: 0.08, wFee: 0.04, slots: 30, lotDays: 30, top: true },
    tord6: { id: 'eternal', pass: true, name: 'Орден Вечности', icon: '💠', fee: 0.10, wFee: 0.05, slots: 40, lotDays: 30, top: true },
  },
};

module.exports = function createTrade(deps) {
  const { I, store, getProfile, profiles, notifyUid, bagSize, isSub, tierOf, classOf, rate, Econ, log, alertAdmins } = deps;
  const st = store.readJSON('gram.json', null) || {};
  st.lots ??= []; st.seq ??= 1; st.wd ??= []; st.log ??= []; delete st.shopBuys; // витрина больше не дневная
  st.bids ??= []; st.hist ??= {}; // заявки на покупку; история цен (ключ товара → последние сделки)
  // Касса: сколько всего пришло пополнений и сколько отправлено игрокам (для сводки «можно забрать себе»)
  if (!st.cash) st.cash = { in: st.log.filter((e) => e.kind === 'deposit').reduce((x, e) => x + e.a, 0), out: st.wd.filter((w) => w.status === 'paid').reduce((x, w) => x + w.net, 0) };
  for (const l of st.lots) if (l.item) I.cleanItem(l.item); // старые свойства «Золото»/«Опыт» на выставленных вещах
  let saveTm = null;
  const save = () => { clearTimeout(saveTm); saveTm = setTimeout(() => { try { store.writeJSON('gram.json', st); } catch (e) { console.error('gram save', e.message); } }, 300); };
  const now = () => Date.now();
  const mskDay = (t = now()) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
  const gramOf = (stars) => Math.max(0.01, Math.round(stars * rate() * 100) / 100); // ⭐ → GRAM, до сотых
  const toNano = (g) => Math.round(Number(g) * NANO);
  // 31.12: Ярмарка — раз в месяц, в день недели, когда за последние 8 недель меньше всего покупали (МСК).
  // В этот день: комиссия Торгового дома 10% (вместо 20%), Рынок за GRAM −15%, заказы мастерам без комиссии игры
  const FAIR = { fee: 0.10, gmK: 0.85 };
  const mskKey = (t = now()) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
  function fairDate(t = now()) {
    const mk = mskKey(t).slice(0, 7);
    st.fair ??= {};
    const FIXED = { '2027-01': '2027-01-13' }; // первая ярмарка — среда после праздников и баннера новых героев; дальше — сама
    if (FIXED[mk]) return FIXED[mk];
    if (st.fair[mk] === undefined) {
      const sums = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
      try { for (const d of (deps.Econ && deps.Econ.view(56)) || []) { const w = new Date(d.day + 'T12:00:00Z').getUTCDay(); sums[w] += ((d.stars || {}).sum || 0) + ((d.ton || {}).n || 0) * 100; cnt[w]++; } } catch { /* нет данных */ }
      let wd = 3; // нет данных — среда
      if (cnt.some((c) => c)) { let best = Infinity; for (let w = 0; w < 7; w++) if (cnt[w]) { const v = sums[w] / cnt[w]; if (v < best) { best = v; wd = w; } } }
      // первый такой день месяца, начиная с сегодняшнего (в уже начавшемся месяце — ближайший впереди)
      let day = null;
      for (let dd = 1; dd <= 31; dd++) {
        const k = `${mk}-${String(dd).padStart(2, '0')}`, dt = new Date(k + 'T12:00:00Z');
        if (dt.getUTCMonth() + 1 !== +mk.slice(5)) break;
        if (dt.getUTCDay() === wd && k >= mskKey(t)) { day = k; break; }
      }
      st.fair[mk] = day; save();
    }
    return st.fair[mk];
  }
  const isFair = (t = now()) => fairDate(t) === mskKey(t);
  function fairInfo() {
    const today = isFair(), d = fairDate();
    let next = d && d >= mskKey() ? d : null;
    if (!next) { const m = new Date(now() + 3 * 36e5); next = fairDate(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1, 9)); } // 1-е число следующего месяца, 12:00 МСК
    return { today, next, fee: FAIR.fee, gmOff: Math.round((1 - FAIR.gmK) * 100) };
  }
  let fairSaid = '';
  setInterval(() => { // объявление в начале дня ярмарки
    if (!isFair() || fairSaid === mskKey()) return;
    fairSaid = mskKey();
    if (deps.broadcast) deps.broadcast('🎪 Сегодня Ярмарка! Комиссия Торгового дома 10%, Рынок −15%, заказы мастерам без комиссии — до полуночи по Москве');
  }, 60e3).unref();
  const gmK = () => (isFair() ? FAIR.gmK : 1);
  const feeNow = () => (isFair() ? Math.min(FAIR.fee, CFG.fee) : CFG.fee) - (deps.feeCut ? deps.feeCut() || 0 : 0); // ивент «Торговый сезон» — комиссия меньше
  const fmt = (n) => (Math.round(n / NANO * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

  // ---------- Баланс ----------
  function G(pr) {
    pr.gram ??= { dep: 0, earn: [], wallet: '', log: [] };
    pr.gram.earn ??= []; pr.gram.log ??= [];
    return pr.gram;
  }
  // Комиссия вывода: база − скидка ордена − 5% особому партнёру (флаг в админке), не ниже нуля
  const wFeeOf = (pr) => Math.max(0, CFG.wFee - ((order(pr) || {}).wFee || 0) - (((pr.test || {}).partner) ? 0.05 : 0));
  // Торговый дом — свой в каждом городе: лоты и заявки видны и покупаются в городе, где выставлены (старые — Эльдмир)
  const cityOf = (p) => (deps.cityOf ? deps.cityOf(p) : 'town1');
  const lotCity = (x) => x.city || 'town1';
  const byId = (id) => Object.values(CFG.orders).find((x) => x.id === id) || null;
  const order = (pr) => {
    const t = deps.passTier ? deps.passTier(pr) : 0; // сезонный орден 6 — Магнат, 5 — Купец
    const PASS_ORD = { 10: 'eternal', 9: 'dragon', 8: 'archon', 7: 'warden', 6: 'magnate', 5: 'merchant' };
    if (t >= 5) return byId(PASS_ORD[Math.min(10, t)]);
    const o = pr.tOrder; return o && o.until >= now() ? byId(o.id) : null; // купленный раньше отдельно — до конца срока
  };
  // Тест вывода (админка → игрок → «Тест вывода»): без условий уровня/возраста, к выводу — весь баланс, включая
  // пополнения и продажи на удержании. Только для проверки выплат администратором; после теста выключить.
  const wdTest = (pr) => !!(pr.test && pr.test.wdTest);
  function bal(pr) {
    const g = G(pr), t = now();
    let free = 0, hold = 0, next = 0;
    for (const c of g.earn) { if (c.at <= t) free += c.a; else { hold += c.a; next = next ? Math.min(next, c.at) : c.at; } }
    return { dep: g.dep, free, hold, next, total: g.dep + free + hold };
  }
  // Личные итоги игрока за всё время (окно «Моя экономика»): журнал хранит только 60 записей, поэтому копим счётчики
  // dep — пополнено, sale/saleN — получено с продаж (после комиссии), fee — комиссии, spent — потрачено на покупки
  // (за вычетом возвратов), prize — награды GRAM (лига, приглашения, казна владык), adm — от администрации
  function tally(g, kind, a, wdBack) {
    if (!g.tot) { g.tot = { dep: 0, sale: 0, saleN: 0, fee: 0, spent: 0, prize: 0, adm: 0 }; for (const e of [...g.log].reverse()) tally(g, e.kind, e.a, e.kind === 'refund' && /^Заявка №/.test(e.text || '')); }
    const T = g.tot;
    if (kind === 'deposit') T.dep += a;
    else if (kind === 'sale') { T.sale += a; T.saleN++; }
    else if (kind === 'fee') T.fee -= a;
    else if (kind === 'refund') { if (!wdBack) T.spent = Math.max(0, T.spent - a); }
    else if (['prize', 'ref', 'reign', 'sparks', 'castle'].includes(kind)) T.prize += a;
    else if (kind === 'admin') T.adm += a;
    else if (kind !== 'withdraw' && kind !== 'payout' && a < 0) T.spent -= a;
  }
  function note(uid, kind, a, text, wdBack) {
    const pr = getProfile(uid), g = G(pr), e = { t: now(), kind, a, text };
    if (!g.tot) tally(g, 'init', 0); // счётчики из прежнего журнала — до новой записи
    tally(g, kind, a, wdBack);
    g.log.unshift(e); g.log.length = Math.min(g.log.length, 60);
    st.log.unshift({ ...e, uid, name: pr.name || uid }); st.log.length = Math.min(st.log.length, 5000);
    if (Econ && Econ.gram) Econ.gram(kind, a);
  }
  function credit(uid, kind, a, text, held, wdBack) {
    const g = G(getProfile(uid));
    if (held) g.earn.push({ a, at: now() + CFG.holdDays * 864e5 }); else if (kind === 'refund') g.earn.push({ a, at: now() }); else g.dep += a;
    note(uid, kind, a, text, wdBack);
  }
  // Списать: сначала пополненные, затем ещё удерживаемые продажи, затем доступные к выводу
  // Кредит ЗБТ (pr.zbtCredit, в ⭐): вложения тестеров ×1,5 после релиза. Покупки у игры (kind 'shop': Рынок, тираж,
  // внешний вид, почта, взнос осады) сначала оплачиваются им; Торговый дом, заявки, турнир и вывод — только GRAM
  // 30.12: защита от твинков. GRAM с продаж и призов (Искры, бонус новичка, лотерея…) переводить другим игрокам
  // (Торговый дом, заявки, перевод, ставки и взносы) можно, только когда аккаунт сам мог бы их вывести: 20 уровень и 7 дней.
  // До этого другим игрокам — только пополненные GRAM; покупки у игры — без ограничений
  const P2P = ['buy', 'escrow', 'gift', 'tour'];
  const lastNo = new Map(); // uid → почему не хватило (для текста ошибки)
  function p2pOk(pr) { return wdTest(pr) || (maxLevel(pr) >= CFG.wLevel && now() - (pr.created || now()) >= CFG.wAgeDays * 864e5); }
  const noWhy = (uid) => { const t = lastNo.get(uid) || null; lastNo.delete(uid); return t; };
  function spend(uid, a, kind, text) {
    const pr = getProfile(uid), g = G(pr), b = bal(pr);
    lastNo.delete(uid);
    if (P2P.includes(kind) && a > 0 && !p2pOk(pr) && g.dep < a && b.total >= a) {
      lastNo.set(uid, `GRAM с продаж и наград можно тратить на сделки с игроками с ${CFG.wLevel} уровня и через ${CFG.wAgeDays} дней после регистрации — как и вывод. Сейчас для этого доступно ${fmt(g.dep)} GRAM (пополненные)`);
      return false;
    }
    const per = rate() * NANO / (deps.starK || 1); // кредит — в реальных ⭐ (с наценкой), цены в GRAM — от базовой ⭐
    const credit = kind === 'shop' && (pr.zbtCredit || 0) > 0 && per > 0 ? Math.min(a, Math.floor(pr.zbtCredit * per)) : 0;
    if (b.total < a - credit) return false;
    if (credit) pr.zbtCredit = Math.max(0, Math.round((pr.zbtCredit - credit / per) * 100) / 100);
    a -= credit;
    if (!a) { note(uid, kind, 0, `${text} · оплачено кредитом ЗБТ (${fmt(credit)} GRAM)`); return { dep: 0, earn: [], credit }; }
    if (!['admin', 'escrow', 'tour'].includes(kind) && deps.quest) try { deps.quest(uid, 'purchase', 1); } catch { /* задание — не главное */ } // покупка за GRAM — «Покровитель» (заявка — при исполнении)
    let left = a;
    const take = Math.min(g.dep, left); g.dep -= take; left -= take;
    const parts = { dep: take, earn: [] }; // откуда взяты деньги — чтобы вернуть туда же (заявки на покупку)
    const t = now();
    g.earn.sort((x, y) => (x.at <= t) - (y.at <= t) || y.at - x.at); // сначала удерживаемые (новые первыми), потом созревшие
    for (const c of g.earn) { if (!left) break; const k = Math.min(c.a, left); c.a -= k; left -= k; parts.earn.push({ a: k, at: c.at }); }
    g.earn = g.earn.filter((c) => c.a > 0);
    note(uid, kind, -a, credit ? `${text} · ещё ${fmt(credit)} GRAM — кредитом ЗБТ` : text);
    parts.credit = credit;
    return parts;
  }
  // Покупка за GRAM принесла игре доход house (вся цена на Рынке, комиссия в Торговом доме) — для реферальной доли
  // и доли владык (server/index.js). amount — сумма покупки покупателя uid
  function onHouse(uid, amount, house, city) { st.vol = (st.vol || 0) + amount; st.house = (st.house || 0) + house; if (city) { st.cityVol ??= {}; st.cityVol[city] = (st.cityVol[city] || 0) + amount; } if (deps.onHouse) try { deps.onHouse(uid, amount, house, city); } catch (e) { console.error('onHouse', e); } }
  // Вернуть замороженное (заявка снята/истекла): пополненные — в пополненные, деньги с продаж — с прежним сроком.
  // Так через заявку нельзя превратить невыводимые пополнения в выводимые
  function refundParts(uid, parts, text) {
    const g = G(getProfile(uid)), sum = parts.dep + parts.earn.reduce((x, c) => x + c.a, 0);
    if (!sum) return;
    g.dep += parts.dep; for (const c of parts.earn) if (c.a > 0) g.earn.push({ a: c.a, at: c.at });
    note(uid, 'refund', sum, text);
  }
  // Взять из замороженного a (исполнение заявки): сначала пополненные, остаток заявки — более «выводимый»
  function takeParts(parts, a) {
    const k = Math.min(parts.dep, a); parts.dep -= k; let left = a - k;
    for (const c of parts.earn) { if (!left) break; const m = Math.min(c.a, left); c.a -= m; left -= m; }
    parts.earn = parts.earn.filter((c) => c.a > 0);
    return left === 0;
  }
  // Склеить созревшие кусочки (чтобы список не рос)
  function compact(pr) { const g = G(pr), t = now(), ripe = g.earn.filter((c) => c.at <= t).reduce((s, c) => s + c.a, 0); g.earn = g.earn.filter((c) => c.at > t); if (ripe) g.earn.push({ a: ripe, at: 0 }); }

  // ---------- Цены ----------
  const isWear = (cat) => I.WEAR_CATS.includes(cat);
  const shopStars = (cat, rar, tier) => (CFG.starsK[rar] || 0) * (CFG.tierK[tier] || 1) * (cat === 'rune' ? CFG.runeK : 1);
  const LTD_ALL = () => [CFG.ltd, CFG.ltd2];
  const ltdOf = (id) => LTD_ALL().find((x) => x.id === id) || CFG.ltd;
  const shopPrice = (cat, rar, tier, set = false) => toNano(gramOf(shopStars(cat, rar, tier) * (set ? CFG.setK : 1)));
  function itemBounds(it) {
    const set = !!it.setForce || !!(I.TEMPLATES[it.cat] && I.TEMPLATES[it.cat][it.tpl] && I.TEMPLATES[it.cat][it.tpl].setCls);
    const k = (1 + CFG.dupeK * (it.dupes || 0)) * (it.fine ? CFG.fineK : 1) * (1 + CFG.enchK * (it.ench || 0)) * (it.ltd ? CFG.ltd.k : 1); // заточка и тираж дорожают вещь
    const base = shopPrice(it.cat, it.rar, it.tier, set) * k;
    const runes = (it.runes || []).reduce((s, r) => s + shopPrice('rune', r.rar, r.tier), 0);
    return { market: Math.round(base + runes), min: Math.ceil((base + runes) * CFG.minK / 1e7) * 1e7, max: Math.floor((base + runes) * CFG.maxK / 1e7) * 1e7 };
  }
  function matMinStars(id) { if (typeof id !== 'string' || !Object.hasOwn(I.MATS, id)) return 0; const m = I.MATS[id]; if (id.startsWith('bp_')) return CFG.bpMinStars * ((m && m.tier) || 1);
    if (m.kind === 'bp') return Math.round((CFG.bpiStars[m.rar] || 0) * (m.set ? CFG.bpiSetK : 1));
    if (m.kind === 'res') return Math.round(CFG.resStars[m.rareRes ? 1 : 0] * (CFG.resTierK[m.tier] || 1));
    if (m.alch) return m.kind === 'potion' ? [0, 1, 1, 2, 2][m.alch] : [0, 2, 3, 4, 5][m.alch]; // зелья и эликсиры Алхимика
    return CFG.matMinStars[id] || 0; }
  function matBounds(id, n) { const s = matMinStars(id) * n, min = toNano(gramOf(s)); return { min, max: min / CFG.minK * CFG.maxK }; }
  function tradable(it) {
    if (!it) return 'Предмет не найден';
    if (!(isWear(it.cat) || it.cat === 'rune')) return 'В Торговом доме продаются вещи, руны и ценные материалы';
    if (!RAR_OK.includes(it.rar)) return 'Продавать можно вещи и руны от эпических';
    if (it.bound) return 'Вещь привязана к владельцу — её нельзя продать или передать';
    if (I.boundRune(it)) return 'В оружии личная руна — извлеките её, чтобы продать оружие';
    if (I.inSack(null, it)) return I.SACK_MSG;
    return '';
  }

  // Товар Рынка существует (слот, шаблон, редкость, мир)
  const gmOk = (cat, tpl, rar, tier) => { const set = /^(set|grp)_/.test(tpl || ''); return !!(I.TEMPLATES[cat] && I.TEMPLATES[cat][tpl] && RAR_SHOP.includes(rar) && (cat === 'rune' || isWear(cat)) && (!set || (/^grp_/.test(tpl) && I.grpSlots(tier).includes(cat)))); };
  // Рынок за ⭐ (счёт Telegram, server/index.js): key «слот.шаблон.редкость.мир». Цена — базовые ⭐ той же вещи за GRAM
  const GM_STARS_MAX = 10000; // больше одного счёта Telegram не выставить — такие вещи только за GRAM
  function gmStarsOffer(key) {
    const [cat, tpl, rar, t] = String(key || '').split('.'), tier = Number(t);
    if (!(tier >= 1 && tier <= 4) || !gmOk(cat, tpl, rar, tier)) return { error: 'Товар не найден' };
    const set = /^(set|grp)_/.test(tpl);
    const it = I.createItem(cat, rar, tier, tpl);
    return { base: shopStars(cat, rar, tier) * (set ? CFG.setK : 1), name: I.itemView(it).name, cat, tpl, rar, tier };
  }
  function gmMake(key) {
    const o = gmStarsOffer(key);
    if (o.error) return null;
    const it = I.createItem(o.cat, o.rar, o.tier, o.tpl);
    it.paid = 1; // куплено за деньги — при пересмотре редкостей не трогаем
    return it;
  }
  // ---------- Рынок (вещи игры за GRAM): полный каталог ----------
  // cat — слот, 'rune' или 'set'; cls — класс (для чьих героев вещи), tier — мир героя
  const tplOk = (cat, tpl, cls) => { const t = I.TEMPLATES[cat] && I.TEMPLATES[cat][tpl]; return !!t && !t.setCls && I.plainTpls(cat).includes(tpl) && (!cls || I.canWear({ cat, tpl }, I.CLASSES[cls].heroes[0])); };
  function catalog(cat, cls, tier) {
    const out = [];
    const add = (c, tpl, set) => { for (const rar of RAR_SHOP) out.push({ key: `${c}:${tpl}:${rar}`, cat: c, tpl, rar, set, price: shopPrice(c, rar, tier, set) }); };
    if (cat === 'set') { for (const slot of I.grpSlots(tier)) add(slot, `grp_${I.groupOf(cls)}`, true); }
    else if (cat === 'rune') { for (const tpl of Object.keys(I.TEMPLATES.rune)) add('rune', tpl, false); }
    else if (isWear(cat)) { for (const tpl of Object.keys(I.TEMPLATES[cat])) if (tplOk(cat, tpl, cls)) add(cat, tpl, false); }
    return out;
  }
  // Образец для витрины: только основные свойства (доп. свойства появятся при покупке)
  const sample = (o, tier) => ({ ...I.itemView({ id: `s:${o.key}`, cat: o.cat, tpl: o.tpl, rar: o.rar, tier, attrs: [], dupes: 0, runes: [] }), attrsN: I.ITEM_RARITIES[o.rar].attrs });

  // ---------- Торговый дом ----------
  const slotsOf = (pr) => CFG.slots + (isSub(pr) ? CFG.slotsSub : 0) + ((order(pr) || {}).slots || 0);
  const lotView = (l, uid) => ({ id: l.id, price: l.price, seller: l.sellerName, mine: l.seller === uid, badge: l.badge || null, until: l.until,
    item: l.mat ? { ...I.matView(l.mat, l.n), name: `${I.MATS[l.mat].name} ×${l.n}` } : I.itemView(l.item) });
  function giveBack(l) {
    const pr = getProfile(l.seller);
    if (l.mat) I.addMat(pr, l.mat, l.n); else { l.item.loc = 'bag'; I.addItem(pr, l.item, bagSize(pr), false); }
  }
  // ---------- Ключ товара и история цен ----------
  const isSetItem = (it) => !!(I.TEMPLATES[it.cat] && I.TEMPLATES[it.cat][it.tpl] && I.TEMPLATES[it.cat][it.tpl].setCls);
  const itemKey = (it) => `i:${it.cat}:${it.rar}:${it.tier || 1}:${isSetItem(it) ? 1 : 0}`;
  const matKey = (id) => `m:${id}`;
  // Сделка — в публичную ленту (без имён: товар и цена)
  // Сделки (500 последних): кто кому продал — для поиска твинков (с 09.12; старые записи — без продавца и покупателя)
  function dealAdd(name, price, seller, buyer, key, unit) {
    const h = key ? histView(key) : null; // средняя цена за 7 дней до этой сделки — чтобы увидеть «перекачку» по завышенной или копеечной цене
    (st.deals ??= []).push([now(), name, price, seller || null, buyer || null, h && h.avg7 && unit ? Math.round(unit / h.avg7 * 100) / 100 : null]);
    if (st.deals.length > 500) st.deals.splice(0, st.deals.length - 500);
  }
  // Публично — только тираж (общий оборот игры игрокам не показываем)
  function publicStats() {
    return { ltd: { name: CFG.ltd.name, left: CFG.ltd.of - ((st.ltd || {})[CFG.ltd.id] || 0), of: CFG.ltd.of } };
  }
  function histAdd(key, unit) {
    const h = (st.hist[key] ??= []);
    h.push([now(), unit]); if (h.length > 40) h.splice(0, h.length - 40);
  }
  function histView(key) {
    const h = st.hist[key] || [], wk = h.filter(([t]) => now() - t < 7 * 864e5).map(([, v]) => v);
    if (!h.length) return null;
    return { last: h[h.length - 1][1], avg7: wk.length ? Math.round(wk.reduce((a, b) => a + b, 0) / wk.length) : null, n7: wk.length, min7: wk.length ? Math.min(...wk) : null, max7: wk.length ? Math.max(...wk) : null };
  }
  const bidName = (b) => (b.mat ? I.MATS[b.mat].name : `${I.SLOT_NAMES ? (I.SLOT_NAMES[b.cat] || b.cat) : b.cat} · ${I.ITEM_RARITIES[b.rar].name} · мир ${b.tier}${b.set ? ' · комплект' : ''}`);
  const bidView = (b, uid) => ({ id: b.id, mine: b.buyer === uid, buyer: b.buyerName, mat: b.mat || null, cat: b.cat || null, rar: b.rar || null, tier: b.tier || null, set: !!b.set,
    n: b.n, price: b.price, until: b.until, name: bidName(b), item: b.mat ? I.matView(b.mat, b.n) : null, hist: histView(b.mat ? matKey(b.mat) : `i:${b.cat}:${b.rar}:${b.tier}:${b.set ? 1 : 0}`) });
  // Подходит ли вещь под заявку: тот же слот, редкость, мир, комплект/нет
  const fits = (b, it) => !b.mat && it && it.cat === b.cat && it.rar === b.rar && (it.tier || 1) === b.tier && isSetItem(it) === !!b.set;
  // Границы цены заявки на вещь — как у лота такой же вещи без заточки и рун
  const bidBounds = (b) => (b.mat ? matBounds(b.mat, 1) : itemBounds({ cat: b.cat, tpl: b.set ? `set_x` : '', rar: b.rar, tier: b.tier, dupes: 0, runes: [], setForce: !!b.set }));
  function sweepBids() {
    const t = now(), old = st.bids.filter((b) => b.until <= t);
    if (!old.length) return;
    st.bids = st.bids.filter((b) => b.until > t);
    for (const b of old) { refundParts(b.buyer, b.parts, `Заявка истекла: ${bidName(b)} — GRAM возвращены`); notifyUid(b.buyer, `Торговый дом: срок заявки «${bidName(b)}» истёк — GRAM вернулись на баланс`); }
    save();
  }
  setInterval(sweepBids, 60e3).unref();
  // Просроченные лоты возвращаются продавцам
  function sweep() {
    const t = now(), old = st.lots.filter((l) => l.until <= t);
    if (!old.length) return;
    st.lots = st.lots.filter((l) => l.until > t);
    for (const l of old) { giveBack(l); notifyUid(l.seller, `Торговый дом: срок лота «${l.mat ? I.MATS[l.mat].name : I.itemView(l.item).name}» истёк — предмет вернулся в сумку`); }
    save();
  }
  setInterval(sweep, 60e3).unref();

  // Уровень для вывода: после обнуления игры (вайпа) засчитывается и уровень, достигнутый до него (pr.wdLevel)
  const maxLevel = (pr) => Math.max(pr.wdLevel || 0, ...Object.values(pr.chars || {}).map((c) => c.level || 0));
  const isEquipped = (pr, id) => Object.values(pr.equip || {}).includes(id);

  // Разобрать заявку из запроса: материал (из списка продаваемых) или вещь (слот, редкость от эпической, мир, комплект)
  function parseBid(d) {
    if (d.mat) { if (!matMinStars(d.mat) || !I.MATS[d.mat] || d.mat.startsWith('bp_')) return { error: 'Этот материал в Торговом доме не продаётся' }; return { mat: d.mat }; } // заявки — и на чертежи, и на ресурсы данжей
    const cat = String(d.cat || ''), rar = String(d.rar || ''), tier = Math.floor(Number(d.tier) || 0), set = !!d.set;
    if (!(isWear(cat) || cat === 'rune') || !RAR_SHOP.includes(rar) || !(tier >= 1 && tier <= 4)) return { error: 'Выберите слот, редкость (от эпической) и мир' };
    if (set && !I.grpSlots(tier).includes(cat)) return { error: 'Комплектных вещей такого слота нет' };
    return { cat, rar, tier, set };
  }
  // ---------- Действия игрока (Bag.act с op 'gram…' / 'gm…' / 'th…') ----------
  const OPS = {
    gramInfo(p, d, pr) {
      compact(pr);
      const b = bal(pr), o = order(pr), g = G(pr), mine = st.wd.filter((w) => w.uid === p.uid).slice(0, 10), tw = wdTest(pr);
      return { gram: {
        dep: b.dep, free: tw ? b.total : b.free, wdTest: tw, hold: b.hold, next: b.next, total: b.total, wallet: g.wallet || '', log: g.log.slice(0, 30),
        fee: feeNow() - ((o && o.fee) || 0), wFee: wFeeOf(pr), holdDays: CFG.holdDays, wMin: toNano(CFG.wMin), depMin: CFG.depMin,
        nb: pr.nbGramA && !pr.nbGramW ? pr.nbGramA : 0, // бонус новичка ещё не закреплён за кошельком
        wLevel: CFG.wLevel, wAgeDays: CFG.wAgeDays, level: tw ? Math.max(CFG.wLevel, maxLevel(pr)) : maxLevel(pr), ageDays: tw ? Math.max(CFG.wAgeDays, Math.floor((now() - (pr.created || now())) / 864e5)) : Math.floor((now() - (pr.created || now())) / 864e5),
        order: o ? { ...o, until: deps.passEnds ? (deps.passTier(pr) >= 5 ? deps.passEnds() : pr.tOrder.until) : 0 } : null, wd: mine,
        orders: deps.passOrders ? deps.passOrders(pr).map((x) => ({ ...x, gram: gramOf(x.cost / (deps.starK || 1)) })) : [], // GRAM — от базовой цены (без наценки на ⭐)
        zbtCredit: pr.zbtCredit || 0, zbtCreditGram: toNano(gramOf((pr.zbtCredit || 0) / (deps.starK || 1))),
      } };
    },
    // Поиск получателя подарка или перевода: по нику (от 2 букв) или ID вида tg123…
    findPlayer(p, d) {
      const q = String(d.q || '').trim().toLowerCase().slice(0, 32);
      if (q.length < 2) return { error: 'Введите хотя бы 2 буквы ника' };
      const out = [];
      for (const [uid, x] of Object.entries(profiles())) {
        if (!/^tg\d+$/.test(uid) || uid === p.uid || !x.name) continue;
        const n = x.name.toLowerCase();
        if (uid === q || n === q || n.includes(q)) out.push({ uid, name: x.name, lvl: maxLevel(x), exact: n === q || uid === q });
        if (out.length >= 40) break;
      }
      out.sort((a, b) => b.exact - a.exact || b.lvl - a.lvl);
      return { players: out.slice(0, 8).map(({ uid, name, lvl }) => ({ uid, name, lvl })) };
    },
    // Перевод GRAM другому игроку: комиссия 10% (доход игры). Получатель может тратить их в игре, но не выводить
    // (иначе через второй аккаунт пополнения превращались бы в выводимые деньги и обходились условия вывода)
    gramSend(p, d, pr) {
      const to = String(d.to || ''), a = toNano(Number(d.amount) || 0);
      if (!/^tg\d+$/.test(p.uid)) return { error: 'Переводы доступны в игре через Telegram' };
      if (!/^tg\d+$/.test(to) || to === p.uid) return { error: 'Выберите другого игрока' };
      const tp = profiles()[to]; // не getProfile: тот создал бы пустой профиль для несуществующего ID
      if (!tp || !tp.created) return { error: 'Получатель не найден' };
      if (a < toNano(0.5) || a > toNano(500)) return { error: 'Перевод — от 0,5 до 500 GRAM' };
      const day = mskDay(); if (!pr.gsend || pr.gsend.day !== day) pr.gsend = { day, a: 0 };
      if (pr.gsend.a + a > toNano(1000)) return { error: 'Лимит переводов — 1000 GRAM в день' };
      const fee = Math.round(a * 0.1), net = a - fee, name = tp.name || 'игрок';
      if (d.quote) return { quote: { amount: a, fee, net, name } };
      if (!spend(p.uid, a, 'gift', `Перевод ${name}: ${fmt(a)} GRAM (комиссия ${fmt(fee)})`)) return { error: noWhy(p.uid) || `Нужно ${fmt(a)} GRAM — пополните баланс`, needGram: true };
      credit(to, 'gift', net, `Перевод от ${p.name}: ${fmt(net)} GRAM (тратить в игре, вывод недоступен)`);
      pr.gsend.a += a;
      st.house = (st.house || 0) + fee;
      save();
      notifyUid(to, `💎 ${p.name} перевёл вам ${fmt(net)} GRAM — можно тратить в игре`);
      return { toast: `Отправлено ${fmt(net)} GRAM → ${name} (комиссия ${fmt(fee)})` };
    },
    // Моя экономика: только свои деньги игрока — общий оборот игры не показываем
    gramMine(p, d, pr) {
      compact(pr);
      const b = bal(pr), g = G(pr); if (!g.tot) tally(g, 'init', 0);
      const mine = st.wd.filter((w) => w.uid === p.uid), paid = mine.filter((w) => w.status === 'paid'), wait = mine.filter((w) => w.status === 'wait');
      const sum = (a) => a.reduce((x, w) => x + w.net, 0);
      return { mine: { bal: b, tot: g.tot, wd: { paid: sum(paid), paidN: paid.length, wait: sum(wait), waitN: wait.length }, log: g.log.slice(0, 15),
        ltd: { name: CFG.ltd.name, left: CFG.ltd.of - ((st.ltd || {})[CFG.ltd.id] || 0), of: CFG.ltd.of } } };
    },
    // Рынок
    gmShop(p, d, pr) {
      const tier = tierOf(p), own = classOf(p.heroId);
      const cls = I.CLASSES[d.cls] ? d.cls : own;
      const cat = d.cat === 'set' || d.cat === 'rune' || isWear(d.cat) ? d.cat : 'weapon';
      const list = catalog(cat, cls, tier);
      return { offers: list.map((o) => { const st = Math.round(shopStars(o.cat, o.rar, tier) * (o.set ? CFG.setK : 1) * (deps.starK || 1)); return { key: o.key, price: Math.round(o.price * gmK()), stars: st <= GM_STARS_MAX ? st : 0, set: o.set, item: sample(o, tier) }; }), bal: bal(pr), tier, cat, cls, own,
        classes: I.CLASS_ORDER.map((c) => ({ id: c, name: I.CLASSES[c].name, icon: I.CLASSES[c].icon })),
        groups: I.GROUP_ORDER.map((g) => { const G = I.SET_GROUPS[g]; return { id: g, name: G.name, cls: G.classes[0], classes: G.classes.map((c) => I.CLASSES[c].name), on: G.classes.includes(cls), own: G.classes.includes(own) }; }), // комплекты — по группам классов
        set: cat === 'set' ? (() => { const S = I.SETS[`${I.groupOf(cls)}${tier}`]; return S ? { name: S.name, bonus: S.bonus } : null; })() : null };
    },
    gmBuy(p, d, pr) {
      const tier = tierOf(p), [cat, tpl, rar] = String(d.key || '').split(':');
      const set = /^(set|grp)_/.test(tpl || '');
      if (!gmOk(cat, tpl, rar, tier)) return { error: 'Товар не найден' };
      if (pr.items.filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место' };
      const price = Math.round(shopPrice(cat, rar, tier, set) * gmK());
      const it = I.createItem(cat, rar, tier, tpl);
      it.paid = 1; // куплено за GRAM — при пересмотре редкостей не трогаем
      const name = I.itemView(it).name;
      const paid = spend(p.uid, price, 'shop', `Рынок: ${name}`);
      if (!paid) return { error: `Нужно ${fmt(price)} GRAM — пополните баланс`, needGram: true };
      I.addItem(pr, it, bagSize(pr), false);
      onHouse(p.uid, price, price - (paid.credit || 0)); // вся цена — доход игры (часть, оплаченная кредитом ЗБТ, — не доход)
      save();
      return { toast: `Куплено: ${name} за ${fmt(price)} GRAM`, refresh: true };
    },
    // Лимитированный тираж
    gmLtd(p, d, pr) {
      const L = ltdOf(d.id), sold = (st.ltd ??= {})[L.id] || 0, tier = tierOf(p), mine = ((pr.ltdBuys || {})[L.id]) || 0;
      return { ltd: { id: L.id, rar: L.rar, name: L.name, of: L.of, left: L.of - sold, perUser: L.perUser, mine, tier,
        series: LTD_ALL().map((x) => ({ id: x.id, name: x.name, rar: x.rar, left: x.of - ((st.ltd || {})[x.id] || 0), of: x.of })),
        offers: I.WEAR_CATS.filter((c) => c !== 'bag').map((c) => ({ cat: c, price: Math.round(shopPrice(c, L.rar, tier) * L.k * gmK()), item: { ...sample({ cat: c, tpl: I.plainTpls(c)[0], rar: L.rar }, tier), name: `${I.CATEGORIES[c]} «${L.name}»` } })) } };
    },
    gmLtdBuy(p, d, pr) {
      const L = ltdOf(d.id), cat = String(d.cat || '');
      if (!I.WEAR_CATS.includes(cat) || cat === 'bag') return { error: 'Выберите слот' };
      const sold = (st.ltd ??= {})[L.id] || 0;
      if (sold >= L.of) return { error: `Тираж «${L.name}» распродан — ищите в Торговом доме` };
      pr.ltdBuys ??= {};
      if ((pr.ltdBuys[L.id] || 0) >= L.perUser) return { error: `Не больше ${L.perUser} вещей тиража в одни руки` };
      if (pr.items.filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место' };
      const tier = tierOf(p), price = Math.round(shopPrice(cat, L.rar, tier) * L.k * gmK());
      const tpls = I.plainTpls(cat), cls = classOf(p.heroId);
      const fit = tpls.filter((k) => I.canWear({ cat, tpl: k }, p.heroId));
      const it = I.createItem(cat, L.rar, tier, (fit.length ? fit : tpls)[Math.floor(Math.random() * (fit.length || tpls.length))], cls);
      it.ltd = { id: L.id, name: L.name, n: sold + 1, of: L.of };
      const name = I.itemView(it).name;
      const paid = spend(p.uid, price, 'shop', `Рынок: ${name}`);
      if (!paid) return { error: `Нужно ${fmt(price)} GRAM — пополните баланс`, needGram: true };
      st.ltd[L.id] = sold + 1; pr.ltdBuys[L.id] = (pr.ltdBuys[L.id] || 0) + 1;
      I.addItem(pr, it, bagSize(pr), false);
      onHouse(p.uid, price, price - (paid.credit || 0));
      save();
      if (deps.broadcast && (sold + 1) % 10 === 0) deps.broadcast(`⭐ Тираж «${L.name}»: продано ${sold + 1} из ${L.of}`);
      return { toast: `Куплено: ${name}`, refresh: true };
    },
    // Торговый дом
    th(p, d, pr) {
      sweep();
      sweepBids();
      const city = cityOf(p), here = (x, who) => lotCity(x) === city || who === p.uid; // свои — видны из любого города (снять)
      const lots = st.lots.filter((l) => here(l, l.seller)).map((l) => ({ ...lotView(l, p.uid), away: lotCity(l) !== city ? (deps.cityName ? deps.cityName(lotCity(l)) : lotCity(l)) : null, hist: histView(l.mat ? matKey(l.mat) : itemKey(l.item)) })).sort((a, b) => !!(byId(b.badge) || {}).top - !!(byId(a.badge) || {}).top || b.id - a.id);
      const bids = st.bids.filter((b) => here(b, b.buyer)).map((b) => bidView(b, p.uid)).sort((a, b) => b.price - a.price);
      // Сколько комиссии заплачено за 30 дней — и сколько сэкономили бы торговые ордена
      const fees30 = -G(pr).log.filter((e) => e.kind === 'fee' && now() - e.t < 30 * 864e5).reduce((x, e) => x + e.a, 0), o = order(pr);
      const oSave = o ? null : { fees: fees30, merchant: Math.round(fees30 * byId('merchant').fee / CFG.fee), magnate: Math.round(fees30 * byId('magnate').fee / CFG.fee) };
      return { fair: fairInfo(), city: deps.cityName ? deps.cityName(city) : city, lots, bids, bal: bal(pr), slots: slotsOf(pr), fee: feeNow() - ((order(pr) || {}).fee || 0), bidDays: CFG.lotDays, orderSave: oSave,
        mats: [...Object.keys(CFG.matMinStars), ...Object.keys(I.MATS).filter((m) => I.MATS[m].kind === 'res')].filter((m) => I.MATS[m]).map((m) => ({ id: m, name: I.MATS[m].name + (I.MATS[m].kind === 'res' ? ` (${['', 'I', 'II', 'III', 'IV'][I.MATS[m].tier]})` : ''), icon: I.MATS[m].icon })),
        slotsList: I.WEAR_CATS.concat('rune').map((c) => ({ id: c, name: (I.SLOT_NAMES && I.SLOT_NAMES[c]) || c })) };
    },
    thQuote(p, d, pr) {
      // 31.12: подсказка продавцу — почём такое покупали за 7 дней и сколько таких уже выставлено (цена за штуку у материалов)
      const tip = (key, unitOf) => { const same = st.lots.filter((l) => (l.mat ? matKey(l.mat) : itemKey(l.item)) === key);
        return { hist: histView(key), onSale: same.length, cheapest: same.length ? Math.min(...same.map(unitOf)) : null }; };
      if (d.mat) { const n = Math.max(1, Math.floor(Number(d.n) || 1)); if (!matMinStars(d.mat)) return { error: 'Этот материал в Торговом доме не продаётся' };
        return { ...matBounds(d.mat, n), n, tip: tip(matKey(d.mat), (l) => Math.round(l.price / l.n)) }; }
      const it = I.findItem(pr, d.id), no = tradable(it);
      if (no) return { error: no };
      return { ...itemBounds(it), tip: tip(itemKey(it), (l) => l.price) };
    },
    thSell(p, d, pr) {
      if (st.lots.filter((l) => l.seller === p.uid).length >= slotsOf(pr)) return { error: 'Все места для лотов заняты' };
      const price = toNano(d.price);
      if (!(price > 0)) return { error: 'Укажите цену в GRAM' };
      let lot;
      if (d.mat) {
        const n = Math.floor(Number(d.n) || 0);
        if (!(n > 0) || !matMinStars(d.mat)) return { error: 'Этот материал в Торговом доме не продаётся' };
        if (I.sackMat(pr, d.mat)) return { error: I.SACK_MSG };
        const b = matBounds(d.mat, n);
        if (price < b.min) return { error: `Цена не ниже ${fmt(b.min)} GRAM` };
        if (price > b.max) return { error: `Цена не выше ${fmt(b.max)} GRAM` };
        if (!I.takeMats(pr, { [d.mat]: n })) return { error: 'Не хватает материалов' };
        lot = { mat: d.mat, n };
      } else {
        const it = I.findItem(pr, d.id), no = tradable(it);
        if (no) return { error: no };
        if (isEquipped(pr, it.id)) return { error: 'Сначала снимите предмет' };
        const b = itemBounds(it);
        if (price < b.min) return { error: `Цена не ниже ${fmt(b.min)} GRAM` };
        if (price > b.max) return { error: `Цена не выше ${fmt(b.max)} GRAM` };
        pr.items = pr.items.filter((i) => i !== it);
        delete it.loc;
        lot = { item: it };
      }
      const o = order(pr);
      st.lots.push({ id: st.seq++, city: cityOf(p), seller: p.uid, sellerName: p.name, ...lot, price, at: now(), until: now() + ((o && o.lotDays) || CFG.lotDays) * 864e5, badge: o ? o.id : null });
      save();
      return { toast: 'Лот выставлен в Торговый дом', refresh: true };
    },
    thBuy(p, d, pr) {
      const l = st.lots.find((x) => x.id === d.id);
      if (!l) return { error: 'Лот уже продан' };
      if (l.seller === p.uid) return { error: 'Это ваш лот' };
      if (lotCity(l) !== cityOf(p)) return { error: 'Этот лот — в Торговом доме другого города' };
      if (!l.mat && pr.items.filter((i) => i.loc !== 'wh').length >= bagSize(pr)) return { error: 'Сумка полна — освободите место' };
      const name = l.mat ? `${I.MATS[l.mat].name} ×${l.n}` : I.itemView(l.item).name;
      if (!spend(p.uid, l.price, 'buy', `Торговый дом: ${name} у ${l.sellerName}`)) return { error: noWhy(p.uid) || `Нужно ${fmt(l.price)} GRAM — пополните баланс`, needGram: true };
      st.lots = st.lots.filter((x) => x !== l);
      dealAdd(l.mat ? `${I.MATS[l.mat].name} ×${l.n}` : I.itemView(l.item).name, l.price, l.seller, p.uid, l.mat ? matKey(l.mat) : itemKey(l.item), l.mat ? Math.round(l.price / l.n) : l.price);
      histAdd(l.mat ? matKey(l.mat) : itemKey(l.item), l.mat ? Math.round(l.price / l.n) : l.price);
      const spr = getProfile(l.seller), o = order(spr), fee = Math.round(l.price * (feeNow() - ((o && o.fee) || 0))), income = l.price - fee;
      credit(l.seller, 'sale', income, `Продано: ${name} за ${fmt(l.price)} GRAM (комиссия ${fmt(fee)})`, true);
      if (deps.quest) try { deps.quest(l.seller, 'sale', income / NANO); } catch { /* ивент — не главное */ }
      if (deps.quest) try { deps.quest(p.uid, 'trade', 1); deps.quest(l.seller, 'trade', 1); } catch { /* задание — не главное */ } // «Честная сделка» — обоим
      note(l.seller, 'fee', -fee, `Комиссия Торгового дома: ${name}`);
      onHouse(p.uid, l.price, fee, lotCity(l)); // доход игры — комиссия; город — для казны его замка
      if (l.mat) I.addMat(pr, l.mat, l.n); else { l.item.loc = 'bag'; l.item.paid = 1; I.addItem(pr, l.item, bagSize(pr), false); }
      notifyUid(l.seller, `Торговый дом: продано «${name}» за ${fmt(l.price)} GRAM — вам ${fmt(income)} GRAM, к выводу через ${CFG.holdDays} дня`);
      save();
      return { toast: `Куплено: ${name}`, refresh: true };
    },
    // ---------- Заявки на покупку: деньги замораживаются сразу, продавец отдаёт товар и сразу получает оплату ----------
    thBidQuote(p, d) {
      const b = parseBid(d); if (b.error) return b;
      return bidBounds(b);
    },
    thBid(p, d, pr) {
      sweepBids();
      if (st.bids.filter((x) => x.buyer === p.uid).length >= slotsOf(pr)) return { error: 'Все места для заявок заняты (столько же, сколько для лотов)' };
      const b = parseBid(d); if (b.error) return b;
      const n = b.mat ? Math.floor(Number(d.n) || 0) : 1;
      if (!(n >= 1 && n <= 999)) return { error: 'Количество — от 1 до 999' };
      const price = toNano(d.price), bd = bidBounds(b);
      if (!(price > 0)) return { error: 'Укажите цену в GRAM' };
      if (price < bd.min) return { error: `Цена за штуку не ниже ${fmt(bd.min)} GRAM` };
      if (price > bd.max) return { error: `Цена за штуку не выше ${fmt(bd.max)} GRAM` };
      const total = price * n;
      const parts = spend(p.uid, total, 'escrow', `Заявка на покупку: ${bidName(b)}${b.mat ? ' ×' + n : ''} — GRAM заморожены`);
      if (!parts) return { error: noWhy(p.uid) || `Нужно ${fmt(total)} GRAM — пополните баланс`, needGram: true };
      const o = order(pr);
      st.bids.push({ id: st.seq++, city: cityOf(p), buyer: p.uid, buyerName: p.name, ...b, n, price, parts, at: now(), until: now() + ((o && o.lotDays) || CFG.lotDays) * 864e5 });
      save();
      return { toast: `Заявка создана: заморожено ${fmt(total)} GRAM`, refresh: true };
    },
    thBidCancel(p, d) {
      const b = st.bids.find((x) => x.id === d.id && x.buyer === p.uid);
      if (!b) return { error: 'Заявка не найдена' };
      st.bids = st.bids.filter((x) => x !== b);
      refundParts(p.uid, b.parts, `Заявка снята: ${bidName(b)} — GRAM возвращены`);
      save();
      return { toast: 'Заявка снята — GRAM вернулись на баланс', refresh: true };
    },
    // Продать по заявке: материалы (сколько есть, но не больше заявки) или подходящую вещь
    thFill(p, d, pr) {
      sweepBids();
      const b = st.bids.find((x) => x.id === d.id);
      if (!b) return { error: 'Заявка уже исполнена или снята' };
      if (b.buyer === p.uid) return { error: 'Это ваша заявка' };
      if (lotCity(b) !== cityOf(p)) return { error: 'Эта заявка — в Торговом доме другого города' };
      const bpr = getProfile(b.buyer);
      let q = 1, name, give;
      if (b.mat) {
        q = Math.min(b.n, Math.floor(Number(d.n) || 0));
        if (!(q >= 1)) return { error: 'Укажите количество' };
        if (((pr.mats || {})[b.mat] || 0) < q) return { error: 'Не хватает материалов' };
        name = `${I.MATS[b.mat].name} ×${q}`;
        give = () => { I.takeMats(pr, { [b.mat]: q }); I.addMat(bpr, b.mat, q); };
      } else {
        const it = I.findItem(pr, d.item), no = tradable(it);
        if (no) return { error: no };
        if (!fits(b, it)) return { error: 'Эта вещь не подходит под заявку' };
        if (isEquipped(pr, it.id)) return { error: 'Сначала снимите предмет' };
        name = I.itemView(it).name;
        // Покупателю — в сумку, если полна — на склад (заявку он создал заранее, отказываться от сделки нельзя)
        give = () => { pr.items = pr.items.filter((i) => i !== it); const full = bpr.items.filter((i) => i.loc !== 'wh').length >= bagSize(bpr); it.loc = full ? 'wh' : 'bag'; it.paid = 1; bpr.items.push(it); };
      }
      const pay = b.price * q;
      if (!takeParts(b.parts, pay)) return { error: 'Ошибка заявки — попробуйте позже' };
      give();
      b.n -= q;
      if (b.n <= 0) { st.bids = st.bids.filter((x) => x !== b); refundParts(b.buyer, b.parts, `Заявка исполнена: остаток возвращён`); }
      const bk = b.mat ? matKey(b.mat) : `i:${b.cat}:${b.rar}:${b.tier}:${b.set ? 1 : 0}`;
      dealAdd(name, pay, p.uid, b.buyer, bk, b.price);
      histAdd(bk, b.price);
      const o = order(pr), fee = Math.round(pay * (feeNow() - ((o && o.fee) || 0))), income = pay - fee;
      credit(p.uid, 'sale', income, `Продано по заявке: ${name} за ${fmt(pay)} GRAM (комиссия ${fmt(fee)})`, true);
      if (deps.quest) try { deps.quest(p.uid, 'sale', income / NANO); } catch { /* ивент — не главное */ }
      note(p.uid, 'fee', -fee, `Комиссия Торгового дома: ${name}`);
      note(b.buyer, 'buy', 0, `Куплено по заявке: ${name} у ${p.name} за ${fmt(pay)} GRAM`);
      if (deps.quest) try { deps.quest(p.uid, 'trade', 1); deps.quest(b.buyer, 'trade', 1); deps.quest(b.buyer, 'purchase', 1); } catch { /* задание — не главное */ }
      onHouse(b.buyer, pay, fee, lotCity(b));
      notifyUid(b.buyer, `Торговый дом: ваша заявка исполнена — «${name}» за ${fmt(pay)} GRAM`);
      save();
      return { toast: `Продано по заявке: ${name} — вам ${fmt(income)} GRAM (к выводу через ${CFG.holdDays} дня)`, refresh: true };
    },
    thCancel(p, d, pr) {
      const l = st.lots.find((x) => x.id === d.id && x.seller === p.uid);
      if (!l) return { error: 'Лот не найден' };
      st.lots = st.lots.filter((x) => x !== l);
      giveBack(l);
      save();
      return { toast: 'Лот снят — предмет в сумке', refresh: true };
    },
    // Вывод
    gramWithdraw(p, d, pr) {
      compact(pr);
      const tw = wdTest(pr);
      if (!tw && maxLevel(pr) < CFG.wLevel) return { error: `Вывод — с ${CFG.wLevel} уровня героя` };
      if (!tw && now() - (pr.created || now()) < CFG.wAgeDays * 864e5) return { error: `Вывод — через ${CFG.wAgeDays} дней после регистрации` };
      if (st.wd.some((w) => w.uid === p.uid && w.status === 'wait')) return { error: 'Уже есть заявка на вывод — дождитесь выплаты' };
      let addr;
      try { addr = Address.parse(String(d.address || '').trim()).toString({ bounceable: false }); } catch { return { error: 'Неверный адрес кошелька' }; }
      // 30.12: один кошелёк — один аккаунт (защита от твинков для всех выводов). Владелец — первый, кто выводил на него;
      // отвязать может только админка (Торговля → GRAM → «Кошельки»)
      const wo = wOwn();
      if (!tw && wo[addr] && wo[addr] !== p.uid) return { error: 'Этот кошелёк привязан к другому аккаунту. Один кошелёк — один аккаунт. Укажите свой кошелёк' };
      // 29.12: бонус новичка (1 GRAM за 20 уровень, server/index.js → nbGram) — один на кошелёк. Кошелёк уже получал его
      // с другого аккаунта — бонус списывается (остальные GRAM игрока не трогаем)
      if (pr.nbGramA && !pr.nbGramW && !tw) {
        const owner = (st.nbW ??= {})[addr];
        if (owner && owner !== p.uid) {
          const g0 = G(pr); let left = pr.nbGramA;
          for (const c of g0.earn) { if (!left) break; const k = Math.min(c.a, left); c.a -= k; left -= k; }
          g0.earn = g0.earn.filter((c) => c.a > 0); pr.nbGramW = 'void';
          note(p.uid, 'nbVoid', -(pr.nbGramA - left), 'Бонус новичка списан: этот кошелёк уже получал его с другого аккаунта');
          save();
          return { error: 'Бонус новичка (1 GRAM) этот кошелёк уже получал с другого аккаунта — бонус списан. Остальные GRAM можно вывести: повторите заявку', refresh: true };
        }
      }
      const gross = toNano(d.amount), b = bal(pr);
      if (!(gross >= toNano(CFG.wMin))) return { error: `Минимум к выводу — ${CFG.wMin} GRAM` };
      if (gross > (tw ? b.total : b.free)) return { error: `Доступно к выводу ${fmt(b.free)} GRAM (продажи — через ${CFG.holdDays} дня; пополненные GRAM выводить нельзя)` };
      const today = st.wd.filter((w) => w.uid === p.uid && mskDay(w.at) === mskDay() && w.status !== 'rejected').reduce((s, w) => s + w.gross, 0);
      if (today + gross > toNano(CFG.wMaxDay)) return { error: `Не больше ${CFG.wMaxDay} GRAM в день` };
      // Списываем только созревшие деньги
      const g = G(pr); let left = gross;
      for (const c of g.earn) { if (!left || (c.at > now() && !tw)) continue; const k = Math.min(c.a, left); c.a -= k; left -= k; }
      g.earn = g.earn.filter((c) => c.a > 0);
      if (left && tw) { const k = Math.min(g.dep, left); g.dep -= k; left -= k; } // тест: и из пополнений
      const o = order(pr), fee = Math.round(gross * wFeeOf(pr));
      const w = { id: st.seq++, uid: p.uid, name: p.name, gross, fee, net: gross - fee, address: addr, at: now(), status: 'wait', prio: o ? (o.top ? 2 : 1) : 0 };
      st.wd.unshift(w); st.wd.length = Math.min(st.wd.length, 3000);
      g.wallet = addr;
      if (!tw) wo[addr] ??= p.uid;
      if (pr.nbGramA && !pr.nbGramW && !tw) { (st.nbW ??= {})[addr] = p.uid; pr.nbGramW = addr; } // кошелёк закреплён за бонусом этого аккаунта
      note(p.uid, 'withdraw', -gross, `Заявка на вывод №${w.id}: ${fmt(w.net)} GRAM на ${addr.slice(0, 6)}…${addr.slice(-4)} (комиссия ${fmt(fee)})`);
      save();
      if (alertAdmins) alertAdmins(`💸 Заявка на вывод №${w.id}: ${p.name} · ${fmt(w.net)} GRAM → ${addr}\nАдминка → GRAM`, true);
      return { toast: `Заявка №${w.id} принята: ${fmt(w.net)} GRAM. Выплаты — ежедневно с 20:00 до 24:00 МСК`, refresh: true };
    },
  };
  function act(p, d) {
    const fn = Object.hasOwn(OPS, d.op) ? OPS[d.op] : null;
    if (!fn) return { error: 'Неизвестное действие' };
    const pr = getProfile(p.uid);
    const res = fn(p, d, pr) || {};
    if (!res.error && deps.saveProfiles) deps.saveProfiles();
    res.gramBal = bal(pr).total;
    return res;
  }

  // ---------- Пополнение (server/ton.js нашёл перевод) ----------
  function onDeposit(uid, nano, hash) {
    if (!(nano > 0)) return false;
    credit(uid, 'deposit', nano, `Пополнение ${fmt(nano)} GRAM`);
    st.cash.in += nano;
    save();
    notifyUid(uid, `💎 Баланс пополнен: +${fmt(nano)} GRAM`);
    log && log('pay', `GRAM: пополнение ${fmt(nano)} · ${uid} · ${hash || ''}`);
    return true;
  }

  // ---------- Торговые ордена ----------
  function grantOrder(pr, kind) {
    const o = CFG.orders[kind];
    if (!o || o.pass) return false;
    const cur = pr.tOrder && pr.tOrder.until > now() ? pr.tOrder : null;
    // Тот же орден — продлевается; другой — заменяется (остаток не переносится)
    const base = cur && cur.id === o.id ? cur.until : now();
    pr.tOrder = { id: o.id, until: base + o.days * 864e5 };
    pr.itemSpins = (pr.itemSpins || 0) + (o.itemSpins || 0);
    return true;
  }
  const invoices = () => Object.fromEntries(Object.entries(CFG.orders).filter(([, o]) => !o.pass).map(([k, o]) => [k, { title: `${o.name} · 30 дней`, description: o.perks.join(', ').slice(0, 250), amount: o.stars }]));

  // Кошелёк → аккаунт (кто первым выводил). Для старых заявок строится по истории выводов
  function wOwn() {
    if (!st.wOwn) { st.wOwn = {}; for (const w of [...st.wd].reverse()) if (w.status !== 'rejected' && w.address) st.wOwn[w.address] ??= w.uid; }
    return st.wOwn;
  }
  // Кошельки, на которые выводили с нескольких аккаунтов (по истории), и их владелец
  function walletsView() {
    const own = wOwn(), by = {};
    for (const w of st.wd) if (w.address && w.status !== 'rejected') (by[w.address] ??= new Set()).add(w.uid);
    const nm = (uid) => { const pr = getProfile(uid); return (pr && (pr.nick || pr.name)) || uid; };
    return { n: Object.keys(own).length, multi: Object.entries(by).filter(([, s]) => s.size > 1).map(([a, s]) => ({ address: a, owner: own[a], ownerName: nm(own[a]), uids: [...s].map((u) => ({ uid: u, name: nm(u) })) })) };
  }
  function walletUnbind(addr) {
    let a; try { a = Address.parse(String(addr || '').trim()).toString({ bounceable: false }); } catch { return { error: 'Неверный адрес кошелька' }; }
    const own = wOwn(); if (!own[a]) return { error: 'Кошелёк ни к кому не привязан' };
    const was = own[a]; delete own[a]; save();
    return { text: `Кошелёк отвязан от ${was}: следующий вывод на него привяжет его заново` };
  }
  // ---------- Админка ----------
  function adminView() {
    let dep = 0, free = 0, hold = 0;
    for (const pr of Object.values(profiles())) if (pr.gram) { const b = bal(pr); dep += b.dep; free += b.free; hold += b.hold; }
    const wait = st.wd.filter((w) => w.status === 'wait').sort((a, b) => b.prio - a.prio || a.at - b.at);
    // Касса: в кошельке игры должно быть (пополнения − выплаты). Обязательства перед игроками: балансы, заявки на вывод,
    // замороженное в заявках на покупку, взносы GRAM-лиги и казна владык (deps.liab). Остаток — доход игры, его можно забрать
    const bidsFrozen = (st.bids || []).reduce((x, b) => x + b.parts.dep + b.parts.earn.reduce((y, c) => y + c.a, 0), 0);
    const extra = deps.liab ? deps.liab() : 0, waitNet = wait.reduce((s, w) => s + w.net, 0);
    const should = st.cash.in - st.cash.out, owe = dep + free + hold + waitNet + bidsFrozen + extra;
    return { totals: { dep, free, hold, all: dep + free + hold, waitNet, lots: st.lots.length,
      cash: { in: st.cash.in, out: st.cash.out, should, owe, bids: bidsFrozen, extra, profit: should - owe, house: st.house || 0 } },
      wait, done: st.wd.filter((w) => w.status !== 'wait').slice(0, 50), log: st.log.slice(0, 200), wallets: walletsView() };
  }
  // Аналитика для админки (вкладка «Аналитика»): кто пополнял GRAM и покупал у игры, как живёт Торговый дом
  function analytics(days = 30) {
    const since = now() - days * 864e5, ev = st.log.filter((e) => e.t >= since);
    const sum = (k) => ev.filter((e) => e.kind === k).reduce((x, e) => x + Math.abs(e.a), 0);
    const uniq = (k) => new Set(ev.filter((e) => e.kind === k).map((e) => e.uid)).size;
    const cnt = (k) => ev.filter((e) => e.kind === k).length;
    // Продажи по видам: из текста записи «Продано: <название> за …»
    const sold = {};
    for (const e of ev) if (e.kind === 'sale') { const m = /^Продано(?: по заявке)?: (.+?) за /.exec(e.text || ''); const k = m ? m[1].replace(/\s*[+#★].*$/, '') : /^Заказ №/.test(e.text || '') ? 'Заказы мастерам (ремесло)' : '?'; sold[k] = (sold[k] || 0) + 1; }
    const lots = { all: st.lots.length, items: 0, runes: 0, mats: 0, byRar: {}, sellers: new Set(st.lots.map((l) => l.seller)).size, avg: 0 };
    for (const l of st.lots) {
      if (l.mat) lots.mats++; else if (l.item && l.item.cat === 'rune') lots.runes++; else lots.items++;
      if (l.item) lots.byRar[l.item.rar] = (lots.byRar[l.item.rar] || 0) + 1;
      lots.avg += l.price;
    }
    lots.avg = st.lots.length ? lots.avg / st.lots.length : 0;
    // Кто вообще может торговать: GRAM на балансе и вещи эпик+, которые разрешено продать
    let withGram = 0, everDep = 0, canSell = 0, players = 0;
    for (const pr of Object.values(profiles())) {
      if (!(pr.heroes || []).length) continue;
      players++;
      if (pr.gram) { if (bal(pr).total > 0) withGram++; if ((G(pr).tot || {}).dep > 0) everDep++; }
      if ((pr.items || []).some((it) => !tradable(it))) canSell++;
    }
    return { days, players, withGram, everDep, canSell,
      dep: { sum: sum('deposit'), n: cnt('deposit'), users: uniq('deposit') },
      shop: { sum: sum('shop'), n: cnt('shop'), users: uniq('shop') },
      house: { sum: sum('buy'), n: cnt('sale'), buyers: uniq('buy'), sellers: uniq('sale'), fee: sum('fee') },
      wd: { sum: sum('withdraw'), n: cnt('withdraw') },
      sold: Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 15), lots, bids: (st.bids || []).length };
  }
  function adminPay(id, tx) {
    const w = st.wd.find((x) => x.id === Number(id));
    if (!w || w.status !== 'wait') return { error: 'Заявка не найдена или уже обработана' };
    w.status = 'paid'; w.paidAt = now(); w.tx = String(tx || '').slice(0, 120);
    st.cash.out += w.net;
    note(w.uid, 'payout', 0, `Выплачено по заявке №${w.id}: ${fmt(w.net)} GRAM`);
    if (Econ && Econ.gram && w.fee) Econ.gram('wfee', w.fee); // комиссия вывода — доход игры (для доли в Искрах недели)
    notifyUid(w.uid, `💸 Выплата по заявке №${w.id}: ${fmt(w.net)} GRAM отправлены на ваш кошелёк`);
    save();
    return { text: `Заявка №${w.id} отмечена выплаченной` };
  }
  function adminReject(id, reason) {
    const w = st.wd.find((x) => x.id === Number(id));
    if (!w || w.status !== 'wait') return { error: 'Заявка не найдена или уже обработана' };
    w.status = 'rejected'; w.doneAt = now(); w.reason = String(reason || '').slice(0, 200);
    credit(w.uid, 'refund', w.gross, `Заявка №${w.id} отклонена${w.reason ? `: ${w.reason}` : ''} — GRAM вернулись`, false, true);
    notifyUid(w.uid, `Заявка на вывод №${w.id} отклонена${w.reason ? `: ${w.reason}` : ''}. GRAM вернулись на баланс`);
    save();
    return { text: `Заявка №${w.id} отклонена, ${fmt(w.gross)} GRAM возвращены` };
  }
  // Ручная корректировка баланса из админки (возврат, компенсация): + пополненные, − списание
  function adminAdjust(uid, gram, text) {
    const a = toNano(gram);
    if (!a) return { error: 'Укажите сумму' };
    if (a > 0) credit(uid, 'admin', a, text || 'Начислено администрацией');
    else if (!spend(uid, -a, 'admin', text || 'Списано администрацией')) return { error: 'Недостаточно GRAM на балансе' };
    save();
    return { text: `Баланс GRAM: ${fmt(bal(getProfile(uid)).total)}` };
  }

  // Возврат пополнений (на непредвиденный случай): нетронутая часть пополнений GRAM → заявка на вывод без комиссии
  // на кошелёк игрока; администратор выплачивает её как обычную заявку (Админка → GRAM)
  function adminRefundDep(uid, address) {
    const pr = getProfile(uid), g = G(pr), a = g.dep;
    if (!(a > 0)) return { error: 'Нетронутых пополнений нет' };
    let addr;
    try { addr = Address.parse(String(address || g.wallet || '').trim()).toString({ bounceable: false }); } catch { return { error: 'Укажите адрес кошелька игрока' }; }
    g.dep = 0;
    const w = { id: st.seq++, uid, name: pr.name || uid, gross: a, fee: 0, net: a, address: addr, at: now(), status: 'wait', prio: 2, refund: true };
    st.wd.unshift(w);
    note(uid, 'withdraw', -a, `Возврат пополнений №${w.id}: ${fmt(a)} GRAM на ${addr.slice(0, 6)}…${addr.slice(-4)} (без комиссии)`);
    notifyUid(uid, `↩️ Администрация оформила возврат ваших пополнений: ${fmt(a)} GRAM — выплата на кошелёк в ближайшее время`);
    save();
    return { text: `Заявка на возврат №${w.id}: ${fmt(a)} GRAM → ${addr} (Админка → GRAM → выплатить)` };
  }

  // Старые лоты рынка и аукциона за золото — вернуть продавцам (торговля за золото убрана)
  function migrateGoldMarket(market, giveLot, refundBid) {
    let n = 0;
    for (const l of market.lots || []) { giveLot(getProfile(l.seller), l); notifyUid(l.seller, 'Рынок за золото закрыт — ваш лот вернулся в сумку. Торговля теперь за GRAM в Торговом доме'); n++; }
    for (const a of market.auctions || []) { if (a.bidder) refundBid(a); giveLot(getProfile(a.seller), a); n++; }
    market.lots = []; market.auctions = [];
    return n;
  }

  // Списать GRAM за покупку вне торговли (внешний вид): сначала пополненные, затем деньги с продаж
  const spendGram = (uid, nano, text) => { const ok = spend(uid, nano, 'shop', text); if (ok) { onHouse(uid, nano, nano - (ok.credit || 0)); save(); } return ok; };
  // Начислить игроку GRAM (реферальная доля, призы): к выводу — через срок удержания, как деньги с продаж
  // Взнос (турнир): списать с возможностью вернуть туда же (parts) — без реферальной доли и заданий
  const take = (uid, nano, text) => { const parts = spend(uid, nano, 'tour', text); if (parts) save(); return parts; };
  const refundTo = (uid, parts, text) => { refundParts(uid, parts, text); save(); };
  const houseAdd = (nano) => { st.house = (st.house || 0) + nano; save(); };
  // Вернуть на баланс как пополнение (тратить можно, вывести — нет): возврат платы за заказ мастеру (server/orders.js)
  const depCredit = (uid, nano, text) => { if (!(nano > 0)) return; credit(uid, 'orderBack', Math.round(nano), text, false); save(); };
  // Вернуть GRAM к выводу сразу (возврат платы за заказ, оплаченный TON из кошелька)
  const freeCredit = (uid, nano, text) => { if (!(nano > 0)) return; credit(uid, 'refund', Math.round(nano), text, false); save(); };
  const grant = (uid, nano, kind, text) => { if (!(nano > 0)) return; credit(uid, kind, Math.round(nano), text, true); save(); };
  // Обнуление игроков (админка): лоты, заявки и журнал удалённых — убрать
  // Обнуление (вайп): лоты стираются (вещи — часть прогресса), замороженные в заявках на покупку GRAM возвращаются
  // на баланс (туда же: пополнения — в пополнения), заявки на вывод и журнал GRAM СОХРАНЯЮТСЯ — это реальные деньги игроков.
  // Сами балансы переносит server/index.js (pr.gram в новый профиль)
  function wipe(keep) {
    const n = st.lots.length;
    st.lots = st.lots.filter((l) => keep.has(l.seller));
    for (const b of st.bids) if (!keep.has(b.buyer)) refundParts(b.buyer, b.parts, `Обнуление игры: заявка «${bidName(b)}» снята — GRAM возвращены`);
    st.bids = st.bids.filter((b) => keep.has(b.buyer));
    save();
    return n - st.lots.length;
  }
  // Для отчёта «Подозрения на твинков»: сделки с продавцом и покупателем, кошельки вывода, ожидающие заявки
  function twinData() {
    const wallets = {};
    for (const w of st.wd) if (w.address) (wallets[w.address] ??= new Set()).add(w.uid);
    return { deals: (st.deals || []).filter((x) => x[3] && x[4]).map(([t, name, price, s, b, k]) => ({ t, name, gram: Math.round(price / NANO * 100) / 100, s, b, k })),
      wallets: Object.fromEntries(Object.entries(wallets).map(([a, u]) => [a, [...u]])),
      wait: st.wd.filter((w) => w.status === 'wait').map((w) => ({ id: w.id, uid: w.uid, name: w.name, gram: Math.round(w.net / NANO * 100) / 100, address: w.address, at: w.at })) };
  }
  // Обмен под новую ковку: снять лоты с вещами, которые меняются (вернуть продавцу письмом), и журнал покупок игрока
  function takeItemLots(pred) {
    const out = st.lots.filter((l) => !l.mat && l.item && pred(l.item));
    if (out.length) { st.lots = st.lots.filter((l) => !out.includes(l)); save(); }
    return out;
  }
  // Лоты с материалами, которые меняются (новая ковка: свитки, старые чертежи) — снять, вернуть продавцу письмом
  function takeMatLots(pred) {
    const out = st.lots.filter((l) => l.mat && pred(l.mat));
    if (out.length) { st.lots = st.lots.filter((l) => !out.includes(l)); save(); }
    return out;
  }
  // Лоты дороже нынешнего потолка цены — снять (вернуть продавцам письмом: server/index.js)
  function takeOverpriced() {
    const out = st.lots.filter((l) => l.price > (l.mat ? matBounds(l.mat, l.n) : itemBounds(l.item)).max);
    if (out.length) { st.lots = st.lots.filter((l) => !out.includes(l)); save(); }
    return out;
  }
  const buyLog = (uid) => { const seen = new Set(), out = []; for (const e of [...st.log.filter((x) => x.uid === uid), ...(G(getProfile(uid)).log || [])]) { const k = e.t + '|' + e.text; if (!seen.has(k)) { seen.add(k); out.push(e); } } return out; };
  const matLots = (uid) => st.lots.filter((l) => l.seller === uid && l.mat).map((l) => ({ mat: l.mat, n: l.n }));
  return { isFair, fairInfo, noWhy, walletsView, walletUnbind, matLots, takeOverpriced, takeMatLots, gmStarsOffer, gmMake, GM_STARS_MAX, takeItemLots, buyLog, twinData, analytics, publicStats, wipe, spendGram, grant, take, giveBack: refundTo, houseAdd, depCredit, freeCredit, nanoOf: (stars) => toNano(gramOf(stars)), act, isOp: (op) => Object.hasOwn(OPS, op), onDeposit, grantOrder, invoices, isOrder: (k) => Object.hasOwn(CFG.orders, k) && !CFG.orders[k].pass, adminView, adminPay, adminReject, adminAdjust, adminRefundDep, bal, migrateGoldMarket, CFG, fmt, gramOf, shopPrice, itemBounds, save };
};
module.exports.CFG = CFG;
