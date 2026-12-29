// Опрос игроков (28.12): администратор задаёт вопрос и варианты в админке; голос — один на аккаунт, с 5 уровня,
// за голос — 20 💎. Голоса — в poll.json (по опросам), итоги — в админке: всего, платившие / нет, по уровням.
module.exports = function createPoll({ store, getProfile, lvlOf }) {
  const GEMS = 20, MIN_LV = 5;
  const st = store.readJSON('poll.json', null) || { cur: null, votes: {}, past: [] };
  const save = () => { try { store.writeJSON('poll.json', st); } catch (e) { console.error('poll save', e.message); } };
  const live = () => (st.cur && st.cur.until > Date.now() && !st.cur.stopped ? st.cur : null);
  function view(uid) {
    const c = live();
    if (!c) return null;
    const v = (st.votes[c.id] || {})[uid] || null;
    return { id: c.id, q: c.q, opts: c.opts, multi: c.multi, until: c.until, gems: GEMS, minLv: MIN_LV, voted: v };
  }
  function vote(uid, d) {
    const c = live(), pr = getProfile(uid);
    if (!c || d.id !== c.id) return { error: 'Опрос уже закончился' };
    if (!/^tg\d+$/.test(uid)) return { error: 'Голосовать можно в игре через Telegram' };
    if (lvlOf(pr) < MIN_LV) return { error: `Голосовать можно с ${MIN_LV} уровня` };
    const V = (st.votes[c.id] ??= {});
    if (V[uid]) return { error: 'Вы уже проголосовали' };
    let pick = [...new Set((Array.isArray(d.pick) ? d.pick : [d.pick]).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < c.opts.length);
    if (!c.multi) pick = pick.slice(0, 1);
    if (!pick.length) return { error: 'Выберите вариант' };
    V[uid] = pick; save();
    pr.gems = (pr.gems || 0) + GEMS;
    return { toast: `🗳 Спасибо за голос! +${GEMS} 💎`, voted: pick };
  }
  // Админка
  function results(c = st.cur) {
    if (!c) return null;
    const V = st.votes[c.id] || {}, n = c.opts.map(() => ({ all: 0, pay: 0, free: 0, lo: 0, hi: 0 }));
    let voters = 0, pay = 0;
    for (const [uid, pick] of Object.entries(V)) {
      const pr = getProfile(uid), paid = (pr.donStars || 0) > 0, lv = lvlOf(pr);
      voters++; if (paid) pay++;
      for (const i of pick) { const x = n[i]; if (!x) continue; x.all++; x[paid ? 'pay' : 'free']++; x[lv >= 30 ? 'hi' : 'lo']++; }
    }
    return { id: c.id, q: c.q, opts: c.opts, multi: c.multi, until: c.until, stopped: !!c.stopped || c.until <= Date.now(), voters, pay, n };
  }
  function set(d) {
    const q = String(d.q || '').trim().slice(0, 200), opts = String(d.opts || '').split('\n').map((s) => s.trim().slice(0, 100)).filter(Boolean).slice(0, 8);
    if (!q) return { error: 'Напишите вопрос' };
    if (opts.length < 2) return { error: 'Нужно хотя бы 2 варианта — по одному на строку' };
    const days = Math.max(1, Math.min(30, Number(d.days) || 3));
    if (live()) { const r = results(); st.past.unshift(r); st.past.length = Math.min(st.past.length, 10); }
    st.cur = { id: 'p' + Date.now().toString(36), q, opts, multi: !!d.multi, until: Date.now() + days * 864e5 };
    save();
    return { text: `Опрос запущен на ${days} дн.` };
  }
  function stop() {
    if (!live()) return { error: 'Нет идущего опроса' };
    st.cur.stopped = true; st.past.unshift(results()); st.past.length = Math.min(st.past.length, 10); save();
    return { text: 'Опрос остановлен' };
  }
  const admin = () => ({ cur: results(), live: !!live(), past: st.past.filter((r) => !st.cur || r.id !== st.cur.id).slice(0, 5) });
  return { view, vote, set, stop, admin, GEMS, MIN_LV };
};
