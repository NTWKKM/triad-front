import type { EnemyClassId, HeroClassId } from './types.js';

export type SpriteKey =
  | HeroClassId
  | EnemyClassId
  | 'heartstone'
  | 'pillar'
  | 'tree_oak'
  | 'tree_autumn';

export interface SpriteAsset {
  canvas: HTMLCanvasElement;
  flash: HTMLCanvasElement;
  width: number;
  height: number;
  /** Natural horizontal facing of the painted art: 1 = faces right, -1 = faces left, 0 = symmetric/front */
  naturalFacing: -1 | 0 | 1;
  /** Crop top percentage for clean square bust portraits */
  portraitTopFrac: number;
  /** Horizontal center percentage for bust portraits (0..1) */
  portraitCenterX: number;
  /** Fraction of sprite width used for square bust crop */
  portraitSpanFrac: number;
}

interface SheetSpec {
  url: string;
  entries: Array<{
    key: SpriteKey;
    naturalFacing: -1 | 0 | 1;
    portraitTopFrac?: number;
    portraitCenterX?: number;
    portraitSpanFrac?: number;
  }>;
  /** If true, softly fade bright warm/cool glow halos reachable from the border */
  softOuterGlow?: boolean;
  /** Minimum enclosed pure-white pocket area (px^2) to punch out as background hole */
  minHoleArea?: number;
}

const SHEET_SPECS: SheetSpec[] = [
  {
    url: './assets/art/sheet_heroes_a.jpg',
    softOuterGlow: true,
    minHoleArea: 28,
    entries: [
      { key: 'vanguard', naturalFacing: 1, portraitTopFrac: 0.04, portraitCenterX: 0.52, portraitSpanFrac: 0.7 },
      { key: 'sunblade', naturalFacing: 1, portraitTopFrac: 0.04, portraitCenterX: 0.45, portraitSpanFrac: 0.64 },
      { key: 'warden', naturalFacing: 0, portraitTopFrac: 0.03, portraitCenterX: 0.54, portraitSpanFrac: 0.72 },
    ],
  },
  {
    url: './assets/art/sheet_heroes_b.jpg',
    softOuterGlow: true,
    minHoleArea: 28,
    entries: [
      { key: 'archer', naturalFacing: 1, portraitTopFrac: 0.04, portraitCenterX: 0.44, portraitSpanFrac: 0.66 },
      { key: 'sapper', naturalFacing: 1, portraitTopFrac: 0.04, portraitCenterX: 0.54, portraitSpanFrac: 0.68 },
      { key: 'mortar', naturalFacing: 1, portraitTopFrac: 0.02, portraitCenterX: 0.54, portraitSpanFrac: 0.92 },
    ],
  },
  {
    url: './assets/art/sheet_enemies_a.jpg',
    softOuterGlow: true,
    minHoleArea: 28,
    entries: [
      { key: 'skirmisher', naturalFacing: 1 },
      { key: 'lancer', naturalFacing: 1 },
      { key: 'bomber', naturalFacing: 1 },
    ],
  },
  {
    url: './assets/art/sheet_enemies_b.jpg',
    softOuterGlow: true,
    minHoleArea: 28,
    entries: [
      { key: 'leech', naturalFacing: 0 },
      { key: 'colossus', naturalFacing: -1 },
    ],
  },
  {
    url: './assets/art/sheet_props.jpg',
    softOuterGlow: true,
    minHoleArea: 48,
    entries: [
      { key: 'heartstone', naturalFacing: 0 },
      { key: 'pillar', naturalFacing: 0 },
    ],
  },
  {
    url: './assets/art/sheet_trees.jpg',
    softOuterGlow: false,
    minHoleArea: 20,
    entries: [
      { key: 'tree_oak', naturalFacing: 0 },
      { key: 'tree_autumn', naturalFacing: 0 },
    ],
  },
];

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

/**
 * Removes pure/near-white background via border BFS flood-fill (preserving all
 * interior eyes, horns, armor highlights, and faces enclosed in dark ink),
 * punches out large enclosed pure-white gaps (bowstring triangles, branch gaps,
 * between legs), and softly defringes outer ink edges so zero white halo shows.
 */
