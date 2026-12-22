# CONTEXT — Triad Front Domain Glossary & Rules

## Core Game Identity
- **Title**: **Triad Front** (Three-Tribe 2D Auto Battle)
- **UI Language**: English-only
- **Mode**: 1-lane 2D auto-battler with left/right bases, deterministic body-blocking, economy, tech progression, Wow Factors, Endless survival, and authoritative Colyseus PvP.

## Agreed Rules & Numbers (Source of Truth: `game-config.json`)
- **Tick Rate & Cap**: `20 ticks/s`, max `60` units per side (spawners pause while at cap).
- **2D Lane**: `x ∈ [0, 60]`, `y ∈ [-5.5, 5.5]`, deterministic circle separation (body-blocking).
- **Bases**: Tech 1 `3000 HP` (8 slots), Tech 2 `4500 HP` (400g, 30s, 10 slots), Tech 3 `6500 HP` (900g, 45s, 12 slots). Upgrading base adds `ΔmaxHp` to current HP. Base Armor `20` (`Fortified`).
- **Defense Tower (Phase 2, tuned Phase 6)**: Placed in front of base, destructible (`1100 HP`, Armor `20`, `Fortified`, ATK `45`, `1.2s`, Range `6`, `Pierce`, cost `200g`, requires Tech 2). Frees build slot when destroyed. Cannot upgrade to Lv2.
- **Mines**: Share build slots, cost `round(150 * 1.35^n)` (0-indexed), `+15g/5s` (`×1.15` for Human). Cannot upgrade to Lv2.
- **Spawner Buildings**: Pay once, spawn free units on interval. Can upgrade to Lv2 at Tech 2 (same cost as base building, `+40%` unit HP & ATK). Sell refunds `60%` of total invested gold.
- **Damage Formula**: `max(1, round(ATK * typeMultiplier * 100 / (100 + armor) * crit * variance))`, crit `10% × 1.5`, variance `[0.90, 1.10)`, same-type buffs summed before multiplying.
- **Income (every 5s)**: `round((50 + 15 * mines * raceBonus + (centerControl ? 20 : 0)) * comebackMultiplier)`. Comeback `×1.2` when own base HP% is `≥ 25` percentage points behind enemy.
- **Center Control Point**: Uncontested presence for `5s` captures `+20g/5s` (freezes while contested, gentle decay `0.1/s` when empty).
- **Races (Phase 2)**:
  - **Human**: Mine `+15%` | Tech 3 **Paladin** (heals nearby allies `20 HP/s`, radius `2.5`, does not heal self, stacks).
  - **Swarm**: Spawn speed `+13.5%`, unit HP `-15%` | Tech 3 **Broodmother** (splits into 6 broodlings on death: `45 HP`, `10 ATK`, fast, bounty `1`).
  - **Mech**: Armor `+15` (**applies to units, towers, and base**), spawn speed `-8.5%` | Tech 3 **Titan** (explosive AoE radius `2.0`, full damage to all enemies in radius).
- **Wow Factors (Phase 4)**:
  - Battlefield Events every 90s (15s warning): Meteor Shower, Thick Fog, Gold Rush, Mana Storm.
  - Power Cards at 2m, 5m, 9m (3 tiers Common/Rare/Epic, 15 cards total; PvP non-blocking 15s countdown auto-pick; Endless pauses).
  - Awakened Units: 2% chance, guaranteed on 61st spawn after 60 non-awakened (HP ×3, ATK ×2, bigger).
  - Mid Boss at 7m & 14m: neutral, attacks both sides, last-hit team recruits boss at **full HP**.
  - Race Ultimates (Tech 3, manual cast at 100% gauge from damage taken): Human `60% max HP` army shield for `8s` | Swarm revives up to `12` allied units killed in last `15s` at `50% HP` | Mech lane-wide laser `250` dmg to all enemy units (does not hit base).
