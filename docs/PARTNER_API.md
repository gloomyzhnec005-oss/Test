# Mystic Horizon — API для партнёров

Проверка задания «достигни уровня N в Mystic Horizon» по Telegram ID игрока.

## Запрос

```
GET https://test-production-327e.up.railway.app/api/partner/check?tg_id=<Telegram ID>&min_level=<уровень>
X-Api-Key: <ваш ключ>
```

| Параметр | Обязателен | Что это |
|---|---|---|
| `tg_id` | да | Telegram ID игрока (число) |
| `min_level` | нет | Какой уровень нужен для задания (1–1000, по умолчанию 1) |
| `X-Api-Key` | да | Ключ партнёра (заголовок). Можно и параметром `key=`, но заголовок надёжнее |

## Ответ

```json
{
  "ok": true,
  "tg_id": 123456789,
  "registered": true,
  "level": 12,
  "min_level": 10,
  "done": true,
  "registered_at": "2026-12-04T18:30:33.213Z",
  "from_partner": true
}
```

| Поле | Что значит |
|---|---|
| `registered` | Игрок зашёл в игру и выбрал героя |
| `level` | Самый высокий уровень героя на аккаунте (0, если не зарегистрирован) |
| `done` | `true`, если `level >= min_level`: задание выполнено |
| `registered_at` | Когда игрок впервые зашёл (UTC) |
| `from_partner` | Игрок пришёл по вашей ссылке (см. ниже) |

Ошибки: `401 bad_key` (неверный ключ), `400 bad_tg_id` (неверный ID), `429 rate_limit` (больше 600 запросов в минуту на ключ).

## Ссылка партнёра и свои метки

Основная ссылка:

```
https://t.me/MysticHorizonGameBot/play?startapp=<ваша метка>
```

Чтобы видеть, откуда пришли игроки (канал, бот, реклама), допишите после метки `utm_` и любое слово — регистрировать его не нужно:

```
https://t.me/MysticHorizonGameBot/play?startapp=<ваша метка>utm_kanal
https://t.me/MysticHorizonGameBot/play?startapp=<ваша метка>utm_reklama
```

Слово — латиница, цифры, `_` или `-`, до 40 символов (Telegram не пропускает в ссылке кириллицу, пробелы и точки). Регистр не важен.
Все такие игроки — ваши: в проверке `from_partner: true`, а поле `utm` покажет слово (`"kanal"`).

Метку (вида `p_xxxxxxxx`) выдаём вместе с ключом. Если игрок уже играл раньше, `from_partner` будет `false`: тогда можно засчитывать задание только новым игрокам, сравнив `registered_at` с датой начала акции.

## Статистика в боте

Напишите боту @MysticHorizonGameBot в личку (ваш Telegram ID должен быть у нас в настройках — бот подскажет ID, если доступа нет):

- `/stats` — все ваши метки коротко;
- `/stats utm_kanal` — подробно по одной метке: открыли игру, зарегистрировались, уровни 2/5/10, вернулись на следующий день, покупки;
- `/stats utm_kanal 2026-12-01 2026-12-31` — то же за даты (по Москве).

## Статистика по вашей ссылке

Страница для людей: `https://test-production-327e.up.railway.app/partner`. Введите ключ, при желании даты и уровни.

Тот же отчёт для программ:

```
GET https://test-production-327e.up.railway.app/api/partner/stats?from=2026-12-01&to=2026-12-31&levels=2,5,10&utm=kanal
X-Api-Key: <ваш ключ>
```

| Параметр | Обязателен | Что это |
|---|---|---|
| `from`, `to` | нет | Дни регистрации по Москве, `ГГГГ-ММ-ДД`. Без них — за всё время |
| `levels` | нет | До каких уровней считать игроков, через запятую (до 8 значений, по умолчанию `2,5,10,20`) |
| `utm` | нет | Только одна ваша метка (слово после `utm_`). Без него — все, плюс разбивка `by_utm` |

Ответ (числа пересчитываются раз в минуту):

