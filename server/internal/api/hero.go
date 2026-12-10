package api

import (
	"net/http"
	"strings"
)

// GET /api/hero — состояние героя: разблокировки (выводятся из истории), профиль, последний остров.
func (s *Server) handleGetHero(w http.ResponseWriter, r *http.Request) {
	status, err := s.store.GetHeroStatus(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

// PUT /api/hero — задать имя и внешность героя (после разблокировки; смена без потери прогресса).
func (s *Server) handleSaveHero(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Name       string `json:"name"`
		Appearance string `json:"appearance"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	status, err := s.store.SaveHero(r.Context(), strings.TrimSpace(request.Name), strings.TrimSpace(request.Appearance))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

// POST /api/hero/island — запомнить выбранный ребёнком открытый остров.
func (s *Server) handleSetHeroIsland(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IslandID int64 `json:"island_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if request.IslandID <= 0 {
		writeError(w, http.StatusBadRequest, "Укажите остров")
		return
	}
	if err := s.store.SetHeroLastIsland(r.Context(), request.IslandID); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
