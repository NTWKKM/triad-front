import Phaser from 'phaser';
import { getRelicById, type RaceId, type UnitSide, type UnitState, type UnitType } from '@triad-front/shared';

export interface SpriteTextureMap {
  [key: string]: string | undefined;
}

export const UNIT_SPRITE_TYPES: readonly UnitType[] = [
  'melee',
  'ranged',
  'tank',
  'siege',
  'paladin',
  'broodmother',
  'broodling',
  'titan',
  'boss',
] as const;

export const RACE_VARIANT_SPRITE_IDS: readonly string[] = [
  'swarm_melee',
  'swarm_ranged',
  'swarm_tank',
  'swarm_siege',
  'mech_melee',
  'mech_ranged',
  'mech_tank',
  'mech_siege',
] as const;

export const ALL_UNIT_SPRITE_IDS: readonly string[] = [
  ...UNIT_SPRITE_TYPES,
  ...RACE_VARIANT_SPRITE_IDS,
];

const CORE_RACIAL_TYPES = new Set<UnitType>(['melee', 'ranged', 'tank', 'siege']);

export function resolveUnitSpriteId(unitType: UnitType, race?: RaceId): string {
  if ((race === 'swarm' || race === 'mech') && CORE_RACIAL_TYPES.has(unitType)) {
    return `${race}_${unitType}`;
  }
  return unitType;
}

export function unitTextureKey(spriteId: string): string {
  return `unit_${spriteId}`;
}

export function unitAnimKey(spriteId: string, side: UnitSide, action: 'walk' | 'attack'): string {
  const resolvedSide: UnitSide = spriteId === 'boss' ? side : side === 'neutral' ? 'left' : side;
  return `${spriteId}_${resolvedSide}_${action}`;
}

/**
 * Animated Fire Emblem pixel-art unit visual wrapper.
 * Renders a 64x64 spritesheet Phaser.Sprite (walk + attack frames per team row),
 * with Awakened aura, Shield bubble, HP/Shield bars, and hit-flash support.
 */
export class EntityVisual {
  public readonly container: Phaser.GameObjects.Container;
  private readonly auraGraphics: Phaser.GameObjects.Graphics;
  private readonly shieldGraphics: Phaser.GameObjects.Graphics;
  private readonly sprite: Phaser.GameObjects.Sprite | null;
  private readonly fallbackGraphics: Phaser.GameObjects.Graphics | null;
  private readonly hpBarBg: Phaser.GameObjects.Rectangle;
  private readonly hpBarFill: Phaser.GameObjects.Rectangle;
  private readonly shieldBarFill: Phaser.GameObjects.Rectangle;
  private readonly hpBarWidth: number;
  private side: UnitSide;
  private readonly unitType: UnitType;
  private readonly spriteId: string;
  private readonly pixelRadius: number;
  private readonly awakened: boolean;
  private readonly isBoss: boolean;
  private readonly starLevel: 1 | 2 | 3;
  private readonly relics: string[];
  private readonly badgeGraphics: Phaser.GameObjects.Graphics;
  private lastShieldPositive = false;
  private isAttacking = false;

  constructor(
    scene: Phaser.Scene,
    unit: UnitState,
    px: number,
    py: number,
    pixelRadius: number,
    textureMap: SpriteTextureMap = {},
    race?: RaceId
  ) {
    this.side = unit.side;
    this.unitType = unit.type;
    this.spriteId = resolveUnitSpriteId(unit.type, race);
    this.pixelRadius = pixelRadius;
    this.awakened = unit.awakened;
    this.isBoss = unit.isBoss;
    this.starLevel = unit.starLevel ?? 1;
    this.relics = unit.relics ?? [];
    this.hpBarWidth = unit.isBoss ? Math.max(54, pixelRadius * 2.6) : Math.max(24, pixelRadius * 2.2);

    this.container = scene.add.container(px, py);
    this.auraGraphics = scene.add.graphics();
    this.shieldGraphics = scene.add.graphics();
    this.badgeGraphics = scene.add.graphics();
    this.container.add(this.auraGraphics);
    this.drawAura();

    const preferredKey =
      textureMap[`${unit.side}_${this.spriteId}`] ??
      textureMap[this.spriteId] ??
      unitTextureKey(this.spriteId);
    const textureKey = scene.textures.exists(preferredKey)
      ? preferredKey
      : unitTextureKey(unit.type);

    if (textureKey && scene.textures.exists(textureKey)) {
      const sprite = scene.add.sprite(0, -pixelRadius * 0.16, textureKey, 0);
      const displaySize = unit.isBoss
        ? Math.max(84, pixelRadius * 3.5)
        : unit.type === 'broodling'
          ? Math.max(36, pixelRadius * 3.2)
          : Math.max(52, pixelRadius * 3.35);
      sprite.setDisplaySize(displaySize, displaySize);
      sprite.setOrigin(0.5, 0.58);
      sprite.setFlipX(unit.side === 'right');
      sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, (anim: Phaser.Animations.Animation) => {
        if (anim.key.endsWith('_attack') && sprite.active) {
          this.isAttacking = false;
          this.playWalk();
        }
      });
      this.sprite = sprite;
      this.fallbackGraphics = null;
      this.container.add(sprite);
      this.playWalk();
    } else {
      this.sprite = null;
      this.fallbackGraphics = scene.add.graphics();
      this.container.add(this.fallbackGraphics);
      this.drawFallback(false);
    }

