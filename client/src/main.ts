import "./styles.css";
import { api, ApiError, type Role } from "./api";
import { initSkin } from "./skin";
import { setConnectionBanner } from "./ui";
import { mountLogin } from "./screens/login";
import { mountChild } from "./screens/child";
import { mountParent } from "./screens/parent";

interface Screen {
  refresh: () => Promise<void>;
  destroy?: () => void;
}

const POLL_INTERVAL_MS = 15_000;

const root = document.querySelector<HTMLDivElement>("#app") as HTMLDivElement;

let current: Screen | null = null;
let pollTimer = 0;

async function refresh(): Promise<void> {
  if (!current) return;
  try {
    await current.refresh();
    setConnectionBanner(false);
  } catch (err) {
    // Сессия заменена (например, импорт бэкапа) или истекла — на экран входа.
    if (err instanceof ApiError && err.status === 401) {
      void logout();
      return;
    }
    setConnectionBanner(true);
  }
}

function onVisibilityChange(): void {
  if (!document.hidden) void refresh();
}

function startPolling(): void {
  stopPolling();
  pollTimer = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", onVisibilityChange);
}

function stopPolling(): void {
  window.clearInterval(pollTimer);
  document.removeEventListener("visibilitychange", onVisibilityChange);
}

async function enterRole(role: Role): Promise<void> {
  current?.destroy?.();
  current = null;
  root.innerHTML = "";
  if (role === "child") {
    current = mountChild(root, () => void logout());
  } else {
    current = mountParent(root, () => void logout());
  }
  await refresh();
  startPolling();
}

async function logout(): Promise<void> {
  stopPolling();
  current?.destroy?.();
  current = null;
  try {
    await api.logout();
  } catch {}
  showLogin();
}

function showLogin(): void {
  setConnectionBanner(false);
  root.innerHTML = "";
  mountLogin(root, (role) => void enterRole(role));
}

async function boot(): Promise<void> {
  // Сначала скин: экран входа и все экраны должны открыться уже в теме семьи.
  await initSkin();
  try {
    const me = await api.me();
    await enterRole(me.role);
  } catch {
    showLogin();
  }
}

void boot();