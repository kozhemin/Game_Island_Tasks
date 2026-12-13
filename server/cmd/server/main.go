package main

import (
	"context"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	_ "time/tzdata"

	"island/internal/api"
	"island/internal/auth"
	"island/internal/config"
	"island/internal/store"
	"island/internal/web"
)

func main() {
	cfg := config.Load()

	gameStore, err := store.Open(cfg.DataDir)
	if err != nil {
		log.Fatalf("база данных: %v", err)
	}
	defer gameStore.Close()

	if err := gameStore.EnsureTodayTasks(context.Background(), time.Now()); err != nil {
		log.Printf("генерация заданий на сегодня: %v", err)
	}

	authManager := auth.NewManager(cfg.ParentLogin, cfg.ParentPassword, cfg.ChildLogin, cfg.ChildPassword, gameStore)
	apiServer := api.New(gameStore, authManager)
	apiServer.SetDevMode(cfg.DevMode)
	if cfg.DevMode {
		log.Printf("Режим разработчика включён (DEV_MODE): вкладка «Разработчик» в родительском кабинете")
	}

	mux := http.NewServeMux()
	apiServer.Register(mux)

	dist, err := fs.Sub(web.FS, "dist")
	if err != nil {
		log.Fatal(err)
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("ok"))
	})
	fileServer := http.FileServerFS(dist)
	mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Имя index.html не хешируется: без no-cache устройство могло бы оставить старую сборку после обновления.
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		// FileServer не знает про .webmanifest и отдаёт text/plain; манифесту нужен его MIME.
		if strings.HasSuffix(r.URL.Path, ".webmanifest") {
			w.Header().Set("Content-Type", "application/manifest+json; charset=utf-8")
		}
		fileServer.ServeHTTP(w, r)
	}))

	log.Printf("Остров дел: сервер запущен на http://localhost:%s, данные в %s", cfg.Port, cfg.DataDir)
	log.Fatal(http.ListenAndServe(":"+cfg.Port, mux))
}
