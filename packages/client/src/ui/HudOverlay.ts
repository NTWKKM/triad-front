import {
  COSMETIC_THEME_LIST,
  DEFAULT_GAME_CONFIG,
  TFT_MAX_RELICS_PER_BUILDING,
  TFT_RELIC_FORGE_COST,
  TRAIT_CONFIGS,
  calculateIncome,
  calculateInterestBonus,
  getActiveTraits,
  getBuildingCost,
  getLv3UpgradeCost,
  getMineCount,
  getPlayerTraitBonuses,
  getPowerCardById,
  getRelicById,
  getSellRefund,
  getSideUnitCount,
  parseReplayLog,
  type BattlefieldEventType,
  type BuildingState,
  type BuildingType,
  type ClientGameMode,
  type CosmeticThemeId,
  type EndlessLeaderboardEntry,
  type GameState,
  type PvpLeaderboardEntry,
  type RaceId,
  type ReplayLog,
} from '@triad-front/shared';
import { audioManager } from '../audio/AudioManager.js';
import { MILESTONES, loadMetaProgress } from '../net/metaProgress.js';
import {
  deleteLocalReplay,
  downloadReplayJson,
  fetchEndlessLeaderboard,
  fetchLiveRooms,
  fetchPvpLeaderboard,
  fetchServerReplayById,
  fetchServerReplays,
  getOrCreatePlayerIdentity,
  getSavedCosmetic,
  getServerHttpUrl,
  loadLocalReplays,
  saveCosmetic,
  saveLocalReplay,
  savePlayerNickname,
  saveServerHttpUrl,
} from '../net/pvpClient.js';
import type { BattleScene } from '../scenes/BattleScene.js';

