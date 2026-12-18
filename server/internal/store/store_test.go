package store

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
)

var testNow = time.Date(2026, 12, 10, 10, 0, 0, 0, familyLocation)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	gameStore, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("открыть тестовую базу: %v", err)
	}
	t.Cleanup(func() { gameStore.Close() })
	return gameStore
}

func giveCoins(t *testing.T, gameStore *Store, amount int) {
	t.Helper()
	if _, err := gameStore.db.Exec("INSERT INTO wallet_operations (kind, amount, basis) VALUES ('earn', ?, 'тестовое начисление')", amount); err != nil {
		t.Fatal(err)
	}
}

func TestSeedData(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	catalog, err := gameStore.ListCatalog(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog) != 24 {
		t.Fatalf("в каталоге %d предметов, ожидалось 24", len(catalog))
	}
	kinds := make(map[string]bool)
	for _, item := range catalog {
		kinds[item.Kind] = true
	}
	for _, kind := range []string{
		"garden", "cat", "dog", "hut", "snowman", "penguin", "walrus", "icehut",
		"snowdrift", "snowbush", "snowtree", "campfire", "polarbear", "rink", "owl", "snowmountain", "yeti", "icepalace",
	} {
		if !kinds[kind] {
			t.Fatalf("в каталоге нет предмета с типом %q", kind)
		}
	}

	templates, err := gameStore.ListTemplates(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(templates) != 6 {
		t.Fatalf("шаблонов %d, ожидалось 6", len(templates))
	}
	daily := []int{1, 2, 3, 4, 5, 6, 7}
	byTitle := make(map[string]TaskTemplate)
	enabledCount := 0
	for _, template := range templates {
		byTitle[template.Title] = template
		if template.TaskGroup != "morning" {
			t.Fatalf("группа %q, ожидалось morning", template.TaskGroup)
		}
		if template.Enabled {
			enabledCount++
		}
	}
	if enabledCount != 5 {
		t.Fatalf("включённых шаблонов %d, ожидалось 5", enabledCount)
	}
	checks := []struct {
		title  string
		reward int
		days   []int
	}{
		{"Сухая ночь", 10, daily},
		{"Умылся и почистил зубы", 5, daily},
		{"Позавтракал и убрал за собой", 5, daily},
		{"Заправил постель", 5, daily},
		{"Сам собрался в школу", 5, []int{1, 2, 3, 4, 5}},
	}
	for _, check := range checks {
		template, ok := byTitle[check.title]
		if !ok {
			t.Fatalf("нет шаблона %q", check.title)
		}
		if template.Reward != check.reward {
			t.Fatalf("%q: награда %d, ожидалось %d", check.title, template.Reward, check.reward)
		}
		if !slices.Equal(template.Days, check.days) {
			t.Fatalf("%q: дни %v, ожидалось %v", check.title, template.Days, check.days)
		}
		if !template.Enabled {
			t.Fatalf("%q: шаблон должен быть включён", check.title)
		}
	}
	merged, ok := byTitle["Почистил зубы"]
	if !ok || merged.Enabled {
		t.Fatal("старый шаблон «Почистил зубы» должен существовать и быть отключён")
	}
}

func TestIslandsSeed(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	islands, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(islands) != 1 {
		t.Fatalf("островов %d, ожидался 1", len(islands))
	}
	island := islands[0]
	if island.Key != "main" || island.Name != "Главный остров" {
		t.Fatalf("остров: %+v", island)
	}
	if island.Theme != "tropical" || island.SlotCount != 16 || !island.Enabled {
		t.Fatalf("атрибуты острова: %+v", island)
	}
	if !island.Unlocked {
		t.Fatal("главный остров должен быть открыт")
	}

	all, err := gameStore.ListAllIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 2 {
		t.Fatalf("всего островов %d, ожидалось 2", len(all))
	}
	ice := all[1]
	if ice.Key != "ice" || ice.Name != "Ледяной остров" || ice.Theme != "ice" {
		t.Fatalf("ледяной остров: %+v", ice)
	}
	if ice.SlotCount != 16 || !ice.Enabled {
		t.Fatalf("атрибуты ледяного острова: %+v", ice)
	}
	if ice.Unlocked {
		t.Fatal("ледяной остров должен быть закрыт до заполнения главного")
	}
}

func TestEnsureTodayTasksNoDuplicates(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	for i := 0; i < 3; i++ {
		if err := gameStore.EnsureTodayTasks(ctx, testNow); err != nil {
			t.Fatalf("генерация: %v", err)
		}
	}

	tasks, err := gameStore.ListTodayTasks(ctx, testNow)
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 5 {
		t.Fatalf("ожидалось 5 заданий, получено %d", len(tasks))
	}
	for _, task := range tasks {
		if task.Status != StatusNew {
			t.Fatalf("статус %q, ожидалось %q", task.Status, StatusNew)
		}
		if task.Date != "2026-12-10" {
			t.Fatalf("дата %q", task.Date)
		}
	}
}

func TestTaskGenerationWeekendAndTimezone(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	saturday := time.Date(2026, 12, 12, 12, 0, 0, 0, familyLocation)
	if err := gameStore.EnsureTodayTasks(ctx, saturday); err != nil {
		t.Fatal(err)
	}
	saturdayTasks, err := gameStore.ListTodayTasks(ctx, saturday)
	if err != nil {
		t.Fatal(err)
	}
	if len(saturdayTasks) != 4 {
		t.Fatalf("в субботу должны быть только ежедневные задания: получено %d", len(saturdayTasks))
	}
	for _, task := range saturdayTasks {
		if task.Date != "2026-12-12" {
			t.Fatalf("дата %q", task.Date)
		}
		if task.Title == "Сам собрался в школу" {
			t.Fatal("в субботу школьного задания быть не должно")
		}
	}

	utcEvening := time.Date(2026, 12, 10, 21, 30, 0, 0, time.UTC)
	if err := gameStore.EnsureTodayTasks(ctx, utcEvening); err != nil {
		t.Fatal(err)
	}
	fridayTasks, err := gameStore.ListTodayTasks(ctx, utcEvening)
	if err != nil {
		t.Fatal(err)
	}
	if len(fridayTasks) != 5 {
		t.Fatalf("21:30 UTC в четверг (= 00:30 ПТ МСК): ожидалось 5 заданий пятницы, получено %d", len(fridayTasks))
	}
	for _, task := range fridayTasks {
		if task.Date != "2026-12-11" {
			t.Fatalf("дата %q, ожидалось 2026-12-11", task.Date)
		}
	}
}

func TestConfirmAwardsOnce(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	if err := gameStore.EnsureTodayTasks(ctx, testNow); err != nil {
		t.Fatal(err)
	}
	tasks, err := gameStore.ListTodayTasks(ctx, testNow)
	if err != nil {
		t.Fatal(err)
	}
	var task DailyTask
	for _, candidate := range tasks {
		if candidate.Title == "Сухая ночь" {
			task = candidate
		}
	}
	if task.ID == 0 {
		t.Fatal("задание «Сухая ночь» не найдено")
	}

	if err := gameStore.SubmitTask(ctx, task.ID, testNow); err != nil {
		t.Fatal(err)
	}

	outcome, err := gameStore.ConfirmTask(ctx, task.ID, testNow)
	if err != nil {
		t.Fatal(err)
	}
	if !outcome.CoinsAwarded {
		t.Fatal("первое подтверждение должно начислить монеты")
	}

	repeat, err := gameStore.ConfirmTask(ctx, task.ID, testNow.Add(time.Hour))
	if err != nil {
		t.Fatalf("повторное подтверждение не должно ошибаться: %v", err)
	}
	if repeat.CoinsAwarded || repeat.Confirmed {
		t.Fatal("повторное подтверждение не должно начислять монеты")
	}

	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != task.Reward {
		t.Fatalf("баланс %d, ожидалось %d", balance, task.Reward)
	}

	operations, err := gameStore.ListWalletOps(ctx, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(operations) != 1 {
		t.Fatalf("ожидалась одна операция, получено %d", len(operations))
	}
	if operations[0].Kind != "earn" || operations[0].Amount != task.Reward {
		t.Fatalf("операция: %q на %d", operations[0].Kind, operations[0].Amount)
	}

	stored, err := gameStore.GetTask(ctx, task.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Status != StatusConfirmed {
		t.Fatalf("статус %q, ожидалось %q", stored.Status, StatusConfirmed)
	}
}

func TestRejectAndResubmit(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	if err := gameStore.EnsureTodayTasks(ctx, testNow); err != nil {
		t.Fatal(err)
	}
	tasks, err := gameStore.ListTodayTasks(ctx, testNow)
	if err != nil {
		t.Fatal(err)
	}
	task := tasks[0]

	if err := gameStore.SubmitTask(ctx, task.ID, testNow); err != nil {
		t.Fatal(err)
	}
	if err := gameStore.RejectTask(ctx, task.ID, "Грязно"); err != nil {
		t.Fatal(err)
	}

	stored, err := gameStore.GetTask(ctx, task.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Status != StatusNew {
		t.Fatalf("статус после возврата %q, ожидалось %q", stored.Status, StatusNew)
	}
	if stored.Comment != "Грязно" {
		t.Fatalf("комментарий %q", stored.Comment)
	}

	if err := gameStore.SubmitTask(ctx, task.ID, testNow.Add(time.Minute)); err != nil {
		t.Fatalf("повторная отправка: %v", err)
	}

	outcome, err := gameStore.ConfirmTask(ctx, task.ID, testNow.Add(2*time.Minute))
	if err != nil || !outcome.Confirmed {
		t.Fatalf("подтверждение: outcome=%+v, err=%v", outcome, err)
	}

	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != task.Reward {
		t.Fatalf("баланс %d, ожидалось %d", balance, task.Reward)
	}
}

func TestWrongStatusAndPastDate(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	if err := gameStore.EnsureTodayTasks(ctx, testNow); err != nil {
		t.Fatal(err)
	}
	tasks, err := gameStore.ListTodayTasks(ctx, testNow)
	if err != nil {
		t.Fatal(err)
	}
	task := tasks[0]

	if err := gameStore.SubmitTask(ctx, task.ID, testNow); err != nil {
		t.Fatal(err)
	}
	if err := gameStore.SubmitTask(ctx, task.ID, testNow); !errors.Is(err, ErrWrongStatus) {
		t.Fatalf("повторная отправка должна отклоняться, получено %v", err)
	}
	if _, err := gameStore.ConfirmTask(ctx, task.ID, testNow); err != nil {
		t.Fatal(err)
	}
	if err := gameStore.RejectTask(ctx, task.ID, ""); !errors.Is(err, ErrWrongStatus) {
		t.Fatalf("возврат подтверждённого задания должен отклоняться, получено %v", err)
	}

	yesterday := testNow.AddDate(0, 0, -1)
	if err := gameStore.EnsureTodayTasks(ctx, yesterday); err != nil {
		t.Fatal(err)
	}
	yesterdayTasks, err := gameStore.ListTodayTasks(ctx, yesterday)
	if err != nil {
		t.Fatal(err)
	}
	if len(yesterdayTasks) == 0 {
		t.Fatal("задания за вчера не создались")
	}
	if err := gameStore.SubmitTask(ctx, yesterdayTasks[0].ID, testNow); !errors.Is(err, ErrPastDate) {
		t.Fatalf("отправка задним числом должна отклоняться, получено %v", err)
	}
}

func TestPurchaseFlow(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 100)

	catalog, err := gameStore.ListCatalog(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	var flowers, stone, house CatalogItem
	for _, item := range catalog {
		switch item.Name {
		case "Цветы":
			flowers = item
		case "Камень":
			stone = item
		case "Домик":
			house = item
		}
	}

	first, err := gameStore.Purchase(ctx, flowers.ID, "op-1")
	if err != nil {
		t.Fatal(err)
	}
	if first.Slot != nil {
		t.Fatal("купленный предмет должен быть в инвентаре (без места)")
	}

	again, err := gameStore.Purchase(ctx, flowers.ID, "op-1")
	if err != nil {
		t.Fatalf("повтор покупки с тем же op_id должен быть идемпотентным: %v", err)
	}
	if again.ID != first.ID {
		t.Fatalf("повторная покупка создала другой предмет: %d != %d", again.ID, first.ID)
	}

	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 80 {
		t.Fatalf("баланс %d, ожидалось 80", balance)
	}

	if _, err := gameStore.Purchase(ctx, stone.ID, "op-2"); err != nil {
		t.Fatal(err)
	}
	balance, err = gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 50 {
		t.Fatalf("баланс %d, ожидалось 50", balance)
	}

	if _, err := gameStore.Purchase(ctx, house.ID, "op-3"); !errors.Is(err, ErrInsufficientFunds) {
		t.Fatalf("покупка при нехватке монет должна отклоняться, получено %v", err)
	}
	balance, err = gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 50 {
		t.Fatalf("баланс после отказа %d, ожидалось 50", balance)
	}

	items, err := gameStore.ListChildItems(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 2 {
		t.Fatalf("предметов %d, ожидалось 2", len(items))
	}
}

func TestPurchasedCount(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 200)

	catalog, err := gameStore.ListCatalog(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	var flowers, stone CatalogItem
	for _, item := range catalog {
		switch item.Name {
		case "Цветы":
			flowers = item
		case "Камень":
			stone = item
		}
	}

	first, err := gameStore.Purchase(ctx, flowers.ID, "op-f1")
	if err != nil {
		t.Fatal(err)
	}
	if first.PurchasedCount != 1 {
		t.Fatalf("после первой покупки счётчик %d, ожидалось 1", first.PurchasedCount)
	}

	second, err := gameStore.Purchase(ctx, flowers.ID, "op-f2")
	if err != nil {
		t.Fatal(err)
	}
	if second.PurchasedCount != 2 {
		t.Fatalf("после второй покупки счётчик %d, ожидалось 2", second.PurchasedCount)
	}

	retry, err := gameStore.Purchase(ctx, flowers.ID, "op-f1")
	if err != nil {
		t.Fatalf("идемпотентный повтор: %v", err)
	}
	if retry.ID != first.ID || retry.PurchasedCount != 2 {
		t.Fatalf("повтор не должен создавать предмет и увеличивать счётчик: %+v", retry)
	}

	other, err := gameStore.Purchase(ctx, stone.ID, "op-s1")
	if err != nil {
		t.Fatal(err)
	}
	if other.PurchasedCount != 1 {
		t.Fatalf("счётчик другого предмета %d, ожидалось 1", other.PurchasedCount)
	}

	items, err := gameStore.ListChildItems(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range items {
		expected := 1
		if item.CatalogID == flowers.ID {
			expected = 2
		}
		if item.PurchasedCount != expected {
			t.Fatalf("предмет %q: счётчик %d, ожидалось %d", item.Name, item.PurchasedCount, expected)
		}
	}
}

func TestWalletOpsLimitAndCount(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	for i := 0; i < 60; i++ {
		if _, err := gameStore.db.Exec(`INSERT INTO wallet_operations (kind, amount, basis) VALUES ('earn', 1, 'тестовое начисление')`); err != nil {
			t.Fatal(err)
		}
	}

	operations, err := gameStore.ListWalletOps(ctx, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(operations) != 50 {
		t.Fatalf("операций %d, ожидалось 50", len(operations))
	}
	if operations[0].ID <= operations[49].ID {
		t.Fatal("операции должны идти от новых к старым")
	}

	total, err := gameStore.CountWalletOps(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if total != 60 {
		t.Fatalf("всего операций %d, ожидалось 60", total)
	}
}

func TestPlacement(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 100)

	islands, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	catalog, err := gameStore.ListCatalog(ctx, islands[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	flowers := catalog[0]
	stone := catalog[1]

	first, err := gameStore.Purchase(ctx, flowers.ID, "op-a")
	if err != nil {
		t.Fatal(err)
	}
	second, err := gameStore.Purchase(ctx, stone.ID, "op-b")
	if err != nil {
		t.Fatal(err)
	}

	if _, err := gameStore.PlaceItem(ctx, first.ID, 3); err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.PlaceItem(ctx, second.ID, 3); !errors.Is(err, ErrSlotTaken) {
		t.Fatalf("занятое место должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, first.ID, 17); !errors.Is(err, ErrSlotOutOfRange) {
		t.Fatalf("место 17 должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, first.ID, 0); !errors.Is(err, ErrSlotOutOfRange) {
		t.Fatalf("место 0 должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, 99999, 5); !errors.Is(err, ErrNotFound) {
		t.Fatalf("несуществующий предмет: получено %v", err)
	}

	if err := gameStore.StashItem(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.PlaceItem(ctx, second.ID, 3); err != nil {
		t.Fatalf("после уборки предмета место должно освобождаться: %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, second.ID, 16); err != nil {
		t.Fatalf("перемещение на последнее место должно работать: %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, first.ID, 16); !errors.Is(err, ErrSlotTaken) {
		t.Fatalf("занятое последнее место должно отклоняться, получено %v", err)
	}

	items, err := gameStore.ListChildItems(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range items {
		if item.ID == first.ID && item.Slot != nil {
			t.Fatal("убранный предмет не должен иметь место")
		}
	}
}

func TestCatalogPerIsland(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 500)

	if _, err := gameStore.db.Exec(
		`INSERT INTO islands (key, name, theme, slot_count, sort_order) VALUES ('north', 'Северный остров', 'ice', 8, 3)`); err != nil {
		t.Fatal(err)
	}
	var northID int64
	if err := gameStore.db.QueryRow(`SELECT id FROM islands WHERE key = 'north'`).Scan(&northID); err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.db.Exec(
		`INSERT INTO catalog_items (island_id, name, price, kind) VALUES (?, 'Пингвин', 40, 'penguin')`, northID); err != nil {
		t.Fatal(err)
	}

	islands, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(islands) != 2 {
		t.Fatalf("островов %d, ожидалось 2", len(islands))
	}

	northCatalog, err := gameStore.ListCatalog(ctx, northID)
	if err != nil {
		t.Fatal(err)
	}
	if len(northCatalog) != 1 || northCatalog[0].Name != "Пингвин" {
		t.Fatalf("каталог северного острова: %+v", northCatalog)
	}
	if northCatalog[0].IslandID != northID {
		t.Fatalf("предмет каталога привязан к острову %d, ожидался %d", northCatalog[0].IslandID, northID)
	}

	all, err := gameStore.ListCatalog(ctx, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 25 {
		t.Fatalf("всего предметов %d, ожидалось 25", len(all))
	}

	penguin, err := gameStore.Purchase(ctx, northCatalog[0].ID, "op-ice-1")
	if err != nil {
		t.Fatal(err)
	}
	if penguin.IslandID != northID {
		t.Fatalf("купленный предмет привязан к острову %d, ожидался %d", penguin.IslandID, northID)
	}

	if _, err := gameStore.PlaceItem(ctx, penguin.ID, 8); err != nil {
		t.Fatalf("размещение на последнем месте северного острова: %v", err)
	}
	if _, err := gameStore.PlaceItem(ctx, penguin.ID, 9); !errors.Is(err, ErrSlotOutOfRange) {
		t.Fatalf("место за пределами slot_count должно отклоняться, получено %v", err)
	}

	mainCatalog, err := gameStore.ListCatalog(ctx, islands[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(mainCatalog) == 0 {
		t.Fatal("у главного острова нет предметов")
	}
	flower, err := gameStore.Purchase(ctx, mainCatalog[0].ID, "op-main-1")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.PlaceItem(ctx, flower.ID, 1); err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.PlaceItem(ctx, penguin.ID, 1); err != nil {
		t.Fatalf("одно и то же место на разных островах должно быть независимым: %v", err)
	}
}

func TestIslandCompletionBonus(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 1000)

	visible, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(visible) != 1 {
		t.Fatalf("заблокированный остров не должен показываться: получено %d", len(visible))
	}

	mainID := visible[0].ID
	catalog, err := gameStore.ListCatalog(ctx, mainID)
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog) < 5 {
		t.Fatalf("в каталоге %d предметов, нужно минимум 5 для проверки разнообразия", len(catalog))
	}
	// Засеваем остров разными предметами (цикл по первым пяти) — бонус за разнообразие.
	var lastItemID int64
	for i := 0; i < 16; i++ {
		item, err := gameStore.Purchase(ctx, catalog[i%5].ID, fmt.Sprintf("op-fill-%d", i))
		if err != nil {
			t.Fatal(err)
		}
		outcome, err := gameStore.PlaceItem(ctx, item.ID, i+1)
		if err != nil {
			t.Fatal(err)
		}
		if i < 15 && outcome.BonusAwarded {
			t.Fatal("бонус не должен начисляться до полного заполнения острова")
		}
		if i == 15 {
			lastItemID = item.ID
			if !outcome.BonusAwarded || outcome.BonusAmount != 500 {
				t.Fatalf("последнее место должно принести +500 бонусов: %+v", outcome)
			}
			if outcome.UnlockedIsland != "Ледяной остров" {
				t.Fatalf("должен открыться следующий остров, получено %q", outcome.UnlockedIsland)
			}
		}
	}

	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 500 {
		t.Fatalf("бонус %d, ожидалось 500", bonus)
	}

	entries, err := gameStore.ListBonusEntries(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Amount != 500 || !strings.Contains(entries[0].Basis, "Главный остров") {
		t.Fatalf("журнал бонусов: %+v", entries)
	}

	if err := gameStore.StashItem(ctx, lastItemID); err != nil {
		t.Fatal(err)
	}
	another, err := gameStore.Purchase(ctx, catalog[0].ID, "op-fill-again")
	if err != nil {
		t.Fatal(err)
	}
	outcome, err := gameStore.PlaceItem(ctx, another.ID, 16)
	if err != nil {
		t.Fatal(err)
	}
	if outcome.BonusAwarded {
		t.Fatal("повторное заполнение того же острова не должно начислять бонус ещё раз")
	}
	bonus, err = gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 500 {
		t.Fatalf("бонус после повторного заполнения %d, ожидалось 500", bonus)
	}

	visible, err = gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(visible) != 2 {
		t.Fatalf("после открытия островов %d, ожидалось 2", len(visible))
	}
}

// Защита от хитрости: весь остров из одного дешёвого предмета бонус не даёт —
// нужны РАЗНЫЕ предметы (минимум 5, либо всё, что есть в каталоге острова).
func TestIslandDiversityRequirement(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()
	giveCoins(t, gameStore, 2000)

	visible, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	mainID := visible[0].ID
	catalog, err := gameStore.ListCatalog(ctx, mainID)
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog) < 5 {
		t.Fatalf("в каталоге %d предметов, нужно минимум 5", len(catalog))
	}
	flowers, stone, palm, garden, bench := catalog[0], catalog[1], catalog[2], catalog[3], catalog[4]

	// Хитрость: засадить весь остров цветочками (самый дешёвый предмет) — один вид, бонуса нет.
	flowerIDs := make([]int64, 0, 16)
	for i := 0; i < 16; i++ {
		item, err := gameStore.Purchase(ctx, flowers.ID, fmt.Sprintf("trick-%d", i))
		if err != nil {
			t.Fatal(err)
		}
		flowerIDs = append(flowerIDs, item.ID)
		outcome, err := gameStore.PlaceItem(ctx, item.ID, i+1)
		if err != nil {
			t.Fatal(err)
		}
		if outcome.BonusAwarded {
			t.Fatal("бонус не должен начисляться за однообразный остров")
		}
		if i == 15 {
			if !outcome.IslandFull {
				t.Fatal("остров должен быть помечен заполненным")
			}
			if outcome.DifferentKinds != 1 || outcome.RequiredDifferent != 5 {
				t.Fatalf("разные предметы: %d из %d, ожидалось 1 из 5", outcome.DifferentKinds, outcome.RequiredDifferent)
			}
		}
	}

	entries, err := gameStore.ListBonusEntries(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("журнал бонусов должен быть пуст: %+v", entries)
	}
	visible, err = gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(visible) != 1 {
		t.Fatalf("следующий остров не должен открываться без бонуса, получено %d", len(visible))
	}

	// Меняем цветочки на разные предметы: бонус начисляется при появлении 5-го вида.
	swaps := []CatalogItem{stone, palm, garden, bench}
	for index, swap := range swaps {
		slot := 16 - index
		if err := gameStore.StashItem(ctx, flowerIDs[15-index]); err != nil {
			t.Fatal(err)
		}
		item, err := gameStore.Purchase(ctx, swap.ID, fmt.Sprintf("swap-%d", index))
		if err != nil {
			t.Fatal(err)
		}
		outcome, err := gameStore.PlaceItem(ctx, item.ID, slot)
		if err != nil {
			t.Fatal(err)
		}
		if index == len(swaps)-1 {
			if !outcome.BonusAwarded || outcome.BonusAmount != 500 {
				t.Fatalf("5-й вид должен принести +500 бонусов: %+v", outcome)
			}
			if outcome.UnlockedIsland != "Ледяной остров" {
				t.Fatalf("должен открыться следующий остров, получено %q", outcome.UnlockedIsland)
			}
		} else if outcome.BonusAwarded {
			t.Fatalf("бонус не должен начисляться до нужного числа видов (шаг %d)", index)
		}
	}

	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 500 {
		t.Fatalf("бонус %d, ожидалось 500", bonus)
	}
	visible, err = gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(visible) != 2 {
		t.Fatalf("после бонуса островов %d, ожидалось 2", len(visible))
	}
}

func TestTemplatesValidation(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title:  "Полив цветов",
		Reward: 15,
		Days:   []int{2, 4, 6},
	})
	if err != nil {
		t.Fatal(err)
	}
	if created.ID == 0 || created.TaskGroup != "morning" {
		t.Fatalf("созданный шаблон: %+v", created)
	}

	created.Reward = 25
	created.Enabled = false
	if err := gameStore.UpdateTemplate(ctx, created.ID, created); err != nil {
		t.Fatal(err)
	}

	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "  ", Reward: 5, Days: []int{1}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("пустое название должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: -1, Days: []int{1}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("отрицательная награда должна отклоняться, получено %v", err)
	}
	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{8}}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("день 8 должен отклоняться, получено %v", err)
	}
	if err := gameStore.UpdateTemplate(ctx, 99999, created); !errors.Is(err, ErrNotFound) {
		t.Fatalf("обновление несуществующего шаблона: получено %v", err)
	}
}

// ===== Бонус за серию выполнения задания =====

func insertTaskPending(t *testing.T, gameStore *Store, templateID int64, title string, reward int, date string) int64 {
	t.Helper()
	result, err := gameStore.db.Exec(
		`INSERT INTO daily_tasks (template_id, task_date, title, reward, status) VALUES (?, ?, ?, ?, 'pending')`,
		templateID, date, title, reward)
	if err != nil {
		t.Fatal(err)
	}
	id, err := result.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func confirmTaskNow(t *testing.T, gameStore *Store, id int64) ConfirmOutcome {
	t.Helper()
	outcome, err := gameStore.ConfirmTask(context.Background(), id, testNow)
	if err != nil {
		t.Fatal(err)
	}
	return outcome
}

func TestStreakBonus(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Заправил постель", Reward: 5, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 50, Enabled: true, TaskGroup: "morning",
		StreakDays: 3, StreakAmount: 50,
	})
	if err != nil {
		t.Fatal(err)
	}
	if created.StreakDays != 3 || created.StreakAmount != 50 {
		t.Fatalf("шаблон: %+v", created)
	}

	// Четыре подряд идущих дня (чт–вс): бонус на третий день, дальше серия начинается заново.
	ids := map[string]int64{}
	for _, date := range []string{"2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"} {
		ids[date] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, date)
	}

	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-10"]); outcome.StreakAmount != 0 {
		t.Fatalf("день 1: %+v", outcome)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-11"]); outcome.StreakAmount != 0 {
		t.Fatalf("день 2: %+v", outcome)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-12"]); outcome.StreakAmount != 50 {
		t.Fatalf("день 3 должен принести бонус серии: %+v", outcome)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-13"]); outcome.StreakAmount != 0 {
		t.Fatalf("день 4 (после сброса серии) не должен давать бонус: %+v", outcome)
	}

	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 50 {
		t.Fatalf("бонусы %d, ожидалось 50", bonus)
	}
	entries, err := gameStore.ListBonusEntries(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || !strings.Contains(entries[0].Basis, "Серия задания «Заправил постель»: 3 дня подряд") {
		t.Fatalf("журнал бонусов: %+v", entries)
	}

	// Пропуск дня обрывает серию: новый бонус — только после новых 3 подряд дней.
	ids["2026-12-14"] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, "2026-12-14")
	ids["2026-12-16"] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, "2026-12-16")
	ids["2026-12-17"] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, "2026-12-17")
	ids["2026-12-18"] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, "2026-12-18")
	// 14-го подтверждение после бонуса — серия ещё не набрана.
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-14"]); outcome.StreakAmount != 0 {
		t.Fatalf("14-е число: %+v", outcome)
	}
	// 15-го пропуск; 16–18 — новая серия из 3 дней.
	confirmTaskNow(t, gameStore, ids["2026-12-16"])
	confirmTaskNow(t, gameStore, ids["2026-12-17"])
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-18"]); outcome.StreakAmount != 50 {
		t.Fatalf("вторая серия должна принести бонус: %+v", outcome)
	}
	bonus, err = gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 100 {
		t.Fatalf("бонусы %d, ожидалось 100", bonus)
	}

	// Смена настроек серии сбрасывает отметку выданной серии.
	templates, err := gameStore.ListTemplates(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var template TaskTemplate
	for _, candidate := range templates {
		if candidate.ID == created.ID {
			template = candidate
		}
	}
	if template.streakAwardedThrough == "" {
		t.Fatal("отметка выданной серии должна быть установлена")
	}
	template.StreakDays = 2
	template.StreakAmount = 70
	if err := gameStore.UpdateTemplate(ctx, template.ID, template); err != nil {
		t.Fatal(err)
	}
	templates, err = gameStore.ListTemplates(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, candidate := range templates {
		if candidate.ID == created.ID && candidate.streakAwardedThrough != "" {
			t.Fatal("при смене настроек серии отметка должна сбрасываться")
		}
	}
}

func TestStreakWeekdayScheduleSkipsWeekend(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Сам собрался в школу", Reward: 5, Days: []int{1, 2, 3, 4, 5},
		SortOrder: 50, Enabled: true, TaskGroup: "morning",
		StreakDays: 5, StreakAmount: 100,
	})
	if err != nil {
		t.Fatal(err)
	}

	// Понедельница–пятница двух недель (7–11 и 14–18 декабря 2026): выходные серию не рвут.
	week1 := []string{"2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"}
	week2 := []string{"2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"}
	for _, date := range append(week1, week2...) {
		insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, date)
	}
	taskIDs := map[string]int64{}
	rows, err := gameStore.db.Query(`SELECT id, task_date FROM daily_tasks WHERE template_id = ?`, created.ID)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var (
			id   int64
			date string
		)
		if err := rows.Scan(&id, &date); err != nil {
			t.Fatal(err)
		}
		taskIDs[date] = id
	}
	rows.Close()

	for i, date := range week1 {
		outcome := confirmTaskNow(t, gameStore, taskIDs[date])
		expected := 0
		if i == 4 {
			expected = 100
		}
		if outcome.StreakAmount != expected {
			t.Fatalf("%s: бонус %d, ожидалось %d", date, outcome.StreakAmount, expected)
		}
	}
	for i, date := range week2 {
		outcome := confirmTaskNow(t, gameStore, taskIDs[date])
		expected := 0
		if i == 4 {
			expected = 100
		}
		if outcome.StreakAmount != expected {
			t.Fatalf("%s: бонус %d, ожидалось %d", date, outcome.StreakAmount, expected)
		}
	}

	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 200 {
		t.Fatalf("бонусы %d, ожидалось 200", bonus)
	}
}

func TestStreakOutOfOrderConfirmation(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Умылся и почистил зубы", Reward: 5, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 50, Enabled: true, TaskGroup: "morning",
		StreakDays: 3, StreakAmount: 30,
	})
	if err != nil {
		t.Fatal(err)
	}

	// Родитель подтверждает дни в обратном порядке: серия всё равно должна засчитаться.
	ids := map[string]int64{}
	for _, date := range []string{"2026-12-10", "2026-12-11", "2026-12-12"} {
		ids[date] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, date)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-12"]); outcome.StreakAmount != 0 {
		t.Fatalf("сб: %+v", outcome)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-11"]); outcome.StreakAmount != 0 {
		t.Fatalf("пт: %+v", outcome)
	}
	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-10"]); outcome.StreakAmount != 30 {
		t.Fatalf("чт (замыкает серию из 3 дней) должен принести бонус: %+v", outcome)
	}

	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 30 {
		t.Fatalf("бонусы %d, ожидалось 30", bonus)
	}
}

