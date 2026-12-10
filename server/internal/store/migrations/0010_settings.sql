-- Настраиваемые параметры семьи (этап 1.1): количество бонусов за прохождение острова.
CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT INTO settings (key, value) VALUES ('island_bonus_amount', '500');