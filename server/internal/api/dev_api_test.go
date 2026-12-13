package api

import (
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"testing"

	"island/internal/auth"
	"island/internal/store"
)

func newTestServerWithMode(t *testing.T, devMode bool) *httptest.Server {
	t.Helper()

	gameStore, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { gameStore.Close() })

	authManager := auth.NewManager("parent", "p1", "child", "c1", gameStore)
	server := New(gameStore, authManager)
	server.SetDevMode(devMode)

	mux := http.NewServeMux()
	server.Register(mux)

	testServer := httptest.NewServer(mux)
	t.Cleanup(testServer.Close)
	return testServer
}

func TestDevEndpointsGated(t *testing.T) {
	testServer := newTestServer(t) // режим разработчика выключен
	parent := login(t, testServer, "parent", "p1")
	child := login(t, testServer, "child", "c1")

	status := decodeBody[map[string]any](t, getJSON(t, parent, testServer.URL+"/api/dev/status"))
	if status["enabled"] != false {
		t.Fatalf("статус режима: %+v", status)
	}

	response := postJSON(t, parent, testServer.URL+"/api/dev/grant-coins", map[string]any{"amount": 100, "op_id": "dev-x"})
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("выдача при выключенном режиме: статус %d", response.StatusCode)
	}

	response = postJSON(t, child, testServer.URL+"/api/dev/grant-coins", map[string]any{"amount": 100, "op_id": "dev-x"})
	if response.StatusCode != http.StatusForbidden {
		t.Fatalf("выдача ребёнком: статус %d", response.StatusCode)
	}

	jar, _ := cookiejar.New(nil)
	anonymous := &http.Client{Jar: jar}
	response = postJSON(t, anonymous, testServer.URL+"/api/dev/grant-coins", map[string]any{"amount": 100, "op_id": "dev-x"})
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatalf("выдача без входа: статус %d", response.StatusCode)
	}
}

func TestDevGrantFlow(t *testing.T) {
	testServer := newTestServerWithMode(t, true)
	parent := login(t, testServer, "parent", "p1")
	child := login(t, testServer, "child", "c1")

	status := decodeBody[map[string]any](t, getJSON(t, parent, testServer.URL+"/api/dev/status"))
	if status["enabled"] != true {
		t.Fatalf("статус режима: %+v", status)
	}

	grant := decodeBody[map[string]any](t, postJSON(t, parent, testServer.URL+"/api/dev/grant-coins",
		map[string]any{"amount": 100, "op_id": "dev-coins-1"}))
	if grant["balance"] != float64(100) {
		t.Fatalf("выдача монет: %+v", grant)
	}

	// Повтор того же op_id — идемпотентен.
	grant = decodeBody[map[string]any](t, postJSON(t, parent, testServer.URL+"/api/dev/grant-coins",
		map[string]any{"amount": 100, "op_id": "dev-coins-1"}))
	if grant["balance"] != float64(100) {
		t.Fatalf("повтор выдачи монет: %+v", grant)
	}

	// Неверная сумма отклоняется.
	response := postJSON(t, parent, testServer.URL+"/api/dev/grant-coins", map[string]any{"amount": 0, "op_id": "dev-x"})
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("нулевая сумма: статус %d", response.StatusCode)
	}

	bonus := decodeBody[map[string]any](t, postJSON(t, parent, testServer.URL+"/api/dev/grant-bonuses",
		map[string]any{"amount": 50, "op_id": "dev-bonuses-1"}))
	if bonus["bonus"] != float64(50) {
		t.Fatalf("выдача бонусов: %+v", bonus)
	}

	// Предпросмотр субботы: только ежедневные задания, без школьного.
	preview := decodeBody[map[string]any](t, getJSON(t, parent, testServer.URL+"/api/dev/preview-day?weekday=6"))
	tasks, _ := preview["tasks"].([]any)
	if len(tasks) != 4 {
		t.Fatalf("предпросмотр субботы: %+v", preview)
	}

	// Открытие героя в обход порога подтверждений.
	heroBefore := decodeBody[map[string]any](t, getJSON(t, child, testServer.URL+"/api/hero"))
	if heroBefore["unlocked"] != false {
		t.Fatalf("герой до режима разработчика: %+v", heroBefore)
	}
	postJSON(t, parent, testServer.URL+"/api/dev/hero", map[string]any{"unlocked": true})
	heroAfter := decodeBody[map[string]any](t, getJSON(t, child, testServer.URL+"/api/hero"))
	if heroAfter["unlocked"] != true {
		t.Fatalf("герой после режима разработчика: %+v", heroAfter)
	}

	// Демо-заполнение главного острова: бонус и открытие ледяного.
	islandView := decodeBody[map[string]any](t, getJSON(t, parent, testServer.URL+"/api/parent/island"))
	islands, _ := islandView["islands"].([]any)
	mainID := islands[0].(map[string]any)["id"]

	filled := decodeBody[map[string]any](t, postJSON(t, parent, testServer.URL+"/api/dev/fill-island",
		map[string]any{"island_id": mainID}))
	if filled["added"] != float64(16) || filled["bonus_awarded"] != true {
		t.Fatalf("демо-заполнение: %+v", filled)
	}

	// Вкладка «Остров» у родителя содержит каталог.
	catalog, _ := islandView["catalog"].([]any)
	if len(catalog) == 0 {
		t.Fatal("родительский вид острова должен содержать каталог")
	}
}

func TestTemplateStreakViaAPI(t *testing.T) {
	testServer := newTestServer(t)
	parent := login(t, testServer, "parent", "p1")

	response := postJSON(t, parent, testServer.URL+"/api/parent/templates", map[string]any{
		"title": "Серия-тест", "reward": 5, "days": []int{7}, "sort_order": 1,
		"enabled": true, "task_group": "morning", "streak_days": 3, "streak_amount": 40, "streak_currency": "bonus",
	})
	requireStatus(t, response, http.StatusCreated)
	created := decodeBody[map[string]any](t, response)
	if created["streak_days"] != float64(3) || created["streak_amount"] != float64(40) || created["streak_currency"] != "bonus" {
		t.Fatalf("созданный шаблон: %+v", created)
	}

	response = getJSON(t, parent, testServer.URL+"/api/parent/templates")
	templates := decodeBody[[]map[string]any](t, response)
	for _, template := range templates {
		if template["title"] != "Серия-тест" {
			continue
		}
		if template["streak_days"] != float64(3) || template["streak_amount"] != float64(40) || template["streak_currency"] != "bonus" {
			t.Fatalf("шаблон из списка: %+v", template)
		}
		return
	}
	t.Fatal("шаблон «Серия-тест» не найден в списке")
}
