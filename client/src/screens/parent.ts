import {
  api,
  backupExportUrl,
  errorMessage,
  newOpId,
  REWARD_TYPE_LABELS,
  type ChildItem,
  type DailyTask,
  type FamilySettings,
  type FillIslandResult,
  type HistoryOperation,
  type HistoryResponse,
  type ParentBonuses,
  type ParentIslandView,
  type PreviewTask,
  type Reward,
  type RewardInput,
  type RewardRequest,
  type SkinId,
  type TaskTemplate,
  type Wallet,
} from "../api";
import { itemIcon } from "../icons";
import { createIsland, type IslandHandle } from "../island";
import { applySkin } from "../skin";
import { confirmDialog, escapeHtml, formatDate, formatDateTime, showToast } from "../ui";

type ParentTab = "queue" | "history" | "templates" | "island" | "rewards" | "settings" | "dev";

const DAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const REWARD_REQUEST_STATUS_LABELS: Record<string, string> = {
  requested: "Запрошено ребёнком",
  scheduled: "Согласовано",
  fulfilled: "Выдано",
  cancelled: "Отменено",
};

const ICON_PRESETS = [
  "🍦",
  "🍔",
  "🎬",
  "🎡",
  "🧩",
  "📚",
  "💰",
  "🎮",
  "🎨",
  "⚽",
  "🏖️",
  "🎁",
  "✨",
  "🎪",
  "👨‍👩‍👧",
  "🚲",
];

