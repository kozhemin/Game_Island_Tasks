package store

import (
	"context"
	"errors"
	"testing"
)

func TestDevGrants(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	if err := gameStore.GrantCoins(ctx, 100, "dev-coin-1"); err != nil {
		t.Fatal(err)
	}
	balance, err := gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 100 {
		t.Fatalf("баланс %d, ожидалось 100", balance)
	}

	operations, err := gameStore.ListWalletOps(ctx, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(operations) != 1 || operations[0].Kind != "earn" || operations[0].Amount != 100 {
		t.Fatalf("журнал монет: %+v", operations)
	}

	if err := gameStore.GrantBonuses(ctx, 50, "dev-bonus-1"); err != nil {
		t.Fatal(err)
	}
	bonus, err := gameStore.BonusBalance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if bonus != 50 {
		t.Fatalf("бонусы %d, ожидалось 50", bonus)
	}

	for _, amount := range []int{0, -5, maxDevGrantAmount + 1} {
		if err := gameStore.GrantCoins(ctx, amount, "dev-x"); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("сумма %d должна отклоняться, получено %v", amount, err)
		}
	}
	if err := gameStore.GrantBonuses(ctx, 10, "  "); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("пустой op_id должен отклоняться, получено %v", err)
	}

	// Повтор с тем же op_id идемпотентен: без ошибки и без двойного начисления.
	if err := gameStore.GrantCoins(ctx, 100, "dev-coin-1"); err != nil {
		t.Fatalf("повторный запрос с тем же op_id должен быть идемпотентным: %v", err)
	}
	balance, err = gameStore.Balance(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if balance != 100 {
		t.Fatalf("баланс после повтора %d, ожидалось 100", balance)
	}
}

func TestFillIsland(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	islands, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	mainID := islands[0].ID

	outcome, err := gameStore.FillIsland(ctx, mainID)
	if err != nil {
		t.Fatal(err)
	}
	if outcome.Added != 16 {
		t.Fatalf("добавлено %d предметов, ожидалось 16", outcome.Added)
	}
	if !outcome.BonusAwarded || outcome.BonusAmount != 500 {
		t.Fatalf("бонус за заполнение: %+v", outcome)
	}
	if outcome.UnlockedIsland != "Ледяной остров" {
		t.Fatalf("открытый остров %q", outcome.UnlockedIsland)
	}

	if _, err := gameStore.FillIsland(ctx, mainID); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("повторное заполнение занятого острова должно отклоняться, получено %v", err)
	}

	items, err := gameStore.ListChildItems(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 16 {
		t.Fatalf("предметов %d, ожидалось 16", len(items))
	}
	for _, item := range items {
		if item.Slot == nil {
			t.Fatal("все предметы должны стоять на местах")
		}
	}

	// Закрытый остров заполнять нельзя.
	all, err := gameStore.ListAllIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var iceID int64
	for _, island := range all {
		if island.Key == "ice" {
			iceID = island.ID
			if !island.Unlocked {
				t.Fatal("ледяной остров должен быть открыт после заполнения главного")
			}
		}
	}
	if err := gameStore.SetIslandUnlocked(ctx, iceID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := gameStore.FillIsland(ctx, iceID); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("заполнение закрытого острова должно отклоняться, получено %v", err)
	}
	if err := gameStore.SetIslandUnlocked(ctx, iceID, true); err != nil {
		t.Fatal(err)
	}
	visible, err := gameStore.ListIslands(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(visible) != 2 {
		t.Fatalf("после открытия островов %d, ожидалось 2", len(visible))
	}
}

func TestPreviewDayTasks(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	saturday, err := gameStore.PreviewDayTasks(ctx, 6)
	if err != nil {
		t.Fatal(err)
	}
	if len(saturday) != 4 {
		t.Fatalf("в субботу %d заданий, ожидалось 4 (без школьного)", len(saturday))
	}
	for _, task := range saturday {
		if task.Title == "Сам собрался в школу" {
			t.Fatal("школьное задание не должно попадать на субботу")
		}
	}

	weekday, err := gameStore.PreviewDayTasks(ctx, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(weekday) != 5 {
		t.Fatalf("в понедельник %d заданий, ожидалось 5", len(weekday))
	}

	if _, err := gameStore.PreviewDayTasks(ctx, 0); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("день 0 должен отклоняться, получено %v", err)
	}
	if _, err := gameStore.PreviewDayTasks(ctx, 8); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("день 8 должен отклоняться, получено %v", err)
	}
}

func TestDevHeroUnlock(t *testing.T) {
	gameStore := newTestStore(t)
	ctx := context.Background()

	status, err := gameStore.GetHeroStatus(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if status.Unlocked {
		t.Fatal("герой не должен быть открыт без подтверждённых заданий")
	}

	if err := gameStore.SetDevHeroUnlocked(ctx, true); err != nil {
		t.Fatal(err)
	}
	status, err = gameStore.GetHeroStatus(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !status.Unlocked {
		t.Fatal("переключатель разработчика должен открывать героя")
	}
	if _, err := gameStore.SaveHero(ctx, "Тим", "boy"); err != nil {
		t.Fatalf("сохранение профиля героя после открытия: %v", err)
	}

	if err := gameStore.SetDevHeroUnlocked(ctx, false); err != nil {
		t.Fatal(err)
	}
	status, err = gameStore.GetHeroStatus(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if status.Unlocked {
		t.Fatal("после выключения переключателя герой снова закрыт (профиль сохранён)")
	}
	if !status.HasProfile || status.Name != "Тим" {
		t.Fatalf("профиль героя должен сохраниться: %+v", status)
	}
}
