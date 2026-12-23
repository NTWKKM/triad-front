import type { SeededRng } from './rng.js';
import type {
  BuildingState,
  BuildingType,
  PlayerState,
  PowerCardTier,
  Side,
  UnitState,
} from './types.js';

export type TraitId = 'vanguard' | 'marksman' | 'artillery' | 'guild' | 'warlord';
export type TraitTier = 'none' | 'bronze' | 'silver' | 'gold';

export interface TraitThresholdBonus {
  count: number;
  tier: Exclude<TraitTier, 'none'>;
  label: string;
  atkBonus?: number;
  hpBonus?: number;
  armorBonus?: number;
  critChanceBonus?: number;
  moveSpeedBonus?: number;
  spawnSpeedBonus?: number;
  incomeBonus?: number;
  structureDamageBonus?: number;
}

export interface TraitConfig {
  id: TraitId;
  name: string;
  shortCode: string;
  description: string;
  sources: BuildingType[];
  fromUpgraded?: boolean;
  thresholds: TraitThresholdBonus[];
}

export interface ActiveTraitStatus {
  id: TraitId;
  name: string;
  shortCode: string;
  count: number;
  tier: TraitTier;
  nextThreshold: number | null;
  thresholds: number[];
  activeLabel: string;
  description: string;
}

export interface AggregatedTraitBonuses {
  atkBonus: number;
  hpBonus: number;
  armorBonus: number;
  critChanceBonus: number;
  moveSpeedBonus: number;
  spawnSpeedBonus: number;
  incomeBonus: number;
  structureDamageBonus: number;
}

export type RelicId =
  | 'sunblade'
  | 'titan_heart'
  | 'phantom_edge'
  | 'chrono_core'
  | 'aegis_plate'
  | 'windrunner'
  | 'gilded_seal'
  | 'vampiric_fang';

export interface RelicEffects {
  atkBonus?: number;
  hpBonus?: number;
  armorBonus?: number;
  critChanceBonus?: number;
  spawnSpeedBonus?: number;
  moveSpeedBonus?: number;
  bountyBonus?: number;
  lifesteal?: number;
}

export interface RelicConfig {
  id: RelicId;
  name: string;
  shortCode: string;
  tier: PowerCardTier;
  description: string;
  colorCss: string;
  colorHex: number;
  effects: RelicEffects;
}

export const TFT_INTEREST_STEP_GOLD = 100;
export const TFT_INTEREST_PER_STEP = 10;
export const TFT_INTEREST_MAX = 50;
export const TFT_RELIC_FORGE_COST = 180;
export const TFT_MAX_RELICS_PER_BUILDING = 2;
export const TFT_RELIC_DROP_INTERVAL_SECONDS = 75;
export const TFT_FIRST_RELIC_DROP_SECONDS = 40;
export const TFT_LV3_COST_MULTIPLIER = 1.6;
export const TFT_LV3_STAT_MULTIPLIER = 2.1;
export const TFT_LV3_BONUS_ARMOR = 10;

export const TRAIT_CONFIGS: readonly TraitConfig[] = [
  {
    id: 'vanguard',
    name: 'Vanguard',
    shortCode: 'VNG',
    description: 'Frontline armor & max HP from Melee, Tank, and Sanctum.',
    sources: ['melee', 'tank', 'special'],
    thresholds: [
      { count: 2, tier: 'bronze', label: '+12 Armor · +10% HP', armorBonus: 12, hpBonus: 0.1 },
      { count: 4, tier: 'silver', label: '+28 Armor · +22% HP', armorBonus: 28, hpBonus: 0.22 },
      { count: 6, tier: 'gold', label: '+50 Armor · +38% HP', armorBonus: 50, hpBonus: 0.38 },
    ],
  },
  {
    id: 'marksman',
    name: 'Marksman',
    shortCode: 'MRK',
    description: 'Bonus ATK & Crit from Archery Ranges and Towers.',
    sources: ['ranged', 'tower'],
    thresholds: [
      { count: 2, tier: 'bronze', label: '+15% ATK · +10% Crit', atkBonus: 0.15, critChanceBonus: 0.1 },
      { count: 4, tier: 'silver', label: '+32% ATK · +18% Crit', atkBonus: 0.32, critChanceBonus: 0.18 },
      { count: 6, tier: 'gold', label: '+55% ATK · +28% Crit', atkBonus: 0.55, critChanceBonus: 0.28 },
    ],
  },
  {
    id: 'artillery',
    name: 'Artillery',
    shortCode: 'ART',
    description: 'Extra damage & siege pressure from Siege Workshops and Towers.',
    sources: ['siege', 'tower'],
    thresholds: [
      {
        count: 2,
        tier: 'bronze',
        label: '+12% ATK · +18% vs Structures',
        atkBonus: 0.12,
        structureDamageBonus: 0.18,
      },
      {
        count: 3,
        tier: 'silver',
        label: '+25% ATK · +35% vs Structures',
        atkBonus: 0.25,
        structureDamageBonus: 0.35,
      },
      {
        count: 5,
        tier: 'gold',
        label: '+42% ATK · +60% vs Structures',
        atkBonus: 0.42,
        structureDamageBonus: 0.6,
      },
    ],
  },
  {
    id: 'guild',
    name: 'Guild',
    shortCode: 'GLD',
    description: 'Boosts income & spawn speed from Gold Mines.',
    sources: ['mine'],
    thresholds: [
      { count: 2, tier: 'bronze', label: '+15% Income · +10% Spawn', incomeBonus: 0.15, spawnSpeedBonus: 0.1 },
      { count: 3, tier: 'silver', label: '+30% Income · +22% Spawn', incomeBonus: 0.3, spawnSpeedBonus: 0.22 },
      { count: 4, tier: 'gold', label: '+50% Income · +35% Spawn', incomeBonus: 0.5, spawnSpeedBonus: 0.35 },
    ],
  },
  {
    id: 'warlord',
    name: 'Warlord',
    shortCode: 'WRL',
    description: 'Tempo buffs from 2★ and 3★ upgraded buildings.',
    sources: [],
    fromUpgraded: true,
    thresholds: [
      {
        count: 1,
        tier: 'bronze',
        label: '+10% Speed · +8% Spawn',
        moveSpeedBonus: 0.1,
        spawnSpeedBonus: 0.08,
      },
      {
        count: 3,
        tier: 'silver',
        label: '+20% Speed · +18% Spawn · +12% ATK',
        moveSpeedBonus: 0.2,
        spawnSpeedBonus: 0.18,
        atkBonus: 0.12,
      },
      {
        count: 5,
        tier: 'gold',
        label: '+32% Speed · +30% Spawn · +25% ATK',
        moveSpeedBonus: 0.32,
        spawnSpeedBonus: 0.3,
        atkBonus: 0.25,
      },
    ],
  },
];

