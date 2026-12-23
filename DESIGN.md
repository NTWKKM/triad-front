# DESIGN — Architectural Decision Records (ADRs)

## ADR-001: Monorepo & Persistence
- **Decision**: Use a `pnpm` monorepo (`packages/shared`, `packages/client`, `packages/server`) with SQLite on the server storing Elo ratings and Endless high scores keyed by Player ID / nickname (no login/auth flow).
- **Rationale**: Keeps client and server sharing one TypeScript simulation package while avoiding auth complexity.

## ADR-002: Pinned Phaser 3.90 + Decoupled 2D Simulation
- **Decision**: Pin `phaser@~3.90.0` (avoiding Phaser 4 breaking changes) and run deterministic 2D body-blocking (circle separation) inside `packages/shared` at 20Hz.
- **Rationale**: Allows `packages/shared` to run headlessly in Vitest, Colyseus server, and the Phase 6 1,000-game balance simulator identically.

## ADR-003: Edge-to-Edge Range & Gentle Center Decay
- **Decision**: Compute attack range edge-to-edge (`dist - rA - rB <= range`) and decay empty center-point capture progress slowly (`0.1/s`).
- **Rationale**: Prevents 2D body-blocking from deadlocking `range=1` melee units, and ensures early unopposed units marching across center can capture it rather than losing all progress between spawns.

## ADR-004: Bot Architecture Split
- **Decision**: Endless mode uses a Wave Director (3 personalities + counter-picking + wave HP/ATK scaling), whereas Phase 6 balance simulations and PvP practice bots play by identical player building/economy rules.
- **Rationale**: Gives Endless mode crisp survival pacing while guaranteeing Phase 6 race balance measurements reflect real PvP rules.

## ADR-005: Phase 6 Headless Balance Calibration (1,050-Game Benchmark)
- **Decision**: Calibrate race passives, T1/T2 combat pacing, Defense Towers, and bot tech thresholds strictly inside `packages/shared/src/config/game-config.json` (never hardcoded in logic), verified via a deterministic 1,050-game symmetric runner (`pnpm sim:balance`, 900 cross + 150 mirror games across all 9 bot style pairings).
- **Key Changes**:
  - Swarm `spawnSpeedMultiplier`: `1.20 → 1.135` (eliminated baseline 61.6% Swarm rush dominance while preserving fastest-swarm identity).
  - Mech `spawnSpeedMultiplier`: `0.90 → 0.915` (smoothed Mech tempo against Human and Swarm).
  - Pacing & Mid/Late-Game Reach: `melee.attackInterval` `1.0 → 1.35`, `melee.moveSpeed` `3.4 → 2.9`; `ranged.spawnInterval` `14 → 16`, `attackInterval` `1.4 → 1.85`, `moveSpeed` `3.1 → 2.65`; `tank.spawnInterval` `20 → 22`, `moveSpeed` `2.4 → 2.2`; `siege.spawnInterval` `25 → 26`; `tower.hp` `800 → 1100`, `tower.atk` `35 → 45`; `bot` targets tuned (`targetMinesTech1: 1`, `targetMinesTech2: 2`, `targetTowersTech2: 2`, `tech2MinSpawners: 2`, `tech3MinSpawners: 4`).
- **Measured Outcome (1,050 games, seed base 10000)**:
  - Race cross-matchup win rates: **Human 47.5%**, **Swarm 51.4%**, **Mech 51.2%** (all within the 47%–53% target band, improved from baseline 43.7% / 61.6% / 44.9%).
  - Matchup matrix: `human vs swarm` **50.2%–49.8%**, `swarm vs mech` **53.0%–47.0%**, `mech vs human` **55.3%–44.7%**.
  - Mirror symmetry (Left WR): Human **49.0%**, Swarm **52.0%**, Mech **44.7%**.
  - Pacing & Wow Factors: avg duration `107.6s → 163.7s` (p95 `396.4s`), Tech 2 reach `32% → 60.1%`, Tech 3 reach `2.0% → 7.5%`, Power Cards/side `0.18 → 0.53`, Mid Boss spawn/recruit `1.1% → 5.0%`, Ultimates cast `2.0% → 7.9%`, timeouts `3.3%`.

## ADR-006: Deterministic Seed + Command-Log Replays & Split Free-Plan Deployment
- **Decision**: Record matches as compact `ReplayLog` JSON payloads (`seed`, `mode`, races, cosmetics, tick-stamped `SimCommand[]`, `totalTicks`, `winner`, and 32-bit FNV-1a `finalChecksum`) rather than frame-by-frame snapshots. Deploy the Vite static client to Firebase Hosting on the Spark Free Plan (`triad-front-game-2026`), and package the Node 24 Colyseus + SQLite server as a `Dockerfile` + `render.yaml` blueprint for free-tier WebSocket hosting.
- **Rationale**: Seed + command logs are tiny (a few KB per match), verify bit-exact determinism via `verifyReplayDeterminism`, support arbitrary timeline scrubbing, and persist cleanly in both `localStorage` and SQLite. Splitting static client hosting (Firebase Spark / GitHub Pages) from the stateful WebSocket server avoids requiring a paid Firebase Blaze upgrade while allowing runtime `VITE_SERVER_URL` / `?server=` configuration.