function keyOutWhiteBackground(
  img: HTMLImageElement,
  softOuterGlow: boolean,
  minHoleArea: number
): HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const push = (idx: number) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  // Seed flood-fill from all 4 outer image borders
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    push(y * w);
    push(y * w + (w - 1));
  }

  // Pass 1: BFS from borders through white/near-white background
  while (head < tail) {
    const idx = queue[head++]!;
    const p = idx * 4;
    const r = d[p]!;
    const g = d[p + 1]!;
    const b = d[p + 2]!;
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const sat = maxC - minC;

    const isPureBg = minC >= 240 && sat <= 14;
    const isNearBg = minC >= 220 && sat <= 24;
    const isSoftGlow = softOuterGlow && maxC >= 244 && minC >= 198 && sat <= 56;

    if (!isPureBg && !isNearBg && !isSoftGlow) {
      continue;
    }

    if (isPureBg) {
      d[p + 3] = 0;
    } else if (isNearBg) {
      // Smoothly feather outer neutral fringe pixels
      const t = (240 - minC) / 20;
      d[p + 3] = Math.round(Math.max(0, Math.min(1, t)) * 120);
    } else {
      // Softly preserve translucent glow halo around fire/crystal/arrow without white box
      const glowAlpha = Math.max(0, Math.min(1, sat / 56)) * 0.72;
      d[p + 3] = Math.round(glowAlpha * 255);
    }

    // Only keep expanding flood-fill across fairly bright background pixels
    if (minC >= 232 && sat <= 20) {
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    } else if (isSoftGlow && minC >= 218) {
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }
  }

  // Pass 2: Punch out enclosed pure-white background gaps (branch gaps, leg gaps, bowstring loop)
  if (minHoleArea > 0) {
    const holeVisited = new Uint8Array(total);
    const comp = new Int32Array(total);
    for (let i = 0; i < total; i++) {
      if (holeVisited[i] || d[i * 4 + 3] === 0) continue;
      const p0 = i * 4;
      const r0 = d[p0]!;
      const g0 = d[p0 + 1]!;
      const b0 = d[p0 + 2]!;
      const min0 = Math.min(r0, g0, b0);
      const max0 = Math.max(r0, g0, b0);
      if (min0 < 245 || max0 - min0 > 7) continue;

      let cHead = 0;
      let cTail = 0;
      holeVisited[i] = 1;
      comp[cTail++] = i;
      while (cHead < cTail) {
        const cur = comp[cHead++]!;
        const x = cur % w;
        const y = (cur - x) / w;
        const neighbors = [
          x > 0 ? cur - 1 : -1,
          x < w - 1 ? cur + 1 : -1,
          y > 0 ? cur - w : -1,
          y < h - 1 ? cur + w : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const ni = neighbors[k]!;
          if (ni < 0 || holeVisited[ni] || d[ni * 4 + 3] === 0) continue;
          const np = ni * 4;
          const nr = d[np]!;
          const ng = d[np + 1]!;
          const nb = d[np + 2]!;
          const nMin = Math.min(nr, ng, nb);
          const nMax = Math.max(nr, ng, nb);
          if (nMin >= 242 && nMax - nMin <= 10) {
            holeVisited[ni] = 1;
            comp[cTail++] = ni;
          }
        }
      }

      if (cTail >= minHoleArea && cTail < total * 0.25) {
        for (let k = 0; k < cTail; k++) {
          d[comp[k]! * 4 + 3] = 0;
        }
      }
    }
  }

  // Pass 3: Gentle 1px white-fringe cleanup adjacent to transparent pixels
  const alphaCopy = new Uint8Array(total);
  for (let i = 0; i < total; i++) alphaCopy[i] = d[i * 4 + 3]!;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const a = alphaCopy[idx]!;
      if (a === 0) continue;
      const touchesTrans =
        alphaCopy[idx - 1] === 0 ||
        alphaCopy[idx + 1] === 0 ||
        alphaCopy[idx - w] === 0 ||
        alphaCopy[idx + w] === 0;
      if (!touchesTrans) continue;
      const p = idx * 4;
      const r = d[p]!;
      const g = d[p + 1]!;
      const b = d[p + 2]!;
      const minC = Math.min(r, g, b);
      const sat = Math.max(r, g, b) - minC;
      // Only remove neutral bright halo pixels; keep warm/cool glowing edges intact
      if (minC >= 200 && sat <= 20) {
        const keep = Math.max(0, (240 - minC) / 40);
        d[p + 3] = Math.round(a * keep * 0.45);
        // Slightly warm-darken remaining edge pixels toward espresso ink
        d[p] = Math.round(r * 0.72 + 42 * 0.28);
        d[p + 1] = Math.round(g * 0.72 + 35 * 0.28);
        d[p + 2] = Math.round(b * 0.72 + 28 * 0.28);
      } else if (minC >= 150 && sat <= 18 && a < 255) {
        d[p] = Math.round(r * 0.65 + 42 * 0.35);
        d[p + 1] = Math.round(g * 0.65 + 35 * 0.35);
        d[p + 2] = Math.round(b * 0.65 + 28 * 0.35);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

/**
 * Computes exact vertical cut columns splitting the sheet into `count` sprites
 * using the widest empty horizontal gutters near each equal partition.
 */
function findHorizontalSplits(canvas: HTMLCanvasElement, count: number): number[] {
  const w = canvas.width;
  const h = canvas.height;
  if (count <= 1) return [0, w];

  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, w, h).data;
  const colAlpha = new Float32Array(w);

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = 0; y < h; y++) {
      if (d[(y * w + x) * 4 + 3]! > 32) sum++;
    }
    colAlpha[x] = sum;
  }

  const cuts: number[] = [0];
  for (let i = 1; i < count; i++) {
    const ideal = Math.round((w * i) / count);
    const radius = Math.round((w / count) * 0.32);
    const lo = Math.max(cuts[i - 1]! + 16, ideal - radius);
    const hi = Math.min(w - 16, ideal + radius);

    // Find the midpoint of the widest completely empty (or lowest-density) run
    let bestCol = ideal;
    let bestRunLen = -1;
    let curStart = -1;
    for (let x = lo; x <= hi; x++) {
      if (colAlpha[x]! <= 1) {
        if (curStart < 0) curStart = x;
      } else if (curStart >= 0) {
        const len = x - curStart;
        if (len > bestRunLen) {
          bestRunLen = len;
          bestCol = Math.round((curStart + x) * 0.5);
        }
        curStart = -1;
      }
    }
    if (curStart >= 0) {
      const len = hi + 1 - curStart;
      if (len > bestRunLen) {
        bestRunLen = len;
        bestCol = Math.round((curStart + hi + 1) * 0.5);
      }
    }

    if (bestRunLen <= 0) {
      let minVal = Infinity;
      for (let x = lo; x <= hi; x++) {
        if (colAlpha[x]! < minVal) {
          minVal = colAlpha[x]!;
          bestCol = x;
        }
      }
    }

    cuts.push(bestCol);
  }
  cuts.push(w);
  return cuts;
}