func TestStreakValidation(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: 8, StreakAmount: 10}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("8 дней подряд должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: -1, StreakAmount: 10}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("отрицательное число дней должно отклоняться, получено %v", err)
	}
	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: 3, StreakAmount: 0}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("серия без бонуса должна отклоняться, получено %v", err)
	}
	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: 0, StreakAmount: 50})
	if err != nil {
		t.Fatalf("серия выключена — награда должна нормализоваться в 0: %v", err)
	}
	if created.StreakAmount != 0 {
		t.Fatalf("streak_amount %d, ожидалось 0", created.StreakAmount)
	}
	if _, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: 3, StreakAmount: 10, StreakCurrency: "gems"}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("неизвестная валюта должна отклоняться, получено %v", err)
	}
	withEmptyCurrency, err := gameStore.CreateTemplate(ctx, TaskTemplate{Title: "Тест", Reward: 5, Days: []int{1}, StreakDays: 3, StreakAmount: 10})
	if err != nil {
		t.Fatal(err)
	}
	if withEmptyCurrency.StreakCurrency != "bonus" {
		t.Fatalf("пустая валюта должна нормализоваться в bonus, получено %q", withEmptyCurrency.StreakCurrency)
	}
}

// Серия в монетах: родитель выбирает валюту награды — монеты идут в журнал кошелька.
func TestStreakCoins(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Заправил постель", Reward: 0, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 50, Enabled: true, TaskGroup: "morning",
		StreakDays: 2, StreakAmount: 30, StreakCurrency: "coin",
	})
	if err != nil {
		t.Fatal(err)
	}

	ids := map[string]int64{}
	for _, date := range []string{"2026-12-10", "2026-12-11"} {
		ids[date] = insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, date)
	}

	if outcome := confirmTaskNow(t, gameStore, ids["2026-12-10"]); outcome.StreakAmount != 0 {
		t.Fatalf("день 1: %+v", outcome)
	}
	outcome := confirmTaskNow(t, gameStore, ids["2026-12-11"])
	if outcome.StreakAmount != 30 || outcome.StreakCurrency != "coin" {
		t.Fatalf("день 2 (серия 2 дня) должна принести 30 монет: %+v", outcome)
	}

	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 30 {
		t.Fatalf("монеты %d, ожидалось 30", balance)
	}

	// Монетная серия — в журнале кошелька, а не в журнале бонусов.
	operations, err := gameStore.ListWalletOps(ctx, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(operations) != 1 || operations[0].Kind != "earn" || operations[0].Amount != 30 ||
		!strings.Contains(operations[0].Basis, "Серия задания «Заправил постель»: 2 дня подряд") {
		t.Fatalf("журнал монет: %+v", operations)
	}
	entries, err := gameStore.ListBonusEntries(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("журнал бонусов не должен пополняться монетной серией: %+v", entries)
	}
}

