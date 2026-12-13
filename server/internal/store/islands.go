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
	Unlocked  bool   `json:"unlocked"`
}

const islandSelect = `SELECT id, key, name, theme, slot_count, sort_order, enabled, unlocked FROM islands`

func (s *Store) ListIslands(ctx context.Context) ([]Island, error) {
	return s.queryIslands(ctx, islandSelect+" WHERE enabled = 1 AND unlocked = 1 ORDER BY sort_order, id")
}

func (s *Store) ListAllIslands(ctx context.Context) ([]Island, error) {
	return s.queryIslands(ctx, islandSelect+" WHERE enabled = 1 ORDER BY sort_order, id")
}

func (s *Store) queryIslands(ctx context.Context, query string) ([]Island, error) {
	rows, err := s.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	islands := make([]Island, 0)
	for rows.Next() {
		var (
			island            Island
			enabled, unlocked int
		)
		if err := rows.Scan(&island.ID, &island.Key, &island.Name, &island.Theme, &island.SlotCount, &island.SortOrder, &enabled, &unlocked); err != nil {
			return nil, err
		}
		island.Enabled = enabled != 0
		island.Unlocked = unlocked != 0
		islands = append(islands, island)
	}
	return islands, rows.Err()
}
