// Хранилище сохранений.
//
// С базой (задана переменная DATABASE_URL — Postgres на Railway): все данные в базе. Игроки — по строке на игрока
// (сохраняются только изменившиеся), остальное (рынок, кланы, турнир, настройки…) — документами. Данные держатся в памяти,
// запись в базу — пачками раз в ~1,5 с и обязательно при остановке сервера (деплой). Первый запуск с базой сам переносит
// туда прежние JSON-файлы с диска. Файлы-бэкапы на Volume (если он подключён) продолжают делаться по расписанию.
//
// Без базы: JSON-файлы в папке данных + автоматические бэкапы (как раньше).
//
// Где лежат данные (по приоритету):
//   DATA_DIR                    — явно заданная папка;
//   RAILWAY_VOLUME_MOUNT_PATH   — постоянный диск (Volume) Railway, переменную Railway ставит сам;
//   ./data                      — рядом с проектом (локальная разработка).
// Без постоянного диска Railway стирает файлы при каждом деплое — сервер предупредит об этом в логах и в админке.
//
// Запись атомарная: сначала во временный файл, затем переименование — при падении сервера посреди записи
// остаётся прежний целый файл, а не обрывок. Если файл всё же не читается, данные поднимаются из последнего бэкапа,
// а испорченный файл откладывается в сторону (не затирается).
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, '..', 'data'));
const BACKUP_DIR = path.join(DIR, 'backups');
const ON_RAILWAY = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
// На Railway данные переживают деплой только на Volume (или в явно заданной папке)
const PERSISTENT_DISK = !ON_RAILWAY || !!(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH);
const PERSISTENT = PERSISTENT_DISK || !!(process.env.DATABASE_URL || '').trim(); // с базой данные переживают деплой и без диска
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 48); // сколько бэкапов каждого файла хранить
const EVERY_MS = Math.max(5, Number(process.env.BACKUP_EVERY_MIN) || 60) * 60000;

const file = (name) => path.join(DIR, name);
const base = (name) => name.replace(/\.json$/, '');
let lastBackup = null;

// ---------- Postgres ----------
const DB_URL = (process.env.DATABASE_URL || '').trim();
let pool = null, flushTm = null, flushing = null, frozen = false, poolCfg = null;
// Новый пул соединений вместо зависшего (старый закрываем в фоне — его соединения могут быть мертвы)
function resetPool() {
  if (!poolCfg) return;
  const { Pool } = require('pg');
  const old = pool;
  pool = new Pool({ connectionString: poolCfg.connectionString, ssl: poolCfg.ssl, ...POOL_OPT });
  pool.on('error', (e) => console.error('[db] соединение', e.message));
  if (old) old.end().catch(() => {});
}
const mem = new Map(), dirty = new Set(), saved = new Map(); // документы в памяти; что записать; что уже лежит в базе (игроки)
const dbStat = { lastFlush: 0, lastError: null, players: 0, flushMs: 0, initError: null };
const MARKER = 'db_active.txt'; // появляется на диске после первого успешного переноса в базу: с этого момента база — главная
const DOCS_TEXT = new Set(['admin_password.txt']);

