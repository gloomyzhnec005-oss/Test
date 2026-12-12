// Доска заказов (Дом ремёсел, 13.12): игроки заказывают у мастеров ковку по своему чертежу или копию чертежа.
//   Заказчик кладёт в залог чертёж, ресурсы и золото рецепта и платит за работу в ⭐ (счёт Telegram) или GRAM (баланс / кошелёк) —
//   цена задаётся в ⭐, в GRAM — по курсу игры, как у всех покупок. Неоплаченный заказ на доску не попадает и через 30 минут снимается.
//   Мастер (профессия Мастер; копии — Чертёжник) выполняет заказ сразу: работают его бонусы (шанс, «работа мастера», копии в день).
//   Успех — вещь или копия уходит заказчику, мастер получает плату в GRAM минус комиссия игры (после удержания, как продажи).
//   Неудача ковки — часть ресурсов сгорает (как у мастера), чертёж, остаток ресурсов и плата возвращаются заказчику.
//   Отмена и срок (3 дня) — залог назад; плата — тем же способом: ⭐ — звёздами (возврат Telegram), с баланса GRAM — туда же
//   (выводимые остаются выводимыми), TON из кошелька — GRAM к выводу сразу.
const NANO = 1e9;
const CFG = { fee: 0.2, minStars: 10, maxStars: 10000, days: 3, unpaidMin: 30, perUser: 5 };

