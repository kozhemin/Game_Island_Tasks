package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"island/internal/auth"
	"island/internal/store"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()

	gameStore, err := store.Open(t.TempDir())
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { gameStore.Close() })

	authManager := auth.NewManager("parent", "p1", "child", "c1", gameStore)
	server := New(gameStore, authManager)

	mux := http.NewServeMux()
	server.Register(mux)

	testServer := httptest.NewServer(mux)
	t.Cleanup(testServer.Close)
	return testServer
}

func login(t *testing.T, testServer *httptest.Server, loginName, password string) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Jar: jar}
	response := postJSON(t, client, testServer.URL+"/api/auth/login", map[string]string{"login": loginName, "password": password})
	if response.StatusCode != http.StatusOK {
		t.Fatalf("вход %s: статус %d", loginName, response.StatusCode)
	}
	return client
}

func postJSON(t *testing.T, client *http.Client, url string, body any) *http.Response {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	response, err := client.Post(url, "application/json", bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { response.Body.Close() })
	return response
}

func putJSON(t *testing.T, client *http.Client, url string, body any) *http.Response {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	request, err := http.NewRequest(http.MethodPut, url, bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { response.Body.Close() })
	return response
}

func getJSON(t *testing.T, client *http.Client, url string) *http.Response {
	t.Helper()
	response, err := client.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { response.Body.Close() })
	return response
}