```json
{
  "ok": true, "partner": "Название", "tag": "p_xxxxxxxx", "from": "2026-12-01", "to": null,
  "updated_at": "2026-12-20T12:24:37.785Z",
  "total": { "opened": 120, "registered": 95, "levels": { "2": 90, "5": 61, "10": 30 }, "d1": 40, "d1_base": 80, "payers": 4 },
  "days": [ { "date": "2026-12-20", "opened": 12, "registered": 10, "levels": { "2": 9, "5": 5, "10": 1 }, "d1": 0, "d1_base": 0, "payers": 0 } ]
}
```

| Поле | Что значит |
|---|---|
| `opened` | Открыли игру по вашей ссылке |
| `registered` | Из них выбрали героя |
| `levels` | Сколько из них дошли до каждого уровня (высший герой на аккаунте) |
| `d1` / `d1_base` | Сколько зашли на следующий день / сколько игроков уже можно проверить (вчера и раньше) |
| `payers` | Сколько сделали хотя бы одну покупку |
| `days` | То же по дням регистрации, новые сверху |
| `by_utm` | То же по каждой вашей метке |
| `utms` | Все ваши метки, по которым кто-то приходил |

Только числа — без имён, ID и сумм. Лимит общий с проверкой: 600 запросов в минуту на ключ.

## Открытые проверки заданий (без ключа)

Отвечают только `{"ok":true,"result":true}` или `{"ok":true,"result":false}`. Подходят для любой площадки заданий. Лимит — 120 запросов в минуту с одного адреса.

| Задание | Ссылка |
|---|---|
| Открыл игру | `https://test-production-327e.up.railway.app/api/open/opened?tg_user_id=<TG_ID>` |
| Провёл 1 бой (убил монстра) | `https://test-production-327e.up.railway.app/api/open/battle?tg_user_id=<TG_ID>` |
| Достиг уровня N | `https://test-production-327e.up.railway.app/api/open/level?level=5&tg_user_id=<TG_ID>` |

Уровень можно указать любой: `level=2`, `level=5`, `level=10` и т. д.

## Покупки за ⭐ (только с ключом)

```
GET https://test-production-327e.up.railway.app/api/partner/purchases?tg_id=<TG_ID>&stars=125&after_date=2026-11-22
X-Api-Key: <ваш ключ>
```

`stars` — сколько звёзд игрок должен потратить в сумме, `after_date` — считать покупки с этой даты (по Москве, можно не указывать). Ответ:

```json
{"ok":true,"tg_id":123,"stars_min":125,"after_date":"2026-11-22","done":true,"from_partner":true}
```

## Пример

```bash
curl -H "X-Api-Key: <ключ>" "https://test-production-327e.up.railway.app/api/partner/check?tg_id=123456789&min_level=10"
```

---

# Mystic Horizon — Partner API (English)

Checks the task "reach level N in Mystic Horizon" by the player's Telegram ID.

`GET https://test-production-327e.up.railway.app/api/partner/check?tg_id=<Telegram ID>&min_level=<level>` with header `X-Api-Key: <your key>`.

Response fields: `registered` (player entered the game and picked a hero), `level` (highest hero level on the account, 0 if not registered), `done` (`level >= min_level`), `registered_at` (first entry, UTC, ISO 8601), `from_partner` (player came through your link `https://t.me/MysticHorizonGameBot/play?startapp=<your tag>`).

Errors: `401 bad_key`, `400 bad_tg_id`, `429 rate_limit` (over 600 requests per minute per key).

No names or other personal data are returned.

Custom labels: append `utm_<word>` to your tag — `startapp=<your tag>utm_kanal` (Latin letters, digits, `_`, `-`, up to 40). Such players count as yours (`from_partner: true`, `utm: "kanal"`). Telegram bot @MysticHorizonGameBot: `/stats` lists your labels, `/stats utm_kanal [from] [to]` shows one label (your Telegram ID must be registered by us). The stats API takes `utm=kanal` and returns `by_utm`.

Stats for your link: open `https://test-production-327e.up.railway.app/partner` and enter your key, or call `GET /api/partner/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&levels=2,5,10` with the same `X-Api-Key` header. Dates are registration days in Moscow time (UTC+3), both optional. `total` and per-day `days[]` contain: `opened` (opened the game via your link), `registered` (picked a hero), `levels` (how many reached each level), `d1`/`d1_base` (came back the next day / players old enough to check), `payers` (made at least one purchase). Numbers only, refreshed once a minute.
