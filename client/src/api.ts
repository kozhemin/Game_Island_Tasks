export type Role = "parent" | "child";

/** Оформление (скин) всего приложения: классическое или новогоднее. */
export type SkinId = "classic" | "newyear";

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
  /** Бонус за серию выполнения, начисленный в день этого задания (0 — не начислялся). */
  streak_amount?: number;
  /** Валюта бонуса серии: 'coin' — монеты, 'bonus' — бонусы (мотивация). */
  streak_currency?: string;
}

export interface TaskTemplate {
  id: number;
  title: string;
  reward: number;
  days: number[];
  sort_order: number;
  enabled: boolean;
  task_group: string;
  /** Награда за серию: streak_days дней подряд выполнения → streak_amount единиц выбранной валюты. 0 дней — выключено. */
  streak_days: number;
  streak_amount: number;
  /** Валюта награды за серию: бонусы или монеты — на выбор родителя. */
  streak_currency: string;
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
  /** Сколько монет ребёнок всего заработал по журналу операций. */
  coins_earned: number;
  /** Сколько монет ребёнок всего потратил по журналу операций. */
  coins_spent: number;
  bonus: number;
  bonus_earned: number;
  bonus_spent: number;
  bonus_reserved: number;
  island_bonus_amount: number;
  operations: WalletOp[];
  operations_total: number;
}

export interface FamilySettings {
  island_bonus_amount: number;
  skin: SkinId;
}

export interface HeroStatus {
  unlocked: boolean;
  confirmed_count: number;
  required_confirmations: number;
  has_profile: boolean;
  name: string;
  appearance: string;
  boat_unlocked: boolean;
  last_island_id: number;
}

export interface PlaceResult {
  slot: number;
  bonus_awarded?: boolean;
  bonus_amount?: number;
  unlocked_island?: string;
  /** Остров заполнен; если different_kinds < required_different — бонус не начислен (нужны разные предметы). */
  island_full?: boolean;
  different_kinds?: number;
  required_different?: number;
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
  /** Сколько раз ребёнок купил предмет этого вида. */
  purchased_count: number;
}

export interface Island {
  id: number;
  key: string;
  name: string;
  theme: string;
  slot_count: number;
  sort_order: number;
  unlocked: boolean;
}

export interface ParentIslandView {
  islands: Island[];
  items: ChildItem[];
  catalog: CatalogItem[];
}

export interface BonusEntry {
  id: number;
  kind: "earn" | "spend";
  amount: number;
  basis: string;
  created_at: string;
}

export interface ParentBonuses {
  bonus: number;
  earned: number;
  spent: number;
  reserved: number;
  entries: BonusEntry[];
}

export type RewardType = "experience" | "thing" | "digital" | "money" | "family" | "choice";

export const REWARD_TYPE_LABELS: Record<RewardType, string> = {
  experience: "Впечатление",
  thing: "Вещь",
  digital: "Цифровая покупка",
  money: "Карманные деньги",
  family: "Семейное занятие",
  choice: "Право выбора",
};

export interface Reward {
  id: number;
  title: string;
  description: string;
  type: RewardType;
  price_bonus: number;
  conditions: string;
  icon: string;
  enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  has_active_request: boolean;
  is_dream: boolean;
}

export type RewardRequestStatus = "requested" | "scheduled" | "fulfilled" | "cancelled";

export interface RewardRequest {
  id: number;
  reward_id: number;
  title: string;
  type: RewardType;
  conditions: string;
  price_bonus: number;
  status: RewardRequestStatus;
  planned_date: string | null;
  comment: string;
  requested_at: string;
  updated_at: string;
}

export interface DreamResponse {
  dream: { reward: Reward } | null;
}

export interface RewardInput {
  title: string;
  description: string;
  type: RewardType;
  price_bonus: number;
  conditions: string;
  icon: string;
  sort_order: number;
  enabled: boolean;
}

export interface ConfirmResult {
  status: string;
  awarded: boolean;
  /** Награда за серию, начисленная этим подтверждением (отсутствует, если серии нет). */
  streak_amount?: number;
  streak_currency?: string;
}

export interface DevStatus {
  enabled: boolean;
}

export interface PreviewTask {
  title: string;
  reward: number;
  sort_order: number;
}

export interface FillIslandResult {
  added: number;
  bonus_awarded?: boolean;
  bonus_amount?: number;
  unlocked_island?: string;
}

export interface Me {
  role: Role;
  login: string;
}

/** Движение монет в истории родителя с датой отнесения ко дню по времени семьи. */
export interface HistoryOperation extends WalletOp {
  date: string;
}

