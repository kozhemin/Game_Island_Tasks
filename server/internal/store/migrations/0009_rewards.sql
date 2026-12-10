-- Этап 1 «Мои мечты»: каталог реальных наград, заявки ребёнка, главная мечта.
-- Бонусный журнал расширяется типами начисления и расхода (migration-safe, данные сохраняются).

CREATE TABLE rewards (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    description TEXT    NOT NULL DEFAULT '',
    type        TEXT    NOT NULL DEFAULT 'experience' CHECK (type IN ('experience', 'thing', 'digital', 'money', 'family', 'choice')),
    price_bonus INTEGER NOT NULL CHECK (price_bonus > 0),
    conditions  TEXT    NOT NULL DEFAULT '',
    icon        TEXT    NOT NULL DEFAULT '',
    enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE reward_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    reward_id    INTEGER NOT NULL REFERENCES rewards(id),
    title        TEXT    NOT NULL,
    type         TEXT    NOT NULL,
    conditions   TEXT    NOT NULL DEFAULT '',
    price_bonus  INTEGER NOT NULL CHECK (price_bonus > 0),
    status       TEXT    NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'scheduled', 'fulfilled', 'cancelled')),
    planned_date TEXT,
    comment      TEXT    NOT NULL DEFAULT '',
    op_id        TEXT    UNIQUE,
    requested_at TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_reward_requests_reward ON reward_requests(reward_id);
CREATE INDEX idx_reward_requests_status ON reward_requests(status);

CREATE TABLE child_dream (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    reward_id  INTEGER NOT NULL REFERENCES rewards(id),
    updated_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE bonus_ledger_new (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT    NOT NULL DEFAULT 'earn' CHECK (kind IN ('earn', 'spend')),
    amount     INTEGER NOT NULL CHECK (amount > 0),
    basis      TEXT    NOT NULL,
    op_id      TEXT,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO bonus_ledger_new (id, kind, amount, basis, op_id, created_at)
SELECT id, 'earn', amount, basis, op_id, created_at FROM bonus_ledger;

DROP TABLE bonus_ledger;

ALTER TABLE bonus_ledger_new RENAME TO bonus_ledger;

CREATE UNIQUE INDEX idx_bonus_ledger_op_id ON bonus_ledger(op_id) WHERE op_id IS NOT NULL;