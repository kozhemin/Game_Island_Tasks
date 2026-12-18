import Phaser from "phaser";
import type { ChildItem } from "./api";
import { heroVariant, type HeroVariant } from "./hero";

export interface IslandHandle {
  sync(items: ChildItem[], selectedItemId: number | null): void;
  destroy(): void;
  /** Короткая анимация перехода на лодке; onDone вызывается один раз (по окончании или пропуску тапом). */
  playVoyage(direction: 1 | -1, onDone: () => void): void;
}

export interface IslandHeroOptions {
  appearance: string;
  name: string;
}

export interface IslandExtraOptions {
  hero?: IslandHeroOptions | null;
  boat?: boolean;
  onBoatTap?: () => void;
  fadeIn?: boolean;
}

interface SlotFraction {
  slot: number;
  fx: number;
  fy: number;
}

interface IslandTheme {
  slots: SlotFraction[];
  seaColor: string;
  foam: number;
  sandOuter: number;
  sandMain: number;
  sandPatch: number;
  sunGlow: number;
  sunCore: number;
}

const MAIN_SLOTS: SlotFraction[] = [
  { slot: 1, fx: -0.7, fy: -0.5 },
  { slot: 2, fx: -0.28, fy: -0.7 },
  { slot: 3, fx: 0.18, fy: -0.68 },
  { slot: 4, fx: 0.62, fy: -0.45 },
  { slot: 5, fx: -0.78, fy: 0.02 },
  { slot: 6, fx: -0.36, fy: -0.08 },
  { slot: 7, fx: 0.06, fy: 0.0 },
  { slot: 8, fx: 0.5, fy: -0.05 },
  { slot: 9, fx: -0.55, fy: 0.52 },
  { slot: 10, fx: -0.06, fy: 0.62 },
  { slot: 11, fx: 0.44, fy: 0.55 },
  { slot: 12, fx: 0.78, fy: 0.38 },
  { slot: 13, fx: -0.14, fy: -0.38 },
  { slot: 14, fx: 0.3, fy: -0.32 },
  { slot: 15, fx: -0.28, fy: 0.3 },
  { slot: 16, fx: 0.24, fy: 0.28 },
];

const ISLAND_THEMES: Record<string, IslandTheme> = {
  tropical: {
    slots: MAIN_SLOTS,
    seaColor: "#59c4ef",
    foam: 0xffffff,
    sandOuter: 0xe9d49c,
    sandMain: 0xf7e7b8,
    sandPatch: 0xf0dca8,
    sunGlow: 0xfff3c4,
    sunCore: 0xffe082,
  },
  ice: {
    slots: MAIN_SLOTS,
    seaColor: "#8fd9f0",
    foam: 0xffffff,
    sandOuter: 0xa9cfe2,
    sandMain: 0xeaf7fd,
    sandPatch: 0xd9edf7,
    sunGlow: 0xfffbe8,
    sunCore: 0xfff3c4,
  },
};

const DEFAULT_THEME = "tropical";

// ===== 2.5D-объём: процедурная затенка без градиентов (работает и в Canvas-, и в WebGL-рендерере) =====

/** Подмешивает цвет к белому (amount > 0) или чёрному (amount < 0): основа бликов и теней. */
function shade(color: number, amount: number): number {
  const target = amount > 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amount));
  const mix = (channel: number): number => Math.round(channel + (target - channel) * t);
  return (mix((color >> 16) & 0xff) << 16) | (mix((color >> 8) & 0xff) << 8) | mix(color & 0xff);
}

/** Осветление цвета (блик): удобная обёртка над shade. */
function lighten(color: number, amount: number): number {
  return shade(color, amount);
}

/** Затемнение цвета (тень): удобная обёртка над shade. */
function darken(color: number, amount: number): number {
  return shade(color, -amount);
}

/** Двугранный треугольник (крыша, ярусы ели): вершина сверху, левая грань светлее, правая темнее. */
function drawFacetedTriangle(
  graphics: Phaser.GameObjects.Graphics,
  apexX: number,
  apexY: number,
  baseLeftX: number,
  baseLeftY: number,
  baseRightX: number,
  baseRightY: number,
  color: number,
): void {
  graphics.fillStyle(color, 1);
  graphics.fillTriangle(apexX, apexY, baseLeftX, baseLeftY, baseRightX, baseRightY);
  const midX = (baseLeftX + baseRightX) / 2;
  const midY = (baseLeftY + baseRightY) / 2;
  graphics.fillStyle(shade(color, 0.3), 0.35);
  graphics.fillTriangle(apexX, apexY, baseLeftX, baseLeftY, midX, midY);
  graphics.fillStyle(shade(color, -0.3), 0.4);
  graphics.fillTriangle(apexX, apexY, midX, midY, baseRightX, baseRightY);
}

/** Тень предмета на земле: [базовая Y, ширина, непрозрачность]. Предмет «стоит» на острове. */
const ITEM_SHADOW: Record<string, [number, number, number]> = {
  flower: [28, 16, 0.12],
  stone: [30, 44, 0.16],
  palm: [29, 34, 0.15],
  bench: [20, 50, 0.16],
  hammock: [29, 52, 0.15],
  house: [29, 46, 0.17],
  garden: [29, 52, 0.16],
  cat: [27, 30, 0.15],
  dog: [27, 30, 0.15],
  hut: [29, 46, 0.17],
  snowman: [35, 32, 0.14],
  penguin: [29, 26, 0.15],
  walrus: [29, 44, 0.15],
  icehut: [23, 24, 0.13],
  snowdrift: [25, 40, 0.1],
  snowbush: [16, 26, 0.13],
  snowtree: [28, 26, 0.14],
  campfire: [24, 34, 0.16],
  polarbear: [25, 30, 0.13],
  rink: [22, 44, 0.1],
  owl: [24, 24, 0.13],
  snowmountain: [26, 42, 0.15],
  yeti: [28, 28, 0.14],
  icepalace: [25, 44, 0.14],
};

function drawItemShadow(graphics: Phaser.GameObjects.Graphics, kind: string, shadowColor: number): void {
  const [baseY, width, alpha] = ITEM_SHADOW[kind] ?? [26, 38, 0.15];
  // Два слоя: широкий мягкий ореол и плотное ядро — мягкая тень без размытия.
  graphics.fillStyle(shadowColor, alpha * 0.5);
  graphics.fillEllipse(0, baseY + 2, width * 1.2, width * 0.34);
  graphics.fillStyle(shadowColor, alpha);
  graphics.fillEllipse(0, baseY, width, width * 0.26);
}

// Безопасный маршрут героя: точки внутри острова в нормализованных координатах слотов.
const HERO_RING: Array<{ fx: number; fy: number }> = [
  { fx: -0.45, fy: -0.3 },
  { fx: 0, fy: -0.48 },
  { fx: 0.45, fy: -0.3 },
  { fx: 0.58, fy: 0.08 },
  { fx: 0.38, fy: 0.44 },
  { fx: 0, fy: 0.56 },
  { fx: -0.38, fy: 0.44 },
  { fx: -0.58, fy: 0.08 },
];

// Причал лодки — у правого края воды (вне суши: fx²+fy² > 1 в нормализованных координатах).
const BOAT_FRACTION = { fx: 0.97, fy: 0.3 };

type HeroActionKind = "sit" | "rest" | "wave" | "play";

const HERO_INTERACTIONS: Record<string, { action: HeroActionKind; offsetY: number; duration: number }> = {
  bench: { action: "sit", offsetY: 30, duration: 4200 },
  hammock: { action: "rest", offsetY: 26, duration: 5200 },
  // Дом, хижина и ледяной домик: герой приседает рядом (как у лавки).
  house: { action: "sit", offsetY: 34, duration: 2400 },
  icehut: { action: "sit", offsetY: 34, duration: 2400 },
  hut: { action: "sit", offsetY: 34, duration: 2400 },
  // У костра герой тоже приседает — греется.
  campfire: { action: "sit", offsetY: 30, duration: 2400 },
  // Животные (в том числе с будущих локаций): герой играет с ними и «гладит» — появляются сердечки.
  cat: { action: "play", offsetY: 32, duration: 2800 },
  dog: { action: "play", offsetY: 32, duration: 2800 },
  snowman: { action: "play", offsetY: 32, duration: 2800 },
  penguin: { action: "play", offsetY: 32, duration: 2800 },
  walrus: { action: "play", offsetY: 32, duration: 2800 },
  polarbear: { action: "play", offsetY: 32, duration: 2800 },
  owl: { action: "play", offsetY: 32, duration: 2800 },
  yeti: { action: "play", offsetY: 32, duration: 2800 },
};

export function islandTheme(themeName?: string): IslandTheme {
  return ISLAND_THEMES[themeName ?? ""] ?? ISLAND_THEMES[DEFAULT_THEME];
}

const SEA_LIFE_TYPES = ["fish", "dolphin", "sailboat", "boat", "ship"] as const;

interface IslandState {
  items: ChildItem[];
  selectedItemId: number | null;
}

interface SlotObject {
  container: Phaser.GameObjects.Container;
  zone: Phaser.GameObjects.Zone;
  fraction: SlotFraction;
  hover?: Phaser.GameObjects.Graphics;
}

type HeroPose = "off" | "idle" | "walk" | "sit" | "rest" | "play" | "sail";

class IslandScene extends Phaser.Scene {
  private onSlotTap: (slot: number) => void;
  private state: IslandState;
  private theme: IslandTheme;
  private readOnly: boolean;
  private extra: IslandExtraOptions;
  private slots: SlotObject[] = [];
  private bg!: Phaser.GameObjects.Container;
  private bgAnim: Phaser.GameObjects.GameObject[] = [];
  private sun?: Phaser.GameObjects.Graphics;
  private clouds: Phaser.GameObjects.Container[] = [];
  private animated: Phaser.GameObjects.GameObject[] = [];
  private signature = "";
  private itemScale = 1;
  private previousOccupants = new Map<number, number>();
  private firstBuild = true;

  private heroRoot?: Phaser.GameObjects.Container;
  private heroFlip?: Phaser.GameObjects.Container;
  /** Тень героя на земле (прячется в позе «лежит» и в плавании). */
  private heroShadow?: Phaser.GameObjects.Graphics;
  private heroLegL?: Phaser.GameObjects.Graphics;
  private heroLegR?: Phaser.GameObjects.Graphics;
  private heroNameText?: Phaser.GameObjects.Text;
  private heroPose: HeroPose = "off";
  /** Целевая точка героя в нормализованных координатах — позиция пересчитывается под текущий размер сцены. */
  private heroNorm: { fx: number; fy: number } | null = null;
  /** Активный твин шагов; update() использует его, чтобы ловить «замер» героя. */
  private heroMoveTween?: Phaser.Tweens.Tween;
  private heroPlanSlot: number | null = null;
  private heroPlanKind: string | null = null;
  private heroLastAnchorSlot: number | null = null;
  private heroTimers: Phaser.Time.TimerEvent[] = [];

  private boatContainer?: Phaser.GameObjects.Container;
  private boatZone?: Phaser.GameObjects.Zone;
  private voyaging = false;
  private voyageFinished = false;

  constructor(
    onSlotTap: (slot: number) => void,
    state: IslandState,
    theme: IslandTheme,
    readOnly: boolean,
    extra: IslandExtraOptions = {},
  ) {
    super({ key: "island" });
    this.onSlotTap = onSlotTap;
    this.state = state;
    this.theme = theme;
    this.readOnly = readOnly;
    this.extra = extra;
  }

  create(): void {
    this.bg = this.add.container(0, 0);
    this.createSlots();
    this.relayout();
    this.scale.on("resize", this.relayout, this);
    this.time.delayedCall(Phaser.Math.Between(8000, 20000), () => this.spawnSeaLife());
    this.time.delayedCall(Phaser.Math.Between(12000, 25000), () => this.spawnSeagulls());
    if (!this.readOnly && this.extra.hero) this.initHero(this.extra.hero);
    if (!this.readOnly && this.extra.boat) this.initBoat();
    if (this.extra.fadeIn) this.playFadeIn();
  }

