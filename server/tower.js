// Бесконечная башня: одиночное испытание силы героя. Этаж — комната с монстрами, 90 секунд на этаж.
// Каждый 5-й этаж — полубосс, каждый 10-й — босс. Монстры растут с этажом (уровень 3 + этаж до 60, дальше +7% за этаж).
// Без зелий и без автобоя (зона как у выживания). Погиб или не успел — попытка окончена.
// 20.12: одна попытка в день; новая — с лучшего этажа месяца минус 5 (кратно 5 + 1). Монстры на 15% крепче (с 10-го этажа —
// сильнее выживания). Награды — за рубежи 5, 10 … 50, 60 … 100, 125 … 200, 250, 300 …: каждый рубеж — раз в месяц
// (1-го числа по МСК всё с нуля, повторное прохождение того же этажа в этом месяце наград не даёт), плюс золото за новый этаж месяца.
// Рейтинг — месяц по лучшему этажу (при равенстве — кто раньше); топ-10 месяца получают самоцветы.
module.exports = function createTower(dep) {
  const { world, players, monsters, D, X, store, getProfile, profilesFn, notifyUid, moveToZone, markDirty, I, evCast } = dep;
  const T = { floorMs: 90e3, tries: 1, back: 5, prize: [2500, 1500, 1000, 600, 500, 400, 300, 300, 200, 200], startDelay: 3000, hard: 1.15 };
  const st = store.readJSON('tower.json', null) || { paidWk: null };
  // Рубежи: каждые 5 до 50, каждые 10 до 100, каждые 25 до 200, дальше каждые 50
  const isMile = (f) => f > 0 && (f <= 50 ? f % 5 === 0 : f <= 100 ? f % 10 === 0 : f <= 200 ? f % 25 === 0 : f % 50 === 0);
  const tierOf = (f) => (f <= 20 ? 1 : f <= 40 ? 2 : f <= 60 ? 3 : 4);
  function mileReward(f) {
    const t = tierOf(f), r = { gold: 0, gems: 0, mats: {} };
    const add = (k, n) => { r.mats[k] = (r.mats[k] || 0) + n; };
    if (f <= 50) {
      r.gold = 150 * f; add('dust', Math.ceil(f / 5)); add(`ess${t}`, 5);
      if (f % 10 === 0) { r.gems = 30 + f; add(`core${t}`, 1); add('chestWander', 1); }
      if (f === 25 || f === 50) add('bpBox', 1);
    } else if (f < 100) { r.gold = 150 * f; r.gems = 100; add(`core${t}`, 2); add('chestWander', 2); add('bpBox', 1); add('dust', 10); }
    else if (f < 200) { r.gold = 200 * f; r.gems = 300; add(`core${t}`, 3); add('bpBox', 2); add('skillCrystal', 1); add('dust', 20); }
    else { r.gold = 200 * f; r.gems = 500; add(`core${t}`, 4); add('bpBox', 3); add('skillCrystal', 2); add('dust', 30); }
    return r;
  }
  const mileList = () => { const out = []; for (let f = 5; f <= 300; f += 5) if (isMile(f)) out.push(f); return out; };
  const mileText = (r) => [r.gems ? `${r.gems} 💎` : '', r.gold ? `${r.gold.toLocaleString('ru-RU')} 💰` : '', ...Object.entries(r.mats).map(([k, n]) => `${(I.MATS[k] || {}).name || k} ×${n}`)].filter(Boolean).join(', ');
  const save = () => { try { store.writeJSON('tower.json', st); } catch (e) { console.error('tower save', e.message); } };
  const runs = new Map(); // zoneId → { uid, floor, endAt, nextAt, cleared }
  const msk = (t = Date.now()) => new Date(t + 3 * 36e5);
  const dayKey = () => msk().toISOString().slice(0, 10);
  const weekKey = (t = Date.now()) => { const d = msk(t); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); return d.toISOString().slice(0, 10); };
  const moKey = (t = Date.now()) => msk(t).toISOString().slice(0, 7);
  const my = (pr) => {
    const t = (pr.tower ??= { max: 0, wk: null, wkBest: 0, day: null, tries: 0 });
    if (t.wk !== weekKey()) { t.pwk = t.wk; t.pwkBest = t.wkBest || 0; t.pwkAt = t.wkAt || 0; t.wk = weekKey(); t.wkBest = 0; t.wkAt = 0; } // прошлая неделя — для топа Искр
    if (t.mo !== moKey()) { t.mo = moKey(); t.moBest = 0; t.moAt = 0; t.moMile = 0; } // новый месяц — рейтинг и рубежи с нуля
    if (t.day !== dayKey()) { t.day = dayKey(); t.tries = 0; }
    return t;
  };
  const startOf = (t) => Math.max(1, Math.floor(Math.max(0, t.moBest - T.back) / 5) * 5 + 1);
  const townFor = (lv) => (lv < 16 ? 'town1' : lv < 31 ? 'town2' : lv < 46 ? 'town3' : 'town4');

  function spawnFloor(R) {
    const z = R.z, f = R.floor, lv = Math.min(60, 3 + f), over = f > 57 ? Math.pow(1.07, f - 57) : 1;
    const town = townFor(lv), dgs = X.DUNGEONS[town];
    const dg = dgs[Math.min(dgs.length - 1, Math.floor(((f - 1) % 30) / 5))];
    const pool = dg.pool, c = z.abs(15, 15), boss = f % 10 === 0, mini = !boss && f % 5 === 0;
    const n = Math.min(12, (boss || mini ? 2 : 4) + Math.floor(f / 4));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 8 * 32;
      const m = D.create(z, pool[Math.floor(Math.random() * pool.length)], { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }, lv,
        { rank: f >= 3 && Math.random() < 0.2 ? 'magic' : 'normal', aggro: 2000, lootMult: 0, xpMult: 0.3, hpMult: over * T.hard, dmgMult: over * T.hard });
      m.tower = true;
    }
    if (boss || mini) {
      const m = D.create(z, boss ? dg.boss : dg.minis[0], { x: c.x, y: c.y - 7 * 32 }, lv, { rank: boss ? 'boss' : 'mini', aggro: 2000, lootMult: 0, xpMult: 0.3, hpMult: over * (boss ? 0.6 : 1) * T.hard, dmgMult: over * T.hard });
      m.tower = true; m.contrib = null;
    }
    R.endAt = Date.now() + T.floorMs; R.cleared = false;
    const o = players.get(R.pid);
    if (o) { o.socket.emit('chat', { sys: true, text: `🗼 Этаж ${f}${boss ? ' · БОСС' : mini ? ' · полубосс' : ''} — 90 секунд` }); o.socket.emit('tower', { floor: f, endAt: R.endAt }); }
  }
  function enter(p) {
    const pr = getProfile(p.uid), t = my(pr), z0 = world.byId.get(p.zone);
    if (!z0 || z0.kind !== 'town') return { error: 'Войти в башню можно из города' };
    if (p.party) return { error: 'Башня — одиночное испытание: выйдите из группы' };
    if (p.char.level < 5) return { error: 'Башня — с 5 уровня' };
    if (t.tries >= T.tries) return { error: 'Попытка на сегодня уже была — следующая завтра' };
    if (p.autofarm) return { error: 'Выключите автобой' };
    t.tries++;
    const start = startOf(t);
    const z = world.addSurvival(z0.id);
    z.name = 'Бесконечная башня'; z.sub = 'испытание силы'; z.tower = true;
    const R = { z, pid: p.id, uid: p.uid, floor: start, endAt: 0, nextAt: Date.now() + T.startDelay, cleared: true, startFloor: start };
    runs.set(z.id, R);
    moveToZone(p, z.id);
    p.socket.emit('chat', { sys: true, text: `🗼 Бесконечная башня: начинаете с ${start} этажа. Зелья и автобой здесь не работают. Попытка на сегодня — одна` });
    return { close: true };
  }
  function reward(o, pr, f) {
    const t = my(pr);
    if (dep.ev) try { dep.ev(o.uid, f); } catch (e) { console.error('tower ev', e); } // ивент «Штурм башни»
    if (f > t.wkBest) { t.wkBest = f; t.wkAt = Date.now(); }
    t.max = Math.max(t.max || 0, f);
    if (f <= t.moBest) return ''; // этот этаж в этом месяце уже пройден — наград нет
    t.moBest = f; t.moAt = Date.now();
    const gold = 20 * f;
    pr.gold = (pr.gold || 0) + gold;
    const got = [`${gold} 💰`];
    if (isMile(f) && f > (t.moMile || 0)) {
      t.moMile = f;
      const r = mileReward(f);
      pr.gold += r.gold; if (r.gems) pr.gems = (pr.gems || 0) + r.gems;
      for (const [k, n] of Object.entries(r.mats)) I.addMat(pr, k, n);
      got.push(`🏆 рубеж ${f}: ${mileText(r)}`);
    }
    if (f % 25 === 0) evCast({ ev: 'tower', title: `🗼 Башня: ${f} этаж`, text: `${o.name} поднялся на ${f} этаж в этом месяце` });
    return ` ${got.join(' · ')}`;
  }
  function end(R, why) {
    runs.delete(R.z.id);
    for (const m of [...monsters.values()]) if (m.zone === R.z.id) monsters.delete(m.id);
    const o = players.get(R.pid), pr = getProfile(R.uid), t = my(pr);
    const done = R.cleared ? R.floor : R.floor - 1;
    if (o) {
      if (o.zone === R.z.id && !o.dead) moveToZone(o, R.z.town);
      o.socket.emit('chat', { sys: true, text: `🗼 Попытка окончена (${why}). Пройдено этажей: ${Math.max(0, done - R.startFloor + 1)}, лучший в этом месяце: ${t.moBest}, рекорд: ${t.max}` });
      o.socket.emit('tower', null);
      markDirty(o);
    }
    world.removeZone(R.z);
    dep.save();
  }
  // Прежние недельные призы — последний раз за неделю 14–20.12 (дальше рейтинг месячный)
  function weekly() {
    const prev = weekKey(Date.now() - 7 * 864e5);
    if (prev > '2026-12-14' || st.paidWk === prev || weekKey() === prev) return;
    const list = Object.entries(profilesFn()).filter(([, pr]) => pr.tower && pr.tower.wk === prev && pr.tower.wkBest > 0)
      .sort((a, b) => b[1].tower.wkBest - a[1].tower.wkBest).slice(0, 10);
    const W = [500, 300, 200, 100, 100, 100, 100, 100, 100, 100];
    list.forEach(([uid, pr], i) => { pr.gems = (pr.gems || 0) + W[i]; notifyUid(uid, `🗼 Башня: ${i + 1} место за неделю (${pr.tower.wkBest} этаж) — +${W[i]} 💎`); });
    st.paidWk = prev; save(); dep.save();
  }
  // Призы месяца: 1-го числа за прошлый месяц (один раз)
  const moList = (mo) => Object.entries(profilesFn()).filter(([, pr]) => pr.tower && pr.tower.mo === mo && pr.tower.moBest > 0)
    .sort((a, b) => b[1].tower.moBest - a[1].tower.moBest || (a[1].tower.moAt || 0) - (b[1].tower.moAt || 0));
  function monthly() {
    const prev = moKey(Date.now() - 2 * 864e5 - (msk().getUTCDate() - 1) * 864e5);
    if (st.paidMo === prev || moKey() === prev) return;
    if (!st.paidMo) { st.paidMo = prev; save(); return; } // первый запуск — без выплаты за месяц до перехода
    moList(prev).slice(0, T.prize.length).forEach(([uid, pr], i) => { pr.gems = (pr.gems || 0) + T.prize[i]; notifyUid(uid, `🗼 Башня: ${i + 1} место за месяц (${pr.tower.moBest} этаж) — +${T.prize[i]} 💎`); });
    st.paidMo = prev; save(); dep.save();
  }
  function tick(now = Date.now()) {
    for (const R of [...runs.values()]) {
      const o = players.get(R.pid);
      // Погиб — ждём, пока обычное возрождение вернёт героя в город (зону удаляем только пустой)
      if (o && o.dead && o.zone === R.z.id) { R.died = true; continue; }
      if (!o || o.zone !== R.z.id) { end(R, R.died ? 'герой погиб' : 'вы вышли'); continue; }
      const left = [...monsters.values()].some((m) => m.zone === R.z.id);
      if (!R.cleared && !left) {
        R.cleared = true; R.nextAt = now + 3000;
        const pr = getProfile(R.uid);
        o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.3); o.res = Math.min(o.resMax || o.res, (o.res || 0) + (o.resMax || 0) * 0.3); markDirty(o); // передышка: +30%
        o.socket.emit('chat', { sys: true, text: `✅ Этаж ${R.floor} пройден!${reward(o, pr, R.floor)}` });
        dep.save();
        continue;
      }
      if (!R.cleared && now > R.endAt) { end(R, 'время вышло'); continue; }
      if (R.cleared && now >= R.nextAt) { if (R.endAt) R.floor++; spawnFloor(R); }
    }
  }
  function top(uid) {
    const list = moList(moKey()), i = list.findIndex(([u]) => u === uid);
    return { top: list.slice(0, 20).map(([, pr]) => ({ name: pr.nick || pr.name || 'игрок', f: pr.tower.moBest })), rank: i < 0 ? 0 : i + 1 };
  }
  function act(p, d) {
    if (d.op === 'towerEnter') return enter(p);
    const t = my(getProfile(p.uid)), tp = top(p.uid);
    return { max: t.max, moBest: t.moBest, moMile: t.moMile || 0, tries: T.tries - t.tries, triesMax: T.tries, start: startOf(t), top: tp.top, rank: tp.rank, prize: T.prize,
      miles: mileList().map((f) => ({ f, text: mileText(mileReward(f)), got: f <= (t.moMile || 0) })) };
  }
  setInterval(() => { try { tick(); } catch (e) { console.error('tower tick', e); } }, 500);
  setInterval(() => { try { weekly(); monthly(); } catch (e) { console.error('tower prizes', e); } }, 60e3);
  return { act, isTower: (zid) => runs.has(zid) };
};
