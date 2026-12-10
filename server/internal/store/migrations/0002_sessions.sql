CREATE TABLE sessions (
    token      TEXT    PRIMARY KEY,
    role       TEXT    NOT NULL CHECK (role IN ('parent', 'child')),
    login      TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT    NOT NULL
);