function formatTime(seconds: number): string {
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const RACE_CARDS: Array<{ id: RaceId; name: string; passive: string; special: string }> = [
  {
    id: 'human',
    name: 'Human',
    passive: 'Mine Income +15%',
    special: 'T3: Paladin (AoE Heal 20 HP/s)',
  },
  {
    id: 'swarm',
    name: 'Swarm',
    passive: 'Spawn Speed +13.5%, Unit HP -15%',
    special: 'T3: Broodmother (Splits into 6 Broodlings)',
  },
  {
    id: 'mech',
    name: 'Mech',
    passive: '+15 Armor (Units, Towers, Base), Spawn -8.5%',
    special: 'T3: Titan (Explosive AoE Splash)',
  },
];

const EVENT_META: Record<BattlefieldEventType, { label: string; desc: string }> = {
  meteor_shower: { label: 'Meteor Shower', desc: 'Random AoE meteor strikes across the lane' },
  thick_fog: { label: 'Thick Fog', desc: 'Ranged and Tower attack range -40%' },
  gold_rush: { label: 'Gold Rush', desc: '1.5× Gold Income and 2× Kill Bounty' },
  mana_storm: { label: 'Mana Storm', desc: '+35% All Damage and 2× Ultimate Charge' },
};

const SHORT_LABEL: Record<BuildingType, string> = {
  melee: 'MEL',
  ranged: 'RNG',
  tank: 'TNK',
  siege: 'SGE',
  tower: 'TWR',
  special: 'SPC',
  mine: 'MINE',
};

export class HudOverlay {
  private readonly root: HTMLElement;
  private readonly scene: BattleScene;

  private leftHeaderLabel!: HTMLElement;
  private leftHpText!: HTMLElement;
  private leftHpFill!: HTMLElement;
  private leftMeta!: HTMLElement;

  private rightHeaderLabel!: HTMLElement;
  private rightHpText!: HTMLElement;
  private rightHpFill!: HTMLElement;
  private rightMeta!: HTMLElement;

  private timerText!: HTMLElement;
  private centerStatus!: HTMLElement;
  private eventBanner!: HTMLElement;
  private eventBannerTitle!: HTMLElement;
  private eventBannerSub!: HTMLElement;

  private goldValue!: HTMLElement;
  private incomeSub!: HTMLElement;
  private btnTech!: HTMLButtonElement;
  private techTitle!: HTMLElement;
  private techSub!: HTMLElement;
  private techProgressFill!: HTMLElement;
  private btnUltimate!: HTMLButtonElement;
  private ultTitle!: HTMLElement;
  private ultSub!: HTMLElement;
  private ultProgressFill!: HTMLElement;

  private buildButtons!: Record<BuildingType, HTMLButtonElement>;
  private mineCostLabel!: HTMLElement;
  private specialTitleLabel!: HTMLElement;
  private specialSubLabel!: HTMLElement;

  private slotsCountLabel!: HTMLElement;
  private slotsGrid!: HTMLElement;
  private slotActionBar!: HTMLElement;
  private slotActionTitle!: HTMLElement;
  private btnSlotUpgrade!: HTMLButtonElement;
  private btnSlotSell!: HTMLButtonElement;

  private btnSparring!: HTMLButtonElement;
  private btnPause!: HTMLButtonElement;
  private btnRestart!: HTMLButtonElement;

  private raceOverlay!: HTMLElement;
  private rightColTitle!: HTMLElement;
  private rightRaceList!: HTMLElement;
  private pvpRightHint!: HTMLElement;
  private inputNickname!: HTMLInputElement;
  private inputRoomCode!: HTMLInputElement;
  private roomCodeGroup!: HTMLElement;
  private btnStartMatch!: HTMLButtonElement;
  private selectedMode: ClientGameMode = 'skirmish';
  private selectedLeftRace: RaceId = 'human';
  private selectedRightRace: RaceId = 'swarm';
  private selectedCosmetic: CosmeticThemeId = getSavedCosmetic();
  private inputServerUrl!: HTMLInputElement;

  private econBarEl!: HTMLElement;
  private slotsPanelEl!: HTMLElement;
  private specialBarEl!: HTMLElement;
  private replayControlsEl!: HTMLElement;
  private spectatorControlsEl!: HTMLElement;
  private btnReplayPlay!: HTMLButtonElement;
  private btnReplaySpeed!: HTMLButtonElement;
  private replayScrubber!: HTMLInputElement;
  private replayTimeLabel!: HTMLElement;
  private replayBadge!: HTMLElement;
  private spectatorInfoEl!: HTMLElement;

  private replaysOverlay!: HTMLElement;
  private replaysBody!: HTMLElement;
  private replaysTab: 'local' | 'server' = 'local';
  private importReplayInput!: HTMLInputElement;

  private spectateOverlay!: HTMLElement;
  private spectateBody!: HTMLElement;

  private btnWatchReplay!: HTMLButtonElement;
  private btnExportReplay!: HTMLButtonElement;

  private pvpWaitOverlay!: HTMLElement;
  private pvpWaitTitle!: HTMLElement;
  private pvpWaitSub!: HTMLElement;

  private leaderboardOverlay!: HTMLElement;
  private leaderboardBody!: HTMLElement;
  private leaderboardTab: 'pvp' | 'endless' = 'pvp';

  private bannerOverlay!: HTMLElement;
  private bannerTitle!: HTMLElement;
  private bannerSub!: HTMLElement;

  private powerCardOverlay!: HTMLElement;
  private powerCardSub!: HTMLElement;
  private powerCardGrid!: HTMLElement;
  private btnPowerCardReroll!: HTMLButtonElement;
  private lastOfferKey = '';

  private synergyPanelEl!: HTMLElement;
  private synergyListEl!: HTMLElement;
  private lastSynergyKey = '';

  private relicForgeBtn!: HTMLButtonElement;
  private relicInvBar!: HTMLElement;
  private relicOfferOverlay!: HTMLElement;
  private relicOfferGrid!: HTMLElement;
  private lastRelicOfferKey = '';
  private selectedRelicId: string | null = null;
  private lastRelicInvKey = '';

  private progressOverlay!: HTMLElement;
  private progressBody!: HTMLElement;

  private btnSpeed!: HTMLButtonElement;
  private selectedTftMode = true;

  private selectedBuildingId: number | null = null;
  private lastSlotsKey = '';

  constructor(root: HTMLElement, scene: BattleScene) {
    this.root = root;
    this.scene = scene;
    this.selectedMode = scene.mode;
    this.selectedLeftRace = scene.leftRace;
    this.selectedRightRace = scene.rightRace;
    this.mount();
  }

  private mount(): void {
    const b = DEFAULT_GAME_CONFIG.buildings;
    const mineCost = DEFAULT_GAME_CONFIG.economy.mineBaseCost;

    const raceButtonsHtml = (side: 'left' | 'right') =>
      RACE_CARDS.map(
        (r) => `
          <button type="button" class="race-card" data-race-side="${side}" data-race-id="${r.id}">
            <div class="race-name">${r.name}</div>
            <div class="race-passive">${r.passive}</div>
            <div class="race-special">${r.special}</div>
          </button>
        `
      ).join('');

    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-card base-panel left">
          <div class="base-header">
            <span id="left-header-label" class="side-left">You, Human (T1)</span>
            <span id="left-hp-text">3000 / 3000</span>
          </div>
          <div class="hp-bar-track">
            <div id="left-hp-fill" class="hp-bar-fill left" style="width: 100%"></div>
          </div>
          <div id="left-meta" class="base-meta">
            <span>Units: 0 / 60</span>
            <span>Armor: 20, Kills: 0</span>
          </div>
        </div>

        <div class="hud-card center-panel">
          <div class="game-title">Triad Front</div>
          <div class="timer-row">
            <span id="match-timer">00:00</span>
          </div>
          <div id="center-status" class="center-status">Center: Neutral</div>
        </div>

        <div class="hud-card base-panel right">
          <div class="base-header">
            <span id="right-header-label" class="side-right">AI, Swarm (T1)</span>
            <span id="right-hp-text">3000 / 3000</span>
          </div>
          <div class="hp-bar-track">
            <div id="right-hp-fill" class="hp-bar-fill right" style="width: 100%"></div>
          </div>
          <div id="right-meta" class="base-meta">
            <span>Units: 0 / 60</span>
            <span>Armor: 20, Kills: 0</span>
          </div>
        </div>
      </div>

      <div id="event-banner" class="event-banner hidden" role="status" aria-live="polite">
        <span id="event-banner-title" class="event-banner-title">Meteor Shower</span>
        <span id="event-banner-sub" class="event-banner-sub">Starts in 15s</span>
      </div>

      <aside id="synergy-panel" class="synergy-panel hidden" aria-label="Active army traits">
        <div class="synergy-header">Traits</div>
        <div id="synergy-list" class="synergy-list"></div>
      </aside>

      <div class="hud-bottom">
        <div class="hud-card econ-bar">
          <div class="econ-left">
            <div class="gold-readout">
              <div id="gold-value" class="gold-value">300g</div>
              <div id="income-sub" class="income-sub">+50g / 5s</div>
            </div>
            <button id="btn-upgrade-tech" class="btn btn-tech" type="button">
              <span id="tech-title">Tech 2</span>
              <span id="tech-sub" class="btn-cost">400g, 30s</span>
              <div class="tech-progress-track">
                <div id="tech-progress-fill" class="tech-progress-fill" style="width: 0%"></div>
              </div>
            </button>
            <button id="btn-ultimate" class="btn btn-ult" type="button" disabled>
              <span id="ult-title">Aegis Bulwark</span>
              <span id="ult-sub" class="btn-cost">T3 (0%)</span>
              <div class="tech-progress-track">
                <div id="ult-progress-fill" class="ult-progress-fill" style="width: 0%"></div>
              </div>
            </button>
          </div>

          <div class="build-actions">
            <button id="btn-build-melee" class="btn btn-build" type="button">
              <span>Melee</span>
              <span class="btn-cost">${b.melee.cost}g</span>
              <span class="btn-sub">T1, 12s</span>
            </button>
            <button id="btn-build-ranged" class="btn btn-build" type="button">
              <span>Ranged</span>
              <span class="btn-cost">${b.ranged.cost}g</span>
              <span class="btn-sub">T1, 16s</span>
            </button>
            <button id="btn-build-tank" class="btn btn-build" type="button">
              <span>Tank</span>
              <span class="btn-cost">${b.tank.cost}g</span>
              <span class="btn-sub">T2, 22s</span>
            </button>
            <button id="btn-build-siege" class="btn btn-build" type="button">
              <span>Siege</span>
              <span class="btn-cost">${b.siege.cost}g</span>
              <span class="btn-sub">T2, 26s</span>
            </button>
            <button id="btn-build-tower" class="btn btn-build" type="button">
              <span>Tower</span>
              <span class="btn-cost">${b.tower.cost}g</span>
              <span class="btn-sub">T2 Defense</span>
            </button>
            <button id="btn-build-special" class="btn btn-build btn-special" type="button">
              <span id="special-title-label">Paladin</span>
              <span class="btn-cost">${b.special.cost}g</span>
              <span id="special-sub-label" class="btn-sub">T3 Aura</span>
            </button>
            <button id="btn-build-mine" class="btn btn-build" type="button">
              <span>Mine</span>
              <span id="mine-cost-label" class="btn-cost">${mineCost}g</span>
              <span class="btn-sub">T1 Economy</span>
            </button>
          </div>
        </div>

        <div class="hud-card slots-panel">
          <div id="slot-action-bar" class="slot-action-bar hidden">
            <span id="slot-action-title" class="slot-action-title">Barracks ★</span>
            <button id="btn-slot-upgrade" class="btn btn-xs btn-upgrade" type="button">Upgrade ★★</button>
            <button id="btn-slot-sell" class="btn btn-xs btn-sell" type="button">Sell</button>
            <button id="btn-slot-close" class="btn btn-xs" type="button" aria-label="Close slot actions">×</button>
          </div>
          <div class="slots-header">
            <span class="slots-header-title">Slots · <strong id="slots-count">0 / 8</strong></span>
            <button id="btn-forge-relic" class="btn btn-xs btn-relic-forge" type="button" title="Forge a Relic Anvil">Relic ${TFT_RELIC_FORGE_COST}g</button>
          </div>
          <div id="relic-inv-bar" class="relic-inv-bar hidden"></div>
          <div id="slots-grid" class="slots-grid"></div>
        </div>

        <div id="special-bar" class="hud-card special-bar hidden">
          <div id="replay-controls" class="replay-controls hidden">
            <span class="mode-pill replay-pill">Replay</span>
            <button id="btn-replay-play" class="btn btn-sm" type="button">Pause</button>
            <button id="btn-replay-speed" class="btn btn-sm" type="button">1×</button>
            <input id="replay-scrubber" class="replay-scrubber" type="range" min="0" max="100" value="0" aria-label="Replay timeline" />
            <span id="replay-time-label" class="replay-time-label">00:00 / 00:00</span>
            <span id="replay-badge" class="replay-badge">Seed</span>
            <button id="btn-replay-export" class="btn btn-sm" type="button">Export JSON</button>
            <button id="btn-replay-exit" class="btn btn-sm" type="button">Exit</button>
          </div>
          <div id="spectator-controls" class="spectator-controls hidden">
            <span class="mode-pill spec-pill">Live spectator</span>
            <span id="spectator-info" class="spectator-info">Watching live match…</span>
            <button id="btn-spectate-exit" class="btn btn-sm" type="button">Leave</button>
          </div>
        </div>

        <div class="hud-card controls-bar">
          <div class="audio-anchor">
            <button
              id="btn-audio"
              class="btn btn-sm btn-audio"
              type="button"
              aria-label="Audio settings"
              aria-expanded="false"
            >
              <svg id="audio-icon-on" class="audio-svg" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
                <path fill="currentColor" d="M3 7.5h3.5L11 3.8v12.4L6.5 12.5H3v-5zm10.5-1.2a5.2 5.2 0 0 1 0 7.4l-1.1-1.1a3.7 3.7 0 0 0 0-5.2l1.1-1.1zm2.3-2.3a8.5 8.5 0 0 1 0 12l-1.1-1.1a6.9 6.9 0 0 0 0-9.8l1.1-1.1z"/>
              </svg>
              <svg id="audio-icon-off" class="audio-svg hidden" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
                <path fill="currentColor" d="M3 7.5h3.5L11 3.8v12.4L6.5 12.5H3v-5zm9.9.2 1.1-1.1 2 2 2-2 1.1 1.1-2 2 2 2-1.1 1.1-2-2-2 2-1.1-1.1 2-2-2-2z"/>
              </svg>
              <span>Audio</span>
            </button>
            <div id="audio-popover" class="audio-popover hidden" role="dialog" aria-label="Audio mixer">
              <div class="audio-popover-head">
                <span class="audio-popover-title">Audio mixer</span>
                <button id="btn-audio-mute" class="btn btn-xs" type="button">Mute</button>
              </div>
              <label class="audio-row">
                <span>Master</span>
                <input id="slider-master" class="audio-slider" type="range" min="0" max="100" step="1" />
                <span id="val-master" class="audio-pct">78%</span>
              </label>
              <label class="audio-row">
                <span>Music</span>
                <input id="slider-music" class="audio-slider" type="range" min="0" max="100" step="1" />
                <span id="val-music" class="audio-pct">55%</span>
              </label>
              <label class="audio-row">
                <span>SFX</span>
                <input id="slider-sfx" class="audio-slider" type="range" min="0" max="100" step="1" />
                <span id="val-sfx" class="audio-pct">80%</span>
              </label>
            </div>
          </div>
          <button id="btn-races" class="btn btn-sm" type="button">Setup</button>
          <button id="btn-progress" class="btn btn-sm" type="button">Progress</button>
          <button id="btn-leaderboard" class="btn btn-sm" type="button">Ranks</button>
          <button id="btn-speed" class="btn btn-sm" type="button" title="Toggle battle speed (R)">1×</button>
          <button id="btn-sparring" class="btn btn-sm active" type="button">AI: ON</button>
          <button id="btn-pause" class="btn btn-sm" type="button">Pause</button>
          <button id="btn-restart" class="btn btn-sm" type="button">Restart</button>
        </div>
      </div>

      <div id="race-overlay" class="banner-overlay" role="dialog" aria-modal="true" aria-label="Match setup">
        <div class="race-modal">
          <div class="race-modal-header">
            <div class="race-modal-title">Triad Front: Match Setup</div>
            <div class="header-actions-group">
              <button id="btn-open-progress" class="btn btn-sm" type="button">Progress</button>
              <button id="btn-open-replays" class="btn btn-sm" type="button">Replays</button>
              <button id="btn-open-spectate" class="btn btn-sm" type="button">Spectate</button>
              <button id="btn-open-leaderboard" class="btn btn-sm" type="button">Leaderboard</button>
            </div>
          </div>
          <div class="mode-selector mode-selector-3">
            <button type="button" class="mode-btn selected" data-mode="skirmish">
              <span class="mode-name">Skirmish (vs AI)</span>
              <span class="mode-desc">Rule-compliant practice bot</span>
            </button>
            <button type="button" class="mode-btn" data-mode="endless">
              <span class="mode-name">Endless Survival</span>
              <span class="mode-desc">Infinite scaling waves and score</span>
            </button>
            <button type="button" class="mode-btn" data-mode="pvp">
              <span class="mode-name">PvP Online</span>
              <span class="mode-desc">2P Colyseus room, Elo ranked</span>
            </button>
          </div>
          <div class="identity-row">
            <label class="identity-field">
              <span class="identity-label">Commander name</span>
              <input id="input-nickname" class="text-input" type="text" maxlength="24" placeholder="Commander" />
            </label>
            <label id="room-code-group" class="identity-field hidden">
              <span class="identity-label">Room code (optional, blank for quick match)</span>
              <input id="input-room-code" class="text-input" type="text" maxlength="12" placeholder="e.g. DUEL1" />
            </label>
          </div>
          <div class="race-columns">
            <div class="race-col">
              <div class="race-col-title side-left">Your faction</div>
              <div class="race-list">${raceButtonsHtml('left')}</div>
            </div>
            <div class="race-col">
              <div id="right-col-title" class="race-col-title side-right">Opponent faction (right)</div>
              <div id="right-race-list" class="race-list">${raceButtonsHtml('right')}</div>
              <div id="pvp-right-hint" class="pvp-hint-card hidden">
                <div class="pvp-hint-title">Authoritative PvP server</div>
                <p>Leave <strong>Room code</strong> blank for automatic quick match, or enter a shared code to battle a friend.</p>
                <p>Simulation runs at 20Hz on the Colyseus server. Wins, Elo ratings, and deterministic replays persist in SQLite.</p>
                <label class="identity-field server-url-field">
                  <span class="identity-label">PvP server URL</span>
                  <input id="input-server-url" class="text-input" type="url" placeholder="https://your-server.onrender.com" />
                </label>
              </div>
            </div>
          </div>
          <div class="cosmetic-picker">
            <span class="identity-label">Castle and banner cosmetic</span>
            <div class="cosmetic-list">
              ${COSMETIC_THEME_LIST.map(
                (theme) => `
                  <button type="button" class="cosmetic-btn" data-cosmetic-id="${theme.id}">
                    <span class="cosmetic-swatch" style="background:${theme.swatchCss}"></span>
                    <span>${theme.name}</span>
                  </button>
                `
              ).join('')}
            </div>
          </div>
          <div class="cosmetic-picker ruleset-row">
            <span class="identity-label">Ruleset</span>
            <div class="cosmetic-list">
              <button type="button" class="cosmetic-btn ruleset-btn selected" data-ruleset="tft">
                <span>Tactics (Traits · Relics · Interest · 3★)</span>
              </button>
              <button type="button" class="cosmetic-btn ruleset-btn" data-ruleset="classic">
                <span>Classic Balanced</span>
              </button>
            </div>
          </div>
          <button id="btn-start-match" class="btn btn-start" type="button" data-start="true">Start Battle</button>
        </div>
      </div>

      <div id="pvp-wait-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Matchmaking">
        <div class="banner-card pvp-wait-card">
          <div id="pvp-wait-title" class="banner-title">Matchmaking</div>
          <div id="pvp-wait-sub" class="banner-sub">Connecting to PvP server…</div>
          <div class="banner-actions">
            <button id="btn-pvp-cancel" class="btn btn-secondary" type="button">Cancel</button>
          </div>
        </div>
      </div>

      <div id="leaderboard-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Leaderboard">
        <div class="leaderboard-modal">
          <div class="leaderboard-header">
            <div class="race-modal-title">Leaderboard</div>
            <div class="leaderboard-tabs">
              <button id="tab-lb-pvp" type="button" class="btn btn-sm active">PvP Elo</button>
              <button id="tab-lb-endless" type="button" class="btn btn-sm">Endless</button>
              <button id="btn-lb-refresh" type="button" class="btn btn-sm">Refresh</button>
              <button id="btn-lb-close" type="button" class="btn btn-sm">Close</button>
            </div>
          </div>
          <div id="leaderboard-body" class="leaderboard-body">Loading…</div>
        </div>
      </div>

      <div id="replays-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Deterministic replays">
        <div class="leaderboard-modal">
          <div class="leaderboard-header">
            <div class="race-modal-title">Deterministic Replays</div>
            <div class="leaderboard-tabs">
              <button id="tab-rep-local" type="button" class="btn btn-sm active">Local</button>
              <button id="tab-rep-server" type="button" class="btn btn-sm">Server PvP</button>
              <button id="btn-rep-import" type="button" class="btn btn-sm">Import JSON</button>
              <input id="input-rep-import" type="file" accept="application/json,.json" class="hidden" />
              <button id="btn-rep-close" type="button" class="btn btn-sm">Close</button>
            </div>
          </div>
          <div id="replays-body" class="leaderboard-body">Loading…</div>
        </div>
      </div>

      <div id="spectate-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Live PvP matches">
        <div class="leaderboard-modal">
          <div class="leaderboard-header">
            <div class="race-modal-title">Live PvP Matches: Spectate</div>
            <div class="leaderboard-tabs">
              <button id="btn-spec-refresh" type="button" class="btn btn-sm">Refresh</button>
              <button id="btn-spec-close" type="button" class="btn btn-sm">Close</button>
            </div>
          </div>
          <div id="spectate-body" class="leaderboard-body">Loading live rooms…</div>
        </div>
      </div>

      <div id="power-card-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Power card draft">
        <div class="power-card-modal">
          <div class="power-card-header-row">
            <div>
              <div class="power-card-title">Augment Draft</div>
              <div id="power-card-sub" class="power-card-sub">Choose 1 upgrade</div>
            </div>
            <button id="btn-power-card-reroll" class="btn btn-sm btn-reroll" type="button">Reroll (D)</button>
          </div>
          <div id="power-card-grid" class="power-card-grid"></div>
        </div>
      </div>

      <div id="relic-offer-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Relic anvil">
        <div class="power-card-modal relic-modal">
          <div class="power-card-title">Relic Anvil</div>
          <div class="power-card-sub">Choose 1 Relic to add to your tray. Click a Relic and then a spawner slot to equip.</div>
          <div id="relic-offer-grid" class="power-card-grid"></div>
        </div>
      </div>

      <div id="progress-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-label="Tactician progress">
        <div class="leaderboard-modal">
          <div class="leaderboard-header">
            <div class="race-modal-title">Tactician Progress</div>
            <button id="btn-progress-close" type="button" class="btn btn-sm">Close</button>
          </div>
          <div id="progress-body" class="leaderboard-body"></div>
        </div>
      </div>

      <div id="banner-overlay" class="banner-overlay hidden" role="dialog" aria-modal="true" aria-live="polite" aria-label="Match result">
        <div class="banner-card">
          <div id="banner-title" class="banner-title">Victory</div>
          <div id="banner-sub" class="banner-sub">Enemy base destroyed</div>
          <div class="banner-actions">
            <button id="btn-watch-replay" class="btn hidden" type="button">Watch Replay</button>
            <button id="btn-export-replay" class="btn btn-secondary hidden" type="button">Export Replay</button>
            <button id="btn-play-again" class="btn" type="button">Play Again</button>
            <button id="btn-change-races" class="btn btn-secondary" type="button">Change Races</button>
          </div>
        </div>
      </div>
    `;

    this.leftHeaderLabel = this.q('#left-header-label');
    this.leftHpText = this.q('#left-hp-text');
    this.leftHpFill = this.q('#left-hp-fill');
    this.leftMeta = this.q('#left-meta');
    this.rightHeaderLabel = this.q('#right-header-label');
    this.rightHpText = this.q('#right-hp-text');
    this.rightHpFill = this.q('#right-hp-fill');
    this.rightMeta = this.q('#right-meta');
    this.timerText = this.q('#match-timer');
    this.centerStatus = this.q('#center-status');
    this.eventBanner = this.q('#event-banner');
    this.eventBannerTitle = this.q('#event-banner-title');
    this.eventBannerSub = this.q('#event-banner-sub');

    this.goldValue = this.q('#gold-value');
    this.incomeSub = this.q('#income-sub');
    this.btnTech = this.q('#btn-upgrade-tech') as HTMLButtonElement;
    this.techTitle = this.q('#tech-title');
    this.techSub = this.q('#tech-sub');
    this.techProgressFill = this.q('#tech-progress-fill');
    this.btnUltimate = this.q('#btn-ultimate') as HTMLButtonElement;
    this.ultTitle = this.q('#ult-title');
    this.ultSub = this.q('#ult-sub');
    this.ultProgressFill = this.q('#ult-progress-fill');

    this.buildButtons = {
      melee: this.q('#btn-build-melee') as HTMLButtonElement,
      ranged: this.q('#btn-build-ranged') as HTMLButtonElement,
      tank: this.q('#btn-build-tank') as HTMLButtonElement,
      siege: this.q('#btn-build-siege') as HTMLButtonElement,
      tower: this.q('#btn-build-tower') as HTMLButtonElement,
      special: this.q('#btn-build-special') as HTMLButtonElement,
      mine: this.q('#btn-build-mine') as HTMLButtonElement,
    };
    this.mineCostLabel = this.q('#mine-cost-label');
    this.specialTitleLabel = this.q('#special-title-label');
    this.specialSubLabel = this.q('#special-sub-label');

    this.slotsCountLabel = this.q('#slots-count');
    this.slotsGrid = this.q('#slots-grid');
    this.slotActionBar = this.q('#slot-action-bar');
    this.slotActionTitle = this.q('#slot-action-title');
    this.btnSlotUpgrade = this.q('#btn-slot-upgrade') as HTMLButtonElement;
    this.btnSlotSell = this.q('#btn-slot-sell') as HTMLButtonElement;

    this.btnSparring = this.q('#btn-sparring') as HTMLButtonElement;
    this.btnPause = this.q('#btn-pause') as HTMLButtonElement;
    this.btnRestart = this.q('#btn-restart') as HTMLButtonElement;

    this.raceOverlay = this.q('#race-overlay');
    this.rightColTitle = this.q('#right-col-title');
    this.rightRaceList = this.q('#right-race-list');
    this.pvpRightHint = this.q('#pvp-right-hint');
    this.inputNickname = this.q('#input-nickname') as HTMLInputElement;
    this.inputRoomCode = this.q('#input-room-code') as HTMLInputElement;
    this.inputServerUrl = this.q('#input-server-url') as HTMLInputElement;
    this.roomCodeGroup = this.q('#room-code-group');
    this.btnStartMatch = this.q('#btn-start-match') as HTMLButtonElement;

    this.econBarEl = this.q('.econ-bar');
    this.slotsPanelEl = this.q('.slots-panel');
    this.specialBarEl = this.q('#special-bar');
    this.replayControlsEl = this.q('#replay-controls');
    this.spectatorControlsEl = this.q('#spectator-controls');
    this.btnReplayPlay = this.q('#btn-replay-play') as HTMLButtonElement;
    this.btnReplaySpeed = this.q('#btn-replay-speed') as HTMLButtonElement;
    this.replayScrubber = this.q('#replay-scrubber') as HTMLInputElement;
    this.replayTimeLabel = this.q('#replay-time-label');
    this.replayBadge = this.q('#replay-badge');
    this.spectatorInfoEl = this.q('#spectator-info');

    this.replaysOverlay = this.q('#replays-overlay');
    this.replaysBody = this.q('#replays-body');
    this.importReplayInput = this.q('#input-rep-import') as HTMLInputElement;

    this.spectateOverlay = this.q('#spectate-overlay');
    this.spectateBody = this.q('#spectate-body');

    this.btnWatchReplay = this.q('#btn-watch-replay') as HTMLButtonElement;
    this.btnExportReplay = this.q('#btn-export-replay') as HTMLButtonElement;

    this.inputServerUrl.value = getServerHttpUrl();

    this.pvpWaitOverlay = this.q('#pvp-wait-overlay');
    this.pvpWaitTitle = this.q('#pvp-wait-title');
    this.pvpWaitSub = this.q('#pvp-wait-sub');

    this.leaderboardOverlay = this.q('#leaderboard-overlay');
    this.leaderboardBody = this.q('#leaderboard-body');

    this.bannerOverlay = this.q('#banner-overlay');
    this.bannerTitle = this.q('#banner-title');
    this.bannerSub = this.q('#banner-sub');
    this.powerCardOverlay = this.q('#power-card-overlay');
    this.powerCardSub = this.q('#power-card-sub');
    this.powerCardGrid = this.q('#power-card-grid');
    this.btnPowerCardReroll = this.q('#btn-power-card-reroll') as HTMLButtonElement;

    this.synergyPanelEl = this.q('#synergy-panel');
    this.synergyListEl = this.q('#synergy-list');

    this.relicForgeBtn = this.q('#btn-forge-relic') as HTMLButtonElement;
    this.relicInvBar = this.q('#relic-inv-bar');
    this.relicOfferOverlay = this.q('#relic-offer-overlay');
    this.relicOfferGrid = this.q('#relic-offer-grid');

    this.progressOverlay = this.q('#progress-overlay');
    this.progressBody = this.q('#progress-body');
    this.btnSpeed = this.q('#btn-speed') as HTMLButtonElement;

    const identity = getOrCreatePlayerIdentity();
    this.inputNickname.value = identity.nickname;

    for (const type of Object.keys(this.buildButtons) as BuildingType[]) {
      this.buildButtons[type].addEventListener('click', () => {
        audioManager.unlock();
        const ok = this.scene.issueBuild(this.scene.localSide, type);
        if (ok) audioManager.playSfx('build');
      });
    }

    this.btnTech.addEventListener('click', () => {
      audioManager.unlock();
      const ok = this.scene.issueUpgradeTech(this.scene.localSide);
      if (ok) audioManager.playSfx('upgrade');
    });

    this.btnUltimate.addEventListener('click', () => {
      audioManager.unlock();
      this.scene.issueCastUltimate(this.scene.localSide);
    });

    this.btnSlotUpgrade.addEventListener('click', () => {
      audioManager.unlock();
      if (this.selectedBuildingId !== null) {
        const ok = this.scene.issueUpgradeBuilding(this.scene.localSide, this.selectedBuildingId);
        if (ok) audioManager.playSfx('upgrade');
      }
    });

    this.btnSlotSell.addEventListener('click', () => {
      audioManager.unlock();
      if (this.selectedBuildingId !== null) {
        const id = this.selectedBuildingId;
        this.selectedBuildingId = null;
        const ok = this.scene.issueSell(this.scene.localSide, id);
        if (ok) audioManager.playSfx('sell');
      }
    });

    this.mountAudioControls();

    this.q('#btn-slot-close').addEventListener('click', () => {
      this.selectedBuildingId = null;
      this.lastSlotsKey = '';
      this.sync(this.scene.state, this.scene.sparringEnabled);
    });

    this.root.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = (btn.dataset.mode as ClientGameMode) ?? 'skirmish';
        this.updateRaceSelectionUI();
      });
    });

    this.inputRoomCode.addEventListener('input', () => {
      this.updateRaceSelectionUI();
    });

    this.root.querySelectorAll<HTMLButtonElement>('.race-card').forEach((card) => {
      card.addEventListener('click', () => {
        const side = card.dataset.raceSide as 'left' | 'right';
        const race = card.dataset.raceId as RaceId;
        if (side === 'left') this.selectedLeftRace = race;
        else this.selectedRightRace = race;
        this.updateRaceSelectionUI();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.cosmetic-btn:not(.ruleset-btn)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cosmeticId as CosmeticThemeId | undefined;
        if (!id) return;
        this.selectedCosmetic = saveCosmetic(id);
        this.scene.leftCosmetic = this.selectedCosmetic;
        this.updateRaceSelectionUI();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.ruleset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTftMode = btn.dataset.ruleset !== 'classic';
        this.root.querySelectorAll<HTMLButtonElement>('.ruleset-btn').forEach((b) => {
          b.classList.toggle('selected', b === btn);
        });
      });
    });

    this.relicForgeBtn.addEventListener('click', () => {
      audioManager.unlock();
      const ok = this.scene.issueForgeRelic(this.scene.localSide);
      if (ok) audioManager.playSfx('build');
    });

    this.btnPowerCardReroll.addEventListener('click', () => {
      audioManager.unlock();
      this.scene.issueRerollPowerCard(this.scene.localSide);
    });

    this.btnSpeed.addEventListener('click', () => {
      this.scene.toggleGameSpeed();
    });

    const openProgress = () => {
      this.renderProgressModal();
      this.progressOverlay.classList.remove('hidden');
    };
    this.q('#btn-open-progress').addEventListener('click', openProgress);
    this.q('#btn-progress').addEventListener('click', openProgress);
    this.q('#btn-progress-close').addEventListener('click', () => {
      this.progressOverlay.classList.add('hidden');
    });

    this.inputServerUrl.addEventListener('change', () => {
      this.inputServerUrl.value = saveServerHttpUrl(this.inputServerUrl.value);
    });

    this.btnStartMatch.addEventListener('click', () => {
      this.selectedBuildingId = null;
      this.selectedRelicId = null;
      const savedName = savePlayerNickname(this.inputNickname.value);
      this.inputNickname.value = savedName;
      this.inputServerUrl.value = saveServerHttpUrl(this.inputServerUrl.value);
      this.raceOverlay.classList.add('hidden');
      if (this.selectedMode === 'pvp') {
        const id = getOrCreatePlayerIdentity();
        const roomCode = this.inputRoomCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        this.inputRoomCode.value = roomCode;
        void this.scene.startPvpMatch({
          playerId: id.playerId,
          nickname: savedName,
          race: this.selectedLeftRace,
          roomCode: roomCode || undefined,
          cosmetic: this.selectedCosmetic,
        });
      } else {
        this.scene.startMatch(
          this.selectedMode === 'endless' ? 'endless' : 'skirmish',
          this.selectedLeftRace,
          this.selectedRightRace,
          this.selectedCosmetic,
          this.selectedTftMode
        );
      }
    });

    // Keyboard shortcuts for crisp modern play
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (!this.raceOverlay.classList.contains('hidden')) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.btnStartMatch.click();
        }
        return;
      }

      const key = e.key.toLowerCase();
      const buildHotkeys: Record<string, BuildingType> = {
        '1': 'melee',
        '2': 'ranged',
        '3': 'tank',
        '4': 'siege',
        '5': 'tower',
        '6': 'special',
        '7': 'mine',
      };
      if (buildHotkeys[key]) {
        audioManager.unlock();
        if (this.scene.issueBuild(this.scene.localSide, buildHotkeys[key])) {
          audioManager.playSfx('build');
        }
      } else if (key === 't') {
        audioManager.unlock();
        if (this.scene.issueUpgradeTech(this.scene.localSide)) {
          audioManager.playSfx('upgrade');
        }
      } else if (key === 'u') {
        audioManager.unlock();
        this.scene.issueCastUltimate(this.scene.localSide);
      } else if (key === 'r') {
        this.scene.toggleGameSpeed();
      } else if (key === 'd') {
        if (!this.powerCardOverlay.classList.contains('hidden')) {
          this.scene.issueRerollPowerCard(this.scene.localSide);
        }
      } else if (key === ' ' || key === 'p') {
        if (this.scene.clientMode === 'skirmish' || this.scene.clientMode === 'endless') {
          e.preventDefault();
          this.scene.togglePause();
        }
      }
    });

    // Auto-start straight into Tactics battle when ?autostart=1
    if (new URLSearchParams(window.location.search).get('autostart') === '1') {
      this.raceOverlay.classList.add('hidden');
    }

    // Replay & Spectator controls
    this.btnReplayPlay.addEventListener('click', () => this.scene.toggleReplayPause());
    this.btnReplaySpeed.addEventListener('click', () => this.scene.cycleReplaySpeed());
    this.replayScrubber.addEventListener('input', () => {
      this.scene.seekReplay(Number(this.replayScrubber.value));
    });
    this.q('#btn-replay-export').addEventListener('click', () => {
      if (this.scene.replayPlayer) {
        downloadReplayJson(this.scene.replayPlayer.log);
      }
    });
    this.q('#btn-replay-exit').addEventListener('click', () => {
      this.scene.leavePvpMatch();
      this.raceOverlay.classList.remove('hidden');
      this.updateRaceSelectionUI();
    });
    this.q('#btn-spectate-exit').addEventListener('click', () => {
      this.scene.leavePvpMatch();
      this.raceOverlay.classList.remove('hidden');
      this.updateRaceSelectionUI();
    });

    // Replays modal
    this.q('#btn-open-replays').addEventListener('click', () => {
      this.replaysOverlay.classList.remove('hidden');
      void this.loadReplaysModal();
    });
    this.q('#btn-rep-close').addEventListener('click', () => {
      this.replaysOverlay.classList.add('hidden');
    });
    this.q('#tab-rep-local').addEventListener('click', () => {
      this.replaysTab = 'local';
      this.q('#tab-rep-local').classList.add('active');
      this.q('#tab-rep-server').classList.remove('active');
      void this.loadReplaysModal();
    });
    this.q('#tab-rep-server').addEventListener('click', () => {
      this.replaysTab = 'server';
      this.q('#tab-rep-server').classList.add('active');
      this.q('#tab-rep-local').classList.remove('active');
      void this.loadReplaysModal();
    });
    this.q('#btn-rep-import').addEventListener('click', () => {
      this.importReplayInput.value = '';
      this.importReplayInput.click();
    });
    this.importReplayInput.addEventListener('change', async () => {
      const file = this.importReplayInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseReplayLog(JSON.parse(text));
        if (!parsed) {
          this.replaysBody.innerHTML = '<div class="lb-empty">Invalid replay JSON file.</div>';
          return;
        }
        saveLocalReplay(parsed);
        this.replaysOverlay.classList.add('hidden');
        this.raceOverlay.classList.add('hidden');
        this.bannerOverlay.classList.add('hidden');
        this.scene.startReplay(parsed);
      } catch {
        this.replaysBody.innerHTML = '<div class="lb-empty">Could not parse replay file.</div>';
      }
    });

    // Live Spectate modal
    this.q('#btn-open-spectate').addEventListener('click', () => {
      this.spectateOverlay.classList.remove('hidden');
      void this.loadLiveRoomsModal();
    });
    this.q('#btn-spec-refresh').addEventListener('click', () => {
      void this.loadLiveRoomsModal();
    });
    this.q('#btn-spec-close').addEventListener('click', () => {
      this.spectateOverlay.classList.add('hidden');
    });

    // Post-match Watch / Export Replay
    this.btnWatchReplay.addEventListener('click', async () => {
      const log = await this.resolvePostMatchReplay();
      if (!log) return;
      this.bannerOverlay.classList.add('hidden');
      this.raceOverlay.classList.add('hidden');
      this.scene.startReplay(log);
    });
    this.btnExportReplay.addEventListener('click', async () => {
      const log = await this.resolvePostMatchReplay();
      if (!log) return;
      downloadReplayJson(log);
    });

    this.q('#btn-pvp-cancel').addEventListener('click', () => {
      this.scene.leavePvpMatch();
      this.pvpWaitOverlay.classList.add('hidden');
      this.raceOverlay.classList.remove('hidden');
      this.updateRaceSelectionUI();
    });

    const openLeaderboard = () => {
      this.leaderboardOverlay.classList.remove('hidden');
      void this.loadLeaderboard();
    };
    this.q('#btn-open-leaderboard').addEventListener('click', openLeaderboard);
    this.q('#btn-leaderboard').addEventListener('click', openLeaderboard);
    this.q('#btn-lb-close').addEventListener('click', () => {
      this.leaderboardOverlay.classList.add('hidden');
    });
    this.q('#btn-lb-refresh').addEventListener('click', () => {
      void this.loadLeaderboard();
    });
    this.q('#tab-lb-pvp').addEventListener('click', () => {
      this.leaderboardTab = 'pvp';
      this.q('#tab-lb-pvp').classList.add('active');
      this.q('#tab-lb-endless').classList.remove('active');
      void this.loadLeaderboard();
    });
    this.q('#tab-lb-endless').addEventListener('click', () => {
      this.leaderboardTab = 'endless';
      this.q('#tab-lb-endless').classList.add('active');
      this.q('#tab-lb-pvp').classList.remove('active');
      void this.loadLeaderboard();
    });

    this.q('#btn-races').addEventListener('click', () => {
      if (
        this.scene.clientMode === 'pvp' ||
        this.scene.clientMode === 'spectate' ||
        this.scene.clientMode === 'replay'
      ) {
        this.scene.leavePvpMatch();
      } else {
        this.scene.paused = true;
      }
      this.raceOverlay.classList.remove('hidden');
      this.updateRaceSelectionUI();
    });

    this.btnSparring.addEventListener('click', () => this.scene.toggleSparring());
    this.btnPause.addEventListener('click', () => this.scene.togglePause());
    this.btnRestart.addEventListener('click', () => {
      this.selectedBuildingId = null;
      if (this.scene.clientMode === 'pvp') {
        this.scene.issueForfeit();
      } else {
        this.scene.resetMatch();
      }
    });
    this.q('#btn-play-again').addEventListener('click', () => {
      this.selectedBuildingId = null;
      if (this.scene.clientMode === 'pvp') {
        const id = getOrCreatePlayerIdentity();
        const savedName = savePlayerNickname(this.inputNickname.value);
        const roomCode = this.inputRoomCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        this.bannerOverlay.classList.add('hidden');
        void this.scene.startPvpMatch({
          playerId: id.playerId,
          nickname: savedName,
          race: this.selectedLeftRace,
          roomCode: roomCode || undefined,
        });
      } else {
        this.scene.resetMatch();
      }
    });
    this.q('#btn-change-races').addEventListener('click', () => {
      if (
        this.scene.clientMode === 'pvp' ||
        this.scene.clientMode === 'spectate' ||
        this.scene.clientMode === 'replay'
      ) {
        this.scene.leavePvpMatch();
      }
      this.bannerOverlay.classList.add('hidden');
      this.raceOverlay.classList.remove('hidden');
      this.updateRaceSelectionUI();
    });

    this.updateRaceSelectionUI();
  }

  private async resolvePostMatchReplay(): Promise<ReplayLog | null> {
    if (this.scene.lastCompletedReplay) {
      return this.scene.lastCompletedReplay;
    }
    const replayId = this.scene.pvpMeta?.replayId;
    if (replayId) {
      return await fetchServerReplayById(replayId);
    }
    return null;
  }

  private async loadReplaysModal(): Promise<void> {
    this.replaysBody.innerHTML = '<div class="lb-empty">Loading replays…</div>';
    if (this.replaysTab === 'local') {
      const replays = loadLocalReplays();
      if (replays.length === 0) {
        this.replaysBody.innerHTML =
          '<div class="lb-empty">No local replays yet. Finish any Skirmish or Endless battle, or import a Replay JSON file.</div>';
        return;
      }
      this.replaysBody.innerHTML = replays
        .map((r) => {
          const secs = Math.round(r.totalTicks / DEFAULT_GAME_CONFIG.simulation.tickRate);
          const winTag = r.winner ? `${r.winner.toUpperCase()} WON` : 'UNFINISHED';
          return `
            <div class="replay-row">
              <div class="replay-row-info">
                <div class="replay-row-title">${this.escapeHtml(r.leftName)} (${r.leftRace.toUpperCase()}) vs ${this.escapeHtml(r.rightName)} (${r.rightRace.toUpperCase()})</div>
                <div class="replay-row-meta">${r.source.toUpperCase()}, ${formatTime(secs)}, Seed #${r.seed}, ${r.commands.length} cmds (${winTag})</div>
              </div>
              <div class="replay-row-actions">
                <button type="button" class="btn btn-xs" data-watch-local="${this.escapeHtml(r.id)}">Watch</button>
                <button type="button" class="btn btn-xs" data-export-local="${this.escapeHtml(r.id)}">JSON</button>
                <button type="button" class="btn btn-xs btn-sell" data-del-local="${this.escapeHtml(r.id)}">Del</button>
              </div>
            </div>
          `;
        })
        .join('');

      this.replaysBody.querySelectorAll<HTMLButtonElement>('[data-watch-local]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.watchLocal;
          const found = loadLocalReplays().find((x) => x.id === id);
          if (!found) return;
          this.replaysOverlay.classList.add('hidden');
          this.raceOverlay.classList.add('hidden');
          this.bannerOverlay.classList.add('hidden');
          this.scene.startReplay(found);
        });
      });
      this.replaysBody.querySelectorAll<HTMLButtonElement>('[data-export-local]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.exportLocal;
          const found = loadLocalReplays().find((x) => x.id === id);
          if (found) downloadReplayJson(found);
        });
      });
      this.replaysBody.querySelectorAll<HTMLButtonElement>('[data-del-local]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delLocal;
          if (!id) return;
          deleteLocalReplay(id);
          void this.loadReplaysModal();
        });
      });
      return;
    }

    try {
      const summaries = await fetchServerReplays(25);
      if (summaries.length === 0) {
        this.replaysBody.innerHTML =
          '<div class="lb-empty">No server PvP replays saved yet. Complete an online PvP match first!</div>';
        return;
      }
      this.replaysBody.innerHTML = summaries
        .map((r) => {
          const secs = Math.round(r.totalTicks / DEFAULT_GAME_CONFIG.simulation.tickRate);
          const winTag = r.winner ? `${r.winner.toUpperCase()} WON` : 'UNFINISHED';
          return `
            <div class="replay-row">
              <div class="replay-row-info">
                <div class="replay-row-title">${this.escapeHtml(r.leftName)} (${r.leftRace.toUpperCase()}) vs ${this.escapeHtml(r.rightName)} (${r.rightRace.toUpperCase()})</div>
                <div class="replay-row-meta">PvP, ${formatTime(secs)}, Seed #${r.seed}, ${r.commandCount} cmds (${winTag})</div>
              </div>
              <div class="replay-row-actions">
                <button type="button" class="btn btn-xs" data-watch-server="${this.escapeHtml(r.id)}">Watch</button>
                <button type="button" class="btn btn-xs" data-export-server="${this.escapeHtml(r.id)}">JSON</button>
              </div>
            </div>
          `;
        })
        .join('');

      this.replaysBody.querySelectorAll<HTMLButtonElement>('[data-watch-server]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.watchServer;
          if (!id) return;
          const log = await fetchServerReplayById(id);
          if (!log) return;
          saveLocalReplay(log);
          this.replaysOverlay.classList.add('hidden');
          this.raceOverlay.classList.add('hidden');
          this.bannerOverlay.classList.add('hidden');
          this.scene.startReplay(log);
        });
      });
      this.replaysBody.querySelectorAll<HTMLButtonElement>('[data-export-server]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.exportServer;
          if (!id) return;
          const log = await fetchServerReplayById(id);
          if (log) downloadReplayJson(log);
        });
      });
    } catch {
      this.replaysBody.innerHTML =
        '<div class="lb-empty">Could not reach PvP server for server replays. Check Server URL in PvP Setup.</div>';
    }
  }

  private async loadLiveRoomsModal(): Promise<void> {
    this.spectateBody.innerHTML = '<div class="lb-empty">Fetching active PvP matches…</div>';
    try {
      const rooms = await fetchLiveRooms();
      if (rooms.length === 0) {
        this.spectateBody.innerHTML =
          '<div class="lb-empty">No live PvP matches in progress right now. Start a PvP duel to spectate!</div>';
        return;
      }
      this.spectateBody.innerHTML = rooms
        .map((room) => {
          const leftText = room.left
            ? `${this.escapeHtml(room.left.nickname)} (${room.left.race}, ${room.left.elo} Elo)`
            : 'Waiting';
          const rightText = room.right
            ? `${this.escapeHtml(room.right.nickname)} (${room.right.race}, ${room.right.elo} Elo)`
            : 'Waiting';
          const codeTag = room.roomCode ? `Room ${this.escapeHtml(room.roomCode)}` : 'Quick Match';
          return `
            <div class="replay-row">
              <div class="replay-row-info">
                <div class="replay-row-title">${leftText} vs ${rightText}</div>
                <div class="replay-row-meta">${codeTag}, Spectators: ${room.spectatorCount}</div>
              </div>
              <div class="replay-row-actions">
                <button type="button" class="btn btn-xs" data-spec-room="${this.escapeHtml(room.roomId)}">Watch Live</button>
              </div>
            </div>
          `;
        })
        .join('');

      this.spectateBody.querySelectorAll<HTMLButtonElement>('[data-spec-room]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const roomId = btn.dataset.specRoom;
          if (!roomId) return;
          this.spectateOverlay.classList.add('hidden');
          this.raceOverlay.classList.add('hidden');
          this.bannerOverlay.classList.add('hidden');
          void this.scene.startSpectateMatch(roomId);
        });
      });
    } catch {
      this.spectateBody.innerHTML =
        '<div class="lb-empty">Could not reach PvP server. Configure Server URL in PvP Setup or run pnpm dev:server.</div>';
    }
  }

  private async loadLeaderboard(): Promise<void> {
    this.leaderboardBody.innerHTML = '<div class="lb-empty">Loading rankings…</div>';
    try {
      if (this.leaderboardTab === 'pvp') {
        const rows: PvpLeaderboardEntry[] = await fetchPvpLeaderboard(25);
        if (rows.length === 0) {
          this.leaderboardBody.innerHTML =
            '<div class="lb-empty">No PvP matches recorded yet. Play an online match to claim #1!</div>';
          return;
        }
        this.leaderboardBody.innerHTML = `
          <table class="lb-table">
            <thead><tr><th>#</th><th>Commander</th><th>Elo</th><th>W - L</th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (r, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${this.escapeHtml(r.nickname)}</td>
                    <td class="lb-highlight">${r.elo}</td>
                    <td>${r.wins} - ${r.losses}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        `;
      } else {
        const rows: EndlessLeaderboardEntry[] = await fetchEndlessLeaderboard(25);
        if (rows.length === 0) {
          this.leaderboardBody.innerHTML =
            '<div class="lb-empty">No Endless scores recorded yet. Finish an Endless run while the server is running!</div>';
          return;
        }
        this.leaderboardBody.innerHTML = `
          <table class="lb-table">
            <thead><tr><th>#</th><th>Commander</th><th>Race</th><th>Waves</th><th>Score</th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (r, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td>${this.escapeHtml(r.nickname)}</td>
                    <td>${r.race.toUpperCase()}</td>
                    <td>${r.wavesCleared}</td>
                    <td class="lb-highlight">${r.score}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        `;
      }
    } catch {
      this.leaderboardBody.innerHTML =
        '<div class="lb-empty">Leaderboard server offline. Start it with <code>pnpm dev:server</code>.</div>';
    }
  }

  private mountAudioControls(): void {
    const btnAudio = this.q('#btn-audio') as HTMLButtonElement;
    const popover = this.q('#audio-popover');
    const iconOn = this.q('#audio-icon-on');
    const iconOff = this.q('#audio-icon-off');
    const btnMute = this.q('#btn-audio-mute') as HTMLButtonElement;
    const sliderMaster = this.q('#slider-master') as HTMLInputElement;
    const sliderMusic = this.q('#slider-music') as HTMLInputElement;
    const sliderSfx = this.q('#slider-sfx') as HTMLInputElement;
    const valMaster = this.q('#val-master');
    const valMusic = this.q('#val-music');
    const valSfx = this.q('#val-sfx');

    const syncAudioUI = () => {
      const s = audioManager.getSettings();
      sliderMaster.value = String(Math.round(s.master * 100));
      sliderMusic.value = String(Math.round(s.music * 100));
      sliderSfx.value = String(Math.round(s.sfx * 100));
      valMaster.textContent = `${Math.round(s.master * 100)}%`;
      valMusic.textContent = `${Math.round(s.music * 100)}%`;
      valSfx.textContent = `${Math.round(s.sfx * 100)}%`;
      btnMute.textContent = s.muted ? 'Unmute' : 'Mute';
      btnAudio.classList.toggle('muted', s.muted);
      iconOn.classList.toggle('hidden', s.muted);
      iconOff.classList.toggle('hidden', !s.muted);
    };
    syncAudioUI();

    btnAudio.addEventListener('click', () => {
      audioManager.unlock();
      const willShow = popover.classList.contains('hidden');
      popover.classList.toggle('hidden', !willShow);
      btnAudio.setAttribute('aria-expanded', String(willShow));
      audioManager.playSfx('ui_click');
    });

    btnMute.addEventListener('click', () => {
      audioManager.unlock();
      audioManager.toggleMute();
      syncAudioUI();
    });

    sliderMaster.addEventListener('input', () => {
      audioManager.unlock();
      audioManager.setMasterVolume(Number(sliderMaster.value) / 100);
      syncAudioUI();
    });
    sliderMusic.addEventListener('input', () => {
      audioManager.unlock();
      audioManager.setMusicVolume(Number(sliderMusic.value) / 100);
      syncAudioUI();
    });
    sliderSfx.addEventListener('input', () => {
      audioManager.unlock();
      audioManager.setSfxVolume(Number(sliderSfx.value) / 100);
      syncAudioUI();
    });
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private updateRaceSelectionUI(): void {
    this.root.querySelectorAll<HTMLButtonElement>('.mode-btn').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.mode === this.selectedMode);
    });
    const isPvp = this.selectedMode === 'pvp';
    this.roomCodeGroup.classList.toggle('hidden', !isPvp);
    this.rightRaceList.classList.toggle('hidden', isPvp);
    this.pvpRightHint.classList.toggle('hidden', !isPvp);
    this.rightColTitle.textContent = isPvp
      ? 'ONLINE MATCHMAKING'
      : this.selectedMode === 'endless'
        ? 'WAVE FACTION (RIGHT)'
        : 'OPPONENT RACE (RIGHT)';

    if (isPvp) {
      const code = this.inputRoomCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      this.btnStartMatch.textContent = code ? `Join Room ${code}` : 'Find PvP Match';
    } else {
      this.btnStartMatch.textContent = 'Start Battle';
    }

    this.root.querySelectorAll<HTMLButtonElement>('.race-card').forEach((card) => {
      const side = card.dataset.raceSide as 'left' | 'right';
      const race = card.dataset.raceId as RaceId;
      const isSelected = side === 'left' ? race === this.selectedLeftRace : race === this.selectedRightRace;
      card.classList.toggle('selected', isSelected);
      card.classList.toggle('selected-left', isSelected && side === 'left');
      card.classList.toggle('selected-right', isSelected && side === 'right');
    });

    this.root.querySelectorAll<HTMLButtonElement>('.cosmetic-btn').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.cosmeticId === this.selectedCosmetic);
    });
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!el) throw new Error(`HUD element missing: ${selector}`);
    return el as HTMLElement;
  }

  public sync(state: GameState, sparringEnabled: boolean): void {
    const isPvp = this.scene.clientMode === 'pvp';
    const isSpectate = this.scene.clientMode === 'spectate';
    const isReplay = this.scene.clientMode === 'replay';
    const isReadOnlyMode = isSpectate || isReplay;

    this.econBarEl.classList.toggle('hidden', isReadOnlyMode);
    this.slotsPanelEl.classList.toggle('hidden', isReadOnlyMode);
    this.specialBarEl.classList.toggle('hidden', !isReadOnlyMode);
    this.replayControlsEl.classList.toggle('hidden', !isReplay);
    this.spectatorControlsEl.classList.toggle('hidden', !isSpectate);

    if (isReplay && this.scene.replayPlayer) {
      const rp = this.scene.replayPlayer;
      const maxTicks = Math.max(1, rp.log.totalTicks);
      this.replayScrubber.max = String(maxTicks);
      this.replayScrubber.value = String(rp.state.tick);
      this.btnReplayPlay.textContent = this.scene.replayPaused ? 'Play' : 'Pause';
      this.btnReplaySpeed.textContent = `${this.scene.replaySpeed}×`;
      const totalSec = rp.log.totalTicks / DEFAULT_GAME_CONFIG.simulation.tickRate;
      this.replayTimeLabel.textContent = `${formatTime(state.elapsedSeconds)} / ${formatTime(totalSec)}`;
      if (this.scene.replayVerified === true) {
        this.replayBadge.textContent = `Verified, Seed #${rp.log.seed}`;
        this.replayBadge.className = 'replay-badge verified';
      } else if (this.scene.replayVerified === false) {
        this.replayBadge.textContent = `Checksum mismatch`;
        this.replayBadge.className = 'replay-badge mismatch';
      } else {
        this.replayBadge.textContent = `Seed #${rp.log.seed} (${rp.log.commands.length} cmds)`;
        this.replayBadge.className = 'replay-badge';
      }
    }

    if (isSpectate) {
      const viewers = this.scene.pvpMeta?.spectatorCount ?? 1;
      const leftGold = state.players.left.gold;
      const rightGold = state.players.right.gold;
      this.spectatorInfoEl.textContent = `Viewers: ${viewers} | Left ${leftGold}g (T${state.players.left.techLevel}) vs Right ${rightGold}g (T${state.players.right.techLevel})`;
    }

    const mySide = this.scene.localSide;
    const enemySide = mySide === 'left' ? 'right' : 'left';
    const me = state.players[mySide];
    const enemy = state.players[enemySide];
    const left = state.players.left;
    const right = state.players.right;
    const cap = DEFAULT_GAME_CONFIG.simulation.unitCapPerSide;

    const leftRaceName = DEFAULT_GAME_CONFIG.races[left.race].name;
    const rightRaceName = DEFAULT_GAME_CONFIG.races[right.race].name;

    if ((isPvp || isSpectate) && this.scene.pvpMeta) {
      const leftMeta = this.scene.pvpMeta.players.left;
      const rightMeta = this.scene.pvpMeta.players.right;
      const leftTag = !isSpectate && mySide === 'left' ? 'You' : leftMeta?.nickname ?? 'P1';
      const rightTag = !isSpectate && mySide === 'right' ? 'You' : rightMeta?.nickname ?? 'P2';
      const leftElo = leftMeta ? ` (${leftMeta.elo})` : '';
      const rightElo = rightMeta ? ` (${rightMeta.elo})` : '';
      this.leftHeaderLabel.textContent = `${leftTag}${leftElo}, ${leftRaceName} (T${left.techLevel})`;
      this.rightHeaderLabel.textContent = `${rightTag}${rightElo}, ${rightRaceName} (T${right.techLevel})`;
    } else if (isReplay && this.scene.replayPlayer) {
      const log = this.scene.replayPlayer.log;
      this.leftHeaderLabel.textContent = `${log.leftName}, ${leftRaceName} (T${left.techLevel})`;
      this.rightHeaderLabel.textContent = `${log.rightName}, ${rightRaceName} (T${right.techLevel})`;
    } else {
      this.leftHeaderLabel.textContent = `You, ${leftRaceName} (T${left.techLevel})`;
    }

    const leftPct = Math.max(0, Math.min(100, (left.baseHp / left.baseMaxHp) * 100));
    const rightPct = Math.max(0, Math.min(100, (right.baseHp / right.baseMaxHp) * 100));

    this.leftHpText.textContent = `${left.baseHp} / ${left.baseMaxHp}`;
    this.leftHpFill.style.width = `${leftPct}%`;
    const leftCardsLabel = left.powerCards.length > 0 ? `, Cards: ${left.powerCards.length}` : '';
    this.leftMeta.innerHTML = `<span>Units: ${getSideUnitCount(state, 'left')} / ${cap}</span><span>Armor: ${left.baseArmor}, Kills: ${left.kills}${leftCardsLabel}</span>`;

    if (state.mode === 'endless' && state.endless) {
      const e = state.endless;
      const waveLabel = e.waveNumber > 0 ? `Wave ${e.waveNumber}` : 'Wave 1 incoming';
      this.rightHeaderLabel.innerHTML = `${waveLabel}, ${rightRaceName} <span class="personality-badge ${e.personality}">${e.personality}</span>`;
      const wavePct = Math.max(
        0,
        Math.min(100, ((e.waveInterval - e.waveTimer) / Math.max(0.1, e.waveInterval)) * 100)
      );
      this.rightHpText.textContent = `Next: ${Math.ceil(Math.max(0, e.waveTimer))}s`;
      this.rightHpFill.style.width = `${wavePct}%`;
      this.rightHpFill.classList.add('endless');
      this.rightMeta.innerHTML = `<span>Score: ${e.score}, Cleared: ${e.wavesCleared}</span><span>Scale: ${e.hpMultiplier.toFixed(2)}× HP, ${e.atkMultiplier.toFixed(2)}× ATK</span>`;
    } else {
      if (!isPvp) {
        this.rightHeaderLabel.textContent = `AI, ${rightRaceName} (T${right.techLevel})`;
      }
      this.rightHpText.textContent = `${right.baseHp} / ${right.baseMaxHp}`;
      this.rightHpFill.style.width = `${rightPct}%`;
      this.rightHpFill.classList.remove('endless');
      const rightCardsLabel = right.powerCards.length > 0 ? `, Cards: ${right.powerCards.length}` : '';
      this.rightMeta.innerHTML = `<span>Units: ${getSideUnitCount(state, 'right')} / ${cap}</span><span>Armor: ${right.baseArmor}, Kills: ${right.kills}${rightCardsLabel}</span>`;
    }

    this.timerText.textContent = formatTime(state.elapsedSeconds);

    const cp = state.centerPoint;
    this.centerStatus.className = 'center-status';
    if (cp.contested) {
      this.centerStatus.textContent = 'Center: Contested';
      this.centerStatus.classList.add('contested');
    } else if (cp.controlledBy === 'left') {
      this.centerStatus.textContent = 'Center: Left (+20g/5s)';
      this.centerStatus.classList.add('left');
    } else if (cp.controlledBy === 'right') {
      this.centerStatus.textContent = 'Center: Right (+20g/5s)';
      this.centerStatus.classList.add('right');
    } else if (cp.capturingSide) {
      const pct = Math.floor((cp.captureProgress / DEFAULT_GAME_CONFIG.arena.centerCaptureSeconds) * 100);
      this.centerStatus.textContent = `Capturing (${cp.capturingSide} ${pct}%)`;
      this.centerStatus.classList.add(cp.capturingSide);
    } else {
      this.centerStatus.textContent = 'Center: Neutral';
    }

    const projected = calculateIncome(
      {
        mineCount: getMineCount(me),
        race: me.race,
        controlsCenter: cp.controlledBy === mySide,
        ownBaseHpPct: me.baseHp / me.baseMaxHp,
        enemyBaseHpPct: enemy.baseHp / enemy.baseMaxHp,
      },
      DEFAULT_GAME_CONFIG
    );

    const interest = state.tftEnabled ? calculateInterestBonus(me.gold) : 0;
    const traitIncomeBonus = state.tftEnabled ? getPlayerTraitBonuses(me).incomeBonus : 0;
    const displayIncome = Math.round((projected.amount + interest) * (1 + traitIncomeBonus));
    const interestTag = state.tftEnabled && interest > 0 ? ` <span class="interest-tag">+${interest} INT</span>` : '';
    this.goldValue.textContent = `${me.gold}g`;
    this.incomeSub.innerHTML = `+${displayIncome}g / 5s (${Math.ceil(state.incomeTimer)}s)${interestTag}${
      projected.comebackActive ? '<span class="comeback-badge">COMEBACK x1.2</span>' : ''
    }`;

    if (me.techUpgrade) {
      const u = me.techUpgrade;
      const pct = Math.max(0, Math.min(100, ((u.totalSeconds - u.remainingSeconds) / u.totalSeconds) * 100));
      this.techTitle.textContent = `Upgrading T${u.targetTech}…`;
      this.techSub.textContent = `${Math.ceil(u.remainingSeconds)}s left`;
      this.techProgressFill.style.width = `${pct}%`;
      this.btnTech.disabled = true;
    } else if (me.techLevel >= 3) {
      this.techTitle.textContent = 'Tech 3 MAX';
      this.techSub.textContent = 'All Unlocked';
      this.techProgressFill.style.width = '100%';
      this.btnTech.disabled = true;
    } else {
      const nextTech = (me.techLevel + 1) as 2 | 3;
      const nextCfg = DEFAULT_GAME_CONFIG.base.techLevels[String(nextTech)]!;
      this.techTitle.textContent = `Upgrade T${nextTech}`;
      this.techSub.textContent = `${nextCfg.upgradeCost}g, ${nextCfg.upgradeSeconds}s`;
      this.techProgressFill.style.width = '0%';
      this.btnTech.disabled = me.gold < nextCfg.upgradeCost || state.winner !== null;
    }

    const specialUnitType = DEFAULT_GAME_CONFIG.races[me.race].specialUnitType;
    this.specialTitleLabel.textContent = DEFAULT_GAME_CONFIG.units[specialUnitType].name;
    this.specialSubLabel.textContent =
      specialUnitType === 'paladin'
        ? 'T3 Heal'
        : specialUnitType === 'broodmother'
          ? 'T3 Split'
          : 'T3 Splash';

    const hasSlot = me.buildings.length < me.maxSlots;
    const mineCost = getBuildingCost(me, 'mine', DEFAULT_GAME_CONFIG);
    this.mineCostLabel.textContent = `${mineCost}g`;

    for (const type of Object.keys(this.buildButtons) as BuildingType[]) {
      const cfg = DEFAULT_GAME_CONFIG.buildings[type];
      const cost = getBuildingCost(me, type, DEFAULT_GAME_CONFIG);
      const locked = me.techLevel < cfg.techRequired;
      const btn = this.buildButtons[type];
      btn.classList.toggle('locked', locked);
      btn.disabled = locked || !hasSlot || me.gold < cost || state.winner !== null;
    }

    this.slotsCountLabel.textContent = `${me.buildings.length} / ${me.maxSlots}`;
    this.relicForgeBtn.classList.toggle('hidden', !state.tftEnabled);
    this.relicForgeBtn.disabled =
      !state.tftEnabled ||
      me.gold < TFT_RELIC_FORGE_COST ||
      Boolean(me.pendingRelicOffer) ||
      state.winner !== null;
    this.renderSynergyPanel(state);
    this.renderRelicInventory(state);
    this.renderSlots(state);
    this.syncSlotActionBar(state);
    this.syncUltimateButton(state);
    this.syncEventBanner(state);
    this.syncPowerCardModal(state);
    this.syncRelicOfferModal(state);

    this.btnSpeed.textContent = `${this.scene.gameSpeed}×`;
    this.btnSpeed.classList.toggle('active', this.scene.gameSpeed === 2);
    this.btnSpeed.disabled = isPvp || isSpectate || isReplay;

    if (isPvp) {
      this.btnSparring.textContent = `PvP (${mySide})`;
      this.btnSparring.classList.add('active');
      this.btnSparring.disabled = true;
      this.btnPause.textContent = 'Live';
      this.btnPause.disabled = true;
      this.btnRestart.textContent = 'Forfeit';
    } else if (state.mode === 'endless') {
      this.btnSparring.textContent = 'Endless';
      this.btnSparring.classList.add('active');
      this.btnSparring.disabled = true;
      this.btnPause.textContent = this.scene.paused ? 'Resume' : 'Pause';
      this.btnPause.disabled = false;
      this.btnRestart.textContent = 'Restart';
    } else {
      this.btnSparring.textContent = `AI: ${sparringEnabled ? 'On' : 'Off'}`;
      this.btnSparring.classList.toggle('active', sparringEnabled);
      this.btnSparring.disabled = false;
      this.btnPause.textContent = this.scene.paused ? 'Resume' : 'Pause';
      this.btnPause.disabled = false;
      this.btnRestart.textContent = 'Restart';
    }

    const showPvpWait =
      (isPvp || isSpectate) &&
      (this.scene.pvpError !== null ||
        !this.scene.pvpMeta ||
        this.scene.pvpMeta.status === 'waiting');
    if (showPvpWait) {
      this.pvpWaitOverlay.classList.remove('hidden');
      this.pvpWaitTitle.textContent = this.scene.pvpError
        ? 'Connection Error'
        : isSpectate
          ? 'Spectator'
          : 'PvP Matchmaking';
      this.pvpWaitTitle.style.color = this.scene.pvpError ? 'var(--right)' : 'var(--spec-accent)';
      this.pvpWaitSub.textContent =
        this.scene.pvpError || this.scene.pvpStatusText || 'Waiting for opponent…';
    } else {
      this.pvpWaitOverlay.classList.add('hidden');
    }

    const canOfferReplay =
      !isReplay && (this.scene.lastCompletedReplay !== null || Boolean(this.scene.pvpMeta?.replayId));
    this.btnWatchReplay.classList.toggle('hidden', !canOfferReplay);
    this.btnExportReplay.classList.toggle('hidden', !canOfferReplay);

    if (state.winner !== null && !showPvpWait && !isReplay) {
      this.bannerOverlay.classList.remove('hidden');
      if (state.mode === 'endless' && state.endless) {
        const e = state.endless;
        this.bannerTitle.textContent = 'Endless Over';
        this.bannerTitle.style.color = 'var(--arcane-soft)';
        this.bannerSub.textContent = `Wave ${e.waveNumber}, Cleared ${e.wavesCleared}, Time ${formatTime(state.elapsedSeconds)}, Kills ${me.kills}, Score ${e.score}`;
      } else {
        const won = state.winner === mySide;
        this.bannerTitle.textContent = won ? 'Victory' : 'Defeat';
        this.bannerTitle.style.color = won ? 'var(--left)' : 'var(--right)';
        let eloLine = '';
        if (isPvp && this.scene.pvpMeta?.eloResult) {
          const er = this.scene.pvpMeta.eloResult;
          const newElo = mySide === 'left' ? er.leftElo : er.rightElo;
          const sign = won ? `+${er.delta}` : `-${er.delta}`;
          eloLine = `, Elo ${newElo} (${sign})`;
        }
        this.bannerSub.textContent = `Match time ${formatTime(state.elapsedSeconds)}, Kills: ${me.kills}${eloLine}`;
      }
    } else {
      this.bannerOverlay.classList.add('hidden');
    }
  }

  private renderSlots(state: GameState): void {
    const me = state.players[this.scene.localSide];
    const key = `${this.scene.localSide}|${me.maxSlots}|${this.selectedBuildingId ?? ''}|${this.selectedRelicId ?? ''}|${me.buildings
      .map((b) => `${b.slotIndex}:${b.id}:${b.type}:${b.level}:${(b.relics ?? []).join('.')}`)
      .join(',')}`;
    if (key === this.lastSlotsKey) return;
    this.lastSlotsKey = key;

    const bySlot = new Map<number, BuildingState>(me.buildings.map((b) => [b.slotIndex, b]));

    this.slotsGrid.innerHTML = '';
    for (let i = 0; i < me.maxSlots; i++) {
      const b = bySlot.get(i);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';

      if (b) {
        const bCfg = DEFAULT_GAME_CONFIG.buildings[b.type];
        btn.classList.add('filled');
        if (b.type === 'mine') btn.classList.add('mine');
        if (b.type === 'tower') btn.classList.add('tower');
        if (b.level === 2) btn.classList.add('lv2');
        if (b.level === 3) btn.classList.add('lv3');
        if (b.id === this.selectedBuildingId) btn.classList.add('selected');
        if (
          this.selectedRelicId &&
          bCfg.kind === 'spawner' &&
          (b.relics ?? []).length < TFT_MAX_RELICS_PER_BUILDING
        ) {
          btn.classList.add('relic-target');
        }

        const label = SHORT_LABEL[b.type];
        const starTag = bCfg.canUpgradeLv2
          ? `<span class="slot-lv">${'★'.repeat(b.level)}</span>`
          : '';
        const relicDots =
          b.relics && b.relics.length > 0
            ? `<span class="slot-relics">${b.relics
                .map((rid) => {
                  const rc = getRelicById(rid);
                  return `<span class="slot-relic-dot" style="background:${rc?.colorCss ?? '#fbbf24'}" title="${rc?.name ?? rid}"></span>`;
                })
                .join('')}</span>`
            : '';
        btn.innerHTML = `<span>${label}</span>${starTag}${relicDots}`;
        btn.addEventListener('click', () => {
          if (this.selectedRelicId && bCfg.kind === 'spawner') {
            const ok = this.scene.issueEquipRelic(this.scene.localSide, b.id, this.selectedRelicId);
            if (ok) {
              this.selectedRelicId = null;
              this.lastSlotsKey = '';
              this.lastRelicInvKey = '';
              audioManager.playSfx('upgrade');
              return;
            }
          }
          this.selectedBuildingId = this.selectedBuildingId === b.id ? null : b.id;
          this.lastSlotsKey = '';
          this.sync(this.scene.state, this.scene.sparringEnabled);
        });
      } else {
        btn.textContent = `${i + 1}`;
      }

      this.slotsGrid.appendChild(btn);
    }
  }

  private renderSynergyPanel(state: GameState): void {
    const show = Boolean(state.tftEnabled) && this.scene.clientMode !== 'replay';
    this.synergyPanelEl.classList.toggle('hidden', !show);
    if (!show) return;

    const me = state.players[this.scene.localSide];
    const traits = getActiveTraits(me);
    const key = traits.map((t) => `${t.id}:${t.count}:${t.tier}`).join('|');
    if (key === this.lastSynergyKey) return;
    this.lastSynergyKey = key;

    const sorted = [...traits].sort((a, b) => {
      const rank = { gold: 3, silver: 2, bronze: 1, none: 0 };
      if (rank[b.tier] !== rank[a.tier]) return rank[b.tier] - rank[a.tier];
      return b.count - a.count;
    });

    this.synergyListEl.innerHTML = '';
    for (const t of sorted) {
      const cfg = TRAIT_CONFIGS.find((c) => c.id === t.id);
      const thresholdsText = t.thresholds.join(' / ');
      const titleTip = `${t.name}: ${t.description} (${thresholdsText})${
        t.activeLabel ? ` — Active: ${t.activeLabel}` : ''
      }`;
      const row = document.createElement('div');
      row.className = `synergy-row tier-${t.tier}`;
      row.title = titleTip;
      row.innerHTML = `
        <span class="synergy-diamond" aria-hidden="true">${t.count}</span>
        <div class="synergy-copy">
          <div class="synergy-name">${t.name}</div>
          <div class="synergy-steps">${t.tier === 'none' ? thresholdsText : t.activeLabel}</div>
        </div>
      `;
      if (cfg && t.count === 0 && sorted.some((s) => s.count > 0)) {
        row.classList.add('dimmed');
      }
      this.synergyListEl.appendChild(row);
    }
  }

  private renderRelicInventory(state: GameState): void {
    const me = state.players[this.scene.localSide];
    const inv = me.relicInventory ?? [];
    const show = Boolean(state.tftEnabled) && inv.length > 0;
    this.relicInvBar.classList.toggle('hidden', !show);
    if (!show) {
      this.selectedRelicId = null;
      this.lastRelicInvKey = '';
      return;
    }

    const key = `${this.selectedRelicId ?? ''}|${inv.join(',')}`;
    if (key === this.lastRelicInvKey) return;
    this.lastRelicInvKey = key;

    this.relicInvBar.innerHTML = `<span class="relic-inv-label">${
      this.selectedRelicId ? 'Click a spawner:' : 'Relics:'
    }</span>`;
    inv.forEach((rid, idx) => {
      const rc = getRelicById(rid);
      if (!rc) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `relic-chip${this.selectedRelicId === rid && idx === inv.indexOf(rid) ? ' selected' : ''}`;
      btn.title = `${rc.name}: ${rc.description}`;
      btn.innerHTML = `<span class="slot-relic-dot" style="background:${rc.colorCss}"></span><span>${rc.shortCode}</span>`;
      btn.addEventListener('click', () => {
        if (this.selectedBuildingId !== null) {
          const ok = this.scene.issueEquipRelic(this.scene.localSide, this.selectedBuildingId, rid);
          if (ok) {
            this.selectedRelicId = null;
            this.lastSlotsKey = '';
            this.lastRelicInvKey = '';
            audioManager.playSfx('upgrade');
            return;
          }
        }
        this.selectedRelicId = this.selectedRelicId === rid ? null : rid;
        this.lastRelicInvKey = '';
        this.lastSlotsKey = '';
        this.sync(this.scene.state, this.scene.sparringEnabled);
      });
      this.relicInvBar.appendChild(btn);
    });
  }

  private syncRelicOfferModal(state: GameState): void {
    if (this.scene.clientMode === 'spectate' || this.scene.clientMode === 'replay') {
      this.relicOfferOverlay.classList.add('hidden');
      return;
    }
    const mySide = this.scene.localSide;
    const offer = state.players[mySide].pendingRelicOffer;
    if (!offer || state.winner !== null || state.players[mySide].pendingPowerCardOffer) {
      this.relicOfferOverlay.classList.add('hidden');
      this.lastRelicOfferKey = '';
      return;
    }
    this.relicOfferOverlay.classList.remove('hidden');
    const key = `${mySide}|${offer.choices.join(',')}`;
    if (key === this.lastRelicOfferKey) return;
    this.lastRelicOfferKey = key;

    this.relicOfferGrid.innerHTML = '';
    for (const rid of offer.choices) {
      const rc = getRelicById(rid);
      if (!rc) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `power-card-btn tier-${rc.tier}`;
      btn.innerHTML = `
        <span class="power-card-tier" style="color:${rc.colorCss}">${rc.tier.toUpperCase()} RELIC</span>
        <span class="power-card-name">${rc.name}</span>
        <span class="power-card-desc">${rc.description}</span>
      `;
      btn.addEventListener('click', () => {
        this.scene.issueChooseRelic(mySide, rc.id);
        this.lastRelicInvKey = '';
      });
      this.relicOfferGrid.appendChild(btn);
    }
  }

  private renderProgressModal(): void {
    const p = loadMetaProgress();
    const milestonesHtml = MILESTONES.map((m) => {
      const done = p.unlockedMilestones.includes(m.id);
      return `
        <div class="milestone-row${done ? ' done' : ''}">
          <div class="milestone-title">${done ? '✓ ' : ''}${m.title}</div>
          <div class="milestone-desc">${m.description}</div>
        </div>
      `;
    }).join('');
    this.progressBody.innerHTML = `
      <div class="progress-stats-grid">
        <div class="progress-stat"><span class="progress-num">${p.matchesPlayed}</span><span class="progress-lbl">Matches</span></div>
        <div class="progress-stat"><span class="progress-num">${p.wins}</span><span class="progress-lbl">Wins</span></div>
        <div class="progress-stat"><span class="progress-num">${p.bestWinStreak}</span><span class="progress-lbl">Best Streak</span></div>
        <div class="progress-stat"><span class="progress-num">${p.bestEndlessWave}</span><span class="progress-lbl">Best Wave</span></div>
        <div class="progress-stat"><span class="progress-num">${p.discoveredTraits.length} / 5</span><span class="progress-lbl">Traits</span></div>
        <div class="progress-stat"><span class="progress-num">${p.discoveredRelics.length} / 8</span><span class="progress-lbl">Relics</span></div>
      </div>
      <div class="milestone-list">${milestonesHtml}</div>
    `;
  }

  private syncSlotActionBar(state: GameState): void {
    const me = state.players[this.scene.localSide];
    const selected = me.buildings.find((b) => b.id === this.selectedBuildingId);
    if (!selected) {
      this.selectedBuildingId = null;
      this.slotActionBar.classList.add('hidden');
      return;
    }

    const bCfg = DEFAULT_GAME_CONFIG.buildings[selected.type];
    const refund = getSellRefund(selected.investedGold, DEFAULT_GAME_CONFIG);
    const displayName =
      selected.type === 'special'
        ? DEFAULT_GAME_CONFIG.units[DEFAULT_GAME_CONFIG.races[me.race].specialUnitType].name
        : bCfg.name;

    this.slotActionBar.classList.remove('hidden');
    this.slotActionTitle.textContent = `${displayName}${bCfg.canUpgradeLv2 ? ` ${'★'.repeat(selected.level)}` : ''}`;
    this.btnSlotSell.textContent = `Sell +${refund}g`;
    this.btnSlotSell.disabled = state.winner !== null;

    if (!bCfg.canUpgradeLv2) {
      this.btnSlotUpgrade.classList.add('hidden');
    } else if (selected.level >= 3 || (selected.level >= 2 && !state.tftEnabled)) {
      this.btnSlotUpgrade.classList.remove('hidden');
      this.btnSlotUpgrade.textContent = selected.level >= 3 ? '★★★ MAX' : '★★ MAX';
      this.btnSlotUpgrade.disabled = true;
    } else if (selected.level === 2 && state.tftEnabled) {
      const cost3 = getLv3UpgradeCost(bCfg.cost);
      this.btnSlotUpgrade.classList.remove('hidden');
      this.btnSlotUpgrade.textContent =
        me.techLevel < 3 ? `★★★ (Need T3, ${cost3}g)` : `Masterwork ★★★ (${cost3}g)`;
      this.btnSlotUpgrade.disabled =
        me.techLevel < 3 || me.gold < cost3 || state.winner !== null;
    } else {
      this.btnSlotUpgrade.classList.remove('hidden');
      this.btnSlotUpgrade.textContent =
        me.techLevel < 2 ? `★★ (Need T2, ${bCfg.cost}g)` : `Upgrade ★★ (${bCfg.cost}g)`;
      this.btnSlotUpgrade.disabled =
        me.techLevel < 2 || me.gold < bCfg.cost || state.winner !== null;
    }
  }

  private syncUltimateButton(state: GameState): void {
    const me = state.players[this.scene.localSide];
    const ultCfg = DEFAULT_GAME_CONFIG.wow.ultimates;
    const raceUlt = ultCfg[me.race];
    const pct = Math.floor(Math.max(0, Math.min(100, (me.ultimateGauge / ultCfg.maxGauge) * 100)));
    const ready =
      me.techLevel >= ultCfg.requiredTechLevel &&
      me.ultimateGauge + 1e-9 >= ultCfg.maxGauge &&
      state.winner === null;

    this.ultTitle.textContent = raceUlt.name;
    this.ultProgressFill.style.width = `${pct}%`;
    this.btnUltimate.classList.toggle('ready', ready);
    this.btnUltimate.disabled = !ready;

    if (ready) {
      this.ultSub.textContent = 'Cast ready (U)';
    } else if (me.techLevel < ultCfg.requiredTechLevel) {
      this.ultSub.textContent = `Need T3 (${pct}%)`;
    } else {
      this.ultSub.textContent = `Charge ${pct}%`;
    }
  }

  private syncEventBanner(state: GameState): void {
    const ev = state.battlefieldEvent;
    if (ev.phase === 'idle' || !ev.eventType) {
      this.eventBanner.classList.add('hidden');
      return;
    }
    const meta = EVENT_META[ev.eventType];
    this.eventBanner.className = `event-banner ${ev.phase} ${ev.eventType}`;
    if (ev.phase === 'warning') {
      this.eventBannerTitle.textContent = `Incoming: ${meta.label} in ${Math.ceil(ev.remainingSeconds)}s`;
      this.eventBannerSub.textContent = meta.desc;
    } else {
      this.eventBannerTitle.textContent = `${meta.label} active (${Math.ceil(ev.remainingSeconds)}s)`;
      this.eventBannerSub.textContent = meta.desc;
    }
  }

  private syncPowerCardModal(state: GameState): void {
    if (this.scene.clientMode === 'spectate' || this.scene.clientMode === 'replay') {
      this.powerCardOverlay.classList.add('hidden');
      return;
    }
    const mySide = this.scene.localSide;
    const offer = state.players[mySide].pendingPowerCardOffer;
    if (!offer || state.winner !== null) {
      this.powerCardOverlay.classList.add('hidden');
      this.lastOfferKey = '';
      return;
    }

    this.powerCardOverlay.classList.remove('hidden');
    if (offer.remainingSeconds === null) {
      this.powerCardSub.textContent = 'Simulation paused. Choose 1 Augment.';
    } else {
      this.powerCardSub.textContent = `Choose 1 Augment (auto-pick in ${Math.ceil(Math.max(0, offer.remainingSeconds))}s)`;
    }

    const rerolls = offer.rerollsRemaining ?? 0;
    this.btnPowerCardReroll.classList.toggle('hidden', !state.tftEnabled);
    this.btnPowerCardReroll.disabled = rerolls <= 0;
    this.btnPowerCardReroll.textContent = rerolls > 0 ? `Reroll (${rerolls}) [D]` : 'Rerolled';

    const offerKey = `${mySide}|${offer.offerIndex}|${offer.choices.join(',')}`;
    if (offerKey === this.lastOfferKey) return;
    this.lastOfferKey = offerKey;

    this.powerCardGrid.innerHTML = '';
    for (const cardId of offer.choices) {
      const card = getPowerCardById(cardId, DEFAULT_GAME_CONFIG);
      if (!card) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `power-card-btn tier-${card.tier}`;
      const tierLabel = card.tier === 'epic' ? 'PRISMATIC' : card.tier === 'rare' ? 'GOLD' : 'SILVER';
      btn.innerHTML = `
        <span class="power-card-tier">${tierLabel}</span>
        <span class="power-card-name">${card.name}</span>
        <span class="power-card-desc">${card.description}</span>
      `;
      btn.addEventListener('click', () => {
        this.scene.issueChoosePowerCard(mySide, card.id);
      });
      this.powerCardGrid.appendChild(btn);
    }
  }
}