  /**
   * Watchdog цикла действий героя. Если герой «завис» — твин шагов прерван, а новый план
   * не поставлен (или таймер действия пропал) — на следующем же кадре продолжаем цикл.
   * Это страховка от непредсказуемых замеров после ресайзов и прерванных анимаций.
   */
  update(): void {
    this.syncHeroShadow();
    if (!this.heroRoot || this.voyaging || this.heroPose === "off") return;
    // Герой «плетётся» между предметами: глубина зависит от его Y-координаты (2.5D).
    this.heroRoot.setDepth(this.depthForY(this.heroRoot.y));
    if (this.heroPose === "walk") {
      if (!this.heroMoveTween?.isActive() && this.heroTimers.length === 0) {
        this.setPoseIdle(true);
        this.scheduleHeroNext(600);
      }
    } else if (this.heroPose === "idle") {
      if (this.heroTimers.length === 0) {
        this.scheduleHeroNext(1200);
      }
    } else {
      // sit / rest / play: у каждого действия есть таймер завершения
      if (this.heroTimers.length === 0) {
        this.finishActionAndRest();
      }
    }
  }

  applyState(items: ChildItem[], selectedItemId: number | null): void {
    this.state.items = items;
    this.state.selectedItemId = selectedItemId;
    this.rebuild();
  }

  private createSlots(): void {
    for (const fraction of this.theme.slots) {
      const container = this.add.container(0, 0);
      container.setDepth(5);
      const zone = this.add.zone(0, 0, 80, 92);
      const slotObject: SlotObject = { container, zone, fraction };
      if (!this.readOnly) {
        zone.setInteractive({ useHandCursor: true });
        zone.on("pointerdown", () => {
          if (this.voyaging) return;
          this.tweens.add({ targets: container, scale: 1.08, duration: 90, yoyo: true });
          this.onSlotTap(fraction.slot);
        });
        zone.on("pointerover", () => {
          const occupant = this.state.items.find((item) => item.slot === slotObject.fraction.slot);
          if (slotObject.hover && !occupant && this.state.selectedItemId !== null) {
            slotObject.hover.setVisible(true);
          }
        });
        zone.on("pointerout", () => {
          slotObject.hover?.setVisible(false);
        });
      }
      this.slots.push(slotObject);
    }
  }

