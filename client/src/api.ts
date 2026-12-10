export type Role = "parent" | "child";

export interface DailyTask {
  id: number;
  template_id: number;
  date: string;
  title: string;
  reward: number;
  status: "new" | "pending" | "confirmed";
  comment: string;
  submitted_at?: string;
  confirmed_at?: string;
}

export interface TaskTemplate {
  id: number;
  title: string;
  reward: number;
  days: number[];
  sort_order: number;
  enabled: boolean;
  task_group: string;
}

export interface WalletOp {
  id: number;
  kind: "earn" | "spend";
  amount: number;
  basis: string;
  created_at: string;
}

export interface Wallet {
  balance: number;
  bonus: number;
  operations: WalletOp[];
}

export interface PlaceResult {
  slot: number;
  bonus_awarded?: boolean;
  bonus_amount?: number;
  unlocked_island?: string;
}

export interface CatalogItem {
  id: number;
  island_id: number;
  name: string;
  price: number;
  kind: string;
}

export interface ChildItem {
  id: number;
  island_id: number;
  catalog_id: number;
  name: string;
  price: number;
  kind: string;
  slot: number | null;
  created_at: string;
}

export interface Island {
  id: number;
  key: string;
  name: string;
  theme: string;
  slot_count: number;
  sort_order: number;
}

export interface ConfirmResult {
  status: string;
  awarded: boolean;
}

export interface Me {
  role: Role;
  login: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return "Нет связи с сервером";
  return "Неизвестная ошибка";
}

export function newOpId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function request<T>(path: string, init?: { method?: string; body?: string }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init?.method ?? "GET",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: init?.body,
    });
  } catch {
    throw new ApiError(0, "Нет связи с сервером");
  }

  if (!response.ok) {
    let message = `Ошибка сервера (${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {}
    throw new ApiError(response.status, message);
  }

  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export const api = {
  me: () => request<Me>("/api/auth/me"),

  login: (login: string, password: string) =>
    request<Me>("/api/auth/login", { method: "POST", body: JSON.stringify({ login, password }) }),

  logout: () => request<unknown>("/api/auth/logout", { method: "POST" }),

  todayTasks: () => request<DailyTask[]>("/api/tasks/today"),

  submitTask: (id: number) => request<unknown>(`/api/tasks/${id}/submit`, { method: "POST" }),

  wallet: () => request<Wallet>("/api/wallet"),

  catalog: (islandId?: number) =>
    request<CatalogItem[]>(`/api/shop/catalog${islandId ? `?island_id=${islandId}` : ""}`),

  purchase: (catalogItemId: number, opId: string) =>
    request<ChildItem>("/api/shop/purchase", {
      method: "POST",
      body: JSON.stringify({ catalog_item_id: catalogItemId, op_id: opId }),
    }),

  islands: () => request<Island[]>("/api/islands"),

  items: () => request<ChildItem[]>("/api/items"),

  placeItem: (id: number, slot: number) =>
    request<PlaceResult>(`/api/items/${id}/place`, { method: "POST", body: JSON.stringify({ slot }) }),

  stashItem: (id: number) => request<unknown>(`/api/items/${id}/stash`, { method: "POST" }),

  pendingTasks: () => request<DailyTask[]>("/api/parent/tasks/pending"),

  history: () => request<DailyTask[]>("/api/parent/history"),

  confirmTask: (id: number) => request<ConfirmResult>(`/api/parent/tasks/${id}/confirm`, { method: "POST" }),

  rejectTask: (id: number, comment: string) =>
    request<unknown>(`/api/parent/tasks/${id}/reject`, { method: "POST", body: JSON.stringify({ comment }) }),

  templates: () => request<TaskTemplate[]>("/api/parent/templates"),

  createTemplate: (template: TaskTemplate) =>
    request<TaskTemplate>("/api/parent/templates", { method: "POST", body: JSON.stringify(template) }),

  updateTemplate: (id: number, template: TaskTemplate) =>
    request<unknown>(`/api/parent/templates/${id}`, { method: "PUT", body: JSON.stringify(template) }),
};