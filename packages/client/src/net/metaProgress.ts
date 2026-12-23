import { getActiveTraits, type PlayerState, type TraitId } from '@triad-front/shared';

export interface MilestoneDef {
  id: string;
  title: string;
  description: string;
  check: (p: MetaProgress) => boolean;
}

export interface MetaProgress {
  matchesPlayed: number;
  wins: number;
  currentWinStreak: number;
  bestWinStreak: number;
  bestEndlessWave: number;
  bestEndlessScore: number;
  threeStarForged: number;
  relicsEquipped: number;
  maxGoldTraitsInMatch: number;
  discoveredTraits: TraitId[];
  discoveredRelics: string[];
  unlockedMilestones: string[];
}

const STORAGE_KEY = 'triad_front_meta_v1';

export const MILESTONES: readonly MilestoneDef[] = [
  {
    id: 'first_victory',
    title: 'First Command',
    description: 'Win your first Skirmish battle.',
    check: (p) => p.wins >= 1,
  },
  {
    id: 'win_streak_3',
    title: 'Unbroken Banner',
    description: 'Reach a 3-game win streak.',
    check: (p) => p.bestWinStreak >= 3,
  },
  {
    id: 'relic_smith',
    title: 'Relic Tactician',
    description: 'Equip 3 Relics onto your buildings.',
    check: (p) => p.relicsEquipped >= 3,
  },
  {
    id: 'masterwork_star',
    title: '3-Star Masterwork',
    description: 'Upgrade any building to Lv3 (★★★).',
    check: (p) => p.threeStarForged >= 1,
  },
  {
    id: 'synergy_architect',
    title: 'Synergy Architect',
    description: 'Discover all 5 Army Traits.',
    check: (p) => p.discoveredTraits.length >= 5,
  },
  {
    id: 'endless_veteran',
    title: 'Endless Veteran',
    description: 'Clear 5 waves in Endless Survival.',
    check: (p) => p.bestEndlessWave >= 5,
  },
];

export function createDefaultMetaProgress(): MetaProgress {
  return {
    matchesPlayed: 0,
    wins: 0,
    currentWinStreak: 0,
    bestWinStreak: 0,
    bestEndlessWave: 0,
    bestEndlessScore: 0,
    threeStarForged: 0,
    relicsEquipped: 0,
    maxGoldTraitsInMatch: 0,
    discoveredTraits: [],
    discoveredRelics: [],
    unlockedMilestones: [],
  };
}

export function loadMetaProgress(): MetaProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultMetaProgress();
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    return {
      ...createDefaultMetaProgress(),
      ...parsed,
      discoveredTraits: Array.isArray(parsed.discoveredTraits) ? parsed.discoveredTraits : [],
      discoveredRelics: Array.isArray(parsed.discoveredRelics) ? parsed.discoveredRelics : [],
      unlockedMilestones: Array.isArray(parsed.unlockedMilestones) ? parsed.unlockedMilestones : [],
    };
  } catch {
    return createDefaultMetaProgress();
  }
}

function saveAndCheckMilestones(p: MetaProgress): MetaProgress {
  const unlocked = new Set(p.unlockedMilestones);
  for (const m of MILESTONES) {
    if (m.check(p)) unlocked.add(m.id);
  }
  p.unlockedMilestones = Array.from(unlocked);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // Ignore storage quota errors
  }
  return p;
}

export function recordTraitsFromPlayer(player: PlayerState): void {
  const p = loadMetaProgress();
  const traits = getActiveTraits(player);
  const discovered = new Set<TraitId>(p.discoveredTraits);
  let goldCount = 0;
  let changed = false;
  for (const t of traits) {
    if (t.tier !== 'none') {
      if (!discovered.has(t.id)) {
        discovered.add(t.id);
        changed = true;
      }
      if (t.tier === 'gold') goldCount += 1;
    }
  }
  if (goldCount > p.maxGoldTraitsInMatch) {
    p.maxGoldTraitsInMatch = goldCount;
    changed = true;
  }
  if (changed) {
    p.discoveredTraits = Array.from(discovered);
    saveAndCheckMilestones(p);
  }
}

export function recordThreeStarForge(): void {
  const p = loadMetaProgress();
  p.threeStarForged += 1;
  saveAndCheckMilestones(p);
}

export function recordRelicEquipped(relicId: string): void {
  const p = loadMetaProgress();
  p.relicsEquipped += 1;
  if (!p.discoveredRelics.includes(relicId)) {
    p.discoveredRelics.push(relicId);
  }
  saveAndCheckMilestones(p);
}

export function recordMatchCompleted(opts: {
  mode: 'skirmish' | 'endless';
  won: boolean;
  wavesCleared?: number;
  endlessScore?: number;
}): void {
  const p = loadMetaProgress();
  p.matchesPlayed += 1;
  if (opts.mode === 'skirmish') {
    if (opts.won) {
      p.wins += 1;
      p.currentWinStreak += 1;
      if (p.currentWinStreak > p.bestWinStreak) {
        p.bestWinStreak = p.currentWinStreak;
      }
    } else {
      p.currentWinStreak = 0;
    }
  } else {
    const waves = opts.wavesCleared ?? 0;
    const score = opts.endlessScore ?? 0;
    if (waves > p.bestEndlessWave) p.bestEndlessWave = waves;
    if (score > p.bestEndlessScore) p.bestEndlessScore = score;
  }
  saveAndCheckMilestones(p);
}
