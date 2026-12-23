export type OrderId = 'sunward' | 'verdant' | 'clockwork';

export type TerrainType =
  | 'meadow'
  | 'stone'
  | 'forest'
  | 'water'
  | 'chasm'
  | 'pillar'
  | 'heartstone';

export type HazardType = 'none' | 'oil' | 'fire' | 'bloom' | 'cracked';

export type HeroClassId =
  | 'vanguard'
  | 'sunblade'
  | 'warden'
  | 'archer'
  | 'sapper'
  | 'mortar';

export type EnemyClassId = 'skirmisher' | 'lancer' | 'bomber' | 'leech' | 'colossus';

export type Team = 'player' | 'enemy';

export type TargetMode = 'adjacent' | 'line' | 'ranged' | 'self_or_ally' | 'any_unit';

export interface Pos {
  x: number;
  y: number;
}

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  hazard: HazardType;
  pillarHp?: number;
  elevation: number; // subtle visual height offset (0, 0.15, etc.)
  decorSeed: number;
}

export interface SkillDef {
  id: string;
  name: string;
  shortRole: string;
  targetMode: TargetMode;
  minRange: number;
  maxRange: number;
  damage: number;
  push?: number; // positive = push away, negative = pull toward
  aoe?: 'single' | 'cross' | 'cleave3' | 'ring_push' | 'line2';
  element?: 'physical' | 'fire' | 'shock' | 'bloom' | 'oil' | 'crack' | 'shield' | 'swap';
  shieldAmount?: number;
  cooldownMax?: number;
}

export interface HeroDef {
  id: HeroClassId;
  name: string;
  order: OrderId;
  maxHp: number;
  moveRange: number;
  role: string;
  skills: [SkillDef, SkillDef];
}

export interface EnemyDef {
  id: EnemyClassId;
  name: string;
  maxHp: number;
  moveRange: number;
  isBoss?: boolean;
}

export interface EnemyIntent {
  kind: 'melee' | 'line2' | 'artillery' | 'shock_line' | 'boss_cross';
  target: Pos; // direction origin or exact target tile
  dir: Pos; // unit vector direction for directional attacks
  damage: number;
  label: string;
  affectedTiles: Pos[];
  push?: number;
}

export interface Unit {
  id: string;
  team: Team;
  name: string;
  heroClass?: HeroClassId;
  enemyClass?: EnemyClassId;
  order?: OrderId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  moveRange: number;
  moved: boolean;
  acted: boolean;
  facing: Pos;
  isBoss?: boolean;
  intent?: EnemyIntent;
  hasUsedOverclock?: boolean;
  spawnedThisTurn?: boolean;
}

export type RelicId =
  | 'titan_gauntlets'
  | 'storm_capacitor'
  | 'alchemist_flask'
  | 'anchor_greaves'
  | 'impact_signet'
  | 'sun_prism'
  | 'gale_feather'
  | 'chrono_lens'
  | 'verdant_idol'
  | 'voltaic_core';

export interface RelicDef {
  id: RelicId;
  name: string;
  effect: string;
  accent: string;
  rarity: 'common' | 'rare' | 'triad';
}

export interface SynergyStatus {
  sunwardCount: number;
  verdantCount: number;
  clockworkCount: number;
  aegisDawn: boolean; // 2+ sunward
  livingSoil: boolean; // 2+ verdant
  overclock: boolean; // 2+ clockwork
  triadHarmony: boolean; // all 3 orders present
}

export type ActionEventType =
  | 'move'
  | 'attack'
  | 'damage'
  | 'heal'
  | 'shield'
  | 'push'
  | 'pull'
  | 'slam'
  | 'fall_ko'
  | 'swap'
  | 'ignite'
  | 'explode'
  | 'conduct'
  | 'crack'
  | 'collapse'
  | 'bloom'
  | 'oil'
  | 'pillar_break'
  | 'heartstone_hit'
  | 'harmony_proc'
  | 'spawn_block'
  | 'ko';

export interface ActionEvent {
  type: ActionEventType;
  pos: Pos;
  toPos?: Pos;
  unitId?: string;
  targetId?: string;
  amount?: number;
  text?: string;
  color?: string;
}

export interface SectorBlueprint {
  id: number;
  name: string;
  subtitle: string;
  biome: 'meadow' | 'canal' | 'faultline' | 'orchard' | 'citadel';
  gridRows: string[];
  oilTiles: Pos[];
  crackedTiles: Pos[];
  bloomTiles: Pos[];
  heartstonePos: Pos;
  heroSpawns: [Pos, Pos, Pos];
  waves: Array<{
    enemies: Array<{ enemyClass: EnemyClassId; x: number; y: number }>;
  }>;
  maxTurnsToWin: number;
}

export interface PendingSpawn {
  x: number;
  y: number;
  enemyClass: EnemyClassId;
}

export interface BattleSnapshot {
  grid: Tile[][];
  units: Unit[];
  pendingSpawns: PendingSpawn[];
  heartstoneHp: number;
  heartstoneMaxHp: number;
  turn: number;
  waveIndex: number;
  stats: RunStats;
  overclockUsedThisTurn: boolean;
  briarSeedUsedThisTurn: boolean;
}

export interface RunStats {
  sectorsCleared: number;
  totalTurns: number;
  enemiesDefeated: number;
  slams: number;
  abyssDrops: number;
  chainReactions: number;
  damageToHeartstone: number;
  score: number;
  bestScore: number;
}

export type GamePhase = 'title' | 'playing' | 'reward' | 'paused' | 'victory' | 'defeat';

export type SelectedActionMode = 'move' | 'skill0' | 'skill1';

export interface PreviewSummary {
  valid: boolean;
  events: ActionEvent[];
  affectedTiles: Pos[];
  pushArrows: Array<{ from: Pos; to: Pos; kind: 'push' | 'pull' | 'swap'; blocked?: boolean; fall?: boolean }>;
  callouts: Array<{ pos: Pos; text: string; tone: 'damage' | 'slam' | 'fall' | 'chain' | 'heal' | 'warn' | 'shield' }>;
  friendlyFire: boolean;
  heartstoneDanger: boolean;
  summaryText: string;
}

export interface BattleState {
  phase: GamePhase;
  gridSize: number;
  grid: Tile[][];
  units: Unit[];
  sectorIndex: number;
  sectorName: string;
  sectorSubtitle: string;
  biome: SectorBlueprint['biome'];
  turn: number;
  waveIndex: number;
  totalWaves: number;
  pendingSpawns: PendingSpawn[];
  heartstonePos: Pos;
  heartstoneHp: number;
  heartstoneMaxHp: number;
  squadClasses: [HeroClassId, HeroClassId, HeroClassId];
  relics: RelicId[];
  rewardChoices: RelicId[];
  synergies: SynergyStatus;
  resetsLeft: number;
  turnStartSnapshot: BattleSnapshot | null;
  undoStack: BattleSnapshot[];
  overclockUsedThisTurn: boolean;
  briarSeedUsedThisTurn: boolean;
  selectedUnitId: string | null;
  actionMode: SelectedActionMode;
  hoverPos: Pos | null;
  isEnemyActing: boolean;
  stats: RunStats;
  bannerText: string | null;
}
