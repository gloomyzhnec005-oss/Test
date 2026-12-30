// Режимы PvP-арены (бой в реальном времени, механика целей-двойников — в server/index.js, раздел «PvP-арена»):
//   duel     — дуэль 1×1 по очереди, рейтинг;
//   team     — команда на команду 2×2 (группа из двух встаёт в очередь вместе), рейтинг;
//   clone    — бой со своим клоном: копия героя сильнее вас (здоровье ×1.6, урон ×1.15);
//   champion — бой с тенью чемпиона: копия героя лучшего по рейтингу игрока;
//   brawl    — свободная схватка всех против всех (общая арена мира, server/world.js pvp_<город>);
//   royale   — арена на выбывание по расписанию (раздел ниже).
// Матч идёт на отдельной копии арены; павшие ждут конца боя; по времени побеждает сторона с большим запасом здоровья.

const MODES = {
  duel: { name: 'Дуэль 1×1', size: 1, rated: true, time: 120000 },
  team: { name: 'Команды 2×2', size: 2, rated: true, time: 180000 },
  clone: { name: 'Бой с клоном', solo: true, time: 120000, perDay: 5 },
  champion: { name: 'Тень чемпиона', solo: true, time: 150000, perDay: 3 },
};
const LEVELS = { town1: [1, 20], town2: [15, 35], town3: [30, 50], town4: [45, 99] };
// Турнир недели: очки за бои на арене (победа в дуэли или командах — 3, поражение — 1, победа в свободной схватке — 1).
// В понедельник 00:00 UTC тройка лидеров прошлой недели получает награды
const PAIR_MAX = 3; // рейтинговых боёв в день с одним и тем же соперником
const TOUR_PTS = { win: 3, loss: 1, kill: 1 };
const TOUR_PRIZE = [{ gems: 1600, gold: 20000, title: '🥇' }, { gems: 960, gold: 12000, title: '🥈' }, { gems: 480, gold: 6000, title: '🥉' }];
// GRAM-лига турнира недели: взнос 1 GRAM, в зачёт — очки, набранные после взноса (те же бои, тот же лимит PAIR_MAX
// против одного соперника в день). Призовой фонд — 90% взносов: 50% / 30% / 20% тройке; 10% — игре. Если участников
// меньше 4 — взносы возвращаются. Призы — к выводу через 3 дня. Вступить — с 15 уровня (защита от твинков)
const GL = { fee: 1, min: 4, share: [0.5, 0.3, 0.2], house: 0.1, lvl: 15 };
const weekKey = (t = Date.now()) => { const x = new Date(t), dd = (x.getUTCDay() + 6) % 7; return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() - dd)).toISOString().slice(0, 10); };
const weekEnd = (t = Date.now()) => Date.parse(weekKey(t)) + 7 * 864e5;
const T = 32;