func decodeBody[T any](t *testing.T, response *http.Response) T {
	t.Helper()
	var value T
	if err := json.NewDecoder(response.Body).Decode(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

func requireStatus(t *testing.T, response *http.Response, expected int) {
	t.Helper()
	if response.StatusCode != expected {
		t.Fatalf("статус %d, ожидалось %d", response.StatusCode, expected)
	}
}

func TestLoginAndRoles(t *testing.T) {
	testServer := newTestServer(t)

	anonymous := &http.Client{}
	response, err := anonymous.Get(testServer.URL + "/api/tasks/today")
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	requireStatus(t, response, http.StatusUnauthorized)

	response = postJSON(t, anonymous, testServer.URL+"/api/auth/login", map[string]string{"login": "child", "password": "wrong"})
	requireStatus(t, response, http.StatusUnauthorized)

	child := login(t, testServer, "child", "c1")

	response = getJSON(t, child, testServer.URL+"/api/auth/me")
	requireStatus(t, response, http.StatusOK)
	me := decodeBody[map[string]string](t, response)
	if me["role"] != auth.RoleChild {
		t.Fatalf("роль %q, ожидалось child", me["role"])
	}

	response = getJSON(t, child, testServer.URL+"/api/parent/tasks/pending")
	requireStatus(t, response, http.StatusForbidden)

	response = postJSON(t, child, testServer.URL+"/api/parent/tasks/1/confirm", map[string]any{})
	requireStatus(t, response, http.StatusForbidden)

	parent := login(t, testServer, "parent", "p1")
	response = getJSON(t, parent, testServer.URL+"/api/parent/tasks/pending")
	requireStatus(t, response, http.StatusOK)

	response = postJSON(t, parent, testServer.URL+"/api/auth/logout", map[string]any{})
	requireStatus(t, response, http.StatusOK)

	response = getJSON(t, parent, testServer.URL+"/api/auth/me")
	requireStatus(t, response, http.StatusUnauthorized)
}

type taskJSON struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Reward  int    `json:"reward"`
	Status  string `json:"status"`
	Comment string `json:"comment"`
	Date    string `json:"date"`
}

type walletJSON struct {
	Balance     int `json:"balance"`
	CoinsEarned int `json:"coins_earned"`
	CoinsSpent  int `json:"coins_spent"`
	Operations  []struct {
		Kind   string `json:"kind"`
		Amount int    `json:"amount"`
	} `json:"operations"`
}

type historyOperationJSON struct {
	Kind   string `json:"kind"`
	Amount int    `json:"amount"`
	Basis  string `json:"basis"`
	Date   string `json:"date"`
}

type historyJSON struct {
	From       string                 `json:"from"`
	To         string                 `json:"to"`
	Tasks      []taskJSON             `json:"tasks"`
	Operations []historyOperationJSON `json:"operations"`
}

type islandJSON struct {
	Key       string `json:"key"`
	Name      string `json:"name"`
	Theme     string `json:"theme"`
	SlotCount int    `json:"slot_count"`
}

func TestIslandsEndpoint(t *testing.T) {
	testServer := newTestServer(t)
	child := login(t, testServer, "child", "c1")
	parent := login(t, testServer, "parent", "p1")

	response := getJSON(t, child, testServer.URL+"/api/islands")
	requireStatus(t, response, http.StatusOK)
	islands := decodeBody[[]islandJSON](t, response)
	if len(islands) != 1 {
		t.Fatalf("островов %d, ожидался 1", len(islands))
	}
	if islands[0].Key != "main" || islands[0].Theme != "tropical" || islands[0].SlotCount != 16 {
		t.Fatalf("остров: %+v", islands[0])
	}

	response = getJSON(t, parent, testServer.URL+"/api/islands")
	requireStatus(t, response, http.StatusForbidden)
}

func TestWalletReportsBonus(t *testing.T) {
	testServer := newTestServer(t)
	child := login(t, testServer, "child", "c1")

	response := getJSON(t, child, testServer.URL+"/api/wallet")
	requireStatus(t, response, http.StatusOK)
	payload := decodeBody[struct {
		Balance         int `json:"balance"`
		Bonus           int `json:"bonus"`
		OperationsTotal int `json:"operations_total"`
	}](t, response)
	if payload.Balance != 0 || payload.Bonus != 0 {
		t.Fatalf("баланс %d, бонус %d — ожидалось 0 и 0", payload.Balance, payload.Bonus)
	}
	if payload.OperationsTotal != 0 {
		t.Fatalf("всего операций %d, ожидалось 0", payload.OperationsTotal)
	}
}

func TestCatalogFilterByIsland(t *testing.T) {
	testServer := newTestServer(t)
	child := login(t, testServer, "child", "c1")

	response := getJSON(t, child, testServer.URL+"/api/shop/catalog")
	items := decodeBody[[]map[string]any](t, response)
	if len(items) != 24 {
		t.Fatalf("без фильтра предметов %d, ожидалось 24", len(items))
	}

	response = getJSON(t, child, testServer.URL+"/api/shop/catalog?island_id=1")
	items = decodeBody[[]map[string]any](t, response)
	if len(items) != 10 {
		t.Fatalf("для первого острова предметов %d, ожидалось 10", len(items))
	}

	response = getJSON(t, child, testServer.URL+"/api/shop/catalog?island_id=2")
	items = decodeBody[[]map[string]any](t, response)
	if len(items) != 14 {
		t.Fatalf("для ледяного острова предметов %d, ожидалось 14", len(items))
	}

	response = getJSON(t, child, testServer.URL+"/api/shop/catalog?island_id=abc")
	requireStatus(t, response, http.StatusBadRequest)
}

func TestParentIslandView(t *testing.T) {
	testServer := newTestServer(t)
	child := login(t, testServer, "child", "c1")
	parent := login(t, testServer, "parent", "p1")

	response := getJSON(t, child, testServer.URL+"/api/parent/island")
	requireStatus(t, response, http.StatusForbidden)

	response = getJSON(t, parent, testServer.URL+"/api/parent/island")
	requireStatus(t, response, http.StatusOK)
	view := decodeBody[struct {
		Islands []struct {
			Key      string `json:"key"`
			Name     string `json:"name"`
			Unlocked bool   `json:"unlocked"`
		} `json:"islands"`
		Items []map[string]any `json:"items"`
	}](t, response)
	if len(view.Islands) != 2 {
		t.Fatalf("островов %d, ожидалось 2 (включая закрытый)", len(view.Islands))
	}
	if view.Islands[0].Key != "main" || !view.Islands[0].Unlocked {
		t.Fatalf("главный остров: %+v", view.Islands[0])
	}
	if view.Islands[1].Key != "ice" || view.Islands[1].Unlocked {
		t.Fatalf("ледяной остров должен быть виден родителю как закрытый: %+v", view.Islands[1])
	}
	if len(view.Items) != 0 {
		t.Fatalf("предметов %d, ожидалось 0", len(view.Items))
	}
}

func TestParentBonuses(t *testing.T) {
	testServer := newTestServer(t)
	child := login(t, testServer, "child", "c1")
	parent := login(t, testServer, "parent", "p1")

	response := getJSON(t, child, testServer.URL+"/api/parent/bonuses")
	requireStatus(t, response, http.StatusForbidden)

	response = getJSON(t, parent, testServer.URL+"/api/parent/bonuses")
	requireStatus(t, response, http.StatusOK)
	payload := decodeBody[struct {
		Bonus   int `json:"bonus"`
		Entries []struct {
			Amount int    `json:"amount"`
			Basis  string `json:"basis"`
		} `json:"entries"`
	}](t, response)
	if payload.Bonus != 0 || len(payload.Entries) != 0 {
		t.Fatalf("бонус %d, записей %d — ожидалось 0 и 0", payload.Bonus, len(payload.Entries))
	}
}

func TestFullLoopOverHTTP(t *testing.T) {
	testServer := newTestServer(t)
	parent := login(t, testServer, "parent", "p1")
	child := login(t, testServer, "child", "c1")

	response := postJSON(t, parent, testServer.URL+"/api/parent/templates", map[string]any{
		"title":      "Зарядка",
		"reward":     7,
		"days":       []int{1, 2, 3, 4, 5, 6, 7},
		"sort_order": 10,
		"enabled":    true,
	})
	requireStatus(t, response, http.StatusCreated)

	response = getJSON(t, child, testServer.URL+"/api/tasks/today")
	requireStatus(t, response, http.StatusOK)
	tasks := decodeBody[[]taskJSON](t, response)
	var exerciseID int64
	for _, task := range tasks {
		if task.Title == "Зарядка" {
			exerciseID = task.ID
		}
	}
	if exerciseID == 0 {
		t.Fatal("задание «Зарядка» не найдено среди заданий на сегодня")
	}

	response = postJSON(t, child, fmt.Sprintf("%s/api/tasks/%d/submit", testServer.URL, exerciseID), map[string]any{})
	requireStatus(t, response, http.StatusOK)

	response = getJSON(t, child, testServer.URL+"/api/wallet")
	wallet := decodeBody[walletJSON](t, response)
	if wallet.Balance != 0 {
		t.Fatalf("до подтверждения баланс %d, ожидалось 0", wallet.Balance)
	}

	for i := 0; i < 2; i++ {
		response = postJSON(t, parent, fmt.Sprintf("%s/api/parent/tasks/%d/confirm", testServer.URL, exerciseID), map[string]any{})
		requireStatus(t, response, http.StatusOK)
	}

	response = getJSON(t, child, testServer.URL+"/api/wallet")
	wallet = decodeBody[walletJSON](t, response)
	if wallet.Balance != 7 {
		t.Fatalf("баланс %d, ожидалось 7", wallet.Balance)
	}
	earnings := 0
	for _, operation := range wallet.Operations {
		if operation.Kind == "earn" {
			earnings++
		}
	}
	if earnings != 1 {
		t.Fatalf("начислений %d, ожидалось 1", earnings)
	}
	if wallet.CoinsEarned != 7 || wallet.CoinsSpent != 0 {
		t.Fatalf("всего заработано %d, потрачено %d — ожидалось 7 и 0", wallet.CoinsEarned, wallet.CoinsSpent)
	}

	// История связывает задание и выполнение: начисление за задание не дублируется в движениях монет.
	response = getJSON(t, parent, testServer.URL+"/api/parent/history")
	requireStatus(t, response, http.StatusOK)
	history := decodeBody[historyJSON](t, response)
	var found bool
	for _, task := range history.Tasks {
		if task.ID == exerciseID && task.Status == "confirmed" {
			found = true
		}
	}
	if !found {
		t.Fatal("подтверждённое задание «Зарядка» не найдено в истории")
	}
	for _, operation := range history.Operations {
		if strings.HasPrefix(operation.Basis, "Задание") {
			t.Fatalf("награда за задание продублирована в движениях монет: %+v", operation)
		}
	}

	response = postJSON(t, child, testServer.URL+"/api/shop/purchase", map[string]any{"catalog_item_id": 1, "op_id": "http-op-1"})
	requireStatus(t, response, http.StatusBadRequest)

	response = getJSON(t, child, testServer.URL+"/api/items")
	items := decodeBody[[]map[string]any](t, response)
	if len(items) != 0 {
		t.Fatalf("после отказа покупки предметов %d, ожидалось 0", len(items))
	}

	response = postJSON(t, parent, testServer.URL+"/api/parent/templates", map[string]any{
		"title":  "Уборка",
		"reward": 5,
		"days":   []int{1, 2, 3, 4, 5, 6, 7},
	})
	requireStatus(t, response, http.StatusCreated)

	response = getJSON(t, child, testServer.URL+"/api/tasks/today")
	tasks = decodeBody[[]taskJSON](t, response)
	var cleaningID int64
	for _, task := range tasks {
		if task.Title == "Уборка" {
			cleaningID = task.ID
		}
	}
	if cleaningID == 0 {
		t.Fatal("задание «Уборка» не найдено")
	}

	response = postJSON(t, child, fmt.Sprintf("%s/api/tasks/%d/submit", testServer.URL, cleaningID), map[string]any{})
	requireStatus(t, response, http.StatusOK)

	response = postJSON(t, parent, fmt.Sprintf("%s/api/parent/tasks/%d/reject", testServer.URL, cleaningID), map[string]string{"comment": "Неаккуратно"})
	requireStatus(t, response, http.StatusOK)

	response = getJSON(t, child, testServer.URL+"/api/tasks/today")
	tasks = decodeBody[[]taskJSON](t, response)
	for _, task := range tasks {
		if task.ID == cleaningID {
			if task.Status != "new" || task.Comment != "Неаккуратно" {
				t.Fatalf("после возврата: status=%q, comment=%q", task.Status, task.Comment)
			}
		}
	}

	response = postJSON(t, child, fmt.Sprintf("%s/api/tasks/%d/submit", testServer.URL, cleaningID), map[string]any{})
	requireStatus(t, response, http.StatusOK)

	response = postJSON(t, parent, fmt.Sprintf("%s/api/parent/tasks/%d/confirm", testServer.URL, cleaningID), map[string]any{})
	requireStatus(t, response, http.StatusOK)

	response = getJSON(t, child, testServer.URL+"/api/wallet")
	wallet = decodeBody[walletJSON](t, response)
	if wallet.Balance != 12 {
		t.Fatalf("баланс %d, ожидалось 12", wallet.Balance)
	}
	if wallet.CoinsEarned != 12 || wallet.CoinsSpent != 0 {
		t.Fatalf("всего заработано %d, потрачено %d — ожидалось 12 и 0", wallet.CoinsEarned, wallet.CoinsSpent)
	}
}

func TestParentHistoryPeriod(t *testing.T) {
	testServer := newTestServer(t)
	parent := login(t, testServer, "parent", "p1")
	child := login(t, testServer, "child", "c1")

	response := getJSON(t, child, testServer.URL+"/api/parent/history")
	requireStatus(t, response, http.StatusForbidden)

	// Задания на сегодня создаются лениво — без этого запроса история была бы пуста.
	response = getJSON(t, child, testServer.URL+"/api/tasks/today")
	requireStatus(t, response, http.StatusOK)

	location, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(location)
	today := now.Format("2006-01-02")
	// Начало текущей календарной недели — понедельник.
	weekStart := now.AddDate(0, 0, -((int(now.Weekday()) + 6) % 7)).Format("2006-01-02")
	yesterday := now.AddDate(0, 0, -1).Format("2006-01-02")
	twoDaysAgo := now.AddDate(0, 0, -2).Format("2006-01-02")

	// По умолчанию — текущая календарная неделя: с понедельника по сегодня.
	response = getJSON(t, parent, testServer.URL+"/api/parent/history")
	requireStatus(t, response, http.StatusOK)
	history := decodeBody[historyJSON](t, response)
	if history.From != weekStart || history.To != today {
		t.Fatalf("период по умолчанию %s…%s, ожидалось %s…%s", history.From, history.To, weekStart, today)
	}
	if len(history.Tasks) == 0 {
		t.Fatal("за текущую неделю не оказалось заданий")
	}
	for _, task := range history.Tasks {
		if task.Date < history.From || task.Date > history.To {
			t.Fatalf("задание от %s вне периода %s…%s", task.Date, history.From, history.To)
		}
	}

	// Явный период в прошлом: задач ещё не было.
	response = getJSON(t, parent, fmt.Sprintf("%s/api/parent/history?from=%s&to=%s", testServer.URL, twoDaysAgo, yesterday))
	requireStatus(t, response, http.StatusOK)
	history = decodeBody[historyJSON](t, response)
	if len(history.Tasks) != 0 || history.From != twoDaysAgo || history.To != yesterday {
		t.Fatalf("прошедший период: %+v", history)
	}

	// Невалидные периоды отклоняются.
	invalidQueries := []string{
		"from=" + today,        // только одна дата
		"to=" + today,          // только одна дата
		"from=abc&to=" + today, // неверный формат
		fmt.Sprintf("from=%s&to=%s", today, yesterday), // начало позже конца
		"from=2020-01-01&to=" + today,                  // длиннее года
	}
	for _, query := range invalidQueries {
		response = getJSON(t, parent, testServer.URL+"/api/parent/history?"+query)
		requireStatus(t, response, http.StatusBadRequest)
	}
}

func TestSkinSettings(t *testing.T) {
	testServer := newTestServer(t)
	anonymous := &http.Client{}
	child := login(t, testServer, "child", "c1")
	parent := login(t, testServer, "parent", "p1")

	// Публичный эндпоинт: скин виден даже без входа — для экрана логина.
	response := getJSON(t, anonymous, testServer.URL+"/api/settings")
	requireStatus(t, response, http.StatusOK)
	payload := decodeBody[map[string]string](t, response)
	if payload["skin"] != store.SkinClassic {
		t.Fatalf("дефолтный скин %q, ожидался %q", payload["skin"], store.SkinClassic)
	}

	// Ребёнок не меняет оформление.
	response = putJSON(t, child, testServer.URL+"/api/parent/settings", map[string]any{"skin": store.SkinNewYear})
	requireStatus(t, response, http.StatusForbidden)

	// Родитель включает новогодний скин; бонус за остров при этом не меняется.
	response = putJSON(t, parent, testServer.URL+"/api/parent/settings", map[string]any{"skin": store.SkinNewYear})
	requireStatus(t, response, http.StatusOK)

	response = getJSON(t, anonymous, testServer.URL+"/api/settings")
	requireStatus(t, response, http.StatusOK)
	payload = decodeBody[map[string]string](t, response)
	if payload["skin"] != store.SkinNewYear {
		t.Fatalf("скин %q, ожидался %q", payload["skin"], store.SkinNewYear)
	}

	response = getJSON(t, parent, testServer.URL+"/api/parent/settings")
	requireStatus(t, response, http.StatusOK)
	full := decodeBody[struct {
		IslandBonusAmount int    `json:"island_bonus_amount"`
		Skin              string `json:"skin"`
	}](t, response)
	if full.Skin != store.SkinNewYear || full.IslandBonusAmount != 500 {
		t.Fatalf("настройки: skin=%q, bonus=%d", full.Skin, full.IslandBonusAmount)
	}

	// Неизвестное оформление отклоняется.
	response = putJSON(t, parent, testServer.URL+"/api/parent/settings", map[string]any{"skin": "spooky"})
	requireStatus(t, response, http.StatusBadRequest)

	// Запрос без настроек отклоняется.
	response = putJSON(t, parent, testServer.URL+"/api/parent/settings", map[string]any{})
	requireStatus(t, response, http.StatusBadRequest)

	// Сохранение бонуса не сбрасывает скин.
	response = putJSON(t, parent, testServer.URL+"/api/parent/settings", map[string]any{"island_bonus_amount": 300})
	requireStatus(t, response, http.StatusOK)
	response = getJSON(t, parent, testServer.URL+"/api/parent/settings")
	full = decodeBody[struct {
		IslandBonusAmount int    `json:"island_bonus_amount"`
		Skin              string `json:"skin"`
	}](t, response)
	if full.IslandBonusAmount != 300 || full.Skin != store.SkinNewYear {
		t.Fatalf("настройки: skin=%q, bonus=%d", full.Skin, full.IslandBonusAmount)
	}
}
