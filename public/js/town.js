// Окна городских мест: склад, магазины, кузница (соединение), руны, мастера, аукцион, рынок,
// события, телепорт, призыв, PvP-арена, данж выживания, батл-пасс и магазин (подписка, крутки, реклама).
window.Town = (() => {
  const $ = (id) => document.getElementById(id);
  let ctx = {}; // { socket, zone, towns, hero, heroes, skillUnlock, onGacha, api, tg }
  let lastTabIdx = 0;
  const TIER_LABEL = { 1: 'Ассортимент мира I', 2: 'Ассортимент мира II (продвинутый)', 3: 'Ассортимент мира III (небесный)', 4: 'Ассортимент мира IV (северный)' };
  const ROMAN = ['', 'I', 'II', 'III', 'IV'];

  // Нарисованные значки мест в заголовке окна (по эмодзи в начале названия)
  const TITLE_ART = { '📚': 'trainer', '📦': 'warehouse', '⚔️': 'equip', '🧪': 'alchemy', '🔨': 'smith', '💠': 'smith', '🍺': 'runes', '🛠️': 'alchemy', '📖': 'trainer', '🏛️': 'auction', '🏪': 'market',
    '📜': 'events', '🎰': 'gacha', '🌀': 'teleport', '🏟️': 'arena', '💀': 'survival', '🎟️': 'pass', '💎': 'store', '👥': 'party', '🛡️': 'clan' };
  // Нарисованный знак ордена сезона (assets/ui/order_<id>.webp), эмодзи — если картинки нет
  const orderIc = (t, sz = '') => (t ? `<img class="order-img ${sz}" src="assets/ui/order_${t.id}.webp" alt="${t.icon}" onerror="this.replaceWith(this.alt)">` : '');
  const placeImg = (id) => `<img class="place-ic" src="assets/ui/place_${id}.webp" alt="">`;
  const NAV_TITLE = { '⚔️ Игра': 'play', '⚙️ Настройки': 'more', '🧙 Персонаж': 'hero', '🎒 Инвентарь': 'bag' };
  const PANEL_BG = { '🏟️': 'arena', '💀': 'survival', '🔨': 'smith', '🏛️': 'auction', '📦': 'warehouse', '⚔️': 'equip', '🧪': 'alchemy', '💠': 'runes', '🍺': 'tavern', '🛠️': 'alchemy', '📖': 'trainer', '📜': 'quests', '🎰': 'gacha', '🌀': 'teleport', '💎': 'store', '🛡️': 'clan', '🎟️': 'pass' };
  const LOT_TITLE = { '🎟️ Лотерея Фортуны': 1, '🎟️ Розыгрыш': 1 }; // свои картинка в заголовке и фон
  // 2.01: стиль окон — body.skin-<id> (style.css). Примерка держится, пока открыто окно; закрыли — вернули купленный
  window.UiSkin = window.UiSkin || (() => {
    const IDS = ['eldmir', 'morgrat', 'aelion', 'obsidian'];
    let mine = null;
    const apply = (id) => { for (const k of IDS) document.body.classList.toggle('skin-' + k, k === id); };
    const S = { preview: null,
      set(id) { mine = IDS.includes(id) ? id : null; S.preview = null; apply(mine); },
      try(id) { S.preview = IDS.includes(id) ? id : null; apply(S.preview || mine); } };
    const sh = document.getElementById('sheet');
    if (sh) new MutationObserver(() => { if (S.preview && sh.classList.contains('hidden')) S.try(null); }).observe(sh, { attributes: true, attributeFilter: ['class'] });
    return S;
  })();
  function open(title, body, cls = '') {
    const em = Object.keys(TITLE_ART).find((e) => title.startsWith(e + ' '));
    if (NAV_TITLE[title]) $('sheetTitle').innerHTML = `<img class="place-ic" src="assets/ui/nav_${NAV_TITLE[title]}.webp" alt="">` + title.slice(title.indexOf(' ') + 1);
    else if (em) $('sheetTitle').innerHTML = placeImg(LOT_TITLE[title] ? 'lottery' : TITLE_ART[em]) + title.slice(em.length + 1).replace(/[<&]/g, '');
    else $('sheetTitle').textContent = title;
    // Нарисованный фон окна (assets/ui/bg_<имя>.webp) для арены, выживания и кузницы
    const bg = LOT_TITLE[title] ? [0, 'lottery'] : !NAV_TITLE[title] && Object.entries(PANEL_BG).find(([e]) => title.startsWith(e + ' '));
    $('sheet').querySelector('.sheet-card').className = 'sheet-card l2-panel ' + cls + (bg ? ' bg-' + bg[1] : '');
    const sb = $('sheetBody');
    sb.innerHTML = '';
    sb.append(body);
    $('sheet').classList.remove('hidden');
    if (window.Sfx) Sfx.play('open');
  }
  function close() { $('sheet').classList.add('hidden'); $('itemCard').classList.add('hidden'); }
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
  const soon = (text) => `<div class="tw-soon">${text}</div>`;
  let toastTm = 0;
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toastTm);
    toastTm = setTimeout(() => t.classList.add('hidden'), 2200);
  }
  const fmtLeft = (ms) => { if (ms <= 0) return 'завершается'; const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60; return d ? `${d} д ${h} ч` : h ? `${h} ч ${m} мин` : `${m} мин`; };

  // Вкладки: [[подпись, html | () => Node]]
  function tabs(list, initial = 0) {
    const box = document.createElement('div');
    const bar = document.createElement('div');
    bar.className = 'tw-tabs';
    const page = document.createElement('div');
    page.className = 'tw-page';
    const show = async (i) => {
      lastTabIdx = i;
      [...bar.children].forEach((b, k) => b.classList.toggle('on', k === i));
      const c = list[i][1];
      page.innerHTML = '';
      const v = typeof c === 'function' ? await c() : c;
      if (typeof v === 'string') page.innerHTML = v; else if (v) page.append(v);
    };
    list.forEach(([label], i) => {
      const b = document.createElement('button');
      b.className = 'tw-tab';
      b.textContent = label;
      b.onclick = () => show(i);
      bar.append(b);
    });
    box.append(bar, page);
    show(initial);
    return box;
  }
  const slots = (n) => `<div class="tw-slots">${'<i></i>'.repeat(n)}</div>`;

  // Покупка за Telegram Stars (в тестовом режиме DEV_PAYMENTS зачисляется сразу)
  // Покупка за Stars или TON (окно выбора — public/js/pay.js)
  const buyStars = (item, after) => Pay.buy(item, { onPaid: after, toast });

  // Строка товара/лота: ячейка предмета + текст + кнопка
  function row(it, title, sub, btnLabel, onBtn, disabled = false) {
    const r = el(`<div class="tw-ev"><div class="row-it"></div><div><b style="color:${it ? it.color : '#ffe9b0'}">${title}</b><small>${sub}</small></div>
      ${btnLabel ? `<button class="l2-btn" ${disabled ? 'disabled' : ''}>${btnLabel}</button>` : ''}</div>`).firstElementChild;
    if (it) { r.querySelector('.row-it').innerHTML = Bag.cell(it); r.querySelector('.row-it').onclick = () => Bag.card(it); }
    if (btnLabel) r.querySelector('.l2-btn').onclick = onBtn; // именно кнопка цены: тап по картинке предмета открывает карточку, а не покупает
    return r;
  }

  // ---------- Магазины ----------
  // Строка товара-материала: кнопки ×1 / ×5 / ×10 (с учётом дневного лимита)
  function matRow(o, kind, reload) {
    const m = o.mat;
    const r = el(`<div class="tw-ev"><div class="row-it">${Bag.cell(m)}</div><div><b style="color:${m.color}">${m.icon} ${m.name}</b>
      <small>${o.price} 💰 за шт.${o.left !== null ? ` · осталось сегодня ${o.left}` : ''}</small><small>${m.desc}</small></div><div class="btn-col"></div></div>`).firstElementChild;
    r.querySelector('.row-it').onclick = () => Bag.card(m, []);
    // Количество — ползунком (до 50, лимита на сегодня и того, на что хватает золота), покупка — одной кнопкой
    const col = r.querySelector('.btn-col');
    const max = Math.max(0, Math.min(50, o.left !== null ? o.left : 50, Math.floor((o.gold || 0) / o.price)));
    const qty = el(`<div class="qty"><div class="qty-row"><button class="qty-pm" data-d="-1">−</button><input type="range" min="1" max="${Math.max(1, max)}" value="1"><button class="qty-pm" data-d="1">+</button></div>
      <button class="l2-btn qty-buy"></button></div>`).firstElementChild;
    const rng = qty.querySelector('input'), buy = qty.querySelector('.qty-buy');
    const upd = () => { const n = +rng.value; buy.textContent = max ? `Купить ×${n} · ${(o.price * n).toLocaleString('ru-RU')} 💰` : o.sold ? 'Лимит на сегодня' : 'Не хватает золота'; };
    rng.oninput = upd;
    qty.querySelectorAll('.qty-pm').forEach((b) => { b.onclick = () => { rng.value = Math.min(max, Math.max(1, +rng.value + +b.dataset.d)); upd(); }; });
    rng.disabled = buy.disabled = o.sold || max < 1;
    buy.onclick = async () => { buy.disabled = true; const res = await Bag.act('buy', { kind, oid: o.oid, n: +rng.value }); toast(res.error || res.toast); reload(); };
    upd();
    col.append(qty);
    return r;
  }
  async function shopList(kind) {
    const r = await Bag.act('shop', { kind });
    const box = document.createElement('div');
    const reload = async () => { const nb = await shopList(kind); box.replaceWith(nb); };
    box.innerHTML = `<p class="sheet-hint">${TIER_LABEL[ctx.zone.tier]} · ${kind === 'alchemy' || kind === 'smith' ? 'товары не кончаются (кроме отмеченных)' : 'витрина обновляется каждый день'} · 💰 ${r.gold}</p>`;
    for (const o of r.offers || []) {
      const it = o.item;
      if (o.mat) { box.append(matRow({ ...o, gold: r.gold }, kind, reload)); continue; }
      box.append(row(it, it.name, `${it.rarName} · ${Object.entries(it.stats).map(([k, v]) => Bag.statLine(k, v)).join(', ')}`,
        o.sold ? 'Куплено' : `${o.price} 💰`, async () => { const res = await Bag.act('buy', { kind, oid: o.oid }); toast(res.error || res.toast); reload(); }, o.sold));
    }
    return box;
  }
  // Возврат сегодняшних покупок из лавок — золото назад полностью
  async function refundTab() {
    const r = await Bag.act('buys');
    const wrap = el('<p class="sheet-hint">Случайно купили? Сегодняшние покупки в лавках можно вернуть — золото вернётся полностью. Предмет должен быть в сумке, не надет и не усилен.</p>');
    if (!(r.buys || []).length) { wrap.insertAdjacentHTML('beforeend', '<div class="tw-soon">Сегодня вы ничего не покупали в лавках</div>'); return wrap; }
    for (const b of r.buys) {
      const it = b.item || b.mat;
      const t = new Date(b.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      const line = row(it, it ? `${it.name}${b.mat ? ` ×${b.n}` : ''}` : b.name || 'Покупка', `${t} · ${b.gold.toLocaleString('ru-RU')} 💰${b.ok ? '' : ` · ${b.why}`}`,
        `Вернуть · ${b.gold.toLocaleString('ru-RU')} 💰`, async () => { const res = await Bag.act('refund', { id: b.id }); toast(res.error || res.toast); wrap.replaceWith(await refundTab()); }, !b.ok);
      wrap.append(line);
    }
    return wrap;
  }
  async function shopPanel(kind, title, tab = 0) {
    const sellTab = async () => {
      const inv = await Bag.refresh();
      const box = el('<p class="sheet-hint">Продажа торговцу — тап по предмету. Дороже можно продать игрокам на рынке и аукционе.</p>');
      box.append(Bag.grid(inv.mats, (m) => Bag.card(m, Bag.matActions(m, () => shopPanel(kind, title))), { empty: 'Ресурсов нет', keepOrder: true }));
      return box;
    };
    // 13.12: лавка алхимика закрыта (на её месте Дом ремёсел) — зелья и эликсиры во вкладке «Припасы» лавки снаряжения
    const buyTabs = kind === 'equip' ? [['Снаряжение', () => shopList('equip')], ['🧪 Припасы', () => shopList('alchemy')]] : [['Купить', () => shopList(kind)]];
    open(title, tabs([...buyTabs, ['Продать', sellTab], ['Возврат', refundTab]], tab));
  }

  // ---------- Склад ----------
  async function warehousePanel() {
    await Pay.tonInfo(); // курс GRAM — для цен рядом со звёздами
    const inv = await Bag.refresh();
    const box = document.createElement('div');
    const move = async (it) => { const r = await Bag.act('store', { id: it.id }); toast(r.error || r.toast); warehousePanel(); };
    const bag = inv.items.filter((i) => i.loc !== 'wh' && !Bag.isEquipped(i)), wh = inv.items.filter((i) => i.loc === 'wh');
    box.innerHTML = `<p class="sheet-hint">Общий склад аккаунта · тап по предмету — перенести</p><div class="ic-sec"><img class="ui-ic" src="assets/ui/nav_bag.webp" alt=""> <span>Сумка</span> ${inv.items.filter((i) => i.loc !== 'wh').length} / ${inv.bagSize}</div>`;
    box.append(Bag.grid(bag, move, { empty: 'Сумка пуста' }));
    box.insertAdjacentHTML('beforeend', `<div class="ic-sec"><img class="ui-ic" src="assets/ui/place_warehouse.webp" alt=""> <span>Склад</span> ${wh.length} / ${inv.whSize}</div>`);
    // Улучшение склада: +50 ячеек за уровень
    const nx = inv.whNext;
    box.insertAdjacentHTML('beforeend', nx
      ? `<div class="tw-ev wh-up"><div><b>⬆️ Улучшить склад · ур. ${inv.whLvl} → ${inv.whLvl + 1}</b><small>+${nx.slots} ячеек (станет ${inv.whSize + nx.slots}) · ${nx.stars ? Pay.price(nx.stars) : `${nx.gold.toLocaleString('ru-RU')} 💰`}${nx.gems ? ` + ${nx.gems} 💎` : ''}</small></div><button class="l2-btn" id="whUp">${nx.stars ? Pay.price(nx.stars) : 'Улучшить'}</button></div>`
      : `<div class="tw-ev wh-up"><div><b>📦 Склад улучшен до максимума</b><small>Уровень ${inv.whLvl} из ${inv.whMax}</small></div></div>`);
    const up = box.querySelector('#whUp');
    if (up) up.onclick = async () => {
      if (nx.stars) { buyStars(nx.kind, warehousePanel); return; } // последние уровни склада — за Stars
      const r = await Bag.act('whUpgrade'); toast(r.error || r.toast); if (!r.error) warehousePanel();
    };
    box.append(Bag.grid(wh, move, { empty: 'Склад пуст' }));
    open('📦 Склад', box);
  }

  // ---------- Рунная мастерская ----------
  async function runesBody(weaponId) {
    const inv = await Bag.refresh();
    const weapons = inv.items.filter((i) => i.cat === 'weapon');
    const box = document.createElement('div');
    if (!weapons.length) { box.innerHTML = soon('Нет оружия — руны вставляются в оружие'); return box; }
    const reload = async (id) => box.replaceWith(await runesBody(id));
    const w = weapons.find((i) => i.id === weaponId) || weapons.find((i) => Bag.isEquipped(i)) || weapons[0];
    box.innerHTML = `<div class="rune-how"><b>Как вставить руну</b><p class="sheet-hint">Вставка и извлечение стоят золота (дороже для редких рун и миров выше), легендарные и мифические руны извлекаются ещё и за 💎. Каждое следующее извлечение за день дороже.</p><ol><li>Выберите оружие ниже (надетое уже выбрано)</li><li>Тапните руну в разделе «Руны в сумке» — она встанет в свободное гнездо</li><li>Тап по вставленной руне — извлечь её (${50 * w.tier} 💰)</li></ol><small>Гнёзд: обычное и редкое оружие — 1, эпическое и легендарное — 2, мифическое — 3. Руны есть во вкладке «Купить руны» и падают с монстров.</small></div><div class="ic-sec">Оружие</div>`;
    box.append(Bag.grid(weapons, (it) => reload(it.id), { selected: new Set([w.id]) }));
    box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Гнёзда «${w.name}»: ${w.runes.length} / ${w.sockets}</div>`);
    const sock = document.createElement('div');
    sock.className = 'merge-slots';
    sock.innerHTML = [...w.runes.map((r) => Bag.cell(r)), ...Array(Math.max(0, w.sockets - w.runes.length)).fill('<button class="it empty"><span>◇</span></button>')].join('');
    sock.onclick = async (e) => {
      const b = e.target.closest('.it');
      const idx = [...sock.children].indexOf(b);
      if (!b || idx < 0 || idx >= w.runes.length) return;
      const q = await Bag.act('unsocket', { weapon: w.id, idx, quote: 1 });
      if (!q.quote) return toast(q.error || 'Нет связи');
      if (!(await askGram(`Извлечь руну за ${q.quote.gold.toLocaleString('ru-RU')} 💰${q.quote.gems ? ` и ${q.quote.gems} 💎` : ''}?${q.quote.k > 1 ? `\nСегодня это ${q.quote.k}-е извлечение — цена ×${q.quote.k}.` : '\nКаждое следующее извлечение сегодня дороже.'}`))) return;
      const r = await Bag.act('unsocket', { weapon: w.id, idx }); toast(r.error || r.toast); reload(w.id);
    };
    box.append(sock);
    box.insertAdjacentHTML('beforeend', '<div class="ic-sec">Руны в сумке — тап, чтобы вставить</div>');
    box.append(Bag.grid(inv.items.filter((i) => i.cat === 'rune' && i.loc !== 'wh'), async (rn) => {
      const q = await Bag.act('socket', { weapon: w.id, rune: rn.id, quote: 1 });
      if (!q.quote) return toast(q.error || 'Нет связи');
      if (!(await askGram(`Вставить «${rn.name}» в «${w.name}» за ${q.quote.gold.toLocaleString('ru-RU')} 💰?\nИзвлечь руну потом будет дороже.`))) return;
      const r = await Bag.act('socket', { weapon: w.id, rune: rn.id }); toast(r.error || r.toast); reload(w.id);
    }, { empty: 'Рун нет — купите во вкладке «Купить руны» или выбейте с монстров' }));
    return box;
  }
  const runesPanel = (weaponId) => open('💠 Руны', tabs([['Вставить руну', () => runesBody(weaponId)], ['Купить руны', () => shopList('runes')]]));

  // ---------- Таверна (на месте рунной мастерской): контракты, слухи, кости, драка ----------
  const tav = (op, x = {}) => new Promise((res) => ctx.socket.emit('tavern', { op, ...x }, res));
  const fmtN = (n) => Math.round(n).toLocaleString('ru-RU');
  const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  async function tavernPanel(tab = 0) {
    const T = await tav('info');
    if (!T || T.error) return toast((T && T.error) || 'Нет связи');
    const again = (i) => tavernPanel(i);
    const done = (i) => (r) => { if (!r) return toast('Нет связи'); if (r.error) { if (window.Sfx) Sfx.play('error'); return toast(r.error); } if (r.toast) toast(r.toast); if (window.Sfx) Sfx.play('reward'); again(i); };
    // Контракты дня
    const cons = () => {
      const box = el(`<p class="sheet-hint">Трактирщик Бруно ищет охотников. 3 контракта в день, новые — после полуночи (МСК).</p>`);
      for (const c of T.contracts) {
        const row = el(`<div class="nb-step ${c.claimed ? 'done' : c.done ? 'ready' : ''}"><span class="nb-ic">${c.type === 'kill' ? '⚔️' : c.type === 'elite' ? '💠' : '⭐'}</span>
          <div class="nb-txt"><b>${c.text}</b><small>${c.prog} / ${c.goal} · награда: ${fmtN(c.reward.gold)} 💰${c.reward.mats.map((m) => `, ${m.icon} ${m.name} ×${m.n}`).join('')}${c.reward.bp ? ', 📜 чертёж' : ''}</small></div>
          ${c.claimed ? '<span class="ok">✓</span>' : c.done ? '<button class="l2-btn nb-go">Забрать</button>' : ''}</div>`).firstElementChild;
        const b = row.querySelector('button');
        if (b) b.onclick = async () => done(0)(await tav('claim', { id: c.id }));
        box.append(row);
      }
      return box;
    };
    // Слухи
    const rumors = () => {
      const box = el(`<p class="sheet-hint">Каждый час в одном из данжей каждого мира появляется именной монстр — сильнее обычного, с хорошей наградой. Где — знают только здесь.</p>`);
      for (const w of T.rumors) {
        const R = w.rumor;
        box.insertAdjacentHTML('beforeend', `<div class="tw-banner items"><b>${w.town}</b><small>${!R ? 'Пока тихо — заходите позже.' : R.by ? `${R.kind} «${R.name}» из данжа «${R.dg}» уже повержен. Новый слух — в начале следующего часа.` : R.alive ? `Говорят, в данже «${R.dg}» бродит ${R.kind} «${R.name}».` : 'Пока тихо — заходите позже.'}</small></div>`);
      }
      return box;
    };
    // Кости
    const dice = () => {
      const D = T.dice;
      const box = el(`<p class="sheet-hint">Два кубика, у кого больше — тот и выиграл. Только на золото. У вас: <b>${fmtN(T.gold)} 💰</b></p>
        <div class="ic-sec">Против трактирщика · выигрыш ×${D.keeperK}</div><div class="dice-row k"></div>
        <div class="ic-sec">Стол с игроком · победитель забирает банк (${100 - D.fee * 100}%)</div><div class="dice-row o"></div><div class="dice-tables"></div><div class="dice-res"></div>`);
      const show = (r) => { if (r && r.me) box.querySelector('.dice-res').innerHTML = `<div class="tw-banner ${r.win ? 'hero' : ''}"><b style="font-size:28px">${DIE[r.me[0]]}${DIE[r.me[1]]} : ${DIE[r.keeper[0]]}${DIE[r.keeper[1]]}</b><small></small></div>`, box.querySelector('.dice-res small').textContent = r.toast; };
      for (const v of D.stakes) {
        const b = el(`<button class="l2-btn">${fmtN(v)} 💰</button>`).firstElementChild;
        b.onclick = async () => { const r = await tav('diceKeeper', { stake: v }); if (!r || r.error) return toast((r && r.error) || 'Нет связи'); if (window.Sfx) Sfx.play(r.win ? 'reward' : 'click'); T.gold += r.delta; box.querySelector('.sheet-hint b').textContent = `${fmtN(T.gold)} 💰`; show(r); };
        box.querySelector('.dice-row.k').append(b);
      }
      const mine = D.tables.find((t) => t.mine);
      if (mine) { const b = el(`<button class="l2-btn wide">Убрать мой стол (${fmtN(mine.stake)} 💰)</button>`).firstElementChild; b.onclick = async () => done(2)(await tav('diceClose')); box.querySelector('.dice-row.o').append(b); }
      else for (const v of D.stakes) { const b = el(`<button class="l2-btn">Стол на ${fmtN(v)} 💰</button>`).firstElementChild; b.onclick = async () => done(2)(await tav('diceOpen', { stake: v })); box.querySelector('.dice-row.o').append(b); }
      const tl = box.querySelector('.dice-tables');
      for (const t of D.tables.filter((x) => !x.mine)) {
        const row = el(`<div class="top-row"><span>🎲</span><b class="notr"></b><em>${fmtN(t.stake)} 💰</em><button class="l2-btn">Сесть</button></div>`).firstElementChild;
        row.querySelector('b').textContent = t.name;
        row.querySelector('button').onclick = async () => { const r = await tav('diceJoin', { id: t.id }); if (!r || r.error) return toast((r && r.error) || 'Нет связи'); show(r); setTimeout(() => again(2), 2500); };
        tl.append(row);
      }
      if (!D.tables.some((x) => !x.mine)) tl.innerHTML = '<small>Свободных столов нет — откройте свой.</small>';
      return box;
    };
    // Драка
    const brawl = () => {
      const B = T.brawl, mine = B.list.find((c) => c.mine), lvl = (ctx.hero && ctx.hero.level) || 0;
      const box = el(`<div class="pass-head"><b>👊 Рейтинг драки ${B.me.r}</b><small>Победы ${B.me.w} · поражения ${B.me.l}</small></div>
        <p class="sheet-hint">Кулачный бой — сила героя не важна, у обоих ${B.hp} здоровья. Каждый ход выберите 2 места удара и 2 места защиты (${B.turnSec} с на ход). Голова ×${B.zk[0]}, грудь ×${B.zk[4]}, ноги ×${B.zk[6]}, руки ×${B.zk[2]}. Победителю — ставки обоих минус комиссия: золото ${B.goldFee * 100}%, GRAM ${B.fee * 100}%. Ничья — ставки возвращаются.</p>
        ${B.active ? '<button class="l2-btn wide br-back">👊 Вернуться в драку</button>' : ''}
        <div class="ic-sec">Вызвать на драку</div><div class="dice-row g"></div><div class="dice-row r"></div>
        <button class="l2-btn wide br-bot">🍺 Потренироваться с трактирщиком</button>
        <div class="ic-sec">Вызовы</div><div class="dice-tables"></div>`);
      const bb = box.querySelector('.br-back'); if (bb) bb.onclick = async () => { const v = await tav('brState'); if (v && !v.none) brawlView(v); };
      box.querySelector('.br-bot').onclick = async () => { const r = await tav('brBot'); if (r && r.error) toast(r.error); };
      if (mine) { const b = el(`<button class="l2-btn wide">Отменить вызов (${mine.stake})</button>`).firstElementChild; b.onclick = async () => done(3)(await tav('brCancel')); box.querySelector('.dice-row.g').append(b); }
      else {
        for (const v of B.gold) { const b = el(`<button class="l2-btn">${fmtN(v)} 💰</button>`).firstElementChild; b.onclick = async () => done(3)(await tav('brChallenge', { cur: 'gold', amt: v })); box.querySelector('.dice-row.g').append(b); }
        for (const v of B.gram) {
          const b = el(`<button class="l2-btn" ${lvl < B.gramLvl ? 'disabled' : ''}>${v} GRAM</button>`).firstElementChild;
          b.onclick = async () => { if (!(await askGram(`Вызвать на драку со ставкой ${v} GRAM?`))) return; done(3)(await tav('brChallenge', { cur: 'gram', amt: v })); };
          box.querySelector('.dice-row.r').append(b);
        }
        if (lvl < B.gramLvl) box.querySelector('.dice-row.r').insertAdjacentHTML('beforeend', `<small>Ставки GRAM — с ${B.gramLvl} уровня</small>`);
      }
      const tl = box.querySelector('.dice-tables');
      for (const c of B.list.filter((x) => !x.mine)) {
        const row = el(`<div class="top-row"><span>👊</span><b class="notr"></b><small>${c.rating}</small><em>${c.stake}</em><button class="l2-btn">Принять</button></div>`).firstElementChild;
        row.querySelector('b').textContent = c.name;
        row.querySelector('button').onclick = async () => { if (/GRAM/.test(c.stake) && !(await askGram(`Принять вызов со ставкой ${c.stake}?`))) return; const r = await tav('brAccept', { id: c.id }); if (r && r.error) toast(r.error); };
        tl.append(row);
      }
      if (!B.list.some((x) => !x.mine)) tl.innerHTML = '<small>Вызовов нет — бросьте свой.</small>';
      return box;
    };
    // Картинка раздела над содержимым вкладки (assets/ui/act_*.webp)
    const pic = (ic, fn) => async () => { const v = await fn(), w = document.createElement('div'); w.append(el(`<img class="tav-ic" src="assets/ui/act_${ic}.webp" alt="">`)); if (typeof v === 'string') w.insertAdjacentHTML('beforeend', v); else if (v) w.append(v); return w; };
    const LINES = ['Садись, путник! Кружка за счёт заведения — шучу, за твой.', 'Слышал свежий слух? Спроси — расскажу.', 'В драке сила не важна — важна смекалка.', 'Кости честные, клянусь бородой!'];
    const wrap = el(`<div class="tav-head"><img src="assets/ui/tavern_keeper.webp" alt=""><div><b>Трактирщик</b><small>${LINES[Math.floor(Math.random() * LINES.length)]}</small></div></div>`);
    const lotTab = () => { const b = el(`<p class="sheet-hint">Раз в неделю, воскресенье 19:00 МСК. Билеты — за игру, за золото и самоцветы; призы — золото, самоцветы, печати, Рамка Фортуны, GRAM и подарки Telegram.</p><button class="l2-btn wide">🎟️ Открыть лотерею</button>`); b.querySelector('button').onclick = () => lotteryPanel(0); return b; };
    wrap.append(tabs([['📋 Контракты', pic('contract', cons)], ['👂 Слухи', rumors], ['🎲 Кости', pic('dice', dice)], ['👊 Драка', pic('brawl', brawl)], ...((window.GameLinks || {}).lottery ? [['🎟️ Лотерея', lotTab]] : [])], tab));
    open('🍺 Таверна', wrap);
  }

  // ---------- Лотерея Фортуны (server/lottery.js): розыгрыш, мои призы, лавка Фортуны, проверка честности ----------
  const lot = (op, x = {}) => new Promise((res) => ctx.socket.emit('lottery', { op, ...x }, res));
  const SEEN_KEY = 'lotSeen';
  const hexBytes = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
  const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Проверка розыгрыша в браузере: SHA-256(число) = опубликованный отпечаток, номера призов = HMAC-SHA256(число, «неделя:i:попытка»)
  async function lotVerify(h) {
    const C = window.crypto && crypto.subtle; if (!C) return null;
    const key = hexBytes(h.seed), ok = toHex(await C.digest('SHA-256', new TextEncoder().encode(h.seed))) === h.commit; // отпечаток — от записи числа (64 знака), ключ HMAC — само число
    const k = await C.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    let bad = 0;
    for (let i = 0; i < h.prizes.length; i++) {
      const z = h.prizes[i];
      if (z.vk) { // супер-джекпот и питомец: номер = HMAC(число, «неделя:ключ:0») из своего пула
        const sg = toHex(await C.sign('HMAC', k, new TextEncoder().encode(`${h.id}:${z.vk}:0`)));
        if (Number(BigInt('0x' + sg.slice(0, 12)) % BigInt(z.vp)) + 1 !== z.vn) bad++;
        continue;
      }
      if (!z.num) continue;
      const total = z.main ? h.M : h.T;
      const sig = toHex(await C.sign('HMAC', k, new TextEncoder().encode(`${h.id}:${i}:${z.tr}`)));
      if (Number(BigInt('0x' + sig.slice(0, 12)) % BigInt(total)) + 1 !== z.num) bad++;
    }
    return { ok, bad };
  }
  // Картинка приза; нет файла — эмодзи
  const lotPic = (z) => (z.art ? `<img class="lot-pic" src="assets/${z.art}.webp" alt="${z.icon}" onerror="this.replaceWith(this.alt)">` : z.icon);
  async function lotteryPanel(tab = 0) {
    const L = await lot('view');
    if (!L || L.error) return toast((L && L.error) || 'Нет связи');
    if (!L.on) return toast('Лотерея Фортуны скоро откроется');
    const again = (i) => lotteryPanel(i);
    const done = (i) => (r) => { if (!r) return toast('Нет связи'); if (r.error) { if (window.Sfx) Sfx.play('error'); return toast(r.error); } if (r.toast) toast(r.toast); if (window.Sfx) Sfx.play('reward'); again(i); };
    const H = L.hist[0] || null;
    // Розыгрыш
    const main = () => {
      const unclaimed = L.my.filter((z) => !z.claimed && !z.lost).length;
      const box = el(`<div class="pass-head lot-head"><b>🎟️ Розыгрыш через <span class="lot-left"></span></b><small>Воскресенье, 19:00 МСК · участников ${L.players} · билетов ${fmtN(L.tickets)}</small></div>
        ${L.why ? `<div class="tw-banner items"><b>🔒 Пока без лотереи</b><small>${L.why[0].toUpperCase() + L.why.slice(1)}. Билеты начнут копиться, как только условие выполнится.</small></div>` : ''}
        ${unclaimed ? `<button class="l2-btn wide lot-go-my">🏆 Заберите выигрыш: ${unclaimed}</button>` : ''}
        <div class="tw-banner hero lot-fund"><b>Фонд недели: ${fmtN(L.fund.gold)} 💰${L.fund.gems ? ` · ${fmtN(L.fund.gems)} 💎` : ''}</b>
          <small>Наборов призов: ${L.sets}${L.nextSet ? ` · следующий набор через ${fmtN(L.nextSet)} билетов` : ' (максимум)'}</small>
          ${L.nextSet ? `<div class="lot-bar"><i style="width:${Math.round(100 * (1 - L.nextSet / L.cfg.setPer))}%"></i></div>` : ''}</div>
        <div class="ic-sec">Мои билеты</div>
        <div class="lot-mine"><div><img class="lot-ic" src="assets/ui/ic_lotTicket.webp" alt=""><b>${fmtN(L.mine.m)}</b><small>обычных</small></div><div><img class="lot-ic" src="assets/ui/ic_lotGem.webp" alt=""><b>${fmtN(L.mine.g)}</b><small>самоцветных</small></div><div><img class="lot-ic" src="assets/ui/ic_lotDust.webp" alt=""><b>${fmtN(L.dust)}</b><small>пыли удачи</small></div></div>
        <div class="lot-day"></div>
        <div class="ic-sec">Купить билеты</div>
        <p class="sheet-hint">Половина цены — в фонд недели, половина сгорает. Самоцветные билеты играют только на игровые призы и фонд самоцветов.<br>🐾 Только на самоцветные билеты: каждую неделю — шанс выиграть редкого питомца. Шанс небольшой: чем больше билетов, тем выше.<br>✨ За каждые 2 самоцветных билета — 1 пыль удачи, даже если выиграли приз.</p>
        <div class="dice-row lot-gold"></div><div class="dice-row lot-gem"></div>
        <div class="ic-sec">Призы недели</div><div class="lot-prizes"></div>
        ${L.lucky ? `<div class="tw-banner items has-art"><img class="tw-art" src="assets/ui/ic_lotClan.webp" alt=""><b>🍀 Клан удачи прошлой недели</b><small class="notr lot-lucky"></small></div>` : ''}
        <details class="lot-rules"><summary>Как получить билеты и правила</summary><small>
          • Билет дня в этом окне — ${L.day.n}, серия ${L.day.need} дней подряд — вдвое больше<br>
          • Монстры (иногда), полубосс — 2, босс данжа — 5, мировой босс — 30<br>
          • Задание дня — 10, волна выживания — 1, этаж башни — 3<br>
          • Друг по вашей ссылке дошёл до 10 уровня — 5<br>
          • За золото — до ${fmtN(L.buy.goldLeft + 0)} ещё на этой неделе; всего не больше ${fmtN(L.buy.cap)} обычных билетов в неделю<br>
          • С ${L.cfg.minLv} уровня, аккаунт старше ${L.cfg.ageDays} дней. Билеты личные, не передаются<br>
          • Каждый приз — случайному билету. Одному игроку — не больше ${L.cfg.perUser} призов и одного приза GRAM или подарка Telegram<br>
          • Приз нужно забрать за ${L.cfg.claimDays} дней — потом он переходит в следующий розыгрыш<br>
          • Без приза — 1 пыль удачи за каждые ${L.cfg.dustPer} билетов (лавка Фортуны)<br>
          • Клан удачи (кроме Академии героев): больше всего билетов у участников, у кого их ${L.cfg.clanMin}+ (нужно ${L.cfg.clanMembers} таких) — каждому из них ✨ и ларец</small></details>`);
      { const sjB = L.sj ? `<div class="tw-banner pass"><b>💎 Супер-джекпот${L.sj.boost > 1 ? ` · 🔥 шанс ×${L.sj.boost} до розыгрыша` : ''}</b><small>${L.sj.list.map((x) => `${x.amt} GRAM — 1 на ${fmtN(x.one)}`).join(' · ')} обычных билетов. Разыгрывается не каждую неделю, только по обычным билетам</small></div>` : ''; const f = box.querySelector('.lot-fund'); if (sjB && f) f.insertAdjacentHTML('afterend', sjB); }
      // Отсчёт
      const left = box.querySelector('.lot-left'), end = Date.now() + L.left;
      left.textContent = fmtLeft(L.left); // окно ещё не на экране — первый раз пишем сразу
      const tm = setInterval(() => { if (!document.body.contains(left)) return clearInterval(tm); left.textContent = fmtLeft(end - Date.now()); }, 30000);
      const go = box.querySelector('.lot-go-my'); if (go) go.onclick = () => again(1);
      if (L.lucky) box.querySelector('.lot-lucky').textContent = `[${L.lucky.tag}] ${L.lucky.name} · ${fmtN(L.lucky.n)} билетов, участников ${L.lucky.members}`;
      // Билет дня и серия
      const dd = box.querySelector('.lot-day'), dots = Array.from({ length: L.day.need }, (_, i) => `<i class="${i < Math.min(L.day.streak, L.day.need) ? 'on' : ''}"></i>`).join('');
      dd.innerHTML = `<div class="nb-step ${L.day.got ? 'done' : 'ready'}"><span class="nb-ic">🎟️</span><div class="nb-txt"><b>Билет дня${L.day.streak >= L.day.need ? ' ×2' : ''}</b><small>Серия: ${L.day.streak} из ${L.day.need}</small><div class="lot-dots">${dots}</div></div>${L.day.got ? '<span class="ok">✓</span>' : `<button class="l2-btn nb-go" ${L.why ? 'disabled' : ''}>Забрать</button>`}</div>`;
      const db = dd.querySelector('button'); if (db) db.onclick = async () => done(0)(await lot('day'));
      // Покупка
      for (const n of [1, 10, 50]) {
        const b = el(`<button class="l2-btn" ${L.why || n > L.buy.goldLeft ? 'disabled' : ''}>${n} 🎟️ · ${fmtN(n * L.buy.gold)} 💰</button>`).firstElementChild;
        b.onclick = async () => { if (n > 1 && !(await askGram(`Купить ${n} билетов за ${fmtN(n * L.buy.gold)} 💰?`))) return; done(0)(await lot('buy', { cur: 'gold', n })); };
        box.querySelector('.lot-gold').append(b);
      }
      for (const n of [1, 10]) {
        const b = el(`<button class="l2-btn" ${L.why || n > L.buy.gemLeft ? 'disabled' : ''}>${n} 💎🎟️ · ${n * L.buy.gem} 💎</button>`).firstElementChild;
        b.onclick = async () => { if (!(await askGram(`Купить ${n} самоцветных ${n === 1 ? 'билет' : 'билетов'} за ${n * L.buy.gem} 💎?\nОни играют только на игровые призы и фонд самоцветов.`))) return; done(0)(await lot('buy', { cur: 'gems', n })); };
        box.querySelector('.lot-gem').append(b);
      }
      box.querySelector('.lot-gem').insertAdjacentHTML('beforeend', `<small>За золото ещё ${fmtN(L.buy.goldLeft)} · за 💎 ещё ${L.buy.gemLeft} на этой неделе</small>`);
      // Призы
      box.querySelector('.lot-prizes').innerHTML = L.prizes.map((z) => `<div class="top-row"><span>${lotPic(z)}</span><b>${z.name}</b><em>×${z.n}</em>${z.main ? '<small>только обычные билеты</small>' : ''}</div>`).join('');
      return box;
    };
    // Мои призы и итог прошлого розыгрыша
    const mine = () => {
      const box = el(`<p class="sheet-hint">Приз нужно забрать за ${L.cfg.claimDays} дней — потом он перейдёт в следующий розыгрыш.</p><div class="lot-last"></div><div class="lot-my"></div>`);
      const last = L.last;
      if (last) {
        const rg = [last.rm && `№${fmtN(last.rm[0])}–${fmtN(last.rm[1])}`, last.rg && `💎 №${fmtN(last.rg[0])}–${fmtN(last.rg[1])}`].filter(Boolean).join(', ');
        box.querySelector('.lot-last').innerHTML = `<div class="tw-banner ${last.won ? 'hero' : 'items'}"><b>Прошлый розыгрыш: ${last.won ? `🏆 призов — ${last.won}` : 'без приза'}</b>
          <small>Ваши билеты: ${rg || '—'}${last.dust ? ` · +${last.dust} ✨ пыли удачи` : ''}${last.clan ? ' · 🍀 клан удачи' : ''}${last.near ? ` · билет №${fmtN(last.near.mine)} был в шаге от «${last.near.prize}» (выпал №${fmtN(last.near.win)})` : ''}</small></div>`;
      }
      const list = box.querySelector('.lot-my');
      if (!L.my.length) list.innerHTML = '<small>Пока призов нет. Удачи в воскресенье!</small>';
      for (const z of L.my) {
        const st = z.claimed ? (z.manual ? '⏳ отправит администратор' : '✓ получен') : z.lost ? '✗ срок вышел' : `забрать до ${new Date(z.until).toLocaleDateString('ru-RU')}`;
        const row = el(`<div class="nb-step ${z.claimed ? 'done' : z.lost ? '' : 'ready'}"><span class="nb-ic">${lotPic(z)}</span><div class="nb-txt"><b>${z.name}</b><small>Билет №${fmtN(z.num)} · ${st}</small></div>${!z.claimed && !z.lost ? '<button class="l2-btn nb-go">Забрать</button>' : ''}</div>`).firstElementChild;
        const b = row.querySelector('button');
        if (b) b.onclick = async () => { b.disabled = true; const r = await lot('claim', { id: z.id }); if (r && r.uiSkin !== undefined && window.UiSkin) UiSkin.set(r.uiSkin); done(1)(r); };
        list.append(row);
      }
      return box;
    };
    // Лавка Фортуны
    const shop = () => {
      const box = el(`<div class="pass-head lot-dust"><img class="lot-ic" src="assets/ui/ic_lotDust.webp" alt=""><b>✨ Пыль удачи: ${fmtN(L.dust)}</b><small>Без приза в розыгрыше — 1 пыль за каждые ${L.cfg.dustPer} билетов</small></div><div class="lot-shop"></div>`);
      for (const x of L.shop) {
        const row = el(`<div class="top-row"><span>${lotPic(x)}</span><b>${x.name}</b><button class="l2-btn" ${x.own || L.dust < x.price ? 'disabled' : ''}>${x.own ? '✓ есть' : `${x.price} ✨`}</button></div>`).firstElementChild;
        row.querySelector('button').onclick = async () => { if (!(await askGram(`Купить «${x.name}» за ${x.price} пыли удачи?`))) return; done(2)(await lot('shop', { id: x.id })); };
        box.querySelector('.lot-shop').append(row);
      }
      return box;
    };
    // Итоги и проверка честности
    const results = () => {
      const box = el(`<p class="sheet-hint">Ещё до розыгрыша мы публикуем отпечаток (SHA-256) секретного числа. После розыгрыша число открывается: по нему любой может пересчитать все выигрышные номера.</p>
        <div class="tw-banner items"><b>Отпечаток этой недели</b><small class="notr lot-hash">${L.commit}</small></div><div class="lot-hist"></div>`);
      const hb = box.querySelector('.lot-hist');
      if (!L.hist.length) hb.innerHTML = '<small>Розыгрышей ещё не было.</small>';
      L.hist.forEach((h, k) => {
        const won = h.prizes.filter((z) => z.who);
        const card = el(`<div class="tw-banner ${k ? 'items' : 'hero'}"><b>Розыгрыш ${new Date(h.at).toLocaleDateString('ru-RU')} · ${h.players} участников · ${fmtN(h.T)} билетов</b>
          <small>${won.length} из ${h.prizes.length} призов разыграно${h.lucky ? ` · клан удачи [${h.lucky.tag}]` : ''}</small><div class="lot-wins"></div>
          <small class="notr lot-hash">Число: ${h.seed}<br>Отпечаток: ${h.commit}</small><button class="l2-btn wide lot-ver">🔍 Проверить розыгрыш</button>${!k ? '<button class="l2-btn wide lot-play">▶️ Смотреть розыгрыш</button>' : ''}</div>`).firstElementChild;
        const W = card.querySelector('.lot-wins');
        for (const z of won.slice(0, 30)) { const r = el(`<div class="top-row"><span>${lotPic(z)}</span><b class="notr"></b><em>№${fmtN(z.num)}</em><small></small></div>`).firstElementChild; r.querySelector('b').textContent = z.who; r.querySelector('small').textContent = z.name; W.append(r); }
        card.querySelector('.lot-ver').onclick = async (e) => { const v = await lotVerify(h); e.target.textContent = !v ? 'Браузер не умеет проверять' : v.ok && !v.bad ? '✅ Всё сходится: отпечаток и все номера' : `❌ Не сходится (${v.ok ? '' : 'отпечаток, '}${v.bad} номеров)`; };
        const pl = card.querySelector('.lot-play'); if (pl) pl.onclick = () => lotShow(h);
        hb.append(card);
      });
      return box;
    };
    open('🎟️ Лотерея Фортуны', tabs([['🎟️ Розыгрыш', main], ['🏆 Мои призы', mine], ['✨ Лавка', shop], ['🔍 Итоги', results]], tab));
    // Живой розыгрыш: свежий итог (меньше суток) показываем один раз сам
    let seen = ''; try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* приватный режим */ }
    if (H && seen !== H.id && Date.now() - H.at < 864e5) { try { localStorage.setItem(SEEN_KEY, H.id); } catch { /* приватный режим */ } lotShow(H); }
  }
  // Анимация розыгрыша: барабан крутит номера, затем приз и победитель — по одному
  function lotShow(h) {
    const won = h.prizes.filter((z) => z.who);
    const box = el(`<div class="lot-show"><img class="lot-drum-art" src="assets/ui/lot_drum.webp" alt=""><div class="lot-drum notr">№ —</div><div class="lot-cur"></div><div class="lot-feed"></div><button class="l2-btn wide lot-skip">Показать всё</button><button class="l2-btn wide lot-back">🎟️ К лотерее</button></div>`);
    open('🎟️ Розыгрыш', box);
    const drum = box.querySelector('.lot-drum'), cur = box.querySelector('.lot-cur'), feed = box.querySelector('.lot-feed');
    let i = 0, stop = false;
    const add = (z) => { const r = el(`<div class="top-row"><span>${lotPic(z)}</span><b class="notr"></b><em>№${fmtN(z.num)}</em><small></small></div>`).firstElementChild; r.querySelector('b').textContent = z.who; r.querySelector('small').textContent = z.name; feed.prepend(r); };
    const next = () => {
      if (stop || !document.body.contains(box)) return;
      if (i >= won.length) { cur.innerHTML = `<b>🎉 Розыгрыш окончен</b>`; drum.textContent = `${won.length} призов`; return; }
      const z = won[i++]; cur.innerHTML = `<b>${lotPic(z)} ${z.name}</b>`;
      let n = 0; const T = i <= 3 ? 26 : 10;
      const spin = setInterval(() => {
        if (stop || !document.body.contains(box)) return clearInterval(spin);
        drum.textContent = `№ ${fmtN(1 + Math.floor(Math.random() * (z.main ? h.M : h.T)))}`;
        if (++n >= T) { clearInterval(spin); drum.textContent = `№ ${fmtN(z.num)}`; add(z); if (window.Sfx) Sfx.play(i <= 3 ? 'reward' : 'click'); setTimeout(next, i <= 3 ? 1400 : 500); }
      }, 70);
    };
    box.querySelector('.lot-back').onclick = () => { stop = true; lotteryPanel(1); };
    box.querySelector('.lot-skip').onclick = () => { stop = true; feed.innerHTML = ''; won.slice().reverse().forEach(add); cur.innerHTML = '<b>🎉 Розыгрыш окончен</b>'; drum.textContent = `${won.length} призов`; };
    if (!won.length) { cur.innerHTML = '<b>Призов не разыграно — переходят на следующую неделю</b>'; return; }
    next();
  }

  // Окно драки: обновляется по событию 'brawl' с сервера
  const ZN = ['Голова слева', 'Голова справа', 'Левая рука', 'Правая рука', 'Грудь слева', 'Грудь справа', 'Левая нога', 'Правая нога'];
  let brTm = 0, brSel = null, brId = null;
  function brawlView(v) {
    if (!v || v.none) return;
    if (brId !== v.id + ':' + v.turn) { brId = v.id + ':' + v.turn; brSel = { atk: [], def: [] }; }
    clearInterval(brTm);
    const hp = (x) => `<div class="br-hp"><b class="notr"></b><i style="width:${x.hp}%"></i><em>${x.hp}</em></div>`;
    const box = el(`<div class="br-fighters"><img src="assets/ui/brawl_human.webp" alt=""><span>VS</span><img src="assets/ui/brawl_orc.webp" alt=""></div><div class="br-top">${hp(v.me)}${hp(v.foe)}</div>
      <p class="sheet-hint">Ставка: ${v.stake} · ход ${v.turn} / ${v.max} · <b class="br-left"></b></p>
      <div class="br-last"></div><div class="br-grid"></div><div class="br-act"></div>`);
    const nm = box.querySelectorAll('.br-hp b'); nm[0].textContent = v.me.name; nm[1].textContent = v.foe.name;
    if (v.last) {
      const L = v.last, z = (a) => a.map((i) => ZN[i]).join(', ') || '—';
      box.querySelector('.br-last').innerHTML = `<div class="tw-banner items"><small>Вы ударили: ${z(L.me.atk)} → попали: ${z(L.me.hits)} (−${L.me.dmg})</small><small>Соперник ударил: ${z(L.foe.atk)} → попал: ${z(L.foe.hits)} (−${L.foe.dmg})</small></div>`;
    }
    const act = box.querySelector('.br-act');
    if (v.over) {
      act.innerHTML = `<div class="tw-banner ${v.over.win ? 'hero' : ''}"><b>${v.over.win === null ? '🤝 Ничья — ставки возвращены' : v.over.win ? '🏆 Победа!' : '💀 Поражение'}</b><small>${v.over.why || ''}${v.over.win && v.over.prize ? ` Выигрыш: ${v.over.prize}` : ''}</small></div><button class="l2-btn wide">🍺 В таверну</button>`;
      act.querySelector('button').onclick = () => tavernPanel(3);
      if (window.Sfx) Sfx.play(v.over.win ? 'reward' : 'click');
      open('🍺 Драка', box);
      return;
    }
    const grid = box.querySelector('.br-grid');
    const draw = () => {
      grid.innerHTML = '';
      ZN.forEach((n, i) => {
        const a = brSel.atk.includes(i), d = brSel.def.includes(i);
        const b = el(`<button class="l2-btn br-z ${a ? 'atk' : d ? 'def' : ''}" ${v.me.picked ? 'disabled' : ''}>${a ? '👊 ' : d ? '🛡️ ' : ''}${n}</button>`).firstElementChild;
        b.onclick = () => { // нажатие: пусто → удар → защита → пусто
          if (a) { brSel.atk = brSel.atk.filter((x) => x !== i); if (brSel.def.length < 2) brSel.def.push(i); }
          else if (d) brSel.def = brSel.def.filter((x) => x !== i);
          else if (brSel.atk.length < 2) brSel.atk.push(i); else if (brSel.def.length < 2) brSel.def.push(i);
          draw();
        };
        grid.append(b);
      });
      act.innerHTML = v.me.picked ? '<p class="sheet-hint">Ход сделан — ждём соперника…</p>'
        : `<p class="sheet-hint">Удар: ${brSel.atk.length}/2 · защита: ${brSel.def.length}/2 (нажимайте место: удар → защита → снять)</p><button class="l2-btn wide" ${brSel.atk.length === 2 && brSel.def.length === 2 ? '' : 'disabled'}>👊 Сделать ход</button><button class="l2-btn wide br-give">Сдаться</button>`;
      const go = act.querySelector('.l2-btn:not(.br-give)');
      if (go) go.onclick = async () => { const r = await tav('brPick', brSel); if (r && r.error) toast(r.error); };
      const gv = act.querySelector('.br-give');
      if (gv) gv.onclick = async () => { if (confirm('Сдаться? Ставка достанется сопернику.')) await tav('brLeave'); };
    };
    draw();
    const end = Date.now() + v.left, lb = box.querySelector('.br-left');
    const tick = () => { const t = Math.max(0, Math.ceil((end - Date.now()) / 1000)); lb.textContent = `${t} с`; lb.classList.toggle('warn', t <= 5); if (!document.body.contains(lb)) clearInterval(brTm); };
    tick(); brTm = setInterval(tick, 500);
    if (!document.querySelector('.br-grid') || $('sheet').classList.contains('hidden')) { if (window.Sfx) Sfx.play('open'); }
    open('🍺 Драка', box);
  }

  // ---------- Торговля за GRAM (server/trade.js) ----------
  // Суммы приходят в нано-GRAM; показываем до сотых
  const gfmt = (n) => (Number(n || 0) / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  const WEAR_RU = { weapon: 'Оружие', helm: 'Шлем', armor: 'Доспех', cloak: 'Плащ', gloves: 'Перчатки', belt: 'Пояс', boots: 'Сапоги', ring: 'Кольцо', amulet: 'Амулет', earring: 'Серьги', rune: 'Руны' };
  // Подтверждение траты GRAM (в Telegram — родное окно)
  const askGram = (text) => new Promise((res) => {
    const W = window.Telegram && Telegram.WebApp;
    if (W && W.showConfirm) { try { W.showConfirm(text, (ok) => res(!!ok)); return; } catch { /* старый Telegram */ } }
    res(window.confirm(text));
  });
  const balLine = (b) => `<div class="gram-bal"><b>💎 ${gfmt(b.total)} GRAM</b><button class="l2-btn" data-wallet="1">Кошелёк</button></div>`;
  const bindWallet = (box) => box.querySelectorAll('[data-wallet]').forEach((b) => { b.onclick = () => walletPanel(0); });

  // Рынок: полный каталог вещей игры от эпических за GRAM — любой слот, все руны, комплекты любого класса
  // Лимитированный тираж: мифические вещи с номером, пока не распроданы
  async function ltdPanel(id) {
    const r = await Bag.act('gmLtd', { id });
    if (r.error) return toast(r.error);
    const L = r.ltd;
    const box = el(`<div class="tw-banner pass"><b><img class="ui-ic" src="assets/ui/ic_limited.webp" alt=""> Тираж «${L.name}» · осталось ${L.left} из ${L.of}</b>
      ${(L.series || []).length > 1 ? `<div class="gram-cats">${L.series.map((x) => `<button class="l2-btn ${x.id === L.id ? 'on' : ''}" data-ltd="${x.id}">${x.name}<br><small>${x.left} из ${x.of}</small></button>`).join('')}</div>` : ''}
      <small>${L.rar === 'legendary' ? 'Легендарные' : 'Мифические'} вещи с номером #N/${L.of}: +10% ко всем свойствам. Больше никогда не появятся — после распродажи только у игроков в Торговом доме. Не больше ${L.perUser} в одни руки (у вас ${L.mine}). Вещь — под класс вашего героя, мир ${ROMAN[L.tier] || L.tier}.</small></div>`);
    box.prepend(el('<button class="l2-btn wide ghost">‹ Весь Рынок</button>'));
    box.querySelector('button').onclick = () => gramMarketPanel();
    box.querySelectorAll('[data-ltd]').forEach((b) => { b.onclick = () => ltdPanel(b.dataset.ltd); });
    for (const o of L.offers) box.append(row(o.item, o.item.name, `${L.rar === 'legendary' ? 'Легендарная' : 'Мифическая'} · тираж ${L.of}`, L.left > 0 ? `${gfmt(o.price)} GRAM` : 'Распродано', async () => {
      if (L.left <= 0) return toast('Тираж распродан — ищите в Торговом доме');
      if (!(await askGram(`Купить «${o.item.name}» за ${gfmt(o.price)} GRAM?`))) return;
      const res = await Bag.act('gmLtdBuy', { cat: o.cat, id: L.id });
      toast(res.error || res.toast);
      if (res.needGram) return walletPanel(0);
      ltdPanel(L.id);
    }, L.left <= 0));
    open('⭐ Лимитированный тираж', box);
  }
  async function gramMarketPanel(cat = 'weapon', cls = null) {
    if (cat === 'ltd') return ltdPanel();
    if (!Bag.inv || !Bag.inv()) await Bag.refresh(); // названия характеристик для бонусов комплекта
    const r = await Bag.act('gmShop', { cat, cls });
    if (r.error) return toast(r.error);
    const cats = { ltd: '<img class="ui-ic" src="assets/ui/ic_limited.webp" alt="">Тираж', set: 'Комплекты', ...WEAR_RU };
    const box = el(`${balLine(r.bal)}<p class="sheet-hint">Все вещи от эпических за GRAM или ⭐ — экипировка мира ${ROMAN[r.tier] || r.tier}. Выберите слот и класс героя или комплект и группу классов.<br>Основные свойства — как на карточке, дополнительные выпадают случайно при покупке. Отборные вещи (свойства +25% и одно дополнительное) — только в призыве снаряжения.</p>
      <div class="gram-cats">${Object.entries(cats).map(([k, n]) => `<button class="l2-btn ${k === r.cat ? 'on' : ''}" data-cat="${k}">${n}</button>`).join('')}</div>
      ${r.cat === 'set' && r.groups ? `<div class="gram-cats cls">${r.groups.map((g) => `<button class="l2-btn ${g.on ? 'on' : ''}" data-cls="${g.cls}">${g.name}${g.own ? ' · ваш' : ''}<br><small>${g.classes.join(', ')}</small></button>`).join('')}</div>` : r.cat !== 'rune' ? `<div class="gram-cats cls">${r.classes.map((c) => `<button class="l2-btn ${c.id === r.cls ? 'on' : ''}" data-cls="${c.id}"><img class="ui-ic" src="assets/ui/cls_${c.id}.webp" alt="">${c.name}${c.id === r.own ? ' · ваш' : ''}</button>`).join('')}</div>` : ''}
      ${r.set ? `<div class="tw-banner pass"><b>${r.set.name}</b><small>${r.set.bonus.map(([n, st]) => `${n} вещи: ${Object.entries(st).map(([k, v]) => (Bag.statLine ? Bag.statLine(k, v) : `${k} +${v}`)).join(', ')}`).join('<br>')}</small></div>` : ''}`);
    bindWallet(box);
    box.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => gramMarketPanel(b.dataset.cat, r.cls); });
    box.querySelectorAll('[data-cls]').forEach((b) => { b.onclick = () => gramMarketPanel(r.cat, b.dataset.cls); });
    if (!r.offers.length) box.insertAdjacentHTML('beforeend', soon('Для этого класса в этом слоте вещей нет'));
    for (const o of r.offers) {
      const extra = o.item.attrsN ? ` · +${o.item.attrsN[0]}${o.item.attrsN[1] !== o.item.attrsN[0] ? '–' + o.item.attrsN[1] : ''} случайн. свойств` : '';
      box.append(row(o.item, o.item.name, `${o.item.rarName}${o.set ? ' · комплект' : ''}${extra}`, o.stars ? `${gfmt(o.price)} GRAM · ${o.stars} ⭐` : `${gfmt(o.price)} GRAM`, async () => {
        // за ⭐ — общее окно оплаты (звёзды, баланс GRAM, кошелёк); вещь приходит в сумку после оплаты
        if (o.stars && window.Pay) return Pay.buy('gm', { bgId: `${o.key.split(':').join('.')}.${r.tier}`, toast, onPaid: () => gramMarketPanel(r.cat, r.cls) });
        if (!(await askGram(`Купить «${o.item.name}» за ${gfmt(o.price)} GRAM?`))) return;
        const res = await Bag.act('gmBuy', { key: o.key });
        toast(res.error || res.toast);
        if (res.needGram) return walletPanel(0);
        gramMarketPanel(r.cat, r.cls);
      }));
    }
    open('🏪 Рынок', box);
  }

  // Торговый дом: продажа между игроками за GRAM
  const TRADE_RAR = ['epic', 'legendary', 'ancient', 'mythic'];
  const tradableItem = (it) => TRADE_RAR.includes(it.rar) && (it.cat === 'rune' || Object.hasOwn(WEAR_RU, it.cat));
  async function tradeHousePanel(tab = 0) {
    const r = await Bag.act('th');
    if (r.error) return toast(r.error);
    const badge = (l) => (({ eternal: '💠', dragon: '🐉', archon: '⚜️', warden: '🛡️', magnate: '👑', merchant: '🟢' })[l.badge] || '').replace(/.+/, '$& ');
    const buyTab = () => {
      const fr = r.fair, fairTxt = fr ? (fr.today ? `<div class="tw-banner pass"><b>🎪 Сегодня Ярмарка!</b><small>Комиссия Торгового дома ${Math.round(fr.fee * 100)}%, Рынок −${fr.gmOff}%, заказы мастерам без комиссии — до полуночи по Москве</small></div>`
        : fr.next ? `<p class="sheet-hint">🎪 Ярмарка ${fr.next.slice(8, 10)}.${fr.next.slice(5, 7)}: комиссия ${Math.round(fr.fee * 100)}%, Рынок −${fr.gmOff}%, заказы мастерам без комиссии</p>` : '') : '';
      const box = el(`${fairTxt}${balLine(r.bal)}<p class="sheet-hint">${r.city ? `🏛️ Торговый дом города ${r.city}: здесь — лоты этого города, в других городах свои. ` : ''}Товары игроков за GRAM. Покупка — сразу с баланса, предмет приходит в сумку.</p>`);
      bindWallet(box);
      const lots = r.lots.filter((l) => !l.mine);
      if (!lots.length) box.insertAdjacentHTML('beforeend', soon('Лотов пока нет'));
      for (const l of lots) box.append(row(l.item, l.item.name, `${l.item.rarName || ''} · ${badge(l)}${l.seller}${histTxt(l.hist)}`, `${gfmt(l.price)} GRAM`, async () => {
        if (!(await askGram(`Купить «${l.item.name}» у ${l.seller} за ${gfmt(l.price)} GRAM?`))) return;
        const res = await Bag.act('thBuy', { id: l.id });
        toast(res.error || res.toast);
        if (res.needGram) return walletPanel(0);
        tradeHousePanel(0);
      }));
      return box;
    };
    const myTab = () => {
      const mine = r.lots.filter((l) => l.mine);
      const box = el(`<p class="sheet-hint">Ваши лоты ${mine.length} / ${r.slots} · комиссия ${Math.round(r.fee * 100)}% · деньги с продажи можно вывести через 3 дня.<br>Продаются вещи и руны от эпических (с заточкой и рунами — дороже) и ценные материалы. Цена — от половины до полутора цен Рынка.</p>
        ${r.orderSave && r.orderSave.fees > 0 ? `<div class="tw-banner pass"><b>💡 Комиссия за 30 дней: ${gfmt(r.orderSave.fees)} GRAM</b><small>С Орденом Купца вы сэкономили бы ${gfmt(r.orderSave.merchant)} GRAM, с Орденом Магната — ${gfmt(r.orderSave.magnate)} GRAM. Ордена — в GRAM-кошельке.</small></div>` : ''}`);
      for (const l of mine) box.append(row(l.item, l.item.name, `за ${gfmt(l.price)} GRAM · до ${new Date(l.until).toLocaleDateString('ru-RU')}${l.away ? ` · 🏛️ ${l.away}` : ''}`, 'Снять', async () => { const res = await Bag.act('thCancel', { id: l.id }); toast(res.error || res.toast); tradeHousePanel(1); }));
      const add = document.createElement('button');
      add.className = 'l2-btn wide'; add.textContent = '＋ Выставить предмет';
      add.onclick = () => Bag.pick('Что продаём?', tradableItem, async (it) => {
        const q = await Bag.act('thQuote', { id: it.id });
        if (q.error) return toast(q.error);
        gramPriceForm(it, it.name, q, (price) => Bag.act('thSell', { id: it.id, price }), () => tradeHousePanel(1));
      });
      const addM = document.createElement('button');
      addM.className = 'l2-btn wide'; addM.textContent = '＋ Выставить материалы';
      // Материалы: сначала — сколько штук выставить (не обязательно всю стопку), потом цена за весь лот
      const sellMat = async (m, n) => {
        const q = await Bag.act('thQuote', { mat: m.mat, n });
        if (q.error) return toast(q.error);
        gramPriceForm({ ...m, n }, `${m.name} ×${n}`, q, (price) => Bag.act('thSell', { mat: m.mat, n, price }), () => tradeHousePanel(1));
      };
      addM.onclick = () => pickMat((m) => {
        if (m.n <= 1) return sellMat(m, 1);
        // Количество — ползунком (как в лавке), кнопки «1 / ½ / Все» — быстрые значения
        const box = el(`<div class="tw-form"><div class="qty"><div class="qty-row"><button class="qty-pm" data-d="-1">−</button><input type="range" min="1" max="${m.n}" step="1" value="${m.n}"><button class="qty-pm" data-d="1">+</button></div></div></div>
          <div class="btn-row"><button class="l2-btn" data-q="1">1</button><button class="l2-btn" data-q="${Math.ceil(m.n / 2)}">½</button><button class="l2-btn" data-q="${m.n}">Все · ${m.n}</button></div>
          <p class="sheet-hint">Сколько штук выставить? У вас ${m.n}. Цену на следующем шаге укажете за весь лот.</p>
          <button class="l2-btn wide qty-go"></button>`);
        box.prepend(row(m, m.name, '', null));
        const rng = box.querySelector('input[type=range]'), go = box.querySelector('.qty-go');
        const upd = () => { go.textContent = `Выставить ×${rng.value} · дальше`; };
        rng.oninput = upd;
        box.querySelectorAll('.qty-pm').forEach((b) => { b.onclick = () => { rng.value = Math.min(m.n, Math.max(1, +rng.value + +b.dataset.d)); upd(); }; });
        box.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { rng.value = b.dataset.q; upd(); }; });
        go.onclick = () => sellMat(m, Math.min(m.n, Math.max(1, Math.floor(+rng.value))));
        upd();
        open('Сколько продаём?', box);
      });
      box.append(add, addM);
      return box;
    };
    // Заявки на покупку: чужие — «Продать», свои — «Снять» и «＋ Новая заявка»
    const bidRow = (b, label, on) => row(b.item || null, `${b.item ? '' : '<img class="ui-ic" src="assets/ui/ic_bids.webp" alt=""> '}${b.name}${b.mat ? ' ×' + b.n : ''}`, `${gfmt(b.price)} GRAM за шт. · ${b.buyer}${histTxt(b.hist)}`, label, on);
    const bidsTab = () => {
      const box = el(`${balLine(r.bal)}<p class="sheet-hint"><img class="ui-ic" src="assets/ui/ic_bids.webp" alt=""> Игроки заранее заморозили GRAM и ждут товар. Есть подходящая вещь или материалы — продайте сразу, оплата придёт мгновенно (к выводу через 3 дня), комиссия как у лотов.</p>`);
      bindWallet(box);
      const list = r.bids.filter((b) => !b.mine);
      if (!list.length) box.insertAdjacentHTML('beforeend', soon('Заявок пока нет'));
      for (const b of list) box.append(bidRow(b, 'Продать', async () => {
        if (b.mat) {
          const inv = await Bag.refresh(), have = ((inv.mats || []).find((m) => m.mat === b.mat) || {}).n || 0;
          if (!have) return toast('У вас нет этого материала');
          const n = Math.min(have, b.n);
          if (!confirm(`Продать ${b.name} ×${n} за ${gfmt(b.price * n)} GRAM?`)) return;
          const res = await Bag.act('thFill', { id: b.id, n }); toast(res.error || res.toast); tradeHousePanel(2);
        } else {
          Bag.pick('Какую вещь отдать?', (it) => it.cat === b.cat && it.rar === b.rar && (it.tier || 1) === b.tier && !!it.set === b.set, async (it) => {
            if (!confirm(`Продать «${it.name}» за ${gfmt(b.price)} GRAM?`)) return;
            const res = await Bag.act('thFill', { id: b.id, item: it.id }); toast(res.error || res.toast); tradeHousePanel(2);
          });
        }
      }));
      return box;
    };
    const myBidsTab = () => {
      const mine = r.bids.filter((b) => b.mine);
      const box = el(`<p class="sheet-hint">Ваши заявки ${mine.length} / ${r.slots}. GRAM замораживаются сразу; снятая или истёкшая заявка (${r.bidDays} дн.) возвращает их на баланс.</p>`);
      for (const b of mine) box.append(bidRow(b, 'Снять', async () => { const res = await Bag.act('thBidCancel', { id: b.id }); toast(res.error || res.toast); tradeHousePanel(3); }));
      const add = document.createElement('button');
      add.className = 'l2-btn wide'; add.textContent = '＋ Новая заявка';
      add.onclick = () => bidForm(r, () => tradeHousePanel(3));
      box.append(add);
      return box;
    };
    open('🏛️ Торговый дом', tabs([['Купить', buyTab], ['Мои лоты', myTab], ['Заявки', bidsTab], ['Мои заявки', myBidsTab]], tab));
  }
  const histTxt = (h) => (h && h.avg7 ? ` · ср. 7 дн. ${gfmt(h.avg7)}` : h && h.last ? ` · посл. ${gfmt(h.last)}` : '');
  // Форма заявки: материал или вещь (слот, редкость, мир, комплект), количество, цена за штуку (в пределах)
  function bidForm(r, done, preset) {
    const RAR = { epic: 'Эпическая', legendary: 'Легендарная', ancient: 'Древняя', mythic: 'Мифическая', eternal: 'Вечная' };
    const box = el(`<div class="tw-form"><select data-k="kind"><option value="mat">Материалы</option><option value="item">Вещь</option></select></div>
      <div class="tw-form" data-show="mat"><select data-k="mat">${r.mats.map((m) => `<option value="${m.id}">${m.icon} ${m.name}</option>`).join('')}</select><input data-k="n" type="number" min="1" max="999" value="1" placeholder="Сколько"></div>
      <div class="tw-form" data-show="item" style="display:none"><select data-k="cat">${r.slotsList.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select>
        <select data-k="rar">${Object.entries(RAR).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <select data-k="tier"><option value="1">Мир I</option><option value="2">Мир II</option><option value="3">Мир III</option></select>
        <label class="switch"><input data-k="set" type="checkbox"> Вещь комплекта</label></div>
      <p class="sheet-hint" data-k="bounds">…</p>
      <div class="tw-form"><input data-k="price" type="number" step="0.01" inputmode="decimal" placeholder="Цена за штуку, GRAM"></div>
      <button class="l2-btn wide">Создать заявку</button>`);
    const q = (k) => box.querySelector(`[data-k="${k}"]`);
    const data = () => (q('kind').value === 'mat' ? { mat: q('mat').value, n: Number(q('n').value) || 1 } : { cat: q('cat').value, rar: q('rar').value, tier: Number(q('tier').value), set: q('set').checked });
    const upd = async () => {
      box.querySelectorAll('[data-show]').forEach((e) => { e.style.display = e.dataset.show === q('kind').value ? '' : 'none'; });
      const b = await Bag.act('thBidQuote', data());
      q('bounds').textContent = b.error ? b.error : `Цена за штуку: от ${gfmt(b.min)} до ${gfmt(b.max)} GRAM. GRAM замораживаются сразу, комиссию платит продавец.`;
      if (!b.error && !q('price').value) q('price').value = (Math.ceil(b.min / 1e7) / 100).toFixed(2);
    };
    box.querySelectorAll('select, input[type="checkbox"]').forEach((e) => { e.onchange = () => { q('price').value = ''; upd(); }; });
    box.querySelector('button.l2-btn.wide').onclick = async () => {
      const res = await Bag.act('thBid', { ...data(), price: Number(q('price').value) });
      toast(res.error || res.toast);
      if (res.needGram) return walletPanel(0);
      if (!res.error) done();
    };
    open('📜 Заявка на покупку', box);
    if (preset && preset.mat) { q('mat').value = preset.mat; q('n').value = preset.n || 1; } // 31.12: из кузницы — сразу нужный материал
    upd();
  }
  function gramPriceForm(it, name, q, submit, done) {
    const min = q.min / 1e9, max = q.max / 1e9;
    const box = el(`<div class="tw-form"><input type="number" min="${min}" max="${max}" step="0.01" inputmode="decimal" value="${(Math.ceil(min * 1.5 * 100) / 100).toFixed(2)}"></div>
      <p class="sheet-hint">Цена в GRAM: от ${gfmt(q.min)} до ${gfmt(q.max)}. После продажи вы получите цену минус комиссию.${q.market ? `<br>На Рынке такая вещь стоит ${gfmt(q.market)} GRAM — дешевле Рынка продаётся быстрее.` : ''}${q.tip ? (() => { const t = q.tip, h = t.hist, per = q.n > 1 ? ' за шт.' : '';
        return `<br>📊 ${h && h.avg7 ? `За 7 дней покупали в среднем по ${gfmt(h.avg7)} GRAM${per} (${h.n7} сделок)` : h && h.last ? `Последняя сделка — ${gfmt(h.last)} GRAM${per}` : 'Таких сделок ещё не было'}${t.onSale ? ` · сейчас выставлено ${t.onSale}, дешевле всех — ${gfmt(t.cheapest)}${per}` : ' · сейчас никто не продаёт'}`; })() : ''}</p><button class="l2-btn wide">Выставить</button>`);
    box.prepend(row(it.cat ? it : it, name, it.rarName || '', null));
    box.querySelector('button.l2-btn.wide').onclick = async () => {
      const res = await submit(Number(box.querySelector('input').value));
      toast(res.error || res.toast);
      if (!res.error) done();
    };
    open('Цена в GRAM', box);
  }

  // GRAM-кошелёк: баланс, пополнение, вывод, торговые ордена, история
  async function walletPanel(tab = 0) {
    const r = await Bag.act('gramInfo');
    if (r.error) return toast(r.error);
    const g = r.gram;
    const balTab = () => {
      const box = el(`<div class="spin-wallet">
          <div><b>${gfmt(g.total)}</b><span>💎 GRAM всего</span></div>
          <div><b>${gfmt(g.dep)}</b><span>пополнено — только в игре</span></div>
          <div class="${g.free ? 'ok' : ''}"><b>${gfmt(g.free)}</b><span>с продаж — к выводу</span></div>
          <div><b>${gfmt(g.hold)}</b><span>удерживается${g.next ? ' до ' + new Date(g.next).toLocaleDateString('ru-RU') : ''}</span></div>
        </div>
        <p class="sheet-hint">Пополнение — переводом GRAM с вашего кошелька. Пополненные GRAM тратятся на Рынке и в Торговом доме; вывести можно только деньги с продаж — через ${g.holdDays} дня после продажи.</p>
        <div class="gram-cats">${[1, 5, 10, 25].map((v) => `<button class="l2-btn" data-dep="${v}">+${v} GRAM</button>`).join('')}</div>
        <div class="tw-form"><input type="number" min="${g.depMin}" step="0.1" inputmode="decimal" placeholder="Своя сумма, GRAM"></div>
        <button class="l2-btn wide" data-dep="custom">Пополнить</button>
        <button class="l2-btn wide" data-manual="1">Перевести вручную (адрес и комментарий)</button>`);
      const dep = async (v) => {
        if (!(v >= g.depMin)) return toast(`Минимум ${g.depMin} GRAM`);
        await Pay.deposit(v, { toast, onDone: () => walletPanel(0) });
      };
      box.querySelectorAll('[data-dep]').forEach((b) => { b.onclick = () => dep(b.dataset.dep === 'custom' ? Number(box.querySelector('input').value) : Number(b.dataset.dep)); });
      box.querySelector('[data-manual]').onclick = async () => {
        const d = await Pay.depositInfo();
        if (d.error) return toast(d.error);
        const m = el(`<p class="sheet-hint">Переведите любую сумму GRAM на адрес игры <b>с этим комментарием</b> — она зачислится на ваш баланс (обычно в течение нескольких минут). Без комментария перевод не найти!</p>
          <div class="tw-ev"><div><b>Адрес</b><small class="sel">${d.address}</small></div><button class="l2-btn" data-c="${d.address}">Копировать</button></div>
          <div class="tw-ev"><div><b>Комментарий</b><small class="sel">${d.comment}</small></div><button class="l2-btn" data-c="${d.comment}">Копировать</button></div>`);
        m.querySelectorAll('[data-c]').forEach((b) => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.c); toast('Скопировано'); } catch { toast(b.dataset.c); } }; });
        open('Пополнение вручную', m);
      };
      return box;
    };
    const wdTab = () => {
      const okLv = g.level >= g.wLevel, okAge = g.ageDays >= g.wAgeDays, okSum = g.free >= g.wMin;
      const req = (ok, t) => `<li class="${ok ? 'ok' : 'bad'}">${ok ? '✅' : '⛔'} ${t}</li>`;
      const box = el(`<ul class="gram-req">${req(okLv, `Герой ${g.wLevel}+ уровня (у вас ${g.level})`)}${req(okAge, `Аккаунту ${g.wAgeDays}+ дней (вам ${g.ageDays})`)}${req(okSum, `К выводу не меньше ${gfmt(g.wMin)} GRAM (у вас ${gfmt(g.free)})`)}</ul>
        ${g.nb ? `<p class="sheet-hint">🎁 Бонус новичка (${gfmt(g.nb)} GRAM) — один на человека: при выводе он закрепится за этим кошельком. Если кошелёк уже получал бонус с другого аккаунта — бонус спишется, остальные GRAM останутся.</p>` : ''}
        <p class="sheet-hint">Комиссия вывода ${Math.round(g.wFee * 100)}%. Выплаты — вручную, ежедневно с 20:00 до 24:00 МСК. Одна заявка за раз.</p>
        <p class="sheet-hint">⚠️ Только личный кошелёк — Tonkeeper, MyTonWallet, Wallet в Telegram. Не указывайте адрес биржи: без комментария (memo) биржа не зачислит перевод и деньги потеряются.</p>
        <div class="tw-form"><input class="amt" type="number" min="${g.wMin / 1e9}" max="${g.free / 1e9}" step="0.01" inputmode="decimal" value="${(Math.floor(g.free / 1e7) / 100).toFixed(2)}" placeholder="Сумма, GRAM">
          <input class="addr" type="text" placeholder="Адрес кошелька (UQ… / EQ…)" value="${g.wallet || ''}"></div>
        <small class="gram-net"></small>
        <button class="l2-btn wide" data-w="1" ${okLv && okAge && okSum ? '' : 'disabled'}>Подать заявку на вывод</button>
        <div class="ic-sec">Мои заявки</div>`);
      const amt = box.querySelector('.amt'), net = box.querySelector('.gram-net');
      const upd = () => { const a = Number(amt.value) || 0; net.textContent = `Вы получите: ${(a * (1 - g.wFee)).toFixed(2)} GRAM (комиссия ${(a * g.wFee).toFixed(2)})`; };
      amt.oninput = upd; upd();
      if (!g.wallet) Pay.walletAddress().then((a) => { if (a && !box.querySelector('.addr').value) box.querySelector('.addr').value = a; }).catch(() => {});
      box.querySelector('[data-w]').onclick = async () => {
        const a = Number(amt.value), addr = box.querySelector('.addr').value.trim();
        if (!(await askGram(`Вывести ${a} GRAM на ${addr.slice(0, 6)}…${addr.slice(-4)}? Комиссия ${Math.round(g.wFee * 100)}%.`))) return;
        const res = await Bag.act('gramWithdraw', { amount: a, address: addr });
        toast(res.error || res.toast);
        if (!res.error) walletPanel(1);
      };
      const ST = { wait: '⏳ ждёт выплаты', paid: '✅ выплачено', rejected: '↩ отклонено' };
      for (const w of g.wd) box.insertAdjacentHTML('beforeend', `<div class="tw-ev"><div><b>№${w.id} · ${gfmt(w.net)} GRAM</b><small>${new Date(w.at).toLocaleString('ru-RU')} · ${ST[w.status] || w.status}${w.reason ? ': ' + w.reason : ''}</small></div></div>`);
      if (!g.wd.length) box.insertAdjacentHTML('beforeend', soon('Заявок пока нет'));
      return box;
    };
    const ordTab = () => {
      const box = el(`<p class="sheet-hint">Торговые ордена — высшие ступени сезонных орденов, после Ордена Чемпиона. В цену уже входят все предыдущие ордена (Бронзовый, Серебряный, Золотой и Чемпиона) со всеми их наградами и бонусами; если часть уже куплена — доплачиваете только разницу. Действуют до конца сезона, а купленные за 7 дней до конца — и весь следующий сезон.${g.order ? `<br><b class="ok">Активен: ${g.order.icon} ${g.order.name}${g.order.until ? ' до ' + new Date(g.order.until).toLocaleDateString('ru-RU') : ''}</b>` : ''}</p>`);
      for (const o of g.orders) box.insertAdjacentHTML('beforeend', `<div class="tw-banner pass"><b>${orderIc(o, 'sm')} ${o.name}</b><ul class="gram-perks">${o.perks.map((x) => `<li>${x}</li>`).join('')}</ul>
        ${o.owned ? '<small class="ok">Уже открыт в этом сезоне</small>' : `<button class="l2-btn" data-buy="${o.kind}">${o.cost < o.price ? `Доплатить ${o.cost} ⭐` : `${o.cost} ⭐`} / ${o.gram} GRAM</button>`}</div>`);
      box.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => buyStars(b.dataset.buy, () => walletPanel(2)); });
      box.append(el('<button class="l2-btn wide" data-pass="1">Все сезонные ордена и награды</button>'));
      box.querySelector('[data-pass]').onclick = () => passPanel();
      return box;
    };
    const KIND = { deposit: 'Пополнение', shop: 'Рынок', buy: 'Покупка', sale: 'Продажа', fee: 'Комиссия', withdraw: 'Вывод', payout: 'Выплата', refund: 'Возврат', admin: 'Администрация' };
    const logTab = () => {
      const box = el('');
      for (const e of g.log) box.insertAdjacentHTML('beforeend', `<div class="tw-ev"><div><b>${KIND[e.kind] || e.kind}${e.a ? ` · ${e.a > 0 ? '+' : ''}${gfmt(e.a)} GRAM` : ''}</b><small>${new Date(e.t).toLocaleString('ru-RU')} · ${e.text}</small></div></div>`);
      if (!g.log.length) box.innerHTML = soon('Операций пока нет');
      return box;
    };
    open('💎 GRAM-кошелёк', tabs([['Баланс', balTab], ['Вывод', wdTab], ['Ордена', ordTab], ['История', logTab]], tab));
  }

  // Выбор материала для продажи
  async function pickMat(onPick) {
    const inv = await Bag.refresh();
    const box = el('<p class="sheet-hint">Какие материалы продаём? В Торговом доме продаются ценные: сердца, свитки мастера и выше, чертежи, камни удачи, пыль, кристаллы, ларцы и великие эликсиры.</p>');
    box.append(Bag.grid(inv.mats, onPick, { empty: 'Ресурсов нет', keepOrder: true }));
    open('Что продаём?', box);
  }


  // ---------- Призыв ----------
  async function gachaPanel() {
    await Pay.tonInfo(); // курс GRAM — для цен рядом со звёздами
    const inv = await Bag.refresh();
    const box = el(`<p class="sheet-hint">Алтарь призыва · ${ctx.zone.name}</p>
      <div class="spin-wallet">
        <div><b>${inv.heroSpins || 0}</b><span>🔮 печати героев</span></div>
        <div><b>${inv.itemSpins}</b><span>🎁 печати снаряжения</span></div>
        <div class="${inv.freeItemSpins ? 'ok' : ''}"><b>${inv.freeItemSpins}</b><span>бесплатно сегодня</span></div>
        <div><b>${inv.gems}</b><span>💎 самоцветы · 170 = призыв</span></div>
      </div>
      <div class="tw-banner hero"><b>🔮 Призыв героев</b><small>Избранный недели и Зал героев · мифический герой гарантирован не позже 80-го призыва</small><button class="l2-btn" id="twHeroSpin">Открыть призыв</button></div>
      <div class="tw-banner items"><b>🎁 Призыв снаряжения</b>
        <small><b class="ok">Всё — для мира, где вы открываете печать</b><br>
        Чаще всего — ресурсы данжей, руда и эссенция мира (и 30% — ядро мира) · 25% — чертёж младшей редкости мира (в III–IV мире — ларец странника)<br>
        3% и гарант — чертёж старшей редкости мира (I — редкий, II — легендарный, III — древний, IV — мифический) · 0,4% — чертёж следующего мира<br>
        Комплект недели: <b>${inv.gearBanner.name}</b> — половина чертежей старшей редкости и лучше · эпический и выше — не реже раза в 10 призывов<br>
        Гарант чертежа старшей редкости: <b>${inv.pity} / ${inv.pityMax}</b></small>
        <div class="btn-row"><button class="l2-btn" data-n="1">Призвать ×1</button><button class="l2-btn" data-n="10">×10</button></div>
        <div class="btn-row"><button class="l2-btn" data-buy="ispin">+1 · ${Pay.price(Pay.prices().ispin || 23)}</button><button class="l2-btn" data-buy="ispin10">+10 · ${Pay.price(Pay.prices().ispin10 || 203)}</button></div></div>`);
    box.querySelector('#twHeroSpin').onclick = () => ctx.onGacha();
    box.querySelectorAll('[data-n]').forEach((b) => { b.onclick = async () => {
      const r = await Bag.act('itemSpin', { n: +b.dataset.n });
      if (r.error) return toast(r.needPayment ? 'Нет круток — купите за Stars' : r.error);
      const res = el(`<p class="sheet-hint">Результат призыва: всё в сумке, ковка — в кузнице</p>`);
      res.append(Bag.grid(r.results, (it) => Bag.card(it)));
      // Карты лежат рубашкой вверх и переворачиваются от худшей к лучшей; перед легендарной — пауза и вспышка
      const RO = Bag.inv().rarOrder;
      const cells = [...res.querySelectorAll('.it')].map((c) => ({ c, it: r.results.find((x) => x.id === c.dataset.id) }));
      cells.forEach(({ c, it }) => { c.classList.add('face'); c.style.setProperty('--rc', it.color); if (it.dupe) c.insertAdjacentHTML('beforeend', '<u>⇧</u>'); });
      let t = 250;
      cells.slice().reverse().sort((a, b) => RO.indexOf(a.it.rar) - RO.indexOf(b.it.rar)).forEach(({ c, it }) => {
        const high = RO.indexOf(it.rar) >= RO.indexOf('legendary');
        if (high) { setTimeout(() => c.classList.add('tease'), t); t += 900; }
        setTimeout(() => { c.classList.remove('face', 'tease'); c.classList.add('flip', high ? 'flip-high' : 'flip-low'); }, t);
        t += high ? 500 : 110;
      });
      const again = document.createElement('button'); again.className = 'l2-btn wide'; again.textContent = 'Назад к алтарю'; again.onclick = gachaPanel;
      res.append(again);
      open('🎁 Призыв снаряжения', res);
    }; });
    box.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => buyStars(b.dataset.buy, gachaPanel); });
    open('🎰 Алтарь призыва', box);
  }

  // ---------- Батл-пасс ----------
  const rwText = (r) => (r.t ? r.t : r.gold ? `💰 ${r.gold}` : r.gems ? `💎 ${r.gems}` : r.heroSpins ? `🔮 печать призыва ×${r.heroSpins}` : r.itemSpins ? `🎁 печать снаряжения ×${r.itemSpins}` : r.item ? `🎁 ${{ rare: 'редкий', epic: 'эпический', legendary: 'легендарный', mythic: 'мифический' }[r.item]} предмет` : '');
  async function passPanel() {
    await Pay.tonInfo(); // курс GRAM — для цен рядом со звёздами
    const { pass: ps } = await Bag.act('pass');
    const cur = ps.tiers.find((t) => t.tier === ps.tier);
    const box = el(`<div class="pass-head"><b>Сезон · уровень ${ps.level} / ${ps.rewards.length}</b>
      <div class="tw-prog"><i style="width:${(ps.xp % ps.xpPerLevel) / ps.xpPerLevel * 100}%"></i><em>${ps.xp % ps.xpPerLevel} / ${ps.xpPerLevel} XP пропуска</em></div>
      <small>Опыт пропуска: монстры, боссы, волны выживания, арена, призывы · сезон закончится через ${fmtLeft(ps.ends - Date.now())}</small>
      <small class="ok">${cur ? `${orderIc(cur, 'sm')} ${cur.name} активен` : `${orderIc(ps.freeOrder, 'sm')} ${ps.freeOrder.name} активен`}</small>
      ${cur ? '' : '<small>Платные ордена открывают премиум-награды и бонусы на весь сезон. Каждый следующий включает всё из предыдущих.</small>'}
      ${ps.carry ? '<small class="ok">🎁 До конца сезона меньше 7 дней: купленный сейчас орден действует и весь следующий сезон</small>' : '<small>Орден, купленный за 7 дней до конца сезона, действует и весь следующий сезон</small>'}</div>
      <div class="orders"><div class="order o-free own">
        <div class="order-h"><span class="order-ic">${orderIc(ps.freeOrder)}</span><b>${ps.freeOrder.name}</b></div>
        <ul>${ps.freeOrder.perks.map((p) => `<li>${p}</li>`).join('')}</ul>
        <span class="order-ok">✓ Бесплатно для всех игроков</span>
      </div>${ps.tiers.map((t) => `<div class="order o-${t.id} ${t.owned ? 'own' : ''}">
        <div class="order-h"><span class="order-ic">${orderIc(t)}</span><b>${t.name}</b></div>
        <ul><li class="inc">Всё из «${t.tier > 1 ? ps.tiers[t.tier - 2].name : ps.freeOrder.name}»</li>${t.perks.map((p) => `<li>${p}</li>`).join('')}</ul>
        ${t.owned ? '<span class="order-ok">✓ Открыт</span>' : `<button class="l2-btn" data-order="${t.tier}">${ps.tier ? 'Улучшить' : 'Открыть'} · ${Pay.price(t.cost)}${t.deal ? ' · личная цена' : ''}</button>`}
      </div>`).join('')}</div>`);
    const list = document.createElement('div');
    for (const r of ps.rewards) {
      const reached = ps.level >= r.lvl;
      const cellBtn = (track, rw) => {
        const got = ps[track].includes(r.lvl), lockedPrem = track === 'prem' && ps.tier < 1;
        return `<button class="pass-rw ${track} ${got ? 'got' : ''}" data-l="${r.lvl}" data-t="${track}" ${!reached || got || lockedPrem ? 'disabled' : ''}>${got ? '✓ ' : lockedPrem ? '🔒 ' : ''}${rwText(rw)}</button>`;
      };
      list.insertAdjacentHTML('beforeend', `<div class="pass-row ${reached ? 'on' : ''}"><span>${r.lvl}</span>${cellBtn('free', r.free)}${cellBtn('prem', r.prem)}</div>`);
    }
    list.onclick = async (e) => {
      const b = e.target.closest('.pass-rw');
      if (!b || b.disabled) return;
      const res = await Bag.act('passClaim', { lvl: +b.dataset.l, track: b.dataset.t });
      if (res && res.uiSkin !== undefined && window.UiSkin) UiSkin.set(res.uiSkin);
      toast(res.error || res.toast); passPanel();
    };
    box.append(el(`<div class="pass-cols"><span></span><b>Бесплатно</b><b>🏅 Орден${ps.tier >= 4 ? ' ×2' : ''}</b></div>`), list);
    box.querySelectorAll('[data-order]').forEach((b) => { b.onclick = () => buyStars('pass' + b.dataset.order, passPanel); });
    open('🎟️ Сезонные ордена', box);
  }

  // ---------- Магазин: подписка, крутки, реклама ----------
  // Нарисованные значки товаров магазина (assets/ui/shop/)
  const SHOP_ART = { chestSet: 'chestSet', chestSet5: 'chestSet5', chestLegend: 'chestLegend' };
  const shopArt = (c) => (c.bag ? `../../items/bag_${{ bagEpic: 'epic', bagLegend: 'legendary' }[c.id] || 'rare'}` : SHOP_ART[c.id]); // сумки — картинка сумки
  // Подарок другу: найти игрока по нику → подарить товар магазина (платите вы, получает друг) или перевести GRAM (комиссия 10%)
  async function giftPanel(to) {
    await Pay.tonInfo(); // курс GRAM — для цен рядом со звёздами
    const box = document.createElement('div');
    if (!to) {
      box.innerHTML = `<p class="sheet-hint">Найдите игрока по нику — подарите ему товар из магазина или переведите GRAM.</p>
        <div class="clan-form"><input id="gfQ" maxlength="32" placeholder="Ник игрока"><button class="l2-btn wide" id="gfFind">🔍 Найти</button></div><div id="gfList"></div>`;
      const q = box.querySelector('#gfQ'), list = box.querySelector('#gfList');
      q.addEventListener('keydown', (e) => e.stopPropagation());
      box.querySelector('#gfFind').onclick = async () => {
        const r = await Bag.act('findPlayer', { q: q.value });
        list.innerHTML = '';
        if (r.error) return toast(r.error);
        if (!r.players.length) { list.innerHTML = '<div class="tw-soon">Никого не нашли — проверьте ник</div>'; return; }
        for (const x of r.players) {
          const row = el('<div class="tw-ev"><div><b></b><small></small></div><button class="l2-btn">Выбрать</button></div>').firstElementChild;
          row.querySelector('b').textContent = x.name; row.querySelector('small').textContent = `ур. ${x.lvl}`;
          row.querySelector('button').onclick = () => giftPanel(x);
          list.append(row);
        }
      };
      open('🎁 Подарок другу', box); return;
    }
    const s = await Bag.act('shopInfo');
    const items = [...(s.gemPacks || []).map((g) => ({ id: g.id, title: g.x2 ? `💎 ${g.gems * 2} самоцветов (×2 — первая покупка)` : `💎 ${g.gems} самоцветов`, amount: g.amount })),
      ...(s.chests || []).map((c) => ({ id: c.id, title: c.title, amount: c.amount }))];
    box.innerHTML = `<p class="sheet-hint">Получатель: <b></b>. Платите вы — покупку получает друг, ему придёт уведомление.</p>
      <div class="ic-sec">💎 Перевести GRAM</div>
      <div class="clan-form"><input id="gfSum" type="number" min="0.5" step="0.1" placeholder="Сумма GRAM (от 0,5)"><button class="l2-btn wide" id="gfSend">Перевести</button></div>
      <small class="sheet-hint">Комиссия 10%. Друг сможет тратить их в игре (Рынок, Торговый дом), вывести — нельзя.</small>
      <div class="ic-sec">🎁 Подарить из магазина</div>`;
    box.querySelector('p b').textContent = `${to.name} (ур. ${to.lvl})`;
    for (const it of items) {
      const row = el('<div class="tw-ev"><div><b></b></div><button class="l2-btn"></button></div>').firstElementChild;
      row.querySelector('b').textContent = it.title; row.querySelector('button').textContent = `Подарить · ${Pay.price(it.amount)}`;
      row.querySelector('button').onclick = () => Pay.buy(it.id, { to: to.uid, toast, onPaid: () => toast(`🎁 Подарок отправлен: ${to.name}`) });
      box.append(row);
    }
    const sum = box.querySelector('#gfSum'); sum.addEventListener('keydown', (e) => e.stopPropagation());
    box.querySelector('#gfSend').onclick = async () => {
      const q = await Bag.act('gramSend', { to: to.uid, amount: sum.value, quote: 1 });
      if (!q.quote) return toast(q.error || 'Нет связи');
      if (!(await askGram(`Перевести ${to.name} ${gfmt(q.quote.amount)} GRAM?\nКомиссия 10%: ${gfmt(q.quote.fee)} GRAM — друг получит ${gfmt(q.quote.net)} GRAM (тратить в игре, вывод недоступен).`))) return;
      const r = await Bag.act('gramSend', { to: to.uid, amount: sum.value });
      toast(r.error || r.toast); if (!r.error && window.Sfx) Sfx.play('coin');
    };
    open('🎁 Подарок другу', box);
  }
  async function storePanel() {
    const [s] = await Promise.all([Bag.act('shopInfo'), Pay.tonInfo()]);
    const hrs = (ms) => { const h = Math.max(0, Math.floor(ms / 36e5)); return h >= 24 ? `${Math.floor(h / 24)} д ${h % 24} ч` : `${h} ч ${Math.floor((ms % 36e5) / 6e4)} мин`; };
    const V = s.vip, vipHtml = V ? `<div class="tw-banner pass"><b>👑 ${V.lv ? `VIP ${V.lv}` : 'VIP'}${V.next ? ` · до VIP ${V.lv + 1} осталось ${V.left} ⭐` : ' · высший уровень'}</b>
        ${V.next ? `<div class="vip-bar"><i style="width:${Math.min(100, Math.round(V.pts / V.next * 100))}%"></i></div><small>Подарок за VIP ${V.lv + 1}: ${V.gift}. И +${V.bag} мест в сумке</small>` : ''}
        <small class="ok">Растёт от любых покупок у игры. Покупки за GRAM считаются ×${V.gramK}</small>
        <details><summary>Все уровни</summary>${V.levels.map((x) => `<small>${x.lv <= V.lv ? '✅' : '▫️'} VIP ${x.lv} — ${x.need} ⭐: ${x.gift}</small>`).join('')}</details></div>` : '';
    const special = `${vipHtml}${s.step ? `<div class="tw-banner hero offer has-art"><img class="tw-art" src="assets/ui/shop/gems1.webp" alt=""><b>👣 Первый шаг</b>
        <small>${s.step.desc}</small><small class="ok">Втрое выгоднее обычной цены — один раз на аккаунт</small><button class="l2-btn" data-buy="step">${Pay.price(s.step.amount)}</button></div>` : ''}
      ${s.starter ? `<div class="tw-banner hero offer has-art"><img class="tw-art" src="assets/ui/shop/chestSet5.webp" alt=""><b>🎁 Набор новичка · только ${hrs(s.starter.left)}</b>
        <small>${s.starter.desc}</small><small class="ok">Выгода больше 70% — один раз на аккаунт</small><button class="l2-btn" data-buy="starter">${Pay.price(s.starter.amount)}</button></div>` : ''}
      ${s.card ? `<div class="tw-banner hero offer has-art"><img class="tw-art" src="assets/ui/shop/gems4.webp" alt=""><b>📅 Карта месяца</b><small>${s.card.desc}</small>
        ${s.card.until ? `<small class="ok">Активна ещё ${hrs(s.card.until - Date.now())}</small><div class="btn-row"><button class="l2-btn" id="cardClaim" ${s.card.ready ? '' : 'disabled'}>${s.card.ready ? '💎 Забрать 100 сегодня' : 'Сегодня получено'}</button><button class="l2-btn" data-buy="card30">Продлить · ${Pay.price(s.card.amount)}</button></div>`
          : `<button class="l2-btn" data-buy="card30">${Pay.price(s.card.amount)}</button>`}</div>` : ''}`;
    const box = el(`${special}${s.firstBuy ? '<div class="first-buy">🎁 <b>−50% на первую покупку</b><small>Любой товар за ⭐ Stars или 💎 GRAM — за полцены. Скидка действует один раз.</small></div>' : ''}<div class="tw-banner hero has-art"><img class="tw-art" src="assets/ui/shop/sub.webp" alt=""><b>👑 Подписка «Покровитель» · 30 дней</b>
        <small>+15% опыта и золота · 2 бесплатных призыва предметов в день · комиссия рынка 5% вместо 10% · сумка 80 ячеек · 8 боёв на арене в день</small>
        ${s.sub ? `<small class="ok">Активна до ${new Date(s.sub).toLocaleDateString('ru-RU')}</small>` : ''}
        <button class="l2-btn" data-buy="sub">${s.sub ? 'Продлить' : 'Оформить'} · ${Pay.price(s.subPrice)}</button></div>
      <div class="tw-banner hero"><b>✨ Внешний вид</b><small>Цвет имени и сияние под героем — видно всем игрокам; особые рамки портрета. За самоцветы</small><button class="l2-btn" id="openLooks">Открыть</button></div>
      <div class="tw-banner hero gems-row"><b>💎 Самоцветы · у вас ${s.gems || 0}</b><small>200 самоцветов = призыв героя, 170 = призыв снаряжения. Первая покупка каждой пачки — самоцветы ×2</small>
        <div class="gem-packs">${(s.gemPacks || []).map((g) => `<button class="gem-pack${g.x2 ? ' x2' : ''}" data-buy="${g.id}">${g.x2 ? '<i class="gp-x2">×2</i>' : ''}<img src="assets/ui/shop/${g.id}.webp" alt=""><b>${g.x2 ? `${g.gems * 2}<s>${g.gems}</s>` : g.gems}</b><span>${g.amount} ⭐</span>${Pay.gramOf(g.amount) ? `<span class="gram-p">${Pay.gramOf(g.amount).toLocaleString('ru-RU')} GRAM</span>` : ''}</button>`).join('')}</div></div>
      <div class="tw-banner hero has-art"><img class="tw-art" src="assets/ui/shop/gems4.webp" alt=""><b>🔮 Печати призыва</b><small>Призыв героев: Избранный недели и Зал героев</small>
        <div class="btn-row"><button class="l2-btn" data-buy="spin">+1 · ${Pay.price(Pay.prices().spin || 38)}</button><button class="l2-btn" data-buy="spin10">+10 · ${Pay.price(Pay.prices().spin10 || 338)}</button></div></div>
      <div class="tw-banner items has-art"><img class="tw-art" src="assets/ui/shop/gems3.webp" alt=""><b>🎁 Печати снаряжения</b><small>Гарантированный легендарный предмет каждые 50 круток</small>
        <div class="btn-row"><button class="l2-btn" data-buy="ispin">+1 · ${Pay.price(s.itemSpin.price)}</button><button class="l2-btn" data-buy="ispin10">+10 · ${Pay.price(s.itemSpin.price10)}</button></div></div>
      <div class="tw-banner pass has-art"><img class="tw-art" src="assets/ui/shop/pass.webp" alt=""><b>🎟️ Сезонные ордена</b>
        <small>${s.passTiers.map((t) => `${orderIc(t, 'sm')} ${t.name} · ${Pay.price(t.price)}`).join('<br>')}<br>Мифический чертёж на 30 уровне — в Ордене Дракона и Ордене Вечности · автобой без вас — 1 ч бесплатно, с орденом больше</small>
        ${s.passTier ? `<small class="ok">${orderIc(s.passTiers[s.passTier - 1], 'sm')} ${s.passTiers[s.passTier - 1].name} активен</small>` : ''}
        <button class="l2-btn" id="openOrders">${s.passTier >= 4 ? 'Награды сезона' : s.passTier ? 'Улучшить орден' : 'Выбрать орден'}</button></div>
      <div class="tw-banner items"><b>💎 GRAM-кошелёк · торговые ордена</b><small>Баланс для Рынка и Торгового дома, пополнение, вывод денег с продаж. Торговые ордена (от Купца до Вечности) — меньше комиссии и больше лотов.</small>
        <button class="l2-btn" id="openWallet">Открыть кошелёк</button></div>
      <div class="tw-banner pass"><b>⚗️ Великие эликсиры · 1 час</b><small>Намного сильнее эликсиров из лавки и действуют вместе с ними. Попадают в сумку — выпейте, когда нужно. Сгорают при гибели героя.</small></div>
      ${(s.chests || []).filter((c) => c.elixir).map((c) => `<div class="tw-banner items elx has-art"><img class="tw-art" src="assets/items/mat_${c.id === 'elxXp2x5' ? 'elxXp2' : c.id}.webp" alt=""><b>${c.title}</b><small>${c.desc}</small>
        <button class="l2-btn" data-buy="${c.id}">${Pay.price(c.amount)}</button></div>`).join('')}
      ${(s.chests || []).filter((c) => !c.elixir).map((c) => `<div class="tw-banner items ${shopArt(c) ? 'has-art' : ''}">${shopArt(c) ? `<img class="tw-art" src="assets/ui/shop/${shopArt(c)}.webp" alt="">` : ''}<b>${{ kitSmith: '🧰', chestSet: '🎁', chestSet5: '🎁', chestLegend: '👑', bagEpic: '🎒', bagLegend: '🎒', sealTicket: '🎟️', sealTicket5: '🎟️' }[c.id] || '🎁'} ${c.title}</b><small>${c.desc}${c.ticket ? ' · сразу в сумку, нужен каждому в группе' : c.bag ? ' · надевается в слот «Сумка» на герое' : ' · открывается в сумке, награда — мира, где вы его открыли'}</small>
        <button class="l2-btn" data-buy="${c.id}">${Pay.price(c.amount)}</button></div>`).join('')}`);
    box.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => buyStars(b.dataset.buy, storePanel); });
    box.querySelector('#openOrders').onclick = () => passPanel();
    { const gb = el('<div class="tw-banner items"><b>🎁 Подарок другу</b><small>Подарите другу самоцветы, ларцы и эликсиры или переведите GRAM</small><button class="l2-btn">Выбрать друга</button></div>').firstElementChild;
      gb.querySelector('button').onclick = () => giftPanel(); box.prepend(gb); }
    box.querySelector('#openWallet').onclick = () => walletPanel(0);
    box.querySelector('#openLooks').onclick = () => looksPanel();
    { const ub = el('<div class="tw-banner pass has-art"><img class="tw-art" src="assets/ui/skin/aelion_frame.webp" alt=""><b>🖼️ Стили окон</b><small>Новые рамки окон, заголовки и кнопки — примерьте бесплатно, купите навсегда</small><button class="l2-btn">Смотреть</button></div>').firstElementChild;
      ub.querySelector('button').onclick = () => looksPanel(); box.prepend(ub); }
    const cc = box.querySelector('#cardClaim');
    if (cc) cc.onclick = async () => { const r = await Bag.act('cardClaim'); toast(r.error || r.toast); if (window.Sfx) Sfx.play(r.error ? 'error' : 'reward'); storePanel(); };
    open('💎 Магазин', box);
  }
  // ---------- Рейтинг арены (только просмотр; бои — в доме арены) ----------
  async function rankPanel() {
    const [{ arena: a }, info] = await Promise.all([Bag.act('arena'), new Promise((res) => ctx.socket.emit('arena', { op: 'info' }, res))]);
    if (!a) return toast('Рейтинг недоступен');
    const T = info && info.tour;
    const rows = (list, val) => list.length ? `<div class="tour-top">${list.map((t, i) => `<div class="top-row"><span>${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b>${t.name}</b><small>${t.hero}</small><em>${val(t)}</em></div>`).join('')}</div>`
      : '<p class="sheet-hint">Пока никто не сражался — станьте первым!</p>';
    const rating = () => el(`<p class="sheet-hint">Ваш рейтинг: <b>${a.rating}</b> · победы ${a.wins} · поражения ${a.losses}. Сражаться — в доме арены в городе.</p>${rows(a.top, (t) => t.rating)}`);
    const tour = () => {
      if (!T) return el('<p class="sheet-hint">Турнир недели скоро начнётся</p>');
      const left = Math.max(0, T.ends - Date.now()), dd = Math.floor(left / 864e5), hh = Math.floor((left % 864e5) / 36e5);
      return el(`<p class="sheet-hint">🏆 До итогов ${dd ? dd + ' д ' : ''}${hh} ч · ваши очки: <b>${T.my}</b>${T.place ? ` · место ${T.place}` : ''}<br>${T.prizes.map((p) => `${p.title} ${p.gems} 💎 + ${p.gold} 💰`).join(' · ')}</p>${rows(T.top, (t) => t.pts)}`);
    };
    open('🏆 Рейтинг арены', tabs([['Рейтинг', rating], ['Турнир недели', tour]]));
  }

  // ---------- PvP-арена ----------
  async function arenaPanel() {
    const { arena: a } = await Bag.act('arena');
    const info = await new Promise((res) => ctx.socket.emit('arena', { op: 'info' }, res));
    const DESC = {
      duel: 'Один на один с живым игроком. Победа — рейтинг и золото.',
      team: 'Двое на двое: вступите в группу с другом — встанете в очередь вместе, иначе подберём напарника.',
      clone: 'Ваша копия с тем же здоровьем и уроном. Победите самого себя!',
      champion: 'Тень лучшего игрока арены: его герой, сила подстроена под ваш уровень. За победу — самоцветы.',
    };
    const box = el(`<div class="pass-head"><b>🏟️ Рейтинг ${a.rating}</b><small>Победы ${a.wins} · поражения ${a.losses} · бои в реальном времени своими атаками и умениями. Арена этого мира — для героев ${{ town1: '1–20', town2: '15–35', town3: '30+' }[ctx.zone.id] || ''} уровня.</small></div>`);
    // Турнир недели: очки за бои, награды тройке лидеров в понедельник
    const T = info.tour;
    if (T) {
      const left = Math.max(0, T.ends - Date.now()), dd = Math.floor(left / 864e5), hh = Math.floor((left % 864e5) / 36e5);
      box.insertAdjacentHTML('beforeend', `<div class="tw-banner hero tour"><b>🏆 Турнир недели · до итогов ${dd ? dd + ' д ' : ''}${hh} ч</b>
        <small>Очки: победа в дуэли или командах — ${T.pts.win}, поражение — ${T.pts.loss}, победа в схватке — ${T.pts.kill}. Ваши очки: <b>${T.my}</b>${T.place ? ` · место ${T.place}` : ''}</small>
        <small>${T.prizes.map((p, i) => `${p.title} ${p.gems} 💎 + ${p.gold} 💰`).join(' · ')}</small>
        ${T.top.length ? `<div class="tour-top">${T.top.map((t, i) => `<div class="top-row"><span>${i < 3 ? T.prizes[i].title : i + 1}</span><b>${t.name}</b><small>${t.hero}</small><em>${t.pts}</em></div>`).join('')}</div>` : '<small>Пока никто не набрал очков — станьте первым!</small>'}
        ${T.last && T.last.length ? `<small>Прошлая неделя: ${T.last.map((t) => `${T.prizes[t.place - 1].title} ${t.name} (${t.pts})`).join(' · ')}</small>` : ''}</div>`);
      // GRAM-лига: взнос, призовой фонд 90%, тройке — 50/30/20%
      const G = T.gl;
      if (G) {
        const gl = el(`<div class="tw-banner hero tour"><b><img class="ui-ic" src="assets/ui/ic_gramleague.webp" alt=""> GRAM-лига · фонд ${G.pool.toFixed(2)} GRAM · участников ${G.n}</b>
          <small>Взнос ${G.fee} GRAM, с ${G.lvl} уровня. В зачёт — очки турнира после взноса. Призовой фонд — 90% взносов: 🥇 ${G.share[0] * 100}% · 🥈 ${G.share[1] * 100}% · 🥉 ${G.share[2] * 100}%. Если участников меньше ${G.min} — взносы вернутся. Призы можно вывести через 3 дня.</small>
          ${G.top.length ? `<div class="tour-top">${G.top.map((t, i) => `<div class="top-row"><span>${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b class="notr"></b><em>${t.pts}</em></div>`).join('')}</div>` : ''}
          ${G.last.length ? `<small>Прошлая неделя: ${G.last.map((w, i) => `${['🥇', '🥈', '🥉'][i]} ${w.name} +${w.gram} GRAM`).join(' · ')}</small>` : ''}
          ${G.joined ? '<small><b class="ok">✓ Вы участвуете</b></small>' : `<button class="l2-btn wide">Вступить за ${G.fee} GRAM</button>`}</div>`);
        gl.querySelectorAll('.tour-top .top-row b').forEach((b, i) => { b.textContent = G.top[i].name; });
        const jb = gl.querySelector('button');
        if (jb) jb.onclick = async () => {
          if (!(await askGram(`Вступить в GRAM-лигу за ${G.fee} GRAM?`))) return;
          const r = await new Promise((res) => ctx.socket.emit('arena', { op: 'glJoin' }, res));
          toast(r.error || r.toast);
          if (r.needGram) return walletPanel(0);
          if (!r.error) PANELS.arena();
        };
        box.append(gl);
      }
    }
    // Арена на выбывание: по расписанию, запись за 10 минут
    for (const R of info.roy || []) {
      const hm = (t) => new Date(t + 3 * 36e5).toISOString().slice(11, 16), left = Math.max(0, R.at - Date.now()), mm = Math.ceil(left / 60e3);
      const rb = el(`<div class="tw-banner hero tour"><b>🏟️ ${R.name} · ${R.open ? `начало через ${mm} мин` : `в ${hm(R.at)} МСК`}</b>
        <small>Все против всех. Каждый раунд выбывает половина бойцов (из нечётного числа — на одного больше); раунд — до ${R.roundMin} мин, не успели — дальше идут все живые. Раундов не больше ${R.rounds}: в последнем по времени побеждает тот, у кого больше побед. ${R.lvl ? `С ${R.lvl} уровня, сила бойцов подравнена — решает умение.` : 'Бойцы своего мира, по уровням арены.'} Каждый день в ${R.times.map((h) => `${h}:00`).join(' и ')} МСК, нужно хотя бы ${R.min} бойцов.</small>
        <small>Награды: ${R.prize.map((p, i) => `${i + 1} — ${p.gems} 💎`).join(' · ')}, золото — всем, больше за победы и место</small>
        ${R.open ? `<small>Записано: <b>${R.n}</b></small><button class="l2-btn wide">${R.reg ? 'Отменить запись' : 'Записаться'}</button>` : '<small>Запись откроется за 10 минут до начала</small>'}</div>`);
      const b = rb.querySelector('button');
      if (b) b.onclick = async () => {
        const r = await new Promise((res) => ctx.socket.emit('arena', { op: R.reg ? 'royUnreg' : 'royReg', kind: R.kind }, res));
        toast(r.error || r.toast);
        if (!r.error) PANELS.arena();
      };
      box.append(rb);
    }
    for (const m of info.modes) {
      const queued = info.queued === m.id;
      const sub = `${DESC[m.id] || ''}${m.solo ? ` · наград сегодня: ${m.perDay - m.left}/${m.perDay}` : ` · в очереди: ${m.waiting}`}`;
      const modeRow = row(null, m.name, sub, queued ? 'Выйти из очереди' : m.solo ? 'В бой' : 'В очередь', async () => {
        const r = await new Promise((res) => ctx.socket.emit('arena', { op: queued ? 'leave' : 'join', mode: m.id }, res));
        if (r.error) return toast(r.error);
        if (m.solo) close(); else { toast(queued ? 'Вы вышли из очереди' : 'Вы в очереди — бой начнётся, когда найдётся соперник'); arenaPanel(); }
      });
      modeRow.querySelector('.row-it').innerHTML = `<img class="mode-ic" src="assets/ui/ar_${m.id}.webp" alt="" onerror="this.remove()">`; // значок режима
      box.append(modeRow);
    }
    const ffa = row(null, 'Свободная схватка', 'Все против всех на общей арене мира: заходите и выходите когда угодно, возрождение на месте.', 'Войти', () => { ctx.socket.emit('travel', { via: 'arena' }); close(); });
    ffa.querySelector('.row-it').innerHTML = '<img class="mode-ic" src="assets/ui/ar_ffa.webp" alt="">';
    box.append(ffa);
    box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Топ-10</div>${a.top.map((t, i) => `<div class="top-row"><span>${i + 1}</span><b>${t.name}</b><small>${t.hero}</small><em>${t.rating}</em></div>`).join('') || soon('Пока пусто')}`);
    open('🏟️ PvP-арена', box);
  }

  // ---------- Данж выживания ----------
  async function survivalPanel() {
    const box = el(`<div class="pass-head"><b>💀 Данж выживания</b>
      <small>Волны монстров этого мира становятся всё сильнее (уровень растёт каждые 2 волны), каждая 5-я — с полубоссом, каждая 10-я — с боссом. За каждую волну — золото, опыт пропуска и шанс предмета; на 5-й, 10-й, 15-й… — гарантированный редкий+ предмет.</small>
      <small>Идите соло или с группой (👥): все участники группы в этом городе войдут вместе. Смерть — возврат в город.</small></div>
      <button class="l2-btn wide" id="survGo">⚔️ Начать</button>`);
    box.querySelector('#survGo').onclick = () => { ctx.socket.emit('travel', { via: 'survival' }); close(); };
    // Испытание дня
    const T = await new Promise((res) => ctx.socket.emit('trialInfo', res));
    if (T) {
      const tb = el(`<div class="tw-banner hero trial"><b>🏅 Испытание дня: «${T.name}»</b><small>${T.desc}. Награда раз в день по числу пройденных волн: до 150 💎, волшебная пыль, с 20-й волны — кристалл мастерства.</small>
        ${T.done ? `<small class="ok">Сегодня пройдено: ${T.best} волн — новое испытание завтра</small>` : ''}
        ${T.top.length ? `<div class="tour-top">${T.top.map((t, i) => `<div class="top-row"><span>${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b></b><em>${t.wave}</em></div>`).join('')}</div>` : '<small>Сегодня ещё никто не проходил — станьте первым!</small>'}
        <button class="l2-btn wide" id="trialGo" ${T.done ? 'disabled' : ''}>🏅 Начать испытание</button></div>`);
      tb.querySelectorAll('.tour-top .top-row b').forEach((b, i) => { b.textContent = T.top[i].name; });
      tb.querySelector('#trialGo').onclick = () => { ctx.socket.emit('travel', { via: 'survival', trial: true }); close(); };
      box.append(tb);
    }
    open('💀 Данж выживания', box);
  }

  // ---------- Квесты (server/quests.js) ----------
  let questTab = 0;
  // Особые задания (server/special.js): подписка на канал/чат игры, партнёры → самоцветы. Горят, пока не выполнены
  const spHot = (list) => { const n = (list || []).filter((t) => !t.done).length; const b = document.querySelector('[data-nav="quests"]'); if (b) b.classList.toggle('sp-hot', n > 0); return n; };
  const openUrl = (u) => { const W = window.Telegram && window.Telegram.WebApp; if (W && /^https:\/\/t\.me\//.test(u) && W.openTelegramLink) W.openTelegramLink(u); else if (W && W.openLink) W.openLink(u); else window.open(u, '_blank'); };
  function specialPage(list, redraw) {
    return () => {
      const box = document.createElement('div');
      box.innerHTML = '<p class="sheet-hint">Разовые задания с наградой самоцветами: перейдите по ссылке, подпишитесь — и заберите награду.</p>';
      for (const t of list) {
        const row = el(`<div class="tw-ev quest sp-quest ${t.done ? 'claimed' : 'hot'}"><span class="tw-ev-i q-ic">${t.img ? `<img class="sp-ava" src="${t.img.replace(/"/g, '')}" alt="" onerror="this.replaceWith(document.createTextNode('${t.icon}'))">` : t.icon}</span><div><b></b><small></small><small class="q-rew">🎁 ${t.gems} 💎</small></div>
          <div class="sp-btns">${t.done ? '<button class="l2-btn" disabled>✔</button>' : `<button class="l2-btn sp-go">Перейти</button><button class="l2-btn sp-claim" ${t.went ? '' : 'disabled'}>Забрать</button><button class="l2-btn sp-hide" title="Скрыть">✕</button>`}</div></div>`).firstElementChild;
        row.querySelector('b').textContent = t.name; row.querySelector('small').textContent = t.desc;
        const go = row.querySelector('.sp-go'), cl = row.querySelector('.sp-claim');
        const hd = row.querySelector('.sp-hide');
        if (hd) hd.onclick = async () => { if (!confirm('Скрыть это задание? Вернуть его будет нельзя.')) return; const res = await Bag.act('spHide', { id: t.id }); if (res.error) return toast(res.error); list.splice(list.indexOf(t), 1); spHot(list); redraw(); };
        if (go) go.onclick = async () => { openUrl(t.url); const res = await Bag.act('spGo', { id: t.id }); if (res.special) { t.went = true; cl.disabled = false; } };
        if (cl) cl.onclick = async () => {
          cl.disabled = true;
          const res = await Bag.act('spClaim', { id: t.id });
          toast(res.error || res.toast);
          if (window.Sfx) Sfx.play(res.error ? 'error' : 'reward');
          if (res.error) { cl.disabled = false; return; }
          redraw();
        };
        box.append(row);
      }
      return box;
    };
  }
  async function eventsPanel(r) {
    if (!r) r = await Bag.act('quests');
    if (!r.quests) return toast(r.error || 'Нет связи');
    const Q = r.quests;
    const spR = await Bag.act('spList'), SP = (spR && spR.special) || [], spN = spHot(SP);
    const page = (per) => () => {
      const box = document.createElement('div');
      const d = Q[per];
      box.innerHTML = `<p class="sheet-hint">Обновятся через ${fmtLeft(d.endsIn)} · ${per === 'monthly' ? 'награды месяца' : 'выполняйте задания — забирайте награды'}</p>`;
      for (const q of d.list) {
        const done = q.prog >= q.goal;
        const row = el(`<div class="tw-ev quest ${q.claimed ? 'claimed' : done ? 'ready' : ''}"><span class="tw-ev-i q-ic"><img src="assets/ui/quests/${q.id}.webp" alt="${q.icon}" onerror="this.replaceWith(this.alt)"></span><div><b>${q.name}</b><small>${q.desc}</small>
          <div class="tw-prog"><i style="width:${Math.round((100 * q.prog) / q.goal)}%"></i><em>${q.prog} / ${q.goal}</em></div>
          <small class="q-rew">${q.reward}${q.points ? ` · <img class="q-pt" src="assets/ui/quests/points.webp" alt="★"> ${q.points} очков` : ''}</small></div>
          <button class="l2-btn" ${done && !q.claimed ? '' : 'disabled'}>${q.claimed ? '✔' : '🎁'}</button></div>`).firstElementChild;
        row.querySelector('button').onclick = async () => {
          const res = await Bag.act('questClaim', { id: q.id });
          toast(res.error || res.toast);
          if (window.Sfx) Sfx.play(res.error ? 'error' : 'reward');
          questTab = lastTabIdx; eventsPanel(res);
        };
        box.append(row);
      }
      return box;
    };
    // Сюжет: один текущий шаг, пройденные — списком
    const S = r.story, sReady = S && S.cur && S.cur.prog >= S.cur.goal ? 1 : 0;
    const story = () => {
      const box = document.createElement('div');
      if (!S) return box;
      box.innerHTML = `<p class="sheet-hint">${S.chapter} · шаг ${Math.min(S.step + 1, S.total)} из ${S.total} — сюжет ведёт по всем местам игры</p>`;
      if (S.cur) {
        const q = S.cur;
        const row = el(`<div class="tw-ev quest story ${sReady ? 'ready' : ''}"><span class="tw-ev-i q-ic"><img src="assets/ui/quests/${q.id}.webp" alt="${q.icon}" onerror="this.replaceWith(this.alt)"></span><div><b>${q.name}</b><small>${q.desc}</small>
          <div class="tw-prog"><i style="width:${Math.round((100 * q.prog) / q.goal)}%"></i><em>${q.prog} / ${q.goal}</em></div>
          <small class="q-rew">${q.reward}</small></div>
          <button class="l2-btn" ${sReady ? '' : 'disabled'}>🎁</button></div>`).firstElementChild;
        row.querySelector('button').onclick = async () => {
          const res = await Bag.act('storyClaim');
          toast(res.error || res.toast);
          if (window.Sfx) Sfx.play(res.error ? 'error' : 'reward');
          if (ctx.onStory) ctx.onStory(res.story);
          questTab = 0; eventsPanel(res);
        };
        box.append(row);
      } else box.insertAdjacentHTML('beforeend', '<small>🌟 Вы прошли весь сюжет! Новые главы появятся с новыми мирами.</small>');
      if (S.done.length) box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Пройдено</div><small class="story-done">${S.done.map((x) => `<span><img class="ui-ic" src="assets/ui/quests/${x.id}.webp" alt="${x.icon}" onerror="this.replaceWith(this.alt)">${x.name}</span>`).join(' ')}</small>`);
      return box;
    };
    const cnt = (per) => Q[per].list.filter((q) => q.prog >= q.goal && !q.claimed).length;
    if (ctx.onQuests) ctx.onQuests(sReady + cnt('daily') + cnt('weekly') + cnt('monthly') + spN);
    if (ctx.onStory) ctx.onStory(S);
    const lbl = (n, per) => n + (cnt(per) ? ` (${cnt(per)})` : '');
    const spTab = SP.length ? [[`Особые${spN ? ` (${spN})` : ''}`, specialPage(SP, () => { questTab = 0; eventsPanel(); })]] : [];
    open('📜 Квесты', tabs([['Сюжет' + (sReady ? ' (1)' : ''), story], ...(spN ? spTab : []), [lbl('Ежедневные', 'daily'), page('daily')], [lbl('Еженедельные', 'weekly'), page('weekly')], [lbl('Ежемесячные', 'monthly'), page('monthly')], ...(spN ? [] : spTab)], questTab));
    questTab = 0;
  }

  // ---------- Телепорт ----------
  function teleportPanel() {
    const box = document.createElement('div');
    box.innerHTML = '<p class="sheet-hint">Выберите город для путешествия</p>';
    for (const t of ctx.towns) {
      const here = t.id === ctx.zone.id, lv = (ctx.hero && ctx.heroLevel ? ctx.heroLevel() : 99), low = lv < (t.minLevel || 1);
      const r = el(`<div class="tw-town ${t.theme}"><div><b>${t.name}</b><small>${t.sub} · уровни ${t.level}</small></div>
        <button class="l2-btn" ${here || low ? 'disabled' : ''}>${here ? 'Вы здесь' : low ? `🔒 с ${t.minLevel} ур.` : 'Отправиться'}</button></div>`).firstElementChild;
      r.querySelector('button').onclick = () => { ctx.socket.emit('travel', { via: 'teleport', to: t.id }); close(); };
      box.append(r);
    }
    open('🌀 Телепорт', box);
  }

  // ---------- Зал мастеров ----------
  async function trainerPanel(tabIdx) {
    const inv = await Bag.refresh();
    const h = ctx.heroes[inv.hero.id], U = ctx.skillUnlock, hero = inv.hero;
    const fmt = (n) => Number(n).toLocaleString('ru-RU');
    const pct = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');
    const again = (r, idx) => { toast(r.error || r.toast); if (window.Sfx) Sfx.play(r.error ? 'error' : 'reward'); if (!r.error) trainerPanel(idx); };
    const skills = () => {
      const P = hero.pas, maxed = P.lvl >= P.max, low = hero.level < P.req;
      const box = el(`<p class="sheet-hint">Умения открываются по уровню героя ИЛИ по числу дубликатов (призыв на алтаре). Сейчас: ур. ${hero.level}, дубликатов ${hero.dupes}. Силу открытых умений повышают в окне героя → «Умения».</p>`
        + `<div class="tw-ev tw-pas"><span class="tw-ev-i">${SkillArt.icon(hero.id, 'p', h.passive.icon)}</span><div><b>${h.passive.name} · пассивный · ур. ${P.lvl} / ${P.max}</b>
          <small>${h.passive.desc}</small>
          <small class="ok">Мастерство: эффект пассивки сильнее на ${P.pct}% · +${P.lvl - 1}% урона и здоровья</small>
          ${maxed ? '<small>Максимальный уровень</small>' : `<small>→ ур. ${P.lvl + 1}: эффект +${P.next}%, +1% урона и здоровья · ✨ ${P.cost.dust} пыли · 💰 ${fmt(P.cost.gold)}${low ? ` · нужен ${P.req} ур. героя` : ''}</small>
          <button class="l2-btn" id="pasUp" ${low ? 'disabled' : ''}>⬆️ Улучшить пассивку</button>`}</div></div>`
        + h.skills.map((sk, i) => `<div class="tw-ev"><span class="tw-ev-i ${i < hero.unlocked ? '' : 'lock'}">${SkillArt.icon(hero.id, i, i < hero.unlocked ? sk.icon : '🔒')}</span>
      <div><b>${sk.name}</b><small>${i < hero.unlocked ? 'Открыто' : `Откроется: ${U[i].lvl} уровень или ${U[i].dup} дубл.`}</small><small>${sk.desc}</small></div></div>`).join(''));
      const b = box.querySelector('#pasUp');
      if (b) b.onclick = async () => again(await Bag.act('pasUp'), 0);
      return box;
    };
    const STAT = { atkP: 'урона', hpP: 'здоровья', aspd: 'скорости атаки', skill: 'силы умений', crit: 'шанса крита', critDmg: 'крит. урона', def: 'защиты' };
    const per = (o, k = 1) => Object.entries(o).map(([s, v]) => `+${pct(v * k)}% ${STAT[s] || s}`).join(', ');
    const tree = () => {
      const T = hero.tree, spent = Object.values(T).reduce((a, n) => a + n.lvl, 0);
      const box = el(`<p class="sheet-hint">Уровень каждой характеристики — не выше половины уровня героя (до ${Object.values(T)[0].max} на 50 ур.). Каждое улучшение стоит золота, цена растёт. У каждого героя — своя ветка. Вложено уровней: ${spent} · 💰 ${fmt(inv.gold)}</p>
        <div class="tw-tree2">${Object.entries(T).map(([k, n]) => {
          const maxed = n.lvl >= n.max, low = hero.level < n.req;
          return `<div class="tw-node2"><span><img class="at-ic" src="assets/ui/at_${k}.webp" alt=""></span>
            <div class="tn-main"><b>${n.name} · ${n.lvl} / ${n.max}</b><small>${n.lvl ? `Сейчас: ${per(n.per, n.lvl)}` : `За уровень: ${per(n.per)}`}</small>
            <small>${maxed ? 'Максимум' : `→ ${n.lvl + 1}: 💰 ${fmt(n.cost)}${low ? ` · нужен ${n.req} ур. героя` : ''}`}</small></div>
            <button class="l2-btn" data-k="${k}" ${maxed || low ? 'disabled' : ''}>+</button></div>`;
        }).join('')}</div>
        ${spent && hero.treeReset ? `<div class="tw-reset"><small>Ошиблись с выбором? Сброс ветки этого героя: ${hero.treeReset.gems} 💎 и ✨ ${hero.treeReset.dust} волшебной пыли. Вернётся ${Math.round(hero.treeReset.refund * 100)}% вложенного золота — ${fmt(hero.treeReset.back)} 💰</small>
          <button class="l2-btn" id="treeReset">♻️ Сбросить ветку</button></div>` : ''}`);
      box.querySelectorAll('[data-k]').forEach((b) => { b.onclick = async () => again(await Bag.act('treeUp', { k: b.dataset.k }), 1); });
      const rb = box.querySelector('#treeReset');
      if (rb) rb.onclick = async () => { if (!confirm(`Сбросить всю ветку характеристик героя? Спишется ${hero.treeReset.gems} 💎 и ✨ ${hero.treeReset.dust}, вернётся ${fmt(hero.treeReset.back)} 💰`)) return; again(await Bag.act('treeReset'), 1); };
      return box;
    };
    open('📖 Зал мастеров', tabs([['Умения и пассивка', skills], ['Ветка характеристик', tree]], tabIdx || 0));
  }

  // ---------- Кузница: ковка по чертежам (12.12). Слева — что получится, справа — всё нужное: есть — светится, нет — тусклый ----------
  const WORLD_IN = { 1: 'Эльдмире', 2: 'Морграте', 3: 'Аэлионе', 4: 'Нордхальме' };
  let crStones = 0, bpPick = null, bpF = 'all'; // камни удачи к ковке, выбранный чертёж, фильтр списка (2.01)
  async function bpBody(pickId) {
    const box = document.createElement('div');
    await Bag.refresh();
    const [r, ci] = await Promise.all([Bag.act('bpList'), cft('info').catch(() => null)]);
    if (r.error) { box.innerHTML = soon(r.error); return box; }
    if (pickId) bpPick = pickId;
    const reload = async (id) => box.replaceWith(await bpBody(id));
    // Уровень ремесла — тут же, в кузнице (сама профессия и её задания — в Доме ремёсел)
    if (ci && !ci.error) {
      const P = ci.prof, line = el(`<button class="tw-banner items bp-prof" style="width:100%;text-align:left"><b>${P ? `${P.icon} ${P.title} · ${P.lv} уровень ремесла` : '🛠️ Профессия не выбрана'}</b><small>${P ? 'Подробнее — в Доме ремёсел' : 'Выберите профессию в Доме ремёсел'} ›</small></button>`);
      line.onclick = () => craftPanel(0);
      box.append(line);
    }
    box.insertAdjacentHTML('beforeend', `<p class="sheet-hint">Вещи куются по чертежам. Чертёж и ресурсы падают в данжах, чертежи бывают в печатях снаряжения и ларцах. Куют в кузнице мира чертежа · 💰 ${r.gold.toLocaleString('ru-RU')}</p>`);
    if (!r.list.length) { box.insertAdjacentHTML('beforeend', soon('Чертежей пока нет. Они падают с монстров данжей — чаще с «жёлтых», полубоссов и боссов.')); return box; }
    // 2.01: фильтр списка — все / можно выковать / комплекты / по мирам; в строке — сколько не хватает
    const miss = (x) => x.mats.filter((m) => m.have < m.need).length + (r.gold >= x.gold ? 0 : 1);
    const FL = [['all', 'Все'], ['ok', '✔ Можно'], ['set', 'Комплекты'], ...[1, 2, 3, 4].filter((t) => r.list.some((x) => x.tier === t)).map((t) => [`t${t}`, `Мир ${ROMAN[t]}`])];
    if (!FL.some(([k]) => k === bpF)) bpF = 'all';
    const shown = r.list.filter((x) => bpF === 'all' || (bpF === 'ok' ? x.ok : bpF === 'set' ? x.set : x.tier === +bpF.slice(1)));
    const rec = r.list.find((x) => x.id === bpPick) || shown[0] || r.list[0];
    bpPick = rec.id;
    const slot = (inner, ok, label, cls = '') => `<div class="cr-slot ${ok ? 'ok' : 'no'} ${cls}"><div class="cr-cell">${inner}</div><small>${label}</small></div>`;
    const need = rec.mats.map((m) => slot(Bag.cell({ ...m, n: 1 }), m.have >= m.need, `${m.name} <b>${m.have}/${m.need}</b>${m.have < m.need ? `<button type="button" class="bp-swap" data-bid="${m.mat}" data-bidn="${m.need - m.have}">📜 Заказать</button>` : ''}${m.src ? `<i class="bp-src">${m.src}</i>` : ''}${m.rswap && m.have < m.need ? `<button type="button" class="bp-swap" data-rto="${m.rswap.to}" data-rfrom="${m.rswap.from}" ${m.rswap.have >= m.rswap.n && r.gold >= m.rswap.gold ? '' : 'disabled'}>🔄 Обмен: ${m.rswap.n} × «${m.rswap.fromName}» → ${m.rswap.get} (у вас ${m.rswap.have}) + 💰 ${m.rswap.gold.toLocaleString('ru-RU')}</button>` : ''}${m.swap && m.have < m.need ? `<button type="button" class="bp-swap" data-swap="${m.swap.to}" ${m.swap.have >= m.swap.n && r.gold >= m.swap.gold ? '' : 'disabled'}>🔄 Обмен: ${m.swap.n} × «${m.swap.from}» (у вас ${m.swap.have}) + 💰 ${m.swap.gold.toLocaleString('ru-RU')}</button>` : ''}`));
    need.push(slot(`<button class="it" style="--rc:#d4a63c"><span><img class="it-art" src="assets/ui/ic_coin.webp" alt=""></span></button>`, r.gold >= rec.gold, `Золото <b>${rec.gold.toLocaleString('ru-RU')}</b>`));
    crStones = Math.max(0, Math.min(crStones, r.stones, r.stone.max));
    const chance = Math.min(rec.chance >= 1 ? 1 : r.stone.cap, rec.chance + crStones * r.stone.per);
    const res = { id: 'bpres', cat: rec.cat, tpl: rec.tpl, rar: rec.rar, color: rec.color, icon: rec.icon, name: rec.name, tier: rec.tier, set: rec.set, dupes: 0, n: 1 };
    const view = el(`<div class="cr-view"><div class="cr-res"><div class="cr-cell big">${Bag.cell(res, 'other')}</div>
        <b style="color:${rec.color}">${rec.name}</b><small>${rec.rarName} · ${rec.slotName} · мир ${ROMAN[rec.tier]}${rec.set ? `<br>${rec.setName}` : ''}${rec.wear.length ? `<br>${rec.wear.join(', ')}` : ''}</small>
        <em class="cr-chance ${chance < 0.5 ? 'low' : ''}">🎲 Шанс успеха ${Math.round(chance * 100)}%${crStones ? ` (+${Math.round(crStones * r.stone.per * 100)}%)` : ''}</em></div>
      <div class="cr-arrow">⟵</div><div class="cr-need">${need.join('')}</div></div>
      ${rec.chance < 1 ? `<div class="cr-stone ${r.stones ? '' : 'none'}"><div class="cr-cell">${Bag.cell({ ...r.stone, n: 1 })}</div>
        <div><b>Камень удачи</b><small>${r.stones ? `+${Math.round(r.stone.per * 100)}% за камень, до ${r.stone.max} · у вас ${r.stones}` : 'Нет камней — редко падают с полубоссов и боссов'}</small></div>
        <button type="button" data-st="-1" ${crStones ? '' : 'disabled'}>−</button><em>${crStones}</em><button type="button" data-st="1" ${crStones < Math.min(r.stones, r.stone.max) ? '' : 'disabled'}>+</button></div>` : ''}
      <button class="l2-btn cr-go" ${rec.ok && rec.here ? '' : 'disabled'}>⚒️ ${rec.here ? (rec.ok ? 'Выковать' : 'Не хватает того, что тусклое') : `Ковать можно только в ${WORLD_IN[rec.tier]}`}</button>`);
    view.querySelectorAll('[data-bid]').forEach((b) => { b.onclick = async () => { // 31.12: не хватает материала — заявка на покупку у игроков
      const th = await Bag.act('th');
      if (th.error) return toast(th.error);
      if (!(th.mats || []).some((m) => m.id === b.dataset.bid)) return toast('Этот материал игроки друг другу не продают');
      bidForm(th, () => reload(), { mat: b.dataset.bid, n: +b.dataset.bidn });
    }; });
    view.querySelectorAll('[data-rto]').forEach((b) => { b.onclick = async () => { const out = await Bag.act('resSwap', { to: b.dataset.rto, from: b.dataset.rfrom }); toast(out.error || out.toast); if (!out.error) reload(); }; });
    view.querySelectorAll('[data-swap]').forEach((b) => { b.onclick = async () => { const out = await Bag.act('shardSwap', { to: b.dataset.swap }); toast(out.error || out.toast); if (!out.error) reload(); }; });
    { const rc = view.querySelector('.cr-res .cr-cell'); if (rc) { rc.style.cursor = 'pointer'; rc.onclick = () => Bag.bpPreview(rec.id); } } // 27.12: нажатие — какая вещь выйдет
    const stone = view.querySelector('.cr-stone');
    if (stone) stone.onclick = (e) => { const b = e.target.closest('[data-st]'); if (!b || b.disabled) return; crStones += +b.dataset.st; reload(); };
    view.querySelector('.cr-go').onclick = async () => {
      const out = await Bag.act('bpCraft', { id: rec.id, stones: crStones });
      crStones = 0;
      toast(out.error || out.toast); if (out.error) return;
      if (out.failed) { if (window.Sfx) Sfx.play('error'); return reload(); }
      if (window.Sfx) Sfx.play('reward');
      Bag.card(out.result, []); reload();
    };
    box.append(view);
    box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Ваши чертежи · ${r.list.length}</div>`);
    const fbar = el(`<div class="cr-filter">${FL.map(([k, t]) => `<button type="button" data-f="${k}" class="${k === bpF ? 'on' : ''}">${t} <i>${k === 'all' ? r.list.length : r.list.filter((x) => (k === 'ok' ? x.ok : k === 'set' ? x.set : x.tier === +k.slice(1))).length}</i></button>`).join('')}</div>`);
    fbar.onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; bpF = b.dataset.f; reload(); };
    box.append(fbar);
    if (!shown.length) box.insertAdjacentHTML('beforeend', soon('Здесь пусто'));
    const list = el(`<div class="cr-list">${shown.map((x) => `<button data-r="${x.id}" class="cr-row ${x.id === rec.id ? 'on' : ''} ${x.ok && x.here ? 'can' : ''}">
        ${Bag.cell({ ...x.mats[0], id: x.id, cat: 'mat', mat: x.id, bpCat: x.cat, bpTpl: x.tpl, rar: x.rar, color: x.color, icon: x.icon, set: x.set, n: x.n, tier: x.tier }, 'other').replace(/^<button/, '<span').replace(/<\/button>$/, '</span>')}<div><b>${x.name}</b>
        <small><i style="color:${x.color}">${x.rarName}</i> · ${x.slotName} · ${ROMAN[x.tier]} · 🎲 ${Math.round(x.chance * 100)}%${x.set ? ' · 🧩 комплект' : ''}${x.ok ? (x.here ? ' · ✔ можно выковать' : ` · ✔ ковать в ${WORLD_IN[x.tier]}`) : ` · не хватает: ${miss(x)}`}</small></div></button>`).join('')}</div>`).firstElementChild;
    list.onclick = async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; crStones = 0; await reload(b.dataset.r); $('sheetBody').scrollTo({ top: 0, behavior: 'smooth' }); };
    box.append(list);
    box.insertAdjacentHTML('beforeend', `<p class="sheet-hint">Ковка может не удаться — тогда чертёж остаётся, а половина ресурсов и золото сгорают. Выкованную вещь можно продать в Торговом доме. Ресурсы данжей падают только в своём данже, осколки — от разбора вещей.</p>`);
    return box;
  }
  // Разбор: вещь → материалы её мира
  // Разбор: отметьте несколько вещей — внизу видно, что выйдет, потом «Разобрать». Надетые и вещи на складе не показываются
  async function salvageBody(keep) {
    const inv = await Bag.refresh();
    const items = inv.items.filter((i) => i.loc !== 'wh' && i.cat !== 'rune' && !Bag.isEquipped(i));
    const sel = new Set([...(keep || [])].filter((id) => items.some((i) => i.id === id)));
    const box = document.createElement('div');
    box.innerHTML = `<p class="sheet-hint">Отметьте вещи для разбора (нажатием) — внизу будет видно, какие материалы вы получите.</p>
      <div class="salv-quick"><button type="button" class="l2-btn" data-r="common">+ Обычные</button><button type="button" class="l2-btn" data-r="rare">+ Редкие</button><button type="button" class="l2-btn" data-r="epic">+ Эпические</button><button type="button" class="l2-btn" data-r="none">Снять отметки</button></div>`;
    const gridWrap = document.createElement('div');
    const foot = document.createElement('div'); foot.className = 'salv-foot';
    const draw = () => { gridWrap.innerHTML = ''; gridWrap.append(Bag.grid(items, (it) => { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); draw(); quote(); }, { selected: sel, empty: 'Нечего разбирать' })); };
    let qSeq = 0;
    const quote = async () => {
      const my = ++qSeq;
      if (!sel.size) { foot.innerHTML = '<small>Ничего не выбрано</small>'; return; }
      foot.innerHTML = `<small>Выбрано: ${sel.size} · считаю…</small>`;
      const q = await Bag.act('salvageMany', { ids: [...sel], quote: 1 });
      if (my !== qSeq) return;
      if (!q.quote) { foot.innerHTML = `<small>${q.error || 'Нет связи'}</small>`; return; }
      const hasLeg = [...sel].some((id) => ['legendary', 'ancient'].includes((items.find((i) => i.id === id) || {}).rar)), hasMyth = [...sel].some((id) => (items.find((i) => i.id === id) || {}).rar === 'mythic');
      foot.innerHTML = `<div><b>Выбрано: ${q.quote.n}</b> · вы получите:</div>
        <div class="salv-got">${(q.quote.icons || []).map((m) => `<div class="salv-m">${Bag.cell(m)}<small>${m.name}<br><b>×${m.n}</b></small></div>`).join('')}</div>
        ${q.quote.coreChance ? `<small>+ с шансом 30% ядро за каждую легендарную (${q.quote.coreChance})</small>` : ''}
        <button type="button" class="l2-btn wide warn" id="salvGo">♻️ Разобрать (${q.quote.n})</button>`;
      foot.querySelector('#salvGo').onclick = async () => {
        if ((hasLeg || hasMyth) && !confirm(`Среди выбранных есть ${hasMyth ? 'мифические' : 'легендарные или древние'} вещи. Разобрать их безвозвратно?`)) return;
        const r = await Bag.act('salvageMany', { ids: [...sel] }); toast(r.error || r.toast);
        if (!r.error) box.replaceWith(await salvageBody());
      };
    };
    box.querySelector('.salv-quick').onclick = (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      if (b.dataset.r === 'none') sel.clear(); else for (const it of items) if (it.rar === b.dataset.r && !it.set && !it.ench && !(it.runes || []).length) sel.add(it.id);
      draw(); quote();
    };
    box.append(gridWrap, foot); draw(); quote();
    return box;
  }
  // Вещь в кузнице: поглощение (+1 ★) или вещь комплекта по чертежу. Повышения редкости нет (12.12)
  let upSel = null;
  async function upgradeBody(itemId) {
    const inv = await Bag.refresh();
    const items = inv.items.filter((i) => i.loc !== 'wh' && i.cat !== 'rune' && i.cat !== 'bag');
    if (itemId) upSel = itemId;
    const box = document.createElement('div');
    box.innerHTML = '<p class="sheet-hint">Выберите вещь: легендарная и лучше может поглотить такую же вещь (+1 ★). Редкость вещи здесь не меняется — вещи куются по чертежам (вкладка «📜 Ковка»).</p>';
    if (!items.length) { box.insertAdjacentHTML('beforeend', soon('Нет подходящих вещей')); return box; }
    let it = items.find((i) => i.id === upSel);
    if (!it) { it = items.find((i) => Bag.isEquipped(i)) || items[0]; upSel = it.id; }
    const reload = async () => box.replaceWith(await upgradeBody());
    const r = await Bag.act('craftInfo', { id: it.id });
    const need = (cells, gold) => cells.map((m) => `<div class="cr-slot ${m.have >= m.need ? 'ok' : 'no'}"><div class="cr-cell">${Bag.cell({ ...m, n: 1 })}</div><small>${m.name} <b>${m.have}/${m.need}</b></small></div>`).join('')
      + `<div class="cr-slot ${inv.gold >= gold ? 'ok' : 'no'}"><div class="cr-cell"><button class="it" style="--rc:#d4a63c"><span><img class="it-art" src="assets/ui/ic_coin.webp" alt=""></span></button></div><small>Золото <b>${gold.toLocaleString('ru-RU')}</b></small></div>`;
    const panel = document.createElement('div');
    if (r.error) panel.innerHTML = soon(r.error);
    else {
      panel.innerHTML = `<div class="sh-row"><div class="up-head"><div class="up-cell">${Bag.cell(it)}</div><div><b style="color:${it.color}">${it.name}</b><small>${it.rarName}</small></div></div></div>
        ${r.absorb ? '' : '<p class="sheet-hint">Звёзды (+1 ★) получают легендарные и лучшие вещи — поглощая такую же вещь того же слота и редкости.</p>'}
        ${r.absorb ? `<div class="sh-row"><div class="ic-sec">✨ Поглощение: +1 ★ (сейчас ${it.dupes || 0} из ${r.absorb.cap}) · успех <b class="ab-ch">${Math.round(r.absorb.chance * 100)}%</b></div>
          <p class="sheet-hint">Вещь поглощает другую вещь того же слота и той же редкости — любого вида. Отданная вещь исчезает (вместе с заточкой). При неудаче вещь и ресурсы пропадают, звёзды остаются. Каждая следующая звезда дороже.</p>
          ${r.absorb.foods.length ? `<div class="ab-foods"></div><div class="cr-need">${need(r.absorb.cells, r.absorb.gold)}</div>
          ${r.absorb.chance < 1 ? `<p class="sheet-hint">🔷 Камни удачи (+${Math.round(r.absorb.stone.per * 100)}% каждый, у вас ${r.absorb.stones}): ${[0, 1, 2, 3].filter((n) => n <= Math.min(r.absorb.stone.max, r.absorb.stones)).map((n) => `<button type="button" class="l2-btn ab-st${n ? '' : ' on'}" data-st="${n}">${n}</button>`).join(' ')}</p>` : ''}
          <button type="button" class="l2-btn wide" data-ab="1" disabled>✨ Поглотить выбранную</button>` : '<p class="sheet-hint">Нет подходящих вещей: нужна ещё одна вещь этого слота и этой редкости (не надетая, без рун).</p>'}</div>` : ''}`;
      let food = null, stones = 0;
      panel.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); stones = +b.dataset.st;
        panel.querySelectorAll('[data-st]').forEach((x) => x.classList.toggle('on', x === b));
        panel.querySelector('.ab-ch').textContent = `${Math.round(Math.min(r.absorb.stone.cap, r.absorb.chance + stones * r.absorb.stone.per) * 100)}%`; }));
      const fbox = panel.querySelector('.ab-foods');
      if (fbox) {
        const ok = r.absorb.cells.every((m) => m.have >= m.need) && inv.gold >= r.absorb.gold;
        const draw = () => { fbox.innerHTML = ''; fbox.append(Bag.grid(r.absorb.foods, (x) => { food = x.id; draw(); const b = panel.querySelector('[data-ab]'); if (b) b.disabled = !ok; }, { selected: new Set(food ? [food] : []) })); };
        draw();
      }
      panel.onclick = async (e) => {
        const b = e.target.closest('button[data-ab]'); if (!b || b.disabled) return;
        if (b.dataset.ab && !confirm('Отдать выбранную вещь? Она исчезнет. При успехе эта вещь получит +1 ★, при неудаче пропадут вещь и ресурсы')) return;
        const res = await Bag.act('absorb', { id: it.id, food, stones });
        toast(res.error || res.toast);
        if (!res.error && !res.fail && window.Sfx) Sfx.play('reward');
        reload();
      };
    }
    box.append(panel);
    box.insertAdjacentHTML('beforeend', '<div class="ic-sec">Ваши вещи</div>');
    box.append(Bag.grid(items, (x) => { upSel = x.id; reload(); }, { selected: new Set([it.id]) }));
    return box;
  }
  // Ремонт: всё надетое разом или по одной вещи (новый баланс: −10% прочности за гибель)
  async function repairBody() {
    const inv = await Bag.refresh();
    const worn = inv.items.filter((i) => Bag.isEquipped(i) && i.repairCost > 0);
    const other = inv.items.filter((i) => !Bag.isEquipped(i) && i.repairCost > 0);
    const total = worn.reduce((a, i) => a + i.repairCost, 0);
    const box = document.createElement('div');
    box.innerHTML = `<p class="sheet-hint">При гибели надетые вещи теряют 10% прочности. Сломанная вещь (0%) не даёт силы, пока её не починят.</p>
      ${worn.length ? `<button type="button" class="l2-btn wide" id="repAll">🔧 Починить всё надетое (${worn.length}) · ${total.toLocaleString('ru-RU')} 💰</button>` : '<p class="sheet-hint">Надетые вещи целы 👍</p>'}`;
    const list = [...worn, ...other];
    if (list.length) box.append(Bag.grid(list, (it) => Bag.card(it, [[`🔧 Починить · ${it.repairCost.toLocaleString('ru-RU')} 💰`, async () => {
      const r = await Bag.act('repair', { id: it.id }); toast(r.error || r.toast); document.getElementById('itemCard').classList.add('hidden'); box.replaceWith(await repairBody()); }]])));
    const b = box.querySelector('#repAll');
    if (b) b.onclick = async () => { const r = await Bag.act('repair', { all: 1 }); toast(r.error || r.toast); box.replaceWith(await repairBody()); };
    return box;
  }
  function smithPanel(itemId) {
    // Из карточки вещи «⚒️ В кузницу» — сразу вкладка «Звёзды» с этой вещью
    open('🔨 Кузница', tabs([['📜 Ковка', () => bpBody()], ['✨ Звёзды', () => upgradeBody(itemId)], ['Разбор', () => salvageBody()], ['🔧 Ремонт', repairBody], ['💠 Руны', () => runesBody()], ['Лавка кузнеца', () => shopList('smith')], ['Купить руны', () => shopList('runes')]], itemId ? 1 : 0));
  }

  // ---------- Путь новичка: награды за уровни забираются кнопкой ----------
  async function newbiePanel(r) {
    if (!r || !r.newbie) r = await Bag.act('newbie');
    const N = r && r.newbie;
    if (!N) return toast((r && r.error) || 'Нет связи');
    window.NEWBIE = N;
    const hrs = (ms) => { const h = Math.ceil(ms / 36e5); return h >= 24 ? `${Math.floor(h / 24)} д ${h % 24} ч` : `${h} ч`; };
    const pend = N.pend || [];
    const box = el(`<p class="sheet-hint">${N.nb ? `Подарки новым героям. Награда открывается на своём уровне — заберите её здесь. Ваш уровень: <b>${N.level}</b>` : 'Награды за новые уровни — заберите их здесь.'}</p>
      ${pend.length ? `<div class="nb-list">${pend.map((x) => `<div class="nb-step ready"><span class="nb-ic">${x.icon}</span><div class="nb-txt"><b>${x.lvl} уровень · ${x.name}</b><small>${x.desc}</small></div>
        <button class="l2-btn nb-go" data-id="${x.id}">Забрать</button></div>`).join('')}</div>
        ${pend.length > 1 ? '<button class="l2-btn wide nb-go" data-id="all">🎁 Забрать всё</button>' : ''}` : ''}
      ${!N.nb ? '' : `<div class="nb-list">${N.steps.map((x) => `<div class="nb-step ${x.state}">
        <span class="nb-ic">${x.icon}</span><div class="nb-txt"><b>${x.lvl} уровень · ${x.name}</b><small>${x.lvl === 5 && N.xpLeft ? `Идёт: ещё ${hrs(N.xpLeft)}` : x.desc}</small></div>
        ${x.state === 'ready' ? `<button class="l2-btn nb-go" data-l="${x.lvl}">Забрать</button>` : x.state === 'got' ? '<i class="nb-ok">✔</i>' : `<em class="nb-lock">🔒 ${x.lvl} ур.</em>`}
      </div>`).join('')}
      ${N.gram ? `<div class="nb-step ${N.gram.got ? 'got' : ''}"><span class="nb-ic">🎁</span><div class="nb-txt"><b>${N.gram.lvl} уровень · ${N.gram.amt} GRAM</b><small>${N.gram.void ? 'Бонус списан: кошелёк уже получал его с другого аккаунта'
        : N.gram.got ? (N.gram.wdIn ? `На счёте. Вывод — через ${hrs(N.gram.wdIn)}` : 'На счёте — можно вывести') : 'Зачисляется сразу. Вывод — с 7-го дня аккаунта. Один на человека (по кошельку вывода)'}</small></div>
        ${N.gram.got ? '<i class="nb-ok">✔</i>' : `<em class="nb-lock">🔒 ${N.gram.lvl} ур.</em>`}</div>` : ''}
      <div class="nb-step ${N.half ? 'ready' : 'got'}"><span class="nb-ic">🔥</span><div class="nb-txt"><b>Призывы героя за полцены</b><small>${N.half ? `Ещё ${N.half} шт. по ${N.halfPrice} 💎` : 'Использованы'}</small></div>
        ${N.half ? '<button class="l2-btn" data-a="gacha">Призыв</button>' : '<i class="nb-ok">✔</i>'}</div>
      <div class="nb-step ${N.week === 'got' ? 'got' : ''}"><span class="nb-ic">🖼️</span><div class="nb-txt"><b>7 дней входа подряд</b><small>${N.week === 'got' ? 'Рамка первопроходца и мифическая вещь получены' : `Рамка первопроходца и мифическая вещь · серия ${N.streak} из 7`}</small></div>
        ${N.week === 'got' ? '<i class="nb-ok">✔</i>' : '<button class="l2-btn" data-a="login">Награда за вход</button>'}</div>
      </div>`}`);
    box.querySelectorAll('.nb-go').forEach((b) => { b.onclick = async () => {
      b.disabled = true;
      const x = await Bag.act('newbieClaim', b.dataset.id ? { id: b.dataset.id } : { lvl: +b.dataset.l });
      toast(x.error || x.toast);
      if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
      if (!x.error) Bag.refresh();
      newbiePanel(x.newbie ? x : null);
    }; });
    const ga = box.querySelector('[data-a="gacha"]'); if (ga) ga.onclick = () => PANELS.gacha();
    const lg = box.querySelector('[data-a="login"]'); if (lg) lg.onclick = () => loginPanel();
    if (!N.show) return close();
    open(N.nb ? '🌱 Путь новичка' : '🎁 Награды за уровень', box);
  }

  // ---------- Награда за вход: 7 дней подряд ----------
  async function loginPanel(r) {
    if (!r || !r.login) r = await Bag.act('login');
    if (!r.login) return toast(r.error || 'Нет связи');
    const L = r.login;
    const box = el(`<p class="sheet-hint">Заходите каждый день: награда растёт. Пропустите день — серия начнётся с первого дня. ${L.streak ? `Серия: <b>${L.streak}</b> дн. подряд` : ''}</p>
      <div class="login-grid">${L.days.map((d) => `<div class="login-day ${d.i < L.day || (L.done && d.i === L.day) ? 'got' : d.i === L.day ? 'today' : ''} ${d.big ? 'big' : ''}">
        <b>День ${d.i + 1}</b>${d.nb ? '<img src="assets/ui/ava/pathfinder.webp?v=1" alt="">' : d.art ? `<img src="assets/items/mat_${d.art}.webp" alt="" onerror="this.remove()">` : `<img src="assets/ui/ic_gift.webp" alt="">`}
        <small>${d.items.join('<br>')}</small>${d.i < L.day || (L.done && d.i === L.day) ? '<i>✔</i>' : ''}</div>`).join('')}</div>
      ${L.card ? '<button class="l2-btn wide" id="loginCard">📅 Карта месяца: забрать 💎 100</button>' : ''}
      <button class="l2-btn wide" id="loginGo" ${L.done ? 'disabled' : ''}>${L.done ? 'Получено — приходите завтра' : `🎁 Забрать награду дня ${L.day + 1}`}</button>`);
    const lc = box.querySelector('#loginCard');
    if (lc) lc.onclick = async () => { const x = await Bag.act('cardClaim'); toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward'); loginPanel(); };
    box.querySelector('#loginGo').onclick = async () => {
      const x = await Bag.act('loginClaim');
      toast(x.error || x.toast);
      if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
      if (!x.error) Bag.refresh();
      loginPanel(x);
    };
    open('🎁 Награда за вход', box);
  }

  // ---------- Внешний вид: цвет имени, сияние, рамка аватара (за самоцветы) ----------
  async function looksPanel(r) {
    if (!r || !r.cosm) r = await Bag.act('cosmetics');
    if (!r.cosm) return toast(r.error || 'Нет связи');
    const C = r.cosm;
    const box = el(`<p class="sheet-hint">Видно всем игрокам: цвет имени и сияние под героем. Рамка — у вашего портрета. На силу не влияет. В каждом разделе две вещи за самоцветы (у вас ${C.gems} 💎), остальные — за GRAM из GRAM-кошелька.</p>`);
    const KIND = { name: 'Цвет имени', aura: 'Сияние под героем', frame: 'Рамка портрета' };
    // 2.01: стили окон — примерка сразу меняет окна (до закрытия окна), покупка — ⭐ или GRAM, навсегда
    { box.append(el(`<div class="ic-sec" id="lkUi">🖼️ Стиль окон</div><p class="sheet-hint">Рамки окон, заголовки и кнопки. Видно только вам. «Примерить» — посмотреть прямо сейчас</p>`));
      for (const it of C.list.filter((x) => x.kind === 'ui')) {
        const on = C.cur.ui === it.key;
        const sl = C.sale, pg = sl ? Math.round(it.gram * (1 - sl.off) / 1e7) * 1e7 : it.gram, px = sl ? Math.round(it.xtr * (1 - sl.off)) : it.xtr;
        const price = sl ? `<s>${gfmt(it.gram)}</s> ${gfmt(pg)} GRAM · <s>${it.xtr}</s> ${px} ⭐ · 🔥 −${Math.round(sl.off * 100)}% до ${new Date(sl.until).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}` : `${gfmt(it.gram)} GRAM · ${it.xtr} ⭐`;
        const tl = it.trial && !it.owned ? `⏳ Пробно: ещё ${Math.max(1, Math.ceil((it.trial - Date.now()) / 864e5))} дн.${on ? ' · надето' : ''}<br>` : '';
        const row = el(`<div class="tw-ev"><span class="tw-ev-i"><img class="ui-skin-pic" src="assets/ui/skin/${it.key}_frame.webp" alt=""></span><div><b>${it.name}</b><small>${it.owned ? (on ? '✔ Надето' : 'Куплено') : tl + price}</small></div>
          ${it.owned ? '' : it.trial ? `<button class="l2-btn ghost" data-set>${on ? 'Снять' : 'Надеть'}</button>` : '<button class="l2-btn ghost" data-try>Примерить</button>'}<button class="l2-btn" data-go>${!it.owned ? 'Купить' : on ? 'Снять' : 'Надеть'}</button></div>`).firstElementChild;
        const ss = row.querySelector('[data-set]');
        if (ss) ss.onclick = async () => { const x = await Bag.act('cosmeticSet', { kind: 'ui', id: on ? null : it.key }); toast(x.error || x.toast); if (x.cosm) { UiSkin.set(x.cosm.cur.ui); looksPanel(x); } };
        const tr = row.querySelector('[data-try]');
        if (tr) tr.onclick = () => { const was = UiSkin.preview === it.key; UiSkin.try(was ? null : it.key); box.querySelectorAll('[data-try]').forEach((q) => { q.textContent = 'Примерить'; }); if (!was) tr.textContent = 'Вернуть'; if (!was) toast('Примерка: так будут выглядеть окна. Закроете окно — вернётся прежний'); };
        row.querySelector('[data-go]').onclick = async () => {
          if (!it.owned) return Pay.buy('ui_' + it.key, { toast, onPaid: async () => { const x = await Bag.act('cosmetics'); if (x.cosm) { UiSkin.set(x.cosm.cur.ui); looksPanel(x); } } });
          const x = await Bag.act('cosmeticSet', { kind: 'ui', id: on ? null : it.key });
          toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
          if (x.cosm) { UiSkin.set(x.cosm.cur.ui); looksPanel(x); }
        };
        box.append(row);
      }
    }
    for (const kind of ['name', 'aura', 'frame']) {
      box.append(el(`<div class="ic-sec">${KIND[kind]}</div>`));
      for (const it of C.list.filter((x) => x.kind === kind)) {
        const on = C.cur[kind] === it.key;
        const sw = kind === 'frame' ? `<img class="look-fr" src="assets/ui/ava/${it.key}.webp?v=2" alt="">` : `<i class="look-sw ${kind}" style="--c:${it.color}"></i>`;
        const tl = it.trial && !it.owned ? `⏳ Пробно: ещё ${Math.max(1, Math.ceil((it.trial - Date.now()) / 864e5))} дн.${on ? ' · надето' : ''} · ` : '';
        const row = el(`<div class="tw-ev"><span class="tw-ev-i">${sw}</span><div><b ${kind === 'name' ? `style="color:${it.color}"` : ''}>${it.name}</b><small>${it.owned ? (on ? '✔ Надето' : 'Куплено') : tl + (it.gram ? `${gfmt(it.gram)} GRAM` : `${it.price} 💎`)}</small></div>
          ${it.trial && !it.owned ? `<button class="l2-btn ghost" data-set>${on ? 'Снять' : 'Надеть'}</button>` : ''}<button class="l2-btn" data-go>${!it.owned ? 'Купить' : on ? 'Снять' : 'Надеть'}</button></div>`).firstElementChild;
        const ts = row.querySelector('[data-set]');
        if (ts) ts.onclick = async () => { const x = await Bag.act('cosmeticSet', { kind, id: on ? null : it.key }); toast(x.error || x.toast); if (x.cosm) looksPanel(x); };
        row.querySelector('[data-go]').onclick = async () => {
          if (!it.owned && it.gram && !(await askGram(`Купить «${it.name}» за ${gfmt(it.gram)} GRAM?`))) return;
          const x = !it.owned ? await Bag.act('cosmeticBuy', { id: it.id }) : await Bag.act('cosmeticSet', { kind, id: on ? null : it.key });
          toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
          if (x.needGram) return walletPanel(0);
          if (x.cosm) looksPanel(x);
        };
        box.append(row);
      }
    }
    open('✨ Внешний вид', box);
  }

  // ---------- Поручители (задания у NPC) ----------
  async function npcPanel(id, view) {
    const v = view || await Bag.act('npcView', { npc: id });
    if (!v || v.error) { toast((v && v.error) || 'NPC недоступен'); return; }
    const sk = window.Skins && Skins.get(v.skin), q = v.quest;
    const pic = `assets/npc/portrait_${id}.webp?v=1`; // нарисованный портрет поручителя; нет — портрет героя
    const box = el(`<div class="npc-head"><img src="${pic}" alt="" onerror="${sk && sk.portrait ? `this.onerror=null;this.src='${sk.portrait}'` : 'this.remove()'}"><div><b>${v.name} ${v.title}</b><p>«${v.hello}»</p></div></div>
      ${q ? `<div class="npc-q ${q.ready ? 'ready' : ''}"><div class="npc-qt">${q.daily ? '🔁 Поручение дня' : `📜 Поручение ${v.step} из ${v.total}`}</div>
        <b>${q.name}</b><p>${q.desc}</p>
        ${q.acc || q.collect ? `<div class="tw-prog"><i style="width:${Math.min(100, q.prog / q.goal * 100)}%"></i><em>${q.prog} / ${q.goal}</em></div>` : ''}
        <div class="npc-rw"><small>Награда:</small> ${q.reward.map((r) => `<span>${r}</span>`).join('')}</div>
        ${q.minLv && v.lvl < q.minLv && !q.acc ? `<p class="npc-low">🔒 Нужен ${q.minLv} уровень героя (сейчас ${v.lvl})</p>` : ''}
        <button class="l2-btn wide" id="npcBtn" ${(q.minLv && v.lvl < q.minLv && !q.acc) || (q.acc && !q.ready) ? 'disabled' : ''}>${q.ready ? '✅ Сдать поручение' : q.acc ? 'Выполняется…' : '📜 Взять поручение'}</button></div>`
      : `<div class="npc-q"><b>На сегодня всё</b><p>Вы выполнили все мои поручения. Приходите завтра — будет новое поручение дня.</p></div>`}`);
    const b = box.querySelector('#npcBtn');
    if (b) b.onclick = async () => {
      const r = await Bag.act(q.ready ? 'npcTurnIn' : 'npcAccept', { npc: id });
      toast(r.error || r.toast);
      if (window.Sfx) Sfx.play(r.error ? 'error' : r.reward ? 'reward' : 'click');
      if (r.view) npcPanel(id, r.view);
      if (window.gameScene && window.gameScene.refreshNpcMarks) window.gameScene.refreshNpcMarks();
    };
    open(`📜 ${v.name}`, box);
  }

  // ---------- Дом ремёсел (на месте лавки алхимика): профессии, ветки, задание дня, копии чертежей, мастера ----------
  const cft = (op, x = {}) => new Promise((res) => ctx.socket.emit('craft', { op, ...x }, res));
  async function craftPanel(tab = 0) {
    const R = await cft('info');
    if (!R || R.error) return toast((R && R.error) || 'Нет связи');
    const P = R.prof, again = (i = 0) => craftPanel(i);
    const doIt = async (op, x, i) => {
      let r = await cft(op, x);
      if (r && r.confirm) { if (!confirm(r.confirm)) return; r = await cft(op, { ...x, sure: 1 }); }
      if (!r) return toast('Нет связи');
      if (r.error) { if (window.Sfx) Sfx.play('error'); toast(r.error); if (r.needScroll) scrollBuy(); return; }
      if (r.toast) toast(r.toast);
      if (window.Sfx) Sfx.play('reward');
      again(i);
    };
    const scrollBuy = () => buyStars('profScroll', () => again(0));
    const PROF_PIC = { gath: 1, craft: 1, myst: 1 }; // картинки профессий: assets/ui/act_<id>.webp
    const card = (b, btn) => `<div class="nb-step ${b.soon ? 'done' : ''}">${PROF_PIC[b.id] ? `<img class="act-ic" src="assets/ui/act_${b.id}.webp" alt="">` : ''}<div class="nb-txt"><b>${b.icon ? b.icon + ' ' : ''}${b.name}${b.soon ? ' · скоро' : ''}</b><small>${b.desc}</small></div>${btn || ''}</div>`;
    // Профессия: выбор, уровень, бонусы, ветки, задание дня
    const mine = () => {
      if (!P) {
        const box = el(`<p class="sheet-hint">Выберите профессию — одну на весь аккаунт. 100 уровней ремесла, на 30 и 60 уровне — выбор ветки. Каждые 5 уровней ремесло сильнее.</p>`);
        for (const x of R.profs) {
          const row = el(card(x, x.soon ? '' : '<button class="l2-btn nb-go">Выбрать</button>')).firstElementChild;
          row.querySelector('small').insertAdjacentHTML('beforeend', x.b30.length ? `<br>30 ур.: ${x.b30.map((b) => `${b.name}${b.soon ? ' (скоро)' : ''}`).join(' / ')}` : '');
          const b = row.querySelector('button'); if (b) b.onclick = () => doIt('pick', { id: x.id }, 0);
          box.append(row);
        }
        return box;
      }
      const pct = P.need ? Math.min(100, Math.floor((P.xp / P.need) * 100)) : 100;
      const box = el(`<div class="pass-head">${PROF_PIC[P.id] ? `<img class="act-ic big" src="assets/ui/act_${P.id}.webp" alt="">` : ''}<b>${P.icon} ${P.title} · ${P.lv} уровень ремесла</b><small>${P.need ? `Опыт: ${P.xp.toLocaleString('ru-RU')} / ${P.need.toLocaleString('ru-RU')}` : 'Высший уровень'}</small><div class="br-hp" style="height:10px;margin-top:4px"><i style="width:${pct}%"></i></div></div>
        <div class="ic-sec">Сейчас</div><div class="tw-banner items">${P.effects.map((e) => `<small>• ${e}</small>`).join('') || '<small>Бонусы появятся с 5 уровня ремесла</small>'}</div>
        ${P.next.length ? `<div class="ic-sec">На ${P.nextLv} уровне</div><div class="tw-banner">${P.next.map((e) => `<small>• ${e}</small>`).join('')}</div>` : ''}
        <div class="pf-pick"></div><div class="ic-sec">Задание дня</div><div class="pf-dq"></div><div class="pf-more"></div>`);
      // Выбор ветки
      const pk = box.querySelector('.pf-pick');
      for (const [at, list, cur] of [[30, P.pick30, P.b30], [60, P.pick60, P.b60]]) {
        if (!list) continue;
        pk.insertAdjacentHTML('beforeend', `<div class="ic-sec">Ветка ${at} уровня${cur ? '' : ' — выберите'}</div>`);
        for (const b of list) {
          const on = b.id === cur;
          const row = el(card(b, on ? '<span class="ok">✓</span>' : b.soon ? '' : `<button class="l2-btn nb-go">${cur ? '📜 Сменить' : 'Выбрать'}</button>`)).firstElementChild;
          const bt = row.querySelector('button'); if (bt) bt.onclick = () => doIt('branch', { id: b.id }, 0);
          pk.append(row);
        }
      }
      // Задание дня
      const q = P.daily, dq = box.querySelector('.pf-dq');
      if (q) {
        const row = el(`<div class="nb-step ${q.claimed ? 'done' : q.prog >= q.goal ? 'ready' : ''}"><div class="nb-txt"><b>${q.text}</b><small>${q.prog} / ${q.goal} · награда: ${q.reward.gold.toLocaleString('ru-RU')} 💰 и ${q.reward.xp.toLocaleString('ru-RU')} опыта ремесла</small></div>
          ${q.claimed ? '<span class="ok">✓</span>' : q.prog >= q.goal ? '<button class="l2-btn nb-go">Забрать</button>' : ''}</div>`).firstElementChild;
        const b = row.querySelector('button'); if (b) b.onclick = () => doIt('claim', {}, 0);
        dq.append(row);
      }
      // Свиток и смена профессии
      const more = box.querySelector('.pf-more');
      more.insertAdjacentHTML('beforeend', `<div class="tw-banner items"><b>📜 Свиток перемены пути · у вас: ${R.scrolls}</b><small>Сменить уже выбранную ветку 30 или 60 уровня, сохранив уровень ремесла.</small><button class="l2-btn pf-scroll">${R.scrollPrice ? Pay.price(R.scrollPrice) : 'Купить'}</button></div>
        <button class="l2-btn wide pf-change">Сменить профессию (уровень начнётся с 1)</button>`);
      more.querySelector('.pf-scroll').onclick = scrollBuy;
      more.querySelector('.pf-change').onclick = () => {
        const w = el('<p class="sheet-hint">Новая профессия начнётся с 1 уровня ремесла.</p>');
        for (const x of R.profs.filter((x) => x.id !== P.id)) {
          const row = el(card(x, x.soon ? '' : '<button class="l2-btn nb-go">Выбрать</button>')).firstElementChild;
          const b = row.querySelector('button'); if (b) b.onclick = () => doIt('pick', { id: x.id }, 0);
          w.append(row);
        }
        const back = el('<button class="l2-btn wide">← Назад</button>').firstElementChild; back.onclick = () => again(0); w.append(back);
        open('🛠️ Дом ремёсел', w);
      };
      return box;
    };
    // Чертёжник: копии своих чертежей
    const copies = async () => {
      const C = await cft('copyList');
      const box = el(`<p class="sheet-hint">Копии ваших чертежей: сегодня ${C.used || 0} / ${C.max || 0}. Чертёж остаётся у вас, копия — в сумку. Копию можно продать или отдать мастеру.${C.up ? ` Шанс, что копия выйдет старшей редкости мира: ${C.up}%; у древних — шанс второй копии ${+(C.up / 2).toFixed(1)}%.` : ''}</p>`);
      if (!C.list.length) box.insertAdjacentHTML('beforeend', soon('Нет чертежей — они падают с монстров данжей'));
      for (const b of C.list) {
        const row = el(`<div class="nb-step ${b.why ? 'done' : ''}"><div class="nb-txt"><b style="color:${b.color}">${b.name}</b><small>${b.why || `${b.gold.toLocaleString('ru-RU')} 💰 · ${b.mats.map((m) => `${m.icon} ${m.name} ${m.have}/${m.need}`).join(', ')}`}</small></div>${b.why ? '' : '<button class="l2-btn nb-go">Копия</button>'}</div>`).firstElementChild;
        const bt = row.querySelector('button'); if (bt) bt.onclick = () => doIt('copy', { id: b.id }, 1);
        box.append(row);
      }
      return box;
    };
    // Мистик: слияние рун (Рунолог ещё выбирает вид и вырезает руны)
    const RN = { common: 'обычные', rare: 'редкие', epic: 'эпические', legendary: 'легендарные', ancient: 'древние' };
    const WN = ['I', 'II', 'III', 'IV'];
    const runes = async () => {
      const C = await cft('runeList'), sel = [];
      const box = el(`<p class="sheet-hint">Три руны одной редкости и одного мира → одна руна следующей редкости того же мира. Руны должны лежать в сумке. Из личной руны выходит личная.<br>Сегодня: ${C.used || 0} / ${C.max || 0}</p>
        <div class="tw-banner items">${Object.entries(C.cost || {}).map(([r, c]) => `<small>${c.ok ? '•' : '🔒'} ${RN[r]} → ${RN[c.to] || 'мифическая'}: ${c.ok ? `${c.gold.map((g, i) => `${WN[i]} ${g.toLocaleString('ru-RU')}`).join(' · ')} 💰` : r === 'ancient' ? 'Рунолог с 80 уровня' : `с ${c.lv} уровня`}</small>`).join('')}</div>
        <div class="ic-sec">Выбрано: <span class="fu-n">0</span> / 3</div><div class="fu-sel"></div>
        ${C.runer ? `<select class="fu-tpl"><option value="">Вид новой руны — случайный</option>${C.tpls.map((t) => `<option value="${t.id}">${t.icon} ${t.name}</option>`).join('')}</select>` : ''}
        <button class="l2-btn wide fu-go" disabled>✨ Слить</button><div class="ic-sec">Ваши руны</div><div class="fu-list"></div>`);
      const left = (r) => r.n - sel.filter((x) => x === r).length;
      const draw = () => {
        box.querySelector('.fu-n').textContent = sel.length;
        box.querySelector('.fu-sel').innerHTML = sel.map((r) => `<small style="color:${r.color}">${r.icon} ${r.name}${r.bound ? ' 🔒' : ''}</small>`).join('<br>');
        box.querySelector('.fu-go').disabled = sel.length !== 3;
        box.querySelectorAll('.fu-list .nb-step').forEach((row, i) => { row.querySelector('em').textContent = `×${left(C.list[i])}`; });
      };
      if (!C.list.length) box.querySelector('.fu-list').insertAdjacentHTML('beforeend', soon('Нет рун в сумке — они падают с «жёлтых» монстров, полубоссов и боссов, продаются в лавке'));
      for (const r of C.list) {
        const row = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${r.color}">${r.icon} ${r.name}</b><small>${RN[r.rar] || r.rar} · мир ${WN[r.tier - 1]}${r.bound ? ' · личная' : ''}</small></div><em>×${r.n}</em></div>`).firstElementChild;
        row.onclick = () => {
          const i = sel.lastIndexOf(r);
          if (left(r) > 0 && sel.length < 3) sel.push(r); else if (i >= 0) sel.splice(i, 1);
          draw();
        };
        box.querySelector('.fu-list').append(row);
      }
      box.querySelector('.fu-go').onclick = () => doIt('fuse', { ids: sel.map((r) => r.id), tpl: (box.querySelector('.fu-tpl') || {}).value || '' }, RUNE_TAB);
      if (C.carve) {
        const cv = el(`<div><div class="ic-sec">🔪 Вырезать руну (личная, тратит слияние дня)</div>
          <select class="cv-r">${Object.keys(C.carve).map((r) => `<option value="${r}">${RN[r]}</option>`).join('')}</select>
          <select class="cv-t">${WN.map((w, i) => `<option value="${i + 1}">мир ${w}</option>`).join('')}</select>
          <select class="cv-tpl"><option value="">случайная</option>${C.tpls.map((t) => `<option value="${t.id}">${t.icon} ${t.name}</option>`).join('')}</select>
          <small class="cv-c"></small><button class="l2-btn wide cv-go">🔪 Вырезать</button></div>`).firstElementChild;
        const q = (c) => cv.querySelector(c);
        const cost = () => { const c = C.carve[q('.cv-r').value][q('.cv-t').value - 1]; q('.cv-c').textContent = `Цена: ${c.gold.toLocaleString('ru-RU')} 💰 и эссенция мира ×${c.ess} (у вас ${c.have})`; };
        q('.cv-r').onchange = cost; q('.cv-t').onchange = cost; cost();
        q('.cv-go').onclick = () => doIt('carve', { rar: q('.cv-r').value, tier: +q('.cv-t').value, tpl: q('.cv-tpl').value }, RUNE_TAB);
        box.append(cv);
      }
      return box;
    };
    // Алхимик: зелья и эликсиры из трав
    const alchemy = async () => {
      const B = await cft('brewList');
      const box = el(`<p class="sheet-hint">Травы собирают на точках «Лунные травы» в городах и данжах (Травнику — больше), их продают в Торговом доме. Ваши зелья и эликсиры — ${['', 'I', 'II', 'III', 'IV'][B.tier || 1]} ступени${B.next ? ` (следующая — с ${B.next} уровня ремесла)` : ' (высшая)'}: сильнее лавочных, их можно продавать в Торговом доме.</p>
        <div class="tw-banner items">${(B.herbs || []).map((h) => `<small>${h.icon} ${h.name}: ${h.have}</small>`).join('')}</div>`);
      for (const r of B.list || []) {
        const row = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${r.color}">${r.icon} ${r.name}${r.n > 1 ? ` ×${r.n}` : ''}</b><small>${r.need.map((h) => `${h.icon} ${h.have}/${h.n}`).join(' · ')} · ${r.gold.toLocaleString('ru-RU')} 💰 · у вас ${r.have}${r.dbl ? ` · двойная ${r.dbl}%` : ''}<br>${r.desc || ''}</small></div><button class="l2-btn nb-go">Сварить</button><button class="l2-btn nb-go">×5</button></div>`).firstElementChild;
        const [b1, b5] = row.querySelectorAll('button');
        b1.onclick = () => doIt('brew', { id: r.id, n: 1 }, BREW_TAB);
        b5.onclick = () => doIt('brew', { id: r.id, n: 5 }, BREW_TAB);
        box.append(row);
      }
      return box;
    };
    // Повар: готовка еды и покупка специй
    const kitchen = async () => {
      const K = await cft('cookList');
      const box = el(`<p class="sheet-hint">Еда — баф на 1 час: действует вместе с эликсирами и не пропадает при гибели. Одновременно — одно блюдо: то же продлевает, другое заменяет.${K.double ? ` Шанс двойной порции: ${K.double}%.` : ''}</p>
        <div class="tw-banner items">${(K.ingr || []).map((h) => `<small>${h.icon} ${h.name}: ${h.have}</small>`).join('')}<small>🥩 мясо — с монстров данжей, 🍄 грибы — у точек трав, 🧂 специи — с «жёлтых», полубоссов и боссов или здесь</small>
        <button class="l2-btn ck-sp1">🧂 Купить ×1 · ${(K.spice || 0).toLocaleString('ru-RU')} 💰</button><button class="l2-btn ck-sp5">×5</button></div>`);
      box.querySelector('.ck-sp1').onclick = () => doIt('spice', { n: 1 }, COOK_TAB);
      box.querySelector('.ck-sp5').onclick = () => doIt('spice', { n: 5 }, COOK_TAB);
      for (const r of K.list || []) {
        const row = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${r.color}">${r.icon} ${r.name} ×${r.n}</b><small>${r.need.map((h) => `${h.icon} ${h.have}/${h.n}`).join(' · ')} · ${r.gold.toLocaleString('ru-RU')} 💰 · у вас ${r.have}<br>${r.desc}</small></div><button class="l2-btn nb-go">Готовить</button><button class="l2-btn nb-go">×5</button></div>`).firstElementChild;
        const [b1, b5] = row.querySelectorAll('button');
        b1.onclick = () => doIt('cook', { id: r.id, n: 1 }, COOK_TAB);
        b5.onclick = () => doIt('cook', { id: r.id, n: 5 }, COOK_TAB);
        box.append(row);
      }
      return box;
    };
    // Зачарователь: свитки к заточке
    const enchant = async () => {
      const E = await cft('enchList');
      const box = el(`<p class="sheet-hint">Свитки кладут при заточке вещи (в сумке → вещь → «Заточить»). Сделано сегодня: ${E.used || 0} из ${E.max || 0}. Пыль — с разбора вещей, камни удачи — с боссов.</p>`);
      for (const r of E.list || []) {
        const row = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${r.color}">${r.icon} ${r.name}</b><small>${r.need.map((h) => `${h.icon} ${h.have}/${h.n}`).join(' · ')} · ${r.gold.toLocaleString('ru-RU')} 💰 · у вас ${r.have}<br>${r.desc}</small></div><button class="l2-btn nb-go">Сделать</button></div>`).firstElementChild;
        row.querySelector('button').onclick = () => doIt('enchMake', { id: r.id }, ENCH_TAB);
        box.append(row);
      }
      return box;
    };
    // Лучшие мастера и Зал славы
    const masters = async () => {
      const T = await cft('top');
      const box = document.createElement('div');
      for (const x of R.profs.filter((x) => !x.soon)) {
        const list = T.top[x.id] || [];
        box.insertAdjacentHTML('beforeend', `<div class="ic-sec">${x.icon} ${x.name}</div>`);
        if (!list.length) { box.insertAdjacentHTML('beforeend', '<small>Пока никого — станьте первым!</small>'); continue; }
        const t = el(`<div class="tour-top">${list.map((m, i) => `<div class="top-row"><span>${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span><b class="notr"></b><small>${m.t}</small><em>${m.lv}</em></div>`).join('')}</div>`).firstElementChild;
        t.querySelectorAll('b').forEach((b, i) => { b.textContent = list[i].name; });
        box.append(t);
      }
      box.insertAdjacentHTML('beforeend', '<div class="ic-sec">🏆 Зал славы — первые на сервере</div>');
      if (!T.fame.length) box.insertAdjacentHTML('beforeend', '<small>Пока пусто: первый, кто дойдёт до 30, 60 и 100 уровня ремесла, останется здесь навсегда.</small>');
      for (const f of T.fame) { const r = el('<div class="top-row"><span>🏆</span><b class="notr"></b><small></small></div>').firstElementChild; r.querySelector('b').textContent = f.name; r.querySelector('small').textContent = f.what; box.append(r); }
      return box;
    };
    // Доска заказов: ковка и копии у мастеров за ⭐ / GRAM
    const ORD_ST = { unpaid: 'ждёт оплаты', open: 'на доске', done: 'выполнен', failed: 'ковка не удалась', canceled: 'отменён', expired: 'срок вышел' };
    const ordPay = (id) => Pay.buy('ord', { bgId: id, onPaid: () => craftPanel(ORD_TAB), toast });
    const orders = async () => {
      const O = await cft('ordBoard');
      if (!O || O.error) return el(soon((O && O.error) || 'Нет связи'));
      const box = el(`<p class="sheet-hint">Закажите мастеру ковку или копию чертежа, зелья, еду, слияние рун или свиток заточки. Залог — ваши материалы и золото рецепта; плату за работу назначаете сами. Мастер получает плату в GRAM за вычетом ${Math.round(O.fee * 100)}% комиссии. Не взяли за ${O.days} дня или ковка не удалась — залог возвращается, плата — тем же способом: ⭐ — звёздами, GRAM — на баланс.</p>`);
      const nb = el('<button class="l2-btn wide">📝 Новый заказ</button>').firstElementChild; nb.onclick = () => ordForm(); box.append(nb);
      const row = (o, btn) => {
        const r = el(`<div class="nb-step ${o.why && !o.mine ? 'done' : ''}"><div class="nb-txt"><b style="color:${o.color || ''}">${o.label}: ${o.bp}</b><small></small></div>${btn || ''}</div>`).firstElementChild;
        const s = r.querySelector('small');
        const who = o.mine ? `${ORD_ST[o.st] || o.st}${o.master ? ` · мастер ${o.master}` : ''}${o.by ? ` · ${o.by}` : ''}` : `от ${o.name}${o.forMe ? ' · лично вам' : ''}`;
        s.textContent = `${o.stars.toLocaleString('ru-RU')} ⭐ (мастеру ${o.gram.toFixed(2)} GRAM) · ${who}${!o.mine && o.chance != null ? ` · шанс ${Math.round(o.chance * 100)}%` : ''}${!o.mine && o.why ? ` · ${o.why}` : ''}${o.what ? ` · ${o.what}` : ''}`;
        return r;
      };
      box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Мои заказы</div>`);
      if (!O.mine.length) box.insertAdjacentHTML('beforeend', '<small>Заказов нет</small>');
      for (const o of O.mine) {
        const r = row(o, o.st === 'unpaid' ? '<button class="l2-btn nb-go op">Оплатить</button><button class="l2-btn nb-go oc">✕</button>' : o.st === 'open' ? '<button class="l2-btn nb-go oc">Отменить</button>' : '');
        const bp = r.querySelector('.op'), bc = r.querySelector('.oc');
        if (bp) bp.onclick = () => ordPay(o.id);
        if (bc) bc.onclick = () => { if (confirm('Отменить заказ? Залог и плата вернутся.')) doIt('ordCancel', { id: o.id }, ORD_TAB); };
        box.append(r);
      }
      box.insertAdjacentHTML('beforeend', `<div class="ic-sec">Доска заказов${O.done ? ` · вы выполнили: ${O.done}` : ''}</div>`);
      if (!O.open.length) box.insertAdjacentHTML('beforeend', '<small>Пока пусто</small>');
      for (const o of O.open) {
        const r = row(o, o.why ? '' : '<button class="l2-btn nb-go">Выполнить</button>');
        const b = r.querySelector('button');
        if (b) b.onclick = () => { if (o.type !== 'forge' || o.chance >= 1 || confirm(`Шанс ковки ${Math.round(o.chance * 100)}%. При неудаче заказ закроется без платы. Ковать?`)) doIt('ordWork', { id: o.id }, ORD_TAB); };
        box.append(r);
      }
      return box;
    };
    // Новый заказ: сначала вид работы, потом что именно
    const ORD_KINDS = [['bp', '⚒️ Ковка или копия чертежа', 'По вашему чертежу — Мастер или Чертёжник'], ['brew', '⚗️ Зелья и эликсиры', 'Из ваших трав — Алхимик'],
      ['cook', '🍲 Еда', 'Из вашего мяса, грибов и специй — Повар'], ['fuse', '🔮 Слияние рун', '3 руны → руна выше — Мистик; вид новой руны выбирает только Рунолог'],
      ['ench', '📃 Свиток заточки или защиты', 'Делает только Зачарователь']];
    const ordForm = async () => {
      const F = await cft('ordForm');
      if (!F || F.error) return toast((F && F.error) || 'Нет связи');
      const w = el(`<p class="sheet-hint">Что заказать? Залог спишется сразу и вернётся, если заказ не выполнят.</p>`);
      for (const [k, t, sub] of ORD_KINDS) {
        const n = F.masters.filter((m) => (k === 'bp' ? m.kinds.includes('forge') : m.kinds.includes(k))).length;
        const r = el(`<div class="nb-step"><div class="nb-txt"><b>${t}</b><small>${sub} · мастеров: ${n}</small></div><button class="l2-btn nb-go">Выбрать</button></div>`).firstElementChild;
        r.querySelector('button').onclick = () => (k === 'bp' ? ordBps(F) : k === 'fuse' ? ordRunes(F) : ordRecs(F, k));
        w.append(r);
      }
      const bb = el('<button class="l2-btn wide">← Назад</button>').firstElementChild; bb.onclick = () => craftPanel(ORD_TAB); w.append(bb);
      open('📝 Новый заказ', w);
    };
    const ordBack = (w) => { const bb = el('<button class="l2-btn wide">← Назад</button>').firstElementChild; bb.onclick = () => ordForm(); w.append(bb); };
    const ordBps = (F) => {
      const w = el(`<p class="sheet-hint">Выберите свой чертёж.</p>`);
      if (!F.bps.length) w.insertAdjacentHTML('beforeend', soon('Нет чертежей — они падают с монстров данжей'));
      for (const b of F.bps) {
        const r = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${b.color}">${b.name}</b><small>Тир ${b.tier}${b.set ? ' · комплект' : ''}</small></div><button class="l2-btn nb-go">Выбрать</button></div>`).firstElementChild;
        r.querySelector('button').onclick = () => ordStep(b, F, () => craftPanel(ORD_TAB));
        w.append(r);
      }
      ordBack(w); open('📝 Новый заказ', w);
    };
    const matsTxt = (m) => m.map((x) => `${x.icon} ${x.name} ${x.have}/${x.need}`).join(', ');
    // Зелья, еда, свиток: рецепт из списка
    const ordRecs = (F, type) => {
      const w = el(`<p class="sheet-hint">${type === 'ench' ? 'Один свиток за заказ.' : 'За одну варку или готовку — столько штук, сколько в рецепте; у мастера бывает двойная порция. Алхимик варит зелья своей ступени (I–IV).'}</p>`);
      for (const r of F.rec[type] || []) {
        const ok = r.mats.every((m) => m.have >= m.need) && F.gold >= r.gold;
        const row = el(`<div class="nb-step ${ok ? '' : 'done'}"><div class="nb-txt"><b>${r.name}${r.n > 1 ? ` ×${r.n}` : ''}</b><small>${r.gold.toLocaleString('ru-RU')} 💰 · ${matsTxt(r.mats)}</small></div><button class="l2-btn nb-go">Выбрать</button></div>`).firstElementChild;
        row.querySelector('button').onclick = () => ordFinal(F, { type, rec: r.id }, `${r.name}${r.n > 1 ? ` ×${r.n}` : ''}`, r);
        w.append(row);
      }
      ordBack(w); open('📝 Новый заказ', w);
    };
    // Слияние: группа из трёх рун одной редкости и мира
    const ordRunes = (F) => {
      const w = el(`<p class="sheet-hint">Нужны 3 руны одной редкости и одного мира в сумке. Из личных рун выходит личная.</p>`);
      if (!F.runes.length) w.insertAdjacentHTML('beforeend', soon('Нет трёх одинаковых по редкости и миру рун'));
      for (const g of F.runes) {
        const row = el(`<div class="nb-step"><div class="nb-txt"><b style="color:${g.color}">3 руны · мир ${['', 'I', 'II', 'III', 'IV'][g.tier]}${g.bound ? ' · личные' : ''} (есть ${g.n})</b><small>${g.names} · залог ${g.gold.toLocaleString('ru-RU')} 💰 · мастеру нужен ${g.lv} уровень ремесла</small></div><button class="l2-btn nb-go">Выбрать</button></div>`).firstElementChild;
        row.querySelector('button').onclick = () => ordFinal(F, { type: 'fuse', runes: g.key }, `Слияние: 3 руны мира ${['', 'I', 'II', 'III', 'IV'][g.tier]}`, null);
        w.append(row);
      }
      ordBack(w); open('📝 Новый заказ', w);
    };
    // Последний шаг: сколько раз / вид руны, мастер, плата
    const ordFinal = (F, base, title, r) => {
      const type = base.type, many = type === 'brew' || type === 'cook';
      const w = el(`<div><div class="ic-sec">${title}</div>
        ${many ? '<div class="ic-sec">Сколько раз (1–10)</div><input class="ord-k" type="number" min="1" max="10" value="1"><small class="ord-c ord-cost"></small>' : r ? `<small class="ord-c">${r.gold.toLocaleString('ru-RU')} 💰 · ${matsTxt(r.mats)}</small>` : ''}
        ${type === 'fuse' ? '<div class="ic-sec">Вид новой руны (если мастер — Рунолог)</div><select class="ord-t"><option value="">Любой</option></select>' : ''}
        <div class="ic-sec">Мастер</div><select class="ord-m"><option value="">Любой мастер</option></select>
        <div class="ic-sec">Плата за работу, ⭐</div><input class="ord-s" type="number" min="10" max="10000" value="30">
        <button class="l2-btn wide ord-go">Создать и оплатить</button><button class="l2-btn wide ord-b">← Назад</button></div>`).firstElementChild;
      const sel = w.querySelector('.ord-m');
      for (const m of F.masters.filter((x) => x.kinds.includes(type))) { const o = document.createElement('option'); o.value = m.uid; o.textContent = `${m.name} · ${m.t} ${m.lv}${m.ord ? ` · заказов ${m.ord}` : ''}`; sel.append(o); }
      const ts = w.querySelector('.ord-t'); if (ts) for (const t of F.tpls) { const o = document.createElement('option'); o.value = t.id; o.textContent = `${t.icon} ${t.name}`; ts.append(o); }
      const kIn = w.querySelector('.ord-k'), costEl = w.querySelector('.ord-cost');
      const upd = () => { if (!kIn || !r) return; const k = Math.max(1, Math.min(10, Math.floor(+kIn.value || 1))); costEl.textContent = `Залог: ${(r.gold * k).toLocaleString('ru-RU')} 💰 · ${r.mats.map((m) => `${m.icon} ${m.name} ${m.have}/${m.need * k}`).join(', ')}`; };
      if (kIn) { kIn.oninput = upd; upd(); }
      w.querySelector('.ord-b').onclick = () => ordForm();
      w.querySelector('.ord-go').onclick = async () => {
        const res = await cft('ordNew', { ...base, k: kIn ? +kIn.value : 1, tpl: ts ? ts.value : '', stars: +w.querySelector('.ord-s').value, master: sel.value || null });
        if (!res || res.error) { if (window.Sfx) Sfx.play('error'); return toast((res && res.error) || 'Нет связи'); }
        await craftPanel(ORD_TAB);
        ordPay(res.id);
      };
      open('📝 Новый заказ', w);
    };
    const ordStep = (b, F, back) => {
      const cost = (e) => `${e.gold.toLocaleString('ru-RU')} 💰${e.mats.length ? ' · ' + e.mats.map((m) => `${m.icon} ${m.name} ${m.have}/${m.need}`).join(', ') : ''} · сам чертёж`;
      const w = el(`<div><div class="ic-sec" style="color:${b.color}">${b.name}</div>
        <label class="ord-l"><input type="radio" name="ot" value="forge" checked> ⚒️ Ковка: вещь по чертежу</label><small class="ord-c">${cost(b.forge)}</small>
        <label class="ord-l"><input type="radio" name="ot" value="copy"> 📜 Копия чертежа (Чертёжник)</label><small class="ord-c">${cost(b.copy)}</small>
        ${F.stones ? `<div class="ic-sec">🔷 Камни удачи в ковку (+${Math.round(F.stonePer * 100)}% к шансу каждый, у вас ${F.stones})</div><select class="ord-st">${Array.from({ length: Math.min(F.stoneMax, F.stones) + 1 }, (_, i) => `<option value="${i}">${i}</option>`).join('')}</select>` : ''}
        <div class="ic-sec">Мастер</div><select class="ord-m"><option value="">Любой мастер</option></select>
        <div class="ic-sec">Плата за работу, ⭐</div><input class="ord-s" type="number" min="10" max="10000" value="50">
        <button class="l2-btn wide ord-go">Создать и оплатить</button><button class="l2-btn wide ord-b">← Назад</button></div>`).firstElementChild;
      const sel = w.querySelector('.ord-m');
      for (const m of F.masters.filter((x) => x.kinds.includes('forge'))) { const o = document.createElement('option'); o.value = m.uid; o.textContent = `${m.name} · ${m.t} ${m.lv}${m.ord ? ` · заказов ${m.ord}` : ''}`; sel.append(o); }
      w.querySelector('.ord-b').onclick = () => ordBps(F);
      w.querySelector('.ord-go').onclick = async () => {
        const type = w.querySelector('input[name=ot]:checked').value;
        const stEl = w.querySelector('.ord-st'); // 25.12: камни удачи — только для ковки, уходят в залог
        const r = await cft('ordNew', { type, bp: b.id, stars: +w.querySelector('.ord-s').value, master: sel.value || null, stones: type === 'forge' && stEl ? +stEl.value : 0 });
        if (!r || r.error) { if (window.Sfx) Sfx.play('error'); return toast((r && r.error) || 'Нет связи'); }
        await back();
        ordPay(r.id);
      };
      open('📝 Новый заказ', w);
    };
    const list = [['🛠️ Моё ремесло', mine]];
    if (P && P.copies) list.push(['📜 Копии чертежей', copies]);
    const RUNE_TAB = list.length; if (P && P.runes) list.push(['🔮 Руны', runes]);
    const BREW_TAB = list.length; if (P && P.brew) list.push(['⚗️ Алхимия', alchemy]);
    const COOK_TAB = list.length; if (P && P.cook) list.push(['🍲 Кухня', kitchen]);
    const ENCH_TAB = list.length; if (P && P.ench) list.push(['📃 Свитки', enchant]);
    const ORD_TAB = list.length; list.push(['📋 Заказы', orders]);
    list.push(['🏆 Мастера', masters]);
    open('🛠️ Дом ремёсел', tabs(list, Math.min(tab, list.length - 1)));
  }

  const PANELS = {
    looks: looksPanel,
    login: loginPanel,
    newbie: newbiePanel,
    warehouse: warehousePanel,
    equip: () => shopPanel('equip', '⚔️ Снаряжение и припасы'),
    alchemy: craftPanel,
    supplies: () => shopPanel('equip', '⚔️ Снаряжение и припасы', 1),
    smith: smithPanel,
    runes: tavernPanel,
    lottery: (t) => lotteryPanel(t || 0),
    runeWork: runesPanel,
    trainer: trainerPanel,
    auction: () => tradeHousePanel(),
    market: () => gramMarketPanel(),
    wallet: (tab) => walletPanel(tab || 0),
    events: eventsPanel,
    gacha: gachaPanel,
    teleport: teleportPanel,
    arena: arenaPanel,
    arenaRank: rankPanel,
    survival: survivalPanel,
    pass: passPanel,
    store: storePanel,
  };

  // 31.12: набор новичка (или «Первый шаг», если набор уже недоступен) — в нужный момент: 5-й уровень, первая смерть.
  // Каждый повод — один раз, и не чаще раза в 6 часов
  async function offerStarter(reason) {
    try {
      const K = 'offerSeen', seen = JSON.parse(localStorage.getItem(K) || '{}');
      if (seen[reason] || Date.now() - (seen.last || 0) < 6 * 36e5) return;
      const s = await Bag.act('shopInfo');
      const o = s.starter ? { kind: 'starter', title: `🎁 Набор новичка · ещё ${Math.max(1, Math.floor(s.starter.left / 36e5))} ч`, desc: s.starter.desc, amount: s.starter.amount, art: 'chestSet5', note: 'Выгода больше 70% — один раз на аккаунт' }
        : s.step ? { kind: 'step', title: '👣 Первый шаг', desc: s.step.desc, amount: s.step.amount, art: 'gems1', note: 'Втрое выгоднее обычной цены — один раз на аккаунт' } : null;
      if (!o) return;
      seen[reason] = 1; seen.last = Date.now(); localStorage.setItem(K, JSON.stringify(seen));
      const box = el(`<div class="tw-banner hero offer has-art"><img class="tw-art" src="assets/ui/shop/${o.art}.webp" alt=""><b>${o.title}</b><small>${o.desc}</small><small class="ok">${o.note}</small>
        <button class="l2-btn" data-buy="${o.kind}">${Pay.price(o.amount)}</button></div>${s.firstBuy ? '<p class="sheet-hint">🎁 Первая покупка — за полцены</p>' : ''}`);
      box.querySelector('[data-buy]').onclick = () => buyStars(o.kind, () => close());
      open(reason === 'death' ? 'Станьте сильнее' : 'Особое предложение', box);
    } catch { /* не главное */ }
  }
  return {
    offerStarter,
    setContext: (c) => { ctx = { ...ctx, ...c }; },
    placeImg,
    // Розыгрыш вживую (событие lotLive): показать барабан и запомнить, что итог уже видели
    lotLive: (h) => { try { localStorage.setItem(SEEN_KEY, h.id); } catch { /* приватный режим */ } lotShow(h); },
    openPlace: (id, arg) => { if (!PANELS[id]) return; Promise.resolve().then(() => PANELS[id](arg)).catch((e) => { console.error(id, e); toast('Не удалось открыть — попробуйте ещё раз'); }); },
    openSalvage: async () => open('♻️ Разбор вещей', await salvageBody()), // из сумки — где угодно
    open, close, tabs, toast, brawlView, craftPanel, openNpc: (id) => npcPanel(id).catch((e) => { console.error('npc', e); toast('Не удалось открыть — попробуйте ещё раз'); }),
    lastTab: () => lastTabIdx,
    heroes: () => ctx.heroes,
    skillUnlock: () => ctx.skillUnlock,
    inTown: () => ctx.zone && ctx.zone.kind === 'town',
  };
})();