// ===== История за период и свод монет =====

func TestTaskWeekRangeIsCalendarWeek(t *testing.T) {
	// Четверг 17 декабря 2026, поздний вечер UTC — по времени семьи уже пятница 18-го.
	fridayLate := time.Date(2026, 12, 17, 23, 30, 0, 0, time.UTC)
	from, to := TaskWeekRange(fridayLate)
	if from != "2026-12-14" || to != "2026-12-18" {
		t.Fatalf("период %s…%s, ожидалось пн 2026-12-14 … пт 2026-12-18", from, to)
	}

	// Воскресенье — полная календарная неделя: понедельник–сегодня.
	sunday := time.Date(2026, 12, 13, 12, 0, 0, 0, familyLocation)
	from, to = TaskWeekRange(sunday)
	if from != "2026-12-07" || to != "2026-12-13" {
		t.Fatalf("период %s…%s, ожидалось пн 2026-12-07 … вс 2026-12-13", from, to)
	}

	// Понедельник — неделя только началась, период из одного дня.
	monday := time.Date(2026, 12, 14, 8, 0, 0, 0, familyLocation)
	from, to = TaskWeekRange(monday)
	if from != "2026-12-14" || to != "2026-12-14" {
		t.Fatalf("период %s…%s, ожидалось пн 2026-12-14 … пн 2026-12-14", from, to)
	}
}

