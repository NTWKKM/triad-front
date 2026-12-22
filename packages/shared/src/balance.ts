import { BotController, type BotStyle } from './bot.js';
import { DEFAULT_GAME_CONFIG } from './config.js';
import { createGameState, stepSimulation } from './simulation.js';
import type { GameConfig, RaceId, Side } from './types.js';

export interface BalanceMatchSpec {
  leftRace: RaceId;
  rightRace: RaceId;
  seed: number;
  leftStyle?: BotStyle;
  rightStyle?: BotStyle;
  maxSeconds?: number;
}

export interface SideMatchMetrics {
  race: RaceId;
  style: BotStyle;
  tech2At: number | null;
  tech3At: number | null;
  centerControlSeconds: number;
  bossRecruits: number;
  ultimateCasts: number;
  powerCardsChosen: number;
  finalBaseHpRatio: number;
}

export interface BalanceMatchResult {
  seed: number;
  leftRace: RaceId;
  rightRace: RaceId;
  winner: Side | null;
  timedOut: boolean;
  durationSeconds: number;
  centerCaptures: number;
  bossSpawns: number;
  bossRecruitedBy: Side[];
  sides: Record<Side, SideMatchMetrics>;
}

export interface MatchupSummary {
  matchup: string;
  raceA: RaceId;
  raceB: RaceId;
  games: number;
  raceAWins: number;
  raceBWins: number;
  timeouts: number;
  raceAWinRate: number;
  avgDurationSeconds: number;
  medianDurationSeconds: number;
  p95DurationSeconds: number;
}

export interface RaceSummary {
  race: RaceId;
  crossGames: number;
  crossWins: number;
  crossLosses: number;
  crossTimeouts: number;
  crossWinRate: number;
  tech2Rate: number;
  avgTech2Seconds: number | null;
  tech3Rate: number;
  avgTech3Seconds: number | null;
  avgCenterControlRate: number;
  ultimateCastRate: number;
  avgUltimateCasts: number;
  bossRecruitRate: number;
}

export interface MirrorSummary {
  race: RaceId;
  games: number;
  leftWins: number;
  rightWins: number;
  timeouts: number;
  leftWinRate: number;
}

export interface BalanceReport {
  totalGames: number;
  crossGames: number;
  mirrorGames: number;
  timeouts: number;
  timeoutRate: number;
  avgDurationSeconds: number;
  medianDurationSeconds: number;
  p95DurationSeconds: number;
  centerCaptureMatchRate: number;
  bossSpawnMatchRate: number;
  bossRecruitMatchRate: number;
  bossRecruiterWinRate: number | null;
  ultimateMatchRate: number;
  avgPowerCardsPerSide: number;
  races: Record<RaceId, RaceSummary>;
  matchups: MatchupSummary[];
  mirrors: MirrorSummary[];
}

export const ALL_RACES: readonly RaceId[] = ['human', 'swarm', 'mech'];
export const ALL_BOT_STYLES: readonly BotStyle[] = ['balanced', 'aggressive', 'economic'];

