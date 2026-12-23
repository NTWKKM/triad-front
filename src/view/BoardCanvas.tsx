import React, { useEffect, useRef } from 'react';
import {
  BattleState,
  GameEvent,
  Locale,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  TileState,
  UnitState,
  Vec2i,
} from '../core/types';
import { ANCIENT_REMNANTS, BIOMES, RARITY_META } from '../data/content';
import { resolveEnemyIntentImpact } from '../core/geometry';
import { t } from '../data/locales';

export interface PreviewOverlay {
  afterState: BattleState;
  events: GameEvent[];
  targetTile: Vec2i;
  weaponDelivery: string;
}

interface BoardCanvasProps {
  state: BattleState;
  locale: Locale;
  selectedUnitId: number | null;
  activeMode: 'MOVE' | 'WEAPON';
  legalTiles: Vec2i[];
  hoveredTile: Vec2i | null;
  cursorTile: Vec2i;
  preview: PreviewOverlay | null;
  lastEvents: GameEvent[];
  eventVersion: number;
  animSpeed: number; // 1, 1.5, 2, 10 (instant)
  highContrast: boolean;
  onTileHover: (pos: Vec2i | null) => void;
  onTileClick: (pos: Vec2i) => void;
  onRightClick: () => void;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface ProjectileFx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  arc: boolean;
  color: string;
}

interface UnitAnimOffset {
  dx: number;
  dy: number;
  flash: number;
}