export const RELIC_CONFIGS: readonly RelicConfig[] = [
  {
    id: 'sunblade',
    name: 'Sunblade',
    shortCode: 'SB',
    tier: 'common',
    description: '+24% ATK for units from this slot',
    colorCss: '#f59e0b',
    colorHex: 0xf59e0b,
    effects: { atkBonus: 0.24 },
  },
  {
    id: 'titan_heart',
    name: 'Titan Heart',
    shortCode: 'TH',
    tier: 'common',
    description: '+35% Max HP for units from this slot',
    colorCss: '#ef4444',
    colorHex: 0xef4444,
    effects: { hpBonus: 0.35 },
  },
  {
    id: 'aegis_plate',
    name: 'Aegis Plate',
    shortCode: 'AP',
    tier: 'common',
    description: '+22 Armor for units from this slot',
    colorCss: '#60a5fa',
    colorHex: 0x60a5fa,
    effects: { armorBonus: 22 },
  },
  {
    id: 'windrunner',
    name: 'Windrunner',
    shortCode: 'WR',
    tier: 'common',
    description: '+28% Move Speed for units from this slot',
    colorCss: '#34d399',
    colorHex: 0x34d399,
    effects: { moveSpeedBonus: 0.28 },
  },
  {
    id: 'phantom_edge',
    name: 'Phantom Edge',
    shortCode: 'PE',
    tier: 'rare',
    description: '+22% Crit & +12% ATK',
    colorCss: '#c084fc',
    colorHex: 0xc084fc,
    effects: { critChanceBonus: 0.22, atkBonus: 0.12 },
  },
  {
    id: 'chrono_core',
    name: 'Chrono Core',
    shortCode: 'CC',
    tier: 'rare',
    description: '+30% Spawn Speed for this slot',
    colorCss: '#38bdf8',
    colorHex: 0x38bdf8,
    effects: { spawnSpeedBonus: 0.3 },
  },
  {
    id: 'gilded_seal',
    name: 'Gilded Seal',
    shortCode: 'GS',
    tier: 'rare',
    description: '+55% Kill Bounty for units from this slot',
    colorCss: '#fbbf24',
    colorHex: 0xfbbf24,
    effects: { bountyBonus: 0.55 },
  },
  {
    id: 'vampiric_fang',
    name: 'Vampiric Fang',
    shortCode: 'VF',
    tier: 'epic',
    description: '14% Lifesteal on hit & +10% ATK',
    colorCss: '#fb7185',
    colorHex: 0xfb7185,
    effects: { lifesteal: 0.14, atkBonus: 0.1 },
  },
];

export const ALL_RELIC_IDS: readonly RelicId[] = RELIC_CONFIGS.map((r) => r.id);

export function getRelicById(id: string): RelicConfig | undefined {
  return RELIC_CONFIGS.find((r) => r.id === id);
}

export function getTraitById(id: TraitId): TraitConfig | undefined {
  return TRAIT_CONFIGS.find((t) => t.id === id);
}

export function getBuildingTraits(type: BuildingType): TraitId[] {
  const result: TraitId[] = [];
  for (const trait of TRAIT_CONFIGS) {
    if (trait.sources.includes(type)) {
      result.push(trait.id);
    }
  }
  return result;
}