  private relayout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.itemScale = Phaser.Math.Clamp(Math.min(w / 950, h / 600), 0.6, 1.4);
    this.redrawBackground(w, h);
    this.slots.forEach((slotObject) => {
      const position = this.slotPosition(slotObject.fraction, w, h);
      slotObject.container.setPosition(position.x, position.y);
      slotObject.zone.setPosition(position.x, position.y);
      // Глубина по Y: предметы ниже по экрану «ближе» и перекрывают стоящие выше.
      slotObject.container.setDepth(this.depthForY(position.y));
    });
    if (this.heroRoot && !this.voyaging) this.repositionHeroForLayout();
    if (this.boatContainer && this.extra.boat && !this.voyaging) {
      this.destroyBoat();
      this.initBoat();
    }
    this.rebuild(true);
  }

  private slotPosition(fraction: SlotFraction, w: number, h: number): { x: number; y: number } {
    return {
      x: w / 2 + w * 0.44 * fraction.fx,
      y: h * 0.5 + h * 0.42 * fraction.fy,
    };
  }

  /** Глубина от Y-координаты: чем ниже по экрану, тем ближе к зрителю (диапазон 4–7). */
  private depthForY(y: number): number {
    return 4 + Phaser.Math.Clamp(y / Math.max(1, this.scale.height), 0, 1) * 3;
  }

  /**
   * Тень героя следует за ним и стоит на земле: скрывается в позе «лежит» (герой в гамаке)
   * и во время плавания. Отдельный объект — не вращается вместе с heroRoot.
   */
  private syncHeroShadow(): void {
    if (!this.heroShadow) return;
    const visible = !!this.heroRoot && !this.voyaging && this.heroPose !== "off" && this.heroPose !== "rest";
    this.heroShadow.setVisible(visible);
    if (!visible || !this.heroRoot) return;
    const scale = this.itemScale * 0.95;
    this.heroShadow.setScale(scale);
    this.heroShadow.setPosition(this.heroRoot.x, this.heroRoot.y + 18 * scale);
    this.heroShadow.setDepth(this.depthForY(this.heroRoot.y) - 0.05);
  }

  private rebuild(force = false): void {
    if (this.slots.length === 0) return;

    const nextSignature = `${this.state.selectedItemId ?? 0}|${this.state.items
      .map((item) => `${item.id}:${item.slot}:${item.kind}`)
      .join(",")}`;
    if (!force && nextSignature === this.signature) return;
    this.signature = nextSignature;

    this.animated.forEach((object) => this.tweens.killTweensOf(object));
    this.animated = [];
    // Убиваем твины содержимого слотов (в т.ч. idle-анимаций предметов) перед перестроением.
    for (const slotObject of this.slots) {
      slotObject.container.list.forEach((child) => this.tweens.killTweensOf(child));
    }

    const nextOccupants = new Map<number, number>();
    this.state.items.forEach((item) => {
      if (item.slot !== null) nextOccupants.set(item.slot, item.id);
    });

    const s = this.itemScale;
    // Цвет тени выводим из песка острова: на тропическом она тёплая, на ледяном — холодная.
    const shadowColor = darken(this.theme.sandMain, 0.55);
    const w = this.scale.width;
    const h = this.scale.height;
    for (const slotObject of this.slots) {
      slotObject.container.removeAll(true);
      const occupant = this.state.items.find((item) => item.slot === slotObject.fraction.slot);
      // Перспектива: предметы ниже по экрану (ближе к зрителю) рисуем чуть больше.
      const position = this.slotPosition(slotObject.fraction, w, h);
      const depthT = Phaser.Math.Clamp(position.y / Math.max(1, h), 0, 1);
      const slotScale = s * (0.9 + 0.2 * depthT);

      if (occupant) {
        if (this.state.selectedItemId === occupant.id) {
          const ring = this.add.graphics();
          ring.lineStyle(4, 0xff9f43, 0.95);
          ring.strokeCircle(0, 4 * slotScale, 34 * slotScale);
          slotObject.container.add(ring);
        }
        const item = this.add.graphics();
        drawItem(item, occupant.kind, shadowColor);
        slotObject.container.add(item);
        this.startItemIdle(slotObject.container, occupant.kind, item);
        const isNew =
          !this.firstBuild &&
          (!this.previousOccupants.has(slotObject.fraction.slot) ||
            this.previousOccupants.get(slotObject.fraction.slot) !== occupant.id);
        if (isNew) {
          item.setScale(0);
          this.animated.push(item);
          this.tweens.add({ targets: item, scale: slotScale, duration: 380, ease: "Back.out" });
        } else {
          item.setScale(slotScale);
        }
      } else {
        const marker = this.add.graphics();
        marker.lineStyle(3, 0xffffff, 0.75);
        marker.strokeCircle(0, 4 * slotScale, 22 * slotScale);
        slotObject.container.add(marker);
        const label = this.add
          .text(0, 4 * slotScale, String(slotObject.fraction.slot), {
            fontFamily: "system-ui, sans-serif",
            fontSize: `${Math.round(16 * slotScale)}px`,
            color: "#ffffff",
            stroke: "#8a6d3b",
            strokeThickness: 3,
          })
          .setOrigin(0.5);
        slotObject.container.add(label);
        if (this.state.selectedItemId !== null) {
          const pulse = this.add.graphics();
          pulse.lineStyle(4, 0x2ecc71, 0.9);
          pulse.strokeCircle(0, 4 * slotScale, 28 * slotScale);
          slotObject.container.add(pulse);
          this.animated.push(pulse);
          this.tweens.add({
            targets: pulse,
            alpha: { from: 0.25, to: 1 },
            scale: { from: 0.92, to: 1.04 },
            duration: 750,
            yoyo: true,
            repeat: -1,
            ease: "Sine.inOut",
          });
        }
        if (!this.readOnly) {
          const hover = this.add.graphics();
          hover.fillStyle(0x2ecc71, 0.25);
          hover.fillCircle(0, 4 * slotScale, 26 * slotScale);
          hover.lineStyle(4, 0x8effa5, 1);
          hover.strokeCircle(0, 4 * slotScale, 26 * slotScale);
          hover.setVisible(false);
          slotObject.container.add(hover);
          slotObject.hover = hover;
        }
      }
    }

    this.previousOccupants = nextOccupants;
    this.firstBuild = false;
    this.validateHeroPlan();
  }

  private redrawBackground(w: number, h: number): void {
    this.bgAnim.forEach((object) => this.tweens.killTweensOf(object));
    this.bgAnim = [];
    this.bg.removeAll(true);

    this.clouds.forEach((cloud) => cloud.destroy());
    this.clouds = [];
    if (this.sun) {
      this.tweens.killTweensOf(this.sun);
      this.sun.destroy();
      this.sun = undefined;
    }

    const seaColor = Phaser.Display.Color.HexStringToColor(this.theme.seaColor).color;

    // Мелководье вокруг острова: два светлых ореола — вода у берега светлее, к краю темнеет.
    const shallows = this.add.graphics();
    shallows.fillStyle(lighten(seaColor, 0.3), 0.28);
    shallows.fillEllipse(w / 2, h * 0.52, w * 1.14, h * 1.1);
    shallows.fillStyle(lighten(seaColor, 0.16), 0.3);
    shallows.fillEllipse(w / 2, h * 0.52, w * 1.01, h * 0.96);
    this.bg.add(shallows);

    const island = this.add.graphics();
    island.fillStyle(this.theme.foam, 0.3);
    island.fillEllipse(w / 2, h * 0.52, w * 0.95, h * 0.91);
    island.fillStyle(this.theme.sandOuter, 1);
    island.fillEllipse(w / 2, h * 0.515, w * 0.91, h * 0.87);
    island.fillStyle(this.theme.sandMain, 1);
    island.fillEllipse(w / 2, h * 0.5, w * 0.88, h * 0.84);
    // Объём песка: светлое пятно сверху-слева и тенистое снизу-справа (свет сверху-слева).
    island.fillStyle(lighten(this.theme.sandMain, 0.25), 0.3);
    island.fillEllipse(w * 0.42, h * 0.42, w * 0.5, h * 0.4);
    island.fillStyle(darken(this.theme.sandMain, 0.1), 0.2);
    island.fillEllipse(w * 0.58, h * 0.58, w * 0.5, h * 0.42);
    island.fillStyle(this.theme.sandPatch, 0.9);
    island.fillEllipse(w * 0.36, h * 0.4, w * 0.2, h * 0.13);
    island.fillEllipse(w * 0.64, h * 0.62, w * 0.22, h * 0.14);
    // Песчинки — лёгкая фактура.
    const speckleSpots = [
      [0.3, 0.33],
      [0.55, 0.28],
      [0.7, 0.44],
      [0.34, 0.6],
      [0.6, 0.7],
      [0.46, 0.5],
      [0.24, 0.47],
      [0.74, 0.58],
    ];
    island.fillStyle(darken(this.theme.sandMain, 0.2), 0.22);
    for (const [fx, fy] of speckleSpots) {
      island.fillCircle(fx * w, fy * h, 2);
    }
    this.bg.add(island);

    const waveFractions = [
      { fx: 0.08, fy: 0.1 },
      { fx: 0.92, fy: 0.09 },
      { fx: 0.06, fy: 0.9 },
      { fx: 0.93, fy: 0.92 },
    ];
    waveFractions.forEach((waveFraction, index) => {
      const wave = this.add.graphics();
      wave.lineStyle(4, 0xffffff, 0.3);
      wave.beginPath();
      for (let offset = -65; offset <= 65; offset += 13) {
        const x = waveFraction.fx * w + offset;
        const y = waveFraction.fy * h + Math.sin(offset / 18) * 5;
        if (offset === -65) {
          wave.moveTo(x, y);
        } else {
          wave.lineTo(x, y);
        }
      }
      wave.strokePath();
      this.bg.add(wave);
      this.bgAnim.push(wave);
      this.tweens.add({
        targets: wave,
        x: 14,
        alpha: 0.55,
        duration: 2400 + index * 600,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
      });
    });

    const sunRadius = Math.max(18, Math.min(w, h) * 0.05);
    const sunX = w - sunRadius * 1.7;
    const sunY = h * 0.075;
    const sun = this.add.graphics();
    sun.setDepth(20);
    // Солнце с объёмом: два слоя свечения, ядро и блик.
    sun.fillStyle(this.theme.sunGlow, 0.35);
    sun.fillCircle(sunX, sunY, sunRadius * 1.55);
    sun.fillStyle(this.theme.sunGlow, 0.5);
    sun.fillCircle(sunX, sunY, sunRadius * 1.2);
    sun.fillStyle(this.theme.sunCore, 0.95);
    sun.fillCircle(sunX, sunY, sunRadius);
    sun.fillStyle(lighten(this.theme.sunCore, 0.5), 0.8);
    sun.fillCircle(sunX - sunRadius * 0.25, sunY - sunRadius * 0.3, sunRadius * 0.4);
    this.sun = sun;
    // Пульсация свечения — солнце «живое».
    this.tweens.add({
      targets: sun,
      alpha: { from: 0.85, to: 1 },
      duration: 2800,
      yoyo: true,
      repeat: -1,
      ease: "Sine.inOut",
    });

    // Искорки на воде: мерцают вдали от острова (только вода, fx²+fy² > 1).
    const sparkleSpots = [
      [0.07, 0.1],
      [0.93, 0.12],
      [0.05, 0.85],
      [0.94, 0.82],
      [0.3, 0.045],
      [0.7, 0.05],
      [0.35, 0.955],
      [0.65, 0.95],
    ];
    for (const [fx, fy] of sparkleSpots) {
      const spark = this.add.graphics();
      spark.fillStyle(0xffffff, 0.9);
      spark.fillCircle(fx * w, fy * h, 1.4 + Math.random() * 1.2);
      this.bg.add(spark);
      this.bgAnim.push(spark);
      this.tweens.add({
        targets: spark,
        alpha: { from: 0.05, to: 0.85 },
        duration: 900 + Math.random() * 1600,
        delay: Math.random() * 4000,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
      });
    }

    this.makeCloud(-90, h * 0.1, 0.5, 62000, 0, w);
    this.makeCloud(-170, h * 0.16, 0.38, 85000, 25000, w);
  }

  private makeCloud(
    startX: number,
    y: number,
    alpha: number,
    duration: number,
    delay: number,
    w: number,
  ): void {
    const cloud = this.add.container(startX, y);
    const puff = this.add.graphics();
    // Объём облака: серо-голубая подложка снизу и белые «кучевые» шары сверху.
    puff.fillStyle(0xd9e4ec, alpha * 0.85);
    puff.fillCircle(2, 7, 20);
    puff.fillCircle(29, -1, 14);
    puff.fillCircle(-24, 2, 12);
    puff.fillCircle(9, 14, 16);
    puff.fillStyle(0xffffff, alpha);
    puff.fillCircle(0, 0, 24);
    puff.fillCircle(28, -8, 18);
    puff.fillCircle(-26, -6, 16);
    puff.fillCircle(8, 4, 20);
    cloud.add(puff);
    cloud.setDepth(30);
    this.clouds.push(cloud);
    this.bgAnim.push(cloud);
    this.tweens.add({ targets: cloud, x: w + 120, duration, delay, repeat: -1 });
  }

  private spawnSeaLife(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const type = SEA_LIFE_TYPES[Phaser.Math.Between(0, SEA_LIFE_TYPES.length - 1)];
    const fromLeft = Math.random() < 0.5;
    const upper = Math.random() < 0.6;
    const baseY = upper ? h * 0.045 : h * 0.955;
    const y = baseY + Phaser.Math.Between(-5, 5);
    const startX = fromLeft ? -70 : w + 70;
    const endX = fromLeft ? w + 70 : -70;
    const size = this.itemScale * Phaser.Math.FloatBetween(0.85, 1.15);

    const entity = this.add.container(startX, y);
    entity.setDepth(10);
    const art = this.add.graphics();
    drawSeaLife(art, type);
    entity.add(art);
    entity.setScale((fromLeft ? 1 : -1) * size, size);

    const duration = Phaser.Math.Between(10000, 16000);
    this.tweens.add({
      targets: entity,
      x: endX,
      duration,
      ease: "Sine.easeInOut",
      onComplete: () => entity.destroy(),
    });
    this.tweens.add({
      targets: entity,
      y: y + (Math.random() < 0.5 ? -5 : 5),
      duration: 1500,
      yoyo: true,
      repeat: 5,
      ease: "Sine.inOut",
    });
    this.time.delayedCall(duration + 500, () => this.scheduleNextSeaLife());
  }

  private scheduleNextSeaLife(): void {
    this.time.delayedCall(Phaser.Math.Between(20000, 45000), () => this.spawnSeaLife());
  }

  private spawnSeagulls(): void {
    const w = this.scale.width;
    const baseY = this.scale.height * Phaser.Math.FloatBetween(0.035, 0.085);
    const fromLeft = Math.random() < 0.5;
    for (let i = 0; i < 2; i += 1) {
      const delay = i * Phaser.Math.Between(1000, 2200);
      const y = baseY + i * Phaser.Math.Between(-14, 14);
      const duration = Phaser.Math.Between(13000, 19000);
      this.time.delayedCall(delay, () => this.flySeagull(y, fromLeft, duration, w));
    }
    this.time.delayedCall(Phaser.Math.Between(30000, 60000), () => this.spawnSeagulls());
  }

  private flySeagull(y: number, fromLeft: boolean, duration: number, w: number): void {
    const startX = fromLeft ? -50 : w + 50;
    const endX = fromLeft ? w + 50 : -50;
    const gull = this.add.container(startX, y);
    gull.setDepth(40);

    const body = this.add.graphics();
    body.fillStyle(0xfafafa, 0.95);
    body.fillEllipse(0, 0, 9, 4);
    body.fillCircle(4, -1.5, 1.8);
    body.fillStyle(0xffa726, 1);
    body.fillTriangle(5.5, -1.5, 9, -0.8, 5.5, -0.2);
    gull.add(body);

    const wingL = this.add.graphics();
    wingL.lineStyle(2.5, 0xfafafa, 0.95);
    wingL.beginPath();
    wingL.moveTo(0, 0);
    wingL.lineTo(-7, -5);
    wingL.lineTo(-13, -2);
    wingL.strokePath();
    gull.add(wingL);

    const wingR = this.add.graphics();
    wingR.lineStyle(2.5, 0xfafafa, 0.95);
    wingR.beginPath();
    wingR.moveTo(0, 0);
    wingR.lineTo(7, -5);
    wingR.lineTo(13, -2);
    wingR.strokePath();
    gull.add(wingR);

    const size = this.itemScale * Phaser.Math.FloatBetween(0.8, 1.1);
    gull.setScale((fromLeft ? 1 : -1) * size, size);

    this.tweens.add({ targets: wingL, angle: 16, duration: 300, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    this.tweens.add({ targets: wingR, angle: -16, duration: 300, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    this.tweens.add({
      targets: gull,
      x: endX,
      duration,
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.tweens.killTweensOf(wingL);
        this.tweens.killTweensOf(wingR);
        gull.destroy();
      },
    });
    this.tweens.add({
      targets: gull,
      y: y + Phaser.Math.Between(-9, 9),
      duration: 2600,
      yoyo: true,
      repeat: 5,
      ease: "Sine.inOut",
    });
  }

  // ===== Герой (этап 2): поза, маршруты, взаимодействия =====

  private initHero(hero: IslandHeroOptions): void {
    const variant = heroVariant(hero.appearance);
    this.heroRoot = this.add.container(0, 0);
    // Глубина героя динамическая (depthForY): он переплетается с предметами по мере хождения.

    // Тень героя на земле — предметная тень рисуется в drawItem, а эта отдельный объект,
    // чтобы не вращаться вместе с heroRoot в позе «лежит».
    this.heroShadow = this.add.graphics();
    const shadowColor = darken(this.theme.sandMain, 0.55);
    this.heroShadow.fillStyle(shadowColor, 0.1);
    this.heroShadow.fillEllipse(0, 0, 42, 12);
    this.heroShadow.fillStyle(shadowColor, 0.16);
    this.heroShadow.fillEllipse(0, 0, 28, 8);
    this.heroShadow.setVisible(false);

    this.heroFlip = this.add.container(0, 0);
    this.heroLegL = this.add.graphics();
    drawHeroLeg(this.heroLegL, variant.shorts);
    this.heroLegL.setPosition(-5, 6);
    this.heroLegR = this.add.graphics();
    drawHeroLeg(this.heroLegR, variant.shorts);
    this.heroLegR.setPosition(3, 6);
    const body = this.add.graphics();
    drawHeroBody(body, variant);
    this.heroFlip.add([this.heroLegL, this.heroLegR, body]);
    this.heroRoot.add(this.heroFlip);

    this.heroNameText = this.add
      .text(0, -44, hero.name, {
        fontFamily: "system-ui, sans-serif",
        fontSize: "13px",
        color: "#ffffff",
        stroke: "#223a54",
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1);
    this.heroRoot.add(this.heroNameText);

    const start = HERO_RING[5];
    this.heroNorm = { fx: start.fx, fy: start.fy };
    const startPixel = this.normToPoint(start.fx, start.fy);
    this.heroRoot.setPosition(startPixel.x, startPixel.y);
    this.heroRoot.setDepth(this.depthForY(startPixel.y));
    this.applyHeroScale();
    this.heroPose = "idle";
    this.startBreathing();
    this.scheduleHeroNext(Phaser.Math.Between(700, 1800));
  }

  private applyHeroScale(): void {
    this.heroRoot?.setScale(this.itemScale * 0.95);
  }

  private normToPoint(fx: number, fy: number): { x: number; y: number } {
    return this.slotPosition({ slot: 0, fx, fy }, this.scale.width, this.scale.height);
  }

  private scheduleHeroNext(delayMs: number): void {
    this.clearHeroTimers();
    if (this.voyaging || this.heroPose === "off") return;
    // Таймер удаляет себя из списка после срабатывания: heroTimers всегда отражают
    // только актуальные отложенные действия (это проверяет watchdog в update()).
    const timer = this.time.delayedCall(delayMs, () => {
      const index = this.heroTimers.indexOf(timer);
      if (index >= 0) this.heroTimers.splice(index, 1);
      this.pickHeroAction();
    });
    this.heroTimers.push(timer);
  }

  private clearHeroTimers(): void {
    this.heroTimers.forEach((timer) => timer.remove(false));
    this.heroTimers = [];
  }

  private pickHeroAction(): void {
    if (this.voyaging || !this.heroRoot || this.heroPose === "off") return;
    const anchors = this.heroAnchors();
    if (anchors.length > 0 && Math.random() < 0.65) {
      const others = anchors.filter((anchor) => anchor.slot !== this.heroLastAnchorSlot);
      const pool = others.length > 0 ? others : anchors;
      const anchor = pool[Phaser.Math.Between(0, pool.length - 1)];
      this.heroLastAnchorSlot = anchor.slot;
      this.heroPlanSlot = anchor.slot;
      this.heroPlanKind = anchor.kind;
      this.walkTo(anchor.fx, anchor.fy, () => this.performHeroAction(anchor));
    } else {
      this.heroLastAnchorSlot = null;
      this.heroPlanSlot = null;
      this.heroPlanKind = null;
      const point = HERO_RING[Phaser.Math.Between(0, HERO_RING.length - 1)];
      this.walkTo(point.fx, point.fy, () => {
        this.setPoseIdle(true);
        this.scheduleHeroNext(Phaser.Math.Between(900, 2600));
      });
    }
  }

  private heroAnchors(): Array<{
    slot: number;
    kind: string;
    fx: number;
    fy: number;
    action: HeroActionKind;
    duration: number;
  }> {
    const anchors: Array<{ slot: number; kind: string; fx: number; fy: number; action: HeroActionKind; duration: number }> = [];
    const h = this.scale.height;
    for (const item of this.state.items) {
      if (item.slot === null) continue;
      const spec = HERO_INTERACTIONS[item.kind];
      if (!spec) continue;
      const fraction = this.theme.slots.find((candidate) => candidate.slot === item.slot);
      if (!fraction) continue;
      anchors.push({
        slot: item.slot,
        kind: item.kind,
        fx: fraction.fx,
        fy: fraction.fy + (spec.offsetY * this.itemScale) / (h * 0.42),
        action: spec.action,
        duration: spec.duration,
      });
    }
    return anchors;
  }

  private walkTo(fx: number, fy: number, onArrive: () => void): void {
    if (!this.heroRoot) return;
    const target = this.normToPoint(fx, fy);
    this.heroNorm = { fx, fy };
    const dirX = target.x >= this.heroRoot.x ? 1 : -1;
    this.heroFlip?.setScale(dirX, 1);
    this.resetLegSwing();
    this.heroPose = "walk";
    if (this.heroLegL && this.heroLegR) {
      this.tweens.add({ targets: this.heroLegL, angle: 22, duration: 250, yoyo: true, repeat: -1, ease: "Sine.inOut" });
      this.tweens.add({ targets: this.heroLegR, angle: -22, duration: 250, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    }
    const distance = Phaser.Math.Distance.Between(this.heroRoot.x, this.heroRoot.y, target.x, target.y);
    const duration = Math.max(500, (distance / (75 * this.itemScale)) * 1000);
    this.heroMoveTween = this.tweens.add({
      targets: this.heroRoot,
      x: target.x,
      y: target.y,
      duration,
      ease: "Sine.inOut",
      onComplete: onArrive,
    });
  }

  private performHeroAction(anchor: { slot: number; kind: string; action: HeroActionKind; duration: number }): void {
    this.heroPlanSlot = null;
    this.heroPlanKind = null;
    const alive = this.state.items.some((item) => item.slot === anchor.slot && item.kind === anchor.kind);
    if (!alive || this.voyaging || !this.heroRoot) {
      this.setPoseIdle(false);
      this.scheduleHeroNext(500);
      return;
    }
    if (anchor.action === "sit") this.playSit(anchor.duration);
    else if (anchor.action === "rest") this.playRest(anchor.duration);
    else if (anchor.action === "wave") this.playWave(anchor.duration);
    else this.playWithAnimal(anchor.duration);
  }

  private playSit(duration: number): void {
    this.heroPose = "sit";
    this.heroNameText?.setVisible(false);
    this.tweens.add({ targets: [this.heroLegL, this.heroLegR], angle: 78, duration: 280, ease: "Sine.out" });
    this.tweens.add({ targets: this.heroFlip, y: 5, duration: 280 });
    this.heroTimers.push(
      this.time.delayedCall(duration, () => {
        this.tweens.add({ targets: [this.heroLegL, this.heroLegR], angle: 0, duration: 250 });
        this.tweens.add({
          targets: this.heroFlip,
          y: 0,
          duration: 250,
          onComplete: () => this.finishActionAndRest(),
        });
      }),
    );
  }

  private playRest(duration: number): void {
    this.heroPose = "rest";
    this.heroNameText?.setVisible(false);
    this.tweens.add({ targets: this.heroRoot, rotation: -Math.PI / 2.1, duration: 450, ease: "Sine.out" });
    this.heroTimers.push(
      this.time.delayedCall(duration, () => {
        this.tweens.add({
          targets: this.heroRoot,
          rotation: 0,
          duration: 400,
          ease: "Sine.out",
          onComplete: () => this.finishActionAndRest(),
        });
      }),
    );
  }

  private playWave(duration: number): void {
    this.heroPose = "play";
    const repeats = Math.max(1, Math.round(duration / 440) - 1);
    this.tweens.add({
      targets: this.heroFlip,
      angle: 9,
      duration: 220,
      yoyo: true,
      repeat: repeats,
      ease: "Sine.inOut",
      onComplete: () => this.finishActionAndRest(),
    });
    // Страховка: если твин прервёт, действие всё равно завершится по таймеру.
    this.heroTimers.push(this.time.delayedCall(duration + 400, () => this.finishActionAndRest()));
  }

  private playWithAnimal(duration: number): void {
    this.heroPose = "play";
    const hops = Math.max(2, Math.round(duration / 700));
    this.tweens.add({
      targets: this.heroRoot,
      y: "-=12",
      duration: 240,
      yoyo: true,
      repeat: hops * 2 - 1,
      ease: "Sine.out",
    });
    // Сердечки над героем — «он гладит животное».
    const hearts = Math.max(1, Math.round(duration / 900));
    for (let i = 0; i < hearts; i += 1) {
      this.time.delayedCall(350 + i * 850, () => this.spawnHeart());
    }
    this.heroTimers.push(this.time.delayedCall(duration, () => this.finishActionAndRest()));
  }

  /**
   * Мягкие idle-анимации «живых» предметов: медвежонок плавно качается (кувыркается),
   * полярная сова поворачивает голову. Твины убиваются в rebuild() перед перестроением.
   */
  private startItemIdle(
    container: Phaser.GameObjects.Container,
    kind: string,
    body: Phaser.GameObjects.Graphics,
  ): void {
    if (kind === "polarbear") {
      this.tweens.add({ targets: body, angle: 8, duration: 2400, yoyo: true, repeat: -1, ease: "Sine.inOut" });
      return;
    }
    if (kind === "campfire") {
      // Пульсирующее тёплое свечение позади огня (отдельный объект — за предметом).
      const glow = this.add.graphics();
      glow.fillStyle(0xff7043, 0.16);
      glow.fillCircle(0, -2, 28);
      glow.fillStyle(0xffd23f, 0.12);
      glow.fillCircle(0, 2, 16);
      container.addAt(glow, 0);
      this.tweens.add({
        targets: glow,
        scale: { from: 0.92, to: 1.08 },
        alpha: { from: 0.65, to: 1 },
        duration: 650,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
      });
    }
    if (kind === "cat") {
      // Хвост — отдельный объект за телом: плавно качается вокруг основания, тело неподвижно.
      const tail = this.add.graphics();
      drawCatTail(tail);
      tail.setPosition(13, 18);
      container.addAt(tail, 0);
      this.tweens.add({
        targets: tail,
        angle: { from: -7, to: 9 },
        duration: 1500,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
      });
    }
    if (kind === "dog") {
      // Пёс виляет хвостом живее — короткий период, широкий размах.
      const tail = this.add.graphics();
      drawDogTail(tail);
      tail.setPosition(-13, 16);
      container.addAt(tail, 0);
      this.tweens.add({
        targets: tail,
        angle: { from: -14, to: 14 },
        duration: 380,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
      });
    }
    if (kind === "owl") {
      const head = this.add.graphics();
      drawOwlHead(head);
      head.setPosition(0, -13);
      container.add(head);
      this.tweens.add({ targets: head, angle: 38, duration: 2800, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    }
  }

  private spawnHeart(): void {
    if (!this.heroRoot || this.voyaging) return;
    const heart = this.add
      .text(this.heroRoot.x + Phaser.Math.Between(-8, 8), this.heroRoot.y - 44 * this.itemScale, "❤", {
        fontFamily: "system-ui, sans-serif",
        fontSize: `${Math.round(15 * this.itemScale)}px`,
        color: "#ff6b9d",
      })
      .setOrigin(0.5)
      .setDepth(15);
    this.tweens.add({
      targets: heart,
      y: heart.y - 24 * this.itemScale,
      alpha: { from: 1, to: 0 },
      duration: 900,
      ease: "Sine.out",
      onComplete: () => heart.destroy(),
    });
  }

  private finishActionAndRest(): void {
    if (this.heroPose === "idle") return;
    this.setPoseIdle(true);
    this.scheduleHeroNext(Phaser.Math.Between(800, 2200));
  }

  private setPoseIdle(snap: boolean): void {
    this.heroPose = "idle";
    this.clearHeroAnimation();
    if (snap && this.heroRoot && this.heroNorm) {
      const pixel = this.normToPoint(this.heroNorm.fx, this.heroNorm.fy);
      this.heroRoot.setPosition(pixel.x, pixel.y);
    }
    this.heroNameText?.setVisible(true);
    this.startBreathing();
  }

  private clearHeroAnimation(): void {
    if (this.heroLegL) {
      this.tweens.killTweensOf(this.heroLegL);
      this.heroLegL.angle = 0;
    }
    if (this.heroLegR) {
      this.tweens.killTweensOf(this.heroLegR);
      this.heroLegR.angle = 0;
    }
    if (this.heroFlip) {
      this.tweens.killTweensOf(this.heroFlip);
      const facing = this.heroFlip.scaleX < 0 ? -1 : 1;
      this.heroFlip.setScale(facing, 1);
      this.heroFlip.angle = 0;
      this.heroFlip.y = 0;
    }
    if (this.heroRoot) {
      this.tweens.killTweensOf(this.heroRoot);
      this.heroRoot.rotation = 0;
    }
    this.heroMoveTween = undefined;
  }

  private startBreathing(): void {
    if (!this.heroFlip) return;
    this.tweens.add({
      targets: this.heroFlip,
      scaleY: 1.03,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: "Sine.inOut",
    });
  }

  private resetLegSwing(): void {
    if (this.heroLegL) this.tweens.killTweensOf(this.heroLegL);
    if (this.heroLegR) this.tweens.killTweensOf(this.heroLegR);
  }

  /** Мебель переставили или убрали: прерываем план и не даём герою зависнуть. */
  private validateHeroPlan(): void {
    if (this.heroPlanSlot === null || this.voyaging || !this.heroRoot) return;
    const still = this.state.items.some(
      (item) => item.slot === this.heroPlanSlot && item.kind === this.heroPlanKind,
    );
    if (still) return;
    this.heroPlanSlot = null;
    this.heroPlanKind = null;
    this.heroNorm = this.pointToNorm(this.heroRoot.x, this.heroRoot.y);
    this.setPoseIdle(false);
    this.scheduleHeroNext(600);
  }

  /**
   * Мягко пересчитывает позицию и масштаб героя под новую раскладку (ресайз, поворот экрана).
   * Цикл действий героя НЕ прерываем: на iPad прокрутка страницы вызывает серию ресайзов,
   * и при отмене таймера каждый раз герой выглядел бы «замёршим».
   */
  private repositionHeroForLayout(): void {
    if (!this.heroRoot || !this.heroNorm) return;
    this.applyHeroScale();
    const busy = this.heroPose !== "idle" || this.heroMoveTween?.isActive();
    if (busy) return;
    const pixel = this.normToPoint(this.heroNorm.fx, this.heroNorm.fy);
    this.heroRoot.setPosition(pixel.x, pixel.y);
  }

  /** Пиксельные координаты обратно в нормализованные (нужно, чтобы цель не зависела от размера сцены). */
  private pointToNorm(x: number, y: number): { fx: number; fy: number } {
    const w = this.scale.width;
    const h = this.scale.height;
    if (w <= 0 || h <= 0) return this.heroNorm ?? { fx: 0, fy: 0 };
    return { fx: (x - w / 2) / (w * 0.44), fy: (y - h * 0.5) / (h * 0.42) };
  }

  // ===== Лодка и переходы между островами =====

  private initBoat(): void {
    const point = this.normToPoint(BOAT_FRACTION.fx, BOAT_FRACTION.fy);
    this.boatContainer = this.add.container(point.x, point.y);
    this.boatContainer.setDepth(6);

    const glow = this.add.graphics();
    glow.lineStyle(3, 0xffffff, 0.45);
    glow.strokeEllipse(0, 12, 74, 22);
    this.boatContainer.add(glow);
    this.tweens.add({ targets: glow, alpha: 0.3, scale: 1.07, duration: 1500, yoyo: true, repeat: -1, ease: "Sine.inOut" });

    const art = this.add.graphics();
    drawSeaLife(art, "boat");
    art.setScale(this.itemScale * 1.2);
    this.boatContainer.add(art);

    this.tweens.add({ targets: this.boatContainer, y: point.y - 4, duration: 1900, yoyo: true, repeat: -1, ease: "Sine.inOut" });
    this.tweens.add({ targets: this.boatContainer, angle: 2.5, duration: 2300, yoyo: true, repeat: -1, ease: "Sine.inOut" });

    this.boatZone = this.add.zone(point.x, point.y, 96 * this.itemScale, 76 * this.itemScale);
    this.boatZone.setInteractive({ useHandCursor: true });
    this.boatZone.on("pointerdown", () => {
      if (!this.voyaging) this.extra.onBoatTap?.();
    });
  }

  private destroyBoat(): void {
    if (this.boatZone) {
      this.boatZone.destroy();
      this.boatZone = undefined;
    }
    if (this.boatContainer) {
      this.tweens.killTweensOf(this.boatContainer);
      this.boatContainer.destroy();
      this.boatContainer = undefined;
    }
  }

  /** Анимация отплытия: герой садится в лодку, лодка уходит за край, экран накрывает вода. Тапом — пропустить. */
  playVoyage(direction: 1 | -1, onDone: () => void): void {
    if (this.voyaging) return;
    if (!this.heroRoot || !this.boatContainer || this.heroPose === "off") {
      onDone();
      return;
    }
    this.voyaging = true;
    this.voyageFinished = false;
    const finish = (): void => {
      if (this.voyageFinished) return;
      this.voyageFinished = true;
      onDone();
    };

    this.clearHeroTimers();
    this.clearHeroAnimation();
    this.heroPose = "sail";
    this.heroNameText?.setVisible(false);

    const boardPoint = { x: this.boatContainer.x, y: this.boatContainer.y - 14 * this.itemScale };
    this.tweens.add({
      targets: this.heroRoot,
      x: boardPoint.x,
      y: boardPoint.y,
      duration: 450,
      ease: "Sine.inOut",
      onComplete: () => {
        if (this.voyageFinished || !this.heroRoot || !this.boatContainer) return;
        this.boatContainer.add(this.heroRoot);
        this.heroRoot.setPosition(0, -12);
        this.heroRoot.setScale(this.itemScale * 0.8);

        const w = this.scale.width;
        const h = this.scale.height;
        const overlay = this.add
          .rectangle(w / 2, h / 2, w + 4, h + 4, Phaser.Display.Color.HexStringToColor(this.theme.seaColor).color, 0)
          .setDepth(100);
        const sailTween = this.tweens.add({
          targets: this.boatContainer,
          x: direction >= 0 ? w + 160 : -160,
          duration: 1500,
          ease: "Sine.easeIn",
        });
        this.tweens.add({
          targets: overlay,
          alpha: 0.95,
          duration: 500,
          delay: 1000,
          ease: "Sine.in",
          onComplete: finish,
        });
        this.time.delayedCall(1750, finish);

        const skip = (): void => {
          if (this.voyageFinished) return;
          sailTween.stop();
          this.input.off("pointerdown", skip);
          finish();
        };
        this.input.once("pointerdown", skip);
      },
    });
  }

  private playFadeIn(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const overlay = this.add
      .rectangle(w / 2, h / 2, w + 4, h + 4, Phaser.Display.Color.HexStringToColor(this.theme.seaColor).color, 1)
      .setDepth(100);
    this.tweens.add({
      targets: overlay,
      alpha: 0,
      duration: 450,
      ease: "Sine.out",
      onComplete: () => overlay.destroy(),
    });
  }
}

function drawItem(graphics: Phaser.GameObjects.Graphics, kind: string, shadowColor: number): void {
  drawItemShadow(graphics, kind, shadowColor);
  switch (kind) {
    case "flower": {
      graphics.lineStyle(4, 0x4caf50, 1);
      graphics.beginPath();
      graphics.moveTo(0, 28);
      graphics.lineTo(0, 2);
      graphics.strokePath();
      // Стекбель с тенью сбоку.
      graphics.lineStyle(1.5, 0x388e3c, 0.8);
      graphics.beginPath();
      graphics.moveTo(1.5, 27);
      graphics.lineTo(1.5, 3);
      graphics.strokePath();
      graphics.fillStyle(0x66bb6a, 1);
      graphics.fillEllipse(-9, 18, 14, 7);
      graphics.fillStyle(0x81c784, 0.9);
      graphics.fillEllipse(-11, 17, 7, 3);
      const petals = [
        { x: 0, y: -12 },
        { x: -10, y: -5 },
        { x: 10, y: -5 },
        { x: -6, y: 5 },
        { x: 6, y: 5 },
      ];
      graphics.fillStyle(0xff6b9d, 1);
      petals.forEach((petal) => graphics.fillCircle(petal.x, petal.y, 7));
      // Блик на каждом лепестке.
      graphics.fillStyle(0xffa7c4, 0.9);
      petals.forEach((petal) => graphics.fillCircle(petal.x - 2, petal.y - 2.5, 2.6));
      graphics.fillStyle(0xffd23f, 1);
      graphics.fillCircle(0, -2, 5);
      graphics.fillStyle(0xffe57f, 0.95);
      graphics.fillCircle(-1.5, -3.5, 1.8);
      break;
    }
    case "stone": {
      // Тёмный обод снизу — камень «лежит» объёмом.
      graphics.fillStyle(0x78838f, 1);
      graphics.fillEllipse(0, 18, 46, 30);
      graphics.fillStyle(0x9aa5b1, 1);
      graphics.fillEllipse(0, 16, 46, 30);
      graphics.fillStyle(0xbcc5cd, 0.8);
      graphics.fillEllipse(-7, 10, 18, 10);
      graphics.fillStyle(0x8a95a1, 0.9);
      graphics.fillCircle(-12, 20, 1.6);
      graphics.fillCircle(6, 22, 1.3);
      graphics.fillCircle(14, 14, 1.5);
      graphics.lineStyle(2, 0x78838f, 1);
      graphics.strokeEllipse(0, 16, 46, 30);
      break;
    }
    case "palm": {
      graphics.lineStyle(6, 0x8d6e63, 1);
      graphics.beginPath();
      graphics.moveTo(0, 28);
      graphics.lineTo(-3, -4);
      graphics.strokePath();
      // Ствол: поперёк тёмные насечки и светлая кромка слева.
      graphics.lineStyle(1.5, 0x6d4c41, 0.9);
      graphics.beginPath();
      graphics.moveTo(-4, 20);
      graphics.lineTo(2, 19);
      graphics.moveTo(-4.5, 12);
      graphics.lineTo(1.5, 11);
      graphics.moveTo(-5, 4);
      graphics.lineTo(1, 3);
      graphics.strokePath();
      graphics.lineStyle(1.5, 0xa1887f, 0.8);
      graphics.beginPath();
      graphics.moveTo(-2, 26);
      graphics.lineTo(-4.5, -2);
      graphics.strokePath();
      graphics.fillStyle(0x388e3c, 1);
      graphics.fillCircle(-13, -12, 10);
      graphics.fillCircle(9, -14, 10);
      graphics.fillCircle(-2, -22, 10);
      graphics.fillStyle(0x4caf50, 1);
      graphics.fillCircle(15, -4, 8);
      graphics.fillCircle(-17, -2, 8);
      graphics.fillStyle(0x66bb6a, 1);
      graphics.fillCircle(-4, -17, 6);
      graphics.fillCircle(6, -9, 5);
      // Блик на кроне.
      graphics.fillStyle(0x81c784, 0.85);
      graphics.fillCircle(-15, -15, 3.5);
      graphics.fillCircle(7, -17, 3.5);
      graphics.fillCircle(-4, -25, 3.5);
      graphics.fillCircle(13, -7, 3);
      graphics.fillCircle(-19, -5, 3);
      // Кокосы: как в иконке магазина (icons.ts), чтобы предмет не «терял» их на острове.
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillCircle(-6, -8, 3);
      graphics.fillCircle(3, -8, 3);
      graphics.fillStyle(0x8d6e63, 0.9);
      graphics.fillCircle(-7, -9, 1);
      graphics.fillCircle(2, -9, 1);
      break;
    }
    case "bench": {
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillRect(-20, 5, 6, 14);
      graphics.fillRect(14, 5, 6, 14);
      graphics.fillStyle(0x5d4037, 0.7);
      graphics.fillRect(-16, 5, 2, 14);
      graphics.fillRect(18, 5, 2, 14);
      graphics.fillStyle(0xa1887f, 1);
      graphics.fillRect(-24, -2, 48, 7);
      graphics.fillStyle(0xbcaaa4, 0.9);
      graphics.fillRect(-24, -2, 48, 2);
      graphics.fillStyle(0x8d6e63, 0.6);
      graphics.fillRect(-24, 3, 48, 2);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-24, -16, 48, 6);
      graphics.fillStyle(0xa1887f, 0.9);
      graphics.fillRect(-24, -16, 48, 2);
      // Деревяные прожилки.
      graphics.lineStyle(1, 0x77655d, 0.7);
      graphics.beginPath();
      graphics.moveTo(-16, 1);
      graphics.lineTo(16, 1);
      graphics.moveTo(-10, -13);
      graphics.lineTo(12, -13);
      graphics.strokePath();
      break;
    }
    case "hammock": {
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-27, -14, 6, 42);
      graphics.fillRect(21, -14, 6, 42);
      graphics.fillStyle(0xa1887f, 0.9);
      graphics.fillRect(-27, -14, 2, 42);
      graphics.fillRect(21, -14, 2, 42);
      // Полотно: основная лента, тень под ней и блик сверху.
      graphics.lineStyle(6, 0xffb74d, 1);
      graphics.beginPath();
      graphics.moveTo(-21, -4);
      graphics.lineTo(-8, 8);
      graphics.lineTo(8, 8);
      graphics.lineTo(21, -4);
      graphics.strokePath();
      graphics.lineStyle(2, 0xef9d2e, 0.9);
      graphics.beginPath();
      graphics.moveTo(-19, -1);
      graphics.lineTo(-7, 10);
      graphics.lineTo(7, 10);
      graphics.lineTo(19, -1);
      graphics.strokePath();
      graphics.lineStyle(1.5, 0xffe082, 0.9);
      graphics.beginPath();
      graphics.moveTo(-20, -6);
      graphics.lineTo(-8, 6);
      graphics.lineTo(8, 6);
      graphics.lineTo(20, -6);
      graphics.strokePath();
      // Верёвки к стойкам.
      graphics.lineStyle(1.5, 0xd7ccc8, 0.9);
      graphics.beginPath();
      graphics.moveTo(-21, -4);
      graphics.lineTo(-24, -10);
      graphics.moveTo(21, -4);
      graphics.lineTo(24, -10);
      graphics.strokePath();
      break;
    }
    case "house": {
      graphics.fillStyle(0xfff3e0, 1);
      graphics.fillRect(-20, -4, 40, 32);
      graphics.fillStyle(0xe8d9c3, 0.8);
      graphics.fillRect(8, -4, 12, 32);
      graphics.fillStyle(0xd7ccc8, 1);
      graphics.fillRect(-20, 26, 40, 2);
      // Крыша двух граней: левая светлее, правая темнее.
      drawFacetedTriangle(graphics, 0, -30, -26, -4, 26, -4, 0xef5350);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-6, 12, 12, 16);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillRect(2, 12, 4, 16);
      graphics.fillStyle(0xffd23f, 1);
      graphics.fillCircle(3.5, 20, 1.2);
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillRect(-16, 2, 8, 8);
      graphics.fillRect(8, 2, 8, 8);
      graphics.lineStyle(1.5, 0xffffff, 0.8);
      graphics.strokeRect(-16, 2, 8, 8);
      graphics.strokeRect(8, 2, 8, 8);
      graphics.beginPath();
      graphics.moveTo(-12, 2);
      graphics.lineTo(-12, 10);
      graphics.moveTo(-16, 6);
      graphics.lineTo(-8, 6);
      graphics.moveTo(12, 2);
      graphics.lineTo(12, 10);
      graphics.moveTo(8, 6);
      graphics.lineTo(16, 6);
      graphics.strokePath();
      break;
    }
    case "garden": {
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRoundedRect(-27, 4, 54, 24, 6);
      graphics.fillStyle(0xa1887f, 0.8);
      graphics.fillRoundedRect(-27, 4, 54, 6, 3);
      graphics.fillStyle(0x5d4037, 1);
      graphics.fillRoundedRect(-22, 9, 44, 14, 4);
      graphics.fillStyle(0x4e342e, 0.9);
      graphics.fillCircle(-14, 16, 1.5);
      graphics.fillCircle(0, 18, 1.3);
      graphics.fillCircle(13, 15, 1.5);
      for (const cx of [-15, 0, 15]) {
        graphics.fillStyle(0x43a047, 1);
        graphics.fillCircle(cx - 5, 6, 5);
        graphics.fillCircle(cx + 5, 6, 5);
        graphics.fillStyle(0x4caf50, 1);
        graphics.fillCircle(cx, 1, 6);
        graphics.fillStyle(0x66bb6a, 0.9);
        graphics.fillCircle(cx - 2, -1.5, 2.2);
        graphics.fillStyle(0xff7043, 1);
        graphics.fillCircle(cx, 0, 2.5);
        graphics.fillStyle(0xffab91, 0.9);
        graphics.fillCircle(cx - 0.8, -0.8, 0.9);
      }
      break;
    }
    case "cat": {
      // Хвост рисует drawCatTail отдельным объектом (качается в startItemIdle).
      graphics.fillStyle(0xffa726, 1);
      graphics.fillEllipse(0, 13, 32, 26);
      graphics.fillStyle(0xef6c00, 0.25);
      graphics.fillEllipse(0, 19, 28, 14);
      graphics.fillStyle(0xffc46b, 0.5);
      graphics.fillEllipse(-3, 7, 22, 10);
      graphics.fillStyle(0xf57c00, 0.6);
      graphics.fillEllipse(-12, 10, 5, 10);
      graphics.fillEllipse(12, 10, 5, 10);
      graphics.fillStyle(0xffe0b2, 1);
      graphics.fillEllipse(-8, 24, 10, 6);
      graphics.fillEllipse(8, 24, 10, 6);
      graphics.fillStyle(0xffa726, 1);
      graphics.fillTriangle(-12, -17, -2, -21, -10, -31);
      graphics.fillTriangle(12, -17, 2, -21, 10, -31);
      graphics.fillCircle(0, -10, 13);
      graphics.fillStyle(0xffc46b, 0.4);
      graphics.fillEllipse(-4, -15, 12, 6);
      graphics.fillStyle(0xff8a80, 1);
      graphics.fillTriangle(-10, -19, -5, -21, -9, -26);
      graphics.fillTriangle(10, -19, 5, -21, 9, -26);
      graphics.fillStyle(0xffe0b2, 1);
      graphics.fillEllipse(0, -5, 12, 8);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-5, -12, 1.8);
      graphics.fillCircle(5, -12, 1.8);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillCircle(-5.6, -12.6, 0.6);
      graphics.fillCircle(4.4, -12.6, 0.6);
      graphics.fillStyle(0xe57373, 1);
      graphics.fillTriangle(-2, -8, 2, -8, 0, -5);
      graphics.lineStyle(1, 0xffe0b2, 0.8);
      graphics.beginPath();
      graphics.moveTo(-6, -6);
      graphics.lineTo(-14, -7.5);
      graphics.moveTo(-6, -4.5);
      graphics.lineTo(-14, -3.5);
      graphics.moveTo(6, -6);
      graphics.lineTo(14, -7.5);
      graphics.moveTo(6, -4.5);
      graphics.lineTo(14, -3.5);
      graphics.strokePath();
      break;
    }
    case "dog": {
      // Хвост рисует drawDogTail отдельным объектом (виляет в startItemIdle).
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillEllipse(0, 13, 30, 26);
      graphics.fillStyle(0x6d4c41, 0.3);
      graphics.fillEllipse(0, 19, 26, 13);
      graphics.fillStyle(0xa1887f, 0.4);
      graphics.fillEllipse(-3, 7, 20, 9);
      graphics.fillStyle(0xd7ccc8, 1);
      graphics.fillEllipse(0, 15, 14, 18);
      graphics.fillEllipse(-8, 24, 10, 6);
      graphics.fillEllipse(8, 24, 10, 6);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillEllipse(-12, -10, 9, 18);
      graphics.fillEllipse(12, -10, 9, 18);
      graphics.fillStyle(0x5d4037, 0.6);
      graphics.fillEllipse(12, -8, 5, 12);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillCircle(0, -12, 13);
      graphics.fillStyle(0xa1887f, 0.4);
      graphics.fillEllipse(-4, -17, 12, 6);
      graphics.fillStyle(0xd7ccc8, 1);
      graphics.fillEllipse(0, -6, 15, 10);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillEllipse(0, -9, 7, 5);
      graphics.fillCircle(-5, -15, 1.8);
      graphics.fillCircle(5, -15, 1.8);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillCircle(-5.6, -15.6, 0.6);
      graphics.fillCircle(4.4, -15.6, 0.6);
      graphics.fillStyle(0xef9a9a, 1);
      graphics.fillEllipse(0, -1.5, 4, 3);
      break;
    }
    case "hut": {
      graphics.fillStyle(0xbcaaa4, 1);
      graphics.fillRect(-20, -2, 40, 30);
      graphics.fillStyle(0xa29088, 0.7);
      graphics.fillRect(8, -2, 12, 30);
      graphics.lineStyle(2, 0x8d6e63, 1);
      for (let y = 6; y <= 22; y += 8) {
        graphics.beginPath();
        graphics.moveTo(-20, y);
        graphics.lineTo(20, y);
        graphics.strokePath();
      }
      graphics.lineStyle(1, 0xd7ccc8, 0.7);
      for (let y = 5; y <= 21; y += 8) {
        graphics.beginPath();
        graphics.moveTo(-20, y);
        graphics.lineTo(20, y);
        graphics.strokePath();
      }
      drawFacetedTriangle(graphics, 0, -30, -27, -2, 27, -2, 0x6d4c41);
      graphics.fillStyle(0x5d4037, 1);
      graphics.fillRoundedRect(-6, 10, 12, 18, 5);
      graphics.fillStyle(0x4e342e, 0.8);
      graphics.fillRoundedRect(0, 10, 6, 18, 3);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillCircle(11, 5, 6);
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillCircle(11, 5, 4);
      graphics.fillStyle(0xb3e5fc, 0.9);
      graphics.fillCircle(9.8, 3.8, 1.2);
      graphics.fillStyle(0x90a4ae, 1);
      graphics.fillEllipse(-11, 12, 11, 5);
      graphics.fillTriangle(-15, 12, -19, 9, -19, 15);
      graphics.fillStyle(0xb0bec5, 0.9);
      graphics.fillEllipse(-12, 10.8, 6, 2);
      break;
    }
    case "snowman": {
      // Комья снега с объёмом: тень снизу, тонкий контур для читаемости на светлом.
      graphics.fillStyle(0xffffff, 1);
      graphics.fillCircle(0, 20, 15);
      graphics.fillStyle(0xdde7f0, 0.8);
      graphics.fillEllipse(0, 26, 26, 12);
      graphics.lineStyle(1.5, 0xd7e5ee, 1);
      graphics.strokeCircle(0, 20, 15);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillCircle(0, 0, 11);
      graphics.fillStyle(0xdde7f0, 0.7);
      graphics.fillEllipse(0, 4.5, 19, 8.5);
      graphics.lineStyle(1.5, 0xd7e5ee, 1);
      graphics.strokeCircle(0, 0, 11);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillCircle(0, -16, 8.5);
      graphics.fillStyle(0xdde7f0, 0.7);
      graphics.fillEllipse(0, -13, 15, 6.5);
      graphics.lineStyle(1.5, 0xd7e5ee, 1);
      graphics.strokeCircle(0, -16, 8.5);
      graphics.lineStyle(3, 0x8d6e63, 1);
      graphics.beginPath();
      graphics.moveTo(-9, -2);
      graphics.lineTo(-21, -12);
      graphics.moveTo(9, -2);
      graphics.lineTo(21, -10);
      graphics.strokePath();
      graphics.fillStyle(0xe74c3c, 1);
      graphics.fillRect(-7, -9, 14, 4);
      graphics.fillStyle(0xc0392b, 0.7);
      graphics.fillRect(-7, -6.5, 14, 1.5);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-3, -18, 1.5);
      graphics.fillCircle(3, -18, 1.5);
      graphics.fillCircle(0, -1, 1.5);
      graphics.fillCircle(0, 5, 1.5);
      graphics.fillStyle(0xff8a3d, 1);
      graphics.fillTriangle(0, -16.5, 0, -14, 7, -15.5);
      graphics.fillStyle(0xffb74d, 0.9);
      graphics.fillTriangle(0, -16.5, 0, -15, 4, -15.8);
      break;
    }
    case "penguin": {
      graphics.fillStyle(0x37474f, 1);
      graphics.fillEllipse(0, 4, 30, 42);
      graphics.fillStyle(0x263238, 0.5);
      graphics.fillEllipse(5, 10, 20, 26);
      graphics.fillStyle(0x546e7a, 0.5);
      graphics.fillEllipse(-5, -8, 16, 12);
      graphics.fillStyle(0x37474f, 1);
      graphics.fillEllipse(-15, 8, 9, 20);
      graphics.fillEllipse(15, 8, 9, 20);
      graphics.fillStyle(0x546e7a, 0.4);
      graphics.fillEllipse(-16, 4, 4, 10);
      graphics.fillStyle(0xfafafa, 1);
      graphics.fillEllipse(0, 10, 19, 27);
      graphics.fillStyle(0xe0e7eb, 0.8);
      graphics.fillEllipse(0, 17, 15, 12);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillEllipse(-3, 4, 9, 8);
      graphics.fillStyle(0xffa726, 1);
      graphics.fillEllipse(-7, 26, 11, 5);
      graphics.fillEllipse(7, 26, 11, 5);
      graphics.fillStyle(0xffb74d, 0.9);
      graphics.fillEllipse(-8, 25, 6, 2.5);
      graphics.fillEllipse(6, 25, 6, 2.5);
      graphics.fillStyle(0xffa726, 1);
      graphics.fillTriangle(-3.5, -8, 3.5, -8, 0, -2.5);
      graphics.fillStyle(0xfb8c00, 0.7);
      graphics.fillTriangle(0, -5.5, 3.5, -8, 0, -2.5);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillCircle(-5, -13, 2.6);
      graphics.fillCircle(5, -13, 2.6);
      graphics.fillStyle(0x263238, 1);
      graphics.fillCircle(-5, -13, 1.2);
      graphics.fillCircle(5, -13, 1.2);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillCircle(-5.4, -13.4, 0.4);
      graphics.fillCircle(4.6, -13.4, 0.4);
      break;
    }
    case "walrus": {
      graphics.fillStyle(0x9c7b6c, 1);
      graphics.fillEllipse(4, 12, 46, 26);
      graphics.fillStyle(0x7d6154, 0.5);
      graphics.fillEllipse(8, 18, 38, 14);
      graphics.fillStyle(0xb09384, 0.5);
      graphics.fillEllipse(-2, 5, 28, 10);
      graphics.fillStyle(0x9c7b6c, 1);
      graphics.fillCircle(-14, -2, 13);
      graphics.fillStyle(0xb09384, 0.5);
      graphics.fillEllipse(-16, -6, 14, 7);
      graphics.fillStyle(0xb5988a, 1);
      graphics.fillEllipse(6, 16, 30, 14);
      graphics.fillStyle(0xc9b0a3, 0.8);
      graphics.fillEllipse(4, 13, 22, 8);
      graphics.fillStyle(0xb5988a, 1);
      graphics.fillEllipse(-16, 3, 15, 9);
      graphics.fillStyle(0xc9b0a3, 0.7);
      graphics.fillEllipse(-17, 1.5, 9, 4);
      graphics.fillStyle(0x8a6d5f, 1);
      graphics.fillEllipse(18, 24, 15, 7);
      graphics.fillEllipse(-2, 26, 15, 7);
      graphics.fillStyle(0x75594c, 0.7);
      graphics.fillEllipse(19, 25, 10, 4);
      graphics.fillStyle(0xfafafa, 1);
      graphics.fillRect(-21, 6, 3.5, 13);
      graphics.fillRect(-14, 6, 3.5, 11);
      graphics.fillStyle(0xe0e0e0, 0.9);
      graphics.fillRect(-18.5, 6, 1, 13);
      graphics.fillRect(-11.5, 6, 1, 11);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-18, -6, 1.8);
      graphics.fillEllipse(-16, -0.5, 5, 3.5);
      break;
    }
    case "icehut": {
      graphics.fillStyle(0xdcedf7, 1);
      graphics.beginPath();
      graphics.arc(0, 22, 26, Math.PI, Math.PI * 2);
      graphics.closePath();
      graphics.fillPath();
      // объём купола: левая сторона светлее, правая теневее
      graphics.fillStyle(0xf4fafe, 0.7);
      graphics.beginPath();
      graphics.arc(0, 22, 26, Math.PI, Math.PI * 1.5);
      graphics.closePath();
      graphics.fillPath();
      graphics.fillStyle(0xb9d4e6, 0.6);
      graphics.beginPath();
      graphics.arc(0, 22, 26, Math.PI * 1.5, Math.PI * 2);
      graphics.closePath();
      graphics.fillPath();
      graphics.lineStyle(2, 0xa9cfe3, 1);
      graphics.beginPath();
      graphics.moveTo(-21, 8);
      graphics.lineTo(21, 8);
      graphics.moveTo(-13, 8);
      graphics.lineTo(-13, 22);
      graphics.moveTo(0, 8);
      graphics.lineTo(0, 22);
      graphics.moveTo(13, 8);
      graphics.lineTo(13, 22);
      graphics.moveTo(-7, -2);
      graphics.lineTo(-7, 8);
      graphics.moveTo(7, -2);
      graphics.lineTo(7, 8);
      graphics.strokePath();
      graphics.fillStyle(0x5d8aa8, 1);
      graphics.beginPath();
      graphics.arc(0, 22, 10, Math.PI, Math.PI * 2);
      graphics.closePath();
      graphics.fillPath();
      graphics.fillStyle(0xe8f4fb, 1);
      graphics.fillEllipse(0, 12.5, 22, 5);
      graphics.lineStyle(2, 0xffffff, 0.7);
      graphics.beginPath();
      graphics.arc(0, 22, 20, Math.PI * 1.15, Math.PI * 1.45);
      graphics.strokePath();
      break;
    }
    case "snowdrift": {
      graphics.fillStyle(0xc9dcec, 0.55);
      graphics.fillEllipse(0, 20, 48, 12);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillEllipse(0, 14, 44, 22);
      graphics.fillStyle(0xf4fafe, 1);
      graphics.fillEllipse(-11, 9, 22, 16);
      graphics.fillStyle(0xdcecf7, 1);
      graphics.fillEllipse(11, 15, 16, 10);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillEllipse(-13, 6, 12, 6);
      graphics.fillStyle(0xc2d8ea, 0.6);
      graphics.fillEllipse(8, 19, 20, 7);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillCircle(-6, 12, 1);
      graphics.fillCircle(10, 8, 0.8);
      break;
    }
    case "snowbush": {
      graphics.fillStyle(0x2e7d32, 1);
      graphics.fillCircle(-9, 5, 10);
      graphics.fillCircle(9, 5, 10);
      graphics.fillStyle(0x388e3c, 1);
      graphics.fillCircle(0, -3, 11);
      graphics.fillStyle(0x1b5e20, 0.5);
      graphics.fillEllipse(0, 9, 26, 8);
      graphics.fillStyle(0x4caf50, 0.6);
      graphics.fillCircle(-4, -7, 4);
      graphics.fillCircle(8, 1, 3);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillEllipse(-9, -2, 16, 8);
      graphics.fillEllipse(9, -2, 16, 8);
      graphics.fillEllipse(0, -11, 18, 9);
      graphics.fillStyle(0xe3f2fd, 0.9);
      graphics.fillEllipse(0, -8.5, 16, 4);
      graphics.fillEllipse(-9, 0.5, 13, 4);
      graphics.fillEllipse(9, 0.5, 13, 4);
      break;
    }
    case "snowtree": {
      graphics.fillStyle(0x5d4037, 1);
      graphics.fillRect(-3, 18, 6, 9);
      graphics.fillStyle(0x4e342e, 0.8);
      graphics.fillRect(0, 18, 3, 9);
      // Ярусы двухгранные: левая сторона светлее, правая теневее.
      drawFacetedTriangle(graphics, 0, -1, -17, 18, 17, 18, 0x388e3c);
      drawFacetedTriangle(graphics, 0, -12, -13, 5, 13, 5, 0x43a047);
      drawFacetedTriangle(graphics, 0, -22, -9, -7, 9, -7, 0x4caf50);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillEllipse(-12, 16, 12, 6);
      graphics.fillEllipse(12, 16, 12, 6);
      graphics.fillEllipse(-8, 4, 10, 5);
      graphics.fillEllipse(8, 4, 10, 5);
      graphics.fillEllipse(0, -18, 8, 5);
      graphics.fillStyle(0xdcecf7, 0.8);
      graphics.fillEllipse(-12, 18.5, 10, 3);
      graphics.fillEllipse(12, 18.5, 10, 3);
      break;
    }
    case "campfire": {
      // Тёплое свечение вокруг огня.
      graphics.fillStyle(0xffb74d, 0.18);
      graphics.fillCircle(0, 4, 26);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillEllipse(0, 19, 38, 10);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillEllipse(0, 15, 32, 9);
      graphics.fillStyle(0xa1887f, 0.8);
      graphics.fillEllipse(-4, 13.5, 18, 3);
      graphics.fillStyle(0xff7043, 1);
      graphics.fillTriangle(0, -16, -11, 14, 11, 14);
      graphics.fillStyle(0xffa726, 1);
      graphics.fillTriangle(0, -7, -7, 14, 7, 14);
      graphics.fillStyle(0xffd23f, 1);
      graphics.fillTriangle(0, 1, -4, 14, 4, 14);
      graphics.fillStyle(0xfff59d, 0.9);
      graphics.fillTriangle(0, 6, -2, 14, 2, 14);
      graphics.fillStyle(0xffd23f, 0.9);
      graphics.fillCircle(-8, -12, 1.2);
      graphics.fillCircle(9, -8, 1);
      break;
    }
    case "polarbear": {
      graphics.fillStyle(0xc9dcec, 0.55);
      graphics.fillEllipse(0, 22, 38, 10);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillEllipse(0, 11, 34, 26);
      graphics.fillStyle(0xdde7f0, 0.7);
      graphics.fillEllipse(2, 17, 26, 12);
      graphics.fillStyle(0xf4f9fd, 0.9);
      graphics.fillEllipse(-4, 5, 18, 8);
      graphics.fillStyle(0xeceff1, 1);
      graphics.fillCircle(-8, -14, 5);
      graphics.fillCircle(8, -14, 5);
      graphics.fillStyle(0xd7dee2, 0.8);
      graphics.fillCircle(-8, -14, 2.2);
      graphics.fillCircle(8, -14, 2.2);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillCircle(0, -6, 12);
      graphics.fillStyle(0xf4f9fd, 0.9);
      graphics.fillEllipse(-3, -10, 12, 6);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-4.5, -8, 1.8);
      graphics.fillCircle(4.5, -8, 1.8);
      graphics.fillStyle(0xeceff1, 1);
      graphics.fillEllipse(0, -2, 9, 7);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(0, -3.5, 1.7);
      break;
    }
    case "rink": {
      graphics.fillStyle(0xe1f5fe, 1);
      graphics.fillEllipse(0, 10, 50, 26);
      graphics.fillStyle(0xb3e5fc, 0.5);
      graphics.fillEllipse(0, 15, 44, 12);
      graphics.fillStyle(0xffffff, 0.6);
      graphics.fillEllipse(-6, 4, 30, 10);
      graphics.lineStyle(3, 0x81d4fa, 1);
      graphics.strokeEllipse(0, 10, 50, 26);
      graphics.lineStyle(2, 0xb3e5fc, 1);
      graphics.strokeEllipse(0, 10, 36, 17);
      graphics.lineStyle(2, 0xffffff, 1);
      graphics.beginPath();
      graphics.moveTo(-12, 8);
      graphics.lineTo(-4, 6);
      graphics.moveTo(2, 12);
      graphics.lineTo(10, 10);
      graphics.moveTo(-6, 13);
      graphics.lineTo(0, 11.5);
      graphics.strokePath();
      break;
    }
    case "owl": {
      // Тело; голову рисует drawOwlHead отдельным объектом — она поворачивается (idle-анимация).
      graphics.fillStyle(0xc9dcec, 0.55);
      graphics.fillEllipse(0, 22, 30, 8);
      graphics.fillStyle(0xeceff1, 1);
      graphics.fillEllipse(0, 9, 27, 28);
      graphics.fillStyle(0xd4dde2, 0.7);
      graphics.fillEllipse(0, 16, 22, 12);
      graphics.fillStyle(0xcfd8dc, 1);
      graphics.fillEllipse(-11, 10, 10, 19);
      graphics.fillEllipse(11, 10, 10, 19);
      graphics.fillStyle(0xb0bec5, 0.7);
      graphics.fillEllipse(-12.5, 12, 5, 12);
      graphics.fillEllipse(9.5, 12, 5, 12);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillEllipse(0, 14, 12, 10);
      graphics.fillStyle(0xeef3f5, 0.9);
      graphics.fillEllipse(0, 17, 9, 5);
      graphics.lineStyle(1, 0xcfd8dc, 0.8);
      graphics.beginPath();
      graphics.arc(-3, 12.5, 2.5, 0, Math.PI);
      graphics.moveTo(5.5, 12.5);
      graphics.arc(3, 12.5, 2.5, 0, Math.PI);
      graphics.strokePath();
      break;
    }
    case "snowmountain": {
      graphics.fillStyle(0x90a4ae, 1);
      graphics.fillTriangle(-23, 22, 23, 22, 0, -20);
      // Склоны: левый светлый, правый теневой.
      graphics.fillStyle(0xb0bec5, 0.6);
      graphics.fillTriangle(0, -20, -23, 22, 0, 22);
      graphics.fillStyle(0x78909c, 0.6);
      graphics.fillTriangle(0, -20, 23, 22, 0, 22);
      graphics.fillStyle(0xffffff, 1);
      graphics.fillPoints(
        [
          new Phaser.Geom.Point(0, -20),
          new Phaser.Geom.Point(-8, -6),
          new Phaser.Geom.Point(-3, -9),
          new Phaser.Geom.Point(0, -4),
          new Phaser.Geom.Point(3, -9),
          new Phaser.Geom.Point(8, -6),
        ],
        true,
      );
      graphics.fillStyle(0xe3f2fd, 0.9);
      graphics.fillEllipse(0, -5, 10, 3);
      graphics.fillStyle(0xb0bec5, 1);
      graphics.fillEllipse(-14, 22, 18, 8);
      graphics.fillEllipse(15, 22, 16, 7);
      graphics.fillStyle(0x90a4ae, 0.8);
      graphics.fillEllipse(-14, 24, 14, 4);
      graphics.fillEllipse(15, 24, 12, 3.5);
      graphics.fillStyle(0x78909c, 0.8);
      graphics.fillCircle(-16, 21, 1);
      graphics.fillCircle(13, 21.5, 0.9);
      break;
    }
    case "yeti": {
      graphics.fillStyle(0xc9dcec, 0.55);
      graphics.fillEllipse(0, 23, 34, 9);
      graphics.fillStyle(0xf5f5f5, 1);
      graphics.fillEllipse(-16, 2, 10, 20);
      graphics.fillEllipse(16, 2, 10, 20);
      graphics.fillStyle(0xdedede, 0.8);
      graphics.fillEllipse(-17.5, 4, 5, 13);
      graphics.fillEllipse(14.5, 4, 5, 13);
      graphics.fillStyle(0xfafafa, 1);
      graphics.fillEllipse(0, 10, 28, 26);
      graphics.fillStyle(0xe4e9ec, 0.8);
      graphics.fillEllipse(1, 16, 22, 12);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillEllipse(-4, 4, 14, 8);
      graphics.fillStyle(0xfafafa, 1);
      graphics.fillCircle(0, -10, 12);
      graphics.fillStyle(0xe4e9ec, 0.7);
      graphics.fillEllipse(0, -5, 18, 8);
      graphics.fillStyle(0xcfd8dc, 1);
      graphics.fillEllipse(0, -8, 16, 13);
      graphics.fillStyle(0xb9c4c9, 0.6);
      graphics.fillEllipse(0, -5, 13, 7);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-3.5, -10, 1.7);
      graphics.fillCircle(3.5, -10, 1.7);
      graphics.fillStyle(0x90a4ae, 1);
      graphics.fillEllipse(0, -4, 6, 4);
      graphics.fillStyle(0xf5f5f5, 1);
      graphics.fillEllipse(-7, 22, 10, 6);
      graphics.fillEllipse(7, 22, 10, 6);
      graphics.fillStyle(0xdedede, 0.8);
      graphics.fillEllipse(-7, 23.5, 7, 3);
      graphics.fillEllipse(7, 23.5, 7, 3);
      break;
    }
    case "icepalace": {
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillRect(-22, -2, 9, 26);
      graphics.fillRect(13, -2, 9, 26);
      graphics.fillStyle(0xb3e5fc, 0.8);
      graphics.fillRect(-22, -2, 3, 26);
      graphics.fillStyle(0x4fc3f7, 0.6);
      graphics.fillRect(19, -2, 3, 26);
      graphics.fillStyle(0x4fc3f7, 1);
      graphics.fillTriangle(-24, -2, -11, -2, -17.5, -12);
      graphics.fillTriangle(11, -2, 24, -2, 17.5, -12);
      graphics.fillStyle(0x81d4fa, 0.7);
      graphics.fillTriangle(-24, -2, -17.5, -12, -17.5, -2);
      graphics.fillTriangle(11, -2, 17.5, -12, 17.5, -2);
      graphics.fillStyle(0xb3e5fc, 1);
      graphics.fillRect(-15, 2, 30, 22);
      graphics.fillStyle(0xd6f2fd, 0.9);
      graphics.fillRect(-15, 2, 9, 22);
      graphics.fillStyle(0x81d4fa, 0.5);
      graphics.fillRect(6, 2, 9, 22);
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillRect(-6, -12, 12, 16);
      graphics.fillStyle(0x4fc3f7, 0.6);
      graphics.fillRect(1, -12, 5, 16);
      graphics.fillStyle(0x4fc3f7, 1);
      graphics.fillTriangle(-8, -12, 8, -12, 0, -24);
      graphics.fillStyle(0x81d4fa, 0.7);
      graphics.fillTriangle(-8, -12, 0, -24, 0, -12);
      graphics.fillStyle(0x0288d1, 1);
      graphics.fillRoundedRect(-4, 14, 8, 10, 3);
      graphics.fillStyle(0x01579b, 0.7);
      graphics.fillRoundedRect(0, 14, 4, 10, 2);
      graphics.fillStyle(0xe1f5fe, 1);
      graphics.fillRect(-11, 6, 5, 5);
      graphics.fillRect(6, 6, 5, 5);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillRect(-11, 6, 2, 2);
      graphics.fillRect(6, 6, 2, 2);
      graphics.fillCircle(0, -6, 2);
      graphics.fillStyle(0xffffff, 0.9);
      graphics.fillCircle(-19, 4, 1);
      graphics.fillCircle(18, 10, 0.9);
      graphics.fillCircle(0, -18, 1);
      break;
    }
    default: {
      graphics.fillStyle(0xb0bec5, 1);
      graphics.fillCircle(0, 6, 18);
      graphics.fillStyle(0x90a4ae, 0.6);
      graphics.fillEllipse(0, 13, 28, 10);
      graphics.fillStyle(0xcfd8dc, 0.7);
      graphics.fillEllipse(-5, 0, 14, 8);
      break;
    }
  }
}

