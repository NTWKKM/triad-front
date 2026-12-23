export type Side = 'left' | 'right';
export type UnitSide = Side | 'neutral';
export type RaceId = 'human' | 'swarm' | 'mech';
export type GameMode = 'skirmish' | 'endless';
export type EndlessPersonality = 'rush' | 'turtle' | 'balanced';
export type BattlefieldEventType = 'meteor_shower' | 'thick_fog' | 'gold_rush' | 'mana_storm';
export type PowerCardTier = 'common' | 'rare' | 'epic';
export type ArmorType = 'Light' | 'Heavy' | 'Fortified';
export type DamageType = 'Physical' | 'Pierce' | 'Magic' | 'Siege';
export type UnitType =
  | 'melee'
  | 'ranged'
  | 'tank'
  | 'siege'
  | 'paladin'
  | 'broodmother'
  | 'broodling'
  | 'titan'
  | 'boss';
export type BuildingType = 'melee' | 'ranged' | 'tank' | 'siege' | 'tower' | 'special' | 'mine';

export interface TechLevelConfig {
  upgradeCost: number;
  upgradeSeconds: number;
  maxHp: number;
  buildSlots: number;
}

export interface TowerConfig {
  hp: number;
  armor: number;
  armorType: ArmorType;
  atk: number;
  attackInterval: number;
  range: number;
  damageType: DamageType;
  radius: number;
  perimeterOffsetX: number;
  perimeterYOffsets: number[];
}

export interface RaceConfig {
  name: string;
  mineIncomeMultiplier: number;
  spawnSpeedMultiplier: number;
  unitHpMultiplier: number;
  bonusArmor: number;
  bonusArmorAppliesToStructures: boolean;
  specialUnitType: UnitType;
}

export interface BuildingConfig {
  name: string;
  kind: 'spawner' | 'mine' | 'tower';
  cost: number;
  techRequired: number;
  canUpgradeLv2: boolean;
  lv2StatMultiplier: number;
  unitType?: UnitType;
}

export interface UnitConfig {
  name: string;
  spawnInterval: number;
  hp: number;
  atk: number;
  attackInterval: number;
  range: number;
  armor: number;
  armorType: ArmorType;
  damageType: DamageType;
  bounty: number;
  moveSpeed: number;
  radius: number;
  prioritizeStructures: boolean;
  auraHealPerSecond?: number;
  auraHealRadius?: number;
  deathSpawnUnitType?: UnitType;
  deathSpawnCount?: number;
  splashRadius?: number;
}

export interface EndlessPersonalityConfig {
  name: string;
  intervalMultiplier: number;
  budgetMultiplier: number;
  hpMultiplier: number;
  atkMultiplier: number;
  unitWeights: {
    melee: number;
    ranged: number;
    tank: number;
    siege: number;
    special: number;
  };
}

export interface EndlessConfig {
  firstWaveDelaySeconds: number;
  waveIntervalSeconds: number;
  minWaveIntervalSeconds: number;
  waveIntervalDecayPerWave: number;
  hpGrowthFactor: number;
  atkGrowthFactor: number;
  baseBudget: number;
  budgetPerWave: number;
  maxUnitsPerWave: number;
  clearBonusGoldBase: number;
  clearBonusGoldPerWave: number;
  clearFastForwardSeconds: number;
  personalitySwitchEveryWaves: number;
  counterPickWeight: number;
  tankUnlockWave: number;
  siegeUnlockWave: number;
  specialUnlockWave: number;
  personalities: Record<EndlessPersonality, EndlessPersonalityConfig>;
}

export interface BotConfig {
  decisionIntervalSeconds: number;
  targetMinesTech1: number;
  targetMinesTech2: number;
  targetTowersTech2: number;
  tech2MinSpawners: number;
  tech3MinSpawners: number;
}

export interface PowerCardEffects {
  atkBonus?: number;
  hpBonus?: number;
  moveSpeedBonus?: number;
  spawnSpeedBonus?: number;
  incomeBonus?: number;
  bountyBonus?: number;
  critChanceBonus?: number;
  unitArmorBonus?: number;
  structureArmorBonus?: number;
  awakenedChanceBonus?: number;
  ultimateChargeBonus?: number;
  instantGold?: number;
  instantBaseHeal?: number;
  instantUltimateCharge?: number;
}

export interface PowerCardConfig {
  id: string;
  name: string;
  tier: PowerCardTier;
  description: string;
  effects: PowerCardEffects;
}