export function countPlayerTrait(player: PlayerState, trait: TraitConfig): number {
  let count = 0;
  for (const b of player.buildings) {
    if (trait.fromUpgraded) {
      if (b.level >= 2) count += b.level >= 3 ? 2 : 1;
    } else if (trait.sources.includes(b.type)) {
      count += 1;
    }
  }
  return count;
}

export function getActiveTraits(player: PlayerState): ActiveTraitStatus[] {
  return TRAIT_CONFIGS.map((trait) => {
    const count = countPlayerTrait(player, trait);
    let tier: TraitTier = 'none';
    let activeLabel = '';
    let nextThreshold: number | null = null;

    for (const th of trait.thresholds) {
      if (count >= th.count) {
        tier = th.tier;
        activeLabel = th.label;
      } else if (nextThreshold === null) {
        nextThreshold = th.count;
      }
    }

    return {
      id: trait.id,
      name: trait.name,
      shortCode: trait.shortCode,
      count,
      tier,
      nextThreshold,
      thresholds: trait.thresholds.map((th) => th.count),
      activeLabel,
      description: trait.description,
    };
  });
}

export function getPlayerTraitBonuses(player: PlayerState): AggregatedTraitBonuses {
  const bonuses: AggregatedTraitBonuses = {
    atkBonus: 0,
    hpBonus: 0,
    armorBonus: 0,
    critChanceBonus: 0,
    moveSpeedBonus: 0,
    spawnSpeedBonus: 0,
    incomeBonus: 0,
    structureDamageBonus: 0,
  };

  for (const trait of TRAIT_CONFIGS) {
    const count = countPlayerTrait(player, trait);
    let best: TraitThresholdBonus | null = null;
    for (const th of trait.thresholds) {
      if (count >= th.count) best = th;
    }
    if (!best) continue;
    if (best.atkBonus) bonuses.atkBonus += best.atkBonus;
    if (best.hpBonus) bonuses.hpBonus += best.hpBonus;
    if (best.armorBonus) bonuses.armorBonus += best.armorBonus;
    if (best.critChanceBonus) bonuses.critChanceBonus += best.critChanceBonus;
    if (best.moveSpeedBonus) bonuses.moveSpeedBonus += best.moveSpeedBonus;
    if (best.spawnSpeedBonus) bonuses.spawnSpeedBonus += best.spawnSpeedBonus;
    if (best.incomeBonus) bonuses.incomeBonus += best.incomeBonus;
    if (best.structureDamageBonus) bonuses.structureDamageBonus += best.structureDamageBonus;
  }

  return bonuses;
}

export function getBuildingRelicBonuses(building: BuildingState): Required<RelicEffects> {
  const out: Required<RelicEffects> = {
    atkBonus: 0,
    hpBonus: 0,
    armorBonus: 0,
    critChanceBonus: 0,
    spawnSpeedBonus: 0,
    moveSpeedBonus: 0,
    bountyBonus: 0,
    lifesteal: 0,
  };
  for (const id of building.relics ?? []) {
    const cfg = getRelicById(id);
    if (!cfg) continue;
    const fx = cfg.effects;
    if (fx.atkBonus) out.atkBonus += fx.atkBonus;
    if (fx.hpBonus) out.hpBonus += fx.hpBonus;
    if (fx.armorBonus) out.armorBonus += fx.armorBonus;
    if (fx.critChanceBonus) out.critChanceBonus += fx.critChanceBonus;
    if (fx.spawnSpeedBonus) out.spawnSpeedBonus += fx.spawnSpeedBonus;
    if (fx.moveSpeedBonus) out.moveSpeedBonus += fx.moveSpeedBonus;
    if (fx.bountyBonus) out.bountyBonus += fx.bountyBonus;
    if (fx.lifesteal) out.lifesteal += fx.lifesteal;
  }
  return out;
}

export function calculateInterestBonus(gold: number): number {
  if (gold < TFT_INTEREST_STEP_GOLD) return 0;
  const steps = Math.floor(gold / TFT_INTEREST_STEP_GOLD);
  return Math.min(TFT_INTEREST_MAX, steps * TFT_INTEREST_PER_STEP);
}

export function getLv3UpgradeCost(baseCost: number): number {
  return Math.round(baseCost * TFT_LV3_COST_MULTIPLIER);
}

export function rollRelicChoices(rng: SeededRng, count = 3): RelicId[] {
  const pool = [...ALL_RELIC_IDS];
  const chosen: RelicId[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = rng.nextInt(0, pool.length - 1);
    const [picked] = pool.splice(idx, 1);
    if (picked) chosen.push(picked);
  }
  return chosen;
}

export function getUnitStarLevel(unit: UnitState): 1 | 2 | 3 {
  return unit.starLevel ?? 1;
}

export function getSideLabel(side: Side): string {
  return side === 'left' ? 'Left' : 'Right';
}