func TestListTasksBetween(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	created, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Заправил постель", Reward: 5, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 60, Enabled: true, TaskGroup: "morning",
	})
	if err != nil {
		t.Fatal(err)
	}

	for _, date := range []string{"2026-12-09", "2026-12-10", "2026-12-13", "2026-12-15", "2026-12-16", "2026-12-17"} {
		insertTaskPending(t, gameStore, created.ID, created.Title, created.Reward, date)
	}

	// Границы периода включительны: 10-е и 16-е входят, 09-е и 17-е — нет.
	tasks, err := gameStore.ListTasksBetween(ctx, "2026-12-10", "2026-12-16")
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 4 {
		t.Fatalf("задание за период %d, ожидалось 4", len(tasks))
	}
	expected := []string{"2026-12-10", "2026-12-13", "2026-12-15", "2026-12-16"}
	for i, task := range tasks {
		if task.Date != expected[i] {
			t.Fatalf("задание #%d: дата %s, ожидалось %s", i, task.Date, expected[i])
		}
	}

	// Период задним числом (начало позже конца) не возвращает заданий.
	tasks, err = gameStore.ListTasksBetween(ctx, "2026-12-16", "2026-12-10")
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 0 {
		t.Fatalf("задать перевернутый период должен пустой список, получено %d", len(tasks))
	}
}