export interface BattlefieldEventsConfig {
  intervalSeconds: number;
  warningSeconds: number;
  durationSeconds: number;
  meteorShower: {
    strikeIntervalSeconds: number;
    damage: number;
    radius: number;
    minLaneFraction: number;
    maxLaneFraction: number;
  };
  thickFog: {
    rangeMultiplier: number;
    minEffectiveRange: number;
  };
  goldRush: {
    incomeMultiplier: number;
    bountyMultiplier: number;
  };
  manaStorm: {
    damageBonus: number;
    ultimateGainMultiplier: number;
  };
}

export interface PowerCardsConfig {
  triggerSeconds: number[];
  choicesPerOffer: number;
  skirmishAutoPickSeconds: number;
  tierWeightsByOffer: Array<Record<PowerCardTier, number>>;
  cards: PowerCardConfig[];
}

export interface AwakenedConfig {
  baseChance: number;
  pityThreshold: number;
  hpMultiplier: number;
  atkMultiplier: number;
  radiusMultiplier: number;
  bountyMultiplier: number;
}

export interface MidBossConfig {
  spawnTimesSeconds: number[];
  leashRadius: number;
  recruitedBounty: number;
}

export interface UltimatesConfig {
  requiredTechLevel: number;
  maxGauge: number;
  gaugePerDamageTaken: number;
  human: {
    name: string;
    shieldRatio: number;
    durationSeconds: number;
  };
  swarm: {
    name: string;
    maxReviveCount: number;
    lookbackSeconds: number;
    reviveHpRatio: number;
  };
  mech: {
    name: string;
    damage: number;
  };
}

export interface WowConfig {
  events: BattlefieldEventsConfig;
  powerCards: PowerCardsConfig;
  awakened: AwakenedConfig;
  midBoss: MidBossConfig;
  ultimates: UltimatesConfig;
}

export interface GameConfig {
  meta: {
    title: string;
    version: string;
  };
  simulation: {
    tickRate: number;
    unitCapPerSide: number;
  };
  arena: {
    laneLength: number;
    laneHalfHeight: number;
    leftBaseX: number;
    rightBaseX: number;
    baseRadius: number;
    spawnOffsetX: number;
    spawnJitterY: number;
    centerX: number;
    centerRadius: number;
    centerCaptureSeconds: number;
    centerCaptureDecayRate: number;
    separationStrength: number;
    laneAwarenessRange: number;
  };
  economy: {
    startingGold: number;
    incomeIntervalSeconds: number;
    baseIncome: number;
    mineIncome: number;
    centerControlBonus: number;
    mineBaseCost: number;
    mineCostGrowth: number;
    sellRefundRatio: number;
    comebackHpDiffThreshold: number;
    comebackMultiplier: number;
  };
  combat: {
    minDamage: number;
    armorScale: number;
    critChance: number;
    critMultiplier: number;
    varianceMin: number;
    varianceMax: number;
    damageMatrix: Record<DamageType, Record<ArmorType, number>>;
  };
  base: {
    armor: number;
    armorType: ArmorType;
    techLevels: Record<string, TechLevelConfig>;
  };
  tower: TowerConfig;
  races: Record<RaceId, RaceConfig>;
  buildings: Record<BuildingType, BuildingConfig>;
  units: Record<UnitType, UnitConfig>;
  endless: EndlessConfig;
  bot: BotConfig;
  wow: WowConfig;
}

export interface UnitState {
  id: number;
  side: UnitSide;
  type: UnitType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  shieldTimer: number;
  atk: number;
  armor: number;
  armorType: ArmorType;
  damageType: DamageType;
  range: number;
  attackInterval: number;
  attackCooldown: number;
  moveSpeed: number;
  bounty: number;
  awakened: boolean;
  isBoss: boolean;
  targetId: number | 'base' | null;
  starLevel?: 1 | 2 | 3;
  relics?: string[];
  critChanceBonus?: number;
  lifesteal?: number;
  bountyBonus?: number;
}

export interface BuildingState {
  id: number;
  side: Side;
  type: BuildingType;
  slotIndex: number;
  level: 1 | 2 | 3;
  investedGold: number;
  spawnTimer: number;
  relics?: string[];
}

export interface TowerState {
  id: number;
  side: Side;
  slotIndex: number;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  armorType: ArmorType;
  damageType: DamageType;
  range: number;
  attackInterval: number;
  attackCooldown: number;
}

export interface TechUpgradeState {
  targetTech: 2 | 3;
  remainingSeconds: number;
  totalSeconds: number;
}

export interface PowerCardOffer {
  offerIndex: number;
  choices: string[];
  remainingSeconds: number | null;
  rerollsRemaining?: number;
}

export interface RelicOffer {
  choices: string[];
}

export interface RecentDeathRecord {
  unitType: UnitType;
  maxHp: number;
  atk: number;
  armor: number;
  moveSpeed: number;
  radius: number;
  bounty: number;
  awakened: boolean;
  x: number;
  y: number;
  diedAt: number;
}

