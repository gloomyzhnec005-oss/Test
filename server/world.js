// Мир: три города (зелёный, подземный, небесный) и охотничьи земли за порталами.
// Все зоны лежат в одном пространстве координат, сдвинутые по X на ZONE_STRIDE, —
// поэтому дальности умений и агро монстров сами собой не «перелетают» между зонами.
const { TILE } = require('./config');
const { DUNGEONS, PK_DUNGEONS, WORLD_BOSSES, MOBS } = require('./mobs');

// Типы тайлов (вид зависит от темы мира, см. Gfx.tileset на клиенте)
// DECO — клетка под нарисованным украшением (статуя, фонтан, сундук): непроходима, закрывает обзор; земля под ним рисуется как трава/пол
const T = { GRASS: 0, WATER: 1, TREE: 2, PATH: 3, FLOWERS: 4, DIRT: 5, ROCK: 6, WALL: 7, PLAZA: 8, DECO: 16 };
const SOLID = new Set([T.WATER, T.TREE, T.ROCK, T.WALL, T.DECO]);
const BLOCKS_SIGHT = new Set([T.TREE, T.ROCK, T.WALL, T.DECO]); // через воду стрелять можно, через стены и деревья — нет
const ZONE_STRIDE = 8192; // px между началами зон

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Украшения миров (картинки — public/assets/world/<тема>/deco/<имя>.png).
// plaza — по углам центральной площади, big — крупные (2×2 клетки), small — мелкие (1×1), dungeon — препятствия в комнатах данжей
const DECO = {
  green: {
    plaza: ['fountain', 'deerStatue', 'dragonStatue2', 'hoodStatue'],
    big: ['chapel', 'vineArch', 'pond', 'dragonNest', 'amberCrystal', 'pillar', 'stall', 'forest_spiritTree', 'forest_crystalGrove', 'forest_crystalFountain'],
    small: ['chest', 'banner', 'signpost', 'cart', 'forest_runeStone', 'forest_crystalCluster', 'forest_banner'],
    // В склепах — только камень и кости: синие кристаллы и светящиеся деревья не подходят по цвету
    dungeon: ['p_statue', 'p_brokenPillar'],
    boss: ['p_statue', 'p_brokenPillar'],
  },
  abyss: {
    plaza: ['firePit', 'gargoyle', 'dragonDark', 'reaperStatue'],
    big: ['bloodSpire', 'soulWell', 'cageArena', 'stall', 'bloodPillar'], // без кровавых порталов и кругов — их путали с настоящими порталами
    small: ['chest', 'banner', 'signpost'],
    dungeon: ['bloodPillar', 'firePit', 'gargoyle', 'reaperStatue', 'banner'],
    boss: ['bloodPillar', 'gargoyle'],
  },
  sky: {
    plaza: ['fountain2', 'angelStatue', 'dragonGold', 'doveFountain'],
    big: ['chapel', 'shrine', 'ruins', 'crystalSpire', 'obelisk', 'stall', 'nest2'],
    small: ['chest', 'banner', 'signpost', 'bench', 'cart'],
    dungeon: ['crystalSpire', 'obelisk', 'angelStatue', 'chest', 'banner', 'nest2'],
    boss: ['shrine', 'ruins'],
  },
  snow: {
    plaza: ['iceFountain', 'warriorStatue', 'dragonIce', 'bonfire'],
    big: ['chapel', 'shrine', 'ruins', 'crystalSpire', 'tuskArch', 'stall', 'obelisk'],
    small: ['chest', 'banner', 'signpost', 'bench', 'cart'],
    dungeon: ['crystalSpire', 'obelisk', 'warriorStatue', 'tuskArch', 'banner', 'chest'],
    boss: ['shrine', 'ruins'],
  },
};

// Обстановка данжей (public/assets/world/props/<имя>.png, ключ с приставкой p_) — общая для миров, подбор по теме
const PROPS = {
  green: ['p_barrel', 'p_crates', 'p_bones', 'p_candles', 'p_brazier', 'p_brokenPillar', 'p_statue', 'p_cage', 'p_sarcophagus'],
  abyss: ['p_bones', 'p_candles', 'p_brazier', 'p_brokenPillar', 'p_cage', 'p_crystal', 'p_demonAltar'],
  sky: ['p_crystal', 'p_statue', 'p_brokenPillar', 'p_candles', 'p_brazier', 'p_barrel', 'p_crates'],
  snow: ['p_bones', 'p_statue', 'p_brokenPillar', 'p_brazier', 'p_barrel', 'p_crates', 'p_crystal'],
};
const BOSS_ALTAR = { green: 'p_sarcophagus', abyss: 'p_demonAltar', sky: 'p_crystal', snow: 'p_sarcophagus' };

