import { api, ApiError, type Role } from "../api";

// Анимированная заставка экрана входа: небо, солнце, облака, три слоя волн
// (параллакс), лодка, остров с пальмой. Всё на CSS-анимациях transform/opacity,
// отключаются при prefers-reduced-motion (см. styles.css).
const LOGIN_BG = `
  <div class="login-bg" aria-hidden="true">
    <svg viewBox="0 0 1440 810" preserveAspectRatio="xMidYMid slice" focusable="false">
      <defs>
        <linearGradient id="lbg-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#7ecdf3"/>
          <stop offset="0.6" stop-color="#c9ecfc"/>
          <stop offset="1" stop-color="#eaf7ff"/>
        </linearGradient>
        <radialGradient id="lbg-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#ffd23f" stop-opacity="0.55"/>
          <stop offset="1" stop-color="#ffd23f" stop-opacity="0"/>
        </radialGradient>
      </defs>

      <rect width="1440" height="810" fill="url(#lbg-sky)"/>

      <!-- Солнце: пульсирующее сияние и медленно вращающиеся лучи -->
      <g transform="translate(560,150)">
        <circle class="lbg-glow" r="118" fill="url(#lbg-glow)"/>
        <g class="lbg-rays">
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(0)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(45)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(90)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(135)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(180)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(225)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(270)"/>
          <rect x="-5" y="-98" width="10" height="30" rx="5" fill="#ffd23f" transform="rotate(315)"/>
        </g>
        <circle r="52" fill="#ffd23f"/>
        <circle cx="-12" cy="-12" r="34" fill="#ffe27a" opacity="0.55"/>
      </g>

      <!-- Искры в небе -->
      <circle class="lbg-spark" style="--lbg-delay:0s" cx="240" cy="96" r="4" fill="#ffffff"/>
      <circle class="lbg-spark" style="--lbg-delay:-1.2s" cx="520" cy="58" r="3" fill="#ffffff"/>
      <circle class="lbg-spark" style="--lbg-delay:-2.1s" cx="880" cy="110" r="4" fill="#fff3c4"/>
      <circle class="lbg-spark" style="--lbg-delay:-0.6s" cx="1180" cy="300" r="3.5" fill="#ffffff"/>
      <circle class="lbg-spark" style="--lbg-delay:-2.8s" cx="80" cy="320" r="3" fill="#ffffff"/>
      <circle class="lbg-spark" style="--lbg-delay:-1.7s" cx="1360" cy="120" r="3" fill="#fff3c4"/>

      <!-- Облака: три разных скорости, стартуют в разных точках пути -->
      <g transform="translate(0,140)">
        <g class="lbg-cloud" style="--lbg-dur:85s;--lbg-delay:-25s">
          <ellipse cx="-40" cy="10" rx="36" ry="17" fill="#ffffff" opacity="0.92"/>
          <ellipse cx="0" cy="-6" rx="46" ry="24" fill="#ffffff" opacity="0.92"/>
          <ellipse cx="44" cy="10" rx="34" ry="16" fill="#ffffff" opacity="0.92"/>
        </g>
      </g>
      <g transform="translate(0,250)">
        <g class="lbg-cloud" style="--lbg-dur:115s;--lbg-delay:-80s">
          <g transform="scale(0.7)">
            <ellipse cx="-40" cy="10" rx="36" ry="17" fill="#ffffff" opacity="0.8"/>
            <ellipse cx="0" cy="-6" rx="46" ry="24" fill="#ffffff" opacity="0.8"/>
            <ellipse cx="44" cy="10" rx="34" ry="16" fill="#ffffff" opacity="0.8"/>
          </g>
        </g>
      </g>
      <g transform="translate(0,80)">
        <g class="lbg-cloud" style="--lbg-dur:150s;--lbg-delay:-120s">
          <g transform="scale(0.55)">
            <ellipse cx="-40" cy="10" rx="36" ry="17" fill="#ffffff" opacity="0.65"/>
            <ellipse cx="0" cy="-6" rx="46" ry="24" fill="#ffffff" opacity="0.65"/>
            <ellipse cx="44" cy="10" rx="34" ry="16" fill="#ffffff" opacity="0.65"/>
          </g>
        </g>
      </g>

      <!-- Птицы -->
      <g transform="translate(0,208)">
        <g class="lbg-birds" style="--lbg-delay:-20s">
          <path d="M0 0 Q9 -9 18 0" stroke="#41708f" stroke-width="4" fill="none" stroke-linecap="round"/>
          <path d="M36 16 Q43 9 50 16" stroke="#41708f" stroke-width="3.5" fill="none" stroke-linecap="round"/>
        </g>
      </g>

      <!-- Дальний остров-силуэт для глубины -->
      <g class="lbg-wave-back">
        <path d="M0 545 Q120 535 240 545 T480 545 T720 545 T960 545 T1200 545 T1440 545 T1680 545 T1920 545 T2160 545 T2400 545 T2640 545 T2880 545 L2880 810 L0 810 Z" fill="#7ed0f4"/>
      </g>
      <g opacity="0.55">
        <path d="M120 560 Q160 520 220 516 Q280 520 320 560 Z" fill="#bfe8f7"/>
        <path d="M225 552 Q235 520 222 496" stroke="#9fd4ea" stroke-width="8" fill="none" stroke-linecap="round"/>
        <circle cx="206" cy="488" r="14" fill="#9fd4ea"/>
        <circle cx="238" cy="486" r="14" fill="#9fd4ea"/>
        <circle cx="222" cy="474" r="16" fill="#8fcde6"/>
      </g>

      <!-- Средний слой волн + лодка между слоями -->
      <g class="lbg-wave-mid">
        <path d="M0 600 Q120 586 240 600 T480 600 T720 600 T960 600 T1200 600 T1440 600 T1680 600 T1920 600 T2160 600 T2400 600 T2640 600 T2880 600 L2880 810 L0 810 Z" fill="#45b9ec"/>
        <path d="M0 600 Q120 586 240 600 T480 600 T720 600 T960 600 T1200 600 T1440 600 T1680 600 T1920 600 T2160 600 T2400 600 T2640 600 T2880 600" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="5"/>
      </g>
      <g class="lbg-boat" style="--lbg-delay:-10s">
        <g class="lbg-boat-inner">
          <path d="M-30 596 L30 596 L19 610 L-19 610 Z" fill="#8d6e63"/>
          <line x1="0" y1="596" x2="0" y2="556" stroke="#6d4c41" stroke-width="4"/>
          <path d="M3 558 L3 592 L28 592 Z" fill="#ffffff"/>
        </g>
      </g>

      <!-- Передний слой волн -->
      <g class="lbg-wave-front">
        <path d="M0 662 Q120 644 240 662 T480 662 T720 662 T960 662 T1200 662 T1440 662 T1680 662 T1920 662 T2160 662 T2400 662 T2640 662 T2880 662 L2880 810 L0 810 Z" fill="#2b9cd8"/>
        <path d="M0 662 Q120 644 240 662 T480 662 T720 662 T960 662 T1200 662 T1440 662 T1680 662 T1920 662 T2160 662 T2400 662 T2640 662 T2880 662" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="6"/>
      </g>

      <!-- Остров с пальмой (поверх волн) -->
      <g>
        <ellipse cx="1000" cy="700" rx="200" ry="28" fill="#eed9a0"/>
        <path d="M820 700 Q855 632 940 616 Q1000 607 1060 617 Q1150 633 1180 700 Z" fill="#f7e7b8"/>
        <path d="M1030 692 Q1058 600 1014 512" stroke="#8d6e63" stroke-width="20" fill="none" stroke-linecap="round"/>
        <g class="lbg-fronds">
          <circle cx="970" cy="478" r="30" fill="#43a047"/>
          <circle cx="1056" cy="474" r="30" fill="#43a047"/>
          <circle cx="1014" cy="452" r="34" fill="#388e3c"/>
          <circle cx="1088" cy="512" r="26" fill="#4caf50"/>
          <circle cx="940" cy="516" r="26" fill="#4caf50"/>
          <circle cx="1014" cy="494" r="26" fill="#66bb6a"/>
          <circle cx="996" cy="528" r="10" fill="#6d4c41"/>
          <circle cx="1032" cy="530" r="10" fill="#5d4037"/>
        </g>
      </g>
    </svg>
  </div>`;

export function mountLogin(root: HTMLElement, onLoggedIn: (role: Role) => void): void {
  root.innerHTML = `
    <div class="screen login-screen">
      ${LOGIN_BG}
      <div class="card login-card">
        <img class="login-logo" src="/icon.svg" alt="" width="92" height="92" />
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