export function mountParent(root: HTMLElement, onLogout: () => void) {
  let tab: ParentTab = "queue";
  let pending: DailyTask[] = [];
  // История за выбранный период; активный период null — текущая календарная неделя (дефолт сервера).
  let historyData: HistoryResponse | null = null;
  let historyFrom: string | null = null;
  let historyTo: string | null = null;
  let periodPickerOpen = false;
  let walletSummary: Wallet | null = null;
  let templates: TaskTemplate[] = [];
  // Показывать ли выключенные шаблоны: по умолчанию скрыты, показываются доп. галочкой.
  let showDisabledTemplates = false;
  let editing: TaskTemplate | null = null;
  let rejectingId: number | null = null;
  let islandView: ParentIslandView | null = null;
  let parentIslandId: number | null = null;
  let islandHandle: IslandHandle | null = null;
  let renderedIslandKey: string | null = null;
  let bonuses: ParentBonuses = { bonus: 0, earned: 0, spent: 0, reserved: 0, entries: [] };
  let rewards: Reward[] = [];
  let rewardRequests: RewardRequest[] = [];
  let editingReward: (RewardInput & { id: number }) | null = null;
  let schedulingRequestId: number | null = null;
  let settings: FamilySettings | null = null;
  let importingBackup = false;
  let devMode = false;
  let previewDay: number | null = null;
  let previewTasks: PreviewTask[] = [];

  root.innerHTML = `
    <div class="screen parent-screen">
      <header class="topbar">
        <h1 class="screen-title">Родительский кабинет</h1>
        <button class="btn btn-ghost" id="logout" type="button">Выйти</button>
      </header>
      <nav class="tabs">
        <button class="tab" data-tab="queue" type="button">Очередь <span class="badge hidden" id="queue-badge">0</span></button>
        <button class="tab" data-tab="history" type="button">История</button>
        <button class="tab" data-tab="templates" type="button">Шаблоны</button>
        <button class="tab" data-tab="island" type="button">Остров</button>
        <button class="tab" data-tab="rewards" type="button">Награды <span class="badge hidden" id="rewards-badge">0</span></button>
        <button class="tab" data-tab="settings" type="button">Настройки</button>
        <button class="tab hidden" data-tab="dev" type="button">Разработчик</button>
      </nav>
      <main class="content" id="tab-content"><p class="empty">Загрузка…</p></main>
    </div>`;

  root.querySelector("#logout")!.addEventListener("click", onLogout);
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tab = btn.dataset.tab as ParentTab;
      // Открытая форма периода не должна замораживать polling на других вкладках.
      periodPickerOpen = false;
      renderAll();
    });
  });

  function uiBusy(): boolean {
    return (
      editing !== null ||
      rejectingId !== null ||
      editingReward !== null ||
      schedulingRequestId !== null ||
      importingBackup ||
      periodPickerOpen
    );
  }

  async function refresh(): Promise<void> {
    if (uiBusy()) return;
    const [nextPending, nextHistory, nextWallet, nextTemplates, nextIslandView, nextBonuses, nextRewards, nextRewardRequests, nextSettings, nextDevStatus] =
      await Promise.all([
        api.pendingTasks(),
        api.history(historyFrom ?? undefined, historyTo ?? undefined),
        api.wallet(),
        api.templates(),
        api.parentIsland(),
        api.parentBonuses(),
        api.parentRewards(),
        api.parentRewardRequests(),
        api.parentSettings(),
        api.devStatus().catch(() => ({ enabled: false })),
      ]);
    // Пока запрос летел, пользователь мог открыть форму — не перерисовываем её поверх его ввода.
    if (uiBusy()) return;
    pending = nextPending;
    historyData = nextHistory;
    walletSummary = nextWallet;
    templates = nextTemplates;
    islandView = nextIslandView;
    bonuses = nextBonuses;
    rewards = nextRewards;
    rewardRequests = nextRewardRequests;
    settings = nextSettings;
    devMode = nextDevStatus.enabled;
    if (parentIslandId === null || !islandView.islands.some((island) => island.id === parentIslandId)) {
      parentIslandId = islandView.islands.find((island) => island.unlocked)?.id ?? islandView.islands[0]?.id ?? null;
    }
    renderAll();
  }

  function renderAll(): void {
    const devTab = root.querySelector<HTMLButtonElement>('[data-tab="dev"]')!;
    devTab.classList.toggle("hidden", !devMode);
    if (tab === "dev" && !devMode) {
      tab = "queue";
    }
    root.querySelectorAll<HTMLButtonElement>(".tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    const badge = root.querySelector("#queue-badge")!;
    badge.textContent = String(pending.length);
    badge.classList.toggle("hidden", pending.length === 0);
    const activeRequests = rewardRequests.filter(
      (request) => request.status === "requested" || request.status === "scheduled",
    );
    const rewardsBadge = root.querySelector("#rewards-badge")!;
    rewardsBadge.textContent = String(activeRequests.length);
    rewardsBadge.classList.toggle("hidden", activeRequests.length === 0);

    if (tab !== "island") {
      destroyIsland();
    }

    const content = root.querySelector<HTMLElement>("#tab-content")!;
    if (tab === "queue") {
      renderQueue(content);
    } else if (tab === "history") {
      renderHistory(content);
    } else if (tab === "island") {
      renderIslandView(content);
    } else if (tab === "rewards") {
      renderRewards(content);
    } else if (tab === "settings") {
      renderSettings(content);
    } else if (tab === "dev") {
      renderDev(content);
    } else {
      renderTemplates(content);
    }
  }

  function renderQueue(content: HTMLElement): void {
    if (pending.length === 0) {
      content.innerHTML = `<p class="empty">Все задания подтверждены. Очередь пуста.</p>`;
      return;
    }
    content.innerHTML = pending
      .map((task) => {
        const rejectForm =
          rejectingId === task.id
            ? `<div class="reject-form">
                <textarea class="input" id="reject-comment" rows="2" maxlength="200" placeholder="Комментарий (необязательно)"></textarea>
                <div class="row-buttons">
                  <button class="btn btn-danger" data-reject-send="${task.id}" type="button">Вернуть</button>
                  <button class="btn btn-ghost" data-reject-cancel type="button">Отмена</button>
                </div>
              </div>`
            : "";
        return `
          <div class="card queue-card">
            <div class="queue-head">
              <span class="queue-date">${formatDate(task.date)}</span>
              <span class="task-title">${escapeHtml(task.title)}</span>
              <span class="task-reward">+${task.reward}</span>
            </div>
            ${rejectForm}
            <div class="row-buttons">
              <button class="btn btn-primary" data-confirm="${task.id}" type="button">Подтвердить</button>
              <button class="btn btn-ghost" data-reject="${task.id}" type="button" ${rejectingId === task.id ? "disabled" : ""}>Вернуть</button>
            </div>
          </div>`;
      })
      .join("");

    content.querySelectorAll<HTMLButtonElement>("[data-confirm]").forEach((btn) => {
      btn.addEventListener("click", () => void confirmTask(Number(btn.dataset.confirm)));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-reject]").forEach((btn) => {
      btn.addEventListener("click", () => {
        rejectingId = Number(btn.dataset.reject);
        renderAll();
        root.querySelector<HTMLTextAreaElement>("#reject-comment")?.focus();
      });
    });
    content.querySelector("[data-reject-cancel]")?.addEventListener("click", () => {
      rejectingId = null;
      renderAll();
    });
    content.querySelectorAll<HTMLButtonElement>("[data-reject-send]").forEach((btn) => {
      btn.addEventListener("click", () => void sendReject(Number(btn.dataset.rejectSend)));
    });
  }

  async function confirmTask(id: number): Promise<void> {
    try {
      const result = await api.confirmTask(id);
      const streak = result.streak_amount
        ? ` · серия! +${result.streak_amount} ${
            result.streak_currency === "coin" ? coinsWord(result.streak_amount) : bonusesWord(result.streak_amount)
          }`
        : "";
      showToast(result.awarded ? `Подтверждено: монеты начислены${streak}` : "Это задание уже было подтверждено");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function sendReject(id: number): Promise<void> {
    const commentEl = root.querySelector<HTMLTextAreaElement>("#reject-comment");
    const comment = commentEl ? commentEl.value.trim() : "";
    try {
      await api.rejectTask(id, comment);
      rejectingId = null;
      showToast("Задание возвращено ребёнку");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  interface HistoryDayGroup {
    date: string;
    tasks: DailyTask[];
    events: HistoryOperation[];
    earned: number;
  }

  function groupHistoryByDay(data: HistoryResponse): HistoryDayGroup[] {
    const groups = new Map<string, HistoryDayGroup>();
    const groupFor = (date: string): HistoryDayGroup => {
      let group = groups.get(date);
      if (!group) {
        group = { date, tasks: [], events: [], earned: 0 };
        groups.set(date, group);
      }
      return group;
    };
    for (const task of data.tasks) {
      const group = groupFor(task.date);
      group.tasks.push(task);
      if (task.status === "confirmed") {
        group.earned += task.reward;
        // Монетный бонус серии — тоже доход дня; бонусы уходят в журнал бонусов, не сюда.
        if (task.streak_currency === "coin") group.earned += task.streak_amount ?? 0;
      }
    }
    for (const operation of data.operations) {
      groupFor(operation.date).events.push(operation);
    }
    // Свежие дни сверху.
    return [...groups.values()].sort((first, second) => second.date.localeCompare(first.date));
  }

  function dayTitle(value: string): string {
    const parsed = new Date(`${value}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return formatDate(value);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((todayStart.getTime() - parsed.getTime()) / 86_400_000);
    if (diffDays === 0) return `Сегодня, ${formatDate(value)}`;
    if (diffDays === 1) return `Вчера, ${formatDate(value)}`;
    let title = `${DAY_NAMES[(parsed.getDay() + 6) % 7]}, ${formatDate(value)}`;
    if (parsed.getFullYear() !== now.getFullYear()) title += ` ${parsed.getFullYear()}`;
    return title;
  }

  // Строка задания: выполнено — сколько баллов принесло; серия — бейдж бонуса того же дня.
  function histTaskRow(task: DailyTask): string {
    const result = task.status === "confirmed" && task.reward > 0 ? `<span class="hist-points">+${task.reward}</span>` : "";
    const streak =
      task.streak_amount !== undefined && task.streak_amount > 0
        ? `<span class="hist-streak" title="Бонус за серию выполнения">
            <span class="${task.streak_currency === "coin" ? "coin" : "gem"}"></span>серия: +${task.streak_amount} ${
            task.streak_currency === "coin" ? coinsWord(task.streak_amount) : bonusesWord(task.streak_amount)
          }</span>`
        : "";
    return `
      <div class="hist-task">
        <span class="task-title">${escapeHtml(task.title)}</span>
        ${result}
        ${streak}
      </div>
      ${task.comment ? `<div class="task-comment">Родитель: ${escapeHtml(task.comment)}</div>` : ""}`;
  }

  // Прочие движения монет дня (покупки, награды за серии) — под строками заданий того же дня.
  function histEventRow(operation: HistoryOperation): string {
    return `
      <div class="hist-event">
        <span class="hist-amount ${operation.kind}">${operation.kind === "earn" ? "+" : "−"}${operation.amount}</span>
        <span class="hist-basis">${escapeHtml(operation.basis)}</span>
      </div>`;
  }

  function renderHistoryDays(data: HistoryResponse): string {
    const days = groupHistoryByDay(data);
    if (days.length === 0) {
      return `<p class="empty">За выбранный период заданий и движений монет не было.</p>`;
    }
    return days
      .map(
        (day) => `
          <section class="card hist-day">
            <header class="hist-day-head">
              <span class="hist-day-title">${dayTitle(day.date)}</span>
              ${day.earned > 0 ? `<span class="hist-day-sum">+${day.earned}</span>` : ""}
            </header>
            ${day.tasks.map(histTaskRow).join("")}
            ${day.events.map(histEventRow).join("")}
          </section>`,
      )
      .join("");
  }

  async function applyHistoryRange(from: string | null, to: string | null): Promise<void> {
    try {
      const data = await api.history(from ?? undefined, to ?? undefined);
      historyFrom = from;
      historyTo = to;
      historyData = data;
      periodPickerOpen = false;
      renderAll();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderHistory(content: HTMLElement): void {
    if (!historyData) {
      content.innerHTML = `<p class="empty">Загрузка…</p>`;
      return;
    }

    const coinStats = walletSummary
      ? `
      <h2 class="section-title">Монеты ребёнка</h2>
      <div class="bonus-stats coin-stats">
        <div class="bonus-stat"><span class="bonus-stat-label">Заработано всего</span><span class="bonus-stat-value">${walletSummary.coins_earned}</span></div>
        <div class="bonus-stat"><span class="bonus-stat-label">Потрачено всего</span><span class="bonus-stat-value">${walletSummary.coins_spent}</span></div>
        <div class="bonus-stat highlight"><span class="bonus-stat-label">Баланс</span><span class="bonus-stat-value">${walletSummary.balance}</span></div>
      </div>`
      : "";

    const customRange = historyFrom !== null && historyTo !== null;
    const rangeLabel = `${formatDate(historyData.from)} – ${formatDate(historyData.to)}`;
    const periodForm = periodPickerOpen
      ? `
      <div class="card hist-period-form">
        <div class="hist-period-fields">
          <label class="field">
            <span class="field-label">С даты</span>
            <input class="input" id="period-from" type="date" value="${escapeHtml(historyData.from)}" />
          </label>
          <label class="field">
            <span class="field-label">По дату</span>
            <input class="input" id="period-to" type="date" value="${escapeHtml(historyData.to)}" />
          </label>
        </div>
        <div class="row-buttons">
          <button class="btn btn-primary" id="period-apply" type="button">Показать</button>
          ${customRange ? `<button class="btn btn-ghost" id="period-week" type="button">Последняя неделя</button>` : ""}
          <button class="btn btn-ghost" id="period-cancel" type="button">Отмена</button>
        </div>
      </div>`
      : "";

    const bonusRows =
      bonuses.entries.length === 0
        ? `<p class="empty">Пока нет: бонусы начисляются за полностью заставленные острова.</p>`
        : bonuses.entries
            .map(
              (entry) => `
                <div class="card hist-item">
                  <div class="hist-row">
                    <span class="hist-amount ${entry.kind}">${entry.kind === "earn" ? "+" : "−"}${entry.amount}</span>
                    <span class="hist-basis">${escapeHtml(entry.basis)}</span>
                    <span class="hist-date">${formatDateTime(entry.created_at)}</span>
                  </div>
                </div>`,
            )
            .join("");

    content.innerHTML = `
      ${coinStats}
      <div class="hist-period">
        <span class="hist-period-label">Период: ${rangeLabel}</span>
        <button class="btn btn-ghost" id="period-toggle" type="button">${periodPickerOpen ? "Свернуть" : "Выбрать период"}</button>
      </div>
      ${periodForm}
      ${renderHistoryDays(historyData)}
      <h2 class="section-title">Бонусы за прохождение локаций и обмены</h2>
      <div class="bonus-stats">
        <div class="bonus-stat"><span class="bonus-stat-label">Заработано</span><span class="bonus-stat-value">${bonuses.earned}</span></div>
        <div class="bonus-stat"><span class="bonus-stat-label">Потрачено</span><span class="bonus-stat-value">${bonuses.spent}</span></div>
        <div class="bonus-stat"><span class="bonus-stat-label">В резерве</span><span class="bonus-stat-value">${bonuses.reserved}</span></div>
        <div class="bonus-stat highlight"><span class="bonus-stat-label">Доступно</span><span class="bonus-stat-value">${bonuses.bonus}</span></div>
      </div>
      ${bonusRows}`;

    content.querySelector("#period-toggle")!.addEventListener("click", () => {
      periodPickerOpen = !periodPickerOpen;
      renderAll();
    });
    content.querySelector("#period-cancel")?.addEventListener("click", () => {
      periodPickerOpen = false;
      renderAll();
    });
    content.querySelector("#period-apply")?.addEventListener("click", () => {
      const from = root.querySelector<HTMLInputElement>("#period-from")?.value ?? "";
      const to = root.querySelector<HTMLInputElement>("#period-to")?.value ?? "";
      if (!from || !to) {
        showToast("Укажите обе даты периода", true);
        return;
      }
      if (from > to) {
        showToast("Дата «с» позже даты «по»", true);
        return;
      }
      void applyHistoryRange(from, to);
    });
    content.querySelector("#period-week")?.addEventListener("click", () => void applyHistoryRange(null, null));
  }

  function renderTemplates(content: HTMLElement): void {
    if (editing !== null) {
      renderTemplateForm(content, editing);
      return;
    }

    // По умолчанию видны только включённые шаблоны; выключенные — за доп. галочкой.
    const visible = showDisabledTemplates ? templates : templates.filter((template) => template.enabled);

    let list: string;
    if (templates.length === 0) {
      list = `<p class="empty">Шаблонов пока нет.</p>`;
    } else if (visible.length === 0) {
      list = `<p class="empty">Все шаблоны выключены — отметьте галочку выше, чтобы увидеть их.</p>`;
    } else {
      list = visible
        .map(
          (template) => `
            <div class="card tpl-card ${template.enabled ? "" : "tpl-disabled"}">
              <div class="tpl-head">
                <span class="task-title">${escapeHtml(template.title)}</span>
                <span class="task-reward">+${template.reward}</span>
              </div>
              <div class="day-chips">${dayChips(template.days)}</div>
              ${
                template.streak_days > 0
                  ? `<div class="streak-chip">Серия: ${template.streak_days} дн. подряд → <span class="${
                      template.streak_currency === "coin" ? "coin" : "gem"
                    }"></span>${template.streak_amount}</div>`
                  : ""
              }
              <div class="tpl-foot">
                <label class="switch">
                  <input type="checkbox" data-toggle="${template.id}" ${template.enabled ? "checked" : ""} />
                  <span class="slider"></span>
                </label>
                <button class="btn btn-ghost" data-edit="${template.id}" type="button">Изменить</button>
              </div>
            </div>`,
        )
        .join("");
    }

    content.innerHTML = `
      <button class="btn btn-primary btn-wide" id="btn-new-template" type="button">Новое задание</button>
      <label class="tpl-filter">
        <span class="switch">
          <input type="checkbox" id="tpl-show-disabled" ${showDisabledTemplates ? "checked" : ""} />
          <span class="slider"></span>
        </span>
        Показывать выключенные
      </label>
      ${list}`;

    content.querySelector("#btn-new-template")!.addEventListener("click", () => {
      editing = {
        id: 0,
        title: "",
        reward: 10,
        days: [1, 2, 3, 4, 5],
        sort_order: templates.length + 1,
        enabled: true,
        task_group: "morning",
        streak_days: 0,
        streak_amount: 0,
        streak_currency: "bonus",
      };
      renderAll();
    });

    const showToggle = content.querySelector<HTMLInputElement>("#tpl-show-disabled");
    if (showToggle) {
      showToggle.addEventListener("change", () => {
        showDisabledTemplates = showToggle.checked;
        renderAll();
      });
    }

    content.querySelectorAll<HTMLInputElement>("[data-toggle]").forEach((input) => {
      input.addEventListener("change", () => void toggleTemplate(Number(input.dataset.toggle), input.checked));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const template = templates.find((candidate) => candidate.id === Number(btn.dataset.edit));
        if (template) {
          editing = { ...template, days: [...template.days] };
          renderAll();
        }
      });
    });
  }

  function dayChips(days: number[]): string {
    return DAY_NAMES.map(
      (name, index) => `<span class="day-chip ${days.includes(index + 1) ? "on" : ""}">${name}</span>`,
    ).join("");
  }

  function coinsWord(n: number): string {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return "монет";
    if (mod10 === 1) return "монету";
    if (mod10 >= 2 && mod10 <= 4) return "монеты";
    return "монет";
  }

  function bonusesWord(n: number): string {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return "бонусов";
    if (mod10 === 1) return "бонус";
    if (mod10 >= 2 && mod10 <= 4) return "бонуса";
    return "бонусов";
  }

  async function toggleTemplate(id: number, enabled: boolean): Promise<void> {
    const template = templates.find((candidate) => candidate.id === id);
    if (!template) return;
    try {
      await api.updateTemplate(id, { ...template, enabled });
      showToast(enabled ? "Задание включено" : "Задание выключено");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderTemplateForm(content: HTMLElement, template: TaskTemplate): void {
    content.innerHTML = `
      <div class="card tpl-form">
        <div class="field">
          <span class="field-label">Название</span>
          <input class="input" id="tpl-title" type="text" maxlength="100" value="${escapeHtml(template.title)}" />
        </div>
        <div class="field">
          <span class="field-label">Награда, монет</span>
          <input class="input" id="tpl-reward" type="number" min="0" step="1" value="${template.reward}" />
        </div>
        <div class="field">
          <span class="field-label">Дни недели</span>
          <div class="day-checks">
            ${DAY_NAMES.map(
              (name, index) => `
                <label class="day-check">
                  <input type="checkbox" data-day="${index + 1}" ${template.days.includes(index + 1) ? "checked" : ""} />
                  <span>${name}</span>
                </label>`,
            ).join("")}
          </div>
        </div>
        <div class="field">
          <span class="field-label">Награда за серию (необязательно)</span>
          <div class="streak-fields">
            <label class="streak-field">
              <span>Дней подряд (0–7)</span>
              <input class="input input-narrow" id="tpl-streak-days" type="number" min="0" max="7" step="1" value="${template.streak_days}" />
            </label>
            <div class="streak-field">
              <span>Чем платить</span>
              <div class="streak-currency">
                <label class="streak-currency-opt">
                  <input type="radio" name="tpl-streak-currency" value="bonus" ${template.streak_currency !== "coin" ? "checked" : ""} />
                  <span class="gem"></span> Бонусы
                </label>
                <label class="streak-currency-opt">
                  <input type="radio" name="tpl-streak-currency" value="coin" ${template.streak_currency === "coin" ? "checked" : ""} />
                  <span class="coin"></span> Монеты
                </label>
              </div>
            </div>
            <label class="streak-field">
              <span>Количество</span>
              <input class="input input-narrow" id="tpl-streak-amount" type="number" min="0" step="1" value="${template.streak_amount}" />
            </label>
          </div>
          <p class="settings-note">
            Ребёнок выполняет задание N дней подряд — получает выбранную награду (бонусы или монеты).
            После выдачи награды серия начинается заново. Дни, в которые задание не ставится
            (например, выходные у будних заданий), серию не рвут.
          </p>
        </div>
        <div class="field">
          <span class="field-label">Порядок отображения</span>
          <input class="input" id="tpl-sort" type="number" min="0" step="1" value="${template.sort_order}" />
        </div>
        <div class="field field-row">
          <span class="field-label">Включено</span>
          <label class="switch">
            <input type="checkbox" id="tpl-enabled" ${template.enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>
        <div class="row-buttons">
          <button class="btn btn-primary" id="tpl-save" type="button">Сохранить</button>
          <button class="btn btn-ghost" id="tpl-cancel" type="button">Отмена</button>
        </div>
      </div>`;

    content.querySelector("#tpl-save")!.addEventListener("click", () => void saveTemplate());
    content.querySelector("#tpl-cancel")!.addEventListener("click", () => {
      editing = null;
      renderAll();
    });

    // Ввод пользователя сразу пишется в editing: даже если форму перерисуют,
    // выбранные дни, название и остальные поля не потеряются.
    content.querySelectorAll<HTMLInputElement>("[data-day]").forEach((input) => {
      input.addEventListener("change", () => {
        if (editing === null) return;
        const day = Number(input.dataset.day);
        const rest = editing.days.filter((candidate) => candidate !== day);
        editing.days = input.checked ? [...rest, day].sort((a, b) => a - b) : rest;
      });
    });
    content.querySelector<HTMLInputElement>("#tpl-title")?.addEventListener("input", (event) => {
      if (editing) editing.title = (event.target as HTMLInputElement).value;
    });
    content.querySelector<HTMLInputElement>("#tpl-reward")?.addEventListener("input", (event) => {
      if (editing) editing.reward = Number((event.target as HTMLInputElement).value);
    });
    content.querySelector<HTMLInputElement>("#tpl-sort")?.addEventListener("input", (event) => {
      if (editing) editing.sort_order = Number((event.target as HTMLInputElement).value) || 0;
    });
    content.querySelector<HTMLInputElement>("#tpl-enabled")?.addEventListener("change", (event) => {
      if (editing) editing.enabled = (event.target as HTMLInputElement).checked;
    });
    content.querySelector<HTMLInputElement>("#tpl-streak-days")?.addEventListener("input", (event) => {
      if (editing) editing.streak_days = Number((event.target as HTMLInputElement).value) || 0;
    });
    content.querySelector<HTMLInputElement>("#tpl-streak-amount")?.addEventListener("input", (event) => {
      if (editing) editing.streak_amount = Number((event.target as HTMLInputElement).value) || 0;
    });
    content.querySelectorAll<HTMLInputElement>('input[name="tpl-streak-currency"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (editing && radio.checked) editing.streak_currency = radio.value;
      });
    });

    content.querySelector<HTMLInputElement>("#tpl-title")?.focus();
  }

  async function saveTemplate(): Promise<void> {
    const current = editing;
    if (current === null) return;

    const title = root.querySelector<HTMLInputElement>("#tpl-title")!.value.trim();
    const reward = Number(root.querySelector<HTMLInputElement>("#tpl-reward")!.value);
    const sortOrder = Number(root.querySelector<HTMLInputElement>("#tpl-sort")!.value) || 0;
    const enabled = root.querySelector<HTMLInputElement>("#tpl-enabled")!.checked;
    const days = Array.from(root.querySelectorAll<HTMLInputElement>("[data-day]:checked"))
      .map((input) => Number(input.dataset.day))
      .sort((a, b) => a - b);

    if (!title) {
      showToast("Введите название задания", true);
      return;
    }
    if (!Number.isInteger(reward) || reward < 0) {
      showToast("Награда — целое число не меньше нуля", true);
      return;
    }
    if (days.length === 0) {
      showToast("Выбери хотя бы один день недели", true);
      return;
    }
    const streakDays = Number(root.querySelector<HTMLInputElement>("#tpl-streak-days")!.value) || 0;
    const streakAmount = Number(root.querySelector<HTMLInputElement>("#tpl-streak-amount")!.value) || 0;
    const streakCurrency =
      root.querySelector<HTMLInputElement>('input[name="tpl-streak-currency"]:checked')?.value ?? "bonus";
    if (!Number.isInteger(streakDays) || streakDays < 0 || streakDays > 7) {
      showToast("Дней подряд для серии — целое число от 0 до 7", true);
      return;
    }
    if (streakDays > 0 && (!Number.isInteger(streakAmount) || streakAmount < 1)) {
      showToast("Награда за серию — целое число больше нуля", true);
      return;
    }

    const template: TaskTemplate = {
      id: current.id,
      title,
      reward,
      days,
      sort_order: sortOrder,
      enabled,
      task_group: current.task_group || "morning",
      streak_days: streakDays,
      streak_amount: streakDays > 0 ? streakAmount : 0,
      streak_currency: streakCurrency,
    };

    try {
      if (template.id === 0) {
        await api.createTemplate(template);
      } else {
        await api.updateTemplate(template.id, template);
      }
      editing = null;
      showToast("Шаблон сохранён");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderRewards(content: HTMLElement): void {
    if (editingReward !== null) {
      renderRewardForm(content, editingReward);
      return;
    }

    const active = rewardRequests.filter(
      (request) => request.status === "requested" || request.status === "scheduled",
    );
    const finished = rewardRequests.filter(
      (request) => request.status === "fulfilled" || request.status === "cancelled",
    );

    const activeSection =
      active.length === 0
        ? `<p class="empty">Активных заявок нет.</p>`
        : active.map(rewardRequestCard).join("");
    const finishedSection =
      finished.length === 0
        ? ""
        : `<h2 class="section-title">История обменов</h2>${finished.map(rewardRequestCard).join("")}`;

    const catalog =
      rewards.length === 0
        ? `<p class="empty">Наград пока нет. Создайте первую — например, мороженое или поход в кино.</p>`
        : rewards.map(rewardCard).join("");

    content.innerHTML = `
      <button class="btn btn-primary btn-wide" id="btn-new-reward" type="button">Новая награда</button>
      <h2 class="section-title">Заявки ребёнка</h2>
      <div class="my-requests">${activeSection}</div>
      ${finishedSection}
      <h2 class="section-title">Каталог наград</h2>
      <div class="reward-grid">${catalog}</div>`;

    content.querySelector("#btn-new-reward")!.addEventListener("click", () => {
      editingReward = {
        id: 0,
        title: "",
        description: "",
        type: "experience",
        price_bonus: 100,
        conditions: "",
        icon: "✨",
        sort_order: rewards.length + 1,
        enabled: true,
      };
      renderAll();
    });

    bindRewardRequestActions(content);
    bindRewardCatalogActions(content);
  }

  function bindRewardRequestActions(content: HTMLElement): void {
    content.querySelectorAll<HTMLButtonElement>("[data-schedule-request]").forEach((btn) => {
      btn.addEventListener("click", () => {
        schedulingRequestId = Number(btn.dataset.scheduleRequest);
        renderAll();
        root.querySelector<HTMLInputElement>("#schedule-date")?.focus();
      });
    });
    content.querySelector("[data-schedule-cancel]")?.addEventListener("click", () => {
      schedulingRequestId = null;
      renderAll();
    });
    content.querySelectorAll<HTMLButtonElement>("[data-schedule-send]").forEach((btn) => {
      btn.addEventListener("click", () => void sendSchedule(Number(btn.dataset.scheduleSend)));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-fulfill-request]").forEach((btn) => {
      btn.addEventListener("click", () => void fulfillRequest(Number(btn.dataset.fulfillRequest)));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-cancel-parent-request]").forEach((btn) => {
      btn.addEventListener("click", () => void cancelParentRequest(Number(btn.dataset.cancelParentRequest)));
    });
  }

  function rewardRequestCard(request: RewardRequest): string {
    const scheduleForm =
      schedulingRequestId === request.id
        ? `<div class="reject-form">
            <label class="field">
              <span class="field-label">Предполагаемая дата</span>
              <input class="input" id="schedule-date" type="date" />
            </label>
            <label class="field">
              <span class="field-label">Комментарий ребёнку</span>
              <textarea class="input" id="schedule-comment" rows="2" maxlength="200" placeholder="Например: в субботу пойдём вместе"></textarea>
            </label>
            <div class="row-buttons">
              <button class="btn btn-primary" data-schedule-send="${request.id}" type="button">Согласовать</button>
              <button class="btn btn-ghost" data-schedule-cancel type="button">Отмена</button>
            </div>
          </div>`
        : "";
    const planNote =
      request.status === "scheduled" && (request.planned_date || request.comment)
        ? `<div class="task-comment">Согласовано${request.planned_date ? ` примерно на ${formatDate(request.planned_date)}` : ""}${request.comment ? ` · ${escapeHtml(request.comment)}` : ""}</div>`
        : "";
    const conditions = request.conditions
      ? `<div class="reward-conditions">Условия: ${escapeHtml(request.conditions)}</div>`
      : "";

    let actions = "";
    if (request.status === "requested") {
      actions = `
        <div class="row-buttons">
          <button class="btn btn-primary" data-schedule-request="${request.id}" type="button">Согласовать</button>
          <button class="btn btn-ghost" data-fulfill-request="${request.id}" type="button">Выдано</button>
          <button class="btn btn-ghost" data-cancel-parent-request="${request.id}" type="button">Отменить</button>
        </div>`;
    } else if (request.status === "scheduled") {
      actions = `
        <div class="row-buttons">
          <button class="btn btn-primary" data-fulfill-request="${request.id}" type="button">Выдано</button>
          <button class="btn btn-ghost" data-cancel-parent-request="${request.id}" type="button">Отменить</button>
        </div>`;
    }

    return `
      <div class="card request-card">
        <div class="request-head">
          <span class="request-title">${escapeHtml(request.title)}</span>
          <span class="request-price"><span class="gem"></span>${request.price_bonus}</span>
          <span class="task-status ${request.status}">${escapeHtml(REWARD_REQUEST_STATUS_LABELS[request.status] ?? request.status)}</span>
        </div>
        ${conditions}${planNote}${scheduleForm}${actions}
      </div>`;
  }

  async function sendSchedule(id: number): Promise<void> {
    const dateEl = root.querySelector<HTMLInputElement>("#schedule-date");
    const commentEl = root.querySelector<HTMLTextAreaElement>("#schedule-comment");
    const date = dateEl ? dateEl.value : "";
    const comment = commentEl ? commentEl.value.trim() : "";
    try {
      await api.scheduleRewardRequest(id, date, comment);
      schedulingRequestId = null;
      showToast("Заявка согласована");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function fulfillRequest(id: number): Promise<void> {
    const request = rewardRequests.find((candidate) => candidate.id === id);
    if (!request) return;
    const confirmed = await confirmDialog(
      `Выдать «${request.title}» и списать ${request.price_bonus} бонусов? После выдачи заявку нельзя изменить.`,
      "Подтвердить выдачу",
    );
    if (!confirmed) return;
    try {
      await api.fulfillRewardRequest(id);
      showToast(`Награда выдана: «${request.title}»`);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function cancelParentRequest(id: number): Promise<void> {
    const confirmed = await confirmDialog("Отменить заявку? Зарезервированные бонусы вернутся ребёнку.", "Отменить заявку");
    if (!confirmed) return;
    try {
      await api.cancelRewardRequest(id);
      showToast("Заявка отменена");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function rewardCard(reward: Reward): string {
    const dreamMark = reward.is_dream ? `<span class="dream-badge">⭐ Мечта ребёнка</span>` : "";
    const activeNote = reward.has_active_request
      ? `<div class="task-comment">Есть активная заявка ребёнка</div>`
      : "";
    return `
      <div class="card reward-card${reward.enabled ? "" : " tpl-disabled"}">
        <div class="reward-head">
          <span class="reward-icon">${escapeHtml(reward.icon || "✨")}</span>
          <div class="reward-titles">
            <span class="reward-name">${escapeHtml(reward.title)}</span>
            <span class="reward-type">${escapeHtml(REWARD_TYPE_LABELS[reward.type] ?? reward.type)}</span>
          </div>
          <span class="reward-price"><span class="gem"></span>${reward.price_bonus}</span>
        </div>
        ${dreamMark}${activeNote}
        <div class="reward-foot">
          <label class="switch">
            <input type="checkbox" data-toggle-reward="${reward.id}" ${reward.enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
          <button class="btn btn-ghost" data-edit-reward="${reward.id}" type="button">Изменить</button>
        </div>
      </div>`;
  }

  function bindRewardCatalogActions(content: HTMLElement): void {
    content.querySelectorAll<HTMLInputElement>("[data-toggle-reward]").forEach((input) => {
      input.addEventListener("change", () => void toggleReward(Number(input.dataset.toggleReward), input.checked));
    });
    content.querySelectorAll<HTMLButtonElement>("[data-edit-reward]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const reward = rewards.find((candidate) => candidate.id === Number(btn.dataset.editReward));
        if (reward) {
          editingReward = {
            id: reward.id,
            title: reward.title,
            description: reward.description,
            type: reward.type,
            price_bonus: reward.price_bonus,
            conditions: reward.conditions,
            icon: reward.icon,
            sort_order: reward.sort_order,
            enabled: reward.enabled,
          };
          renderAll();
        }
      });
    });
  }

  async function toggleReward(id: number, enabled: boolean): Promise<void> {
    const reward = rewards.find((candidate) => candidate.id === id);
    if (!reward) return;
    try {
      await api.updateReward(id, {
        title: reward.title,
        description: reward.description,
        type: reward.type,
        price_bonus: reward.price_bonus,
        conditions: reward.conditions,
        icon: reward.icon,
        sort_order: reward.sort_order,
        enabled,
      });
      showToast(enabled ? "Награда включена" : "Награда отключена — новые заявки по ней закрыты");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderRewardForm(content: HTMLElement, reward: RewardInput & { id: number }): void {
    const typeOptions = (Object.keys(REWARD_TYPE_LABELS) as Array<keyof typeof REWARD_TYPE_LABELS>)
      .map(
        (value) =>
          `<option value="${value}" ${reward.type === value ? "selected" : ""}>${escapeHtml(REWARD_TYPE_LABELS[value])}</option>`,
      )
      .join("");
    const iconChips = ICON_PRESETS.map(
      (icon) =>
        `<button class="icon-chip${reward.icon === icon ? " selected" : ""}" data-icon-preset="${icon}" type="button">${icon}</button>`,
    ).join("");

    content.innerHTML = `
      <div class="card tpl-form">
        <div class="field">
          <span class="field-label">Название</span>
          <input class="input" id="rw-title" type="text" maxlength="100" value="${escapeHtml(reward.title)}" />
        </div>
        <div class="field">
          <span class="field-label">Описание (необязательно)</span>
          <textarea class="input" id="rw-description" rows="2" maxlength="300">${escapeHtml(reward.description)}</textarea>
        </div>
        <div class="field">
          <span class="field-label">Тип</span>
          <select class="input" id="rw-type">${typeOptions}</select>
        </div>
        <div class="field">
          <span class="field-label">Стоимость в бонусах</span>
          <input class="input" id="rw-price" type="number" min="1" step="1" value="${reward.price_bonus}" />
        </div>
        <div class="field">
          <span class="field-label">Условия (например, «в выходной по договорённости»)</span>
          <textarea class="input" id="rw-conditions" rows="2" maxlength="300">${escapeHtml(reward.conditions)}</textarea>
        </div>
        <div class="field">
          <span class="field-label">Иконка</span>
          <input class="input" id="rw-icon" type="text" maxlength="12" value="${escapeHtml(reward.icon)}" />
          <div class="icon-presets">${iconChips}</div>
        </div>
        <div class="field">
          <span class="field-label">Порядок отображения</span>
          <input class="input" id="rw-sort" type="number" min="0" step="1" value="${reward.sort_order}" />
        </div>
        <div class="field field-row">
          <span class="field-label">Доступна ребёнку</span>
          <label class="switch">
            <input type="checkbox" id="rw-enabled" ${reward.enabled ? "checked" : ""} />
            <span class="slider"></span>
          </label>
        </div>
        <div class="row-buttons">
          <button class="btn btn-primary" id="rw-save" type="button">Сохранить</button>
          <button class="btn btn-ghost" id="rw-cancel" type="button">Отмена</button>
        </div>
      </div>`;

    content.querySelectorAll<HTMLButtonElement>("[data-icon-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = root.querySelector<HTMLInputElement>("#rw-icon")!;
        input.value = btn.dataset.iconPreset ?? "";
        content.querySelectorAll<HTMLButtonElement>("[data-icon-preset]").forEach((chip) => {
          chip.classList.toggle("selected", chip === btn);
        });
      });
    });
    content.querySelector("#rw-save")!.addEventListener("click", () => void saveReward());
    content.querySelector("#rw-cancel")!.addEventListener("click", () => {
      editingReward = null;
      renderAll();
    });
    content.querySelector<HTMLInputElement>("#rw-title")?.focus();
  }

  async function saveReward(): Promise<void> {
    const current = editingReward;
    if (current === null) return;

    const title = root.querySelector<HTMLInputElement>("#rw-title")!.value.trim();
    const description = root.querySelector<HTMLTextAreaElement>("#rw-description")!.value.trim();
    const type = root.querySelector<HTMLSelectElement>("#rw-type")!.value as RewardInput["type"];
    const price = Number(root.querySelector<HTMLInputElement>("#rw-price")!.value);
    const conditions = root.querySelector<HTMLTextAreaElement>("#rw-conditions")!.value.trim();
    const icon = root.querySelector<HTMLInputElement>("#rw-icon")!.value.trim();
    const sortOrder = Number(root.querySelector<HTMLInputElement>("#rw-sort")!.value) || 0;
    const enabled = root.querySelector<HTMLInputElement>("#rw-enabled")!.checked;

    if (!title) {
      showToast("Введите название награды", true);
      return;
    }
    if (!Number.isInteger(price) || price <= 0) {
      showToast("Стоимость — целое число больше нуля", true);
      return;
    }

    const input: RewardInput = { title, description, type, price_bonus: price, conditions, icon, sort_order: sortOrder, enabled };
    try {
      if (current.id === 0) {
        await api.createReward(input);
      } else {
        await api.updateReward(current.id, input);
      }
      editingReward = null;
      showToast("Награда сохранена");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderSettings(content: HTMLElement): void {
    const currentBonus = settings?.island_bonus_amount ?? 500;
    const currentSkin: SkinId = settings?.skin ?? "classic";
    content.innerHTML = `
      <div class="card settings-card">
        <h2 class="section-title">Оформление приложения</h2>
        <p class="settings-note">
          Тема всего приложения: экран входа, фон и снегопад. Применяется сразу на этом устройстве;
          на других устройствах семьи появится после перезагрузки страницы.
        </p>
        <div class="skin-options">
          <button class="skin-option${currentSkin === "classic" ? " selected" : ""}" data-skin="classic" type="button">
            <span class="skin-emoji" aria-hidden="true">🏝️</span>
            Классическое
          </button>
          <button class="skin-option${currentSkin === "newyear" ? " selected" : ""}" data-skin="newyear" type="button">
            <span class="skin-emoji" aria-hidden="true">🎄</span>
            Новогоднее
          </button>
        </div>
      </div>
      <div class="card settings-card">
        <h2 class="section-title">Бонус за прохождение острова</h2>
        <p class="settings-note">
          Сколько мотивационных бонусов начисляется ребёнку за полностью заставленный остров.
          Применяется к новым прохождениям; уже начисленные бонусы не меняются.
        </p>
        <div class="field field-row">
          <span class="field-label">Бонусов за остров</span>
          <input class="input input-narrow" id="set-island-bonus" type="number" min="1" step="1" value="${currentBonus}" />
        </div>
        <div class="row-buttons">
          <button class="btn btn-primary" id="set-save" type="button">Сохранить</button>
        </div>
      </div>
      <div class="card settings-card">
        <h2 class="section-title">Резервная копия данных</h2>
        <p class="settings-note">
          Экспорт скачивает файл с данными игры: задания, монеты, бонусы, награды, заявки, острова и предметы.
          Импорт заменяет все текущие данные выбранной копией — после этого нужно войти заново.
          Файлы хранятся на устройстве родителя; рекомендуйте хранить их вне устройства game-сервера.
        </p>
        <div class="row-buttons">
          <button class="btn btn-primary" id="backup-export" type="button">Скачать копию</button>
          <button class="btn btn-danger" id="backup-import-btn" type="button">Восстановить из копии…</button>
        </div>
        <input class="hidden" id="backup-import-file" type="file" accept=".db,application/octet-stream,application/x-sqlite3" />
        <p class="hist-note hidden" id="backup-status"></p>
      </div>`;

    content.querySelector("#set-save")!.addEventListener("click", () => void saveSettings());
    content.querySelectorAll<HTMLButtonElement>(".skin-option").forEach((btn) => {
      btn.addEventListener("click", () => void saveSkin(btn.dataset.skin as SkinId));
    });
    content.querySelector("#backup-export")!.addEventListener("click", () => {
      window.location.href = backupExportUrl;
      showToast("Копия данных скачивается…");
    });
    const fileInput = content.querySelector<HTMLInputElement>("#backup-import-file")!;
    content.querySelector("#backup-import-btn")!.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file) void importBackupFile(file);
      fileInput.value = "";
    });
  }

  // Выбор оформления сохраняется сразу и применяется без перезагрузки страницы.
  async function saveSkin(skin: SkinId): Promise<void> {
    if (!skin || skin === (settings?.skin ?? "classic")) return;
    try {
      await api.updateSettings({ skin });
      if (settings) {
        settings = { ...settings, skin };
      }
      applySkin(skin);
      showToast(skin === "newyear" ? "Новогоднее оформление включено 🎄" : "Классическое оформление включено");
      renderAll();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function saveSettings(): Promise<void> {
    const input = root.querySelector<HTMLInputElement>("#set-island-bonus");
    if (!input) return;
    const amount = Number(input.value);
    if (!Number.isInteger(amount) || amount <= 0) {
      showToast("Бонус за остров — целое число больше нуля", true);
      return;
    }
    try {
      await api.updateSettings({ island_bonus_amount: amount });
      settings = { ...(settings ?? { island_bonus_amount: 500, skin: "classic" as SkinId }), island_bonus_amount: amount };
      showToast(`Теперь за полностью заставленный остров начисляется +${amount} бонусов`);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function importBackupFile(file: File): Promise<void> {
    const confirmed = await confirmDialog(
      `Восстановить данные из файла «${file.name}»? Все текущие данные будут заменены, потребуется вход заново.`,
      "Заменить данные",
    );
    if (!confirmed) return;
    importingBackup = true;
    const status = root.querySelector<HTMLElement>("#backup-status");
    if (status) {
      status.classList.remove("hidden");
      status.textContent = "Импорт… не закрывайте страницу.";
    }
    try {
      await api.importBackup(file);
      showToast("Данные восстановлены. Войдите заново.");
      onLogout();
    } catch (err) {
      importingBackup = false;
      if (status) status.textContent = "";
      showToast(errorMessage(err), true);
    }
  }

  // ===== Режим разработчика (виден только при включённом DEV_MODE) =====

  function renderDev(content: HTMLElement): void {
    const islands = islandView?.islands ?? [];
    const currentIsland = islands.find((island) => island.id === parentIslandId) ?? islands[0];
    const grantCard = (id: string, title: string, note: string): string => `
      <div class="card dev-card">
        <h2 class="section-title">${title}</h2>
        <p class="settings-note">${note}</p>
        <div class="field field-row">
          <input class="input input-narrow" id="${id}-amount" type="number" min="1" step="1" value="100" />
          <button class="btn btn-primary" id="${id}-go" type="button">Выдать</button>
        </div>
        <div class="row-buttons">
          <button class="btn btn-ghost btn-small" data-grant-preset="${id}" data-grant-value="100" type="button">100</button>
          <button class="btn btn-ghost btn-small" data-grant-preset="${id}" data-grant-value="500" type="button">500</button>
          <button class="btn btn-ghost btn-small" data-grant-preset="${id}" data-grant-value="1000" type="button">1000</button>
        </div>
      </div>`;

    const islandRows =
      islands.length === 0
        ? `<p class="empty">Островов нет.</p>`
        : islands
            .map(
              (island) => `
                <div class="dev-island-row">
                  <span class="task-title">${escapeHtml(island.name)}</span>
                  <span class="task-status ${island.unlocked ? "confirmed" : "pending"}">${island.unlocked ? "открыт" : "закрыт"}</span>
                  <button class="btn btn-ghost btn-small" data-dev-island="${island.id}" data-dev-island-unlocked="${island.unlocked ? "1" : "0"}" type="button">
                    ${island.unlocked ? "Закрыть" : "Открыть"}
                  </button>
                </div>`,
            )
            .join("");

    const dayChips = DAY_NAMES.map(
      (name, index) =>
        `<button class="day-chip${previewDay === index + 1 ? " on" : ""}" data-dev-day="${index + 1}" type="button">${name}</button>`,
    ).join("");

    content.innerHTML = `
      ${grantCard("dev-coins", "Выдача монет", "Начисляет монеты ребёнку с записью в журнале кошелька; сумма — без лимита (до 1 000 000 за выдачу).")}
      ${grantCard("dev-bonuses", "Выдача бонусов", "Начисляет мотивационные бонусы с записью в журнале бонусов — для проверки обмена на мечты.")}
      <div class="card dev-card">
        <h2 class="section-title">Острова</h2>
        <p class="settings-note">Открытие и закрытие островов вручную. Бонус за прохождение при этом не начисляется — он выдаётся только реальным заполнением острова.</p>
        <div class="dev-island-list">${islandRows}</div>
      </div>
      <div class="card dev-card">
        <h2 class="section-title">Задания по дням недели</h2>
        <p class="settings-note">Предпросмотр: какие включённые шаблоны попадут на выбранный день. Задания не создаются.</p>
        <div class="day-checks">${dayChips}</div>
        <div class="dev-preview-list" id="dev-preview-list">${previewListHtml()}</div>
      </div>
      <div class="card dev-card">
        <h2 class="section-title">Герой</h2>
        <p class="settings-note">Открывает героя в обход порога подтверждённых заданий (для теста настроек и сцены).</p>
        <div class="row-buttons">
          <button class="btn btn-primary" id="dev-hero-open" type="button">Открыть героя</button>
          <button class="btn btn-ghost" id="dev-hero-close" type="button">Закрыть героя</button>
        </div>
      </div>
      <div class="card dev-card">
        <h2 class="section-title">Демо-заполнение острова</h2>
        <p class="settings-note">
          Бесплатно ставит на свободные места острова предметы каталога.
          Когда все места заняты, начисляется бонус за прохождение и открывается следующий остров.
        </p>
        <div class="row-buttons">
          <button class="btn btn-primary" id="dev-fill" type="button" ${currentIsland ? "" : "disabled"}>
            ${currentIsland ? `Заполнить «${escapeHtml(currentIsland.name)}»` : "Заполнить остров"}
          </button>
        </div>
      </div>`;

    bindDevGrant("dev-coins", async (amount) => {
      const result = await api.devGrantCoins(amount, newOpId());
      showToast(`Начислено ${amount} монет · баланс ${result.balance}`);
    });
    bindDevGrant("dev-bonuses", async (amount) => {
      const result = await api.devGrantBonuses(amount, newOpId());
      showToast(`Начислено ${amount} бонусов · доступно ${result.bonus}`);
    });

    content.querySelectorAll<HTMLButtonElement>("[data-grant-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = root.querySelector<HTMLInputElement>(`#${btn.dataset.grantPreset}-amount`);
        if (input) input.value = btn.dataset.grantValue ?? "100";
      });
    });

    content.querySelectorAll<HTMLButtonElement>("[data-dev-island]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const islandId = Number(btn.dataset.devIsland);
        const wasUnlocked = btn.dataset.devIslandUnlocked === "1";
        void devSetIsland(islandId, !wasUnlocked);
      });
    });

    content.querySelectorAll<HTMLButtonElement>("[data-dev-day]").forEach((btn) => {
      btn.addEventListener("click", () => void showDayPreview(Number(btn.dataset.devDay)));
    });

    content.querySelector("#dev-hero-open")!.addEventListener("click", () => void devSetHero(true));
    content.querySelector("#dev-hero-close")!.addEventListener("click", () => void devSetHero(false));
    content.querySelector("#dev-fill")?.addEventListener("click", () => void devFillIsland());
  }

  function bindDevGrant(id: string, grant: (amount: number) => Promise<void>): void {
    root.querySelector(`#${id}-go`)!.addEventListener("click", async () => {
      const input = root.querySelector<HTMLInputElement>(`#${id}-amount`);
      const amount = Number(input?.value);
      if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) {
        showToast("Сумма — целое число от 1 до 1 000 000", true);
        return;
      }
      try {
        await grant(amount);
        await refresh();
      } catch (err) {
        showToast(errorMessage(err), true);
      }
    });
  }

  function previewListHtml(): string {
    if (previewDay === null) {
      return `<p class="empty">Выбери день недели — покажем, какие задания будут включены.</p>`;
    }
    if (previewTasks.length === 0) {
      return `<p class="empty">В этот день заданий нет.</p>`;
    }
    return previewTasks
      .map(
        (task) => `
          <div class="card hist-item">
            <div class="hist-row">
              <span class="task-title">${escapeHtml(task.title)}</span>
              <span class="task-reward">+${task.reward}</span>
            </div>
          </div>`,
      )
      .join("");
  }

  async function showDayPreview(weekday: number): Promise<void> {
    previewDay = weekday;
    try {
      const result = await api.devPreviewDay(weekday);
      previewTasks = result.tasks;
    } catch (err) {
      showToast(errorMessage(err), true);
      return;
    }
    renderAll();
  }

  async function devSetIsland(islandId: number, unlocked: boolean): Promise<void> {
    try {
      await api.devSetIsland(islandId, unlocked);
      showToast(unlocked ? "Остров открыт" : "Остров закрыт");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function devSetHero(unlocked: boolean): Promise<void> {
    try {
      await api.devSetHero(unlocked);
      showToast(unlocked ? "Герой открыт (в обход порога заданий)" : "Герой снова закрыт");
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  async function devFillIsland(): Promise<void> {
    if (parentIslandId === null) return;
    try {
      const result: FillIslandResult = await api.devFillIsland(parentIslandId);
      let message = `Добавлено предметов: ${result.added}`;
      if (result.bonus_awarded) {
        message += ` · начислено +${result.bonus_amount ?? 0} бонусов`;
        if (result.unlocked_island) {
          message += ` · открыт остров «${result.unlocked_island}»`;
        }
      }
      showToast(message);
      await refresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  }

  function renderIslandView(content: HTMLElement): void {
    if (islandView === null) {
      content.innerHTML = `<p class="empty">Загрузка…</p>`;
      return;
    }
    const island =
      islandView.islands.find((candidate) => candidate.id === parentIslandId) ?? islandView.islands[0];
    if (!island) {
      content.innerHTML = `<p class="empty">Островов пока нет.</p>`;
      return;
    }
    parentIslandId = island.id;

    const items = islandView.items.filter((item) => item.island_id === island.id);
    const placedCount = items.filter((item) => item.slot !== null).length;
    const placedKinds = new Set(
      items.filter((item) => item.slot !== null).map((item) => item.kind),
    ).size;
    // Порог зеркалит серверное правило islandRequiredDifferentKinds (min(5, размер каталога острова)).
    const islandCatalogCount = (islandView.catalog ?? []).filter((item) => item.island_id === island.id).length;
    const requiredKinds = Math.min(5, islandCatalogCount);
    const locked = !island.unlocked;
    const stateKey = `${island.id}:${island.unlocked}:${island.theme}`;
    const diversityText =
      placedKinds >= requiredKinds ? `${placedKinds}` : `${placedKinds} из ${requiredKinds}`;
    const captionText = locked
      ? `Предпросмотр — ${island.slot_count} мест`
      : `Занято ${placedCount} из ${island.slot_count} мест · разных предметов ${diversityText}`;

    const mount = content.querySelector("#phaser-mount");
    if (mount && islandHandle && renderedIslandKey === stateKey) {
      renderIslandInventory(content, items);
      const captionEl = content.querySelector(".island-caption");
      if (captionEl) captionEl.textContent = captionText;
      islandHandle.sync(items, null);
      return;
    }

    if (islandHandle) {
      destroyIsland();
    }

    const overlay = locked
      ? `<div class="island-preview-overlay">
           <div class="island-preview-card">
             <span class="island-preview-title">Остров закрыт</span>
             <p>Предпросмотр: он откроется, когда все места предыдущего острова будут заняты.</p>
           </div>
         </div>`
      : "";
    const islandCatalog = (islandView.catalog ?? []).filter((item) => item.island_id === island.id);
    const catalogSection =
      islandCatalog.length === 0
        ? ""
        : `<h2 class="section-title">Предметы острова</h2>
           <div class="purchased-chips">${islandCatalog
             .map(
               (item) => `
                 <span class="purchased-chip">
                   ${itemIcon(item.kind, 22)}
                   <span class="purchased-chip-name">${escapeHtml(item.name)}</span>
                   <span class="purchased-chip-note">${item.price} монет</span>
                 </span>`,
             )
             .join("")}</div>`;
    const inventorySection = locked
      ? ""
      : `<h2 class="section-title">В инвентаре</h2>
         <div class="inventory-list" id="inventory-list"></div>`;
    const inventoryPanel = `<aside class="inventory-panel">
         <div id="purchased-summary"></div>
         ${catalogSection}
         ${inventorySection}
       </aside>`;

    content.innerHTML = `
      ${parentIslandSwitcherHtml()}
      <div class="items-layout">
        <section class="island-column">
          <div class="island-stage">
            <div class="island-mount" id="phaser-mount"></div>
            ${overlay}
          </div>
          <div class="island-caption">${escapeHtml(captionText)}</div>
        </section>
        ${inventoryPanel}
      </div>`;

    bindParentIslandSwitcher(content);
    renderIslandInventory(content, items);

    try {
      islandHandle = createIsland(
        content.querySelector("#phaser-mount")!,
        () => {},
        island.theme,
        true,
      );
    } catch {
      content.querySelector("#phaser-mount")!.innerHTML = `<p class="empty">Не удалось запустить сцену острова. Перезагрузите страницу.</p>`;
      showToast("Не удалось запустить графическую сцену острова", true);
      return;
    }

    renderedIslandKey = stateKey;
    islandHandle?.sync(items, null);
  }

  function renderIslandInventory(content: HTMLElement, items: ChildItem[]): void {
    const summary = content.querySelector("#purchased-summary");
    if (summary) summary.innerHTML = purchasedSummaryHtml(items);

    const list = content.querySelector("#inventory-list");
    if (!list) return;
    const inventory = items.filter((item) => item.slot === null);
    if (inventory.length === 0) {
      list.innerHTML = `<p class="empty">В инвентаре пусто.</p>`;
      return;
    }
    list.innerHTML = inventory
      .map(
        (item) => `
          <div class="inv-card static">
            <span class="inv-icon">${itemIcon(item.kind, 34)}<span class="inv-count">×${item.purchased_count}</span></span>
            <span class="inv-name">${escapeHtml(item.name)}</span>
          </div>`,
      )
      .join("");
  }

  /** Сводка покупок ребёнка по острову: сколько всего предметов и каких именно. */
  function purchasedSummaryHtml(items: ChildItem[]): string {
    if (items.length === 0) return "";
    const byCatalog = new Map<number, { name: string; kind: string; total: number; placed: number }>();
    for (const item of items) {
      const entry = byCatalog.get(item.catalog_id) ?? { name: item.name, kind: item.kind, total: 0, placed: 0 };
      entry.total += 1;
      if (item.slot !== null) entry.placed += 1;
      byCatalog.set(item.catalog_id, entry);
    }
    const chips = [...byCatalog.values()]
      .map(
        (entry) => `
          <span class="purchased-chip" title="${escapeHtml(entry.name)}: всего ${entry.total}, на острове ${entry.placed}">
            ${itemIcon(entry.kind, 22)}
            <span class="purchased-chip-name">${escapeHtml(entry.name)}</span>
            <span class="inv-count inline">×${entry.total}</span>
            ${entry.placed > 0 ? `<span class="purchased-chip-note">на острове ${entry.placed}</span>` : ""}
          </span>`,
      )
      .join("");
    return `
      <div class="purchased-summary">
        <div class="purchased-summary-title">Куплено ребёнком: ${items.length}</div>
        <div class="purchased-chips">${chips}</div>
      </div>`;
  }

  function parentIslandSwitcherHtml(): string {
    if (!islandView || islandView.islands.length < 2) return "";
    return `<div class="island-switcher">${islandView.islands
      .map((island) => {
        const active = island.id === parentIslandId ? " active" : "";
        const lockedClass = island.unlocked ? "" : " locked";
        const lockedMark = island.unlocked ? "" : `<span class="chip-locked">закрыт</span>`;
        return `<button class="island-chip${active}${lockedClass}" data-island="${island.id}" type="button">${escapeHtml(island.name)}${lockedMark}</button>`;
      })
      .join("")}</div>`;
  }

  function bindParentIslandSwitcher(content: HTMLElement): void {
    content.querySelectorAll<HTMLButtonElement>("[data-island]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.island);
        if (id === parentIslandId) return;
        parentIslandId = id;
        destroyIsland();
        renderAll();
      });
    });
  }

  function destroyIsland(): void {
    if (islandHandle) {
      islandHandle.destroy();
      islandHandle = null;
    }
    renderedIslandKey = null;
  }

  return { refresh, destroy: destroyIsland };
}