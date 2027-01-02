// Уведомления в Telegram от бота игры: только игрокам из Telegram, которые сейчас НЕ в игре.
// Каждый вид — со своей паузой (не чаще), плюс общий предел в сутки; отправка очередью не быстрее ~15 сообщений в секунду
// (ограничение Telegram — 30/с). Отключить: Настройки → «Уведомления в Telegram» или команда боту /notify.
const KINDS = {
  wb: 20 * 3600e3, // мировой босс через 15 минут (раз в день)
  krampus: 10 * 3600e3, // Крампус появился (Новый год)
  roy: 3 * 3600e3, // общая арена на выбывание: запись открыта (17:00 и 22:00 МСК)
  gl: 2 * 864e5, // GRAM-лига: новая неделя (пн) и последний день записи (сб)
  login: 20 * 3600e3, // не прервите серию входов
  notify: 5 * 60e3, // личное: лот продан, исключили из клана и т. п.
  clan: 6 * 3600e3, // клановое задание выполнено
  event: 12 * 3600e3, // начался ивент (не чаще раза в 12 ч)
  remind: 20 * 3600e3, // ежедневное напоминание об ивенте с призом GRAM (вид remind:<ивент> — у каждого ивента своя пауза)
  nb1: 30 * 864e5, nb3: 30 * 864e5, // новичкам: через сутки и через 3 дня без игры (по разу за отсутствие — index.js)
  lotDay: 6 * 864e5, // лотерея: сегодня розыгрыш (раз в неделю, только тем, кто уже участвовал)
  back: 30 * 864e5, // 27.12: не заходил 3+ дня (до 60) — личный призыв с подарком, раз в 30 дней
  passNew: 30 * 864e5, trialEnd: 864e5, // 2.01: новый сезон орденов — купить заново (раз в сезон)
  subEnd: 20 * 3600e3, // 31.12: подписка или карта месяца кончается через сутки
  comeback: 7 * 864e5, // не заходил сутки — позвать (+50 💎 за возвращение), не чаще раза в неделю
};
const DAY_MAX = 6, ACTIVE_DAYS = 14;
const translate = require('./tr');

module.exports = function createPush({ getBot, profiles, isOnline, webAppUrl, save, allowed = () => true }) {
  const queue = [];
  const day = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  function can(uid, kind) {
    if (!uid.startsWith('tg') || isOnline(uid) || !allowed(uid)) return false;
    const pr = profiles()[uid];
    if (!pr || pr.notifyOff || pr.pushBlocked) return false;
    const P = (pr.push ??= { at: {}, day: '', n: 0 });
    if (P.day !== day()) { P.day = day(); P.n = 0; }
    if (kind === 'af' || kind === 'lot') return true; // lot — выигрыш в лотерее (раз в неделю): всегда // отчёт автобоя без игрока (погиб, время кончилось) — всегда, вне паузы и дневного предела (10.12)
    if (P.n >= DAY_MAX || Date.now() - (P.at[kind] || 0) < (KINDS[kind] ?? KINDS[kind.split(':')[0]] ?? 0)) return false;
    return true;
  }
  function send(uid, kind, text) {
    if (!getBot() || !can(uid, kind)) return false;
    const pr = profiles()[uid], P = pr.push;
    if (kind !== 'af' && kind !== 'lot') { P.at[kind] = Date.now(); P.n += 1; } // отчёт автобоя не съедает дневной предел
    queue.push({ uid, text: String(text).split('\n').map((l) => translate(pr.lang, l)).join('\n'), btn: translate(pr.lang, '⚔️ Играть') }); // на языке, который игрок выбрал в игре
    return true;
  }
  // Всем, кто играл за последние 2 недели (filter(pr) — например, по уровню героя)
  function sendAll(kind, text, filter = () => true) {
    const since = Date.now() - ACTIVE_DAYS * 864e5;
    let n = 0;
    for (const [uid, pr] of Object.entries(profiles())) if ((pr.lastSeen || 0) > since && filter(pr) && send(uid, kind, text)) n++;
    return n;
  }
  setInterval(() => {
    const bot = getBot();
    if (!bot) { queue.length = 0; return; }
    for (const m of queue.splice(0, 15)) {
      const url = webAppUrl();
      bot.telegram.sendMessage(m.uid.slice(2), m.text, url ? { reply_markup: { inline_keyboard: [[{ text: m.btn || '⚔️ Играть', web_app: { url } }]] } } : {})
        .catch((e) => {
          // Бот заблокирован или чат удалён — больше не пишем этому игроку
          if (e && (e.code === 403 || /blocked|deactivated|chat not found/i.test(e.message || ''))) { const pr = profiles()[m.uid]; if (pr) { pr.pushBlocked = true; save(); } }
          // Сбой сети до Telegram (обрыв соединения) — одна повторная попытка через минуту, без тревоги админу
          else if (!m.retry && /request to .* failed|ECONNRESET|ETIMEDOUT|socket hang up|EAI_AGAIN/i.test((e && e.message) || '')) { m.retry = 1; setTimeout(() => queue.push(m), 60e3); }
          else if (m.retry) console.warn('push: не отправлено после повтора —', e && e.message);
          else console.error('push', e && e.message);
        });
    }
  }, 1000);
  return { send, sendAll, KINDS };
};
