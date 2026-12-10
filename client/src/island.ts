import Phaser from "phaser";
import type { ChildItem } from "./api";

export interface IslandHandle {
  sync(items: ChildItem[], selectedItemId: number | null): void;
  destroy(): void;
}

interface SlotFraction {
  slot: number;
  fx: number;
  fy: number;
}

interface IslandTheme {
  slots: SlotFraction[];
}

const ISLAND_THEMES: Record<string, IslandTheme> = {
  tropical: {
    slots: [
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
    ],
  },
};

const DEFAULT_THEME = "tropical";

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

class IslandScene extends Phaser.Scene {
  private onSlotTap: (slot: number) => void;
  private state: IslandState;
  private theme: IslandTheme;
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

  constructor(onSlotTap: (slot: number) => void, state: IslandState, theme: IslandTheme) {
    super({ key: "island" });
    this.onSlotTap = onSlotTap;
    this.state = state;
    this.theme = theme;
  }

  create(): void {
    this.bg = this.add.container(0, 0);
    this.createSlots();
    this.relayout();
    this.scale.on("resize", this.relayout, this);
    this.time.delayedCall(Phaser.Math.Between(8000, 20000), () => this.spawnSeaLife());
    this.time.delayedCall(Phaser.Math.Between(12000, 25000), () => this.spawnSeagulls());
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
      const zone = this.add.zone(0, 0, 80, 92).setInteractive({ useHandCursor: true });
      const slotObject: SlotObject = { container, zone, fraction };
      zone.on("pointerdown", () => {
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
    });
    this.rebuild(true);
  }

