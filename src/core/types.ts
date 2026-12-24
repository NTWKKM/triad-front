export type Locale = 'en' | 'th';

export type ThemeId = 'salt_signal' | 'kiln_flood' | 'railbreaker';

export type SquadId = 'salt_salvage' | 'kiln_wardens' | 'rail_breakers' | 'custom';

export type Difficulty = 'NORMAL' | 'HARD' | 'IRONMAN';

export type GameMode = 'CAMPAIGN' | 'ENDLESS';

export type RemnantRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGEND' | 'COSMIC_GOD';

export type AncientRemnantId = string;

export type TerrainType = 'GROUND' | 'WATER' | 'CHASM' | 'MOUNTAIN' | 'CRACKED_MOUNTAIN' | 'RUBBLE';

export type HazardType = 'NONE' | 'FIRE' | 'ACID' | 'SMOKE' | 'MINE';

export type Team = 'PLAYER' | 'ENEMY';

export type BattlePhase =
  | 'DEPLOYMENT'
  | 'PLAYER_TURN'
  | 'ENEMY_ACTING'
  | 'ENV_HAZARD'
  | 'SPAWN_PHASE'
  | 'BATTLE_WON'
  | 'BATTLE_LOST';

export type EnemyTrait = 'ANCHORED' | 'REACTIVE_SHIELD' | 'ENRAGE' | 'VAMPIRIC_SURGE';

export type BattleMutatorId =
  | 'IRON_ANCHORS'
  | 'REACTIVE_CARAPACE'
  | 'OVERCLOCKED_SWARM'
  | 'VOLATILE_CORES'
  | 'HIGH_TIDE'
  | 'CORROSIVE_FALLOUT';

export type MapArchetype = 'BREAKWATER_LINE' | 'TWIN_BRIDGES' | 'CITADEL_RING' | 'CROSSFIRE_YARD';

export const STATUS_FIRE = 1 << 0;
export const STATUS_ACID = 1 << 1;
export const STATUS_FROZEN = 1 << 2;
export const STATUS_WEBBED = 1 << 3;
export const STATUS_SUBMERGED = 1 << 4;

export interface Vec2i {
  x: number;
  y: number;
}

export interface SpawnMarker {
  enemyDefId: string;
  turnsUntilSpawn: number; // 1 = spawns at next SPAWN_PHASE
  isAlpha?: boolean;
}

export type EnvHazardKind = 'TIDAL_SURGE' | 'FLASH_FLOOD' | 'KILN_SPARK' | 'BOILER_VENT' | 'RAIL_SURGE';

export interface EnvHazardTelegraph {
  kind: EnvHazardKind;
  pos: Vec2i;
  pushDir?: Vec2i;
  pushDistance?: number;
  damage: number;
}

export interface TileState {
  x: number;
  y: number;
  terrain: TerrainType;
  hazard: HazardType;
  structureHp: number;
  structureMaxHp: number;
  structureShield: boolean;
  structureKind: 'NONE' | 'SIGNAL_TOWER' | 'BREAKWATER' | 'RELAY';
  spawnMarker: SpawnMarker | null;
  remnantId?: AncientRemnantId | null;
}

export type WeaponDelivery = 'MELEE' | 'LINE' | 'ARTILLERY' | 'SWAP' | 'SELF_NOVA';

export interface WeaponDef {
  id: string;
  nameKey: string;
  descKey: string;
  delivery: WeaponDelivery;
  minRange: number;
  maxRange: number;
  damage: number;
  pushDistance: number; // >0 push away, <0 pull toward
  aoePushOutward?: boolean;
  aoeDamageNeighbors?: number;
  applyStatus?: 'FIRE' | 'ACID' | 'FROZEN' | 'SMOKE' | 'WEB';
  applyTileHazard?: HazardType;
  dominoPush?: boolean;
  requiresLineOfSight?: boolean;
  shieldTarget?: boolean;
  upgradeDmgBonus: number;
  upgradePushBonus: number;
  shopCost?: number;
}

export interface WeaponSlot {
  weaponId: string;
  upgradedDmg: number;
  upgradedPush: number;
}

export interface EnemyIntent {
  weaponId: string;
  relativeTarget: Vec2i;
  dir: Vec2i;
  webbedTargetId?: number;
}

export type PilotPerk = 'NONE' | 'FORTIFIED_HULL' | 'START_SHIELD';

