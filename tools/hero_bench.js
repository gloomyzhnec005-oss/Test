// Стенд силы героев: каждый герой (ур. LV, без вещей, бессмертие) 45 с бьёт 5 манекенов-боссов в очищенном данже автобоем без игрока.
// Запуск: тестовый сервер с HERO_DBG=1 PORT=3123 ADMIN_PASSWORD=testpass ALLOW_GUESTS=true BOT_TOKEN=123:FAKE RUN_BOT=false DATA_DIR=<пусто> node server/index.js
// затем: RES=out.json SEC=45 [ONLY=kira,flare] node tools/hero_bench.js ; разбор и поправки — python3 tools/hero_tune.py out.json
const { chromium } = require('playwright');
const crypto = require('crypto');
const H = { 'content-type': 'application/json', 'x-admin-key': 'testpass' };
const api = (p, b) => fetch('http://localhost:3123/admin/api/' + p, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());
const sign = (user) => { const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), query_id: 'q' + user.id });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update('123:FAKE').digest(); p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex')); return p.toString(); };
async function enter(b, user, hero) {
  const initData = sign(user);
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.route(/telegram\.org/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await p.addInitScript(([initData, user, hero]) => { window.Telegram = { WebApp: { initData, initDataUnsafe: { user }, ready() {}, expand() {}, setHeaderColor() {}, disableVerticalSwipes() {}, showConfirm(t, cb) { cb(true); }, onEvent() {}, offEvent() {}, HapticFeedback: { impactOccurred() {}, notificationOccurred() {} }, platform: 'ios', version: '8.0' } };
    localStorage.setItem('tutDone', '1'); localStorage.setItem('lastHero', hero); localStorage.setItem('settings', JSON.stringify({ lang: 'ru' })); }, [initData, user, hero]);
  await p.goto('http://localhost:3123/'); await p.waitForTimeout(2500);
  await api('edit', { uid: 'tg' + user.id, action: 'allHeroes' }); await p.reload(); await p.waitForSelector('#playBtn:not([disabled])'); await p.click('#playBtn');
  await p.waitForFunction(() => window.gameScene && window.gameScene.me && document.getElementById('worldLoad').classList.contains('hidden'), null, { timeout: 90000 });
  return p;
}
const fs = require('fs');
const C = require(require('path').join(__dirname, '../server/config.js'));
const ALL = (process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(C.HEROES));
const ZONES = ['dg_town2_3', 'dg_town2_4', 'dg_town2_5', 'dg_town3_0', 'dg_town3_1', 'dg_town3_2'];
const LV = +process.env.LV || 30, SEC = +process.env.SEC || 60;
(async () => {
  const RES = process.env.RES || 'heroes_res.json'; const out = fs.existsSync(RES) ? JSON.parse(fs.readFileSync(RES, 'utf8')) : {};
  const todo = ALL.filter((h) => !out[h]);
  for (let bi = 0; bi < todo.length; bi += ZONES.length) {
    const batch = todo.slice(bi, bi + ZONES.length);
    const b = await chromium.launch();
    const ids = {};
    await Promise.all(batch.map(async (h, k) => {
      const id = 7000 + Object.keys(C.HEROES).indexOf(h); ids[h] = 'tg' + id;
      const P = await enter(b, { id, first_name: 'T' + h.slice(0, 8) }, h);
      for (const [action, value] of [['level', LV], ['passTier', 10], ['god', true]]) await api('edit', { uid: 'tg' + id, action, value });
      await api('edit', { uid: 'tg' + id, action: 'teleport', zone: ZONES[k] });
      await P.waitForTimeout(3000);
      await api('clearZone', { zone: ZONES[k] });
      await api('spawn', { uid: 'tg' + id, type: 'stoneGolem', rank: 'boss', level: LV, count: 5 });
      await P.evaluate(() => new Promise((ok) => { window.gameScene.net.emit('autofarm', true); setTimeout(ok, 800); }));
      await P.close();
    }));
    const t0 = Date.now();
    await new Promise((r) => setTimeout(r, SEC * 1000));
    const ov = await api('overview', {});
    for (const h of batch) {
      const s = ov.sessions.find((x) => x.uid === ids[h]);
      const bt = Object.values((s && s.dbg && s.dbg.byT) || {}).sort((a, b) => b - a); const top5 = bt.slice(0, 5).reduce((a, x) => a + x, 0);
      out[h] = s ? { rar: C.HEROES[h].rarity, single: Math.round(Math.max(0, ...bt) / SEC), targets: bt.length, dps: Math.round(top5 / SEC), all: Math.round(((s.dbg || {}).dmg || 0) / SEC), pet: Math.round(((s.dbg || {}).pet || 0) / SEC), casts: (s.dbg || {}).casts || {}, res: s.res + '/' + s.resMax, fails: (s.dbg || {}).fails || {}, afBot: s.afBot, zone: s.zone, maxHp: s.maxHp, dmg: s.dmg } : { rar: C.HEROES[h].rarity, missing: true };
      console.log(h, JSON.stringify(out[h]));
    }
    fs.writeFileSync(RES, JSON.stringify(out, null, 1));
    for (const h of batch) await api('edit', { uid: ids[h], action: 'teleport', zone: 'town1' }); // бот уходит из данжа — сессия завершается
    await new Promise((r) => setTimeout(r, 3000));
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
