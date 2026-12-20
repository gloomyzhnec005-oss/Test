# Mystic Horizon — API для партнёров

Проверка задания «достигни уровня N в Mystic Horizon» по Telegram ID игрока.

## Запрос

```
GET https://<адрес игры>/api/partner/check?tg_id=<Telegram ID>&min_level=<уровень>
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

## Ссылка партнёра

Чтобы видеть, кто пришёл именно от вас, давайте игрокам ссылку на игру с меткой:

```
https://t.me/<бот игры>/<приложение>?startapp=<ваша метка>
```

Метку (вида `p_xxxxxxxx`) выдаём вместе с ключом. Если игрок уже играл раньше, `from_partner` будет `false`: тогда можно засчитывать задание только новым игрокам, сравнив `registered_at` с датой начала акции.

## Статистика по вашей ссылке

Страница для людей: `https://<адрес игры>/partner`. Введите ключ, при желании даты и уровни.

Тот же отчёт для программ:

```
GET https://<адрес игры>/api/partner/stats?from=2026-12-01&to=2026-12-31&levels=2,5,10
X-Api-Key: <ваш ключ>
```

| Параметр | Обязателен | Что это |
|---|---|---|
| `from`, `to` | нет | Дни регистрации по Москве, `ГГГГ-ММ-ДД`. Без них — за всё время |
| `levels` | нет | До каких уровней считать игроков, через запятую (до 8 значений, по умолчанию `2,5,10,20`) |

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

Только числа — без имён, ID и сумм. Лимит общий с проверкой: 600 запросов в минуту на ключ.

## Пример

```bash
curl -H "X-Api-Key: <ключ>" "https://<адрес игры>/api/partner/check?tg_id=123456789&min_level=10"
```

---

# Mystic Horizon — Partner API (English)

Checks the task "reach level N in Mystic Horizon" by the player's Telegram ID.

`GET https://<game host>/api/partner/check?tg_id=<Telegram ID>&min_level=<level>` with header `X-Api-Key: <your key>`.

Response fields: `registered` (player entered the game and picked a hero), `level` (highest hero level on the account, 0 if not registered), `done` (`level >= min_level`), `registered_at` (first entry, UTC, ISO 8601), `from_partner` (player came through your link `https://t.me/<game bot>/<app>?startapp=<your tag>`).

Errors: `401 bad_key`, `400 bad_tg_id`, `429 rate_limit` (over 600 requests per minute per key).

No names or other personal data are returned.

Stats for your link: open `https://<game host>/partner` and enter your key, or call `GET /api/partner/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&levels=2,5,10` with the same `X-Api-Key` header. Dates are registration days in Moscow time (UTC+3), both optional. `total` and per-day `days[]` contain: `opened` (opened the game via your link), `registered` (picked a hero), `levels` (how many reached each level), `d1`/`d1_base` (came back the next day / players old enough to check), `payers` (made at least one purchase). Numbers only, refreshed once a minute.
