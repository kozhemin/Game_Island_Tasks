package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

type CatalogItem struct {
	ID       int64  `json:"id"`
	IslandID int64  `json:"island_id"`
	Name     string `json:"name"`
	Price    int    `json:"price"`
	Kind     string `json:"kind"`
}

type ChildItem struct {
	ID        int64  `json:"id"`
	IslandID  int64  `json:"island_id"`
	CatalogID int64  `json:"catalog_id"`
	Name      string `json:"name"`
	Price     int    `json:"price"`
	Kind      string `json:"kind"`
	Slot      *int   `json:"slot"`
	CreatedAt string `json:"created_at"`
	// Сколько раз ребёнок купил предмет этого вида (все экземпляры одного catalog_id).
	PurchasedCount int `json:"purchased_count"`
}

const childItemsQuery = `SELECT ci.id, ci.island_id, ci.catalog_id, c.name, c.price, c.kind, ci.slot, ci.created_at,
	(SELECT COUNT(*) FROM child_items ci2 WHERE ci2.catalog_id = ci.catalog_id)
	FROM child_items ci JOIN catalog_items c ON c.id = ci.catalog_id`

func (s *Store) ListCatalog(ctx context.Context, islandID int64) ([]CatalogItem, error) {
	query := "SELECT id, island_id, name, price, kind FROM catalog_items"
	args := make([]any, 0, 1)
	if islandID > 0 {
		query += " WHERE island_id = ?"
		args = append(args, islandID)
	}
	query += " ORDER BY price, id"

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]CatalogItem, 0)
	for rows.Next() {
		var item CatalogItem
		if err := rows.Scan(&item.ID, &item.IslandID, &item.Name, &item.Price, &item.Kind); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) ListChildItems(ctx context.Context) ([]ChildItem, error) {
	rows, err := s.db.QueryContext(ctx, childItemsQuery+" ORDER BY ci.id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]ChildItem, 0)
	for rows.Next() {
		item, err := scanChildItem(rows.Scan)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) Purchase(ctx context.Context, catalogItemID int64, opID string) (ChildItem, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ChildItem{}, err
	}
	defer tx.Rollback()

	existing, err := scanChildItem(tx.QueryRowContext(ctx, childItemsQuery+" WHERE ci.purchase_op_id = ?", opID).Scan)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return ChildItem{}, err
	}

	var (
		islandID int64
		name     string
		price    int
		kind     string
	)
	err = tx.QueryRowContext(ctx, "SELECT island_id, name, price, kind FROM catalog_items WHERE id = ?", catalogItemID).Scan(&islandID, &name, &price, &kind)
	if errors.Is(err, sql.ErrNoRows) {
		return ChildItem{}, ErrNotFound
	}
	if err != nil {
		return ChildItem{}, err
	}

	var balance int
	err = tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(CASE WHEN kind = 'earn' THEN amount ELSE -amount END), 0) FROM wallet_operations`).Scan(&balance)
	if err != nil {
		return ChildItem{}, err
	}
	if balance < price {
		return ChildItem{}, ErrInsufficientFunds
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO wallet_operations (kind, amount, basis, op_id) VALUES ('spend', ?, ?, ?)`,
		price, fmt.Sprintf("Покупка «%s»", name), opID); err != nil {
		return ChildItem{}, err
	}

	result, err := tx.ExecContext(ctx,
		"INSERT INTO child_items (catalog_id, island_id, purchase_op_id) VALUES (?, ?, ?)", catalogItemID, islandID, opID)
	if err != nil {
		return ChildItem{}, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return ChildItem{}, err
	}

	item, err := scanChildItem(tx.QueryRowContext(ctx, childItemsQuery+" WHERE ci.id = ?", id).Scan)
	if err != nil {
		return ChildItem{}, err
	}

	if err := tx.Commit(); err != nil {
		return ChildItem{}, err
	}
	return item, nil
}

func (s *Store) PlaceItem(ctx context.Context, itemID int64, slot int) (PlaceOutcome, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return PlaceOutcome{}, err
	}
	defer tx.Rollback()

	var islandID int64
	err = tx.QueryRowContext(ctx, "SELECT island_id FROM child_items WHERE id = ?", itemID).Scan(&islandID)
	if errors.Is(err, sql.ErrNoRows) {
		return PlaceOutcome{}, ErrNotFound
	}
	if err != nil {
		return PlaceOutcome{}, err
	}

	var slotCount int
	err = tx.QueryRowContext(ctx, "SELECT slot_count FROM islands WHERE id = ? AND enabled = 1 AND unlocked = 1", islandID).Scan(&slotCount)
	if err != nil {
		return PlaceOutcome{}, err
	}
	if slot < SlotMin || slot > slotCount {
		return PlaceOutcome{}, fmt.Errorf("%w: от 1 до %d", ErrSlotOutOfRange, slotCount)
	}

	var occupant int64
	err = tx.QueryRowContext(ctx, "SELECT id FROM child_items WHERE island_id = ? AND slot = ? AND id <> ?", islandID, slot, itemID).Scan(&occupant)
	if err == nil {
		return PlaceOutcome{}, ErrSlotTaken
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return PlaceOutcome{}, err
	}

	if _, err := tx.ExecContext(ctx, "UPDATE child_items SET slot = ? WHERE id = ?", slot, itemID); err != nil {
		return PlaceOutcome{}, err
	}

	outcome, err := awardIslandCompletion(ctx, tx, islandID)
	if err != nil {
		return PlaceOutcome{}, err
	}

	if err := tx.Commit(); err != nil {
		return PlaceOutcome{}, err
	}
	return outcome, nil
}

func (s *Store) StashItem(ctx context.Context, itemID int64) error {
	result, err := s.db.ExecContext(ctx, "UPDATE child_items SET slot = NULL WHERE id = ?", itemID)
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

func scanChildItem(scan func(...any) error) (ChildItem, error) {
	var (
		item ChildItem
		slot sql.NullInt64
	)
	err := scan(&item.ID, &item.IslandID, &item.CatalogID, &item.Name, &item.Price, &item.Kind, &slot, &item.CreatedAt, &item.PurchasedCount)
	if err != nil {
		return ChildItem{}, err
	}
	if slot.Valid {
		value := int(slot.Int64)
		item.Slot = &value
	}
	return item, nil
}