    this.container.add(this.shieldGraphics);

    const barH = unit.isBoss ? 6 : 4;
    const barY = -pixelRadius - (unit.isBoss ? 18 : 12);
    this.hpBarBg = scene.add.rectangle(0, barY, this.hpBarWidth, barH, 0x141218, 0.92);
    this.hpBarFill = scene.add.rectangle(
      -this.hpBarWidth / 2,
      barY,
      this.hpBarWidth,
      barH,
      this.getBarColor(),
      1
    );
    this.hpBarFill.setOrigin(0, 0.5);
    this.shieldBarFill = scene.add.rectangle(
      -this.hpBarWidth / 2,
      barY - barH,
      0,
      3,
      0x8ecae6,
      0.95
    );
    this.shieldBarFill.setOrigin(0, 0.5);
    this.shieldBarFill.setVisible(false);
    this.container.add([this.hpBarBg, this.hpBarFill, this.shieldBarFill, this.badgeGraphics]);
    this.drawBadges(barY);
  }

  private getBarColor(): number {
    if (this.side === 'neutral') return 0xd4a648;
    return this.side === 'left' ? 0x4f86f7 : 0xd94848;
  }

  private drawAura(): void {
    const g = this.auraGraphics;
    g.clear();
    const r = this.pixelRadius;
    if (this.awakened) {
      g.fillStyle(0xe5b94c, 0.2);
      g.fillEllipse(0, r * 0.25, r * 3.0, r * 1.4);
      g.lineStyle(2, 0xfef08a, 0.9);
      g.strokeEllipse(0, r * 0.25, r * 2.7, r * 1.2);
    }
    if (this.unitType === 'paladin') {
      g.lineStyle(1.5, 0x3fa36c, 0.35);
      g.strokeEllipse(0, r * 0.3, r * 3.2, r * 1.4);
    }
    if (this.isBoss) {
      const auraColor = this.side === 'neutral' ? 0xd4a648 : this.side === 'left' ? 0x4f86f7 : 0xd94848;
      g.fillStyle(auraColor, 0.16);
      g.fillEllipse(0, r * 0.3, r * 3.1, r * 1.35);
    } else if (this.starLevel === 3) {
      g.fillStyle(0xfbbf24, 0.18);
      g.fillEllipse(0, r * 0.25, r * 2.9, r * 1.3);
      g.lineStyle(2, 0xfde68a, 0.85);
      g.strokeEllipse(0, r * 0.25, r * 2.6, r * 1.15);
    } else if (this.starLevel === 2) {
      g.lineStyle(1.4, 0xcbd5e1, 0.55);
      g.strokeEllipse(0, r * 0.25, r * 2.35, r * 1.0);
    }
  }

  private drawBadges(barY: number): void {
    const g = this.badgeGraphics;
    g.clear();
    if (this.starLevel >= 2) {
      const color = this.starLevel === 3 ? 0xfbbf24 : 0xe2e8f0;
      const stroke = 0x141218;
      const spacing = 7;
      const startX = -((this.starLevel - 1) * spacing) / 2;
      const sy = barY - 7;
      for (let i = 0; i < this.starLevel; i++) {
        const cx = startX + i * spacing;
        g.fillStyle(color, 1);
        g.lineStyle(1, stroke, 0.9);
        g.beginPath();
        g.moveTo(cx, sy - 3);
        g.lineTo(cx + 3, sy);
        g.lineTo(cx, sy + 3);
        g.lineTo(cx - 3, sy);
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
    }
    if (this.relics.length > 0) {
      const spacing = 6;
      const startX = -((this.relics.length - 1) * spacing) / 2;
      const ry = barY + 6;
      for (let i = 0; i < this.relics.length; i++) {
        const relic = getRelicById(this.relics[i]!);
        const cx = startX + i * spacing;
        g.fillStyle(relic?.colorHex ?? 0xfbbf24, 1);
        g.lineStyle(1, 0x141218, 0.95);
        g.fillCircle(cx, ry, 2.5);
        g.strokeCircle(cx, ry, 2.5);
      }
    }
  }

  private drawFallback(flash: boolean): void {
    if (!this.fallbackGraphics) return;
    const g = this.fallbackGraphics;
    g.clear();
    const r = this.pixelRadius;
    const fill = flash ? 0xffffff : this.getBarColor();
    g.fillStyle(fill, 1);
    g.lineStyle(2, 0x141218, 1);
    g.fillRoundedRect(-r, -r, r * 2, r * 2, 4);
    g.strokeRoundedRect(-r, -r, r * 2, r * 2, 4);
  }

  private drawShieldOverlay(active: boolean): void {
    this.shieldGraphics.clear();
    if (!active) return;
    this.shieldGraphics.lineStyle(2, 0x8ecae6, 0.9);
    this.shieldGraphics.strokeCircle(0, -2, this.pixelRadius * 1.35);
    this.shieldGraphics.fillStyle(0x4f86f7, 0.14);
    this.shieldGraphics.fillCircle(0, -2, this.pixelRadius * 1.35);
  }

  private playWalk(): void {
    if (!this.sprite) return;
    const key = unitAnimKey(this.spriteId, this.side, 'walk');
    const anim = this.sprite.anims.animationManager.get(key);
    if (anim && anim.frames.length > 0) {
      this.sprite.play(key, true);
    }
  }

  public playAttack(): void {
    if (!this.sprite || !this.sprite.active || this.isAttacking) return;
    const key = unitAnimKey(this.spriteId, this.side, 'attack');
    const anim = this.sprite.anims.animationManager.get(key);
    if (anim && anim.frames.length > 0) {
      this.isAttacking = true;
      this.sprite.play(key, true);
    }
  }

  public sync(
    px: number,
    py: number,
    hp: number,
    maxHp: number,
    shield = 0,
    side?: UnitSide
  ): void {
    if (side && side !== this.side) {
      this.side = side;
      this.hpBarFill.fillColor = this.getBarColor();
      this.drawAura();
      if (this.sprite) {
        this.sprite.setFlipX(side === 'right');
        this.isAttacking = false;
        this.playWalk();
      } else {
        this.drawFallback(false);
      }
    }

    this.container.setPosition(px, py);
    this.container.setDepth(py);
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    this.hpBarFill.width = this.hpBarWidth * ratio;
    const showHp = this.isBoss || ratio < 0.999 || shield > 0;
    this.hpBarBg.setVisible(showHp);
    this.hpBarFill.setVisible(showHp);

    const hasShield = shield > 0;
    if (hasShield !== this.lastShieldPositive) {
      this.lastShieldPositive = hasShield;
      this.drawShieldOverlay(hasShield);
    }
    if (hasShield) {
      const shieldRatio = Math.max(0, Math.min(1, shield / maxHp));
      this.shieldBarFill.width = this.hpBarWidth * shieldRatio;
      this.shieldBarFill.setVisible(true);
    } else {
      this.shieldBarFill.setVisible(false);
    }
  }

  public flashHit(scene: Phaser.Scene): void {
    if (this.sprite && this.sprite.active) {
      this.sprite.setTintFill(0xffffff);
      scene.time.delayedCall(75, () => {
        if (this.sprite && this.sprite.active) {
          this.sprite.clearTint();
        }
      });
    } else {
      this.drawFallback(true);
      scene.time.delayedCall(75, () => {
        if (this.container.active) {
          this.drawFallback(false);
        }
      });
    }
  }

  public destroy(): void {
    this.container.destroy();
  }
}
