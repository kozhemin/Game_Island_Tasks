package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	HeroRequiredConfirmations = 3
	maxHeroNameRunes          = 24
	maxHeroAppearanceRunes    = 32
)

// HeroStatus — состояние героя для клиента: разблокировки выводятся из истории, профиль хранится в hero_profile.
type HeroStatus struct {
	Unlocked              bool   `json:"unlocked"`
	ConfirmedCount        int    `json:"confirmed_count"`
	RequiredConfirmations int    `json:"required_confirmations"`
	HasProfile            bool   `json:"has_profile"`
	Name                  string `json:"name"`
	Appearance            string `json:"appearance"`
	BoatUnlocked          bool   `json:"boat_unlocked"`
	LastIslandID          int64  `json:"last_island_id"`
	UpdatedAt             string `json:"updated_at,omitempty"`
}

func (s *Store) GetHeroStatus(ctx context.Context) (HeroStatus, error) {
	status := HeroStatus{RequiredConfirmations: HeroRequiredConfirmations}

	err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM daily_tasks WHERE status = 'confirmed'").Scan(&status.ConfirmedCount)
	if err != nil {
		return HeroStatus{}, err
	}
	status.Unlocked = status.ConfirmedCount >= HeroRequiredConfirmations
	if !status.Unlocked {
		// Режим разработчика может открыть героя принудительно, минуя порог подтверждений.
		override, err := s.devHeroUnlocked(ctx)
		if err != nil {
			return HeroStatus{}, err
		}
		status.Unlocked = override
	}

	var mainIslandID int64
	err = s.db.QueryRowContext(ctx, "SELECT id FROM islands WHERE key = 'main' ORDER BY id LIMIT 1").Scan(&mainIslandID)
	if err == nil {
		var completed int
		err = s.db.QueryRowContext(ctx,
			"SELECT COUNT(*) FROM bonus_ledger WHERE op_id = ?", fmt.Sprintf("island-full-%d", mainIslandID)).Scan(&completed)
		if err != nil {
			return HeroStatus{}, err
		}
		status.BoatUnlocked = completed > 0
	} else if !errors.Is(err, sql.ErrNoRows) {
		return HeroStatus{}, err
	}

	var (
		name         string
		appearance   string
		lastIslandID sql.NullInt64
		updatedAt    string
	)
	err = s.db.QueryRowContext(ctx,
		"SELECT name, appearance, last_island_id, updated_at FROM hero_profile WHERE id = 1").Scan(&name, &appearance, &lastIslandID, &updatedAt)
	if err == nil {
		status.HasProfile = name != "" && appearance != ""
		status.Name = name
		status.Appearance = appearance
		status.UpdatedAt = updatedAt
		if lastIslandID.Valid {
			status.LastIslandID = lastIslandID.Int64
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return HeroStatus{}, err
	}
	return status, nil
}

// SaveHero задаёт имя и внешность героя; доступен только после разблокировки.
// Имя хранится как есть (обрезка по краям и лимит символов), разметка отображается клиентом как текст.
func (s *Store) SaveHero(ctx context.Context, name, appearance string) (HeroStatus, error) {
	status, err := s.GetHeroStatus(ctx)
	if err != nil {
		return HeroStatus{}, err
	}
	if !status.Unlocked {
		return HeroStatus{}, fmt.Errorf("%w: он появится после %d подтверждённых заданий (сейчас %d)", ErrHeroLocked, HeroRequiredConfirmations, status.ConfirmedCount)
	}

	name = strings.TrimSpace(name)
	appearance = strings.TrimSpace(appearance)
	if utf8.RuneCountInString(name) == 0 || utf8.RuneCountInString(name) > maxHeroNameRunes {
		return HeroStatus{}, fmt.Errorf("%w: имя от 1 до %d символов", ErrInvalidInput, maxHeroNameRunes)
	}
	if utf8.RuneCountInString(appearance) == 0 || utf8.RuneCountInString(appearance) > maxHeroAppearanceRunes {
		return HeroStatus{}, fmt.Errorf("%w: выберите внешность", ErrInvalidInput)
	}

	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO hero_profile (id, name, appearance, updated_at) VALUES (1, ?, ?, datetime('now'))
		 ON CONFLICT(id) DO UPDATE SET name = excluded.name, appearance = excluded.appearance, updated_at = datetime('now')`,
		name, appearance); err != nil {
		return HeroStatus{}, err
	}
	return s.GetHeroStatus(ctx)
}

// SetHeroLastIsland запоминает выбранный ребёнком остров (только открытые и включённые).
func (s *Store) SetHeroLastIsland(ctx context.Context, islandID int64) error {
	var count int
	err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM islands WHERE id = ? AND enabled = 1 AND unlocked = 1", islandID).Scan(&count)
	if err != nil {
		return err
	}
	if count == 0 {
		return ErrNotFound
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO hero_profile (id, name, appearance, last_island_id, updated_at) VALUES (1, '', '', ?, datetime('now'))
		 ON CONFLICT(id) DO UPDATE SET last_island_id = excluded.last_island_id, updated_at = datetime('now')`,
		islandID); err != nil {
		return err
	}
	return nil
}
