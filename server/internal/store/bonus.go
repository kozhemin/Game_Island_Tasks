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
}

func (s *Store) BonusBalance(ctx context.Context) (int, error) {
	var balance int
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(amount), 0) FROM bonus_ledger`).Scan(&balance)
	return balance, err
}

func awardIslandCompletion(ctx context.Context, tx *sql.Tx, islandID int64) (PlaceOutcome, error) {
	var (
		name      string
		sortOrder int
		slotCount int
		filled    int
	)
	err := tx.QueryRowContext(ctx, `
		SELECT i.name, i.sort_order, i.slot_count,
			(SELECT COUNT(*) FROM child_items ci WHERE ci.island_id = i.id AND ci.slot IS NOT NULL)
		FROM islands i WHERE i.id = ?`, islandID).Scan(&name, &sortOrder, &slotCount, &filled)
	if err != nil {
		return PlaceOutcome{}, err
	}
	if filled < slotCount {
		return PlaceOutcome{}, nil
	}

	result, err := tx.ExecContext(ctx,
		`INSERT OR IGNORE INTO bonus_ledger (amount, basis, op_id) VALUES (?, ?, ?)`,
		islandCompletionBonus, fmt.Sprintf("Остров «%s» полностью заставлен", name), fmt.Sprintf("island-full-%d", islandID))
	if err != nil {
		return PlaceOutcome{}, err
	}
	awarded, err := result.RowsAffected()
	if err != nil {
		return PlaceOutcome{}, err
	}
	if awarded == 0 {
		return PlaceOutcome{}, nil
	}

	outcome := PlaceOutcome{BonusAwarded: true, BonusAmount: islandCompletionBonus}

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
