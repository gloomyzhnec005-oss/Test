// Запуск сервера: сначала хранилище (с DATABASE_URL — загрузка из Postgres), потом игра.
// При остановке (деплой, перезапуск на Railway) — дописать в базу всё несохранённое и только потом выйти.
require('dotenv').config({ quiet: true });
const store = require('./store');
global.__booted = true;

store.init().then(() => {
  delete require.cache[require.resolve('./index')]; // если первым запустили index.js — он ждал базу и вернулся пустым
  require('./index');
  require('./watchdog')(); // зависание игрового цикла дольше 60 с — стек в журнал и перезапуск (server/watchdog.js)
}).catch((e) => {
  console.error(e.message || e);
  process.exit(1); // база недоступна — Railway перезапустит сервер; без базы не стартуем, чтобы не разойтись с ней
});

let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    try {
      if (global.__notifyRestart) { global.__notifyRestart(); await new Promise((r) => setTimeout(r, 400)); } // тихая выкладка: игроки видят «обновление», а не обрыв (0,4 с — чтобы сообщение ушло)
      if (global.__saveAll) global.__saveAll(); // свежие данные из памяти игры — в хранилище
      // Не дольше 25 с: если база не отвечает, Railway всё равно убьёт процесс — пусть хотя бы в журнале будет причина
      const r = await Promise.race([store.flushNow(true).then(() => 'ok'), new Promise((res) => setTimeout(() => res('timeout'), 25e3))]);
      console.log(r === 'ok' ? '[store] данные сохранены перед остановкой' : '[store] база не ответила за 25 с — часть свежих данных не сохранена');
    } catch (e) { console.error('[store] сохранение при остановке', e.message); }
    process.exit(0);
  });
}
