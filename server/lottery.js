// Лотерея Фортуны (20.12): розыгрыш раз в неделю — воскресенье 19:00 МСК. Вкладка в Таверне.
//
// Билеты (личные, не передаются; с 10 уровня, аккаунт старше 3 дней):
//   обычные — за игру (монстры, боссы, задания дня, выживание, башня), «Билет дня» (серия 7 дней — вдвое больше) и за золото;
//   самоцветные — за 💎: играют только на игровые призы и самоцветный фонд (не на GRAM и не на гифты Telegram).
// Золото и самоцветы за билеты: половина — в фонд недели (раздаётся той же валютой), половина сжигается.
// Призы: фонд золота и самоцветов + наборы вещей (набор на каждые 10 000 билетов) + Рамка Фортуны + GRAM и гифты из админки.
// Честность: при открытии недели публикуем SHA-256 от секретного числа; в розыгрыше номер приза i — HMAC-SHA256(число, «неделя:i:попытка»)
//   по модулю числа билетов. После розыгрыша число раскрывается — любой может пересчитать.
// Номера билетов: сначала все обычные (по порядку, кто раньше получил первый билет недели), потом все самоцветные.
// Один игрок — не больше 3 призов за розыгрыш и не больше одного GRAM/гифта. Приз нужно забрать за 7 дней, иначе он
//   переходит в следующий розыгрыш. Не выиграл — 1 пыль удачи за каждые 10 билетов (лавка Фортуны). Билет рядом с выигрышным — «в шаге».
// Клан удачи: клан, где больше всего билетов у участников с 50+ билетами (нужно 3 таких), — каждому из них награда.
const crypto = require('crypto');

const MSK = 3 * 36e5;
const CFG = {
  minLv: 10, ageDays: 3, cap: 5000, // билетов одного игрока за неделю (обычных)
  goldPrice: 200, goldWeek: 500, gemPrice: 20, gemWeek: 100, toFund: 0.5,
  dayTicket: 5, streakDays: 7, killDay: 300, // билетов в день за монстров (не больше)
  setPer: 10000, maxSets: 10, perUser: 3, claimDays: 7, dustPer: 10, nearBy: 30,
  clanMin: 50, clanMembers: 3, clanDust: 30,
  // 31.12: питомец — только на самоцветные билеты. Номер тянется из max(самоцветных билетов, petPool): если выпал «пустой»
  // номер — питомца в эту неделю нет. Шанс одного билета — 1 из petPool (100 билетов = 2000 💎 → ~3%)
  // 2.01: супер-джекпот — только обычные билеты. Номер тянется из max(обычных билетов, 1 : шанс / буст); попал в билеты — выигрыш.
  // Шанс одного билета — буст / N. Буст (×1–5) включает администратор до розыгрыша; он виден всем и записан в итоги
  sj: [[50, 500000], [30, 300000], [10, 100000]], sjBoostMax: 5,
  petPool: 3000, gemDust: 2, // + 1 пыль удачи за каждые 2 самоцветных билета (всем, выиграл или нет)
};
// Набор вещей: один на каждые 10 000 билетов недели (минимум один)
const SET = [
  { heroSpins: 1, n: 1 }, { itemSpins: 2, n: 2 }, { mats: { bpBox: 1 }, n: 2 }, { mats: { skillCrystal: 1 }, n: 1 },
  { mats: { luckStone: 1 }, n: 3 }, { mats: { chestWander: 2 }, n: 4 },
  { trial: 1, n: 3 }, // 2.01: пробная косметика (стиль окон, рамка, цвет имени, сияние) — на несколько дней
];
// Лавка Фортуны: за пыль удачи
const SHOP = [
  { id: 'hero', name: 'Печать призыва героя', icon: '🔮', art: 'ui/ic_sealHero', price: 150, give: { heroSpins: 1 } },
  { id: 'item', name: 'Печать снаряжения', icon: '🎁', art: 'ui/ic_sealItem', price: 40, give: { itemSpins: 1 } },
  { id: 'luck', name: 'Камень удачи', icon: '🔷', art: 'items/mat_luckStone', price: 30, give: { mats: { luckStone: 1 } } },
  { id: 'chest', name: 'Ларец странника', icon: '🧳', art: 'items/mat_chestWander', price: 20, give: { mats: { chestWander: 1 } } },
  { id: 'bp', name: 'Свёрток с чертежом', icon: '📜', art: 'items/mat_bpBox', price: 60, give: { mats: { bpBox: 1 } } },
  { id: 'crys', name: 'Кристалл мастерства', icon: '💠', art: 'items/mat_skillCrystal', price: 120, give: { mats: { skillCrystal: 1 } } },
  { id: 'title', name: 'Титул «🍀 Любимец Фортуны»', icon: '🏷️', art: 'ui/ic_lotTitle', price: 300, give: { title: '🍀 Любимец Фортуны' }, once: true },
  { id: 'frame', name: 'Рамка Фортуны', icon: '🖼️', art: 'ui/ava/fortune', price: 600, give: { frame: 'fortune' }, once: true },
];