// Простой value-noise
function makeNoise(rand, cell, W, H) {
  const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2;
  const grid = Array.from({ length: gw * gh }, () => rand());
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = x / cell, gy = y / cell;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = smooth(gx - x0), fy = smooth(gy - y0);
    const g = (i, j) => grid[(j) * gw + (i)];
    const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx;
    const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

// ---------- Данж-лабиринт ----------
// Сетка комнат, соединённых коридорами (остовное дерево + пара петель). Босс — в самой дальней комнате,
// полубоссы — на пути к нему. Возвращает тайлы и список комнат с глубиной и ролью.
function mazeMap(seed, theme, minis, opt = {}) {
  const rand = mulberry32(seed);
  const CW = 12, CC = opt.cc || 5, CR = opt.cr || 4, W = CC * CW + 2, H = CR * CW + 2; // опасный данж — 8×6 комнат
  const tiles = new Array(W * H).fill(T.ROCK);
  const floor = theme === 'abyss' ? T.DIRT : T.GRASS;
  const cells = [];
  for (let r = 0; r < CR; r++) for (let c = 0; c < CC; c++) {
    const w = 6 + Math.floor(rand() * 4), h = 6 + Math.floor(rand() * 4);
    const x0 = 1 + c * CW + Math.floor((CW - w) / 2) + Math.floor(rand() * 2), y0 = 1 + r * CW + Math.floor((CW - h) / 2) + Math.floor(rand() * 2);
    cells.push({ c, r, x0, y0, x1: x0 + w - 1, y1: y0 + h - 1, cx: Math.floor(x0 + w / 2), cy: Math.floor(y0 + h / 2), links: [] });
  }
  const at = (c, r) => (c >= 0 && r >= 0 && c < CC && r < CR ? cells[r * CC + c] : null);
  // Остовное дерево обходом в глубину
  const start = at(0, Math.floor(rand() * CR));
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dr]) => at(cur.c + dc, cur.r + dr)).filter((n) => n && !seen.has(n));
    if (!nb.length) { stack.pop(); continue; }
    const n = nb[Math.floor(rand() * nb.length)];
    cur.links.push(n); n.links.push(cur); seen.add(n); stack.push(n);
  }
  for (let i = 0; i < (opt.loops || 2); i++) { // петли
    const a = cells[Math.floor(rand() * cells.length)], b = at(a.c + 1, a.r) || at(a.c, a.r + 1);
    if (b && !a.links.includes(b)) { a.links.push(b); b.links.push(a); }
  }
  const set = (x, y, t) => { if (x > 0 && y > 0 && x < W - 1 && y < H - 1) tiles[y * W + x] = t; };
  for (const cl of cells) for (let y = cl.y0; y <= cl.y1; y++) for (let x = cl.x0; x <= cl.x1; x++) set(x, y, rand() < 0.08 ? T.FLOWERS : floor);
  const corridor = (a, b) => {
    const mx = rand() < 0.5;
    const [ax, ay, bx, by] = [a.cx, a.cy, b.cx, b.cy];
    const hx = (y, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let k = -1; k <= 1; k++) if (tiles[(y + k) * W + x] === T.ROCK) set(x, y + k, T.PATH); };
    const vy = (x, y0, y1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let k = -1; k <= 1; k++) if (tiles[y * W + x + k] === T.ROCK) set(x + k, y, T.PATH); };
    if (mx) { hx(ay, ax, bx); vy(bx, ay, by); } else { vy(ax, ay, by); hx(by, ax, bx); }
  };
  const done = new Set();
  for (const a of cells) for (const b of a.links) { const k = [a, b].sort((p, q) => cells.indexOf(p) - cells.indexOf(q)).map((x) => cells.indexOf(x)).join(); if (!done.has(k)) { done.add(k); corridor(a, b); } }
  // Обстановка комнат — только вплотную к стене и не у входов из коридоров, чтобы не мешать проходу и бою.
  // Сундуков среди неё нет: сундук появляется на месте убитого босса или полубосса (награда выпадает из него)
  const D = DECO[theme], deco = [];
  const rock = (x, y) => x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1 || tiles[y * W + x] === T.ROCK;
  const used = [];
  const free = (x, y) => tiles[y * W + x] !== T.DECO && used.every(([ux, uy]) => Math.abs(ux - x) + Math.abs(uy - y) > 2);
  const put = (k, x, y) => { set(x, y, T.DECO); used.push([x, y]); deco.push({ k, tx: x, ty: y, s: 1 }); };
  // Клетки у стен комнаты: сверху, слева, справа (у нижней стены обстановка закрывала бы героя) и верхние углы
  function wallSpots(cl) {
    const out = [], corners = [];
    for (let x = cl.x0 + 1; x < cl.x1; x++) if (rock(x - 1, cl.y0 - 1) && rock(x, cl.y0 - 1) && rock(x + 1, cl.y0 - 1)) out.push([x, cl.y0]);
    for (let y = cl.y0 + 1; y < cl.y1 - 1; y++) {
      if (rock(cl.x0 - 1, y - 1) && rock(cl.x0 - 1, y) && rock(cl.x0 - 1, y + 1)) out.push([cl.x0, y]);
      if (rock(cl.x1 + 1, y - 1) && rock(cl.x1 + 1, y) && rock(cl.x1 + 1, y + 1)) out.push([cl.x1, y]);
    }
    for (const x of [cl.x0, cl.x1]) if (rock(x, cl.y0 - 1) && rock(x + (x === cl.x0 ? -1 : 1), cl.y0) && rock(x + (x === cl.x0 ? -1 : 1), cl.y0 + 1) && rock(x, cl.y0 - 1)) corners.push([x, cl.y0]);
    return { out, corners };
  }
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const kit = D ? [...D.dungeon.filter((k) => !/chest/i.test(k)), ...PROPS[theme]] : [];
  for (const cl of cells) {
    const { out, corners } = wallSpots(cl);
    if (!D) { for (let i = 0; i < 2 && out.length; i++) { const [x, y] = out.splice(Math.floor(rand() * out.length), 1)[0]; set(x, y, T.TREE); } continue; }
    if (corners.length && rand() < (theme === 'sky' ? 0.15 : 0.45)) { const [x, y] = pick(corners); if (free(x, y)) put('p_web', x, y); }
    const n = cl === start ? 1 : 2 + Math.floor(rand() * 2);
    for (let i = 0, tries = 0; i < n && tries < 20; tries++) {
      if (!out.length) break;
      const [x, y] = out[Math.floor(rand() * out.length)];
      if (!free(x, y)) continue;
      put(cl === start ? pick(['p_brazier', 'p_candles']) : pick(kit), x, y); i++;
    }
  }
  // Глубина комнат и путь к боссу
  const depth = new Map([[start, 0]]), prev = new Map();
  const q = [start];
  while (q.length) { const c = q.shift(); for (const n of c.links) if (!depth.has(n)) { depth.set(n, depth.get(c) + 1); prev.set(n, c); q.push(n); } }
  const boss = [...depth.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const path = [];
  for (let c = boss; c; c = prev.get(c)) path.unshift(c);
  // Комната босса: два крупных украшения по углам и алтарь мира у верхней стены
  if (D) {
    [[boss.x0 + 1, boss.y0 + 1], [boss.x1 - 1, boss.y0 + 1]].forEach(([x, y], i) => {
      if (tiles[y * W + x] === T.DECO) return;
      set(x, y, T.DECO);
      if (D.boss.length) deco.push({ k: D.boss[i % D.boss.length], tx: x, ty: y, s: 1 });
    });
    const ax = boss.cx, ay = boss.y0;
    if (rock(ax, ay - 1) && tiles[ay * W + ax] !== T.DECO) put(BOSS_ALTAR[theme], ax, ay);
  }
  const rooms = cells.map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, cx: c.cx, cy: c.cy, depth: depth.get(c), role: c === start ? 'start' : c === boss ? 'boss' : 'normal',
    links: c.links.map((n) => cells.indexOf(n)) })); // соседние комнаты (через коридор) — для погони монстров
  const maxD = depth.get(boss);
  if (opt.spread) {
    // Опасный данж: комнаты полубоссов и боссов разбросаны по всему лабиринту (не на одном пути), подальше друг от друга
    const cand = rooms.map((r, i) => i).filter((i) => rooms[i].role === 'normal' && rooms[i].depth >= 2);
    const picked = [];
    while (picked.length < minis && cand.length) {
      let best = -1, bs = -1;
      for (const i of cand) { const d = Math.min(99, ...picked.map((j) => Math.abs(cells[i].c - cells[j].c) + Math.abs(cells[i].r - cells[j].r)), ...[cells.indexOf(boss)].map((j) => Math.abs(cells[i].c - cells[j].c) + Math.abs(cells[i].r - cells[j].r))) + rand() * 1.5; if (d > bs) { bs = d; best = i; } }
      picked.push(best); cand.splice(cand.indexOf(best), 1);
    }
    for (const i of picked) rooms[i].role = 'mini';
  } else {
    const miniAt = minis === 1 ? [0.6] : [0.45, 0.75];
    miniAt.forEach((k) => { const c = path[Math.max(1, Math.min(path.length - 2, Math.round(k * (path.length - 1))))]; rooms[cells.indexOf(c)].role = 'mini'; });
  }
  return { tiles, w: W, h: H, rooms, maxD, deco, spawn: { tx: start.cx, ty: start.cy } };
}

