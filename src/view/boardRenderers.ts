import {
  BattleState,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  TileState,
  UnitState,
  Vec2i,
} from '../core/types';
import { BiomeDef } from '../data/content';

export interface IsoLayout {
  width: number;
  height: number;
  originX: number;
  originY: number;
  tileW: number;
  tileH: number;
}

export function gridToScreenPt(layout: IsoLayout, gx: number, gy: number): { x: number; y: number } {
  return {
    x: layout.originX + (gx - gy) * (layout.tileW * 0.5),
    y: layout.originY + (gx + gy) * (layout.tileH * 0.5),
  };
}

export function drawDiamondPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tw: number,
  th: number
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - th * 0.5);
  ctx.lineTo(cx + tw * 0.5, cy);
  ctx.lineTo(cx, cy + th * 0.5);
  ctx.lineTo(cx - tw * 0.5, cy);
  ctx.closePath();
}

/**
 * Rich Into-the-Breach atmospheric backdrop + bathymetric rings + floating mist motes
 */
export function drawAtmosphericBackdrop(
  ctx: CanvasRenderingContext2D,
  layout: IsoLayout,
  palette: BiomeDef,
  timeSec: number
): void {
  const { width, height, tileW, tileH } = layout;
  const center = gridToScreenPt(layout, 3.5, 3.5);

  const bgGrad = ctx.createRadialGradient(
    center.x,
    center.y - 20,
    tileW * 1.4,
    center.x,
    center.y + 40,
    Math.max(width, height) * 0.8
  );
  bgGrad.addColorStop(0, palette.oceanShallow);
  bgGrad.addColorStop(0.55, palette.oceanDeep);
  bgGrad.addColorStop(1, '#040a12');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle isometric tactical sea-chart grid lines in the deep backdrop
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 197, 240, 0.045)';
  ctx.lineWidth = 1;
  const step = tileW * 0.75;
  for (let i = -10; i <= 18; i++) {
    ctx.beginPath();
    ctx.moveTo(center.x + i * step - 600, center.y - 300);
    ctx.lineTo(center.x + i * step + 600, center.y + 300);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(center.x + i * step + 600, center.y - 300);
    ctx.lineTo(center.x + i * step - 600, center.y + 300);
    ctx.stroke();
  }

  // Animated concentric coastal sea swells radiating from the island slab
  for (let r = 0; r < 2; r++) {
    const phase = ((timeSec * 0.16 + r * 0.5) % 1);
    const alpha = Math.sin(phase * Math.PI) * 0.16;
    const expand = phase * 54;
    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(
      center.x,
      center.y + 26,
      tileW * 4.45 + expand,
      tileH * 4.45 + expand * 0.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Stratified Into-the-Breach diorama bedrock slab & subtle rim coordinates (A-H, 1-8)
 */
export function drawIslandDioramaBase(
  ctx: CanvasRenderingContext2D,
  layout: IsoLayout,
  themeId: BattleState['themeId'],
  timeSec: number
): void {
  const { tileW, tileH } = layout;
  const rightCorner = gridToScreenPt(layout, 7, 0);
  const bottomCorner = gridToScreenPt(layout, 7, 7);
  const leftCorner = gridToScreenPt(layout, 0, 7);

  const lX = leftCorner.x - tileW * 0.5;
  const lY = leftCorner.y + 12;
  const bX = bottomCorner.x;
  const bY = bottomCorner.y + tileH * 0.5 + 12;
  const rX = rightCorner.x + tileW * 0.5;
  const rY = rightCorner.y + 12;

  // Soft cast shadow on water beneath the entire floating island slab
  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 12, 0.58)';
  ctx.beginPath();
  ctx.moveTo(lX - 10, lY + 34);
  ctx.lineTo(bX, bY + 42);
  ctx.lineTo(rX + 10, rY + 34);
  ctx.lineTo(bX, bY + 14);
  ctx.closePath();
  ctx.fill();

  // Three stratified geological layers (Seawall cap -> Bedrock strata -> Abyssal foundation)
  const layers =
    themeId === 'kiln_flood'
      ? [
          { h: 7, left: '#533b2d', right: '#3a271d' },
          { h: 13, left: '#34241c', right: '#221712' },
          { h: 13, left: '#1a120e', right: '#110b08' },
        ]
      : themeId === 'railbreaker'
      ? [
          { h: 7, left: '#374151', right: '#232a36' },
          { h: 13, left: '#202631', right: '#151922' },
          { h: 13, left: '#11151d', right: '#090c11' },
        ]
      : [
          { h: 7, left: '#294057', right: '#1b2d40' },
          { h: 13, left: '#162739', right: '#0f1c2a' },
          { h: 13, left: '#0c1724', right: '#070f18' },
        ];

  let yOff = 0;
  for (const layer of layers) {
    // Left cliff face
    ctx.beginPath();
    ctx.moveTo(lX, lY + yOff);
    ctx.lineTo(bX, bY + yOff);
    ctx.lineTo(bX, bY + yOff + layer.h);
    ctx.lineTo(lX, lY + yOff + layer.h);
    ctx.closePath();
    ctx.fillStyle = layer.left;
    ctx.fill();

    // Right cliff face
    ctx.beginPath();
    ctx.moveTo(rX, rY + yOff);
    ctx.lineTo(bX, bY + yOff);
    ctx.lineTo(bX, bY + yOff + layer.h);
    ctx.lineTo(rX, rY + yOff + layer.h);
    ctx.closePath();
    ctx.fillStyle = layer.right;
    ctx.fill();

    // Seam highlight line between strata
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lX, lY + yOff + layer.h);
    ctx.lineTo(bX, bY + yOff + layer.h);
    ctx.lineTo(rX, rY + yOff + layer.h);
    ctx.stroke();

    yOff += layer.h;
  }

  // Animated bright seafoam waterline hugging the bottom edge of the island
  const foamPulse = 0.28 + Math.sin(timeSec * 2.2) * 0.1;
  ctx.strokeStyle = `rgba(186, 230, 253, ${foamPulse.toFixed(3)})`;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(lX - 2, lY + yOff + 1);
  ctx.lineTo(bX, bY + yOff + 1);
  ctx.lineTo(rX + 2, rY + yOff + 1);
  ctx.stroke();

  // Subtle tactical grid rim coordinates (A-H on top-right, 1-8 on top-left)
  ctx.font = '600 10px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(156, 180, 201, 0.42)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  for (let i = 0; i < 8; i++) {
    const ptX = gridToScreenPt(layout, i, 0);
    ctx.fillText(letters[i], ptX.x + tileW * 0.28, ptX.y - tileH * 0.52);
    const ptY = gridToScreenPt(layout, 0, i);
    ctx.fillText(String(i + 1), ptY.x - tileW * 0.28, ptY.y - tileH * 0.52);
  }
  ctx.restore();
}

