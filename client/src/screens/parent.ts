import {
  api,
  errorMessage,
  type DailyTask,
  type TaskTemplate,
  type WalletOp,
} from "../api";
import { escapeHtml, formatDate, formatDateTime, showToast } from "../ui";

type ParentTab = "queue" | "history" | "templates";

const DAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function mountParent(root: HTMLElement, onLogout: () => void) {
  let tab: ParentTab = "queue";
  let pending: DailyTask[] = [];
  let history: DailyTask[] = [];
  let operations: WalletOp[] = [];
  let templates: TaskTemplate[] = [];
  let editing: TaskTemplate | null = null;
  let rejectingId: number | null = null;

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
      </nav>
      <main class="content" id="tab-content"><p class="empty">Загрузка…</p></main>
    </div>`;

  root.querySelector("#logout")!.addEventListener("click", onLogout);
  root.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      tab = btn.dataset.tab as ParentTab;
      renderAll();
    });
  });

  function uiBusy(): boolean {
    return editing !== null || rejectingId !== null;
  }

  async function refresh(): Promise<void> {
    if (uiBusy()) return;
    const [nextPending, nextHistory, nextWallet, nextTemplates] = await Promise.all([
      api.pendingTasks(),
      api.history(),
      api.wallet(),
      api.templates(),
    ]);
    pending = nextPending;
    history = nextHistory;
    operations = nextWallet.operations;
    templates = nextTemplates;
    renderAll();
  }

  function renderAll(): void {
    root.querySelectorAll<HTMLButtonElement>(".tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    const badge = root.querySelector("#queue-badge")!;
    badge.textContent = String(pending.length);
    badge.classList.toggle("hidden", pending.length === 0);

    const content = root.querySelector<HTMLElement>("#tab-content")!;
    if (tab === "queue") {
      renderQueue(content);
    } else if (tab === "history") {
      renderHistory(content);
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
      showToast(result.awarded ? "Подтверждено: монеты начислены" : "Это задание уже было подтверждено");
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

  function renderHistory(content: HTMLElement): void {
    const taskRows =
      history.length === 0
        ? `<p class="empty">История пуста.</p>`
        : history
            .map(
              (task) => `
                <div class="card hist-item">
                  <div class="hist-row">
                    <span class="hist-date">${formatDate(task.date)}</span>
                    <span class="task-title">${escapeHtml(task.title)}</span>
                    <span class="task-status ${task.status}">${statusLabel(task.status)}</span>
                  </div>
                  ${task.comment ? `<div class="task-comment">Родитель: ${escapeHtml(task.comment)}</div>` : ""}
                </div>`,
            )
            .join("");

    const opRows =
      operations.length === 0
        ? `<p class="empty">Пока нет движений монет.</p>`
        : operations
            .map(
              (op) => `
                <div class="card hist-item">
                  <div class="hist-row">
                    <span class="hist-amount ${op.kind}">${op.kind === "earn" ? "+" : "−"}${op.amount}</span>
                    <span class="hist-basis">${escapeHtml(op.basis)}</span>
                    <span class="hist-date">${formatDateTime(op.created_at)}</span>
                  </div>
                </div>`,
            )
            .join("");

    content.innerHTML = `<h2 class="section-title">Задания</h2>${taskRows}<h2 class="section-title">Движение монет</h2>${opRows}`;
  }

  function statusLabel(status: string): string {
    if (status === "confirmed") return "Подтверждено";
    if (status === "pending") return "Ждёт подтверждения";
    return "Не выполнено";
  }

  function renderTemplates(content: HTMLElement): void {
    if (editing !== null) {
      renderTemplateForm(content, editing);
      return;
    }

    const list =
      templates.length === 0
        ? `<p class="empty">Шаблонов пока нет.</p>`
        : templates
            .map(
              (template) => `
                <div class="card tpl-card ${template.enabled ? "" : "tpl-disabled"}">
                  <div class="tpl-head">
                    <span class="task-title">${escapeHtml(template.title)}</span>
                    <span class="task-reward">+${template.reward}</span>
                  </div>
                  <div class="day-chips">${dayChips(template.days)}</div>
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

    content.innerHTML = `<button class="btn btn-primary btn-wide" id="btn-new-template" type="button">Новое задание</button>${list}`;

    content.querySelector("#btn-new-template")!.addEventListener("click", () => {
      editing = {
        id: 0,
        title: "",
        reward: 10,
        days: [1, 2, 3, 4, 5],
        sort_order: templates.length + 1,
        enabled: true,
        task_group: "morning",
      };
      renderAll();
    });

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

    const template: TaskTemplate = {
      id: current.id,
      title,
      reward,
      days,
      sort_order: sortOrder,
      enabled,
      task_group: current.task_group || "morning",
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

  return { refresh };
}