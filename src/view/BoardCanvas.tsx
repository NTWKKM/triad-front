import React, { useEffect, useRef } from 'react';
import {
  BattleState,
  GameEvent,
  Locale,
  TurnRiskAnalysis,
  UnitState,
  Vec2i,
} from '../core/types';
import { ANCIENT_REMNANTS, BIOMES, RARITY_META } from '../data/content';
import { getEnemyEffectiveDamage, resolveEnemyIntentImpact } from '../core/geometry';
import { t } from '../data/locales';
import {
  computePreviewMovePath,
  drawAtmosphericBackdrop,
  drawCrispArrow,
  drawDiamondPath,
  drawIslandDioramaBase,
  drawMountainObstacle,
  drawStyledStructure,
  drawStyledTile,
  drawStyledUnit,
  drawThreatenedTileOverlay,
  gridToScreenPt,
  IsoLayout,
} from './boardRenderers';

export interface PreviewOverlay {
  afterState: BattleState;
  events: GameEvent[];
  targetTile: Vec2i;
  weaponDelivery: string;
  previewRisk?: TurnRiskAnalysis | null;
  currentRisk?: TurnRiskAnalysis | null;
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
  activePlaybackActorId?: number | null;
  showAttackOrder?: boolean;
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
  activePlaybackActorId = null,
  showAttackOrder = true,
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

  const propsRef = useRef({
    state,
    locale,
    selectedUnitId,
    activeMode,
    legalTiles,
    hoveredTile,
    cursorTile,
    preview,
    activePlaybackActorId,
    showAttackOrder,
    animSpeed,
    highContrast,
    onTileHover,
    onTileClick,
    onRightClick,
  });
  const dirtyRef = useRef(true);
  propsRef.current = {
    state,
    locale,
    selectedUnitId,
    activeMode,
    legalTiles,
    hoveredTile,
    cursorTile,
    preview,
    activePlaybackActorId,
    showAttackOrder,
    animSpeed,
    highContrast,
    onTileHover,
    onTileClick,
    onRightClick,
  };
  dirtyRef.current = true;

  const layoutRef = useRef<IsoLayout>({
    width: 1200,
    height: 700,
    originX: 600,
    originY: 120,
    tileW: 86,
    tileH: 43,
  });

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

  const gridToScreen = (gx: number, gy: number) => gridToScreenPt(layoutRef.current, gx, gy);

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

