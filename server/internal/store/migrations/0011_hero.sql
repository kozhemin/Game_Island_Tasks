-- Этап 2 «Герой и первая лодка»: профиль героя (имя, внешность, последний выбранный остров).
-- Разблокировки героя и лодки не хранятся счётчиками: они выводятся из истории
-- (число подтверждённых заданий и запись island-full-{id} в журнале бонусов),
-- поэтому существующие игроки получают доступ без сброса прогресса.

CREATE TABLE hero_profile (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    name           TEXT    NOT NULL DEFAULT '',
    appearance     TEXT    NOT NULL DEFAULT '',
    last_island_id INTEGER REFERENCES islands(id),
    updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);