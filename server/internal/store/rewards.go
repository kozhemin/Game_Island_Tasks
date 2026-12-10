package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxRewardTitleRunes    = 100
	maxRewardTextRunes     = 300
	maxRewardIconRunes     = 12
	maxPlannedCommentRunes = 200
)

var rewardTypes = map[string]bool{
	"experience": true,
	"thing":      true,
	"digital":    true,
	"money":      true,
	"family":     true,
	"choice":     true,
}

var plannedDatePattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

type Reward struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Type        string `json:"type"`
	PriceBonus  int    `json:"price_bonus"`
	Conditions  string `json:"conditions"`
	Icon        string `json:"icon"`
	Enabled     bool   `json:"enabled"`
	SortOrder   int    `json:"sort_order"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`

	HasActiveRequest bool `json:"has_active_request"`
	IsDream          bool `json:"is_dream"`
}

type RewardRequest struct {
	ID          int64   `json:"id"`
	RewardID    int64   `json:"reward_id"`
	Title       string  `json:"title"`
	Type        string  `json:"type"`
	Conditions  string  `json:"conditions"`
	PriceBonus  int     `json:"price_bonus"`
	Status      string  `json:"status"`
	PlannedDate *string `json:"planned_date"`
	Comment     string  `json:"comment"`
	RequestedAt string  `json:"requested_at"`
	UpdatedAt   string  `json:"updated_at"`
}

type Dream struct {
	Reward Reward `json:"reward"`
}

const rewardSelectColumns = `r.id, r.title, r.description, r.type, r.price_bonus, r.conditions, r.icon, r.enabled, r.sort_order, r.created_at, r.updated_at,
	EXISTS(SELECT 1 FROM reward_requests rr WHERE rr.reward_id = r.id AND rr.status IN ('requested', 'scheduled')),
	EXISTS(SELECT 1 FROM child_dream d WHERE d.reward_id = r.id)`

const rewardRequestColumns = `id, reward_id, title, type, conditions, price_bonus, status, planned_date, comment, requested_at, updated_at`

func scanReward(scan func(...any) error) (Reward, error) {
	var (
		reward             Reward
		enabled            int
		hasActive, isDream int
	)
	err := scan(&reward.ID, &reward.Title, &reward.Description, &reward.Type, &reward.PriceBonus,
		&reward.Conditions, &reward.Icon, &enabled, &reward.SortOrder, &reward.CreatedAt, &reward.UpdatedAt,
		&hasActive, &isDream)
	if err != nil {
		return Reward{}, err
	}
	reward.Enabled = enabled != 0
	reward.HasActiveRequest = hasActive != 0
	reward.IsDream = isDream != 0
	return reward, nil
}

// ListRewards возвращает каталог наград; enabledOnly скрывает отключённые (ребёнок видит доступные).
func (s *Store) ListRewards(ctx context.Context, enabledOnly bool) ([]Reward, error) {
	query := "SELECT " + rewardSelectColumns + " FROM rewards r"
	if enabledOnly {
		query += " WHERE r.enabled = 1"
	}
	query += " ORDER BY r.sort_order, r.id"

	rows, err := s.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rewards := make([]Reward, 0)
	for rows.Next() {
		reward, err := scanReward(rows.Scan)
		if err != nil {
			return nil, err
		}
		rewards = append(rewards, reward)
	}
	return rewards, rows.Err()
}

func validateReward(reward Reward) error {
	title := strings.TrimSpace(reward.Title)
	if utf8.RuneCountInString(title) == 0 || utf8.RuneCountInString(title) > maxRewardTitleRunes {
		return fmt.Errorf("%w: название от 1 до %d символов", ErrInvalidInput, maxRewardTitleRunes)
	}
	if utf8.RuneCountInString(strings.TrimSpace(reward.Description)) > maxRewardTextRunes {
		return fmt.Errorf("%w: описание до %d символов", ErrInvalidInput, maxRewardTextRunes)
	}
	if utf8.RuneCountInString(strings.TrimSpace(reward.Conditions)) > maxRewardTextRunes {
		return fmt.Errorf("%w: условия до %d символов", ErrInvalidInput, maxRewardTextRunes)
	}
	if utf8.RuneCountInString(strings.TrimSpace(reward.Icon)) > maxRewardIconRunes {
		return fmt.Errorf("%w: иконка до %d символов", ErrInvalidInput, maxRewardIconRunes)
	}
	if !rewardTypes[reward.Type] {
		return fmt.Errorf("%w: неизвестный тип награды", ErrInvalidInput)
	}
	if reward.PriceBonus <= 0 {
		return fmt.Errorf("%w: стоимость в бонусах должна быть положительным числом", ErrInvalidInput)
	}
	return nil
}