module.exports = function createLottery(d) {
  const { I } = d;
  const st = d.store.readJSON('lottery.json', null) || {};
  st.hist ??= []; st.extra ??= []; st.carry ??= { gold: 0, gems: 0 };
  let saveTm = null;
  const saveNow = () => { clearTimeout(saveTm); saveTm = null; try { d.store.writeJSON('lottery.json', st); } catch (e) { console.error('lottery save', e.message); } };
  const save = () => { if (!saveTm) saveTm = setTimeout(saveNow, 3000); };
  const S = () => d.settings() || {};
  const on = () => S().lotOn === true; // выключена, пока не включат в админке (Ивенты → Лотерея Фортуны)
  const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
  const dayKey = (t = Date.now()) => new Date(t + MSK).toISOString().slice(0, 10);
  // Ближайшее воскресенье 19:00 МСК (строго позже t)
  const nextDraw = (t = Date.now()) => {
    const m = new Date(t + MSK); m.setUTCHours(19, 0, 0, 0);
    m.setUTCDate(m.getUTCDate() + ((7 - m.getUTCDay()) % 7));
    let at = m.getTime() - MSK; if (at <= t) at += 7 * 864e5; return at;
  };
  function openWeek(t = Date.now()) {
    const seed = crypto.randomBytes(32).toString('hex');
    let at = nextDraw(t); if (st.cur && at <= st.cur.at) at = st.cur.at + 7 * 864e5; // розыгрыш раньше срока (проверка) — следующая неделя всё равно новая
    st.cur = { id: dayKey(at - 1), at, seed, commit: crypto.createHash('sha256').update(seed).digest('hex'),
      order: [], t: {}, gold: st.carry.gold || 0, gems: st.carry.gems || 0, extra: st.extra.splice(0), ann: {} };
    st.carry = { gold: 0, gems: 0 };
    saveNow();
  }
  if (!st.cur) openWeek();
  const lv = (pr) => Math.max(1, ...Object.values(pr.chars || {}).map((c) => c.level || 1));
  function canPlay(uid, pr) {
    if (!pr || pr.banned) return 'аккаунт заблокирован';
    if (!/^tg/.test(uid)) return 'только для игроков из Telegram';
    if (lv(pr) < CFG.minLv) return `лотерея — с ${CFG.minLv} уровня героя`;
    if (Date.now() - (pr.created || Date.now()) < CFG.ageDays * 864e5) return `лотерея — для аккаунтов старше ${CFG.ageDays} дней`;
    return null;
  }
  const me = (pr) => { const L = (pr.lot ??= { dust: 0, prizes: [] }); L.prizes ??= []; L.dust ??= 0; return L; };
  const row = (uid) => { const c = st.cur; if (!c.t[uid]) { c.t[uid] = { m: 0, g: 0, s: {} }; c.order.push(uid); } return c.t[uid]; };
  // Начислить обычные билеты. Возвращает, сколько начислено (0 — нельзя или потолок)
  function add(uid, n, src) {
    if (!on() || !(n > 0)) return 0;
    const pr = d.profiles()[uid];
    if (canPlay(uid, pr)) return 0;
    const r = st.cur.t[uid];
    const room = CFG.cap - (r ? r.m : 0);
    n = Math.min(Math.floor(n), room);
    if (n <= 0) return 0;
    const x = row(uid); x.m += n; x.s[src] = (x.s[src] || 0) + n;
    save();
    // Задание дня «Билеты удачи»: билеты за игру (не за задания, не за покупку)
    if (!['daily', 'buy'].includes(src) && d.qtrack) try { d.qtrack(uid, n); } catch (e) { console.error('lottery quest', e); }
    return n;
  }
  // 31.12: подарочные самоцветные билеты (без оплаты, в фонд не идут)
  function giftGem(uid, n) { if (!on() || !(n > 0)) return 0; row(uid).g += n; save(); return n; }
  const tell = (uid, text) => { for (const o of d.players.values()) if (o.uid === uid && !o.offline) o.socket.emit('chat', { sys: true, text }); };
  // Монстры: обычный 1%, синий 10%, жёлтый 30%, полубосс — 2. Не больше 300 в день
  function onKill(p, m) {
    if (!on() || !p || !m || m.summoned || m.hall) return;
    const ch = { normal: 0.01, magic: 0.1, rare: 0.3 }[m.rank || 'normal'];
    let n = m.rank === 'mini' ? 2 : ch && Math.random() < ch ? (m.rank === 'rare' ? 1 + (Math.random() < 0.5 ? 1 : 0) : 1) : 0;
    if (!n) return;
    const pr = d.profiles()[p.uid]; if (!pr) return;
    const L = me(pr);
    if (L.kd !== dayKey()) { L.kd = dayKey(); L.kn = 0; }
    n = Math.min(n, CFG.killDay - L.kn);
    if (n <= 0) return;
    const got = add(p.uid, n, 'kill');
    if (got) { L.kn += got; tell(p.uid, `🎟️ +${got} ${got === 1 ? 'билет' : 'билета'} лотереи`); }
  }
  // События игры (Q.track): босс данжа 5, мировой босс 30, волна выживания 1, этаж башни 3
  function track(uid, type, n, info = {}) {
    if (!on()) return;
    let k = 0, src = type;
    if (type === 'boss') k = !info.zone ? 0 : info.over ? 1 : 5; // без зоны — второй вызов того же босса (index.js), перерос данж — 1
    else if (type === 'world') k = 30;
    else if (type === 'survival') k = info.strong ? 0 : 1;
    else if (type === 'tower') k = 3;
    if (!k) return;
    const got = add(uid, k, src);
    if (got >= 3) tell(uid, `🎟️ +${got} билетов лотереи`);
  }
  // Задание дня забрано — 10 билетов
  function onDaily(pr, uid) { const got = add(uid, 10, 'daily'); return got ? `🎟️ ${got} билетов лотереи` : ''; }

  // ---------- Розыгрыш ----------
  const P_GRAM = (a) => ({ kind: 'gram', amt: a, name: `${a} GRAM`, icon: '💠', main: true });
  // Список призов недели — в порядке розыгрыша (крупные первыми)
  function prizeList(c) {
    const tot = Object.values(c.t).reduce((s, x) => s + x.m + x.g, 0);
    const out = [];
    for (const a of String(S().lotGram || '').split(/[\s,;]+/).map(Number).filter((x) => x > 0 && x <= 100).slice(0, 20)) out.push(P_GRAM(a));
    const gifts = Math.max(0, Math.min(10, Math.floor(+S().lotGifts || 0)));
    for (let i = 0; i < gifts; i++) out.push({ kind: 'gift', stars: Math.max(15, Math.min(500, +S().lotGiftStars || 25)), name: 'Подарок Telegram', icon: '🎁', art: 'ui/ic_gift', main: true });
    for (const x of c.extra || []) out.push({ ...x, carried: true });
    const G = Math.floor(c.gold), M = Math.floor(c.gems);
    // 25.12: мелкие призы золотом (4 × 5%) заменены: фонд золота — 4 приза покрупнее, вместо мелких — ядра IV мира и печати снаряжения
    for (const x of [{ mats: { core4: 1 } }, { mats: { core4: 1 } }, { itemSpins: 1 }, { itemSpins: 1 }]) out.push(setPrize(x));
    if (G >= 100) for (const k of [0.4, 0.25, 0.2, 0.15]) out.push({ kind: 'gold', amt: Math.floor(G * k), name: `${fmt(Math.floor(G * k))} 💰`, icon: '💰', art: 'ui/ic_coins' });
    if (M >= 10) for (const k of [0.5, 0.25, 0.25]) if (Math.floor(M * k) > 0) out.push({ kind: 'gems', amt: Math.floor(M * k), name: `${Math.floor(M * k)} 💎`, icon: '💎', art: 'ui/ic_gem' });
    out.push({ kind: 'frame', name: 'Рамка Фортуны', icon: '🖼️', art: 'ui/ava/fortune' });
    const sets = Math.max(1, Math.min(CFG.maxSets, Math.floor(tot / CFG.setPer) + 1));
    for (let s = 0; s < sets; s++) for (const x of SET) for (let i = 0; i < x.n; i++) out.push(setPrize(x));
    return out;
  }
  function setPrize(x) {
    if (x.trial) return { kind: 'give', give: { trial: 1 }, name: 'Пробная косметика', icon: '✨', art: 'ui/skin/aelion_frame' };
    if (x.heroSpins) return { kind: 'give', give: { heroSpins: x.heroSpins }, name: 'Печать призыва героя', icon: '🔮', art: 'ui/ic_sealHero' };
    if (x.itemSpins) return { kind: 'give', give: { itemSpins: x.itemSpins }, name: `Печать снаряжения ×${x.itemSpins}`, icon: '🎁', art: 'ui/ic_sealItem' };
    const [k, n] = Object.entries(x.mats)[0], M = I.MATS[k] || { name: k, icon: '📦' };
    return { kind: 'give', give: { mats: { [k]: n } }, name: `${M.name}${n > 1 ? ` ×${n}` : ''}`, icon: M.icon, art: 'items/mat_' + k };
  }
  const numOf = (seed, id, i, tr, total) => Number(BigInt('0x' + crypto.createHmac('sha256', Buffer.from(seed, 'hex')).update(`${id}:${i}:${tr}`).digest('hex').slice(0, 12)) % BigInt(total)) + 1;
  // Номера билетов: обычные — с 1 по порядку игроков, самоцветные — после всех обычных
  function ranges(c) {
    let n = 0; const R = {};
    for (const uid of c.order) { const x = c.t[uid]; if (x.m) { R[uid] = { m: [n + 1, n + x.m] }; n += x.m; } }
    const M = n;
    for (const uid of c.order) { const x = c.t[uid]; if (x.g) { (R[uid] ??= {}).g = [n + 1, n + x.g]; n += x.g; } }
    return { R, M, T: n };
  }
  function ownerOf(c, R, num) {
    for (const uid of c.order) { const r = R[uid]; if (!r) continue; if (r.m && num >= r.m[0] && num <= r.m[1]) return uid; if (r.g && num >= r.g[0] && num <= r.g[1]) return uid; }
    return null;
  }
  function draw() {
    const c = st.cur; if (!c || c.done) return;
    // Билетов не было (лотерею только что включили или никто не играл) — тихо переносим неделю: фонд и переходящие призы остаются
    if (!c.order.length) { st.carry.gold += c.gold; st.carry.gems += c.gems; st.extra.push(...c.extra); c.done = true; openWeek(); return null; }
    c.done = true; saveNow(); // сначала отметка — повторный розыгрыш невозможен даже при ошибке ниже
    const prof = d.profiles();
    // Перед розыгрышем — убрать заблокированных (их билеты не участвуют)
    for (const uid of [...c.order]) { const pr = prof[uid]; if (!pr || pr.banned) { delete c.t[uid]; c.order = c.order.filter((u) => u !== uid); } }
    const { R, M, T } = ranges(c), list = prizeList(c), wins = {}, mainWin = new Set(), res = [];
    const carry = [];
    // Супер-джекпот (2.01): честно, как питомец — номер HMAC(число, «неделя:sj<сумма>:0») из пула; попал в обычные билеты — выигрыш
    const sjRes = [];
    const boost = Math.max(1, Math.min(CFG.sjBoostMax, +c.sjBoost || 1));
    if (S().lotSj !== false && M > 0) for (const [amt, N] of CFG.sj) {
      try {
        const pool = Math.max(M, Math.round(N / boost)), n = numOf(c.seed, c.id, `sj${amt}`, 0, pool);
        const uid = n <= M ? ownerOf(c, R, n) : null, pr = uid && prof[uid];
        const P = { ...P_GRAM(amt), name: `Супер-джекпот ${amt} GRAM`, icon: '💎', sj: true };
        if (pr && /^tg/.test(uid) && !canPlay(uid, pr) && !mainWin.has(uid)) {
          const pz = { id: `${c.id}:sj${amt}`, draw: c.id, ...P, num: n, at: Date.now(), until: Date.now() + CFG.claimDays * 864e5 };
          const Lj = me(pr); Lj.prizes.unshift(pz); Lj.prizes.length = Math.min(Lj.prizes.length, 40);
          wins[uid] = (wins[uid] || 0) + 1; mainWin.add(uid); // GRAM-приз у игрока уже есть — обычный GRAM ему не выпадет
          sjRes.push({ ...P, num: n, uid, who: pr.name || 'Игрок', vk: `sj${amt}`, vp: pool, vn: n });
          if (d.alert) d.alert(`💎 Лотерея: супер-джекпот ${amt} GRAM — ${pr.name || uid} (${uid}), буст ×${boost}`);
        } else sjRes.push({ ...P, num: null, sjNum: n, vk: `sj${amt}`, vp: pool, vn: n });
      } catch (e) { console.error('lottery sj', e); }
    }
    for (let i = 0; i < list.length; i++) {
      const P = list[i], total = P.main ? M : T;
      let won = null;
      if (total > 0) for (let tr = 0; tr < 60 && !won; tr++) {
        const num = numOf(c.seed, c.id, i, tr, total), uid = ownerOf(c, R, num);
        if (!uid || (wins[uid] || 0) >= CFG.perUser || (P.main && mainWin.has(uid))) continue;
        if (P.main && (!/^tg/.test(uid) || canPlay(uid, prof[uid]))) continue;
        won = { uid, num, tr };
      }
      if (!won) { carry.push(P); res.push({ ...P, num: null }); continue; }
      wins[won.uid] = (wins[won.uid] || 0) + 1; if (P.main) mainWin.add(won.uid);
      const pr = prof[won.uid], L = me(pr);
      const pz = { id: `${c.id}:${i}`, draw: c.id, ...P, num: won.num, at: Date.now(), until: Date.now() + CFG.claimDays * 864e5 };
      L.prizes.unshift(pz); L.prizes.length = Math.min(L.prizes.length, 40);
      res.push({ ...P, num: won.num, tr: won.tr, uid: won.uid, who: pr.name || 'Игрок' });
    }
    // Не разыграно (нет подходящих билетов) — в следующий розыгрыш: фонды — в фонд, остальное — переходящими призами
    for (const P of carry) {
      if (P.kind === 'gold') st.carry.gold += P.amt; else if (P.kind === 'gems') st.carry.gems += P.amt;
      else if (P.kind === 'gram' || P.kind === 'gift') st.extra.push(clean(P));
    }
    res.push(...sjRes); // после обычных призов — номера i обычных призов не сдвигаются (проверка)
    // Питомец недели — среди самоцветных билетов (честно: номер — HMAC(число, «неделя:pet:0»), см. verify)
    let pet = null;
    try {
      const G = T - M;
      if (G > 0) {
        const pool = Math.max(G, CFG.petPool), n = numOf(c.seed, c.id, 'pet', 0, pool);
        const uid = n <= G ? ownerOf(c, R, M + n) : null, pr = uid && prof[uid];
        const rare = Object.entries(I.COMPANIONS).filter(([, x]) => x.rare && !x.grant).map(([k]) => k);
        if (pr) {
          const own = (pr.comp && pr.comp.owned) || [], left = rare.filter((k) => !own.includes(k));
          const comp = (left.length ? left : rare)[n % (left.length || rare.length)], X = I.COMPANIONS[comp];
          const pz = { id: `${c.id}:pet`, draw: c.id, kind: 'pet', comp, name: `Питомец: ${X.name}`, icon: '🐾', num: M + n, at: Date.now(), until: Date.now() + CFG.claimDays * 864e5 };
          const Lp = me(pr); Lp.prizes.unshift(pz); Lp.prizes.length = Math.min(Lp.prizes.length, 40);
          wins[uid] = (wins[uid] || 0) + 1;
          pet = { name: pz.name, icon: '🐾', kind: 'pet', num: M + n, uid, who: pr.name || 'Игрок', vk: 'pet', vp: pool, vn: n };
          res.push(pet);
        } else res.push({ name: 'Питомец (только самоцветные билеты)', icon: '🐾', kind: 'pet', num: null, petNum: n, petPool: pool, vk: 'pet', vp: pool, vn: n });
      }
    } catch (e) { console.error('lottery pet', e); }
    // Пыль удачи — всем без приза; «в шаге» — у кого без приза билет ближе всех к выигрышному (не дальше nearBy номеров)
    const near = {};
    for (const r of res) if (r.num) {
      let best = null;
      for (const uid of c.order) {
        if (wins[uid] || near[uid]) continue;
        for (const g of [R[uid] && R[uid].m, R[uid] && R[uid].g]) if (g && (!r.main || g === R[uid].m)) {
          const mine = r.num < g[0] ? g[0] : r.num > g[1] ? g[1] : r.num, dist = Math.abs(mine - r.num);
          if (dist && (!best || dist < best.dist)) best = { uid, mine, dist };
        }
      }
      if (best && best.dist <= CFG.nearBy) near[best.uid] = { prize: r.name, mine: best.mine, win: r.num };
    }
    const dustOf = {};
    for (const uid of c.order) {
      const x = c.t[uid], pr = prof[uid]; if (!pr) continue;
      const L = me(pr), rg = R[uid] || {};
      L.last = { draw: c.id, m: x.m, g: x.g, rm: rg.m || null, rg: rg.g || null, won: wins[uid] || 0 };
      { const dd = (wins[uid] ? 0 : Math.floor((x.m + x.g) / CFG.dustPer)) + Math.floor((x.g || 0) / CFG.gemDust); if (dd) { L.dust += dd; dustOf[uid] = dd; L.last.dust = dd; } }
      if (near[uid]) L.last.near = near[uid];
    }
    // Клан удачи
    let lucky = null;
    try {
      const by = {};
      for (const uid of c.order) { const x = c.t[uid]; if (x.m + x.g < CFG.clanMin) continue; const cl = d.clanOf(uid); if (!cl || cl.system) continue; /* Академия героев не участвует */ const b = (by[cl.id] ??= { cl, n: 0, who: [] }); b.n += x.m + x.g; b.who.push(uid); }
      const best = Object.values(by).filter((b) => b.who.length >= CFG.clanMembers).sort((a, b) => b.n - a.n)[0];
      if (best) {
        lucky = { id: best.cl.id, name: best.cl.name, tag: best.cl.tag, n: best.n, members: best.who.length };
        for (const uid of best.who) { const pr = prof[uid]; const L = me(pr); L.dust += CFG.clanDust; I.addMat(pr, 'chestWander', 1); L.last.clan = true; }
      }
    } catch (e) { console.error('lottery clan', e); }
    const h = { id: c.id, at: c.at, seed: c.seed, commit: c.commit, M, T, players: c.order.length, gold: Math.floor(c.gold), gems: Math.floor(c.gems), lucky,
      sjBoost: boost, prizes: res.map((r) => ({ name: r.name, icon: r.icon, art: r.art, kind: r.kind, main: !!r.main, num: r.num, tr: r.tr ?? null, who: r.who || null, carried: !!r.carried, sj: !!r.sj, vk: r.vk || null, vp: r.vp || null, vn: r.vn || null })) };
    st.hist.unshift(h); st.hist.length = Math.min(st.hist.length, 8);
    d.save();
    openWeek();
    // Объявления: лента событий, личные сообщения победителям (бот — всегда), «в шаге», пыль
    const top = res.filter((r) => r.who).slice(0, 5).map((r) => `${r.who} — ${r.name}`).join(', ');
    const ann = `🎟️ Розыгрыш лотереи Фортуны! Участников: ${h.players}, билетов: ${fmt(T)}. ${top ? `Победители: ${top}` : 'Призы переходят на следующую неделю'}${lucky ? `. Клан удачи — [${lucky.tag}] ${lucky.name}` : ''}`;
    d.cast(ann);
    // Розыгрыш вживую: всем в игре (10+ ур.) — окно с барабаном; итог — в чат через 12 с, когда барабан докрутится
    if (d.emitAll) d.emitAll('lotLive', { id: h.id, players: h.players, T, M, prizes: h.prizes.filter((z) => z.who).slice(0, 12).map((z) => ({ name: z.name, icon: z.icon, art: z.art, num: z.num, who: z.who, main: z.main })), lucky });
    if (d.chatAll) setTimeout(() => d.chatAll(ann), 12e3).unref();
    // Итоги — в канал игры
    if (d.toChannel) {
      const lines = h.prizes.filter((z) => z.who).slice(0, 15).map((z) => `${z.icon || '🎁'} ${z.name} — ${z.who} (билет №${z.num})`);
      d.toChannel(`🎟️ Лотерея Фортуны — итоги недели\n\nУчастников: ${h.players} · билетов: ${fmt(T)}\n\n${lines.length ? lines.join('\n') : 'Главные призы переходят на следующую неделю — фонд растёт!'}${lucky ? `\n\n🍀 Клан удачи: [${lucky.tag}] ${lucky.name}` : ''}\n\nСледующий розыгрыш — в воскресенье в 19:00 МСК. Билеты — за бои, боссов и Билет дня в Таверне.`);
    }
    const winsBy = {};
    for (const r of res) if (r.uid) (winsBy[r.uid] ??= []).push(r.name);
    for (const [uid, names] of Object.entries(winsBy)) d.notifyWin(uid, `🎟️ Вы выиграли в лотерее Фортуны: ${names.join(', ')}! Заберите в Таверне → Лотерея за ${CFG.claimDays} дней — потом приз перейдёт в следующий розыгрыш`);
    for (const [uid, x] of Object.entries(near)) tell(uid, `🎟️ Ваш билет №${x.mine} был в шаге от приза «${x.prize}» (выпал №${x.win})`);
    for (const [uid, n] of Object.entries(dustOf)) tell(uid, `✨ Лотерея: без приза в этот раз — +${n} пыли удачи (лавка Фортуны в Таверне)`);
    d.log(`лотерея ${h.id}: ${h.players} игроков, ${T} билетов, призов ${res.filter((r) => r.uid).length}/${res.length}`);
    return h;
  }
  const clean = (P) => { const o = { ...P }; delete o.num; delete o.carried; delete o.tr; delete o.uid; delete o.who; return o; };
  // Невостребованные за 7 дней призы — в следующий розыгрыш
  function expire() {
    const now = Date.now(); let n = 0;
    for (const pr of Object.values(d.profiles())) {
      const L = pr.lot; if (!L || !L.prizes) continue;
      for (const z of L.prizes) if (!z.claimed && !z.lost && z.until < now) {
        z.lost = true; n++;
        if (z.kind === 'gold') st.cur.gold += z.amt; else if (z.kind === 'gems') st.cur.gems += z.amt;
        else if (z.kind !== 'frame') st.cur.extra.push(clean({ kind: z.kind, amt: z.amt, stars: z.stars, give: z.give, name: z.name, icon: z.icon, art: z.art, main: z.main }));
      }
    }
    if (n) { save(); d.save(); }
  }
  // Каждые 20 с: объявления за 10 минут, розыгрыш в 19:00 (и после перезапуска, если время прошло), сгорание призов
  let lastExp = 0;
  setInterval(() => {
    try {
      if (!on()) return;
      const c = st.cur, now = Date.now();
      if (!c.ann.m10 && now >= c.at - 10 * 60e3 && now < c.at) { c.ann.m10 = 1; save(); d.cast(`🎟️ Через 10 минут — розыгрыш лотереи Фортуны в Таверне! Фонд: ${fmt(c.gold)} 💰${c.gems >= 10 ? ` и ${fmt(c.gems)} 💎` : ''}`); }
      // За час: каждому с билетами — сколько их; кто уже играл, но в эту неделю без билетов — позвать за Билетом дня
      if (!c.ann.h1 && now >= c.at - 36e5 && now < c.at - 10 * 60e3) {
        c.ann.h1 = 1; save();
        for (const [uid, pr] of Object.entries(d.profiles())) {
          const x = c.t[uid], n = x ? x.m + x.g : 0;
          if (!/^tg/.test(uid) || (!n && !pr.lot)) continue;
          if (n) d.push(uid, `🎟️ Через час, в 19:00 МСК — розыгрыш лотереи Фортуны. Ваших билетов: ${fmt(n)} — успейте добавить «Билет дня»!`);
          else if (pr.lot.day || pr.lot.prizes.length) d.push(uid, '🎟️ Через час — розыгрыш лотереи Фортуны. Заберите «Билет дня» в Таверне, чтобы участвовать!');
        }
      }
      if (now >= c.at) draw();
      if (now - lastExp > 10 * 60e3) { lastExp = now; expire(); }
    } catch (e) { console.error('lottery tick', e); }
  }, 20e3).unref();

  // ---------- Действия игрока ----------
  function grantGive(pr, g) {
    const out = [];
    if (g.heroSpins) { pr.paidSpins = (pr.paidSpins || 0) + g.heroSpins; out.push(`🔮 Печать призыва героя${g.heroSpins > 1 ? ` ×${g.heroSpins}` : ''}`); }
    if (g.itemSpins) { pr.itemSpins = (pr.itemSpins || 0) + g.itemSpins; out.push(`🎁 Печать снаряжения ×${g.itemSpins}`); }
    if (g.trial) { // вид — случайно: стиль окон 35%, рамка 25%, цвет имени 20%, сияние 20%; всё куплено — ларец странника
      const r = Math.random(), order = r < 0.35 ? ['ui', 'frame', 'name', 'aura'] : r < 0.6 ? ['frame', 'ui', 'name', 'aura'] : r < 0.8 ? ['name', 'aura', 'ui', 'frame'] : ['aura', 'name', 'ui', 'frame'];
      let t = null; for (const k of order) if (!t && d.trialGive) t = d.trialGive(pr, k);
      if (t) out.push(t); else { I.addMat(pr, 'chestWander', 2); out.push('📦 Ларец странника ×2 (вся косметика уже куплена)'); }
    }
    for (const [k, n] of Object.entries(g.mats || {})) { I.addMat(pr, k, n); const M = I.MATS[k] || {}; out.push(`${M.icon || ''} ${M.name || k} ×${n}`); }
    return out;
  }
  const ownFrame = (pr) => ((pr.cosm || {}).owned || []).includes('frame:fortune');
  function giveFrame(pr) { const C2 = (pr.cosm ??= {}); (C2.owned ??= []); if (!C2.owned.includes('frame:fortune')) C2.owned.push('frame:fortune'); }
  async function claim(p, id) {
    const pr = d.getProfile(p.uid), L = me(pr), z = L.prizes.find((x) => x.id === id);
    if (!z) return { error: 'Нет такого приза' };
    if (z.claimed) return { error: 'Приз уже получен' };
    if (z.lost || z.until < Date.now()) return { error: 'Срок получения прошёл — приз ушёл в следующий розыгрыш' };
    if (z.busy) return { error: 'Приз уже отправляется' };
    let txt;
    if (z.kind === 'gold') { pr.gold = (pr.gold || 0) + z.amt; d.Econ.gold('lottery', z.amt); txt = `${fmt(z.amt)} 💰`; }
    else if (z.kind === 'gems') { pr.gems = (pr.gems || 0) + z.amt; d.Econ.gems('lottery', z.amt); txt = `${z.amt} 💎`; }
    else if (z.kind === 'give') txt = grantGive(pr, z.give).join(', ');
    else if (z.kind === 'frame') {
      if (ownFrame(pr)) { L.dust += 200; txt = 'Рамка Фортуны уже есть — вместо неё 200 пыли удачи'; } else { giveFrame(pr); txt = '🖼️ Рамка Фортуны (Магазин → Внешний вид)'; }
    } else if (z.kind === 'pet') {
      const C2 = (pr.comp ??= { owned: [], active: null }); C2.owned ??= [];
      if (C2.owned.includes(z.comp)) { L.dust += 300; txt = 'Этот питомец уже есть — вместо него 300 пыли удачи'; }
      else { C2.owned.push(z.comp); txt = `🐾 ${(I.COMPANIONS[z.comp] || {}).name || 'Питомец'} (Магазин → Питомцы)`; }
    } else if (z.kind === 'gram') {
      d.grantGram(p.uid, z.amt, `Лотерея Фортуны (${z.draw})`); txt = `${z.amt} GRAM — к выводу через 3 дня`;
    } else if (z.kind === 'gift') {
      z.busy = true;
      const r = await d.sendGift(p.uid, z.stars).catch((e) => ({ error: e.message || String(e) }));
      z.busy = false;
      if (r && r.error) { z.manual = true; d.alert(`🎁 Лотерея: не удалось отправить подарок ${p.uid} (${z.stars} ⭐): ${r.error}. Отправьте вручную`); txt = 'Подарок Telegram — администратор отправит его вручную в ближайшее время'; }
      else txt = 'Подарок Telegram отправлен — откройте профиль в Telegram';
    } else return { error: 'Неизвестный приз' };
    z.claimed = Date.now();
    d.refresh(p); d.save();
    if (z.kind === 'give' && z.give && z.give.trial && d.cosmeticsChanged) d.cosmeticsChanged(p.uid);
    return { toast: `🎟️ Получено: ${txt}`, lot: view(p), uiSkin: z.kind === 'give' && z.give && z.give.trial ? (pr.cosm || {}).ui || null : undefined };
  }
  function dayClaim(p) {
    const pr = d.getProfile(p.uid), why = canPlay(p.uid, pr);
    if (why) return { error: `Билет дня: ${why}` };
    const L = me(pr), today = dayKey();
    if (L.day === today) return { error: 'Билет дня уже получен — приходите завтра' };
    const yest = dayKey(Date.now() - 864e5);
    L.streak = L.day === yest ? (L.streak || 0) + 1 : 1; L.day = today;
    const n = add(p.uid, L.streak >= CFG.streakDays ? CFG.dayTicket * 2 : CFG.dayTicket, 'day');
    d.save();
    return { toast: n ? `🎟️ Билет дня: +${n}${L.streak >= CFG.streakDays ? ' (серия — вдвое больше)' : ` · серия ${L.streak} из ${CFG.streakDays}`}` : 'Потолок билетов на неделю уже набран', lot: view(p) };
  }
  const wk = (L, k) => { if ((L[k] || {}).w !== st.cur.id) L[k] = { w: st.cur.id, n: 0 }; return L[k]; };
  function buy(p, cur, n) {
    const pr = d.getProfile(p.uid), why = canPlay(p.uid, pr);
    if (why) return { error: why };
    n = Math.floor(+n);
    if (![1, 10, 50].includes(n)) return { error: 'Нет такого количества' };
    const L = me(pr);
    if (cur === 'gems') {
      const w = wk(L, 'gw'); if (w.n + n > CFG.gemWeek) return { error: `За самоцветы — не больше ${CFG.gemWeek} билетов в неделю (осталось ${CFG.gemWeek - w.n})` };
      const cost = n * CFG.gemPrice; if ((pr.gems || 0) < cost) return { error: `Нужно ${cost} 💎` };
      pr.gems -= cost; d.Econ.gems('lottery', -cost); w.n += n;
      st.cur.gems += cost * CFG.toFund; row(p.uid).g += n; save();
      d.refresh(p); d.save();
      return { toast: `💎 Самоцветных билетов: +${n}`, lot: view(p) };
    }
    const w = wk(L, 'bw'); if (w.n + n > CFG.goldWeek) return { error: `За золото — не больше ${CFG.goldWeek} билетов в неделю (осталось ${CFG.goldWeek - w.n})` };
    const x = st.cur.t[p.uid]; if ((x ? x.m : 0) + n > CFG.cap) return { error: `Не больше ${fmt(CFG.cap)} обычных билетов в неделю` };
    const cost = n * CFG.goldPrice; if ((pr.gold || 0) < cost) return { error: `Нужно ${fmt(cost)} 💰` };
    pr.gold -= cost; d.Econ.gold('lottery', -cost);
    const got = add(p.uid, n, 'gold'); w.n += got;
    st.cur.gold += cost * CFG.toFund; save();
    d.refresh(p); d.save();
    return { toast: `🎟️ Билетов за золото: +${got}`, lot: view(p) };
  }
  function shop(p, id) {
    const pr = d.getProfile(p.uid), L = me(pr), x = SHOP.find((s) => s.id === id);
    if (!x) return { error: 'Нет такого товара' };
    if (x.once && (x.give.frame ? ownFrame(pr) : (pr.titles || []).includes(x.give.title))) return { error: 'Уже есть' };
    if (L.dust < x.price) return { error: `Нужно ${x.price} пыли удачи` };
    L.dust -= x.price;
    let txt;
    if (x.give.frame) { giveFrame(pr); txt = '🖼️ Рамка Фортуны (Магазин → Внешний вид)'; }
    else if (x.give.title) { (pr.titles ??= []).push(x.give.title); txt = `Титул «${x.give.title}» (Персонаж → Титулы)`; }
    else txt = grantGive(pr, x.give).join(', ');
    d.refresh(p); d.save();
    return { toast: `✨ Лавка Фортуны: ${txt}`, lot: view(p) };
  }
  // Название товара — из каталога материалов (как в сумке), чтобы не расходилось
  const shopName = (s) => { const k = s.give.mats && Object.keys(s.give.mats)[0]; return (k && I.MATS[k] && I.MATS[k].name) || s.name; };
  function view(p) {
    const pr = d.getProfile(p.uid), L = me(pr), c = st.cur, x = c.t[p.uid] || { m: 0, g: 0 };
    const tot = Object.values(c.t).reduce((s, y) => s + y.m + y.g, 0), sets = Math.max(1, Math.min(CFG.maxSets, Math.floor(tot / CFG.setPer) + 1));
    const prizes = prizeList(c);
    const sum = {}; for (const z of prizes) { const k = z.name; (sum[k] ??= { name: z.name, icon: z.icon, art: z.art, n: 0, main: !!z.main }).n++; }
    return {
      on: on(), why: canPlay(p.uid, pr), at: c.at, left: Math.max(0, c.at - Date.now()), id: c.id, commit: c.commit,
      players: c.order.length, tickets: tot, mine: { m: x.m, g: x.g, s: x.s || {} }, fund: { gold: Math.floor(c.gold), gems: Math.floor(c.gems) },
      sets, nextSet: sets < CFG.maxSets ? sets * CFG.setPer - tot : null, prizes: Object.values(sum),
      sj: S().lotSj !== false ? { boost: Math.max(1, Math.min(CFG.sjBoostMax, +c.sjBoost || 1)), list: CFG.sj.map(([amt, N]) => ({ amt, one: Math.round(N / Math.max(1, Math.min(CFG.sjBoostMax, +c.sjBoost || 1))) })) } : null,
      day: { got: L.day === dayKey(), streak: L.day === dayKey() || L.day === dayKey(Date.now() - 864e5) ? (L.streak || 0) : 0, n: CFG.dayTicket, need: CFG.streakDays },
      buy: { gold: CFG.goldPrice, gem: CFG.gemPrice, goldLeft: CFG.goldWeek - (wk(L, 'bw').n), gemLeft: CFG.gemWeek - (wk(L, 'gw').n), cap: CFG.cap, gold0: pr.gold || 0, gems0: pr.gems || 0 },
      dust: L.dust, shop: SHOP.map((s) => ({ id: s.id, name: shopName(s), icon: s.icon, art: s.art, price: s.price, own: !!(s.once && (s.give.frame ? ownFrame(pr) : (pr.titles || []).includes(s.give.title))) })),
      my: L.prizes.slice(0, 20).map((z) => ({ id: z.id, draw: z.draw, name: z.name, icon: z.icon, art: z.art, num: z.num, until: z.until, claimed: !!z.claimed, lost: !!z.lost, manual: !!z.manual })),
      last: L.last && L.last.draw === (st.hist[0] || {}).id ? L.last : null,
      hist: st.hist.slice(0, 4), lucky: (st.hist[0] || {}).lucky || null,
      cfg: { minLv: CFG.minLv, ageDays: CFG.ageDays, claimDays: CFG.claimDays, dustPer: CFG.dustPer, perUser: CFG.perUser, setPer: CFG.setPer, clanMin: CFG.clanMin, clanMembers: CFG.clanMembers },
    };
  }
  async function act(p, op, x = {}) {
    if (!on() && op !== 'view') return { error: 'Лотерея сейчас выключена' };
    switch (op) {
      case 'day': return dayClaim(p);
      case 'buy': return buy(p, x.cur === 'gems' ? 'gems' : 'gold', x.n);
      case 'claim': return claim(p, String(x.id || ''));
      case 'shop': return shop(p, String(x.id || ''));
      default: return view(p);
    }
  }
  // Проверка розыгрыша: тот же результат по раскрытому числу (для страницы проверки и тестов)
  function verify(seed, id, i, tr, total) { return numOf(seed, id, i, tr, total); }
  // Админка: состояние недели, ручные гифты, принудительный розыгрыш (только для проверки)
  function adminView() {
    const c = st.cur, prof = d.profiles();
    const pend = [];
    for (const [uid, pr] of Object.entries(prof)) for (const z of (pr.lot && pr.lot.prizes) || []) if ((z.kind === 'gift' && (z.manual || !z.claimed)) || (z.kind === 'gram' && !z.claimed)) if (!z.lost) pend.push({ uid, name: pr.name || uid, prize: z.name, kind: z.kind, claimed: !!z.claimed, manual: !!z.manual, until: z.until, id: z.id });
    return { at: c.at, id: c.id, players: c.order.length, tickets: Object.values(c.t).reduce((s, y) => s + y.m + y.g, 0), gold: Math.floor(c.gold), gems: Math.floor(c.gems),
      prizes: prizeList(c).length, extra: c.extra.length, sjBoost: Math.max(1, +c.sjBoost || 1), sj: CFG.sj, M: ranges(c).M, hist: st.hist.slice(0, 4).map((h) => ({ id: h.id, players: h.players, T: h.T, won: h.prizes.filter((z) => z.who).length, all: h.prizes.length })), pend };
  }
  function sjBoost(x) {
    const c = st.cur; if (!c || c.done) return { error: 'Недели нет' };
    const b = Math.max(1, Math.min(CFG.sjBoostMax, Math.round(+x || 1)));
    c.sjBoost = b; saveNow();
    if (b > 1 && d.cast) d.cast(`🔥 Лотерея Фортуны: шанс супер-джекпота ×${b} до розыгрыша! Билеты — в Таверне`);
    return { text: b > 1 ? `Буст супер-джекпота ×${b} до розыгрыша — объявлено всем` : 'Буст снят' };
  }
  function adminGiftDone(uid, id) { const pr = d.profiles()[uid]; const z = pr && pr.lot && pr.lot.prizes.find((q) => q.id === id); if (!z) return { error: 'Нет такого приза' }; z.manual = false; z.claimed = z.claimed || Date.now(); d.save(); return { text: 'Отмечено: подарок отправлен' }; }
  return { act, add, giftGem, onKill, track, onDaily, draw, expire, verify, view, adminView, adminGiftDone, sjBoost, st, CFG, SHOP, nextDraw, saveNow };
};
