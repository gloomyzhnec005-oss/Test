// Профессии и Дом ремёсел (13.12): на месте лавки алхимика. У героя одна профессия (на аккаунт), 100 уровней.
//   На 30 и 60 уровне — выбор ветки из двух. Каждые 5 уровней (ступень) главный эффект растёт.
//   Добытчик → Старатель (Рудокоп / Искатель) или Травник (откроется вместе с Мистиком).
//   Мастер → Кузнец (Оружейник / Бронник) или Чертёжник (Копировщик / Конструктор).
//   Мистик (16.12) — слияние рун; на 30 уровне Рунолог (больше и дешевле слияний, вырезает руны) или Алхимик (зелья и эликсиры из трав).
//   Травник (16.12) — больше трав с точек сбора (server/gather.js).
//   17.12: ветки 60 уровня у всех: Знахарь/Садовник, Гурман/Мастер пира, Зверолов/Собиратель, Мастер рун/Зачарователь, Целитель/Боевой алхимик.
//   Алхимик варит зелья и эликсиры силы по уровню ремесла (ступени I–IV: 30/45/60/80, server/items.js → ALCH_TIER).
// Опыт ремесла: Добытчику — за монстров данжей, остальным — половина этого («опыт в походах»); Мастеру ещё за ковку, заточку,
// звёзды, разбор и копии чертежей; всем — задание дня.
// Сменить профессию — бесплатно, но уровень с 1. Сменить ветку с сохранением уровня — «Свиток перемены пути» (за ⭐ или GRAM).
const MSK = 3 * 36e5;
const dayKey = () => new Date(Date.now() + MSK).toISOString().slice(0, 10);

const PROF = {
  gath: { name: 'Добытчик', icon: '⛏️', desc: 'Больше руды, эссенции и ресурсов данжей с монстров.', b30: ['miner', 'herb'] },
  craft: { name: 'Мастер', icon: '⚒️', desc: 'Куёт по чертежам дешевле и с большим шансом, чем обычный кузнец.', b30: ['smith', 'draft'] },
  cook: { name: 'Повар', icon: '🍲', desc: 'Готовит еду: баф на час, который действует вместе с эликсирами и не пропадает при гибели.', b30: ['chef', 'hunter'] },
  myst: { name: 'Мистик', icon: '✨', desc: 'Сливает три руны в одну руну следующей редкости. Дальше — руны или зелья.', b30: ['runer', 'alch'] },
};
// k — во сколько раз больше опыта нужно на уровень с 30-го (ценнее ветка — дольше качать)
const BR = {
  miner: { name: 'Старатель', of: 'gath', k: 1, desc: 'Ещё больше ресурсов с монстров, больше руды и эссенции при разборе вещей и с рудных жил и кристаллов.', b60: ['digger', 'seeker'] },
  herb: { name: 'Травник', of: 'gath', k: 1, desc: 'Больше трав с точек сбора «Лунные травы», иногда сразу две разные травы. Травы нужны Алхимику, их можно продать в Торговом доме.', b60: ['zna', 'garden'] },
  chef: { name: 'Шеф-повар', of: 'cook', k: 1.1, desc: 'Готовит дешевле и чаще выходит двойная порция.', b60: ['gourmet', 'feast'] },
  hunter: { name: 'Охотник', of: 'cook', k: 1, desc: 'Больше мяса и специй с монстров данжей и грибов у точек трав.', b60: ['trapper', 'forager'] },
  runer: { name: 'Рунолог', of: 'myst', k: 1.1, desc: 'Вдвое больше слияний в день и дешевле, сам выбирает вид новой руны, вырезает руны из эссенции. С 80 уровня сливает древние руны в мифическую.', b60: ['rmaster', 'enchanter'] },
  alch: { name: 'Алхимик', of: 'myst', k: 1, desc: 'Варит из трав (Лунный лист, Огнецвет, Кровяной корень) зелья целителя и эликсиры сильнее лавочных: чем выше уровень ремесла, тем сильнее и дольше (до 75% здоровья и +10% урона).', b60: ['healer', 'battle'] },
  smith: { name: 'Кузнец', of: 'craft', k: 1.15, desc: 'Шанс ковки ещё выше, при неудаче сгорает четверть ресурсов, а не половина.', b60: [] },
  draft: { name: 'Чертёжник', of: 'craft', k: 1.15, desc: 'Делает копии своих чертежей: обычных и редких с 30 уровня, эпических с 45, легендарных с 60, древних с 75.', b60: ['copy', 'constr'] },
  digger: { name: 'Рудокоп', of: 'miner', desc: 'Ещё больше руды, эссенции и ресурсов данжей.' },
  seeker: { name: 'Искатель', of: 'miner', desc: 'Чаще редкие ресурсы данжей и ядра.' },
  // 24.12: Оружейник и Бронник объединены — с 60 уровня у Кузнеца «работа мастера» на любые вещи (старые выборы — то же самое)
  wpn: { name: 'Мастер-кузнец', of: 'smith', desc: 'Выкованные вещи — «работа мастера»: сильнее обычных.' },
  arm: { name: 'Мастер-кузнец', of: 'smith', desc: 'Выкованные вещи — «работа мастера»: сильнее обычных.' },
  zna: { name: 'Знахарь', of: 'herb', desc: 'Ещё больше трав с точек сбора, вторая трава — вдвое чаще.' },
  garden: { name: 'Садовник', of: 'herb', desc: 'Иногда точка трав после сбора не пустеет — её можно собрать снова; чаще растут грибы.' },
  gourmet: { name: 'Гурман', of: 'chef', desc: 'Ещё чаще двойная порция, готовка ещё на четверть дешевле.' },
  feast: { name: 'Мастер пира', of: 'chef', desc: 'Каждая готовка даёт на порцию больше.' },
  trapper: { name: 'Зверолов', of: 'hunter', desc: 'Мясо с монстров данжей — вдвое чаще.' },
  forager: { name: 'Собиратель', of: 'hunter', desc: 'Вдвое чаще лишние специи с монстров и грибы у точек трав.' },
  rmaster: { name: 'Мастер рун', of: 'runer', desc: 'Ещё на половину больше слияний и вырезаний рун в день, всё на 20% дешевле.' },
  enchanter: { name: 'Зачарователь', of: 'runer', desc: 'Делает свитки заточки (+15% к шансу) и свитки защиты заточки (неудача с +7 не снижает уровень). Их можно продавать.' },
  healer: { name: 'Целитель', of: 'alch', desc: 'Зелья здоровья и энергии на 40% дешевле и чаще выходят двойной порцией.' },
  battle: { name: 'Боевой алхимик', of: 'alch', desc: 'Эликсиры на 40% дешевле и чаще выходят двойной порцией.' },
  copy: { name: 'Копировщик', of: 'draft', desc: 'Вдвое больше копий в день и дешевле.' },
  constr: { name: 'Конструктор', of: 'draft', desc: 'Копирует чертежи комплектов; копия может выйти старшей редкости мира, а у древних — второй копией.' },
};
const MAX = 100;
// Опыт на уровень: 10 × L^1,5; с 60 — ×1,5, с 80 — ×2,5; с 30 — × множитель ветки
const need = (pf) => { const L = pf.lv; return Math.round(10 * L ** 1.5 * (L >= 80 ? 2.5 : L >= 60 ? 1.5 : 1) * (L >= 30 && BR[pf.b30] ? BR[pf.b30].k : 1)); };
const step = (pf) => Math.floor(pf.lv / 5);
// Опыт Добытчика за монстра данжа по рангу и множитель мира
const KILL_XP = { normal: 1, summon: 0, magic: 3, rare: 6, mini: 15, boss: 30 };
const TIER_XP = { 1: 1, 2: 1.5, 3: 2, 4: 2.5 };
// Опыт Мастера за ковку по редкости
const CRAFT_XP = { common: 150, rare: 400, epic: 1000, legendary: 2500, ancient: 5000, mythic: 8000 };
// Чертёжник: с какого уровня копирует какую редкость
const COPY_LV = { common: 30, rare: 30, epic: 45, legendary: 60, ancient: 75, mythic: 101 };
// Мистик: слияние трёх рун одной редкости и мира → руна следующей редкости. С какого уровня, сколько золота (× мир), опыт
const NEXT_RUNE = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'ancient', ancient: 'mythic' };
const FUSE_LV = { common: 1, rare: 1, epic: 20, legendary: 40, ancient: 80 }; // ключ — редкость сливаемых рун
const FUSE_GOLD = { common: 400, rare: 1500, epic: 6000, legendary: 15000, ancient: 40000 };
const FUSE_XP = { common: 40, rare: 120, epic: 400, legendary: 1200, ancient: 3000 };
// Рунолог: вырезать руну из эссенции мира
const CARVE = { common: { ess: 3, gold: 300 }, rare: { ess: 8, gold: 1200 }, epic: { ess: 20, gold: 5000 } };
// Алхимик: рецепты из трав (выход — штук за варку)
// Лунный лист — здоровье, энергия, мудрость; Огнецвет — сила, ярость, ловкость; Кровяной корень — стойкость, вампир
const BREW = {
  potHpA: { need: { moonLeaf: 1 }, gold: 60, n: 2, xp: 15 }, potRes: { need: { moonLeaf: 1 }, gold: 60, n: 2, xp: 15 },
  elxMind: { need: { moonLeaf: 3 }, gold: 350, n: 1, xp: 40 }, elxWind: { need: { moonLeaf: 2, fireBloom: 1 }, gold: 300, n: 1, xp: 40 },
  elxAtk: { need: { fireBloom: 3 }, gold: 350, n: 1, xp: 40 }, elxAgi: { need: { fireBloom: 2, moonLeaf: 1 }, gold: 350, n: 1, xp: 40 },
  elxFury: { need: { fireBloom: 4 }, gold: 450, n: 1, xp: 50 },
  elxDef: { need: { bloodRoot: 3 }, gold: 350, n: 1, xp: 40 }, elxVamp: { need: { bloodRoot: 4 }, gold: 500, n: 1, xp: 50 },
};
const HERBS = ['moonLeaf', 'fireBloom', 'bloodRoot'];
// Повар: рецепты (выход — порций за готовку). Специи повар может купить здесь же
const COOK = {
  foodStew: { need: { meat: 2, spices: 1 }, gold: 80, n: 2, xp: 30 },
  foodPie: { need: { meat: 1, mushroom: 1, spices: 1 }, gold: 80, n: 2, xp: 30 },
  foodSoup: { need: { mushroom: 3 }, gold: 60, n: 2, xp: 25 },
  foodCakes: { need: { mushroom: 1, spices: 1 }, gold: 60, n: 2, xp: 25 },
};
const SPICE_PRICE = 150;
const UP_RAR = { common: 'rare', epic: 'legendary' }; // Конструктор: копия может выйти старшей редкостью мира
// Задания дня: тип, цель, текст
const DAILY = {
  gath: [['res', 25], ['elite', 15], ['mini', 3]],
  craft: [['ench', 5], ['elite', 15], ['mini', 3]], // задания, выполнимые без чертежей
  myst: [['art', 1], ['elite', 15], ['mini', 3]],
  cook: [['cook', 3], ['elite', 15], ['mini', 3]],
};
const DQ_TEXT = {
  res: (n) => `Добудьте ${n} ресурсов данжей`, elite: (n) => `Победите ${n} синих или жёлтых монстров в данжах`,
  mini: (n) => `Победите ${n} полубоссов`, art: (n) => `Сделайте ${n} слияние рун, руну или варку`, cook: (n) => `Приготовьте еду ${n} раза`, ench: (n) => `Сделайте ${n} попыток заточки`, none: () => '',
};
const SCROLL = 'profScroll';
// Зачарователь: свитки к заточке (выход — 1 штука), в день — 2 + 1 за каждые 10 уровней после 60
const ENCHS = { enchBless: { need: { dust: 3 }, gold: 1500, xp: 80 }, enchWard: { need: { dust: 6, luckStone: 1 }, gold: 4000, xp: 200 } };
// Мастерская клана (server/index.js → WS): за уровень +5% опыта ремесла и −3% золота на ремесло
const WS_XP = 0.05, WS_GOLD = 0.03;

