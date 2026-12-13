package api

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"time"

	"island/internal/store"
)

const maxImportSize = 64 << 20

// GET /api/settings — публичная настройка оформления приложения: нужна даже на экране входа,
// до авторизации (отдаёт только имя скина, ничего чувствительного).
func (s *Server) handleGetSkin(w http.ResponseWriter, r *http.Request) {
	skin, err := s.store.Skin(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"skin": skin})
}

// GET /api/parent/settings — настройки семьи.
func (s *Server) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	amount, err := s.store.IslandBonusAmount(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	skin, err := s.store.Skin(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"island_bonus_amount": amount, "skin": skin})
}

// PUT /api/parent/settings — настройки семьи: количество бонусов за прохождение острова
// и оформление приложения. Поля необязательны — сохраняется только переданное.
func (s *Server) handlePutSettings(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IslandBonusAmount int    `json:"island_bonus_amount"`
		Skin              string `json:"skin"`
	}
	if !decodeJSON(w, r, &request) {
		return
	}
	if request.IslandBonusAmount == 0 && request.Skin == "" {
		writeError(w, http.StatusBadRequest, "Не передано ни одной настройки")
		return
	}
	// Скин проверяем первым: при невалидном значении ничего не сохраняем.
	if request.Skin != "" {
		if err := s.store.SetSkin(r.Context(), request.Skin); err != nil {
			writeStoreError(w, err)
			return
		}
	}
	if request.IslandBonusAmount != 0 {
		if err := s.store.SetIslandBonusAmount(r.Context(), request.IslandBonusAmount); err != nil {
			writeStoreError(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// GET /api/parent/backup/export — скачать консистентный снимок базы данных.
func (s *Server) handleExportBackup(w http.ResponseWriter, r *http.Request) {
	name := fmt.Sprintf("backup-export-%d.db", time.Now().Unix())
	path, err := s.store.CreateBackupFile(r.Context(), name)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	defer os.Remove(path)

	file, err := os.Open(path)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	defer file.Close()

	info, err := file.Stat()
	if err != nil {
		writeInternalError(w, err)
		return
	}
	filename := fmt.Sprintf("island-backup-%s.db", time.Now().Format("2006-01-02-150405"))
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Content-Length", strconv.FormatInt(info.Size(), 10))
	w.Header().Set("Cache-Control", "no-store")
	if _, err := io.Copy(w, file); err != nil {
		log.Printf("api: выгрузка бэкапа прервана: %v", err)
	}
}

// POST /api/parent/backup/import — заменить данные игры загруженной копией (multipart, поле file).
func (s *Server) handleImportBackup(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "Некорректная отправка файла")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "Файл не найден")
		return
	}
	defer file.Close()
	if header.Size <= 0 || header.Size > maxImportSize {
		writeError(w, http.StatusBadRequest, fmt.Sprintf("Файл должен быть не больше %d МБ", maxImportSize>>20))
		return
	}

	tmpName := fmt.Sprintf("import-%d.db", time.Now().UnixNano())
	tmpPath, err := s.store.TempFilePath(tmpName)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	defer os.Remove(tmpPath)

	out, err := os.OpenFile(tmpPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		writeInternalError(w, err)
		return
	}
	_, copyErr := io.Copy(out, io.LimitReader(file, maxImportSize+1))
	closeErr := out.Close()
	if copyErr != nil {
		writeInternalError(w, copyErr)
		return
	}
	if closeErr != nil {
		writeInternalError(w, closeErr)
		return
	}

	if err := store.ValidateBackupFile(tmpPath); err != nil {
		writeStoreError(w, err)
		return
	}
	if err := s.store.ReplaceDatabase(tmpPath); err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status":  "ok",
		"message": "Данные заменены. Войдите заново.",
	})
}
