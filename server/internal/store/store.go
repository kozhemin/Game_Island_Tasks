package store

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	_ "time/tzdata"

	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

var (
	ErrNotFound          = errors.New("не найдено")
	ErrInsufficientFunds = errors.New("недостаточно монет")
	ErrInsufficientBonus = errors.New("недостаточно бонусов")
	ErrSlotTaken         = errors.New("это место уже занято")
	ErrSlotOutOfRange    = errors.New("номер места вне диапазона острова")
	ErrWrongStatus       = errors.New("недопустимое состояние задания")
	ErrPastDate          = errors.New("задание за прошлый день отправить нельзя")
	ErrInvalidInput      = errors.New("неверные данные")
	ErrRewardDisabled    = errors.New("награда отключена родителем")
	ErrActiveRequest     = errors.New("по этой награде уже есть активная заявка")
	ErrHeroLocked        = errors.New("герой ещё не открыт")
)

const (
	StatusNew       = "new"
	StatusPending   = "pending"
	StatusConfirmed = "confirmed"

	RequestRequested = "requested"
	RequestScheduled = "scheduled"
	RequestFulfilled = "fulfilled"
	RequestCancelled = "cancelled"

	SlotMin = 1
)

type Store struct {
	db      *sql.DB
	dataDir string
}

func Open(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, fmt.Errorf("каталог данных: %w", err)
	}
	db, err := sql.Open("sqlite", filepath.Join(dataDir, "island.db"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("открыть базу: %w", err)
	}
	if err := migrate(db); err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db: db, dataDir: dataDir}, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func migrate(db *sql.DB) error {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
		version    INTEGER PRIMARY KEY,
		applied_at TEXT NOT NULL DEFAULT (datetime('now'))
	)`); err != nil {
		return err
	}

	entries, err := fs.ReadDir(migrationsFS, "migrations")
	if err != nil {
		return err
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			names = append(names, entry.Name())
		}
	}
	sort.Strings(names)

	for _, name := range names {
		version, err := strconv.Atoi(strings.SplitN(name, "_", 2)[0])
		if err != nil {
			return fmt.Errorf("имя миграции %q: %w", name, err)
		}
		var applied int
		if err := db.QueryRow("SELECT COUNT(*) FROM schema_migrations WHERE version = ?", version).Scan(&applied); err != nil {
			return err
		}
		if applied > 0 {
			continue
		}
		content, err := fs.ReadFile(migrationsFS, "migrations/"+name)
		if err != nil {
			return err
		}
		tx, err := db.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(string(content)); err != nil {
			tx.Rollback()
			return fmt.Errorf("миграция %s: %w", name, err)
		}
		if _, err := tx.Exec("INSERT INTO schema_migrations (version) VALUES (?)", version); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}
