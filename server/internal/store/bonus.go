package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

const islandCompletionBonus = 500

type PlaceOutcome struct {
	BonusAwarded   bool   `json:"bonus_awarded,omitempty"`
	BonusAmount    int    `json:"bonus_amount,omitempty"`
	UnlockedIsland string `json:"unlocked_island,omitempty"`
	// Остров заполнен, но бонус не начислен: не хватает РАЗНЫХ предметов (защита от «острова из одних цветочков»).
	IslandFull        bool `json:"island_full,omitempty"`
	DifferentKinds    int  `json:"different_kinds,omitempty"`
	RequiredDifferent int  `json:"required_different,omitempty"`
}

// Минимум РАЗНЫХ предметов на острове для бонуса за прохождение.
// Если в каталоге острова меньше предметов, порог равен числу предметов каталога.
const islandRequiredDifferentKinds = 5

type BonusEntry struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind"`
	Amount    int    `json:"amount"`
	Basis     string `json:"basis"`
	CreatedAt string `json:"created_at"`
}

// BonusSummary — показатели мотивационных бонусов, вычисляемые только из журналов и активных заявок.
type BonusSummary struct {
	Earned    int `json:"earned"`
	Spent     int `json:"spent"`
	Reserved  int `json:"reserved"`
	Available int `json:"available"`
}

const bonusLedgerSumsQuery = `
	SELECT
		(SELECT COALESCE(SUM(amount), 0) FROM bonus_ledger WHERE kind = 'earn'),
		(SELECT COALESCE(SUM(amount), 0) FROM bonus_ledger WHERE kind = 'spend')`

const activeRequestsReserveQuery = `SELECT COALESCE(SUM(price_bonus), 0) FROM reward_requests WHERE status IN ('requested', 'scheduled')`

func (s *Store) BonusSummary(ctx context.Context) (BonusSummary, error) {
	var earned, spent, reserved int
	if err := s.db.QueryRowContext(ctx, bonusLedgerSumsQuery).Scan(&earned, &spent); err != nil {
		return BonusSummary{}, err
	}
	if err := s.db.QueryRowContext(ctx, activeRequestsReserveQuery).Scan(&reserved); err != nil {
		return BonusSummary{}, err
	}
	available := earned - spent - reserved
	if available < 0 {
		available = 0
	}
	return BonusSummary{Earned: earned, Spent: spent, Reserved: reserved, Available: available}, nil
}

func (s *Store) bonusSummaryTx(ctx context.Context, tx *sql.Tx) (BonusSummary, error) {
	var earned, spent, reserved int
	if err := tx.QueryRowContext(ctx, bonusLedgerSumsQuery).Scan(&earned, &spent); err != nil {
		return BonusSummary{}, err
	}
	if err := tx.QueryRowContext(ctx, activeRequestsReserveQuery).Scan(&reserved); err != nil {
		return BonusSummary{}, err
	}
	available := earned - spent - reserved
	if available < 0 {
		available = 0
	}
	return BonusSummary{Earned: earned, Spent: spent, Reserved: reserved, Available: available}, nil
}

// BonusBalance возвращает доступный остаток бонусов: начисления минус траты минус резерв активных заявок.
func (s *Store) BonusBalance(ctx context.Context) (int, error) {
	summary, err := s.BonusSummary(ctx)
	if err != nil {
		return 0, err
	}
	return summary.Available, nil
}

func (s *Store) ListBonusEntries(ctx context.Context) ([]BonusEntry, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, kind, amount, basis, created_at FROM bonus_ledger ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	entries := make([]BonusEntry, 0)
	for rows.Next() {
		var entry BonusEntry
		if err := rows.Scan(&entry.ID, &entry.Kind, &entry.Amount, &entry.Basis, &entry.CreatedAt); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

func awardIslandCompletion(ctx context.Context, tx *sql.Tx, islandID int64) (PlaceOutcome, error) {
	var (
		name         string
		sortOrder    int
		slotCount    int
		filled       int
		distinctKind int
		catalogCount int
	)
	err := tx.QueryRowContext(ctx, `
		SELECT i.name, i.sort_order, i.slot_count,
			(SELECT COUNT(*) FROM child_items ci WHERE ci.island_id = i.id AND ci.slot IS NOT NULL),
			(SELECT COUNT(DISTINCT c.kind) FROM child_items ci
				JOIN catalog_items c ON c.id = ci.catalog_id
				WHERE ci.island_id = i.id AND ci.slot IS NOT NULL),
			(SELECT COUNT(*) FROM catalog_items WHERE island_id = i.id)
		FROM islands i WHERE i.id = ?`, islandID).Scan(&name, &sortOrder, &slotCount, &filled, &distinctKind, &catalogCount)
	if err != nil {
		return PlaceOutcome{}, err
	}

	required := islandRequiredDifferentKinds
	if catalogCount < required {
		required = catalogCount
	}
	if catalogCount == 0 {
		required = 1
	}
	outcome := PlaceOutcome{
		IslandFull:        filled >= slotCount,
		DifferentKinds:    distinctKind,
		RequiredDifferent: required,
	}
	// Защита от хитрости: все места заняты, но остров однообразный (например, весь из камней) —
	// бонус не начисляется, пока ребёнок не поставит разные предметы.
	if filled < slotCount || distinctKind < required {
		return outcome, nil
	}

	bonusAmount, err := islandBonusAmountTx(ctx, tx)
	if err != nil {
		return PlaceOutcome{}, err
	}

	result, err := tx.ExecContext(ctx,
		`INSERT OR IGNORE INTO bonus_ledger (kind, amount, basis, op_id) VALUES ('earn', ?, ?, ?)`,
		bonusAmount, fmt.Sprintf("Остров «%s» полностью заставлен", name), fmt.Sprintf("island-full-%d", islandID))
	if err != nil {
		return PlaceOutcome{}, err
	}
	awarded, err := result.RowsAffected()
	if err != nil {
		return PlaceOutcome{}, err
	}
	if awarded == 0 {
		return outcome, nil
	}

	outcome.BonusAwarded = true
	outcome.BonusAmount = bonusAmount

	var unlockedName string
	err = tx.QueryRowContext(ctx, `
		SELECT name FROM islands
		WHERE enabled = 1 AND unlocked = 0 AND sort_order > ?
		ORDER BY sort_order, id LIMIT 1`, sortOrder).Scan(&unlockedName)
	if errors.Is(err, sql.ErrNoRows) {
		return outcome, nil
	}
	if err != nil {
		return PlaceOutcome{}, err
	}
	outcome.UnlockedIsland = unlockedName

	if _, err := tx.ExecContext(ctx, `
		UPDATE islands SET unlocked = 1
		WHERE id = (
			SELECT id FROM islands
			WHERE enabled = 1 AND unlocked = 0 AND sort_order > ?
			ORDER BY sort_order, id LIMIT 1
		)`, sortOrder); err != nil {
		return PlaceOutcome{}, err
	}
	return outcome, nil
}