export interface PlayerState {
  side: Side;
  race: RaceId;
  gold: number;
  techLevel: 1 | 2 | 3;
  techUpgrade: TechUpgradeState | null;
  baseHp: number;
  baseMaxHp: number;
  baseArmor: number;
  maxSlots: number;
  buildings: BuildingState[];
  kills: number;
  lastIncome: number;
  nonAwakenedSpawns: number;
  ultimateGauge: number;
  powerCards: string[];
  pendingPowerCardOffer: PowerCardOffer | null;
  recentDeaths: RecentDeathRecord[];
  relicInventory?: string[];
  pendingRelicOffer?: RelicOffer | null;
  lastInterest?: number;
  nextRelicDropAt?: number;
}

export interface CenterPointState {
  controlledBy: Side | null;
  capturingSide: Side | null;
  captureProgress: number;
  contested: boolean;
}

export interface EndlessState {
  waveNumber: number;
  wavesCleared: number;
  waveTimer: number;
  waveInterval: number;
  personality: EndlessPersonality;
  activeWaveUnitIds: number[];
  waveClearedFlag: boolean;
  hpMultiplier: number;
  atkMultiplier: number;
  score: number;
}

export interface BattlefieldEventState {
  phase: 'idle' | 'warning' | 'active';
  eventType: BattlefieldEventType | null;
  lastEventType: BattlefieldEventType | null;
  nextEventAt: number;
  remainingSeconds: number;
  meteorTimer: number;
}

export interface GameState {
  mode: GameMode;
  seed: number;
  rngState: number;
  tick: number;
  elapsedSeconds: number;
  incomeTimer: number;
  nextEntityId: number;
  players: Record<Side, PlayerState>;
  units: UnitState[];
  towers: TowerState[];
  centerPoint: CenterPointState;
  endless: EndlessState | null;
  battlefieldEvent: BattlefieldEventState;
  powerCardTriggersFired: number;
  bossSpawnsFired: number;
  powerCardPaused: boolean;
  winner: Side | null;
  tftEnabled?: boolean;
}

export type SimCommand =
  | { type: 'build'; side: Side; buildingType: BuildingType }
  | { type: 'sell'; side: Side; buildingId: number }
  | { type: 'upgrade_tech'; side: Side }
  | { type: 'upgrade_building'; side: Side; buildingId: number }
  | { type: 'choose_power_card'; side: Side; cardId: string }
  | { type: 'reroll_power_card'; side: Side }
  | { type: 'forge_relic'; side: Side }
  | { type: 'choose_relic'; side: Side; relicId: string }
  | { type: 'equip_relic'; side: Side; buildingId: number; relicId: string }
  | { type: 'cast_ultimate'; side: Side };

export interface CommandResult {
  ok: boolean;
  reason?: string;
  buildingId?: number;
  refund?: number;
  events?: SimEvent[];
}

export type SimEvent =
  | {
      type: 'spawn';
      unitId: number;
      side: UnitSide;
      unitType: UnitType;
      x: number;
      y: number;
      awakened?: boolean;
      isBoss?: boolean;
    }
  | {
      type: 'damage';
      attackerId: number;
      attackerSide: UnitSide;
      attackerType: UnitType | 'tower' | 'event' | 'ultimate';
      fromX: number;
      fromY: number;
      targetId: number | 'base';
      targetKind: 'unit' | 'tower' | 'base';
      targetSide: UnitSide;
      toX: number;
      toY: number;
      amount: number;
      isCrit: boolean;
    }
  | { type: 'splash'; side: UnitSide; x: number; y: number; radius: number }
  | { type: 'heal'; sourceId: number; side: Side; x: number; y: number; radius: number; totalHealed: number }
  | { type: 'death'; unitId: number; side: UnitSide; x: number; y: number; bounty: number; killerSide: UnitSide }
  | { type: 'tower_destroyed'; towerId: number; side: Side; x: number; y: number; killerSide: UnitSide }
  | { type: 'tech_upgraded'; side: Side; techLevel: 2 | 3 }
  | { type: 'income'; side: Side; amount: number; comebackActive: boolean }
  | { type: 'center_captured'; side: Side }
  | {
      type: 'wave_started';
      waveNumber: number;
      personality: EndlessPersonality;
      unitCount: number;
      hpMultiplier: number;
      atkMultiplier: number;
    }
  | { type: 'wave_cleared'; waveNumber: number; bonusGold: number }
  | { type: 'event_warning'; eventType: BattlefieldEventType; startsIn: number }
  | { type: 'event_started'; eventType: BattlefieldEventType; duration: number }
  | { type: 'event_ended'; eventType: BattlefieldEventType }
  | { type: 'meteor_strike'; x: number; y: number; radius: number; damage: number; hitCount: number }
  | { type: 'power_card_offered'; side: Side; choices: string[]; expiresIn: number | null }
  | { type: 'power_card_chosen'; side: Side; cardId: string; autoPicked: boolean }
  | { type: 'relic_offered'; side: Side; choices: string[]; freeDrop: boolean }
  | { type: 'relic_equipped'; side: Side; buildingId: number; relicId: string }
  | { type: 'building_upgraded'; side: Side; buildingId: number; level: 2 | 3 }
  | { type: 'unit_awakened'; unitId: number; side: Side; unitType: UnitType; x: number; y: number }
  | { type: 'boss_spawned'; unitId: number; x: number; y: number; hp: number }
  | { type: 'boss_recruited'; unitId: number; side: Side; x: number; y: number }
  | { type: 'ultimate_cast'; side: Side; race: RaceId; affectedCount: number }
  | { type: 'victory'; winner: Side };

