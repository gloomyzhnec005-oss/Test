// Таверна (13.12): на месте рунной мастерской. Контракты дня, слухи об именных монстрах, кости на золото, кулачная драка.
//   Контракты — 3 в день, небольшая награда (~10–15 минут охоты), чтобы не раздувать доход ресурсов.
//   Слухи — каждый час в случайном данже каждого мира появляется именной монстр; где — знают только в таверне.
//   Кости — только на золото: против трактирщика (выигрыш ×1,9) или за столом с другим игроком (банк минус 5%).
//   Драка — по ходам: оба тайно выбирают 2 места удара и 2 места защиты из 8. Сила героя не важна: у всех 100 здоровья.
//   Ставка — золото или GRAM (с 15 уровня, не больше 5 GRAM); победителю банк минус 5% игре. Ничья — ставки назад.
const MSK = 3 * 36e5;
const dayKey = () => new Date(Date.now() + MSK).toISOString().slice(0, 10);
const NANO = 1e9;
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// Места удара: голова, руки, грудь, ноги — по два (лево/право). Множитель урона по месту
const ZONES = [['Голова слева', 1.5], ['Голова справа', 1.5], ['Левая рука', 0.8], ['Правая рука', 0.8], ['Грудь слева', 1.2], ['Грудь справа', 1.2], ['Левая нога', 1], ['Правая нога', 1]];
const BR = { hp: 100, base: 10, turnMs: 20000, maxTurns: 20, fee: 0.05, goldFee: 0.1, // комиссия: GRAM 5%, золото 10% (13.12)
  gramLvl: 15, gramMax: 5,
  gold: [200, 1000, 5000, 20000], gram: [0.5, 1, 2, 5], waitMs: 10 * 60e3, afk: 2 };
const DICE = { keeperK: 1.9, fee: 0.1, stakes: [100, 500, 2000, 10000], waitMs: 10 * 60e3 };
const RUMOR_NAMES = ['Кровавый Клык', 'Старый Шрам', 'Хромой Ужас', 'Ночная Пасть', 'Железная Шкура', 'Тихая Смерть', 'Безглазый', 'Рваное Ухо', 'Пепельный Вожак', 'Седая Тень', 'Костолом', 'Вдовий Плач'];

