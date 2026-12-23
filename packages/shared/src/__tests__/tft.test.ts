import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import { applyCommand, createGameState, stepSimulation } from '../simulation.js';
import {
  TFT_MAX_RELICS_PER_BUILDING,
  TFT_RELIC_FORGE_COST,
  calculateInterestBonus,
  getActiveTraits,
  getLv3UpgradeCost,
  getPlayerTraitBonuses,
} from '../tft.js';

describe('TFT Tactics Systems', () => {
  it('calculates interest accurately (+10g per 100g, capped at +50g)', () => {
    expect(calculateInterestBonus(0)).toBe(0);
    expect(calculateInterestBonus(99)).toBe(0);
    expect(calculateInterestBonus(100)).toBe(10);
    expect(calculateInterestBonus(350)).toBe(30);
    expect(calculateInterestBonus(500)).toBe(50);
    expect(calculateInterestBonus(999)).toBe(50);
  });

  it('activates Vanguard and Marksman trait tiers and applies bonuses to spawned units', () => {
    const state = createGameState({ seed: 2026, tftEnabled: true, leftRace: 'human' });
    state.players.left.gold = 2000;

    // 2x melee -> Vanguard (2) bronze: +12 Armor, +10% HP
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });

    const traits = getActiveTraits(state.players.left);
    const vanguard = traits.find((t) => t.id === 'vanguard');
    expect(vanguard?.count).toBe(2);
    expect(vanguard?.tier).toBe('bronze');

    const bonuses = getPlayerTraitBonuses(state.players.left);
    expect(bonuses.armorBonus).toBe(12);
    expect(bonuses.hpBonus).toBeCloseTo(0.1, 5);

    // Step 2s so units spawn with Vanguard bonus
    for (let t = 0; t < 40; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }
    const melee = state.units.find((u) => u.side === 'left' && u.type === 'melee');
    expect(melee).toBeDefined();
    // Base melee: hp 220 * 1.1 = 242, armor 10 + 12 = 22
    expect(melee!.maxHp).toBe(242);
    expect(melee!.armor).toBe(22);
  });

  it('supports Lv1 -> Lv2 -> Lv3 Masterwork building upgrades in Tactics mode', () => {
    const state = createGameState({ seed: 777, tftEnabled: true });
    state.players.left.gold = 2000;
    const bRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    expect(bRes.ok).toBe(true);
    const id = bRes.buildingId!;

    // Tech 1 cannot upgrade
    expect(applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: id }).ok).toBe(false);

    // Tech 2 upgrades to Lv2
    state.players.left.techLevel = 2;
    const lv2 = applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: id });
    expect(lv2.ok).toBe(true);
    expect(state.players.left.buildings[0]!.level).toBe(2);

    // Tech 2 cannot upgrade to Lv3
    expect(applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: id }).ok).toBe(false);

    // Tech 3 upgrades to Lv3 Masterwork
    state.players.left.techLevel = 3;
    const beforeGold = state.players.left.gold;
    const lv3Cost = getLv3UpgradeCost(DEFAULT_GAME_CONFIG.buildings.melee.cost);
    const lv3 = applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: id });
    expect(lv3.ok).toBe(true);
    expect(state.players.left.buildings[0]!.level).toBe(3);
    expect(state.players.left.gold).toBe(beforeGold - lv3Cost);

    // Further upgrade rejected
    expect(applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: id }).ok).toBe(false);
  });

  it('forges, picks, equips, and refunds relics when a building is sold', () => {
    const state = createGameState({ seed: 42, tftEnabled: true });
    state.players.left.gold = 1000;
    const bRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    const bId = bRes.buildingId!;

    const goldBeforeForge = state.players.left.gold;
    const forgeRes = applyCommand(state, { type: 'forge_relic', side: 'left' });
    expect(forgeRes.ok).toBe(true);
    expect(state.players.left.gold).toBe(goldBeforeForge - TFT_RELIC_FORGE_COST);
    expect(state.players.left.pendingRelicOffer?.choices).toHaveLength(3);

    const pickId = state.players.left.pendingRelicOffer!.choices[0]!;
    expect(applyCommand(state, { type: 'choose_relic', side: 'left', relicId: pickId }).ok).toBe(true);
    expect(state.players.left.relicInventory).toEqual([pickId]);

    expect(
      applyCommand(state, { type: 'equip_relic', side: 'left', buildingId: bId, relicId: pickId }).ok
    ).toBe(true);
    expect(state.players.left.buildings[0]!.relics).toEqual([pickId]);
    expect(state.players.left.relicInventory).toEqual([]);

    // Enforce max relics per building
    state.players.left.relicInventory = ['sunblade', 'titan_heart'];
    expect(
      applyCommand(state, { type: 'equip_relic', side: 'left', buildingId: bId, relicId: 'sunblade' }).ok
    ).toBe(true);
    expect(state.players.left.buildings[0]!.relics).toHaveLength(TFT_MAX_RELICS_PER_BUILDING);
    expect(
      applyCommand(state, { type: 'equip_relic', side: 'left', buildingId: bId, relicId: 'titan_heart' }).ok
    ).toBe(false);

    // Selling building returns equipped relics to inventory
    applyCommand(state, { type: 'sell', side: 'left', buildingId: bId });
    expect(state.players.left.relicInventory).toHaveLength(3);
  });

  it('allows rerolling a Power Card offer once in Tactics mode', () => {
    const state = createGameState({ seed: 9001, tftEnabled: true, mode: 'endless' });
    state.players.left.baseHp = 99999;
    state.players.left.baseMaxHp = 99999;
    // Advance to 120s power card trigger
    for (let t = 0; t < 2450; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
      if (state.players.left.pendingPowerCardOffer) break;
    }

    const offer = state.players.left.pendingPowerCardOffer;
    expect(offer).not.toBeNull();
    expect(offer!.rerollsRemaining).toBe(1);

    const reroll1 = applyCommand(state, { type: 'reroll_power_card', side: 'left' });
    expect(reroll1.ok).toBe(true);
    expect(state.players.left.pendingPowerCardOffer!.rerollsRemaining).toBe(0);

    const reroll2 = applyCommand(state, { type: 'reroll_power_card', side: 'left' });
    expect(reroll2.ok).toBe(false);
  });
});
