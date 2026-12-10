package store

import (
	"context"
)

type WalletOp struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind"`
	Amount    int    `json:"amount"`
	Basis     string `json:"basis"`
	CreatedAt string `json:"created_at"`
}

func (s *Store) Balance(ctx context.Context) (int, error) {
	var balance int
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(CASE WHEN kind = 'earn' THEN amount ELSE -amount END), 0) FROM wallet_operations`).Scan(&balance)
	if err != nil {
		return 0, err
	}
	return balance, nil
}

func (s *Store) ListWalletOps(ctx context.Context, limit int) ([]WalletOp, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, kind, amount, basis, created_at FROM wallet_operations ORDER BY id DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	operations := make([]WalletOp, 0)
	for rows.Next() {
		var operation WalletOp
		if err := rows.Scan(&operation.ID, &operation.Kind, &operation.Amount, &operation.Basis, &operation.CreatedAt); err != nil {
			return nil, err
		}
		operations = append(operations, operation)
	}
	return operations, rows.Err()
}

func (s *Store) CountWalletOps(ctx context.Context) (int, error) {
	var total int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wallet_operations`).Scan(&total)
	return total, err
}