  private slotPosition(fraction: SlotFraction, w: number, h: number): { x: number; y: number } {
    return {
      x: w / 2 + w * 0.44 * fraction.fx,
      y: h * 0.5 + h * 0.42 * fraction.fy,
    };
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

    const nextOccupants = new Map<number, number>();
    this.state.items.forEach((item) => {
      if (item.slot !== null) nextOccupants.set(item.slot, item.id);
    });

    const s = this.itemScale;
    for (const slotObject of this.slots) {
      slotObject.container.removeAll(true);
      const occupant = this.state.items.find((item) => item.slot === slotObject.fraction.slot);

      if (occupant) {
        if (this.state.selectedItemId === occupant.id) {
          const ring = this.add.graphics();
          ring.lineStyle(4, 0xff9f43, 0.95);
          ring.strokeCircle(0, 4 * s, 34 * s);
          slotObject.container.add(ring);
        }
        const item = this.add.graphics();
        drawItem(item, occupant.kind);
        slotObject.container.add(item);
        const isNew =
          !this.firstBuild &&
          (!this.previousOccupants.has(slotObject.fraction.slot) ||
            this.previousOccupants.get(slotObject.fraction.slot) !== occupant.id);
        if (isNew) {
          item.setScale(0);
          this.animated.push(item);
          this.tweens.add({ targets: item, scale: s, duration: 380, ease: "Back.out" });
        } else {
          item.setScale(s);
        }
      } else {
        const marker = this.add.graphics();
        marker.lineStyle(3, 0xffffff, 0.75);
        marker.strokeCircle(0, 4 * s, 22 * s);
        slotObject.container.add(marker);
        const label = this.add
          .text(0, 4 * s, String(slotObject.fraction.slot), {
            fontFamily: "system-ui, sans-serif",
            fontSize: `${Math.round(16 * s)}px`,
            color: "#ffffff",
            stroke: "#8a6d3b",
            strokeThickness: 3,
          })
          .setOrigin(0.5);
        slotObject.container.add(label);
        if (this.state.selectedItemId !== null) {
          const pulse = this.add.graphics();
          pulse.lineStyle(4, 0x2ecc71, 0.9);
          pulse.strokeCircle(0, 4 * s, 28 * s);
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
        const hover = this.add.graphics();
        hover.fillStyle(0x2ecc71, 0.25);
        hover.fillCircle(0, 4 * s, 26 * s);
        hover.lineStyle(4, 0x8effa5, 1);
        hover.strokeCircle(0, 4 * s, 26 * s);
        hover.setVisible(false);
        slotObject.container.add(hover);
        slotObject.hover = hover;
      }
    }

    this.previousOccupants = nextOccupants;
    this.firstBuild = false;
  }

  private redrawBackground(w: number, h: number): void {
    this.bgAnim.forEach((object) => this.tweens.killTweensOf(object));
    this.bgAnim = [];
    this.bg.removeAll(true);

    this.clouds.forEach((cloud) => cloud.destroy());
    this.clouds = [];
    if (this.sun) {
      this.sun.destroy();
      this.sun = undefined;
    }

    const island = this.add.graphics();
    island.fillStyle(0xffffff, 0.3);
    island.fillEllipse(w / 2, h * 0.52, w * 0.95, h * 0.91);
    island.fillStyle(0xe9d49c, 1);
    island.fillEllipse(w / 2, h * 0.515, w * 0.91, h * 0.87);
    island.fillStyle(0xf7e7b8, 1);
    island.fillEllipse(w / 2, h * 0.5, w * 0.88, h * 0.84);
    island.fillStyle(0xf0dca8, 0.9);
    island.fillEllipse(w * 0.36, h * 0.4, w * 0.2, h * 0.13);
    island.fillEllipse(w * 0.64, h * 0.62, w * 0.22, h * 0.14);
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
    sun.fillStyle(0xfff3c4, 0.5);
    sun.fillCircle(sunX, sunY, sunRadius * 1.4);
    sun.fillStyle(0xffe082, 0.95);
    sun.fillCircle(sunX, sunY, sunRadius);
    this.sun = sun;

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
    puff.fillStyle(0xffffff, alpha);
    puff.fillCircle(0, 0, 24);
    puff.fillCircle(28, -8, 18);
    puff.fillCircle(-26, -6, 16);
    puff.fillCircle(8, 8, 20);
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
}

function drawItem(graphics: Phaser.GameObjects.Graphics, kind: string): void {
  switch (kind) {
    case "flower": {
      graphics.lineStyle(4, 0x4caf50, 1);
      graphics.beginPath();
      graphics.moveTo(0, 28);
      graphics.lineTo(0, 2);
      graphics.strokePath();
      graphics.fillStyle(0x66bb6a, 1);
      graphics.fillEllipse(-9, 18, 14, 7);
      const petals = [
        { x: 0, y: -12 },
        { x: -10, y: -5 },
        { x: 10, y: -5 },
        { x: -6, y: 5 },
        { x: 6, y: 5 },
      ];
      graphics.fillStyle(0xff6b9d, 1);
      petals.forEach((petal) => graphics.fillCircle(petal.x, petal.y, 7));
      graphics.fillStyle(0xffd23f, 1);
      graphics.fillCircle(0, -2, 5);
      break;
    }
    case "stone": {
      graphics.fillStyle(0x9aa5b1, 1);
      graphics.fillEllipse(0, 16, 46, 30);
      graphics.fillStyle(0xbcc5cd, 0.8);
      graphics.fillEllipse(-7, 10, 18, 10);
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
      break;
    }
    case "bench": {
      graphics.fillStyle(0xa1887f, 1);
      graphics.fillRect(-24, -2, 48, 7);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-24, -16, 48, 6);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillRect(-20, 5, 6, 14);
      graphics.fillRect(14, 5, 6, 14);
      break;
    }
    case "hammock": {
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-27, -14, 6, 42);
      graphics.fillRect(21, -14, 6, 42);
      graphics.lineStyle(5, 0xffb74d, 1);
      graphics.beginPath();
      graphics.moveTo(-21, -4);
      graphics.lineTo(-8, 8);
      graphics.lineTo(8, 8);
      graphics.lineTo(21, -4);
      graphics.strokePath();
      break;
    }
    case "house": {
      graphics.fillStyle(0xfff3e0, 1);
      graphics.fillRect(-20, -4, 40, 32);
      graphics.fillStyle(0xef5350, 1);
      graphics.fillTriangle(-26, -4, 26, -4, 0, -30);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRect(-6, 12, 12, 16);
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillRect(-16, 2, 8, 8);
      graphics.fillRect(8, 2, 8, 8);
      break;
    }
    case "garden": {
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillRoundedRect(-27, 4, 54, 24, 6);
      graphics.fillStyle(0x5d4037, 1);
      graphics.fillRoundedRect(-22, 9, 44, 14, 4);
      for (const cx of [-15, 0, 15]) {
        graphics.fillStyle(0x43a047, 1);
        graphics.fillCircle(cx - 5, 6, 5);
        graphics.fillCircle(cx + 5, 6, 5);
        graphics.fillStyle(0x4caf50, 1);
        graphics.fillCircle(cx, 1, 6);
        graphics.fillStyle(0xff7043, 1);
        graphics.fillCircle(cx, 0, 2.5);
      }
      break;
    }
    case "cat": {
      graphics.lineStyle(5, 0xffa726, 1);
      graphics.beginPath();
      graphics.moveTo(13, 18);
      graphics.lineTo(23, 13);
      graphics.lineTo(25, 3);
      graphics.strokePath();
      graphics.fillStyle(0xffa726, 1);
      graphics.fillEllipse(0, 13, 32, 26);
      graphics.fillStyle(0xffe0b2, 1);
      graphics.fillEllipse(-8, 24, 10, 6);
      graphics.fillEllipse(8, 24, 10, 6);
      graphics.fillStyle(0xffa726, 1);
      graphics.fillTriangle(-12, -17, -2, -21, -10, -31);
      graphics.fillTriangle(12, -17, 2, -21, 10, -31);
      graphics.fillCircle(0, -10, 13);
      graphics.fillStyle(0xff8a80, 1);
      graphics.fillTriangle(-10, -19, -5, -21, -9, -26);
      graphics.fillTriangle(10, -19, 5, -21, 9, -26);
      graphics.fillStyle(0xffe0b2, 1);
      graphics.fillEllipse(0, -5, 12, 8);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillCircle(-5, -12, 1.8);
      graphics.fillCircle(5, -12, 1.8);
      graphics.fillStyle(0xe57373, 1);
      graphics.fillTriangle(-2, -8, 2, -8, 0, -5);
      break;
    }
    case "dog": {
      graphics.lineStyle(5, 0x8d6e63, 1);
      graphics.beginPath();
      graphics.moveTo(-13, 16);
      graphics.lineTo(-22, 9);
      graphics.lineTo(-21, 0);
      graphics.strokePath();
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillEllipse(0, 13, 30, 26);
      graphics.fillStyle(0xd7ccc8, 1);
      graphics.fillEllipse(0, 15, 14, 18);
      graphics.fillEllipse(-8, 24, 10, 6);
      graphics.fillEllipse(8, 24, 10, 6);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillEllipse(-12, -10, 9, 18);
      graphics.fillEllipse(12, -10, 9, 18);
      graphics.fillStyle(0x8d6e63, 1);
      graphics.fillCircle(0, -12, 13);
      graphics.fillStyle(0xd7ccc8, 1);
      graphics.fillEllipse(0, -6, 15, 10);
      graphics.fillStyle(0x33261a, 1);
      graphics.fillEllipse(0, -9, 7, 5);
      graphics.fillCircle(-5, -15, 1.8);
      graphics.fillCircle(5, -15, 1.8);
      break;
    }
    case "hut": {
      graphics.fillStyle(0xbcaaa4, 1);
      graphics.fillRect(-20, -2, 40, 30);
      graphics.lineStyle(2, 0x8d6e63, 1);
      for (let y = 6; y <= 22; y += 8) {
        graphics.beginPath();
        graphics.moveTo(-20, y);
        graphics.lineTo(20, y);
        graphics.strokePath();
      }
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillTriangle(-27, -2, 27, -2, 0, -30);
      graphics.fillStyle(0x5d4037, 1);
      graphics.fillRoundedRect(-6, 10, 12, 18, 5);
      graphics.fillStyle(0x6d4c41, 1);
      graphics.fillCircle(11, 5, 6);
      graphics.fillStyle(0x81d4fa, 1);
      graphics.fillCircle(11, 5, 4);
      graphics.fillStyle(0x90a4ae, 1);
      graphics.fillEllipse(-11, 12, 11, 5);
      graphics.fillTriangle(-15, 12, -19, 9, -19, 15);
      break;
    }
    default: {
      graphics.fillStyle(0xb0bec5, 1);
      graphics.fillCircle(0, 6, 18);
      break;
    }
  }
}

