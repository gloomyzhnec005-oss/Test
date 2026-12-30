// Новый год (план — docs/NEW_YEAR_PLAN.md). Включается ивентом «🎄 Новый год» (админка → Ивенты → Каталог), сам не идёт.
// Пока праздник идёт:
//  · в городах — Санта (NPC у Доски событий) и праздничный декор (клиент);
//  · снежинки ❄️ — праздничная валюта: падают с монстров данжей (не больше DAY_CAP в сутки), дают задания и подарки;
//  · окно Санты: подарок дня, 3 задания дня, цепочка «Письмо Санте» (шаг в день, 7 шагов), лавка, подарки;
//  · в данжах ~10% монстров — праздничные (server/mobs.js, ny: true), иногда вместо полубосса — Ледяной голем;
//  · Крампус — в логове мирового босса в 13:00 МСК и за два часа до мировых боссов (19:00 МСК; server/dungeon.js → spawnKrampus);
//  · раз в день в случайное время — «Воришка Санты» в случайном данже: кто поймает, получает сундук Санты.
// Снежинки и прогресс привязаны к запуску праздника (st.key): новый запуск — всё с нуля.
// Лавка открыта ещё SHOP_GRACE после конца, потом снежинки сгорают.
// GRAM и самоцветы за снежинки не продаются: снежинки фармятся, это был бы прямой вывод денег.
// Кровавые снежинки 🩸 — вторая валюта праздника, только за PvP: убийства героев в опасном данже, победы на арене,
// полубоссы и боссы опасного данжа, кровавые задания дня. Тратятся в «Лавке Крампуса» (окно Санты → вкладка 🩸).
module.exports = function createNewYear({ store, I, X, Events, getProfile, notifyUid, broadcast, log, world, monsters, D, inZone, players, clanOf, pushFx, friends, onComp }) {
  const NY27 = require('./ny27');
  const DAY_CAP = 150, FL_HAND = 0.36, FL_AF = 0.07, GIFT_CAP = 10, SHOP_GRACE = 3 * 864e5, B_CAP = 80;
  const MSK = 3 * 36e5;
  const dayKey = (t = Date.now()) => new Date(t + MSK).toISOString().slice(0, 10);
  const mskHour = (t = Date.now()) => new Date(t + MSK).getUTCHours();
  const st = store.readJSON('newyear.json', null) || {};
  st.thief ??= {}; st.kr ??= {};
  let dirty = false;
  const save = () => { dirty = false; try { store.writeJSON('newyear.json', st); } catch (e) { console.error('ny save', e.message); } };
  setInterval(() => { if (dirty) save(); }, 20e3).unref();
  const touch = () => { dirty = true; };

  const run = () => Events.active('newyear');
  const on = () => !!run();
  const shopOpen = () => on() || (st.end && Date.now() < st.end + SHOP_GRACE);
  // Состояние праздника — клиенту (декор, Санта, кнопка в меню)
  const pub = () => ({ on: on(), end: st.end || 0, shop: !!shopOpen(), snow: !!Events.active('snowball'), at27: NY27.AT });

  // ---------- Профиль ----------
  function my(pr) {
    if (!st.key) return null;
    if (!pr.ny || pr.ny.k !== st.key) pr.ny = { k: st.key, fl: 0, gifts: 0, buy: {}, ch: { s: 0, p: 0, d: '' } };
    const n = pr.ny, day = dayKey();
    if (n.day !== day) { n.day = day; n.dFl = 0; n.dGifts = 0; n.q = null; n.bDay = {}; n.dBf = 0; n.bq = null; n.pv = {}; }
    if (!n.q) n.q = { ids: pickQuests(pr, day), prog: {}, got: {}, bonus: false };
    n.bf ??= 0; n.pv ??= {};
    if (!n.bq) n.bq = { ids: pickQuests(pr, day, Object.keys(BQUESTS), 2), prog: {}, got: {} };
    return n;
  }
  // Кровавые: с убийств и монстров — не больше B_CAP в сутки; задания — сверх лимита. Очки «Кровавой метели» — только с убийств.
  const addBlood = (uid, n, v, kill) => { if (kill) { v = Math.min(v, B_CAP - (n.dBf || 0)); if (v <= 0) return 0; n.dBf = (n.dBf || 0) + v; try { Events.track(uid, 'nyBlood', v); } catch (e) { console.error('ny blood ev', e); } } n.bf += v; touch(); return v; };
  const addFlakes = (n, v, drop) => { if (drop) { v = Math.min(v, DAY_CAP - (n.dFl || 0)); if (v <= 0) return 0; n.dFl = (n.dFl || 0) + v; } n.fl += v; return v; };

  // ---------- Задания дня (3 из пула, у каждого свой набор на день) ----------
  const QUESTS = {
    fest: { icon: '🎄', name: 'Метель на тропах', desc: 'Победите 25 праздничных монстров в данжах', goal: 25 },
    thief: { icon: '🎁', name: 'Воришки подарков', desc: 'Поймайте 2 гоблинов-воришек', goal: 2 },
    open: { icon: '📦', name: 'Снежная почта', desc: 'Откройте 3 подарка (они падают с монстров)', goal: 3 },
    tree: { icon: '🌟', name: 'В гостях у ёлки', desc: 'Подойдите к большой ёлке на площади города и нажмите на неё', goal: 1 },
    boss: { icon: '👑', name: 'Ледяная закалка', desc: 'Победите босса данжа', goal: 1 },
    elite: { icon: '⭐', name: 'Праздничная охота', desc: 'Победите 10 усиленных, редких монстров или полубоссов', goal: 10 },
    party: { icon: '🤝', name: 'Праздник вместе', desc: 'Победите 30 монстров в группе (союзник рядом)', goal: 30 },
  };
  const Q_REWARD = { fl: 25, gold: 400 };
  // Кровавые задания дня (2 из пула)
  const BQUESTS = {
    pkKill: { icon: '🩸', name: 'Кровь на снегу', desc: 'Победите 2 героев в опасном данже (засчитываются те же, что в «Кровавом саду»)', goal: 2 },
    arena: { icon: '⚔️', name: 'Снежная арена', desc: 'Выиграйте 3 боя на арене', goal: 3 },
    pkMobs: { icon: '☠️', name: 'Багровая метель', desc: 'Победите 40 монстров в опасном данже', goal: 40 },
    pkBoss: { icon: '👑', name: 'Трофей Крампуса', desc: 'Победите полубосса или босса в опасном данже', goal: 1 },
  };
  const BQ_REWARD = 12;
  function pickQuests(pr, day, ids = Object.keys(QUESTS), cnt = 3) {
    // 22.12: Math.imul — обычное умножение больших чисел теряло младшие разряды, последовательность зацикливалась
    // и цикл «3 разных задания» не кончался никогда (сервер вис). Теперь — выбор без повторов из оставшихся, без цикла
    let h = cnt; for (const c of `${pr.created || 0}${pr.name || ''}${day}`) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    const left = [...ids], out = [];
    while (out.length < cnt && left.length) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; out.push(left.splice((h >>> 8) % left.length, 1)[0]); }
    return out;
  }

  // ---------- Цепочка «Письмо Санте»: шаг в день ----------
  const CHAIN = [
    { icon: '✉️', name: 'Потерянное письмо', desc: 'Победите праздничного монстра — у кого-то из них письмо Санты', type: 'fest', goal: 1 },
    { icon: '🎁', name: 'Мешки с подарками', desc: 'Отбейте у гоблинов-воришек 3 мешка', type: 'thief', goal: 3 },
    { icon: '🔴', name: 'Ёлочные игрушки', desc: 'Соберите 8 ёлочных игрушек с праздничных монстров (с Ёлки-мимика — всегда)', type: 'bauble', goal: 8 },
    { icon: '🧊', name: 'Ледяной голем', desc: 'Победите Ледяного голема — он иногда встаёт в данже вместо полубосса', type: 'golem', goal: 1 },
    { icon: '🛡️', name: 'Праздник для всех', desc: 'Принесите клану 300 очков войны кланов или победите 150 монстров в группе', type: 'team', goal: 300 },
    { icon: '📦', name: 'Подарки ждут', desc: 'Откройте 5 подарков', type: 'open', goal: 5 },
    { icon: '😈', name: 'Крампус', desc: 'Сразитесь с Крампусом в логове мирового босса (вклад от 1% урона)', type: 'krampus', goal: 1 },
  ];
  const CHAIN_STEP = { fl: 40, gold: 600 };
  // Финал: рамка, 500 ❄️ и эпическая вещь своего мира под класс героя
  const CHAIN_FINAL = { fl: 500 };

  // Прогресс: задания дня и шаг цепочки
  function bump(uid, type, n = 1) {
    if (!on()) return;
    const pr = getProfile(uid), m = pr && my(pr); if (!m) return;
    for (const id of m.q.ids) if (id === type && !m.q.got[id]) m.q.prog[id] = Math.min(QUESTS[id].goal, (m.q.prog[id] || 0) + n);
    for (const id of m.bq.ids) if (id === type && !m.bq.got[id]) m.bq.prog[id] = Math.min(BQUESTS[id].goal, (m.bq.prog[id] || 0) + n);
    const c = CHAIN[m.ch.s];
    if (c && m.ch.d !== dayKey() && (c.type === type || (c.type === 'team' && (type === 'clanWar' || type === 'partyKill')))) {
      const v = c.type === 'team' ? (type === 'clanWar' ? n : n * 2) : n; // 150 монстров в группе = 300 очков клана
      m.ch.p = Math.min(c.goal, (m.ch.p || 0) + v);
    }
    touch();
  }
  // Из общего трекера заданий игры (server/index.js → track)
  function track(uid, type, n = 1, info = {}) {
    if (!on()) return;
    if (type === 'boss') bump(uid, 'boss', n);
    else if (type === 'elite') bump(uid, 'elite', n);
    else if (type === 'partyKill') bump(uid, 'partyKill', n), bump(uid, 'party', n);
    else if (type === 'clanWar') bump(uid, 'clanWar', n);
  }

  // ---------- Монстры ----------
  const FEST = [['nySnowman', 30], ['nyGinger', 22], ['nyFir', 22], ['nyThief', 14], ['nyDeer', 12]];
  const TEST = process.env.NY_TEST === '1'; // локальные тесты: много праздничных монстров, Крампус в любой час
  const FEST_SHARE = TEST ? 0.7 : 0.1;
  function roomMob() {
    if (!on() || Math.random() >= FEST_SHARE) return null;
    let r = Math.random() * 100;
    for (const [type, w] of FEST) {
      if ((r -= w) > 0) continue;
      if (type === 'nyThief') return { type, ttl: 25e3 }; // убегает и через 25 с исчезает
      if (type === 'nyDeer') return { type, rank: 'magic' };
      return { type };
    }
    return { type: 'nySnowman' };
  }
  const miniSwap = () => on() && Math.random() < 0.25;
  // Убийство монстра в данже (server/index.js → damageMonster)
  function onKill(p, m, z) {
    if (!on() || !z || z.kind !== 'dungeon' || m.rank === 'world') return;
    const pr = getProfile(p.uid), n = my(pr); if (!n) return;
    const def = X.MOBS[m.type] || {}, R = Math.random;
    let fl = 0, gift = 0, bf = 0;
    if (z.pk) { // опасный данж: кровавые снежинки с полубоссов и боссов
      bump(p.uid, 'pkMobs');
      if (m.rank === 'boss' || m.rank === 'mini') { bump(p.uid, 'pkBoss'); bf = addBlood(p.uid, n, m.rank === 'boss' ? 4 : 2, true); }
    }
    if (def.ny) {
      bump(p.uid, 'fest');
      fl = { nyThief: 3 + Math.floor(R() * 3), nyDeer: 5 + Math.floor(R() * 4), nyIceGolem: 15 }[m.type] || 1 + (R() < 0.5 ? 1 : 0);
      if (m.type === 'nyThief') { gift = R() < 0.5 ? 1 : 0; bump(p.uid, 'thief'); }
      if (m.type === 'nyIceGolem') { gift = 2; bump(p.uid, 'golem'); }
      if (CHAIN[n.ch.s] && CHAIN[n.ch.s].type === 'bauble' && (m.type === 'nyFir' || R() < 0.3)) bump(p.uid, 'bauble');
      if (m.santa) { gift += 3; addFlakes(n, 30); give(pr, { chest: 1 }); broadcast({ ev: 'boss', title: '🎅 Воришка Санты пойман!', text: `${pr.name || 'Герой'} вернул мешок Санты` }); st.thief.caught = dayKey(); touch(); }
    } else {
      if (m.rank === 'boss') fl = 3 + Math.floor(R() * 3);
      else if (m.rank === 'mini') fl = 1 + (R() < 0.5 ? 1 : 0);
      else if (m.rank === 'rare' || m.rank === 'magic') fl = R() < 0.1 ? 1 + (R() < 0.3 ? 1 : 0) : 0;
      else fl = R() < 0.02 ? 1 : 0;
      if (R() < 0.01) gift = 1;
    }
    // Темп: дневная норма (DAY_CAP) — не меньше 1 ч ручного боя и 5 ч автобоя даже при 20 убийствах в минуту
    // (замеры 10.12: автобой 13–17 убийств в минуту; без множителя в среднем ≈0,35 ❄️ за убийство). Дробное — случайным округлением.
    if (fl) fl = Math.floor(fl * (p.autofarm ? FL_AF : FL_HAND) + R());
    const got = fl ? addFlakes(n, fl, true) : 0;
    if (gift && (n.dGifts || 0) < GIFT_CAP) { gift = Math.min(gift, GIFT_CAP - (n.dGifts || 0)); n.gifts += gift; n.dGifts = (n.dGifts || 0) + gift; } else gift = 0;
    if (got || gift || bf) {
      touch();
      if (p.socket) p.socket.emit('nyDrop', { fl: got, gift, bf, x: m.x, y: m.y });
    }
  }

  // ---------- Крампус ----------
  // Пора ли Крампусу: два раза в день — в 13:00 МСК и за два часа до мировых боссов (WB_TIME, по умолчанию 21:00 → 19:00 МСК).
  // Появляется в первые 10 минут слота (после перезапуска сервера — тоже), держится час и уходит не позже прихода мировых боссов
  const KR_DAY_HOUR = 13;
  function krampusDue(town, now, wbNext) {
    if (NY27.midnight(now)) { if (st.kr[town] === 'ny27') return false; st.kr[town] = 'ny27'; touch(); return true; } // 31.12: «Старый год» ровно в полночь
    if (!on()) return false;
    const h = mskHour(now), min = new Date(now + MSK).getUTCMinutes(), before = wbNext - now;
    const evening = before <= 2 * 3600e3 && before > 2 * 3600e3 - 600e3;
    const day = h === KR_DAY_HOUR && min < 10 && before > 3600e3;
    if (!TEST && !evening && !day) return false;
    const slot = TEST ? `${dayKey(now)}_${h}_${Math.floor(min / 5)}` : `${dayKey(now)}_${evening ? 'ev' : 'day'}`;
    if (st.kr[town] === slot) return false;
    st.kr[town] = slot; touch();
    return true;
  }
  function krampusDown(m) {
    const total = Object.values(m.contrib || {}).reduce((s, v) => s + v, 0) || 1;
    const top = Object.entries(m.contrib || {}).sort((a, b) => b[1] - a[1]);
    const mid = NY27.mdone(); // в новогоднюю полночь — сундук каждому, кто ударил
    top.forEach(([uid, dmg], i) => {
      const part = dmg / m.maxHp;
      if (part < (mid ? 1e-9 : 0.01)) return;
      const pr = getProfile(uid), n = my(pr); if (!n) return;
      const fl = Math.round(10 + 40 * Math.min(1, part * 4)) + (i < 3 ? [30, 20, 10][i] : 0);
      addFlakes(n, fl); n.gifts += i < 10 ? 2 : 1;
      if (i < 10 || mid) give(pr, { chest: 1 });
      pr.gold = (pr.gold || 0) + Math.round(300 * (m.tier || 1) * (0.5 + Math.min(1, part * 4)));
      bump(uid, 'krampus');
      try { Events.track(uid, 'krampus', Math.round(dmg)); } catch (e) { console.error('ny krampus ev', e); }
      notifyUid(uid, `😈 Крампус повержен! Ваш вклад ${Math.round(dmg / total * 100)}%: +${fl} ❄️, подарки${i < 10 || mid ? ' и праздничный сундук' : ''} — у Санты`);
    });
    broadcast({ ev: 'boss', title: '😈 Крампус повержен!', text: `${top.slice(0, 3).map(([u], i) => `${['🥇', '🥈', '🥉'][i]} ${getProfile(u).name || 'Герой'}`).join(' · ')} · награды — у Санты` });
    touch();
  }

  // ---------- Воришка Санты: раз в день в случайное время 14:00–22:00 МСК, в случайном данже ----------
  function thiefTick(now) {
    if (!on()) return;
    const day = dayKey(now);
    if (st.thief.day !== day) { st.thief = { day, at: TEST ? now + 20e3 : now + Math.max(0, (14 - mskHour(now)) * 36e5) + Math.random() * Math.max(1, (22 - Math.max(14, mskHour(now)))) * 36e5 }; touch(); }
    if (st.thief.done || now < st.thief.at || (!TEST && mskHour(now) >= 23)) return;
    const zones = world.zones.filter((z) => z && z.kind === 'dungeon' && z.dg && !z.dg.pk && z.rooms);
    const z = zones[Math.floor(Math.random() * zones.length)]; if (!z) return;
    const rooms = z.rooms.filter((r) => r.role === 'normal');
    const r = rooms[Math.floor(Math.random() * rooms.length)]; if (!r) return;
    const m = D.create(z, 'nyThief', z.abs(r.cx, r.cy), z.dg.lv[1], { rank: 'rare', name: '🎅 Воришка Санты', hpMult: 4 });
    m.ny = true; m.santa = true; m.room = z.rooms.indexOf(r); m.nyGone = now + 30 * 60e3;
    st.thief.done = true; touch();
    broadcast({ ev: 'boss', title: '🎅 Воришка Санты сбежал с мешком!', text: `${z.dg.name} (${(world.byId.get(z.town) || {}).name || ''}) · 30 минут · кто поймает — сундук Санты и 30 ❄️` });
    log(`Новый год: воришка Санты в «${z.dg.name}»`);
  }
  // Праздничные монстры с таймером (воришки) уходят сами
  setInterval(() => {
    const now = Date.now();
    try {
      for (const m of monsters.values()) if (m.nyGone && now >= m.nyGone) {
        monsters.delete(m.id);
        if (m.santa) for (const o of inZone(m.zone)) o.socket.emit('chat', { sys: true, text: '🎅 Воришка Санты скрылся с мешком…' });
      }
      thiefTick(now);
      const r = run();
      if (r && (st.key !== r.start || st.end !== r.end)) { st.key = r.start; st.end = r.end; touch(); }
    } catch (e) { console.error('ny tick', e); }
  }, 2000).unref();

  // ---------- Награды ----------
  const CHEST = [ // праздничный сундук: одно случайное (25.12: снятые эликсиры опыта и богатства не виднелись в сумке — заменены)
    [22, { mats: { potHp2: 3 } }], [9, { mats: { elxAtk: 1 } }], [9, { mats: { elxDef: 1 } }], [14, { mats: { dust: 2 } }], [12, { gold: 1500 }],
    [10, { mats: { chestWander: 1 } }], [8, { mats: { elxAgi: 1 } }], [8, { mats: { luckStone: 1 } }], [5, { itemSpins: 1 }], [3, { mats: { elxXp2: 1 } }],
  ];
  const GIFT = [[40, { gold: 400 }], [25, { mats: { potHp2: 2 } }], [15, { mats: { dust: 1 } }], [10, { mats: { elxAtk: 1 } }], [10, { fl: 5 }]];
  const roll = (list) => { let r = Math.random() * list.reduce((a, [w]) => a + w, 0); for (const [w, v] of list) if ((r -= w) <= 0) return v; return list[0][1]; };
  function give(pr, r, out = []) {
    const n = my(pr);
    if (r.fl && n) { addFlakes(n, r.fl); out.push(`${r.fl} ❄️`); }
    if (r.gold) { pr.gold = (pr.gold || 0) + r.gold; out.push(`${r.gold} 💰`); }
    if (r.itemSpins) { pr.itemSpins = (pr.itemSpins || 0) + r.itemSpins; out.push(`печать снаряжения ×${r.itemSpins}`); }
    for (const [k, v] of Object.entries(r.mats || {})) if (I.MATS[k]) { I.addMat(pr, k, v); out.push(`${I.MATS[k].name} ×${v}`); }
    if (r.chest) for (let i = 0; i < r.chest; i++) give(pr, roll(CHEST), out);
    if (r.kchest) for (let i = 0; i < r.kchest; i++) give(pr, roll(KCHEST), out);
    if (r.cosm) { const C2 = (pr.cosm ??= { owned: [] }); if (!C2.owned.includes(r.cosm)) C2.owned.push(r.cosm); out.push(r.cosm.startsWith('aura') ? 'сияние «Кровавая вьюга» (Магазин → Внешний вид)' : 'рамка «Кровавая метель» (Магазин → Внешний вид)'); }
    if (r.pet) { const C2 = (pr.comp ??= { owned: [], active: null }); if (!C2.owned.includes(r.pet)) C2.owned.push(r.pet); C2.active = r.pet; out.push(`спутник «${I.COMPANIONS[r.pet].name}» уже рядом с вами`); }
    if (r.title) { (pr.titles ??= []); if (!pr.titles.includes(r.title)) pr.titles.push(r.title); pr.title = r.title; out.push(`титул «${r.title}»`); }
    if (r.stk) { const C2 = (pr.cosm ??= { owned: [] }); for (const k of NY_STICKERS) if (!C2.owned.includes('sticker:' + k)) C2.owned.push('sticker:' + k); out.push('новогодние стикеры — в чате'); }
    if (r.frame) { const C2 = (pr.cosm ??= { owned: [] }); if (!C2.owned.includes('frame:newyear')) C2.owned.push('frame:newyear'); out.push('рамка «Новогодняя»'); }
    return out;
  }
  // Лавка Санты (цены — docs/NEW_YEAR_PLAN.md; сверены с ценами подарков: сундук ≈ 2 дня заданий не даёт больше, чем обычный вход)
  const SHOP = {
    frame: { icon: '🖼️', name: 'Рамка аватара «Новогодняя»', price: 300, limit: 1, r: { frame: 1 } },
    nysnow: { icon: '⛄', name: 'Спутник «Снеговичок» (опыт +5%) — только в этот Новый год', price: 1750, limit: 1, ex: true, r: { pet: 'nysnow' } },
    nyfawn: { icon: '🦌', name: 'Спутник «Оленёнок» (золото +5%) — только в этот Новый год', price: 1750, limit: 1, ex: true, r: { pet: 'nyfawn' } },
    chest: { icon: '🎁', name: 'Праздничный сундук (эликсиры, свитки, пыль, печать — одно случайное)', price: 80, day: 10, r: { chest: 1 } },
    elxXp2: { icon: '📗', name: 'Великий эликсир опыта', price: 60, day: 5, r: { mats: { elxXp2: 1 } } },
    itemSpin: { icon: '🎟️', name: 'Печать снаряжения', price: 150, limit: 3, r: { itemSpins: 1 } },
    luck: { icon: '🍀', name: 'Камень удачи', price: 120, limit: 3, r: { mats: { luckStone: 1 } } },
  };

  // ---------- Окно Санты ----------
  function info(p) {
    const pr = getProfile(p.uid), n = my(pr);
    if (!n) return { error: 'Праздник ещё не начался' };
    const day = dayKey(), c = CHAIN[n.ch.s];
    return {
      on: on(), end: st.end, shop: shopOpen(), donate: !!Events.active('nygifts'), shopUntil: st.end + SHOP_GRACE, fl: n.fl, dFl: n.dFl || 0, cap: DAY_CAP, gifts: n.gifts, giftDay: n.gift !== day,
      quests: n.q.ids.map((id) => ({ id, ...QUESTS[id], prog: n.q.prog[id] || 0, got: !!n.q.got[id] })), qReward: Q_REWARD, bonus: n.q.bonus,
      chain: { step: n.ch.s, total: CHAIN.length, cur: c ? { ...c, prog: n.ch.p || 0, wait: n.ch.d === day } : null, steps: CHAIN.map((x) => ({ icon: x.icon, name: x.name })), reward: CHAIN_STEP },
      bf: n.bf, dBf: n.dBf || 0, bCap: B_CAP, bqReward: BQ_REWARD,
      bquests: n.bq.ids.map((id) => ({ id, ...BQUESTS[id], prog: n.bq.prog[id] || 0, got: !!n.bq.got[id] })),
      bshop: Object.entries(BSHOP).map(([id, s]) => ({ id, icon: s.icon, name: s.name, price: s.price, ex: !!s.ex, owned: owns(pr, id), left: s.limit ? s.limit - ((n.bbuy || {})[id] || 0) : s.day ? s.day - ((n.bDay || {})['b_' + id] || 0) : null, per: s.limit ? 'всего' : 'сегодня' })),
      shopList: Object.entries(SHOP).map(([id, s]) => ({ id, icon: s.icon, name: s.name, price: s.price, ex: !!s.ex, owned: !!s.r.pet && ((pr.comp || {}).owned || []).includes(s.r.pet), left: s.limit ? s.limit - (n.buy[id] || 0) : s.day ? s.day - ((n.bDay || {})[id] || 0) : null, per: s.limit ? 'всего' : 'сегодня' })),
    };
  }
  function act(p, d = {}) {
    const pr = getProfile(p.uid), n = my(pr);
    if (!n) return { error: 'Праздник ещё не начался' };
    const day = dayKey();
    if (d.a === 'gift') {
      if (!on()) return { error: 'Праздник закончился' };
      if (n.gift === day) return { error: 'Подарок дня уже получен — завтра новый' };
      n.gift = day; touch();
      return { toast: `🎅 Подарок дня: ${give(pr, { fl: 10, gold: 300 }).join(', ')}` };
    }
    if (d.a === 'open') {
      if (!(n.gifts > 0)) return { error: 'Подарков нет — они падают с монстров в данжах' };
      const cnt = Math.min(n.gifts, Math.max(1, Math.min(10, Number(d.n) || 1))), out = [];
      for (let i = 0; i < cnt; i++) give(pr, roll(GIFT), out);
      n.gifts -= cnt; touch();
      bump(p.uid, 'open', cnt);
      return { toast: `📦 Подарки (${cnt}): ${out.join(', ')}` };
    }
    if (d.a === 'quest') {
      const id = String(d.id || ''), q = QUESTS[id];
      if (!q || !n.q.ids.includes(id)) return { error: 'Нет такого задания' };
      if (n.q.got[id]) return { error: 'Награда уже получена' };
      if ((n.q.prog[id] || 0) < q.goal) return { error: 'Задание ещё не выполнено' };
      n.q.got[id] = true;
      const out = give(pr, Q_REWARD);
      if (!n.q.bonus && n.q.ids.every((x) => n.q.got[x])) { n.q.bonus = true; give(pr, { chest: 1 }, out); out.push('за все задания дня — праздничный сундук'); }
      touch();
      return { toast: `${q.icon} ${q.name}: ${out.join(', ')}` };
    }
    if (d.a === 'chain') {
      const c = CHAIN[n.ch.s];
      if (!c) return { error: 'Цепочка пройдена' };
      if (n.ch.d === day) return { error: 'Следующий шаг откроется завтра' };
      if ((n.ch.p || 0) < c.goal) return { error: 'Шаг ещё не выполнен' };
      const out = give(pr, CHAIN_STEP);
      n.ch.s++; n.ch.p = 0; n.ch.d = day;
      if (n.ch.s >= CHAIN.length) {
        give(pr, { ...CHAIN_FINAL, frame: 1 }, out);
        const lv = (p.char && p.char.level) || 1, tier = lv >= 30 ? 3 : lv >= 15 ? 2 : 1; // вещь мира, где сейчас герой
        const it = I.bindLoot(I.createItem(['weapon', 'armor', 'helm', 'gloves', 'boots'][Math.floor(Math.random() * 5)], 'epic', tier, null, p.heroId ? I.classOf(p.heroId) : null));
        I.addItem(pr, it, Infinity); // награда — сверх лимита сумки
        out.push(`эпическая вещь «${I.itemView(it).name}»`);
        broadcast({ ev: 'boss', title: '🎅 Письмо Санте доставлено!', text: `${pr.name || 'Герой'} прошёл всю цепочку Санты` });
      }
      touch();
      return { toast: `${c.icon} ${c.name}: ${out.join(', ')}` };
    }
    if (d.a === 'buy') {
      if (!shopOpen()) return { error: 'Лавка Санты закрыта' };
      const id = String(d.id || ''), s = SHOP[id];
      if (!s) return { error: 'Нет такого товара' };
      if (s.limit && (n.buy[id] || 0) >= s.limit) return { error: 'Больше купить нельзя' };
      n.bDay ??= {};
      if (s.day && (n.bDay[id] || 0) >= s.day) return { error: 'На сегодня всё — завтра можно ещё' };
      if (id === 'frame' && ((pr.cosm || {}).owned || []).includes('frame:newyear')) return { error: 'Рамка уже есть' };
      if (s.r.pet && ((pr.comp || {}).owned || []).includes(s.r.pet)) return { error: 'Уже есть' };
      if (n.fl < s.price) return { error: `Нужно ${s.price} ❄️, у вас ${n.fl}` };
      n.fl -= s.price; n.buy[id] = (n.buy[id] || 0) + 1; n.bDay[id] = (n.bDay[id] || 0) + 1; touch();
      const got = give(pr, s.r);
      if (s.r.pet && onComp) onComp(p.uid);
      return { toast: `🎅 Куплено: ${got.join(', ')} (−${s.price} ❄️)` };
    }
    if (d.a === 'bquest') {
      const id = String(d.id || ''), q = BQUESTS[id];
      if (!q || !n.bq.ids.includes(id)) return { error: 'Нет такого задания' };
      if (n.bq.got[id]) return { error: 'Награда уже получена' };
      if ((n.bq.prog[id] || 0) < q.goal) return { error: 'Задание ещё не выполнено' };
      n.bq.got[id] = true; addBlood(p.uid, n, BQ_REWARD);
      return { toast: `${q.icon} ${q.name}: +${BQ_REWARD} 🩸` };
    }
    if (d.a === 'bbuy') {
      if (!shopOpen()) return { error: 'Лавка Крампуса закрыта' };
      const id = String(d.id || ''), s = BSHOP[id];
      if (!s) return { error: 'Нет такого товара' };
      n.bbuy ??= {}; n.bDay ??= {};
      if (s.limit && (n.bbuy[id] || 0) >= s.limit) return { error: 'Больше купить нельзя' };
      if (s.day && (n.bDay['b_' + id] || 0) >= s.day) return { error: 'На сегодня всё — завтра можно ещё' };
      if (s.limit && owns(pr, id)) return { error: 'Уже есть' };
      if (n.bf < s.price) return { error: `Нужно ${s.price} 🩸, у вас ${n.bf}` };
      n.bf -= s.price; n.bbuy[id] = (n.bbuy[id] || 0) + 1; n.bDay['b_' + id] = (n.bDay['b_' + id] || 0) + 1; touch();
      const got = give(pr, s.r);
      if (s.r.pet && onComp) onComp(p.uid); // спутник сразу виден и даёт бонус
      return { toast: `😈 Куплено: ${got.join(', ')} (−${s.price} 🩸)`, stk: stickersOf(pr) };
    }
    if (d.a === 'donate') { // «Подарки под ёлку»: снежинки — в счёт клана
      if (!Events.active('nygifts')) return { error: 'Ивент «Подарки под ёлку» сейчас не идёт' };
      const c = clanOf(p.uid); if (!c || c.system) return { error: 'Нужен клан (Академия героев не участвует)' };
      const v = Math.floor(Number(d.n) || 0);
      if (!(v >= 10)) return { error: 'Не меньше 10 ❄️' };
      if (n.fl < v) return { error: `У вас ${n.fl} ❄️` };
      n.fl -= v; touch();
      Events.track(p.uid, 'nyGift', v);
      return { toast: `🎁 ${v} ❄️ — под ёлку клана «${c.name}»` };
    }
    if (d.a === 'tree') {
      if (!on()) return { error: 'Праздник закончился' };
      const z = world.byId.get(p.zone);
      if (!z || z.kind !== 'town') return { error: 'Ёлка — на площади города' };
      const c = z.abs(24, 17);
      if (Math.hypot(p.x - c.x, p.y - c.y) > 260) return { error: 'Подойдите к ёлке поближе' };
      if (n.tree === day) return { toast: '🌟 Ёлка сияет! Сегодня вы уже загадали желание' };
      n.tree = day; bump(p.uid, 'tree');
      return { toast: `🌟 Вы загадали желание у ёлки: ${give(pr, { fl: 5 }).join(', ')}` };
    }
    return { error: 'Неизвестное действие' };
  }
  // ---------- Кровавые снежинки: PvP ----------
  // Защита от накрутки — как в «Кровавом саду»: жертва от 10 ур., не слабее убийцы больше чем на 5 уровней,
  // аккаунт жертвы старше суток, не своя группа или клан, одну жертву — не больше 2 раз в день.
  const B_PK = { red: 6, pink: 4, white: 2 }, B_ARENA = 1;
  const lvlOf = (p) => (p.char && p.char.level) || 0;
  function pvpKill(killer, victim, vs) {
    if (!on() || !killer || !victim || killer.uid === victim.uid) return;
    const kpr = getProfile(killer.uid), n = my(kpr); if (!n) return;
    const vpr = getProfile(victim.uid);
    if (lvlOf(victim) < 10 || lvlOf(victim) < lvlOf(killer) - 5 || (friends && friends(killer, victim)) || !vpr.created || Date.now() - vpr.created < 864e5) return;
    if ((n.pv[victim.uid] || 0) >= 2) return;
    n.pv[victim.uid] = (n.pv[victim.uid] || 0) + 1;
    bump(killer.uid, 'pkKill');
    const v = addBlood(killer.uid, n, B_PK[vs] || 2, true);
    if (v && killer.socket) killer.socket.emit('chat', { sys: true, text: `🩸 +${v} кровавых снежинок · сегодня ${n.dBf} / ${B_CAP}` });
  }
  function arenaWin(winner, victim) {
    if (!on() || !winner || !victim || winner.uid === victim.uid) return;
    const pr = getProfile(winner.uid), n = my(pr); if (!n) return;
    const vpr = getProfile(victim.uid), k = 'a_' + victim.uid; // та же защита, что в опасном данже
    if (lvlOf(victim) < 10 || lvlOf(victim) < lvlOf(winner) - 5 || (friends && friends(winner, victim)) || !vpr.created || Date.now() - vpr.created < 864e5 || (n.pv[k] || 0) >= 2) return;
    n.pv[k] = (n.pv[k] || 0) + 1;
    bump(winner.uid, 'arena');
    const v = addBlood(winner.uid, n, B_ARENA, true);
    if (v && winner.socket) winner.socket.emit('chat', { sys: true, text: `🩸 +${v} кровавых снежинок · сегодня ${n.dBf} / ${B_CAP}` });
  }
  // Лавка Крампуса — за кровавые снежинки. Главное — праздничные вещи, которых после Нового года не достать
  // (спутник, сияние, рамка, титул, стикеры); ресурсы — дороже, чем у Санты за обычные снежинки.
  const KCHEST = [[22, { mats: { potHp2: 3 } }], [16, { mats: { elxFury: 1 } }], [16, { mats: { elxVamp: 1 } }], [14, { mats: { elxAtk: 1 } }], [12, { mats: { dust: 2 } }],
    [10, { mats: { chestWander: 1 } }], [6, { mats: { luckStone: 1 } }], [4, { mats: { bpBox: 1 } }]];
  const NY_STICKERS = ['ny_krampus', 'ny_santa', 'ny_snowman'];
  const TITLE = 'Гроза Крампуса';
  const BSHOP = {
    pet: { icon: '😈', name: 'Спутник «Крампусёнок» (урон +5%) — только в этот Новый год', price: 400, limit: 1, ex: true, r: { pet: 'krampling' } },
    aura: { icon: '✨', name: 'Сияние «Кровавая вьюга» — только в этот Новый год', price: 300, limit: 1, ex: true, r: { cosm: 'aura:bloodny' } },
    bframe: { icon: '🖼️', name: 'Рамка аватара «Кровавая метель» — только в этот Новый год', price: 250, limit: 1, ex: true, r: { cosm: 'frame:bloodny' } },
    title: { icon: '🎖️', name: `Титул «${TITLE}» — только в этот Новый год`, price: 150, limit: 1, ex: true, r: { title: TITLE } },
    stk: { icon: '💬', name: 'Новогодние стикеры для чата: Крампус, Санта, Снеговик — только в этот Новый год', price: 120, limit: 1, ex: true, r: { stk: 1 } },
    kchest: { icon: '🎁', name: 'Сундук Крампуса (эликсиры ярости и вампира, зелья, пыль, свитки — одно случайное)', price: 60, day: 3, r: { kchest: 1 } },
    elxFury: { icon: '🔥', name: 'Эликсир ярости', price: 40, day: 2, r: { mats: { elxFury: 1 } } },
    elxVamp: { icon: '🧛', name: 'Эликсир вампира', price: 40, day: 2, r: { mats: { elxVamp: 1 } } },
    scrollL: { icon: '📜', name: 'Свёрток с чертежом', price: 300, limit: 1, r: { mats: { bpBox: 1 } } },
    toFl: { icon: '❄️', name: 'Обмен на 25 обычных снежинок', price: 20, day: 3, r: { fl: 25 } },
  };
  const owns = (pr, id) => { const r = BSHOP[id].r; const C = pr.cosm || {}, P = pr.comp || {};
    return r.pet ? (P.owned || []).includes(r.pet) : r.cosm ? (C.owned || []).includes(r.cosm) : r.title ? (pr.titles || []).includes(r.title) : r.stk ? NY_STICKERS.every((k) => (C.owned || []).includes('sticker:' + k)) : false; };
  const stickersOf = (pr) => NY_STICKERS.filter((k) => ((pr.cosm || {}).owned || []).includes('sticker:' + k));

  // ---------- Снежная битва: снежок в другого героя в городе (без урона) ----------
  function snowball(p, t) {
    if (!on() && !Events.active('snowball')) return { error: 'Снежки — только в праздник' };
    if (!t || t === p || t.zone !== p.zone) return { error: 'Цель далеко' };
    const z = world.byId.get(p.zone);
    if (!z || z.kind !== 'town') return { error: 'Снежки — только в городе' };
    const now = Date.now();
    if (now - (p.snowAt || 0) < 1500) return { error: 'Лепим новый снежок…' };
    if (Math.hypot(t.x - p.x, t.y - p.y) > 340) return { error: 'Слишком далеко — подойдите ближе' };
    p.snowAt = now;
    pushFx({ t: 'snowball', from: p.id, to: t.id, x: p.x, y: p.y, tx: t.x, ty: t.y });
    if (t.socket) t.socket.emit('chat', { sys: true, text: `❄️ ${getProfile(p.uid).name || 'Кто-то'} попал в вас снежком!` });
    // Очко в «Снежной битве»: одного и того же героя — не больше 5 раз в день
    if (Events.active('snowball')) {
      const pr = getProfile(p.uid), k = `${dayKey()}_${t.uid}`;
      pr.nySnow = pr.nySnow && pr.nySnow.d === dayKey() ? pr.nySnow : { d: dayKey(), by: {} };
      if ((pr.nySnow.by[k] || 0) < 5 && t.uid !== p.uid) { pr.nySnow.by[k] = (pr.nySnow.by[k] || 0) + 1; Events.track(p.uid, 'snowball', 1); }
    }
    return { ok: true };
  }
  // Есть ли у Санты что забрать (знак «!» над ним)
  function mark(uid) {
    if (!on()) return false;
    const pr = getProfile(uid), n = my(pr); if (!n) return false;
    const c = CHAIN[n.ch.s];
    return n.gift !== dayKey() || n.gifts > 0 || n.q.ids.some((id) => !n.q.got[id] && (n.q.prog[id] || 0) >= QUESTS[id].goal) || !!(c && n.ch.d !== dayKey() && (n.ch.p || 0) >= c.goal);
  }
  function adminView() {
    return { on: on(), key: st.key || 0, end: st.end || 0, thief: st.thief, kr: st.kr };
  }
  return { NY_STICKERS, stickersOf, on, pub, info, act, track, snowball, pvpKill, arenaWin, onKill, roomMob, miniSwap, krampusDue, krampusDown, mark, adminView, my, bump, DAY_CAP };
};
