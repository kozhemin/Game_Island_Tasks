package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

const (
	settingDevHeroUnlocked = "dev_hero_unlocked"
	maxDevGrantAmount      = 1_000_000
	maxDevOpIDRunes        = 64
)

// PreviewTask — задание шаблона для предпросмотра дня недели (без создания экземпляров).
type PreviewTask struct {
	Title     string `json:"title"`
	Reward    int    `json:"reward"`
	SortOrder int    `json:"sort_order"`
}

// FillIslandOutcome — результат демо-заполнения острова.
type FillIslandOutcome struct {
	Added          int    `json:"added"`
	BonusAwarded   bool   `json:"bonus_awarded,omitempty"`
	BonusAmount    int    `json:"bonus_amount,omitempty"`
	UnlockedIsland string `json:"unlocked_island,omitempty"`
}

func validateDevGrant(amount int, opID string) (int, string, error) {
	if amount <= 0 || amount > maxDevGrantAmount {
		return 0, "", fmt.Errorf("%w: сумма от 1 до %d", ErrInvalidInput, maxDevGrantAmount)
	}
	opID = strings.TrimSpace(opID)
	if opID == "" || len(opID) > maxDevOpIDRunes {
		return 0, "", fmt.Errorf("%w: идентификатор операции от 1 до %d символов", ErrInvalidInput, maxDevOpIDRunes)
	}
	return amount, opID, nil
}

// GrantCoins режим разработчика: начисление монет с записью в журнал операций кошелька.
// Повтор того же запроса (тот же op_id) идемпотентен: монеты не начисляются дважды.
func (s *Store) GrantCoins(ctx context.Context, amount int, opID string) error {
	amount, opID, err := validateDevGrant(amount, opID)
	if err != nil {
		return err
	}
	var existing int
	if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM wallet_operations WHERE op_id = ?", opID).Scan(&existing); err != nil {
		return err
	}
	if existing > 0 {
		return nil
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO wallet_operations (kind, amount, basis, op_id) VALUES ('earn', ?, 'Режим разработчика: начисление монет', ?)`,
		amount, opID)
	return err
}

// GrantBonuses режим разработчика: начисление бонусов с записью в журнал бонусов.
func (s *Store) GrantBonuses(ctx context.Context, amount int, opID string) error {
	amount, opID, err := validateDevGrant(amount, opID)
	if err != nil {
		return err
	}
	var existing int
	if err := s.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM bonus_ledger WHERE op_id = ?", opID).Scan(&existing); err != nil {
		return err
	}
	if existing > 0 {
		return nil
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO bonus_ledger (kind, amount, basis, op_id) VALUES ('earn', ?, 'Режим разработчика: начисление бонусов', ?)`,
		amount, opID)
	return err
}

