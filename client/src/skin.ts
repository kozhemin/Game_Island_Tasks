import { api, type SkinId } from "./api";

// Скины (темы) всего приложения. Активная тема хранится на сервере (настраивает родитель),
// клиент применяет её атрибутом data-skin на <html> плюс, для «новогоднего» скина,
// общим слоем снега поверх всех экранов. Снег и гирлянда — только CSS-анимации transform/opacity,
// отключаются при prefers-reduced-motion (см. styles.css).

const CLASSIC_THEME_COLOR = "#aee5f9";
const NEWYEAR_THEME_COLOR = "#4a7fb5";

const SNOWFLAKE_COUNT = 40;

let currentSkin: SkinId = "classic";
let snowLayer: HTMLElement | null = null;

export function getSkin(): SkinId {
  return currentSkin;
}

/** Загрузить скин с сервера и применить. При отсутствии связи остаётся классическое оформление. */
export async function initSkin(): Promise<void> {
  try {
    const { skin } = await api.skin();
    applySkin(skin === "newyear" ? "newyear" : "classic");
  } catch {
    applySkin("classic");
  }
}

/** Применить скин немедленно (например, сразу после сохранения родителем). */
export function applySkin(skin: SkinId): void {
  currentSkin = skin;
  document.documentElement.dataset.skin = skin;
  setThemeColor(skin);
  if (skin === "newyear") {
    mountSnow();
  } else {
    unmountSnow();
  }
}

function setThemeColor(skin: SkinId): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = skin === "newyear" ? NEWYEAR_THEME_COLOR : CLASSIC_THEME_COLOR;
  }
}

// Снег: слой фиксированных «снежинок» с случайными параметрами (размер, скорость, снос).
// Отрицательная задержка анимации сразу распределяет их по всему экрану.
function mountSnow(): void {
  if (snowLayer) return;
  const layer = document.createElement("div");
  layer.className = "snow-overlay";
  layer.setAttribute("aria-hidden", "true");
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < SNOWFLAKE_COUNT; i++) {
    const flake = document.createElement("span");
    flake.className = "snowflake";
    const size = 3 + Math.random() * 5;
    flake.style.setProperty("--size", `${size.toFixed(1)}px`);
    flake.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    flake.style.setProperty("--dur", `${(7 + Math.random() * 9).toFixed(1)}s`);
    flake.style.setProperty("--delay", `${(-Math.random() * 16).toFixed(1)}s`);
    flake.style.setProperty("--drift", `${Math.round(Math.random() * 90 - 45)}px`);
    flake.style.opacity = (0.45 + Math.random() * 0.55).toFixed(2);
    fragment.appendChild(flake);
  }
  layer.appendChild(fragment);
  document.body.appendChild(layer);
  snowLayer = layer;
}

function unmountSnow(): void {
  snowLayer?.remove();
  snowLayer = null;
}

// ===== Мигающая гирлянда =====
// Общий генератор для экрана входа и экрана ребёнка: провод с провисшими дугами
// и лампочки (класс ny-bulb, мигание — в styles.css). preserveAspectRatio="none" —
// гирлянда растягивается на всю ширину контейнера.

const GARLAND_COLORS = ["#ff5252", "#ffd740", "#69f0ae", "#40c4ff"];

function garlandBulb(x: number, y: number, index: number, rx: number, ry: number): string {
  const color = GARLAND_COLORS[index % GARLAND_COLORS.length];
  // Отрицательная задержка: мигание уже «в процессе» при загрузке экрана.
  const delay = `-${((index * 0.23) % 1.84).toFixed(2)}`;
  const socket = Math.max(4, ry * 0.75);
  return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})">` +
    `<line x1="0" y1="0" x2="0" y2="${socket.toFixed(1)}" stroke="#263238" stroke-width="2.5"/>` +
    `<ellipse class="ny-bulb" style="--ny-delay:${delay}s;color:${color}" cx="0" cy="${(socket + ry).toFixed(1)}" rx="${rx}" ry="${ry}" fill="currentColor"/>` +
    `</g>`;
}

/**
 * Гирлянда на всю ширину: swagCount провисших дуг, в каждой по три лампочки
 * (при t≈0.3, 0.5, 0.7 каждой квадратичной кривой Безье).
 */
export function garlandSvg(
  swagWidth: number,
  swagCount: number,
  anchorY: number,
  ctrlY: number,
  bulbRx: number,
  bulbRy: number,
): string {
  const width = swagWidth * swagCount;
  const height = Math.ceil(ctrlY + bulbRy * 2 + 10);
  let wire = `M0 ${anchorY}`;
  for (let i = 0; i < swagCount; i++) {
    wire += ` Q${(i * swagWidth + swagWidth / 2).toFixed(1)} ${ctrlY} ${((i + 1) * swagWidth).toFixed(1)} ${anchorY}`;
  }
  const bulbs: string[] = [];
  let index = 0;
  for (let i = 0; i < swagCount; i++) {
    const x0 = i * swagWidth;
    for (const t of [0.3, 0.5, 0.7]) {
      const x = x0 + (1 - t) * t * swagWidth + t * t * swagWidth;
      const y = (1 - t) * (1 - t) * anchorY + 2 * (1 - t) * t * ctrlY + t * t * anchorY;
      bulbs.push(garlandBulb(x, y, index++, bulbRx, bulbRy));
    }
  }
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" focusable="false">` +
    `<path d="${wire}" fill="none" stroke="#263238" stroke-width="2.5" stroke-linecap="round"/>` +
    bulbs.join("") +
    `</svg>`;
}
