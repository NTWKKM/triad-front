import { HERO_DEFS, ORDER_META } from './data.js';
import { classifyEnemyIntent, getReachableTiles, getSkillTargets, GRID_SIZE, inBounds } from './engine.js';
import { spriteAtlas, type SpriteKey } from './sprites.js';
import type { ActionEvent, BattleState, Pos, PreviewSummary, Tile, Unit } from './types.js';

const UNIT_HEIGHT_FACTOR: Record<SpriteKey, number> = {
  vanguard: 1.05,
  sunblade: 1.08,
  warden: 1.12,
  archer: 1.02,
  sapper: 0.99,
  mortar: 0.88,
  skirmisher: 1.02,
  lancer: 1.15,
  bomber: 1.01,
  leech: 1.12,
  colossus: 1.48,
  heartstone: 1.24,
  pillar: 1.20,
  tree_oak: 1.04,
  tree_autumn: 1.04,
};

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  shape: 'circle' | 'diamond' | 'leaf';
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface UnitAnim {
  vx: number; // visual grid x
  vy: number; // visual grid y
  hopZ: number;
  flash: number;
  shake: number;
  lungeX: number;
  lungeY: number;
}

interface LightningArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
}

interface CloudPuff {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

interface BiomePalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  grassTop: string;
  grassAlt: string;
  stoneTop: string;
  stoneAlt: string;
  forestTop: string;
  cliffLeft: string;
  cliffRight: string;
  cliffDeep: string;
  waterTop: string;
  waterDeep: string;
  ink: string;
  foliageA: string;
  foliageB: string;
}

const BIOMES: Record<BattleState['biome'], BiomePalette> = {
  meadow: {
    skyTop: '#C5DDE0',
    skyMid: '#DFEAE2',
    skyBot: '#F4E8CE',
    grassTop: '#88B472',
    grassAlt: '#7DA966',
    stoneTop: '#D8CEB6',
    stoneAlt: '#CEC2A7',
    forestTop: '#6A9A5B',
    cliffLeft: '#B39F82',
    cliffRight: '#8E795E',
    cliffDeep: '#65533E',
    waterTop: '#5FA7BA',
    waterDeep: '#3C7E94',
    ink: '#2A231C',
    foliageA: '#4E8247',
    foliageB: '#6FA35D',
  },
  canal: {
    skyTop: '#BCD4DC',
    skyMid: '#D8E7E6',
    skyBot: '#EFE5D0',
    grassTop: '#7EA977',
    grassAlt: '#739D6D',
    stoneTop: '#CFD0C6',
    stoneAlt: '#C1C2B7',
    forestTop: '#5F8F63',
    cliffLeft: '#9FA49C',
    cliffRight: '#788078',
    cliffDeep: '#525852',
    waterTop: '#4A9FB8',
    waterDeep: '#2C6F87',
    ink: '#22282B',
    foliageA: '#3D7150',
    foliageB: '#609B6B',
  },
  faultline: {
    skyTop: '#D5CFC3',
    skyMid: '#EAE0CD',
    skyBot: '#F4DAB8',
    grassTop: '#B5AE6F',
    grassAlt: '#A8A063',
    stoneTop: '#D4B999',
    stoneAlt: '#C8AA88',
    forestTop: '#8D9152',
    cliffLeft: '#B88D68',
    cliffRight: '#926A4A',
    cliffDeep: '#664730',
    waterTop: '#5897A6',
    waterDeep: '#376C7B',
    ink: '#2C2119',
    foliageA: '#6E743C',
    foliageB: '#959B58',
  },
  orchard: {
    skyTop: '#C9D6D0',
    skyMid: '#E6E4D4',
    skyBot: '#F6E1C4',
    grassTop: '#8EB068',
    grassAlt: '#82A45E',
    stoneTop: '#D8CCB4',
    stoneAlt: '#CCBFA6',
    forestTop: '#739850',
    cliffLeft: '#A99272',
    cliffRight: '#826C50',
    cliffDeep: '#5A4A35',
    waterTop: '#5C9FB2',
    waterDeep: '#397387',
    ink: '#26211A',
    foliageA: '#C2743E',
    foliageB: '#E09A4C',
  },
  citadel: {
    skyTop: '#8FA7BD',
    skyMid: '#C8CFD4',
    skyBot: '#F0D5B2',
    grassTop: '#7A997E',
    grassAlt: '#6E8E72',
    stoneTop: '#CFC9C2',
    stoneAlt: '#C1BAB2',
    forestTop: '#5C7E65',
    cliffLeft: '#90888A',
    cliffRight: '#6E666B',
    cliffDeep: '#4B444A',
    waterTop: '#5B8FB8',
    waterDeep: '#366085',
    ink: '#1E1B20',
    foliageA: '#466A5A',
    foliageB: '#669278',
  },
};