/** Хвост кота: рисуется вокруг основания (0,0) — объект качается вокруг него. */
function drawCatTail(graphics: Phaser.GameObjects.Graphics): void {
  graphics.lineStyle(5, 0xffa726, 1);
  graphics.beginPath();
  graphics.moveTo(0, 0);
  graphics.lineTo(10, -5);
  graphics.lineTo(12, -15);
  graphics.strokePath();
  graphics.lineStyle(1.5, 0xffc46b, 0.9);
  graphics.beginPath();
  graphics.moveTo(1, -1.5);
  graphics.lineTo(9.5, -6);
  graphics.strokePath();
}

/** Хвост пса: рисуется вокруг основания (0,0) — объект виляет вокруг него. */
function drawDogTail(graphics: Phaser.GameObjects.Graphics): void {
  graphics.lineStyle(5, 0x8d6e63, 1);
  graphics.beginPath();
  graphics.moveTo(0, 0);
  graphics.lineTo(-9, -7);
  graphics.lineTo(-8, -16);
  graphics.strokePath();
  graphics.lineStyle(1.5, 0xa1887f, 0.9);
  graphics.beginPath();
  graphics.moveTo(-1, -1.5);
  graphics.lineTo(-8.5, -7.5);
  graphics.strokePath();
}

/** Голова полярной совы: рисуется вокруг (0,0) — объект вращается вокруг центра («поворачивает голову»). */
function drawOwlHead(graphics: Phaser.GameObjects.Graphics): void {
  graphics.fillStyle(0xcfd8dc, 1);
  graphics.fillTriangle(-10, -4, -5, -9, -8, -13);
  graphics.fillTriangle(10, -4, 5, -9, 8, -13);
  graphics.fillStyle(0xb0bec5, 0.7);
  graphics.fillTriangle(10, -4, 5, -9, 8, -13);
  graphics.fillStyle(0xfafafa, 1);
  graphics.fillCircle(0, 0, 11);
  graphics.fillStyle(0xe8edf0, 0.8);
  graphics.fillEllipse(0, 5, 16, 7);
  graphics.fillStyle(0xffffff, 1);
  graphics.fillCircle(-4.5, -1, 4.2);
  graphics.fillCircle(4.5, -1, 4.2);
  graphics.fillStyle(0x33261a, 1);
  graphics.fillCircle(-4.5, -1, 1.9);
  graphics.fillCircle(4.5, -1, 1.9);
  graphics.fillStyle(0xffffff, 0.9);
  graphics.fillCircle(-5.1, -1.6, 0.6);
  graphics.fillCircle(3.9, -1.6, 0.6);
  graphics.fillStyle(0xffa726, 1);
  graphics.fillTriangle(-2, 4, 2, 4, 0, 8);
  graphics.fillStyle(0xfb8c00, 0.8);
  graphics.fillTriangle(0, 4, 2, 4, 0, 8);
}