// Пул соединений: обрыв базы (перезапуск Postgres в Railway) пул переживает сам — следующий запрос берёт новое соединение.
// query_timeout — запрос к базе, которая молчит, обрывается через 60 с (раньше мог ждать бесконечно, и запись данных вставала);
// keepAlive — мёртвое соединение замечается раньше
const POOL_OPT = { max: 5, connectionTimeoutMillis: 8000, query_timeout: 60000, keepAlive: true };
async function init() {
  if (!DB_URL) return false;
  const { Pool } = require('pg');
  const ssl = /sslmode=require|\.proxy\.rlwy\.net|amazonaws|supabase|neon\.tech/.test(DB_URL) || process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false;
  let p = new Pool({ connectionString: DB_URL, ssl, ...POOL_OPT });
  p.on('error', (e) => console.error('[db] соединение', e.message));
  // База может подняться позже сервера (деплой) — ждём до ~30 с
  for (let i = 0; ; i++) {
    try { await p.query('SELECT 1'); break; } catch (e) {
      // Самоподписанный сертификат или SSL не включён — пробуем другой режим SSL
      if (i === 0 && /ssl|certificate|SSL/i.test(e.message)) { p.end().catch(() => {}); p = new Pool({ connectionString: DB_URL, ssl: ssl ? false : { rejectUnauthorized: false }, ...POOL_OPT }); p.on('error', (er) => console.error('[db] соединение', er.message)); continue; }
      if (i >= 5) {
        const msg = `база недоступна: ${e.message}`;
        p.end().catch(() => {});
        // База ещё ни разу не была главной — работаем на файлах, игра доступна; причина видна в админке
        if (!fs.existsSync(file(MARKER))) { dbStat.initError = msg; console.error('[db]', msg, '— работаю на файлах, как раньше'); return false; }
        throw new Error('[db] ' + msg); // база уже главная: без неё не стартуем, чтобы не потерять свежие данные
      }
      console.warn('[db] жду базу…', e.message); await new Promise((r) => setTimeout(r, 5000));
    }
  }
  pool = p; poolCfg = p.options;
  await pool.query(`CREATE TABLE IF NOT EXISTS docs (name text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS players (uid text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS snapshots (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, players int NOT NULL DEFAULT 0, size int NOT NULL DEFAULT 0, data bytea NOT NULL);`);
  const docs = await pool.query('SELECT name, data FROM docs');
  const pl = await pool.query('SELECT uid, data FROM players');
  if (!docs.rows.length && !pl.rows.length) {
    // Первый запуск с базой: переносим всё, что было в файлах
    let n = 0;
    for (const name of fs.existsSync(DIR) ? fs.readdirSync(DIR) : []) {
      if (!/\.json$/.test(name) && !DOCS_TEXT.has(name)) continue;
      const v = DOCS_TEXT.has(name) ? readText(name) : readFileJSON(name, undefined);
      if (v === undefined || v === null) continue;
      mem.set(name, v); dirty.add(name); n++;
    }
    if (n) { console.log(`[db] перенос из файлов в базу: ${n} файлов, игроков ${Object.keys(mem.get('players.json') || {}).length}`); await flushNow(); }
  } else {
    for (const r of docs.rows) mem.set(r.name, DOCS_TEXT.has(r.name) ? r.data.text : r.data);
    const players = {};
    for (const r of pl.rows) { players[r.uid] = r.data; saved.set(r.uid, JSON.stringify(r.data)); }
    mem.set('players.json', players);
  }
  dbStat.players = Object.keys(mem.get('players.json') || {}).length;
  try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file(MARKER), new Date().toISOString()); } catch { /* диска нет — не страшно */ }
  console.log(`[db] Postgres подключён: игроков ${dbStat.players}, документов ${mem.size - 1}`);
  return true;
}
// Записать в базу всё, что изменилось (all — проверить все документы, например перед остановкой)
async function flushNow(all = false) {
  if (!pool || frozen) return;
  if (flushing) { await flushing; if (!all && !dirty.size) return; }
  if (all) for (const k of mem.keys()) dirty.add(k);
  const names = [...dirty]; dirty.clear();
  const t0 = Date.now();
  let errs = 0;
  const job = (async () => {
    for (const name of names) {
      try {
        if (name === 'players.json') await flushPlayers(mem.get(name) || {}, all);
        else {
          const v = mem.get(name);
          await pool.query('INSERT INTO docs (name, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
            [name, safeJSON(DOCS_TEXT.has(name) ? { text: v } : v)]);
        }
      } catch (e) { errs++; dirty.add(name); dbStat.lastError = `${new Date().toISOString()} ${e.message}`; console.error('[db] запись', name, e.message); }
    }
  })();
  // Сторож: база перестала отвечать посреди записи (перезапуск Postgres) — через 2 минуты бросаем эту запись,
  // пересоздаём пул соединений и повторяем всё заново. Раньше такая запись ждала вечно, и данные больше не сохранялись
  let wd;
  flushing = Promise.race([job, new Promise((res) => { wd = setTimeout(() => res('stuck'), 120e3); })]);
  const r = await flushing; clearTimeout(wd); flushing = null;
  if (r === 'stuck') {
    for (const k of mem.keys()) dirty.add(k);
    lastFull = 0; // при следующей записи — полная проверка всех игроков
    dbStat.lastError = `${new Date().toISOString()} запись в базу зависла больше 2 минут — пересоздаю соединения`;
    console.error('[db] запись зависла больше 2 минут — пересоздаю пул соединений');
    resetPool();
    schedule(5000);
    return;
  }
  if (!errs) dbStat.lastFlush = Date.now(); // время последней записи без ошибок — по нему админов оповещают о проблемах с базой
  dbStat.flushMs = Date.now() - t0;
  if (dirty.size) schedule(5000); // ошибка — повторим позже
}
// Postgres (jsonb) не принимает «половинку» эмодзи (одиночный суррогат UTF-16) — такая строка появляется, когда имя из Telegram
// обрезают посередине эмодзи. Одна такая строка раньше срывала запись всей пачки игроков. Заменяем половинки на «�»
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const yieldLoop = () => new Promise((r) => setImmediate(r));
// Как safeJSON, но вдвое быстрее: обходчик строк нужен, только если в тексте есть одиночная половинка суррогатной пары
const fastJSON = (v) => { const j = JSON.stringify(v); return /\\ud[89a-f]/i.test(j) ? safeJSON(v) : j; };
const safeJSON = (v) => JSON.stringify(v, (k, x) => (typeof x === 'string' ? x.replace(LONE, '\ufffd') : x));
// Игроки: только изменившиеся строки (сравниваем с тем, что уже лежит в базе), удалённые — удаляем
// Кого проверять при записи: только профили, к которым обращались (touch), — не все тысячи аккаунтов каждые 1,5 с.
// Раз в 5 минут и при остановке — полная проверка всех (страховка от изменений мимо touch)
const touched = new Set();
let lastFull = 0;
function touch(uid) { touched.add(uid); }
async function flushPlayers(players, full = false) {
  if (Date.now() - lastFull > 5 * 60e3) full = true;
  const keys = full ? Object.keys(players) : [...touched].filter((u) => u in players);
  touched.clear();
  if (full) lastFull = Date.now();
  const uids = [], datas = [];
  // 23.12: полная проверка — тысячи профилей; раньше подряд одним куском, и игра замирала (герои «дёргались» раз в 5 мин).
  // Теперь по 100 с передышкой для игрового цикла
  let n = 0;
  for (const uid of keys) {
    if (++n % 100 === 0) await yieldLoop();
    if (!(uid in players)) continue;
    const j = fastJSON(players[uid]);
    if (saved.get(uid) !== j) { uids.push(uid); datas.push(j); }
  }
  const SQL = `INSERT INTO players (uid, data, updated_at) SELECT t.uid, t.data, now() FROM unnest($1::text[], $2::jsonb[]) AS t(uid, data)
      ON CONFLICT (uid) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
  for (let i = 0; i < uids.length; i += 500) {
    const u = uids.slice(i, i + 500), d = datas.slice(i, i + 500);
    try {
      await pool.query(SQL, [u, d]);
      u.forEach((uid, k) => saved.set(uid, d[k]));
    } catch (e) {
      // Связи с базой нет — не перебираем тысячи игроков по одному (каждый ждал бы таймаута): вся запись повторится позже
      if (!isDataError(e)) throw e;
      // Одна «битая» запись не должна мешать остальным: пишем по одному, плохие — в журнал (раньше вся пачка не сохранялась)
      for (let k = 0; k < u.length; k++) {
        try { await pool.query(SQL, [[u[k]], [d[k]]]); saved.set(u[k], d[k]); }
        catch (e2) { dbStat.lastError = `${new Date().toISOString()} игрок ${u[k]}: ${e2.message}`; console.error('[db] запись игрока', u[k], e2.message); }
      }
    }
  }
  const gone = full ? [...saved.keys()].filter((uid) => !(uid in players)) : [];
  if (gone.length) { await pool.query('DELETE FROM players WHERE uid = ANY($1::text[])', [gone]); gone.forEach((u) => saved.delete(u)); }
  dbStat.players = Object.keys(players).length;
}
// Ошибка в самих данных (класс 22 — неверное значение, 23 — ограничение) — а не обрыв связи или таймаут
const isDataError = (e) => /^2[23]/.test(String((e && e.code) || ''));
function schedule(ms = 1500) { if (!flushTm) flushTm = setTimeout(() => { flushTm = null; flushNow().catch((e) => console.error('[db]', e.message)); }, ms); }

function readFileJSON(name, fallback) {
  try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return fallback; }
}

function writeJSON(name, obj) {
  if (frozen) return; // идёт восстановление из бэкапа — игра больше ничего не пишет до перезапуска
  if (pool) { mem.set(name, obj); dirty.add(name); schedule(); return; }
  fs.mkdirSync(DIR, { recursive: true });
  const f = file(name), tmp = f + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, JSON.stringify(obj)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, f);
}

function writeText(name, text) {
  if (frozen) return;
  if (pool) { mem.set(name, text); dirty.add(name); schedule(); return; }
  fs.mkdirSync(DIR, { recursive: true });
  const f = file(name);
  fs.writeFileSync(f + '.tmp', text);
  fs.renameSync(f + '.tmp', f);
}

function readText(name) {
  if (pool && mem.has(name)) return mem.get(name);
  try { return fs.readFileSync(file(name), 'utf8'); } catch { return null; }
}

// Бэкапы файла name, от новых к старым
function backupsOf(name) {
  try {
    const pre = base(name) + '-';
    return fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith(pre) && f.endsWith('.json')).sort().reverse();
  } catch { return []; }
}

// Прочитать JSON. Нет файла или он испорчен — берём самый свежий читаемый бэкап; совсем ничего — fallback.
function readJSON(name, fallback) {
  if (pool) return mem.has(name) ? mem.get(name) : fallback;
  const f = file(name);
  if (fs.existsSync(f)) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {
      const bad = `${f}.corrupt-${Date.now()}`;
      try { fs.renameSync(f, bad); } catch { /* оставим как есть */ }
      console.error(`[store] ${name} не читается (${e.message}) — отложен в ${path.basename(bad)}, ищу бэкап`);
    }
  }
  for (const b of backupsOf(name)) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, b), 'utf8'));
      console.warn(`[store] ${name} восстановлен из бэкапа ${b}`);
      return data;
    } catch { /* этот бэкап тоже испорчен — пробуем старше */ }
  }
  return fallback;
}

const stamp = () => new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-'); // 2026-11-04_12-00

// Скопировать текущие файлы в backups/ и удалить лишние старые
function backup(names) {
  if (pool && !PERSISTENT_DISK) return; // с базой и без постоянного диска файлы-бэкапы бессмысленны (бэкапы делает сама база)
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const t = stamp();
  if (pool) for (const name of names) if (mem.has(name)) { try { fs.writeFileSync(file(name), JSON.stringify(mem.get(name))); } catch { /* диск недоступен */ } } // снимок базы — в файл для бэкапа
  for (const name of names) {
    if (!fs.existsSync(file(name))) continue;
    try {
      fs.copyFileSync(file(name), path.join(BACKUP_DIR, `${base(name)}-${t}.json`));
      for (const old of backupsOf(name).slice(KEEP)) fs.unlinkSync(path.join(BACKUP_DIR, old));
    } catch (e) { console.error('[store] бэкап', name, e.message); }
  }
  lastBackup = Date.now();
}

// Бэкап при запуске и затем по расписанию; beforeEach — сохранить свежие данные перед копированием
function startBackups(names, beforeEach) {
  const run = () => { try { if (beforeEach) beforeEach(); } catch (e) { console.error('[store]', e.message); } backup(names); };
  setTimeout(run, 30000); // через полминуты после старта — когда всё загружено
  setInterval(run, EVERY_MS).unref();
}


// ---------- Снимки всей игры (бэкапы) ----------
// Снимок — все документы (игроки, рынок, кланы, настройки…) одним сжатым JSON: { v: 1, at, docs: { 'players.json': {…}, … } }.
// С базой снимки лежат в самой базе (таблица snapshots): каждый час (хранятся 24), раз в сутки (14), ручные и «перед восстановлением» (по 10).
// Ежедневный снимок ещё и уходит администраторам в Telegram файлом (onDaily) — копия вне Railway, на случай если пропадёт сама база.
const zlib = require('zlib');
const { promisify } = require('util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const SNAP_KEEP = { hour: 24, day: 14, manual: 10, prerestore: 10 };
const snapStat = { last: 0, lastError: null, lastDaily: 0, count: 0 };

function allDocs() {
  if (pool) return Object.fromEntries([...mem.entries()]);
  const out = {};
  for (const name of fs.existsSync(DIR) ? fs.readdirSync(DIR) : []) {
    if (!/\.json$/.test(name) && !DOCS_TEXT.has(name)) continue;
    const v = DOCS_TEXT.has(name) ? readText(name) : readFileJSON(name, undefined);
    if (v !== undefined && v !== null) out[name] = v;
  }
  return out;
}
// Весь снимок сжатым буфером (для скачивания, Telegram и таблицы snapshots)
async function dump() {
  const docs = allDocs();
  // 23.12: тот же JSON, но игроки — по 100 с передышками и сразу в потоковое сжатие (раньше весь снимок одной строкой — игра замирала раз в час)
  const z = zlib.createGzip({ level: 6 }), out = [];
  z.on('data', (c) => out.push(c));
  const ended = new Promise((res, rej) => { z.on('end', res); z.on('error', rej); });
  let part = `{"v":1,"at":${JSON.stringify(new Date().toISOString())},"docs":{`;
  const flush = async () => { if (!z.write(part)) await new Promise((r) => z.once('drain', r)); part = ''; await yieldLoop(); };
  let first = true;
  for (const [name, v] of Object.entries(docs)) {
    part += `${first ? '' : ','}${JSON.stringify(name)}:`; first = false;
    if (name !== 'players.json' || !v || typeof v !== 'object') { part += JSON.stringify(v); await flush(); continue; }
    part += '{'; let f2 = true, n = 0;
    for (const [uid, pr] of Object.entries(v)) {
      const j = JSON.stringify(pr); if (j === undefined) continue;
      part += `${f2 ? '' : ','}${JSON.stringify(uid)}:${j}`; f2 = false;
      if (++n % 100 === 0) await flush();
    }
    part += '}';
  }
  part += '}}'; await flush(); z.end();
  await ended;
  const buf = Buffer.concat(out);
  return { buf, players: Object.keys(docs['players.json'] || {}).length };
}
async function snapshot(kind = 'hour') {
  if (!pool) return null;
  await flushNow();
  const { buf, players } = await dump();
  const r = await pool.query('INSERT INTO snapshots (kind, players, size, data) VALUES ($1, $2, $3, $4) RETURNING id, at', [kind, players, buf.length, buf]);
  await pool.query(`DELETE FROM snapshots WHERE kind = $1 AND id NOT IN (SELECT id FROM snapshots WHERE kind = $1 ORDER BY id DESC LIMIT $2)`, [kind, SNAP_KEEP[kind] || 10]);
  snapStat.last = Date.now();
  return { id: Number(r.rows[0].id), at: r.rows[0].at, size: buf.length, players, buf };
}
async function listSnapshots() {
  if (!pool) return [];
  const r = await pool.query('SELECT id, at, kind, players, size FROM snapshots ORDER BY id DESC LIMIT 100');
  snapStat.count = r.rows.length;
  return r.rows.map((x) => ({ id: Number(x.id), at: x.at, kind: x.kind, players: x.players, size: x.size }));
}
async function getSnapshot(id) {
  if (!pool) return null;
  const r = await pool.query('SELECT data FROM snapshots WHERE id = $1', [id]);
  return r.rows.length ? r.rows[0].data : null;
}
// Разобрать бэкап: сжатый снимок, несжатый снимок или старый файл «Скачать всё» ({ files: {…} })
async function parseBackup(buf) {
  let b = buf;
  if (b[0] === 0x1f && b[1] === 0x8b) b = await gunzip(b);
  const j = JSON.parse(b.toString('utf8'));
  const docs = j.docs || j.files || j;
  if (!docs || typeof docs !== 'object' || !docs['players.json'] || typeof docs['players.json'] !== 'object') throw new Error('в файле нет сохранений игроков (players.json)');
  for (const k of Object.keys(docs)) if (!/^[\w.-]+\.(json|txt)$/.test(k)) throw new Error('неожиданное имя в бэкапе: ' + k);
  return docs;
}
// Восстановить ВСЁ из бэкапа. Перед этим текущее состояние сохраняется снимком «prerestore» (можно откатить).
// После восстановления запись замораживается — сервер нужно перезапустить (admin делает это сам), чтобы игра загрузила данные заново.
async function restore(buf) {
  const docs = await parseBackup(buf);
  const n = Object.keys(docs['players.json']).length;
  if (pool) {
    try { await snapshot('prerestore'); } catch (e) { throw new Error('не удалось сохранить текущее состояние перед восстановлением: ' + e.message); }
    if (flushing) await flushing;
    frozen = true; clearTimeout(flushTm); flushTm = null;
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('DELETE FROM docs'); await c.query('DELETE FROM players');
      for (const [name, v] of Object.entries(docs)) {
        if (name === 'players.json') continue;
        await c.query('INSERT INTO docs (name, data) VALUES ($1, $2)', [name, JSON.stringify(DOCS_TEXT.has(name) ? { text: v } : v)]);
      }
      const ent = Object.entries(docs['players.json']);
      for (let i = 0; i < ent.length; i += 500) {
        const part = ent.slice(i, i + 500);
        await c.query('INSERT INTO players (uid, data) SELECT * FROM unnest($1::text[], $2::jsonb[])', [part.map((x) => x[0]), part.map((x) => JSON.stringify(x[1]))]);
      }
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); frozen = false; throw e; } finally { c.release(); }
  } else {
    backup(Object.keys(docs).filter((k) => k.endsWith('.json'))); // текущие файлы — в бэкапы
    for (const [name, v] of Object.entries(docs)) { if (DOCS_TEXT.has(name)) writeText(name, v); else writeJSON(name, v); }
    frozen = true;
  }
  console.log(`[store] восстановлено из бэкапа: документов ${Object.keys(docs).length}, игроков ${n}`);
  return { docs: Object.keys(docs).length, players: n };
}
// Каждый час — снимок в базу; раз в сутки (после 04:00 МСК) — ежедневный снимок + onDaily(buf) (отправка в Telegram)
function startSnapshots(beforeEach, onDaily) {
  const day = () => new Date(Date.now() + 3 * 36e5 - 4 * 36e5).toISOString().slice(0, 10); // «сутки» начинаются в 04:00 МСК
  let lastDay = null;
  const run = async () => {
    try { if (beforeEach) beforeEach(); } catch (e) { console.error('[store]', e.message); }
    try {
      const daily = lastDay !== day();
      if (pool) {
        if (!lastDay) { const r = await pool.query("SELECT at FROM snapshots WHERE kind = 'day' ORDER BY id DESC LIMIT 1"); if (r.rows.length && new Date(new Date(r.rows[0].at).getTime() + 3 * 36e5 - 4 * 36e5).toISOString().slice(0, 10) === day()) lastDay = day(); }
        const s = await snapshot(lastDay !== day() ? 'day' : 'hour');
        if (lastDay !== day()) { lastDay = day(); snapStat.lastDaily = Date.now(); if (onDaily) await onDaily(s.buf, s.players); }
      } else if (daily && onDaily) {
        const { buf, players } = await dump();
        lastDay = day(); snapStat.lastDaily = Date.now(); await onDaily(buf, players);
      }
      snapStat.lastError = null;
    } catch (e) { snapStat.lastError = `${new Date().toISOString()} ${e.message}`; console.error('[store] снимок', e.message); }
  };
  setTimeout(run, 60000);
  setInterval(run, 3600e3).unref();
}

function info() {
  if (pool) return { db: true, persistent: true, onRailway: ON_RAILWAY, snap: snapStat, players: dbStat.players, lastFlush: dbStat.lastFlush, pending: dirty.size + (flushing ? 1 : 0), flushMs: dbStat.flushMs, lastError: dbStat.lastError, dir: DIR, backups: backupsOf('players.json').length, keep: KEEP, everyMin: EVERY_MS / 60000, lastBackup };
  let sizeKb = 0;
  try { sizeKb = Math.round(fs.statSync(file('players.json')).size / 1024); } catch { /* нет файла */ }
  return { dbUrlSet: !!DB_URL, dbError: dbStat.initError, dir: DIR, persistent: PERSISTENT, onRailway: ON_RAILWAY, sizeKb, backups: backupsOf('players.json').length, keep: KEEP, everyMin: EVERY_MS / 60000, lastBackup };
}

if (!PERSISTENT) {
  console.warn('\n⚠️  [store] Railway без постоянного диска: сохранения игроков СОТРУТСЯ при следующем деплое!\n' +
    '   Подключите Volume к сервису (Settings → Volumes, путь /app/data) — см. README, раздел «Сохранения».\n');
} else console.log(`[store] данные: ${DIR}`);

module.exports = { touch, snapshot, listSnapshots, getSnapshot, restore, dump, startSnapshots, DIR, get PERSISTENT() { return PERSISTENT; }, file, readJSON, writeJSON, readText, writeText, backup, startBackups, info, init, flushNow, get db() { return !!pool; } };
