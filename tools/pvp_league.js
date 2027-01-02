// Лига PvP: все герои друг с другом 1×1 на аренах (настоящий сервер, без браузера — клиенты на socket.io-client).
// Одинаковые условия: уровень LV, у каждого — комплект своей группы во все слоты (редкость RAR, мир TIER), без заточки и дубликатов.
// Бой: дальний бой держит дистанцию, ближний догоняет; обычная атака + готовые умения по порядку.
// В PvP сначала урон принимает PvP-щит героя (первые ~30 с здоровье не падает).
// Конец — у кого-то меньше 15% здоровья или MAX секунд (тогда по доле здоровья). Параллельно — по одной дуэли на арену.
// Запуск: сервер с HERO_DBG=1 PORT=3123 ADMIN_PASSWORD=testpass ALLOW_GUESTS=1 BOT_TOKEN=123:FAKE RUN_BOT=false DATA_DIR=<пусто> node server/boot.js
// затем: SIO=<папка с node_modules/socket.io-client> RES=out.json [ONLY=a,b,c] [ROUNDS=1] node tools/pvp_league.js
// Итог — out.json: { "a:b": [{ win, t, hp }] }, разбор — node tools/pvp_league.js --report out.json
const fs = require('fs'), crypto = require('crypto'), path = require('path');
const C = require('../server/config.js'), I = require('../server/items.js');
const PORT = process.env.PORT || 3123, URL = `http://localhost:${PORT}`;
const H = { 'content-type': 'application/json', 'x-admin-key': 'testpass' };
const api = (p, b) => fetch(`${URL}/admin/api/${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LV = +process.env.LV || 55, MAX = +process.env.MAX || 120, RAR = process.env.RAR || 'legendary', TIER = +process.env.TIER || 4;
const ARENAS = (process.env.ARENAS || 'pvp_town1,pvp_town2,pvp_town3,pvp_town4,castle_town1,castle_town2,castle_town3,castle_town4').split(',');
const SLOTS = ['weapon', 'helm', 'armor', 'cloak', 'gloves', 'belt', 'boots', 'ring', 'ring2', 'amulet', 'earring'];
const RANK = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
const IDS = Object.keys(C.HEROES);

if (process.argv[2] === '--report') { report(JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))); process.exit(0); }

const { io } = require(path.join(process.env.SIO || '.', 'node_modules/socket.io-client'));
const sign = (user) => { const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), query_id: 'q' + user.id });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update('123:FAKE').digest(); p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex')); return p.toString(); };
const uidN = (h) => 9000 + IDS.indexOf(h);
// Вход героем: ждём welcome (или ошибку)
function connect(h) {
  return new Promise((ok) => {
    const id = uidN(h), s = io(URL, { transports: ['websocket'], forceNew: true, reconnection: false });
    const c = { s, h, tp: 0, x: 0, y: 0 };
    const done = (r) => { clearTimeout(tm); ok(r); };
    const tm = setTimeout(() => done({ err: 'timeout', c }), 15000);
    s.on('correct', (d) => { if (d.tp) c.tp = d.tp; c.cor = (c.cor || 0) + 1; });
    s.on('skillFail', (m) => { (c.sf ??= {})[m] = ((c.sf || {})[m] || 0) + 1; });
    s.on('error_msg', (m) => done({ err: m, c }));
    s.on('welcome', (w) => { c.tp = (w.me && w.me.tp) || 0; s.emit('worldReady'); done({ c }); });
    s.on('connect', () => s.emit('join', { hero: h, initData: sign({ id, first_name: 'L' + h.slice(0, 9) }), lang: 'ru' }));
  });
}
const act = (c, op, d = {}) => new Promise((ok) => { const t = setTimeout(() => ok({}), 5000); c.s.emit('act', { op, ...d }, (r) => { clearTimeout(t); ok(r || {}); }); });
// Подготовка аккаунта героя: все герои, уровень, комплект во все слоты
async function prepare(h) {
  const uid = 'tg' + uidN(h);
  let r = await connect(h);
  if (r.err) { r.c.s.close(); await api('edit', { uid, action: 'allHeroes' }); r = await connect(h); }
  if (r.err) { r.c.s.close(); return 'вход: ' + r.err; }
  const c = r.c;
  await api('edit', { uid, action: 'clearItems' });
  await api('edit', { uid, action: 'level', value: LV });
  const cls = I.classOf(h);
  for (const s of SLOTS) { const cat = s === 'ring2' ? 'ring' : s; await api('edit', { uid, action: 'giveItem', set: cls, cat, rar: RAR, tier: TIER, count: 1 }); await api('edit', { uid, action: 'giveItem', cat, rar: RAR, tier: TIER, count: 1 }); }
  await sleep(500);
  const { inv } = await act(c, 'inv'); const used = new Set(); let n = 0;
  for (const s of SLOTS) { const cat = s === 'ring2' ? 'ring' : s; const fit = ((inv && inv.items) || []).filter((i) => i.cat === cat && !used.has(i.id) && i.rar === RAR), it = fit.find((i) => i.set) || fit[0]; if (!it) continue; used.add(it.id); const e = await act(c, 'equip', { id: it.id, slot: s }); if (!e.error) n++; }
  c.s.close();
  return n;
}
const sessions = async () => (await api('overview', {})).sessions;
async function duel(h1, h2, zone) {
  const R = await Promise.all([connect(h1), connect(h2)]);
  const cs = R.map((r) => r.c);
  const close = async () => { for (const c of cs) { await api('edit', { uid: 'tg' + uidN(c.h), action: 'teleport', zone: 'town1' }).catch(() => {}); c.s.close(); } };
  if (R.some((r) => r.err)) { await close(); return { err: R.map((r) => r.err).join(' / ') }; }
  const u = [h1, h2].map((h) => 'tg' + uidN(h));
  await api('edit', { uid: u[0], action: 'teleport', zone });
  await sleep(800);
  let S = await sessions(); const a = S.find((s) => s.uid === u[0]);
  await api('edit', { uid: u[1], action: 'teleport', zone, x: a.x + 160, y: a.y });
  await sleep(1500);
  for (const x of u) await api('edit', { uid: x, action: 'heal' });
  const me = (S, i) => S.find((s) => s.uid === u[i]);
  S = await sessions();
  if (!me(S, 0) || !me(S, 1) || !me(S, 0).pvp || !me(S, 1).pvp) { await close(); return { err: 'нет двойника' }; }
  const sk = [h1, h2].map((h) => C.HEROES[h].skills.map((x) => x.id)), rng = [h1, h2].map((h) => C.HEROES[h].range);
  const t0 = Date.now(); let res = null, lastSk = 0;
  while (Date.now() - t0 < MAX * 1000) {
    S = await sessions();
    const P = [me(S, 0), me(S, 1)];
    if (!P[0] || !P[1]) { res = { err: 'вышел' }; break; }
    const f = P.map((s) => (s.dead ? 0 : s.hp / s.maxHp));
    if (process.env.DBG && Math.random() < 0.08) console.log('t', Math.round((Date.now() - t0) / 1000), P.map((s) => `${s.hero} ${Math.round(s.hp)}/${s.maxHp} d=${s.dmg}`).join(' | '), Math.round(Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y)));
    if (f[0] < 0.15 || f[1] < 0.15) { res = { f }; break; }
    const now = Date.now(), doSk = now - lastSk > 700; if (doSk) lastSk = now;
    for (let i = 0; i < 2; i++) {
      const c = cs[i], my = P[i], en = P[1 - i], d = Math.hypot(en.x - my.x, en.y - my.y), sp = C.HEROES[c.h].speed * 0.15;
      // шаг: ближе, если не достаём; дальний бой отходит, если враг ближе половины дальности
      let mx = 0;
      if (d > rng[i] - 10) mx = 1; else if (rng[i] >= 150 && d < rng[i] * 0.5) mx = -1;
      if (mx) { const k = Math.min(sp, mx > 0 ? d - (rng[i] - 20) : sp) / d * mx; c.s.emit('move', { x: my.x + (en.x - my.x) * k, y: my.y + (en.y - my.y) * k, dir: en.x < my.x ? -1 : 1, tp: c.tp }); }
      c.s.emit('attack', { targetId: en.pvp ? P[1 - i].pvp : 0 });
      if (doSk) for (const id of sk[i]) c.s.emit('skill', { id, targetId: en.pvp, x: en.x, y: en.y });
    }
    await sleep(150);
  }
  if (process.env.DBG) { const Z = await sessions(); console.log('dbg', [me(Z, 0), me(Z, 1)].map((s) => s && { h: s.hero, x: s.x, y: s.y, dmg: s.dbg && Math.round(s.dbg.dmg), casts: s.dbg && s.dbg.casts, fails: s.dbg && s.dbg.fails, zone: s.zone, hp: s.hp }), cs.map((c) => [c.cor, c.sf])); }
  if (!res) { S = await sessions(); res = { f: [me(S, 0), me(S, 1)].map((s) => (s ? (s.dead ? 0 : s.hp / s.maxHp) : 0)), timeout: true }; }
  for (const x of u) await api('edit', { uid: x, action: 'heal' }).catch(() => {});
  await close();
  if (res.err) return res;
  return { win: res.f[0] >= res.f[1] ? 0 : 1, t: Math.round((Date.now() - t0) / 1000), hp: res.f.map((v) => Math.round(v * 100)), to: res.timeout ? 1 : 0 };
}
(async () => {
  const RES = process.env.RES || 'pvp_league.json';
  const out = fs.existsSync(RES) ? JSON.parse(fs.readFileSync(RES, 'utf8')) : {};
  const list = process.env.ONLY ? process.env.ONLY.split(',') : IDS, ROUNDS = +process.env.ROUNDS || 1;
  if (!process.env.NOPREP) for (const h of list) { const n = await prepare(h); console.log('prep', h, n); }
  const jobs = [], SH = process.env.SHARD ? process.env.SHARD.split('/').map(Number) : null;
  for (let r = 0; r < ROUNDS; r++) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [a, b] = r % 2 ? [list[j], list[i]] : [list[i], list[j]], key = [list[i], list[j]].join(':');
    if ((out[key] || []).length > r) continue;
    if (SH && (jobs.n = (jobs.n || 0) + 1) % SH[1] !== SH[0]) continue; // SHARD=i/n — доля пар для параллельных прогонов
    jobs.push({ a, b, key });
  }
  console.log('дуэлей:', jobs.length);
  const busy = new Set();
  let k = 0, done = 0;
  const worker = async (zone) => {
    while (k < jobs.length) {
      // герой не может быть в двух боях сразу — берём первую свободную пару
      const idx = jobs.findIndex((j, n) => n >= k && !j.taken && !busy.has(j.a) && !busy.has(j.b));
      if (idx < 0) { await sleep(300); if (jobs.slice(k).every((j) => j.taken)) return; continue; }
      const j = jobs[idx]; j.taken = true; busy.add(j.a); busy.add(j.b);
      while (k < jobs.length && jobs[k].taken) k++;
      let r = await duel(j.a, j.b, zone).catch((e) => ({ err: e.message }));
      busy.delete(j.a); busy.delete(j.b);
      if (r.err) { console.log('ошибка', j.key, r.err); continue; }
      const winner = r.win === 0 ? j.a : j.b, hp = j.a === j.key.split(':')[0] ? r.hp : r.hp.slice().reverse();
      (out[j.key] ??= []).push({ win: winner, t: r.t, hp, to: r.to });
      done++;
      if (done % 10 === 0) { fs.writeFileSync(RES, JSON.stringify(out)); console.log(new Date().toISOString().slice(11, 19), 'готово', done, '/', jobs.length); }
    }
  };
  await Promise.all(ARENAS.map(worker));
  fs.writeFileSync(RES, JSON.stringify(out));
  report(out);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

// Разбор: % побед каждого героя — против своей редкости, против ниже на 1 ступень, против выше на 1 ступень
function report(out) {
  const st = {};
  const add = (h, o, w, hpOwn) => { const s = (st[h] ??= { all: [0, 0], same: [0, 0], low: [0, 0], high: [0, 0], hp: 0 }); const d = RANK[C.HEROES[o].rarity] - RANK[C.HEROES[h].rarity];
    s.all[0] += w; s.all[1]++; s.hp += hpOwn; const k = d === 0 ? 'same' : d === -1 ? 'low' : d === 1 ? 'high' : null; if (k) { s[k][0] += w; s[k][1]++; } };
  for (const [key, arr] of Object.entries(out)) { const [a, b] = key.split(':'); for (const r of arr) { add(a, b, r.win === a ? 1 : 0, r.hp[0]); add(b, a, r.win === b ? 1 : 0, r.hp[1]); } }
  const pct = (x) => (x[1] ? Math.round(100 * x[0] / x[1]) + '%' : '—');
  const rows = Object.entries(st).sort((x, y) => RANK[C.HEROES[y[0]].rarity] - RANK[C.HEROES[x[0]].rarity] || y[1].all[0] / y[1].all[1] - x[1].all[0] / x[1].all[1]);
  console.log('герой        редкость   всего  своя  ниже  выше  (PvP-поправка)');
  for (const [h, s] of rows) console.log(h.padEnd(13), C.HEROES[h].rarity.padEnd(10), pct(s.all).padStart(5), pct(s.same).padStart(5), pct(s.low).padStart(5), pct(s.high).padStart(5), ' ×' + ((C.HERO_PVP || {})[h] || 1));
  const byR = {};
  for (const [key, arr] of Object.entries(out)) { const [a, b] = key.split(':'); const ra = RANK[C.HEROES[a].rarity], rb = RANK[C.HEROES[b].rarity]; if (ra === rb) continue;
    const [hi, lo] = ra > rb ? [a, b] : [b, a]; const k = C.HEROES[hi].rarity + '>' + C.HEROES[lo].rarity; for (const r of arr) { (byR[k] ??= [0, 0]); byR[k][0] += r.win === hi ? 1 : 0; byR[k][1]++; } }
  console.log('Старшая редкость побеждает:', Object.entries(byR).map(([k, v]) => `${k} ${pct(v)}`).join(' · '));
}