/** История родительского кабинета за период: задания + движения монет без привязки к заданиям. */
export interface HistoryResponse {
  from: string;
  to: string;
  tasks: DailyTask[];
  operations: HistoryOperation[];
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

async function request<T>(path: string, init?: { method?: string; body?: BodyInit }): Promise<T> {
  let response: Response;
  const headers: Record<string, string> = {};
  if (!(init?.body instanceof FormData)) headers["Content-Type"] = "application/json";
  try {
    response = await fetch(path, {
      method: init?.method ?? "GET",
      credentials: "same-origin",
      headers,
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

  /** История за период; без аргументов сервер вернёт текущую календарную неделю (с понедельника по сегодня). */
  history: (from?: string, to?: string) => {
    const query = from && to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : "";
    return request<HistoryResponse>(`/api/parent/history${query}`);
  },

  confirmTask: (id: number) => request<ConfirmResult>(`/api/parent/tasks/${id}/confirm`, { method: "POST" }),

  rejectTask: (id: number, comment: string) =>
    request<unknown>(`/api/parent/tasks/${id}/reject`, { method: "POST", body: JSON.stringify({ comment }) }),

  templates: () => request<TaskTemplate[]>("/api/parent/templates"),

  createTemplate: (template: TaskTemplate) =>
    request<TaskTemplate>("/api/parent/templates", { method: "POST", body: JSON.stringify(template) }),

  updateTemplate: (id: number, template: TaskTemplate) =>
    request<unknown>(`/api/parent/templates/${id}`, { method: "PUT", body: JSON.stringify(template) }),

  parentIsland: () => request<ParentIslandView>("/api/parent/island"),

  parentBonuses: () => request<ParentBonuses>("/api/parent/bonuses"),

  rewards: () => request<Reward[]>("/api/rewards"),

  dream: () => request<DreamResponse>("/api/dream"),

  setDream: (rewardId: number) =>
    request<DreamResponse>("/api/dream", { method: "POST", body: JSON.stringify({ reward_id: rewardId }) }),

  requestReward: (rewardId: number, opId: string) =>
    request<RewardRequest>("/api/rewards/requests", {
      method: "POST",
      body: JSON.stringify({ reward_id: rewardId, op_id: opId }),
    }),

  myRewardRequests: () => request<RewardRequest[]>("/api/rewards/requests"),

  cancelMyRewardRequest: (id: number) =>
    request<RewardRequest>(`/api/rewards/requests/${id}/cancel`, { method: "POST" }),

  parentRewards: () => request<Reward[]>("/api/parent/rewards"),

  createReward: (input: RewardInput) =>
    request<Reward>("/api/parent/rewards", { method: "POST", body: JSON.stringify(input) }),

  updateReward: (id: number, input: RewardInput) =>
    request<unknown>(`/api/parent/rewards/${id}`, { method: "PUT", body: JSON.stringify(input) }),

  parentRewardRequests: () => request<RewardRequest[]>("/api/parent/reward-requests"),

  scheduleRewardRequest: (id: number, date: string, comment: string) =>
    request<RewardRequest>(`/api/parent/reward-requests/${id}/schedule`, {
      method: "POST",
      body: JSON.stringify({ date, comment }),
    }),

  fulfillRewardRequest: (id: number) =>
    request<RewardRequest>(`/api/parent/reward-requests/${id}/fulfill`, { method: "POST" }),

  cancelRewardRequest: (id: number) =>
    request<RewardRequest>(`/api/parent/reward-requests/${id}/cancel`, { method: "POST" }),

  parentSettings: () => request<FamilySettings>("/api/parent/settings"),

  /** Публичная настройка оформления: доступна и до входа — для экрана логина. */
  skin: () => request<{ skin: SkinId }>("/api/settings"),

  hero: () => request<HeroStatus>("/api/hero"),

  saveHero: (name: string, appearance: string) =>
    request<HeroStatus>("/api/hero", { method: "PUT", body: JSON.stringify({ name, appearance }) }),

  setHeroIsland: (islandId: number) =>
    request<unknown>("/api/hero/island", { method: "POST", body: JSON.stringify({ island_id: islandId }) }),

  updateSettings: (patch: Partial<FamilySettings>) =>
    request<unknown>("/api/parent/settings", { method: "PUT", body: JSON.stringify(patch) }),

  importBackup: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ status: string; message: string }>("/api/parent/backup/import", {
      method: "POST",
      body: form,
    });
  },

  // ===== Режим разработчика (только при включённом DEV_MODE) =====

  devStatus: () => request<DevStatus>("/api/dev/status"),

  devGrantCoins: (amount: number, opId: string) =>
    request<{ status: string; balance: number }>("/api/dev/grant-coins", {
      method: "POST",
      body: JSON.stringify({ amount, op_id: opId }),
    }),

  devGrantBonuses: (amount: number, opId: string) =>
    request<{ status: string; bonus: number }>("/api/dev/grant-bonuses", {
      method: "POST",
      body: JSON.stringify({ amount, op_id: opId }),
    }),

  devSetIsland: (islandId: number, unlocked: boolean) =>
    request<{ status: string; unlocked: boolean }>("/api/dev/island", {
      method: "POST",
      body: JSON.stringify({ island_id: islandId, unlocked }),
    }),

  devPreviewDay: (weekday: number) =>
    request<{ weekday: number; tasks: PreviewTask[] }>(`/api/dev/preview-day?weekday=${weekday}`),

  devSetHero: (unlocked: boolean) =>
    request<{ status: string; unlocked: boolean }>("/api/dev/hero", {
      method: "POST",
      body: JSON.stringify({ unlocked }),
    }),

  devFillIsland: (islandId: number) =>
    request<FillIslandResult>("/api/dev/fill-island", {
      method: "POST",
      body: JSON.stringify({ island_id: islandId }),
    }),
};

export const backupExportUrl = "/api/parent/backup/export";