// ---------- Город ----------
// Места города: id → подпись и иконка (содержимое окон — public/js/town.js)
const PLACES = {
  warehouse: { name: 'Склад', icon: '📦' },
  teleport: { name: 'Телепорт', icon: '🌀' },
  equip: { name: 'Снаряжение и припасы', icon: '⚔️' }, // 13.12: зелья и эликсиры — здесь, вкладка «Припасы»
  alchemy: { name: 'Дом ремёсел', icon: '🛠️' }, // 13.12: профессии (server/craft.js) на месте лавки алхимика
  smith: { name: 'Кузница', icon: '🔨' },
  gacha: { name: 'Алтарь призыва', icon: '🎰' },
  runes: { name: 'Таверна', icon: '🍺' }, // 13.12: на месте рунной мастерской (руны — в кузнице)
  trainer: { name: 'Зал мастеров', icon: '📖' },
  auction: { name: 'Торговый дом', icon: '🏛️' }, // торговля между игроками за GRAM (server/trade.js)
  market: { name: 'Рынок', icon: '🏪' },
  events: { name: 'Доска событий', icon: '📜' },
  arena: { name: 'PvP-арена', icon: '🏟️' },
  survival: { name: 'Данж выживания', icon: '💀' },
};
// Здания: левый верхний тайл, размер 4×3, дверь снизу посередине
const BUILDINGS = [
  ['warehouse', 3, 9], ['equip', 3, 15], ['alchemy', 3, 21], ['smith', 3, 27],
  ['auction', 41, 9], ['market', 41, 15], ['runes', 41, 21], ['trainer', 41, 27],
  ['gacha', 15, 31], ['events', 29, 31], ['arena', 13, 10], ['survival', 31, 10],
];
const TOWN_W = 48, TOWN_H = 40;

function townMap(seed, theme) {
  const W = TOWN_W, H = TOWN_H;
  const rand = mulberry32(seed);
  const deco = makeNoise(rand, 4, W, H), fine = makeNoise(rand, 2, W, H);
  const tiles = new Array(W * H).fill(T.GRASS);
  const reserved = new Uint8Array(W * H);
  const set = (x, y, t, keep) => { if (x >= 0 && y >= 0 && x < W && y < H) { tiles[y * W + x] = t; if (keep) reserved[y * W + x] = 1; } };
  const cx = 24, cy = 20;

  // Площадь с телепортом в центре
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot(x + 0.5 - cx, (y - cy) * 1.1); // центр — ось между клетками 23 и 24, как у зданий и аллеи
    if (d < 7) set(x, y, T.PLAZA, true);
  }
  // Дороги: кольцо и крест от площади
  for (let x = 2; x < W - 2; x++) { set(x, 7, T.PATH, true); set(x, 8, T.PATH, true); set(x, cy, T.PATH, true); set(x, 35, T.PATH, true); }
  for (let y = 7; y <= 36; y++) { set(9, y, T.PATH, true); set(10, y, T.PATH, true); set(37, y, T.PATH, true); set(38, y, T.PATH, true); set(cx, y, T.PATH, true); set(cx - 1, y, T.PATH, true); }
  // Площадка порталов мирового босса и опасного данжа на юге
  for (let x = 12; x <= W - 13; x++) for (let y = 36; y <= 38; y++) set(x, y, T.PATH, true); // симметрично (10.12)
  // Аллея порталов на севере
  for (let x = 4; x < W - 4; x++) for (let y = 2; y <= 6; y++) set(x, y, T.PATH, true);

  // Здания (стены — сплошные тайлы, картинку рисует клиент) и дорожки к дверям
  for (const [, bx, by] of BUILDINGS) {
    for (let y = by - 1; y <= by + 4; y++) for (let x = bx - 1; x <= bx + 4; x++) set(x, y, T.PATH, true);
    for (let y = by; y < by + 3; y++) for (let x = bx; x < bx + 4; x++) set(x, y, T.WALL, true);
  }

  // Природа и украшения — в townDeco: зеркально относительно центральной аллеи, ровными рядами (10.12)
  // Граница
  for (let x = 0; x < W; x++) { set(x, 0, T.ROCK); set(x, H - 1, T.ROCK); }
  for (let y = 0; y < H; y++) { set(0, y, T.ROCK); set(W - 1, y, T.ROCK); }
  return { tiles, deco: townDeco(tiles, reserved, W, H, cx, cy, rand, theme), spawn: { tx: cx, ty: cy + 3 } };
}