/**
 * Draw a crisp beveled isometric tile with biome surface texture & clean edge highlights
 */
export function drawStyledTile(
  ctx: CanvasRenderingContext2D,
  tile: TileState,
  cx: number,
  cy: number,
  tw: number,
  th: number,
  palette: BiomeDef,
  themeId: BattleState['themeId'],
  timeSec: number
): void {
  const checker = (tile.x + tile.y) % 2 === 0;
  const w = tw - 1.5;
  const h = th - 0.8;

  if (tile.terrain === 'WATER') {
    const drop = 7;
    const wave = Math.sin(timeSec * 2.4 + tile.x * 0.9 + tile.y * 0.7) * 1.8;

    // Recessed water basin walls
    ctx.fillStyle = '#09243d';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, cy + drop);
    ctx.lineTo(cx, cy + h * 0.5 + drop);
    ctx.lineTo(cx, cy + h * 0.5 + drop + 8);
    ctx.lineTo(cx - w * 0.5, cy + drop + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#061a2e';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.5, cy + drop);
    ctx.lineTo(cx, cy + h * 0.5 + drop);
    ctx.lineTo(cx, cy + h * 0.5 + drop + 8);
    ctx.lineTo(cx + w * 0.5, cy + drop + 8);
    ctx.closePath();
    ctx.fill();

    // Translucent water surface with gradient depth
    const grad = ctx.createLinearGradient(cx - w * 0.4, cy - h * 0.4 + drop, cx + w * 0.4, cy + h * 0.4 + drop);
    grad.addColorStop(0, checker ? '#125587' : '#0f4975');
    grad.addColorStop(1, '#093152');
    drawDiamondPath(ctx, cx, cy + drop, w, h);
    ctx.fillStyle = grad;
    ctx.fill();

    // Shoreline foam highlight on upper edges
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Dual animated wave crests
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - tw * 0.2, cy + drop + wave - 2);
    ctx.quadraticCurveTo(cx - tw * 0.05, cy + drop - 5 + wave, cx + tw * 0.08, cy + drop + wave - 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.beginPath();
    ctx.moveTo(cx - tw * 0.06, cy + drop + 4 - wave * 0.6);
    ctx.quadraticCurveTo(cx + tw * 0.08, cy + drop + 1 - wave * 0.6, cx + tw * 0.2, cy + drop + 4 - wave * 0.6);
    ctx.stroke();
    return;
  }

  if (tile.terrain === 'CHASM') {
    const drop = 11;
    // Inner dark pit walls
    drawDiamondPath(ctx, cx, cy + drop, w, h);
    ctx.fillStyle = palette.chasmColor;
    ctx.fill();
    ctx.strokeStyle = themeId === 'railbreaker' ? 'rgba(234, 179, 8, 0.38)' : 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Inner abyssal chevron depth markings
    const glow = 0.22 + Math.sin(timeSec * 2.8 + tile.x * 1.1) * 0.14;
    ctx.strokeStyle =
      themeId === 'railbreaker'
        ? `rgba(250, 204, 21, ${glow.toFixed(3)})`
        : `rgba(45, 212, 191, ${glow.toFixed(3)})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx - tw * 0.16, cy + drop - 1);
    ctx.lineTo(cx, cy + drop + 5);
    ctx.lineTo(cx + tw * 0.16, cy + drop - 1);
    ctx.stroke();
    return;
  }

  // GROUND or RUBBLE extruded tile
  const depth = 13;
  const topColor =
    tile.terrain === 'RUBBLE'
      ? '#3c4959'
      : checker
      ? palette.groundLight
      : palette.groundDark;

  // Left extruded wall
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, cy);
  ctx.lineTo(cx, cy + h * 0.5);
  ctx.lineTo(cx, cy + h * 0.5 + depth);
  ctx.lineTo(cx - w * 0.5, cy + depth);
  ctx.closePath();
  ctx.fillStyle = palette.groundSide;
  ctx.fill();

  // Right extruded wall (darker for directional sunlight from top-left)
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.5, cy);
  ctx.lineTo(cx, cy + h * 0.5);
  ctx.lineTo(cx, cy + h * 0.5 + depth);
  ctx.lineTo(cx + w * 0.5, cy + depth);
  ctx.closePath();
  ctx.fillStyle = '#0b141f';
  ctx.fill();

  // Top face
  drawDiamondPath(ctx, cx, cy, w, h);
  ctx.fillStyle = topColor;
  ctx.fill();

  // Crisp top-left sunlit bevel highlight (Into the Breach signature crispness!)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.48, cy);
  ctx.lineTo(cx, cy - h * 0.48);
  ctx.lineTo(cx + w * 0.48, cy);
  ctx.stroke();

  // Outer crisp grid seam
  drawDiamondPath(ctx, cx, cy, w, h);
  ctx.strokeStyle = 'rgba(5, 12, 22, 0.72)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Biome-native subtle micro-detailing on ground tiles
  const hash = (tile.x * 17 + tile.y * 31) % 7;
  if (tile.terrain === 'GROUND') {
    ctx.save();
    if (themeId === 'salt_signal' && hash < 3) {
      // Concrete seawall expansion joint / dock plate
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.08)';
      ctx.lineWidth = 1;
      drawDiamondPath(ctx, cx, cy, w * 0.64, h * 0.64);
      ctx.stroke();
    } else if (themeId === 'kiln_flood' && hash < 3) {
      // Ceramic courtyard inlay tile
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.11)';
      ctx.lineWidth = 1;
      drawDiamondPath(ctx, cx, cy, w * 0.55, h * 0.55);
      ctx.stroke();
    } else if (themeId === 'railbreaker' && (tile.x % 2 === 0 || hash === 1)) {
      // Industrial steel deck bolts / rail tie marks
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.09)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.16, cy - th * 0.08);
      ctx.lineTo(cx + tw * 0.16, cy + th * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Rubble debris chunks
  if (tile.terrain === 'RUBBLE') {
    const sc = tw / 88;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    const rocks = [
      [-12, -3, 8, 5],
      [3, -5, 9, 5],
      [-5, 3, 10, 5],
      [8, 2, 6, 4],
    ];
    for (const [rx, ry, rw, rh] of rocks) {
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }
    ctx.restore();
  }
}

/**
 * Draw animated Into-the-Breach diagonal yellow/red hazard stripes clipped inside a diamond tile
 */
export function drawThreatenedTileOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tw: number,
  th: number,
  timeSec: number,
  isFocused: boolean,
  highContrast: boolean
): void {
  ctx.save();
  drawDiamondPath(ctx, cx, cy, tw - 5, th - 3);
  ctx.clip();

  // Base danger tint
  ctx.fillStyle = isFocused
    ? 'rgba(239, 68, 68, 0.42)'
    : highContrast
    ? 'rgba(239, 68, 68, 0.34)'
    : 'rgba(220, 38, 38, 0.28)';
  ctx.fill();

  // Animated diagonal caution hatch stripes (colorblind-safe & iconic ITB look!)
  const shift = (timeSec * 18) % 13;
  ctx.strokeStyle = isFocused ? 'rgba(254, 240, 138, 0.78)' : 'rgba(250, 204, 21, 0.54)';
  ctx.lineWidth = isFocused ? 3.2 : 2.3;
  for (let i = -tw; i <= tw; i += 13) {
    ctx.beginPath();
    ctx.moveTo(cx + i + shift - 24, cy - th * 0.6);
    ctx.lineTo(cx + i + shift + 24, cy + th * 0.6);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp outer perimeter border
  drawDiamondPath(ctx, cx, cy, tw - 5, th - 3);
  ctx.strokeStyle = isFocused ? '#fecaca' : '#ef4444';
  ctx.lineWidth = isFocused ? 2.6 : highContrast ? 2.2 : 1.7;
  ctx.stroke();
}

/**
 * Draw multi-faceted terraced isometric mountain / sea-stack with cast shadow
 */
export function drawMountainObstacle(
  ctx: CanvasRenderingContext2D,
  tile: TileState,
  cx: number,
  cy: number,
  tw: number,
  palette: BiomeDef
): void {
  const sc = tw / 88;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);

  // Ground cast shadow
  ctx.fillStyle = 'rgba(3, 8, 16, 0.45)';
  ctx.beginPath();
  ctx.ellipse(6, 4, 24, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Secondary rear flank peak
  ctx.fillStyle = palette.mountainSide;
  ctx.strokeStyle = '#070e18';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, -22);
  ctx.lineTo(-2, -6);
  ctx.lineTo(-14, 6);
  ctx.lineTo(-25, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main central peak — sunlit left facet
  ctx.fillStyle = palette.mountainTop;
  ctx.beginPath();
  ctx.moveTo(0, -37);
  ctx.lineTo(7, -14);
  ctx.lineTo(0, 12);
  ctx.lineTo(-23, -3);
  ctx.lineTo(-12, -20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shaded right facet
  ctx.fillStyle = palette.mountainSide;
  ctx.beginPath();
  ctx.moveTo(0, -37);
  ctx.lineTo(14, -18);
  ctx.lineTo(24, -3);
  ctx.lineTo(0, 12);
  ctx.lineTo(5, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp sunlit snow/salt ridge edge highlight
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-11, -19);
  ctx.lineTo(0, -35);
  ctx.lineTo(5, -15);
  ctx.stroke();

  if (tile.terrain === 'CRACKED_MOUNTAIN') {
    // Glowing amber structural fault lines
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-5, -24);
    ctx.lineTo(4, -13);
    ctx.lineTo(-3, -4);
    ctx.lineTo(5, 4);
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-5, -24);
    ctx.lineTo(4, -13);
    ctx.lineTo(-3, -4);
    ctx.lineTo(5, 4);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw crisp isometric Beacon Structures with glowing windows, shadows & integrated power cells
 */
export function drawStyledStructure(
  ctx: CanvasRenderingContext2D,
  tile: TileState,
  themeId: BattleState['themeId'],
  cx: number,
  cy: number,
  tw: number,
  timeSec: number,
  threatened: boolean
): void {
  const sc = tw / 88;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);

  // Cast shadow
  ctx.fillStyle = 'rgba(2, 6, 14, 0.5)';
  ctx.beginPath();
  ctx.ellipse(5, 6, 22, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Machined hexagonal plinth
  ctx.fillStyle = threatened
    ? '#4c1720'
    : themeId === 'kiln_flood'
    ? '#453123'
    : themeId === 'railbreaker'
    ? '#2b3342'
    : '#20354b';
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
  ctx.moveTo(0, -13);
  ctx.lineTo(20, -4);
  ctx.lineTo(20, 6);
  ctx.lineTo(0, 15);
  ctx.lineTo(-20, 6);
  ctx.lineTo(-20, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (themeId === 'kiln_flood') {
    if (tile.structureKind === 'SIGNAL_TOWER') {
      // Layered ceramic monsoon pagoda lighthouse
      ctx.strokeStyle = '#120a06';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = '#c86428';
      ctx.fillRect(-11, -14, 22, 16);
      ctx.strokeRect(-11, -14, 22, 16);
      ctx.fillStyle = '#9a4618';
      ctx.fillRect(0, -14, 11, 16);
      // Glazed jade eaves
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.moveTo(-17, -12);
      ctx.lineTo(0, -21);
      ctx.lineTo(17, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Upper chamber
      ctx.fillStyle = '#ebd0a7';
      ctx.fillRect(-7, -29, 14, 13);
      ctx.strokeRect(-7, -29, 14, 13);
      ctx.fillStyle = '#0f766e';
      ctx.beginPath();
      ctx.moveTo(-13, -27);
      ctx.lineTo(0, -37);
      ctx.lineTo(13, -27);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lantern glow
      const pulse = 0.72 + Math.sin(timeSec * 4 + tile.x) * 0.28;
      ctx.fillStyle = threatened ? `rgba(248,113,113,${pulse})` : `rgba(251,191,36,${pulse})`;
      ctx.beginPath();
      ctx.arc(0, -40, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#120a06';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-14, -19, 28, 21);
      ctx.strokeRect(-14, -19, 28, 21);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(0, -19, 14, 21);
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(-16, -23, 32, 5);
      ctx.strokeRect(-16, -23, 32, 5);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-9, -13, 6, 6);
      ctx.fillRect(3, -13, 6, 6);
    }
  } else if (themeId === 'railbreaker') {
    if (tile.structureKind === 'SIGNAL_TOWER') {
      ctx.strokeStyle = '#070c14';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = '#475569';
      ctx.fillRect(-10, -34, 20, 36);
      ctx.strokeRect(-10, -34, 20, 36);
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, -34, 10, 36);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-10, -20, 20, 4);
      ctx.fillRect(-10, -9, 20, 4);
      const pulse = 0.75 + Math.sin(timeSec * 5 + tile.x) * 0.25;
      ctx.fillStyle = threatened ? `rgba(239,68,68,${pulse})` : `rgba(250,204,21,${pulse})`;
      ctx.beginPath();
      ctx.arc(0, -28, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#070c14';
      ctx.lineWidth = 1.6;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-14, -19, 28, 21);
      ctx.strokeRect(-14, -19, 28, 21);
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, -19, 14, 21);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-11, -26, 6, 7);
      ctx.fillRect(5, -26, 6, 7);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-9, -13, 7, 5);
      ctx.fillRect(2, -13, 7, 5);
    }
  } else if (tile.structureKind === 'SIGNAL_TOWER') {
    // Iconic Coastal Lighthouse Tower with 2-tone cylindrical shading & beacon beam
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 1.7;
    ctx.fillStyle = '#e2edf7';
    ctx.beginPath();
    ctx.moveTo(-10, 3);
    ctx.lineTo(-6.5, -35);
    ctx.lineTo(6.5, -35);
    ctx.lineTo(10, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Shaded right half
    ctx.fillStyle = '#a7bfd4';
    ctx.beginPath();
    ctx.moveTo(0, -35);
    ctx.lineTo(6.5, -35);
    ctx.lineTo(10, 3);
    ctx.lineTo(0, 3);
    ctx.closePath();
    ctx.fill();

    // Signal orange hazard band
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-7.5, -22, 15, 7.5);
    ctx.strokeRect(-7.5, -22, 15, 7.5);

    // Gallery deck
    ctx.fillStyle = '#334155';
    ctx.fillRect(-9, -37, 18, 3.5);

    // Beacon lantern + rotating halo
    const pulse = 0.72 + Math.sin(timeSec * 4.2 + tile.x) * 0.28;
    ctx.fillStyle = threatened
      ? `rgba(239, 68, 68, ${(pulse * 0.35).toFixed(2)})`
      : `rgba(251, 191, 36, ${(pulse * 0.32).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -40, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = threatened ? '#f87171' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, -40, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -40, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (tile.structureKind === 'RELAY') {
    // Coastal Signal Relay Dish Building
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 1.6;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-11, -21, 22, 23);
    ctx.strokeRect(-11, -21, 22, 23);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, -21, 11, 23);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-7, -15, 14, 5);
    // Dish mast
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(0, -32);
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, -34, 8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else {
    // Reinforced Coastal Grid Bunker
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 1.6;
    ctx.fillStyle = '#b4c6d8';
    ctx.fillRect(-15, -17, 30, 19);
    ctx.strokeRect(-15, -17, 30, 19);
    ctx.fillStyle = '#7e97b0';
    ctx.fillRect(0, -17, 15, 19);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-15, -17, 30, 4.5);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-10, -9, 6, 5);
    ctx.fillRect(4, -9, 6, 5);
  }

  // Energy Shield Dome
  if (tile.structureShield) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -16, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Threatened pulsing warning beacon icon above endangered structure!
  if (threatened) {
    const warnBob = Math.sin(timeSec * 8) * 2.5;
    ctx.save();
    ctx.translate(0, -52 + warnBob);
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(9, 7);
    ctx.lineTo(-9, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 1);
    ctx.restore();
  }

  // Chunky Structure Power Grid HP pips
  const pipW = 8;
  const gap = 2;
  const totalW = tile.structureMaxHp * pipW + (tile.structureMaxHp - 1) * gap;
  ctx.fillStyle = 'rgba(5, 11, 20, 0.9)';
  ctx.fillRect(-totalW * 0.5 - 2, 9, totalW + 4, 7.5);
  for (let i = 0; i < tile.structureMaxHp; i++) {
    const px = -totalW * 0.5 + i * (pipW + gap);
    ctx.fillStyle = i < tile.structureHp ? (threatened ? '#ef4444' : '#fbbf24') : '#1b2c40';
    ctx.fillRect(px, 10.5, pipW, 4.5);
  }

  ctx.restore();
}

