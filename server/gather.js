// Точки сбора (16.12): Лунные травы, Рудная жила, Магические кристаллы (собирают только нужные профессии — см. WHO). Точка общая: кто первым дособирал, тот и забрал,
// потом она пустеет и вырастает заново. В городах — минимум (руда у краёв карты, травы на траве, кристалл у камня телепорта),
// в обычных данжах — по одной точке каждого вида, в опасных — по четыре (за них дерутся).
const { T, SOLID: SOLID_LIST } = require('./world');
const { TILE } = require('./config');
const SOLID = new Set(SOLID_LIST);
const KINDS = ['herb', 'ore', 'crys'];
const HERBS = ['moonLeaf', 'fireBloom', 'bloodRoot'];
const GATHER_MS = 2500, REACH = 75;
// 20.12: собирают только те, кому ресурс нужен по профессии: травы — Добытчик, Мистик (Алхимик) и Повар (грибы);
// руду и кристаллы — Добытчик и Мастер (ковка)
const WHO = { herb: ['gath', 'myst', 'cook'], ore: ['gath', 'craft'], crys: ['gath', 'craft'] };
const WHO_TXT = { herb: 'Травы собирают Добытчик, Мистик и Повар — профессию выбирают в Доме ремёсел', ore: 'Руду добывают Добытчик и Мастер — профессию выбирают в Доме ремёсел', crys: 'Кристаллы добывают Добытчик и Мастер — профессию выбирают в Доме ремёсел' };
const RESPAWN = { town: 36 * 60e3, dungeon: 24 * 60e3, pk: 15 * 60e3 }; // через сколько точка вырастает снова (17.12: втрое дольше — при малом онлайне фарм был слишком лёгким)