func insertWalletOpRaw(t *testing.T, gameStore *Store, kind string, amount int, basis string, opID any, createdAt string) {
	t.Helper()
	if _, err := gameStore.db.Exec(
		`INSERT INTO wallet_operations (kind, amount, basis, op_id, created_at) VALUES (?, ?, ?, ?, ?)`,
		kind, amount, basis, opID, createdAt); err != nil {
		t.Fatal(err)
	}
}

func TestWalletTotals(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	giveCoins(t, gameStore, 12)
	insertWalletOpRaw(t, gameStore, "spend", 5, "Покупка «Пальма»", nil, "2026-12-10 09:00:00")

	earned, spent, err := gameStore.WalletTotals(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if earned != 12 || spent != 5 {
		t.Fatalf("заработано %d / потрачено %d, ожидалось 12 / 5", earned, spent)
	}
	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 7 {
		t.Fatalf("баланс %d, ожидалось 7", balance)
	}
}

func TestWalletOpsBetweenAttributesByLocalDate(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	// Начисления за задания исключаются: в истории они показаны строками заданий.
	insertWalletOpRaw(t, gameStore, "earn", 5, "Задание «Умылся» выполнено", "task-42", "2026-12-15 10:00:00")
	// Бонусы за серии тоже исключаются: они показаны частью строки задания дня выдачи.
	insertWalletOpRaw(t, gameStore, "earn", 30, "Серия задания «Заправил постель»: 3 дня подряд", "streak-7-2026-12-15", "2026-12-15 21:30:00")
	// Покупка без op_id — попадает в историю.
	insertWalletOpRaw(t, gameStore, "spend", 50, "Покупка «Пальма»", nil, "2026-12-15 10:05:00")
	// Движение в 21:30 UTC — уже следующие сутки по времени семьи: относится к 16 декабря.
	insertWalletOpRaw(t, gameStore, "earn", 10, "Бонус за остров", nil, "2026-12-15 21:30:00")
	// Операция до начала периода: в расширенное SQL-окно попала, но по локальной дате отсечена.
	insertWalletOpRaw(t, gameStore, "earn", 10, "Старое начисление", nil, "2026-12-09 12:00:00")

	operations, err := gameStore.WalletOpsBetween(ctx, "2026-12-10", "2026-12-16")
	if err != nil {
		t.Fatal(err)
	}
	if len(operations) != 2 {
		t.Fatalf("движений %d, ожидалось 2: %+v", len(operations), operations)
	}
	if operations[0].Basis != "Покупка «Пальма»" || operations[0].Date != "2026-12-15" {
		t.Fatalf("покупка: %+v", operations[0])
	}
	if operations[1].Basis != "Бонус за остров" || operations[1].Date != "2026-12-16" {
		t.Fatalf("движение на границе локальной даты: %+v", operations[1])
	}
}

func TestHistoryTasksCarryStreakBonus(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	bonusTemplate, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Принял душ", Reward: 5, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 50, Enabled: true, TaskGroup: "morning",
		StreakDays: 3, StreakAmount: 40, StreakCurrency: "bonus",
	})
	if err != nil {
		t.Fatal(err)
	}
	coinTemplate, err := gameStore.CreateTemplate(ctx, TaskTemplate{
		Title: "Заправил постель", Reward: 5, Days: []int{1, 2, 3, 4, 5, 6, 7},
		SortOrder: 51, Enabled: true, TaskGroup: "morning",
		StreakDays: 2, StreakAmount: 30, StreakCurrency: "coin",
	})
	if err != nil {
		t.Fatal(err)
	}

	bonusIDs := []int64{}
	for _, date := range []string{"2026-12-10", "2026-12-11", "2026-12-12"} {
		bonusIDs = append(bonusIDs, insertTaskPending(t, gameStore, bonusTemplate.ID, bonusTemplate.Title, bonusTemplate.Reward, date))
	}
	confirmTaskNow(t, gameStore, bonusIDs[0])
	confirmTaskNow(t, gameStore, bonusIDs[1])
	third := confirmTaskNow(t, gameStore, bonusIDs[2])
	if third.StreakAmount != 40 || third.StreakCurrency != "bonus" {
		t.Fatalf("день 3: %+v", third)
	}

	coinID1 := insertTaskPending(t, gameStore, coinTemplate.ID, coinTemplate.Title, coinTemplate.Reward, "2026-12-10")
	coinID2 := insertTaskPending(t, gameStore, coinTemplate.ID, coinTemplate.Title, coinTemplate.Reward, "2026-12-11")
	confirmTaskNow(t, gameStore, coinID1)
	second := confirmTaskNow(t, gameStore, coinID2)
	if second.StreakAmount != 30 || second.StreakCurrency != "coin" {
		t.Fatalf("день 2 coin-серии: %+v", second)
	}

	tasks, err := gameStore.ListTasksBetween(ctx, "2026-12-10", "2026-12-12")
	if err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 5 {
		t.Fatalf("заданий %d, ожидалось 5: %+v", len(tasks), tasks)
	}
	byDateTemplate := make(map[string]DailyTask)
	for _, task := range tasks {
		byDateTemplate[fmt.Sprintf("%s|%d", task.Date, task.TemplateID)] = task
	}
	if got := byDateTemplate[fmt.Sprintf("2026-12-10|%d", bonusTemplate.ID)]; got.StreakAmount != 0 {
		t.Fatalf("день 1 бонус-серии не должен нести бонус: %+v", got)
	}
	got := byDateTemplate[fmt.Sprintf("2026-12-12|%d", bonusTemplate.ID)]
	if got.StreakAmount != 40 || got.StreakCurrency != "bonus" {
		t.Fatalf("бонус-серия в истории: %+v", got)
	}
	got = byDateTemplate[fmt.Sprintf("2026-12-11|%d", coinTemplate.ID)]
	if got.StreakAmount != 30 || got.StreakCurrency != "coin" {
		t.Fatalf("coin-серия в истории: %+v", got)
	}

	// Монетная серия не должна дублироваться отдельным движением в истории.
	operations, err := gameStore.WalletOpsBetween(ctx, "2026-12-10", "2026-12-12")
	if err != nil {
		t.Fatal(err)
	}
	for _, operation := range operations {
		if strings.Contains(operation.Basis, "Серия") {
			t.Fatalf("серия задвоилась движением: %+v", operation)
		}
	}
}
