package store

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
)

const (
	settingIslandBonus = "island_bonus_amount"
	maxIslandBonus     = 1_000_000
)

type queryEx interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func (s *Store) GetSetting(ctx context.Context, key string) (string, error) {
	var value string
	err := s.db.QueryRowContext(ctx, "SELECT value FROM settings WHERE key = ?", key).Scan(&value)
	if err != nil {
		return "", err
	}
	return value, nil
}

func (s *Store) SetSetting(ctx context.Context, key, value string) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
		key, value)
	return err
}

// IslandBonusAmount возвращает настроенное количество бонусов за полностью заставленный остров.
// Если настройка отсутствует или некорректна, используется значение по умолчанию.
func (s *Store) IslandBonusAmount(ctx context.Context) (int, error) {
	value, err := s.GetSetting(ctx, settingIslandBonus)
	if err != nil {
		return islandCompletionBonus, nil
	}
	amount, convErr := strconv.Atoi(value)
	if convErr != nil || amount <= 0 || amount > maxIslandBonus {
		return islandCompletionBonus, nil
	}
	return amount, nil
}

func (s *Store) SetIslandBonusAmount(ctx context.Context, amount int) error {
	if amount <= 0 || amount > maxIslandBonus {
		return fmt.Errorf("%w: бонус за остров должен быть от 1 до %d", ErrInvalidInput, maxIslandBonus)
	}
	return s.SetSetting(ctx, settingIslandBonus, strconv.Itoa(amount))
}

func islandBonusAmountTx(ctx context.Context, tx queryEx) (int, error) {
	var value string
	err := tx.QueryRowContext(ctx, "SELECT value FROM settings WHERE key = ?", settingIslandBonus).Scan(&value)
	if err != nil {
		return islandCompletionBonus, nil
	}
	amount, convErr := strconv.Atoi(value)
	if convErr != nil || amount <= 0 || amount > maxIslandBonus {
		return islandCompletionBonus, nil
	}
	return amount, nil
}
