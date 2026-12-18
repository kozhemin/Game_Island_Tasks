package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var familyLocation = func() *time.Location {
	location, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		return time.UTC
	}
	return location
}()

type TaskTemplate struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Reward    int    `json:"reward"`
	Days      []int  `json:"days"`
	SortOrder int    `json:"sort_order"`
	Enabled   bool   `json:"enabled"`
	TaskGroup string `json:"task_group"`
	// Награда за серию: streak_days дней подряд выполнения -> streak_amount единиц выбранной валюты.
	// 0 дней — выключено. После выдачи награды серия начинается заново.
	// StreakCurrency: 'bonus' — бонусы, 'coin' — монеты (на выбор родителя).
	StreakDays           int    `json:"streak_days"`
	StreakAmount         int    `json:"streak_amount"`
	StreakCurrency       string `json:"streak_currency"`
	streakAwardedThrough string `json:"-"`
}

// ConfirmOutcome — результат подтверждения задания родителем.
type ConfirmOutcome struct {
	// Confirmed — подтверждение выполнено этим вызовом (false — задание уже было подтверждено).
	Confirmed    bool `json:"confirmed"`
	CoinsAwarded bool `json:"coins_awarded"`
	// Награда за серию, начисленная этим подтверждением (amount 0 — серии нет).
	StreakAmount   int    `json:"streak_amount"`
	StreakCurrency string `json:"streak_currency"`
}

const maxStreakDays = 7
const maxStreakAmount = 100_000

type DailyTask struct {
	ID          int64   `json:"id"`
	TemplateID  int64   `json:"template_id"`
	Date        string  `json:"date"`
	Title       string  `json:"title"`
	Reward      int     `json:"reward"`
	Status      string  `json:"status"`
	Comment     string  `json:"comment"`
	SubmittedAt *string `json:"submitted_at,omitempty"`
	ConfirmedAt *string `json:"confirmed_at,omitempty"`
	// Бонус за серию выполнения, начисленный в день этого задания
	// (валюта — как выбрал родитель: 'coin' — монеты, 'bonus' — бонусы; 0 — не начислялся).
	// Нужен родительскому истории: бонус показывается строкой того же дня, что и задание.
	StreakAmount   int    `json:"streak_amount,omitempty"`
	StreakCurrency string `json:"streak_currency,omitempty"`
}

type scheduledTemplate struct {
	id        int64
	title     string
	reward    int
	days      []int
	sortOrder int
}

