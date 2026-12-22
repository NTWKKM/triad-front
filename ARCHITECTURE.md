# ARCHITECTURE — Triad Front

## Monorepo Layout (`pnpm` Workspace)

```text
auto-wars-game/
├── packages/
│   ├── shared/     # Pure deterministic simulation, JSON config, combat/economy math, Vitest suite
│   ├── client/     # Vite + TypeScript + Phaser 3.90 landscape client & English-only DOM HUD
│   └── server/     # Node.js + Colyseus + SQLite authoritative PvP server (Phase 5)
├── ARCHITECTURE.md # Module seams & data flow
├── CONTEXT.md      # Domain glossary & game rules
└── DESIGN.md       # Architectural Decision Records (ADRs)
```

## Module Seams & Data Flow

1. **Zero-Coupling Simulation Seam (`packages/shared`)**:
   - `packages/shared` has **zero** Phaser, DOM, or Node-only runtime imports.
   - All numeric constants live in `packages/shared/src/config/game-config.json` and are validated via `config.ts`.
   - `simulation.ts` runs at a fixed `20Hz` (`dt = 0.05s`) using `SeededRng` (Mulberry32) whose `rngState` is stored inside `GameState` for deterministic replay and client/server parity.
   - `endless.ts` implements the deterministic `EndlessDirector` (wave pacing, HP/ATK scaling curves, `rush`/`turtle`/`balanced` personalities, counter-picking, wave-clear bonuses, and survival score).
   - `wow.ts` implements the deterministic Phase 4 Wow Factor systems (Battlefield Events, 15-card Power Card drafts & buff aggregation, Awakened 61st-spawn pity rolls, neutral Mid Boss spawning/recruitment, and Race Ultimate gauge/shield helpers).
   - `bot.ts` implements the rule-compliant deterministic `BotController` (all actions flow exclusively through `applyCommand`, reusable for PvP practice and Phase 6 1,000-game balance simulations per ADR-004).
   - `balance.ts` implements pure, zero-Node-dependency headless match execution (`runHeadlessMatch`), symmetric schedule generation (`buildMatchSchedule`), and multi-match metric aggregation (`aggregateBalanceReport`), driven by the multi-threaded CLI runner `scripts/balance-sim.mjs` (`pnpm sim:balance`).
   - `replay.ts` implements deterministic replay recording (`ReplayRecorder`), playback/seeking (`ReplayPlayer`), 32-bit FNV-1a state checksum verification (`computeStateChecksum`, `verifyReplayDeterminism`), schema validation (`parseReplayLog`), and 5 Castle/Banner cosmetic themes (`COSMETIC_THEMES`).
   - Inputs enter exclusively via `applyCommand(state, command, config)` (returning `CommandResult` with optional `events?: SimEvent[]`).
   - Outputs emit as `SimEvent[]` from `stepSimulation(state, config)` so renderers (Phaser) or network serializers (Colyseus) react without mutating simulation rules.

2. **Rendering, Audio & HUD Seam (`packages/client`)**:
   - `BattleScene.ts` preloads 9 Nano Banana HD-2D 128×128 animated character sprite sheets (`packages/client/public/assets/sprites/*.png`, processed via `scripts/build-nano-sprites.py` with border/pocket cutout, anti-halo defringing, and heraldic team rim-lighting), registers per-team `walk`/`attack` animations, runs a fixed-timestep accumulator calling `stepSimulation` at 20Hz (plus `BotController` in Skirmish mode), records deterministic local replays, plays back replays with `1×/2×/4×` speed and timeline scrubbing, renders cosmetic Castle/Banner themes, and drives `AudioManager` SFX cues + adaptive BGM intensity.
   - `EntityVisual.ts` renders animated `Phaser.GameObjects.Sprite` units (walk + attack frames across Left/Right/Neutral team rows, hit-flash tinting, side-switch updates on Mid Boss recruitment, Awakened golden auras, Shield overlays, and HP/Shield bars).
   - `audio/AudioManager.ts` implements an offline-first Web Audio mixing graph (`MasterGain → DynamicsCompressorNode` limiter, `MusicGain → MusicDuckGain`, `SfxGain`, `UiGain`), squared slider-to-gain curves persisted in `localStorage`, pitch/gain-varied polyphony-capped SFX, and a 3-layer adaptive tactical orchestral BGM sequencer.
   - `HudOverlay.ts` + `tokens.css`/`style.css` render the Hallmark-compliant Fire Emblem Tactical Ledger HUD (English-only), Match Setup modal with Cosmetic picker & runtime PvP Server URL input, Replay Library modal (Local + Server PvP + JSON Export/Import), Live Spectator browser, Replay/Spectator bottom bars, Audio Mixer popover, PvP Matchmaking overlay, Leaderboard modal, Endless Wave HUD & Defeat summary, Battlefield Event banner, Race Ultimate gauge/cast button, and 3-card Power Card Draft modal over the canvas.
   - `net/pvpClient.ts` wraps `colyseus.js` WebSocket rooms (PvP & Live Spectator), local `playerId`/`nickname`/cosmetic/replay/serverUrl persistence (`localStorage`), and REST leaderboard/replay/live-room calls.

3. **Authoritative PvP, Replay & Persistence Seam (`packages/server`)**:
   - `rooms/BattleRoom.ts` runs `@triad-front/shared` `stepSimulation` at 20Hz on the server, filters rooms by optional `roomCode` (blank = Quick Match), enforces server-authoritative `Side` on every `SimCommand`, supports up to 10 read-only Live Spectators per match (`spectate: true`), records every accepted command into a deterministic `ReplayRecorder` persisted to SQLite on match end, broadcasts `state_snapshot` + `room_meta` messages, and handles forfeits/disconnects.
   - `db.ts` + `elo.ts` persist PvP Elo ratings (K=32, initial 1000, floor 100), match history, deterministic replay logs (`replays` table), and Endless survival high scores via Node 24's built-in `node:sqlite` (`DatabaseSync`).
   - `app.ts` exposes Express REST endpoints (`GET /api/health`, `GET /api/leaderboard/pvp`, `GET /api/leaderboard/endless`, `POST /api/endless/score`, `GET /api/replays`, `GET /api/replays/:id`, `GET /api/rooms/live`) alongside the Colyseus `WebSocketTransport` server.

4. **Production Deployment (`.github/workflows/deploy-pages.yml`, `Dockerfile`, `render.yaml`)**:
   - **Client**: Deployed as a static build to GitHub Pages from `packages/client/dist` via `.github/workflows/deploy-pages.yml`, with `localStorage` persistence for player profile, cosmetics, audio settings, and local replays.
   - **Server (Optional)**: Multi-stage Node 24 `Dockerfile` + `render.yaml` blueprint for optional WebSocket PvP container hosting (runtime `VITE_SERVER_URL` / `?server=` configuration).
