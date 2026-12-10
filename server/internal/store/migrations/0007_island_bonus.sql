ALTER TABLE islands ADD COLUMN unlocked INTEGER NOT NULL DEFAULT 1 CHECK (unlocked IN (0, 1));

CREATE TABLE bonus_ledger (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    amount     INTEGER NOT NULL CHECK (amount > 0),
    basis      TEXT    NOT NULL,
    op_id      TEXT,
    created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX idx_bonus_ledger_op_id ON bonus_ledger(op_id) WHERE op_id IS NOT NULL;