module.exports = function createArena(d) {
  const { C, world, players, monsters } = d;
  let tour = { paid: weekKey(), last: [] };
  tour = { ...tour, ...d.store.readJSON('tournament.json', {}) };
  const saveTour = () => { try { d.store.writeJSON('tournament.json', tour); } catch (e) { console.error('tournament save', e.message); } };
  function addPoints(pr, n) {
    const wk = weekKey();
    if (!pr.tour || pr.tour.week !== wk) pr.tour = { week: wk, pts: 0 };
    pr.tour.pts += n;
    if (pr.gl && pr.gl.week === wk) pr.gl.pts += n; // GRAM-лига — только очки после взноса
  }
  tour.gl ??= {}; // неделя → { entrants: { uid: { parts, at } } }
  function glJoin(p) {
    const wk = weekKey(), pr = d.getProfile(p.uid);
    if (!d.gram) return { error: 'GRAM-лига недоступна' };
    if (!/^tg/.test(p.uid)) return { error: 'GRAM-лига — для игроков из Telegram' };
    if (p.char.level < GL.lvl) return { error: `GRAM-лига — с ${GL.lvl} уровня героя` };
    if (weekEnd() - Date.now() < 864e5) return { error: 'Вступить можно до последних суток недели — приходите в понедельник' };
    const L = (tour.gl[wk] ??= { entrants: {} });
    if (L.entrants[p.uid]) return { error: 'Вы уже в GRAM-лиге этой недели' };
    const nano = Math.round(GL.fee * 1e9);
    const parts = d.gram.take(p.uid, nano, `Взнос в GRAM-лигу турнира ${wk}`);
    if (!parts) return { error: (d.gram.noWhy && d.gram.noWhy(p.uid)) || `Нужно ${GL.fee} GRAM — пополните баланс`, needGram: true };
    L.entrants[p.uid] = { parts, at: Date.now() };
    pr.gl = { week: wk, pts: 0 };
    saveTour(); d.save();
    return { toast: `Вы в GRAM-лиге! Очки за бои с этого момента идут в зачёт. Фонд сейчас: ${glPool(L).toFixed(2)} GRAM` };
  }
  const glPool = (L) => Object.keys(L.entrants).length * GL.fee * (1 - GL.house);
  function glSettle(prev) {
    const L = tour.gl[prev];
    if (!L || L.done) return;
    L.done = true;
    const ids = Object.keys(L.entrants);
    if (ids.length < GL.min) { // мало участников — всем вернуть взнос туда же, откуда он пришёл
      for (const uid of ids) { d.gram.giveBack(uid, L.entrants[uid].parts, `GRAM-лига ${prev} не состоялась (участников меньше ${GL.min}) — взнос возвращён`); d.notifyUid(uid, `GRAM-лига ${prev} не состоялась — взнос ${GL.fee} GRAM возвращён`); }
      return;
    }
    const pool = ids.length * GL.fee * 1e9, prize = pool * (1 - GL.house);
    d.gram.houseAdd(pool * GL.house);
    const top = ids.map((uid) => ({ uid, pts: (d.profiles()[uid] || {}).gl && d.profiles()[uid].gl.week === prev ? d.profiles()[uid].gl.pts : 0 })).filter((x) => x.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
    L.win = top.map((t, i) => ({ uid: t.uid, pts: t.pts, gram: Math.round(prize * GL.share[i]) / 1e9 }));
    top.forEach((t, i) => {
      d.gram.grant(t.uid, prize * GL.share[i], 'prize', `GRAM-лига ${prev}: ${i + 1} место (${t.pts} очков)`);
      d.notifyUid(t.uid, `🏆 GRAM-лига: ${i + 1} место! Приз ${(prize * GL.share[i] / 1e9).toFixed(2)} GRAM — к выводу через 3 дня`);
    });
    // Если призёров меньше трёх (у остальных нет очков) — нераспределённое остаётся игре
  }
  const ranking = (wk) => Object.entries(d.profiles()).filter(([, o]) => o.tour && o.tour.week === wk && o.tour.pts > 0)
    .map(([uid, o]) => ({ uid, name: (o.arena && o.arena.name) || 'Герой', pts: o.tour.pts, hero: o.arena && C.HEROES[o.arena.hero] ? C.HEROES[o.arena.hero].name : '' }))
    .sort((a, b) => b.pts - a.pts);
  // Итоги прошлой недели — один раз, когда началась новая
  function settle() {
    const wk = weekKey();
    if (tour.paid === wk) return;
    const prev = weekKey(Date.parse(wk) - 864e5), top = ranking(prev).slice(0, 3);
    tour.last = top.map((t, i) => ({ place: i + 1, name: t.name, hero: t.hero, pts: t.pts }));
    top.forEach((t, i) => {
      const pr = d.profiles()[t.uid], P = TOUR_PRIZE[i];
      pr.gems = (pr.gems || 0) + P.gems; pr.gold += P.gold;
      (pr.titles ??= []).push(`${P.title} Турнир ${prev}`);
      d.notifyUid(t.uid, `${P.title} Турнир недели: ${i + 1} место (${t.pts} очков)! Награда: ${P.gems} 💎 и ${P.gold} 💰`);
    });
    if (top.length) d.broadcast(`🏆 Турнир недели завершён! ${top.map((t, i) => `${TOUR_PRIZE[i].title} ${t.name} (${t.pts})`).join(' · ')}`);
    try { glSettle(prev); } catch (e) { console.error('gram league', e); }
    tour.paid = wk;
    saveTour(); d.save();
  }
  setInterval(settle, 60000); setTimeout(settle, 5000);
  // GRAM-лига — сообщения от бота игрокам с 15 уровня: в понедельник и субботу в 18:30 МСК (свободное окно вечера: арены 17/20/22, мировой босс 21, Крампус 19, боссы данжей 18/23) — «новая неделя» и
  // «последний день записи» (вступить можно до 03:00 МСК воскресенья). Каждое — раз в неделю
  function glAnnounce() {
    if (!d.push || !d.gram) return;
    const now = Date.now(), msk = new Date(now + 3 * 36e5), dow = msk.getUTCDay(), hm = msk.getUTCHours() * 60 + msk.getUTCMinutes(), wk = weekKey();
    const slot = hm >= 18 * 60 + 30 && hm < 19 * 60; // 18:30–19:00 МСК
    const A = (tour.glAnn ??= {}), lvl = (pr) => d.maxHeroLevel(pr) >= GL.lvl;
    if (dow === 1 && slot && A.open !== wk) {
      A.open = wk; saveTour();
      d.push('gl', `💠 Новая неделя GRAM-лиги! Взнос ${GL.fee} GRAM, весь фонд (90% взносов) делят трое лучших по очкам арены: 50% / 30% / 20%. Вступить — в доме арены.`, lvl);
    }
    if (dow === 6 && slot && A.last !== wk) {
      A.last = wk; saveTour();
      const L = tour.gl[wk], n = L ? Object.keys(L.entrants).length : 0, inL = new Set(L ? Object.keys(L.entrants).map((u) => d.profiles()[u]) : []);
      d.push('gl', `💠 GRAM-лига: последний день записи — до 03:00 МСК воскресенья.${n ? ` Участников ${n}, фонд ${glPool(L).toFixed(2)} GRAM.` : ''} Итоги — в понедельник.`, (pr) => lvl(pr) && !inL.has(pr)); // кто уже вступил — не зовём
    }
  }
  setInterval(() => { try { glAnnounce(); } catch (e) { console.error('gl announce', e); } }, 60000);
  const queues = {}; // `${town}:${mode}` -> [{ ids: [player.id], at }]
  const matches = new Map();
  let seq = 1;
  const qKey = (town, mode) => `${town}:${mode}`;
  const arenaOf = (pr) => (pr.arena ??= { rating: 1000, wins: 0, losses: 0, fights: 0, fightsDay: '' });
  const dayKey = () => new Date().toISOString().slice(0, 10);
  const tries = (pr, mode) => { const a = arenaOf(pr); if (a.soloDay !== dayKey()) { a.soloDay = dayKey(); a.solo = {}; } return a.solo; };
  const inQueue = (p) => Object.entries(queues).find(([, q]) => q.some((e) => e.ids.includes(p.id)));

  function leave(p) {
    for (const q of Object.values(queues)) { const i = q.findIndex((e) => e.ids.includes(p.id)); if (i >= 0) q.splice(i, 1); }
    p.socket.emit('arenaQ', null);
  }

  // Вход в режим из окна арены (герой — в городе)
  function join(p, mode) {
    const M = MODES[mode];
    const town = world.byId.get(p.zone);
    if (!M || !town || town.kind !== 'town') return { error: 'Встать в очередь можно в городе' };
    if (p.match) return { error: 'Вы уже в бою' };
    const [lo, hi] = LEVELS[town.id] || [1, 99];
    if (p.char.level < lo || p.char.level > hi) return { error: `Арена ${town.name}: герои ${lo}–${hi} уровня` };
    leave(p);
    if (M.solo) {
      const pr = d.getProfile(p.uid), t = tries(pr, mode);
      if ((t[mode] || 0) >= M.perDay) return { error: `${M.name}: награды на сегодня получены (${M.perDay}/${M.perDay}). Бой без награды — завтра снова с наградой.`, soft: true };
      startSolo(p, town.id, mode);
      return { ok: true };
    }
    // Команда: группа (до 2 человек в этом городе) встаёт вместе
    const group = mode === 'team' ? d.partyMembers(p).filter((o) => o.zone === p.zone && !o.match).slice(0, M.size) : [p];
    const q = (queues[qKey(town.id, mode)] ??= []);
    q.push({ ids: group.map((o) => o.id), at: Date.now() });
    for (const o of group) o.socket.emit('arenaQ', { mode, name: M.name, waiting: q.reduce((s, e) => s + e.ids.length, 0), need: M.size * 2 });
    return { ok: true };
  }

  // ---------- Подбор соперников ----------
  function matchmake() {
    for (const [key, q] of Object.entries(queues)) {
      const [town, mode] = key.split(':'), M = MODES[mode];
      // Ушедшие из города или из игры выпадают из очереди
      for (let i = q.length - 1; i >= 0; i--) {
        q[i].ids = q[i].ids.filter((id) => { const o = players.get(id); return o && o.zone === town && !o.match; });
        if (!q[i].ids.length) q.splice(i, 1);
      }
      while (true) {
        const teams = [[], []];
        const used = [];
        for (const e of q) {
          const t = teams.find((tm) => tm.length + e.ids.length <= M.size);
          if (!t) continue;
          t.push(...e.ids); used.push(e);
          if (teams.every((tm) => tm.length === M.size)) break;
        }
        if (!teams.every((tm) => tm.length === M.size)) break;
        for (const e of used) q.splice(q.indexOf(e), 1);
        startMatch(town, mode, teams.map((tm) => tm.map((id) => players.get(id))));
      }
      const waiting = q.reduce((s, e) => s + e.ids.length, 0);
      for (const e of q) for (const id of e.ids) players.get(id)?.socket.emit('arenaQ', { mode, name: M.name, waiting, need: M.size * 2 });
    }
  }

  // ---------- Матч игроков ----------
  function place(z, side, i, n) {
    const x = z.ox + (side ? 15.5 : 8.5) * T, y = z.oy + (12 + (i - (n - 1) / 2) * 3) * T;
    return { x, y };
  }
  function prep(p) {
    d.revive(p);
    p.cc = null; p.pdots = []; p.slowUntil = 0;
  }
  function startMatch(town, mode, teams) {
    const z = world.addPvpInstance(town), M = MODES[mode];
    const m = { id: seq++, z, mode, town, teams, startAt: Date.now() + 3000, endAt: Date.now() + 3000 + M.time, over: false };
    matches.set(z.id, m);
    teams.forEach((tm, side) => tm.forEach((p, i) => {
      p.match = m.id; p.team = side; p.matchZone = z.id;
      d.moveToZone(p, z.id, place(z, side, i, tm.length));
      prep(p);
      const foes = teams[1 - side].map((o) => `${o.name} (${o.hero.name}, ${o.char.level})`).join(', ');
      p.socket.emit('chat', { sys: true, text: `⚔️ ${M.name}: против ${foes}. Бой через 3 секунды!` });
      p.socket.emit('arenaQ', null);
    }));
  }
  const alive = (p, m) => p && players.has(p.id) && p.match === m.id && p.zone === m.z.id && !p.dead;
  const hpShare = (tm) => { const all = tm.filter((p) => players.has(p.id)); return all.reduce((s, p) => s + (p.dead ? 0 : Math.max(0, p.hp) / p.maxHp), 0) / Math.max(1, tm.length); };

  function finish(m, winSide, why) {
    if (m.over) return;
    m.over = true;
    const M = MODES[m.mode];
    if (m.solo) return finishSolo(m, winSide === 0, why);
    const rating = (tm) => tm.reduce((s, p) => s + arenaOf(d.getProfile(p.uid)).rating, 0) / tm.length;
    const rA = rating(m.teams[0]), rB = rating(m.teams[1]);
    m.teams.forEach((tm, side) => {
      const win = side === winSide, draw = winSide == null;
      const exp = 1 / (1 + 10 ** (((side ? rA : rB) - (side ? rB : rA)) / 400));
      const delta = draw ? 0 : Math.round(28 * ((win ? 1 : 0) - exp));
      const foes = m.teams[1 - side].map((o) => o.uid);
      for (const p of tm) {
        if (!players.has(p.id)) continue;
        const pr = d.getProfile(p.uid), a = arenaOf(pr);
        // Против одних и тех же соперников рейтинг, очки турнира и золото — только первые PAIR_MAX боёв за день (защита от договорных боёв)
        if (a.pairDay !== dayKey()) { a.pairDay = dayKey(); a.pairs = {}; }
        const counted = foes.every((u) => (a.pairs[u] || 0) < PAIR_MAX);
        for (const u of foes) a.pairs[u] = (a.pairs[u] || 0) + 1;
        const dlt = counted ? delta : 0;
        a.rating = Math.max(0, a.rating + dlt); if (!draw) { if (win) a.wins++; else a.losses++; if (d.heroResult) d.heroResult(p.heroId, win); }
        if (counted) addPoints(pr, win ? TOUR_PTS.win : TOUR_PTS.loss);
        a.hero = p.heroId; a.name = p.name;
        const gold = !counted ? 0 : win ? 40 * (world.byId.get(m.town).tier || 1) : draw ? 15 : 10;
        pr.gold += gold;
        d.addPassXp(pr, win ? 8 : 3);
        d.quest(p.uid, 'arena');
        p.socket.emit('matchEnd', { mode: M.name, win, draw, delta: dlt, rating: a.rating, gold, why });
        p.socket.emit('chat', { sys: true, text: `${draw ? '🤝 Ничья' : win ? '🏆 Победа' : '💀 Поражение'} · ${M.name}${why ? ` (${why})` : ''} · рейтинг ${dlt >= 0 ? '+' : ''}${dlt} → ${a.rating} · +${gold} 💰` });
        if (!counted) p.socket.emit('chat', { sys: true, text: 'С этим соперником сегодня уже было 3 боя — дальше без рейтинга, очков турнира и золота' });
      }
    });
    setTimeout(() => close(m), 3500);
  }
  function close(m) {
    for (const tm of m.teams) for (const p of tm) {
      if (!players.has(p.id) || p.match !== m.id) continue;
      p.match = null; p.team = null; p.matchZone = null;
      d.revive(p);
      d.moveToZone(p, m.town);
    }
    for (const mon of monsters.values()) if (mon.zone === m.z.id) monsters.delete(mon.id);
    matches.delete(m.z.id);
    world.removeZone(m.z);
  }

  // ---------- Клон и тень чемпиона ----------
  function copyFighter(z, pos, heroId, stats, name, lvl, mult) {
    const h = C.HEROES[heroId];
    const base = h.range > 100 ? 'darkHunter' : 'orcWarrior'; // поведение: стрелок или боец ближнего боя
    const mon = d.D.create(z, base, pos, lvl, { rank: 'normal', name, lootMult: 0, aggro: 2000 });
    mon.hp = mon.maxHp = Math.round(stats.maxHp * mult.hp);
    mon.dmg = stats.dmg * mult.dmg; mon.cd = h.cooldown * 1.1; mon.range = h.range > 100 ? h.range : 0;
    mon.speed = Math.round(h.speed * 0.95); mon.xp = 0; mon.size = 1.1;
    mon.heroSkin = heroId;
    // Своё поведение (server/dungeon.js → cloneAct): умения героя, движение, зелье
    const now = Date.now();
    mon.clone = { gcd: now + 2500, dir: Math.random() < 0.5 ? 1 : -1, flipAt: now, hits: 0, sideUntil: 0, potUsed: true, proj: h.projectile || 'arrow', // potUsed: зелья на арене запрещены всем
      skills: h.skills.slice(0, 3).map((sk, i) => ({ id: sk.id, name: sk.name, icon: sk.icon || '✨', cd: Math.min(16000, Math.max(4500, (sk.cooldown || 8000) * 1.1)), next: now + 3000 + i * 2000 })) };
    return mon;
  }
  function startSolo(p, town, mode) {
    const z = world.addPvpInstance(town), M = MODES[mode];
    const m = { id: seq++, z, mode, town, teams: [[p], []], solo: true, startAt: Date.now() + 3000, endAt: Date.now() + 3000 + M.time, over: false };
    matches.set(z.id, m);
    p.match = m.id; p.team = 0; p.matchZone = z.id;
    d.moveToZone(p, z.id, place(z, 0, 0, 1));
    prep(p);
    let foe;
    if (mode === 'clone') {
      foe = copyFighter(z, place(z, 1, 0, 1), p.heroId, p, `Клон: ${p.hero.name}`, p.char.level, { hp: 1.6, dmg: 1.15 }); // клон сильнее игрока, но победим умениями (зелья на арене запрещены)
      p.socket.emit('chat', { sys: true, text: '🪞 Бой с клоном: ваша копия сильнее вас — здоровье ×1.6, урон ×1.15. Клон двигается и применяет ваши умения. Зелья на арене запрещены. Уворачивайтесь от кругов на земле и победите себя!' });
    } else {
      // Тень чемпиона: герой и сила лучшего игрока по рейтингу (не вы); если чемпиона нет — усиленный клон
      const pr = d.getProfile(p.uid);
      const top = Object.entries(d.profiles()).filter(([uid, o]) => uid !== p.uid && o.arena && o.arena.hero && C.HEROES[o.arena.hero])
        .sort((a, b) => b[1].arena.rating - a[1].arena.rating)[0];
      if (top) {
        const [uid, o] = top, lvl = (o.chars[o.arena.hero] || { level: 1 }).level, st = d.statsFor(o.arena.hero, lvl, o);
        // Сила тени подстраивается под ваш уровень, чтобы бой был честным
        const k = (d.statsFor(p.heroId, p.char.level, pr).maxHp / Math.max(1, st.maxHp)) ** 0.5;
        foe = copyFighter(z, place(z, 1, 0, 1), o.arena.hero, { maxHp: st.maxHp * k, dmg: st.dmg * k }, `Тень: ${o.arena.name || 'чемпион'} · ${C.HEROES[o.arena.hero].name}`, p.char.level, { hp: 1.9, dmg: 1.2 });
        p.socket.emit('chat', { sys: true, text: `👤 Тень чемпиона: ${o.arena.name || 'чемпион'} (рейтинг ${o.arena.rating}) — ${C.HEROES[o.arena.hero].name}. Уровень тени подстроен под ваш.` });
      } else {
        foe = copyFighter(z, place(z, 1, 0, 1), p.heroId, p, `Тень: ${p.hero.name}`, p.char.level, { hp: 2.2, dmg: 1.35 });
        p.socket.emit('chat', { sys: true, text: '👤 Чемпиона пока нет — сражайтесь с усиленной тенью себя.' });
      }
    }
    foe.arenaMatch = m.id;
    foe.stunUntil = m.startAt; // ждёт отсчёта
    m.foe = foe.id;
  }
  function finishSolo(m, win, why) {
    const p = m.teams[0][0], M = MODES[m.mode];
    if (players.has(p.id)) {
      const pr = d.getProfile(p.uid), t = tries(pr, m.mode);
      const rewarded = (t[m.mode] || 0) < M.perDay;
      let gold = 0;
      if (rewarded) {
        t[m.mode] = (t[m.mode] || 0) + 1;
        gold = (win ? (m.mode === 'champion' ? 120 : 60) : 15) * (world.byId.get(m.town).tier || 1);
        pr.gold += gold; d.addPassXp(pr, win ? 6 : 2); d.quest(p.uid, 'arena');
        if (win && m.mode === 'champion') { pr.gems = (pr.gems || 0) + 30; }
      }
      p.socket.emit('matchEnd', { mode: M.name, win, gold, why });
      p.socket.emit('chat', { sys: true, text: `${win ? '🏆 Победа' : '💀 Поражение'} · ${M.name}${why ? ` (${why})` : ''}${gold ? ` · +${gold} 💰` : ''}${win && m.mode === 'champion' && rewarded ? ' · +30 💎' : ''} · наград сегодня: ${t[m.mode] || 0}/${M.perDay}` });
    }
    setTimeout(() => close(m), 3000);
  }

  // ---------- Арена на выбывание (13.12): все против всех по раундам ----------
  // Запись — за 10 минут до начала (из любого места). Каждый раунд должна выбыть половина живых (нечётное — с округлением вверх:
  // 11 → выбывают 6). Набралась половина — раунд окончен, живые идут дальше. За 5 минут не набралась — дальше идут все живые.
  // Раундов не больше 6: в последнем, если живых больше одного, побеждает тот, у кого больше побед, при равенстве — больше здоровья.
  // Две арены: «по мирам» (уровни как у обычной арены) и «общая» (все с 10 уровня; урон и здоровье подравнены к среднему по бойцам)
  const ROY = { regMs: 10 * 60e3, min: +process.env.ROY_MIN || 8, roundMs: (+process.env.ROY_ROUND_S || 300) * 1000, maxRounds: 6, gapMs: 8000, outMs: 2500, allLvl: 10,
    // время начала по Москве: часы
    at: { world: [14, 20], all: [17, 22] },
    prize: [{ gems: 100, gold: 3000 }, { gems: 50, gold: 1500 }, { gems: 25, gold: 800 }, { gems: 25, gold: 800 }], // 1–4 место (золото × мир)
    each: 200, kill: 100 }; // каждому участнику и за каждую победу (× мир)
  const ROY_NAME = { world: 'Арена на выбывание', all: 'Общая арена на выбывание' };
  const MSK = 3 * 36e5;
  // Ближайшее начало этого вида (мс), начиная с момента from
  const ROY_TEST = process.env.ROY_TEST_IN ? Date.now() + +process.env.ROY_TEST_IN * 60e3 : 0; // только для тестового стенда: общая арена через N минут
  const royNext = (kind, from = Date.now()) => {
    if (ROY_TEST && kind === 'all' && from < ROY_TEST) return ROY_TEST;
    const day = Math.floor((from + MSK) / 864e5) * 864e5 - MSK;
    for (let k = 0; k < 2; k++) for (const h of ROY.at[kind]) { const t = day + k * 864e5 + h * 36e5; if (t > from) return t; }
    return day + 2 * 864e5;
  };
  tour.roy ??= {}; // `${kind}:${at}` → [uid]
  const royKey = (kind, at) => `${kind}:${at}`;
  // Мир игрока для арены «по мирам»: город мира, где он сейчас; если уровень не подходит — по уровню
  const royTown = (p) => {
    const z = world.byId.get(p.zone), tier = (z && z.tier) || 1, t = `town${Math.min(4, tier)}`;
    const [lo, hi] = LEVELS[t] || [1, 99];
    if (p.char.level >= lo && p.char.level <= hi) return t;
    return p.char.level >= 45 ? 'town4' : p.char.level >= 30 ? 'town3' : p.char.level >= 15 ? 'town2' : 'town1';
  };
  function royReg(p, kind, on) {
    if (!ROY.at[kind]) return { error: 'Нет такой арены' };
    const at = royNext(kind), key = royKey(kind, at);
    if (at - Date.now() > ROY.regMs) return { error: `Запись откроется за 10 минут до начала` };
    if (kind === 'all' && p.char.level < ROY.allLvl) return { error: `Общая арена — с ${ROY.allLvl} уровня` };
    const list = (tour.roy[key] ??= []);
    // в одно время — только одна арена
    if (on && Object.entries(tour.roy).some(([k, l]) => k !== key && l.includes(p.uid) && +k.split(':')[1] === at)) return { error: 'Вы уже записаны на другую арену в это время' };
    const i = list.indexOf(p.uid);
    if (on && i < 0) list.push(p.uid);
    if (!on && i >= 0) list.splice(i, 1);
    saveTour();
    return { toast: on ? `🏟️ Вы записаны! Начало в ${new Date(at + MSK).toISOString().slice(11, 16)} МСК — будьте в игре, вас перенесёт на арену` : 'Запись отменена' };
  }
  const royInfo = (p) => Object.keys(ROY.at).map((kind) => {
    const at = royNext(kind), list = tour.roy[royKey(kind, at)] || [];
    return { kind, name: ROY_NAME[kind], at, open: at - Date.now() <= ROY.regMs, reg: list.includes(p.uid), n: list.length, min: ROY.min,
      times: ROY.at[kind], lvl: kind === 'all' ? ROY.allLvl : 0, prize: ROY.prize, rounds: ROY.maxRounds, roundMin: ROY.roundMs / 60e3 };
  });
  // Объявления и старт
  const royAnn = {};
  function royClock(now) {
    for (const kind of Object.keys(ROY.at)) {
      const at = royNext(kind, now - 1), key = royKey(kind, at);
      if (at - now <= ROY.regMs && !royAnn[key]) {
        royAnn[key] = 1;
        d.broadcast({ ev: 'roy', title: `🏟️ ${ROY_NAME[kind]} — через 10 минут`, text: 'Запись открыта в окне арены. Каждый раунд выбывает половина бойцов — победит последний!' });
        // Сообщение от бота — тем, кто не в игре: только об общей арене (с 10 уровня; арена по мирам — лишь объявление в игре, 13.12)
        if (kind === 'all' && d.push && now - (at - ROY.regMs) < 120e3) d.push('roy', `🏟️ ${ROY_NAME[kind]} в ${new Date(at + MSK).toISOString().slice(11, 16)} МСК — запись открыта в доме арены! Каждый раунд выбывает половина бойцов, призы — самоцветы и золото.`,
          (pr) => d.maxHeroLevel(pr) >= ROY.allLvl);
      }
    }
    for (const key of Object.keys(tour.roy)) {
      const [kind, at] = [key.split(':')[0], +key.split(':')[1]];
      if (at > now) continue;
      const uids = tour.roy[key]; delete tour.roy[key]; saveTour();
      if (now - at > 120e3) continue; // сервер был выключен во время начала — пропускаем
      royStart(kind, uids);
    }
  }
  function royStart(kind, uids) {
    const ps = [];
    for (const uid of uids) {
      const p = [...players.values()].find((o) => o.uid === uid && !o.offline);
      const z = p && world.byId.get(p.zone);
      if (!p || p.match || p.dead || (z && z.castle)) { if (p) p.socket.emit('chat', { sys: true, text: `🏟️ ${ROY_NAME[kind]}: вы заняты (бой, осада или гибель) — участие пропущено` }); continue; }
      ps.push(p);
    }
    const groups = kind === 'all' ? { all: ps } : ps.reduce((g, p) => { (g[royTown(p)] ??= []).push(p); return g; }, {});
    for (const [g, list] of Object.entries(groups)) {
      if (list.length < ROY.min) {
        for (const p of list) p.socket.emit('chat', { sys: true, keep: true, text: `🏟️ ${ROY_NAME[kind]} не состоялась: записалось ${list.length}, нужно хотя бы ${ROY.min}` });
        continue;
      }
      royMatch(kind, g === 'all' ? 'town2' : g, list);
    }
  }
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 1; };
  function royPlace(m) {
    const n = m.alive().length, r = (m.z.w / 2 - 4.5) * T, cx = m.z.ox + (m.z.w / 2) * T, cy = m.z.oy + (m.z.h / 2) * T;
    m.alive().forEach((p, i) => {
      const a = (i / n) * Math.PI * 2;
      d.moveToZone(p, m.z.id, { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      prep(p);
    });
  }
  function royMatch(kind, town, list) {
    const size = list.length <= 12 ? 24 : list.length <= 24 ? 32 : 40;
    const z = world.addPvpInstance(town, size), now = Date.now();
    const tier = kind === 'all' ? 2 : world.byId.get(town).tier || 1;
    const m = { id: seq++, z, mode: 'royale', royale: true, kind, town, tier, teams: list.map((p) => [p]), all: list.slice(), out: [], kills: {}, n: list.length,
      round: 1, startAt: now + 5000, over: false };
    m.alive = () => m.all.filter((p) => !m.out.includes(p));
    royRound(m, now + 5000);
    matches.set(z.id, m);
    // Общая арена: урон и здоровье подравнены — каждый бьёт как средний боец по среднему бойцу
    const D0 = kind === 'all' ? median(list.map((p) => p.dmg)) : 0, H0 = kind === 'all' ? median(list.map((p) => p.maxHp)) : 0;
    list.forEach((p, i) => {
      // После арены — в город, где был игрок; из данжа, логова, башни — в город мира этого места
      const z0 = world.byId.get(p.zone) || {};
      p.royBack = z0.kind === 'town' ? z0.id : z0.town || `town${Math.min(4, z0.tier || 1)}`;
      if (world.byId.get(p.royBack)?.kind !== 'town') p.royBack = 'town1';
      p.match = m.id; p.team = i; p.matchZone = z.id;
      p.royN = kind === 'all' ? { d: D0 / Math.max(1, p.dmg), h: p.maxHp / Math.max(1, H0) } : null;
      leave(p);
    });
    royPlace(m);
    for (const p of list) p.socket.emit('chat', { sys: true, keep: true, text: `🏟️ ${ROY_NAME[kind]}: ${list.length} бойцов. Раунд 1 через 5 секунд — выбудет ${Math.ceil(list.length / 2)}. Последний оставшийся побеждает!${kind === 'all' ? ' Сила бойцов подравнена.' : ''}` });
    return m;
  }
  // Начало раунда: сколько живых должно остаться
  function royRound(m, at) {
    const a = m.alive().length;
    m.roundAt = at; m.roundEnd = at + ROY.roundMs; m.need = Math.ceil(a / 2); m.keep = a - m.need; m.startAt = at;
  }
  function royOut(m, p, now, why) {
    if (m.out.includes(p)) return;
    m.out.push(p);
    p.royPlace = m.n - m.out.length + 1;
    const killer = Date.now() - (p.lastPvpAt || 0) < 8000 ? players.get(p.lastPvpBy) : null;
    if (killer && killer.match === m.id && killer !== p) {
      m.kills[killer.uid] = (m.kills[killer.uid] || 0) + 1;
      for (const o of m.all) if (players.has(o.id) && o.match === m.id) o.socket.emit('chat', { sys: true, text: `⚔️ ${killer.name} выбил ${p.name} · осталось ${m.alive().length}` });
    }
    if (players.has(p.id)) {
      p.socket.emit('chat', { sys: true, keep: true, text: `🏟️ Вы выбыли${why ? ` (${why})` : ''}: ${p.royPlace} место из ${m.n}. Награда — после конца арены` });
      setTimeout(() => royHome(m, p), ROY.outMs);
    }
  }
  function royHome(m, p) {
    if (!players.has(p.id) || p.match !== m.id) return;
    p.match = null; p.team = null; p.matchZone = null; p.royN = null;
    d.revive(p); p.cc = null;
    d.moveToZone(p, p.royBack || m.town);
    p.socket.emit('royale', null);
  }
  function royTick(m, now) {
    if (now < m.startAt) {
      for (const p of m.alive()) if (players.has(p.id)) p.cc = { type: 'stun', until: m.startAt };
      if ((m.sentAt || 0) + 1000 > now) return;
      m.sentAt = now;
      for (const p of m.alive()) p.socket.emit('royale', { pre: true, round: m.round, rounds: ROY.maxRounds, alive: m.alive().length, n: m.n, left: m.startAt - now, need: m.need, kills: m.kills[p.uid] || 0 });
      return;
    }
    if (m.begunAt !== m.startAt) { m.begunAt = m.startAt; for (const p of m.alive()) if (players.has(p.id)) { if (p.cc && p.cc.until <= m.startAt) p.cc = null; p.ccImmuneUntil = 0; d.markDirty && d.markDirty(p); } }
    for (const p of m.alive()) if (!alive(p, m)) royOut(m, p, now, players.has(p.id) && p.zone !== m.z.id ? 'покинули арену' : '');
    const a = m.alive();
    if (a.length <= 1) return royFinish(m, a);
    if (a.length <= m.keep || now >= m.roundEnd) {
      if (a.length > m.keep && m.round >= ROY.maxRounds) return royFinish(m, a); // последний раунд кончился — по победам и здоровью
      m.round++;
      royRound(m, now + ROY.gapMs);
      const msg = `🏟️ Раунд ${m.round}: живых ${a.length}, выбудет ${m.need}${m.round === ROY.maxRounds ? ' · последний раунд: по времени победит тот, у кого больше побед' : ''}. Начало через ${ROY.gapMs / 1000} с — здоровье восстановлено`;
      royPlace(m);
      for (const p of a) p.socket.emit('chat', { sys: true, text: msg });
      return;
    }
    if ((m.sentAt || 0) + 1000 > now) return;
    m.sentAt = now;
    for (const p of a) p.socket.emit('royale', { name: ROY_NAME[m.kind], round: m.round, rounds: ROY.maxRounds, alive: a.length, n: m.n, left: Math.max(0, m.roundEnd - now), need: a.length - m.keep, kills: m.kills[p.uid] || 0 });
  }
  function royFinish(m, a) {
    if (m.over) return;
    m.over = true;
    // Живые в конце: по победам, потом по здоровью
    const rest = a.slice().sort((x, y) => (m.kills[y.uid] || 0) - (m.kills[x.uid] || 0) || Math.max(0, y.hp) / y.maxHp - Math.max(0, x.hp) / x.maxHp);
    rest.forEach((p, i) => { p.royPlace = i + 1; });
    const ranked = [...rest, ...m.out.slice().reverse()];
    const win = ranked[0];
    for (const p of m.all) {
      const place = p.royPlace || m.n, pr = d.getProfile(p.uid), P = ROY.prize[place - 1], k = m.kills[p.uid] || 0;
      const gold = Math.round((ROY.each + ROY.kill * k + (P ? P.gold : 0)) * m.tier), gems = P ? P.gems : 0;
      pr.gold += gold; pr.gems = (pr.gems || 0) + gems;
      d.addPassXp(pr, place === 1 ? 20 : 8); d.quest(p.uid, 'arena');
      addPoints(pr, k + (place === 1 ? 5 : place <= 3 ? 2 : 0));
      if (place === 1) { (pr.titles ??= []).push(`👑 ${ROY_NAME[m.kind]}`); if (d.heroResult) d.heroResult(p.heroId, true); }
      const text = `🏟️ ${ROY_NAME[m.kind]}: ${place} место из ${m.n} · побед ${k} · +${gold} 💰${gems ? ` · +${gems} 💎` : ''}`;
      if (players.has(p.id)) { p.socket.emit('chat', { sys: true, keep: true, text }); if (p.match === m.id) p.socket.emit('matchEnd', { mode: ROY_NAME[m.kind], win: place === 1, gold }); }
      else d.notifyUid(p.uid, text);
    }
    if (win) d.broadcast({ ev: 'roy', title: `👑 ${ROY_NAME[m.kind]}: победил ${win.name}`, text: `${win.hero.name} · ${m.n} бойцов · побед ${m.kills[win.uid] || 0}` });
    d.save();
    setTimeout(() => {
      for (const p of m.all) royHome(m, p);
      for (const mon of monsters.values()) if (mon.zone === m.z.id) monsters.delete(mon.id);
      matches.delete(m.z.id); world.removeZone(m.z);
    }, 3500);
  }
  // Общая арена: множитель урона по игроку (pvpHit)
  const royK = (a, v) => (a.royN && v.royN && a.match === v.match ? a.royN.d * v.royN.h : 1);
  // Тест и админка: начать арену сейчас из этих игроков
  const royNow = (kind, uids) => royStart(kind, uids);
  setInterval(() => royClock(Date.now()), 1000);

  // ---------- Ход матчей ----------
  function tick(now) {
    for (const m of matches.values()) {
      if (m.over) continue;
      if (m.royale) { royTick(m, now); continue; }
      const M = MODES[m.mode];
      // До начала боя: оглушение на время отсчёта
      if (now < m.startAt) { for (const tm of m.teams) for (const p of tm) if (players.has(p.id)) p.cc = { type: 'stun', until: m.startAt }; continue; }
      // Бой начался: снять оглушение отсчёта и сразу сообщить героям, иначе клиент «держит» героя до первой посылки статов
      if (!m.begun) { m.begun = true; for (const tm of m.teams) for (const p of tm) if (players.has(p.id)) { if (p.cc && p.cc.until <= m.startAt) p.cc = null; p.ccImmuneUntil = 0; d.markDirty && d.markDirty(p); } }
      if (m.solo) {
        const p = m.teams[0][0], foe = monsters.get(m.foe);
        if (!foe) finish(m, 0, 'соперник повержен');
        else if (!alive(p, m)) finish(m, 1, players.has(p.id) && p.zone === m.z.id ? 'герой пал' : 'вы покинули арену');
        else if (now >= m.endAt) finish(m, Math.max(0, p.hp) / p.maxHp > foe.hp / foe.maxHp ? 0 : 1, 'время вышло');
        else send(m, now, [[p.name, p.hp / p.maxHp]], [[foe.name, foe.hp / foe.maxHp]]);
        continue;
      }
      const A = m.teams[0].some((p) => alive(p, m)), B = m.teams[1].some((p) => alive(p, m));
      if (!A || !B) finish(m, A ? 0 : B ? 1 : null, 'соперники повержены');
      else if (now >= m.endAt) { const a = hpShare(m.teams[0]), b = hpShare(m.teams[1]); finish(m, Math.abs(a - b) < 0.02 ? null : a > b ? 0 : 1, 'время вышло'); }
      else send(m, now, m.teams[0].map((p) => [p.name, alive(p, m) ? p.hp / p.maxHp : 0]), m.teams[1].map((p) => [p.name, alive(p, m) ? p.hp / p.maxHp : 0]));
    }
  }
  function send(m, now, a, b) {
    if ((m.sentAt || 0) + 1000 > now) return;
    m.sentAt = now;
    for (const [side, tm] of m.teams.entries()) for (const p of tm) {
      if (!players.has(p.id) || p.match !== m.id) continue;
      p.socket.emit('match', { mode: MODES[m.mode].name, left: Math.max(0, m.endAt - now), me: side ? b : a, foe: side ? a : b });
    }
  }
  setInterval(() => { matchmake(); tick(Date.now()); }, 250);

  // Друзья по команде друг друга не бьют; павший в матче не возрождается до конца боя
  const sameTeam = (a, b) => a.match && a.match === b.match && a.team === b.team;
  const holdsDeath = (p) => !!p.match;
  const info = (p) => ({
    modes: Object.entries(MODES).map(([id, M]) => ({ id, name: M.name, solo: !!M.solo, perDay: M.perDay || 0,
      left: M.solo ? M.perDay - (tries(d.getProfile(p.uid), id)[id] || 0) : null,
      waiting: !M.solo && world.byId.get(p.zone)?.kind === 'town' ? (queues[qKey(p.zone, id)] || []).reduce((s, e) => s + e.ids.length, 0) : 0 })),
    queued: (inQueue(p) || [null])[0]?.split(':')[1] || null,
    tour: tourInfo(p),
    roy: royInfo(p),
  });
  function tourInfo(p) {
    const wk = weekKey(), list = ranking(wk), me = d.getProfile(p.uid);
    const place = list.findIndex((t) => t.uid === p.uid) + 1;
    return { ends: weekEnd(), my: me.tour && me.tour.week === wk ? me.tour.pts : 0, place, top: list.slice(0, 10).map(({ name, pts, hero }) => ({ name, pts, hero })),
      prizes: TOUR_PRIZE, pts: TOUR_PTS, last: tour.last, gl: glInfo(p, wk) };
  }
  function glInfo(p, wk) {
    const L = tour.gl[wk] || { entrants: {} }, P = d.profiles(), ids = Object.keys(L.entrants);
    const top = ids.map((uid) => ({ name: (P[uid] && P[uid].arena && P[uid].arena.name) || (P[uid] && P[uid].name) || 'Герой', pts: P[uid] && P[uid].gl && P[uid].gl.week === wk ? P[uid].gl.pts : 0 })).sort((a, b) => b.pts - a.pts).slice(0, 5);
    const prevKey = Object.keys(tour.gl).filter((k) => k < wk).sort().pop(), prev = prevKey && tour.gl[prevKey].win;
    return { fee: GL.fee, min: GL.min, lvl: GL.lvl, share: GL.share, n: ids.length, pool: glPool(L), joined: !!L.entrants[p.uid], top,
      last: prev ? prev.map((w) => ({ name: (P[w.uid] && ((P[w.uid].arena && P[w.uid].arena.name) || P[w.uid].name)) || 'Герой', gram: w.gram })) : [] };
  }
  // Взносы ещё не подведённых недель — обязательство перед игроками (призы или возврат)
  const glOwed = () => Object.values(tour.gl).filter((L) => !L.done).reduce((x, L) => x + Object.keys(L.entrants).length * GL.fee * 1e9, 0);
  // Обнуление игры: очки участников стираются — взносы GRAM-лиги текущей (не разыгранной) недели вернуть
  function glWipe() {
    for (const [wk, L] of Object.entries(tour.gl)) {
      if (L.done) continue;
      L.done = true;
      for (const uid of Object.keys(L.entrants)) d.gram.giveBack(uid, L.entrants[uid].parts, `Обнуление игры: GRAM-лига ${wk} отменена — взнос возвращён`);
    }
    saveTour();
  }
  return { join, leave, info, tourInfo, royReg, royK, royNow, ROY, addPoints, sameTeam, holdsDeath, matches, MODES, glJoin, settle, glOwed, glWipe };
};
