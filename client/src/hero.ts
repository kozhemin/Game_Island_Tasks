// Внешности героя: единый источник палитр для сцены острова (Phaser) и выбора в интерфейсе (SVG-превью).

export interface HeroVariant {
  key: string;
  label: string;
  skin: number;
  shirt: number;
  hair: number;
  shorts: number;
  accent: number;
  /** Необязательный головной убор вместо обычной кепки; рисуется отдельным кодом (сцена и превью). */
  hat?: "santa";
}

export const HERO_VARIANTS: HeroVariant[] = [
  { key: "sunny", label: "Солнечный", skin: 0xffd9b3, shirt: 0xff9f43, hair: 0x6d4c41, shorts: 0x2b9cd8, accent: 0xffd23f },
  { key: "sea", label: "Морской", skin: 0xf5c6a5, shirt: 0x2b9cd8, hair: 0x33261a, shorts: 0xf7e7b8, accent: 0xeceff1 },
  { key: "leaf", label: "Лесной", skin: 0xffd9b3, shirt: 0x66bb6a, hair: 0xa1887f, shorts: 0x8d6e63, accent: 0x388e3c },
  { key: "berry", label: "Ягодный", skin: 0xf5c6a5, shirt: 0xab47bc, hair: 0x4e342e, shorts: 0xffd23f, accent: 0xf48fb1 },
  { key: "coco", label: "Кокосовый", skin: 0xd7a06c, shirt: 0x8d6e63, hair: 0x33261a, shorts: 0x59c4ef, accent: 0xff7043 },
  // Санта — праздничная внешность, не привязана к теме приложения и доступна всегда.
  { key: "santa", label: "Санта", skin: 0xf5c6a5, shirt: 0xe53935, hair: 0xfafafa, shorts: 0xc62828, accent: 0xffffff, hat: "santa" },
];

export function heroVariant(key: string): HeroVariant {
  return HERO_VARIANTS.find((variant) => variant.key === key) ?? HERO_VARIANTS[0];
}

function hexColor(value: number): string {
  return `#${value.toString(16).padStart(6, "0")}`;
}

// heroPreviewSvg — маленькая фигурка того же силуэта, что и в сцене, для выбора внешности.
export function heroPreviewSvg(key: string, size = 56): string {
  const variant = heroVariant(key);
  const skin = hexColor(variant.skin);
  const shirt = hexColor(variant.shirt);
  const hair = hexColor(variant.hair);
  const shorts = hexColor(variant.shorts);
  const accent = hexColor(variant.accent);
  // У Санта вместо обычной кепки — шапка с колпачком, помпоном и белым мехом.
  const hat =
    variant.hat === "santa"
      ? `<path d="M13 12 Q14 2 24 1.5 Q33 1.5 34.5 12 Z" fill="#e53935"/>` +
        `<path d="M33 4 Q41 1 41.5 8" stroke="#e53935" stroke-width="5" fill="none" stroke-linecap="round"/>` +
        `<circle cx="42" cy="10" r="3.5" fill="#ffffff"/>` +
        `<rect x="11.5" y="10.5" width="25" height="6" rx="3" fill="#ffffff"/>`
      : `<path d="M12 13 Q24 2 36 13 L36 10 Q24 0 12 10 Z" fill="${accent}"/>`;
  return (
    `<svg viewBox="0 0 48 64" width="${size}" height="${Math.round((size * 64) / 48)}" aria-hidden="true">` +
    // Тень под фигуркой — та же идея «стояния на земле», что и в сцене острова.
    `<ellipse cx="24" cy="60" rx="13" ry="3" fill="#223a54" opacity="0.15"/>` +
    `<rect x="17" y="44" width="6" height="14" rx="3" fill="${shorts}"/>` +
    `<rect x="25" y="44" width="6" height="14" rx="3" fill="${shorts}"/>` +
    `<rect x="14" y="28" width="20" height="18" rx="6" fill="${shirt}"/>` +
    `<rect x="10" y="29" width="5" height="12" rx="2.5" fill="${skin}"/>` +
    `<rect x="33" y="29" width="5" height="12" rx="2.5" fill="${skin}"/>` +
    `<circle cx="24" cy="17" r="11" fill="${skin}"/>` +
    `<path d="M13 15 A11 11 0 0 1 35 15 L33 12 Q24 6 15 12 Z" fill="${hair}"/>` +
    hat +
    `<circle cx="20" cy="18" r="1.6" fill="#33261a"/>` +
    `<circle cx="28" cy="18" r="1.6" fill="#33261a"/>` +
    `<path d="M21 23 Q24 25.5 27 23" stroke="#33261a" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
    "</svg>"
  );
}