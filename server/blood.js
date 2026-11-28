// «Кровавый сад» — недельный ивент убийств в опасных данжах.
// Очки: красный (ПК) — 3, розовый (флагнутый) — 2, мирный — 1. Неделя — с понедельника 00:00 МСК.
// Каждый день: норма очков → награда дня (самоцветы и пыль). Конец недели: топ-10 по очкам — самоцветы сразу,
// GRAM — после подтверждения администратором (админка → GRAM → «Кровавый сад»), с удержанием как у денег с продаж.
// Защита от накрутки (реальные деньги): жертва — не ниже 10 ур. и не слабее убийцы больше чем на 5 уровней,
// аккаунт жертвы старше 3 дней; одну жертву убийца засчитывает не больше 2 раз в день; своя группа и клан — не в счёт.
// Приз GRAM — аккаунтам старше 3 дней (без бана), минимум 10 очков за неделю.
module.exports = function createBlood({ store, getProfile, profilesFn, notifyUid, I, grantGram, friends, log, alert }) {
  const CFG = {
    pts: { red: 3, pink: 2, white: 1 },
    dayGoal: 10,
    dayReward: { gems: 30, dust: 2 },
    gram: [15, 10, 5, 3, 3, 3, 3, 3, 3, 3], // 51 GRAM
    gems: [500, 300, 200, 100, 100, 100, 100, 100, 100, 100],
    minWeek: 10,
    minVictimLv: 10, lvGap: 5, ageMs: 3 * 864e5, perVictimDay: 2,
  };
  const st = store.readJSON('blood.json', null) || {};
  st.on ??= false; // включается из админки → «Ивенты»
  const save = () => { try { store.writeJSON('blood.json', st); } catch (e) { console.error('blood save', e.message); } };
  const msk = (t = Date.now()) => new Date(t + 3 * 36e5);
  const dayKey = (t) => msk(t).toISOString().slice(0, 10);
  const weekKey = (t = Date.now()) => { const d = msk(t); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const weekEnds = () => { const d = msk(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 7 - ((d.getUTCDay() + 6) % 7)); return d.getTime() - 3 * 36e5; };
  function cur() {
    if (st.wk !== weekKey()) { closeWeek(); st.wk = weekKey(); st.pts = {}; st.kills = {}; }
    if (st.day !== dayKey()) { st.day = dayKey(); st.d = {}; }
    st.pts ??= {}; st.kills ??= {}; st.d ??= {};
    return st;
  }
  const lvlOf = (p) => (p.char && p.char.level) || 0;
  const oldEnough = (uid) => { const pr = getProfile(uid); return !!pr.created && Date.now() - pr.created >= CFG.ageMs; };

  // Убийство игрока в опасном данже (vs — состояние жертвы в момент смерти: red / pink / white)
  function onKill(killer, victim, vs) {
    if (!st.on || !killer || !victim || killer.uid === victim.uid) return;
    const s = cur();
    const why = lvlOf(victim) < CFG.minVictimLv ? `жертва ниже ${CFG.minVictimLv} уровня`
      : lvlOf(victim) < lvlOf(killer) - CFG.lvGap ? `жертва слабее вас больше чем на ${CFG.lvGap} уровней`
      : friends(killer, victim) ? 'своя группа или клан'
      : !oldEnough(victim.uid) ? 'аккаунт жертвы младше 3 дней' : null;
    if (why) { killer.socket.emit('chat', { sys: true, text: `🩸 Кровавый сад: убийство не засчитано — ${why}` }); return; }
    const me = (s.d[killer.uid] ??= { p: 0, v: {}, got: false });
    if ((me.v[victim.uid] || 0) >= CFG.perVictimDay) { killer.socket.emit('chat', { sys: true, text: `🩸 Кровавый сад: этого игрока сегодня уже засчитали ${CFG.perVictimDay} раза` }); return; }
    me.v[victim.uid] = (me.v[victim.uid] || 0) + 1;
    const add = CFG.pts[vs] || 1;
    me.p += add;
    s.pts[killer.uid] = (s.pts[killer.uid] || 0) + add;
    (s.kills[killer.uid] ??= { n: 0, victims: {} }).n++;
    s.kills[killer.uid].victims[victim.uid] = 1;
    let extra = '';
    if (!me.got && me.p >= CFG.dayGoal) {
      me.got = true;
      const pr = getProfile(killer.uid);
      pr.gems = (pr.gems || 0) + CFG.dayReward.gems; I.addMat(pr, 'dust', CFG.dayReward.dust);
      extra = ` · норма дня выполнена: +${CFG.dayReward.gems} 💎, пыль ×${CFG.dayReward.dust}`;
    }
    killer.socket.emit('chat', { sys: true, text: `🩸 Кровавый сад: +${add} (${vs === 'red' ? 'красный' : vs === 'pink' ? 'розовый' : 'мирный'}) · сегодня ${me.p}/${CFG.dayGoal} · за неделю ${s.pts[killer.uid]}${extra}` });
    save();
  }

  const top = (pts) => Object.entries(pts || {}).sort((a, b) => b[1] - a[1]);
  const nameOf = (uid) => { const pr = getProfile(uid); return pr.nick || pr.name || 'игрок'; };
  // Итоги прошедшей недели: самоцветы — сразу, GRAM — ждут подтверждения администратора
  function closeWeek() {
    if (!st.wk || !st.pts || st.res && st.res.wk === st.wk) return;
    const list = [];
    for (const [uid, p] of top(st.pts)) {
      if (list.length >= CFG.gram.length) break;
      const pr = getProfile(uid);
      if (p < CFG.minWeek || pr.banned || !oldEnough(uid)) continue;
      const i = list.length, k = st.kills[uid] || { n: 0, victims: {} };
      list.push({ place: i + 1, uid, name: nameOf(uid), pts: p, kills: k.n, uniq: Object.keys(k.victims || {}).length, gram: CFG.gram[i], gems: CFG.gems[i] });
      pr.gems = (pr.gems || 0) + CFG.gems[i];
      notifyUid(uid, `🩸 Кровавый сад: ${i + 1} место за неделю (${p} очков) — +${CFG.gems[i]} 💎. Приз ${CFG.gram[i]} GRAM придёт после проверки администрацией`);
    }
    st.res = { wk: st.wk, at: Date.now(), list, paid: false };
    save();
    if (list.length && alert) alert(`🩸 Кровавый сад: итоги недели ${st.wk}: призёров ${list.length}, ${list.reduce((a, x) => a + x.gram, 0)} GRAM ждут подтверждения (админка → GRAM)`);
  }
  // Админка: выплатить GRAM призёрам (один раз)
  function pay() {
    const r = st.res;
    if (!r || !r.list.length) return { error: 'Нет итогов для выплаты' };
    if (r.paid) return { error: 'Призы этой недели уже выплачены' };
    r.paid = Date.now(); save(); // сначала отметка — повторное нажатие не выплатит дважды
    for (const x of r.list) {
      grantGram(x.uid, x.gram, `Кровавый сад: ${x.place} место (неделя с ${r.wk})`);
      notifyUid(x.uid, `🩸 Кровавый сад: приз ${x.gram} GRAM зачислен — к выводу через 3 дня`);
    }
    log(`Кровавый сад ${r.wk}: выплачено ${r.list.reduce((a, x) => a + x.gram, 0)} GRAM, призёров ${r.list.length}`);
    return { text: `Выплачено ${r.list.reduce((a, x) => a + x.gram, 0)} GRAM: ${r.list.map((x) => `${x.place}. ${x.name} — ${x.gram}`).join(', ')}` };
  }
  function cancel() { // админка: не платить (например, накрутка)
    const r = st.res;
    if (!r || r.paid) return { error: r && r.paid ? 'Уже выплачено' : 'Нет итогов' };
    r.paid = -Date.now(); save(); log(`Кровавый сад ${r.wk}: выплата GRAM отменена`);
    return { text: 'Выплата GRAM за эту неделю отменена' };
  }
  function info(p) {
    const s = cur(), me = s.d[p.uid] || { p: 0, got: false }, t = top(s.pts);
    const rank = t.findIndex(([u]) => u === p.uid) + 1;
    return { on: !!st.on, day: me.p, goal: CFG.dayGoal, got: me.got, dayReward: CFG.dayReward, week: s.pts[p.uid] || 0, rank: rank || null, endsAt: weekEnds(),
      top: t.slice(0, 10).map(([u, n]) => ({ name: nameOf(u), pts: n })), gram: CFG.gram, gems: CFG.gems, pts: CFG.pts, minWeek: CFG.minWeek,
      rules: { minVictimLv: CFG.minVictimLv, lvGap: CFG.lvGap, perVictimDay: CFG.perVictimDay, ageDays: CFG.ageMs / 864e5 }, eligible: oldEnough(p.uid) };
  }
  function adminView() { cur(); return { on: !!st.on, wk: st.wk, live: top(st.pts).slice(0, 15).map(([u, n]) => ({ uid: u, name: nameOf(u), pts: n, kills: (st.kills[u] || {}).n || 0, uniq: Object.keys((st.kills[u] || {}).victims || {}).length })), res: st.res || null }; }
  function wipe() { st.pts = {}; st.kills = {}; st.d = {}; save(); } // обнуление игры: очки недели — заново; неоплаченные итоги (GRAM) остаются
  function setOn(v) { st.on = !!v; save(); return { text: st.on ? 'Кровавый сад включён' : 'Кровавый сад выключен' }; }
  setInterval(() => { try { cur(); } catch (e) { console.error('blood tick', e); } }, 60e3);
  return { onKill, info, adminView, pay, cancel, setOn, wipe, CFG };
};