export function runHeadlessMatch(
  spec: BalanceMatchSpec,
  config: GameConfig = DEFAULT_GAME_CONFIG
): BalanceMatchResult {
  const maxSeconds = spec.maxSeconds ?? 1200;
  const dt = 1 / config.simulation.tickRate;
  const maxTicks = Math.round(maxSeconds * config.simulation.tickRate);

  const leftStyle: BotStyle = spec.leftStyle ?? 'balanced';
  const rightStyle: BotStyle = spec.rightStyle ?? 'balanced';

  const state = createGameState({
    mode: 'skirmish',
    seed: spec.seed,
    leftRace: spec.leftRace,
    rightRace: spec.rightRace,
    config,
  });

  const leftBot = new BotController(
    { side: 'left', seed: spec.seed + 101, style: leftStyle },
    config
  );
  const rightBot = new BotController(
    { side: 'right', seed: spec.seed + 202, style: rightStyle },
    config
  );

  const sideMetrics: Record<Side, SideMatchMetrics> = {
    left: {
      race: spec.leftRace,
      style: leftStyle,
      tech2At: null,
      tech3At: null,
      centerControlSeconds: 0,
      bossRecruits: 0,
      ultimateCasts: 0,
      powerCardsChosen: 0,
      finalBaseHpRatio: 1,
    },
    right: {
      race: spec.rightRace,
      style: rightStyle,
      tech2At: null,
      tech3At: null,
      centerControlSeconds: 0,
      bossRecruits: 0,
      ultimateCasts: 0,
      powerCardsChosen: 0,
      finalBaseHpRatio: 1,
    },
  };

  let centerCaptures = 0;
  let bossSpawns = 0;
  const bossRecruitedBy: Side[] = [];

  for (let tick = 0; tick < maxTicks && state.winner === null; tick++) {
    const leftRes = leftBot.step(state, dt, config);
    if (leftRes?.ok && leftRes.events) {
      for (const ev of leftRes.events) {
        if (ev.type === 'ultimate_cast') {
          sideMetrics[ev.side].ultimateCasts += 1;
        }
      }
    }

    const rightRes = rightBot.step(state, dt, config);
    if (rightRes?.ok && rightRes.events) {
      for (const ev of rightRes.events) {
        if (ev.type === 'ultimate_cast') {
          sideMetrics[ev.side].ultimateCasts += 1;
        }
      }
    }

    const events = stepSimulation(state, config);

    if (state.centerPoint.controlledBy === 'left') {
      sideMetrics.left.centerControlSeconds += dt;
    } else if (state.centerPoint.controlledBy === 'right') {
      sideMetrics.right.centerControlSeconds += dt;
    }

    for (const ev of events) {
      switch (ev.type) {
        case 'tech_upgraded':
          if (ev.techLevel === 2 && sideMetrics[ev.side].tech2At === null) {
            sideMetrics[ev.side].tech2At = state.elapsedSeconds;
          } else if (ev.techLevel === 3 && sideMetrics[ev.side].tech3At === null) {
            sideMetrics[ev.side].tech3At = state.elapsedSeconds;
          }
          break;
        case 'center_captured':
          centerCaptures += 1;
          break;
        case 'boss_spawned':
          bossSpawns += 1;
          break;
        case 'boss_recruited':
          sideMetrics[ev.side].bossRecruits += 1;
          bossRecruitedBy.push(ev.side);
          break;
        case 'ultimate_cast':
          sideMetrics[ev.side].ultimateCasts += 1;
          break;
        default:
          break;
      }
    }
  }

  sideMetrics.left.powerCardsChosen = state.players.left.powerCards.length;
  sideMetrics.right.powerCardsChosen = state.players.right.powerCards.length;
  sideMetrics.left.finalBaseHpRatio = state.players.left.baseHp / state.players.left.baseMaxHp;
  sideMetrics.right.finalBaseHpRatio = state.players.right.baseHp / state.players.right.baseMaxHp;

  return {
    seed: spec.seed,
    leftRace: spec.leftRace,
    rightRace: spec.rightRace,
    winner: state.winner,
    timedOut: state.winner === null,
    durationSeconds: Number(state.elapsedSeconds.toFixed(2)),
    centerCaptures,
    bossSpawns,
    bossRecruitedBy,
    sides: sideMetrics,
  };
}

