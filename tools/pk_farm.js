// Замер фарма в опасном данже: каждый герой по очереди (ур. LV, эпический комплект класса мира TIER во все слоты, бессмертие, автобой)
// SEC секунд фармит в ZONE. Считает убийства, опыт, золото и материалы в минуту.
// Запуск: сервер с HERO_DBG=1 PORT=3123 ADMIN_PASSWORD=testpass ALLOW_GUESTS=1 BOT_TOKEN=123:FAKE DATA_DIR=<пусто> node server/boot.js
// затем: RES=out.json SEC=180 LV=33 TIER=2 ZONE=pk_town2 [ONLY=kira,flare] node tools/pk_farm.js
const { chromium } = require('playwright');
const crypto = require('crypto'), fs = require('fs');
const H = { 'content-type': 'application/json', 'x-admin-key': 'testpass' };
const api = (p, b) => fetch('http://localhost:' + (process.env.FARM_PORT || 3123) + '/admin/api/' + p, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());
const sign = (user) => { const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), query_id: 'q' + user.id });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update('123:FAKE').digest(); p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex')); return p.toString(); };
const C = require('../server/config.js'), I = require('../server/items.js');
const ALL = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(C.HEROES);
const LV = +process.env.LV || 33, SEC = +process.env.SEC || 180, TIER = +process.env.TIER || 2, ZONE = process.env.ZONE || 'pk_town2';
const SLOTS = ['weapon', 'helm', 'armor', 'cloak', 'gloves', 'belt', 'boots', 'ring', 'ring2', 'amulet', 'earring'];
(async () => {
  const RES = process.env.RES || 'pk_farm.json'; const out = fs.existsSync(RES) ? JSON.parse(fs.readFileSync(RES, 'utf8')) : {};
  const b = await chromium.launch();
  for (const h of ALL.filter((x) => !out[x])) {
    const id = 8000 + Object.keys(C.HEROES).indexOf(h), uid = 'tg' + id, user = { id, first_name: 'F' + h.slice(0, 8) };
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    await p.route(/telegram\.org/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await p.addInitScript(([initData, user, hero]) => { window.Telegram = { WebApp: { initData, initDataUnsafe: { user }, ready() {}, expand() {}, setHeaderColor() {}, disableVerticalSwipes() {}, showConfirm(t, cb) { cb(true); }, onEvent() {}, offEvent() {}, HapticFeedback: { impactOccurred() {}, notificationOccurred() {} }, platform: 'ios', version: '8.0' } };
      localStorage.setItem('tutDone', '1'); localStorage.setItem('lastHero', hero); localStorage.setItem('settings', JSON.stringify({ lang: 'ru' })); }, [sign(user), user, h]);
    await p.goto('http://localhost:' + (process.env.FARM_PORT || 3123) + '/'); await p.waitForTimeout(2000);
    await api('edit', { uid, action: 'allHeroes' }); await p.reload(); await p.waitForSelector('#playBtn:not([disabled])'); await p.click('#playBtn');
    await p.waitForFunction(() => window.gameScene && window.gameScene.me && document.getElementById('worldLoad').classList.contains('hidden'), null, { timeout: 90000 });
    for (const [action, value] of [['level', LV], ['god', true]]) await api('edit', { uid, action, value });
    const cls = I.classOf(h);
    for (const s of SLOTS) { const cat = s === 'ring2' ? 'ring' : s; await api('edit', { uid, action: 'giveItem', set: cls, cat, rar: 'epic', tier: TIER, count: 1 }); await api('edit', { uid, action: 'giveItem', cat, rar: 'epic', tier: TIER, count: 1 }); }
    await p.waitForTimeout(1500);
    const eq = await p.evaluate(async (SLOTS) => {
      const act = (op, d = {}) => new Promise((ok) => window.gameScene.net.emit('act', { op, ...d }, (r) => ok(r || {})));
      const { inv } = await act('inv'); const used = new Set(); let n = 0;
      for (const s of SLOTS) { const c = s === 'ring2' ? 'ring' : s; const fit = inv.items.filter((i) => i.cat === c && !used.has(i.id)), it = fit.find((i) => i.set) || fit[0]; if (!it) continue; used.add(it.id); const r = await act('equip', { id: it.id, slot: s }); if (!r.error) n++; }
      return n;
    }, SLOTS);
    await api('edit', { uid, action: 'teleport', zone: ZONE });
    await p.waitForTimeout(3000);
    await p.evaluate(() => new Promise((ok) => { window.gameScene.net.emit('autofarm', true); setTimeout(ok, 800); }));
    await p.close();
    await new Promise((r) => setTimeout(r, SEC * 1000));
    const ov = await api('overview', {}); const s = ov.sessions.find((x) => x.uid === uid); const g = (s && s.dbg) || {}, m = 60 / SEC;
    out[h] = { rar: C.HEROES[h].rarity, cls, eq, kills: +((g.kills || 0) * m).toFixed(1), xp: Math.round((g.xp || 0) * m), gold: Math.round((g.gold || 0) * m), dps: Math.round((g.dmg || 0) / SEC), takenPct: s && s.maxHp ? Math.round((g.taken || 0) * m / s.maxHp * 100) : 0, peakPct: s && s.maxHp ? Math.round((g.peak || 0) / s.maxHp * 100) : 0,
      starvePct: g.skT ? Math.round(100 * (g.starve || 0) / g.skT) : null, casts: g.casts || {}, rank: g.rank || {}, mats: Object.fromEntries(Object.entries(g.mats || {}).map(([k, v]) => [k, +(v * m).toFixed(2)])), maxHp: s && s.maxHp, afBot: s && s.afBot, zone: s && s.zone };
    console.log(h, JSON.stringify(out[h]));
    fs.writeFileSync(RES, JSON.stringify(out, null, 1));
    await api('edit', { uid, action: 'teleport', zone: 'town2' });
    await new Promise((r) => setTimeout(r, 15000)); // мобы успевают частично возродиться
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
