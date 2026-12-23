import Phaser from 'phaser';
import {
  BotController,
  DEFAULT_GAME_CONFIG,
  ReplayPlayer,
  ReplayRecorder,
  applyCommand,
  createGameState,
  getCosmeticColors,
  stepSimulation,
  type BuildingType,
  type ClientGameMode,
  type CosmeticThemeId,
  type GameConfig,
  type GameMode,
  type GameState,
  type PvpJoinOptions,
  type PvpRoomMetaMessage,
  type RaceId,
  type ReplayLog,
  type Side,
  type SimCommand,
  type SimEvent,
} from '@triad-front/shared';
import {
  PvpNetworkClient,
  getOrCreatePlayerIdentity,
  getSavedCosmetic,
  saveLocalReplay,
  submitEndlessScore,
} from '../net/pvpClient.js';
import { audioManager } from '../audio/AudioManager.js';
import {
  recordMatchCompleted,
  recordRelicEquipped,
  recordThreeStarForge,
  recordTraitsFromPlayer,
} from '../net/metaProgress.js';
import {
  ALL_UNIT_SPRITE_IDS,
  EntityVisual,
  unitAnimKey,
  unitTextureKey,
} from '../render/EntityVisual.js';

export interface BattleSceneCallbacks {
  onStateUpdated?: (state: GameState, sparringEnabled: boolean) => void;
}

export class BattleScene extends Phaser.Scene {
  public static readonly KEY = 'battle';

  public state!: GameState;
  public config: GameConfig = DEFAULT_GAME_CONFIG;
  public mode: GameMode = 'skirmish';
  public clientMode: ClientGameMode = 'skirmish';
  public localSide: Side = 'left';
  public pvpMeta: PvpRoomMetaMessage | null = null;
  public pvpStatusText = '';
  public pvpError: string | null = null;
  public sparringEnabled = true;
  public paused = true;
  public tftMode = true;
  public gameSpeed: 1 | 2 = 1;
  public leftRace: RaceId = 'human';
  public rightRace: RaceId = 'swarm';
  public leftCosmetic: CosmeticThemeId = getSavedCosmetic();
  public rightCosmetic: CosmeticThemeId = 'classic';
  public replayPlayer: ReplayPlayer | null = null;
  public replaySpeed: 1 | 2 | 4 = 1;
  public replayPaused = false;
  public replayVerified: boolean | null = null;
  public lastCompletedReplay: ReplayLog | null = null;

  private accumulator = 0;
  private rightBot!: BotController;
  private recorder: ReplayRecorder | null = null;
  private localReplaySaved = false;
  private metaMatchRecorded = false;
  private pvpClient = new PvpNetworkClient();
  private endlessScoreSubmitted = false;
  private callbacks: BattleSceneCallbacks = {};