function drawSeaLife(art: Phaser.GameObjects.Graphics, type: string): void {
  switch (type) {
    case "fish": {
      art.fillStyle(0xff8a3d, 1);
      art.fillEllipse(0, 0, 22, 12);
      art.fillTriangle(-10, 0, -19, -7, -19, 7);
      art.fillStyle(0xe56717, 0.6);
      art.fillEllipse(0, -3, 18, 4);
      art.fillStyle(0xffb27a, 0.9);
      art.fillEllipse(1, 2.5, 14, 5);
      art.fillStyle(0x33261a, 1);
      art.fillCircle(6, -2, 1.8);
      art.fillStyle(0xffffff, 0.9);
      art.fillCircle(5.5, -2.6, 0.6);
      break;
    }
    case "dolphin": {
      art.fillStyle(0x7fa8c9, 1);
      art.fillEllipse(0, 0, 34, 13);
      art.fillTriangle(-16, 0, -25, -8, -23, 4);
      art.fillTriangle(-2, -5, 7, -5, 2, -13);
      art.fillTriangle(16, -2, 24, 1, 16, 3);
      art.fillStyle(0x5c87a8, 0.7);
      art.fillEllipse(-1, -3, 28, 5);
      art.fillStyle(0xd9e8f5, 1);
      art.fillEllipse(3, 3, 20, 6);
      art.fillStyle(0x33261a, 1);
      art.fillCircle(11, -1.5, 1.2);
      break;
    }
    case "sailboat": {
      art.fillStyle(0x6d4c41, 1);
      art.beginPath();
      art.moveTo(-18, 0);
      art.lineTo(18, 0);
      art.lineTo(11, 8);
      art.lineTo(-11, 8);
      art.closePath();
      art.fillPath();
      art.fillStyle(0x8d6e63, 1);
      art.beginPath();
      art.moveTo(-18, 0);
      art.lineTo(18, 0);
      art.lineTo(14, 4);
      art.lineTo(-14, 4);
      art.closePath();
      art.fillPath();
      art.fillStyle(0x6d4c41, 1);
      art.fillRect(-1, -24, 2, 24);
      art.fillStyle(0xfafafa, 1);
      art.fillTriangle(2, -23, 2, -2, 16, -4);
      art.fillStyle(0xe8edf0, 0.9);
      art.fillTriangle(2, -8, 2, -2, 10, -3.5);
      break;
    }
    case "boat": {
      // Ватерлиния: тень на воде под корпусом.
      art.fillStyle(0x1e3a4c, 0.3);
      art.fillEllipse(0, 9, 36, 7);
      art.fillStyle(0x5d4037, 1);
      art.beginPath();
      art.moveTo(-16, 0);
      art.lineTo(16, 0);
      art.lineTo(10, 7);
      art.lineTo(-10, 7);
      art.closePath();
      art.fillPath();
      art.fillStyle(0x795548, 1);
      art.beginPath();
      art.moveTo(-16, 0);
      art.lineTo(16, 0);
      art.lineTo(13, 3.5);
      art.lineTo(-13, 3.5);
      art.closePath();
      art.fillPath();
      art.fillStyle(0xeceff1, 1);
      art.fillRect(-6, -8, 12, 8);
      art.fillStyle(0xcfd8dc, 0.9);
      art.fillRect(-6, -3, 12, 3);
      art.fillStyle(0x8d6e63, 1);
      art.fillRect(7, -11, 3, 4);
      break;
    }
    case "ship": {
      art.fillStyle(0x455a64, 1);
      art.beginPath();
      art.moveTo(-30, 0);
      art.lineTo(30, 0);
      art.lineTo(23, 9);
      art.lineTo(-23, 9);
      art.closePath();
      art.fillPath();
      art.fillStyle(0x37474f, 0.9);
      art.beginPath();
      art.moveTo(-27, 4.5);
      art.lineTo(27, 4.5);
      art.lineTo(23, 9);
      art.lineTo(-23, 9);
      art.closePath();
      art.fillPath();
      art.fillStyle(0xcfd8dc, 1);
      art.fillRect(-24, -7, 48, 7);
      art.fillStyle(0xb0bec5, 0.9);
      art.fillRect(-24, -3, 48, 3);
      art.fillStyle(0x81d4fa, 1);
      for (let i = -20; i <= 16; i += 9) {
        art.fillRect(i, -5, 5, 3);
      }
      art.fillStyle(0xffffff, 0.8);
      for (let i = -20; i <= 16; i += 9) {
        art.fillRect(i, -5, 2, 1.5);
      }
      art.fillStyle(0xef5350, 1);
      art.fillRect(12, -15, 6, 8);
      art.fillStyle(0xc62828, 0.8);
      art.fillRect(15, -15, 3, 8);
      break;
    }
  }
}