module.exports = function createGather(d) {
  const { world, I } = d;
  const nodes = new Map(), byZone = new Map();
  let seq = 1;
  // Детерминированный случай по id зоны — точки стоят на тех же местах после перезапуска
  const rng = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
  const add = (z, kind, tx, ty) => {
    const p = z.abs(tx, ty), n = { id: seq++, zone: z.id, kind, tier: z.tier || 1, x: Math.round(p.x), y: Math.round(p.y), readyAt: 0, tx, ty,
      respawn: z.kind === 'town' ? RESPAWN.town : z.pk ? RESPAWN.pk : RESPAWN.dungeon, pk: !!z.pk };
    nodes.set(n.id, n);
    if (!byZone.has(z.id)) byZone.set(z.id, []);
    byZone.get(z.id).push(n);
  };
  // Клетка подходит: свободна сама и все 8 соседей (точку видно и к ней можно подойти), далеко от объектов и других точек
  const okCell = (z, tx, ty, minObj = 4, minDeco = 2) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= z.w || y >= z.h || SOLID.has(z.tiles[y * z.w + x])) return false;
    }
    const p = z.abs(tx, ty), far = (o, r) => Math.hypot(o.x - p.x, o.y - p.y) > r * TILE;
    if (!(z.objs || []).every((o) => far(o, minObj)) || !(z.deco || []).every((o) => far(o, minDeco))) return false;
    // Не за зданием: картинка дома выше его стен — запас 3 клетки сверху и по клетке с боков и снизу
    if ((z.objs || []).some((o) => o.bw && p.x > o.bx - TILE && p.x < o.bx + o.bw + TILE && p.y > o.by - 3 * TILE && p.y < o.by + o.bh + 1.5 * TILE)) return false;
    if (Math.hypot(z.spawn.x - p.x, z.spawn.y - p.y) < 3 * TILE) return false;
    return (byZone.get(z.id) || []).every((n) => Math.hypot(n.tx - tx, n.ty - ty) >= 6);
  };
  const pickCell = (z, R, cands, minDeco = 2) => {
    for (let k = cands.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [cands[k], cands[j]] = [cands[j], cands[k]]; }
    return cands.find(([x, y]) => okCell(z, x, y, 4, minDeco)) || null;
  };
  function placeTown(z) {
    const R = rng(z.id), W = z.w, H = z.h, t = (x, y) => z.tiles[y * W + x];
    const cells = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) cells.push([x, y]);
    // Руда — у краёв карты (2–4 клетки от края), травы — на траве в стороне от дорог
    const edge = cells.filter(([x, y]) => Math.min(x, y, W - 1 - x, H - 1 - y) <= 4 && y > 8 && !(y >= 34 && x > 10 && x < W - 11)); // не у аллеи порталов и не у южных порталов
    const grass = cells.filter(([x, y]) => (t(x, y) === T.GRASS || (z.theme === 'abyss' && t(x, y) === T.DIRT))
      && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => t(x + dx, y + dy) !== T.PATH && t(x + dx, y + dy) !== T.PLAZA));
    for (let i = 0; i < 2; i++) { const c = pickCell(z, R, edge.slice()); if (c) add(z, 'ore', c[0], c[1]); }
    for (let i = 0; i < 2; i++) { const c = pickCell(z, R, grass.slice()); if (c) add(z, 'herb', c[0], c[1]); }
    // Кристалл — у камня телепорта (магическое место города)
    const tp = (z.objs || []).find((o) => o.id === 'teleport');
    if (tp) {
      const tx0 = Math.floor((tp.x - z.ox) / TILE), ty0 = Math.floor((tp.y - z.oy) / TILE), near = [];
      for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) if (Math.abs(dx) + Math.abs(dy) >= 4) near.push([tx0 + dx, ty0 + dy]);
      near.sort((a, b) => Math.hypot(a[0] - tx0, a[1] - ty0) - Math.hypot(b[0] - tx0, b[1] - ty0));
      const c = near.find(([x, y]) => okCell(z, x, y, 3.5, 3));
      if (c) add(z, 'crys', c[0], c[1]);
    }
  }
  function placeDungeon(z) {
    const R = rng(z.id), per = z.pk ? 4 : 1;
    const rooms = (z.rooms || []).filter((r) => r.role === 'normal');
    for (const kind of KINDS) for (let i = 0; i < per; i++) {
      const order = rooms.slice().sort(() => R() - 0.5);
      for (const r of order) {
        const cells = [];
        for (let y = r.y0 + 1; y < r.y1; y++) for (let x = r.x0 + 1; x < r.x1; x++) cells.push([x, y]);
        const c = pickCell(z, R, cells, kind === 'crys' ? 3 : 2);
        if (c) { add(z, kind, c[0], c[1]); break; }
      }
    }
  }
  for (const z of world.zones) {
    if (!z) continue;
    if (z.kind === 'town') placeTown(z);
    else if (z.kind === 'dungeon' && z.dg && !z.seal) placeDungeon(z);
  }

  // Для кадра состояния: [id, x, y, вид (0 трава, 1 руда, 2 кристалл), готова 1/0]
  const list = (zid, now) => {
    const a = byZone.get(zid);
    return a ? a.map((n) => [n.id, n.x, n.y, KINDS.indexOf(n.kind), n.readyAt <= now ? 1 : 0]) : undefined;
  };
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function start(p, id) {
    const n = nodes.get(+id), now = Date.now();
    if (!n || n.zone !== p.zone) return { error: 'Точки здесь нет' };
    if (p.dead) return { error: 'Недоступно' };
    if (n.readyAt > now) return { error: `Здесь уже собрали — вырастет через ${Math.ceil((n.readyAt - now) / 60e3)} мин` };
    if (Math.hypot(n.x - p.x, n.y - p.y) > REACH) return { error: 'Подойдите ближе' };
    const pf = (d.getProfile(p.uid).prof || {}).id;
    if (!WHO[n.kind].includes(pf)) return { error: WHO_TXT[n.kind] };
    p.gat = { id: n.id, until: now + GATHER_MS, x: p.x, y: p.y };
    return { ok: 1, ms: GATHER_MS };
  }
  function done(p, id) {
    const n = nodes.get(+id), g = p.gat, now = Date.now();
    p.gat = null;
    if (!n || !g || g.id !== n.id || n.zone !== p.zone || p.dead) return { error: 'Сбор прерван' };
    if (now < g.until - 200) return { error: 'Сбор прерван' };
    if (Math.hypot(p.x - g.x, p.y - g.y) > 30) return { error: 'Сбор прерван — герой отошёл' };
    if (n.readyAt > now) return { error: 'Кто-то собрал раньше вас!' };
    n.readyAt = now + n.respawn;
    const t = n.tier, k = n.pk ? 2 : 1, mats = {};
    if (n.kind === 'herb') { const h = HERBS[Math.floor(Math.random() * 3)]; mats[h] = (1 + (Math.random() < 0.3 ? 1 : 0)) * k; if (Math.random() < 0.35) mats.mushroom = k; } // у трав растут и грибы
    else if (n.kind === 'ore') mats[`ore${t}`] = rnd(2, 3) * k;
    else mats[`ess${t}`] = rnd(1, 2) * k;
    const pr = d.getProfile(p.uid);
    try { const r = d.Craft.gather(p, pr, n.kind, mats, t); if (r && r.keep) n.readyAt = now; } catch (e) { console.error('craft gather', e); } // Садовник: точка не пустеет
    d.giveMats(p, pr, mats, { x: n.x, y: n.y });
    d.save();
    return { toast: `Собрано: ${Object.entries(mats).map(([m, c]) => `${I.MATS[m].icon} ${I.MATS[m].name} ×${c}`).join(', ')}` };
  }
  return { list, start, done, nodes, byZone, HERBS };
};
