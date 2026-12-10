CREATE TABLE islands (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    key        TEXT    NOT NULL UNIQUE,
    name       TEXT    NOT NULL,
    theme      TEXT    NOT NULL DEFAULT 'tropical',
    slot_count INTEGER NOT NULL CHECK (slot_count >= 1),
    sort_order INTEGER NOT NULL DEFAULT 0,
    enabled    INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1))
);

INSERT INTO islands (key, name, theme, slot_count, sort_order) VALUES
    ('main', 'Главный остров', 'tropical', 16, 1);

CREATE TABLE child_items_new (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id     INTEGER NOT NULL REFERENCES catalog_items(id),
    island_id      INTEGER NOT NULL DEFAULT 1 REFERENCES islands(id),
    slot           INTEGER CHECK (slot IS NULL OR (slot >= 1 AND slot <= 999)),
    purchase_op_id TEXT UNIQUE,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO child_items_new (id, catalog_id, island_id, slot, purchase_op_id, created_at)
SELECT id, catalog_id, 1, slot, purchase_op_id, created_at FROM child_items;

DROP TABLE child_items;

ALTER TABLE child_items_new RENAME TO child_items;

CREATE UNIQUE INDEX idx_child_items_island_slot ON child_items(island_id, slot) WHERE slot IS NOT NULL;

UPDATE task_templates SET reward = 8
WHERE title IN ('Умылся', 'Почистил зубы', 'Убрал за собой после завтрака');

UPDATE task_templates SET reward = 16
WHERE title = 'Вовремя оделся и вышел в школу';

UPDATE daily_tasks SET reward = 8
WHERE status = 'new' AND template_id IN (
    SELECT id FROM task_templates WHERE title IN ('Умылся', 'Почистил зубы', 'Убрал за собой после завтрака'));

UPDATE daily_tasks SET reward = 16
WHERE status = 'new' AND template_id IN (
    SELECT id FROM task_templates WHERE title = 'Вовремя оделся и вышел в школу');