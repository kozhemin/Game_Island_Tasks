package store

import (
	"context"
	"fmt"
	"time"
)

type WalletOp struct {
	ID        int64  `json:"id"`
	Kind      string `json:"kind"`
	Amount    int    `json:"amount"`
	Basis     string `json:"basis"`
	CreatedAt string `json:"created_at"`
}

// DatedWalletOp — движение монет с attribution-датой в часовом поясе семьи:
// created_at хранится в UTC, а родительский кабинет группирует движения по локальным дням.
type DatedWalletOp struct {
	WalletOp
	Date string `json:"date"`
}

// WalletTotals — сколько монет всего заработано и потрачено по журналу операций.
func (s *Store) WalletTotals(ctx context.Context) (earned, spent int, err error) {
	err = s.db.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(CASE WHEN kind = 'earn' THEN amount END), 0),
		        COALESCE(SUM(CASE WHEN kind = 'spend' THEN amount END), 0)
		 FROM wallet_operations`).Scan(&earned, &spent)
	return earned, spent, err
}

// WalletOpsBetween — движения монет за включительный период [from, to] по локальной дате семьи,
// кроме начислений за подтверждённые задания (op_id вида "task-{id}"): они уже показаны
// строками заданий и не должны дублироваться в истории. Бонусы за серии (op_id вида
// "streak-{шаблон}-{дата}") тоже исключены — они показаны частью строки задания того же дня.
// Округ до ±1 сутки компенсирует разницу UTC/часовой пояс.
func (s *Store) WalletOpsBetween(ctx context.Context, from, to string) ([]DatedWalletOp, error) {
	fromDay, err := time.Parse("2006-01-02", from)
	if err != nil {
		return nil, fmt.Errorf("%w: неверная дата %q", ErrInvalidInput, from)
	}
	toDay, err := time.Parse("2006-01-02", to)
	if err != nil {
		return nil, fmt.Errorf("%w: неверная дата %q", ErrInvalidInput, to)
	}
	wideFrom := fromDay.AddDate(0, 0, -1).Format("2006-01-02")
	wideTo := toDay.AddDate(0, 0, 1).Format("2006-01-02")

	rows, err := s.db.QueryContext(ctx,
		`SELECT id, kind, amount, basis, created_at FROM wallet_operations
		  WHERE substr(created_at, 1, 10) BETWEEN ? AND ?
		    AND COALESCE(op_id, '') NOT LIKE 'task-%'
		    AND COALESCE(op_id, '') NOT LIKE 'streak-%'
		  ORDER BY id`, wideFrom, wideTo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	operations := make([]DatedWalletOp, 0)
	for rows.Next() {
		var operation WalletOp
		if err := rows.Scan(&operation.ID, &operation.Kind, &operation.Amount, &operation.Basis, &operation.CreatedAt); err != nil {
			return nil, err
		}
		storedAt, ok := parseStoredTime(operation.CreatedAt)
		if !ok {
			continue
		}
		localDate := storedAt.In(familyLocation).Format("2006-01-02")
		if localDate < from || localDate > to {
			continue
		}
		operations = append(operations, DatedWalletOp{WalletOp: operation, Date: localDate})
	}
	return operations, rows.Err()
}

// parseStoredTime — время из журнала: datetime('now') пишет «YYYY-MM-DD HH:MM:SS» в UTC;
// на случай RFC3339 тоже умеем разбирать.
func parseStoredTime(value string) (time.Time, bool) {
	if parsed, err := time.ParseInLocation("2006-01-02 15:04:05", value, time.UTC); err == nil {
		return parsed, true
	}
	if parsed, err := time.Parse(time.RFC3339, value); err == nil {
		return parsed, true
	}
	return time.Time{}, false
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
