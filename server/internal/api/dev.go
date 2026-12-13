package api

import (
	"net/http"
	"strconv"

	"island/internal/auth"
)

// requireDev дополнительно проверяет, что режим разработчика включён (DEV_MODE).
func (s *Server) requireDev(next http.HandlerFunc) http.HandlerFunc {
	return s.requireRole(auth.RoleParent, func(w http.ResponseWriter, r *http.Request) {
		if !s.devMode {
			writeError(w, http.StatusForbidden, "Режим разработчика выключен")
			return
		}
		next(w, r)
	})
}

func (s *Server) handleDevStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": s.devMode})
}

func (s *Server) handleDevGrantCoins(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Amount int    `json:"amount"`
		OpID   string `json:"op_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := s.store.GrantCoins(r.Context(), request.Amount, request.OpID); err != nil {
		writeStoreError(w, err)
		return
	}
	balance, err := s.store.Balance(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "balance": balance})
}

func (s *Server) handleDevGrantBonuses(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Amount int    `json:"amount"`
		OpID   string `json:"op_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := s.store.GrantBonuses(r.Context(), request.Amount, request.OpID); err != nil {
		writeStoreError(w, err)
		return
	}
	summary, err := s.store.BonusSummary(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "bonus": summary.Available})
}

func (s *Server) handleDevSetIsland(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IslandID int64 `json:"island_id"`
		Unlocked bool  `json:"unlocked"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := s.store.SetIslandUnlocked(r.Context(), request.IslandID, request.Unlocked); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "unlocked": request.Unlocked})
}

func (s *Server) handleDevPreviewDay(w http.ResponseWriter, r *http.Request) {
	weekday, err := strconv.Atoi(r.URL.Query().Get("weekday"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "Укажите день недели (1–7)")
		return
	}
	tasks, err := s.store.PreviewDayTasks(r.Context(), weekday)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"weekday": weekday, "tasks": tasks})
}

func (s *Server) handleDevSetHero(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Unlocked bool `json:"unlocked"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := s.store.SetDevHeroUnlocked(r.Context(), request.Unlocked); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "unlocked": request.Unlocked})
}

func (s *Server) handleDevFillIsland(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IslandID int64 `json:"island_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	outcome, err := s.store.FillIsland(r.Context(), request.IslandID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, outcome)
}
