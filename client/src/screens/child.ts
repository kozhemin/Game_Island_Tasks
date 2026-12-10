import {
  api,
  errorMessage,
  newOpId,
  type CatalogItem,
  type ChildItem,
  type DailyTask,
  type Island,
  type Wallet,
} from "../api";
import { itemIcon } from "../icons";
import { createIsland, type IslandHandle } from "../island";
import { confirmDialog, escapeHtml, showToast } from "../ui";

type ChildTab = "tasks" | "shop" | "items";

export function mountChild(root: HTMLElement, onLogout: () => void) {
  let tab: ChildTab = "tasks";
  let tasks: DailyTask[] = [];
  let wallet: Wallet = { balance: 0, bonus: 0, operations: [] };
  let catalog: CatalogItem[] = [];
  let islands: Island[] = [];
  let items: ChildItem[] = [];
  let selectedItemId: number | null = null;
  let lastBalance: number | null = null;
  let islandHandle: IslandHandle | null = null;
  let currentIslandId: number | null = null;

  root.innerHTML = `
    <div class="screen child-screen">
      <header class="topbar child-topbar">
        <div class="balance-chip" id="balance-chip">
          <span class="coin"></span>
          <span id="balance-value">0</span>
        </div>
        <div class="balance-chip bonus-chip" id="bonus-chip" title="Бонусы копятся за полностью заставленный остров">
          <span class="gem"></span>
          <span id="bonus-value">0</span>
        </div>
        <nav class="tabs">
          <button class="tab" data-tab="tasks" type="button">Задания <span class="badge hidden" id="tasks-badge">0</span></button>
          <button class="tab" data-tab="shop" type="button">Магазин</button>
          <button class="tab" data-tab="items" type="button">Мой остров</button>
        </nav>
        <button class="btn btn-ghost btn-small" id="logout" type="button">Выход</button>
      </header>
      <main class="content" id="tab-content"><p class="empty">Загрузка…</p></main>
    </div>`;

  root.querySelector("#logout")!.addEventListener("click", onLogout);
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tab = btn.dataset.tab as ChildTab;
      renderAll();
    });
  });

  async function refresh(): Promise<void> {
    islands = await api.islands();
    if (currentIslandId === null || !islands.some((island) => island.id === currentIslandId)) {
      currentIslandId = islands[0]?.id ?? null;
    }
    const [todayTasks, nextWallet, nextCatalog, nextItems] = await Promise.all([
      api.todayTasks(),
      api.wallet(),
      api.catalog(currentIslandId ?? undefined),
      api.items(),
    ]);
    tasks = todayTasks;
    wallet = nextWallet;
    catalog = nextCatalog;
    items = nextItems;
    if (selectedItemId !== null && !items.some((item) => item.id === selectedItemId)) {
      selectedItemId = null;
    }
    renderAll();
  }

  function renderAll(): void {
    root.querySelectorAll<HTMLButtonElement>(".tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    const pendingCount = tasks.filter((task) => task.status === "pending").length;
    const badge = root.querySelector("#tasks-badge")!;
    badge.textContent = String(pendingCount);
    badge.classList.toggle("hidden", pendingCount === 0);
    renderBalance();
    if (tab !== "items") {
      destroyIsland();
    }
    const content = root.querySelector<HTMLElement>("#tab-content")!;
    if (tab === "tasks") {
      renderTasks(content);
    } else if (tab === "shop") {
      renderShop(content);
    } else {
      renderItems(content);
    }
  }

  function renderBalance(): void {
    const value = root.querySelector("#balance-value")!;
    value.textContent = String(wallet.balance);
    const bonusValue = root.querySelector("#bonus-value")!;
    bonusValue.textContent = String(wallet.bonus);
    if (lastBalance !== null && wallet.balance > lastBalance) {
      const chip = root.querySelector<HTMLElement>("#balance-chip")!;
      chip.classList.remove("bump");
      void chip.offsetWidth;
      chip.classList.add("bump");
      showFloatPlus(wallet.balance - lastBalance);
    }
    lastBalance = wallet.balance;
  }

  function showFloatPlus(amount: number): void {
    const chip = root.querySelector<HTMLElement>("#balance-chip")!;
    const span = document.createElement("span");
    span.className = "float-plus";
    span.textContent = `+${amount}`;
    chip.appendChild(span);
    window.setTimeout(() => span.remove(), 1300);
  }

  function renderTasks(content: HTMLElement): void {
    if (tasks.length === 0) {
      content.innerHTML = `<p class="empty">На сегодня заданий нет.</p>`;
      return;
    }
    content.innerHTML = tasks.map(taskCard).join("");
    content.querySelectorAll<HTMLButtonElement>("[data-submit]").forEach((btn) => {
      btn.addEventListener("click", () => void submitTask(Number(btn.dataset.submit)));
    });
  }

  function taskCard(task: DailyTask): string {
    const comment = task.comment
      ? `<div class="task-comment">Родитель: ${escapeHtml(task.comment)}</div>`
      : "";
    let foot: string;
    if (task.status === "new") {
      foot = `<button class="btn btn-primary btn-wide" data-submit="${task.id}" type="button">Готово</button>`;
    } else if (task.status === "pending") {
      foot = `<span class="task-status pending">Ждёт подтверждения…</span>`;
    } else {
      foot = `<span class="task-status confirmed">Подтверждено</span>`;
    }
    return `
      <div class="card task-card">
        <div class="task-head">
          <span class="task-title">${escapeHtml(task.title)}</span>
          <span class="task-reward">+${task.reward}</span>
        </div>
        ${comment}
        <div class="task-foot">${foot}</div>
      </div>`;
  }

  async function submitTask(id: number): Promise<void> {
    try {
      await api.submitTask(id);
      showToast("Отправлено родителю на подтверждение");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderShop(content: HTMLElement): void {
    content.innerHTML = `${islandSwitcherHtml()}<div class="shop-grid">${catalog.map(shopCard).join("")}</div>`;
    bindIslandSwitcher(content);
    content.querySelectorAll<HTMLButtonElement>("[data-buy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = catalog.find((candidate) => candidate.id === Number(btn.dataset.buy));
        if (item) void buyItem(item);
      });
    });
  }

  function shopCard(item: CatalogItem): string {
    const button =
      wallet.balance >= item.price
        ? `<button class="btn btn-primary btn-wide" data-buy="${item.id}" type="button">Купить</button>`
        : `<button class="btn btn-wide" type="button" disabled>Не хватает монет</button>`;
    return `
      <div class="card shop-card">
        <div class="shop-visual kind-${escapeHtml(item.kind)}">${itemIcon(item.kind, 56)}</div>
        <div class="shop-name">${escapeHtml(item.name)}</div>
        <div class="shop-price">${item.price} монет</div>
        ${button}
      </div>`;
  }

  async function buyItem(item: CatalogItem): Promise<void> {
    const confirmed = await confirmDialog(`Купить «${item.name}» за ${item.price} монет?`, "Купить");
    if (!confirmed) return;
    try {
      await api.purchase(item.id, newOpId());
      showToast(`«${item.name}» куплен! Поставь его на остров во вкладке «Мой остров»`);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function currentIsland(): Island | undefined {
    return islands.find((island) => island.id === currentIslandId);
  }

  function itemsOnCurrentIsland(): ChildItem[] {
    return items.filter((item) => item.island_id === currentIslandId);
  }

  function islandSwitcherHtml(): string {
    if (islands.length < 2) return "";
    return `<div class="island-switcher">${islands
      .map(
        (island) =>
          `<button class="island-chip${island.id === currentIslandId ? " active" : ""}" data-island="${island.id}" type="button">${escapeHtml(island.name)}</button>`,
      )
      .join("")}</div>`;
  }

  function bindIslandSwitcher(content: HTMLElement): void {
    content.querySelectorAll<HTMLButtonElement>("[data-island]").forEach((btn) => {
      btn.addEventListener("click", () => void switchIsland(Number(btn.dataset.island)));
    });
  }

  async function switchIsland(id: number): Promise<void> {
    if (id === currentIslandId) return;
    currentIslandId = id;
    selectedItemId = null;
    destroyIsland();
    await refresh();
  }

  function renderItems(content: HTMLElement): void {
    const mount = content.querySelector("#phaser-mount");
    if (mount && islandHandle) {
      renderInventory(content);
      renderActionBar();
      islandHandle.sync(itemsOnCurrentIsland(), selectedItemId);
      return;
    }

    content.innerHTML = `
      ${islandSwitcherHtml()}
      <div class="items-layout">
        <section class="island-column">
          <div class="island-mount" id="phaser-mount"></div>
          <div class="action-bar hidden" id="action-bar">
            <span id="action-label"></span>
            <div class="row-buttons">
              <button class="btn btn-ghost hidden" id="btn-stash" type="button">Убрать в инвентарь</button>
              <button class="btn btn-ghost" id="btn-cancel" type="button">Отмена</button>
            </div>
          </div>
        </section>
        <aside class="inventory-panel">
          <h2 class="section-title">В инвентаре</h2>
          <div class="inventory-list" id="inventory-list"></div>
        </aside>
      </div>`;

    content.querySelector("#btn-cancel")!.addEventListener("click", () => {
      selectedItemId = null;
      renderAll();
    });
    content.querySelector("#btn-stash")!.addEventListener("click", () => void stashSelected());
    bindIslandSwitcher(content);
    renderInventory(content);

    try {
      islandHandle = createIsland(
        content.querySelector("#phaser-mount")!,
        (slot) => {
          void onIslandSlotTap(slot);
        },
        currentIsland()?.theme,
      );
    } catch {
      const mount = content.querySelector("#phaser-mount")!;
      mount.innerHTML = `<p class="empty">Не удалось запустить сцену острова. Перезагрузите страницу.</p>`;
      showToast("Не удалось запустить графическую сцену острова", true);
    }

    renderActionBar();
    islandHandle?.sync(itemsOnCurrentIsland(), selectedItemId);
  }

  function renderInventory(content: HTMLElement): void {
    const list = content.querySelector("#inventory-list");
    if (!list) return;
    const inventory = itemsOnCurrentIsland().filter((item) => item.slot === null);
    if (inventory.length === 0) {
      list.innerHTML = `<p class="empty">Пока пусто. Купи что-нибудь в магазине!</p>`;
      return;
    }
    list.innerHTML = inventory
      .map((item) => {
        const selectedClass = selectedItemId === item.id ? " selected" : "";
        return `<button class="inv-card${selectedClass}" data-item="${item.id}" type="button">
          ${itemIcon(item.kind, 34)}
          <span class="inv-name">${escapeHtml(item.name)}</span>
        </button>`;
      })
      .join("");
    list.querySelectorAll<HTMLButtonElement>("[data-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.item);
        selectedItemId = selectedItemId === id ? null : id;
        renderAll();
      });
    });
  }

  function renderActionBar(): void {
    const selected = itemsOnCurrentIsland().find((item) => item.id === selectedItemId);
    const bar = root.querySelector("#action-bar");
    if (!bar) return;
    const label = bar.querySelector("#action-label")!;
    const stash = bar.querySelector("#btn-stash")!;
    if (!selected) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    if (selected.slot !== null) {
      label.textContent = `«${selected.name}» стоит на месте ${selected.slot}. Переместить или убрать:`;
      stash.classList.remove("hidden");
    } else {
      label.textContent = `«${selected.name}»: выбери свободное место на острове`;
      stash.classList.add("hidden");
    }
  }

  async function onIslandSlotTap(slot: number): Promise<void> {
    const occupant = itemsOnCurrentIsland().find((item) => item.slot === slot);
    if (occupant) {
      selectedItemId = selectedItemId === occupant.id ? null : occupant.id;
      renderAll();
      return;
    }
    if (selectedItemId === null) {
      showToast("Сначала выбери предмет во вкладке «В инвентаре»", true);
      return;
    }
    try {
      const result = await api.placeItem(selectedItemId, slot);
      let message = `Готово! Предмет занял место ${slot}`;
      if (result.bonus_awarded) {
        message = `Остров полностью заставлен! Начислено +${result.bonus_amount ?? 0} бонусов`;
        if (result.unlocked_island) {
          message += ` Открыт новый остров: ${result.unlocked_island}`;
        }
      }
      showToast(message);
      selectedItemId = null;
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function stashSelected(): Promise<void> {
    if (selectedItemId === null) return;
    try {
      await api.stashItem(selectedItemId);
      selectedItemId = null;
      showToast("Предмет убран в инвентарь");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function destroyIsland(): void {
    if (islandHandle) {
      islandHandle.destroy();
      islandHandle = null;
    }
  }

  return { refresh, destroy: destroyIsland };
}