// SetIslandUnlocked открывает или закрывает остров. Бонус за прохождение не начисляется:
// он выдаётся только реальным заполнением острова (идемпотентно по op_id острова).
func (s *Store) SetIslandUnlocked(ctx context.Context, islandID int64, unlocked bool) error {
	result, err := s.db.ExecContext(ctx, "UPDATE islands SET unlocked = ? WHERE id = ?", boolToInt(unlocked), islandID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}

// PreviewDayTasks возвращает включённые шаблоны заданий, которые попадают на указанный день недели.
// Экземпляры заданий не создаются — это только предпросмотр.
func (s *Store) PreviewDayTasks(ctx context.Context, weekday int) ([]PreviewTask, error) {
	if weekday < 1 || weekday > 7 {
		return nil, fmt.Errorf("%w: день недели должен быть от 1 (понедельник) до 7 (воскресенье)", ErrInvalidInput)
	}
	templates, err := s.enabledTemplates(ctx)
	if err != nil {
		return nil, err
	}
	tasks := make([]PreviewTask, 0, len(templates))
	for _, template := range templates {
		if !containsInt(template.days, weekday) {
			continue
		}
		tasks = append(tasks, PreviewTask{Title: template.title, Reward: template.reward, SortOrder: template.sortOrder})
	}
	return tasks, nil
}

func containsInt(values []int, value int) bool {
	for _, candidate := range values {
		if candidate == value {
			return true
		}
	}
	return false
}

// FillIsland режим разработчика: заполняет свободные места острова предметами каталога
// (бесплатно, без списания монет) и проверяет завершение острова через штатную логику бонуса.
func (s *Store) FillIsland(ctx context.Context, islandID int64) (FillIslandOutcome, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return FillIslandOutcome{}, err
	}
	defer tx.Rollback()

	var (
		slotCount int
		unlocked  int
	)
	err = tx.QueryRowContext(ctx, "SELECT slot_count, unlocked FROM islands WHERE id = ?", islandID).Scan(&slotCount, &unlocked)
	if errors.Is(err, sql.ErrNoRows) {
		return FillIslandOutcome{}, ErrNotFound
	}
	if err != nil {
		return FillIslandOutcome{}, err
	}
	if unlocked == 0 {
		return FillIslandOutcome{}, fmt.Errorf("%w: остров ещё закрыт — сначала откройте его", ErrInvalidInput)
	}

	rows, err := tx.QueryContext(ctx, "SELECT id FROM catalog_items WHERE island_id = ? ORDER BY price, id", islandID)
	if err != nil {
		return FillIslandOutcome{}, err
	}
	catalogIDs := make([]int64, 0)
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return FillIslandOutcome{}, err
		}
		catalogIDs = append(catalogIDs, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return FillIslandOutcome{}, err
	}
	if len(catalogIDs) == 0 {
		return FillIslandOutcome{}, fmt.Errorf("%w: в каталоге острова нет предметов", ErrInvalidInput)
	}

	occupied := make(map[int]bool, slotCount)
	slotRows, err := tx.QueryContext(ctx, "SELECT slot FROM child_items WHERE island_id = ? AND slot IS NOT NULL", islandID)
	if err != nil {
		return FillIslandOutcome{}, err
	}
	for slotRows.Next() {
		var slot int
		if err := slotRows.Scan(&slot); err != nil {
			slotRows.Close()
			return FillIslandOutcome{}, err
		}
		occupied[slot] = true
	}
	slotRows.Close()
	if err := slotRows.Err(); err != nil {
		return FillIslandOutcome{}, err
	}

	freeSlots := make([]int, 0, slotCount)
	for slot := SlotMin; slot <= slotCount; slot++ {
		if !occupied[slot] {
			freeSlots = append(freeSlots, slot)
		}
	}
	if len(freeSlots) == 0 {
		return FillIslandOutcome{}, fmt.Errorf("%w: все места острова уже заняты", ErrInvalidInput)
	}

	for index, slot := range freeSlots {
		if _, err := tx.ExecContext(ctx,
			"INSERT INTO child_items (catalog_id, island_id, slot) VALUES (?, ?, ?)",
			catalogIDs[index%len(catalogIDs)], islandID, slot); err != nil {
			return FillIslandOutcome{}, err
		}
	}

	outcome := FillIslandOutcome{Added: len(freeSlots)}
	completion, err := awardIslandCompletion(ctx, tx, islandID)
	if err != nil {
		return FillIslandOutcome{}, err
	}
	outcome.BonusAwarded = completion.BonusAwarded
	outcome.BonusAmount = completion.BonusAmount
	outcome.UnlockedIsland = completion.UnlockedIsland

	if err := tx.Commit(); err != nil {
		return FillIslandOutcome{}, err
	}
	return outcome, nil
}

// SetDevHeroUnlocked переключает принудительную открытость героя (обходит порог подтверждённых заданий).
func (s *Store) SetDevHeroUnlocked(ctx context.Context, unlocked bool) error {
	value := "0"
	if unlocked {
		value = "1"
	}
	return s.SetSetting(ctx, settingDevHeroUnlocked, value)
}

func (s *Store) devHeroUnlocked(ctx context.Context) (bool, error) {
	value, err := s.GetSetting(ctx, settingDevHeroUnlocked)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return value == "1", nil
}