export type ClientGameMode = GameMode | 'pvp' | 'spectate' | 'replay';

export type CosmeticThemeId =
  | 'classic'
  | 'royal_gold'
  | 'crimson_iron'
  | 'emerald_jade'
  | 'obsidian_violet';

export interface CosmeticThemeConfig {
  id: CosmeticThemeId;
  name: string;
  bannerHex: number;
  trimHex: number;
  stoneTintHex: number;
  swatchCss: string;
}

export interface ReplayCommandEntry {
  tick: number;
  command: SimCommand;
}

export interface ReplayLog {
  version: 1;
  id: string;
  createdAt: string;
  mode: GameMode;
  source: 'skirmish' | 'endless' | 'pvp';
  seed: number;
  leftRace: RaceId;
  rightRace: RaceId;
  leftName: string;
  rightName: string;
  leftCosmetic?: CosmeticThemeId;
  rightCosmetic?: CosmeticThemeId;
  commands: ReplayCommandEntry[];
  totalTicks: number;
  winner: Side | null;
  finalChecksum: number;
}

export interface ReplaySummary {
  id: string;
  createdAt: string;
  mode: GameMode;
  source: 'skirmish' | 'endless' | 'pvp';
  seed: number;
  leftRace: RaceId;
  rightRace: RaceId;
  leftName: string;
  rightName: string;
  winner: Side | null;
  totalTicks: number;
  commandCount: number;
  finalChecksum: number;
}

export type ClientCommandPayload =
  | { type: 'build'; buildingType: BuildingType }
  | { type: 'sell'; buildingId: number }
  | { type: 'upgrade_tech' }
  | { type: 'upgrade_building'; buildingId: number }
  | { type: 'choose_power_card'; cardId: string }
  | { type: 'reroll_power_card' }
  | { type: 'forge_relic' }
  | { type: 'choose_relic'; relicId: string }
  | { type: 'equip_relic'; buildingId: number; relicId: string }
  | { type: 'cast_ultimate' };

export interface PvpJoinOptions {
  playerId: string;
  nickname: string;
  race: RaceId;
  roomCode?: string;
  spectate?: boolean;
  cosmetic?: CosmeticThemeId;
}

export interface PvpPlayerMeta {
  side: Side;
  playerId: string;
  nickname: string;
  race: RaceId;
  elo: number;
  connected: boolean;
  cosmetic?: CosmeticThemeId;
}

export interface PvpEloSummary {
  leftElo: number;
  rightElo: number;
  delta: number;
  winnerSide: Side;
}

export interface PvpRoomMetaMessage {
  roomId: string;
  roomCode: string | null;
  status: 'waiting' | 'active' | 'finished';
  yourSide: Side | 'spectator';
  players: Partial<Record<Side, PvpPlayerMeta>>;
  spectatorCount?: number;
  replayId?: string;
  eloResult?: PvpEloSummary;
}

export interface LiveRoomSummary {
  roomId: string;
  roomCode: string | null;
  status: 'waiting' | 'active' | 'finished';
  left?: { nickname: string; race: RaceId; elo: number };
  right?: { nickname: string; race: RaceId; elo: number };
  spectatorCount: number;
}

export interface PvpSnapshotMessage {
  state: GameState;
  events: SimEvent[];
}

export interface PvpLeaderboardEntry {
  playerId: string;
  nickname: string;
  elo: number;
  wins: number;
  losses: number;
  updatedAt: string;
}

export interface EndlessLeaderboardEntry {
  id: number;
  playerId: string;
  nickname: string;
  race: RaceId;
  wavesCleared: number;
  score: number;
  survivalSeconds: number;
  createdAt: string;
}

export interface SubmitEndlessScorePayload {
  playerId: string;
  nickname: string;
  race: RaceId;
  wavesCleared: number;
  score: number;
  survivalSeconds: number;
}
