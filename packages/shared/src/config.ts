import rawConfig from './config/game-config.json' with { type: 'json' };
import type { GameConfig } from './types.js';

export function validateGameConfig(cfg: GameConfig): GameConfig {
  if (cfg.simulation.tickRate <= 0) {
    throw new Error('Config error: simulation.tickRate must be > 0');
  }
  if (cfg.simulation.unitCapPerSide <= 0) {
    throw new Error('Config error: simulation.unitCapPerSide must be > 0');
  }
  if (cfg.arena.laneLength <= 0 || cfg.arena.leftBaseX >= cfg.arena.rightBaseX) {
    throw new Error('Config error: invalid arena base coordinates');
  }
  if (cfg.combat.varianceMin > cfg.combat.varianceMax) {
    throw new Error('Config error: combat.varianceMin must be <= varianceMax');
  }
  if (cfg.endless.waveIntervalSeconds <= 0 || cfg.endless.hpGrowthFactor < 1 || cfg.endless.atkGrowthFactor < 1) {
    throw new Error('Config error: invalid endless wave scaling configuration');
  }
  if (cfg.bot.decisionIntervalSeconds <= 0) {
    throw new Error('Config error: bot.decisionIntervalSeconds must be > 0');
  }
  if (
    cfg.wow.events.intervalSeconds <= 0 ||
    cfg.wow.events.warningSeconds < 0 ||
    cfg.wow.events.durationSeconds <= 0
  ) {
    throw new Error('Config error: invalid wow.events timing');
  }
  if (cfg.wow.powerCards.cards.length < cfg.wow.powerCards.choicesPerOffer) {
    throw new Error('Config error: wow.powerCards.cards must have at least choicesPerOffer cards');
  }
  if (cfg.wow.awakened.pityThreshold <= 0 || cfg.wow.awakened.hpMultiplier < 1) {
    throw new Error('Config error: invalid wow.awakened configuration');
  }
  if (cfg.wow.ultimates.maxGauge <= 0 || cfg.wow.ultimates.gaugePerDamageTaken <= 0) {
    throw new Error('Config error: invalid wow.ultimates configuration');
  }
  return cfg;
}

export const DEFAULT_GAME_CONFIG: GameConfig = validateGameConfig(rawConfig as unknown as GameConfig);