func prepareRewardFields(reward *Reward) {
	reward.Title = strings.TrimSpace(reward.Title)
	reward.Description = strings.TrimSpace(reward.Description)
	reward.Conditions = strings.TrimSpace(reward.Conditions)
	reward.Icon = strings.TrimSpace(reward.Icon)
}

func (s *Store) CreateReward(ctx context.Context, reward Reward) (Reward, error) {
	if err := validateReward(reward); err != nil {
		return Reward{}, err
	}
	prepareRewardFields(&reward)

	result, err := s.db.ExecContext(ctx,
		`INSERT INTO rewards (title, description, type, price_bonus, conditions, icon, enabled, sort_order)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		reward.Title, reward.Description, reward.Type, reward.PriceBonus, reward.Conditions, reward.Icon,
		boolToInt(reward.Enabled), reward.SortOrder)
	if err != nil {
		return Reward{}, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return Reward{}, err
	}
	return s.getRewardByID(ctx, id)
}

func (s *Store) UpdateReward(ctx context.Context, id int64, reward Reward) error {
	if err := validateReward(reward); err != nil {
		return err
	}
	prepareRewardFields(&reward)

	result, err := s.db.ExecContext(ctx,
		`UPDATE rewards SET title = ?, description = ?, type = ?, price_bonus = ?, conditions = ?, icon = ?, enabled = ?, sort_order = ?, updated_at = datetime('now')
		 WHERE id = ?`,
		reward.Title, reward.Description, reward.Type, reward.PriceBonus, reward.Conditions, reward.Icon,
		boolToInt(reward.Enabled), reward.SortOrder, id)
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

func (s *Store) getRewardByID(ctx context.Context, id int64) (Reward, error) {
	return scanReward(s.db.QueryRowContext(ctx, "SELECT "+rewardSelectColumns+" FROM rewards r WHERE r.id = ?", id).Scan)
}

// GetDream возвращает выбранную ребёнком главную мечту. Если награда отключена — возвращается с enabled=false,
// чтобы клиент показал предупреждение и предложил выбрать другую. Если мечты нет — nil, nil.
func (s *Store) GetDream(ctx context.Context) (*Dream, error) {
	var rewardID int64
	err := s.db.QueryRowContext(ctx, "SELECT reward_id FROM child_dream WHERE id = 1").Scan(&rewardID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	reward, err := s.getRewardByID(ctx, rewardID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &Dream{Reward: reward}, nil
}

func (s *Store) SetDream(ctx context.Context, rewardID int64) (*Dream, error) {
	reward, err := s.getRewardByID(ctx, rewardID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !reward.Enabled {
		return nil, ErrRewardDisabled
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO child_dream (id, reward_id, updated_at) VALUES (1, ?, datetime('now'))
		 ON CONFLICT(id) DO UPDATE SET reward_id = excluded.reward_id, updated_at = datetime('now')`, rewardID); err != nil {
		return nil, err
	}
	fresh, err := s.getRewardByID(ctx, rewardID)
	if err != nil {
		return nil, err
	}
	return &Dream{Reward: fresh}, nil
}

func scanRewardRequestTarget(target *RewardRequest, planned *sql.NullString) []any {
	return []any{&target.ID, &target.RewardID, &target.Title, &target.Type, &target.Conditions,
		&target.PriceBonus, &target.Status, planned, &target.Comment, &target.RequestedAt, &target.UpdatedAt}
}

func finishScanRewardRequest(request *RewardRequest, planned sql.NullString) {
	if planned.Valid {
		value := planned.String
		request.PlannedDate = &value
	}
}

