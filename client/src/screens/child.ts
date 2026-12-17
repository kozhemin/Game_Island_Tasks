import {
  api,
  errorMessage,
  newOpId,
  REWARD_TYPE_LABELS,
  type CatalogItem,
  type ChildItem,
  type DailyTask,
  type HeroStatus,
  type Island,
  type Reward,
  type RewardRequest,
  type Wallet,
} from "../api";
import { HERO_VARIANTS, heroPreviewSvg, heroVariant } from "../hero";
import { itemIcon, calendarIcon } from "../icons";
import { createIsland, type IslandHandle } from "../island";
import { garlandSvg, getSkin } from "../skin";
import { confirmDialog, escapeHtml, formatDate, overlayRoot, showInfoDialog, showToast } from "../ui";

type ChildTab = "tasks" | "shop" | "items" | "dream";

const REQUEST_STATUS_LABELS: Record<string, string> = {
  requested: "Ждёт решения родителя",
  scheduled: "Согласовано",
  fulfilled: "Выдано",
  cancelled: "Отменено",
};

const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

export function mountChild(root: HTMLElement, onLogout: () => void) {
  let tab: ChildTab = "tasks";
  let tasks: DailyTask[] = [];
  let wallet: Wallet = {
    balance: 0,
    coins_earned: 0,
    coins_spent: 0,
    bonus: 0,
    bonus_earned: 0,
    bonus_spent: 0,
    bonus_reserved: 0,
    island_bonus_amount: 500,
    operations: [],
    operations_total: 0,
  };
  let catalog: CatalogItem[] = [];
  let islands: Island[] = [];
  let items: ChildItem[] = [];
  let rewards: Reward[] = [];
  let requests: RewardRequest[] = [];
  let dreamReward: Reward | null = null;
  let selectedItemId: number | null = null;
  let lastBalance: number | null = null;
  let islandHandle: IslandHandle | null = null;
  let currentIslandId: number | null = null;
  let hero: HeroStatus | null = null;
  let heroModalOpen = false;
  let heroNameDraft = "";
  let heroAppearanceDraft: string | null = null;
  let voyaging = false;
  let pendingFadeIn = false;
  let renderedHeroKey = "";

  root.innerHTML = `
    <div class="screen child-screen">
      <header class="topbar child-topbar">
        <div class="balance-chip hintable" id="balance-chip" role="button" tabindex="0" aria-label="Монеты — нажми, чтобы узнать больше">
          <span class="coin"></span>
          <span id="balance-value">0</span>
        </div>
        <div class="balance-chip bonus-chip hintable" id="bonus-chip" role="button" tabindex="0" aria-label="Бонусы мотивации — нажми, чтобы узнать больше">
          <span class="gem"></span>
          <span id="bonus-value">0</span>
        </div>
        <nav class="tabs">
          <button class="tab" data-tab="tasks" type="button">Задания <span class="badge hidden" id="tasks-badge">0</span></button>
          <button class="tab" data-tab="shop" type="button">Магазин</button>
          <button class="tab" data-tab="items" type="button">Мой остров</button>
          <button class="tab" data-tab="dream" type="button">Мечта</button>
        </nav>
        <button class="btn btn-ghost btn-small" id="logout" type="button">Выход</button>
      </header>
      ${
        getSkin() === "newyear"
          ? `<div class="ny-garland-child" aria-hidden="true">${garlandSvg(240, 6, 8, 40, 4.5, 6.5)}</div>`
          : ""
      }
      <main class="content" id="tab-content"><p class="empty">Загрузка…</p></main>
    </div>`;

  root.querySelector("#logout")!.addEventListener("click", onLogout);
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (voyaging) return;
      tab = btn.dataset.tab as ChildTab;
      renderAll();
    });
  });

  const bindChipHint = (selector: string, handler: () => void): void => {
    const chip = root.querySelector<HTMLElement>(selector)!;
    chip.addEventListener("click", handler);
    chip.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handler();
      }
    });
  };
  bindChipHint("#balance-chip", showCoinsHint);
  bindChipHint("#bonus-chip", showBonusHint);

  function showCoinsHint(): void {
    showInfoDialog(
      "Монеты",
      `<p>Начисляются за задания, которые ты выполнил и родитель подтвердил.</p>` +
        `<p>Тратятся в магазине на предметы для острова.</p>` +
        `<p class="modal-info-value">Сейчас у тебя: ${wallet.balance}</p>`,
    );
  }

  function showBonusHint(): void {
    const perIsland = wallet.island_bonus_amount > 0 ? wallet.island_bonus_amount : 500;
    showInfoDialog(
      "Бонусы мотивации",
      `<p>Начисляются за полностью заставленный остров: сейчас <b>+${perIsland}</b> за каждый остров.</p>` +
        `<p>Копятся на реальные награды: выбери мечту во вкладке «Мечта» и запроси её у родителя.</p>` +
        `<ul class="modal-info-list">` +
        `<li>Доступно сейчас: <b>${wallet.bonus}</b></li>` +
        `<li>В резерве по заявкам: <b>${wallet.bonus_reserved}</b></li>` +
        `<li>Потрачено на награды: <b>${wallet.bonus_spent}</b></li>` +
        `<li>Заработано всего: <b>${wallet.bonus_earned}</b></li>` +
        `</ul>` +
        `<p class="modal-info-note">Бонусы нельзя потратить в магазине — только обменять на согласованную с родителем награду.</p>`,
    );
  }

  async function refresh(): Promise<void> {
    const [nextIslands, nextHero] = await Promise.all([api.islands(), api.hero()]);
    islands = nextIslands;
    hero = nextHero;
    if (currentIslandId === null || !islands.some((island) => island.id === currentIslandId)) {
      const lastIslandId = hero?.last_island_id ?? 0;
      const remembered = lastIslandId
        ? islands.find((island) => island.id === lastIslandId)
        : undefined;
      currentIslandId = remembered?.id ?? islands[0]?.id ?? null;
    }
    const [todayTasks, nextWallet, nextCatalog, nextItems, nextRewards, nextRequests, nextDream] =
      await Promise.all([
        api.todayTasks(),
        api.wallet(),
        api.catalog(currentIslandId ?? undefined),
        api.items(),
        api.rewards(),
        api.myRewardRequests(),
        api.dream(),
      ]);
    tasks = todayTasks;
    wallet = nextWallet;
    catalog = nextCatalog;
    items = nextItems;
    rewards = nextRewards;
    requests = nextRequests;
    dreamReward = nextDream.dream?.reward ?? null;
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
    } else if (tab === "dream") {
      renderDream(content);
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

  function taskDateLabel(): string | null {
    if (tasks.length === 0) return null;
    const raw = tasks[0].date;
    const parts = raw.split("-");
    if (parts.length !== 3) return null;
    const parsed = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (Number.isNaN(parsed.getTime())) return null;
    return `${formatDate(raw)} · ${WEEKDAYS_SHORT[parsed.getDay()]}`;
  }

  function renderTasks(content: HTMLElement): void {
    const strip = dreamReward ? dreamMiniHtml(dreamReward) : "";
    const dateLabel = taskDateLabel();
    const dateStrip = dateLabel
      ? `<div class="date-strip">${calendarIcon(18)}<span>${escapeHtml(dateLabel)}</span></div>`
      : "";
    const list =
      tasks.length === 0
        ? `<p class="empty">На сегодня заданий нет.</p>`
        : tasks.map(taskCard).join("");
    content.innerHTML = strip + dateStrip + list;
    content.querySelector("[data-goto-dream]")?.addEventListener("click", () => {
      tab = "dream";
      renderAll();
    });
    content.querySelectorAll<HTMLButtonElement>("[data-submit]").forEach((btn) => {
      btn.addEventListener("click", () => void submitTask(Number(btn.dataset.submit)));
    });
  }

  // Активная заявка ребёнка по награде (ожидает согласования или согласована).
  function activeRequestFor(reward: Reward): RewardRequest | undefined {
    return requests.find(
      (request) => request.reward_id === reward.id && isActiveStatus(request.status),
    );
  }

  // Бонусы, «накопленные» на награду: доступные плюс резерв по активной заявке.
  // Пока заявка не выдана, её бонусы уже «оплачены» под эту мечту — прогресс не уменьшается.
  // Резерв берётся из снимка цены заявки (price_bonus), а не из общего bonus_reserved:
  // у ребёнка может быть несколько активных заявок одновременно.
  function savedBonusFor(reward: Reward): number {
    const active = activeRequestFor(reward);
    if (!active) return wallet.bonus;
    return Math.min(reward.price_bonus, wallet.bonus + active.price_bonus);
  }

  function dreamProgressPercent(reward: Reward): number {
    if (reward.price_bonus <= 0) return 100;
    const percent = Math.round((savedBonusFor(reward) * 100) / reward.price_bonus);
    return Math.min(100, Math.max(0, percent));
  }

  function dreamRemaining(reward: Reward): number {
    return Math.max(0, reward.price_bonus - savedBonusFor(reward));
  }

  function dreamMiniHtml(reward: Reward): string {
    const disabledNote = reward.enabled
      ? ""
      : `<div class="dream-disabled-note">Награда отключена — выбери другую во вкладке «Мечта»</div>`;
    const active = activeRequestFor(reward);
    const statusNote = active
      ? `<div class="dream-status-note">${escapeHtml(requestStatusText(active))}</div>`
      : "";
    const remaining = dreamRemaining(reward);
    const progressText = active
      ? "Бонусы зарезервированы — накопления на месте"
      : remaining > 0
        ? `Осталось накопить ${remaining}`
        : "Хватает! Можно запросить награду";
    const footDetail = active
      ? `в резерве ${active.price_bonus} из ${reward.price_bonus}`
      : `доступно ${wallet.bonus}`;
    return `
      <button class="card dream-mini" data-goto-dream type="button">
        <div class="dream-mini-head">
          <span class="dream-mini-icon">${escapeHtml(reward.icon || "✨")}</span>
          <span class="dream-mini-title">Главная мечта: ${escapeHtml(reward.title)}</span>
          <span class="dream-mini-price">${reward.price_bonus} бонусов</span>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${dreamProgressPercent(reward)}%"></div></div>
        <div class="dream-mini-foot">${escapeHtml(progressText)} · ${footDetail}</div>
        ${disabledNote}${statusNote}
      </button>`;
  }

  function isActiveStatus(status: string): boolean {
    return status === "requested" || status === "scheduled";
  }

  function requestStatusText(request: RewardRequest): string {
    if (request.status === "scheduled") {
      const date = request.planned_date ? `, примерно ${formatDate(request.planned_date)}` : "";
      return `Заявка согласовано${date}`;
    }
    return REQUEST_STATUS_LABELS[request.status] ?? request.status;
  }

  function renderDream(content: HTMLElement): void {
    const stats = `
      <div class="bonus-stats">
        <div class="bonus-stat"><span class="bonus-stat-label">Заработано</span><span class="bonus-stat-value">${wallet.bonus_earned}</span></div>
        <div class="bonus-stat"><span class="bonus-stat-label">Потрачено</span><span class="bonus-stat-value">${wallet.bonus_spent}</span></div>
        <div class="bonus-stat"><span class="bonus-stat-label">В резерве</span><span class="bonus-stat-value">${wallet.bonus_reserved}</span></div>
        <div class="bonus-stat highlight"><span class="bonus-stat-label">Доступно</span><span class="bonus-stat-value">${wallet.bonus}</span></div>
      </div>`;

    const dreamCard = dreamReward ? dreamCardHtml(dreamReward) : emptyDreamHint();
    const catalogSection = rewards.length
      ? rewards.map(rewardCatalogCard).join("")
      : `<p class="empty">Пока нет наград. Попроси родителя добавить их в родительском кабинете.</p>`;
    const requestsSection = requests.length
      ? requests.map(myRequestCard).join("")
      : `<p class="empty">Заявок пока нет. Выбери мечту и запроси награду, когда накопишь бонусы.</p>`;

    content.innerHTML = `
      ${stats}
      <h2 class="section-title">Главная мечта</h2>
      ${dreamCard}
      <h2 class="section-title">Награды</h2>
      <div class="reward-grid">${catalogSection}</div>
      <h2 class="section-title">Мои заявки</h2>
      <div class="my-requests">${requestsSection}</div>`;

    content.querySelectorAll<HTMLButtonElement>("[data-make-dream]").forEach((btn) => {
      btn.addEventListener("click", () => void makeDream(Number(btn.dataset.makeDream)));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-request-reward]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const reward = rewards.find((candidate) => candidate.id === Number(btn.dataset.requestReward));
        if (reward) void requestReward(reward);
      });
    });
    content.querySelectorAll<HTMLButtonElement>("[data-cancel-request]").forEach((btn) => {
      btn.addEventListener("click", () => void cancelMyRequest(Number(btn.dataset.cancelRequest)));
    });
  }

  function emptyDreamHint(): string {
    return `<div class="card dream-card">
      <p class="empty">Выбери главную мечта ниже — она появится здесь с полосой накопления.</p>
    </div>`;
  }

  function dreamCardHtml(reward: Reward): string {
    const disabled = !reward.enabled;
    const disabledBanner = disabled
      ? `<div class="dream-disabled-banner">Родитель отключил эту награду. Выбери другую мечту из списка ниже.</div>`
      : "";
    const active = activeRequestFor(reward);
    const requestNote = active
      ? `<div class="dream-status-note">${escapeHtml(requestStatusText(active))} — бонусы зарезервированы, не переживай, накопления на месте.</div>`
      : "";
    const remaining = dreamRemaining(reward);
    const progressText = disabled
      ? "Награда недоступна"
      : active
        ? "Бонусы зарезервированы — накопления на месте"
        : remaining > 0
          ? `Осталось накопить ${remaining} бонусов`
          : "Бонусов хватит! Можно запросить награду";
    const footDetail = active
      ? `в резерве ${active.price_bonus} из ${reward.price_bonus}`
      : `доступно ${wallet.bonus} из ${reward.price_bonus}`;
    return `
      <div class="card dream-card${disabled ? " dream-card-disabled" : ""}">
        <div class="dream-head">
          <span class="dream-icon">${escapeHtml(reward.icon || "✨")}</span>
          <div class="dream-titles">
            <span class="dream-name">${escapeHtml(reward.title)}</span>
            <span class="dream-type">${escapeHtml(REWARD_TYPE_LABELS[reward.type] ?? reward.type)}</span>
          </div>
          <span class="dream-price"><span class="gem"></span>${reward.price_bonus}</span>
        </div>
        <div class="progress-track big"><div class="progress-fill" style="width:${dreamProgressPercent(reward)}%"></div></div>
        <div class="dream-foot">${escapeHtml(progressText)} · ${footDetail}</div>
        ${disabledBanner}${requestNote}
      </div>`;
  }

  function rewardCatalogCard(reward: Reward): string {
    const isDream = dreamReward?.id === reward.id;
    const hasActive = activeRequestFor(reward) !== undefined;
    const affordable = wallet.bonus >= reward.price_bonus;
    let action: string;
    if (hasActive) {
      action = `<button class="btn btn-wide" type="button" disabled>Заявка уже отправлена</button>`;
    } else if (!affordable) {
      action = `<button class="btn btn-wide" type="button" disabled>Не хватает бонусов</button>`;
    } else {
      action = `<button class="btn btn-primary btn-wide" data-request-reward="${reward.id}" type="button">Запросить</button>`;
    }
    const dreamButton = isDream
      ? `<span class="dream-badge">⭐ Главная мечта</span>`
      : `<button class="btn btn-ghost btn-small" data-make-dream="${reward.id}" type="button">Сделать мечтой</button>`;
    const conditions = reward.conditions
      ? `<div class="reward-conditions">Условия: ${escapeHtml(reward.conditions)}</div>`
      : "";
    const description = reward.description
      ? `<div class="reward-description">${escapeHtml(reward.description)}</div>`
      : "";
    return `
      <div class="card reward-card${isDream ? " reward-card-dream" : ""}">
        <div class="reward-head">
          <span class="reward-icon">${escapeHtml(reward.icon || "✨")}</span>
          <div class="reward-titles">
            <span class="reward-name">${escapeHtml(reward.title)}</span>
            <span class="reward-type">${escapeHtml(REWARD_TYPE_LABELS[reward.type] ?? reward.type)}</span>
          </div>
          <span class="reward-price"><span class="gem"></span>${reward.price_bonus}</span>
        </div>
        ${description}${conditions}
        <div class="reward-foot">${dreamButton}${action}</div>
      </div>`;
  }

  async function makeDream(rewardId: number): Promise<void> {
    const reward = rewards.find((candidate) => candidate.id === rewardId);
    if (!reward) return;
    const confirmed = await confirmDialog(`Сделать «${reward.title}» главной мечтой?`, "Сделать мечтой");
    if (!confirmed) return;
    try {
      await api.setDream(rewardId);
      showToast(`Главная мечта: «${reward.title}»`);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function requestReward(reward: Reward): Promise<void> {
    const confirmed = await confirmDialog(
      `Запросить «${reward.title}» за ${reward.price_bonus} бонусов? Бонусы будут заморожены до выдачи или отмены.`,
      "Запросить",
    );
    if (!confirmed) return;
    try {
      await api.requestReward(reward.id, newOpId());
      showToast(`Заявка отправлена родителю: «${reward.title}»`);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function cancelMyRequest(id: number): Promise<void> {
    const confirmed = await confirmDialog("Отменить заявку? Зарезервированные бонусы вернутся в доступные.", "Отменить заявку");
    if (!confirmed) return;
    try {
      await api.cancelMyRewardRequest(id);
      showToast("Заявка отменена");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function myRequestCard(request: RewardRequest): string {
    const plan =
      request.status === "scheduled" && (request.planned_date || request.comment)
        ? `<div class="request-plan">Родитель: ${request.planned_date ? `примерно ${formatDate(request.planned_date)}` : ""}${request.planned_date && request.comment ? " · " : ""}${escapeHtml(request.comment)}</div>`
        : "";
    const cancel =
      request.status === "requested"
        ? `<button class="btn btn-ghost btn-small" data-cancel-request="${request.id}" type="button">Отменить</button>`
        : "";
    return `
      <div class="card request-card">
        <div class="request-head">
          <span class="request-title">${escapeHtml(request.title)}</span>
          <span class="request-price"><span class="gem"></span>${request.price_bonus}</span>
          <span class="task-status ${request.status}">${escapeHtml(REQUEST_STATUS_LABELS[request.status] ?? request.status)}</span>
        </div>
        ${plan}${cancel}
      </div>`;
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
    const ownedCount = items.filter((candidate) => candidate.catalog_id === item.id).length;
    const ownedBadge =
      ownedCount > 0
        ? `<span class="shop-count" aria-label="Уже куплено: ${ownedCount}">×${ownedCount}</span>`
        : "";
    const button =
      wallet.balance >= item.price
        ? `<button class="btn btn-primary btn-wide" data-buy="${item.id}" type="button">Купить</button>`
        : `<button class="btn btn-wide" type="button" disabled>Не хватает монет</button>`;
    return `
      <div class="card shop-card">
        <div class="shop-visual kind-${escapeHtml(item.kind)}">${itemIcon(item.kind, 56)}${ownedBadge}</div>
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
    const chips =
      islands.length >= 2
        ? islands
            .map(
              (island) =>
                `<button class="island-chip${island.id === currentIslandId ? " active" : ""}" data-island="${island.id}" type="button">${escapeHtml(island.name)}</button>`,
            )
            .join("")
        : "";
    // Аватар героя стоит в одном ряду с меню островов; по тапу — модалка имени и внешности.
    const avatar = heroAvatarHtml();
    if (!chips && !avatar) return "";
    return `<div class="island-switcher">${chips}${avatar}</div>`;
  }

  function heroAvatarHtml(): string {
    if (!hero?.unlocked) return "";
    const hasProfile = hero.has_profile;
    const preview = hasProfile ? hero.appearance : HERO_VARIANTS[0].key;
    const label = hasProfile ? `Герой ${hero.name}: имя и внешность` : "Создать героя";
    return `<button class="hero-avatar-btn${hasProfile ? "" : " empty"}" id="hero-avatar" type="button" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${heroPreviewSvg(preview, 34)}${
      hasProfile ? "" : '<span class="hero-avatar-plus" aria-hidden="true">+</span>'
    }</button>`;
  }

  function bindIslandSwitcher(content: HTMLElement): void {
    content.querySelectorAll<HTMLButtonElement>("[data-island]").forEach((btn) => {
      btn.addEventListener("click", () => void switchIsland(Number(btn.dataset.island)));
    });
  }

  async function switchIsland(id: number): Promise<void> {
    if (id === currentIslandId || voyaging) return;
    if (hero?.boat_unlocked && islandHandle) {
      voyaging = true;
      const direction = sailDirection(id);
      islandHandle.playVoyage(direction, () => {
        voyaging = false;
        pendingFadeIn = true;
        currentIslandId = id;
        selectedItemId = null;
        void commitIslandChange();
      });
      return;
    }
    currentIslandId = id;
    selectedItemId = null;
    destroyIsland();
    await refresh();
    persistLastIsland();
  }

  async function commitIslandChange(): Promise<void> {
    destroyIsland();
    await refresh();
    persistLastIsland();
  }

  function sailDirection(id: number): 1 | -1 {
    const from = islands.findIndex((island) => island.id === currentIslandId);
    const to = islands.findIndex((island) => island.id === id);
    return to >= from ? 1 : -1;
  }

  function persistLastIsland(): void {
    if (currentIslandId !== null) {
      api.setHeroIsland(currentIslandId).catch(() => {});
    }
  }

  function boatTapped(): void {
    if (voyaging) return;
    if (islands.length < 2) {
      showToast("Пока открыт только этот остров");
      return;
    }
    const index = islands.findIndex((island) => island.id === currentIslandId);
    const next = islands[(index + 1) % islands.length];
    void switchIsland(next.id);
  }

  // ===== Герой: аватар в ряду с меню островов, модалка имени и внешности =====

  function heroSectionHtml(): string {
    if (!hero) return "";
    if (!hero.unlocked) {
      const left = Math.max(0, hero.required_confirmations - hero.confirmed_count);
      return `<div class="hero-teaser">Герой появится после ${hero.required_confirmations} выполненных заданий — осталось ${left}.</div>`;
    }
    if (!hero.has_profile) {
      // Одна строка, пока герой не создан: аватар сам по себе легко теряется.
      return `<div class="hero-teaser">Герой готов! Нажми на его аватар в ряду с островами, чтобы дать имя и выбрать внешность.</div>`;
    }
    // Герой открыт: аватар с кнопкой редактирования живёт в ряду меню островов.
    return "";
  }

  function openHeroModal(): void {
    if (heroModalOpen) return;
    heroNameDraft = hero?.name ?? "";
    heroAppearanceDraft = hero?.appearance ?? null;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.id = "hero-modal-backdrop";
    backdrop.innerHTML = heroModalHtml();
    overlayRoot().appendChild(backdrop);
    heroModalOpen = true;
    bindHeroModal(backdrop);
  }

  function closeHeroModal(): void {
    overlayRoot().querySelector("#hero-modal-backdrop")?.remove();
    heroModalOpen = false;
    heroNameDraft = "";
    heroAppearanceDraft = null;
  }

  function heroModalHtml(): string {
    const isEditing = hero?.has_profile === true;
    const selected = heroAppearanceDraft || hero?.appearance || HERO_VARIANTS[0].key;
    const selectedVariant = heroVariant(selected);
    const variants = HERO_VARIANTS.map(
      (variant) => `
        <button class="hero-variant${variant.key === selected ? " selected" : ""}" data-hero-variant="${variant.key}" type="button">
          ${heroPreviewSvg(variant.key, 46)}
          <span>${escapeHtml(variant.label)}</span>
        </button>`,
    ).join("");
    const title = isEditing ? "Герой: имя и внешность" : "У тебя есть герой! Как его зовут?";
    return `
      <div class="modal modal-hero">
        <div class="hero-form-title">${escapeHtml(title)}</div>
        <div class="hero-pick-stage">
          <span class="hero-stage-preview" id="hero-stage-preview">${heroPreviewSvg(selectedVariant.key, 96)}</span>
          <span class="hero-stage-info">
            <span class="hero-stage-label" id="hero-stage-label">${escapeHtml(selectedVariant.label)}</span>
            <span class="hero-stage-hint">Выбери внешность ниже — герой сразу переодевается</span>
          </span>
        </div>
        <div class="field">
          <span class="field-label">Имя (до 24 символов)</span>
          <input class="input" id="hero-name" type="text" maxlength="24" value="${escapeHtml(heroNameDraft)}" />
        </div>
        <div class="field">
          <span class="field-label">Внешность</span>
          <div class="hero-variants">${variants}</div>
        </div>
        <div class="row-buttons">
          <button class="btn btn-primary" id="hero-save" type="button">Сохранить</button>
          ${isEditing ? `<button class="btn btn-ghost" id="hero-cancel" type="button">Отмена</button>` : ""}
        </div>
      </div>`;
  }

  function bindHeroModal(backdrop: HTMLElement): void {
    backdrop.querySelector("#hero-cancel")?.addEventListener("click", () => closeHeroModal());
    backdrop.querySelectorAll<HTMLButtonElement>("[data-hero-variant]").forEach((btn) => {
      btn.addEventListener("click", () => {
        heroAppearanceDraft = btn.dataset.heroVariant ?? null;
        const key = heroAppearanceDraft ?? HERO_VARIANTS[0].key;
        backdrop.querySelectorAll<HTMLElement>(".hero-variant").forEach((other) => {
          other.classList.toggle("selected", other === btn);
        });
        const preview = backdrop.querySelector<HTMLElement>("#hero-stage-preview");
        if (preview) {
          preview.innerHTML = heroPreviewSvg(key, 96);
          preview.classList.remove("pop");
          void preview.offsetWidth;
          preview.classList.add("pop");
        }
        const label = backdrop.querySelector("#hero-stage-label");
        if (label) label.textContent = heroVariant(key).label;
      });
    });
    backdrop.querySelector<HTMLInputElement>("#hero-name")?.addEventListener("input", (event) => {
      heroNameDraft = (event.target as HTMLInputElement).value;
    });
    backdrop.querySelector("#hero-save")?.addEventListener("click", () => void saveHeroProfile());
  }

  async function saveHeroProfile(): Promise<void> {
    const name = heroNameDraft.trim();
    const appearance = heroAppearanceDraft || hero?.appearance || HERO_VARIANTS[0].key;
    if (!name) {
      showToast("Введите имя героя", true);
      return;
    }
    try {
      hero = await api.saveHero(name, appearance);
      closeHeroModal();
      showToast(`Герой с нами: ${hero.name}!`);
      destroyIsland();
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function heroStateKey(): string {
    if (!hero) return "none";
    if (!hero.unlocked) return "teaser";
    return `hero:${hero.name}:${hero.appearance}`;
  }

  function renderItems(content: HTMLElement): void {
    const stateKey = heroStateKey();
    const mount = content.querySelector("#phaser-mount");
    if (mount && islandHandle && renderedHeroKey === stateKey) {
      renderInventory(content);
      renderActionBar();
      renderIslandCaption();
      islandHandle.sync(itemsOnCurrentIsland(), selectedItemId);
      return;
    }

    content.innerHTML = `
      ${islandSwitcherHtml()}
      ${heroSectionHtml()}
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
          <div class="island-caption" id="island-caption"></div>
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
    content.querySelector("#hero-avatar")?.addEventListener("click", () => openHeroModal());
    renderInventory(content);

    const fadeIn = pendingFadeIn;
    pendingFadeIn = false;
    try {
      islandHandle = createIsland(
        content.querySelector("#phaser-mount")!,
        (slot) => {
          void onIslandSlotTap(slot);
        },
        currentIsland()?.theme,
        false,
        {
          hero: hero?.has_profile ? { appearance: hero.appearance, name: hero.name } : null,
          boat: !!hero?.boat_unlocked,
          onBoatTap: () => boatTapped(),
          fadeIn,
        },
      );
      renderedHeroKey = stateKey;
    } catch {
      const mount = content.querySelector("#phaser-mount")!;
      mount.innerHTML = `<p class="empty">Не удалось запустить сцену острова. Перезагрузите страницу.</p>`;
      showToast("Не удалось запустить графическую сцену острова", true);
    }

    renderActionBar();
    renderIslandCaption();
    islandHandle?.sync(itemsOnCurrentIsland(), selectedItemId);
  }

  /** Счётчик под сценой: занято мест и сколько РАЗНЫХ предметов (бонус — за разнообразие). */
  function renderIslandCaption(): void {
    const caption = root.querySelector("#island-caption");
    if (!caption) return;
    const island = currentIsland();
    if (!island) {
      caption.textContent = "";
      return;
    }
    const placed = itemsOnCurrentIsland().filter((item) => item.slot !== null);
    const distinctKinds = new Set(placed.map((item) => item.kind)).size;
    // Порог зеркалит серверное правило islandRequiredDifferentKinds (min(5, размер каталога острова)).
    const requiredKinds = Math.min(5, catalog.length);
    const diversityText =
      distinctKinds >= requiredKinds
        ? `${distinctKinds}`
        : `${distinctKinds} из ${requiredKinds}`;
    caption.textContent = `Занято ${placed.length} из ${island.slot_count} мест · разных предметов ${diversityText}`;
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
          <span class="inv-icon">${itemIcon(item.kind, 34)}<span class="inv-count">×${item.purchased_count}</span></span>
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
      if (
        result.island_full &&
        (result.different_kinds ?? 0) < (result.required_different ?? 0)
      ) {
        message =
          `Все места заняты! Бонус даётся за разные предметы: сейчас ${result.different_kinds} из ${result.required_different}. ` +
          "Убери лишний предмет и поставь другой — бонус начислится автоматически";
      }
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
    renderedHeroKey = "";
  }

  return {
    refresh,
    destroy: () => {
      // Модалка живёт в overlay-root и переживает перерисовки — убираем её при разрушении экрана.
      closeHeroModal();
      destroyIsland();
    },
  };
}