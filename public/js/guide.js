// Проводник (13.12): ведёт новичка за руку — плашка с шагом сверху, стрелка к зданию или порталу (game.js guideArrow),
// подсветка нужной кнопки внизу и в окне. Шаги и награды — на сервере (server/quests.js, GUIDE). Включить заново — Настройки
window.Guide = (() => {
  let G = null, bar = null, hlT = null;
  const cur = () => (G && G.on && G.cur) || null;
  function draw() {
    const c = cur();
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'guide-bar l2-panel';
      bar.innerHTML = '<i></i><div><b></b><p></p></div><button class="guide-x" title="Выключить">✕</button>';
      bar.querySelector('.guide-x').onclick = () => { if (confirm('Выключить проводника? Включить снова — Настройки → «Проводник».')) set(false); };
      document.body.append(bar);
    }
    bar.classList.toggle('hidden', !c);
    document.querySelectorAll('.guide-hl').forEach((e) => e.classList.remove('guide-hl'));
    if (!c) return;
    bar.querySelector('i').textContent = c.icon;
    bar.querySelector('b').textContent = `${c.name}${c.n > 1 ? ` · ${c.prog} / ${c.n}` : ''} · ${G.step + 1}/${G.total}`;
    bar.querySelector('p').textContent = c.desc;
    hl();
  }
  // Подсветка: кнопка нижнего меню и кнопка в открытом окне с нужным текстом
  function hl() {
    const c = cur();
    if (!c) return;
    const nav = c.go && c.go.nav, t = c.hl && window.I18N ? I18N.tr(c.hl) : c.hl; // текст кнопки — на языке игрока
    document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('guide-hl', b.dataset.nav === nav || (t && b.textContent.includes(t))));
    if (t) document.querySelectorAll('#sheet button').forEach((b) => b.classList.toggle('guide-hl', b.textContent.includes(t)));
  }
  function apply(v) {
    if (!v) return;
    G = v.guide || v;
    if (G.done) {
      const d = G.done;
      if (window.Sfx) Sfx.play('reward');
      if (d.end) {
        const box = document.createElement('div');
        box.innerHTML = `<p class="sheet-hint">Вы знаете главное в игре. Дальше вас поведут задания и сюжет в «Квестах».</p><p><b></b></p><button class="l2-btn wide">Отлично</button>`;
        box.querySelector('b').textContent = d.msg || '';
        box.querySelector('button').onclick = () => Town.close();
        setTimeout(() => Town.open('🎓 Проводник пройден', box), 600);
      } else Town.toast(`✅ ${d.icon} ${d.name}${d.msg ? ' · ' + d.msg : ''}`);
    }
    draw();
  }
  const send = (data) => Bag.act('questGuide', data).then(apply).catch(() => {});
  function ev(name) { const c = cur(); if (c && c.ev === name) send({ ev: name }); }
  function set(on) { return send({ on, restart: on }); }
  function init(socket) {
    socket.on('guide', apply);
    send({});
    // Открытие мест: обёртка над Town.openPlace (вход в дверь, кнопка у здания, меню)
    const op = Town.openPlace;
    Town.openPlace = (id, arg) => { const r = op(id, arg); ev('open:' + id); return r; };
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-nav]'); if (b) ev('open:' + b.dataset.nav); }, true);
    clearInterval(hlT); hlT = setInterval(hl, 800);
  }
  function onZone(z) { if (z && z.kind === 'town') setTimeout(() => ev('town'), 500); }
  return { init, cur, set, onZone, on: () => !!(G && G.on) };
})();