  const spawnBurst = (
    x: number,
    y: number,
    count: number,
    color: string,
    speed = 110,
    gravity = 160
  ) => {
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
      p.size = 2 + Math.random() * 3.4;
      p.color = color;
      p.gravity = gravity;
    }
  };

  // Trigger visual FX whenever new events arrive from the core resolver
  useEffect(() => {
    if (eventVersion === 0 || lastEvents.length === 0) return;
    const fx = fxRef.current;
    const speed = propsRef.current.animSpeed;
    if (speed >= 8) return;

    for (const ev of lastEvents) {
      if (ev.type === 'MOVED' || ev.type === 'PUSHED') {
        const fromS = gridToScreen(ev.from.x, ev.from.y);
        const toS = gridToScreen(ev.to.x, ev.to.y);
        fx.unitOffsets.set(ev.unitId, {
          dx: fromS.x - toS.x,
          dy: fromS.y - toS.y,
          flash: ev.type === 'PUSHED' ? 0.16 : 0,
        });
        spawnBurst(toS.x, toS.y + 8, 6, ev.type === 'PUSHED' ? '#fde047' : '#cbd5e1', 60, 80);
      } else if (ev.type === 'SWAPPED') {
        const aS = gridToScreen(ev.posA.x, ev.posA.y);
        const bS = gridToScreen(ev.posB.x, ev.posB.y);
        spawnBurst(aS.x, aS.y, 12, '#38bdf8', 95, 20);
        spawnBurst(bS.x, bS.y, 12, '#38bdf8', 95, 20);
      } else if (ev.type === 'WEAPON_FIRED') {
        const fromS = gridToScreen(ev.from.x, ev.from.y);
        const toS = gridToScreen(ev.target.x, ev.target.y);
        fx.projectiles.push({
          fromX: fromS.x,
          fromY: fromS.y - 14,
          toX: toS.x,
          toY: toS.y - 4,
          progress: 0,
          arc: ev.delivery === 'ARTILLERY',
          color:
            ev.weaponId.startsWith('enemy') || ev.weaponId.startsWith('boss')
              ? '#2dd4bf'
              : '#fbbf24',
        });
      } else if (ev.type === 'DAMAGED') {
        const u = state.units[ev.unitId];
        if (u) {
          const s = gridToScreen(u.pos.x, u.pos.y);
          const existing = fx.unitOffsets.get(ev.unitId);
          fx.unitOffsets.set(ev.unitId, {
            dx: existing?.dx ?? 0,
            dy: existing?.dy ?? 0,
            flash: 0.24,
          });
          if (ev.blockedBy) {
            fx.floats.push({
              x: s.x,
              y: s.y - 28,
              text: ev.blockedBy === 'SHIELD' ? 'SHIELD' : 'THAW',
              color: '#38bdf8',
              life: 0,
              maxLife: 0.85,
            });
          } else if (ev.amount > 0) {
            fx.floats.push({
              x: s.x,
              y: s.y - 30,
              text: ev.source === 'BUMP' ? `-${ev.amount} BUMP` : `-${ev.amount}`,
              color: ev.source === 'BUMP' ? '#fde047' : '#f87171',
              life: 0,
              maxLife: 0.95,
            });
            spawnBurst(
              s.x,
              s.y - 10,
              ev.amount >= 2 ? 16 : 9,
              ev.source === 'BUMP' ? '#fde047' : '#fb923c',
              140,
              190
            );
            fx.trauma = Math.min(1, fx.trauma + (ev.amount >= 2 ? 0.48 : 0.28));
            fx.hitstop = Math.max(fx.hitstop, 0.045);
          }
        }
      } else if (ev.type === 'STRUCTURE_DAMAGED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        fx.floats.push({
          x: s.x,
          y: s.y - 36,
          text: ev.blockedByShield ? 'SHIELDED' : `-${ev.amount} GRID`,
          color: ev.blockedByShield ? '#38bdf8' : '#ef4444',
          life: 0,
          maxLife: 1.1,
        });
        spawnBurst(s.x, s.y - 14, 20, '#f87171', 155, 220);
        fx.trauma = Math.min(1, fx.trauma + 0.68);
        fx.hitstop = Math.max(fx.hitstop, 0.06);
      } else if (ev.type === 'UNIT_DIED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        const isWater = ev.reason === 'WATER';
        spawnBurst(
          s.x,
          s.y - 6,
          24,
          isWater ? '#38bdf8' : ev.team === 'ENEMY' ? '#2dd4bf' : '#f97316',
          160,
          210
        );
        fx.floats.push({
          x: s.x,
          y: s.y - 34,
          text:
            ev.reason === 'WATER'
              ? t(propsRef.current.locale, 'PREV_DROWN')
              : ev.reason === 'CHASM'
              ? t(propsRef.current.locale, 'PREV_CHASM')
              : t(propsRef.current.locale, 'PREV_KILL'),
          color: isWater ? '#38bdf8' : '#fde047',
          life: 0,
          maxLife: 1.05,
        });
        fx.trauma = Math.min(1, fx.trauma + 0.52);
        fx.hitstop = Math.max(fx.hitstop, 0.055);
      } else if (ev.type === 'REPAIRED') {
        const u = state.units[ev.unitId];
        if (u) {
          const s = gridToScreen(u.pos.x, u.pos.y);
          spawnBurst(s.x, s.y - 10, 14, '#4ade80', 80, -40);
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
          y: s.y - 36,
          text: t(propsRef.current.locale, 'PREV_REMNANT'),
          color: '#fde047',
          life: 0,
          maxLife: 1.35,
        });
      } else if (ev.type === 'SYNERGY_TRIGGERED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        spawnBurst(s.x, s.y - 14, 16, '#facc15', 120, 45);
        const label =
          ev.kind === 'OVERKILL_SPLASH'
            ? `OVERKILL -${ev.amount ?? 1}`
            : ev.kind === 'KILL_MOVE_RESET'
            ? 'RE-MOVE!'
            : ev.kind === 'SHIELD_REFLECT'
            ? `REFLECT -${ev.amount ?? 1}`
            : ev.kind === 'FRIENDLY_FIRE_AMP'
            ? `FF +${ev.amount ?? 1}`
            : ev.kind === 'STATUS_SPREAD'
            ? 'SPREAD!'
            : ev.kind === 'SWAP_AMBUSH'
            ? 'ACID SWAP'
            : 'TRAIL!';
        fx.floats.push({
          x: s.x,
          y: s.y - 44,
          text: label,
          color: '#fde047',
          life: 0,
          maxLife: 1.15,
        });
      } else if (ev.type === 'MUTATOR_TRIGGERED') {
        const s = gridToScreen(ev.pos.x, ev.pos.y);
        spawnBurst(s.x, s.y - 12, 12, '#f87171', 110, 65);
        const label =
          ev.kind === 'ANCHORED_RESIST'
            ? 'ANCHORED'
            : ev.kind === 'REACTIVE_SHIELD'
            ? '+SHIELD'
            : ev.kind === 'ENRAGED'
            ? 'ENRAGED +1'
            : 'ACID FALLOUT';
        fx.floats.push({
          x: s.x,
          y: s.y - 38,
          text: label,
          color: ev.kind === 'REACTIVE_SHIELD' ? '#38bdf8' : '#fca5a5',
          life: 0,
          maxLife: 1.05,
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

      // Fit 8x8 diorama generously in the optical center, accounting for desktop left squad rail & bottom dock
      const isDesktop = w >= 1024;
      const usableW = isDesktop ? w - 260 : w * 0.94;
      const usableH = isDesktop ? h - 220 : h - 240;
      const maxTileWByWidth = (usableW * 0.94) / 8;
      const maxTileWByHeight = ((usableH * 0.96) / 8) * 2;
      const tileW = Math.max(
        46,
        Math.min(126, Math.floor(Math.min(maxTileWByWidth, maxTileWByHeight)))
      );
      const tileH = Math.floor(tileW * 0.5);
      const boardPixelH = tileH * 8;
      const centerX = isDesktop ? Math.floor(230 + (w - 230) * 0.5) : Math.floor(w * 0.5);
      const originY = Math.floor((h - boardPixelH) * 0.42) + tileH * 0.5;

      layoutRef.current = {
        width: w,
        height: h,
        originX: centerX,
        originY: Math.max(82, originY),
        tileW,
        tileH,
      };
      dirtyRef.current = true;
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let lastFrameDraw = 0;

    const drawCalloutTag = (
      x: number,
      y: number,
      text: string,
      bg: string,
      border: string,
      fg: string
    ) => {
      ctx.save();
      ctx.font = 'bold 10.5px "IBM Plex Mono", monospace';
      const padX = 7;
      const w = Math.max(44, Math.ceil(ctx.measureText(text).width + padX * 2));
      const h = 18;
      ctx.fillStyle = bg;
      ctx.fillRect(x - w * 0.5, y - h * 0.5, w, h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x - w * 0.5, y - h * 0.5, w, h);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
      ctx.restore();
    };

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      const fx = fxRef.current;
      const busyFx =
        dirtyRef.current ||
        fx.trauma > 0.01 ||
        fx.projectiles.length > 0 ||
        fx.floats.length > 0 ||
        fx.unitOffsets.size > 0;
      if (!busyFx && now - lastFrameDraw < 60) {
        return;
      }
      dirtyRef.current = false;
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
        activePlaybackActorId: curPlaybackActorId,
        showAttackOrder: curShowOrder,
        animSpeed: curSpeed,
        highContrast: curHighContrast,
      } = propsRef.current;

      const layout = layoutRef.current;
      const palette = BIOMES[curState.themeId];
      const { tileW, tileH } = layout;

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

      // 1. Atmospheric ocean/sea-chart backdrop
      drawAtmosphericBackdrop(ctx, layout, palette, timeSec);

      ctx.save();
      ctx.translate(shakeX, shakeY);

      // 2. Stratified floating island bedrock slab & A-H / 1-8 rim coordinates
      drawIslandDioramaBase(ctx, layout, curState.themeId, timeSec);

      // Determine if user is hovering an enemy to spotlight ITS attack trajectory
      const focusPt = curHover ?? null;
      const hoveredEnemy = focusPt
        ? Object.values(curState.units).find(
            (u) => u.team === 'ENEMY' && u.hp > 0 && u.pos.x === focusPt.x && u.pos.y === focusPt.y
          ) ?? null
        : null;

      // Precompute threatened tiles & enemy intents
      const threatenedTiles = new Set<string>();
      const focusedThreatTiles = new Set<string>();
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
        const isFocusedEnemy = hoveredEnemy?.id === enemy.id;
        for (const p of resolved.affected) {
          const pk = `${p.x},${p.y}`;
          threatenedTiles.add(pk);
          if (isFocusedEnemy) focusedThreatTiles.add(pk);
          const tTile = curState.tiles[p.y * 8 + p.x];
          if (tTile && tTile.structureHp > 0) hitsBeacon = true;
        }
        intentLines.push({
          enemy,
          impact: resolved.impact,
          isArtillery: resolved.weapon.delivery === 'ARTILLERY',
          orderNum: idx + 1,
          hitsBeacon,
          damage: getEnemyEffectiveDamage(curState, enemy, resolved.weapon.damage),
        });
      });

      // Compute predicted post-attack HP map when previewing a weapon!
      const previewHpMap = new Map<number, number>();
      if (curPreview) {
        for (const [idStr, beforeU] of Object.entries(curState.units)) {
          const uid = Number(idStr);
          if (beforeU.hp <= 0) continue;
          const afterU = curPreview.afterState.units[uid];
          const nextHp = afterU ? Math.max(0, afterU.hp) : 0;
          if (nextHp < beforeU.hp) {
            previewHpMap.set(uid, nextHp);
          }
        }
      }

      const legalSet = new Set(curLegal.map((p) => `${p.x},${p.y}`));

      // Compute MOVE preview path if hovering a legal move tile
      const selectedUnit = curSelected !== null ? curState.units[curSelected] ?? null : null;
      let movePreviewPath: Vec2i[] | null = null;
      if (
        curState.phase === 'PLAYER_TURN' &&
        curMode === 'MOVE' &&
        selectedUnit &&
        selectedUnit.hp > 0 &&
        curHover &&
        legalSet.has(`${curHover.x},${curHover.y}`)
      ) {
        movePreviewPath = computePreviewMovePath(curState, selectedUnit, curHover);
      }

      // 3. Draw 8x8 tiles, hazards, highlights, mountains, structures, and units in painter's order
      for (let sum = 0; sum <= 14; sum++) {
        for (let y = 0; y < 8; y++) {
          const x = sum - y;
          if (x < 0 || x >= 8) continue;
          const tile = curState.tiles[y * 8 + x];
          const { x: cx, y: cy } = gridToScreen(x, y);
          const key = `${x},${y}`;

          drawStyledTile(ctx, tile, cx, cy, tileW, tileH, palette, curState.themeId, timeSec);

          // Tile Hazards (Fire / Acid / Smoke / Mine)
          if (tile.hazard === 'FIRE') {
            drawDiamondPath(ctx, cx, cy, tileW - 10, tileH - 6);
            ctx.fillStyle = 'rgba(249, 115, 22, 0.36)';
            ctx.fill();
            const fH = 9 + Math.sin(timeSec * 9 + x * 2) * 3;
            ctx.fillStyle = '#fb923c';
            ctx.beginPath();
            ctx.moveTo(cx - 7, cy + 4);
            ctx.lineTo(cx, cy - fH);
            ctx.lineTo(cx + 7, cy + 4);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.moveTo(cx - 3.5, cy + 3);
            ctx.lineTo(cx, cy - fH * 0.55);
            ctx.lineTo(cx + 3.5, cy + 3);
            ctx.closePath();
            ctx.fill();
          } else if (tile.hazard === 'ACID') {
            drawDiamondPath(ctx, cx, cy, tileW - 12, tileH - 7);
            ctx.fillStyle = 'rgba(163, 230, 53, 0.38)';
            ctx.fill();
            ctx.strokeStyle = '#bef264';
            ctx.lineWidth = 1.5;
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
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(cx, cy, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Legal move / weapon target / deployment tile highlights
          if (legalSet.has(key)) {
            drawDiamondPath(ctx, cx, cy, tileW - 5, tileH - 3);
            if (curState.phase === 'DEPLOYMENT') {
              ctx.fillStyle = curHighContrast
                ? 'rgba(16, 185, 129, 0.44)'
                : 'rgba(16, 185, 129, 0.28)';
              ctx.strokeStyle = '#34d399';
            } else if (curMode === 'MOVE') {
              ctx.fillStyle = curHighContrast
                ? 'rgba(56, 189, 248, 0.4)'
                : 'rgba(56, 189, 248, 0.24)';
              ctx.strokeStyle = '#38bdf8';
            } else {
              ctx.fillStyle = curHighContrast
                ? 'rgba(249, 115, 22, 0.44)'
                : 'rgba(249, 115, 22, 0.28)';
              ctx.strokeStyle = '#fbbf24';
            }
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();
          }

          // Threatened tile hazard stripe overlay (Into the Breach signature!)
          if (threatenedTiles.has(key)) {
            drawThreatenedTileOverlay(
              ctx,
              cx,
              cy,
              tileW,
              tileH,
              timeSec,
              focusedThreatTiles.has(key),
              curHighContrast
            );
          }

          // Spawn emergence marker telegraph (Into the Breach burrowing ground crack!)
          if (tile.spawnMarker) {
            const pulse = 0.65 + Math.sin(timeSec * 5.2 + x) * 0.35;
            ctx.save();
            // Dark burrowing ground crack fissures
            ctx.fillStyle = 'rgba(7, 13, 22, 0.85)';
            ctx.beginPath();
            ctx.ellipse(cx, cy + 1, tileW * 0.22, tileH * 0.22, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#070e18';
            ctx.lineWidth = 2.2;
            for (let a = 0; a < 5; a++) {
              const ang = a * 1.25 + 0.3;
              ctx.beginPath();
              ctx.moveTo(cx, cy + 1);
              ctx.lineTo(cx + Math.cos(ang) * tileW * 0.28, cy + 1 + Math.sin(ang) * tileH * 0.26);
              ctx.stroke();
            }

            // Pulsing amber-gold emergence warning ring
            ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.ellipse(cx, cy + 1, tileW * 0.27, tileH * 0.27, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Crisp floating "EMERGE" upward warning badge
            const bobY = Math.sin(timeSec * 6) * 2;
            ctx.fillStyle = '#78350f';
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(cx, cy - 15 + bobY);
            ctx.lineTo(cx + 8, cy - 2 + bobY);
            ctx.lineTo(cx - 8, cy - 2 + bobY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fef08a';
            ctx.font = 'bold 9px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('!', cx, cy - 6 + bobY);
            ctx.restore();
          }

          // Collectible Ancient Remnant crystalline prism
          if (tile.remnantId) {
            const remDef = ANCIENT_REMNANTS[tile.remnantId];
            const rarity = remDef?.rarity ?? 'RARE';
            const rMeta = RARITY_META[rarity];
            const isCosmic = rarity === 'COSMIC_GOD';
            const isLegend = rarity === 'LEGEND';
            const bob = Math.sin(timeSec * (isCosmic ? 4.4 : 3.4) + x + y) * 3.5;
            const pulse = 0.55 + Math.sin(timeSec * 4.5 + x) * 0.35;
            const sc = tileW / 88;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(sc, sc);
            ctx.strokeStyle = rMeta.glowRgba;
            ctx.lineWidth = isCosmic ? 2.8 : 2.2;
            ctx.beginPath();
            ctx.ellipse(0, 1, isCosmic ? 23 : 20, isCosmic ? 12 : 10, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.22 * pulse;
            ctx.fillStyle = rMeta.hex;
            ctx.fill();
            ctx.globalAlpha = 1;

            if (isCosmic || isLegend) {
              ctx.strokeStyle = isCosmic ? '#38bdf8' : '#fef08a';
              ctx.lineWidth = 1.4;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.ellipse(0, 1, 27, 14, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 10, 5, 0, 0, Math.PI * 2);
            ctx.fill();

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

            ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
            ctx.beginPath();
            ctx.moveTo(0, isCosmic ? -16 : -14);
            ctx.lineTo(0, isCosmic ? 13 : 11);
            ctx.lineTo(isCosmic ? -12 : -10, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, -2, isCosmic ? 3.2 : 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Environmental hazard telegraph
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
            drawDiamondPath(ctx, cx, cy, tileW - 8, tileH - 4);
            ctx.strokeStyle = envColor;
            ctx.lineWidth = 2.2;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
            if (envTel.pushDir) {
              const dest = gridToScreen(x + envTel.pushDir.x, y + envTel.pushDir.y);
              drawCrispArrow(
                ctx,
                cx,
                cy,
                cx + (dest.x - cx) * 0.48,
                cy + (dest.y - cy) * 0.48,
                envColor,
                2.5
              );
            } else {
              ctx.fillStyle = envColor;
              ctx.font = 'bold 11px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(envTel.kind === 'KILN_SPARK' ? '🔥' : '☁', cx, cy);
            }
          }

          // Crisp Keyboard/Mouse Tile Reticle
          const isCursor = curCursor.x === x && curCursor.y === y;
          const isHover = curHover && curHover.x === x && curHover.y === y;
          if (isCursor || isHover) {
            drawDiamondPath(ctx, cx, cy, tileW - 3, tileH - 2);
            ctx.strokeStyle = isHover ? '#ffffff' : '#facc15';
            ctx.lineWidth = isHover ? 2.8 : 2.2;
            ctx.stroke();
          }

          // Mountains
          if (tile.terrain === 'MOUNTAIN' || tile.terrain === 'CRACKED_MOUNTAIN') {
            drawMountainObstacle(ctx, tile, cx, cy, tileW, palette);
          }

          // Structures
          if (tile.structureHp > 0) {
            drawStyledStructure(
              ctx,
              tile,
              curState.themeId,
              cx,
              cy,
              tileW,
              timeSec,
              threatenedTiles.has(key)
            );
          }

          // Living Unit on this tile
          const unit = Object.values(curState.units).find(
            (u) => u.hp > 0 && u.pos.x === x && u.pos.y === y
          );
          if (unit) {
            const off = fx.unitOffsets.get(unit.id);
            const orderIdx = curState.enemyOrder.indexOf(unit.id);
            drawStyledUnit(ctx, unit, cx + (off?.dx ?? 0), cy + (off?.dy ?? 0), tileW, timeSec, {
              isSelected: unit.id === curSelected,
              orderNum: curShowOrder && orderIdx >= 0 ? orderIdx + 1 : null,
              flashAmt: off?.flash ?? 0,
              isPlaybackActor: unit.id === curPlaybackActorId,
              previewHpAfter: previewHpMap.has(unit.id) ? previewHpMap.get(unit.id)! : null,
            });
          }
        }
      }

      // 4. Live Movement Path Preview + Ghost Destination Mech
      if (movePreviewPath && movePreviewPath.length >= 2 && selectedUnit) {
        ctx.save();
        ctx.strokeStyle = '#070e18';
        ctx.lineWidth = 5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        movePreviewPath.forEach((pt, idx) => {
          const sp = gridToScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y - 2);
          else ctx.lineTo(sp.x, sp.y - 2);
        });
        ctx.stroke();

        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const dest = movePreviewPath[movePreviewPath.length - 1];
        const destScreen = gridToScreen(dest.x, dest.y);
        drawStyledUnit(ctx, selectedUnit, destScreen.x, destScreen.y, tileW, timeSec, {
          isSelected: false,
          orderNum: null,
          flashAmt: 0,
          isPlaybackActor: false,
          ghostAlpha: 0.45,
        });
      }

      // 5. Enemy Intent Lines & Artillery Arcs (with Hover-Spotlight Clarity)
      for (const il of intentLines) {
        const isDimmed = hoveredEnemy !== null && hoveredEnemy.id !== il.enemy.id;
        const isSpotlit = hoveredEnemy !== null && hoveredEnemy.id === il.enemy.id;
        const from = gridToScreen(il.enemy.pos.x, il.enemy.pos.y);
        const to = gridToScreen(il.impact.x, il.impact.y);
        const color = il.hitsBeacon ? '#ef4444' : '#f59e0b';

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.25 : 1;
        if (il.isArtillery) {
          const midX = (from.x + to.x) * 0.5;
          const midY = Math.min(from.y, to.y) - 72;
          ctx.strokeStyle = 'rgba(4, 10, 18, 0.94)';
          ctx.lineWidth = isSpotlit ? 7.5 : 6.2;
          ctx.setLineDash([8, 5]);
          ctx.beginPath();
          ctx.moveTo(from.x, from.y - 16);
          ctx.quadraticCurveTo(midX, midY, to.x, to.y);
          ctx.stroke();

          ctx.strokeStyle = color;
          ctx.lineWidth = isSpotlit ? 4 : il.hitsBeacon ? 3.4 : 2.8;
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          drawCrispArrow(
            ctx,
            from.x,
            from.y - 16,
            to.x,
            to.y - 8,
            color,
            isSpotlit ? 4.4 : il.hitsBeacon ? 3.6 : 3.0
          );
        }

        // Crisp target crosshair ring
        ctx.strokeStyle = 'rgba(5, 11, 20, 0.92)';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.arc(to.x, to.y, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Incoming damage tag (high-contrast ITB badge!)
        if (il.damage > 0) {
          drawCalloutTag(
            to.x,
            to.y + 18,
            `⚔ -${il.damage}`,
            il.hitsBeacon ? '#7f1d1d' : '#7c2d12',
            il.hitsBeacon ? '#f87171' : '#fbbf24',
            '#ffffff'
          );
        }
        ctx.restore();
      }

      // 6. Live Weapon Preview Overlay (Single Source of Truth from previewCommand)
      if (curPreview) {
        // 6a. Ghost Displaced Enemy Intent Arrows (Cyan dashed redirection!)
        for (const eid of curPreview.afterState.enemyOrder) {
          const beforeEnemy = curState.units[eid];
          const afterEnemy = curPreview.afterState.units[eid];
          if (!afterEnemy || afterEnemy.hp <= 0 || !afterEnemy.intent) continue;
          const afterRes = resolveEnemyIntentImpact(curPreview.afterState, afterEnemy);
          if (!afterRes.impact || !afterRes.weapon) continue;
          const beforeRes =
            beforeEnemy && beforeEnemy.hp > 0 && beforeEnemy.intent
              ? resolveEnemyIntentImpact(curState, beforeEnemy)
              : null;
          const moved =
            !beforeEnemy ||
            beforeEnemy.pos.x !== afterEnemy.pos.x ||
            beforeEnemy.pos.y !== afterEnemy.pos.y;
          const impactChanged =
            !beforeRes?.impact ||
            beforeRes.impact.x !== afterRes.impact.x ||
            beforeRes.impact.y !== afterRes.impact.y;
          if (!moved && !impactChanged) continue;

          const from = gridToScreen(afterEnemy.pos.x, afterEnemy.pos.y);
          const to = gridToScreen(afterRes.impact.x, afterRes.impact.y);
          ctx.save();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2.8;
          ctx.setLineDash([6, 4]);
          if (afterRes.weapon.delivery === 'ARTILLERY') {
            const midX = (from.x + to.x) * 0.5;
            const midY = Math.min(from.y, to.y) - 58;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y - 16);
            ctx.quadraticCurveTo(midX, midY, to.x, to.y);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(from.x, from.y - 12);
            ctx.lineTo(to.x, to.y - 4);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(to.x, to.y, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // 6b. Push vectors, Swaps, Bumps, Kills & Damage Callouts
        for (const ev of curPreview.events) {
          if (ev.type === 'PUSHED') {
            const a = gridToScreen(ev.from.x, ev.from.y);
            const b = gridToScreen(ev.to.x, ev.to.y);
            drawCrispArrow(ctx, a.x, a.y - 12, b.x, b.y - 12, '#fde047', 4);
          } else if (ev.type === 'SWAPPED') {
            const a = gridToScreen(ev.posA.x, ev.posA.y);
            const b = gridToScreen(ev.posB.x, ev.posB.y);
            drawCrispArrow(ctx, a.x, a.y - 15, b.x, b.y - 15, '#38bdf8', 3.4);
            drawCrispArrow(ctx, b.x, b.y - 6, a.x, a.y - 6, '#38bdf8', 3.4);
          } else if (ev.type === 'COLLIDED') {
            const c = gridToScreen(ev.intoPos.x, ev.intoPos.y);
            drawCalloutTag(c.x, c.y - 26, t(curLocale, 'PREV_BUMP'), '#422006', '#fde047', '#fef08a');
          } else if (ev.type === 'UNIT_DIED') {
            const d = gridToScreen(ev.pos.x, ev.pos.y);
            const lbl =
              ev.reason === 'WATER'
                ? t(curLocale, 'PREV_DROWN')
                : ev.reason === 'CHASM'
                ? t(curLocale, 'PREV_CHASM')
                : t(curLocale, 'PREV_KILL');
            drawCalloutTag(
              d.x,
              d.y - 44,
              lbl,
              ev.reason === 'WATER' ? '#082f49' : '#450a0a',
              ev.reason === 'WATER' ? '#38bdf8' : '#fde047',
              ev.reason === 'WATER' ? '#bae6fd' : '#fef08a'
            );
          } else if (ev.type === 'DAMAGED' && ev.amount > 0) {
            const u = curState.units[ev.unitId];
            if (u) {
              const p = gridToScreen(u.pos.x, u.pos.y);
              ctx.save();
              ctx.font = 'bold 15px "IBM Plex Mono", monospace';
              ctx.textAlign = 'center';
              ctx.lineWidth = 4;
              ctx.strokeStyle = '#070e18';
              ctx.strokeText(`-${ev.amount}`, p.x, p.y - 34);
              ctx.fillStyle = '#fef2f2';
              ctx.fillText(`-${ev.amount}`, p.x, p.y - 34);
              ctx.restore();
            }
          } else if (ev.type === 'SYNERGY_TRIGGERED') {
            const sp = gridToScreen(ev.pos.x, ev.pos.y);
            const lbl =
              ev.kind === 'OVERKILL_SPLASH'
                ? '★ OVERKILL'
                : ev.kind === 'KILL_MOVE_RESET'
                ? '★ RE-MOVE'
                : ev.kind === 'SWAP_AMBUSH'
                ? '★ ACID'
                : `★ ${t(curLocale, 'PREV_SYNERGY')}`;
            drawCalloutTag(sp.x, sp.y - 64, lbl, '#1e1b08', '#facc15', '#fef08a');
          }
        }

        // 6c. Friendly Fire callouts
        if (curPreview.previewRisk && curPreview.previewRisk.friendlyFireHits.length > 0) {
          for (const ff of curPreview.previewRisk.friendlyFireHits) {
            const fp = gridToScreen(ff.pos.x, ff.pos.y);
            drawCalloutTag(fp.x, fp.y - 46, `FF -${ff.damage}`, '#422006', '#facc15', '#fef08a');
          }
        }

        // 6d. Grid Saved celebration tag
        if (
          curPreview.currentRisk &&
          curPreview.previewRisk &&
          curPreview.previewRisk.exactIntegrityLoss < curPreview.currentRisk.exactIntegrityLoss
        ) {
          const saved =
            curPreview.currentRisk.exactIntegrityLoss - curPreview.previewRisk.exactIntegrityLoss;
          const tp = gridToScreen(curPreview.targetTile.x, curPreview.targetTile.y);
          drawCalloutTag(
            tp.x,
            tp.y + 26,
            `${t(curLocale, 'PREV_GRID_SAVED')} +${saved}`,
            '#052e16',
            '#34d399',
            '#6ee7b7'
          );
        }
      }

      // 7. Active Projectiles
      for (let i = fx.projectiles.length - 1; i >= 0; i--) {
        const pr = fx.projectiles[i];
        pr.progress += simDt * 5.2;
        if (pr.progress >= 1) {
          fx.projectiles.splice(i, 1);
          continue;
        }
        const px = pr.fromX + (pr.toX - pr.fromX) * pr.progress;
        const arcLift = pr.arc ? Math.sin(pr.progress * Math.PI) * 74 : 0;
        const py = pr.fromY + (pr.toY - pr.fromY) * pr.progress - arcLift;
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 8. Pooled Particles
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
        ctx.globalAlpha = 1 - p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // 9. Floating Combat Callouts
      for (let i = fx.floats.length - 1; i >= 0; i--) {
        const f = fx.floats[i];
        f.life += dt;
        if (f.life >= f.maxLife) {
          fx.floats.splice(i, 1);
          continue;
        }
        const alpha = 1 - f.life / f.maxLife;
        const yOff = f.life * 30;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 13.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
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
