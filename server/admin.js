// Админ-панель: HTTP API для управления игрой и тестов (страница public/admin.html).
// Вход: пароль ADMIN_PASSWORD (заголовок x-admin-key) или Telegram-аккаунт из ADMIN_TG_IDS (заголовок x-tg-init).
// Если ADMIN_PASSWORD не задан, пароль генерируется и сохраняется в папке данных (admin_password.txt).
const crypto = require('crypto');
const express = require('express');

module.exports = function createAdmin(ctx) {
  const { C, I, MOBX, store, verifyInitData } = ctx;
  // Название вещи для админки; где лежит: на герое, в сумке, на складе, в Торговом доме
  const itName = (it) => { try { const w = I.itemView(it); return `${w.name} (${w.rarName || it.rar})`; } catch { return it.tpl || it.id; } };
  const itemList = (pr) => { const eq = new Set(Object.values(pr.equip || {}));
    const LOC = { wh: 'склад', lot: 'Торговый дом', clan: 'клан' };
    return (pr.items || []).map((it) => ({ id: it.id, name: itName(it), rar: it.rar, where: eq.has(it.id) ? 'надето' : LOC[it.loc] || 'сумка' })); };
  const TG_IDS = String(process.env.ADMIN_TG_IDS || '').split(/[\s,]+/).filter(Boolean);

  // ---------- Пароль ----------
  let password = process.env.ADMIN_PASSWORD || '';
  if (!password) {
    password = (store.readText('admin_password.txt') || '').trim();
    if (!password) {
      password = crypto.randomBytes(9).toString('base64url');
      store.writeText('admin_password.txt', password + '\n');
    }
    console.log(`Админ-панель: /admin.html · пароль ${password} (задайте свой в ADMIN_PASSWORD)`);
  }

  // ---------- Настройки игры, меняются на лету ----------
  // openAt — время открытия игры (0 — открыта); onlineMin — с какого онлайна показывать общее число игроков;
  // brk — запланированный технический перерыв { at, min } (0 — нет)
  const DEFAULTS = { xpMult: 1, goldMult: 1, dropMult: 1, freeSpins: false, maintenance: false, maxOnline: 160, perfMode: false, motd: '', openAt: 0, onlineMin: 20, brk: null, channel: '', chat: '', bugChat: '', spBug: 50, partners: [], spChannel: 150, spChat: 50, special: [], zbt: true, bal2: true, partnerApi: [], xpHi: 2.5 };
  const settings = { ...DEFAULTS };
  Object.assign(settings, store.readJSON('admin.json', {}));
  // Награды особых заданий подняты (канал 50 → 150, чат 30 → 50): сохранённые старые значения по умолчанию — заменить один раз
  const saveSettings = () => store.writeJSON('admin.json', settings);
  // Открытие 23.11: в админке время вводилось по часам браузера (Самара, МСК+1) — 21:00 записалось как 20:00 МСК.
  // Один раз переносим на 21:00 МСК, если ещё не наступило
  if (settings.openAt === Date.UTC(2026, 10, 23, 17, 0) && Date.now() < Date.UTC(2026, 10, 23, 18, 0)) { settings.openAt = Date.UTC(2026, 10, 23, 18, 0); saveSettings(); console.log('[admin] открытие перенесено на 21:00 МСК'); }
  // Релиз (конец ЗБТ): 2 декабря 14:00 МСК — по умолчанию проводится сам в это время (releaseAuto); меняется в админке → Сервер
  if (settings.releaseAt === undefined) { settings.releaseAt = Date.UTC(2026, 11, 2, 11, 0); settings.releaseAuto = true; saveSettings(); }
  if (!settings.spMig1) { if (settings.spChannel === 50) settings.spChannel = 150; if (settings.spChat === 30) settings.spChat = 50; settings.spMig1 = true; saveSettings(); }

  // ---------- Журнал ----------
  const journal = [], errors = [];
  function log(kind, text) {
    const e = { t: Date.now(), kind, text: String(text).slice(0, 1500) };
    if (kind === 'error') {
      // Одинаковые ошибки подряд не плодим: считаем повторы
      const last = errors[errors.length - 1];
      if (last && last.text === e.text) { last.n = (last.n || 1) + 1; last.t = e.t; return; }
      errors.push(e); if (errors.length > 200) errors.shift();
      if (!/^admin-alert/.test(e.text)) { alertQ.push(e.text); if (alertQ.length > 20) alertQ.shift(); alertTotal++; }
      return;
    }
    journal.push(e);
    if (journal.length > 500) journal.shift();
  }

  // ---------- Новые ошибки сервера — администраторам в Telegram ----------
  // Не чаще раза в 10 минут, одним сообщением (до 5 разных ошибок, у каждой — начало текста). Повторы одной и той же ошибки не шлём.
  // Выключить: переменная ERROR_ALERTS=false. Отправку подключает index.js (setAlert) после запуска бота.
  const alertQ = [], ALERT_EVERY = 10 * 60e3;
  let wipeFn = null, zbtTestFn = null;
  let alertFn = null, alertLast = 0, alertTotal = 0;
  const alertSeen = new Map(); // текст (без чисел) → когда последний раз отправляли: одну и ту же ошибку — не чаще раза в 6 ч
  setInterval(() => {
    if (!alertFn || !alertQ.length || Date.now() - alertLast < ALERT_EVERY || process.env.ERROR_ALERTS === 'false') return;
    const now = Date.now(), fresh = [];
    for (const t of alertQ.splice(0)) {
      const k = t.replace(/\d+/g, '#').slice(0, 200);
      if (now - (alertSeen.get(k) || 0) < 6 * 3600e3 || fresh.some((x) => x.k === k)) continue;
      alertSeen.set(k, now); fresh.push({ k, t });
    }
    const total = alertTotal; alertTotal = 0;
    if (!fresh.length) return;
    alertLast = now;
    const body = fresh.slice(0, 5).map((x, i) => `${i + 1}) ${x.t.slice(0, 500)}`).join('\n\n');
    alertFn(`⚠️ Ошибки сервера (${total} за последнее время, новых видов: ${fresh.length})\n\n${body}${fresh.length > 5 ? `\n\n…и ещё ${fresh.length - 5}` : ''}\n\nПодробно: админка → Журнал → Ошибки сервера`);
  }, 30e3).unref();

  // ---------- Проверка доступа ----------
  const fails = new Map(); // ip → { n, until }
  const same = (a, b) => {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };
  function who(req) {
    const key = req.get('x-admin-key');
    if (key && same(key, password)) return 'пароль';
    const init = req.get('x-tg-init');
    if (init && TG_IDS.length) {
      const u = verifyInitData(init, process.env.BOT_TOKEN || '');
      if (u && TG_IDS.includes(String(u.id))) return '@' + (u.username || u.id);
    }
    return null;
  }

  // ---------- Помощники ----------
  const online = (uid) => [...ctx.players.values()].filter((p) => p.uid === uid);
  const num = (v, lo, hi, def = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
  };
  const zoneName = (id) => {
    const z = ctx.world.byId.get(id);
    if (!z) return id;
    const town = z.town && z.town !== z.id ? ctx.world.byId.get(z.town) : null;
    return town ? `${z.name || z.id} (${town.name})` : z.name || z.id;
  };
  function sessionView(p) {
    return {
      id: p.id, hero: p.heroId, heroName: p.hero.name, level: p.char.level, zone: p.zone, zoneName: zoneName(p.zone),
      hp: Math.ceil(p.hp), maxHp: p.maxHp, dmg: p.dmg, x: Math.round(p.x), y: Math.round(p.y), dead: !!p.dead, god: !!p.god, oneShot: !!p.oneShot, afBot: !!p.afBot, offline: !!p.offline, pvp: p.pvpProxy || undefined, dbg: p.dbg || undefined, res: Math.round(p.res || 0), resMax: p.resMax,
    };
  }
  function kick(uid, text) {
    for (const p of online(uid)) {
      p.socket.emit('error_msg', text);
      p.socket.disconnect(true);
    }
  }
  function playerView(uid) {
    const pr = ctx.getProfile(uid);
    const heroes = Object.entries(C.HEROES).map(([id, h]) => {
      const ch = pr.chars[id] || {};
      return {
        id, name: h.name, title: h.title, rarity: h.rarity, owned: pr.heroes.includes(id),
        level: ch.level || 0, xp: Math.floor(ch.xp || 0), xpNext: ctx.xpForLevel(ch.level || 1), kills: ch.kills || 0, dupes: pr.heroDupes[id] || 0,
        skills: h.skills.map((k) => ({ icon: k.icon, name: k.name })), passive: h.passive ? `${h.passive.icon} ${h.passive.name}` : null,
        unlocked: ctx.unlockedSkills(pr, id), byProgress: ctx.unlockedSkills(pr, id, true), granted: (pr.skillGrant || {})[id] || 0,
      };
    });
    const byRar = {};
    for (const it of pr.items) byRar[it.rar] = (byRar[it.rar] || 0) + 1;
    const pass = ctx.meta.passOf(pr);
    return {
      // 2.01: последние призывы героев (жалобы «выпал, а под замком»): когда, баннер, герой, редкость, есть ли сейчас
      wishHist: ((pr.wish && pr.wish.hist) || []).slice(0, 40).map((x) => ({ t: x.t, b: x.b, h: x.h, name: (C.HEROES[x.h] || {}).name || x.h, r: x.r, own: pr.heroes.includes(x.h) })),
      // Приглашённые этим игроком: кто они и играют ли (проверка накрутки рефералов)
      refs: (() => {
        const P = ctx.profiles, list = (pr.refs || []).map((u) => {
          const o = P[u]; if (!o) return { uid: u, gone: true };
          const lvl = Math.max(0, ...Object.values(o.chars || {}).map((c) => c.level || 0)), t = o.tgInfo || {};
          return { uid: u, name: o.name || [t.first, t.last].filter(Boolean).join(' ') || null, user: t.user || null, plat: t.plat || '', prem: !!t.prem,
            lvl, played: !!o.lastSeen, at: o.refAt || 0, heroes: (o.heroes || []).length, newId: Number(u.slice(2)) > 8e9 };
        });
        return { n: list.length, played: list.filter((x) => x.played).length, l10: list.filter((x) => x.lvl >= 10).length, newIds: list.filter((x) => x.newId).length,
          gems: pr.refEarned || 0, gram: pr.refGram || 0, by: pr.refBy || null, list: list.slice(-100).reverse() };
      })(),
      uid, name: pr.name || null, tgInfo: pr.tgInfo || null, lastSeen: pr.lastSeen || 0, gold: pr.gold, gems: pr.gems || 0, gram: ctx.trade ? ctx.trade.bal(pr) : null, tOrder: pr.tOrder && pr.tOrder.until > Date.now() ? pr.tOrder : null, paidSpins: pr.paidSpins, itemSpins: pr.itemSpins || 0, passDeal: pr.passDeal || null,
      freeSpinUsed: !!pr.freeSpinUsed, heroes, items: pr.items.length, itemsByRar: byRar, itemList: itemList(pr), subUntil: pr.subUntil || 0, mastery: pr.mastery || null,
      pass: { tier: ctx.meta.passTier(pr), xp: pass.xp, level: Math.floor(pass.xp / ctx.meta.SHOP.pass.xpPerLevel) },
      arena: pr.arena ? pr.arena.rating : 1000, banned: pr.banned || null, test: pr.test || {},
      sessions: online(uid).map(sessionView),
      payments: (pr.payments || []).slice(-15).reverse(),
      zbt: ctx.zbtOf ? ctx.zbtOf(pr) : null,
      // Чертежи и ресурсы данжей: в сумке, в непрочитанной почте, на Торговом доме — проверить жалобы «пропали»
      mats: (() => {
        const nm = (k) => (I.MATS[k] ? `${I.MATS[k].icon || ''} ${I.MATS[k].name}${I.MATS[k].tier ? ` (мир ${I.MATS[k].tier})` : ''}` : `? ${k}`);
        const want = (k) => I.MATS[k] && ['bp', 'res', 'blueprint'].includes(I.MATS[k].kind);
        const bag = Object.entries(pr.mats || {}).filter(([k, n]) => n > 0 && want(k)).map(([k, n]) => `${nm(k)} ×${n}`);
        const mail = (pr.mail || []).filter((m) => m.mats && !m.got).flatMap((m) => Object.entries(m.mats).filter(([k, n]) => n > 0 && want(k)).map(([k, n]) => `${nm(k)} ×${n} — письмо «${m.title || ''}»`));
        const lots = ctx.trade && ctx.trade.matLots ? ctx.trade.matLots(uid).filter((l) => want(l.mat)).map((l) => `${nm(l.mat)} ×${l.n}`) : [];
        return { bag, mail, lots };
      })(),
      reborn: pr.reborn || [], comps: Object.entries(I.COMPANIONS).filter(([, c]) => c.art).map(([id, c]) => ({ id, name: c.name, own: !!(pr.comp && (pr.comp.owned || []).includes(id)) })),
    };
  }

  // Действия над игроком
  function editPlayer(uid, d) {
    if (!ctx.profiles[uid]) return { error: 'Игрок не найден' };
    const pr = ctx.getProfile(uid);
    const hero = d.hero && C.HEROES[d.hero] ? d.hero : null;
    const live = online(uid);
    const refresh = () => ctx.refreshUid(uid);
    switch (d.action) {
      case 'gold': pr.gold = Math.max(0, Math.round(d.set ? num(d.value, 0, 1e12) : pr.gold + num(d.value, -1e12, 1e12))); return { text: `Золото: ${pr.gold}` };
      case 'gems': pr.gems = Math.max(0, Math.round(d.set ? num(d.value, 0, 1e9) : (pr.gems || 0) + num(d.value, -1e9, 1e9))); refresh(); return { text: `Самоцветы: ${pr.gems}` };
      case 'spins': pr.paidSpins = Math.round(num(d.value, 0, 1e6)); return { text: `Крутки героев: ${pr.paidSpins}` };
      case 'itemSpins': pr.itemSpins = Math.round(num(d.value, 0, 1e6)); return { text: `Крутки предметов: ${pr.itemSpins}` };
      case 'freeSpin': pr.freeSpinUsed = false; return { text: 'Бесплатная крутка возвращена' };
      case 'giveHero': {
        if (!hero) return { error: 'Нет такого героя' };
        if (!pr.heroes.includes(hero)) pr.heroes.push(hero);
        ctx.getChar(uid, hero);
        return { text: `Выдан герой ${C.HEROES[hero].name}` };
      }
      case 'removeHero': {
        if (!hero) return { error: 'Нет такого героя' };
        if (live.some((p) => p.heroId === hero)) return { error: 'Игрок сейчас играет этим героем' };
        pr.heroes = pr.heroes.filter((h) => h !== hero);
        return { text: `Герой ${C.HEROES[hero].name} забран` };
      }
      case 'allHeroes':
        for (const id of Object.keys(C.HEROES)) { if (!pr.heroes.includes(id)) pr.heroes.push(id); ctx.getChar(uid, id); }
        return { text: 'Выданы все герои' };
      case 'level': {
        const ids = hero ? [hero] : pr.heroes;
        const lvl = Math.round(num(d.value, 1, MOBX.MAX_LEVEL, 1));
        for (const id of ids) { const ch = ctx.getChar(uid, id); ch.level = lvl; ch.xp = 0; }
        refresh();
        return { text: `Уровень ${lvl}: ${hero ? C.HEROES[hero].name : 'все герои'}` };
      }
      case 'dupes': {
        const ids = hero ? [hero] : pr.heroes;
        const n = Math.round(num(d.value, 0, C.GACHA.heroDupeMax));
        for (const id of ids) pr.heroDupes[id] = n;
        refresh();
        return { text: `Дубликаты ${n}: ${hero ? C.HEROES[hero].name : 'все герои'}` };
      }
      case 'level+': {
        if (!hero) return { error: 'Нет такого героя' };
        const ch = ctx.getChar(uid, hero);
        ch.level = Math.round(num(ch.level + num(d.value, -100, 100), 1, MOBX.MAX_LEVEL, 1)); ch.xp = 0;
        refresh();
        return { text: `${C.HEROES[hero].name}: ${ch.level} уровень` };
      }
      case 'heroXp': {
        if (!hero) return { error: 'Нет такого героя' };
        const ch = ctx.getChar(uid, hero);
        ch.xp = Math.round(num(d.value, 0, ctx.xpForLevel(ch.level) - 1));
        refresh();
        return { text: `${C.HEROES[hero].name}: опыт ${ch.xp} / ${ctx.xpForLevel(ch.level)}` };
      }
      // Умения открываются по порядку: value — сколько первых умений открыть принудительно (0 — только по прогрессу)
      case 'skills': {
        const ids = hero ? [hero] : pr.heroes;
        pr.skillGrant ??= {};
        for (const id of ids) {
          const n = Math.round(num(d.value, 0, C.HEROES[id].skills.length));
          if (n > 0) pr.skillGrant[id] = n; else delete pr.skillGrant[id];
        }
        refresh();
        for (const p of live) if (ids.includes(p.heroId)) p.socket.emit('chat', { sys: true, text: `⚙️ Администратор изменил умения: открыто ${p.unlocked} из ${p.hero.skills.length}` });
        const n = Math.round(num(d.value, 0, 3));
        return { text: hero ? `${C.HEROES[hero].name}: ${n ? 'выдано умений — ' + n : 'умения только по прогрессу'}` : n ? 'Все умения выданы всем героям' : 'Выданные умения сброшены' };
      }
      case 'giveItem': {
        const cat = I.CATEGORIES[d.cat] ? d.cat : null;
        const rar = I.ITEM_RARITIES[d.rar] ? d.rar : 'epic';
        const tier = Math.round(num(d.tier, 1, 4, 1));
        const n = Math.round(num(d.count, 1, 50, 1));
        let got = 0;
        for (let i = 0; i < n; i++) {
          const item = I.CLASSES[d.set] || I.SET_GROUPS[d.set] ? I.createSetItem(d.set, tier, rar, cat && I.SLOTS[cat] ? cat : null) : cat ? I.createItem(cat, rar, tier, I.TEMPLATES[cat] && I.TEMPLATES[cat][d.tpl] ? d.tpl : undefined) : I.rollItem(tier, { [rar]: 1 });
          const res = ctx.meta.grant(pr, item);
          if (res && res.error) break;
          got++;
        }
        refresh();
        return { text: `Выдано предметов: ${got}${got < n ? ' (сумка заполнена)' : ''}` };
      }
      case 'giveMat': {
        if (!I.MATS[d.mat]) return { error: 'Нет такого ресурса' };
        const n = Math.round(num(d.count, 1, 9999, 1));
        I.addMat(pr, d.mat, n);
        return { text: `Выдано: ${I.MATS[d.mat].name} ×${n}` };
      }
      case 'fullSet': {
        const g = I.SET_GROUPS[d.set] ? d.set : I.CLASSES[d.set] ? I.groupOf(d.set) : null;
        if (!g) return { error: 'Выберите комплект' };
        const tier = Math.round(num(d.tier, 1, 4, 1)), rar = I.ITEM_RARITIES[d.rar] ? d.rar : 'epic';
        for (const slot of I.grpSlots(tier)) ctx.meta.grant(pr, I.createSetItem(g, tier, rar, slot));
        refresh();
        return { text: `Выдан полный комплект: ${I.SET_GROUPS[g].name} · ${I.SET_GROUPS[g].names[tier - 1] || ''} (мир ${tier})` };
      }
      case 'delItem': { // удалить одну вещь из сумки, склада или с героя
        const id = String(d.value || ''), it = pr.items.find((i) => i.id === id);
        if (!it) return { error: 'Вещи уже нет' };
        for (const [k, v] of Object.entries(pr.equip || {})) if (v === id) delete pr.equip[k];
        pr.items = pr.items.filter((i) => i !== it); refresh();
        return { text: `Удалено: ${itName(it)}` };
      }
      case 'clearItems': pr.items = []; pr.equip = {}; refresh(); return { text: 'Предметы и экипировка удалены' };
      case 'sub': {
        const days = num(d.value, 0, 3650);
        pr.subUntil = days > 0 ? Date.now() + days * 86400000 : 0;
        refresh();
        return { text: days > 0 ? `Подписка на ${days} дн.` : 'Подписка снята' };
      }
      case 'passPremium': ctx.meta.passOf(pr).tier = d.value ? 1 : 0; return { text: d.value ? 'Бронзовый орден выдан' : 'Орден снят' };
      case 'passDeal': { // личная цена ордена: tier 1–6, stars ≥ 1; stars 0 — снять
        const t = Math.round(num(d.tier, 1, ctx.meta.SHOP.passTiers.length, 0)), st = Math.round(num(d.stars, 0, 100000, 0));
        if (!st) { delete pr.passDeal; return { text: 'Личная цена ордена снята' }; }
        if (!t) return { error: 'Выберите орден' };
        if (ctx.meta.passTier(pr) >= t) return { error: 'Этот орден у игрока уже есть' };
        pr.passDeal = { tier: t, stars: st, at: Date.now() };
        return { text: `Личная цена: ${ctx.meta.SHOP.passTiers[t - 1].name} — ${st} ⭐ (разово)` };
      }
      case 'passTier': {
        const t = Math.round(num(d.value, 0, ctx.meta.SHOP.passTiers.length));
        ctx.meta.passOf(pr).tier = t;
        for (const pl of online(d.uid)) pl.socket.emit('passTier', t);
        return { text: t ? `Выдан: ${ctx.meta.SHOP.passTiers[t - 1].name}` : 'Платный орден снят (остался бесплатный)' };
      }
      case 'passReset': { // прогресс ордена сезона с нуля (уровень и полученные награды), сам орден остаётся
        const ps = ctx.meta.passOf(pr); ps.xp = 0; ps.free = []; ps.prem = [];
        refresh();
        return { text: 'Прогресс ордена обнулён: уровень 0, награды можно получать заново. Орден остался' };
      }
      case 'survRun': { // 22.12: вернуть попытку выживания (потерял при сбое); счётчик дня — server/dungeon.js (survRuns, 3 в день)
        if (!(pr.survRuns > 0)) return { text: 'Сегодня попытки выживания не потрачены — возвращать нечего' };
        pr.survRuns -= 1;
        return { text: `Попытка выживания возвращена: потрачено сегодня ${pr.survRuns}` };
      }
      case 'passXp': ctx.meta.addPassXp(pr, Math.round(num(d.value, 0, 1e6)), true); return { text: 'Опыт пропуска добавлен' };
      case 'ban': {
        pr.banned = { reason: String(d.reason || 'Нарушение правил').slice(0, 200), at: Date.now() };
        kick(uid, `Вы заблокированы: ${pr.banned.reason}`);
        return { text: 'Игрок заблокирован' };
      }
      case 'unban': delete pr.banned; return { text: 'Блокировка снята' };
      case 'kick': kick(uid, String(d.reason || 'Вас отключил администратор')); return { text: `Отключено сессий: ${live.length}` };
      // Снять приглашения: друзья отвязываются (новые награды пригласившему не придут), бонус новичка забирается, если не потрачен
      case 'refRevoke': {
        let n = 0, back = 0;
        for (const u of pr.refs || []) {
          const o = ctx.profiles[u]; if (!o || o.refBy !== uid) continue;
          delete o.refBy; delete o.refAt; n++;
          const g = Math.min(o.gems || 0, 100); o.gems = (o.gems || 0) - g; back += g;
          if ((o.paidSpins || 0) > 0 && !(o.heroes || []).length) o.paidSpins -= 1;
        }
        pr.refs = []; pr.refN = 0;
        return { text: `Приглашения сняты: ${n} аккаунтов отвязано, у приглашённых забрано ${back} 💎 неистраченного бонуса` };
      }
      case 'blogger': case 'partner':
        pr.test ??= {};
        pr.test[d.action] = !!d.value;
        return { text: d.action === 'blogger' ? `Блогер: ${d.value ? 'вкл — 15% GRAM с покупок приглашённых' : 'выкл — 10%'}` : `Партнёр: ${d.value ? 'вкл — комиссия вывода на 5% меньше' : 'выкл'}` };
      // Личный реферальный % особого партнёра: 10–20% GRAM с покупок приглашённых (0 — снять, действует обычная ставка)
      case 'refPct': {
        const v = Math.round(Number(d.value) || 0);
        if (v && (v < 10 || v > 20)) return { error: 'Ставка — от 10 до 20%' };
        pr.test ??= {};
        if (v) pr.test.refPct = v; else delete pr.test.refPct;
        return { text: v ? `Реферальная ставка: ${v}% GRAM с покупок приглашённых` : `Реферальная ставка: обычная (${pr.test.blogger ? 15 : 10}%)` };
      }
      case 'wdTest':
        pr.test ??= {};
        pr.test.wdTest = !!d.value;
        return { text: `Тест вывода: ${d.value ? 'вкл — выводить можно весь баланс без условий' : 'выкл'}` };
      case 'god': case 'oneShot': case 'tester': {
        pr.test ??= {};
        pr.test[d.action] = !!d.value;
        for (const p of live) p[d.action] = !!d.value;
        const label = { god: 'Бессмертие', oneShot: 'Убийство с одного удара', tester: 'Вход во время техработ' }[d.action];
        return { text: `${label}: ${d.value ? 'вкл' : 'выкл'}` };
      }
      case 'heal':
        for (const p of live) {
          if (p.dead) continue;
          p.hp = p.maxHp; p.res = p.resMax; p.cc = null; p.pdots = []; p.skillReadyAt = {};
          ctx.syncCooldowns(p, Date.now());
          ctx.markDirty(p);
        }
        return { text: 'Здоровье, ресурс и перезарядки восстановлены' };
      case 'kill':
        for (const p of live) { const g = p.god; p.god = false; p.dodgeUntil = 0; p.shieldHp = 0; ctx.hurtPlayer(p, 1e9, null, Date.now(), true); p.god = g; }
        return { text: 'Герой убит' };
      case 'teleport': {
        if (!ctx.world.byId.get(d.zone)) return { error: 'Нет такой зоны' };
        for (const p of live) ctx.moveToZone(p, d.zone, Number.isFinite(+d.x) && Number.isFinite(+d.y) && d.x !== undefined ? { x: +d.x, y: +d.y } : undefined);
        return { text: `Перемещён: ${zoneName(d.zone)}` };
      }
      case 'xp': {
        for (const p of live) ctx.grantXp(p, Math.round(num(d.value, 0, 1e9)), 0, true);
        return { text: 'Опыт начислен активному герою' };
      }
      case 'maxTest':
        for (const id of Object.keys(C.HEROES)) {
          if (!pr.heroes.includes(id)) pr.heroes.push(id);
          const ch = ctx.getChar(uid, id); ch.level = MOBX.MAX_LEVEL; ch.xp = 0;
          pr.heroDupes[id] = C.GACHA.heroDupeMax;
        }
        pr.gold += 1e6; pr.paidSpins += 100; pr.itemSpins = (pr.itemSpins || 0) + 100;
        pr.skillGrant = Object.fromEntries(Object.keys(C.HEROES).map((id) => [id, C.HEROES[id].skills.length]));
        refresh();
        return { text: 'Тестовый набор: все герои 50 ур., все дубликаты, 1 000 000 золота, по 100 круток' };
      // «Перерождение»: игрок сам просит начать с нуля — прогресс (уровень, герои, вещи, золото, материалы, задания) обнуляется,
      // а деньги и покупки остаются: GRAM, самоцветы, печати, подписка, ордена (их прогресс — с нуля), история оплат, клан, друзья, внешний вид, спутники.
      // Награда, которой больше ни у кого нет: имя, сияние и рамка Феникса, статус над ником, титул, спутник (по умолчанию Феникс),
      // бесплатная смена ника, гарантированный легендарный призыв героя, место в «Зале славы» энциклопедии
      case 'rebirth': {
        const KEEP = ['name', 'nick', 'nickAuto', 'nickPaid', 'nickAt', 'lang', 'tgInfo', 'lastSeen', 'notifyOff', 'pushBlocked', 'push', 'test', 'banned',
          'gram', 'gems', 'paidSpins', 'itemSpins', 'payments', 'charges', 'paidOnce', 'gemFirst', 'starterBought', 'ltdBuys', 'donStars', 'donRealFix', 'donGramFix',
          'subUntil', 'tOrder', 'pass', 'passDeal', 'zbt', 'zbtCredit', 'zbtTest', 'card', 'gl', 'clan', 'friends', 'friendReq', 'mail', 'mentor',
          'refBy', 'refs', 'refN', 'refL', 'refAt', 'refGram', 'refEarned', 'cosm', 'comp', 'titles', 'reborn', ...(d.keepHeroes ? ['heroes', 'heroDupes', 'skillLv'] : [])];
        const old = { lvl: Math.max(1, ...Object.values(pr.chars || {}).map((c) => c.level || 1)), heroes: (pr.heroes || []).length, items: (pr.items || []).length, gold: pr.gold || 0 };
        const keep = {}; for (const k of KEEP) if (pr[k] !== undefined) keep[k] = pr[k];
        kick(uid, 'Перерождение: прогресс начинается заново — зайдите снова');
        delete ctx.profiles[uid];
        const np = ctx.getProfile(uid);
        Object.assign(np, keep);
        const now = Date.now();
        np.created = now;
        if (np.pass) { np.pass.xp = 0; np.pass.free = []; np.pass.prem = []; } // орден остаётся, его прогресс и награды — с нуля
        // Награда — не сразу, а окном «Забрать» при входе (как награда за вход): server/meta.js → rbGift
        const C2 = { frame: require('fs').existsSync(require('path').join(__dirname, '../public/assets/ui/ava/reborn.webp')) ? 'reborn' : null, st: String(d.status || 'Феникс').trim().slice(0, 16) };
        if (d.comp === undefined) d.comp = 'phoenix';
        const gems = Math.round(num(d.gems, 0, 100000, 0));
        np.rbGift = { st: C2.st, frame: !!C2.frame, comp: d.comp && I.COMPANIONS[d.comp] ? d.comp : null, gems };
        (np.reborn ??= []).push({ at: now, ...old, gems, comp: d.comp || null, st: C2.st });
        ctx.saveProfiles();
        return { text: `♻️ Перерождение: ${old.lvl} ур., героев ${old.heroes}, вещей ${old.items} → с нуля${d.keepHeroes ? ' (герои оставлены)' : ''}. Ждёт в окне «Забрать» при входе: имя и сияние Феникса${C2.frame ? ', рамка Феникса' : ''}, статус «${C2.st}», титул${d.comp && I.COMPANIONS[d.comp] ? `, спутник «${I.COMPANIONS[d.comp].name}»` : ''}${gems ? `, ${gems} 💎` : ''}, бесплатная смена ника, гарантированный легендарный призыв героя, место в «Зале славы»` };
      }
      case 'reset':
        kick(uid, 'Прогресс сброшен администратором');
        delete ctx.profiles[uid];
        return { text: 'Профиль удалён', deleted: true };
      default: return { error: 'Неизвестное действие' };
    }
  }

  // Монстры
  const mobList = () => Object.entries(MOBX.MOBS).map(([id, m]) => ({ id, name: m.name, rank: m.rank, cls: m.cls }));
  function spawn(d) {
    const def = MOBX.MOBS[d.type];
    if (!def) return { error: 'Нет такого монстра' };
    let z = null, at = null;
    if (d.uid) {
      const p = online(d.uid)[0];
      if (!p) return { error: 'Игрок не в игре' };
      z = ctx.world.byId.get(p.zone); at = { x: p.x, y: p.y };
    } else {
      z = ctx.world.byId.get(d.zone);
      if (z) at = z.spawn;
    }
    if (!z || !at) return { error: 'Нет такой зоны' };
    const rank = MOBX.RANK[d.rank] ? d.rank : def.rank;
    const level = Math.round(num(d.level, 1, 60, 1));
    const n = Math.round(num(d.count, 1, 30, 1));
    const affixKeys = Object.keys(MOBX.AFFIXES);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 60;
      let pos = { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
      if (ctx.world.isSolidAt(pos.x, pos.y)) pos = { x: at.x, y: at.y };
      const affixes = rank === 'rare' ? affixKeys.sort(() => Math.random() - 0.5).slice(0, 2) : [];
      // Только тестовый стенд (HERO_DBG=1): манекен для замера урона по боссу — огромное здоровье, почти без урона, стоит на месте
      const dummy = d.dummy && process.env.HERO_DBG === '1';
      const m = ctx.D.create(z, d.type, pos, level, { rank, affixes, ...(dummy ? { hpMult: 5000, dmgMult: 0.001 } : {}) });
      if (dummy && m) { m.still = true; m.dummy = true; }
    }
    return { text: `Создано: ${def.name} ×${n}, ур. ${level} (${zoneName(z.id)})` };
  }
  function clearZone(zoneId) {
    let n = 0;
    for (const m of ctx.monsters.values()) if (!zoneId || m.zone === zoneId) { ctx.monsters.delete(m.id); n++; }
    return { text: `Удалено монстров: ${n}` };
  }

  // Лимит памяти контейнера (Railway задаёт его по тарифу): cgroup v2 или v1; null — не ограничен или не узнать
  function memLimitMb() {
    for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
      try { const v = Number(require('fs').readFileSync(f, 'utf8').trim()); if (v > 0 && v < 2 ** 50) return Math.round(v / 1048576); } catch { /* нет файла */ }
    }
    return null;
  }
  function overview() {
    const zones = new Map();
    for (const p of ctx.players.values()) zones.set(p.zone, (zones.get(p.zone) || 0) + 1);
    const mz = new Map();
    for (const m of ctx.monsters.values()) mz.set(m.zone, (mz.get(m.zone) || 0) + 1);
    const wb = Object.entries(ctx.D.wbState).map(([town, st]) => {
      const b = st.bossId ? ctx.monsters.get(st.bossId) : null;
      return { town, townName: zoneName(town), boss: b ? { name: MOBX.MOBS[b.type].name, hp: Math.ceil(b.hp), maxHp: b.maxHp } : null, nextAt: st.nextAt };
    });
    return {
      uptime: Math.round(process.uptime()), perf: ctx.perf ? ctx.perf() : null, memMb: Math.round(process.memoryUsage().rss / 1048576), memLimitMb: memLimitMb(),
      // в игре — только те, кто сейчас сам играет; afk — герой бьётся на автобое без игрока; wait — связь оборвалась, сервер ждёт возвращения
      online: [...ctx.players.values()].filter((p) => !p.offline).length, afk: [...ctx.players.values()].filter((p) => p.offline && p.afBot).length,
      wait: [...ctx.players.values()].filter((p) => p.offline && !p.afBot).length, profiles: Object.keys(ctx.profiles).length, monsters: ctx.monsters.size,
      dungeons: [...ctx.D.halls.values()].filter((h) => h.populated).length, survivals: ctx.D.survivals.size, worldBosses: wb, settings,
      storage: store.info(),
      zones: [...ctx.world.byId.values()].filter((z) => z.kind === 'town' || zones.has(z.id) || mz.has(z.id))
        .map((z) => ({ id: z.id, name: zoneName(z.id), kind: z.kind, players: zones.get(z.id) || 0, monsters: mz.get(z.id) || 0 })),
      sessions: [...ctx.players.values()].map((p) => ({ uid: p.uid, name: p.name, ...sessionView(p) })),
    };
  }

  // ---------- Маршруты ----------
  const r = express.Router();
  r.use(express.json({ limit: '2mb' }));
  r.use((req, res, next) => {
    const ip = req.ip, f = fails.get(ip);
    if (f && f.until > Date.now()) return res.status(429).json({ error: 'Слишком много попыток, подождите 10 минут' });
    req.admin = who(req);
    if (!req.admin) {
      const n = (f && f.until > Date.now() - 600000 ? f.n : 0) + 1;
      fails.set(ip, { n, until: n >= 10 ? Date.now() + 600000 : 0 });
      return res.status(401).json({ error: 'Неверный пароль' });
    }
    fails.delete(ip);
    next();
  });
  const act = (fn, label) => (req, res) => {
    try {
      const out = fn(req.body || {}, req);
      if (out && out.text && label) log('admin', `${req.admin}: ${label(req.body || {})} — ${out.text}`);
      if (out && out.text) ctx.saveProfiles();
      res.status(out && out.error ? 400 : 200).json(out || {});
    } catch (e) {
      console.error('admin', e);
      res.status(500).json({ error: 'Ошибка сервера: ' + e.message });
    }
  };

  r.post('/me', (req, res) => res.json({ ok: true, via: req.admin, version: ctx.version() }));
  r.post('/overview', act(overview));
  // 30.12: «Замер нагрузки» — профиль процессора за 30 с (встроенный инспектор Node, без перезапуска).
  // Ответ — самые затратные функции (файл:строка, % времени), чтобы видеть, что грузит именно прод
  let profBusy = false;
  r.post('/cpuProfile', async (req, res) => {
    if (profBusy) return res.status(400).json({ error: 'Замер уже идёт' });
    profBusy = true;
    const ins = require('inspector'), ses = new ins.Session();
    const post = (m, a) => new Promise((ok, no) => ses.post(m, a || {}, (e, r2) => (e ? no(e) : ok(r2))));
    try {
      ses.connect();
      await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 1000 }); await post('Profiler.start');
      await new Promise((ok) => setTimeout(ok, Math.min(60, Math.max(5, +(req.body || {}).sec || 30)) * 1000));
      const { profile: P } = await post('Profiler.stop');
      const nodes = new Map(P.nodes.map((n) => [n.id, n])), self = new Map(), par = new Map();
      for (const n of P.nodes) for (const c of n.children || []) par.set(c, n.id);
      for (let i = 0; i < P.samples.length; i++) self.set(P.samples[i], (self.get(P.samples[i]) || 0) + (P.timeDeltas[i] || 0));
      const name = (n) => { const f = n.callFrame; return `${f.functionName || '(анонимная)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`; };
      const S = new Map(), I = new Map(); let busy = 0, all = 0;
      for (const [id, t] of self) {
        const n = nodes.get(id), k = name(n); all += t;
        if (n.callFrame.functionName === '(idle)') continue;
        busy += t; S.set(k, (S.get(k) || 0) + t);
        const seen = new Set();
        for (let x = id; x != null; x = par.get(x)) { const kk = name(nodes.get(x)); if (!seen.has(kk)) { seen.add(kk); I.set(kk, (I.get(kk) || 0) + t); } }
      }
      const top = (M) => [...M].filter(([k]) => !k.startsWith('(root)') && !k.startsWith('(program)')).sort((a2, b) => b[1] - a2[1]).slice(0, 25).map(([k, t]) => ({ fn: k, pct: Math.round((t / (all || 1)) * 1000) / 10 }));
      res.json({ sec: Math.round(all / 1e6), busyPct: Math.round((busy / (all || 1)) * 100), self: top(S), total: top(I) });
    } catch (e) { res.status(500).json({ error: e.message }); }
    finally { try { await post('Profiler.disable'); } catch { /* */ } try { ses.disconnect(); } catch { /* */ } profBusy = false; }
  });
  // Все сохранения одним файлом — ручной бэкап (скачивается кнопкой в «Обзоре»)
  r.post('/backup', act((d, req) => {
    ctx.saveProfiles();
    log('admin', `${req.admin}: скачал бэкап сохранений`);
    return { files: Object.fromEntries(['players.json', 'market.json', 'tournament.json', 'admin.json', 'clans.json', 'ranks.json', 'clanwar.json'].map((f) => [f, store.readJSON(f, null)])) };
  }));
  // ---------- Снимки (бэкапы) и восстановление ----------
  const aact = (fn, label) => async (req, res) => {
    try {
      const out = await fn(req.body || {}, req);
      if (out && out.text && label) log('admin', `${req.admin}: ${label(req.body || {})} — ${out.text}`);
      res.status(out && out.error ? 400 : 200).json(out || {});
    } catch (e) { console.error('admin', e); res.status(500).json({ error: 'Ошибка: ' + e.message }); }
  };
  // Экономика по дням: приход и расход золота и самоцветов, мифики, покупки (server/econ.js)
  r.post('/econ', act(() => { ctx.econ.reconcile(); return { days: ctx.econ.view(14) }; }));
  // Арена на выбывание: начать сейчас (uids — кого; без списка — все в сети с 10 уровня)
  r.post('/royNow', act((d) => {
    const kind = d.kind === 'all' ? 'all' : 'world';
    const uids = Array.isArray(d.uids) && d.uids.length ? d.uids.map(String) : [...new Set([...ctx.players.values()].filter((p) => !p.offline && p.char && p.char.level >= 10).map((p) => p.uid))];
    ctx.Arena.royNow(kind, uids);
    return { text: `Арена на выбывание: позвано ${uids.length}` };
  }, (d) => `арена на выбывание сейчас (${d.kind || 'world'})`));
  // Герои за 7 дней: игроки, уровень, часы, доля автобоя, урон в минуту в данже, арена и PvP; owners — у скольких активных игроков есть герой
  r.post('/heroes', act(() => {
    const since = Date.now() - 7 * 864e5, owners = {};
    for (const pr of Object.values(ctx.profiles)) if ((pr.lastSeen || 0) > since) for (const h of pr.heroes || []) owners[h] = (owners[h] || 0) + 1;
    return { list: ctx.econ.heroView(7, owners).map((x) => ({ ...x, name: (C.HEROES[x.id] || {}).name || x.id, rar: (C.HEROES[x.id] || {}).rarity || '' })) };
  }));
  // GRAM: балансы игроков, заявки на вывод (выплата вручную), журнал движений (server/trade.js)
  r.post('/gram', act(() => ctx.trade.adminView()));
  // Аналитика: кто платит реальными деньгами (Stars, TON, пополнения GRAM), что покупают, как живёт Торговый дом
  r.post('/analytics', act((d) => {
    const days = Math.max(1, Math.min(365, Math.floor(Number(d.days) || 30))), since = Date.now() - days * 864e5;
    const real = (x) => !x.refunded && x.cur !== 'ZBT' && x.cur !== 'GBAL' && !/^(dev|zbt)/.test(x.charge || '');
    const st = ctx.starsOf || ((x) => ((x.cur || 'XTR') === 'XTR' ? Number(x.amount) || 0 : 0));
    const inv = (ctx.meta && ctx.meta.INVOICES) || {};
    const title = (k) => (k === 'gm' ? 'Рынок за ⭐' : (inv[k] && inv[k].title) || k);
    const kinds = {}, payers = [];
    let players = 0, active = 0, all = 0;
    for (const [uid, pr] of Object.entries(ctx.profiles)) {
      if (!(pr.heroes || []).length) continue;
      players++;
      if ((pr.lastSeen || 0) >= since) active++;
      const pays = (pr.payments || []).filter(real);
      const dep = ctx.trade && pr.gram && pr.gram.tot ? pr.gram.tot.dep / 1e9 : 0;
      if (!pays.length && !dep) continue;
      let stars = 0, ton = 0, inPeriod = 0;
      const what = {};
      for (const x of pays) {
        const v = st(x);
        stars += (x.cur || 'XTR') === 'XTR' ? Number(x.amount) || 0 : 0;
        if (x.cur === 'TON' || x.cur === 'GRAM') ton += Number(x.amount) || 0;
        if (x.t >= since) {
          inPeriod += v;
          const k = (kinds[x.kind] ??= { name: title(x.kind), n: 0, stars: 0, users: new Set() });
          k.n++; k.stars += v; k.users.add(uid);
        }
        what[title(x.kind)] = (what[title(x.kind)] || 0) + 1;
      }
      const total = pays.reduce((a, x) => a + st(x), 0);
      all += total;
      payers.push({ uid, name: pr.name || uid, user: (pr.tgInfo && pr.tgInfo.username) || '', lvl: Math.max(1, ...Object.values(pr.chars || {}).map((c) => c.level || 1)),
        stars: Math.round(total), xtr: Math.round(stars), ton: Math.round(ton * 100) / 100, dep: Math.round(dep * 100) / 100, n: pays.length,
        period: Math.round(inPeriod), last: pays.length ? pays[pays.length - 1].t : 0, created: pr.created || 0,
        what: Object.entries(what).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v > 1 ? ' ×' + v : ''}`).join(', ') });
    }
    payers.sort((a, b) => b.stars - a.stars || b.dep - a.dep);
    // Удержание новичков: вернулись ли на 1-й, 3-й и 7-й день после регистрации — по источнику (партнёр, приглашение, сами)
    const act = ctx.econ && ctx.econ.activity ? ctx.econ.activity() : {}, actDays = Object.keys(act).sort();
    const mskDay = (t) => new Date(t + 3 * 36e5).toISOString().slice(0, 10), today = mskDay(Date.now());
    const plus = (k, n) => mskDay(Date.parse(k + 'T12:00:00Z') + n * 864e5);
    const pNames = Object.fromEntries((settings.partnerApi || []).map((x) => [x.code, x.name]));
    const srcOf = (pr) => { const c = (pr.tgInfo && pr.tgInfo.src) || ''; return /^p_/.test(c) ? `🤝 ${pNames[c] || c}` : /^r/.test(c) ? '👥 Приглашения друзей' : c ? `🔗 ${c}` : '🌱 Сами'; };
    const coh = {};
    for (const [uid, pr] of Object.entries(ctx.profiles)) {
      if (!(pr.heroes || []).length || !pr.created || (pr.created || 0) < since) continue;
      const d0 = mskDay(pr.created);
      if (!actDays.length || d0 < actDays[0]) continue; // день регистрации старше журнала активности — не посчитать
      const c = (coh[srcOf(pr)] ??= { src: srcOf(pr), n: 0, lv5: 0, lv10: 0, pay: 0, d: { 1: [0, 0], 3: [0, 0], 7: [0, 0] } });
      const lvl = Math.max(1, ...Object.values(pr.chars || {}).map((x) => x.level || 1));
      c.n++; if (lvl >= 5) c.lv5++; if (lvl >= 10) c.lv10++;
      if ((pr.payments || []).some(real) || (pr.gram && pr.gram.tot && pr.gram.tot.dep > 0)) c.pay++;
      for (const n of [1, 3, 7]) { const k = plus(d0, n); if (k >= today) continue; c.d[n][1]++; if (act[k] && act[k][uid]) c.d[n][0]++; }
    }
    const pc = (a, b) => (b ? Math.round(a / b * 100) : null);
    const retention = Object.values(coh).map((c) => ({ src: c.src, n: c.n, lv5: pc(c.lv5, c.n), lv10: pc(c.lv10, c.n), pay: c.pay,
      d1: pc(...c.d[1]), d3: pc(...c.d[3]), d7: pc(...c.d[7]), base: [c.d[1][1], c.d[3][1], c.d[7][1]] })).sort((a, b) => b.n - a.n);
    const paying = payers.filter((p) => p.n);
    return { days, players, active, payers, retention, paying: paying.length, sumStars: Math.round(all),
      conv: players ? Math.round(paying.length / players * 1000) / 10 : 0, arppu: paying.length ? Math.round(all / paying.length) : 0,
      kinds: Object.values(kinds).map((k) => ({ name: k.name, n: k.n, stars: Math.round(k.stars), users: k.users.size })).sort((a, b) => b.stars - a.stars),
      gram: ctx.trade ? ctx.trade.analytics(days) : null };
  }));
  r.post('/gramUnbind', act((d) => ctx.trade.walletUnbind(d.address), (d) => `отвязка кошелька ${String(d.address || '').slice(0, 10)}…`));
  r.post('/gramPay', act((d) => ctx.trade.adminPay(d.id, d.tx), (d) => `выплата GRAM по заявке №${d.id}`));
  r.post('/gramReject', act((d) => ctx.trade.adminReject(d.id, d.reason), (d) => `отказ в выводе №${d.id}`));
  r.post('/gramAdjust', act((d) => (ctx.profiles[d.uid] ? ctx.trade.adminAdjust(d.uid, d.gram, d.text) : { error: 'Игрок не найден' }), (d) => `баланс GRAM ${d.uid} ${d.gram}`));
  // Обнуление перед стартом: удалить всех игроков, кроме keep. Сначала — снимок базы (откат через «Восстановить»)
  r.post('/wipeAll', aact(async (d) => {
    if (d.confirm !== 'ОБНУЛИТЬ') return { error: 'Не подтверждено: нужно ввести слово ОБНУЛИТЬ' };
    const keep = [...new Set((Array.isArray(d.keep) ? d.keep : []).map((x) => String(x).trim()).filter(Boolean))];
    const missing = keep.filter((u) => !ctx.profiles[u]);
    if (!keep.length || missing.length) return { error: `Не найдены игроки: ${missing.join(', ') || '—'}. Проверьте ID (вид tg123456789)` };
    return runWipe(keep, !!d.release);
  }, () => 'обнуление игроков'));
  // Обнуление (кнопка в админке или релиз по расписанию): снимок базы → проверка возвратов звёзд (релиз) → обнуление
  async function runWipe(keep, release) {
    const d = { release };
    if (!wipeFn) return { error: 'Обнуление недоступно' };
    ctx.saveProfiles();
    let snap = '';
    if (store.db) { const s = await store.snapshot('prewipe'); snap = ` · снимок №${s.id} сохранён`; }
    else { try { store.backup(['players.json', 'clans.json', 'gram.json']); snap = ' · бэкап файлов сохранён'; } catch {} }
    // Релиз: после него вернуть звёзды уже нельзя — сначала обработайте все просьбы «Вернуть звёзды»
    if (d.release) {
      const pend = Object.entries(ctx.profiles).filter(([, pr]) => pr.zbt && pr.zbt.choice === 'refund' && (pr.payments || []).some((x) => (x.cur || 'XTR') === 'XTR' && x.charge && !x.refunded && !/^(dev|zbt)/.test(x.charge)));
      // 02.12: релиз не блокируется — платежи и выбор «вернуть» переживают обнуление (кредит ЗБТ им без этих звёзд), вернуть можно и после
      if (pend.length) alertFn && alertFn(`⚠️ Релиз проведён, но ${pend.length} игрок(ов) ждут возврата звёзд — верните их: ЗБТ → «Кто просит вернуть донат» (кнопки работают и после релиза)`, true);
      if (false) return { error: `Сначала верните звёзды: ${pend.length} игрок(ов) просят возврат (кнопка «Кто просит вернуть донат»). После релиза вернуть уже нельзя` };
    }
    const r = wipeFn(new Set(keep), { release: !!d.release });
    return { text: `Удалено игроков: ${r.players}, кланов: ${r.clans}, лотов: ${r.lots}. GRAM-кошельков сохранено: ${r.gram || 0}. Оставлены: ${keep.join(', ') || '—'}${snap}${d.release ? ` · Ветеранам ЗБТ выданы подарки: ${r.vets || 0}` : ''}` };
  }
  // Тест ЗБТ: кредит ×1 донатерам (как при релизе, без подарков ветерана). Пропадает при следующем обнулении
  r.post('/zbtTestCredit', act(() => (zbtTestFn ? zbtTestFn() : { error: 'Недоступно' }), () => 'тестовый кредит ЗБТ ×1'));
  // Кто выбрал «вернуть донат» (наследие ЗБТ) — с платежами звёздами для кнопки возврата
  r.post('/zbtRefunds', act(() => ({ list: Object.entries(ctx.profiles).filter(([, pr]) => pr.zbt && pr.zbt.choice === 'refund').map(([uid, pr]) => ({ uid, name: pr.nick || pr.name || uid,
    stars: (pr.payments || []).filter((x) => (x.cur || 'XTR') === 'XTR').reduce((a, x) => a + (Number(x.amount) || 0), 0),
    pays: (pr.payments || []).filter((x) => (x.cur || 'XTR') === 'XTR' && x.charge).map((x) => ({ amount: x.amount, kind: x.kind, charge: x.charge, refunded: !!x.refunded })) })) })));
  // Посты окна «Обновления»: опубликовать черновик или скрыть пост
  r.post('/news', act(() => ({ list: ctx.news ? ctx.news() : [] })));
  r.post('/newsSet', act((d) => {
    const n = (ctx.news ? ctx.news() : []).find((x) => x.id === String(d.id || ''));
    if (!n) return { error: 'Пост не найден' };
    if (n.draft) { settings.newsPub = { ...(settings.newsPub || {}), [n.id]: !!d.show }; } else { settings.newsHide = { ...(settings.newsHide || {}), [n.id]: !d.show }; }
    saveSettings();
    return { text: d.show ? 'Пост показан игрокам' : 'Пост скрыт' };
  }, (d) => `пост ${d.id}: ${d.show ? 'показать' : 'скрыть'}`));
  // Ивенты: каталог, запуск (сразу или по расписанию), остановка, итоги и выплата GRAM (server/events.js)
  r.post('/twins', act(() => (ctx.twins ? ctx.twins() : { error: 'Недоступно' })));
  r.post('/clanVaultDel', act((d) => (ctx.clanVaultDel ? ctx.clanVaultDel(String(d.clan || ''), String(d.item || '')) : { error: 'Недоступно' }), (d) => `хранилище клана ${d.clan}: удалена вещь`));
  r.post('/clanCheck', act(() => (ctx.clanCheck ? ctx.clanCheck() : { error: 'Недоступно' })));
  r.post('/events', act(() => (ctx.events ? ctx.events.adminView() : { error: 'Недоступно' })));
  r.post('/eventStart', act((d) => ctx.events.start(String(d.id || ''), d), (d) => `ивент ${d.id}: запуск`));
  r.post('/eventStop', act((d) => ctx.events.stop(String(d.id || ''), !!d.pay), (d) => `ивент ${d.id}: ${d.pay ? 'завершить с наградами' : 'отменить'}`));
  r.post('/eventPay', act((d) => ctx.events.payRes(Number(d.idx)), (d) => `ивент: выплата GRAM (итоги №${d.idx})`));
  r.post('/eventNoPay', act((d) => ctx.events.noPay(Number(d.idx)), (d) => `ивент: отмена выплаты GRAM (итоги №${d.idx})`));
  // «Кровавый сад»: живой рейтинг недели, итоги прошлой и выплата GRAM призёрам (один раз, после проверки на накрутку)
  r.post('/blood', act(() => (ctx.blood ? ctx.blood.adminView() : { error: 'Недоступно' })));
  r.post('/sparks', act(() => (ctx.sparks ? ctx.sparks.adminView() : { error: 'Недоступно' })));
  // Лотерея Фортуны (server/lottery.js): состав недели, ручные подарки Telegram, настройки призов GRAM и подарков
  r.post('/lottery', act(() => (ctx.lottery ? { ...ctx.lottery.adminView(), set: { on: settings.lotOn === true, sj: settings.lotSj !== false, gram: settings.lotGram || '', gifts: settings.lotGifts || 0, giftStars: settings.lotGiftStars || 25, earn: !settings.earnCastOff } } : { error: 'Недоступно' })));
  // Рассылка о заработке вручную: проба — только админам (ADMIN_TG_IDS), иначе всем
  r.post('/earnCast', act((d) => {
    if (!ctx.earnCast) return { error: 'Недоступно' };
    const n = ctx.earnCast(d.kind === 'lot' ? 'lot' : 'week', !!d.test);
    return n ? { text: `${d.test ? 'Проба' : 'Рассылка'} запущена: ${n} получателей` } : { error: 'Нечего рассылать: нет Искр, ивентов с GRAM и лотереи (или бот не запущен)' };
  }, (d) => `рассылка о заработке${d.test ? ' (проба)' : ''}`));
  r.post('/lotterySet', act((d) => {
    if (d.on !== undefined) settings.lotOn = !!d.on;
    if (d.earn !== undefined) settings.earnCastOff = !d.earn; // рассылка ботом о бесплатном заработке (server/index.js)
    if (d.gram !== undefined) settings.lotGram = String(d.gram).split(/[\s,;]+/).map(Number).filter((x) => x > 0 && x <= 100).slice(0, 20).join(', ');
    if (d.gifts !== undefined) settings.lotGifts = Math.max(0, Math.min(10, Math.floor(+d.gifts || 0)));
    if (d.sj !== undefined) settings.lotSj = !!d.sj; // супер-джекпот 10/30/50 GRAM
    if (d.giftStars !== undefined) settings.lotGiftStars = Math.max(15, Math.min(500, Math.floor(+d.giftStars || 25)));
    saveSettings();
    return { text: `Лотерея: ${settings.lotOn === true ? 'включена' : 'выключена'} · GRAM: ${settings.lotGram || 'нет'} · подарков ${settings.lotGifts || 0} по ${settings.lotGiftStars || 25} ⭐` };
  }, (d) => `лотерея: настройки ${JSON.stringify(d)}`));
  r.post('/lotterySj', act((d) => (ctx.lottery ? ctx.lottery.sjBoost(d.boost) : { error: 'Недоступно' }), (d) => `лотерея: буст супер-джекпота ×${d.boost}`));
  r.post('/lotteryGift', act((d) => ctx.lottery.adminGiftDone(String(d.uid || ''), String(d.id || '')), (d) => `лотерея: подарок отправлен вручную ${d.uid}`));
  r.post('/sparksSet', act((d) => ctx.sparks.set(d), (d) => `Искры недели: фонд ${d.budget} GRAM, с ${d.minLv} ур., аккаунт от ${d.ageDays} дн.`));
  r.post('/bloodPay', act(() => ctx.blood.pay(), () => 'Кровавый сад: выплата GRAM'));
  r.post('/bloodCancel', act(() => ctx.blood.cancel(), () => 'Кровавый сад: отмена выплаты GRAM'));
  r.post('/bloodOn', act((d) => ctx.blood.setOn(d.on), (d) => `Кровавый сад: ${d.on ? 'включён' : 'выключен'}`));
  r.post('/gramRefundDep', act((d) => (ctx.profiles[d.uid] ? ctx.trade.adminRefundDep(d.uid, d.address) : { error: 'Игрок не найден' }), (d) => `возврат пополнений GRAM ${d.uid}`));
  r.post('/snapshots', aact(async () => ({ db: store.db, list: await store.listSnapshots() })));
  r.post('/snapshotNow', aact(async () => {
    if (!store.db) return { error: 'Снимки в базе доступны только с Postgres — используйте «Скачать всё»' };
    ctx.saveProfiles();
    const s = await store.snapshot('manual');
    return { text: `Снимок №${s.id} сохранён · игроков ${s.players} · ${(s.size / 1048576).toFixed(2)} МБ` };
  }, () => 'ручной снимок'));
  // Скачать снимок (или текущее состояние, если id нет) — сжатый файл .json.gz
  r.post('/snapDownload', async (req, res) => {
    try {
      let buf;
      if (req.body && req.body.id) buf = await store.getSnapshot(Number(req.body.id));
      else { ctx.saveProfiles(); buf = (await store.dump()).buf; }
      if (!buf) return res.status(404).json({ error: 'Снимок не найден' });
      log('admin', `${req.admin}: скачал бэкап${req.body && req.body.id ? ' №' + req.body.id : ''}`);
      res.set('Content-Type', 'application/gzip').send(buf);
    } catch (e) { console.error('admin', e); res.status(500).json({ error: e.message }); }
  });
  // На телефоне (окно мини-приложения Telegram) скачать файл обычным способом нельзя — чёрный экран. Поэтому:
  // 1) «Прислать в Telegram» — бот присылает снимок файлом администраторам;
  // 2) одноразовая ссылка на 5 минут — для Telegram.WebApp.downloadFile или внешнего браузера.
  const snapBuf = async (id) => {
    if (id) return store.getSnapshot(Number(id));
    ctx.saveProfiles(); return (await store.dump()).buf;
  };
  const snapName = (id) => `mystic-backup-${id ? 'snap' + id + '-' : ''}${new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json.gz`;
  let sendFileFn = null;
  r.post('/snapToTg', aact(async (d, req) => {
    if (!sendFileFn) return { error: 'Бот не запущен или не задан ADMIN_TG_IDS' };
    const buf = await snapBuf(d.id);
    if (!buf) return { error: 'Снимок не найден' };
    if (buf.length > 49 * 1048576) return { error: 'Файл больше 50 МБ — Telegram не примет, скачайте с компьютера' };
    const n = await sendFileFn(buf, snapName(d.id), `💾 Бэкап игры${d.id ? ' · снимок №' + d.id : ' · текущее состояние'}\nВосстановить: админка → Обзор → «Снимки и восстановление» → «Восстановить из файла».`);
    if (!n) return { error: 'Не удалось отправить — проверьте ADMIN_TG_IDS и что вы писали боту /start' };
    return { text: 'Файл отправлен вам в Telegram — откройте чат с ботом' };
  }, (d) => `бэкап в Telegram${d.id ? ' №' + d.id : ''}`));
  // Возврат Stars кнопкой из карточки игрока (то же, что /refund в боте, но без копирования charge_id)
  let refundFn = null;
  r.post('/refund', aact(async (d) => {
    if (!refundFn) return { error: 'Бот не запущен' };
    const pr = ctx.profiles[d.uid];
    if (!pr || !String(d.uid).startsWith('tg')) return { error: 'Игрок не найден' };
    const pay = (pr.payments || []).find((x) => x.charge === d.charge);
    if (!pay) return { error: 'Покупка не найдена' };
    if (pay.refunded) return { error: 'Уже возвращено' };
    try { await refundFn(Number(String(d.uid).slice(2)), d.charge); } catch (e) { return { error: 'Telegram отказал: ' + e.message }; }
    pay.refunded = Date.now(); if (ctx.onRefund) ctx.onRefund(pr, pay); ctx.saveProfiles();
    return { text: `Stars возвращены (${pay.amount ?? '?'} ⭐). Заберите купленное в карточке игрока.`, player: playerView(d.uid) };
  }, (d) => `возврат Stars ${d.uid} ${d.charge}`));
  // Оплата кошельком (GRAM/TON) возвращается вручную: админ сам переводит GRAM с кошелька игры, потом отмечает здесь.
  // Отметка вычитает платёж из вложений ЗБТ (и из тестового кредита), чтобы кредит на релизе не выдался за возвращённое
  r.post('/markGramRefund', act((d) => {
    const pr = ctx.profiles[d.uid];
    if (!pr) return { error: 'Игрок не найден' };
    const pay = (pr.payments || []).find((x) => x.t === Number(d.t) && (x.cur === 'GRAM' || x.cur === 'TON'));
    if (!pay) return { error: 'Оплата кошельком не найдена' };
    if (pay.refunded) return { error: 'Уже отмечено как возвращённое' };
    pay.refunded = Date.now(); pay.refundManual = true;
    const st = ctx.onRefund ? ctx.onRefund(pr, pay) : 0;
    store.touch(d.uid); ctx.saveProfiles();
    return { text: `Отмечено: ${pay.amount} ${pay.cur} возвращены вручную · вложения ЗБТ −${st} ⭐. Заберите купленное в карточке игрока.`, player: playerView(d.uid) };
  }, (d) => `ручной возврат GRAM ${d.uid} (оплата ${new Date(Number(d.t)).toISOString()})`));
  const dlTokens = new Map(); // токен → { id, until }
  r.post('/snapLink', aact(async (d) => {
    const t = crypto.randomBytes(18).toString('base64url');
    dlTokens.set(t, { id: Number(d.id) || 0, until: Date.now() + 60 * 60e3 });
    for (const [k, v] of dlTokens) if (v.until < Date.now()) dlTokens.delete(k);
    return { url: `/admin/dl/${t}/${snapName(d.id)}` };
  }));
  async function download(req, res) {
    const v = dlTokens.get(req.params.t);
    if (!v || v.until < Date.now()) return res.status(404).send('Ссылка устарела — получите новую в админке');
    // 15.12: ссылка больше не одноразовая — Telegram открывает её сам для предпросмотра и «съедал» токен, админ получал «Ссылка устарела»
    try {
      const buf = await snapBuf(v.id);
      if (!buf) return res.status(404).send('Снимок не найден');
      log('admin', `скачан бэкап${v.id ? ' №' + v.id : ''} по одноразовой ссылке`);
      res.set({ 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${snapName(v.id)}"`, 'Cache-Control': 'no-store' }).send(buf);
    } catch (e) { console.error('admin dl', e); res.status(500).send(e.message); }
  }
  // Восстановление: всех игроков выкидываем, данные подменяем, сервер перезапускается (Railway поднимает его заново)
  async function doRestore(buf, req, what) {
    for (const p of [...ctx.players.values()]) { p.socket.emit('error_msg', 'Технические работы: восстановление данных, зайдите через минуту'); p.socket.disconnect(true); }
    const r = await store.restore(buf);
    log('admin', `${req.admin}: восстановил ${what} — игроков ${r.players}`);
    console.log(`[admin] восстановление ${what} выполнил ${req.admin}; перезапуск`);
    setTimeout(() => process.exit(1), 1500);
    return { text: `Восстановлено: игроков ${r.players}, документов ${r.docs}. Сервер перезапускается — через минуту обновите страницу.`, restarting: true };
  }
  r.post('/restoreSnap', aact(async (d, req) => {
    if (d.confirm !== 'ВОССТАНОВИТЬ') return { error: 'Нужно подтверждение' };
    const buf = await store.getSnapshot(Number(d.id));
    if (!buf) return { error: 'Снимок не найден' };
    return doRestore(buf, req, `снимок №${d.id}`);
  }));
  r.post('/restoreFile', express.raw({ type: 'application/octet-stream', limit: '300mb' }), aact(async (d, req) => {
    if (req.get('x-confirm') !== 'restore') return { error: 'Нужно подтверждение' };
    if (!Buffer.isBuffer(req.body) || !req.body.length) return { error: 'Пустой файл' };
    return doRestore(req.body, req, 'из файла');
  }));
  r.post('/meta', act(() => ({
    heroes: Object.entries(C.HEROES).map(([id, h]) => ({ id, name: h.name, title: h.title, rarity: h.rarity })),
    mobs: mobList(), ranks: Object.keys(MOBX.RANK),
    zones: [...ctx.world.byId.values()].filter((z) => z.kind === 'town' || String(z.id).startsWith('wb_')).map((z) => ({ id: z.id, name: zoneName(z.id) })),
    cats: I.CATEGORIES, classes: Object.fromEntries(Object.entries(I.CLASSES).map(([k, c]) => [k, c.name])),
    // комплекты — по группам классов (12.12): Бойцы, Защитники, Ловкачи, Маги
    setGroups: Object.fromEntries(I.GROUP_ORDER.map((g) => [g, `${I.SET_GROUPS[g].name} (${I.SET_GROUPS[g].classes.map((c) => I.CLASSES[c].name).join(', ')})`])),
    mats: Object.fromEntries(Object.entries(I.MATS).filter(([, m]) => !m.removed).map(([k, m]) => [k, m.kind === 'bp'
      ? `${m.icon} ${m.name} · ${(I.ITEM_RARITIES[m.rar] || {}).name || m.rar} · мир ${m.tier}${m.set && I.SET_GROUPS[m.tpl.slice(4)] ? ` · комплект «${I.SET_GROUPS[m.tpl.slice(4)].names[m.tier - 1]}» (${I.SET_GROUPS[m.tpl.slice(4)].name})` : ''}`
      : `${m.icon} ${m.name}${m.tier ? ` · мир ${m.tier}` : ''}`])), rarities: Object.fromEntries(Object.entries(I.ITEM_RARITIES).map(([k, v]) => [k, v.name])), maxLevel: MOBX.MAX_LEVEL, dupeMax: C.GACHA.heroDupeMax,
  })));
  r.post('/players', act((d) => {
    const q = String(d.q || '').toLowerCase();
    const live = new Set([...ctx.players.values()].filter((p) => !p.offline).map((p) => p.uid));
    const bots = new Set([...ctx.players.values()].filter((p) => p.offline && p.afBot).map((p) => p.uid));
    const list = Object.entries(ctx.profiles).map(([uid, pr]) => ({
      uid, name: pr.name || (pr.tgInfo ? [pr.tgInfo.first, pr.tgInfo.last].filter(Boolean).join(' ') || null : null), tg: pr.tgInfo || null, online: live.has(uid), bot: !live.has(uid) && bots.has(uid), lastSeen: pr.lastSeen || 0, gold: pr.gold || 0, banned: !!pr.banned,
      heroes: (pr.heroes || []).length, maxLevel: Math.max(0, ...Object.values(pr.chars || {}).map((c) => c.level || 0)),
    })).filter((p) => !q || p.uid.toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q) || ((p.tg && p.tg.user) || '').toLowerCase().includes(q));
    list.sort((a, b) => b.online - a.online || b.bot - a.bot || b.lastSeen - a.lastSeen);
    return { total: list.length, players: list.slice(0, 300) };
  }));
  r.post('/player', act((d) => (ctx.profiles[d.uid] ? playerView(d.uid) : { error: 'Игрок не найден' })));
  r.post('/edit', act((d) => {
    const out = editPlayer(d.uid, d);
    return out.error || out.deleted ? out : { ...out, player: playerView(d.uid) };
  }, (d) => `${d.uid} · ${d.action}${d.hero ? ' ' + d.hero : ''}${d.value !== undefined ? ' = ' + d.value : ''}`));
  r.post('/raw', act((d) => (ctx.profiles[d.uid] ? { json: ctx.profiles[d.uid] } : { error: 'Игрок не найден' })));
  // Один игрок из снимка: сравнить «в снимке / сейчас» и вернуть только его профиль (остальных не трогаем)
  const snapProfile = async (id, uid) => {
    const buf = await store.getSnapshot(Number(id));
    if (!buf) return { error: 'Снимок не найден' };
    const j = JSON.parse(require('zlib').gunzipSync(buf).toString('utf8'));
    const pr = ((j.docs || {})['players.json'] || {})[uid];
    return pr ? { pr, at: j.at } : { error: 'В этом снимке такого игрока нет' };
  };
  const profSum = (pr) => {
    const items = pr.items || [], byId = new Map(items.map((i) => [i.id, i])), eq = Object.values(pr.equip || {}).filter(Boolean);
    return { level: (pr.acct && pr.acct.level) || Math.max(1, ...Object.values(pr.chars || {}).map((c) => c.level || 1)), heroes: (pr.heroes || []).length,
      items: items.length, equipped: eq.length, gear: eq.map((id) => byId.get(id)).filter(Boolean).map((i) => { try { const w = I.itemView(i); return `${w.name} (${w.rarName || i.rar})`; } catch { return i.tpl; } }),
      gold: Math.round(pr.gold || 0), gems: Math.round(pr.gems || 0), lastSeen: pr.lastSeen || 0,
      // чертежи и ресурсы данжей в сумке — сравнить «пропали ли»
      bps: Object.entries(pr.mats || {}).filter(([k, n]) => n > 0 && I.MATS[k] && ['bp', 'res', 'blueprint'].includes(I.MATS[k].kind))
        .map(([k, n]) => `${I.MATS[k].icon || ''} ${I.MATS[k].name}${I.MATS[k].tier ? ` (мир ${I.MATS[k].tier})` : ''} ×${n}`) };
  };
  // ---------- Проверка наград «Боссы недели» по снимкам базы ----------
  // Для каждого понедельника 00:00 МСК, вокруг которого есть снимки: тройка по урону за прошлую неделю (из снимка ПОСЛЕ — там итог недели),
  // самоцветы до/после, неделя в ranks.json (сменилась = выдача сработала), журнал выдач (с 15.12)
  const WB_PRIZE = [500, 300, 150];
  const mskWeek = (t) => Math.floor((t + 3 * 36e5 - Date.UTC(2024, 0, 1)) / (7 * 864e5));
  r.post('/wbAudit', aact(async () => {
    const list = (await store.listSnapshots()).filter((x) => x.kind === 'hour' || x.kind === 'day' || x.kind === 'manual').sort((a, b) => new Date(a.at) - new Date(b.at));
    if (!list.length) return { error: 'В базе нет снимков' };
    const cache = new Map();
    const load = async (id) => {
      if (!cache.has(id)) { const buf = await store.getSnapshot(id); const j = buf ? JSON.parse(require('zlib').gunzipSync(buf).toString('utf8')) : null; cache.set(id, j ? j.docs || {} : null); }
      return cache.get(id);
    };
    const out = [];
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i], ta = new Date(a.at).getTime(), tb = new Date(b.at).getTime();
      if (mskWeek(ta) === mskWeek(tb)) continue;
      const prev = mskWeek(tb) - 1, A = await load(a.id), B = await load(b.id);
      if (!A || !B) continue;
      const PA = A['players.json'] || {}, PB = B['players.json'] || {};
      const dmg = new Map();
      for (const P of [PA, PB]) for (const [uid, pr] of Object.entries(P)) if (pr.wbWeek && pr.wbWeek.w === prev) dmg.set(uid, Math.max(dmg.get(uid) || 0, pr.wbWeek.dmg || 0));
      const top = [...dmg.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3);
      const boundary = (prev + 1) * 7 * 864e5 + Date.UTC(2024, 0, 1) - 3 * 36e5;
      const rk = B['ranks.json'] || null;
      out.push({ boundary, before: { id: a.id, at: a.at }, after: { id: b.id, at: b.at }, ranksWeek: rk ? rk.week : null, newWeek: prev + 1,
        rows: top.map(([uid, v], k) => {
          const pa = PA[uid] || {}, pb = PB[uid] || {}, d = Math.round((pb.gems || 0) - (pa.gems || 0)), seen = pb.lastSeen || 0;
          const verdict = d >= WB_PRIZE[k] ? 'ok' : seen < boundary ? 'no' : 'unknown';
          return { place: k + 1, uid, name: pb.name || pa.name || uid, dmg: v, prize: WB_PRIZE[k], gemsBefore: Math.round(pa.gems || 0), gemsAfter: Math.round(pb.gems || 0), delta: d, seen, verdict };
        }) });
    }
    const paid = (ctx.wbPrizeLog ? ctx.wbPrizeLog() : []);
    return { weeks: out, paid, first: list[0].at };
  }));
  // ---------- Компенсация отката ----------
  // Сбой сохранения: часть профилей не записывалась в базу, после перезапуска игра загрузила старые данные.
  // Снимки пишутся из памяти, поэтому снимок ДО перезапуска (A) хранит верный прогресс, а первый ПОСЛЕ (B) — то, что загрузилось.
  // Потеря = A − B. Она добавляется к ТЕКУЩЕМУ профилю письмом (вложения), прогресс после отката не трогается.
  const snapPlayers = async (id) => {
    const buf = await store.getSnapshot(Number(id));
    if (!buf) return null;
    const j = JSON.parse(require('zlib').gunzipSync(buf).toString('utf8'));
    return { at: j.at, pl: (j.docs || {})['players.json'] || {} };
  };
  const lsCache = new Map(); // id снимка → { at, ls: { uid: lastSeen } } — для поиска отката без повторного разбора
  const snapLs = async (id) => {
    if (lsCache.has(id)) return lsCache.get(id);
    const x = await snapPlayers(id); if (!x) return null;
    const v = { at: x.at, ls: Object.fromEntries(Object.entries(x.pl).map(([u, pr]) => [u, (pr && pr.lastSeen) || 0])) };
    lsCache.set(id, v); return v;
  };
  // Игрок «откатился»: в позднем снимке он был в игре раньше, чем в раннем (или пропал совсем)
  const rolled = (a, b) => (b === undefined ? a > 0 : b < a - 60000);
  r.post('/rbScan', aact(async () => {
    const list = (await store.listSnapshots()).sort((x, y) => x.id - y.id);
    const out = [];
    let prev = null;
    for (const s of list) {
      const cur = await snapLs(s.id);
      await new Promise((ok) => setImmediate(ok)); // не держим игровой цикл подряд
      if (prev && cur) {
        let n = 0; for (const [u, t] of Object.entries(prev.v.ls)) if (rolled(t, cur.ls[u])) n++;
        if (n) out.push({ a: prev.id, aAt: prev.v.at, b: s.id, bAt: cur.at, n });
      }
      if (cur) prev = { id: s.id, v: cur };
    }
    return { pairs: out.sort((x, y) => y.n - x.n), total: list.length };
  }));
  const acctOf = (pr) => {
    if (pr && pr.acct) return { level: pr.acct.level || 1, xp: pr.acct.xp || 0 };
    let best = { level: 1, xp: 0 };
    for (const c of Object.values((pr && pr.chars) || {})) if ((c.level || 1) > best.level || ((c.level || 1) === best.level && (c.xp || 0) > best.xp)) best = { level: c.level || 1, xp: c.xp || 0 };
    return best;
  };
  const totXp = (a) => { let t = a.xp || 0; for (let l = 1; l < a.level; l++) t += ctx.xpForLevel(l); return t; };
  const addLv = (a, n) => { let { level, xp } = a; xp += n; while (level < ctx.MOBX.MAX_LEVEL && xp >= ctx.xpForLevel(level)) { xp -= ctx.xpForLevel(level); level++; } return level; };
  // itemsMode: 'wiped' — вещи только тем, чей профиль не сохранился вовсе (после отката 1 уровень или пропал), 'none' — без вещей, 'all' — всем.
  // Вещи остальным не возвращаем: между снимком «до» и перезапуском игрок мог их разобрать, слить или продать в ТД (GRAM откат не трогал)
  async function rbCompute(a, b, itemsMode = 'wiped') {
    a = Number(a); b = Number(b);
    if (!(a > 0 && b > a)) return { error: 'Снимок «до» должен быть раньше снимка «после»' };
    const A = await snapPlayers(a), B = await snapPlayers(b);
    if (!A || !B) return { error: 'Снимок не найден (старые снимки удаляются по сроку)' };
    const key = `${a}-${b}`, list = [];
    for (const [uid, pa] of Object.entries(A.pl)) {
      const pb = B.pl[uid], cur = ctx.profiles[uid];
      if (!pa || !cur || !rolled(pa.lastSeen || 0, pb ? pb.lastSeen || 0 : undefined)) continue;
      const done = !!((cur.rbDone || {})[key]);
      const accA = acctOf(pa), accB = pb ? acctOf(pb) : { level: 1, xp: 0 }, accNow = acctOf(cur);
      const xp = Math.max(0, totXp(accA) - totXp(accB));
      const num = (k) => Math.max(0, Math.round(((pa[k] || 0) - ((pb && pb[k]) || 0))));
      const mats = {};
      for (const [id, n] of Object.entries(pa.mats || {})) { const d = (n || 0) - (((pb && pb.mats) || {})[id] || 0); if (d > 0 && I.MATS[id]) mats[id] = d; }
      const had = new Set([...((pb && pb.items) || []), ...(cur.items || [])].map((i) => i.id));
      const wiped = !pb || accB.level <= 1, giveItems = itemsMode === 'all' || (itemsMode === 'wiped' && wiped);
      const items = giveItems ? (pa.items || []).filter((i) => i && i.id && !had.has(i.id)).map((i) => JSON.parse(JSON.stringify(i))) : [];
      const heroes = (pa.heroes || []).filter((h) => C.HEROES[h] && !((pb && pb.heroes) || []).includes(h) && !(cur.heroes || []).includes(h));
      const c = { uid, name: cur.name || pa.name || uid, done, lvA: accA.level, lvB: accB.level, lvNow: accNow.level, lvAfter: addLv(accNow, xp), xp,
        gold: num('gold'), gems: num('gems'), spins: num('paidSpins'), itemSpins: num('itemSpins'), mats, items, heroes };
      if (c.xp || c.gold || c.gems || c.spins || c.itemSpins || Object.keys(mats).length || items.length || heroes.length) list.push(c);
    }
    list.sort((x, y) => y.xp - x.xp);
    return { key, aAt: A.at, bAt: B.at, list };
  }
  const rbView = (c) => ({ ...c, mats: Object.entries(c.mats).map(([id, n]) => `${I.MATS[id].icon || ''} ${I.MATS[id].name} ×${n}`), items: c.items.map((i) => { try { const w = I.itemView(i); return `${w.name} (${w.rarName || i.rar})`; } catch { return i.tpl || i.id; } }), heroes: c.heroes.map((h) => C.HEROES[h].name) });
  r.post('/rbPreview', aact(async (d) => {
    const x = await rbCompute(d.a, d.b, d.items); if (x.error) return x;
    const t = x.list.filter((c) => !c.done);
    return { aAt: x.aAt, bAt: x.bAt, n: t.length, done: x.list.length - t.length, sum: { xp: t.reduce((s, c) => s + c.xp, 0), gold: t.reduce((s, c) => s + c.gold, 0), gems: t.reduce((s, c) => s + c.gems, 0), items: t.reduce((s, c) => s + c.items.length, 0) }, list: x.list.slice(0, 300).map(rbView) };
  }));
  r.post('/rbApply', aact(async (d, req) => {
    if (d.confirm !== 'КОМПЕНСАЦИЯ') return { error: 'Нужно подтверждение' };
    const x = await rbCompute(d.a, d.b, d.items); if (x.error) return x;
    const date = new Date(x.bAt).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit' });
    let n = 0;
    for (const c of x.list) {
      if (c.done) continue;
      const pr = ctx.profiles[c.uid]; if (!pr) continue;
      (pr.rbDone ??= {})[x.key] = Date.now(); // второй раз по той же паре снимков не выдаём
      const parts = []; for (let i = 0; i < c.items.length; i += 5) parts.push(c.items.slice(i, i + 5));
      if (!parts.length) parts.push([]);
      parts.forEach((items, i) => ctx.mail.system(c.uid, { fromName: '🎖️ Команда Mystic Horizon', keep: 1,
        title: `🩹 Компенсация за сбой сохранения${parts.length > 1 ? ` (${i + 1}/${parts.length})` : ''}`,
        text: i ? 'Продолжение: потерянные вещи.' : `При сбое сохранения ${date} часть вашего прогресса не записалась. Возвращаем потерянное — заберите вложения. Ваш прогресс после сбоя остаётся. Спасибо за терпение!`,
        items, ...(i ? {} : { xp: c.xp, gold: c.gold, gems: c.gems, spins: c.spins, itemSpins: c.itemSpins, mats: c.mats, heroes: c.heroes }) }));
      try { ctx.notifyUid(c.uid, '🩹 Вам пришла компенсация за сбой сохранения — загляните на почту'); } catch { /* уведомление — не главное */ }
      n++;
    }
    ctx.saveProfiles();
    log('admin', `${req.admin}: компенсация отката (снимки №${d.a} → №${d.b}) — ${n} игрокам`);
    return { text: `Компенсация отправлена ${n} игрокам письмами` };
  }));
  r.post('/snapPlayer', aact(async (d) => {
    if (!ctx.profiles[d.uid]) return { error: 'Игрок не найден' };
    const x = await snapProfile(d.id, String(d.uid));
    if (x.error) return x;
    return { at: x.at, snap: profSum(x.pr), now: profSum(ctx.profiles[d.uid]) };
  }));
  // 19.12: вернуть игроку вещи, пропавшие после снимка (смерть в опасном данже по ошибке и т. п.) — точные копии с заточкой и
  // характеристиками, письмами. Только те, которых нет ни у него, ни у других игроков. sack — ещё и материалы мешка добычи из снимка
  r.post('/snapItems', aact(async (d, req) => {
    const uid = String(d.uid || ''), cur = ctx.profiles[uid];
    if (!cur) return { error: 'Игрок не найден' };
    const x = await snapProfile(d.id, uid);
    if (x.error) return x;
    const own = new Set();
    for (const pr of Object.values(ctx.profiles)) for (const it of (pr && pr.items) || []) if (it && it.id) own.add(it.id);
    for (const pr of Object.values(ctx.profiles)) for (const m of (pr && pr.mail) || []) for (const it of m.items || []) if (it && it.id) own.add(it.id);
    const items = (x.pr.items || []).filter((it) => it && it.id && !own.has(it.id)).map((it) => { const c = JSON.parse(JSON.stringify(it)); delete c.sack; delete c.loc; return c; });
    const mats = {};
    if (d.sack) for (const [id, n] of Object.entries(x.pr.sackMats || {})) if (I.MATS[id] && n > 0) mats[id] = Math.round(n);
    const view = { items: items.map((i) => { try { const w = I.itemView(i); return `${w.name} (${(I.ITEM_RARITIES[i.rar] || {}).name || i.rar})`; } catch { return i.id; } }),
      mats: Object.entries(mats).map(([id, n]) => `${I.MATS[id].icon || ''} ${I.MATS[id].name} ×${n}`) };
    if (!d.apply) return { at: x.at, ...view };
    if (d.confirm !== 'ВЕРНУТЬ ВЕЩИ') return { error: 'Нужно подтверждение' };
    if (!items.length && !Object.keys(mats).length) return { error: 'Возвращать нечего' };
    const text = String(d.text || 'Возвращаем вещи, потерянные из-за ошибки игры. Извините за неудобства!').slice(0, 300);
    for (let i = 0; i === 0 || i < items.length; i += 5) ctx.mail.system(uid, { fromName: '🎖️ Команда Mystic Horizon', keep: 1, title: `🩹 Возврат потерянного${items.length > 5 ? ` (${i / 5 + 1}/${Math.ceil(items.length / 5)})` : ''}`,
      text: i ? 'Продолжение: потерянные вещи.' : text, items: items.slice(i, i + 5), ...(i ? {} : { mats }) });
    try { ctx.notifyUid(uid, '🩹 Вам пришёл возврат потерянных вещей — загляните на почту'); } catch { /* уведомление — не главное */ }
    ctx.saveProfiles();
    log('admin', `${req.admin}: ${uid} — возврат из снимка №${d.id}: ${items.length} вещ., материалов ${Object.keys(mats).length} видов`);
    return { text: `Отправлено письмами: ${items.length} вещ.${Object.keys(mats).length ? ', материалы мешка' : ''}` };
  }));
  r.post('/restorePlayer', aact(async (d, req) => {
    if (d.confirm !== 'ВЕРНУТЬ') return { error: 'Нужно подтверждение' };
    const uid = String(d.uid || '');
    if (!ctx.profiles[uid]) return { error: 'Игрок не найден' };
    const x = await snapProfile(d.id, uid);
    if (x.error) return x;
    kick(uid, 'Ваш прогресс восстановлен администратором, войдите заново');
    ctx.profiles[uid] = x.pr;
    ctx.getProfile(uid);
    log('admin', `${req.admin}: ${uid} — профиль возвращён из снимка №${d.id}`);
    return { text: `Профиль возвращён из снимка №${d.id}`, player: playerView(uid) };
  }));
  r.post('/rawSave', act((d) => {
    if (!ctx.profiles[d.uid]) return { error: 'Игрок не найден' };
    if (!d.json || typeof d.json !== 'object' || Array.isArray(d.json)) return { error: 'Нужен JSON-объект' };
    kick(d.uid, 'Профиль изменён администратором, войдите заново');
    ctx.profiles[d.uid] = d.json;
    ctx.getProfile(d.uid);
    return { text: 'Профиль сохранён', player: playerView(d.uid) };
  }, (d) => `${d.uid} · ручная правка профиля`));
  r.post('/broadcast', act((d) => {
    const text = String(d.text || '').trim().slice(0, 300);
    if (!text) return { error: 'Пустое сообщение' };
    if (ctx.evCast) ctx.evCast({ ev: 'admin', title: '📢 Объявление', text }); else ctx.io.emit('chat', { sys: true, text: `📢 ${text}` }); // в ленту «Событий» — видно и тем, кто зайдёт позже
    return { text: 'Объявление отправлено' };
  }, (d) => `объявление «${String(d.text || '').slice(0, 60)}»`));
  let botcastFn = null;
  r.post('/botcast', act((d) => {
    const text = String(d.text || '').trim().slice(0, 1000);
    if (!text) return { error: 'Пустое сообщение' };
    if (!botcastFn) return { error: 'Рассылка недоступна' };
    return botcastFn(text, !!d.test);
  }, (d) => `рассылка ботом${d.test ? ' (проба)' : ''} «${String(d.text || '').slice(0, 60)}»`));
  // Опрос игроков (server/poll.js)
  r.post('/poll', act(() => (ctx.poll ? ctx.poll().admin() : { error: 'Опросы недоступны' })));
  r.post('/pollSet', act((d) => ctx.poll().set(d), (d) => `опрос «${String(d.q || '').slice(0, 60)}»`));
  r.post('/pollStop', act(() => ctx.poll().stop(), () => 'опрос остановлен'));
  r.post('/spawn', act(spawn, (d) => `монстр ${d.type}`));
  r.post('/siegeNow', act(() => { ctx.Castle.startSiege(); return { text: 'Осада начата' }; }, () => 'осада замков'));
  r.post('/clearZone', act((d) => clearZone(d.zone), (d) => `очистка ${d.zone || 'всех зон'}`));
  r.post('/worldBoss', act((d) => {
    const st = ctx.D.wbState[d.town];
    if (!st) return { error: 'Нет такого города' };
    if (d.kill) {
      const b = st.bossId && ctx.monsters.get(st.bossId);
      if (!b) return { error: 'Босса сейчас нет' };
      ctx.monsters.delete(b.id); st.bossId = null; st.nextAt = ctx.D.nextWbAt(Date.now());
      return { text: 'Мировой босс удалён' };
    }
    if (st.bossId && ctx.monsters.get(st.bossId)) return { error: 'Босс уже в мире' };
    st.nextAt = 0;
    return { text: 'Мировой босс появится через секунду' };
  }, (d) => `мировой босс ${d.town}${d.kill ? ' (удалить)' : ''}`));
  r.post('/dungeonBosses', act(() => ({ text: `Боссы появились в данжах: ${ctx.D.summonHallBosses()}; полубоссы — во всех` }), () => 'боссы данжей сейчас'));
  // Длина уровней 50–59: сколько опыта на 50→60 и сколько игроки 45+ набрали вчера (замер для настройки)
  function xpInfo() {
    const mskD = (t) => new Date(t + 3 * 36e5).toISOString().slice(0, 10), yd = mskD(Date.now() - 864e5);
    let need = 0; for (let L = 50; L < 60; L++) need += MOBX.XP_NEED(L);
    const v = [];
    for (const pr of Object.values(ctx.profiles || {})) {
      const x = pr && pr.xpDay; if (!x) continue;
      const n = x.d === yd ? x.n : x.yd === yd ? x.y : 0;
      if (n > 0 && Math.max(0, ...Object.values(pr.chars || {}).map((c) => (c && c.level) || 0)) >= 45) v.push(n);
    }
    v.sort((a, b) => a - b);
    const q = (f) => (v.length ? v[Math.min(v.length - 1, Math.floor(v.length * f))] : 0);
    return { need, k: MOBX.xpHi(), n: v.length, med: q(0.5), top: q(0.9), max: v.length ? v[v.length - 1] : 0 };
  }
  r.post('/settings', act((d) => {
    if (d.set) {
      for (const k of ['xpMult', 'goldMult', 'dropMult']) if (d.set[k] !== undefined) settings[k] = num(d.set[k], 0, 100, 1);
      if (d.set.xpHiM !== undefined) { settings.xpHiM = num(d.set.xpHiM, 1, 100000, 1200); MOBX.setXpHi(settings.xpHiM); } // запас опыта 50→60, млн
      for (const k of ['freeSpins', 'maintenance', 'zbt', 'bal2', 'perfMode']) if (d.set[k] !== undefined) settings[k] = !!d.set[k];
      if (d.set.maxOnline !== undefined) settings.maxOnline = num(d.set.maxOnline, 0, 5000, 0); // 0 — без предела
      if (d.set.motd !== undefined) settings.motd = String(d.set.motd).slice(0, 300);
      // Канал и чат игры: @имя, t.me/имя или https://t.me/… → https://t.me/…
      const tme = (v) => { const m = String(v || '').trim().match(/^(?:https?:\/\/)?(?:t\.me\/|@)?([A-Za-z0-9_+\/-]{4,64})$/); return m ? `https://t.me/${m[1]}` : ''; };
      for (const k of ['channel', 'chat', 'bugChat']) if (d.set[k] !== undefined) settings[k] = tme(d.set[k]);
      for (const k of ['spChannel', 'spChat', 'spBug']) if (d.set[k] !== undefined) settings[k] = num(d.set[k], 0, 1000, 0);
      if (d.set.gemX2 === true) settings.gemX2At = Date.now(); // 31.12: снова ×2 на первую покупку каждой пачки самоцветов
      if (d.set.nbGram !== undefined) settings.nbGram = num(d.set.nbGram, 0, 10, 1); // бонус новичка за 20 уровень, GRAM (0 — выключен)
      // Особые задания партнёров/блогеров: «Название | описание | ссылка | самоцветы» (до 10, награда 1–500)
      if (d.set.special !== undefined) {
        const url = (v) => { v = String(v || '').trim(); if (/^https:\/\/[^\s<>"']{4,300}$/.test(v)) return v; return tme(v); };
        // Доп. поля с метками в любом порядке после самоцветов: «img: картинка», «api: адрес проверки с {id}», «key: ключ API» (key: *** — оставить старый)
        const oldKey = new Map((settings.special || []).filter((x) => x.key).map((x) => [x.url, x.key]));
        settings.special = String(d.set.special).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((a) => a[0])
          .map((all) => {
            const tag = {}, a = [];
            for (const x of all) { const m = /^(img|api|key):\s*(.*)$/i.exec(x); if (m) tag[m[1].toLowerCase()] = m[2].trim(); else a.push(x); }
            if (a.length < 3) return null;
            const g = a.length >= 4 ? a[3] : a[2], u = url(a.length >= 4 ? a[2] : a[1]);
            const o = { name: a[0].slice(0, 50), desc: (a.length >= 4 ? a[1] : '').slice(0, 90), url: u, gems: num(g, 1, 500, 0) };
            if (/^https:\/\/[^\s<>"']{4,300}$/.test(tag.img || '')) o.img = tag.img;
            if (/^https:\/\/[^\s<>"']{4,400}$/.test(tag.api || '') && (tag.api || '').includes('{id}')) {
              o.api = tag.api;
              const k = tag.key === '***' ? oldKey.get(u) : tag.key;
              if (k && /^[\x21-\x7e]{8,200}$/.test(k)) o.key = k;
            }
            return o;
          })
          .filter((x) => x && x.url && x.gems > 0).slice(0, 30); // 27.12: было 10
      }
      // Партнёры: строки «Название | описание | ссылка» (ссылка — @имя, t.me/… или https://…), до 12
      if (d.set.partners !== undefined) {
        const url = (v) => { v = String(v || '').trim(); if (/^https:\/\/[^\s<>"']{4,300}$/.test(v)) return v; return tme(v); };
        settings.partners = String(d.set.partners).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((a) => a[0])
          .map((a) => ({ name: a[0].slice(0, 40), desc: (a.length > 2 ? a[1] : '').slice(0, 90), url: url(a.length > 2 ? a[2] : a[1]) })).filter((x) => x.url).slice(0, 12);
      }
      // API партнёров (проверка заданий другой игры): строки «Название» — ключ и метка ссылки создаются сами; «Название | ключ | метка» — как есть
      if (d.set.partnerApi !== undefined) {
        const rnd = (n) => require('crypto').randomBytes(n).toString('hex');
        const old = new Map((settings.partnerApi || []).map((x) => [x.key, x]));
        const taken = new Set(); // одна utm-метка — у одного партнёра
        settings.partnerApi = String(d.set.partnerApi).split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((a) => a[0]).slice(0, 20)
          .map((a) => { const key = /^[a-f0-9]{32,64}$/.test(a[1] || '') ? a[1] : rnd(24), code = /^p_[a-z0-9]{4,20}$/.test(a[2] || '') ? a[2] : 'p_' + rnd(4);
            // 4-е поле — utm-метки через запятую (onegift, nyanrace или utm_onegift); 5-е — Telegram ID тех, кому бот покажет /stats
            const utms = String(a[3] || '').split(',').map((x) => x.trim()).map((x) => x.toLowerCase().replace(/^utm_/, '')).filter((x) => /^[a-z0-9_-]{1,40}$/.test(x) && !taken.has(x)).slice(0, 50);
            utms.forEach((x) => taken.add(x));
            const tg = String(a[4] || '').split(/[\s,]+/).filter((x) => /^\d{3,15}$/.test(x)).slice(0, 10);
            return { name: a[0].slice(0, 40), key, code, utms, tg, n: (old.get(key) || {}).n || 0 }; });
      }
      if (d.set.openAt !== undefined) settings.openAt = Math.max(0, Number(d.set.openAt) || 0);
      if (d.set.releaseAt !== undefined && !settings.zbtReleased) { settings.releaseAt = Math.max(0, Number(d.set.releaseAt) || 0); settings.relRem = {}; } // новая дата — напоминания заново
      if (d.set.releaseAuto !== undefined) settings.releaseAuto = !!d.set.releaseAuto;
      if (d.set.onlineMin !== undefined) settings.onlineMin = num(d.set.onlineMin, 0, 100000, 20);
      if (d.set.brk !== undefined) {
        const b = d.set.brk;
        settings.brk = b && Number(b.at) > Date.now() - 6 * 3600e3 ? { at: Number(b.at), min: num(b.min, 1, 600, 15), warned: [] } : null;
        if (!settings.brk && settings.maintenance && settings.brkAuto) { settings.maintenance = false; settings.brkAuto = false; } // отмена идущего перерыва
      }
      saveSettings();
      if (d.set.maintenance) for (const p of [...ctx.players.values()]) if (!(ctx.getProfile(p.uid).test || {}).tester) { p.socket.emit('error_msg', 'Технические работы, зайдите позже'); p.socket.disconnect(true); }
      return { text: 'Настройки сохранены', settings, xpInfo: xpInfo() };
    }
    return { settings, xpInfo: xpInfo() };
  }, () => 'настройки'));
  r.post('/log', act(() => ({ log: journal.slice(-300).reverse(), errors: errors.slice(-100).reverse() })));
  r.post('/save', act(() => ({ text: 'Данные записаны на диск' }), () => 'сохранение'));

  // Администратор ли этот игрок (Telegram ID в ADMIN_TG_IDS) — для кнопки админки в лобби
  const isAdminUid = (uid) => String(uid).startsWith('tg') && TG_IDS.includes(String(uid).slice(2));
  return { router: r, settings, saveSettings, log, ctx, isAdminUid, download, setAlert: (fn) => { alertFn = fn; }, setSendFile: (fn) => { sendFileFn = fn; }, setRefund: (fn) => { refundFn = fn; }, setWipe: (fn) => { wipeFn = fn; }, setZbtTest: (fn) => { zbtTestFn = fn; }, setBotcast: (fn) => { botcastFn = fn; }, runWipe: (keep, release) => runWipe(keep, release), botcast: (text) => (botcastFn ? botcastFn(text) : { error: 'нет бота' }) };
};