function drawHeroLeg(graphics: Phaser.GameObjects.Graphics, shortsColor: number): void {
  graphics.fillStyle(shortsColor, 1);
  graphics.fillRoundedRect(-2.5, 0, 5, 12, 2);
  graphics.fillStyle(darken(shortsColor, 0.3), 0.6);
  graphics.fillRoundedRect(0.5, 1, 2, 10, 1);
}

function drawHeroBody(graphics: Phaser.GameObjects.Graphics, variant: HeroVariant): void {
  // Футболка с объёмом: тень справа, блик сверху-слева.
  graphics.fillStyle(variant.shirt, 1);
  graphics.fillRoundedRect(-9, -14, 18, 21, 6);
  graphics.fillStyle(darken(variant.shirt, 0.3), 0.45);
  graphics.fillRoundedRect(1, -13, 8, 19, 4);
  graphics.fillStyle(lighten(variant.shirt, 0.35), 0.4);
  graphics.fillRoundedRect(-8, -13, 7, 8, 3);
  graphics.fillStyle(variant.skin, 1);
  graphics.fillRoundedRect(-13.5, -12, 4.5, 13, 2);
  graphics.fillRoundedRect(9, -12, 4.5, 13, 2);
  graphics.fillStyle(darken(variant.skin, 0.25), 0.5);
  graphics.fillRoundedRect(11, -11, 2.5, 11, 1);
  graphics.fillStyle(variant.skin, 1);
  graphics.fillCircle(0, -24, 10);
  graphics.fillStyle(variant.hair, 1);
  graphics.fillEllipse(0, -29, 20, 12);
  graphics.fillStyle(lighten(variant.hair, 0.25), 0.5);
  graphics.fillEllipse(-3, -31, 10, 5);
  if (variant.hat === "santa") {
    // Шапка Санты: красный колпак, белый мех и помпон (вместо обычной кепки).
    graphics.fillStyle(0xe53935, 1);
    graphics.fillTriangle(-9.5, -30, 9.5, -30, 2, -45);
    graphics.fillStyle(0xc62828, 0.5);
    graphics.fillTriangle(2, -45, 9.5, -30, 2, -30);
    graphics.fillStyle(0xffffff, 1);
    graphics.fillRect(-10.5, -32.5, 21, 4);
    graphics.fillCircle(3.5, -44, 3.5);
    graphics.fillStyle(0xe8edf0, 0.9);
    graphics.fillCircle(4.5, -43, 1.2);
  } else {
    graphics.fillStyle(variant.accent, 1);
    graphics.fillEllipse(0, -32, 21, 11);
    graphics.fillRect(-10.5, -30, 21, 3);
    graphics.fillStyle(lighten(variant.accent, 0.3), 0.5);
    graphics.fillEllipse(-3, -34, 10, 4);
  }
  graphics.fillStyle(0x33261a, 1);
  graphics.fillCircle(-3.5, -24, 1.4);
  graphics.fillCircle(3.5, -24, 1.4);
  graphics.fillStyle(0xffffff, 0.9);
  graphics.fillCircle(-3.9, -24.4, 0.5);
  graphics.fillCircle(3.1, -24.4, 0.5);
  graphics.fillStyle(0xff8a80, 0.4);
  graphics.fillCircle(-6, -21, 1.6);
  graphics.fillCircle(6, -21, 1.6);
  graphics.lineStyle(1.6, 0x33261a, 1);
  graphics.beginPath();
  graphics.arc(0, -21.5, 3.4, 0.15 * Math.PI, 0.85 * Math.PI);
  graphics.strokePath();
}

export function createIsland(
  mount: HTMLElement,
  onSlotTap: (slot: number) => void,
  themeName?: string,
  readOnly = false,
  extra: IslandExtraOptions = {},
): IslandHandle {
  const state: IslandState = { items: [], selectedItemId: null };
  const theme = islandTheme(themeName);
  const scene = new IslandScene(onSlotTap, state, theme, readOnly, extra);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    backgroundColor: theme.seaColor,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: mount.clientWidth || 900,
      height: mount.clientHeight || 560,
    },
    scene,
  });

  return {
    sync(items, selectedItemId) {
      state.items = items;
      state.selectedItemId = selectedItemId;
      const island = game.scene.getScene("island") as IslandScene | undefined;
      if (island && island.sys.isActive()) {
        island.applyState(items, selectedItemId);
      }
    },
    playVoyage(direction, onDone) {
      const island = game.scene.getScene("island") as IslandScene | undefined;
      if (island && island.sys.isActive()) {
        island.playVoyage(direction, onDone);
      } else {
        onDone();
      }
    },
    destroy() {
      game.destroy(true);
    },
  };
}