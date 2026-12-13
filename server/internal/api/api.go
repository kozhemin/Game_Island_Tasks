package api

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"

	"island/internal/auth"
	"island/internal/store"
)

const sessionCookieName = "island_session"

type Server struct {
	store   *store.Store
	auth    *auth.Manager
	devMode bool
}

func New(store *store.Store, authManager *auth.Manager) *Server {
	return &Server{store: store, auth: authManager}
}

// SetDevMode включает режим разработчика (эндпоинты /api/dev/*, кроме статуса).
func (s *Server) SetDevMode(enabled bool) {
	s.devMode = enabled
}

func (s *Server) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/auth/me", s.requireAny(s.handleMe))

	mux.HandleFunc("GET /api/tasks/today", s.requireRole(auth.RoleChild, s.handleTodayTasks))
	mux.HandleFunc("POST /api/tasks/{id}/submit", s.requireRole(auth.RoleChild, s.handleSubmitTask))

	mux.HandleFunc("GET /api/wallet", s.requireAny(s.handleWallet))
	mux.HandleFunc("GET /api/shop/catalog", s.requireAny(s.handleCatalog))
	mux.HandleFunc("POST /api/shop/purchase", s.requireRole(auth.RoleChild, s.handlePurchase))
	mux.HandleFunc("GET /api/islands", s.requireRole(auth.RoleChild, s.handleIslands))
	mux.HandleFunc("GET /api/items", s.requireRole(auth.RoleChild, s.handleItems))
	mux.HandleFunc("POST /api/items/{id}/place", s.requireRole(auth.RoleChild, s.handlePlaceItem))
	mux.HandleFunc("POST /api/items/{id}/stash", s.requireRole(auth.RoleChild, s.handleStashItem))

	mux.HandleFunc("GET /api/rewards", s.requireRole(auth.RoleChild, s.handleListRewards))
	mux.HandleFunc("POST /api/rewards/requests", s.requireRole(auth.RoleChild, s.handleCreateRewardRequest))
	mux.HandleFunc("GET /api/rewards/requests", s.requireRole(auth.RoleChild, s.handleListMyRewardRequests))
	mux.HandleFunc("POST /api/rewards/requests/{id}/cancel", s.requireRole(auth.RoleChild, s.handleCancelOwnRewardRequest))
	mux.HandleFunc("GET /api/dream", s.requireRole(auth.RoleChild, s.handleGetDream))
	mux.HandleFunc("POST /api/dream", s.requireRole(auth.RoleChild, s.handleSetDream))

	mux.HandleFunc("GET /api/hero", s.requireRole(auth.RoleChild, s.handleGetHero))
	mux.HandleFunc("PUT /api/hero", s.requireRole(auth.RoleChild, s.handleSaveHero))
	mux.HandleFunc("POST /api/hero/island", s.requireRole(auth.RoleChild, s.handleSetHeroIsland))

	mux.HandleFunc("GET /api/parent/tasks/pending", s.requireRole(auth.RoleParent, s.handlePendingTasks))
	mux.HandleFunc("GET /api/parent/history", s.requireRole(auth.RoleParent, s.handleHistory))
	mux.HandleFunc("POST /api/parent/tasks/{id}/confirm", s.requireRole(auth.RoleParent, s.handleConfirmTask))
	mux.HandleFunc("POST /api/parent/tasks/{id}/reject", s.requireRole(auth.RoleParent, s.handleRejectTask))
	mux.HandleFunc("GET /api/parent/templates", s.requireRole(auth.RoleParent, s.handleListTemplates))
	mux.HandleFunc("POST /api/parent/templates", s.requireRole(auth.RoleParent, s.handleCreateTemplate))
	mux.HandleFunc("PUT /api/parent/templates/{id}", s.requireRole(auth.RoleParent, s.handleUpdateTemplate))
	mux.HandleFunc("GET /api/parent/island", s.requireRole(auth.RoleParent, s.handleParentIsland))
	mux.HandleFunc("GET /api/parent/bonuses", s.requireRole(auth.RoleParent, s.handleParentBonuses))

	mux.HandleFunc("GET /api/parent/rewards", s.requireRole(auth.RoleParent, s.handleParentRewards))
	mux.HandleFunc("POST /api/parent/rewards", s.requireRole(auth.RoleParent, s.handleCreateReward))
	mux.HandleFunc("PUT /api/parent/rewards/{id}", s.requireRole(auth.RoleParent, s.handleUpdateReward))
	mux.HandleFunc("GET /api/parent/reward-requests", s.requireRole(auth.RoleParent, s.handleParentRewardRequests))
	mux.HandleFunc("POST /api/parent/reward-requests/{id}/schedule", s.requireRole(auth.RoleParent, s.handleScheduleRewardRequest))
	mux.HandleFunc("POST /api/parent/reward-requests/{id}/fulfill", s.requireRole(auth.RoleParent, s.handleFulfillRewardRequest))
	mux.HandleFunc("POST /api/parent/reward-requests/{id}/cancel", s.requireRole(auth.RoleParent, s.handleCancelRewardRequest))

	// Публичный: экран входа показывает оформление до авторизации.
	mux.HandleFunc("GET /api/settings", s.handleGetSkin)

	mux.HandleFunc("GET /api/parent/settings", s.requireRole(auth.RoleParent, s.handleGetSettings))
	mux.HandleFunc("PUT /api/parent/settings", s.requireRole(auth.RoleParent, s.handlePutSettings))
	mux.HandleFunc("GET /api/parent/backup/export", s.requireRole(auth.RoleParent, s.handleExportBackup))
	mux.HandleFunc("POST /api/parent/backup/import", s.requireRole(auth.RoleParent, s.handleImportBackup))

	mux.HandleFunc("GET /api/dev/status", s.requireRole(auth.RoleParent, s.handleDevStatus))
	mux.HandleFunc("POST /api/dev/grant-coins", s.requireDev(s.handleDevGrantCoins))
	mux.HandleFunc("POST /api/dev/grant-bonuses", s.requireDev(s.handleDevGrantBonuses))
	mux.HandleFunc("POST /api/dev/island", s.requireDev(s.handleDevSetIsland))
	mux.HandleFunc("GET /api/dev/preview-day", s.requireDev(s.handleDevPreviewDay))
	mux.HandleFunc("POST /api/dev/hero", s.requireDev(s.handleDevSetHero))
	mux.HandleFunc("POST /api/dev/fill-island", s.requireDev(s.handleDevFillIsland))
}

