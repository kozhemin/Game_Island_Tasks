CREATE TABLE task_templates (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL,
    reward     INTEGER NOT NULL CHECK (reward >= 0),
    days       TEXT    NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    enabled    INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    task_group TEXT    NOT NULL DEFAULT 'morning' CHECK (task_group IN ('morning', 'evening')),
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE daily_tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id  INTEGER NOT NULL REFERENCES task_templates(id),
    task_date    TEXT    NOT NULL,
    title        TEXT    NOT NULL,
    reward       INTEGER NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'pending', 'confirmed')),
    comment      TEXT    NOT NULL DEFAULT '',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    submitted_at TEXT,
    confirmed_at TEXT,
    UNIQUE (template_id, task_date)
);

CREATE INDEX idx_daily_tasks_date ON daily_tasks(task_date);
CREATE INDEX idx_daily_tasks_status ON daily_tasks(status);

CREATE TABLE wallet_operations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT    NOT NULL CHECK (kind IN ('earn', 'spend')),
    amount     INTEGER NOT NULL CHECK (amount > 0),
    basis      TEXT    NOT NULL,
    op_id      TEXT,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX idx_wallet_operations_op_id ON wallet_operations(op_id) WHERE op_id IS NOT NULL;

CREATE TABLE catalog_items (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    name  TEXT    NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    kind  TEXT    NOT NULL
);

CREATE TABLE child_items (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id     INTEGER NOT NULL REFERENCES catalog_items(id),
    slot           INTEGER CHECK (slot BETWEEN 1 AND 12),
    purchase_op_id TEXT UNIQUE,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX idx_child_items_slot ON child_items(slot) WHERE slot IS NOT NULL;

INSERT INTO catalog_items (name, price, kind) VALUES
    ('Цветы', 20, 'flower'),
    ('Камень', 30, 'stone'),
    ('Пальма', 50, 'palm'),
    ('Скамейка', 70, 'bench'),
    ('Гамак', 100, 'hammock'),
    ('Домик', 150, 'house');

INSERT INTO task_templates (title, reward, days, sort_order) VALUES
    ('Умылся', 10, '1,2,3,4,5', 1),
    ('Почистил зубы', 10, '1,2,3,4,5', 2),
    ('Убрал за собой после завтрака', 10, '1,2,3,4,5', 3),
    ('Вовремя оделся и вышел в школу', 20, '1,2,3,4,5', 4);