export function buildMatchSchedule(options?: {
  crossGamesPerOrderedPair?: number;
  mirrorGamesPerRace?: number;
  baseSeed?: number;
  maxSeconds?: number;
}): BalanceMatchSpec[] {
  const crossPerOrdered = options?.crossGamesPerOrderedPair ?? 150;
  const mirrorPerRace = options?.mirrorGamesPerRace ?? 50;
  const baseSeed = options?.baseSeed ?? 10000;
  const maxSeconds = options?.maxSeconds ?? 1200;

  const specs: BalanceMatchSpec[] = [];
  let seedCursor = baseSeed;

  const orderedCrossPairs: Array<[RaceId, RaceId]> = [
    ['human', 'swarm'],
    ['swarm', 'human'],
    ['swarm', 'mech'],
    ['mech', 'swarm'],
    ['mech', 'human'],
    ['human', 'mech'],
  ];

  // Cycle across all 9 (leftStyle, rightStyle) combinations deterministically
  for (const [leftRace, rightRace] of orderedCrossPairs) {
    for (let i = 0; i < crossPerOrdered; i++) {
      const styleIdx = i % 9;
      const leftStyle = ALL_BOT_STYLES[Math.floor(styleIdx / 3)]!;
      const rightStyle = ALL_BOT_STYLES[styleIdx % 3]!;
      specs.push({
        leftRace,
        rightRace,
        leftStyle,
        rightStyle,
        seed: seedCursor++,
        maxSeconds,
      });
    }
  }

  for (const race of ALL_RACES) {
    for (let i = 0; i < mirrorPerRace; i++) {
      const style = ALL_BOT_STYLES[i % ALL_BOT_STYLES.length]!;
      specs.push({
        leftRace: race,
        rightRace: race,
        leftStyle: style,
        rightStyle: style,
        seed: seedCursor++,
        maxSeconds,
      });
    }
  }

  return specs;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx]!;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function aggregateBalanceReport(results: BalanceMatchResult[]): BalanceReport {
  const totalGames = results.length;
  const crossResults = results.filter((r) => r.leftRace !== r.rightRace);
  const mirrorResults = results.filter((r) => r.leftRace === r.rightRace);

  const durations = results.map((r) => r.durationSeconds).sort((a, b) => a - b);
  const timeouts = results.filter((r) => r.timedOut).length;

  let centerCaptureMatches = 0;
  let bossSpawnMatches = 0;
  let bossRecruitMatches = 0;
  let bossRecruitDecisions = 0;
  let bossRecruiterWins = 0;
  let ultimateMatches = 0;
  let totalPowerCards = 0;

  for (const r of results) {
    if (r.centerCaptures > 0) centerCaptureMatches += 1;
    if (r.bossSpawns > 0) bossSpawnMatches += 1;
    if (r.bossRecruitedBy.length > 0) {
      bossRecruitMatches += 1;
      const firstRecruiter = r.bossRecruitedBy[0]!;
      if (r.winner !== null) {
        bossRecruitDecisions += 1;
        if (r.winner === firstRecruiter) bossRecruiterWins += 1;
      }
    }
    if (r.sides.left.ultimateCasts > 0 || r.sides.right.ultimateCasts > 0) {
      ultimateMatches += 1;
    }
    totalPowerCards += r.sides.left.powerCardsChosen + r.sides.right.powerCardsChosen;
  }

  const races = {} as Record<RaceId, RaceSummary>;
  for (const race of ALL_RACES) {
    let crossGames = 0;
    let crossWins = 0;
    let crossLosses = 0;
    let crossTimeouts = 0;
    const tech2Times: number[] = [];
    const tech3Times: number[] = [];
    const centerRates: number[] = [];
    let ultimateAppearances = 0;
    let totalUltimates = 0;
    let bossRecruitAppearances = 0;

    for (const r of crossResults) {
      const side: Side | null =
        r.leftRace === race ? 'left' : r.rightRace === race ? 'right' : null;
      if (!side) continue;

      crossGames += 1;
      if (r.winner === null) {
        crossTimeouts += 1;
      } else if (r.winner === side) {
        crossWins += 1;
      } else {
        crossLosses += 1;
      }

      const m = r.sides[side];
      if (m.tech2At !== null) tech2Times.push(m.tech2At);
      if (m.tech3At !== null) tech3Times.push(m.tech3At);
      if (r.durationSeconds > 0) {
        centerRates.push(m.centerControlSeconds / r.durationSeconds);
      }
      if (m.ultimateCasts > 0) ultimateAppearances += 1;
      totalUltimates += m.ultimateCasts;
      if (m.bossRecruits > 0) bossRecruitAppearances += 1;
    }

    const decided = crossWins + crossLosses;
    races[race] = {
      race,
      crossGames,
      crossWins,
      crossLosses,
      crossTimeouts,
      crossWinRate: decided > 0 ? crossWins / decided : 0,
      tech2Rate: crossGames > 0 ? tech2Times.length / crossGames : 0,
      avgTech2Seconds: average(tech2Times),
      tech3Rate: crossGames > 0 ? tech3Times.length / crossGames : 0,
      avgTech3Seconds: average(tech3Times),
      avgCenterControlRate: average(centerRates) ?? 0,
      ultimateCastRate: crossGames > 0 ? ultimateAppearances / crossGames : 0,
      avgUltimateCasts: crossGames > 0 ? totalUltimates / crossGames : 0,
      bossRecruitRate: crossGames > 0 ? bossRecruitAppearances / crossGames : 0,
    };
  }

  const unorderedPairs: Array<[RaceId, RaceId]> = [
    ['human', 'swarm'],
    ['swarm', 'mech'],
    ['mech', 'human'],
  ];

  const matchups: MatchupSummary[] = unorderedPairs.map(([raceA, raceB]) => {
    const pairGames = crossResults.filter(
      (r) =>
        (r.leftRace === raceA && r.rightRace === raceB) ||
        (r.leftRace === raceB && r.rightRace === raceA)
    );
    let raceAWins = 0;
    let raceBWins = 0;
    let pairTimeouts = 0;
    const pairDurations = pairGames.map((r) => r.durationSeconds).sort((a, b) => a - b);

    for (const r of pairGames) {
      if (r.winner === null) {
        pairTimeouts += 1;
      } else {
        const winnerRace = r.winner === 'left' ? r.leftRace : r.rightRace;
        if (winnerRace === raceA) raceAWins += 1;
        else raceBWins += 1;
      }
    }

    const decided = raceAWins + raceBWins;
    return {
      matchup: `${raceA} vs ${raceB}`,
      raceA,
      raceB,
      games: pairGames.length,
      raceAWins,
      raceBWins,
      timeouts: pairTimeouts,
      raceAWinRate: decided > 0 ? raceAWins / decided : 0,
      avgDurationSeconds: average(pairDurations) ?? 0,
      medianDurationSeconds: percentile(pairDurations, 0.5),
      p95DurationSeconds: percentile(pairDurations, 0.95),
    };
  });

  const mirrors: MirrorSummary[] = ALL_RACES.map((race) => {
    const games = mirrorResults.filter((r) => r.leftRace === race && r.rightRace === race);
    let leftWins = 0;
    let rightWins = 0;
    let mirrorTimeouts = 0;
    for (const r of games) {
      if (r.winner === 'left') leftWins += 1;
      else if (r.winner === 'right') rightWins += 1;
      else mirrorTimeouts += 1;
    }
    const decided = leftWins + rightWins;
    return {
      race,
      games: games.length,
      leftWins,
      rightWins,
      timeouts: mirrorTimeouts,
      leftWinRate: decided > 0 ? leftWins / decided : 0,
    };
  });

  return {
    totalGames,
    crossGames: crossResults.length,
    mirrorGames: mirrorResults.length,
    timeouts,
    timeoutRate: totalGames > 0 ? timeouts / totalGames : 0,
    avgDurationSeconds: average(durations) ?? 0,
    medianDurationSeconds: percentile(durations, 0.5),
    p95DurationSeconds: percentile(durations, 0.95),
    centerCaptureMatchRate: totalGames > 0 ? centerCaptureMatches / totalGames : 0,
    bossSpawnMatchRate: totalGames > 0 ? bossSpawnMatches / totalGames : 0,
    bossRecruitMatchRate: totalGames > 0 ? bossRecruitMatches / totalGames : 0,
    bossRecruiterWinRate:
      bossRecruitDecisions > 0 ? bossRecruiterWins / bossRecruitDecisions : null,
    ultimateMatchRate: totalGames > 0 ? ultimateMatches / totalGames : 0,
    avgPowerCardsPerSide: totalGames > 0 ? totalPowerCards / (totalGames * 2) : 0,
    races,
    matchups,
    mirrors,
  };
}