module.exports = function createCraft(d) {
  const { I, players } = d;
  const st = d.store.readJSON('craft.json', null) || {};
  st.fame ??= {}; // ключ (gath30, miner60, digger100…) → { name, at }
  const saveSt = () => { try { d.store.writeJSON('craft.json', st); } catch (e) { console.error('craft save', e.message); } };
  const pfOf = (pr) => (pr && pr.prof && PROF[pr.prof.id] ? pr.prof : null);
  const finalKey = (pf) => pf.b60 || pf.b30 || pf.id;
  const title = (pf) => (pf ? (BR[pf.b60] || BR[pf.b30] || PROF[pf.id]).name : '');
  const has = (pf, b) => !!pf && (pf.id === b || pf.b30 === b || pf.b60 === b);
  const online = (uid) => [...players.values()].filter((o) => o.uid === uid && !o.offline);
  const chat = (uid, text) => { for (const o of online(uid)) o.socket.emit('chat', { sys: true, keep: true, text }); };
  const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
  const wsLv = (x) => (d.wsLevel && x ? d.wsLevel(x) || 0 : 0); // x — uid или профиль
  const wsGoldK = (pr) => 1 - WS_GOLD * wsLv(pr); // скидка мастерской клана

  // ---------- Опыт и уровни ----------
  // Уровень упирается в выбор ветки (на 60 — только если у ветки 30 уровня есть ветки 60-го)
  const mustPick = (pf) => (pf.lv === 30 && !pf.b30) || (pf.lv === 60 && !pf.b60 && !!(BR[pf.b30] && BR[pf.b30].b60.length));
  function gain(uid, pr, n) {
    const pf = pfOf(pr);
    if (!pf || !(n > 0) || pf.lv >= MAX) return;
    n *= 1 + WS_XP * wsLv(uid); // мастерская клана
    pf.xp = (pf.xp || 0) + n;
    let up = 0;
    while (pf.lv < MAX && pf.xp >= need(pf)) {
      if (mustPick(pf)) { pf.xp = Math.min(pf.xp, need(pf)); break; } // сначала выбрать ветку
      pf.xp -= need(pf); pf.lv++; up++;
      for (const L of [30, 60, 100]) if (pf.lv === L) fameMark(uid, pr, L === 30 ? pf.id : L === 60 ? pf.b30 : finalKey(pf), L);
    }
    if (pf.lv >= MAX) pf.xp = 0;
    if (up) {
      const s = pf.lv % 5 === 0 ? ' Ремесло стало сильнее!' : '';
      const pick = mustPick(pf) ? ' Выберите ветку в Доме ремёсел.' : '';
      chat(uid, `🛠️ ${title(pf)}: ${pf.lv} уровень ремесла.${s}${pick}`);
    }
  }
  // Первые на сервере: 30 уровень профессии, 60 — ветки, 100 — конечной ветки
  function fameMark(uid, pr, key, L) {
    const k = key + L;
    if (!key || st.fame[k]) return;
    st.fame[k] = { name: pr.name || 'Герой', at: Date.now() };
    saveSt();
    const nm = (BR[key] || PROF[key] || {}).name || key;
    d.broadcast(`🏆 ${pr.name || 'Герой'} — первый на сервере: ${nm}, ${L} уровень ремесла!`);
  }

  // ---------- Задание дня ----------
  function daily(pf) {
    if (!pf.dq || pf.dq.day !== dayKey()) {
      const list = DAILY[pf.id] || [];
      const [type, goal] = list[Math.floor(Math.random() * list.length)] || ['none', 1];
      pf.dq = { day: dayKey(), type, goal, prog: 0, text: DQ_TEXT[type](goal), claimed: false };
    }
    return pf.dq;
  }
  function ev(uid, pr, type, n = 1) {
    const pf = pfOf(pr);
    if (!pf || !pf.dq || pf.dq.day !== dayKey() || pf.dq.type !== type || pf.dq.prog >= pf.dq.goal) return;
    pf.dq.prog = Math.min(pf.dq.goal, pf.dq.prog + n);
    if (pf.dq.prog >= pf.dq.goal) chat(uid, `🛠️ Задание дня выполнено: ${pf.dq.text}. Награда — в Доме ремёсел`);
  }
  const dqReward = (pf) => ({ xp: Math.round(need(pf) * 0.3), gold: 200 + 20 * pf.lv });
  function claim(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!pf) return { error: 'Сначала выберите профессию' };
    const q = daily(pf);
    if (q.claimed) return { error: 'Награда уже получена — новое задание завтра' };
    if (q.prog < q.goal) return { error: 'Задание ещё не выполнено' };
    q.claimed = true;
    const r = dqReward(pf);
    pr.gold += r.gold; d.Econ.gold('craft', r.gold);
    gain(p.uid, pr, r.xp);
    d.refresh(p); d.save();
    return { toast: `🛠️ Награда: ${fmt(r.gold)} 💰 и ${fmt(r.xp)} опыта ремесла` };
  }

  // ---------- Добытчик: больше ресурсов с монстров (server/index.js → lootFor) ----------
  const COMMON = (id, M) => M && ((M.kind === 'res' && !M.rareRes) || /^(ore|ess)\d$/.test(id));
  const RARE = (id, M) => M && ((M.kind === 'res' && M.rareRes) || /^core\d$/.test(id));
  function bonusPct(pf) {
    const s = step(pf), out = { common: 0, rare: 0 };
    if (!pf || pf.id !== 'gath') return out;
    out.common = 0.8 * s;
    if (pf.b30 === 'miner') out.common += 0.8 * s;
    if (pf.b60 === 'digger') out.common += 0.8 * s;
    if (pf.b60 === 'seeker') out.rare = 1.5 * s;
    return out;
  }
  const roundRnd = (x) => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0);
  // mats — добыча одного убийства (меняется на месте); m — монстр; dungeon — убит в данже
  function loot(o, pr, mats, m, dungeon) {
    const pf = pfOf(pr);
    if (!pf) return;
    if (dungeon) { // опыт в походах: Добытчику полный, остальным половина
      const xp = (KILL_XP[m.rank || 'normal'] || 0) * (TIER_XP[m.tier || 1] || 1) * (o.autofarm ? 0.6 : 1) * (pf.id === 'gath' ? 1 : 0.5);
      if (xp) gain(o.uid, pr, roundRnd(xp));
      if (m.rank === 'magic' || m.rank === 'rare') ev(o.uid, pr, 'elite');
      if (m.rank === 'mini') ev(o.uid, pr, 'mini');
    }
    if (dungeon && pf.b30 === 'hunter' && m.rank !== 'summon' && Math.random() < 0.01 * step(pf) * (pf.b60 === 'trapper' ? 2 : 1)) mats.meat = (mats.meat || 0) + 1;
    if (dungeon && pf.b30 === 'hunter' && mats.spices && Math.random() < 0.05 * step(pf) * (pf.b60 === 'forager' ? 2 : 1)) mats.spices++;
    if (pf.id === 'gath') {
      const b = bonusPct(pf);
      for (const [id, n] of Object.entries(mats)) {
        const M = I.MATS[id], pct = COMMON(id, M) ? b.common : RARE(id, M) ? b.rare : 0;
        const add = pct ? roundRnd((n * pct) / 100) : 0;
        if (add) mats[id] = n + add;
      }
      const res = Object.entries(mats).filter(([id]) => (I.MATS[id] || {}).kind === 'res').reduce((s, [, n]) => s + n, 0);
      if (res) ev(o.uid, pr, 'res', res);
    }
  }

  // ---------- Точки сбора (server/gather.js): бонус Добытчика, опыт ремесла ----------
  function gather(o, pr, kind, mats, tier) {
    const pf = pfOf(pr);
    if (!pf) return;
    const s = step(pf), id = Object.keys(mats)[0];
    if (pf.id === 'gath') {
      let p = 0.03 * s;
      if ((kind === 'herb' && pf.b30 === 'herb') || (kind !== 'herb' && pf.b30 === 'miner')) p += 0.05 * s;
      for (let k = 0; k < 2 && p > 0; k++, p -= 1) if (Math.random() < p) mats[id]++;
      if (kind === 'herb' && pf.b60 === 'zna') p += 0.04 * s;
      if (kind === 'herb' && pf.b30 === 'herb' && Math.random() < 0.02 * s * (pf.b60 === 'zna' ? 2 : 1)) { const h = HERBS.filter((x) => x !== id)[Math.floor(Math.random() * 2)]; mats[h] = (mats[h] || 0) + 1; }
      ev(o.uid, pr, 'res', Object.values(mats).reduce((a, b) => a + b, 0));
    }
    if (kind === 'herb' && (pf.b30 === 'hunter' || pf.b60 === 'garden') && Math.random() < 0.03 * s * (pf.b60 === 'forager' ? 2 : 1)) mats.mushroom = (mats.mushroom || 0) + 1;
    gain(o.uid, pr, roundRnd(4 * (TIER_XP[tier] || 1) * (pf.id === 'gath' ? 1 : 0.5)));
    return { keep: kind === 'herb' && pf.b60 === 'garden' && Math.random() < 0.02 * s }; // Садовник: точка не пустеет
  }

  // ---------- Мастер: ковка, заточка, звёзды, разбор (server/meta.js) ----------
  // Ковка по чертежу: скидка на золото, прибавка к шансу, доля сгорающих ресурсов, «работа мастера»
  function forgeMods(pr, r) {
    const pf = pfOf(pr), s = pf && pf.id === 'craft' ? step(pf) : 0;
    const mods = { goldK: wsGoldK(pr), chance: 0, lose: 0.5, mw: 0 };
    if (!s) return mods;
    mods.goldK *= 1 - 0.01 * s;
    mods.chance = 0.005 * s + (pf.b30 === 'smith' ? 0.0025 * s : 0);
    if (pf.b30 === 'smith') mods.lose = 0.25;
    if (pf.b30 === 'smith' && (pf.lv >= 60 || pf.b60)) mods.mw = 0.5 * s; // «работа мастера» — на любые вещи
    return mods;
  }
  function onForge(p, pr, r, ok) {
    const pf = pfOf(pr);
    if (!pf || pf.id !== 'craft') return;
    gain(p.uid, pr, Math.round((CRAFT_XP[r.rar] || 60) * (ok ? 1 : 0.3)));
    if (ok) ev(p.uid, pr, 'bp');
  }
  function onEnchant(p, pr, it) {
    const pf = pfOf(pr);
    if (!pf || pf.id !== 'craft') return;
    gain(p.uid, pr, 10 * (it.tier || 1)); ev(p.uid, pr, 'ench');
  }
  function onAbsorb(p, pr, it) {
    const pf = pfOf(pr);
    if (pf && pf.id === 'craft') gain(p.uid, pr, 100 * (it.tier || 1));
  }
  // Разбор: Старатель получает больше руды и эссенции (out меняется на месте); Мастеру — опыт и задание
  function onSalvage(p, pr, out, it) {
    const pf = pfOf(pr);
    if (!pf) return;
    if (pf.b30 === 'miner') { const pct = 2 * step(pf); for (const k of Object.keys(out)) if (/^(ore|ess)\d$/.test(k)) out[k] += roundRnd((out[k] * pct) / 100); }
    if (pf.id === 'craft') { gain(p.uid, pr, 3 * ((I.RAR_RANK || {})[it.rar] || 0) + 3); ev(p.uid, pr, 'salv'); }
  }

  // ---------- Чертёжник: копии своих чертежей ----------
  const copiesMax = (pf) => (pf.b30 !== 'draft' ? 0 : (1 + Math.floor((pf.lv - 30) / 15)) * (pf.b60 === 'copy' ? 2 : 1));
  const copiesUsed = (pf) => (pf.cp && pf.cp.day === dayKey() ? pf.cp.n : 0);
  function copyCost(pf, id) {
    const r = I.bpRecipe(id), B = I.MATS[id];
    const mats = {};
    for (const [k, n] of Object.entries(r.need)) if (/^(ore|ess)\d$/.test(k)) mats[k] = n;
    const k = pf.b60 === 'copy' ? 0.4 : 0.6;
    return { gold: Math.round(r.gold * k), mats, lv: COPY_LV[B.rar] || 101, set: !!B.set };
  }
  function copyList(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), M = pr.mats || {};
    if (!pf || pf.b30 !== 'draft') return { list: [] };
    const list = Object.keys(M).filter((k) => M[k] > 0 && I.MATS[k] && I.MATS[k].kind === 'bp').map((id) => {
      const B = I.MATS[id], c = copyCost(pf, id);
      const why = pf.lv < c.lv ? `С ${c.lv} уровня ремесла` : c.set && pf.b60 !== 'constr' ? 'Комплекты копирует Конструктор' : '';
      return { id, name: B.name, rar: B.rar, color: B.color, tier: B.tier, set: B.set, have: M[id], gold: c.gold, why,
        mats: Object.entries(c.mats).map(([k, n]) => ({ ...I.matView(k, n), need: n, have: M[k] || 0 })) };
    }).sort((a, b) => !!a.why - !!b.why || b.tier - a.tier);
    return { list, used: copiesUsed(pf), max: copiesMax(pf), up: pf.b60 === 'constr' ? step(pf) : 0 };
  }
  // Почему Чертёжник не может скопировать чертёж (пусто — может)
  function copyWhy(pr, id) {
    const pf = pfOf(pr), B = I.MATS[id];
    if (!pf || pf.b30 !== 'draft') return 'Копии делает Чертёжник';
    if (!B || B.kind !== 'bp') return 'Нет такого чертежа';
    const c = copyCost(pf, id);
    if (pf.lv < c.lv) return `Этот чертёж копируют с ${c.lv} уровня ремесла`;
    if (c.set && pf.b60 !== 'constr') return 'Чертежи комплектов копирует Конструктор';
    if (copiesUsed(pf) >= copiesMax(pf)) return 'Копии на сегодня закончились — завтра будут новые';
    return '';
  }
  // Сделать копию: тратит копию дня и даёт опыт Чертёжнику; ресурсы и золото платит вызывающий. → { out, mats, gold } | { error }
  function copyFor(p, pr, id) {
    const why = copyWhy(pr, id);
    if (why) return { error: why };
    const pf = pfOf(pr), B = I.MATS[id], c = copyCost(pf, id);
    let out = id, n = 1;
    if (pf.b60 === 'constr' && UP_RAR[B.rar] && Math.random() < 0.01 * step(pf)) {
      const up = I.bpId(B.cat, B.tpl, UP_RAR[B.rar]);
      if (I.MATS[up]) out = up;
    } else if (pf.b60 === 'constr' && !UP_RAR[B.rar] && Math.random() < 0.005 * step(pf)) n = 2; // древние: вторая копия (мифические не копируются)
    pf.cp = { day: dayKey(), n: copiesUsed(pf) + 1 };
    gain(p.uid, pr, Math.round((CRAFT_XP[B.rar] || 60) * 0.5));
    return { out, n, mats: c.mats, gold: c.gold };
  }
  function copy(p, id) {
    const pr = d.getProfile(p.uid), M = pr.mats || {};
    if (!(M[id] > 0)) return { error: 'Нет такого чертежа' };
    const why = copyWhy(pr, id);
    if (why) return { error: why };
    const c = copyCost(pfOf(pr), id);
    if (pr.gold < c.gold) return { error: `Нужно ${fmt(c.gold)} 💰` };
    const miss = Object.entries(c.mats).filter(([k, n]) => (M[k] || 0) < n);
    if (miss.length) return { error: `Не хватает: ${miss.map(([k, n]) => `${I.MATS[k].name} ×${n - (M[k] || 0)}`).join(', ')}` };
    const r = copyFor(p, pr, id);
    pr.gold -= c.gold; d.Econ.gold('craft', -c.gold);
    I.takeMats(pr, c.mats);
    I.addMat(pr, r.out, r.n);
    d.refresh(p); d.save();
    return { toast: r.out !== id ? `📜 Удача! Копия вышла лучше: ${I.MATS[r.out].name}` : r.n > 1 ? `📜 Удача! Две копии: ${I.MATS[id].name} ×2` : `📜 Готова копия: ${I.MATS[id].name}` };
  }

  // ---------- Мистик: слияние рун, Рунолог — вырезать руну, Алхимик — варка ----------
  const isMyst = (pf) => !!pf && pf.id === 'myst';
  const fuseMax = (pf) => Math.floor((3 + Math.floor(pf.lv / 20)) * (pf.b30 === 'runer' ? 2 : 1) * (pf.b60 === 'rmaster' ? 1.5 : 1));
  const fuseUsed = (pf) => (pf.fu && pf.fu.day === dayKey() ? pf.fu.n : 0);
  const fuseGoldK = (pf) => (1 - 0.01 * step(pf)) * (pf.b30 === 'runer' ? 0.6 : 1) * (pf.b60 === 'rmaster' ? 0.8 : 1);
  // Самая старшая редкость, которую Мистик может слить (ключ — редкость входных рун)
  const topFuse = (pf) => Object.keys(FUSE_LV).filter((r) => pf.lv >= FUSE_LV[r] && (r !== 'ancient' || pf.b30 === 'runer')).pop();
  const canFuse = (pf, rar) => !!FUSE_LV[rar] && pf.lv >= FUSE_LV[rar] && (rar !== 'ancient' || pf.b30 === 'runer');
  const fuseGold = (pf, rar, tier, pr) => Math.round(FUSE_GOLD[rar] * (I.TIER_MULT[tier] || 1) * fuseGoldK(pf) * wsGoldK(pr));
  const freeRunes = (pr) => (pr.items || []).filter((i) => i.cat === 'rune' && i.loc !== 'wh');
  const runeView = (it) => { const v = I.itemView(it); return { id: it.id, tpl: it.tpl, rar: it.rar, tier: it.tier || 1, n: 1 + (it.dupes || 0), bound: !!it.bound, name: v.name, icon: v.icon, color: v.color }; };
  function runeList(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!isMyst(pf)) return { list: [] };
    const list = freeRunes(pr).map(runeView).sort((a, b) => b.tier - a.tier || (I.RAR_RANK[b.rar] || 0) - (I.RAR_RANK[a.rar] || 0));
    const cost = {};
    for (const r of Object.keys(FUSE_LV)) cost[r] = { lv: FUSE_LV[r], ok: canFuse(pf, r), gold: [1, 2, 3, 4].map((t) => fuseGold(pf, r, t, pr)), to: NEXT_RUNE[r] };
    const tpls = Object.entries(I.TEMPLATES.rune).map(([id, t]) => ({ id, name: t.name, icon: t.icon }));
    const carve = pf.b30 === 'runer' ? Object.fromEntries(Object.entries(CARVE).map(([r, c]) => [r, [1, 2, 3, 4].map((t) => ({ ess: c.ess, gold: Math.round(c.gold * (I.TIER_MULT[t] || 1) * fuseGoldK(pf) * wsGoldK(pr)), have: (pr.mats || {})[`ess${t}`] || 0 }))])) : null;
    return { list, used: fuseUsed(pf), max: fuseMax(pf), cost, runer: pf.b30 === 'runer', tpls, carve };
  }
  // Взять одну копию руны: со звёздами — минус звезда, иначе руна уходит
  const takeRune = (pr, it) => { if ((it.dupes || 0) > 0) it.dupes--; else pr.items = pr.items.filter((i) => i !== it); };
  function fuse(p, ids, tpl) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!isMyst(pf)) return { error: 'Руны сливает Мистик' };
    if (!Array.isArray(ids) || ids.length !== 3) return { error: 'Выберите три руны' };
    if (fuseUsed(pf) >= fuseMax(pf)) return { error: 'Слияния на сегодня закончились — завтра будут новые' };
    const runes = freeRunes(pr), use = new Map();
    for (const id of ids.map(String)) {
      const it = runes.find((i) => i.id === id);
      if (!it) return { error: 'Руна не найдена — она должна лежать в сумке' };
      use.set(it, (use.get(it) || 0) + 1);
      if (use.get(it) > 1 + (it.dupes || 0)) return { error: 'Не хватает копий этой руны' };
    }
    const all = [...use.keys()], { rar } = all[0], tier = all[0].tier || 1;
    if (all.some((i) => i.rar !== rar || (i.tier || 1) !== tier)) return { error: 'Нужны три руны одной редкости и одного мира' };
    if (!NEXT_RUNE[rar]) return { error: 'Мифические руны не сливаются' };
    if (!canFuse(pf, rar)) return { error: rar === 'ancient' ? 'Древние руны сливает Рунолог с 80 уровня ремесла' : `Такие руны сливают с ${FUSE_LV[rar]} уровня ремесла` };
    const gold = fuseGold(pf, rar, tier, pr);
    if (pr.gold < gold) return { error: `Нужно ${fmt(gold)} 💰` };
    const pickTpl = pf.b30 === 'runer' && I.TEMPLATES.rune[tpl] ? tpl : null;
    pr.gold -= gold; d.Econ.gold('craft', -gold);
    for (const [it, n] of use) for (let k = 0; k < n; k++) takeRune(pr, it);
    const out = I.createItem('rune', NEXT_RUNE[rar], tier, pickTpl);
    if (all.some((i) => i.bound)) out.bound = 1; // из личной руны выходит личная
    I.addItem(pr, out, 1e9);
    pf.fu = { day: dayKey(), n: fuseUsed(pf) + 1 };
    gain(p.uid, pr, FUSE_XP[rar] || 40); ev(p.uid, pr, 'art');
    d.refresh(p); d.save();
    return { toast: `✨ Слияние удалось: ${I.itemView(out).name}` };
  }
  function carve(p, rar, tier, tpl) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), C = CARVE[rar];
    if (!pf || pf.b30 !== 'runer') return { error: 'Руны вырезает Рунолог' };
    if (!C || !(tier >= 1 && tier <= 4)) return { error: 'Нет такой руны' };
    if (fuseUsed(pf) >= fuseMax(pf)) return { error: 'Работа с рунами на сегодня закончилась — завтра продолжите' };
    const gold = Math.round(C.gold * (I.TIER_MULT[tier] || 1) * fuseGoldK(pf) * wsGoldK(pr)), ess = `ess${tier}`;
    if (pr.gold < gold) return { error: `Нужно ${fmt(gold)} 💰` };
    if (((pr.mats || {})[ess] || 0) < C.ess) return { error: `Нужно: ${I.MATS[ess].name} ×${C.ess}` };
    pr.gold -= gold; d.Econ.gold('craft', -gold);
    I.takeMats(pr, { [ess]: C.ess });
    const out = I.createItem('rune', rar, tier, I.TEMPLATES.rune[tpl] ? tpl : null);
    out.bound = 1; // вырезанная руна — личная
    I.addItem(pr, out, 1e9);
    pf.fu = { day: dayKey(), n: fuseUsed(pf) + 1 };
    gain(p.uid, pr, Math.round((FUSE_XP[rar] || 40) / 2)); ev(p.uid, pr, 'art');
    d.refresh(p); d.save();
    return { toast: `🔪 Готова руна: ${I.itemView(out).name}` };
  }
  // Алхимик: ступень силы (I–IV) по уровню ремесла; что выходит из рецепта; цена и двойная порция по ветке 60 уровня
  const brewOut = (pf, id) => (id === 'potRes' ? id : `${id === 'potHpA' ? 'potHpA' : id + 'A'}${Math.max(1, I.alchTier(pf.lv))}`);
  const isPot = (id) => id === 'potHpA' || id === 'potRes';
  const brewGoldK = (pf, id, pr) => ((pf.b60 === 'healer' && isPot(id)) || (pf.b60 === 'battle' && !isPot(id)) ? 0.6 : 1) * wsGoldK(pr);
  const brewDouble = (pf, id) => step(pf) + ((pf.b60 === 'healer' && isPot(id)) || (pf.b60 === 'battle' && !isPot(id)) ? step(pf) : 0); // %
  function brewList(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), M = pr.mats || {};
    if (!pf || pf.b30 !== 'alch') return { list: [] };
    const t = Math.max(1, I.alchTier(pf.lv)), nx = I.ALCH_TIER[t + 1];
    return { herbs: HERBS.map((h) => ({ ...I.matView(h, M[h] || 0), have: M[h] || 0 })), double: step(pf), tier: t, next: nx ? nx.lv : 0,
      list: Object.entries(BREW).map(([id, r]) => { const out = brewOut(pf, id); return { id, ...I.matView(out, r.n), desc: I.MATS[out].desc, need: Object.entries(r.need).map(([h, n]) => ({ icon: I.MATS[h].icon, name: I.MATS[h].name, n, have: M[h] || 0 })), gold: Math.round(r.gold * brewGoldK(pf, id, pr)), n: r.n, dbl: brewDouble(pf, id), have: M[out] || 0 }; }) };
  }
  function brew(p, id, times) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), r = BREW[id];
    if (!pf || pf.b30 !== 'alch') return { error: 'Зелья варит Алхимик' };
    if (!r) return { error: 'Нет такого рецепта' };
    const out = brewOut(pf, id);
    const k = Math.max(1, Math.min(10, Math.floor(+times || 1))), bg = Math.round(r.gold * brewGoldK(pf, id, pr));
    const miss = Object.entries(r.need).find(([h, n]) => ((pr.mats || {})[h] || 0) < n * k);
    if (miss) return { error: `Нужно: ${I.MATS[miss[0]].name} ×${miss[1] * k}` };
    if (pr.gold < bg * k) return { error: `Нужно ${fmt(bg * k)} 💰` };
    pr.gold -= bg * k; d.Econ.gold('craft', -bg * k);
    I.takeMats(pr, Object.fromEntries(Object.entries(r.need).map(([h, n]) => [h, n * k])));
    let n = 0, dbl = 0;
    for (let i = 0; i < k; i++) { const two = Math.random() < brewDouble(pf, id) / 100; n += r.n * (two ? 2 : 1); dbl += two; }
    I.addMat(pr, out, n);
    gain(p.uid, pr, r.xp * k); ev(p.uid, pr, 'art', k);
    d.refresh(p); d.save();
    return { toast: `⚗️ Сварено: ${I.MATS[out].name} ×${n}${dbl ? ' — двойная порция!' : ''}` };
  }

  // ---------- Зачарователь: свитки к заточке ----------
  const enchMax = (pf) => (pf.b60 === 'enchanter' ? 2 + Math.floor((pf.lv - 60) / 10) : 0);
  const enchUsed = (pf) => (pf.en && pf.en.day === dayKey() ? pf.en.n : 0);
  const enchGold = (r, pr, pf) => Math.round(r.gold * (1 - 0.01 * step(pf)) * wsGoldK(pr));
  function enchList(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), M = pr.mats || {};
    if (!pf || pf.b60 !== 'enchanter') return { list: [] };
    return { used: enchUsed(pf), max: enchMax(pf), list: Object.entries(ENCHS).map(([id, r]) => ({ ...I.matView(id, 1), id, desc: I.MATS[id].desc, gold: enchGold(r, pr, pf), have: M[id] || 0,
      need: Object.entries(r.need).map(([h, n]) => ({ icon: I.MATS[h].icon, name: I.MATS[h].name, n, have: M[h] || 0 })) })) };
  }
  function enchMake(p, id) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), r = ENCHS[id];
    if (!pf || pf.b60 !== 'enchanter') return { error: 'Свитки делает Зачарователь' };
    if (!r) return { error: 'Нет такого свитка' };
    if (enchUsed(pf) >= enchMax(pf)) return { error: 'Свитки на сегодня закончились — завтра продолжите' };
    const gold = enchGold(r, pr, pf);
    const miss = Object.entries(r.need).find(([h, n]) => ((pr.mats || {})[h] || 0) < n);
    if (miss) return { error: `Нужно: ${I.MATS[miss[0]].name} ×${miss[1]}` };
    if (pr.gold < gold) return { error: `Нужно ${fmt(gold)} 💰` };
    pr.gold -= gold; d.Econ.gold('craft', -gold);
    I.takeMats(pr, r.need);
    I.addMat(pr, id, 1);
    pf.en = { day: dayKey(), n: enchUsed(pf) + 1 };
    gain(p.uid, pr, r.xp); ev(p.uid, pr, 'art');
    d.refresh(p); d.save();
    return { toast: `📃 Готово: ${I.MATS[id].name}` };
  }

  // ---------- Повар: готовка ----------
  const isCook = (pf) => !!pf && pf.id === 'cook';
  const cookGoldK = (pf, pr) => (pf.b30 === 'chef' ? 0.6 : 1) * (pf.b60 === 'gourmet' ? 0.75 : 1) * wsGoldK(pr);
  const cookDouble = (pf) => step(pf) * (pf.b30 === 'chef' ? 2 : 1) + (pf.b60 === 'gourmet' ? step(pf) : 0); // %
  const cookN = (pf, r) => r.n + (pf.b60 === 'feast' ? 1 : 0); // Мастер пира: на порцию больше
  function cookList(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), M = pr.mats || {};
    if (!isCook(pf)) return { list: [] };
    return { ingr: ['meat', 'mushroom', 'spices'].map((h) => ({ ...I.matView(h, M[h] || 0), have: M[h] || 0 })), double: cookDouble(pf), spice: SPICE_PRICE,
      list: Object.entries(COOK).map(([id, r]) => ({ ...I.matView(id, r.n), id, desc: I.MATS[id].desc, need: Object.entries(r.need).map(([h, n]) => ({ icon: I.MATS[h].icon, name: I.MATS[h].name, n, have: M[h] || 0 })), gold: Math.round(r.gold * cookGoldK(pf, pr)), n: cookN(pf, r), have: M[id] || 0 })) };
  }
  function cook(p, id, times) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), r = COOK[id];
    if (!isCook(pf)) return { error: 'Еду готовит Повар' };
    if (!r) return { error: 'Нет такого рецепта' };
    const k = Math.max(1, Math.min(10, Math.floor(+times || 1))), gold = Math.round(r.gold * cookGoldK(pf, pr)) * k;
    const miss = Object.entries(r.need).find(([h, n]) => ((pr.mats || {})[h] || 0) < n * k);
    if (miss) return { error: `Нужно: ${I.MATS[miss[0]].name} ×${miss[1] * k}` };
    if (pr.gold < gold) return { error: `Нужно ${fmt(gold)} 💰` };
    pr.gold -= gold; d.Econ.gold('craft', -gold);
    I.takeMats(pr, Object.fromEntries(Object.entries(r.need).map(([h, n]) => [h, n * k])));
    let n = 0, dbl = 0;
    for (let i = 0; i < k; i++) { const two = Math.random() < cookDouble(pf) / 100; n += cookN(pf, r) * (two ? 2 : 1); dbl += two; }
    I.addMat(pr, id, n);
    gain(p.uid, pr, r.xp * k); ev(p.uid, pr, 'cook', k);
    d.refresh(p); d.save();
    return { toast: `🍲 Готово: ${I.MATS[id].name} ×${n}${dbl ? ' — двойная порция!' : ''}` };
  }
  function buySpice(p, times) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!isCook(pf)) return { error: 'Специи продают только поварам' };
    const k = Math.max(1, Math.min(20, Math.floor(+times || 1))), gold = SPICE_PRICE * k;
    if (pr.gold < gold) return { error: `Нужно ${fmt(gold)} 💰` };
    pr.gold -= gold; d.Econ.gold('craft', -gold);
    I.addMat(pr, 'spices', k);
    d.refresh(p); d.save();
    return { toast: `🧂 Куплено: Мешочек специй ×${k}` };
  }

  // ---------- Заказы (server/orders.js): мастер работает из материалов заказчика ----------
  // Залог по базовому рецепту (без скидок мастера): что и сколько положить
  const ORD = { brew: BREW, cook: COOK, ench: ENCHS };
  function ordPledge(type, id, k = 1, rar = '', tier = 1) {
    if (type === 'fuse') return FUSE_GOLD[rar] && NEXT_RUNE[rar] ? { mats: {}, gold: Math.round(FUSE_GOLD[rar] * (I.TIER_MULT[tier] || 1)) } : null;
    const r = ORD[type] && ORD[type][id];
    if (!r) return null;
    return { mats: Object.fromEntries(Object.entries(r.need).map(([h, n]) => [h, n * k])), gold: r.gold * k };
  }
  // Что заказ даст на выходе у новичка (для подписи на доске)
  const ordName = (type, id) => (type === 'brew' ? I.MATS[brewOut({ lv: 1 }, id)].name.replace(/ I$/, '') : (I.MATS[id] || {}).name || id);
  // Может ли мастер взяться: '' — да, иначе почему нет
  function ordWhy(pr, type, rar) {
    const pf = pfOf(pr);
    if (type === 'brew') return pf && pf.b30 === 'alch' ? '' : 'Зелья варит Алхимик';
    if (type === 'cook') return isCook(pf) ? '' : 'Еду готовит Повар';
    if (type === 'ench') return !pf || pf.b60 !== 'enchanter' ? 'Свитки делает Зачарователь' : enchUsed(pf) >= enchMax(pf) ? 'Свитки на сегодня закончились' : '';
    if (type === 'fuse') {
      if (!isMyst(pf)) return 'Руны сливает Мистик';
      if (!canFuse(pf, rar)) return rar === 'ancient' ? 'Древние руны сливает Рунолог с 80 уровня' : `С ${FUSE_LV[rar]} уровня ремесла`;
      return fuseUsed(pf) >= fuseMax(pf) ? 'Слияния на сегодня закончились' : '';
    }
    return 'Нет такой работы';
  }
  // Выполнить: бонусы мастера (двойная порция, ступень зелья, выбор руны), опыт и дневные лимиты — мастеру.
  // → { out, n } для материалов или { item } для руны; gold — сколько золота рецепта ушло с учётом скидок мастера
  function ordDo(p, pr, o) {
    const why = ordWhy(pr, o.type, o.rar);
    if (why) return { error: why };
    const pf = pfOf(pr), k = o.k || 1;
    if (o.type === 'brew') {
      const r = BREW[o.rec], out = brewOut(pf, o.rec); let n = 0;
      for (let i = 0; i < k; i++) n += r.n * (Math.random() < brewDouble(pf, o.rec) / 100 ? 2 : 1);
      gain(p.uid, pr, r.xp * k); ev(p.uid, pr, 'art', k);
      return { out, n, gold: Math.round(r.gold * brewGoldK(pf, o.rec, pr)) * k };
    }
    if (o.type === 'cook') {
      const r = COOK[o.rec]; let n = 0;
      for (let i = 0; i < k; i++) n += cookN(pf, r) * (Math.random() < cookDouble(pf) / 100 ? 2 : 1);
      gain(p.uid, pr, r.xp * k); ev(p.uid, pr, 'cook', k);
      return { out: o.rec, n, gold: Math.round(r.gold * cookGoldK(pf, pr)) * k };
    }
    if (o.type === 'ench') {
      const r = ENCHS[o.rec];
      pf.en = { day: dayKey(), n: enchUsed(pf) + 1 };
      gain(p.uid, pr, r.xp); ev(p.uid, pr, 'art');
      return { out: o.rec, n: 1, gold: enchGold(r, pr, pf) };
    }
    // Слияние: вид руны выбирает только Рунолог (заказчик мог указать желаемый)
    const item = I.createItem('rune', NEXT_RUNE[o.rar], o.tier, pf.b30 === 'runer' && I.TEMPLATES.rune[o.tpl] ? o.tpl : null);
    if (o.bound) item.bound = 1;
    pf.fu = { day: dayKey(), n: fuseUsed(pf) + 1 };
    gain(p.uid, pr, FUSE_XP[o.rar] || 40); ev(p.uid, pr, 'art');
    return { item, gold: fuseGold(pf, o.rar, o.tier, pr) };
  }
  const ordRecipes = () => ({ brew: Object.keys(BREW).map((id) => ({ id, name: ordName('brew', id), ...ordPledge('brew', id), n: BREW[id].n })),
    cook: Object.keys(COOK).map((id) => ({ id, name: ordName('cook', id), ...ordPledge('cook', id), n: COOK[id].n })),
    ench: Object.keys(ENCHS).map((id) => ({ id, name: ordName('ench', id), ...ordPledge('ench', id), n: 1 })) });

  // ---------- Выбор профессии и веток ----------
  function pick(p, id, sure) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    if (!PROF[id]) return { error: 'Нет такой профессии' };
    if (PROF[id].soon) return { error: 'Эта профессия скоро откроется' };
    if (pf && pf.id === id) return { error: 'Это уже ваша профессия' };
    if (pf && pf.lv > 1 && !sure) return { confirm: `Сменить профессию? «${PROF[pf.id].name}» ${pf.lv} уровня пропадёт, новая начнётся с 1 уровня.` };
    pr.prof = { id, lv: 1, xp: 0, b30: null, b60: null };
    daily(pr.prof);
    d.save();
    if (d.quest) try { d.quest(p.uid, 'prof', 1); } catch { /* проводник — не главное */ }
    return { toast: `${PROF[id].icon} Ваша профессия — ${PROF[id].name}!` };
  }
  function branch(p, id, useScroll) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr), B = BR[id];
    if (!pf || !B) return { error: 'Нет такой ветки' };
    if (B.soon) return { error: 'Эта ветка скоро откроется' };
    const at = PROF[B.of] ? 30 : 60;
    if (at === 30 ? !PROF[pf.id].b30.includes(id) : !(BR[pf.b30] && BR[pf.b30].b60.includes(id))) return { error: 'Эта ветка не для вашей профессии' };
    if (pf.lv < at) return { error: `Ветку выбирают на ${at} уровне ремесла` };
    const cur = at === 30 ? pf.b30 : pf.b60;
    if (cur === id) return { error: 'Эта ветка уже выбрана' };
    if (cur) { // смена выбранной ветки — только свитком
      if (!((pr.mats || {})[SCROLL] > 0)) return { error: 'Сменить ветку можно Свитком перемены пути', needScroll: true };
      if (!useScroll) return { confirm: `Потратить Свиток перемены пути и сменить «${BR[cur].name}» на «${B.name}»? Уровень ремесла сохранится.` };
      I.takeMats(pr, { [SCROLL]: 1 });
    }
    if (at === 30) { pf.b30 = id; if (pf.b60 && !B.b60.includes(pf.b60)) pf.b60 = null; } else pf.b60 = id;
    gain(p.uid, pr, 1); // уровень мог упереться в выбор ветки — продолжить
    d.save();
    return { toast: `🛠️ Ваша ветка — ${B.name}!${at === 30 && pf.lv >= 60 && !pf.b60 ? ' Выберите ветку 60 уровня.' : ''}` };
  }

  // ---------- Рейтинг мастеров ----------
  let topCache = null, topAt = 0;
  function top() {
    if (topCache && Date.now() - topAt < 60e3) return topCache;
    const by = { gath: [], craft: [], cook: [], myst: [] };
    for (const [uid, pr] of Object.entries(d.profiles())) {
      const pf = pfOf(pr);
      if (pf && by[pf.id]) by[pf.id].push({ uid, name: pr.name || 'Герой', lv: pf.lv, xp: Math.floor(pf.xp || 0), t: title(pf) });
    }
    for (const k of Object.keys(by)) by[k] = by[k].sort((a, b) => b.lv - a.lv || b.xp - a.xp).slice(0, 10).map(({ uid, ...x }) => x);
    topCache = by; topAt = Date.now();
    return by;
  }

  // ---------- Окно ----------
  const effects = (pf) => {
    if (!pf) return [];
    const s = step(pf), out = [];
    if (pf.id === 'gath') {
      const b = bonusPct(pf);
      out.push(`+${+b.common.toFixed(1)}% руды, эссенции и ресурсов данжей с монстров`);
      if (b.rare) out.push(`+${+b.rare.toFixed(1)}% редких ресурсов данжей и ядер`);
      if (pf.b30 === 'miner') out.push(`+${2 * s}% руды и эссенции при разборе вещей`);
      out.push(`Точки сбора: шанс +1 к добыче ${3 * s}%`);
      if (pf.b30 === 'herb') out.push(`Лунные травы: ещё +${(pf.b60 === 'zna' ? 9 : 5) * s}% к шансу лишней травы и шанс второй травы ${(pf.b60 === 'zna' ? 4 : 2) * s}%`);
      if (pf.b60 === 'garden') out.push(`Шанс, что точка трав не опустеет: ${2 * s}% · грибы у трав: ${3 * s}%`);
      if (pf.b30 === 'miner') out.push(`Рудные жилы и кристаллы: ещё +${5 * s}% к шансу лишней добычи`);
    } else if (pf.id === 'craft') {
      const m = forgeMods({ prof: pf }, { cat: '' });
      out.push(`Ковка по чертежам: −${s}% золота, +${+(m.chance * 100).toFixed(2)}% к шансу`);
      if (pf.b30 === 'smith') out.push('При неудачной ковке сгорает четверть ресурсов, а не половина');
      if (pf.b30 === 'smith' && (pf.lv >= 60 || pf.b60)) out.push(`Выкованные вещи сильнее на ${+(0.5 * s).toFixed(1)}% («работа мастера»)`);
      if (pf.b30 === 'draft') out.push(`Копий чертежей в день: ${copiesMax(pf)}`);
      if (pf.b60 === 'constr') out.push(`Шанс, что копия выйдет старшей редкости мира: ${s}%; для древних — шанс второй копии ${+(s / 2).toFixed(1)}%`);
    } else if (pf.id === 'cook') {
      out.push(`Шанс двойной порции: ${cookDouble(pf)}%`);
      if (pf.b30 === 'chef') out.push(`Готовка на ${Math.round((1 - cookGoldK(pf, null)) * 100)}% дешевле`);
      if (pf.b60 === 'feast') out.push('Каждая готовка — на порцию больше');
      if (pf.b30 === 'hunter') { const k1 = pf.b60 === 'trapper' ? 2 : 1, k2 = pf.b60 === 'forager' ? 2 : 1; out.push(`Шанс лишнего мяса с монстра данжа ${s * k1}%, лишних специй ${5 * s * k2}%, грибов у точек трав +${3 * s * k2}%`); }
    } else if (pf.id === 'myst') {
      out.push(`Слияний рун в день: ${fuseMax(pf)} · золото на слияние −${Math.round((1 - fuseGoldK(pf)) * 100)}%`);
      out.push(`Сливает до ${({ common: 'редких', rare: 'эпических', epic: 'легендарных', legendary: 'древних', ancient: 'мифических' })[topFuse(pf)]} рун`);
      if (pf.b30 === 'runer') out.push('Сам выбирает вид новой руны; вырезает руны из эссенции');
      if (pf.b30 === 'alch') { const t = Math.max(1, I.alchTier(pf.lv)), A = I.ALCH_TIER[t], nx = I.ALCH_TIER[t + 1]; out.push(`Зелья и эликсиры ${['', 'I', 'II', 'III', 'IV'][t]} ступени: зелье целителя ${Math.round(A.heal * 100)}% здоровья, эликсиры ×${String(A.k).replace('.', ',')} к лавочным на ${A.mins} мин${nx ? ` · следующая ступень с ${nx.lv} уровня` : ''}`); out.push(`Шанс двойной порции ${s}%${pf.b60 === 'healer' ? `, зелий — ${2 * s}%` : pf.b60 === 'battle' ? `, эликсиров — ${2 * s}%` : ''}`); }
      if (pf.b60 === 'healer') out.push('Зелья на 40% дешевле');
      if (pf.b60 === 'battle') out.push('Эликсиры на 40% дешевле');
      if (pf.b60 === 'enchanter') out.push(`Свитков заточки и защиты в день: ${enchMax(pf)}`);
    }
    return out;
  };
  function info(p) {
    const pr = d.getProfile(p.uid), pf = pfOf(pr);
    const q = pf ? daily(pf) : null;
    const brView = (id) => ({ id, ...BR[id] });
    return {
      prof: pf ? { id: pf.id, name: PROF[pf.id].name, icon: PROF[pf.id].icon, title: title(pf), lv: pf.lv, xp: Math.floor(pf.xp || 0), need: pf.lv >= MAX ? 0 : need(pf), step: step(pf),
        b30: pf.b30, b60: pf.b60, pick30: pf.lv >= 30 ? PROF[pf.id].b30.map(brView) : null, pick60: pf.lv >= 60 && pf.b30 && BR[pf.b30] && BR[pf.b30].b60.length ? BR[pf.b30].b60.map(brView) : null,
        effects: effects(pf).concat(wsLv(pr) ? [`🔨 Мастерская клана ${wsLv(pr)} ур.: +${Math.round(WS_XP * 100 * wsLv(pr))}% опыта ремесла, −${Math.round(WS_GOLD * 100 * wsLv(pr))}% золота на ремесло`] : []), next: pf.lv < MAX ? effects({ ...pf, lv: (step(pf) + 1) * 5 }) : [], nextLv: (step(pf) + 1) * 5,
        daily: q && { ...q, reward: dqReward(pf) }, copies: pf.b30 === 'draft' ? { used: copiesUsed(pf), max: copiesMax(pf) } : null,
        runes: isMyst(pf), brew: pf.b30 === 'alch', cook: isCook(pf), ench: pf.b60 === 'enchanter' } : null,
      profs: Object.entries(PROF).map(([id, x]) => ({ id, name: x.name, icon: x.icon, desc: x.desc, soon: !!x.soon, b30: x.b30.map((b) => ({ id: b, name: BR[b].name, desc: BR[b].desc, soon: !!BR[b].soon, b60: BR[b].b60.map((c) => ({ id: c, name: BR[c].name, desc: BR[c].desc })) })) })),
      scrolls: (pr.mats || {})[SCROLL] || 0, scrollPrice: d.scrollPrice ? d.scrollPrice() : 0,
    };
  }
  function fame() {
    const name = (k) => (BR[k] || PROF[k] || {}).name || k;
    return Object.entries(st.fame).map(([k, v]) => { const m = k.match(/^(.*?)(30|60|100)$/); return { what: `${name(m[1])} · ${m[2]} уровень`, name: v.name, at: v.at, lv: +m[2] }; }).sort((a, b) => b.lv - a.lv || a.at - b.at);
  }
  function act(p, op, x = {}) {
    switch (op) {
      case 'pick': return pick(p, String(x.id || ''), !!x.sure);
      case 'branch': return branch(p, String(x.id || ''), !!x.sure);
      case 'claim': return claim(p);
      case 'copyList': return copyList(p);
      case 'copy': return copy(p, String(x.id || ''));
      case 'runeList': return runeList(p);
      case 'fuse': return fuse(p, x.ids, String(x.tpl || ''));
      case 'carve': return carve(p, String(x.rar || ''), Math.floor(+x.tier || 0), String(x.tpl || ''));
      case 'cookList': return cookList(p);
      case 'cook': return cook(p, String(x.id || ''), x.n);
      case 'spice': return buySpice(p, x.n);
      case 'brewList': return brewList(p);
      case 'brew': return brew(p, String(x.id || ''), x.n);
      case 'enchList': return enchList(p);
      case 'enchMake': return enchMake(p, String(x.id || ''));
      case 'top': return { top: top(), fame: fame() };
      default: return info(p);
    }
  }
  return { act, loot, gather, forgeMods, copyFor, copyWhy, ordPledge, ordName, ordWhy, ordDo, ordRecipes, FUSE_LV, NEXT_RUNE, onForge, onEnchant, onAbsorb, onSalvage, title: (pr) => title(pfOf(pr)), PROF, BR, need, SCROLL };
};