  private unitVisuals = new Map<number, EntityVisual>();
  private towerSprites = new Map<number, Phaser.GameObjects.Image>();
  private baseLeftSprite: Phaser.GameObjects.Image | null = null;
  private baseRightSprite: Phaser.GameObjects.Image | null = null;
  private arenaBgImage: Phaser.GameObjects.Image | null = null;
  private arenaGraphics!: Phaser.GameObjects.Graphics;
  private centerGraphics!: Phaser.GameObjects.Graphics;
  private baseLeftGraphics!: Phaser.GameObjects.Graphics;
  private baseRightGraphics!: Phaser.GameObjects.Graphics;
  private towerGraphics!: Phaser.GameObjects.Graphics;
  private eventOverlayGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;
  private activeLasers: Array<{
    side: Side;
    ttl: number;
    maxTtl: number;
  }> = [];
  private activeTracers: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: number;
    width: number;
    ttl: number;
  }> = [];
  private activeRings: Array<{
    x: number;
    y: number;
    maxRadius: number;
    color: number;
    ttl: number;
    maxTtl: number;
  }> = [];

  // World-to-screen mapping aligned to the 1280x720 HD-2D cobblestone war-road
  private readonly marginX = 76;
  private readonly laneCenterY = 398;
  private readonly lanePixelHeight = 228;

  constructor() {
    super(BattleScene.KEY);
  }

  public setCallbacks(callbacks: BattleSceneCallbacks): void {
    this.callbacks = callbacks;
  }

  public init(): void {
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    this.resetMatch(Math.floor(Date.now() % 1_000_000), !autostart);
    this.syncBodyState(autostart ? 'playing' : 'title');
  }

  public startMatch(
    mode: GameMode,
    leftRace: RaceId,
    rightRace: RaceId,
    leftCosmetic: CosmeticThemeId = getSavedCosmetic(),
    tftMode = true
  ): void {
    void this.pvpClient.disconnect();
    this.clientMode = mode;
    this.mode = mode;
    this.tftMode = tftMode;
    this.localSide = 'left';
    this.pvpMeta = null;
    this.pvpStatusText = '';
    this.pvpError = null;
    this.replayPlayer = null;
    this.replayVerified = null;
    this.leftRace = leftRace;
    this.rightRace = rightRace;
    this.leftCosmetic = leftCosmetic;
    this.rightCosmetic = 'classic';
    this.resetMatch(Math.floor(Date.now() % 1_000_000), false);
    this.syncBodyState('playing');
  }

  private syncBodyState(explicit?: 'title' | 'playing' | 'paused' | 'gameover'): void {
    if (typeof document === 'undefined') return;
    if (explicit) {
      document.body.dataset.state = explicit;
      return;
    }
    if (this.state?.winner !== null) {
      document.body.dataset.state = 'gameover';
    } else if (this.paused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
  }

  public async startPvpMatch(options: PvpJoinOptions): Promise<void> {
    this.clearVisuals();
    this.clientMode = 'pvp';
    this.mode = 'skirmish';
    this.replayPlayer = null;
    this.replayVerified = null;
    this.lastCompletedReplay = null;
    this.leftRace = options.race;
    this.leftCosmetic = options.cosmetic ?? getSavedCosmetic();
    this.rightCosmetic = 'classic';
    this.localSide = 'left';
    this.pvpMeta = null;
    this.pvpError = null;
    this.pvpStatusText = options.roomCode
      ? `Connecting to room ${options.roomCode}…`
      : 'Connecting to Quick Match…';
    this.paused = true;
    this.emitHudSync();

    try {
      await this.pvpClient.connect(options, {
        onRoomMeta: (meta) => {
          this.pvpMeta = meta;
          if (meta.yourSide === 'left' || meta.yourSide === 'right') {
            this.localSide = meta.yourSide;
          }
          this.leftCosmetic = meta.players.left?.cosmetic ?? 'classic';
          this.rightCosmetic = meta.players.right?.cosmetic ?? 'classic';
          if (this.baseLeftGraphics && this.baseRightGraphics) {
            this.drawBases();
          }
          this.pvpError = null;
          if (meta.status === 'waiting') {
            this.pvpStatusText = meta.roomCode
              ? `Room ${meta.roomCode} · Waiting for opponent…`
              : 'Quick Match · Waiting for opponent…';
            this.paused = true;
          } else if (meta.status === 'active') {
            this.pvpStatusText = '';
            this.paused = false;
          } else {
            this.pvpStatusText = '';
            this.paused = true;
          }
          this.emitHudSync();
        },
        onSnapshot: (snapshot) => {
          this.state = snapshot.state;
          this.leftRace = snapshot.state.players.left.race;
          this.rightRace = snapshot.state.players.right.race;
          if (snapshot.events.length > 0) {
            this.handleSimEvents(snapshot.events);
          }
          this.syncUnitVisuals();
          this.drawCenterZone();
          this.drawTowers();
          this.drawEventOverlay();
          this.emitHudSync();
        },
        onDisconnected: () => {
          if (this.clientMode === 'pvp' && this.pvpMeta?.status !== 'finished') {
            this.pvpError = 'Disconnected from PvP server.';
            this.pvpStatusText = '';
            this.paused = true;
            this.emitHudSync();
          }
        },
      });
    } catch (err) {
      this.pvpError =
        err instanceof Error
          ? `Could not connect to PvP server (${err.message}). Configure Server URL or start server with pnpm dev:server.`
          : 'Could not connect to PvP server.';
      this.pvpStatusText = '';
      this.paused = true;
      this.emitHudSync();
    }
  }

  public async startSpectateMatch(roomId: string): Promise<void> {
    this.clearVisuals();
    this.clientMode = 'spectate';
    this.mode = 'skirmish';
    this.replayPlayer = null;
    this.replayVerified = null;
    this.lastCompletedReplay = null;
    this.localSide = 'left';
    this.pvpMeta = null;
    this.pvpError = null;
    this.pvpStatusText = `Joining match ${roomId} as spectator…`;
    this.paused = true;
    this.emitHudSync();

    try {
      await this.pvpClient.spectateByRoomId(roomId, {
        onRoomMeta: (meta) => {
          this.pvpMeta = meta;
          this.leftCosmetic = meta.players.left?.cosmetic ?? 'classic';
          this.rightCosmetic = meta.players.right?.cosmetic ?? 'classic';
          if (this.baseLeftGraphics && this.baseRightGraphics) {
            this.drawBases();
          }
          this.pvpError = null;
          this.pvpStatusText = meta.status === 'waiting' ? 'Waiting for players…' : '';
          this.paused = meta.status !== 'active';
          this.emitHudSync();
        },
        onSnapshot: (snapshot) => {
          this.state = snapshot.state;
          this.leftRace = snapshot.state.players.left.race;
          this.rightRace = snapshot.state.players.right.race;
          if (snapshot.events.length > 0) {
            this.handleSimEvents(snapshot.events);
          }
          this.syncUnitVisuals();
          this.drawCenterZone();
          this.drawTowers();
          this.drawEventOverlay();
          this.emitHudSync();
        },
        onDisconnected: () => {
          if (this.clientMode === 'spectate' && this.pvpMeta?.status !== 'finished') {
            this.pvpError = 'Disconnected from spectated match.';
            this.pvpStatusText = '';
            this.paused = true;
            this.emitHudSync();
          }
        },
      });
    } catch (err) {
      this.pvpError =
        err instanceof Error
          ? `Could not spectate match (${err.message}).`
          : 'Could not spectate match.';
      this.pvpStatusText = '';
      this.paused = true;
      this.emitHudSync();
    }
  }

  public startReplay(log: ReplayLog): void {
    void this.pvpClient.disconnect();
    this.clearVisuals();
    this.clientMode = 'replay';
    this.mode = log.mode;
    this.localSide = 'left';
    this.pvpMeta = null;
    this.pvpStatusText = '';
    this.pvpError = null;
    this.leftRace = log.leftRace;
    this.rightRace = log.rightRace;
    this.leftCosmetic = log.leftCosmetic ?? 'classic';
    this.rightCosmetic = log.rightCosmetic ?? 'classic';
    this.replayPlayer = new ReplayPlayer(log, this.config);
    this.replaySpeed = 1;
    this.replayPaused = false;
    this.replayVerified = null;
    this.lastCompletedReplay = log;
    this.state = this.replayPlayer.state;
    this.accumulator = 0;
    this.paused = false;
    this.activeTracers = [];
    this.activeRings = [];
    this.activeLasers = [];
    if (this.baseLeftGraphics && this.baseRightGraphics) {
      this.drawBases();
    }
    if (this.towerGraphics) {
      this.drawTowers();
    }
    if (this.centerGraphics) {
      this.drawCenterZone();
    }
    if (this.eventOverlayGraphics) {
      this.drawEventOverlay();
    }
    this.syncUnitVisuals();
    this.emitHudSync();
  }

  public toggleReplayPause(): void {
    if (this.clientMode !== 'replay') return;
    this.replayPaused = !this.replayPaused;
    this.emitHudSync();
  }

  public cycleReplaySpeed(): void {
    if (this.clientMode !== 'replay') return;
    this.replaySpeed = this.replaySpeed === 1 ? 2 : this.replaySpeed === 2 ? 4 : 1;
    this.emitHudSync();
  }

  public seekReplay(targetTick: number): void {
    if (this.clientMode !== 'replay' || !this.replayPlayer) return;
    this.clearVisuals();
    this.activeTracers = [];
    this.activeRings = [];
    this.activeLasers = [];
    this.replayPlayer.seekToTick(targetTick);
    this.state = this.replayPlayer.state;
    if (this.replayPlayer.isFinished()) {
      this.replayVerified =
        this.replayPlayer.getCurrentChecksum() === this.replayPlayer.log.finalChecksum;
    } else {
      this.replayVerified = null;
    }
    this.syncUnitVisuals();
    this.drawCenterZone();
    this.drawTowers();
    this.drawEventOverlay();
    this.emitHudSync();
  }

  public leavePvpMatch(): void {
    void this.pvpClient.disconnect();
    this.clientMode = 'skirmish';
    this.mode = 'skirmish';
    this.localSide = 'left';
    this.pvpMeta = null;
    this.pvpStatusText = '';
    this.pvpError = null;
    this.replayPlayer = null;
    this.replayVerified = null;
    this.paused = true;
    this.emitHudSync();
  }

  public startMatchWithRaces(leftRace: RaceId, rightRace: RaceId): void {
    this.startMatch(this.mode, leftRace, rightRace, this.leftCosmetic);
  }

  public resetMatch(seed = Math.floor(Date.now() % 1_000_000), startPaused = false): void {
    this.clearVisuals();
    this.endlessScoreSubmitted = false;
    this.localReplaySaved = false;
    this.metaMatchRecorded = false;
    this.lastCompletedReplay = null;
    this.state = createGameState({
      mode: this.mode,
      seed,
      config: this.config,
      leftRace: this.leftRace,
      rightRace: this.rightRace,
      tftEnabled: this.tftMode,
    });
    const identity = getOrCreatePlayerIdentity();
    this.recorder = new ReplayRecorder({
      mode: this.mode,
      source: this.mode,
      seed,
      leftRace: this.leftRace,
      rightRace: this.rightRace,
      leftName: identity.nickname,
      rightName: this.mode === 'endless' ? 'Endless Horde' : 'Practice AI',
      leftCosmetic: this.leftCosmetic,
      rightCosmetic: this.rightCosmetic,
    });
    this.rightBot = new BotController({ side: 'right', seed, style: 'balanced' }, this.config);
    this.accumulator = 0;
    this.paused = startPaused;
    this.activeTracers = [];
    this.activeRings = [];
    this.activeLasers = [];
    if (this.baseLeftGraphics && this.baseRightGraphics) {
      this.drawBases();
    }
    if (this.towerGraphics) {
      this.drawTowers();
    }
    if (this.eventOverlayGraphics) {
      this.drawEventOverlay();
    }
    this.emitHudSync();
  }

  public preload(): void {
    const v = 'v4';
    this.load.image('env_arena_bg', `assets/env/arena_bg.jpg?${v}`);
    this.load.image('env_base_left', `assets/env/base_left.png?${v}`);
    this.load.image('env_base_right', `assets/env/base_right.png?${v}`);
    this.load.image('env_base_swarm_left', `assets/env/base_swarm_left.png?${v}`);
    this.load.image('env_base_swarm_right', `assets/env/base_swarm_right.png?${v}`);
    this.load.image('env_base_mech_left', `assets/env/base_mech_left.png?${v}`);
    this.load.image('env_base_mech_right', `assets/env/base_mech_right.png?${v}`);
    this.load.image('env_tower_left', `assets/env/tower_left.png?${v}`);
    this.load.image('env_tower_right', `assets/env/tower_right.png?${v}`);
    for (const spriteId of ALL_UNIT_SPRITE_IDS) {
      this.load.spritesheet(unitTextureKey(spriteId), `assets/sprites/${spriteId}.png?${v}`, {
        frameWidth: 128,
        frameHeight: 128,
      });
    }
  }

  private registerUnitAnimations(): void {
    const framesPerRow = 6;
    for (const spriteId of ALL_UNIT_SPRITE_IDS) {
      const textureKey = unitTextureKey(spriteId);
      if (!this.textures.exists(textureKey)) continue;
      const sides = spriteId === 'boss' ? (['left', 'right', 'neutral'] as const) : (['left', 'right'] as const);
      sides.forEach((side, rowIdx) => {
        const base = rowIdx * framesPerRow;
        const walkKey = unitAnimKey(spriteId, side, 'walk');
        if (!this.anims.exists(walkKey)) {
          const walkFrames = this.anims.generateFrameNumbers(textureKey, { start: base, end: base + 3 });
          if (walkFrames.length > 0) {
            this.anims.create({
              key: walkKey,
              frames: walkFrames,
              frameRate: spriteId === 'broodling' || spriteId === 'swarm_melee' ? 11 : 8,
              repeat: -1,
            });
          }
        }
        const atkKey = unitAnimKey(spriteId, side, 'attack');
        if (!this.anims.exists(atkKey)) {
          const atkFrames = this.anims.generateFrameNumbers(textureKey, { start: base + 4, end: base + 5 });
          if (atkFrames.length > 0) {
            this.anims.create({
              key: atkKey,
              frames: atkFrames,
              frameRate: 12,
              repeat: 0,
            });
          }
        }
      });
    }
  }

  public create(): void {
    this.registerUnitAnimations();

    if (this.textures.exists('env_arena_bg')) {
      this.arenaBgImage = this.add
        .image(this.scale.width / 2, this.scale.height / 2, 'env_arena_bg')
        .setDisplaySize(this.scale.width, this.scale.height)
        .setDepth(-30);
    }

    this.arenaGraphics = this.add.graphics().setDepth(-20);
    this.centerGraphics = this.add.graphics().setDepth(-10);
    this.baseLeftGraphics = this.add.graphics().setDepth(-5);
    this.baseRightGraphics = this.add.graphics().setDepth(-5);
    this.towerGraphics = this.add.graphics().setDepth(750);
    this.eventOverlayGraphics = this.add.graphics().setDepth(850);
    this.fxGraphics = this.add.graphics().setDepth(900);

    this.drawArenaBackdrop();
    this.drawBases();
    this.drawCenterZone();
    this.drawTowers();
    this.drawEventOverlay();
    this.emitHudSync();

    this.events.once('shutdown', () => {
      this.clearVisuals();
    });
  }

  public worldToScreenX(wx: number): number {
    const usableW = this.scale.width - this.marginX * 2;
    return this.marginX + (wx / this.config.arena.laneLength) * usableW;
  }

  public worldToScreenY(wy: number): number {
    const halfH = this.config.arena.laneHalfHeight;
    return this.laneCenterY + (wy / halfH) * (this.lanePixelHeight / 2);
  }

  public worldToScreenScale(): number {
    const usableW = this.scale.width - this.marginX * 2;
    return usableW / this.config.arena.laneLength;
  }

  public issueBuild(side: Side, buildingType: BuildingType): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'build', buildingType });
    }
    const cmd: SimCommand = { type: 'build', side, buildingType };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (side === this.localSide) recordTraitsFromPlayer(this.state.players[side]);
      this.drawTowers();
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueSell(side: Side, buildingId: number): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'sell', buildingId });
    }
    const cmd: SimCommand = { type: 'sell', side, buildingId };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      this.drawTowers();
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueUpgradeTech(side: Side): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'upgrade_tech' });
    }
    const cmd: SimCommand = { type: 'upgrade_tech', side };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueUpgradeBuilding(side: Side, buildingId: number): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'upgrade_building', buildingId });
    }
    const cmd: SimCommand = { type: 'upgrade_building', side, buildingId };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (res.events) this.handleSimEvents(res.events);
      if (side === this.localSide) {
        recordTraitsFromPlayer(this.state.players[side]);
        const upgraded = this.state.players[side].buildings.find((b) => b.id === buildingId);
        if (upgraded?.level === 3) recordThreeStarForge();
      }
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueChoosePowerCard(side: Side, cardId: string): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'choose_power_card', cardId });
    }
    const cmd: SimCommand = { type: 'choose_power_card', side, cardId };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (res.events) this.handleSimEvents(res.events);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueRerollPowerCard(side: Side): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'reroll_power_card' });
    }
    const cmd: SimCommand = { type: 'reroll_power_card', side };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (res.events) this.handleSimEvents(res.events);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueForgeRelic(side: Side): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'forge_relic' });
    }
    const cmd: SimCommand = { type: 'forge_relic', side };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (res.events) this.handleSimEvents(res.events);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueChooseRelic(side: Side, relicId: string): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'choose_relic', relicId });
    }
    const cmd: SimCommand = { type: 'choose_relic', side, relicId };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueEquipRelic(side: Side, buildingId: number, relicId: string): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'equip_relic', buildingId, relicId });
    }
    const cmd: SimCommand = { type: 'equip_relic', side, buildingId, relicId };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (side === this.localSide) recordRelicEquipped(relicId);
      if (res.events) this.handleSimEvents(res.events);
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueCastUltimate(side: Side): boolean {
    if (this.clientMode === 'spectate' || this.clientMode === 'replay') return false;
    if (this.clientMode === 'pvp') {
      return this.pvpClient.sendCommand({ type: 'cast_ultimate' });
    }
    const cmd: SimCommand = { type: 'cast_ultimate', side };
    const res = applyCommand(this.state, cmd, this.config);
    if (res.ok) {
      this.recorder?.recordCommand(this.state.tick, cmd);
      if (res.events) this.handleSimEvents(res.events);
      this.syncUnitVisuals();
      this.emitHudSync();
    }
    return res.ok;
  }

  public issueForfeit(): void {
    if (this.clientMode === 'pvp') {
      this.pvpClient.sendForfeit();
    }
  }

  public toggleSparring(): void {
    this.sparringEnabled = !this.sparringEnabled;
    this.emitHudSync();
  }

  public toggleGameSpeed(): void {
    this.gameSpeed = this.gameSpeed === 1 ? 2 : 1;
    this.emitHudSync();
  }

  public togglePause(): void {
    this.paused = !this.paused;
    this.syncBodyState();
    this.emitHudSync();
  }

  public update(_time: number, delta: number): void {
    const dtSec = Math.min(delta / 1000, 0.1);
    const fixedDt = 1 / this.config.simulation.tickRate;

    if (this.clientMode === 'replay' && this.replayPlayer && !this.replayPaused && !this.replayPlayer.isFinished()) {
      this.accumulator += dtSec * this.replaySpeed;
      let stepped = false;
      let stepsThisFrame = 0;

      while (this.accumulator >= fixedDt && !this.replayPlayer.isFinished() && stepsThisFrame < 12) {
        this.accumulator -= fixedDt;
        const events = this.replayPlayer.stepTick();
        this.state = this.replayPlayer.state;
        this.handleSimEvents(events);
        stepped = true;
        stepsThisFrame += 1;
      }

      if (this.replayPlayer.isFinished()) {
        this.replayVerified =
          this.replayPlayer.getCurrentChecksum() === this.replayPlayer.log.finalChecksum;
        this.replayPaused = true;
      }

      if (stepped) {
        this.syncUnitVisuals();
        this.drawCenterZone();
        this.drawTowers();
        this.drawEventOverlay();
        this.emitHudSync();
      }
    } else if (
      this.clientMode !== 'pvp' &&
      this.clientMode !== 'spectate' &&
      this.clientMode !== 'replay' &&
      !this.paused &&
      this.state.winner === null
    ) {
      this.accumulator += dtSec * this.gameSpeed;
      let stepped = false;
      let stepsThisFrame = 0;

      while (this.accumulator >= fixedDt && stepsThisFrame < 8) {
        this.accumulator -= fixedDt;
        if (this.mode === 'skirmish' && this.sparringEnabled && !this.state.powerCardPaused) {
          const botRes = this.rightBot.step(this.state, fixedDt, this.config, (cmd) => {
            this.recorder?.recordCommand(this.state.tick, cmd);
          });
          if (botRes?.events) {
            this.handleSimEvents(botRes.events);
          }
        }
        const events = stepSimulation(this.state, this.config);
        this.handleSimEvents(events);
        stepped = true;
        stepsThisFrame += 1;
        if (this.state.winner !== null) {
          break;
        }
      }

      if (this.state.winner !== null && !this.localReplaySaved && this.recorder) {
        this.localReplaySaved = true;
        this.lastCompletedReplay = this.recorder.finalize(this.state);
        saveLocalReplay(this.lastCompletedReplay);
      }

      if (this.state.winner !== null && !this.metaMatchRecorded) {
        this.metaMatchRecorded = true;
        recordTraitsFromPlayer(this.state.players.left);
        recordMatchCompleted({
          mode: this.mode,
          won: this.state.winner === 'left',
          wavesCleared: this.state.endless?.wavesCleared,
          endlessScore: this.state.endless?.score,
        });
        this.syncBodyState('gameover');
      }

      if (stepped) {
        this.syncUnitVisuals();
        this.drawCenterZone();
        this.drawTowers();
        this.drawEventOverlay();
        const bossActive = this.state.units.some((u) => u.isBoss);
        const eventActive = this.state.battlefieldEvent.phase === 'active';
        audioManager.updateBattleIntensity(
          this.state.units.length,
          bossActive,
          eventActive,
          this.paused || this.state.winner !== null
        );
        this.emitHudSync();
      }

      if (
        this.mode === 'endless' &&
        this.state.winner !== null &&
        this.state.endless &&
        !this.endlessScoreSubmitted
      ) {
        this.endlessScoreSubmitted = true;
        const identity = getOrCreatePlayerIdentity();
        void submitEndlessScore({
          playerId: identity.playerId,
          nickname: identity.nickname,
          race: this.state.players.left.race,
          wavesCleared: this.state.endless.wavesCleared,
          score: this.state.endless.score,
          survivalSeconds: this.state.elapsedSeconds,
        });
      }
    }

    this.updateFx(dtSec);
  }

  private handleSimEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'damage') {
        const toX = this.worldToScreenX(ev.toX);
        const toY = this.worldToScreenY(ev.toY);
        const fromX = this.worldToScreenX(ev.fromX);
        const fromY = this.worldToScreenY(ev.fromY);

        if (
          ev.attackerType === 'ranged' ||
          ev.attackerType === 'siege' ||
          ev.attackerType === 'broodmother' ||
          ev.attackerType === 'titan' ||
          ev.attackerType === 'tower'
        ) {
          const tracerColor =
            ev.attackerType === 'siege'
              ? 0xf59e0b
              : ev.attackerType === 'titan'
                ? 0xfbbf24
                : ev.attackerType === 'broodmother'
                  ? 0xd946ef
                  : ev.attackerSide === 'left'
                    ? 0x67e8f9
                    : 0xfda4af;
          const tracerWidth = ev.attackerType === 'siege' || ev.attackerType === 'titan' ? 4 : 2.5;
          this.activeTracers.push({
            x1: fromX,
            y1: fromY,
            x2: toX,
            y2: toY,
            color: tracerColor,
            width: tracerWidth,
            ttl: 0.16,
          });
        }

        if (typeof ev.attackerId === 'number') {
          this.unitVisuals.get(ev.attackerId)?.playAttack();
        }

        if (ev.targetKind === 'base') {
          if (ev.amount > 0) {
            this.cameras.main.shake(90, 0.0025);
            audioManager.playSfx('hit_siege');
          }
        } else if (ev.targetKind === 'unit' && typeof ev.targetId === 'number') {
          const visual = this.unitVisuals.get(ev.targetId);
          visual?.flashHit(this);
          if (ev.isCrit) {
            audioManager.playSfx('hit_crit');
          } else if (ev.attackerType === 'siege' || ev.attackerType === 'titan') {
            audioManager.playSfx('hit_siege');
          } else if (ev.attackerType === 'ranged' || ev.attackerType === 'tower') {
            audioManager.playSfx('hit_ranged');
          } else {
            audioManager.playSfx('hit_melee');
          }
        }

        if (ev.amount > 0) {
          this.spawnFloatingText(
            toX + (Math.random() - 0.5) * 14,
            toY - 14,
            ev.isCrit ? `${ev.amount}!` : `${ev.amount}`,
            ev.isCrit ? '#e5b94c' : '#ede5d2',
            ev.isCrit ? 17 : 13
          );
        }
      } else if (ev.type === 'splash') {
        audioManager.playSfx('splash');
        this.activeRings.push({
          x: this.worldToScreenX(ev.x),
          y: this.worldToScreenY(ev.y),
          maxRadius: ev.radius * this.worldToScreenScale(),
          color: 0xd97736,
          ttl: 0.28,
          maxTtl: 0.28,
        });
      } else if (ev.type === 'heal') {
        audioManager.playSfx('heal');
        this.activeRings.push({
          x: this.worldToScreenX(ev.x),
          y: this.worldToScreenY(ev.y),
          maxRadius: ev.radius * this.worldToScreenScale(),
          color: 0x3fa36c,
          ttl: 0.45,
          maxTtl: 0.45,
        });
      } else if (ev.type === 'tower_destroyed') {
        audioManager.playSfx('tower_destroyed');
        const px = this.worldToScreenX(ev.x);
        const py = this.worldToScreenY(ev.y);
        this.cameras.main.shake(120, 0.0035);
        this.spawnFloatingText(px, py - 24, 'Tower destroyed', '#e59a4c', 15);
      } else if (ev.type === 'tech_upgraded') {
        audioManager.playSfx('tech_upgraded');
        const bx = this.worldToScreenX(
          ev.side === 'left' ? this.config.arena.leftBaseX : this.config.arena.rightBaseX
        );
        this.spawnFloatingText(
          bx,
          this.laneCenterY - 95,
          `Tier ${ev.techLevel} unlocked`,
          ev.side === 'left' ? '#7ea8ff' : '#ef6c6c',
          16
        );
      } else if (ev.type === 'death') {
        audioManager.playSfx('death');
        const px = this.worldToScreenX(ev.x);
        const py = this.worldToScreenY(ev.y);
        if (ev.killerSide === 'left') {
          this.spawnFloatingText(px, py - 24, `+${ev.bounty}g`, '#e5b94c', 12);
        }
      } else if (ev.type === 'income' && ev.side === 'left') {
        const bx = this.worldToScreenX(this.config.arena.leftBaseX);
        this.spawnFloatingText(bx + 10, this.laneCenterY - 75, `+${ev.amount}g`, '#5cc28a', 15);
      } else if (ev.type === 'center_captured') {
        audioManager.playSfx('center_captured');
        const cx = this.worldToScreenX(this.config.arena.centerX);
        this.cameras.main.shake(140, 0.004);
        this.spawnFloatingText(
          cx,
          this.laneCenterY - 90,
          ev.side === 'left' ? 'Center captured' : 'Enemy seized center',
          ev.side === 'left' ? '#7ea8ff' : '#ef6c6c',
          16
        );
      } else if (ev.type === 'wave_started') {
        audioManager.playSfx('wave_start');
        const rx = this.worldToScreenX(this.config.arena.rightBaseX);
        this.activeRings.push({
          x: rx,
          y: this.laneCenterY,
          maxRadius: 95,
          color: 0xa678d6,
          ttl: 0.55,
          maxTtl: 0.55,
        });
        this.spawnFloatingText(
          rx - 40,
          this.laneCenterY - 92,
          `Wave ${ev.waveNumber} (${ev.personality})`,
          '#c9a6f0',
          16
        );
      } else if (ev.type === 'wave_cleared') {
        audioManager.playSfx('wave_clear');
        const cx = this.worldToScreenX(this.config.arena.centerX);
        this.spawnFloatingText(
          cx,
          this.laneCenterY - 110,
          `Wave ${ev.waveNumber} cleared +${ev.bonusGold}g`,
          '#5cc28a',
          16
        );
      } else if (ev.type === 'event_warning') {
        audioManager.playSfx('event_warning');
      } else if (ev.type === 'power_card_offered' && ev.side === this.localSide) {
        audioManager.playSfx('power_card_offer');
      } else if (ev.type === 'meteor_strike') {
        audioManager.playSfx('meteor_strike');
        const mx = this.worldToScreenX(ev.x);
        const my = this.worldToScreenY(ev.y);
        this.cameras.main.shake(110, 0.004);
        this.activeRings.push({
          x: mx,
          y: my,
          maxRadius: ev.radius * this.worldToScreenScale(),
          color: 0xd97736,
          ttl: 0.42,
          maxTtl: 0.42,
        });
        this.spawnFloatingText(mx, my - 18, 'Meteor strike', '#e59a4c', 14);
      } else if (ev.type === 'event_started') {
        audioManager.playSfx('event_warning');
        const cx = this.worldToScreenX(this.config.arena.centerX);
        const label = ev.eventType.replace('_', ' ');
        this.cameras.main.shake(150, 0.003);
        this.spawnFloatingText(cx, this.laneCenterY - 115, `${label} active`, '#e5b94c', 18);
      } else if (ev.type === 'unit_awakened') {
        audioManager.playSfx('unit_awakened');
        const ax = this.worldToScreenX(ev.x);
        const ay = this.worldToScreenY(ev.y);
        this.activeRings.push({
          x: ax,
          y: ay,
          maxRadius: 48,
          color: 0xfef08a,
          ttl: 0.5,
          maxTtl: 0.5,
        });
        this.spawnFloatingText(ax, ay - 26, 'Awakened champion', '#f8e396', 15);
      } else if (ev.type === 'boss_spawned') {
        audioManager.playSfx('boss_spawned');
        const bx = this.worldToScreenX(ev.x);
        const by = this.worldToScreenY(ev.y);
        this.cameras.main.shake(220, 0.006);
        this.activeRings.push({
          x: bx,
          y: by,
          maxRadius: 110,
          color: 0xd4a648,
          ttl: 0.65,
          maxTtl: 0.65,
        });
        this.spawnFloatingText(bx, by - 45, 'Dread Sovereign arrives', '#e5b94c', 19);
      } else if (ev.type === 'boss_recruited') {
        audioManager.playSfx('boss_recruited');
        const bx = this.worldToScreenX(ev.x);
        const by = this.worldToScreenY(ev.y);
        this.cameras.main.shake(200, 0.005);
        this.activeRings.push({
          x: bx,
          y: by,
          maxRadius: 95,
          color: ev.side === 'left' ? 0x4f86f7 : 0xd94848,
          ttl: 0.6,
          maxTtl: 0.6,
        });
        this.spawnFloatingText(
          bx,
          by - 42,
          ev.side === 'left' ? 'Sovereign recruited' : 'Enemy recruited Sovereign',
          ev.side === 'left' ? '#7ea8ff' : '#ef6c6c',
          18
        );
      } else if (ev.type === 'ultimate_cast') {
        audioManager.playSfx('ultimate_cast');
        const cx = this.worldToScreenX(this.config.arena.centerX);
        this.cameras.main.shake(260, 0.007);
        if (ev.race === 'mech') {
          this.activeLasers.push({ side: ev.side, ttl: 0.55, maxTtl: 0.55 });
          this.spawnFloatingText(cx, this.laneCenterY - 95, 'Orbital Laser', '#8ecae6', 20);
        } else if (ev.race === 'human') {
          this.activeRings.push({
            x: cx,
            y: this.laneCenterY,
            maxRadius: 160,
            color: 0x4f86f7,
            ttl: 0.55,
            maxTtl: 0.55,
          });
          this.spawnFloatingText(cx, this.laneCenterY - 95, 'Aegis Bulwark', '#7ea8ff', 20);
        } else {
          this.activeRings.push({
            x: cx,
            y: this.laneCenterY,
            maxRadius: 160,
            color: 0xa678d6,
            ttl: 0.55,
            maxTtl: 0.55,
          });
          this.spawnFloatingText(cx, this.laneCenterY - 95, 'Hive Resurrection', '#c9a6f0', 20);
        }
      } else if (ev.type === 'building_upgraded' && ev.side === this.localSide) {
        audioManager.playSfx('tech_upgraded');
        const bx = this.worldToScreenX(
          ev.side === 'left' ? this.config.arena.leftBaseX : this.config.arena.rightBaseX
        );
        this.spawnFloatingText(
          bx + 18,
          this.laneCenterY - 82,
          ev.level === 3 ? '★★★ Masterwork!' : '★★ Upgraded',
          ev.level === 3 ? '#fbbf24' : '#e2e8f0',
          ev.level === 3 ? 17 : 14
        );
      } else if (ev.type === 'relic_offered' && ev.side === this.localSide) {
        audioManager.playSfx('power_card_offer');
      } else if (ev.type === 'relic_equipped' && ev.side === this.localSide) {
        audioManager.playSfx('tech_upgraded');
        const bx = this.worldToScreenX(this.config.arena.leftBaseX);
        this.spawnFloatingText(bx + 20, this.laneCenterY - 62, 'Relic forged!', '#c084fc', 14);
      } else if (ev.type === 'victory') {
        audioManager.playSfx(ev.winner === this.localSide ? 'victory' : 'defeat');
        this.cameras.main.shake(300, 0.008);
      }
    }
  }

  private spawnFloatingText(x: number, y: number, label: string, color: string, size: number): void {
    const text = this.add
      .text(x, y, label, {
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#020617',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(1000);

    this.tweens.add({
      targets: text,
      y: y - 28,
      alpha: 0,
      duration: 650,
      ease: 'Cubic.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  private syncUnitVisuals(): void {
    const aliveIds = new Set<number>();
    const pxScale = this.worldToScreenScale();

    for (const u of this.state.units) {
      aliveIds.add(u.id);
      const px = this.worldToScreenX(u.x);
      const py = this.worldToScreenY(u.y);
      let visual = this.unitVisuals.get(u.id);

      if (!visual) {
        const pixelRadius = Math.max(8, u.radius * pxScale * 0.72);
        const race = u.side === 'neutral' ? undefined : this.state.players[u.side].race;
        visual = new EntityVisual(this, u, px, py, pixelRadius, {}, race);
        this.unitVisuals.set(u.id, visual);
      }
      visual.sync(px, py, u.hp, u.maxHp, u.shield, u.side);
    }

    for (const [id, visual] of this.unitVisuals.entries()) {
      if (!aliveIds.has(id)) {
        visual.destroy();
        this.unitVisuals.delete(id);
      }
    }
  }

  private drawArenaBackdrop(): void {
    const g = this.arenaGraphics;
    g.clear();

    const leftX = this.worldToScreenX(0);
    const rightX = this.worldToScreenX(this.config.arena.laneLength);
    const topY = this.laneCenterY - this.lanePixelHeight / 2;
    const width = rightX - leftX;

    if (!this.arenaBgImage) {
      // Fallback tactical stone-and-turf battlefield when image not loaded
      g.fillStyle(0x1b201c, 1);
      g.fillRoundedRect(leftX, topY, width, this.lanePixelHeight, 6);
    }

    // Subtle burnished-brass tactical lane markers framing the war road
    g.lineStyle(1, 0xc8a45c, 0.24);
    g.strokeRoundedRect(leftX - 8, topY - 4, width + 16, this.lanePixelHeight + 8, 8);
  }

  private drawBases(): void {
    const drawBase = (g: Phaser.GameObjects.Graphics, side: Side) => {
      g.clear();
      const bx = this.worldToScreenX(
        side === 'left' ? this.config.arena.leftBaseX : this.config.arena.rightBaseX
      );
      const by = this.laneCenterY;
      const cosmeticId = side === 'left' ? this.leftCosmetic : this.rightCosmetic;
      const palette = getCosmeticColors(cosmeticId, side);
      const bannerColor = palette.bannerHex;
      const trimColor = palette.trimHex;

      // Grounded tactical aura ring under the fortress keep
      g.fillStyle(bannerColor, 0.16);
      g.fillEllipse(bx, by + 56, 124, 34);
      g.lineStyle(2, trimColor, 0.72);
      g.strokeEllipse(bx, by + 56, 124, 34);

      const sideRace = this.state?.players[side]?.race ?? (side === 'left' ? this.leftRace : this.rightRace);
      const texKey =
        sideRace === 'swarm'
          ? `env_base_swarm_${side}`
          : sideRace === 'mech'
            ? `env_base_mech_${side}`
            : `env_base_${side}`;
      if (this.textures.exists(texKey)) {
        const existing = side === 'left' ? this.baseLeftSprite : this.baseRightSprite;
        if (!existing) {
          const sprite = this.add
            .image(bx, by - 12, texKey)
            .setDisplaySize(134, 184)
            .setOrigin(0.5, 0.56)
            .setDepth(by - 20);
          if (side === 'left') this.baseLeftSprite = sprite;
          else this.baseRightSprite = sprite;
        } else {
          existing.setTexture(texKey);
          existing.setPosition(bx, by - 12);
        }
        // Apply subtle cosmetic tint when using a non-classic theme
        const targetSprite = side === 'left' ? this.baseLeftSprite : this.baseRightSprite;
        if (targetSprite) {
          if (cosmeticId === 'classic') targetSprite.clearTint();
          else targetSprite.setTint(palette.trimHex);
        }
      } else {
        // Fallback bastion if texture unavailable
        g.fillStyle(palette.stoneTintHex, 1);
        g.lineStyle(2, trimColor, 0.95);
        g.fillRoundedRect(bx - 30, by - 58, 60, 116, 4);
        g.strokeRoundedRect(bx - 30, by - 58, 60, 116, 4);
      }
    };

    drawBase(this.baseLeftGraphics, 'left');
    drawBase(this.baseRightGraphics, 'right');
  }

  private drawCenterZone(): void {
    const g = this.centerGraphics;
    g.clear();

    const cx = this.worldToScreenX(this.config.arena.centerX);
    const cy = this.laneCenterY;
    const rx = this.config.arena.centerRadius * this.worldToScreenScale();
    const ry = rx * 0.78;
    const cp = this.state.centerPoint;

    let color = 0x8f7242;
    if (cp.contested) color = 0xd4a648;
    else if (cp.controlledBy === 'left') color = 0x4f86f7;
    else if (cp.controlledBy === 'right') color = 0xd94848;

    g.fillStyle(color, 0.14);
    g.fillEllipse(cx, cy, rx * 2, ry * 2);
    g.lineStyle(2, color, 0.8);
    g.strokeEllipse(cx, cy, rx * 2, ry * 2);

    if (cp.capturingSide && cp.captureProgress > 0) {
      const pct = Math.min(1, cp.captureProgress / this.config.arena.centerCaptureSeconds);
      const capColor = cp.capturingSide === 'left' ? 0x4f86f7 : 0xd94848;
      g.lineStyle(4, capColor, 1);
      g.beginPath();
      g.arc(
        cx,
        cy,
        ry + 6,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * pct,
        false
      );
      g.strokePath();
    }
  }

  private drawTowers(): void {
    const g = this.towerGraphics;
    g.clear();
    const aliveIds = new Set<number>();

    for (const t of this.state.towers) {
      if (t.hp <= 0) continue;
      aliveIds.add(t.id);
      const px = this.worldToScreenX(t.x);
      const py = this.worldToScreenY(t.y);
      const isLeft = t.side === 'left';
      const texKey = isLeft ? 'env_tower_left' : 'env_tower_right';

      if (this.textures.exists(texKey)) {
        let spr = this.towerSprites.get(t.id);
        if (!spr) {
          spr = this.add
            .image(px, py - 8, texKey)
            .setDisplaySize(54, 64)
            .setOrigin(0.5, 0.65);
          this.towerSprites.set(t.id, spr);
        }
        spr.setPosition(px, py - 8);
        spr.setDepth(py);
      } else {
        const cosmeticId = isLeft ? this.leftCosmetic : this.rightCosmetic;
        const palette = getCosmeticColors(cosmeticId, t.side);
        g.fillStyle(0x45414f, 1);
        g.lineStyle(2, 0xb69352, 0.95);
        g.fillRect(px - 15, py - 15, 30, 30);
        g.strokeRect(px - 15, py - 15, 30, 30);
        g.fillStyle(palette.bannerHex, 0.95);
        g.fillRect(px - 10, py - 10, 20, 20);
      }

      // Tower HP bar
      const barW = 40;
      const barH = 5;
      const ratio = Math.max(0, Math.min(1, t.hp / t.maxHp));
      const barColor = isLeft ? 0x5a90f5 : 0xde5656;
      g.fillStyle(0x141218, 0.92);
      g.fillRect(px - barW / 2, py - 46, barW, barH);
      g.fillStyle(barColor, 1);
      g.fillRect(px - barW / 2, py - 46, barW * ratio, barH);
    }

    for (const [id, spr] of this.towerSprites.entries()) {
      if (!aliveIds.has(id)) {
        spr.destroy();
        this.towerSprites.delete(id);
      }
    }
  }

  private drawEventOverlay(): void {
    const g = this.eventOverlayGraphics;
    g.clear();
    const ev = this.state.battlefieldEvent;
    if (ev.phase !== 'active' || !ev.eventType) return;

    const leftX = this.worldToScreenX(0);
    const rightX = this.worldToScreenX(this.config.arena.laneLength);
    const topY = this.laneCenterY - this.lanePixelHeight / 2;
    const width = rightX - leftX;

    if (ev.eventType === 'thick_fog') {
      g.fillStyle(0xcbd5e1, 0.16);
      g.fillRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
      g.lineStyle(3, 0x94a3b8, 0.65);
      g.strokeRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
    } else if (ev.eventType === 'gold_rush') {
      g.fillStyle(0xfbbf24, 0.06);
      g.fillRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
      g.lineStyle(3, 0xfbbf24, 0.75);
      g.strokeRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
    } else if (ev.eventType === 'mana_storm') {
      g.fillStyle(0xa855f7, 0.09);
      g.fillRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
      g.lineStyle(3, 0xc084fc, 0.8);
      g.strokeRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
    } else if (ev.eventType === 'meteor_shower') {
      g.fillStyle(0xf97316, 0.06);
      g.fillRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
      g.lineStyle(3, 0xf97316, 0.75);
      g.strokeRoundedRect(leftX, topY, width, this.lanePixelHeight, 14);
    }
  }

  private updateFx(dt: number): void {
    const g = this.fxGraphics;
    g.clear();

    for (let i = this.activeLasers.length - 1; i >= 0; i--) {
      const laser = this.activeLasers[i]!;
      laser.ttl -= dt;
      if (laser.ttl <= 0) {
        this.activeLasers.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, laser.ttl / laser.maxTtl);
      const leftX = this.worldToScreenX(0);
      const rightX = this.worldToScreenX(this.config.arena.laneLength);
      const beamH = this.lanePixelHeight * (0.45 + 0.35 * alpha);
      const color = laser.side === 'left' ? 0x38bdf8 : 0xf43f5e;
      g.fillStyle(color, alpha * 0.25);
      g.fillRect(leftX, this.laneCenterY - beamH / 2, rightX - leftX, beamH);
      g.fillStyle(0xffffff, alpha * 0.65);
      g.fillRect(leftX, this.laneCenterY - 8, rightX - leftX, 16);
    }

    for (let i = this.activeTracers.length - 1; i >= 0; i--) {
      const tr = this.activeTracers[i]!;
      tr.ttl -= dt;
      if (tr.ttl <= 0) {
        this.activeTracers.splice(i, 1);
        continue;
      }
      g.lineStyle(tr.width, tr.color, Math.min(1, tr.ttl / 0.16));
      g.beginPath();
      g.moveTo(tr.x1, tr.y1);
      g.lineTo(tr.x2, tr.y2);
      g.strokePath();
    }

    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const ring = this.activeRings[i]!;
      ring.ttl -= dt;
      if (ring.ttl <= 0) {
        this.activeRings.splice(i, 1);
        continue;
      }
      const progress = 1 - ring.ttl / ring.maxTtl;
      const r = Math.max(4, ring.maxRadius * (0.3 + 0.7 * progress));
      const alpha = Math.max(0, (1 - progress) * 0.75);
      g.lineStyle(2.5, ring.color, alpha);
      g.strokeCircle(ring.x, ring.y, r);
      g.fillStyle(ring.color, alpha * 0.18);
      g.fillCircle(ring.x, ring.y, r);
    }
  }

  private clearVisuals(): void {
    for (const v of this.unitVisuals.values()) {
      v.destroy();
    }
    this.unitVisuals.clear();
    for (const spr of this.towerSprites.values()) {
      spr.destroy();
    }
    this.towerSprites.clear();
  }

  private emitHudSync(): void {
    this.callbacks.onStateUpdated?.(this.state, this.sparringEnabled);
  }
}