// Природа и украшения города (10.12 — «симметрично и аккуратно»). Всё строится на левой половине и зеркально
// копируется на правую (клетка x ↔ W−1−x; ось — центральная аллея, по ней же стоят здания и порталы):
// · вдоль всех дорог и площади — клумбы; · по углам перекрёстков — фонари;
// · внутри зелёных кварталов — деревья ровной сеткой через клетку; · в середине квартала — одно крупное украшение, мелкие — на краях;
// · по краю карты — ряд деревьев. Дороги, здания, двери и площадь не трогаются; вокруг украшений остаётся проход.
// Своя раскладка у каждого города: где большой пруд/разлом (на оси, его переходит аллея-мост), где пара малых,
// как растут деревья и как часто фонари
const TOWN_LAYOUT = {
  green: { big: [23.5, 27.5, 7.5, 1.9], small: [13.5, 17, 2.3, 1.6], trees: 'grid', lamp: 3 }, // озеро к югу от площади, пруды у площади
  abyss: { big: [23.5, 11, 5.8, 2.6], small: [4.5, 32.5, 3.2, 1.8], trees: 'sparse', lamp: 4 }, // разлом к северу, малые — в нижних углах
  sky: { big: [23.5, 11.5, 5.8, 2.2], small: [13.5, 25, 2.2, 2.2], trees: 'ring', lamp: 3 }, // пруд к северу от площади, круглые — в южных кварталах
  snow: { big: [23.5, 27.5, 6.5, 1.9], small: [13.5, 17, 2.3, 1.6], trees: 'grid', lamp: 3 }, // замёрзшее озеро к югу от площади
};
function townDeco(tiles, reserved, W, H, cx, cy, rand, theme) {
  const D = DECO[theme], LY = TOWN_LAYOUT[theme] || TOWN_LAYOUT.green;
  if (!D) return [];
  const out = [], half = W / 2, mir = (x) => W - 1 - x, idx = (x, y) => y * W + x;
  const inMap = (x, y) => x > 0 && y > 0 && x < W - 1 && y < H - 1;
  const res = (x, y) => inMap(x, y) && reserved[idx(x, y)];
  const road = (x, y) => res(x, y) && [T.PATH, T.PLAZA].includes(tiles[idx(x, y)]);
  const put2 = (x, y, t) => { tiles[idx(x, y)] = t; tiles[idx(mir(x), y)] = t; };
  const used = new Uint8Array(W * H); // клетки под украшениями и проходом вокруг них
  const deco2 = (k, x, y, s, r) => { // украшение и его зеркальная пара; r — роль (для новогоднего декора: lamp / plaza / big / small)
    for (const xx of [x, mir(x) - (s - 1)]) {
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) tiles[idx(xx + dx, y + dy)] = T.DECO;
      for (let dy = -1; dy <= s; dy++) for (let dx = -1; dx <= s; dx++) if (inMap(xx + dx, y + dy)) used[idx(xx + dx, y + dy)] = 1;
      out.push({ k, tx: xx, ty: y, s, r });
    }
  };
  const L = [], free = (x, y) => inMap(x, y) && !reserved[idx(x, y)] && tiles[idx(x, y)] === T.GRASS;
  // 0) Вода: один большой пруд/разлом на оси и пара малых, зеркально
  // берег: вода не касается дорог, площади и края карты — только центральной аллеи, она идёт по воде мостом
  const shore = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if (a < 2 || b < 2 || a > W - 3 || b > H - 3) return false; if (reserved[idx(a, b)] && !((a === cx - 1 || a === cx) && tiles[idx(a, b)] === T.PATH)) return false; } return true; };
  for (const [ex, ey, rx, ry] of [LY.big, LY.small]) for (let y = 1; y < H - 1; y++) for (let x = 1; x < half; x++) {
    if (!shore(x, y)) continue;
    if (free(x, y) && ((x + 0.5 - ex) / rx) ** 2 + ((y + 0.5 - ey) / ry) ** 2 <= 1 || (ex > half - 1 && free(x, y) && ((mir(x) + 0.5 - ex) / rx) ** 2 + ((y + 0.5 - ey) / ry) ** 2 <= 1)) put2(x, y, T.WATER);
  }
  const water = (x, y) => inMap(x, y) && tiles[idx(x, y)] === T.WATER;
  // 1) Клумбы вдоль дорог и площади (4 соседа — дорога), фонари — на клумбах в углах перекрёстков (дорога с двух сторон)
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < half; x++) {
    if (!free(x, y)) continue;
    const n4 = [road(x - 1, y), road(x + 1, y), road(x, y - 1), road(x, y + 1)];
    if (!n4.some(Boolean) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => water(x + dx, y + dy))) continue; // клумбы и по берегам
    put2(x, y, T.FLOWERS);
    if (!n4.some(Boolean)) continue;
    if ((n4[0] || n4[1]) && (n4[2] || n4[3]) && x !== 1 && y !== 1 && y !== H - 2) L.push([x, y]);
  }
  // фонари не ближе 3 клеток друг к другу
  const lamps = [];
  for (const [x, y] of L) if (lamps.every(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) >= LY.lamp)) { lamps.push([x, y]); deco2('o_lantern', x, y, 1, 'lamp'); }
  // 2) Площадь: две пары статуй по углам, зеркально
  for (const [k, ty] of [[D.plaza[0], cy - 4], [D.plaza[1], cy + 4]]) { const tx = cx - 4; if (k && tiles[idx(tx, ty)] === T.PLAZA) deco2(k, tx, ty, 1, 'plaza'); }
  // 3) Зелёные кварталы на левой половине: связные куски свободной земли (без клумб)
  const inner = (x, y) => free(x, y) && x < half && tiles[idx(x, y)] === T.GRASS;
  const seen = new Uint8Array(W * H), blocks = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < half; x++) {
    if (seen[idx(x, y)] || !inner(x, y)) continue;
    const cells = [], q = [[x, y]]; seen[idx(x, y)] = 1;
    while (q.length) { const [a, b] = q.pop(); cells.push([a, b]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = a + dx, ny = b + dy; if (!seen[idx(nx, ny)] && inner(nx, ny)) { seen[idx(nx, ny)] = 1; q.push([nx, ny]); } } }
    blocks.push(cells);
  }
  blocks.sort((a, b) => b.length - a.length);
  // крупное украшение — в середине каждого квартала от 12 клеток (2×2 и проход вокруг внутри квартала)
  let bi = 0, si = 0;
  for (const cells of blocks) {
    if (cells.length < 12) continue;
    const set = new Set(cells.map(([a, b]) => idx(a, b)));
    const mx = cells.reduce((a, c) => a + c[0], 0) / cells.length, my = cells.reduce((a, c) => a + c[1], 0) / cells.length;
    const fits = (x, y) => { for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) { const i = idx(x + dx, y + dy), inside = dx >= 0 && dy >= 0 && dx < 2 && dy < 2; if (inside ? !set.has(i) || used[i] : !(set.has(i) || [T.FLOWERS, T.PATH, T.PLAZA, T.GRASS].includes(tiles[i])) || tiles[i] === T.DECO) return false; } return mir(x) - 1 > x + 2; };
    const spot = cells.filter(([a, b]) => fits(a, b)).sort((p, q) => Math.hypot(p[0] + 0.5 - mx, p[1] + 0.5 - my) - Math.hypot(q[0] + 0.5 - mx, q[1] + 0.5 - my))[0];
    if (spot && D.big.length) deco2(D.big[bi++ % D.big.length], spot[0], spot[1], 2, 'big');
    // мелкое — у края квартала, напротив дороги (первая клетка квартала у клумбы по строке середины)
    if (cells.length >= 20 && D.small.length) {
      const edge = cells.filter(([a, b]) => !used[idx(a, b)] && Math.round(my) === b && [[1, 0], [-1, 0]].some(([dx]) => tiles[idx(a + dx, b)] === T.FLOWERS)).sort((p, q) => p[0] - q[0])[0];
      if (edge && mir(edge[0]) !== edge[0]) deco2(D.small[si++ % D.small.length], edge[0], edge[1], 1, 'small');
    }
  }
  // 4) Деревья: ряд по краю карты и сетка через клетку внутри кварталов, не вплотную к дорогам и украшениям
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < half; x++) {
    if (!inner(x, y) || used[idx(x, y)]) continue;
    const edge = x === 1 || y === 1 || y === H - 2;
    const nearDeco = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => tiles[idx(x + dx, y + dy)] === T.DECO);
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tiles[idx(x + dx, y + dy)] === T.FLOWERS);
    const lattice = LY.trees === 'grid' ? x % 2 === 0 && y % 2 === 0 : LY.trees === 'sparse' ? x % 3 === 1 && y % 3 === 1 : ring && (x + y) % 2 === 0;
    if (edge || (lattice && !nearDeco)) put2(x, y, T.TREE);
  }
  return out;
}