func (s *Store) ListRewardRequests(ctx context.Context, limit int) ([]RewardRequest, error) {
	rows, err := s.db.QueryContext(ctx,
		"SELECT "+rewardRequestColumns+" FROM reward_requests ORDER BY id DESC LIMIT ?", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	requests := make([]RewardRequest, 0)
	for rows.Next() {
		var (
			request RewardRequest
			planned sql.NullString
		)
		if err := rows.Scan(scanRewardRequestTarget(&request, &planned)...); err != nil {
			return nil, err
		}
		finishScanRewardRequest(&request, planned)
		requests = append(requests, request)
	}
	return requests, rows.Err()
}

func getRewardRequestFromDB(ctx context.Context, db *sql.DB, id int64) (RewardRequest, error) {
	var (
		request RewardRequest
		planned sql.NullString
	)
	err := db.QueryRowContext(ctx, "SELECT "+rewardRequestColumns+" FROM reward_requests WHERE id = ?", id).Scan(
		scanRewardRequestTarget(&request, &planned)...)
	if errors.Is(err, sql.ErrNoRows) {
		return RewardRequest{}, ErrNotFound
	}
	if err != nil {
		return RewardRequest{}, err
	}
	finishScanRewardRequest(&request, planned)
	return request, nil
}

// CreateRewardRequest создаёт заявку: проверяет доступность награды, отсутствие активной заявки и остаток;
// резерв — сама активная запись. Повтор с тем же op_id идемпотентен; с другим reward_id отклоняется.
func (s *Store) CreateRewardRequest(ctx context.Context, rewardID int64, opID string) (RewardRequest, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return RewardRequest{}, err
	}
	defer tx.Rollback()

	var (
		existing RewardRequest
		planned  sql.NullString
	)
	err = tx.QueryRowContext(ctx, "SELECT "+rewardRequestColumns+" FROM reward_requests WHERE op_id = ?", opID).Scan(
		scanRewardRequestTarget(&existing, &planned)...)
	if err == nil {
		finishScanRewardRequest(&existing, planned)
		if existing.RewardID != rewardID {
			return RewardRequest{}, fmt.Errorf("%w: операция уже выполнена для другой награды", ErrInvalidInput)
		}
		return existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return RewardRequest{}, err
	}

	var enabled int
	err = tx.QueryRowContext(ctx, "SELECT enabled FROM rewards WHERE id = ?", rewardID).Scan(&enabled)
	if errors.Is(err, sql.ErrNoRows) {
		return RewardRequest{}, ErrNotFound
	}
	if err != nil {
		return RewardRequest{}, err
	}
	if enabled == 0 {
		return RewardRequest{}, ErrRewardDisabled
	}

	var active int
	err = tx.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM reward_requests WHERE reward_id = ? AND status IN ('requested', 'scheduled')`, rewardID).Scan(&active)
	if err != nil {
		return RewardRequest{}, err
	}
	if active > 0 {
		return RewardRequest{}, ErrActiveRequest
	}

	summary, err := s.bonusSummaryTx(ctx, tx)
	if err != nil {
		return RewardRequest{}, err
	}

	var (
		title      string
		rewardType string
		conditions string
		price      int
	)
	err = tx.QueryRowContext(ctx, "SELECT title, type, conditions, price_bonus FROM rewards WHERE id = ?", rewardID).Scan(&title, &rewardType, &conditions, &price)
	if errors.Is(err, sql.ErrNoRows) {
		return RewardRequest{}, ErrNotFound
	}
	if err != nil {
		return RewardRequest{}, err
	}
	if summary.Available < price {
		return RewardRequest{}, ErrInsufficientBonus
	}

	result, err := tx.ExecContext(ctx,
		`INSERT INTO reward_requests (reward_id, title, type, conditions, price_bonus, status, op_id)
		 VALUES (?, ?, ?, ?, ?, 'requested', ?)`,
		rewardID, title, rewardType, conditions, price, opID)
	if err != nil {
		return RewardRequest{}, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return RewardRequest{}, err
	}

	request, err := s.getRewardRequestByIDInTx(ctx, tx, id)
	if err != nil {
		return RewardRequest{}, err
	}
	if err := tx.Commit(); err != nil {
		return RewardRequest{}, err
	}
	return request, nil
}

func (s *Store) getRewardRequestByIDInTx(ctx context.Context, tx *sql.Tx, id int64) (RewardRequest, error) {
	var (
		request RewardRequest
		planned sql.NullString
	)
	err := tx.QueryRowContext(ctx, "SELECT "+rewardRequestColumns+" FROM reward_requests WHERE id = ?", id).Scan(
		scanRewardRequestTarget(&request, &planned)...)
	if errors.Is(err, sql.ErrNoRows) {
		return RewardRequest{}, ErrNotFound
	}
	if err != nil {
		return RewardRequest{}, err
	}
	finishScanRewardRequest(&request, planned)
	return request, nil
}

func cancelRequestWithStatuses(ctx context.Context, db *sql.DB, id int64, fromStatuses []string, message string) (RewardRequest, error) {
	inList := make([]string, len(fromStatuses))
	args := make([]any, 0, len(fromStatuses)+1)
	args = append(args, id)
	for i, status := range fromStatuses {
		inList[i] = "?"
		args = append(args, status)
	}

	result, err := db.ExecContext(ctx,
		"UPDATE reward_requests SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status IN ("+strings.Join(inList, ", ")+")",
		args...)
	if err != nil {
		return RewardRequest{}, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return RewardRequest{}, err
	}
	if affected == 0 {
		current, err := getRewardRequestFromDB(ctx, db, id)
		if errors.Is(err, ErrNotFound) {
			return RewardRequest{}, ErrNotFound
		}
		if err != nil {
			return RewardRequest{}, err
		}
		return RewardRequest{}, fmt.Errorf("%w: %s (текущее состояние %q)", ErrWrongStatus, message, current.Status)
	}

	return getRewardRequestFromDB(ctx, db, id)
}

// CancelOwnRequest — ребёнок отменяет свой запрос; возможно только из состояния «запрошено».
func (s *Store) CancelOwnRequest(ctx context.Context, id int64) (RewardRequest, error) {
	return cancelRequestWithStatuses(ctx, s.db, id, []string{RequestRequested}, "отменить можно только заявку, ожидающую согласования")
}

// CancelRewardRequest — родитель отменяет заявку из состояний «запрошено» или «согласовано».
func (s *Store) CancelRewardRequest(ctx context.Context, id int64) (RewardRequest, error) {
	return cancelRequestWithStatuses(ctx, s.db, id, []string{RequestRequested, RequestScheduled}, "отменить можно только незавершённую заявку")
}

// ScheduleRewardRequest согласует выдачу: requested → scheduled; необязательные предполагаемая дата и комментарий.
func (s *Store) ScheduleRewardRequest(ctx context.Context, id int64, plannedDate, comment string) (RewardRequest, error) {
	comment = strings.TrimSpace(comment)
	if utf8.RuneCountInString(comment) > maxPlannedCommentRunes {
		return RewardRequest{}, fmt.Errorf("%w: комментарий до %d символов", ErrInvalidInput, maxPlannedCommentRunes)
	}
	if plannedDate != "" {
		if !plannedDatePattern.MatchString(plannedDate) {
			return RewardRequest{}, fmt.Errorf("%w: дата ожидается в формате ГГГГ-ММ-ДД", ErrInvalidInput)
		}
		if _, err := time.Parse("2006-01-02", plannedDate); err != nil {
			return RewardRequest{}, fmt.Errorf("%w: некорректная дата", ErrInvalidInput)
		}
	}

	var planned any
	if plannedDate != "" {
		planned = plannedDate
	}

	result, err := s.db.ExecContext(ctx,
		`UPDATE reward_requests SET status = 'scheduled', planned_date = ?, comment = ?, updated_at = datetime('now')
		 WHERE id = ? AND status = 'requested'`, planned, comment, id)
	if err != nil {
		return RewardRequest{}, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return RewardRequest{}, err
	}
	if affected == 0 {
		current, err := getRewardRequestFromDB(ctx, s.db, id)
		if errors.Is(err, ErrNotFound) {
			return RewardRequest{}, ErrNotFound
		}
		if err != nil {
			return RewardRequest{}, err
		}
		return RewardRequest{}, fmt.Errorf("%w: согласовать можно только заявку в состоянии «запрошено» (текущее %q)", ErrWrongStatus, current.Status)
	}

	return getRewardRequestFromDB(ctx, s.db, id)
}

// FulfillRewardRequest фиксирует выдачу: списание бонусов записью журнала и смена статуса — одна транзакция.
// Списание идентифицируется детерминированным op_id, поэтому повтор не уменьшает баланс дважды.
// Already fulfilled заявка возвращается как есть (идемпотентный повтор).
func (s *Store) FulfillRewardRequest(ctx context.Context, id int64) (RewardRequest, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return RewardRequest{}, err
	}
	defer tx.Rollback()

	request, err := s.getRewardRequestByIDInTx(ctx, tx, id)
	if err != nil {
		return RewardRequest{}, err
	}
	if request.Status == RequestFulfilled {
		return request, nil
	}
	if request.Status != RequestRequested && request.Status != RequestScheduled {
		return RewardRequest{}, fmt.Errorf("%w: выдать можно только незавершённую заявку (текущее состояние %q)", ErrWrongStatus, request.Status)
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT OR IGNORE INTO bonus_ledger (kind, amount, basis, op_id) VALUES ('spend', ?, ?, ?)`,
		request.PriceBonus, fmt.Sprintf("Обмен на «%s»", request.Title), fmt.Sprintf("reward-fulfill-%d", request.ID)); err != nil {
		return RewardRequest{}, err
	}

	if _, err := tx.ExecContext(ctx,
		`UPDATE reward_requests SET status = 'fulfilled', updated_at = datetime('now') WHERE id = ? AND status IN ('requested', 'scheduled')`, id); err != nil {
		return RewardRequest{}, err
	}

	if err := tx.Commit(); err != nil {
		return RewardRequest{}, err
	}
	return getRewardRequestFromDB(ctx, s.db, id)
}