export interface UnitState {
  id: number;
  team: Team;
  defId: string;
  nameKey: string;
  pos: Vec2i;
  hp: number;
  maxHp: number;
  armor: boolean;
  shield: boolean;
  statuses: number;
  moveRange: number;
  moved: boolean;
  acted: boolean;
  flying: boolean;
  massive: boolean;
  explodeOnDeath: boolean;
  explodeOnAnyDeath: boolean;
  priority: number;
  weapons: WeaponSlot[];
  intent: EnemyIntent | null;
  webbedByEnemyId: number | null;
  xp: number;
  level: number;
  isAlpha?: boolean;
  traits?: EnemyTrait[];
  reactiveShieldUsed?: boolean;
  enrageBonus?: number;
  bonusMoveAvailable?: boolean;
}

export interface MoveUndoRecord {
  unitId: number;
  snapshotJson: string;
}

export type BonusObjectiveKind = 'NO_GRID_DAMAGE' | 'KILL_FOUR' | 'ENV_KILL' | 'NO_UNIT_LOST';

export interface BonusObjectiveState {
  kind: BonusObjectiveKind;
  targetCount: number;
  completed: boolean;
  failed: boolean;
  rewardCores: number;
}

export interface BattleState {
  gridSize: number; // 8
  themeId: ThemeId;
  missionId: string;
  difficulty: Difficulty;
  turnNumber: number;
  maxTurns: number;
  phase: BattlePhase;
  integrity: number;
  maxIntegrity: number;
  tiles: TileState[]; // length 64, y * 8 + x
  units: Record<number, UnitState>;
  nextEntityId: number;
  enemyOrder: number[];
  envTelegraphs: EnvHazardTelegraph[];
  rngSeed: number;
  rngState: number;
  undoMoveStack: MoveUndoRecord[];
  resetTurnUsed: boolean;
  turnStartSnapshotJson: string;
  enemiesKilled: number;
  envKills: number;
  playerUnitsDisabled: number;
  damageToIntegrity: number;
  enemyWavePool: string[];
  isBossMission: boolean;
  alphaChancePct: number;
  bumpBonusDamage: number;
  bonusObjective: BonusObjectiveState;
  activeRemnants: AncientRemnantId[];
  collectedRemnants: AncientRemnantId[];
  censerTriggered: boolean;
  censerHealsUsed?: number;
  mode?: GameMode;
  endlessWave?: number;
  enemyHpBonus?: number;
  enemyDmgBonus?: number;
  enemyArmorChancePct?: number;
  enemyShieldChancePct?: number;
  mapArchetype?: MapArchetype;
  mutators?: BattleMutatorId[];
}

export type GameCommand =
  | { type: 'REPOSITION_UNIT'; unitId: number; to: Vec2i }
  | { type: 'CONFIRM_DEPLOYMENT' }
  | { type: 'MOVE'; unitId: number; to: Vec2i }
  | { type: 'UNDO_MOVE' }
  | { type: 'USE_WEAPON'; unitId: number; weaponIndex: number; target: Vec2i }
  | { type: 'REPAIR'; unitId: number }
  | { type: 'RESET_TURN' }
  | { type: 'END_TURN' };

export type GameEvent =
  | { type: 'MOVED'; unitId: number; from: Vec2i; to: Vec2i }
  | { type: 'SWAPPED'; unitAId: number; unitBId: number; posA: Vec2i; posB: Vec2i }
  | { type: 'WEAPON_FIRED'; unitId: number; weaponId: string; from: Vec2i; target: Vec2i; delivery: WeaponDelivery }
  | { type: 'DAMAGED'; unitId: number; amount: number; source: 'WEAPON' | 'BUMP' | 'FIRE' | 'MINE' | 'EXPLOSION' | 'ENV' | 'SPAWN' | 'REFLECT' | 'OVERKILL'; blockedBy?: 'SHIELD' | 'FROZEN'; attackerTeam?: Team; attackerId?: number }
  | { type: 'PUSHED'; unitId: number; from: Vec2i; to: Vec2i }
  | { type: 'COLLIDED'; unitId: number; at: Vec2i; intoPos: Vec2i; targetUnitId?: number }
  | { type: 'STATUS_APPLIED'; unitId: number; status: string }
  | { type: 'TILE_CHANGED'; pos: Vec2i; terrain: TerrainType; hazard: HazardType }
  | { type: 'STRUCTURE_DAMAGED'; pos: Vec2i; amount: number; remainingIntegrity: number; blockedByShield?: boolean }
  | { type: 'UNIT_DIED'; unitId: number; pos: Vec2i; reason: 'HP' | 'WATER' | 'CHASM'; team: Team }
  | { type: 'SPAWN_BLOCKED'; pos: Vec2i; blockerUnitId: number }
  | { type: 'SPAWNED'; unitId: number; defId: string; pos: Vec2i }
  | { type: 'REPAIRED'; unitId: number; healAmount: number }
  | { type: 'REMNANT_COLLECTED'; remnantId: AncientRemnantId; pos: Vec2i; unitId: number }
  | { type: 'SYNERGY_TRIGGERED'; kind: 'OVERKILL_SPLASH' | 'HAZARD_TRAIL' | 'KILL_MOVE_RESET' | 'STATUS_SPREAD' | 'FRIENDLY_FIRE_AMP' | 'SHIELD_REFLECT' | 'SWAP_AMBUSH'; pos: Vec2i; unitId?: number; amount?: number }
  | { type: 'MUTATOR_TRIGGERED'; kind: 'ANCHORED_RESIST' | 'REACTIVE_SHIELD' | 'ENRAGED' | 'CORROSIVE_FALLOUT'; pos: Vec2i; unitId?: number }
  | { type: 'UNDO_APPLIED' }
  | { type: 'TURN_RESET' }
  | { type: 'PHASE_CHANGED'; phase: BattlePhase; turnNumber: number }
  | { type: 'BATTLE_ENDED'; outcome: 'BATTLE_WON' | 'BATTLE_LOST' };

