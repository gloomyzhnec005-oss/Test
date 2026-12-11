// Покупки: Telegram Stars или TON (если на сервере задан TON_WALLET).
// Pay.buy(item, { bgId, onPaid, toast }) — окно выбора способа оплаты, затем счёт Stars или перевод TON из кошелька.
// TON: кошелёк подключается через TON Connect, сервер находит перевод по комментарию и сам выдаёт покупку.
window.Pay = (() => {
  let info = null, tc = null;
  const api = (url, body) => window.Lobby.api(url, body);
  const tg = () => window.Telegram && Telegram.WebApp;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function tonInfo() {
    if (info) return info;
    try { info = await (await fetch('/api/ton/info')).json(); } catch { info = { enabled: false }; }
    return info;
  }

  // ---------- Telegram Stars ----------
  async function payStars(item, bgId, onPaid, toast) {
    const { ok, data } = await api('/api/invoice', { item, bgId, to: giftTo });
    if (!ok) return toast(data.error || 'Оплата недоступна');
    if (data.devPaid) { toast('Покупка зачислена (тестовый режим)'); if (onPaid) onPaid(); return; }
    const w = tg();
    if (!w || !w.openInvoice) return toast('Покупки за Stars доступны в Telegram');
    w.openInvoice(data.link, (status) => { if (status === 'paid') { toast('Оплата получена!'); if (onPaid) setTimeout(onPaid, 1200); } });
  }

  // ---------- TON ----------
  function loadTonConnect() {
    if (window.TON_CONNECT_UI) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = '/vendor/tonconnect-ui.min.js';
      s.onload = res; s.onerror = () => rej(new Error('Не удалось загрузить TON Connect'));
      document.head.append(s);
    });
  }
  // Создать TON Connect (без окна) и восстановить прошлое подключение кошелька
  async function tonInit() {
    await loadTonConnect();
    if (!tc) {
      const ret = (await tonInfo()).returnUrl; // куда кошелёк вернёт игрока после подтверждения (ссылка на мини-приложение)
      tc = new TON_CONNECT_UI.TonConnectUI({
        manifestUrl: `${location.origin}/tonconnect-manifest.json`,
        language: window.I18N && I18N.lang === 'ru' ? 'ru' : 'en', // TON Connect знает только ru и en
        ...(ret ? { actionsConfiguration: { twaReturnUrl: ret } } : {}),
      });
      await tc.connectionRestored;
    }
    return tc;
  }
  // Название и короткий адрес подключённого кошелька: «Tonkeeper · UQCy…Bwdk»
  function walletLabel() {
    if (!tc || !tc.connected || !tc.wallet) return '';
    const name = tc.wallet.name || (tc.wallet.device && tc.wallet.device.appName) || 'Кошелёк';
    let a = '';
    try { a = TON_CONNECT_UI.toUserFriendlyAddress(tc.wallet.account.address); a = `${a.slice(0, 4)}…${a.slice(-4)}`; } catch { /* без адреса */ }
    return a ? `${name} · ${a}` : name;
  }
  async function tonConnect() {
    await tonInit();
    if (tc.connected) return tc;
    // Нет кошелька — показываем окно выбора кошелька и ждём подключения или закрытия
    const ok = await new Promise((res) => {
      let un2 = null;
      const un1 = tc.onStatusChange((w) => { if (w) { un1(); if (un2) un2(); res(true); } });
      if (tc.onModalStateChange) un2 = tc.onModalStateChange((st) => { if (st.status === 'closed' && !tc.connected) { un1(); un2(); res(false); } });
      tc.openModal();
    });
    return ok ? tc : null;
  }
  async function payTon(item, bgId, onPaid, toast) {
    let ui;
    try { ui = await tonConnect(); } catch (e) { return toast(e.message); }
    if (!ui) return toast('Кошелёк не подключён');
    const { ok, data } = await api('/api/ton/order', { item, bgId, to: giftTo });
    if (!ok) return toast(data.error || 'Оплата в GRAM недоступна');
    try {
      await ui.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 600, messages: [{ address: data.address, amount: data.amount, payload: data.payload }] });
    } catch { return toast('Оплата отменена'); }
    toast('Платёж отправлен — ждём подтверждение сети (обычно до минуты)…');
    for (let i = 0; i < 45; i++) { // до 3 минут
      await sleep(4000);
      const r = await api('/api/ton/status', { id: data.id });
      const st = r.data && r.data.status;
      if (st === 'paid') { toast(`Оплата ${data.ton} GRAM получена!`); if (onPaid) onPaid(); return; }
      if (st === 'underpaid') return toast('Пришло меньше нужной суммы — напишите в поддержку');
      if (st === 'error') return toast('Платёж получен, но покупка не зачислена — напишите в поддержку');
    }
    toast('Сеть ещё не подтвердила платёж — покупка придёт сама, как только он пройдёт');
  }

  // ---------- Выбор способа оплаты ----------
  function choose(title, stars, ton, base) {
    return new Promise((res) => {
      const m = document.createElement('div');
      m.className = 'pay-modal';
      const cr = Math.floor(window.ZBT_CREDIT || 0); // кредит ЗБТ (вложения тестеров ×1,5) — третьим способом, пока есть
      m.innerHTML = `<div class="pay-box"><b class="pay-title"></b><small>Выберите способ оплаты</small>
        ${cr > 0 ? `<button class="l2-btn pay-opt zbt" data-m="zbt" ${cr < stars ? 'disabled' : ''}>🎟️ Кредит ЗБТ · ${stars} ⭐ <small>(осталось ${cr})</small></button>` : ''}
        <button class="l2-btn pay-opt" data-m="stars">⭐ Telegram Stars · ${stars}</button>
        ${ton && !giftTo ? `<button class="l2-btn pay-opt ton" data-m="bal" disabled>💠 С баланса GRAM · ${ton} <small class="pay-bal">…</small></button>` : ''}
        ${ton ? `<button class="l2-btn pay-opt ton" data-m="ton">💎 GRAM из кошелька · ${ton} <small>выгоднее</small></button>` : ''}
        <div class="pay-wallet hidden"><span></span><button data-m="switch">Сменить кошелёк</button></div>
        <button class="pay-cancel" data-m="">Отмена</button></div>`;
      m.querySelector('.pay-title').textContent = title;
      // Баланс GRAM в игре: хватает — можно оплатить без кошелька
      if (ton) api('/api/gram/check', {}).then(({ ok, data }) => {
        const b = m.querySelector('[data-m="bal"]'); if (!b || !ok || !data) return;
        const have = (data.total || 0) / 1e9;
        b.querySelector('.pay-bal').textContent = `(на балансе ${have.toLocaleString('ru-RU', { maximumFractionDigits: 2 })})`;
        b.disabled = have + 1e-9 < Number(ton);
      }).catch(() => {});
      // Уже подключённый кошелёк: показываем, каким будет оплата, и даём сменить (иначе TON Connect всегда берёт прошлый)
      tonInit().then(() => {
        const w = walletLabel();
        if (!w || !m.isConnected) return;
        m.querySelector('.pay-wallet span').textContent = `Кошелёк: ${w}`;
        m.querySelector('.pay-wallet').classList.remove('hidden');
      }).catch(() => {});
      m.onclick = (e) => {
        const b = e.target.closest('[data-m]');
        if (!b && e.target !== m) return;
        m.remove();
        res(b ? b.dataset.m : '');
      };
      document.body.append(m);
    });
  }

  // ЗБТ (админка → Настройки → «Режим ЗБТ»): перед каждой покупкой — предупреждение о тестовом периоде и возврате
  const tr = (x) => (window.I18N ? I18N.tr(x) : x);
  function zbtOk() {
    const L = window.GameLinks || {};
    if (!L.zbt) return Promise.resolve(true);
    const text = tr('Идёт ЗБТ (закрытый бета-тест). Примерно через неделю будет вайп — обнуление прогресса. Все покупки до вайпа вернём: Stars — в Telegram, GRAM — на кошелёк в игре. Купленное сотрётся вместе с прогрессом. Продолжить покупку?');
    const W = window.Telegram && window.Telegram.WebApp;
    return new Promise((res) => {
      if (W && W.showConfirm) { try { W.showConfirm(text, (ok) => res(!!ok)); return; } catch { /* старый Telegram */ } }
      res(window.confirm(text));
    });
  }
  let giftTo = null; // подарок: uid получателя (платит текущий игрок)
  async function buy(item, { bgId, onPaid, to = null, toast = (t) => (window.Town ? Town.toast(t) : alert(t)) } = {}) {
    if (!(await zbtOk())) return;
    giftTo = to || null;
    const ti = await tonInfo();
    const cr = !giftTo && (window.ZBT_CREDIT || 0) > 0; // кредитом ЗБТ — только себе
    if (!ti.enabled && !cr) return payStars(item, bgId, onPaid, toast);
    const q = await api('/api/ton/quote', { item, bgId, to: giftTo });
    if (!q.ok && !cr) return payStars(item, bgId, onPaid, toast); // TON для этого товара недоступен — обычная оплата
    const how = await choose(q.ok ? q.data.title : 'Покупка', q.ok ? q.data.stars : 0, ti.enabled && q.ok ? q.data.ton : null, q.ok ? q.data.base : 0);
    if (how === 'zbt') {
      const r = await new Promise((ok) => window.gameScene ? window.gameScene.net.emit('act', { op: 'zbtPay', item, bgId }, ok) : ok({ error: 'Войдите в игру, чтобы оплатить кредитом ЗБТ' }));
      if (r.credit !== undefined) window.ZBT_CREDIT = r.credit;
      toast(r.error || r.toast); if (!r.error && onPaid) onPaid(); return;
    }
    if (how === 'bal') {
      const { ok, data } = await api('/api/gram/pay', { item, bgId });
      toast(ok ? data.toast : data.error || 'Оплата не прошла'); if (ok && onPaid) onPaid(); return;
    }
    if (how === 'stars') return payStars(item, bgId, onPaid, toast);
    if (how === 'ton') return payTon(item, bgId, onPaid, toast);
    if (how === 'switch') { // отключить прошлый кошелёк и сразу оплатить новым
      try { await tonInit(); if (tc.connected) await tc.disconnect(); } catch { /* уже отключён */ }
      return payTon(item, bgId, onPaid, toast);
    }
  }

  // ---------- Пополнение GRAM-баланса ----------
  // Реквизиты: адрес кошелька игры и личный комментарий игрока (с ним перевод зачисляется на баланс)
  async function depositInfo(amount) {
    const { ok, data } = await api('/api/gram/deposit', { amount: amount || 0 });
    return ok ? data : { error: data.error || 'Пополнение недоступно' };
  }
  // Адрес подключённого кошелька (для вывода) — без окна подключения
  async function walletAddress() {
    await tonInit();
    if (!tc || !tc.connected || !tc.wallet) return '';
    try { return TON_CONNECT_UI.toUserFriendlyAddress(tc.wallet.account.address); } catch { return ''; }
  }
  async function deposit(amount, { toast = (t) => (window.Town ? Town.toast(t) : alert(t)), onDone } = {}) {
    const d = await depositInfo(amount);
    if (d.error) return toast(d.error);
    let ui;
    try { ui = await tonConnect(); } catch (e) { return toast(e.message); }
    if (!ui) return toast('Кошелёк не подключён');
    const before = (await api('/api/gram/check', {})).data;
    try {
      await ui.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 600, messages: [{ address: d.address, amount: d.amount, payload: d.payload }] });
    } catch { return toast('Пополнение отменено'); }
    toast('Перевод отправлен — ждём подтверждение сети (обычно до минуты)…');
    for (let i = 0; i < 45; i++) {
      await sleep(4000);
      const r = (await api('/api/gram/check', {})).data;
      if (r && before && r.total > before.total) { toast(`Баланс пополнен: ${((r.total - before.total) / 1e9).toFixed(2)} GRAM`); if (onDone) onDone(); return; }
    }
    toast('Сеть ещё не подтвердила перевод — GRAM зачислятся сами, как только он пройдёт');
  }

  // Цена в GRAM для звёздной цены — как на сервере: базовые ⭐ (без наценки Telegram) × курс, не меньше 0,05
  function gramOf(stars) {
    const i = info;
    if (!i || !i.enabled || !(i.rate > 0) || !(stars > 0)) return 0;
    return Math.max(0.05, Math.ceil(Math.round(stars / (i.starK || 1)) * i.rate * 100) / 100);
  }
  // «38 ⭐ / 0,1 GRAM» — или только звёзды, если оплата GRAM выключена
  const price = (stars) => { const g = gramOf(stars); return g ? `${stars} ⭐ / ${g.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} GRAM` : `${stars} ⭐`; };
  const prices = () => (info && info.prices) || {};
  tonInfo(); // заранее: окна магазина рисуют цену в GRAM сразу
  return { buy, tonInfo, deposit, depositInfo, walletAddress, gramOf, price, prices };
})();
