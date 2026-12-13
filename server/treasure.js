// Ивент «Охота за сокровищами» (03.12): пока ивент идёт, в обычных данжах каждого мира появляются сундуки — в случайном
// месте, далеко от входа, с охраной из двух монстров. Открывает первый, кто дойдёт и продержит открытие 3 с (сервер проверяет
// время и расстояние). Каждый ищет в 6 данжах своего уровня (05.12): самый сильный данж, до чьего начального уровня герой дорос, и 5 перед ним
// (новичкам — первые 6). Так герой, только пришедший во 2-й мир, ищет и в последних данжах 1-го, а не в непосильных. С 5 уровня.
// Автобой сундуки не открывает. Очки и награды — в server/events.js (treasureFound), рейтинг недели — как у других ивентов
module.exports = function createTreasure({ world, players, monsters, D, Events, io, chat }) {
  const PER_WORLD = 2;                    // сундуков одновременно в каждом мире
  const GAP = [20 * 60e3, 30 * 60e3];      // следующий сундук мира — через 20–30 мин после предыдущего
  const LIFE = 25 * 60e3;                 // не нашли за 25 мин — исчезает
  const HOLD = 3000, NEAR = 80, MIN_LVL = 5;
  const chests = new Map();               // id → { id, zone, x, y, tier, gold, until }
  const nextAt = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let seq = 1;
  const homeTier = (lvl) => (lvl >= 30 ? 3 : lvl >= 15 ? 2 : 1);
  const listFor = (zid) => [...chests.values()].filter((c) => c.zone === zid).map((c) => ({ id: c.id, x: c.x, y: c.y, gold: c.gold, tier: c.tier }));
  const push = (zid) => io.to('z:' + zid).emit('treasures', { zone: zid, list: listFor(zid) });
  // Все обычные данжи по порядку уровней; окно героя — 6 подряд, последний — самый сильный, до чьего начального уровня герой дорос
  const order = () => [...world.byId.values()].filter((z) => z.kind === 'dungeon' && !z.pk && !z.inst && z.dg).sort((a, b) => a.dg.lv[0] - b.dg.lv[0]);
  const WIN = 6;
  function window_(lvl) {
    const all = order();
    let top = 0;
    all.forEach((z, i) => { if (z.dg.lv[0] <= lvl) top = i; });
    const from = Math.max(0, Math.min(top - WIN + 1, all.length - WIN));
    return all.slice(from, from + WIN);
  }
  const canLoot = (lvl, zid) => window_(lvl).some((z) => z.id === zid);
  const range = (lvl) => { const w = window_(lvl); return w.length ? `${w[0].dg.lv[0]}–${w[w.length - 1].dg.lv[1]}` : ''; };
  const dungeons = (tier) => [...world.byId.values()].filter((z) => z.kind === 'dungeon' && !z.pk && !z.inst && z.dg && (z.tier || 1) === tier);

  // Случайная проходимая клетка подальше от входа (не у портала, не в стене)
  function spot(z) {
    const T = 32, sp = z.spawn || { x: z.ox, y: z.oy };
    for (let i = 0; i < 400; i++) {
      const tx = 1 + Math.floor(Math.random() * (z.w - 2)), ty = 1 + Math.floor(Math.random() * (z.h - 2));
      const x = z.ox + tx * T + T / 2, y = z.oy + ty * T + T / 2;
      if (world.isSolidAt(x, y) || world.isSolidAt(x + 20, y) || world.isSolidAt(x - 20, y) || world.isSolidAt(x, y + 20) || world.isSolidAt(x, y - 20)) continue;
      if (Math.hypot(x - sp.x, y - sp.y) < 12 * T) continue;
      return { x, y };
    }
    return null;
  }
  // Сундук ушёл (открыт, истёк, ивент кончился): уцелевшая охрана исчезает — лишние монстры не копятся в данже
  function drop(c) {
    chests.delete(c.id);
    for (const id of c.guards || []) { const m = monsters.get(id); if (m && !m.target) monsters.delete(id); }
    push(c.zone);
  }
  function spawn(tier, now) {
    const list = dungeons(tier);
    if (!list.length) return;
    const z = list[Math.floor(Math.random() * list.length)], at = spot(z);
    if (!at) return;
    const c = { id: 't' + (seq++), zone: z.id, x: Math.round(at.x), y: Math.round(at.y), tier, gold: Math.random() < 0.1, until: now + LIFE };
    chests.set(c.id, c);
    // Охрана — два монстра этого данжа рядом с сундуком
    const pool = z.dg.pool || [], lv = (z.dg.lv || [1, 1])[1] || 1;
    c.guards = [];
    for (let i = 0; i < 2 && pool.length; i++) {
      const a = Math.random() * Math.PI * 2, pos = { x: c.x + Math.cos(a) * 50, y: c.y + Math.sin(a) * 40 };
      try { const m = D.create(z, pool[Math.floor(Math.random() * pool.length)], world.isSolidAt(pos.x, pos.y) ? { x: c.x, y: c.y } : pos, lv, { extra: true }); if (m) c.guards.push(m.id); } catch (e) { console.error('treasure guard', e.message); }
    }
    push(z.id);
    // Оповещение: кто уже в этом данже — «здесь»; остальным героям этого мира (с 5 ур.) — «в одном из данжей», без названия
    const W = ['', 'I', 'II', 'III', 'IV'][tier];
    for (const o of players.values()) {
      if (o.offline || !o.char) continue;
      if (o.zone === z.id) chat(o, c.gold ? '🗝️ В этом данже появился золотой сундук! Найдите его первым' : '🗝️ В этом данже появился сундук! Найдите его первым');
      else if (o.char.level >= MIN_LVL && canLoot(o.char.level, z.id)) chat(o, c.gold ? `🗝️ В одном из данжей мира ${W} появился золотой сундук!` : `🗝️ В одном из данжей мира ${W} появился сундук!`);
    }
  }
  setInterval(() => {
    try {
      const now = Date.now();
      for (const c of [...chests.values()]) if (now > c.until || !Events.active('treasure')) drop(c);
      if (!Events.active('treasure')) return;
      for (const t of [1, 2, 3, 4]) {
        const n = [...chests.values()].filter((c) => c.tier === t).length;
        if (n < PER_WORLD && now >= nextAt[t]) { spawn(t, now); nextAt[t] = now + GAP[0] + Math.random() * (GAP[1] - GAP[0]); }
      }
    } catch (e) { console.error('treasure tick', e); }
  }, 30e3);

  // Открытие: step 'start' — начало (3 с рядом с сундуком), потом без step — сервер проверяет время, место и что сундук ещё здесь
  function act(p, d) {
    const c = chests.get(String(d.id || ''));
    if (!Events.active('treasure')) return { error: 'Охота за сокровищами сейчас не идёт' };
    if (!c || c.zone !== p.zone) return { error: 'Сундука уже нет — его забрал кто-то другой' };
    if (p.dead) return { error: 'Вы погибли' };
    if (p.autofarm || p.afBot) return { error: 'Выключите автобой — сундук открывают только сами' };
    if (p.char.level < MIN_LVL) return { error: `Сундуки — с ${MIN_LVL} уровня` };
    if (!canLoot(p.char.level, c.zone)) return { error: `Этот сундук не для вашего уровня — ищите в данжах ${range(p.char.level)} уровня` };
    if (Math.hypot(p.x - c.x, p.y - c.y) > NEAR) return { error: 'Подойдите к сундуку ближе' };
    const now = Date.now();
    if (d.step === 'start') { p.trOpen = { id: c.id, at: now }; return { ok: true, hold: HOLD }; }
    if (!p.trOpen || p.trOpen.id !== c.id || now - p.trOpen.at < HOLD - 300) return { error: 'Постойте у сундука 3 секунды' };
    p.trOpen = null;
    drop(c);
    const text = Events.treasureFound(p.uid, c.gold, c.tier);
    for (const o of players.values()) if (o.zone === c.zone && o !== p && !o.offline) chat(o, c.gold ? `🗝️ ${p.name} нашёл золотой сундук` : `🗝️ ${p.name} нашёл сундук`);
    return { toast: `🗝️ ${c.gold ? 'Золотой сундук' : 'Сундук'}: ${text}`, gone: c.id };
  }
  return { act, listFor, homeTier, canLoot, range, _spawn: spawn, _chests: chests };
};
