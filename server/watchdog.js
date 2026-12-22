// Сторож зависания: если игровой цикл занят больше 60 с подряд (бесконечный цикл, тяжёлая операция) — игра для всех
// стоит, а сам процесс жив, и Railway его не перезапускает (так было 13.12: процессор на 100%, сеть — ноль, нужен ручной рестарт).
// Отдельный поток (worker) раз в 5 с смотрит на «пульс» основного; при зависании пишет в журнал, ГДЕ стоит код (стек JS,
// без переменных окружения и данных игроков), и завершает процесс — Railway поднимает сервер заново, данные — из базы.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const LIMIT_MS = +process.env.HANG_LIMIT_S * 1000 || 60e3;

if (isMainThread) {
  module.exports = function startWatchdog() {
    const beat = new Int32Array(new SharedArrayBuffer(4)); // секунды с запуска — пишет основной поток
    const t0 = Date.now();
    const tick = () => Atomics.store(beat, 0, Math.floor((Date.now() - t0) / 1000));
    tick();
    setInterval(tick, 1000).unref();
    const w = new Worker(__filename, { workerData: { beat, t0, limit: LIMIT_MS } });
    w.on('error', (e) => console.error('[watchdog] поток сторожа упал:', e.message));
    w.unref();
  };
} else {
  const { beat, t0, limit } = workerData;
  const inspector = require('inspector'), fs = require('fs');
  // console в потоке-стороже идёт через основной поток — а он завис; пишем прямо в stderr
  const log = (t) => { try { fs.writeSync(2, t + '\n'); } catch { /* журнал недоступен */ } };
  let fired = false;
  // Стек основного потока: подключаемся к нему отладчиком и ставим на паузу — пауза срабатывает даже внутри бесконечного цикла
  function mainStack(cb) {
    let done = false;
    const finish = (s) => { if (!done) { done = true; cb(s); } };
    setTimeout(() => finish('(стек не получен за 5 с)'), 5000);
    try {
      const s = new inspector.Session();
      s.connectToMainThread();
      // 22.12: у кадров стека url бывает пустым — берём имя файла по scriptId из Debugger.scriptParsed
      const urls = new Map();
      s.on('Debugger.scriptParsed', (m) => { if (m.params.url) urls.set(m.params.scriptId, m.params.url); });
      s.on('Debugger.paused', (m) => {
        const file = (f) => (f.url || urls.get(f.location.scriptId) || `script#${f.location.scriptId}`).replace(/^.*\/app\//, '').replace(/^file:\/\//, '').replace(/^.*\/node_modules\//, 'nm/');
        const fr = (m.params.callFrames || []).slice(0, 25).map((f) => `  at ${f.functionName || '(анонимная)'} (${file(f)}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1})`);
        finish(fr.join('\n') || '(пустой стек)');
      });
      s.post('Debugger.enable', () => s.post('Debugger.pause'));
    } catch (e) { finish(`(отладчик недоступен: ${e.message})`); }
  }
  setInterval(() => {
    if (fired) return;
    const lag = Date.now() - (t0 + Atomics.load(beat, 0) * 1000);
    if (lag < limit) return;
    fired = true;
    log(`[watchdog] игровой цикл не отвечает ${Math.round(lag / 1000)} с — сервер завис. Где стоит код:`);
    mainStack((st) => {
      log(st);
      log('[watchdog] перезапускаю процесс — Railway поднимет сервер заново');
      setTimeout(() => process.kill(process.pid, 'SIGKILL'), 1000);
    });
  }, 5000);
}
