package store

import (
	"context"
)

type Island struct {
	ID        int64  `json:"id"`
	Key       string `json:"key"`
	Name      string `json:"name"`
	Theme     string `json:"theme"`
	SlotCount int    `json:"slot_count"`
	SortOrder int    `json:"sort_order"`
	Enabled   bool   `json:"enabled"`
}

func (s *Store) ListIslands(ctx context.Context) ([]Island, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, key, name, theme, slot_count, sort_order, enabled FROM islands WHERE enabled = 1 AND unlocked = 1 ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	islands := make([]Island, 0)
	for rows.Next() {
		var (
			island  Island
			enabled int
		)
		if err := rows.Scan(&island.ID, &island.Key, &island.Name, &island.Theme, &island.SlotCount, &island.SortOrder, &enabled); err != nil {
			return nil, err
		}
		island.Enabled = enabled != 0
		islands = append(islands, island)
	}
	return islands, rows.Err()
}
