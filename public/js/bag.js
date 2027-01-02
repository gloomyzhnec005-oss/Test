// Сумка героя: экипировка, предметы, карточка предмета.
// Все действия идут на сервер: socket.emit('act', { op, ... }, ответ)
window.Bag = (() => {
  const $ = (id) => document.getElementById(id);
  let socket = null, inv = null, onChange = () => {};
  const ROMAN = ['', 'I', 'II', 'III', 'IV'];
  const SLOT_ICONS = { weapon: '🗡️', helm: '⛑️', armor: '🛡️', gloves: '🧤', boots: '🥾', ring: '💍', ring2: '💍', amulet: '📿', bag: '🎒', cloak: '🧥', belt: '🎗️', earring: '💎' };
  const slotCat = (s) => (s === 'ring2' ? 'ring' : s); // во второе кольцо идёт вещь категории «кольцо»
  // Силуэт пустого слота: своя картинка, у второго кольца — как у первого, нет картинки — эмодзи
  const SLOT_ART = new Set(['weapon', 'helm', 'armor', 'gloves', 'boots', 'ring', 'amulet', 'bag', 'cloak', 'belt', 'earring', ...(window.SLOT_ART_EXTRA || [])]); // нарисованные силуэты слотов
  const ghost = (s) => { const k = SLOT_ART.has(s) ? 'slot_' + s : s === 'ring2' ? 'slot_ring' : null; return k ? `<img class="it-art slot-ghost" src="assets/items/${k}.webp" alt="${SLOT_ICONS[s]}">` : SLOT_ICONS[s] || '▫️'; };
  const ART = new Set(window.ITEM_ART || []);
  // Картинка предмета или эмодзи, если её ещё не нарисовали. Своя картинка мира: <кат>_<шаблон>_t<мир>, иначе общая
  const keys = (it) => [`${it.cat}_${it.tpl}_t${it.tier}`, it.cat + '_' + it.tpl, it.art, it.artFallback];
  const art = (it) => {
    // чертёж новой ковки: пергамент + картинка вещи поверх (рамки по редкостям — когда будут нарисованы)
    if (it.cat === 'mat' && it.bpCat) { const k = [`${it.bpCat}_${it.bpTpl}_t${it.tier}`, it.bpCat + '_' + it.bpTpl].find((x) => ART.has(x)); return `<span class="bp-ic">${ART.has('mat_bp') ? '<img class="it-art bp-bg" src="assets/items/mat_bp.webp" alt="">' : ''}${k ? `<img class="it-art bp-it" src="assets/items/${k}.webp" alt="">` : `<b class="bp-em">${it.icon}</b>`}</span>`; }
    // все чертежи — одна картинка; новые виды — своя картинка, иначе картинка похожего вида (art), иначе запасная (artFallback)
    const k = it.cat === 'mat' ? 'mat_' + (String(it.mat).startsWith('bp_') ? 'bp' : String(it.mat).replace(/^(shard[ELAM])\d$/, '$1').replace(/A\d$/, '')) : keys(it).find((x) => x && ART.has(x)) || it.cat + '_' + it.tpl;
    return ART.has(k) ? `<img class="it-art" src="assets/items/${k}.webp" alt="" draggable="false">` : it.icon;
  };
  const mini = (it) => { const k = keys(it).find((x) => x && ART.has(x)); return k ? `<img class="it-mini" src="assets/items/${k}.webp" alt="">` : it.icon; };
  const crest = (cls) => (ART.has('crest_' + cls) ? `<img class="it-mini" src="assets/items/crest_${cls}.webp" alt="">` : '◆');
  const ic = (k) => `<img class="ui-ic" src="assets/ui/ic_${k}.webp" alt="">`;
  const SOCKET = '<img class="it-mini" src="assets/items/ui_socket.webp" alt="">';
  const BASE_NAMES = { atk: ['Атака', ''], hp: ['Здоровье', ''] };

  const act = (op, data = {}) => new Promise((res) => {
    if (!socket) return res({ error: 'Нет связи' });
    socket.emit('act', { op, ...data }, (r) => { if (r && r.gold !== undefined && inv) inv.gold = r.gold; res(r || {}); });
  });
  async function refresh() {
    const r = await act('inv');
    if (r.inv) { inv = r.inv; onChange(inv); }
    return inv;
  }
  function toast(t) { if (window.Town) Town.toast(t); }

  // ---------- Отрисовка ----------
  const statName = (k) => (BASE_NAMES[k] || (inv && inv.attrs[k]) || [k, ''])[0];
  const statUnit = (k) => { const u = (BASE_NAMES[k] || (inv && inv.attrs[k]) || ['', ''])[1]; return u === '−%' ? '%' : u; };
  const statLine = (k, v) => `${statName(k)} ${(inv && inv.attrs[k] && inv.attrs[k][1] === '−%') ? '−' : '+'}${v}${statUnit(k)}`;
  // Подходит ли вещь классу текущего героя (кольца и амулеты — всем)
  const fitsClass = (it) => !it.classes || !inv || !inv.hero || !inv.hero.cls || it.classes.includes(inv.hero.cls);
  const fitsLevel = (it) => !it.reqLevel || !inv || !inv.hero || inv.hero.level >= it.reqLevel;
  const fitsHero = (it) => fitsClass(it) && fitsLevel(it);
  const clsPlain = (it) => (it.classes || []).map((c) => (inv && inv.classNames && inv.classNames[c]) || c).join(', ');
  const clsNames = (it) => (it.classes || []).map((c) => `<img class="ui-ic" src="assets/ui/cls_${c}.webp" alt="">${String((inv && inv.classNames && inv.classNames[c]) || c).replace(/^[^\p{L}]+/u, '')}`).join(', '); // значки классов (КЛ-1) вместо эмодзи
  const cell = (it, extra = '') => `<button class="it ${extra} ${!/other/.test(extra) && !fitsHero(it) ? 'nofit' : ''} ${it.set ? 'set' : ''} ${it.rar ? 'fr-' + it.rar : ''}" data-id="${it.id}" style="--rc:${it.color}">
      <span>${art(it)}</span>${it.dupes ? `<em title="Усилен дубликатами: +${it.dupes * 5}% к статам">★${it.dupes}</em>` : it.n > 1 ? `<em>×${it.n}</em>` : ''}${isEquipped(it) ? '<i class="eq-tag">✔ надето</i>' : ''}${it.runes && it.runes.length ? `<b>${it.runes.map(mini).join('')}</b>` : ''}${it.set ? '<s>◆</s>' : ''}${it.tier > 1 ? `<small class="it-w it-w${it.tier}">${ROMAN[it.tier] || it.tier}</small>` : ''}</button>`;
  function grid(items, onTap, opts = {}) {
    const box = document.createElement('div');
    box.className = 'it-grid';
    const RO = inv ? inv.rarOrder : [];
    const sorted = opts.keepOrder ? items : [...items].sort((a, b) => RO.indexOf(b.rar) - RO.indexOf(a.rar) || a.cat.localeCompare(b.cat));
    const pad = opts.fill ? Math.max(0, opts.fill - sorted.length) : 0;
    box.innerHTML = (sorted.map((it) => cell(it, `${opts.selected && opts.selected.has(it.id) ? 'sel' : ''} ${isEquipped(it) ? 'eq' : ''}`)).join('')
      || (opts.fill ? '' : `<div class="tw-soon" style="grid-column:1/-1">${opts.empty || 'Пусто'}</div>`)) + '<i class="it-none"></i>'.repeat(pad);
    if (opts.fill) box.classList.add('filled');
    box.onclick = (e) => { const b = e.target.closest('.it'); if (b) onTap(items.find((i) => i.id === b.dataset.id), b); };
    return box;
  }
  const isEquipped = (it) => inv && Object.values(inv.equip || {}).includes(it.id);
  const slotOf = (it) => inv && Object.keys(inv.equip || {}).find((s) => inv.equip[s] === it.id);

  const diff = (d) => (d ? `<u class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 10) / 10)}</u>` : '<u>=</u>');
  // Карточка предмета: статы, атрибуты, руны и кнопки действий
  const heroName = (id) => (Town.heroes()[id] || {}).name || id;
  // Блок комплекта в карточке: класс, герои, бонусы (активные подсвечены)
  function setBlock(it) {
    const s = it.set;
    if (!s) return '';
    const cl = s.classes || [s.cls], worn = (inv && inv.sets.counts[s.id]) || 0, mine = inv && cl.includes(inv.sets.cls);
    return `<div class="ic-sec">${cl.map(crest).join('')} ${s.name} · ${s.clsName} · надето ${worn} / ${s.pieces || 7}</div>
      <div class="ic-attr">Для героев: ${s.heroes.map(heroName).join(', ')}</div>
      ${mine ? '' : `<div class="ic-attr warn">Бонусы комплекта работают только у героев класса «${s.clsName}»</div>`}
      ${s.bonus.map(([n, st]) => `<div class="ic-rune ${mine && worn >= n ? 'on' : ''}">${n} предм.: ${Object.entries(st).map(([k, v]) => statLine(k, v)).join(', ')}</div>`).join('')}`;
  }
  function matCard(m, actions) {
    const wrap = $('itemCard'), c = wrap.querySelector('.item-card');
    c.style.setProperty('--rc', m.color);
    c.innerHTML = `<div class="ic-head"><span class="ic-icon">${art(m)}</span><div><b>${m.name}</b><small>${m.rarName}${m.link ? '' : ` · в наличии ${m.n}`}</small></div></div>
      <div class="ic-attr">${m.desc}</div><div class="ic-btns"></div>`;
    if (m.kind === 'bp' && !actions.some((x) => x[0] === '👁 Какая вещь выйдет')) actions = [['👁 Какая вещь выйдет', () => { bpPreview(m.mat || String(m.id).replace(/^mat:/, '')); return false; }], ...actions]; // 27.12
    addBtns(c, wrap, actions);
    wrap.classList.remove('hidden');
  }
  function addBtns(c, wrap, actions) {
    const btns = c.querySelector('.ic-btns');
    for (const [label, fn, cls] of [...actions, ['Закрыть', null, 'ghost']]) {
      const b = document.createElement('button');
      b.className = 'l2-btn ' + (cls || '');
      b.textContent = label;
      b.onclick = async () => { if (fn && (await fn()) === false) return; wrap.classList.add('hidden'); };
      btns.append(b);
    }
  }
  // Сравнение: сверху — что надето сейчас (все его статы), ниже у нового предмета — все статы обоих: и те, которых у нового нет
  const statKeys = (it, cmp) => { const ks = Object.keys(it.stats || {}); if (cmp) for (const k of Object.keys(cmp.stats || {})) if (!ks.includes(k)) ks.push(k); return ks; };
  const cmpBlock = (cmp) => `<div class="ic-cmp" style="--rc:${cmp.color}"><div class="ic-cmp-h">${mini(cmp)}<div><b>Надето: ${cmp.name}</b><small>${cmp.rarName}${cmp.ench ? ` · +${cmp.ench}` : ''}</small></div></div>
      <div class="ic-cmp-s">${Object.entries(cmp.stats || {}).map(([k, v]) => `<span>${statLine(k, v)}</span>`).join('')}</div>
      ${(cmp.attrs || []).length ? `<div class="ic-cmp-s">${cmp.attrs.map((a) => `<span>◆ ${statLine(a.k, a.v)}</span>`).join('')}</div>` : ''}</div>`;
  // Случайные атрибуты: у этой вещи и разница с таким же атрибутом надетой; чего у этой нет, а у надетой есть — серым
  function attrRows(it, cmp) {
    const sum = (list) => { const o = {}; for (const a of list || []) o[a.k] = (o[a.k] || 0) + a.v; return o; };
    const mine = sum(it.attrs), was = cmp ? sum(cmp.attrs) : {};
    const rows = it.attrs.map((a) => `<div class="ic-attr">◆ ${statLine(a.k, a.v)}${cmp ? diff(mine[a.k] - (was[a.k] || 0)) : ''}</div>`);
    if (cmp) for (const [k, v] of Object.entries(was)) if (!(k in mine)) rows.push(`<div class="ic-attr lost">◇ ${statLine(k, 0)} <small>(есть у надетого)</small>${diff(-v)}</div>`);
    return rows.join('') || '<div class="ic-attr">—</div>';
  }
  // 27.12: превью вещи из чертежа — та же карточка, что у вещи, плюс число случайных свойств
  async function bpPreview(id) {
    const r = await act('bpPreview', { id });
    if (r.error) { toast(r.error); return; }
    card(r.item, [], null);
    const b = $('itemCard').querySelector('.ic-btns');
    if (b && r.rnd) b.insertAdjacentHTML('beforebegin', `<div class="ic-attr">Плюс ${r.rnd} случайных свойства — выпадут при ковке</div>`);
  }
  function card(it, actions, cmp) {
    if (!inv) { refresh().then(() => card(it, actions, cmp)); return; } // справочники статов ещё не загружены
    if (it.cat === 'mat') return matCard(it, actions || []);
    actions = actions || [];
    // Сравнение с надетым — для любой вещи, откуда бы её ни открыли (сумка, склад, лавка, Торговый дом, чужой профиль)
    if (cmp === undefined) cmp = it.cat !== 'rune' && it.cat !== 'bag' && !isEquipped(it) && inv.equip ? (worn(it.cat) || (it.cat === 'ring' ? worn('ring2') : null)) || null : null;
    if (cmp && cmp.id === it.id) cmp = null;
    const wrap = $('itemCard');
    const c = wrap.querySelector('.item-card');
    const runes = it.cat === 'weapon' ? `<div class="ic-sec">Гнёзда для рун: ${it.runes.length} / ${it.sockets}</div>
      ${it.runes.map((r) => `<div class="ic-rune" style="color:${r.color}">${mini(r)} ${r.name} · ${Object.entries(r.stats).map(([k, v]) => statLine(k, v)).join(', ')}</div>`).join('')}
      ${`<div class="ic-rune empty">${SOCKET} пустое гнездо</div>`.repeat(Math.max(0, it.sockets - it.runes.length))}` : '';
    c.style.setProperty('--rc', it.color);
    c.innerHTML = `<div class="ic-head"><span class="ic-icon">${art(it)}</span><div><b>${it.name}</b>
        <small>${it.rarName} · ${inv.cats[it.cat]} · мир ${ROMAN[it.tier]}${it.dupes ? ` · дубликаты +${it.dupes * 5}%` : ''}${it.ench ? ` · заточка +${it.enchPct ?? it.ench * 4}%` : ''}</small></div></div>
      ${it.classes ? `<div class="ic-cls ${fitsClass(it) ? 'ok' : 'bad'}">${fitsClass(it) ? '✓' : '✕'} Для классов: ${clsNames(it)}${it.armor ? ` · ${it.armor}` : ''}</div>` : ''}
      ${it.reqLevel > 1 ? `<div class="ic-cls ${fitsLevel(it) ? 'ok' : 'bad'}">${fitsLevel(it) ? '✓' : '✕'} Требуемый уровень: ${it.reqLevel}${fitsLevel(it) ? '' : ` (у героя ${inv.hero.level})`}</div>` : ''}
      ${it.loot && it.cat === 'rune' ? '<div class="ic-cls bad">🔒 Личная руна — вставить в своё оружие можно, продать или передать нельзя. Оружие с личной руной тоже не продать, пока руну не извлечь</div>' : it.loot ? '<div class="ic-cls bad">🔒 Личная добыча — продать или передать нельзя. Не подходит? Разберите в кузнице: получите осколок и выкуйте из осколков вещь для себя или на продажу</div>' : it.bound ? '<div class="ic-cls bad">🔒 Привязана к вам — продать или передать нельзя</div>' : ''}
      ${it.smith ? `<div class="ic-cls">⚒️ Выковал: ${String(it.smith).replace(/[&<>"]/g, '')}</div>` : ''}
      ${it.mw ? `<div class="ic-cls ok">🔨 Работа мастера: +${it.mw}% к силе вещи</div>` : ''}
      ${it.trophy ? `<div class="ic-cls bad">🏴 Трофей из опасного данжа: передать — через ${Math.ceil((it.trophy - Date.now()) / 864e5)} дн.</div>` : ''}
      ${it.dur !== null && it.dur !== undefined ? `<div class="ic-cls ${it.dur > 30 ? 'ok' : 'bad'}">🔧 Прочность: ${it.dur}%${it.dur <= 0 ? ' — сломана, не даёт статов' : ''}</div>` : ''}
      ${setBlock(it)}
      ${it.cat === 'bag' ? `<div class="ic-sec">Сумка</div><div class="ic-stat">🎒 Вместимость инвентаря +${it.bagSlots} ячеек</div>` : ''}
      ${cmp ? cmpBlock(cmp) : ''}
      <div class="ic-gain"></div>
      <div class="ic-sec">Итоговые статы${cmp ? ' · ▲▼ — разница с надетым' : ''}</div>
      ${statKeys(it, cmp).map((k) => { const v = (it.stats || {})[k] || 0; return `<div class="ic-stat ${v ? '' : 'lost'}">${v ? statLine(k, v) : `${statLine(k, 0)} <small>(есть у надетого)</small>`}${cmp ? diff(v - ((cmp.stats || {})[k] || 0)) : ''}</div>`; }).join('')}
      <div class="ic-sec">Случайные атрибуты (${it.attrs.length})${cmp ? ' · ▲▼ — с надетым' : ''}</div>
      ${attrRows(it, cmp)}
      ${runes}
      <div class="ic-btns"></div>`;
    addBtns(c, wrap, actions);
    wrap.classList.remove('hidden');
    showGain(c, it);
  }
  // Что даст вещь в единицах: урон и здоровье героя до и после (сервер считает с заточкой, рунами, комплектами и
  // убывающей отдачей процентов) — «+30% атаки» превращается в понятные «+40 урона»
  async function showGain(c, it) {
    const box = c.querySelector('.ic-gain');
    if (!box || it.cat === 'rune' || it.cat === 'bag' || !inv.items.some((x) => x.id === it.id) || !fitsClass(it)) return;
    c.dataset.gainFor = it.id;
    const r = await act('gain', { id: it.id });
    const g = r && r.gain;
    if (!g || c.dataset.gainFor !== String(it.id) || !c.contains(box)) return;
    const part = (name, [a, b]) => { const d = b - a; return `${name} ${a.toLocaleString('ru-RU')} → <b>${b.toLocaleString('ru-RU')}</b>${d ? ` <span class="${d > 0 ? 'up' : 'down'}">(${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('ru-RU')})</span>` : ''}`; };
    box.innerHTML = g.lvl && !g.on ? '<div class="ic-sec">Если надеть</div><div class="ic-stat">Пока не даст статов — нужен уровень выше</div>'
      : `<div class="ic-sec">${g.on ? 'Если снять' : 'Если надеть'}</div><div class="ic-stat">⚔️ ${part('Урон', g.dmg)}</div><div class="ic-stat">❤️ ${part('Здоровье', g.hp)}</div>`;
  }
  $('itemCard').onclick = (e) => { if (e.target === $('itemCard')) $('itemCard').classList.add('hidden'); };

  // Стандартные действия с предметом
  function itemActions(it, ctx = {}) {
    const acts = [];
    const run = async (op, data, after) => { const r = await act(op, data); toast(r.error || r.toast || 'Готово'); await refresh(); if (after) after(r); return !r.error; };
    // Руна: вставить в надетое оружие сразу или выбрать оружие в рунной мастерской
    if (it.cat === 'rune') {
      const wpn = inv.items.find((i) => i.id === inv.equip.weapon);
      if (wpn && (wpn.runes || []).length < wpn.sockets) acts.push([`💠 Вставить в «${wpn.name}»`, async () => {
        const q = await act('socket', { weapon: wpn.id, rune: it.id, quote: 1 });
        if (!q.quote) return toast(q.error || 'Нет связи');
        if (!confirm(`Вставить «${it.name}» в «${wpn.name}» за ${q.quote.gold.toLocaleString('ru-RU')} 💰?\nИзвлечь руну потом будет дороже.`)) return;
        return run('socket', { weapon: wpn.id, rune: it.id }, ctx.after);
      }]);
      acts.push(['💠 Выбрать оружие для руны', () => { $('itemCard').classList.add('hidden'); Town.openPlace('runeWork', wpn && wpn.id); }]);
    }
    // Оружие: гнёзда для рун
    if (it.cat === 'weapon' && it.sockets) acts.push([`💠 Руны · ${(it.runes || []).length} / ${it.sockets}`, () => { $('itemCard').classList.add('hidden'); Town.openPlace('runeWork', it.id); }]);
    if (it.cat !== 'rune') {
      if (isEquipped(it)) acts.push(['Снять', () => run('unequip', { slot: slotOf(it) }, ctx.after)]);
      else if (!fitsClass(it)) acts.push([`🔒 Только для: ${clsPlain(it)}`, () => toast('Эту вещь может носить только другой класс')]);
      else if (!fitsLevel(it)) acts.push([`🔒 Нужен ${it.reqLevel} уровень`, () => toast(`Вещь откроется на ${it.reqLevel} уровне героя`)]);
      else acts.push(['Надеть', () => run('equip', { id: it.id, slot: ctx.slot }, ctx.after)]);
    }
    if (window.chatLinkItem) acts.push(['🔗 В чат', () => window.chatLinkItem(it)]); // ссылка на вещь в сообщении
    if (it.repairCost > 0) acts.push([`🔧 Починить · ${it.repairCost.toLocaleString('ru-RU')} 💰`, () => run('repair', { id: it.id }, ctx.after)]);
    // Заточка: цена, шанс, камень удачи (+10%) — с +4 есть риск; с +7 неудача снижает заточку на 1
    if (it.enchCost) {
      const c = it.enchCost, L = it.ench || 0, luckN = ((inv.mats || []).find((m) => m.mat === 'luckStone') || {}).n || 0;
      const matsTxt = Object.entries(c.mats).map(([k, n]) => { const m = (inv.mats || []).find((x) => x.mat === k); return `${m ? m.name : k} ×${n}`; }).join(', ');
      const ask = (luck) => {
        const ch = Math.round(Math.min(1, c.chance + (luck ? 0.1 : 0)) * 100);
        const risk = L >= 6 ? '\nНеудача: заточка упадёт на 1.' : ch < 100 ? '\nНеудача: заточка не изменится, ресурсы потратятся.' : '';
        if (!confirm(`Заточить «${it.name}» до +${L + 1}?\nЦена: ${c.gold} 💰${matsTxt ? ', ' + matsTxt : ''}${luck ? ', камень удачи' : ''}\nШанс: ${ch}%${risk}`)) return;
        run('enchant', { id: it.id, luck }, ctx.after);
      };
      acts.push([`⚒ Заточить до +${L + 1} · ${Math.round(c.chance * 100)}%`, () => ask(false)]);
      if (L >= 3 && luckN) acts.push([`⚒ С камнем удачи · ${Math.round(Math.min(1, c.chance + 0.1) * 100)}%`, () => ask(true)]);
      // Свитки Зачарователя: заточки (+15%) и защиты (с +7 неудача не снижает уровень)
      const mN = (k) => ((inv.mats || []).find((m) => m.mat === k) || {}).n || 0, blessN = mN('enchBless'), wardN = mN('enchWard');
      const ask2 = (bless, ward, luck = false) => {
        const ch = Math.round(Math.min(1, c.chance + (bless ? 0.15 : 0) + (luck ? 0.1 : 0)) * 100);
        if (!confirm(`Заточить «${it.name}» до +${L + 1}?\nЦена: ${c.gold} 💰${matsTxt ? ', ' + matsTxt : ''}${bless ? ', свиток заточки' : ''}${luck ? ', камень удачи' : ''}${ward ? ', свиток защиты' : ''}\nШанс: ${ch}%${ward ? '\nНеудача: заточка не упадёт.' : L >= 6 ? '\nНеудача: заточка упадёт на 1.' : ''}`)) return;
        run('enchant', { id: it.id, bless, ward, luck }, ctx.after);
      };
      if (L >= 3 && blessN) acts.push([`📃 Со свитком заточки · ${Math.round(Math.min(1, c.chance + 0.15) * 100)}%`, () => ask2(true, false)]);
      if (L >= 7 && wardN) acts.push([`🛡️ Со свитком защиты · ${Math.round(c.chance * 100)}%`, () => ask2(false, true)]);
      // 31.12: защита вместе с камнем удачи или свитком заточки (для +11…+15)
      if (L >= 7 && wardN && luckN) acts.push([`🛡️ Защита + камень удачи · ${Math.round(Math.min(1, c.chance + 0.1) * 100)}%`, () => ask2(false, true, true)]);
      if (L >= 7 && wardN && blessN) acts.push([`🛡️ Защита + свиток заточки · ${Math.round(Math.min(1, c.chance + 0.15) * 100)}%`, () => ask2(true, true)]);
      if (L >= 7 && wardN && blessN) acts.push([`📃🛡️ С обоими свитками · ${Math.round(Math.min(1, c.chance + 0.15) * 100)}%`, () => ask2(true, true)]);
    }
    if (ctx.town && !isEquipped(it)) {
      acts.push([`Продать торговцу · ${it.sell} 💰`, () => run('sell', { id: it.id }, ctx.after), 'warn']);
    }
    // Разбор — где угодно (в данже тоже), чтобы при полной сумке не бегать в город. Вещи мешка добычи сервер не разберёт
    if (!isEquipped(it) && it.cat !== 'bag') acts.push(['♻️ Разобрать на материалы', () => {
      const big = ['epic', 'legendary', 'ancient', 'mythic', 'eternal'].includes(it.rar);
      if (!confirm(`Разобрать «${it.name}»?${big ? '\nВещь пропадёт безвозвратно, взамен — материалы и осколок.' : ''}`)) return;
      run('salvage', { id: it.id }, ctx.after);
    }, 'warn']);
    // Кузница: звёзды (поглощение) — во вкладке «✨ Звёзды» с этой вещью
    if (ctx.town && it.cat !== 'rune' && it.cat !== 'bag') acts.push(['⚒️ В кузницу', () => { setTimeout(() => Town.openPlace('smith', it.id), 50); }]);
    return acts;
  }

  // Действия с материалом/расходником: использовать, открыть ларец (с выбором класса), продать торговцу
  function matActions(m, after = () => rerender()) {
    const acts = [];
    if (window.chatLinkItem && m.mat) acts.push(['🔗 В чат', () => window.chatLinkItem(m)]); // 27.12: ссылка на чертёж или ресурс
    const run = async (op, data) => { const r = await act(op, data); toast(r.error || r.toast || 'Готово'); await refresh(); after(); return !r.error; };
    if (m.mat === 'chestSet') {
      acts.push(['Открыть: мой класс', () => { if (window.Sfx) Sfx.play('chest'); return run('useMat', { mat: m.mat }); }]);
      acts.push(['Выбрать класс…', () => { chooseClass((cls) => run('useMat', { mat: m.mat, cls })); }]);
    } else if (m.usable) acts.push([m.kind === 'chest' ? 'Открыть' : 'Использовать', () => { if (m.kind === 'chest' && window.Sfx) Sfx.play('chest'); return run('useMat', { mat: m.mat }); }]);
    if (m.usable && m.kind === 'chest' && m.n > 1) acts.push([`Открыть все ×${Math.min(50, m.n)}`, () => { if (window.Sfx) Sfx.play('chest'); return run('useMat', { mat: m.mat, all: 1 }); }]); // 2.01
    if (Town.inTown() && m.sell) {
      acts.push([`Продать торговцу · ${m.sell} 💰`, () => run('sellMat', { mat: m.mat, n: 1 }), 'warn']);
      if (m.n > 1) acts.push([`Продать все ×${m.n} · ${m.sell * m.n} 💰`, () => run('sellMat', { mat: m.mat, n: m.n }), 'warn']);
    }
    return acts;
  }
  const CLASS_LIST = { warrior: '🪓 Воитель', knight: '🛡️ Рыцарь', rogue: '🗡️ Тень', hunter: '🏹 Охотник', elemental: '🔥 Стихийник', dark: '💀 Чернокнижник', nature: '🌿 Друид', holy: '✨ Светоносец' };
  function chooseClass(onPick) {
    const box = document.createElement('div');
    box.innerHTML = '<p class="sheet-hint">Вещь какого класса достать из ларца?</p>';
    for (const [k, n] of Object.entries(CLASS_LIST)) {
      const b = document.createElement('button'); b.className = 'l2-btn wide'; b.textContent = n;
      b.onclick = () => { onPick(k); Town.close(); };
      box.append(b);
    }
    setTimeout(() => Town.open('🎁 Ларец комплекта', box), 50);
  }

  // ---------- Персонаж: кукла героя с ячейками по бокам и гардероб ----------
  const SIDE = { left: ['helm', 'armor', 'cloak', 'gloves', 'belt', 'boots'], right: ['weapon', 'amulet', 'earring', 'ring', 'ring2'] };
  let heroSel = null;
  const worn = (s) => inv.items.find((i) => i.id === inv.equip[s]);
  const fits = (s) => inv.items.filter((i) => i.cat === slotCat(s) && i.loc !== 'wh' && !isEquipped(i) && fitsHero(i)); // только своего класса
  const unfit = (s) => inv.items.filter((i) => i.cat === slotCat(s) && i.loc !== 'wh' && !isEquipped(i) && !fitsHero(i)).length;
  function slotBtn(s) {
    const it = worn(s);
    return `<button class="pd-slot ${it ? 'full fr-' + it.rar : ''} ${it && !fitsHero(it) ? 'nofit' : ''} ${it && it.dur !== null && it.dur !== undefined && it.dur <= 0 ? 'broken' : ''} ${s === heroSel ? 'on' : ''}" data-s="${s}" style="--rc:${it ? it.color : '#5a4830'}">
      ${it ? `<span>${art(it)}</span>${it.set ? '<s>◆</s>' : ''}` : `<span class="ghost">${ghost(s)}</span>`}
      <em>${it ? it.name : inv.slotNames[s]}</em></button>`;
  }
  function heroTab() {
    const box = document.createElement('div');
    const h = inv.hero, H = Town.heroes()[h.id], P = inv.power || {};
    if (!heroSel) heroSel = inv.slots.find((s) => !worn(s) && fits(s).length) || 'weapon';
    box.innerHTML = `<div class="pd">
        <div class="pd-col">${SIDE.left.map(slotBtn).join('')}</div>
        <div class="pd-stage"><i class="pd-glow"></i><div class="pd-art"></div><i class="pd-ped"></i>
          <div class="pd-name"><b>${H.name}</b><small>${inv.classNames && h.cls ? `${inv.classNames[h.cls]} · ` : ''}ур. ${h.level} · ${'★'.repeat(Math.min(h.dupes, 5)) || '☆'}${h.dupes > 5 ? '+' + (h.dupes - 5) : ''}</small></div></div>
        <div class="pd-col">${SIDE.right.map(slotBtn).join('')}${slotBtn('bag')}</div>
      </div>
      <div class="pd-power"><span class="pw">${ic('crown')}Сила <b>${P.power || '—'}</b></span><span>${ic('hp')}${P.hp || '—'}</span><span>${ic('atk')}${P.dmg || '—'}</span><span>${ic('crit')}${P.crit || 0}%</span></div>
      <div class="pd-ward"></div>`;
    const art = window.Lobby && Lobby.heroCanvas(h.id, true);
    if (art) box.querySelector('.pd-art').append(art);
    box.querySelector('.pd').onclick = (e) => {
      const b = e.target.closest('.pd-slot');
      if (!b) return;
      if (b.dataset.go) return openBag('bag');
      heroSel = b.dataset.s;
      box.querySelectorAll('.pd-slot').forEach((x) => x.classList.toggle('on', x.dataset.s === heroSel));
      drawWard();
    };
    const ward = box.querySelector('.pd-ward');
    const drawWard = () => {
      const s = heroSel, cur = worn(s), list = fits(s);
      ward.innerHTML = `<div class="ward-head"><b>👘 Гардероб · ${inv.slotNames[s]}</b><small>${list.length ? `в сумке ${list.length}` : 'в сумке нет'}</small></div>
        ${cur ? `<div class="ward-cur" style="--rc:${cur.color}">${cell(cur, 'eq')}<div><b style="color:${cur.color}">${cur.name}</b>
          <small>${Object.entries(cur.stats).map(([k, v]) => statLine(k, v)).join(' · ')}</small></div><button class="l2-btn" data-a="info">ⓘ</button><button class="l2-btn" data-a="off">Снять</button></div>`
        : `<div class="ward-cur none"><span class="it-mini slot-ghost">${ghost(s)}</span> Ячейка пуста — выберите вещь ниже</div>`}
        ${cur && !fitsClass(cur) ? '<p class="ward-warn">⚠️ Эта вещь не для класса вашего героя — она не даёт статов. Снимите её и наденьте подходящую.</p>' : ''}
        ${cur && fitsClass(cur) && !fitsLevel(cur) ? `<p class="ward-warn">⚠️ Нужен ${cur.reqLevel} уровень — пока герой не дорастёт, вещь не даёт статов.</p>` : ''}
        ${cur && cur.dur !== null && cur.dur !== undefined && cur.dur <= 0 ? `<p class="ward-warn">🔧 Вещь сломана (прочность 0%) — она не даёт статов, пока её не починят. <button class="l2-btn" data-a="fix">Починить · ${(cur.repairCost || 0).toLocaleString('ru-RU')} 💰</button></p>` : ''}`;
      ward.append(grid(list, (it) => card(it, itemActions(it, { town: Town.inTown(), after: rerender, slot: s }), cur), {
        fill: Math.max(6, Math.ceil(list.length / 6) * 6), empty: '' }));
      if (!list.length) ward.insertAdjacentHTML('beforeend', s === 'bag'
        ? '<p class="sheet-hint">Сумки — редкость: дорожная продаётся в лавке оружия и доспехов, эпические падают с боссов данжей, легендарные и мифические — с мировых боссов. Ещё — в магазине.</p>'
        : '<p class="sheet-hint">Вещи этого типа падают с монстров и продаются в лавке оружия и доспехов</p>');
      const nf = unfit(s);
      if (nf) ward.insertAdjacentHTML('beforeend', `<p class="sheet-hint">Ещё ${nf} в сумке — не по классу или уровню героя (видны в сумке затемнёнными)</p>`);
      const ab = (a) => ward.querySelector(`[data-a="${a}"]`);
      if (cur) {
        ab('info').onclick = () => card(cur, itemActions(cur, { after: rerender }));
        if (ab('fix')) ab('fix').onclick = async () => { const r = await act('repair', { id: cur.id }); toast(r.error || r.toast || 'Починено'); await refresh(); rerender(); };
        ab('off').onclick = async () => { const r = await act('unequip', { slot: s }); toast(r.error || r.toast || 'Снято'); await refresh(); rerender(); };
        ward.querySelector('.ward-cur .it').onclick = () => ab('info').onclick();
      }
    };
    drawWard();
    return box;
  }
  // Все характеристики героя одним списком (итог со снаряжением, комплектами, эликсирами, спутником и Залом мастеров)
  function fullStats() {
    const F = inv.full;
    if (!F) return '';
    const c = (v) => String(v).replace('.', ',');
    const row = (name, val, cls = '') => `<div class="${cls}"><span>${name}</span><b>${val}</b></div>`;
    const capCls = (k, v) => (F.caps[k] && v >= F.caps[k] * 0.85 ? 'cap' : v ? '' : 'zero'); // мягкий предел: близко к нему — оранжевым
    const capTxt = (k) => (F.caps[k] ? ` / ${F.caps[k]}%` : '');
    // Сумма процентов со всех вещей до убывающей отдачи — видно, сколько «съел» предел
    const sum = (k, v) => (F.raw && F.raw[k] && F.raw[k] - v >= 0.5 ? ` <small class="st-sum">(сумма ${c(F.raw[k])}%)</small>` : '');
    const units = (v, total, what) => (v ? ` <small class="st-sum">≈ +${Math.round(total - total / (1 + v / 100)).toLocaleString('ru-RU')} ${what}</small>` : '');
    return `<div class="ic-sec">Все характеристики</div><div class="st-full">
      ${row('❤️ Здоровье', F.hp.toLocaleString('ru-RU'))}${row('⚔️ Урон за удар', F.dmg.toLocaleString('ru-RU'))}
      ${row('🔥 Бонус урона', '+' + c(F.atkP) + '%' + units(F.atkP, F.dmg, 'урона') + sum('atkP', F.atkP), F.atkP ? '' : 'zero')}${row('💗 Бонус здоровья', '+' + c(F.hpP) + '%' + units(F.hpP, F.hp, 'здоровья') + sum('hpP', F.hpP), F.hpP ? '' : 'zero')}
      ${row('⏱ Ударов в секунду', c(F.atkSec))}${row('💨 Скорость атаки', '+' + c(F.aspd) + '%' + capTxt('aspd') + sum('aspd', F.aspd), capCls('aspd', F.aspd))}
      ${row('🎯 Шанс крита', c(F.crit) + '%' + sum('crit', F.crit - 15), capCls('crit', F.crit - 15))}${row('💥 Крит. урон', c(F.critDmg) + '%' + sum('critDmg', F.critDmg - 200))}
      ${row('🛡 Защита', c(F.def) + '%' + capTxt('def') + sum('def', F.def), capCls('def', F.def))}${row('🩸 Вампиризм', c(F.ls) + '%' + capTxt('ls') + sum('ls', F.ls), capCls('ls', F.ls))}
      ${row('✨ Сила умений', '+' + c(F.skill) + '%' + sum('skill', F.skill), F.skill ? '' : 'zero')}${row('⌛ Перезарядка', '−' + c(F.cdr) + '%' + capTxt('cdr') + sum('cdr', F.cdr), capCls('cdr', F.cdr))}
      ${row('👟 Скорость бега', F.ms + (F.msP ? ` (+${c(F.msP)}%)` : '') + sum('ms', F.msP), capCls('ms', F.msP))}${row('📏 Дальность атаки', F.range)}
      ${row('💧 ' + F.resName, F.res + ` (+${F.regen}/с)`)}${row('🍀 Удача добычи', '+' + F.luck + '%', F.luck ? '' : 'zero')}
      ${(() => { // 24.12: полный бонус — снаряжение, подписка, орден, клан, разгон новичка
        const B = F.bp || {}, pc = (v) => Math.round((v || 0) * 100);
        const parts = (list) => list.filter(([, v]) => pc(v)).map(([n, v]) => `${n} ${pc(v)}%`).join(' · ');
        const xpL = [['снаряжение', B.gearXp ?? F.xp / 100], ['подписка', B.sub], ['орден', B.ordXp], ['клан', B.clan], ['новичок', B.nb], ['возвращение', B.back]];
        const gL = [['снаряжение', B.gearGold ?? F.gold / 100], ['подписка', B.sub], ['орден', B.ordGold], ['клан', B.clan], ['память героев', B.coll], ['возвращение', B.back]];
        const tot = (l) => l.reduce((a, [, v]) => a + pc(v), 0), info = (l) => (parts(l) ? ` <small class="st-sum">(${parts(l)})</small>` : '');
        return row('💰 Золото', '+' + tot(gL) + '%' + info(gL), tot(gL) ? '' : 'zero') + row('📘 Опыт', '+' + tot(xpL) + '%' + info(xpL), tot(xpL) ? '' : 'zero');
      })()}
    </div><p class="sheet-hint">Оранжевым — близко к пределу: у процентных характеристик отдача убывает (каждая вещь добавляет, но всё меньше), предел не достигается. «Сумма» — сколько процентов набрано со всех вещей, рядом — сколько действует. «≈ +N» — прибавка в единицах прямо сейчас. Растут от снаряжения, рун, комплектов, эликсиров, спутника и Зала мастеров (ветка характеристик и пассивка).</p>`;
  }
  // «Память героев»: бонусы аккаунту за каждого героя в коллекции (по классам, сколько набрано и предел)
  function memoryBlock() {
    const M = inv.memory || [];
    if (!M.length) return '';
    return `<div class="ic-sec">🏛️ Память героев · героев в коллекции: ${inv.heroesN || 0}</div>
      <p class="sheet-hint">Каждый герой навсегда даёт небольшой бонус всему аккаунту — свой для каждого класса. Чем реже герой, тем больше.</p>
      <div class="mem-grid">${M.map((m) => `<div class="mem ${m.value ? 'on' : ''}"><span>${m.icon}</span><div><b>${m.name}</b><small>${m.clsName} · ${m.value ? m.text : '—'} <i>(предел ${m.capText})</i></small></div></div>`).join('')}</div>`;
  }
  function statsTab() {
    const box = document.createElement('div');
    const h = inv.hero, H = Town.heroes()[h.id], P = inv.power || {};
    const next = (Town.skillUnlock() || [])[h.unlocked];
    const g = Object.entries(inv.gear);
    const sets = Object.entries(inv.sets.counts);
    box.innerHTML = `<div class="st-grid">
        <div><small>${ic('crown')}Сила героя</small><b>${P.power || '—'}</b></div><div><small>${ic('hp')}Здоровье</small><b>${P.hp || '—'}</b></div>
        <div><small>${ic('atk')}Атака</small><b>${P.dmg || '—'}</b></div><div><small>${ic('crit')}Крит</small><b>${P.crit || 0}%</b></div>
        <div><small>${ic('xp')}Уровень</small><b>${h.level}</b></div><div><small>${ic('star')}Дубликаты</small><b>${h.dupes}</b></div></div>
      ${memoryBlock()}
      ${fullStats()}
      <div class="ic-sec">Умения</div>
      <div class="st-skills">${H.skills.map((sk, i) => `<div class="${i < h.unlocked ? '' : 'lock'}"><span>${SkillArt.icon(h.id, i, i < h.unlocked ? sk.icon : '🔒')}</span><b>${sk.name}</b></div>`).join('')}</div>
      ${H.passive ? `<div class="st-skills"><div class="pas"><span>${SkillArt.icon(h.id, 'p', H.passive.icon)}</span><b>${H.passive.name} · пассивный · ур. ${h.pas ? h.pas.lvl : 1}</b></div></div>` : ''}
      ${next ? `<p class="sheet-hint">Следующее умение: ${next.lvl} уровень или ${next.dup} дубл.</p>` : ''}
      <div class="ic-sec">Бонусы экипировки</div>
      <div class="bag-gear">${g.length ? g.map(([k, v]) => `<span>${statLine(k, v)}</span>`).join('') : '<span>Наденьте предметы</span>'}</div>
      <div class="ic-sec">◆ Комплекты · ваш класс: ${inv.sets.clsName || '—'}</div>
      ${sets.length ? sets.map(([sid, n]) => {
        const it = inv.items.find((i) => i.set && i.set.id === sid);
        const on = inv.sets.active.filter((a) => a.set === sid);
        const cl = it ? it.set.classes || [it.set.cls] : [];
        return `<div class="ic-rune ${on.length ? 'on' : ''}">${it ? cl.map(crest).join('') + ' ' + it.set.name : sid} · ${n}/${it ? it.set.pieces || 7 : 7} ${on.length ? '· ' + on.map((a) => `${a.need}: ${Object.entries(a.stats).map(([k, v]) => statLine(k, v)).join(', ')}`).join(' · ') : it && !cl.includes(inv.sets.cls) ? '· не ваш класс' : '· бонус с 2 вещей'}</div>`;
      }).join('') : '<div class="ic-attr">Соберите вещи комплекта своей группы классов — чем больше вещей, тем сильнее бонус</div>'}`;
    return box;
  }

  // Умения героя: пассивка и три активных — что делают, перезарядка, стоимость, когда откроются
  function skillsTab() {
    const box = document.createElement('div');
    const h = inv.hero, H = Town.heroes()[h.id], U = Town.skillUnlock() || [];
    const res = H.resource ? H.resource.name : 'Энергия';
    const sec = (ms) => (ms / 1000).toFixed(ms % 1000 ? 1 : 0).replace('.', ',') + ' с';
    const card = (icon, name, tag, meta, desc, locked) => `<div class="sk-card${locked ? ' lock' : ''}">
        <span class="sk-big">${icon}</span><div><b>${name}</b><em>${tag}</em>${meta ? `<small>${meta}</small>` : ''}<p>${desc}</p></div></div>`;
    box.innerHTML = `<div class="sk-hero"><b>${H.name}</b> · ${H.title}<p>${H.desc || ''}</p></div>`
      + (H.passive ? card(SkillArt.icon(h.id, 'p', H.passive.icon), H.passive.name, '✨ Пассивное — действует всегда', '', H.passive.desc, false) : '')
      + H.skills.map((sk, i) => {
        const open = i < h.unlocked, u = U[i] || {};
        const meta = [`⏱ Перезарядка ${sec(sk.cooldown)}`, sk.cost ? `💧 ${sk.cost} ${res}` : '', sk.castTime ? `⏳ Подготовка ${sec(sk.castTime)}` : ''].filter(Boolean).map((x) => `<span class="nw">${x}</span>`).join(' · ');
        const su = (h.skillUp || [])[i];
        const tag = open ? `Умение ${i + 1} · ур. ${su ? su.lvl : 1} / ${h.level}${su && su.bonus ? ` · сила +${su.bonus}%` : ''}` : `🔒 Откроется: ${u.lvl} уровень или ${u.dup} дубл. (сейчас ${h.level} ур., ${h.dupes} дубл.)`;
        let up = '';
        if (open && su) {
          const c = su.cost, maxed = su.lvl >= su.max;
          up = maxed ? `<div class="sk-up"><small>Достигнут уровень героя — поднимите уровень, чтобы улучшать дальше</small></div>`
            : `<div class="sk-up"><small>→ ур. ${su.lvl + 1}: сила +${su.next}% · ✨ ${c.dust}${c.skillCrystal ? ` · 💠 ${c.skillCrystal}` : ''} · 💰 ${c.gold}</small><button class="l2-btn" data-up="${i}">⬆️ Улучшить</button></div>`;
        }
        return card(SkillArt.icon(h.id, i, sk.icon), sk.name, tag, meta, sk.desc, !open).replace(/<\/div><\/div>$/, `${up}</div></div>`);
      }).join('')
      + `<p class="sheet-hint">⬆️ Улучшение умения: урон, лечение и щиты — +3% за уровень, растут до 50-го уровня (+147%). Усиления, ослабления и контроль (оглушение, замедление и т. п.) длятся на 1,5% дольше за уровень — предел +30% уже на 21-м уровне. Сила самих усилений (например, «урон +20%») не меняется. Умения без урона, лечения и щита с 22-го уровня перезаряжаются быстрее: −0,5% за уровень, до −14,5% на 50-м. Щиты — не больше 60% здоровья.</p>`
      + `<p class="sheet-hint">✨ Волшебная пыль: <b>${h.dust || 0}</b> · 💠 Кристаллы мастерства: <b>${h.crystals || 0}</b>. Пыль падает с полубоссов (редко), боссов данжей и мировых боссов, кристаллы — редко с боссов; топ-10 по урону мирового босса получают больше. Умение улучшается до уровня героя.</p>`;
    const SR = h.skillReset;
    if (SR && SR.any) {
      box.insertAdjacentHTML('beforeend', `<div class="tw-reset"><small>Сброс умений этого героя: ${SR.gems} 💎 и ✨ ${SR.dust}. Вернётся вся пыль и кристаллы (✨ ${SR.backDust}${SR.backCrystal ? ` · 💠 ${SR.backCrystal}` : ''}) и ${Math.round(SR.refund * 100)}% золота — ${SR.back.toLocaleString('ru-RU')} 💰</small><button class="l2-btn" id="skReset">♻️ Сбросить умения</button></div>`);
      box.querySelector('#skReset').onclick = async () => {
        if (!confirm(`Сбросить все улучшения умений героя? Спишется ${SR.gems} 💎 и ✨ ${SR.dust}`)) return;
        const r = await act('skillReset'); toast(r.error || r.toast);
        if (r.inv) { inv = r.inv; onChange(inv); box.replaceWith(skillsTab()); }
      };
    }
    box.querySelectorAll('[data-up]').forEach((b) => { b.onclick = async () => {
      const r = await act('skillUp', { i: +b.dataset.up });
      toast(r.error || r.toast);
      if (window.Sfx) Sfx.play(r.error ? 'error' : 'reward');
      if (r.inv) { inv = r.inv; onChange(inv); box.replaceWith(skillsTab()); }
    }; });
    return box;
  }

  // ---------- Инвентарь: сетка ячеек, вкладки по типам, золото и вместимость внизу ----------
  const INV_TABS = [
    ['all', 'Все', () => true], ['wpn', '⚔️ Оружие', (c) => c === 'weapon'], ['arm', '🛡️ Броня', (c) => ['helm', 'armor', 'cloak', 'gloves', 'belt', 'boots'].includes(c)],
    ['acc', '💍 Бижутерия и сумки', (c) => ['ring', 'amulet', 'earring', 'bag'].includes(c)], ['rune', '🔮 Руны', (c) => c === 'rune'],
    ['buff', '⚗️ Зелья', null], ['food', '🍖 Еда', null], ['mat', '🧪 Ресурсы', null],
  ];
  // Вкладки из материалов: зелья и эликсиры, еда, остальное — ресурсы
  const MAT_TAB = (m) => (m.kind === 'potion' || m.kind === 'elixir' ? 'buff' : m.kind === 'food' ? 'food' : 'mat');
  const isMatTab = (c) => c === 'mat' || c === 'buff' || c === 'food';
  const SORTS = [['rar', 'по редкости'], ['type', 'по типу'], ['new', 'новые']];
  let invCat = 'all', invSort = 0;
  function bagTab() {
    const box = document.createElement('div');
    const draw = () => {
      const T = INV_TABS.find((t) => t[0] === invCat);
      const inBag = inv.items.filter((i) => i.loc !== 'wh');
      let items = isMatTab(invCat) ? inv.mats.filter((m) => MAT_TAB(m) === invCat) : inBag.filter((i) => T[2](i.cat));
      const RO = inv.rarOrder, so = SORTS[invSort][0];
      if (!isMatTab(invCat)) items = so === 'new' ? [...items].reverse() : [...items].sort((a, b) => so === 'type'
        ? inv.slots.indexOf(a.cat) - inv.slots.indexOf(b.cat) || RO.indexOf(b.rar) - RO.indexOf(a.rar)
        : RO.indexOf(b.rar) - RO.indexOf(a.rar) || inv.slots.indexOf(a.cat) - inv.slots.indexOf(b.cat));
      if (!isMatTab(invCat)) items = [...items.filter(isEquipped), ...items.filter((i) => !isEquipped(i))]; // надетое — первым рядом
      const nEq = inBag.filter(isEquipped).length;
      const used = inBag.length, cap = inv.bagSize;
      const fill = invCat === 'all' ? Math.max(cap, Math.ceil(items.length / 6) * 6) : Math.max(18, Math.ceil(items.length / 6) * 6);
      box.innerHTML = `<div class="inv-tabs">${INV_TABS.map(([k, n]) => `<button data-c="${k}" class="${k === invCat ? 'on' : ''}">${n}</button>`).join('')}</div>`
        + (!isMatTab(invCat) ? `<p class="inv-eq-note">🛡️ Надето на героя: <b>${nEq}</b> · ★ — усиление дубликатами</p>` : '');
      box.append(grid(items, (it) => {
        if (it.cat === 'mat') return card(it, matActions(it));
        const cur = it.cat !== 'rune' && !isEquipped(it) ? worn(it.cat) : null;
        card(it, itemActions(it, { town: Town.inTown(), after: rerender }), cur);
      }, { keepOrder: true, fill }));
      if (!items.length) box.insertAdjacentHTML('beforeend', `<p class="sheet-hint">${invCat === 'food' ? 'Еды пока нет — её готовят повара в Доме ремёсел' : invCat === 'buff' ? 'Зелья и эликсиры продаются в лавке «Припасы» и в магазине' : invCat === 'mat' ? 'Материалы, свитки и зелья падают с монстров и продаются в лавках' : 'Пусто — побеждайте монстров за порталами'}</p>`);
      box.insertAdjacentHTML('beforeend', `<div class="inv-foot">
        <span class="gold">${ic('coins')}${inv.gold.toLocaleString('ru-RU')}</span>
        <span class="cap"><i style="width:${Math.min(100, (100 * used) / cap)}%" class="${used >= cap ? 'full' : ''}"></i><em>${used} / ${cap}</em></span>
        <button class="l2-btn" data-salv>♻️ Разбор</button><button class="l2-btn" data-sort>⇅ ${SORTS[invSort][1]}</button></div>`);
      box.querySelector('[data-salv]').onclick = () => Town.openSalvage(); // разбор нескольких вещей — и в данже
      box.querySelector('.inv-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { invCat = b.dataset.c; draw(); } };
      box.querySelector('[data-sort]').onclick = () => { invSort = (invSort + 1) % SORTS.length; draw(); };
    };
    draw();
    return box;
  }
  let rerender = () => {};
  // Спутники: коллекция — картинка (первый кадр листа), бонус, выбрать / получить
  async function compTab() {
    const box = document.createElement('div');
    const r = await act('companions');
    if (!r.comp) { box.textContent = r.error || 'Нет связи'; return box; }
    const C = r.comp;
    box.innerHTML = `<p class="sheet-hint">Спутник всегда рядом с героем — его видят все игроки — и даёт небольшой бонус. Спутники выпадают очень редко: обычные — с боссов данжей и мировых боссов, редкие — только с мировых боссов. Или покупаются за самоцветы. У вас ${C.gems} 💎</p>`;
    for (const c of C.list) {
      const on = C.active === c.id;
      const pic = c.art ? `<span class="cmp-pic" style="width:${c.w}px;height:${c.h}px;background-image:url(assets/pets/c_${c.id}.png)"></span>` : '<span class="cmp-pic soon">❔</span>';
      const row = document.createElement('div');
      row.className = `tw-ev cmp-row ${c.rare ? 'rare' : ''} ${on ? 'on' : ''}`;
      row.innerHTML = `<span class="tw-ev-i">${pic}</span><div><b>${c.name}${c.rare ? ' · редкий' : ''}</b><small>${c.bonus}</small>
        <small>${!c.art ? 'Скоро' : c.owned ? (on ? '✔ Рядом с героем' : 'Есть в коллекции') : `${c.price} 💎`}</small></div>
        ${c.art ? `<button class="l2-btn">${!c.owned ? 'Получить' : on ? 'Отпустить' : 'Позвать'}</button>` : ''}`;
      const b = row.querySelector('button');
      if (b) b.onclick = async () => {
        const x = !c.owned ? await act('companionBuy', { id: c.id }) : await act('companionSet', { id: on ? null : c.id });
        toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
        if (x.comp) { await refresh(); box.replaceWith(await compTab()); }
      };
      box.append(row);
    }
    return box;
  }
  // Титулы (17.12): выбранный титул видят другие игроки в профиле
  async function titlesTab() {
    const box = document.createElement('div');
    const r = await act('titles');
    if (!r.titles) { box.textContent = r.error || 'Нет связи'; return box; }
    box.innerHTML = `<p class="sheet-hint">Выберите титул — его увидят другие игроки, открыв ваш профиль. Титулы дают за турниры, королевскую битву, мастерство, перерождение и праздничные события.</p>`;
    if (!r.titles.length) box.insertAdjacentHTML('beforeend', '<p class="sheet-hint">Пока нет ни одного титула.</p>');
    for (const t of [null, ...r.titles]) {
      if (t === null && !r.titles.length) continue;
      const on = (r.cur || null) === t, row = document.createElement('div');
      row.className = `tw-ev cmp-row ${on ? 'on' : ''}`;
      row.innerHTML = `<span class="tw-ev-i">${t ? '🎖️' : '➖'}</span><div><b></b><small>${on ? '✔ Выбран' : ''}</small></div>${on ? '' : `<button class="l2-btn">${t ? 'Выбрать' : 'Снять'}</button>`}`;
      row.querySelector('b').textContent = t || 'Без титула';
      const b = row.querySelector('button');
      if (b) b.onclick = async () => {
        const x = await act('titleSet', { t });
        toast(x.error || x.toast); if (window.Sfx) Sfx.play(x.error ? 'error' : 'reward');
        if (!x.error) box.replaceWith(await titlesTab());
      };
      box.append(row);
    }
    return box;
  }
  async function openBag(tab = 'hero') {
    await refresh();
    if (!inv) return;
    const hero = ['hero', 'equip', 'skills', 'companions', 'titles'].includes(tab);
    const tabsList = hero ? [['Снаряжение', heroTab], ['Умения', skillsTab], ['Характеристики', statsTab], ['Спутники', compTab], ['Титулы', titlesTab]] : [['Предметы', bagTab]];
    const show = (i) => { Town.open(hero ? '🧙 Персонаж' : '🎒 Инвентарь', Town.tabs(tabsList, i), 'tall dark'); rerender = () => show(Town.lastTab()); };
    show(tab === 'skills' ? 1 : tab === 'companions' ? 3 : tab === 'titles' ? 4 : 0);
  }

  // Выбор предмета из сумки (для рынка, аукциона, рун)
  async function pick(title, filter, onPick) {
    await refresh();
    const items = inv.items.filter((i) => i.loc !== 'wh' && !isEquipped(i) && filter(i));
    const box = document.createElement('div');
    box.append(grid(items, (it) => onPick(it), { empty: 'Подходящих предметов нет' }));
    Town.open(title, box);
  }

  return {
    init: (o) => { socket = o.socket; onChange = o.onChange || onChange; },
    act, refresh, art, open: openBag, grid, cell, card, bpPreview, pick, itemActions, matActions, statLine, isEquipped,
    inv: () => inv,
  };
})();
