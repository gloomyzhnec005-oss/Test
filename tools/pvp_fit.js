// Подбор PvP-поправки урона (config.js HERO_PVP) по итогам лиги tools/pvp_league.js.
// Рейтинг героев — по модели Брэдли — Терри (как Эло, но по всем боям сразу). Цель: внутри редкости герои равны,
// редкость выше на ступень сильнее на STEP очков Эло (85 ≈ 62% побед). Поправка двигается к цели не больше чем на ±25% за круг.
// node tools/pvp_fit.js out.json [STEP=85] [K=600]  — печатает таблицу и новую строку HERO_PVP
const fs = require('fs');
const C = require('../server/config.js');
const out = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const STEP = +process.env.STEP || 85, K = +process.env.K || 600;
const RANK = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 };
const ids = [...new Set(Object.keys(out).flatMap((k) => k.split(':')))];
const W = {}, N = {};
for (const [key, arr] of Object.entries(out)) {
  const [a, b] = key.split(':');
  for (const r of arr) {
    // ничья по времени (у обоих больше 15%) — половина победы
    const half = r.to && Math.abs(r.hp[0] - r.hp[1]) < 10;
    const wa = half ? 0.5 : r.win === a ? 1 : 0;
    W[a] = (W[a] || 0) + wa; W[b] = (W[b] || 0) + 1 - wa;
    (N[a] ??= {})[b] = (N[a][b] || 0) + 1; (N[b] ??= {})[a] = (N[b][a] || 0) + 1;
  }
}
// Брэдли — Терри (итерации MM), с лёгкой «подушкой» — по 0,5 победы против среднего соперника
let p = Object.fromEntries(ids.map((h) => [h, 1]));
for (let it = 0; it < 300; it++) {
  const q = {};
  for (const h of ids) {
    let den = 1 / (p[h] + 1);
    for (const o of Object.keys(N[h] || {})) den += N[h][o] / (p[h] + p[o]);
    q[h] = ((W[h] || 0) + 0.5) / den;
  }
  const g = Math.exp(ids.reduce((s, h) => s + Math.log(q[h]), 0) / ids.length);
  for (const h of ids) p[h] = q[h] / g;
}
const elo = Object.fromEntries(ids.map((h) => [h, 400 * Math.log10(p[h])]));
// цель по редкостям: среднее всех = 0, ступени через STEP
const meanR = ids.reduce((s, h) => s + RANK[C.HEROES[h].rarity], 0) / ids.length;
const target = (h) => (RANK[C.HEROES[h].rarity] - meanR) * STEP;
const cur = C.HERO_PVP || {}, next = {};
const rows = ids.map((h) => {
  const d = target(h) - elo[h], k = Math.max(0.75, Math.min(1.25, 1 + d / K));
  const v = Math.round((cur[h] || 1) * k * 100) / 100;
  if (Math.abs(v - 1) >= 0.02) next[h] = v;
  return [h, C.HEROES[h].rarity, Math.round(elo[h]), Math.round(target(h)), cur[h] || 1, v, W[h] || 0];
}).sort((a, b) => RANK[b[1]] - RANK[a[1]] || b[2] - a[2]);
console.log('герой          редкость   Эло  цель   было  станет  побед');
for (const r of rows) console.log(r[0].padEnd(14), r[1].padEnd(10), String(r[2]).padStart(5), String(r[3]).padStart(5), String(r[4]).padStart(6), String(r[5]).padStart(7), String(r[6]).padStart(5));
const byR = {};
for (const r of rows) (byR[r[1]] ??= []).push(r[2]);
console.log('Средний Эло по редкостям:', Object.entries(byR).map(([k, v]) => `${k} ${Math.round(v.reduce((a, b) => a + b, 0) / v.length)} (разброс ${Math.min(...v)}…${Math.max(...v)})`).join(' · '));
console.log('HERO_PVP:', JSON.stringify(next).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': '));
