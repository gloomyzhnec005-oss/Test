// Особые задания: подписаться на канал игры, вступить в чат, заглянуть к партнёрам/блогерам → самоцветы, один раз на аккаунт.
// Канал и чат — из админки (Настройки → «Канал и чат игры», награда — там же). Партнёрские задания — строки
// «Название | описание | ссылка | самоцветы» (Настройки → «Особые задания»).
// Проверка: если ссылка — публичный t.me/имя, бот спрашивает Telegram (getChatMember), подписан ли игрок.
// Для каналов это работает, когда бот — администратор канала; для чатов — когда бот в чате. Если Telegram ответить
// не может (бот не админ, ссылка-приглашение), награда выдаётся через 15 с после перехода по ссылке — «на честность».
// Только для аккаунтов Telegram (у гостей подписку не проверить).
const crypto = require('crypto');

module.exports = ({ S, getProfile, botToken, save, passTier }) => {
  const HONOR_MS = 15e3;
  const pid = (url) => 'p_' + crypto.createHash('md5').update(url).digest('hex').slice(0, 8);
  function list() {
    const out = [];
    if (S.channel && S.spChannel > 0) out.push({ id: 'channel', icon: '📢', name: 'Подпишитесь на канал игры', desc: 'Новости, мировые боссы, подарки — не пропустите', url: S.channel, gems: S.spChannel });
    if (S.chat && S.spChat > 0) out.push({ id: 'chat', icon: '💬', name: 'Вступите в чат игроков', desc: 'Советы, поиск группы, общение', url: S.chat, gems: S.spChat });
    if (S.bugChat && S.spBug > 0) out.push({ id: 'bug', icon: '💬', name: 'Вступите в чат замечаний', desc: 'Сообщайте об ошибках и неисправностях — так игра станет лучше', url: S.bugChat, gems: S.spBug });
    for (const x of S.special || []) out.push({ id: pid(x.url), icon: '⭐', name: x.name, desc: x.desc || '', url: x.url, gems: x.gems, img: x.img || '', api: x.api || '', key: x.key || '' });
    return out;
  }
  const state = (pr) => (pr.special ??= {});
  const tgId = (uid) => (/^tg\d+$/.test(uid) ? uid.slice(2) : null);
  const tmeName = (url) => { const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{4,64})(?:[/?]|$)/.exec(url || ''); return m && !/^(joinchat|addlist|share|proxy)$/i.test(m[1]) ? m[1] : null; };
  // Аватар по ссылке t.me/имя: картинка og:image со страницы t.me, кэш на сутки
  const avaCache = new Map();
  async function avatar(id) {
    const t = list().find((x) => x.id === id), name = t && tmeName(t.url);
    if (!name) return null;
    const c = avaCache.get(name);
    if (c && Date.now() - c.at < 864e5) return c.img;
    let img = null;
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
      const html = await (await fetch(`https://t.me/${name}`, { signal: ctl.signal })).text();
      const m = /<meta property="og:image" content="(https:\/\/[^"]+)"/.exec(html);
      if (m && !/t_logo|telegram_logo/i.test(m[1])) {
        const r = await fetch(m[1].replace(/&amp;/g, '&'), { signal: ctl.signal });
        const type = r.headers.get('content-type') || '';
        const buf = Buffer.from(await r.arrayBuffer());
        if (r.ok && /^image\//.test(type) && buf.length < 600e3) img = { type, buf };
      }
      clearTimeout(tm);
    } catch (e) { console.warn('special avatar', name, e.message); }
    avaCache.set(name, { at: Date.now() - (img ? 0 : 864e5 - 30 * 60e3), img }); // нет картинки — повторим через 30 мин
    return img;
  }
  const handle = (url) => { const m = /^https:\/\/t\.me\/([A-Za-z0-9_]{4,64})\/?$/.exec(url || ''); return m ? '@' + m[1] : null; };
  // true — подписан, false — нет, null — Telegram проверить не может
  async function member(url, id) {
    const chat = handle(url);
    if (!chat || !botToken) return null;
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(chat)}&user_id=${id}`, { signal: ctl.signal });
      clearTimeout(tm);
      const j = await r.json();
      if (!j.ok) return null; // бот не админ канала / не в чате — проверить нельзя
      const st = j.result && j.result.status;
      return st === 'creator' || st === 'administrator' || st === 'member' || (st === 'restricted' && !!j.result.is_member);
    } catch { return null; }
  }
  function view(pr) {
    const s = state(pr);
    // Картинка: своя (img) или аватар канала/бота по ссылке t.me (сервер берёт его со страницы t.me и кэширует). Ключ API — никогда не уходит игроку
    return list().filter((t) => !(s[t.id] && s[t.id].hide && !s[t.id].done)).map((t) => ({ id: t.id, icon: t.icon, name: t.name, desc: t.desc, url: t.url, gems: t.gems, api: !!t.api,
      img: t.img || (tmeName(t.url) ? `/api/spava/${t.id}` : ''), done: !!(s[t.id] && s[t.id].done), went: !!(s[t.id] && s[t.id].go) }));
  }
  // Проверка у партнёра по API: { ok: true } — выполнено, { ok: false } — нет, null — не ответил
  async function apiDone(t, id) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(t.api.replace(/\{id\}/g, encodeURIComponent(id)), { headers: t.key ? { 'X-Api-Key': t.key, Accept: 'application/json' } : { Accept: 'application/json' }, signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) { console.warn('special api', t.name, r.status); return null; }
      const j = await r.json();
      return j && (j.done === true || j.completed === true || j.result === true);
    } catch (e) { console.warn('special api', t.name, e.message); return null; }
  }
  const pending = (pr) => view(pr).filter((t) => !t.done).length;
  async function act(p, d) {
    const pr = getProfile(p.uid), s = state(pr), id = String((d && d.id) || '');
    if (d.op === 'spList') return { special: view(pr) };
    const t = list().find((x) => x.id === id);
    if (!t) return { error: 'Задание не найдено' };
    if (s[id] && s[id].done) return { error: 'Награда уже получена', special: view(pr) };
    if (d.op === 'spHide' && passTier && !(passTier(pr) >= 1)) return { error: 'Скрывать задания можно с любым сезонным орденом' }; // 25.12: совет игрока — задания партнёров видны всем без ордена
    if (d.op === 'spHide') { s[id] = { ...(s[id] || {}), hide: Date.now() }; save(); return { special: view(pr) }; } // 24.12: не может выполнить — скрыть у себя
    if (d.op === 'spGo') { s[id] = { ...(s[id] || {}), go: Date.now() }; save(); return { special: view(pr) }; }
    if (d.op !== 'spClaim') return { error: 'Неизвестное действие' };
    const tid = tgId(p.uid);
    if (!tid) return { error: 'Особые задания доступны в игре через Telegram' };
    if (!s[id] || !s[id].go) return { error: 'Сначала перейдите по ссылке' };
    if (t.api) {
      const ok = await apiDone(t, tid);
      if (ok === null) return { error: 'Не удалось проверить у партнёра — попробуйте через минуту', special: view(pr) };
      if (!ok) return { error: 'Партнёр пока не видит выполнения — выполните задание по ссылке и нажмите снова', special: view(pr) };
      if (s[id].done) return { error: 'Награда уже получена', special: view(pr) };
      s[id].done = Date.now(); pr.gems = (pr.gems || 0) + t.gems; save();
      return { toast: `🎁 +${t.gems} 💎 — спасибо!`, special: view(pr), gems: pr.gems };
    }
    const ok = await member(t.url, tid);
    if (ok === false) return { error: t.id === 'chat' || t.id === 'bug' ? 'Вы ещё не в чате — вступите и нажмите снова' : 'Подписка не найдена — подпишитесь и нажмите снова', special: view(pr) };
    if (ok === null && Date.now() - s[id].go < HONOR_MS) return { error: 'Загляните по ссылке и вернитесь через несколько секунд', special: view(pr) };
    if (s[id].done) return { error: 'Награда уже получена', special: view(pr) }; // двойное нажатие во время проверки
    s[id].done = Date.now();
    pr.gems = (pr.gems || 0) + t.gems;
    save();
    return { toast: `🎁 +${t.gems} 💎 — спасибо!`, special: view(pr), gems: pr.gems };
  }
  return { act, view, pending, list, avatar };
};
