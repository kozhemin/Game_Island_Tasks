package main

import (
	"context"
	"io/fs"
	"log"
	"net/http"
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

	mux := http.NewServeMux()
	apiServer.Register(mux)

	dist, err := fs.Sub(web.FS, "dist")
	if err != nil {
		log.Fatal(err)
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("ok"))
	})
	mux.Handle("/", http.FileServerFS(dist))

	log.Printf("Остров дел: сервер запущен на http://localhost:%s, данные в %s", cfg.Port, cfg.DataDir)
	log.Fatal(http.ListenAndServe(":"+cfg.Port, mux))
}