function cropAndFlash(
  sheet: HTMLCanvasElement,
  x0: number,
  x1: number,
  meta: SheetSpec['entries'][number]
): SpriteAsset {
  const h = sheet.height;
  const ctx = sheet.getContext('2d', { willReadFrequently: true })!;
  const spanW = Math.max(1, x1 - x0);
  const d = ctx.getImageData(x0, 0, spanW, h).data;

  let minX = spanW;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < spanW; x++) {
      if (d[(y * spanW + x) * 4 + 3]! > 22) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) {
    const empty = createCanvas(4, 4);
    return {
      canvas: empty,
      flash: empty,
      width: 4,
      height: 4,
      naturalFacing: meta.naturalFacing,
      portraitTopFrac: meta.portraitTopFrac ?? 0.04,
      portraitCenterX: meta.portraitCenterX ?? 0.5,
      portraitSpanFrac: meta.portraitSpanFrac ?? 0.68,
    };
  }

  const pad = 4;
  const sx = Math.max(0, x0 + minX - pad);
  const sy = Math.max(0, minY - pad);
  const cw = Math.min(sheet.width - sx, maxX - minX + 1 + pad * 2);
  const ch = Math.min(sheet.height - sy, maxY - minY + 1 + pad * 2);

  const cropped = createCanvas(cw, ch);
  const cCtx = cropped.getContext('2d')!;
  cCtx.drawImage(sheet, sx, sy, cw, ch, 0, 0, cw, ch);

  const flash = createCanvas(cw, ch);
  const fCtx = flash.getContext('2d')!;
  fCtx.drawImage(cropped, 0, 0);
  fCtx.globalCompositeOperation = 'source-in';
  fCtx.fillStyle = '#FFF9E8';
  fCtx.fillRect(0, 0, cw, ch);

  return {
    canvas: cropped,
    flash,
    width: cw,
    height: ch,
    naturalFacing: meta.naturalFacing,
    portraitTopFrac: meta.portraitTopFrac ?? 0.04,
    portraitCenterX: meta.portraitCenterX ?? 0.5,
    portraitSpanFrac: meta.portraitSpanFrac ?? 0.68,
  };
}