function drawSeaLife(art: Phaser.GameObjects.Graphics, type: string): void {
  switch (type) {
    case "fish": {
      art.fillStyle(0xff8a3d, 1);
      art.fillEllipse(0, 0, 22, 12);
      art.fillTriangle(-10, 0, -19, -7, -19, 7);
      art.fillStyle(0x33261a, 1);
      art.fillCircle(6, -2, 1.8);
      break;
    }
    case "dolphin": {
      art.fillStyle(0x7fa8c9, 1);
      art.fillEllipse(0, 0, 34, 13);
      art.fillTriangle(-16, 0, -25, -8, -23, 4);
      art.fillTriangle(-2, -5, 7, -5, 2, -13);
      art.fillTriangle(16, -2, 24, 1, 16, 3);
      art.fillStyle(0xd9e8f5, 1);
      art.fillEllipse(3, 3, 20, 6);
      break;
    }
    case "sailboat": {
      art.fillStyle(0x8d6e63, 1);
      art.beginPath();
      art.moveTo(-18, 0);
      art.lineTo(18, 0);
      art.lineTo(11, 8);
      art.lineTo(-11, 8);
      art.closePath();
      art.fillPath();
      art.fillStyle(0x6d4c41, 1);
      art.fillRect(-1, -24, 2, 24);
      art.fillStyle(0xfafafa, 1);
      art.fillTriangle(2, -23, 2, -2, 16, -4);
      break;
    }
    case "boat": {
      art.fillStyle(0x5d4037, 1);
      art.beginPath();
      art.moveTo(-16, 0);
      art.lineTo(16, 0);
      art.lineTo(10, 7);
      art.lineTo(-10, 7);
      art.closePath();
      art.fillPath();
      art.fillStyle(0xeceff1, 1);
      art.fillRect(-6, -8, 12, 8);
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
      art.fillStyle(0xcfd8dc, 1);
      art.fillRect(-24, -7, 48, 7);
      art.fillStyle(0x81d4fa, 1);
      for (let i = -20; i <= 16; i += 9) {
        art.fillRect(i, -5, 5, 3);
      }
      art.fillStyle(0xef5350, 1);
      art.fillRect(12, -15, 6, 8);
      break;
    }
  }
}

export function createIsland(
  mount: HTMLElement,
  onSlotTap: (slot: number) => void,
  themeName?: string,
): IslandHandle {
  const state: IslandState = { items: [], selectedItemId: null };
  const scene = new IslandScene(onSlotTap, state, islandTheme(themeName));
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: mount,
    backgroundColor: "#59c4ef",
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
    destroy() {
      game.destroy(true);
    },
  };
}