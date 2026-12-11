// Ивенты: каталог, запуск из админки (сразу или по расписанию, на N дней), оповещение игроков, рейтинг и награды.
// Ни один ивент не идёт сам: всё включает владелец игры (админка → «Ивенты»). Описание для владельца — docs/EVENTS.md.
// Рейтинговые ивенты: очки копятся в st.run[id].scores; в конце — топ-10: самоцветы и предметы сразу,
// GRAM (если включён фонд) — сами через 3 ч после конца (админ может «Не платить» или выплатить сразу). Приз — аккаунтам старше суток, без бана; в клановом ивенте возраст не важен (10.12: кого принял клан — тот и получает).
// Особые: «Звёздный призыв» (рубежи по числу призывов), «Календарь адвента» (подарок каждый день),
// «Кровавый сад» (свой модуль server/blood.js — здесь только включение/выключение).
// «Охота за сокровищами» — сундуки в server/treasure.js. «Ночь нежити», «Турнир чемпионов», «Захват флага» — в каталоге, но требуют доработки.
module.exports = function createEvents({ store, getProfile, I, X, notifyUid, pushAll, cast, remind = () => {}, grantGram, alert, log, blood, clanOf }) {
  const GEMS10 = [500, 300, 200, 100, 100, 100, 100, 100, 100, 100];
  const GRAM51 = [15, 10, 5, 3, 3, 3, 3, 3, 3, 3];
  const GRAM50 = [15, 10, 5, ...Array(7).fill(3), ...Array(10).fill(2), ...Array(10).fill(1.5), ...Array(20).fill(0.7)]; // 100 GRAM на 50 мест
  const CAT = {
    hunt: { icon: '🐺', name: 'Охота недели', days: 7, kind: 'score', unit: 'очков', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], top3: { scrollL: 1 }, min: 10,
      short: 'Каждый день — новый монстр в другом данже. Чем больше убьёте, тем выше место',
      rules: (r) => { const c = huntNow(r), nx = huntNow(r, 1); return `Сегодня: ${c.targetName || 'монстр дня'}. 1 очко за каждого убитого. Цель меняется каждый день в 00:00 МСК${nx && nx.targetName && nx !== c ? ` · завтра: ${nx.targetName}` : ''}.`; } },
    royal: { icon: '👑', name: 'Королевская кровь', days: 7, kind: 'score', unit: 'урона', gems: GEMS10, gram: GRAM51, min: 1000,
      short: 'Наносите урон мировым боссам — рейтинг по сумме за неделю', rules: () => 'Считается весь урон по мировым боссам за время ивента.' },
    tower: { icon: '🗼', name: 'Штурм башни', days: 7, kind: 'max', unit: 'этаж', gems: GEMS10, gram: GRAM51, min: 5,
      short: 'Поднимитесь как можно выше в Бесконечной башне', rules: () => 'Считается лучший этаж за время ивента (3 попытки в день, как обычно).' },
    waves: { icon: '🌊', name: 'Волна за волной', days: 7, kind: 'max', unit: 'волна', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], top3: { scrollE: 2 }, min: 5,
      short: 'Лучшая волна в данже выживания', rules: () => 'Считается лучшая волна в выживании своего мира (сильнее мира больше чем на 3 уровня — не в счёт).' },
    undead: { icon: '💀', name: 'Ночь нежити', days: 2, kind: 'soon', short: 'Призрачные монстры по вечерам, особая добыча и лавка обмена', rules: () => '' },
    treasure: { icon: '🗝️', name: 'Охота за сокровищами', days: 7, kind: 'score', unit: 'очков', gems: GEMS10, gram: GRAM50, min: 3,
      short: 'Сундуки в данжах своего мира — открывает первый, кто найдёт',
      rules: () => 'С 5 уровня. В обычных данжах появляются сундуки с охраной. Каждый ищет в 6 данжах своего уровня: последний данж, до которого герой дорос, и 5 перед ним. Нажмите на сундук и постойте рядом 3 секунды. Обычный сундук — 1 очко, золотой — 5 очков и печать призыва героя. Автобой сундуки не открывает. Приз GRAM — 50 лучшим.' },
    forge: { icon: '⚒️', name: 'Мастер кузни', days: 7, kind: 'score', unit: 'очков', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], top3: { luckStone: 3 }, min: 10,
      short: 'Улучшайте и куйте вещи — очки за редкость результата',
      rules: () => 'Улучшение редкости, ковка из осколков, вещи комплекта, реликвии: редкая — 1, эпическая — 3, легендарная — 10, мифическая — 30.' },
    trade: { icon: '💰', name: 'Торговый сезон', days: 7, kind: 'score', unit: 'GRAM', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], min: 1, feeCut: 0.05,
      short: 'Комиссия Торгового дома −5% · рейтинг по продажам', rules: () => 'Пока идёт ивент, комиссия Торгового дома на 5% меньше. Рейтинг — сумма ваших продаж в GRAM. Приз — только самоцветы.' },
    summon: { icon: '🔮', name: 'Звёздный призыв', days: 3, kind: 'milestone', short: 'Подарки за 10, 30 и 50 призывов героев',
      steps: [[10, { itemSpins: 2 }, '2 печати снаряжения'], [30, { heroSpins: 1 }, 'печать призыва героя'], [50, { heroSpins: 2, elxHero: 1 }, '2 печати призыва и Эликсир героя']],
      rules: () => 'Считаются призывы героев за время ивента. Подарок приходит сразу, как набрали рубеж.' },
    clan: { icon: '🏰', name: 'Клановая лихорадка', days: 7, kind: 'clan', unit: 'очков клана', clanMult: 2, gemsEach: 200, gram: [50, 30, 20], // первые три клана: 50 / 30 / 20 GRAM (02.12), внутри клана — по вкладу
      short: 'Очки войны кланов ×2 · награды первым трём кланам', rules: (r) => `Очки войны кланов идут вдвое больше. Академия героев не участвует — создайте свой клан или вступите в клан. 1 место — 200 💎 каждому участнику${r && r.gram ? `; GRAM: 1 место — ${r.gram[0]}, 2 — ${r.gram[1]}, 3 — ${r.gram[2]}, внутри клана — по вкладу` : ''}.` },
    mentor: { icon: '🤝', name: 'Наставник недели', days: 7, kind: 'score', unit: 'очков', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], min: 20,
      short: 'Помогайте новичкам — очки за охоту с ними и за приглашённых друзей',
      rules: () => '1 очко за монстра, убитого рядом с союзником по группе, который младше вас на 10+ уровней (до 200 в день); 50 очков — приглашённый друг дошёл до 10 уровня.' },
    advent: { icon: '🎁', name: 'Календарь адвента', days: 31, kind: 'advent', short: 'Каждый день — подарок; пропустили — можно добрать за самоцветы',
      rules: () => 'Один подарок в день. Пропущенный день можно забрать за 50 💎.' },
    tournament: { icon: '⚔️', name: 'Турнир чемпионов', days: 2, kind: 'soon', short: 'Турнир арены 1×1 на выбывание', rules: () => '' },
    flag: { icon: '🚩', name: 'Захват флага', days: 1, kind: 'soon', short: 'Удержите флаг в опасном данже дольше всех', rules: () => '' },
    // Новый год (server/newyear.js): праздник целиком — Санта, снежинки, праздничные монстры, Крампус, воришка Санты
    newyear: { icon: '🎄', name: 'Новый год', days: 25, kind: 'ny', short: 'Санта в городах, снежинки ❄️, праздничные монстры и Крампус',
      rules: () => 'Санта стоит у Доски событий: подарок дня, задания, цепочка «Письмо Санте» и лавка за снежинки. Снежинки падают с монстров в данжах (до 150 в день). Крампус приходит в логово мирового босса в 20:00 МСК, за час до мировых боссов.' },
    krampus: { icon: '😈', name: 'Охота на Крампуса', days: 25, kind: 'score', unit: 'урона', gems: GEMS10, gram: GRAM51, min: 1000,
      rules: () => 'Очки — урон по Крампусу (он приходит в логово мирового босса в 20:00 МСК, за час до мировых боссов, пока идёт «Новый год»).' },
    nygifts: { icon: '🎁', name: 'Подарки под ёлку', days: 7, kind: 'clan', unit: 'снежинок', gemsEach: 200, gram: [50, 30, 20],
      short: 'Кланы несут снежинки к ёлке — первые три клана получают призы',
      rules: () => 'Снежинки, отданные клану у Санты («Под ёлку»), идут в счёт клана. Первому клану — 200 💎 каждому участнику; с фондом GRAM приз делится по вкладу.' },
    snowball: { icon: '⛄', name: 'Снежная битва', days: 2, kind: 'score', unit: 'попаданий', gems: [300, 200, 150, 80, 80, 80, 80, 80, 80, 80], min: 10,
      rules: () => 'В городе нажмите на другого героя → «❄️ Снежок». Очко — за попадание; одного и того же героя — не больше 5 раз в день. Без урона.' },
    nyblood: { icon: '🩸', name: 'Кровавая метель', days: 7, kind: 'score', unit: 'кровавых снежинок', gems: GEMS10, gram: GRAM51, min: 20,
      short: 'Кровавые снежинки за PvP — рейтинг недели',
      rules: () => 'Очки — кровавые снежинки, добытые в бою: убийства героев в опасном данже, победы на арене, полубоссы и боссы опасного данжа (без заданий). Пока идёт «Новый год».' },
    nynight: { icon: '🎆', name: 'Новогодняя ночь', days: 1, kind: 'boost', boost: 2, short: 'Опыт и добыча с монстров ×2',
      rules: () => 'Пока идёт ивент — опыт и шанс добычи с монстров ×2.' },
    blood: { icon: '🩸', name: 'Кровавый сад', days: 7, kind: 'blood', short: 'Убийства в опасных данжах · приз GRAM', rules: () => 'Свой недельный рейтинг (с понедельника): подробности — в окне ивента.' },
  };
  const ADVENT = [{ gems: 30 }, { mats: { potHp2: 3 } }, { gold: 3000 }, { mats: { dust: 3 } }, { gems: 50 }, { mats: { scrollE: 1 } }, { itemSpins: 1 },
    { gems: 30 }, { mats: { luckStone: 1 } }, { gold: 5000 }, { mats: { dust: 5 } }, { gems: 60 }, { mats: { elxXp2: 1 } }, { heroSpins: 1 }];
  const AUTO_PAY = 3 * 36e5; // GRAM ивента уходят сами через 3 ч после конца, если админ не нажал «Не платить» (10.12)
  const AGE = 864e5, ADVENT_BUY = 50;
  const st = store.readJSON('gevents.json', null) || {};
  st.run ??= {}; st.res ??= [];
  const save = () => { try { store.writeJSON('gevents.json', st); } catch (e) { console.error('events save', e.message); } };
  const now = () => Date.now();
  const active = (id) => { const r = st.run[id]; return r && r.start <= now() && now() < r.end ? r : null; };
  const nameOf = (uid) => { const pr = getProfile(uid); return pr.nick || pr.name || 'игрок'; };
  const fmtD = (t) => new Date(t + 3 * 36e5).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, '$2.$1');
  const rewardText = (r) => [r.gems && `${r.gems} 💎`, r.gold && `${r.gold} 💰`, r.heroSpins && `печать призыва ×${r.heroSpins}`, r.itemSpins && `печать снаряжения ×${r.itemSpins}`,
    ...Object.entries(r.mats || {}).map(([m, n]) => `${(I.MATS[m] || {}).name || m} ×${n}`)].filter(Boolean).join(', ');
  function give(uid, r) {
    const pr = getProfile(uid);
    if (r.gems) pr.gems = (pr.gems || 0) + r.gems;
    if (r.gold) pr.gold = (pr.gold || 0) + r.gold;
    if (r.heroSpins) pr.paidSpins = (pr.paidSpins || 0) + r.heroSpins;
    if (r.itemSpins) pr.itemSpins = (pr.itemSpins || 0) + r.itemSpins;
    for (const [m, n] of Object.entries(r.mats || {})) I.addMat(pr, m, n);
  }

  // ---------- Начало и конец ----------
  function begin(id) {
    const r = st.run[id], E = CAT[id];
    r.announced = true;
    if (id === 'blood' && blood) blood.setOn(true);
    const text = `${E.icon} Ивент «${E.name}» начался! ${E.short}. До ${fmtD(r.end)} МСК · меню → Ивенты`;
    try { cast(text); pushAll(text); } catch (e) { console.error('event announce', e); }
    log(`ивент «${E.name}» начался (до ${fmtD(r.end)})`);
    save();
  }
  function finish(id, pay = true) {
    const r = st.run[id], E = CAT[id];
    if (!r) return;
    delete st.run[id];
    if (id === 'blood' && blood) blood.setOn(false);
    if (!pay) { log(`ивент «${E.name}» остановлен без наград`); save(); return; }
    let list = [];
    const ok = (uid) => { const pr = getProfile(uid); return pr && !pr.banned && (id === 'clan' || (pr.created && now() - pr.created >= AGE)); }; // «Подарки под ёлку» — тоже от суток: снежинки фармятся вторыми аккаунтами
    if (E.kind === 'score' || E.kind === 'max') {
      for (const [uid, sc] of Object.entries(r.scores || {}).sort((a, b) => b[1] - a[1])) {
        if (list.length >= Math.max(10, r.gram ? r.gram.length : 0)) break;
        if (sc < (E.min || 1) || !ok(uid)) continue;
        const i = list.length, rew = { gems: E.gems[i] || 0, mats: i < 3 && E.top3 ? E.top3 : undefined };
        give(uid, rew);
        list.push({ place: i + 1, uid, name: nameOf(uid), score: Math.round(sc), gram: r.gram ? r.gram[i] || 0 : 0, reward: rewardText(rew) || '—' });
        notifyUid(uid, `${E.icon} «${E.name}»: ${i + 1} место${rewardText(rew) ? ' — ' + rewardText(rew) : ''}${r.gram && r.gram[i] ? `. Приз ${r.gram[i]} GRAM придёт до ${fmtD(now() + AUTO_PAY)} МСК` : ''}`);
      }
    } else if (E.kind === 'clan') {
      // Первые три клана (02.12): фонд места (r.gram[0..2] — 50 / 30 / 20 GRAM) делится между участниками клана по вкладу; 1-му месту ещё 200 💎 каждому
      const top = Object.entries(r.clans || {}).filter(([k, c]) => c.pts > 0 && k !== 'academy').sort((a, b) => b[1].pts - a[1].pts).slice(0, 3);
      top.forEach(([cid, c], k) => {
        const tot = Object.entries(c.by).filter(([u]) => ok(u)).reduce((a, [, x]) => a + x, 0) || 1; // делим между теми, кому положен приз
        const fund = r.gram ? r.gram[k] || 0 : 0, gems = k === 0 ? E.gemsEach : 0;
        for (const [uid, v] of Object.entries(c.by).sort((a, b) => b[1] - a[1])) {
          if (!ok(uid)) continue;
          if (gems) give(uid, { gems });
          const g = fund ? Math.floor((fund * v / tot) * 100) / 100 : 0;
          if (!g && !gems) continue;
          list.push({ place: k + 1, uid, name: nameOf(uid), score: v, gram: g, reward: gems ? `${gems} 💎` : '—', clan: c.name || cid });
          notifyUid(uid, `${E.icon} «${E.name}»: ваш клан — ${k + 1} место!${gems ? ` +${gems} 💎` : ''}${g ? `${gems ? ',' : ''} приз ${g} GRAM придёт до ${fmtD(now() + AUTO_PAY)} МСК` : ''}`);
        }
      });
    }
    const gramSum = Math.round(list.reduce((a, x) => a + (x.gram || 0), 0) * 100) / 100;
    st.res.unshift({ id, name: E.name, icon: E.icon, at: now(), list, gram: gramSum, paid: gramSum ? 0 : 1, auto: now() + AUTO_PAY }); // auto — время автовыплаты (у старых итогов его нет — только вручную)
    st.res.length = Math.min(st.res.length, 20);
    log(`ивент «${E.name}» закончился: призёров ${list.length}${gramSum ? `, ${gramSum} GRAM уйдут сами в ${fmtD(now() + AUTO_PAY)} МСК` : ''}`);
    if (gramSum && alert) alert(`${E.icon} Ивент «${E.name}» закончился: ${gramSum} GRAM уйдут призёрам сами в ${fmtD(now() + AUTO_PAY)} МСК. Если в таблице накрутка — админка → Ивенты → «Не платить»`);
    try { cast(`${E.icon} Ивент «${E.name}» завершён${list[0] ? `: победитель — ${list[0].clan || list[0].name}` : ''}`); } catch { /* оповещение — не главное */ }
    save();
  }
  setInterval(() => {
    try {
      for (const [id, r] of Object.entries(st.run)) {
        if (!r.announced && r.start <= now()) begin(id);
        if (id === 'hunt' && r.plan && r.announced && r.start <= now()) { const day = mskDay(now()); if (r.huntDay !== day) { const first = r.huntDay === undefined; r.huntDay = day; save(); if (!first) try { cast(`🐺 Охота недели: новая цель на сегодня — ${huntNow(r).targetName}`); } catch { /* оповещение — не главное */ } } }
        if (now() >= r.end) { finish(id, true); continue; }
        // Ивенты с призом GRAM (03.12): раз в день в 18:00 МСК — напоминание ботом (кто не в игре) и в игре. В день старта — нет, там своё объявление
        if (r.gram && r.announced && mskDay(now()) > mskDay(r.start) && (now() + 3 * 36e5) % 864e5 >= 18 * 36e5 && r.remDay !== mskDay(now())) {
          r.remDay = mskDay(now()); save();
          const E = CAT[id], fund = Math.round(r.gram.reduce((a, x) => a + x, 0) * 100) / 100, last = r.end - now() < 864e5;
          const text = last ? `${E.icon} «${E.name}» — последние часы! Итоги ${fmtD(r.end)} МСК, призовой фонд ${fund} GRAM: успейте подняться в рейтинге`
            : `${E.icon} «${E.name}» идёт до ${fmtD(r.end)} МСК. Призовой фонд ${fund} GRAM: успейте подняться в рейтинге`;
          try { remind(id, text); } catch (e) { console.error('event remind', e); }
        }
      }
      st.res.forEach((x, i) => { if (x.auto && x.gram > 0 && !x.paid && now() >= x.auto) { const r = payRes(i); log(`ивент «${x.name}»: автовыплата — ${r.text || r.error}`); } });
    } catch (e) { console.error('events tick', e); }
  }, 30e3);
  // Кровавый сад управляется ивентами: после перезапуска — в том же состоянии
  setTimeout(() => { try { if (blood) blood.setOn(!!active('blood')); } catch (e) { console.error('events blood', e); } }, 1000);

  // ---------- Очки ----------
  const add = (id, uid, v) => { const r = active(id); if (!r || !(v > 0)) return; (r.scores ??= {})[uid] = (r.scores[uid] || 0) + v; r.dirty = 1; };
  const max = (id, uid, v) => { const r = active(id); if (!r || !(v > 0)) return; r.scores ??= {}; if (v > (r.scores[uid] || 0)) { r.scores[uid] = v; r.dirty = 1; } };
  // Из трекера заданий и других мест игры: (uid, тип события, число, подробности)
  function track(uid, type, n = 1, info = {}) {
    if (!Object.keys(st.run).length) return;
    if (type === 'kill') { const r = active('hunt'); if (r && info.type === huntNow(r).target) add('hunt', uid, n); }
    else if (type === 'wbDamage') add('royal', uid, n);
    else if (type === 'krampus') add('krampus', uid, n);
    else if (type === 'snowball') add('snowball', uid, n);
    else if (type === 'nyBlood') add('nyblood', uid, n);
    else if (type === 'nyGift') {
      const r = active('nygifts'), c = clanOf(uid); if (!r || !c || c.system) return;
      const e = ((r.clans ??= {})[c.id || c.tag] ??= { name: c.name, pts: 0, by: {} }); e.pts += n; e.by[uid] = (e.by[uid] || 0) + n; r.dirty = 1;
    }
    else if (type === 'tower') max('tower', uid, n);
    else if (type === 'survival' && !info.strong) max('waves', uid, n);
    else if (type === 'forge') add('forge', uid, n);
    else if (type === 'sale') add('trade', uid, n);
    else if (type === 'mentor') { const r = active('mentor'); if (!r) return; const d = (r.day ??= {}), k = new Date(now() + 3 * 36e5).toISOString().slice(0, 10) + uid;
      const cap = info.ref ? Infinity : 200; const got = d[k] || 0; if (got >= cap) return; const v = Math.min(n, cap - got); if (!info.ref) d[k] = got + v; add('mentor', uid, v); }
    else if (type === 'summon') {
      const r = active('summon'); if (!r) return;
      const m = (r.cnt ??= {}); const was = m[uid] || 0; m[uid] = was + n;
      for (const [need, rew, txt] of CAT.summon.steps) if (was < need && m[uid] >= need) { give(uid, rew); notifyUid(uid, `🔮 «Звёздный призыв»: ${need} призывов — ${txt}!`); }
      r.dirty = 1;
    } else if (type === 'clanWar') {
      const r = active('clan'), c = clanOf(uid); if (!r || !c || c.system) return; // Академия героев (клан новичков) в «Клановой лихорадке» не участвует
      const e = ((r.clans ??= {})[c.id || c.tag] ??= { name: c.name, pts: 0, by: {} }); e.pts += n; e.by[uid] = (e.by[uid] || 0) + n;
      if (info.t) { const k = ((e.kind ??= {})[uid] ??= {}); k[info.t] = (k[info.t] || 0) + n; } // за что очки: dungeon / boss / world / arena — для проверки честности
      r.dirty = 1;
    }
  }
  setInterval(() => { if (Object.values(st.run).some((r) => r.dirty)) { for (const r of Object.values(st.run)) delete r.dirty; save(); } }, 20e3);
  const clanEv = (cid) => { const r = active('clan'); return r && r.clans ? r.clans[cid] || null : null; };
  const clanMult = () => (active('clan') ? CAT.clan.clanMult : 1);
  const feeCut = () => (active('trade') ? CAT.trade.feeCut : 0);
  const boostK = () => (active('nynight') ? CAT.nynight.boost : 1); // «Новогодняя ночь»: опыт и добыча ×2

  // ---------- Игроку ----------
  function list() {
    const out = [];
    for (const [id, r] of Object.entries(st.run)) {
      const E = CAT[id]; if (!E) continue;
      out.push({ id, icon: E.icon, name: E.name, short: E.short, start: r.start, end: r.end, live: r.start <= now() });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  function info(p, id) {
    const E = CAT[id], r = st.run[id];
    if (!E || !r) return { error: 'Ивент не идёт' };
    const out = { id, icon: E.icon, name: E.name, short: E.short, rules: E.rules(r), start: r.start, end: r.end, live: r.start <= now(), kind: E.kind, unit: E.unit };
    if (['score', 'max'].includes(E.kind)) { // награды — аккаунтам старше суток (защита от твинков); клановый — всем участникам клана (10.12)
      out.age = 'Награды получают аккаунты старше суток.';
      const pr = p && getProfile(p.uid), at = pr && pr.created ? pr.created + AGE : 0;
      if (at > now()) out.ageMy = at > r.end ? 'Ваш аккаунт моложе суток — в этом ивенте награды не будет, участвуйте в следующих' : `Ваш аккаунт пока моложе суток — награда станет доступна с ${fmtD(at)} МСК`;
    }
    if (E.kind === 'score' || E.kind === 'max') {
      const t = Object.entries(r.scores || {}).sort((a, b) => b[1] - a[1]);
      out.my = Math.round((r.scores || {})[p.uid] || 0); out.rank = t.findIndex(([u]) => u === p.uid) + 1 || null;
      out.top = t.slice(0, Math.max(10, (r.gram || []).length, E.gems.length)).map(([u, v]) => ({ name: nameOf(u), score: Math.round(v), me: u === p.uid || undefined })); // все призовые места — игрок видит своё
      out.prizes = E.gems.map((g, i) => `${r.gram && r.gram[i] ? `${r.gram[i]} GRAM + ` : ''}${g} 💎${i < 3 && E.top3 ? ' + ' + rewardText({ mats: E.top3 }) : ''}`);
      out.min = E.min;
      if (r.gram && r.gram.length > 10) { // длинная сетка (сундуки): места группами с одинаковым призом
        out.prizeRows = [];
        for (let i = 0; i < r.gram.length;) { let j = i; while (j + 1 < r.gram.length && r.gram[j + 1] === r.gram[i] && (E.gems[j + 1] || 0) === (E.gems[i] || 0) && j + 1 > 2) j++; out.prizeRows.push({ p: i === j ? String(i + 1) : `${i + 1}–${j + 1}`, t: `${r.gram[i]} GRAM${E.gems[i] ? ` + ${E.gems[i]} 💎` : ''}` }); i = j + 1; }
      }
    } else if (E.kind === 'milestone') {
      out.my = ((r.cnt || {})[p.uid]) || 0; out.steps = E.steps.map(([need, , txt]) => ({ need, txt, done: out.my >= need }));
    } else if (E.kind === 'clan') {
      out.top = Object.entries(r.clans || {}).filter(([k]) => k !== 'academy').sort((a, b) => b[1].pts - a[1].pts).slice(0, 10).map(([k, c]) => ({ name: c.name, score: c.pts, cid: k }));
      const c = clanOf(p.uid); out.my = c && !c.system && r.clans && r.clans[c.id || c.tag] ? r.clans[c.id || c.tag].by[p.uid] || 0 : 0;
    } else if (E.kind === 'advent') {
      const a = ((r.adv || {})[p.uid]) || { c: 0, last: '' }, day = Math.floor((now() - r.start) / 864e5) + 1;
      out.claimed = a.c; out.day = Math.min(day, E.days); out.today = a.last === new Date(now() + 3 * 36e5).toISOString().slice(0, 10);
      out.gifts = Array.from({ length: E.days }, (_, i) => rewardText(ADVENT[i % ADVENT.length])); out.buy = ADVENT_BUY;
    }
    return out;
  }
  // Сундук «Охоты за сокровищами» открыт (server/treasure.js): награда сразу и очки в рейтинг. Золото — по миру сундука
  function treasureFound(uid, golden, tier) {
    const g = [400, 1200, 3000][tier - 1] || 400, roll = Math.random();
    const rew = golden ? { gold: g * 3, heroSpins: 1, mats: { dust: 2 } }
      : roll < 0.15 ? { gold: g, gems: 10 } : roll < 0.45 ? { gold: g, mats: { dust: 1 } } : { gold: g, mats: { potHp2: 2 } };
    give(uid, rew); add('treasure', uid, golden ? 5 : 1); save();
    return `${rewardText(rew)} · +${golden ? 5 : 1} очк.`;
  }
  function claimAdvent(p) {
    const r = active('advent'); if (!r) return { error: 'Календарь сейчас закрыт' };
    const pr = getProfile(p.uid), a = ((r.adv ??= {})[p.uid] ??= { c: 0, last: '' }), today = new Date(now() + 3 * 36e5).toISOString().slice(0, 10);
    const avail = Math.min(CAT.advent.days, Math.floor((now() - r.start) / 864e5) + 1);
    if (a.c >= avail) return { error: 'Все подарки на сегодня собраны — завтра новый' };
    const paid = a.last === today;
    if (paid && (pr.gems || 0) < ADVENT_BUY) return { error: `Пропущенный день — за ${ADVENT_BUY} 💎` };
    if (paid) pr.gems -= ADVENT_BUY;
    const rew = ADVENT[a.c % ADVENT.length];
    give(p.uid, rew); a.c++; a.last = today; save();
    return { toast: `🎁 День ${a.c}: ${rewardText(rew)}${paid ? ` (−${ADVENT_BUY} 💎)` : ''}` };
  }

  // ---------- Админка ----------
  function adminView() {
    return {
      catalog: Object.entries(CAT).map(([id, E]) => {
        const r = st.run[id];
        // Клановый ивент: участники и топ — по кланам (r.clans), а не по r.scores (там пусто — счётчик показывал 0)
        let clPl = 0, clTop = []; if (r && E.kind === 'clan') { const cl = Object.entries(r.clans || {}).filter(([k]) => k !== 'academy').map(([, c]) => c); clPl = new Set(cl.flatMap((c) => Object.keys(c.by || {}))).size; clTop = cl.sort((a, b) => b.pts - a.pts).slice(0, 10).map((c) => ({ uid: '', name: `🏰 ${c.name}`, score: Math.round(c.pts) })); }
        const t = r && E.kind === 'clan' ? clTop : r && r.scores ? Object.entries(r.scores).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([u, v]) => ({ uid: u, name: nameOf(u), score: Math.round(v) })) : [];
        return { id, icon: E.icon, name: E.name, short: E.short, days: E.days, soon: E.kind === 'soon', gramDefault: !!E.gram, gramFund: E.gram ? Math.round(E.gram.reduce((a, x) => a + x, 0) * 100) / 100 : 0,
          run: r ? { start: r.start, end: r.end, live: r.start <= now(), gram: r.gram ? Math.round(r.gram.reduce((a, x) => a + x, 0) * 100) / 100 : 0, target: (id === 'hunt' ? huntNow(r).targetName : r.targetName) || null, players: E.kind === 'clan' ? clPl : Object.keys(r.scores || r.cnt || r.adv || {}).length, top: t } : null };
      }),
      results: st.res.map((x, i) => ({ ...x, idx: i })),
    };
  }
  function start(id, d = {}) {
    const E = CAT[id];
    if (!E) return { error: 'Нет такого ивента' };
    if (E.kind === 'soon') return { error: `«${E.name}» ещё в разработке — запуск появится позже` };
    if (st.run[id]) return { error: `«${E.name}» уже идёт или запланирован` };
    const at = d.startAt ? Number(d.startAt) : now();
    if (!(at > 0) || at < now() - 60e3) return { error: 'Неверное время начала' };
    const days = Math.max(1, Math.min(31, Math.round(Number(d.days) || E.days)));
    const r = { start: at, end: at + days * 864e5, scores: {} };
    if (E.gram && d.gram) r.gram = E.gram.slice();
    if (id === 'hunt') {
      const tier = [1, 2, 3].includes(+d.tier) ? +d.tier : 1;
      r.plan = huntPlan(tier, days); r.target = r.plan[0].target; r.targetName = r.plan[0].targetName;
    }
    st.run[id] = r; save();
    if (at <= now()) begin(id);
    log(`ивент «${E.name}» ${at <= now() ? 'запущен' : `запланирован на ${fmtD(at)}`} на ${days} дн.${r.gram ? ' с фондом GRAM' : ''}`);
    return { text: `${E.icon} Ивент «${E.name}» ${at <= now() ? 'запущен' : `начнётся ${fmtD(at)} МСК`} · ${days} дн.${r.target ? ` · цель: ${r.targetName}` : ''}` };
  }
  // Охота недели (02.12): цель меняется каждый день в 00:00 МСК — каждый день другой данж мира и монстр, который водится именно там
  function huntPlan(tier, days) {
    const dgs = (X.DUNGEONS[`town${tier}`] || []).slice().sort(() => Math.random() - 0.5);
    const cnt = {}; for (const dg of dgs) for (const m of new Set(dg.pool)) cnt[m] = (cnt[m] || 0) + 1;
    const plan = [], used = new Set();
    for (let i = 0; i < days; i++) {
      const dg = dgs[i % dgs.length];
      const own = dg.pool.filter((m) => cnt[m] === 1 && !used.has(m)), any = dg.pool.filter((m) => !used.has(m));
      const list = own.length ? own : any.length ? any : dg.pool, m = list[Math.floor(Math.random() * list.length)];
      plan.push({ target: m, targetName: `${(X.MOBS[m] || {}).name || m} · ${dg.name} (мир ${['I', 'II', 'III'][tier - 1]})` }); used.add(m);
    }
    return plan;
  }
  const mskDay = (t) => Math.floor((t + 3 * 36e5) / 864e5);
  function huntNow(r, ahead = 0) {
    if (!r || !r.plan || !r.plan.length) return r || {}; // старый запуск — одна цель на всё время
    const i = Math.max(0, mskDay(now()) - mskDay(r.start)) + ahead;
    return i < r.plan.length ? r.plan[i] : ahead ? null : r.plan[r.plan.length - 1];
  }
  function stop(id, pay) { if (!st.run[id]) return { error: 'Ивент не идёт' }; const E = CAT[id]; finish(id, !!pay); return { text: `Ивент «${E.name}» ${pay ? 'завершён, награды выданы' : 'отменён без наград'}` }; }
  function payRes(idx) {
    const x = st.res[idx];
    if (!x) return { error: 'Нет итогов' };
    if (x.paid) return { error: x.paid > 0 ? 'Уже выплачено' : 'Выплата отменена' };
    x.paid = now(); save(); // сначала отметка — повторное нажатие не заплатит дважды
    for (const w of x.list) if (w.gram > 0) { grantGram(w.uid, w.gram, `Ивент «${x.name}»: ${w.place} место`); notifyUid(w.uid, `${x.icon} «${x.name}»: приз ${w.gram} GRAM зачислен — к выводу через 3 дня`); }
    log(`ивент «${x.name}»: выплачено ${x.gram} GRAM`);
    return { text: `Выплачено ${x.gram} GRAM` };
  }
  function noPay(idx) { const x = st.res[idx]; if (!x || x.paid) return { error: 'Нечего отменять' }; x.paid = -now(); save(); log(`ивент «${x.name}»: выплата GRAM отменена`); return { text: 'Выплата GRAM отменена' }; }
  function wipe() { for (const r of Object.values(st.run)) { r.scores = {}; delete r.cnt; delete r.adv; delete r.clans; delete r.day; } save(); }

  return { CAT, track, list, info, clanEv, claimAdvent, treasureFound, adminView, start, stop, payRes, noPay, wipe, clanMult, feeCut, boostK, active };
};
