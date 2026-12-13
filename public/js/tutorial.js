// Обучение при первом входе: подсветка элементов HUD и подсказка рядом. Tutorial.start(force)
window.Tutorial = (() => {
  const STEPS = [
    ['#joystick', '🕹️ Джойстик', 'Ведите пальцем — герой идёт в эту сторону. Можно и просто нажать на землю.'],
    ['#attackBtn', '⚔️ Атака', 'Нажмите или удерживайте — герой бьёт ближайшего врага. У каждого класса своя кнопка.'],
    ['#skills', '✨ Умения', 'Три умения героя. Открываются по уровню или дубликатам из призыва. Цифра — перезарядка.'],
    ['#potBtn', '🧪 Зелье', 'Быстрое лечение. Зелья — в лавке «Снаряжение и припасы».'],
    ['[data-nav="hero"]', '🧙 Герой', 'Снаряжение и гардероб: нажмите ячейку — увидите подходящие вещи и сравнение со надетым.'],
    ['[data-nav="bag"]', '🎒 Сумка', 'Все предметы и ресурсы.'],
    ['[data-nav="quests"]', '📜 Квесты', 'Ежедневные, еженедельные и месячные задания. Красная цифра — награда ждёт.'],
    ['[data-nav="play"]', '⚔️ Игра', 'Арена, боевой пропуск и группа. Порталы в данжи стоят в городе — подойдите к порталу, и вход сработает сам.'],
    ['#minimap', '🗺️ Карта', 'Жёлтые ромбы — здания, фиолетовые кольца — порталы, «!» — жители с заданиями, красные точки — монстры. Удачной охоты!'],
  ];
  // Знакомство с городом: карточка на каждое здание (после обучения управлению; старым игрокам — один раз при входе)
  const TOWN = [
    ['market', '🏪 Рынок', 'Магазин самой игры. Вещи от эпических — за GRAM или ⭐. Здесь продаёт игра, а не игроки.'],
    ['auction', '🏛️ Торговый дом', 'Торговля между игроками. Выставьте свою вещь или ресурс за GRAM — или купите у других.'],
    ['smith', '🔨 Кузница', 'Ковка вещей по чертежам. Улучшение: заточка, звёзды — слияние одинаковых вещей, руны, разбор лишнего.'],
    ['alchemy', '🛠️ Дом ремёсел', 'Выберите профессию — Добытчик или Мастер — и качайте её: больше добычи или выгоднее ковка.'],
    ['runes', '🍺 Таверна', 'Мини-игры: кости, драка, контракты и слухи о редких монстрах.'],
    ['equip', '⚔️ Снаряжение и припасы', 'Лавка за золото: простые вещи, зелья и эликсиры.'],
    ['gacha', '🎰 Алтарь призыва', 'Призыв новых героев и снаряжения за кристаллы 💎.'],
    ['trainer', '📖 Зал мастеров', 'Умения и таланты героя.'],
    ['warehouse', '📦 Склад', 'Хранение вещей, которым нет места в сумке.'],
    ['events', '📜 Доска событий', 'Текущие события и награды за них.'],
    ['teleport', '🌀 Телепорт', 'Переход в другие миры и города.'],
    ['arena', '🏟️ PvP-арена', 'Бои с другими игроками и рейтинг.'],
    ['survival', '💀 Данж выживания', 'Волны монстров: продержитесь как можно дольше.'],
  ];
  let ti = 0;
  function town() {
    if (box) return;
    ti = 0;
    box = document.createElement('div');
    box.className = 'tut tut-town';
    box.innerHTML = `<div class="tut-tip l2-panel"><img class="tut-art" alt=""><b></b><p></p><div class="tut-btns"><span class="tut-n"></span>
      <button class="l2-btn ghost" data-a="skip">Пропустить</button><button class="l2-btn" data-a="next">Далее</button></div></div>`;
    const tip = box.querySelector('.tut-tip');
    const draw = () => {
      const last = ti >= TOWN.length;
      const [id, title, text] = last ? ['', '📚 Энциклопедия', 'Остались вопросы? Меню → Энциклопедия: всё об игре коротко.'] : TOWN[ti];
      tip.querySelector('.tut-art').style.display = id ? '' : 'none';
      if (id) tip.querySelector('.tut-art').src = `assets/ui/place_${id}.webp`;
      tip.querySelector('b').textContent = title;
      tip.querySelector('p').textContent = text;
      tip.querySelector('.tut-n').textContent = `${Math.min(ti + 1, TOWN.length + 1)} / ${TOWN.length + 1}`;
      tip.querySelector('[data-a="next"]').textContent = last ? 'Начать игру' : 'Далее';
    };
    const fin = () => { box.remove(); box = null; try { localStorage.setItem('tutTown', '1'); } catch (e) { /* без хранилища */ } };
    box.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (window.Sfx) Sfx.play('click'); if (a.dataset.a === 'skip' || ti >= TOWN.length) return fin(); ti++; draw(); };
    document.body.append(box);
    draw();
  }
  let i = 0, box = null;
  function show() {
    const [sel, title, text] = STEPS[i];
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) { next(); return; }
    const r = el.getBoundingClientRect(), pad = 6;
    const hl = box.querySelector('.tut-hl'), tip = box.querySelector('.tut-tip');
    Object.assign(hl.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    tip.querySelector('b').textContent = title;
    tip.querySelector('p').textContent = text;
    tip.querySelector('.tut-n').textContent = `${i + 1} / ${STEPS.length}`;
    tip.querySelector('[data-a="next"]').textContent = i === STEPS.length - 1 ? 'Начать игру' : 'Далее';
    // Подсказка над или под элементом, внутри экрана
    const below = r.top < innerHeight / 2;
    tip.style.top = below ? Math.min(innerHeight - 170, r.bottom + 14) + 'px' : '';
    tip.style.bottom = below ? '' : Math.max(10, innerHeight - r.top + 14) + 'px';
  }
  function next() { i++; if (i >= STEPS.length) return end(); show(); }
  function end() { if (box) box.remove(); box = null; try { localStorage.setItem('tutDone', '1'); } catch (e) { /* без хранилища */ } setTimeout(town, 300); }
  function start(force) {
    let done = false;
    try { done = localStorage.getItem('tutDone') === '1'; } catch (e) { /* без хранилища */ }
    if (done && !force) { let t = false; try { t = localStorage.getItem('tutTown') === '1'; } catch (e) { t = true; } if (!t) town(); return; }
    if (box) return;
    i = 0;
    box = document.createElement('div');
    box.className = 'tut';
    box.innerHTML = `<i class="tut-hl"></i><div class="tut-tip l2-panel"><b></b><p></p><div class="tut-btns"><span class="tut-n"></span>
      <button class="l2-btn ghost" data-a="skip">Пропустить</button><button class="l2-btn" data-a="next">Далее</button></div></div>`;
    box.onclick = (e) => { const a = e.target.closest('[data-a]'); if (!a) return; if (window.Sfx) Sfx.play('click'); a.dataset.a === 'skip' ? end() : next(); };
    document.body.append(box);
    show();
  }
  return { start, town };
})();
