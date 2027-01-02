// «Искры недели» — фонд GRAM, который администратор задаёт на неделю (админка → Ивенты), делится между всеми,
// кто играл, а не только топом. Неделя — с понедельника 00:00 МСК.
// Искры (✨): минута ручного боя в данже — 1 искра (не автобой; монстр не слабее героя больше чем на 5 уровней;
// герой сам бил монстров последнюю минуту). Потолок обычных искр — 150 в день (≈2,5 ч игры), 750 в неделю.
// Опасный данж — сверху бонусные искры (свой потолок, тоже 150 / 750): +1 за минуту боя там, +10 за засчитанное
// убийство игрока, +10 за босса, +3 за полубосса. Так в опасном данже можно получить вдвое больше.
// Конец недели: фонд (сумма недели + перенос) делится пропорционально искрам; одному — не больше 5% фонда;
// нераздачу переносим на следующую неделю (не больше суммы недели). GRAM — как приз ивента: к выводу через 3 дня.
// Условия: уровень героя от CFG.minLv, аккаунт старше CFG.ageDays дней, без бана, за неделю не меньше 60 искр.
// 30.12: автофарм тоже даёт искры — «автоискры»: 0,25 за минуту боя на автобое, до 120 в день; их доля в выплате —
// не больше 0,1 GRAM за день (0,7 за неделю), остаток остаётся в фонде. Пополнение фонда доходом игры: в понедельник
// st.pct % чистого дохода прошлой недели (econWeek из server/index.js) добавляется к фонду новой недели.
module.exports = function createSparks({ store, getProfile, notifyUid, grantGram, friends, log, alert, econWeek, towerWeek }) {
  const CFG = {
    dayBase: 150, weekBase: 750, // обычные искры: минута боя = 1
    dayBonus: 150, weekBonus: 750, // бонус опасного данжа
    pkMin: 1, pvp: 10, boss: 10, mini: 3,
    lowGap: 5, // монстр ниже героя больше чем на 5 уровней — искр нет
    minWeek: 60, shareCap: 0.05, perVictimDay: 2, victimGap: 5,
    autoMin: 0.25, dayAuto: 120, weekAuto: 840, autoGramDay: 0.1, // автофарм
    // 2.01 (опрос): 10% фонда — топ-5 Башни недели (лучший этаж, от 20-го; при равенстве — кто раньше). Делёж 40/25/15/10/10%
    tower: { pct: 0.1, minF: 20, share: [0.4, 0.25, 0.15, 0.1, 0.1] },
  };
  const st = store.readJSON('sparks.json', null) || {};
  st.budget ??= 0; st.carry ??= 0; st.minLv ??= 15; st.ageDays ??= 7; st.res ??= []; st.maxOne ??= 0; st.minPay ??= 0; st.pct ??= 0; st.add ??= 0;
  let dirty = false;
  const save = () => { dirty = false; try { store.writeJSON('sparks.json', st); } catch (e) { console.error('sparks save', e.message); } };
  const touch = () => { dirty = true; };
  setInterval(() => { if (dirty) save(); }, 30e3).unref();

  const msk = (t = Date.now()) => new Date(t + 3 * 36e5);
  const dayKey = (t) => msk(t).toISOString().slice(0, 10);
  const weekKey = (t = Date.now()) => { const d = msk(t); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const weekEnds = () => { const d = msk(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 7 - ((d.getUTCDay() + 6) % 7)); return d.getTime() - 3 * 36e5; };
  const r2 = (x) => Math.floor(x * 100) / 100;
  const on = () => st.budget > 0;
  const pool = () => r2(st.budget + st.carry + (st.add || 0)); // своя сумма + перенос + доля дохода игры
  const nameOf = (uid) => { const pr = getProfile(uid); return (pr && (pr.nick || pr.name)) || 'игрок'; };

  function cur() {
    if (st.wk !== weekKey()) { closeWeek(); st.wk = weekKey(); st.w = {}; touch(); }
    if (st.day !== dayKey()) { st.day = dayKey(); st.d = {}; touch(); }
    st.w ??= {}; st.d ??= {};
    return st;
  }
  // Кто может получать искры: уровень, возраст аккаунта, без бана
  const why = (p) => {
    const pr = getProfile(p.uid);
    if (!pr || pr.banned) return 'аккаунт заблокирован';
    if ((p.char && p.char.level || 0) < st.minLv) return `искры — с ${st.minLv} уровня`;
    if (!pr.created || Date.now() - pr.created < st.ageDays * 864e5) return `искры — аккаунтам старше ${st.ageDays} дней`;
    return null;
  };
  const manual = (p) => p && !p.autofarm && !p.afBot && !p.offline && p.socket;
  const me = (uid) => { const s = cur(); const w = (s.w[uid] ??= { b: 0, x: 0 }), d = (s.d[uid] ??= { b: 0, x: 0, m: 0, v: {} }); w.a ??= 0; d.a ??= 0; return { w, d }; };
  const sumOf = (x) => (x.b || 0) + (x.x || 0) + Math.floor(x.a || 0);
  // Начислить: kind 'b' — обычные, 'x' — бонус опасного данжа; возвращает, сколько реально начислено (с учётом потолков)
  function add(uid, kind, n) {
    const { w, d } = me(uid);
    let dayCap = kind === 'b' ? CFG.dayBase : kind === 'a' ? CFG.dayAuto : CFG.dayBonus, weekCap = kind === 'b' ? CFG.weekBase : kind === 'a' ? CFG.weekAuto : CFG.weekBonus;
    if (require('./ny27').night()) { weekCap += dayCap; dayCap *= 2; n *= 2; } // 31.12: «Новогодняя ночь» — искры ×2 (и лимит дня ×2)
    const got = Math.max(0, Math.min(n, dayCap - d[kind], weekCap - w[kind]));
    if (got) { d[kind] += got; w[kind] += got; touch(); }
    return got;
  }
  const capMsg = (p, kind) => {
    const { d } = me(p.uid);
    if (kind === 'b' && d.b >= CFG.dayBase && !d.capB) { d.capB = 1; p.socket.emit('chat', { sys: true, text: `✨ Искры недели: на сегодня обычные искры собраны (${CFG.dayBase}). Бонусные — ещё можно в опасном данже` }); }
    if (kind === 'x' && d.x >= CFG.dayBonus && !d.capX) { d.capX = 1; p.socket.emit('chat', { sys: true, text: `✨ Искры недели: бонус опасного данжа на сегодня собран (${CFG.dayBonus})` }); }
  };

  // Убийство монстра (killer — убийца или союзник рядом, которому достался опыт). isPk — опасный данж
  function onMonsterKill(p, m, isPk, isDungeon) {
    if (!on() || !p || !m || !isDungeon || m.rank === 'summon' || m.pvpOf) return;
    if ((m.level || 1) < (p.char.level || 1) - CFG.lowGap) return; // слабые монстры — не в счёт
    if (!manual(p)) { // автобой (и автобой без игрока): 0,25 автоискры за минуту боя
      if (!(p.autofarm || p.afBot) || why(p)) return;
      const { d } = me(p.uid), min = Math.floor(Date.now() / 60e3);
      if (d.am !== min) { d.am = min; add(p.uid, 'a', CFG.autoMin); }
      return;
    }
    if (!(Date.now() - (p.lastFight || 0) < 60e3)) return; // сам не бил — не в счёт (стоять рядом с группой мало)
    if (why(p)) return;
    const { d } = me(p.uid), min = Math.floor(Date.now() / 60e3);
    if (d.m !== min) { // одна искра за минуту боя
      d.m = min;
      add(p.uid, 'b', 1); capMsg(p, 'b');
      if (isPk) { add(p.uid, 'x', CFG.pkMin); capMsg(p, 'x'); }
    }
    if (isPk && (m.rank === 'boss' || m.rank === 'mini')) {
      const n = add(p.uid, 'x', m.rank === 'boss' ? CFG.boss : CFG.mini);
      if (n) p.socket.emit('chat', { sys: true, text: `✨ Искры недели: +${n} за ${m.rank === 'boss' ? 'босса' : 'полубосса'} опасного данжа` });
      capMsg(p, 'x');
    }
  }
  // 2.01 (опрос: «больше способов заработать GRAM»): бонусные искры за подвиги — Страж печатей, мировой босс. Фонд тот же
  function feat(p, n, label) {
    if (!on() || !p || !p.uid || why(p)) return 0;
    const got = add(p.uid, 'x', n);
    if (got && p.socket) p.socket.emit('chat', { sys: true, text: `✨ Искры недели: +${got} за ${label}` });
    return got;
  }
  // Убийство игрока в опасном данже
  function onPvpKill(killer, victim) {
    if (!on() || !killer || !victim || killer.uid === victim.uid || !manual(killer) || why(killer)) return;
    const lv = (x) => (x.char && x.char.level) || 0, vpr = getProfile(victim.uid);
    const no = lv(victim) < st.minLv ? `жертва ниже ${st.minLv} уровня`
      : lv(victim) < lv(killer) - CFG.victimGap ? `жертва слабее вас больше чем на ${CFG.victimGap} уровней`
      : friends(killer, victim) ? 'своя группа или клан'
      : !vpr || !vpr.created || Date.now() - vpr.created < st.ageDays * 864e5 ? `аккаунт жертвы младше ${st.ageDays} дней` : null;
    if (no) { killer.socket.emit('chat', { sys: true, text: `✨ Искры недели: убийство не засчитано — ${no}` }); return; }
    const { d } = me(killer.uid);
    if ((d.v[victim.uid] || 0) >= CFG.perVictimDay) { killer.socket.emit('chat', { sys: true, text: `✨ Искры недели: этого игрока сегодня уже засчитали ${CFG.perVictimDay} раза` }); return; }
    d.v[victim.uid] = (d.v[victim.uid] || 0) + 1;
    const n = add(killer.uid, 'x', CFG.pvp);
    killer.socket.emit('chat', { sys: true, text: n ? `✨ Искры недели: +${n} за победу над игроком` : '✨ Искры недели: бонус опасного данжа на сегодня уже собран' });
    capMsg(killer, 'x');
  }

  // Делёж фонда: пропорционально искрам, не больше shareCap фонда и не больше st.maxOne GRAM одному.
  // Излишек сверх потолка делится между остальными (пока есть кому). Меньше st.minPay — не платим (остаётся в фонде)
  function split(total, ws) {
    const list = ws.filter((x) => x.n >= CFG.minWeek);
    if (!list.length || !(total > 0)) return { list: [], paid: 0 };
    const cap = Math.min(total * CFG.shareCap, st.maxOne > 0 ? st.maxOne : Infinity), min = Math.max(0.01, st.minPay || 0);
    const g = new Map(); let left = total, rest = list;
    for (let k = 0; k < 20 && rest.length && left > 0.005; k++) {
      const S = rest.reduce((a, x) => a + x.n, 0), over = [];
      for (const x of rest) { const v = (left * x.n) / S; if (v >= cap) over.push(x); }
      if (!over.length) { for (const x of rest) g.set(x.uid, (left * x.n) / S); left = 0; break; }
      for (const x of over) { g.set(x.uid, cap); left -= cap; }
      rest = rest.filter((x) => !over.includes(x));
    }
    // Доля за автоискры — не больше 0,1 GRAM в день (0,7 в неделю); срезанное остаётся в фонде (перенос)
    const autoCap = CFG.autoGramDay * 7;
    for (const x of list) { const v = g.get(x.uid) || 0, part = x.a && x.n ? (v * Math.floor(x.a)) / x.n : 0; if (part > autoCap) g.set(x.uid, v - (part - autoCap)); }
    const out = list.map((x) => ({ ...x, gram: Math.floor((g.get(x.uid) || 0) * 100) / 100 })).filter((x) => x.gram >= min).sort((a, b) => b.n - a.n);
    return { list: out, paid: r2(out.reduce((a, x) => a + x.gram, 0)) };
  }
  // Топ Башни недели: те же условия, что и для искр (не в бане, уровень, возраст аккаунта)
  function towerTop(wk, total = pool()) {
    if (!towerWeek || !(total > 0)) return [];
    const T = CFG.tower, part = total * T.pct, out = [];
    for (const x of towerWeek(wk)) {
      if (out.length >= T.share.length || x.f < T.minF) break;
      const pr = getProfile(x.uid);
      if (!pr || pr.banned || !pr.created || Date.now() - pr.created < st.ageDays * 864e5) continue;
      const g = r2(part * T.share[out.length]);
      if (g > 0) out.push({ uid: x.uid, f: x.f, place: out.length + 1, gram: g });
    }
    return out;
  }
  const sPool = () => r2(pool() - towerTop(cur().wk).reduce((a, x) => a + x.gram, 0)); // фонд искр без доли Башни
  function closeWeek() {
    if (!st.wk || !st.w || st.res.some((r) => r.wk === st.wk)) return;
    const total = pool();
    if (!(st.budget > 0)) return; // фонд выключен — ничего не платим (искры этой недели не копились)
    const ws = Object.entries(st.w).map(([uid, x]) => ({ uid, n: sumOf(x), b: x.b || 0, x: x.x || 0, a: Math.floor(x.a || 0) }))
      .filter((x) => { const pr = getProfile(x.uid); return pr && !pr.banned; });
    const tw = towerTop(st.wk), twPaid = r2(tw.reduce((a, x) => a + x.gram, 0));
    const { list, paid: sPaid } = split(r2(total - twPaid), ws), paid = r2(sPaid + twPaid);
    const r = { wk: st.wk, at: Date.now(), budget: st.budget, add: st.add || 0, pool: total, paid, n: list.length, tower: tw.map((x) => ({ ...x, name: nameOf(x.uid) })), list: list.map((x) => ({ uid: x.uid, name: nameOf(x.uid), n: x.n, b: x.b, x: x.x, a: x.a, gram: x.gram })) };
    st.carry = r2(Math.min(st.budget + (st.add || 0), total - paid)); // нераздачу — на следующую неделю, но не больше суммы недели
    // Доля дохода игры на новую неделю: st.pct % чистого дохода закрытой недели (выплаты Искр в расходы не входят — это и есть фонд)
    try { const e = econWeek ? econWeek(r.wk) : null; r.econ = e; st.add = e && st.pct > 0 ? r2(Math.max(0, e.net) * st.pct / 100) : 0; } catch (err) { console.error('sparks econ', err); st.add = 0; }
    st.res.unshift(r); st.res.length = Math.min(st.res.length, 12);
    save(); // сначала отметка недели — перезапуск посреди выплаты не заплатит дважды
    for (const x of r.list) {
      try { grantGram(x.uid, x.gram, `Искры недели (с ${r.wk}): ${x.n} ✨`); } catch (e) { console.error('sparks pay', e); }
      notifyUid(x.uid, `✨ Искры недели: за ${x.n} искр вам начислено ${x.gram} GRAM на GRAM-кошелёк (меню → 💎 GRAM). Вывести можно через 3 дня, тратить в игре — сразу`);
    }
    for (const x of tw) {
      try { grantGram(x.uid, x.gram, `Башня недели (с ${r.wk}): ${x.place} место, ${x.f} этаж`); } catch (e) { console.error('sparks tower pay', e); }
      notifyUid(x.uid, `🗼 Башня недели: ${x.place} место (${x.f} этаж) — ${x.gram} GRAM из фонда Искр на GRAM-кошелёк. Вывести можно через 3 дня`);
    }
    log(`Искры недели ${r.wk}: фонд ${total} GRAM, выплачено ${paid} GRAM, игроков ${r.n}, перенос ${st.carry}`);
    if (alert) alert(`✨ Искры недели ${r.wk}: выплачено ${paid} GRAM, игроков ${r.n} (админка → Ивенты)`);
  }
  // Сколько получит игрок, если неделя закончится сейчас
  function estimate(uid) {
    const ws = Object.entries(cur().w).map(([u, x]) => ({ uid: u, n: sumOf(x), a: Math.floor(x.a || 0) }));
    const { list } = split(sPool(), ws);
    const mine = list.find((x) => x.uid === uid);
    return { gram: mine ? mine.gram : 0, players: list.length };
  }

  function info(p) {
    const s = cur(), w = s.w[p.uid] || { b: 0, x: 0 }, d = s.d[p.uid] || { b: 0, x: 0 }, e = estimate(p.uid);
    // Сколько стоит час ручного боя сейчас (≈60 искр): разница оценки с +60 искрами
    let hour = 0;
    try { const ws = Object.entries(s.w).map(([u, x]) => ({ uid: u, n: sumOf(x) + (u === p.uid ? 60 : 0), a: Math.floor(x.a || 0) })); if (!s.w[p.uid]) ws.push({ uid: p.uid, n: 60, a: 0 });
      const m = split(sPool(), ws).list.find((x) => x.uid === p.uid); hour = r2(Math.max(0, (m ? m.gram : 0) - e.gram)); } catch { /* оценка — не главное */ }
    return { on: on(), pool: pool(), add: st.add || 0, budget: st.budget, endsAt: weekEnds(), why: why(p), cfg: { ...CFG, minLv: st.minLv, ageDays: st.ageDays, maxOne: st.maxOne, minPay: st.minPay },
      day: { b: d.b, x: d.x, a: Math.floor(d.a || 0) }, week: { b: w.b, x: w.x, a: Math.floor(w.a || 0) }, est: e.gram, players: e.players, hour,
      tower: on() ? towerTop(s.wk).map((x) => ({ place: x.place, f: x.f, gram: x.gram, name: nameOf(x.uid), me: x.uid === p.uid })) : [] };
  }
  const listItem = () => (on() ? { id: 'sparks', icon: '✨', name: 'Искры недели', short: `Фонд ${pool()} GRAM делится между всеми, кто играл`, start: 0, end: weekEnds(), live: true } : null);
  function adminView() {
    const s = cur();
    const ws = Object.entries(s.w).map(([uid, x]) => ({ uid, n: sumOf(x), b: x.b || 0, x: x.x || 0, a: Math.floor(x.a || 0) }));
    const { list, paid } = split(pool(), ws);
    return { budget: st.budget, carry: st.carry, pool: pool(), add: st.add || 0, pct: st.pct, econ: econWeek ? econWeek(s.wk) : null, maxOne: st.maxOne, minPay: st.minPay, minLv: st.minLv, ageDays: st.ageDays, wk: s.wk, endsAt: weekEnds(), cfg: CFG,
      earners: ws.filter((x) => x.n > 0).length, qualified: list.length, sum: ws.reduce((a, x) => a + x.n, 0), willPay: paid,
      live: list.slice(0, 30).map((x) => ({ ...x, name: nameOf(x.uid) })), res: st.res.slice(0, 6) };
  }
  function set(d) {
    const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
    const b = num(d.budget, 0, 10000), lv = num(d.minLv, 1, 60), age = num(d.ageDays, 0, 60);
    const mx = d.maxOne === undefined ? st.maxOne : num(d.maxOne, 0, 10000), mn = d.minPay === undefined ? st.minPay : num(d.minPay, 0, 100);
    if (mx === null || mn === null) return { error: 'Проверьте числа' };
    st.maxOne = r2(mx); st.minPay = r2(mn);
    if (d.pct !== undefined) { const pc = num(d.pct, 0, 50); if (pc === null) return { error: 'Проверьте числа' }; st.pct = Math.round(pc); } // не больше 50% дохода
    if (b === null || lv === null || age === null) return { error: 'Проверьте числа' };
    cur();
    const was = st.budget;
    st.budget = r2(b); st.minLv = Math.round(lv); st.ageDays = Math.round(age);
    if (!st.budget) st.carry = 0; // выключили — перенос сгорает (это не деньги игроков, а несостоявшийся фонд)
    save();
    return { text: st.budget ? `Искры недели: фонд ${st.budget} GRAM в неделю${was ? '' : ' — включено'}, с ${st.minLv} ур., аккаунт старше ${st.ageDays} дн.${st.maxOne ? `, одному до ${st.maxOne}` : ''}${st.minPay ? `, от ${st.minPay}` : ''}` : 'Искры недели выключены' };
  }
  function wipe() { st.w = {}; st.d = {}; save(); }
  setInterval(() => { try { cur(); } catch (e) { console.error('sparks tick', e); } }, 60e3).unref();
  return { on, onMonsterKill, onPvpKill, feat, info, listItem, adminView, set, wipe, _test: { split, closeWeek, st, CFG, add, cur } };
};