module.exports = function createTavern(d) {
  const { I, X, D, world, players, monsters } = d;
  const st = d.store.readJSON('tavern.json', null) || {};
  st.rumors ??= {}; // мир → { zone, dgName, mob, name, until, by }
  st.br ??= {}; // ожидающие вызовы драки: id → { id, uid, name, stake: { cur, amt }, parts, at }
  st.dice ??= {}; // столы костей: id → { id, uid, name, stake, at }
  let saveTm = null;
  const save = () => { clearTimeout(saveTm); saveTm = setTimeout(() => { try { d.store.writeJSON('tavern.json', st); } catch (e) { console.error('tavern save', e.message); } }, 1000); };
  let seq = Date.now() % 1e6;
  const online = (uid) => [...players.values()].filter((o) => o.uid === uid && !o.offline);
  const tell = (uid, ev, data) => { for (const o of online(uid)) o.socket.emit(ev, data); };
  const chat = (uid, text) => { const on = online(uid); if (on.length) for (const o of on) o.socket.emit('chat', { sys: true, keep: true, text }); else d.notifyUid(uid, text); };
  const tv = (pr) => (pr.tav ??= {});
  const fmtG = (n) => Math.round(n).toLocaleString('ru-RU');

  // ---------- Контракты ----------
  // Данж по силам: самый сильный, до чьего начального уровня герой дорос, и два перед ним
  const towns = Object.keys(X.DUNGEONS);
  function dgFor(level) {
    const all = [];
    towns.forEach((town, ti) => X.DUNGEONS[town].forEach((dg, i) => all.push({ town, tier: ti + 1, i, dg, zone: `dg_${town}_${i}` })));
    const ok = all.filter((x) => x.dg.lv[0] <= level && world.byId.get(x.zone));
    return (ok.length ? ok : all.slice(0, 1)).slice(-3);
  }
  const goldPer = (lvl, tier) => (2 + 0.1 * lvl) * (I.TIER_MULT[tier] || I.TIER_MULT[3] * 2);
  const bpRoll = (tier, p) => { const r = I.BP_RAR[Math.min(4, tier)]; const bp = r && I.rollBlueprint(Math.min(4, tier), r[0], false, I.classOf(p.heroId)); return bp && I.MATS[bp] ? bp : null; };
  const resOk = (id) => (I.MATS[id] ? id : null);
  function makeContracts(p) {
    const lvl = p.char.level, list = dgFor(lvl), out = [];
    const kinds = ['kill', 'elite', lvl >= 5 ? 'mini' : 'kill'];
    kinds.forEach((type, n) => {
      const x = pick(list);
      const goal = type === 'kill' ? 30 + 10 * Math.floor(Math.random() * 3) : type === 'elite' ? 5 : 1;
      const killsWorth = type === 'kill' ? goal : type === 'elite' ? goal * 6 : 20; // в обычных убийствах
      const reward = { gold: Math.round(killsWorth * goldPer(Math.max(lvl, x.dg.lv[1]), x.tier) * 0.8 / 10) * 10 + 50, mats: resOk(I.resId(x.tier, x.i)) ? { [I.resId(x.tier, x.i)]: type === 'kill' ? 1 : 2 } : {}, bp: Math.random() < 0.05 ? x.tier : 0 };
      const what = type === 'kill' ? `Победите ${goal} монстров` : type === 'elite' ? `Победите ${goal} синих или жёлтых монстров` : 'Победите полубосса';
      out.push({ id: n, type, zone: x.zone, dg: x.dg.name, tier: x.tier, goal, prog: 0, done: false, claimed: false, reward, text: `${what} в данже «${x.dg.name}»` });
    });
    return out;
  }
  function contracts(p) {
    const pr = d.getProfile(p.uid), t = tv(pr);
    if (t.day !== dayKey() || !Array.isArray(t.cons)) { t.day = dayKey(); t.cons = makeContracts(p); }
    return t.cons;
  }
  // События игры (server/index.js → Q.track): убийство, элита, полубосс
  function track(uid, type, n, info = {}) {
    const pr = d.profiles()[uid]; const t = pr && pr.tav;
    if (!t || t.day !== dayKey() || !Array.isArray(t.cons)) return;
    let ch = false;
    for (const c of t.cons) {
      if (c.done || !info.zone || c.zone !== info.zone) continue;
      const hit = (c.type === 'kill' && type === 'kill') || (c.type === 'elite' && type === 'elite' && (info.rank === 'magic' || info.rank === 'rare')) || (c.type === 'mini' && type === 'elite' && info.rank === 'mini');
      if (!hit) continue;
      c.prog = Math.min(c.goal, c.prog + (n || 1)); ch = true;
      if (c.prog >= c.goal) { c.done = true; chat(uid, `🍺 Контракт выполнен: ${c.text}. Награда — в таверне`); }
    }
    if (ch) d.save();
  }
  function claim(p, id) {
    const pr = d.getProfile(p.uid), c = contracts(p).find((x) => x.id === +id);
    if (!c) return { error: 'Нет такого контракта' };
    if (!c.done) return { error: 'Контракт ещё не выполнен' };
    if (c.claimed) return { error: 'Награда уже получена' };
    c.claimed = true;
    pr.gold += c.reward.gold; d.Econ.gold('tavern', c.reward.gold);
    for (const [k, v] of Object.entries(c.reward.mats || {})) I.addMat(pr, k, v);
    const got = [`${fmtG(c.reward.gold)} 💰`, ...Object.entries(c.reward.mats || {}).map(([k, v]) => `${I.MATS[k].icon} ${I.MATS[k].name} ×${v}`)];
    if (c.reward.bp) { const bp = bpRoll(c.reward.bp, p); if (bp) { I.addMat(pr, bp, 1); got.push(`📜 ${I.MATS[bp].name}`); } }
    d.addPassXp(pr, 4);
    d.refresh(p); d.save();
    return { toast: `🍺 Награда: ${got.join(', ')}` };
  }

  // ---------- Слухи: именной монстр раз в час в каждом мире ----------
  function rumorSpot(z) {
    const T = 32, sp = z.spawn || { x: z.ox, y: z.oy };
    for (let i = 0; i < 400; i++) {
      const x = z.ox + (1 + Math.floor(Math.random() * (z.w - 2))) * T + T / 2, y = z.oy + (1 + Math.floor(Math.random() * (z.h - 2))) * T + T / 2;
      if ([[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].some(([a, b]) => world.isSolidAt(x + a, y + b))) continue;
      if (Math.hypot(x - sp.x, y - sp.y) < 12 * T) continue;
      return { x, y };
    }
    return null;
  }
  function rumorSpawn(tier) {
    const town = towns[tier - 1], old = st.rumors[tier];
    if (old) { const m = monsters.get(old.mob); if (m && m.rumor && !m.target) monsters.delete(m.id); }
    const list = X.DUNGEONS[town].map((dg, i) => ({ dg, i, z: world.byId.get(`dg_${town}_${i}`) })).filter((x) => x.z);
    if (!list.length) return;
    const x = pick(list), at = rumorSpot(x.z);
    if (!at) return;
    const used = Object.values(st.rumors).filter((r) => r && r !== old).map((r) => r.name);
    const type = pick(x.dg.pool), name = pick(RUMOR_NAMES.filter((n) => !used.includes(n))), lv = x.dg.lv[1] + 1;
    const m = D.create(x.z, type, at, lv, { rank: 'magic', hpMult: 6, dmgMult: 1.3, xpMult: 5, extra: true, name: `«${name}»`, lootMult: 2 });
    m.rumor = tier; m.size = (m.size || 1) * 1.25;
    st.rumors[tier] = { zone: x.z.id, dgName: x.dg.name, dg: x.i, mob: m.id, name, kind: (X.MOBS[type] || {}).name || type, until: Date.now() + 3600e3, by: null };
    save();
  }
  let rumorHour = -1;
  setInterval(() => {
    const h = Math.floor((Date.now() + MSK) / 36e5);
    if (h === rumorHour) return;
    rumorHour = h;
    towns.forEach((t, i) => { try { rumorSpawn(i + 1); } catch (e) { console.error('rumor', e); } });
  }, 15000);
  // Именной монстр повержен (server/index.js, награда за убийство)
  function onKill(p, m) {
    if (!m.rumor) return;
    const R = st.rumors[m.rumor];
    if (!R || R.mob !== m.id || R.by) return;
    R.by = p.name; save();
    const pr = d.getProfile(p.uid), lvl = Math.max(p.char.level, m.level);
    const gold = Math.round(goldPer(lvl, m.rumor) * 60 / 10) * 10, rare = resOk(I.resId(m.rumor, R.dg, true));
    pr.gold += gold; d.Econ.gold('tavern', gold);
    const got = [`${fmtG(gold)} 💰`];
    if (rare) { I.addMat(pr, rare, 1); got.push(`${I.MATS[rare].icon} ${I.MATS[rare].name}`); }
    if (Math.random() < 0.1) { const bp = bpRoll(m.rumor, p); if (bp) { I.addMat(pr, bp, 1); got.push(`📜 ${I.MATS[bp].name}`); } }
    d.refresh(p); d.save();
    p.socket.emit('chat', { sys: true, keep: true, text: `🍺 Слух подтвердился! Вы одолели ${R.kind} ${m.name}: ${got.join(', ')}` });
    for (const o of players.values()) if (o !== p && !o.offline && o.zone === m.zone) o.socket.emit('chat', { sys: true, text: `🍺 ${p.name} одолел ${R.kind} ${m.name}` });
  }
  const rumorsView = () => towns.map((t, i) => {
    const R = st.rumors[i + 1];
    return { tier: i + 1, town: (world.byId.get(t) || {}).name || t, rumor: R ? { dg: R.dgName, name: R.name, kind: R.kind, by: R.by, alive: !R.by && monsters.has(R.mob) } : null };
  });

  // ---------- Кости (только золото) ----------
  const roll = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  const sum = (r) => r[0] + r[1];
  function duel() { // бросают до тех пор, пока не будет разницы
    for (let i = 0; i < 20; i++) { const a = roll(), b = roll(); if (sum(a) !== sum(b)) return [a, b]; }
    return [[6, 6], [1, 1]];
  }
  const stakeOk = (v) => DICE.stakes.includes(+v);
  function diceKeeper(p, stake) {
    const pr = d.getProfile(p.uid);
    if (!stakeOk(stake)) return { error: 'Нет такой ставки' };
    if (pr.gold < stake) return { error: `Нужно ${fmtG(stake)} 💰` };
    const [me, keeper] = duel(), win = sum(me) > sum(keeper);
    const prize = win ? Math.round(stake * DICE.keeperK) : 0;
    pr.gold += prize - stake; d.Econ.gold('dice', prize - stake);
    d.refresh(p); d.save();
    return { me, keeper, win, delta: prize - stake, toast: win ? `🎲 ${sum(me)} против ${sum(keeper)} — выигрыш ${fmtG(prize)} 💰` : `🎲 ${sum(me)} против ${sum(keeper)} — ставка ${fmtG(stake)} 💰 проиграна` };
  }
  function diceOpen(p, stake) {
    const pr = d.getProfile(p.uid);
    if (!stakeOk(stake)) return { error: 'Нет такой ставки' };
    if (Object.values(st.dice).some((t) => t.uid === p.uid)) return { error: 'У вас уже есть стол — дождитесь соперника или уберите его' };
    if (pr.gold < stake) return { error: `Нужно ${fmtG(stake)} 💰` };
    pr.gold -= stake; d.Econ.gold('dice', -stake);
    const id = 'd' + (seq++);
    st.dice[id] = { id, uid: p.uid, name: p.name, stake: +stake, at: Date.now() };
    save(); d.refresh(p); d.save();
    return { toast: `🎲 Стол открыт: ставка ${fmtG(stake)} 💰. Ждём соперника (до 10 минут)` };
  }
  function diceJoin(p, id) {
    const t = st.dice[id], pr = d.getProfile(p.uid);
    if (!t) return { error: 'Стол уже занят или закрыт' };
    if (t.uid === p.uid) return { error: 'Это ваш стол' };
    if (pr.gold < t.stake) return { error: `Нужно ${fmtG(t.stake)} 💰` };
    delete st.dice[id]; save();
    pr.gold -= t.stake; d.Econ.gold('dice', -t.stake);
    const [a, b] = duel(), hostWin = sum(a) > sum(b), pot = t.stake * 2, prize = Math.round(pot * (1 - DICE.fee));
    const winUid = hostWin ? t.uid : p.uid, wpr = d.profiles()[winUid];
    wpr.gold += prize; d.Econ.gold('dice', prize);
    chat(t.uid, `🎲 ${p.name} сел за ваш стол: ${sum(a)} против ${sum(b)} — ${hostWin ? `вы выиграли ${fmtG(prize)} 💰` : `ставка ${fmtG(t.stake)} 💰 проиграна`}`);
    for (const o of online(t.uid)) d.refresh(o);
    d.refresh(p); d.save();
    return { me: b, keeper: a, win: !hostWin, foe: t.name, toast: `🎲 ${sum(b)} против ${sum(a)} (${t.name}) — ${!hostWin ? `выигрыш ${fmtG(prize)} 💰` : `ставка ${fmtG(t.stake)} 💰 проиграна`}` };
  }
  function diceClose(p) {
    const t = Object.values(st.dice).find((x) => x.uid === p.uid);
    if (!t) return { error: 'У вас нет стола' };
    delete st.dice[t.id]; save();
    const pr = d.getProfile(p.uid); pr.gold += t.stake; d.Econ.gold('dice', t.stake);
    d.refresh(p); d.save();
    return { toast: 'Стол убран, ставка возвращена' };
  }

  // ---------- Драка ----------
  const fights = new Map(); // id → бой
  const fightOf = (uid) => [...fights.values()].find((f) => !f.over && (f.a.uid === uid || f.b.uid === uid)) || null;
  const brOf = (pr) => (pr.brawl ??= { r: 1000, w: 0, l: 0 });
  const stakeText = (s) => (!s ? 'без ставки' : s.cur === 'gram' ? `${s.amt} GRAM` : `${fmtG(s.amt)} 💰`);
  function takeStake(p, s) {
    const pr = d.getProfile(p.uid);
    if (!s) return { ok: true };
    if (s.cur === 'gold') {
      if (!BR.gold.includes(s.amt)) return { error: 'Нет такой ставки' };
      if (pr.gold < s.amt) return { error: `Нужно ${fmtG(s.amt)} 💰` };
      pr.gold -= s.amt; d.Econ.gold('brawl', -s.amt); d.refresh(p);
      return { ok: true };
    }
    if (s.cur !== 'gram' || !BR.gram.includes(s.amt)) return { error: 'Нет такой ставки' };
    if (!d.gram) return { error: 'GRAM недоступен' };
    if (!/^tg/.test(p.uid)) return { error: 'Ставки GRAM — для игроков из Telegram' };
    if (p.char.level < BR.gramLvl) return { error: `Драка на GRAM — с ${BR.gramLvl} уровня героя` };
    const parts = d.gram.take(p.uid, Math.round(s.amt * NANO), `Ставка в драке таверны: ${s.amt} GRAM`);
    if (!parts) return { error: (d.gram.noWhy && d.gram.noWhy(p.uid)) || `Нужно ${s.amt} GRAM — пополните баланс`, needGram: true };
    return { ok: true, parts };
  }
  function giveBack(uid, s, parts, why) {
    if (!s) return;
    if (s.cur === 'gold') { const pr = d.profiles()[uid]; if (pr) { pr.gold += s.amt; d.Econ.gold('brawl', s.amt); } for (const o of online(uid)) d.refresh(o); }
    else if (parts) d.gram.giveBack(uid, parts, `Драка в таверне: ${why} — ставка ${s.amt} GRAM возвращена`);
  }
  function brChallenge(p, cur, amt) {
    if (fightOf(p.uid)) return { error: 'Вы уже в драке' };
    if (Object.values(st.br).some((c) => c.uid === p.uid)) return { error: 'Вы уже ждёте соперника' };
    const s = { cur: cur === 'gram' ? 'gram' : 'gold', amt: +amt };
    const r = takeStake(p, s);
    if (r.error) return r;
    const id = 'b' + (seq++);
    st.br[id] = { id, uid: p.uid, name: p.name, hero: p.hero.name, rating: brOf(d.getProfile(p.uid)).r, stake: s, parts: r.parts || null, at: Date.now() };
    save(); d.save();
    return { toast: `👊 Вызов брошен: ставка ${stakeText(s)}. Ждём соперника (до 10 минут)` };
  }
  function brCancel(p) {
    const c = Object.values(st.br).find((x) => x.uid === p.uid);
    if (!c) return { error: 'У вас нет вызова' };
    delete st.br[c.id]; save();
    giveBack(c.uid, c.stake, c.parts, 'вызов отменён'); d.save();
    return { toast: 'Вызов отменён, ставка возвращена' };
  }
  function brAccept(p, id) {
    const c = st.br[id];
    if (!c) return { error: 'Вызов уже принят или отменён' };
    if (c.uid === p.uid) return { error: 'Это ваш вызов' };
    if (fightOf(p.uid)) return { error: 'Вы уже в драке' };
    const host = online(c.uid)[0];
    if (!host || fightOf(c.uid)) return { error: 'Соперник сейчас не в игре' };
    const r = takeStake(p, c.stake);
    if (r.error) return r;
    delete st.br[id]; save();
    start(host, p, c.stake, c.parts, r.parts || null);
    return { ok: true };
  }
  // Бой с трактирщиком — тренировка без ставки
  function brBot(p) {
    if (fightOf(p.uid)) return { error: 'Вы уже в драке' };
    start(p, null, null, null, null);
    return { ok: true };
  }
  const side = (o, name) => ({ uid: o ? o.uid : null, name: o ? o.name : name, hp: BR.hp, pick: null, afk: 0, bot: !o });
  function start(a, b, stake, pa, pb) {
    const id = 'f' + (seq++);
    const f = { id, a: side(a), b: side(b, '🍺 Трактирщик Бруно'), stake, pa, pb, turn: 1, deadline: Date.now() + BR.turnMs, log: [], over: false };
    fights.set(id, f);
    send(f);
  }
  const botPick = () => { const z = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5); return { atk: z.slice(0, 2), def: z.slice(2, 4) }; };
  const valid = (x) => Array.isArray(x) && x.length === 2 && x[0] !== x[1] && x.every((z) => Number.isInteger(z) && z >= 0 && z < 8);
  function brPick(p, atk, def) {
    const f = fightOf(p.uid);
    if (!f) return { error: 'Драка уже закончилась' };
    if (!valid(atk) || !valid(def)) return { error: 'Выберите 2 места удара и 2 места защиты' };
    const me = f.a.uid === p.uid ? f.a : f.b;
    if (me.pick) return { error: 'Ход уже сделан — ждём соперника' };
    me.pick = { atk, def }; me.afk = 0;
    if ((f.a.pick || f.a.bot) && (f.b.pick || f.b.bot)) resolve(f); else send(f);
    return { ok: true };
  }
  function resolve(f) {
    for (const s of [f.a, f.b]) if (!s.pick) { s.pick = botPick(); if (!s.bot) s.afk++; }
    const hit = (att, dfn) => att.pick.atk.filter((z) => !dfn.pick.def.includes(z));
    const ha = hit(f.a, f.b), hb = hit(f.b, f.a);
    const dmg = (zs) => zs.reduce((x, z) => x + Math.round(BR.base * ZONES[z][1]), 0);
    const da = dmg(ha), db = dmg(hb);
    f.b.hp = Math.max(0, f.b.hp - da); f.a.hp = Math.max(0, f.a.hp - db);
    f.last = { a: { atk: f.a.pick.atk, def: f.a.pick.def, hits: ha, dmg: da }, b: { atk: f.b.pick.atk, def: f.b.pick.def, hits: hb, dmg: db } };
    f.log.push(f.last); f.a.pick = null; f.b.pick = null;
    const afkA = f.a.afk >= BR.afk, afkB = f.b.afk >= BR.afk;
    if (f.a.hp <= 0 || f.b.hp <= 0 || afkA || afkB || f.turn >= BR.maxTurns) {
      let win = null; // 'a' | 'b' | null (ничья)
      if (afkA !== afkB) win = afkA ? 'b' : 'a';
      else if (f.a.hp !== f.b.hp) win = f.a.hp > f.b.hp ? 'a' : 'b';
      return finish(f, win, afkA || afkB ? 'соперник не делал ходов' : f.turn >= BR.maxTurns && f.a.hp > 0 && f.b.hp > 0 ? `${BR.maxTurns} ходов — по здоровью` : '');
    }
    f.turn++; f.deadline = Date.now() + BR.turnMs;
    send(f);
  }
  function finish(f, win, why) {
    if (f.over) return;
    f.over = true; f.win = win; f.why = why;
    const pvp = !f.a.bot && !f.b.bot;
    if (pvp) {
      const A = d.profiles()[f.a.uid], B = d.profiles()[f.b.uid];
      if (!win) { giveBack(f.a.uid, f.stake, f.pa, 'ничья'); giveBack(f.b.uid, f.stake, f.pb, 'ничья'); }
      else {
        const W = win === 'a' ? f.a : f.b, L = win === 'a' ? f.b : f.a, wpr = win === 'a' ? A : B, lpr = win === 'a' ? B : A;
        if (f.stake && f.stake.cur === 'gold') { const prize = Math.round(f.stake.amt * 2 * (1 - BR.goldFee)); wpr.gold += prize; d.Econ.gold('brawl', prize); f.prize = `${fmtG(prize)} 💰`; }
        else if (f.stake && f.stake.cur === 'gram') {
          const pot = Math.round(f.stake.amt * NANO) * 2, prize = Math.round(pot * (1 - BR.fee));
          d.gram.houseAdd(pot - prize);
          d.gram.grant(W.uid, prize, 'prize', `Драка в таверне: победа над ${L.name}`);
          f.prize = `${(prize / NANO).toFixed(2)} GRAM`;
        }
        const a = brOf(wpr), b = brOf(lpr), exp = 1 / (1 + 10 ** ((b.r - a.r) / 400)), k = Math.round(24 * (1 - exp));
        a.r += k; b.r = Math.max(0, b.r - k); a.w++; b.l++;
        d.quest(W.uid, 'arena');
      }
      d.save();
    }
    send(f);
    setTimeout(() => fights.delete(f.id), 60e3);
  }
  function view(f, uid) {
    const meA = f.a.uid === uid, me = meA ? f.a : f.b, foe = meA ? f.b : f.a, L = f.last && (meA ? { me: f.last.a, foe: f.last.b } : { me: f.last.b, foe: f.last.a });
    return { id: f.id, turn: f.turn, max: BR.maxTurns, left: Math.max(0, f.deadline - Date.now()), stake: stakeText(f.stake),
      me: { name: me.name, hp: me.hp, picked: !!me.pick }, foe: { name: foe.name, hp: foe.hp, picked: !!foe.pick, bot: foe.bot }, last: L,
      over: f.over ? { win: f.win ? (f.win === 'a') === meA : null, prize: f.prize || null, why: f.why || '' } : null };
  }
  function send(f) { for (const s of [f.a, f.b]) if (s.uid) tell(s.uid, 'brawl', view(f, s.uid)); }
  // Сдаться (или ушёл из игры)
  function brLeave(p) {
    const f = fightOf(p.uid);
    if (!f) return { ok: true };
    finish(f, f.a.uid === p.uid ? 'b' : 'a', 'соперник сдался');
    return { ok: true };
  }
  // Ход по таймеру, истёкшие вызовы и столы
  setInterval(() => {
    const now = Date.now();
    for (const f of fights.values()) if (!f.over && now >= f.deadline) resolve(f);
    for (const c of Object.values(st.br)) if (now - c.at > BR.waitMs) { delete st.br[c.id]; giveBack(c.uid, c.stake, c.parts, 'никто не принял вызов'); chat(c.uid, '👊 Вызов на драку никто не принял — ставка возвращена'); save(); d.save(); }
    for (const t of Object.values(st.dice)) if (now - t.at > DICE.waitMs) { delete st.dice[t.id]; const pr = d.profiles()[t.uid]; if (pr) { pr.gold += t.stake; d.Econ.gold('dice', t.stake); } chat(t.uid, '🎲 За ваш стол никто не сел — ставка возвращена'); save(); d.save(); }
  }, 1000);

  // ---------- Окно таверны ----------
  function info(p) {
    const pr = d.getProfile(p.uid), b = brOf(pr);
    return {
      contracts: contracts(p).map((c) => ({ ...c, reward: { gold: c.reward.gold, mats: Object.entries(c.reward.mats || {}).map(([k, v]) => ({ name: I.MATS[k].name, icon: I.MATS[k].icon, n: v })), bp: !!c.reward.bp } })),
      rumors: rumorsView(),
      dice: { stakes: DICE.stakes, keeperK: DICE.keeperK, fee: DICE.fee, tables: Object.values(st.dice).map((t) => ({ id: t.id, name: t.name, stake: t.stake, mine: t.uid === p.uid })) },
      brawl: { gold: BR.gold, gram: BR.gram, gramLvl: BR.gramLvl, fee: BR.fee, goldFee: BR.goldFee, zones: ZONES.map((z) => z[0]), zk: ZONES.map((z) => z[1]), base: BR.base, hp: BR.hp, turnSec: BR.turnMs / 1000, maxTurns: BR.maxTurns,
        me: { r: b.r, w: b.w, l: b.l }, active: !!fightOf(p.uid),
        list: Object.values(st.br).map((c) => ({ id: c.id, name: c.name, hero: c.hero, rating: c.rating, stake: stakeText(c.stake), mine: c.uid === p.uid })) },
      gold: pr.gold,
    };
  }
  function act(p, op, x = {}) {
    switch (op) {
      case 'claim': return claim(p, x.id);
      case 'diceKeeper': return diceKeeper(p, +x.stake);
      case 'diceOpen': return diceOpen(p, +x.stake);
      case 'diceJoin': return diceJoin(p, x.id);
      case 'diceClose': return diceClose(p);
      case 'brChallenge': return brChallenge(p, x.cur, x.amt);
      case 'brCancel': return brCancel(p);
      case 'brAccept': return brAccept(p, x.id);
      case 'brBot': return brBot(p);
      case 'brPick': return brPick(p, x.atk, x.def);
      case 'brLeave': return brLeave(p);
      case 'brState': { const f = fightOf(p.uid); return f ? view(f, p.uid) : { none: true }; }
      default: return info(p);
    }
  }
  // GRAM в ожидающих вызовах — обязательство перед игроками
  const gramOwed = () => Object.values(st.br).filter((c) => c.stake && c.stake.cur === 'gram').reduce((s, c) => s + Math.round(c.stake.amt * NANO), 0)
    + [...fights.values()].filter((f) => !f.over && f.stake && f.stake.cur === 'gram').reduce((s, f) => s + Math.round(f.stake.amt * NANO) * 2, 0);
  // Ушёл из игры посреди драки — бой продолжается по таймеру (2 пропущенных хода — поражение)
  return { act, track, onKill, gramOwed, rumorSpawn, ZONES, BR, DICE };
};
