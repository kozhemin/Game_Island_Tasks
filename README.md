# Остров дел

Семейная браузерная игра для iPad: ребёнок выполняет ежедневные задания, родитель подтверждает выполнение, ребёнок получает монеты и покупает предметы для своего острова. Разворачивается как локальный add-on для Home Assistant OS.

ТЗ — [Roadmap.txt](Roadmap.txt).

## Текущий статус

Этап 3: сцена острова на Phaser — вода, остров и 16 фиксированных мест, предметы рисуются кодом (без внешних ассетов), выбор предмета → тап по месту, анимации установки и начисления монет. Остров хранится как данные (тема, число мест, свой каталог и инвентарь), поэтому новые острова с другой тематикой добавляются записью в БД без переписывания логики. Полностью заставленный остров даёт одноразовый накопительный бонус +500 и открывает следующий остров; бонусы пока не тратятся. Магазин, инвентарь и родительский кабинет — HTML/CSS. Этап 4 (упаковка для HA OS) — после подтверждения готовности.

## Локальный запуск

Нужен только Docker.

```bash
./start.sh             # соберёт образ и запустит контейнер: http://localhost:8099
```

или вручную:

```bash
cp .env.example .env   # пары логин/пароль — поправьте под себя
make docker-build
make docker-run
```

Данные игры хранятся в каталоге `./data` (монтируется в контейнер) и переживают перезапуск.

## Команды разработки

| Команда | Что делает |
|---|---|
| `make docker-build` | собрать Docker-образ |
| `make docker-run` | запустить контейнер (порт 8099, том `./data`) |
| `make reset` | полный сброс: удалить `./data` (задания, баланс, предметы, сессии), пересоздать каталог и шаблоны, перезапустить контейнер |
| `make test` | Go-тесты (деньги, идемпотентность, генерация заданий, роли) |
| `make dev-server` | сервер локально через `go run` (нужен Go) |
| `make dev-client` | клиент с hot-reload (нужен Node.js) |
| `make build` | локальная сборка в `bin/server` (нужны Node.js и Go) |

## API сервера (этап 1)

Вход возвращает HttpOnly-cookie сессии:

```bash
curl -c cookies.txt -X POST http://localhost:8099/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"login":"child","password":"child123"}'

curl -b cookies.txt http://localhost:8099/api/tasks/today
```

- Общий: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/wallet`, `GET /api/shop/catalog` (опционально `?island_id=` — каталог конкретного острова)
- Ребёнок: `GET /api/tasks/today`, `POST /api/tasks/{id}/submit`, `POST /api/shop/purchase` (`{catalog_item_id, op_id}`), `GET /api/islands`, `GET /api/items`, `POST /api/items/{id}/place` (`{slot}`), `POST /api/items/{id}/stash`
- Родитель: `GET /api/parent/tasks/pending`, `POST /api/parent/tasks/{id}/confirm`, `POST /api/parent/tasks/{id}/reject` (`{comment}`), `GET /api/parent/history`, `GET/POST /api/parent/templates`, `PUT /api/parent/templates/{id}`

## Структура

- `server/` — сервер Go: HTTP API и встроенная сборка клиента
- `client/` — клиент: TypeScript, Vite (сцена Phaser — этап 3)
- `Dockerfile` — multi-stage сборка: node (клиент) → golang (сервер) → alpine (рантайм)
- `.env.example` — пары логин/пароль и порт