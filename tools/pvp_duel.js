// Стенд PvP: дуэли героев 1×1 на арене (настоящий сервер, настоящие удары и умения).
// Оба героя одного уровня, без вещей, стоят рядом (дальность не решает — меряем урон, живучесть, контроль, лечение).
// Каждый бьёт обычной атакой и жмёт готовые умения по порядку. Бой — до 15% здоровья у кого-то или MAX секунд.
// Запуск: сервер с HERO_DBG=1 PORT=3123 ADMIN_PASSWORD=testpass ALLOW_GUESTS=1 BOT_TOKEN=123:FAKE RUN_BOT=false DATA_DIR=<пусто> node server/boot.js
// затем: PAIRS=astrid:talmira,thornwood:selena LV=40 MAX=60 RES=out.json node tools/pvp_duel.js
const { chromium } = require('playwright');
const crypto = require('crypto'), fs = require('fs');
const C = require('../server/config.js');
const PORT = process.env.PORT || 3123, H = { 'content-type': 'application/json', 'x-admin-key': 'testpass' };
const api = (p, b) => fetch(`http://localhost:${PORT}/admin/api/${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sign = (user) => { const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user), query_id: 'q' + user.id });
  const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update('123:FAKE').digest(); p.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex')); return p.toString(); };
const LV = +process.env.LV || 40, MAX = +process.env.MAX || 60, ZONE = process.env.ZONE || 'pvp_town3';
const uidOf = (h, side) => 'tg' + (8000 + side * 100 + Object.keys(C.HEROES).indexOf(h));
async function enter(b, h, side) {
  const id = +uidOf(h, side).slice(2), user = { id, first_name: (side ? 'B' : 'A') + h.slice(0, 8) }, initData = sign(user);
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.route(/telegram\.org/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await p.addInitScript(([initData, user, hero]) => { window.Telegram = { WebApp: { initData, initDataUnsafe: { user }, ready() {}, expand() {}, setHeaderColor() {}, disableVerticalSwipes() {}, showConfirm(t, cb) { cb(true); }, onEvent() {}, offEvent() {} } };
    localStorage.setItem('tutDone', '1'); localStorage.setItem('lastHero', hero); localStorage.setItem('settings', JSON.stringify({ lang: 'ru' })); }, [initData, user, h]);
  await p.goto(`http://localhost:${PORT}/`); await p.waitForTimeout(2000);
  await api('edit', { uid: 'tg' + id, action: 'allHeroes' }); await api('edit', { uid: 'tg' + id, action: 'level', value: LV });
  await p.reload(); await p.waitForSelector('#playBtn:not([disabled])'); await p.click('#playBtn');
  await p.waitForFunction(() => window.gameScene && window.gameScene.me && document.getElementById('worldLoad').classList.contains('hidden'), null, { timeout: 90000 });
  return p;
}
const sess = async (uid) => (await api('overview', {})).sessions.find((s) => s.uid === uid);
(async () => {
  const RES = process.env.RES || 'pvp_res.json', out = fs.existsSync(RES) ? JSON.parse(fs.readFileSync(RES, 'utf8')) : {};
  const pairs = process.env.PAIRS.split(',').map((x) => x.split(':'));
  const b = await chromium.launch();
  for (const [h1, h2] of pairs) {
    const key = `${h1}:${h2}`; if (out[key]) continue;
    const u = [uidOf(h1, 0), uidOf(h2, 1)];
    const P = await Promise.all([enter(b, h1, 0), enter(b, h2, 1)]);
    await api('edit', { uid: u[0], action: 'teleport', zone: ZONE });
    await sleep(1500);
    const s0 = await sess(u[0]);
    await api('edit', { uid: u[1], action: 'teleport', zone: ZONE, x: s0.x + 50, y: s0.y });
    await sleep(2500);
    for (const x of u) await api('edit', { uid: x, action: 'heal' });
    let S = [await sess(u[0]), await sess(u[1])];
    if (!S[0].pvp || !S[1].pvp) { console.log(key, 'нет двойника', S.map((s) => s.zone)); out[key] = { err: 'no proxy' }; }
    else {
      const sk = [h1, h2].map((h) => C.HEROES[h].skills.map((x) => x.id));
      for (let i = 0; i < 2; i++) await P[i].evaluate(([tid, ids]) => { const n = window.gameScene.net;
        window.__d = { tid, x: 0, y: 0 };
        window.__a = setInterval(() => n.emit('attack', { targetId: tid }), 150);
        window.__s = setInterval(() => { for (const id of ids) n.emit('skill', { id, targetId: tid, x: window.__d.x, y: window.__d.y }); }, 700); }, [S[1 - i].pvp, sk[i]]);
      const t0 = Date.now(); let end = null, low = [1, 1];
      while (Date.now() - t0 < MAX * 1000) {
        await sleep(300);
        S = [await sess(u[0]), await sess(u[1])];
        for (let i = 0; i < 2; i++) await P[i].evaluate(([x, y]) => { window.__d.x = x; window.__d.y = y; }, [S[1 - i].x, S[1 - i].y]);
        const f = S.map((s) => (s.dead ? 0 : s.hp / s.maxHp)); low = low.map((v, i) => Math.min(v, f[i]));
        if (f[0] < 0.15 || f[1] < 0.15) { end = f; break; }
      }
      for (const p of P) await p.evaluate(() => { clearInterval(window.__a); clearInterval(window.__s); });
      const f = end || S.map((s) => (s.dead ? 0 : s.hp / s.maxHp)), t = Math.round((Date.now() - t0) / 100) / 10;
      out[key] = { win: f[0] > f[1] ? h1 : h2, t, hp: f.map((v) => Math.round(v * 100)), ko: !!end, maxHp: S.map((s) => s.maxHp), dmg: S.map((s) => s.dmg) };
      console.log(key, JSON.stringify(out[key]), P[0].errs.concat(P[1].errs).slice(0, 2));
    }
    fs.writeFileSync(RES, JSON.stringify(out, null, 1));
    for (const x of u) await api('edit', { uid: x, action: 'heal' });
    for (const x of u) await api('edit', { uid: x, action: 'teleport', zone: 'town1' });
    await Promise.all(P.map((p) => p.close()));
    await sleep(1500);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
