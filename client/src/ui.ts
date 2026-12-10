const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

let toastTimer = 0;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

export function overlayRoot(): HTMLElement {
  return document.querySelector<HTMLElement>("#overlay-root") as HTMLElement;
}

export function showToast(message: string, isError = false): void {
  const root = overlayRoot();
  let toast = root.querySelector<HTMLElement>(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    root.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.toggle("toast-error", isError);
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 3500);
}

export function confirmDialog(message: string, confirmLabel = "Подтвердить"): Promise<boolean> {
  return new Promise((resolve) => {
    const root = overlayRoot();
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal">
        <p class="modal-message">${escapeHtml(message)}</p>
        <div class="modal-buttons">
          <button class="btn btn-ghost" data-answer="no" type="button">Отмена</button>
          <button class="btn btn-primary" data-answer="yes" type="button">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>`;
    root.appendChild(backdrop);
    backdrop.querySelector<HTMLButtonElement>('[data-answer="no"]')!.addEventListener("click", () => {
      backdrop.remove();
      resolve(false);
    });
    backdrop.querySelector<HTMLButtonElement>('[data-answer="yes"]')!.addEventListener("click", () => {
      backdrop.remove();
      resolve(true);
    });
  });
}

// showInfoDialog — explanatory hint: tap to close, for hints about balance/bonus chips and the like.
// The body is HTML assembled by the caller; all user data must be passed through escapeHtml beforehand.
export function showInfoDialog(title: string, bodyHtml: string, closeLabel = "Понятно"): void {
  const root = overlayRoot();
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal">
      <p class="modal-title">${escapeHtml(title)}</p>
      <div class="modal-info-body">${bodyHtml}</div>
      <div class="modal-buttons">
        <button class="btn btn-primary" data-answer="ok" type="button">${escapeHtml(closeLabel)}</button>
      </div>
    </div>`;
  root.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelector<HTMLButtonElement>('[data-answer="ok"]')!.addEventListener("click", close);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
}

export function setConnectionBanner(show: boolean): void {
  const root = overlayRoot();
  let banner = root.querySelector<HTMLElement>(".conn-banner");
  if (!banner) {
    banner = document.createElement("div");
    banner.className = "conn-banner";
    banner.textContent = "Нет связи с сервером. Повторю автоматически…";
    root.appendChild(banner);
  }
  banner.classList.toggle("show", show);
}

export function formatDate(value: string): string {
  const parts = value.split("-");
  if (parts.length !== 3) return value;
  return `${parts[2]}.${parts[1]}`;
}

export function formatDateTime(value: string): string {
  if (!value) return "";
  let iso = value.includes("T") ? value : value.replace(" ", "T");
  if (!/([zZ]|[+-]\d{2}:?\d{2})$/.test(iso)) iso += "Z";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}