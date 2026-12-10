package api

import (
	"net/http"
	"strings"
	"unicode/utf8"

	"island/internal/store"
)

const rewardRequestsLimit = 200

const maxRewardDescriptionRunes = 300
const maxRewardConditionsRunes = 300

type rewardInput struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Type        string `json:"type"`
	PriceBonus  int    `json:"price_bonus"`
	Conditions  string `json:"conditions"`
	Icon        string `json:"icon"`
	SortOrder   int    `json:"sort_order"`
	Enabled     *bool  `json:"enabled"`
}

func (in rewardInput) toReward() store.Reward {
	enabled := true
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	return store.Reward{
		Title:       strings.TrimSpace(in.Title),
		Description: truncateRunes(strings.TrimSpace(in.Description), maxRewardDescriptionRunes),
		Type:        in.Type,
		PriceBonus:  in.PriceBonus,
		Conditions:  truncateRunes(strings.TrimSpace(in.Conditions), maxRewardConditionsRunes),
		Icon:        strings.TrimSpace(in.Icon),
		Enabled:     enabled,
		SortOrder:   in.SortOrder,
	}
}

func truncateRunes(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}
	return string(runes[:limit])
}

// GET /api/rewards — ребёнку виден только включённый каталог.
func (s *Server) handleListRewards(w http.ResponseWriter, r *http.Request) {
	rewards, err := s.store.ListRewards(r.Context(), true)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rewards)
}

// POST /api/rewards/requests — запрос награды с резервированием цены (идемпотентен по op_id).
func (s *Server) handleCreateRewardRequest(w http.ResponseWriter, r *http.Request) {
	var request struct {
		RewardID int64  `json:"reward_id"`
		OpID     string `json:"op_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	opID := strings.TrimSpace(request.OpID)
	if request.RewardID <= 0 {
		writeError(w, http.StatusBadRequest, "Укажите награду")
		return
	}
	if opID == "" || len(opID) > 64 {
		writeError(w, http.StatusBadRequest, "Нужен идентификатор операции (op_id)")
		return
	}
	created, err := s.store.CreateRewardRequest(r.Context(), request.RewardID, opID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

// GET /api/rewards/requests — свои заявки ребёнка с историей.
func (s *Server) handleListMyRewardRequests(w http.ResponseWriter, r *http.Request) {
	requests, err := s.store.ListRewardRequests(r.Context(), rewardRequestsLimit)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, requests)
}

// POST /api/rewards/requests/{id}/cancel — ребёнок отменяет свой запрос из состояния «запрошено».
func (s *Server) handleCancelOwnRewardRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	request, err := s.store.CancelOwnRequest(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, request)
}

// GET /api/dream — главная мечта ребёнка (null, если не выбрана).
func (s *Server) handleGetDream(w http.ResponseWriter, r *http.Request) {
	dream, err := s.store.GetDream(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	if dream == nil {
		writeJSON(w, http.StatusOK, map[string]any{"dream": nil})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"dream": dream})
}

// POST /api/dream — выбрать главную мечту из доступных наград.
func (s *Server) handleSetDream(w http.ResponseWriter, r *http.Request) {
	var request struct {
		RewardID int64 `json:"reward_id"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if request.RewardID <= 0 {
		writeError(w, http.StatusBadRequest, "Укажите награду")
		return
	}
	dream, err := s.store.SetDream(r.Context(), request.RewardID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"dream": dream})
}

// GET /api/parent/rewards — все награды, включая отключённые.
func (s *Server) handleParentRewards(w http.ResponseWriter, r *http.Request) {
	rewards, err := s.store.ListRewards(r.Context(), false)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, rewards)
}

func (s *Server) handleCreateReward(w http.ResponseWriter, r *http.Request) {
	var input rewardInput
	if !decodeJSON(w, r, &input) {
		return
	}
	created, err := s.store.CreateReward(r.Context(), input.toReward())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (s *Server) handleUpdateReward(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var input rewardInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := s.store.UpdateReward(r.Context(), id, input.toReward()); err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// GET /api/parent/reward-requests — очередь заявок и история обменов.
func (s *Server) handleParentRewardRequests(w http.ResponseWriter, r *http.Request) {
	requests, err := s.store.ListRewardRequests(r.Context(), rewardRequestsLimit)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, requests)
}

// POST /api/parent/reward-requests/{id}/schedule — согласовать выдачу, опционально дата и комментарий.
func (s *Server) handleScheduleRewardRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var request struct {
		Date    string `json:"date"`
		Comment string `json:"comment"`
	}
	if r.ContentLength > 0 {
		if !decodeJSON(w, r, &request) {
			return
		}
	}
	comment := strings.TrimSpace(request.Comment)
	if utf8.RuneCountInString(comment) > 200 {
		writeError(w, http.StatusBadRequest, "Комментарий слишком длинный (до 200 символов)")
		return
	}
	scheduled, err := s.store.ScheduleRewardRequest(r.Context(), id, strings.TrimSpace(request.Date), comment)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, scheduled)
}

// POST /api/parent/reward-requests/{id}/fulfill — зафиксировать выдачу (списание бонусов).
func (s *Server) handleFulfillRewardRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	request, err := s.store.FulfillRewardRequest(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, request)
}

// POST /api/parent/reward-requests/{id}/cancel — отменить заявку родителя.
func (s *Server) handleCancelRewardRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	request, err := s.store.CancelRewardRequest(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, request)
}