export class DioramaRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private dpr = 1;
  private tileW = 92;
  private tileH = 46;
  private originX = 640;
  private originY = 180;
  private cliffH = 38;
  private time = 0;
  private hitstop = 0;
  private trauma = 0;
  private pointerX = 0;
  private pointerY = 0;

  private bgImg: HTMLImageElement | null = null;
  private paperImg: HTMLImageElement | null = null;
  private paperPattern: CanvasPattern | null = null;

  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private arcs: LightningArc[] = [];
  private unitAnims = new Map<string, UnitAnim>();
  private clouds: CloudPuff[] = [];

  private resizeObserver: ResizeObserver;

  constructor(private mount: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.testid = 'game-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.mount.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    // Zero-GC particle ring buffer
    for (let i = 0; i < 160; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#fff',
        gravity: 0,
        shape: 'circle',
      });
    }

    // Soft drifting sky clouds
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: Math.random() * 1400,
        y: 80 + Math.random() * 540,
        w: 140 + Math.random() * 180,
        h: 36 + Math.random() * 44,
        speed: 8 + Math.random() * 14,
        alpha: 0.22 + Math.random() * 0.22,
      });
    }

    this.loadArt();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.mount);
    this.resize();
  }

  private loadArt(): void {
    const bg = new Image();
    bg.onload = () => {
      this.bgImg = bg;
    };
    bg.src = './assets/art/battle_sky_backdrop.jpg';

    const paper = new Image();
    paper.onload = () => {
      this.paperImg = paper;
      this.paperPattern = this.ctx.createPattern(paper, 'repeat');
    };
    paper.src = './assets/art/paper_grain_tile.jpg';
  }

  destroy(): void {
    this.resizeObserver.disconnect();
    this.canvas.remove();
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  resize(): void {
    const rect = this.mount.getBoundingClientRect();
    this.width = Math.max(320, rect.width || window.innerWidth);
    this.height = Math.max(240, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    // Reserve clean safe margins for top bar & bottom tactical dock with full back-row HP pip clearance
    const isNarrow = this.width < 680;
    const safeW = this.width * (isNarrow ? 0.94 : 0.78);
    const safeH = this.height * (isNarrow ? 0.54 : 0.58);
    const twByW = safeW / GRID_SIZE;
    const twByH = (safeH * 2) / (GRID_SIZE + 1.25);
    this.tileW = Math.max(40, Math.min(116, Math.min(twByW, twByH)));
    this.tileH = this.tileW * 0.5;
    this.cliffH = this.tileW * 0.46;

    const boardH = GRID_SIZE * this.tileH;
    this.originX = this.width * 0.5;
    this.originY = this.height * (isNarrow ? 0.46 : 0.495) - boardH * 0.48;
  }

  private iso(gx: number, gy: number, elev = 0): { x: number; y: number } {
    return {
      x: this.originX + (gx - gy) * (this.tileW * 0.5),
      y: this.originY + (gx + gy) * (this.tileH * 0.5) - elev * this.tileW * 0.48,
    };
  }

  screenToGrid(clientX: number, clientY: number, state: BattleState): Pos | null {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    this.pointerX = sx;
    this.pointerY = sy;

    // Test front-to-back accounting for tile elevation
    let best: Pos | null = null;
    for (let y = GRID_SIZE - 1; y >= 0; y--) {
      for (let x = GRID_SIZE - 1; x >= 0; x--) {
        const tile = state.grid[y]![x]!;
        const center = this.iso(x, y, Math.max(-0.14, tile.elevation));
        const dx = Math.abs(sx - center.x) / (this.tileW * 0.5);
        const dy = Math.abs(sy - center.y) / (this.tileH * 0.5);
        if (dx + dy <= 1.02) {
          best = { x, y };
          return best;
        }
      }
    }
    return best;
  }

  addEventsFeedback(events: ActionEvent[], state: BattleState): void {
    for (const ev of events) {
      const p = this.iso(ev.pos.x, ev.pos.y, 0.2);
      if (ev.type === 'slam') {
        this.trauma = Math.min(1, this.trauma + 0.55);
        this.hitstop = Math.max(this.hitstop, 0.055);
        this.spawnBurst(p.x, p.y - 10, '#E8D5B5', 14, 170, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 34, vy: -42, text: 'SLAM!', color: '#F7D89C', life: 0.9, maxLife: 0.9, scale: 1.2 });
      } else if (ev.type === 'fall_ko') {
        this.trauma = Math.min(1, this.trauma + 0.6);
        this.hitstop = Math.max(this.hitstop, 0.06);
        this.spawnBurst(p.x, p.y, '#FFFFFF', 18, 120, 'circle');
        this.floats.push({ x: p.x, y: p.y - 38, vy: -36, text: ev.text ?? 'DROP KO!', color: '#FDE4A6', life: 1.15, maxLife: 1.15, scale: 1.25 });
      } else if (ev.type === 'explode') {
        this.trauma = Math.min(1, this.trauma + 0.48);
        this.hitstop = Math.max(this.hitstop, 0.045);
        this.spawnBurst(p.x, p.y - 8, '#F26B3A', 16, 190, 'circle');
        this.spawnBurst(p.x, p.y - 8, '#F7C45C', 10, 120, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 42, vy: -48, text: ev.text ?? 'INFERNO!', color: '#FFBE7B', life: 0.95, maxLife: 0.95, scale: 1.18 });
      } else if (ev.type === 'conduct') {
        this.trauma = Math.min(1, this.trauma + 0.25);
        this.spawnBurst(p.x, p.y - 10, '#7CE0FF', 10, 140, 'diamond');
        const nextTile = this.iso(ev.pos.x + (Math.random() - 0.5) * 0.4, ev.pos.y + (Math.random() - 0.5) * 0.4, 0.4);
        this.arcs.push({ x1: p.x, y1: p.y - 26, x2: nextTile.x, y2: nextTile.y, life: 0.34, maxLife: 0.34 });
      } else if (ev.type === 'damage') {
        const u = state.units.find((x) => x.id === ev.targetId);
        if (u) {
          const anim = this.ensureAnim(u);
          anim.flash = 0.18;
          anim.shake = 0.24;
        }
        this.trauma = Math.min(1, this.trauma + 0.18);
        this.spawnBurst(p.x, p.y - 16, '#E86154', 7, 110, 'circle');
        this.floats.push({ x: p.x, y: p.y - 28, vy: -38, text: `-${ev.amount ?? 1}`, color: '#FFE8E6', life: 0.85, maxLife: 0.85, scale: 1.05 });
      } else if (ev.type === 'heal') {
        this.spawnBurst(p.x, p.y - 12, '#78DE9B', 8, 70, 'leaf');
        this.floats.push({ x: p.x, y: p.y - 30, vy: -30, text: `+${ev.amount ?? 1}`, color: '#B7F2C9', life: 0.85, maxLife: 0.85, scale: 1.0 });
      } else if (ev.type === 'shield') {
        this.spawnBurst(p.x, p.y - 14, '#F7D89C', 8, 90, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 34, vy: -26, text: ev.text ?? '+SHD', color: '#FCE5AC', life: 0.85, maxLife: 0.85, scale: 0.95 });
      } else if (ev.type === 'harmony_proc') {
        this.spawnBurst(p.x, p.y - 20, '#F7D89C', 12, 130, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 50, vy: -34, text: 'HARMONY +1', color: '#FFE599', life: 1.1, maxLife: 1.1, scale: 1.0 });
      } else if (ev.type === 'move' && ev.unitId) {
        const u = state.units.find((x) => x.id === ev.unitId);
        if (u) this.ensureAnim(u).hopZ = 0.55;
        this.spawnBurst(p.x, p.y + 4, '#DDD2BA', 5, 55, 'circle');
      } else if (ev.type === 'attack' && ev.unitId && ev.toPos) {
        const u = state.units.find((x) => x.id === ev.unitId);
        if (u) {
          const anim = this.ensureAnim(u);
          const dx = ev.toPos.x - ev.pos.x;
          const dy = ev.toPos.y - ev.pos.y;
          const len = Math.hypot(dx, dy) || 1;
          anim.lungeX = (dx / len) * 0.36;
          anim.lungeY = (dy / len) * 0.36;
        }
      } else if (ev.type === 'heartstone_hit') {
        this.trauma = Math.min(1, this.trauma + 0.65);
        this.hitstop = Math.max(this.hitstop, 0.06);
        this.spawnBurst(p.x, p.y - 24, '#F5B841', 18, 175, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 52, vy: -40, text: ev.text ?? 'HEART -1', color: '#FF9E96', life: 1.2, maxLife: 1.2, scale: 1.25 });
      } else if (ev.type === 'pillar_break' || ev.type === 'collapse') {
        this.trauma = Math.min(1, this.trauma + 0.45);
        this.spawnBurst(p.x, p.y, '#B9A68B', 16, 160, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 34, vy: -36, text: ev.text ?? 'CRACK!', color: '#F0DEC0', life: 0.9, maxLife: 0.9, scale: 1.05 });
      } else if (ev.type === 'spawn_block') {
        this.trauma = Math.min(1, this.trauma + 0.35);
        this.spawnBurst(p.x, p.y - 8, '#D6A8FF', 12, 130, 'diamond');
        this.floats.push({ x: p.x, y: p.y - 38, vy: -36, text: ev.text ?? 'BLOCKED!', color: '#F7D89C', life: 1.0, maxLife: 1.0, scale: 1.12 });
      } else if (ev.type === 'swap' && ev.toPos) {
        const p2 = this.iso(ev.toPos.x, ev.toPos.y, 0.2);
        this.arcs.push({ x1: p.x, y1: p.y - 16, x2: p2.x, y2: p2.y - 16, life: 0.4, maxLife: 0.4 });
        this.spawnBurst(p.x, p.y - 14, '#7CCDF5', 10, 110, 'diamond');
        this.spawnBurst(p2.x, p2.y - 14, '#7CCDF5', 10, 110, 'diamond');
      }
    }
  }

  private ensureAnim(u: Unit): UnitAnim {
    let a = this.unitAnims.get(u.id);
    if (!a) {
      a = { vx: u.x, vy: u.y, hopZ: 0, flash: 0, shake: 0, lungeX: 0, lungeY: 0 };
      this.unitAnims.set(u.id, a);
    }
    return a;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    shape: Particle['shape']
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const pt = this.particles[i]!;
      if (pt.active) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.75);
      pt.active = true;
      pt.x = x + (Math.random() - 0.5) * 10;
      pt.y = y + (Math.random() - 0.5) * 6;
      pt.vx = Math.cos(ang) * spd;
      pt.vy = Math.sin(ang) * spd * 0.65 - 45;
      pt.size = 2.8 + Math.random() * 3.8;
      pt.life = 0.4 + Math.random() * 0.42;
      pt.maxLife = pt.life;
      pt.color = color;
      pt.gravity = shape === 'leaf' ? 40 : 210;
      pt.shape = shape;
      spawned++;
    }
  }

  render(state: BattleState, preview: PreviewSummary | null, rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
    }
    const simDt = this.hitstop > 0 ? dt * 0.12 : dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    const shakeMag = this.trauma * this.trauma * 10;
    const shakeX = (Math.random() * 2 - 1) * shakeMag;
    const shakeY = (Math.random() * 2 - 1) * shakeMag;

    // Gentle floating island breathing bob
    const floatBob = Math.sin(this.time * 0.9) * 3.5;

    // Smooth unit visual interpolation
    for (const u of state.units) {
      const a = this.ensureAnim(u);
      const rate = 1 - Math.exp(-simDt * 14);
      a.vx += (u.x - a.vx) * rate;
      a.vy += (u.y - a.vy) * rate;
      a.hopZ = Math.max(0, a.hopZ - simDt * 2.2);
      a.flash = Math.max(0, a.flash - dt);
      a.shake = Math.max(0, a.shake - dt);
      a.lungeX *= Math.exp(-simDt * 14);
      a.lungeY *= Math.exp(-simDt * 14);
    }

    // Update clouds
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > this.width + 60) {
        c.x = -c.w - 40;
      }
    }

    // Update particles
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i]!;
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
    }

    // Ambient floating pollen/petals
    if (Math.random() < dt * 4.5) {
      this.spawnBurst(
        this.width * (0.15 + Math.random() * 0.7),
        this.height * (0.18 + Math.random() * 0.55),
        state.biome === 'orchard' ? '#F2B880' : '#FFF4D6',
        1,
        24,
        'leaf'
      );
    }

    // Update floating texts
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!;
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.96;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i]!.life -= dt;
      if (this.arcs[i]!.life <= 0) this.arcs.splice(i, 1);
    }

    const pal = BIOMES[state.biome];
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Sky backdrop (painted artwork + fallback watercolor wash)
    this.drawBackdrop(ctx, pal);

    // 2. Apply subtle camera shake + island levitation bob
    ctx.save();
    ctx.translate(shakeX, shakeY + floatBob);

    // 3. Soft drifting mist under the floating island + orbiting ruin pebbles
    this.drawIslandUnderside(ctx, state, pal);

    // 4. Compute interactive overlays
    const selectedHero = state.units.find((u) => u.id === state.selectedUnitId && u.hp > 0 && u.team === 'player');
    const moveSet = new Set<string>();
    const skillTargetSet = new Set<string>();
    const previewAffectedSet = new Set<string>();
    const enemyDangerSet = new Set<string>();
    const heartDangerSet = new Set<string>();
    const spawnRiftSet = new Set<string>();

    for (const sp of state.pendingSpawns) spawnRiftSet.add(`${sp.x},${sp.y}`);

    if (state.phase === 'playing' && !state.isEnemyActing && selectedHero) {
      if (state.actionMode === 'move' && !selectedHero.moved) {
        for (const p of getReachableTiles(state, selectedHero)) moveSet.add(`${p.x},${p.y}`);
      } else if ((state.actionMode === 'skill0' || state.actionMode === 'skill1') && !selectedHero.acted && selectedHero.heroClass) {
        const idx = state.actionMode === 'skill0' ? 0 : 1;
        const skill = HERO_DEFS[selectedHero.heroClass].skills[idx];
        for (const p of getSkillTargets(state, selectedHero, skill)) skillTargetSet.add(`${p.x},${p.y}`);
      }
    }
    if (preview?.valid) {
      for (const p of preview.affectedTiles) previewAffectedSet.add(`${p.x},${p.y}`);
    }
    for (const u of state.units) {
      if (u.team === 'enemy' && u.hp > 0 && u.intent) {
        const isHeart = classifyEnemyIntent(state, u) === 'heartstone';
        for (const p of u.intent.affectedTiles) {
          enemyDangerSet.add(`${p.x},${p.y}`);
          if (isHeart) heartDangerSet.add(`${p.x},${p.y}`);
        }
      }
    }

    // 5. Draw tiles + props + units back-to-front (painter's algorithm)
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y]![x]!;
        const key = `${x},${y}`;
        const isHover = state.hoverPos?.x === x && state.hoverPos?.y === y;
        if (tile.terrain !== 'chasm') {
          this.drawTile(
            ctx,
            state,
            tile,
            pal,
            moveSet.has(key),
            skillTargetSet.has(key),
            previewAffectedSet.has(key),
            enemyDangerSet.has(key),
            heartDangerSet.has(key),
            spawnRiftSet.has(key),
            isHover
          );
        } else if (isHover && skillTargetSet.has(key)) {
          this.drawChasmOutline(ctx, x, y);
        }
      }
    }

    // 6. Draw water cascades off front/edge water tiles
    this.drawWaterfalls(ctx, state, pal);

    // 7. Depth-sorted Props & Units
    type DrawItem = { sort: number; draw: () => void };
    const drawList: DrawItem[] = [];

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y]![x]!;
        if (tile.terrain === 'pillar') {
          drawList.push({
            sort: x + y + 0.1,
            draw: () => this.drawPillar(ctx, tile, pal),
          });
        } else if (tile.terrain === 'heartstone') {
          drawList.push({
            sort: x + y + 0.12,
            draw: () => this.drawHeartstone(ctx, tile, state, pal),
          });
        } else if (tile.terrain === 'forest') {
          drawList.push({
            sort: x + y + 0.08,
            draw: () => this.drawTrees(ctx, tile, state.biome, pal),
          });
        }
      }
    }

    const activeEnemies = state.units.filter((u) => u.team === 'enemy' && u.hp > 0);
    const enemyOrderMap = new Map<string, number>();
    activeEnemies.forEach((en, idx) => enemyOrderMap.set(en.id, idx + 1));

    for (const u of state.units) {
      if (u.hp <= 0) continue;
      const a = this.ensureAnim(u);
      drawList.push({
        sort: a.vx + a.vy + 0.3,
        draw: () => this.drawUnit(ctx, u, a, state.selectedUnitId === u.id, pal, enemyOrderMap.get(u.id)),
      });
    }

    drawList.sort((a, b) => a.sort - b.sort);
    for (const item of drawList) item.draw();

    // 8. Enemy telegraphed intent arrows
    this.drawEnemyIntents(ctx, state, enemyOrderMap);

    // 9. Live Skill Preview push/pull/swap trajectory arrows + callout badges
    if (preview?.valid) {
      this.drawPreviewOverlay(ctx, preview);
    }

    // 10. Active move trajectory preview line
    if (selectedHero && state.actionMode === 'move' && state.hoverPos && moveSet.has(`${state.hoverPos.x},${state.hoverPos.y}`)) {
      this.drawMovePreviewLine(ctx, selectedHero, state.hoverPos);
    }

    // 11. Lightning arcs & VFX particles
    this.drawArcs(ctx);
    this.drawParticles(ctx);
    this.drawFloatingTexts(ctx);

    ctx.restore();

    // 12. Subtle hand-pressed watercolor paper grain blend
    if (this.paperPattern) {
      ctx.save();
      ctx.globalAlpha = 0.085;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = this.paperPattern;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, pal: BiomePalette): void {
    if (this.bgImg) {
      // Cover fit with subtle parallax shift from pointer
      const px = ((this.pointerX / this.width) - 0.5) * 14;
      const py = ((this.pointerY / this.height) - 0.5) * 10;
      const imgAspect = this.bgImg.width / this.bgImg.height;
      const viewAspect = this.width / this.height;
      let dw = this.width * 1.06;
      let dh = dw / imgAspect;
      if (viewAspect < imgAspect) {
        dh = this.height * 1.06;
        dw = dh * imgAspect;
      }
      ctx.drawImage(this.bgImg, (this.width - dw) / 2 - px, (this.height - dh) / 2 - py, dw, dh);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, this.height);
      grad.addColorStop(0, pal.skyTop);
      grad.addColorStop(0.55, pal.skyMid);
      grad.addColorStop(1, pal.skyBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Soft atmospheric sunlit glow behind island
    const sunGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.44,
      this.width * 0.05,
      this.width * 0.5,
      this.height * 0.44,
      this.width * 0.5
    );
    sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.34)');
    sunGrad.addColorStop(1, 'rgba(255, 248, 224, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Drifting painterly clouds
    for (const c of this.clouds) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 250, 240, ${c.alpha})`;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - c.w * 0.25, c.y + 8, c.w * 0.32, c.h * 0.38, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + c.w * 0.26, c.y + 6, c.w * 0.35, c.h * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawIslandUnderside(ctx: CanvasRenderingContext2D, state: BattleState, pal: BiomePalette): void {
    const bottom = this.iso(GRID_SIZE - 1, GRID_SIZE - 1);
    const hw = this.tileW * 0.5;
    const hh = this.tileH * 0.5;

    ctx.save();
    // Soft airy cloud bank drifting directly beneath the floating island
    const mistY = bottom.y + this.cliffH * 1.45;
    const mist = ctx.createRadialGradient(bottom.x, mistY, hw * 0.4, bottom.x, mistY, this.tileW * 3.8);
    mist.addColorStop(0, 'rgba(255, 252, 245, 0.46)');
    mist.addColorStop(0.55, 'rgba(244, 240, 232, 0.22)');
    mist.addColorStop(1, 'rgba(244, 240, 232, 0)');
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.ellipse(bottom.x, mistY, this.tileW * 3.8, this.tileH * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting detached floating rubble pebbles below the island
    for (let i = 0; i < 6; i++) {
      const ang = this.time * (0.28 + (i % 3) * 0.08) + i * 1.15;
      const rx = bottom.x + Math.cos(ang) * this.tileW * (1.8 + (i % 2) * 0.9);
      const ry = bottom.y + this.cliffH * (0.9 + (i % 3) * 0.35) + Math.sin(this.time * 1.8 + i) * 5;
      const sz = 5 + (i % 3) * 3.2;
      ctx.fillStyle = i % 2 === 0 ? pal.cliffLeft : pal.cliffRight;
      ctx.strokeStyle = 'rgba(42, 35, 28, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rx, ry - sz * 0.6);
      ctx.lineTo(rx + sz, ry);
      ctx.lineTo(rx, ry + sz * 0.9);
      ctx.lineTo(rx - sz, ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Tapered organic stepped cliff underside strictly underneath actual solid tiles (no wings on chasm corners!)
    const strataH = this.cliffH * 0.92;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y]![x]!;
        if (tile.terrain === 'chasm') continue;
        const exposesLeft = y === GRID_SIZE - 1 || state.grid[y + 1]?.[x]?.terrain === 'chasm';
        const exposesRight = x === GRID_SIZE - 1 || state.grid[y]?.[x + 1]?.terrain === 'chasm';
        if (!exposesLeft && !exposesRight) continue;

        const c = this.iso(x, y, tile.terrain === 'water' ? -0.1 : tile.elevation);
        const topY = c.y + this.cliffH * 0.65;
        const distCenter = Math.hypot(x - 3, y - 3);
        const h1 = strataH * (0.72 + Math.max(0, 1 - distCenter * 0.22) * 0.72 + tile.decorSeed * 0.22);
        const inset = this.tileW * 0.14;

        // Left tapering rock facet
        if (exposesLeft) {
          ctx.fillStyle = pal.cliffLeft;
          ctx.beginPath();
          ctx.moveTo(c.x - hw, topY);
          ctx.lineTo(c.x, topY + hh);
          ctx.lineTo(c.x - inset * 0.5, topY + hh + h1);
          ctx.lineTo(c.x - hw + inset, topY + h1 * 0.62);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(42, 35, 28, 0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Warm lit stone band
          ctx.fillStyle = 'rgba(255, 244, 222, 0.14)';
          ctx.beginPath();
          ctx.moveTo(c.x - hw, topY + 2);
          ctx.lineTo(c.x, topY + hh + 2);
          ctx.lineTo(c.x, topY + hh + h1 * 0.28);
          ctx.lineTo(c.x - hw + inset * 0.35, topY + h1 * 0.22);
          ctx.closePath();
          ctx.fill();
        }

        // Right deeper shadow facet
        if (exposesRight) {
          ctx.fillStyle = pal.cliffRight;
          ctx.beginPath();
          ctx.moveTo(c.x + hw, topY);
          ctx.lineTo(c.x, topY + hh);
          ctx.lineTo(c.x + inset * 0.5, topY + hh + h1);
          ctx.lineTo(c.x + hw - inset, topY + h1 * 0.64);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(32, 24, 18, 0.28)';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Deep under-ledge shadow
          ctx.fillStyle = pal.cliffDeep;
          ctx.beginPath();
          ctx.moveTo(c.x + inset * 0.2, topY + hh + h1 * 0.44);
          ctx.lineTo(c.x + hw - inset * 0.7, topY + h1 * 0.35);
          ctx.lineTo(c.x + hw - inset, topY + h1 * 0.64);
          ctx.lineTo(c.x + inset * 0.5, topY + hh + h1);
          ctx.closePath();
          ctx.fill();
        }

        // Organic hanging vines & roots off lush exposed rock faces
        if (tile.terrain !== 'water' && tile.decorSeed > 0.44) {
          const sway = Math.sin(this.time * 1.7 + x * 1.9 + y * 1.3) * 3.5;
          const vx = exposesLeft ? c.x - hw * 0.34 : c.x + hw * 0.34;
          const vy = topY + hh * 0.62;
          const vlen = h1 * (0.6 + tile.decorSeed * 0.62);
          ctx.strokeStyle = tile.decorSeed > 0.7 ? '#48763E' : '#5D4732';
          ctx.lineWidth = 1.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(vx, vy);
          ctx.quadraticCurveTo(vx + sway * 0.5, vy + vlen * 0.52, vx + sway, vy + vlen);
          ctx.stroke();
          if (tile.decorSeed > 0.7) {
            ctx.fillStyle = '#5E9450';
            ctx.beginPath();
            ctx.ellipse(vx + sway * 0.62, vy + vlen * 0.58, 3, 1.7, 0.5, 0, Math.PI * 2);
            ctx.ellipse(vx + sway, vy + vlen, 2.5, 1.5, -0.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    ctx.restore();
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    state: BattleState,
    tile: Tile,
    pal: BiomePalette,
    isMove: boolean,
    isSkillTarget: boolean,
    isPreviewHit: boolean,
    isDanger: boolean,
    isHeartDanger: boolean,
    isSpawnRift: boolean,
    isHover: boolean
  ): void {
    const { x, y } = tile;
    const elev = tile.terrain === 'water' ? -0.1 : tile.elevation;
    const c = this.iso(x, y, elev);
    const hw = this.tileW * 0.5;
    const hh = this.tileH * 0.5;
    const alt = (x + y) % 2 === 0;

    // Determine visible front cliff faces
    const showLeftFace = y === GRID_SIZE - 1 || state.grid[y + 1]?.[x]?.terrain === 'chasm' || state.grid[y + 1]?.[x]?.terrain === 'water';
    const showRightFace = x === GRID_SIZE - 1 || state.grid[y]?.[x + 1]?.terrain === 'chasm' || state.grid[y]?.[x + 1]?.terrain === 'water';
    const faceH = tile.terrain === 'water' ? this.cliffH * 0.58 : this.cliffH * 0.86;

    // Left cliff face
    if (showLeftFace && tile.terrain !== 'water') {
      ctx.fillStyle = pal.cliffLeft;
      ctx.beginPath();
      ctx.moveTo(c.x - hw, c.y);
      ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + faceH);
      ctx.lineTo(c.x - hw, c.y + faceH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(42, 35, 28, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Moss overhang lip
      ctx.fillStyle = tile.terrain === 'stone' ? '#A89F8A' : '#58824B';
      ctx.beginPath();
      ctx.moveTo(c.x - hw, c.y);
      ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + 6);
      ctx.lineTo(c.x - hw, c.y + 6);
      ctx.closePath();
      ctx.fill();
    }

    // Right cliff face
    if (showRightFace && tile.terrain !== 'water') {
      ctx.fillStyle = pal.cliffRight;
      ctx.beginPath();
      ctx.moveTo(c.x + hw, c.y);
      ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + faceH);
      ctx.lineTo(c.x + hw, c.y + faceH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(42, 35, 28, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = tile.terrain === 'stone' ? '#8C8370' : '#456B3A';
      ctx.beginPath();
      ctx.moveTo(c.x + hw, c.y);
      ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + 6);
      ctx.lineTo(c.x + hw, c.y + 6);
      ctx.closePath();
      ctx.fill();
    }

    // Top diamond fill
    let topColor = alt ? pal.grassTop : pal.grassAlt;
    if (tile.terrain === 'stone' || tile.terrain === 'pillar' || tile.terrain === 'heartstone') {
      topColor = alt ? pal.stoneTop : pal.stoneAlt;
    } else if (tile.terrain === 'forest') {
      topColor = pal.forestTop;
    } else if (tile.terrain === 'water') {
      topColor = pal.waterTop;
    }

    ctx.beginPath();
    ctx.moveTo(c.x, c.y - hh);
    ctx.lineTo(c.x + hw, c.y);
    ctx.lineTo(c.x, c.y + hh);
    ctx.lineTo(c.x - hw, c.y);
    ctx.closePath();
    ctx.fillStyle = topColor;
    ctx.fill();

    // Subtle hand-inked border
    ctx.strokeStyle = 'rgba(42, 35, 28, 0.24)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Sculpted sunlit top-left bevel highlight on solid diorama tiles
    if (tile.terrain !== 'water') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.24)';
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(c.x - hw + 5, c.y - 1);
      ctx.lineTo(c.x, c.y - hh + 2.5);
      ctx.lineTo(c.x + hw - 5, c.y - 1);
      ctx.stroke();
      ctx.restore();
    }

    // Terrain detail micro-art
    if (tile.terrain === 'water') {
      const wave = Math.sin(this.time * 2.6 + x * 1.1 + y * 0.8) * 4;
      // Soft shoreline foam along land edges
      const hasLandN = y > 0 && state.grid[y - 1]?.[x]?.terrain !== 'water' && state.grid[y - 1]?.[x]?.terrain !== 'chasm';
      const hasLandW = x > 0 && state.grid[y]?.[x - 1]?.terrain !== 'water' && state.grid[y]?.[x - 1]?.terrain !== 'chasm';
      ctx.strokeStyle = 'rgba(232, 249, 255, 0.56)';
      ctx.lineWidth = 2.2;
      if (hasLandN) {
        ctx.beginPath();
        ctx.moveTo(c.x + 2, c.y - hh + 3);
        ctx.lineTo(c.x + hw - 5, c.y - 1);
        ctx.stroke();
      }
      if (hasLandW) {
        ctx.beginPath();
        ctx.moveTo(c.x - hw + 5, c.y - 1);
        ctx.lineTo(c.x - 2, c.y - hh + 3);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(c.x - hw * 0.35 + wave, c.y - hh * 0.12);
      ctx.lineTo(c.x + hw * 0.18 + wave, c.y - hh * 0.12);
      ctx.moveTo(c.x - hw * 0.12 - wave * 0.7, c.y + hh * 0.22);
      ctx.lineTo(c.x + hw * 0.32 - wave * 0.7, c.y + hh * 0.22);
      ctx.stroke();
    } else if (tile.terrain === 'meadow') {
      // Painterly grass tufts & scattered tiny wildflowers
      ctx.strokeStyle = 'rgba(54, 86, 40, 0.36)';
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      const gxOff = (tile.decorSeed - 0.5) * hw * 0.55;
      const gyOff = ((tile.decorSeed * 7) % 1 - 0.5) * hh * 0.45;
      ctx.beginPath();
      ctx.moveTo(c.x + gxOff, c.y + gyOff);
      ctx.lineTo(c.x + gxOff - 2.5, c.y + gyOff - 5);
      ctx.moveTo(c.x + gxOff, c.y + gyOff);
      ctx.lineTo(c.x + gxOff + 2.5, c.y + gyOff - 4.2);
      ctx.stroke();
      if (tile.decorSeed > 0.52) {
        ctx.fillStyle = tile.decorSeed > 0.78 ? 'rgba(255, 224, 152, 0.85)' : 'rgba(255, 250, 232, 0.8)';
        ctx.beginPath();
        ctx.arc(c.x - hw * 0.22, c.y + 3, 2, 0, Math.PI * 2);
        ctx.arc(c.x + hw * 0.14, c.y - 4, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (tile.terrain === 'stone' || tile.terrain === 'pillar' || tile.terrain === 'heartstone') {
      // Subtle sculpted flagstone paving lines & moss corner speck
      ctx.strokeStyle = 'rgba(92, 80, 62, 0.22)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(c.x - hw * 0.46, c.y + hh * 0.04);
      ctx.lineTo(c.x + hw * 0.46, c.y + hh * 0.04);
      ctx.moveTo(c.x - hw * 0.12, c.y - hh * 0.34);
      ctx.lineTo(c.x + hw * 0.14, c.y + hh * 0.36);
      ctx.stroke();
      if (tile.decorSeed > 0.58 && tile.terrain === 'stone') {
        ctx.fillStyle = 'rgba(104, 146, 78, 0.45)';
        ctx.beginPath();
        ctx.ellipse(c.x - hw * 0.28, c.y - hh * 0.16, 4.5, 2.2, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hazards (Oil / Fire / Cracked / Bloom)
    if (tile.hazard === 'oil') {
      ctx.save();
      ctx.fillStyle = 'rgba(26, 20, 32, 0.88)';
      ctx.beginPath();
      ctx.ellipse(c.x - 1, c.y + 1, hw * 0.58, hh * 0.48, -0.1, 0, Math.PI * 2);
      ctx.ellipse(c.x + hw * 0.24, c.y + hh * 0.08, hw * 0.26, hh * 0.22, 0.3, 0, Math.PI * 2);
      ctx.ellipse(c.x - hw * 0.26, c.y - hh * 0.08, hw * 0.22, hh * 0.18, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(14, 10, 18, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Iridescent petrol-violet sheen arc
      const oilShift = Math.sin(this.time * 1.9 + x + y) * 2;
      ctx.strokeStyle = 'rgba(142, 112, 198, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x - 5 + oilShift, c.y - 1, hw * 0.23, 0.3, 2.3);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(84, 182, 178, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x + 6 - oilShift * 0.5, c.y + 2, hw * 0.14, 3.2, 5.1);
      ctx.stroke();
      ctx.restore();
    } else if (tile.hazard === 'fire') {
      const flick = Math.sin(this.time * 12 + x * 2.1 + y) * 3.5;
      ctx.fillStyle = 'rgba(235, 92, 42, 0.55)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, hw * 0.62, hh * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F26B3A';
      ctx.beginPath();
      ctx.moveTo(c.x - 10, c.y + 2);
      ctx.quadraticCurveTo(c.x - 4, c.y - 18 - flick, c.x, c.y - 12 - flick);
      ctx.quadraticCurveTo(c.x + 6, c.y - 22 + flick, c.x + 10, c.y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FCD977';
      ctx.beginPath();
      ctx.moveTo(c.x - 5, c.y + 2);
      ctx.quadraticCurveTo(c.x, c.y - 12 - flick * 0.5, c.x + 5, c.y + 2);
      ctx.closePath();
      ctx.fill();
    } else if (tile.hazard === 'cracked') {
      ctx.strokeStyle = '#332820';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x - hw * 0.45, c.y - hh * 0.1);
      ctx.lineTo(c.x - 4, c.y + 2);
      ctx.lineTo(c.x + 8, c.y - hh * 0.28);
      ctx.moveTo(c.x - 4, c.y + 2);
      ctx.lineTo(c.x + hw * 0.35, c.y + hh * 0.32);
      ctx.stroke();
    } else if (tile.hazard === 'bloom') {
      ctx.fillStyle = 'rgba(110, 205, 130, 0.35)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, hw * 0.62, hh * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      const sway = Math.sin(this.time * 2.2 + x + y) * 1.5;
      ctx.fillStyle = '#FFF5D6';
      ctx.beginPath();
      ctx.arc(c.x - 9 + sway, c.y - 2, 3, 0, Math.PI * 2);
      ctx.arc(c.x + 8 - sway, c.y + 3, 2.8, 0, Math.PI * 2);
      ctx.arc(c.x + sway, c.y - 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E8A840';
      ctx.beginPath();
      ctx.arc(c.x - 9 + sway, c.y - 2, 1.2, 0, Math.PI * 2);
      ctx.arc(c.x + 8 - sway, c.y + 3, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Emerging Wave Spawn Rift telegraph (Into the Breach blockable spawn!)
    if (isSpawnRift) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 4.2 + x + y);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 1, hw * (0.44 + pulse * 0.08), hh * (0.44 + pulse * 0.08), 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(118, 52, 168, ${0.24 + pulse * 0.18})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(242, 198, 255, ${0.75 + pulse * 0.25})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.lineDashOffset = -this.time * 14;
      ctx.stroke();
      ctx.setLineDash([]);
      // Rising diamond arrow icon inside the rift
      ctx.fillStyle = '#F7D89C';
      ctx.strokeStyle = '#2B173D';
      ctx.lineWidth = 1.4;
      const lift = Math.sin(this.time * 4.5 + x) * 2.5;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 7 - lift);
      ctx.lineTo(c.x + 6, c.y + 1 - lift);
      ctx.lineTo(c.x - 6, c.y + 1 - lift);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Enemy telegraphed danger tile hatching (Into the Breach striped warning pad!)
    if (isDanger) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 2);
      ctx.lineTo(c.x + hw - 3, c.y);
      ctx.lineTo(c.x, c.y + hh - 2);
      ctx.lineTo(c.x - hw + 3, c.y);
      ctx.closePath();
      ctx.fillStyle = isHeartDanger ? 'rgba(220, 48, 42, 0.36)' : 'rgba(217, 75, 67, 0.22)';
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = isHeartDanger ? 'rgba(255, 224, 130, 0.52)' : 'rgba(217, 62, 52, 0.44)';
      ctx.lineWidth = 2.4;
      const stripeShift = (this.time * 18) % 14;
      for (let i = -hw * 1.4; i <= hw * 1.4; i += 14) {
        ctx.beginPath();
        ctx.moveTo(c.x + i + stripeShift - 20, c.y - hh);
        ctx.lineTo(c.x + i + stripeShift + 20, c.y + hh);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 2);
      ctx.lineTo(c.x + hw - 3, c.y);
      ctx.lineTo(c.x, c.y + hh - 2);
      ctx.lineTo(c.x - hw + 3, c.y);
      ctx.closePath();
      ctx.strokeStyle = isHeartDanger ? '#FFE082' : 'rgba(217, 68, 58, 0.9)';
      ctx.lineWidth = isHeartDanger ? 2.4 : 1.7;
      ctx.stroke();
      ctx.restore();
    }

    // Tactical highlight overlays (high-contrast indie clarity!)
    if (isMove) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 2.5);
      ctx.lineTo(c.x + hw - 4, c.y);
      ctx.lineTo(c.x, c.y + hh - 2.5);
      ctx.lineTo(c.x - hw + 4, c.y);
      ctx.closePath();
      ctx.fillStyle = isHover ? 'rgba(56, 178, 172, 0.56)' : 'rgba(64, 168, 164, 0.34)';
      ctx.fill();
      ctx.strokeStyle = isHover ? '#FFFFFF' : 'rgba(218, 252, 248, 0.88)';
      ctx.lineWidth = isHover ? 2.6 : 1.6;
      ctx.stroke();
      // Subtle center dot so movement reach reads instantly on bright stone AND grass
      ctx.fillStyle = isHover ? '#FFFFFF' : 'rgba(232, 255, 250, 0.72)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, isHover ? 3.5 : 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (isSkillTarget) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 2);
      ctx.lineTo(c.x + hw - 3, c.y);
      ctx.lineTo(c.x, c.y + hh - 2);
      ctx.lineTo(c.x - hw + 3, c.y);
      ctx.closePath();
      ctx.fillStyle = isHover ? 'rgba(242, 178, 56, 0.56)' : 'rgba(242, 178, 56, 0.28)';
      ctx.fill();
      ctx.strokeStyle = isHover ? '#FFFBEB' : 'rgba(255, 224, 152, 0.92)';
      ctx.lineWidth = isHover ? 2.7 : 1.8;
      ctx.stroke();
      ctx.restore();
    }

    if (isPreviewHit) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 1);
      ctx.lineTo(c.x + hw - 2, c.y);
      ctx.lineTo(c.x, c.y + hh - 1);
      ctx.lineTo(c.x - hw + 2, c.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(247, 216, 156, 0.38)';
      ctx.fill();
      ctx.strokeStyle = '#FFF7DE';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    if (isHover && !isMove && !isSkillTarget) {
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - hh + 2);
      ctx.lineTo(c.x + hw - 3, c.y);
      ctx.lineTo(c.x, c.y + hh - 2);
      ctx.lineTo(c.x - hw + 3, c.y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  private drawChasmOutline(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const c = this.iso(x, y, 0);
    const hw = this.tileW * 0.5;
    const hh = this.tileH * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(247, 216, 156, 0.8)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - hh);
    ctx.lineTo(c.x + hw, c.y);
    ctx.lineTo(c.x, c.y + hh);
    ctx.lineTo(c.x - hw, c.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private drawWaterfalls(ctx: CanvasRenderingContext2D, state: BattleState, pal: BiomePalette): void {
    const hw = this.tileW * 0.5;
    const hh = this.tileH * 0.5;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = state.grid[y]![x]!;
        if (t.terrain !== 'water') continue;
        const c = this.iso(x, y, -0.1);
        const dropLeft = y === GRID_SIZE - 1 || state.grid[y + 1]?.[x]?.terrain === 'chasm';
        const dropRight = x === GRID_SIZE - 1 || state.grid[y]?.[x + 1]?.terrain === 'chasm';
        const len = this.cliffH * 2.15;
        if (dropLeft) {
          const grad = ctx.createLinearGradient(0, c.y, 0, c.y + len);
          grad.addColorStop(0, pal.waterTop);
          grad.addColorStop(0.6, 'rgba(130, 212, 232, 0.55)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(c.x - hw * 0.85, c.y + hh * 0.15);
          ctx.lineTo(c.x - hw * 0.12, c.y + hh * 0.88);
          ctx.lineTo(c.x - hw * 0.12, c.y + hh * 0.88 + len);
          ctx.lineTo(c.x - hw * 0.85, c.y + hh * 0.15 + len);
          ctx.closePath();
          ctx.fill();
        }
        if (dropRight) {
          const grad = ctx.createLinearGradient(0, c.y, 0, c.y + len);
          grad.addColorStop(0, pal.waterDeep);
          grad.addColorStop(0.6, 'rgba(130, 212, 232, 0.45)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(c.x + hw * 0.12, c.y + hh * 0.88);
          ctx.lineTo(c.x + hw * 0.85, c.y + hh * 0.15);
          ctx.lineTo(c.x + hw * 0.85, c.y + hh * 0.15 + len);
          ctx.lineTo(c.x + hw * 0.12, c.y + hh * 0.88 + len);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  private drawPillar(ctx: CanvasRenderingContext2D, tile: Tile, pal: BiomePalette): void {
    const c = this.iso(tile.x, tile.y, tile.elevation);
    const cracked = (tile.pillarHp ?? 2) <= 1;
    const sprite = spriteAtlas.get('pillar');

    // Ground contact shadow
    ctx.fillStyle = 'rgba(28, 22, 18, 0.3)';
    ctx.beginPath();
    ctx.ellipse(c.x + 5, c.y + 5, this.tileW * 0.32, this.tileH * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    if (sprite) {
      const drawH = this.tileW * UNIT_HEIGHT_FACTOR.pillar;
      const drawW = drawH * (sprite.width / sprite.height);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (cracked) {
        ctx.translate(c.x, c.y + 9);
        ctx.rotate(0.045);
        ctx.drawImage(sprite.canvas, -drawW * 0.5, -drawH, drawW, drawH);
      } else {
        ctx.drawImage(sprite.canvas, c.x - drawW * 0.5, c.y + 9 - drawH, drawW, drawH);
      }
      if (cracked) {
        ctx.strokeStyle = 'rgba(38, 24, 16, 0.92)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-drawW * 0.24, -drawH * 0.68);
        ctx.lineTo(drawW * 0.02, -drawH * 0.44);
        ctx.lineTo(-drawW * 0.14, -drawH * 0.24);
        ctx.moveTo(drawW * 0.02, -drawH * 0.44);
        ctx.lineTo(drawW * 0.24, -drawH * 0.56);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Fallback vector pillar
    const w = this.tileW * 0.25;
    const h = this.tileW * 0.56;
    ctx.fillStyle = '#DDD2BC';
    ctx.beginPath();
    ctx.moveTo(c.x - w, c.y + 2);
    ctx.lineTo(c.x, c.y + w * 0.5);
    ctx.lineTo(c.x, c.y - h + w * 0.5);
    ctx.lineTo(c.x - w, c.y - h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#A89B84';
    ctx.beginPath();
    ctx.moveTo(c.x + w, c.y + 2);
    ctx.lineTo(c.x, c.y + w * 0.5);
    ctx.lineTo(c.x, c.y - h + w * 0.5);
    ctx.lineTo(c.x + w, c.y - h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#EDE4D1';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - h - w * 0.5);
    ctx.lineTo(c.x + w, c.y - h);
    ctx.lineTo(c.x, c.y - h + w * 0.5);
    ctx.lineTo(c.x - w, c.y - h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawTrees(ctx: CanvasRenderingContext2D, tile: Tile, biome: BattleState['biome'], pal: BiomePalette): void {
    const c = this.iso(tile.x, tile.y, tile.elevation);
    const key: SpriteKey = biome === 'orchard' ? 'tree_autumn' : 'tree_oak';
    const sprite = spriteAtlas.get(key);

    if (sprite) {
      const sway = Math.sin(this.time * 1.45 + tile.x * 1.3 + tile.y * 0.9) * 0.024;
      const drawH = this.tileW * UNIT_HEIGHT_FACTOR[key] * (0.9 + tile.decorSeed * 0.16);
      const drawW = drawH * (sprite.width / sprite.height);

      // Soft leafy shadow beneath canopy
      ctx.fillStyle = 'rgba(24, 34, 18, 0.28)';
      ctx.beginPath();
      ctx.ellipse(c.x + 5, c.y + 4, this.tileW * 0.36, this.tileH * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(c.x, c.y + 9);
      ctx.transform(1, 0, sway, 1, 0, 0);
      if (tile.decorSeed > 0.5) ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite.canvas, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
      return;
    }

    // Fallback vector trees
    const sway = Math.sin(this.time * 1.9 + tile.x * 1.4 + tile.y) * 2.4;
    const drawMiniTree = (ox: number, oy: number, s: number, col: string) => {
      ctx.fillStyle = 'rgba(30, 38, 24, 0.22)';
      ctx.beginPath();
      ctx.ellipse(c.x + ox + 4 * s, c.y + oy + 2 * s, 11 * s, 5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6D4C35';
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(c.x + ox - 2.6 * s, c.y + oy - 16 * s, 5.2 * s, 17 * s, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(c.x + ox + sway * s, c.y + oy - 24 * s, 11.5 * s, 0, Math.PI * 2);
      ctx.arc(c.x + ox - 7 * s + sway * s * 0.85, c.y + oy - 19 * s, 7.5 * s, 0, Math.PI * 2);
      ctx.arc(c.x + ox + 7.5 * s + sway * s * 0.9, c.y + oy - 19.5 * s, 7 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(c.x + ox + sway * s, c.y + oy - 24 * s, 11.5 * s, Math.PI * 1.05, Math.PI * 2.02);
      ctx.stroke();
    };
    drawMiniTree(-this.tileW * 0.24, -4, 0.82, pal.foliageA);
    drawMiniTree(this.tileW * 0.22, -6, 0.98, pal.foliageB);
  }

  private drawHeartstone(ctx: CanvasRenderingContext2D, tile: Tile, state: BattleState, pal: BiomePalette): void {
    const c = this.iso(tile.x, tile.y, tile.elevation);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.6);
    const hover = Math.sin(this.time * 2.2) * 3;
    const sprite = spriteAtlas.get('heartstone');

    // Warm sanctuary aura ring
    const aura = ctx.createRadialGradient(c.x, c.y - this.tileW * 0.5, 4, c.x, c.y - this.tileW * 0.45, this.tileW * 0.82);
    aura.addColorStop(0, `rgba(252, 212, 110, ${0.38 + pulse * 0.18})`);
    aura.addColorStop(0.55, `rgba(247, 190, 78, ${0.14 + pulse * 0.08})`);
    aura.addColorStop(1, 'rgba(247, 206, 106, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(c.x, c.y - this.tileW * 0.48, this.tileW * 0.82, 0, Math.PI * 2);
    ctx.fill();

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(28, 22, 18, 0.3)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 7, this.tileW * 0.36, this.tileH * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    if (sprite) {
      const drawH = this.tileW * UNIT_HEIGHT_FACTOR.heartstone;
      const drawW = drawH * (sprite.width / sprite.height);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite.canvas, c.x - drawW * 0.5, c.y + 10 - drawH, drawW, drawH);
      ctx.restore();
    } else {
      // Fallback vector Heartstone
      ctx.fillStyle = '#E6DEC8';
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 1, this.tileW * 0.26, this.tileH * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const oy = c.y - 26 + hover;
      const w = this.tileW * 0.16;
      const h = this.tileW * 0.34;
      ctx.fillStyle = '#F7C85A';
      ctx.beginPath();
      ctx.moveTo(c.x, oy - h);
      ctx.lineTo(c.x + w, oy);
      ctx.lineTo(c.x, oy + h * 0.65);
      ctx.lineTo(c.x - w, oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Orbiting mini HP shards around the glowing crystal
    const oy = c.y - this.tileW * 0.68 + hover * 0.5;
    const shards = Math.max(0, state.heartstoneHp);
    for (let i = 0; i < shards; i++) {
      const ang = this.time * 1.45 + (i / Math.max(1, state.heartstoneMaxHp)) * Math.PI * 2;
      const sx = c.x + Math.cos(ang) * this.tileW * 0.38;
      const sy = oy + Math.sin(ang) * this.tileH * 0.24;
      ctx.fillStyle = '#FFF5CC';
      ctx.strokeStyle = '#7A4B10';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawUnit(
    ctx: CanvasRenderingContext2D,
    unit: Unit,
    anim: UnitAnim,
    isSelected: boolean,
    pal: BiomePalette,
    enemyOrder?: number
  ): void {
    const gx = anim.vx + anim.lungeX;
    const gy = anim.vy + anim.lungeY;
    const tileElev =
      inBounds(Math.round(unit.x), Math.round(unit.y)) ? Math.max(-0.1, 0.04) : 0;
    const c = this.iso(gx, gy, tileElev);
    const hopOffset = Math.sin(anim.hopZ * Math.PI) * 18;
    const shakeX = anim.shake > 0 ? (Math.random() - 0.5) * 8 : 0;
    const isFloating = unit.enemyClass === 'leech';
    const seed = unit.x * 1.7 + unit.y * 2.3;
    const floatBob = isFloating ? Math.sin(this.time * 2.8 + seed) * 4.5 - 3 : 0;
    const scale = Math.max(0.68, this.tileW / 86);
    const ux = c.x + shakeX;
    const feetY = c.y + 6 * scale - hopOffset + floatBob;

    // Selection halo ring
    if (isSelected) {
      ctx.save();
      const pulse = 1 + Math.sin(this.time * 4.5) * 0.05;
      ctx.strokeStyle = '#FFF6D6';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 3, this.tileW * 0.34 * pulse, this.tileH * 0.34 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = unit.order ? ORDER_META[unit.order].color : '#E29A30';
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.restore();
    }

    // Grounded contact shadow
    const shadowW = (unit.isBoss ? 30 : 21) * scale * (1 - hopOffset * 0.014);
    ctx.fillStyle = unit.team === 'player' ? 'rgba(26, 22, 16, 0.38)' : 'rgba(32, 18, 18, 0.42)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 5 * scale, shadowW, shadowW * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Determine painted sprite key
    const spriteKey: SpriteKey | null =
      unit.team === 'player' && unit.heroClass
        ? unit.heroClass
        : unit.enemyClass ?? null;
    const sprite = spriteKey ? spriteAtlas.get(spriteKey) : null;

    let spriteTopOffset = (unit.isBoss ? 68 : 54) * scale;

    ctx.save();
    if (unit.team === 'player' && unit.acted) {
      ctx.globalAlpha = 0.66;
    }

    if (sprite && spriteKey) {
      const drawH = this.tileW * UNIT_HEIGHT_FACTOR[spriteKey];
      const drawW = drawH * (sprite.width / sprite.height);
      const breathY = 1 + Math.sin(this.time * 3.0 + seed) * (isFloating ? 0.018 : 0.025);
      const breathX = 1 / Math.sqrt(breathY);

      // Compute screen-space horizontal facing direction (prefer intent target direction for enemies!)
      const fx = unit.team === 'enemy' && unit.intent ? unit.intent.target.x - unit.x : unit.facing.x;
      const fy = unit.team === 'enemy' && unit.intent ? unit.intent.target.y - unit.y : unit.facing.y;
      const screenDir = fx - fy;
      let flipX = 1;
      if (sprite.naturalFacing !== 0) {
        if (Math.abs(screenDir) > 0.1) {
          flipX = Math.sign(screenDir) === sprite.naturalFacing ? 1 : -1;
        } else if (unit.team === 'enemy' && sprite.naturalFacing === 1) {
          flipX = -1;
        }
      }

      // Subtle shield dome behind/around unit
      if (unit.shield > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 224, 162, 0.92)';
        ctx.fillStyle = 'rgba(247, 216, 156, 0.18)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(ux, feetY - drawH * 0.46, drawH * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.translate(ux, feetY);
      ctx.scale(flipX * breathX, breathY);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite.canvas, -drawW * 0.5, -drawH, drawW, drawH);

      if (anim.flash > 0) {
        ctx.globalAlpha = Math.min(0.88, anim.flash * 5.2);
        ctx.drawImage(sprite.flash, -drawW * 0.5, -drawH, drawW, drawH);
      }

      spriteTopOffset = drawH + 4 * scale;
    } else {
      // Fallback vector sprite before images finish decoding
      ctx.translate(ux, feetY - 4 * scale);
      ctx.scale(scale, scale);
      if (unit.team === 'player' && unit.heroClass) {
        this.drawHeroSprite(ctx, unit.heroClass, anim.flash > 0, pal.ink);
      } else if (unit.enemyClass) {
        this.drawEnemySprite(ctx, unit.enemyClass, anim.flash > 0, pal.ink);
      }
      if (unit.shield > 0) {
        ctx.strokeStyle = 'rgba(247, 216, 156, 0.92)';
        ctx.fillStyle = 'rgba(247, 216, 156, 0.16)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, -18, unit.isBoss ? 30 : 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();

    // Crisp HP Pip gems neatly above the painted sprite silhouette
    const pipW = 8.5;
    const pipGap = 2;
    const totalW = unit.maxHp * pipW + (unit.maxHp - 1) * pipGap;
    const pipY = feetY - spriteTopOffset;
    const startX = ux - totalW * 0.5;
    if (unit.isBoss) {
      const bw = 68 * scale;
      ctx.fillStyle = '#1E1A16';
      ctx.beginPath();
      ctx.roundRect(ux - bw / 2 - 2, pipY - 2, bw + 4, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#D94B43';
      ctx.beginPath();
      ctx.roundRect(ux - bw / 2, pipY, Math.max(0, bw * (unit.hp / unit.maxHp)), 7, 2.5);
      ctx.fill();
    } else {
      for (let i = 0; i < unit.maxHp; i++) {
        const filled = i < unit.hp;
        ctx.fillStyle = filled ? (unit.team === 'player' ? '#70D693' : '#E35B52') : '#29231E';
        ctx.strokeStyle = '#1D1814';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(startX + i * (pipW + pipGap), pipY, pipW, 6.2, 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    if (unit.shield > 0) {
      ctx.fillStyle = '#F7D89C';
      ctx.strokeStyle = '#1D1814';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(ux + (unit.isBoss ? 38 * scale : totalW * 0.5 + 8), pipY + 3, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (enemyOrder !== undefined) {
      // Crisp turn execution order badge (#1, #2, #3) beside enemy HP pips
      const ox = startX - 10;
      const oy = pipY + 3;
      ctx.fillStyle = '#1E1815';
      ctx.strokeStyle = '#F7D89C';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(ox, oy, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5D6';
      ctx.font = '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(enemyOrder), ox, oy + 0.4);
    }
  }

  private drawHeroSprite(ctx: CanvasRenderingContext2D, cls: NonNullable<Unit['heroClass']>, flash: boolean, ink: string): void {
    const order = HERO_DEFS[cls].order;
    const col = flash ? '#FFFFFF' : ORDER_META[order].color;
    const trim = flash ? '#FFFFFF' : ORDER_META[order].soft;

    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';

    if (cls === 'vanguard') {
      ctx.fillStyle = flash ? '#FFF' : '#B6761E';
      ctx.beginPath();
      ctx.roundRect(-13, -24, 26, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = trim;
      ctx.beginPath();
      ctx.arc(0, -28, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Plume
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -45);
      ctx.lineTo(6, -34);
      ctx.lineTo(-6, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Iconic Tower Shield
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(6, -24);
      ctx.lineTo(20, -20);
      ctx.lineTo(20, -6);
      ctx.lineTo(13, 2);
      ctx.lineTo(6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5D6';
      ctx.beginPath();
      ctx.arc(13, -12, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (cls === 'sunblade') {
      ctx.fillStyle = flash ? '#FFF' : '#C9592C';
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(-8, -24);
      ctx.lineTo(8, -24);
      ctx.lineTo(14, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F2DEC0';
      ctx.beginPath();
      ctx.arc(0, -30, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Crown
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-10, -33);
      ctx.lineTo(0, -44);
      ctx.lineTo(10, -33);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Flame blade
      ctx.fillStyle = '#F7C45C';
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.lineTo(25, -34);
      ctx.lineTo(18, -37);
      ctx.lineTo(6, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (cls === 'warden') {
      // Leaf cloak
      ctx.fillStyle = flash ? '#FFF' : '#2F7D4E';
      ctx.beginPath();
      ctx.moveTo(-15, 2);
      ctx.lineTo(-9, -22);
      ctx.lineTo(9, -22);
      ctx.lineTo(15, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hooded Briar Mask
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-12, -24);
      ctx.quadraticCurveTo(0, -44, 12, -24);
      ctx.lineTo(0, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing eyes
      ctx.fillStyle = '#EAF9EF';
      ctx.beginPath();
      ctx.arc(-4, -27, 2, 0, Math.PI * 2);
      ctx.arc(4, -27, 2, 0, Math.PI * 2);
      ctx.fill();
      // Antler horns
      ctx.strokeStyle = '#C9F0D6';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-8, -35);
      ctx.lineTo(-15, -42);
      ctx.moveTo(8, -35);
      ctx.lineTo(15, -42);
      ctx.stroke();
    } else if (cls === 'archer') {
      ctx.fillStyle = flash ? '#FFF' : '#3B8754';
      ctx.beginPath();
      ctx.roundRect(-11, -22, 22, 24, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EEDBC1';
      ctx.beginPath();
      ctx.arc(0, -29, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hood
      ctx.fillStyle = '#2B613E';
      ctx.beginPath();
      ctx.moveTo(-11, -30);
      ctx.lineTo(2, -42);
      ctx.lineTo(11, -30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Curved bow
      ctx.strokeStyle = '#C89252';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(10, -16, 15, -1.1, 1.1);
      ctx.stroke();
      ctx.strokeStyle = '#F7EFE0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(16, -29);
      ctx.lineTo(16, -3);
      ctx.stroke();
    } else if (cls === 'sapper') {
      ctx.fillStyle = flash ? '#FFF' : '#2D6E96';
      ctx.beginPath();
      ctx.roundRect(-12, -23, 24, 25, 7);
      ctx.fill();
      ctx.stroke();
      // Helmet & goggles
      ctx.fillStyle = '#D4E8F5';
      ctx.beginPath();
      ctx.arc(0, -30, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1B2832';
      ctx.beginPath();
      ctx.roundRect(-10, -34, 20, 8, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7CE0FF';
      ctx.beginPath();
      ctx.arc(-4.5, -30, 2.5, 0, Math.PI * 2);
      ctx.arc(4.5, -30, 2.5, 0, Math.PI * 2);
      ctx.fill();
      // Tesla coil backpack antenna
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(0, -48);
      ctx.stroke();
      ctx.fillStyle = '#7CE0FF';
      ctx.beginPath();
      ctx.arc(0, -49, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Mortar crawler
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(-16, -18, 32, 16, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5D6F7D';
      ctx.beginPath();
      ctx.moveTo(-4, -14);
      ctx.lineTo(10, -36);
      ctx.lineTo(20, -29);
      ctx.lineTo(6, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D6A954';
      ctx.beginPath();
      ctx.arc(-11, -3, 6.5, 0, Math.PI * 2);
      ctx.arc(11, -3, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawEnemySprite(ctx: CanvasRenderingContext2D, cls: NonNullable<Unit['enemyClass']>, flash: boolean, ink: string): void {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    const body = flash ? '#FFFFFF' : '#3C2F32';
    const accent = flash ? '#FFFFFF' : '#D94B43';

    if (cls === 'colossus') {
      // Towering horned Obsidian Boss!
      ctx.fillStyle = flash ? '#FFFFFF' : '#2E262B';
      ctx.beginPath();
      ctx.moveTo(-24, 4);
      ctx.lineTo(-28, -32);
      ctx.lineTo(0, -52);
      ctx.lineTo(28, -32);
      ctx.lineTo(24, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing molten core
      ctx.fillStyle = '#F26B3A';
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(10, -20);
      ctx.lineTo(0, -8);
      ctx.lineTo(-10, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Horns
      ctx.fillStyle = '#C9B39B';
      ctx.beginPath();
      ctx.moveTo(-18, -40);
      ctx.lineTo(-32, -62);
      ctx.lineTo(-10, -47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, -40);
      ctx.lineTo(32, -62);
      ctx.lineTo(10, -47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Eyes
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(-8, -38, 3.2, 0, Math.PI * 2);
      ctx.arc(8, -38, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (cls === 'lancer') {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.roundRect(-12, -26, 24, 28, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-10, -26);
      ctx.lineTo(0, -40);
      ctx.lineTo(10, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Long pike
      ctx.strokeStyle = '#DDD2BC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-18, -4);
      ctx.lineTo(22, -32);
      ctx.stroke();
    } else if (cls === 'bomber') {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, -16, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glowing cinder shell on back
      ctx.fillStyle = '#F26B3A';
      ctx.beginPath();
      ctx.arc(0, -32, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFE082';
      ctx.beginPath();
      ctx.arc(-4, -18, 2.5, 0, Math.PI * 2);
      ctx.arc(5, -18, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (cls === 'leech') {
      ctx.fillStyle = flash ? '#FFFFFF' : '#2D414A';
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.quadraticCurveTo(-16, -34, 0, -38);
      ctx.quadraticCurveTo(16, -34, 14, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7CE0FF';
      ctx.beginPath();
      ctx.arc(0, -22, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Ash Stalker (skirmisher)
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-12, 2);
      ctx.lineTo(-10, -26);
      ctx.lineTo(0, -35);
      ctx.lineTo(10, -26);
      ctx.lineTo(12, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(-4, -22, 2.4, 0, Math.PI * 2);
      ctx.arc(4, -22, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#D94B43';
      ctx.beginPath();
      ctx.moveTo(10, -14);
      ctx.lineTo(22, -26);
      ctx.lineTo(14, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawEnemyIntents(ctx: CanvasRenderingContext2D, state: BattleState, enemyOrderMap: Map<string, number>): void {
    for (const u of state.units) {
      if (u.team !== 'enemy' || u.hp <= 0 || !u.intent) continue;
      if (!inBounds(u.intent.target.x, u.intent.target.y)) continue;

      const anim = this.ensureAnim(u);
      const from = this.iso(anim.vx, anim.vy, 0.25);
      const to = this.iso(u.intent.target.x, u.intent.target.y, 0.12);
      const status = classifyEnemyIntent(state, u);

      const lineCol =
        status === 'heartstone'
          ? '#FFB830'
          : status === 'enemy_ff'
          ? '#52E09B'
          : status === 'miss'
          ? 'rgba(205, 200, 188, 0.55)'
          : '#E0463E';
      const badgeBg =
        status === 'heartstone'
          ? '#C93028'
          : status === 'enemy_ff'
          ? '#1F7A4D'
          : status === 'miss'
          ? '#524B43'
          : '#B8322A';

      ctx.save();
      const midX = (from.x + to.x) * 0.5;
      const midY = (from.y + to.y) * 0.5 - (u.intent.kind === 'artillery' ? 70 : 34);
      const targetY = to.y + 8;

      // Dark outer casing for crisp readability over painted sunlit ground
      ctx.strokeStyle = 'rgba(24, 18, 14, 0.65)';
      ctx.lineWidth = 4.6;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -this.time * 24;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y - 26);
      ctx.quadraticCurveTo(midX, midY, to.x, targetY);
      ctx.stroke();

      ctx.strokeStyle = lineCol;
      ctx.lineWidth = status === 'heartstone' ? 3 : 2.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Target damage badge with subtle dark outline and status ring
      const orderNum = enemyOrderMap.get(u.id);
      ctx.fillStyle = badgeBg;
      ctx.strokeStyle = status === 'heartstone' ? '#FFE082' : '#FFF6F0';
      ctx.lineWidth = status === 'heartstone' ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.arc(to.x, targetY, status === 'heartstone' ? 11.5 : 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF8F5';
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(status === 'enemy_ff' ? 'FF' : String(u.intent.damage), to.x, targetY + 0.5);

      if (orderNum !== undefined && status === 'heartstone') {
        ctx.fillStyle = '#FFE082';
        ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
        ctx.strokeStyle = '#1D1814';
        ctx.lineWidth = 3;
        ctx.strokeText('HEART!', to.x, targetY - 17);
        ctx.fillText('HEART!', to.x, targetY - 17);
      }

      ctx.restore();
    }
  }

  private drawMovePreviewLine(ctx: CanvasRenderingContext2D, hero: Unit, dest: Pos): void {
    const a = this.ensureAnim(hero);
    const from = this.iso(a.vx, a.vy, 0.1);
    const to = this.iso(dest.x, dest.y, 0.1);
    ctx.save();
    ctx.strokeStyle = '#FFF7DE';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo((from.x + to.x) * 0.5, Math.min(from.y, to.y) - 26, to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawPreviewOverlay(ctx: CanvasRenderingContext2D, preview: PreviewSummary): void {
    // Preview lightning conduction & oil/fire explosion chains BEFORE clicking!
    const conductPts = preview.events.filter((e) => e.type === 'conduct').map((e) => this.iso(e.pos.x, e.pos.y, 0.14));
    if (conductPts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(124, 224, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (let i = 0; i < conductPts.length - 1; i++) {
        ctx.moveTo(conductPts[i]!.x, conductPts[i]!.y - 8);
        ctx.lineTo(conductPts[i + 1]!.x, conductPts[i + 1]!.y - 8);
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const ex of preview.events) {
      if (ex.type !== 'explode') continue;
      const ep = this.iso(ex.pos.x, ex.pos.y, 0.08);
      ctx.save();
      ctx.strokeStyle = '#FFAD5C';
      ctx.fillStyle = 'rgba(242, 107, 58, 0.25)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(ep.x, ep.y, this.tileW * 0.34, this.tileH * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Push/Pull/Swap curved arrows with true directional arrowheads
    for (const ar of preview.pushArrows) {
      const f = this.iso(ar.from.x, ar.from.y, 0.15);
      const t = this.iso(ar.to.x, ar.to.y, 0.15);
      const ctrlX = (f.x + t.x) * 0.5;
      const ctrlY = Math.min(f.y, t.y) - 34;
      ctx.save();
      const col = ar.fall ? '#FFE08A' : ar.kind === 'swap' ? '#7CE0FF' : ar.blocked ? '#FF8F66' : '#FFF7DE';
      ctx.strokeStyle = '#1D1814';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.x, f.y - 12);
      ctx.quadraticCurveTo(ctrlX, ctrlY, t.x, t.y - 12);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = 3.6;
      ctx.stroke();

      // Rotated directional arrowhead tangent to curve tip
      const angle = Math.atan2(t.y - 12 - ctrlY, t.x - ctrlX);
      ctx.translate(t.x, t.y - 12);
      ctx.rotate(angle);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#1D1814';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -6.5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Crisp callout chips positioned right above affected tiles
    const usedSlots = new Set<string>();
    for (const co of preview.callouts) {
      const key = `${co.pos.x},${co.pos.y},${co.text}`;
      if (usedSlots.has(key)) continue;
      usedSlots.add(key);

      const p = this.iso(co.pos.x, co.pos.y, 0.25);
      const offsetY = co.tone === 'slam' || co.tone === 'fall' || co.tone === 'chain' ? -104 : -86;
      ctx.save();
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      const tw = ctx.measureText(co.text).width + 14;
      const bx = p.x - tw * 0.5;
      const by = p.y + offsetY;

      let bg = '#241F1B';
      let fg = '#FFF7DE';
      if (co.tone === 'fall') {
        bg = '#C97B18';
        fg = '#FFF8E0';
      } else if (co.tone === 'slam') {
        bg = '#B84A24';
        fg = '#FFF4EC';
      } else if (co.tone === 'chain') {
        bg = '#1E6C94';
        fg = '#EBF9FF';
      } else if (co.tone === 'warn') {
        bg = '#B82B2B';
        fg = '#FFEAEA';
      } else if (co.tone === 'heal') {
        bg = '#247344';
        fg = '#E9FCF0';
      }

      ctx.fillStyle = bg;
      ctx.strokeStyle = '#FFF7DE';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, 22, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(co.text, p.x, by + 11.5);
      ctx.restore();
    }
  }

  private drawArcs(ctx: CanvasRenderingContext2D): void {
    for (const a of this.arcs) {
      const alpha = a.life / a.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(124, 224, 255, ${alpha})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      const midX = (a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 18;
      const midY = (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 18;
      ctx.lineTo(midX, midY);
      ctx.lineTo(a.x2, a.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i]!;
      if (!pt.active) continue;
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      if (pt.shape === 'diamond') {
        ctx.rotate(Math.PI * 0.25);
        ctx.fillRect(-pt.size * 0.5, -pt.size * 0.5, pt.size, pt.size);
      } else if (pt.shape === 'leaf') {
        ctx.rotate(this.time * 2 + i);
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size, pt.size * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (const f of this.floats) {
      const alpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(15 * f.scale)}px "Fraunces", serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#1D1814';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }
}