func (s *Server) requireAny(next http.HandlerFunc) http.HandlerFunc {
	return s.requireRole("", next)
}

func (s *Server) requireRole(role string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		session, ok := s.session(r)
		if !ok {
			writeError(w, http.StatusUnauthorized, "Нужно войти в аккаунт")
			return
		}
		if role != "" && session.Role != role {
			writeError(w, http.StatusForbidden, "Недостаточно прав")
			return
		}
		next(w, r)
	}
}

func (s *Server) session(r *http.Request) (auth.Session, bool) {
	cookie, err := r.Cookie(sessionCookieName)
	if err != nil {
		return auth.Session{}, false
	}
	return s.auth.Session(r.Context(), cookie.Value)
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("api: не удалось отправить ответ: %v", err)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeInternalError(w http.ResponseWriter, err error) {
	log.Printf("api: %v", err)
	writeError(w, http.StatusInternalServerError, "Внутренняя ошибка сервера")
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(target); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректный запрос")
		return false
	}
	return true
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "Неверный идентификатор")
		return 0, false
	}
	return id, true
}

func writeStoreError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "Не найдено")
	case errors.Is(err, store.ErrInsufficientFunds):
		writeError(w, http.StatusBadRequest, "Недостаточно монет")
	case errors.Is(err, store.ErrInsufficientBonus):
		writeError(w, http.StatusBadRequest, "Недостаточно бонусов для этой награды")
	case errors.Is(err, store.ErrRewardDisabled):
		writeError(w, http.StatusConflict, "Награда отключена родителем — попросите выбрать другую")
	case errors.Is(err, store.ErrActiveRequest):
		writeError(w, http.StatusConflict, "По этой награде уже есть активная заявка")
	case errors.Is(err, store.ErrHeroLocked):
		writeError(w, http.StatusConflict, err.Error())
	case errors.Is(err, store.ErrSlotTaken):
		writeError(w, http.StatusConflict, "Это место уже занято")
	case errors.Is(err, store.ErrSlotOutOfRange),
		errors.Is(err, store.ErrInvalidInput),
		errors.Is(err, store.ErrPastDate):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, store.ErrWrongStatus):
		writeError(w, http.StatusConflict, err.Error())
	default:
		writeInternalError(w, err)
	}
}
