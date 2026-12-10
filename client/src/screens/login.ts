import { api, ApiError, type Role } from "../api";

export function mountLogin(root: HTMLElement, onLoggedIn: (role: Role) => void): void {
  root.innerHTML = `
    <div class="screen login-screen">
      <div class="card login-card">
        <h1 class="login-title">Остров дел</h1>
        <p class="login-subtitle">Войди в свой аккаунт</p>
        <form id="login-form">
          <div class="field">
            <span class="field-label">Логин</span>
            <input class="input" id="login-input" type="text" autocomplete="username" />
          </div>
          <div class="field">
            <span class="field-label">Пароль</span>
            <input class="input" id="password-input" type="password" autocomplete="current-password" />
          </div>
          <p class="form-error hidden" id="login-error"></p>
          <button class="btn btn-primary btn-wide" type="submit">Войти</button>
        </form>
      </div>
    </div>`;

  const form = root.querySelector<HTMLFormElement>("#login-form")!;
  const loginInput = root.querySelector<HTMLInputElement>("#login-input")!;
  const passwordInput = root.querySelector<HTMLInputElement>("#password-input")!;
  const errorEl = root.querySelector<HTMLParagraphElement>("#login-error")!;

  loginInput.focus();

  async function submit(): Promise<void> {
    errorEl.classList.add("hidden");
    try {
      const me = await api.login(loginInput.value.trim(), passwordInput.value);
      onLoggedIn(me.role);
    } catch (err) {
      errorEl.textContent = err instanceof ApiError ? err.message : "Не удалось соединиться с сервером";
      errorEl.classList.remove("hidden");
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit();
  });
}