package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"island/internal/store"
)

const maxCommentRunes = 200
const walletOpsLimit = 50

// История родительского кабинета: по умолчанию — текущая календарная неделя (пн–сегодня);
// произвольный период ограничен годом.
const historyMaxDays = 366

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Login    string `json:"login"`
		Password string `json:"password"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	session, ok := s.auth.Login(r.Context(), strings.TrimSpace(request.Login), request.Password)
	if !ok {
		writeError(w, http.StatusUnauthorized, "Неверный логин или пароль")
		return
	}
	setSessionCookie(w, session.Token, int((30 * 24 * time.Hour).Seconds()))
	writeJSON(w, http.StatusOK, map[string]string{"role": session.Role, "login": session.Login})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(sessionCookieName); err == nil {
		s.auth.Logout(r.Context(), cookie.Value)
	}
	setSessionCookie(w, "", -1)
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func setSessionCookie(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   maxAge,
	})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	session, ok := s.session(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "Нужно войти в аккаунт")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"role": session.Role, "login": session.Login})
}

func (s *Server) handleTodayTasks(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	if err := s.store.EnsureTodayTasks(r.Context(), now); err != nil {
		writeInternalError(w, err)
		return
	}
	tasks, err := s.store.ListTodayTasks(r.Context(), now)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, tasks)
}

func (s *Server) handleSubmitTask(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := s.store.SubmitTask(r.Context(), id, time.Now()); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": store.StatusPending})
}

func (s *Server) handleWallet(w http.ResponseWriter, r *http.Request) {
	balance, err := s.store.Balance(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	coinsEarned, coinsSpent, err := s.store.WalletTotals(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	summary, err := s.store.BonusSummary(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	operations, err := s.store.ListWalletOps(r.Context(), walletOpsLimit)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	operationsTotal, err := s.store.CountWalletOps(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	islandBonus, err := s.store.IslandBonusAmount(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"balance":             balance,
		"coins_earned":        coinsEarned,
		"coins_spent":         coinsSpent,
		"bonus":               summary.Available,
		"bonus_earned":        summary.Earned,
		"bonus_spent":         summary.Spent,
		"bonus_reserved":      summary.Reserved,
		"island_bonus_amount": islandBonus,
		"operations":          operations,
		"operations_total":    operationsTotal,
	})
}

func (s *Server) handleCatalog(w http.ResponseWriter, r *http.Request) {
	var islandID int64
	if raw := r.URL.Query().Get("island_id"); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			writeError(w, http.StatusBadRequest, "Неверный идентификатор острова")
			return
		}
		islandID = parsed
	}
	items, err := s.store.ListCatalog(r.Context(), islandID)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, items)
}

func (s *Server) handlePurchase(w http.ResponseWriter, r *http.Request) {
	var request struct {
		CatalogItemID int64  `json:"catalog_item_id"`
		OpID          string `json:"op_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	opID := strings.TrimSpace(request.OpID)
	if request.CatalogItemID <= 0 {
		writeError(w, http.StatusBadRequest, "Укажите предмет")
		return
	}
	if opID == "" || len(opID) > 64 {
		writeError(w, http.StatusBadRequest, "Нужен идентификатор операции (op_id)")
		return
	}
	item, err := s.store.Purchase(r.Context(), request.CatalogItemID, opID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func (s *Server) handleIslands(w http.ResponseWriter, r *http.Request) {
	islands, err := s.store.ListIslands(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, islands)
}

func (s *Server) handleItems(w http.ResponseWriter, r *http.Request) {
	items, err := s.store.ListChildItems(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, items)
}

func (s *Server) handlePlaceItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var request struct {
		Slot int `json:"slot"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	outcome, err := s.store.PlaceItem(r.Context(), id, request.Slot)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	response := map[string]any{"slot": request.Slot}
	if outcome.BonusAwarded {
		response["bonus_awarded"] = true
		response["bonus_amount"] = outcome.BonusAmount
		if outcome.UnlockedIsland != "" {
			response["unlocked_island"] = outcome.UnlockedIsland
		}
	}
	if outcome.IslandFull {
		response["island_full"] = true
		response["different_kinds"] = outcome.DifferentKinds
		response["required_different"] = outcome.RequiredDifferent
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleStashItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := s.store.StashItem(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"slot": nil})
}

func (s *Server) handlePendingTasks(w http.ResponseWriter, r *http.Request) {
	tasks, err := s.store.ListPendingTasks(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, tasks)
}

func (s *Server) handleHistory(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	fromText := strings.TrimSpace(query.Get("from"))
	toText := strings.TrimSpace(query.Get("to"))

	var fromDay, toDay string
	switch {
	case fromText == "" && toText == "":
		fromDay, toDay = store.TaskWeekRange(time.Now())
	case fromText == "" || toText == "":
		writeError(w, http.StatusBadRequest, "Укажите обе даты периода")
		return
	default:
		fromParsed, fromErr := time.Parse("2006-01-02", fromText)
		toParsed, toErr := time.Parse("2006-01-02", toText)
		if fromErr != nil || toErr != nil {
			writeError(w, http.StatusBadRequest, "Дата периода должна быть в формате ГГГГ-ММ-ДД")
			return
		}
		if fromParsed.After(toParsed) {
			writeError(w, http.StatusBadRequest, "Дата начала периода позже её конца")
			return
		}
		if int(toParsed.Sub(fromParsed).Hours()/24)+1 > historyMaxDays {
			writeError(w, http.StatusBadRequest, "Период не может быть длиннее года")
			return
		}
		fromDay, toDay = fromText, toText
	}

	tasks, err := s.store.ListTasksBetween(r.Context(), fromDay, toDay)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	// Движения монет без привязки к заданию (покупки, серии): начисления за задания
	// уже видны в строках заданий и из журнала исключены.
	operations, err := s.store.WalletOpsBetween(r.Context(), fromDay, toDay)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"from":       fromDay,
		"to":         toDay,
		"tasks":      tasks,
		"operations": operations,
	})
}

func (s *Server) handleConfirmTask(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	outcome, err := s.store.ConfirmTask(r.Context(), id, time.Now())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	response := map[string]any{"status": store.StatusConfirmed, "awarded": outcome.Confirmed}
	if outcome.StreakAmount > 0 {
		response["streak_amount"] = outcome.StreakAmount
		response["streak_currency"] = outcome.StreakCurrency
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleRejectTask(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var request struct {
		Comment string `json:"comment"`
	}
	if r.ContentLength > 0 {
		if !decodeJSON(w, r, &request) {
			return
		}
	}
	comment := strings.TrimSpace(request.Comment)
	if utf8.RuneCountInString(comment) > maxCommentRunes {
		writeError(w, http.StatusBadRequest, "Комментарий слишком длинный (до 200 символов)")
		return
	}
	if err := s.store.RejectTask(r.Context(), id, comment); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": store.StatusNew})
}

func (s *Server) handleListTemplates(w http.ResponseWriter, r *http.Request) {
	templates, err := s.store.ListTemplates(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, templates)
}

func (s *Server) handleParentIsland(w http.ResponseWriter, r *http.Request) {
	islands, err := s.store.ListAllIslands(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	items, err := s.store.ListChildItems(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	catalog, err := s.store.ListCatalog(r.Context(), 0)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"islands": islands, "items": items, "catalog": catalog})
}

func (s *Server) handleParentBonuses(w http.ResponseWriter, r *http.Request) {
	summary, err := s.store.BonusSummary(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	entries, err := s.store.ListBonusEntries(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"bonus":    summary.Available,
		"earned":   summary.Earned,
		"spent":    summary.Spent,
		"reserved": summary.Reserved,
		"entries":  entries,
	})
}

type templateRequest struct {
	Title          string `json:"title"`
	Reward         int    `json:"reward"`
	Days           []int  `json:"days"`
	SortOrder      int    `json:"sort_order"`
	Enabled        *bool  `json:"enabled"`
	TaskGroup      string `json:"task_group"`
	StreakDays     int    `json:"streak_days"`
	StreakAmount   int    `json:"streak_amount"`
	StreakCurrency string `json:"streak_currency"`
}

func (req templateRequest) toTemplate() store.TaskTemplate {
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	return store.TaskTemplate{
		Title:          req.Title,
		Reward:         req.Reward,
		Days:           req.Days,
		SortOrder:      req.SortOrder,
		Enabled:        enabled,
		TaskGroup:      req.TaskGroup,
		StreakDays:     req.StreakDays,
		StreakAmount:   req.StreakAmount,
		StreakCurrency: req.StreakCurrency,
	}
}

func (s *Server) handleCreateTemplate(w http.ResponseWriter, r *http.Request) {
	var request templateRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	created, err := s.store.CreateTemplate(r.Context(), request.toTemplate())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (s *Server) handleUpdateTemplate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var request templateRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := s.store.UpdateTemplate(r.Context(), id, request.toTemplate()); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