module.exports = function createOrders(d) {
  const { I, players } = d;
  const st = d.store.readJSON('orders.json', null) || {};
  st.list ??= {};
  let seq = Date.now() % 1e7;
  let saveTm = null;
  const save = () => { clearTimeout(saveTm); saveTm = setTimeout(() => { try { d.store.writeJSON('orders.json', st); } catch (e) { console.error('orders save', e.message); } }, 800); };
  const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
  const online = (uid) => [...players.values()].filter((o) => o.uid === uid && !o.offline);
  const tell = (uid, text) => { const on = online(uid); if (on.length) for (const o of on) { o.socket.emit('chat', { sys: true, keep: true, text }); d.refresh(o); } else d.notifyUid(uid, text); };
  const pfOf = (pr) => (pr && pr.prof && pr.prof.id ? pr.prof : null);
  const bpName = (id) => (I.MATS[id] || {}).name || id;

  // Залог: чертёж, ресурсы и золото рецепта (ковка) или стоимость копии (ore/ess и золото по базовой цене копии)
  function pledge(type, bp) {
    const r = I.bpRecipe(bp);
    if (!r) return null;
    if (type === 'forge') return { mats: { ...r.need, [bp]: 1 }, gold: r.gold };
    const mats = { [bp]: 1 };
    for (const [k, n] of Object.entries(r.need)) if (/^(ore|ess)\d$/.test(k)) mats[k] = n;
    return { mats, gold: Math.round(r.gold * 0.6) };
  }
  const giveBack = (pr, o, burn = {}) => {
    for (const [k, n] of Object.entries(o.esc.mats)) { const left = n - (burn[k] || 0); if (left > 0) I.addMat(pr, k, left); }
    if (o.esc.gold) { pr.gold += o.esc.gold; d.Econ.gold('order', o.esc.gold); }
  };
  // Плата: ⭐ → GRAM по курсу от базовой цены (без наценки на звёзды), как у остальных покупок
  const nanoOf = (o) => d.gram.nanoOf(o.stars / d.starK);
  // Вернуть плату тем же способом, которым платили
  const BACK = 'плата вернулась тем же способом, которым вы платили';
  function refundPay(o, why) {
    const P = o.paid;
    if (!P || P.back) return;
    P.back = Date.now();
    const text = `Заказ №${o.id}: ${why} — возврат платы`;
    if (P.cur === 'GBAL' && P.parts) return d.gram.giveBack(o.uid, P.parts, text); // с баланса — в те же части (выводимые — выводимыми)
    if (P.cur === 'XTR' && P.charge && !/^(dev|zbt)/.test(P.charge)) { // звёзды — возврат Telegram
      Promise.resolve().then(() => d.refundStars(o.uid, P.charge)).catch((e) => { // не вышло (бот недоступен) — GRAM к выводу, чтобы деньги не пропали
        console.error('order stars refund', o.id, e && e.message);
        d.gram.freeCredit(o.uid, nanoOf(o), `${text}: звёзды вернуть не удалось — GRAM к выводу`);
        P.backGram = true; save();
        tell(o.uid, `📋 Заказ №${o.id}: звёзды вернуть не удалось — плата начислена в GRAM, их можно вывести`);
      });
      return;
    }
    if (P.cur === 'GRAM' || P.cur === 'TON') return d.gram.freeCredit(o.uid, nanoOf(o), text); // из кошелька (server/ton.js: currency 'GRAM') — GRAM к выводу
    d.gram.depCredit(o.uid, nanoOf(o), text); // тестовая оплата
  }

  // ---------- Заказчик ----------
  function create(p, x) {
    const pr = d.getProfile(p.uid);
    if (!/^tg/.test(p.uid)) return { error: 'Заказы — для игроков из Telegram' };
    const type = x.type === 'copy' ? 'copy' : 'forge', bp = String(x.bp || ''), B = I.MATS[bp];
    if (!B || B.kind !== 'bp' || !((pr.mats || {})[bp] > 0)) return { error: 'Выберите свой чертёж' };
    const stars = Math.round(+x.stars || 0);
    if (!(stars >= CFG.minStars && stars <= CFG.maxStars)) return { error: `Плата за работу — от ${CFG.minStars} до ${fmt(CFG.maxStars)} ⭐` };
    if (Object.values(st.list).filter((o) => o.uid === p.uid && ['unpaid', 'open'].includes(o.st)).length >= CFG.perUser) return { error: `Не больше ${CFG.perUser} заказов сразу` };
    let master = null;
    if (x.master) {
      const mp = d.profiles()[x.master], mf = pfOf(mp);
      if (!mp || !mf || mf.id !== 'craft' || x.master === p.uid) return { error: 'Мастер не найден' };
      if (type === 'copy' && mf.b30 !== 'draft') return { error: 'Копии делает Чертёжник' };
      master = x.master;
    }
    const esc = pledge(type, bp);
    if (pr.gold < esc.gold) return { error: `Для залога нужно ${fmt(esc.gold)} 💰` };
    const miss = Object.entries(esc.mats).filter(([k, n]) => ((pr.mats || {})[k] || 0) < n);
    if (miss.length) return { error: `Для залога не хватает: ${miss.map(([k, n]) => `${I.MATS[k].name} ×${n - ((pr.mats || {})[k] || 0)}`).join(', ')}` };
    I.takeMats(pr, esc.mats); pr.gold -= esc.gold; d.Econ.gold('order', -esc.gold);
    const id = String(++seq);
    st.list[id] = { id, uid: p.uid, name: p.name, type, bp, rar: B.rar, tier: B.tier, set: !!B.set, stars, esc, master, masterName: master ? d.profiles()[master].name : null, st: 'unpaid', at: Date.now() };
    save(); d.refresh(p); d.save();
    return { ok: true, id, stars };
  }
  // Проверка перед оплатой (server/index.js → isValidPayload) и сама оплата (onPaid)
  const payable = (id, uid) => { const o = st.list[id]; return !!o && o.uid === uid && o.st === 'unpaid'; };
  const invoice = (id) => { const o = st.list[id]; return o && { title: `Заказ №${o.id}`, description: `${o.type === 'forge' ? 'Ковка' : 'Копия'}: ${bpName(o.bp)}`.slice(0, 255), stars: o.stars }; };
  const known = (id, uid) => { const o = st.list[id]; return !!o && o.uid === uid; };
  function paid(id, uid, info) {
    const o = st.list[id];
    if (!o || o.uid !== uid) return false;
    if (o.st !== 'unpaid') { // деньги пришли, а заказ уже снят (срок оплаты вышел) — вернуть плату
      if (!o.paid) { o.paid = { cur: info.currency || 'XTR', at: Date.now(), charge: info.charge, parts: info.parts }; refundPay(o, 'оплата пришла после снятия заказа'); save(); tell(uid, `📋 Заказ №${o.id} уже был снят — ${BACK}`); }
      return true;
    }
    o.st = 'open'; o.paid = { cur: info.currency || 'XTR', at: Date.now(), charge: info.charge, parts: info.parts }; o.openAt = Date.now();
    save();
    tell(uid, `📋 Заказ №${o.id} оплачен и висит на доске заказов${o.master ? ` — ждёт мастера ${o.masterName}` : ''}`);
    if (o.master) tell(o.master, `📋 Вам заказ №${o.id} от ${o.name}: ${o.type === 'forge' ? 'ковка' : 'копия'} «${bpName(o.bp)}», плата ${fmt(o.stars)} ⭐. Дом ремёсел → Заказы`);
    return true;
  }
  function cancel(p, id) {
    const o = st.list[id];
    if (!o || o.uid !== p.uid || !['unpaid', 'open'].includes(o.st)) return { error: 'Этот заказ уже не отменить' };
    close(o, 'canceled', 'заказ отменён');
    return { toast: o.paid ? `Заказ отменён: залог вернулся, ${BACK}` : 'Заказ отменён, залог вернулся' };
  }
  function close(o, status, why) {
    const pr = d.profiles()[o.uid];
    if (pr) giveBack(pr, o);
    refundPay(o, why);
    o.st = status; o.doneAt = Date.now();
    save(); d.save();
    if (status === 'expired') tell(o.uid, `📋 Заказ №${o.id} никто не взял за ${CFG.days} дня — залог вернулся${o.paid ? `, ${BACK}` : ''}`);
    else for (const x of online(o.uid)) d.refresh(x);
  }

  // ---------- Мастер ----------
  function work(p, id) {
    const o = st.list[id], pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!o || o.st !== 'open') return { error: 'Заказ уже выполнен или снят' };
    if (o.uid === p.uid) return { error: 'Свой заказ выполнить нельзя' };
    if (o.master && o.master !== p.uid) return { error: `Этот заказ — для мастера ${o.masterName}` };
    if (!pf || pf.id !== 'craft') return { error: 'Заказы выполняет Мастер' };
    if (!/^tg/.test(p.uid)) return { error: 'Заказы — для игроков из Telegram' };
    const cpr = d.profiles()[o.uid];
    if (!cpr) return { error: 'Заказчик не найден' };
    const pay = nanoOf(o), mine = Math.round(pay * (1 - CFG.fee));
    if (o.type === 'copy') {
      const r = d.craft.copyFor(p, pr, o.bp); // проверки Чертёжника: уровень, комплекты, копии в день
      if (r.error) return r;
      giveBack(cpr, { esc: { mats: { [o.bp]: 1 }, gold: 0 } }); // чертёж — назад заказчику
      const spare = o.esc.gold - r.gold; if (spare > 0) { cpr.gold += spare; d.Econ.gold('order', spare); } // Копировщику копия дешевле — разница заказчику
      for (const [k, n] of Object.entries(o.esc.mats)) if (k !== o.bp && n - (r.mats[k] || 0) > 0) I.addMat(cpr, k, n - (r.mats[k] || 0));
      I.addMat(cpr, r.out, 1);
      return finish(p, o, mine, pay, `копия «${I.MATS[r.out].name}»`);
    }
    // Ковка: бонусы мастера; ресурсы и золото — из залога
    const R = I.bpRecipe(o.bp), pm = d.craft.forgeMods(pr, R);
    const chance = Math.min(1, R.chance + pm.chance);
    const gold = Math.round(R.gold * pm.goldK);
    if (Math.random() >= chance) {
      const burn = Object.fromEntries(Object.entries(R.need).map(([k, n]) => [k, Math.ceil(n * pm.lose)]));
      giveBack(cpr, { esc: { mats: o.esc.mats, gold: o.esc.gold - gold } }, burn); // золото рецепта сгорело, как в кузнице
      d.craft.onForge(p, pr, R, false);
      refundPay(o, 'ковка не удалась');
      o.st = 'failed'; o.by = p.uid; o.byName = p.name; o.doneAt = Date.now();
      save(); d.save();
      tell(o.uid, `📋 Заказ №${o.id}: ковка «${bpName(o.bp)}» у мастера ${p.name} не удалась (шанс ${Math.round(chance * 100)}%). Сгорело ${pm.lose < 0.5 ? 'четверть' : 'половина'} ресурсов и золото рецепта; чертёж и остальное вернулись, ${BACK}`);
      return { toast: `💥 Ковка не удалась (шанс ${Math.round(chance * 100)}%) — заказ закрыт, плата вернулась заказчику` };
    }
    const it = I.createItem(R.cat, R.rar, R.tier, R.tpl);
    it.smith = p.name;
    if (pm.mw) it.mw = Math.round(pm.mw * 10) / 10;
    I.addItem(cpr, it, 999, false); // в сумку сверх лимита, как покупки
    const spare = o.esc.gold - gold; if (spare > 0) { cpr.gold += spare; d.Econ.gold('order', spare); } // скидка мастера — заказчику
    d.craft.onForge(p, pr, R, true);
    return finish(p, o, mine, pay, `вещь «${I.itemView(it).name}»${it.mw ? ` (работа мастера +${it.mw}%)` : ''}`);
  }
  function finish(p, o, mine, pay, what) {
    d.gram.grant(p.uid, mine, 'sale', `Заказ №${o.id} от ${o.name}: ${what}`);
    if (o.paid && o.paid.cur === 'GBAL') d.gram.houseAdd(pay - mine); // с баланса: плата была заморожена (Trade.take) — комиссия игре
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (pf) { pf.ord = (pf.ord || 0) + 1; pf.ordGram = (pf.ordGram || 0) + mine; }
    o.st = 'done'; o.by = p.uid; o.byName = p.name; o.doneAt = Date.now(); o.what = what;
    save(); d.refresh(p); d.save();
    tell(o.uid, `📋 Заказ №${o.id} выполнен мастером ${p.name}: ${what} — уже у вас в сумке`);
    return { toast: `📋 Заказ выполнен: ${what}. Плата ${(mine / NANO).toFixed(2)} GRAM — на баланс после удержания` };
  }

  // ---------- Окно ----------
  const view = (o, uid, pr) => {
    const pf = pfOf(pr), R = I.bpRecipe(o.bp);
    let chance = null, why = '';
    if (pf && pf.id === 'craft' && R) {
      if (o.type === 'forge') chance = Math.min(1, R.chance + d.craft.forgeMods(pr, R).chance);
      else why = d.craft.copyWhy(pr, o.bp) || '';
    } else why = o.type === 'copy' ? 'Копии делает Чертёжник' : 'Заказы выполняет Мастер';
    if (o.master && o.master !== uid) why = `Для мастера ${o.masterName}`;
    return { id: o.id, type: o.type, bp: bpName(o.bp), rar: o.rar, color: (I.MATS[o.bp] || {}).color, tier: o.tier, set: o.set, stars: o.stars, gram: nanoOf(o) / NANO * (1 - CFG.fee),
      name: o.name, mine: o.uid === uid, master: o.masterName, forMe: o.master === uid, st: o.st, at: o.at, chance, why, by: o.byName || null, what: o.what || null };
  };
  function board(p) {
    const pr = d.getProfile(p.uid);
    const open = Object.values(st.list).filter((o) => o.st === 'open' && o.uid !== p.uid).sort((a, b) => (b.master === p.uid) - (a.master === p.uid) || b.stars - a.stars).slice(0, 60).map((o) => view(o, p.uid, pr));
    const mine = Object.values(st.list).filter((o) => o.uid === p.uid).sort((a, b) => b.at - a.at).slice(0, 20).map((o) => view(o, p.uid, pr));
    const done = Object.values(st.list).filter((o) => o.by === p.uid && o.st === 'done').length;
    return { open, mine, done, fee: CFG.fee, min: CFG.minStars, max: CFG.maxStars, days: CFG.days };
  }
  // Свои чертежи для нового заказа и залог по каждому
  function form(p) {
    const pr = d.getProfile(p.uid), M = pr.mats || {};
    const bps = Object.keys(M).filter((k) => M[k] > 0 && I.MATS[k] && I.MATS[k].kind === 'bp').map((id) => {
      const B = I.MATS[id], f = pledge('forge', id), c = pledge('copy', id);
      const cells = (e) => Object.entries(e.mats).filter(([k]) => k !== id).map(([k, n]) => ({ ...I.matView(k, n), need: n, have: M[k] || 0 }));
      return { id, name: B.name, color: B.color, tier: B.tier, rar: B.rar, set: !!B.set, forge: { gold: f.gold, mats: cells(f) }, copy: { gold: c.gold, mats: cells(c) } };
    });
    return { bps, gold: pr.gold, masters: masters(p.uid) };
  }
  function masters(me) {
    const out = [];
    for (const [uid, pr] of Object.entries(d.profiles())) {
      const pf = pfOf(pr);
      if (uid !== me && pf && pf.id === 'craft' && pf.lv >= 5 && /^tg/.test(uid)) out.push({ uid, name: pr.name || 'Мастер', lv: pf.lv, t: d.craft.title(pr), ord: pf.ord || 0, copy: pf.b30 === 'draft' });
    }
    return out.sort((a, b) => b.ord - a.ord || b.lv - a.lv).slice(0, 30);
  }
  function act(p, op, x) {
    switch (op) {
      case 'ordBoard': return board(p);
      case 'ordForm': return form(p);
      case 'ordNew': return create(p, x);
      case 'ordCancel': return cancel(p, String(x.id || ''));
      case 'ordWork': return work(p, String(x.id || ''));
      default: return null;
    }
  }
  // Неоплаченные — снять через 30 минут, оплаченные — через 3 дня; закрытые — убрать из списка через 14 дней
  setInterval(() => {
    const now = Date.now();
    for (const o of Object.values(st.list)) {
      if (o.st === 'unpaid' && now - o.at > CFG.unpaidMin * 60e3) close(o, 'canceled', 'не оплачен');
      else if (o.st === 'open' && now - (o.openAt || o.at) > CFG.days * 864e5) close(o, 'expired', 'срок вышел');
      else if (!['unpaid', 'open'].includes(o.st) && now - (o.doneAt || o.at) > 14 * 864e5) { delete st.list[o.id]; save(); }
    }
  }, 30e3).unref();
  return { act, payable, known, invoice, paid, CFG };
};