// ---------- Описание миров ----------
const WORLDS = [
  { id: 'town1', name: 'Эльдмир', sub: 'Солнечная долина', theme: 'green', tier: 1, level: '1–15',
},
  { id: 'town2', minLevel: 15, name: 'Морграт', sub: 'Город над Бездной', theme: 'abyss', tier: 2, level: '15–30',
},
  { id: 'town3', minLevel: 30, name: 'Аэлион', sub: 'Небесная цитадель', theme: 'sky', tier: 3, level: '30–45',
},
  { id: 'town4', minLevel: 45, name: 'Нордхальм', sub: 'Край вечной зимы', theme: 'snow', tier: 4, level: '45–60',
},
];
function buildWorld() {
  const zones = [];
  const byId = new Map();
  let FIXED = 0; // постоянные зоны (города, арены, общие данжи); дальше — временные копии (выживание)
  const add = (z) => {
    let idx = zones.length;
    for (let i = FIXED; i < zones.length; i++) if (!zones[i]) { idx = i; break; } // занимаем место удалённой копии
    z.idx = idx;
    z.ox = z.idx * ZONE_STRIDE; z.oy = 0;
    const abs = (tx, ty) => ({ x: z.ox + (tx + 0.5) * TILE, y: z.oy + (ty + 0.5) * TILE });
    z.abs = abs;
    z.spawn = abs(z.spawnTile.tx, z.spawnTile.ty);
    // Украшения: точка — низ картинки посередине занятых клеток
    z.deco = (z.decoTiles || []).map((d) => ({ k: d.k, x: z.ox + (d.tx + d.s / 2) * TILE, y: z.oy + (d.ty + d.s) * TILE - 3, ...(d.r ? { r: d.r } : {}) }));
    delete z.decoTiles;
    zones[idx] = z; byId.set(z.id, z);
    return z;
  };

  WORLDS.forEach((w, wi) => {
    const m = townMap(101 + wi * 17, w.theme);
    const town = add({ id: w.id, kind: 'town', name: w.name, sub: w.sub, theme: w.theme, tier: w.tier, level: w.level,
      w: TOWN_W, h: TOWN_H, tiles: m.tiles, spawnTile: m.spawn, town: w.id, objs: [], decoTiles: m.deco });
    const objs = town.objs;
    for (const [place, bx, by] of BUILDINGS) {
      const door = town.abs(bx + 1.5, by + 3.3);
      objs.push({ id: place, kind: 'place', place, ...PLACES[place], x: door.x, y: door.y,
        bx: town.ox + bx * TILE, by: town.oy + by * TILE, bw: 4 * TILE, bh: 3 * TILE });
    }
    const tp = town.abs(24, 20);
    objs.push({ id: 'teleport', kind: 'place', place: 'teleport', ...PLACES.teleport, x: tp.x, y: tp.y });
    DUNGEONS[w.id].forEach((dg, i) => {
      const pos = town.abs(7 + i * 6.8, 3.5);
      objs.push({ id: 'portal' + (i + 1), kind: 'portal', dungeon: i, num: i + 1, name: dg.name, lv: dg.lv, icon: '🌀', x: pos.x, y: pos.y,
        mobs: [...new Set([...dg.pool, ...(dg.minis || []), dg.boss])] }); // клиент заранее грузит их картинки, пока герой идёт к порталу
    });
    // Опасный данж (PvP-зона) — на южной площадке, слева от мирового босса
    const pkd = PK_DUNGEONS[w.id], pkp = town.abs(15, 37.2);
    if (pkd) objs.push({ id: 'pkportal', kind: 'portal', pk: true, to: `pk_${w.id}`, name: pkd.name, lv: pkd.lv, icon: '☠️', x: pkp.x, y: pkp.y,
      mobs: [...new Set([...pkd.pool, ...pkd.minis, ...pkd.bosses])] });
    // Чертог трёх печатей (14.12): групповой данж по билетам — справа от мирового босса, зеркально опасному данжу
    const slp = town.abs(33, 37.2);
    objs.push({ id: 'sealportal', kind: 'portal', seal: true, name: 'Чертог трёх печатей', icon: '🔮', x: slp.x, y: slp.y });
    const wb = town.abs(24, 37.2);
    objs.push({ id: 'worldboss', kind: 'portal', to: `wb_${w.id}`, name: 'Мировой босс', lv: [WORLD_BOSSES[w.id].lv, WORLD_BOSSES[w.id].lv], icon: '👹', x: wb.x, y: wb.y, world: true, mobs: WORLD_BOSSES[w.id].list });
    // Поручители (задания у NPC) — у площади, рядом с местом появления героя
    // Капитан — у аллеи порталов на севере, Травница — у лавки эликсиров на западе, Следопыт — у Данжа выживания на востоке
    for (const [k, skin, name, tx, ty] of [['cap', 'valerian', 'Капитан стражи', 17.2, 6.2], ['herb', 'nimue', 'Травница', 7.6, 22.6], ['track', 'faelin', 'Следопыт', 34.6, 14.2]]) {
      const pos = town.abs(tx, ty);
      objs.push({ id: `${w.id}_${k}`, kind: 'npc', npc: `${w.id}_${k}`, skin, name, x: pos.x, y: pos.y });
    }
    // Санта (Новый год, server/newyear.js) — у Доски событий; клиент показывает его, только пока идёт праздник
    // Рядом — Снегурочка и эльф с подарком (тоже открывают окно Санты). Картинки — assets/npc/ny_*.png (промт НГ-3)
    for (const [npc, art, name, tx, ty] of [['santa', 'ny_santa', 'Санта', 28.3, 34.3], ['ny_maiden', 'ny_maiden', 'Снегурочка', 29.7, 34.5], ['ny_elf', 'ny_elf', 'Эльф', 27, 34.6]]) {
      const pos = town.abs(tx, ty);
      objs.push({ id: `${w.id}_${npc}`, kind: 'npc', npc, art, ny: true, skin: 'gideon', name, x: pos.x, y: pos.y });
    }
    // Стража: ходит по дорогам (жители не ходят — только стражники). Позицию в каждый момент считает клиент по времени сервера — у всех одинаково, без трафика
    const A = (tx, ty) => { const q = town.abs(tx, ty); return [Math.round(q.x), Math.round(q.y)]; };
    const ring = [A(9.5, 7.5), A(38.5, 7.5), A(38.5, 35), A(9.5, 35)];
    town.npcs = [
      { id: 'g1', role: 'guard', skin: 'brendan', name: 'Стражник', route: ring, loop: true, speed: 52, phase: 0 },
      { id: 'g2', role: 'guard', skin: 'brendan', name: 'Стражник', route: [...ring].reverse(), loop: true, speed: 52, phase: 0.5 },
      { id: 'g3', role: 'guard', skin: 'brendan', name: 'Стражник', route: [A(6, 5.6), A(42, 5.6)], speed: 40, phase: 0.2 }, // по дороге под порталами данжей (не по ним)
      { id: 'g4', role: 'guard', skin: 'brendan', name: 'Стражник', route: [A(9.5, 20), A(16, 20)], speed: 34, phase: 0.6 },
      { id: 'g5', role: 'guard', skin: 'brendan', name: 'Стражник', route: [A(32, 20), A(38.5, 20)], speed: 34, phase: 0.1 },
      // Новый год: эльфы с подарками бегают по городу (клиент показывает их, только пока идёт праздник)
      { id: 'e1', role: 'elf', ny: true, art: 'ny_elf', skin: 'gideon', name: 'Эльф', route: ring, loop: true, speed: 44, phase: 0.25 },
      { id: 'e2', role: 'elf', ny: true, art: 'ny_elf', skin: 'gideon', name: 'Эльф', route: [A(9.5, 20), A(38.5, 20)], speed: 38, phase: 0.4 },
    ];
  });
  // Арены мировых боссов: общие для всех игроков мира
  const arenaTiles = (W, H, rand) => {
    const tiles = new Array(W * H).fill(T.PLAZA);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - (W - 1) / 2, y - (H - 1) / 2);
      if (d > W / 2 - 1) tiles[y * W + x] = T.ROCK;
      else if (d > W / 2 - 3.5) tiles[y * W + x] = T.DIRT;
      else if (d > 5 && rand && rand() < 0.03) tiles[y * W + x] = T.ROCK;
    }
    return tiles;
  };
  WORLDS.forEach((w) => {
    const z = add({ id: `wb_${w.id}`, kind: 'worldboss', name: 'Логово мирового босса', sub: `${w.name} · общая битва`, theme: w.theme, tier: w.tier,
      w: 40, h: 40, tiles: arenaTiles(40, 40), spawnTile: { tx: 20, ty: 33 }, town: w.id, objs: [] });
    // Выхода нет: из логова — только после победы над боссом (всех вернёт в город) или после гибели
  });

  // Данж-лабиринт: один общий зал на всех игроков (id dg_<город>_<номер>), карта постоянная
  const addDungeon = (townId, i) => {
    const town = byId.get(townId), dg = DUNGEONS[townId][i];
    const m = mazeMap(9000 + WORLDS.findIndex((w) => w.id === townId) * 500 + i * 101, town.theme, dg.minis.length);
    const z = add({ id: `dg_${townId}_${i}`, kind: 'dungeon', name: dg.name, sub: `${town.name} · портал ${i + 1} · ур. ${dg.lv[0]}–${dg.lv[1]}`, theme: town.theme, tier: town.tier,
      w: m.w, h: m.h, tiles: m.tiles, spawnTile: m.spawn, town: townId, objs: [], rooms: m.rooms, maxD: m.maxD, dg, dgIndex: i, decoTiles: m.deco });
    const bt = wallSpot(m);
    const back = z.abs(bt.tx, bt.ty);
    z.objs.push({ id: 'back', kind: 'portal', to: townId, name: `В город ${town.name}`, icon: '🏰', x: back.x, y: back.y });
    z.gates = bossGates(z);
    return z;
  };
  // Портал выхода — у стены стартовой комнаты, подальше от проходов и от точки появления (не мешает пройти)
  function wallSpot(m, room = null) {
    const r = room || m.rooms.find((x) => x.role === 'start'), W = m.w;
    const ref = room ? { tx: room.cx, ty: room.cy } : m.spawn; // не на месте появления / не в самом центре комнаты
    const solid = (x, y) => x < 0 || y < 0 || x >= W || y >= m.h || SOLID.has(m.tiles[y * W + x]);
    if (!r) return { tx: m.spawn.tx, ty: m.spawn.ty - 2 };
    // Проходы: свободные клетки сразу за краем комнаты
    const doors = [];
    for (let x = r.x0; x <= r.x1; x++) { if (!solid(x, r.y0 - 1)) doors.push([x, r.y0 - 1]); if (!solid(x, r.y1 + 1)) doors.push([x, r.y1 + 1]); }
    for (let y = r.y0; y <= r.y1; y++) { if (!solid(r.x0 - 1, y)) doors.push([r.x0 - 1, y]); if (!solid(r.x1 + 1, y)) doors.push([r.x1 + 1, y]); }
    const t = (xx, yy) => m.tiles[yy * W + xx];
    const wall = (xx, yy) => [T.ROCK, T.WALL].includes(t(xx, yy));
    let best = null, bs = -1e9;
    // Сначала строго (верхняя стена, далеко от проходов), затем мягче — любая стена
    for (const [needTop, minDoor] of [[true, 3], [false, 3], [false, 2]]) {
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
        if (solid(x, y)) continue;
        const top = wall(x, y - 1), side = wall(x - 1, y) || wall(x + 1, y) || wall(x, y + 1);
        if (needTop ? !top : !(top || side)) continue;
        if (t(x - 1, y) === T.DECO || t(x + 1, y) === T.DECO || t(x, y - 1) === T.DECO) continue; // не вплотную к украшениям
        const door = Math.min(99, ...doors.map(([dx, dy]) => Math.abs(dx - x) + Math.abs(dy - y)));
        const sp = Math.hypot(x - ref.tx, y - ref.ty);
        if (door < minDoor || sp < 2.5) continue;
        const score = door * 2 + Math.min(sp, 6) + (top ? 3 : 0) - Math.abs(x - r.cx) * 0.3;
        if (score > bs) { bs = score; best = { tx: x, ty: y }; }
      }
      if (best) break;
    }
    return best || { tx: ref.tx, ty: ref.ty - 2 };
  }
  // Ворота комнаты босса: на каждом входе из коридора — ряд клеток сразу за стеной комнаты.
  // Закрытые ворота — непроходимые клетки (DECO); открываются, когда босс в комнате (server/dungeon.js)
  function bossGates(z) {
    const r = z.rooms.find((x) => x.role === 'boss'), W = z.w, out = [];
    if (!r) return out;
    const open = (x, y) => x >= 0 && y >= 0 && x < W && y < z.h && !SOLID.has(z.tiles[y * W + x]);
    const runs = (cells, side) => {
      let cur = [];
      const flush = () => { if (cur.length) out.push({ side, cells: cur }); cur = []; };
      for (const [x, y] of cells) { if (open(x, y)) cur.push([x, y]); else flush(); }
      flush();
    };
    const xs = [], xs2 = [], ys = [], ys2 = [];
    for (let x = r.x0; x <= r.x1; x++) { xs.push([x, r.y0 - 1]); xs2.push([x, r.y1 + 1]); }
    for (let y = r.y0; y <= r.y1; y++) { ys.push([r.x0 - 1, y]); ys2.push([r.x1 + 1, y]); }
    runs(xs, 'top'); runs(xs2, 'bottom'); runs(ys, 'left'); runs(ys2, 'right');
    return out.map((g, i) => {
      const n = g.cells.length, mid = g.cells[Math.floor(n / 2)], horiz = g.side === 'top' || g.side === 'bottom';
      const cx = z.ox + (horiz ? (g.cells[0][0] + n / 2) : mid[0] + 0.5) * TILE;
      const by = z.oy + (horiz ? mid[1] + 1 : g.cells[n - 1][1] + 1) * TILE;
      const idx = g.cells.map(([x, y]) => y * W + x);
      for (const k of idx) z.tiles[k] = T.DECO; // по умолчанию запечатаны
      return { i, idx, floor: T.PATH, x: cx, y: by, w: (horiz ? n + 2 : 3) * TILE, n, side: g.side, state: 'seal' };
    });
  }

  WORLDS.forEach((w) => DUNGEONS[w.id].forEach((dg, i) => addDungeon(w.id, i)));
  // Опасный данж: большой лабиринт 8×6 комнат со всеми монстрами мира, полубоссами и боссами; PvP с выпадением вещей
  WORLDS.forEach((w, wi) => {
    const dg = PK_DUNGEONS[w.id];
    if (!dg) return;
    const town = byId.get(w.id);
    const m = mazeMap(7700 + wi * 313, town.theme, dg.minis.length + dg.bosses.length - 1, { cc: 8, cr: 6, loops: 9, spread: true });
    const z = add({ id: `pk_${w.id}`, kind: 'dungeon', pk: true, name: dg.name, sub: `${town.name} · опасный данж · ур. ${dg.lv[0]}–${dg.lv[1]} · PvP`, theme: town.theme, tier: town.tier,
      w: m.w, h: m.h, tiles: m.tiles, spawnTile: m.spawn, town: w.id, objs: [], rooms: m.rooms, maxD: m.maxD, dg, dgIndex: 'pk', decoTiles: m.deco });
    const bt = wallSpot(m), back = z.abs(bt.tx, bt.ty);
    z.objs.push({ id: 'back', kind: 'portal', to: w.id, name: `В город ${town.name}`, icon: '🏰', x: back.x, y: back.y });
    // Ещё 3 выхода в город — в обычных комнатах в разных концах лабиринта (подальше от входа и друг от друга).
    // Телепорта в город из опасного данжа нет: уйти можно только через порталы (и мирным — розовым и красным выход закрыт)
    const start = m.rooms.find((r) => r.role === 'start'), used = [start];
    for (let k = 0; k < 3; k++) {
      const cand = m.rooms.filter((r) => r.role === 'normal' && !used.includes(r));
      if (!cand.length) break;
      const dist = (r) => Math.min(...used.map((u) => Math.abs(u.cx - r.cx) + Math.abs(u.cy - r.cy)));
      const r = cand.reduce((a, b) => (dist(b) > dist(a) ? b : a));
      used.push(r);
      const s = wallSpot(m, r), at = z.abs(s.tx, s.ty);
      z.objs.push({ id: `back${k + 2}`, kind: 'portal', to: w.id, name: `В город ${town.name}`, icon: '🏰', x: at.x, y: at.y });
    }
    z.gates = []; // боссы опасного данжа — без ворот и расписания: возрождаются сами
  });
  // Замки (осада кланов, server/castle.js): двор 36×44 — внизу лагерь нападающих, посередине стена с воротами (проход 6 клеток),
  // наверху двор защитников и кристалл замка. Колонны — укрытия. Вход только во время осады, из окна «Осада замков»
  WORLDS.forEach((w) => {
    const W = 36, H = 44, tiles = new Array(W * H).fill(T.PLAZA);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (y > 30) tiles[y * W + x] = T.DIRT; // лагерь нападающих
    }
    // Непроходимое — по нарисованному двору (ЗМ-3, assets/world/castle/<мир>.webp, 36×44 клетки): внешние стены и башни,
    // стена с воротами (проход x 16–19), колонны, жаровни у кристалла, телеги, частоколы, палатки и катапульты лагеря
    const rocks = w.theme === 'snow' // у северного двора колонны и частоколы посередине стоят иначе
      ? [[0,0,35,4],[0,0,1,43],[34,0,35,43],[0,41,35,43],[1,0,5,6],[31,0,34,6],[0,14,15,18],[20,14,35,18],[1,13,4,20],[31,13,34,20],[8,9,9,10],[26,9,27,10],[10,22,11,23],[24,22,25,23],[17,26,18,27],[6,32,7,33],[3,26,8,27],[27,26,33,28],[27,32,28,33],[14,6,14,6],[21,6,21,6],[14,10,14,10],[21,10,21,10],[2,8,6,9],[28,8,32,9],[1,10,4,12],[31,10,34,12],[3,19,6,21],[2,22,5,24],[31,21,34,23],[32,23,34,25],[1,29,6,40],[7,35,10,40],[25,35,28,40],[29,29,34,40]]
      : [[0,0,35,4],[0,0,1,43],[34,0,35,43],[0,41,35,43],[1,0,5,6],[31,0,34,6],[0,14,15,18],[20,14,35,18],[1,13,4,20],[31,13,34,20],[8,9,9,10],[26,9,27,10],[8,25,9,26],[26,25,27,26],[17,28,18,29],[7,32,8,33],[27,32,28,33],[14,6,14,6],[21,6,21,6],[14,10,14,10],[21,10,21,10],[2,8,6,9],[28,8,32,9],[1,10,4,12],[31,10,34,12],[3,19,6,21],[2,22,5,24],[31,21,34,23],[32,23,34,25],[1,29,6,40],[7,35,10,40],[25,35,28,40],[29,29,34,40]];
    for (const [x0, y0, x1, y1] of rocks) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles[y * W + x] = T.ROCK;
    const z = add({ id: `castle_${w.id}`, kind: 'pvp', castle: w.id, name: `Замок ${w.name}`, sub: `${w.name} · осада кланов`, theme: w.theme, tier: w.tier,
      w: W, h: H, tiles, spawnTile: { tx: 18, ty: 39 }, town: w.id, objs: [] });
    z.atkSpawn = z.abs(18, 39); z.defSpawn = z.abs(18, 10); z.crystalAt = z.abs(18.2, 7.4); // в центре круглой площадки
  });
  // PvP-арены: общая площадка мира, бой героев друг с другом в реальном времени
  WORLDS.forEach((w) => {
    const z = add({ id: `pvp_${w.id}`, kind: 'pvp', name: 'PvP-арена', sub: `${w.name} · бой игроков`, theme: w.theme, tier: w.tier,
      w: 34, h: 34, tiles: arenaTiles(34, 34), spawnTile: { tx: 17, ty: 28 }, town: w.id, objs: [] });
    const back = z.abs(17, 30.5);
    z.objs.push({ id: 'back', kind: 'portal', to: w.id, name: `В город ${w.name}`, icon: '🏰', x: back.x, y: back.y });
  });
  FIXED = zones.length;

  // Данж выживания: отдельная копия арены на каждый заход (игрок или группа)
  let instSeq = 1;
  const addSurvival = (townId) => {
    const town = byId.get(townId);
    const W = 30, H = 30, tiles = arenaTiles(W, H, mulberry32(instSeq * 31));
    const z = add({ id: `surv${instSeq++}`, kind: 'survival', name: 'Данж выживания', sub: `${town.name} · волны монстров`, theme: town.theme, tier: town.tier,
      w: W, h: H, tiles, spawnTile: { tx: 15, ty: 15 }, town: townId, objs: [] });
    // Выхода нет: данж выживания идёт до гибели
    return z;
  };
  // Чертог трёх печатей: уровень (1–3) — отдельная копия лабиринта 4×3 = 12 комнат на каждый заход группы.
  // В комнате босса — портал на следующий уровень (на 3-м — выход в город); у входа — выход в город (заход сгорает)
  const addSeal = (townId, level, seed, dg) => {
    const town = byId.get(townId);
    const m = mazeMap(seed, town.theme, 1, { cc: 4, cr: 3, loops: 2 });
    const z = add({ id: `seal${instSeq++}`, kind: 'dungeon', seal: { level }, name: `Чертог трёх печатей · уровень ${level}`, sub: `${town.name} · испытание группы`,
      theme: town.theme, tier: town.tier, w: m.w, h: m.h, tiles: m.tiles, spawnTile: m.spawn, town: townId, objs: [], rooms: m.rooms, maxD: m.maxD, dg, dgIndex: 'seal', decoTiles: m.deco });
    const bt = wallSpot(m), back = z.abs(bt.tx, bt.ty);
    z.objs.push({ id: 'back', kind: 'portal', to: townId, name: `В город ${town.name}`, icon: '🏰', x: back.x, y: back.y });
    const br = m.rooms.find((r) => r.role === 'boss'), bs = wallSpot(m, br), nx = z.abs(bs.tx, bs.ty);
    z.objs.push(level < 3 ? { id: 'sealNext', kind: 'portal', sealNext: true, name: `Портал на уровень ${level + 1}`, icon: '🔮', x: nx.x, y: nx.y }
      : { id: 'exit', kind: 'portal', sealExit: true, to: townId, name: `В город ${town.name}`, icon: '🏰', x: nx.x, y: nx.y });
    z.gates = [];
    return z;
  };
  // Арена матча (дуэль, команды, клон): отдельная копия на каждый бой
  const addPvpInstance = (townId, size = 24) => { // size — сторона карты в клетках (арена на выбывание — больше, по числу бойцов)
    const town = byId.get(townId);
    const z = add({ id: `pvpi${instSeq++}`, kind: 'pvp', inst: true, name: 'Арена', sub: `${town.name} · бой`, theme: town.theme, tier: town.tier,
      w: size, h: size, tiles: arenaTiles(size, size), spawnTile: { tx: size >> 1, ty: size >> 1 }, town: townId, objs: [] });
    return z;
  };
  const removeZone = (z) => { byId.delete(z.id); if (zones[z.idx] === z) zones[z.idx] = null; };

  const zoneAtX = (px) => zones[Math.floor(px / ZONE_STRIDE)] || null;
  const isSolidAt = (px, py) => {
    const z = zoneAtX(px);
    if (!z) return true;
    const tx = Math.floor((px - z.ox) / TILE), ty = Math.floor((py - z.oy) / TILE);
    return tx < 0 || ty < 0 || tx >= z.w || ty >= z.h || SOLID.has(z.tiles[ty * z.w + tx]);
  };
  // Прямая видимость между точками: стены, скалы и деревья закрывают выстрелы и умения
  const lineOfSight = (ax, ay, bx, by) => {
    const z = zoneAtX(ax);
    if (!z || z !== zoneAtX(bx)) return false;
    const dist = Math.hypot(bx - ax, by - ay), n = Math.ceil(dist / 8);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (k * dist < 12 || (1 - k) * dist < 12) continue; // края: стоящий вплотную к стене не «прячется» в ней
      const tx = Math.floor((ax + (bx - ax) * k - z.ox) / TILE), ty = Math.floor((ay + (by - ay) * k - z.oy) / TILE);
      if (tx < 0 || ty < 0 || tx >= z.w || ty >= z.h || BLOCKS_SIGHT.has(z.tiles[ty * z.w + tx])) return false;
    }
    return true;
  };
  // Случайная свободная точка в кольце вокруг центра зоны
  const freeSpot = (z, minR, maxR) => {
    const cx = z.w / 2, cy = z.h / 2;
    for (let i = 0; i < 200; i++) {
      const a = Math.random() * Math.PI * 2, r = minR + Math.random() * (maxR - minR);
      const tx = Math.floor(cx + Math.cos(a) * r), ty = Math.floor(cy + Math.sin(a) * r);
      if (tx > 0 && ty > 0 && tx < z.w - 1 && ty < z.h - 1 && !SOLID.has(z.tiles[ty * z.w + tx])) return z.abs(tx, ty);
    }
    return { ...z.spawn };
  };
  // Какие монстры водятся в зоне: клиент заранее грузит только их картинки
  const zoneMobs = (z) => {
    if (z.kind === 'dungeon' && z.dg) return [...new Set([...z.dg.pool, ...(z.dg.minis || []), ...(z.dg.bosses || [z.dg.boss])])];
    if (z.kind === 'worldboss' && WORLD_BOSSES[z.town]) return WORLD_BOSSES[z.town].list;
    if (z.castle) return [`castleCrystal${String(z.castle).replace('town', '')}`]; // кристалл замка — грузится заранее
    return [];
  };
  // Данные зоны для клиента
  const payload = (z) => ({ id: z.id, idx: z.idx, kind: z.kind, pk: !!z.pk, seal: z.seal ? z.seal.level : 0, tower: !!z.tower, castle: z.castle || null, inst: !!z.inst, name: z.name, sub: z.sub, theme: z.theme, tier: z.tier, level: z.level || null,
    town: z.town, w: z.w, h: z.h, ox: z.ox, oy: z.oy, tiles: z.tiles, objs: z.objs, deco: z.deco || [], solid: [...SOLID], fog: z.kind === 'dungeon', mobs: zoneMobs(z), npcs: z.npcs || [], gates: (z.gates || []).map((g) => ({ i: g.i, x: g.x, y: g.y, w: g.w, n: g.n, side: g.side, state: g.state })) });

  return { zones, byId, zoneAtX, isSolidAt, lineOfSight, freeSpot, payload, addSurvival, addDungeon, addPvpInstance, addSeal, removeZone, towns: WORLDS.map((w) => ({ id: w.id, name: w.name, sub: w.sub, theme: w.theme, level: w.level, minLevel: w.minLevel || 1 })) };
}

module.exports = { buildWorld, T, SOLID: [...SOLID], ZONE_STRIDE, PLACES, DECO };