/**
 * High-craft multi-part isometric unit illustrations with ink outlines, directional shading,
 * live predicted-damage blinking HP bars, and clear turn-order badges.
 */
export function drawStyledUnit(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  cx: number,
  cy: number,
  tw: number,
  timeSec: number,
  opts: {
    isSelected: boolean;
    orderNum: number | null;
    flashAmt: number;
    isPlaybackActor: boolean;
    ghostAlpha?: number;
    previewHpAfter?: number | null;
  }
): void {
  const { isSelected, orderNum, flashAmt, isPlaybackActor, ghostAlpha = 1, previewHpAfter = null } = opts;
  const sc = tw / 88;
  const bob = unit.flying
    ? Math.sin(timeSec * 3.8 + unit.id) * 4.5 - 11
    : Math.sin(timeSec * 2.4 + unit.id * 1.3) * 1.2;
  const isSubmerged = (unit.statuses & STATUS_SUBMERGED) !== 0;
  const ySink = isSubmerged ? 7 : 0;

  ctx.save();
  ctx.globalAlpha = ghostAlpha;
  ctx.translate(cx, cy + bob + ySink);
  ctx.scale(sc, sc);

  // Crisp grounded contact shadow
  ctx.fillStyle = 'rgba(2, 6, 14, 0.58)';
  ctx.beginPath();
  ctx.ellipse(2, 6 - bob - ySink, 18, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Active playback attacker pulsing crimson ring
  if (isPlaybackActor) {
    const rp = 1 + Math.sin(timeSec * 12) * 0.12;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 4 - bob - ySink, 27 * rp, 13.5 * rp, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Selected unit crisp tactical ring
  if (isSelected) {
    const sp = 1 + Math.sin(timeSec * 5) * 0.05;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 4 - bob - ySink, 23 * sp, 11.5 * sp, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const bodyDim = unit.team === 'PLAYER' && unit.acted && !unit.bonusMoveAvailable ? 0.58 : 1;
  ctx.globalAlpha = ghostAlpha * bodyDim;

  // === UNIT SILHOUETTES (CRISP 3-TONE INDUSTRIAL MECHS & BIOME THREATS) ===
  if (unit.team === 'PLAYER') {
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 2;

    if (unit.defId === 'aegis_ram') {
      // Heavy Coastal Salvage Mech — broad shoulder pauldrons, visor slit, hydraulic ram fist
      ctx.fillStyle = '#334155';
      ctx.fillRect(-12, -3, 9, 11);
      ctx.strokeRect(-12, -3, 9, 11);
      ctx.fillRect(3, -3, 9, 11);
      ctx.strokeRect(3, -3, 9, 11);
      // Main armored chassis
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.roundRect(-16, -28, 32, 26, 6);
      ctx.fill();
      ctx.stroke();
      // Right shade panel
      ctx.fillStyle = '#c2410c';
      ctx.fillRect(2, -26, 13, 22);
      // Top-left sunlit highlight strip
      ctx.fillStyle = '#fdba74';
      ctx.fillRect(-13, -26, 14, 3);
      // White maritime identification stripe
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-14, -12, 28, 3.5);
      // Illuminated amber cockpit visor
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-10, -22, 20, 8);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-8, -20, 16, 4.5);
      // Heavy hydraulic ram shield arm
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(14, -20, 10, 14);
      ctx.strokeRect(14, -20, 10, 14);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(20, -18, 3, 10);
    } else if (unit.defId === 'tidehook') {
      // Agile Harpoon Skiff-Walker — sleek white/orange hull, harpoon rail & cyan optic
      ctx.fillStyle = '#475569';
      ctx.fillRect(-11, -2, 6, 9);
      ctx.fillRect(5, -2, 6, 9);
      ctx.fillStyle = '#eef4f8';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(18, -14);
      ctx.lineTo(13, 3);
      ctx.lineTo(-13, 3);
      ctx.lineTo(-18, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Shaded right facet
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(18, -14);
      ctx.lineTo(13, 3);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();
      // Orange bow trim
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, -25);
      ctx.lineTo(10, -14);
      ctx.lineTo(0, -6);
      ctx.lineTo(-10, -14);
      ctx.closePath();
      ctx.fill();
      // Harpoon grapple arm
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, -24);
      ctx.lineTo(18, -34);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, -15, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (unit.defId === 'kiln_golem') {
      // Terracotta Kintsugi Titan with gold lacquer fractures & jade furnace core
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(-13, -2, 9, 10);
      ctx.strokeRect(-13, -2, 9, 10);
      ctx.fillRect(4, -2, 9, 10);
      ctx.strokeRect(4, -2, 9, 10);
      ctx.fillStyle = '#c85a2c';
      ctx.beginPath();
      ctx.roundRect(-17, -29, 34, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(2, -27, 14, 24);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-12, -25);
      ctx.lineTo(-2, -15);
      ctx.lineTo(11, -20);
      ctx.stroke();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(0, -14, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (unit.defId === 'monsoon_weaver') {
      // Hovering Porcelain & Jade Talisman Drone
      ctx.fillStyle = '#f5f5f4';
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(20, -15);
      ctx.lineTo(0, 3);
      ctx.lineTo(-20, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d6d3d1';
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(20, -15);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(0, -15, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -15, 11.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (unit.defId === 'rail_shunter') {
      // Brass & Cast-Iron Locomotive Shunter with cowcatcher plow
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-17, -26, 34, 26, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(-11, -33, 9, 8);
      ctx.strokeRect(-11, -33, 9, 8);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-15, -14, 30, 4.5);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(6, -19, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(15, -9);
      ctx.lineTo(25, 2);
      ctx.lineTo(15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (unit.defId === 'gantry_crane') {
      // Industrial Gantry Walker with overhead yellow boom
      ctx.fillStyle = '#334155';
      ctx.fillRect(-15, -19, 30, 20);
      ctx.strokeRect(-15, -19, 30, 20);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -19, 15, 20);
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-6, -19);
      ctx.lineTo(15, -35);
      ctx.lineTo(15, -23);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, -10, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Artillery Platforms: Siren Mortar / Furnace Mortar / Steam Howitzer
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
      // Armored tracks
      ctx.fillStyle = '#334155';
      ctx.fillRect(-17, -6, 7, 13);
      ctx.strokeRect(-17, -6, 7, 13);
      ctx.fillRect(10, -6, 7, 13);
      ctx.strokeRect(10, -6, 7, 13);
      // Hull
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.roundRect(-15, -20, 30, 16, 4);
      ctx.fill();
      ctx.stroke();
      // Top bevel highlight
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-13, -19, 26, 3);
      // Angled mortar barrel
      ctx.save();
      ctx.translate(0, -18);
      ctx.rotate(-0.4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-6.5, -20, 13, 20);
      ctx.strokeRect(-6.5, -20, 13, 20);
      ctx.fillStyle = ringColor;
      ctx.fillRect(-6.5, -14, 13, 3.5);
      ctx.fillRect(-6.5, -7, 13, 3.5);
      ctx.restore();
    }
  } else {
    // === ENEMIES (HIGH-CONTRAST CHITIN / IRON / BIOLUMINESCENT SILHOUETTES) ===
    ctx.strokeStyle = '#050c14';
    ctx.lineWidth = 2;

    if (unit.defId === 'reef_leviathan') {
      ctx.fillStyle = '#13283c';
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(24, -20);
      ctx.lineTo(19, 6);
      ctx.lineTo(-19, 6);
      ctx.lineTo(-24, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath();
      ctx.moveTo(-14, -22);
      ctx.lineTo(-26, -42);
      ctx.lineTo(-6, -28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, -22);
      ctx.lineTo(26, -42);
      ctx.lineTo(6, -28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-9, -19, 6, 4.5);
      ctx.fillRect(3, -19, 6, 4.5);
    } else if (unit.defId === 'monsoon_sovereign') {
      ctx.fillStyle = '#064e3b';
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.lineTo(25, -18);
      ctx.lineTo(15, 5);
      ctx.lineTo(-15, 5);
      ctx.lineTo(-25, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -18, 12.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#6ee7b7';
      ctx.fillRect(-9, -22, 6, 4.5);
      ctx.fillRect(3, -22, 6, 4.5);
    } else if (unit.defId === 'iron_dreadnought') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-23, -36, 46, 40, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-21, -25, 42, 9);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-11, -12, 22, 7);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-9, -20, 3.8, 0, Math.PI * 2);
      ctx.arc(9, -20, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (unit.defId === 'volatile_polyp' || unit.defId === 'flash_imp' || unit.defId === 'boiler_bomb') {
      const shell =
        unit.defId === 'boiler_bomb'
          ? '#7f1d1d'
          : unit.defId === 'flash_imp'
          ? '#065f46'
          : '#0f5c57';
      const core = unit.defId === 'boiler_bomb' ? '#fb923c' : '#facc15';
      ctx.fillStyle = shell;
      ctx.beginPath();
      ctx.arc(0, -17, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, -17, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = unit.defId === 'boiler_bomb' ? '#ef4444' : '#2dd4bf';
      ctx.lineWidth = 2.2;
      for (const ox of [-8, 0, 8]) {
        ctx.beginPath();
        ctx.moveTo(ox, -4);
        ctx.lineTo(ox + Math.sin(timeSec * 5 + ox) * 2.4, 6);
        ctx.stroke();
      }
    } else if (unit.defId === 'abyssal_mortar' || unit.defId === 'mud_lobber' || unit.defId === 'furnace_lobber') {
      ctx.fillStyle =
        unit.defId === 'mud_lobber'
          ? '#5c4033'
          : unit.defId === 'furnace_lobber'
          ? '#3f3f46'
          : '#163554';
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.lineTo(-9, -30);
      ctx.lineTo(9, -30);
      ctx.lineTo(14, 4);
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
      ctx.ellipse(0, -30, 8.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (unit.defId === 'kelp_binder' || unit.defId === 'magnet_clamp') {
      ctx.fillStyle = unit.defId === 'magnet_clamp' ? '#572207' : '#114d49';
      ctx.beginPath();
      ctx.moveTo(0, -31);
      ctx.lineTo(17, -6);
      ctx.lineTo(11, 5);
      ctx.lineTo(-11, 5);
      ctx.lineTo(-17, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = unit.defId === 'magnet_clamp' ? '#f87171' : '#5eead4';
      ctx.beginPath();
      ctx.arc(0, -14, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (unit.defId === 'spore_spitter' || unit.defId === 'storm_heron' || unit.defId === 'rivet_gunner') {
      ctx.fillStyle =
        unit.defId === 'storm_heron'
          ? '#065f46'
          : unit.defId === 'rivet_gunner'
          ? '#374151'
          : '#18384a';
      ctx.beginPath();
      ctx.roundRect(-14, -26, 28, 26, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle =
        unit.defId === 'storm_heron'
          ? '#67e8f9'
          : unit.defId === 'rivet_gunner'
          ? '#ef4444'
          : '#a3e635';
      ctx.beginPath();
      ctx.arc(0, -14, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Melee Chargers: Barnacle Stalker / Silt Creeper / Clay Crusher / Scrap Crawler
      ctx.fillStyle =
        unit.defId === 'clay_crusher'
          ? '#78350f'
          : unit.defId === 'silt_creeper'
          ? '#115e59'
          : unit.defId === 'scrap_crawler'
          ? '#4c1818'
          : '#0d3b4a';
      ctx.beginPath();
      ctx.moveTo(0, -29);
      ctx.lineTo(16, -12);
      ctx.lineTo(13, 5);
      ctx.lineTo(-13, 5);
      ctx.lineTo(-16, -12);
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
      ctx.moveTo(0, -23);
      ctx.lineTo(8, -11);
      ctx.lineTo(0, -5);
      ctx.lineTo(-8, -11);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Hit white flash overlay
  if (flashAmt > 0) {
    ctx.globalAlpha = Math.min(0.88, flashAmt * 4.2);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -15, 17, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = ghostAlpha;

  // Energy Shield bubble
  if (unit.shield) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -14, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Status condition indicators (crisp dark-outlined badges above unit)
  let statusX = -14;
  const drawStatusDot = (bg: string, label: string) => {
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(statusX, -35, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#070e18';
    ctx.font = 'bold 8.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, statusX, -34.5);
    statusX += 13;
  };
  if ((unit.statuses & STATUS_FIRE) !== 0) drawStatusDot('#fb923c', 'F');
  if ((unit.statuses & STATUS_ACID) !== 0) drawStatusDot('#a3e635', 'A');
  if ((unit.statuses & STATUS_FROZEN) !== 0) drawStatusDot('#7dd3fc', 'I');
  if ((unit.statuses & STATUS_WEBBED) !== 0) drawStatusDot('#e879f9', 'W');

  // === CHUNKY INTO-THE-BREACH HP BAR WITH BLINKING DAMAGE PREVIEW ===
  const pipW = 8;
  const gap = 2;
  const totalW = unit.maxHp * pipW + (unit.maxHp - 1) * gap;
  const startX = -totalW * 0.5;
  ctx.fillStyle = 'rgba(5, 11, 20, 0.92)';
  ctx.fillRect(startX - 2.5, 7.5, totalW + 5, 8);
  ctx.strokeStyle = '#1e354d';
  ctx.lineWidth = 1;
  ctx.strokeRect(startX - 2.5, 7.5, totalW + 5, 8);

  const blinkOn = Math.sin(timeSec * 14) > 0;
  for (let i = 0; i < unit.maxHp; i++) {
    const isPreviewLoss =
      previewHpAfter !== null && i < unit.hp && i >= Math.max(0, previewHpAfter);
    if (isPreviewLoss) {
      ctx.fillStyle = blinkOn ? '#ef4444' : '#ffffff';
    } else if (i < unit.hp) {
      ctx.fillStyle = unit.team === 'PLAYER' ? '#22c55e' : '#f97316';
    } else {
      ctx.fillStyle = '#112031';
    }
    ctx.fillRect(startX + i * (pipW + gap), 9.2, pipW, 4.6);
  }

  // Alpha Elite golden star
  if (unit.isAlpha) {
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 2;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('★', -17, -26);
    ctx.fillText('★', -17, -26);
  }

  // Enemy Counter-Trait compact markers
  if (unit.team === 'ENEMY') {
    if (unit.traits?.includes('ANCHORED')) {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-25, -4, 13, 13);
      ctx.strokeRect(-25, -4, 13, 13);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 8.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚓', -18.5, 2.5);
    }
    if (unit.traits?.includes('REACTIVE_SHIELD') && !unit.reactiveShieldUsed) {
      ctx.fillStyle = '#082f49';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.3;
      ctx.fillRect(12, -4, 13, 13);
      ctx.strokeRect(12, -4, 13, 13);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('◈', 18.5, 2.5);
    }
    if ((unit.enrageBonus ?? 0) > 0) {
      ctx.fillStyle = '#7f1d1d';
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-27, -19, 21, 13);
      ctx.strokeRect(-27, -19, 21, 13);
      ctx.fillStyle = '#fef2f2';
      ctx.font = 'bold 8.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${unit.enrageBonus}`, -16.5, -12);
    }
  }

  // Iconic Into-the-Breach Enemy Attack Order Badge (1, 2, 3...)
  if (orderNum !== null) {
    ctx.fillStyle = unit.isAlpha ? '#d97706' : '#dc2626';
    ctx.strokeStyle = '#070e18';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(18, -37);
    ctx.lineTo(28, -27);
    ctx.lineTo(18, -17);
    ctx.lineTo(8, -27);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = unit.isAlpha ? '#fef08a' : '#fecaca';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(orderNum), 18, -26.5);
  }

  ctx.restore();
}

/**
 * Draw crisp beveled push/attack arrow with dark outline for 100% visibility on any biome
 */
export function drawCrispArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 3.2
): void {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const headLen = 10 + width * 0.6;
  ctx.save();
  ctx.lineCap = 'round';

  // Dark ink outer casing
  ctx.strokeStyle = 'rgba(5, 11, 20, 0.88)';
  ctx.lineWidth = width + 3;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Inner bright shaft
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Arrowhead
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(5, 11, 20, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(ang - 0.52), y2 - headLen * Math.sin(ang - 0.52));
  ctx.lineTo(x2 - headLen * Math.cos(ang + 0.52), y2 - headLen * Math.sin(ang + 0.52));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Compute shortest orthogonal step path for live MOVE preview line (pure BFS)
 */
export function computePreviewMovePath(
  state: BattleState,
  unit: UnitState,
  target: Vec2i
): Vec2i[] {
  if (unit.pos.x === target.x && unit.pos.y === target.y) return [unit.pos];
  const visited = new Set<string>([`${unit.pos.x},${unit.pos.y}`]);
  const parent = new Map<string, Vec2i>();
  const queue: Vec2i[] = [unit.pos];

  const dirs: Vec2i[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === target.x && cur.y === target.y) {
      const path: Vec2i[] = [];
      let p: Vec2i | undefined = cur;
      while (p) {
        path.push(p);
        p = parent.get(`${p.x},${p.y}`);
      }
      return path.reverse();
    }

    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) continue;
      const k = `${nx},${ny}`;
      if (visited.has(k)) continue;

      const tile = state.tiles[ny * 8 + nx];
      const blockedTerrain =
        !unit.flying &&
        (tile.terrain === 'MOUNTAIN' ||
          tile.terrain === 'CRACKED_MOUNTAIN' ||
          tile.terrain === 'CHASM' ||
          tile.structureHp > 0);
      if (blockedTerrain) continue;

      const occ = Object.values(state.units).find((u) => u.hp > 0 && u.pos.x === nx && u.pos.y === ny);
      if (occ && occ.team !== unit.team && !unit.flying) continue;

      visited.add(k);
      parent.set(k, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return [unit.pos, target];
}