export interface ResolveResult {
  state: BattleState;
  events: GameEvent[];
  ok: boolean;
  error?: string;
}

export interface EndTurnStep {
  kind: 'AURA' | 'FIRE' | 'ENEMY_ATTACK' | 'ENV_HAZARD' | 'SPAWN' | 'NEXT_TURN_PLAN';
  actorId?: number;
  labelEn: string;
  labelTh: string;
  stateAfter: BattleState;
  events: GameEvent[];
  durationMs: number;
}

export interface EndTurnPlaybackPlan {
  steps: EndTurnStep[];
  finalState: BattleState;
  allEvents: GameEvent[];
}

export interface FriendlyFireHit {
  attackerId: number;
  victimId: number;
  damage: number;
  killed: boolean;
  pos: Vec2i;
}

export interface TurnRiskAnalysis {
  exactIntegrityLoss: number;
  threatenedStructureKeys: string[];
  friendlyFireHits: FriendlyFireHit[];
  playerDeaths: number[];
  enemyDeaths: number[];
  structureHits: Array<{ pos: Vec2i; amount: number; blockedByShield: boolean }>;
}

export interface MissionNode {
  id: string;
  sectorIndex: number;
  themeId: ThemeId;
  nameKey: string;
  descKey: string;
  mapX: number;
  mapY: number;
  isBoss: boolean;
  completed: boolean;
  bonusClaimed: boolean;
  rewardCores: number;
  rewardIntegrity: number;
  rewardWeaponId: string;
  seedOffset: number;
}

export interface SquadUnitSave {
  defId: string;
  maxHp: number;
  moveRange: number;
  armor: boolean;
  weapons: WeaponSlot[];
  xp: number;
  level: number;
  perk: PilotPerk;
}

export type SectorRelicId = 'SEAWALL_CAPACITOR' | 'KILN_FORGING' | 'OVERDRIVE_PISTONS';

export interface RunState {
  saveVersion: 3;
  runSeed: number;
  mode: GameMode;
  endlessWave: number;
  squadId: SquadId;
  difficulty: Difficulty;
  activeThemeId: ThemeId;
  activeSectorIndex: number;
  unlockedSectorIndex: number;
  integrity: number;
  maxIntegrity: number;
  corePower: number;
  missionsCompleted: number;
  sectorsCleared: number;
  bonusObjectivesCompleted: number;
  totalEnemiesKilled: number;
  totalEnvKills: number;
  resetsUsedTotal: number;
  sectorRelics: SectorRelicId[];
  ancientRemnants: AncientRemnantId[];
  marketRemnants: AncientRemnantId[];
  marketRerollCost?: number;
  pendingRemnantChoices?: AncientRemnantId[];
  squad: SquadUnitSave[];
  inventoryWeapons: string[];
  missions: MissionNode[];
  activeBattle: BattleState | null;
  pendingRewardMissionId: string | null;
  pendingBonusEarned: boolean;
  pendingRelicSelection: boolean;
  status: 'IN_PROGRESS' | 'VICTORY' | 'DEFEAT';
}

export interface CareerProfile {
  version: 2;
  salvageShards: number;
  unlockedUnitIds: string[];
  discoveredRemnants: AncientRemnantId[];
  runsStarted: number;
  runsWon: number;
  sectorsClearedTotal: number;
  totalKills: number;
  totalEnvKills: number;
  bestMissionsInRun: number;
  bestEndlessWave: number;
  bestEndlessRemnants: number;
  unlockedAchievements: string[];
}
