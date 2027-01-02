// Админ-панель: управление игроками, миром и настройками игры (API — server/admin.js)
(() => {
  const $ = (id) => document.getElementById(id);
  const tg = window.Telegram && Telegram.WebApp && Telegram.WebApp.initData ? Telegram.WebApp : null;
  if (tg) { tg.ready(); tg.expand(); }
  let key = '';
  try { key = localStorage.getItem('adminKey') || ''; } catch { /* приватный режим */ }
  let META = null, tab = 'overview', timer = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Что Telegram сообщил о посетителе (server/index.js → noteVisitor)
const PLAT = { ios: '📱 iPhone', android: '📱 Android', android_x: '📱 Android', tdesktop: '💻 Telegram Desktop', macos: '💻 macOS', weba: '🌐 Telegram Web', webk: '🌐 Telegram Web', web: '🌐 браузер', unigram: '💻 Unigram' };
const tgLine = (t) => [PLAT[t.plat] || t.plat || '', t.lang ? `язык ${t.lang}` : '', t.prem ? '⭐ Premium' : '', t.src ? `пришёл по ссылке «${t.src}»` : 'пришёл: напрямую в бота', t.firstAt ? `впервые ${new Date(t.firstAt).toLocaleString('ru-RU')}` : '', t.visits ? `заходов ${t.visits}` : ''].filter(Boolean).map((x) => esc(x)).join(' · ');
  const fmtNum = (n) => Number(n || 0).toLocaleString('ru-RU');
  const ago = (t) => {
    if (!t) return 'никогда';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'только что';
    if (s < 3600) return `${Math.round(s / 60)} мин назад`;
    if (s < 86400) return `${Math.round(s / 3600)} ч назад`;
    return `${Math.round(s / 86400)} дн назад`;
  };
  const dur = (sec) => `${Math.floor(sec / 3600)} ч ${Math.floor((sec % 3600) / 60)} мин`;

  function toast(text, bad) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(toast.tm);
    toast.tm = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  async function api(op, body = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers['x-admin-key'] = key;
    if (tg) headers['x-tg-init'] = tg.initData;
    let r;
    try { r = await fetch('/admin/api/' + op, { method: 'POST', headers, body: JSON.stringify(body) }); } catch { toast('Нет связи с сервером', true); return { error: 'net' }; }
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 429) { showLogin(data.error); return { error: data.error }; }
    if (data.error) toast(data.error, true);
    else if (data.text) toast(data.text);
    return data;
  }

  // ---------- Вход ----------
  function showLogin(err) {
    clearInterval(timer);
    $('app').classList.add('hidden');
    $('login').classList.remove('hidden');
    $('loginErr').textContent = err && key ? err : '';
  }
  async function enter() {
    const me = await api('me');
    if (!me.ok) return;
    $('login').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('via').textContent = `вход: ${me.via} · версия ${me.version}`;
    META = await api('meta');
    open(tab);
  }
  $('loginBtn').onclick = () => {
    key = $('pass').value.trim();
    try { localStorage.setItem('adminKey', key); } catch { /* приватный режим */ }
    enter();
  };
  $('pass').onkeydown = (e) => { if (e.key === 'Enter') $('loginBtn').click(); };
  $('logout').onclick = () => { key = ''; try { localStorage.removeItem('adminKey'); } catch { /* */ } showLogin(); };

  // ---------- Вкладки ----------
  $('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) open(b.dataset.tab); };
  function open(t) {
    tab = t;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('main > section').forEach((s) => s.classList.toggle('hidden', s.id !== 'tab-' + t));
    clearInterval(timer);
    ({ overview: drawOverview, players: drawPlayers, events: drawEvents, comm: drawComm, world: drawWorld, econ: drawEcon, stats: drawStats, gram: drawGram, settings: drawSettings, log: drawLog })[t]();
    if (t === 'overview') timer = setInterval(drawOverview, 4000);
  }

  // ---------- Сохранения ----------
  function storageCard(s) {
    if (!s) return '';
    const warn = !s.persistent
      ? '<p style="color:var(--red)"><b>⚠️ Нет постоянного диска: сохранения игроков сотрутся при следующем деплое!</b><br>Railway → сервис → Settings → Volumes → подключить Volume с путём <code>/app/data</code>.</p>'
      : '';
    const last = s.lastBackup ? new Date(s.lastBackup).toLocaleString('ru-RU') : 'ещё не было';
    if (s.db) return `<div class="card"><h3>💾 Сохранения · база Postgres ✅</h3>
      ${s.lastError ? `<p style="color:var(--red)">⚠️ Последняя ошибка записи: ${esc(s.lastError)}</p>` : ''}
      <div class="row"><span class="grow"><small class="muted">Игроков в базе: ${fmtNum(s.players)} · последняя запись: ${s.lastFlush ? new Date(s.lastFlush).toLocaleTimeString('ru-RU') : '—'} (${s.flushMs} мс)<br>
        Запись — раз в ~1,5 с и при остановке сервера. Снимки базы — каждый час (24 шт.) и раз в сутки (14 шт.), ежедневный — ещё и вам в Telegram.<br>
        Последний снимок: ${s.snap && s.snap.last ? new Date(s.snap.last).toLocaleString('ru-RU') : 'ещё не было'}${s.snap && s.snap.lastError ? ` · <b style="color:var(--red)">ошибка: ${esc(s.snap.lastError)}</b>` : ''}</small></span>
        <button class="btn small primary" data-snaps="1">Снимки и восстановление</button></div></div>`;
    const dbWarn = s.dbUrlSet ? `<p style="color:var(--red)"><b>⚠️ DATABASE_URL задан, но база не подключилась</b> — игра работает на файлах.${s.dbError ? `<br>Причина: <code>${esc(s.dbError)}</code>` : ''}</p>` : '';
    return `<div class="card"><h3>💾 Сохранения</h3>${warn}${dbWarn}
      <div class="row"><span class="grow"><small class="muted">Папка: ${esc(s.dir)}${s.persistent ? ' · постоянный диск ✅' : ''}<br>
        Игроки: ${fmtNum(s.sizeKb)} КБ · бэкапов: ${s.backups} из ${s.keep} (раз в ${s.everyMin} мин) · последний: ${esc(last)}</small></span>
        <button class="btn small primary" data-snaps="1">Бэкапы и восстановление</button></div></div>`;
  }
  // ---------- Снимки и восстановление (отдельное окно поверх — обзор обновляется каждые 4 с) ----------
  const authHeaders = () => { const h = {}; if (key) h['x-admin-key'] = key; if (tg) h['x-tg-init'] = tg.initData; return h; };
  // Скачать снимок. В Telegram на телефоне обычное скачивание даёт чёрный экран — там просим у сервера одноразовую ссылку
  // и отдаём её Telegram (downloadFile) или внешнему браузеру; в обычном браузере — как раньше
  async function saveSnap(id) {
    const inTg = tg && tg.platform && tg.platform !== 'unknown';
    if (inTg) {
      const r = await api('snapLink', { id });
      if (!r.url) return;
      const url = location.origin + r.url, name = r.url.split('/').pop();
      if (tg.downloadFile && tg.isVersionAtLeast && tg.isVersionAtLeast('8.0')) {
        try { return tg.downloadFile({ url, file_name: name }); } catch { /* старый Telegram — откроем в браузере */ }
      }
      return tg.openLink(url);
    }
    toast('Готовлю файл…');
    const r = await fetch('/admin/api/snapDownload', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    if (!r.ok) return toast('Не удалось скачать', true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await r.blob());
    a.download = `mystic-backup-${id ? 'snap' + id + '-' : ''}${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json.gz`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  // 30.12: замер нагрузки — профиль процессора сервера за 30 с: что тратит время (для разбора с разработчиком)
  async function openProf() {
    let ov = document.getElementById('profOv');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'profOv';
      ov.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.75);overflow:auto;padding:16px';
      ov.onclick = (e) => { if (e.target === ov || e.target.closest('[data-close]')) ov.remove(); };
      document.body.append(ov);
    }
    const head = '<div class="row"><h3 class="grow" style="margin:0">📈 Замер нагрузки</h3><button class="btn small" data-close="1">Закрыть</button></div>';
    ov.innerHTML = `<div class="card" style="max-width:720px;margin:0 auto">${head}<p>⏳ Идёт замер 30 секунд… Игра работает как обычно.</p></div>`;
    let r;
    try { r = await api('cpuProfile', { sec: 30 }); } catch (e) { r = { error: e.message }; }
    const rows = (L) => (L || []).map((x) => `<div style="display:flex;gap:8px;font-family:monospace;font-size:12px"><b style="min-width:48px;text-align:right">${x.pct}%</b><span style="word-break:break-all">${esc(x.fn)}</span></div>`).join('');
    ov.innerHTML = `<div class="card" style="max-width:720px;margin:0 auto">${head}
      ${r.error ? `<p style="color:var(--red)">${esc(r.error)}</p>` : `<p>За ${r.sec} с процессор был занят <b>${r.busyPct}%</b> времени (основной поток игры).
      Сделайте снимок экрана и пришлите разработчику.</p>
      <h3>Сами по себе</h3>${rows(r.self)}<h3>Вместе с вызовами</h3>${rows(r.total)}`}</div>`;
  }
  const KIND = { hour: 'час', day: 'сутки', manual: 'вручную', prerestore: 'перед восстановлением' };
  async function openSnaps() {
    let ov = document.getElementById('snapOv');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'snapOv';
      ov.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.75);overflow:auto;padding:16px';
      document.body.append(ov);
    }
    const r = await api('snapshots');
    ov.innerHTML = `<div class="card" style="max-width:720px;margin:0 auto">
      <div class="row"><h3 class="grow" style="margin:0">💾 Бэкапы и восстановление</h3><button class="btn small" data-close="1">Закрыть</button></div>
      ${r.db ? '<div class="row"><button class="btn" data-rb="1">🩹 Компенсация отката</button><button class="btn" data-wba="1">🏆 Проверить награды «Боссы недели»</button></div><div id="wbaOut"></div>' : ''}
      <p class="muted"><small>На телефоне удобнее «📩 Прислать в Telegram» — бот пришлёт файл в чат, там его можно сохранить («Сохранить в Файлы»).<br>Восстановление заменяет ВСЕ данные игры (игроки, рынок, кланы…) содержимым бэкапа. Текущее состояние перед этим сохраняется снимком «перед восстановлением» — им можно откатить. Игроков выкинет, сервер перезапустится примерно за минуту.</small></p>
      <div class="row" style="flex-wrap:wrap;gap:6px"><button class="btn primary" data-tg="0">📩 Прислать в Telegram</button><button class="btn" data-dl="0">Скачать текущее состояние</button>${r.db ? '<button class="btn" data-now="1">Сделать снимок сейчас</button>' : ''}</div>
      <div class="row" style="flex-wrap:wrap"><label class="grow" style="min-width:0;max-width:100%">Восстановить из файла (.json.gz из Telegram или «Скачать»)<input type="file" id="snapFile" style="max-width:100%;display:block" accept=".gz,.json,application/gzip,application/json"></label><button class="btn danger" data-file="1">Восстановить</button></div>
      ${r.db ? `<h3>Снимки в базе (${(r.list || []).length})</h3>
        ${(r.list || []).map((x) => `<div style="border-top:1px solid rgba(255,255,255,.08);padding:8px 0"><div><b>№${x.id}</b> · ${new Date(x.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${KIND[x.kind] || esc(x.kind)}<br><small class="muted">игроков ${fmtNum(x.players)} · ${x.size < 1048576 ? Math.max(1, Math.round(x.size / 1024)) + ' КБ' : (x.size / 1048576).toFixed(1) + ' МБ'}</small></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn small" data-tg="${x.id}">📩 В Telegram</button><button class="btn small" data-dl="${x.id}">Скачать</button><button class="btn small danger" data-rs="${x.id}">Восстановить</button></div></div>`).join('')}` : '<p class="muted">Без базы снимки делаются файлами на диске (см. «Сохранения»).</p>'}
    </div>`;
    const confirmTyped = (what) => (prompt(`Восстановить ${what}? Все текущие данные игры будут заменены.\nНапишите ВОССТАНОВИТЬ для подтверждения:`) || '').trim().toUpperCase() === 'ВОССТАНОВИТЬ';
    const after = (res) => { if (res && res.restarting) { ov.innerHTML = `<div class="card" style="max-width:720px;margin:0 auto"><h3>✅ ${esc(res.text)}</h3></div>`; setTimeout(() => location.reload(), 30000); } };
    ov.onclick = async (e) => {
      const t = e.target;
      if (t === ov || t.closest('[data-close]')) return ov.remove();
      if (t.closest('[data-now]')) { await api('snapshotNow'); return openSnaps(); }
      if (t.closest('[data-rb]')) return openRb(r.list || []);
      if (t.closest('[data-wba]')) {
        const box = document.getElementById('wbaOut'); box.innerHTML = '<p class="muted">Проверяю снимки…</p>';
        const w = await api('wbAudit'); if (w.error) { box.innerHTML = ''; return; }
        const dt = (x) => new Date(x).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const V = { ok: '✅ пришло', no: '❌ не пришло (не заходил, самоцветы не прибавились)', unknown: '❓ заходил в игру — по самоцветам точно не понять' };
        box.innerHTML = `<div class="card"><p class="muted"><small>Снимки в базе — с ${dt(w.first)}. Для каждого понедельника берутся снимки до и после 00:00 МСК: тройка по урону за прошлую неделю и их самоцветы до/после.</small></p>`
          + (w.weeks.length ? w.weeks.map((x) => `<h4>Понедельник ${dt(x.boundary)} · снимки №${x.before.id} (${dt(x.before.at)}) → №${x.after.id} (${dt(x.after.at)})</h4>
            <p><small>Неделя рейтинга после понедельника: ${x.ranksWeek === x.newWeek ? '✅ сменилась — выдача запускалась' : x.ranksWeek == null ? '⚠️ нет записи рейтинга в снимке' : '❌ не сменилась — выдачи не было'}</small></p>`
            + (x.rows.length ? x.rows.map((p) => `<div style="border-top:1px solid rgba(255,255,255,.08);padding:6px 0">${['🥇', '🥈', '🥉'][p.place - 1]} <b>${esc(p.name)}</b> <small class="muted">${esc(p.uid)}</small><br><small>урон ${p.dmg.toLocaleString('ru-RU')} · приз ${p.prize} 💎 · самоцветы ${p.gemsBefore} → ${p.gemsAfter} (${p.delta >= 0 ? '+' : ''}${p.delta})</small><br>${V[p.verdict]}</div>`).join('') : '<p class="muted">Никто не бил мировых боссов</p>')).join('')
            : '<p class="muted">Нет снимков вокруг понедельника</p>')
          + (w.paid.length ? `<h4>Журнал выдач</h4>${w.paid.map((x) => `<div><small>${dt(x.at)}: ${x.rows.map((p) => `${p.place}. ${esc(p.name)} +${p.prize} 💎`).join(' · ')}</small></div>`).join('')}` : '') + '</div>';
        return;
      }
      const tgb = t.closest('[data-tg]'); if (tgb) return api('snapToTg', { id: Number(tgb.dataset.tg) || 0 });
      const dl = t.closest('[data-dl]'); if (dl) return saveSnap(Number(dl.dataset.dl) || 0);
      const rs = t.closest('[data-rs]');
      if (rs && confirmTyped(`снимок №${rs.dataset.rs}`)) return after(await api('restoreSnap', { id: Number(rs.dataset.rs), confirm: 'ВОССТАНОВИТЬ' }));
      if (t.closest('[data-file]')) {
        const f = document.getElementById('snapFile').files[0];
        if (!f) return toast('Выберите файл бэкапа', true);
        if (!confirmTyped(`из файла «${f.name}»`)) return;
        toast('Загружаю файл…');
        let res;
        try { res = await (await fetch('/admin/api/restoreFile', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/octet-stream', 'x-confirm': 'restore' }, body: await f.arrayBuffer() })).json(); } catch { return toast('Нет связи с сервером', true); }
        if (res.error) return toast(res.error, true);
        toast(res.text); after(res);
      }
    };
  }
  // Компенсация отката: снимок «до» (верный прогресс) и «после» (что загрузилось) → кто что потерял → письма с вложениями
  async function openRb(snaps) {
    let ov = document.getElementById('rbOv');
    if (!ov) { ov = document.createElement('div'); ov.id = 'rbOv'; ov.style.cssText = 'position:fixed;inset:0;z-index:51;background:rgba(0,0,0,.8);overflow:auto;padding:16px'; document.body.append(ov); }
    const dt = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const opts = (sel) => snaps.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>№${x.id} · ${dt(x.at)} · ${esc(x.kind)}</option>`).join('');
    let a = 0, b = 0, im = 'wiped';
    const draw = (body = '') => {
      ov.innerHTML = `<div class="card" style="max-width:820px;margin:0 auto">
        <div class="row"><h3 class="grow" style="margin:0">🩹 Компенсация отката</h3><button class="btn small" data-close="1">Закрыть</button></div>
        <p class="muted"><small>«До» — последний снимок перед перезапуском (верный прогресс), «После» — первый снимок после него. Кто потерял прогресс, получит письмо с разницей: опыт, золото, самоцветы, призывы, материалы, вещи и героев. Текущий прогресс не трогается, повторно по той же паре не выдаётся. Поиск разбирает все снимки — лучше запускать на тех. перерыве.</small></p>
        <div class="row" style="flex-wrap:wrap;gap:6px"><button class="btn" data-scan="1">🔎 Найти откат по снимкам</button></div>
        <div class="row" style="flex-wrap:wrap;gap:6px"><label>До: <select id="rbA">${opts(a)}</select></label><label>После: <select id="rbB">${opts(b)}</select></label></div>
        <div class="row"><label>Вещи: <select id="rbI">${[['wiped', 'только тем, у кого профиль обнулился (1 ур.)'], ['none', 'не выдавать'], ['all', 'всем (риск дублей)']].map(([v, t]) => `<option value="${v}" ${v === im ? 'selected' : ''}>${t}</option>`).join('')}</select></label><button class="btn" data-prev="1">Проверить</button></div>
        <div id="rbBody">${body}</div></div>`;
    };
    draw();
    ov.onclick = async (e) => {
      const t = e.target;
      if (t === ov || t.closest('[data-close]')) return ov.remove();
      a = +($('rbA') || {}).value || a; b = +($('rbB') || {}).value || b; im = ($('rbI') || {}).value || im;
      if (t.closest('[data-scan]')) {
        $('rbBody').innerHTML = '<p class="muted">Разбираю снимки… это может занять минуту</p>';
        const s = await api('rbScan'); if (s.error) return draw(`<p>${esc(s.error)}</p>`);
        return draw(s.pairs.length ? `<h3>Где игроки «откатились» (из ${s.total} снимков)</h3>${s.pairs.slice(0, 10).map((p) => `<div class="row"><span class="grow">№${p.a} (${dt(p.aAt)}) → №${p.b} (${dt(p.bAt)}): <b>${p.n}</b> игр.</span><button class="btn small" data-pick="${p.a}-${p.b}">Выбрать</button></div>`).join('')}<p class="muted"><small>Пара с наибольшим числом — скорее всего тот перезапуск. Если нужного дня нет — старые часовые снимки уже удалены (хранятся 24 ч, ежедневные — 14 дней).</small></p>` : '<p class="muted">Откатов между снимками не найдено</p>');
      }
      const pk = t.closest('[data-pick]');
      if (pk) { [a, b] = pk.dataset.pick.split('-').map(Number); draw(); }
      if (pk || t.closest('[data-prev]')) {
        $('rbBody').innerHTML = '<p class="muted">Считаю…</p>';
        const x = await api('rbPreview', { a, b, items: im }); if (x.error) return draw(`<p>${esc(x.error)}</p>`);
        return draw(`<h3>Получат компенсацию: ${x.n} игр.${x.done ? ` <small class="muted">(уже выдано: ${x.done})</small>` : ''}</h3>
          <p>Всего: ✨ ${fmtNum(x.sum.xp)} опыта · 💰 ${fmtNum(x.sum.gold)} · 💎 ${fmtNum(x.sum.gems)} · вещей ${x.sum.items}</p>
          ${x.list.length ? `<table><tr><th>Игрок</th><th>Уровень: было → после отката → сейчас → станет</th><th>Вернётся</th></tr>${x.list.map((c) => `<tr${c.done ? ' style="opacity:.45"' : ''}><td><b>${esc(c.name)}</b>${c.done ? ' ✓' : ''}</td><td>${c.lvA} → ${c.lvB} → ${c.lvNow} → <b>${c.lvAfter}</b></td><td><small>${[c.xp ? `✨ ${fmtNum(c.xp)}` : '', c.gold ? `💰 ${fmtNum(c.gold)}` : '', c.gems ? `💎 ${c.gems}` : '', c.spins ? `🔮 ${c.spins}` : '', c.itemSpins ? `🎰 ${c.itemSpins}` : '', ...c.heroes.map((h) => `🦸 ${esc(h)}`), ...c.mats.map(esc), ...c.items.map(esc)].filter(Boolean).join(' · ')}</small></td></tr>`).join('')}</table>` : ''}
          ${x.n ? `<div class="row"><button class="btn primary" data-apply="1">Выдать компенсацию ${x.n} игрокам</button></div>` : ''}`);
      }
      if (t.closest('[data-apply]')) {
        if ((prompt('Отправить письма с компенсацией? Напишите КОМПЕНСАЦИЯ:') || '').trim().toUpperCase() !== 'КОМПЕНСАЦИЯ') return;
        const x = await api('rbApply', { a, b, items: im, confirm: 'КОМПЕНСАЦИЯ' });
        return x.error ? toast(x.error, true) : (toast(x.text), draw(`<p>✅ ${esc(x.text)}</p>`));
      }
    };
  }
  async function downloadBackup() {
    const r = await api('backup');
    if (!r.files) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r.files)], { type: 'application/json' }));
    a.download = `saves-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- GRAM: заявки на вывод и журнал ----------
  const G = (n) => (Number(n || 0) / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  const GKIND = { deposit: 'пополнение', shop: 'Рынок', buy: 'покупка в ТД', sale: 'продажа в ТД', fee: 'комиссия ТД', withdraw: 'заявка на вывод', payout: 'выплачено', refund: 'возврат', admin: 'администрация' };
  async function drawGram() {
    const o = await api('gram');
    const box = $('tab-gram');
    if (o.error) { box.innerHTML = `<div class="card">${esc(o.error)}</div>`; return; }
    const t = o.totals;
    const msk = (ts) => new Date(ts + 3 * 36e5).toISOString().slice(5, 16).replace('T', ' ');
    box.innerHTML = `
      <p class="muted tab-hint">Деньги игроков и игры в GRAM: касса, заявки на вывод (оплачиваете вы), корректировки, возвраты, донат тестеров, журнал.</p>
      <div class="card"><small class="muted">Выплаты — вручную, ежедневно с 20:00 до 24:00 МСК: переведите «К выплате» на адрес из своего кошелька (Tonkeeper) и нажмите «Выплачено» (можно вставить хеш перевода). Сначала — заявки с орденами (⭐). «Отклонить» возвращает GRAM игроку к выводу.</small></div>
      <div class="tiles">
        <div class="tile"><b>${G(t.all)}</b><span>GRAM на балансах игроков всего</span></div>
        <div class="tile"><b>${G(t.dep)}</b><span>пополнено (вывести нельзя)</span></div>
        <div class="tile"><b>${G(t.free)} / ${G(t.hold)}</b><span>с продаж: доступно / удерживается 3 дня</span></div>
        <div class="tile"><b style="color:${t.waitNet ? 'var(--red)' : 'inherit'}">${G(t.waitNet)}</b><span>ждут выплаты (${o.wait.length} заявок)</span></div>
        <div class="tile"><b>${t.lots}</b><span>лотов в Торговом доме</span></div>
      </div>
      ${t.cash ? `<div class="card"><h3>💰 Касса</h3>
        <div class="tiles">
          <div class="tile"><b>${G(t.cash.in)}</b><span>пришло пополнений всего</span></div>
          <div class="tile"><b>${G(t.cash.out)}</b><span>выплачено игрокам всего</span></div>
          <div class="tile"><b>${G(t.cash.should)}</b><span>должно быть в кошельке игры (пополнения − выплаты)</span></div>
          <div class="tile"><b>${G(t.cash.owe)}</b><span>игра должна игрокам: балансы, заявки на вывод, заморожено в заявках ${G(t.cash.bids)}, лига и казна владык ${G(t.cash.extra)}</span></div>
          <div class="tile"><b style="color:${t.cash.profit < 0 ? 'var(--red)' : 'var(--green, #5fd38a)'}">${G(t.cash.profit)}</b><span>${t.cash.profit < 0 ? '⚠️ МИНУС — проверьте журнал и ручные начисления' : 'доход игры — можно забрать себе'}</span></div>
        </div>
        <small class="muted">Забирайте из кошелька игры не больше «дохода игры»: остальное — деньги игроков. Ручные начисления GRAM из админки уменьшают доход. Самоцветы и Stars сюда не входят.</small></div>` : ''}
      <div class="card"><h3>Заявки на вывод (${o.wait.length})</h3>
        ${o.wait.map((w) => `<div class="row"><span class="grow"><b>${w.prio ? '⭐ ' : ''}${esc(w.name)}</b> · №${w.id} · ${msk(w.at)}<br>
          <b>К выплате: ${G(w.net)} GRAM</b> <small class="muted">(заявка ${G(w.gross)}, комиссия ${G(w.fee)})</small><br>
          <code class="sel">${esc(w.address)}</code> <button class="btn small" data-copy="${esc(w.address)}">Копировать адрес</button></span>
          <button class="btn small primary" data-pay="${w.id}">Выплачено</button><button class="btn small danger" data-rej="${w.id}">Отклонить</button></div>`).join('') || '<p class="muted">Заявок нет</p>'}
      </div>
      <div class="card"><h3>🔐 Кошельки: один кошелёк — один аккаунт</h3><small class="muted">Кошелёк закрепляется за аккаунтом, который первым вывел на него GRAM. Другие аккаунты на него вывести не смогут. Закреплено кошельков: ${o.wallets ? o.wallets.n : 0}.</small>
        ${o.wallets && o.wallets.multi.length ? `<p><b>Раньше выводили с нескольких аккаунтов (${o.wallets.multi.length}):</b></p>` + o.wallets.multi.map((w) => `<div class="row"><span class="grow"><small>${esc(w.address.slice(0, 8))}…${esc(w.address.slice(-6))}</small><br>владелец: <b>${esc(w.ownerName)}</b> · все: ${w.uids.map((u) => esc(u.name) + ' <small>' + esc(u.uid) + '</small>').join(', ')}</span></div>`).join('') : '<p class="muted">Кошельков с несколькими аккаунтами нет</p>'}
        <div class="row"><input id="gUnbAddr" placeholder="адрес кошелька" class="grow"><button class="btn" id="gUnbGo">Отвязать</button></div></div>
      <div class="card"><h3>Обработанные</h3><table><tr><th>№</th><th>Игрок</th><th>GRAM</th><th>Статус</th></tr>
        ${o.done.map((w) => `<tr><td>${w.id}</td><td>${esc(w.name)}</td><td>${G(w.net)}</td><td>${w.status === 'paid' ? '✅ выплачено' + (w.tx ? ' · ' + esc(w.tx.slice(0, 12)) + '…' : '') : '↩ отклонено' + (w.reason ? ': ' + esc(w.reason) : '')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">—</td></tr>'}</table></div>
      <div class="card"><h3>Корректировка баланса</h3><small class="muted">Плюс — начислить (как пополнение, вывести нельзя), минус — списать. Например, компенсация или возврат по обращению.</small>
        <div class="row"><input id="gAdjUid" placeholder="uid игрока (tg…)"><input id="gAdjSum" type="number" step="0.01" placeholder="GRAM, напр. 5 или -2"><input id="gAdjText" class="wide" placeholder="Причина"><button class="btn primary" id="gAdjGo">Применить</button></div>
        <div class="row"><input id="gRefUid" placeholder="uid игрока (tg…)"><input id="gRefAddr" class="wide" placeholder="Кошелёк (пусто — последний кошелёк игрока)"><button class="btn" id="gRefGo">↩️ Вернуть пополнения GRAM</button></div>
        <small class="muted">Возврат: нетронутая часть пополнений игрока уходит заявкой на вывод без комиссии — выплатите её в списке заявок</small></div>
      <details class="card"><summary class="muted">🗄 Архив ЗБТ: донат тестеров</summary><h3>🎟️ Донат тестеров (ЗБТ)</h3><p class="muted">Кредит ЗБТ — вложения тестеров, которыми они платят в игре. Тестовый кредит ×1 — чтобы проверить покупки до релиза; на релизе (Сервер → Обнуление с галочкой «Релиз») — ×1,5.</p>
        <div class="row"><button class="btn" id="zbtRef">Кто просит вернуть донат</button><button class="btn" id="zbtTest">🎟️ Тестовый кредит ×1 донатерам</button></div>
        <div id="zbtRefBox"></div></details>
      <div class="card"><h3>Журнал GRAM (последние 200)</h3><table><tr><th>Когда (МСК)</th><th>Игрок</th><th>Что</th><th>GRAM</th></tr>
        ${o.log.map((e) => `<tr><td>${msk(e.t)}</td><td>${esc(e.name)}</td><td>${esc(GKIND[e.kind] || e.kind)}<br><small class="muted">${esc(e.text)}</small></td><td style="color:${e.a < 0 ? 'var(--red)' : 'inherit'}">${e.a ? (e.a > 0 ? '+' : '') + G(e.a) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Пока пусто</td></tr>'}</table></div>`;
    box.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.copy) { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Адрес скопирован'); } catch { prompt('Адрес:', b.dataset.copy); } return; }
      if (b.dataset.pay) { const tx = prompt('Хеш перевода (необязательно):', '') ?? null; if (tx === null) return; const r = await api('gramPay', { id: +b.dataset.pay, tx }); toast(r.error || r.text, !!r.error); drawGram(); }
      if (b.dataset.rej) { const reason = prompt('Причина отказа (игрок увидит):', ''); if (reason === null) return; const r = await api('gramReject', { id: +b.dataset.rej, reason }); toast(r.error || r.text, !!r.error); drawGram(); }
      if (b.id === 'gRefGo') { if (!confirm('Вернуть игроку нетронутые пополнения GRAM?')) return; const r = await api('gramRefundDep', { uid: $('gRefUid').value.trim(), address: $('gRefAddr').value.trim() }); toast(r.error || r.text, !!r.error); if (!r.error) drawGram(); }
      if (b.id === 'gUnbGo') { if (!confirm('Отвязать кошелёк? Следующий вывод на него привяжет его к тому, кто выводит')) return; const r = await api('gramUnbind', { address: $('gUnbAddr').value.trim() }); toast(r.error || r.text, !!r.error); if (!r.error) draw(); return; }
      if (b.id === 'gAdjGo') { const r = await api('gramAdjust', { uid: $('gAdjUid').value.trim(), gram: Number($('gAdjSum').value), text: $('gAdjText').value }); toast(r.error || r.text, !!r.error); if (!r.error) drawGram(); }
    };
    $('zbtTest').onclick = async () => {
      if (!confirm('Выдать донатерам тестовый кредит ЗБТ ×1 (как при релизе, но без ×1,5)? Повторно тому же игроку не выдаётся до следующего обнуления.')) return;
      const r = await api('zbtTestCredit', {}); toast(r.error || r.text, !!r.error);
    };
    // Возврат доната (выбор игроков «вернуть»): платежи звёздами с кнопкой возврата
    $('zbtRef').onclick = async () => {
      const r = await api('zbtRefunds', {});
      if (r.error) return;
      $('zbtRefBox').innerHTML = r.list.length ? r.list.map((x) => `<div class="row"><b>${esc(x.name)}</b> <small>${esc(x.uid)} · ${x.stars} ⭐</small>
        ${x.pays.map((q) => q.refunded ? `<span class="tag">возвращено ${q.amount} ⭐</span>` : `<button class="btn" data-ref="${esc(x.uid)}|${esc(q.charge)}">↩️ ${q.amount} ⭐ ${esc(q.kind || '')}</button>`).join(' ')}</div>`).join('') : '<small>Никто не просит вернуть донат</small>';
      $('zbtRefBox').querySelectorAll('[data-ref]').forEach((b) => { b.onclick = async () => { if (!confirm('Вернуть звёзды за этот платёж?')) return; const [uid, charge] = b.dataset.ref.split('|'); await api('refund', { uid, charge }); $('zbtRef').click(); }; });
    };
  }

  // ---------- Аналитика: донаты, покупки, Торговый дом ----------
  let statDays = 30;
  // «Подозрения на твинков»: вторые аккаунты одного человека ради наград, рефералок и вывода GRAM.
  // Это только подсказки для ручной проверки — ничего не блокируется автоматически.
  async function twinCard() {
    const holder = $('twinCard'); if (!holder) return;
    const t = await api('twins');
    if (t.error) { holder.innerHTML = `<h3>🕵️ Подозрения на твинков</h3><p class="muted">${esc(t.error)}</p>`; return; }
    const who = (u, n, a) => `<span data-uid="${esc(u)}" style="cursor:pointer"><b>${esc(n)}</b>${a !== null && a !== undefined ? ` <small class="muted">${a} дн.</small>` : ''}</span>`;
    const young = (a) => (a !== null && a !== undefined && a < 7 ? ' 🆕' : '');
    const sec = (title, rows, empty, hint) => `<h3>${title}</h3>${rows.length ? rows : `<p class="muted">${empty}</p>`}${hint ? `<p class="muted">${hint}</p>` : ''}`;
    holder.innerHTML = `<h3>🕵️ Подозрения на твинков</h3>
      <p class="muted">Подсказки для ручной проверки, а не приговор: откройте игрока и посмотрите журнал. Возраст аккаунта — в днях, 🆕 — моложе 7 дней. Ничего не блокируется само.</p>
      ${sec('💸 Ожидают вывода', t.wait.length ? `<table><tr><th>Игрок</th><th>Ур.</th><th>GRAM</th><th>Пригласил</th><th>Друзей</th><th>Пометки</th></tr>${t.wait.map((w) => `<tr data-uid="${esc(w.uid)}" style="cursor:pointer"><td>${who(w.uid, w.name, w.age)}${young(w.age)}</td><td>${w.lvl}</td><td>${w.gram}</td><td>${esc(w.refBy) || '—'}</td><td>${w.refs}</td><td>${[w.shared ? `⚠️ кошелёк общий с ${w.shared - 1} акк.` : '', w.age !== null && w.age < 7 ? '⚠️ свежий аккаунт' : ''].filter(Boolean).join('<br>') || '—'}</td></tr>`).join('')}</table>` : '', 'Заявок на вывод нет')}
      ${sec('👛 Один кошелёк — несколько аккаунтов', t.wallets.map((w) => `<p><small class="muted">${esc(w.address)}</small><br>${w.players.map((x) => `${who(x.uid, x.name, x.age)} ур. ${x.lvl}`).join(' · ')}</p>`).join(''), 'Совпадений нет', 'По адресам из заявок на вывод. Общий кошелёк — почти всегда один владелец.')}
      ${sec('👥 Подозрительные приглашения', t.refs.length ? `<table><tr><th>Пригласивший</th><th>Друзей</th><th>Дошли до 10</th><th>Бросили до 10</th><th>Пачка за час</th><th>Заработал</th></tr>${t.refs.map((r) => `<tr data-uid="${esc(r.uid)}" style="cursor:pointer"><td><b>${esc(r.name)}</b></td><td>${r.n}</td><td>${r.l10}</td><td>${r.dropped}</td><td>${r.burst >= 3 ? '⚠️ ' : ''}${r.burst}</td><td>${fmtNum(r.gems)} 💎${r.gram ? ` · ${r.gram} GRAM` : ''}</td></tr>`).join('')}</table>` : '', 'Ничего подозрительного', '«Бросили» — ниже 10 уровня и не заходят больше 3 дней. «Пачка» — сколько друзей пришло в пределах одного часа.')}
      ${sec('🏆 Свежие аккаунты в топе ивентов', t.fresh.length ? `<table><tr><th>Игрок</th><th>Ивент</th><th>Место</th><th>Очки</th><th>Ур.</th><th>Пригласил</th></tr>${t.fresh.map((f) => `<tr data-uid="${esc(f.uid)}" style="cursor:pointer"><td>${who(f.uid, f.name, f.age)}</td><td>${esc(f.ev)}</td><td>${f.place || '—'}</td><td>${fmtNum(f.score)}</td><td>${f.lvl}</td><td>${esc(f.refBy) || '—'}</td></tr>`).join('')}</table>` : '', 'Нет', 'Личные ивенты — призовые места игроков моложе 7 дней; клановые — вклад игроков моложе 3 дней.')}
      ${sec('🤝 Сделки Торгового дома', t.deals.length ? `<table><tr><th>Продавец</th><th>Покупатель</th><th>Сделок</th><th>GRAM</th><th>Странная цена</th><th>Что</th></tr>${t.deals.map((x) => `<tr><td>${who(x.seller.uid, x.seller.name, x.seller.age)}</td><td>${who(x.buyer.uid, x.buyer.name, x.buyer.age)}</td><td>${x.n}</td><td>${x.gram}</td><td>${x.odd ? '⚠️ ' + x.odd : '—'}</td><td><small>${esc(x.names.join(', '))}</small></td></tr>`).join('')}</table>` : '', 'Подозрительных сделок нет', 'Одна и та же пара несколько раз, цена втрое выше или ниже обычной, или продавец моложе 3 дней. Учитываются сделки с момента этого обновления.')}`;
    holder.onclick = (e) => { const it = e.target.closest('[data-uid]'); if (it) { e.stopPropagation(); openPlayer(it.dataset.uid); } };
  }

  async function drawStats() {
    const box = $('tab-stats');
    box.innerHTML = '<div class="card muted">Считаю…</div>';
    const o = await api('analytics', { days: statDays });
    if (o.error) { box.innerHTML = `<div class="card">${esc(o.error)}</div>`; return; }
    const d = (t) => (t ? new Date(t).toLocaleDateString('ru-RU') : '—');
    const tile = (v, t) => `<div class="tile"><b>${v}</b><span>${t}</span></div>`;
    const g = o.gram, L = g && g.lots;
    const RAR = { epic: 'эпич.', legendary: 'лег.', ancient: 'древн.', mythic: 'миф.', eternal: 'вечн.' };
    box.innerHTML = `
      <div class="card"><div class="row"><label>Период:</label>${[7, 30, 90, 365].map((n) => `<button class="btn small ${n === statDays ? '' : 'ghost'}" data-days="${n}">${n} дн.</button>`).join('')}
        <button class="btn small ghost" id="statCsv">⬇️ Донатеры в CSV</button></div>
        <p class="muted">Донат — реальные деньги: Stars и TON в магазине и пополнения GRAM. Тесты и возвраты не считаются. Суммы — в ⭐ (TON и GRAM пересчитаны по курсу). Журнал оплат хранит последние 50 покупок игрока.</p></div>
      <div class="tiles">
        ${tile(fmtNum(o.players), 'игроков с героем')}
        ${tile(fmtNum(o.active), `заходили за ${o.days} дн.`)}
        ${tile(fmtNum(o.paying), 'платили Stars/TON')}
        ${tile(o.conv + '%', 'доля платящих')}
        ${tile(fmtNum(o.sumStars) + ' ⭐', 'всего задонатили')}
        ${tile(fmtNum(o.arppu) + ' ⭐', 'в среднем на платящего')}
        ${g ? tile(fmtNum(g.everDep), 'пополняли GRAM') : ''}
      </div>
      <div class="card"><h3>Удержание новичков (зарегистрировались за ${o.days} дн.)</h3>
        ${(o.retention || []).length ? `<table><tr><th>Откуда</th><th>Игроков</th><th>Вернулись на 1-й день</th><th>на 3-й</th><th>на 7-й</th><th>5+ ур.</th><th>10+ ур.</th><th>Платили</th></tr>
        ${o.retention.map((r) => `<tr><td>${esc(r.src)}</td><td>${r.n}</td>${[r.d1, r.d3, r.d7].map((v, i) => `<td>${v === null ? '—' : v + '%'} <small class="muted">${r.base[i] ? 'из ' + r.base[i] : ''}</small></td>`).join('')}<td>${r.lv5}%</td><td>${r.lv10}%</td><td>${r.pay}</td></tr>`).join('')}</table>
        <p class="muted">«Вернулись на N-й день» — зашли в игру ровно через N дней после регистрации (по Москве). Считаются только те, для кого этот день уже прошёл («из …»). Журнал входов хранится 45 дней. Источник — ссылка, по которой игрок впервые пришёл: метка партнёра (🤝, имя из «API для партнёров»), приглашение друга (👥) или без ссылки (🌱).</p>` : '<p class="muted">Новых игроков за период нет</p>'}</div>
      <div class="card"><h3>Что покупают за ${o.days} дн.</h3>
        ${o.kinds.length ? `<table><tr><th>Покупка</th><th>Раз</th><th>Игроков</th><th>⭐</th></tr>${o.kinds.map((k) => `<tr><td>${esc(k.name)}</td><td>${k.n}</td><td>${k.users}</td><td>${fmtNum(k.stars)}</td></tr>`).join('')}</table>` : '<p class="muted">Покупок за период нет</p>'}</div>
      <div class="card"><h3>Донатеры (${o.payers.length})</h3>
        ${o.payers.length ? `<table><tr><th>Игрок</th><th>Ур.</th><th>Всего ⭐</th><th>За период</th><th>GRAM попол.</th><th>Покупок</th><th>Последняя</th><th>Что брал</th></tr>
        ${o.payers.map((p) => `<tr data-uid="${esc(p.uid)}" style="cursor:pointer"><td><b>${esc(p.name)}</b>${p.user ? `<br><small class="muted">@${esc(p.user)}</small>` : ''}</td><td>${p.lvl}</td><td>${fmtNum(p.stars)}</td><td>${fmtNum(p.period)}</td><td>${p.dep || '—'}</td><td>${p.n}</td><td>${d(p.last)}</td><td><small>${esc(p.what)}</small></td></tr>`).join('')}</table>` : '<p class="muted">Пока никто не платил</p>'}</div>
      ${g ? `<div class="card"><h3>GRAM и Торговый дом за ${g.days} дн.</h3>
        <div class="tiles">
          ${tile(G(g.dep.sum), `пополнено GRAM (${g.dep.users} игр.)`)}
          ${tile(G(g.shop.sum), `потрачено на Рынке (${g.shop.users} игр., ${g.shop.n} пок.)`)}
          ${tile(g.house.n, `сделок в Торговом доме`)}
          ${tile(G(g.house.sum), `оборот ТД, GRAM`)}
          ${tile(`${g.house.sellers} / ${g.house.buyers}`, 'продавцов / покупателей')}
          ${tile(G(g.house.fee), 'комиссия ТД, GRAM')}
          ${tile(L.all, `лотов сейчас (${L.sellers} продавцов)`)}
          ${tile(G(L.avg), 'средняя цена лота, GRAM')}
          ${tile(g.bids, 'заявок на покупку')}
          ${tile(g.withGram, 'игроков с GRAM на балансе')}
          ${tile(g.canSell, 'игроков с вещами для ТД')}
        </div>
        <p class="muted">Лоты: вещи ${L.items}, руны ${L.runes}, материалы ${L.mats} · ${Object.entries(L.byRar).map(([r, n]) => `${RAR[r] || r} ${n}`).join(', ') || '—'}</p>
        ${g.sold.length ? `<h3>Что продали</h3><table><tr><th>Товар</th><th>Продаж</th></tr>${g.sold.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>` : '<p class="muted">Продаж за период нет</p>'}</div>` : ''}
      <div class="card" id="twinCard"><h3>🕵️ Подозрения на твинков</h3><p class="muted">Считаю…</p></div>`;
    twinCard();
    box.querySelectorAll('[data-days]').forEach((b) => { b.onclick = () => { statDays = +b.dataset.days; drawStats(); }; });
    box.onclick = (e) => { const it = e.target.closest('tr[data-uid]'); if (it) openPlayer(it.dataset.uid); };
    $('statCsv').onclick = () => {
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = [['Игрок', 'Telegram', 'ID', 'Уровень', 'Всего ⭐', `За ${o.days} дн. ⭐`, 'Stars', 'TON', 'GRAM пополнено', 'Покупок', 'Последняя', 'Регистрация', 'Что брал'],
        ...o.payers.map((p) => [p.name, p.user ? '@' + p.user : '', p.uid, p.lvl, p.stars, p.period, p.xtr, p.ton, p.dep, p.n, d(p.last), d(p.created), p.what])];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv' }));
      a.download = `donaters_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    };
  }

  // ---------- Экономика ----------
  const SRC = { kills: 'монстры', autosell: 'авто-продажа', sell: 'продажа вещей', sellMat: 'продажа материалов', buy: 'лавки', refund: 'возврат в лавку',
    quests: 'задания', npc: 'поручения НПС', clan: 'клан', craft: 'кузница', upgrade: 'улучшение', setCraft: 'комплекты', treeReset: 'сброс ветки характеристик', skillReset: 'сброс умений', treeUp: 'Зал мастеров: характеристики',
    pasUp: 'Зал мастеров: пассивка', skillUp: 'умения', whUpgrade: 'склад', marketBuy: 'рынок: покупка', marketSell: 'рынок', auctionBid: 'аукцион: ставка',
    itemSpin: 'призыв снаряжения', heroSummon: 'призыв героев', loginClaim: 'награда за вход', passClaim: 'орден', cardClaim: 'карта месяца', cosmeticBuy: 'косметика',
    companionBuy: 'спутники', unsocket: 'извлечь руну', other: 'прочее (боссы, арена, рынок…)' };
  const sum = (o) => Object.values(o || {}).reduce((s, v) => s + v, 0);
  const top = (o, n = 6) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${esc(SRC[k] || k)} <b>${fmtNum(v)}</b>`).join(' · ') || '—';
  async function drawEcon() {
    const o = await api('econ');
    const box = $('tab-econ');
    if (o.error) { box.innerHTML = `<div class="card">${esc(o.error)}</div>`; return; }
    const it = (d, k) => d.items[k] || 0;
    const hs = await api('heroes');
    const RAR = { common: 'обычн.', rare: 'редк.', epic: 'эпич.', legendary: 'лег.', ancient: 'древн.', mythic: 'миф.', eternal: 'вечн.' };
    const heroCard = hs.error || !hs.list ? '' : `<div class="card"><h3>🦸 Герои за 7 дней</h3>
      <p class="muted">Для баланса. «Играют» — сколько игроков заходили этим героем; «есть у» — у скольких активных игроков он открыт.
      «Урон/мин» — средний урон по монстрам за минуту в данже (вместе с автобоем; чем выше уровень игроков, тем он больше — сравнивайте героев с похожим уровнем).
      Арена — победы/поражения, PvP — убийства/гибели в PvP-зонах. Сбор идёт с выкладки 05.12.</p>
      <div style="overflow-x:auto"><table><tr><th>Герой</th><th>Играют</th><th>Есть у</th><th>Ур.</th><th>Часов</th><th>Автобой</th><th>Урон/мин</th><th>Арена</th><th>PvP</th></tr>
      ${hs.list.map((x) => `<tr><td>${esc(x.name)} <small class="muted">${RAR[x.rar] || ''}</small></td><td>${x.players}</td><td>${x.owners}</td><td>${x.lvl || '—'}</td><td>${x.hours}</td><td>${x.afShare}%</td><td>${fmtNum(x.dpm)}</td>
        <td>${x.aw + x.al ? `${x.aw}/${x.al} · ${Math.round(x.aw / (x.aw + x.al) * 100)}%` : '—'}</td><td>${x.pk + x.pd ? `${x.pk}/${x.pd}` : '—'}</td></tr>`).join('')}</table></div></div>`;
    box.innerHTML = `<p class="muted tab-hint">Сводка экономики по дням: откуда приходит и куда уходит золото, добыча, покупки.</p>${heroCard}<div class="card"><small class="muted">По дням (МСК). Золото и самоцветы: сколько пришло игрокам и сколько они потратили. «Прочее» — всё, что не отмечено отдельно (боссы, арена, рынок между игроками, админка). Сводка обновляется раз в 10 минут и при открытии вкладки.</small></div>`
      + (o.days.length ? o.days.map((d) => {
        const p = Math.max(1, d.players), gi = sum(d.goldIn), go = sum(d.goldOut);
        return `<div class="card"><h3>${esc(d.day)} · игроков ${d.players} · пик онлайна ${d.peak}</h3>
        <div class="tiles">
          <div class="tile"><b>${fmtNum(gi)} / ${fmtNum(go)}</b><span>💰 пришло / потрачено (на игрока ${fmtNum(Math.round(gi / p))} / ${fmtNum(Math.round(go / p))})</span></div>
          <div class="tile"><b>${fmtNum(sum(d.gemsIn))} / ${fmtNum(sum(d.gemsOut))}</b><span>💎 пришло / потрачено</span></div>
          <div class="tile"><b>${d.stars.n} · ${fmtNum(d.stars.sum)} ⭐</b><span>покупок за Stars</span></div>
          <div class="tile"><b>${d.ton.n} · ${d.ton.sum}</b><span>покупок за TON (GRAM)</span></div>
          ${d.gram ? `<div class="tile"><b>${G(d.gram.deposit)} / ${G(d.gram.withdraw)}</b><span>GRAM: пополнено / заявлено к выводу</span></div><div class="tile"><b>${G(d.gram.shop)} / ${G(d.gram.buy)}</b><span>GRAM: Рынок и внешний вид / оборот Торгового дома</span></div><div class="tile"><b>${G(d.gram.fee)}</b><span>GRAM: комиссии Торгового дома (ваш доход)</span></div>` : ''}
          <div class="tile"><b>${it(d, 'mythic:drop')} / ${it(d, 'legendary:drop')}</b><span>мифик / легенд. вещей с монстров</span></div>
          <div class="tile"><b>${it(d, 'mythic:gearSummon')} / ${it(d, 'legendary:gearSummon')}</b><span>мифик / легенд. из призыва снаряжения</span></div>
          <div class="tile"><b>${it(d, 'mythic:hero')} / ${it(d, 'legendary:hero')}</b><span>мифических / легенд. героев из призыва</span></div>
        </div>
        <p><small class="muted">💰 откуда:</small> ${top(d.goldIn)}</p>
        <p><small class="muted">💰 куда:</small> ${top(d.goldOut)}</p>
        <p><small class="muted">💎 откуда:</small> ${top(d.gemsIn)} · <small class="muted">куда:</small> ${top(d.gemsOut)}</p>
        ${Object.keys(d.buys).length ? `<p><small class="muted">⭐ что покупали:</small> ${Object.entries(d.buys).map(([k, v]) => `${esc(k)} ×${v}`).join(' · ')}</p>` : ''}</div>`;
      }).join('') : '<div class="card"><p class="muted">Данных пока нет — появятся через несколько минут игры</p></div>');
  }

  // ---------- Обзор ----------
  async function drawOverview() {
    const o = await api('overview');
    if (o.error) return;
    const box = $('tab-overview');
    box.innerHTML = `<p class="muted tab-hint">Что происходит сейчас: онлайн, нагрузка сервера, боссы, зоны, снимки базы.</p>
      <div class="tiles">
        <div class="tile"><b>${o.online}</b><span>в игре сейчас${o.wait ? ` · ещё ${o.wait} — связь оборвалась, ждём` : ''}</span></div>
        <div class="tile"><b>🤖 ${o.afk || 0}</b><span>автобой без игрока</span></div>
        <div class="tile"><b>${fmtNum(o.profiles)}</b><span>аккаунтов</span></div>
        <div class="tile"><b>${fmtNum(o.monsters)}</b><span>монстров</span></div>
        <div class="tile"><b>${o.dungeons} / ${o.survivals}</b><span>данжей / выживаний</span></div>
        <div class="tile"><b style="color:${o.memLimitMb && o.memMb > o.memLimitMb * 0.8 ? 'var(--red)' : 'inherit'}">${o.memMb}${o.memLimitMb ? ' / ' + fmtNum(o.memLimitMb) : ''} МБ</b><span>память${o.memLimitMb ? ' · лимит тарифа' : ''}${o.memLimitMb && o.memMb > o.memLimitMb * 0.8 ? ' — почти кончилась, пора поднять тариф' : ''}</span></div>
        <div class="tile"><b>${dur(o.uptime)}</b><span>работает</span></div>
        ${o.perf ? `<div class="tile"><b style="color:${o.perf.cpu > 85 || o.perf.lagP99 > 60 ? 'var(--red)' : 'inherit'}">${o.perf.cpu}% · ${o.perf.lagP99} мс</b><span>процессор · задержка цикла</span><button class="btn small" data-prof="1" style="margin-top:6px">📈 Замер 30 с</button></div>` : ''}
      </div>
      ${storageCard(o.storage)}
      ${o.settings.maintenance ? '<div class="card"><b style="color:var(--red)">🔧 Включены технические работы — игроки не могут войти</b></div>' : ''}
      <div class="card"><h3>Мировые боссы</h3>
        ${o.worldBosses.map((w) => `<div class="row"><span class="grow"><b>${esc(w.townName)}</b><br><small class="muted">${w.boss ? `👹 ${esc(w.boss.name)} · ${fmtNum(w.boss.hp)} / ${fmtNum(w.boss.maxHp)}` : `появится ${w.nextAt <= Date.now() ? 'сейчас' : 'через ' + Math.ceil((w.nextAt - Date.now()) / 60000) + ' мин'}`}</small></span>
          ${w.boss ? `<button class="btn small danger" data-wb="${w.town}" data-kill="1">Убрать</button>` : `<button class="btn small primary" data-wb="${w.town}">Вызвать сейчас</button>`}</div>`).join('')}
      </div>
      <div class="card"><h3>Боссы данжей</h3><div class="row"><span class="grow"><small class="muted">По расписанию — в 12:00, 18:00 и 23:00 МСК; ворота к боссу открыты, пока он жив, и 10 минут после победы</small></span>
          <button class="btn small primary" data-dgboss="1">Вызвать сейчас</button></div></div>
      <div class="card"><h3>В игре (${o.sessions.length})</h3>
        <div class="list">${o.sessions.map((s) => `<div class="item" data-uid="${esc(s.uid)}"><span class="dot on"></span>
          <div class="main"><b>${esc(s.name)} · ${esc(s.heroName)} ${s.level} ур.</b><small>${esc(s.zoneName)} · ❤️ ${s.hp}/${s.maxHp}${s.dead ? ' · мёртв' : ''}${s.god ? ' · 🛡 бессмертие' : ''}${s.oneShot ? ' · ⚡ ваншот' : ''}</small></div></div>`).join('') || '<p class="muted">Никого нет</p>'}</div>
      </div>
      <div class="card"><h3>Зоны</h3><table><tr><th>Зона</th><th>Игроки</th><th>Монстры</th><th></th></tr>
        ${o.zones.map((z) => `<tr><td>${esc(z.name)}</td><td>${z.players}</td><td>${z.monsters}</td><td>${z.monsters ? `<button class="btn small" data-clear="${esc(z.id)}">Очистить</button>` : ''}</td></tr>`).join('')}</table></div>`;
    box.onclick = async (e) => {
      const it = e.target.closest('[data-uid]');
      if (it) return openPlayer(it.dataset.uid);
      const wb = e.target.closest('[data-wb]');
      if (wb) { await api('worldBoss', { town: wb.dataset.wb, kill: !!wb.dataset.kill }); setTimeout(drawOverview, 800); }
      if (e.target.closest('[data-backup]')) return downloadBackup();
      if (e.target.closest('[data-snaps]')) return openSnaps();
      if (e.target.closest('[data-prof]')) return openProf();
      if (e.target.closest('[data-dgboss]')) { await api('dungeonBosses', {}); setTimeout(drawOverview, 800); }
      const cl = e.target.closest('[data-clear]');
      if (cl) { await api('clearZone', { zone: cl.dataset.clear }); drawOverview(); }
    };
  }

  // ---------- Игроки ----------
  let query = '';
  async function drawPlayers() {
    const box = $('tab-players');
    if (!box.firstChild) {
      box.innerHTML = '<p class="muted tab-hint">Поиск игрока и всё о нём: ресурсы, покупки, герои, вещи, бан, правка профиля.</p><div class="row"><input id="pq" class="wide" placeholder="Поиск по имени или ID"><button id="pqBtn" class="btn">Найти</button></div><p id="pTotal" class="muted"></p><div id="pList" class="list"></div>';
      $('pqBtn').onclick = () => { query = $('pq').value.trim(); drawPlayers(); };
      $('pq').onkeydown = (e) => { if (e.key === 'Enter') $('pqBtn').click(); };
      $('pList').onclick = (e) => { const it = e.target.closest('[data-uid]'); if (it) openPlayer(it.dataset.uid); };
    }
    const r = await api('players', { q: query });
    if (r.error) return;
    $('pTotal').textContent = `Найдено: ${r.total}${r.total > r.players.length ? ` (показаны ${r.players.length})` : ''}`;
    $('pList').innerHTML = r.players.map((p) => `<div class="item" data-uid="${esc(p.uid)}">${p.bot ? '<span title="автобой без игрока">🤖</span>' : `<span class="dot ${p.online ? 'on' : ''}"></span>`}
      <div class="main"><b>${esc(p.name || 'без имени')}${p.tg && p.tg.user ? ` <small>@${esc(p.tg.user)}</small>` : ''}</b><small>${esc(p.uid)} · героев ${p.heroes} · макс. ${p.maxLevel} ур. · 💰 ${fmtNum(p.gold)} · ${p.online ? 'в игре' : p.bot ? '🤖 автобой без игрока' : ago(p.lastSeen)}</small>${p.tg ? `<small>${tgLine(p.tg)}</small>` : ''}</div>
      ${p.banned ? '<span class="tag red">бан</span>' : ''}</div>`).join('') || '<p class="muted">Никого не найдено</p>';
  }

  // Карточка игрока
  let cur = null;
  async function openPlayer(uid) {
    const p = await api('player', { uid });
    if (p.error) return;
    cur = p;
    $('sheet').classList.remove('hidden');
    drawPlayer();
  }
  $('sheetClose').onclick = () => { $('sheet').classList.add('hidden'); cur = null; if (tab === 'players') drawPlayers(); };

  const edit = async (action, extra = {}) => {
    const r = await api('edit', { uid: cur.uid, action, ...extra });
    if (r.deleted) { $('sheetClose').click(); return; }
    if (r.player) { cur = r.player; drawPlayer(); }
  };

  let openHero = null;
  // Блок героя в карточке игрока: уровень, опыт, дубликаты и умения
  function heroBlock(h) {
    const M = META;
    const skills = h.skills.map((k, i) => {
      const open = i < h.unlocked, byProg = i < h.byProgress, granted = open && !byProg;
      const btn = !h.owned ? '' : !open ? `<button class="btn small ok" data-h="skills" data-hero="${h.id}" data-val="${i + 1}">Выдать</button>`
        : granted ? `<button class="btn small" data-h="skills" data-hero="${h.id}" data-val="${i <= h.byProgress ? 0 : i}">Забрать</button>` : '';
      return `<div class="skill-row ${open ? 'open' : ''}"><span>${k.icon}</span><div class="grow"><b>${esc(k.name)}</b>
        <small>${open ? (byProg ? '✅ открыто по прогрессу' : '✅ выдано админом') : '🔒 закрыто'}</small></div>${btn}</div>`;
    }).join('');
    return `<details class="hero-block ${h.owned ? '' : 'not-owned'}" data-hero-block="${h.id}" ${openHero === h.id ? 'open' : ''}>
      <summary><input type="checkbox" data-own="${h.id}" ${h.owned ? 'checked' : ''} title="Есть у игрока">
        <span class="grow"><b>${esc(h.name)}</b> <small class="muted">${esc(h.title)}</small></span>
        ${h.owned ? `<span class="tag gold">${h.level} ур.</span><span class="tag">✨ ${h.unlocked}/${h.skills.length}</span>${h.dupes ? `<span class="tag">★${h.dupes}</span>` : ''}` : '<span class="tag">нет</span>'}</summary>
      ${h.owned ? `<div class="hero-body">
        <div class="row"><label>Уровень</label><button class="btn small" data-h="level+" data-hero="${h.id}" data-val="-1">−1</button>
          <input type="number" data-lvl="${h.id}" min="1" max="${M.maxLevel}" value="${h.level}">
          <button class="btn small" data-h="level+" data-hero="${h.id}" data-val="1">+1</button><button class="btn small" data-h="level+" data-hero="${h.id}" data-val="5">+5</button>
          <button class="btn small" data-h="level+" data-hero="${h.id}" data-val="100">Макс</button></div>
        <div class="row"><label>Опыт</label><input type="number" data-xp="${h.id}" min="0" value="${h.xp}"><span class="muted">из ${fmtNum(h.xpNext)} до след. уровня</span></div>
        <div class="row"><label>Дубликаты</label><input type="number" data-dup="${h.id}" min="0" max="${M.dupeMax}" value="${h.dupes}"><span class="muted">+${h.dupes * 5}% к силе · убийств ${fmtNum(h.kills)}</span></div>
        <div class="ic-sec">Умения</div>${skills}
        ${h.passive ? `<div class="skill-row open"><span>⭐</span><div class="grow"><b>${esc(h.passive)}</b><small>пассивный навык, всегда открыт</small></div></div>` : ''}
        <div class="row" style="margin-top:6px"><button class="btn small ok" data-h="skills" data-hero="${h.id}" data-val="${h.skills.length}">Выдать все умения</button>
          ${h.granted ? `<button class="btn small" data-h="skills" data-hero="${h.id}" data-val="0">Только по прогрессу</button>` : ''}</div>
      </div>` : ''}
    </details>`;
  }

  function drawPlayer() {
    const p = cur, M = META;
    const s = p.sessions[0];
    $('sheetTitle').textContent = `${p.name || 'Без имени'} · ${p.uid}`;
    const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
    $('sheetBody').innerHTML = `
      <div class="card">
        ${p.refs && (p.refs.n || p.refs.by) ? `<div class="card"><h3>👥 Приглашения</h3>
          ${p.refs.by ? `<p class="muted">Сам пришёл по ссылке игрока <b>${esc(p.refs.by)}</b></p>` : ''}
          ${p.refs.n ? `<p>Пригласил: <b>${p.refs.n}</b> · заходили в мир: <b>${p.refs.played}</b> · дошли до 10 ур.: <b>${p.refs.l10}</b> · новые аккаунты Telegram: <b>${p.refs.newIds}</b> · получил 💎 ${p.refs.gems} и ${(p.refs.gram / 1e9).toFixed(2)} GRAM</p>
          ${p.refs.n >= 10 && p.refs.played / p.refs.n < 0.3 ? '<p style="color:var(--red)">⚠️ Большинство приглашённых не заходили в мир — похоже на накрутку (фейковые аккаунты)</p>' : ''}
          <div style="max-height:260px;overflow:auto">${p.refs.list.map((r) => `<div class="row"><small class="grow">${r.gone ? `${esc(r.uid)} — удалён` : `${esc(r.name || '—')}${r.user ? ` · <a href="https://t.me/${esc(r.user)}" target="_blank">@${esc(r.user)}</a>` : ''} · ${esc(r.uid)} · ур. ${r.lvl} · героев ${r.heroes} · ${r.played ? 'играл' : 'не входил в мир'}${r.newId ? ' · 🆕 новый аккаунт' : ''}${r.prem ? ' · ⭐' : ''}${r.plat ? ' · ' + esc(r.plat) : ''}`}</small></div>`).join('')}</div>
          <div class="row"><button class="btn danger" data-a="refRevoke">Снять все приглашения (накрутка)</button></div>` : ''}</div>` : ''}
        ${p.tgInfo ? `<div class="row"><small class="grow">👤 ${esc([p.tgInfo.first, p.tgInfo.last].filter(Boolean).join(' ') || '—')}${p.tgInfo.user ? ` · <a href="https://t.me/${esc(p.tgInfo.user)}" target="_blank">@${esc(p.tgInfo.user)}</a>` : ' · без @username'}<br>${tgLine(p.tgInfo)}</small></div>` : (p.uid.startsWith('tg') ? '<div class="row"><small class="muted grow">Данных Telegram пока нет — появятся, когда игрок снова откроет бота</small></div>' : '')}
        <div class="row">${s && s.offline ? (s.afBot ? '🤖' : '⏳') : `<span class="dot ${s ? 'on' : ''}"></span>`}<b class="grow">${s ? `${s.offline ? (s.afBot ? 'Автобой без игрока' : 'Связь оборвалась, ждём') : 'В игре'}: ${esc(s.heroName)} ${s.level} ур. · ${esc(s.zoneName)} · ❤️ ${s.hp}/${s.maxHp}` : 'Не в игре · ' + ago(p.lastSeen)}</b>
          ${p.banned ? `<span class="tag red">бан: ${esc(p.banned.reason)}</span>` : ''}</div>
      </div>

      <div class="card"><h3>🤝 Блогер / партнёр</h3>
        <label class="switch"><input type="checkbox" data-flag="blogger" ${p.test.blogger ? 'checked' : ''}> Блогер / канал: 15% GRAM с покупок приглашённых (вместо 10%)</label>
        <label class="switch"><input type="checkbox" data-flag="partner" ${p.test.partner ? 'checked' : ''}> Особый партнёр: комиссия вывода GRAM на 5% меньше</label>
        <div class="row"><label>Личная реферальная ставка:</label><select id="refPct">${[0, 12, 15, 18, 20].map((v) => `<option value="${v}" ${(p.test.refPct || 0) === v ? 'selected' : ''}>${v ? v + '%' : 'обычная'}</option>`).join('')}</select></div>
        <small class="muted">Доля GRAM с покупок приглашённых для особых партнёров (перекрывает «Блогер 15%»). Покупки у игры — ставка целиком. Торговый дом — сколько позволяет доход игры со сделки: при 20% выйдет до ~15% цены (вся комиссия игры, без убытка).</small>
        <small class="muted">Канал блогера — в «Особые задания» (настройки → ссылки)</small>
      </div>

      <div class="card"><h3>🧪 Тесты</h3>
        <label class="switch"><input type="checkbox" data-flag="god" ${p.test.god ? 'checked' : ''}> Бессмертие (монстры не наносят урон)</label>
        <label class="switch"><input type="checkbox" data-flag="oneShot" ${p.test.oneShot ? 'checked' : ''}> Убийство монстров с одного удара</label>
        <label class="switch"><input type="checkbox" data-flag="tester" ${p.test.tester ? 'checked' : ''}> Может входить во время техработ</label>
        <label class="switch"><input type="checkbox" data-flag="wdTest" ${p.test.wdTest ? 'checked' : ''}> Тест вывода GRAM: без 30 ур., 7 дней и удержания, весь баланс (после проверки выключить!)</label>
        <div class="row" style="margin-top:8px">
          <button class="btn ok" data-a="heal">❤️ Вылечить и сбросить перезарядки</button>
          <button class="btn danger" data-a="kill">💀 Убить героя</button>
        </div>
        <div class="row"><label>Телепорт</label><select id="tpZone" class="wide">${M.zones.map((z) => `<option value="${esc(z.id)}">${esc(z.name)}</option>`).join('')}</select><button class="btn" data-a="teleport">Переместить</button></div>
        <div class="row"><label>Опыт активному герою</label><input id="xpVal" type="number" value="1000"><button class="btn" data-a="xp">Начислить</button></div>
        <div class="row"><button class="btn primary" data-a="maxTest">🚀 Тестовый набор: все герои 50 ур., всё открыто, много золота и круток</button></div>
        ${s ? '' : '<p class="muted">Лечение, убийство, телепорт и опыт работают, когда игрок в игре.</p>'}
      </div>

      <div class="card"><h3>💰 Ресурсы</h3>
        <div class="row"><label>Золото: <b>${fmtNum(p.gold)}</b></label><input id="goldVal" type="number" value="10000"><button class="btn" data-a="goldAdd">Добавить</button><button class="btn" data-a="goldSet">Установить</button></div>
        ${p.gram ? `<div class="row"><label>GRAM: <b>${G(p.gram.total)}</b> <small class="muted">(пополнено ${G(p.gram.dep)}, к выводу ${G(p.gram.free)}, удерживается ${G(p.gram.hold)})${p.tOrder ? ' · орден ' + esc(p.tOrder.id) + ' до ' + new Date(p.tOrder.until).toLocaleDateString('ru-RU') : ''}</small> — изменить во вкладке GRAM</label></div>` : ''}
        <div class="row"><label>Самоцветы: <b>${fmtNum(p.gems || 0)}</b></label><input id="gemsVal" type="number" value="1000"><button class="btn" data-a="gemsAdd">Добавить</button><button class="btn" data-a="gemsSet">Установить</button></div>
        <div class="row"><label>Крутки героев</label><input id="spinsVal" type="number" value="${p.paidSpins}"><button class="btn" data-a="spins">Сохранить</button>
          <button class="btn" data-a="freeSpin" ${p.freeSpinUsed ? '' : 'disabled'}>Вернуть бесплатную</button></div>
        <div class="row"><label>Крутки предметов</label><input id="iSpinsVal" type="number" value="${p.itemSpins}"><button class="btn" data-a="itemSpins">Сохранить</button></div>
      </div>
      ${p.zbt ? `<details class="card"><summary class="muted">🗄 Архив ЗБТ: вложения тестера</summary><h3>🎟️ ЗБТ</h3><div class="row"><small class="grow">Вложения: ⭐ звёзды/кошелёк <b>${p.zbt.stars}</b> · GRAM в игре ≈ <b>${p.zbt.gramStars}</b> ⭐ · выбор: ${p.zbt.choice === 'refund' ? 'вернуть' : 'оставить'}</small></div>
        <div class="row"><small class="grow">Кредит сейчас: <b>${p.zbt.credit}</b> ⭐${p.zbt.test ? ` · тестовый выдан ${p.zbt.test} ⭐` : ''}${p.zbt.gifted ? ' · подарки релиза выданы' : ''}</small></div></details>` : ''}
      <div class="card"><h3>⭐ Покупки</h3>${(p.payments || []).length ? p.payments.map((x) => `<div class="row"><small class="grow">${new Date(x.t).toLocaleString('ru')} · ${esc(x.kind)}${x.id ? ' ' + esc(x.id) : ''} · ${x.amount ?? '?'} ${esc(x.cur || '')}${x.refunded ? ` · <b>возврат${x.refundManual ? ' (вручную)' : ''}</b>` : ''}${x.from ? ` · с кошелька <code>${esc(x.from)}</code>` : ''}</small>${x.charge && !x.refunded && x.cur === 'XTR' ? `<button class="btn small danger" data-a="refund" data-charge="${esc(x.charge)}" data-amount="${x.amount ?? ''}">↩️ Вернуть Stars</button>` : ''}${!x.refunded && (x.cur === 'GRAM' || x.cur === 'TON') ? `<button class="btn small danger" data-a="gramRefund" data-t="${x.t}" data-amount="${x.amount ?? ''}">✔️ GRAM вернул вручную</button>` : ''}</div>`).join('') : '<small>Покупок нет</small>'}</div>

      <div class="card"><h3>🦸 Герои (${p.heroes.filter((h) => h.owned).length} / ${p.heroes.length})</h3>
        <div class="row"><button class="btn" data-a="allHeroes">Выдать всех</button>
          <label>Всем: ур.</label><input id="allLvl" type="number" min="1" max="${M.maxLevel}" value="${M.maxLevel}"><button class="btn" data-a="allLevel">OK</button>
          <label>дубл.</label><input id="allDup" type="number" min="0" max="${M.dupeMax}" value="${M.dupeMax}"><button class="btn" data-a="allDupes">OK</button></div>
        <div class="row"><button class="btn" data-a="allSkills">✨ Открыть все умения всем героям</button><button class="btn" data-a="noSkills">Сбросить выданные умения</button></div>
        <p class="muted">Нажмите на героя, чтобы прокачать его и выдать умения.</p>
        <div class="heroes-list">${p.heroes.map(heroBlock).join('')}</div>
        <details><summary>🔮 Последние призывы (${(p.wishHist || []).length})</summary>
          ${(p.wishHist || []).length ? `<table><tr><th>Когда (МСК)</th><th>Баннер</th><th>Герой</th><th>Есть сейчас</th></tr>${p.wishHist.map((x) => `<tr><td>${new Date(x.t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}</td><td>${x.b === 'event' ? 'событие' : 'обычный'}</td><td>${esc(x.name)} · ${esc(x.r)}</td><td>${x.own ? '✅' : '❌ нет — выдать кнопкой у героя'}</td></tr>`).join('')}</table>` : '<small class="muted">Призывов нет</small>'}
        </details>
      </div>

      <div class="card"><h3>🎒 Предметы (${p.items})</h3>
        <p class="muted">${Object.entries(p.itemsByRar).map(([k, n]) => `${esc(M.rarities[k] || k)}: ${n}`).join(' · ') || 'Сумка пуста'}</p>
        <div class="row"><select id="itCat"><option value="">Любая категория</option>${opt(M.cats)}</select><select id="itRar">${opt(M.rarities, 'legendary')}</select>
          <select id="itTier"><option value="1">Мир I</option><option value="2">Мир II</option><option value="3">Мир III</option><option value="4">Мир IV</option></select>
          <input id="itCount" type="number" value="1" min="1" max="50"><button class="btn" data-a="giveItem">Выдать</button></div>
        <div class="row"><label>Комплект</label><select id="itSet"><option value="">— без комплекта —</option>${opt(M.setGroups || M.classes)}</select>
          <button class="btn" data-a="fullSet">Выдать полный комплект</button></div>
        <p class="muted">Если выбран комплект, «Выдать» даёт вещи этого комплекта (слот — из категории).</p>
        <div class="row"><label>Ресурс</label><select id="matId" class="wide">${opt(M.mats)}</select><input id="matN" type="number" value="10" min="1"><button class="btn" data-a="giveMat">Выдать</button></div>
        <details><summary><b>Список вещей (${(p.itemList || []).length})</b> — где лежит и ✕ удалить</summary>
          <table><tr><th>Вещь</th><th>Где</th><th></th></tr>${(p.itemList || []).map((x) => `<tr><td>${esc(x.name)}</td><td><small>${esc(x.where)}</small></td><td><button class="btn danger" data-a="delItem" data-id="${esc(x.id)}" data-n="${esc(x.name)}">✕</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">Пусто</td></tr>'}</table></details>
        <div class="row"><button class="btn danger" data-a="clearItems">Удалить все предметы</button></div>
      </div>

      <div class="card"><h3>↩️ Вернуть из снимка</h3>
        <p class="muted">Если у игрока пропал прогресс: выберите снимок, сравните «в снимке / сейчас» и верните только этого игрока. Остальных не трогает. Всё, что игрок получил после снимка, пропадёт.</p>
        <div class="row"><select id="psSnap" class="wide"><option value="">загрузить список снимков…</option></select><button class="btn" data-a="psCmp">Сравнить</button></div>
        <div id="psOut"></div>
      </div>

      <div class="card"><h3>⭐ Подписка и пропуск</h3>
        ${p.mastery ? `<div class="row"><label>⭐ Мастерство: ${p.mastery.lv} ур. · ${fmtNum(Math.floor(p.mastery.xp))} опыта к следующему</label></div>` : ''}
        <div class="row"><label>Подписка: ${p.subUntil > Date.now() ? 'до ' + new Date(p.subUntil).toLocaleDateString('ru-RU') : 'нет'}</label><input id="subDays" type="number" value="30"><label>дн.</label><button class="btn" data-a="sub">Выдать</button><button class="btn" data-a="subOff">Снять</button></div>
        <div class="row"><label>Орден сезона (уровень пропуска ${p.pass.level})</label><select id="passTier">${['🎖️ Странника (бесплатный)', '🥉 Бронзовый', '🥈 Серебряный', '🥇 Золотой (автобой)', '👑 Чемпиона', '🟢 Купца (торговый)', '🏦 Магната (торговый)', '🛡️ Хранителя', '⚜️ Архонта', '🐉 Дракона', '💠 Вечности'].map((n, i) => `<option value="${i}" ${p.pass.tier === i ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn" data-a="passTier">Выдать</button></div>
        <div class="row"><label>Опыт пропуска</label><input id="passXp" type="number" value="100"><button class="btn" data-a="passXp">Добавить</button> <button class="btn" data-a="passReset">Обнулить прогресс ордена</button> <button class="btn" data-a="survRun">Вернуть попытку выживания</button></div>
        <div class="row"><label>Личная цена ордена${p.passDeal ? ` (сейчас: ${['', 'Бронзовый', 'Серебряный', 'Золотой', 'Чемпиона', 'Купца', 'Магната', 'Хранителя', 'Архонта', 'Дракона', 'Вечности'][p.passDeal.tier]} — ${p.passDeal.stars} ⭐)` : ''}</label>
          <select id="dealTier">${['🥉 Бронзовый', '🥈 Серебряный', '🥇 Золотой', '👑 Чемпиона', '🟢 Купца', '🏦 Магната', '🛡️ Хранителя', '⚜️ Архонта', '🐉 Дракона', '💠 Вечности'].map((n, i) => `<option value="${i + 1}" ${(p.passDeal ? p.passDeal.tier : 6) === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <input id="dealStars" type="number" min="0" placeholder="⭐" value="${p.passDeal ? p.passDeal.stars : ''}"><button class="btn" data-a="passDeal">Задать</button></div>
        <p class="muted">Разово: игрок увидит эту цену у выбранного ордена в окне орденов и заплатит её звёздами или GRAM (без скидки первой покупки). После оплаты цена сгорает. 0 — снять.</p>
      </div>

      <div class="card"><h3>🛡 Модерация</h3>
        <div class="row"><input id="banReason" class="wide" placeholder="Причина" value="${esc(p.banned ? p.banned.reason : '')}">
          ${p.banned ? '<button class="btn ok" data-a="unban">Разбанить</button>' : '<button class="btn danger" data-a="ban">Забанить</button>'}</div>
        <div class="row"><button class="btn" data-a="kick" ${s ? '' : 'disabled'}>Отключить из игры</button><button class="btn danger" data-a="reset">Удалить весь прогресс</button></div>
      </div>

      <div class="card"><h3>📜 Чертежи и ресурсы данжей</h3>
        ${(() => { const M = p.mats || {}, li = (a) => (a && a.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">нет</p>'); return `<b>В сумке</b>${li(M.bag)}<b>В почте (не забрано)</b>${li(M.mail)}<b>Выставлено в Торговом доме</b>${li(M.lots)}<p class="muted">Чертёж тратится только при удачной ковке; ещё уходит в залог заказа на Доске заказов (Дом ремёсел) и при продаже. Сравнить с прошлым днём — по ежедневному бэкапу из Telegram.</p>`; })()}
      </div>
      <div class="card"><h3>♻️ Перерождение</h3>
        <p class="muted">Для игрока, который сам просит начать с нуля. Обнуляются уровень, герои, вещи, золото, материалы, задания. Остаются: GRAM, самоцветы, печати, подписка, ордена, оплаты, клан, друзья, внешний вид, спутники. Награда, которой ни у кого больше нет: имя и сияние Феникса, рамка Феникса, статус над ником, титул «🔥 Перерождённый», спутник (по умолчанию Феникс), бесплатная смена ника, гарантированный легендарный призыв героя и место в «Зале славы» энциклопедии.${(p.reborn || []).length ? `<br>Уже перерождался: ${p.reborn.map((r) => `${new Date(r.at).toLocaleDateString('ru-RU')} (было ${r.lvl} ур.)`).join(', ')}` : ''}</p>
        <div class="row"><label>Статус над ником</label><input id="rbSt" maxlength="16" value="Феникс"></div>
        <div class="row"><label>Спутник</label><select id="rbComp"><option value="">— без спутника —</option>${(p.comps || []).map((c) => `<option value="${c.id}" ${c.id === 'phoenix' ? 'selected' : ''}>${esc(c.name)}${c.own ? ' (уже есть)' : ''}</option>`).join('')}</select></div>
        <div class="row"><label>Самоцветы в подарок</label><input id="rbGems" type="number" min="0" value="0"></div>
        <label class="switch"><input type="checkbox" id="rbHeroes"> Оставить героев (уровень всё равно с нуля)</label>
        <div class="row"><button class="btn danger" data-a="rebirth">Переродить</button></div>
      </div>

      <div class="card"><h3>🧾 Профиль JSON</h3>
        <p class="muted">Ручная правка всего профиля. Игрок будет отключён при сохранении.</p>
        <div class="row"><button class="btn" data-a="rawLoad">Загрузить</button><button class="btn danger" data-a="rawSave">Сохранить</button></div>
        <textarea id="raw" class="hidden" spellcheck="false"></textarea>
      </div>`;

    const body = $('sheetBody');
    const v = (id) => $(id).value;
    api('snapshots').then((r) => { const sel = $('psSnap'); if (!sel || !r.list) return; // снимки для «Вернуть из снимка»
      sel.innerHTML = '<option value="">— снимок —</option>' + r.list.map((x) => `<option value="${x.id}">№${x.id} · ${new Date(x.at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</option>`).join(''); });
    body.onchange = (e) => {
      const t = e.target;
      if (t.dataset.flag) edit(t.dataset.flag, { value: t.checked });
      else if (t.id === 'refPct') edit('refPct', { value: +t.value });
      else if (t.dataset.own) edit(t.checked ? 'giveHero' : 'removeHero', { hero: t.dataset.own });
      else if (t.dataset.lvl) edit('level', { hero: t.dataset.lvl, value: t.value });
      else if (t.dataset.dup) edit('dupes', { hero: t.dataset.dup, value: t.value });
      else if (t.dataset.xp) edit('heroXp', { hero: t.dataset.xp, value: t.value });
      else if (t.dataset.pass !== undefined) edit('passPremium', { value: t.checked });
    };
    body.addEventListener('toggle', (e) => {
      const d = e.target.closest && e.target.closest('[data-hero-block]');
      if (d) openHero = d.open ? d.dataset.heroBlock : openHero === d.dataset.heroBlock ? null : openHero;
    }, true);
    body.onclick = async (e) => {
      if (e.target.matches('summary input')) e.stopPropagation(); // галочка «есть у игрока» не раскрывает блок
      const hb = e.target.closest('[data-h]');
      if (hb) { openHero = hb.dataset.hero; return edit(hb.dataset.h, { hero: hb.dataset.hero, value: Number(hb.dataset.val) }); }
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = b.dataset.a;
      const A = {
        heal: () => edit('heal'), kill: () => edit('kill'), maxTest: () => edit('maxTest'),
        refRevoke: () => { if (confirm('Отвязать всех приглашённых этим игроком? Новые награды за них он не получит, а у приглашённых заберётся неистраченный бонус новичка.')) edit('refRevoke'); },
        teleport: () => edit('teleport', { zone: v('tpZone') }), xp: () => edit('xp', { value: v('xpVal') }),
        goldAdd: () => edit('gold', { value: v('goldVal') }), goldSet: () => edit('gold', { value: v('goldVal'), set: true }),
        gemsAdd: () => edit('gems', { value: v('gemsVal') }), gemsSet: () => edit('gems', { value: v('gemsVal'), set: true }),
        spins: () => edit('spins', { value: v('spinsVal') }), freeSpin: () => edit('freeSpin'), itemSpins: () => edit('itemSpins', { value: v('iSpinsVal') }),
        allHeroes: () => edit('allHeroes'), allLevel: () => edit('level', { value: v('allLvl') }), allDupes: () => edit('dupes', { value: v('allDup') }),
        allSkills: () => edit('skills', { value: 3 }), noSkills: () => edit('skills', { value: 0 }),
        giveItem: () => edit('giveItem', { cat: v('itCat'), rar: v('itRar'), tier: v('itTier'), count: v('itCount'), set: v('itSet') }),
        fullSet: () => edit('fullSet', { set: v('itSet'), rar: v('itRar'), tier: v('itTier') }),
        giveMat: () => edit('giveMat', { mat: v('matId'), count: v('matN') }),
        clearItems: () => confirm('Удалить все предметы игрока?') && edit('clearItems'),
        delItem: () => confirm(`Удалить «${b.dataset.n}»?`) && edit('delItem', { value: b.dataset.id }),
        psCmp: async () => {
          const id = v('psSnap'); if (!id) return toast('Выберите снимок', true);
          const r = await api('snapPlayer', { uid: cur.uid, id: Number(id) }); if (r.error) return;
          const D = (t) => (t ? new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
          const row = (n, a, b) => `<tr><td>${n}</td><td>${a}</td><td>${b}</td></tr>`;
          $('psOut').innerHTML = `<table><tr><th></th><th>В снимке (${D(r.at)})</th><th>Сейчас</th></tr>
            ${row('Уровень', r.snap.level, r.now.level)}${row('Героев', r.snap.heroes, r.now.heroes)}${row('Вещей / надето', `${r.snap.items} / ${r.snap.equipped}`, `${r.now.items} / ${r.now.equipped}`)}
            ${row('Золото', r.snap.gold, r.now.gold)}${row('Самоцветы', r.snap.gems, r.now.gems)}${row('Был в игре', D(r.snap.lastSeen), D(r.now.lastSeen))}
            ${row('Надето', `<small>${r.snap.gear.map(esc).join('<br>')}</small>`, `<small>${r.now.gear.map(esc).join('<br>')}</small>`)}
            ${row('Чертежи и ресурсы данжей', `<small>${(r.snap.bps || []).map(esc).join('<br>') || 'нет'}</small>`, `<small>${(r.now.bps || []).map(esc).join('<br>') || 'нет'}</small>`)}</table>
            <div class="row"><button class="btn danger" data-a="psBack">Вернуть игрока к снимку</button></div>
            <div class="row"><label class="switch"><input type="checkbox" id="psSack"> и материалы мешка добычи</label><button class="btn" data-a="psItems">Вернуть пропавшие вещи письмом</button></div>
            <div id="psItemsOut"></div>`;
        },
        psItems: async () => {
          const id = Number(v('psSnap')), sack = $('psSack').checked;
          const r = await api('snapItems', { uid: cur.uid, id, sack }); if (r.error) return;
          const li = (a) => (a.length ? `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">нет</p>');
          $('psItemsOut').innerHTML = `<b>Вещи, которых сейчас нет ни у кого</b>${li(r.items)}${sack ? `<b>Материалы мешка</b>${li(r.mats)}` : ''}`;
          if (!r.items.length && !r.mats.length) return;
          if ((prompt(`Отправить игроку письмом: вещей ${r.items.length}${sack ? `, материалов ${r.mats.length} видов` : ''}?\nНапишите ВЕРНУТЬ ВЕЩИ для подтверждения:`) || '').trim().toUpperCase() !== 'ВЕРНУТЬ ВЕЩИ') return;
          const r2 = await api('snapItems', { uid: cur.uid, id, sack, apply: 1, confirm: 'ВЕРНУТЬ ВЕЩИ' });
          if (r2.text) toast(r2.text);
        },
        psBack: async () => {
          const id = Number(v('psSnap'));
          if ((prompt(`Вернуть игрока к снимку №${id}? Всё, что он получил после снимка, пропадёт.\nНапишите ВЕРНУТЬ для подтверждения:`) || '').trim().toUpperCase() !== 'ВЕРНУТЬ') return;
          const r = await api('restorePlayer', { uid: cur.uid, id, confirm: 'ВЕРНУТЬ' });
          if (r.player) { toast(r.text); cur = r.player; drawPlayer(); }
        },
        sub: () => edit('sub', { value: v('subDays') }), subOff: () => edit('sub', { value: 0 }), passXp: () => edit('passXp', { value: v('passXp') }), survRun: () => edit('survRun', {}), passReset: () => confirm('Обнулить уровень ордена и полученные награды? Орден останется') && edit('passReset', {}), passTier: () => edit('passTier', { value: v('passTier') }), passDeal: () => edit('passDeal', { tier: v('dealTier'), stars: v('dealStars') }),
        ban: () => confirm('Забанить игрока?') && edit('ban', { reason: v('banReason') }), unban: () => edit('unban'), kick: () => edit('kick'),
        refund: async () => {
          if (!confirm(`Вернуть игроку ${b.dataset.amount || ''} ⭐ за эту покупку? Отменить возврат нельзя.`)) return;
          const r = await api('refund', { uid: cur.uid, charge: b.dataset.charge });
          if (r.player) { cur = r.player; drawPlayer(); }
        },
        gramRefund: async () => {
          if (!confirm(`Сначала переведите игроку ${b.dataset.amount || ''} GRAM с кошелька игры (Tonkeeper). Уже перевели? Отметка вычтет этот платёж из вложений ЗБТ. Отменить нельзя.`)) return;
          const r = await api('markGramRefund', { uid: cur.uid, t: b.dataset.t });
          if (r.player) { cur = r.player; drawPlayer(); }
        },
        reset: () => confirm('Удалить ВЕСЬ прогресс игрока? Это нельзя отменить.') && edit('reset'),
        rebirth: () => prompt('Перерождение: прогресс игрока обнулится, вернуть нельзя (только из снимка). Для подтверждения введите ФЕНИКС') === 'ФЕНИКС'
          && edit('rebirth', { status: v('rbSt'), comp: v('rbComp'), gems: v('rbGems'), keepHeroes: $('rbHeroes').checked }),
        rawLoad: async () => { const r = await api('raw', { uid: cur.uid }); if (r.json) { $('raw').value = JSON.stringify(r.json, null, 2); $('raw').classList.remove('hidden'); } },
        rawSave: async () => {
          if ($('raw').classList.contains('hidden')) return toast('Сначала загрузите профиль', true);
          let json;
          try { json = JSON.parse($('raw').value); } catch (err) { return toast('Ошибка в JSON: ' + err.message, true); }
          if (!confirm('Сохранить профиль? Игрок будет отключён.')) return;
          const r = await api('rawSave', { uid: cur.uid, json });
          if (r.player) { cur = r.player; drawPlayer(); }
        },
      };
      if (A[a]) A[a]();
    };
  }

  // ---------- Мир ----------
  async function drawWorld() {
    const box = $('tab-world');
    const o = await api('overview');
    if (o.error) return;
    const mobs = [...META.mobs].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const RANKS = { '': 'как задумано', normal: 'обычный', magic: 'усиленный', rare: 'редкий', mini: 'полубосс', boss: 'босс', world: 'мировой босс', summon: 'призванный' };
    box.innerHTML = `<p class="muted tab-hint">Ручные инструменты мира: создать монстров, начать осаду, очистить зоны.</p>
      <div class="card"><h3>👾 Создать монстров</h3>
        <div class="row"><input id="mobQ" class="wide" placeholder="Поиск монстра"></div>
        <div class="row"><select id="mobType" class="wide" size="6">${mobs.map((m) => `<option value="${m.id}">${esc(m.name)} · ${esc(RANKS[m.rank] || m.rank)}</option>`).join('')}</select></div>
        <div class="row"><label>Ур.</label><input id="mobLvl" type="number" value="10" min="1" max="60"><label>Кол-во</label><input id="mobN" type="number" value="1" min="1" max="30">
          <select id="mobRank">${Object.entries(RANKS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
        <div class="row"><label>Где</label><select id="mobAt" class="wide">
          ${o.sessions.map((s) => `<option value="u:${esc(s.uid)}">рядом с ${esc(s.name)} (${esc(s.zoneName)})</option>`).join('')}
          ${META.zones.map((z) => `<option value="z:${esc(z.id)}">${esc(z.name)} — у входа</option>`).join('')}</select>
          <button id="mobBtn" class="btn primary">Создать</button></div>
        <div class="row"><label>Осада замков</label><button id="siegeNow" class="btn">🏰 Начать осаду сейчас (по поданным заявкам)</button></div>
      </div>
      <div class="card"><h3>🧹 Очистка</h3>
        <div class="row"><button id="clearAll" class="btn danger">Удалить всех монстров во всех зонах</button></div>
        <p class="muted">Монстры в данжах появятся заново при следующем входе. Очистить отдельную зону можно на вкладке «Обзор».</p></div>`;
    $('mobQ').oninput = () => {
      const q = $('mobQ').value.toLowerCase();
      for (const o2 of $('mobType').options) o2.hidden = q && !o2.textContent.toLowerCase().includes(q);
    };
    $('mobBtn').onclick = () => {
      const type = $('mobType').value;
      if (!type) return toast('Выберите монстра', true);
      const at = $('mobAt').value;
      if (!at) return toast('Выберите место', true);
      api('spawn', { type, level: $('mobLvl').value, count: $('mobN').value, rank: $('mobRank').value || undefined, ...(at[0] === 'u' ? { uid: at.slice(2) } : { zone: at.slice(2) }) });
    };
    $('siegeNow').onclick = () => confirm('Начать осаду всех замков сейчас? Казна раздастся владельцам, заявки уйдут в ход.') && api('siegeNow', {});
    $('clearAll').onclick = () => confirm('Удалить всех монстров?') && api('clearZone', {});
  }

  // ---------- Настройки ----------
  // ---------- ⚙️ Сервер: множители, нагрузка, режимы, открытие игры, обнуление ----------
  let setSub = 'bal'; // подвкладка «⚙️ Сервер»: bal — баланс, srv — работа сервера, zbt — архив ЗБТ
  async function drawSettings() {
    const [r, ov] = await Promise.all([api('settings'), api('overview').catch(() => ({}))]);
    if (r.error) return;
    const s = r.settings;
    const SUBS = [['bal', '📈 Баланс'], ['srv', '🛡 Работа сервера'], ['zbt', '🗄 Архив ЗБТ']];
    $('tab-settings').innerHTML = `
      <p class="muted tab-hint">Как работает сервер. Изменения во вкладках «Баланс» и «Работа сервера» — кнопкой «Сохранить» внизу.</p>
      <div class="row" id="setSubs">${SUBS.map(([k, n]) => `<button class="btn${k === setSub ? ' primary' : ''}" data-sub="${k}">${n}</button>`).join('')}</div>
      <div data-part="bal">
      <div class="card"><h3>📈 Множители</h3>
        <div class="row"><label class="grow">Опыт</label><input id="sXp" type="number" step="0.1" value="${s.xpMult}"></div>
        <div class="row"><label class="grow">Золото</label><input id="sGold" type="number" step="0.1" value="${s.goldMult}"></div>
        <div class="row"><label class="grow">Шанс добычи с обычных монстров</label><input id="sDrop" type="number" step="0.1" value="${s.dropMult}"></div>
        <p class="muted">1 — обычно, 2 — вдвое больше. Удобно для событий «двойной опыт» и для тестов.</p></div>
      <div class="card"><h3>⏳ Длина уровней 50–59</h3>
        <div class="row"><label class="grow">Опыт с 50 до 60 уровня, млн</label><input id="sXpHi" type="number" step="10" min="1" max="100000" value="${s.xpHiM ?? 400}"></div>
        ${(() => { const x = r.xpInfo || {}, mln = (v) => (v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' млн', days = (v) => (v > 0 ? Math.round(x.need / v) + ' дн.' : '—');
          return `<p class="muted">Сейчас 50→60 = <b>${mln(x.need || 0)}</b> опыта. Опыт за вчера у игроков 45+ уровня (их ${x.n || 0}): медиана ${mln(x.med || 0)} — до 60 за ${days(x.med)}; активные (верхние 10%) ${mln(x.top || 0)} — за ${days(x.top)}; самый активный ${mln(x.max || 0)} — за ${days(x.max)}</p>
          <p class="muted">Цель — самый активный доходит с 50 до 60 за 90–120 дней. Если «самый активный … за N дн.» меньше 90 — увеличьте запас: новый = запас × 105 ÷ N. Каждый следующий уровень на 7% длиннее предыдущего. Меняется сразу, без выкладки; уровни и накопленный опыт героев не пропадают.</p>`; })()}</div>
      </div><div data-part="srv">
      <div class="card"><h3>🛡 Нагрузка</h3>
        <div class="row"><label class="grow">Предел онлайна (0 — без предела)</label><input id="sMaxOn" type="number" step="10" value="${s.maxOnline ?? 160}"></div>
        <div class="row"><label><input type="checkbox" id="sPerf" ${s.perfMode ? 'checked' : ''}> <b>Эконом-режим</b>: реже рассылка состояния мира — сервер держит больше игроков, движение чуть менее плавное</label></div>
        <p class="muted">Сверх предела игроки ждут в очереди (видят своё место, входят сами). Админы и тестеры — без очереди. Ориентир: следите за «Нагрузкой» (задержка p99 выше 50 мс — сервер не успевает).</p></div>
      <div class="card"><h3>🔧 Технические работы</h3>
        <label class="switch"><input id="sMaint" type="checkbox" ${s.maintenance ? 'checked' : ''}> Технические работы (вход только тестерам)</label></div>
      ${ov && ov.storage ? storageCard(ov.storage) : ''}
      </div><div data-part="zbt">
      <p class="muted">Старые настройки закрытого теста и открытия игры. Обычно сюда заходить не нужно.</p>
      <div class="card"><h3>🧪 Режим ЗБТ</h3><p class="muted">Включён — перед каждой покупкой (Stars и GRAM, в игре и в лобби) игрок видит предупреждение: идёт ЗБТ, будет вайп, покупки до вайпа вернём. Сохраняется кнопкой «Сохранить» внизу вкладки.</p>
        <div class="row"><label><input type="checkbox" id="sZbt" ${s.zbt ? 'checked' : ''}> Предупреждать о ЗБТ перед покупкой</label></div>
        <div class="row" style="display:none"><label><input type="checkbox" id="sBal2" ${s.bal2 ? 'checked' : ''}> <b>Новый баланс</b> (ЗБТ, включён): прокачка по ступеням: ~160 ч до 30, ~1300–1500 ч до 50, монстры крепче с 10 ур., опыт группы и клана, автобой ×0,6, добыча и золото реже</label></div></div>
      <div class="card"><h3>🚀 Релиз (конец ЗБТ)</h3>${(() => { const msk = (t) => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }); const R = s.relRem || {};
          if (s.zbtReleased) return `<p>✅ Релиз проведён ${msk(s.zbtReleased)} МСК. Сезон орденов идёт от этого момента.</p>`;
          return `<p class="muted">${s.releaseAt ? `Релиз: <b>${msk(s.releaseAt)} МСК</b>` : 'Дата не задана'}. В лобби — отсчёт. Бот напомнит всем за 3 дня, за сутки и за час${['d3', 'd1', 'h1'].some((k) => R[k]) ? ` (уже отправлено: ${['d3', 'd1', 'h1'].filter((k) => R[k]).map((k) => ({ d3: '3 дня', d1: 'сутки', h1: 'час' })[k]).join(', ')})` : ''}; в чат игры — за 30, 10 и 1 минуту.</p>
          <p class="muted">Включено «провести самому» — в назначенное время сервер сам: сохранит снимок базы → обнулит всех, кроме аккаунтов администраторов, с подарками ветеранам ЗБТ и кредитом ×1,5 → выключит режим ЗБТ → разошлёт ботом «Игра открыта». Вам придёт сообщение. Если кто-то ещё ждёт возврата звёзд — релиз не пройдёт, придёт предупреждение.</p>
          <div class="row"><input id="sRel" type="datetime-local" value="${s.releaseAt ? new Date(s.releaseAt + 3 * 36e5).toISOString().slice(0, 16) : ''}"><span class="muted">МСК</span><button class="btn" id="sRelSet">Задать</button></div>
          <div class="row"><label><input type="checkbox" id="sRelAuto" ${s.releaseAuto ? 'checked' : ''}> Провести релиз самому в это время</label></div>`; })()}</div>
      <div class="card"><h3>🏰 Открытие игры</h3>${s.launchLog ? `<p>📨 Сообщение об открытии разослано ${new Date(s.launchLog.at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК (открытие на ${new Date(s.launchLog.openAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК): ${s.launchLog.n} игрокам, доставлено ${s.launchLog.ok}, не доставлено ${s.launchLog.fail}</p>` : '<p class="muted">📨 Сообщение об открытии ещё не рассылалось (с этой версии рассылка записывается здесь).</p>'}
        <p class="muted">${s.openAt && s.openAt > Date.now() ? `Открытие: <b>${new Date(s.openAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК</b> — до этого входят только админы и тестеры, в лобби — отсчёт и «Напомнить»` : 'Игра открыта. Задайте дату — в лобби появится отсчёт. Первые 3 дня после открытия каждый новый вход получает подарок основателя.'}</p>
        <div class="row"><input id="sOpen" type="datetime-local" value="${s.openAt ? new Date(s.openAt + 3 * 36e5).toISOString().slice(0, 16) : ''}"><span class="muted">время МОСКОВСКОЕ (МСК)</span><button class="btn" id="sOpenSet">Задать</button><button class="btn danger" id="sOpenNow">Открыть сейчас</button></div>
        <div class="row"><label class="grow">Показывать общий онлайн, когда игроков не меньше</label><input id="sOnMin" type="number" min="0" value="${s.onlineMin ?? 20}"></div>
        <p class="muted">Меньше — в лобби и городе пишется, сколько героев в данжах и у мирового босса (это тоже правда, но звучит живее).</p></div>
      <div class="card"><h3>🧹 Обнуление перед стартом</h3>
        <p class="muted">Удаляет всех игроков, кроме указанных: прогресс, предметы, лоты Торгового дома, кланы. <b>GRAM не трогает</b>: балансы, заявки на вывод и журнал сохраняются, замороженное в заявках на покупку возвращается на балансы, казна владык раздаётся участникам; право на вывод (30 ур., 7 дней) сохраняется. Перед удалением автоматически сохраняется снимок базы (Обзор → Снимки), из него можно восстановить. Игроки начнут заново при следующем входе.</p>
        <div class="row"><label>Оставить</label><input id="sWipeKeep" class="wide" placeholder="tg80769030 (через запятую)"></div>
        <label class="switch"><input type="checkbox" id="sWipeRel"> Релиз: выдать подарки «Ветеран ЗБТ» (рамка, титул, 💎 по уровню: 50/100/150/250/350/500) и самоцветы ×1,5 за оставленные вложения; выбор «вернуть/оставить» закроется. Без галочки — тестовое обнуление, наследие ЗБТ копится дальше</label>
        <div class="row"><button class="btn danger" id="sWipe">Обнулить всех, кроме указанных</button></div></div>
      </div>
      <div class="row" id="sSaveRow"><button id="sSave" class="btn primary">Сохранить</button>${ov && ov.storage && ov.storage.db ? '' : '<button id="sDisk" class="btn">Записать данные игроков на диск</button>'}</div>`;
    const showSub = () => {
      document.querySelectorAll('#tab-settings [data-part]').forEach((x) => { x.hidden = x.dataset.part !== setSub; });
      document.querySelectorAll('#setSubs [data-sub]').forEach((b) => b.classList.toggle('primary', b.dataset.sub === setSub));
      $('sSaveRow').hidden = setSub === 'zbt';
    };
    $('setSubs').onclick = (e) => { const b = e.target.closest('[data-sub]'); if (b) { setSub = b.dataset.sub; showSub(); } };
    $('tab-settings').onclick = (e) => { if (e.target.closest('[data-snaps]')) openSnaps(); };
    showSub();
    $('sSave').onclick = async () => {
      if ($('sMaint').checked && !s.maintenance && !confirm('Включить техработы? Все игроки, кроме тестеров, будут отключены.')) return;
      await api('settings', { set: { maxOnline: $('sMaxOn').value, perfMode: $('sPerf').checked, xpMult: $('sXp').value, xpHiM: $('sXpHi').value, goldMult: $('sGold').value, dropMult: $('sDrop').value, freeSpins: false, maintenance: $('sMaint').checked, zbt: $('sZbt').checked, bal2: $('sBal2').checked } });
      drawSettings();
    };
    if ($('sDisk')) $('sDisk').onclick = () => api('save');
    $('sWipe').onclick = async () => {
      const keep = $('sWipeKeep').value.split(/[\s,]+/).filter(Boolean);
      if (!keep.length) return toast('Укажите, кого оставить (например tg80769030)', true);
      const rel = $('sWipeRel').checked;
      const word = prompt(`${rel ? 'РЕЛИЗ: подарки ветеранам и компенсация доната.\n' : 'Тестовое обнуление.\n'}Будут удалены ВСЕ игроки, кроме: ${keep.join(', ')}.\nДля подтверждения введите слово ОБНУЛИТЬ`);
      if (word === null) return;
      const r = await api('wipeAll', { keep, confirm: word.trim(), release: rel });
      toast(r.error || r.text, !!r.error);
    };
    $('sOpenSet').onclick = async () => { const v = $('sOpen').value; if (!v) return toast('Выберите дату и время', true); const t = Date.parse(v + ':00+03:00'); if (!t) return toast('Неверная дата', true); if (!confirm(`Открытие: ${new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} по Москве. Верно?`)) return; await api('settings', { set: { openAt: t } }); drawSettings(); };
    if ($('sRelSet')) {
      $('sRelSet').onclick = async () => { const v = $('sRel').value; if (!v) return toast('Выберите дату и время', true); const t = Date.parse(v + ':00+03:00'); if (!t) return toast('Неверная дата', true);
        if (!confirm(`Релиз ${new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК?`)) return; await api('settings', { set: { releaseAt: t } }); drawSettings(); };
      $('sRelAuto').onchange = async () => { await api('settings', { set: { releaseAuto: $('sRelAuto').checked } }); toast($('sRelAuto').checked ? 'Релиз пройдёт сам в назначенное время' : 'Автоматический релиз выключен — проведите вручную'); };
    }
    $('sOpenNow').onclick = async () => { if (!confirm('Открыть игру сейчас для всех?')) return; await api('settings', { set: { openAt: Date.now() } }); drawSettings(); };
    $('sOnMin').onchange = () => api('settings', { set: { onlineMin: $('sOnMin').value } });
  }

  // ---------- 🎉 Ивенты: запуск сразу или по расписанию, идущие, итоги и выплата GRAM ----------
  async function drawEvents() {
    const box = $('tab-events');
    const r = await api('events', {});
    if (r.error) return;
    const D = (t) => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const runs = r.catalog.filter((e) => e.run), idle = r.catalog.filter((e) => !e.run);
    const res = r.results.filter((x) => x.gram > 0 && !x.paid);
    box.innerHTML = `<p class="muted tab-hint">Ни один ивент не идёт сам. Выберите ивент, срок и время начала — игроки получат сообщение в игре и от бота. Описание каждого ивента — в docs/EVENTS.md.</p>
      <div class="card" id="payCard"><h3>💠 Выплаты GRAM</h3>
        <small class="muted">Всё, что ждёт вашей кнопки, — здесь. GRAM ивентов уходят призёрам сами через 3 часа после конца — если в таблице накрутка, нажмите «Не платить». Можно выплатить и сразу. «Искры недели» платятся сами, «Кровавый сад» — только кнопкой.</small>
        ${res.map((x) => `<h4>⏳ ${x.icon} ${esc(x.name)} · закончился ${D(x.at)} · ${x.gram} GRAM${x.auto ? ` · уйдёт сам ${D(x.auto)} МСК, если не нажать «Не платить»` : ''}</h4>
        <table><tr><th>#</th><th>Игрок</th><th>Очки</th><th>GRAM</th></tr>${x.list.filter((w) => w.gram > 0).map((w) => `<tr><td>${w.place}</td><td>${esc(w.name)}${w.clan ? ` <small class="muted">[${esc(w.clan)}]</small>` : ''}<br><small class="muted">${esc(w.uid)}</small></td><td>${w.score}</td><td><b>${w.gram}</b></td></tr>`).join('')}</table>
        <div class="row"><button class="btn primary" data-pay="${x.idx}">Выплатить ${x.gram} GRAM</button><button class="btn danger" data-nopay="${x.idx}">Не платить</button></div>`).join('')}
        <div id="payBlood"></div>
        <p id="payNone" class="muted"${res.length ? ' hidden' : ''}>✅ Сейчас ничего не ждёт выплаты</p>
        <h4>Последние итоги</h4>
        ${r.results.slice(0, 8).map((x) => `<div><small>${x.icon} ${esc(x.name)} · ${D(x.at)} · ${x.gram ? `${x.gram} GRAM · ${x.paid > 0 ? '✅ выплачено' : x.paid < 0 ? '❌ не платили' : '⏳ ждёт'}` : 'без GRAM'} · призёров ${x.list.length}</small></div>`).join('') || '<small class="muted">Пока нет</small>'}
        <div id="payHist"></div>
        <small class="muted">Кто именно получил — «📜 Прошедшие» внизу вкладки (раскройте «Все призёры»).</small></div>
      <div class="card"><h3>▶️ Идут и запланированы (${runs.length})</h3>${runs.length ? runs.map((e) => `<div class="row"><span class="grow"><b>${e.icon} ${esc(e.name)}</b> ${e.run.live ? '<span class="tag">идёт</span>' : `<span class="tag">начнётся ${D(e.run.start)}</span>`}
          <br><small class="muted">до ${D(e.run.end)} МСК · участников ${e.run.players}${e.run.gram ? ` · фонд ${e.run.gram} GRAM` : ''}${e.run.target ? ` · цель: ${esc(e.run.target)}` : ''}</small>
          ${e.run.top.length ? `<br><small>${e.run.top.slice(0, 5).map((t, i) => `${i + 1}. ${esc(t.name)} — ${t.score}`).join(' · ')}</small>` : ''}</span>
          <button class="btn small" data-stop="${e.id}" data-pay="1">Завершить с наградами</button><button class="btn small danger" data-stop="${e.id}">Отменить</button></div>`).join('') : '<p class="muted">Сейчас ничего не идёт</p>'}</div>
      <div id="sparksCard"></div>
      <div id="lotCard"></div>
      <div id="bloodCard"></div>
      <div id="clanCheckCard"></div>
      <div class="card"><h3>🗂 Каталог ивентов</h3>${idle.map((e) => `<div class="row ev-cat" data-id="${e.id}"><span class="grow"><b>${e.icon} ${esc(e.name)}</b>${e.soon ? ' <span class="tag">в разработке</span>' : ''}<br><small class="muted">${esc(e.short)}</small></span>
        ${e.soon ? '' : `<label>дней <input type="number" class="evDays" min="1" max="31" value="${e.days}" style="width:56px"></label>
          <input type="datetime-local" class="evAt" title="Пусто — сразу. Время МСК">
          ${e.id === 'hunt' ? '<select class="evTier"><option value="1">мир I</option><option value="2">мир II</option><option value="3">мир III</option><option value="4">мир IV</option></select>' : ''}
          ${e.gramDefault ? `<label><input type="checkbox" class="evGram"> фонд ${e.gramFund} GRAM</label>` : ''}
          <button class="btn small primary" data-start="${e.id}">Запустить</button>`}</div>`).join('')}
        <p class="muted">Время начала — московское; пусто — начнётся сразу. Фонд GRAM: топ-10 получает GRAM после вашего подтверждения здесь же.</p></div>
      ${r.results.length ? `<div class="card"><h3>📜 Прошедшие</h3>${r.results.slice(0, 10).map((x) => `<div class="row"><small class="grow">${x.icon} ${esc(x.name)} · ${D(x.at)} · призёров ${x.list.length}${x.gram ? ` · ${x.gram} GRAM ${x.paid > 0 ? '✅ выплачено' : x.paid < 0 ? '❌ не платили' : '⏳ ждут'}` : ''}${x.list[0] ? ` · 1 место: ${esc(x.list[0].clan || x.list[0].name)}` : ''}</small></div>
        ${x.list.length ? `<details><summary class="muted">Все призёры (${x.list.length})</summary><table><tr><th>#</th><th>Игрок</th><th>Очки</th><th>Награда</th></tr>${x.list.map((w) => `<tr data-uid="${esc(w.uid)}" style="cursor:pointer"><td>${w.place}</td><td>${esc(w.name)}${w.clan ? ` <small class="muted">[${esc(w.clan)}]</small>` : ''}</td><td>${fmtNum(w.score)}</td><td><small>${esc(w.reward)}${w.gram ? ` · ${w.gram} GRAM` : ''}</small></td></tr>`).join('')}</table></details>` : ''}`).join('')}</div>` : ''}`;
    // «Кровавый сад» — свой недельный рейтинг и выплата (включается из каталога)
    // «Кровавый сад»: живой рейтинг недели и итоги прошлой — выплата GRAM призёрам после проверки
    api('blood', {}).then((bl) => {
      if (!bl || bl.error) return;
      const r = bl.res, c = document.createElement('div'); c.className = 'card';
      const row = (x) => `<tr><td>${x.place || ''}</td><td>${esc(x.name)}<br><small class="muted">${esc(x.uid)}</small></td><td>${x.pts}</td><td>${x.kills} / ${x.uniq}</td>${x.gram !== undefined ? `<td><b>${x.gram}</b></td>` : ''}</tr>`;
      c.innerHTML = `<h3>🩸 Кровавый сад ${bl.on ? '' : '<span class="tag">выключен</span>'}</h3>
        <small class="muted">Недельный ивент убийств в опасных данжах. «Убийств / разных жертв»: если жертв мало, а убийств много — похоже на накрутку своими аккаунтами.</small>
        ${r ? `<h4>Итоги недели с ${esc(r.wk)} ${r.paid > 0 ? '· ✅ GRAM выплачены' : r.paid < 0 ? '· ❌ выплата отменена' : '· ⏳ ждут выплаты'}</h4>
          <table><tr><th>#</th><th>Игрок</th><th>Очки</th><th>Убийств / жертв</th><th>GRAM</th></tr>${r.list.map(row).join('') || '<tr><td colspan="5">Призёров нет</td></tr>'}</table>
          ${!r.paid && r.list.length ? '<div class="row"><button class="btn primary" data-blood="pay">Выплатить GRAM призёрам</button><button class="btn danger" data-blood="cancel">Не платить</button></div>' : ''}` : ''}
        <h4>Эта неделя (с ${esc(bl.wk || '')})</h4>
        <table><tr><th></th><th>Игрок</th><th>Очки</th><th>Убийств / жертв</th></tr>${bl.live.map(row).join('') || '<tr><td colspan="4">Пока никого</td></tr>'}</table>
        `;
      $('bloodCard').replaceWith(c);
      if (r) {
        const gs = Math.round(r.list.reduce((a, x) => a + (x.gram || 0), 0) * 100) / 100;
        const pb = $('payBlood'), ph = $('payHist');
        if (pb && !r.paid && r.list.length) {
          pb.innerHTML = `<h4>⏳ 🩸 Кровавый сад · неделя с ${esc(r.wk)} · ${gs} GRAM</h4><small class="muted">Таблица призёров — в карточке «🩸 Кровавый сад» ниже.</small>
            <div class="row"><button class="btn primary" data-blood="pay">Выплатить ${gs} GRAM</button><button class="btn danger" data-blood="cancel">Не платить</button></div>`;
          const pn = $('payNone'); if (pn) pn.hidden = true;
        }
        if (ph) ph.insertAdjacentHTML('beforeend', `<div><small>🩸 Кровавый сад · неделя с ${esc(r.wk)} · ${gs} GRAM · ${r.paid > 0 ? '✅ выплачено' : r.paid < 0 ? '❌ не платили' : r.list.length ? '⏳ ждёт' : 'призёров нет'}</small></div>`);
      }
    });
    // Лотерея Фортуны: неделя, призы GRAM и подарки Telegram, ручная отправка подарков (server/lottery.js)
    api('lottery').then((L) => {
      const holder = $('lotCard'); if (!holder || !L || L.error) return;
      const c = document.createElement('div'); c.className = 'card';
      const D2 = (t) => new Date(t).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
      c.innerHTML = `<h3>🎟️ Лотерея Фортуны ${L.set.on ? '<span class="tag">включена</span>' : '<span class="tag">выключена</span>'}</h3>
        <small class="muted">Розыгрыш сам — воскресенье 19:00 МСК (ближайший ${D2(L.at)} МСК). Сейчас: участников ${L.players}, билетов ${L.tickets.toLocaleString('ru-RU')}, фонд ${L.gold.toLocaleString('ru-RU')} 💰 и ${L.gems} 💎, призов ${L.prizes}${L.extra ? ` (из них переходящих ${L.extra})` : ''}.<br>
        Призы GRAM и подарки Telegram — только по обычным билетам, игрокам из Telegram, не больше одного на аккаунт. GRAM приходят с удержанием 3 дня (как призы ивентов). Подарок бот отправляет сам со звёзд бота; если не вышло — он появится ниже, отправьте вручную.</small>
        <div class="row"><label><input type="checkbox" id="lotOn" ${L.set.on ? 'checked' : ''}> включена</label>
          <label>GRAM-призы <input id="lotGram" value="${esc(L.set.gram)}" placeholder="5, 3, 2, 1" style="width:140px"></label>
          <label>подарков <input id="lotGifts" type="number" min="0" max="10" value="${L.set.gifts}" style="width:56px"></label>
          <label>по ⭐ <input id="lotStars" type="number" min="15" max="500" value="${L.set.giftStars}" style="width:64px"></label>
          <button class="btn primary" id="lotSave">Сохранить</button></div>
        <div class="row"><label><input type="checkbox" id="lotSj" ${L.set.sj ? 'checked' : ''}> 💎 Супер-джекпот</label>
          <small class="muted">${(L.sj || []).map(([a, N]) => `${a} GRAM — 1 на ${Math.round(N / (L.sjBoost || 1)).toLocaleString('ru-RU')}`).join(' · ')} обычных билетов. Сейчас обычных билетов: ${(L.M || 0).toLocaleString('ru-RU')}</small></div>
        <div class="row"><b>Буст до розыгрыша: ×${L.sjBoost || 1}</b> ${[1, 2, 3, 5].map((b) => `<button class="btn${(L.sjBoost || 1) === b ? ' primary' : ''}" data-sjb="${b}">×${b}</button>`).join(' ')}
          <small class="muted">Шанс растёт у всех одинаково, игрокам сразу объявляется, записывается в итоги. На следующей неделе — снова ×1.</small></div>
        <div class="row"><label><input type="checkbox" id="lotEarn" ${L.set.earn ? 'checked' : ''}> 📣 Рассылка ботом о бесплатном заработке</label>
          <button class="btn" data-ec="week" data-t="1">Проба: сводка</button> <button class="btn" data-ec="lot" data-t="1">Проба: лотерея</button>
          <button class="btn" data-ec="week">Разослать сводку всем сейчас</button></div>
        <small class="muted">Сама: понедельник и четверг в 12:00 МСК. Всем игрокам Telegram, кроме отключивших уведомления. Проба — только администраторам. Галочка сохраняется кнопкой «Сохранить».</small>
        <small class="muted">GRAM-призы — суммы через запятую (каждая — отдельный приз). Пусто — без GRAM. Изменения действуют на ближайший розыгрыш.</small>
        <h4>Подарки и GRAM к выдаче (${L.pend.length})</h4>
        ${L.pend.length ? `<table><tr><th>Игрок</th><th>Приз</th><th>Состояние</th><th></th></tr>${L.pend.map((x) => `<tr><td>${esc(x.name)}<br><small class="muted">${esc(x.uid)}</small></td><td>${esc(x.prize)}</td><td>${x.manual ? '⚠️ отправить вручную' : x.claimed ? '✅ получен' : `ждёт игрока до ${D2(x.until)}`}</td><td>${x.manual ? `<button class="btn small" data-lg="${esc(x.uid)}" data-id="${esc(x.id)}">Отправил</button>` : ''}</td></tr>`).join('')}</table>` : '<p class="muted">Нет</p>'}
        ${L.hist.length ? `<h4>Прошлые розыгрыши</h4>${L.hist.map((h) => `<div><small>${esc(h.id)}: участников ${h.players}, билетов ${h.T}, разыграно ${h.won} из ${h.all}</small></div>`).join('')}` : ''}`;
      c.querySelector('#lotSave').onclick = async (e) => {
        e.stopPropagation();
        const r = await api('lotterySet', { sj: $('lotSj').checked, earn: $('lotEarn').checked, on: $('lotOn').checked, gram: $('lotGram').value, gifts: $('lotGifts').value, giftStars: $('lotStars').value });
        toast(r.error || r.text, !!r.error); if (!r.error) drawEvents();
      };
      c.querySelectorAll('[data-ec]').forEach((b) => { b.onclick = async (e) => { e.stopPropagation(); if (!b.dataset.t && !confirm('Разослать сводку о заработке всем игрокам сейчас?')) return; const r = await api('earnCast', { kind: b.dataset.ec, test: !!b.dataset.t }); toast(r.error || r.text, !!r.error); }; });
      c.querySelectorAll('[data-sjb]').forEach((b) => { b.onclick = async (e) => { e.stopPropagation(); if (+b.dataset.sjb > 1 && !confirm(`Включить буст супер-джекпота ×${b.dataset.sjb} до розыгрыша? Игрокам сразу уйдёт объявление`)) return; const r = await api('lotterySj', { boost: +b.dataset.sjb }); toast(r.error || r.text, !!r.error); if (!r.error) drawEvents(); }; });
      c.querySelectorAll('[data-lg]').forEach((b) => { b.onclick = async (e) => { e.stopPropagation(); const r = await api('lotteryGift', { uid: b.dataset.lg, id: b.dataset.id }); toast(r.error || r.text, !!r.error); if (!r.error) drawEvents(); }; });
      holder.replaceWith(c);
    });
    // «Искры недели»: фонд GRAM на неделю делится между всеми, кто играл (server/sparks.js)
    api('sparks').then((sp) => {
      const holder = $('sparksCard'); if (!holder || !sp || sp.error) return;
      { const ph = $('payHist'); if (ph && sp.res[0]) ph.insertAdjacentHTML('beforeend', `<div><small>✨ Искры недели · неделя с ${esc(sp.res[0].wk)} · ✅ выплачено ${sp.res[0].paid} GRAM, игроков ${sp.res[0].n} (сами)</small></div>`); }
      const c = document.createElement('div'); c.className = 'card';
      const row = (x) => `<tr data-uid="${esc(x.uid)}" style="cursor:pointer"><td>${esc(x.name)}<br><small class="muted">${esc(x.uid)}</small></td><td>${x.n}</td><td>${x.b} / ${x.x} / ${x.a || 0}</td><td><b>${x.gram}</b></td></tr>`;
      const ec = sp.econ || {};
      c.innerHTML = `<h3>✨ Искры недели ${sp.budget > 0 ? '<span class="tag">включено</span>' : '<span class="tag">выключено</span>'}</h3>
        <small class="muted">Сумма на неделю делится между всеми, кто играл руками (не автобой): минута боя в данже — 1 искра, до ${sp.cfg.dayBase} в день (≈2,5 ч) и ${sp.cfg.weekBase} в неделю.
        Опасный данж — бонусные искры сверху (до ${sp.cfg.dayBonus} в день): +${sp.cfg.pkMin} за минуту боя, +${sp.cfg.pvp} за убийство игрока, +${sp.cfg.boss} за босса, +${sp.cfg.mini} за полубосса.
        Одному — не больше ${Math.round(sp.cfg.shareCap * 100)}% фонда, минимум ${sp.cfg.minWeek} искр за неделю. Выплата — сама, в понедельник 00:00 МСК, на GRAM-кошелёк (вывод через 3 дня, заявки на вывод — как обычно, через вас).
        Неразданное (мало игроков) переходит на следующую неделю, но не больше суммы недели. Больше фонда не уйдёт никогда.</small>
        <div class="row"><label>GRAM в неделю <input id="spBudget" type="number" min="0" step="1" value="${sp.budget}" style="width:90px"></label>
          <label>с уровня <input id="spLv" type="number" min="1" max="60" value="${sp.minLv}" style="width:60px"></label>
          <label>аккаунт старше, дн. <input id="spAge" type="number" min="0" max="60" value="${sp.ageDays}" style="width:60px"></label>
          <label>одному до, GRAM <input id="spMax" type="number" min="0" step="0.1" value="${sp.maxOne || 0}" style="width:70px"></label>
          <label>выплата от, GRAM <input id="spMin" type="number" min="0" step="0.01" value="${sp.minPay || 0}" style="width:70px"></label>
          <label>+ % дохода игры <input id="spPct" type="number" min="0" max="50" step="1" value="${sp.pct || 0}" style="width:60px"></label>
          <button class="btn primary" id="spSave">Сохранить</button></div>
        <small class="muted">0 — выключено. Сумма действует на текущую неделю. «Одному до» — потолок на игрока (0 — только 5% фонда), сверх него делится между остальными. «Выплата от» — меньшие суммы не платятся и остаются в фонде.</small>
        <small class="muted">🤖 Автобой тоже даёт искры: ${sp.cfg.autoMin} за минуту, до ${sp.cfg.dayAuto} в день; доля за них — не больше ${sp.cfg.autoGramDay} GRAM в день, срезанное остаётся в фонде.<br>
        💰 «% дохода игры» (0–50): в понедельник к фонду добавляется этот процент чистого дохода прошлой недели. Чистый доход (только GRAM, Stars не считаются) = покупки за GRAM + комиссии Торгового дома и вывода − все призы GRAM (лига, лотерея, бонусы, рефералы, замки; кроме самих Искр). Если доход ≤ 0 — ничего не добавляется. Свою сумму «GRAM в неделю» можно оставить или поставить 0.</small>
        <p><b>Доход этой недели (пока):</b> покупки ${ec.shop || 0} · комиссии ${(ec.fee || 0) + (ec.wfee || 0)} · призы −${ec.out || 0} → <b>чистый ${ec.net || 0} GRAM</b>${sp.pct ? `, в фонд пойдёт ≈ ${Math.max(0, Math.floor((ec.net || 0) * sp.pct) / 100)} GRAM` : ''}</p>
        <h4>Неделя с ${esc(sp.wk || '')} · фонд ${sp.pool} GRAM${sp.carry ? ` (из них перенос ${sp.carry})` : ''}${sp.add ? ` (из них доход игры ${sp.add})` : ''}</h4>
        <small>Набирали искры: ${sp.earners} · проходят условия: ${sp.qualified} · всего искр: ${sp.sum.toLocaleString('ru-RU')} · если закончить сейчас, будет выплачено ${sp.willPay} GRAM</small>
        <table><tr><th>Игрок</th><th>Искры</th><th>Обычные / бонус / авто</th><th>GRAM сейчас</th></tr>${sp.live.map(row).join('') || '<tr><td colspan="4">Пока никого</td></tr>'}</table>
        ${sp.res.map((r) => `<details><summary class="muted">Неделя с ${esc(r.wk)}: фонд ${r.pool}, выплачено ${r.paid} GRAM, игроков ${r.n}</summary>
          <table><tr><th>Игрок</th><th>Искры</th><th>Обычные / бонус / авто</th><th>GRAM</th></tr>${r.list.map(row).join('') || '<tr><td colspan="4">Никого</td></tr>'}</table></details>`).join('')}`;
      c.querySelector('#spSave').onclick = async (e) => {
        e.stopPropagation();
        const b = Number($('spBudget').value);
        if (b > 0 && !confirm(`Каждую неделю будет раздаваться до ${b} GRAM. Сохранить?`)) return;
        const r = await api('sparksSet', { budget: b, minLv: Number($('spLv').value), ageDays: Number($('spAge').value), maxOne: Number($('spMax').value), minPay: Number($('spMin').value), pct: Number($('spPct').value) });
        toast(r.error || r.text, !!r.error); if (!r.error) drawEvents();
      };
      c.onclick = (e) => { const it = e.target.closest('tr[data-uid]'); if (it) { e.stopPropagation(); openPlayer(it.dataset.uid); } };
      holder.replaceWith(c);
    });
    // Проверка кланов: состав, очки «Клановой лихорадки» по участникам и за что они получены
    api('clanCheck').then((cc) => {
      const holder = $('clanCheckCard'); if (!holder || cc.error) return;
      const K = { dungeon: 'данж', boss: 'босс', world: 'мир. босс', arena: 'арена' };
      const age = (t) => (t ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) + ' дн.' : '—');
      const kind = (k) => (k ? Object.entries(k).map(([t, v]) => `${K[t] || t} ${Math.round(v)}`).join(' · ') : '<span class="muted">нет данных (до 08.12)</span>');
      const c = document.createElement('div'); c.className = 'card';
      c.innerHTML = `<h3>🛡️ Проверка кланов ${cc.live ? '<span class="tag">лихорадка идёт</span>' : ''}</h3>
        <small class="muted">Очки войны: полубосс или босс данжа ${cc.pts.dungeon}, ещё +${cc.pts.boss} за босса, мировой босс ${cc.pts.world}, бой на арене ${cc.pts.arena}${cc.mult > 1 ? `, сейчас ×${cc.mult}` : ''}.
        Подозрительно: много очков у героя низкого уровня, свежий аккаунт (меньше 3 дней), почти всё за арену (бои своих же друг с другом), очки у тех, кто уже вышел из клана.</small>
        ${cc.list.filter((k) => k.pts || k.war).slice(0, 10).map((k) => `<details><summary><b>[${esc(k.tag)}] ${esc(k.name)}</b> — ${cc.live ? `лихорадка ${k.pts.toLocaleString('ru-RU')} · ` : ''}война ${k.war.toLocaleString('ru-RU')} · ${k.members.length} чел.</summary>
          <table><tr><th>Игрок</th><th>Ур.</th><th>Очки</th><th>За что</th><th>Аккаунт</th><th>Был</th></tr>
          ${k.members.map((m) => `<tr data-uid="${esc(m.uid)}" style="cursor:pointer"><td>${m.leader ? '👑 ' : ''}${esc(m.name)}${m.user ? `<br><small class="muted">@${esc(m.user)}</small>` : ''}</td><td>${m.lvl}</td><td><b>${m.pts.toLocaleString('ru-RU')}</b></td><td><small>${kind(m.kind)}</small></td><td>${age(m.created)}</td><td>${m.seen ? age(m.seen) + ' назад' : '—'}</td></tr>`).join('')}
          ${k.gone.map((m) => `<tr data-uid="${esc(m.uid)}" style="cursor:pointer"><td>🚪 ${esc(m.name)} <small class="muted">вышел</small></td><td></td><td><b>${m.pts.toLocaleString('ru-RU')}</b></td><td colspan="3"></td></tr>`).join('')}
          </table></details>`).join('') || '<p class="muted">Очков пока ни у кого нет</p>'}`;
      c.onclick = (e) => { const it = e.target.closest('tr[data-uid]'); if (it) openPlayer(it.dataset.uid); };
      holder.replaceWith(c);
      // Хранилища кланов: что лежит, кто положил, удалить вещь
      const v = document.createElement('div'); v.className = 'card';
      v.innerHTML = `<h3>🏰 Хранилища кланов</h3>
        ${(cc.vaults || []).map((k) => `<details><summary><b>[${esc(k.tag)}] ${esc(k.name)}</b> — ${k.items.length} вещ.</summary>
          <table><tr><th>Вещь</th><th>Положил</th><th></th></tr>${k.items.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.by)}</td><td><button class="btn danger" data-clan="${esc(k.id)}" data-item="${esc(x.id)}" data-n="${esc(x.name)}">✕</button></td></tr>`).join('')}</table></details>`).join('') || '<p class="muted">Во всех хранилищах пусто</p>'}`;
      v.onclick = async (e) => {
        const b = e.target.closest('button[data-item]'); if (!b || !confirm(`Удалить «${b.dataset.n}» из хранилища клана?`)) return;
        const r = await api('clanVaultDel', { clan: b.dataset.clan, item: b.dataset.item });
        toast(r.error || r.text, !!r.error); if (!r.error) b.closest('tr').remove();
      };
      c.after(v);
    });
    box.onclick = async (e) => {
      const tr = e.target.closest('tr[data-uid]'); if (tr && !e.target.closest('#bloodCard, #clanCheckCard')) return openPlayer(tr.dataset.uid);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.blood) {
        const k = b.dataset.blood;
        if (k === 'pay' && !confirm('Выплатить GRAM призёрам «Кровавого сада»? Проверьте таблицу на накрутку. Отменить нельзя.')) return;
        if (k === 'cancel' && !confirm('Не выплачивать GRAM за эту неделю? Самоцветы призёры уже получили.')) return;
        const r = await api(k === 'pay' ? 'bloodPay' : k === 'cancel' ? 'bloodCancel' : 'bloodOn', { on: k === 'on' }); toast(r.error || r.text, !!r.error); drawEvents(); return;
      }
      if (b.dataset.start) {
        const row = b.closest('[data-id]'), at = row.querySelector('.evAt').value, startAt = at ? Date.parse(at + ':00+03:00') : 0;
        const d = { id: b.dataset.start, days: row.querySelector('.evDays').value, startAt: startAt || undefined, gram: !!(row.querySelector('.evGram') || {}).checked, tier: (row.querySelector('.evTier') || {}).value };
        if (!confirm(`Запустить «${row.querySelector('b').textContent.trim()}» на ${d.days} дн.${startAt ? ' с ' + D(startAt) + ' МСК' : ' сейчас'}${d.gram ? ' с фондом GRAM' : ''}? Игроки получат оповещение.`)) return;
        const x = await api('eventStart', d); toast(x.error || x.text, !!x.error); drawEvents(); return;
      }
      if (b.dataset.stop) {
        const pay = !!b.dataset.pay;
        if (!confirm(pay ? 'Завершить ивент сейчас и выдать награды по текущему рейтингу?' : 'Отменить ивент без наград?')) return;
        const x = await api('eventStop', { id: b.dataset.stop, pay }); toast(x.error || x.text, !!x.error); drawEvents(); return;
      }
      if (b.dataset.pay !== undefined && !b.dataset.stop) { if (!confirm('Выплатить GRAM призёрам? Проверьте таблицу. Отменить нельзя.')) return; const x = await api('eventPay', { idx: +b.dataset.pay }); toast(x.error || x.text, !!x.error); drawEvents(); return; }
      if (b.dataset.nopay !== undefined) { if (!confirm('Не выплачивать GRAM по этим итогам? Самоцветы уже выданы.')) return; const x = await api('eventNoPay', { idx: +b.dataset.nopay }); toast(x.error || x.text, !!x.error); drawEvents(); }
    };
  }

  // ---------- 📣 Игрокам: рассылка, посты «Обновлений», перерыв, сообщение при входе, канал, партнёры ----------
  // Опрос игроков (server/poll.js): вопрос, варианты, срок; итоги — всего, платившие / нет, до 30 ур. / 30+
  async function drawPoll() {
    const host = $('tab-comm'); if (!host) return;
    const r = await api('poll'); if (r.error) return;
    const c = document.createElement('div'); c.className = 'card';
    const res = (x) => {
      if (!x) return '';
      const tot = Math.max(1, x.n.reduce((a, o) => a + o.all, 0)), pct = (v, t) => (t ? Math.round((v / t) * 100) : 0) + '%';
      const pv = Math.max(1, x.n.reduce((a, o) => a + o.pay, 0)), fv = Math.max(1, x.n.reduce((a, o) => a + o.free, 0));
      return `<p><b>${esc(x.q)}</b> <span class="tag">${x.stopped ? 'закончен' : 'идёт до ' + new Date(x.until).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }) + ' МСК'}</span><br>
        <span class="muted">Проголосовали: ${x.voters} (платившие: ${x.pay}) · выдано ${x.voters * 20} 💎</span></p>
        <table class="tbl"><tr><th>Вариант</th><th>Всего</th><th>Платившие</th><th>Не платившие</th><th>До 30 ур.</th><th>30+ ур.</th></tr>
        ${x.opts.map((o, i) => { const n = x.n[i]; return `<tr><td>${esc(o)}</td><td><b>${pct(n.all, tot)}</b> (${n.all})</td><td>${pct(n.pay, pv)}</td><td>${pct(n.free, fv)}</td><td>${n.lo}</td><td>${n.hi}</td></tr>`; }).join('')}</table>`;
    };
    c.innerHTML = `<h3>🗳 Опрос игроков</h3><p class="muted">Окно опроса само откроется у игроков 5+ уровня (один раз), строка — в меню «Игра» → «Награды». За голос — 20 💎, один голос на аккаунт.
      Новый опрос заменяет идущий (итоги идущего сохранятся ниже).</p>
      ${r.live ? res(r.cur) + '<div class="row"><button id="pollStop" class="btn">Остановить опрос</button></div>' : ''}
      <div class="row"><label>Вопрос</label><input id="pollQ" class="wide" maxlength="200" placeholder="Как вам идея: возвышение героев (звёзды)?"></div>
      <div class="row"><label>Варианты</label><textarea id="pollO" class="wide" rows="4" placeholder="По одному на строку, от 2 до 8"></textarea></div>
      <div class="row"><label><input id="pollM" type="checkbox"> несколько вариантов</label><label>Дней</label><input id="pollD" type="number" min="1" max="30" value="3"><button id="pollGo" class="btn primary">Запустить опрос</button></div>
      ${(r.past || []).length ? '<h4>Прошлые опросы</h4>' + r.past.map(res).join('') : ''}`;
    host.prepend(c);
    $('pollGo').onclick = async () => { const x = await api('pollSet', { q: $('pollQ').value, opts: $('pollO').value, multi: $('pollM').checked, days: $('pollD').value }); if (!x.error) drawComm(); };
    if ($('pollStop')) $('pollStop').onclick = async () => { if (!confirm('Остановить опрос?')) return; const x = await api('pollStop'); if (!x.error) drawComm(); };
  }
  async function drawComm() {
    const r = await api('settings');
    if (r.error) return;
    const s = r.settings;
    $('tab-comm').innerHTML = `
      <p class="muted tab-hint">Всё, что видят и получают игроки: сообщения в чат и от бота, посты окна «Обновления», технический перерыв, ссылки на канал и партнёров.</p>
      <div class="card"><h3>📢 Объявление в чат</h3><p class="muted">Сразу всем, кто сейчас в игре.</p>
        <div class="row"><input id="bcText" class="wide" placeholder="Текст в чат всем, кто в игре"><button id="bcBtn" class="btn primary">Отправить</button></div></div>
      <div class="card"><h3>📨 Рассылка от бота</h3><p class="muted">Личное сообщение от бота всем игрокам Telegram (кто открывал игру, в том числе по реферальным ссылкам) и всем, кто нажимал /start в боте, — даже не нажимавшим «Напомнить». Кроме отключивших уведомления. Под сообщением — кнопка «⚔️ Играть». Не дойдёт тем, кто не разрешал боту писать (не нажимал /start и снял галочку при входе в игру). Сначала отправьте себе — проверить текст.</p>
        <textarea id="botcastText" class="wide" rows="4" placeholder="⏰ Уже сегодня в 21:00 по Москве — открытие Mystic Horizon! …"></textarea>
        <div class="row"><button class="btn" id="botcastTest">Сначала себе</button><button class="btn primary" id="botcastAll">Разослать всем</button></div>
        ${s.botcastLog ? `<p>Последняя рассылка${s.botcastLog.test ? ' (проба)' : ''}: ${new Date(s.botcastLog.at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК — «${esc(s.botcastLog.text)}…»: получателей ${s.botcastLog.n}, доставлено ${s.botcastLog.ok}, не доставлено ${s.botcastLog.fail}</p>` : ''}</div>
      <div class="card"><h3>🔧 Технический перерыв</h3>
        ${s.brk ? `<p>Запланирован: <b>${new Date(s.brk.at).toLocaleString('ru-RU')}</b> на ${s.brk.min} мин</p>` : '<p class="muted">Игроки сразу увидят плашку в игре и получат предупреждения в чат за 60, 30, 15, 5 и 1 минуту; в начале перерыва все, кроме тестеров, выйдут; по окончании вход откроется сам.</p>'}
        <div class="row"><label>В (МСК)</label><input id="sBrkAt" type="time" value="00:00"><label>или через (мин)</label><input id="sBrkIn" type="number" min="1" placeholder="—"><label>длительность (мин)</label><input id="sBrkLen" type="number" min="1" value="30"></div>
        <div class="row"><button class="btn primary" id="sBrkSet">Объявить перерыв</button>${s.brk ? '<button class="btn danger" id="sBrkOff">Отменить</button>' : ''}</div></div>
      <div class="card"><h3>💬 Сообщение при входе</h3>
        <div class="row"><input id="sMotd" class="wide" placeholder="Показывается каждому игроку при входе в мир" value="${esc(s.motd)}"></div></div>
      <div class="card"><h3>📢 Канал и чат игры</h3><p class="muted">Ссылка вида @имя или t.me/имя. Когда заполнено — в игре (меню «Игра» и лобби) и в боте (/start) появятся кнопки. Пусто — кнопок нет.</p>
        <div class="row"><label>Канал</label><input id="sChannel" class="wide" placeholder="@mystichorizon_game" value="${esc(s.channel || '')}"></div>
        <div class="row"><label>Чат</label><input id="sChat" class="wide" placeholder="@mystichorizon_chat" value="${esc(s.chat || '')}"></div>
        <div class="row"><label>Чат замечаний</label><input id="sBug" class="wide" placeholder="@mystichorizon_bugs" value="${esc(s.bugChat || '')}"></div>
        <p class="muted">Особые задания «Подпишитесь на канал» / «Вступите в чат» — награда в самоцветах (0 — задания нет). Чтобы бот проверял подписку,
          добавьте бота администратором канала и участником чата; иначе награда выдаётся через 15 с после перехода — «на честность».</p>
        <div class="row"><label>💎 за канал</label><input id="sSpChannel" type="number" min="0" max="1000" value="${s.spChannel ?? 150}"><label>💎 за чат</label><input id="sSpChat" type="number" min="0" max="1000" value="${s.spChat ?? 50}"><label>💎 за чат замечаний</label><input id="sSpBug" type="number" min="0" max="1000" value="${s.spBug ?? 50}"></div></div>
      <div class="card"><h3>🎁 Бонус новичка: GRAM за 20 уровень</h3><p class="muted">Новым аккаунтам Telegram (созданным с 29.12) — один раз, сразу на счёт.
        Вывод — как у призов: через 3 дня и не раньше 7-го дня аккаунта (с 20 уровня, минимум 1 GRAM, комиссия вывода — как обычно).
        Один на человека: при первом выводе бонус закрепляется за кошельком; второй аккаунт с тем же кошельком бонус теряет. 0 — выключен.</p>
        <div class="row"><label>GRAM</label><input id="sNbGram" type="number" min="0" max="10" step="0.1" value="${s.nbGram ?? 1}"></div></div>
      <div class="card"><h3>💎 Снова ×2 на первую покупку самоцветов</h3><small class="muted">Каждый игрок снова получит ×2 на первую покупку каждой пачки самоцветов. Советую раз в 3–4 недели, лучше вместе с ивентом.${s.gemX2At ? ` Последний раз: ${new Date(s.gemX2At).toLocaleString('ru-RU')}` : ''}</small>
        <div class="row"><button class="btn" id="sGemX2">Включить ×2 снова</button></div></div>
      <div class="card"><h3>⭐ Особые задания партнёров</h3><p class="muted">Блогеры, каналы, игры — задание в «Квестах» → «Особые», один раз на аккаунт. По одному на строку:
        <b>Название | описание | ссылка | самоцветы</b> (описание можно пропустить: «Название | ссылка | самоцветы»). До 10, награда 1–500 💎.
        Подписку бот проверит, только если он администратор того канала; иначе — через 15 с после перехода.<br>
        Картинка: для ссылок t.me/… аватар берётся сам. Своя — допишите <b>| img: https://…/logo.png</b>.<br>
        Проверка по API партнёра (без «на честность»): допишите <b>| api: https://…?tg_id={id} | key: ключ</b> — {id} заменится на Telegram ID игрока, ключ уйдёт в заголовке X-Api-Key, засчитаем при <b>"done": true</b> или <b>"completed": true</b> в ответе. Сохранённый ключ показан как ***.</p>
        <textarea id="sSpecial" class="wide" rows="4" placeholder="Канал Игровые новости | Обзоры Telegram-игр | @gamenews | 30">${esc((s.special || []).map((x) => [x.name, x.desc, x.url, x.gems, x.img && 'img: ' + x.img, x.api && 'api: ' + x.api, x.key && 'key: ***'].filter((v) => v !== '' && v != null && v !== false && v !== undefined).join(' | ')).join('\n'))}</textarea></div>
      <div class="card"><h3>🤝 Партнёры</h3><p class="muted">Каналы и игры партнёров — в игре: меню «Игра» → «Партнёры» и кнопка в лобби. По одному на строку:
        <b>Название | описание | ссылка</b> (ссылка: @имя, t.me/… или https://…). Описание можно пропустить: «Название | ссылка». Пусто — раздела нет.</p>
        <textarea id="sPartners" class="wide" rows="5" placeholder="Канал Игровые новости | Обзоры Telegram-игр | @gamenews">${esc((s.partners || []).map((x) => [x.name, x.desc, x.url].filter(Boolean).join(' | ')).join('\n'))}</textarea></div>
      <div class="card"><h3>🔌 API для партнёров</h3><p class="muted">Другая игра проверяет по Telegram ID, достиг ли игрок нужного уровня.
        Впишите название партнёра и нажмите «Сохранить» — сервер сам создаст ключ и метку ссылки. Удалите строку — ключ перестанет работать.
        Ключ отправляйте партнёру лично, не в открытый чат. Описание для партнёра — docs/PARTNER_API.md.<br>
        Строка: <b>Название | ключ | метка | utm-метки через запятую | Telegram ID партнёра</b>. Пример конца строки: <b>| onegift, nyanrace | 123456789</b>.
        Utm-метка — слово из ссылки <b>?startapp=utm_слово</b>. По Telegram ID бот покажет партнёру статистику его меток командой /stats (вам — по всем).</p>
        <textarea id="sPartnerApi" class="wide" rows="3" placeholder="Название игры">${esc((s.partnerApi || []).map((x) => [x.name, x.key, x.code, (x.utms || []).join(', '), (x.tg || []).join(', ')].join(' | ').replace(/( \| )+$/, '')).join('\n'))}</textarea>
        ${(s.partnerApi || []).map((x) => `<p class="muted">${esc(x.name)}: ссылка <b>?startapp=${esc(x.code)}</b>${(x.utms || []).length ? ` и <b>${(x.utms || []).map((u) => '?startapp=utm_' + esc(u)).join(', ')}</b>` : ''} · /stats в боте: ${(x.tg || []).length ? esc(x.tg.join(', ')) : 'никому'} · запросов ${x.n || 0}</p>`).join('')}</div>
      <div class="row"><button id="cSave" class="btn primary">Сохранить</button></div>`;
    drawPoll();
    $('bcBtn').onclick = async () => { const r2 = await api('broadcast', { text: $('bcText').value }); if (!r2.error) $('bcText').value = ''; };
    $('sGemX2').onclick = async () => {
      if (!confirm('Включить ×2 на первую покупку каждой пачки самоцветов для всех игроков?')) return;
      const r = await api('settings', { set: { gemX2: true } }); toast(r.error || '×2 включено снова', !!r.error);
    };
    $('cSave').onclick = async () => {
      await api('settings', { set: { motd: $('sMotd').value, channel: $('sChannel').value, chat: $('sChat').value, bugChat: $('sBug').value, spBug: $('sSpBug').value, nbGram: $('sNbGram').value, partners: $('sPartners').value, partnerApi: $('sPartnerApi').value, spChannel: $('sSpChannel').value, spChat: $('sSpChat').value, special: $('sSpecial').value } });
      drawComm();
    };
    $('botcastTest').onclick = async () => { const t = $('botcastText').value.trim(); if (!t) return toast('Напишите текст', true); await api('botcast', { text: t, test: true }); };
    $('botcastAll').onclick = async () => { const t = $('botcastText').value.trim(); if (!t) return toast('Напишите текст', true); if (!confirm('Разослать это сообщение ВСЕМ игрокам от бота? Отменить будет нельзя.')) return; await api('botcast', { text: t }); setTimeout(drawComm, 3000); };
    $('sBrkSet').onclick = async () => {
      // Время МСК (ближайшее такое: «00:00» вечером — это ближайшая полночь) или «через N минут», если заполнено
      const len = Number($('sBrkLen').value) || 30, inMin = Number($('sBrkIn').value) || 0;
      let at;
      if (inMin > 0) at = Date.now() + inMin * 60000;
      else {
        const [h, mi] = String($('sBrkAt').value || '').split(':').map(Number);
        if (!(h >= 0) || !(mi >= 0)) return toast('Укажите время или минуты', true);
        const msk = new Date(Date.now() + 3 * 36e5); at = Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate(), h, mi) - 3 * 36e5;
        if (at <= Date.now()) at += 864e5;
      }
      const when = new Date(at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      if (!confirm(`Перерыв ${when} МСК на ${len} мин? Игроки сразу увидят плашку, в чате — предупреждения за 60, 30, 15, 5 и 1 минуту.`)) return;
      await api('settings', { set: { brk: { at, min: len } } }); drawComm();
    };
    if ($('sBrkOff')) $('sBrkOff').onclick = async () => { await api('settings', { set: { brk: null } }); drawComm(); };
  }

  // ---------- Журнал ----------
  async function drawLog() {
    const r = await api('log');
    if (r.error) return;
    const KIND = { admin: '⚙️', join: '➡️', pay: '⭐' };
    const errs = r.errors || [];
    $('tab-log').innerHTML = `<p class="muted tab-hint">Ошибки сервера и все действия в админке — кто, что и когда сделал.</p><div class="row"><button id="logRe" class="btn small">Обновить</button><span class="muted">Действия админов, входы игроков и оплаты с момента запуска сервера</span></div>
      <h3>⚠️ Ошибки сервера (${errs.length})</h3>
      ${errs.map((l) => `<details class="log-line err"><summary><time>${new Date(l.t).toLocaleString('ru-RU')}</time>${l.n > 1 ? `×${l.n} ` : ''}${esc(l.text.split('\n')[0].slice(0, 160))}</summary><pre>${esc(l.text)}</pre></details>`).join('') || '<p class="muted">Ошибок нет 👍</p>'}
      <h3>Журнал</h3>
      ${r.log.map((l) => `<div class="log-line"><time>${new Date(l.t).toLocaleString('ru-RU')}</time>${KIND[l.kind] || ''} ${esc(l.text)}</div>`).join('') || '<p class="muted">Пока пусто</p>'}`;
    $('logRe').onclick = drawLog;
  }

  if (key || tg) enter(); else showLogin();
})();