function makePortraitDataUrl(asset: SpriteAsset): string {
  const size = 112;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  // Soft warm ink backdrop behind portrait bust
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#3C322A');
  grad.addColorStop(1, '#231C16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const srcSide = Math.max(asset.width * asset.portraitSpanFrac, asset.height * 0.46);
  const sx = Math.max(0, Math.min(asset.width - srcSide, asset.width * asset.portraitCenterX - srcSide * 0.5));
  const sy = Math.max(0, Math.min(asset.height - srcSide, asset.height * asset.portraitTopFrac));
  const actualSide = Math.min(srcSide, asset.width - sx, asset.height - sy);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(asset.canvas, sx, sy, actualSide, actualSide, 4, 4, size - 8, size - 8);
  return canvas.toDataURL('image/webp', 0.9);
}

export class SpriteAtlas {
  private sprites = new Map<SpriteKey, SpriteAsset>();
  private portraits = new Map<HeroClassId, string>();
  private readyListeners: Array<() => void> = [];
  private loadedSheets = 0;

  constructor() {
    this.loadAll();
  }

  onReady(cb: () => void): void {
    this.readyListeners.push(cb);
    if (this.loadedSheets >= SHEET_SPECS.length) cb();
  }

  get(key: SpriteKey): SpriteAsset | null {
    return this.sprites.get(key) ?? null;
  }

  getPortraitUrl(cls: HeroClassId): string | null {
    return this.portraits.get(cls) ?? null;
  }

  private notify(): void {
    for (const cb of this.readyListeners) cb();
  }

  private loadAll(): void {
    for (const spec of SHEET_SPECS) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const keyed = keyOutWhiteBackground(img, spec.softOuterGlow ?? true, spec.minHoleArea ?? 28);
          const splits = findHorizontalSplits(keyed, spec.entries.length);
          spec.entries.forEach((entry, idx) => {
            const x0 = splits[idx]!;
            const x1 = splits[idx + 1]!;
            const asset = cropAndFlash(keyed, x0, x1, entry);
            this.sprites.set(entry.key, asset);
            if (
              entry.key === 'vanguard' ||
              entry.key === 'sunblade' ||
              entry.key === 'warden' ||
              entry.key === 'archer' ||
              entry.key === 'sapper' ||
              entry.key === 'mortar'
            ) {
              this.portraits.set(entry.key, makePortraitDataUrl(asset));
            }
          });
        } catch {
          // Graceful fallback to vector rendering if canvas decoding fails
        } finally {
          this.loadedSheets++;
          this.notify();
        }
      };
      img.onerror = () => {
        this.loadedSheets++;
        this.notify();
      };
      img.src = spec.url;
    }
  }
}

export const spriteAtlas = new SpriteAtlas();
