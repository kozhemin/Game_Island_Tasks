package store

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var safeFileNamePattern = regexp.MustCompile(`^[A-Za-z0-9._-]+$`)

const sqliteMagic = "SQLite format 3\x00"

// TempFilePath возвращает путь внутри каталога данных для временного файла (экспорт/импорт).
func (s *Store) TempFilePath(name string) (string, error) {
	if !safeFileNamePattern.MatchString(name) {
		return "", fmt.Errorf("%w: недопустимое имя файла", ErrInvalidInput)
	}
	return filepath.Join(s.dataDir, name), nil
}

// CreateBackupFile делает консистентный снимок базы (VACUUM INTO) и возвращает путь к файлу.
// Вызывающий код обязан удалить файл после использования.
func (s *Store) CreateBackupFile(ctx context.Context, name string) (string, error) {
	target, err := s.TempFilePath(name)
	if err != nil {
		return "", err
	}
	if err := os.Remove(target); err != nil && !os.IsNotExist(err) {
		return "", err
	}
	escaped := strings.ReplaceAll(target, "'", "''")
	if _, err := s.db.ExecContext(ctx, "VACUUM INTO '"+escaped+"'"); err != nil {
		return "", fmt.Errorf("снимок базы: %w", err)
	}
	return target, nil
}

// ValidateBackupFile проверяет загруженный файл: сигнатура SQLite, целостность и наличие схемы игры.
func ValidateBackupFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if len(data) < len(sqliteMagic) || string(data[:len(sqliteMagic)]) != sqliteMagic {
		return fmt.Errorf("%w: файл не похож на базу SQLite", ErrInvalidInput)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return err
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	var integrity string
	if err := db.QueryRow("PRAGMA integrity_check").Scan(&integrity); err != nil {
		return fmt.Errorf("проверка целостности: %w", err)
	}
	if integrity != "ok" {
		return fmt.Errorf("%w: повреждённая база (%s)", ErrInvalidInput, integrity)
	}
	var tables int
	if err := db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'islands'").Scan(&tables); err != nil {
		return err
	}
	if tables == 0 {
		return fmt.Errorf("%w: в файле нет игры «Остров дел» (нет таблицы островов)", ErrInvalidInput)
	}
	return nil
}

// ReplaceDatabase заменяет рабочую базу файла srcPath: старая сохраняется как island.db.pre-import.bak,
// новая открывается и прогоняется через миграции. При неудаче прежняя база восстанавливается.
// Во время замены текущие запросы могут получить ошибку — клиент повторит их автоматически.
func (s *Store) ReplaceDatabase(srcPath string) error {
	dbPath := filepath.Join(s.dataDir, "island.db")
	bakPath := dbPath + ".pre-import.bak"

	old := s.db
	if err := old.Close(); err != nil {
		return fmt.Errorf("закрыть текущую базу: %w", err)
	}

	fail := func(stage string, err error) error {
		_ = os.Remove(dbPath)
		if rerr := os.Rename(bakPath, dbPath); rerr != nil {
			return fmt.Errorf("%s: %v; восстановление предыдущей базы не удалось: %w", stage, err, rerr)
		}
		restored, oerr := sql.Open("sqlite", dbPath)
		if oerr != nil {
			return fmt.Errorf("%s: %v; открытая база не восстановлена: %w", stage, err, oerr)
		}
		restored.SetMaxOpenConns(1)
		restored.SetMaxIdleConns(1)
		s.db = restored
		return fmt.Errorf("%s: %w", stage, err)
	}

	if err := os.Remove(bakPath); err != nil && !os.IsNotExist(err) {
		return fail("очистить резервную копию", err)
	}
	if err := os.Rename(dbPath, bakPath); err != nil {
		return fail("отложить текущую базу", err)
	}
	if err := copyFile(srcPath, dbPath); err != nil {
		return fail("копирование новой базы", err)
	}

	fresh, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return fail("открыть импортированную базу", err)
	}
	fresh.SetMaxOpenConns(1)
	fresh.SetMaxIdleConns(1)
	if err := fresh.Ping(); err != nil {
		fresh.Close()
		return fail("подключение к импортированной базе", err)
	}
	if err := migrate(fresh); err != nil {
		fresh.Close()
		return fail("миграции импортированной базы", err)
	}

	s.db = fresh
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