const PARTICLE_POOL_SIZE = 256;

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  state,
  locale,
  selectedUnitId,
  activeMode,
  legalTiles,
  hoveredTile,
  cursorTile,
  preview,
  lastEvents,
  eventVersion,
  animSpeed,
  highContrast,
  onTileHover,
  onTileClick,
  onRightClick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Store latest props in refs so RAF loop never tears down canvas
  const propsRef = useRef({
    state,
    locale,
    selectedUnitId,
    activeMode,
    legalTiles,
    hoveredTile,
    cursorTile,
    preview,
    animSpeed,
    highContrast,
    onTileHover,
    onTileClick,
    onRightClick,
  });
  propsRef.current = {
    state,
    locale,
    selectedUnitId,
    activeMode,
    legalTiles,
    hoveredTile,
    cursorTile,
    preview,
    animSpeed,
    highContrast,
    onTileHover,
    onTileClick,
    onRightClick,
  };

  // Layout metrics for isometric projection (computed dynamically from container bounds)
  const layoutRef = useRef({
    width: 1200,
    height: 700,
    originX: 600,
    originY: 120,
    tileW: 86,
    tileH: 43,
  });

  // Zero-GC pooled particle ring buffer & transient FX state
  const fxRef = useRef({
    particles: Array.from({ length: PARTICLE_POOL_SIZE }, (): Particle => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 3,
      color: '#ffffff',
      gravity: 0,
    })),
    particleCursor: 0,
    floats: [] as FloatingText[],
    projectiles: [] as ProjectileFx[],
    unitOffsets: new Map<number, UnitAnimOffset>(),
    trauma: 0,
    hitstop: 0,
  });

  const gridToScreen = (gx: number, gy: number): { x: number; y: number } => {
    const { originX, originY, tileW, tileH } = layoutRef.current;
    return {
      x: originX + (gx - gy) * (tileW * 0.5),
      y: originY + (gx + gy) * (tileH * 0.5),
    };
  };

  const screenToGrid = (sx: number, sy: number): Vec2i | null => {
    const { originX, originY, tileW, tileH } = layoutRef.current;
    const dx = sx - originX;
    const dy = sy - originY;
    const halfW = tileW * 0.5;
    const halfH = tileH * 0.5;
    const gx = Math.floor((dx / halfW + dy / halfH) * 0.5);
    const gy = Math.floor((dy / halfH - dx / halfW) * 0.5);
    if (gx >= 0 && gx < 8 && gy >= 0 && gy < 8) {
      return { x: gx, y: gy };
    }
    return null;
  };

  const spawnBurst = (x: number, y: number, count: number, color: string, speed = 110, gravity = 160) => {
    const fx = fxRef.current;
    for (let i = 0; i < count; i++) {
      const p = fx.particles[fx.particleCursor];
      fx.particleCursor = (fx.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.85) * speed;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * mag;
      p.vy = Math.sin(angle) * mag - 45;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.size = 2 + Math.random() * 3.2;
      p.color = color;
      p.gravity = gravity;
    }
  };

  // Trigger visual FX whenever new events arrive from the core resolver
  useEffect(() => {
    if (eventVersion === 0 || lastEvents.length === 0) return;
    const fx = fxRef.current;
    const speed = propsRef.current.animSpeed;
    if (speed >= 8) return; // Instant mode skips transient animations

    for (const ev of lastEvents) {
      if (ev.type === 'MOVED' || ev.type === 'PUSHED') {
        const fromS = gridToScreen(ev.from.x, ev.from.y);
        const toS = gridToScreen(ev.to.x, ev.to.y);
        fx.unitOffsets.set(ev.unitId, {
          dx: fromS.x - toS.x,
          dy: fromS.y - toS.y,
          flash: ev.type === 'PUSHED' ? 0.14 : 0,
        });
        spawnBurst(toS.x, toS.y + 8, 5, '#cbd5e1', 55, 80);
      } else if (ev.type === 'SWAPPED') {
        const aS = gridToScreen(ev.posA.x, ev.posA.y);
        const bS = gridToScreen(ev.posB.x, ev.posB.y);
        spawnBurst(aS.x, aS.y, 10, '#38bdf8', 90, 20);
        spawnBurst(bS.x, bS.y, 10, '#38bdf8', 90, 20);
      } else if (ev.type === 'WEAPON_FIRED') {
        const fromS = gridToScreen(ev.from.x, ev.from.y);
        const toS = gridToScreen(ev.target.x, ev.target.y);
        fx.projectiles.push({
          fromX: fromS.x,
          fromY: fromS.y - 12,
          toX: toS.x,
          toY: toS.y - 4,
          progress: 0,
          arc: ev.delivery === 'ARTILLERY',
          color: ev.weaponId.startsWith('enemy') || ev.weaponId.startsWith('boss') ? '#2dd4bf' : '#fb923c',
        });
      } else if (ev.type === 'DAMAGED') {
        const u = state.units[ev.unitId];
        if (u) {
          const s = gridToScreen(u.pos.x, u.pos.y);
          const existing = fx.unitOffsets.get(ev.unitId);
          fx.unitOffsets.set(ev.unitId, {
            dx: existing?.dx ?? 0,
            dy: existing?.dy ?? 0,
            flash: 0.22,
          });
          if (ev.blockedBy) {
            fx.floats.push({
              x: s.x,
              y: s.y - 26,
              text: ev.blockedBy === 'SHIELD' ? 'SHIELD' : 'THAW',
              color: '#38bdf8',
              life: 0,
              maxLife: 0.85,
            });
          } else if (ev.amount > 0) {
            fx.floats.push({
              x: s.x,
              y: s.y - 28,
              text: ev.source === 'BUMP' ? `-${ev.amount} BUMP` : `-${ev.amount}`,
              color: ev.source === 'BUMP' ? '#facc15' : '#f87171',
              life: 0,
              maxLife: 0.9,
            });
            spawnBurst(s.x, s.y - 10, ev.amount >= 2 ? 14 : 8, ev.source === 'BUMP' ? '#facc15' : '#fb923c', 135, 190);
            fx.trauma = Math.min(1, fx.trauma + (ev.amount >= 2 ? 0.45 : 0.25));
            fx.hitstop = Math.max(fx.hitstop, 0.04);
          }
        }
      } else if (ev.type === 'STRUCTURE_DAMAGED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        fx.floats.push({
          x: s.x,
          y: s.y - 34,
          text: ev.blockedByShield ? 'SHIELDED' : `-${ev.amount} GRID`,
          color: ev.blockedByShield ? '#38bdf8' : '#ef4444',
          life: 0,
          maxLife: 1.05,
        });
        spawnBurst(s.x, s.y - 14, 18, '#f87171', 150, 220);
        fx.trauma = Math.min(1, fx.trauma + 0.65);
        fx.hitstop = Math.max(fx.hitstop, 0.06);
      } else if (ev.type === 'UNIT_DIED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        const isWater = ev.reason === 'WATER';
        spawnBurst(
          s.x,
          s.y - 6,
          22,
          isWater ? '#38bdf8' : ev.team === 'ENEMY' ? '#2dd4bf' : '#f97316',
          155,
          210
        );
        fx.floats.push({
          x: s.x,
          y: s.y - 32,
          text:
            ev.reason === 'WATER'
              ? t(propsRef.current.locale, 'PREV_DROWN')
              : ev.reason === 'CHASM'
              ? t(propsRef.current.locale, 'PREV_CHASM')
              : t(propsRef.current.locale, 'PREV_KILL'),
          color: isWater ? '#38bdf8' : '#facc15',
          life: 0,
          maxLife: 1.0,
        });
        fx.trauma = Math.min(1, fx.trauma + 0.5);
        fx.hitstop = Math.max(fx.hitstop, 0.055);
      } else if (ev.type === 'REPAIRED') {
        const u = state.units[ev.unitId];
        if (u) {
          const s = gridToScreen(u.pos.x, u.pos.y);
          spawnBurst(s.x, s.y - 10, 12, '#4ade80', 80, -40);
          fx.floats.push({
            x: s.x,
            y: s.y - 28,
            text: `+${ev.healAmount} HP`,
            color: '#4ade80',
            life: 0,
            maxLife: 0.9,
          });
        }
      } else if (ev.type === 'REMNANT_COLLECTED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        spawnBurst(s.x, s.y - 12, 24, '#facc15', 145, -35);
        spawnBurst(s.x, s.y - 12, 12, '#fef08a', 95, -60);
        fx.floats.push({
          x: s.x,
          y: s.y - 34,
          text: t(propsRef.current.locale, 'PREV_REMNANT'),
          color: '#fde047',
          life: 0,
          maxLife: 1.35,
        });
      }
    }
  }, [eventVersion]);

  // Mount Canvas & RAF loop ONCE
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(280, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Fit 8x8 isometric diamond generously with room for vertical towers & bottom tactical dock
      const maxTileWByWidth = (w * 0.88) / 8;
      const maxTileWByHeight = ((h * 0.72) / 8) * 2;
      const tileW = Math.max(52, Math.min(134, Math.floor(Math.min(maxTileWByWidth, maxTileWByHeight))));
      const tileH = Math.floor(tileW * 0.5);
      const boardPixelH = tileH * 8;
      layoutRef.current = {
        width: w,
        height: h,
        originX: Math.floor(w * 0.5),
        originY: Math.floor((h - boardPixelH) * 0.43) + tileH * 0.5,
        tileW,
        tileH,
      };
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();

    const drawDiamond = (cx: number, cy: number, tw: number, th: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - th * 0.5);
      ctx.lineTo(cx + tw * 0.5, cy);
      ctx.lineTo(cx, cy + th * 0.5);
      ctx.lineTo(cx - tw * 0.5, cy);
      ctx.closePath();
    };

    const drawExtrudedTile = (
      cx: number,
      cy: number,
      tw: number,
      th: number,
      depth: number,
      topColor: string,
      leftColor: string,
      rightColor: string,
      strokeColor: string
    ) => {
      // Left wall
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.5, cy);
      ctx.lineTo(cx, cy + th * 0.5);
      ctx.lineTo(cx, cy + th * 0.5 + depth);
      ctx.lineTo(cx - tw * 0.5, cy + depth);
      ctx.closePath();
      ctx.fillStyle = leftColor;
      ctx.fill();

      // Right wall
      ctx.beginPath();
      ctx.moveTo(cx + tw * 0.5, cy);
      ctx.lineTo(cx, cy + th * 0.5);
      ctx.lineTo(cx, cy + th * 0.5 + depth);
      ctx.lineTo(cx + tw * 0.5, cy + depth);
      ctx.closePath();
      ctx.fillStyle = rightColor;
      ctx.fill();

      // Top face
      drawDiamond(cx, cy, tw, th);
      ctx.fillStyle = topColor;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const drawStructure = (
      tile: TileState,
      themeId: BattleState['themeId'],
      cx: number,
      cy: number,
      tw: number,
      timeSec: number,
      threatened: boolean
    ) => {
      const scale = tw / 88;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // Base plinth matched to biome
      ctx.fillStyle = threatened
        ? '#4c1d24'
        : themeId === 'kiln_flood'
        ? '#3f2e22'
        : themeId === 'railbreaker'
        ? '#2c3340'
        : '#25384c';
      ctx.strokeStyle = threatened
        ? '#f87171'
        : tile.structureShield
        ? '#38bdf8'
        : themeId === 'kiln_flood'
        ? '#f5d08a'
        : themeId === 'railbreaker'
        ? '#eab308'
        : '#7dd3fc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(18, -5);
      ctx.lineTo(18, 6);
      ctx.lineTo(0, 15);
      ctx.lineTo(-18, 6);
      ctx.lineTo(-18, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (themeId === 'kiln_flood') {
        if (tile.structureKind === 'SIGNAL_TOWER') {
          // Tiered ceramic monsoon pagoda-kiln tower
          ctx.fillStyle = '#d97736';
          ctx.strokeStyle = '#1c120c';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-10, -12, 20, 14);
          ctx.strokeRect(-10, -12, 20, 14);
          // Tiered jade-glazed eaves
          ctx.fillStyle = '#0f766e';
          ctx.beginPath();
          ctx.moveTo(-15, -11);
          ctx.lineTo(0, -18);
          ctx.lineTo(15, -11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#e7c697';
          ctx.fillRect(-6, -26, 12, 12);
          ctx.strokeRect(-6, -26, 12, 12);
          ctx.fillStyle = '#0f766e';
          ctx.beginPath();
          ctx.moveTo(-12, -25);
          ctx.lineTo(0, -34);
          ctx.lineTo(12, -25);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Golden kiln lantern
          const pulse = 0.72 + Math.sin(timeSec * 4 + tile.x) * 0.28;
          ctx.fillStyle = threatened ? `rgba(248,113,113,${pulse})` : `rgba(251,191,36,${pulse})`;
          ctx.beginPath();
          ctx.arc(0, -36, 4.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Terracotta flood-pump kiln house
          ctx.fillStyle = '#b45309';
          ctx.strokeStyle = '#1c120c';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-13, -17, 26, 19);
          ctx.strokeRect(-13, -17, 26, 19);
          ctx.fillStyle = '#0d9488';
          ctx.fillRect(-15, -20, 30, 5);
          ctx.fillStyle = '#fde68a';
          ctx.fillRect(-5, -12, 10, 6);
        }
      } else if (themeId === 'railbreaker') {
        if (tile.structureKind === 'SIGNAL_TOWER') {
          // Brass industrial signal gantry & red/amber semaphore
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-9, -32, 18, 34);
          ctx.strokeRect(-9, -32, 18, 34);
          ctx.fillStyle = '#eab308';
          ctx.fillRect(-9, -20, 18, 4);
          ctx.fillRect(-9, -10, 18, 4);
          // Signal lamp
          const pulse = 0.75 + Math.sin(timeSec * 5 + tile.x) * 0.25;
          ctx.fillStyle = threatened ? `rgba(239,68,68,${pulse})` : `rgba(250,204,21,${pulse})`;
          ctx.beginPath();
          ctx.arc(0, -27, 5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Iron transformer depot
          ctx.fillStyle = '#64748b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-13, -18, 26, 20);
          ctx.strokeRect(-13, -18, 26, 20);
          ctx.fillStyle = '#b45309';
          ctx.fillRect(-10, -24, 6, 6);
          ctx.fillRect(4, -24, 6, 6);
          ctx.fillStyle = '#facc15';
          ctx.fillRect(-6, -13, 12, 4);
        }
      } else if (tile.structureKind === 'SIGNAL_TOWER') {
        // Coastal lighthouse signal tower (Theme C)
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(-9, 2);
        ctx.lineTo(-6, -34);
        ctx.lineTo(6, -34);
        ctx.lineTo(9, 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = '#f97316';
        ctx.fillRect(-7, -22, 14, 7);

        const pulse = 0.72 + Math.sin(timeSec * 4.2 + tile.x) * 0.28;
        ctx.fillStyle = threatened ? `rgba(248, 113, 113, ${pulse})` : `rgba(251, 191, 36, ${pulse})`;
        ctx.beginPath();
        ctx.arc(0, -37, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -37, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (tile.structureKind === 'RELAY') {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-10, -20, 20, 22);
        ctx.strokeStyle = '#0f172a';
        ctx.strokeRect(-10, -20, 20, 22);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(-6, -15, 12, 5);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(0, -30);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -32, 7, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-14, -15, 28, 17);
        ctx.strokeStyle = '#0f172a';
        ctx.strokeRect(-14, -15, 28, 17);
        ctx.fillStyle = '#f97316';
        ctx.fillRect(-14, -15, 28, 4);
      }

      // Structure Energy Shield (Seawall Capacitor Relic)
      if (tile.structureShield) {
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -14, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Structure HP pips
      for (let i = 0; i < tile.structureMaxHp; i++) {
        const px = (i - (tile.structureMaxHp - 1) * 0.5) * 9;
        ctx.fillStyle = i < tile.structureHp ? '#fbbf24' : '#1e293b';
        ctx.strokeStyle = '#09111d';
        ctx.lineWidth = 1;
        ctx.fillRect(px - 3.5, 10, 7, 4);
        ctx.strokeRect(px - 3.5, 10, 7, 4);
      }

      ctx.restore();
    };

    const drawUnit = (
      unit: UnitState,
      cx: number,
      cy: number,
      tw: number,
      timeSec: number,
      isSelected: boolean,
      orderNum: number | null,
      flashAmt: number,
      ghostAlpha = 1
    ) => {
      const scale = tw / 88;
      const bob = unit.flying
        ? Math.sin(timeSec * 4 + unit.id) * 4.5 - 10
        : Math.sin(timeSec * 2.6 + unit.id * 1.3) * 1.4;
      const isSubmerged = (unit.statuses & STATUS_SUBMERGED) !== 0;
      const ySink = isSubmerged ? 7 : 0;

      ctx.save();
      ctx.globalAlpha = ghostAlpha;
      ctx.translate(cx, cy + bob + ySink);
      ctx.scale(scale, scale);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(2, 6, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 6 - bob - ySink, 17, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Selection ring
      if (isSelected) {
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(0, 4 - bob - ySink, 22, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      const bodyDim = unit.team === 'PLAYER' && unit.acted ? 0.62 : 1;
      ctx.globalAlpha = ghostAlpha * bodyDim;

      if (unit.team === 'PLAYER') {
        if (unit.defId === 'aegis_ram') {
          ctx.fillStyle = '#334155';
          ctx.fillRect(-11, -2, 8, 10);
          ctx.fillRect(3, -2, 8, 10);
          ctx.fillStyle = '#ea580c';
          ctx.strokeStyle = '#09111d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-15, -24, 30, 23, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-13, -12, 26, 3);
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.roundRect(-8, -21, 16, 8, 3);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(13, -17, 9, 10);
          ctx.strokeRect(13, -17, 9, 10);
        } else if (unit.defId === 'tidehook') {
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#09111d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -28);
          ctx.lineTo(17, -14);
          ctx.lineTo(13, 2);
          ctx.lineTo(-13, 2);
          ctx.lineTo(-17, -14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.moveTo(0, -24);
          ctx.lineTo(10, -14);
          ctx.lineTo(0, -7);
          ctx.lineTo(-10, -14);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(0, -25);
          ctx.lineTo(15, -31);
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(0, -15, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (unit.defId === 'kiln_golem') {
          // Theme A: Terracotta Kintsugi Automaton with gold lacquer seams
          ctx.fillStyle = '#7c2d12';
          ctx.strokeStyle = '#1c0f0a';
          ctx.lineWidth = 2;
          ctx.fillRect(-12, -2, 8, 10);
          ctx.fillRect(4, -2, 8, 10);
          ctx.fillStyle = '#c2592c';
          ctx.beginPath();
          ctx.roundRect(-16, -27, 32, 26, 6);
          ctx.fill();
          ctx.stroke();
          // Gold kintsugi fracture line
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-11, -24);
          ctx.lineTo(-2, -14);
          ctx.lineTo(10, -19);
          ctx.stroke();
          // Jade furnace core eye
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(0, -14, 5, 0, Math.PI * 2);
          ctx.fill();
        } else if (unit.defId === 'monsoon_weaver') {
          // Theme A: Flying porcelain & celadon talisman automaton
          ctx.fillStyle = '#e7e5e4';
          ctx.strokeStyle = '#1c1917';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(0, -30);
          ctx.lineTo(19, -15);
          ctx.lineTo(0, 2);
          ctx.lineTo(-19, -15);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(0, -15, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, -15, 11, 0, Math.PI * 2);
          ctx.stroke();
        } else if (unit.defId === 'rail_shunter') {
          // Theme B: Brass & cast-iron locomotive shunter with cowcatcher
          ctx.fillStyle = '#1e293b';
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-16, -24, 32, 24, 4);
          ctx.fill();
          ctx.stroke();
          // Brass boiler dome & chimney
          ctx.fillStyle = '#ca8a04';
          ctx.fillRect(-10, -31, 8, 8);
          ctx.strokeRect(-10, -31, 8, 8);
          ctx.fillStyle = '#eab308';
          ctx.fillRect(-14, -14, 28, 4);
          // Warm headlamp
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(6, -18, 4.5, 0, Math.PI * 2);
          ctx.fill();
          // Cowcatcher plow bars
          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.moveTo(14, -8);
          ctx.lineTo(23, 2);
          ctx.lineTo(14, 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (unit.defId === 'gantry_crane') {
          // Theme B: Industrial crane walker with yellow gantry boom
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#090d14';
          ctx.lineWidth = 2;
          ctx.fillRect(-14, -18, 28, 19);
          ctx.strokeRect(-14, -18, 28, 19);
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(-6, -18);
          ctx.lineTo(14, -33);
          ctx.lineTo(14, -22);
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(0, -10, 4.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Artillery units: Siren Mortar / Furnace Mortar / Steam Howitzer
          const bodyColor =
            unit.defId === 'furnace_mortar'
              ? '#c2410c'
              : unit.defId === 'steam_howitzer'
              ? '#ca8a04'
              : '#f97316';
          const ringColor =
            unit.defId === 'furnace_mortar'
              ? '#fde047'
              : unit.defId === 'steam_howitzer'
              ? '#f8fafc'
              : '#2dd4bf';
          ctx.strokeStyle = '#09111d';
          ctx.lineWidth = 2;
          ctx.fillStyle = '#475569';
          ctx.fillRect(-15, -6, 6, 12);
          ctx.fillRect(9, -6, 6, 12);
          ctx.fillStyle = bodyColor;
          ctx.beginPath();
          ctx.roundRect(-14, -18, 28, 14, 4);
          ctx.fill();
          ctx.stroke();
          ctx.save();
          ctx.translate(0, -18);
          ctx.rotate(-0.42);
          ctx.fillStyle = '#334155';
          ctx.fillRect(-6, -18, 12, 18);
          ctx.strokeRect(-6, -18, 12, 18);
          ctx.fillStyle = ringColor;
          ctx.fillRect(-6, -13, 12, 3);
          ctx.fillRect(-6, -7, 12, 3);
          ctx.restore();
        }
      } else {
        // ENEMIES ACROSS ALL 3 THEMES
        ctx.strokeStyle = '#06111c';
        ctx.lineWidth = 2;
        if (unit.defId === 'reef_leviathan') {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.moveTo(0, -38);
          ctx.lineTo(22, -20);
          ctx.lineTo(18, 6);
          ctx.lineTo(-18, 6);
          ctx.lineTo(-22, -20);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#2dd4bf';
          ctx.beginPath();
          ctx.moveTo(-14, -22);
          ctx.lineTo(-24, -40);
          ctx.lineTo(-6, -28);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(14, -22);
          ctx.lineTo(24, -40);
          ctx.lineTo(6, -28);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f0fdfa';
          ctx.fillRect(-8, -19, 5, 4);
          ctx.fillRect(3, -19, 5, 4);
        } else if (unit.defId === 'monsoon_sovereign') {
          // Theme A Boss: Flying Jade/Gold Monsoon Mask Serpent
          ctx.fillStyle = '#064e3b';
          ctx.beginPath();
          ctx.moveTo(0, -40);
          ctx.lineTo(24, -18);
          ctx.lineTo(14, 4);
          ctx.lineTo(-14, 4);
          ctx.lineTo(-24, -18);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(0, -18, 12, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#6ee7b7';
          ctx.fillRect(-8, -22, 6, 4);
          ctx.fillRect(2, -22, 6, 4);
        } else if (unit.defId === 'iron_dreadnought') {
          // Theme B Boss: Massive crimson-and-iron steam dreadnought
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.roundRect(-22, -34, 44, 38, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(-20, -24, 40, 8);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(-10, -12, 20, 7);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(-8, -20, 3.5, 0, Math.PI * 2);
          ctx.arc(8, -20, 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (unit.defId === 'volatile_polyp' || unit.defId === 'flash_imp' || unit.defId === 'boiler_bomb') {
          // Explosive threats (Polyp / Flash Imp / Boiler Bomb)
          const shell =
            unit.defId === 'boiler_bomb'
              ? '#7f1d1d'
              : unit.defId === 'flash_imp'
              ? '#065f46'
              : '#115e59';
          const core = unit.defId === 'boiler_bomb' ? '#fb923c' : '#facc15';
          ctx.fillStyle = shell;
          ctx.beginPath();
          ctx.arc(0, -16, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = core;
          ctx.beginPath();
          ctx.arc(0, -16, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = unit.defId === 'boiler_bomb' ? '#ef4444' : '#2dd4bf';
          ctx.lineWidth = 2;
          for (const ox of [-7, 0, 7]) {
            ctx.beginPath();
            ctx.moveTo(ox, -4);
            ctx.lineTo(ox + Math.sin(timeSec * 5 + ox) * 2, 5);
            ctx.stroke();
          }
        } else if (unit.defId === 'abyssal_mortar' || unit.defId === 'mud_lobber' || unit.defId === 'furnace_lobber') {
          ctx.fillStyle =
            unit.defId === 'mud_lobber'
              ? '#5c4033'
              : unit.defId === 'furnace_lobber'
              ? '#3f3f46'
              : '#1e3a5f';
          ctx.beginPath();
          ctx.moveTo(-13, 4);
          ctx.lineTo(-8, -28);
          ctx.lineTo(8, -28);
          ctx.lineTo(13, 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle =
            unit.defId === 'furnace_lobber'
              ? '#f97316'
              : unit.defId === 'mud_lobber'
              ? '#34d399'
              : '#2dd4bf';
          ctx.beginPath();
          ctx.ellipse(0, -28, 8, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (unit.defId === 'kelp_binder' || unit.defId === 'magnet_clamp') {
          ctx.fillStyle = unit.defId === 'magnet_clamp' ? '#451a03' : '#134e4a';
          ctx.beginPath();
          ctx.moveTo(0, -29);
          ctx.lineTo(16, -6);
          ctx.lineTo(10, 5);
          ctx.lineTo(-10, 5);
          ctx.lineTo(-16, -6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = unit.defId === 'magnet_clamp' ? '#f87171' : '#5eead4';
          ctx.beginPath();
          ctx.arc(0, -14, 5, 0, Math.PI * 2);
          ctx.fill();
        } else if (unit.defId === 'spore_spitter' || unit.defId === 'storm_heron' || unit.defId === 'rivet_gunner') {
          ctx.fillStyle =
            unit.defId === 'storm_heron'
              ? '#065f46'
              : unit.defId === 'rivet_gunner'
              ? '#374151'
              : '#1e3a4c';
          ctx.beginPath();
          ctx.roundRect(-13, -24, 26, 24, 10);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle =
            unit.defId === 'storm_heron'
              ? '#67e8f9'
              : unit.defId === 'rivet_gunner'
              ? '#ef4444'
              : '#a3e635';
          ctx.beginPath();
          ctx.arc(0, -14, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Melee chargers: Barnacle Stalker / Silt Creeper / Clay Crusher / Scrap Crawler
          ctx.fillStyle =
            unit.defId === 'clay_crusher'
              ? '#78350f'
              : unit.defId === 'silt_creeper'
              ? '#115e59'
              : unit.defId === 'scrap_crawler'
              ? '#451a1a'
              : '#0f3947';
          ctx.beginPath();
          ctx.moveTo(0, -27);
          ctx.lineTo(15, -12);
          ctx.lineTo(12, 4);
          ctx.lineTo(-12, 4);
          ctx.lineTo(-15, -12);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle =
            unit.defId === 'scrap_crawler'
              ? '#f87171'
              : unit.defId === 'clay_crusher'
              ? '#fbbf24'
              : '#2dd4bf';
          ctx.beginPath();
          ctx.moveTo(0, -22);
          ctx.lineTo(7, -11);
          ctx.lineTo(0, -6);
          ctx.lineTo(-7, -11);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Hit white flash overlay
      if (flashAmt > 0) {
        ctx.globalAlpha = Math.min(0.85, flashAmt * 4);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -14, 16, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = ghostAlpha;

      // Shield bubble
      if (unit.shield) {
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -13, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Status badges (Fire / Acid / Frozen / Webbed)
      let statusX = -14;
      const drawStatusDot = (bg: string, label: string) => {
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#09111d';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(statusX, -32, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#09111d';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, statusX, -31.5);
        statusX += 12;
      };
      if ((unit.statuses & STATUS_FIRE) !== 0) drawStatusDot('#fb923c', 'F');
      if ((unit.statuses & STATUS_ACID) !== 0) drawStatusDot('#a3e635', 'A');
      if ((unit.statuses & STATUS_FROZEN) !== 0) drawStatusDot('#7dd3fc', 'I');
      if ((unit.statuses & STATUS_WEBBED) !== 0) drawStatusDot('#e879f9', 'W');

      // HP bar pips cleanly below unit
      const pipW = 7;
      const gap = 2;
      const totalW = unit.maxHp * pipW + (unit.maxHp - 1) * gap;
      const startX = -totalW * 0.5;
      for (let i = 0; i < unit.maxHp; i++) {
        ctx.fillStyle =
          i < unit.hp
            ? unit.team === 'PLAYER'
              ? '#fb923c'
              : '#2dd4bf'
            : '#0f172a';
        ctx.strokeStyle = '#050b14';
        ctx.lineWidth = 1;
        ctx.fillRect(startX + i * (pipW + gap), 8, pipW, 4.5);
        ctx.strokeRect(startX + i * (pipW + gap), 8, pipW, 4.5);
      }

      // Alpha Elite golden crown star badge
      if (unit.isAlpha) {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#09111d';
        ctx.lineWidth = 1.5;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText('★', -16, -24);
        ctx.fillText('★', -16, -24);
      }

      // Enemy turn-order badge (1, 2, 3...) — colorblind-safe shape + numeral
      if (orderNum !== null) {
        ctx.fillStyle = unit.isAlpha ? '#b45309' : '#dc2626';
        ctx.strokeStyle = unit.isAlpha ? '#fef08a' : '#fef2f2';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(16, -34);
        ctx.lineTo(25, -25);
        ctx.lineTo(16, -16);
        ctx.lineTo(7, -25);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(orderNum), 16, -24.5);
      }

      ctx.restore();
    };

    const drawArrow = (x1: number, y1: number, x2: number, y2: number, color: string, width = 3) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const headLen = 9;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(ang - 0.5), y2 - headLen * Math.sin(ang - 0.5));
      ctx.lineTo(x2 - headLen * Math.cos(ang + 0.5), y2 - headLen * Math.sin(ang + 0.5));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    let lastFrameDraw = 0;

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      // Cap frame rate at ~30fps when no active projectiles/shake so CPU Chromium never starves
      const fx = fxRef.current;
      const busyFx = fx.trauma > 0.01 || fx.projectiles.length > 0 || fx.floats.length > 0 || fx.unitOffsets.size > 0;
      if (!busyFx && now - lastFrameDraw < 33) {
        return;
      }
      lastFrameDraw = now;

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      const timeSec = now / 1000;

      const {
        state: curState,
        locale: curLocale,
        selectedUnitId: curSelected,
        activeMode: curMode,
        legalTiles: curLegal,
        hoveredTile: curHover,
        cursorTile: curCursor,
        preview: curPreview,
        animSpeed: curSpeed,
        highContrast: curHighContrast,
      } = propsRef.current;

      const palette = BIOMES[curState.themeId];
      const { width, height, tileW, tileH } = layoutRef.current;

      // Update trauma & hitstop
      fx.trauma = Math.max(0, fx.trauma - dt * 1.9);
      const shakePower = fx.trauma * fx.trauma * 9;
      const shakeX = shakePower > 0.1 ? (Math.random() * 2 - 1) * shakePower : 0;
      const shakeY = shakePower > 0.1 ? (Math.random() * 2 - 1) * shakePower : 0;

      const simDt = fx.hitstop > 0 ? 0 : dt * Math.min(curSpeed, 3);
      if (fx.hitstop > 0) fx.hitstop = Math.max(0, fx.hitstop - dt);

      // Damp unit animation offsets
      for (const [uid, off] of fx.unitOffsets.entries()) {
        const decay = Math.exp(-16 * simDt);
        off.dx *= decay;
        off.dy *= decay;
        off.flash = Math.max(0, off.flash - dt);
        if (Math.abs(off.dx) < 0.3 && Math.abs(off.dy) < 0.3 && off.flash <= 0) {
          fx.unitOffsets.delete(uid);
        }
      }

      // Clear background with deep ocean maritime fill & subtle wave bands
      ctx.fillStyle = palette.oceanDeep;
      ctx.fillRect(0, 0, width, height);

      // Subtle atmospheric coastal sea rings around the island slab
      const boardCenter = gridToScreen(3.5, 3.5);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 1.5;
      const ripple = (timeSec * 14) % 44;
      ctx.beginPath();
      ctx.ellipse(boardCenter.x, boardCenter.y + 18, tileW * 4.5 + ripple, tileH * 4.5 + ripple * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(shakeX, shakeY);

      // Draw dark concrete breakwater pedestal skirt beneath the 8x8 diamond island
      const topCorner = gridToScreen(0, 0);
      const rightCorner = gridToScreen(7, 0);
      const bottomCorner = gridToScreen(7, 7);
      const leftCorner = gridToScreen(0, 7);
      const skirtDepth = 24;
      ctx.beginPath();
      ctx.moveTo(leftCorner.x - tileW * 0.5, leftCorner.y + 8);
      ctx.lineTo(bottomCorner.x, bottomCorner.y + tileH * 0.5 + 8);
      ctx.lineTo(bottomCorner.x, bottomCorner.y + tileH * 0.5 + skirtDepth + 8);
      ctx.lineTo(leftCorner.x - tileW * 0.5, leftCorner.y + skirtDepth + 8);
      ctx.closePath();
      ctx.fillStyle = '#091522';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rightCorner.x + tileW * 0.5, rightCorner.y + 8);
      ctx.lineTo(bottomCorner.x, bottomCorner.y + tileH * 0.5 + 8);
      ctx.lineTo(bottomCorner.x, bottomCorner.y + tileH * 0.5 + skirtDepth + 8);
      ctx.lineTo(rightCorner.x + tileW * 0.5, rightCorner.y + skirtDepth + 8);
      ctx.closePath();
      ctx.fillStyle = '#060e18';
      ctx.fill();
      // Subtle foam line hugging outer seawall
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(leftCorner.x - tileW * 0.5, leftCorner.y + skirtDepth + 8);
      ctx.lineTo(bottomCorner.x, bottomCorner.y + tileH * 0.5 + skirtDepth + 8);
      ctx.lineTo(rightCorner.x + tileW * 0.5, rightCorner.y + skirtDepth + 8);
      ctx.stroke();
      void topCorner;

      // Precompute threatened tiles from current living enemies
      const threatenedTiles = new Set<string>();
      const intentLines: Array<{
        enemy: UnitState;
        impact: Vec2i;
        isArtillery: boolean;
        orderNum: number;
        hitsBeacon: boolean;
        damage: number;
      }> = [];

      curState.enemyOrder.forEach((eid, idx) => {
        const enemy = curState.units[eid];
        if (!enemy || enemy.hp <= 0 || !enemy.intent) return;
        const resolved = resolveEnemyIntentImpact(curState, enemy);
        if (!resolved.impact || !resolved.weapon) return;
        let hitsBeacon = false;
        for (const p of resolved.affected) {
          threatenedTiles.add(`${p.x},${p.y}`);
          const tTile = curState.tiles[p.y * 8 + p.x];
          if (tTile && tTile.structureHp > 0) hitsBeacon = true;
        }
        intentLines.push({
          enemy,
          impact: resolved.impact,
          isArtillery: resolved.weapon.delivery === 'ARTILLERY',
          orderNum: idx + 1,
          hitsBeacon,
          damage: resolved.weapon.damage + (enemy.isAlpha ? 1 : 0),
        });
      });

      const legalSet = new Set(curLegal.map((p) => `${p.x},${p.y}`));

      // Draw 8x8 tiles in back-to-front painter's order (x + y ascending)
      for (let sum = 0; sum <= 14; sum++) {
        for (let y = 0; y < 8; y++) {
          const x = sum - y;
          if (x < 0 || x >= 8) continue;
          const tile = curState.tiles[y * 8 + x];
          const { x: cx, y: cy } = gridToScreen(x, y);
          const checker = (x + y) % 2 === 0;
          const key = `${x},${y}`;

          if (tile.terrain === 'WATER') {
            const waveShift = Math.sin(timeSec * 2.5 + x * 0.9 + y * 0.6) * 2;
            drawExtrudedTile(
              cx,
              cy + 5,
              tileW - 2,
              tileH - 1,
              10,
              '#0d3b66',
              '#07223d',
              '#092b4c',
              'rgba(56, 189, 248, 0.38)'
            );
            // Animated wave crest
            ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(cx - tileW * 0.18, cy + 5 + waveShift);
            ctx.quadraticCurveTo(cx, cy + 1 + waveShift, cx + tileW * 0.18, cy + 5 + waveShift);
            ctx.stroke();
          } else if (tile.terrain === 'CHASM') {
            drawDiamond(cx, cy + 8, tileW - 2, tileH - 1);
            ctx.fillStyle = palette.chasmColor;
            ctx.fill();
            ctx.strokeStyle = 'rgba(20, 184, 166, 0.45)';
            ctx.lineWidth = 1.3;
            ctx.stroke();
            // Bioluminescent trench glow
            ctx.strokeStyle = `rgba(45, 212, 191, ${0.25 + Math.sin(timeSec * 3 + x) * 0.15})`;
            ctx.beginPath();
            ctx.moveTo(cx - tileW * 0.15, cy + 8);
            ctx.lineTo(cx + tileW * 0.15, cy + 10);
            ctx.stroke();
          } else {
            const topColor =
              tile.terrain === 'RUBBLE'
                ? '#334155'
                : checker
                ? palette.groundLight
                : palette.groundDark;
            drawExtrudedTile(
              cx,
              cy,
              tileW - 2,
              tileH - 1,
              13,
              topColor,
              palette.groundSide,
              '#0d1824',
              'rgba(148, 163, 184, 0.22)'
            );

            // Rubble pebbles
            if (tile.terrain === 'RUBBLE') {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(cx - 10, cy - 3, 6, 4);
              ctx.fillRect(cx + 4, cy + 1, 7, 4);
              ctx.fillRect(cx - 2, cy + 5, 5, 3);
            }
          }

          // Hazards on tile
          if (tile.hazard === 'FIRE') {
            drawDiamond(cx, cy, tileW - 10, tileH - 6);
            ctx.fillStyle = 'rgba(249, 115, 22, 0.36)';
            ctx.fill();
            ctx.fillStyle = '#fb923c';
            const fH = 8 + Math.sin(timeSec * 9 + x * 2) * 3;
            ctx.beginPath();
            ctx.moveTo(cx - 7, cy + 4);
            ctx.lineTo(cx, cy - fH);
            ctx.lineTo(cx + 7, cy + 4);
            ctx.closePath();
            ctx.fill();
          } else if (tile.hazard === 'ACID') {
            drawDiamond(cx, cy, tileW - 12, tileH - 7);
            ctx.fillStyle = 'rgba(163, 230, 53, 0.42)';
            ctx.fill();
            ctx.strokeStyle = '#bef264';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          } else if (tile.hazard === 'SMOKE') {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
            ctx.beginPath();
            ctx.arc(cx - 8, cy - 4, 11, 0, Math.PI * 2);
            ctx.arc(cx + 8, cy - 2, 10, 0, Math.PI * 2);
            ctx.arc(cx, cy - 9, 12, 0, Math.PI * 2);
            ctx.fill();
          } else if (tile.hazard === 'MINE') {
            ctx.fillStyle = '#dc2626';
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Legal move / weapon target highlights
          if (legalSet.has(key)) {
            drawDiamond(cx, cy, tileW - 5, tileH - 3);
            if (curMode === 'MOVE') {
              ctx.fillStyle = curHighContrast ? 'rgba(56, 189, 248, 0.38)' : 'rgba(56, 189, 248, 0.25)';
              ctx.strokeStyle = '#38bdf8';
            } else {
              ctx.fillStyle = curHighContrast ? 'rgba(249, 115, 22, 0.42)' : 'rgba(249, 115, 22, 0.28)';
              ctx.strokeStyle = '#fb923c';
            }
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();
          }

          // Threatened tile danger overlay (colorblind-safe diagonal hatch + border)
          if (threatenedTiles.has(key)) {
            drawDiamond(cx, cy, tileW - 6, tileH - 4);
            ctx.fillStyle = 'rgba(220, 38, 38, 0.24)';
            ctx.fill();
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = curHighContrast ? 2.4 : 1.6;
            ctx.stroke();
          }

          // Spawn marker telegraph
          if (tile.spawnMarker) {
            const pulse = 0.55 + Math.sin(timeSec * 5) * 0.35;
            ctx.strokeStyle = `rgba(45, 212, 191, ${pulse})`;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.ellipse(cx, cy, tileW * 0.24, tileH * 0.24, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#5eead4';
            ctx.font = 'bold 10px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('▲', cx, cy);
          }

          // Collectible Ancient Remnant artifact (rarity-colored levitating crystalline prism + aura)
          if (tile.remnantId) {
            const remDef = ANCIENT_REMNANTS[tile.remnantId];
            const rarity = remDef?.rarity ?? 'RARE';
            const rMeta = RARITY_META[rarity];
            const isCosmic = rarity === 'COSMIC_GOD';
            const isLegend = rarity === 'LEGEND';
            const bob = Math.sin(timeSec * (isCosmic ? 4.4 : 3.4) + x + y) * 3.5;
            const pulse = 0.55 + Math.sin(timeSec * 4.5 + x) * 0.35;
            const scale = tileW / 88;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(scale, scale);

            // Ground sanctuary halo tinted by rarity
            ctx.strokeStyle = rMeta.glowRgba;
            ctx.lineWidth = isCosmic ? 2.8 : 2.2;
            ctx.beginPath();
            ctx.ellipse(0, 1, isCosmic ? 23 : 20, isCosmic ? 12 : 10, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.22 * pulse;
            ctx.fillStyle = rMeta.hex;
            ctx.fill();
            ctx.globalAlpha = 1;

            // Extra celestial orbit ring for Legend & Cosmic-God
            if (isCosmic || isLegend) {
              ctx.strokeStyle = isCosmic ? '#38bdf8' : '#fef08a';
              ctx.lineWidth = 1.4;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.ellipse(0, 1, 27, 14, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            // Soft drop shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 10, 5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Levitating faceted relic octahedron
            ctx.translate(0, -17 + bob);
            ctx.fillStyle = rMeta.hex;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = isCosmic ? 2.0 : 1.5;
            ctx.beginPath();
            ctx.moveTo(0, isCosmic ? -16 : -14);
            ctx.lineTo(isCosmic ? 12 : 10, 0);
            ctx.lineTo(0, isCosmic ? 13 : 11);
            ctx.lineTo(isCosmic ? -12 : -10, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Bright top-left highlight facet
            ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
            ctx.beginPath();
            ctx.moveTo(0, isCosmic ? -16 : -14);
            ctx.lineTo(0, isCosmic ? 13 : 11);
            ctx.lineTo(isCosmic ? -12 : -10, 0);
            ctx.closePath();
            ctx.fill();

            // Inner glowing core dot (+ orbiting star for Cosmic-God)
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, -2, isCosmic ? 3.2 : 2.5, 0, Math.PI * 2);
            ctx.fill();

            if (isCosmic) {
              const orbX = Math.cos(timeSec * 3.8) * 14;
              const orbY = Math.sin(timeSec * 3.8) * 6 - 2;
              ctx.fillStyle = '#38bdf8';
              ctx.beginPath();
              ctx.arc(orbX, orbY, 2.4, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // Environmental hazard telegraph (distinct color & symbol for all 5 biome hazards)
          const envTel = curState.envTelegraphs.find((e) => e.pos.x === x && e.pos.y === y);
          if (envTel) {
            const envColor =
              envTel.kind === 'KILN_SPARK'
                ? '#fb923c'
                : envTel.kind === 'FLASH_FLOOD'
                ? '#22d3ee'
                : envTel.kind === 'BOILER_VENT'
                ? '#cbd5e1'
                : envTel.kind === 'RAIL_SURGE'
                ? '#facc15'
                : '#38bdf8';
            drawDiamond(cx, cy, tileW - 8, tileH - 4);
            ctx.strokeStyle = envColor;
            ctx.lineWidth = 2.2;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
            if (envTel.pushDir) {
              const dest = gridToScreen(x + envTel.pushDir.x, y + envTel.pushDir.y);
              drawArrow(cx, cy, cx + (dest.x - cx) * 0.48, cy + (dest.y - cy) * 0.48, envColor, 2.5);
            } else {
              ctx.fillStyle = envColor;
              ctx.font = 'bold 11px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(envTel.kind === 'KILN_SPARK' ? '🔥' : '☁', cx, cy);
            }
          }

          // Keyboard/Gamepad cursor + hover highlight
          const isCursor = curCursor.x === x && curCursor.y === y;
          const isHover = curHover && curHover.x === x && curHover.y === y;
          if (isCursor || isHover) {
            drawDiamond(cx, cy, tileW - 3, tileH - 2);
            ctx.strokeStyle = isHover ? '#ffffff' : '#facc15';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          // Mountain / Sea-Stack obstacle
          if (tile.terrain === 'MOUNTAIN' || tile.terrain === 'CRACKED_MOUNTAIN') {
            const scale = tileW / 88;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(scale, scale);
            ctx.fillStyle = palette.mountainTop;
            ctx.strokeStyle = '#09111d';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(0, -34);
            ctx.lineTo(24, -4);
            ctx.lineTo(0, 12);
            ctx.lineTo(-24, -4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            // Shaded right facet
            ctx.fillStyle = palette.mountainSide;
            ctx.beginPath();
            ctx.moveTo(0, -34);
            ctx.lineTo(24, -4);
            ctx.lineTo(0, 12);
            ctx.closePath();
            ctx.fill();
            if (tile.terrain === 'CRACKED_MOUNTAIN') {
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(-4, -22);
              ctx.lineTo(3, -12);
              ctx.lineTo(-2, -3);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Protected Structure
          if (tile.structureHp > 0) {
            drawStructure(tile, curState.themeId, cx, cy, tileW, timeSec, threatenedTiles.has(key));
          }

          // Living Unit on this tile
          const unit = Object.values(curState.units).find(
            (u) => u.hp > 0 && u.pos.x === x && u.pos.y === y
          );
          if (unit) {
            const off = fx.unitOffsets.get(unit.id);
            const orderIdx = curState.enemyOrder.indexOf(unit.id);
            drawUnit(
              unit,
              cx + (off?.dx ?? 0),
              cy + (off?.dy ?? 0),
              tileW,
              timeSec,
              unit.id === curSelected,
              orderIdx >= 0 ? orderIdx + 1 : null,
              off?.flash ?? 0
            );
          }
        }
      }

      // Draw Enemy Intent Lines & Artillery Arcs cleanly above terrain/units
      for (const il of intentLines) {
        const from = gridToScreen(il.enemy.pos.x, il.enemy.pos.y);
        const to = gridToScreen(il.impact.x, il.impact.y);
        const color = il.hitsBeacon ? '#ef4444' : '#f59e0b';

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = il.hitsBeacon ? 3 : 2.2;
        if (il.isArtillery) {
          const midX = (from.x + to.x) * 0.5;
          const midY = Math.min(from.y, to.y) - 64;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(from.x, from.y - 16);
          ctx.quadraticCurveTo(midX, midY, to.x, to.y);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          drawArrow(from.x, from.y - 12, to.x, to.y - 4, color, il.hitsBeacon ? 3 : 2.2);
        }

        // Target reticle diamond + explicit incoming damage badge (colorblind-safe)
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(to.x, to.y, 11, 0, Math.PI * 2);
        ctx.stroke();

        if (il.damage > 0) {
          ctx.fillStyle = il.hitsBeacon ? '#991b1b' : '#78350f';
          ctx.fillRect(to.x - 13, to.y + 8, 26, 14);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(to.x - 13, to.y + 8, 26, 14);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`-${il.damage}`, to.x, to.y + 15.5);
        }
        ctx.restore();
      }

      // === LIVE PREVIEW OVERLAY (Single Source of Truth from previewCommand) ===
      if (curPreview) {
        for (const ev of curPreview.events) {
          if (ev.type === 'PUSHED') {
            const a = gridToScreen(ev.from.x, ev.from.y);
            const b = gridToScreen(ev.to.x, ev.to.y);
            drawArrow(a.x, a.y - 12, b.x, b.y - 12, '#facc15', 3.5);
          } else if (ev.type === 'SWAPPED') {
            const a = gridToScreen(ev.posA.x, ev.posA.y);
            const b = gridToScreen(ev.posB.x, ev.posB.y);
            drawArrow(a.x, a.y - 14, b.x, b.y - 14, '#38bdf8', 3);
            drawArrow(b.x, b.y - 6, a.x, a.y - 6, '#38bdf8', 3);
          } else if (ev.type === 'COLLIDED') {
            const c = gridToScreen(ev.intoPos.x, ev.intoPos.y);
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = '#09111d';
            ctx.lineWidth = 2;
            ctx.font = 'bold 12px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.strokeText(t(curLocale, 'PREV_BUMP'), c.x, c.y - 26);
            ctx.fillText(t(curLocale, 'PREV_BUMP'), c.x, c.y - 26);
          } else if (ev.type === 'UNIT_DIED') {
            const d = gridToScreen(ev.pos.x, ev.pos.y);
            const lbl =
              ev.reason === 'WATER'
                ? t(curLocale, 'PREV_DROWN')
                : ev.reason === 'CHASM'
                ? t(curLocale, 'PREV_CHASM')
                : t(curLocale, 'PREV_KILL');
            ctx.fillStyle = '#09111d';
            ctx.fillRect(d.x - 28, d.y - 52, 56, 18);
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(d.x - 28, d.y - 52, 56, 18);
            ctx.fillStyle = '#facc15';
            ctx.font = 'bold 11px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(lbl, d.x, d.y - 43);
          } else if (ev.type === 'DAMAGED' && ev.amount > 0) {
            const u = curState.units[ev.unitId];
            if (u) {
              const p = gridToScreen(u.pos.x, u.pos.y);
              ctx.fillStyle = '#fef2f2';
              ctx.strokeStyle = '#7f1d1d';
              ctx.lineWidth = 3;
              ctx.font = 'bold 14px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.strokeText(`-${ev.amount}`, p.x, p.y - 34);
              ctx.fillText(`-${ev.amount}`, p.x, p.y - 34);
            }
          }
        }
      }

      // Active projectiles
      for (let i = fx.projectiles.length - 1; i >= 0; i--) {
        const pr = fx.projectiles[i];
        pr.progress += simDt * 5.2;
        if (pr.progress >= 1) {
          fx.projectiles.splice(i, 1);
          continue;
        }
        const px = pr.fromX + (pr.toX - pr.fromX) * pr.progress;
        const arcLift = pr.arc ? Math.sin(pr.progress * Math.PI) * 72 : 0;
        const py = pr.fromY + (pr.toY - pr.fromY) * pr.progress - arcLift;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pooled particles
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = fx.particles[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Floating combat callouts
      for (let i = fx.floats.length - 1; i >= 0; i--) {
        const f = fx.floats[i];
        f.life += dt;
        if (f.life >= f.maxLife) {
          fx.floats.splice(i, 1);
          continue;
        }
        const alpha = 1 - f.life / f.maxLife;
        const yOff = f.life * 28;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 13px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#050b14';
        ctx.strokeText(f.text, f.x, f.y - yOff);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y - yOff);
        ctx.restore();
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
    const prev = propsRef.current.hoveredTile;
    if (pos?.x !== prev?.x || pos?.y !== prev?.y) {
      propsRef.current.onTileHover(pos);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
    if (pos) {
      propsRef.current.onTileClick(pos);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        data-testid="tactical-board-canvas"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => onTileHover(null)}
        onClick={handleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          onRightClick();
        }}
        className="block w-full h-full cursor-pointer"
      />
    </div>
  );
};
