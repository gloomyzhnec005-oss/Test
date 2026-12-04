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