func (s *Store) EnsureTodayTasks(ctx context.Context, now time.Time) error {
	templates, err := s.enabledTemplates(ctx)
	if err != nil {
		return err
	}

	local := now.In(familyLocation)
	date := local.Format("2006-01-02")
	weekday := isoWeekday(local.Weekday())

	for _, template := range templates {
		if !slices.Contains(template.days, weekday) {
			continue
		}
		if _, err := s.db.ExecContext(ctx,
			`INSERT OR IGNORE INTO daily_tasks (template_id, task_date, title, reward, status) VALUES (?, ?, ?, ?, ?)`,
			template.id, date, template.title, template.reward, StatusNew); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) enabledTemplates(ctx context.Context) ([]scheduledTemplate, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, title, reward, days, sort_order FROM task_templates WHERE enabled = 1 ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	templates := make([]scheduledTemplate, 0)
	for rows.Next() {
		var (
			template scheduledTemplate
			daysText string
		)
		if err := rows.Scan(&template.id, &template.title, &template.reward, &daysText, &template.sortOrder); err != nil {
			return nil, err
		}
		template.days = parseDays(daysText)
		templates = append(templates, template)
	}
	return templates, rows.Err()
}

func (s *Store) ListTodayTasks(ctx context.Context, now time.Time) ([]DailyTask, error) {
	date := now.In(familyLocation).Format("2006-01-02")
	return s.listTasks(ctx, "WHERE task_date = ? ORDER BY id", date)
}

func (s *Store) ListPendingTasks(ctx context.Context) ([]DailyTask, error) {
	return s.listTasks(ctx, "WHERE status = ? ORDER BY task_date, id", StatusPending)
}

// TaskWeekRange — границы текущей календарной недели (понедельник–сегодня) в часовом поясе семьи.
// Будущие дни недели не включаем: заданий за них ещё нет.
func TaskWeekRange(now time.Time) (from, to string) {
	local := now.In(familyLocation)
	monday := local.AddDate(0, 0, -(isoWeekday(local.Weekday()) - 1))
	return monday.Format("2006-01-02"), local.Format("2006-01-02")
}

// ListTasksBetween — задания за включительный период [from, to] (даты YYYY-MM-DD), по датам и порядку создания.
func (s *Store) ListTasksBetween(ctx context.Context, from, to string) ([]DailyTask, error) {
	tasks, err := s.listTasks(ctx, "WHERE task_date BETWEEN ? AND ? ORDER BY task_date, id", from, to)
	if err != nil {
		return nil, err
	}
	if err := s.attachStreakAwards(ctx, tasks); err != nil {
		return nil, err
	}
	return tasks, nil
}

// attachStreakAwards подвязывает бонусы за серии к строкам заданий: у операции op_id вида
// «streak-{шаблон}-{дата}», где дата — день выдачи серии. Проверяются обе валюты: монеты лежат
// в wallet_operations, бонусы — в bonus_ledger. На клиенте бонус показывается частью строки
// задания того же дня, а не отдельным движением.
func (s *Store) attachStreakAwards(ctx context.Context, tasks []DailyTask) error {
	if len(tasks) == 0 {
		return nil
	}
	type award struct {
		amount   int
		currency string
	}
	awards := make(map[string]award)
	for _, source := range []struct{ table, currency string }{
		{"wallet_operations", "coin"},
		{"bonus_ledger", "bonus"},
	} {
		rows, err := s.db.QueryContext(ctx,
			"SELECT op_id, amount FROM "+source.table+" WHERE op_id LIKE 'streak-%'")
		if err != nil {
			return err
		}
		for rows.Next() {
			var opID string
			var amount int
			if err := rows.Scan(&opID, &amount); err != nil {
				rows.Close()
				return err
			}
			templateID, date, ok := parseStreakOpID(opID)
			if !ok {
				continue
			}
			awards[fmt.Sprintf("%d|%s", templateID, date)] = award{amount, source.currency}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
	}
	for i := range tasks {
		found, ok := awards[fmt.Sprintf("%d|%s", tasks[i].TemplateID, tasks[i].Date)]
		if !ok {
			continue
		}
		tasks[i].StreakAmount = found.amount
		tasks[i].StreakCurrency = found.currency
	}
	return nil
}

// parseStreakOpID — op_id вида «streak-{шаблон}-{дата}» в templateID и дату выдачи серии.
func parseStreakOpID(opID string) (int64, string, bool) {
	rest, ok := strings.CutPrefix(opID, "streak-")
	if !ok {
		return 0, "", false
	}
	templateText, date, ok := strings.Cut(rest, "-")
	if !ok {
		return 0, "", false
	}
	templateID, err := strconv.ParseInt(templateText, 10, 64)
	if err != nil {
		return 0, "", false
	}
	return templateID, date, true
}

func (s *Store) GetTask(ctx context.Context, id int64) (DailyTask, error) {
	tasks, err := s.listTasks(ctx, "WHERE id = ?", id)
	if err != nil {
		return DailyTask{}, err
	}
	if len(tasks) == 0 {
		return DailyTask{}, ErrNotFound
	}
	return tasks[0], nil
}

func (s *Store) listTasks(ctx context.Context, where string, args ...any) ([]DailyTask, error) {
	query := "SELECT id, template_id, task_date, title, reward, status, comment, submitted_at, confirmed_at FROM daily_tasks " + where
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	tasks := make([]DailyTask, 0)
	for rows.Next() {
		var task DailyTask
		if err := rows.Scan(&task.ID, &task.TemplateID, &task.Date, &task.Title, &task.Reward, &task.Status, &task.Comment, &task.SubmittedAt, &task.ConfirmedAt); err != nil {
			return nil, err
		}
		tasks = append(tasks, task)
	}
	return tasks, rows.Err()
}

func (s *Store) SubmitTask(ctx context.Context, id int64, now time.Time) error {
	var (
		status string
		date   string
	)
	err := s.db.QueryRowContext(ctx, "SELECT status, task_date FROM daily_tasks WHERE id = ?", id).Scan(&status, &date)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	today := now.In(familyLocation).Format("2006-01-02")
	if date != today {
		return fmt.Errorf("%w: задание от %s", ErrPastDate, date)
	}

	switch status {
	case StatusPending:
		return fmt.Errorf("%w: задание уже ждёт подтверждения", ErrWrongStatus)
	case StatusConfirmed:
		return fmt.Errorf("%w: задание уже подтверждено", ErrWrongStatus)
	}

	_, err = s.db.ExecContext(ctx,
		"UPDATE daily_tasks SET status = ?, submitted_at = ? WHERE id = ? AND status = ?",
		StatusPending, now.In(familyLocation).Format(time.RFC3339), id, StatusNew)
	return err
}

func (s *Store) ConfirmTask(ctx context.Context, id int64, now time.Time) (ConfirmOutcome, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ConfirmOutcome{}, err
	}
	defer tx.Rollback()

	var (
		status     string
		title      string
		reward     int
		taskDate   string
		templateID int64
	)
	err = tx.QueryRowContext(ctx, "SELECT status, title, reward, task_date, template_id FROM daily_tasks WHERE id = ?", id).Scan(&status, &title, &reward, &taskDate, &templateID)
	if errors.Is(err, sql.ErrNoRows) {
		return ConfirmOutcome{}, ErrNotFound
	}
	if err != nil {
		return ConfirmOutcome{}, err
	}

	switch status {
	case StatusConfirmed:
		return ConfirmOutcome{}, nil
	case StatusNew:
		return ConfirmOutcome{}, fmt.Errorf("%w: задание ещё не отправлено на подтверждение", ErrWrongStatus)
	}

	if _, err := tx.ExecContext(ctx,
		"UPDATE daily_tasks SET status = ?, confirmed_at = ? WHERE id = ? AND status = ?",
		StatusConfirmed, now.In(familyLocation).Format(time.RFC3339), id, StatusPending); err != nil {
		return ConfirmOutcome{}, err
	}

	outcome := ConfirmOutcome{Confirmed: true}
	if reward > 0 {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO wallet_operations (kind, amount, basis, op_id) VALUES ('earn', ?, ?, ?)`,
			reward, fmt.Sprintf("Задание «%s» выполнено", title), fmt.Sprintf("task-%d", id)); err != nil {
			return ConfirmOutcome{}, err
		}
		outcome.CoinsAwarded = true
	}

	streakAmount, streakCurrency, err := awardTaskStreak(ctx, tx, templateID, title, taskDate)
	if err != nil {
		return ConfirmOutcome{}, err
	}
	outcome.StreakAmount = streakAmount
	outcome.StreakCurrency = streakCurrency

	if err := tx.Commit(); err != nil {
		return ConfirmOutcome{}, err
	}
	return outcome, nil
}

// awardTaskStreak — начисляет награду за серию, если подтверждение довело серию до порога.
// Серия — подряд идущие дни шаблона (по его расписанию): дни, в которые задание не
// ставится, серию не рвут (у будних заданий выходные «пропускаются»). Подтверждения,
// идущие не по порядку, не ломают подсчёт: считается весь непрерывный блок дней.
// Валюту награды выбирает родитель: 'coin' — монеты (журнал кошелька), иначе бонусы
// (журнал бонусов). После выдачи серия обнуляется отметкой streak_awarded_through.
func awardTaskStreak(ctx context.Context, tx *sql.Tx, templateID int64, title, taskDate string) (int, string, error) {
	var (
		daysText     string
		streakDays   int
		streakAmount int
		currency     string
		cutoff       string
	)
	err := tx.QueryRowContext(ctx,
		"SELECT days, streak_days, streak_amount, streak_currency, streak_awarded_through FROM task_templates WHERE id = ?", templateID).
		Scan(&daysText, &streakDays, &streakAmount, &currency, &cutoff)
	if err != nil {
		return 0, "", err
	}
	if streakDays <= 0 || taskDate <= cutoff {
		return 0, "", nil
	}

	daysSet := make(map[int]bool, 7)
	for _, day := range parseDays(daysText) {
		daysSet[day] = true
	}

	rows, err := tx.QueryContext(ctx,
		`SELECT task_date FROM daily_tasks
		 WHERE template_id = ? AND status = 'confirmed' AND task_date > ? AND task_date >= date(?, '-30 days')`,
		templateID, cutoff, taskDate)
	if err != nil {
		return 0, "", err
	}
	defer rows.Close()
	confirmedDates := make(map[string]bool)
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			return 0, "", err
		}
		confirmedDates[date] = true
	}
	if err := rows.Err(); err != nil {
		return 0, "", err
	}

	// Непрерывный блок дней шаблона, содержащий taskDate.
	block := []string{taskDate}
	cur := taskDate
	for {
		prev := scheduledDayBefore(cur, daysSet)
		if prev == "" || !confirmedDates[prev] {
			break
		}
		block = append([]string{prev}, block...)
		cur = prev
	}
	cur = taskDate
	for {
		next := scheduledDayAfter(cur, daysSet)
		if next == "" || !confirmedDates[next] {
			break
		}
		block = append(block, next)
		cur = next
	}

	if len(block) < streakDays {
		return 0, "", nil
	}
	endDate := block[len(block)-1]
	basis := fmt.Sprintf("Серия задания «%s»: %d %s подряд", title, streakDays, daysWord(streakDays))
	opID := fmt.Sprintf("streak-%d-%s", templateID, endDate)
	// Валюту выбирает родитель: монеты — в журнал кошелька, бонусы — в журнал бонусов.
	var result sql.Result
	if currency == "coin" {
		result, err = tx.ExecContext(ctx,
			`INSERT OR IGNORE INTO wallet_operations (kind, amount, basis, op_id) VALUES ('earn', ?, ?, ?)`,
			streakAmount, basis, opID)
	} else {
		result, err = tx.ExecContext(ctx,
			`INSERT OR IGNORE INTO bonus_ledger (kind, amount, basis, op_id) VALUES ('earn', ?, ?, ?)`,
			streakAmount, basis, opID)
	}
	if err != nil {
		return 0, "", err
	}
	awarded, err := result.RowsAffected()
	if err != nil {
		return 0, "", err
	}
	if awarded == 0 {
		return 0, "", nil
	}
	if _, err := tx.ExecContext(ctx,
		"UPDATE task_templates SET streak_awarded_through = ? WHERE id = ?", endDate, templateID); err != nil {
		return 0, "", err
	}
	return streakAmount, currency, nil
}

// daysWord — склонение слова «день»: 1 день, 2 дня, 5 дней.
func daysWord(n int) string {
	mod100 := n % 100
	mod10 := n % 10
	if mod100 >= 11 && mod100 <= 14 {
		return "дней"
	}
	switch mod10 {
	case 1:
		return "день"
	case 2, 3, 4:
		return "дня"
	default:
		return "дней"
	}
}

// scheduledDayBefore/After — ближайший день расписания шаблона до/после даты (максимум 8 шагов).
func scheduledDayBefore(date string, daysSet map[int]bool) string {
	parsed, err := time.Parse("2006-01-02", date)
	if err != nil {
		return ""
	}
	for step := 1; step <= 8; step++ {
		candidate := parsed.AddDate(0, 0, -step)
		if daysSet[isoWeekday(candidate.Weekday())] {
			return candidate.Format("2006-01-02")
		}
	}
	return ""
}

func scheduledDayAfter(date string, daysSet map[int]bool) string {
	parsed, err := time.Parse("2006-01-02", date)
	if err != nil {
		return ""
	}
	for step := 1; step <= 8; step++ {
		candidate := parsed.AddDate(0, 0, step)
		if daysSet[isoWeekday(candidate.Weekday())] {
			return candidate.Format("2006-01-02")
		}
	}
	return ""
}

func (s *Store) RejectTask(ctx context.Context, id int64, comment string) error {
	var status string
	err := s.db.QueryRowContext(ctx, "SELECT status FROM daily_tasks WHERE id = ?", id).Scan(&status)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if status != StatusPending {
		return fmt.Errorf("%w: задание не ждёт подтверждения", ErrWrongStatus)
	}

	result, err := s.db.ExecContext(ctx,
		"UPDATE daily_tasks SET status = ?, comment = ?, submitted_at = NULL WHERE id = ? AND status = ?",
		StatusNew, comment, id, StatusPending)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return fmt.Errorf("%w: задание не ждёт подтверждения", ErrWrongStatus)
	}
	return nil
}

func (s *Store) ListTemplates(ctx context.Context) ([]TaskTemplate, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, title, reward, days, sort_order, enabled, task_group, streak_days, streak_amount, streak_currency, streak_awarded_through FROM task_templates ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	templates := make([]TaskTemplate, 0)
	for rows.Next() {
		var (
			template TaskTemplate
			daysText string
			enabled  int
		)
		if err := rows.Scan(&template.ID, &template.Title, &template.Reward, &daysText, &template.SortOrder, &enabled, &template.TaskGroup, &template.StreakDays, &template.StreakAmount, &template.StreakCurrency, &template.streakAwardedThrough); err != nil {
			return nil, err
		}
		template.Days = parseDays(daysText)
		template.Enabled = enabled != 0
		templates = append(templates, template)
	}
	return templates, rows.Err()
}

func (s *Store) CreateTemplate(ctx context.Context, template TaskTemplate) (TaskTemplate, error) {
	if err := validateTemplate(&template); err != nil {
		return TaskTemplate{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`INSERT INTO task_templates (title, reward, days, sort_order, enabled, task_group, streak_days, streak_amount, streak_currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		template.Title, template.Reward, formatDays(template.Days), template.SortOrder, boolToInt(template.Enabled), template.TaskGroup, template.StreakDays, template.StreakAmount, template.StreakCurrency)
	if err != nil {
		return TaskTemplate{}, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return TaskTemplate{}, err
	}
	template.ID = id
	template.streakAwardedThrough = ""
	return template, nil
}

func (s *Store) UpdateTemplate(ctx context.Context, id int64, template TaskTemplate) error {
	if err := validateTemplate(&template); err != nil {
		return err
	}
	// Если настройки серии изменились — сбрасываем отметку выданной серии:
	// счётчик начинается заново по новой конфигурации.
	var (
		oldDays     int
		oldAmount   int
		oldCurrency string
		cutoff      string
	)
	err := s.db.QueryRowContext(ctx,
		"SELECT streak_days, streak_amount, streak_currency, streak_awarded_through FROM task_templates WHERE id = ?", id).
		Scan(&oldDays, &oldAmount, &oldCurrency, &cutoff)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if oldDays != template.StreakDays || oldAmount != template.StreakAmount || oldCurrency != template.StreakCurrency {
		cutoff = ""
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE task_templates SET title = ?, reward = ?, days = ?, sort_order = ?, enabled = ?, task_group = ?, streak_days = ?, streak_amount = ?, streak_currency = ?, streak_awarded_through = ? WHERE id = ?`,
		template.Title, template.Reward, formatDays(template.Days), template.SortOrder, boolToInt(template.Enabled), template.TaskGroup, template.StreakDays, template.StreakAmount, template.StreakCurrency, cutoff, id)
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

func validateTemplate(template *TaskTemplate) error {
	title := strings.TrimSpace(template.Title)
	if title == "" {
		return fmt.Errorf("%w: название задания обязательно", ErrInvalidInput)
	}
	if utf8.RuneCountInString(title) > 100 {
		return fmt.Errorf("%w: название задания длиннее 100 символов", ErrInvalidInput)
	}
	if template.Reward < 0 {
		return fmt.Errorf("%w: награда должна быть целым числом больше либо равным нулю", ErrInvalidInput)
	}
	if len(template.Days) == 0 {
		return fmt.Errorf("%w: укажите хотя бы один день недели", ErrInvalidInput)
	}
	for _, day := range template.Days {
		if day < 1 || day > 7 {
			return fmt.Errorf("%w: день недели должен быть от 1 (понедельник) до 7 (воскресенье)", ErrInvalidInput)
		}
	}
	if template.TaskGroup == "" {
		template.TaskGroup = "morning"
	}
	if template.TaskGroup != "morning" && template.TaskGroup != "evening" {
		return fmt.Errorf("%w: группа задания должна быть morning или evening", ErrInvalidInput)
	}
	if template.StreakDays < 0 || template.StreakDays > maxStreakDays {
		return fmt.Errorf("%w: дней подряд для серии должно быть от 0 до %d", ErrInvalidInput, maxStreakDays)
	}
	if template.StreakDays > 0 {
		if template.StreakAmount < 1 || template.StreakAmount > maxStreakAmount {
			return fmt.Errorf("%w: награда за серию — целое от 1 до %d", ErrInvalidInput, maxStreakAmount)
		}
	} else {
		template.StreakAmount = 0
	}
	switch template.StreakCurrency {
	case "", "bonus":
		template.StreakCurrency = "bonus"
	case "coin":
	default:
		return fmt.Errorf("%w: валюта награды за серию должна быть bonus или coin", ErrInvalidInput)
	}
	template.Title = title
	return nil
}

func isoWeekday(weekday time.Weekday) int {
	if weekday == time.Sunday {
		return 7
	}
	return int(weekday)
}

func parseDays(text string) []int {
	if strings.TrimSpace(text) == "" {
		return []int{}
	}
	parts := strings.Split(text, ",")
	days := make([]int, 0, len(parts))
	for _, part := range parts {
		if day, err := strconv.Atoi(strings.TrimSpace(part)); err == nil {
			days = append(days, day)
		}
	}
	return days
}

func formatDays(days []int) string {
	parts := make([]string, len(days))
	for i, day := range days {
		parts[i] = strconv.Itoa(day)
	}
	return strings.Join(parts, ",")
}

func boolToInt(value bool) int {
	if value {
		return 1
	}
	return 0
}
