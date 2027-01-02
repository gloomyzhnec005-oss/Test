// Версия интерфейса для тихой выкладки: поднять вместе с CLIENT_MIN в server/index.js, когда старый интерфейс несовместим с сервером
const CLIENT_REV = 1;
// Точка входа: Telegram WebApp, выбор героя, HUD, джойстик
(() => {
  const tg = window.Telegram && window.Telegram.WebApp;
  const tgUser = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (tg) {
    tg.ready();
    tg.expand();
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    // Только вертикально: в горизонтальном положении интерфейс «съезжал». Новый Telegram держит экран вертикальным сам,
    // в старом — накрываем экран подсказкой «поверните телефон» (CSS, .rotate-hint)
    try { if (tg.lockOrientation) tg.lockOrientation(); } catch { /* старый Telegram */ }
    if (tg.setHeaderColor) tg.setHeaderColor('#11151c');
  }

  const $ = (id) => document.getElementById(id);
  document.body.classList.toggle('no-hints', !Settings.get('hints'));
  // Размер и прозрачность кнопок управления, джойстик справа для левши
  const applyCtrl = () => {
    const r = document.documentElement.style;
    r.setProperty('--cs', Settings.get('ctrlSize') / 100); r.setProperty('--co', Settings.get('ctrlOpacity') / 100);
    document.body.classList.toggle('lefty', !!Settings.get('leftHand'));
  };
  applyCtrl();
  Settings.on((k) => { if (/^ctrl|^leftHand$/.test(k)) applyCtrl(); });

  // ---------- Защита от приближения страницы (iOS Safari игнорирует user-scalable=no) ----------
  const block = (e) => e.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, block, { passive: false }));
  document.addEventListener('dblclick', block, { passive: false });
  // Двойной тап: второй тап быстрее 350 мс не должен приближать (кроме полей ввода)
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd < 350 && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  // Щипок двумя пальцами вне игрового поля
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !e.target.closest('#game')) e.preventDefault(); }, { passive: false });
  // Если страница всё же приблизилась (например, после фокуса на поле) — возвращаем масштаб 1
  const vpMeta = document.querySelector('meta[name=viewport]');
  const VP = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  const resetZoom = () => {
    const vv = window.visualViewport;
    if (!vv || vv.scale <= 1.01 || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName)) return;
    vpMeta.setAttribute('content', VP + ', minimum-scale=1');
    setTimeout(() => vpMeta.setAttribute('content', VP), 50);
    window.scrollTo(0, 0);
  };
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => setTimeout(resetZoom, 300));
  document.addEventListener('focusout', () => setTimeout(resetZoom, 300));
  window.addEventListener('pageshow', resetZoom);
  setInterval(resetZoom, 2000);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  let guestId = store.get('guestId');
  if (!guestId) { guestId = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('guestId', guestId); }

  // ---------- Ввод ----------
  const input = { vec: { x: 0, y: 0 }, attack: false, skill: false };

  const joy = $('joystick'), stick = $('stick');
  let joyId = null;
  const joyMove = (t) => {
    const r = joy.getBoundingClientRect();
    const R = r.width / 2;
    let dx = t.clientX - (r.left + R), dy = t.clientY - (r.top + R);
    const d = Math.hypot(dx, dy), M = R * 0.62; // самоцвет не выходит за внутреннее кольцо
    const sx = d > M ? dx / d * M : dx, sy = d > M ? dy / d * M : dy;
    stick.style.transform = `translate(${sx}px, ${sy}px)`;
    // Только направление: вне мёртвой зоны герой всегда идёт на полной скорости
    if (d < R * 0.15) { input.vec.x = input.vec.y = 0; return; }
    input.vec.x = dx / d; input.vec.y = dy / d;
  };
  const joyEnd = () => { joyId = null; input.vec.x = input.vec.y = 0; stick.style.transform = ''; joy.classList.remove('on'); };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joy.classList.add('on'); joyMove(e); e.preventDefault(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);

  const atk = $('attackBtn');
  atk.addEventListener('pointerdown', (e) => { input.attack = true; atk.classList.add('pressed'); e.preventDefault(); });
  const atkUp = () => { input.attack = false; atk.classList.remove('pressed'); };
  atk.addEventListener('pointerup', atkUp);
  atk.addEventListener('pointercancel', atkUp);
  atk.addEventListener('pointerleave', atkUp);

  // ---------- Чат ----------
  // Отдельное окно: вкладки «Игроки» (сообщения и стикеры) и «События» (системные), история с сервера.
  // Пока окно закрыто, свежие сообщения коротко всплывают над картой, на кнопке — счётчик непрочитанных.
  const chatLog = $('chatLog'), chatList = $('chatList'), chatWin = $('chatWin'), chatInput = $('chatInput');
  // Стикеры (assets/ui/stickers/<имя>.webp): сообщение вида [st:имя] рисуется картинкой
  const STICKERS = ['gg', 'lol', 'chips', 'cry', 'angry', 'greedy', 'help', 'sleep', 'love'];
  const NY_ST = ['ny_krampus', 'ny_santa', 'ny_snowman']; // новогодние — только купившим в лавке Крампуса (видят все)
  let chatTab = 'talk', unread = 0, pmTo = null, reTo = null; // reTo — на какое сообщение отвечаем: { n, t, ch }
  const myName = () => window.__myName;
  // Своё сообщение: по соединению, а из истории (после переподключения id другой) — по нику
  const isMine = (m) => !!m && ((m.sid && socket && m.sid === socket.id) || (m.ch !== 'pm' && !!myName() && m.name === myName())); // pmTo — кому пишем в «Личные»: { id, name }
  const CH_PH = { talk: 'Сообщение всем игрокам...', party: 'Сообщение группе...', clan: 'Сообщение клану...', pm: 'Личное сообщение...' };
  const chOf = (msg) => (msg.ch && msg.ch !== 'talk' ? msg.ch : msg.sys ? 'sys' : 'talk');
  // Фильтр чата «События»: что показывать (выбор хранится на телефоне). Объявления админа и перерывы видны всегда
  const EV_CATS = [
    ['myth', '🔴 Мифические вещи'], ['hero', '🌟 Мифические герои'], ['boss', '👹 Боссы'],
    ['war', '🏰 Осады, PvP, башня'], ['level', '⬆️ Уровни 30, 40, 50…'], ['loot', '🎒 Моя добыча'], ['other', '📜 Прочее'],
  ];
  const EV_OFF_DEF = []; // всё видно; своя добыча — тоже (13.12: раньше по умолчанию была скрыта, и игроки думали, что ничего не падает)
  let evOff;
  try { evOff = new Set(JSON.parse(localStorage.getItem('evOff') || 'null') || EV_OFF_DEF); } catch { evOff = new Set(EV_OFF_DEF); }
  try { if (!localStorage.getItem('evLoot1')) { evOff.delete('loot'); localStorage.setItem('evOff', JSON.stringify([...evOff])); localStorage.setItem('evLoot1', '1'); } } catch { /* приватный режим */ }
  function evCat(msg) {
    if (msg.ev === 'castle' || msg.ev === 'pk' || msg.ev === 'tower') return 'war';
    if (msg.ev === 'mail') return 'loot';
    if (msg.ev) return msg.ev;
    const t = msg.text || '';
    if (/^[📢🔧]/u.test(t)) return 'admin';
    if (/вошёл в мир|покинул мир/.test(t)) return 'join';
    if (/достиг \d+ уровня/.test(t)) return 'level';
    if (/[Бб]осс|👹|👑 Боссы/u.test(t)) return 'boss';
    if (/^(Добыча|Дубликат|🎒)/u.test(t)) return 'loot';
    return 'other';
  }
  const evShown = (msg) => !msg.sys || msg.keep || (msg.ch && msg.ch !== 'talk') || !evOff.has(evCat(msg)); // keep — добыча из сундука босса и «сумка полна»: видны всегда
  function renderEvFilter() {
    const box = $('evFilter'); box.innerHTML = '';
    for (const [k, label] of EV_CATS) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.classList.toggle('on', !evOff.has(k));
      b.onclick = () => {
        evOff.has(k) ? evOff.delete(k) : evOff.add(k);
        try { localStorage.setItem('evOff', JSON.stringify([...evOff])); } catch { /* приватный режим */ }
        renderEvFilter(); setTab(chatTab);
      };
      box.append(b);
    }
  }
  const chatOpen = () => !chatWin.classList.contains('hidden');
  const hhmm = (t) => new Date(t || Date.now()).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  function chatLine(msg, full) {
    const div = document.createElement('div');
    const st = !msg.sys && /^\[st:(\w+)\]$/.exec(msg.text || '');
    div.className = msg.sys ? 'sys' : 'talk notr'; // текст игроков не переводится
    if (full) { div.dataset.ch = chOf(msg); if (!evShown(msg)) div.dataset.evoff = evCat(msg); else if (msg.sys) div.dataset.ev = evCat(msg); if (isMine(msg)) div.classList.add('mine'); }
    if (msg.ch && msg.ch !== 'talk' && !msg.sys) div.classList.add('ch-' + msg.ch);
    if (full) { const t = document.createElement('small'); t.textContent = hhmm(msg.t); div.append(t); }
    // Событие с заголовком — карточкой: что случилось (жирным) и подробности (кто, где, что дальше); полоска — цвет типа
    if (msg.sys && msg.title) {
      div.classList.add('ev-card', 'ev-' + evCat(msg));
      const b = document.createElement('b'); b.textContent = window.I18N ? I18N.tr(msg.title) : msg.title;
      const sm = document.createElement('span'); sm.textContent = window.I18N ? I18N.tr(msg.text || '') : msg.text || '';
      div.append(b, sm);
      return div;
    }
    if (msg.sys) { div.append(msg.text); return div; }
    const b = document.createElement('b');
    const tagP = !full && msg.ch === 'party' ? '[Группа] ' : !full && msg.ch === 'clan' ? `[${msg.tag || 'Клан'}] ` : '';
    b.textContent = msg.ch === 'pm' ? (msg.fromId === (socket && socket.id) ? `→ ${msg.to}: ` : `✉️ ${msg.name}: `) : `${tagP}${msg.name}: `;
    if (msg.vip > 0 && msg.ch !== 'pm') { const v = document.createElement('span'); v.className = 'chat-vip notr'; v.textContent = `VIP${Math.min(4, msg.vip | 0)}`; b.prepend(v); }
    // Тап по имени — ответить лично
    if (!msg.sys && msg.sid && !isMine(msg)) { b.classList.add('chat-who'); b.dataset.pm = msg.sid; b.dataset.name = msg.name; }
    div._msg = msg;
    if (msg.re && msg.re.n) { // ответ: цитата над текстом; ответ мне — подсвечен
      const q = document.createElement('span'); q.className = 'chat-re'; q.textContent = `↪ ${msg.re.n}: ${msg.re.t || ''}`;
      if (myName() && msg.re.n === myName()) div.classList.add('re-me');
      div.append(q);
    }
    if (st && (STICKERS.includes(st[1]) || NY_ST.includes(st[1]))) {
      const im = document.createElement('img'); im.className = 'chat-sticker'; im.src = `assets/ui/stickers/${st[1]}.webp`; im.alt = st[1];
      div.classList.add('stk'); div.append(b, im);
    } else if (msg.items && msg.items.length) { // ссылки на вещи: [#0] → [Название] цветом редкости, тап — карточка вещи
      div.append(b);
      for (const part of String(msg.text || '').split(/(\[#\d\])/)) {
        const k = /^\[#(\d)\]$/.exec(part), it = k && msg.items[+k[1]];
        if (!it) { if (part) div.append(part); continue; }
        const a = document.createElement('span'); a.className = 'chat-item'; a.style.color = it.color || '#fff';
        a.textContent = `[${it.name}]`; a._item = it;
        div.append(a);
      }
    } else div.append(b, msg.text);
    return div;
  }
  // Карточка вещи из чата — поверх окна чата, пока открыта
  new MutationObserver(() => { if ($('itemCard').classList.contains('hidden')) document.body.classList.remove('card-over-chat'); }).observe($('itemCard'), { attributes: true, attributeFilter: ['class'] });
  // Ссылка на вещь из карточки («🔗 В чат»): в поле ввода — [Название], при отправке — [#N] и id вещи
  let chatLinks = [];
  const linkName = (it) => String(it.name || '').replace(/[[\]]/g, '');
  window.chatLinkItem = (it) => {
    chatLinks = chatLinks.filter((l) => chatInput.value.includes(`[${l.name}]`));
    if (chatLinks.length >= 3) { if (window.Town) Town.toast('Не больше 3 вещей в одном сообщении'); return; }
    const name = linkName(it);
    chatLinks.push({ id: it.id, name });
    chatInput.value = `${chatInput.value.trim()} [${name}] `.trimStart();
    $('itemCard').classList.add('hidden');
    if (window.Town && Town.close) Town.close();
    openChat(); if (chatTab === 'sys') setTab('talk');
    chatInput.focus();
  };
  const withLinks = (text) => {
    const items = [];
    for (const l of chatLinks) {
      const tag = `[${l.name}]`, i = text.indexOf(tag);
      if (i < 0 || items.length >= 3) continue;
      text = text.slice(0, i) + `[#${items.length}]` + text.slice(i + tag.length); items.push(l.id);
    }
    chatLinks = [];
    return { text, items };
  };
  function addChat(msg, quiet) {
    const atBottom = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 40;
    const row = chatLine(msg, true);
    row.classList.toggle('hidden', row.dataset.ch !== chatTab || !!row.dataset.evoff);
    chatList.appendChild(row);
    // Лимит — на каждую вкладку отдельно: болтовня в «Все» не вытесняет «События» (их можно листать вверх)
    const grp = (r) => r.dataset.ch + ((r.dataset.ev || r.dataset.evoff) === 'loot' ? ':loot' : ''); // своя добыча — свой лимит
    const g = grp(row), same = [...chatList.children].filter((r) => grp(r) === g);
    for (let i = 0; i < same.length - 200; i++) same[i].remove();
    if (atBottom || row.classList.contains('mine')) chatList.scrollTop = chatList.scrollHeight;
    if (quiet || (chatOpen() && chatTab === row.dataset.ch)) return;
    if (!msg.sys) { unread++; $('chatBadge').textContent = unread > 9 ? '9+' : unread; $('chatBadge').classList.remove('hidden'); markTab(row.dataset.ch); }
    if (chatOpen()) return;
    if (!Settings.get(msg.sys ? 'sysPop' : 'chatPop')) return; // события и сообщения игроков отключаются по отдельности
    if (!evShown(msg)) return; // выключено в фильтре «Событий»
    // Окно закрыто: всплывающая строка над картой и счётчик (только сообщения игроков)
    const div = chatLine(msg, false);
    chatLog.appendChild(div);
    while (chatLog.children.length > 4) chatLog.removeChild(chatLog.firstChild);
    setTimeout(() => div.remove(), 12000);
  }
  function markTab(ch) { const b = chatWin.querySelector(`.chat-tabs [data-ch="${ch}"]`); if (b && ch !== chatTab) b.classList.add('new'); }
  function setPm(to) {
    pmTo = to;
    $('pmTo').classList.toggle('hidden', !(to && chatTab === 'pm'));
    if (to) $('pmTo').querySelector('span').textContent = `Кому: ${to.name}`;
  }
  // Написать игроку лично (из профиля или по тапу на имя в чате)
  window.openPm = (id, name) => { setPm({ id, name }); openChat(); setTab('pm'); chatInput.focus(); };
  function setTab(ch) {
    if (reTo && reTo.ch !== ch) setReply(null);
    chatTab = ch;
    chatWin.querySelector(`.chat-tabs [data-ch="${ch}"]`)?.classList.remove('new');
    chatInput.placeholder = ch === 'pm' && !pmTo ? 'Выберите, кому писать: тап по имени в чате или «Написать» в профиле' : CH_PH[ch] || '';
    $('chatForm').classList.toggle('hidden', ch === 'sys');
    $('stickerBar').classList.toggle('hidden', ch === 'sys');
    setPm(pmTo);
    chatWin.querySelectorAll('[data-ch]').forEach((b) => b.tagName === 'BUTTON' && b.classList.toggle('on', b.dataset.ch === ch));
    $('evFilter').classList.toggle('hidden', ch !== 'sys');
    if (ch === 'sys' && !$('evFilter').children.length) renderEvFilter();
    for (const r of chatList.children) {
      const cat = r.dataset.ev || r.dataset.evoff;
      if (cat) { if (evOff.has(cat)) { r.dataset.evoff = cat; delete r.dataset.ev; } else { r.dataset.ev = cat; delete r.dataset.evoff; } }
      r.classList.toggle('hidden', r.dataset.ch !== ch || !!r.dataset.evoff);
    }
    chatList.scrollTop = chatList.scrollHeight;
  }
  // Клавиатура телефона: окно подстраивается под видимую часть экрана, игра не перехватывает клавиши
  function fitChat() {
    const vv = window.visualViewport;
    chatWin.style.height = vv ? vv.height + 'px' : '';
    chatWin.style.top = vv ? vv.offsetTop + 'px' : '';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', () => chatOpen() && fitChat()); visualViewport.addEventListener('scroll', () => chatOpen() && fitChat()); }
  const gameKeys = (on) => { const kb = window.gameScene && gameScene.input && gameScene.input.keyboard; if (!kb) return; kb.enabled = on; if (on) kb.enableGlobalCapture(); else { kb.disableGlobalCapture(); kb.resetKeys(); } };
  function openChat() {
    chatWin.classList.remove('hidden'); chatLog.innerHTML = '';
    unread = 0; $('chatBadge').classList.add('hidden');
    fitChat(); gameKeys(false);
    chatList.scrollTop = chatList.scrollHeight;
  }
  function closeChat() { chatInput.blur(); chatWin.classList.add('hidden'); chatWin.style.height = chatWin.style.top = ''; gameKeys(true); }
  $('chatBtn').onclick = () => (chatOpen() ? closeChat() : openChat());
  $('chatClose').onclick = closeChat;
  chatWin.onclick = (e) => { if (e.target === chatWin) closeChat(); };
  chatWin.querySelector('.chat-tabs').onclick = (e) => { const b = e.target.closest('[data-ch]'); if (b) setTab(b.dataset.ch); };
  const renderStickers = () => { $('stickerBar').innerHTML = [...(window.__stk || []).filter((k) => NY_ST.includes(k)), ...STICKERS].map((k) => `<button type="button" data-st="${k}"><img src="assets/ui/stickers/${k}.webp" alt="${k}"></button>`).join(''); };
  window.renderStickers = renderStickers;
  renderStickers();
  // Отправка в текущий канал вкладки
  const emitChat = (text0) => {
    const re = reTo && reTo.ch === (chatTab === 'sys' ? 'talk' : chatTab) ? { n: reTo.n, t: reTo.t } : undefined;
    if (chatTab === 'pm' && !pmTo) { if (window.Town) Town.toast('Сначала выберите получателя: тап по имени в чате'); return false; }
    const { text, items } = withLinks(text0), extra = items.length ? { items } : {};
    if (chatTab === 'pm') socket.emit('chat', { text, ch: 'pm', to: pmTo.id, toName: pmTo.name, re, ...extra });
    else socket.emit('chat', { text, ch: chatTab === 'sys' ? 'talk' : chatTab, re, ...extra });
    setReply(null);
    return true;
  };
  $('stickerBar').onclick = (e) => {
    const b = e.target.closest('[data-st]');
    if (!b || !socket) return;
    if (chatTab === 'sys') setTab('talk');
    emitChat(`[st:${b.dataset.st}]`);
  };
  const sendChat = () => {
    const v = chatInput.value.trim();
    if (!v || !socket) return;
    if (chatTab === 'sys') setTab('talk');
    if (emitChat(v)) chatInput.value = '';
  };
  // Тап по нику — меню: ответить, написать лично, пригласить в группу, профиль. Тап по сообщению — ответить на него
  const menu = $('chatMenu');
  const hideMenu = () => menu.classList.add('hidden');
  chatList.addEventListener('click', (e) => {
    const li = e.target.closest('.chat-item');
    if (li && li._item && window.Bag) { e.stopPropagation(); hideMenu(); document.body.classList.add('card-over-chat'); Bag.card(li._item, []); return; }
    const w = e.target.closest('.chat-who'), row = e.target.closest('.talk');
    if (w && row) {
      const id = w.dataset.pm, name = w.dataset.name, m = row._msg;
      menu.innerHTML = '';
      const head = document.createElement('b'); head.className = 'notr'; head.textContent = name; menu.append(head);
      for (const [label, fn] of [
        ['↪ Ответить', () => replyTo(m)],
        ['✉️ Написать лично', () => window.openPm(id, name)],
        ['👥 Пригласить в группу', () => socket && socket.emit('party', { op: 'invite', target: id, name })],
        ['👤 Профиль', () => { closeChat(); if (window.openPlayer) window.openPlayer(id, name); }],
      ]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'l2-btn'; b.textContent = label; b.onclick = () => { hideMenu(); fn(); }; menu.append(b); }
      const r = chatWin.getBoundingClientRect(), wr = w.getBoundingClientRect();
      menu.classList.remove('hidden');
      menu.style.left = Math.max(8, Math.min(wr.left - r.left, r.width - menu.offsetWidth - 8)) + 'px';
      menu.style.top = Math.max(8, Math.min(wr.bottom - r.top + 4, r.height - menu.offsetHeight - 8)) + 'px';
      e.stopPropagation();
      return;
    }
    hideMenu();
    if (row && row._msg && !row._msg.sys) replyTo(row._msg);
  });
  chatWin.addEventListener('click', (e) => { if (!menu.contains(e.target) && !e.target.closest('.chat-who')) hideMenu(); });
  function replyTo(m) {
    if (!m) return;
    const st = /^\[st:\w+\]$/.test(m.text || '');
    const ch = m.ch || 'talk';
    if (ch === 'pm') setPm(m.fromId === (socket && socket.id) ? { id: m.toId, name: m.to } : { id: m.sid || m.fromId, name: m.name });
    if (chatTab !== ch) setTab(ch);
    setReply({ n: m.name, t: st ? 'стикер' : String(m.text || '').slice(0, 60), ch });
    chatInput.focus();
  }
  function setReply(r) {
    reTo = r;
    $('reTo').classList.toggle('hidden', !r);
    if (r) $('reTo').querySelector('span').textContent = `↪ Ответ ${r.n}: ${r.t}`;
  }
  $('reToClear').onclick = () => setReply(null);
  $('pmToClear').onclick = () => { setPm(null); setTab('pm'); };
  $('chatForm').onsubmit = (e) => { e.preventDefault(); sendChat(); };
  // Кнопка отправки не забирает фокус у поля — клавиатура остаётся открытой
  $('chatSend').addEventListener('pointerdown', (e) => e.preventDefault());
  chatInput.addEventListener('keydown', (e) => e.stopPropagation());
  chatInput.addEventListener('focus', () => gameKeys(false));

  // ---------- HUD ----------
  let resName = '', resRegen = false, resNow = 0, resMax = 0; // resRegen — ресурс восстанавливается сам (мана, энергия), а не копится в бою (ярость)
  let shownForm; // undefined — подписи ещё не выставлены
  // Подписи кнопок под текущий облик (Талиесин)
  // Подписи кнопок под текущее состояние героя: облик/стихия/обет (s.form) или своё поле кнопки (sk.formKey)
  function applyForm(s) {
    const key = JSON.stringify([s.form, s.formKeys]);
    if (key === shownForm) return;
    shownForm = key;
    for (const btn of Object.values(skillBtns)) {
      if (!btn.sk.forms) continue;
      const state = btn.sk.formKey ? (s.formKeys || {})[btn.sk.formKey] : s.form;
      const v = btn.sk.forms[state || 'human'];
      if (!v) continue;
      if (!btn.el.classList.contains('art')) btn.el.querySelector('.sk-icon').textContent = v.icon;
      btn.el.querySelector('em').textContent = v.name;
    }
  }
  let passiveDef = null;
  // Рамка аватара по уровню героя: бронза, серебро, золото, платина, бриллиант, легенда (50)
  const avaTier = (l) => (l >= 50 ? 'legend' : l >= 40 ? 'diamond' : l >= 30 ? 'platinum' : l >= 20 ? 'gold' : l >= 10 ? 'silver' : 'bronze');
  // ---------- Баффы и дебаффы под полоской здоровья: значок + секунды, тап — описание ----------
  let fxList = [];
  const fxIcon = (e) => `<img src="assets/${e.art ? 'items/' + e.art : 'ui/status/' + e.i}.webp" alt="${e.ic || ''}" onerror="this.replaceWith(document.createTextNode(this.alt))">`; // нет картинки — значок-эмодзи
  // Долгие эффекты (разгон новичка — 3 дня) — в днях и часах
  const fxLeft = (sec) => (sec >= 86400 ? `${Math.floor(sec / 86400)} д ${Math.floor((sec % 86400) / 3600)} ч` : sec >= 3600 ? `${Math.floor(sec / 3600)} ч ${Math.floor((sec % 3600) / 60)} мин` : sec >= 60 ? `${Math.floor(sec / 60)} мин ${sec % 60} с` : `${sec} с`);
  const fxTime = (sec) => (sec >= 86400 ? `${Math.floor(sec / 86400)}д` : sec >= 3600 ? `${Math.floor(sec / 3600)}ч` : sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec}`);
  function drawFx() {
    const now = Date.now();
    fxList = fxList.filter((e) => !e.end || e.end > now);
    requestAnimationFrame(() => document.getElementById('hud').style.setProperty('--fxh', ($('fxBar').offsetHeight ? $('fxBar').offsetHeight + 4 : 0) + 'px')); // группа и кнопки слева — ниже баффов
    $('fxBar').innerHTML = fxList.map((e, i) => `<button class="fx ${e.b ? 'buff' : 'debuff'}" data-i="${i}">${fxIcon(e)}${e.end ? `<em>${fxTime(Math.ceil((e.end - now) / 1000))}</em>` : e.tox ? `<em>${e.tox}%</em>` : ''}</button>`).join('');
  }
  setInterval(() => { if (fxList.length) drawFx(); }, 1000);
  $('fxBar').addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('.fx');
    if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    const e = fxList[+b.dataset.i];
    if (!e) return;
    const box = $('fxTip');
    box.innerHTML = `<div class="fx-tip-h">${fxIcon(e)}<div><b></b><small>${e.b ? 'Положительный эффект' : 'Отрицательный эффект'}${e.end ? ` · ещё ${fxLeft(Math.ceil((e.end - Date.now()) / 1000))}` : ''}</small></div></div><p></p>`;
    box.querySelector('b').textContent = e.n; box.querySelector('p').textContent = e.d;
    box.className = 'fx-tip ' + (e.b ? 'buff' : 'debuff');
    clearTimeout(box.tm); box.tm = setTimeout(() => box.classList.add('hidden'), 3500);
  });
  $('karmaChip').onclick = () => Town.toast(`🔴 Карма: осталось ${$('karmaChip').dataset.k}, отмыто ${$('karmaChip').dataset.top - $('karmaChip').dataset.k} из ${$('karmaChip').dataset.top}. ` + 'Карму отмывают только монстры, без автобоя: обычный −1, синий или жёлтый −2, полубосс −5, босс −15. Монстры на 10+ уровней ниже не считаются. Пока карма есть, вы красный: из опасного данжа не выйти');
  let passReadyN = 0; // сколько наград сезона можно забрать
  function setStats(s) {
    if (s.zc !== undefined) window.ZBT_CREDIT = s.zc; // кредит ЗБТ — для оплаты в магазине
    if (s.passReady !== undefined) { passReadyN = s.passReady; const pb = document.querySelector('[data-nav="play"]'); if (pb) pb.classList.toggle('pass-ready', passReadyN > 0); }
    if (s.fx) { const now = Date.now(); fxList = s.fx.map((e) => ({ ...e, end: e.l > 0 ? now + e.l * 1000 : 0 })); drawFx(); }
    if (s.passTier !== undefined) passTier = s.passTier;
    if (s.afLeft !== undefined) afLeft = s.afLeft;
    if (s.afOff !== undefined) afOff = s.afOff;
    if (s.karma !== undefined) { // карма: сколько осталось отмыть и полоска «отмыто из»
      const k = s.karma, top = Math.max(k, s.karmaTop || k);
      $('karmaChip').classList.toggle('hidden', !(k > 0));
      if (k > 0) { $('karmaText').textContent = `🔴 Карма ${k}`; $('karmaChip').dataset.k = k; $('karmaChip').dataset.top = top; $('karmaFill').style.width = (100 * (top - k) / top) + '%'; }
    }
    if (s.level !== undefined) myLvl = s.level;
    $('lvl').textContent = s.level;
    const tier = s.frame || avaTier(s.level); // купленная рамка — вместо рамки по уровню
    if ($('hudAvaFrame').dataset.t !== tier) { $('hudAvaFrame').dataset.t = tier; $('hudAvaFrame').style.backgroundImage = `url(assets/ui/ava/${tier}.webp?v=2)`; }
    $('hpFill').style.width = (100 * s.hp / s.maxHp) + '%';
    $('hpText').textContent = `${s.hp} / ${s.maxHp}${s.shield ? ` +🛡${s.shield}` : ''}`;
    if (s.resMax) {
      $('resFill').style.width = (100 * s.res / s.resMax) + '%';
      $('resText').textContent = `${resName}: ${s.res} / ${s.resMax}`;
      resNow = s.res; resMax = s.resMax;
    }
    if (s.ms) { // потолок уровня: полоса показывает Мастерство
      $('xpFill').style.width = (100 * s.ms.xp / s.ms.need) + '%';
      $('xpText').textContent = `⭐ Мастерство ${s.ms.lv}: ${s.ms.xp} / ${s.ms.need}`;
    } else {
      $('xpFill').style.width = (100 * s.xp / s.xpNext) + '%';
      $('xpText').textContent = `${s.xp} / ${s.xpNext} XP`;
    }
    $('gold').textContent = s.gold;
    if (s.gems !== undefined) $('gems').textContent = s.gems;
    $('dmg').textContent = s.dmg;
    if (s.form !== undefined || s.formKeys) applyForm(s);
    // Закрытые умения (откроются с уровнем или дубликатами)
    if (s.unlocked !== undefined) for (const btn of Object.values(skillBtns)) btn.el.classList.toggle('locked', btn.idx >= s.unlocked);
    if (passiveDef) {
      const parts = [];
      const sg = (v) => (v > 0 ? '+' + v : '−' + Math.abs(v));
      if (s.bonusDmg) parts.push(`${sg(s.bonusDmg)}% урона`);
      if (s.bonusSpd) parts.push(`${sg(s.bonusSpd)}% скор.`);
      if (s.passiveNote) parts.push(s.passiveNote);
      $('passive').textContent = `${passiveDef.icon} ${parts.join(' · ') || passiveDef.name}`;
    }
  }

  // ---------- Навигационная карта ----------
  // Нарисованная местность (трава с крапинками, вода с бликами, кроны, дорожки, тени у стен) собирается один раз на зону;
  // поверх каждые 3 кадра — монстры, боссы, порталы, здания, игроки и стрелка героя. Нажатие — большая карта с легендой.
  let minimapBase = null, mmZone = null, mmBig = false;
  const MM_PAL = {
    green: { grass: [86, 142, 58], water: [52, 112, 176], tree: [38, 92, 40], path: [196, 168, 112], flowers: [104, 152, 66], dirt: [132, 108, 76], rock: [86, 84, 82], wall: [120, 60, 46], plaza: [206, 192, 156], deco: [170, 146, 100], edge: [24, 30, 18] },
    abyss: { grass: [52, 44, 60], water: [24, 14, 38], tree: [66, 40, 52], path: [92, 80, 100], flowers: [64, 50, 74], dirt: [70, 58, 64], rock: [40, 36, 46], wall: [104, 52, 140], plaza: [96, 88, 112], deco: [120, 100, 130], edge: [10, 6, 14] },
    sky: { grass: [214, 228, 246], water: [110, 186, 238], tree: [232, 196, 96], path: [244, 236, 214], flowers: [224, 232, 248], dirt: [208, 214, 230], rock: [184, 198, 222], wall: [222, 186, 102], plaza: [252, 248, 234], deco: [230, 210, 160], edge: [120, 130, 160] },
    dungeon: { grass: [92, 86, 78], water: [30, 40, 60], tree: [60, 56, 50], path: [104, 96, 86], flowers: [92, 86, 78], dirt: [84, 76, 66], rock: [26, 24, 26], wall: [22, 20, 22], plaza: [112, 104, 92], deco: [140, 120, 90], edge: [8, 8, 10] },
  };
  const TKEY = ['grass', 'water', 'tree', 'path', 'flowers', 'dirt', 'rock', 'wall', 'plaza'];
  const SOLID_T = new Set([1, 2, 6, 7, 16]);
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function buildMinimap(map) {
    mmFar = null;
    const S = 4, W = map.w, H = map.h, pal = MM_PAL[map.kind === 'dungeon' ? 'dungeon' : map.theme] || MM_PAL.green;
    const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(W * S, H * S), d = img.data;
    const tAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 6 : map.tiles[y * W + x]);
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      const t = tAt(tx, ty), key = t === 16 ? 'deco' : TKEY[t] || 'rock', base = pal[key];
      const solid = SOLID_T.has(t);
      for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
        const X = tx * S + px, Y = ty * S + py, n = hash(X, Y);
        let k = 0.9 + n * 0.2, col = base;
        if (t === 2) { const dx = px - 1.5, dy = py - 1.5; if (dx * dx + dy * dy > 3.2) col = pal.grass; else k *= 0.8 + (py < 2 ? 0.35 : 0); } // кроны
        if (t === 1) { k = 0.85 + n * 0.1 + ((X + Y * 2) % 7 === 0 ? 0.35 : 0); } // блики на воде
        if (t === 4 && n > 0.9) col = [230, 200, 90]; // цветы
        // тень у края непроходимого (сверху светлее, снизу темнее — объём)
        if (solid && t !== 1) {
          if (py === 0 && !SOLID_T.has(tAt(tx, ty - 1))) k *= 1.25;
          if (py === S - 1 && !SOLID_T.has(tAt(tx, ty + 1))) k *= 0.55;
        } else if (!solid) {
          if (py === 0 && SOLID_T.has(tAt(tx, ty - 1)) && tAt(tx, ty - 1) !== 1) k *= 0.7;
          if ((px === 0 && SOLID_T.has(tAt(tx - 1, ty)) || px === S - 1 && SOLID_T.has(tAt(tx + 1, ty))) && tAt(tx, ty) !== 1) k *= 0.85;
        }
        if (t !== 1 && (tAt(tx, ty - 1) === 1 && py === 0 || tAt(tx, ty + 1) === 1 && py === S - 1)) col = [220, 210, 170]; // берег
        const i = (Y * W * S + X) * 4;
        d[i] = Math.min(255, col[0] * k); d[i + 1] = Math.min(255, col[1] * k); d[i + 2] = Math.min(255, col[2] * k); d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Виньетка: края темнее, как у старой карты
    const g = ctx.createRadialGradient(c.width / 2, c.height / 2, c.width * 0.25, c.width / 2, c.height / 2, c.width * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,6,2,.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    minimapBase = c; mmZone = map;
    const lbl = $('mmName'); if (lbl) lbl.textContent = map.name || '';
  }
  let mmTick = 0, mmLast = null, mmDir = 0;
  // Значки поверх карты: k — масштаб (1 — мини-карта, больше — большая карта)
  function mmMarks(ctx, state, myId, tile, map, sx, sy, k, now) {
    const ox = map.ox || 0, oy = map.oy || 0, P = (o) => [(o.x - ox) / tile * sx, (o.y - oy) / tile * sy];
    const dot = (x, y, r, fill, line) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = Math.max(1, r * 0.45); ctx.strokeStyle = line || 'rgba(0,0,0,.75)'; ctx.stroke(); };
    // Здания (золотой ромб) и порталы (пульсирующее фиолетовое кольцо)
    for (const o of map.objs || []) {
      if (o.ny && (!(window.NY && window.NY.on) || o.npc !== 'santa')) continue; // Санта — только в праздник
      const [x, y] = P(o);
      if (o.kind === 'portal') {
        const r = (2.6 + Math.sin(now / 300) * 0.5) * k;
        ctx.beginPath(); ctx.arc(x, y, r + 1.4 * k, 0, 7); ctx.fillStyle = 'rgba(190,120,255,.25)'; ctx.fill();
        dot(x, y, r, '#b77dff', '#2a0a44');
        ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, 7); ctx.fillStyle = '#f2e6ff'; ctx.fill();
      } else if (o.kind === 'place') {
        const r = 2.4 * k; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
        ctx.fillStyle = '#ffd36a'; ctx.fill(); ctx.lineWidth = Math.max(1, k * 0.8); ctx.strokeStyle = '#3a2408'; ctx.stroke();
      } else if (o.kind === 'npc') {
        // Поручитель с заданиями: значок с «!» (новое задание), «?» (сдать) или «…» (в процессе)
        const st = ((window.gameScene && window.gameScene.npcMarks) || {})[o.npc];
        const ch = st === 'ready' ? '?' : st === 'prog' ? '…' : '!';
        const col = st === 'ready' ? '#7dff6a' : st === 'prog' || st === 'low' ? '#c8c0b0' : '#ffd23a';
        const r = (st === 'new' || st === 'ready' ? 3.4 + Math.sin(now / 260) * 0.4 : 3) * k;
        dot(x, y, r, '#2a1a08', col);
        ctx.font = `bold ${Math.round(r * 1.6)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = col; ctx.fillText(ch, x, y + r * 0.08); ctx.textBaseline = 'alphabetic';
      }
    }
    // На большой карте — подписи зданий и порталов
    if (k >= 3) {
      ctx.font = `${Math.round(4.6 * k)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      for (const o of map.objs || []) {
        if (o.kind !== 'place' && o.kind !== 'portal' && o.kind !== 'npc' || !o.name) continue;
        if (o.ny && (!(window.NY && window.NY.on) || o.npc !== 'santa')) continue;
        const [x0, y] = P(o), t = o.num ? ['I', 'II', 'III', 'IV', 'V', 'VI'][o.num - 1] : window.I18N ? I18N.tr(o.name) : o.name; // данжи — номером, как на порталах
        const half = ctx.measureText(t).width / 2 + 2, x = Math.max(half, Math.min(ctx.canvas.width - half, x0));
        ctx.lineWidth = 1.2 * k; ctx.strokeStyle = 'rgba(10,6,2,.9)'; ctx.strokeText(t, x, y + 7.5 * k);
        ctx.fillStyle = o.kind === 'portal' ? '#e6ccff' : o.kind === 'npc' ? '#ffd23a' : '#ffe7a8'; ctx.fillText(t, x, y + 7.5 * k);
      }
    }
    // Монстры: обычные — красные точки, полубоссы и боссы — крупнее, с золотой каймой
    // Дальние монстры приходят точками (сервер шлёт их раз в 3 тика): [x/8, y/8, крупный]
    if (state.mm) mmFar = state.mm; else if (!state.m.length && !mmFar) mmFar = [];
    for (const [fx8, fy8, big] of mmFar || []) {
      const [x, y] = P({ x: fx8 * 8, y: fy8 * 8 });
      if (big) dot(x, y, 2.6 * k, '#ff3a2a', '#ffd36a'); else dot(x, y, 1.3 * k, '#ff5040', 'rgba(40,0,0,.8)');
    }
    for (const m of state.m) {
      const [x, y] = P(m), big = m.rk === 'boss' || m.rk === 'world' || m.rk === 'mini';
      if (big) { dot(x, y, (m.rk === 'mini' ? 2.6 : 3.4) * k, '#ff3a2a', '#ffd36a'); } else dot(x, y, 1.3 * k, '#ff5040', 'rgba(40,0,0,.8)');
    }
    // Другие игроки — белые точки, герой — жёлтая стрелка по направлению движения
    for (const p of state.p) {
      const [x, y] = P(p);
      if (p.id !== myId) { if (!map.pk && !p.stealth) dot(x, y, 1.7 * k, '#ffffff', '#1a3050'); continue; } // в опасном данже других игроков на карте не видно
      if (mmLast && Math.hypot(p.x - mmLast.x, p.y - mmLast.y) > 2) mmDir = Math.atan2(p.y - mmLast.y, p.x - mmLast.x);
      mmLast = { x: p.x, y: p.y };
      ctx.save(); ctx.translate(x, y); ctx.rotate(mmDir + Math.PI / 2);
      const r = 4 * k;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, 7); ctx.fillStyle = 'rgba(255,230,120,.22)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, r * 0.8); ctx.lineTo(0, r * 0.35); ctx.lineTo(-r * 0.75, r * 0.8); ctx.closePath();
      ctx.fillStyle = '#ffe14a'; ctx.fill(); ctx.lineWidth = Math.max(1, k); ctx.strokeStyle = '#3a2400'; ctx.stroke();
      ctx.restore();
    }
  }
  function mmFog(ctx, state, map, tile, sx, sy) {
    const ex = map.fog && window.gameScene && window.gameScene.explored.get(map.id);
    if (!ex) return state;
    ctx.fillStyle = '#07080b';
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (!ex.has(y * map.w + x)) ctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx) + 1, Math.ceil(sy) + 1);
    const ox = map.ox || 0, oy = map.oy || 0;
    return { ...state, m: state.m.filter((m) => ex.has(Math.floor((m.y - oy) / tile) * map.w + Math.floor((m.x - ox) / tile))) };
  }
  let mmFar = null; // дальние монстры для мини-карты
  function drawMinimap(state, myId, tile, map) {
    if (state.mm) mmFar = state.mm; // запомнить, даже если этот кадр мини-карта пропустит
    if (++mmTick % 3 || !minimapBase) return;
    const now = performance.now();
    for (const [id, k] of [['minimap', 1], ...(mmBig ? [['mmBigCnv', 2.2]] : [])]) {
      const cnv = $(id); if (!cnv) continue;
      const dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(cnv.clientWidth * dpr), ch = Math.round(cnv.clientHeight * dpr);
      if (cnv.width !== cw || cnv.height !== ch) { cnv.width = cw; cnv.height = ch; }
      const ctx = cnv.getContext('2d');
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(minimapBase, 0, 0, cw, ch);
      const sx = cw / map.w, sy = ch / map.h;
      mmMarks(ctx, mmFog(ctx, state, map, tile, sx, sy), myId, tile, map, sx, sy, k * dpr, now);
    }
  }
  // Большая карта по нажатию: вся зона, легенда, закрытие тапом
  $('mmWrap').onclick = () => {
    mmBig = true;
    const box = document.createElement('div'); box.className = 'mm-big';
    box.innerHTML = `<canvas id="mmBigCnv"></canvas><div class="mm-legend">
      <span><i class="lg-me"></i>Вы</span><span><i class="lg-pl"></i>Игроки</span><span><i class="lg-mob"></i>Монстры</span>
      <span><i class="lg-boss"></i>Боссы</span><span><i class="lg-portal"></i>Порталы</span><span><i class="lg-place"></i>Здания</span></div>`;
    Town.open('🗺️ ' + ((mmZone && mmZone.name) || 'Карта'), box);
    const cnv = box.querySelector('canvas'), z = mmZone || { w: 1, h: 1 };
    const side = Math.min(box.clientWidth || 340, innerHeight * 0.62);
    cnv.style.width = side + 'px'; cnv.style.height = side * z.h / z.w + 'px';
    const stop = setInterval(() => { if ($('sheet').classList.contains('hidden') || !document.body.contains(cnv)) { mmBig = false; clearInterval(stop); } }, 300);
  };

  const vibrate = (kind) => {
    if (!Settings.get('vibro')) return;
    const h = tg && tg.HapticFeedback;
    if (!h) { if (navigator.vibrate) navigator.vibrate(kind === 'heavy' ? 40 : kind === 'medium' ? 25 : 12); return; }
    if (kind === 'success') h.notificationOccurred('success');
    else h.impactOccurred(kind);
  };

  // ---------- Умения (до трёх кнопок) ----------
  const skillBtns = {};
  function buildSkills(hero) {
    const box = $('skills');
    box.innerHTML = '';
    box.className = `skills n${hero.skills.length}`;
    hero.skills.forEach((sk, i) => {
      const b = document.createElement('button');
      b.className = `round skill s${i}${SkillArt.has(hero.id) ? ' art' : ''}`;
      b.innerHTML = `<span class="sk-icon">${SkillArt.icon(hero.id, i, sk.icon)}</span><i class="sk-cd"></i><em>${sk.name}</em>`;
      b.addEventListener('pointerdown', (e) => { input.skill = sk.id; b.classList.add('pressed'); e.preventDefault(); });
      const up = () => b.classList.remove('pressed');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      box.appendChild(b);
      skillBtns[sk.id] = { el: b, cd: b.querySelector('.sk-cd'), timer: 0, sk, idx: i };
    });
    markAutoSkills(hero.id);
  }
  // Значок «A» на кнопке умения, которое срабатывает само по перезарядке; настройка уходит на сервер (оффлайн-автобой)
  function markAutoSkills(heroId) {
    const cfg = (Settings.get('skillCfg') || {})[heroId] || {};
    for (const b of Object.values(skillBtns)) b.el.classList.toggle('auto-sk', !!(cfg.auto || {})[b.sk.id]);
    if (socket) socket.emit('skillCfg', { hero: heroId, order: cfg.order || [], off: [...Object.keys(cfg.off || {}).filter((k) => cfg.off[k]), ...Object.keys(cfg.afOn || {}).filter((k) => cfg.afOn[k] === false)], on: Object.keys(cfg.afOn || {}).filter((k) => cfg.afOn[k]) });
  }
  window.markAutoSkills = markAutoSkills;
  function startSkillCd(id, ms, total = ms) {
    // Точное время готовности от сервера: нажатие на перезарядке — без звука и надписи (см. game.js → predictSkill)
    if (window.gameScene) (window.gameScene.skillReady ??= {})[id] = performance.now() + Math.max(0, ms) - 120;
    const btn = skillBtns[id];
    if (!btn) return;
    const until = performance.now() + ms;
    if (ms <= 0) { cancelAnimationFrame(btn.timer); btn.el.classList.remove('cooling'); btn.cd.style.background = ''; btn.cd.textContent = ''; return; }
    btn.el.classList.add('cooling');
    cancelAnimationFrame(btn.timer);
    const tick = () => {
      const left = until - performance.now();
      if (left <= 0) { btn.el.classList.remove('cooling'); btn.cd.style.background = ''; btn.cd.textContent = ''; return; }
      btn.cd.style.background = `conic-gradient(rgba(0,0,0,.7) ${360 * (left / total)}deg, transparent 0)`;
      btn.cd.textContent = Math.ceil(left / 1000);
      btn.timer = requestAnimationFrame(tick);
    };
    tick();
  }
  function hudToast(text) {
    const t = $('hudToast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(hudToast.tm);
    hudToast.tm = setTimeout(() => t.classList.add('hidden'), 1500);
    vibrate('light');
  }

  // ---------- Запуск ----------
  let socket = null, game = null;
  let passTier = 0, autoOn = false; // орден сезона (0 — нет) и включён ли автобой
  let afLeft = 0, afOff = 0, myLvl = 1; // автобой без ордена: мс на сегодня (−1 — без лимита, орден), уровень героя
  // Советы на экране загрузки мира
  const LOAD_TIPS = [
    'Совет: тапните по монстру — герой сам подойдёт и атакует.',
    'Совет: в данже карта открывается по мере продвижения — туман скрывает неразведанное.',
    'Совет: босс данжа приходит по расписанию — ворота его комнаты откроются сами.',
    'Совет: дубликаты героев делают его сильнее, а лишнее превращается в осколки душ.',
    'Совет: мировой босс — общая битва, награду получают все участники.',
    'Совет: если телефон греется, включите в настройках ограничение 30 кадров.',
  ];
  // Картинка экрана загрузки мира — если файл есть (без него остаётся тёмный фон)
  { const im = new Image(); im.onload = () => $('worldLoad').classList.add('has-art'); im.src = 'assets/ui/loading_world.webp'; }

  function startGame(selected, name) {
    Lobby.setBusy(true);
    Lobby.setStatus('Подключение...');

    socket = io({ transports: ['websocket', 'polling'], reconnectionDelay: 400, reconnectionDelayMax: 2000 });
    const joinData = () => ({ hero: selected, initData: tg ? tg.initData : '', guestId, guestName: name, lang: window.I18N && I18N.lang }); // язык — для уведомлений бота
    let queueTm = 0;
    socket.on('connect', () => {
      $('netBadge').classList.add('hidden');
      if (socket.recovered) return; // связь вернулась, сессия цела — герой там же, заново входить не нужно
      socket.emit('join', joinData());
    });
    // Автобой и свёрнутая игра: пока игра открыта, автобоем управляет она сама; свёрнутая (Telegram держит её в фоне) —
    // заморожена, а связь жива: сервер считал минуты, а герой стоял. Сворачиваем — отключаемся, и героя ведёт серверный
    // бот, как после закрытия игры; вернулись — входим снова (бот заканчивает, герой продолжает с того же места)
    { let afAway = false;
      const away = () => { if (autoOn && socket.connected && game) { afAway = true; socket.disconnect(); } };
      const back = () => { if (afAway && !socket.connected) { afAway = false; Lobby.setStatus('Подключение...'); socket.connect(); } };
      document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()));
      if (tg && tg.onEvent) { try { tg.onEvent('deactivated', away); tg.onEvent('activated', back); } catch { /* старый Telegram */ } }
    }
    // Сервер заполнен — очередь: показываем место и сами пробуем войти каждые 8 секунд
    // «Я здесь»: касание экрана раз в 20 с — сервер не отключит бездействующим при очереди того, кто листает окна
    { let aliveAt = 0; document.addEventListener('pointerdown', () => { const n = Date.now(); if (n - aliveAt > 20000 && socket.connected) { aliveAt = n; socket.emit('alive'); } }, { passive: true, capture: true }); }
    socket.on('queue', (q) => {
      Lobby.setStatus(`⏳ Сервер заполнен (${q.max} игроков). Вы в очереди: ${q.pos} из ${q.total}${q.eta ? ` · примерно ${q.eta} мин` : ''}. Вход — автоматически, не закрывайте игру`);
      clearTimeout(queueTm);
      queueTm = setTimeout(() => { if (socket.connected && !game) socket.emit('join', joinData()); }, 8000);
    });
    socket.on('error_msg', (m) => { Lobby.setStatus(m); Lobby.setBusy(false); socket.disconnect(); });
    // Тот же аккаунт вошёл в другой вкладке / на другом устройстве — эта сессия закрыта сервером
    socket.on('kicked', (m) => {
      socket.disconnect();
      const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(8,6,12,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;color:#f3e6c4;font:16px/1.4 inherit';
      ov.innerHTML = `<div style="font-size:42px">🔌</div><div>${window.I18N ? I18N.tr(m) : m}</div>`;
      const b = document.createElement('button'); b.className = 'l2-btn'; b.textContent = window.I18N ? I18N.tr('Играть здесь') : 'Играть здесь';
      b.onclick = () => location.reload();
      ov.appendChild(b); document.body.appendChild(ov);
    });
    socket.on('chat', (m) => addChat(m));
    socket.on('chatHistory', (list) => { chatList.innerHTML = ''; for (const m of list || []) addChat(m, true); });
    socket.on('stats', setStats);
    socket.on('skillUsed', ({ id, cooldown }) => startSkillCd(id, cooldown));
    // Экран не гаснет, пока идёт автобой и игра открыта (Wake Lock; где не поддерживается — просто ничего не делает).
    // Телефон снимает блокировку при сворачивании — вернулись в игру с автобоем — ставим снова
    let wakeLock = null, wakeWant = false;
    const keepAwake = async (on) => {
      wakeWant = on;
      try {
        if (on && !wakeLock && navigator.wakeLock && !document.hidden) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
        else if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release(); }
      } catch { wakeLock = null; } // не дали (энергосбережение и т. п.) — не страшно
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && wakeWant) keepAwake(true); });
    // ---------- Автобой (Золотой орден и выше) ----------
    socket.on('autofarm', (on) => {
      if (autoOn !== on) Town.toast(on ? '⚔️ Автобой включён — герой сражается сам' : 'Автобой выключен');
      autoOn = on; window.__autoOn = on; keepAwake(on);
      if (window.gameScene) { window.gameScene.autoFarm = on; if (!on) { window.gameScene.walkTo = null; window.gameScene.autoWalk = null; } }
      document.querySelector('[data-nav="play"]').classList.toggle('auto-on', on); // светится, пока идёт автобой
    });
    socket.on('passTier', (t) => { passTier = t; });
    // Сервер сократил перезарядку (убийство Найри) — обновляем таймеры кнопок
    socket.on('skillCds', (cds) => Object.entries(cds).forEach(([id, c]) => startSkillCd(id, c.left, c.total)));
    // Отказ сервера: локальная отметка «умение только что нажато» сбрасывается, чтобы следующее нажатие снова дало отклик
    socket.on('skillFail', (msg) => {
      const sc = window.gameScene;
      // Автобой: умение не сработало из-за условия — 3 с его не берём, чтобы не застревать (и без всплывающих сообщений)
      if (sc && sc.autoFarm && sc.lastSkillSent && performance.now() - sc.lastSkillSent.at < 1500) { (sc.skillReady ??= {})[sc.lastSkillSent.id] = performance.now() + (/Оглушение|Заморожен|Не хватает/.test(msg) ? 400 : 3000); return; } // оглушили или не хватило ресурса — пробуем снова почти сразу (раньше умение пропадало на 3 с — заметно в выживании)
      hudToast(msg); if (sc) sc.skillAt = {};
    });
    // Обрыв связи: игра не останавливается, сверху — значок; через 2 минуты без связи сервер отпустит героя
    socket.on('disconnect', () => { if (game) $('netBadge').classList.remove('hidden'); });
    // Выкладка: сервер предупредил, что перезапускается — вместо «слабой связи» пишем, что это обновление
    socket.on('srvRestart', (x) => { const nb = $('netBadge'); nb.dataset.txt ??= nb.textContent; nb.textContent = `🔄 Обновление игры — вернём через ~${(x && x.sec) || 30} с`; nb.classList.remove('hidden');
      setTimeout(() => { if (nb.dataset.txt) nb.textContent = nb.dataset.txt; }, 180e3); });
    socket.on('resumed', (d) => { $('netBadge').classList.add('hidden'); if (window.gameScene && window.gameScene.me) { window.gameScene.me.x = d.x; window.gameScene.me.y = d.y; } });
    // Новый год: состояние праздника (декор, Санта, снежки). Сменилось — город перерисовывается
    socket.on('ny', (d) => { window.NY = d || null; const g = window.gameScene; if (g && g.zone && g.zone.kind === 'town') g.buildZone(g.zone); });
    socket.on('nyDrop', (d) => { const g = window.gameScene; if (g && d) g.floatText(d.x, d.y - 60, `${d.fl ? `+${d.fl} ❄️` : ''}${d.gift ? ` +${d.gift} 📦` : ''}${d.bf ? ` +${d.bf} 🩸` : ''}`.trim(), '#bfe8ff', 13); });
    socket.on('uiSkin', (x) => { if (window.UiSkin) UiSkin.set(x && x.ui); }); // пробный стиль окон закончился
    socket.on('welcome', (w) => {
      { const nb = $('netBadge'); if (nb.dataset.txt) { nb.textContent = nb.dataset.txt; delete nb.dataset.txt; } }
      window.P_DEF = w.pDef || null;
      window.NY = w.ny || null;
      if (window.UiSkin) UiSkin.set(w.ui); // стиль окон (Внешний вид)
      // Новый год: праздничные заставки (загрузка игры — со следующего входа, загрузка мира — сразу), если картинки уже есть
      try { localStorage.setItem('nyOn', w.ny && w.ny.on ? '1' : '0'); } catch { /* нет хранилища */ }
      if (w.ny && w.ny.on) { const im = new Image(); im.onload = () => $('worldLoad').classList.add('has-ny'); im.src = 'assets/ui/loading_world_ny.webp'; } else $('worldLoad').classList.remove('has-ny');
      window.__myName = w.myName || null;
      window.__stk = w.stk || []; if (window.renderStickers) window.renderStickers();
      // Новый вход: автобой — выключен, пока сервер сам не включит его снова (вернулись в свой данж). Иначе после захода
      // в город включённый на телефоне автобой гонял героя по городу
      autoOn = false; window.__autoOn = false; keepAwake(false); if (window.gameScene) { window.gameScene.autoFarm = false; window.gameScene.walkTo = null; window.gameScene.autoWalk = null; }
      { const nb = document.querySelector('[data-nav="play"]'); if (nb) nb.classList.remove('auto-on'); }
      // Игра открыта со старой версии, а сервер уже обновился — перезагружаем страницу и сразу входим тем же героем,
      // иначе новые кнопки и окна не появятся, пока игрок сам не закроет игру
      // 2.01 тихая выкладка: перезагрузка — только если этот интерфейс слишком старый для нового сервера (CLIENT_MIN в server/index.js).
      // Иначе играем дальше, а новый интерфейс подтянется при следующем входе (или по кнопке «Обновить»)
      if (w.cmin && CLIENT_REV < w.cmin) { store.set('lastHero', selected); store.set('autoStart', '1'); location.reload(); return; }
      if (w.ver && window.__srvVer && w.ver !== window.__srvVer && !window.__updChip) {
        window.__updChip = 1;
        const c = document.createElement('button'); c.className = 'upd-chip'; c.textContent = '🔄 Игра обновилась — нажмите, чтобы обновить';
        c.onclick = () => { store.set('lastHero', selected); store.set('autoStart', '1'); location.reload(); };
        document.body.appendChild(c); setTimeout(() => c.classList.add('upd-chip-small'), 15000);
      }
      if (w.ver) window.__srvVer = w.ver;
      // Итог автобоя без вас — окном при входе (10.12): сколько, что добыто и чем закончилось (погиб — кто убил)
      if (w.afLast && !window.__afShown) { window.__afShown = 1; const L = w.afLast; setTimeout(() => {
        const box = document.createElement('div');
        box.innerHTML = `<p class="sheet-hint"><b></b></p>${L.stopped ? '<p class="sheet-hint">Больше времени автобоя без вас — в сезонных орденах.</p>' : `<div class="pd-power"><span class="pw">${L.mins} мин</span><span>Монстров: ${L.kills}</span><span>+${L.gold} 💰</span>${L.lv > 0 ? `<span>+${L.lv} ур.</span>` : ''}</div>`}
          <small class="muted">${L.zone ? `${L.zone} · ` : ''}${new Date(L.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>`;
        box.querySelector('b').textContent = L.why;
        try { Town.open('🤖 Пока вас не было', box); } catch (e) { console.error('afLast', e); }
        try { Bag.act('afSeen'); } catch { /* не главное */ }
      }, 2500); }
      if (game) { // переподключение после долгого обрыва: входим заново без перезагрузки страницы
        $('netBadge').classList.add('hidden');
        try { if (window.gameScene && window.gameScene.rejoin && w.x !== undefined) { window.gameScene.rejoin(w); setStats(w.stats); return; } } catch (e) { console.error('rejoin', e); }
        location.reload(); return;
      }
      Lobby.hide();
      $('hud').classList.remove('hidden');
      const hero = w.heroes[selected];
      $('heroName').textContent = `${name} · ${hero.name}`;
      const sk = window.Skins && Skins.get(selected);
      if (sk && sk.portrait) $('hudAvaImg').src = sk.portrait; else $('hudAva').classList.add('hidden');
      resName = hero.resource.name; resRegen = hero.resource.regen > 0;
      $('resFill').style.background = hero.resource.color;
      buildSkills({ ...hero, id: selected });
      const atkArt = SkillArt.attack(selected) || 'assets/ui/ui_attack.webp';
      $('attackBtn').classList.toggle('art', !!atkArt);
      $('attackBtn').innerHTML = atkArt ? `<img src="${atkArt}" alt="⚔️" draggable="false">` : '⚔️';
      passiveDef = hero.passive || null;
      $('passive').classList.toggle('hidden', !passiveDef);
      setStats(w.stats);
      let zone = w.zone;
      buildMinimap(zone);
      Town.setContext({ socket, towns: w.towns, hero, heroLevel: () => +$('lvl').textContent || 1, heroes: w.heroes, skillUnlock: w.skillUnlock, onGacha: () => Lobby.openGacha(), api: Lobby.api, tg });
      Bag.init({ socket });
      // ---------- Группа ----------
      let party = null, inviteId = null;
      const renderParty = () => {
        const f = $('partyFrame');
        f.classList.toggle('hidden', !party);
        if (party) f.innerHTML = party.members.map((m) => `<div>${m.id === party.leader ? '<img class="ui-ic" src="assets/ui/ic_crown.webp" alt="👑">' : ''}${m.name} <small>${m.hero} · ${m.lvl} · ${m.zone}</small></div>`).join('');
      };
      socket.on('party', (p) => { party = p; renderParty(); });
      socket.on('partyInvite', (d) => {
        inviteId = d.id;
        const box = $('partyInvite');
        box.querySelector('b').textContent = `👥 ${d.from} приглашает вас в группу`;
        box.classList.remove('hidden');
        vibrate('medium');
      });
      $('piYes').onclick = () => { socket.emit('party', { op: 'accept', id: inviteId }); $('partyInvite').classList.add('hidden'); };
      $('piNo').onclick = () => $('partyInvite').classList.add('hidden');
      // Быстрое зелье: сначала большое, потом обычное. Перезарядка 8 с — кнопка тускнеет
      const NO_POT = 'Нет такого предмета';
      let potBusy = false, potCdTm = null;
      const potCooldown = (ms) => {
        $('potBtn').classList.add('cooling');
        clearTimeout(potCdTm);
        potCdTm = setTimeout(() => $('potBtn').classList.remove('cooling'), ms);
      };
      const drinkPotion = async (auto) => {
        if (potBusy) return null;
        potBusy = true;
        const r = await Bag.act('useMat', { mat: 'potBest' }); // сервер берёт самое сильное зелье
        potBusy = false;
        if (!r.error) {
          potCooldown(8000);
          // Выпито — маленькая зелёная цифра над героем, без сообщения посреди экрана
          const sc = window.gameScene, me = sc && sc.me;
          if (me && r.healed) sc.floatText(me.e.c.x, me.e.c.y - 30, '+' + r.healed, '#5dff7a', 10);
        } else if (!auto) Town.toast(r.error === NO_POT ? 'Нет зелий — купите в лавке эликсиров' : r.error);
        return r;
      };
      // pointerdown, а не click: на iPhone click не приходит, пока другой палец держит джойстик или атаку
      $('potBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); vibrate('light'); drinkPotion(false); });
      // Смена цели: следующий монстр / следующий игрок. Кнопка видна, пока рядом бывают такие цели (гаснет через 5 с без них)
      const tgtSeen = { mob: 0, pl: 0 };
      for (const [id, pl] of [['tgtMob', false], ['tgtPl', true]]) $(id).addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation(); vibrate('light'); const sc = window.gameScene; if (sc && sc.me) sc.cycleTarget(pl);
      });
      setInterval(() => {
        const sc = window.gameScene, now = Date.now();
        const alive = !!(sc && sc.me && sc.me.data && !sc.me.data.dead && sc.monsters);
        if (alive) for (const e of sc.monsters.values()) { if (!e.data || e.data.hp <= 0) continue; if (e.pvp || e.heroClone) tgtSeen.pl = now; else tgtSeen.mob = now; }
        $('tgtMob').classList.toggle('hidden', !alive || now - tgtSeen.mob > 5000);
        $('tgtPl').classList.toggle('hidden', !alive || now - tgtSeen.pl > 5000);
      }, 500);
      // Автозелье (Настройки → Управление): здоровья меньше порога — пьём само
      let autoPotNext = 0, noPotWarned = false;
      setInterval(async () => {
        const sc = window.gameScene, d = sc && sc.me && sc.me.data;
        // В данже выживания и на арене зелья запрещены — кнопки нет, автозелье молчит
        const surv = !!(sc && sc.zone && (sc.zone.kind === 'survival' || sc.zone.kind === 'pvp')); // и на арене
        if ($('potBtn').classList.contains('no-surv') !== surv) { $('potBtn').classList.toggle('no-surv', surv); $('potBtn').style.display = surv ? 'none' : ''; }
        if (surv) return;
        if (!Settings.get('autoPot') || !d || d.dead || !d.maxHp || Date.now() < autoPotNext) return;
        if (d.hp / d.maxHp * 100 >= Settings.get('autoPotAt')) { noPotWarned = false; return; }
        autoPotNext = Date.now() + 1000;
        const r = await drinkPotion(true);
        if (!r) return;
        if (!r.error) autoPotNext = Date.now() + 8000;
        else if (r.error === NO_POT) { autoPotNext = Date.now() + 20000; if (!noPotWarned) { noPotWarned = true; Town.toast('Автозелье: зелья закончились'); } }
      }, 250);
      // Автозелье энергии (Настройки → Управление): маны/энергии/ци меньше порога — пьём «Зелье энергии».
      // Своя перезарядка на сервере (не мешает зелью здоровья). У ярости и похожих ресурсов (копятся в бою) — не пьём
      let autoResNext = 0, noResWarned = false;
      setInterval(async () => {
        const sc = window.gameScene, d = sc && sc.me && sc.me.data;
        if (!sc || !sc.zone || sc.zone.kind === 'survival' || sc.zone.kind === 'pvp') return;
        if (!Settings.get('autoRes') || !resRegen || !d || d.dead || !(resMax > 0) || Date.now() < autoResNext) return;
        if (resNow / resMax * 100 >= Settings.get('autoResAt')) { noResWarned = false; return; }
        autoResNext = Date.now() + 1000;
        const r = await Bag.act('useMat', { mat: 'potRes' });
        if (!r || !r.error) { autoResNext = Date.now() + 8000; return; }
        if (r.error === NO_POT) { autoResNext = Date.now() + 30000; if (!noResWarned) { noResWarned = true; Town.toast('Автозелье энергии: зелья энергии закончились'); } }
        else autoResNext = Date.now() + 3000;
      }, 400);
      // Профиль другого игрока: герой, сила, надетое снаряжение (тап — карточка вещи), приглашение в группу
      const openPlayer = async (id, name) => {
        if (!Bag.inv()) await Bag.refresh(); // справочники для карточек вещей
        const r = await Bag.act('inspect', { id, name });
        if (r.error || !r.player) { Town.toast(r.error || 'Не удалось открыть профиль'); return; }
        const pl = r.player, H = w.heroes[pl.hero] || {}, P = pl.power;
        const box = document.createElement('div');
        box.className = 'pp';
        const bySlot = Object.fromEntries(pl.worn.map((it) => [it.slot, it]));
        const inMyParty = pl.party && pl.party === pl.myParty;
        box.innerHTML = `<div class="pp-head"><div class="pp-art"></div><div class="pp-info">
            <b class="pp-name"></b>${pl.title ? `<small class="pp-title">🎖️ ${pl.title}</small>` : ''}${pl.ms ? `<small class="pp-title">⭐ Мастерство ${pl.ms}</small>` : ''}<small>${H.name || pl.hero}${H.title ? ` · ${H.title}` : ''}</small>
            <small>Уровень ${pl.level} · ${'★'.repeat(Math.min(pl.dupes, 5)) || '☆'}${pl.dupes > 5 ? '+' + (pl.dupes - 5) : ''}${pl.rating ? ` · 🏟️ ${pl.rating}` : ''}</small></div></div>
          <div class="pd-power"><span class="pw">Сила <b>${P.power}</b></span><span>❤️ ${P.hp}</span><span>⚔️ ${P.dmg}</span><span>🎯 ${P.crit}%</span></div>
          <div class="ic-sec">Снаряжение</div>
          <div class="pp-gear">${pl.slots.map((s) => `<div class="pp-slot" data-s="${s}">${bySlot[s] ? Bag.cell(bySlot[s], 'other') : '<span class="pp-empty"></span>'}<em>${pl.slotNames[s]}</em></div>`).join('')}</div>
          ${pl.me ? '' : `<button class="l2-btn wide" id="ppInvite" ${pl.party ? 'disabled' : ''}>${inMyParty ? '✓ В вашей группе' : pl.party ? 'Уже в другой группе' : '👥 Пригласить в группу'}</button>
          ${window.NY && (window.NY.on || window.NY.snow) && window.gameScene && window.gameScene.zone && window.gameScene.zone.kind === 'town' ? '<button class="l2-btn wide" id="ppSnow">❄️ Кинуть снежок</button>' : ''}
          <div class="btn-row"><button class="l2-btn" id="ppPm">✉️ Написать</button><button class="l2-btn" id="ppClan">🛡️ В клан</button><button class="l2-btn" id="ppFr">🤝 В друзья</button></div>`}`;
        box.querySelector('.pp-name').textContent = pl.name;
        const art = window.Lobby && Lobby.heroCanvas(pl.hero, true);
        if (art) box.querySelector('.pp-art').append(art);
        box.querySelector('.pp-gear').onclick = (e) => { const s = e.target.closest('.pp-slot'); if (s && bySlot[s.dataset.s]) Bag.card(bySlot[s.dataset.s]); };
        const inv = box.querySelector('#ppInvite');
        if (inv) inv.onclick = () => { socket.emit('party', { op: 'invite', target: pl.id }); inv.disabled = true; inv.textContent = 'Приглашение отправлено'; };
        const pmB = box.querySelector('#ppPm'), clB = box.querySelector('#ppClan');
        if (pmB) pmB.onclick = () => { Town.close(); window.openPm(pl.id, pl.name); };
        const snB = box.querySelector('#ppSnow'); // Новый год: снежок (без урона; в «Снежной битве» — очко)
        if (snB) snB.onclick = async () => { const x = await Bag.act('nySnow', { id: pl.id }); if (x && x.error) Town.toast(x.error); else Town.close(); };
        if (clB) clB.onclick = async () => { const x = await clanAct({ op: 'invite', target: pl.id }); Town.toast(x.error || x.toast); };
        const frB = box.querySelector('#ppFr');
        if (frB) frB.onclick = async () => { const x = await friendAct({ op: 'add', target: pl.id }); Town.toast(x.error || x.toast); if (!x.error) frB.disabled = true; };
        Town.open(`👤 ${pl.name}`, box);
      };
      window.openPlayer = openPlayer; // профиль игрока из чата (меню по нику)
      // ---------- Рейтинги ----------
      const openRanks = window.openRanks = (tab = 'lvl') => {
        const page = (t) => async () => {
          const r = await new Promise((res) => socket.emit('ranks', { tab: t }, res));
          const box = document.createElement('div');
          if (r.error) { box.textContent = r.error; return box; }
          const hint = { war: 'Очки клана за неделю: босс данжа +13, полубосс +3, мировой босс +8, бой на арене +1 — за каждого участника. Лучший клан недели — «Владыки»: всем участникам +100 💎 и +10% опыта и золота на следующую неделю', lvl: 'Самый прокачанный герой каждого игрока', pow: 'Сила героя, которым вы играете, — то же число, что в окне героя: здоровье, урон, крит и скорость атаки с экипировкой, без эликсиров и еды', cl: 'Сила клана — сумма уровней лучших героев участников',
            wb: `Урон по мировым боссам за неделю (и по Крампусу). В понедельник в 00:00 МСК тройка лидеров получит на почту 🥇 ${r.prize[0]} 💎 · 🥈 ${r.prize[1]} 💎 · 🥉 ${r.prize[2]} 💎` }[t];
          const hn = (x) => { const H = x.hero && (Town.heroes() || {})[x.hero]; return H ? ` <small class="top-hero">· ${H.name}</small>` : ''; }; // 25.12: какой герой в «Силе»
          box.innerHTML = `<p class="sheet-hint">${hint}</p>${r.me ? `<div class="top-row me"><span>${r.me.place}</span><b>Вы</b><em>${r.me.val}${hn(r.me)}</em></div>` : '<small>Вас пока нет в этом рейтинге</small>'}
            <div class="tour-top">${r.list.map((x) => `<div class="top-row"><span>${x.place <= 3 ? ['🥇', '🥈', '🥉'][x.place - 1] : x.place}</span><b></b><em>${x.val}${hn(x)}</em></div>`).join('') || '<small>Пока пусто</small>'}</div>`;
          box.querySelectorAll('.tour-top .top-row b').forEach((b, i) => { b.textContent = r.list[i].name; });
          if (r.last && r.last.length) { // победители прошлой недели
            const lw = document.createElement('div');
            lw.innerHTML = `<div class="ic-sec">Победители прошлой недели</div>${r.last.map((x) => `<div class="top-row"><span>${['🥇', '🥈', '🥉'][x.place - 1]}</span><b></b><em>+${x.prize} 💎</em></div>`).join('')}`;
            lw.querySelectorAll('b').forEach((b, i) => { b.textContent = r.last[i].name; });
            box.append(lw);
          }
          return box;
        };
        const tabs = [['lvl', 'Уровень'], ['pow', 'Сила'], ['cl', 'Кланы'], ['war', 'Война кланов'], ['wb', 'Боссы недели']];
        Town.open('🏆 Рейтинги', Town.tabs(tabs.map(([t, n]) => [n, page(t)]), Math.max(0, tabs.findIndex(([t]) => t === tab))));
      };
      // ---------- Клан ----------
      const clanAct = (d) => new Promise((res) => socket.emit('clan', d, res));
      // Чужой клан: состав, уровни и вклад в «Клановую лихорадку» (нажатие на клан в рейтинге или в списке кланов)
      window.peekClan = async (id) => {
        const r = await clanAct({ op: 'peek', id });
        if (!r.peek) return Town.toast(r.error || 'Клан не найден');
        const k = r.peek, box = document.createElement('div');
        box.innerHTML = `<div class="pd-power"><span class="pw">⭐ <b>${k.rating}</b></span><span>${k.n}/${k.max}${k.reigns ? ` · 👑 ×${k.reigns}` : ''}</span></div>
          <p class="sheet-hint">Война кланов за неделю: <b>${k.war}</b>${k.evPts !== null ? ` · «Клановая лихорадка»: <b>${k.evPts}</b>` : ''}</p>
          <div class="ic-sec">Участники</div>${k.members.map((m) => `<div class="top-row"><span>${m.online ? '🟢' : '⚪'}</span><b class="nm"></b><em>${m.lvl} ур.${m.ev !== null ? ` · ${m.ev}` : ''}</em></div>`).join('')}`;
        box.querySelectorAll('.top-row b.nm').forEach((b, i) => { b.textContent = (k.members[i].leader ? '👑 ' : '') + k.members[i].name; });
        Town.open(`🛡️ ${k.name} [${k.tag}]`, box);
      };
      const openClan = async () => {
        const r = await clanAct({ op: 'info' });
        const box = document.createElement('div');
        // Все кланы по рейтингу: подать / отозвать заявку (если вы не в клане)
        const clanList = (canApply) => async () => {
          const L = await clanAct({ op: 'list' }), box = document.createElement('div');
          box.innerHTML = `<p class="sheet-hint">Рейтинг клана = сумма уровней участников + очки войны кланов за неделю + 100 за каждую победу в войне.${canApply ? ' Подайте заявку — глава клана примет её во вкладке «Заявки».' : ''}</p>`;
          if (!(L.list || []).length) box.insertAdjacentHTML('beforeend', '<div class="tw-soon">Кланов пока нет — создайте первый!</div>');
          for (const k of L.list || []) {
            const row = document.createElement('div'); row.className = 'tw-ev';
            row.innerHTML = `<span class="tw-ev-i clan-place">${k.place <= 3 ? ['🥇', '🥈', '🥉'][k.place - 1] : k.place}</span><div><b></b><small>⭐ ${k.rating} · ${k.n}/${k.max} · глава ${''}${k.reign ? ' · 👑 владыки' : ''}</small></div>${canApply && k.id !== canApply ? `<button class="l2-btn ${k.applied ? 'ghost' : ''}" ${k.n >= k.max && !k.applied ? 'disabled' : ''}>${k.applied ? 'Отозвать' : k.n >= k.max ? 'Мест нет' : 'Заявка'}</button>` : ''}`;
            row.querySelector('b').textContent = `${k.name} [${k.tag}]`;
            row.querySelector('small').childNodes[0].textContent = `⭐ ${k.rating} · ${k.n}/${k.max} · глава ${k.leader}${k.reign ? ' · 👑 владыки' : ''}`;
            row.style.cursor = 'pointer'; row.onclick = (e) => { if (!e.target.closest('button')) window.peekClan(k.id); };
            const btn = row.querySelector('button');
            if (btn) btn.onclick = async () => { const x = await clanAct({ op: k.applied ? 'unapply' : 'apply', id: k.id }); Town.toast(x.error || x.toast); if (!x.error) { openClan.tab = 0; openClan(); } };
            box.append(row);
          }
          return box;
        };
        if (!r.clan) {
          const make = () => {
            const box = document.createElement('div');
            box.innerHTML = `<p class="sheet-hint">Создайте свой клан (${r.price.toLocaleString('ru-RU')} 💰) — станете его главой, сможете принимать заявки.</p>
            <div class="clan-form"><input id="clName" maxlength="20" placeholder="Название клана"><input id="clTag" maxlength="4" placeholder="Тег (2–4)"><button class="l2-btn wide" id="clMake">🛡️ Создать клан · ${r.price.toLocaleString('ru-RU')} 💰</button></div>`;
            box.querySelector('#clMake').onclick = async () => { const x = await clanAct({ op: 'create', name: box.querySelector('#clName').value, tag: box.querySelector('#clTag').value }); Town.toast(x.error || x.toast); if (!x.error) openClan(); };
            box.querySelectorAll('input').forEach((i) => { i.addEventListener('keydown', (e) => e.stopPropagation()); i.addEventListener('focus', () => gameKeys(false)); i.addEventListener('blur', () => gameKeys(true)); });
            return box;
          };
          Town.open('🛡️ Клан', Town.tabs([['Кланы', clanList(true)], ['Создать клан', make]], 0)); return;
        }
        const c = r.clan, me = Lobby.profile() && Lobby.profile().uid, lead = c.leader === me, dep = !lead && c.members.some((m) => m.uid === me && m.dep), boss = lead || dep;
        const fmtT = (ms) => { const h = Math.max(0, Math.floor(ms / 3600e3)); return h >= 24 ? `${Math.floor(h / 24)} д ${h % 24} ч` : `${h} ч`; };
        const tabIdx = openClan.tab || 0; openClan.tab = 0;
        const reopen = (i) => { openClan.tab = i; openClan(); };
        const members = () => {
          const box = document.createElement('div');
          box.innerHTML = `<div class="pass-head"><b><img class="clan-emb" src="assets/ui/ic_clan.webp" alt="">${c.name} [${c.tag}]</b><small>⭐ Рейтинг ${c.rating} · Участников: ${c.members.length} / ${c.max} · в сети ${c.members.filter((m) => m.online).length} · тег [${c.tag}] виден над именами героев</small>
            ${c.system ? '' : `<small>⚔️ Война кланов: ${c.war.pts} очков за неделю${c.war.reign ? ` · 👑 Владыки недели: +10% опыта и золота · казна ${(c.war.pool / 1e9).toFixed(2)} GRAM (10% дохода Рынка и Торгового дома, делится в понедельник)` : ''}${c.war.reigns ? ` · побед: ${c.war.reigns}` : ''}</small>`}
          <div class="btn-row"><button class="l2-btn" id="clChat">💬 Клановый чат</button><button class="l2-btn ghost" id="clLeave">${c.system ? 'Выйти из Академии' : 'Покинуть клан'}</button></div></div>
          ${c.system ? '<p class="sheet-hint">🎓 Академия — клан для обучения: чат и помощь наставников. Хотите в настоящий клан — подайте заявку во вкладке «Рейтинг кланов» (из Академии выйдете, когда вас примут) или создайте свой.</p>' : ''}<div class="ic-sec">Участники</div>`;
          for (const m of c.members.sort((a, b) => b.online - a.online)) {
            const row = document.createElement('div'); row.className = 'tw-ev';
            row.innerHTML = `<div><b></b><small>${m.leader ? '👑 глава · ' : m.dep ? '🎖️ зам · ' : ''}ур. ${m.lvl || 1} · ${m.online ? '🟢 в сети' : `⚫ ${(() => { const h = Math.floor((Date.now() - (m.seen || 0)) / 36e5); return !m.seen ? 'не в сети' : h < 1 ? 'был меньше часа назад' : h < 24 ? `был ${h} ч назад` : `был ${Math.floor(h / 24)} дн. назад`; })()}`}</small></div>${!m.leader && m.uid !== me && (lead || (dep && !m.dep)) && !c.system ? `<div class="btn-row cl-btns"><button class="l2-btn ghost cl-take">${m.take ? '📦 Запретить брать' : '📦 Разрешить брать'}</button>${lead ? `<button class="l2-btn ghost cl-dep">${m.dep ? '🎖️ Снять зама' : '🎖️ Сделать замом'}</button><button class="l2-btn ghost cl-lead">👑 Передать клан</button><button class="l2-btn ghost cl-kick">Исключить</button>` : ''}</div>` : ''}`;
            row.querySelector('b').textContent = m.name;
            if (!m.leader && !c.system) row.querySelector('small').insertAdjacentHTML('beforeend', m.take ? ` · 📦 берёт из хранилища${m.wait > 0 ? ` через ${Math.ceil(m.wait / 864e5)} дн.` : ''}` : '');
            const k = row.querySelector('.cl-kick'), tk = row.querySelector('.cl-take');
            if (k) k.onclick = async () => { const x = await clanAct({ op: 'kick', uid: m.uid }); Town.toast(x.error || x.toast); reopen(0); };
            if (tk) tk.onclick = async () => { const x = await clanAct({ op: 'vaultAllow', uid: m.uid, on: !m.take }); Town.toast(x.error || x.toast); reopen(0); };
            const dp = row.querySelector('.cl-dep'), ld = row.querySelector('.cl-lead');
            if (dp) dp.onclick = async () => { const x = await clanAct({ op: 'deputy', uid: m.uid, on: !m.dep }); Town.toast(x.error || x.toast); reopen(0); };
            if (ld) ld.onclick = async () => { if (!confirm(`Передать клан игроку ${m.name}? Вы станете обычным участником, вернуть главенство сможет только новый глава.`)) return; const x = await clanAct({ op: 'transfer', uid: m.uid }); Town.toast(x.error || x.toast); reopen(0); };
            box.append(row);
          }
          box.insertAdjacentHTML('beforeend', '<p class="sheet-hint">Новые участники подают заявку во вкладке «Клан → Кланы»; ещё можно пригласить из профиля игрока (тап по герою на карте) → «В клан».</p>');
          box.querySelector('#clChat').onclick = () => { Town.close(); openChat(); setTab('clan'); };
          box.querySelector('#clLeave').onclick = async () => { const x = await clanAct({ op: 'leave' }); Town.toast(x.error || x.toast); Town.close(); };
          return box;
        };
        const quests = () => {
          const box = document.createElement('div'), Q = r.quests;
          box.innerHTML = `<p class="sheet-hint">Общий прогресс всего клана · обновятся через ${fmtT(Q.endsIn)}. Награду получает каждый, кто внёс вклад.</p>`;
          for (const q of Q.list) {
            const done = q.prog >= q.goal;
            const row = document.createElement('div'); row.className = `tw-ev quest ${q.claimed ? 'claimed' : done && q.mine ? 'ready' : ''}`;
            row.innerHTML = `<span class="tw-ev-i q-ic"><img src="assets/ui/quests/${q.id}.webp" alt="${q.icon}" onerror="this.replaceWith(this.alt)"></span><div><b>${q.name}</b><small>${q.desc} · ваш вклад: ${q.mine}</small>
              <div class="tw-prog"><i style="width:${Math.round((100 * q.prog) / q.goal)}%"></i><em>${q.prog} / ${q.goal}</em></div><small class="q-rew">${q.reward}</small></div>
              <button class="l2-btn" ${done && q.mine && !q.claimed ? '' : 'disabled'}>${q.claimed ? '✔' : '🎁'}</button>`;
            row.querySelector('button').onclick = async () => { const x = await clanAct({ op: 'questClaim', id: q.id }); Town.toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward'); reopen(1); };
            box.append(row);
          }
          return box;
        };
        const vault = () => {
          const box = document.createElement('div');
          box.innerHTML = `<p class="sheet-hint">Хранилище клана: ${c.vault.length} / ${c.vaultMax}. Положите ненужную вещь — её смогут взять глава и те, кому он разрешил (вкладка участников), через 7 дней после вступления в клан; до 3 вещей в день, глава — без лимита.</p>
            <button class="l2-btn wide" id="clPut">📥 Положить из сумки</button><div class="ic-sec">Предметы</div>`;
          if (!c.vault.length) box.insertAdjacentHTML('beforeend', '<small>Пока пусто</small>');
          for (const it of c.vault) {
            const row = document.createElement('div'); row.className = 'tw-ev';
            row.innerHTML = `<span class="tw-ev-i">${Bag.art(it)}</span><div><b style="color:${it.color}"></b><small>${it.rarName} · положил ${it.by || '—'}</small></div><button class="l2-btn">Взять</button>`;
            row.querySelector('b').textContent = it.name;
            const ic = row.querySelector('.tw-ev-i'), nb = row.querySelector('b'); ic.style.cursor = nb.style.cursor = 'pointer'; ic.onclick = nb.onclick = () => Bag.card(it, [['📦 Взять', () => { $('itemCard').classList.add('hidden'); row.querySelector('button').click(); }]]); // 25.12: характеристики вещи
            row.querySelector('button').onclick = async () => { const x = await clanAct({ op: 'vaultTake', id: it.id }); Town.toast(x.error || x.toast); if (!x.error) Bag.refresh(); reopen(2); };
            box.append(row);
          }
          box.querySelector('#clPut').onclick = async () => {
            const inv = await Bag.refresh();
            const list = (inv && inv.items || []).filter((it) => it.loc !== 'wh' && it.cat !== 'bag' && !Bag.isEquipped(it));
            const pick = document.createElement('div');
            pick.innerHTML = '<p class="sheet-hint">Выберите вещь из сумки — она перейдёт в хранилище клана.</p>';
            if (!list.length) pick.insertAdjacentHTML('beforeend', '<small>В сумке нет подходящих вещей (надетые сначала снимите)</small>');
            for (const it of list) {
              const row = document.createElement('div'); row.className = 'tw-ev';
              row.innerHTML = `<span class="tw-ev-i">${Bag.art(it)}</span><div><b style="color:${it.color}"></b><small>${it.rarName}</small></div><button class="l2-btn">Положить</button>`;
              row.querySelector('b').textContent = it.name;
              row.querySelector('button').onclick = async () => { const x = await clanAct({ op: 'vaultPut', id: it.id }); Town.toast(x.error || x.toast); if (!x.error) Bag.refresh(); reopen(2); };
              pick.append(row);
            }
            Town.open('📥 В хранилище клана', pick);
          };
          return box;
        };
        const ready = r.quests ? r.quests.list.filter((q) => q.prog >= q.goal && q.mine && !q.claimed).length : 0;
        const reqs = () => {
          const box = document.createElement('div');
          box.innerHTML = '<p class="sheet-hint">Заявки на вступление в ваш клан.</p>';
          if (!c.reqs.length) box.insertAdjacentHTML('beforeend', '<div class="tw-soon">Заявок нет</div>');
          for (const q of c.reqs) {
            const row = document.createElement('div'); row.className = 'tw-ev';
            row.innerHTML = `<div><b></b><small>ур. ${q.lvl} · ${new Date(q.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div><button class="l2-btn">Принять</button><button class="l2-btn ghost">✕</button>`;
            row.querySelector('b').textContent = q.name;
            const [ok, no] = row.querySelectorAll('button');
            ok.onclick = async () => { const x = await clanAct({ op: 'reqAccept', uid: q.uid }); Town.toast(x.error || x.toast); reopen(3); };
            no.onclick = async () => { const x = await clanAct({ op: 'reqDecline', uid: q.uid }); Town.toast(x.error || x.toast); reopen(3); };
            box.append(row);
          }
          return box;
        };
        // Мастерская клана: вклады золотом и ресурсами, 5 уровней, бонус ремесла всем участникам
        const workshop = async () => {
          const r = await clanAct({ op: 'ws' }), W = r.ws;
          const box = document.createElement('div');
          if (!W) { box.innerHTML = `<p class="sheet-hint">${r.error || 'Нет связи'}</p>`; return box; }
          const pct = (a, b) => Math.min(100, Math.floor((a / b) * 100));
          box.innerHTML = `<div class="pass-head"><img src="assets/ui/clan_workshop.webp" alt="" style="width:110px;display:block;margin:0 auto 4px"><b>🔨 Мастерская клана · ${W.lv} / ${W.max} уровень</b>
            <small>Бонус всем участникам: +${W.xp * W.lv}% опыта ремесла и −${W.disc * W.lv}% золота на ковку, слияние и вырезание рун, варку и готовку. Каждый уровень: +${W.xp}% и −${W.disc}%.</small></div>
            ${W.need ? `<div class="ic-sec">До ${W.lv + 1} уровня</div>
            <small>💰 Золото: ${W.gold.toLocaleString('ru-RU')} / ${W.need.gold.toLocaleString('ru-RU')}</small><div class="br-hp" style="height:8px;margin:3px 0 8px"><i style="width:${pct(W.gold, W.need.gold)}%"></i></div>
            <small>⛏️ Ресурсы: ${W.pts.toLocaleString('ru-RU')} / ${W.need.pts.toLocaleString('ru-RU')} очков</small><div class="br-hp" style="height:8px;margin:3px 0 8px"><i style="width:${pct(W.pts, W.need.pts)}%"></i></div>
            <div class="cl-btns" style="max-width:none;justify-content:flex-start"><button class="l2-btn ws-g" data-g="10000">💰 10 000</button><button class="l2-btn ws-g" data-g="100000">💰 100 000</button><button class="l2-btn ws-g" data-g="1000000">💰 1 000 000</button></div>
            <p class="sheet-hint">Очки ресурсов: руда — 1 × мир, эссенция — 2 × мир, ядро — 20 × мир.</p><div class="ws-mats"></div>` : '<p class="sheet-hint">Мастерская на высшем уровне.</p>'}
            <div class="ic-sec">Больше всех вложили</div><div class="ws-top"></div>`;
          box.querySelectorAll('.ws-g').forEach((b) => { b.onclick = async () => { const x = await clanAct({ op: 'wsGive', gold: +b.dataset.g }); Town.toast(x.error || x.toast); if (!x.error) reopen(WS_TAB); }; });
          const mm = box.querySelector('.ws-mats');
          if (mm) {
            if (!W.mine.length) mm.innerHTML = '<small>У вас нет руды, эссенции или ядер.</small>';
            for (const x of W.mine) {
              const row = document.createElement('div'); row.className = 'nb-step';
              row.innerHTML = `<div class="nb-txt"><b>${x.icon} ${x.name}</b><small>у вас ${x.n} · ${x.pts} очк. за штуку</small></div><button class="l2-btn nb-go">×10</button><button class="l2-btn nb-go">Всё</button>`;
              const [b1, b2] = row.querySelectorAll('button');
              const give = async (n) => { const q = await clanAct({ op: 'wsGive', mat: x.id, n }); Town.toast(q.error || q.toast); if (!q.error) reopen(WS_TAB); };
              b1.onclick = () => give(10); b2.onclick = () => give(x.n);
              mm.append(row);
            }
          }
          const tp = box.querySelector('.ws-top');
          if (!W.top.length) tp.innerHTML = '<small>Пока никто — станьте первым!</small>';
          W.top.forEach((t, i) => { const row = document.createElement('div'); row.className = 'top-row'; row.innerHTML = `<span>${i + 1}</span><b class="notr"></b><em>${t.v.toLocaleString('ru-RU')}</em>`; row.querySelector('b').textContent = t.name; tp.append(row); });
          box.insertAdjacentHTML('beforeend', '<p class="sheet-hint">Вклад засчитывается так: 1 000 💰 = 1 очко, ресурсы — по очкам.</p>');
          return box;
        };
        const tabList = [['Участники', members], ...(c.system ? [] : [['Задания' + (ready ? ` (${ready})` : ''), quests]]), ...(c.system && !c.vault.length ? [] : [[`Хранилище (${c.vault.length})`, vault]]),
          ...(boss ? [[`Заявки${c.reqs.length ? ` (${c.reqs.length})` : ''}`, reqs]] : []), ['Рейтинг кланов', clanList(c.system ? c.id : false)]];
        const WS_TAB = tabList.length;
        if (!c.system) tabList.push(['🔨 Мастерская', workshop]);
        // Академия героев — клан для обучения: только участники и чат, без заданий и хранилища (оставшиеся там вещи можно забрать)
        Town.open('🛡️ Клан', Town.tabs(tabList, tabIdx));
      };
      socket.on('clanInvite', (d) => {
        const box = $('partyInvite');
        box.querySelector('b').textContent = `🛡️ ${d.from} приглашает вас в клан «${d.name}» [${d.tag}]`;
        box.classList.remove('hidden');
        $('piYes').onclick = async () => { box.classList.add('hidden'); const x = await clanAct({ op: 'accept', id: d.id }); Town.toast(x.error || x.toast); };
        $('piNo').onclick = () => box.classList.add('hidden');
        vibrate('medium');
      });
      // Моя экономика: только свои деньги игрока (общий оборот игры не показываем)
      const openEconomy = async () => {
        const r = await Bag.act('gramMine');
        if (!r || r.error || !r.mine) return Town.toast((r && r.error) || 'Нет связи');
        const m = r.mine, T = m.tot || {}, B = m.bal || {};
        const g = (n) => ((n || 0) / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
        const cell = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
        const box = document.createElement('div');
        box.innerHTML = '<img class="place-ic big" src="assets/ui/ic_economy.webp" alt="" style="display:block;margin:0 auto 6px;width:72px;height:72px">'
          + '<div class="ic-sec">Мой баланс</div>'
          + `<div class="spin-wallet">${cell(g(B.total), 'GRAM всего')}${cell(g(B.free), 'можно вывести')}${cell(g(B.hold), 'на удержании')}${cell(g(B.dep), 'пополнения (для покупок)')}</div>`
          + (B.next ? `<p class="sheet-hint">Ближайшие деньги с продаж станут доступны к выводу ${new Date(B.next).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.</p>` : '')
          + '<div class="ic-sec">За всё время</div>'
          + `<div class="spin-wallet econ-grid">${cell(g((T.dep || 0) + Math.max(0, T.adm || 0)), 'пополнено')}${cell(g(T.sale), `получено с продаж (${T.saleN || 0})`)}${cell(g(T.spent), 'потрачено на покупки')}${cell(g(T.fee), 'комиссии')}${cell(g(T.prize), 'награды GRAM')}${cell(g(m.wd.paid), `выведено (${m.wd.paidN})`)}</div>`
          + (m.wd.waitN ? `<p class="sheet-hint">Ждут выплаты: ${m.wd.waitN} заявк. на ${g(m.wd.wait)} GRAM — выплаты вручную с 20:00 до 24:00 МСК.</p>` : '')
          + (m.ltd && m.ltd.left > 0 ? `<p class="sheet-hint">Тираж «${m.ltd.name}»: осталось ${m.ltd.left} из ${m.ltd.of}.</p>` : '')
          + '<div class="ic-sec">Последние операции</div>';
        if (!(m.log || []).length) box.insertAdjacentHTML('beforeend', '<div class="tw-soon">Операций пока нет</div>');
        for (const e of m.log || []) {
          const row = document.createElement('div'); row.className = 'tw-ev';
          row.innerHTML = '<div><b></b><small></small></div><b></b>';
          row.querySelector('div b').textContent = e.text || '';
          row.querySelector('small').textContent = new Date(e.t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          const v = row.lastElementChild; v.textContent = e.a ? `${e.a > 0 ? '+' : '−'}${g(Math.abs(e.a))}` : ''; v.style.color = e.a > 0 ? '#8fe08a' : '#e8a08a';
          box.append(row);
        }
        Town.open('📊 Моя экономика', box);
      };
      // ---------- Пригласить друга (окно — public/js/invite.js, то же, что в лобби) ----------
      const openInvite = async () => {
        const r = await Bag.act('refInfo');
        if (!r || !r.ref || !r.ref.code) { Town.toast('Приглашения доступны в игре через Telegram'); return; }
        Town.open('👥 Пригласить друга', Invite.panel(r.ref));
      };
      // ---------- Почта: награды игры (вложения — «Забрать»). Письма между игроками отключены 13.12 ----------
      const openMail = async (tab = 'in') => {
        const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        const box = document.createElement('div');
        tab = 'in'; // письма игрокам отключены (13.12): почта — только для наград
        box.innerHTML = `<p class="sheet-hint">Сюда приходят награды. Передать вещь соклановцу — через хранилище клана.</p><div class="mail-body"></div>`;
        box.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { Town.close(); openMail(b.dataset.t); }; });
        const body = box.querySelector('.mail-body');
        if (tab === 'in') {
          const r = await Bag.act('mailList');
          if (r.error) { Town.toast(r.error); return; }
          if (!Bag.inv()) await Bag.refresh();
          const has = (m) => m.items.length || m.mats.length || m.gold || m.gems || m.xp || m.spins || m.itemSpins || (m.heroes || []).length;
          body.innerHTML = r.mail.length ? r.mail.map((m) => `<div class="tw-ev mail ${m.read ? '' : 'new'} ${m.sys ? 'sys' : ''}" data-id="${m.id}"><div>
              <b>${m.sys ? '🎁' : m.read ? '✉️' : '📩'} ${esc(m.title || m.from)}</b><small>${m.title ? esc(m.from) + ' · ' : ''}${new Date(m.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
              ${m.text ? `<p class="mail-text">${String(m.text).split('\n').map((l) => `<span>${esc(l)}</span>`).join('<br>')}</p>` : ''}
              ${has(m) ? `<div class="mail-att">${m.gold ? `<span class="wm-c">💰 ${m.gold.toLocaleString('ru-RU')}</span>` : ''}${m.gems ? `<span class="wm-c">💎 ${m.gems}</span>` : ''}${m.xp ? `<span class="wm-c">✨ ${m.xp.toLocaleString('ru-RU')} опыта</span>` : ''}${m.spins ? `<span class="wm-c">🔮 ${m.spins} призыв.</span>` : ''}${m.itemSpins ? `<span class="wm-c">🎰 ${m.itemSpins} круток вещей</span>` : ''}${(m.heroes || []).map((h) => `<span class="wm-c">🦸 ${esc(h)}</span>`).join('')}${m.mats.map((x) => `<span class="wm-c">${x.icon} ${esc(x.name)} ×${x.n}</span>`).join('')}${m.items.map((it) => Bag.cell(it, 'other')).join('')}</div>` : m.got ? '<small class="ok">✓ Забрано</small>' : ''}
            </div><div class="btn-row">${has(m) && !m.got ? '<button class="l2-btn sm" data-op="mailTake">📦 Забрать</button>' : ''}<button class="l2-btn sm" data-op="mailDel">🗑</button></div></div>`).join('')
            : '<div class="tw-soon">Писем нет</div>';
          for (const m of r.mail) if (!m.read) Bag.act('mailRead', { id: m.id });
          // 2.01: «Забрать всё» — по очереди, до первой ошибки (например, сумка полна)
          const todo = r.mail.filter((m) => has(m) && !m.got);
          if (todo.length > 1) {
            const all = document.createElement('button'); all.className = 'l2-btn wide nb-go'; all.textContent = `📦 Забрать всё (${todo.length})`;
            all.onclick = async () => {
              all.disabled = true; let n = 0, err = '';
              for (const m of todo) { const x = await Bag.act('mailTake', { id: m.id }); if (x.error) { err = x.error; break; } n++; }
              Town.toast(err ? `Забрано писем: ${n}. ${err}` : `Забрано писем: ${n}`);
              Bag.refresh(); Town.close(); openMail('in');
            };
            body.prepend(all);
          }
          body.onclick = async (e) => {
            const it = e.target.closest('.it[data-id]'); if (it) { const m = r.mail.find((x) => x.items.some((i) => i.id === it.dataset.id)); if (m) Bag.card(m.items.find((i) => i.id === it.dataset.id)); return; }
            const b = e.target.closest('button[data-op]'); if (!b) return;
            const x = await Bag.act(b.dataset.op, { id: b.closest('[data-id]').dataset.id });
            if (x.error || x.toast) Town.toast(x.error || x.toast);
            if (!x.error) { if (x.refresh) Bag.refresh(); Town.close(); openMail('in'); }
          };
        } else {
          if (!Bag.inv()) await Bag.refresh();
          const inv = Bag.inv(), sel = new Set();
          const items = inv.items.filter((it) => !it.bound && !Bag.isEquipped(it) && it.loc !== 'wh');
          body.innerHTML = `<div class="tw-banner pass"><b>💠 Передача вещей — платная, в GRAM</b><small>Текст письма — бесплатно. За вещи и материалы — 0,05 GRAM + 15% от их минимальной цены в Торговом доме (с 10 уровня). Золото — плюс 10% сверху. Сумма появится ниже, как только вы выберете вложения; списывается с GRAM-баланса при отправке. Не забранное за 30 дней вернётся вам.</small></div>
            <input class="mail-to wide-in" maxlength="16" placeholder="Ник получателя" autocomplete="off">
            <textarea class="mail-tx wide-in" maxlength="300" rows="3" placeholder="Текст письма"></textarea>
            <div class="ic-sec">Вещи (до 5)</div><div class="grid mail-items">${items.map((it) => Bag.cell(it)).join('') || '<small>Нет вещей, которые можно отправить</small>'}</div>
            <div class="btn-row"><select class="mail-mat"><option value="">Материал — нет</option>${(inv.mats || []).filter((m) => m.n > 0).map((m) => `<option value="${m.mat}">${esc(m.name)} (${m.n})</option>`).join('')}</select><input class="mail-n" type="number" min="1" placeholder="кол-во"></div>
            <div class="btn-row"><input class="mail-gold" type="number" min="0" placeholder="Золото"><button class="l2-btn" data-send>✉️ Отправить</button></div>
            <div class="mail-q">✉️ Отправка бесплатно</div>`;
          const grid = body.querySelector('.mail-items');
          grid.onclick = (e) => { const c = e.target.closest('.it[data-id]'); if (!c) return; const id = c.dataset.id;
            if (sel.has(id)) sel.delete(id); else if (sel.size < 5) sel.add(id); else Town.toast('Не больше 5 вещей');
            c.classList.toggle('sel', sel.has(id)); quote(); };
          const data = () => ({ to: body.querySelector('.mail-to').value.trim(), text: body.querySelector('.mail-tx').value, items: [...sel],
            mat: body.querySelector('.mail-mat').value || null, n: +body.querySelector('.mail-n').value || 0, gold: +body.querySelector('.mail-gold').value || 0 });
          const quote = async () => { const q = await Bag.act('mailQuote', data()); const el = body.querySelector('.mail-q');
            el.classList.toggle('warn', !!(q.nano && q.bal < q.nano));
            el.textContent = q.error ? q.error : `${q.nano ? `💠 К оплате: ${q.gram} GRAM (на балансе ${q.balTxt})` : '✉️ Отправка бесплатно'}${q.goldFee ? ` · 💰 плата золотом +${q.goldFee}` : ''}${q.nano && q.bal < q.nano ? ' — не хватает GRAM, пополните кошелёк' : ''}`; };
          body.querySelectorAll('.mail-mat, .mail-n, .mail-gold').forEach((el) => { el.onchange = quote; });
          body.querySelector('[data-send]').onclick = async () => {
            let x = await Bag.act('mailSend', data());
            if (x.confirm) { if (!confirm(`${x.text}. Отправить?`)) return; x = await Bag.act('mailSend', { ...data(), confirm: true }); }
            Town.toast(x.error || x.toast);
            if (!x.error) { Bag.refresh(); Town.close(); }
          };
        }
        Town.open('✉️ Почта', box);
      };
      window.openMail = openMail; window.openClan = openClan;
      // ---------- Наследие ЗБТ: подарок ветерана по уровню и выбор по вложениям (вернуть звёзды или оставить ×1,5 самоцветами) ----------
      const openZbt = async () => {
        const r = await Bag.act('zbtInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const box = document.createElement('div');
        box.innerHTML = `<p class="sheet-hint">Спасибо, что тестируете игру! Перед релизом мир обнулится, а участники ЗБТ получат подарки.</p>
          ${r.test ? `<div class="tw-banner pass"><b>🎟️ Тестовый кредит: осталось ${r.test.left} ⭐ из ${r.test.got}</b><small>Ваши вложения 1 к 1 — чтобы проверить, как платить кредитом. Пропадёт при обнулении, на релизе вернётся снова ×1,5.</small></div>
          <div class="ic-sec">Как платить кредитом</div>
          <p class="sheet-hint">• <b>Магазин</b>: выберите покупку за ⭐ — в окне оплаты первой будет кнопка «🎟️ Кредит ЗБТ».<br>• <b>Рынок</b>: кредит списывается сам, раньше GRAM.<br>• В Торговом доме кредит не работает — там только GRAM.</p>` : ''}
          <div class="tw-banner pass"><b>🎖️ Ветеран ЗБТ</b><small>Рамка, титул и ${r.vetGems} 💎 за ваш уровень на ЗБТ (${r.lvl}). Больше уровень — больше самоцветов: до 10 — 50, 10 — 100, 20 — 150, 30 — 250, 40 — 350, 50 — 500</small></div>
          ${r.stars || r.gramStars ? `<div class="ic-sec">Ваши вложения на ЗБТ</div>
            <div class="pd-power"><span>⭐ звёзды и TON: <b>${r.stars}</b></span><span>💠 GRAM в игре: <b>≈ ${r.gramStars} ⭐</b></span></div>
            <div class="tw-banner pass"><b>🎟️ Кредит ЗБТ: ${r.gifted ? `осталось ${r.credit} ⭐ из ${r.creditGot}` : `${r.credit} ⭐ после релиза`}</b><small>Все ваши вложения ×1,5. Платите кредитом за любые покупки у игры — в магазине (ордена, ларцы, эликсиры, самоцветы, сумки, склад) и на Рынке. Не работает только в Торговом доме: вещи других игроков — за GRAM. Кончится кредит — оплата как у всех.</small></div>
            ${r.xtr ? `<div class="tw-ev ${r.choice === 'keep' ? 'new' : ''}"><div><b>🎟️ Оставить в игре</b><small>Звёзды войдут в кредит ×1,5</small></div>${r.released ? '' : `<button class="l2-btn sm ${r.choice === 'keep' ? 'on' : ''}" data-c="keep">${r.choice === 'keep' ? '✓ Выбрано' : 'Выбрать'}</button>`}</div>
            <div class="tw-ev ${r.choice === 'refund' ? 'new' : ''}"><div><b>↩️ Вернуть звёзды</b><small>Только до релиза: звёзды вернутся на счёт Telegram и в кредит не войдут. После релиза вернуть уже нельзя</small></div>${r.released ? '' : `<button class="l2-btn sm ${r.choice === 'refund' ? 'on' : ''}" data-c="refund">${r.choice === 'refund' ? '✓ Выбрано' : 'Выбрать'}</button>`}</div>` : ''}
            ${r.released ? '<small>Релиз состоялся — выбор закрыт</small>' : `<small>${r.releaseAt ? `Релиз — ${new Date(r.releaseAt).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} МСК. ` : ''}` + 'Выбор можно менять до релиза; после релиза вернуть звёзды уже нельзя. Донат до релиза тоже войдёт в кредит ×1,5</small>'}` : ''}`;
        box.onclick = async (e) => { const b = e.target.closest('[data-c]'); if (!b) return; const x = await Bag.act('zbtChoice', { choice: b.dataset.c }); if (x.error) Town.toast(x.error); Town.close(); openZbt(); };
        Town.open('🎖️ Наследие ЗБТ', box);
      };
      window.openZbt = openZbt;
      // ---------- Умения: авто по перезарядке, порядок и выбор для автобоя (своя настройка у каждого героя) ----------
      const openSkillCfg = () => {
        const sc = window.gameScene, heroId = sc && sc.me && sc.me.data.hero;
        if (!heroId) return;
        const all = Settings.get('skillCfg') || {}, cfg = all[heroId] || (all[heroId] = {});
        cfg.auto ??= {}; cfg.off ??= {}; cfg.afOn ??= {};
        const save = () => { Settings.set('skillCfg', { ...all, [heroId]: cfg }); markAutoSkills(heroId); };
        const box = document.createElement('div');
        const draw = () => {
          const plan = sc.skillPlan(heroId), unl = (sc.myStats || {}).unlocked ?? 1;
          cfg.order = plan.map((x) => x.s.id);
          box.innerHTML = `<p class="sheet-hint">⚡ Авто — умение срабатывает само по перезарядке, пока герой бьёт цель. ⚔️ Автобой — использовать в автобое (и оффлайн). Порядок сверху вниз — кто первый, когда готовы несколько. Переключатели облика и стихии жмите сами.</p>
            ${plan.map((x, i) => `<div class="tw-ev sk-cfg ${x.idx < unl ? '' : 'locked'}" data-id="${x.s.id}">
              <span class="sk-cfg-ic">${SkillArt.icon(heroId, x.idx, x.s.icon)}</span>
              <div><b>${i + 1}. ${x.s.name}</b><small>${x.idx < unl ? `перезарядка ${Math.round((x.s.cooldown || 0) / 100) / 10} с` : 'ещё закрыто'}${x.toggle ? ' · смена стиля — включите, чтобы герой менял сам; ставьте ниже остальных' : ''}</small></div>
              <div class="btn-row">
                <button class="l2-btn sm" data-op="up" ${i ? '' : 'disabled'}>▲</button><button class="l2-btn sm" data-op="down" ${i < plan.length - 1 ? '' : 'disabled'}>▼</button>
                <button class="l2-btn sm ${x.auto ? 'on' : ''}" data-op="auto">⚡</button><button class="l2-btn sm ${x.af ? 'on' : ''}" data-op="af">⚔️</button>
              </div></div>`).join('')}
            <button class="l2-btn wide" data-op="reset">Сбросить по умолчанию</button>`;
        };
        box.onclick = (e) => {
          const b = e.target.closest('button[data-op]'); if (!b) return;
          const plan0 = (k) => sc.skillPlan(heroId).find((x) => x.s.id === k) || {};
          const op = b.dataset.op, id = b.closest('[data-id]') && b.closest('[data-id]').dataset.id, i = cfg.order.indexOf(id);
          if (op === 'reset') { cfg.order = []; cfg.auto = {}; cfg.off = {}; cfg.afOn = {}; }
          else if (op === 'up' && i > 0) [cfg.order[i - 1], cfg.order[i]] = [cfg.order[i], cfg.order[i - 1]];
          else if (op === 'down' && i < cfg.order.length - 1) [cfg.order[i + 1], cfg.order[i]] = [cfg.order[i], cfg.order[i + 1]];
          else if (op === 'auto') cfg.auto[id] = !cfg.auto[id];
          else if (op === 'af' && plan0(id).toggle) cfg.afOn[id] = !plan0(id).af;
          else if (op === 'af') cfg.off[id] = !cfg.off[id];
          save(); draw();
        };
        draw();
        Town.open('⚡ Умения: авто и порядок', box);
      };
      window.openSkillCfg = openSkillCfg;
      // ---------- Осада замков: владельцы, казна, заявки (глава клана, взнос GRAM), «В бой» в свой ход ----------
      const openCastles = async () => {
        const r = await Bag.act('castleInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        const when = new Date(r.start).toLocaleString('ru-RU', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const mm = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
        const box = document.createElement('div');
        box.innerHTML = `<p class="sheet-hint">Осада — каждую субботу в 20:00 МСК. Кланы-нападающие ходят по очереди, ход ${r.slotMin} мин (первая минута — сбор). Разбейте кристалл замка — замок ваш, и вы защищаете его до конца осады. У каждого ${r.lives} жизни на ход. Казна замка — 5% сделок Торгового дома этого города, делится в субботу между участниками клана-владельца: глава — две доли. Один клан — один замок.</p>
          <div class="tw-banner pass"><b>${r.running ? '⚔️ Осада идёт!' : `🗓 Следующая осада: ${when}`}</b><small>${r.regOpen ? `Заявка — глава клана; взнос — половина средней недельной казны замка (не меньше ${r.fee} GRAM)` : r.running ? 'Заявки на эту осаду закрыты' : 'Заявки закрыты'}</small></div>
          ${r.castles.map((c) => `<div class="wm-town" data-t="${c.id}"><div class="wm-h"><b>🏰 Замок ${esc(c.name)}</b><small>Владелец: ${c.owner ? esc(c.owner) : 'нет (охраняют стражи)'} · казна ${c.pool} GRAM · за прошлую неделю ${c.week}</small></div>
            ${c.cur ? `<div class="wm-chips"><span class="wm-c story">Ход ${c.cur.i}/${c.cur.n}: ${esc(c.cur.atk)} · ${c.cur.prep ? 'сбор' : 'бой'} · ${mm(c.cur.left)}</span>${c.lives !== null ? `<span class="wm-c here">❤️ жизней: ${c.lives}</span>` : ''}</div>` : ''}
            ${c.reg.length ? `<small>Очередь: ${c.reg.map((x, i) => `${i + 1}. ${esc(x)}`).join(' · ')}</small>` : '<small>Заявок нет</small>'}
            <div class="btn-row" style="margin-top:6px">${c.join ? `<button class="l2-btn" data-op="castleJoin">${c.join === 'atk' ? '⚔️ В бой' : '🛡️ На защиту'}</button>` : ''}
              ${r.regOpen && r.myClan && r.myClan.leader && !c.mineOwn ? `<button class="l2-btn" data-op="castleReg" data-fee="${c.fee}">📜 Заявка · ${c.fee} GRAM</button>` : ''}
              ${r.admin && !c.cur ? '<button class="l2-btn" data-op="castleTest">🧪 Тест: зайти одному</button>' : ''}</div>
          </div>`).join('')}`;
        box.onclick = async (e) => {
          const b = e.target.closest('button[data-op]'); if (!b) return;
          const t = b.closest('[data-t]').dataset.t;
          if (b.dataset.op === 'castleReg' && !confirm(`Подать заявку на осаду? Взнос ${b.dataset.fee} GRAM не возвращается.`)) return;
          const x = await Bag.act(b.dataset.op, { t });
          if (x.error || x.toast) Town.toast(x.error || x.toast);
          Town.close(); if (!x.close) openCastles();
        };
        Town.open('🏰 Осада замков', box);
      };
      window.openCastles = openCastles;
      // ---------- Бесконечная башня: рекорды, попытки на сегодня, топ недели ----------
      const openTower = async () => {
        const r = await Bag.act('towerInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const box = document.createElement('div');
        box.innerHTML = `<p class="sheet-hint">Одиночное испытание: этаж за этажом, 90 секунд на этаж, каждый 5-й — полубосс, каждый 10-й — босс. Зелья и автобой не работают, после этажа +30% здоровья. Одна попытка в день, начало — с лучшего этажа месяца минус 5. Награды за рубежи — раз в месяц: 1-го числа рейтинг и рубежи начинаются заново.</p>
          <div class="pd-power"><span class="pw">Месяц <b>${r.moBest}</b></span><span>Место: ${r.rank || '—'}</span><span>Рекорд: ${r.max}</span></div>
          <button class="l2-btn wide" id="twGo" ${r.tries ? '' : 'disabled'}>${r.tries ? `🗼 Войти · с ${r.start} этажа` : 'Попытка на сегодня была — завтра снова'}</button>
          <div class="ic-sec">Рубежи месяца</div>
          ${r.miles.filter((m) => m.f <= Math.max(50, r.moMile + 50)).map((m) => `<div class="top-row"><span>${m.got ? '✔' : m.f}</span><b>${m.f} этаж</b><em><small>${m.text}</small></em></div>`).join('')}
          <div class="ic-sec">Призы месяца</div>
          <small>${r.prize.map((g, i) => `${i + 1} место — ${g} 💎`).join(' · ')}</small>
          <div class="ic-sec">Рейтинг месяца</div>
          <div class="tw-rank">${r.top.length ? r.top.map((x, i) => `<div class="top-row"><span>${i + 1}</span><b></b><em>${x.f} эт.</em></div>`).join('') : '<small>Пока никого</small>'}</div>`;
        box.querySelectorAll('.tw-rank .top-row b').forEach((el, i) => { el.textContent = r.top[i].name; });
        box.querySelector('#twGo').onclick = async () => { const x = await Bag.act('towerEnter'); if (x.error) Town.toast(x.error); else Town.close(); };
        Town.open('🗼 Бесконечная башня', box);
      };
      window.openTower = openTower;
      // ---------- «Кровавый сад»: недельный ивент убийств в опасных данжах ----------
      const openBlood = async () => {
        const r = await Bag.act('bloodInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const left = Math.max(0, r.endsAt - Date.now()), d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5);
        const prize = (i) => `${r.gram[i]} GRAM + ${r.gems[i]} 💎`;
        const box = document.createElement('div');
        box.innerHTML = `${r.on ? '' : '<div class="tw-banner pass"><b>Ивент сейчас не проводится</b></div>'}
          <p class="sheet-hint">Убивайте игроков в опасных данжах. Очки: 🔴 красный (ПК) — ${r.pts.red}, 🩷 розовый — ${r.pts.pink}, ⚪ мирный — ${r.pts.white}. Неделя закончится через ${d} д ${h} ч.</p>
          <div class="tw-banner pass"><b>Норма дня: ${r.day} / ${r.goal} очков ${r.got ? '✔' : ''}</b>
            <div class="tw-prog"><i style="width:${Math.min(100, Math.round((100 * r.day) / r.goal))}%"></i><em>${r.day} / ${r.goal}</em></div>
            <small>${r.got ? 'Награда дня получена' : `Награда дня: ${r.dayReward.gems} 💎 и волшебная пыль ×${r.dayReward.dust}`}</small></div>
          <div class="pd-power"><span class="pw">Неделя <b>${r.week}</b></span><span>Место: ${r.rank || '—'}</span></div>
          <div class="ic-sec">Призы недели</div>
          <div class="top-row"><span>1</span><b>🥇</b><em>${prize(0)}</em></div><div class="top-row"><span>2</span><b>🥈</b><em>${prize(1)}</em></div>
          <div class="top-row"><span>3</span><b>🥉</b><em>${prize(2)}</em></div><div class="top-row"><span>4–10</span><b></b><em>${prize(3)}</em></div>
          <small>Приз — от ${r.minWeek} очков за неделю, аккаунтам старше суток${r.eligible ? '' : ' (ваш пока младше — очки копятся, приз будет со следующей проверки)'}. GRAM приходят после проверки администрацией, к выводу — через 3 дня.</small>
          <div class="ic-sec">Топ недели</div>
          ${r.top.length ? r.top.map((x, i) => `<div class="top-row"><span>${i + 1}</span><b></b><em>${x.pts}</em></div>`).join('') : '<small>Пока никого</small>'}
          <div class="ic-sec">Что не засчитывается</div>
          <small>Жертва ниже ${r.rules.minVictimLv} уровня или слабее вас больше чем на ${r.rules.lvGap} уровней · одна и та же жертва больше ${r.rules.perVictimDay} раз в день · своя группа и клан · аккаунт жертвы младше ${r.rules.ageDays} дней.</small>`;
        const names = box.querySelectorAll('.top-row b'); const off = 4; // первые 4 строки — призы
        r.top.forEach((x, i) => { if (names[off + i]) names[off + i].textContent = x.name; });
        Town.open('🩸 Кровавый сад', box);
      };
      window.openBlood = openBlood;
      // ---------- «Искры недели»: фонд GRAM делится между всеми, кто играл (server/sparks.js) ----------
      const openSparks = async () => {
        const r = await Bag.act('sparksInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const c = r.cfg, left = Math.max(0, r.endsAt - Date.now()), dd = Math.floor(left / 864e5), hh = Math.floor((left % 864e5) / 36e5);
        const bar = (v, max) => `<div class="tw-prog"><i style="width:${Math.min(100, Math.round((100 * v) / max))}%"></i><em>${v} / ${max}</em></div>`;
        const box = document.createElement('div');
        box.innerHTML = `${r.on ? '' : '<div class="tw-banner pass"><b>Сейчас фонд не объявлен</b></div>'}
          <div class="tw-banner pass"><b>Фонд недели: ${r.pool} GRAM</b><small>Делится между всеми, кто играл, по числу искр. Выплата — в понедельник 00:00 МСК, через ${dd} д ${hh} ч</small></div>
          ${r.why ? `<p class="sheet-hint"><b>${r.why}</b></p>` : ''}
          <div class="ic-sec">Сегодня</div>
          <small>⚔️ Ручной бой — больше всего GRAM</small>${bar(r.day.b, c.dayBase)}
          <small>☠️ Бонус опасного данжа</small>${bar(r.day.x, c.dayBonus)}
          <small>🤖 Автобой — до ${String(c.autoGramDay).replace('.', ',')} GRAM в день</small>${bar(r.day.a || 0, c.dayAuto)}
          <div class="ic-sec">Неделя</div>
          <div class="pd-power"><span class="pw">Искр: <b>${r.week.b + r.week.x + (r.week.a || 0)}</b></span><span>⚔️ ${r.week.b} / ${c.weekBase}</span><span>☠️ ${r.week.x} / ${c.weekBonus}</span><span>🤖 ${r.week.a || 0} / ${c.weekAuto}</span></div>
          <p class="sheet-hint">${r.est ? `💰 Ваша доля сейчас ≈ <b>${String(r.est).replace('.', ',')} GRAM</b>${c.maxOne ? ` (до ${String(c.maxOne).replace('.', ',')} GRAM в неделю)` : ''} · получают: ${r.players}` : `Нужно не меньше ${c.minWeek} искр за неделю`}${r.hour > 0 && !r.why ? `<br>⚔️ Ещё час ручного боя ≈ <b>+${String(r.hour).replace('.', ',')} GRAM</b>` : ''}</p>
          <div class="ic-sec">Как получить искры</div>
          <small>• ⚔️ Сражайтесь в любом данже сами: каждая минута боя — 1 искра, до ${c.dayBase} в день и ${c.weekBase} в неделю.<br>
          • 🤖 Автобой в данже тоже даёт искры, но меньше: ${String(c.autoMin).replace('.', ',')} за минуту, до ${c.dayAuto} в день. Доля за них — не больше ${String(c.autoGramDay).replace('.', ',')} GRAM в день.<br>
          • Монстры слабее вас больше чем на ${c.lowGap} уровней искр не дают. В группе искры получает тот, кто сам бьёт монстров.<br>
          • ☠️ В опасном данже — бонус сверху (до ${c.dayBonus} в день и ${c.weekBonus} в неделю): +${c.pkMin} за минуту боя, +${c.pvp} за победу над игроком, +${c.boss} за босса, +${c.mini} за полубосса.<br>
          • 🔮 В тот же бонус: +15 за Стража печатей, +5 за мирового босса.<br>
          • Победа над игроком не засчитывается, если он ниже ${c.minLv} уровня, слабее вас больше чем на ${c.victimGap} уровней, из вашей группы или клана, а также больше ${c.perVictimDay} раз в день за одного и того же.</small>
          <div class="ic-sec">Выплата</div>
          <small>• Фонд делится пропорционально искрам: больше искр — больше доля. Одному — не больше ${Math.round(c.shareCap * 100)}% фонда${c.maxOne ? ` и не больше ${c.maxOne} GRAM` : ''}.${c.minPay ? ` Доля меньше ${c.minPay} GRAM не выплачивается.` : ''}<br>
          • Участвуют герои с ${c.minLv} уровня и аккаунты старше ${c.ageDays} дней, минимум ${c.minWeek} искр за неделю.<br>
          • Один кошелёк — один аккаунт: вывести GRAM на кошелёк, привязанный к другому аккаунту, нельзя.${r.add ? `<br>• Фонд растёт вместе с игрой: в нём ${r.add} GRAM из доходов игры прошлой недели.` : ''}<br>
          • GRAM приходят на GRAM-кошелёк (меню → 💎 GRAM): тратить в игре — сразу, вывести — через 3 дня.</small>`;
        // 2.01: топ Башни недели — 10% фонда пятёрке лучших (от 20 этажа)
        if (r.on && c.tower) {
          const T = c.tower, sec = document.createElement('div');
          sec.innerHTML = `<div class="ic-sec">🗼 Башня недели — ${Math.round(T.pct * 100)}% фонда</div>
            <small>Пятёрке лучших по этажу за неделю (от ${T.minF} этажа): ${T.share.map((x) => Math.round(x * 100) + '%').join(' / ')} от этой доли. При равенстве — кто раньше.</small>
            ${(r.tower || []).length ? r.tower.map((x) => `<div class="tw-ev"><div><b>${x.place}. ${x.me ? '⭐ ' : ''}${String(x.name).replace(/[&<>"]/g, '')}</b><small>${x.f} этаж · ≈ ${String(x.gram).replace('.', ',')} GRAM</small></div></div>`).join('') : '<small>Пока никто не поднялся до нужного этажа</small>'}`;
          box.append(sec);
        }
        Town.open('✨ Искры недели', box);
      };
      window.openSparks = openSparks;
      // ---------- Новый год: окно Санты (server/newyear.js) ----------
      const openSanta = async (tab) => {
        const r = await Bag.act('nyInfo');
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const bar = (v, max) => `<div class="tw-prog"><i style="width:${Math.min(100, Math.round((100 * v) / max))}%"></i><em>${v} / ${max}</em></div>`;
        const btn = (a, label, on = true, extra = '') => `<button class="l2-btn" data-ny="${a}" ${extra} ${on ? '' : 'disabled'}>${label}</button>`;
        const c = r.chain, cur = c.cur;
        const box = document.createElement('div');
        const ic = (k) => `<img class="ny-ic" src="assets/ui/ic_${k}.webp" alt="">`; // нарисованные снежинки (НГ-7, НГ-12)
        const tabs = `<img class="ny-hero" src="assets/ui/ny_banner.webp" alt="" onerror="this.remove()"><div class="ny-tabs">${[['', 'snowflake', r.fl, 'Санта'], ['blood', 'bloodFlake', r.bf, 'Крампус']].map(([k, i, n, t]) => `<button class="l2-btn${(tab || '') === k ? ' on' : ''}" data-tab="${k}"><b>${t}</b> ${ic(i)}${n}</button>`).join('')}</div>`;
        const bItem = (x) => `<div class="tw-ev${x.ex ? ' ny-ex' : ''}"><div><b>${x.icon} ${x.name}</b><small>${x.price} 🩸${x.left !== null && !x.owned ? ` · осталось ${x.left} (${x.per})` : ''}</small></div>${x.owned && x.ex ? '<small>✔ Есть</small>' : btn('bbuy', 'Купить', r.shop && r.bf >= x.price && x.left !== 0, `data-id="${x.id}"`)}</div>`;
        if (tab === 'blood') {
          box.innerHTML = `${tabs}<div class="tw-banner pass ny-ban">${ic('bloodFlake')}<b>Кровавые снежинки: ${r.bf}</b><small>С боёв сегодня ${r.dBf} / ${r.bCap} · только за PvP</small></div>
          ${r.on ? `<div class="ic-sec">Кровавые задания дня · ${r.bqReward} 🩸 за каждое</div>
          ${r.bquests.map((q) => `<div class="tw-ev"><div><b>${q.icon} ${q.name}</b><small>${q.desc}</small>${bar(q.prog, q.goal)}</div>${q.got ? '<small>✔</small>' : btn('bquest', 'Забрать', q.prog >= q.goal, `data-id="${q.id}"`)}</div>`).join('')}` : ''}
          <div class="ic-sec">😈 Лавка Крампуса · 🎄 только в этот Новый год</div>
          ${r.bshop.filter((x) => x.ex).map(bItem).join('')}
          <div class="ic-sec">Припасы</div>
          ${r.bshop.filter((x) => !x.ex).map(bItem).join('')}
          ${r.on ? `<div class="ic-sec">Как получить кровавые снежинки</div><small>• Убийство героя в опасном данже: красного — 6, розового — 4, мирного — 2. Жертва — от 10 ур. и не слабее вас больше чем на 5 уровней, не своя группа или клан; одного героя — не больше 2 раз в день.<br>
          • Победа на арене — 1 (те же условия, одного соперника — не больше 2 раз в день).<br>
          • Полубосс опасного данжа — 2, босс — 4.<br>
          • С боёв — до ${r.bCap} в день. Задания — сверх лимита.</small>` : ''}`;
        } else box.innerHTML = `${tabs}<div class="tw-banner pass ny-ban">${ic('snowflake')}<b>Снежинки: ${r.fl}</b><small>С монстров сегодня ${r.dFl} / ${r.cap} · ${r.on ? `праздник до ${new Date(r.end).toLocaleDateString('ru-RU')}` : `лавка открыта до ${new Date(r.shopUntil).toLocaleDateString('ru-RU')}`}</small></div>
          ${r.on ? `<div class="tw-ev"><div><b>🎅 Подарок дня</b><small>10 ❄️ и 300 💰 — раз в сутки</small></div>${btn('gift', r.giftDay ? 'Забрать' : 'Завтра', r.giftDay)}</div>` : ''}
          <div class="tw-ev ny-gift"><img class="ny-ev-ic" src="assets/items/mat_nyGift.webp" alt=""><div><b>Подарки: ${r.gifts}</b><small>Падают с монстров в данжах (до 10 в день). Внутри — золото, зелья, пыль, эликсиры или снежинки</small></div>${btn('open', 'Открыть', r.gifts > 0, `data-n="${Math.min(10, r.gifts)}"`)}</div>
          ${r.on ? `<div class="ic-sec">Задания дня · ${r.qReward.fl} ❄️ и ${r.qReward.gold} 💰 за каждое${r.bonus ? ' · сундук за все получен' : ' · за все три — сундук'}</div>
          ${r.quests.map((q) => `<div class="tw-ev"><div><b>${q.icon} ${q.name}</b><small>${q.desc}</small>${bar(q.prog, q.goal)}</div>${q.got ? '<small>✔</small>' : btn('quest', 'Забрать', q.prog >= q.goal, `data-id="${q.id}"`)}</div>`).join('')}
          <div class="ic-sec">✉️ Письмо Санте · шаг ${Math.min(c.step + 1, c.total)} из ${c.total}</div>
          ${cur ? `<div class="tw-ev"><div><b>${cur.icon} ${cur.name}</b><small>${cur.desc}${cur.wait ? ' · следующий шаг откроется завтра' : ''}</small>${cur.wait ? '' : bar(cur.prog, cur.goal)}</div>${btn('chain', 'Сдать', !cur.wait && cur.prog >= cur.goal)}</div>
          <small>За шаг — ${c.reward.fl} ❄️ и ${c.reward.gold} 💰. В конце: рамка «Новогодняя», 500 ❄️ и эпическая вещь вашего мира.</small>` : '<small>✔ Письмо доставлено — спасибо, герой!</small>'}
          <small>${c.steps.map((x, i) => `${i < c.step ? '✔' : x.icon} ${x.name}`).join(' · ')}</small>` : ''}
          ${r.donate ? `<div class="ic-sec">🎁 Подарки под ёлку — снежинки в счёт клана</div><div class="tw-ev"><div><small>Первые три клана получают призы (меню → Ивенты → «Подарки под ёлку»)</small></div>${btn('donate', '10 ❄️', r.fl >= 10, 'data-n="10"')}${btn('donate', '50 ❄️', r.fl >= 50, 'data-n="50"')}${btn('donate', 'Все', r.fl >= 10, `data-n="${r.fl}"`)}</div>` : ''}
          <div class="ic-sec">🛒 Лавка Санты</div>
          ${r.shopList.map((x) => `<div class="tw-ev${x.ex ? ' ny-ex' : ''}"><div><b>${x.icon} ${x.name}</b><small>${x.price} ❄️${x.left !== null && !x.owned ? ` · осталось ${x.left} (${x.per})` : ''}</small></div>${x.owned ? '<small>✔ Есть</small>' : btn('buy', 'Купить', r.shop && r.fl >= x.price && x.left !== 0, `data-id="${x.id}"`)}</div>`).join('')}
          ${r.on ? `<div class="ic-sec">Как получить снежинки</div><small>• Монстры в данжах: обычные — изредка, усиленные и редкие — чаще, полубоссы и боссы — всегда. До ${r.cap} в день.<br>
          • Праздничные монстры (снеговики, пряничные големы, ёлки-мимики, олени, гоблины-воришки) — всегда. Гоблин-воришка убегает: ловите!<br>
          • 😈 Крампус приходит в логово мирового босса в 13:00 и 19:00 МСК. Награда — по вкладу, без лимита.<br>
          • 🎅 Раз в день в случайном данже сбегает Воришка Санты — кто поймает, получит сундук и 30 ❄️.<br>
          • Задания дня и шаги письма — без лимита.</small>` : ''}`;
        box.querySelectorAll('[data-ny]').forEach((b) => {
          b.onclick = async () => {
            const res = await Bag.act('ny', { a: b.dataset.ny, id: b.dataset.id, n: b.dataset.n });
            Town.toast((res && (res.toast || res.error)) || 'Нет связи');
            if (res && res.stk) { window.__stk = res.stk; if (window.renderStickers) window.renderStickers(); }
            if (res && !res.error) openSanta(tab);
          };
        });
        box.querySelectorAll('.ny-tabs [data-tab]').forEach((b) => { b.onclick = () => openSanta(b.dataset.tab || undefined); });
        Town.open('🎅 Санта', box);
      };
      window.openSanta = openSanta;
      // ---------- Ивенты: плашка с названиями идущих и будущих ивентов, окно каждого ----------
      const evLeft = (t) => { const ms = Math.max(0, t - Date.now()), d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4); return d ? `${d} д ${h} ч` : h ? `${h} ч ${m} мин` : `${m} мин`; };
      let evCache = [];
      const evRefresh = async () => {
        const r = await Bag.act('evList'); evCache = (r && r.list) || [];
        $('evChip').classList.toggle('hidden', !evCache.length); $('evChipN').textContent = evCache.filter((e) => e.live).length || '';
        return evCache;
      };
      const openEvent = async (id) => {
        if (id === 'blood') return openBlood();
        if (id === 'sparks') return openSparks();
        if (id === 'newyear') return openSanta();
        const r = await Bag.act('evInfo', { id });
        if (!r || r.error) { Town.toast((r && r.error) || 'Нет связи'); return; }
        const box = document.createElement('div');
        const when = r.live ? `Закончится через ${evLeft(r.end)}` : `Начнётся через ${evLeft(r.start)}`;
        const nyEv = ['krampus', 'nygifts', 'snowball', 'nynight', 'nyblood'].includes(id); // праздничные ивенты — с баннером Нового года
        let html = `${nyEv ? '<img class="ny-hero" src="assets/ui/ny_banner.webp" alt="" onerror="this.remove()">' : ''}<p class="sheet-hint">${r.short}. ${when}.</p>${r.rules ? `<p class="sheet-hint">${r.rules}</p>` : ''}${r.age ? `<p class="sheet-hint">${r.age}${r.ageMy ? ` <b>${r.ageMy}</b>` : ''}</p>` : ''}`;
        if (r.kind === 'score' || r.kind === 'max') {
          html += `<div class="pd-power"><span class="pw">Вы: <b>${r.my.toLocaleString('ru-RU')}</b> ${r.unit}</span><span>Место: ${r.rank || '—'}</span></div>
            <div class="ic-sec">Призы</div>${r.prizeRows ? r.prizeRows.map((x) => `<div class="top-row"><span>${x.p}</span><b></b><em>${x.t}</em></div>`).join('') : r.prizes.slice(0, 4).map((x, i) => `<div class="top-row"><span>${i < 3 ? i + 1 : '4–10'}</span><b></b><em>${x}</em></div>`).join('')}
            <small>Приз — от ${r.min} ${r.unit}, аккаунтам старше суток.</small>
            <div class="ic-sec">Топ</div>${r.top.length ? r.top.map((x, i) => `<div class="top-row${x.me ? ' me' : ''}"><span>${i + 1}</span><b class="nm"></b><em>${x.score.toLocaleString('ru-RU')}</em></div>`).join('') : '<small>Пока никого</small>'}
            ${r.rank > r.top.length ? `<small>Ваше место: ${r.rank} · до призового места не хватает: ${(r.top[r.top.length - 1].score - r.my + 1).toLocaleString("ru-RU")}</small>` : ''}`;
        } else if (r.kind === 'milestone') {
          html += `<div class="pd-power"><span class="pw">Призывов: <b>${r.my}</b></span></div>${r.steps.map((x) => `<div class="tw-ev"><div><b>${x.done ? '✔' : '🎁'} ${x.need} призывов</b><small>${x.txt}</small></div></div>`).join('')}`;
        } else if (r.kind === 'clan') {
          html += `<div class="pd-power"><span class="pw">Ваш вклад: <b>${r.my}</b></span></div><div class="ic-sec">Кланы</div>${r.top.length ? r.top.map((x, i) => `<div class="top-row" data-cid="${x.cid || ''}" style="cursor:pointer"><span>${i + 1}</span><b class="nm"></b><em>${x.score} ›</em></div>`).join('') + '<small>Нажмите на клан — увидите участников и их вклад</small>' : '<small>Пока никого</small>'}`;
        } else if (r.kind === 'advent') {
          html += `<div class="pd-power"><span class="pw">Получено: <b>${r.claimed}</b> из ${r.gifts.length}</span><span>День ${r.day}</span></div>
            <div class="adv-grid">${r.gifts.map((g, i) => `<div class="adv-day ${i < r.claimed ? 'got' : i === r.claimed ? 'now' : ''}"><b>${i + 1}</b>${g}</div>`).join('')}</div>
            ${r.claimed < r.day ? `<button class="l2-btn wide" id="advGo">${r.today ? `🎁 Забрать пропущенный день · ${r.buy} 💎` : '🎁 Забрать подарок дня'}</button>` : '<small>Сегодняшний подарок получен — завтра новый</small>'}`;
        }
        box.innerHTML = html;
        const nm = box.querySelectorAll('.top-row b.nm'); (r.top || []).forEach((x, i) => { if (nm[i]) nm[i].textContent = x.name; });
        box.querySelectorAll('.top-row[data-cid]').forEach((row) => { if (row.dataset.cid) row.onclick = () => window.peekClan(row.dataset.cid); });
        const ag = box.querySelector('#advGo'); if (ag) ag.onclick = async () => { const x = await Bag.act('evAdvent'); Town.toast(x.error || x.toast); if (!x.error) { Town.close(); openEvent('advent'); } };
        Town.open(`${r.icon} ${r.name}`, box);
      };
      const openEvents = async () => {
        const list = await evRefresh();
        const box = document.createElement('div');
        box.innerHTML = list.length ? list.map((e) => `<div class="tw-ev ev-row" data-id="${e.id}"><div><b>${e.icon} ${e.name}</b><small class="ev-when">${e.live ? `идёт · ещё ${evLeft(e.end)}` : `начнётся через ${evLeft(e.start)}`}</small></div><button class="l2-btn">›</button></div>`).join('')
          : '<p class="sheet-hint">Сейчас ивентов нет — о новых сообщим в чате и через бота.</p>';
        box.onclick = (e) => { const row = e.target.closest('[data-id]'); if (row) { Town.close(); openEvent(row.dataset.id); } };
        Town.open('🎉 Ивенты', box);
      };
      window.openEvents = openEvents;
      $('evChip').onclick = () => openEvents();
      // Быстрые кнопки под ивентами: лотерея (если включена), карта мира, башня, сезонные ордена
      $('qLot').classList.toggle('hidden', !(window.GameLinks || {}).lottery);
      $('qLot').onclick = () => Town.openPlace('lottery');
      $('qMap').onclick = () => openWorldMap();
      $('qSpark').onclick = () => openSparks();
      $('qSpark').classList.toggle('hidden', !(window.GameLinks || {}).sparks);
      $('qTower').onclick = () => openTower();
      $('qPass').onclick = () => Town.openPlace('pass');
      // Розыгрыш лотереи вживую: мигающая кнопка на 3 минуты — нажал, смотришь барабан (бой не прерываем)
      let lotLiveTm = 0;
      socket.on('lotLive', (h) => {
        const b = $('lotLiveBtn'); b.classList.remove('hidden');
        b.onclick = () => { b.classList.add('hidden'); Town.lotLive(h); };
        clearTimeout(lotLiveTm); lotLiveTm = setTimeout(() => b.classList.add('hidden'), 180e3);
        if (window.Sfx) Sfx.play('reward');
      });
      evRefresh(); setInterval(() => { if (!document.hidden) evRefresh(); }, 60000);
      socket.on('chat', (m) => { if (m && m.ev === 'event') setTimeout(evRefresh, 500); }); // начался или закончился ивент — плашка сразу
      // ---------- Карта мира: города и места с метками сюжета (📖), поручителей (❗ ❓ …), друзей и «вы здесь» ----------
      const openWorldMap = async () => {
        const r = await Bag.act('worldMap');
        if (!r || r.error) { Town.toast((r && r.error) || 'Карта недоступна'); return; }
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        const NM = { new: ['❗', 'Новое задание'], ready: ['❓', 'Сдать задание'], prog: ['…', 'В работе'] };
        const KIND = { dungeon: '🌀', pk: '☠️', wb: '👹' };
        const ic = (src, emo, cls) => `<span class="${cls}"><img src="assets/ui/${src}.webp" alt="" onerror="this.replaceWith(document.createTextNode('${emo}'))"></span>`;
        const tName = Object.fromEntries(r.towns.map((t) => [t.id, t.name]));
        const routes = []; // все цели, на которые можно нажать
        const go = (k) => `data-go="${routes.push(k) - 1}"`;
        // Задания: сюжет и поручители открытых городов
        const tasks = [];
        if (r.story && r.story.route) tasks.push(`<div class="wm-task" ${go({ ...r.story.route, kill: true, label: r.story.name })}><b>${r.story.icon} ${esc(r.story.name)}</b><small>Сюжет · ${r.story.prog} · ${esc(tName[r.story.route.town] || '')}</small><em>🧭</em></div>`);
        for (const t of r.towns) if (t.open) for (const n of t.npc) if (n.route) tasks.push(`<div class="wm-task" ${go({ ...n.route, label: n.route.npc ? n.name : '' })}><b>${NM[n.mark][0]} ${esc(n.name)}${n.quest ? ': ' + esc(n.quest) : ''}</b><small>${NM[n.mark][1]}${n.prog ? ' · ' + n.prog : ''} · ${esc(t.name)}</small><em>🧭</em></div>`);
        const chips = (x) => [
          x.here ? '<span class="wm-c here">📍 вы здесь</span>' : '',
          x.story ? '<span class="wm-c story">📖 сюжет</span>' : '',
          ...(x.npc || []).filter((n) => !n.route).map((n) => `<span class="wm-c npc">📜 ${esc(n.name)}${n.prog ? ' · ' + n.prog : ''}</span>`),
          (x.friends || []).length ? `<span class="wm-c fr">🤝 ${x.friends.map(esc).join(', ')}</span>` : '',
        ].join('');
        const box = document.createElement('div');
        box.className = 'wm-map';
        box.innerHTML = `${window.Route ? `<button class="l2-btn wide" id="wmStop">✖ Сбросить путь: ${esc(window.Route.label || tName[window.Route.town] || '')}</button>` : ''}
          ${tasks.length ? `<div class="ic-sec">🧭 Задания — нажмите, стрелка покажет дорогу</div>${tasks.join('')}` : ''}
          <div class="ic-sec">🌍 Миры</div>
          <div class="wm-road">${r.towns.map((t, ti) => `<div class="wm-town wm-${t.theme} ${t.open ? '' : 'locked'} ${t.here ? 'cur' : ''}">
            <div class="wm-h" ${t.open ? go({ town: t.id, obj: null, zone: t.id, label: t.name }) : ''}>${ic('wm_' + t.id, t.open ? '🏰' : '🔒', 'wm-emb')}
              <div><b>${['I', 'II', 'III', 'IV', 'V'][ti] || ''} · ${esc(t.name)}</b><small>${esc(t.sub)} · ур. ${t.level}${t.open ? '' : ` · откроется с ${t.minLevel} ур.`}</small><div class="wm-chips">${chips({ ...t, here: t.inTown })}</div></div></div>
            <div class="wm-grid">${t.places.map((pl) => `<div class="wm-pl ${pl.open ? '' : 'locked'} ${pl.here || pl.story || pl.npc.length ? 'hot' : ''}" ${pl.open && pl.route ? go({ ...pl.route, kill: true, label: pl.name }) : ''}>
              ${ic('wm_' + pl.kind, pl.open ? KIND[pl.kind] : '🔒', 'wm-pic')}<div><b>${esc(pl.name)}</b><small>${pl.lv ? `ур. ${pl.lv}` : ''}${pl.kind === 'pk' ? ' · PvP' : ''}</small>
              <div class="wm-chips">${chips(pl)}</div></div></div>`).join('')}</div>
          </div>`).join('')}</div>
          <p class="sheet-hint">Нажмите на задание, город или данж — золотая стрелка у героя поведёт туда: через телепорт в центре города и порталы. 📖 сюжет · ❗ новое задание · ❓ сдать · … в работе · 🤝 друзья.</p>`;
        box.onclick = (e) => {
          if (e.target.id === 'wmStop') { window.Route = null; Town.toast('Путь сброшен'); openWorldMap(); return; }
          const el = e.target.closest('[data-go]'); if (!el) return;
          const R = routes[+el.dataset.go];
          if (R.zone === r.here && !R.kill && !R.npc) { Town.toast('📍 Вы уже здесь'); return; }
          window.Route = { ...R, townName: tName[R.town] || '' };
          Town.close(); Town.toast('🧭 Следуйте за золотой стрелкой');
        };
        Town.open('🌍 Карта мира', box);
      };
      window.openWorldMap = openWorldMap;
      // ---------- Друзья: заявки, кто онлайн и где, телепорт к другу (если он не флагнут и не в бою) ----------
      const friendAct = (d) => new Promise((res) => socket.emit('friend', d, (r) => res(r || {})));
      const openFriends = async () => {
        const r = await friendAct({ op: 'list' });
        if (r.error) { Town.toast(r.error); return; }
        const box = document.createElement('div');
        const ago = (t) => { if (!t) return 'давно'; const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.round(m / 60)} ч назад` : `${Math.round(m / 1440)} дн назад`; };
        box.innerHTML = `<p class="sheet-hint">Кто в игре и где. Телепорт к другу — если оба не флагнуты и не в бою.</p>
          <form class="fr-add btn-row"><input maxlength="16" placeholder="Ник игрока" autocomplete="off"><button class="l2-btn">➕ Добавить</button></form>
          ${r.reqs.length ? `<div class="ic-sec">Заявки</div>${r.reqs.map((q) => `<div class="tw-ev" data-u="${q.uid}"><div><b></b><small>хочет дружить</small></div><div class="btn-row"><button class="l2-btn" data-op="accept">✓</button><button class="l2-btn" data-op="decline">✕</button></div></div>`).join('')}` : ''}
          <div class="ic-sec">Друзья ${r.friends.length}/${r.max}</div>
          ${r.friends.length ? r.friends.map((f) => `<div class="tw-ev" data-u="${f.uid}"><div><b>${f.online ? '🟢 ' : '⚪ '}<span class="fr-n"></span></b><small>ур. ${f.lvl} · ${f.online ? '' : 'был(а) ' + ago(f.seen)}<span class="fr-w"></span></small></div>
            <div class="btn-row">${f.online ? `<button class="l2-btn" data-op="tp" ${f.tp ? '' : 'disabled'}>🌀</button><button class="l2-btn" data-op="pm">✉️</button>` : ''}<button class="l2-btn" data-op="remove">🗑</button></div></div>`).join('') : '<div class="tw-soon">Пока никого. Добавьте по нику или в профиле игрока (тап по герою)</div>'}`;
        // имена и места — текстом (без HTML из ников)
        for (const q of r.reqs) box.querySelector(`[data-u="${q.uid}"] b`).textContent = q.name;
        for (const f of r.friends) {
          const row = box.querySelector(`[data-u="${f.uid}"]`);
          row.querySelector('.fr-n').textContent = f.name;
          row.querySelector('.fr-w').textContent = f.online ? (f.where || '') + (f.why ? ` · ${f.why}` : '') : '';
        }
        box.querySelector('.fr-add').onsubmit = async (e) => {
          e.preventDefault();
          const v = e.target.querySelector('input').value.trim(); if (!v) return;
          const x = await friendAct({ op: 'add', name: v }); Town.toast(x.error || x.toast); if (!x.error) openFriends();
        };
        box.onclick = async (e) => {
          const b = e.target.closest('button[data-op]'); if (!b) return;
          const uid = b.closest('[data-u]').dataset.u, op = b.dataset.op;
          if (op === 'pm') { const f = r.friends.find((x) => x.uid === uid); Town.close(); window.openPm(f.sid, f.name); return; }
          if (op === 'remove' && !confirm('Удалить из друзей?')) return;
          const x = await friendAct({ op, uid });
          if (x.error || x.toast) Town.toast(x.error || x.toast);
          if (x.close) Town.close(); else if (!x.error || op !== 'tp') openFriends();
        };
        Town.open('🤝 Друзья', box);
      };
      window.openFriends = openFriends;
      const openParty = () => {
        const box = document.createElement('div');
        const me = socket.id;
        box.innerHTML = `<p class="sheet-hint">Группа до 5 игроков: общий опыт (70% каждому рядом), добыча с боссов — каждому, данж выживания — вместе.</p>
          ${party ? `<div class="ic-sec">Ваша группа</div>${party.members.map((m) => `<div class="tw-ev"><div><b>${m.id === party.leader ? '<img class="ui-ic" src="assets/ui/ic_crown.webp" alt="👑">' : ''}${m.name}</b><small>${m.hero} · ур. ${m.lvl} · ${m.zone}</small></div></div>`).join('')}
            <button class="l2-btn wide" id="pLeave">Покинуть группу</button>` : ''}
          <div class="ic-sec">Игроки рядом</div>`;
        const near = window.gameScene ? [...window.gameScene.players.values()].map((e) => e.data).filter((d) => d && d.id !== me) : [];
        if (!near.length) box.insertAdjacentHTML('beforeend', '<div class="tw-soon">В этой зоне больше никого нет</div>');
        for (const d of near) {
          const inParty = party && party.members.some((m) => m.id === d.id);
          const row = document.createElement('div');
          row.className = 'tw-ev';
          row.innerHTML = `<div class="tw-link"><b>${d.name}</b><small>${w.heroes[d.hero].name} · ур. ${d.lvl} · профиль ›</small></div><button class="l2-btn" ${inParty ? 'disabled' : ''}>${inParty ? 'В группе' : 'Пригласить'}</button>`;
          row.querySelector('button').onclick = () => { socket.emit('party', { op: 'invite', target: d.id }); Town.close(); };
          row.querySelector('.tw-link').onclick = () => openPlayer(d.id);
          box.append(row);
        }
        const lv = box.querySelector('#pLeave');
        if (lv) lv.onclick = () => { socket.emit('party', { op: 'leave' }); Town.close(); };
        Town.open('👥 Группа', box);
      };
      // ---------- Данж выживания: номер волны ----------
      // Прогресс данжа-лабиринта
      // Мировой босс: рейтинг урона (топ-10 получат редкие ресурсы); тап — свернуть/развернуть
      // Полоска здоровья мирового босса: 10 слоёв разного цвета (как в больших MMO), ×N — сколько слоёв осталось
      let wbBossName = '', wbTask = '';
      const BB_COL = ['#7a7f88', '#d81b60', '#8e24aa', '#3949ab', '#1e88e5', '#00acc1', '#43a047', '#c0ca33', '#fdd835', '#fb8c00', '#e53935'];
      socket.on('state', (s) => {
        const bar = $('bossBar');
        const b = zone && zone.kind === 'worldboss' && s.m && s.m.find((m) => m.rk === 'world');
        if (!b) { if (!bar.classList.contains('hidden')) bar.classList.add('hidden'); return; }
        const LAYERS = 10, per = b.maxHp / LAYERS, L = Math.max(1, Math.ceil(b.hp / per));
        const fill = Math.max(0, Math.min(1, (b.hp - (L - 1) * per) / per));
        bar.classList.remove('hidden');
        bar.classList.toggle('shield', !!b.wsh); bar.classList.toggle('vuln', !!b.vu);
        bar.querySelector('b').textContent = `👹 ${b.nm || wbBossName || 'Мировой босс'} · ур. ${b.lv}`;
        bar.querySelector('.bb-cur').style.cssText = `width:${(fill * 100).toFixed(1)}%;background:${BB_COL[L]}`;
        bar.querySelector('.bb-next').style.background = BB_COL[L - 1];
        bar.querySelector('em').textContent = `×${L}`;
        bar.classList.toggle('task', !!wbTask);
        bar.querySelector('small').textContent = wbTask ? wbTask : b.ai ? '🐉 Босс в небе — его не достать' : b.wsh ? '💎 Босс под щитом — выполните задание!' : b.vu ? '✨ Босс уязвим: +50% урона' : `${Math.ceil(b.hp).toLocaleString('ru-RU')} / ${b.maxHp.toLocaleString('ru-RU')}`;
      });
      let wbOpen = true;
      $('wbRank').onclick = () => { wbOpen = !wbOpen; $('wbRank').classList.toggle('mini', !wbOpen); };
      socket.on('wbRank', (r) => {
        wbBossName = r.boss || wbBossName; wbTask = r.task || '';
        const box = $('wbRank');
        if (!zone || zone.kind !== 'worldboss') { box.classList.add('hidden'); return; }
        const fmt = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : n);
        box.innerHTML = `<b>⚔️ Урон по боссу · ${r.hp}%</b><small>Топ-10 получат редкие ресурсы</small>`
          + r.top.map((t, i) => `<div class="${t.me ? 'me' : ''} ${i < 10 ? 'top' : ''}"><i>${i + 1}</i><span></span><em>${fmt(t.dmg)} · ${t.pct}%</em></div>`).join('')
          + (r.me && r.me.place > 10 ? `<div class="me"><i>${r.me.place}</i><span>Вы</span><em>${fmt(r.me.dmg)} · ${r.me.pct}%</em></div>` : '');
        [...box.querySelectorAll('div span')].forEach((s, i) => { if (r.top[i]) s.textContent = r.top[i].name; });
        box.classList.remove('hidden');
      });
      // Онлайн в городе и плашка о техническом перерыве
      let lastOnline = null, brk = null;
      const showOnline = () => {
        const o = lastOnline, el = $('townOnline');
        // Строка онлайна — в окне чата (под вкладками), а не посреди экрана
        if (!o) { el.classList.add('hidden'); return; }
        const t = [o.showTotal ? `🟢 В игре: ${o.total}` : '', o.dg ? `⚔️ ${o.dg} в данжах` : '', o.wb ? `👹 ${o.wb} у мирового босса` : ''].filter(Boolean).join(' · ');
        el.textContent = t; el.classList.toggle('hidden', !t);
      };
      socket.on('online', (o) => { lastOnline = o; showOnline(); });
      const showBrk = () => {
        const el = $('brkBanner');
        if (!brk || brk.at <= Date.now()) { el.classList.add('hidden'); document.body.classList.remove('brk-on'); return; }
        const m = Math.max(1, Math.ceil((brk.at - Date.now()) / 60000));
        const hm = new Date(brk.at + 3 * 36e5).toISOString().slice(11, 16); // время МСК
        el.textContent = m > 60 ? `🔧 Перерыв ${hm} МСК · ${brk.min} мин` : `🔧 Перерыв через ${m} мин · ${brk.min} мин`; // маленькая плашка справа под чатом
        el.classList.remove('hidden'); document.body.classList.add('brk-on'); // плашка ивентов сдвигается ниже, чтобы не закрывать перерыв
      };
      socket.on('brk', (b) => { brk = b; showBrk(); });
      setInterval(showBrk, 20000);
      fetch('/api/status').then((r) => r.json()).then((st) => { lastOnline = st.online; brk = st.brk; window.GameLinks = st.links || {}; $('qSpark').classList.toggle('hidden', !window.GameLinks.sparks); $('qLot').classList.toggle('hidden', !window.GameLinks.lottery); showOnline(); showBrk(); }).catch(() => {});
      socket.on('dungeon', (d) => {
        window.hallInfo = d; // для подсказки у запечатанных ворот босса
        if (d.seal && window.gameScene && window.gameScene.sealState) window.gameScene.sealState(!!d.open, !!d.done);
        const b = $('waveBadge');
        // Общий зал: сколько игроков, полубоссы (здесь / через N мин) и босс (здесь / время появления)
        const mins = (ms) => Math.max(1, Math.ceil(ms / 60000));
        const at = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        const mi = (d.minis || []).map((m) => (m.alive ? '⭐ здесь' : `⭐ ${mins(m.in)} мин`)).join(' ');
        const bs = d.boss ? (d.boss.alive ? '👑 здесь!' : d.boss.in < 36e5 ? `👑 ${mins(d.boss.in)} мин` : `👑 в ${at(d.boss.at)}`) : '';
        if (d.seal) { // Чертог трёх печатей: уровень, полубосс и босс уровня, Страж, время
          const L = d.minis || [], boss = L.find((m) => m.name.startsWith('👑')), mini = L.filter((m) => !m.name.startsWith('👑'));
          const tm = Math.ceil((d.left || 0) / 60000);
          b.dataset.pkBase = '';
          b.textContent = `🔮 Ур. ${d.seal}/3 · ⭐ ${mini.filter((m) => m.alive).length}/${mini.length} · 👑 ${boss ? (boss.alive ? (d.task || 'жив') : 'повержен') : '—'} · ⏳ ${tm} мин`;
          b.classList.remove('hidden');
          return;
        }
        if (d.pk) { // опасный данж: игроков не видно, коротко — сколько полубоссов и боссов живы
          const L = d.minis || [], boss = L.filter((m) => m.name.startsWith('👑')), mini = L.filter((m) => !m.name.startsWith('👑'));
          b.dataset.pkBase = `☠️ PvP · ⭐ ${mini.filter((m) => m.alive).length}/${mini.length} · 👑 ${boss.filter((m) => m.alive).length}/${boss.length}`;
          b.textContent = b.dataset.pkBase + (b.dataset.sackTxt ? ` · ${b.dataset.sackTxt}` : ''); // мешок добычи — в той же строке
        } else { b.dataset.pkBase = ''; b.textContent = `👥 ${d.online} · ${mi} · ${bs}`; }
        b.classList.remove('hidden');
      });
      // Арена: очередь, ход боя и итог
      socket.on('arenaQ', (q) => {
        const b = $('waveBadge');
        if (!q) { if (b.dataset.q) { b.classList.add('hidden'); delete b.dataset.q; } return; }
        b.dataset.q = 1;
        b.textContent = `⏳ ${q.name}: поиск соперников · ${q.waiting}/${q.need}`;
        b.classList.remove('hidden');
      });
      socket.on('match', (d) => {
        const b = $('waveBadge'), t = Math.ceil(d.left / 1000), bar = (x) => `${x[0]} ${Math.round(x[1] * 100)}%`;
        delete b.dataset.q;
        if (!b.dataset.m) { b.dataset.m = 1; Town.close(); } // окно арены закрывается один раз — в начале боя
        b.textContent = `⚔️ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · ${d.me.map(bar).join(', ')} ⟷ ${d.foe.map(bar).join(', ')}`;
        b.classList.remove('hidden');
      });
      // Арена на выбывание: раунд, живые, сколько ещё выбудет, время раунда
      socket.on('brawl', (v) => { try { Town.brawlView(v); } catch (e) { console.error('brawl', e); } });
      socket.on('royale', (d) => {
        const b = $('waveBadge');
        if (!d) { b.classList.add('hidden'); delete b.dataset.m; return; }
        if (!b.dataset.m) { b.dataset.m = 1; Town.close(); }
        const t = Math.ceil(d.left / 1000);
        b.textContent = d.pre ? `🏟️ Раунд ${d.round}/${d.rounds} через ${t} с · живых ${d.alive}/${d.n} · выбудет ${d.need}`
          : `🏟️ Раунд ${d.round}/${d.rounds} · живых ${d.alive}/${d.n} · выбудет ещё ${d.need} · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · ⚔️ ${d.kills}`;
        b.classList.toggle('warn', t <= 30);
        b.classList.remove('hidden');
      });
      socket.on('matchEnd', (d) => {
        hudToast(d.draw ? '🤝 Ничья' : d.win ? '🏆 Победа!' : '💀 Поражение');
        if (window.Sfx) Sfx.play(d.win ? 'reward' : 'death');
        setTimeout(() => { $('waveBadge').classList.add('hidden'); delete $('waveBadge').dataset.m; }, 3000);
      });
      // Башня: этаж и обратный отсчёт в значке волны
      let towerTm = 0;
      socket.on('tower', (d) => {
        const b = $('waveBadge'); clearInterval(towerTm);
        if (!d) { b.classList.add('hidden'); return; }
        const draw = () => { const s = Math.max(0, Math.ceil((d.endAt - Date.now()) / 1000)); b.textContent = `🗼 Этаж ${d.floor} · ${s} с`; b.classList.toggle('warn', s <= 15); };
        draw(); b.classList.remove('hidden'); towerTm = setInterval(draw, 500);
        hudToast(`Этаж ${d.floor}!`);
      });
      // Опасный данж: мешок добычи (вещи и материалы, добытые здесь; при гибели часть выпадет)
      socket.on('sack', (d) => {
        const b = $('waveBadge');
        b.dataset.sackTxt = d ? `🎒 Мешок: ${d.items} вещ. · ${d.mats} мат.` : '';
        if (b.dataset.pkBase) { b.textContent = b.dataset.pkBase + (b.dataset.sackTxt ? ` · ${b.dataset.sackTxt}` : ''); return; } // строка опасного данжа + мешок
        if (!d) { if (b.dataset.sack) { b.classList.add('hidden'); delete b.dataset.sack; } return; }
        b.dataset.sack = '1'; b.classList.remove('warn');
        b.textContent = b.dataset.sackTxt;
        b.classList.remove('hidden');
      });
      socket.on('survival', (d) => {
        const b = $('waveBadge');
        b.textContent = `💀 Волна ${d.wave}${d.boss ? ' · ДРАКОН!' : ''}`;
        b.classList.remove('hidden');
        hudToast(`Волна ${d.wave}!`);
      });
      // Кнопка действия рядом со зданием, порталом или телепортом
      let near = null;
      // Вход в портал / здание: сам при подходе (game.js checkNear) или тапом по объекту
      const activate = (o) => {
        if (!o) return;
        vibrate('light');
        if (o.kind === 'portal') socket.emit('travel', { via: o.id });
        else if (o.kind === 'npc' && o.ny) openSanta(); // Санта, Снегурочка, эльф
        else if (o.kind === 'npc') Town.openNpc(o.npc);
        else Town.openPlace(o.place);
      };
      $('actBtn').onclick = () => activate(near);
      // ---------- Нижнее меню ----------
      const menuRow = (icon, name, desc, fn) => {
        const r = document.createElement('button');
        r.className = 'nav-row';
        r.innerHTML = `<span>${/^ic_[a-z]+$/.test(icon) ? `<img class="place-ic big" src="assets/ui/${icon}.webp" alt="">` : /^[a-z]+$/.test(icon) ? `<img class="place-ic big" src="assets/ui/${icon === "chat" ? "nav_chat" : icon === "auto" ? "ic_atk" : "place_" + icon}.webp" alt="">` : icon}</span><div><b>${name}</b><small>${desc}</small></div><i>›</i>`;
        r.onclick = fn;
        if (icon === 'pass' && passReadyN > 0) r.classList.add('nav-dot'); // есть награды пропуска
        return r;
      };
      // Меню разделами: [заголовок, строки, wide] — wide: широкие строки, иначе плитки в 2 колонки
      const menuGroups = (title, groups) => {
        const box = document.createElement('div'); box.className = 'nav-menu';
        for (const [h, rows, wide] of groups) {
          if (!rows.length) continue;
          const hd = document.createElement('h4'); hd.className = 'nav-h'; hd.textContent = h; box.append(hd);
          const g = document.createElement('div'); g.className = wide ? 'nav-list' : 'nav-grid';
          rows.forEach((r) => g.append(menuRow(...r))); box.append(g);
        }
        Town.open(title, box);
      };
      // ---------- Обновления игры ----------
      // Список с сервера; при входе в игру новое (ещё не виденное) открывается само один раз
      async function openNews(auto) {
        let list = [];
        try { list = (await (await fetch('/api/news')).json()).list || []; } catch { /* нет связи */ }
        if (!list.length) { if (!auto) Town.toast('Пока новостей нет'); return; }
        let seen = ''; try { seen = localStorage.getItem('newsSeen') || ''; } catch { /* приватный режим */ }
        if (auto && list[0].id === seen) return;
        try { localStorage.setItem('newsSeen', list[0].id); } catch { /* приватный режим */ }
        const box = document.createElement('div'); box.className = 'news-box';
        box.innerHTML = list.map((n, i) => `<div class="news-post ${i === 0 && n.id !== seen ? 'fresh' : ''}"><div class="news-h"><b>${n.title}</b><small>${n.date}</small></div>
          ${n.heroes ? `<div class="news-heroes">${n.heroes.map(([id, r]) => { const sk = window.Skins && Skins.get(id); return sk && sk.portrait ? `<div class="nh nh-${r}"><img src="${sk.portrait}" alt="?"><b>?</b></div>` : ''; }).join('')}</div>` : ''}
          <ul>${n.items.map((t) => `<li>${t}</li>`).join('')}</ul></div>`).join('');
        Town.open('📰 Обновления', box);
      }
      window.openNews = openNews;
      // ---------- Опрос игроков (server/poll.js): за голос +20 💎, с 5 уровня; сам открывается раз на опрос ----------
      async function openPoll(auto) {
        const r = await Bag.act('poll', {}).catch(() => null), P = r && r.poll;
        window.POLL = P || null;
        if (!P) { if (!auto) Town.toast('Сейчас опроса нет'); return; }
        let seen = ''; try { seen = localStorage.getItem('pollSeen') || ''; } catch { /* приватный режим */ }
        if (auto && (P.voted || seen === P.id)) return;
        try { localStorage.setItem('pollSeen', P.id); } catch { /* приватный режим */ }
        const box = document.createElement('div'); box.className = 'poll-box';
        const left = Math.max(1, Math.ceil((P.until - Date.now()) / 36e5));
        const pick = new Set();
        const draw = () => {
          box.innerHTML = `<p class="poll-q"></p><small class="muted">${P.multi ? 'Можно выбрать несколько вариантов' : 'Выберите один вариант'} · до конца ${left > 48 ? Math.ceil(left / 24) + ' дн.' : left + ' ч'}</small><div class="poll-opts"></div>`;
          box.querySelector('.poll-q').textContent = P.q;
          const L = box.querySelector('.poll-opts');
          P.opts.forEach((t, i) => {
            const b = document.createElement('button');
            const mine = P.voted ? P.voted.includes(i) : pick.has(i);
            b.className = 'l2-btn wide poll-opt' + (mine ? ' primary' : '');
            b.textContent = (mine ? '✅ ' : '') + t;
            b.disabled = !!P.voted;
            b.onclick = () => { if (!P.multi) pick.clear(); if (pick.has(i)) pick.delete(i); else pick.add(i); draw(); };
            L.append(b);
          });
          const go = document.createElement('button');
          go.className = 'l2-btn primary wide';
          go.textContent = P.voted ? '✅ Спасибо, ваш голос учтён' : `🗳 Голосовать (+${P.gems} 💎)`;
          go.disabled = !!P.voted || !pick.size;
          go.onclick = async () => {
            const res = await Bag.act('pollVote', { id: P.id, pick: [...pick] });
            Town.toast((res && (res.error || res.toast)) || 'Нет связи', !!(res && res.error)); if (res && !res.error) Bag.refresh();
            if (res && !res.error) { P.voted = res.voted; window.POLL = P; draw(); }
          };
          box.append(go);
          if (!P.voted) { const h = document.createElement('small'); h.className = 'muted'; h.textContent = `Голосовать можно с ${P.minLv} уровня, один раз на аккаунт.`; box.append(h); }
        };
        draw();
        Town.open('🗳 Опрос', box);
      }
      window.openPoll = openPoll;
      (function pollWhenFree(n) { setTimeout(() => { if ((document.querySelector('.sheet:not(.hidden)') || document.querySelector('.tut')) && n < 30) pollWhenFree(n + 1); else openPoll(true); }, n ? 6000 : 15000); })(0);
      // Не поверх других окон (награда за вход и т. п.): ждём, пока игрок их закроет
      (function newsWhenFree(n) { setTimeout(() => { if (document.querySelector('.sheet:not(.hidden)') && n < 20) newsWhenFree(n + 1); else openNews(true); }, n ? 6000 : 4000); })(0);
      const menuSheet = (title, rows) => { const box = document.createElement('div'); box.className = 'nav-menu'; rows.forEach((r) => box.append(menuRow(...r))); Town.open(title, box); };
      // ---------- Настройки ----------
      // Звук (вкл/выкл, громкость эффектов и музыки, вибрация), экран, подсказки, экономия батареи, аккаунт
      function openSettings() {
        const box = document.createElement('div'); box.className = 'set-box';
        const sec = (t) => { const h = document.createElement('h4'); h.className = 'set-h'; h.textContent = t; box.append(h); };
        const row = (name, desc, ctl) => { const r = document.createElement('div'); r.className = 'set-row'; r.innerHTML = `<div><b>${name}</b>${desc ? `<small>${desc}</small>` : ''}</div>`; r.append(ctl); box.append(r); return r; };
        const toggle = (val, fn) => { const b = document.createElement('button'); b.className = 'set-tg' + (val ? ' on' : ''); b.innerHTML = '<i></i>'; b.onclick = () => { const v = !b.classList.contains('on'); b.classList.toggle('on', v); fn(v); if (window.Sfx) Sfx.play('click'); }; return b; };
        const opt = (key) => toggle(Settings.get(key), (v) => Settings.set(key, v));
        const slider = (key, min = 0, max = 100) => {
          const w = document.createElement('label'); w.className = 'set-sl';
          w.innerHTML = `<input type="range" min="${min}" max="${max}" step="5" value="${Settings.get(key)}"><span>${Settings.get(key)}%</span>`;
          const inp = w.querySelector('input'), out = w.querySelector('span');
          inp.oninput = () => { out.textContent = inp.value + '%'; Settings.set(key, +inp.value); };
          inp.onchange = () => { if (key === 'sfxVol' && window.Sfx) Sfx.play('coin'); };
          return w;
        };
        const btn = (text, fn, cls = '') => { const b = document.createElement('button'); b.className = 'l2-btn small ' + cls; b.textContent = text; b.onclick = fn; return b; };
        sec('🔊 Звук');
        row('Звук в игре', 'Общий выключатель эффектов и музыки', toggle(window.Sfx && Sfx.isOn(), (v) => { if (window.Sfx && Sfx.isOn() !== v) Sfx.toggle(); }));
        row('Эффекты', 'Удары, умения, добыча', slider('sfxVol'));
        row('Музыка', 'Фоновая мелодия города и данжей', slider('musicVol'));
        row('Вибрация', tg && tg.HapticFeedback ? 'Отдача при ударах и наградах' : 'Работает в Telegram и на Android', opt('vibro'));
        sec('🎮 Управление');
        row('Размер кнопок', 'Джойстик, атака, умения и зелье', slider('ctrlSize', 80, 130));
        row('Прозрачность кнопок', 'Меньше — лучше видно карту', slider('ctrlOpacity', 40, 100));
        row('Джойстик справа', 'Для левой руки: атака и умения слева', opt('leftHand'));
        row('Автозелье', 'Само пьёт зелье здоровья, когда его мало', opt('autoPot'));
        row('Порог автозелья', 'Пить, когда здоровья меньше, %', slider('autoPotAt', 20, 70));
        row('Автозелье энергии', 'Само пьёт зелье энергии, когда мало маны, энергии или ци (у ярости — нет)', opt('autoRes'));
        row('Порог зелья энергии', 'Пить, когда ресурса меньше, %', slider('autoResAt', 10, 60));
        sec('🌐 Язык');
        const lg = document.createElement('div'); lg.className = 'set-langs notr';
        lg.innerHTML = Object.entries(I18N.LANGS).map(([k, n]) => `<button type="button" data-lang="${k}" class="${k === I18N.lang ? 'on' : ''}">${n}</button>`).join('');
        lg.onclick = (e) => { const b = e.target.closest('[data-lang]'); if (b && b.dataset.lang !== I18N.lang) I18N.set(b.dataset.lang); };
        box.append(lg);
        sec('🖥️ Экран');
        row('Цифры урона', 'Всплывающий урон над целями', opt('dmgNums'));
        row('Имена над героями', 'Имена игроков и монстров на карте', opt('names'));
        row('Чат над картой', 'Сообщения игроков коротко видны в игре', opt('chatPop'));
        row('События над картой', 'Системные сообщения (боссы, награды, вход игроков)', opt('sysPop'));
        row('Экономия батареи', 'Всегда 30 кадров в секунду (без неё — 60 в бою и в движении, 30 когда герой стоит)', opt('lowFps'));
        {
          const sel = document.createElement('select'); sel.className = 'set-sel';
          for (const [v, n] of [['auto', 'Авто'], ['high', 'Чёткая'], ['fast', 'Быстрая']]) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = Settings.get('gfx') === v; sel.append(o); }
          sel.onchange = () => Settings.set('gfx', sel.value);
          row('Качество картинки', 'Авто — игра сама снижает чёткость, если телефон не успевает; «Быстрая» — для слабых телефонов', sel);
        }
        for (const [key, name, desc] of [['mapZoom', 'Масштаб в городе', 'Сколько карты видно вокруг героя в городе'], ['mapZoomDg', 'Масштаб в данжах', 'Сколько карты видно вокруг героя в данжах, на арене и в испытаниях']]) {
          const sel = document.createElement('select'); sel.className = 'set-sel';
          const cur = (key === 'mapZoomDg' ? Settings.get('mapZoomDg') || Settings.get('mapZoom') : Settings.get('mapZoom')) || 'normal';
          for (const [v, n] of [['far', 'Дальше'], ['normal', 'Обычный'], ['near', 'Ближе']]) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = cur === v; sel.append(o); }
          sel.onchange = () => Settings.set(key, sel.value);
          row(name, desc, sel);
        }
        {
          const sel = document.createElement('select'); sel.className = 'set-sel';
          for (const [v, n] of [['auto', 'Авто'], ['full', 'Полные'], ['lite', 'Упрощённые']]) { const o = document.createElement('option'); o.value = v; o.textContent = n; o.selected = Settings.get('fx') === v; sel.append(o); }
          sel.onchange = () => Settings.set('fx', sel.value);
          row('Эффекты', 'Авто — в больших боях игра сама убирает лишние частицы, тряску и чужие цифры; «Упрощённые» — всегда, для слабых телефонов', sel);
        }
        row('FPS и пинг', 'Маленькая строка сверху: кадры в секунду и задержка связи', opt('netInfo'));
        if (window.NY && window.NY.on) row('Снег', 'Падающий снег в городах, пока идёт Новый год', opt('snow'));
        // Уведомления от бота в Telegram (настройка хранится на сервере — у героя, а не в браузере)
        {
          const tgl = toggle(true, async (v) => { const r = await Bag.act('notify', { on: v }); if (r.error) Town.toast(r.error); });
          const r0 = row('Уведомления в Telegram', 'Бот напишет, когда скоро мировой босс или общая арена, про GRAM-лигу, проданный лот и задание клана — только когда вы не в игре', tgl);
          Bag.act('notify').then((r) => { if (!r.tg) r0.classList.add('hidden'); else tgl.classList.toggle('on', !!r.notify); });
        }
        sec('💡 Подсказки');
        row('Подсказки в игре', 'У ворот босса и пояснения в окнах', opt('hints'));
        row('Обучение', 'Показать знакомство с управлением заново', btn('Начать', () => { Town.close(); Tutorial.start(true); }));
        row('Город', 'Знакомство со зданиями города', btn('Начать', () => { Town.close(); Tutorial.town(); }));
        row('Проводник', 'Ведёт по игре: куда идти и что нажать', btn(window.Guide && Guide.on() ? 'Выключить' : 'Включить', () => { const on = !(window.Guide && Guide.on()); Town.close(); Guide.set(on); Town.toast(on ? '🧭 Проводник включён — смотрите плашку сверху' : 'Проводник выключен'); }));
        sec('👤 Аккаунт');
        const pr = Lobby.profile() || {};
        row('Игрок', `${Lobby.playerName()} · герой ${hero.name}`, btn('В лобби', () => location.reload()));
        const id = pr.tgId || pr.uid || '';
        if (id) row(pr.tgId ? 'Telegram ID' : 'ID игрока', String(id), btn('Копировать', () => { (navigator.clipboard ? navigator.clipboard.writeText(String(id)) : Promise.reject()).then(() => Town.toast('ID скопирован'), () => Town.toast(String(id))); }));
        row('Правила и конфиденциальность', 'Пользовательское соглашение, покупки и возвраты, какие данные хранятся', btn('Открыть', () => { const u = location.origin + '/terms.html?lang=' + ((window.I18N && I18N.lang) || 'ru'); const tw = window.Telegram && Telegram.WebApp; if (tw && tw.openLink) tw.openLink(u); else window.open(u, '_blank'); }));
        row('Помощь с покупками', 'Напишите боту игры команду /paysupport — ответит администратор', btn('Открыть бота', async () => { const tw = window.Telegram && Telegram.WebApp; let bot = ''; try { bot = (await (await fetch('/api/config')).json()).botName || ''; } catch { /* нет связи */ } if (tw && tw.openTelegramLink && bot) { tw.openTelegramLink('https://t.me/' + bot); } else Town.toast('Напишите боту игры /paysupport'); }, 'ghost'));
        row('Сбросить настройки', 'Вернуть всё как было по умолчанию', btn('Сбросить', () => { Settings.reset(); if (window.Sfx && !Sfx.isOn()) Sfx.toggle(); Town.toast('Настройки сброшены'); openSettings(); }, 'ghost'));
        Town.open('⚙️ Настройки', box);
      }
      // Автобой в меню «Игра»: включается только в данже, нужен Золотой орден
      const autofarmRow = () => {
        const inDg = zone && (zone.kind === 'dungeon' || (zone.kind === 'survival' && !zone.tower)); // выживание — до ручного рекорда волн (сервер скажет)
        // Минут в день — по ордену (бесплатный 2 ч, с Чемпиона без ограничений). Выйти из игры с включённым автобоем — герой фармит сам
        const unl = afLeft === -1, mins = Math.ceil(afLeft / 60e3);
        const locked = false, out = !unl && afLeft <= 0 && !autoOn;
        const desc = out ? 'На сегодня закончился · больше времени — сезонный орден'
          : !inDg ? `Включается только в данже${unl ? '' : ` · сегодня осталось ${mins} мин`}`
          : autoOn ? `Герой сражается сам — можно выйти из игры, он продолжит${unl ? '' : ` · осталось ${mins} мин`}` : `Герой будет сам искать монстров и сражаться${unl ? '' : ` · сегодня ${mins} мин`}`;
        return ['auto', autoOn ? 'Автобой: включён' : 'Автобой: выключен', desc, () => {
          if (!autoOn && (locked || out)) { Town.toast('Автобой на сегодня закончился'); Town.openPlace('pass'); return; }
          if (!inDg && !autoOn) { Town.toast('Автобой включается только в данже'); return; }
          Town.close();
          socket.emit('autofarm', !autoOn);
        }];
      };
      // Кнопка автобоя на главном экране (рядом с чатом): видна в данже или пока автобой идёт; светится, когда включён
      { const afBtn = $('afBtn');
        const afHint = $('afHint');
        const afSync = () => { const show = !!((zone && (zone.kind === 'dungeon' || (zone.kind === 'survival' && !zone.tower))) || autoOn); afBtn.classList.toggle('hidden', !show); afBtn.classList.toggle('on', !!autoOn);
          // Подсказка: что будет с героем, если выйти из игры сейчас (10.12 — игроки не знали, что «без вас» кончилось)
          const inDg = zone && zone.kind === 'dungeon', on = !!(autoOn && inDg);
          afHint.classList.toggle('hidden', !on);
          if (on) { const t = afOff === -1 ? '🤖 Выйдете — герой продолжит без вас' : afOff > 0 ? `🤖 Выйдете — герой продолжит без вас ещё ${Math.ceil(afOff / 60e3)} мин` : '⚠️ Выйдете — герой остановится: время без вас на сегодня закончилось';
            if (afHint.dataset.t !== t) { afHint.dataset.t = t; afHint.textContent = t; afHint.classList.toggle('warn', afOff === 0); } } };
        afBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); vibrate('light'); autofarmRow()[3](); setTimeout(afSync, 300); });
        setInterval(afSync, 700); }
      // Смена героя прямо из игры: список своих героев → перезапуск с выбранным
      const openHeroSwitch = () => {
        const pr = Lobby.profile() || {}, list = (pr.heroes || []).filter((id) => w.heroes[id]);
        const box = document.createElement('div');
        box.innerHTML = '<p class="sheet-hint">Выберите героя — игра перезапустится с ним. Снаряжение и золото общие на аккаунт.</p>';
        const lv = (id) => ((pr.chars || {})[id] || {}).level || 1;
        for (const id of list.sort((a, b) => lv(b) - lv(a))) {
          const H = w.heroes[id], sk = window.Skins && Skins.get(id), cur = id === selected;
          const r = document.createElement('div'); r.className = 'tw-ev hero-sw' + (cur ? ' on' : '');
          r.innerHTML = `<span class="hs-ava">${sk && sk.portrait ? `<img src="${sk.portrait}" alt="">` : H.icon || '🧙'}</span><div><b></b><small>${H.title || ''} · ур. ${lv(id)}</small></div><button class="l2-btn" ${cur ? 'disabled' : ''}>${cur ? 'Сейчас' : 'Играть'}</button>`;
          r.querySelector('b').textContent = H.name;
          r.querySelector('button').onclick = () => { store.set('lastHero', id); store.set('autoStart', '1'); location.reload(); };
          box.append(r);
        }
        Town.open('👥 Сменить героя', box);
      };
      // Ссылка t.me внутри Telegram — без закрытия игры
      const openTgLink = (url) => { const W = window.Telegram && window.Telegram.WebApp; if (W && W.openTelegramLink) W.openTelegramLink(url); else window.open(url, '_blank'); };
      const NAV = {
        hero: () => Bag.open('hero'),
        bag: () => Bag.open('bag'),
        quests: () => Town.openPlace('events'),
        gacha: () => Town.openPlace('gacha'),
        store: () => Town.openPlace('store'),
        // Меню «Игра» по разделам: сверху — действия боя (широкие строки), ниже — плитки в 2 колонки
        play: () => {
          const L = window.GameLinks || {}, inDg = zone && zone.kind === 'dungeon' && !zone.pk; // из опасного данжа — только через порталы
          menuGroups('⚔️ Игра', [
            ['⚔️ Бой', [
              autofarmRow(),
              ...(inDg ? [['teleport', 'В город', 'Выйти из данжа в город', () => {
                Town.close();
                if (autoOn) socket.emit('autofarm', false); // иначе герой не выходит из боя, а в бою телепорт запрещён
                socket.emit('recall');
              }]] : []),
              ['autoskill', 'Умения: авто и порядок', 'Само по перезарядке, порядок в автобое', () => openSkillCfg()],
              ['worldmap', 'Карта мира', 'Города, данжи и куда идти по заданиям', () => openWorldMap()],
              ['siege', 'Осада замков', 'Суббота 20:00 МСК · кланы, казна GRAM', () => openCastles()],
              ['tower', 'Бесконечная башня', 'Раз в день · рубежи и рейтинг месяца', () => openTower()],
              ...((window.GameLinks || {}).lottery ? [['lottery', 'Лотерея Фортуны', 'Воскресенье 19:00 МСК · билеты за игру', () => Town.openPlace('lottery')]] : []),
              ['events', 'Ивенты', 'Что идёт сейчас и что скоро', () => openEvents()],
            ], true],
            ['🧙 Герой и группа', [
              ['party', 'Сменить героя', 'Без выхода из игры', openHeroSwitch],
              ['party', 'Группа', 'До 5 игроков: общий опыт и добыча', openParty],
              ['friends', 'Друзья', 'Заявки, кто в игре, телепорт к другу', () => openFriends()],
            ]],
            ['🎁 Награды', [
              ...(window.POLL && !window.POLL.voted ? [['events', `🗳 Опрос +${window.POLL.gems} 💎`, String(window.POLL.q).replace(/[<>&]/g, ""), () => openPoll()]] : []),
              ...(window.NEWBIE && window.NEWBIE.show ? [['events', (window.NEWBIE.nb ? (window.NEWBIE.ready ? '🌱 Путь новичка 🎁' : '🌱 Путь новичка') : '🎁 Награды за уровень'), window.NEWBIE.nb ? 'Награды за 5, 10, 15 и 20 уровень' : 'Заберите награды за новые уровни', () => Town.openPlace('newbie')]] : []),
              ['events', 'Награда за вход', 'Каждый день, 7 дней подряд', () => Town.openPlace('login')],
              ['pass', 'Сезонные ордена', 'Награды сезона и бонусы', () => Town.openPlace('pass')],
              ['party', 'Пригласить друга', 'Подарки и вам, и другу', () => openInvite()],
              ...((window.GameLinks || {}).zbt || (window.ZBT_CREDIT || 0) > 0 ? [['pass', 'Наследие ЗБТ', 'Подарок ветерана и кредит ЗБТ', () => openZbt()]] : []),
            ]],
            ['💬 Общение', [
              ['mail', 'Почта', 'Письма и посылки игрокам', () => openMail()],
              ['events', 'Обновления', 'Что нового в игре', () => openNews()],
              ['clan', 'Клан', 'Участники, задания, хранилище', openClan],
              ['chat', 'Чат', 'Общий чат игроков', () => { Town.close(); $('chatBtn').click(); }],
              ...(L.chat ? [['chat', 'Чат в Telegram', 'Советы, поиск группы', () => openTgLink(L.chat)]] : []),
              ...(L.bug ? [['chat', 'Чат замечаний', 'Ошибки, баги, неисправности', () => openTgLink(L.bug)]] : []),
              ...(L.channel ? [['events', 'Канал игры', 'Новости, боссы, подарки', () => openTgLink(L.channel)]] : []),
            ]],
            ['🏆 Рейтинги', [
              ['arena', 'Рейтинги', 'Уровень, сила, кланы, боссы', () => openRanks()],
              ['arena', 'Рейтинг арены', 'Лучшие бойцы и турнир недели', () => Town.openPlace('arenaRank')],
            ]],
            ['💎 GRAM', [
              ['market', 'GRAM-кошелёк', 'Баланс, пополнение, вывод', () => Town.openPlace('wallet')],
              ['ic_economy', 'Моя экономика', 'Мои продажи, покупки, выводы', () => openEconomy()],
            ]],
            ['🤝 Партнёры', (L.partners || []).length ? [
              ['party', 'Друзья игры', 'Каналы и игры партнёров', () => Town.open('🤝 Партнёры', Invite.partners(L.partners))],
            ] : []],
            ['📖 Помощь', [
              ['trainer', 'Энциклопедия', 'Всё об игре: ответы на вопросы', () => Wiki.open()],
            ]],
          ]);
        },
        settings: () => openSettings(),
      };
      // Значок готовых наград на кнопке «Квесты»
      const questBadge = (n) => { const b = document.querySelector('[data-nav="quests"]'); b.dataset.badge = n > 0 ? n : ''; };
      // Подсказка текущего шага сюжета на экране: тап — открыть «Квесты»
      let storyCur = null;
      const showStory = (S) => {
        const h = $('storyHint'); storyCur = S && S.cur;
        window.storyStep = storyCur && storyCur.prog < storyCur.goal ? storyCur.id : null; // указатель к месту шага (game.js)
        h.classList.add('hidden'); return; // подсказка сюжета на экране убрана (мешала) — сюжет во вкладке «Квесты»
        if (!storyCur || (zone && (zone.kind === 'worldboss' || zone.kind === 'pvp'))) { h.classList.add('hidden'); return; }
        const q = storyCur, ok = q.prog >= q.goal;
        h.classList.toggle('ready', ok);
        h.innerHTML = `<b>📖 ${q.icon} ${q.name}</b><small>${ok ? '🎁 Выполнено — заберите награду' : q.desc}</small>${q.goal > 1 && !ok ? `<em>${q.prog} / ${q.goal}</em>` : ''}`;
        h.classList.remove('hidden');
      };
      const storyRefresh = () => Bag.act('quests').then((r) => { if (!r.quests) return; showStory(r.story);
        questBadge((r.story && r.story.cur && r.story.cur.prog >= r.story.cur.goal ? 1 : 0) + ['daily', 'weekly', 'monthly'].reduce((s, k) => s + r.quests[k].list.filter((q) => q.prog >= q.goal && !q.claimed).length, 0)); });
      let storyT = 0;
      const storyLater = () => { clearTimeout(storyT); storyT = setTimeout(storyRefresh, 600); };
      $('storyHint').onclick = () => NAV.quests();
      $('gemsBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); vibrate('light'); NAV.store(); }); // самоцветы → магазин
      Town.setContext({ onQuests: questBadge, onStory: showStory });
      // Особые задания: кнопка «Квесты» горит, пока есть невыполненные (проверяем при входе)
      setTimeout(() => Bag.act('spList').then((r) => { const n = ((r && r.special) || []).filter((t) => !t.done).length; document.querySelector('[data-nav="quests"]').classList.toggle('sp-hot', n > 0); }), 3000);
      socket.on('chat', (m) => {
        if (m.sys && /^📜 Задание выполнено/.test(m.text)) { const b = document.querySelector('[data-nav="quests"]'); questBadge((+b.dataset.badge || 0) + 1); if (window.Sfx) Sfx.play('quest'); }
        if (m.sys && /^📜 Сюжет/.test(m.text)) { storyLater(); if (window.Sfx) Sfx.play('quest'); }
      });
      // Шаги «убить N» обновляем по ходу боя — не чаще раза в 5 с
      setInterval(() => { if (storyCur && storyCur.goal > 1 && storyCur.prog < storyCur.goal && document.visibilityState === 'visible') storyRefresh(); }, 5000);
      storyRefresh();
      $('navBar').onclick = (e) => { const b = e.target.closest('button[data-nav]'); if (b) { vibrate('light'); if (window.Sfx) Sfx.play('click'); if (b.dataset.exit) { socket.emit('recall'); return; } NAV[b.dataset.nav](); } };
      const ui = {
        // Новый уровень: крупная надпись по центру — что стало доступно
        onLevelUp: (lvl) => {
          if (lvl === 5 || lvl === 10) setTimeout(() => Town.offerStarter('lvl' + lvl), 2500); // 31.12: набор новичка в нужный момент
          const U = (Town.skillUnlock() || []).findIndex((u) => u.lvl === lvl);
          const towns = (w.towns || []).filter((t) => (t.minLevel || 1) === lvl).map((t) => t.name);
          const extra = U >= 0 ? `Открыто ${U + 1}-е умение героя!` : towns.length ? `Открыт путь в ${towns.join(', ')} — телепорт в центре города` : lvl % 5 === 0 ? 'Новые вещи в лавках и кузнице' : 'Сила и здоровье выросли';
          const b = $('zoneBanner');
          b.querySelector('b').textContent = `⬆️ Уровень ${lvl}`;
          b.querySelector('small').textContent = extra;
          b.classList.add('hidden'); void b.offsetWidth; b.classList.remove('hidden');
          clearTimeout(ui.bannerTm); ui.bannerTm = setTimeout(() => b.classList.add('hidden'), 2900);
        },
        onWorld: (s, myId) => drawMinimap(s, myId, w.tile, zone),
        onZone: (z) => {
          // Музыка: логово мирового босса и города Эльдмир, Аэлион — свои треки; данжи и остальное — тихий фон по теме
          const TOWN_TRACK = { town1: 'eldmir', town2: 'morgrath', town3: 'aelion', town4: 'nordhalm' };
          if (window.Sfx) { if (zone && zone.id !== z.id) Sfx.play('portal'); Sfx.music(z.kind === 'worldboss' || z.kind === 'pvp' ? 'worldboss' : z.kind === 'town' ? TOWN_TRACK[z.id] || z.theme : 'dungeon'); }
          zone = z;
          $('hudCol').classList.toggle('hidden', z.kind !== 'town'); // быстрые кнопки (ивенты, искры, карта…) — только в городе
          if (z.kind !== 'worldboss') $('wbRank').classList.add('hidden');
          if (typeof storyLater === 'function') storyLater();
          buildMinimap(z);
          Town.setContext({ zone: z });
          Town.close();
          // Вне города центральная кнопка меню — портал в город (выход из данжа, логова босса, общей арены)
          // В данже кнопка открывает меню «Игра» с автобоем и выходом в город, в логове босса и на арене — сразу выход
          const out = z.kind === 'pvp' && !z.inst; // из логова мирового босса и данжа выживания выхода нет
          const pb = document.querySelector('[data-nav="play"]');
          pb.dataset.exit = out ? '1' : '';
          pb.querySelector('img').src = out ? 'assets/ui/place_teleport.webp' : 'assets/ui/nav_play.webp';
          pb.querySelector('em').textContent = out ? 'В город' : 'Игра';
          if (z.kind !== 'survival' && z.kind !== 'dungeon') $('waveBadge').classList.add('hidden');
          setTimeout(showOnline, 0);
          const b = $('zoneBanner');
          b.querySelector('b').textContent = z.name;
          b.querySelector('small').textContent = z.kind === 'town' ? `${z.sub} · уровень ${z.level}` : z.sub;
          b.classList.add('hidden'); void b.offsetWidth; b.classList.remove('hidden');
          clearTimeout(ui.bannerTm); ui.bannerTm = setTimeout(() => b.classList.add('hidden'), 2900);
        },
        // Кнопки «Войти» больше нет — вход срабатывает сам, когда герой подходит к порталу или двери
        onNear: (o) => { near = o; },
        onActivate: (o) => activate(o),
        onPlayer: (id) => openPlayer(id),
        toast: (t) => hudToast(t),
        skillReady: (id) => { const b = skillBtns[id]; return !!b && !b.el.classList.contains('cooling') && !b.el.classList.contains('locked'); },
        onTarget: (name, hp, maxHp) => {
          if (!name) { $('target').classList.add('hidden'); return; }
          $('target').classList.remove('hidden');
          $('targetName').textContent = `${name} — ${hp}/${maxHp}`;
          $('targetFill').style.width = (100 * hp / maxHp) + '%';
        },
        // Экран загрузки мира: v — доля 0..1 (null — скрыть), zone — куда идём (название над полоской)
        onLoading: (v, zone) => {
          const el = $('worldLoad');
          if (v === null) { el.classList.add('hidden'); window.__shownAt = Date.now(); if (socket && socket.connected) socket.emit('worldReady'); return; } // после загрузки мира — пару секунд не судим по FPS
          if (el.classList.contains('hidden')) {
            el.classList.remove('hidden');
            $('wlZone').textContent = zone ? zone.name || '' : '';
            $('wlTip').textContent = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)];
          }
          const pct = Math.round(v * 100);
          $('wlFill').style.width = pct + '%';
          $('wlText').textContent = `Загрузка… ${pct}%`;
        },
        onDeath: () => { $('deathScreen').classList.remove('hidden'); vibrate('heavy'); },
        onRespawn: () => { $('deathScreen').classList.add('hidden'); setTimeout(() => Town.offerStarter('death'), 1200); },
        vibrate,
      };
      // Рисуем в физических пикселях экрана (до ×2), иначе на телефоне картинка и текст растягиваются и мылятся
      // Холст — в настоящих пикселях экрана (раньше не больше 2×: на экранах 2,6–3× браузер растягивал картинку — мыло).
      // В режиме экономии батареи — до 2×
      // Разрешение холста. Полное (3× на iPhone) — самое чёткое, но в 2,25 раза больше пикселей, чем 2×: слабым телефонам
      // не хватает сил на 60 кадров, игра «тормозит». «Авто»: начинаем с 2× (или с того, что подошло этому телефону раньше),
      // следим за частотой кадров и сами переключаем разрешение
      const devDpr = window.devicePixelRatio || 1;
      // Нижняя граница чёткости в «Авто»: на плотных экранах (iPhone 3×) не ниже 2× — ниже картинка «зернистая», глазам больно;
      // на экранах 2× — не ниже 1,5×. Совсем грубое 1× — только в режиме «Быстрая» на слабых телефонах
      const AUTO_MIN = devDpr >= 1.75 ? Math.min(2, devDpr >= 2.5 ? 2 : 1.5) : 1;
      const DPR_LEVELS = [...new Set([Math.min(3, devDpr), 2, 1.5, 1].filter((x) => x <= devDpr))].sort((a, b) => b - a);
      // «Авто» — не выше 2×: 3× (iPhone) рисует в 2,25 раза больше точек — телефон грелся; 3× — только в «Чёткой»
      const AUTO_LEVELS = DPR_LEVELS.filter((x) => x <= 2 && x >= Math.min(AUTO_MIN, 1.5)); // ниже AUTO_MIN — только в тяжёлом бою (FPS < 32), потом вернётся
      // Старые сохранённые «потолки» могли застрять на минимуме (снижали, пока игра была свёрнута) — сбрасываем один раз
      if (store.get('gfxVer') !== '2') { store.set('gfxVer', '2'); store.set('gfxCap', ''); store.set('gfxDpr', ''); }
      const gfxStart = () => {
        const g = Settings.get('gfx');
        if (g === 'high') return DPR_LEVELS[0];
        if (g === 'fast') return Math.min(1.5, DPR_LEVELS[0]);
        const saved = Number(store.get('gfxDpr'));
        return AUTO_LEVELS.includes(saved) ? saved : Math.min(2, DPR_LEVELS[0]);
      };
      const DPR = window.GAME_DPR = Settings.get('lowFps') ? Math.min(2, gfxStart()) : gfxStart();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: 'game',
        backgroundColor: '#11151c',
        pixelArt: true,
        scale: { mode: Phaser.Scale.NONE, width: Math.round(window.innerWidth * DPR), height: Math.round(window.innerHeight * DPR), zoom: 1 / DPR },
        input: { activePointers: 3, windowEvents: false }, // касания поверх окон и кнопок не доходят до мира
        scene: [],
        fps: { limit: 60 }, // кадры ограничиваем сами (ниже): 60 — в бою и в движении, 30 — когда герой стоит
      });
      // Время кадра — настоящее. Phaser, считая окно «не в фокусе» (в Telegram это бывает после любого всплывающего окна,
      // а событие возврата фокуса может не прийти вовсе), режет шаг кадра до 1/60 с: при 45 FPS герой шёл на 75% скорости,
      // при 30 FPS в бою — вдвое медленнее и рывками, а таймеры и анимации тянулись. Фокус больше не учитываем
      // (свернули игру — цикл и так стоит), а «остывание» после возврата — 3 кадра вместо 120.
      game.loop.blur = function () {}; game.loop.inFocus = true; game.loop.panicMax = 3;
      // Частота кадров против нагрева: 60 — когда герой идёт, бьёт, рядом монстры, автобой, рывок или арена; 30 — когда стоит
      // (город, окна, чтение). «Экономия батареи» — всегда 30. На экранах 120 Гц раньше рисовалось 120 кадров — теперь не больше 60.
      // Порог чуть ниже 1/60 с, чтобы при 60 Гц не терялись кадры из-за погрешности таймера
      const FPS_FAST = 1000 / 70, FPS_SLOW = 1000 / 32;
      // Сон автобоя: затемнение со сводкой (убито, золото, опыт с момента засыпания); касание — проснуться
      let afTouchAt = performance.now(), afBase = null;
      const afWake = () => { afTouchAt = performance.now(); if (fpsMode === 'sleep') fpsTick(true); };
      for (const ev of ['pointerdown', 'touchstart', 'keydown']) window.addEventListener(ev, afWake, { capture: true, passive: true });
      const afSleepShow = (on) => {
        let el = $('afSleep');
        if (!on) { if (el) el.classList.add('hidden'); afBase = null; return; }
        if (!el) { el = document.createElement('div'); el.id = 'afSleep'; el.className = 'af-sleep hidden'; document.body.append(el); }
        const st = (window.gameScene && window.gameScene.myStats) || {};
        if (!afBase) afBase = { kills: st.kills || 0, gold: st.gold || 0, xp: st.xp || 0, lvl: st.level || 0, t: Date.now() };
        const min = Math.floor((Date.now() - afBase.t) / 60000);
        el.innerHTML = `<div><b>⚔️ Автобой идёт</b><small>Экран затемнён, чтобы телефон не грелся</small>
          <p>Убито: <b>${Math.max(0, (st.kills || 0) - afBase.kills)}</b> · золото: <b>+${Math.max(0, (st.gold || 0) - afBase.gold).toLocaleString('ru-RU')}</b>${(st.level || 0) > afBase.lvl ? ` · уровень: <b>${st.level}</b>` : ''}</p>
          <p>Здоровье: <b>${Math.ceil(st.hp || 0)} / ${st.maxHp || 0}</b> · ${min} мин</p><small>Коснитесь экрана, чтобы вернуться</small></div>`;
        el.classList.remove('hidden');
      };
      let fpsLast = { x: 0, y: 0 }, fpsActiveAt = 0, fpsMode = '';
      const fpsTick = (force) => {
        const sc = window.gameScene, me = sc && sc.me, now = performance.now();
        if (me && !me.data.dead) {
          const moved = Math.abs(me.x - fpsLast.x) + Math.abs(me.y - fpsLast.y) > 0.5; fpsLast = { x: me.x, y: me.y };
          let near = false;
          if (sc.monsters) for (const e of sc.monsters.values()) if (e.data && e.data.hp > 0 && Math.abs(e.c.x - me.x) < 420 && Math.abs(e.c.y - me.y) < 420) { near = true; break; }
          if (moved || near || sc.autoFarm || sc.myDash || (sc.input_ && sc.input_.attack) || (sc.zone && sc.zone.kind === 'pvp')) fpsActiveAt = now;
        }
        // Автобой и 45 с без касаний — «сон»: экран затемнён, 10 кадров в секунду (телефон можно оставить и он не греется)
        const sleep = !!(sc && sc.autoFarm) && now - afTouchAt > 45000;
        afSleepShow(sleep);
        const mode = sleep ? 'sleep' : Settings.get('lowFps') || now - fpsActiveAt > 2500 ? 'slow' : 'fast';
        if (mode === fpsMode && !force) return;
        fpsMode = mode; game.loop._limitRate = mode === 'sleep' ? 1000 / 10 : mode === 'slow' ? FPS_SLOW : FPS_FAST;
      };
      fpsTick(true);
      setInterval(fpsTick, 200);
      // Нарисованные кадры в секунду (actualFps считает и пропущенные) — для строки FPS в настройках
      let rFrames = 0; window.__rfps = 0; game.events.on('step', () => { rFrames++; }); setInterval(() => { window.__rfps = rFrames; rFrames = 0; }, 1000);
      // Настройки, которые меняются прямо в игре: имена над героями, частота кадров, подсказки
      Settings.on((k, v) => {
        const sc = window.gameScene;
        if (k === 'names' && sc) for (const m of [sc.players, sc.monsters, sc.pets]) if (m) for (const e of m.values()) if (e.label) e.label.setVisible(v);
        if (k === 'lowFps') fpsTick(true);
        if (k === 'hints') document.body.classList.toggle('no-hints', !v);
        if ((k === 'mapZoom' || k === 'mapZoomDg') && sc && sc.resize) sc.resize();
        if (k === 'snow' && sc && sc.nySnow) sc.nySnow(!!(sc.zone && sc.zone.kind === 'town' && window.NY && window.NY.on));
      });
      w.myHero = selected; // свой герой грузится сразу, остальные — по мере появления
      game.scene.add('Game', window.GameScene, true, { socket, welcome: w, ui, input });
      setTimeout(() => window.Tutorial && Tutorial.start(), 1800); // обучение при первом входе
      if (window.Guide) Guide.init(socket); // проводник по игре (public/js/guide.js)
      // Награда за вход: если сегодня ещё не забрана — окно само откроется (после обучения, когда окна свободны)
      let loginTries = 0;
      const loginCheck = async () => {
        if (++loginTries > 60) return;
        if (!$('sheet').classList.contains('hidden') || document.querySelector('.tut')) { setTimeout(loginCheck, 3000); return; } // ждём, пока закончится обучение и закроются окна
        const rb = await Bag.act('rbGift');
        if (rb.rbGift) { // награда за Перерождение — окно «Забрать»
          const box = document.createElement('div');
          box.innerHTML = `<p class="sheet-hint">Вы начали путь заново. Такой награды больше ни у кого нет:</p><ul>${rb.rbGift.list.map((x) => `<li></li>`).join('')}</ul><button class="l2-btn wide">Забрать</button>`;
          box.querySelectorAll('li').forEach((li, i) => { li.textContent = rb.rbGift.list[i]; });
          box.querySelector('button').onclick = async () => { const r2 = await Bag.act('rbGift', { claim: 1 }); Town.toast(r2.toast || r2.error || ''); Town.close(); setTimeout(loginCheck, 1500); };
          Town.open('🔥 Награда Феникса', box);
          return;
        }
        const sg = await Bag.act('sealGift');
        if (sg.sealGift) { // открытие Чертога трёх печатей — подарочный билет
          const box = document.createElement('div');
          box.innerHTML = `<div style="text-align:center;font-size:56px">🎟️</div><p class="sheet-hint" style="text-align:center"><b>Открылся Чертог трёх печатей!</b></p><p class="sheet-hint">В каждом городе, справа от логова мирового босса, — новый данж для группы от 3 героев: 3 уровня, боссы и Страж печатей. В честь открытия — подарок каждому герою:</p><p style="text-align:center;font-size:18px"><b>🎟️ Печать испытания ×1</b></p><p class="sheet-hint">Это билет на вход. Подробности — в энциклопедии, раздел «Чертог трёх печатей».</p><button class="l2-btn wide">Забрать</button>`;
          box.querySelector('button').onclick = async () => { const r2 = await Bag.act('sealGift', { claim: 1 }); Town.toast(r2.toast || r2.error || ''); Town.close(); setTimeout(loginCheck, 1500); };
          Town.open('🔮 Чертог трёх печатей', box);
          return;
        }
        const r = await Bag.act('login');
        if (r.login && (!r.login.done || r.login.card)) { Town.openPlace('login'); setTimeout(nbCheck, 3000); return; }
        nbCheck();
      };
      setTimeout(loginCheck, 4000);
      // Путь новичка: есть награда за уровень — окно откроется само (после награды за вход, когда окна свободны)
      let nbTries = 0, nbWant = true;
      const nbCheck = async () => {
        if (++nbTries > 60) return;
        if (!$('sheet').classList.contains('hidden') || document.querySelector('.tut')) { setTimeout(nbCheck, 3000); return; }
        const r = await Bag.act('newbie');
        if (r.newbie) window.NEWBIE = r.newbie;
        if (nbWant && r.newbie && r.newbie.ready) { nbWant = false; Town.openPlace('newbie'); }
      };
      socket.on('newbieReady', () => { nbTries = 0; nbWant = true; nbCheck(); });
      let rt = 0;
      const applyDpr = (d) => { window.GAME_DPR = d; game.scale.resize(Math.round(window.innerWidth * d), Math.round(window.innerHeight * d)); game.scale.setZoom(1 / d); };
      window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => applyDpr(window.GAME_DPR), 100); });
      // Авто-качество: каждые 3 с смотрим частоту кадров. Не тянет (< 48) два раза подряд — ниже разрешение;
      // стабильно 58+ целых 15 с — пробуем выше, но не выше уровня, на котором уже тормозило
      let slow = 0, fast = 0, liteSlow = 0, liteFast = 0;
      // Первая ступень облегчения (раньше, чем снижать чёткость): упрощённые эффекты и без тяжёлых слоёв тумана и воды.
      // FPS < 48 два замера подряд (6 с) — включаем; 57+ двадцать секунд подряд — выключаем
      window.__perfLite = false;
      setInterval(() => {
        if (window.appHidden() || Date.now() - (window.__shownAt || 0) < 6000 || Settings.get('fx') !== 'auto' || !window.gameScene || window.gameScene.zoneLoading) { liteSlow = liteFast = 0; return; }
        const fps = game.loop.actualFps;
        if (fps < 48) { liteFast = 0; if (++liteSlow >= 2 && !window.__perfLite) window.__perfLite = true; }
        else if (fps >= 57) { liteSlow = 0; if (++liteFast >= 7 && window.__perfLite) { window.__perfLite = false; liteFast = 0; } }
        else { liteSlow = 0; liteFast = 0; }
      }, 3000);
      setInterval(() => {
        if (window.appHidden() || Date.now() - (window.__shownAt || 0) < 6000 || Settings.get('lowFps') || Settings.get('gfx') !== 'auto' || !window.gameScene || window.gameScene.zoneLoading) { slow = fast = 0; return; }
        // Снижаем только при стойкой просадке (< 42 кадров три замера подряд = 9 с) и не ниже AUTO_MIN.
        // «Потолок» (на каком разрешении тормозило) живёт 10 минут, потом снова пробуем чётче
        const fps = game.loop.actualFps, cur = window.GAME_DPR, i = AUTO_LEVELS.indexOf(cur);
        if (i < 0) { slow = fast = 0; return; }
        const capRaw = String(store.get('gfxCap') || '').split('@'), cap = Date.now() - (Number(capRaw[1]) || 0) < 600e3 ? Number(capRaw[0]) || 99 : 99;
        const lowAt = AUTO_LEVELS[i + 1] !== undefined && AUTO_LEVELS[i + 1] < AUTO_MIN ? 32 : 42; // ниже нормы чёткости — только при сильной просадке
        if (fps < lowAt) { fast = 0; if (Settings.get('fx') === 'auto' && !window.__perfLite) return; if (++slow >= 3 && i < AUTO_LEVELS.length - 1) { slow = 0; store.set('gfxCap', cur + '@' + Date.now()); store.set('gfxDpr', String(AUTO_LEVELS[i + 1])); applyDpr(AUTO_LEVELS[i + 1]); } }
        else if (fps >= 57 || (cur < AUTO_MIN && fps >= 50)) { slow = 0; if (++fast >= 5 && i > 0 && (AUTO_LEVELS[i - 1] < cap || cur < AUTO_MIN)) { fast = 0; store.set('gfxDpr', String(AUTO_LEVELS[i - 1])); applyDpr(AUTO_LEVELS[i - 1]); } }
        else { slow = 0; fast = 0; }
      }, 3000);
      Settings.on((k, v) => { if (k === 'gfx') { store.set('gfxCap', ''); store.set('gfxDpr', ''); applyDpr(gfxStart()); } });
      // Свернули игру — не рисуем кадры (батарея, нагрев); вернулись — рисуем снова. Первые секунды после возврата
      // авто-качество не судит по FPS (браузер «разгоняется»), иначе зря снижало чёткость
      document.addEventListener('appvisibility', (e) => {
        if (e.detail.hidden) { if (game.loop.running) game.loop.sleep(); }
        else { window.__shownAt = Date.now(); if (!game.loop.running) game.loop.wake(true); }
      });
      // FPS и пинг (Настройки → Экран): понять, тормозит телефон или интернет
      let pingMs = 0;
      setInterval(() => { if (!socket.connected) return; const t0 = performance.now(); socket.volatile.emit('ping2', () => { pingMs = Math.round(performance.now() - t0); }); }, 3000);
      setInterval(() => {
        const el = $('netInfo');
        if (!Settings.get('netInfo')) { el.classList.add('hidden'); return; }
        el.classList.remove('hidden');
        const fps = window.__rfps || Math.round(game.loop.actualFps);
        el.innerHTML = `<span class="${fps < 45 ? 'bad' : ''}">${fps} FPS</span> · <span class="${pingMs > 250 ? 'bad' : ''}">${pingMs} мс</span> · ${window.GAME_DPR}×`;
      }, 1000);
    });
  }

  Lobby.init({ tg, tgUser, store, guestId, onStart: startGame });

})();
