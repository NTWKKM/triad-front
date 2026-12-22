export const INITIAL_ELO = 1000;
export const DEFAULT_K_FACTOR = 32;

export interface EloUpdateResult {
  winnerNew: number;
  loserNew: number;
  delta: number;
}

export function calculateExpectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function calculateEloUpdate(
  winnerElo: number,
  loserElo: number,
  kFactor = DEFAULT_K_FACTOR
): EloUpdateResult {
  const expectedWinner = calculateExpectedScore(winnerElo, loserElo);
  const delta = Math.max(1, Math.round(kFactor * (1 - expectedWinner)));
  return {
    winnerNew: winnerElo + delta,
    loserNew: Math.max(100, loserElo - delta),
    delta,
  };
}
